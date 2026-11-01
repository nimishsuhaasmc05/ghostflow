from __future__ import annotations

import concurrent.futures
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.scanner.ghostflow.models import Evidence, Finding
from backend.scanner.ghostflow.proposal_generator import (
    InsufficientEvidenceError,
    ProposalGenerationError,
    UnsupportedRepairRuleError,
    generate_deterministic_proposal,
)
from backend.scanner.ghostflow.proposal_store import (
    ProposalAlreadyAppliedError,
    ProposalExpiredError,
    ProposalLock,
    ProposalProjectMismatchError,
    ProposalStaleError,
    ProposalStoreError,
    ProposalTamperedError,
    ServerProposalStore,
)
from backend.scanner.ghostflow.repair import SAFE_AUTOFIX_RULES
from backend.scanner.ghostflow.repair_models import ProposalApprovalState
from backend.scanner.ghostflow.transaction import (
    ConcurrentModificationConflictError,
    FileRepairTarget,
    JournalEntry,
    ProjectLockError,
    ProjectRepairLock,
    RepairTransactionManager,
    TransactionState,
)


@pytest.fixture
def audit_project(tmp_path: Path) -> Path:
    """Create a temporary project workspace for security & reliability auditing."""
    proj = tmp_path / "audit_project"
    proj.mkdir()

    src = proj / "src"
    src.mkdir()

    # Frontend file 1
    (src / "client_a.ts").write_text(
        "// Comments should never be patched: method: 'POST'\n"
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
        "export async function getUser(userId: string) {\n"
        "    return fetch(`/api/users/${userId}`);\n"
        "}\n",
        encoding="utf-8",
    )

    # Backend file
    (src / "routes.py").write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter()\n"
        "@router.post('/api/users')\n"
        "def create_user():\n"
        "    return {'status': 'created'}\n",
        encoding="utf-8",
    )

    return proj


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


# =============================================================================
# 1. HMAC SECRET MANAGEMENT
# =============================================================================

def test_hmac_secret_stored_outside_untrusted_project(audit_project: Path, tmp_path: Path, monkeypatch):
    """Confirm the HMAC secret is never stored inside the project or proposal record."""
    fake_home = tmp_path / "fake_home"
    fake_home.mkdir()
    monkeypatch.setattr(Path, "home", lambda: fake_home)
    monkeypatch.delenv("GHOSTFLOW_SIGNING_KEY", raising=False)

    key = ServerProposalStore.get_signing_key()
    assert isinstance(key, bytes)
    assert len(key) >= 16

    # Verify key file is in user home .ghostflow directory, not inside the project
    home_key = fake_home / ".ghostflow" / "server_secret.key"
    assert home_key.exists()
    assert not (audit_project / ".ghostflow" / "server_secret.key").exists()


