"""Tests for INT001 API base-path prefix drift diagnostics.

All tests use disposable tmp_path or in-memory ApiCall/ApiRoute models.
No original fixtures or existing test assertions are modified.
"""

from __future__ import annotations

from pathlib import Path
import pytest

from ghostflow.models import ApiCall, ApiRoute, Finding
from ghostflow.analyzer import analyze, scan_project
from ghostflow.repair import SAFE_AUTOFIX_RULES, explain_finding, propose_patch, apply_patch


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_call(
    method: str,
    path: str,
    file: str = "frontend/src/api.ts",
    line: int = 10,
    source: str = "fetch('/api/users')",
) -> ApiCall:
    return ApiCall(
        method=method,
        path=path,
        file=file,
        line=line,
        source=source,
    )


def _make_route(
    method: str,
    path: str,
    file: str = "backend/main.py",
    line: int = 25,
    source: str = "@app.get('/users')",
    path_params: list[str] | None = None,
) -> ApiRoute:
    return ApiRoute(
        method=method,
        path=path,
        file=file,
        line=line,
        source=source,
        path_params=path_params or [],
    )


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


# ---------------------------------------------------------------------------
# Core Prefix Drift Detection
# ---------------------------------------------------------------------------

class TestINT001Detection:
    def test_frontend_has_prefix_api(self) -> None:
        call = _make_call("GET", "/api/users", source="fetch('/api/users')")
        route = _make_route("GET", "/users", source="@app.get('/users')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 1
        assert len(api001) == 0, "Conclusively explained prefix drift must not emit duplicate API001"

        f = int001[0]
        assert f.rule_id == "INT001"
        assert f.category == "Integration"
        assert f.severity == "high"
        assert f.confidence == 0.90
        assert f.details["prefix"] == "/api"
        assert f.details["direction"] == "frontend_has_prefix"
        assert f.details["frontend_path"] == "/api/users"
        assert f.details["backend_path"] == "/users"
        assert len(f.evidence) == 2
        assert f.evidence[0].role == "frontend"
        assert f.evidence[1].role == "backend"

    def test_backend_has_prefix_api(self) -> None:
        call = _make_call("GET", "/users", source="fetch('/users')")
        route = _make_route("GET", "/api/users", source="@router.get('/users')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 1
        assert len(api001) == 0

        f = int001[0]
        assert f.details["prefix"] == "/api"
        assert f.details["direction"] == "backend_has_prefix"
        assert f.details["frontend_path"] == "/users"
        assert f.details["backend_path"] == "/api/users"

    def test_api_v1_prefix(self) -> None:
        call = _make_call("POST", "/api/v1/invoices", source="axios.post('/api/v1/invoices')")
        route = _make_route("POST", "/invoices", source="@app.post('/invoices')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        assert len(int001) == 1
        assert int001[0].details["prefix"] == "/api/v1"
        assert int001[0].details["direction"] == "frontend_has_prefix"

    def test_v1_prefix(self) -> None:
        call = _make_call("GET", "/v1/orders", source="fetch('/v1/orders')")
        route = _make_route("GET", "/orders", source="@app.get('/orders')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        assert len(int001) == 1
        assert int001[0].details["prefix"] == "/v1"
        assert int001[0].details["direction"] == "frontend_has_prefix"

    def test_parameterized_path_preserves_parameters(self) -> None:
        call = _make_call("GET", "/api/users/{id}", source="fetch(`/api/users/${id}`)")
        route = _make_route("GET", "/users/{id}", source="@app.get('/users/{id}')", path_params=["id"])

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        assert len(int001) == 1
        assert int001[0].details["prefix"] == "/api"

    def test_parameterized_path_with_different_param_names(self) -> None:
        call = _make_call("GET", "/api/users/{id}", source="fetch(`/api/users/${id}`)")
        route = _make_route("GET", "/users/{user_id}", source="@app.get('/users/{user_id}')", path_params=["user_id"])

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        assert len(int001) == 1
        assert int001[0].details["prefix"] == "/api"


# ---------------------------------------------------------------------------
# False-Positive Safeguards
# ---------------------------------------------------------------------------

class TestINT001Safeguards:
    def test_genuinely_missing_route_emits_api001(self) -> None:
        call = _make_call("POST", "/api/unknown-service", source="fetch('/api/unknown-service')")
        route = _make_route("GET", "/users", source="@app.get('/users')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 0
        assert len(api001) == 1
        assert api001[0].rule_id == "API001"

    def test_method_mismatch_does_not_produce_int001(self) -> None:
        # Frontend calls POST /api/users, but backend only declares GET /users
        call = _make_call("POST", "/api/users", source="axios.post('/api/users')")
        route = _make_route("GET", "/users", source="@app.get('/users')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 0, "Method differences must never produce INT001"
        assert len(api001) == 1, "Must fall back to API001 when methods differ"

    def test_similar_paths_not_matched_without_slash_boundary(self) -> None:
        # /apikeys versus /keys (not a slash boundary after /api)
        call = _make_call("GET", "/apikeys", source="fetch('/apikeys')")
        route = _make_route("GET", "/keys", source="@app.get('/keys')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 0
        assert len(api001) == 1

    def test_substring_paths_not_matched(self) -> None:
        # /api/users versus /users-admin (different resource segment)
        call = _make_call("GET", "/api/users", source="fetch('/api/users')")
        route = _make_route("GET", "/users-admin", source="@app.get('/users-admin')")

        findings = analyze([call], [route])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 0
        assert len(api001) == 1

    def test_ambiguous_candidate_routes_fall_back_to_api001(self) -> None:
        # /api/v1/users could match /users (under /api/v1) or /v1/users (under /api)
        call = _make_call("GET", "/api/v1/users", source="fetch('/api/v1/users')")
        route1 = _make_route("GET", "/v1/users", source="@app.get('/v1/users')")
        route2 = _make_route("GET", "/users", source="@app.get('/users')")

        findings = analyze([call], [route1, route2])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        api001 = [f for f in findings if f.rule_id == "API001"]

        assert len(int001) == 0, "Ambiguous matches across different candidate shapes must not emit INT001"
        assert len(api001) == 1, "Must fall back to API001 when prefix diagnosis is ambiguous"

    def test_identical_duplicate_routes_not_ambiguous(self) -> None:
        # Backend has duplicate route declarations for the same path
        call = _make_call("GET", "/api/users", source="fetch('/api/users')")
        route1 = _make_route("GET", "/users", file="backend/r1.py", line=10)
        route2 = _make_route("GET", "/users", file="backend/r2.py", line=20)

        findings = analyze([call], [route1, route2])
        int001 = [f for f in findings if f.rule_id == "INT001"]
        assert len(int001) == 1
        assert int001[0].details["backend_path"] == "/users"


# ---------------------------------------------------------------------------
# Determinism and Evidence Quality
# ---------------------------------------------------------------------------

class TestINT001Quality:
    def test_deterministic_finding_id(self) -> None:
        call = _make_call("GET", "/api/items", file="frontend/api.ts", line=5)
        route = _make_route("GET", "/items", file="backend/main.py", line=15)

        findings1 = analyze([call], [route])
        findings2 = analyze([call], [route])

        assert len(findings1) == 1
        assert len(findings2) == 1
        assert findings1[0].id == findings2[0].id

    def test_evidence_attributes(self) -> None:
        call = _make_call("GET", "/api/reports", file="frontend/src/reports.ts", line=42, source="fetch('/api/reports')")
        route = _make_route("GET", "/reports", file="backend/routers/rep.py", line=88, source="@router.get('/reports')")

        findings = analyze([call], [route])
        assert len(findings) == 1
        f = findings[0]

        fe_ev = next(e for e in f.evidence if e.role == "frontend")
        be_ev = next(e for e in f.evidence if e.role == "backend")

        assert fe_ev.file == "frontend/src/reports.ts"
        assert fe_ev.line == 42
        assert "fetch('/api/reports')" in fe_ev.source

        assert be_ev.file == "backend/routers/rep.py"
        assert be_ev.line == 88
        assert "@router.get('/reports')" in be_ev.source


# ---------------------------------------------------------------------------
# Safe Repair Boundary Enforcement
# ---------------------------------------------------------------------------

class TestINT001RepairSafeguards:
    def test_safe_autofix_rules_unmodified(self) -> None:
        assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
        assert "INT001" not in SAFE_AUTOFIX_RULES

    def test_explain_finding_returns_can_autofix_false(self, tmp_path: Path) -> None:
        call = _make_call("GET", "/api/users")
        route = _make_route("GET", "/users")
        findings = analyze([call], [route])
        assert len(findings) == 1

        explanation = explain_finding(findings[0], tmp_path)
        assert explanation.can_autofix is False
        assert explanation.rule_id == "INT001"
        assert "prefix drift" in explanation.mismatch_summary.lower()

    def test_propose_patch_rejects_int001(self, tmp_path: Path) -> None:
        call = _make_call("GET", "/api/users")
        route = _make_route("GET", "/users")
        findings = analyze([call], [route])
        assert len(findings) == 1

        proposal = propose_patch(findings[0], tmp_path)
        assert proposal.can_autofix is False
        assert proposal.validation_status in ("ambiguous", "unsupported")
        assert proposal.diff == ""

    def test_apply_patch_rejects_int001(self, tmp_path: Path) -> None:
        call = _make_call("GET", "/api/users")
        route = _make_route("GET", "/users")
        findings = analyze([call], [route])
        assert len(findings) == 1

        proposal = propose_patch(findings[0], tmp_path)
        result = apply_patch(proposal, tmp_path, findings, [tmp_path])
        assert result.status == "failed"
        assert "Cannot apply proposal" in result.message or "only supported" in result.message or "not allowed" in result.message


# ---------------------------------------------------------------------------
# Pipeline Integration (scan_project)
# ---------------------------------------------------------------------------

class TestINT001PipelineIntegration:
    def test_scan_project_detects_int001(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        be = tmp_path / "backend"
        _write(
            fe / "App.tsx",
            'import React from "react";\n'
            'export function App() {\n'
            '    fetch("/api/users");\n'
            '    return null;\n'
            '}\n',
        )
        _write(
            be / "main.py",
            'from fastapi import FastAPI\n'
            'app = FastAPI()\n'
            '@app.get("/users")\n'
            'def get_users(): return []\n',
        )

        result = scan_project(str(tmp_path))
        findings = result["findings"]
        int001 = [f for f in findings if f["rule_id"] == "INT001"]
        api001 = [f for f in findings if f["rule_id"] == "API001"]

        assert len(int001) == 1
        assert len(api001) == 0
        f = int001[0]
        assert f["rule_id"] == "INT001"
        assert f["category"] == "Integration"
        assert f["details"]["prefix"] == "/api"
        assert f["details"]["direction"] == "frontend_has_prefix"
        # Relative evidence paths
        assert not Path(f["evidence"][0]["file"]).is_absolute()
        assert not Path(f["evidence"][1]["file"]).is_absolute()



# ---------------------------------------------------------------------------
# INT002 — WebSocket Endpoint Integration
# ---------------------------------------------------------------------------


class TestINT002WebSocketIntegration:
    def test_detects_unmatched_websocket_endpoint(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        be = tmp_path / "backend"
        _write(
            fe / "Feed.tsx",
            'export function Feed() { const ws = new WebSocket("/ws/feed"); return null; }\n',
        )
        _write(
            be / "main.py",
            'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/api/health")\ndef health(): return "ok"\n',
        )

        result = scan_project(str(tmp_path))
        findings = result["findings"]
        int002 = [f for f in findings if f["rule_id"] == "INT002"]
        assert len(int002) == 1
        assert "/ws/feed" in int002[0]["message"]
        assert int002[0]["category"] == "Integration"
        assert int002[0]["severity"] == "high"

    def test_matched_websocket_endpoint_no_finding(self, tmp_path: Path) -> None:
        fe = tmp_path / "frontend" / "src"
        be = tmp_path / "backend"
        _write(
            fe / "Feed.tsx",
            'export function Feed() { const ws = new WebSocket("/ws/feed"); return null; }\n',
        )
        _write(
            be / "main.py",
            'from fastapi import FastAPI, WebSocket\napp = FastAPI()\n@app.websocket("/ws/feed")\nasync def ws_feed(ws: WebSocket): pass\n',
        )

        result = scan_project(str(tmp_path))
        findings = result["findings"]
        int002 = [f for f in findings if f["rule_id"] == "INT002"]
        assert len(int002) == 0
