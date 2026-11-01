from __future__ import annotations

import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.scanner.ghostflow.transaction import (
    BackupCorruptedError,
    ConcurrentModificationError,
    FileRepairTarget,
    JournalEntry,
    PreFlightValidationError,
    ProjectLockError,
    ProjectRepairLock,
    RepairTransactionManager,
    RestorationCorruptionError,
    TransactionError,
    TransactionState,
)


@pytest.fixture
def project_workspace(tmp_path: Path) -> Path:
    """Create a temporary project workspace with sample files."""
    proj = tmp_path / "sample_project"
    proj.mkdir()

    f1 = proj / "src" / "api.py"
    f1.parent.mkdir(parents=True)
    f1.write_bytes(b"def get_user():\n    return {'user': 'alice'}\n")

    f2 = proj / "src" / "client.ts"
    f2.write_bytes(b"export async function fetchUser() { return fetch('/api/user'); }\n")

    f3 = proj / "config.json"
    f3.write_bytes(b'{"version": 1, "port": 8080}\n')

    return proj


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


# -----------------------------------------------------------------------------
# 1. Failure before the first replacement (Pre-flight failure)
# -----------------------------------------------------------------------------
def test_failure_before_first_replacement_preflight(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    original_f1 = f1.read_bytes()
    original_f2 = f2.read_bytes()

    # Pass an incorrect expected hash for f2
    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=sha256_bytes(original_f1),
            replacement_bytes=b"# replaced api\n",
        ),
        FileRepairTarget(
            rel_path="src/client.ts",
            expected_file_hash="0000000000000000000000000000000000000000000000000000000000000000",
            replacement_bytes=b"// replaced client\n",
        ),
    ]

    result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    assert "File hash drift on 'src/client.ts'" in (result.error_message or "")
    # Assert zero files were touched
    assert f1.read_bytes() == original_f1
    assert f2.read_bytes() == original_f2


# -----------------------------------------------------------------------------
# 2. Failure during a replacement (Write/replace failure on file 1)
# -----------------------------------------------------------------------------
def test_failure_during_first_replacement(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    original_f1 = f1.read_bytes()

    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=sha256_bytes(original_f1),
            replacement_bytes=b"# new content\n",
        )
    ]

    real_replace = RepairTransactionManager._atomic_replace

    def fail_staged_replace(src, dst):
        # Fail when applying the staged patch, but allow restoration to proceed
        if ".gf_staged_" in str(src):
            raise OSError("Simulated disk error during atomic replace")
        return real_replace(src, dst)

    with patch.object(
        RepairTransactionManager,
        "_atomic_replace",
        side_effect=fail_staged_replace,
    ):
        result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    assert "Simulated disk error" in (result.error_message or "")
    # File must be preserved exactly
    assert f1.read_bytes() == original_f1


# -----------------------------------------------------------------------------
# 3. Failure after one file has been replaced (Multi-file partial failure)
# -----------------------------------------------------------------------------
def test_failure_after_one_file_replaced_rollback(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    original_f1 = f1.read_bytes()
    original_f2 = f2.read_bytes()

    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=sha256_bytes(original_f1),
            replacement_bytes=b"# replaced api successfully\n",
        ),
        FileRepairTarget(
            rel_path="src/client.ts",
            expected_file_hash=sha256_bytes(original_f2),
            replacement_bytes=b"// replaced client\n",
        ),
    ]

    real_replace = RepairTransactionManager._atomic_replace

    def fail_on_second_replace(src, dst):
        # Allow file 1 replace, fail on file 2 replace, allow file 1 restore
        if "client.ts" in str(dst) and ".gf_staged_" in str(src):
            raise OSError("Simulated crash on replacing file 2")
        return real_replace(src, dst)

    with patch.object(RepairTransactionManager, "_atomic_replace", side_effect=fail_on_second_replace):
        result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    assert "src/api.py" in result.restored_files
    # Both files must be restored byte-for-byte
    assert f1.read_bytes() == original_f1
    assert f2.read_bytes() == original_f2


