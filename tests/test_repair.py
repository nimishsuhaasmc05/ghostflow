import hashlib
import os
import shutil
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from ghostflow.analyzer import scan_project
from ghostflow.models import Evidence, Finding, PatchProposal
from ghostflow.repair import (
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    validate_safe_path,
    compare_scan_findings,
    BackupManager,
    SAFE_AUTOFIX_RULES,
)

client = TestClient(app)


@pytest.fixture
def temp_project(tmp_path: Path):
    """Create a temporary working copy of the demo project to test patch application and rollback safely."""
    demo_src = (Path(__file__).resolve().parent.parent / "fixtures" / "demo-project").resolve()
    dest = tmp_path / "project"
    shutil.copytree(demo_src, dest)
    return dest


def test_explain_all_rules():
    """Verify explain_finding generates structured explanations without inventing evidence."""
    ev_fe = Evidence(role="frontend", file="frontend/src/api.ts", line=25, source="fetch('/api/users')")
    ev_be = Evidence(role="backend", file="backend/main.py", line=36, source="@app.get('/api/users')")

    for rule_id, details in [
        ("API001", {"frontend_method": "POST", "path": "/api/invoices"}),
        ("API002", {"frontend_method": "POST", "path": "/api/items"}),
        ("API003", {"frontend_params": ["userId"], "backend_params": ["user_id"]}),
        ("API004", {"parameter": "userId", "frontend_type": "string", "backend_type": "int"}),
        ("API005", {"field": "total_cents", "expected_type": "int", "model": "OrderCreate"}),
        ("API006", {"field": "age", "frontend_type": "string", "backend_type": "int"}),
        ("API007", {"field": "summary", "frontend_type": "string", "backend_model": "Report"}),
        ("API008", {"field": "price", "frontend_type": "string", "backend_type": "float"}),
        ("API009", {"field": "notes", "backend_required": True, "frontend_required": False}),
        ("API010", {"method": "GET", "normalized_path": "/api/users", "count": 2}),
    ]:
        finding = Finding(
            id=f"f_{rule_id}",
            rule_id=rule_id,
            title=f"Test {rule_id}",
            severity="high",
            confidence=0.9,
            message="Test mismatch",
            recommendation="Test correction",
            evidence=[ev_fe, ev_be],
            details=details,
        )
        explanation = explain_finding(finding)
        assert explanation.rule_id == rule_id
        assert len(explanation.mismatch_summary) > 0
        assert len(explanation.expected_behavior) > 0
        assert len(explanation.actual_behavior) > 0
        assert len(explanation.suggested_correction) > 0
        assert len(explanation.why_correction_works) > 0
        assert explanation.frontend_evidence == ev_fe
        assert explanation.backend_evidence == ev_be


def test_deterministic_patch_generation_api003(temp_project: Path):
    """Verify deterministic patch generation for parameter name mismatch."""
    scan = scan_project(str(temp_project))
    f_api003 = next(f for f in scan["findings"] if f["rule_id"] == "API003")
    finding = Finding(**f_api003)

    proposal = propose_patch(finding, temp_project)
    assert proposal.validation_status == "valid"
    assert proposal.can_autofix is True
    assert "user_id" in proposal.replacement_code
    assert "userId" in proposal.original_code
    assert "diff" in proposal.diff or "---" in proposal.diff
    assert proposal.content_hash != ""


def test_safe_autofix_rules_exact_membership():
    """Safety guarantee: automatic repair is restricted strictly to API002, API003, and API004."""
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})


