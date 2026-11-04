from __future__ import annotations
import pytest
from starlette.testclient import TestClient
from backend.api.main import app


def test_cors_preflight_standard_origin():
    """Verify OPTIONS preflight request from standard dev origin is accepted with credentials."""
    client = TestClient(app)
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert response.headers.get("access-control-allow-credentials") == "true"
    assert "GET" in response.headers.get("access-control-allow-methods", "")


def test_cors_preflight_custom_loopback_preview_origin():
    """Verify OPTIONS preflight request from dynamic preview port (e.g. 5189) is accepted."""
    client = TestClient(app)
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://127.0.0.1:5189",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://127.0.0.1:5189"
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_cors_actual_frontend_get_request():
    """Verify actual GET request with Origin header receives CORS headers."""
    client = TestClient(app)
    response = client.get(
        "/api/health",
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "ghostflow-local-scanner"}
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_cors_actual_frontend_post_request():
    """Verify actual POST preflight and request from preview server is accepted."""
    client = TestClient(app)
    response = client.post(
        "/api/projects/validate-github",
        json={"repo_url": "https://github.com/fastapi/fastapi"},
        headers={"Origin": "http://127.0.0.1:4173"},
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://127.0.0.1:4173"
    assert response.headers.get("access-control-allow-credentials") == "true"


def test_cors_rejection_untrusted_origin():
    """Verify untrusted origin is rejected and receives no Access-Control-Allow-Origin."""
    client = TestClient(app)
    # Preflight from malicious origin
    response_preflight = client.options(
        "/api/health",
        headers={
            "Origin": "http://malicious-attacker.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    # Starlette CORSMiddleware responds with 400 for disallowed preflight origins
    assert response_preflight.status_code == 400
    assert "access-control-allow-origin" not in response_preflight.headers

    # Actual request from malicious origin
    response_get = client.get(
        "/api/health",
        headers={"Origin": "http://malicious-attacker.com"},
    )
    assert response_get.status_code == 200  # API handler may succeed, but CORS header is withheld
    assert "access-control-allow-origin" not in response_get.headers


def test_cors_rejection_domain_spoofing_attempts():
    """Verify domain suffix spoofing attempts are strictly rejected."""
    client = TestClient(app)
    spoofed_origins = [
        "http://localhost.evil.com",
        "http://127.0.0.1.attacker.org",
        "https://evil-localhost.com:5173",
        "http://not-localhost:5173",
    ]
    for origin in spoofed_origins:
        resp = client.options(
            "/api/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert resp.status_code == 400
        assert "access-control-allow-origin" not in resp.headers


def test_cors_production_mode_disables_dynamic_loopback_regex(monkeypatch):
    """Verify that in production mode, dynamic loopback regex is disabled and only explicit allowlist is honored."""
    import importlib
    monkeypatch.setenv("GHOSTFLOW_ENV", "production")
    monkeypatch.setenv("GHOSTFLOW_ALLOWED_ORIGINS", "https://app.ghostflow.dev")

    import backend.api.main as main_mod
    importlib.reload(main_mod)

    prod_client = TestClient(main_mod.app)

    # 1. Configured production origin must succeed
    resp_prod = prod_client.options(
        "/api/health",
        headers={
            "Origin": "https://app.ghostflow.dev",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp_prod.status_code == 200
    assert resp_prod.headers.get("access-control-allow-origin") == "https://app.ghostflow.dev"

    # 2. Arbitrary loopback preview port must be rejected in production mode
    resp_loopback = prod_client.options(
        "/api/health",
        headers={
            "Origin": "http://127.0.0.1:5189",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp_loopback.status_code == 400
    assert "access-control-allow-origin" not in resp_loopback.headers

    # Clean up and reload for subsequent dev-mode tests
    monkeypatch.delenv("GHOSTFLOW_ENV", raising=False)
    monkeypatch.delenv("GHOSTFLOW_ALLOWED_ORIGINS", raising=False)
    importlib.reload(main_mod)

