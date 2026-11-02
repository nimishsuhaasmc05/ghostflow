"""Unit tests for GhostFlow database connection & health verification layer."""

import os
from unittest.mock import patch
from ghostflow.database import (
    get_raw_database_url,
    redact_database_url,
    get_database_engine,
    parse_pg_connection_parameters,
    check_database_health,
)


def test_redact_database_url():
    # Standard PostgreSQL URL with password
    url = "postgresql://postgres:SuperSecretPassword123@db.fhhundcyytqsijydtcwd.supabase.co:5432/postgres"
    redacted = redact_database_url(url)
    assert "SuperSecretPassword123" not in redacted
    assert "postgres:***@db.fhhundcyytqsijydtcwd.supabase.co:5432/postgres" in redacted

    # None or empty URL
    assert redact_database_url(None) == ""
    assert redact_database_url("") == ""


def test_database_engine_detection():
    with patch.dict(os.environ, {"DATABASE_URL": ""}):
        assert get_database_engine() == "sqlite"

    with patch.dict(os.environ, {"DATABASE_URL": "postgresql://postgres:pw@localhost:5432/db"}):
        assert get_database_engine() == "postgresql"

    with patch.dict(os.environ, {"DATABASE_URL": "postgres://postgres:pw@localhost:5432/db"}):
        assert get_database_engine() == "postgresql"


def test_parse_pg_connection_parameters():
    url = "postgresql://myuser:mypass@db.example.com:6543/mydb"
    params = parse_pg_connection_parameters(url)
    assert params["engine"] == "postgresql"
    assert params["host"] == "db.example.com"
    assert params["port"] == 6543
    assert params["database"] == "mydb"
    assert params["username"] == "myuser"
    assert "mypass" not in str(params)


def test_sqlite_fallback_health(tmp_path):
    with patch.dict(os.environ, {"DATABASE_URL": "", "GHOSTFLOW_HISTORY_DIR": str(tmp_path)}):
        res = check_database_health()
        assert res["engine"] == "sqlite"
        assert res["status"] == "connected"
        assert "url_redacted" in res
