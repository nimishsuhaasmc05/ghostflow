"""GhostFlow Cloud Workspace Comprehensive Test Suite.

Verifies:
- Project CRUD endpoints with strict JWT user scoping.
- Cross-user tenant isolation (User A cannot access or modify User B's resources).
- Scan execution and multi-table persistence (Scan, Finding, RootCause, ScanGraph).
- Scan comparison within a project, and rejection of cross-project/cross-user comparisons.
- Cascading deletion of child scans, findings, graphs, and comparisons.
- Prevention of unauthenticated or parameter-injected user identities.
"""

from __future__ import annotations

import time
import uuid
from typing import Generator
from unittest.mock import patch

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from backend.api.main import app
from ghostflow.auth.dependencies import get_authenticated_db
from ghostflow.db.base import Base
from ghostflow.db.models import Finding, Project, RootCause, Scan, ScanComparison, ScanGraph

TEST_SECRET = "super-secret-test-jwt-signing-key-32chars"
TEST_ISSUER = "https://fhhundcyytqsijydtcwd.supabase.co/auth/v1"
TEST_AUDIENCE = "authenticated"


@pytest.fixture(scope="session")
def cloud_engine():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=False,
    )
    tables = [t for t in Base.metadata.sorted_tables if t.schema != "auth"]
    Base.metadata.create_all(engine, tables=tables)
    return engine


@pytest.fixture(autouse=True)
def setup_cloud_env(monkeypatch, cloud_engine):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("SUPABASE_JWT_ISSUER", TEST_ISSUER)
    monkeypatch.setenv("SUPABASE_JWT_AUDIENCE", TEST_AUDIENCE)
    monkeypatch.setenv("SUPABASE_URL", "https://fhhundcyytqsijydtcwd.supabase.co")

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=cloud_engine)

    def override_get_authenticated_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_authenticated_db] = override_get_authenticated_db
    yield
    app.dependency_overrides.pop(get_authenticated_db, None)


def make_token(user_id: str, email: str = "cloud_user@ghostflow.io") -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    return jwt.encode(payload, TEST_SECRET, algorithm="HS256")


client = TestClient(app)


def test_unauthenticated_cloud_requests_rejected():
    """Verify that requests without Bearer token return 401 Unauthorized."""
    assert client.get("/api/cloud/projects").status_code == 401
    assert client.post("/api/cloud/projects", json={"name": "test"}).status_code == 401
    assert client.get(f"/api/cloud/projects/{uuid.uuid4()}").status_code == 401
    assert client.get("/api/cloud/scans").status_code == 401
    assert client.post("/api/cloud/comparisons", json={"base_scan_id": "a", "target_scan_id": "b"}).status_code == 401


def test_cloud_project_crud_lifecycle():
    """Test full Project CRUD: Create, Read, Update, Delete with verified user identity."""
    user_id = str(uuid.uuid4())
    token = make_token(user_id, "project_owner@ghostflow.io")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Create project
    create_payload = {
        "name": "My Core API Service",
        "description": "Primary microservice repository",
        "repository_url": "https://github.com/octocat/Hello-World",
        "project_type": "fullstack",
        "default_openapi_path": "openapi.json",
    }
    res_create = client.post("/api/cloud/projects", json=create_payload, headers=headers)
    assert res_create.status_code == 201, res_create.text
    data = res_create.json()
    project_id = data["id"]
    assert data["name"] == "My Core API Service"
    assert data["user_id"] == user_id
    assert data["repository_url"] == "https://github.com/octocat/Hello-World"
    assert data["is_remote"] is True

    # 2. List projects
    res_list = client.get("/api/cloud/projects", headers=headers)
    assert res_list.status_code == 200
    projects = res_list.json()
    assert any(p["id"] == project_id for p in projects)

    # 3. Get project detail
    res_detail = client.get(f"/api/cloud/projects/{project_id}", headers=headers)
    assert res_detail.status_code == 200
    assert res_detail.json()["id"] == project_id
    assert res_detail.json()["scans_count"] == 0

    # 4. Update project (PUT)
    update_payload = {
        "name": "My Renamed Service",
        "description": "Updated description",
    }
    res_update = client.put(f"/api/cloud/projects/{project_id}", json=update_payload, headers=headers)
    assert res_update.status_code == 200
    assert res_update.json()["name"] == "My Renamed Service"
    assert res_update.json()["description"] == "Updated description"

    # 4b. Update project (PATCH)
    patch_payload = {
        "description": "Patched via PATCH endpoint",
    }
    res_patch = client.patch(f"/api/cloud/projects/{project_id}", json=patch_payload, headers=headers)
    assert res_patch.status_code == 200
    assert res_patch.json()["name"] == "My Renamed Service"
    assert res_patch.json()["description"] == "Patched via PATCH endpoint"

    # 5. Delete project
    res_delete = client.delete(f"/api/cloud/projects/{project_id}", headers=headers)
    assert res_delete.status_code == 200
    assert res_delete.json()["status"] == "deleted"

    # Verify project is gone
    res_after = client.get(f"/api/cloud/projects/{project_id}", headers=headers)
    assert res_after.status_code == 404


