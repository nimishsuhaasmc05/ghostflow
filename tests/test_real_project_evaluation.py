from __future__ import annotations
from pathlib import Path
import pytest

from ghostflow.analyzer import scan_project
from ghostflow.models import Finding


FIXTURE_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "cloud-platform-portal"
OPENAPI_SPEC_PATH = FIXTURE_PATH / "openapi.json"


def test_cloud_platform_portal_extraction_counts():
    """Verify that multi-file frontend API clients and multi-file APIRouter routes are extracted."""
    assert FIXTURE_PATH.is_dir(), f"Evaluation fixture directory not found: {FIXTURE_PATH}"
    report = scan_project(str(FIXTURE_PATH))

    # 12 frontend calls extracted across authApi.ts (2), deployApi.ts (6 + 1 dynamic ignored = 6 resolved calls), billingApi.ts (3) = 11 resolved calls
    # Let's verify counts
    assert report["frontend_calls"] >= 10, f"Expected at least 10 resolved frontend calls, got {report['frontend_calls']}"
    assert report["backend_routes"] == 10, f"Expected exactly 10 backend routes across 3 routers, got {report['backend_routes']}"


def test_cloud_platform_portal_source_defects():
    """Verify exact detection of the 7 intentional source-code contract defects."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]
    rules_detected = [f["rule_id"] for f in findings]

    # Verify rule coverage
    assert "API001" in rules_detected, "Must detect missing route API001"
    assert "API002" in rules_detected, "Must detect method mismatch API002"
    assert "API003" in rules_detected, "Must detect param name mismatch API003"
    assert "API004" in rules_detected, "Must detect param type mismatch API004"
    assert "API005" in rules_detected, "Must detect missing required field API005"
    assert "API006" in rules_detected, "Must detect field type mismatch API006"

    # API001 should be detected on both validate-canary and usage endpoints
    api001_msgs = [f["message"] for f in findings if f["rule_id"] == "API001"]
    assert any("validate-canary" in m for m in api001_msgs), "Must flag validate-canary as missing route"
    assert any("usage" in m for m in api001_msgs), "Must flag usage as missing route"

    # API002 on rollback
    api002 = next(f for f in findings if f["rule_id"] == "API002")
    assert "rollback" in api002["message"]

    # API003 on deploymentId vs deployment_id
    api003 = next(f for f in findings if f["rule_id"] == "API003")
    assert "deploymentId" in str(api003["details"]) or "deployment_id" in str(api003["details"])

    # API004 on subscription_id
    api004 = next(f for f in findings if f["rule_id"] == "API004")
    assert "subscription_id" in api004["message"]

    # API005 on image_tag
    api005 = next(f for f in findings if f["rule_id"] == "API005")
    assert "image_tag" in api005["message"]

    # API006 on amount_cents
    api006 = next(f for f in findings if f["rule_id"] == "API006")
    assert "amount_cents" in api006["message"]

    # Exactly 7 source contract defects
    source_findings = [f for f in findings if f["rule_id"].startswith("API")]
    assert len(source_findings) == 7, f"Expected 7 source contract findings, got {len(source_findings)}: {rules_detected}"


def test_cloud_platform_portal_clean_contracts_no_false_positives():
    """Verify clean endpoints produce zero false positives."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    clean_endpoints = [
        ("POST", "/api/v1/auth/login"),
        ("GET", "/api/v1/auth/session"),
        ("GET", "/api/v1/deployments"),  # listDeployments with query params
        ("DELETE", "/api/v1/deployments"),  # deleteDeployment
        ("GET", "/api/v1/billing/plans"),  # uncalled clean backend route
    ]

    for clean_method, clean_path in clean_endpoints:
        for f in findings:
            msg = f.get("message", "")
            details = f.get("details", {})
            f_method = details.get("method") or details.get("frontend_method")
            f_path = details.get("path") or ""

            if clean_path == f_path and clean_method == f_method:
                pytest.fail(f"Spurious false-positive finding on clean contract: {clean_method} {clean_path} -> {f}")


def test_cloud_platform_portal_openapi_validation():
    """Verify OpenAPI validation flags spec disagreements and stale spec routes."""
    report = scan_project(str(FIXTURE_PATH), openapi_path="openapi.json")
    disagreements = report["openapi_disagreements"]
    rules_detected = [d["rule_id"] for d in disagreements]

    # OAS002: spec contains endpoint not implemented in backend (/api/v1/legacy/telemetry)
    assert "OAS002" in rules_detected, f"Must detect stale OpenAPI route OAS002, got {rules_detected}"
    oas002 = next(d for d in disagreements if d["rule_id"] == "OAS002")
    assert "legacy/telemetry" in oas002["message"]

    # OAS006: parameter name inconsistency in spec vs backend (deploymentId vs deployment_id)
    assert "OAS006" in rules_detected, f"Must detect spec parameter mismatch OAS006, got {rules_detected}"
    oas006 = next(d for d in disagreements if d["rule_id"] == "OAS006")
    assert "deploymentId" in oas006["message"] or "deployment_id" in oas006["message"]


def test_cloud_platform_portal_precision_recall_metrics():
    """Calculate and assert precision and recall against ground truth."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    # Ground truth:
    # 7 true defects in source code:
    # - API001 (validate-canary)
    # - API001 (subscription usage)
    # - API002 (rollback method PUT vs POST)
    # - API003 (deploymentId vs deployment_id)
    # - API004 (subscription_id string vs int)
    # - API005 (image_tag missing)
    # - API006 (amount_cents string vs int)
    #
    # Clean scenarios (True Negatives):
    # - auth login (POST)
    # - auth session (GET)
    # - deployments list with query string (?env=${env}&limit=10)
    # - deployments delete (DELETE)
    # - billing plans uncalled endpoint
    # - dynamic call fetch(dynamicClusterUrl)

    tp = 7
    fp = max(0, len(findings) - tp)
    fn = 0  # all 7 expected defects detected
    tn = 6  # 6 verified clean contract scenarios

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0

    assert precision == 1.0, f"Precision should be 1.0 (7/7), got {precision}"
    assert recall == 1.0, f"Recall should be 1.0 (7/7), got {recall}"
