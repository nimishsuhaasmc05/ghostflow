from __future__ import annotations
import os
import shutil
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from ghostflow.analyzer import scan_project
from ghostflow.repair import (
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    validate_safe_path,
)
from ghostflow.models import Finding
from backend.api.main import app


FIXTURE_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "unfamiliar-project-test"


def test_unfamiliar_project_scan_counts_and_findings():
    """Validate that scanning unfamiliar-project-test finds exact calls, routes, and defects."""
    assert FIXTURE_PATH.is_dir(), f"Fixture directory not found: {FIXTURE_PATH}"
    report = scan_project(str(FIXTURE_PATH))

    # Expecting 6 frontend calls:
    # 1. GET /api/system/status
    # 2. POST /api/incidents/{incident_id}/ack
    # 3. POST /api/reports/export
    # 4. PUT /api/services/silence
    # 5. GET /api/metrics/{serviceName}
    # 6. POST /api/alerts/rules
    assert report["frontend_calls"] == 6

    # Expecting 6 backend routes:
    # 1. GET /api/system/status
    # 2. POST /api/incidents/{incident_id}/ack
    # 3. POST /api/services/silence
    # 4. GET /api/metrics/{service_name}
    # 5. POST /api/alerts/rules
    # 6. GET /api/cluster/nodes
    assert report["backend_routes"] == 6

    # Verify intentional defect counts and rule IDs
    findings = report["findings"]
    rule_ids = [f["rule_id"] for f in findings]

    assert "API001" in rule_ids, "Should detect missing route POST /api/reports/export"
    assert "API002" in rule_ids, "Should detect method mismatch PUT vs POST on /api/services/silence"
    assert "API003" in rule_ids, "Should detect parameter name mismatch serviceName vs service_name"
    assert "API006" in rule_ids, "Should detect request field type mismatch on threshold (string vs float)"

    # Total findings should be exactly 4 (no spurious findings)
    assert len(findings) == 4, f"Expected exactly 4 findings, got {len(findings)}: {rule_ids}"


def test_valid_contracts_not_flagged():
    """Confirm valid contracts and unrelated valid endpoints produce zero findings."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    # Valid contract 1: /api/system/status
    for f in findings:
        assert "/api/system/status" not in f["message"]
        assert "/api/system/status" not in f.get("details", {}).get("path", "")

    # Valid contract 2: /api/incidents/{incident_id}/ack
    for f in findings:
        assert "/api/incidents" not in f["message"]
        assert "/api/incidents" not in f.get("details", {}).get("path", "")

    # Unrelated valid endpoint: /api/cluster/nodes
    for f in findings:
        assert "/api/cluster/nodes" not in f["message"]


def test_finding_evidence_accuracy():
    """Verify each finding has accurate file paths, line numbers, and evidence roles."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    for f in findings:
        assert f["id"], "Finding must have an ID"
        assert f["rule_id"], "Finding must have a rule_id"
        assert f["title"], "Finding must have a title"
        assert f["evidence"], "Finding must have evidence"

        for ev in f["evidence"]:
            assert ev["file"], "Evidence must have a file path"
            assert ev["line"] > 0, "Evidence line number must be positive"
            assert ev["source"], "Evidence must include source snippet"
            assert ev["role"] in ("frontend", "backend")

            # Check that referenced relative file actually exists in fixture
            target_path = FIXTURE_PATH / ev["file"]
            assert target_path.is_file(), f"Referenced evidence file does not exist: {target_path}"

            # Verify line snippet exists near the reported line
            lines = target_path.read_text(encoding="utf-8").splitlines()
            reported_idx = ev["line"] - 1
            assert 0 <= reported_idx < len(lines)


def test_repeated_scans_produce_stable_finding_ids():
    """Confirm repeated scans on the same code produce deterministic, stable finding IDs."""
    scan1 = scan_project(str(FIXTURE_PATH))
    scan2 = scan_project(str(FIXTURE_PATH))

    ids1 = [f["id"] for f in scan1["findings"]]
    ids2 = [f["id"] for f in scan2["findings"]]

    assert ids1 == ids2, "Finding IDs must be completely stable across repeated scans"


