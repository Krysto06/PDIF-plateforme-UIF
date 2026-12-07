"""Connecteur BRH — rapports statistiques trimestriels du système bancaire (Direction de la Supervision).

La BRH n'a pas d'API de données. Ses fichiers sont publiés sur son site WordPress, dont l'interface publique
donne le contenu de ses pages (vérifié le 07/12/2026) :
  https://www.brh.ht/wp-json/wp/v2/pages?slug=rapports-statistiques-2  → page « Rapports statistiques » et ses
  liens vers les fichiers Excel (106 fichiers, de 2000 au 3e trimestre 2026), aux noms variables :
  « rap-stats-trim-1-26_-V2.xlsx », « Trim-3-2026_-provisoire.xlsx », « rapstat-trim-4-2025.xlsx », « trim_1_2022.xlsx ».
Le connecteur prend le fichier du trimestre le plus récent d'après son NOM (la date de mise en ligne ne suffit
pas : un ancien fichier peut être remis en ligne), puis lit deux feuilles (structure vérifiée sur le fichier T1 2026) :
  « nbre de cptes de dépôts »  : blocs « AU 31 Décembre 2025 », ligne « TOTAL », colonne « TOTAL »  → USA-05
  « nbre de prêts »            : lignes « Déc. 2014 », « Mars 2015 »…, colonne « TOTAL »            → USA-06
Périodes : trimestre civil de la date d'arrêté (mars = T1, juin = T2, septembre = T3, décembre = T4).
Si la BRH change la présentation du fichier, le connecteur s'arrête avec un message clair au lieu de charger
des valeurs fausses.
"""
import io
import re
import time
import unicodedata

import httpx
import openpyxl
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.connectors.base import ConnecteurAPI, ErreurSource, ResultatTest, log, obtenir_json
from app.models import SerieSource, Source
from app.quality.modeles import STANDARD

MOIS = {"janvier": 1, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7, "aout": 8,
        "septembre": 9, "sept": 9, "octobre": 10, "novembre": 11, "decembre": 12, "dec": 12}
FEUILLE_COMPTES = "nbre de cptes de depots"
FEUILLE_PRETS = "nbre de prets"


def sans_accents(texte: str) -> str:
    texte = unicodedata.normalize("NFKD", str(texte)).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", texte).strip().lower()


def trimestre_de(mois: int) -> int:
    return (mois - 1) // 3 + 1


def lire_date(texte: str) -> tuple[int, int] | None:
    """« AU 31 Décembre 2025 » ou « Déc. 2014 » → (2025, 4) ; None si la cellule n'est pas une date d'arrêté."""
    t = sans_accents(texte).replace(".", " ")
    m = re.search(r"([a-z]+)\s+(\d{4})", t)
    if not m or m.group(1) not in MOIS:
        return None
    return int(m.group(2)), trimestre_de(MOIS[m.group(1)])


def periode_du_fichier(lien: str) -> tuple[int, int] | None:
    """« …trim-1-26_-V2.xlsx » → (2026, 1) ; « Trim-3-2026_-provisoire.xlsx » → (2026, 3). Trimestre de l'exercice
    fiscal de la BRH (octobre-septembre), tel qu'écrit dans le nom : sert seulement à trouver le plus récent."""
    m = re.search(r"trim[-_ ]?([1-4])[-_. ]+(\d{4}|\d{2})(?!\d)", lien.rsplit("/", 1)[-1].lower())
    if not m:
        return None
    annee = int(m.group(2))
    return (annee + 2000 if annee < 100 else annee, int(m.group(1)))


def _feuille(classeur, nom_cherche: str):
    for nom in classeur.sheetnames:
        if sans_accents(nom) == nom_cherche:
            return classeur[nom]
    raise ErreurSource(f"Feuille « {nom_cherche} » absente du rapport statistique : la BRH a peut-être changé "
                       "la présentation du fichier. Vérifier le fichier, puis adapter le connecteur (app/connectors/brh.py).")


def _nombre(v) -> float | None:
    if isinstance(v, (int, float)):
        return float(v)
    return None


def lire_comptes(classeur) -> list[tuple[int, int, float]]:
    """(année, trimestre, nombre total de comptes de dépôts) pour chaque bloc de la feuille."""
    resultats, periode, col_total = [], None, None
    for ligne in _feuille(classeur, FEUILLE_COMPTES).iter_rows(values_only=True):
        cellules = ["" if c is None else str(c) for c in ligne]
        premiere = sans_accents(cellules[0]) if cellules else ""
        if premiere.startswith("au "):
            periode, col_total = lire_date(cellules[0]), None
        elif "total" in [sans_accents(c) for c in cellules[1:]]:
            col_total = [sans_accents(c) for c in cellules].index("total")
        elif premiere == "total" and periode and col_total is not None:
            valeur = _nombre(ligne[col_total])
            if valeur is not None:
                resultats.append((*periode, valeur))
            periode = None
    return resultats