# -----------------------------------------------------------------------------
# 4. Failure during restoration (Corrupted or locked restoration)
# -----------------------------------------------------------------------------
def test_failure_during_restoration_raises_corruption_error(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    original_f1 = f1.read_bytes()

    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=sha256_bytes(original_f1),
            replacement_bytes=b"# new api content\n",
        )
    ]

    # Force a failure after replacement during rollback by sabotaging _restore_single_entry
    with patch.object(
        RepairTransactionManager,
        "_restore_single_entry",
        side_effect=RestorationCorruptionError("Unrecoverable disk error during restore"),
    ), patch.object(
        RepairTransactionManager,
        "_atomic_replace",
        side_effect=OSError("Trigger rollback"),
    ):
        with pytest.raises(RestorationCorruptionError) as exc_info:
            RepairTransactionManager.execute_transaction(project_workspace, targets)

        assert "CRITICAL: Failed to cleanly restore all files" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 5. External modification before application (Pre-flight drift detection)
# -----------------------------------------------------------------------------
def test_external_modification_before_application(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    initial_f1 = f1.read_bytes()
    expected_hash = sha256_bytes(initial_f1)

    # Simulate developer editing file externally
    f1.write_bytes(b"# external edit by developer\n")

    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=expected_hash,
            replacement_bytes=b"# new api patch\n",
        )
    ]

    result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    assert "File hash drift" in (result.error_message or "")
    # Developer's edit is NOT overwritten
    assert f1.read_bytes() == b"# external edit by developer\n"


