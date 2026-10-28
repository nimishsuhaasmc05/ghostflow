from __future__ import annotations

import json
from pathlib import Path
import pytest
from ghostflow.cli import main, format_text_report

REPO_ROOT = Path(__file__).resolve().parent.parent
DEMO_PROJECT = REPO_ROOT / "fixtures" / "demo-project"
UNFAMILIAR_PROJECT = REPO_ROOT / "fixtures" / "unfamiliar-project-test"


def test_cli_text_mode_with_findings(capsys):
    ret = main([str(DEMO_PROJECT)])
    assert ret == 0
    captured = capsys.readouterr()
    assert "GhostFlow API Contract Analysis Report" in captured.out
    assert "Source Findings: 4" in captured.out
    assert "[API003]" in captured.out
    assert "[API001]" in captured.out
    assert "[API005]" in captured.out


def test_cli_fail_on_findings_exit_code(capsys):
    ret = main([str(DEMO_PROJECT), "--fail-on-findings"])
    assert ret == 1
    captured = capsys.readouterr()
    assert "Source Findings: 4" in captured.out


def test_cli_json_mode(capsys):
    ret = main([str(DEMO_PROJECT), "--format", "json"])
    assert ret == 0
    captured = capsys.readouterr()
    data = json.loads(captured.out)
    assert data["frontend_calls"] == 4
    assert data["backend_routes"] == 3
    assert len(data["findings"]) == 4
    assert "graph" in data


def test_cli_invalid_directory(capsys):
    ret = main(["/non/existent/path/for/ghostflow"])
    assert ret == 2
    captured = capsys.readouterr()
    assert "does not exist or is not a directory" in captured.err


def test_cli_with_openapi_spec(capsys):
    project_dir = REPO_ROOT / "fixtures" / "cloud-platform-portal"
    openapi_spec = project_dir / "openapi.json"
    ret = main([str(project_dir), "--openapi", str(openapi_spec)])
    assert ret == 0
    captured = capsys.readouterr()
    assert "Cloud Platform Portal API" in captured.out or "OpenAPI Spec:" in captured.out


def test_format_text_report_clean_contract():
    clean_report = {
        "project_path": "/workspace/clean-project",
        "scan_mode": "static_only",
        "frontend_calls": 5,
        "backend_routes": 5,
        "findings": [],
        "openapi_disagreements": [],
    }
    rendered = format_text_report(clean_report)
    assert "[CLEAN] Zero contract mismatches or OpenAPI drift detected!" in rendered


def test_cli_clean_project_fail_on_findings(tmp_path, capsys):
    be = tmp_path / "backend"
    fe = tmp_path / "frontend"
    be.mkdir()
    fe.mkdir()
    (be / "main.py").write_text("from fastapi import FastAPI\napp = FastAPI()\n@app.get('/api/health')\ndef health(): return {'status': 'ok'}\n")
    (fe / "api.ts").write_text("export const getHealth = () => fetch('/api/health');\n")

    ret = main([str(tmp_path), "--fail-on-findings"])
    assert ret == 0
    captured = capsys.readouterr()
    assert "[CLEAN] Zero contract mismatches or OpenAPI drift detected!" in captured.out


def test_cli_invalid_openapi_path(capsys):
    ret = main([str(DEMO_PROJECT), "--openapi", "non_existent_openapi_spec.json"])
    assert ret == 2
    captured = capsys.readouterr()
    assert "Scan failed:" in captured.err
    assert "does not exist" in captured.err or "outside" in captured.err

