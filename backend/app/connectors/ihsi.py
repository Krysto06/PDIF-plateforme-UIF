"""Import des fichiers de l'IHSI (pas d'API publique à ce jour).

Premier besoin : population par département, sexe et tranche d'âge (modèle ihsi_population, voir templates/).
Le connecteur calcule deux séries auxiliaires, dénominateurs des taux par département :
- POP-TOT : population totale ;
- POP-ADU : population de 15 ans et plus.
Si l'IHSI ouvre une API, il suffira d'écrire un ConnecteurAPI qui rend les mêmes colonnes.

Deuxième besoin (07/12/2026) : population de chaque commune pour la carte des points de service. Le site de l'IHSI
n'a pas d'interface WordPress ni d'API (vérifié le 07/12/2026) : il publie des PDF. La fonction
`lire_population_communes` lit le document « Estimations désagrégées de la population haïtienne en 2024 »
(DSDS, juillet 2024, 509 pages), tableaux « Population totale par sexe et population de 18 ans & + » par
département (annexe 35) : une ligne « 1- Commune de Port-au-Prince  989447 468815 520632 681481 » par commune
(les deux sexes, masculin, féminin, 18 ans et plus). Les estimations portent sur les 140 anciennes communes.
"""
import io
import re

import pandas as pd

from app.connectors.base import Connecteur
from app.quality.modeles import IHSI_POPULATION

AGE_ADULTE = 15


def borne_basse(groupe: str) -> int:
    return int(re.match(r"\d+", str(groupe).strip()).group())


class ConnecteurIHSI(Connecteur):
    code_source = "IHSI"
    modele = IHSI_POPULATION

    def __init__(self, nb_departements: int = 10, pays: str = "HTI"):
        self.nb_departements = nb_departements
        self.pays = pays

    def normaliser(self, df_brut: pd.DataFrame) -> pd.DataFrame:
        df = df_brut.copy()
        for col in ("departement", "sexe", "groupe_age"):
            df[col] = df[col].astype("string").str.strip()
        df["population"] = pd.to_numeric(df["population"], errors="coerce")
        df["annee"] = pd.to_numeric(df["annee"], errors="coerce")
        df = df.dropna(subset=["departement", "sexe", "groupe_age", "annee", "population"])
        df["adulte"] = df["groupe_age"].map(borne_basse) >= AGE_ADULTE

        tot = df.groupby(["departement", "sexe", "annee"], as_index=False)["population"].sum()
        adu = df[df["adulte"]].groupby(["departement", "sexe", "annee"], as_index=False)["population"].sum()
        lignes = pd.concat([tot.assign(indicateur="POP-TOT"), adu.assign(indicateur="POP-ADU")])

        # Total = F + H quand le fichier ne donne pas la ligne Total
        sans_total = []
        for (ind, dep, annee), g in lignes.groupby(["indicateur", "departement", "annee"]):
            sexes = set(g["sexe"])
            if "Total" not in sexes and {"F", "H"} <= sexes:
                sans_total.append({"indicateur": ind, "departement": dep, "annee": annee, "sexe": "Total",
                                   "population": g[g["sexe"].isin(["F", "H"])]["population"].sum()})
        lignes = pd.concat([lignes, pd.DataFrame(sans_total)], ignore_index=True)

        # Total national seulement si les 10 départements sont présents (sinon il serait faux)
        nationales = []
        for (ind, sexe, annee), g in lignes.groupby(["indicateur", "sexe", "annee"]):
            if g["departement"].nunique() == self.nb_departements:
                nationales.append({"indicateur": ind, "departement": "", "sexe": sexe, "annee": annee,
                                   "population": g["population"].sum()})
        lignes = pd.concat([lignes, pd.DataFrame(nationales)], ignore_index=True)

        return pd.DataFrame({
            "indicateur": lignes["indicateur"], "pays": self.pays, "departement": lignes["departement"],
            "sexe": lignes["sexe"], "annee": lignes["annee"].astype(int), "trimestre": 0, "institution": "",
            "valeur": lignes["population"], "source": self.code_source,
        })


# ---------------------------------------------------------------- Population des communes (PDF de l'IHSI)

RE_TABLEAU = re.compile(r"^\s*TABLEAU\s+(\d+)", re.I)
# « 1- Commune de … », « 2- Communes de … » et la coquille « 4- Comune de Caracol » du document 2024
RE_COMMUNE = re.compile(r"^\s*\d+\s*-\s*Comm?unes?\s+(?:de\s+l['’]\s*|de\s+la\s+|des\s+|du\s+|de\s+|d['’]\s*)?(.*?)\s*$", re.I)
RE_QUATRE = re.compile(r"^(.*?)\s{2,}(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$")
DEBUTS_NON_NOM = ("zones", "zone", "ville", "section", "quartier", "aire", "i-", "ii-", "iii-", "iv-", "v-")


def lien_pdf_population(html: str) -> str | None:
    """Premier lien PDF de la page « Projections et estimations de la population » de l'IHSI."""
    m = re.search(r'href="([^"]+\.pdf)"', html, re.I)
    return m.group(1) if m else None


def textes_pdf(contenu: bytes) -> list[str]:
    """Texte de chaque page, mise en page conservée (colonnes alignées)."""
    from pypdf import PdfReader

    lecteur = PdfReader(io.BytesIO(contenu))
    return [page.extract_text(extraction_mode="layout") or "" for page in lecteur.pages]


def annee_estimations(textes: list[str]) -> int | None:
    for t in textes[:3]:
        m = re.search(r"POPULATION\s+HA[IÏ]TIENNE\s+EN\s+(\d{4})", t, re.I)
        if m:
            return int(m.group(1))
    return None


def lire_population_communes(textes: list[str]) -> list[dict]:
    """[{nom, total, hommes, femmes, adultes}] pour chaque commune des tableaux « … par sexe et population de
    18 ans & + ». Les tableaux voisins (ménages, superficie, densité) ont aussi quatre colonnes : on ne lit une
    ligne que si le tableau en cours est bien celui de la population par sexe et des 18 ans et plus."""
    lignes = [l for t in textes for l in t.splitlines()]
    resultats, dans_tableau = [], False
    for i, ligne in enumerate(lignes):
        if RE_TABLEAU.match(ligne):
            entete = " ".join(lignes[i:i + 4]).upper()
            dans_tableau = "PAR SEXE" in entete and "18 ANS" in entete
            continue
        if not dans_tableau:
            continue
        m = RE_COMMUNE.match(ligne)
        if not m:
            continue
        reste = m.group(1)
        q = RE_QUATRE.match(reste)
        # Nom coupé sur deux lignes : la fin du nom suit la ligne des nombres (ou, selon l'outil d'extraction,
        # les nombres sont seuls sur la ligne suivante et la fin du nom vient après).
        if q:
            nom, nombres, k = q.group(1), q.groups()[1:], i + 1
        else:
            suivante = RE_QUATRE.match("x  " + lignes[i + 1].strip()) if i + 1 < len(lignes) else None
            if not suivante:
                continue
            nom, nombres, k = reste, suivante.groups()[1:], i + 2
        fin = lignes[k].strip() if k < len(lignes) else ""
        if fin and not re.search(r"\d", fin) and not fin.lower().startswith(DEBUTS_NON_NOM):
            nom = f"{nom} {fin}"
        total, hommes, femmes, adultes = map(int, nombres)
        resultats.append({"nom": " ".join(nom.split()), "total": total, "hommes": hommes, "femmes": femmes,
                          "adultes": adultes})
    return resultats
