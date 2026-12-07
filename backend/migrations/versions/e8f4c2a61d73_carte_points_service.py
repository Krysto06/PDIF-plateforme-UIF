"""carte : communes et points de service

Revision ID: e8f4c2a61d73
Revises: d5e1a8b39c42
Create Date: 2026-12-07 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "e8f4c2a61d73"
down_revision: Union[str, Sequence[str], None] = "d5e1a8b39c42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "commune",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=False),
        sa.Column("nom", sa.String(length=120), nullable=False),
        sa.Column("nom_source", sa.String(length=120), nullable=False),
        sa.Column("departement_code", sa.String(length=10), nullable=False),
        sa.Column("lon", sa.Float(), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_table(
        "point_service",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("type", sa.String(length=20), nullable=False),
        sa.Column("institution", sa.String(length=120), nullable=False),
        sa.Column("lieu", sa.String(length=250), nullable=False),
        sa.Column("commune_id", sa.Integer(), nullable=True),
        sa.Column("departement_code", sa.String(length=10), nullable=True),
        sa.Column("a_verifier", sa.Boolean(), nullable=False),
        sa.Column("source", sa.String(length=250), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["commune_id"], ["commune.id"]),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("point_service")
    op.drop_table("commune")
