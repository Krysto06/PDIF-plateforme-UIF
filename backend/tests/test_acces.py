"""Connexion par email BRH et demandes d'accès des autres directions (décisions du 07/12/2026)."""
import pytest

from app.services.comptes import creer_compte
from tests.conftest import MOT_DE_PASSE, entetes


def test_les_directions_de_la_brh_sont_chargees_et_publiques(client, session):
    r = client.get("/api/public/directions")
    assert r.status_code == 200
    noms = [d["nom"] for d in r.json()]
    assert "Direction de la Supervision des Banques et des Institutions Financières" in noms
    assert "Bureau d'Information sur le Crédit" in noms
    assert len(noms) == 24


def test_un_compte_exige_une_adresse_brh(session):
    with pytest.raises(ValueError, match="brh.ht"):
        creer_compte(session, "quelquun@gmail.com", "X", "cadre_uif", MOT_DE_PASSE)
    with pytest.raises(ValueError, match="invalide"):
        creer_compte(session, "pas-une-adresse", "X", "cadre_uif", MOT_DE_PASSE)
    assert creer_compte(session, "  Prenom.Nom@BRH.ht ", "X", "cadre_uif", MOT_DE_PASSE).identifiant == "prenom.nom@brh.ht"


def test_demande_refusee_hors_domaine_ou_sans_direction(client, session):
    r = client.post("/api/acces/demandes", json={"nom": "Marie Joseph", "email": "marie@gmail.com", "direction_code": "DMAE"})
    assert r.status_code == 422 and "brh.ht" in r.json()["detail"]
    r = client.post("/api/acces/demandes", json={"nom": "Marie Joseph", "email": "marie.joseph@brh.ht"})
    assert r.status_code == 422


def test_parcours_complet_demande_puis_acceptation(client, comptes):
    r = client.post("/api/acces/demandes",
                    json={"nom": "Marie Joseph", "email": "Marie.Joseph@brh.ht", "direction_code": "DSBIF"})
    assert r.status_code == 201, r.text
    # Une deuxième demande pour la même adresse est refusée tant que la première est en attente
    assert client.post("/api/acces/demandes", json={"nom": "Marie Joseph", "email": "marie.joseph@brh.ht",
                                                    "direction_code": "DSBIF"}).status_code == 409
    # Seule l'administratrice voit et traite les demandes
    assert client.get("/api/acces/demandes", headers=entetes(client, comptes["cadre"])).status_code == 403
    admin = entetes(client, comptes["admin"])
    demandes = client.get("/api/acces/demandes?statut=en attente", headers=admin).json()
    assert [d["email"] for d in demandes] == ["marie.joseph@brh.ht"]
    r = client.post(f"/api/acces/demandes/{demandes[0]['id']}/accepter", json={}, headers=admin)
    assert r.status_code == 200, r.text
    provisoire = r.json()["mot_de_passe_provisoire"]
    # La personne peut se connecter et arrive dans l'espace direction de la Supervision
    r = client.post("/api/auth/connexion", json={"identifiant": "marie.joseph@brh.ht", "mot_de_passe": provisoire})
    assert r.status_code == 200
    profil = r.json()["utilisateur"]
    assert profil["espace"] == "direction" and profil["direction"]["nom"].startswith("Direction de la Supervision")
    # Une demande traitée ne peut pas l'être une deuxième fois
    assert client.post(f"/api/acces/demandes/{demandes[0]['id']}/refuser", json={"commentaire": "doublon"},
                       headers=admin).status_code == 409


def test_direction_autre_exige_un_rattachement(client, comptes):
    r = client.post("/api/acces/demandes", json={"nom": "Jean Pierre", "email": "jean.pierre@brh.ht",
                                                 "direction_autre": "Cellule nouvelle"})
    assert r.status_code == 201
    admin = entetes(client, comptes["admin"])
    ident = r.json()["id"]
    assert client.post(f"/api/acces/demandes/{ident}/accepter", json={}, headers=admin).status_code == 422
    r = client.post(f"/api/acces/demandes/{ident}/accepter",
                    json={"nouvelle_direction": {"code": "CNOUV", "nom": "Cellule nouvelle"}}, headers=admin)
    assert r.status_code == 200 and r.json()["direction"]["code"] == "CNOUV"


def test_refus_avec_commentaire(client, comptes):
    ident = client.post("/api/acces/demandes", json={"nom": "Paul Marc", "email": "paul.marc@brh.ht",
                                                     "direction_code": "DRH"}).json()["id"]
    admin = entetes(client, comptes["admin"])
    r = client.post(f"/api/acces/demandes/{ident}/refuser", json={"commentaire": "Pas de données à déposer."},
                    headers=admin)
    assert r.status_code == 200 and r.json()["statut"] == "refusée"
    assert client.post("/api/auth/connexion", json={"identifiant": "paul.marc@brh.ht", "mot_de_passe": "x"}).status_code == 401
