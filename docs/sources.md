# Sources de données — codes vérifiés

Règle n° 3 : aucun code d'indicateur, identifiant de jeu de données ou URL d'API n'est utilisé sans avoir été
vérifié auprès de l'API et noté ici avec sa date. Les correspondances sont en base (table `serie_source`) et dans
`backend/app/data/series_sources.csv`.

## Banque mondiale — API Indicators v2 (sans clé)

- Adresse : `https://api.worldbank.org/v2/country/{pays;pays;...}/indicator/{code}?format=json&per_page=1000&date=AAAA:AAAA&page=n`
- Vérifié le **16/11/2026** en interrogeant `https://api.worldbank.org/v2/indicator/{code}?format=json`.
- Pays demandés : HTI, DOM, JAM, NIC, BRA, FRA, CAN (réglable : `PAYS_COMPARAISON` dans `.env`).
- Agrégat régional : `LCN` (Amérique latine et Caraïbes), vérifié le 16/11/2026 par `https://api.worldbank.org/v2/country/LCN?format=json` ;
  **activé** le 16/11/2026 à la demande de Krystofia (`AGREGATS_REGIONAUX` dans `.env`). Le FMI ne publie pas
  d'agrégats dans la FAS : LCN n'est demandé qu'à la Banque mondiale. Il apparaît dans la comparaison du tableau de
  bord (barre hachurée) mais n'entre pas dans le classement d'Haïti.

| Code | Libellé renvoyé par l'API | KPI | Vérifié le |
| --- | --- | --- | --- |
| `FB.CBK.BRCH.P5` | Commercial bank branches (per 100,000 adults) | ACC-01 | 2026-11-16 |
| `FB.ATM.TOTL.P5` | Automated teller machines (ATMs) (per 100,000 adults) | ACC-02 | 2026-11-16 |
| `FB.CBK.DPTR.P3` | Depositors with commercial banks (per 1,000 adults) | USA-01 | 2026-11-16 |
| `FB.CBK.BRWR.P3` | Borrowers from commercial banks (per 1,000 adults) | USA-02 | 2026-11-16 |
| `FX.OWN.TOTL.ZS` | Account ownership at a financial institution or with a mobile-money-service provider (% of population ages 15+) | USA-04 (Total) | 2026-11-16 |
| `FX.OWN.TOTL.FE.ZS` | … female (% of population ages 15+) | USA-04 (F) → GEN-01 | 2026-11-16 |
| `FX.OWN.TOTL.MA.ZS` | … male (% of population ages 15+) | USA-04 (H) → GEN-01 | 2026-11-16 |

**Comportement observé** : l'API est lente et irrégulière (requêtes bloquées 30 à 60 s puis réponse en moins
d'une seconde à l'essai suivant). D'où un délai court (25 s) et 5 essais avec attente croissante (`.env`).

## FMI — Financial Access Survey, API SDMX 3.0

- Base : `https://api.imf.org/external/sdmx/3.0`
- Jeu de données trouvé par `structure/dataflow/*/*/+` le **16/11/2026** : `IMF.STA:FAS` version 9.0.0,
  « Financial Access Survey (FAS) », structure `IMF.STA:DSD_FAS` 10.0.0.
