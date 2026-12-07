"""Connecteur BRH : rapports statistiques trimestriels publiés sur le site WordPress de la BRH.

Les tests n'appellent pas le site : un petit classeur reproduit la présentation du vrai fichier (T1 2026)."""
import io

import httpx
import openpyxl
import pytest

from app.connectors.base import ErreurSource
from app.connectors.brh import ConnecteurBRH, lire_date
from app.services.mises_a_jour import mettre_a_jour


def trimestriel(session, code: str, annee: int, trimestre: int):
    from sqlalchemy import select

    from app.models import Indicateur, Observation, Periode, Source

    return session.scalar(select(Observation.valeur).join(Indicateur).join(Periode).join(Source).where(
        Indicateur.code == code, Source.code == "BRH", Periode.annee == annee, Periode.trimestre == trimestre,
        Observation.est_courante))


def classeur_brh(avec_feuille_prets: bool = True) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "nbre de cptes de dépôts "
    for bloc, (date, total) in enumerate([("AU  31 Décembre 2025", 2937225), ("AU  30 Septembre 2025", 2965070)]):
        base = bloc * 12
        ws.cell(base + 1, 1, "NOMBRE DE COMPTES DE DÉPÔTS PAR BANQUE")
        ws.cell(base + 3, 1, date)
        for j, entete in enumerate(["BNC", "BPH", "TOTAL"], start=2):
            ws.cell(base + 6, j, entete)
        ws.cell(base + 7, 1, "Épargne"), ws.cell(base + 7, 4, 2772869)
        ws.cell(base + 10, 1, "TOTAL"), ws.cell(base + 10, 4, total)
    if avec_feuille_prets:
        p = wb.create_sheet("nbre de prêts ")
        p.cell(4, 1, "EVOLUTION DU NOMBRE DE PRÊTS PAR BANQUE")
        p.cell(7, 3, "BNC"), p.cell(7, 5, "TOTAL")
        for i, (date, total) in enumerate([("Déc. 2024", 50000), ("Sept. 2025", 44621), ("Déc. 2025", 44777)]):
            p.cell(9 + 2 * i, 1, date), p.cell(9 + 2 * i, 5, total)
    flux = io.BytesIO()
    wb.save(flux)
    return flux.getvalue()


def faux_site(contenu: bytes) -> httpx.Client:
    def repondre(requete: httpx.Request) -> httpx.Response:
        url = str(requete.url)
        if "/wp-json/wp/v2/pages" in url:
            liens = ["rap-stats-trim-1-25.xlsx", "rap-stats-trim-4.-24xlsx.xlsx", "Trim-3-2026_-provisoire.xlsx",
                     "trim_1_2022.xlsx", "note.pdf"]
            html = "".join(f'<a href="https://www.brh.ht/wp-content/uploads/{n}">x</a>' for n in liens)
            return httpx.Response(200, json=[{"content": {"rendered": html}}])
        if url.endswith("Trim-3-2026_-provisoire.xlsx"):
            return httpx.Response(200, content=contenu)
        return httpx.Response(404)
    return httpx.Client(transport=httpx.MockTransport(repondre))


def test_dates_d_arrete():
    assert lire_date("AU  31 Décembre  2024") == (2024, 4)
    assert lire_date("Sept. 2015") == (2015, 3)
    assert lire_date("Mars 2020") == (2020, 1)
    assert lire_date("TOTAL") is None


def test_le_connecteur_prend_le_fichier_le_plus_recent_et_charge_les_valeurs(session):
    c = mettre_a_jour(session, "BRH", declencheur="manuel", auteur="test", client=faux_site(classeur_brh()))
    if c.statut == "en contrôle":  # premier chargement : variations à confirmer, comme pour les autres sources
        from app.services.chargement import decider
        c = decider(session, c, "accepter", "test", "test")
    assert c.statut == "chargé", c.message
    assert trimestriel(session, "USA-05", 2025, 4) == 2937225
    assert trimestriel(session, "USA-05", 2025, 3) == 2965070
    assert trimestriel(session, "USA-06", 2024, 4) == 50000


def test_relancer_ne_cree_pas_de_doublon(session):
    for _ in range(2):
        c = mettre_a_jour(session, "BRH", declencheur="manuel", auteur="test", client=faux_site(classeur_brh()))
        if c.statut == "en contrôle":
            from app.services.chargement import decider
            decider(session, c, "accepter", "test", "test")
    assert c.nb_nouvelles == 0 and c.nb_inchangees == 5


def test_presentation_changee_message_clair(session):
    connecteur = ConnecteurBRH(session, client=faux_site(classeur_brh(avec_feuille_prets=False)))
    with pytest.raises(ErreurSource, match="nbre de prets"):
        connecteur.extraire()


def test_tester_la_connexion(session):
    r = ConnecteurBRH(session, client=faux_site(classeur_brh())).tester()
    assert r.ok and r.details[0].startswith("Trim-3-2026_-provisoire.xlsx") and "provisoire" in r.details[0]


def test_periode_lue_dans_le_nom_du_fichier():
    from app.connectors.brh import periode_du_fichier
    assert periode_du_fichier("https://x/rap-stats-trim-1-26_-V2.xlsx") == (2026, 1)
    assert periode_du_fichier("https://x/Trim-3-2026_-provisoire.xlsx") == (2026, 3)
    assert periode_du_fichier("https://x/rapstat-trim-4-2025.xlsx") == (2025, 4)
    assert periode_du_fichier("https://x/trim_1_2022.xlsx") == (2022, 1)
    assert periode_du_fichier("https://x/agregatsmon.xls") is None
