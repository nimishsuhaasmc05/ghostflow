import os
from pathlib import Path
from fastapi.testclient import TestClient
from backend.api.main import app

client = TestClient(app)


def test_api_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "service": "ghostflow-local-scanner"}


def test_api_scan_demo_project():
    demo_path = str(Path("./fixtures/demo-project").resolve())
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(Path(".").resolve())
    res = client.post("/api/scan", json={"project_path": demo_path})
    assert res.status_code == 200
    data = res.json()
    assert data["frontend_calls"] >= 1
    assert data["backend_routes"] >= 1
    assert len(data["findings"]) >= 3


def test_api_scan_invalid_path():
    invalid_path = str(Path("./fixtures/does_not_exist").resolve())
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(Path(".").resolve())
    res = client.post("/api/scan", json={"project_path": invalid_path})
    assert res.status_code == 400
    assert "not a directory" in res.json()["detail"]


def test_api_scan_forbidden_path():
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(Path("./fixtures/demo-project").resolve())
    forbidden_path = str(Path("..").resolve())
    res = client.post("/api/scan", json={"project_path": forbidden_path})
    assert res.status_code == 403
    assert "outside GHOSTFLOW_ALLOWED_ROOTS" in res.json()["detail"]


def test_api_history_lifecycle(tmp_path: Path, monkeypatch):
    test_db = tmp_path / "api_test_history.db"
    monkeypatch.setenv("GHOSTFLOW_HISTORY_DB", str(test_db))
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(Path(".").resolve()))

    demo_path = str(Path("./fixtures/demo-project").resolve())

    # 1. Initial history is empty
    res = client.get("/api/history")
    assert res.status_code == 200
    assert res.json() == []

    # 2. Scanning automatically persists a scan history entry
    scan_res = client.post("/api/scan", json={"project_path": demo_path})
    assert scan_res.status_code == 200
    scan_data = scan_res.json()
    assert "scan_id" in scan_data
    assert "timestamp" in scan_data
    scan_id = scan_data["scan_id"]

    # 3. List history shows the saved entry
    list_res = client.get("/api/history")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["scan_id"] == scan_id
    assert items[0]["project_path"] == demo_path
    assert items[0]["findings_count"] == len(scan_data["findings"])

    # 4. Get scan detail by scan_id
    detail_res = client.get(f"/api/history/{scan_id}")
    assert detail_res.status_code == 200
    detail_data = detail_res.json()
    assert detail_data["scan_id"] == scan_id
    assert detail_data["report"]["project_path"] == demo_path
    assert len(detail_data["report"]["findings"]) == len(scan_data["findings"])

    # 5. Invalid scan_id format returns 400
    invalid_res = client.get("/api/history/invalid..path")
    assert invalid_res.status_code == 400
    assert "Invalid scan ID format" in invalid_res.json()["detail"]

    # 6. Non-existent scan_id returns 404
    missing_res = client.get("/api/history/scan_nonexistent_00000000")
    assert missing_res.status_code == 404
    assert "not found" in missing_res.json()["detail"]

    # 7. Delete scan
    del_res = client.delete(f"/api/history/{scan_id}")
    assert del_res.status_code == 200
    assert del_res.json() == {"status": "deleted", "scan_id": scan_id}

    # 8. Deleting again returns 404
    del_again_res = client.delete(f"/api/history/{scan_id}")
    assert del_again_res.status_code == 404

    # 9. List history is empty again
    list_empty_res = client.get("/api/history")
    assert list_empty_res.status_code == 200
    assert list_empty_res.json() == []


def test_api_history_compare(tmp_path: Path, monkeypatch):
    test_db = tmp_path / "api_compare_test.db"
    monkeypatch.setenv("GHOSTFLOW_HISTORY_DB", str(test_db))
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(Path(".").resolve()))

    demo_path = str(Path("./fixtures/demo-project").resolve())

    # Perform scan 1
    scan1 = client.post("/api/scan", json={"project_path": demo_path}).json()
    id1 = scan1["scan_id"]

    # Perform scan 2
    scan2 = client.post("/api/scan", json={"project_path": demo_path}).json()
    id2 = scan2["scan_id"]

    # Compare via GET
    res_get = client.get(f"/api/history/compare?older_scan_id={id1}&newer_scan_id={id2}")
    assert res_get.status_code == 200
    comp_get = res_get.json()
    assert comp_get["older_scan_id"] == id1
    assert comp_get["newer_scan_id"] == id2
    assert comp_get["different_projects"] is False
    assert comp_get["resolved_count"] == 0
    assert comp_get["still_existing_count"] == len(scan1["findings"])
    assert comp_get["new_count"] == 0
    assert len(comp_get["still_existing_findings"]) == len(scan1["findings"])

    # Compare via POST
    res_post = client.post("/api/history/compare", json={"older_scan_id": id1, "newer_scan_id": id2})
    assert res_post.status_code == 200
    assert res_post.json()["still_existing_count"] == comp_get["still_existing_count"]

    # Invalid scan ID format
    bad_res = client.get("/api/history/compare?older_scan_id=bad!id&newer_scan_id=scan_12345678")
    assert bad_res.status_code == 400
    assert "Invalid scan ID format" in bad_res.json()["detail"]

    # Non-existent scan ID
    missing_res = client.get(f"/api/history/compare?older_scan_id={id1}&newer_scan_id=scan_missing_00000000")
    assert missing_res.status_code == 404
    assert "not found" in missing_res.json()["detail"]