- Dimensions (dans l'ordre de la clé) : `COUNTRY`, `INDICATOR`, `SECTOR`, `COUNTERPARTY_SECTOR`, `SEX`,
  `TYPE_OF_TRANSFORMATION`, `FREQUENCY`.
- Listes de codes : `CL_FAS_INDICATOR` 4.1.0 (31 codes), `CL_FAS_TYPE_OF_TRANSFORMATION` 4.0.0 (7 codes) ;
  copie dans `backend/tests/fixtures/imf/codelists_fas.json`.
- Requête de données (un seul appel pour tous les pays) :
  `{base}/data/dataflow/IMF.STA/FAS/+/HTI+DOM+JAM+NIC+BRA+FRA+CAN.*.*.*.*.*.A` avec l'en-tête `Accept: application/json`.
  La virgule entre pays est refusée (code 400) ; le `+` fonctionne.
- Une pause d'une seconde suit chaque appel (limites de requêtes).

Code de série enregistré = `INDICATOR.SECTOR.COUNTERPARTY_SECTOR.SEX.TYPE_OF_TRANSFORMATION`.

| Code de série | Signification | KPI | Vérifié le |
| --- | --- | --- | --- |
| `FA22.COMBANK._Z._T.PHTADLT_NUM` | Agences hors siège, banques commerciales, pour 100 000 adultes | ACC-01 | 2026-11-16 |
| `FA18._Z._Z._T.PHTADLT_NUM` | Distributeurs automatiques pour 100 000 adultes | ACC-02 | 2026-11-16 |
| `FA5._Z._Z._T.PHTADLT_NUM` | Points d'agents mobile money **actifs** pour 100 000 adultes | ACC-03 | 2026-11-16 |
| `FA29.COMBANK._Z._T.PTADLT_NUM` | Déposants, banques commerciales, pour 1 000 adultes | USA-01 | 2026-11-16 |
| `FA21.COMBANK._Z._T.PTADLT_NUM` | Emprunteurs, banques commerciales, pour 1 000 adultes | USA-02 | 2026-11-16 |
| `FA63._Z._Z._T.PTADLT_NUM` | Comptes mobile money actifs pour 1 000 adultes | USA-03 | 2026-11-16 |
| `OUTD.COMBANK._Z._T.POGDP` | Encours des dépôts, banques commerciales, % du PIB | PRO-01 | 2026-11-16 |
| `OUTL.COMBANK._Z._T.POGDP` | Encours des crédits, banques commerciales, % du PIB | PRO-02 | 2026-11-16 |
| `FA21.COMBANK.S14.F.NUM` | Emprunteurs ménages, femmes (nombre) | AUX-EMP (F) → GEN-02 | 2026-11-16 |
| `FA21.COMBANK.S14.M.NUM` | Emprunteurs ménages, hommes (nombre) | AUX-EMP (H) → GEN-02 | 2026-11-16 |
| `FA21.COMBANK.S14._T.NUM` | Emprunteurs ménages, total (nombre) | AUX-EMP (Total) | 2026-11-16 |

**Constat sur les données** : pour Haïti, emprunteuses + emprunteurs ≠ total (2020 : 76 180 contre 79 812),
car le total compte les emprunteurs de sexe non déclaré. AUX-EMP n'est donc pas soumis à la règle F + H = Total,
et GEN-02 se calcule parmi les emprunteurs de sexe connu : `100 × F / (F + H)`.

## BRH — rapports statistiques trimestriels (site WordPress public)

La BRH n'a pas d'API de données. Ses fichiers sont publiés sur son site WordPress, dont l'interface publique a été
vérifiée le **07/12/2026** :
- `https://www.brh.ht/wp-json/wp/v2/pages?slug=rapports-statistiques-2` : contenu de la page « Rapports statistiques »
  et liens vers **104 fichiers Excel** (2000 → 3e trimestre 2026). Les noms varient (`rap-stats-trim-1-26_-V2.xlsx`,
  `Trim-3-2026_-provisoire.xlsx`, `rapstat-trim-4-2025.xlsx`, `trim_1_2022.xlsx`) : le connecteur lit le trimestre dans
  le nom et prend le plus récent (exercice fiscal octobre-septembre de la BRH).
- `https://www.brh.ht/wp-json/wp/v2/media?search=…` : liste des fichiers mis en ligne (utile pour chercher un document).

| Code de série (interne) | Feuille du rapport | KPI | Vérifié le |
| --- | --- | --- | --- |
| `rap-stats:nbre de cptes de dépôts:TOTAL` | « NOMBRE DE COMPTES DE DÉPÔTS PAR BANQUE », ligne et colonne TOTAL, un bloc par date d'arrêté | USA-05 | 2026-12-07 |
| `rap-stats:nbre de prêts:TOTAL` | « EVOLUTION DU NOMBRE DE PRÊTS PAR BANQUE », colonne TOTAL, une ligne par trimestre depuis déc. 2014 | USA-06 | 2026-12-07 |

Périodes enregistrées : trimestre **civil** de la date d'arrêté (31 mars = T1 … 31 décembre = T4).
Premier chargement (fichier T3 2026 provisoire) : 52 valeurs ; au 30 juin 2026, 2 922 242 comptes de dépôts et
41 215 prêts. Les fichiers « provisoires » peuvent être révisés : un nouveau chargement crée une nouvelle version.
Données publiées sur brh.ht : publiques, donc admises dans le mode démonstration.

**Autres sources de la BRH repérées le 07/12/2026 (pas de connecteur)**
- Caisses populaires : liste des caisses agréées (février 2026 : 62 caisses, 111 points de service),
  `https://www.brh.ht/wp-content/uploads/2018/08/liste_caisses.pdf` ; statistiques du secteur au 30/09/2024 dans la
  *Revue RDCCF*, spéciale coopérative, juillet 2025 (sociétaires, dépôts, crédit, parts par département).
  **Incohérence à faire confirmer par la DIGCP** : part des femmes 36,69 % (tableau) ou 39,69 % (texte), parts du
  tableau totalisant 94 % ; points de service 74 (revue) contre 111 (liste). Ces valeurs ne sont **pas** saisies tant
  que ce n'est pas confirmé (décision de Krystofia du 07/12/2026). Elles passeront par l'onglet « Saisie de données ».
- IMF : listes seulement (sociétés de microfinance, entreprises de microcrédit), pas de statistiques publiées.
- « Cartographie des points de services financiers » : page avec une image et un lien Tableau vide (`#`) ; aucun
  fichier de données exploitable.

## Carte des points de service (07/12/2026)

- **Contours** : geoBoundaries, Haïti ADM1 (10 départements) et ADM3 (140 communes), source FEWS NET 2018,
  licence **CC BY 4.0** (attribution affichée sur la carte). Téléchargés par
  `https://www.geoboundaries.org/api/current/gbOpen/HTI/ADM1/` et `.../ADM3/` le 07/12/2026. Départements simplifiés
  dans `frontend/public/geo/departements.json` ; communes réduites à un point de repère dans
  `backend/app/data/communes.csv` (codes ISO des départements identiques à ceux de la plateforme).
- **Caisses populaires** : liste DIGCP « Liste de caisses agréées par la BRH_Février 2026 » (62 caisses, 111 points de
  service). Chaque comptoir est rattaché à sa commune à la main dans `backend/app/data/points_caisses.csv`, d'après
  l'adresse et la colonne « localisation comptoir » ; « a_verifier = oui » quand le lieu n'est pas une commune
  connue (Cance, Peredo, Valère…). Deux caisses ne sont pas placées (CPTKC, CAP-AIDER : commune absente de l'adresse).
  Commande : `python -m app.cli charger-caisses` (aussi lancée par `init` si la carte est vide).
- **Banques** : feuille « dépôts à vue » du rapport statistique BRH (répartition des dépôts par banque et par
  succursale). Une **présence bancaire** = une banque avec des dépôts dans une succursale nommée : approximation du
  réseau d'agences, pas un recensement. Les lignes qui totalisent les suivantes (ex. Pétion-Ville) sont écartées.
  Succursale → commune : `backend/app/data/succursales_communes.csv` (les sièges sociaux sont placés à
  Port-au-Prince par défaut). Mise à jour automatique à chaque `maj BRH` ; une succursale nouvelle et non rattachée
  est signalée dans le message du chargement et reste « non placée » jusqu'à son ajout dans le fichier.
- Chaque point est placé **au centre de sa commune**. Pour l'adresse exacte, il faudra les coordonnées GPS des
  comptoirs et des succursales (DIGCP, Supervision).
- **Évolution du réseau bancaire** (07/12/2026) : le rapport de référence est `Trim-3-2022.xlsx` (arrêté au
  30 juin 2022, réglage `BRH_REFERENCE_CARTE=2022-3`), lu avec la même méthode et gardé en points `banque_ref`. Il est
  chargé automatiquement à la première `maj BRH`, ou par `python -m app.cli carte-reference`. Résultat au 30 juin 2026 :
  198 présences distinctes en 2022, 200 en 2026 ; 9 disparues (Martissant, Rue du Quai, Diquini, Varreux,
  Delmas-Aéroport, Delmas 53, Delmas K-Dis, Aéroport BUH, siège de Citibank/CBNA) et 11 apparues (surtout Delmas et
  Pétion-Ville, plus Anse-à-Veau et Côteaux). **Limite** : la feuille « dépôts à vue » recense les dépôts par
  succursale, pas les agences ouvertes ; une agence pillée peut y rester. L'étude BRH « Impact de l'insécurité sur
  le capital humain – Secteur financier » (mai 2024, brh.ht) signale 23 succursales entravées sans en donner la
  liste : la liste des agences fermées ou perturbées est à demander à la Supervision (DSBIF) et à la DIGCP.
- **Population des communes** (07/12/2026) : IHSI, « Estimations désagrégées de la population haïtienne en 2024 »
  (DSDS, juillet 2024, PDF de 509 pages), page
  `https://ihsi.gouv.ht/statistiques/statistiques_demographiques_et_sociales/projections_et_estimations_de_la_population`.
  Tableaux 240 à 258 (annexe 35) : population totale, par sexe et de 18 ans et plus, par commune. 140 communes lues ;
  sommes vérifiées contre le total national publié (11 867 032 habitants, 7 427 007 adultes). Rapprochement des noms
  avec geoBoundaries : articles ignorés (« Cayes » = « Les Cayes ») et trois orthographes alignées à la main
  (Ranquite → Ranquitte, Roche à Bateau → Roche-à-Bateaux, Anse-à-Pitre → Anse-à-Pitres). Commande :
  `python -m app.cli charger-population` (téléchargement) ou `charger-population fichier.pdf`.
  La carte en tire les **points de service pour 100 000 adultes** (même unité qu'ACC-01) et les communes peuplées
  sans aucun point (1 303 346 adultes dans 58 communes au 07/12/2026).
- **Indicateurs de demande et arrondissements** (07/12/2026, même document IHSI) : par commune, population totale,
  femmes, hommes, 18 ans et plus, population rurale (ligne « Zones Rurales » ; à défaut total − urbain), nombre de
  ménages et superficie (tableaux impairs 239 à 259 : « Population totale, ménages, superficie et densité »).
  Contrôles : 3 946 511 ruraux (= total national publié), ménages égaux aux totaux départementaux publiés là où ils
  sont lisibles. Les **42 arrondissements** sont lus dans les en-têtes « I- ARRONDISSEMENT DE … » (coquilles du
  document gérées : « ARRONDISSEMNT », « ARRONDISSMENT », numéro absent) et enregistrés dans la colonne
  `arrondissement` de `backend/app/data/communes.csv` (noms remis en minuscules accentuées).
- **Contours des communes et des arrondissements** (07/12/2026) : geoBoundaries HTI ADM3 (140 communes, FEWS NET 2018,
  CC BY 4.0), fichier simplifié téléchargé depuis l'API `https://www.geoboundaries.org/api/current/gbOpen/HTI/ADM3/`,
  simplifié avec mapshaper (18 %), joint à `communes.csv` par `nom_source` ; arrondissements obtenus en fusionnant
  les communes d'un même arrondissement. Fichiers `frontend/public/geo/communes.json` (90 Ko) et `arrondissements.json` (44 Ko).
- **Modèle du bandeau de filtres** : « Cartographie des points de services financiers » de la BRH
  (`https://www.brh.ht/cartographie-des-points-financiers/`), tableau de bord Tableau Public
  « Cartographie-InclusionFinancière (février 2020) », profil de la BRH, réalisé avec USAID et MIX, données 2017 et 2018,
  8 onglets (consulté le 07/12/2026). Filtres : type de prestataire (agent non bancaire, banque commerciale, caisse
  populaire, IMF, maison de transfert), type de point (agence, agent, ATM), année ; indicateur d'offre (nombre de
  points, points pour 10 000 habitants) ; indicateur de demande (population, ménages, superficie, part rurale ou
  urbaine, marchés, points de santé) ; niveau pays, département, arrondissement, commune ; ratio offre/demande avec
  médiane. Repris dans la PDIF avec nos données ; **pas encore de données à jour** pour les IMF, agents non bancaires,
  maisons de transfert et distributeurs (à demander à la DSBIF et à la DIGCP), ni pour les marchés et points de santé.

## Valeurs de contrôle (fiche, section 8.5) — retrouvées le 16/11/2026

| Indicateur | Année | Source | Fiche | Valeur chargée | Écart |
| --- | --- | --- | --- | --- | --- |
| Agences pour 100 000 adultes | 2020 | FMI FAS | 2,67 | 2,6655 | 0,005 ✅ |
| Agences pour 100 000 adultes | 2020 | Banque mondiale | 2,62 | 2,6655 | 0,046 ✅ (tolérance 0,05) |
| Déposants pour 1 000 adultes | 2020 | FMI FAS | 257,05 | 257,0460 | 0,004 ✅ |
| Dépôts des banques commerciales, % du PIB | 2020 | FMI FAS | 20,25 | 20,2499 | 0,000 ✅ |

La Banque mondiale publie désormais la même valeur que le FMI pour les agences (2,67) : elle reprend les
données FAS et a intégré une révision. Les deux sources restent stockées séparément.

## IHSI

Pas d'API publique connue au 16/11/2026 : import de fichiers (modèle `templates/ihsi_population_v1.xlsx`).
Vérifié le 07/12/2026 : le site `ihsi.gouv.ht` n'est pas un site WordPress (`/wp-json` renvoie une page 404) ;
il publie des PDF (estimations de population, bulletins de l'IPC). La population des communes est lue dans le PDF
(voir « Carte des points de service » ci-dessus). Le document annonce des versions Excel des tableaux : à utiliser
dès qu'elles seront en ligne.
Départements identifiés par leur code ISO 3166-2:HT (HT-AR, HT-CE, HT-GA, HT-NI, HT-ND, HT-NE, HT-NO, HT-OU, HT-SD,
HT-SE). **À confirmer** : la correspondance avec la codification propre de l'IHSI, si ses fichiers l'utilisent.

## Échantillons de test (`backend/tests/fixtures/`)

- `worldbank/*.json`, `imf/fas_comparateurs.json` : vraies réponses des API enregistrées le 16/11/2026 (données publiques).
- `ihsi/population_FICTIVE_2024.csv` : **valeurs inventées** pour les tests, ne pas utiliser comme donnée.

## Journal

- **07/12/2026** : `www.brh.ht` (rapports 2022 à 2026, étude sur l'insécurité) et `ihsi.gouv.ht` (PDF de population)
  joignables depuis l'environnement de développement ; lectures vérifiées sur les vrais fichiers.
- **16/11/2026** : accès réseau à `api.worldbank.org` et `api.imf.org` ouvert dans l'environnement de développement
  (approuvé par Krystofia). Codes vérifiés, premiers chargements réels effectués.