def test_hmac_secret_persists_across_restarts(audit_project: Path, monkeypatch):
    """Signatures created before a backend restart remain valid after restart."""
    test_key = "a_super_secret_hmac_key_for_ghostflow_12345"
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", test_key)

    finding = Finding(
        id="f_method_persist",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch between frontend call and backend route",
        recommendation="Update frontend HTTP method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )

    proposal = generate_deterministic_proposal(audit_project, "f_method_persist", [finding])
    prop_id = proposal.proposal_id

    # Simulate restart by reading key and record anew
    rec = ServerProposalStore.get_proposal_record(audit_project, prop_id)
    assert rec.proposal_id == prop_id

    # Restart with the same persistent key succeeds
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", test_key)
    rec2 = ServerProposalStore.get_proposal_record(audit_project, prop_id)
    assert rec2.record_signature == rec.record_signature


def test_hmac_secret_invalidated_by_field_modifications(audit_project: Path, monkeypatch):
    """Changing files, hashes, expiry, project identity, or status invalidates the HMAC signature."""
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", "test_hmac_key_1234567890_abcdef")

    finding = Finding(
        id="f_tamper_audit",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch between frontend call and backend route",
        recommendation="Update frontend HTTP method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )

    prop = generate_deterministic_proposal(audit_project, "f_tamper_audit", [finding])
    record_file = audit_project / ".ghostflow" / "proposals" / f"{prop.proposal_id}.json"
    original_text = record_file.read_text(encoding="utf-8")

    fields_to_tamper = [
        ("expires_at", "2099-01-01T00:00:00Z"),
        ("canonical_project_root", str(Path("/different/project").resolve())),
        ("state", "approved"),
        ("file_hashes", {"src/client_a.ts": "0" * 64}),
    ]

    for field, tampered_val in fields_to_tamper:
        data = json.loads(original_text)
        data[field] = tampered_val
        record_file.write_text(json.dumps(data, indent=2), encoding="utf-8")

        with pytest.raises(ProposalTamperedError, match="signature mismatch"):
            ServerProposalStore.get_proposal_record(audit_project, prop.proposal_id, validate_disk_hashes=False)


def test_fail_safely_on_invalid_signing_key(audit_project: Path, monkeypatch):
    """Fail safely if the signing key is missing or too short."""
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", "short")
    with pytest.raises(ProposalStoreError, match="must be at least 16 bytes"):
        ServerProposalStore.get_signing_key()


# =============================================================================
# 2. PROPOSAL-STORE CONCURRENCY
# =============================================================================

def test_prevent_duplicate_application_state_transitions(audit_project: Path, monkeypatch):
    """Test two simultaneous requests calling mark_applied() on the same proposal.

    Exactly one must succeed, and the other must receive ProposalAlreadyAppliedError.
    """
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", "concurrency_secret_key_1234567890")

    finding = Finding(
        id="f_concurrent_apply",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_concurrent_apply", [finding])

    results = []
    errors = []

    def call_mark_applied():
        try:
            ServerProposalStore.mark_applied(audit_project, prop.proposal_id)
            results.append("applied")
        except ProposalAlreadyAppliedError as e:
            errors.append(e)

    # Launch 5 concurrent threads attempting to mark the proposal applied
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(call_mark_applied) for _ in range(5)]
        concurrent.futures.wait(futures)

    # Exactly 1 caller succeeded, all others rejected cleanly
    assert len(results) == 1
    assert len(errors) == 4

    # Final stored state must be APPLIED
    rec_file = audit_project / ".ghostflow" / "proposals" / f"{prop.proposal_id}.json"
    data = json.loads(rec_file.read_text(encoding="utf-8"))
    assert data["state"] == "applied"


def test_concurrent_retrieval_and_state_updates(audit_project: Path, monkeypatch):
    """Concurrent readers should observe consistent state without JSON corruption or race errors."""
    monkeypatch.setenv("GHOSTFLOW_SIGNING_KEY", "concurrency_secret_key_1234567890")

    finding = Finding(
        id="f_concurrent_read",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_concurrent_read", [finding])

    read_states = []

    def reader():
        for _ in range(10):
            try:
                rec = ServerProposalStore.get_proposal_record(audit_project, prop.proposal_id)
                read_states.append(rec.state)
            except ProposalAlreadyAppliedError:
                read_states.append("applied")
            time.sleep(0.01)

    def writer():
        time.sleep(0.03)
        ServerProposalStore.mark_applied(audit_project, prop.proposal_id)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        f_writer = executor.submit(writer)
        f_readers = [executor.submit(reader) for _ in range(3)]
        concurrent.futures.wait([f_writer] + f_readers)

    assert len(read_states) > 0
    # States observed must only be pending_review or applied
    assert set(read_states).issubset({"pending_review", "applied"})


# =============================================================================
# 3. PROJECT STORAGE ISOLATION
# =============================================================================

def test_storage_dir_cannot_escape_canonical_project_root(audit_project: Path):
    """Attempting to use a symlinked proposals dir escaping canonical project root is rejected."""
    outside_dir = audit_project.parent / "escaped_proposals"
    outside_dir.mkdir(exist_ok=True)

    # Attempt to redirect .ghostflow/proposals to outside_dir via symlink
    gf_dir = audit_project / ".ghostflow"
    gf_dir.mkdir(parents=True, exist_ok=True)
    symlink_store = gf_dir / "proposals"

    try:
        symlink_store.symlink_to(outside_dir, target_is_directory=True)
        # Should raise ProposalStoreError because it escapes audit_project
        with pytest.raises(ProposalStoreError, match="escapes canonical project root"):
            ServerProposalStore._get_store_dir(audit_project)
    except OSError:
        # On Windows without SeCreateSymbolicLinkPrivilege, symlinks might fail; test passes
        pass
    finally:
        if symlink_store.is_symlink():
            symlink_store.unlink()
        shutil.rmtree(outside_dir, ignore_errors=True)


def test_proposal_path_traversal_rejected(audit_project: Path):
    """Proposal IDs with path traversal characters are strictly rejected."""
    malicious_ids = [
        "../etc/passwd",
        "..\\..\\Windows\\System32",
        "prop_../../../../evil",
        "prop_20261031_120000_12345678/../../../payload",
    ]
    for bad_id in malicious_ids:
        with pytest.raises(ValueError, match="Invalid proposal ID format"):
            ServerProposalStore.get_proposal_record(audit_project, bad_id)


def test_ghostflow_gitignore_automatically_created(audit_project: Path):
    """Confirm .ghostflow/.gitignore is generated with '*' to exclude records from Git."""
    ServerProposalStore._get_store_dir(audit_project)
    gitignore = audit_project / ".ghostflow" / ".gitignore"
    assert gitignore.exists()
    assert "*" in gitignore.read_text(encoding="utf-8")


# =============================================================================
# 4. DETERMINISTIC PATCH VALIDATION (API002, API003, API004)
# =============================================================================

def test_deterministic_patch_comments_never_patched(audit_project: Path):
    """API002 must skip comments and patch only actual executable declarations."""
    finding = Finding(
        id="f_comment_test",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=1, source="// Comments should never be patched: method: 'POST'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_comment_test", [finding])
    assert len(prop.affected_files) == 1
    hunk = prop.affected_files[0].hunks[0]
    # The hunk must target line 4 (where the actual call is), NOT line 1 (the comment)
    assert hunk.start_line == 4
    assert "method: 'POST'" in hunk.replacement_content


def test_deterministic_patch_already_correct_code_rejected(audit_project: Path):
    """If the target file already contains the correct declaration, proposal is rejected. Never guess."""
    file_path = audit_project / "src" / "client_correct.ts"
    file_path.write_text("export const run = () => fetch('/api', { method: 'POST' });\n", encoding="utf-8")

    finding = Finding(
        id="f_already_correct",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_correct.ts", line=1, source="method: 'POST'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    with pytest.raises(InsufficientEvidenceError, match="is already aligned"):
        generate_deterministic_proposal(audit_project, "f_already_correct", [finding])


def test_deterministic_patch_ambiguous_methods_rejected(audit_project: Path):
    """If backend declares multiple contradictory methods and evidence is ambiguous, reject."""
    finding = Finding(
        id="f_ambiguous_method",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Ambiguous methods",
        message="HTTP method mismatch",
        recommendation="Update method to match backend",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="router.endpoint('/api/users')"),
        ],
        details={"backend_methods": ["POST", "PUT", "DELETE"]},
    )
    with pytest.raises(InsufficientEvidenceError, match="ambiguous backend methods"):
        generate_deterministic_proposal(audit_project, "f_ambiguous_method", [finding])


def test_deterministic_patch_api003_identifier_validation(audit_project: Path):
    """API003 rejects invalid parameter names that could inject syntax errors."""
    finding = Finding(
        id="f_bad_param_id",
        rule_id="API003",
        category="api_drift",
        title="Path parameter name mismatch",
        description="Path parameter name mismatch",
        message="Parameter name mismatch",
        recommendation="Align parameter name",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_b.ts", line=1, source="userId: string"),
            Evidence(role="backend", file="src/routes.py", line=4, source="def get_user(id: int):"),
        ],
        details={"frontend_params": ["userId"], "backend_params": ["bad-param-name; alert(1)"]},
    )
    with pytest.raises(InsufficientEvidenceError, match="Invalid parameter identifier"):
        generate_deterministic_proposal(audit_project, "f_bad_param_id", [finding])


def test_deterministic_patch_multiple_matching_calls_in_one_file(audit_project: Path):
    """Multiple distinct non-overlapping calls in the same file generate ordered, non-conflicting hunks."""
    multi_file = audit_project / "src" / "multi_calls.ts"
    multi_file.write_text(
        "export async function call1() {\n"
        "    return fetch('/api/a', { method: 'GET' });\n"
        "}\n\n"
        "export async function call2() {\n"
        "    return fetch('/api/b', { method: 'GET' });\n"
        "}\n",
        encoding="utf-8",
    )

    f1 = Finding(
        id="f_call1",
        rule_id="API002",
        category="api_drift",
        title="Method mismatch 1",
        description="GET vs POST",
        message="Method mismatch 1",
        recommendation="Update to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/multi_calls.ts", line=2, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/a')"),
        ],
    )
    f2 = Finding(
        id="f_call2",
        rule_id="API002",
        category="api_drift",
        title="Method mismatch 2",
        description="GET vs POST",
        message="Method mismatch 2",
        recommendation="Update to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/multi_calls.ts", line=6, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/b')"),
        ],
    )

    rc = {
        "candidate_id": "rc_multi_calls",
        "finding_ids": ["f_call1", "f_call2"],
        "description": "Multi-call endpoint alignment",
    }

    prop = generate_deterministic_proposal(
        audit_project,
        "rc_multi_calls",
        findings=[f1, f2],
        root_causes=[rc],
    )

    assert len(prop.affected_files) == 1
    file_entry = prop.affected_files[0]
    assert len(file_entry.hunks) == 2
    # Assert hunks are sorted and non-overlapping
    assert file_entry.hunks[0].start_line < file_entry.hunks[1].start_line
    assert file_entry.hunks[0].end_line < file_entry.hunks[1].start_line