# -----------------------------------------------------------------------------
# 6. Concurrent modification during the transaction
# -----------------------------------------------------------------------------
def test_concurrent_modification_during_transaction(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    original_f1 = f1.read_bytes()
    original_f2 = f2.read_bytes()

    targets = [
        FileRepairTarget(
            rel_path="src/api.py",
            expected_file_hash=sha256_bytes(original_f1),
            replacement_bytes=b"# replaced api\n",
        ),
        FileRepairTarget(
            rel_path="src/client.ts",
            expected_file_hash=sha256_bytes(original_f2),
            replacement_bytes=b"// replaced client\n",
        ),
    ]

    real_replace = os.replace

    def tamper_f2_before_its_turn(src, dst):
        if "api.py" in str(dst):
            res = real_replace(src, dst)
            # Concurrently modify f2 right before its replacement
            f2.write_bytes(b"// concurrent modification by developer\n")
            return res
        return real_replace(src, dst)

    with patch("os.replace", side_effect=tamper_f2_before_its_turn):
        result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    assert "Concurrent modification detected on 'src/client.ts'" in (result.error_message or "")
    # f1 should be restored to its original state
    assert f1.read_bytes() == original_f1
    # f2 retains the concurrent edit
    assert f2.read_bytes() == b"// concurrent modification by developer\n"


# -----------------------------------------------------------------------------
# 7. Backup corruption (Snapshot tampered with)
# -----------------------------------------------------------------------------
def test_backup_corruption_detection(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    original_f1 = f1.read_bytes()

    entry = JournalEntry(
        target_rel_path="src/api.py",
        abs_path=str(f1),
        snapshot_rel_path="snapshots/corrupted.bin",
        expected_sha256=sha256_bytes(original_f1),
        replacement_sha256=sha256_bytes(b"# new\n"),
        original_mode=0o644,
        status="replaced",
    )

    tx_dir = project_workspace / ".ghostflow" / "backups" / "tx_test_corrupt"
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "corrupted.bin").write_bytes(b"corrupted backup bytes")

    with pytest.raises(BackupCorruptedError) as exc_info:
        RepairTransactionManager._restore_single_entry(
            project_workspace, tx_dir, entry, "tx_test_corrupt"
        )

    assert "Snapshot hash corrupted" in str(exc_info.value)


# -----------------------------------------------------------------------------
# 8. Path traversal and symlink escape
# -----------------------------------------------------------------------------
def test_path_traversal_rejection(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    original_f1 = f1.read_bytes()

    targets = [
        FileRepairTarget(
            rel_path="../outside.txt",
            expected_file_hash="dummy",
            replacement_bytes=b"escaped content",
        )
    ]

    result = RepairTransactionManager.execute_transaction(project_workspace, targets)
    assert result.success is False
    assert "Path traversal rejected" in (result.error_message or "")


# -----------------------------------------------------------------------------
# 9. Byte-for-byte restoration of every affected file
# -----------------------------------------------------------------------------
def test_byte_for_byte_restoration_across_all_files(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"
    f3 = project_workspace / "config.json"

    orig1 = f1.read_bytes()
    orig2 = f2.read_bytes()
    orig3 = f3.read_bytes()

    targets = [
        FileRepairTarget("src/api.py", sha256_bytes(orig1), b"# new 1\n"),
        FileRepairTarget("src/client.ts", sha256_bytes(orig2), b"// new 2\n"),
        FileRepairTarget("config.json", sha256_bytes(orig3), b'{"new": 3}\n'),
    ]

    # Apply transaction successfully
    result = RepairTransactionManager.execute_transaction(project_workspace, targets)
    assert result.success is True
    assert result.state == TransactionState.COMMITTED

    # Verify all files changed
    assert f1.read_bytes() == b"# new 1\n"
    assert f2.read_bytes() == b"// new 2\n"
    assert f3.read_bytes() == b'{"new": 3}\n'

    # Now manually rollback the transaction
    rb_result = RepairTransactionManager.rollback_transaction(
        project_workspace, result.transaction_id
    )
    assert rb_result.success is True
    assert rb_result.state == TransactionState.ROLLED_BACK

    # Verify exact byte equality
    assert f1.read_bytes() == orig1
    assert f2.read_bytes() == orig2
    assert f3.read_bytes() == orig3
    assert sha256_bytes(f1.read_bytes()) == sha256_bytes(orig1)
    assert sha256_bytes(f2.read_bytes()) == sha256_bytes(orig2)
    assert sha256_bytes(f3.read_bytes()) == sha256_bytes(orig3)


# -----------------------------------------------------------------------------
# 10. Successful multi-file transaction
# -----------------------------------------------------------------------------
def test_successful_multi_file_transaction(project_workspace: Path):
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    orig1 = f1.read_bytes()
    orig2 = f2.read_bytes()

    new1 = b"def get_user():\n    return {'user': 'bob'}\n"
    new2 = b"export async function fetchUser() { return fetch('/api/v2/user'); }\n"

    targets = [
        FileRepairTarget("src/api.py", sha256_bytes(orig1), new1),
        FileRepairTarget("src/client.ts", sha256_bytes(orig2), new2),
    ]

    result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is True
    assert result.state == TransactionState.COMMITTED
    assert result.modified_files == ["src/api.py", "src/client.ts"]

    assert f1.read_bytes() == new1
    assert f2.read_bytes() == new2


# -----------------------------------------------------------------------------
# Additional test: Project lock prevents concurrent transactions
# -----------------------------------------------------------------------------
def test_project_lock_prevents_concurrent_runs(project_workspace: Path):
    lock1 = ProjectRepairLock(project_workspace, "tx_11111111_111111_aaaaaaaa")
    lock1.acquire()

    lock2 = ProjectRepairLock(project_workspace, "tx_22222222_222222_bbbbbbbb")
    with pytest.raises(ProjectLockError) as exc_info:
        lock2.acquire()

    assert "locked by active transaction 'tx_11111111_111111_aaaaaaaa'" in str(exc_info.value)

    lock1.release()
    # Now lock2 can acquire
    lock2.acquire()
    lock2.release()


# -----------------------------------------------------------------------------
# Crash Recovery Tests (Milestone 5.1.1 Audit)
# -----------------------------------------------------------------------------
def test_crash_recovery_after_staging_before_first_replace(project_workspace: Path):
    """Crash occurs after backup is staged and temp files exist, but before any file replacement."""
    f1 = project_workspace / "src" / "api.py"
    orig_f1 = f1.read_bytes()

    tx_id = "tx_20261031_120000_11111111"
    tx_dir = project_workspace / ".ghostflow" / "backups" / tx_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)

    snap_file = snap_dir / "snap_api.bin"
    snap_file.write_bytes(orig_f1)

    # Simulated orphaned staged temp file
    staged_tmp = project_workspace / "src" / f".gf_staged_{tx_id}_api.py.tmp"
    staged_tmp.write_bytes(b"# partial staged\n")

    journal = {
        "transaction_id": tx_id,
        "canonical_project_root": str(project_workspace),
        "created_at": "2026-10-31T12:00:00Z",
        "state": "backup_staged",
        "proposal_id": "prop_1",
        "entries": [
            {
                "target_rel_path": "src/api.py",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_api.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"# new\n"),
                "original_mode": 0o644,
                "status": "staged",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2))

    reports = RepairTransactionManager.recover_interrupted_transactions(project_workspace)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is True
    assert rep.prior_state == "backup_staged"
    # Orphaned staged file cleaned up
    assert not staged_tmp.exists()
    assert f1.read_bytes() == orig_f1


def test_crash_recovery_after_replacing_first_file(project_workspace: Path):
    """Crash occurs after replacing file 1, but before file 2 is processed."""
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    orig_f1 = f1.read_bytes()
    orig_f2 = f2.read_bytes()

    # File 1 was replaced before the simulated crash
    f1.write_bytes(b"# replaced content 1\n")
    replaced_f1_sha = sha256_bytes(b"# replaced content 1\n")

    tx_id = "tx_20261031_120100_22222222"
    tx_dir = project_workspace / ".ghostflow" / "backups" / tx_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)

    (snap_dir / "snap_api.bin").write_bytes(orig_f1)
    (snap_dir / "snap_client.bin").write_bytes(orig_f2)

    journal = {
        "transaction_id": tx_id,
        "canonical_project_root": str(project_workspace),
        "created_at": "2026-10-31T12:01:00Z",
        "state": "applying",
        "proposal_id": "prop_2",
        "entries": [
            {
                "target_rel_path": "src/api.py",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_api.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": replaced_f1_sha,
                "original_mode": 0o644,
                "status": "replaced",
            },
            {
                "target_rel_path": "src/client.ts",
                "abs_path": str(f2),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f2),
                "replacement_sha256": sha256_bytes(b"// new client\n"),
                "original_mode": 0o644,
                "status": "staged",
            },
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2))

    reports = RepairTransactionManager.recover_interrupted_transactions(project_workspace)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is True
    assert rep.prior_state == "applying"
    assert "src/api.py" in rep.restored_files
    # File 1 restored byte-for-byte; File 2 was untouched
    assert f1.read_bytes() == orig_f1
    assert f2.read_bytes() == orig_f2


