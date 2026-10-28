import json
import sqlite3
from pathlib import Path
import pytest
from ghostflow.models import ScanReport, Finding, Evidence
from ghostflow.history import (
    save_scan,
    list_scans,
    get_scan,
    delete_scan,
    init_history_db,
    compare_reports,
    compare_historical_scans,
    SCAN_ID_RE,
)



def _make_dummy_report(project_path: str = "/workspace/dummy", findings_count: int = 2) -> ScanReport:
    findings = []
    for i in range(findings_count):
        severity = "high" if i == 0 else "medium"
        findings.append(
            Finding(
                id=f"f{i+1}",
                rule_id=f"API00{i+1}",
                title=f"Sample finding {i+1}",
                severity=severity,
                confidence=0.9,
                message=f"Test message {i+1}",
                recommendation="Fix it",
                evidence=[Evidence(role="frontend", file="src/api.ts", line=10, source="fetch('/api')")],
            )
        )
    return ScanReport(
        project_path=project_path,
        frontend_calls=2,
        backend_routes=2,
        findings=findings,
    )


def test_save_and_retrieve_scan(tmp_path: Path):
    db_file = tmp_path / "test_history.db"
    report = _make_dummy_report()

    summary = save_scan(report, db_path=db_file)
    assert summary.scan_id.startswith("scan_")
    assert summary.findings_count == 2
    assert summary.high_count == 1
    assert summary.medium_count == 1
    assert summary.low_count == 0
    assert summary.project_path == "/workspace/dummy"

    # Retrieve scan detail
    detail = get_scan(summary.scan_id, db_path=db_file)
    assert detail is not None
    assert detail.scan_id == summary.scan_id
    assert detail.project_path == "/workspace/dummy"
    assert detail.findings_count == 2
    assert len(detail.report.findings) == 2
    assert detail.report.findings[0].id == "f1"
    assert detail.report.scan_id == summary.scan_id


def test_list_scans_newest_first(tmp_path: Path):
    db_file = tmp_path / "test_history.db"

    # Save 3 scans with distinct timestamps
    report_a = _make_dummy_report("/proj/a", findings_count=1)
    report_b = _make_dummy_report("/proj/b", findings_count=3)
    report_c = _make_dummy_report("/proj/a", findings_count=0)

    save_scan(report_a, db_path=db_file, scan_id="scan_20261027_000001_aaaa", timestamp="2026-10-27T10:00:00Z")
    save_scan(report_b, db_path=db_file, scan_id="scan_20261027_000002_bbbb", timestamp="2026-10-27T11:00:00Z")
    save_scan(report_c, db_path=db_file, scan_id="scan_20261027_000003_cccc", timestamp="2026-10-27T12:00:00Z")

    all_scans = list_scans(db_path=db_file)
    assert len(all_scans) == 3
    # Newest first
    assert all_scans[0].scan_id == "scan_20261027_000003_cccc"
    assert all_scans[1].scan_id == "scan_20261027_000002_bbbb"
    assert all_scans[2].scan_id == "scan_20261027_000001_aaaa"

    # Filter by project_path
    proj_a_scans = list_scans(db_path=db_file, project_path="/proj/a")
    assert len(proj_a_scans) == 2
    assert proj_a_scans[0].scan_id == "scan_20261027_000003_cccc"
    assert proj_a_scans[1].scan_id == "scan_20261027_000001_aaaa"


def test_delete_scan(tmp_path: Path):
    db_file = tmp_path / "test_history.db"
    report = _make_dummy_report()
    summary = save_scan(report, db_path=db_file)

    assert get_scan(summary.scan_id, db_path=db_file) is not None

    # Delete
    deleted = delete_scan(summary.scan_id, db_path=db_file)
    assert deleted is True

    # Retrieve after deletion
    assert get_scan(summary.scan_id, db_path=db_file) is None

    # Delete non-existent ID
    deleted_again = delete_scan(summary.scan_id, db_path=db_file)
    assert deleted_again is False


def test_invalid_scan_ids(tmp_path: Path):
    db_file = tmp_path / "test_history.db"

    # Short ID
    with pytest.raises(ValueError, match="Invalid scan ID"):
        get_scan("short", db_path=db_file)

    # Path traversal attempt
    with pytest.raises(ValueError, match="Invalid scan ID"):
        get_scan("../../../etc/passwd", db_path=db_file)

    # Malformed characters
    with pytest.raises(ValueError, match="Invalid scan ID"):
        delete_scan("scan; DROP TABLE scan_history;--", db_path=db_file)


