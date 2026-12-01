"""message_audit.invoice_id (OPS-01) — sem FK, sem backfill

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-01 16:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("message_audit", sa.Column("invoice_id", sa.Integer(), nullable=True))
    op.create_index("ix_message_audit_invoice_id", "message_audit", ["invoice_id"])


def downgrade() -> None:
    op.drop_index("ix_message_audit_invoice_id", table_name="message_audit")
    op.drop_column("message_audit", "invoice_id")
