"""Carte (ajouts du 07/12/2026) : évolution du réseau bancaire depuis le rapport de référence, population des
communes (PDF de l'IHSI) et dates des sources affichées sous la carte."""
import io

import httpx
import openpyxl
import pytest
from sqlalchemy import select

from app.connectors.ihsi import annee_estimations, lien_pdf_population, lire_communes_ihsi
from app.models import Commune
from app.services.carte import (actualiser_population, charger_caisses, cle_commune, date_de_source, resume_carte)
from app.services.mises_a_jour import mettre_a_jour
from tests.conftest import entetes
from tests.test_brh import classeur_brh
from tests.test_carte import ajouter_feuille_succursales


def classeur_reference() -> bytes:
    """Rapport « au 30 juin 2022 » : seulement la feuille des dépôts à vue."""
    wb = openpyxl.Workbook()
    ws = wb.create_sheet(" dépôts à vue")
    ws.cell(3, 1, "Au 30 JUIN 2022")
    for j, b in enumerate(["BNC", "UNIBK", "TOTAL"], start=2):
        ws.cell(6, j, b)
    for i, (nom, a) in enumerate([("Martissant", 5), ("Delmas 32", 10), ("Jacmel", 4), ("TOTAL", 19)], start=7):
        ws.cell(i, 1, nom), ws.cell(i, 2, a * 1000), ws.cell(i, 3, 0), ws.cell(i, 4, a * 1000)
    flux = io.BytesIO()
    wb.save(flux)
    return flux.getvalue()


def classeur_actuel() -> bytes:
    wb = openpyxl.load_workbook(io.BytesIO(classeur_brh()))
    ajouter_feuille_succursales(wb)
    flux = io.BytesIO()
    wb.save(flux)
    return flux.getvalue()


def site_avec_reference() -> httpx.Client:
    fichiers = {"Trim-3-2026_-provisoire.xlsx": classeur_actuel(), "Trim-3-2022.xlsx": classeur_reference()}

    def repondre(requete: httpx.Request) -> httpx.Response:
        url = str(requete.url)
        if "/wp-json/wp/v2/pages" in url:
            html = "".join(f'<a href="https://www.brh.ht/wp-content/uploads/{n}">x</a>'
                           for n in [*fichiers, "trim_1_2022.xlsx"])
            return httpx.Response(200, json=[{"content": {"rendered": html}}])
        nom = url.rsplit("/", 1)[-1]
        return httpx.Response(200, content=fichiers[nom]) if nom in fichiers else httpx.Response(404)
    return httpx.Client(transport=httpx.MockTransport(repondre))


def test_la_premiere_mise_a_jour_brh_charge_le_reseau_de_reference_et_l_evolution(session):
    c = mettre_a_jour(session, "BRH", declencheur="manuel", auteur="test", client=site_avec_reference())
    assert "présences bancaires de référence" in (c.message or "")
    e = resume_carte(session)["evolution"]
    assert e["date_reference"] == "30 juin 2022" and e["date_actuelle"] == "30 juin 2026"
    # Avant : BNC à Martissant, Delmas 32 et Jacmel. Après : 6 présences (voir test_carte).
    assert (e["total_avant"], e["total_apres"]) == (3, 6)
    assert [(d["institution"], d["lieu"]) for d in e["disparues"]] == [("BNC", "Martissant")]
    assert len(e["apparues"]) == 4
    port_au_prince = next(x for x in e["communes"] if x["nom"] == "Port-au-Prince")
    assert (port_au_prince["avant"], port_au_prince["apres"]) == (1, 0)
    # Le réseau de référence ne se mélange pas aux points affichés
    assert resume_carte(session)["totaux"]["banque"] == 6


def test_sans_reseau_de_reference_pas_d_evolution(session):
    charger_caisses(session)
    assert resume_carte(session)["evolution"] is None


def test_dates_des_sources():
    assert date_de_source("BRH — rapport statistique Trim-3-2026_-provisoire.xlsx (Au 30 Juin 2026), dépôts à vue") == "30 juin 2026"
    assert date_de_source("BRH — DIGCP, liste des caisses agréées (février 2026)") == "février 2026"
    assert date_de_source("sans date") is None


# ---------------------------------------------------------------- Population (IHSI)