def test_persistence_across_reconnect(tmp_path: Path):
    db_file = tmp_path / "persistent.db"

    report = _make_dummy_report("/proj/persistent", findings_count=4)
    summary = save_scan(report, db_path=db_file)

    # Explicitly connect with new raw sqlite3 connection to simulate application restart
    conn = sqlite3.connect(str(db_file))
    cur = conn.cursor()
    cur.execute("SELECT count(*) FROM scan_history")
    count = cur.fetchone()[0]
    conn.close()

    assert count == 1

    # Re-read through get_scan
    reloaded = get_scan(summary.scan_id, db_path=db_file)
    assert reloaded is not None
    assert reloaded.findings_count == 4
    assert len(reloaded.report.findings) == 4


def test_corrupted_json_handling(tmp_path: Path):
    db_file = tmp_path / "corrupt.db"
    conn = init_history_db(db_file)
    with conn:
        conn.execute(
            """
            INSERT INTO scan_history (
                scan_id, timestamp, project_path, frontend_calls, backend_routes,
                findings_count, high_count, medium_count, low_count, schema_version, report_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            ("scan_corrupted_001", "2026-10-27T10:00:00Z", "/p", 1, 1, 1, 1, 0, 0, 1, "{invalid json content"),
        )
    conn.close()

    with pytest.raises(ValueError, match="Corrupted scan report JSON"):
        get_scan("scan_corrupted_001", db_path=db_file)


def test_compare_reports_identical():
    report_a = _make_dummy_report(project_path="/proj/demo", findings_count=2)
    report_b = _make_dummy_report(project_path="/proj/demo", findings_count=2)

    res = compare_reports(
        older_report=report_a,
        newer_report=report_b,
        older_scan_id="scan_older_0001",
        newer_scan_id="scan_newer_0002",
        older_timestamp="2026-10-27T10:00:00Z",
        newer_timestamp="2026-10-27T11:00:00Z",
    )

    assert res.older_scan_id == "scan_older_0001"
    assert res.newer_scan_id == "scan_newer_0002"
    assert res.different_projects is False
    assert res.older_findings_count == 2
    assert res.newer_findings_count == 2
    assert res.resolved_count == 0
    assert res.still_existing_count == 2
    assert res.new_count == 0
    assert len(res.resolved_findings) == 0
    assert len(res.still_existing_findings) == 2
    assert len(res.new_findings) == 0
    assert res.older_severity.high == 1
    assert res.older_severity.medium == 1
    assert res.newer_severity.high == 1
    assert res.newer_severity.medium == 1


def test_compare_reports_all_resolved():
    report_older = _make_dummy_report(project_path="/proj/demo", findings_count=3)
    report_newer = _make_dummy_report(project_path="/proj/demo", findings_count=0)

    res = compare_reports(older_report=report_older, newer_report=report_newer)

    assert res.older_findings_count == 3
    assert res.newer_findings_count == 0
    assert res.resolved_count == 3
    assert res.still_existing_count == 0
    assert res.new_count == 0
    assert len(res.resolved_findings) == 3


def test_compare_reports_all_new():
    report_older = _make_dummy_report(project_path="/proj/demo", findings_count=0)
    report_newer = _make_dummy_report(project_path="/proj/demo", findings_count=4)

    res = compare_reports(older_report=report_older, newer_report=report_newer)

    assert res.older_findings_count == 0
    assert res.newer_findings_count == 4
    assert res.resolved_count == 0
    assert res.still_existing_count == 0
    assert res.new_count == 4
    assert len(res.new_findings) == 4


def test_compare_reports_mixture():
    f_shared = Finding(
        id="f_shared",
        rule_id="API001",
        title="Missing route",
        severity="high",
        confidence=0.9,
        message="M1",
        recommendation="R1",
        evidence=[],
    )
    f_resolved = Finding(
        id="f_resolved",
        rule_id="API002",
        title="Method mismatch",
        severity="medium",
        confidence=0.8,
        message="M2",
        recommendation="R2",
        evidence=[],
    )
    f_new = Finding(
        id="f_new",
        rule_id="API005",
        title="Missing field",
        severity="high",
        confidence=0.95,
        message="M3",
        recommendation="R3",
        evidence=[],
    )

    older_report = ScanReport(
        project_path="/proj/demo",
        frontend_calls=2,
        backend_routes=2,
        findings=[f_shared, f_resolved],
    )
    newer_report = ScanReport(
        project_path="/proj/demo",
        frontend_calls=3,
        backend_routes=3,
        findings=[f_shared, f_new],
    )

    res = compare_reports(older_report, newer_report)

    assert res.older_findings_count == 2
    assert res.newer_findings_count == 2
    assert res.resolved_count == 1
    assert res.still_existing_count == 1
    assert res.new_count == 1
    assert [f.id for f in res.resolved_findings] == ["f_resolved"]
    assert [f.id for f in res.still_existing_findings] == ["f_shared"]
    assert [f.id for f in res.new_findings] == ["f_new"]


def test_compare_reports_stable_identity_renamed_id():
    # Finding where ID shifted due to parameter renaming, but underlying contract defect persists
    f_old = Finding(
        id="f_old_id",
        rule_id="API004",
        title="Path parameter type mismatch",
        severity="medium",
        confidence=0.85,
        message="Type mismatch",
        recommendation="Fix type",
        evidence=[],
        details={
            "method": "GET",
            "path": "/api/users/{user_id}",
            "parameter": "user_id",
            "frontend_param": "user_id",
            "backend_param": "user_id",
        },
    )
    f_new = Finding(
        id="f_new_shifted_id",
        rule_id="API004",
        title="Path parameter type mismatch",
        severity="medium",
        confidence=0.85,
        message="Type mismatch",
        recommendation="Fix type",
        evidence=[],
        details={
            "method": "GET",
            "path": "/api/users/{id}",
            "parameter": "user_id",
            "frontend_param": "user_id",
            "backend_param": "user_id",
        },
    )

    older_report = ScanReport(project_path="/p", frontend_calls=1, backend_routes=1, findings=[f_old])
    newer_report = ScanReport(project_path="/p", frontend_calls=1, backend_routes=1, findings=[f_new])

    res = compare_reports(older_report, newer_report)

    assert res.resolved_count == 0
    assert res.new_count == 0
    assert res.still_existing_count == 1
    assert len(res.identity_changes) == 1
    assert res.identity_changes[0].old_id == "f_old_id"
    assert res.identity_changes[0].new_id == "f_new_shifted_id"


def test_compare_reports_empty_reports():
    older_report = ScanReport(project_path="/p", frontend_calls=0, backend_routes=0, findings=[])
    newer_report = ScanReport(project_path="/p", frontend_calls=0, backend_routes=0, findings=[])

    res = compare_reports(older_report, newer_report)

    assert res.older_findings_count == 0
    assert res.newer_findings_count == 0
    assert res.resolved_count == 0
    assert res.still_existing_count == 0
    assert res.new_count == 0


def test_compare_reports_different_projects():
    older_report = _make_dummy_report(project_path="/path/first-repo", findings_count=1)
    newer_report = _make_dummy_report(project_path="/path/second-repo", findings_count=1)

    res = compare_reports(older_report, newer_report)

    assert res.different_projects is True
    assert res.older_project_path == "/path/first-repo"
    assert res.newer_project_path == "/path/second-repo"


def test_compare_historical_scans_db_integration(tmp_path: Path):
    db_file = tmp_path / "comparison_test.db"

    rep1 = _make_dummy_report(project_path="/proj/test", findings_count=2)
    rep2 = _make_dummy_report(project_path="/proj/test", findings_count=1)

    sum1 = save_scan(rep1, db_path=db_file, scan_id="scan_20261027_000101_aaaa", timestamp="2026-10-27T10:00:00Z")
    sum2 = save_scan(rep2, db_path=db_file, scan_id="scan_20261027_000102_bbbb", timestamp="2026-10-27T11:00:00Z")

    # Call comparison
    res = compare_historical_scans(sum1.scan_id, sum2.scan_id, db_path=db_file)
    assert res.older_scan_id == sum1.scan_id
    assert res.newer_scan_id == sum2.scan_id
    assert res.older_findings_count == 2
    assert res.newer_findings_count == 1
    assert res.resolved_count == 1
    assert res.still_existing_count == 1

    # Verify auto-ordering: if passed in reverse order, it swaps them to older vs newer
    res_reversed = compare_historical_scans(sum2.scan_id, sum1.scan_id, db_path=db_file)
    assert res_reversed.older_scan_id == sum1.scan_id
    assert res_reversed.newer_scan_id == sum2.scan_id


def test_compare_historical_scans_missing_or_invalid_id(tmp_path: Path):
    db_file = tmp_path / "comparison_test.db"
    rep = _make_dummy_report()
    sum1 = save_scan(rep, db_path=db_file)

    # Invalid ID format
    with pytest.raises(ValueError, match="Invalid scan ID format"):
        compare_historical_scans("bad_id", sum1.scan_id, db_path=db_file)

    # Missing ID
    with pytest.raises(KeyError, match="not found"):
        compare_historical_scans(sum1.scan_id, "scan_nonexistent_9999", db_path=db_file)