def lire_prets(classeur) -> list[tuple[int, int, float]]:
    """(année, trimestre, nombre total de prêts) pour chaque ligne datée de la feuille."""
    resultats, col_total = [], None
    for ligne in _feuille(classeur, FEUILLE_PRETS).iter_rows(values_only=True):
        cellules = ["" if c is None else str(c) for c in ligne]
        normalises = [sans_accents(c) for c in cellules]
        if col_total is None and "total" in normalises:
            col_total = normalises.index("total")
            continue
        if col_total is None or not cellules or not cellules[0]:
            continue
        periode = lire_date(cellules[0])
        valeur = _nombre(ligne[col_total]) if col_total < len(ligne) else None
        if periode and valeur is not None:
            resultats.append((*periode, valeur))
    return resultats


class ConnecteurBRH(ConnecteurAPI):
    code_source = "BRH"
    modele = STANDARD

    def __init__(self, session: Session, client: httpx.Client | None = None):
        self.session = session
        self.client = client or httpx.Client(follow_redirects=True)
        self.classeur, self.fichier = None, ""
        self.reglages = get_settings()

    def _series(self) -> dict[str, str]:
        """Code de série → code d'indicateur, depuis la table serie_source (rien en dur)."""
        return {s.code_serie: s.indicateur.code for s in self.session.scalars(
            select(SerieSource).join(Source).where(Source.code == self.code_source, SerieSource.actif))}

    def _fichiers(self) -> list[dict]:
        """Fichiers Excel de la page « Rapports statistiques », du trimestre le plus récent au plus ancien."""
        url = f"{self.reglages.brh_base_url}/wp-json/wp/v2/pages"
        rep = obtenir_json(self.client, url, params={"slug": self.reglages.brh_page_rapports, "_fields": "content"})
        if not isinstance(rep, list) or not rep:
            raise ErreurSource(f"Page des rapports statistiques introuvable sur le site de la BRH ({url}).")
        html = rep[0].get("content", {}).get("rendered", "")
        fichiers = []
        for lien in dict.fromkeys(re.findall(r'href="([^"]+\.xlsx?)"', html)):
            periode = periode_du_fichier(lien)
            if periode:
                fichiers.append({"source_url": lien, "periode": periode, "provisoire": "provisoire" in lien.lower()})
        return sorted(fichiers, key=lambda f: f["periode"], reverse=True)

    def tester(self) -> ResultatTest:
        try:
            fichiers = self._fichiers()
        except ErreurSource as exc:
            return ResultatTest(False, f"Site de la BRH injoignable : {exc}", [])
        if not fichiers:
            return ResultatTest(False, "Aucun rapport statistique trouvé sur le site de la BRH.", [])
        details = [f"{f['source_url'].rsplit('/', 1)[-1]} (trimestre {f['periode'][1]} de l'exercice {f['periode'][0]}"
                   f"{', provisoire' if f['provisoire'] else ''})" for f in fichiers[:5]]
        return ResultatTest(True, f"Connexion réussie : {len(fichiers)} rapport(s) statistique(s) trouvé(s).", details)

    def _telecharger(self, url: str) -> bytes:
        attente = self.reglages.http_attente_secondes
        for essai in range(1, self.reglages.http_essais + 1):
            try:
                r = self.client.get(url, timeout=max(self.reglages.http_timeout_secondes, 120))
                if r.status_code == 200 and r.content[:2] == b"PK":
                    return r.content
                erreur = f"code HTTP {r.status_code}"
            except httpx.HTTPError as exc:
                erreur = f"{type(exc).__name__} : {exc}"
            log.warning("Téléchargement BRH, essai %s échoué (%s)", essai, erreur)
            if essai < self.reglages.http_essais:
                time.sleep(attente)
                attente *= 2
        raise ErreurSource(f"Rapport statistique BRH impossible à télécharger : {url} ({erreur}).")

    def lire(self, contenu: bytes) -> pd.DataFrame:
        series = self._series()
        try:
            classeur = openpyxl.load_workbook(io.BytesIO(contenu), read_only=True, data_only=True)
        except Exception as exc:
            raise ErreurSource(f"Rapport statistique illisible : {exc}") from exc
        self.classeur = classeur  # gardé pour la carte des points de service (feuille « dépôts à vue »)
        lignes = []
        for code_serie, lecteur in (("rap-stats:nbre de cptes de dépôts:TOTAL", lire_comptes),
                                    ("rap-stats:nbre de prêts:TOTAL", lire_prets)):
            if code_serie not in series:
                continue
            valeurs = lecteur(classeur)
            if not valeurs:
                raise ErreurSource(f"Aucune valeur lue pour {code_serie} : la présentation du fichier a peut-être changé.")
            for annee, trimestre, valeur in valeurs:
                lignes.append({"indicateur": series[code_serie], "pays": self.reglages.pays_principal, "departement": "",
                               "sexe": "Total", "annee": annee, "trimestre": trimestre, "institution": "",
                               "valeur": valeur})
        return pd.DataFrame(lignes).drop_duplicates(subset=["indicateur", "annee", "trimestre"], keep="first")

    def extraire(self) -> pd.DataFrame:
        fichiers = self._fichiers()
        if not fichiers:
            raise ErreurSource("Aucun rapport statistique trouvé sur le site de la BRH.")
        self.fichier = fichiers[0]["source_url"]
        return self.lire(self._telecharger(self.fichier))

    def normaliser(self, df_brut: pd.DataFrame) -> pd.DataFrame:
        return df_brut.assign(source=self.code_source)