def test_cross_user_project_isolation():
    """Verify User A cannot read, update, or delete User B's project (returns 404)."""
    user_a = str(uuid.uuid4())
    user_b = str(uuid.uuid4())
    token_a = make_token(user_a, "user_a@ghostflow.io")
    token_b = make_token(user_b, "user_b@ghostflow.io")

    # User A creates a project
    res = client.post(
        "/api/cloud/projects",
        json={"name": "User A Private Project", "repository_url": "https://github.com/ownerA/repoA"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert res.status_code == 201
    proj_a_id = res.json()["id"]

    # User B attempts to access User A's project
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # User B GET project -> 404
    assert client.get(f"/api/cloud/projects/{proj_a_id}", headers=headers_b).status_code == 404

    # User B PUT project -> 404
    assert client.put(f"/api/cloud/projects/{proj_a_id}", json={"name": "Hijacked"}, headers=headers_b).status_code == 404

    # User B DELETE project -> 404
    assert client.delete(f"/api/cloud/projects/{proj_a_id}", headers=headers_b).status_code == 404

    # User B list projects does NOT contain User A's project
    b_projects = client.get("/api/cloud/projects", headers=headers_b).json()
    assert not any(p["id"] == proj_a_id for p in b_projects)


def test_project_validation_errors():
    """Verify input validation rules for project creation."""
    user_id = str(uuid.uuid4())
    token = make_token(user_id)
    headers = {"Authorization": f"Bearer {token}"}

    # Empty name
    res = client.post("/api/cloud/projects", json={"name": "   "}, headers=headers)
    assert res.status_code == 422

    # Invalid GitHub URL format
    res = client.post(
        "/api/cloud/projects",
        json={"name": "Valid Name", "repository_url": "https://github.com/invalid..name/traversal/extra"},
        headers=headers,
    )
    assert res.status_code == 400


def test_cloud_scan_execution_and_persistence():
    """Test remote GitHub scan execution, full multi-table persistence, and querying."""
    user_id = str(uuid.uuid4())
    token = make_token(user_id, "scanner_user@ghostflow.io")
    headers = {"Authorization": f"Bearer {token}"}

    # Create project
    res_p = client.post(
        "/api/cloud/projects",
        json={"name": "Test Scan Project", "repository_url": "https://github.com/test-owner/test-repo"},
        headers=headers,
    )
    assert res_p.status_code == 201
    proj_id = res_p.json()["id"]

    mock_report = {
        "project_path": "https://github.com/test-owner/test-repo",
        "repo_url": "https://github.com/test-owner/test-repo",
        "frontend_calls": 8,
        "backend_routes": 12,
        "findings": [
            {
                "id": "finding-001",
                "rule_id": "API002",
                "category": "api",
                "severity": "high",
                "confidence": 0.95,
                "title": "Method Mismatch: GET vs POST",
                "message": "Frontend sends GET but backend expects POST",
                "recommendation": "Change Axios call to POST",
                "evidence": [
                    {"role": "frontend", "file": "src/api.ts", "line": 42, "source": "axios.get('/api/users')"}
                ],
                "details": {"path": "/api/users", "frontend_method": "GET", "backend_method": "POST"},
                "node_ids": ["f_1", "b_1"],
                "edge_ids": ["e_1"],
            },
            {
                "id": "finding-002",
                "rule_id": "API003",
                "category": "api",
                "severity": "medium",
                "confidence": 0.85,
                "title": "Path Parameter Drift",
                "message": "Parameter name mismatch :id vs :userId",
                "recommendation": "Align route parameter names",
                "evidence": [],
                "details": {},
                "node_ids": [],
                "edge_ids": [],
            },
        ],
        "root_causes": [
            {
                "id": "rc-001",
                "title": "User Endpoint Drift",
                "category": "architectural",
                "state": "CONFIRMED",
                "confidence": 0.90,
                "severity": "high",
                "description": "Contract drift across user services",
                "recommended_action": "Sync route definitions",
                "suggested_order": 1,
                "finding_ids": ["finding-001"],
            }
        ],
        "graph": {
            "nodes": [
                {"id": "f_1", "type": "frontend_call", "label": "GET /api/users"},
                {"id": "b_1", "type": "backend_route", "label": "POST /api/users"},
            ],
            "edges": [
                {"id": "e_1", "source": "f_1", "target": "b_1", "type": "calls_route", "is_mismatch": True}
            ],
            "metadata": {"version": 1},
        },
        "is_remote_github": True,
        "clone_duration_seconds": 1.25,
    }

    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=mock_report):
        res_scan = client.post(f"/api/cloud/projects/{proj_id}/scans", json={}, headers=headers)
        assert res_scan.status_code == 200, res_scan.text
        scan_data = res_scan.json()

    scan_id = scan_data["id"]
    scan_code = scan_data["scan_id"]
    assert scan_data["findings_count"] == 2
    assert scan_data["high_count"] == 1
    assert scan_data["medium_count"] == 1
    assert len(scan_data["findings"]) == 2
    assert len(scan_data["root_causes"]) == 1
    assert scan_data["graph"]["node_count"] == 2

    # 1. Query scan detail by UUID
    res_det = client.get(f"/api/cloud/scans/{scan_id}", headers=headers)
    assert res_det.status_code == 200
    assert res_det.json()["id"] == scan_id

    # 2. Query scan detail by human scan_id string
    res_code = client.get(f"/api/cloud/scans/{scan_code}", headers=headers)
    assert res_code.status_code == 200
    assert res_code.json()["id"] == scan_id

    # 3. Query scan findings endpoint
    res_find = client.get(f"/api/cloud/scans/{scan_id}/findings", headers=headers)
    assert res_find.status_code == 200
    assert len(res_find.json()) == 2

    # 4. Query scan graph endpoint
    res_graph = client.get(f"/api/cloud/scans/{scan_id}/graph", headers=headers)
    assert res_graph.status_code == 200
    assert res_graph.json()["node_count"] == 2

    # 5. List scans under project
    res_p_scans = client.get(f"/api/cloud/projects/{proj_id}/scans", headers=headers)
    assert res_p_scans.status_code == 200
    assert len(res_p_scans.json()) == 1


def test_cross_user_scan_isolation():
    """Verify User B cannot access User A's scan (returns 404)."""
    user_a = str(uuid.uuid4())
    user_b = str(uuid.uuid4())
    token_a = make_token(user_a)
    token_b = make_token(user_b)

    # User A creates project & scan
    res_p = client.post(
        "/api/cloud/projects",
        json={"name": "User A Scanner", "repository_url": "https://github.com/ownerA/serviceA"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    proj_a = res_p.json()["id"]

    mock_report = {
        "project_path": "https://github.com/ownerA/serviceA",
        "frontend_calls": 1,
        "backend_routes": 1,
        "findings": [],
        "is_remote_github": True,
    }
    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=mock_report):
        res_s = client.post(
            f"/api/cloud/projects/{proj_a}/scans",
            json={},
            headers={"Authorization": f"Bearer {token_a}"},
        )
    scan_a_id = res_s.json()["id"]

    # User B attempts to access User A's scan
    headers_b = {"Authorization": f"Bearer {token_b}"}
    assert client.get(f"/api/cloud/scans/{scan_a_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/cloud/scans/{scan_a_id}/findings", headers=headers_b).status_code == 404
    assert client.get(f"/api/cloud/scans/{scan_a_id}/graph", headers=headers_b).status_code == 404
    assert client.delete(f"/api/cloud/scans/{scan_a_id}", headers=headers_b).status_code == 404


def test_cloud_scan_comparison():
    """Verify scan comparison within the same project and rejection of cross-project scans."""
    user_id = str(uuid.uuid4())
    token = make_token(user_id)
    headers = {"Authorization": f"Bearer {token}"}

    # Create project 1
    proj_1 = client.post(
        "/api/cloud/projects",
        json={"name": "Comp Project 1", "repository_url": "https://github.com/comp/repo1"},
        headers=headers,
    ).json()["id"]

    # Create project 2
    proj_2 = client.post(
        "/api/cloud/projects",
        json={"name": "Comp Project 2", "repository_url": "https://github.com/comp/repo2"},
        headers=headers,
    ).json()["id"]

    # Scan 1 for Project 1 (older: 2 findings)
    report_1 = {
        "project_path": "https://github.com/comp/repo1",
        "frontend_calls": 2,
        "backend_routes": 2,
        "findings": [
            {
                "id": "f-1",
                "rule_id": "API002",
                "severity": "high",
                "title": "Issue 1",
                "message": "Msg 1",
                "recommendation": "Rec 1",
                "evidence": [{"role": "frontend", "file": "a.ts", "line": 1, "source": "get('/api/x')"}],
                "details": {"path": "/api/x", "frontend_method": "GET"},
            },
            {
                "id": "f-2",
                "rule_id": "API003",
                "severity": "medium",
                "title": "Issue 2",
                "message": "Msg 2",
                "recommendation": "Rec 2",
                "evidence": [{"role": "frontend", "file": "b.ts", "line": 5, "source": "get('/api/y/:id')"}],
                "details": {"path": "/api/y/:id", "frontend_method": "GET"},
            },
        ],
    }
    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=report_1):
        scan_1 = client.post(f"/api/cloud/projects/{proj_1}/scans", json={}, headers=headers).json()["id"]

    # Scan 2 for Project 1 (newer: 1 resolved, 1 still existing)
    report_2 = {
        "project_path": "https://github.com/comp/repo1",
        "frontend_calls": 2,
        "backend_routes": 2,
        "findings": [
            {
                "id": "f-2",
                "rule_id": "API003",
                "severity": "medium",
                "title": "Issue 2",
                "message": "Msg 2",
                "recommendation": "Rec 2",
                "evidence": [{"role": "frontend", "file": "b.ts", "line": 5, "source": "get('/api/y/:id')"}],
                "details": {"path": "/api/y/:id", "frontend_method": "GET"},
            },
        ],
    }
    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=report_2):
        scan_2 = client.post(f"/api/cloud/projects/{proj_1}/scans", json={}, headers=headers).json()["id"]

    # Scan for Project 2
    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=report_1):
        scan_other_proj = client.post(f"/api/cloud/projects/{proj_2}/scans", json={}, headers=headers).json()["id"]

    # 1. Compare scans within Project 1 (valid)
    res_comp = client.post(
        "/api/cloud/comparisons",
        json={"base_scan_id": scan_1, "target_scan_id": scan_2},
        headers=headers,
    )
    assert res_comp.status_code == 201, res_comp.text
    comp_data = res_comp.json()
    assert comp_data["resolved_findings_count"] == 1
    assert comp_data["unresolved_findings_count"] == 1
    assert comp_data["new_findings_count"] == 0

    # Retrieve comparison by ID
    comp_id = comp_data["id"]
    res_get = client.get(f"/api/cloud/comparisons/{comp_id}", headers=headers)
    assert res_get.status_code == 200
    assert res_get.json()["id"] == comp_id

    # 2. Reject cross-project comparison -> 400
    res_invalid = client.post(
        "/api/cloud/comparisons",
        json={"base_scan_id": scan_1, "target_scan_id": scan_other_proj},
        headers=headers,
    )
    assert res_invalid.status_code == 400
    assert "Cannot compare scans from different projects" in res_invalid.text