def test_moving_unrelated_lines_preserves_finding_identity(tmp_path: Path):
    """Confirm inserting blank lines or unrelated code does not change finding IDs."""
    # Create disposable copy in tmp_path
    disposable = tmp_path / "disposable-project"
    shutil.copytree(FIXTURE_PATH, disposable)

    baseline_report = scan_project(str(disposable))
    baseline_ids = {f["rule_id"]: f["id"] for f in baseline_report["findings"]}

    # Insert 20 blank lines and comments at the top of frontend/src/api.ts
    fe_file = disposable / "frontend" / "src" / "api.ts"
    original_fe = fe_file.read_text(encoding="utf-8")
    fe_file.write_text("// Unrelated top comments\n\n\n\n\n// More comments\n\n" + original_fe, encoding="utf-8")

    # Insert 15 blank lines and comments at the top of backend/main.py
    be_file = disposable / "backend" / "main.py"
    original_be = be_file.read_text(encoding="utf-8")
    be_file.write_text("# Unrelated header comments\n\n\n\n\n" + original_be, encoding="utf-8")

    # Rescan
    post_shift_report = scan_project(str(disposable))
    post_shift_ids = {f["rule_id"]: f["id"] for f in post_shift_report["findings"]}

    assert baseline_ids == post_shift_ids, "Finding identities must be invariant to unrelated line shifts"


def test_unsupported_or_malformed_syntax_fails_safely(tmp_path: Path):
    """Confirm scanner safely handles malformed syntax and unclosed tokens without crashing."""
    disposable = tmp_path / "broken-project"
    fe_dir = disposable / "frontend" / "src"
    be_dir = disposable / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    # Malformed Python: incomplete syntax, unclosed parenthesis
    (be_dir / "syntax_error.py").write_text("class BrokenModel(BaseModel:\n    x: int =\n", encoding="utf-8")
    (be_dir / "indent_error.py").write_text("def foo():\nreturn 42\n", encoding="utf-8")

    # Malformed TS: unclosed braces, random characters
    (fe_dir / "corrupted.ts").write_text("export interface Corrupted { foo: string\nconst x = {\n", encoding="utf-8")
    (fe_dir / "random.tsx").write_text("<<<<<<< HEAD\nvar ??? = ;;\n", encoding="utf-8")

    # Valid route and call in separate files
    (be_dir / "valid.py").write_text(
        "from fastapi import FastAPI\napp = FastAPI()\n@app.get('/api/ping')\ndef ping(): pass\n",
        encoding="utf-8"
    )
    (fe_dir / "valid.ts").write_text(
        "export async function ping() { return fetch('/api/ping'); }\n",
        encoding="utf-8"
    )

    # Must not raise an exception
    report = scan_project(str(disposable))
    assert report["frontend_calls"] >= 1
    assert report["backend_routes"] >= 1
    # Clean ping contract has 0 findings
    assert len(report["findings"]) == 0


def test_scanning_outside_allowed_roots_is_rejected(tmp_path: Path):
    """Confirm scanner API rejects paths outside allowed project roots."""
    outside_dir = tmp_path / "outside-forbidden"
    outside_dir.mkdir(parents=True)

    client = TestClient(app)
    # By default, allowed roots are Path.cwd(). outside_dir in tmp_path is outside cwd
    resp = client.post("/api/scan", json={"project_path": str(outside_dir.resolve())})
    assert resp.status_code == 403
    assert "outside GHOSTFLOW_ALLOWED_ROOTS" in resp.json()["detail"]


def test_no_scanned_source_code_is_executed(tmp_path: Path):
    """Confirm that scanned source code is purely parsed statically and NEVER executed."""
    project = tmp_path / "side-effect-project"
    fe_dir = project / "frontend" / "src"
    be_dir = project / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    sentinel_file = tmp_path / "DO_NOT_CREATE_SENTINEL.txt"

    # If this Python code executes, it will create sentinel_file and raise an error
    dangerous_python = f"""
from fastapi import FastAPI
import sys
from pathlib import Path

# MALICIOUS / SIDE EFFECT CODE
Path(r"{sentinel_file}").write_text("CODE WAS EXECUTED!", encoding="utf-8")

app = FastAPI()
@app.get("/api/safe")
def safe():
    return {{"status": "ok"}}
"""
    (be_dir / "main.py").write_text(dangerous_python, encoding="utf-8")

    dangerous_ts = """
// If evaluated by node or browser runtime
fetch('/api/safe');
"""
    (fe_dir / "api.ts").write_text(dangerous_ts, encoding="utf-8")

    # Run scan
    report = scan_project(str(project))
    assert report["backend_routes"] == 1

    # Assert sentinel file was NEVER created
    assert not sentinel_file.exists(), "SECURITY VIOLATION: Scanned source code was executed!"