def test_disabled_rules_refuse_automatic_repair(temp_project: Path):
    """Verify disabled rules (API005, API006, API008, API009) refuse automatic repair safely."""
    fe_file = temp_project / "frontend" / "src" / "api.ts"
    orig_content = fe_file.read_text(encoding="utf-8")

    disabled_test_cases = [
        ("API005", {"field": "total_cents", "expected_type": "int", "model": "OrderCreate"}),
        ("API006", {"field": "age", "frontend_type": "string", "backend_type": "int"}),
        ("API008", {"field": "price", "frontend_type": "string", "backend_type": "float"}),
        ("API009", {"field": "notes", "backend_required": True, "frontend_required": False}),
    ]

    for rule_id, details in disabled_test_cases:
        ev_fe = Evidence(role="frontend", file="frontend/src/api.ts", line=30, source="fetch('/api/orders')")
        finding = Finding(
            id=f"test_{rule_id}",
            rule_id=rule_id,
            title=f"Test {rule_id}",
            severity="high",
            confidence=0.9,
            message=f"Test defect for {rule_id}",
            recommendation=f"Manual resolution required for {rule_id}",
            evidence=[ev_fe],
            details=details,
        )

        # 1. explain_finding preserves explanations but withholds autofix
        explanation = explain_finding(finding, temp_project)
        assert explanation.can_autofix is False
        assert len(explanation.mismatch_summary) > 0
        assert len(explanation.suggested_correction) > 0

        # 2. propose_patch rejects automatic patch generation
        proposal = propose_patch(finding, temp_project)
        assert proposal.can_autofix is False
        assert proposal.validation_status == "ambiguous"
        assert proposal.diff == ""
        assert proposal.original_code == ""
        assert proposal.replacement_code == ""

        # 3. apply_patch safely rejects the proposal without touching files
        apply_res = apply_patch(proposal, temp_project)
        assert apply_res.status == "failed"
        assert fe_file.read_text(encoding="utf-8") == orig_content


def test_apply_patch_rejects_forged_proposals_for_disabled_rules(temp_project: Path):
    """Defense-in-depth: apply_patch rejects proposals for disabled rules even if validation_status='valid'."""
    fe_file = temp_project / "frontend" / "src" / "api.ts"
    orig_content = fe_file.read_text(encoding="utf-8")

    for disabled_rule in ["API001", "API005", "API006", "API007", "API008", "API009", "API010"]:
        forged_proposal = PatchProposal(
            finding_id=f"forged_{disabled_rule}",
            rule_id=disabled_rule,
            file="frontend/src/api.ts",
            start_line=1,
            end_line=1,
            original_code=orig_content.splitlines(keepends=True)[0],
            replacement_code="// hacked comment\n",
            explanation="Forged proposal",
            confidence=1.0,
            can_autofix=True,
            validation_status="valid",
            content_hash=hashlib.sha256(orig_content.encode("utf-8")).hexdigest(),
            diff="--- a\n+++ b",
        )

        res = apply_patch(forged_proposal, temp_project)
        assert res.status == "failed"
        assert "not supported for automatic patch application" in res.message
        assert fe_file.read_text(encoding="utf-8") == orig_content


def test_ambiguous_repair_rejected_without_fabrication(temp_project: Path):
    """Verify ambiguous findings (e.g. API001 missing route, API010 duplicate route) do not fabricate code."""
    scan = scan_project(str(temp_project))
    f_api001 = next(f for f in scan["findings"] if f["rule_id"] == "API001")
    finding = Finding(**f_api001)

    proposal = propose_patch(finding, temp_project)
    assert proposal.validation_status == "ambiguous"
    assert proposal.can_autofix is False
    assert proposal.original_code == ""
    assert proposal.replacement_code == ""
    assert proposal.diff == ""
    assert "ambiguous" in proposal.explanation.lower()


def test_patch_preview_does_not_modify_files(temp_project: Path):
    """Safety requirement: proposal generation must never modify target files on disk."""
    target_file = temp_project / "frontend" / "src" / "api.ts"
    before_mtime = target_file.stat().st_mtime_ns
    before_content = target_file.read_text(encoding="utf-8")

    scan = scan_project(str(temp_project))
    f_api003 = next(f for f in scan["findings"] if f["rule_id"] == "API003")
    finding = Finding(**f_api003)

    proposal = propose_patch(finding, temp_project)
    assert proposal.can_autofix is True

    after_mtime = target_file.stat().st_mtime_ns
    after_content = target_file.read_text(encoding="utf-8")

    assert before_mtime == after_mtime
    assert before_content == after_content


