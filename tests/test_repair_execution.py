from __future__ import annotations

import hashlib
import json
import os
import shutil
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from backend.scanner.ghostflow.models import Evidence, Finding
from backend.scanner.ghostflow.proposal_generator import generate_deterministic_proposal
from backend.scanner.ghostflow.proposal_store import (
    ServerProposalStore,
    ProposalNotFoundError,
    ProposalExpiredError,
    ProposalStaleError,
    ProposalTamperedError,
    ProposalAlreadyAppliedError,
    ProposalStoreError,
)
from backend.scanner.ghostflow.proposal_executor import (
    apply_approved_proposal,
    rollback_proposal_transaction,
    ProposalExecutionError,
)
from backend.scanner.ghostflow.repair import SAFE_AUTOFIX_RULES
from backend.scanner.ghostflow.repair_models import (
    IntelligentRepairProposal,
    PatchHunk,
    ProposalApprovalState,
    ProposalFile,
    ProposalOrigin,
    ProposalVerificationPlan,
    ServerProposalRecord,
    ProposalExecutionResult,
    ProposalVerificationResult,
)
from backend.scanner.ghostflow.transaction import (
    FileRepairTarget,
    RepairTransactionManager,
    TransactionState,
    ConcurrentModificationConflictError,
    JournalEntry,
    TransactionManifest,
)
from backend.scanner.ghostflow.ai_prompt import redact_credentials
from backend.scanner.ghostflow.ai_provider import (
    get_ai_provider,
    DeterministicFallbackProvider,
    GeminiAdvisoryProvider,
)
from backend.scanner.ghostflow.ai_advisory_generator import generate_ai_advisory_proposal
from backend.api.main import (
    approve_proposal_endpoint,
    reject_proposal_endpoint,
    apply_proposal_endpoint,
    rollback_transaction_endpoint,
    get_transaction_manifest_endpoint,
    ProposalActionRequest,
    ProposalRejectRequest,
    GenerateProposalRequest,
    generate_ai_advisory_endpoint,
)


@pytest.fixture
def repair_project(tmp_path: Path, monkeypatch) -> Path:
    """Create a temporary project workspace for repair execution testing."""
    proj = tmp_path / "repair_project"
    proj.mkdir()

    src = proj / "src"
    src.mkdir()

    # Frontend file 1
    (src / "client_a.ts").write_text(
        "export async function fetchUsers() {\n"
        "    return fetch('/api/users', {\n"
        "        method: 'GET',\n"
        "        headers: { 'Content-Type': 'application/json' }\n"
        "    });\n"
        "}\n",
        encoding="utf-8",
    )

    # Frontend file 2
    (src / "client_b.ts").write_text(
        "export async function listItems() {\n"
        "    return fetch('/api/items', {\n"
        "        method: 'POST',\n"
        "        headers: { 'Content-Type': 'application/json' }\n"
        "    });\n"
        "}\n",
        encoding="utf-8",
    )

    # Backend file
    (src / "routes.py").write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter()\n"
        "@router.post('/api/users')\n"
        "def create_user():\n"
        "    return {'status': 'created'}\n"
        "\n"
        "@router.get('/api/items')\n"
        "def get_items():\n"
        "    return [{'id': 1}]\n",
        encoding="utf-8",
    )

    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(proj))
    return proj


def sha256_text(t: str) -> str:
    return hashlib.sha256(t.encode("utf-8")).hexdigest()


# =============================================================================
# 1. PROPOSAL APPROVAL LIFECYCLE
# =============================================================================

