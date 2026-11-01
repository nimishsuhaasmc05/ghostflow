from pathlib import Path
import pytest
from ghostflow.models import ApiCall, ApiRoute, SchemaField, SchemaModel
from ghostflow.analyzer import analyze, scan_project
from ghostflow.frontend import extract_frontend_models, extract_frontend_calls
from ghostflow.backend import extract_backend_models, extract_backend_routes


def test_rule_api001_missing_backend_route():
    calls = [ApiCall(method="POST", path="/api/unknown", file="frontend/api.ts", line=10, source="fetch('/api/unknown', { method: 'POST' })")]
    routes = [ApiRoute(method="GET", path="/api/users", file="backend/main.py", line=5, source="@app.get('/api/users')")]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API001" for f in findings)
    f = next(f for f in findings if f.rule_id == "API001")
    assert f.severity == "high"
    assert "No backend route was found" in f.message


def test_rule_api002_method_mismatch():
    calls = [ApiCall(method="POST", path="/api/items", file="frontend/api.ts", line=12, source="fetch('/api/items', { method: 'POST' })")]
    routes = [ApiRoute(method="GET", path="/api/items", file="backend/main.py", line=7, source="@app.get('/api/items')")]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API002" for f in findings)
    f = next(f for f in findings if f.rule_id == "API002")
    assert f.severity == "high"
    assert "declares this path with method(s): GET" in f.message


def test_rule_api003_path_param_name_mismatch():
    calls = [ApiCall(method="GET", path="/api/users/{userId}", file="frontend/api.ts", line=3, source="fetch(`/api/users/${userId}`)")]
    routes = [ApiRoute(method="GET", path="/api/users/{user_id}", file="backend/main.py", line=10, source="@app.get('/api/users/{user_id}')", path_params=["user_id"])]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API003" for f in findings)
    f = next(f for f in findings if f.rule_id == "API003")
    assert f.severity == "medium"
    assert "userId" in f.message and "user_id" in f.message


def test_rule_api004_path_param_type_mismatch():
    calls = [ApiCall(
        method="GET",
        path="/api/items/{id}",
        file="frontend/api.ts",
        line=4,
        source="fetch(`/api/items/${id}`)",
        path_param_types={"id": "string"},
    )]
    routes = [ApiRoute(
        method="GET",
        path="/api/items/{id}",
        file="backend/main.py",
        line=8,
        source="@app.get('/api/items/{id}')",
        path_params=["id"],
        path_param_types={"id": "int"},
    )]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API004" for f in findings)
    f = next(f for f in findings if f.rule_id == "API004")
    assert f.severity == "high"
    assert "passes 'string', but backend expects 'int'" in f.message


