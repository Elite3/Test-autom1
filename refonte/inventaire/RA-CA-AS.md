# Inventaire fonctionnel : RackArchitect / NetMap (RA), AutoCarte (CA), AutoStudio (AS)

Référence : AutoPilot v19 (méga-app « Bureau »). Ce document sert de **cahier de recette** pour la réécriture : chaque ligne `XX-Fnn` est une fonctionnalité à retrouver, avec son résultat attendu et sa règle métier.

Sources lues (lecture seule) :
- Serveur : `split/bureau/M_RA.gs` (2 110 l.), `M_CA.gs` (899 l., dont le module Bilan `BilanCalcul`), `M_AS.gs` (138 l.), `CatalogueCommun.gs` (partie CAT-3-RA / CAT-3-AA). On ignore l'emballage MONDE_/Proxy, mais on note les « coutures » et « branches » VISION_ posées sur RA (§ RA-5).
- Pages : `pages-drive/RA_index.html`, `RA_NetMap3D.html`, `CA_Carte.html`, `CA_Bilan.html`, `AS_Index.html`.
- Bibliothèques citées seulement : `RA_Lib_Three.html` (three.js, en-tête « Copyright 2010-2021 Three.js Authors », généré par `RackArchitect/tools/build-libs.py`), `RA_Lib_Styles.html` (polices Inter et JetBrains Mono en base64, Font Awesome 6.4 Free, classes utilitaires de type Tailwind, même générateur).
- Surface d'API : `inv/api-surface.json` (RA : 13 api + 4 éditeur ; CA : 4 api + 4 éditeur ; AS : 0 api + 3 éditeur).
- Pour le contexte : `Routeur.gs` (couloir `api('ra'|'ca'|'as', …)`, adaptateurs de page), `Vision.gs` (crochets RA).

Conventions : « page » = HTML côté navigateur ; « serveur » = fonctions Apps Script ; « propriétaire » = adresse active égale au propriétaire du projet (voir RA-F03). Les noms entre parenthèses sont les fonctions porteuses.

---

# PARTIE 1 : RackArchitect & NetMap Pro (préfixe RA)

## RA-1. Rôle et utilisateurs

- **Rôle** : outil de **documentation de l'infrastructure réseau physique d'un site** : baies 19", équipements (bandeaux, switchs, routeurs, convertisseurs), plan de brassage cuivre/fibre, interconnexions entre baies, routeur (WAN, VLAN, NAT), catalogue de références matériel, avec contrôle de cohérence permanent. Une **vue 3D (NetMap3D)** montre les mêmes données dans l'espace (bâtiments, armoires, nœuds IP, liens) et audite le plan d'adressage IP.
- **Persistance** : un classeur Google Sheets `RackArchitect_Database` dans un dossier Drive choisi (un classeur = un site, plusieurs baies), plus des archives JSON.
- **Utilisateurs** : automaticien / intégrateur réseau OT (édition), propriétaire du projet (réglages des dossiers, publication du catalogue commun). Déploiement « exécuter en tant que moi » : la page a les droits du propriétaire, d'où la garde propriétaire sur les réglages.
- **Place dans la suite** : lit la vue consolidée d'un site AutoPilot (`Bibliotheques/site-<usi>.json`) pour reprendre VLAN, lignes, automates et stations ; produit et lit le catalogue réseau commun `rack-catalogue` ; lit le catalogue matériel commun de PLC IO Lite (méga-app) ; en mode « basculé » (B5), lit et écrit le réseau du site (`reseau.json`) au lieu du classeur.

## RA-2. Écrans et vues

```
RackArchitect (index)
├── Modales
│   ├── Configuration du dossier Google Drive (setup-modal)
│   │   ├── Dossier de travail (URL ou ID) + « 🔗 Connecter ce dossier Drive » / Annuler
│   │   └── Dossier AutoPilot (état + champ + « Régler », propriétaire seulement)
│   ├── ⤵ Depuis la suite (site) (suite-modal) : choix du site, aperçu coché, Appliquer, ↶ Annuler la dernière reprise, Fermer
│   ├── ⤵ Catalogue commun (catcom-modal) : liste des modèles publiés, cases, « ➕ Ajouter au catalogue de ce site »
│   ├── Confirmer « Charger les données de démonstration » (confirm-demo-modal)
│   └── Confirmer « Supprimer cette baie » (confirm-rack-modal)
├── En-tête : titre, pastille d'état de synchro, liens 📁 Dossier / 📗 Sheet, boutons
│   ⚙️ Dossier Drive · ⤵ Depuis la suite (site) · ☁️ Sauvegarder · 📦 Archiver JSON · 🔄 Démo Type · 💾 Export .JSON · 📂 Import .JSON · 📊 Export .CSV · 🖨️
├── Bandeaux : connexion interrompue (Réessayer / Configurer), conflit d'enregistrement (Recharger / Garder ma version), validation (anomalies ou « Architecture validée »)
├── Colonne gauche : VISUEL BAIE 19"
│   ├── Sélecteur de baie, « + Baie », « Supprimer »
│   ├── Filtres des liaisons : recherche, équipement, support, affichage (tous / lien sélectionné seul), « Effacer la sélection », résumé
│   ├── Baie : un bandeau par équipement (position U, code, modèle, IP), grille de ports cliquables et glissables, calque SVG des cordons (bouton 🔌 Câbles ON/OFF)
│   ├── Légende des couleurs (Rouge WAN, Bleu IT, Jaune Machines/API, Vert Caméras/VoIP, ∞ fibre)
│   └── 🔍 Inspecteur de continuité
└── Colonne droite : 6 onglets
    ├── 1. Bandeaux & Brassage (filtre, « + Ajouter une arrivée de câble », table)
    ├── 2. Schéma visuel des câbles (cartes de bout en bout, imprimable)
    ├── 3. Routeur, VLANs & NAT (WAN, table VLAN, table NAT)
    ├── 4. Équipements (unités U) : nom de baie, « + Ajouter Bandeau / Switch », « + Ajouter depuis le catalogue… », table ; Catalogue de références (⤵ Catalogue commun, 📤 Publier le catalogue, + Ajouter une référence, table)
    ├── 5. Interconnexions inter-baies (résumé par paire de baies, « + Ajouter une interconnexion », table)
    └── 6. 🧊 Vue 3D (NetMap) : ↻ Actualiser, ⛶ Plein écran, cadre (iframe srcdoc) → NetMap3D

NetMap 3D OT/IT (dans l'onglet 6, ou page autonome)
├── En-tête : KPI (Bât., Baies, VLANs, Nœuds IP, À localiser, Anomalies IP), boutons Assistant IA & Import JSON · Plan IP complet · Export CSV · Export JSON · Démo
├── Colonne gauche : onglets Tampon IA · Bât & Baies · VLANs · Nœuds IP · Audit IP ; création rapide Bâtiment / Coffret-Baie / VLAN / Équipement
├── Centre : scène 3D, barre « Filtres Rayons-X » (VLAN, bâtiment, type, recherche, Anomalies, reset), coloration (VLAN / type / audit), Labels IP, Liens réseau, Vue globale, bannière « Mode placement rapide », légende, aide souris
├── Colonne droite : Inspecteur & position 3D (nœud, bâtiment, armoire, VLAN)
└── Modales : Passerelle d'ingestion IA & schéma JSON ; Matrice complète du plan d'adressage IP
```

## RA-3. Fonctionnalités