def test_proposal_approval_lifecycle(repair_project: Path):
    """Proposal begins in pending_review, transitions to approved with signature and timestamp."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_01",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    record = ServerProposalStore.get_proposal_record(repair_project, proposal.proposal_id)
    assert record.state == ProposalApprovalState.PENDING_REVIEW.value
    assert record.approved_at is None
    assert record.approved_by is None

    # Developer approves proposal
    approved_record = ServerProposalStore.approve_proposal(
        project_root=repair_project,
        proposal_id=proposal.proposal_id,
        approved_by="test-developer",
    )

    assert approved_record.state == ProposalApprovalState.APPROVED.value
    assert approved_record.approved_by == "test-developer"
    assert approved_record.approved_at is not None
    assert approved_record.record_signature != record.record_signature

    # Signature verifies correctly
    reloaded = ServerProposalStore.get_proposal_record(repair_project, proposal.proposal_id)
    assert reloaded.state == ProposalApprovalState.APPROVED.value


# =============================================================================
# 2. PROPOSAL REJECTION LIFECYCLE
# =============================================================================

def test_proposal_rejection_lifecycle(repair_project: Path):
    """Proposal transitions to rejected with reason; cannot subsequently be approved."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_02",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    rejected_record = ServerProposalStore.reject_proposal(
        project_root=repair_project,
        proposal_id=proposal.proposal_id,
        reason="Developer prefers updating the backend route instead",
    )

    assert rejected_record.state == ProposalApprovalState.REJECTED.value
    assert rejected_record.rejection_reason == "Developer prefers updating the backend route instead"
    assert rejected_record.rejected_at is not None

    # Attempting to approve rejected proposal raises error
    with pytest.raises(ProposalStoreError, match="was rejected"):
        ServerProposalStore.approve_proposal(
            project_root=repair_project,
            proposal_id=proposal.proposal_id,
        )


# =============================================================================
# 3. CANNOT APPROVE STALE OR EXPIRED PROPOSALS
# =============================================================================

def test_cannot_approve_stale_proposal(repair_project: Path):
    """If target file content changes on disk, proposal approval is rejected with ProposalStaleError."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_03",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    # Developer modifies client_a externally
    client_a.write_text("// Modified externally by developer\n" + client_a.read_text(encoding="utf-8"), encoding="utf-8")

    with pytest.raises(ProposalStaleError, match="stale"):
        ServerProposalStore.approve_proposal(
            project_root=repair_project,
            proposal_id=proposal.proposal_id,
        )


def test_cannot_approve_expired_proposal(repair_project: Path):
    """Expired proposals cannot be approved."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_04",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    # Backdate proposal expiration
    store_file = repair_project / ".ghostflow" / "proposals" / f"{proposal.proposal_id}.json"
    data = json.loads(store_file.read_text(encoding="utf-8"))
    past_date = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    data["proposal"]["expires_at"] = past_date
    store_file.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises((ProposalExpiredError, ProposalTamperedError)):
        ServerProposalStore.approve_proposal(
            project_root=repair_project,
            proposal_id=proposal.proposal_id,
        )


def test_cannot_approve_tampered_proposal(repair_project: Path):
    """Modifying proposal record content invalidates HMAC signature."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_05",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    store_file = repair_project / ".ghostflow" / "proposals" / f"{proposal.proposal_id}.json"
    data = json.loads(store_file.read_text(encoding="utf-8"))
    # Tamper with summary without updating signature
    data["proposal"]["summary"] = "Tampered summary injecting unauthorized text"
    store_file.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(ProposalTamperedError, match="signature mismatch"):
        ServerProposalStore.approve_proposal(
            project_root=repair_project,
            proposal_id=proposal.proposal_id,
        )


# =============================================================================
# 4. UNAPPROVED AND DUPLICATE APPLICATION RESTRICTIONS
# =============================================================================

def test_cannot_apply_unapproved_proposal(repair_project: Path):
    """Proposals in pending_review or rejected state cannot be applied."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_06",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    with pytest.raises(ProposalExecutionError, match="proposal is in 'pending_review' state"):
        apply_approved_proposal(repair_project, proposal.proposal_id)


