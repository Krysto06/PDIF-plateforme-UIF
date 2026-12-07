"""Saisie manuelle de données par l'UIF (rubrique « Activités de l'UIF », onglet « Saisie de données »).

Pour les KPI qui n'ont pas de connecteur : fonds de garantie, FinScope MPME, caisses populaires (DIGCP), enquêtes...
Chaque valeur porte la référence du document d'où elle vient. L'administratrice valide ; la valeur passe alors
par le circuit de chargement habituel (contrôles qualité, historique, journal).
"""
from datetime import date, datetime, timezone

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import ADMIN, ESPACE_UIF, exiger
from app.config import get_settings
from app.db import get_session
from app.models import Departement, Indicateur, SaisieDonnee, SerieSource, Utilisateur
from app.quality.modeles import STANDARD
from app.services.chargement import decider, traiter_envoi
from app.services.journal import tracer

router = APIRouter(prefix="/api/saisies", tags=["saisies manuelles"])
uif = exiger(*ESPACE_UIF)
admin = exiger(ADMIN)

SOURCES_SAISIE = {"UIF": "UIF (saisie manuelle)", "BRH": "BRH (document publié ou transmis par une direction)"}
KPI_ALIMENTES_PAR_ACTIVITES = {"EF-01", "EF-02", "EF-04"}


def kpi_saisissables(session: Session) -> list[Indicateur]:
    """KPI actifs sans connecteur ni formule, hors ceux que les activités alimentent déjà."""
    avec_serie = set(session.scalars(select(SerieSource.indicateur_id).where(SerieSource.actif)))
    return [i for i in session.scalars(select(Indicateur).where(Indicateur.actif, Indicateur.est_kpi).order_by(Indicateur.ordre))
            if i.id not in avec_serie and not i.calcul and i.code not in KPI_ALIMENTES_PAR_ACTIVITES]


def vue(s: SaisieDonnee, libelles: dict[str, Indicateur]) -> dict:
    ind = libelles.get(s.indicateur_code)
    return {"id": s.id, "indicateur": s.indicateur_code, "libelle": ind.libelle if ind else s.indicateur_code,
            "unite": ind.unite if ind else "", "annee": s.annee, "trimestre": s.trimestre,
            "departement": s.departement_code, "sexe": s.sexe, "valeur": s.valeur, "source": s.source_code,
            "reference": s.reference, "commentaire": s.commentaire, "statut": s.statut, "auteur": s.auteur,
            "cree_le": s.cree_le.isoformat(), "validee_par": s.validee_par, "motif_renvoi": s.motif_renvoi,
            "chargement_id": s.chargement_id}


def _libelles(session: Session) -> dict[str, Indicateur]:
    return {i.code: i for i in session.scalars(select(Indicateur))}


@router.get("/parametres")
def parametres(session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> dict:
    return {
        "indicateurs": [{"code": i.code, "libelle": i.libelle, "theme": i.dimension, "unite": i.unite,
                         "source_attendue": i.source_attendue} for i in kpi_saisissables(session)],
        "sources": [{"code": c, "libelle": l} for c, l in SOURCES_SAISIE.items()],
        "departements": [{"code": d.code, "nom": d.nom} for d in session.scalars(select(Departement).order_by(Departement.nom))],
    }


@router.get("")
def lister(session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> list[dict]:
    libelles = _libelles(session)
    return [vue(s, libelles) for s in session.scalars(select(SaisieDonnee).order_by(SaisieDonnee.id.desc()))]


class SaisieEntree(BaseModel):
    indicateur: str
    annee: int = Field(ge=1960)
    trimestre: int | None = Field(default=None, ge=1, le=4)
    departement: str | None = None
    sexe: str = Field(default="Total", pattern="^(F|H|Total)$")
    valeur: float
    source: str = "UIF"
    reference: str = Field(min_length=3, max_length=300)
    commentaire: str | None = Field(default=None, max_length=2000)


@router.post("", status_code=201)
def saisir(d: SaisieEntree, session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> dict:
    codes = {i.code for i in kpi_saisissables(session)}
    if d.indicateur not in codes:
        raise HTTPException(422, "Ce KPI ne se saisit pas à la main (il a un connecteur, une formule ou vient des activités).")
    if d.source not in SOURCES_SAISIE:
        raise HTTPException(422, "Source inconnue : UIF ou BRH.")
    if d.annee > date.today().year:
        raise HTTPException(422, "Année future : on ne saisit que des données publiées.")
    if d.departement and session.scalar(select(Departement).where(Departement.code == d.departement)) is None:
        raise HTTPException(422, "Département inconnu.")
    s = SaisieDonnee(indicateur_code=d.indicateur, annee=d.annee, trimestre=d.trimestre,
                     departement_code=d.departement or None, sexe=d.sexe, valeur=d.valeur, source_code=d.source,
                     reference=d.reference.strip(), commentaire=(d.commentaire or "").strip() or None,
                     auteur=u.identifiant)
    session.add(s)
    session.flush()
    tracer(session, u.identifiant, "saisie:création", f"saisie #{s.id}", f"{d.indicateur} {d.annee} = {d.valeur:g}")
    session.commit()
    return vue(s, _libelles(session))


def _saisie_en_attente(session: Session, ident: int) -> SaisieDonnee:
    s = session.get(SaisieDonnee, ident)
    if s is None:
        raise HTTPException(404, "Saisie introuvable.")
    if s.statut != "à valider":
        raise HTTPException(409, f"Cette saisie est « {s.statut} » : elle n'attend pas de validation.")
    return s


@router.post("/{ident}/valider")
def valider(ident: int, session: Session = Depends(get_session), u: Utilisateur = Depends(admin)) -> dict:
    s = _saisie_en_attente(session, ident)
    brut = pd.DataFrame([{"indicateur": s.indicateur_code, "pays": get_settings().pays_principal,
                          "departement": s.departement_code or "", "sexe": s.sexe, "annee": s.annee,
                          "trimestre": s.trimestre, "institution": "", "valeur": s.valeur}])
    chargement = traiter_envoi(session, source_code=s.source_code, df_brut=brut, modele=STANDARD,
                               normaliser=lambda df: df.assign(source=s.source_code), declencheur="manuel",
                               auteur=u.identifiant, fichier_nom=f"saisie #{s.id} — {s.reference}"[:250])
    if chargement.statut == "rejeté":
        echecs = [f"{c.regle} : {c.detail}" for c in chargement.controles if c.resultat == "échec"]
        raise HTTPException(422, "Contrôles qualité en échec : " + " ; ".join(echecs))
    if chargement.statut == "en contrôle":
        decider(session, chargement, "accepter", f"Validé avec la saisie #{s.id} par l'administratrice.", u.identifiant)
    s.statut, s.validee_par, s.validee_le, s.chargement_id = "validée", u.identifiant, datetime.now(timezone.utc), chargement.id
    tracer(session, u.identifiant, "saisie:validation", f"saisie #{s.id}", f"chargement #{chargement.id}")
    session.commit()
    return vue(s, _libelles(session))


class Renvoi(BaseModel):
    motif: str = Field(min_length=3, max_length=1000)


@router.post("/{ident}/renvoyer")
def renvoyer(ident: int, r: Renvoi, session: Session = Depends(get_session), u: Utilisateur = Depends(admin)) -> dict:
    s = _saisie_en_attente(session, ident)
    s.statut, s.motif_renvoi = "renvoyée", r.motif.strip()
    tracer(session, u.identifiant, "saisie:renvoi", f"saisie #{s.id}", s.motif_renvoi)
    session.commit()
    return vue(s, _libelles(session))