def test_rule_api005_request_missing_required_field():
    fe_schema = SchemaModel(
        name="CreateReq",
        file="frontend/api.ts",
        line=1,
        source="interface CreateReq { name: string; }",
        fields={"name": SchemaField(name="name", type_name="string", is_required=True, file="frontend/api.ts", line=1, source="name: string;")}
    )
    be_schema = SchemaModel(
        name="UserIn",
        file="backend/main.py",
        line=2,
        source="class UserIn(BaseModel):",
        fields={
            "name": SchemaField(name="name", type_name="str", is_required=True, file="backend/main.py", line=3, source="name: str"),
            "email": SchemaField(name="email", type_name="EmailStr", is_required=True, file="backend/main.py", line=4, source="email: EmailStr"),
        }
    )
    calls = [ApiCall(method="POST", path="/api/users", file="frontend/api.ts", line=5, source="fetch('/api/users', { ... })", request_schema=fe_schema)]
    routes = [ApiRoute(method="POST", path="/api/users", file="backend/main.py", line=10, source="@app.post('/api/users')", request_schema=be_schema)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API005" for f in findings)
    f = next(f for f in findings if f.rule_id == "API005")
    assert "missing required field 'email'" in f.message
    assert f.details and f.details["field"] == "email"


def test_rule_api006_request_field_type_mismatch():
    fe_schema = SchemaModel(
        name="UpdateReq",
        file="frontend/api.ts",
        line=1,
        source="interface UpdateReq { age: string; }",
        fields={"age": SchemaField(name="age", type_name="string", is_required=True, file="frontend/api.ts", line=2, source="age: string;")}
    )
    be_schema = SchemaModel(
        name="UserUpdate",
        file="backend/main.py",
        line=2,
        source="class UserUpdate(BaseModel):",
        fields={"age": SchemaField(name="age", type_name="int", is_required=True, file="backend/main.py", line=3, source="age: int")}
    )
    calls = [ApiCall(method="PUT", path="/api/users", file="frontend/api.ts", line=5, source="fetch('/api/users', { ... })", request_schema=fe_schema)]
    routes = [ApiRoute(method="PUT", path="/api/users", file="backend/main.py", line=10, source="@app.put('/api/users')", request_schema=be_schema)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API006" for f in findings)
    f = next(f for f in findings if f.rule_id == "API006")
    assert "frontend sends 'string', but backend model 'UserUpdate' expects 'int'" in f.message


def test_rule_api007_response_missing_expected_field():
    fe_schema = SchemaModel(
        name="UserResponse",
        file="frontend/api.ts",
        line=1,
        source="interface UserResponse { id: number; username: string; }",
        fields={
            "id": SchemaField(name="id", type_name="number", is_required=True, file="frontend/api.ts", line=2, source="id: number;"),
            "username": SchemaField(name="username", type_name="string", is_required=True, file="frontend/api.ts", line=3, source="username: string;"),
        }
    )
    be_schema = SchemaModel(
        name="UserOut",
        file="backend/main.py",
        line=2,
        source="class UserOut(BaseModel):",
        fields={"id": SchemaField(name="id", type_name="int", is_required=True, file="backend/main.py", line=3, source="id: int")}
    )
    calls = [ApiCall(method="GET", path="/api/me", file="frontend/api.ts", line=5, source="fetch('/api/me')", response_schema=fe_schema)]
    routes = [ApiRoute(method="GET", path="/api/me", file="backend/main.py", line=10, source="@app.get('/api/me')", response_schema=be_schema)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API007" for f in findings)
    f = next(f for f in findings if f.rule_id == "API007")
    assert f.title == "Response payload missing expected field"
    assert "response field 'username'" in f.message


def test_rule_api008_response_field_type_mismatch():
    fe_schema = SchemaModel(
        name="ProfileOut",
        file="frontend/api.ts",
        line=1,
        source="interface ProfileOut { is_active: boolean; }",
        fields={"is_active": SchemaField(name="is_active", type_name="boolean", is_required=True, file="frontend/api.ts", line=2, source="is_active: boolean;")}
    )
    be_schema = SchemaModel(
        name="ProfileModel",
        file="backend/main.py",
        line=2,
        source="class ProfileModel(BaseModel):",
        fields={"is_active": SchemaField(name="is_active", type_name="int", is_required=True, file="backend/main.py", line=3, source="is_active: int")}
    )
    calls = [ApiCall(method="GET", path="/api/profile", file="frontend/api.ts", line=5, source="fetch('/api/profile')", response_schema=fe_schema)]
    routes = [ApiRoute(method="GET", path="/api/profile", file="backend/main.py", line=10, source="@app.get('/api/profile')", response_schema=be_schema)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API008" for f in findings)
    f = next(f for f in findings if f.rule_id == "API008")
    assert "expects 'boolean', but backend model 'ProfileModel' returns 'int'" in f.message


def test_rule_api009_optionality_and_nullability_mismatch():
    # Request optionality mismatch
    fe_req = SchemaModel(
        name="Req",
        file="frontend/api.ts",
        line=1,
        source="",
        fields={"tag": SchemaField(name="tag", type_name="string | undefined", is_required=False, file="frontend/api.ts", line=2, source="tag?: string;")}
    )
    be_req = SchemaModel(
        name="BeReq",
        file="backend/main.py",
        line=1,
        source="",
        fields={"tag": SchemaField(name="tag", type_name="str", is_required=True, file="backend/main.py", line=2, source="tag: str")}
    )
    calls = [ApiCall(method="POST", path="/api/test", file="frontend/api.ts", line=5, source="", request_schema=fe_req)]
    routes = [ApiRoute(method="POST", path="/api/test", file="backend/main.py", line=5, source="", request_schema=be_req)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API009" and "optional in frontend" in f.message for f in findings)

    # Response nullability mismatch
    fe_res = SchemaModel(
        name="Res",
        file="frontend/api.ts",
        line=1,
        source="",
        fields={"nickname": SchemaField(name="nickname", type_name="string", is_required=True, file="frontend/api.ts", line=2, source="nickname: string;")}
    )
    be_res = SchemaModel(
        name="BeRes",
        file="backend/main.py",
        line=1,
        source="",
        fields={"nickname": SchemaField(name="nickname", type_name="Optional[str]", is_required=False, file="backend/main.py", line=2, source="nickname: Optional[str] = None")}
    )
    calls2 = [ApiCall(method="GET", path="/api/test", file="frontend/api.ts", line=5, source="", response_schema=fe_res)]
    routes2 = [ApiRoute(method="GET", path="/api/test", file="backend/main.py", line=5, source="", response_schema=be_res)]
    findings2 = analyze(calls2, routes2)
    assert any(f.rule_id == "API009" and "null/omitted in backend" in f.message for f in findings2)


def test_rule_api010_duplicate_backend_routes():
    routes = [
        ApiRoute(method="GET", path="/api/items", file="backend/routes_a.py", line=5, source="@app.get('/api/items')"),
        ApiRoute(method="GET", path="/api/items", file="backend/routes_b.py", line=12, source="@app.get('/api/items')"),
    ]
    findings = analyze([], routes)
    assert any(f.rule_id == "API010" for f in findings)
    f = next(f for f in findings if f.rule_id == "API010")
    assert f.severity == "medium"
    assert "2 duplicate route handlers" in f.message
    assert len(f.evidence) == 2


def test_valid_matching_contract_produces_zero_findings():
    fe_req = SchemaModel(
        name="LoginReq",
        file="frontend/api.ts",
        line=1,
        source="",
        fields={
            "email": SchemaField(name="email", type_name="string", is_required=True, file="frontend/api.ts", line=2, source="email: string;"),
            "password": SchemaField(name="password", type_name="string", is_required=True, file="frontend/api.ts", line=3, source="password: string;"),
        }
    )
    be_req = SchemaModel(
        name="LoginIn",
        file="backend/main.py",
        line=1,
        source="",
        fields={
            "email": SchemaField(name="email", type_name="EmailStr", is_required=True, file="backend/main.py", line=2, source="email: EmailStr"),
            "password": SchemaField(name="password", type_name="str", is_required=True, file="backend/main.py", line=3, source="password: str"),
        }
    )
    fe_res = SchemaModel(
        name="LoginRes",
        file="frontend/api.ts",
        line=5,
        source="",
        fields={
            "token": SchemaField(name="token", type_name="string", is_required=True, file="frontend/api.ts", line=6, source="token: string;"),
            "expires_in": SchemaField(name="expires_in", type_name="number", is_required=True, file="frontend/api.ts", line=7, source="expires_in: number;"),
        }
    )
    be_res = SchemaModel(
        name="TokenOut",
        file="backend/main.py",
        line=5,
        source="",
        fields={
            "token": SchemaField(name="token", type_name="str", is_required=True, file="backend/main.py", line=6, source="token: str"),
            "expires_in": SchemaField(name="expires_in", type_name="int", is_required=True, file="backend/main.py", line=7, source="expires_in: int"),
        }
    )
    calls = [ApiCall(method="POST", path="/api/login", file="frontend/api.ts", line=10, source="fetch('/api/login')", request_schema=fe_req, response_schema=fe_res)]
    routes = [ApiRoute(method="POST", path="/api/login", file="backend/main.py", line=10, source="@app.post('/api/login')", request_schema=be_req, response_schema=be_res)]
    findings = analyze(calls, routes)
    assert len(findings) == 0, f"Expected 0 findings for valid contract, got: {findings}"


def test_nested_schemas_comparison():
    # Nested field type mismatch: bio is string vs int
    fe_nested = {
        "bio": SchemaField(name="bio", type_name="string", is_required=True, file="frontend/api.ts", line=2, source="bio: string;"),
    }
    be_nested = {
        "bio": SchemaField(name="bio", type_name="int", is_required=True, file="backend/main.py", line=2, source="bio: int"),
    }
    fe_req = SchemaModel(
        name="ProfileReq",
        file="frontend/api.ts",
        line=1,
        source="",
        fields={
            "profile": SchemaField(name="profile", type_name="ProfileData", is_required=True, nested_fields=fe_nested, file="frontend/api.ts", line=3, source="profile: ProfileData;")
        }
    )
    be_req = SchemaModel(
        name="ProfileIn",
        file="backend/main.py",
        line=1,
        source="",
        fields={
            "profile": SchemaField(name="profile", type_name="ProfileData", is_required=True, nested_fields=be_nested, file="backend/main.py", line=3, source="profile: ProfileData")
        }
    )
    calls = [ApiCall(method="POST", path="/api/profile", file="frontend/api.ts", line=10, source="", request_schema=fe_req)]
    routes = [ApiRoute(method="POST", path="/api/profile", file="backend/main.py", line=10, source="", request_schema=be_req)]
    findings = analyze(calls, routes)
    assert any(f.rule_id == "API006" and "profile.bio" in f.message for f in findings)


def test_optional_fields_matching():
    fe_schema = SchemaModel(
        name="OptionalReq",
        file="frontend/api.ts",
        line=1,
        source="",
        fields={
            "description": SchemaField(name="description", type_name="string | undefined", is_required=False, file="frontend/api.ts", line=2, source="description?: string;"),
        }
    )
    be_schema = SchemaModel(
        name="OptionalIn",
        file="backend/main.py",
        line=1,
        source="",
        fields={
            "description": SchemaField(name="description", type_name="Optional[str]", is_required=False, file="backend/main.py", line=2, source="description: Optional[str] = None"),
        }
    )
    calls = [ApiCall(method="POST", path="/api/optional", file="frontend/api.ts", line=10, source="", request_schema=fe_schema)]
    routes = [ApiRoute(method="POST", path="/api/optional", file="backend/main.py", line=10, source="", request_schema=be_schema)]
    findings = analyze(calls, routes)
    assert len(findings) == 0


def test_unsupported_and_dynamic_syntax(tmp_path: Path):
    fe_dir = tmp_path / "frontend" / "src"
    be_dir = tmp_path / "backend"
    fe_dir.mkdir(parents=True)
    be_dir.mkdir(parents=True)

    # Malformed python file
    (be_dir / "bad_syntax.py").write_text("def broken_func(:\n pass\n", encoding="utf-8")
    # Valid route in another file
    (be_dir / "good.py").write_text("from fastapi import FastAPI\napp = FastAPI()\n@app.get('/api/valid')\ndef valid(): pass\n", encoding="utf-8")

    # Malformed JS / TS file and dynamic fetch
    (fe_dir / "dynamic.ts").write_text("fetch(someDynamicUrlVariable, { method: 'GET' });\nconst bad = {;", encoding="utf-8")
    (fe_dir / "valid.ts").write_text("fetch('/api/valid', { method: 'GET' });", encoding="utf-8")

    res = scan_project(str(tmp_path))
    assert res["frontend_calls"] >= 1
    assert res["backend_routes"] >= 1
    # Valid call matches valid route with zero findings
    assert len(res["findings"]) == 0


def test_demo_fixture_scan():
    root = Path("./fixtures/demo-project").resolve()
    res = scan_project(str(root))
    rule_ids = {f["rule_id"] for f in res["findings"]}
    # Check that intentional defects are detected
    assert "API001" in rule_ids, "Should detect missing route POST /api/invoices"
    assert "API003" in rule_ids, "Should detect path param name mismatch userId vs user_id"
    assert "API005" in rule_ids, "Should detect missing required field total_cents/items"
    # Verify that valid route (/api/health) did NOT produce any findings
    for finding in res["findings"]:
        assert "/api/health" not in finding["message"]


def test_rule_api011_missing_required_query_param():
    calls = [ApiCall(method="GET", path="/api/items", file="frontend/api.ts", line=5, source="fetch('/api/items')")]
    routes = [ApiRoute(
        method="GET",
        path="/api/items",
        file="backend/main.py",
        line=10,
        source="@app.get('/api/items')",
        required_query_params=["category"],
    )]
    findings = analyze(calls, routes)
    api011 = [f for f in findings if f.rule_id == "API011"]
    assert len(api011) == 1
    assert "category" in api011[0].message
    assert api011[0].severity == "medium"

    calls_ok = [ApiCall(method="GET", path="/api/items?category=books", file="frontend/api.ts", line=5, source="fetch('/api/items?category=books')")]
    findings_ok = analyze(calls_ok, routes)
    assert not any(f.rule_id == "API011" for f in findings_ok)


def test_rule_api012_missing_auth_header():
    calls = [ApiCall(method="GET", path="/api/secure/profile", file="frontend/api.ts", line=8, source="fetch('/api/secure/profile')")]
    routes = [ApiRoute(
        method="GET",
        path="/api/secure/profile",
        file="backend/main.py",
        line=15,
        source="@app.get('/api/secure/profile')",
        is_authenticated=True,
    )]
    findings = analyze(calls, routes)
    api012 = [f for f in findings if f.rule_id == "API012"]
    assert len(api012) == 1
    assert "authentication" in api012[0].message.lower()
    assert api012[0].severity == "high"

    calls_auth = [ApiCall(method="GET", path="/api/secure/profile", file="frontend/api.ts", line=8, source="fetch('/api/secure/profile', { headers: { Authorization: token } })", has_auth_header=True)]
    findings_auth = analyze(calls_auth, routes)
    assert not any(f.rule_id == "API012" for f in findings_auth)
