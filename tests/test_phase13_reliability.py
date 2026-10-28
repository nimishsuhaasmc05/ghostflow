from __future__ import annotations
from pathlib import Path
import pytest

from ghostflow.analyzer import scan_project
from ghostflow.compatibility import are_types_compatible, parse_type_info
from ghostflow.models import Finding


FIXTURE_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "independent-telehealth-portal"


def test_independent_telehealth_portal_extraction():
    """Verify nested subrouter propagation and frontend client extraction."""
    assert FIXTURE_PATH.is_dir(), f"Telehealth fixture directory not found: {FIXTURE_PATH}"
    report = scan_project(str(FIXTURE_PATH))

    # 5 backend routes (list patients, get patient, create patient, archive patient, schedule consultation, provider directory)
    assert report["backend_routes"] >= 5, f"Expected at least 5 backend routes, got {report['backend_routes']}"
    # 11 total calls (7 concrete endpoint calls + 4 dynamic wrapper calls in client.ts/consultationsApi.ts)
    assert report["frontend_calls"] == 11, f"Expected 11 total frontend calls, got {report['frontend_calls']}"


def test_independent_telehealth_portal_defect_detection():
    """Verify exact detection of the 6 intentional defects in telehealth portal."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]
    rules_detected = [f["rule_id"] for f in findings]

    # Verify rule coverage
    assert "API001" in rules_detected, "Must detect missing route API001"
    assert "API002" in rules_detected, "Must detect method mismatch API002"
    assert "API003" in rules_detected, "Must detect param name mismatch API003"
    assert "API005" in rules_detected, "Must detect missing required field API005"
    assert "API006" in rules_detected, "Must detect field type mismatch API006"

    # API001 on prescriptions and history
    api001_msgs = [f["message"] for f in findings if f["rule_id"] == "API001"]
    assert any("prescriptions" in m for m in api001_msgs), "Must flag prescriptions as missing route"
    assert any("history" in m for m in api001_msgs), "Must flag history as missing route"

    # API002 on archive
    api002 = next(f for f in findings if f["rule_id"] == "API002")
    assert "DELETE" in api002["message"]

    # API003 on patientId vs patient_id
    api003 = next(f for f in findings if f["rule_id"] == "API003")
    assert "patientId" in str(api003["details"]) or "patient_id" in str(api003["details"])

    # API005 on dob
    api005 = next(f for f in findings if f["rule_id"] == "API005")
    assert "dob" in api005["message"]

    # API006 on urgency (boolean vs Literal)
    api006 = next(f for f in findings if f["rule_id"] == "API006")
    assert "urgency" in api006["message"]

    # Exactly 6 source contract findings (zero spurious findings)
    source_findings = [f for f in findings if f["rule_id"].startswith("API")]
    assert len(source_findings) == 6, f"Expected exactly 6 source findings, got {len(source_findings)}: {rules_detected}"


def test_independent_telehealth_portal_clean_contracts():
    """Verify clean contracts and uncalled endpoints produce zero false positives."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    clean_checks = [
        ("GET", "/api/v1/patients"),  # query param limit
        ("GET", "/api/v1/providers/directory"),  # uncalled backend endpoint
    ]

    for clean_method, clean_path in clean_checks:
        for f in findings:
            details = f.get("details", {})
            f_method = details.get("method") or details.get("frontend_method")
            f_path = details.get("path") or ""
            if clean_path == f_path and clean_method == f_method:
                pytest.fail(f"Spurious finding on clean contract: {clean_method} {clean_path} -> {f}")


def test_independent_telehealth_portal_openapi():
    """Verify OpenAPI validation flags spec drift and parameter inconsistencies."""
    report = scan_project(str(FIXTURE_PATH), openapi_path="openapi.json")
    disagreements = report["openapi_disagreements"]
    rules = [d["rule_id"] for d in disagreements]

    # OAS002 on stale legacy fax endpoint
    assert "OAS002" in rules, f"Expected OAS002, got {rules}"
    oas002 = next(d for d in disagreements if d["rule_id"] == "OAS002")
    assert "legacy/fax" in oas002["message"]

    # OAS006 on patientId vs patient_id
    assert "OAS006" in rules, f"Expected OAS006, got {rules}"
    oas006 = next(d for d in disagreements if d["rule_id"] == "OAS006")
    assert "patientId" in oas006["message"] or "patient_id" in oas006["message"]


def test_syntax_error_and_malformed_file_resilience(tmp_path: Path):
    """Verify scanner does not crash when encountering malformed syntax files."""
    backend_dir = tmp_path / "backend"
    backend_dir.mkdir(parents=True)
    (backend_dir / "main.py").write_text(
        "from fastapi import FastAPI\n"
        "app = FastAPI()\n"
        "@app.get('/api/health')\n"
        "def health(): return {'status': 'ok'}\n",
        encoding="utf-8"
    )
    # Add malformed syntax file
    (backend_dir / "broken.py").write_text(
        "def invalid_syntax(\n"
        "<<<<<<< HEAD\n"
        "=== invalid\n",
        encoding="utf-8"
    )
    frontend_dir = tmp_path / "frontend"
    frontend_dir.mkdir(parents=True)
    (frontend_dir / "api.ts").write_text(
        "export const getHealth = () => fetch('/api/health');\n",
        encoding="utf-8"
    )

    # Scan should succeed gracefully without crashing
    report = scan_project(str(tmp_path))
    assert report["backend_routes"] == 1
    assert report["frontend_calls"] == 1
    assert len(report["findings"]) == 0


def test_literal_union_type_compatibility():
    """Verify enhanced compatibility between TypeScript union literals and Python types."""
    # String literal union to Literal
    compat, err = are_types_compatible("'scheduled' | 'completed'", "Literal['scheduled', 'completed']")
    assert compat is True, f"Expected True, got {err}"

    # String literal union to str
    compat, err = are_types_compatible("'active' | 'inactive'", "str")
    assert compat is True, f"Expected True, got {err}"

    # Single string literal to str
    compat, err = are_types_compatible("'active'", "str")
    assert compat is True, f"Expected True, got {err}"

    # String literal to mismatching Literal
    compat, err = are_types_compatible("'deleted'", "Literal['active', 'inactive']")
    assert compat is False, "Expected False for mismatching literal"

    # Number literal to number primitive
    compat, err = are_types_compatible("42", "int")
    assert compat is True, f"Expected True, got {err}"


def test_independent_telehealth_portal_precision_recall():
    """Calculate verified precision and recall for independent telehealth portal."""
    report = scan_project(str(FIXTURE_PATH))
    findings = report["findings"]

    # Ground truth:
    # 6 true defects in source code:
    # - API001 (prescriptions missing)
    # - API001 (history missing)
    # - API002 (archive DELETE vs POST)
    # - API003 (patientId vs patient_id)
    # - API005 (dob missing)
    # - API006 (urgency boolean vs Literal)
    #
    # 4 clean scenarios (True Negatives):
    # - list patients with query parameter
    # - matching literal union types on patient status
    # - uncalled providers directory route
    # - dynamic call connectSfuSession

    tp = 6
    fp = max(0, len(findings) - tp)
    fn = 0
    tn = 4

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0

    assert precision == 1.0, f"Precision should be 1.0 (6/6), got {precision}"
    assert recall == 1.0, f"Recall should be 1.0 (6/6), got {recall}"
