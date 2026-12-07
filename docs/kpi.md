# Fiches des KPI

Référentiel rangé en **10 thèmes** le 07/12/2026 (provisoire, à valider avec le cadre de l'UIF chargé des KPI). Il est chargé en base depuis
`backend/app/data/indicateurs.csv` puis se modifie **sans code** : écran Catalogue (libellé, seuil, source prioritaire,
actif) ou API `PATCH /api/kpi/{code}`, `POST /api/kpi`, `DELETE /api/kpi/{code}` (retrait : les valeurs restent en base).

Ce fichier est généré à partir du CSV initial : la base peut avoir été modifiée depuis (voir l'écran Catalogue).

# Accès aux services financiers

## ACC-01 — Agences bancaires pour 100 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Accès aux services financiers |
| Unité | pour 100 000 adultes |
| Définition | Agences des banques commerciales (hors siège) / population adulte × 100 000 |
| Source attendue | FMI FAS / Banque mondiale |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## ACC-02 — Distributeurs automatiques pour 100 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Accès aux services financiers |
| Unité | pour 100 000 adultes |
| Définition | Distributeurs automatiques (GAB) / population adulte × 100 000 |
| Source attendue | FMI FAS / Banque mondiale |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## ACC-03 — Agents mobile money pour 100 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Accès aux services financiers |
| Unité | pour 100 000 adultes |
| Définition | Points d'agents mobile money actifs / population adulte × 100 000 |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## ACC-04 — Part des communes ayant au moins un point d'accès

| Champ | Valeur |
| --- | --- |
| Thème | Accès aux services financiers |
| Unité | % |
| Définition | Communes avec au moins un point d'accès / nombre total de communes × 100 |
| Source attendue | Données BRH (phase 2) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 2 |
| Seuil de variation inhabituelle | ±20 % d'une période sur l'autre |

# Usage des comptes et du crédit

## USA-01 — Déposants des banques commerciales pour 1 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Usage des comptes et du crédit |
| Unité | pour 1 000 adultes |
| Définition | Déposants des banques commerciales / population adulte × 1 000 |
| Source attendue | FMI FAS / Banque mondiale |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## USA-02 — Emprunteurs des banques commerciales pour 1 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Usage des comptes et du crédit |
| Unité | pour 1 000 adultes |
| Définition | Emprunteurs des banques commerciales / population adulte × 1 000 |
| Source attendue | FMI FAS / Banque mondiale |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## USA-04 — Part des adultes ayant un compte

| Champ | Valeur |
| --- | --- |
| Thème | Usage des comptes et du crédit |
| Unité | % |
| Définition | Adultes (15 ans et plus) ayant un compte dans une institution financière ou de mobile money / adultes × 100 |
| Source attendue | Global Findex |
| Source affichée en priorité | WB |
| Fréquence | triennale |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## USA-05 — Comptes de dépôts dans les banques commerciales

| Champ | Valeur |
| --- | --- |
| Thème | Usage des comptes et du crédit |
| Unité | nombre |
| Définition | Nombre total de comptes de dépôts (à vue, d'épargne et à terme) dans les banques commerciales, en fin de trimestre |
| Source attendue | BRH — rapports statistiques trimestriels |
| Source affichée en priorité | BRH |
| Fréquence | trimestrielle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## USA-06 — Prêts des banques commerciales (nombre)

| Champ | Valeur |
| --- | --- |
| Thème | Usage des comptes et du crédit |
| Unité | nombre |
| Définition | Nombre de prêts en cours dans les banques commerciales, en fin de trimestre |
| Source attendue | BRH — rapports statistiques trimestriels |
| Source affichée en priorité | BRH |
| Fréquence | trimestrielle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

# Paiements numériques

## USA-03 — Comptes mobile money actifs pour 1 000 adultes

| Champ | Valeur |
| --- | --- |
| Thème | Paiements numériques |
| Unité | pour 1 000 adultes |
| Définition | Comptes mobile money actifs / population adulte × 1 000 |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

# Profondeur financière

## PRO-01 — Dépôts des banques commerciales (% du PIB)

| Champ | Valeur |
| --- | --- |
| Thème | Profondeur financière |
| Unité | % du PIB |
| Définition | Encours des dépôts des banques commerciales / PIB × 100 |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## PRO-02 — Crédits des banques commerciales (% du PIB)

| Champ | Valeur |
| --- | --- |
| Thème | Profondeur financière |
| Unité | % du PIB |
| Définition | Encours des crédits des banques commerciales / PIB × 100 |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

# Inclusion financière des femmes

## GEN-01 — Écart femmes-hommes dans la détention de compte

| Champ | Valeur |
| --- | --- |
| Thème | Inclusion financière des femmes |
| Unité | points de % |
| Définition | Part des hommes ayant un compte − part des femmes ayant un compte |
| Calcul | `USA-04[H] - USA-04[F]` |
| Source attendue | FMI FAS / Findex |
| Source affichée en priorité | WB |
| Fréquence | triennale |
| Phase | 1 |
| Seuil de variation inhabituelle | ±100 % d'une période sur l'autre |

## GEN-02 — Part des femmes parmi les emprunteurs

| Champ | Valeur |
| --- | --- |
| Thème | Inclusion financière des femmes |
| Unité | % |
| Définition | Emprunteuses (ménages) des banques commerciales / (emprunteuses + emprunteurs) × 100, parmi les emprunteurs dont le sexe est connu |
| Calcul | `100 * AUX-EMP[F] / (AUX-EMP[F] + AUX-EMP[H])` |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

# MPME

## MPM-01 — Part des MPME ayant un compte

| Champ | Valeur |
| --- | --- |
| Thème | MPME |
| Unité | % |
| Définition | MPME ayant un compte / total des MPME × 100 |
| Source attendue | FinScope MPME 2023 (saisie manuelle) |
| Source affichée en priorité | — |
| Fréquence | ponctuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## MPM-02 — Crédits garantis aux MPME

| Champ | Valeur |
| --- | --- |
| Thème | MPME |
| Unité | HTG |
| Définition | Encours des crédits garantis aux MPME |
| Source attendue | FinScope MPME 2023 (saisie manuelle) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## MPM-03 — Crédits garantis par les fonds de garantie (nombre)

| Champ | Valeur |
| --- | --- |
| Thème | MPME |
| Unité | nombre |
| Définition | Nombre de crédits aux MPME couverts par une garantie des fonds de garantie |
| Source attendue | Fonds de garantie (saisie manuelle UIF) |
| Source affichée en priorité | UIF |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## MPM-04 — Montant des crédits garantis par les fonds de garantie

| Champ | Valeur |
| --- | --- |
| Thème | MPME |
| Unité | millions de gourdes |
| Définition | Montant total des crédits aux MPME couverts par une garantie des fonds de garantie |
| Source attendue | Fonds de garantie (saisie manuelle UIF) |
| Source affichée en priorité | UIF |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

# Éducation financière (PNEF)

## EF-01 — Supports PNEF distribués

| Champ | Valeur |
| --- | --- |
| Thème | Éducation financière (PNEF) |
| Unité | nombre |
| Définition | Nombre de supports d'éducation financière distribués |
| Source attendue | UIF (formulaire) |
| Source affichée en priorité | UIF |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±100 % d'une période sur l'autre |

## EF-02 — Personnes touchées par l'éducation financière

| Champ | Valeur |
| --- | --- |
| Thème | Éducation financière (PNEF) |
| Unité | nombre |
| Définition | Nombre de personnes touchées par les actions d'éducation financière |
| Source attendue | UIF (formulaire) |
| Source affichée en priorité | UIF |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±100 % d'une période sur l'autre |

## EF-04 — Sessions d'éducation financière réalisées

| Champ | Valeur |
| --- | --- |
| Thème | Éducation financière (PNEF) |
| Unité | nombre |
| Définition | Nombre de sessions d'éducation financière réalisées par l'UIF (saisies dans « Activités de l'UIF ») |
| Source attendue | UIF (formulaire) |
| Source affichée en priorité | UIF |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±100 % d'une période sur l'autre |

## EF-03 — Score de culture financière

| Champ | Valeur |
| --- | --- |
| Thème | Éducation financière (PNEF) |
| Unité | score |
| Définition | Score moyen de culture financière de l'enquête |
| Source attendue | Enquête (saisie manuelle) |
| Source affichée en priorité | — |
| Fréquence | ponctuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

**Alimentation de EF-01, EF-02 et EF-04** : à chaque activité validée, les totaux de l'année (toutes les activités
validées, rattachées à l'année de leur date de début) sont recalculés pour tout le pays et par département, et chargés
avec la source UIF. EF-02 est ventilé par sexe (F, H, Total).

# Protection des consommateurs

## CON-01 — Plaintes reçues et traitées dans les délais

| Champ | Valeur |
| --- | --- |
| Thème | Protection des consommateurs |
| Unité | % |
| Définition | Plaintes traitées dans les délais / plaintes reçues × 100 |
| Source attendue | Données BRH (phase 3) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 3 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

# Finance verte

## VER-01 — Part du crédit vert dans le portefeuille de crédit des banques commerciales

| Champ | Valeur |
| --- | --- |
| Thème | Finance verte |
| Unité | % |
| Définition | Encours des crédits verts des banques commerciales / encours total de crédit des banques commerciales × 100 |
| Source attendue | Pilote finance verte (phase 3) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 3 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## VER-02 — Part des MPME engagées dans la transition verte

| Champ | Valeur |
| --- | --- |
| Thème | Finance verte |
| Unité | % |
| Définition | MPME ayant adopté au moins une pratique ou un investissement vert / ensemble des MPME × 100 (définition à valider) |
| Source attendue | Enquête MPME (saisie manuelle, source à confirmer) |
| Source affichée en priorité | — |
| Fréquence | ponctuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

# Caisses populaires et microfinance

## CP-01 — Sociétaires des caisses populaires

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | nombre |
| Définition | Nombre de sociétaires des caisses populaires agréées par la BRH (F, H, Total ; le total inclut les personnes morales) |
| Source attendue | BRH — DIGCP (saisie manuelle UIF) |
| Source affichée en priorité | BRH |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## CP-02 — Part des femmes parmi les sociétaires des caisses populaires

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | % |
| Définition | Femmes sociétaires / total des sociétaires × 100 |
| Source attendue | BRH — DIGCP (saisie manuelle UIF) |
| Source affichée en priorité | BRH |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## CP-03 — Dépôts des caisses populaires

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | millions de gourdes |
| Définition | Encours des dépôts (épargne) des sociétaires des caisses populaires agréées |
| Source attendue | BRH — DIGCP (saisie manuelle UIF) |
| Source affichée en priorité | BRH |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## CP-04 — Crédit net des caisses populaires

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | millions de gourdes |
| Définition | Encours du crédit net des caisses populaires agréées |
| Source attendue | BRH — DIGCP (saisie manuelle UIF) |
| Source affichée en priorité | BRH |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## CP-05 — Points de service des caisses populaires

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | nombre |
| Définition | Nombre de points de service (sièges et comptoirs) des caisses populaires agréées |
| Source attendue | BRH — DIGCP (saisie manuelle UIF) |
| Source affichée en priorité | BRH |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## IMF-01 — Clients des institutions de microfinance

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | nombre |
| Définition | Nombre de clients actifs des institutions de microfinance supervisées par la BRH |
| Source attendue | BRH — DSBIF (dépôt, phase 2) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 2 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

## IMF-02 — Encours de crédit des institutions de microfinance

| Champ | Valeur |
| --- | --- |
| Thème | Caisses populaires et microfinance |
| Unité | millions de gourdes |
| Définition | Encours de crédit des institutions de microfinance supervisées par la BRH |
| Source attendue | BRH — DSBIF (dépôt, phase 2) |
| Source affichée en priorité | — |
| Fréquence | annuelle |
| Phase | 2 |
| Seuil de variation inhabituelle | ±30 % d'une période sur l'autre |

# Séries auxiliaires (pas des KPI)

## AUX-EMP — Emprunteurs ménages des banques commerciales (nombre)

| Champ | Valeur |
| --- | --- |
| Thème | Séries auxiliaires (pas des KPI) |
| Unité | nombre |
| Définition | Série auxiliaire servant au calcul de GEN-02. Non additive : le total inclut les emprunteurs de sexe non déclaré |
| Source attendue | FMI FAS |
| Source affichée en priorité | FMI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±50 % d'une période sur l'autre |

## POP-TOT — Population totale

| Champ | Valeur |
| --- | --- |
| Thème | Séries auxiliaires (pas des KPI) |
| Unité | nombre |
| Définition | Population résidente (dénominateur) |
| Source attendue | IHSI |
| Source affichée en priorité | IHSI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±20 % d'une période sur l'autre |

## POP-ADU — Population adulte (15 ans et plus)

| Champ | Valeur |
| --- | --- |
| Thème | Séries auxiliaires (pas des KPI) |
| Unité | nombre |
| Définition | Population de 15 ans et plus (dénominateur des taux par adulte) |
| Source attendue | IHSI |
| Source affichée en priorité | IHSI |
| Fréquence | annuelle |
| Phase | 1 |
| Seuil de variation inhabituelle | ±20 % d'une période sur l'autre |
