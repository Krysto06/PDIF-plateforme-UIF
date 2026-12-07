"""Import des fichiers de l'IHSI (pas d'API publique à ce jour).

Premier besoin : population par département, sexe et tranche d'âge (modèle ihsi_population, voir templates/).
Le connecteur calcule deux séries auxiliaires, dénominateurs des taux par département :
- POP-TOT : population totale ;
- POP-ADU : population de 15 ans et plus.
Si l'IHSI ouvre une API, il suffira d'écrire un ConnecteurAPI qui rend les mêmes colonnes.

Deuxième besoin (07/12/2026) : population de chaque commune pour la carte des points de service. Le site de l'IHSI
n'a pas d'interface WordPress ni d'API (vérifié le 07/12/2026) : il publie des PDF. La fonction
`lire_communes_ihsi` lit le document « Estimations désagrégées de la population haïtienne en 2024 »
(DSDS, juillet 2024, 509 pages), annexe 35 : tableaux « Population totale par sexe et population de 18 ans & + »
(une ligne « 1- Commune de Port-au-Prince  989447 468815 520632 681481 » par commune, puis ses lignes « Zones
Urbaines » et « Zones Rurales ») et « Population totale, ménages, superficie et densité ». Les estimations portent
sur les 140 anciennes communes, rangées dans 42 arrondissements. Contrôles faits le 07/12/2026 sur le vrai document :
140 communes ; sommes égales aux totaux nationaux publiés (11 867 032 habitants, 7 427 007 adultes, 3 946 511 ruraux).
"""
import io
import re
import unicodedata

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
# Coquilles du document 2024 : « ARRONDISSEMNT », « ARRONDISSMENT » ; numéro romain parfois absent ou sans tiret
RE_ARRONDISSEMENT = re.compile(r"^\s*(?:[IVX]+\s*-?\s*)?ARRONDISS[A-Z]*\s+(.*?)\s*$", re.I)
RE_QUATRE = re.compile(r"^(.*?)\s{2,}([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*$")
RE_RURAL = re.compile(r"^\s*Zones?\s+Rurales?\s+Rurale?\s+([\d.]+|-)", re.I)
RE_URBAIN = re.compile(r"^\s*Zones?\s+Urbaines?\s+(?:Urbain\s+)?([\d.]+)\s", re.I)
DEBUTS_NON_NOM = ("zones", "zone", "ville", "section", "quartier", "aire", "i-", "ii-", "iii-", "iv-", "v-")
PETITS_MOTS = {"de", "du", "des", "la", "le", "les", "au", "aux", "à", "a", "en"}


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


def nom_propre(nom: str) -> str:
    """« PORT-AU-PRINCE » → « Port-au-Prince », « L'ANSE-A-VEAU » → « L'Anse-a-Veau »."""
    def mot(m: str, premier: bool) -> str:
        bas = m.lower()
        if bas in PETITS_MOTS and not premier:
            return bas
        if "'" in bas or "’" in bas:
            a, _, b = bas.replace("’", "'").partition("'")
            return f"{a.capitalize()}'{b.capitalize()}"
        return bas.capitalize()
    mots = re.split(r"([\s-]+)", nom.strip())
    return "".join(m if re.fullmatch(r"[\s-]+", m) else mot(m, i == 0) for i, m in enumerate(mots))


def _nom_et_nombres(lignes: list[str], i: int, reste: str) -> tuple[str, tuple[str, ...]] | None:
    """Nom d'une unité et ses quatre nombres, même quand le nom est coupé sur deux lignes : la fin du nom suit la
    ligne des nombres (ou, selon l'outil d'extraction, les nombres sont seuls sur la ligne suivante)."""
    q = RE_QUATRE.match(("x  " + reste) if re.match(r"[\d.]", reste) else reste)
    if q:  # (nom entièrement sur la ligne suivante quand la ligne commence par les nombres)
        nom, nombres, k = ("" if re.match(r"[\d.]", reste) else q.group(1)), q.groups()[1:], i + 1
    else:
        suivante = RE_QUATRE.match("x  " + lignes[i + 1].strip()) if i + 1 < len(lignes) else None
        if not suivante:
            return None
        nom, nombres, k = reste, suivante.groups()[1:], i + 2
    fin = lignes[k].strip() if k < len(lignes) else ""
    if fin and not re.search(r"\d", fin) and not fin.lower().startswith(DEBUTS_NON_NOM):
        nom = f"{nom} {fin}"
    return re.sub(r"\s*-\s*", "-", " ".join(nom.split())).strip(), nombres