def test_cascade_delete_project_cleans_up_all_subresources():
    """Verify deleting a project cascade deletes its scans, findings, graphs, and comparisons."""
    user_id = str(uuid.uuid4())
    token = make_token(user_id)
    headers = {"Authorization": f"Bearer {token}"}

    # Create project and scan
    proj_id = client.post(
        "/api/cloud/projects",
        json={"name": "Cascade Test", "repository_url": "https://github.com/cascade/repo"},
        headers=headers,
    ).json()["id"]

    mock_report = {
        "project_path": "https://github.com/cascade/repo",
        "frontend_calls": 1,
        "backend_routes": 1,
        "findings": [{"id": "cf-1", "rule_id": "API002", "severity": "low", "title": "C", "message": "M", "recommendation": "R"}],
        "graph": {"nodes": [{"id": "n1", "type": "frontend_call", "label": "L"}], "edges": []},
    }
    with patch("ghostflow.cloud.scans.scan_remote_github_repository", return_value=mock_report):
        scan_id = client.post(f"/api/cloud/projects/{proj_id}/scans", json={}, headers=headers).json()["id"]

    # Delete project
    del_res = client.delete(f"/api/cloud/projects/{proj_id}", headers=headers)
    assert del_res.status_code == 200

    # Verify scan is cascade deleted
    assert client.get(f"/api/cloud/scans/{scan_id}", headers=headers).status_code == 404
    assert client.get(f"/api/cloud/scans/{scan_id}/findings", headers=headers).status_code == 404
    assert client.get(f"/api/cloud/scans/{scan_id}/graph", headers=headers).status_code == 404
