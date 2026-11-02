"""Tests for GhostFlow PostgreSQL persistence models and session layer."""

import uuid
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from ghostflow.db import (
    Base,
    Finding,
    Profile,
    Project,
    RootCause,
    Scan,
    ScanComparison,
    ScanGraph,
    UserPreference,
    normalize_sqlalchemy_url,
)


def test_normalize_sqlalchemy_url():
    # Standard postgres:// to postgresql+psycopg2://
    url1 = "postgres://user:pw@host:5432/db"
    assert normalize_sqlalchemy_url(url1) == "postgresql+psycopg2://user:pw@host:5432/db"

    # postgresql:// to postgresql+psycopg2://
    url2 = "postgresql://user:pw@host:5432/db"
    assert normalize_sqlalchemy_url(url2) == "postgresql+psycopg2://user:pw@host:5432/db"

    # Already prefixed
    url3 = "postgresql+psycopg2://user:pw@host:5432/db"
    assert normalize_sqlalchemy_url(url3) == "postgresql+psycopg2://user:pw@host:5432/db"

    # None or empty
    assert normalize_sqlalchemy_url(None) == "sqlite:///:memory:"
    assert normalize_sqlalchemy_url("") == "sqlite:///:memory:"


def test_models_in_sqlite_memory():
    """Verify that models can be mapped, created, and queried in an in-memory SQLite session."""
    engine = create_engine("sqlite:///:memory:", echo=False)
    # Filter out auth.users table for SQLite memory creation
    tables_to_create = [t for t in Base.metadata.sorted_tables if t.schema != "auth"]
    Base.metadata.create_all(engine, tables=tables_to_create)

    SessionFactory = sessionmaker(bind=engine)
    session = SessionFactory()

    try:
        user_uuid = uuid.uuid4()
        profile = Profile(
            id=user_uuid,
            email="dev@ghostflow.io",
            full_name="GhostFlow Developer",
        )
        pref = UserPreference(
            user_id=user_uuid,
            theme="dark",
            default_scan_mode="deep",
            enable_ai_advisory=False,
            auto_detect_openapi=True,
        )
        project = Project(
            user_id=user_uuid,
            name="Test Local Project",
            project_type="fullstack",
        )
        session.add_all([profile, pref, project])
        session.commit()

        # Scan
        scan = Scan(
            scan_id="scan_unit_test_001",
            project_id=project.id,
            user_id=user_uuid,
            project_path="/workspace/test",
            frontend_calls=5,
            backend_routes=5,
            findings_count=1,
            high_count=1,
        )
        session.add(scan)
        session.commit()

        # Finding
        finding = Finding(
            finding_uid="API002-MEM-01",
            scan_id=scan.id,
            rule_id="API002",
            category="API Drift",
            severity="high",
            confidence=0.90,
            title="Type Mismatch",
            message="Payload divergence",
            recommendation="Fix type",
            evidence_json=[{"role": "frontend", "file": "src/a.ts", "line": 1, "source": "x: string"}],
            details_json={"mismatch": True},
        )
        # Root cause
        rc = RootCause(
            candidate_id="RC-MEM-01",
            scan_id=scan.id,
            title="Shared Root Cause",
            category="API Drift",
            state="LIKELY",
            severity="high",
            confidence=0.85,
            description="Root defect",
            recommended_action="Fix route",
            finding_ids_json=[finding.finding_uid],
        )
        # Scan graph
        graph = ScanGraph(
            scan_id=scan.id,
            node_count=2,
            edge_count=1,
            nodes_json=[{"id": "n1"}, {"id": "n2"}],
            edges_json=[{"source": "n1", "target": "n2"}],
        )
        session.add_all([finding, rc, graph])
        session.commit()

        # Query and assert
        q_scan = session.query(Scan).filter_by(scan_id="scan_unit_test_001").first()
        assert q_scan is not None
        assert len(q_scan.findings) == 1
        assert q_scan.findings[0].rule_id == "API002"
        assert len(q_scan.root_causes) == 1
        assert q_scan.graph.node_count == 2
        assert q_scan.project.name == "Test Local Project"
        assert q_scan.profile.preferences.theme == "dark"

    finally:
        session.close()
        engine.dispose()
