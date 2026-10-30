import os
from pathlib import Path
from fastapi.testclient import TestClient
from backend.api.main import app
from ghostflow.repair import SAFE_AUTOFIX_RULES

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


def test_api_scan_all_diagnostic_categories_e2e(tmp_path: Path, monkeypatch):
    """TASK 1: Verify CFG001, CFG002, FE001, BE001, INT001 over POST /api/scan with strict graph edge provenance and auto-history."""
    test_db = tmp_path / "diag_e2e_history.db"
    monkeypatch.setenv("GHOSTFLOW_HISTORY_DB", str(test_db))
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))

    proj = tmp_path / "test_proj"
    fe_src = proj / "frontend" / "src"
    be_src = proj / "backend"
    fe_src.mkdir(parents=True)
    be_src.mkdir(parents=True)

    # CFG001: .env.example exists, but UNLISTED_SECRET_KEY is accessed in code
    (proj / ".env.example").write_text("API_URL=http://api.example.com\n", encoding="utf-8")

    # CFG002: Hardcoded localhost URL in frontend app code
    # FE001: Unresolved frontend import ./components/NonExistentWidget
    # INT001: Frontend calls /api/users, backend defines /users
    (fe_src / "App.tsx").write_text(
        'import React from "react";\n'
        'import { NonExistentWidget } from "./components/NonExistentWidget";\n'
        '\n'
        'export function App() {\n'
        '    const localEndpoint = "http://localhost:8000/api";\n'
        '    fetch("/api/users");\n'
        '    return null;\n'
        '}\n',
        encoding="utf-8",
    )

    # BE001: Unresolved local Python import .missing_submodule
    # CFG001: Undeclared env var UNLISTED_SECRET_KEY
    # INT001: Backend route /users (prefix drift vs /api/users)
    (be_src / "main.py").write_text(
        'import os\n'
        'from fastapi import FastAPI\n'
        'from .missing_submodule import missing_helper\n'
        '\n'
        'app = FastAPI()\n'
        'secret = os.environ.get("UNLISTED_SECRET_KEY")\n'
        '\n'
        '@app.get("/users")\n'
        'def get_users():\n'
        '    return []\n',
        encoding="utf-8",
    )

    res = client.post("/api/scan", json={"project_path": str(proj)})
    assert res.status_code == 200
    data = res.json()

    # 1. Verify finding IDs in response
    findings = data["findings"]
    rule_ids = {f["rule_id"] for f in findings}
    assert {"CFG001", "CFG002", "FE001", "BE001", "INT001"}.issubset(rule_ids)

    # 2. Verify finding details and source locations
    cfg001 = next(f for f in findings if f["rule_id"] == "CFG001")
    assert cfg001["category"] == "Configuration"
    assert "UNLISTED_SECRET_KEY" in cfg001["message"]
    assert any("UNLISTED_SECRET_KEY" in e.get("source", "") for e in cfg001["evidence"])

    cfg002 = next(f for f in findings if f["rule_id"] == "CFG002")
    assert cfg002["category"] == "Configuration"
    assert "localhost" in cfg002["message"].lower() or "8000" in cfg002["message"]

    fe001 = next(f for f in findings if f["rule_id"] == "FE001")
    assert fe001["category"] == "Frontend Diagnostics"
    assert "NonExistentWidget" in fe001["message"]

    be001 = next(f for f in findings if f["rule_id"] == "BE001")
    assert be001["category"] == "Backend Diagnostics"
    assert "missing_submodule" in be001["message"]

    int001 = next(f for f in findings if f["rule_id"] == "INT001")
    assert int001["category"] == "Integration"
    assert int001["details"]["prefix"] == "/api"
    assert int001["details"]["direction"] == "frontend_has_prefix"

    # 3. Verify graph serialization and strict edge provenance
    graph = data["graph"]
    node_ids = {n["id"] for n in graph["nodes"]}

    call_node = next(n for n in graph["nodes"] if n.get("type") == "frontend_call" and n.get("metadata", {}).get("path") == "/api/users")
    route_node = next(n for n in graph["nodes"] if n.get("type") == "backend_route" and n.get("metadata", {}).get("path") == "/users")
    call_node_id = call_node["id"]
    route_node_id = route_node["id"]

    assert call_node_id in node_ids
    assert route_node_id in node_ids

    # Find the edge between call and route
    call_route_edges = [
        e for e in graph["edges"]
        if e["source"] == call_node_id and e["target"] == route_node_id
    ]
    assert len(call_route_edges) == 1
    assert call_route_edges[0]["type"] == "calls_route"
    assert "prefix drift" in call_route_edges[0]["label"].lower()
    assert call_route_edges[0]["is_mismatch"] is True

    # INT001 finding connects to both the call node and the route node
    int001_node_id = f"finding:{int001['id']}"
    assert int001_node_id in node_ids
    int001_edges = [
        e for e in graph["edges"]
        if e["source"] == int001_node_id
    ]
    int001_targets = {e["target"] for e in int001_edges}
    assert call_node_id in int001_targets
    assert route_node_id in int001_targets

    # Strict provenance: CFG001, CFG002, FE001, BE001 findings must NOT have edges to call or route nodes
    other_finding_ids = [
        f"finding:{f['id']}"
        for f in findings
        if f["rule_id"] in {"CFG001", "CFG002", "FE001", "BE001"}
    ]
    for fid in other_finding_ids:
        assert fid in node_ids
        unrelated_edges = [
            e for e in graph["edges"]
            if e["source"] == fid and e["target"] in {call_node_id, route_node_id}
        ]
        assert len(unrelated_edges) == 0, f"Unrelated finding {fid} unexpectedly connected to call/route"

    # 4. Verify scan history was automatically saved
    scan_id = data["scan_id"]
    assert scan_id.startswith("scan_")
    history_res = client.get(f"/api/history/{scan_id}")
    assert history_res.status_code == 200
    assert history_res.json()["scan_id"] == scan_id


