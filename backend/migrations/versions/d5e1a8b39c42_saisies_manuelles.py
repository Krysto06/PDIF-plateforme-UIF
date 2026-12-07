"""saisies manuelles de données

Revision ID: d5e1a8b39c42
Revises: c3a9f5e27b11
Create Date: 2026-12-07 11:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d5e1a8b39c42"
down_revision: Union[str, Sequence[str], None] = "c3a9f5e27b11"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "saisie_donnee",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("indicateur_code", sa.String(length=20), nullable=False),
        sa.Column("annee", sa.Integer(), nullable=False),
        sa.Column("trimestre", sa.Integer(), nullable=True),
        sa.Column("departement_code", sa.String(length=10), nullable=True),
        sa.Column("sexe", sa.String(length=5), nullable=False),
        sa.Column("valeur", sa.Float(), nullable=False),
        sa.Column("source_code", sa.String(length=20), nullable=False),
        sa.Column("reference", sa.String(length=300), nullable=False),
        sa.Column("commentaire", sa.Text(), nullable=True),
        sa.Column("statut", sa.String(length=15), nullable=False),
        sa.Column("auteur", sa.String(length=120), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), nullable=False),
        sa.Column("validee_par", sa.String(length=120), nullable=True),
        sa.Column("validee_le", sa.DateTime(timezone=True), nullable=True),
        sa.Column("motif_renvoi", sa.Text(), nullable=True),
        sa.Column("chargement_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["chargement_id"], ["chargement.id"]),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("saisie_donnee")
