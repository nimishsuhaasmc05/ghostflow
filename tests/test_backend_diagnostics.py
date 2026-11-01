"""Tests for BE001 backend static diagnostics (unresolved Python imports).

All tests use disposable tmp_path fixtures.
No original fixtures or existing test assertions are modified.
"""

from __future__ import annotations

from pathlib import Path
import pytest

from ghostflow.backend_diagnostics import (
    _iter_python_files,
    _get_search_roots,
    _resolve_relative_import,
    _resolve_absolute_import,
    analyze_backend_diagnostics,
)
from ghostflow.analyzer import scan_project
from ghostflow.models import Finding
from ghostflow.repair import SAFE_AUTOFIX_RULES, explain_finding, propose_patch, apply_patch


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def _make_backend_project(tmp_path: Path) -> Path:
    """Create a standard project layout with app and services."""
    be = tmp_path / "backend" / "app"
    _write(be / "__init__.py", "APP_VERSION = '1.0.0'\n")
    _write(be / "services" / "__init__.py", "# services package\n")
    _write(be / "services" / "payment.py", "def process_payment(amount: float) -> bool:\n    return True\n")
    _write(be / "models" / "__init__.py", "class User:\n    pass\n")
    _write(be / "utils.py", "def format_response(data: dict) -> dict:\n    return data\n")
    return tmp_path


# ---------------------------------------------------------------------------
# Valid Imports (Zero Findings)
# ---------------------------------------------------------------------------