def test_api_repair_unsupported_rules_rejection(tmp_path: Path, monkeypatch):
    """TASK 2: Verify HTTP 400 rejection for unsupported repair rules and immutability of project files."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))

    proj = tmp_path / "repair_proj"
    proj.mkdir()
    sample_file = proj / "sample.py"
    original_content = "# initial untouched code\nval = 42\n"
    sample_file.write_text(original_content, encoding="utf-8")

    # Confirm SAFE_AUTOFIX_RULES remains exactly {"API002", "API003", "API004"}
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})

    unsupported_rules = ("INT001", "FE001", "BE001", "CFG001", "CFG002")

    for rule_id in unsupported_rules:
        # A. Verify POST /api/repair/propose marks can_autofix=False
        dummy_finding = {
            "id": f"find_{rule_id.lower()}_123",
            "rule_id": rule_id,
            "title": f"Test title for {rule_id}",
            "message": f"Test message for {rule_id}",
            "recommendation": f"Manual resolution required for {rule_id}",
            "severity": "medium",
            "confidence": 0.9,
            "category": "Backend Diagnostics" if rule_id == "BE001" else "Frontend Diagnostics",
            "evidence": [{
                "file": "sample.py",
                "line": 1,
                "role": "backend",
                "source": "# initial untouched code",
            }],
        }
        propose_res = client.post("/api/repair/propose", json={
            "project_path": str(proj),
            "finding": dummy_finding,
        })
        assert propose_res.status_code == 200
        proposal = propose_res.json()
        assert proposal["can_autofix"] is False
        assert proposal["validation_status"] in ("ambiguous", "unsupported")

        # B. Applying the proposed patch must return 400
        apply_res = client.post("/api/repair/apply", json={
            "project_path": str(proj),
            "proposal": proposal,
            "previous_findings": [dummy_finding],
        })
        assert apply_res.status_code == 400
        assert "Cannot apply proposal" in apply_res.json()["detail"] or "not supported" in apply_res.json()["detail"]

        # C. Even if proposal claims can_autofix=True and validation_status='valid', apply must reject with 400
        spoofed_proposal = {
            "finding_id": f"find_{rule_id.lower()}_123",
            "rule_id": rule_id,
            "file": "sample.py",
            "start_line": 1,
            "end_line": 1,
            "original_code": "# initial untouched code\n",
            "replacement_code": "# hacked modified code\n",
            "diff": "- # initial untouched code\n+ # hacked modified code\n",
            "content_hash": "dummy_hash",
            "explanation": "spoofed repair",
            "confidence": 1.0,
            "can_autofix": True,
            "validation_status": "valid",
        }
        spoofed_res = client.post("/api/repair/apply", json={
            "project_path": str(proj),
            "proposal": spoofed_proposal,
            "previous_findings": [],
        })
        assert spoofed_res.status_code == 400
        assert f"Rule '{rule_id}' is not supported for automatic patch application" in spoofed_res.json()["detail"]

        # D. Target file must remain untouched
        assert sample_file.read_text(encoding="utf-8") == original_content


def test_api_scan_with_openapi_spec(tmp_path: Path, monkeypatch):
    """TASK 3: Verify POST /api/scan with valid OpenAPI spec returning openapi_info, disagreements, and API findings."""
    test_db = tmp_path / "openapi_history.db"
    monkeypatch.setenv("GHOSTFLOW_HISTORY_DB", str(test_db))
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))

    proj = tmp_path / "openapi_proj"
    fe_src = proj / "frontend" / "src"
    be_src = proj / "backend"
    fe_src.mkdir(parents=True)
    be_src.mkdir(parents=True)

    # Frontend calls /api/pets (valid) and /api/unimplemented (API001 + OAS001)
    (fe_src / "api.ts").write_text(
        'fetch("/api/pets");\n'
        'fetch("/api/unimplemented");\n',
        encoding="utf-8",
    )

    # Backend declares /api/pets
    (be_src / "main.py").write_text(
        'from fastapi import FastAPI\n'
        'app = FastAPI()\n'
        '\n'
        '@app.get("/api/pets")\n'
        'def get_pets():\n'
        '    return []\n',
        encoding="utf-8",
    )

    # OpenAPI spec declares /api/pets and /api/spec_ghost (OAS002: spec defines it but no backend route)
    spec_file = proj / "openapi.yaml"
    spec_file.write_text(
        'openapi: "3.0.0"\n'
        'info:\n'
        '  title: "Pet Store E2E API"\n'
        '  version: "2.1.0"\n'
        'paths:\n'
        '  /api/pets:\n'
        '    get:\n'
        '      responses:\n'
        '        "200":\n'
        '          description: "List pets"\n'
        '  /api/spec_ghost:\n'
        '    get:\n'
        '      responses:\n'
        '        "200":\n'
        '          description: "Spec only route"\n',
        encoding="utf-8",
    )

    res = client.post("/api/scan", json={
        "project_path": str(proj),
        "openapi_path": str(spec_file),
        "auto_detect_openapi": False,
    })
    assert res.status_code == 200
    data = res.json()

    # Scan mode
    assert data["scan_mode"] == "static_and_openapi"

    # OpenAPI info metadata
    openapi_info = data["openapi_info"]
    assert openapi_info is not None
    assert openapi_info["title"] == "Pet Store E2E API"
    assert openapi_info["version"] == "2.1.0"
    assert openapi_info["spec_version"] == "3.0.0"
    assert openapi_info["operations_count"] == 2

    # OpenAPI disagreements
    disagreements = data.get("openapi_disagreements", [])
    disagreement_rules = {d["rule_id"] for d in disagreements}
    assert "OAS001" in disagreement_rules  # Frontend calls /api/unimplemented not in spec
    assert "OAS002" in disagreement_rules  # Spec defines /api/spec_ghost not in backend code

    # Static API findings
    findings = data.get("findings", [])
    finding_rules = {f["rule_id"] for f in findings}
    assert "API001" in finding_rules  # Missing backend route for /api/unimplemented


def test_api_history_client_lifecycle_persistence(tmp_path: Path, monkeypatch):
    """TASK 4: Verify client lifecycle persistence in SQLite across multiple client instances."""
    test_db = tmp_path / "lifecycle_persistence.db"
    monkeypatch.setenv("GHOSTFLOW_HISTORY_DB", str(test_db))
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))

    proj = tmp_path / "lifecycle_proj"
    fe = proj / "frontend" / "src"
    be = proj / "backend"
    fe.mkdir(parents=True)
    be.mkdir(parents=True)
    (fe / "index.ts").write_text('fetch("/api/status");\n', encoding="utf-8")
    (be / "main.py").write_text(
        'from fastapi import FastAPI\n'
        'app = FastAPI()\n'
        '@app.get("/api/status")\n'
        'def status(): return {"ok": True}\n',
        encoding="utf-8",
    )

    # Phase 1: Client 1 performs two separate scans and records IDs
    client_1 = TestClient(app)
    scan_res_1 = client_1.post("/api/scan", json={"project_path": str(proj)})
    assert scan_res_1.status_code == 200
    scan_id_1 = scan_res_1.json()["scan_id"]

    scan_res_2 = client_1.post("/api/scan", json={"project_path": str(proj)})
    assert scan_res_2.status_code == 200
    scan_id_2 = scan_res_2.json()["scan_id"]

    assert scan_id_1 != scan_id_2
    # End Client 1 lifecycle
    del client_1

    # Phase 2: Client 2 opens the same persisted database
    client_2 = TestClient(app)

    # 1. List scans
    history = client_2.get("/api/history").json()
    assert len(history) == 2
    history_ids = {h["scan_id"] for h in history}
    assert history_ids == {scan_id_1, scan_id_2}

    # 2. Get scan detail for scan 1
    detail_1 = client_2.get(f"/api/history/{scan_id_1}").json()
    assert detail_1["scan_id"] == scan_id_1
    assert detail_1["project_path"] == str(proj.resolve())
    assert "report" in detail_1
    assert detail_1["report"]["project_path"] == str(proj.resolve())

    # 3. Compare scans via GET
    comp_get = client_2.get(f"/api/history/compare?older_scan_id={scan_id_1}&newer_scan_id={scan_id_2}").json()
    assert comp_get["older_scan_id"] == scan_id_1
    assert comp_get["newer_scan_id"] == scan_id_2
    assert comp_get["different_projects"] is False

    # 4. Compare scans via POST
    comp_post = client_2.post("/api/history/compare", json={
        "older_scan_id": scan_id_1,
        "newer_scan_id": scan_id_2,
    }).json()
    assert comp_post["older_scan_id"] == scan_id_1
    assert comp_post["newer_scan_id"] == scan_id_2

    # 5. Delete scan 1
    del_res = client_2.delete(f"/api/history/{scan_id_1}")
    assert del_res.status_code == 200
    assert del_res.json() == {"status": "deleted", "scan_id": scan_id_1}

    # End Client 2 lifecycle
    del client_2

    # Phase 3: Client 3 verifies that deletion survived and remaining scan persists
    client_3 = TestClient(app)

    # Deleted scan is not found
    assert client_3.get(f"/api/history/{scan_id_1}").status_code == 404

    # Surviving scan 2 remains intact
    history_after = client_3.get("/api/history").json()
    assert len(history_after) == 1
    assert history_after[0]["scan_id"] == scan_id_2

    detail_2 = client_3.get(f"/api/history/{scan_id_2}").json()
    assert detail_2["scan_id"] == scan_id_2

    # End Client 3 lifecycle
    del client_3


def test_api_get_sample_projects():
    res = client.get("/api/projects/sample-list")
    assert res.status_code == 200
    samples = res.json()
    assert len(samples) >= 5
    sample_ids = [s["id"] for s in samples]
    assert "demo-project" in sample_ids
    assert "ecommerce-app" in sample_ids
    assert "cloud-platform-portal" in sample_ids
    assert "independent-telehealth-portal" in sample_ids
    assert "unfamiliar-project-test" in sample_ids


def test_api_validate_github_valid_url():
    res = client.post("/api/projects/validate-github", json={
        "repo_url": "https://github.com/hcp-uw/react-fastapi-starter-template"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert data["owner"] == "hcp-uw"
    assert data["repo"] == "react-fastapi-starter-template"
    assert data["is_read_only"] is True
    assert "react-fastapi-starter-template" in data["normalized_url"]


def test_api_validate_github_invalid_url():
    # Not a github URL
    res = client.post("/api/projects/validate-github", json={
        "repo_url": "https://gitlab.com/some-org/some-repo"
    })
    assert res.status_code == 400
    assert "Invalid GitHub repository URL" in res.json()["detail"]

    # Random string
    res2 = client.post("/api/projects/validate-github", json={
        "repo_url": "not-even-a-url"
    })
    assert res2.status_code == 400

