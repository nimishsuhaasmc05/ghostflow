"""Comprehensive Tests for Phase 2 Security Remediation.

Covers:
1. Composite foreign key constraints (cross-user scan rejection, cross-project comparison rejection).
2. Supabase Auth trigger auto-provisioning (signup, metadata, duplicates, deletion cascade).
3. Row Level Security enforcement (RLS under ROLE authenticated).
4. Sensitive data sanitization (paths, URLs, source secrets).
5. Regression integrity (SAFE_AUTOFIX_RULES, local SQLite).
"""

import os
import uuid
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from ghostflow.database import get_raw_database_url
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
    get_engine,
    get_session_factory,
)
from ghostflow.db.sanitizer import (
    sanitize_details_dict,
    sanitize_evidence_list,
    sanitize_project_path,
    sanitize_repository_url,
    sanitize_snippet,
)
from ghostflow.repair import SAFE_AUTOFIX_RULES


# ---------------------------------------------------------------------------
# Priority 4: Sanitization Unit Tests
# ---------------------------------------------------------------------------
def test_sanitize_project_path():
    # Windows absolute user path
    assert sanitize_project_path("C:\\Users\\developer\\Downloads\\my-cool-app") == "my-cool-app"
    assert sanitize_project_path("D:\\projects\\secret-repo") == "secret-repo"
    # Linux / macOS user paths
    assert sanitize_project_path("/home/developer/src/service-a") == "service-a"
    assert sanitize_project_path("/Users/alice/workspace/mobile-app") == "mobile-app"
    # Empty or relative
    assert sanitize_project_path("") == ""
    assert sanitize_project_path(None) == ""
    assert sanitize_project_path("standalone-repo") == "standalone-repo"


def test_sanitize_repository_url():
    # Strips basic auth and personal access tokens
    raw1 = "https://x-access-token:ghp_123456789012345678901234567890@github.com/my-org/my-repo.git"
    assert sanitize_repository_url(raw1) == "https://github.com/my-org/my-repo.git"

    raw2 = "https://user:password@gitlab.com/group/project?token=secret123"
    assert sanitize_repository_url(raw2) == "https://gitlab.com/group/project"

    assert sanitize_repository_url(None) is None
    assert sanitize_repository_url("") is None
    assert sanitize_repository_url("https://github.com/owner/repo") == "https://github.com/owner/repo"


def test_sanitize_evidence_and_details():
    raw_code = (
        'const apiKey = "test_dummy_mock_key_value_12345";\n'
        'const token = "ghp_123456789012345678901234567890";\n'
        'const auth = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.doNotLeakThisSignature";'
    )
    cleaned = sanitize_snippet(raw_code)
    assert "test_dummy_mock_key" not in cleaned
    assert "[REDACTED]" in cleaned
    assert "ghp_" not in cleaned
    assert "[REDACTED_GITHUB_TOKEN]" in cleaned
    assert "[REDACTED_TOKEN]" in cleaned or "[REDACTED_JWT]" in cleaned

    # Evidence list sanitization
    evidence = [
        {"role": "frontend", "file": "src/api.ts", "line": 10, "source": 'password = "super_secret_pw"'},
    ]
    cleaned_ev = sanitize_evidence_list(evidence)
    assert "super_secret_pw" not in cleaned_ev[0]["source"]
    assert "[REDACTED]" in cleaned_ev[0]["source"]

    # Details dict sanitization
    details = {
        "header": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig",
        "nested": {"token": "ghp_abcdefghijklmnopqrstuvwxyz123456"},
    }
    cleaned_det = sanitize_details_dict(details)
    assert "ghp_abcdef" not in str(cleaned_det)
    assert "[REDACTED_GITHUB_TOKEN]" in cleaned_det["nested"]["token"]


# ---------------------------------------------------------------------------
# Priority 6: Safety Invariants
# ---------------------------------------------------------------------------
def test_safe_autofix_rules_invariant():
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})


