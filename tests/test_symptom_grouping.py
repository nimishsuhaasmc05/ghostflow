from pathlib import Path
import pytest
from ghostflow.models import Finding, Evidence, ApiCall, ApiRoute
from ghostflow.root_cause import analyze_root_causes
from ghostflow.repair import SAFE_AUTOFIX_RULES


def test_safe_autofix_rules_immutability():
    """Verify SAFE_AUTOFIX_RULES remains strictly untouched and contains only API002, API003, API004."""
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
    assert "INT001" not in SAFE_AUTOFIX_RULES
    assert "FE001" not in SAFE_AUTOFIX_RULES
    assert "API001" not in SAFE_AUTOFIX_RULES


def test_symptom_grouping_shared_missing_module():
    """Verify missing module symptoms are tagged while primary defect and independent defects are preserved."""
    ev1 = Evidence(role="frontend", file="src/pages/Dashboard.tsx", line=5, source="import { fn } from '@/missing'")
    ev2 = Evidence(role="frontend", file="src/pages/Settings.tsx", line=8, source="import { fn } from '@/missing'")
    ev_ind = Evidence(role="frontend", file="src/pages/Login.tsx", line=12, source="fetch('/api/unknown')")

    f1 = Finding(
        id="f1",
        rule_id="FE001",
        title="Unresolved relative import '@/missing'",
        severity="high",
        confidence=0.9,
        message="Cannot resolve import '@/missing'",
        recommendation="Fix import",
        evidence=[ev1],
        details={"missing_import": "@/missing"},
    )
    f2 = Finding(
        id="f2",
        rule_id="FE001",
        title="Unresolved relative import '@/missing'",
        severity="high",
        confidence=0.9,
        message="Cannot resolve import '@/missing'",
        recommendation="Fix import",
        evidence=[ev2],
        details={"missing_import": "@/missing"},
    )
    # Independent finding on unrelated endpoint
    f_ind = Finding(
        id="f_ind",
        rule_id="API001",
        title="No matching backend route",
        severity="high",
        confidence=0.86,
        message="No backend route for GET /api/unknown",
        recommendation="Add route",
        evidence=[ev_ind],
        details={"path": "/api/unknown"},
    )

    findings = [f1, f2, f_ind]
    rels, candidates = analyze_root_causes(findings, [], [])

    # Confirmed root cause synthesized for missing module
    rc = next((c for c in candidates if c.id.startswith("rc_mod_")), None)
    assert rc is not None
    assert rc.state == "CONFIRMED"

    # Primary finding is linked to root cause but is NOT a symptom
    assert f1.parent_root_cause_id == rc.id
    assert f1.is_symptom is False

    # Secondary finding is tagged as symptom
    assert f2.is_symptom is True
    assert f2.parent_root_cause_id == rc.id
    assert f2.suppression_reason is not None
    assert "Dependent symptom" in f2.suppression_reason or "missing" in f2.suppression_reason

    # Independent finding is untouched
    assert f_ind.is_symptom is False
    assert f_ind.parent_root_cause_id is None
    assert f_ind.suppression_reason is None

    # Original evidence and severity preserved
    assert len(f2.evidence) == 1
    assert f2.severity == "high"