def test_path_traversal_rejection(temp_project: Path):
    """Safety requirement: reject path traversal, absolute path escape, and symlink escapes."""
    with pytest.raises(ValueError, match="Path traversal rejected"):
        validate_safe_path("../../../etc/passwd", temp_project)

    with pytest.raises(ValueError, match="Path traversal rejected"):
        validate_safe_path("frontend/src/../../..", temp_project)

    with pytest.raises(ValueError, match="null byte detected"):
        validate_safe_path("frontend/src/api.ts\0.png", temp_project)

    outside = Path.cwd().parent.resolve()
    with pytest.raises(ValueError, match="Path escape rejected"):
        validate_safe_path(str(outside), temp_project)


def test_stale_file_detection(temp_project: Path):
    """Safety requirement: check that original content has not changed before applying."""
    scan = scan_project(str(temp_project))
    f_api003 = next(f for f in scan["findings"] if f["rule_id"] == "API003")
    proposal = propose_patch(Finding(**f_api003), temp_project)

    # Modify the target file unexpectedly to make it stale
    target_file = temp_project / proposal.file
    target_file.write_text("// Unrelated user edit\n" + target_file.read_text(encoding="utf-8"), encoding="utf-8")

    result = apply_patch(proposal, temp_project, scan["findings"])
    assert result.status == "stale"
    assert "has changed since the patch proposal was generated" in result.message


def test_patch_apply_verify_and_rollback(temp_project: Path):
    """Test full cycle: propose -> apply -> verify resolved -> rollback -> verify restored."""
    initial_scan = scan_project(str(temp_project))
    initial_findings = initial_scan["findings"]
    f_api003 = next(f for f in initial_findings if f["rule_id"] == "API003")

    proposal = propose_patch(Finding(**f_api003), temp_project)
    assert proposal.can_autofix is True

    # Apply patch
    apply_result = apply_patch(proposal, temp_project, initial_findings)
    assert apply_result.status == "applied"
    assert apply_result.backup_id is not None
    assert apply_result.verification is not None
    assert f_api003["id"] in apply_result.verification.resolved_finding_ids
    assert apply_result.verification.new_findings_count == len(initial_findings) - 1

    # Check file on disk has the applied fix
    target_file = temp_project / proposal.file
    content_after_apply = target_file.read_text(encoding="utf-8")
    assert "user_id" in content_after_apply

    # Roll back
    rollback_result = rollback_patch(apply_result.backup_id, temp_project, apply_result.verification.new_findings)
    assert rollback_result.status == "rolled_back"
    assert rollback_result.verification is not None
    # After rollback, the original finding is reintroduced/restored
    assert f_api003["id"] in rollback_result.verification.introduced_finding_ids
    assert rollback_result.verification.new_findings_count == len(initial_findings)

    # Check file on disk is restored to original state
    content_after_rollback = target_file.read_text(encoding="utf-8")
    assert "userId" in content_after_rollback


def test_compare_scan_findings():
    """Verify compare_scan_findings reports resolved, unchanged, and newly introduced findings."""
    f1 = Finding(id="f1", rule_id="API001", title="T1", severity="high", confidence=0.9, message="M1", recommendation="R1", evidence=[])
    f2 = Finding(id="f2", rule_id="API002", title="T2", severity="high", confidence=0.9, message="M2", recommendation="R2", evidence=[])
    f3 = Finding(id="f3", rule_id="API003", title="T3", severity="medium", confidence=0.8, message="M3", recommendation="R3", evidence=[])

    prev = [f1, f2]
    new = [f2, f3]

    report = compare_scan_findings(prev, new)
    assert report.resolved_finding_ids == ["f1"]
    assert report.unchanged_finding_ids == ["f2"]
    assert report.introduced_finding_ids == ["f3"]
    assert report.previous_findings_count == 2
    assert report.new_findings_count == 2