class TestBE001ValidImports:
    def test_valid_relative_import_same_dir(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "main.py",
            "from .utils import format_response\n\nres = format_response({})\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_relative_import_parent_dir(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "routers" / "invoices.py",
            "from ..services.payment import process_payment\nfrom ..models import User\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_relative_dot_import(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "helper.py", "def help_me(): pass\n")
        _write(be / "consumer.py", "from . import helper\n")
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_absolute_package_import(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "api.py",
            "import app.services.payment\nfrom app.services.payment import process_payment\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_directory_init_resolution(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "main.py",
            "from app.models import User\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_init_exported_symbol(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "main.py",
            "from app import APP_VERSION\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_valid_namespace_package_pep420(self, tmp_path: Path) -> None:
        root = tmp_path
        # Namespace package without __init__.py
        ns = root / "src" / "namespace_pkg"
        _write(ns / "core.py", "def run(): pass\n")
        _write(root / "src" / "main.py", "from namespace_pkg.core import run\n")

        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0


# ---------------------------------------------------------------------------
# Unresolved Imports (Detection & Attributes)
# ---------------------------------------------------------------------------

class TestBE001UnresolvedImports:
    def test_missing_relative_import_same_dir(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "broken.py",
            "from .nonexistent import something\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        f = be001[0]
        assert f.rule_id == "BE001"
        assert f.severity == "high"
        assert f.confidence == 0.85
        assert f.category == "Backend Diagnostics"
        assert ".nonexistent" in f.title
        assert f.details["issue_type"] == "missing_module"
        assert f.evidence[0].role == "backend"
        assert f.evidence[0].line == 1
        assert "from .nonexistent import something" in f.evidence[0].source

    def test_missing_relative_import_parent_dir(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "routers" / "orders.py",
            "from ..missing_services.payment import process_payment\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        assert be001[0].details["issue_type"] == "missing_module"

    def test_missing_relative_dot_import(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "test_consumer.py",
            "from . import missing_module_name\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        assert "missing_module_name" in be001[0].title

    def test_missing_local_package_submodule(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "entry.py",
            "from app.services.nonexistent import do_work\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        assert "app.services.nonexistent" in be001[0].title

    def test_missing_absolute_import_in_local_package(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "entry.py",
            "import app.services.nonexistent\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        assert "app.services.nonexistent" in be001[0].title


# ---------------------------------------------------------------------------
# Suppression of Stdlib, Third-Party, and Non-Code
# ---------------------------------------------------------------------------

class TestBE001Suppression:
    def test_stdlib_imports_not_flagged(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "stdlib_test.py",
            "from __future__ import annotations\n"
            "import os\n"
            "import sys\n"
            "import json\n"
            "import re\n"
            "from pathlib import Path\n"
            "from typing import Any, Optional\n"
            "from datetime import datetime\n"
            "import hashlib\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_third_party_imports_not_flagged(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "third_party.py",
            "import fastapi\n"
            "from fastapi import FastAPI, APIRouter, Depends\n"
            "import pydantic\n"
            "from pydantic import BaseModel, Field\n"
            "import pytest\n"
            "import requests\n"
            "import uvicorn\n"
            "import sqlalchemy\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_comments_and_docstrings_not_flagged(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "comments.py",
            '# from .fake import ghost_module\n'
            '"""\nimport app.services.ghost\nfrom .nonexistent import foo\n"""\n'
            'valid_str = "from .bogus import bar"\n',
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_syntax_errors_in_importer_handled_gracefully(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "corrupt.py",
            "def broken_syntax(:\n    return ;;;;\n",
        )
        # Should skip corrupt file without crashing or failing
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0

    def test_excluded_directories_skipped(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        # Create .venv and node_modules directories with broken imports
        venv_dir = root / ".venv" / "lib"
        _write(venv_dir / "broken.py", "from .totally_missing import bad\n")
        nm_dir = root / "node_modules" / "some_pkg"
        _write(nm_dir / "broken.py", "from .totally_missing import bad\n")

        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 0


# ---------------------------------------------------------------------------
# Path Traversal and Security Boundaries
# ---------------------------------------------------------------------------

class TestBE001PathTraversal:
    def test_relative_import_escaping_root_flagged(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(
            be / "escape.py",
            "from ........outside.secret import credentials\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        assert len(be001) == 1
        f = be001[0]
        assert f.details["issue_type"] == "path_traversal"
        assert f.severity == "high"
        assert f.confidence == 0.95
        assert "traverses outside project" in f.title


# ---------------------------------------------------------------------------
# Findings Quality (Determinism and Deduplication)
# ---------------------------------------------------------------------------

class TestBE001FindingsQuality:
    def test_deterministic_finding_ids(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "test_det.py", "from .missing_one import foo\n")

        scan1 = analyze_backend_diagnostics(root)
        scan2 = analyze_backend_diagnostics(root)
        assert len(scan1) == 1
        assert len(scan2) == 1
        assert scan1[0].id == scan2[0].id

    def test_duplicate_import_suppression(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        # Same import twice on different lines or same line
        _write(
            be / "dup.py",
            "from .missing import a\nfrom .missing import b\n",
        )
        findings = analyze_backend_diagnostics(root)
        be001 = [f for f in findings if f.rule_id == "BE001"]
        # Both refer to .missing from the same importer; ids distinguish by line or spec
        # Verify ids are unique
        ids = [f.id for f in be001]
        assert len(ids) == len(set(ids))


# ---------------------------------------------------------------------------
# Safe Repair Boundary Enforcement
# ---------------------------------------------------------------------------

class TestBE001RepairSafeguards:
    def test_safe_autofix_rules_unmodified(self) -> None:
        assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
        assert "BE001" not in SAFE_AUTOFIX_RULES

    def test_explain_finding_returns_can_autofix_false(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "test_explain.py", "from .unresolved import helper\n")
        findings = analyze_backend_diagnostics(root)
        assert len(findings) == 1

        explanation = explain_finding(findings[0], root)
        assert explanation.can_autofix is False
        assert explanation.rule_id == "BE001"

    def test_propose_patch_rejects_be001(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "test_propose.py", "from .unresolved import helper\n")
        findings = analyze_backend_diagnostics(root)
        assert len(findings) == 1

        proposal = propose_patch(findings[0], root)
        assert proposal.can_autofix is False
        assert proposal.validation_status in ("ambiguous", "unsupported")

    def test_apply_patch_rejects_be001(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "test_apply.py", "from .unresolved import helper\n")
        findings = analyze_backend_diagnostics(root)
        assert len(findings) == 1

        proposal = propose_patch(findings[0], root)
        result = apply_patch(proposal, root, findings, [root])
        assert result.status == "failed"
        assert "Cannot apply proposal" in result.message or "only supported" in result.message


# ---------------------------------------------------------------------------
# Pipeline Integration (scan_project)
# ---------------------------------------------------------------------------

class TestBE001PipelineIntegration:
    def test_scan_project_integrates_be001(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "broken.py", "from .nonexistent_mod import func\n")

        # Also add dummy frontend so scan_project runs fully
        fe = root / "frontend" / "src"
        _write(fe / "App.tsx", "export function App() { return null; }\n")

        result = scan_project(root)
        findings = result["findings"]
        be001 = [f for f in findings if f["rule_id"] == "BE001"]
        assert len(be001) == 1
        f = be001[0]
        assert f["rule_id"] == "BE001"
        assert f["category"] == "Backend Diagnostics"
        # Evidence path should be relative to project root
        assert not Path(f["evidence"][0]["file"]).is_absolute()
        assert "backend/app/broken.py" in f["evidence"][0]["file"].replace("\\", "/")


# ---------------------------------------------------------------------------
# BE002 — Missing Symbol in Local Python Module
# ---------------------------------------------------------------------------


class TestBE002MissingSymbol:
    def test_detects_missing_function_in_local_module(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "service.py", "def existing_worker():\n    pass\n")
        _write(be / "main.py", "from .service import existing_worker, missing_worker\n")

        findings = analyze_backend_diagnostics(root)
        be002 = [f for f in findings if f.rule_id == "BE002"]
        assert len(be002) == 1
        assert "missing_worker" in be002[0].message
        assert be002[0].severity == "high"
        assert be002[0].category == "Backend Diagnostics"

    def test_valid_symbol_import_no_finding(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "service.py", "def my_func():\n    pass\nMY_VAR = 123\n")
        _write(be / "main.py", "from .service import my_func, MY_VAR\n")

        findings = analyze_backend_diagnostics(root)
        be002 = [f for f in findings if f.rule_id == "BE002"]
        assert len(be002) == 0

    def test_dynamic_getattr_suppresses_be002(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "service.py", "def __getattr__(name):\n    return None\n")
        _write(be / "main.py", "from .service import dynamic_symbol\n")

        findings = analyze_backend_diagnostics(root)
        be002 = [f for f in findings if f.rule_id == "BE002"]
        assert len(be002) == 0


# ---------------------------------------------------------------------------
# BE003 — Unbound Route Path Parameter
# ---------------------------------------------------------------------------


class TestBE003UnboundRouteParam:
    def test_detects_missing_path_param_in_handler(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "main.py", """from fastapi import FastAPI
app = FastAPI()

@app.get("/items/{item_id}")
def read_item():
    return {"status": "ok"}
""")

        findings = analyze_backend_diagnostics(root)
        be003 = [f for f in findings if f.rule_id == "BE003"]
        assert len(be003) == 1
        assert "item_id" in be003[0].message
        assert be003[0].severity == "high"
        assert be003[0].category == "Backend Diagnostics"

    def test_valid_path_param_in_handler_no_finding(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "main.py", """from fastapi import FastAPI
app = FastAPI()

@app.get("/items/{item_id}")
def read_item(item_id: int):
    return {"id": item_id}
""")

        findings = analyze_backend_diagnostics(root)
        be003 = [f for f in findings if f.rule_id == "BE003"]
        assert len(be003) == 0

    def test_kwargs_suppresses_be003(self, tmp_path: Path) -> None:
        root = _make_backend_project(tmp_path)
        be = root / "backend" / "app"
        _write(be / "main.py", """from fastapi import FastAPI
app = FastAPI()

@app.get("/items/{item_id}")
def read_item(**kwargs):
    return kwargs
""")

        findings = analyze_backend_diagnostics(root)
        be003 = [f for f in findings if f.rule_id == "BE003"]
        assert len(be003) == 0
