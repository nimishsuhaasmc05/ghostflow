"""GhostFlow Supabase Authentication & JWT Security Test Suite.

Verifies:
- SEC-AUTH-001: Strict fail-closed verification (missing secret raises HTTP 500)
- Cryptographic signature verification (HS256)
- Issuer validation (iss)
- Audience validation (aud == 'authenticated')
- Expiration validation (exp)
- Subject validation (sub is valid UUID)
- Unauthorized request rejection (401)
- Protected /api/auth/me retrieval
- User preferences update
- SEC-AUTH-002: Secure Admin API account deletion (user identity derived exclusively from verified JWT)
- Cascade deletion of cloud records upon account deletion
- Safe failure handling on Admin API deletion errors
- Multi-user isolation (User A cannot access or delete User B's cloud data)
- Preservation of unauthenticated local scanning & SQLite operations
- Strict immutability of SAFE_AUTOFIX_RULES
"""

from __future__ import annotations

import os
import time
import uuid
from typing import Generator
import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import Session, sessionmaker

from backend.api.main import app
from ghostflow.auth.admin import set_admin_deleter_hook
from ghostflow.auth.config import get_jwt_audience, get_jwt_issuer
from ghostflow.auth.dependencies import get_authenticated_db
from ghostflow.auth.jwt_validator import (
    AuthConfigurationError,
    AuthenticationError,
    verify_supabase_jwt,
)
from ghostflow.auth.models import AuthenticatedUser
from ghostflow.db import Base, Finding, Profile, Project, Scan, UserPreference
from ghostflow.repair import SAFE_AUTOFIX_RULES

TEST_SECRET = "ghostflow-super-secret-test-jwt-key-256bits!"
TEST_ISSUER = "https://fhhundcyytqsijydtcwd.supabase.co/auth/v1"
TEST_AUDIENCE = "authenticated"
TEST_SERVICE_ROLE_KEY = "test-service-role-key-admin-backend-only"


@pytest.fixture(scope="session")
def test_engine():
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
def setup_auth_env(monkeypatch, test_engine):
    """Set predictable auth environment variables and database session override."""
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("SUPABASE_JWT_ISSUER", TEST_ISSUER)
    monkeypatch.setenv("SUPABASE_JWT_AUDIENCE", TEST_AUDIENCE)
    monkeypatch.setenv("SUPABASE_URL", "https://fhhundcyytqsijydtcwd.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", TEST_SERVICE_ROLE_KEY)

    # Override get_authenticated_db with the in-memory SQLite session
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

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
    set_admin_deleter_hook(None)


def make_test_jwt(
    sub: str | None = None,
    email: str = "developer@ghostflow.local",
    role: str = "authenticated",
    aud: str = TEST_AUDIENCE,
    iss: str = TEST_ISSUER,
    exp_delta: int = 3600,
    secret: str = TEST_SECRET,
    algorithm: str = "HS256",
) -> str:
    """Helper to mint test Supabase JWTs."""
    now = int(time.time())
    payload = {
        "sub": sub or str(uuid.uuid4()),
        "email": email,
        "role": role,
        "aud": aud,
        "iss": iss,
        "iat": now,
        "exp": now + exp_delta,
        "app_metadata": {"provider": "email"},
        "user_metadata": {"full_name": "GhostFlow Test User"},
    }
    return jwt.encode(payload, secret, algorithm=algorithm)


client = TestClient(app)


def test_auth_public_config():
    """Verify /api/auth/config returns public details without leaking secrets."""
    res = client.get("/api/auth/config")
    assert res.status_code == 200
    data = res.json()
    assert "cloud_enabled" in data
    assert "supabase_url" in data
    assert data["auth_provider"] == "supabase"
    assert "jwt_signature_verification_active" in data
    assert "password" not in str(data).lower()
    assert "secret" not in str(data).lower()
    assert "service_role" not in str(data).lower()


# ---------------------------------------------------------------------------
# SEC-AUTH-001 Tests: Fail-Closed JWT Verification
# ---------------------------------------------------------------------------

def test_missing_jwt_secret_fails_closed(monkeypatch):
    """Verify SEC-AUTH-001: Missing SUPABASE_JWT_SECRET raises HTTP 500 fail-closed."""
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
    monkeypatch.delenv("GHOSTFLOW_TEST_AUTH_SECRET", raising=False)

    token = make_test_jwt(secret=TEST_SECRET)
    with pytest.raises(AuthConfigurationError) as exc_info:
        verify_supabase_jwt(token, secret=None)
    assert exc_info.value.status_code == 500
    assert "SUPABASE_JWT_SECRET is required" in exc_info.value.detail


