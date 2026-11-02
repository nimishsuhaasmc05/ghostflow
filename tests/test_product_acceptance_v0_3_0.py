"""GhostFlow v0.3.0 Product-Level Acceptance Test Suite.

Executes comprehensive end-to-end acceptance testing of GhostFlow v0.3.0 as an
independent software product across two unfamiliar sample repositories.

Validates Workflows 1-10:
1. Connect a local project and scan it.
2. Discover frontend, backend, shared packages and multiple services.
3. Identify API and database inconsistencies.
4. Display root causes and supporting source evidence.
5. Modify files and identify their potential impact using Git.
6. Generate a change impact report.
7. Generate a fresh scan and compare before-and-after results.
8. Verify resolved, remaining and newly introduced findings.
9. Test the repair proposal, approval, application, verification and rollback workflow.
10. Confirm local scanning works without login and cloud features retain authentication/isolation.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import textwrap
import pytest

from fastapi.testclient import TestClient
from backend.api.main import app

from ghostflow.service import scan_project, list_scans, get_scan
from ghostflow.change_impact import analyze_change_impact
from ghostflow.verification import verify_scan_transition
from ghostflow.proposal_store import ServerProposalStore


@pytest.fixture
def api_client():
    return TestClient(app)


@pytest.fixture
def polyglot_monorepo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Create an unfamiliar polyglot monorepo containing multiple services, shared packages, and SQLAlchemy/Alembic."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "polyglot_ecom_monorepo"
    repo.mkdir(parents=True)

    # 1. Apps: Storefront (React / TS)
    apps_dir = repo / "apps" / "storefront"
    apps_dir.mkdir(parents=True)

    (apps_dir / "package.json").write_text(
        json.dumps({
            "name": "storefront",
            "dependencies": {
                "react": "^18.2.0",
                "react-dom": "^18.2.0",
            },
        }),
        encoding="utf-8",
    )

    (apps_dir / "tsconfig.json").write_text(
        json.dumps({
            "compilerOptions": {
                "baseUrl": ".",
                "paths": {
                    "@api/*": ["src/api/*"],
                    "@contracts/*": ["../../packages/shared-contracts/*"],
                },
            }
        }),
        encoding="utf-8",
    )

    src_api = apps_dir / "src" / "api"
    src_api.mkdir(parents=True)

    # Calling orders service with path alias
    (src_api / "orders.ts").write_text(
        textwrap.dedent("""
        export async function checkoutCart(cartId: string) {
            return fetch('/api/orders/checkout', {
                method: 'POST',
                body: JSON.stringify({ cart_id: cartId }),
            });
        }

        export async function getOrderStatus(orderId: string) {
            return fetch(`/api/orders/${orderId}`, {
                method: 'GET',
            });
        }
        """),
        encoding="utf-8",
    )

    # Storefront component that consumes checkoutCart (creating symptom propagation)
    src_comp = apps_dir / "src" / "components"
    src_comp.mkdir(parents=True)
    (src_comp / "CheckoutButton.tsx").write_text(
        textwrap.dedent("""
        import { checkoutCart } from '@api/orders';
        export function CheckoutButton({ cartId }: { cartId: string }) {
            const handleCheckout = () => checkoutCart(cartId);
            return <button onClick={handleCheckout}>Pay Now</button>;
        }
        """),
        encoding="utf-8",
    )

    # 2. Services: Orders Service (FastAPI + SQLAlchemy + Alembic)
    orders_srv = repo / "services" / "orders_service"
    orders_srv.mkdir(parents=True)

    (orders_srv / "routes.py").write_text(
        textwrap.dedent("""
        from fastapi import FastAPI
        app = FastAPI()

        @app.get("/api/orders/{order_id}")
        def get_order(order_id: str):
            return {"order_id": order_id, "status": "pending"}
        # Note: /api/orders/checkout is missing! (API001)
        """),
        encoding="utf-8",
    )

    (orders_srv / "models.py").write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String, ForeignKey
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class Customer(Base):
            __tablename__ = "customers"
            id = Column(Integer, primary_key=True)
            name = Column(String(50))

        class Order(Base):
            __tablename__ = "orders"
            id = Column(Integer, primary_key=True)
            customer_id = Column(Integer, ForeignKey("customers.id"))  # unindexed FK -> DB006
            billing_address = Column(String(255))  # missing in migration -> DB002

        class OrderItem(Base):
            __tablename__ = "order_items"  # missing table in migration -> DB001
            id = Column(Integer, primary_key=True)
            order_id = Column(Integer, ForeignKey("orders.id"))
            item_name = Column(String(100))
        """),
        encoding="utf-8",
    )

    alembic_vers = orders_srv / "alembic" / "versions"
    alembic_vers.mkdir(parents=True)
    (alembic_vers / "0001_create_orders.py").write_text(
        textwrap.dedent("""
        revision = "0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "customers",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("name", sa.String(50)),
            )
            op.create_table(
                "orders",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("customer_id", sa.Integer()),
                # billing_address omitted -> DB002
            )
            # order_items omitted -> DB001
        """),
        encoding="utf-8",
    )

    # 3. Services: Catalog Service (FastAPI)
    catalog_srv = repo / "services" / "catalog_service"
    catalog_srv.mkdir(parents=True)
    (catalog_srv / "routes.py").write_text(
        textwrap.dedent("""
        from fastapi import FastAPI
        app = FastAPI()

        @app.get("/api/catalog/items")
        def list_items():
            return [{"id": 1, "sku": "ITEM-1"}]
        """),
        encoding="utf-8",
    )

    # 4. Packages: Shared Contracts
    shared_pkg = repo / "packages" / "shared-contracts"
    shared_pkg.mkdir(parents=True)
    (shared_pkg / "index.ts").write_text(
        "export interface OrderDTO { id: number; customer_id: number; }",
        encoding="utf-8",
    )

    return repo


