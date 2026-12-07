"""Activités de l'UIF : après chaque activité, un cadre saisit ses résultats ; l'administratrice valide.

À la validation, les totaux de l'année (toutes les activités validées) sont recalculés et passent par le circuit
de chargement habituel (contrôles qualité, historique, journal), avec la source « UIF » :
  EF-01 supports PNEF distribués · EF-02 personnes touchées (F, H, Total) · EF-04 sessions réalisées,
pour tout le pays et par département. Rien n'est écrasé : chaque recalcul crée une nouvelle version.
"""
import secrets
from datetime import date, datetime, timezone
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import extract, select
from sqlalchemy.orm import Session

from app.api.deps import ADMIN, ESPACE_UIF, exiger
from app.config import get_settings
from app.connectors.depot import ConnecteurDepot
from app.db import get_session
from app.models import Activite, Departement, Utilisateur
from app.services.chargement import decider, traiter_envoi
from app.services.journal import tracer

router = APIRouter(prefix="/api/activites", tags=["activités de l'UIF"])
uif = exiger(*ESPACE_UIF)
admin = exiger(ADMIN)

AUTRE = "autre"
# Listes décidées par Krystofia le 07/12/2026 (la foire est retirée)
TYPES = {
    "session_ef": "Session d'éducation financière",
    "atelier": "Atelier ou formation",
    "campagne_medias": "Campagne médias",
    "distribution_supports": "Distribution de supports PNEF",
    AUTRE: "Autre, préciser",
}
PUBLICS = {
    "eleves": "Élèves et étudiants",
    "femmes": "Femmes",
    "mpme": "MPME",
    "agriculteurs": "Agriculteurs",
    "migrants": "Migrants",
    "deplaces": "Personnes déplacées",
    "grand_public": "Grand public",
    AUTRE: "Autre, préciser",
}
STATUTS_MODIFIABLES = ("brouillon", "renvoyée")
TAILLE_MAX = 10 * 1024 * 1024


def _dossier() -> Path:
    d = Path(get_settings().dossier_fichiers) / "activites"
    d.mkdir(parents=True, exist_ok=True)
    return d


def vue(a: Activite) -> dict:
    return {
        "id": a.id, "type_activite": a.type_activite, "type_libelle": a.type_autre or TYPES.get(a.type_activite, a.type_activite),
        "type_autre": a.type_autre, "titre": a.titre,
        "date_debut": a.date_debut.isoformat(), "date_fin": a.date_fin.isoformat(),
        "departement": {"code": a.departement.code, "nom": a.departement.nom}, "commune": a.commune,
        "public_vise": a.public_vise, "public_libelle": a.public_autre or PUBLICS.get(a.public_vise, a.public_vise),
        "public_autre": a.public_autre, "partenaires": a.partenaires,
        "nb_sessions": a.nb_sessions, "participants_f": a.participants_f, "participants_h": a.participants_h,
        "participants_total": a.participants_total, "supports_distribues": a.supports_distribues,
        "commentaire": a.commentaire, "rapport_nom": a.rapport_nom, "statut": a.statut, "auteur": a.auteur,
        "cree_le": a.cree_le.isoformat(), "validee_par": a.validee_par,
        "validee_le": a.validee_le.isoformat() if a.validee_le else None, "motif_renvoi": a.motif_renvoi,
        "chargement_id": a.chargement_id,
    }


