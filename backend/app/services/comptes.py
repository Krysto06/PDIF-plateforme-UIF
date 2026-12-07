"""Création des comptes utilisateurs (API et ligne de commande).

L'identifiant d'un compte est l'adresse email de la BRH de la personne (décision du 07/12/2026).
"""
import re
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Direction, Role, Utilisateur
from app.services.journal import tracer
from app.services.securite import hacher_mot_de_passe, mot_de_passe_acceptable

_FORME_EMAIL = re.compile(r"^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$")


def normaliser_email(email: str) -> str:
    return email.strip().lower()


def probleme_email(email: str) -> str | None:
    """Rend un message d'erreur si l'adresse n'est pas une adresse email du domaine de la BRH, sinon None."""
    domaine = get_settings().domaine_email.lower()
    if not _FORME_EMAIL.match(email):
        return "Adresse email invalide."
    if not email.endswith("@" + domaine):
        return f"Utilisez votre adresse email de la BRH (…@{domaine})."
    return None


def mot_de_passe_provisoire() -> str:
    """Mot de passe provisoire lisible (16 caractères), à transmettre à la personne qui devra le changer."""
    alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"
    return "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(4))


def creer_compte(session: Session, identifiant: str, nom: str, role: str, mot_de_passe: str,
                 direction_code: str | None = None, auteur: str = "système") -> Utilisateur:
    identifiant = normaliser_email(identifiant)
    probleme = probleme_email(identifiant)
    if probleme:
        raise ValueError(probleme)
    if session.scalar(select(Utilisateur).where(Utilisateur.identifiant == identifiant)):
        raise ValueError("Un compte existe déjà pour cette adresse email.")
    probleme = mot_de_passe_acceptable(mot_de_passe)
    if probleme:
        raise ValueError(probleme)
    role_obj = session.scalar(select(Role).where(Role.code == role))
    if role_obj is None:
        raise ValueError(f"Rôle inconnu : {role}. Lancer d'abord « python -m app.cli init ».")
    direction = None
    if role == "point_focal":
        direction = session.scalar(select(Direction).where(Direction.code == direction_code)) if direction_code else None
        if direction is None:
            raise ValueError("Un point focal doit être rattaché à une direction existante (direction_code).")
    compte = Utilisateur(identifiant=identifiant, nom=nom, role=role_obj, direction=direction,
                         mot_de_passe_hash=hacher_mot_de_passe(mot_de_passe))
    session.add(compte)
    tracer(session, auteur, "utilisateur:création", identifiant, role)
    session.commit()
    return compte