def test_crash_recovery_after_replacing_multiple_files(project_workspace: Path):
    """Crash occurs after replacing both files before commit was written."""
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    orig_f1 = f1.read_bytes()
    orig_f2 = f2.read_bytes()

    f1.write_bytes(b"# replaced 1\n")
    f2.write_bytes(b"// replaced 2\n")

    tx_id = "tx_20261031_120200_33333333"
    tx_dir = project_workspace / ".ghostflow" / "backups" / tx_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)

    (snap_dir / "snap_api.bin").write_bytes(orig_f1)
    (snap_dir / "snap_client.bin").write_bytes(orig_f2)

    journal = {
        "transaction_id": tx_id,
        "canonical_project_root": str(project_workspace),
        "created_at": "2026-10-31T12:02:00Z",
        "state": "applying",
        "proposal_id": "prop_3",
        "entries": [
            {
                "target_rel_path": "src/api.py",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_api.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"# replaced 1\n"),
                "original_mode": 0o644,
                "status": "replaced",
            },
            {
                "target_rel_path": "src/client.ts",
                "abs_path": str(f2),
                "snapshot_rel_path": "snapshots/snap_client.bin",
                "expected_sha256": sha256_bytes(orig_f2),
                "replacement_sha256": sha256_bytes(b"// replaced 2\n"),
                "original_mode": 0o644,
                "status": "replaced",
            },
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2))

    reports = RepairTransactionManager.recover_interrupted_transactions(project_workspace)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is True
    assert set(rep.restored_files) == {"src/api.py", "src/client.ts"}
    assert f1.read_bytes() == orig_f1
    assert f2.read_bytes() == orig_f2


