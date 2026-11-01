"""Tests for Build & Dependency diagnostics (BLD001, BLD002, BLD003).

All tests use disposable tmp_path fixtures.
No original fixtures or existing test assertions are modified.
"""

from __future__ import annotations

import json
from pathlib import Path
import pytest

from ghostflow.build_diagnostics import analyze_build_diagnostics
from ghostflow.analyzer import scan_project


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


class TestBLD001MissingPackageDependency:
    def test_detects_undeclared_package_import(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(tmp_path / "package.json", json.dumps({"dependencies": {"react": "^18.0.0"}}))
        _write(fe / "App.tsx", "import axios from 'axios';\nexport function App() { return null; }\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld001 = [f for f in findings if f.rule_id == "BLD001"]
        assert len(bld001) == 1
        assert "axios" in bld001[0].message
        assert bld001[0].category == "Build & Dependencies"
        assert bld001[0].severity == "high"

    def test_declared_dependency_no_finding(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(tmp_path / "package.json", json.dumps({"dependencies": {"react": "^18.0.0", "axios": "^1.0.0"}}))
        _write(fe / "App.tsx", "import axios from 'axios';\nexport function App() { return null; }\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld001 = [f for f in findings if f.rule_id == "BLD001"]
        assert len(bld001) == 0

    def test_node_builtins_not_flagged(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(tmp_path / "package.json", json.dumps({"dependencies": {}}))
        _write(fe / "util.ts", "import path from 'path';\nimport fs from 'fs';\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld001 = [f for f in findings if f.rule_id == "BLD001"]
        assert len(bld001) == 0


class TestBLD002MissingPythonDependency:
    def test_detects_undeclared_python_import(self, tmp_path: Path) -> None:
        be = tmp_path / "backend"
        _write(tmp_path / "requirements.txt", "fastapi==0.100.0\nuvicorn==0.23.0\n")
        _write(be / "client.py", "import httpx\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld002 = [f for f in findings if f.rule_id == "BLD002"]
        assert len(bld002) == 1
        assert "httpx" in bld002[0].message
        assert bld002[0].category == "Build & Dependencies"
        assert bld002[0].severity == "medium"

    def test_declared_python_dependency_no_finding(self, tmp_path: Path) -> None:
        be = tmp_path / "backend"
        _write(tmp_path / "requirements.txt", "fastapi==0.100.0\nhttpx>=0.24.0\n")
        _write(be / "client.py", "import httpx\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld002 = [f for f in findings if f.rule_id == "BLD002"]
        assert len(bld002) == 0

    def test_stdlib_not_flagged(self, tmp_path: Path) -> None:
        be = tmp_path / "backend"
        _write(tmp_path / "requirements.txt", "fastapi==0.100.0\n")
        _write(be / "helper.py", "import os\nimport sys\nimport json\nfrom datetime import datetime\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld002 = [f for f in findings if f.rule_id == "BLD002"]
        assert len(bld002) == 0


class TestBLD003CircularDependency:
    def test_detects_circular_dependency_ts(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(fe / "serviceA.ts", "import { b } from './serviceB';\nexport const a = 1;\n")
        _write(fe / "serviceB.ts", "import { a } from './serviceA';\nexport const b = 2;\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld003 = [f for f in findings if f.rule_id == "BLD003"]
        assert len(bld003) == 1
        assert "Circular dependency" in bld003[0].title
        assert bld003[0].category == "Build & Dependencies"

    def test_linear_dependency_no_finding(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(fe / "serviceA.ts", "import { b } from './serviceB';\nexport const a = 1;\n")
        _write(fe / "serviceB.ts", "export const b = 2;\n")

        findings = analyze_build_diagnostics(tmp_path)
        bld003 = [f for f in findings if f.rule_id == "BLD003"]
        assert len(bld003) == 0


class TestBLDPipelineIntegration:
    def test_scan_project_integrates_bld(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        _write(tmp_path / "package.json", json.dumps({"dependencies": {}}))
        _write(fe / "App.tsx", "import axios from 'axios';\nexport function App() { return null; }\n")

        result = scan_project(str(tmp_path))
        findings = result["findings"]
        bld_findings = [f for f in findings if f["rule_id"] == "BLD001"]
        assert len(bld_findings) == 1
        assert bld_findings[0]["category"] == "Build & Dependencies"
