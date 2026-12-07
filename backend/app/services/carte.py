"""Carte des points de service financiers (décision du 07/12/2026).

Deux sources, toutes deux publiées par la BRH :
- caisses populaires : liste des caisses agréées de la DIGCP (février 2026), comptoirs rattachés à leur commune à la
  main dans app/data/points_caisses.csv (« a_verifier » = rattachement à confirmer avec la DIGCP) ;
- banques : feuille « dépôts à vue » du rapport statistique trimestriel (répartition géographique des dépôts par
  banque et par succursale). Une « présence bancaire » = une banque qui a des dépôts dans une succursale nommée :
  c'est une approximation du réseau d'agences, pas un recensement. Succursale → commune : app/data/succursales_communes.csv.
Chaque point est placé au centre de sa commune (pas à son adresse exacte).
"""
import csv
from collections import defaultdict
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.connectors.brh import sans_accents
from app.models import Commune, PointService
from app.services.journal import tracer

DOSSIER = Path(__file__).resolve().parent.parent / "data"
SOURCE_CAISSES = "BRH — DIGCP, liste des caisses agréées (février 2026)"
LIGNES_IGNOREES = ("total", "villes de provinces", "port-au-prince et ses environs", "port-au-prince,ses environs")


def _csv(nom: str) -> list[dict]:
    with open(DOSSIER / nom, encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter=";"))


def _communes(session: Session) -> dict[str, Commune]:
    return {c.code: c for c in session.scalars(select(Commune))}


def _remplacer(session: Session, type_point: str, points: list[PointService], auteur: str, detail: str) -> int:
    session.execute(delete(PointService).where(PointService.type == type_point))
    session.add_all(points)
    tracer(session, auteur, "carte:mise à jour", type_point, detail)
    session.commit()
    return len(points)


def charger_caisses(session: Session, auteur: str = "système") -> int:
    communes = _communes(session)
    points = []
    for l in _csv("points_caisses.csv"):
        c = communes.get(l["commune"]) if l["commune"] else None
        points.append(PointService(type="caisse", institution=l["institution"], lieu=l["lieu"], commune=c,
                                   departement_code=c.departement_code if c else None,
                                   a_verifier=l["a_verifier"] == "oui", source=SOURCE_CAISSES))
    return _remplacer(session, "caisse", points, auteur, f"{len(points)} comptoirs de caisses populaires")


def _feuille_depots_a_vue(classeur):
    for nom in classeur.sheetnames:
        if sans_accents(nom) == "depots a vue":
            return classeur[nom]
    return None


def lire_succursales(classeur) -> tuple[str | None, list[str], list[tuple[str, list[float]]]]:
    """(date d'arrêté, banques, [(succursale, dépôts par banque)]) en écartant les lignes qui totalisent les suivantes."""
    feuille = _feuille_depots_a_vue(classeur)
    if feuille is None:
        return None, [], []
    lignes = [list(r) for r in feuille.iter_rows(values_only=True)]
    date_arrete, entete = None, None
    for i, r in enumerate(lignes):
        premiere = sans_accents(r[0]) if r and r[0] else ""
        if premiere.startswith("au ") and date_arrete is None:
            date_arrete = str(r[0]).strip()
        if any(sans_accents(c) == "total" for c in r[1:] if c):
            entete = i
            break
    if entete is None:
        return date_arrete, [], []
    colonnes = [j for j, c in enumerate(lignes[entete]) if j > 0 and c and sans_accents(c) not in ("", "total")]
    banques = [str(lignes[entete][j]).strip() for j in colonnes]
    succ = []
    for r in lignes[entete + 1:]:
        nom = str(r[0]).strip() if r and r[0] else ""
        if not nom or sans_accents(nom).startswith(LIGNES_IGNOREES):
            continue
        succ.append((nom, [float(r[j]) if j < len(r) and isinstance(r[j], (int, float)) else 0.0 for j in colonnes]))
    # Une ligne « parent » (ex. Pétion-Ville) est la somme exacte des lignes qui la suivent : on ne la compte pas
    parents = set()
    for i, (_, v) in enumerate(succ):
        if sum(v) == 0:
            continue
        cumul = [0.0] * len(v)
        for k in range(i + 1, len(succ)):
            cumul = [a + b for a, b in zip(cumul, succ[k][1])]
            if all(abs(a - b) <= 1 for a, b in zip(cumul, v)):
                parents.add(i)
                break
            if any(a > b + 1 for a, b in zip(cumul, v)):
                break
    return date_arrete, banques, [s for i, s in enumerate(succ) if i not in parents]


