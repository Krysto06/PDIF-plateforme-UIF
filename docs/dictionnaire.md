# Dictionnaire des données

Toutes les tables sont créées par les migrations Alembic (`backend/migrations/`). Le même schéma fonctionne sous
SQLite (développement) et PostgreSQL (serveur BRH). Données **agrégées uniquement** : aucune table ne contient de
donnée de client.

## Référentiels

**pays** — pays suivis. `code_iso3` (unique, ex. HTI), `nom`, `region`.

**departement** — 10 départements d'Haïti. `code` (ISO 3166-2:HT, ex. HT-OU), `nom`.

**periode** — `annee`, `trimestre` (1–4, vide si annuelle), `type` (annuelle | trimestrielle). Unique sur (année, trimestre). Créée automatiquement au chargement.

**direction** — directions, unités et entités de la BRH (24 lignes chargées depuis `app/data/directions.csv`, noms repris
de brh.ht le 07/12/2026). `code` (unique, code interne à la PDIF), `nom`, `actif`. L'UIF n'y figure pas : ses agents ont l'espace UIF.

**type_institution** — `code` (BANQUE, COOP, IMF, MOBILE, GARANTIE), `libelle`.

**institution** — `nom` (unique), `type_institution_id`, `actif`.

**source** — `code` (WB, FMI, IHSI, UIF, DIR), `nom`, `mode` (api | fichier | formulaire | depot), `url`,
`calendrier_cron` (mise à jour automatique, ex. `0 3 1 * *` = le 1er du mois à 3 h), `delai_alerte_jours`
(au-delà sans mise à jour réussie : « en retard »), `actif`.

**indicateur** — référentiel des KPI (modifiable sans code).
| Colonne | Contenu |
| --- | --- |
| `code` | Code unique (ACC-01…) |
| `libelle`, `dimension`, `unite`, `formule` | Description lisible |
| `calcul` | Formule automatique pour un KPI calculé, ex. `USA-04[H] - USA-04[F]` (nombres, `+ - * /`, parenthèses, références `CODE[F|H|Total]`) |
| `source_attendue`, `source_preferee` | Source prévue ; source affichée en premier quand plusieurs existent |
| `frequence`, `phase` | Fréquence ; phase du projet (1, 2, 3) |
| `est_kpi` | 0 = série auxiliaire (population, emprunteurs) |
| `additif` | 1 si femmes + hommes doivent égaler le total (règle 4) |
| `seuil_variation_pct` | Seuil de la règle 5 (variation d'une année sur l'autre) |
| `actif`, `ordre` | Retrait sans suppression ; ordre d'affichage |

**serie_source** — correspondance indicateur ↔ code de série chez une source. `indicateur_id`, `source_id`,
`code_serie`, `sexe` (F | H | Total), `verifie_le` (date de vérification par l'API, règle 3), `actif`.

## Faits et suivi

**observation** — une valeur publiée.
| Colonne | Contenu |
| --- | --- |
| `cle` | Clé lisible `indicateur|pays|département|sexe|période|institution|source` (`-` si vide) |
| `version`, `est_courante` | Historique : une nouvelle valeur crée la version suivante, l'ancienne passe `est_courante = false` sans être effacée |
| `indicateur_id`, `pays_id`, `departement_id` (facultatif), `sexe`, `periode_id`, `institution_id` (facultatif) | Dimensions |
| `valeur` | Nombre |
| `source_id`, `chargement_id`, `cree_le` | Traçabilité : d'où vient la valeur et par quel chargement |

Unicité : (`cle`, `version`). Relancer un chargement identique ne crée rien (valeurs « inchangées »).

**chargement** — un envoi (API, fichier, dépôt). `source_id`, `cree_le`, `termine_le`, `declencheur`
(automatique | manuel), `auteur`, `fichier_nom`, `nb_lignes`, `nb_nouvelles`, `nb_modifiees`, `nb_inchangees`,
`statut` (reçu | en contrôle | accepté | rejeté | chargé | erreur), `message`, `donnees_json` (valeurs normalisées en
attente de validation, vidé après chargement), `decision_par`, `decision_le`, `decision_commentaire`.

**controle** — résultat d'une règle pour un chargement. `chargement_id`, `regle`, `resultat` (réussi | alerte | échec), `detail`.

**depot** — envoi d'une direction. `direction_id`, `type_institution_id`, `institution_id`, `type_donnees`,
`version_modele`, `periode` (AAAA ou AAAA-Tn), `fichier_nom`, `commentaire`, `certifie_agrege`, `statut`, `auteur`,
`cree_le`, `chargement_id`.

**role** — admin_uif (administratrice UIF), cadre_uif (lecture), point_focal (dépôt).

**utilisateur** — `identifiant` (unique, minuscules : **l'adresse email de la BRH**), `nom`, `mot_de_passe_hash` (PBKDF2-SHA256, 390 000 itérations ;
jamais le mot de passe en clair), `role_id`, `direction_id` (point focal), `actif`, `cree_le`.

**demande_acces** — demande d'un agent d'une autre direction. `nom`, `email` (@brh.ht), `direction_id` ou
`direction_autre` (texte libre si « Autre »), `statut` (en attente / acceptée / refusée), `cree_le`, `traitee_par`,
`traitee_le`, `commentaire` (motif du refus).

**activite** — activité de l'UIF. `type_activite` (session_ef, atelier, campagne_medias, distribution_supports,
autre) et `type_autre`, `titre`, `date_debut`, `date_fin`, `departement_id`, `commune`, `public_vise` (eleves, femmes,
mpme, agriculteurs, migrants, deplaces, grand_public, autre) et `public_autre`, `partenaires`, `nb_sessions`,
`participants_f`, `participants_h`, `supports_distribues`, `commentaire`, `rapport_nom` et `rapport_fichier` (PDF
stocké dans `DOSSIER_FICHIERS/activites/`, hors du dépôt), `rapport_sans_nom_certifie`, `statut` (brouillon /
à valider / validée / renvoyée), `auteur`, `validee_par`, `validee_le`, `motif_renvoi`, `chargement_id`.

**commune** — `code` (ex. HT-OU-delmas), `nom`, `nom_source` (geoBoundaries), `departement_code`, `lon`, `lat`
(point de repère de la commune pour la carte), `arrondissement` (42 arrondissements, IHSI). 140 lignes depuis
`app/data/communes.csv`. Population (IHSI, commande `charger-population`) : `population` (totale), `adultes`
(18 ans et plus), `femmes`, `hommes`, `rural` (population des zones rurales), `menages`, `superficie_km2`,
`population_annee`, `population_source` ; vides tant que le PDF n'est pas chargé.

**point_service** — point de la carte. `type` (caisse / banque / banque_ref : réseau bancaire du rapport de référence, juin 2022, pour l'évolution), `institution`, `lieu` (comptoir ou succursale),
`commune_id` (vide si non placé), `departement_code`, `a_verifier`, `source`, `cree_le`. Chaque type est remplacé en
bloc à chaque mise à jour de sa source, avec une ligne dans le journal (`carte:mise à jour`).

**journal** — `horodatage`, `utilisateur`, `action` (connexion, chargement, validation:accepter, kpi:modification…), `objet`, `detail`.

## Format normalisé (toutes sources)

Avant chargement, chaque source est ramenée aux colonnes : `indicateur`, `pays`, `departement` (vide = national),
`sexe`, `annee`, `trimestre` (0 = annuel), `institution` (vide = ensemble), `valeur`, `source`.
