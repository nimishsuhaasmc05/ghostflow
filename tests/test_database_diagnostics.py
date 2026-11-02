"""Tests for GhostFlow Database Schema Diagnostics (DB001-DB007).

Validates static inspection of SQLAlchemy ORM models and Alembic migrations.
"""

from __future__ import annotations

import textwrap
from pathlib import Path
import pytest

from ghostflow.db_diagnostics import analyze_database_diagnostics


def test_db001_model_table_missing_from_migrations(tmp_path: Path):
    """DB001: Model declared in SQLAlchemy but has no corresponding table in migrations."""
    # Create backend model
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)
            name = Column(String(50))

        class Product(Base):
            __tablename__ = "products"
            id = Column(Integer, primary_key=True)
            title = Column(String(100))
        """),
        encoding="utf-8",
    )

    # Create alembic migration that only creates "users", leaving "products" missing
    versions_dir = tmp_path / "alembic" / "versions"
    versions_dir.mkdir(parents=True)
    (versions_dir / "0001_create_users.py").write_text(
        textwrap.dedent("""
        revision = "0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "users",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("name", sa.String(50)),
            )
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db001_findings = [f for f in findings if f.rule_id == "DB001"]

    assert len(db001_findings) == 1
    assert "products" in db001_findings[0].title
    assert db001_findings[0].severity == "high"
    assert db001_findings[0].category == "Database Schema"


def test_db002_missing_column(tmp_path: Path):
    """DB002: Model defines a column missing in migration, or vice-versa."""
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)
            email = Column(String(100))
            bio = Column(String(255))  # missing in migration!
        """),
        encoding="utf-8",
    )

    versions_dir = tmp_path / "alembic" / "versions"
    versions_dir.mkdir(parents=True)
    (versions_dir / "0001_create_users.py").write_text(
        textwrap.dedent("""
        revision = "0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "users",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("email", sa.String(100)),
            )
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db002_findings = [f for f in findings if f.rule_id == "DB002"]

    assert any("bio" in f.title and "users" in f.title for f in db002_findings)


def test_db003_column_type_mismatch(tmp_path: Path):
    """DB003: Model and migration have conflicting column types."""
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class Order(Base):
            __tablename__ = "orders"
            id = Column(Integer, primary_key=True)
            amount = Column(Integer)  # Model has Integer
        """),
        encoding="utf-8",
    )

    versions_dir = tmp_path / "alembic" / "versions"
    versions_dir.mkdir(parents=True)
    (versions_dir / "0001_create_orders.py").write_text(
        textwrap.dedent("""
        revision = "0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "orders",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("amount", sa.String()),  # Migration has String
            )
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db003_findings = [f for f in findings if f.rule_id == "DB003"]

    assert len(db003_findings) == 1
    assert "amount" in db003_findings[0].title
    assert "integer" in db003_findings[0].message.lower()
    assert "string" in db003_findings[0].message.lower()


def test_db004_nullable_default_mismatch(tmp_path: Path):
    """DB004: Model enforces NOT NULL without default, but migration marks nullable."""
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class Profile(Base):
            __tablename__ = "profiles"
            id = Column(Integer, primary_key=True)
            display_name = Column(String(50), nullable=False)
        """),
        encoding="utf-8",
    )

    versions_dir = tmp_path / "alembic" / "versions"
    versions_dir.mkdir(parents=True)
    (versions_dir / "0001_create_profiles.py").write_text(
        textwrap.dedent("""
        revision = "0001"
        down_revision = None

        from alembic import op
        import sqlalchemy as sa

        def upgrade():
            op.create_table(
                "profiles",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("display_name", sa.String(50), nullable=True),
            )
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db004_findings = [f for f in findings if f.rule_id == "DB004"]

    assert len(db004_findings) == 1
    assert "display_name" in db004_findings[0].title


def test_db005_foreign_key_target_inconsistency(tmp_path: Path):
    """DB005: Model defines ForeignKey targeting nonexistent table or column."""
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, String, ForeignKey
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)

        class Post(Base):
            __tablename__ = "posts"
            id = Column(Integer, primary_key=True)
            author_id = Column(Integer, ForeignKey("users.nonexistent_col"))
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db005_findings = [f for f in findings if f.rule_id == "DB005"]

    assert len(db005_findings) == 1
    assert "nonexistent_col" in db005_findings[0].title


def test_db006_unindexed_foreign_key(tmp_path: Path):
    """DB006: Model foreign key column is not indexed."""
    models_py = tmp_path / "models.py"
    models_py.write_text(
        textwrap.dedent("""
        from sqlalchemy import Column, Integer, ForeignKey
        from sqlalchemy.orm import declarative_base

        Base = declarative_base()

        class User(Base):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True)

        class Post(Base):
            __tablename__ = "posts"
            id = Column(Integer, primary_key=True)
            author_id = Column(Integer, ForeignKey("users.id"))  # unindexed!
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db006_findings = [f for f in findings if f.rule_id == "DB006"]

    assert len(db006_findings) == 1
    assert "author_id" in db006_findings[0].title


def test_db007_broken_migration_revision_chain(tmp_path: Path):
    """DB007: Alembic migration has missing down_revision or multiple unmerged heads."""
    versions_dir = tmp_path / "alembic" / "versions"
    versions_dir.mkdir(parents=True)

    # 0001
    (versions_dir / "0001_init.py").write_text(
        textwrap.dedent("""
        revision = "rev_1"
        down_revision = None

        def upgrade():
            pass
        """),
        encoding="utf-8",
    )

    # 0002 points to nonexistent revision rev_999
    (versions_dir / "0002_orphan.py").write_text(
        textwrap.dedent("""
        revision = "rev_2"
        down_revision = "rev_999"

        def upgrade():
            pass
        """),
        encoding="utf-8",
    )

    findings = analyze_database_diagnostics(tmp_path)
    db007_findings = [f for f in findings if f.rule_id == "DB007"]

    assert len(db007_findings) >= 1
    assert any("rev_999" in f.message for f in db007_findings)
