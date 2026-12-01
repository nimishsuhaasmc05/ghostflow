"""Tests for GhostFlow Secure Remote GitHub Scanner.

Verifies URL validation, security controls, symlink neutralization,
resource limits, safe cleanup, read-only restrictions, and API endpoints.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest
from fastapi.testclient import TestClient

from ghostflow.remote_scanner import (
    validate_github_url,
    acquire_remote_repository,
    scan_remote_github_repository,
    _neutralize_symlinks,
    _enforce_resource_limits,
    _sanitize_error,
    safe_rmtree,
    MAX_REPO_SIZE_BYTES,
    MAX_FILE_COUNT,
    MAX_SINGLE_FILE_BYTES,
    DEFAULT_MAX_REPO_SIZE_BYTES,
    ConcurrencyLimitError,
    concurrency_manager,
    get_max_repo_size_bytes,
    get_max_single_file_bytes,
    get_max_file_count,
    get_max_concurrent_scans,
    get_remote_resource_limits,
)
from backend.api.main import app

client = TestClient(app)


# -----------------------------------------------------------------------------
# 1. GitHub URL Validation Tests
# -----------------------------------------------------------------------------

def test_validate_github_url_valid_cases():
    valid_cases = [
        ("https://github.com/owner/repo", "owner", "repo"),
        ("https://github.com/fastapi/fastapi.git", "fastapi", "fastapi"),
        ("https://github.com/facebook/react/", "facebook", "react"),
        ("https://github.com/my-org-123/my_repo-name.test", "my-org-123", "my_repo-name.test"),
    ]
    for url, exp_owner, exp_repo in valid_cases:
        owner, repo, norm = validate_github_url(url)
        assert owner == exp_owner
        assert repo == exp_repo
        assert norm == f"https://github.com/{exp_owner}/{exp_repo}"


def test_validate_github_url_invalid_cases():
    invalid_cases = [
        "",
        "not-a-url",
        "http://github.com/owner/repo",  # Insecure HTTP
        "https://gitlab.com/owner/repo",  # Non-GitHub host
        "https://github.com/owner",  # Missing repo
        "https://github.com/owner/repo/tree/main",  # Subpath
        "https://github.com/owner/repo?param=value",  # Query params
        "https://github.com/owner/repo#readme",  # Fragment
        "https://user:pass@github.com/owner/repo",  # Credentials
        "https://github.com/owner/../repo",  # Traversal attempt
        "https://github.com/owner/repo;rm -rf",  # Injection attempt
        "https://github.com/owner/.",  # Dot repo
        "https://github.com/owner/..",  # Double dot repo
    ]
    for url in invalid_cases:
        with pytest.raises(ValueError):
            validate_github_url(url)


# -----------------------------------------------------------------------------
# 2. Symlink Escape Neutralization Tests
# -----------------------------------------------------------------------------

def test_neutralize_symlinks_outside_repo(tmp_path: Path):
    repo_dir = tmp_path / "cloned_repo"
    repo_dir.mkdir()
    (repo_dir / "safe_file.py").write_text("print('safe')")

    outside_file = tmp_path / "secret.env"
    outside_file.write_text("DATABASE_PASSWORD=secret")

    # Create escaping symlink inside repo pointing outside
    escaping_symlink = repo_dir / "evil_symlink.py"
    try:
        os.symlink(outside_file, escaping_symlink)
    except OSError:
        pytest.skip("Symlink creation not permitted in this test environment")

    assert escaping_symlink.is_symlink()

    neutralized = _neutralize_symlinks(repo_dir)
    assert neutralized >= 1
    # Evil symlink should have been unlinked/removed
    assert not escaping_symlink.exists()
    # Safe file is preserved
    assert (repo_dir / "safe_file.py").exists()


# -----------------------------------------------------------------------------
# 3. Resource Limits Enforcement Tests
# -----------------------------------------------------------------------------

def test_enforce_resource_limits_normal(tmp_path: Path):
    repo_dir = tmp_path / "small_repo"
    repo_dir.mkdir()
    (repo_dir / "a.ts").write_text("const x = 1;")
    (repo_dir / "b.py").write_text("x = 1")

    files, size = _enforce_resource_limits(repo_dir, max_size_bytes=1000, max_files=10)
    assert files == 2
    assert size > 0


def test_enforce_resource_limits_file_count_exceeded(tmp_path: Path):
    repo_dir = tmp_path / "too_many_files"
    repo_dir.mkdir()
    for i in range(5):
        (repo_dir / f"file_{i}.txt").write_text("ok")

    with pytest.raises(ValueError, match="Repository exceeds file limit"):
        _enforce_resource_limits(repo_dir, max_files=3)


def test_enforce_resource_limits_size_exceeded(tmp_path: Path):
    repo_dir = tmp_path / "too_large"
    repo_dir.mkdir()
    (repo_dir / "large.bin").write_bytes(b"x" * 2000)

    with pytest.raises(ValueError, match="Repository exceeds size limit"):
        _enforce_resource_limits(repo_dir, max_size_bytes=1000)


def test_enforce_resource_limits_single_file_exceeded(tmp_path: Path):
    repo_dir = tmp_path / "single_file_too_large"
    repo_dir.mkdir()
    (repo_dir / "huge.dat").write_bytes(b"x" * 500)

    with pytest.raises(ValueError, match="single-file limit"):
        _enforce_resource_limits(repo_dir, max_single_file_bytes=200)


def test_enforce_resource_limits_ignores_single_file_cap_for_git_packfiles(tmp_path: Path):
    repo_dir = tmp_path / "git_pack_repo"
    pack_dir = repo_dir / ".git" / "objects" / "pack"
    pack_dir.mkdir(parents=True)
    (pack_dir / "pack-test.pack").write_bytes(b"x" * 500)
    (repo_dir / "app.py").write_text("print('ok')")

    # Packfile exceeds single-file cap (200 B) but stays within total repo cap (1000 B)
    files, size = _enforce_resource_limits(
        repo_dir, max_size_bytes=1000, max_single_file_bytes=200
    )
    assert files == 2
    assert size >= 500

    # Total repo size cap still applies to .git packfiles
    with pytest.raises(ValueError, match="Repository exceeds size limit"):
        _enforce_resource_limits(repo_dir, max_size_bytes=400, max_single_file_bytes=200)


# -----------------------------------------------------------------------------
# 4. Clone Failure, Timeout, and Real-Time Limit Handling
# -----------------------------------------------------------------------------

def test_acquire_remote_repository_timeout(tmp_path: Path):
    mock_proc = MagicMock()
    mock_proc.poll.return_value = None  # Process running continuously
    mock_proc.communicate.return_value = ("", "")

    with patch("subprocess.Popen", return_value=mock_proc):
        with pytest.raises(TimeoutError, match="timed out"):
            acquire_remote_repository("https://github.com/owner/repo", tmp_path / "out", timeout_seconds=1)


def test_acquire_remote_repository_not_found(tmp_path: Path):
    mock_proc = MagicMock()
    mock_proc.poll.return_value = 128
    mock_proc.returncode = 128
    mock_proc.communicate.return_value = ("", "fatal: repository 'https://github.com/owner/repo' not found")

    with patch("subprocess.Popen", return_value=mock_proc):
        with pytest.raises(ValueError, match="Repository not found or inaccessible"):
            acquire_remote_repository("https://github.com/owner/repo", tmp_path / "out")


def test_acquire_remote_repository_disk_limit_during_clone(tmp_path: Path):
    target = tmp_path / "target_repo"
    target.mkdir(parents=True)
    # Write a file exceeding the test size limit
    (target / "large.blob").write_bytes(b"x" * 2000)

    mock_proc = MagicMock()
    mock_proc.poll.return_value = None
    mock_proc.communicate.return_value = ("", "")

    with patch("ghostflow.remote_scanner.MAX_REPO_SIZE_BYTES", 1000):
        with patch("subprocess.Popen", return_value=mock_proc):
            with pytest.raises(ValueError, match="acquisition size limit"):
                acquire_remote_repository("https://github.com/owner/repo", target, timeout_seconds=10)


# -----------------------------------------------------------------------------
# 5. Remote Scan Execution & Guaranteed Workspace Cleanup
# -----------------------------------------------------------------------------

def test_scan_remote_github_repository_cleans_up_on_success(tmp_path: Path):
    # Mock acquire_remote_repository to copy our demo-project fixture into the clone target
    demo_fixture = Path("./fixtures/demo-project").resolve()

    def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
        shutil.copytree(demo_fixture, target_dir)

    with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
        report = scan_remote_github_repository("https://github.com/test-org/test-repo")

        assert report["is_remote_github"] is True
        assert report["read_only"] is True
        assert report["project_path"] == "https://github.com/test-org/test-repo"
        assert report["owner"] == "test-org"
        assert report["repo"] == "test-repo"
        assert len(report["findings"]) > 0


def test_scan_remote_github_repository_cleans_up_on_error():
    # Verify cleanup runs even when an exception is raised
    recorded_temp_dir: Path | None = None

    def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
        nonlocal recorded_temp_dir
        recorded_temp_dir = target_dir.parent
        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / "corrupted.txt").write_text("test")
        raise RuntimeError("Simulated mid-scan error")

    with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
        with pytest.raises(RuntimeError, match="Simulated mid-scan error"):
            scan_remote_github_repository("https://github.com/test-org/test-repo")

    # The temporary workspace parent directory must be removed by the finally block
    assert recorded_temp_dir is not None
    assert not recorded_temp_dir.exists()


def test_safe_rmtree_guard_prevents_unrelated_deletion(tmp_path: Path):
    # A regular folder outside temp must NOT be deleted by safe_rmtree
    precious_dir = tmp_path / "precious_data"
    precious_dir.mkdir()
    (precious_dir / "important.txt").write_text("keep me safe")

    safe_rmtree(precious_dir)
    assert precious_dir.exists()
    assert (precious_dir / "important.txt").exists()


def test_sanitize_error_scrubs_paths_and_tokens():
    temp_dir = Path(tempfile.gettempdir()) / "ghostflow_remote_12345"
    err = f"Failed at {temp_dir}\\repo with token https://ghp_secretToken@github.com/owner/repo"
    sanitized = _sanitize_error(err, temp_dir)

    assert "ghp_secretToken" not in sanitized
    assert str(temp_dir) not in sanitized
    assert "<workspace>" in sanitized


# -----------------------------------------------------------------------------
# 6. Read-Only Boundary & Repair Endpoint Protection Tests
# -----------------------------------------------------------------------------

def test_repair_endpoints_reject_remote_github_urls():
    mock_finding = {
        "id": "f1",
        "rule_id": "API002",
        "title": "Method Drift",
        "severity": "high",
        "confidence": 1.0,
        "message": "Method mismatch between GET and POST",
        "recommendation": "Sync",
        "evidence": [],
    }
    mock_proposal = {
        "finding_id": "f1",
        "rule_id": "API002",
        "file": "frontend/api.ts",
        "diff": "---",
        "explanation": "Fix",
        "can_autofix": True,
        "validation_status": "valid",
        "start_line": 1,
        "end_line": 2,
        "original_code": "fetch('/api/test')",
        "replacement_code": "fetch('/api/test', { method: 'POST' })",
        "confidence": 1.0,
        "content_hash": "abc123hash",
    }

    # 1. Explain
    res_expl = client.post("/api/repair/explain", json={
        "project_path": "https://github.com/owner/repo",
        "finding": mock_finding,
    })
    assert res_expl.status_code == 403
    assert "Remote or temporary repositories cannot be modified" in res_expl.json()["detail"]

    # 2. Propose
    res_prop = client.post("/api/repair/propose", json={
        "project_path": "https://github.com/owner/repo",
        "finding": mock_finding,
    })
    assert res_prop.status_code == 403
    assert "Remote or temporary repositories cannot be modified" in res_prop.json()["detail"]

    # 3. Apply
    res_apply = client.post("/api/repair/apply", json={
        "project_path": "https://github.com/owner/repo",
        "proposal": mock_proposal,
        "previous_findings": [],
    })
    assert res_apply.status_code == 403
    assert "Remote or temporary repositories cannot be modified" in res_apply.json()["detail"]

    # 4. Rollback
    res_roll = client.post("/api/repair/rollback", json={
        "project_path": "https://github.com/owner/repo",
        "backup_id": "bk_20261031_120000_12345678",
        "previous_findings": [],
    })
    assert res_roll.status_code == 403
    assert "Remote or temporary repositories cannot be modified" in res_roll.json()["detail"]


# -----------------------------------------------------------------------------
# 7. Backend API Endpoint Tests (/api/scan/github)
# -----------------------------------------------------------------------------

def test_api_scan_github_endpoint():
    demo_fixture = Path("./fixtures/demo-project").resolve()

    def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
        shutil.copytree(demo_fixture, target_dir)

    with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
        res = client.post("/api/scan/github", json={
            "repo_url": "https://github.com/hcp-uw/react-fastapi-starter-template",
            "auto_detect_openapi": True,
        })
        assert res.status_code == 200
        data = res.json()
        assert data["is_remote_github"] is True
        assert data["read_only"] is True
        assert data["owner"] == "hcp-uw"
        assert data["repo"] == "react-fastapi-starter-template"
        assert "scan_id" in data
        assert "timestamp" in data
        assert len(data["findings"]) > 0


def test_api_scan_github_invalid_url():
    res = client.post("/api/scan/github", json={
        "repo_url": "https://gitlab.com/not/github",
    })
    assert res.status_code == 400
    assert "Invalid GitHub repository URL" in res.json()["detail"]


# -----------------------------------------------------------------------------
# 8. Configurable Resource Limits & Concurrency Tests
# -----------------------------------------------------------------------------

def test_configurable_repo_size_default_and_env():
    # Initial default is 500 MB
    assert DEFAULT_MAX_REPO_SIZE_BYTES == 500 * 1024 * 1024
    assert get_max_repo_size_bytes() == 500 * 1024 * 1024

    # Configurable via environment variable
    with patch.dict(os.environ, {"GHOSTFLOW_MAX_REPO_SIZE_MB": "250"}):
        assert get_max_repo_size_bytes() == 250 * 1024 * 1024

    # Safe validation bounds (ignores invalid numbers or non-positive values)
    with patch.dict(os.environ, {"GHOSTFLOW_MAX_REPO_SIZE_MB": "invalid"}):
        assert get_max_repo_size_bytes() == 500 * 1024 * 1024

    with patch.dict(os.environ, {"GHOSTFLOW_MAX_REPO_SIZE_MB": "-5"}):
        assert get_max_repo_size_bytes() == 500 * 1024 * 1024


def test_configurable_single_file_and_file_count():
    assert get_max_single_file_bytes() == 10 * 1024 * 1024
    assert get_max_file_count() == 15_000

    with patch.dict(os.environ, {"GHOSTFLOW_MAX_SINGLE_FILE_MB": "25"}):
        assert get_max_single_file_bytes() == 25 * 1024 * 1024

    with patch.dict(os.environ, {"GHOSTFLOW_MAX_FILE_COUNT": "25000"}):
        assert get_max_file_count() == 25_000


def test_configurable_concurrency_limit_and_manager():
    concurrency_manager.reset()
    assert get_max_concurrent_scans() == 2
    assert concurrency_manager.max_concurrent == 2
    assert concurrency_manager.active_count == 0

    with patch.dict(os.environ, {"GHOSTFLOW_MAX_CONCURRENT_REMOTE_SCANS": "4"}):
        assert get_max_concurrent_scans() == 4
        assert concurrency_manager.max_concurrent == 4


def test_concurrency_manager_rejection_at_capacity():
    concurrency_manager.reset()
    try:
        # Default capacity is 2
        assert concurrency_manager.acquire() is True
        assert concurrency_manager.active_count == 1
        assert concurrency_manager.acquire() is True
        assert concurrency_manager.active_count == 2

        # 3rd request must be rejected
        assert concurrency_manager.acquire() is False

        # Release one slot
        concurrency_manager.release()
        assert concurrency_manager.active_count == 1

        # Now can acquire again
        assert concurrency_manager.acquire() is True
        assert concurrency_manager.active_count == 2
    finally:
        concurrency_manager.reset()


def test_concurrency_slot_guaranteed_release_on_error(tmp_path: Path):
    concurrency_manager.reset()
    assert concurrency_manager.active_count == 0

    def failing_acquire(*args, **kwargs):
        raise RuntimeError("Network error during acquisition")

    with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=failing_acquire):
        with pytest.raises(RuntimeError, match="Network error during acquisition"):
            scan_remote_github_repository("https://github.com/owner/failing-repo")

    # Slot must have been cleanly released in finally block
    assert concurrency_manager.active_count == 0


def test_concurrent_remote_scans_rejection_via_api():
    concurrency_manager.reset()
    demo_fixture = Path("./fixtures/demo-project").resolve()

    def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
        shutil.copytree(demo_fixture, target_dir)

    try:
        # Fill capacity manually to simulate ongoing active scans
        concurrency_manager.acquire()
        concurrency_manager.acquire()
        assert concurrency_manager.active_count == 2

        # Additional request over API must return HTTP 429 Too Many Requests
        with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
            res = client.post("/api/scan/github", json={
                "repo_url": "https://github.com/owner/third-repo",
            })
            assert res.status_code == 429
            assert "Server busy: maximum concurrent remote scans" in res.json()["detail"]
            assert res.headers.get("Retry-After") == "5"

        # Release one slot
        concurrency_manager.release()
        assert concurrency_manager.active_count == 1

        # Now API call succeeds
        with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
            res2 = client.post("/api/scan/github", json={
                "repo_url": "https://github.com/owner/now-available-repo",
            })
            assert res2.status_code == 200
    finally:
        concurrency_manager.reset()


def test_concurrent_scans_independent_directories():
    concurrency_manager.reset()
    demo_fixture = Path("./fixtures/demo-project").resolve()
    assigned_workspaces = []

    def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
        assigned_workspaces.append(target_dir.parent)
        shutil.copytree(demo_fixture, target_dir)

    with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
        report1 = scan_remote_github_repository("https://github.com/owner/repo-one")
        report2 = scan_remote_github_repository("https://github.com/owner/repo-two")

    assert len(assigned_workspaces) == 2
    # Verify each scan was assigned its own isolated unique directory
    assert assigned_workspaces[0] != assigned_workspaces[1]
    assert "ghostflow_remote_" in assigned_workspaces[0].name
    assert "ghostflow_remote_" in assigned_workspaces[1].name
    # Both cleaned up
    assert not assigned_workspaces[0].exists()
    assert not assigned_workspaces[1].exists()


def test_api_scan_limits_endpoint_and_classification():
    res = client.get("/api/scan/limits")
    assert res.status_code == 200
    data = res.json()

    assert data["max_repo_size_mb"] == 500
    assert data["max_single_file_mb"] == 10
    assert data["max_file_count"] == 15000
    assert data["max_concurrent_scans"] == 2
    assert "enforcement" in data
    assert "hard_enforced" in data["enforcement"]
    assert "best_effort" in data["enforcement"]
    assert len(data["enforcement"]["hard_enforced"]) >= 6
    assert len(data["enforcement"]["best_effort"]) >= 1


def test_async_scan_job_completes_and_polls(tmp_path: Path):
    import time as _time

    mock_report = {
        "project_path": "https://github.com/octocat/Hello-World",
        "frontend_calls": 2,
        "backend_routes": 2,
        "findings": [],
        "is_remote_github": True,
        "read_only": True,
    }
    with patch("backend.api.main.scan_remote_github_repository", return_value=mock_report), patch(
        "backend.api.main.save_scan",
        return_value=MagicMock(scan_id="scan_async_001", timestamp="2026-12-01T00:00:00Z"),
    ):
        res = client.post(
            "/api/scan/jobs",
            json={"project_path": "https://github.com/octocat/Hello-World"},
        )
        assert res.status_code == 202
        job_id = res.json()["job_id"]

        for _ in range(20):
            poll = client.get(f"/api/scan/jobs/{job_id}")
            assert poll.status_code == 200
            data = poll.json()
            if data["status"] == "completed":
                assert data["result"]["scan_id"] == "scan_async_001"
                return
            _time.sleep(0.05)

        pytest.fail("Async scan job did not complete in time")


def test_async_scan_job_propagates_concurrency_429():
    import time as _time

    with patch(
        "backend.api.main.scan_remote_github_repository",
        side_effect=ConcurrencyLimitError("Server busy: maximum concurrent remote scans (2) reached."),
    ):
        res = client.post(
            "/api/scan/jobs",
            json={"project_path": "https://github.com/octocat/Hello-World"},
        )
        assert res.status_code == 202
        job_id = res.json()["job_id"]

        for _ in range(20):
            poll = client.get(f"/api/scan/jobs/{job_id}")
            assert poll.status_code == 200
            data = poll.json()
            if data["status"] == "failed":
                assert data["status_code"] == 429
                assert "maximum concurrent remote scans" in data["error"]
                return
            _time.sleep(0.05)

        pytest.fail("Async scan job did not record failure in time")
