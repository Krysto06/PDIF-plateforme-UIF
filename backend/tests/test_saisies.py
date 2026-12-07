"""Saisie manuelle de données (fonds de garantie, FinScope, caisses populaires) et référentiel par thème."""
from tests.conftest import entetes, valeur


def test_les_kpi_sont_ranges_en_10_themes(client, comptes):
    kpi = client.get("/api/kpi", headers=entetes(client, comptes["cadre"])).json()
    themes = {k["dimension"] for k in kpi if k["est_kpi"]}
    assert themes == {"Accès aux services financiers", "Usage des comptes et du crédit", "Paiements numériques",
                      "Profondeur financière", "Inclusion financière des femmes", "MPME", "Éducation financière (PNEF)",
                      "Protection des consommateurs", "Finance verte", "Caisses populaires et microfinance"}
    par_code = {k["code"]: k for k in kpi}
    assert par_code["USA-03"]["dimension"] == "Paiements numériques"
    assert par_code["MPM-02"]["source_attendue"].startswith("FinScope MPME")
    assert "banques commerciales" in par_code["VER-01"]["libelle"]
    assert {"VER-02", "MPM-03", "MPM-04", "CP-01", "CP-05", "IMF-01", "USA-05", "USA-06"} <= set(par_code)


def test_seuls_les_kpi_sans_connecteur_se_saisissent(client, comptes):
    p = client.get("/api/saisies/parametres", headers=entetes(client, comptes["cadre"])).json()
    codes = {i["code"] for i in p["indicateurs"]}
    assert {"MPM-03", "MPM-04", "CP-01", "VER-02", "MPM-02"} <= codes
    assert not codes & {"ACC-01", "USA-05", "GEN-01", "EF-02"}  # API, BRH, formule, activités


def test_saisie_puis_validation_charge_la_valeur(client, session, comptes):
    cadre, admin = entetes(client, comptes["cadre"]), entetes(client, comptes["admin"])
    r = client.post("/api/saisies", json={"indicateur": "MPM-03", "annee": 2025, "valeur": 412, "source": "UIF",
                                          "reference": "Rapport du fonds de garantie 2025, p. 4"}, headers=cadre)
    assert r.status_code == 201, r.text
    ident = r.json()["id"]
    assert client.post(f"/api/saisies/{ident}/valider", headers=cadre).status_code == 403
    r = client.post(f"/api/saisies/{ident}/valider", headers=admin)
    assert r.status_code == 200, r.text
    assert valeur(session, "MPM-03", "UIF", 2025) == 412


def test_controles_refusent_un_pourcentage_impossible(client, comptes):
    cadre, admin = entetes(client, comptes["cadre"]), entetes(client, comptes["admin"])
    ident = client.post("/api/saisies", json={"indicateur": "VER-02", "annee": 2025, "valeur": 140, "source": "UIF",
                                              "reference": "Enquête test"}, headers=cadre).json()["id"]
    r = client.post(f"/api/saisies/{ident}/valider", headers=admin)
    assert r.status_code == 422 and "Contrôles qualité" in r.json()["detail"]


def test_reference_obligatoire_et_kpi_api_refuse(client, comptes):
    cadre = entetes(client, comptes["cadre"])
    assert client.post("/api/saisies", json={"indicateur": "CP-01", "annee": 2024, "valeur": 1,
                                             "reference": ""}, headers=cadre).status_code == 422
    assert client.post("/api/saisies", json={"indicateur": "ACC-01", "annee": 2024, "valeur": 1,
                                             "reference": "x y z"}, headers=cadre).status_code == 422