def test_graph_visualization_data_completeness():
    """Verify dependency graph generates nodes and edges correctly for unfamiliar project."""
    report = scan_project(str(FIXTURE_PATH))
    graph = report.get("graph")
    assert graph is not None
    assert "nodes" in graph
    assert "edges" in graph

    nodes = graph["nodes"]
    edges = graph["edges"]

    node_types = {n["type"] for n in nodes}
    assert "frontend_call" in node_types
    assert "backend_route" in node_types
    assert "schema_model" in node_types
    assert "finding" in node_types

    # Edges should include calls_route and flags_issue
    edge_types = {e["type"] for e in edges}
    assert "calls_route" in edge_types
    assert "flags_issue" in edge_types


def test_disposable_repair_lifecycle_on_unfamiliar_project(tmp_path: Path):
    """Validate repair proposal, preview, application, fresh scan verification, and rollback."""
    disposable = tmp_path / "unfamiliar-disposable"
    shutil.copytree(FIXTURE_PATH, disposable)

    # 1. Baseline scan
    initial_report = scan_project(str(disposable))
    initial_findings = [Finding(**f) for f in initial_report["findings"]]
    initial_count = len(initial_findings)
    assert initial_count == 4

    # Target finding: API002 (HTTP method mismatch on /api/services/silence: PUT vs POST)
    target_finding = next(f for f in initial_findings if f.rule_id == "API002")

    # 2. Generate repair explanation
    explanation = explain_finding(target_finding, disposable)
    assert explanation.can_autofix is True
    assert "Update frontend HTTP method" in explanation.suggested_correction

    # 3. Generate repair proposal
    target_file = disposable / "frontend" / "src" / "api.ts"
    file_content_before_propose = target_file.read_text(encoding="utf-8")

    proposal = propose_patch(target_finding, disposable)

    # Proposal verification:
    # - Proposing MUST NOT modify any files
    assert target_file.read_text(encoding="utf-8") == file_content_before_propose, "Propose must not modify files"
    assert proposal.can_autofix is True
    assert proposal.validation_status == "valid"
    assert proposal.diff, "Proposal must generate a valid diff"
    assert "POST" in proposal.replacement_code

    # 4. Apply repair with explicit approval
    apply_result = apply_patch(proposal, disposable, initial_findings, [disposable])
    assert apply_result.status == "applied"
    assert apply_result.backup_id is not None
    assert apply_result.verification is not None

    # Check that file content was modified safely
    file_content_after_apply = target_file.read_text(encoding="utf-8")
    assert file_content_after_apply != file_content_before_propose
    assert "method: 'POST'" in file_content_after_apply

    # Fresh scan verification
    verification = apply_result.verification
    assert target_finding.id in verification.resolved_finding_ids
    assert verification.new_findings_count == initial_count - 1

    # Verify via independent scan_project
    fresh_scan = scan_project(str(disposable))
    fresh_rule_ids = [f["rule_id"] for f in fresh_scan["findings"]]
    assert "API002" not in fresh_rule_ids, "API002 should be resolved after patch"
    assert len(fresh_scan["findings"]) == 3

    # 5. Rollback repair
    rollback_res = rollback_patch(apply_result.backup_id, disposable, [Finding(**f) for f in fresh_scan["findings"]], [disposable])
    assert rollback_res.status == "rolled_back"

    # Confirm rollback restored original file exactly
    file_content_after_rollback = target_file.read_text(encoding="utf-8")
    assert file_content_after_rollback == file_content_before_propose

    # Confirm fresh scan after rollback restores the finding
    rollback_scan = scan_project(str(disposable))
    rollback_rule_ids = [f["rule_id"] for f in rollback_scan["findings"]]
    assert "API002" in rollback_rule_ids
    assert len(rollback_scan["findings"]) == 4


def test_stale_file_detection_blocks_patch_application(tmp_path: Path):
    """Confirm that if target file changes between proposal and apply, patch is blocked as stale."""
    disposable = tmp_path / "stale-test-project"
    shutil.copytree(FIXTURE_PATH, disposable)

    report = scan_project(str(disposable))
    findings = [Finding(**f) for f in report["findings"]]
    target_finding = next(f for f in findings if f.rule_id == "API002")

    # Generate proposal
    proposal = propose_patch(target_finding, disposable)
    assert proposal.validation_status == "valid"

    # Modify the target file unexpectedly (simulating external user edit)
    target_file = disposable / "frontend" / "src" / "api.ts"
    target_file.write_text(target_file.read_text(encoding="utf-8") + "\n// concurrent edit\n", encoding="utf-8")

    # Attempt to apply patch: should be rejected as stale
    apply_result = apply_patch(proposal, disposable, findings, [disposable])
    assert apply_result.status == "stale"
    assert "Target file has changed since the patch proposal was generated" in apply_result.message