### A. Réglages, garde, chargement, enregistrement

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F01 | Régler le **dossier de travail** (URL ou ID collé) | Dossier mémorisé ; classeur `RackArchitect_Database` retrouvé dans le dossier ou créé (avec l'état par défaut écrit), état chargé, liens Dossier/Sheet affichés | Propriétaire seulement. ID extrait de `/folders/<id>`, `?id=<id>` ou ID brut (≥ 15 car.). Dossier introuvable ou à la corbeille : refus. Si le classeur mémorisé est à la corbeille, il est **oublié** avec un avertissement (seul ce choix explicite l'oublie). Hors Apps Script : dossier gardé dans le navigateur (mode local). | `configureDriveFolder`, `extractDriveId_`, `classeurMemoriseALaCorbeille_`, `getOrCreateSpreadsheetInFolder_` ; page `onSubmitDriveFolder`, `openSetupModal` |
| RA-F02 | Régler le **dossier AutoPilot** (racine commune de la suite) | Propriété `AUTOPILOT_RACINE_ID` posée ; état affiché « Réglé : « nom » » / « Refusé : motif » / « Non réglé » | Propriétaire seulement ; rien n'est écrit si refusé. Signature exigée : sous-dossiers `Affaires`, `Archives`, `Bibliotheques` présents **une fois chacun** hors corbeille. L'ID n'est rendu qu'au propriétaire ; les autres voient nom et état, champ désactivé. | `apiReglages`, `apiEnregistrerRacine`, `validerRacine_`, `etatRacine_` ; page `refreshRacineAutopilot`, `onSubmitRacineAutopilot`, `showRacineAutopilot` |
| RA-F03 | Garde propriétaire | Refus lisible « Réservé au propriétaire du projet » | Adresse active = propriété `RA_PROPRIETAIRE` si posée, sinon propriétaire Drive du fichier projet. Adresse invisible ou propriétaire introuvable : refus avec la marche à suivre (poser `RA_PROPRIETAIRE`). | `adresse_`, `proprietaire_`, `gardeProprietaire_`, `exigerProprietaire_` |
| RA-F04 | **Ouvrir l'application** | Le dernier état du navigateur s'affiche aussitôt, puis l'état du classeur remplace ; sans dossier : modale de réglage ; dossier perdu ou à la corbeille : modale avec motif | Lecture sous verrou de script (jamais un onglet en cours d'écriture). Délai de 10 s sans réponse : bandeau « Google Drive ne répond pas » + Réessayer. Classeur entièrement vide : état par défaut **sans écrire** (écrit au 1er 💾). Config vide mais autres onglets pleins : on lit les onglets (routeur et nom par défaut). Onglets manquants créés ; « Feuille 1 / Sheet1 » supprimée si en trop. Les générations de chargement s'annulent (seule la dernière réponse compte). | `loadProjectFromServer` (serveur et page), `readStateFromSheets_`, `ensureSheetStructure_`, `getDefaultServerState_`, `applyServerProjectResponse` |
| RA-F05 | **Enregistrement automatique** après chaque modification | Pastille « Modifications en attente… » puis « Sauvegardé à HH:mm:ss » | Copie locale (localStorage) immédiate, envoi au serveur 1,2 s après la dernière modification. Un seul envoi en vol (filet de 6 min) ; une modification pendant l'envoi repart à la réponse avec la nouvelle révision. | `scheduleServerSave`, `saveProjectToServer` (page), `syncAndRender` |
| RA-F06 | ☁️ **Sauvegarder** (manuel) | Toast « Base Google Sheets synchronisée (heure) » | Même chemin que F05. | `saveProjectToServer` |
| RA-F07 | **Garde de révision / conflit** | Bandeau « Conflit d'enregistrement » avec deux issues : ⟳ Recharger la version enregistrée (modifs locales abandonnées) ou « Garder ma version » (confirmation, écrase) | Révision = `Config.updatedAt` (ISO, toujours strictement croissante, +1 ms si même instant). Révision envoyée ≠ révision courante → refus « CONFLIT », rien d'écrit. Page sans révision acceptée seulement si la base n'en a pas. Conflits « état » et « 3D » suivis séparément ; le bandeau réaffiche l'autre quand l'un est réglé. Tant qu'un conflit est ouvert, plus aucun envoi automatique. | `verifierRevision_`, `revisionEtat_`, `nouvelleRevision_`, `montrerConflit`, `cacherConflit`, `conflitRecharger`, `conflitGarder` |
| RA-F08 | **Garde de vidage** | Si l'état envoyé n'a aucun équipement alors que la base en a : refus « VIDAGE » → confirmation « Enregistrer quand même une baie sans équipement ? » | Option `confirmerVidage`. | `verifierVidage_` |
| RA-F09 | Écriture sûre du classeur | Chaque onglet écrit en un seul `setValues` par-dessus (surplus effacé dans le même appel), **format texte** posé avant (« 1/2 » ne devient pas une date, « =… » pas une formule), en-tête gras gris figé | Forme de l'état contrôlée (devices obligatoire, autres listes d'objets) et taille des cellules (≤ 50 000 car.) **avant** toute écriture ; Config écrit en dernier (la révision n'avance que si tout est écrit). Verrou 20 s sinon « Serveur occupé ». Refus voulus remontés sans préfixe. | `writeStateToSheets_`, `ecrireParDessus_`, `writeTableToSheet_`, `controlerCellules_`, `verifierFormeEtat_`, `prendreVerrou_`, `refus_` |
| RA-F10 | 📦 **Archiver JSON** sur Drive | Fichier `<nomBaie>_Backup_yyyy-MM-dd_HH-mm.json` dans `Backups_JSON/` du dossier de travail ; toast avec le nom | La couche 3D est jointe (`layer3d`). Un `Backups_JSON` à la corbeille n'est jamais repris : un nouveau est créé, avec avertissement. Hors Apps Script : bascule sur l'export local. | `saveJsonBackupToDrive`, `getOrCreateSubFolder_` ; page `onBackupDriveClick` |
| RA-F11 | 💾 **Export .JSON** local | Téléchargement `<nomBaie>_config.json` (état complet) | — | `exportLocalJSON` |
| RA-F12 | 📂 **Import .JSON** local | Remplace l'état, normalisé, puis enregistré | Fichier accepté seulement s'il a `devices` et `patches` ; sinon « Fichier JSON non reconnu ». | `importLocalJSON`, `normalizeState` |
| RA-F13 | 📊 **Export .CSV** | `Plan_Baie_<nom>.csv` (UTF-8 BOM, séparateur `;`) : plan de brassage (bandeau, port, étiquette, provenance, cible, port, support, fibre, connecteurs, module, couleur, VLAN, IP), routeur, NAT (avec IP WAN), équipements (baie, code, type, ports, ports fibre), interconnexions (étiquette, baies et équipements A/B, ports, support, fibre…) | — | `exportCSV` |
| RA-F14 | 🖨️ **Imprimer** | Impression de la page (couleurs forcées, outils de filtre masqués, cartes masquées par le filtre absentes, onglet 3D masqué, tables non en cartes) | — | `window.print`, CSS `@media print`, `beforeprint/afterprint` |
| RA-F15 | 🔄 **Démo type** | Confirmation, puis état de démonstration (baie BAIE-01 Atelier & Bureaux, RT-01, B01, SW01, 7 brassages, 3 VLAN 10/20/30, 3 règles NAT) écrit au classeur | Remplace tout. | `onResetDemoClick`, `confirmResetDemo`, `getDefaultState`, `buildDefaultState` |
| RA-F16 | **Mode local** (hors Apps Script) | Tout fonctionne dans le navigateur (localStorage `rack_architect_state_v1`, `rack_architect_folder_id`), pastille « Mode Local » | Fonctions Drive/suite/3D indisponibles avec message. | `isGasEnvironment`, `BrowserCache` |
| RA-F17 | Pannes visibles au démarrage | Toute erreur JS ou promesse rejetée → bandeau « Erreur au démarrage » avec le message | — | script de tête `report` |

### B. Baies

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F18 | Choisir la baie affichée | Baie, tables Brassage/Équipements, schéma et filtres limités à cette baie ; sélection de port remise à zéro | La baie courante est mémorisée dans le contexte de page. | `onSelectRack`, `currentRackId`, `rackDevices`, `rackPatches` |
| RA-F19 | + Baie | Baie `BAIE-NN` créée et affichée, toast « Renommez-la dans l'onglet Équipements » | — | `onAddRack` |
| RA-F20 | Renommer la baie | Nom changé partout (titre, sélecteur) | Nom vide ignoré. `rackName` (Config) = nom de la 1re baie. | `onUpdateRackName` |
| RA-F21 | Supprimer la baie | Confirmation avec nombre d'équipements, puis suppression **en cascade** : équipements de la baie, brassages et interconnexions qui les touchent | Au moins une baie doit rester (« Impossible : il faut conserver au moins une baie »). | `onDeleteRackClick`, `confirmDeleteRack` |

### C. Équipements et catalogue

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F22 | + Ajouter Bandeau / Switch | Bandeau générique `B0n` (type PATCH, 24 ports, IP « - ») en position U suivante | Code unique sur tout le site. | `onAddDevice` |
| RA-F23 | + Ajouter depuis le catalogue | Équipement créé avec code préfixé (RT routeur, B bandeau, MC convertisseur, SW switch) + n° libre, modèle « réf — désignation », ports et ports fibre du catalogue, lien `catUid` | Liste groupée par type (Switchs, Bandeaux, Routeurs/Firewalls, Convertisseurs média), triée marque puis référence (collation française numérique). | `onAddFromCatalogue`, `renderCatalogue`, `sortedCatalogue` |
| RA-F24 | Éditer un équipement (baie, position U, code court, type, modèle, nb ports, IP management, ports fibre) | Mise à jour + rendu + enregistrement | Types : ROUTER, PATCH, SWITCH, CONVERTER. **Ports fibre = les derniers ports** (ex. 24 dont 2 fibre = 23–24) ; plage affichée. Saisie du modèle : auto-complétion par type sur réf. produit ou réf. 2 ; une réf. exacte remplit type, ports, fibre et `catUid` ; modèle qui ne contient plus la réf. → lien catalogue retiré. **Renommer le code** propage le nouveau code aux brassages (étiquette `<bandeau>-Pnn` recalculée) et aux interconnexions. | `onUpdateDevice`, `renderDeviceTable` |
| RA-F25 | Supprimer un équipement | Retiré | Les brassages/interconnexions qui le citent restent (signalés par le contrôle F45). | `onDeleteDevice` |
| RA-F26 | Catalogue de références : ajouter / éditer / supprimer une référence (réf. produit, réf. 2 réglementaire/commande, marque, désignation, config des ports, type, ports, fibre, notes) | Table triée ; datalists de modèles par type mises à jour | — | `onAddCatalogue`, `onUpdateCatalogue`, `onDeleteCatalogue`, `renderCatalogue` |
| RA-F27 | **Config des ports** parsée | Ports et ports fibre recalculés depuis la config (ex. `24 x RJ45 1G PoE Class4; 4 x SFP+ 10G`) et **propagés aux équipements liés** ; chaque port reçoit un libellé (« RJ45 1G PoE », « SFP+ 10G monomode »…) | Groupes `n x TYPE reste` avec TYPE ∈ RJ45, SFP+, SFP28, SFP, QSFP+, QSFP28, SC, LC, ST, FC ; débit `n G|M`, PoE, mono/multimode ; RJ45 d'abord puis fibre. Libellé utilisé seulement si totaux cohérents avec l'équipement ; sinon « RJ45 », « SFP / SFP+ » ou « Traversée fibre » (bandeau). | `parseLayout`, `layoutCatalogue`, `portInfo`, `normalizeState` |
| RA-F28 | Catalogue par défaut et migrations | Catalogue amorcé si vide : HPE Aruba JL725B, R8Q72A, TP-Link MC210CS, Siemens SCALANCE XB005/XB008/XB205-3/XB205-3LD/XB208/XB213-3/XB216/XC206-2 (ST, SC, SFP)/XC208/XC208G/XC216/XC224… | Graine `catSeed` : les références ajoutées dans une version ultérieure (`since`) sont injectées une fois ; l'ancienne entrée `cat_1` « Switch couche 3… » est remplacée. Rattachement automatique `catUid` d'un équipement par préfixe réf./réf. 2 du modèle, à type égal. | `getDefaultCatalogue` (page), `getDefaultCatalogue_` (serveur), `normalizeState` |
| RA-F29 | **⤵ Catalogue commun** (lecteur `rack-catalogue`) | Modale : fichier lu et date, chaque modèle publié avec statut : ✓ déjà là (même id ou `refCommun`), case décochée « même réf. que… » (signalé), case cochée « nouveau » ; anomalies (fichiers ignorés, modèles sans id/type/réf.) ; « ➕ Ajouter » ajoute les cochés au catalogue de ce site avec `refCommun = id publié` | Lecture de `Bibliotheques/RackArchitect/` : fichier en vigueur = plus récent conforme et lisible (jour, heure, rang -n) ; contrat `module=rack-catalogue`, `schema=1`, `moduleVersion 1.x`. Le catalogue du site reste maître : rien n'est remplacé ni supprimé ; jamais deux fois le même modèle. Aucun ID Drive rendu. Racine AutoPilot non réglée : message clair. | `apiCatalogueCommun`, `catalogueEnVigueur_`, `lireCatalogueCommun_`, `dossierCatalogueCommun_`, `entierCatalogue_` ; page `RA_CATCOM.ouvrir/lire/rendre/ajouter` |
| RA-F30 | **📤 Publier le catalogue** (producteur `rack-catalogue`) | Confirmation (« c'est le catalogue enregistré qui est publié »), puis « Catalogue publié : <fichier> (n modèle(s)) » + lignes écartées ; ou « Identique au catalogue publié, rien d'écrit » | Propriétaire seulement, sous verrou. Source = **onglet Catalogue relu côté serveur** (jamais l'état de la page). Ligne écartée si uid manquant (« enregistrez le projet une fois »), réf., type ou désignation vide. id publié = `refCommun` sinon uid. Modèles triés type puis désignation. Fichier **neuf** `<AAAA-MM-JJ>_SANS-AFFAIRE_rack-catalogue_<HHmmss>[-n].json` (heure de Paris, rang -2, -3… si pris), dossier `RackArchitect` créé au besoin ; enveloppe `automatisme/v1`, `rack-catalogue` 1.0.0, schema 1, id `rcat-…`, app RackArchitect. Contenu identique au fichier en vigueur (comparaison normalisée) : rien n'est écrit. Rien de publiable : refus. | `apiPublierCatalogue`, `preparerPublication_`, `modelesPubliables_`, `cleModelesCatalogue_`, `nomPublicationCatalogue_` ; page `RA_CATCOM.publier` |
| RA-F31 | **⤵ Catalogue matériel commun** (méga-app, catalogue de PLC IO Lite) | Aperçu : nouvelles / identiques / différentes (200 lignes max par liste, compteurs), puis ajout des seules nouvelles, enregistré dans le classeur | Fichier lu = catalogue `catalogue-materiel` de `Bibliotheques/PLC-IO-Lite/` converti par `versRack` (modèles réseau seulement ; cartes et châssis d'automate exclus). Rapprochement : id publié = uid ou `refCommun`, sinon même réf. (casse ignorée). Une réf. différente n'est **jamais remplacée**. L'ajout exige l'**empreinte** de l'aperçu confirmé (fichier, révision RA, liste des nouvelles) ; changement entre-temps : refus. Écriture par `saveProjectToServer` avec révision (garde CONFLIT). Bouton injecté par `AdaptateurCatalogueRa.html`. | `CATALOGUE_COMMUN_.apiRa.apiCatalogueCommunRaApercu`, `apiCatalogueCommunRaAjouter`, `lireRack`, `classerRack`, `preparerRack` (CatalogueCommun.gs) ; couloir `api('ra', …)` (Routeur.gs) |

### D. Brassage

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F32 | + Ajouter une arrivée de câble | Ligne avec 1er bandeau et 1er actif de la baie, port suivant, étiquette `<bandeau>-Pnn`, provenance « Nouvelle prise / Équipement », couleur Bleu, VLAN 10, IP « - », Cuivre | — | `onAddPatch` |
| RA-F33 | Éditer un brassage : bandeau + port, étiquette, provenance (local / machine / prise), équipement cible + port, support, couleur, VLAN, IP | Mise à jour + rendu | Listes : bandeaux = équipements PATCH de la baie, cibles = actifs de la baie. Sélecteur de port : libellé de port, **ports occupés désactivés** avec la raison (« occupé : brassage X / interco Y »), « hors limites » si invalide. Étiquette recalculée quand bandeau/port change. **Support déduit du port** (fibre si port fibre) et module optique pré-rempli par le libellé du port. Fibre : type OS2/OM3/OM4/OM5, connecteurs bandeau et cible LC/UPC, SC/UPC, SC/APC, LC/APC, MPO, module optique. Couleurs : Bleu, Jaune, Rouge, Vert, Gris. IP invalide signalée visuellement. | `onUpdatePatch`, `inferMedium`, `portSelectHtml`, `portUsage`, `renderPatchTable`, `getFiberDetailsSummary` |
| RA-F34 | Supprimer un brassage | Retiré | — | `onDeletePatch` |
| RA-F35 | Filtrer la table de brassage | Filtre sur étiquette, provenance, IP, VLAN, bandeau, cible, support | — | `renderPatchTable` |
| RA-F36 | **Glisser-déposer port à port** sur la baie | Bandeau → actif (ou l'inverse) : brassage créé (provenance « À renseigner ») ; port de départ déjà brassé : son cordon est **déplacé** ; toast avec « ↶ Annuler » (8 s) | Refus avec message : même équipement ; deux bandeaux ; deux actifs (« utilisez l'onglet 5 ») ; déjà brassés ensemble ; port d'arrivée occupé (« rien n'est écrasé ») ; port de départ pris par une interco. Survol vert/rouge, trait pointillé. Annulation refusée si les brassages ont changé depuis. Un glisser ne déclenche pas le clic. | `initPortDrag`, `planPortDrop`, `movePortDrag`, `endPortDrag`, `drawDragLine`, `showUndoToast`, `portAt` |

### E. Visualisation de la baie et traçage

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F37 | Vue baie 19" | Un bloc par équipement (badge position U, code, modèle, IP), grille de ports : LED, couleur du câble, ∞ pour fibre, marque d'interconnexion, info-bulle (port, libellé, baie/équipement distant) | Ordre = ordre des équipements de la baie. | `renderRackVisual` |
| RA-F38 | Calque des cordons | Chaque brassage dessiné en SVG (couloir à droite, couleur du câble, pointillés si fibre, extrémités), cordon sélectionné en avant, autres estompés ; clic sur un cordon = sélection ; 🔌 Câbles ON/OFF | Redessiné au redimensionnement. Ne montre que les brassages qui passent les filtres. | `renderRackCablesOverlay`, `onToggleRackCables` |
| RA-F39 | Cliquer un port (souris ou clavier Entrée/Espace) | **Inspecteur de continuité** : équipement, port, support ; si brassé : origine terrain, étiquette, bandeau/port, cible/port, VLAN, IP, détails fibre, règle(s) NAT actives vers cette IP, interconnexion inter-baies éventuelle | — | `onSelectPort`, `renderInspector`, `findPatchForPort`, `interHtml` |
| RA-F40 | Filtres des liaisons | Recherche (câble, port, VLAN, IP, support, module), équipement, support, mode « lien sélectionné seul » ; résumé « n / N liaison(s) affichée(s) » + liaison sélectionnée + liaisons incomplètes ; « Effacer la sélection » | S'applique au calque et au schéma visuel. | `linkMatches`, `populateLinkDevices`, `updateLinkSummary`, `refreshLinkViews`, `clearLinkSelection` |
| RA-F41 | Onglet 2 « Schéma visuel des câbles » | Une carte par cordon de la baie : Terrain/Provenance → bandeau/port → équipement/port → IP, avec badge support (cuivre RJ45 / fibre type et connecteurs), VLAN (nom), NAT WAN éventuel ; carte cliquable = sélection | Cartes filtrées ; message si rien ne correspond. | `renderVisualCordMap` (et sa surcouche) |

### F. Routeur, VLAN, NAT

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F42 | Configurer le WAN | Nom du routeur, port WAN, IP WAN publique, passerelle amont | Valeurs par défaut RT-01 / WAN1 / 203.0.113.45 / 203.0.113.1 à la lecture. | `onUpdateRouterConfig`, `renderRouterTab` |
| RA-F43 | Gérer les **VLAN** (plan d'adressage) : + VLAN, éditer ID, nom réseau, passerelle routeur (forme `IP/préfixe`), port routeur, supprimer | Table à jour | Défaut d'un nouveau VLAN : 40, « Nouveau Réseau », 192.168.40.254/24, LAN4. La passerelle `IP/préfixe` définit le sous-réseau dans la 3D. `refSuite` conservé si repris de la suite. | `onAddVlan`, `onUpdateVlan`, `onDeleteVlan` |
| RA-F44 | Gérer les **redirections NAT** : ajouter, cocher actif, description, protocole, port externe, IP interne, port interne, supprimer | Table à jour ; IP invalide signalée | Défaut : TCP 8080 → 192.168.20.10:80. | `onAddNat`, `onUpdateNat`, `onDeleteNat` |

### G. Interconnexions inter-baies

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F45 | + Ajouter / éditer / supprimer une interconnexion (étiquette `LK-nn`, extrémité A équipement+port, extrémité B équipement+port, support, fibre et connecteurs A/B, module, couleur, notes) | Table + résumé « n interconnexion(s) — BAIE-A ⇄ BAIE-B : k » | A proposé dans la baie courante, B dans une autre. Équipements groupés par baie ; ports occupés désactivés ; support déduit du port. | `onAddInterLink`, `onUpdateInterLink`, `onDeleteInterLink`, `renderInterTab` |

### H. Contrôle de cohérence

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F46 | **Bandeau de validation** recalculé à chaque rendu | « ⚠️ n anomalie(s) » avec la liste, ou « ✅ Architecture validée » | Règles : ports fibre entier entre 0 et nb ports ; port de bandeau câblé deux fois ; port de switch recevant deux câbles ; IP de brassage invalide ou en double ; équipement absent ou de type incompatible (bandeau = PATCH, cible ≠ PATCH) ; port hors limites ; support incompatible avec le port (fibre/cuivre) ; module optique manquant sur fibre ; NAT actif : port externe+protocole en double, IP interne invalide ; code équipement en double (unique sur le site) ; interconnexion : équipement absent, port hors limites, support incompatible, port déjà pris par une autre interco ou par le brassage, deux extrémités dans la même baie (« utilisez le brassage »), module optique manquant. | `validateState`, `validateIPv4`, `isFiberPort`, `renderValidationBanner` |
| RA-F47 | Interface adaptative | Champs auto-dimensionnés, textes longs en zones multi-lignes (Entrée valide), tables passées en « cartes » si trop larges, police 16 px sur mobile | — | `fitFields`, `convertTextInputs`, `fitOne`, `adaptTables`, `autoH` |

### I. Reprise depuis la suite (site AutoPilot)

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F48 | ⤵ Depuis la suite (site) : lister les sites | Liste « nom · date » des vues `site-*.json` de `Bibliotheques/` ; sélection automatique s'il n'y en a qu'une | Nom = facette `nom` de l'objet `usine`, sinon l'id. Aucun ID Drive rendu. Racine non réglée : message. | `apiSitesSuite`, `dossierBibliotheques_`, `objetsSuite_`, `cleSuite_`, `valeurSuite_` |
| RA-F49 | **Aperçu** des propositions (rien n'est écrit) | Site, « n déjà repris », trois groupes cochables : Réseaux → VLAN ; Lignes → bâtiments 3D ; Automates et stations → nœuds 3D (type PLC / RIO) avec IP et bâtiment cible ; anomalies (réseau sans nom ni n°, ligne sans nom, objet sans nom : ignorés) | Fichier désigné par son **nom exact** (`site-<…>.json`), contrat `autopilot-projet` schema 1. Statuts : **nouveau** (coché) ; **présent** (décoché : même n° de VLAN, même nom, ou même IP, sans `refSuite` → on posera seulement `refSuite`, jamais de doublon) ; **écart** (décoché : nœud déjà repris dont l'IP a changé dans AutoArchi). Déjà repris (même `refSuite`, même IP) : compté, non proposé. Valeurs prises de préférence dans les facettes AutoArchi (réseau, IP) et PLC-IO-Lite (nom, ligne). Ligne d'une station = sa ligne, sinon celle de son automate. | `apiPropositionsSuite`, `lireVueSite_`, `planSuite_`, `ligneSuite_`, `lireContextePage_` ; page `RA_SUITE.ouvrir/apercu/rendreApercu` |
| RA-F50 | **Appliquer** les cases cochées | VLAN ajoutés à l'état ; bâtiments et nœuds ajoutés à la couche 3D ; bilan « Repris : n VLAN, n bâtiment(s), n nœud(s) ; n rapproché(s) ; n IP mise(s) à jour » | Le serveur **recalcule** les propositions ; les cases ne font que choisir. Même gardes que 💾 (révision, forme, vidage). Bâtiment créé : id `SU-<ref>`, code `B0n`, 22×16×7, 1 niveau, couleur #0ea5e9, première place libre en grille. Nœud : bâtiment de sa ligne (par `refSuite`, sinon par nom), sinon bâtiment « Repris de la suite » créé au besoin. Écriture : état puis couche 3D ; si la couche échoue : réponse « partielle » (VLAN enregistrés, bâtiments/nœuds non, relancer). Interdit si un 💾 ou un envoi 3D est en vol. | `apiAppliquerSuite`, `positionLibreSuite_`, `idUniqueSuite_`, `sanitizeLayer3D_`, `ecrireCouche3D_` ; page `RA_SUITE.appliquer` |
| RA-F51 | ↶ Annuler la dernière reprise | État et couche d'avant réécrits par les chemins habituels | Instantané pris avant « Appliquer » ; une seule annulation ; impossible après une reprise partielle. | `RA_SUITE.annuler` |

### J. Vue 3D NetMap (onglet 6 et page autonome)

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| RA-F52 | Ouvrir l'onglet Vue 3D | Chargement paresseux à la 1re ouverture : HTML NetMap3D (avec Lib_Styles et Lib_Three) + couche 3D + révision 3D, affichés dans un cadre `srcdoc` | Fichiers 3D facultatifs (les trois ensemble) : absents → « Vue 3D indisponible ». Hors Apps Script : message. | `loadNetMap3D`, `include_`, `readLayer3D_`, `revision3D_` ; page `RA_NETMAP.show` |
| RA-F53 | **Une seule base** : la 3D suit RackArchitect | Toute modification RA se reflète dans la 3D (tout de suite si visible, sinon au prochain affichage) ; ↻ Actualiser | Correspondance : VLAN RA → `RA-VLAN-*` (CIDR déduit de la passerelle, /24 par défaut ; couleur de palette ; port routeur en description) ; baies → armoires `RA-RACK-*` (42U, alignées) ; équipements non PATCH → nœuds `RA-DEV-*` (ROUTER→Switch L3, SWITCH/CONVERTER→Switch L2 ; VLAN déduit de l'IP) ; **brassage avec IP → terminal `RA-PAT-*`** (type deviné de la provenance : automate, IHM, caméra, variateur, SCADA, pare-feu, passerelle, RIO, switch, sinon poste IT) relié à son switch (`RA-PATL-*`), sauf si l'IP est déjà celle d'un équipement de baie ; interconnexions → liens `RA-LNK-*`. VLAN 3D dont le n° existe dans RA : ignoré. | `RaBridge.build`, `guessType`, `vlanCidr`, `raEntity` ; page `RA_NETMAP.raChanged/refresh` |
| RA-F54 | **Champs verrouillés** | Inspecteur : bandeau « 🔒 Vient de RackArchitect (onglet …) » ; champs nom, IP, VLAN, baie (et bâtiment d'un équipement), suppression grisés ; modification forcée annulée avec toast ; suppression refusée « à supprimer dans l'onglet … » | Ici on ne change que position, type 3D, couleur, notes. | `RaBridge.decorateInspector`, `lockedChanges`, `refuseDelete` |
| RA-F55 | Enregistrer la **couche 3D** | Envoi 1,2 s après la dernière modification ; pastille « Vue 3D sauvegardée à … » | Couche = tout ce qui est né en 3D + pour les entités RA **seulement l'habillage qui diffère du défaut** (nom gardé pour lisibilité, ignoré à la relecture). Contrôle serveur : 5 listes, ≤ 5 000 lignes chacune, id obligatoire ≤ 120 car. et unique, textes ≤ 500 car., nombres finis. Révision 3D distincte (propriété par classeur) : CONFLIT géré comme F07 (recharger / garder). Aucune écriture dans les onglets RA. | `saveNetMap3DLayer`, `sanitizeLayer3D_`, `ecrireCouche3D_`, `writeObjectsToSheet_`, `RaBridge.extract/save` ; page `RA_NETMAP.saveLayer/send/recharger/garder/remplacerCouche` |
| RA-F56 | ⛶ Plein écran | Onglet 3D en plein écran ; Échap ou « ✕ Quitter » | — | `RA_NETMAP.toggleFull`, `exitFull` |
| RA-F57 | KPI d'en-tête | Bâtiments, baies, VLAN, nœuds IP, à localiser (clic → Tampon), anomalies IP (clic → Audit) | — | `UIController.updateHeaderKpisAndFilterDropdowns` |
| RA-F58 | Scène 3D | Bâtiments translucides avec arêtes, dalles et **étages**, étiquette ; armoires (niveau, position locale) ; nœuds avec **forme par type** (PLC, Switch L2/L3, SCADA, IHM, RIO, variateur, passerelle IIoT, pare-feu, caméra, poste IT) empilés dans leur armoire/bâtiment ; plateforme « Tampon » pour les non localisés ; liens en arcs ; anneau de sélection tournant ; sphères d'anomalie pulsées ; étiquettes HTML flottantes | Caméra : clic gauche orbite/sélection, clic droit panoramique, molette zoom, tactile ; « Vue globale ». | `Scene3D.init`, `rebuildScene`, `computeSpatialCoordinates`, `createNodeMesh`, `createFloatingLabel`, `updateLabelsProjection`, `animate`, `resetCamera`, `focusOnWorldPosition`, `bindInteractionEvents` |
| RA-F59 | Filtres « Rayons-X » | Filtre VLAN, bâtiment, type d'équipement, recherche (IP, nom, MAC, VLAN), « Anomalies » seules, réinitialiser ; éléments hors filtre estompés | — | `UIController.applyFilters`, `toggleAnomalyFilter`, `resetFilters`, `Scene3D.doesNodeMatchFilter` |
| RA-F60 | Coloration et affichage | Couleur par VLAN, par type ou par statut d'audit ; légende dynamique ; Labels IP on/off ; Liens on/off | — | `Scene3D.setColorMode`, `toggleLabels`, `toggleLinks`, `UIController.renderLegend` |
| RA-F61 | Panneau gauche | **Tampon IA** (non localisés, affectation directe par liste, bouton « placer », placement en lot) ; **Bât & Baies** (arbre bâtiment → armoires, niveau, U, position) ; **VLANs** (CIDR, passerelle, hôtes utilisés / total et %, filtrer la 3D sur ce VLAN) ; **Nœuds IP** (liste) ; **Audit IP** (anomalies cliquables, ou « Aucune anomalie ») | — | `UIController.renderLeftPanel`, `switchLeftTab` |
| RA-F62 | Sélectionner une entité (clic 3D, liste, matrice) | Inspecteur à droite, caméra centrée si demandé | — | `selectEntity`, `onEntityClickedIn3D`, `handleCanvasClick`, `renderInspector` |
| RA-F63 | Inspecteur **nœud** | Nom (tag), catégorie, IP, VLAN, MAC, armoire, bâtiment, liens (liste, suppression, **ajout d'un lien** vers un autre nœud avec protocole PROFINET / MODBUS_TCP / OPC_UA / TRUNK), notes ; correction automatique d'IP ; suppression | Choisir une armoire pose aussi le bâtiment de l'armoire. Supprimer un nœud supprime ses liens. | `updateNodeField`, `updateNodeCabinet`, `addLinkFromInspector`, `deleteLink`, `deleteEntity` |
| RA-F64 | Inspecteur **bâtiment** / **armoire** / **VLAN** | Bâtiment : nom, code, couleur, X, Z, largeur, profondeur, hauteur, niveaux. Armoire : nom, bâtiment hôte, niveau, X/Z local (unités U affichées). VLAN : n° 802.1Q, couleur, nom, CIDR, passerelle | Supprimer un bâtiment détache ses armoires et nœuds ; supprimer une armoire détache ses nœuds ; supprimer un VLAN détache ses nœuds. | `updateBuildingField`, `updateCabinetField`, `updateVlanField`, `deleteEntity` |
| RA-F65 | Créations rapides | Bâtiment (22×16×7, 1 niveau), coffret/baie (24U, 1er bâtiment), VLAN (n° 50+10k, 192.168.n.0/24, passerelle .1), équipement (PLC, **IP suivante libre** du 1er VLAN, au Tampon) | — | `createNewBuilding`, `createNewCabinet`, `createNewVlan`, `createNewNode` |
| RA-F66 | **Placement rapide** | Bannière « Mode placement rapide » ; clic sur une armoire ou un bâtiment en 3D affecte le nœud ; Échap annule. Affectation directe par liste ; « Placer TOUT le tampon dans… » | Clic en mode placement : armoires et bâtiments prioritaires. | `startPlacementMode`, `cancelPlacementMode`, `quickAssignNodeLocation`, `batchPlaceAllLimbo` |
| RA-F67 | **Audit IP déterministe** | Statut par nœud (erreur, à vérifier, conforme) et liste d'anomalies | INVALID_IP (erreur) ; NO_IP (info : équipement de baie RA sans IP = non administrable) ; IP_CONFLICT (erreur, IP en double) ; MISSING_VLAN (avertissement) ; SUBNET_MISMATCH (erreur : IP hors CIDR du VLAN) ; GATEWAY_CONFLICT (erreur : IP = passerelle, sauf Switch L3, pare-feu, passerelle IIoT) ; UNPLACED_NODE (avertissement : ni armoire ni bâtiment valide) ; ORPHAN_LINK (avertissement). | `CoreEngine.auditState`, `isValidIp`, `isValidCidr`, `parseCidr`, `isIpInSubnet`, `ipToLong`, `longToIp` |
| RA-F68 | Correction automatique d'IP | IP remplacée par la **première libre** du VLAN (à partir de réseau+10, hors passerelle et IP prises), VLAN posé (1er VLAN si aucun) | Refusé sur un nœud RA (verrou). | `autoFixNodeIp`, `CoreEngine.getNextAvailableIp` |
| RA-F69 | **Plan IP complet** (matrice) | Table : statut, équipement, type, IPv4, VLAN & CIDR, plage utilisable, bâtiment 3D, baie/coffret, action « localiser » (sélection + caméra) ; bouton export CSV | — | `openTableModal`, `closeTableModal` |
| RA-F70 | Export CSV du plan IP audité | `Plan_Adressage_IP_3D_Audit_<jour local>.csv` (BOM, `;`) : ID, nom, type, IPv4, MAC, VLAN ID, nom VLAN, CIDR, masque, passerelle, bâtiment (« NON LOCALISÉ (Zone Tampon) »), armoire (« Hors Coffret »), statut (ERREUR_CRITIQUE / A_VERIFIER / CONFORME), détails anomalies, notes | — | `IOAdapter.exportCSV` |
| RA-F71 | Export JSON 3D | `netmap3d_ot_plan_<jour local>.json` (état 3D complet) | — | `IOAdapter.exportJSONFile` |
| RA-F72 | **Assistant IA & import JSON** | Étape 1 : prompt système (schéma buildings/cabinets/vlans/nodes/links, types autorisés, localisation null si inconnue) à copier ; étape 2 : coller le JSON (ou fichier .json, ou exemple « ajout IA »), mode **Fusionner** (upsert par id, id généré si absent) ou **Remplacement total** ; retours « Fusion IA réussie : +n… » ; bascule sur le Tampon s'il y a des non localisés | Clôtures ```json retirées. Erreur de syntaxe affichée. En mode RA, les entités RA restent pilotées par RA (verrous à la sauvegarde). | `IOAdapter.getAiSystemPrompt`, `copyAiPrompt`, `loadSampleAiSnippet`, `ingestJsonData`, `ingestJsonFromTextarea`, `handleFileUpload` ; `openAiModal`, `closeAiModal` |
| RA-F73 | Démo 3D | Page autonome : usine de démonstration (4 bâtiments, 7 armoires, VLAN, nœuds, liens) | **Désactivée dans RackArchitect** (« la vue 3D montre la base partagée »). | `UIController.confirmResetDemo`, `IOAdapter.getDefaultDemoState` |
| RA-F74 | NetMap **autonome** | Hors RackArchitect, la 3D vit dans le navigateur (localStorage `netmap3d_ot_state_v1`) | — | `IOAdapter.loadState/saveState`, `RaBridge.active` |
| RA-F75 | Origine « suite » visible | Inspecteur d'un bâtiment ou nœud repris : « ⤵ Repris de la suite (réf. …) » | — | `RaBridge.decorateInspector` |

## RA-4. Données

**Propriétés du script** (dans la méga-app, rangées par module via `PROPS_('RA')` ; anciennes clés reconnues `RACK_ARCHITECT_*`, `RA_*`) :
- `RACK_ARCHITECT_FOLDER_ID` (dossier de travail), `RACK_ARCHITECT_SHEET_ID` (classeur mémorisé), `AUTOPILOT_RACINE_ID` (racine commune, même valeur que les autres apps), `RA_PROPRIETAIRE` (facultatif), `RA_REV3D_<id classeur>` (révision de la couche 3D).

**Navigateur** : `rack_architect_state_v1` (dernier état), `rack_architect_folder_id` (mode local), `netmap3d_ot_state_v1` (3D autonome).

**Classeur `RackArchitect_Database`** (toutes cellules au format texte ; en-tête ligne 1) :

| Onglet | Colonnes |
|---|---|
| Config | Clé / Valeur : rackName, routerName, routerWanPort, routerWanIp, routerWanGw, catSeed, updatedAt (= révision) |
| Equipements | UID, Position U, Code ID, Type, Modèle, Nb Ports, IP Management, Ports Fibre, Baie (UID), Réf. catalogue (UID) |
| Brassage | UID, Bandeau, Port Bandeau, Étiquette, Provenance, Cible, Port Cible, Couleur, VLAN, IP Équipement, Support, Type Fibre, Connecteur Bandeau, Connecteur Cible, Module Optique |
| VLANs | UID, ID VLAN, Nom Réseau, Passerelle, Port Routeur, Réf. suite |
| NAT | UID, Actif, Description, Protocole, Port Externe, IP Interne, Port Interne |
| Catalogue | UID, Réf. produit, Réf. 2, Marque, Désignation, Type, Nb Ports, Ports Fibre, Notes, Config des ports, Réf. commun |
| Baies | UID, Nom de la baie |
| Interconnexions | UID, Étiquette, Équip. A, Port A, Équip. B, Port B, Support, Couleur, Type Fibre, Connecteur A, Connecteur B, Module Optique, Notes |
| Batiments3D | UID, Nom, Code, X, Z, Largeur, Profondeur, Hauteur, Niveaux, Couleur, Réf. suite |
| Armoires3D | UID, Nom, Bâtiment (UID), Niveau, X local, Z local, Unités U |
| Noeuds3D | UID, Nom, Type, IP, MAC, VLAN (UID), Bâtiment (UID), Armoire (UID), Notes, Réf. suite |
| VLANs3D | UID, N° VLAN, Nom, CIDR, Passerelle, Couleur, Description |
| Liens3D | UID, Source (UID), Cible (UID), Protocole, Libellé |

Règles de relecture : lignes sans code (équipement), sans bandeau (brassage), sans ID ni nom (VLAN), etc. ignorées ; valeurs par défaut (ports 24, port 1, couleur Bleu/Gris, Cuivre, OS2, LC/UPC, NAT 80) ; équipement d'une baie inconnue rangé dans la 1re baie ; onglet Baies vide → baie `rack_1` (migration) ; catalogue vide → catalogue par défaut ; cellule datée rendue en `AAAA-MM-JJ` ; colonnes ajoutées en dernier (Réf. suite, Réf. commun) tolérées absentes.

**État de page (`APP_STATE`)** : `{ rackName, racks[{uid,name}], devices[{uid,rackId,id,uPos,type,model,ports,ip,fiberPorts,catUid}], patches[…], vlans[{uid,id,name,gateway,routerPort,refSuite}], natRules[…], interLinks[…], catalogue[{uid,ref,regRef,brand,desig,type,ports,fiberPorts,notes,layout,refCommun,since?}], router{name,wanPort,wanIp,wanGw}, catSeed }`. UID page : `<préfixe>_<7 car. aléatoires>` ; serveur : `<préfixe>_<8 car. UUID>`.

**Drive** :
- `<dossier de travail>/RackArchitect_Database` (Sheets), `<dossier de travail>/Backups_JSON/<baie>_Backup_<yyyy-MM-dd_HH-mm>.json` (état + `layer3d`).
- Lu : `<AutoPilot>/Bibliotheques/site-<usi>.json` (contrat `autopilot-projet-v1`, module `autopilot-projet`, schema 1).
- Écrit/lu : `<AutoPilot>/Bibliotheques/RackArchitect/<AAAA-MM-JJ>_SANS-AFFAIRE_rack-catalogue_<HHmmss>[-n].json` (contrat `rack-catalogue-v1` : enveloppe `fmt automatisme/v1`, `module rack-catalogue`, `moduleVersion 1.0.0`, `schema 1`, `data.modeles[{id,type,ref,ref2?,marque?,designation,ports,fiberPorts,ports_config?,notes?}]`).
- Lu (méga-app) : `<AutoPilot>/Bibliotheques/PLC-IO-Lite/<jour>_SANS-AFFAIRE_catalogue-materiel_<HHmmss>[-n].json` via `ATELIER_.catalogueCommun()` + `convertisseur.versRack`.
- Mode basculé B5 : `reseau.json` du site (voir RA-5).

## RA-5. Échanges avec les autres modules et le référentiel

- **Vue de site** (`site-<usi>.json`, calculée par AutoArchi, AutoControl, AutoProcess, PLC IO Lite via `recalculerVueSite`) : RA en est **lecteur** (F48–F51). Objets repris : `reseau` → VLAN, `ligne` → bâtiment 3D, `automate` → nœud PLC, `station` → nœud RIO ; chaque élément repris porte `refSuite` = id de l'objet. RA ne publie pas dans la vue de site.
- **Catalogue `rack-catalogue`** : RA est **producteur** (F30) et lecteur (F29). AutoArchi le lit pour le modèle de ses switchs/passerelles (`apiCatalogueRack`), en **repli** du catalogue commun (CAT-3-AA, `CATALOGUE_COMMUN_.catalogueAa`) ; les modèles rack-catalogue absents du commun sont gardés pour résoudre les `refCatalogue` existants.
- **Catalogue matériel commun** (PLC IO Lite, écrivain unique) : RA lecteur par le couloir `api('ra', 'apiCatalogueCommunRa…')` (F31).
- **Référentiel / vision (méga-app, Vision.gs)** :
  - *Branches* après l'original (`VISION_.brancher`) sur `saveProjectToServer`, `saveNetMap3DLayer`, `apiAppliquerSuite` (miroir `NAV_.refleterRA` : l'état enregistré est relu et reflété dans l'affaire qui porte ses objets), `loadProjectFromServer`, `loadNetMap3D` (lecture vérifiée, écarts listés « resynchronisation »), `configureDriveFolder`.
  - *Gardes* avant : `configureDriveFolder` refusé si RA est basculé ou si `MEGA:B5` est illisible (« éteindre d'abord ») ; écritures RA refusées si RA n'est **pas** basculé et que le miroir écrirait dans une affaire (lecture seule), sinon préchargement.
  - *Coutures* (`VISION_.remplacer`) en mode **basculé B5** : `getOrCreateSpreadsheetInFolder_`, `writeStateToSheets_`, `ecrireCouche3D_` sont remplacées : RA lit et écrit le **réseau du site** (`reseau.json`, classeur en mémoire) ; marque `_origine.ra.gel` respectée même non basculé.
  - Adaptateur de vision RA (fonctions pures) : conversion classeur ↔ référentiel, rapprochement appareil AA/RA (IP, nom, alias), provenance `ra`, écarts gardés dans `_origine.ra`.
  - Écran « Réseau » (Reseau.gs) : affiche le réseau du site d'affaire en affaire, masque ce qui a été supprimé dans RA, montre les règles NAT de RA (`_origine.ra`).
  - Barre « Fiche commune » (`AdaptateurClic.html`) injectée dans la page RA.
- **Avis de page** : le crochet R-fix6 complète le `timestamp` rendu par `saveProjectToServer` / `saveNetMap3DLayer` (avis d'arrêt).

## RA-6. Fonctions éditeur

| Fonction | Rôle | Décision proposée |
|---|---|---|
| `DIAG_REGLAGES` | Propriétaire reconnu ?, dossier de travail (nom, corbeille), dossier AutoPilot (réglé, signature) ; aucun ID | **Conserver** (diagnostic de réglage, utile au support) ; en refonte, exposer aussi dans un écran Réglages |
| `DIAG_CATALOGUE_COMMUN` | Ce qui serait publié, lignes écartées, fichier en vigueur, identique ou non | **Conserver** (lecture seule) ou intégrer en « aperçu de publication » |
| `verifierFichiers` | Contrôle de collage des 4 fichiers HTML (`index`, `NetMap3D`, `Lib_Styles`, `Lib_Three`) via `COLLAGE_` | **Migration** : propre au collage manuel dans l'éditeur ; remplacé par le build/déploiement de la refonte |
| `doGet` | Page `index` (titre « RackArchitect & NetMap Pro - Cloud Apps Script ») | Remplacé par le routeur de la refonte |
| Bloc `COLLAGE_` | Contrôle commun de collage | **Migration** (outil de livraison, pas une fonctionnalité) |

## RA-7. Points de vigilance

1. **Deux catalogues communs distincts** : `rack-catalogue` (RA producteur, AA lecteur en repli) et `catalogue-materiel` (PLC IO Lite écrivain). Ne pas fusionner sans règle zéro perte ; garder `refCommun` et l'empreinte d'aperçu.
2. **Révisions** : état (Config.updatedAt) et couche 3D (propriété par classeur) sont versionnés séparément ; les conflits doivent garder leurs deux issues et le refus « VIDAGE ».
3. **Écriture tout-ou-rien** par onglet, format texte forcé, Config en dernier ; reprise suite : état puis couche avec cas « partiel ». À reproduire ou à remplacer par une vraie transaction.
4. **Valeurs par défaut à la relecture** qui masquent des données : `Nb Ports` 0 ou vide → 24 ; port 0 → 1 ; NAT 0 → 80 ; `texte_` rend '' pour 0 et `false` (un VLAN « 0 » disparaîtrait). Décider en refonte.
5. **Identité des équipements = code court** (`id`), pas l'UID : brassages et interconnexions référencent le code ; le renommage propage. Unicité exigée sur tout le site (contrôle seulement, pas bloquant).
6. **Lecture qui écrit** : `ensureSheetStructure_` crée des onglets et `getOrCreateSpreadsheetInFolder_` peut déplacer le classeur dans le dossier configuré ou en créer un (sous verrou, jamais deux).
7. La 3D dérive des terminaux des **brassages avec IP** (type deviné par mots-clés) : règle implicite à documenter et tester (pas de doublon si l'IP est celle d'un équipement de baie).
8. **Verrous 3D** : liste des champs verrouillés par origine (rack: name ; dev: name, ip, vlanId, cabinetId (+bâtiment) ; pat: name, ip, vlanId ; vlan: vlanNumber, name, cidr, gateway ; link: sourceId, targetId).
9. Contrôles de cohérence côté page seulement (`validateState`) ; aucun refus serveur sur doublon d'IP/port. Le serveur ne contrôle que forme, taille, révision, vidage.
10. Sécurité : tout texte venu de fichiers passe par échappement (`escapeHtml`, `textContent`, `raAttr`/`raJs`, délégation `data-ra`) ; pas de valeur dans un `onclick`. Aucun ID Drive rendu aux non-propriétaires.
11. Mode B5 (réseau du site) : la réécriture doit choisir une seule source de vérité (classeur ou `reseau.json`) et garder la marque de gel.
12. Bibliothèques lourdes embarquées (three.js ~600 Ko, polices ~345 Ko) : prévoir chargement paresseux de la 3D.
13. Horodatages : nom de fichier catalogue en heure de Paris ; archives en fuseau du script ; dates de page en jour local.
14. `doGet` et la signature `verifierFichiers` portent deux titres différents ; commentaire « cinq fichiers » pour quatre listés.

---

# PARTIE 2 : AutoCarte (préfixe CA)

## CA-1. Rôle et utilisateurs

- **Rôle** : **carte numérique de l'usine, en lecture seule** : affiche la vue consolidée d'un site (`Bibliotheques/site-<usi>.json`, déjà calculée par les autres apps après chaque publication) en carte zoomable usine → zones → lignes → automates → stations/équipements, avec réseaux, anomalies et « ce que dit chaque app ». Module facultatif **Bilan du site** : croise ce que les apps ont publié et liste les écarts.
- **N'écrit rien sur le Drive.** Seule écriture : la propriété `AUTOPILOT_RACINE_ID`.
- **Utilisateurs** : techniciens et automaticiens sur le terrain (tablette, téléphone : gestes tactiles, mode plein soleil, liens QR/NFC), chef de projet (bilan imprimable). Réglage par le propriétaire (ou par quiconque au tout premier lancement).

## CA-2. Écrans et vues

```
AutoCarte (page Carte ; ?usine=usi-…, ?o=<objet>, ?vue=bilan)
├── Écran d'état (plein écran) : « Lecture du Drive… », erreurs + actions (Réessayer, ⚙ Changer de dossier, Voir la démo), formulaire de réglage du dossier AutoPilot
├── Barre : marque + version, sélecteur de site (si ≥ 2), recherche « Repère, nom, IP, modèle… » + résultats, ⓘ Sources et anomalies, ✔ Bilan du site (si module présent), ☀ Plein soleil
├── Fil d'Ariane (niveau courant, cliquable)
├── Carte (monde zoomable) : blocs usine / zones / lignes / lots / automates / groupes / feuilles (stations, équipements)
├── Calques (puces) : À voir, un par réseau, un par famille
├── Fiche (panneau latéral, en bas sur mobile) : identité, réseaux, contenu, facettes par app, actions ◎ Centrer, 🔗 Lien direct (QR / NFC)
├── Bandeau « Démo · données fictives » ; bandeau d'avertissements serveur
└── Zoom : +, −, ⤢ Tout voir

Bilan du site (page Bilan, ?vue=bilan)
├── En-tête : titre « Bilan · <site> », 🗺 Carte, 🖨 Imprimer, sélecteur de site, filtre texte
├── Verdict (À corriger / À regarder / Rien à signaler) + sous-titre (objets relus, âge de la vue, coupure)
├── Puces de gravité (compteurs, bascule) : À corriger, À regarder, Pour information
├── Liste des constats (titre, détail, objets → carte, « À corriger dans … » / « À publier depuis … »)
├── « Ce que la vue a relu » : table App / Publication / Date
└── Note de limite + version
```

## CA-3. Fonctionnalités

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| CA-F01 | Ouvrir la page (paramètres facultatifs) | Page Carte, ou Bilan si `?vue=bilan` et module présent ; boot JSON injecté (version, usine, objet, URL, bilan) | `usine` filtré `^usi-[A-Za-z0-9]{1,60}$`, `o` filtré `^[A-Za-z0-9:_.\-]{1,160}$`. Bouton/route Bilan seulement si le script `BilanCalcul` **et** la page `Bilan` sont présents. Page Carte absente : message lisible (pas l'exception brute). | `doGet`, `acFiltre_`, `acEchapper_` |
| CA-F02 | **Régler le dossier AutoPilot** depuis la page (1er lancement, ou ⓘ › ⚙ Changer de dossier) | « Contrôle du dossier… » puis démarrage, ou motif du refus | Champ URL/ID (`[-\w]{25,}`). Dossier lisible, hors corbeille, avec `Affaires`, `Archives`, `Bibliotheques` une fois chacun. **Garde** : libre tant que rien n'est réglé ; ensuite réservé au propriétaire (propriété `AC_PROPRIETAIRE` sinon propriétaire Drive du projet). Rien n'est écrit sur le Drive. | `apiRegler`, `acGardeRegler_`, `acPeutRegler_`, `acProprietaire_`, `acAdresse_` ; page `reglage` |
| CA-F03 | **Lister les sites** | Sélecteur (masqué s'il n'y a qu'un site) ; site initial = `?usine` s'il existe, sinon le 1er | Fichiers `site-usi-….json` vivants de `Bibliotheques/` (le plus ancien `Bibliotheques` vivant si plusieurs). Doublons : le plus **ancien** fichier est lu. Par site : nom (facette `nom` de l'objet usine), date de calcul, nb d'objets, cause si illisible. Retour `peutRegler`, `nonRegle`. | `apiSites`, `acBibliotheques_`, `acFichiersSites_`, `acLire_` |
| CA-F04 | **Lire la vue d'un site** | Carte construite ; avertissement texte si doublons | Taille ≤ 5 Mo (contrôlée avant et après lecture), BOM retiré, JSON valide (sinon « recalculer depuis une app »), `module = autopilot-projet`, `moduleVersion 1.x`, `schema = 1` (champ inconnu toléré). | `apiSite`, `acTexteFichier_`, `acAnalyser_`, `acControleContrat_`, `acAvertissements_` ; page `lireSite`, `avertir` |
| CA-F05 | **Construire l'arbre** de l'usine | Usine → zones → lignes → automates → groupes (Stations, puis familles d'équipements) → feuilles | Clés fusionnées par objet : facette du **propriétaire d'abord**, puis les autres (première valeur gagne). Rangements : ligne dans sa zone sinon lot « Lignes hors zone » ; automate dans sa ligne (ou `org` zone/ligne) sinon « Automates hors arbre » ; station sous son automate sinon « Stations sans automate » ; équipement sous son automate (groupe par famille `genre`) sinon « Équipements sans automate ». Familles : Automates, Stations, IHM, Serveurs, Switchs, Passerelles, Pompes, Vannes, Capteurs, Cuves, Autres (couleurs fixes). Tri naturel français ; comptes (lignes, automates, stations, éq.) cumulés. Nom : automate = repère sinon nom ; équipement = repère sinon libellé ; autres = nom. Sous-titre : CPU/modèle, IP, tête de station. | `construire`, `fusion`, `noeud`, `nomDe`, `sousDe`, `compte`, `chemin` |
| CA-F06 | **Carte zoomable à zoom sémantique** | Chaque niveau s'ouvre quand il dépasse un seuil à l'écran (zone/ligne/lot 250 px, automate 215 px) ; blocs fermés résumés (nom, compte, pastille) ; rendu paresseux (enfants créés à l'ouverture, hors écran ignorés) ; grille de fond | Mise en page calculée du bas vers le haut, largeur choisie la plus compacte proche du format de l'écran (paysage). | `disposer`, `absolu`, `fabriquer`, `ouvrirEnfants`, `niveau`, `appliquer`, `planifier` |
| CA-F07 | **Naviguer** | Glisser = déplacer ; pincer = zoomer ; molette = zoomer (plus vite avec Ctrl) ; clic sur bloc fermé ou petit = y entrer (animation) ; clic sur l'en-tête d'un bloc ouvert ou sur une feuille = fiche ; double appui = zoom ×2 ; boutons + / − / ⤢ ; clavier `+` `-` `0` (tout voir), `/` (recherche), Échap (fermer la fiche sinon remonter d'un niveau) | Bornes de zoom (½ de « tout voir » à ×4,2). Animation de durée proportionnelle à la distance. Place réservée à la fiche ouverte. | `zoomer`, `allerA`, `animer`, `zoneLibre`, `bornes`, `appui`, écouteurs `pointer*`, `wheel`, `keydown` |
| CA-F08 | **Fil d'Ariane** | Chemin du niveau qui remplit l'écran, chaque élément cliquable | Niveau déduit du foyer (centre de la zone libre). | `foyer`, `filAriane` |
| CA-F09 | **Rechercher** | Jusqu'à 40 objets (tous les mots présents dans id, nom, sous-titre, repère, libellé, modèle, CPU, tête, IP) + réseaux (nom, sous-réseau, protocole) ; ligne : puce couleur, nom, type, sous-titre, chemin ; flèches / Entrée / Échap ; « Rien dans la vue de ce site » | Choisir un réseau pose son calque et ouvre sa fiche. | `chercher`, `choisir`, `fermerRecherche` |
| CA-F10 | **Calques** | Puces : « À voir » (objets avec anomalie), une par réseau (membres), une par famille ; objets visés surlignés, conteneurs avec compteur ; reclic = retirer | Membre d'un réseau = automate ou station dont une IP est dans le `subnet` du réseau (préfixe /24 si absent). Couleurs de réseau en rotation. | `boutonsCalques`, `poserCalque`, `marquer`, `dansReseau`, `ipNombre` |
| CA-F11 | **Fiche d'identité** d'un objet | Type, nom, chemin ; alertes de la vue ; Identité (libellés français : Repère, Nom, Modèle, CPU, Châssis, État, IP, Tête de station, Famille, Protocole, VLAN, Sous-réseau, Projet PLC IO, Rangé dans, Coupleur, Appareil, Équipement d'étude, Statut, Réf. installation, Identifiant d'étude…) avec **liens** vers ligne/zone/usine/automate/org ; Réseaux de l'objet ; Contient (60 premiers, compte) ; **Ce que dit chaque app** (une carte par facette : app, « propriétaire », date, clés, source) ; notes « aucune app propriétaire n'a publié » / « regroupement fait par la carte » | Objet ciblé encadré sur la carte, carte recentrée. | `ouvrirFiche`, `tableau`, `valeur`, `lienVers`, `fermerFiche` |
| CA-F12 | Fiche d'un **réseau** | Identité (nom, protocole, VLAN, sous-réseau), « n appareils dans ce sous-réseau » (cliquables), note : appartenance déduite de l'IP ; les liaisons port à port restent dans AutoArchi | — | `ouvrirFiche` (branche réseau) |
| CA-F13 | ◎ Centrer | Recentre la carte sur l'objet | — | `allerA` |
| CA-F14 | **🔗 Lien direct (QR / NFC)** | URL `…?usine=<usi>&o=<id>` copiée dans le presse-papiers (« ✓ Lien copié ») ou sélectionnée pour copie manuelle ; à l'ouverture, la fiche de l'objet s'ouvre seule | Pas pour les regroupements synthétiques ni les réseaux. | `ouvrirFiche` (actions), `montrer` (BOOT.o) |
| CA-F15 | **ⓘ Sources et anomalies** | Vue du site : date de calcul, comptes ; « À voir » (anomalies globales et par objet, objets cliquables) ; Sources (app, module, date, fichier, version) ; ⚙ Changer de dossier AutoPilot (si autorisé) | — | gestionnaire `bInfo` |
| CA-F16 | ☀ **Plein soleil** | Thème à fort contraste pour l'extérieur (bascule) | — | gestionnaire `bSol`, CSS `body.sol` |
| CA-F17 | **Démo** | Site fictif complet (4 zones, 9 lignes, 13 automates Siemens/GE, stations, équipements tirés au hasard déterministe, 4 réseaux PROFINET/Modbus/Ethernet, anomalies d'exemple) ; bandeau « Démo · données fictives » | Automatique hors Apps Script ; sinon bouton « Voir la démo » sur les écrans d'erreur et de réglage. Même forme qu'une vraie vue. | `demo`, `lancerDemo`, `montrer` |
| CA-F18 | États et erreurs | Non réglé → formulaire ; erreur serveur → message + Réessayer / ⚙ Changer de dossier (si autorisé) / Voir la démo ; aucune vue → « Elle apparaît après une publication depuis une des apps » | Les réponses serveur ne lèvent jamais d'exception (`{ok:false, erreur}`). | `etat`, `demarrer` |
| CA-F19 | Bouton ✔ **Bilan du site** | Ouvre `?vue=bilan&usine=<site courant>` | Visible seulement si le module Bilan est complet. | `demarrer` |
| CA-F20 | Page **Bilan** : choisir le site, filtrer | Sélecteur (si ≥ 2), filtre texte (titre, détail, app, objets) ; 🗺 Carte ; 🖨 Imprimer (outils masqués) | Erreur « non réglé » : renvoie vers la carte pour régler. Hors Apps Script : message. | `CA_Bilan` : `appel`, `charger`, `dessiner`, `puces`, `montrer` ; serveur `apiSites`, `apiBilan` |
| CA-F21 | **Calcul du bilan** (lecture seule, pur) | Constats `{règle, gravité, titre, détail, objets, où corriger}` triés par gravité, verdict, comptes, sources avec âge | Règles :<br>**B1** IP en double sur deux objets (`ip-double`, bloquant).<br>**B2** IP mal écrite (`ip-forme`, à regarder) ; IP hors de tous les réseaux déclarés (`ip-hors-reseau`) ; IPv6 ignorée ; suffixe `/n` retiré ; plages lues dans toutes les facettes `subnet` (liste ou « a/24, b/24 »).<br>**B3** IP différente selon l'app (`ecart-ip`, bloquant) ; clé différente selon l'app pour nom, repère, libellé, modèle, automate, ligne (`ecart-<clé>`, normalisation casse/espaces).<br>**B4** jamais publié par son propriétaire (`sans-proprietaire`) avec l'app responsable (usine/zone/ligne → AutoTerrain ; automate/station → PLC-IO-Lite ; réseau/liaison/installation → AutoArchi ; étude/échange → AutoProcess).<br>**B5** lien introuvable (`lien-casse`) pour automate, ligne, zone, usine, org, distant.<br>**B6** automate sans IP ; automate sans ligne ni zone (info) ; station sans automate ; équipement sans automate (info) ; réseau sans plage (info) ; ligne sans automate (info).<br>**B7** anomalies de la vue reprises (illisible/tronqué = bloquant, rapproché = info, sinon à regarder ; doublon B4 évité).<br>**B8** fichier non relu (bloquant ; « remplacé » ignoré ; « module inconnu » = info `fichier-hors-vue`).<br>**B9** rien de publié par AutoTerrain / AutoArchi / PLC-IO-Lite (`app-absente`) ; vue sans date ; vue de plus de 30 jours.<br>Verdict : bloquant → « À corriger », sinon à regarder → « À regarder », sinon « Rien à signaler ». Liste coupée à 500 constats (`tronque`). | `apiBilan`, `bilanCalculer_`, `bilanIp_`, `bilanPlage_`, `bilanDans_`, `bilanAge_` |
| CA-F22 | Affichage du bilan | Verdict coloré, sous-titre (objets relus, âge « aujourd'hui / hier / il y a n jours » + date, coupure) ; puces de gravité (Pour information masqué par défaut, montré si rien d'autre) ; chaque objet cité = lien vers sa fiche sur la carte ; « À corriger dans <app> » / « À publier depuis <app> » ; table des sources ; avertissements (doublons) en texte brut ; note « Rien à signaler ne veut pas dire installation juste » | — | `montrer`, `puces`, `dessiner` |

## CA-4. Données

- **Propriétés** : `AUTOPILOT_RACINE_ID` (seule écriture de l'app ; commune à la suite), `AC_PROPRIETAIRE` facultative (dans la méga-app : `CA:AC_PROPRIETAIRE`, le préfixe « AC: » étant AutoControl).
- **Lu** : `<AutoPilot>/Bibliotheques/site-usi-<id>.json`, enveloppe `{fmt, module:'autopilot-projet', moduleVersion:'1.x', schema:1, id, createdAt, affaire, app, data:{perimetre{affaire,usine,lignes}, objets[{id,type,proprietaire,facettes[{app,le,source,cles{…}}]}], anomalies[{objet,message}], sources[{app,module,fichier,le,version}], fichiers[{nom,app,lu,cause}]}}`. Types d'objets utilisés : usine, zone, ligne, automate, station, equipement, reseau.
- **Rien d'autre** : pas de classeur, pas de cache, pas de localStorage.
- Versions : `AC_VERSION` (marqueur `<!--@@AC:<version>@@-->` en tête des pages), `BILAN_VERSION`.

## CA-5. Échanges

- Dépend **uniquement** de la vue de site produite par les autres apps (AutoArchi, AutoControl, AutoProcess, PLC IO Lite via `recalculerVueSite`, à partir des publications d'AutoTerrain, AutoArchi, PLC-IO-Lite…). Aucun appel à un autre module.
- Liens sortants : vers lui-même (`?usine&o`, `?vue=bilan`). Les constats nomment l'app où corriger, sans lien.
- Méga-app : couloir `api('ca', …)` (apiSites, apiRegler, apiSite, apiBilan) ; barre « Fiche commune » (`AdaptateurClic.html`) injectée ; manifeste de collage (Carte obligatoire, Bilan + BilanCalcul facultatifs ensemble).

## CA-6. Fonctions éditeur

| Fonction | Rôle | Décision proposée |
|---|---|---|
| `verifierAutoCarte` | Réglage, nb de vues, doublons, par site : objets, sources, anomalies, date | **Conserver** comme diagnostic (ou écran d'état) |
| `DIAG_BILAN` | Bilan de chaque site dans le journal (verdict, comptes, constats non info) | **Conserver** (utile en support, lecture seule) |
| `verifierFichiers` / `acVerifierFichiersAncien_` | Contrôle de collage Carte / Bilan / BilanCalcul | **Migration** (outil de livraison) |
| `doGet` | Route Carte / Bilan | Remplacé par le routeur |

## CA-7. Points de vigilance

1. **Lecture seule stricte** : ne rien écrire hors `AUTOPILOT_RACINE_ID` ; la garde « premier lancement libre » est une faille assumée à réévaluer.
2. **Doublons de vue** : on lit le fichier le plus **ancien** (celui que la suite réécrit) et on avertit ; règle à garder cohérente avec les écrivains.
3. Tolérance de contrat : `moduleVersion 1.x`, `schema 1`, champs inconnus acceptés, lecture tolérante des champs absents (jamais d'exception).
4. Réseaux : appartenance par IP ∈ sous-réseau, /24 par défaut ; dans la carte seuls automates et stations sont membres (pas les équipements) ; le bilan, lui, regarde toutes les IP.
5. Deux implémentations du calcul d'IP/plage (page et Bilan) à unifier.
6. Performance : zoom sémantique et rendu paresseux indispensables pour de grosses usines (5 Mo max).
7. Accessibilité terrain : gestes tactiles, cibles ≥ 44 px dans le Bilan, mode plein soleil, impression du Bilan.
8. Les liens QR/NFC (`?usine&o`) sont **imprimés sur des étiquettes** : leur forme doit rester stable après réécriture (ou redirection).
9. Le module Bilan est facultatif (page + script ensemble) ; dans la refonte, décider s'il devient standard.
10. Textes venus du fichier toujours posés en `textContent` (aucun HTML).

---

# PARTIE 3 : AutoStudio (préfixe AS)

## AS-1. Rôle et utilisateurs

- **Rôle** : 6e webapp de la suite, **coque d'accueil des « ateliers » techniques** (choisir ou paramétrer un type d'équipement à partir d'une base documentée), un seul design pour tous. En v19 : **squelette** (étape L1-AS-01) : page d'accueil seule, aucun atelier disponible, aucune donnée, aucune API.
- **Utilisateurs** : automaticiens (à venir).

## AS-2. Écrans et vues

```
AutoStudio (Index)
├── Lien d'évitement « Aller au contenu »
├── Barre latérale : marque (retour accueil), « Espace atelier », nav « ⌂ Choisir un atelier » + compteur, « Atelier : Aucun atelier ouvert », état plateforme, mention « Outil indépendant, non édité par les fabricants », version
├── Barre du haut : ☰ (mobile), fil « AutoStudio / Choisir un atelier », emplacement « Affaire » (vide, prévu)
├── Accueil : titre « Choisir un atelier, pour préparer vos équipements. », cartes d'ateliers
└── Bandeau de panne (erreurs JS)
```

## AS-3. Fonctionnalités

| N° | Action | Résultat | Règle métier | Fonctions |
|---|---|---|---|---|
| AS-F01 | Afficher l'accueil | Une carte par atelier du registre : badge « À venir » / « Disponible », « nom · fabricant », résumé, pied « Disponible dans une prochaine version » | Registre `AS_ATELIERS` : **Atelier variateurs · ABB** (paramètres utiles, défauts, borniers, fiche par équipement) et **Atelier capteurs · IFM** (sélection à partir du besoin, catalogue technique, comparateur, étude de capteurs), tous deux « a-venir ». Ajouter un atelier = une ligne du registre + un fichier `Atelier<Nom>.html`. | `rendreAccueil` |
| AS-F02 | Couleur d'accent par atelier | Règle CSS `[data-atelier="<id>"]` (accent, fort, lavis, encre) générée depuis le registre | id `^[a-z][a-z0-9-]*$`, couleurs `#rrggbb` ; entrée invalide : non appliquée, erreur console + bandeau de panne. Contraste visé ≥ 4,5 (fort/blanc, encre/lavis). | `poserAccents` |
| AS-F03 | État de la plateforme | « En ligne · Apps Script » (pastille verte) ou « Hors Apps Script : aperçu local, rien n'est enregistré » ; version affichée | — | `demarrer` |
| AS-F04 | Navigation / réactif | Menu latéral coulissant ≤ 650 px (☰, Échap, clic nav), points de rupture 1 180 / 940 / 650 px, mouvement réduit respecté, impression sans barres | — | `menu`, CSS |
| AS-F05 | Bandeau de pannes | Toute erreur JS : bandeau rouge (6 dernières, dédoublonnées) « copiez ce message pour le signaler » | — | `asPanne`, écouteur `error` |
| AS-F06 | Contrôle des fichiers inclus (page) | Fichier inclus non exécuté ou d'une autre version → bandeau « Fichiers à recoller » | `AS_VERSIONS_ATTENDUES` (vide en v19) comparé à `AS_FICHIERS`. | `demarrer` |
| AS-F07 | Assemblage de la page | Index évalué (titre AutoStudio, viewport, iframe autorisée) ; fichier manquant → page d'erreur lisible « lancez verifierFichiers » ; `include(nom)` pour les ateliers (`FICHIERS_SCRIPT`, vide) | — | `doGet`, `include`, `_pageErreurAssemblage_`, `_echapper_` |

## AS-4. Données

Aucune (ni propriété, ni Drive, ni Sheets, ni stockage navigateur). Constantes : `AS_VERSION = '2026-10-26.1'`, `FICHIERS_SCRIPT = []`, registre `AS_ATELIERS` dans la page.

## AS-5. Échanges

Aucun en v19. Emplacement « Affaire » prévu dans la barre du haut (sélecteur d'affaire commun de la suite). La méga-app sert la page par le couloir `api('as', …)` sans fonction appelable.

## AS-6. Fonctions éditeur

| Fonction | Rôle | Décision proposée |
|---|---|---|
| `verifierFichiers` | Présence, taille, équilibre `<script>`, version (Index vs `AS_VERSION`, ateliers vs `AS_VERSIONS_ATTENDUES`) | **Migration** (outil de collage) |
| `doGet`, `include` | Page et inclusions | Remplacés par le routeur / le build |

## AS-7. Points de vigilance

1. Module **vide fonctionnellement** : la recette se limite à la coque (registre, accents, accessibilité, pannes visibles). Ne pas « perdre » le registre des deux ateliers annoncés ni le principe « un atelier = une ligne + un fichier ».
2. Jetons de design `--as-*` et accents par atelier : candidats au design commun de la refonte.
3. Accessibilité déjà soignée (lien d'évitement, `aria-current`, `aria-live`, focus visible, cibles 40 px) : à conserver.
4. Mention légale « Outil indépendant, non édité par les fabricants » (ABB, IFM) à garder.
5. Les fichiers `Atelier*.html` d'autres sources (FX_Atelier, AtelierNoyau.gs, Atelier.gs côté socle) ne font pas partie de M_AS en v19 : vérifier dans l'inventaire du socle qu'ils ne sont pas attendus ici.