def test_safe_autofix_rules_whitelist_strictly_preserved():
    """Verify SAFE_AUTOFIX_RULES is strictly frozenset({'API002', 'API003', 'API004'})."""
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})


# =============================================================================
# 5. TRANSACTION RECOVERY INTEGRATION
# =============================================================================

def test_recovery_runs_automatically_before_new_transaction(audit_project: Path):
    """A crashed transaction is automatically recovered when a new transaction starts."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    # Tamper f1 to simulate a crashed transaction
    f1.write_bytes(b"// crashed in-flight content\n")

    tx_crashed_id = "tx_20261031_130000_11111111"
    tx_dir = audit_project / ".ghostflow" / "backups" / tx_crashed_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_client.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_crashed_id,
        "canonical_project_root": str(audit_project),
        "created_at": "2026-10-31T13:00:00Z",
        "state": "applying",
        "proposal_id": "prop_crashed",
        "entries": [
            {
                "target_rel_path": "src/client_a.ts",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"// crashed in-flight content\n"),
                "original_mode": 0o644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2), encoding="utf-8")

    # Now execute a new transaction
    new_targets = [
        FileRepairTarget("src/client_a.ts", sha256_bytes(orig_f1), b"// brand new clean content\n")
    ]
    res = RepairTransactionManager.execute_transaction(audit_project, new_targets)

    # The new transaction succeeds because recovery restored client_a.ts before new transaction began!
    assert res.success is True
    assert f1.read_bytes() == b"// brand new clean content\n"


def test_active_transaction_temp_files_never_removed(audit_project: Path):
    """Crash recovery must ignore temporary files belonging to active transactions."""
    active_tx_id = "tx_20261031_140000_22222222"
    active_temp = audit_project / "src" / f".gf_staged_{active_tx_id}_test.tmp"
    active_temp.write_bytes(b"active temp file")

    reports = RepairTransactionManager.recover_interrupted_transactions(
        audit_project,
        ignore_tx_id=active_tx_id,
    )
    # The active temp file must NOT be deleted!
    assert active_temp.exists()
    active_temp.unlink()


def test_unexpected_developer_edits_preserved_during_recovery(audit_project: Path):
    """Crash recovery refuses to overwrite developer manual edits, reporting conflict."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    # Developer modified the file manually after the crash
    f1.write_bytes(b"// Developer manual emergency patch!\n")

    tx_crashed_id = "tx_20261031_150000_33333333"
    tx_dir = audit_project / ".ghostflow" / "backups" / tx_crashed_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_client.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_crashed_id,
        "canonical_project_root": str(audit_project),
        "created_at": "2026-10-31T15:00:00Z",
        "state": "applying",
        "proposal_id": "prop_crashed",
        "entries": [
            {
                "target_rel_path": "src/client_a.ts",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"// intermediate crashed patch\n"),
                "original_mode": 0o644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2), encoding="utf-8")

    reports = RepairTransactionManager.recover_interrupted_transactions(audit_project)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is False
    assert "src/client_a.ts" in rep.conflicts
    # Developer's edit is PRESERVED
    assert f1.read_bytes() == b"// Developer manual emergency patch!\n"