def test_api_repair_endpoints(temp_project: Path):
    """Test FastAPI repair endpoints: explain, propose, apply, rollback."""
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(temp_project.parent.resolve())
    os.environ["GHOSTFLOW_HISTORY_DIR"] = str((temp_project.parent / "history").resolve())
    proj_path = str(temp_project)

    # 1. Scan to get findings
    scan_res = client.post("/api/scan", json={"project_path": proj_path})
    assert scan_res.status_code == 200
    findings = scan_res.json()["findings"]
    f_api003 = next(f for f in findings if f["rule_id"] == "API003")

    # 2. Explain
    explain_res = client.post("/api/repair/explain", json={"project_path": proj_path, "finding": f_api003})
    assert explain_res.status_code == 200
    assert explain_res.json()["rule_id"] == "API003"
    assert explain_res.json()["can_autofix"] is True

    # 3. Propose
    propose_res = client.post("/api/repair/propose", json={"project_path": proj_path, "finding": f_api003})
    assert propose_res.status_code == 200
    proposal_data = propose_res.json()
    assert proposal_data["validation_status"] == "valid"

    # 4. Apply
    apply_res = client.post(
        "/api/repair/apply",
        json={"project_path": proj_path, "proposal": proposal_data, "previous_findings": findings},
    )
    assert apply_res.status_code == 200
    apply_data = apply_res.json()
    assert apply_data["status"] == "applied"
    assert f_api003["id"] in apply_data["verification"]["resolved_finding_ids"]

    backup_id = apply_data["backup_id"]

    # 5. Rollback
    rollback_res = client.post(
        "/api/repair/rollback",
        json={"project_path": proj_path, "backup_id": backup_id, "previous_findings": apply_data["verification"]["new_findings"]},
    )
    assert rollback_res.status_code == 200
    rollback_data = rollback_res.json()
    assert rollback_data["status"] == "rolled_back"
    assert f_api003["id"] in rollback_data["verification"]["introduced_finding_ids"]


def test_partial_fix_parameter_name_preserves_type_mismatch_identity(tmp_path: Path):
    """
    Regression Test for Phase 5:
    Repairing API003 (parameter name mismatch) must NOT falsely resolve API004 (parameter type mismatch).
    API004 must be recognized as still existing, its identity preserved, and NOT marked as introduced.
    """
    # Create disposable test project from fixtures/real-project-test
    fixture_dir = Path(__file__).resolve().parent.parent / "fixtures" / "real-project-test"
    target_dir = tmp_path / "project"
    shutil.copytree(fixture_dir, target_dir)

    # 1. Initial scan
    res1 = scan_project(str(target_dir))
    findings1 = res1["findings"]
    api003 = next(f for f in findings1 if f["rule_id"] == "API003")
    api004 = next(f for f in findings1 if f["rule_id"] == "API004")

    assert api003["id"] != api004["id"]

    # 2. Propose fix for API003 only
    proposal = propose_patch(Finding(**api003), target_dir)
    assert proposal.can_autofix is True
    assert proposal.rule_id == "API003"

    # 3. Apply API003 fix
    apply_result = apply_patch(proposal, target_dir, findings1)
    assert apply_result.status == "applied"
    verif = apply_result.verification
    assert verif is not None

    # Crucial Requirement:
    # - API003 is resolved
    # - API004 is NOT resolved
    # - API004 is NOT reported as newly introduced
    # - API004 is reported in still_existing_finding_ids
    assert api003["id"] in verif.resolved_finding_ids
    assert api004["id"] not in verif.resolved_finding_ids

    # Find API004 in new scan
    new_api004 = next((f for f in verif.new_findings if f.rule_id == "API004"), None)
    assert new_api004 is not None, "API004 type mismatch must still be detected after name fix"

    assert new_api004.id in verif.still_existing_finding_ids
    assert new_api004.id not in verif.introduced_finding_ids

    # 4. Repeated scan returns identical finding IDs
    res2 = scan_project(str(target_dir))
    findings2 = res2["findings"]
    f2_api004 = next(f for f in findings2 if f["rule_id"] == "API004")
    assert f2_api004["id"] == new_api004.id

    # 5. Rollback restores original state
    rollback_res = rollback_patch(apply_result.backup_id, target_dir, findings2)
    assert rollback_res.status == "rolled_back"
    rb_verif = rollback_res.verification
    assert rb_verif is not None

    # After rollback, API003 is reintroduced
    assert api003["id"] in rb_verif.introduced_finding_ids
    res3 = scan_project(str(target_dir))
    f3_rules = {f["rule_id"] for f in res3["findings"]}
    assert "API003" in f3_rules
    assert "API004" in f3_rules


