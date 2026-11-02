"""Tests for GhostFlow Git-Aware Change Impact Analysis.

Validates detection of changed files, affected routes/calls, potential contract
risks, suggested test runs, and graceful non-git fallback.
"""

from __future__ import annotations

import subprocess
import textwrap
from pathlib import Path
import pytest

from ghostflow.change_impact import analyze_change_impact
from ghostflow.models import ApiCall, ApiRoute, SchemaModel


def test_change_impact_non_git_directory(tmp_path: Path):
    """Graceful fallback when directory is not inside a git repository."""
    dummy_file = tmp_path / "app.py"
    dummy_file.write_text("print('hello')", encoding="utf-8")

    report = analyze_change_impact(tmp_path)

    # Should not throw exception, should report not a git repo or git not available
    assert report.is_git_repo is False or report.git_available is False
    assert report.risk_level == "low"
    assert "not inside a Git repository" in report.risk_summary or "not installed" in report.risk_summary


def test_change_impact_git_repo(tmp_path: Path):
    """Detect uncommitted changes in git repository and map affected routes and calls."""
    # Initialize a temporary git repo
    subprocess.run(["git", "init"], cwd=str(tmp_path), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.name", "TestUser"], cwd=str(tmp_path), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=str(tmp_path), capture_output=True, check=True)

    # Create initial files
    api_py = tmp_path / "routes.py"
    api_py.write_text(
        textwrap.dedent("""
        from fastapi import FastAPI
        app = FastAPI()
        @app.get("/users")
        def get_users():
            return []
        """),
        encoding="utf-8",
    )

    client_ts = tmp_path / "client.ts"
    client_ts.write_text(
        textwrap.dedent("""
        export async function fetchUsers() {
            return fetch("/users");
        }
        """),
        encoding="utf-8",
    )

    test_routes_py = tmp_path / "test_routes.py"
    test_routes_py.write_text("def test_get_users(): pass", encoding="utf-8")

    # Initial commit
    subprocess.run(["git", "add", "."], cwd=str(tmp_path), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "initial commit"], cwd=str(tmp_path), capture_output=True, check=True)

    # Now modify routes.py
    api_py.write_text(
        textwrap.dedent("""
        from fastapi import FastAPI
        app = FastAPI()
        @app.get("/users")
        def get_users():
            return [{"id": 1, "name": "Alice"}]
        """),
        encoding="utf-8",
    )

    # Prepare mock extracted routes & calls
    routes = [
        ApiRoute(
            method="GET",
            path="/users",
            file="routes.py",
            line=4,
            source="@app.get('/users')",
        )
    ]
    calls = [
        ApiCall(
            method="GET",
            path="/users",
            file="client.ts",
            line=3,
            source="fetch('/users')",
        )
    ]

    report = analyze_change_impact(tmp_path, calls=calls, routes=routes)

    assert report.git_available is True
    assert report.is_git_repo is True
    assert any(f.path == "routes.py" and f.status == "modified" for f in report.changed_files)

    # Check direct route impact
    assert len(report.affected_routes) == 1
    assert report.affected_routes[0].path == "/users"

    # Check downstream caller impact
    assert len(report.affected_calls) == 1
    assert report.affected_calls[0].change_type == "downstream"
    assert report.affected_calls[0].path == "/users"

    # Check contract risks
    assert len(report.broken_contract_risks) >= 1
    assert "Candidate impact propagation" in report.broken_contract_risks[0].uncertainty_note

    # Check suggested tests
    assert any("test_routes.py" in t for t in report.suggested_tests)


def test_change_impact_distinguishes_possible_impact():
    """Verify that uncertainty note explicitly states candidate risks are not confirmed defects."""
    from ghostflow.change_impact import ChangeImpactReport

    report = ChangeImpactReport(git_available=True, is_git_repo=True)
    assert "Candidate risks are not confirmed defects" in report.uncertainty_note
