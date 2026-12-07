"""Carte des points de service : communes, caisses populaires (DIGCP) et présences bancaires (rapport BRH)."""
from sqlalchemy import func, select

from app.models import Commune, PointService
from app.services.carte import actualiser_banques, charger_caisses
from app.services.mises_a_jour import mettre_a_jour
from tests.conftest import entetes
from tests.test_brh import classeur_brh, faux_site


def ajouter_feuille_succursales(classeur):
    ws = classeur.create_sheet(" dépôts à vue")
    ws.cell(1, 1, "RÉPARTITION GÉOGRAPHIQUE DES COMPTES DE DÉPÔTS À VUE")
    ws.cell(3, 1, "Au 30 Juin 2026")
    for j, b in enumerate(["BNC", "UNIBK", "TOTAL"], start=2):
        ws.cell(6, j, b)
    lignes = [("PORT-AU-PRINCE ET SES ENVIRONS", 0, 0), ("Delmas 32", 10, 20), ("Pétion-Ville", 5, 7), ("P-V 1", 5, 0),
              ("P-V 2", 0, 7), ("Succursale inconnue", 3, 0), ("TOTAL", 23, 27), ("VILLES DE PROVINCES", 0, 0),
              ("Jacmel", 4, 0), ("TOTAL", 4, 0)]
    for i, (nom, a, b) in enumerate(lignes, start=7):
        ws.cell(i, 1, nom), ws.cell(i, 2, a * 1000), ws.cell(i, 3, b * 1000), ws.cell(i, 4, (a + b) * 1000)  # milliers de gourdes


def test_les_140_communes_et_les_111_comptoirs_de_caisses(session):
    assert session.scalar(select(func.count()).select_from(Commune)) == 140
    assert charger_caisses(session) == 111
    places = session.scalar(select(func.count()).select_from(PointService).where(PointService.commune_id.is_not(None)))
    assert places == 109  # 2 caisses dont l'adresse ne donne pas la commune


def test_presences_bancaires_sans_double_compte(session):
    import io

    import openpyxl
    wb = openpyxl.Workbook()
    ajouter_feuille_succursales(wb)
    r = actualiser_banques(session, wb, "https://www.brh.ht/x/Trim-3-2026.xlsx")
    # Delmas 32 : 2 banques ; P-V 1 : BNC ; P-V 2 : UNIBK ; inconnue : BNC ; Jacmel : BNC → 6 (la ligne Pétion-Ville totalise P-V 1 et 2)
    assert r["nb"] == 6 and r["non_rattachees"] == ["Succursale inconnue"]
    communes = {p.commune.nom if p.commune else None for p in session.scalars(select(PointService))}
    assert {"Delmas", "Pétion-Ville", "Jacmel", None} == communes


def test_une_mise_a_jour_brh_actualise_aussi_la_carte(session):
    import io

    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(classeur_brh()))
    ajouter_feuille_succursales(wb)
    flux = io.BytesIO()
    wb.save(flux)
    c = mettre_a_jour(session, "BRH", declencheur="manuel", auteur="test", client=faux_site(flux.getvalue()))
    assert "présences bancaires" in (c.message or "")
    assert session.scalar(select(func.count()).select_from(PointService).where(PointService.type == "banque")) == 6


def test_api_carte(client, session, comptes):
    charger_caisses(session)
    r = client.get("/api/carte", headers=entetes(client, comptes["cadre"]))
    assert r.status_code == 200
    d = r.json()
    assert d["totaux"]["caisse"] == 111 and d["totaux"]["communes"] == 140
    sud_est = next(x for x in d["departements"] if x["code"] == "HT-SE")
    assert sud_est["caisse"] == 14
    assert len(d["non_places"]) == 2 and any(a["institution"] == "SOCEM" for a in d["a_verifier"])
    assert client.get("/api/carte", headers=entetes(client, comptes["focal"])).status_code == 403
