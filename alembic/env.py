import sys
from logging.config import fileConfig
from pathlib import Path

from sqlalchemy import create_engine, pool, engine_from_config
from alembic import context

# Ensure ghostflow package is importable
_alembic_dir = Path(__file__).resolve().parent
_project_root = _alembic_dir.parent
_backend_scanner = _project_root / "backend" / "scanner"
for _p in [str(_project_root), str(_backend_scanner)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from ghostflow.db import Base
from ghostflow.database import get_raw_database_url
from ghostflow.db.session import normalize_sqlalchemy_url

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def include_object(object, name, type_, reflected, compare_to):
    """Exclude managed Supabase schemas (like auth.users) from migration generation."""
    if type_ == "table" and getattr(object, "schema", None) == "auth":
        return False
    return True


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    raw_url = get_raw_database_url()
    url = normalize_sqlalchemy_url(raw_url) if raw_url else config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=include_object,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    raw_url = get_raw_database_url()
    if raw_url:
        connectable = create_engine(
            normalize_sqlalchemy_url(raw_url),
            poolclass=pool.NullPool,
        )
    else:
        connectable = engine_from_config(
            config.get_section(config.config_ini_section, {}),
            prefix="sqlalchemy.",
            poolclass=pool.NullPool,
        )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_object=include_object,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
