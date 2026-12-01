# Inventaire fonctionnel — AutoControl (AC)

Référence : v19, serveur `M_AC.gs` (AutoControl `Code.gs`, `VERSION_BACKEND = 2.23`), page `AC_Index.html` (fichier « Index », `MVER = 3.28.0`, `MODULE = "essais-boucles"`, `MFORMAT = 1.0.0`, `CSV_VERSION = 3`).
Ce document sert de cahier de recette : chaque ligne « AC-Fxx » doit avoir un équivalent dans la réécriture.

Hors périmètre (une ligne suffit) : blocs communs `AFFAIRE_` (serveur) / `AFFAIRE` (navigateur, v2026-10-18.2), `COLLAGE_`, `EXPORT_`, `SUITE`, copiés à l'identique dans 5 modules, et la mécanique `MONDE_AC` / Proxy / `M_AC_()` de la méga-app.

---

## 1. Rôle du module et utilisateurs

AutoControl conduit les **essais de mise en service des boucles électriques** (« du terrain au procès-verbal ») :
1. décrire les équipements à essayer (repères, sorties, retours AM, défauts AD, bornes, type) ;
2. fournir le **bloc d'essai automate** (FB fournis A/B/C) et générer le **raccordement** du groupe (ST Proficy ou SCL TIA) ;
3. lire les **résultats copiés depuis l'automate** (passes successives) ;
4. **analyser** : verdict par équipement, permutations de câblage, décalages d'adressage, action concrète au bornier, regroupement par corps de métier ;
5. produire le **procès-verbal** (impression, CSV F2 pour AutoTerrain, Google Docs/Sheets).

Organisation : **campagne** = catalogue de **lots** (un type d'essai sur une affaire) ; chaque lot contient des **groupes** (armoire/zone, **10 équipements max**) ; chaque collage de résultats = une **passe** (20 max par groupe).

Utilisateurs (deux vues) :
- **Préparation** (automaticien) : crée lots/groupes, décrit les équipements, récupère le code automate, gère contrat et bibliothèque.
- **Terrain** (collègue qui conduit les essais) : liste et code en lecture seule ; suit les étapes, colle les résultats, lit les actions, imprime le PV ; ne modifie que l'opérateur et la date. Accès direct `?vue=terrain`.
- **Propriétaire du projet Apps Script** : règle le dossier de travail et le dossier AutoPilot, lance les fonctions d'éditeur.
- Fonctionne aussi hors Apps Script (fichier local) : tout sauf Drive/affaires/bibliothèque Drive.

---

## 2. Écrans / vues

```
En-tête : marque « AutoControl », sous-titre, badge, bascule Préparation / Terrain, Mode nuit / Mode jour, Aide
Menu latéral « Votre parcours »
├── 01 Équipements (cfg)   ├── 02 Automate (plc)   ├── 03 Résultats (col)   ├── 04 Analyse (ana)   ├── 05 Procès-verbal (pv)
└── Avancé : ⌘ Programme (st) · ≡ Contrat de codes (ref)        [Terrain : st et ref masqués]
Bandeau atelier : lot actif (sélecteur, + Lot, ⋯), groupe (sélecteur, + Groupe, ⋯), « Votre espace de contrôle » (étape n/4, compteurs : lots, repères, résultats, programme),
                  état « Prêt / Aucune sauvegarde Drive dans cette session », Historique Drive, Points de restauration, Sauvegarder Drive, Imprimer le PV,
                  menu Fichiers ⋯ (Exporter le catalogue JSON, Restaurer un catalogue JSON, Ajouter un lot ou un module JSON, Télécharger tous les programmes,
                  Réinitialiser les résultats, Paramètres, Diagnostic de l'application)

01 Équipements : carte Affaire (code, site, opérateur, date) · carte « Affaire AutoPilot » · Liste des repères (Idx, Repère, Sortie, Retour AM, Défaut AD,
                 Borne retour, Borne défaut, Type ; + Ligne, Coller une liste, Importer une liste E/S, Jeu de démonstration, Vider) · référence des profils (t_ON/t_OFF)
02 Automate : 1. Le bloc d'essai (télécharger .st, copier, XML Proficy) · 2. Le raccordement (cible, préfixe, instance, période ; Régénérer, Copier, Télécharger) · 3. Lancer la campagne (gestes)
03 Résultats : selon le lot — A : collage bloc complet (5 col.) ou colonne par colonne ; B : journal 3 colonnes ; C : tambours 9 colonnes ; personnalisé : lignes libres + Décoder ;
               « Retirer la dernière passe »
04 Analyse : verdicts, écarts par domaine, permutations, actions ; synthèse
05 Procès-verbal : aperçu imprimable (titre selon type d'essai, référence, synthèse, détail, écarts à lever par corps de métier, écarts levés, signatures) ; CSV ; Imprimer ; ↗ Google Docs
Avancé › Programme : nom du bloc, automate/environnement, code ; Importer XML/ST/SCL, Copier, Télécharger .st, Télécharger le XML source, Vider
Avancé › Contrat de codes : table des codes (constat, gravité, domaine, cause, action) et des flags du mode A/B ; pour un lot personnalisé : colonnes, codes et verdicts (+ Ajouter un code), JSON direct, Générer l'encodeur ST/SCL

Dialogues : Nouveau lot / Nouveau groupe (nom, source vierge ou module de bibliothèque, type d'essai) · Gérer le lot / groupe (renommer, exporter ce lot, publier dans la bibliothèque, supprimer) ·
Publier dans la bibliothèque (nom, version, description, fiche de validation ; Télécharger le module / Publier sur Drive) · Confirmer l'action · Coller une liste de repères ·
Importer une liste E/S (aperçu) · Export CSV (texte, Télécharger, Publier dans l'affaire) · Campagnes enregistrées dans Drive · Points de restauration · Paramètres (+ 1re connexion) ·
Outils de développement (Lancer les tests) · Aide (13 rubriques) · « Ouverture interrompue » (récupérer / réinitialiser)
```

---

## 3. Fonctionnalités

### 3.1 Campagne, lots, groupes

| N° | Action utilisateur | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F01 | + Lot : nom, source (lot vierge ou module de bibliothèque), type d'essai | Lot créé avec un « Groupe 1 » vide, programme pré-rempli | Types : **A** Équipements commandés (FB_EssaiBoucles_A), **B** Capteurs et entrées / scrutation (FB_EssaiScrutation_B), **C** Tambours (FB_EssaiRegulationTambours_C, XML Proficy PME 8 d'origine), **custom** Personnalisé (programme et codes à soi). Type non modifiable après coup. ≤ 100 lots | `makeLot`, `seedProgram`, `onSaveEntity`, `typeChoisi` |
| AC-F02 | + Lot depuis un module de bibliothèque | Programme, contrat, décodeur repris ; groupe vide ; provenance affichée (`lot.module`) | — | `lotDepuisModule`, `chargerListeModules`, `listerModulesBibliotheque`, `chargerModuleBibliotheque` |
| AC-F03 | + Groupe | Nouveau groupe vide (même essai, autre armoire) | ≤ 100 groupes par lot, 10 équipements par groupe | `emptyGroup` |
| AC-F04 | Sélectionner lot / groupe | Bascule de contexte, brouillons capturés | — | `loadSelection`, `captureCatalogue` |
| AC-F05 | ⋯ Gérer : renommer le lot / le groupe | — | — | `openManage` |
| AC-F06 | ⋯ Supprimer un lot / un groupe | Confirmation + point de restauration | Au moins un lot et un groupe conservés | `onDeleteEntity`, `pointAvant` |
| AC-F07 | ⋯ Exporter ce lot | Fichier JSON du lot | — | `onExportLot` |
| AC-F08 | Bascule Préparation / Terrain ; `?vue=terrain` | Terrain : liste et code en lecture seule, onglets Programme/Contrat masqués, seuls opérateur et date modifiables | — | `appliquerRole`, `estTerrain`, `lireVueUrl` |
| AC-F09 | Mode nuit / jour | Thème mémorisé | — | `appliquerTheme` |