@pytest.fixture
def saas_fullstack_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Create an unfamiliar Git-tracked SaaS full-stack application with repairs and schema migrations."""
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ROOTS", str(tmp_path))
    repo = tmp_path / "saas_telehealth_app"
    repo.mkdir(parents=True)

    # Git initialization
    subprocess.run(["git", "init"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.name", "AcceptanceRunner"], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "config", "user.email", "acceptance@example.com"], cwd=str(repo), capture_output=True, check=True)

    # 1. Config: .env.example
    (repo / ".env.example").write_text("VITE_API_BASE=http://localhost:8000\n", encoding="utf-8")

    # 2. Frontend client with safe repairable method drift (API002)
    fe_dir = repo / "frontend" / "src"
    fe_dir.mkdir(parents=True)
    (fe_dir / "patients.ts").write_text(
        textwrap.dedent("""
        export async function updatePatient(patientId: string, data: any) {
            return fetch(`/api/patients/${patientId}`, {
                method: 'PATCH',
                body: JSON.stringify(data),
            });
        }
        """),
        encoding="utf-8",
    )

    # 3. Backend with FastAPI route expecting PUT
    be_dir = repo / "backend"
    be_dir.mkdir(parents=True)
    (be_dir / "routes.py").write_text(
        textwrap.dedent("""
        from fastapi import FastAPI
        app = FastAPI()

        @app.put("/api/patients/{patient_id}")
        def update_patient(patient_id: str, payload: dict):
            return {"id": patient_id, "updated": True}
        """),
        encoding="utf-8",
    )

    # 4. Backend SQLAlchemy models
    (be_dir / "models.py").write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String, ForeignKey
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class Clinic(Base):
            __tablename__ = "clinics"
            id = Column(Integer, primary_key=True)
            name = Column(String(100))

        class Patient(Base):
            __tablename__ = "patients"
            id = Column(Integer, primary_key=True)
            clinic_id = Column(Integer, ForeignKey("clinics.id"))  # unindexed -> DB006
            status = Column(Integer)  # Type mismatch with migration -> DB003
        """),
        encoding="utf-8",
    )

    # 5. Alembic migrations with column type mismatch & broken revision chain (DB007)
    alembic_vers = be_dir / "alembic" / "versions"
    alembic_vers.mkdir(parents=True)

    (alembic_vers / "0001_init.py").write_text(
        textwrap.dedent("""
        revision = "rev_0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "clinics",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("name", sa.String(100)),
            )
            op.create_table(
                "patients",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("clinic_id", sa.Integer()),
                sa.Column("status", sa.String(20)),  # String vs Integer in model -> DB003
            )
        """),
        encoding="utf-8",
    )

    # Broken down_revision pointing to nonexistent rev_9999 -> DB007
    (alembic_vers / "0002_broken.py").write_text(
        textwrap.dedent("""
        revision = "rev_0002"
        down_revision = "rev_9999"

        def upgrade():
            pass
        """),
        encoding="utf-8",
    )

    # Initial commit in Git
    subprocess.run(["git", "add", "."], cwd=str(repo), capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Initial commit of SaaS telehealth app"], cwd=str(repo), capture_output=True, check=True)

    return repo


# ============================================================================
# ACCEPTANCE TEST 1: Workflows 1-4 on Polyglot Monorepo
# ============================================================================
def test_acceptance_workflow_1_to_4_polyglot_monorepo(api_client: TestClient, polyglot_monorepo: Path):
    """Workflow 1: Connect a local project and scan it.
    Workflow 2: Discover frontend, backend, shared packages and multiple services.
    Workflow 3: Identify API and database inconsistencies.
    Workflow 4: Display root causes and supporting source evidence.
    """
    # 1. Connect and scan
    res = api_client.post("/api/scan", json={"project_path": str(polyglot_monorepo)})
    assert res.status_code == 200, f"Scan failed: {res.text}"
    data = res.json()

    # 2. Verify discovery of multiple services and packages
    mono = data.get("monorepo_structure", {})
    assert mono.get("is_monorepo") is True
    assert mono.get("roots_count") >= 3

    # All roots discovered: storefront app, orders service, catalog service
    fe_roots = mono.get("frontend_roots", [])
    be_roots = mono.get("backend_roots", [])
    assert any("storefront" in r for r in fe_roots)
    assert any("orders_service" in r for r in be_roots)
    assert any("catalog_service" in r for r in be_roots)

    # Verify calls and routes extracted across multiple services
    assert data["frontend_calls"] >= 2
    assert data["backend_routes"] >= 2

    findings = data.get("findings", [])
    rule_ids = {f["rule_id"] for f in findings}

    # 3. Identify API and database inconsistencies
    # Missing backend route (API001) for /api/orders/checkout
    assert "API001" in rule_ids
    api001 = next(f for f in findings if f["rule_id"] == "API001")
    assert "/api/orders/checkout" in api001["title"] or "/api/orders/checkout" in api001["message"]

    # Database inconsistencies detected via static analysis
    assert "DB001" in rule_ids  # Missing table 'order_items'
    db001 = next(f for f in findings if f["rule_id"] == "DB001")
    assert "order_items" in db001["title"]
    assert db001["category"] == "Database Schema"

    assert "DB002" in rule_ids  # Missing column 'billing_address' in orders table
    db002 = next(f for f in findings if f["rule_id"] == "DB002")
    assert "billing_address" in db002["title"]

    assert "DB006" in rule_ids  # Unindexed FK 'customer_id'
    db006 = next(f for f in findings if f["rule_id"] == "DB006")
    assert "customer_id" in db006["title"]

    # 4. Display root causes and supporting source evidence
    root_causes = data.get("root_causes", [])
    assert len(root_causes) >= 1
    # Check supporting evidence
    for f in findings:
        assert len(f["evidence"]) >= 1
        ev = f["evidence"][0]
        assert ev["file"] != ""
        assert ev["line"] >= 1


# ============================================================================
# ACCEPTANCE TEST 2: Workflows 5-8 on Git-Tracked SaaS App
# ============================================================================
def test_acceptance_workflow_5_to_8_git_change_impact_and_verification(
    api_client: TestClient, saas_fullstack_app: Path
):
    """Workflow 5: Modify files and identify potential impact using Git.
    Workflow 6: Generate a change impact report.
    Workflow 7: Generate a fresh scan and compare before-and-after results.
    Workflow 8: Verify resolved, remaining and newly introduced findings.
    """
    # Run initial baseline scan
    initial_scan_res = api_client.post("/api/scan", json={"project_path": str(saas_fullstack_app)})
    assert initial_scan_res.status_code == 200
    initial_data = initial_scan_res.json()
    initial_findings = initial_data["findings"]
    initial_rule_ids = {f["rule_id"] for f in initial_findings}

    # Verify initial database issues detected
    assert "DB003" in initial_rule_ids  # Column type mismatch (status Integer vs String)
    assert "DB006" in initial_rule_ids  # Unindexed foreign key (clinic_id)
    assert "DB007" in initial_rule_ids  # Broken revision chain (rev_9999)

    # Workflow 5: Modify files in the project
    models_file = saas_fullstack_app / "backend" / "models.py"
    # Fix DB003 by changing status to String(20) to match migration
    # And fix DB006 by adding index=True to clinic_id
    # But introduce a new column missing in migration (new regression: DB002)
    models_file.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String, ForeignKey
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class Clinic(Base):
            __tablename__ = "clinics"
            id = Column(Integer, primary_key=True)
            name = Column(String(100))

        class Patient(Base):
            __tablename__ = "patients"
            id = Column(Integer, primary_key=True)
            clinic_id = Column(Integer, ForeignKey("clinics.id"), index=True)  # DB006 fixed!
            status = Column(String(20))  # DB003 fixed!
            notes = Column(String(500))  # DB002 introduced (regression)!
        """),
        encoding="utf-8",
    )

    # Workflow 6: Generate Change Impact Report via API
    impact_res = api_client.post("/api/impact", json={"project_path": str(saas_fullstack_app)})
    assert impact_res.status_code == 200, f"Impact endpoint failed: {impact_res.text}"
    impact_data = impact_res.json()

    assert impact_data["git_available"] is True
    assert impact_data["is_git_repo"] is True
    assert any(cf["path"] == "backend/models.py" and cf["status"] == "modified" for cf in impact_data["changed_files"])
    assert len(impact_data["broken_contract_risks"]) >= 1
    assert "Candidate impact propagation" in impact_data["broken_contract_risks"][0]["uncertainty_note"]

    # Workflow 7: Generate a fresh scan
    fresh_scan_res = api_client.post("/api/scan", json={"project_path": str(saas_fullstack_app)})
    assert fresh_scan_res.status_code == 200
    fresh_data = fresh_scan_res.json()
    fresh_findings = fresh_data["findings"]
    fresh_rule_ids = {f["rule_id"] for f in fresh_findings}

    # Workflow 8: Independent Verification of transition
    verify_res = api_client.post(
        "/api/verify",
        json={
            "project_path": str(saas_fullstack_app),
            "before_findings": initial_findings,
            "after_findings": fresh_findings,
        },
    )
    assert verify_res.status_code == 200, f"Verify endpoint failed: {verify_res.text}"
    verif_data = verify_res.json()

    # DB003 and DB006 were fixed -> verified resolved
    resolved_rules = {f["rule_id"] for f in verif_data["verified_resolved"]}
    assert "DB003" in resolved_rules or "DB006" in resolved_rules

    # DB007 is still present (unmerged broken migration revision)
    still_present_rules = {f["rule_id"] for f in verif_data["still_present"]}
    assert "DB007" in still_present_rules

    # DB002 was introduced as regression
    introduced_rules = {f["rule_id"] for f in verif_data["newly_introduced"]}
    assert "DB002" in introduced_rules


# ============================================================================
# ACCEPTANCE TEST 3: Workflow 9 (Repair Proposal, Approval, Apply, Verify, Rollback)
# ============================================================================
def test_acceptance_workflow_9_repair_lifecycle(api_client: TestClient, saas_fullstack_app: Path):
    """Workflow 9: Test repair proposal generation, approval, application, post-apply scan, and rollback."""
    # 1. Run baseline scan to get finding for API002 (HTTP method drift PATCH vs PUT)
    scan_res = api_client.post("/api/scan", json={"project_path": str(saas_fullstack_app)})
    data = scan_res.json()
    api002 = next((f for f in data["findings"] if f["rule_id"] == "API002"), None)
    assert api002 is not None, "API002 finding not found in initial scan."

    # 2. Generate deterministic proposal
    prop_res = api_client.post(
        "/api/repair/proposals/generate",
        json={"project_path": str(saas_fullstack_app), "target_id": api002["id"]},
    )
    assert prop_res.status_code == 200, f"Proposal generation failed: {prop_res.text}"
    proposal = prop_res.json()
    proposal_id = proposal["proposal_id"]
    assert proposal["approval_state"] == "pending_review"
    assert proposal["can_autofix"] is True

    # Zero files modified before approval
    git_diff_before = subprocess.run(["git", "diff", "--name-only"], cwd=str(saas_fullstack_app), capture_output=True, text=True)
    assert "frontend/src/patients.ts" not in git_diff_before.stdout

    # 3. Approve proposal
    appr_res = api_client.post(
        f"/api/repair/proposals/{proposal_id}/approve",
        json={"project_path": str(saas_fullstack_app)},
    )
    assert appr_res.status_code == 200
    assert appr_res.json()["approval_state"] == "approved"

    # 4. Apply proposal transactionally
    apply_res = api_client.post(
        f"/api/repair/proposals/{proposal_id}/apply",
        json={"project_path": str(saas_fullstack_app)},
    )
    assert apply_res.status_code == 200, f"Apply failed: {apply_res.text}"
    apply_data = apply_res.json()
    assert apply_data["success"] is True
    tx_id = apply_data["transaction_id"]

    # File was safely updated to PUT
    updated_content = (saas_fullstack_app / "frontend" / "src" / "patients.ts").read_text(encoding="utf-8")
    assert "PUT" in updated_content

    # Post-apply verification scan confirmed resolution
    verif = apply_data.get("verification")
    assert verif is not None
    assert api002["id"] in verif["resolved_finding_ids"]

    # 5. Rollback transaction
    rollback_res = api_client.post(
        f"/api/repair/transactions/{tx_id}/rollback",
        json={"project_path": str(saas_fullstack_app)},
    )
    assert rollback_res.status_code == 200, f"Rollback failed: {rollback_res.text}"
    rb_data = rollback_res.json()
    assert rb_data["success"] is True

    # Content restored to PATCH
    restored_content = (saas_fullstack_app / "frontend" / "src" / "patients.ts").read_text(encoding="utf-8")
    assert "PATCH" in restored_content


# ============================================================================
# ACCEPTANCE TEST 4: Workflow 10 (Local scanning works without login, Cloud requires auth)
# ============================================================================
def test_acceptance_workflow_10_auth_boundaries(api_client: TestClient, polyglot_monorepo: Path):
    """Workflow 10: Confirm local scanning works without login, cloud features retain auth/isolation."""
    # 1. Local scanning requires zero auth
    res_local = api_client.post("/api/scan", json={"project_path": str(polyglot_monorepo)})
    assert res_local.status_code == 200

    res_impact = api_client.post("/api/impact", json={"project_path": str(polyglot_monorepo)})
    assert res_impact.status_code == 200

    res_verify = api_client.post(
        "/api/verify",
        json={"project_path": str(polyglot_monorepo), "before_findings": [], "after_findings": []},
    )
    assert res_verify.status_code == 200

    # 2. Cloud projects API rejects unauthenticated requests (HTTP 401)
    res_cloud_unauth = api_client.get("/api/cloud/projects")
    assert res_cloud_unauth.status_code == 401

    res_cloud_create_unauth = api_client.post(
        "/api/cloud/projects",
        json={"name": "Attacker Project", "repository_url": "https://github.com/org/repo"},
    )
    assert res_cloud_create_unauth.status_code == 401

    # 3. Remote scans are strictly read-only and cannot trigger repair actions (HTTP 403)
    res_remote_repair = api_client.post(
        "/api/repair/proposals/generate",
        json={"project_path": "https://github.com/org/repo", "target_id": "f1"},
    )
    assert res_remote_repair.status_code == 403
    assert "Remote scans are read-only" in res_remote_repair.text
