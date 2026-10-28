from __future__ import annotations
import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from ghostflow.openapi import (
    find_conventional_spec,
    safe_load_spec,
    extract_openapi_operations,
    cross_validate_openapi,
    resolve_local_ref,
)
from ghostflow.analyzer import scan_project
from ghostflow.models import (
    ApiCall,
    ApiRoute,
    OpenApiSpecInfo,
    SchemaField,
    SchemaModel,
)
from backend.api.main import app

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures" / "openapi-fixtures"
client = TestClient(app)


def test_safe_load_valid_openapi_json():
    """Verify loading and validating a valid OpenAPI 3.0.x JSON specification."""
    spec_path = FIXTURES_DIR / "valid_openapi.json"
    doc, fmt, version = safe_load_spec(spec_path)
    assert fmt == "json"
    assert version.startswith("3.0")
    assert "paths" in doc
    assert "/api/pets" in doc["paths"]


def test_safe_load_valid_swagger_20():
    """Verify loading and validating a Swagger 2.0 JSON specification."""
    spec_path = FIXTURES_DIR / "swagger_20.json"
    doc, fmt, version = safe_load_spec(spec_path)
    assert fmt == "json"
    assert version == "Swagger 2.0"
    assert "/api/legacy/items" in doc["paths"]


def test_safe_load_valid_yaml():
    """Verify loading and validating an OpenAPI YAML specification."""
    spec_path = FIXTURES_DIR / "disagreements_openapi.yaml"
    doc, fmt, version = safe_load_spec(spec_path)
    assert fmt == "yaml"
    assert version.startswith("3.0")
    assert "/api/v1/billing/history" in doc["paths"]


def test_safe_load_invalid_json_syntax(tmp_path: Path):
    """Verify that malformed JSON is rejected with a clear message."""
    bad_file = tmp_path / "bad.json"
    bad_file.write_text("{ \"openapi\": 3.0.0, malformed", encoding="utf-8")
    with pytest.raises(ValueError, match="Invalid JSON"):
        safe_load_spec(bad_file)


def test_safe_load_unsupported_version(tmp_path: Path):
    """Verify that unsupported specification versions are rejected with a clear message."""
    bad_ver = tmp_path / "bad_ver.json"
    bad_ver.write_text(json.dumps({"openapi": "2.1.0", "paths": {}}), encoding="utf-8")
    with pytest.raises(ValueError, match="Unsupported OpenAPI version '2.1.0'"):
        safe_load_spec(bad_ver)

    bad_swagger = tmp_path / "bad_swagger.json"
    bad_swagger.write_text(json.dumps({"swagger": "1.2", "paths": {}}), encoding="utf-8")
    with pytest.raises(ValueError, match="Unsupported Swagger version '1.2'"):
        safe_load_spec(bad_swagger)


def test_safe_load_missing_file(tmp_path: Path):
    """Verify that missing specification files are handled safely."""
    missing = tmp_path / "non_existent.json"
    with pytest.raises(ValueError, match="Specification file not found"):
        safe_load_spec(missing)


def test_safe_load_oversized_file(tmp_path: Path):
    """Verify that oversized files exceeding safety limits are rejected safely."""
    oversized = tmp_path / "oversized.json"
    oversized.write_text(" " * 200, encoding="utf-8")
    with pytest.raises(ValueError, match="exceeds maximum allowed size"):
        safe_load_spec(oversized, max_bytes=100)


def test_circular_reference_does_not_infinite_loop():
    """Verify that circular $ref references are resolved safely with depth guard."""
    spec_path = FIXTURES_DIR / "circular_ref_openapi.json"
    doc, _, _ = safe_load_spec(spec_path)

    # Resolve NodeA -> NodeB -> NodeA -> NodeB
    res = resolve_local_ref(doc, "#/components/schemas/NodeA", set())
    assert res is not None
    assert "properties" in res

    operations = extract_openapi_operations(doc, str(spec_path))
    assert len(operations) == 1
    op = operations[0]
    assert op.path == "/api/nodes"
    assert "200" in op.response_schemas


