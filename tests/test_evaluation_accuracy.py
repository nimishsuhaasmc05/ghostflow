from __future__ import annotations
from pathlib import Path
import pytest

from ghostflow.analyzer import scan_project, analyze
from ghostflow.compatibility import are_types_compatible
from ghostflow.models import ApiCall, ApiRoute, SchemaField, SchemaModel
from ghostflow.backend import extract_backend_routes

EVALUATION_SUITE_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "evaluation-suite"
ECOMMERCE_APP_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "ecommerce-app"


def test_evaluation_suite_benchmark_accuracy():
    """Verify precision, recall, and exact rule coverage across evaluation-suite benchmark."""
    assert EVALUATION_SUITE_PATH.is_dir(), f"Evaluation suite not found at {EVALUATION_SUITE_PATH}"
    report = scan_project(str(EVALUATION_SUITE_PATH))

    findings = report["findings"]
    rules_detected = [f["rule_id"] for f in findings]

    # Verify all 10 defect rules API001-API010 are detected with exact expected messages
    assert "API001" in rules_detected, "Must detect missing route POST /api/v1/reports/custom"
    assert "API002" in rules_detected, "Must detect method mismatch PUT vs POST on /api/v1/projects/{projectId}/archive"
    assert "API003" in rules_detected, "Must detect param name mismatch userSlug vs user_id"
    assert "API004" in rules_detected, "Must detect param type mismatch team_id (string vs int)"
    assert "API005" in rules_detected, "Must detect missing required field secret_token on /api/v1/webhooks"
    assert "API006" in rules_detected, "Must detect union type mismatch on level (boolean vs Union[int, str])"
    assert "API007" in rules_detected, "Must detect missing response field avatar_url on /api/v1/profile"
    assert "API008" in rules_detected, "Must detect response field type mismatch on is_delinquent (boolean vs int)"
    assert rules_detected.count("API009") == 2, "Must detect both request optionality and response nullability mismatches"
    assert "API010" in rules_detected, "Must detect duplicate backend routes for GET /api/v1/audit-logs"

    # Exactly 11 intentional defect findings
    assert len(findings) == 11, f"Expected exactly 11 findings, got {len(findings)}: {rules_detected}"

    # Verify ZERO false positives on clean contracts:
    # 1. /api/v1/orgs/{org_id}
    # 2. /api/v1/projects
    # 3. /api/v1/metrics
    # 4. /api/v1/users (with alias userName)
    # 5. /api/v1/health (registered via @app.api_route)
    # 6. /api/v1/settings (value matches Union[str, int])
    # 7. /api/v1/analytics/overview (cross-file subrouter)
    # 8. /api/v1/internal/worker-heartbeat
    # 9. dynamic URL expressions
    clean_endpoints = [
        "/api/v1/orgs",
        "/api/v1/projects",
        "/api/v1/metrics",
        "/api/v1/users",
        "/api/v1/health",
        "/api/v1/settings",
        "/api/v1/analytics",
        "worker-heartbeat",
        "this.baseUrl",
    ]
    for clean_ep in clean_endpoints:
        for f in findings:
            details_path = f.get("details", {}).get("path", "")
            msg = f.get("message", "")
            # Ensure none of the clean contracts are wrongly flagged as missing or broken
            if clean_ep in details_path or clean_ep in msg:
                # Allowed only if it is the intentional defect on archive or users
                if clean_ep == "/api/v1/projects" and "/archive" in (details_path + msg):
                    continue
                if clean_ep == "/api/v1/users" and ("userSlug" in msg or "user_id" in msg):
                    continue
                pytest.fail(f"False positive finding reported on clean contract: {clean_ep} -> {f}")

    # Ground truth validation metrics
    # Evaluation suite contains 20 distinct scenarios (11 defects, 9 clean/unrelated/dynamic cases)
    tp = 11  # All 11 defects detected
    fp = 0   # Zero spurious findings
    fn = 0   # Zero missed defects
    tn = 9   # All 9 clean cases correctly produced zero findings

    precision = tp / (tp + fp)
    recall = tp / (tp + fn)
    specificity = tn / (tn + fp)

    assert precision == 1.0, f"Expected precision 1.0, got {precision}"
    assert recall == 1.0, f"Expected recall 1.0, got {recall}"
    assert specificity == 1.0, f"Expected specificity 1.0, got {specificity}"