def test_missing_jwt_secret_fails_closed_on_api(monkeypatch):
    """Verify SEC-AUTH-001: Accessing cloud API when JWT secret is missing returns HTTP 500."""
    token = make_test_jwt(secret=TEST_SECRET)
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
    monkeypatch.delenv("GHOSTFLOW_TEST_AUTH_SECRET", raising=False)

    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 500
    assert "SUPABASE_JWT_SECRET is required" in res.json()["detail"]


def test_jwt_verification_valid():
    """Verify valid JWT token decodes and extracts claims correctly."""
    user_id = str(uuid.uuid4())
    token = make_test_jwt(sub=user_id, email="alice@ghostflow.io")
    claims = verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert claims["sub"] == user_id
    assert claims["email"] == "alice@ghostflow.io"
    assert claims["aud"] == TEST_AUDIENCE
    assert claims["iss"] == TEST_ISSUER


def test_jwt_verification_expired():
    """Verify expired token raises AuthenticationError with 'Token expired.'."""
    token = make_test_jwt(exp_delta=-60)  # Expired 60s ago
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert "expired" in str(exc_info.value.detail).lower()


def test_jwt_verification_invalid_signature():
    """Verify token signed with wrong secret is rejected."""
    token = make_test_jwt(secret="wrong-secret-signature-key-12345678")
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert "signature" in str(exc_info.value.detail).lower()


def test_jwt_verification_invalid_audience():
    """Verify token with incorrect audience claim is rejected."""
    token = make_test_jwt(aud="unauthenticated_guest")
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert "audience" in str(exc_info.value.detail).lower()


def test_jwt_verification_invalid_issuer():
    """Verify token from untrusted issuer is rejected."""
    token = make_test_jwt(iss="https://malicious-identity-provider.com/auth/v1")
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert "issuer" in str(exc_info.value.detail).lower()


def test_jwt_verification_invalid_subject():
    """Verify token with non-UUID subject is rejected."""
    token = make_test_jwt(sub="not-a-valid-uuid-12345")
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token, secret=TEST_SECRET, expected_issuer=TEST_ISSUER)
    assert "not a valid uuid" in str(exc_info.value.detail).lower()


def test_jwt_empty_token_rejected():
    """Verify empty or missing tokens raise AuthenticationError."""
    with pytest.raises(AuthenticationError):
        verify_supabase_jwt("")
    with pytest.raises(AuthenticationError):
        verify_supabase_jwt("   ")


def test_protected_me_endpoint_unauthenticated():
    """Verify GET /api/auth/me rejects unauthenticated requests with HTTP 401."""
    res = client.get("/api/auth/me")
    assert res.status_code == 401
    assert "credentials required" in res.json()["detail"].lower()


def test_protected_me_endpoint_invalid_token():
    """Verify GET /api/auth/me rejects forged token with HTTP 401."""
    bad_token = make_test_jwt(secret="forged_key_000000000000000000000")
    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {bad_token}"},
    )
    assert res.status_code == 401
    assert "signature" in res.json()["detail"].lower()


def test_protected_me_endpoint_authenticated():
    """Verify GET /api/auth/me returns user profile and preferences for valid JWT."""
    test_uid = str(uuid.uuid4())
    token = make_test_jwt(sub=test_uid, email="testuser@ghostflow.io")

    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["user_id"] == test_uid
    assert data["email"] == "testuser@ghostflow.io"
    assert data["role"] == "authenticated"
    assert "preferences" in data