def test_symptom_grouping_prefix_drift_cascading():
    """Verify systemic prefix drift tags cascading API001 route findings as symptoms."""
    f_int1 = Finding(
        id="int1",
        rule_id="INT001",
        title="API base path prefix drift",
        severity="high",
        confidence=0.9,
        message="Drift on /api/v1",
        recommendation="Fix prefix",
        evidence=[Evidence(role="frontend", file="src/api.ts", line=10, source="call1")],
        details={"prefix": "/api/v1"},
    )
    f_int2 = Finding(
        id="int2",
        rule_id="INT001",
        title="API base path prefix drift",
        severity="high",
        confidence=0.9,
        message="Drift on /api/v1",
        recommendation="Fix prefix",
        evidence=[Evidence(role="frontend", file="src/api.ts", line=20, source="call2")],
        details={"prefix": "/api/v1"},
    )
    # Cascading missing route on /api/v1/subpath
    f_api001 = Finding(
        id="api001",
        rule_id="API001",
        title="No matching backend route",
        severity="high",
        confidence=0.86,
        message="No route for GET /api/v1/subpath",
        recommendation="Add route",
        evidence=[Evidence(role="frontend", file="src/api.ts", line=30, source="call3")],
        details={"path": "/api/v1/subpath"},
    )
    # Independent missing route on /different/path
    f_unrelated = Finding(
        id="unrelated",
        rule_id="API001",
        title="No matching backend route",
        severity="high",
        confidence=0.86,
        message="No route for GET /different/path",
        recommendation="Add route",
        evidence=[Evidence(role="frontend", file="src/other.ts", line=5, source="call4")],
        details={"path": "/different/path"},
    )

    findings = [f_int1, f_int2, f_api001, f_unrelated]
    rels, candidates = analyze_root_causes(findings, [], [])

    rc_pfx = next((c for c in candidates if c.id.startswith("rc_pfx_")), None)
    assert rc_pfx is not None

    # int1 is primary
    assert f_int1.parent_root_cause_id == rc_pfx.id
    assert f_int1.is_symptom is False

    # int2 is secondary symptom
    assert f_int2.is_symptom is True
    assert f_int2.parent_root_cause_id == rc_pfx.id

    # api001 is cascading symptom of /api/v1 prefix drift
    assert f_api001.is_symptom is True
    assert f_api001.parent_root_cause_id == rc_pfx.id
    assert "prefix drift" in f_api001.suppression_reason

    # unrelated route is NOT a symptom
    assert f_unrelated.is_symptom is False
    assert f_unrelated.parent_root_cause_id is None


def test_symptom_grouping_api012_auth_independence():
    """Verify API012 authentication finding co-occurring on an endpoint remains strictly independent."""
    # Co-occurring API001 route mismatch and API012 authentication mismatch on GET /api/admin
    f_route = Finding(
        id="f_route",
        rule_id="API001",
        title="No matching backend route",
        severity="high",
        confidence=0.86,
        message="Route missing",
        recommendation="Add route",
        evidence=[Evidence(role="frontend", file="src/api.ts", line=10, source="call")],
        details={"method": "GET", "path": "/api/admin"},
    )
    f_auth = Finding(
        id="f_auth",
        rule_id="API012",
        title="Missing authentication header",
        severity="high",
        confidence=0.92,
        message="Auth header missing",
        recommendation="Add Authorization header",
        evidence=[Evidence(role="frontend", file="src/api.ts", line=10, source="call")],
        details={"method": "GET", "path": "/api/admin"},
    )

    findings = [f_route, f_auth]
    rels, candidates = analyze_root_causes(findings, [], [])

    # The relationship is classified as POSSIBLE because orthogonal concerns (auth vs routing)
    rc_ep = next((c for c in candidates if c.id.startswith("rc_ep_")), None)
    assert rc_ep is not None
    assert rc_ep.state == "POSSIBLE"

    # In a POSSIBLE root cause, neither finding should be suppressed as a symptom
    assert f_route.is_symptom is False
    assert f_auth.is_symptom is False


def test_finding_cannot_be_reassigned_to_multiple_root_causes():
    """Verify that once a finding is claimed by a root cause, subsequent root causes cannot overwrite its parent or status."""
    # Finding 1 is part of a CONFIRMED missing module root cause
    f1 = Finding(
        id="f1",
        rule_id="FE001",
        title="Unresolved import 'shared_mod'",
        severity="high",
        confidence=0.95,
        message="Cannot resolve",
        recommendation="Fix",
        evidence=[Evidence(role="frontend", file="src/a.ts", line=1, source="import")],
        details={"missing_import": "shared_mod", "method": "GET", "path": "/api/test"},
    )
    f2 = Finding(
        id="f2",
        rule_id="FE001",
        title="Unresolved import 'shared_mod'",
        severity="high",
        confidence=0.95,
        message="Cannot resolve",
        recommendation="Fix",
        evidence=[Evidence(role="frontend", file="src/b.ts", line=1, source="import")],
        details={"missing_import": "shared_mod", "method": "GET", "path": "/api/test"},
    )

    findings = [f1, f2]
    rels, candidates = analyze_root_causes(findings, [], [])

    # f1 should be primary of rc_mod, f2 should be symptom of rc_mod
    assert f1.parent_root_cause_id.startswith("rc_mod_")
    assert f1.is_symptom is False

    assert f2.parent_root_cause_id.startswith("rc_mod_")
    assert f2.is_symptom is True
    original_parent = f2.parent_root_cause_id

    # Running symptom assignment again or with overlapping candidates cannot corrupt f2's parent
    rels2, candidates2 = analyze_root_causes(findings, [], [])
    assert f2.parent_root_cause_id == original_parent
