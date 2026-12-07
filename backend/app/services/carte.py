"""Carte des points de service financiers (décision du 07/12/2026).

Deux sources, toutes deux publiées par la BRH :
- caisses populaires : liste des caisses agréées de la DIGCP (février 2026), comptoirs rattachés à leur commune à la
  main dans app/data/points_caisses.csv (« a_verifier » = rattachement à confirmer avec la DIGCP) ;
- banques : feuille « dépôts à vue » du rapport statistique trimestriel (répartition géographique des dépôts par
  banque et par succursale). Une « présence bancaire » = une banque qui a des dépôts dans une succursale nommée :
  c'est une approximation du réseau d'agences, pas un recensement. Succursale → commune : app/data/succursales_communes.csv.
Chaque point est placé au centre de sa commune (pas à son adresse exacte).

Ajouts du 07/12/2026 :
- évolution du réseau bancaire : le rapport BRH de référence (réglage BRH_REFERENCE_CARTE, par défaut au 30 juin 2022)
  est lu comme le rapport courant et gardé en points de type « banque_ref » ; la carte compare les deux réseaux ;
- population des communes (IHSI, estimations 2024) : points de service pour 100 000 adultes par commune et département (même unité que l'indicateur ACC-01).
"""
import csv
import io
import re
import unicodedata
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


def actualiser_banques(session: Session, classeur, fichier: str, auteur: str = "système",
                       type_point: str = "banque") -> dict:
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
                points.append(PointService(type=type_point, institution=banque, lieu=nom, commune=c,
                                           departement_code=c.departement_code if c else ("HT-OU" if cle.startswith("autres") else None),
                                           a_verifier=regle is None or regle["a_verifier"] == "oui", source=source[:250]))
    nb = _remplacer(session, type_point, points, auteur,
                    f"{len(points)} présences bancaires ; succursales non rattachées : {', '.join(non_rattachees) or 'aucune'}")
    return {"nb": nb, "non_rattachees": non_rattachees,
            "message": f"Carte : {nb} présences bancaires {'de référence ' if type_point == 'banque_ref' else ''}mises à jour"
                       + (f" ; à rattacher à une commune : {', '.join(non_rattachees)}" if non_rattachees else "") + "."}


# ---------------------------------------------------------------- Réseau bancaire de référence (évolution)

def charger_reference_banques(session: Session, auteur: str = "système", client=None) -> dict:
    """Télécharge le rapport BRH de référence (réglage brh_reference_carte) et garde son réseau en « banque_ref »."""
    import openpyxl

    from app.config import get_settings
    from app.connectors.base import ErreurSource
    from app.connectors.brh import ConnecteurBRH

    voulu = get_settings().brh_reference_carte
    try:
        annee, trimestre = (int(x) for x in voulu.split("-"))
    except ValueError as exc:
        raise ValueError(f"Réglage BRH_REFERENCE_CARTE illisible : « {voulu} » (attendu : 2022-3).") from exc
    con = ConnecteurBRH(session, client=client)
    fichier = next((f for f in con._fichiers() if f["periode"] == (annee, trimestre)), None)
    if fichier is None:
        raise ErreurSource(f"Aucun rapport statistique du trimestre {trimestre} de l'exercice {annee} sur le site de la BRH.")
    contenu = con._telecharger(fichier["source_url"])
    classeur = openpyxl.load_workbook(io.BytesIO(contenu), read_only=True, data_only=True)
    return actualiser_banques(session, classeur, fichier["source_url"], auteur=auteur, type_point="banque_ref")


# ---------------------------------------------------------------- Population des communes (IHSI)

ARTICLES = {"le", "la", "les", "l", "de", "du", "des", "d"}
# Orthographes différentes entre l'IHSI et les contours geoBoundaries (vérifiées une à une le 07/12/2026)
VARIANTES_IHSI = {"ranquite": "ranquitte", "roche a bateau": "roche a bateaux", "anse a pitre": "anse a pitres"}


def cle_commune(nom: str) -> str:
    """Nom simplifié pour rapprocher les communes : sans accents, ponctuation ni article en tête."""
    s = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
    mots = re.sub(r"[^a-z0-9]+", " ", s).split()
    while mots and mots[0] in ARTICLES:
        mots = mots[1:]
    cle = " ".join(mots)
    return VARIANTES_IHSI.get(cle, cle)


