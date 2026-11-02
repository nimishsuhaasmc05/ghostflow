"""GhostFlow v0.4.0 GitHub Pull Request Intelligence Test Suite.
==============================================================
Tests Pull Request scanning, base vs. head transition verification,
quality gate enforcement (report, warn, enforce), change impact correlation,
duplicate-comment prevention, token hygiene, and Markdown report synthesis.
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import textwrap
from typing import Any
from unittest.mock import MagicMock, patch
import pytest

from ghostflow.pr_intelligence import (
    analyze_pull_request,
    evaluate_quality_gate,
    QualityGateConfig,
    PRAnalysisResult,
)
from ghostflow.pr_report import generate_pr_markdown_report, MARKER_TAG
from ghostflow.pr_commenter import (
    find_existing_ghostflow_comment,
    post_or_update_pr_comment,
    mask_token,
)
from ghostflow.pr_cli import main as pr_cli_main
from ghostflow.cli import main as root_cli_main


# ============================================================================
# FIXTURES: Git Repositories for PR Scenarios
# ============================================================================

def _init_git_repo(path: Path) -> None:
    subprocess.run(["git", "init"], cwd=str(path), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.name", "GhostFlowTester"], cwd=str(path), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.email", "test@ghostflow.local"], cwd=str(path), capture_output=True, check=True)


@pytest.fixture
def broken_api_contract_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Repository where PR introduces a broken API contract (missing backend route API001)."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "broken_api_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    # Base commit: matching frontend call and backend route
    fe = repo / "frontend" / "src"
    fe.mkdir(parents=True)
    (fe / "api.ts").write_text("export const getItems = () => fetch('/api/items');\n", encoding="utf-8")

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "routes.py").write_text(
        "from fastapi import FastAPI\napp = FastAPI()\n@app.get('/api/items')\ndef items(): return []\n",
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Initial base commit"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "checkout", "-b", "feature-pr"], cwd=str(repo), capture_output=True, check=True)

    # PR branch: add frontend call to /api/checkout without adding backend route (API001)
    (fe / "api.ts").write_text(
        "export const getItems = () => fetch('/api/items');\n"
        "export const checkout = () => fetch('/api/checkout', { method: 'POST' });\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: add checkout call"], cwd=str(repo), capture_output=True, check=True)

    return repo


@pytest.fixture
def database_mismatch_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Repository where PR introduces an unmigrated SQLAlchemy model column (DB002) & broken chain (DB007)."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "db_mismatch_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "models.py").write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base
        Base = declarative_base()
        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)
            name = Column(String(50))
        """),
        encoding="utf-8",
    )

    vers = be / "alembic" / "versions"
    vers.mkdir(parents=True)
    (vers / "0001_initial.py").write_text(
        textwrap.dedent("""
        revision = "rev_0001"
        down_revision = None
        from alembic import op
        import sqlalchemy as sa
        def upgrade():
            op.create_table("users", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("name", sa.String(50)))
        """),
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Base commit with aligned DB schema"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "checkout", "-b", "feature-pr"], cwd=str(repo), capture_output=True, check=True)

    # PR branch: add email column to User model without migration (DB002) and add broken migration (DB007)
    (be / "models.py").write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base
        Base = declarative_base()
        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)
            name = Column(String(50))
            email = Column(String(100))  # Unmigrated -> DB002
        """),
        encoding="utf-8",
    )
    (vers / "0002_orphaned.py").write_text(
        textwrap.dedent("""
        revision = "rev_0002"
        down_revision = "rev_nonexistent"  # Broken revision chain -> DB007
        def upgrade(): pass
        """),
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: model updates with schema drift"], cwd=str(repo), capture_output=True, check=True)

    return repo


@pytest.fixture
def integration_issue_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Repository where PR introduces prefix drift (INT001) and missing local frontend import (FE001)."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "integration_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    fe = repo / "frontend" / "src"
    fe.mkdir(parents=True)
    (fe / "users.ts").write_text("export const getUser = (id: string) => fetch(`/users/${id}`);\n", encoding="utf-8")

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "routes.py").write_text(
        "from fastapi import FastAPI\napp = FastAPI()\n@app.get('/api/users/{id}')\ndef get_u(id: str): return {}\n",
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Base commit"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "checkout", "-b", "feature-pr"], cwd=str(repo), capture_output=True, check=True)

    # PR: add broken import in frontend (FE001)
    (fe / "users.ts").write_text(
        "import { nonExistentHelper } from './missingFile';\n"
        "export const getUser = (id: string) => fetch(`/users/${id}`);\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: integration changes"], cwd=str(repo), capture_output=True, check=True)

    return repo


@pytest.fixture
def regression_transition_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Repository where PR resolves one pre-existing issue (API002) but introduces another (API001)."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "transition_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    fe = repo / "frontend" / "src"
    fe.mkdir(parents=True)
    # Base: method drift (calls PATCH /api/users, backend has PUT) -> API002
    (fe / "client.ts").write_text(
        "export const updateUser = () => fetch('/api/users', { method: 'PATCH' });\n",
        encoding="utf-8",
    )

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "routes.py").write_text(
        "from fastapi import FastAPI\napp = FastAPI()\n@app.put('/api/users')\ndef update(): return {}\n",
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Base with API002 method drift"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "checkout", "-b", "feature-pr"], cwd=str(repo), capture_output=True, check=True)

    # PR: fixes API002 by changing to PUT, but also adds a broken call to /api/deleted -> API001
    (fe / "client.ts").write_text(
        "export const updateUser = () => fetch('/api/users', { method: 'PUT' });\n"
        "export const deleteUser = () => fetch('/api/deleted', { method: 'DELETE' });\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: fix updateUser method, add deleteUser"], cwd=str(repo), capture_output=True, check=True)

    return repo


@pytest.fixture
def unaffected_clean_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Clean repository where PR touches non-contract files (docs and readme)."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "clean_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    (repo / "README.md").write_text("# Initial Readme\n", encoding="utf-8")
    fe = repo / "frontend" / "src"
    fe.mkdir(parents=True)
    (fe / "app.ts").write_text("export const health = () => fetch('/health');\n", encoding="utf-8")

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "routes.py").write_text(
        "from fastapi import FastAPI\napp = FastAPI()\n@app.get('/health')\ndef health(): return {'status':'ok'}\n",
        encoding="utf-8",
    )

    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Clean baseline"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "checkout", "-b", "feature-pr"], cwd=str(repo), capture_output=True, check=True)

    # PR modifies only README.md
    (repo / "README.md").write_text("# Updated Readme with Documentation\nAll tests pass.\n", encoding="utf-8")
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: documentation updates only"], cwd=str(repo), capture_output=True, check=True)

    return repo


# ============================================================================
# TEST SUITE 1: Quality Gate Modes on Broken API Contract
# ============================================================================

def test_pr_broken_api_contract_all_modes(broken_api_contract_repo: Path):
    """Test broken API contract detection across report, warn, and enforce quality gate modes."""
    # 1. Mode 'report': gate passes (non-blocking)
    cfg_report = QualityGateConfig(mode="report", fail_on="high", only_new=True)
    res_report = analyze_pull_request(broken_api_contract_repo, base_ref="main", gate_config=cfg_report)
    assert res_report.gate_verdict == "PASS"
    assert len(res_report.new_findings) >= 1
    new_rule_ids = {f["rule_id"] for f in res_report.new_findings}
    assert "API001" in new_rule_ids
    assert len(res_report.gate_violations) >= 1

    # 2. Mode 'warn': gate marks WARN (non-blocking)
    cfg_warn = QualityGateConfig(mode="warn", fail_on="high", only_new=True)
    res_warn = analyze_pull_request(broken_api_contract_repo, base_ref="main", gate_config=cfg_warn)
    assert res_warn.gate_verdict == "WARN"
    assert "Warning mode active" in res_warn.gate_explanation

    # 3. Mode 'enforce': gate FAILS (blocking)
    cfg_enforce = QualityGateConfig(mode="enforce", fail_on="high", only_new=True)
    res_enforce = analyze_pull_request(broken_api_contract_repo, base_ref="main", gate_config=cfg_enforce)
    assert res_enforce.gate_verdict == "FAIL"
    assert "Enforcement mode active" in res_enforce.gate_explanation


# ============================================================================
# TEST SUITE 2: Database Schema Diagnostics (DB002 & DB007)
# ============================================================================

def test_pr_database_schema_drift(database_mismatch_repo: Path):
    """Test database schema intelligence for model/migration drift and broken revision chain."""
    cfg = QualityGateConfig(mode="enforce", fail_on="DB002,DB007", only_new=True)
    res = analyze_pull_request(database_mismatch_repo, base_ref="main", gate_config=cfg)

    db_rules = {f["rule_id"] for f in res.database_findings}
    assert "DB002" in db_rules  # unmigrated column 'email'
    assert "DB007" in db_rules  # broken revision chain

    # In enforce mode configured for DB rules, quality gate should fail
    assert res.gate_verdict == "FAIL"
    assert len(res.gate_violations) >= 1

    # Verify Markdown report includes the dedicated Database section
    md = generate_pr_markdown_report(res)
    assert "### 🗄️ Database Schema Diagnostics" in md
    assert "DB002" in md
    assert "DB007" in md
    assert MARKER_TAG in md


# ============================================================================
# TEST SUITE 3: Frontend/Backend Integration Diagnostics
# ============================================================================

def test_pr_integration_diagnostics(integration_issue_repo: Path):
    """Test cross-layer prefix drift (INT001) and missing frontend import (FE001)."""
    cfg = QualityGateConfig(mode="report", fail_on="high")
    res = analyze_pull_request(integration_issue_repo, base_ref="main", gate_config=cfg)

    head_rules = {f["rule_id"] for f in res.head_findings}
    assert "FE001" in head_rules or "INT001" in head_rules

    md = generate_pr_markdown_report(res)
    assert MARKER_TAG in md
    assert "GhostFlow Quality Gate" in md


# ============================================================================
# TEST SUITE 4: Transition Verification (Resolved vs. Regression)
# ============================================================================

def test_pr_regression_and_resolved_transition(regression_transition_repo: Path):
    """Verify that resolved defects and newly introduced regressions are properly categorized."""
    cfg = QualityGateConfig(mode="report", fail_on="high", only_new=True)
    res = analyze_pull_request(regression_transition_repo, base_ref="main", gate_config=cfg)

    # API002 was in base and should now be resolved
    resolved_rules = {f["rule_id"] for f in res.resolved_findings}
    assert "API002" in resolved_rules, f"Expected API002 in resolved findings, got: {resolved_rules}"

    # API001 was introduced in this PR and should be new
    new_rules = {f["rule_id"] for f in res.new_findings}
    assert "API001" in new_rules, f"Expected API001 in new findings, got: {new_rules}"

    md = generate_pr_markdown_report(res)
    assert "### 🎉 Resolved Findings" in md
    assert "API002" in md
    assert "New Findings Introduced in this PR" in md
    assert "API001" in md


# ============================================================================
# TEST SUITE 5: Clean / Unaffected PR
# ============================================================================

def test_pr_clean_unaffected(unaffected_clean_repo: Path):
    """Test that non-contract PR changes pass all quality gate modes without complaints."""
    for mode in ["report", "warn", "enforce"]:
        cfg = QualityGateConfig(mode=mode, fail_on="high", only_new=True)
        res = analyze_pull_request(unaffected_clean_repo, base_ref="main", gate_config=cfg)
        assert res.gate_verdict == "PASS"
        assert len(res.new_findings) == 0

    md = generate_pr_markdown_report(res)
    assert "### 🟢 Zero New Findings Introduced" in md
    assert "Quality Gate: PASSED" in md


# ============================================================================
# TEST SUITE 6: Candidate Impact Never Blocks Quality Gate Alone
# ============================================================================

def test_candidate_impact_does_not_block_gate(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Verify that potential change impact alone never triggers gate failure in enforce mode."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "candidate_impact_repo"
    repo.mkdir(parents=True)
    _init_git_repo(repo)

    be = repo / "backend"
    be.mkdir(parents=True)
    (be / "models.py").write_text(
        "class Item:\n    def __init__(self, name: str):\n        self.name = name\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Base commit"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "branch", "-M", "main"], cwd=str(repo), capture_output=True, check=True)

    # PR modifies model, creating candidate change impact risk but zero confirmed contract errors
    (be / "models.py").write_text(
        "class Item:\n    def __init__(self, name: str, price: float = 0.0):\n        self.name = name\n        self.price = price\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "PR: add default price to model"], cwd=str(repo), capture_output=True, check=True)

    cfg = QualityGateConfig(mode="enforce", fail_on="high", only_new=True)
    res = analyze_pull_request(repo, base_ref="main", gate_config=cfg)

    # There are 0 confirmed defects
    assert len(res.new_findings) == 0
    # Gate MUST pass even in enforce mode
    assert res.gate_verdict == "PASS"


# ============================================================================
# TEST SUITE 7: GitHub REST API Comment Posting & Duplicate Prevention
# ============================================================================

def test_find_existing_comment_and_avoid_duplicates():
    """Verify detection of existing GhostFlow comment and updating in place via PATCH."""
    mock_comments = [
        {"id": 101, "body": "Standard user comment"},
        {"id": 202, "body": f"Previous analysis\n{MARKER_TAG}\nSome content"},
    ]

    with patch("urllib.request.urlopen") as mock_urlopen:
        # Mock GET comments response
        get_resp1 = MagicMock()
        get_resp1.status = 200
        get_resp1.read.return_value = json.dumps(mock_comments).encode("utf-8")

        get_resp2 = MagicMock()
        get_resp2.status = 200
        get_resp2.read.return_value = json.dumps(mock_comments).encode("utf-8")

        patch_resp = MagicMock()
        patch_resp.status = 200
        patch_resp.read.return_value = json.dumps({"id": 202}).encode("utf-8")

        mock_urlopen.return_value.__enter__.side_effect = [get_resp1, get_resp2, patch_resp]

        existing_id = find_existing_ghostflow_comment(
            repo="owner/repo",
            pr_number=42,
            token="ghp_test_secret_token_12345",
        )
        assert existing_id == 202

        success, msg, comment_id = post_or_update_pr_comment(
            repo="owner/repo",
            pr_number=42,
            token="ghp_test_secret_token_12345",
            markdown_body="Updated markdown content",
        )
        assert success is True
        assert comment_id == 202
        assert "updated existing comment #202" in msg


def test_post_new_comment_when_none_exists():
    """Verify POST is called when no previous GhostFlow comment exists."""
    mock_comments = [
        {"id": 101, "body": "Unrelated comment"},
    ]

    with patch("urllib.request.urlopen") as mock_urlopen:
        # First call: GET comments
        get_resp = MagicMock()
        get_resp.status = 200
        get_resp.read.return_value = json.dumps(mock_comments).encode("utf-8")

        # Second call: POST comment
        post_resp = MagicMock()
        post_resp.status = 201
        post_resp.read.return_value = json.dumps({"id": 303}).encode("utf-8")

        mock_urlopen.return_value.__enter__.side_effect = [get_resp, post_resp]

        success, msg, comment_id = post_or_update_pr_comment(
            repo="owner/repo",
            pr_number=42,
            token="ghp_test_secret_token_12345",
            markdown_body="Fresh report",
        )
        assert success is True
        assert comment_id == 303
        assert "created new comment" in msg


# ============================================================================
# TEST SUITE 8: Token Hygiene & Masking
# ============================================================================

def test_token_masking():
    """Verify that tokens are masked safely and never exposed in logs."""
    assert mask_token(None) == "[NONE]"
    assert mask_token("") == "[NONE]"
    assert mask_token("short") == "***"
    masked = mask_token("ghp_secret_access_token_abcdef123456")
    assert masked == "ghp_...3456"
    assert "secret_access_token" not in masked


# ============================================================================
# TEST SUITE 9: CLI Execution via ghostflow pr and ghostflow-pr
# ============================================================================

def test_pr_cli_main_execution(unaffected_clean_repo: Path, tmp_path: Path):
    """Test CLI execution produces markdown and json outputs and returns exit code 0 on clean PR."""
    out_md = tmp_path / "pr_report.md"
    out_json = tmp_path / "pr_report.json"

    exit_code = pr_cli_main([
        str(unaffected_clean_repo),
        "--base", "main",
        "--mode", "report",
        "--output-file", str(out_md),
        "--json-output", str(out_json),
        "--no-post-comment",
    ])

    assert exit_code == 0
    assert out_md.is_file()
    assert out_json.is_file()
    assert MARKER_TAG in out_md.read_text(encoding="utf-8")

    json_data = json.loads(out_json.read_text(encoding="utf-8"))
    assert json_data["gate_verdict"] == "PASS"


def test_root_cli_dispatches_to_pr(unaffected_clean_repo: Path):
    """Test that 'ghostflow pr' dispatches smoothly to PR CLI main."""
    exit_code = root_cli_main([
        "pr",
        str(unaffected_clean_repo),
        "--base", "main",
        "--mode", "report",
        "--no-post-comment",
    ])
    assert exit_code == 0


def test_pr_cli_enforce_returns_exit_code_1_on_defect(broken_api_contract_repo: Path):
    """Test that enforce mode returns exit code 1 when confirmed defect is introduced."""
    exit_code = pr_cli_main([
        str(broken_api_contract_repo),
        "--base", "main",
        "--mode", "enforce",
        "--fail-on", "high",
        "--no-post-comment",
    ])
    assert exit_code == 1


# ============================================================================
# TEST SUITE 10: Security & Injection Resistance (SEC-002)
# ============================================================================

def test_pr_intelligence_prevents_shell_injection(unaffected_clean_repo: Path, tmp_path: Path):
    """Test that shell metacharacters in ref names cannot trigger command injection."""
    marker_file = tmp_path / "pwned.txt"
    malicious_ref = f"main; touch {marker_file}; $(touch {marker_file})"

    result = analyze_pull_request(
        project_path=str(unaffected_clean_repo),
        base_ref=malicious_ref,
        head_ref="HEAD",
    )
    assert not marker_file.exists(), "Shell injection occurred: marker file was created!"


def test_pr_cli_prevents_shell_injection(unaffected_clean_repo: Path, tmp_path: Path):
    """Test that PR CLI handles shell metacharacters in arguments without command injection."""
    marker_file = tmp_path / "pwned_cli.txt"
    malicious_ref = f"main; touch {marker_file}; $(touch {marker_file})"

    pr_cli_main([
        str(unaffected_clean_repo),
        "--base", malicious_ref,
        "--mode", "report",
        "--no-post-comment",
    ])
    assert not marker_file.exists(), "Shell injection occurred via PR CLI!"