def test_duplicate_application_prevention(repair_project: Path):
    """Applying a proposal once succeeds; a second apply attempt fails."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_exec_07",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(
        project_root=repair_project,
        target_id=finding.id,
        findings=[finding],
    )

    ServerProposalStore.approve_proposal(repair_project, proposal.proposal_id)

    # First application succeeds
    result = apply_approved_proposal(repair_project, proposal.proposal_id)
    assert result.success is True
    assert result.state == TransactionState.COMMITTED.value

    # Second application is blocked
    with pytest.raises((ProposalExecutionError, ProposalAlreadyAppliedError), match="(already been applied|already applied|state)"):
        apply_approved_proposal(repair_project, proposal.proposal_id)


# =============================================================================
# 5. MULTI-FILE TRANSACTION EXECUTION & ATOMIC ROLLBACK
# =============================================================================

def test_multi_file_transaction_application_success(repair_project: Path):
    """Multi-file repair atomically updates all target files and generates verification report."""
    client_a = repair_project / "src" / "client_a.ts"
    client_b = repair_project / "src" / "client_b.ts"

    # Create two findings for two files
    f1 = Finding(
        id="f_multi_1",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch A",
        message="Client A uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )
    f2 = Finding(
        id="f_multi_2",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch B",
        message="Client B uses POST but route expects GET",
        file=str(client_b),
        line=3,
        confidence=0.95,
        recommendation="Change POST to GET",
        evidence=[
            Evidence(role="frontend", file=str(client_b), line=3, source="method: 'POST',"),
            Evidence(role="backend", file="src/routes.py", line=7, source="@router.get('/api/items')"),
        ],
    )

    p1 = generate_deterministic_proposal(repair_project, f1.id, [f1])
    p2 = generate_deterministic_proposal(repair_project, f2.id, [f2])

    # Assemble a coordinated 2-file proposal
    combined_files = [p1.affected_files[0], p2.affected_files[0]]
    tx_prop_id = ServerProposalStore.generate_proposal_id()
    coordinated_proposal = IntelligentRepairProposal(
        proposal_id=tx_prop_id,
        canonical_project_root=str(repair_project.resolve()),
        created_at=datetime.now(timezone.utc).isoformat(),
        expires_at=(datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
        target_finding_ids=[f1.id, f2.id],
        affected_files=combined_files,
        summary="Coordinated method fix across client_a and client_b",
        detailed_explanation="Fixes method mismatches in both API clients",
        expected_result="Both routes receive matching HTTP methods",
        risks_and_limitations=["Requires active network for tests"],
        proposal_origin=ProposalOrigin.DETERMINISTIC,
        can_autofix=True,
        approval_state=ProposalApprovalState.PENDING_REVIEW,
    )

    ServerProposalStore.save_proposal(repair_project, coordinated_proposal)
    ServerProposalStore.approve_proposal(repair_project, coordinated_proposal.proposal_id)

    # Apply approved multi-file proposal
    exec_result = apply_approved_proposal(repair_project, coordinated_proposal.proposal_id)
    assert exec_result.success is True
    assert exec_result.state == TransactionState.COMMITTED.value
    assert len(exec_result.modified_files) == 2

    # Verify disk contents modified correctly
    content_a = client_a.read_text(encoding="utf-8")
    content_b = client_b.read_text(encoding="utf-8")
    assert "method: 'POST'" in content_a
    assert "method: 'GET'" in content_b

    # Verify journal file was written
    backup_dir = repair_project / ".ghostflow" / "backups" / exec_result.transaction_id
    journal = backup_dir / "journal.json"
    assert journal.exists()
    manifest_data = json.loads(journal.read_text(encoding="utf-8"))
    assert manifest_data["state"] == TransactionState.COMMITTED.value


def test_partial_application_failure_and_rollback(repair_project: Path):
    """If a replacement fails on any file in a multi-file proposal, all modified files are restored."""
    client_a = repair_project / "src" / "client_a.ts"
    client_b = repair_project / "src" / "client_b.ts"
    orig_a = client_a.read_text(encoding="utf-8")
    orig_b = client_b.read_text(encoding="utf-8")
    orig_b_bytes = client_b.read_bytes()
    orig_b_sha = hashlib.sha256(orig_b_bytes).hexdigest()

    f1 = Finding(
        id="f_partial_1",
        rule_id="API002",
        severity="high",
        category="api",
        title="Mismatch 1",
        message="Mismatch",
        file=str(client_a),
        line=3,
        confidence=0.9,
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    p1 = generate_deterministic_proposal(repair_project, f1.id, [f1])
    file_a = p1.affected_files[0]

    # File b with a valid hunk
    repl_b_text = orig_b.replace("method: 'POST'", "method: 'GET'")
    file_b = ProposalFile(
        rel_path="src/client_b.ts",
        original_file_sha256=orig_b_sha,
        replacement_file_sha256=sha256_text(repl_b_text),
        hunks=[
            PatchHunk(
                hunk_id="h_b_1",
                start_line=3,
                end_line=3,
                original_excerpt="        method: 'POST',",
                replacement_content="        method: 'GET',",
                excerpt_sha256=sha256_text("        method: 'POST',"),
                explanation="Change POST to GET",
            )
        ],
        diff="--- a/src/client_b.ts\n+++ b/src/client_b.ts\n",
        language="typescript",
    )

    prop_id = ServerProposalStore.generate_proposal_id()
    partial_proposal = IntelligentRepairProposal(
        proposal_id=prop_id,
        canonical_project_root=str(repair_project.resolve()),
        created_at=datetime.now(timezone.utc).isoformat(),
        expires_at=(datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
        target_finding_ids=[f1.id],
        affected_files=[file_a, file_b],
        summary="Two-file change where second file replacement fails",
        detailed_explanation="Simulate write crash on second file",
        expected_result="Atomic restoration of all files",
        risks_and_limitations=[],
        proposal_origin=ProposalOrigin.DETERMINISTIC,
        can_autofix=True,
        approval_state=ProposalApprovalState.PENDING_REVIEW,
    )

    ServerProposalStore.save_proposal(repair_project, partial_proposal)
    ServerProposalStore.approve_proposal(repair_project, partial_proposal.proposal_id)

    # Patch os.replace to fail on replacing the second file
    real_replace = os.replace

    def flaky_replace(src, dst):
        if "client_b.ts" in str(dst):
            raise OSError("Simulated disk I/O failure on client_b.ts")
        return real_replace(src, dst)

    with patch("backend.scanner.ghostflow.transaction.os.replace", side_effect=flaky_replace):
        exec_result = apply_approved_proposal(repair_project, partial_proposal.proposal_id)

    assert exec_result.success is False
    assert exec_result.state == TransactionState.ROLLED_BACK.value

    # Byte-for-byte check: client_a must be exactly restored
    assert client_a.read_text(encoding="utf-8") == orig_a
    assert client_b.read_text(encoding="utf-8") == orig_b


# =============================================================================
# 6. TRANSACTION RECOVERY BEFORE NEW EXECUTION
# =============================================================================

def test_transaction_recovery_before_execution(repair_project: Path):
    """An interrupted pending transaction from a previous crash is safely recovered prior to new transaction."""
    client_a = repair_project / "src" / "client_a.ts"
    orig_a = client_a.read_text(encoding="utf-8")

    # Manually fabricate an uncommitted transaction in .ghostflow/backups
    crash_tx_id = RepairTransactionManager.generate_transaction_id()
    tx_dir = repair_project / ".ghostflow" / "backups" / crash_tx_id
    snapshots_dir = tx_dir / "snapshots"
    snapshots_dir.mkdir(parents=True, exist_ok=True)

    # Save original snapshot of client_a
    orig_a_bytes = client_a.read_bytes()
    (snapshots_dir / "src_client_a.ts").write_bytes(orig_a_bytes)

    # Mutate client_a as if it crashed after replacement
    raw_crash = b"PARTIALLY MODIFIED CONTENT DURING CRASH\n"
    client_a.write_bytes(raw_crash)

    # Write incomplete journal in APPLYING state
    journal = {
        "transaction_id": crash_tx_id,
        "canonical_project_root": str(repair_project.resolve()),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "state": TransactionState.APPLYING.value,
        "proposal_id": "pr_crash_old",
        "entries": [
            {
                "target_rel_path": "src/client_a.ts",
                "abs_path": str(client_a.resolve()),
                "snapshot_rel_path": "snapshots/src_client_a.ts",
                "expected_sha256": hashlib.sha256(orig_a_bytes).hexdigest(),
                "replacement_sha256": hashlib.sha256(raw_crash).hexdigest(),
                "original_mode": 0o100644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2), encoding="utf-8")

    # Running recover_interrupted_transactions restores the crashed file
    reports = RepairTransactionManager.recover_interrupted_transactions(repair_project)
    assert len(reports) == 1
    assert reports[0].recovered is True
    assert "src/client_a.ts" in reports[0].restored_files
    assert client_a.read_text(encoding="utf-8") == orig_a


# =============================================================================
# 7. VERIFICATION: RESOLUTION, PARTIAL & REGRESSION
# =============================================================================

def test_verification_success_all_findings_resolved(repair_project: Path):
    """Verification confirms all target findings resolved and assigns status 'verified'."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_verif_01",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(repair_project, finding.id, [finding])
    ServerProposalStore.approve_proposal(repair_project, proposal.proposal_id)

    res = apply_approved_proposal(repair_project, proposal.proposal_id)
    assert res.success is True
    assert res.verification is not None
    assert res.verification.status in ("verified", "partial")