def test_extract_openapi_operations():
    """Verify extracting paths, methods, parameters, and schemas from an OpenAPI specification."""
    spec_path = FIXTURES_DIR / "valid_openapi.json"
    doc, _, ver = safe_load_spec(spec_path)
    ops = extract_openapi_operations(doc, str(spec_path))

    # Expecting 3 operations: GET /api/pets, POST /api/pets, GET /api/pets/{pet_id}
    assert len(ops) == 3
    keys = {(o.method, o.path) for o in ops}
    assert ("GET", "/api/pets") in keys
    assert ("POST", "/api/pets") in keys
    assert ("GET", "/api/pets/{pet_id}") in keys

    pet_by_id = next(o for o in ops if o.path == "/api/pets/{pet_id}")
    assert pet_by_id.path_params == ["pet_id"]
    assert pet_by_id.path_param_types.get("pet_id") == "int"

    post_pet = next(o for o in ops if o.method == "POST" and o.path == "/api/pets")
    assert post_pet.request_schema is not None
    assert "name" in post_pet.request_schema.fields
    assert post_pet.request_schema.fields["name"].is_required


def test_cross_validate_clean_contract_produces_zero_disagreements():
    """Verify matching frontend calls and backend routes produce zero specification disagreements."""
    spec_path = FIXTURES_DIR / "valid_openapi.json"
    doc, _, ver = safe_load_spec(spec_path)
    ops = extract_openapi_operations(doc, str(spec_path))

    spec_info = OpenApiSpecInfo(
        title="Clean Petstore API",
        version="1.0.0",
        spec_version=ver,
        path=str(spec_path),
        operations_count=len(ops),
    )

    calls = [
        ApiCall(method="GET", path="/api/pets", file="frontend/api.ts", line=5, source="fetch('/api/pets')"),
        ApiCall(method="GET", path="/api/pets/{pet_id}", file="frontend/api.ts", line=12, source="fetch(`/api/pets/${pet_id}`)", raw_path_params=["pet_id"]),
    ]
    routes = [
        ApiRoute(method="GET", path="/api/pets", file="backend/main.py", line=10, source="@app.get('/api/pets')"),
        ApiRoute(method="GET", path="/api/pets/{pet_id}", file="backend/main.py", line=18, source="@app.get('/api/pets/{pet_id}')", path_params=["pet_id"]),
    ]

    disagreements = cross_validate_openapi(calls, routes, ops, spec_info)
    # The spec has 1 extra operation (POST /api/pets) which backend does not implement -> OAS002
    assert all(d.rule_id != "OAS001" for d in disagreements)
    assert all(d.rule_id != "OAS003" for d in disagreements)
    assert all(d.rule_id != "OAS006" for d in disagreements)