def actualiser_banques(session: Session, classeur, fichier: str, auteur: str = "système") -> dict:
    date_arrete, banques, succursales = lire_succursales(classeur)
    if not succursales:
        return {"nb": 0, "non_rattachees": [], "message": "Feuille « dépôts à vue » absente ou vide : carte des banques inchangée."}
    communes = _communes(session)
    regles = _csv("succursales_communes.csv")
    exactes = {sans_accents(r["succursale"]): r for r in regles if not r["succursale"].endswith("*")}
    prefixes = [(sans_accents(r["succursale"][:-1]), r) for r in regles if r["succursale"].endswith("*")]
    source = f"BRH — rapport statistique {fichier.rsplit('/', 1)[-1]} ({date_arrete or 'date non lue'}), dépôts à vue"
    points, non_rattachees = [], []
    for nom, valeurs in succursales:
        cle = sans_accents(nom)
        regle = exactes.get(cle) or next((r for p, r in prefixes if cle.startswith(p)), None)
        if regle is None:
            non_rattachees.append(nom)
        c = communes.get(regle["commune"]) if regle and regle["commune"] else None
        for banque, v in zip(banques, valeurs):
            if v > 0:
                points.append(PointService(type="banque", institution=banque, lieu=nom, commune=c,
                                           departement_code=c.departement_code if c else ("HT-OU" if cle.startswith("autres") else None),
                                           a_verifier=regle is None or regle["a_verifier"] == "oui", source=source[:250]))
    nb = _remplacer(session, "banque", points, auteur,
                    f"{len(points)} présences bancaires ; succursales non rattachées : {', '.join(non_rattachees) or 'aucune'}")
    return {"nb": nb, "non_rattachees": non_rattachees,
            "message": f"Carte : {nb} présences bancaires mises à jour"
                       + (f" ; à rattacher à une commune : {', '.join(non_rattachees)}" if non_rattachees else "") + "."}


def resume_carte(session: Session) -> dict:
    """Totaux par département et par commune, et liste des points à vérifier ou non placés."""
    par_dep: dict[str, dict] = defaultdict(lambda: {"caisse": 0, "banque": 0})
    par_com: dict[int, dict] = {}
    a_verifier, non_places, sources = [], [], {}
    totaux = {"caisse": 0, "banque": 0}
    for p in session.scalars(select(PointService)):
        sources[p.type] = p.source
        totaux[p.type] = totaux.get(p.type, 0) + 1
        if p.departement_code:
            par_dep[p.departement_code][p.type] += 1
        if p.commune:
            c = par_com.setdefault(p.commune.id, {"code": p.commune.code, "nom": p.commune.nom, "departement": p.commune.departement_code,
                                                  "lon": p.commune.lon, "lat": p.commune.lat, "caisse": 0, "banque": 0})
            c[p.type] += 1
        else:
            non_places.append({"type": p.type, "institution": p.institution, "lieu": p.lieu})
        if p.a_verifier and p.commune:
            a_verifier.append({"type": p.type, "institution": p.institution, "lieu": p.lieu, "commune": p.commune.nom})
    return {
        "departements": [{"code": k, **v} for k, v in sorted(par_dep.items())],
        "communes": sorted(par_com.values(), key=lambda c: -(c["caisse"] + c["banque"])),
        "totaux": {**totaux, "communes_servies": len(par_com), "communes": len(list(session.scalars(select(Commune.id))))},
        "non_places": non_places, "a_verifier": a_verifier, "sources": sources,
        "attribution": "Contours : geoBoundaries (FEWS NET, 2018), licence CC BY 4.0",
    }