# ---------------------------------------------------------------------------
# Priority 1, 2, 3: Live PostgreSQL Integration Tests
# ---------------------------------------------------------------------------
@pytest.fixture
def pg_session():
    db_url = get_raw_database_url()
    if not db_url or "sqlite" in db_url:
        pytest.skip("PostgreSQL live database not configured")
    engine = get_engine(db_url)
    SessionFactory = get_session_factory(engine)
    session = SessionFactory()
    try:
        yield session
    finally:
        session.close()


def test_auth_trigger_user_provisioning(pg_session):
    """Verify that inserting into auth.users automatically creates profile & user_preferences."""
    test_user_id = uuid.uuid4()
    test_email = f"auto_{test_user_id.hex[:8]}@example.com"
    full_name = "Automated Test User"

    try:
        # Insert user with metadata
        pg_session.execute(
            text("""
                INSERT INTO auth.users (id, email, raw_user_meta_data)
                VALUES (:id, :email, json_build_object('full_name', :full_name)::jsonb);
            """),
            {"id": test_user_id, "email": test_email, "full_name": full_name},
        )
        pg_session.commit()

        # Check profiles auto-creation
        profile = pg_session.query(Profile).filter_by(id=test_user_id).first()
        assert profile is not None
        assert profile.email == test_email
        assert profile.full_name == full_name

        # Check user_preferences auto-creation
        pref = pg_session.query(UserPreference).filter_by(user_id=test_user_id).first()
        assert pref is not None
        assert pref.theme == "system"
        assert pref.default_scan_mode == "deep"
        assert pref.enable_ai_advisory is False
        assert pref.auto_detect_openapi is True

    finally:
        # Cleanup
        pg_session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": test_user_id})
        pg_session.commit()

        # Cascade verified
        assert pg_session.query(Profile).filter_by(id=test_user_id).first() is None
        assert pg_session.query(UserPreference).filter_by(user_id=test_user_id).first() is None


def test_cross_user_scan_rejection(pg_session):
    """Verify that a scan cannot reference a project owned by a different user."""
    user_a = uuid.uuid4()
    user_b = uuid.uuid4()

    try:
        pg_session.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
            {"id": user_a, "email": f"a_{user_a.hex[:6]}@example.com"},
        )
        pg_session.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
            {"id": user_b, "email": f"b_{user_b.hex[:6]}@example.com"},
        )
        pg_session.commit()

        # User A owns Project A
        proj_a = Project(
            id=uuid.uuid4(),
            user_id=user_a,
            name="User A Project",
        )
        pg_session.add(proj_a)
        pg_session.commit()

        # Attempt to insert Scan with user_id = User B referencing Project A (owned by User A)
        invalid_scan = Scan(
            scan_id=f"scan_invalid_{uuid.uuid4().hex[:8]}",
            project_id=proj_a.id,
            user_id=user_b,  # CROSS-USER MISMATCH
            project_path="user-a-project",
        )
        pg_session.add(invalid_scan)
        with pytest.raises(Exception) as exc_info:
            pg_session.commit()

        # Must fail with composite foreign key constraint violation
        err_msg = str(exc_info.value).lower()
        assert "fk_scans_project_user" in err_msg or "foreign key" in err_msg
        pg_session.rollback()

    finally:
        pg_session.execute(text("DELETE FROM auth.users WHERE id IN (:id1, :id2)"), {"id1": user_a, "id2": user_b})
        pg_session.commit()


def test_cross_project_comparison_rejection(pg_session):
    """Verify that a scan comparison cannot compare scans from different projects."""
    user = uuid.uuid4()

    try:
        pg_session.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
            {"id": user, "email": f"u_{user.hex[:6]}@example.com"},
        )
        pg_session.commit()

        # Two different projects for the same user
        proj_1 = Project(id=uuid.uuid4(), user_id=user, name="Project 1")
        proj_2 = Project(id=uuid.uuid4(), user_id=user, name="Project 2")
        pg_session.add_all([proj_1, proj_2])
        pg_session.commit()

        # Scan 1 under Project 1, Scan 2 under Project 2
        scan_1 = Scan(scan_id=f"s1_{uuid.uuid4().hex[:6]}", project_id=proj_1.id, user_id=user, project_path="p1")
        scan_2 = Scan(scan_id=f"s2_{uuid.uuid4().hex[:6]}", project_id=proj_2.id, user_id=user, project_path="p2")
        pg_session.add_all([scan_1, scan_2])
        pg_session.commit()

        # Attempt to compare scan_1 (Project 1) and scan_2 (Project 2) under project_id = Project 1
        invalid_comp = ScanComparison(
            user_id=user,
            project_id=proj_1.id,
            base_scan_id=scan_1.id,
            target_scan_id=scan_2.id,  # CROSS-PROJECT MISMATCH
            comparison_data_json={},
        )
        pg_session.add(invalid_comp)
        with pytest.raises(Exception) as exc_info:
            pg_session.commit()

        err_msg = str(exc_info.value).lower()
        assert "fk_comparisons_target_scan_project_user" in err_msg or "foreign key" in err_msg
        pg_session.rollback()

    finally:
        pg_session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": user})
        pg_session.commit()