@router.get("/parametres")
def parametres(session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> dict:
    return {
        "types": [{"code": c, "libelle": l} for c, l in TYPES.items()],
        "publics": [{"code": c, "libelle": l} for c, l in PUBLICS.items()],
        "departements": [{"code": d.code, "nom": d.nom} for d in session.scalars(select(Departement).order_by(Departement.nom))],
    }


@router.get("")
def lister(annee: int | None = None, session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> list[dict]:
    requete = select(Activite).order_by(Activite.date_debut.desc(), Activite.id.desc())
    if annee:
        requete = requete.where(extract("year", Activite.date_debut) == annee)
    return [vue(a) for a in session.scalars(requete)]


@router.get("/resume")
def resume(annee: int | None = None, session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> dict:
    """Totaux des activités validées d'une année (par défaut l'année en cours)."""
    annee = annee or date.today().year
    validees = list(session.scalars(select(Activite).where(Activite.statut == "validée",
                                                           extract("year", Activite.date_debut) == annee)))
    total = sum(a.participants_total for a in validees)
    femmes = sum(a.participants_f for a in validees)
    return {
        "annee": annee, "nb_activites": len(validees), "nb_sessions": sum(a.nb_sessions for a in validees),
        "personnes_touchees": total, "femmes": femmes, "part_femmes_pct": round(femmes / total * 100, 1) if total else None,
        "supports_distribues": sum(a.supports_distribues for a in validees),
        "a_valider": len(list(session.scalars(select(Activite.id).where(Activite.statut == "à valider")))),
    }


async def _lire_formulaire(session: Session, a: Activite, *, type_activite: str, type_autre: str | None, titre: str,
                           date_debut: date, date_fin: date, departement: str, commune: str | None,
                           public_vise: str, public_autre: str | None, partenaires: str | None, nb_sessions: int,
                           participants_f: int, participants_h: int, supports_distribues: int,
                           commentaire: str | None, rapport: UploadFile | None, rapport_sans_nom: bool) -> None:
    if type_activite not in TYPES:
        raise HTTPException(422, "Type d'activité inconnu.")
    if type_activite == AUTRE and len((type_autre or "").strip()) < 3:
        raise HTTPException(422, "Précisez le type d'activité.")
    if public_vise not in PUBLICS:
        raise HTTPException(422, "Public visé inconnu.")
    if public_vise == AUTRE and len((public_autre or "").strip()) < 3:
        raise HTTPException(422, "Précisez le public visé.")
    if len(titre.strip()) < 3:
        raise HTTPException(422, "Donnez un titre à l'activité.")
    if date_fin < date_debut:
        raise HTTPException(422, "La date de fin est avant la date de début.")
    if date_debut > date.today():
        raise HTTPException(422, "On ne saisit une activité qu'une fois qu'elle a eu lieu.")
    if min(nb_sessions, participants_f, participants_h, supports_distribues) < 0:
        raise HTTPException(422, "Les nombres ne peuvent pas être négatifs.")
    dep = session.scalar(select(Departement).where(Departement.code == departement))
    if dep is None:
        raise HTTPException(422, "Département inconnu.")
    a.type_activite, a.type_autre = type_activite, (type_autre or "").strip() or None if type_activite == AUTRE else None
    a.titre, a.date_debut, a.date_fin, a.departement = titre.strip(), date_debut, date_fin, dep
    a.commune = (commune or "").strip() or None
    a.public_vise, a.public_autre = public_vise, (public_autre or "").strip() or None if public_vise == AUTRE else None
    a.partenaires = (partenaires or "").strip() or None
    a.nb_sessions, a.participants_f, a.participants_h = nb_sessions, participants_f, participants_h
    a.supports_distribues, a.commentaire = supports_distribues, (commentaire or "").strip() or None
    if rapport is not None and rapport.filename:
        if not rapport_sans_nom:
            raise HTTPException(422, "Cochez la case certifiant que le rapport ne contient aucun nom de participant.")
        contenu = await rapport.read()
        if len(contenu) > TAILLE_MAX:
            raise HTTPException(413, "Rapport trop volumineux (10 Mo au plus).")
        if not contenu.startswith(b"%PDF"):
            raise HTTPException(422, "Le rapport doit être un fichier PDF.")
        nom_stockage = f"{secrets.token_hex(16)}.pdf"
        (_dossier() / nom_stockage).write_bytes(contenu)
        a.rapport_nom, a.rapport_fichier, a.rapport_sans_nom_certifie = rapport.filename[:250], nom_stockage, True


@router.post("", status_code=201)
async def creer(
    type_activite: str = Form(...), type_autre: str | None = Form(None), titre: str = Form(...),
    date_debut: date = Form(...), date_fin: date = Form(...), departement: str = Form(...),
    commune: str | None = Form(None), public_vise: str = Form(...), public_autre: str | None = Form(None),
    partenaires: str | None = Form(None), nb_sessions: int = Form(1), participants_f: int = Form(0),
    participants_h: int = Form(0), supports_distribues: int = Form(0), commentaire: str | None = Form(None),
    envoyer: bool = Form(True), rapport_sans_nom: bool = Form(False), rapport: UploadFile | None = File(None),
    session: Session = Depends(get_session), u: Utilisateur = Depends(uif),
) -> dict:
    a = Activite(auteur=u.identifiant)
    await _lire_formulaire(session, a, type_activite=type_activite, type_autre=type_autre, titre=titre,
                           date_debut=date_debut, date_fin=date_fin, departement=departement, commune=commune,
                           public_vise=public_vise, public_autre=public_autre, partenaires=partenaires,
                           nb_sessions=nb_sessions, participants_f=participants_f, participants_h=participants_h,
                           supports_distribues=supports_distribues, commentaire=commentaire, rapport=rapport,
                           rapport_sans_nom=rapport_sans_nom)
    a.statut = "à valider" if envoyer else "brouillon"
    session.add(a)
    session.flush()
    tracer(session, u.identifiant, "activité:saisie", f"activité #{a.id}", f"{a.titre} — {a.statut}")
    session.commit()
    return vue(a)


def _activite(session: Session, ident: int) -> Activite:
    a = session.get(Activite, ident)
    if a is None:
        raise HTTPException(404, "Activité introuvable.")
    return a


@router.post("/{ident}")
async def modifier(
    ident: int,
    type_activite: str = Form(...), type_autre: str | None = Form(None), titre: str = Form(...),
    date_debut: date = Form(...), date_fin: date = Form(...), departement: str = Form(...),
    commune: str | None = Form(None), public_vise: str = Form(...), public_autre: str | None = Form(None),
    partenaires: str | None = Form(None), nb_sessions: int = Form(1), participants_f: int = Form(0),
    participants_h: int = Form(0), supports_distribues: int = Form(0), commentaire: str | None = Form(None),
    envoyer: bool = Form(True), rapport_sans_nom: bool = Form(False), rapport: UploadFile | None = File(None),
    session: Session = Depends(get_session), u: Utilisateur = Depends(uif),
) -> dict:
    """Corriger un brouillon ou une activité renvoyée (par son auteur ou l'administratrice)."""
    a = _activite(session, ident)
    if a.statut not in STATUTS_MODIFIABLES:
        raise HTTPException(409, f"Une activité « {a.statut} » ne se modifie plus.")
    if u.identifiant != a.auteur and u.role.code != ADMIN:
        raise HTTPException(403, "Seul l'auteur ou l'administratrice peut modifier cette activité.")
    await _lire_formulaire(session, a, type_activite=type_activite, type_autre=type_autre, titre=titre,
                           date_debut=date_debut, date_fin=date_fin, departement=departement, commune=commune,
                           public_vise=public_vise, public_autre=public_autre, partenaires=partenaires,
                           nb_sessions=nb_sessions, participants_f=participants_f, participants_h=participants_h,
                           supports_distribues=supports_distribues, commentaire=commentaire, rapport=rapport,
                           rapport_sans_nom=rapport_sans_nom)
    a.statut = "à valider" if envoyer else "brouillon"
    a.motif_renvoi = None if envoyer else a.motif_renvoi
    tracer(session, u.identifiant, "activité:modification", f"activité #{a.id}", a.statut)
    session.commit()
    return vue(a)


def totaux_annee(activites: list[Activite], annee: int) -> pd.DataFrame:
    """Lignes au format du modèle « Éducation financière » : tout le pays + chaque département."""
    lignes = []
    groupes: dict[str, list[Activite]] = {"": activites}
    for a in activites:
        groupes.setdefault(a.departement.code, []).append(a)
    for dep, liste in groupes.items():
        f = sum(a.participants_f for a in liste)
        h = sum(a.participants_h for a in liste)
        base = {"departement": dep, "annee": annee, "trimestre": None}
        lignes += [
            {**base, "indicateur": "EF-02", "sexe": "F", "valeur": f},
            {**base, "indicateur": "EF-02", "sexe": "H", "valeur": h},
            {**base, "indicateur": "EF-02", "sexe": "Total", "valeur": f + h},
            {**base, "indicateur": "EF-01", "sexe": "Total", "valeur": sum(a.supports_distribues for a in liste)},
            {**base, "indicateur": "EF-04", "sexe": "Total", "valeur": sum(a.nb_sessions for a in liste)},
        ]
    return pd.DataFrame(lignes)


@router.post("/{ident}/valider")
def valider(ident: int, session: Session = Depends(get_session), u: Utilisateur = Depends(admin)) -> dict:
    a = _activite(session, ident)
    if a.statut != "à valider":
        raise HTTPException(409, f"Cette activité est « {a.statut} » : elle n'attend pas de validation.")
    annee = a.date_debut.year
    validees = list(session.scalars(select(Activite).where(Activite.statut == "validée",
                                                           extract("year", Activite.date_debut) == annee)))
    brut = totaux_annee([*validees, a], annee)
    connecteur = ConnecteurDepot("education_financiere", None, str(annee))
    chargement = traiter_envoi(session, source_code="UIF", df_brut=brut, modele=connecteur.modele,
                               normaliser=connecteur.normaliser, declencheur="manuel", auteur=u.identifiant,
                               fichier_nom=f"activité #{a.id}")
    if chargement.statut == "rejeté":
        echecs = [f"{c.regle} : {c.detail}" for c in chargement.controles if c.resultat == "échec"]
        raise HTTPException(422, "Contrôles qualité en échec : " + " ; ".join(echecs))
    if chargement.statut == "en contrôle":
        # Seules des alertes (ex. forte hausse par rapport à l'an passé, normale en début d'année) : la validation
        # de l'activité par l'administratrice vaut décision ; les alertes restent lisibles dans Contrôle qualité.
        decider(session, chargement, "accepter", f"Validé avec l'activité #{a.id} par l'administratrice.", u.identifiant)
    a.statut, a.validee_par, a.validee_le = "validée", u.identifiant, datetime.now(timezone.utc)
    a.chargement_id = chargement.id
    tracer(session, u.identifiant, "activité:validation", f"activité #{a.id}", f"chargement #{chargement.id}")
    session.commit()
    return vue(a)


class Renvoi(BaseModel):
    motif: str = Field(min_length=3, max_length=1000)


@router.post("/{ident}/renvoyer")
def renvoyer(ident: int, r: Renvoi, session: Session = Depends(get_session), u: Utilisateur = Depends(admin)) -> dict:
    a = _activite(session, ident)
    if a.statut != "à valider":
        raise HTTPException(409, f"Cette activité est « {a.statut} » : elle n'attend pas de validation.")
    a.statut, a.motif_renvoi = "renvoyée", r.motif.strip()
    tracer(session, u.identifiant, "activité:renvoi", f"activité #{a.id}", a.motif_renvoi)
    session.commit()
    return vue(a)


@router.get("/{ident}/rapport")
def rapport(ident: int, session: Session = Depends(get_session), u: Utilisateur = Depends(uif)) -> FileResponse:
    a = _activite(session, ident)
    if not a.rapport_fichier:
        raise HTTPException(404, "Aucun rapport joint à cette activité.")
    chemin = _dossier() / a.rapport_fichier
    if not chemin.exists():
        raise HTTPException(404, "Le fichier du rapport est introuvable sur le serveur.")
    return FileResponse(chemin, media_type="application/pdf", filename=a.rapport_nom or "rapport.pdf")
