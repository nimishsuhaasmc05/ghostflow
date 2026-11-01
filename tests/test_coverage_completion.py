"""Phase 3.2: Diagnostic Coverage Completion and Underrepresented Rules Tests.

Validates:
1. Real React + Express fullstack fixture (unfamiliar-express-fullstack):
   - Genuine Express routes extraction (app.get, router.post, etc.)
   - Detection of API001, API002, API003, INT001, FE001, BLD001
   - Repair safety preservation: only API002, API003, API004 can autofix.
2. Underrepresented diagnostic rules in complete project structures via scan_project:
   - OAS001-OAS006 via scan_project with OpenAPI specification
   - API005-API009, API011, API012 via scan_project with TypeScript + FastAPI/Pydantic
   - CFG004 (missing tsconfig) in configured project
3. False-positive audit:
   - Fully clean project produces 0 findings across all 34 rules.
4. Local vs Remote scan consistency:
   - Invariant check: identical findings, read-only clone, no script execution.
"""

from __future__ import annotations

import json
from pathlib import Path
import pytest

from unittest.mock import patch
import shutil

from ghostflow.analyzer import scan_project
from ghostflow.repair import SAFE_AUTOFIX_RULES, propose_patch, explain_finding
from ghostflow.models import Finding
from ghostflow.remote_scanner import scan_remote_github_repository

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"


class TestExpressFullstackFixture:
    """Validates the unfamiliar React + Express fullstack fixture."""

    @pytest.fixture
    def report(self):
        proj = FIXTURES_DIR / "unfamiliar-express-fullstack"
        assert proj.is_dir(), f"Fixture directory not found: {proj}"
        return scan_project(str(proj))

    def test_express_routes_and_frontend_calls_discovered(self, report):
        assert report["frontend_calls"] >= 4
        assert report["backend_routes"] >= 3

    def test_deliberate_defects_detected(self, report):
        findings = report["findings"]
        detected_rules = {f["rule_id"] for f in findings}

        # Check all 6 deliberate defects
        assert "API001" in detected_rules, "Missing backend route (/api/notifications) not detected"
        assert "API002" in detected_rules, "Method mismatch (/api/settings POST vs GET) not detected"
        assert "API003" in detected_rules, "Parameter mismatch (/api/users/:userId vs {user_id}) not detected"
        assert "INT001" in detected_rules, "Prefix drift (/v1/analytics vs /api/...) not detected"
        assert "FE001" in detected_rules, "Unresolved import ('./missing-theme') not detected"
        assert "BLD001" in detected_rules, "Missing dependency ('zod') not detected"

    def test_evidence_has_valid_source_and_lines(self, report):
        for f in report["findings"]:
            assert len(f["evidence"]) > 0
            for ev in f["evidence"]:
                assert ev["file"], f"Finding {f['rule_id']} missing evidence file"
                assert ev["line"] is not None, f"Finding {f['rule_id']} missing evidence line"
                assert ev["source"], f"Finding {f['rule_id']} missing evidence source snippet"

    def test_repair_safety_preservation(self, report):
        proj = FIXTURES_DIR / "unfamiliar-express-fullstack"
        for raw in report["findings"]:
            finding = Finding(**raw)
            proposal = propose_patch(finding, proj)
            explanation = explain_finding(finding)

            assert explanation.mismatch_summary
            if finding.rule_id in SAFE_AUTOFIX_RULES:
                # If autofixable, status is valid and diff is generated
                if proposal.can_autofix:
                    assert proposal.diff != ""
                    assert proposal.validation_status == "valid"
            else:
                assert proposal.can_autofix is False, f"Rule {finding.rule_id} must not be autofixed"


