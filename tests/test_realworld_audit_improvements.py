"""Regression tests for GhostFlow Real-World Validation Improvement Audit.

Verifies:
1. BLD002: Top-level unguarded imports (positive), try/except guarded optional imports (negative),
   and function-scoped deferred imports (ambiguous with lower confidence/uncertainty).
2. Express Router Mounting: Router mount prefix resolution (negative), mismatched mount (positive),
   and dynamic mount expressions (ambiguous).
3. CFG002: Hardcoded localhost URLs (positive), env var fallbacks & comments (negative),
   and object config property fallbacks (ambiguous).
4. Monorepo & Nested Layouts: Multi-tier nested resolution and exclusion of compiled bundles.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

from backend.scanner.ghostflow.analyzer import scan_project
from backend.scanner.ghostflow.backend import _extract_express_routes, extract_backend_routes
from backend.scanner.ghostflow.build_diagnostics import (
    _bld002_missing_python_deps,
    _bld001_missing_package_deps,
    PythonImportCollector,
)
from backend.scanner.ghostflow.config_analyzer import _cfg002_findings
from backend.scanner.ghostflow.frontend import extract_frontend_calls


class TestPythonOptionalAndConditionalImportsBLD002:
    """Tests for Python dependency manifest validation and optional import guards."""

    def test_positive_top_level_unguarded_import_detected(self, tmp_path: Path):
        """Positive test: Top-level unguarded import not in requirements is detected as BLD002."""
        backend_dir = tmp_path / "backend"
        backend_dir.mkdir()
        req_file = backend_dir / "requirements.txt"
        req_file.write_text("fastapi==0.100.0\nuvicorn==0.23.0\n", encoding="utf-8")

        py_file = backend_dir / "service.py"
        py_file.write_text(
            "import fastapi\n"
            "import httpx\n"  # Missing dependency!
            "app = fastapi.FastAPI()\n",
            encoding="utf-8",
        )

        findings = _bld002_missing_python_deps(tmp_path)
        assert len(findings) == 1
        f = findings[0]
        assert f.rule_id == "BLD002"
        assert f.details["package"] == "httpx"
        assert f.details["is_top_level"] is True
        assert f.confidence == 0.95
        assert "uncertainty" not in f.details

    def test_negative_try_except_guarded_optional_import_not_detected(self, tmp_path: Path):
        """Negative test: Optional import inside try...except ImportError is NOT flagged as BLD002."""
        backend_dir = tmp_path / "backend"
        backend_dir.mkdir()
        req_file = backend_dir / "requirements.txt"
        req_file.write_text("fastapi==0.100.0\n", encoding="utf-8")

        py_file = backend_dir / "adapters.py"
        py_file.write_text(
            "import fastapi\n"
            "try:\n"
            "    import ujson as json\n"
            "except ImportError:\n"
            "    import json\n"
            "\n"
            "try:\n"
            "    from gevent import monkey\n"
            "except (ImportError, ModuleNotFoundError):\n"
            "    monkey = None\n",
            encoding="utf-8",
        )

        findings = _bld002_missing_python_deps(tmp_path)
        # Both ujson and gevent are guarded by ImportError handlers; neither should be flagged!
        assert len(findings) == 0

    def test_negative_type_checking_guarded_import_not_detected(self, tmp_path: Path):
        """Negative test: Imports guarded by `if TYPE_CHECKING:` are not flagged as BLD002."""
        backend_dir = tmp_path / "backend"
        backend_dir.mkdir()
        req_file = backend_dir / "requirements.txt"
        req_file.write_text("pydantic==2.0.0\n", encoding="utf-8")

        py_file = backend_dir / "models.py"
        py_file.write_text(
            "from typing import TYPE_CHECKING\n"
            "if TYPE_CHECKING:\n"
            "    import asyncpg\n",
            encoding="utf-8",
        )

        findings = _bld002_missing_python_deps(tmp_path)
        assert len(findings) == 0

    def test_ambiguous_deferred_import_in_function_reports_uncertainty(self, tmp_path: Path):
        """Ambiguous test: Deferred import inside a function without guard is reported with lower confidence and uncertainty."""
        backend_dir = tmp_path / "backend"
        backend_dir.mkdir()
        req_file = backend_dir / "requirements.txt"
        req_file.write_text("fastapi==0.100.0\n", encoding="utf-8")

        py_file = backend_dir / "worker.py"
        py_file.write_text(
            "import fastapi\n"
            "def run_custom_job():\n"
            "    import celery\n"  # Function-scoped deferred import without try/except
            "    celery.execute()\n",
            encoding="utf-8",
        )

        findings = _bld002_missing_python_deps(tmp_path)
        assert len(findings) == 1
        f = findings[0]
        assert f.rule_id == "BLD002"
        assert f.details["package"] == "celery"
        assert f.details["is_top_level"] is False
        assert f.confidence == 0.60
        assert f.severity == "low"
        assert "uncertainty" in f.details
        assert "Deferred import inside function scope" in f.details["uncertainty"]


class TestExpressRouterMountingAndPrefixResolution:
    """Tests for Express router prefix propagation and mounting."""

    def test_negative_express_router_mount_prefix_resolves_cleanly(self, tmp_path: Path):
        """Negative test: app.use('/api', indexRouter) correctly resolves router.get('/message') to /api/message with 0 findings."""
        # Create server structure
        server_dir = tmp_path / "server"
        routes_dir = server_dir / "routes"
        routes_dir.mkdir(parents=True)

        index_js = routes_dir / "index.js"
        index_js.write_text(
            "var express = require('express');\n"
            "var router = express.Router();\n"
            "router.get('/message', function(req, res) { res.json('hello'); });\n"
            "module.exports = router;\n",
            encoding="utf-8",
        )

        app_js = server_dir / "app.js"
        app_js.write_text(
            "var express = require('express');\n"
            "var indexRouter = require('./routes/index');\n"
            "var app = express();\n"
            "app.use('/api', indexRouter);\n"
            "module.exports = app;\n",
            encoding="utf-8",
        )

        # Create client calling /api/message
        src_dir = tmp_path / "src"
        src_dir.mkdir()
        app_client = src_dir / "App.js"
        app_client.write_text(
            "import React, { useEffect } from 'react';\n"
            "export function App() {\n"
            "  useEffect(() => {\n"
            "    fetch('/api/message');\n"
            "  }, []);\n"
            "  return <div>App</div>;\n"
            "}\n",
            encoding="utf-8",
        )

        # Check extracted routes directly
        routes = _extract_express_routes(server_dir)
        matching_routes = [r for r in routes if r.path == "/api/message" and r.method == "GET"]
        assert len(matching_routes) == 1
        assert "router.get('/message'" in matching_routes[0].source

        # Scan project end-to-end: should have zero route mismatch findings (API001/API002/INT001)
        report = scan_project(str(tmp_path))
        route_findings = [f for f in report["findings"] if f["rule_id"] in ("API001", "API002", "INT001")]
        assert len(route_findings) == 0

    def test_positive_express_router_mount_mismatch_detected(self, tmp_path: Path):
        """Positive test: Frontend calls /api/v1/message, but router is mounted at /api/v2 -> prefix drift or mismatch detected."""
        server_dir = tmp_path / "server"
        routes_dir = server_dir / "routes"
        routes_dir.mkdir(parents=True)

        index_js = routes_dir / "index.js"
        index_js.write_text(
            "var express = require('express');\n"
            "var router = express.Router();\n"
            "router.get('/message', function(req, res) { res.json('hello'); });\n"
            "module.exports = router;\n",
            encoding="utf-8",
        )

        app_js = server_dir / "app.js"
        app_js.write_text(
            "var express = require('express');\n"
            "var indexRouter = require('./routes/index');\n"
            "var app = express();\n"
            "app.use('/api/v2', indexRouter);\n"  # Mounted at /api/v2!
            "module.exports = app;\n",
            encoding="utf-8",
        )

        src_dir = tmp_path / "src"
        src_dir.mkdir()
        app_client = src_dir / "App.js"
        app_client.write_text(
            "import React from 'react';\n"
            "export function App() {\n"
            "  fetch('/api/v1/message');\n"  # Calls /api/v1/message!
            "  return <div>App</div>;\n"
            "}\n",
            encoding="utf-8",
        )

        report = scan_project(str(tmp_path))
        findings = report["findings"]
        # Must report a mismatch (API001 or INT001)
        mismatch_findings = [f for f in findings if f["rule_id"] in ("API001", "INT001")]
        assert len(mismatch_findings) >= 1

    def test_ambiguous_express_router_dynamic_mount_fails_safe(self, tmp_path: Path):
        """Ambiguous test: Router mounted with dynamic expression preserves declared path without crashing."""
        server_dir = tmp_path / "server"
        server_dir.mkdir()
        app_js = server_dir / "server.js"
        app_js.write_text(
            "const express = require('express');\n"
            "const app = express();\n"
            "const router = express.Router();\n"
            "router.get('/status', (req, res) => res.send('ok'));\n"
            "const prefix = process.env.MOUNT || '/dynamic';\n"
            "app.use(prefix, router);\n",
            encoding="utf-8",
        )

        routes = _extract_express_routes(server_dir)
        # Should cleanly extract the route as '/status' rather than failing
        assert any(r.path == "/status" for r in routes)


class TestEnvironmentBasedFrontendUrlsAndCFG002:
    """Tests for CFG002 localhost URL detection and environment variable fallbacks."""

    def test_positive_hardcoded_localhost_url_detected(self, tmp_path: Path):
        """Positive test: Direct hardcoded localhost URL in frontend is detected with standard confidence."""
        fe_dir = tmp_path / "frontend" / "src"
        fe_dir.mkdir(parents=True)
        api_file = fe_dir / "api.js"
        api_file.write_text(
            "const API_BASE = 'http://localhost:8000';\n"
            "export function getData() { return fetch(API_BASE + '/items'); }\n",
            encoding="utf-8",
        )

        findings = _cfg002_findings(tmp_path)
        assert len(findings) == 1
        assert findings[0].rule_id == "CFG002"
        assert findings[0].confidence == 0.75
        assert "uncertainty" not in findings[0].details

    def test_negative_env_var_fallback_and_comments_not_detected(self, tmp_path: Path):
        """Negative test: Environment variable fallbacks and comments with localhost are NOT flagged."""
        fe_dir = tmp_path / "frontend" / "src"
        fe_dir.mkdir(parents=True)
        api_file = fe_dir / "api.ts"
        api_file.write_text(
            "// Example development URL: http://localhost:8000\n"
            "/*\n"
            " * Backend server defaults to http://127.0.0.1:8000\n"
            " */\n"
            "const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';\n"
            "const VITE_API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';\n"
            "export const fetcher = () => fetch(API_URL);\n",
            encoding="utf-8",
        )

        findings = _cfg002_findings(tmp_path)
        assert len(findings) == 0

    def test_negative_multiline_env_fallback_not_detected(self, tmp_path: Path):
        """Negative test: Multi-line ternary or logical OR environment fallback is NOT flagged."""
        fe_dir = tmp_path / "frontend" / "src"
        fe_dir.mkdir(parents=True)
        api_file = fe_dir / "config.js"
        api_file.write_text(
            "const BASE_URL =\n"
            "  process.env.REACT_APP_API_URL\n"
            "    ? process.env.REACT_APP_API_URL\n"
            "    : 'http://localhost:8000';\n",
            encoding="utf-8",
        )

        findings = _cfg002_findings(tmp_path)
        assert len(findings) == 0

    def test_ambiguous_config_object_fallback_reports_lower_confidence(self, tmp_path: Path):
        """Ambiguous test: Fallback on config object property is reported with lower confidence and uncertainty note."""
        fe_dir = tmp_path / "frontend" / "src"
        fe_dir.mkdir(parents=True)
        api_file = fe_dir / "service.js"
        api_file.write_text(
            "const API_BASE = config.apiUrl || 'http://localhost:8000';\n",
            encoding="utf-8",
        )

        findings = _cfg002_findings(tmp_path)
        assert len(findings) == 1
        assert findings[0].confidence == 0.50
        assert "uncertainty" in findings[0].details


class TestMonorepoAndNestedLayoutStructures:
    """Tests for multi-tier nested structures and build artifact exclusion."""

    def test_monorepo_apps_web_and_apps_api_detected(self, tmp_path: Path):
        """Monorepo with apps/web and apps/api resolves endpoints across packages."""
        web_dir = tmp_path / "apps" / "web"
        api_dir = tmp_path / "apps" / "api"
        web_dir.mkdir(parents=True)
        api_dir.mkdir(parents=True)

        client_file = web_dir / "App.tsx"
        client_file.write_text(
            "import React from 'react';\n"
            "export function Component() {\n"
            "  fetch('/api/v1/orders', { method: 'POST' });\n"
            "  return <div>Orders</div>;\n"
            "}\n",
            encoding="utf-8",
        )

        server_file = api_dir / "main.py"
        server_file.write_text(
            "from fastapi import FastAPI\n"
            "app = FastAPI()\n"
            "@app.get('/api/v1/orders')\n"  # Method mismatch! Backend GET vs Frontend POST
            "def get_orders(): return []\n",
            encoding="utf-8",
        )

        report = scan_project(str(tmp_path))
        findings = report["findings"]
        # Must detect API002 HTTP method mismatch
        mismatch = [f for f in findings if f["rule_id"] == "API002"]
        assert len(mismatch) == 1
        assert "POST" in mismatch[0]["message"]
        assert "GET" in mismatch[0]["message"]

    def test_static_compiled_bundles_are_excluded_from_frontend_calls(self, tmp_path: Path):
        """Compiled production bundles in static/ or dist/ directories must be ignored."""
        static_js = tmp_path / "backend" / "static" / "js"
        static_js.mkdir(parents=True)
        bundle_file = static_js / "main.c16c9f3f.js"
        bundle_file.write_text(
            'fetch("/unresolved_compiled_call_123"); axios.get("/bundle_call_456");',
            encoding="utf-8",
        )

        calls = extract_frontend_calls(tmp_path)
        # None of the minified calls in backend/static/js should be extracted
        extracted_paths = [c.path for c in calls]
        assert "/unresolved_compiled_call_123" not in extracted_paths
        assert "/bundle_call_456" not in extracted_paths
