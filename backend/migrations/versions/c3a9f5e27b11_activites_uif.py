"""activités de l'UIF

Revision ID: c3a9f5e27b11
Revises: b7d2e41c9a10
Create Date: 2026-12-07 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c3a9f5e27b11"
down_revision: Union[str, Sequence[str], None] = "b7d2e41c9a10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "activite",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("type_activite", sa.String(length=60), nullable=False),
        sa.Column("type_autre", sa.String(length=200), nullable=True),
        sa.Column("titre", sa.String(length=250), nullable=False),
        sa.Column("date_debut", sa.Date(), nullable=False),
        sa.Column("date_fin", sa.Date(), nullable=False),
        sa.Column("departement_id", sa.Integer(), nullable=False),
        sa.Column("commune", sa.String(length=120), nullable=True),
        sa.Column("public_vise", sa.String(length=60), nullable=False),
        sa.Column("public_autre", sa.String(length=200), nullable=True),
        sa.Column("partenaires", sa.String(length=300), nullable=True),
        sa.Column("nb_sessions", sa.Integer(), nullable=False),
        sa.Column("participants_f", sa.Integer(), nullable=False),
        sa.Column("participants_h", sa.Integer(), nullable=False),
        sa.Column("supports_distribues", sa.Integer(), nullable=False),
        sa.Column("commentaire", sa.Text(), nullable=True),
        sa.Column("rapport_nom", sa.String(length=250), nullable=True),
        sa.Column("rapport_fichier", sa.String(length=100), nullable=True),
        sa.Column("rapport_sans_nom_certifie", sa.Boolean(), nullable=False),
        sa.Column("statut", sa.String(length=15), nullable=False),
        sa.Column("auteur", sa.String(length=120), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), nullable=False),
        sa.Column("validee_par", sa.String(length=120), nullable=True),
        sa.Column("validee_le", sa.DateTime(timezone=True), nullable=True),
        sa.Column("motif_renvoi", sa.Text(), nullable=True),
        sa.Column("chargement_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["chargement_id"], ["chargement.id"]),
        sa.ForeignKeyConstraint(["departement_id"], ["departement.id"]),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("activite")
