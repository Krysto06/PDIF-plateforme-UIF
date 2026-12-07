"""Demandes d'accès des autres directions de la BRH.

Parcours : la personne remplit « Demander un accès » (sans être connectée) → l'administratrice de l'UIF accepte
ou refuse → si elle accepte, un compte « point focal » est créé avec un mot de passe provisoire, qu'elle transmet.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import ADMIN, exiger
from app.db import get_session
from app.models import DemandeAcces, Direction, Utilisateur
from app.services.comptes import creer_compte, mot_de_passe_provisoire, normaliser_email, probleme_email
from app.services.journal import tracer

router = APIRouter(prefix="/api", tags=["demandes d'accès"])
admin = exiger(ADMIN)

PLAFOND_EN_ATTENTE = 300  # garde-fou contre les envois en masse sur le formulaire public


@router.get("/public/directions")
def directions_publiques(session: Session = Depends(get_session)) -> list[dict]:
    """Liste des directions pour le formulaire de demande d'accès (aucune connexion requise)."""
    return [{"code": d.code, "nom": d.nom}
            for d in session.scalars(select(Direction).where(Direction.actif).order_by(Direction.nom))]


class DemandeEntree(BaseModel):
    nom: str = Field(min_length=3, max_length=200)
    email: str = Field(min_length=5, max_length=120)
    direction_code: str | None = None
    direction_autre: str | None = Field(default=None, max_length=200)


@router.post("/acces/demandes", status_code=201)
def demander_acces(d: DemandeEntree, session: Session = Depends(get_session)) -> dict:
    email = normaliser_email(d.email)
    probleme = probleme_email(email)
    if probleme:
        raise HTTPException(422, probleme)
    direction = None
    autre = (d.direction_autre or "").strip() or None
    if d.direction_code:
        direction = session.scalar(select(Direction).where(Direction.code == d.direction_code, Direction.actif))
        if direction is None:
            raise HTTPException(422, "Direction inconnue.")
        autre = None
    elif not autre or len(autre) < 3:
        raise HTTPException(422, "Choisissez votre direction, ou écrivez son nom si elle n'est pas dans la liste.")
    deja_compte = session.scalar(select(Utilisateur).where(Utilisateur.identifiant == email))
    deja_demande = session.scalar(select(DemandeAcces).where(DemandeAcces.email == email,
                                                              DemandeAcces.statut == "en attente"))
    if deja_compte or deja_demande:
        raise HTTPException(409, "Une demande est déjà en cours ou un compte existe déjà pour cette adresse. "
                                 "Contactez l'administratrice de l'UIF.")
    en_attente = session.scalar(select(func.count()).select_from(DemandeAcces)
                                .where(DemandeAcces.statut == "en attente"))
    if en_attente >= PLAFOND_EN_ATTENTE:
        raise HTTPException(503, "Trop de demandes en attente. Réessayez plus tard ou contactez l'UIF.")
    demande = DemandeAcces(nom=d.nom.strip(), email=email, direction=direction, direction_autre=autre)
    session.add(demande)
    tracer(session, email, "accès:demande", direction.code if direction else autre)
    session.commit()
    return {"id": demande.id, "message": "Demande envoyée. L'administratrice de l'UIF va l'examiner."}


def _vue(x: DemandeAcces) -> dict:
    return {"id": x.id, "nom": x.nom, "email": x.email, "statut": x.statut, "cree_le": x.cree_le.isoformat(),
            "direction": {"code": x.direction.code, "nom": x.direction.nom} if x.direction else None,
            "direction_autre": x.direction_autre, "traitee_par": x.traitee_par,
            "traitee_le": x.traitee_le.isoformat() if x.traitee_le else None, "commentaire": x.commentaire}


@router.get("/acces/demandes")
def lister_demandes(statut: str | None = None, session: Session = Depends(get_session),
                    u: Utilisateur = Depends(admin)) -> list[dict]:
    requete = select(DemandeAcces).order_by(DemandeAcces.id.desc())
    if statut:
        requete = requete.where(DemandeAcces.statut == statut)
    return [_vue(x) for x in session.scalars(requete)]


class NouvelleDirection(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    nom: str = Field(min_length=3, max_length=200)


class Acceptation(BaseModel):
    direction_code: str | None = None  # pour corriger la direction ou rattacher une direction « Autre »
    nouvelle_direction: NouvelleDirection | None = None  # si la direction « Autre » doit être ajoutée à la liste


def _demande_en_attente(session: Session, demande_id: int) -> DemandeAcces:
    demande = session.get(DemandeAcces, demande_id)
    if demande is None:
        raise HTTPException(404, "Demande introuvable.")
    if demande.statut != "en attente":
        raise HTTPException(409, f"Cette demande est déjà {demande.statut}.")
    return demande


@router.post("/acces/demandes/{demande_id}/accepter")
def accepter(demande_id: int, a: Acceptation, session: Session = Depends(get_session),
             u: Utilisateur = Depends(admin)) -> dict:
    demande = _demande_en_attente(session, demande_id)
    if a.nouvelle_direction:
        if session.scalar(select(Direction).where(Direction.code == a.nouvelle_direction.code)):
            raise HTTPException(409, "Ce code de direction existe déjà.")
        direction = Direction(code=a.nouvelle_direction.code, nom=a.nouvelle_direction.nom)
        session.add(direction)
        session.flush()
        tracer(session, u.identifiant, "direction:création", direction.code)
    elif a.direction_code:
        direction = session.scalar(select(Direction).where(Direction.code == a.direction_code))
        if direction is None:
            raise HTTPException(422, "Direction inconnue.")
    elif demande.direction:
        direction = demande.direction
    else:
        raise HTTPException(422, "Choisissez la direction de rattachement (la personne a indiqué « Autre »).")
    mot_de_passe = mot_de_passe_provisoire()
    try:
        compte = creer_compte(session, demande.email, demande.nom, "point_focal", mot_de_passe, direction.code,
                              auteur=u.identifiant)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    demande.statut, demande.direction = "acceptée", direction
    demande.traitee_par, demande.traitee_le = u.identifiant, datetime.now(timezone.utc)
    tracer(session, u.identifiant, "accès:acceptation", demande.email, direction.code)
    session.commit()
    # Le mot de passe provisoire n'est montré qu'une fois : il n'est stocké que sous forme hachée.
    return {"identifiant": compte.identifiant, "mot_de_passe_provisoire": mot_de_passe,
            "direction": {"code": direction.code, "nom": direction.nom}}


class Refus(BaseModel):
    commentaire: str = Field(min_length=3, max_length=1000)


@router.post("/acces/demandes/{demande_id}/refuser")
def refuser(demande_id: int, r: Refus, session: Session = Depends(get_session), u: Utilisateur = Depends(admin)) -> dict:
    demande = _demande_en_attente(session, demande_id)
    demande.statut, demande.commentaire = "refusée", r.commentaire.strip()
    demande.traitee_par, demande.traitee_le = u.identifiant, datetime.now(timezone.utc)
    tracer(session, u.identifiant, "accès:refus", demande.email)
    session.commit()
    return _vue(demande)
