"""add_scanner_version_to_scans

Revision ID: 7a3c8e1d2f9b
Revises: 66b2a24af313
Create Date: 2026-11-01 23:25:00.000000

Additive migration: add optional scanner_version column to scans table.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7a3c8e1d2f9b'
down_revision: Union[str, Sequence[str], None] = '66b2a24af313'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('scans', sa.Column('scanner_version', sa.String(length=32), nullable=True))


def downgrade() -> None:
    op.drop_column('scans', 'scanner_version')