def actualiser_population(session: Session, lues: list[dict], annee: int | None, source: str,
                          auteur: str = "système") -> dict:
    """Écrit la population lue dans chaque commune. Refuse si la lecture paraît incomplète (moins de 130 communes)."""
    if len(lues) < 130:
        raise ValueError(f"Seulement {len(lues)} communes lues dans le document de l'IHSI : présentation changée ? "
                         "Rien n'a été modifié.")
    par_cle: dict[str, list[Commune]] = defaultdict(list)
    for c in session.scalars(select(Commune)):
        par_cle[cle_commune(c.nom)].append(c)
    rattachees, non_rattachees, ambigues = 0, [], []
    for l in lues:
        candidates = par_cle.get(cle_commune(l["nom"]), [])
        if len(candidates) != 1:
            (ambigues if candidates else non_rattachees).append(l["nom"])
            continue
        c = candidates[0]
        c.population, c.adultes, c.population_annee, c.population_source = l["total"], l["adultes"], annee, source[:250]
        c.femmes, c.hommes, c.rural = l.get("femmes"), l.get("hommes"), l.get("rural")
        c.menages, c.superficie_km2 = l.get("menages"), l.get("superficie_km2")
        rattachees += 1
    detail = (f"{rattachees} communes mises à jour ({annee or 'année non lue'})"
              + (f" ; non rattachées : {', '.join(non_rattachees)}" if non_rattachees else "")
              + (f" ; ambiguës : {', '.join(ambigues)}" if ambigues else ""))
    tracer(session, auteur, "carte:population", "communes", detail)
    session.commit()
    return {"nb": rattachees, "non_rattachees": non_rattachees, "ambigues": ambigues,
            "total": sum(l["total"] for l in lues), "adultes": sum(l["adultes"] for l in lues), "message": detail}


def charger_population(session: Session, contenu: bytes | None = None, nom_fichier: str = "",
                       auteur: str = "système", client=None) -> dict:
    """Lit le PDF de l'IHSI (fourni, ou téléchargé depuis la page « Projections et estimations de la population »)."""
    import httpx

    from app.config import get_settings
    from app.connectors.ihsi import annee_estimations, lien_pdf_population, lire_communes_ihsi, textes_pdf

    if contenu is None:
        page = get_settings().ihsi_page_population
        client = client or httpx.Client(follow_redirects=True, timeout=120)
        lien = lien_pdf_population(client.get(page).text)
        if not lien:
            raise ValueError(f"Aucun PDF trouvé sur la page de l'IHSI : {page}")
        rep = client.get(lien)
        if rep.status_code != 200 or not rep.content.startswith(b"%PDF"):
            raise ValueError(f"PDF de l'IHSI impossible à télécharger : {lien} (code {rep.status_code}).")
        contenu, nom_fichier = rep.content, lien
    textes = textes_pdf(contenu)
    annee = annee_estimations(textes)
    source = f"IHSI — Estimations désagrégées de la population haïtienne en {annee or '?'} (DSDS), population de 18 ans et plus"
    r = actualiser_population(session, lire_communes_ihsi(textes), annee, source, auteur=auteur)
    tracer(session, auteur, "carte:population", "fichier", nom_fichier or "fichier importé")
    session.commit()
    return r


# ---------------------------------------------------------------- Restitution

TYPES_CARTE = ("caisse", "banque")


def date_de_source(source: str | None) -> str | None:
    """« … (Au 30 Juin 2026), dépôts à vue » → « 30 juin 2026 » ; « … (février 2026) » → « février 2026 »."""
    if not source:
        return None
    dates = re.findall(r"\(([^()]*\d{4})\)", source)
    if not dates:
        return None
    d = re.sub(r"^\s*au\s+", "", dates[-1].strip(), flags=re.I)
    return d[:1].lower() + d[1:] if d[:1].isalpha() and not d[:2].isupper() else d.lower()


def _pour_100000(points: int, adultes: int | None) -> float | None:
    return round(points / adultes * 100000, 1) if adultes else None


def _evolution(session: Session) -> dict | None:
    ref = list(session.scalars(select(PointService).where(PointService.type == "banque_ref")))
    if not ref:
        return None
    act = list(session.scalars(select(PointService).where(PointService.type == "banque")))
    cle = lambda p: (p.institution.strip().upper(), sans_accents(p.lieu))
    avant, apres = {cle(p): p for p in ref}, {cle(p): p for p in act}

    def ligne(p: PointService) -> dict:
        return {"institution": p.institution, "lieu": p.lieu, "commune": p.commune.nom if p.commune else None,
                "departement": p.departement_code}

    par_dep: dict[str, dict] = defaultdict(lambda: {"avant": 0, "apres": 0})
    par_com: dict[str, dict] = {}
    for nom, groupe in (("avant", avant), ("apres", apres)):
        for p in groupe.values():
            if p.departement_code:
                par_dep[p.departement_code][nom] += 1
            if p.commune:
                c = par_com.setdefault(p.commune.code, {"code": p.commune.code, "nom": p.commune.nom,
                                                        "departement": p.commune.departement_code,
                                                        "lon": p.commune.lon, "lat": p.commune.lat, "avant": 0, "apres": 0})
                c[nom] += 1
    return {
        "date_reference": date_de_source(ref[0].source), "date_actuelle": date_de_source(act[0].source) if act else None,
        "total_avant": len(avant), "total_apres": len(apres),
        "departements": [{"code": k, **v} for k, v in sorted(par_dep.items())],
        "communes": sorted((c for c in par_com.values() if c["avant"] != c["apres"]),
                           key=lambda c: c["apres"] - c["avant"]),
        "disparues": [ligne(avant[k]) for k in sorted(avant.keys() - apres.keys())],
        "apparues": [ligne(apres[k]) for k in sorted(apres.keys() - avant.keys())],
    }