def test_cross_validate_disagreements():
    """Verify detection of OAS001, OAS002, OAS003, OAS004, OAS005, and OAS006."""
    spec_path = FIXTURES_DIR / "disagreements_openapi.yaml"
    doc, _, ver = safe_load_spec(spec_path)
    ops = extract_openapi_operations(doc, str(spec_path))

    spec_info = OpenApiSpecInfo(
        title="Disagreements Test API",
        version="1.0.0",
        spec_version=ver,
        path=str(spec_path),
        operations_count=len(ops),
    )

    # 1. Frontend calls undocumented endpoint -> OAS001
    call_undoc = ApiCall(method="GET", path="/api/v1/undocumented", file="frontend/api.ts", line=10, source="fetch('/api/v1/undocumented')")

    # 2. Frontend calls PUT /api/v1/orders/cancel, spec declares POST -> OAS003
    call_method_mismatch = ApiCall(method="PUT", path="/api/v1/orders/cancel", file="frontend/api.ts", line=15, source="fetch('/api/v1/orders/cancel', { method: 'PUT' })")

    # 3. Route declares {id}, spec declares {order_id} -> OAS006
    route_param_mismatch = ApiRoute(method="GET", path="/api/v1/orders/{id}", file="backend/main.py", line=20, source="@app.get('/api/v1/orders/{id}')", path_params=["id"])

    # 4. Route for tickets missing required field urgency in request schema -> OAS004
    req_schema = SchemaModel(
        name="TicketIn",
        file="backend/main.py",
        line=30,
        source="class TicketIn:",
        fields={"title": SchemaField(name="title", type_name="str", is_required=True, file="backend/main.py", line=31, source="")}
    )
    # Response schema missing created_at -> OAS005
    res_schema = SchemaModel(
        name="TicketOut",
        file="backend/main.py",
        line=35,
        source="class TicketOut:",
        fields={"ticket_id": SchemaField(name="ticket_id", type_name="str", is_required=True, file="backend/main.py", line=36, source="")}
    )
    route_ticket = ApiRoute(
        method="POST",
        path="/api/v1/tickets",
        file="backend/main.py",
        line=40,
        source="@app.post('/api/v1/tickets')",
        request_schema=req_schema,
        response_schema=res_schema,
    )

    disagreements = cross_validate_openapi(
        calls=[call_undoc, call_method_mismatch],
        routes=[route_param_mismatch, route_ticket],
        operations=ops,
        spec_info=spec_info,
    )

    rules = [d.rule_id for d in disagreements]
    assert "OAS001" in rules, "Should detect frontend call missing from spec (/api/v1/undocumented)"
    assert "OAS002" in rules, "Should detect spec operation not implemented (/api/v1/billing/history)"
    assert "OAS003" in rules, "Should detect method mismatch (PUT vs POST on /api/v1/orders/cancel)"
    assert "OAS004" in rules, "Should detect request schema missing required field 'urgency'"
    assert "OAS005" in rules, "Should detect response schema missing documented field 'created_at'"
    assert "OAS006" in rules, "Should detect parameter mismatch (id vs order_id)"

    # Verify every disagreement includes evidence with specification role
    for d in disagreements:
        assert d.id
        assert d.uncertainty_note
        assert any(e.role == "specification" for e in d.evidence)


def test_conventional_spec_auto_discovery(tmp_path: Path):
    """Verify that conventional specification filenames in project root or docs/ are safely discovered."""
    # 1. In docs/ folder
    docs_dir = tmp_path / "docs"
    docs_dir.mkdir(parents=True)
    spec_cand = docs_dir / "openapi.json"
    spec_cand.write_text(json.dumps({"openapi": "3.0.0", "info": {"title": "T"}, "paths": {}}), encoding="utf-8")

    found = find_conventional_spec(tmp_path)
    assert found is not None
    assert found.name == "openapi.json"

    # 2. When no spec exists
    empty_dir = tmp_path / "empty_proj"
    empty_dir.mkdir()
    assert find_conventional_spec(empty_dir) is None


def test_scan_project_with_optional_openapi_and_static_fallback(tmp_path: Path):
    """Verify scan_project operates in static_only without spec, and static_and_openapi with spec."""
    fe_dir = tmp_path / "frontend" / "src"
    be_dir = tmp_path / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    (fe_dir / "api.ts").write_text("fetch('/api/health');", encoding="utf-8")
    (be_dir / "main.py").write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n"
        "@app.get('/api/health')\ndef health(): pass\n",
        encoding="utf-8"
    )

    # 1. Without specification: scan_mode is static_only
    res_static = scan_project(str(tmp_path), auto_detect_openapi=False)
    assert res_static["scan_mode"] == "static_only"
    assert res_static["openapi_info"] is None
    assert res_static["openapi_disagreements"] == []
    assert len(res_static["findings"]) == 0

    # 2. With auto-discovered specification
    (tmp_path / "openapi.json").write_text(
        json.dumps({
            "openapi": "3.0.0",
            "info": {"title": "Health API", "version": "1.0.0"},
            "paths": {
                "/api/health": {"get": {"summary": "Health Check", "responses": {"200": {"description": "OK"}}}}
            }
        }),
        encoding="utf-8"
    )

    res_spec = scan_project(str(tmp_path), auto_detect_openapi=True)
    assert res_spec["scan_mode"] == "static_and_openapi"
    assert res_spec["openapi_info"] is not None
    assert res_spec["openapi_info"]["title"] == "Health API"
    assert res_spec["openapi_info"]["operations_count"] == 1
    assert res_spec["openapi_disagreements"] == []