def test_finding_identity_preservation_across_unrelated_line_edits(tmp_path: Path):
    """
    Regression Test:
    Adding unrelated comments or lines to source files must NOT change finding IDs.
    """
    fixture_dir = Path(__file__).resolve().parent.parent / "fixtures" / "real-project-test"
    target_dir = tmp_path / "project"
    shutil.copytree(fixture_dir, target_dir)

    initial_scan = scan_project(str(target_dir))
    initial_ids = {f["id"]: f["rule_id"] for f in initial_scan["findings"]}

    # Insert unrelated lines at top of frontend api.ts and backend main.py
    fe_file = target_dir / "frontend" / "src" / "api.ts"
    fe_lines = fe_file.read_text(encoding="utf-8")
    fe_file.write_text("// Unrelated top comment line 1\n// Unrelated top comment line 2\n" + fe_lines, encoding="utf-8")

    be_file = target_dir / "backend" / "main.py"
    be_lines = be_file.read_text(encoding="utf-8")
    be_file.write_text("# Unrelated backend comment\n\n\n" + be_lines, encoding="utf-8")

    # Rescan
    post_edit_scan = scan_project(str(target_dir))
    post_edit_ids = {f["id"]: f["rule_id"] for f in post_edit_scan["findings"]}

    # All finding IDs should be identical despite line number shifts
    assert post_edit_ids == initial_ids

    # Verification comparison should show 100% unchanged
    verif = compare_scan_findings(initial_scan["findings"], post_edit_scan["findings"])
    assert len(verif.resolved_finding_ids) == 0
    assert len(verif.introduced_finding_ids) == 0
    assert len(verif.unchanged_finding_ids) == len(initial_scan["findings"])


def test_type_only_repair_behavior(tmp_path: Path):
    """
    Test type-only repair behavior:
    Updating parameter type in frontend resolves API004 while leaving API003 intact.
    """
    fixture_dir = Path(__file__).resolve().parent.parent / "fixtures" / "real-project-test"
    target_dir = tmp_path / "project"
    shutil.copytree(fixture_dir, target_dir)

    # Initial scan has both API003 and API004
    scan1 = scan_project(str(target_dir))
    f_api004 = next(f for f in scan1["findings"] if f["rule_id"] == "API004")
    f_api003 = next(f for f in scan1["findings"] if f["rule_id"] == "API003")

    proposal = propose_patch(Finding(**f_api004), target_dir)
    assert proposal.can_autofix is True
    assert proposal.rule_id == "API004"

    apply_result = apply_patch(proposal, target_dir, scan1["findings"])
    assert apply_result.status == "applied"
    verif = apply_result.verification

    # API004 resolved, API003 still exists
    assert f_api004["id"] in verif.resolved_finding_ids
    assert f_api003["id"] not in verif.resolved_finding_ids
    assert f_api003["id"] in verif.still_existing_finding_ids
    assert len(verif.introduced_finding_ids) == 0