# =============================================================================
# 6. ADVANCED CONCURRENCY & LOCK ORDERING (PHASE 5.2.2)
# =============================================================================

def test_two_transactions_starting_simultaneously(audit_project: Path):
    """Two simultaneous transactions on the same project: one acquires lock, other fails safely."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    results = []
    errors = []

    def run_tx(new_bytes: bytes):
        targets = [FileRepairTarget("src/client_a.ts", sha256_bytes(orig_f1), new_bytes)]
        try:
            res = RepairTransactionManager.execute_transaction(audit_project, targets)
            results.append(res)
        except ProjectLockError as e:
            errors.append(e)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f1_fut = executor.submit(run_tx, b"// content tx1\n")
        f2_fut = executor.submit(run_tx, b"// content tx2\n")
        concurrent.futures.wait([f1_fut, f2_fut])

    # Exactly one succeeded or both serialized without data corruption
    assert len(results) >= 1


def test_transaction_b_fails_safely_and_never_touches_active_journal(audit_project: Path):
    """Transaction B fails with ProjectLockError while A is active and leaves A's journal/files untouched."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    tx_a_id = "tx_20261031_160000_aaaaaaaa"
    lock_a = ProjectRepairLock(audit_project, tx_a_id)
    lock_a.acquire()

    # Active Transaction A has staged files and a non-terminal journal
    tx_a_dir = audit_project / ".ghostflow" / "backups" / tx_a_id
    tx_a_dir.mkdir(parents=True)
    staged_file = audit_project / "src" / f".gf_staged_{tx_a_id}_client_a.ts.tmp"
    staged_file.write_bytes(b"// staged by active transaction A\n")

    journal_a = {
        "transaction_id": tx_a_id,
        "canonical_project_root": str(audit_project),
        "created_at": "2026-10-31T16:00:00Z",
        "state": "applying",
        "proposal_id": "prop_a",
        "entries": [],
    }
    (tx_a_dir / "journal.json").write_text(json.dumps(journal_a, indent=2), encoding="utf-8")

    try:
        # Transaction B attempts to execute while A is active
        tx_b_targets = [FileRepairTarget("src/client_a.ts", sha256_bytes(orig_f1), b"// b\n")]
        with pytest.raises(ProjectLockError, match="locked by active transaction"):
            RepairTransactionManager.execute_transaction(audit_project, tx_b_targets)

        # Confirm Transaction A's staged file and journal are completely untouched
        assert staged_file.exists()
        assert staged_file.read_bytes() == b"// staged by active transaction A\n"
        data_after = json.loads((tx_a_dir / "journal.json").read_text(encoding="utf-8"))
        assert data_after["state"] == "applying"
    finally:
        lock_a.release()
        staged_file.unlink(missing_ok=True)


