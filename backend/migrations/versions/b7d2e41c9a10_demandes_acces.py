"""demandes d'accès des directions

Revision ID: b7d2e41c9a10
Revises: 228456341051
Create Date: 2026-12-07 09:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b7d2e41c9a10"
down_revision: Union[str, Sequence[str], None] = "228456341051"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "demande_acces",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nom", sa.String(length=200), nullable=False),
        sa.Column("email", sa.String(length=120), nullable=False),
        sa.Column("direction_id", sa.Integer(), nullable=True),
        sa.Column("direction_autre", sa.String(length=200), nullable=True),
        sa.Column("statut", sa.String(length=15), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), nullable=False),
        sa.Column("traitee_par", sa.String(length=120), nullable=True),
        sa.Column("traitee_le", sa.DateTime(timezone=True), nullable=True),
        sa.Column("commentaire", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["direction_id"], ["direction.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_demande_acces_email", "demande_acces", ["email"])


def downgrade() -> None:
    op.drop_index("ix_demande_acces_email", table_name="demande_acces")
    op.drop_table("demande_acces")