def test_patch_collision_identical_functions_leaves_first_unchanged(tmp_path: Path):
    """
    Regression Test for Phase 4A (Patch Collision):
    When two functions in the same file contain identical code, repairing the second function
    must strictly modify only the second function, leaving the first function untouched.
    """
    fixture_dir = Path(__file__).resolve().parent.parent / "fixtures" / "real-project-test"
    target_dir = tmp_path / "project"
    shutil.copytree(fixture_dir, target_dir)

    fe_file = target_dir / "frontend" / "src" / "api.ts"
    fe_content = fe_file.read_text(encoding="utf-8")

    # Add a second function identical to getUserProfile right after it
    second_func = (
        "\n\nexport async function getSecondUserProfile(userId: string): Promise<UserProfile> {\n"
        "  const res = await fetch(`/api/users/${userId}`);\n"
        "  return res.json() as Promise<UserProfile>;\n"
        "}\n"
    )
    fe_file.write_text(fe_content + second_func, encoding="utf-8")

    # Run scan to locate both findings
    scan = scan_project(str(target_dir))
    findings = scan["findings"]
    api003_findings = [f for f in findings if f["rule_id"] == "API003"]
    assert len(api003_findings) == 2, f"Expected 2 API003 findings, found {len(api003_findings)}"

    # Sort by line number to differentiate first and second function
    f1 = min(api003_findings, key=lambda f: f["evidence"][0]["line"])
    f2 = max(api003_findings, key=lambda f: f["evidence"][0]["line"])
    assert f1["evidence"][0]["line"] < f2["evidence"][0]["line"]

    # Propose patch specifically for the second function
    proposal = propose_patch(Finding(**f2), target_dir)
    assert proposal.can_autofix is True
    assert proposal.validation_status == "valid"
    assert proposal.start_line > f1["evidence"][0]["line"]
    assert "getSecondUserProfile" in proposal.original_code
    assert "user_id" in proposal.replacement_code

    # Apply the patch
    apply_result = apply_patch(proposal, target_dir, findings)
    assert apply_result.status == "applied"
    assert apply_result.backup_id is not None

    # After repair, only 1 API003 finding remains (for the first function)
    new_api003 = [f for f in apply_result.verification.new_findings if f.rule_id == "API003"]
    assert len(new_api003) == 1
    assert new_api003[0].evidence[0].line == f1["evidence"][0]["line"]

    # Verify disk content: first function MUST NOT be touched, second function MUST be updated
    content_after = fe_file.read_text(encoding="utf-8")

    # First function still has userId: string and /api/users/${userId}
    assert "export async function getUserProfile(userId: string): Promise<UserProfile>" in content_after
    assert "  const res = await fetch(`/api/users/${userId}`);" in content_after

    # Second function is updated to user_id
    assert "export async function getSecondUserProfile(user_id: string): Promise<UserProfile>" in content_after
    assert "  const res = await fetch(`/api/users/${user_id}`);" in content_after

    # Verify rollback
    rollback_result = rollback_patch(apply_result.backup_id, target_dir, apply_result.verification.new_findings)
    assert rollback_result.status == "rolled_back"

    content_restored = fe_file.read_text(encoding="utf-8")
    assert "export async function getSecondUserProfile(userId: string): Promise<UserProfile>" in content_restored
    assert "  const res = await fetch(`/api/users/${userId}`);" in content_restored


def test_direct_collision_identical_code_in_multiple_functions(tmp_path: Path):
    """
    Verify that when lines in multiple functions are 100% identical,
    patching the N-th occurrence modifies only that occurrence and not earlier ones.
    """
    target_dir = tmp_path / "project"
    fe_dir = target_dir / "frontend" / "src"
    fe_dir.mkdir(parents=True, exist_ok=True)
    sample_file = fe_dir / "items.ts"

    # Three functions with identical fetch lines
    sample_content = (
        "export function fetchOne() {\n"
        "  return fetch('/api/items', { method: 'POST' });\n"
        "}\n\n"
        "export function fetchTwo() {\n"
        "  return fetch('/api/items', { method: 'POST' });\n"
        "}\n\n"
        "export function fetchThree() {\n"
        "  return fetch('/api/items', { method: 'POST' });\n"
        "}\n"
    )
    sample_file.write_text(sample_content, encoding="utf-8")
    content_hash = hashlib.sha256(sample_content.encode("utf-8")).hexdigest()

    # Target line 6 (fetchTwo's fetch call)
    target_line = "  return fetch('/api/items', { method: 'POST' });\n"
    replacement_line = "  return fetch('/api/items', { method: 'GET' });\n"

    proposal = PatchProposal(
        finding_id="f_test_collision",
        rule_id="API002",
        file="frontend/src/items.ts",
        start_line=6,
        end_line=6,
        original_code=target_line,
        replacement_code=replacement_line,
        explanation="Update HTTP method",
        confidence=1.0,
        can_autofix=True,
        validation_status="valid",
        content_hash=content_hash,
        diff="",
    )

    result = apply_patch(proposal, target_dir)
    assert result.status == "applied"
    assert result.backup_id is not None

    updated_content = sample_file.read_text(encoding="utf-8")
    lines = updated_content.splitlines(keepends=True)

    # Line 2 (fetchOne) must be unchanged ('POST')
    assert lines[1] == "  return fetch('/api/items', { method: 'POST' });\n"
    # Line 6 (fetchTwo) must be changed ('GET')
    assert lines[5] == "  return fetch('/api/items', { method: 'GET' });\n"
    # Line 10 (fetchThree) must be unchanged ('POST')
    assert lines[9] == "  return fetch('/api/items', { method: 'POST' });\n"

    # Rollback restores line 6 to 'POST'
    rb_result = rollback_patch(result.backup_id, target_dir)
    assert rb_result.status == "rolled_back"
    restored_lines = sample_file.read_text(encoding="utf-8").splitlines(keepends=True)
    assert restored_lines[5] == "  return fetch('/api/items', { method: 'POST' });\n"