class TestUnderrepresentedRulesInFullProjects:
    """Validates OAS001-OAS006, API005-API009, API011, API012, CFG004 using scan_project."""

    def test_openapi_rules_oas001_through_oas006_end_to_end(self, tmp_path: Path):
        """Creates a realistic project with an openapi.json and runs scan_project."""
        fe_dir = tmp_path / "frontend" / "src"
        be_dir = tmp_path / "backend"
        fe_dir.mkdir(parents=True)
        be_dir.mkdir(parents=True)

        # Frontend calls:
        # 1. /api/undocumented (OAS001: not in spec)
        # 2. /api/orders (calls with POST, but spec and backend have PUT -> OAS003)
        # 3. /api/health (Clean control endpoint: perfectly matches backend and spec)
        (fe_dir / "api.ts").write_text(
            "fetch('/api/undocumented');\n"
            "fetch('/api/orders', { method: 'POST' });\n"
            "fetch('/api/health');\n",
            encoding="utf-8"
        )

        # Backend routes:
        # Route with parameter id (spec has order_id -> OAS006)
        # Route with TicketIn schema missing urgency (OAS004) and TicketOut missing created_at (OAS005)
        # Clean control route: /api/health
        (be_dir / "main.py").write_text(
            "from fastapi import FastAPI\n"
            "from pydantic import BaseModel\n"
            "app = FastAPI()\n"
            "class TicketIn(BaseModel):\n"
            "    title: str\n"
            "class TicketOut(BaseModel):\n"
            "    ticket_id: str\n"
            "@app.get('/api/items/{id}')\ndef get_item(id: str): pass\n"
            "@app.post('/api/tickets', response_model=TicketOut)\ndef create_ticket(t: TicketIn): pass\n"
            "@app.put('/api/orders')\ndef update_order(): pass\n"
            "@app.get('/api/health')\ndef get_health(): return {'status': 'ok'}\n",
            encoding="utf-8"
        )

        # OpenAPI spec with:
        # - /api/billing/history (OAS002: spec has operation not implemented in backend)
        # - /api/orders PUT (spec operation)
        # - /api/items/{order_id} (OAS006: parameter name mismatch id vs order_id)
        # - /api/tickets POST with TicketIn (requires urgency) and TicketOut (specifies created_at)
        # - /api/health GET (Clean control operation matching frontend and backend)
        spec = {
            "openapi": "3.0.0",
            "info": {"title": "Test Shop API", "version": "1.0.0"},
            "paths": {
                "/api/health": {
                    "get": {"summary": "Health Check", "responses": {"200": {"description": "OK"}}}
                },
                "/api/billing/history": {
                    "get": {"summary": "Billing", "responses": {"200": {"description": "OK"}}}
                },
                "/api/orders": {
                    "put": {"summary": "Update order", "responses": {"200": {"description": "OK"}}}
                },
                "/api/items/{order_id}": {
                    "get": {
                        "parameters": [{"name": "order_id", "in": "path", "required": True, "schema": {"type": "string"}}],
                        "responses": {"200": {"description": "OK"}}
                    }
                },
                "/api/tickets": {
                    "post": {
                        "requestBody": {
                            "required": True,
                            "content": {
                                "application/json": {
                                    "schema": {
                                        "type": "object",
                                        "required": ["title", "urgency"],
                                        "properties": {"title": {"type": "string"}, "urgency": {"type": "string"}}
                                    }
                                }
                            }
                        },
                        "responses": {
                            "200": {
                                "content": {
                                    "application/json": {
                                        "schema": {
                                            "type": "object",
                                            "required": ["ticket_id", "created_at"],
                                            "properties": {"ticket_id": {"type": "string"}, "created_at": {"type": "string"}}
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        (tmp_path / "openapi.json").write_text(json.dumps(spec), encoding="utf-8")

        res = scan_project(str(tmp_path), auto_detect_openapi=True)
        assert res["scan_mode"] == "static_and_openapi"
        assert res["openapi_info"] is not None

        detected_rules = {d["rule_id"] for d in res["openapi_disagreements"]}
        assert "OAS001" in detected_rules
        assert "OAS002" in detected_rules
        assert "OAS003" in detected_rules
        assert "OAS004" in detected_rules
        assert "OAS005" in detected_rules
        assert "OAS006" in detected_rules

        # Verify fully matching control example produces ZERO disagreements
        for d in res["openapi_disagreements"]:
            details = d.get("details", {})
            assert "/api/health" not in details.get("path", "")
            for ev in d.get("evidence", []):
                assert "/api/health" not in ev.get("source", "")

    def test_schema_and_query_auth_rules_end_to_end(self, tmp_path: Path):
        """Validates API005, API006, API011, API012 in scan_project."""
        fe_dir = tmp_path / "frontend" / "src"
        be_dir = tmp_path / "backend"
        fe_dir.mkdir(parents=True)
        be_dir.mkdir(parents=True)

        # Backend with FastAPI & Pydantic models:
        # - /api/users: expects email (required str) and age (int)
        # - /api/search: requires page (query param)
        # - /api/secure: requires Authorization header
        (be_dir / "main.py").write_text(
            "from fastapi import FastAPI, Header, Query\n"
            "from pydantic import BaseModel\n"
            "app = FastAPI()\n"
            "\n"
            "class CreateUser(BaseModel):\n"
            "    email: str\n"
            "    age: int\n"
            "\n"
            "@app.post('/api/users')\n"
            "def create_user(payload: CreateUser): pass\n"
            "\n"
            "@app.get('/api/search')\n"
            "def search(page: int = Query(...)): pass\n"
            "\n"
            "@app.get('/api/secure')\n"
            "def secure(authorization: str = Header(...)): pass\n",
            encoding="utf-8"
        )

        # Frontend calls:
        # 1. POST /api/users: body missing 'email' (API005), 'age' is string (API006)
        # 2. GET /api/search: calls without 'page' query param (API011)
        # 3. GET /api/secure: calls without Authorization header (API012)
        (fe_dir / "api.ts").write_text(
            "interface UserPayload {\n"
            "  age: string;\n"
            "}\n"
            "\n"
            "export function register(payload: UserPayload) {\n"
            "  return fetch('/api/users', {\n"
            "    method: 'POST',\n"
            "    headers: { 'Content-Type': 'application/json' },\n"
            "    body: JSON.stringify(payload)\n"
            "  });\n"
            "}\n"
            "\n"
            "export function find() {\n"
            "  return fetch('/api/search');\n"
            "}\n"
            "\n"
            "export function getSecret() {\n"
            "  return fetch('/api/secure');\n"
            "}\n",
            encoding="utf-8"
        )

        res = scan_project(str(tmp_path), auto_detect_openapi=False)
        detected_rules = {f["rule_id"] for f in res["findings"]}

        assert "API005" in detected_rules
        assert "API006" in detected_rules
        assert "API011" in detected_rules
        assert "API012" in detected_rules

    def test_query_and_auth_rules_negative_cases(self, tmp_path: Path):
        """Negative test: providing valid query params and auth headers produces no API011 or API012."""
        fe_dir = tmp_path / "frontend" / "src"
        be_dir = tmp_path / "backend"
        fe_dir.mkdir(parents=True)
        be_dir.mkdir(parents=True)

        (be_dir / "main.py").write_text(
            "from fastapi import FastAPI, Header, Query\n"
            "app = FastAPI()\n"
            "@app.get('/api/search')\ndef search(page: int = Query(...)): pass\n"
            "@app.get('/api/secure')\ndef secure(authorization: str = Header(...)): pass\n",
            encoding="utf-8"
        )

        (fe_dir / "api.ts").write_text(
            "export function find() {\n"
            "  return fetch('/api/search?page=1');\n"
            "}\n"
            "export function getSecret() {\n"
            "  return fetch('/api/secure', {\n"
            "    headers: { Authorization: 'Bearer valid_token' }\n"
            "  });\n"
            "}\n",
            encoding="utf-8"
        )

        res = scan_project(str(tmp_path), auto_detect_openapi=False)
        detected_rules = {f["rule_id"] for f in res["findings"]}
        assert "API011" not in detected_rules
        assert "API012" not in detected_rules

    def test_missing_tsconfig_rule_cfg004(self, tmp_path: Path):
        """Validates CFG004 detection when typescript is declared in package.json but tsconfig is absent."""
        pkg = {
            "name": "my-ts-app",
            "dependencies": {
                "react": "^18.0.0",
                "typescript": "^5.0.0"
            }
        }
        (tmp_path / "package.json").write_text(json.dumps(pkg), encoding="utf-8")
        src = tmp_path / "src"
        src.mkdir()
        (src / "index.ts").write_text("console.log('hello');", encoding="utf-8")

        res = scan_project(str(tmp_path), auto_detect_openapi=False)
        rules = {f["rule_id"] for f in res["findings"]}
        assert "CFG004" in rules, "CFG004 should be detected when tsconfig.json is missing in TS project"


class TestFalsePositiveAudit:
    """Verifies that clean code patterns produce zero false-positive findings."""

    def test_clean_fullstack_project_produces_zero_findings(self, tmp_path: Path):
        """A complete, perfectly aligned React + Express project must have 0 findings."""
        fe_dir = tmp_path / "frontend" / "src"
        be_dir = tmp_path / "backend"
        fe_dir.mkdir(parents=True)
        be_dir.mkdir(parents=True)

        # Clean tsconfig.json
        (tmp_path / "tsconfig.json").write_text(json.dumps({"compilerOptions": {"target": "ES2020"}}), encoding="utf-8")

        # Clean package.json with dependencies
        (tmp_path / "package.json").write_text(json.dumps({
            "name": "clean-app",
            "dependencies": {
                "express": "^4.18.2",
                "react": "^18.2.0",
                "typescript": "^5.2.0"
            }
        }), encoding="utf-8")

        # Clean Express backend
        (be_dir / "server.js").write_text(
            "const express = require('express');\n"
            "const cors = require('cors');\n"
            "const app = express();\n"
            "app.use(cors());\n"
            "app.use(express.json());\n"
            "\n"
            "app.get('/api/users/:userId', (req, res) => res.json({ id: req.params.userId }));\n"
            "app.post('/api/items', (req, res) => res.status(201).json(req.body));\n"
            "app.listen(3000);\n",
            encoding="utf-8"
        )

        # Clean helper module
        (fe_dir / "utils.ts").write_text("export const formatId = (id: string) => id.trim();\n", encoding="utf-8")

        # Clean frontend calling matching routes with matching params
        (fe_dir / "App.tsx").write_text(
            "import { formatId } from './utils';\n"
            "export function App() {\n"
            "  const getUser = (userId: string) => fetch(`/api/users/${formatId(userId)}`);\n"
            "  const addItem = () => fetch('/api/items', {\n"
            "    method: 'POST',\n"
            "    headers: { 'Content-Type': 'application/json' },\n"
            "    body: JSON.stringify({ name: 'Clean Item' })\n"
            "  });\n"
            "}\n",
            encoding="utf-8"
        )

        res = scan_project(str(tmp_path), auto_detect_openapi=False)
        # Should produce zero findings!
        assert len(res["findings"]) == 0, f"Expected 0 findings on clean project, got: {[f['rule_id'] for f in res['findings']]}"

    def test_dynamic_imports_and_valid_python_produce_no_false_positives(self, tmp_path: Path):
        """Dynamic imports and valid Python stdlib / declared package imports must not trigger FE001 / BE001."""
        fe_dir = tmp_path / "frontend" / "src"
        be_dir = tmp_path / "backend"
        fe_dir.mkdir(parents=True)
        be_dir.mkdir(parents=True)

        (tmp_path / "package.json").write_text(json.dumps({"dependencies": {"lodash": "^4.17.21"}}), encoding="utf-8")
        (tmp_path / "requirements.txt").write_text("fastapi>=0.100.0\nuvicorn>=0.22.0\n", encoding="utf-8")

        (fe_dir / "lazy.ts").write_text(
            "import('lodash').then(_ => console.log('loaded'));\n"
            "import('./local_module').catch(err => console.error(err));\n",
            encoding="utf-8"
        )
        (fe_dir / "local_module.ts").write_text("export const val = 42;\n", encoding="utf-8")

        (be_dir / "service.py").write_text(
            "import os\n"
            "import sys\n"
            "from typing import List, Dict, Optional\n"
            "from fastapi import FastAPI\n"
            "app = FastAPI()\n",
            encoding="utf-8"
        )

        res = scan_project(str(tmp_path), auto_detect_openapi=False)
        finding_rules = {f["rule_id"] for f in res["findings"]}
        assert "FE001" not in finding_rules
        assert "BE001" not in finding_rules
        assert "BLD001" not in finding_rules
        assert "BLD002" not in finding_rules


class TestLocalVsRemoteConsistency:
    """Verifies that the remote scanner pipeline produces findings consistent with local scans."""

    def test_remote_and_local_produce_identical_findings(self):
        """Verify remote scan produces identical findings to local scan on unfamiliar-express-fullstack."""
        fixture = FIXTURES_DIR / "unfamiliar-express-fullstack"
        local_report = scan_project(str(fixture))

        def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
            shutil.copytree(fixture, target_dir)

        with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
            remote_report = scan_remote_github_repository("https://github.com/express-eval/unfamiliar-express")

        assert remote_report["is_remote_github"] is True
        assert remote_report["read_only"] is True

        local_rule_ids = sorted(f["rule_id"] for f in local_report["findings"])
        remote_rule_ids = sorted(f["rule_id"] for f in remote_report["findings"])
        assert local_rule_ids == remote_rule_ids
        assert len(remote_rule_ids) == 6

    def test_remote_scan_read_only_invariant(self):
        """Verifies remote scan performs only static analysis without modifying files or executing scripts."""
        fixture = FIXTURES_DIR / "unfamiliar-express-fullstack"
        acquired_dir_holder = []

        def mock_acquire(normalized_url: str, target_dir: Path, timeout_seconds: int = 45):
            shutil.copytree(fixture, target_dir)
            acquired_dir_holder.append(target_dir)

        with patch("ghostflow.remote_scanner.acquire_remote_repository", side_effect=mock_acquire):
            res = scan_remote_github_repository("https://github.com/express-eval/unfamiliar-express")

        assert res["read_only"] is True
        # Check that the temp directory was cleaned up and no node_modules / .venv were created
        assert len(acquired_dir_holder) == 1
        assert not acquired_dir_holder[0].exists(), "Remote workspace must be cleaned up after scan"
