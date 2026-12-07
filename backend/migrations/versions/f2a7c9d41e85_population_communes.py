"""carte : population des communes (IHSI), arrondissements et présences bancaires de référence

Revision ID: f2a7c9d41e85
Revises: e8f4c2a61d73
Create Date: 2026-12-07 13:30:00

Les présences bancaires de référence (rapport BRH au 30 juin 2022) sont des lignes de point_service de type
« banque_ref » : pas de nouvelle table. Seule la commune reçoit ses chiffres de population.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "f2a7c9d41e85"
down_revision: Union[str, Sequence[str], None] = "e8f4c2a61d73"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("commune") as t:
        t.add_column(sa.Column("arrondissement", sa.String(length=80), nullable=True))
        t.add_column(sa.Column("population", sa.Integer(), nullable=True))
        t.add_column(sa.Column("adultes", sa.Integer(), nullable=True))
        t.add_column(sa.Column("femmes", sa.Integer(), nullable=True))
        t.add_column(sa.Column("hommes", sa.Integer(), nullable=True))
        t.add_column(sa.Column("rural", sa.Integer(), nullable=True))
        t.add_column(sa.Column("menages", sa.Integer(), nullable=True))
        t.add_column(sa.Column("superficie_km2", sa.Float(), nullable=True))
        t.add_column(sa.Column("population_annee", sa.Integer(), nullable=True))
        t.add_column(sa.Column("population_source", sa.String(length=250), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("commune") as t:
        t.drop_column("population_source")
        t.drop_column("population_annee")
        t.drop_column("superficie_km2")
        t.drop_column("menages")
        t.drop_column("rural")
        t.drop_column("hommes")
        t.drop_column("femmes")
        t.drop_column("adultes")
        t.drop_column("population")
        t.drop_column("arrondissement")