def cle_nom(nom: str) -> str:
    """Clé de rapprochement entre tableaux : sans accents ni ponctuation (« Petit- Gôave » = « Petit-Goâve »)."""
    s = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def lire_communes_ihsi(textes: list[str]) -> list[dict]:
    """Une ligne par commune, en réunissant deux familles de tableaux de l'annexe 35 :
    - « Population totale par sexe et population de 18 ans & + » : total, hommes, femmes, adultes, et la ligne
      « Zones Rurales » de la commune (population rurale ; « - » = 0) ;
    - « Population totale, ménages, superficie et densité » : ménages et superficie (km²).
    L'arrondissement vient des lignes « I- ARRONDISSEMENT DE … » qui précèdent les communes."""
    lignes = [l for t in textes for l in t.splitlines()]
    communes: dict[str, dict] = {}
    mode, arrondissement, courante = None, None, None
    for i, ligne in enumerate(lignes):
        if RE_TABLEAU.match(ligne):
            entete = " ".join(lignes[i:i + 4]).upper()
            mode = "sexe" if "PAR SEXE" in entete and "18 ANS" in entete else \
                "menages" if "MÉNAGES" in entete and "SUPERFICIE" in entete and "COMMUNES" in " ".join(lignes[i:i + 6]).upper() else None
            courante = None
            continue
        if mode is None:
            continue
        a = RE_ARRONDISSEMENT.match(ligne)
        if a:
            nom = re.sub(r"[\d.\s]+$", "", a.group(1)).strip()
            suite = lignes[i + 1].strip() if i + 1 < len(lignes) else ""
            if suite and not re.search(r"\d", suite) and not suite.lower().startswith(DEBUTS_NON_NOM):
                nom = f"{nom}{'' if nom.endswith('-') else ' '}{suite}".strip()
            nom = re.sub(r"^DES\s+", "LES ", nom, flags=re.I)
            nom = re.sub(r"^(?:DE\s+|DU\s+|D['’]\s*)", "", nom, flags=re.I).strip()
            arrondissement = nom_propre(nom) if nom else arrondissement
            courante = None
            continue
        m = RE_COMMUNE.match(ligne)
        if m:
            lu = _nom_et_nombres(lignes, i, m.group(1))
            if not lu:
                continue
            nom, nombres = lu
            c = communes.setdefault(cle_nom(nom), {"nom": nom})
            if mode == "sexe":
                total, hommes, femmes, adultes = (int(float(x)) for x in nombres)
                c.update(total=total, hommes=hommes, femmes=femmes, adultes=adultes, arrondissement=arrondissement)
            else:
                c.update(menages=int(float(nombres[1])), superficie_km2=float(nombres[2]))
            courante = c if mode == "sexe" else None
            continue
        if courante is not None:  # premières lignes « Zones Urbaines » et « Zones Rurales » après la commune
            r, u = RE_RURAL.match(ligne), RE_URBAIN.match(ligne)
            if r and "_rural" not in courante:
                courante["_rural"] = 0 if r.group(1) == "-" else int(float(r.group(1)))
            if u and "_urbain" not in courante:
                courante["_urbain"] = int(float(u.group(1)))
    resultat = []
    for c in communes.values():
        if "total" not in c:
            continue
        # Population rurale : la ligne « Zones Rurales » ; à défaut (ligne absente du document), total − urbain
        rural, urbain = c.pop("_rural", None), c.pop("_urbain", None)
        c["rural"] = rural if rural is not None else (c["total"] - urbain if urbain is not None else 0)
        resultat.append(c)
    return resultat