def test_crash_recovery_during_rollback(project_workspace: Path):
    """Crash occurred while rollback was in progress."""
    f1 = project_workspace / "src" / "api.py"
    orig_f1 = f1.read_bytes()
    f1.write_bytes(b"# replaced but crash during rollback\n")

    tx_id = "tx_20261031_120300_44444444"
    tx_dir = project_workspace / ".ghostflow" / "backups" / tx_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_api.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_id,
        "canonical_project_root": str(project_workspace),
        "created_at": "2026-10-31T12:03:00Z",
        "state": "rolling_back",
        "proposal_id": "prop_4",
        "entries": [
            {
                "target_rel_path": "src/api.py",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_api.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"# replaced but crash during rollback\n"),
                "original_mode": 0o644,
                "status": "restoring",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2))

    reports = RepairTransactionManager.recover_interrupted_transactions(project_workspace)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is True
    assert rep.prior_state == "rolling_back"
    assert f1.read_bytes() == orig_f1


def test_crash_recovery_conflict_detection_no_blind_overwrite(project_workspace: Path):
    """Never blindly restore a file whose current content differs from expected intermediate state."""
    f1 = project_workspace / "src" / "api.py"
    orig_f1 = f1.read_bytes()

    # Developer modified the file after the crash
    f1.write_bytes(b"# developer manual fix made after crash!\n")

    tx_id = "tx_20261031_120400_55555555"
    tx_dir = project_workspace / ".ghostflow" / "backups" / tx_id
    snap_dir = tx_dir / "snapshots"
    snap_dir.mkdir(parents=True)
    (snap_dir / "snap_api.bin").write_bytes(orig_f1)

    journal = {
        "transaction_id": tx_id,
        "canonical_project_root": str(project_workspace),
        "created_at": "2026-10-31T12:04:00Z",
        "state": "applying",
        "proposal_id": "prop_5",
        "entries": [
            {
                "target_rel_path": "src/api.py",
                "abs_path": str(f1),
                "snapshot_rel_path": "snapshots/snap_api.bin",
                "expected_sha256": sha256_bytes(orig_f1),
                "replacement_sha256": sha256_bytes(b"# old replaced code before developer fix\n"),
                "original_mode": 0o644,
                "status": "replaced",
            }
        ],
    }
    (tx_dir / "journal.json").write_text(json.dumps(journal, indent=2))

    reports = RepairTransactionManager.recover_interrupted_transactions(project_workspace)
    assert len(reports) == 1
    rep = reports[0]
    assert rep.recovered is False
    assert "src/api.py" in rep.conflicts
    # The developer's manual fix is PRESERVED, not blindly overwritten!
    assert f1.read_bytes() == b"# developer manual fix made after crash!\n"


def test_developer_modifies_already_replaced_file_before_second_file_fails(project_workspace: Path):
    """File 1 replaced, developer concurrently edits File 1, then File 2 replace fails.

    Rollback must detect that File 1 differs from expected replacement and avoid overwriting developer edit.
    """
    f1 = project_workspace / "src" / "api.py"
    f2 = project_workspace / "src" / "client.ts"

    orig_f1 = f1.read_bytes()
    orig_f2 = f2.read_bytes()

    targets = [
        FileRepairTarget("src/api.py", sha256_bytes(orig_f1), b"# new 1\n"),
        FileRepairTarget("src/client.ts", sha256_bytes(orig_f2), b"// new 2\n"),
    ]

    real_replace = RepairTransactionManager._atomic_replace

    def tamper_f1_then_fail_f2(src, dst):
        if "api.py" in str(dst) and ".gf_staged_" in str(src):
            res = real_replace(src, dst)
            # Concurrently tamper f1 right after its replacement
            f1.write_bytes(b"# concurrent edit on file 1 by developer\n")
            return res
        if "client.ts" in str(dst) and ".gf_staged_" in str(src):
            raise OSError("Simulated failure replacing file 2")
        return real_replace(src, dst)

    with patch.object(RepairTransactionManager, "_atomic_replace", side_effect=tamper_f1_then_fail_f2):
        result = RepairTransactionManager.execute_transaction(project_workspace, targets)

    assert result.success is False
    assert result.state == TransactionState.ROLLED_BACK
    # f1 had a conflict, so rollback aborted overwrite of developer changes
    assert "src/api.py" in result.conflicts
    assert f1.read_bytes() == b"# concurrent edit on file 1 by developer\n"
    assert f2.read_bytes() == orig_f2