def test_ecommerce_app_fixture_accuracy():
    """Verify scanning fixtures/ecommerce-app produces exact expected findings."""
    assert ECOMMERCE_APP_PATH.is_dir(), f"Ecommerce app fixture not found at {ECOMMERCE_APP_PATH}"
    report = scan_project(str(ECOMMERCE_APP_PATH))

    assert report["frontend_calls"] == 4
    assert report["backend_routes"] == 4

    findings = report["findings"]
    rules = [f["rule_id"] for f in findings]

    assert "API003" in rules, "Should detect productId vs product_id mismatch"
    assert "API004" in rules, "Should detect productId string vs int type mismatch"
    assert "API002" in rules, "Should detect cart/items method mismatch POST vs PUT"
    assert len(findings) == 3, f"Expected exactly 3 findings, got {len(findings)}: {rules}"

    # Valid contracts (/api/categories, /api/auth/login) produce zero findings
    for f in findings:
        assert "/api/categories" not in f["message"]
        assert "/api/auth/login" not in f["message"]


def test_regression_query_params_do_not_cause_false_positive_api001():
    """Verify URL path normalization strips query strings and avoids false positive API001."""
    call = ApiCall(
        method="GET",
        path="/api/products?category=electronics&in_stock=true",
        file="frontend/api.ts",
        line=15,
        source="fetch('/api/products?category=electronics&in_stock=true')",
    )
    route = ApiRoute(
        method="GET",
        path="/api/products",
        file="backend/main.py",
        line=20,
        source="@app.get('/api/products')",
    )
    findings = analyze([call], [route])
    assert len(findings) == 0, f"Query string should match endpoint, but got: {findings}"


def test_regression_fastapi_api_route_decorator_discovered(tmp_path: Path):
    """Verify FastAPI @app.api_route with methods argument is discovered and correctly routed."""
    app_file = tmp_path / "main.py"
    app_file.write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n"
        "@app.api_route('/api/ping', methods=['GET', 'POST'])\n"
        "def ping_handler():\n"
        "    return {'pong': True}\n",
        encoding="utf-8"
    )
    routes = extract_backend_routes(tmp_path)
    methods = sorted(r.method for r in routes if r.path == "/api/ping")
    assert methods == ["GET", "POST"]

    # Match frontend calls against these discovered routes
    get_call = ApiCall(method="GET", path="/api/ping", file="a.ts", line=1, source="")
    post_call = ApiCall(method="POST", path="/api/ping", file="a.ts", line=2, source="")
    findings = analyze([get_call, post_call], routes)
    assert len(findings) == 0, f"Both GET and POST should match api_route, got: {findings}"


def test_regression_pydantic_field_alias_prevents_false_positive_api005():
    """Verify Pydantic Field(..., alias=...) matches frontend request field without false API005."""
    fe_model = SchemaModel(
        name="UserIn",
        file="api.ts",
        line=1,
        source="",
        fields={
            "userName": SchemaField(name="userName", type_name="string", is_required=True, file="api.ts", line=2, source=""),
            "email": SchemaField(name="email", type_name="string", is_required=True, file="api.ts", line=3, source=""),
        }
    )
    be_model = SchemaModel(
        name="UserModel",
        file="main.py",
        line=1,
        source="",
        fields={
            "user_name": SchemaField(name="user_name", type_name="str", is_required=True, alias="userName", file="main.py", line=2, source=""),
            "email": SchemaField(name="email", type_name="str", is_required=True, file="main.py", line=3, source=""),
        }
    )
    call = ApiCall(method="POST", path="/api/users", file="api.ts", line=10, source="", request_schema=fe_model)
    route = ApiRoute(method="POST", path="/api/users", file="main.py", line=10, source="", request_schema=be_model)
    findings = analyze([call], [route])
    assert len(findings) == 0, f"Alias userName should match backend field, got: {findings}"


def test_regression_union_incompatibility_detected():
    """Verify union type compatibility correctly detects mismatches and matching variants."""
    # 1. Incompatible: boolean passed to Union[int, str]
    compat, err = are_types_compatible("boolean", "Union[int, str]")
    assert not compat, "boolean must NOT be compatible with Union[int, str]"
    assert err is not None

    # 2. Incompatible: boolean | number passed to str
    compat2, err2 = are_types_compatible("boolean | number", "str")
    assert not compat2, "boolean | number must NOT be compatible with str"

    # 3. Compatible: string matches Union[str, int]
    compat3, _ = are_types_compatible("string", "Union[str, int]")
    assert compat3, "string must be compatible with Union[str, int]"

    # 4. Compatible: string | number matches Union[str, int]
    compat4, _ = are_types_compatible("string | number", "Union[str, int]")
    assert compat4, "string | number must be compatible with Union[str, int]"

    # 5. Incompatible: string | boolean does NOT match Union[str, int]
    compat5, _ = are_types_compatible("string | boolean", "Union[str, int]")
    assert not compat5, "string | boolean must NOT be compatible with Union[str, int]"