def test_row_level_security_enforcement(pg_session):
    """Verify that PostgreSQL RLS denies cross-user queries when executing under ROLE authenticated."""
    user_1 = uuid.uuid4()
    user_2 = uuid.uuid4()

    try:
        pg_session.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
            {"id": user_1, "email": f"u1_{user_1.hex[:6]}@example.com"},
        )
        pg_session.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
            {"id": user_2, "email": f"u2_{user_2.hex[:6]}@example.com"},
        )
        pg_session.commit()

        # Create Project and Scan for User 2
        proj_2 = Project(id=uuid.uuid4(), user_id=user_2, name="User 2 Secret Project")
        scan_2 = Scan(scan_id=f"s2_{uuid.uuid4().hex[:6]}", project_id=proj_2.id, user_id=user_2, project_path="p2")
        pg_session.add_all([proj_2, scan_2])
        pg_session.commit()

        # Add Finding to User 2's Scan
        finding_2 = Finding(
            finding_uid="FIND-U2-001",
            scan_id=scan_2.id,
            rule_id="API002",
            category="API Drift",
            severity="high",
            confidence=0.9,
            title="U2 Finding",
            message="Secret message",
            recommendation="Fix",
        )
        pg_session.add(finding_2)
        pg_session.commit()

        # Cache IDs to avoid lazy-loading under unprivileged role
        proj_2_id = proj_2.id
        scan_2_id = scan_2.id
        finding_2_id = finding_2.id
        pg_session.expunge_all()

        # Now simulate a request from User 1 under authenticated role
        # We start a scoped sub-transaction with ROLE authenticated and auth.uid() = User 1
        pg_session.execute(text("SET LOCAL ROLE authenticated;"))
        pg_session.execute(text(f"SET LOCAL \"request.jwt.claim.sub\" = '{user_1}';"))

        # User 1 queries projects: should NOT see User 2's project
        visible_projects = pg_session.execute(text("SELECT id FROM public.projects;")).fetchall()
        assert not any(p[0] == proj_2_id for p in visible_projects)

        # User 1 queries scans: should NOT see User 2's scan
        visible_scans = pg_session.execute(text("SELECT id FROM public.scans;")).fetchall()
        assert not any(s[0] == scan_2_id for s in visible_scans)

        # User 1 queries findings: should NOT see User 2's finding
        visible_findings = pg_session.execute(text("SELECT id FROM public.findings;")).fetchall()
        assert not any(f[0] == finding_2_id for f in visible_findings)

        # Attempt unauthorized INSERT under User 2's id by User 1 session: must fail RLS
        with pytest.raises(Exception) as exc_info:
            pg_session.execute(
                text("INSERT INTO public.projects (id, user_id, name) VALUES (:id, :user_id, 'Hacked');"),
                {"id": uuid.uuid4(), "user_id": user_2},
            )
        err_str = str(exc_info.value).lower()
        assert "row-level security" in err_str or "permission denied" in err_str

        pg_session.rollback()

    finally:
        pg_session.rollback()
        pg_session.execute(text("RESET ROLE;"))
        pg_session.commit()
        pg_session.execute(text("DELETE FROM auth.users WHERE id IN (:id1, :id2)"), {"id1": user_1, "id2": user_2})
        pg_session.commit()