def test_apply_patch_rejects_ambiguous_and_unsupported(temp_project: Path):
    """Verify that apply_patch rejects proposals with ambiguous or unsupported validation status."""
    proposal_ambiguous = PatchProposal(
        finding_id="f_ambig",
        rule_id="API001",
        file="frontend/src/api.ts",
        start_line=10,
        end_line=10,
        original_code="foo",
        replacement_code="bar",
        explanation="ambiguous",
        confidence=0.5,
        can_autofix=False,
        validation_status="ambiguous",
        content_hash="dummy",
        diff="",
    )
    res = apply_patch(proposal_ambiguous, temp_project)
    assert res.status == "failed"
    assert "ambiguous" in res.message

    proposal_unsupported = PatchProposal(
        finding_id="f_unsupp",
        rule_id="API010",
        file="frontend/src/api.ts",
        start_line=10,
        end_line=10,
        original_code="foo",
        replacement_code="bar",
        explanation="unsupported",
        confidence=0.5,
        can_autofix=False,
        validation_status="unsupported",
        content_hash="dummy",
        diff="",
    )
    res2 = apply_patch(proposal_unsupported, temp_project)
    assert res2.status == "failed"
    assert "unsupported" in res2.message


def test_apply_patch_rejects_mismatched_target_excerpt(temp_project: Path):
    """Verify that apply_patch rejects proposals where target code does not match line range."""
    fe_file = temp_project / "frontend" / "src" / "api.ts"
    content = fe_file.read_text(encoding="utf-8")
    content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()

    # Provide correct hash, but original_code does not match the content at lines 5-6
    proposal = PatchProposal(
        finding_id="f_mismatch",
        rule_id="API003",
        file="frontend/src/api.ts",
        start_line=5,
        end_line=6,
        original_code="// This text does not exist at lines 5-6\n",
        replacement_code="// replacement\n",
        explanation="Mismatched code excerpt test",
        confidence=0.9,
        can_autofix=True,
        validation_status="valid",
        content_hash=content_hash,
        diff="",
    )
    res = apply_patch(proposal, temp_project)
    assert res.status == "stale"
    assert "Target code excerpt at specified line range no longer matches" in res.message


def test_apply_patch_rejects_out_of_bounds_lines(temp_project: Path):
    """Verify that apply_patch rejects proposals with line ranges outside the file boundaries."""
    fe_file = temp_project / "frontend" / "src" / "api.ts"
    content = fe_file.read_text(encoding="utf-8")
    content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()

    # Out of bounds lines
    proposal_oob = PatchProposal(
        finding_id="f_oob",
        rule_id="API003",
        file="frontend/src/api.ts",
        start_line=5000,
        end_line=5005,
        original_code="something",
        replacement_code="replacement",
        explanation="OOB test",
        confidence=0.9,
        can_autofix=True,
        validation_status="valid",
        content_hash=content_hash,
        diff="",
    )
    res = apply_patch(proposal_oob, temp_project)
    assert res.status == "failed"
    assert "out of bounds" in res.message

    # Invalid range: end_line < start_line
    proposal_inverted = PatchProposal(
        finding_id="f_inverted",
        rule_id="API003",
        file="frontend/src/api.ts",
        start_line=10,
        end_line=5,
        original_code="something",
        replacement_code="replacement",
        explanation="Inverted range test",
        confidence=0.9,
        can_autofix=True,
        validation_status="valid",
        content_hash=content_hash,
        diff="",
    )
    res2 = apply_patch(proposal_inverted, temp_project)
    assert res2.status == "failed"
    assert "out of bounds" in res2.message