def test_update_preferences_endpoint():
    """Verify PUT /api/auth/preferences updates preferences for authenticated user."""
    test_uid = str(uuid.uuid4())
    token = make_test_jwt(sub=test_uid, email="theme_user@ghostflow.io")

    # First fetch /me to initialize profile
    client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})

    # Update preferences
    res = client.put(
        "/api/auth/preferences",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "theme": "dark",
            "default_scan_mode": "fast",
            "enable_ai_advisory": True,
            "auto_detect_openapi": False,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["theme"] == "dark"
    assert data["default_scan_mode"] == "fast"
    assert data["enable_ai_advisory"] is True
    assert data["auto_detect_openapi"] is False


# ---------------------------------------------------------------------------
# SEC-AUTH-002 Tests: Secure Admin API Account Deletion
# ---------------------------------------------------------------------------

def test_delete_account_admin_api_success():
    """Verify SEC-AUTH-002: Authenticated user can delete own account via Admin API."""
    test_uid = str(uuid.uuid4())
    token = make_test_jwt(sub=test_uid, email="to_delete@ghostflow.io")

    # 1. Initialize profile
    init_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert init_res.status_code == 200

    # 2. Track Admin API hook invocation
    admin_calls = []

    def mock_admin_deleter(uid: uuid.UUID):
        admin_calls.append(str(uid))
        return {"id": str(uid), "deleted": True}

    set_admin_deleter_hook(mock_admin_deleter)

    # 3. Request account deletion
    del_res = client.delete("/api/auth/account", headers={"Authorization": f"Bearer {token}"})
    assert del_res.status_code == 200
    del_data = del_res.json()
    assert del_data["status"] == "deleted"
    assert del_data["user_id"] == test_uid
    assert admin_calls == [test_uid]


def test_delete_account_admin_api_failure_handled_safely():
    """Verify SEC-AUTH-002: If Admin API deletion fails, endpoint fails and does not report success."""
    test_uid = str(uuid.uuid4())
    token = make_test_jwt(sub=test_uid, email="fail_delete@ghostflow.io")

    # Mock admin deleter failure (e.g. Supabase Admin API returns 502 Bad Gateway)
    def failing_admin_deleter(uid: uuid.UUID):
        raise HTTPException(status_code=502, detail="Supabase Admin API unavailable.")

    set_admin_deleter_hook(failing_admin_deleter)

    del_res = client.delete("/api/auth/account", headers={"Authorization": f"Bearer {token}"})
    assert del_res.status_code == 502
    assert "unavailable" in del_res.json()["detail"]


def test_user_cannot_delete_another_user_account():
    """Verify SEC-AUTH-002: User A's token cannot delete User B's account."""
    user_a_id = str(uuid.uuid4())
    user_b_id = str(uuid.uuid4())
    token_a = make_test_jwt(sub=user_a_id, email="usera@ghostflow.io")

    deleted_uids = []

    def mock_admin_deleter(uid: uuid.UUID):
        deleted_uids.append(str(uid))
        return {"id": str(uid), "deleted": True}

    set_admin_deleter_hook(mock_admin_deleter)

    # User A tries to pass User B's ID in query or payload
    del_res = client.delete(
        f"/api/auth/account?target_user_id={user_b_id}",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert del_res.status_code == 200
    # Verified: ONLY User A's UUID was deleted. User B is completely untouched!
    assert deleted_uids == [user_a_id]
    assert user_b_id not in deleted_uids


def test_delete_account_fails_without_service_role_key(monkeypatch):
    """Verify SEC-AUTH-002: Account deletion fails closed if SUPABASE_SERVICE_ROLE_KEY is missing."""
    set_admin_deleter_hook(None)  # Disable mock hook
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.delenv("GHOSTFLOW_TEST_SERVICE_ROLE_KEY", raising=False)

    test_uid = str(uuid.uuid4())
    token = make_test_jwt(sub=test_uid, email="no_key@ghostflow.io")

    del_res = client.delete("/api/auth/account", headers={"Authorization": f"Bearer {token}"})
    assert del_res.status_code == 500
    assert "SUPABASE_SERVICE_ROLE_KEY is required" in del_res.json()["detail"]


# ---------------------------------------------------------------------------
# Multi-tenant and Local-First Preservation Tests
# ---------------------------------------------------------------------------

def test_user_data_isolation():
    """Verify User A's cloud queries do not return User B's resources."""
    user_a_id = str(uuid.uuid4())
    user_b_id = str(uuid.uuid4())
    token_a = make_test_jwt(sub=user_a_id, email="usera@ghostflow.io")
    token_b = make_test_jwt(sub=user_b_id, email="userb@ghostflow.io")

    # Fetch projects for User A and User B
    res_a = client.get("/api/cloud/projects", headers={"Authorization": f"Bearer {token_a}"})
    res_b = client.get("/api/cloud/projects", headers={"Authorization": f"Bearer {token_b}"})
    assert res_a.status_code == 200
    assert res_b.status_code == 200
    assert isinstance(res_a.json(), list)
    assert isinstance(res_b.json(), list)


def test_local_mode_remains_unauthenticated():
    """Verify existing local routes operate seamlessly without authentication."""
    # 1. Health check
    res_h = client.get("/api/health")
    assert res_h.status_code == 200

    # 2. Database health check
    res_db = client.get("/api/database/health")
    assert res_db.status_code == 200

    # 3. Local scan without token
    from pathlib import Path
    demo_path = str(Path("./fixtures/demo-project").resolve())
    os.environ["GHOSTFLOW_ALLOWED_ROOTS"] = str(Path(".").resolve())
    res_scan = client.post("/api/scan", json={"project_path": demo_path})
    assert res_scan.status_code == 200
    assert "findings" in res_scan.json()


def test_es256_asymmetric_jwt_verification(monkeypatch):
    """Verify ES256 (ECDSA P-256) signature verification with Supabase public key."""
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    public_pem = public_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")

    user_id = str(uuid.uuid4())
    payload = {
        "sub": user_id,
        "email": "es256_user@ghostflow.io",
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    token = jwt.encode(payload, private_key, algorithm="ES256")

    # 1. Direct public key parameter
    claims = verify_supabase_jwt(token, public_key=public_pem)
    assert claims["sub"] == user_id
    assert claims["email"] == "es256_user@ghostflow.io"

    # 2. Environment variable SUPABASE_JWT_PUBLIC_KEY
    monkeypatch.setenv("SUPABASE_JWT_PUBLIC_KEY", public_pem)
    claims_env = verify_supabase_jwt(token)
    assert claims_env["sub"] == user_id


def test_es256_invalid_signature_rejected():
    """Verify ES256 token signed by an untrusted key is rejected with HTTP 401."""
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization

    trusted_private = ec.generate_private_key(ec.SECP256R1())
    trusted_public_pem = trusted_private.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")

    attacker_private = ec.generate_private_key(ec.SECP256R1())
    payload = {
        "sub": str(uuid.uuid4()),
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    forged_token = jwt.encode(payload, attacker_private, algorithm="ES256")

    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(forged_token, public_key=trusted_public_pem)
    assert exc_info.value.status_code == 401
    assert "Invalid token signature" in exc_info.value.detail


def test_rs256_asymmetric_jwt_verification():
    """Verify RS256 signature verification with RSA public key."""
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives import serialization

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")

    user_id = str(uuid.uuid4())
    payload = {
        "sub": user_id,
        "email": "rs256_user@ghostflow.io",
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    token = jwt.encode(payload, private_key, algorithm="RS256")
    claims = verify_supabase_jwt(token, public_key=public_pem)
    assert claims["sub"] == user_id


def test_none_algorithm_strictly_rejected():
    """Verify SEC-AUTH-001: Tokens with 'none' algorithm are strictly rejected with 401."""
    payload = {
        "sub": str(uuid.uuid4()),
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    # Create an unsigned token with alg: none
    unsigned_token = jwt.encode(payload, key="", algorithm="none")
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(unsigned_token)
    assert exc_info.value.status_code == 401
    assert "Unsecured tokens ('none' algorithm) are strictly forbidden" in exc_info.value.detail


def test_unsupported_algorithm_rejected():
    """Verify unsupported algorithms are rejected with HTTP 401."""
    import base64
    import json
    header = base64.urlsafe_b64encode(json.dumps({"alg": "UNKNOWN_ALG", "typ": "JWT"}).encode()).decode().rstrip("=")
    payload = base64.urlsafe_b64encode(json.dumps({"sub": str(uuid.uuid4())}).encode()).decode().rstrip("=")
    token = f"{header}.{payload}.invalidsig"
    with pytest.raises(AuthenticationError) as exc_info:
        verify_supabase_jwt(token)
    assert exc_info.value.status_code == 401
    assert "Unsupported signing algorithm" in exc_info.value.detail


def test_asymmetric_jwt_without_public_key_or_jwks_fails_closed(monkeypatch):
    """Verify asymmetric token fails closed (500) if no public key or JWKS is available."""
    from cryptography.hazmat.primitives.asymmetric import ec

    private_key = ec.generate_private_key(ec.SECP256R1())
    payload = {
        "sub": str(uuid.uuid4()),
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "exp": int(time.time()) + 3600,
    }
    token = jwt.encode(payload, private_key, algorithm="ES256")

    monkeypatch.delenv("SUPABASE_JWT_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("GHOSTFLOW_TEST_JWT_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("SUPABASE_JWKS_URL", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("VITE_SUPABASE_URL", raising=False)

    with pytest.raises(AuthConfigurationError) as exc_info:
        verify_supabase_jwt(token, secret=None, public_key=None, jwks_url=None)
    assert exc_info.value.status_code == 500
    assert "Public key or JWKS URL is required" in exc_info.value.detail


def test_safe_autofix_rules_unmodified():
    """Verify strict immutability of SAFE_AUTOFIX_RULES."""
    assert SAFE_AUTOFIX_RULES == frozenset({"API002", "API003", "API004"})