def resume_carte(session: Session) -> dict:
    """Totaux par département et par commune (avec la population quand elle est chargée), points à vérifier ou
    non placés, dates des sources et, si le réseau de référence est chargé, évolution du réseau bancaire."""
    communes = list(session.scalars(select(Commune)))
    adultes_dep: dict[str, int] = defaultdict(int)
    population_chargee = any(c.adultes for c in communes)
    for c in communes:
        adultes_dep[c.departement_code] += c.adultes or 0
    par_dep: dict[str, dict] = defaultdict(lambda: {"caisse": 0, "banque": 0})
    par_com: dict[int, dict] = {}
    a_verifier, non_places, sources = [], [], {}
    totaux = {"caisse": 0, "banque": 0}
    for p in session.scalars(select(PointService).where(PointService.type.in_(TYPES_CARTE))):
        sources[p.type] = p.source
        totaux[p.type] = totaux.get(p.type, 0) + 1
        if p.departement_code:
            par_dep[p.departement_code][p.type] += 1
        if p.commune:
            c = par_com.setdefault(p.commune.id, {"code": p.commune.code, "nom": p.commune.nom, "departement": p.commune.departement_code,
                                                  "lon": p.commune.lon, "lat": p.commune.lat, "caisse": 0, "banque": 0,
                                                  "adultes": p.commune.adultes})
            c[p.type] += 1
        else:
            non_places.append({"type": p.type, "institution": p.institution, "lieu": p.lieu})
        if p.a_verifier and p.commune:
            a_verifier.append({"type": p.type, "institution": p.institution, "lieu": p.lieu, "commune": p.commune.nom})
    for c in par_com.values():
        c["pour_100000"] = _pour_100000(c["caisse"] + c["banque"], c["adultes"])
    departements = []
    for k in sorted(set(par_dep) | ({c.departement_code for c in communes} if population_chargee else set())):
        v = par_dep[k]
        departements.append({"code": k, **v, "adultes": adultes_dep.get(k) or None,
                             "pour_100000": _pour_100000(v["caisse"] + v["banque"], adultes_dep.get(k))})
    sans_point = sorted((c for c in communes if c.id not in par_com and c.adultes),
                        key=lambda c: -(c.adultes or 0))
    source_pop = next((c.population_source for c in communes if c.population_source), None)
    if source_pop:
        sources["population"] = source_pop
    dates = {t: date_de_source(s) for t, s in sources.items() if t in TYPES_CARTE}
    if source_pop:
        dates["population"] = str(next(c.population_annee for c in communes if c.population_source))
    adultes_total = sum(c.adultes or 0 for c in communes)
    # Toutes les communes, avec l'offre (points par type, y compris le réseau bancaire de référence) et la demande
    # (IHSI) : l'interface les regroupe par département ou arrondissement et calcule les ratios offre / demande.
    points_par_commune: dict[int, dict] = defaultdict(lambda: {"caisse": 0, "banque": 0, "banque_ref": 0})
    for type_point, commune_id in session.execute(select(PointService.type, PointService.commune_id)
                                                  .where(PointService.commune_id.is_not(None))):
        points_par_commune[commune_id][type_point] += 1
    toutes = [{
        "code": c.code, "nom": c.nom, "departement": c.departement_code, "arrondissement": c.arrondissement,
        "lon": c.lon, "lat": c.lat, **points_par_commune[c.id], "population": c.population, "adultes": c.adultes, "femmes": c.femmes,
        "hommes": c.hommes, "rural": c.rural, "menages": c.menages, "superficie_km2": c.superficie_km2,
    } for c in sorted(communes, key=lambda c: (c.departement_code, c.arrondissement or "", c.nom))]
    return {
        "unites": toutes,
        "departements": departements,
        "communes": sorted(par_com.values(), key=lambda c: -(c["caisse"] + c["banque"])),
        "totaux": {**totaux, "communes_servies": len(par_com), "communes": len(communes),
                   "adultes": adultes_total or None,
                   "pour_100000": _pour_100000(totaux["caisse"] + totaux["banque"], adultes_total),
                   "adultes_sans_point": sum(c.adultes or 0 for c in sans_point) or None},
        "communes_sans_point": [{"code": c.code, "nom": c.nom, "departement": c.departement_code,
                                 "adultes": c.adultes} for c in sans_point[:15]],
        "non_places": non_places, "a_verifier": a_verifier, "sources": sources, "dates": dates,
        "evolution": _evolution(session),
        "attribution": "Contours : geoBoundaries (FEWS NET, 2018), licence CC BY 4.0",
    }