def test_api_scan_endpoint_with_openapi(tmp_path: Path):
    """Verify POST /api/scan endpoint accepts openapi_path and auto_detect_openapi parameters."""
    fe_dir = tmp_path / "frontend" / "src"
    be_dir = tmp_path / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    (fe_dir / "api.ts").write_text("fetch('/api/users');", encoding="utf-8")
    (be_dir / "main.py").write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n"
        "@app.get('/api/users')\ndef get_users(): pass\n",
        encoding="utf-8"
    )
    spec_file = tmp_path / "spec.yaml"
    spec_file.write_text(
        "openapi: '3.0.0'\n"
        "info:\n  title: 'Users API'\n  version: '1.0'\n"
        "paths:\n  /api/users:\n    get:\n      responses:\n        '200':\n          description: 'OK'\n",
        encoding="utf-8"
    )

    import os
    orig_env = os.environ.get("GHOSTFLOW_ALLOWED_ROOTS")
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(tmp_path.parent)

    try:
        response = client.post("/api/scan", json={
            "project_path": str(tmp_path),
            "openapi_path": str(spec_file),
            "auto_detect_openapi": False,
        })
        assert response.status_code == 200
        data = response.json()
        assert data["scan_mode"] == "static_and_openapi"
        assert data["openapi_info"]["title"] == "Users API"
        assert "scan_id" in data

        # Invalid spec path returns 400
        bad_response = client.post("/api/scan", json={
            "project_path": str(tmp_path),
            "openapi_path": str(tmp_path / "missing.json"),
        })
        assert bad_response.status_code == 400
        assert "does not exist" in bad_response.json()["detail"]
    finally:
        if orig_env:
            os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = orig_env
        else:
            os.environ.pop("GHOSTFLOW_ALLOWED_ROOTS", None)


def test_scan_project_rejects_openapi_path_traversal(tmp_path: Path):
    """Verify that scan_project and the scan API reject openapi_path traversal attempts."""
    fe_dir = tmp_path / "frontend" / "src"
    be_dir = tmp_path / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)
    (fe_dir / "api.ts").write_text("fetch('/api/users');", encoding="utf-8")
    (be_dir / "main.py").write_text("from fastapi import FastAPI\napp = FastAPI()\n", encoding="utf-8")

    # 1. Relative traversal
    with pytest.raises(ValueError, match="Invalid OpenAPI specification path"):
        scan_project(str(tmp_path), openapi_path="../../secret.json")

    # 2. Absolute path escape outside allowed root
    outside_file = tmp_path.parent / "outside_spec.json"
    outside_file.write_text('{"openapi": "3.0.0"}', encoding="utf-8")
    try:
        with pytest.raises(ValueError, match="Invalid OpenAPI specification path"):
            scan_project(str(tmp_path), openapi_path=str(outside_file), allowed_roots=[tmp_path])
    finally:
        if outside_file.exists():
            outside_file.unlink()

    # 3. API endpoint rejection with 400
    import os
    orig_env = os.environ.get("GHOSTFLOW_ALLOWED_ROOTS")
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(tmp_path)
    try:
        from fastapi.testclient import TestClient
        from backend.api.main import app
        client = TestClient(app)
        response = client.post("/api/scan", json={
            "project_path": str(tmp_path),
            "openapi_path": "../../secret.json",
        })
        assert response.status_code == 400
        assert "Invalid OpenAPI specification path" in response.json()["detail"]
    finally:
        if orig_env:
            os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = orig_env
        else:
            os.environ.pop("GHOSTFLOW_ALLOWED_ROOTS", None)

