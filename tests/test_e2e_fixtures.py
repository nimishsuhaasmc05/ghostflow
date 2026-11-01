"""End-to-End Validation Tests for Unfamiliar Project Fixtures (Phase 3.1).

Validates scanner against three distinct full fixtures:
A. React + FastAPI
B. React + Node.js/Express
C. Python Backend Service

Verifies positive detection, false-positive absence on clean files,
correct category assignment, and repair safety invariants.
"""

from __future__ import annotations

from pathlib import Path
import pytest

from ghostflow.analyzer import scan_project
from ghostflow.repair import SAFE_AUTOFIX_RULES, propose_patch, explain_finding
from ghostflow.models import Finding

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"


class TestFixtureAReactFastAPI:
    @pytest.fixture
    def report(self):
        proj = FIXTURES_DIR / "unfamiliar-a-react-fastapi"
        assert proj.is_dir()
        return scan_project(str(proj))

    def test_total_findings_and_call_route_counts(self, report):
        assert report["frontend_calls"] == 4
        assert report["backend_routes"] == 4
        assert len(report["findings"]) == 13

    def test_expected_rule_ids_present(self, report):
        rule_ids = {f["rule_id"] for f in report["findings"]}
        expected = {
            "API001", "API002", "API011", "INT001", "CFG001", "CFG003",
            "FE002", "FE004", "BE002", "BE003", "INT002",
            "BLD001", "BLD002"
        }
        assert rule_ids == expected

    def test_clean_files_produce_no_false_positives(self, report):
        # clean_utils.ts and clean_service.py must never appear in findings
        for f in report["findings"]:
            for ev in f["evidence"]:
                assert "clean_utils" not in ev["file"]
                assert "clean_service" not in ev["file"]

    def test_category_assignment(self, report):
        by_category = {}
        for f in report["findings"]:
            cat = f.get("category", "")
            by_category.setdefault(cat, []).append(f["rule_id"])
        assert "Frontend Diagnostics" in by_category
        assert "Backend Diagnostics" in by_category
        assert "Configuration" in by_category
        assert "Integration" in by_category
        assert "Build & Dependencies" in by_category


class TestFixtureBReactExpress:
    @pytest.fixture
    def report(self):
        proj = FIXTURES_DIR / "unfamiliar-b-react-express"
        assert proj.is_dir()
        return scan_project(str(proj))

    def test_expected_rules_detected(self, report):
        rule_ids = {f["rule_id"] for f in report["findings"]}
        assert rule_ids == {"CFG001", "CFG002", "FE001", "FE003", "BLD001", "BLD003"}

    def test_clean_files_have_no_findings(self, report):
        for f in report["findings"]:
            for ev in f["evidence"]:
                assert "Footer" not in ev["file"]
                assert "valid_math" not in ev["file"]


class TestFixtureCPythonService:
    @pytest.fixture
    def report(self):
        proj = FIXTURES_DIR / "unfamiliar-c-python-service"
        assert proj.is_dir()
        return scan_project(str(proj))

    def test_expected_rules_detected(self, report):
        rule_ids = {f["rule_id"] for f in report["findings"]}
        assert rule_ids == {"API010", "CFG001", "CFG003", "BE001", "BE002", "BE003", "BLD002"}

    def test_clean_pipeline_has_no_findings(self, report):
        for f in report["findings"]:
            for ev in f["evidence"]:
                assert "pipeline.py" not in ev["file"]


class TestRepairSafetyInvariants:
    def test_safety_allowlist_is_exactly_three_rules(self):
        assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})

    def test_all_new_phase3_rules_are_unsupported_for_autofix(self):
        proj = FIXTURES_DIR / "unfamiliar-a-react-fastapi"
        report = scan_project(str(proj))
        for raw in report["findings"]:
            finding = Finding(**raw)
            if finding.rule_id not in ("API002", "API003", "API004"):
                proposal = propose_patch(finding, proj)
                assert proposal.can_autofix is False
                assert proposal.validation_status in ("unsupported", "ambiguous")