def test_apply_patch_rejects_missing_target_file(temp_project: Path):
    """Verify that apply_patch rejects proposals targeting deleted or nonexistent files."""
    proposal = PatchProposal(
        finding_id="f_missing",
        rule_id="API003",
        file="frontend/src/does_not_exist.ts",
        start_line=1,
        end_line=2,
        original_code="abc",
        replacement_code="def",
        explanation="Missing file test",
        confidence=0.9,
        can_autofix=True,
        validation_status="valid",
        content_hash="abcd",
        diff="",
    )
    res = apply_patch(proposal, temp_project)
    assert res.status == "stale"
    assert "Target file no longer exists" in res.message


def test_apply_patch_rejects_path_traversal(temp_project: Path):
    """Verify that apply_patch rejects proposals attempting path traversal."""
    proposal = PatchProposal(
        finding_id="f_traversal",
        rule_id="API003",
        file="../../etc/passwd",
        start_line=1,
        end_line=2,
        original_code="root:x:0:0",
        replacement_code="nobody",
        explanation="Traversal test",
        confidence=0.9,
        can_autofix=True,
        validation_status="valid",
        content_hash="abcd",
        diff="",
    )
    res = apply_patch(proposal, temp_project)
    assert res.status == "failed"
    assert "Path validation failed" in res.message


def test_rollback_rejects_invalid_or_traversal_backup_id(temp_project: Path):
    """Verify that rollback_patch and BackupManager strictly validate backup_id against traversal."""
    # 1. Directory traversal in backup_id
    res_traversal = rollback_patch("../../etc/passwd", temp_project)
    assert res_traversal.status == "failed"
    assert "Invalid backup ID format" in res_traversal.message

    # 2. Malformed backup_id
    res_malformed = rollback_patch("bk_not_a_valid_id", temp_project)
    assert res_malformed.status == "failed"
    assert "Invalid backup ID format" in res_malformed.message

    # 3. Direct BackupManager call
    with pytest.raises(ValueError, match="Invalid backup ID format"):
        BackupManager.restore_backup(temp_project, "../../sensitive_dir")

    # 4. API endpoint rejects invalid backup_id with 400
    from fastapi.testclient import TestClient
    from backend.api.main import app
    client = TestClient(app)
    response = client.post("/api/repair/rollback", json={
        "project_path": str(temp_project),
        "backup_id": "../../etc/passwd",
    })
    assert response.status_code == 400
    assert "Invalid backup ID format" in response.json()["detail"]


def test_python_311_fstring_compatibility_no_backslashes_in_expressions():
    """Verify that no file in backend/scanner contains backslashes inside f-string expressions.

    Python 3.11 and earlier (pre-PEP 701) rejects backslashes inside f-string {...}
    with 'SyntaxError: f-string expression part cannot include a backslash'.
    """
    import ast

    scanner_root = Path(__file__).resolve().parent.parent / "backend" / "scanner"
    py_files = list(scanner_root.glob("**/*.py"))
    assert len(py_files) >= 10, "Expected to find scanner python files"

    violations = []
    for py_file in py_files:
        src = py_file.read_text(encoding="utf-8")
        tree = ast.parse(src, filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.JoinedStr):
                for val in node.values:
                    if isinstance(val, ast.FormattedValue):
                        segment = ast.get_source_segment(src, val)
                        if segment and ("\\" in segment):
                            violations.append(f"{py_file.name}:{node.lineno} -> {segment}")

    assert not violations, f"Found Python <= 3.11 incompatible f-string expressions: {violations}"


def test_generate_diff_path_formatting():
    """Verify _generate_diff outputs forward slashes in a/ and b/ headers on both Windows and POSIX."""
    from ghostflow.repair import _generate_diff
    diff = _generate_diff(["old"], ["new"], r"src\api\client.ts")
    assert "--- a/src/api/client.ts" in diff
    assert "+++ b/src/api/client.ts" in diff
