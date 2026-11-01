from __future__ import annotations

import copy
import hashlib
import json
import os
import shutil
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.scanner.ghostflow.models import Evidence, Finding
from backend.scanner.ghostflow.repair_models import (
    IntelligentRepairProposal,
    PatchHunk,
    ProposalApprovalState,
    ProposalFile,
    ProposalOrigin,
    ProposalVerificationPlan,
)
from backend.scanner.ghostflow.proposal_store import (
    ServerProposalStore,
    ProposalNotFoundError,
    ProposalExpiredError,
    ProposalStaleError,
    ProposalTamperedError,
    ProposalAlreadyAppliedError,
    ProposalProjectMismatchError,
)
from backend.scanner.ghostflow.proposal_generator import (
    generate_deterministic_proposal,
    ProposalGenerationError,
    UnsupportedRepairRuleError,
    InsufficientEvidenceError,
)

client = TestClient(app)


def sha256_str(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


@pytest.fixture
def proposal_workspace(tmp_path: Path) -> Path:
    """Create a temporary project workspace with realistic frontend API calls and backend routes."""
    proj = tmp_path / "test_app"
    proj.mkdir()

    fe_file = proj / "frontend" / "src" / "api.ts"
    fe_file.parent.mkdir(parents=True)
    fe_file.write_text(
        "export async function getUsers() {\n"
        "  return fetch('/api/users', {\n"
        "    method: 'GET'\n"
        "  });\n"
        "}\n\n"
        "export async function getUser(userId: string) {\n"
        "  return fetch(`/api/users/${userId}`);\n"
        "}\n",
        encoding="utf-8",
    )

    other_fe = proj / "frontend" / "src" / "admin.ts"
    other_fe.write_text(
        "export async function getAdminUsers() {\n"
        "  return fetch('/api/users', {\n"
        "    method: 'GET'\n"
        "  });\n"
        "}\n",
        encoding="utf-8",
    )

    be_file = proj / "backend" / "main.py"
    be_file.parent.mkdir(parents=True)
    be_file.write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n\n"
        "@app.post('/api/users')\n"
        "def create_user():\n"
        "    return {'created': True}\n\n"
        "@app.get('/api/users/{user_id}')\n"
        "def get_user_by_id(user_id: str):\n"
        "    return {'user_id': user_id}\n",
        encoding="utf-8",
    )

    return proj


# -----------------------------------------------------------------------------
# 1. Single-Finding Proposal
# -----------------------------------------------------------------------------
def test_single_finding_proposal(proposal_workspace: Path):
    f_api002 = Finding(
        id="f_api002_1",
        rule_id="API002",
        title="HTTP method mismatch on /api/users",
        severity="high",
        confidence=1.0,
        message="Frontend sends GET, backend expects POST",
        recommendation="Update method to POST",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch('/api/users', { method: 'GET' })"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post('/api/users')"),
        ],
        details={"backend_methods": ["POST"], "frontend_method": "GET"},
    )

    orig_fe_bytes = (proposal_workspace / "frontend/src/api.ts").read_bytes()

    proposal = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_api002_1",
        findings=[f_api002],
    )

    assert proposal.proposal_id.startswith("prop_")
    assert proposal.target_finding_ids == ["f_api002_1"]
    assert len(proposal.affected_files) == 1

    aff_file = proposal.affected_files[0]
    assert aff_file.rel_path == "frontend/src/api.ts"
    assert len(aff_file.hunks) == 1
    assert "method: 'POST'" in aff_file.hunks[0].replacement_content
    assert aff_file.original_file_sha256 == hashlib.sha256(orig_fe_bytes).hexdigest()
    assert "+    method: 'POST'" in aff_file.diff
    assert proposal.can_autofix is True
    assert proposal.approval_state == ProposalApprovalState.PENDING_REVIEW


# -----------------------------------------------------------------------------
# 2. Multiple Findings Sharing One Root Cause
# -----------------------------------------------------------------------------
def test_multiple_findings_sharing_one_root_cause(proposal_workspace: Path):
    f1 = Finding(
        id="f_api002_1",
        rule_id="API002",
        title="HTTP method mismatch in api.ts",
        severity="high",
        confidence=1.0,
        message="Frontend sends GET, backend expects POST",
        recommendation="Update method to POST",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch('/api/users')"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post('/api/users')"),
        ],
        details={"backend_methods": ["POST"], "frontend_method": "GET"},
    )
    f2 = Finding(
        id="f_api002_2",
        rule_id="API002",
        title="HTTP method mismatch in admin.ts",
        severity="high",
        confidence=1.0,
        message="Frontend sends GET, backend expects POST",
        recommendation="Update method to POST",
        evidence=[
            Evidence(role="frontend", file="frontend/src/admin.ts", line=2, source="fetch('/api/users')"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post('/api/users')"),
        ],
        details={"backend_methods": ["POST"], "frontend_method": "GET"},
    )

    root_causes = [
        {
            "candidate_id": "rc_shared_method_defect",
            "relationship_type": "shared_endpoint_defects",
            "description": "2 callers invoke /api/users with mismatched GET method",
            "finding_ids": ["f_api002_1", "f_api002_2"],
        }
    ]

    proposal = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="rc_shared_method_defect",
        findings=[f1, f2],
        root_causes=root_causes,
    )

    assert proposal.root_cause_id == "rc_shared_method_defect"
    assert set(proposal.target_finding_ids) == {"f_api002_1", "f_api002_2"}
    assert len(proposal.affected_files) == 2

    paths = {f.rel_path for f in proposal.affected_files}
    assert paths == {"frontend/src/api.ts", "frontend/src/admin.ts"}


