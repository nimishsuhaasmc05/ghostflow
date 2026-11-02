"""Tests for GhostFlow Independent Verification Engine.

Validates before/after transition analysis, classification into verified resolved,
possibly resolved, still present, newly introduced, risk score calculation,
and external claims independence.
"""

from __future__ import annotations

import pytest
from ghostflow.models import Evidence, Finding, IdentityChange
from ghostflow.verification import verify_scan_transition


def _make_finding(
    fid: str,
    rule_id: str,
    severity: str = "high",
    is_dynamic: bool = False,
    file: str = "src/api.ts",
    line: int = 10,
) -> Finding:
    return Finding(
        id=fid,
        rule_id=rule_id,
        title=f"Sample defect {rule_id}",
        severity=severity,
        confidence=0.9,
        message="Defect message",
        recommendation="Fix recommendation",
        evidence=[Evidence(role="frontend", file=file, line=line, source="test()")],
        details={"is_dynamic": is_dynamic} if is_dynamic else {},
    )


def test_verified_resolved_deterministic_rule():
    """Conclusive resolution for deterministic AST rules (e.g. API001)."""
    f1 = _make_finding("f1", "API001", severity="high")
    before = [f1]
    after = []

    report = verify_scan_transition(before, after)

    assert report.verdict == "improved"
    assert len(report.verified_resolved) == 1
    assert report.verified_resolved[0].finding_id == "f1"
    assert report.verified_resolved[0].verification_status == "verified_resolved"
    assert "conclusively resolved" in report.verified_resolved[0].verification_note
    assert report.risk_delta == -10  # Reduced risk score by 10 (1 high finding resolved)


def test_possibly_resolved_heuristic_or_dynamic_rule():
    """Resolution of dynamic or heuristic finding categorized as possibly resolved."""
    f_dynamic = _make_finding("f_dyn", "API002", severity="medium", is_dynamic=True)
    f_prefix = _make_finding("f_pref", "INT001", severity="medium")
    before = [f_dynamic, f_prefix]
    after = []

    report = verify_scan_transition(before, after)

    assert report.verdict == "improved"
    assert len(report.possibly_resolved) == 2
    assert any(f.finding_id == "f_dyn" for f in report.possibly_resolved)
    assert any(f.finding_id == "f_pref" for f in report.possibly_resolved)


def test_still_present_and_semantic_shift():
    """Detect still present findings including semantic shift."""
    f1 = _make_finding("f1", "API001", severity="high")
    f2 = _make_finding("f2", "API002", severity="medium")
    f2_shifted = _make_finding("f2_new", "API002", severity="medium")

    before = [f1, f2]
    after = [f1, f2_shifted]
    identity_changes = [
        IdentityChange(
            old_id="f2",
            new_id="f2_new",
            rule_id="API002",
            reason="Renamed param",
        )
    ]

    report = verify_scan_transition(before, after, identity_changes=identity_changes)

    assert report.verdict == "unchanged"
    assert len(report.still_present) == 2
    assert any(f.finding_id == "f1" for f in report.still_present)
    assert any(f.finding_id == "f2_new" for f in report.still_present)


def test_newly_introduced_regression():
    """Detect regressions introduced in new scan."""
    f_orig = _make_finding("f_orig", "API001", severity="low")
    f_regress = _make_finding("f_new", "DB001", severity="high")

    before = [f_orig]
    after = [f_orig, f_regress]

    report = verify_scan_transition(before, after)

    assert report.verdict == "regressed"
    assert len(report.newly_introduced) == 1
    assert report.newly_introduced[0].finding_id == "f_new"
    assert report.risk_delta == 10  # High finding added (+10)


def test_mixed_verdict():
    """Handle both resolutions and regressions in the same change."""
    f1 = _make_finding("f1", "API001", severity="high")
    f_new = _make_finding("f_new", "API004", severity="medium")

    before = [f1]
    after = [f_new]

    report = verify_scan_transition(before, after)

    assert report.verdict == "mixed"
    assert len(report.verified_resolved) == 1
    assert len(report.newly_introduced) == 1
    assert report.risk_delta == -5  # (-10 from high + 5 from medium = -5)