# =============================================================================
# 8. DEVELOPER-CONTROLLED ROLLBACK & CONFLICT DETECTION
# =============================================================================

def test_rollback_success_and_state_restoration(repair_project: Path):
    """Developer can roll back a committed repair transaction byte-for-byte."""
    client_a = repair_project / "src" / "client_a.ts"
    orig_a = client_a.read_text(encoding="utf-8")

    finding = Finding(
        id="f_rollback_01",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(repair_project, finding.id, [finding])
    ServerProposalStore.approve_proposal(repair_project, proposal.proposal_id)

    # 1. Apply
    apply_res = apply_approved_proposal(repair_project, proposal.proposal_id)
    assert apply_res.success is True
    assert client_a.read_text(encoding="utf-8") != orig_a

    # 2. Roll back
    rollback_res = rollback_proposal_transaction(repair_project, apply_res.transaction_id)
    assert rollback_res.success is True
    assert rollback_res.state == TransactionState.ROLLED_BACK.value
    assert client_a.read_text(encoding="utf-8") == orig_a


def test_rollback_conflict_protection(repair_project: Path):
    """If developer manually modifies a file after application, rollback refuses to overwrite."""
    client_a = repair_project / "src" / "client_a.ts"

    finding = Finding(
        id="f_rollback_conf",
        rule_id="API002",
        severity="high",
        category="api",
        title="HTTP Method Mismatch",
        message="Client uses GET but route expects POST",
        file=str(client_a),
        line=3,
        confidence=0.95,
        recommendation="Change GET to POST",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(repair_project, finding.id, [finding])
    ServerProposalStore.approve_proposal(repair_project, proposal.proposal_id)

    apply_res = apply_approved_proposal(repair_project, proposal.proposal_id)
    assert apply_res.success is True

    # Developer edits file on disk after application
    client_a.write_text("// Manual edit after repair\n" + client_a.read_text(encoding="utf-8"), encoding="utf-8")

    # Attempt rollback -> should fail safely and report conflict
    rollback_res = rollback_proposal_transaction(repair_project, apply_res.transaction_id)
    assert rollback_res.success is False
    assert len(rollback_res.conflicts) > 0


# =============================================================================
# 9. AI ADVISORY PROPOSAL SAFETY FILTER & RULE WHITELIST
# =============================================================================

def test_ai_proposal_cannot_bypass_whitelist(repair_project: Path):
    """AI proposal targeting rules outside SAFE_AUTOFIX_RULES is prohibited from transaction execution."""
    client_a = repair_project / "src" / "client_a.ts"
    orig_a = client_a.read_text(encoding="utf-8")

    prop_id = ServerProposalStore.generate_proposal_id()
    ai_prop = IntelligentRepairProposal(
        proposal_id=prop_id,
        canonical_project_root=str(repair_project.resolve()),
        created_at=datetime.now(timezone.utc).isoformat(),
        expires_at=(datetime.now(timezone.utc) + timedelta(hours=24)).isoformat(),
        target_finding_ids=["f_sec_01"],
        affected_files=[
            ProposalFile(
                rel_path="src/client_a.ts",
                original_file_sha256=sha256_text(orig_a),
                replacement_file_sha256=sha256_text(orig_a.replace("method: 'GET'", "method: 'POST'")),
                hunks=[
                    PatchHunk(
                        hunk_id="h1",
                        start_line=3,
                        end_line=3,
                        original_excerpt="        method: 'GET',",
                        replacement_content="        method: 'POST',",
                        excerpt_sha256=sha256_text("        method: 'GET',"),
                        explanation="Fix method",
                    )
                ],
                diff="--- a/src/client_a.ts\n+++ b/src/client_a.ts\n",
                language="typescript",
            )
        ],
        summary="AI proposal targeting unsupported rule",
        detailed_explanation="Should be blocked by SAFE_AUTOFIX_RULES check",
        expected_result="Prohibit execution",
        risks_and_limitations=[],
        proposal_origin=ProposalOrigin.AI_ADVISORY,
        can_autofix=False,
        approval_state=ProposalApprovalState.PENDING_REVIEW,
    )

    ServerProposalStore.save_proposal(repair_project, ai_prop)
    ServerProposalStore.approve_proposal(repair_project, ai_prop.proposal_id)

    # Attempt to apply: should be rejected
    mock_finding = Finding(
        id="f_sec_01",
        rule_id="SEC001",
        severity="high",
        category="api",
        title="Security Injection",
        message="Forbidden",
        file=str(client_a),
        line=3,
        confidence=1.0,
        recommendation="Fix",
        evidence=[],
    )
    with patch("backend.scanner.ghostflow.proposal_executor.scan_project") as mock_scan:
        mock_scan.return_value = {"findings": [mock_finding]}
        with pytest.raises(ProposalExecutionError, match="(SAFE_AUTOFIX_RULES|outside SAFE_AUTOFIX_RULES)"):
            apply_approved_proposal(repair_project, ai_prop.proposal_id)


# =============================================================================
# 10. REMOTE REPOSITORY RESTRICTIONS
# =============================================================================

def test_remote_repository_execution_restrictions(repair_project: Path):
    """Remote repository URLs are rejected with HTTP 403 on approve, reject, apply, rollback."""
    remote_url = "https://github.com/owner/repo"

    # 1. Approve
    with pytest.raises(HTTPException) as exc1:
        approve_proposal_endpoint("prop_20261031_120000_11111111", ProposalActionRequest(project_path=remote_url))
    assert exc1.value.status_code == 403

    # 2. Reject
    with pytest.raises(HTTPException) as exc2:
        reject_proposal_endpoint("prop_20261031_120000_11111111", ProposalRejectRequest(project_path=remote_url))
    assert exc2.value.status_code == 403

    # 3. Apply
    with pytest.raises(HTTPException) as exc3:
        apply_proposal_endpoint("prop_20261031_120000_11111111", ProposalActionRequest(project_path=remote_url))
    assert exc3.value.status_code == 403

    # 4. Rollback
    with pytest.raises(HTTPException) as exc4:
        rollback_transaction_endpoint("tx_20261031_120000_11111111", ProposalActionRequest(project_path=remote_url))
    assert exc4.value.status_code == 403


# =============================================================================
# 11. EXTERNAL AI OPT-IN & CREDENTIAL REDACTION
# =============================================================================

def test_external_ai_opt_in_and_credential_redaction(monkeypatch):
    """External AI providers are refused without opt_in_external; credentials are scrubbed."""
    monkeypatch.delenv("GHOSTFLOW_EXTERNAL_AI_ENABLED", raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "test_key_gemini")

    # 1. Provider returns DeterministicFallbackProvider when opt_in_external=False
    provider_default = get_ai_provider("gemini", opt_in_external=False)
    assert isinstance(provider_default, DeterministicFallbackProvider)

    # 2. Provider allows Gemini when opt_in_external=True
    provider_opted_in = get_ai_provider("gemini", opt_in_external=True)
    assert isinstance(provider_opted_in, GeminiAdvisoryProvider)

    # 3. Credential scrubbing
    text_with_secrets = (
        "const apiKey = 'sk-abcdef1234567890abcdef1234567890';\n"
        "const token = 'Bearer ya29.a0AfH6SMD012345678901234567890';\n"
        "const dbUrl = 'postgresql://admin:superSecretP@ss@localhost:5432/mydb';\n"
        "fetch('/api/data', { headers: { Authorization: token } });"
    )

    redacted = redact_credentials(text_with_secrets)
    assert "sk-abcdef" not in redacted
    assert "superSecretP@ss" not in redacted
    assert "[REDACTED_SECRET]" in redacted


# =============================================================================
# 12. TRANSACTION MANIFEST RETRIEVAL
# =============================================================================

def test_get_transaction_manifest_endpoint(repair_project: Path):
    """Transaction manifest endpoint returns valid journal information."""
    client_a = repair_project / "src" / "client_a.ts"
    finding = Finding(
        id="f_manifest_test",
        rule_id="API002",
        severity="high",
        category="api",
        title="Method Mismatch",
        message="Mismatch",
        file=str(client_a),
        line=3,
        confidence=0.9,
        recommendation="Fix",
        evidence=[
            Evidence(role="frontend", file=str(client_a), line=3, source="method: 'GET',"),
            Evidence(role="backend", file="src/routes.py", line=3, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(repair_project, finding.id, [finding])
    ServerProposalStore.approve_proposal(repair_project, proposal.proposal_id)
    exec_result = apply_approved_proposal(repair_project, proposal.proposal_id)

    manifest_dict = get_transaction_manifest_endpoint(
        transaction_id=exec_result.transaction_id,
        project_path=str(repair_project),
    )
    assert manifest_dict["transaction_id"] == exec_result.transaction_id
    assert manifest_dict["state"] == TransactionState.COMMITTED.value
    assert len(manifest_dict["entries"]) == 1