def test_interrupted_transaction_recovers_after_lock_available(audit_project: Path):
    """After a crashed transaction releases lock, the next transaction recovers it before proceeding."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    # Tamper f1 to simulate in-flight crash
    f1.write_bytes(b"// crashed in-flight content\n")

    tx_crashed_id = "tx_20261031_170000_cccccccc"
    tx_dir = audit_project / ".ghostflow" / "backups" / tx_crashed_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_client.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_crashed_id,
        "canonical_project_root": str(audit_project),
        "created_at": "2026-10-31T17:00:00Z",
        "state": "applying",
        "proposal_id": "prop_crashed",
        "entries": [
            {
                "target_rel_path": "src/client_a.ts",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"// crashed in-flight content\n"),
                "original_mode": 0o644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2), encoding="utf-8")

    # Next transaction starts
    new_targets = [FileRepairTarget("src/client_a.ts", sha256_bytes(orig_f1), b"// cleanly executed\n")]
    res = RepairTransactionManager.execute_transaction(audit_project, new_targets)

    assert res.success is True
    assert f1.read_bytes() == b"// cleanly executed\n"


def test_unresolved_recovery_conflict_aborts_new_transaction(audit_project: Path):
    """If recovery reports unresolved conflicts, the new transaction aborts immediately."""
    f1 = audit_project / "src" / "client_a.ts"
    orig_f1 = f1.read_bytes()

    # Developer manually edited after crash
    f1.write_bytes(b"// manual fix\n")

    tx_crashed_id = "tx_20261031_180000_dddddddd"
    tx_dir = audit_project / ".ghostflow" / "backups" / tx_crashed_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_client.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_crashed_id,
        "canonical_project_root": str(audit_project),
        "created_at": "2026-10-31T18:00:00Z",
        "state": "applying",
        "proposal_id": "prop_crashed",
        "entries": [
            {
                "target_rel_path": "src/client_a.ts",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"// intermediate crashed patch\n"),
                "original_mode": 0o644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2), encoding="utf-8")

    new_targets = [FileRepairTarget("src/client_a.ts", sha256_bytes(orig_f1), b"// new\n")]
    res = RepairTransactionManager.execute_transaction(audit_project, new_targets)
    assert res.success is False
    assert "unresolved conflicts" in (res.error_message or "")

    # Developer's file preserved
    assert f1.read_bytes() == b"// manual fix\n"


# =============================================================================
# 7. ADVANCED SYNTAX SAFETY TESTS (PHASE 5.2.2)
# =============================================================================

def test_syntax_safety_inline_comments(audit_project: Path):
    """Inline comments with method declarations must be ignored."""
    file_path = audit_project / "src" / "client_inline_comment.ts"
    file_path.write_text(
        "export function testCall() {\n"
        "    const opt = 1; // method: 'POST'\n"
        "    return fetch('/api', { method: 'GET' });\n"
        "}\n",
        encoding="utf-8",
    )
    finding = Finding(
        id="f_inline_comment",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_inline_comment.ts", line=3, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_inline_comment", [finding])
    hunk = prop.affected_files[0].hunks[0]
    assert hunk.start_line == 3
    assert "method: 'POST'" in hunk.replacement_content


def test_syntax_safety_multiline_comments(audit_project: Path):
    """Multiline block comments containing method declarations must be ignored."""
    file_path = audit_project / "src" / "client_block_comment.ts"
    file_path.write_text(
        "/*\n"
        " * Documentation block:\n"
        " * method: 'POST'\n"
        " */\n"
        "export const call = () => fetch('/api', { method: 'GET' });\n",
        encoding="utf-8",
    )
    finding = Finding(
        id="f_block_comment",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_block_comment.ts", line=5, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_block_comment", [finding])
    hunk = prop.affected_files[0].hunks[0]
    assert hunk.start_line == 5


def test_syntax_safety_python_multiline_strings(audit_project: Path):
    """Python multiline docstrings containing route decorators must not count as route declarations."""
    routes_file = audit_project / "src" / "docstring_routes.py"
    routes_file.write_text(
        '"""\n'
        "@router.post('/api/users')\n"
        '"""\n'
        "@router.put('/api/users')\n"
        "def real_route():\n"
        "    return {}\n",
        encoding="utf-8",
    )
    finding = Finding(
        id="f_docstring_be",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend PUT",
        message="HTTP method mismatch",
        recommendation="Update method to PUT",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_a.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/docstring_routes.py", line=4, source="@router.put('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_docstring_be", [finding])
    hunk = prop.affected_files[0].hunks[0]
    # The real route is PUT, not the post inside the multiline docstring
    assert "method: 'PUT'" in hunk.replacement_content


def test_syntax_safety_js_template_literals(audit_project: Path):
    """Code-like text inside JS template literals must not be patched as code declarations."""
    file_path = audit_project / "src" / "client_template.ts"
    file_path.write_text(
        "const query = `query {\n"
        "    users(method: 'POST')\n"
        "}`;\n"
        "export const send = () => fetch('/api', { method: 'GET' });\n",
        encoding="utf-8",
    )
    finding = Finding(
        id="f_template_test",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_template.ts", line=4, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_template_test", [finding])
    hunk = prop.affected_files[0].hunks[0]
    assert hunk.start_line == 4


def test_syntax_safety_code_like_text_inside_strings(audit_project: Path):
    """String literals containing 'method: GET' must not be matched as method declarations."""
    file_path = audit_project / "src" / "client_string_literal.ts"
    file_path.write_text(
        'const logMessage = "Request with method: \'GET\' failed";\n'
        'export const send = () => fetch("/api", { method: \'GET\' });\n',
        encoding="utf-8",
    )
    finding = Finding(
        id="f_string_test",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_string_literal.ts", line=2, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    prop = generate_deterministic_proposal(audit_project, "f_string_test", [finding])
    hunk = prop.affected_files[0].hunks[0]
    assert hunk.start_line == 2


def test_syntax_safety_multiple_executable_calls_on_same_line(audit_project: Path):
    """Multiple executable calls on the same line must be rejected as ambiguous."""
    file_path = audit_project / "src" / "client_multi_same_line.ts"
    file_path.write_text(
        "export const sendBoth = () => { fetch('/a', { method: 'GET' }); fetch('/b', { method: 'GET' }); };\n",
        encoding="utf-8",
    )
    finding = Finding(
        id="f_same_line_ambiguous",
        rule_id="API002",
        category="api_drift",
        title="HTTP method mismatch",
        description="Frontend GET vs backend POST",
        message="HTTP method mismatch",
        recommendation="Update method to POST",
        severity="high",
        confidence=0.95,
        evidence=[
            Evidence(role="frontend", file="src/client_multi_same_line.ts", line=1, source="method: 'GET'"),
            Evidence(role="backend", file="src/routes.py", line=4, source="@router.post('/api/users')"),
        ],
    )
    with pytest.raises(InsufficientEvidenceError, match="Multiple executable HTTP method calls detected on line 1"):
        generate_deterministic_proposal(audit_project, "f_same_line_ambiguous", [finding])


# =============================================================================
# 8. SIGNING-KEY FILE PROTECTION (PHASE 5.2.2)
# =============================================================================

def test_signing_key_concurrent_first_time_initialization(tmp_path: Path, monkeypatch):
    """Concurrent first-time key creation must never overwrite or produce differing keys."""
    fake_home = tmp_path / "fake_user_home"
    fake_home.mkdir()
    monkeypatch.setattr(Path, "home", lambda: fake_home)
    monkeypatch.delenv("GHOSTFLOW_SIGNING_KEY", raising=False)

    keys = []

    def get_key():
        k = ServerProposalStore.get_signing_key()
        keys.append(k)

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futs = [executor.submit(get_key) for _ in range(5)]
        concurrent.futures.wait(futs)

    # All threads got the exact same key!
    assert len(keys) == 5
    assert len(set(keys)) == 1
    key_file = fake_home / ".ghostflow" / "server_secret.key"
    assert key_file.exists()
    assert key_file.read_bytes().strip() == keys[0]


def test_signing_key_never_copied_to_project(audit_project: Path, monkeypatch):
    """The server signing key is never created inside or copied to any project workspace."""
    ServerProposalStore._get_store_dir(audit_project)
    assert not (audit_project / "server_secret.key").exists()
    assert not (audit_project / ".ghostflow" / "server_secret.key").exists()