PAGE_POPULATION = """
                          TABLEAU 240
     POPULATION TOTALE PAR SEXE ET POPULATION DE 18 ANS & +
ESTIMÉES EN 2024, AU NIVEAU DES DIFFÉRENTES UNITÉS GÉOGRAPHIQUES
                                          DEUX                           18 ANS ET
 I- ARRONDISSEMENT DE                                      2766089          1325848        1440241        1863528
  PORT-AU-PRINCE
1- Commune de Port-au-Prince              989447     468815     520632    681481
Zones Urbaines                            988438     468450     519988    680822
  Zones Rurales                  Rural     1009        365        644       659
  1-  Commune de la Croix des                                    250205           123113          127092         163434
  Bouquets
  Zones Urbaines                                                 231077           114906          116171         150964
 II- ARRONDISSEMNT DE                                        141894              70749         71145      85000
            L'ACUL DU NORD
2- Commune de Petite Rivière de
                                          187423       94201     93222     116291
l'Artibonite
Zones Urbaines                            100000       50000     50000     60000
  Zones Rurales                  Rurale     87423      44201     43222     56291
4- Comune de Caracol                          8436      4441      3995      5066
  Zones Rurales                  Rural      -          -          -          -
                          TABLEAU 241
     POPULATION TOTALE, MÉNAGES, SUPERFICIE ET DENSITÉ ESTIMÉS EN 2024
          (Arrondissements, Communes, Villes, Quartiers, Sections Communales)
1- Commune de Port-au-Prince              989447     213294     36.04     27454
1- Commune de                                         250205               54465     634.62    394
   Croix des Bouquets
"""


def test_lecture_des_communes_dans_le_pdf_de_l_ihsi():
    communes = {c["nom"]: c for c in lire_communes_ihsi([PAGE_POPULATION])}
    assert list(communes) == ["Port-au-Prince", "Croix des Bouquets", "Petite Rivière de l'Artibonite", "Caracol"]
    assert communes["Port-au-Prince"] == {"nom": "Port-au-Prince", "total": 989447, "hommes": 468815, "femmes": 520632,
                                          "adultes": 681481, "arrondissement": "Port-au-Prince", "rural": 1009,
                                          "menages": 213294, "superficie_km2": 36.04}
    # Pas de ligne « Zones Rurales » : rural = total − urbain ; nom coupé sur deux lignes dans le tableau des ménages
    assert communes["Croix des Bouquets"]["rural"] == 250205 - 231077
    assert communes["Croix des Bouquets"]["menages"] == 54465
    # « ARRONDISSEMNT » (coquille du document) et « Rurale »
    assert communes["Petite Rivière de l'Artibonite"]["arrondissement"] == "L'Acul du Nord"
    assert communes["Petite Rivière de l'Artibonite"]["rural"] == 87423
    assert communes["Caracol"]["rural"] == 0
    assert annee_estimations(["ESTIMATIONS DÉSAGRÉGÉES DE LA POPULATION HAITIENNE EN 2024"]) == 2024
    assert lien_pdf_population('<a href="https://ihsi.gouv.ht/public/storage/x/abc.pdf">PDF</a>') == \
        "https://ihsi.gouv.ht/public/storage/x/abc.pdf"


def test_rapprochement_des_noms_ihsi_et_des_communes():
    assert cle_commune("Cayes") == cle_commune("Les Cayes")
    assert cle_commune("Estère") == cle_commune("L'Estère")
    assert cle_commune("Anse-à-Pitre") == cle_commune("Anse-à-Pitres")
    assert cle_commune("Croix des Bouquets") == cle_commune("Croix-des-Bouquets")


def test_population_des_communes_et_points_pour_100000_adultes(session):
    with pytest.raises(ValueError):
        actualiser_population(session, [{"nom": "Delmas", "total": 1, "adultes": 1}], 2024, "IHSI")
    communes = list(session.scalars(select(Commune)))
    lues = [{"nom": c.nom, "total": 2000, "adultes": 1000, "femmes": 1100, "hommes": 900, "rural": 500, "menages": 400,
             "superficie_km2": 20.0} for c in communes]
    r = actualiser_population(session, lues, 2024, "IHSI — Estimations 2024 (test.pdf)")
    assert r["nb"] == 140 and not r["non_rattachees"]
    charger_caisses(session)
    carte = resume_carte(session)
    assert carte["totaux"]["adultes"] == 140_000
    assert carte["totaux"]["pour_100000"] == round(111 / 140_000 * 100_000, 1)
    assert carte["dates"]["population"] == "2024"
    sud_est = next(d for d in carte["departements"] if d["code"] == "HT-SE")
    assert sud_est["pour_100000"] == round(14 / sud_est["adultes"] * 100_000, 1)
    assert carte["communes_sans_point"] and all(c["adultes"] == 1000 for c in carte["communes_sans_point"])
    # Toutes les communes, avec l'arrondissement (référentiel) et la demande (IHSI)
    assert len(carte["unites"]) == 140 and len({u["arrondissement"] for u in carte["unites"]}) == 42
    jacmel = next(u for u in carte["unites"] if u["nom"] == "Jacmel")
    assert (jacmel["femmes"], jacmel["rural"], jacmel["menages"], jacmel["superficie_km2"]) == (1100, 500, 400, 20.0)
    assert jacmel["caisse"] > 0 and jacmel["banque_ref"] == 0


def test_api_carte_donne_les_dates(client, session, comptes):
    charger_caisses(session)
    d = client.get("/api/carte", headers=entetes(client, comptes["cadre"])).json()
    assert d["dates"] == {"caisse": "février 2026"} and d["evolution"] is None