# -----------------------------------------------------------------------------
# 3. Multiple Files in One Proposal
# -----------------------------------------------------------------------------
def test_multiple_files_in_one_proposal(proposal_workspace: Path):
    f1 = Finding(
        id="f_call_1",
        rule_id="API002",
        title="Mismatch 1",
        severity="high",
        confidence=1.0,
        message="Mismatch in api.ts",
        recommendation="Fix 1",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )
    f2 = Finding(
        id="f_call_2",
        rule_id="API002",
        title="Mismatch 2",
        severity="high",
        confidence=1.0,
        message="Mismatch in admin.ts",
        recommendation="Fix 2",
        evidence=[
            Evidence(role="frontend", file="frontend/src/admin.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    root_causes = [
        {
            "candidate_id": "rc_multi_file",
            "finding_ids": ["f_call_1", "f_call_2"],
            "description": "Multi file defect",
        }
    ]

    proposal = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="rc_multi_file",
        findings=[f1, f2],
        root_causes=root_causes,
    )

    assert len(proposal.affected_files) == 2
    for p_file in proposal.affected_files:
        assert p_file.original_file_sha256 != p_file.replacement_file_sha256
        assert len(p_file.hunks) >= 1
        assert p_file.diff != ""


# -----------------------------------------------------------------------------
# 4. Unrelated Findings Not Grouped
# -----------------------------------------------------------------------------
def test_unrelated_findings_not_grouped(proposal_workspace: Path):
    f_related = Finding(
        id="f_rel_1",
        rule_id="API002",
        title="Related",
        severity="high",
        confidence=1.0,
        message="Related",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )
    f_unrelated = Finding(
        id="f_unrelated",
        rule_id="API002",
        title="Unrelated finding",
        severity="high",
        confidence=1.0,
        message="Unrelated",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/admin.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    root_causes = [
        {
            "candidate_id": "rc_group_a",
            "finding_ids": ["f_rel_1"],
            "description": "Group A only",
        }
    ]

    proposal = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="rc_group_a",
        findings=[f_related, f_unrelated],
        root_causes=root_causes,
    )

    assert proposal.target_finding_ids == ["f_rel_1"]
    assert "f_unrelated" not in proposal.target_finding_ids
    assert len(proposal.affected_files) == 1
    assert proposal.affected_files[0].rel_path == "frontend/src/api.ts"


# -----------------------------------------------------------------------------
# 5. Unsupported Finding Rejection
# -----------------------------------------------------------------------------
def test_unsupported_finding_rejection(proposal_workspace: Path):
    f_api001 = Finding(
        id="f_api001",
        rule_id="API001",
        title="Missing route",
        severity="high",
        confidence=1.0,
        message="Route missing",
        recommendation="Create route",
        evidence=[],
    )

    with pytest.raises(UnsupportedRepairRuleError) as exc_info:
        generate_deterministic_proposal(
            project_root=proposal_workspace,
            target_id="f_api001",
            findings=[f_api001],
        )

    assert "API001" in str(exc_info.value)
    assert "SAFE_AUTOFIX_RULES" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 6. Missing Evidence Rejection
# -----------------------------------------------------------------------------
def test_missing_evidence_rejection(proposal_workspace: Path):
    # Finding has no frontend evidence
    f_no_ev = Finding(
        id="f_no_ev",
        rule_id="API002",
        title="Missing evidence",
        severity="high",
        confidence=1.0,
        message="Method mismatch",
        recommendation="Fix",
        evidence=[],
        details={"backend_methods": ["POST"]},
    )

    with pytest.raises(InsufficientEvidenceError) as exc_info:
        generate_deterministic_proposal(
            project_root=proposal_workspace,
            target_id="f_no_ev",
            findings=[f_no_ev],
        )

    assert "lacks frontend source evidence" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 7. Stale Proposal Rejection
# -----------------------------------------------------------------------------
def test_stale_proposal_rejection(proposal_workspace: Path):
    f = Finding(
        id="f_stale_test",
        rule_id="API002",
        title="Mismatch",
        severity="high",
        confidence=1.0,
        message="Mismatch",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    prop = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_stale_test",
        findings=[f],
    )

    # Edit target file externally on disk
    fe_file = proposal_workspace / "frontend/src/api.ts"
    fe_file.write_text("// developer external edit\n" + fe_file.read_text(), encoding="utf-8")

    with pytest.raises(ProposalStaleError) as exc_info:
        ServerProposalStore.get_proposal_record(proposal_workspace, prop.proposal_id)

    assert "drifted since generation" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 8. Proposal Expiration
# -----------------------------------------------------------------------------
def test_proposal_expiration(proposal_workspace: Path):
    f = Finding(
        id="f_exp_test",
        rule_id="API002",
        title="Mismatch",
        severity="high",
        confidence=1.0,
        message="Mismatch",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    prop = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_exp_test",
        findings=[f],
    )

    # Expire proposal manually in record file
    prop_file = proposal_workspace / ".ghostflow" / "proposals" / f"{prop.proposal_id}.json"
    data = json.loads(prop_file.read_text(encoding="utf-8"))
    data["expires_at"] = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    data["record_signature"] = ServerProposalStore._compute_record_signature(data)
    prop_file.write_text(json.dumps(data, indent=2), encoding="utf-8")

    with pytest.raises(ProposalExpiredError) as exc_info:
        ServerProposalStore.get_proposal_record(proposal_workspace, prop.proposal_id)

    assert "expired" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 9. Duplicate Proposal IDs
# -----------------------------------------------------------------------------
def test_duplicate_proposal_ids():
    ids = {ServerProposalStore.generate_proposal_id() for _ in range(100)}
    assert len(ids) == 100, "Collision detected in proposal ID generation!"


# -----------------------------------------------------------------------------
# 10. Project Identity Mismatch
# -----------------------------------------------------------------------------
def test_project_identity_mismatch(proposal_workspace: Path, tmp_path: Path):
    f = Finding(
        id="f_mismatch",
        rule_id="API002",
        title="Mismatch",
        severity="high",
        confidence=1.0,
        message="Mismatch",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    prop = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_mismatch",
        findings=[f],
    )

    other_project = tmp_path / "other_project"
    other_project.mkdir()
    # Copy proposal store file to other project
    other_store = other_project / ".ghostflow" / "proposals"
    other_store.mkdir(parents=True)
    shutil.copy(
        proposal_workspace / ".ghostflow" / "proposals" / f"{prop.proposal_id}.json",
        other_store / f"{prop.proposal_id}.json",
    )

    with pytest.raises(ProposalProjectMismatchError) as exc_info:
        ServerProposalStore.get_proposal_record(other_project, prop.proposal_id)

    assert "belongs to project" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 11. Modified Proposal Record Rejection (Tamper Detection)
# -----------------------------------------------------------------------------
def test_modified_proposal_record_rejection(proposal_workspace: Path):
    f = Finding(
        id="f_tamper",
        rule_id="API002",
        title="Mismatch",
        severity="high",
        confidence=1.0,
        message="Mismatch",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    prop = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_tamper",
        findings=[f],
    )

    # Tamper with proposal record on disk without updating signature
    prop_file = proposal_workspace / ".ghostflow" / "proposals" / f"{prop.proposal_id}.json"
    data = json.loads(prop_file.read_text(encoding="utf-8"))
    data["proposal"]["summary"] = "MALICIOUS MODIFIED SUMMARY"
    prop_file.write_text(json.dumps(data, indent=2), encoding="utf-8")

    with pytest.raises(ProposalTamperedError) as exc_info:
        ServerProposalStore.get_proposal_record(proposal_workspace, prop.proposal_id)

    assert "signature mismatch (tampering detected)" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 12. No Source File Changes During Proposal Generation (Read-Only Guarantee)
# -----------------------------------------------------------------------------
def test_no_source_file_changes_during_proposal_generation(proposal_workspace: Path):
    fe_file = proposal_workspace / "frontend/src/api.ts"
    be_file = proposal_workspace / "backend/main.py"

    initial_fe = fe_file.read_bytes()
    initial_be = be_file.read_bytes()

    f = Finding(
        id="f_readonly",
        rule_id="API002",
        title="Mismatch",
        severity="high",
        confidence=1.0,
        message="Mismatch",
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file="frontend/src/api.ts", line=2, source="fetch"),
            Evidence(role="backend", file="backend/main.py", line=4, source="@app.post"),
        ],
        details={"backend_methods": ["POST"]},
    )

    # Generate proposal
    prop = generate_deterministic_proposal(
        project_root=proposal_workspace,
        target_id="f_readonly",
        findings=[f],
    )

    assert prop is not None
    # Assert zero project source files were touched
    assert fe_file.read_bytes() == initial_fe
    assert be_file.read_bytes() == initial_be


# -----------------------------------------------------------------------------
# 13. Remote Repository Proposal Restrictions (API Check)
# -----------------------------------------------------------------------------
def test_remote_repository_proposal_restrictions():
    # Calling proposal generate with a remote GitHub URL must be rejected with 403 Forbidden
    from backend.api.main import generate_proposal_endpoint, GenerateProposalRequest
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        generate_proposal_endpoint(
            GenerateProposalRequest(
                project_path="https://github.com/owner/remote-repo",
                target_id="f_123",
            )
        )
    assert exc_info.value.status_code == 403
    assert "Remote or temporary repositories cannot be modified or repaired" in exc_info.value.detail