### 3.2 Équipements (étape 01)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F10 | Saisir l'affaire : code, site / installation, opérateur, date d'essai | Repris en tête du PV et du CSV | Terrain : opérateur et date seulement | `remplirEntete` |
| AC-F11 | + Ligne / éditer une ligne (Repère, Sortie, Retour AM, Défaut AD, Borne AM, Borne AD, Type) | Ordre des lignes = ordre des index automate (tableaux OUT_*) | Types `TYPES_EQ` : Relais/contacteur, Variateur, Variateur + contacteur ligne, Ne pas commander ; **profil P0–P4 déduit** du type et des adresses remplies (P0 sans marche ; P1 relais t_ON/t_OFF 300 ms, AD ; P2 contacteur AD forcé ; P3 variateur 3000/2000 ms ; P4 variateur + contacteur) ; résumé affiché sous le type (« P1 · retour < 300 ms · défaut contrôlé ») ; incohérence (sortie sans retour, variateur sans défaut) en orange avant l'essai ; AD vide = chaîne non contrôlée (dit au PV) ; bornes reprises dans les actions | `rendreCfg`, `deduireProfil`, `controleProfil`, `alertesRepere`, `PROFILS` |
| AC-F12 | Suppr une ligne | Confirmation (si résultats collés : décalage des repères suivants expliqué) | — | `confirmAction` |
| AC-F13 | Coller une liste de repères | Ajout en lot ; colonnes repère · sortie · AM · AD · profil · borne AM · borne AD · Id | Seul le repère est obligatoire ; Id (liste E/S) suit le repère jusqu'au CSV ; index dans l'ordre de collage | `collerReperes` |
| AC-F14 | Importer une liste E/S (CSV AutoProcess, avec ou sans ligne `#liste-es`) | Aperçu avant écriture | Lot A : chaque sortie → repère avec AM/AD de son équipement (signaux « AM »/« AD ») ; lot B : chaque entrée TOR → repère ; rangés par groupes de 10 (groupe ouvert s'il est vide, puis « Liste E/S n ») ; Id d'E/S gardé ; repère déjà présent (même Id ou nom) laissé tel quel ; non repris listé (sorties en lot B, analogiques…) ; autre affaire signalée ; bornes non fournies ; type posé d'office (Variateur si Modèle le dit, sinon Relais) ; > 100 groupes refusé ; mauvaise version / mauvais module refusés | `lesPreparer`, `lesAppliquer`, `listeEsLire`, `listeEsReperes`, `listeEsPlan` |
| AC-F15 | Jeu de démonstration | Repères d'exemple | — | `demo` |
| AC-F16 | Vider la liste | Confirmation + point de restauration | — | — |
| AC-F17 | Référence des profils (tableau t_ON/t_OFF par profil) | Consultation | — | `remplirTProf` |

### 3.3 Automate (étape 02) et programme

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F18 | 1. Bloc d'essai : télécharger .st, copier, télécharger le XML Proficy | Bloc de référence du type du lot (A/B en ST, C en XML PME) ; personnalisé : son propre programme | À importer une fois par projet automate, tâche périodique 5–10 ms ; blocs fournis par le serveur (`SEED_A/B/C` posés par `doGet`), absents → signalés | `rendrePlc`, `poserBlocs_`, `blocsSignaler` |
| AC-F19 | 2. Raccordement du groupe : cible (Proficy ST / TIA SCL), préfixe des variables, instance, période (ms) ; Régénérer, Copier, Télécharger | Code liant les adresses %Q/%I de l'étape 1 aux entrées du bloc (paramètres, entrées, appel, pilotage des sorties pour A) | Généré automatiquement à l'arrivée sur l'étape et à chaque changement ; noms TODO à adapter ; défauts TIA `"DB_Essais".` / `"iEssaiBoucles"`, période 10 ms ; ≤ 10 repères | `genererRaccordement`, `genererMapping` |
| AC-F20 | 3. Lancer la campagne | Gestes dans l'ordre selon le type (sécurité, IN_ENABLE, IN_START, attendre / désigner, copier les tableaux) ; relance partielle IN_REJOUER (A) ou désignation directe (B) | — | `rendrePlc` |
| AC-F21 | Avancé › Programme : nom du bloc, automate/environnement, code éditable | Mémorisé par lot, inclus dans l'export JSON | — | `remplirProgrammeST`, `majInfoST` |
| AC-F22 | Importer XML / ST / SCL | XML PME/TIA analysé (corps ST extrait, variables), XML d'origine gardé | Remplacement d'une source existante confirmé | `parserXmlPME`, `bStImport` |
| AC-F23 | Copier le code / Télécharger .st / Télécharger le XML source / Vider | — | .scl si cible Siemens/TIA | `bStCopy`, `bStExport`, `bStXml`, `bStClear` |
| AC-F24 | Fichiers ⋯ › Télécharger tous les programmes (.st / .scl) | Un fichier : bloc de chaque lot + raccordement généré de chaque groupe | — | `assemblerProgrammes` |

### 3.4 Résultats et passes (étape 03)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F25 | Lot A : coller le bloc complet (5 colonnes CODE · DETAIL · t_ON · t_OFF · FLAGS) ou colonne par colonne (OUT_CODE, OUT_DETAIL, OUT_TON, OUT_TOFF, OUT_FLAGS) → Analyser | Une **passe** ajoutée | Séparateurs tab/;/,/espaces ; index en 1re colonne accepté et ignoré ; valeur manquante ou non entière → collage refusé avec motif ; 5 lignes de 6 valeurs sans index refusées (ambiguïté) | `parserBloc`, `parserColonnes`, `lancerAnalyse`, `ajouterPasse` |
| AC-F26 | Passes successives | Repère rendu 11 sans flag ou identique à la passe précédente = **non retesté** : garde son dernier état réel ; 12 (abandon) ne remplace jamais un résultat mesuré ; collage identique à la passe précédente ignoré | **20 passes max par groupe : au-delà refus** (plus d'effacement silencieux, cf. DIAG_PASSES) ; flag b7 = rejoué après correction | `fusionnerPasses`, `annoterPasses`, `nonRetestee`, `abandonNonRetenu`, `memeLigne` |
| AC-F27 | Retirer la dernière passe | Passe supprimée (point de restauration) | — | `retirerDernierePasse` |
| AC-F28 | Lot B (scrutation) : coller le journal OUT_EVT_IDX · OUT_EVT_T (0,1 s) · OUT_EVT_VAL (2 actif au lancement, 1 montant, 0 descendant, 3 marque) → Analyser | Verdict par capteur | 40 événements max ; index 0 ignorés ; **avec marque opérateur** (FB v1.1.0, IN_MARQUE/IN_REPERE) : activation rattachée au repère désigné, ordre libre, double appui < 1 s = repère sauté (11, conforme antérieur → « à vérifier »), dernière désignation fait foi, rien en > 1 s = aucune activation ; **sans marque** : k-ième activation = repère k, capteur muet décale la suite (signalé), capteur actif au lancement jamais bougé retiré de la séquence | `parserEvenements`, `journalPlausible`, `decoderScrutation`, `decoderScrutationMarques`, `sauteMarque` |
| AC-F29 | Lot C (tambours) : coller 9 colonnes CODE · POINT · POIDS · HZ_ATT · HZ_CALC · HZ_RETOUR · AO_ATT · AO_MES · FLAGS → Analyser | Verdict par tambour | Ligne de titres tolérée en tête, autre ligne illisible listée et bloquante ; codes C 0–13 (13 = non testé, réserve ; bloc ancien sort 11 → réimporter le XML) ; Hz max ≤ Hz min refusé (code 4) | `parserLotC`, `analyserLotC`, `verdictLotC`, `analyserC`, `CODES_C` |
| AC-F30 | Lot personnalisé : coller des lignes libres → Décoder | Décodage selon le contrat du lot | Code absent du dictionnaire jamais conforme | `decodeCustom`, `onCustomAnalyse`, `readContract` |
| AC-F31 | Brouillons de collage conservés par groupe | Zones gardées dans `g.draft` | Sauvegarde locale tronquée à 20 000 car./zone (signalé) ; JSON et Drive gardent le texte entier | `captureCatalogue`, `plafonnerBrouillon` |

### 3.5 Analyse (étape 04)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F32 | Analyse automatique | Par repère : code, libellé, gravité (Information / Conforme / Mineur / Majeur / Bloquant), domaine, cause probable, action, flags, alertes ; statut conforme / réserve / bloquant / non testé / à vérifier | Codes A 0–12 (`CODES`), flags b0–b7 (`FLAGS`) ; codes B 0–6, 11, 12 (`CODES_B`), flags B (`FLAGS_B`) ; convention AD = 1 saine, AM = 1 actionné, repos AM=0/AD=1 ; marge faible t_ON > 80 % du profil | `analyser`, `decoderUn`, `decoderFlags`, `calculer` |
| AC-F33 | Permutations et décalages | Détection des paires de repères dont les retours AM/AD (codes 8/9) ou entrées (B code 2) sont croisés, réciproques ou non | — | `apparier` |
| AC-F34 | Actions concrètes au bornier | « permuter X12:3 avec X12:5 » si bornes renseignées, sinon formulées par adresse/variable | — | `concretiser`, `pointCablage`, `pointEntree` |
| AC-F35 | Regroupement par domaine / corps de métier | Câblage (électricien), Matériel (électrotechnique/mécanique), Programme (automaticien), Paramétrage (automaticien), tri par gravité | — | `parDomaine`, `trierParGravite`, `DOMAINES` |
| AC-F36 | Écarts levés lors d'une relance | Écarts d'une passe précédente devenus conformes listés séparément | — | `annoterPasses` |

### 3.6 Procès-verbal et exports (étape 05)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F37 | Imprimer le PV | Titre selon le type (PV d'essais de boucles / de scrutation des entrées / d'essais des tambours / d'essais), référence (affaire · site · lot / groupe), synthèse, détail par repère, écarts à lever par corps de métier, écarts levés, bloc de signatures, pied « AutoControl vX · édité le » | Attente des polices (≤ 1,5 s) avant impression | `rendrePv`, `imprimerPv` |
| AC-F38 | Charte de l'entreprise sur le PV | Nom, logos (4 max), couleurs, police des titres | Fichier « Charte » facultatif (AP_CHARTE, < 500 Ko, PNG/JPEG/WebP, pas de SVG) ; absent → neutre ; illisible → neutre + cause en haut de l'onglet PV | `pageAvecCharte_`, `charteEtat_`, `charteLire`, `appliquerCharte`, `messageCharte` |
| AC-F39 | Export CSV (dialogue : texte sélectionnable + Télécharger) | Contrat **F2 v3** : ligne 1 `#essais-boucles;csv-version=3;app=AutoControl <v>;exporte=…;date=…;operateur=<initiales>;affaire=…;site=…;lot=…;groupe=…;mode=A|B`, puis 24 colonnes : Idx, Repere, Sortie, Entree AM, Entree AD, Profil, Code, Libelle, Gravite, Detail, t_ON, t_OFF, Flags, Cause probable, Action, Alertes, Domaine, Borne AM, Borne AD, Passe, Leve, Mode, Id, Gravite code | Nom `<date>_<affaire>_essais-boucles.csv` ; Id d'E/S hors format ou en double non transmis (dit dans Alertes) ; « ; »/tab/saut de ligne remplacés dans la ligne 1 ; cellules =+@- protégées ; octets exacts conservés | `montrerCsv`, `csvPV`, `enteteCsv`, `initialesOperateur`, `nomFichier` |
| AC-F40 | PV CSV d'un lot personnalisé | `pv-<lot>.csv` commençant par `#essais-perso;csv-version=1` | N'est pas un export essais-boucles | `onCustomCsv` |
| AC-F41 | Publier dans l'affaire (bouton du dialogue CSV, campagne liée) | Le CSV exact publié dans `Affaires/<code>/AutoControl/` (module `essais-boucles`, précision de la campagne), puis recalcul de la vue de l'affaire | Refus si code affaire de la campagne ≠ affaire liée ; serveur revérifie le lien (registre des précisions), contrôle module, ligne 1 `#essais-boucles;`, taille, état de l'affaire | `csvPublier`, `apiAffairePublierF2`, `vueAffaireApres_` |
| AC-F42 | ↗ Google Sheets sous chaque tableau | Onglet dans `<objet>__AutoControl__tableaux` du dossier `Exports/<site> (<id court>)/` du dossier de travail | Ré-export = même fichier ; modifié à la main → confirmation ; raccourci dans l'affaire liée ; dossier de travail non signé → refus « faites d'abord Sauvegarder Drive » | `exportTables`, `exportPoser`, `apiExporterSheet`, `campagneExport_` |
| AC-F43 | ↗ Google Docs à côté de « Imprimer » | PV converti en Google Doc `<objet>__AutoControl__<impression>` | Service avancé Drive v3 requis | `exportDocPv`, `apiExporterDoc` |

### 3.7 Contrat de codes

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F44 | Consulter la table des codes (A/B) et des flags | Code, constat, gravité, domaine, cause probable, action | — | `rendreTables` |
| AC-F45 | Lot personnalisé : définir les colonnes (« ; », 1re = code) | — | — | `readContract` |
| AC-F46 | Codes et verdicts (tableau éditable : code, libellé, statut) / + Ajouter un code / JSON direct | Tableau et JSON synchronisés | Statuts : conforme, reserve, bloquant, non_teste, a_verifier ; ancien libellé texte = à vérifier ; retirer un code confirmé | `renderRules`, `onRuleChange`, `onAddRule`, `saveRuleDictionary` |
| AC-F47 | Générer l'encodeur ST / SCL | Bloc qui encode un booléen par anomalie (ordre numérique des codes, 1re active prioritaire) en code de sortie | Aucun ordre moteur généré | `generateEncoder`, `onGenerateEncoder` |

### 3.8 Bibliothèque de modules

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F48 | ⋯ Publier dans la bibliothèque : nom, version, description, fiche de validation calculée | Module = lot sans résultats + fiche (repères, résultats, passes, verdict par groupe, affaire, date) | Version `1`, `1.2` ou `1.2.3` ; **une version publiée n'est jamais réécrite** (même nom+version refusé) ; ≤ 300 modules, 2 Mio ; format `essais/lot` v1 | `openPublish`, `resumerValidation`, `construireModule`, `versionSuivante`, `erreursValidation` |
| AC-F49 | Publier sur Drive | `Bibliothèque/<nom>_v<version>.json` | Horodatage `publie`, `backend` | `onPublishDrive`, `publierModuleBibliotheque` |
| AC-F50 | Télécharger le module | Fichier JSON local | Hors Apps Script : rechargé par « Ajouter un lot ou un module JSON » | `onPublishFile` |

### 3.9 Sauvegardes locales et Drive

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F51 | Enregistrement local automatique | Navigateur (`at.essais-boucles.data`, `at.essais-boucles.ui`) | Échec → notification rouge persistante « Enregistrement dans ce navigateur impossible » ; sauvegarde illisible au démarrage → « Ouverture interrompue » : Récupérer (télécharger brut) puis Réinitialiser | `sauver`, `charger`, `signalerEcritureLocale`, `Transport` |
| AC-F52 | Points de restauration | Pris avant chaque suppression, remplacement, restauration ; 20 par campagne ; « Prendre un point maintenant » ; restaurer ; liste par campagne | IndexedDB ; ne remplace ni Drive ni JSON | `pointAvant`, `pointsInit`, `prOuvrir`, `prPut`, `prListe` |
| AC-F53 | Fichiers ⋯ › Exporter le catalogue JSON | Enveloppe automatisme/v1 essais-boucles | — | `exporter`, `enveloppe` |
| AC-F54 | Fichiers ⋯ › Restaurer un catalogue JSON | Résumé chiffré de ce qui va remplacer → confirmation, point de restauration | Refus motivé : JSON illisible, autre module, > 10 équipements par groupe, **fichier sans aucune donnée d'essai** ; ancien format à plat projeté en lots A/C ; lien d'affaire : demande s'il faut le garder | `importer`, `parserImport`, `compterImport`, `importSansDonnees`, `resumeTexte`, `migrateCatalogue` |
| AC-F55 | Fichiers ⋯ › Ajouter un lot ou un module JSON | Lot ajouté au catalogue | — | `importer` |
| AC-F56 | Fichiers ⋯ › Réinitialiser les résultats | Résultats/passes effacés (confirmation, point) | — | — |
| AC-F57 | Sauvegarder Drive | **Nouveau fichier à chaque clic** `Sauvegardes JSON/Essais_<yyyy-MM-dd_HH-mm-ss>_<8hex>.json` (enveloppe avec `sauvegarde{versionBackend, date, affaire}`, `parentId` = lignée) ; archive des programmes `Programmes/<stamp>/` (.st/.scl, `_original.xml`, `_contrat.json` par lot) ; suivi Sheets `Suivi Google Sheets/AutoControl — Suivi — <affaire>` (onglet `R_<stamp>` résultats bruts passe par passe, onglet « Sauvegardes » index, onglet « Programmes et contrats ») | Verrou 30 s (« Serveur occupé ») ; JSON ≤ 8 Mio ; erreurs d'archive/suivi = avertissements non bloquants ; classeur plein (150 onglets) → nouveau classeur ; cellules plafonnées 45 000 car. (tronqué en le disant), formules neutralisées ; Sheets jamais relu | `sauverDrive`, `sauvegarderCampagneDrive`, `sauvegarderCampagneCoeur_`, `archiverProgrammes_`, `creerSuivi_`, `classeurAffaire_` |
| AC-F58 | Contrôle de fourche avant sauvegarde | Si un enregistrement plus récent descend du même parent → confirmation | Lit au plus 60 fichiers (30 sans repère) ; illisibles comptés ; serveur ancien → pas de contrôle | `verifierConflitCampagneDrive` |
| AC-F59 | Campagne d'un autre emplacement | Dernière sauvegarde hors du dossier de travail actuel → rien écrit, question, puis envoi sans lien de version | — | `sauvegardeIci_`, `autreEmplacement` |
| AC-F60 | Historique Drive : lister, charger | Plus récentes d'abord (1 000 rendues, 10 000 parcourues ; tronqué/partiel dit) ; restauration confirmée + point | Fichier hors `Sauvegardes JSON` du dossier refusé ; restauration jamais refusée pour vacuité | `ouvrirDrive`, `chargerDrive`, `listerCampagnesDriveInfo`, `chargerCampagneDrive` |
| AC-F61 | Raccourci de campagne dans l'affaire | Posé à la 1re sauvegarde liée, déplacé si l'affaire change, retiré si lien retiré, rafraîchi au plus toutes les 30 min | Non bloquant ; mémoire `AC_RACC_<campagneId>` | `tenirRaccourcisCampagne_`, `planRaccourciCampagne_` |

### 3.10 Dossier d'affaire AutoPilot (carte de l'étape 01)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F62 | Choisir l'affaire dans la liste | Affaires en cours (lecture au clic, cache 300 s) | Campagne déjà liée : fiche et fichiers lus à l'ouverture de l'étape 1 | `affpChoisir`, `apiAffaires`, `apiAffaireDetail` |
| AC-F63 | Lier la campagne à cette affaire | `S.data.campagneId` (`camp-…`, créé au 1er lien) + `S.data.affaireLiee {code, le, precision}` ; précision `campagne-AAAAMMJJ` (-2, -3…) fixée par le serveur | Code affaire de la campagne remplacé après confirmation ; affaire archivée/introuvable refusée ; penser à Sauvegarder Drive | `affpLier`, `affpLierCode`, `apiAffaireLier` |
| AC-F64 | Créer l'affaire … et y lier la campagne | Code normalisé, aperçu « Code retenu » sans écrire ; désignation facultative | Idempotent | `affpCreer`, `apiAffaireCreer` |
| AC-F65 | Corriger / compléter la fiche (désignation, client, site) | Fiche corrigée publiée dans le sous-dossier AutoControl | Jamais le code | `affpCorriger`, `apiAffaireCorriger` |
| AC-F66 | Choisir une autre affaire | Retire le lien ; données inchangées | — | `affpOublier` |
| AC-F67 | Fichiers publiés pour l'affaire (liste E/S AutoProcess) | Ouvrir dans Drive, Télécharger (alerte autre affaire), Ignorer (cette campagne), Afficher aussi les traités | — | `affpFichiersHtml`, `affpTelecharger`, `affpIgnorer`, `affpTous`, `apiAffaireLire`, `apiAffaireNoter` |
| AC-F68 | Importer une liste E/S publiée | Même aperçu qu'AC-F14 ; notée « importée » après import réussi (jamais avant) | — | `affpImporter`, `affpNoterImport` |
| AC-F69 | Bouton Paramètres de la carte | Ouvre Paramètres | — | `rglClic` |

### 3.11 Paramètres, diagnostic

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AC-F70 | Paramètres (Fichiers ⋯ › Paramètres) | État pour tous ; ID, Tester, Enregistrer, ↩ Réglage précédent pour le propriétaire | Dossier de travail `AC_DOSSIER_ID` : jamais créé ; accepté s'il contient `Sauvegardes JSON` ou `Bibliothèque` (`_autopilot` seul insuffisant), vide seulement avec « dossier neuf, je confirme » ; repli lecture ancienne propriété utilisateur `ESSAIS_RACINE_ID` (« à recopier ») ; AutoPilot `AUTOPILOT_RACINE_ID` : Affaires/Archives/Bibliotheques exactement, dossier de travail ni égal ni dedans ; écriture conditionnelle (révision) | `rglOuvrir`, `rglTester`, `rglEnregistrer`, `rglPrecedent`, `apiReglages`, `apiTesterReglages`, `apiEnregistrerReglages` |
| AC-F71 | 1re connexion | Paramètres s'ouvre seul pour le propriétaire tant que le dossier de travail est vide/refusé (« Plus tard » pour la page) ; AutoPilot non réglé : « Plus tard » retenu par navigateur | — | `rglPremiereConnexion`, `rglPlusTard` |
| AC-F72 | Non réglé | Travail local continue ; Drive, historique, bibliothèque, exports, affaires répondent « AutoControl n'est pas réglé » ; rien créé | — | `racine_`, `texteNonRegleAC_` |
| AC-F73 | Page ouverte avant un changement de réglage | « Réglages changés… rechargez-la » ; rien écrit | Empreinte des 2 réglages (dernière vue mémorisée hors ligne `ac.reglages.empreinte`) | `gardeReglagesPage_`, `refusPage_` |
| AC-F74 | Diagnostic de l'application › Lancer les tests | Autotests intégrés de la page (décodeurs, CSV, liste E/S, XSS…) | Outil de développement | `selftest` |
| AC-F75 | Aide (13 rubriques) | Vue d'ensemble, Équipements, Automate, Programme, Résultats & passes, Mode B, Analyse, PV & export, Contrat de codes, Bibliothèque, Sauvegarde Drive, Dossier d'affaire, Dépannage | — | `ouvrirAide` |

---

## 4. Données

### 4.1 Drive (dossier de travail `AC_DOSSIER_ID`)
```
<dossier de travail>/
├── Sauvegardes JSON/Essais_<yyyy-MM-dd_HH-mm-ss>_<8hex>.json     (une par clic, jamais réécrite)
├── Programmes/<stamp>/<nnn>_<lot>_<bloc>.st|.scl, …_original.xml, …_contrat.json
├── Suivi Google Sheets/AutoControl — Suivi — <affaire>[ (n)]       onglets Sauvegardes, R_<stamp>, Programmes et contrats
├── Bibliothèque/<nom>_v<version>.json                                modules immuables
├── Exports/<site> (<id court>)/<objet>__AutoControl__tableaux, <objet>__AutoControl__<impression> (Docs)
├── _Sauvegardes/<date>/                                              copies avant corbeille (APPLIQUER_RETENTION)
└── _autopilot/ imports.json, precisions.json                         mémoire du bloc affaire
AutoPilot : Affaires/<code>/AutoControl/ ← CSV F2 publiés, fiches corrigées, raccourci de campagne ; lit Affaires/<code>/AutoProcess/ (liste-es)
```

### 4.2 Enveloppe de campagne (`enveloppe`, `validerEnveloppe_`)
```
{ fmt:'automatisme/v1', module:'essais-boucles', moduleVersion:'1.0.0', schema:1, id:'eb-…', parentId, createdAt, updatedAt,
  affaire:{code, nom, client, site}|null, auteur, app:'AutoControl <MVER>', sauvegarde?{versionBackend, date, affaire},
  data:{ affaire, site, operateur, date (≤ 500 car.), campagneId?:'camp-…', affaireLiee?{code, le, precision}, driveFileId, lotActif,
         catalogue:[ lot{ id, nom, decoder:'A'|'B'|'C'|'custom', module?{nom, version, id, publie},
                          programmeST{nom, cible, code, xmlOriginal, xmlNomFichier, variables},
                          contrat{colonnes:'CODE;DETAIL', codes:'{"0":{"libelle","statut"}…}'}, groupeActif,
                          groupes:[{ id, nom, reperes[≤10]{id, rep, q (sortie), am, ad, bAM, bAD, profil/type, esId},
                                     rows, passes[≤20]{date, rows[≤10][5 entiers], brut (≤ 20 000), alertes[≤20]},
                                     lotC{reperes, rows}, draft{}, customRows (≤ 40 000), customReps }] }] } }
```
Ancien format à plat (`programmeST`, `reperes`, `rows`, `lotC` à la racine de `data`) projeté en lots A et C sans altérer le JSON.

### 4.3 Module de bibliothèque
`{format:'essais/lot', version:1, lot:{…sans résultats…}, module:{nom (≤ 100), version, description, cible, decoder, app, validation{affaire, date, verdict, reperes}, publie, backend}}`

### 4.4 Propriétés
| Portée | Clé | Contenu |
|---|---|---|
| Script | `AC_DOSSIER_ID`, `AUTOPILOT_RACINE_ID` | Réglages |
| Script | `AC_REGLAGES_REV`, `AC_REGLAGES_MAJ`, `AC_REGLAGES_PRECEDENT` | Révision et retour arrière |
| Script | `AC_PROPRIETAIRE` | Propriétaire (Drive partagé) |
| Script | `AC_RACC_<campagneId>` | {code, cible, t} raccourci tenu |
| Script | `AUTOPILOT_IMPORTS_ID`, `AUTOPILOT_PRECISIONS_ID` | Indices du bloc affaire |
| Utilisateur | `ESSAIS_RACINE_ID` | Ancien dossier (repli lecture, migration) |
| Navigateur | `at.essais-boucles.data`, `at.essais-boucles.ui` (rôle, thème, onglet), `ac.reglages.empreinte`, `ac.reglages.plusTard`, IndexedDB points de restauration | — |

### 4.5 Constantes métier
- Limites (`CONFIG_ESSAIS`) : JSON 8 Mio, 100 lots, 100 groupes/lot, 10 repères/groupe, 20 passes/groupe, 40 événements (B), 300 modules, module 2 Mio, liste 1 000 / 10 000 parcourus, 150 onglets de suivi.
- Codes A 0–12, flags A b0–b7 ; codes B 0–6/11/12, flags B 1/3/4/6 ; codes C 0–13 ; profils P0–P4 ; gravités −1..3 ; domaines câblage/matériel/programme/paramétrage.
- Blocs automate fournis : `FB_EssaiBoucles_A` v1.2.0 (ST), `FB_EssaiScrutation_B` v1.1.0 (ST, marque opérateur), `FB_EssaiRegulationTambours_C` (XML Proficy ME 8, v1.1.x) — en base64 dans `SEED_A/B/C`.

---

## 5. Échanges avec les autres modules

| Sens | Avec | Objet | Contrat |
|---|---|---|---|
| Lecture | AutoProcess | Liste E/S (fichier local ou publié dans l'affaire) | `liste-es` CSV (ligne `#liste-es` facultative ; colonnes Id, Repère automate, Repère équipement, Équipement, Signal, Nature, Adresse, Modèle…) — AFFAIRE_LIT |
| Écriture | AutoTerrain › Essais (import ⚡) | Résultats d'essais | CSV F2 `essais-boucles` v3 (téléchargé ou publié dans `Affaires/<code>/AutoControl/`) — AFFAIRE_PRODUIT `{ext:'csv', precision:true, ligne:true}` |
| Écriture | Bloc commun | Recalcul de la vue consolidée de l'affaire après publication | `autopilot-projet` |
| Écriture | Dossier d'affaire | Création/correction de fiche, raccourci de campagne, mémoire imports/précisions | `autopilot-affaire`, `autopilot-imports`, `autopilot-precisions` |
| Partage | AutoProcess | Fichier « Charte » (AP_CHARTE) | — |
| Sorties outils | Proficy ME, TIA Portal | Blocs ST/SCL/XML, raccordement, encodeur | — |

---

## 6. Fonctions d'éditeur

| Fonction | Rôle | Verdict |
|---|---|---|
| `doGet` | Page + charte + blocs A/B/C injectés | **Conserver** |
| `initialiserApplication` | Déclenche les autorisations Drive/Sheets, ne crée rien | Conserver (installation) |
| `verifierFichiers` | Contrôle de collage (Index, Charte) | **Ne pas reconduire** si déploiement outillé |
| `DIAG_CHARTE` | État de la charte + présence des blocs A/B/C | Conserver |
| `DIAG_REGLAGES` | Source, accès, signature des réglages | Conserver |
| `APPLIQUER_REGLAGES` | Recopie `ESSAIS_RACINE_ID` (utilisateur) → `AC_DOSSIER_ID` (script) si vide (`CONFIRMER_AC_REGLAGES`) | **Outil de migration** (version N, retiré en N+1) — ne pas reconduire |
| `DIAG_PASSES` | Sauvegardes dont un groupe a 20 passes (bug d'avant 3.10 : 21e passe effaçait la plus ancienne) | **Outil de migration** — ne pas reconduire (garder la règle « refus au-delà de 20 ») |
| `DIAG_RETENTION` / `APPLIQUER_RETENTION` | Par campagne (lignée parentId/campagneId) : garder la plus récente, les 20 dernières, la dernière de chaque jour ; le reste copié dans `_Sauvegardes/<date>/` puis corbeille (`CONFIRMER_AC_RETENTION`) | **Conserver** (maintenance) |
| `DIAG_EXPORTS` | Exports (marque, modifiés à la main, homonymes) | Conserver |
| `DIAG_AFFAIRES` / `APPLIQUER_AFFAIRES` | État du dossier d'affaire, campagnes liées / range les doublons créés par AC | Conserver (commun) |
| `APPLIQUER_RACCOURCIS` | Pose les raccourcis des campagnes déjà liées (dernière sauvegarde) | Rattrapage historique = **migration** ; garder un mode « réparer » |
| `gardeEditeur_` | Réservé au propriétaire depuis l'éditeur | **Conserver le principe** |

---

## 7. Points de vigilance pour la réécriture

1. **Sauvegarde = un fichier neuf par clic** (lignée `id`/`parentId`, fourches détectées, jamais d'écrasement) : modèle différent d'AutoArchi (fichier unique + révision) ; à préserver ou unifier consciemment, avec la règle de rétention.
2. **Sheets est une projection** (suivi des résultats bruts), jamais relue : ne pas en faire une source.
3. **Décodeurs = cœur métier** (codes A/B/C, flags, fusion des passes, non-retesté, abandon, marque opérateur, appariement des permutations) : reprendre à l'identique, couvrir par les autotests existants (`selftest`) transformés en tests unitaires.
4. **Contrat CSV F2 v3** (ligne 1 clé=valeur, 24 colonnes, Id d'E/S, gravité code) consommé par AutoTerrain : toute évolution = version du contrat.
5. **Blocs automate embarqués en base64** dans le serveur (`SEED_*`) et versionnés à part (A v1.2.0, B v1.1.0, C v1.1.x) : à sortir en ressources versionnées ; cohérence code ↔ décodeur (ex. code 13 C, flag b7).
6. **Aide en retard sur le code** : l'aide dit « AutoControl ne publie rien » alors que la publication du CSV F2 dans l'affaire existe (L1-AC-08) ; elle dit aussi « Sauvegarder Drive enregistre dans un classeur Sheets » alors que la référence est le JSON.
7. **Signatures d'API hétérogènes avec AA** : `apiAffaireOuvrir(code, frais)` (AC) vs `(code, emp, frais)` (AA) ; `apiAffaireLier(code, objet, emp)` sans libellé (précision auto `campagne-AAAAMMJJ`) ; exports `(charge, emp)` vs `charge.emp`. À unifier.
8. **Identifiant de campagne** `camp-…` créé au premier lien (pas avant) ; campagnes anciennes sans id ni lignée → règles de compatibilité.
9. **Repli de réglage** sur propriété utilisateur `ESSAIS_RACINE_ID` (migration en cours) et signature du dossier (`Sauvegardes JSON`/`Bibliothèque`, `_autopilot` seulement pour l'hérité) : simplifier dans la réécriture après migration.
10. **Vue Terrain** = contrôle d'accès purement côté page (pas de garde serveur) : décider si cela suffit.
11. **Stockage local** : localStorage + IndexedDB (points) ; troncature des brouillons à 20 000 car. ; récupération en cas d'ouverture interrompue.
12. **Limites de validation serveur** (`validerEnveloppe_`, `validerModule_`) à reprendre telles quelles (10 repères, 20 passes, rows de 5 entiers, tailles de champs).
13. **Verrou de script** pour sauvegarde/publication (`prendreVerrou_` 30 s, message « Serveur occupé ») ; actions secondaires (archive programmes, suivi, raccourci) non bloquantes et rapportées.
14. Sécurité : aucune ID Drive dans les messages, fichiers chargés seulement depuis `Sauvegardes JSON` / `Bibliothèque` du dossier de travail, cellules Sheets protégées des formules, échappement systématique (`SUITE.esc`, `AFFAIRE.esc`).
