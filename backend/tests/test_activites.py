"""Activités de l'UIF : saisie par un cadre, validation par l'administratrice, alimentation de EF-01, EF-02, EF-04."""
from datetime import date, timedelta

from tests.conftest import entetes, valeur

PDF = b"%PDF-1.4\n% rapport d'activite (test)\n%%EOF"


def formulaire(**autres) -> dict:
    base = {
        "type_activite": "session_ef", "titre": "Session PNEF au lycée", "date_debut": "2026-11-04",
        "date_fin": "2026-11-04", "departement": "HT-SE", "commune": "Jacmel", "public_vise": "eleves",
        "nb_sessions": "2", "participants_f": "64", "participants_h": "58", "supports_distribues": "150",
    }
    base.update({k: str(v) for k, v in autres.items()})
    return base


def test_parametres_listes_decidees(client, comptes):
    p = client.get("/api/activites/parametres", headers=entetes(client, comptes["cadre"])).json()
    types = [t["libelle"] for t in p["types"]]
    assert "Foire ou caravane" not in types and types[-1] == "Autre, préciser"
    publics = [x["libelle"] for x in p["publics"]]
    assert {"Migrants", "Personnes déplacées", "Autre, préciser"} <= set(publics)
    assert len(p["departements"]) == 10


def test_cadre_saisit_admin_valide_et_les_kpi_sont_alimentes(client, session, comptes):
    cadre, admin = entetes(client, comptes["cadre"]), entetes(client, comptes["admin"])
    r = client.post("/api/activites", data=formulaire(), headers=cadre)
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["statut"] == "à valider" and a["participants_total"] == 122
    # Un cadre ne peut pas valider ; le point focal n'a pas accès aux activités
    assert client.post(f"/api/activites/{a['id']}/valider", headers=cadre).status_code == 403
    assert client.get("/api/activites", headers=entetes(client, comptes["focal"])).status_code == 403

    r = client.post(f"/api/activites/{a['id']}/valider", headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["statut"] == "validée"
    assert valeur(session, "EF-02", "UIF", 2026) == 122
    assert valeur(session, "EF-02", "UIF", 2026, sexe="F") == 64
    assert valeur(session, "EF-01", "UIF", 2026) == 150
    assert valeur(session, "EF-04", "UIF", 2026) == 2

    # Une deuxième activité validée s'ajoute aux totaux de l'année (nouvelle version, l'ancienne est gardée)
    b = client.post("/api/activites", data=formulaire(departement="HT-ND", participants_f=10, participants_h=5,
                                                      supports_distribues=0, nb_sessions=1), headers=cadre).json()
    assert client.post(f"/api/activites/{b['id']}/valider", headers=admin).status_code == 200
    session.expire_all()
    assert valeur(session, "EF-02", "UIF", 2026) == 137
    assert valeur(session, "EF-04", "UIF", 2026) == 3
    resume = client.get("/api/activites/resume?annee=2026", headers=cadre).json()
    assert resume["personnes_touchees"] == 137 and resume["nb_activites"] == 2 and resume["part_femmes_pct"] == 54.0


def test_autre_doit_etre_precise_et_dates_controlees(client, comptes):
    cadre = entetes(client, comptes["cadre"])
    assert client.post("/api/activites", data=formulaire(type_activite="autre"), headers=cadre).status_code == 422
    assert client.post("/api/activites", data=formulaire(public_vise="autre"), headers=cadre).status_code == 422
    assert client.post("/api/activites", data=formulaire(type_activite="autre", type_autre="Réunion avec une ONG",
                                                         public_vise="deplaces"), headers=cadre).status_code == 201
    demain = (date.today() + timedelta(days=1)).isoformat()
    assert client.post("/api/activites", data=formulaire(date_debut=demain, date_fin=demain), headers=cadre).status_code == 422
    assert client.post("/api/activites", data=formulaire(date_fin="2026-11-01"), headers=cadre).status_code == 422


def test_rapport_pdf_avec_certification_sans_nom(client, comptes):
    cadre = entetes(client, comptes["cadre"])
    fichier = {"rapport": ("rapport.pdf", PDF, "application/pdf")}
    r = client.post("/api/activites", data=formulaire(), files=fichier, headers=cadre)
    assert r.status_code == 422 and "aucun nom" in r.json()["detail"]
    r = client.post("/api/activites", data=formulaire(rapport_sans_nom="true"),
                    files={"rapport": ("liste.xlsx", b"PK\x03\x04", "application/octet-stream")}, headers=cadre)
    assert r.status_code == 422 and "PDF" in r.json()["detail"]
    r = client.post("/api/activites", data=formulaire(rapport_sans_nom="true"), files=fichier, headers=cadre)
    assert r.status_code == 201 and r.json()["rapport_nom"] == "rapport.pdf"
    telecharge = client.get(f"/api/activites/{r.json()['id']}/rapport", headers=cadre)
    assert telecharge.status_code == 200 and telecharge.content == PDF


def test_renvoi_puis_correction(client, comptes):
    cadre, admin = entetes(client, comptes["cadre"]), entetes(client, comptes["admin"])
    a = client.post("/api/activites", data=formulaire(), headers=cadre).json()
    r = client.post(f"/api/activites/{a['id']}/renvoyer", json={"motif": "Vérifier le nombre de femmes."}, headers=admin)
    assert r.json()["statut"] == "renvoyée"
    r = client.post(f"/api/activites/{a['id']}", data=formulaire(participants_f=70), headers=cadre)
    assert r.status_code == 200 and r.json()["statut"] == "à valider" and r.json()["participants_total"] == 128
    assert client.post(f"/api/activites/{a['id']}/valider", headers=admin).status_code == 200
    # Une activité validée ne se modifie plus
    assert client.post(f"/api/activites/{a['id']}", data=formulaire(), headers=cadre).status_code == 409


def test_brouillon_non_envoye(client, comptes):
    cadre = entetes(client, comptes["cadre"])
    a = client.post("/api/activites", data=formulaire(envoyer="false"), headers=cadre).json()
    assert a["statut"] == "brouillon"
    assert client.post(f"/api/activites/{a['id']}/valider", headers=entetes(client, comptes["admin"])).status_code == 409
