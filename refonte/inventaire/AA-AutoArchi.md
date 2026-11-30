# Inventaire fonctionnel — AutoArchi (AA)

Référence : v19, serveur `M_AA.gs` (AutoArchi `Code.gs`, `AA_GS_VERSION = 2026-11-12a`), page `AA_AutoArchi.html` (fichier « AutoArchi », signature `window.AA_LINES`).
Ce document sert de cahier de recette : chaque ligne « AA-Fxx » doit avoir un équivalent dans la réécriture.

Hors périmètre de ce document (une ligne suffit) : les blocs communs `AFFAIRE_` (dossier d'affaire, v2026-11-10.2), `COLLAGE_` (contrôle de collage) et `EXPORT_` (exports Sheets/Docs, règle export-v1), copiés à l'identique dans 5 modules, ainsi que la mécanique `MONDE_AA` / Proxy / `M_AA_()` de la méga-app.

---

## 1. Rôle du module et utilisateurs

AutoArchi décrit une **installation d'automatisme** et en produit des schémas et un dossier imprimable :
- qui communique avec qui (réseaux/VLAN, liaisons d'échange, signaux, adresses),
- qui pilote quoi (raccordement électrique automate/coupleur → terrain),
- comment le process est relié (canalisations, instruments « installés sur » un ouvrage),
- la logique demande/autorisation (séquences, interlocks),
- la vérification (contrôles de cohérence, rapprochement avec le programme réel, plan de tests com/PV).

Depuis L1-AA-21, un projet peut être le **projet usine** : la référence technique d'une usine (ce qui existe), publiée pour les autres applications (AutoProcess, PLC IO Lite, AutoTerrain).

Utilisateurs :
- **Automaticien / chargé d'affaires** : saisit l'architecture, les tables d'échange, imprime le dossier, exporte vers TIA/PME/Crimson.
- **Prestataire / destinataire** : reçoit un dossier d'automate (PDF), une fiche liaison (JPEG/PNG/Google Sheet) ou un export HTML (lecture seule ou éditable).
- **Propriétaire du projet Apps Script** : règle dossier de travail, INDEX, dossier AutoPilot ; seul à publier/retirer la référence de l'usine ; lance les fonctions d'éditeur.
- Deux modes d'exécution : **application Apps Script** (projets Drive, INDEX) et **fichier HTML seul** (stockage navigateur + JSON).

---

## 2. Écrans / vues

```
En-tête (toujours visible)
├── Nom du projet (saisie) · pastille ☁ (projet Drive, indice, état) · bouton rouge « ⚠ Sauvegarde locale » (échec stockage)
├── Onglets : Architecture | Tables d'échange | Séquences | Interlocks | Contrôles (badge erreurs) | Tests | Annexes (badge) | Impression | Données
├── Sélecteur « Signaux » (Nombre seulement / Signaux clés ★ / Tous 8 max) · case « Confidentiel »
├── 💾 Sauver · 📂 Ouvrir · ✕ Nouveau · ↶ · ↷ · ? (aide, F1)
└── Barre « Je travaille pour l'affaire … » (projet usine seulement, orange si affaire choisie)

Architecture
├── Palette gauche
│   ├── Affichage : 7 calques, tracé des liaisons (Auto/Couloirs/Courbes), liaisons entre zones (détaillées / regroupées dès 2/3/5), Replier/Déplier terrain, Replier/Déplier zones
│   ├── Ajouter : contrôle-commande (Automate, Coupleur, IHM/SCADA, Serveur/PC, Switch, Passerelle) ; « ➕ Automate depuis l'organisation » (projet usine) ;
│   │            process/terrain (Bassin, Pompe, Vanne, Capteur, Équipement/signal) ; structure (Réseau/VLAN, Zone/site)
│   ├── Liaisons : Liaison com · Pilotage/câblage E/S · Canalisation (clic source → cible)
│   ├── Disposition : Ranger par zone / par réseau / par affinité ; Rattacher les interfaces d'après les IP
│   └── Export : Schéma SVG, PNG ; HTML interactif (consultation / éditable)
├── Canevas SVG : sélecteur de vue (Globale / Réseau / Matériel / Process), recherche, mini-carte, zoom (+ − Ajuster ⛶), boîte « Projet vide » (importer / démo)
└── Panneau droit (inspecteur) : appareil / réseau / zone / liaison / sélection multiple / faisceau de liaisons ;
    en bas d'un appareil : « Ce que disent les autres apps » (facettes) ; annexes rattachées ; boutons Focus, Dupliquer, Supprimer, Dossier de cet automate…

Tables d'échange : liste des liaisons com (gauche, avec statut) + éditeur de table (droite) ; bouton ⇶ Tracer un signal
Séquences : liste + éditeur d'étapes + diagramme de séquence (SVG) sous le tableau
Interlocks : tableau + synthèse par actionneur
Contrôles : liste des erreurs/avertissements (« voir ») ; Rattacher interfaces ; carte « Rapprochement avec le programme automate »
Tests : plan de tests communication (OK/KO/N/A + remarque)
Annexes : liste filtrable (recherche, catégorie, élément concerné), dépôt (glisser, choisir, Ctrl+V, + Lien)
Impression : panneau d'options (gauche) + aperçu paginé (droite)
Données (cartes) :
├── Projet (exporter/importer JSON, toutes tables CSV, Exports programmes…, Impression)
├── Générer un projet avec une IA (prompt) · Jeux de démo (petit/moyen/gros) · Nouveau projet vide · Contenu (compteurs)
├── Sauvegardes & restauration (points de restauration, versions Drive)
├── Tableur Google Sheets (publier / reprendre)
├── Affaire AutoPilot · Référence de l'usine · Reprises de l'affaire · Compléter le projet usine depuis un fichier
├── Installation (vérifier l'installation)
└── Paramètres : dossier de travail, classeur INDEX, dossier AutoPilot

Fenêtres modales : ☁ Projets Drive · Conflit d'enregistrement · Projet modifié dans un autre onglet · Adresses déjà présentes de ce côté (garder/recalculer) ·
Réglages à faire (1re connexion) · Copie locale illisible · Tout effacer ? · Rapport d'import · Exports vers les programmes · Passerelle (table de correspondance) ·
⇶ Tracer un signal · ➜ Où va la variable ? · Différences (reprise tableur / aperçus) · Aide (sommaire + impression)
```

---

## 3. Fonctionnalités

### 3.1 Schéma et modèle d'architecture

| N° | Action utilisateur | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F01 | Ajouter un appareil depuis la palette | Appareil posé au centre de l'écran | 11 genres (`KINDS`) : plc, io, hmi, server, switch, gw (contrôle-commande) ; tank, pump, valve, sensor, other (terrain). Tailles fixes (dupliquées côté serveur `TAILLES_APPAREILS`) | `addDevice`, `KINDS` |
| AA-F02 | Ajouter un réseau / VLAN | Barre réseau (nom, protocole, VLAN, sous-réseau CIDR, couleur) | Protocoles `PROTOS` (Ethernet, PROFINET, Modbus TCP, EtherNet/IP, OPC UA, Profibus, Modbus RTU, Fibre, Autre) ; couleur #rgb/#rrggbb sinon défaut | `addNet` |
| AA-F03 | Ajouter une zone / site, une sous-zone | Cadre redimensionnable | Une zone dessinée entièrement dans une autre est sa sous-zone (site › bâtiment › local) ; changer le parent déplace la zone et son contenu (parent agrandi) ; agrandir une sous-zone agrandit ses parents | `addZone`, `addSubZone`, `zoneParent`, `zonesTree` |
| AA-F04 | Tracer une liaison (com / pilotage E/S / canalisation) : clic source → cible, Échap annule | Lien créé | Canalisation : source = amont. Liaison com entre deux automates ; repère L1…Ln commun schéma/tables/impression | `linkMode`, `LINK_T` |
| AA-F05 | Éditer un appareil (panneau droit) | Nom, repère, modèle, note, interfaces réseau (réseau, IP, port X1/X2), automate maître (coupleur), raccordé à (+ type DO/DI, AI 4-20), installé sur (ouvrage) | Appartenance réseau = réseau déclaré sinon sous-réseau qui contient l'IP | `renderInspector`, `addIf`, `delIf` |
| AA-F06 | Choisir le modèle d'un switch/passerelle dans le catalogue RackArchitect | Lien `refCatalogue`, ports affichés ; retaper le texte retire le lien ; 🔄 relit | Passerelle : aussi routeurs/pare-feu. Sans catalogue publié : saisie libre | `catChoisir`, `catLire`, `apiCatalogueRack` |
| AA-F07 | Déplacer (grille 10 px), redimensionner une zone, allonger un réseau | Positions mises à jour | Déplacer une zone emporte son contenu | handlers souris |
| AA-F08 | Sélection multiple (Maj+clic, Maj+glisser) ; aligner / répartir | Alignement en lot | Glisser un élément déplace la sélection | `alignSel`, `clearMulti` |
| AA-F09 | Dupliquer un appareil | Copie décalée « (copie) » | Les marqueurs d'affaire, `refEtude`, `refLite` ne sont pas copiés | `dupDev` |
| AA-F10 | Supprimer (Suppr ou bouton) | Confirmation annonçant ce qui part (liaisons, signaux, raccordements, interlocks, étapes, interfaces d'un réseau) ; annulable ↶ | En projet usine avec affaire choisie : suppression = marqueur « à retirer » (F-usine) | `deleteSel`, `deleteDevice` |
| AA-F11 | Inverser le sens d'une liaison | a↔b ; pour une com : sens des signaux, initiateur, DB émission/réception et offsets permutés | — | `flipLink` |
| AA-F12 | Annuler / rétablir (Ctrl+Z / Ctrl+Y) | Pile illimitée par session | Tout geste de modèle est annulable (imports, reprises, rangements compris) | `undo`, `redo`, `commit` |
| AA-F13 | Basculer la vue Globale / Réseau / Matériel / Process | 4 lectures de la même base | Matériel et Process sont **générées** (non déplaçables) depuis « raccordé à », « automate maître », canalisations, « installé sur » ; cadres ⚠ « Terrain non raccordé », « Coupleurs sans automate maître », « Non relié au process » | `vmode`, `renderDiagram` |
| AA-F14 | Calques (zones, réseaux, IP, liaisons com, pilotage E/S, canalisations, terrain) | Affichage filtré, appliqué aussi à l'impression | Réglage d'affichage propre au poste (non envoyé au Drive) | `LAYERS`, `commitView` |
| AA-F15 | Replier le terrain d'un automate / tous ; replier une zone / toutes | Badge « ▸ n équipements » ; zone en bloc avec liaisons regroupées « 4 liaisons · ▶20 ◀18 » | Replier un parent replie le contenu | `fold`, `foldAll`, `collZone`, `collAll` |
| AA-F16 | Focus sur un automate (double-clic ou F) | Le reste grisé ; Échap sort | — | `focus` |
| AA-F17 | Regrouper les liaisons entre zones (dès 2/3/5) | Un trait « n liaisons (L3 L5…) ▶ ◀ » ; survol = liste, clic = détail avec accès à chaque table | Zones de 1er niveau ; s'applique à l'impression sauf dossier d'automate | `S.view.bundle` |
| AA-F18 | Tracé des liaisons com : Auto / Couloirs / Courbes | Courbes pour les courtes, couloirs orthogonaux pour les longues | Évitement d'obstacles et placement des étiquettes au plus près libre | `ROUTES` |
| AA-F19 | Pilotage E/S en peigne | Tronc par automate/coupleur, rail, descente par équipement | — | rendu |
| AA-F20 | Affichage des signaux sur les liaisons (Nombre / Clés ★ / Tous 8 max) | « L3 PUT/GET · ▶4 ◀5 » ; clés : 4 max par sens + « + n autres » | ★ par défaut : demandes et autorisations ; forçable par signal (`show`) | `sigMode`, `sigShown` |
| AA-F21 | Recherche (automate, repère, IP, signal, adresse) | Déplie ce qui cache le résultat et centre dessus | — | `goHit` |
| AA-F22 | Navigation : glisser le fond, molette, Ajuster, mini-carte, plein écran, masquer palettes | — | Propre au poste | `fit`, `zoom`, `fullscreen`, `panel` |
| AA-F23 | Ranger par zone / site | Automates en ligne par zone, réseaux dessous, terrain sous son pilote, supervision au-dessus | Annulable d'un coup | `autoLayout` |
| AA-F24 | Ranger par affinité | Même découpage, automates ordonnés pour rapprocher ceux qui échangent le plus (pondéré par nb de signaux, coupleur collé à son maître) | Annulable | `autoLayoutAff` |
| AA-F25 | Ranger par réseau | Un groupe par sous-réseau, multi-interfaces aux frontières, dorsale (≥ 3 réseaux) en barre pleine largeur, zones recalées | Annulable | `layoutNetEntry` |
| AA-F26 | Rattacher les interfaces d'après les IP | Chaque interface sans réseau → réseau dont le sous-réseau contient l'IP | — | `autoAttach` |
| AA-F27 | Classification des liaisons (automatique) | Directe / Relayée (automate multi-interfaces, recopie à programmer) / Routée (passerelle/routeur/switch multi-réseau) / Sans chemin (erreur) / Réseau ? | « Directe » = possible ; un CP qui route l'IP doit être déclaré en Passerelle | calcul de chemin |
| AA-F28 | « Ce que disent les autres apps » (panneau d'un appareil) | Facettes publiées par les autres apps sur cet appareil (lecture seule), 🔄 relit, mention « copié dans la référence du JJ/MM » | Projet lié → vue de l'affaire ; projet usine → vue du site seulement ; rapprochement par identifiant (refLite, refEtude, refInstallation) puis par nom/repère/IP en secours ; AutoTerrain ne publie aucun appareil | `vueLire`, `vueRapprocher`, `apiVueFacettes` |

### 3.2 Tables d'échange et signaux

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F29 | Ouvrir la table d'une liaison (double-clic sur la liaison ou liste) | Éditeur : deux sens A→B, B→A | — | `openEx`, `renderEx` |
| AA-F30 | Renseigner mécanisme et client/initiateur | `MECHS` : PUT/GET, I-Device, Coupleur PN/PN, Connexion S7 (BSEND/BRCV), TSEND/TRCV, Modbus TCP, OPC UA, Profibus DP/DP, EtherNet/IP, Câblé TOR, Autre ; initiateur a/b/les deux | PUT/GET : rappel accès PUT/GET sur la CPU serveur + DB non optimisés | `MECHS` |
| AA-F31 | Schéma d'écriture (PUT/GET, Modbus TCP) | « Écrit chez le partenaire » (défaut) / « Écrit chez soi, le partenaire lit » / « Client unique » ; phrase « qui écrit où » par sens | Ne s'applique pas via passerelle ; colonne « Exécuté par » au CSV | `FLOWS`, `flowDir`, `linkFlow` |
| AA-F32 | Statut d'avancement : à définir / à programmer / programmée / testée, daté | Visible liste, table imprimée, page de garde, fiche liaison, CSV, Google Sheet ; rappel « essais 5/9 OK » ; bouton « → Testée » quand tous OK | Changer un statut ne fait pas avancer l'indice | `statTest`, `STAT` |
| AA-F33 | Adressage par côté : S7 (DB/DBX/DBW/DBD), GE RX3i/Proficy (%I %Q %M %T %G bits ; %AI %AQ %R mots, 5 chiffres), Modbus (HR 4xxxx), Libre | Adresses calculées (S7/GE/Modbus) en lecture seule, dans l'ordre des lignes | S7 : BOOL en bits, INT/WORD en DBW, REAL/DINT/DWORD en DBD alignés sur octet pair ; changer type/ordre recalcule le sens ; Libre : jamais recalculé | `FAMS`, `sideFam`, `readdress` |
| AA-F34 | GE : références de départ (émission/réception, bits/mots) | Départs automatiques dans zone réservée %M01001/%R01001, blocs de 200 par départ, premier libre sur l'automate | Liaison existante garde ses départs (vide = %Q00001, %AQ00001, %I00001, %AI00001) | `geInit`, `geRef`, `GE_BLOC` |
| AA-F35 | Passer un côté vers S7/GE/Modbus alors qu'il porte des adresses saisies/importées | Question « Garder les adresses actuelles » (défaut, côté « adresses gardées ») / « Recalculer » / Annuler | Pas de question si pas d'adresse, adresses déjà calculées, ou calcul identique ; Annuler/Échap/Ctrl+Z ne changent rien pendant la question | `famResolve`, `manA/manB` |
| AA-F36 | « Adresses : calculées par l'outil » sur un côté gardé | Recalcul depuis les départs | — | `readdr` |
| AA-F37 | Zone d'échange : un DB par sens / DB commun aux deux sens | DB commun : une seule liste dans l'ordre du DB, sens par ligne, adresses consécutives | Passer en DB commun garde l'ordre et les adresses | `l.shared` |
| AA-F38 | Ajouter / supprimer / déplacer un signal | Nom par défaut BIT01, INT01, REAL01… ; changer le type d'un signal encore nommé ainsi le renomme | Suppression : retire les liens « provient de » qui le citaient (bilan affiché) | `addSig`, `delSig`, `mvSig`, `autoSigName`, `detachSig` |
| AA-F39 | ↻ Renuméroter | Remet BIT/INT/REAL… dans l'ordre ; convertit les anciens NOUVEAU_SIGNAL | Nom saisi à la main jamais modifié | `renumSig` |
| AA-F40 | Champs du signal : sens, nom, catégorie (`CATS` : demande, autorisation, état, défaut, mot de vie, consigne, mesure, commande), type (BOOL, BYTE, INT, WORD, DINT, DWORD, REAL), adresses src/dst, tag passerelle, description, paire, « Renvoyé comme », provient de, ★ | — | Paire = demande ↔ autorisation de sens opposé ; demande sans paire signalée | `newSig` |
| AA-F41 | Ajout rapide « paire demande/autorisation » | DMD_<NOM> et AUTOR_<NOM> appariés | — | `addPair` |
| AA-F42 | Ajout rapide « mots de vie » | VIE_<A> et VIE_<B> (INT) ; surveillance par défaut « Compteur INT incrémenté 1 s ; défaut com si figé > 5 s » | Mot de vie d'une paire d'automates couvre toutes leurs liaisons ; coupleur ⇄ son maître : pas d'alerte | `addLife` |
| AA-F43 | Surveillance (mot de vie, timeout) et repli sur perte de com | Saisie libre | Absents → erreur / avertissement aux contrôles | `l.wd`, `l.fallback` |
| AA-F44 | Passerelle / traducteur (ex. Red Lion) | Choix de la passerelle, protocole de chaque côté (`mech`, `mech2`), adressage de chaque côté ; colonne orange « Passerelle » (tag/registre = table de mappage Crimson) | Schéma : deux tronçons A → passerelle → B ; contrôles : chemin réseau de chaque tronçon, signaux sans correspondance | `linkGw`, `gwRows` |
| AA-F45 | Table de correspondance d'une passerelle (modale) | Tableau + export mappage .csv | Aussi imprimée (section Passerelles) | `gwModal`, `gwCsv` |
| AA-F46 | Export CSV d'une liaison / de toutes | Fichier « ; » compatible Excel, nommé `<base>_L<n>_<A>_<B>_<indice>_<jour>.csv` | Indique l'état du document (indice) | `csvLink`, `csvAll`, `csvRows` |
| AA-F47 | Fiche liaison JPEG / PNG | Image : en-tête (mécanisme, client, DB, surveillance, repli), schéma centré sur les 2 automates, table des signaux | Pour un prestataire, sans le projet | `ficheImage` |
| AA-F48 | Fiche liaison Google Sheet (mode Drive) | Classeur `Projets/<code>/Exports/<nom>` : onglets Liaison, Signaux, Passerelle, Plan de tests + onglet Schéma (PNG) ; écrasé à chaque export | Onglets ajoutés par le destinataire conservés et comptés (`laisses`) | `ficheSheet`, `ficheTables`, `apiLinkSheet`, `linkSheetWrite_` |

### 3.3 Traçage de signal

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F49 | ⇶ Tracer un signal (bouton ou ⇶ sur une ligne) | Modale : choix automate, recherche (nom/adresse/description), sens (amont+aval / aval / amont) | Choisir un automate montre aussi ses coupleurs | `trOpen`, `TR` |
| AA-F50 | Vue Trajet | Une carte par automate traversé, un bloc par table (Lx, mécanisme, interne/réseau, nom du signal, émis par/reçu par avec appareil réel, patte, IP, DB, adresse) ; ● DÉPART / ● ARRIVÉE / ↺ boucle / ✕ adresse manquante | Rebond = lien posé « provient de » (🔗) sinon deviné par le même nom (≈, majuscules/accents/espaces/_ ignorés) ou « Renvoyé comme » ; mots de vie jamais chaînés ; automate + ses coupleurs = une entité ; table interne automate↔coupleur suivie dans l'ordre ; > 12 trajets : signalé | `trSuite`, `trEnt`, `trRender` |
| AA-F51 | Branches multiples | Onglets « Trajet 1/2… », ligne ⚠ de partage ; le plus long d'abord | — | `trTj` |
| AA-F52 | ✓ Confirmer un rebond deviné | Pose le lien (↶ annule) | — | `trConf` |
| AA-F53 | ➜ Choisir où va (modale « Où va la variable ? ») | Pose les liens table par table, sans effacer l'existant | Une ligne émise peut provenir de plusieurs lignes reçues | `pkOpen`, `pkSet`, `pkEnd` |
| AA-F54 | 🔗 Lier les provenances (cases) | Liens multiples | Lien vers une ligne disparue gardé et marqué ⚠ ; lien incohérent (ne va pas chez cet automate) ⚠ et ignoré | `trLier`, `trPerdus`, `trIncoh` |
| AA-F55 | 🖨 Ajouter à l'impression | Section « Traces de signaux » (tableau du trajet + schéma bloc optionnel) | `S.print.traces`, `S.print.traceBloc` | `trPrint` |
| AA-F56 | ⬇ Exporter le trajet | CSV une ligne par rebond | — | `trCsv` |
| AA-F57 | Autres vues | Arbre en retrait, schéma bloc | — | `trRes`, `trBloc` |

### 3.4 Séquences et interlocks

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F58 | Créer / supprimer une séquence ; nom, description | — | — | `addSeq`, `delSeq` |
| AA-F59 | Ajouter / supprimer / déplacer une étape (De, Vers, signal ou texte, catégorie, valeur 1/0/↑, note) | Nouvelle étape préremplie à l'inverse de la précédente | De = Vers → action locale ; « Vers » ne propose que le terrain de l'automate émetteur ; signal : seulement ceux de De vers Vers, sinon texte libre ; étape agissant sur le terrain d'un autre automate signalée | `addStep`, `delStep`, `mvStep` |
| AA-F60 | Diagramme de séquence | Lignes de vie dans l'ordre de 1re apparition ; coupleur « E/S déportées de … », coupleur et maître dans un cadre commun ; export SVG ; impression paginée en-têtes répétés | — | `seqSvg`, `expSeq` |
| AA-F61 | Interlocks : ajouter / supprimer une ligne (actionneur, action, type, signal échangé ou condition locale, valeur, note) | Actionneurs regroupés par automate gestionnaire ; synthèse par actionneur | Types `ILK_TYPES` : Permissif, Sécurité, Condition d'arrêt, Mode/forçage ; signal proposé = reçu par l'automate de l'actionneur ; incohérence signalée jamais effacée | `addIlk`, `delIlk` |
| AA-F62 | Export CSV des interlocks | Colonnes Actionneur, Action, Type, Condition, Valeur, Automate source, Note | BOM UTF-8 | `csvIlk` |

### 3.5 Contrôles, rapprochement, tests

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F63 | Onglet Contrôles (recalcul permanent, badge rouge = nb d'erreurs, « voir » = aller à l'élément) | Liste par famille | **Réseau** : IP en double, IP hors sous-réseau, deux réseaux même sous-réseau, interface sans réseau, deux interfaces sur le même réseau. **Liaisons** : sans chemin/relayée/routée, table vide, pas de mot de vie, repli non défini, rappel PUT/GET (CPU à autoriser). **Adresses** : chevauchement dans un automate, type incompatible, mot sur octet impair, adresses manquantes (par liaison), adresse gardée invalide dans sa famille ; GE : BOOL en aire mot / REAL en aire bits = erreur, INT/WORD/BYTE en %M sur début d'octet = avertissement. **Logique** : demande sans autorisation, lien « provient de » disparu/incohérent, signal inutilisé, interlock sur signal non reçu, étape sur terrain d'un autre automate. **Matériel** : actionneur sans pilote ou à deux pilotes, coupleur sans maître, actionneur sans interlock | `checks` |
| AA-F64 | Rapprochement avec le programme : importer (fichier CSV/TSV table de variables TIA, export variables PME, source .db/.scl DB non optimisé) ou coller du texte, pour un automate | Comparaison adresse par adresse : absent du programme, type différent, nom différent, variable en trop dans un DB d'échange ; « → » ouvre le signal | .db/.scl : adresses recalculées depuis l'ordre (bits tassés, mots sur octet pair, tableaux simples, structures signalées) ; résultat enregistré (date, fichier) dans `S.recon[plc]`, imprimé | `reconFile`, `reconPaste`, `reconRun`, `reconApply`, `reconDel` |
| AA-F65 | Plan de tests com (onglet Tests) | Généré depuis les liaisons : perte de com physique (repli), mots de vie (figeage → défaut après timeout), dialogues demande/autorisation, chaque signal de bout en bout (forcé émetteur / lu récepteur, ordre des mots REAL/DINT, tag passerelle) | Clés suivent les signaux (signal supprimé → ligne retirée ; ajouté → « à faire ») | `renderTests` |
| AA-F66 | Saisir OK / KO / N/A + remarque | Date et auteur enregistrés dans `S.tests` | Lecture seule en export consultation | `testSet`, `testNote` |
| AA-F67 | Export CSV du plan de tests ; effacer tous les résultats (confirmation) | — | — | `testsCsv`, `testsReset` |

### 3.6 Annexes

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F68 | Ajouter des pièces : glisser-déposer, choisir (multi), Ctrl+V capture, + Lien | Ligne d'annexe (nom, catégorie devinée, note, concerne, lien, taille, auteur, date) | 20 Mo max ; catégories `ANN_CATS` (Table d'échange, Plan IP/réseau, Schéma électrique, AF, Programme/export automate, Doc constructeur, Photo/capture, Courriel/CR, Autre). Drive : fichier dans `Projets/<code>/Annexes`, partagé en lecture au domaine si permis ; HTML seul : embarqué dans le JSON | `annAdd`, `annAddLink`, `apiAnnexePut` |
| AA-F69 | Rattacher une annexe à une liaison ou un équipement | Visible dans le panneau droit (« Joindre / gérer… ») | — | `annGo` |
| AA-F70 | Ouvrir / télécharger une annexe | Via la page, même sans droit Drive | Serveur ne sert QUE les fichiers d'un dossier « Annexes » du projet demandé ; restaure de la corbeille au téléchargement si besoin | `annOpen`, `annDl`, `apiAnnexeGet`, `annexeFile_` |
| AA-F71 | Retirer une annexe | Fichier mis à la corbeille Drive (30 j) ; ↶ remet la ligne | — | `annDel`, `apiAnnexeDel` |
| AA-F72 | Ouvrir un JSON avec annexes embarquées dans l'app Drive (ou « Créer à partir du projet affiché ») | Pièces envoyées automatiquement sur le Drive | Copie sous un autre code : annexes Drive deviennent des liens vers le projet d'origine | `annUpload…` |

### 3.7 Impression / dossier PDF

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F73 | Imprimer / PDF (bouton ou Ctrl+P) | Dossier paginé, cartouche sur chaque page (projet, affaire, section, date, indice, page x/N) | Format A4/A3/A2, paysage/portrait ; Ctrl+P imprime le dossier, jamais l'écran ; marges aucune, échelle 100 % | `doPrint`, `buildPrint`, `pageDims` |
| AA-F74 | Périmètre : Tout le projet / Dossier d'un automate (« 📄 Dossier de cet automate ») | Ne garde que ses liaisons (repères L du dossier complet), partenaires, terrain, fiches, tables, passerelles, séquences, interlocks, contrôles, essais, annexes rattachées, modifs | — | `S.print.scope`, `dossier` |
| AA-F75 | Vues du schéma à imprimer | `PVIEWS` : globale (réglages d'affichage), réseau seul, échanges seuls, architecture matérielle, schéma process, fiches automate | Calques : comme à l'écran ou réglage propre | `PVIEWS`, `layersMode` |
| AA-F76 | Schéma : Mosaïque lisible / Toujours 1 page | Si texte < 2 mm : vue d'ensemble carroyée + planches P1…Pn (recouvrement ≥ 12 mm, réparties), bandeaux découpés en bandes | — | `P.schema` |
| AA-F77 | Resserrer les vides | Bandes vides réduites, schéma agrandi (positions écran inchangées) | Coché par défaut | `P.compact` |
| AA-F78 | Zones à imprimer (aucune = tout), une vue par zone | Vues d'architecture et fiches limitées | Cocher une zone inclut ses sous-zones ; zone entièrement masquée non dessinée | `P.zones`, `P.zoneSplit` |
| AA-F79 | Sections | `SEC_T` : page de garde (+ sommaire), modifications depuis l'indice précédent, schéma, réseaux & plan d'adressage, tables d'échange, passerelles, séquences, interlocks, contrôles, rapprochement programme, traces de signaux, plan de tests com (PV, décoché par défaut, cases signature), annexes | Enchaînement : à la suite / une section par page ; signaux sur schéma : Auto/Clés/Nombre/Tous | `SEC_T`, `P.flow`, `P.sig` |
| AA-F80 | Logos : charte par défaut, + Ajouter (PNG/JPG réduit, 4 max), ✕, « + <logo charte> », Logos par défaut ; cartouche / page de garde ; photo de couverture | — | Un logo jamais deux fois ; clés `builtin:<clé>` des anciens projets résolues par `cle` de la charte (sans casse), clé inconnue nommée, jamais retirée | `logoAddBtn`, `logoDel`, `logoReset`, `logoCharte` |
| AA-F81 | Cartouche : affaire/site, indice (modifiable), auteur, objet de la prochaine révision | — | — | `S.print.*` |
| AA-F82 | Indice de révision automatique | À chaque PDF / export HTML : contenu modifié → indice suivant (A→B, Z→AA, 1→2, A1→A2) ; identique → même indice (réimpression) ; changé à la main → tel quel ; objet obligatoire (proposé depuis le diff) | Réglages d'impression/affichage ne comptent pas ; projet usine : un indice par Dossier d'affaire | `issueDoc`, `indicePlan`, `editionDiff` |
| AA-F83 | Historique des éditions (indice, date, auteur, PDF/HTML, objet, affaire) | Repris page de garde ; suppression d'une ligne (✕, confirmation, ↶) ; export ↗ Sheets | Instantané stocké pour la section « Modifications depuis l'indice précédent » | `histDel`, `S.print.hist` |
| AA-F84 | Réglages habituels | Réglages d'impression mémorisés dans le navigateur (base de tout nouveau projet) ; « Mes réglages habituels » les réapplique | Un projet existant/importé sans réglage prend le défaut, jamais les habitudes de l'ouvreur | `printPref*`, `PRINT_PREF_KEYS` |
| AA-F85 | Édition « Dossier de l'affaire A… » (projet usine) | Seulement les zones rangées dans le périmètre de l'affaire, leurs appareils, liaisons touchant le périmètre ; marqueurs affichés (prévu, modifié, à retirer barré) | Périmètre vide = tout ; indice et historique propres au dossier | `dosHtml`, `dosArbre`, `dosCode` |
| AA-F86 | Charte de l'entreprise | Nom, logos, photo, police, couleurs sur écrans, dossiers, en-têtes INDEX et tableurs | Fichier HTML facultatif « Charte » (format AP_CHARTE, < 500 Ko, couleurs #rrggbb, images PNG/JPEG/WebP base64, police WOFF2, 20 clés/logo) ; absent → neutre ; illisible → neutre + cause affichée | `pageAvecCharte_`, `charteEtat_`, `charteNormale_`, `charteMessage` |

### 3.8 Exports

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F87 | Schéma SVG / PNG | Vue globale avec bandeau titre + légende | PNG ×2 ; échec → conseil SVG | `expSvg`, `expPng` |
| AA-F88 | HTML interactif — consultation / éditable | Outil complet avec projet embarqué (`AA_EMBED`) ; consultation = lecture seule ; éditable = modifications gardées dans le navigateur du destinataire | Fait avancer l'indice ; en mode Confidentiel : données réellement nettoyées (IP masquées, mails, notes, descriptions, liens d'annexes, détail essais/rapprochements retirés) et mode verrouillé | `exportHtml` |
| AA-F89 | Exports vers les programmes (modale) | Par automate : source TIA DB (.db, non optimisé, adresses absolues), variables PME (.csv Name/Data Type/Ref Address/Description), table des adresses (.csv) ; par passerelle : mappage .csv | Noms rendus valides (caractères → _, doublons suffixés) ; mode d'emploi TIA/PME/Crimson | `openExports`, `s7DbSources`, `pmeVarsCsv`, `regsCsv`, `gwCsv` |
| AA-F90 | Toutes les tables (CSV) | Export global | — | `csvAll` |
| AA-F91 | ↗ Google Sheets après chaque tableau affiché | Onglet du classeur `<CODE>__AutoArchi__tableaux` dans `Projets/<CODE>/Exports/<CODE>/` | Ré-export = même fichier ; modification à la main signalée avant réécriture (confirmation) ; raccourci vers ce dossier dans l'affaire liée en cours | `EXPORT.bouton…`, `apiExporterSheet` |
| AA-F92 | ↗ Google Docs à côté de « Imprimer » (dossier ou aide) | Google Doc `<CODE>__AutoArchi__<impression>` | Service avancé Drive v3 requis ; absent → refus clair | `docDossier`, `apiExporterDoc` |
| AA-F93 | 💾 Sauver (Ctrl+S) JSON | Fichier horodaté avec en-tête `_meta` (application, date, indice, projet) ignorée à l'import ; annexes embarquées (HTML seul) | Date du dernier export suivie par projet ; avertissement > 7 jours (mode fichier) | `exportJson` |
| AA-F94 | Aide imprimable / PDF | Documentation complète (28 rubriques) | — | `printHelp`, `DOC_SECTIONS` |

### 3.9 Import, démo, IA, confidentialité

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F95 | 📂 Ouvrir un JSON | Remplace le projet (point de restauration + ↶) ; rapport d'import (valeurs inconnues remplacées : destinataire d'étape, adressage, initiateur, catégorie, paire, protocole, type, id en double, couleur refusée) | Accepte : JSON AutoArchi, réponse d'IA (bloc ```json et texte autour ignorés), types en français, références par id ou nom, `wiredTo`/`wireLabel`/`master`/`on`/`zone`/`parent` ; export AutoTerrain brut ou enveloppe `autoarchi-import` (automatisme/v1, schéma 1). Refus motivé : autre module, v2, sans schéma, enveloppe incomplète. Version de format plus récente : importée avec avertissement. **Projet usine : jamais remplacé → aperçu « Compléter »** | `impJson`, `normalize`, `importAny` |
| AA-F96 | Générer un projet avec une IA | Copier / télécharger (.md) / afficher le prompt `AI_PROMPT` (structure JSON, valeurs autorisées, règles de raccordement) | Positions, ids, adresses DB complétés par l'outil | `aiCopy`, `aiDl`, `aiShow` |
| AA-F97 | Jeux de démo petit / moyen / gros | Remplace le projet (point de restauration) ; en mode Drive : ouvert en brouillon local, projet Drive non modifié | Petit : 2 automates/1 liaison ; moyen : 4/3 ; gros : 10 automates/17 liaisons/~150 signaux | `loadDemo`, `DEMOS` |
| AA-F98 | ✕ Nouveau | HTML seul : « Tout effacer ? » (Annuler / Sauvegarder puis effacer / Effacer sans sauvegarder), annulable ; mode Drive : ouvre ☁ Projets (création) | — | `newProj`, `wipe` |
| AA-F99 | Confidentiel | Masque les 2 derniers octets IP et les descriptions à l'écran et à l'impression | JSON « Sauver » garde les vraies valeurs | `S.opts.conf`, `S.lockConf` |

### 3.10 Sauvegardes, Drive, INDEX, synchronisation

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F100 | Enregistrement automatique local | À chaque modification, dans le navigateur (`autoarchi.v2` ou `autoarchi.gas.<code>`) | Échec → « ⚠ Sauvegarde locale » rouge, jamais silencieux ; copie locale illisible mise de côté (`…illisible.<date>`) ou proposée au téléchargement | `save`, `saveLocal`, `mettreDeCote`, `illDl` |
| AA-F101 | Points de restauration (Données › Sauvegardes) | Toutes les 10 min de travail et avant toute opération qui remplace le projet ; 25 par projet ; restaurer (annulable), ⬇ télécharger, prendre un point maintenant ; points des autres projets listés à part | Projet reconnu par `pid` ; point impossible → confirmation avant remplacement | `snapTake`, `snapRestore`, `snapDl`, `snapNow`, `BK` |
| AA-F102 | ☁ Projets Drive : liste (filtre code/nom/auteur, archivés), ouvrir, créer (code, nom, vierge ou depuis le projet affiché), archiver / restaurer, 🩺 tester la liaison, liens INDEX et dossier | INDEX : une ligne par projet (16 colonnes) | Code : lettres, chiffres, `. _ -` (reste → « - », 60 car.) ; création refusée si code existe ou si un JSON non indexé est déjà dans le dossier ; « Créer à partir du projet affiché » : nouveau pid, sans essais/rapprochements/historique d'indices (copie intégrale si même code introuvable ou brouillon sans origine Drive) | `srvPanel`, `srvOpen`, `srvCreate`, `srvArchive`, `apiList`, `apiCreate`, `apiLoad`, `apiArchive`, `apiPing`, `apiInfo` |
| AA-F103 | Envoi automatique au Drive | 3 s après modification, à la fermeture, au retour réseau ; Ctrl+S force ; pastille ✓ / ● / ⟳ / ⚠ (hors ligne, conflit, fichier illisible, refus serveur) | Révision optimiste + verrou : écriture sur révision périmée refusée ; envoi sans réponse 45 s affiché en échec puis reconnu au retour (pas de faux conflit, même après F5) | `srvPush`, `apiSave`, `apiRev` |
| AA-F104 | Conflit d'enregistrement | Modale : Télécharger ma version / Prendre la version du serveur / Garder ma version (remplace) | Version vide → « serveur » principal, « garder » confirme ce qu'elle remplacerait ; indice édité sur le Drive absent de ma version → nommé et confirmé | `srvResolve` |
| AA-F105 | Projet vidé (aucun appareil) par-dessus un projet garni | Refus serveur « VIDAGE » sans confirmation explicite de la page | 6e argument `{vidage:true}` | `apiSave` |
| AA-F106 | Vérification périodique | Toutes les 3 min et au retour sur l'onglet : recharge la version d'un collègue si rien n'est modifié localement | Réglages d'affichage locaux réappliqués | polling `apiRev` |
| AA-F107 | Même projet dans deux onglets | Modale : Garder cette version / Charger celle de l'autre onglet (point de restauration, annulable) | — | `tabResolve` |
| AA-F108 | Ouverture sur poste neuf / chargement en cours | Rien n'est envoyé pendant le chargement ; saisie faite pendant le chargement mise en point de restauration | — | `srvOpen` |
| AA-F109 | Fermeture d'onglet avec envoi en attente | Confirmation navigateur | — | `beforeunload` |
| AA-F110 | Versions Drive (Historique) : lister, restaurer | `Projets/<code>/Historique/<code>__<date>__<type>__rev<n>[__ind-<i>].json` ; types : jour (1re sauvegarde du jour, 60 gardées), ind (chaque document édité, sans limite), ecrasement, restauration, reduction (≥ moitié appareils/liaisons/signaux en moins, 20 gardées) | Restauration refusée si un collègue a enregistré entre-temps ; usine et lien d'affaire courants conservés ; élagage par la corbeille, jamais de suppression définitive | `drvHist`, `drvRestore`, `apiHistory`, `apiHistoryRestore`, `writeProject_`, `snapshot_`, `pruneDays_` |
| AA-F111 | Archiver / restaurer un projet | Statut INDEX « archivé » + dossier déplacé dans `Projets/_Archives` (rien supprimé) | Statut écrit avant déplacement, remis si échec ; restauration d'un projet usine refusée si un autre projet actif porte son usine ; « archive » sans accent lu comme « archivé » | `apiArchive`, `restaurationUsine_` |
| AA-F112 | Lien direct `?projet=CODE` | Ouvre le projet (depuis le hub) | — | lecture URL |
| AA-F113 | Garde-fous serveur | Projet/dossier/INDEX à la corbeille → refus d'écrire ; INDEX/dossier injoignable → réessai puis « non réglé », jamais de recréation ; taille projet ≤ 40 Mo ; INDEX mis à jour sinon fichier remis à l'état d'avant | — | `projetHorsCorbeille_`, `reessai_`, `parseData_`, `writeProject_` |
| AA-F114 | Affichage propre au poste | Repli, vue, calque, tracé, mode signaux ne créent pas de sauvegarde Drive (ni conflit) ; sélection, zoom, panneaux locaux | `autoarchi.ui`, `autoarchi.vue.<code>` | `commitView` |

### 3.11 Tableur Google Sheets du projet

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F115 | Publier dans le tableur | Classeur `Projets/<code>/<code>__tableur` (créé au besoin), un onglet par table : Lisez-moi, Zones, Réseaux, Équipements, Liaisons com, Signaux, Raccordements, Séquences, Interlocks ; en-têtes avec notes, listes déroulantes (+300 lignes), colonne ID grisée, tout en texte | Refusé tant que le projet n'est pas enregistré ; état relu sous verrou : modifié depuis la dernière publication (empreinte SHA-256 des onglets publiés) ou « en cours d'édition » (B5/D5 de Lisez-moi) → confirmation ; B5/D5 conservés ; onglets utilisateur conservés ; « publication interrompue » mémorisée | `sheetPush`, `sheetTables`, `apiSheetPush`, `sheetWriteTab_`, `sheetInfo_` |
| AA-F116 | Reprendre depuis le tableur | Liste des différences par table (ajouts, suppressions, modifications) → confirmation ; point de restauration ; puis tampon « repris » | Lignes avec ID = mise à jour (positions, essais, rapprochements conservés), sans ID = créées, absentes = supprimées ; références par nom ; colonne « ID liaison » rattache les signaux ; adresses recalculées sauf Libre ; adresses déjà diffusées décalées → listées + case « Conserver les adresses des signaux déjà connus » ; couleurs invalides ignorées ; reprise annulée = classeur reste « modifié » ; **refusée en projet usine tant qu'une affaire est choisie** | `sheetPull`, `apiSheetPull`, `apiSheetAck` |
| AA-F117 | Carte Tableur : état (lien, publié le/par/rev, repris le, modifié, en cours d'édition, interrompu), ⟳ | — | Modifié = date Drive > tampon + 20 s, ou contenu ≠ empreinte | `renderSheetCard`, `apiSheetInfo` |

### 3.12 Dossier d'affaire AutoPilot

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F118 | 📋 Choisir l'affaire dans la liste | Liste des affaires en cours (archivées comptées, non proposées) | Lecture seulement au clic (cache serveur 300 s ; Actualiser = frais) | `affChoisir`, `apiAffaires` |
| AA-F119 | 🔗 Lier à l'affaire choisie / par code | Lien `data.affaireLiee = {code, objet, precision…}` enregistré avec le projet ; précision fixée par le serveur (unique dans l'affaire, -2, -3, jamais réattribuée) | Affaire archivée/introuvable : refus ; lien valable seulement pour CE projet (copie/import doit être relié) ; import, restauration, ↶, autre onglet ne retirent pas le lien | `affRattacher`, `apiAffaireLier` |
| AA-F120 | ➕ Créer l'affaire … et y lier le projet | Code proposé normalisé (« a2026 114 » → A2026-114), code retenu affiché à la frappe ; fiche = nom du projet | Idempotent (le plus ancien dossier gagne) | `affCreer`, `apiAffaireCreer` |
| AA-F121 | ✎ Mettre à jour la fiche | Nom de l'affaire = nom du projet (client, site gardés) ; jamais le code | Publie une fiche corrigée dans le sous-dossier AutoArchi | `affCorriger`, `apiAffaireCorriger` |
| AA-F122 | Choisir une autre affaire (délier) | Retire le lien | Raccourci retiré au prochain enregistrement | `affDelier` |
| AA-F123 | Raccourci du projet dans `Affaires/<code>/AutoArchi/` | Posé/mis à jour à l'enregistrement qui change le lien ou le nom, retiré si lien retiré | Non bloquant (avertissement) ; échecs de retrait mémorisés `AA_RACC_<code>` et retentés | `tenirRaccourciProjet_` |
| AA-F124 | Fichiers publiés pour l'affaire | Liste (date, taille) : 📂 Drive, ⬇ Télécharger (avertit si autre affaire), Ignorer (pour ce projet), « Afficher aussi déjà importés/ignorés » | Lien vérifié dans le fichier enregistré | `apiAffaireDetail`, `apiAffaireFichiers`, `apiAffaireLire`, `apiAffaireNoter` |
| AA-F125 | ⤵ Importer… un fichier d'import d'architecture (AutoTerrain F-13) | Aperçu (contenu, ce qui est remplacé, affaire déclarée, autres projets l'ayant traité) → confirmation → import = « Importer un JSON » (remplacement, point de restauration) ; noté « importé » | Projet usine : complète au lieu de remplacer | `affImp`, `affImporter` |

### 3.13 Projet usine et référence de l'installation

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F126 | 🏭 Choisir l'usine dans l'arbre | Arbre d'organisation (AutoTerrain) lu au clic ; usines déjà prises grisées « déjà : … » | — | `usiArbre`, `apiUsines` |
| AA-F127 | Faire de ce projet le projet usine | `data.usine = {id: usi-…, le, objet: <code>}` ; colonne « Usine » de l'INDEX | Projet non lié à une affaire ; un seul projet actif par usine (contrôle avant et sous verrou à chaque écriture) ; usine retirée de l'arbre / projet archivé : refus ; vaut seulement pour ce projet | `usiLier`, `apiUsineLier`, `usineLibre_`, `usineDe_` |
| AA-F128 | Créer la référence de l'usine à partir de ce projet (copie) | Nouveau projet Drive : mêmes appareils et ids, cartouche neuve (indice A), sans lien d'affaire, essais ni historique | Projet d'origine inchangé | `usiCopier` |
| AA-F129 | Ranger les zones dessinées dans l'arbre (zone ou ligne de l'usine, liste fermée) | Appareil rangé dans la zone dessinée la plus intérieure rangée qui contient son centre, sinon « hors arbre » | Arbre absent → rangement impossible, rien effacé ; nœud inconnu/retiré, ligne hors de sa zone → incohérence signalée ; nom de ligne différent signalé (« nom de la ligne : … ») sans réécriture | `rangement_`, `incoherences_`, `zones[].org` |
| AA-F130 | ➕ Automate depuis l'organisation | En un geste : zone dessinée de la zone de l'arbre (créée ou reprise), cadre de la ligne, automate nommé d'après la ligne (nom, repère), rangés | Une ligne = un châssis = un automate ; ligne déjà dans le dessin grisée ; aucune IP ni modèle inventés ; ↶ annule tout | `orgAuto`, `orgPaletteHtml` |
| AA-F131 | 📤 Publier la référence (propriétaire seul, jamais automatique) | Fichier `autoarchi-installation` 1.3.0 dans `Bibliotheques/AutoArchi/` (précision = id d'usine) bâti depuis le fichier **enregistré** : automates (ifs, coupleurs avec IP, refLite), équipements (automate pilote, `sur`, refEtude), réseaux, canalisations, rangement (`org`), marques, incohérences, sources, facettes copiées ; puis recalcul de la vue du site `site-<usi>.json` | Refus : non propriétaire, projet archivé, révision ≠ enregistrée, pas projet usine, autre projet actif sur l'usine, arbre illisible, usine absente de l'arbre. Ni E/S, ni signaux, ni interlocks. Réponse : compteurs, hors arbre, incohérences, marques ignorées, avertissements | `usiPublier`, `apiUsinePublier`, `referenceUsine_`, `vueSiteApres_` |
| AA-F132 | Ligne « Copie datée » avant publication | Nombre d'appareils qui recevront les facettes des autres apps (vue du site), rapprochés par nom | Vue absente → publication sans facettes + avertissement ; rapprochement id puis nom/repère/IP (mêmes règles que la page), aucune facette AutoArchi, 4096 o/facette | `apiUsineApercuCopie`, `copieSource_`, `facettesPosees_`, `rapprocherFacettes_` |
| AA-F133 | Retirer le statut de projet usine (propriétaire) | `data.usine` retiré, colonne vidée, sous verrou | Révision vérifiée (conflit sinon) ; issue si deux projets ont choisi la même usine | `usiRetirer`, `apiUsineRetirer` |
| AA-F134 | Projet usine archivé | Libère son usine, ne publie plus (boutons grisés, serveur refuse) ; fichier garde l'usine | Restauration refusée si usine reprise par un autre actif | `apiArchive` |
| AA-F135 | Marqueurs d'affaire par appareil (`marques`) | prevuPar, retirePar, modifiePar {code, avant} ; publiés ; illisibles jamais publiés mais signalés | Suivent ↶/versions/autre onglet/tableur/import du même projet ; pas les copies ; n'avancent pas l'indice | `marquesDe_` |
| AA-F136 | Barre « Je travaille pour l'affaire … » | Choix : la référence (aucune affaire) / affaire en cours dont le périmètre cite l'usine ; gardé sur le poste ; 🔄 relit | Ajouter → « prévu par A » ; supprimer → « à retirer par A » (barré) sauf prévu par A (vraie suppression) ; modifier modèle / automate pilote / zone → « modifié par A » avec valeur construite ; revenir à la valeur construite retire le marqueur ; refus si conflit avec B ; « affaire non vérifiée » → aucun marqueur | `travBar`, `travRelire` |
| AA-F137 | Annuler le retrait ; Marquer construit (A) par appareil ; Marquer construit… tout A | Efface « prévu » et « modifié » de A ; « à retirer » proposé à la suppression réelle | ↶ annule | `travAnnulerRetrait`, `travConstruit`, `travConstruitTout` |
| AA-F138 | Sources (retours intégrés) | Liste `data.sources[]` {affaire, app, module, fichier, le} affichée et publiée | Inscrit seulement un retour « tel que construit » entièrement repris ; jamais le JSON d'un autre projet AA ; pas de doublon | `sourcesDe_` |

### 3.14 Compléter le projet usine depuis un fichier

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F139 | Choisir l'affaire (en cours, périmètre = usine ; défaut : barre), 🔍 Chercher ses exports F-13, Voir l'aperçu | Liste des `autoarchi-import` de l'affaire | Serveur vérifie affaire de cette usine, projet usine actif ; F-13 téléchargé puis choisi localement refusé | `cplChercher`, `cplVoir`, `apiUsineF13` |
| AA-F140 | 📂 JSON d'un projet AutoArchi… | Aperçu de fusion | Sert à fusionner plusieurs projets de zone en une référence | `cplOuvrir` |
| AA-F141 | Aperçu ajout/complément | Par réseau, zone, automate, coupleur, équipement, liaison : déjà là (id + nom/adresse, sinon nom, sinon adresse) avec différences cochables ; nouveau (coché, placé à droite, dans sa zone existante) ; conflit (cité, non appliqué) | Rien remplacé ni retiré ; usine, lien, pid jamais du fichier ; séquences, interlocks, annexes, essais, impression non repris ; re-reprise → « déjà là » | `cplAppliquer` |
| AA-F142 | ✚ Compléter le projet usine | Une action (↶ annule tout) puis enregistrement | Projet changé depuis l'aperçu → refus ; F-13 = tel que construit : efface les marqueurs des appareils rapportés, retrait proposé non coché, inscrit dans sources ; JSON AA + affaire choisie : ajouts « prévu par », modèle changé « modifié par » | `cplAppliquer`, `cplFermer` |

### 3.15 Reprises de l'affaire (AutoProcess, PLC IO Lite, existant de site)

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F143 | Carte « Reprises de l'affaire » | Publications à reprendre : `liste-equipements` (AutoProcess) et `liste-automates` (PLC IO Lite), la plus récente de chaque ; projet usine : affaires en cours dont le périmètre cite l'usine + « Existant de la ligne … » (Bibliotheques/PLC-IO-Lite, sans affaire) | Projet lié → son affaire ; projet usine actif → affaires de l'usine ; ailleurs → explication | `repChercher`, `apiReprises`, `reprisesProjet_`, `publicationsSite_` |
| AA-F144 | Voir l'aperçu (équipements d'une étude) | Lignes : déjà là (même id ; sinon même repère → rattacher / ajouter à part / rien), nouveau (genre proposé, zone de l'automate, liaison E/S vers pilote cité ou choisi), STUDY (prévu), à retirer (non coché), cas cités non appliqués (statut inconnu, sans repère ni id, repère répété, id inconnu, repère en double) | Canalisations → liaisons process si deux bouts existent ; tempo/seuil/voie non repris | `repVoir` |
| AA-F145 | Voir l'aperçu (automate PLC IO Lite) | Automate à compléter (repris ou à choisir), modèle CPU (nouveau/différent/identique), stations → coupleurs (id, sinon IP ou nom, id mémorisé ; nouveau coupleur avec maître ; conflit cité), châssis et comptes d'E/S montrés seulement | Sans automate rien n'est repris | `repVoir` |
| AA-F146 | Échanges entre automates (étude 1.2) | « Échanges avec d'autres automates » : un signal par échange proposé décoché sur la liaison entre les deux automates (nom = repère émetteur, BOOL/INT, sens, catégorie État/retour) | Automate de chaque côté = celui rangé dans la ligne, sinon repris par l'étude ; pas de liaison → « créez la liaison A ⇄ B » ; garde le lien à l'échange, jamais réécrit | `repVoir` |
| AA-F147 | ⤵ Reprendre | Une action (↶ annule tout), enregistrement, note « reprise » | Marqueurs (projet usine) : en cours → prévu par / à retirer par / modifié par ; tel que construit → marqueurs effacés, retrait seulement coché, inscrit dans sources ; changement d'automate proposé décoché ; existant de site : sans marqueur, valeur différente décochée, appareil marqué jamais touché | `repReprendre`, `apiAffaireNoter`, `apiUsineSiteLire`, `apiUsineSiteNoter` |
| AA-F148 | Ignorer une publication ; Afficher aussi… | Note « ignorée » ; remet les traitées et plus anciennes | Mémoire site `AA_SITE_<projet>` bornée (dernière version de chaque ligne + fichier noté) | `repIgn`, `repTous` |
| AA-F149 | Bandeau à l'ouverture « Nouveau dans l'affaire : … » | Voir / Ignorer / ✕ (masqué jusqu'à la prochaine ouverture) | Non bloquant ; lecture en échec → pas de bandeau (DIAG_REPRISES) | `repBandeauVoir`, `repBandeauIgnorer`, `repBandeauFermer` |

### 3.16 Paramètres et installation

| N° | Action | Résultat | Règle métier | Fonction(s) |
|---|---|---|---|---|
| AA-F150 | Carte Paramètres / fenêtre « Réglages à faire » (1re connexion) | État des 3 réglages pour tous ; ID, Tester, Enregistrer, ↩ Réglage précédent pour le propriétaire | Dossier de travail (`AA_FOLDER`) et INDEX (`AA_INDEX`) obligatoires, redemandés à chaque ouverture ; AutoPilot (`AUTOPILOT_RACINE_ID`) facultatif, « Plus tard » mémorisé par navigateur ; jamais créés par l'app ; dossier accepté s'il contient `Projets` ou l'INDEX, vide seulement avec « dossier neuf, je confirme » (reçoit `Projets`) ; classeur accepté s'il a l'onglet INDEX signé, vide avec « classeur neuf, je confirme » (reçoit onglet + en-tête) ; changer de dossier exige l'INDEX dans le nouveau dossier ; AutoPilot : exactement Affaires/Archives/Bibliotheques, dossier de travail ni égal ni dedans ; écriture conditionnelle à la révision `AA_REGLAGES_REV` | `regOuvrir`, `regTester`, `regEnreg`, `regPrec`, `regPlusTard`, `apiReglages`, `apiTesterReglages`, `apiEnregistrerReglages` |
| AA-F151 | Pages ouvertes avant un changement de réglage | « Réglages changés depuis l'ouverture de la page : rechargez-la » ; rien écrit | Empreinte FNV des 3 réglages renvoyée en dernier argument de chaque écriture ; empreinte d'installation notée dans la méta locale (copie d'un autre emplacement jamais envoyée) | `gardeReglagesPage_`, `empreinteReglages_`, `empreinteInstallation_` |
| AA-F152 | Vérifier l'installation (Données › Installation) | Version Code.gs attendue (`AA_GS_REQUIRED`), fonctions présentes, accès Drive et Sheets, page servie (lignes, empreinte), contrôle ligne à ligne, charte (état, logos, clés non trouvées du projet), contrôle de collage | Un ✕ dit quoi refaire (recoller, autorisations, nouvelle version de déploiement) | `instCheck`, `installCheck`, `apiCheck` |

---

## 4. Données

### 4.1 Drive (dossier de travail `AA_FOLDER`)
```
<dossier de travail>/
├── Projets/
│   ├── <CODE>/
│   │   ├── <CODE>__autoarchi.json          enveloppe {format/fmt:'automatisme/v1', module:'autoarchi', schema:1, projet, rev, savedAt, savedBy, data}
│   │   ├── <CODE>__tableur                 Google Sheets (publication/reprise)
│   │   ├── Historique/<CODE>__<yyyy-MM-dd_HHmmss>__<jour|ind|ecrasement|restauration|reduction>__rev<n>[__ind-<i>].json
│   │   ├── Annexes/                        pièces jointes (partage domaine en lecture si possible)
│   │   └── Exports/
│   │       ├── <nom liaison>               Google Sheets fiche liaison (Liaison, Signaux, Passerelle, Plan de tests, Schéma)
│   │       └── <CODE>/                     <CODE>__AutoArchi__tableaux (Sheets), <CODE>__AutoArchi__<impression> (Docs), marque export-v1
│   └── _Archives/<CODE>/…                  projets archivés (même structure)
└── _autopilot/ imports.json, precisions.json   (mémoire du bloc affaire)
Classeur INDEX (AA_INDEX), onglet « INDEX », 16 colonnes :
Projet | Nom | Outil | Sauvegarde n° | Modifié le | Modifié par | Équipements | Liaisons com | Signaux | Taille (ko) | Statut (actif/archivé) | Fichier (ID) | Lien | Annexes | Indice document | Usine
(signature = 13 premières colonnes ; colonnes A:C, F, K:L, O:P en texte ; en-tête aux couleurs de la charte)
```

### 4.2 AutoPilot (`AUTOPILOT_RACINE_ID`)
- Lit : `Affaires|Archives/<code>/affaire.json` et sous-dossiers des apps ; arbre `autopilot-organisation` et `autopilot-perimetre` (AutoTerrain) ; vues `Affaires/<code>/projet.json` et `Bibliotheques/site-<usi>.json` ; `Bibliotheques/PLC-IO-Lite/<jour>_SANS-AFFAIRE_liste-automates_<lig-id>-<nom>_<HHmmss>.json` ; `Bibliotheques/RackArchitect/<jour>_SANS-AFFAIRE_rack-catalogue_<HHmmss>.json`.
- Écrit : `Bibliotheques/AutoArchi/<jour>_SANS-AFFAIRE_autoarchi-installation_<usi-id>_<HHmmss>.json` ; fiches créées/corrigées et raccourcis dans `Affaires/<code>/AutoArchi/` ; raccourci vers `Exports/<CODE>`.

### 4.3 Propriétés du script
| Clé | Contenu |
|---|---|
| `AA_FOLDER`, `AA_INDEX`, `AUTOPILOT_RACINE_ID` | IDs des réglages |
| `AA_REGLAGES_REV`, `AA_REGLAGES_MAJ` {le, par}, `AA_REGLAGES_PRECEDENT` {valeurs, derniers, le, par} | Révision et retour arrière des réglages |
| `AA_PROPRIETAIRE` | Adresse du propriétaire (facultative, garde éditeur/paramètres) |
| `AA_JOUR_<code>` | Jour de la dernière copie « jour » |
| `AA_SHEET_<code>` | État du tableur {id, pushedAt/By/Rev, pulledAt/By/Rev, stamp, empreinte, onglets, enCours} |
| `AA_RACC_<code>` | Raccourci d'affaire tenu {c, n, ok, r:[restes à retirer ≤ 5]} |
| `AA_SITE_<projet>` | Décisions de reprise de l'existant {<fileId>: {decision: importe/ignore, le}} |
| `AUTOPILOT_IMPORTS_ID`, `AUTOPILOT_PRECISIONS_ID`, `AUTOPILOT_ORGANISATION_ID` | Indices du bloc affaire |

### 4.4 Format du projet (`data`, page `emptyState` / `normalize`)
```
{ v:1, name, pid, opts:{conf, sigMode}, view:{mode, layers{zones,nets,ip,comm,io,process,terrain}, route, bundle},
  print:{fmt, orient, schema, sig, flow, views{full,net,comm,hw,proc,per}, affaire, indice, auteur, objet, hist[{ind,date,by,kind,note,hash,snap,affaire}],
         logos[], logoCart, logoGarde, photoGarde, zones[], zoneSplit, layers, compact, sec{13 sections}, traces[], traceBloc, scope},
  devices[{id, kind, name, tag, model, note, x, y, ifs[{net, ip, port}], master, on, fold, org?, refCatalogue?, refEtude?, refLite?, marques?{prevuPar, retirePar, modifiePar{code, avant}}}],
  nets[{id, name, proto, vlan, subnet, color, x, y, w}],
  zones[{id, name, x, y, w, h, color, collapsed, org?}],
  links[ comm:{id, type:'comm', a, b, mech, mech2, gw, init(a|b|both), flow(ecrit|lit|client), shared, fam, famA, famB, manA, manB,
               dbATx, dbARx, dbBTx, dbBRx, geATxB/W, geARxB/W, geBTxB/W, geBRxB/W, offAB, offBA, label, wd, fallback, status, statusAt, statusBy,
               signals[{id, dir(ab|ba), name, cat, type, src, dst, gwm, desc, pair, fwd, de[], show}]}
         io:{id, type:'io', a, b, label} | process:{id, type:'process', a(amont), b, label} ],
  seqs[{id, name, desc, steps[{id, from, to, sig, text, cat, val, note}]}],
  ilks[{id, eq, action, type, sig, text, val, note}],
  annexes[{id, name, kind(url|file), cat, note, ref, mime, size, at, by, url, fileId}],
  tests{<clé>: {r: OK|KO|NA, note, at, by}}, recon{<plcId>: {date, fichier, résultats}},
  affaireLiee?{code, objet, precision, …}, usine?{id:'usi-…', le, objet}, sources?[{affaire, app, module, fichier, le}] }
```
- JSON exporté : `_meta` (application, date, indice, projet) + `annexFiles` éventuels (HTML seul).
- Référence publiée `autoarchi-installation` 1.3.0 : `{fmt, module, moduleVersion, schema, id:'ins-…', createdAt, updatedAt, auteur, affaire:null, app, data:{usine, automates[{id, nom, tag, modele, kind, org, marques, ifs[{reseau, ip}], coupleurs[{id, nom, modele, ip, marques, refLite?, facettes?}], facettes?}], equipements[{id, kind, nom, tag, modele, org, marques, automate, sur, refEtude?, facettes?}], reseaux[{id, nom, proto, vlan, subnet}], canalisations[{de, vers, label}], incoherences[{org, message}], sources[], copie?}}`.

### 4.5 Stockage navigateur
`autoarchi.v2` (mode fichier), `autoarchi.gas.<code>`, `autoarchi.gas.meta.<code>` (empreinte d'installation, rev), `autoarchi.gas.last`, `autoarchi.pids`, `autoarchi.lastExport.<pid>`, `autoarchi.print.pref`, `autoarchi.ui`, `autoarchi.vue.<code>`, points de restauration (25/projet), copies `…illisible.<date>`, préférence « Plus tard » des réglages, affaire choisie dans la barre « Je travaille pour » (par poste/projet).

---

## 5. Échanges avec les autres modules

| Sens | Avec | Objet | Contrat / module |
|---|---|---|---|
| Lecture | AutoTerrain | Arbre d'organisation (usines, zones, lignes) et périmètres d'affaire | `autopilot-organisation`, `autopilot-perimetre` (AutoTerrain seul écrivain) |
| Lecture | AutoTerrain | Export d'architecture F-13 (import JSON local ou fichier publié dans l'affaire) | `autoarchi-import` (AFFAIRE_LIT) |
| Lecture | AutoProcess | Équipements (et canalisations, échanges 1.2) d'une étude | `liste-equipements` 1.1/1.2 |
| Lecture | PLC IO Lite | Résumé d'automate (affaire) ; existant d'une ligne (sans affaire) | `liste-automates` 1.1 / 1.2 § 3 bis |
| Lecture | RackArchitect | Catalogue réseau (modèles de switch, passerelle, routeur, pare-feu) | `rack-catalogue` |
| Lecture | Bloc commun | Vues consolidées (facettes des autres apps) | `autopilot-projet` (affaire), `site-<usi>.json` |
| Écriture | Toutes (AutoProcess, PLC IO Lite, AutoTerrain) | Référence de l'usine (copie datée des facettes, sources) puis recalcul vue du site | `autoarchi-installation` 1.3.0 dans `Bibliotheques/AutoArchi` |
| Écriture | Dossier d'affaire | Création/correction de fiche, raccourcis projet et exports, mémoire imports/précisions | `autopilot-affaire`, `autopilot-imports`, `autopilot-precisions` |
| Entrée | Hub | Lien `?projet=CODE` | — |
| Partage | AutoProcess | Fichier « Charte » (même format AP_CHARTE) | — |
| Sorties outils | TIA Portal, Proficy ME, Red Lion Crimson | Sources .db, CSV PME, CSV adresses, CSV mappage | — |

---

## 6. Fonctions d'éditeur

| Fonction | Rôle | Verdict |
|---|---|---|
| `doGet` | Sert la page avec la charte injectée | **Conserver** (point d'entrée) |
| `etatAutoArchi` | Emplacements, nb projets, 5 derniers enregistrements | Conserver (diagnostic simple) |
| `reindexerDrive` (→ `apiReindex_`) | Ajoute à l'INDEX les JSON de Projets/_Archives non indexés (date/auteur de l'enveloppe) | **Conserver** (réparation) |
| `DIAG_REGLAGES` | Source, nom, accès, corbeille, signature des réglages ; propriétaire | Conserver |
| `DIAG_AFFAIRES` / `APPLIQUER_AFFAIRES` | État dossier d'affaire (doublons, mémoire, précisions, projets liés) / range les doublons créés par AA (`CONFIRMER_AA_AFFAIRES`) | Conserver (maintenance commune) |
| `DIAG_USINE` | Projets usine, usine en double, colonne en écart, appareils non rangés, org inconnus, marqueurs illisibles ou d'affaire archivée | Conserver |
| `DIAG_REPRISES` | Publications à reprendre par projet, échecs de lecture | Conserver |
| `DIAG_VUE_FACETTES` | Vues lues, objets avec facette d'une autre app, anomalies | Conserver |
| `DIAG_CATALOGUE_RACK` | Fichier en vigueur du catalogue, modèles par type | Conserver |
| `DIAG_COPIE_DATEE` | Ce que copierait la prochaine publication | Conserver |
| `DIAG_EXPORTS` | Service Drive v3, exports par projet (marque, modifiés, homonymes) | Conserver |
| `DIAG_PROPRIETES_ORPHELINES` / `APPLIQUER_PURGE_PROPRIETES_ORPHELINES` | Clés `AA_JOUR_/AA_SHEET_/AA_RACC_/AA_SITE_` orphelines / purge (`CONFIRMER_AA_PURGE_PROPRIETES`) | Conserver si le stockage reste en propriétés ; à revoir sinon |
| `DIAG_CHARTE` | État de la charte + clés `builtin:` des projets non résolues | Partie charte : conserver ; partie `builtin:` : **outil de migration** (anciens projets) — à garder tant que des projets pré-charte existent |
| `APPLIQUER_RACCOURCIS` | Pose le raccourci des projets liés avant L1-AA-27 et retente les retraits en échec (`CONFIRMER_AA_RACCOURCIS`) | Rattrapage historique = **migration** ; la reprise des retraits en échec est à intégrer au fonctionnement normal |
| `DIAG_COLLAGE`, `verifierAutoArchi`, `manifesteCollage_`, `collageResume_` | Vérifie que les fichiers ont été collés à l'identique (empreinte AA_LINES) | **Ne pas reconduire** si le déploiement devient outillé (clasp/CI) ; sinon équivalent minimal |
| Garde `gardeEditeur_` (active = effective, + `AA_PROPRIETAIRE`) | Empêche l'appel des fonctions d'éditeur depuis la page | **Conserver le principe** |
| Constantes `CONFIRMER_*` (dans `Confirmations.gs` en méga-app) | Mode « rapport seul » des APPLIQUER_ | Conserver le principe dry-run |

---

## 7. Points de vigilance pour la réécriture

1. **Page monolithique de 8 500 lignes** : modèle, rendu SVG, routage de liaisons, impression, tableur, affaire, usine, traçage dans un seul fichier ; prévoir un découpage, mais garder le comportement exact des calculs d'adresses (S7 alignement, GE blocs de 200, Modbus) et du traçage (règles de rebond).
2. **Code dupliqué page ↔ serveur** volontairement synchronisé par tests : `TAILLES_APPAREILS`/`KINDS`, `rangement_`, `driverMap/ownerOf`, `vueRapprocher` ↔ `rapprocherFacettes_`, `repNorm`, `vueTexte`. Dans la réécriture, un module partagé unique.
3. **Révision optimiste + verrou + empreinte des réglages** sur chaque écriture (dernier argument `emp`, 6e argument implicite `confirme` de `apiSave` lu par `arguments[5]`) : signatures d'API fragiles à normaliser.
4. **Fiabilité Drive** : corbeille contrôlée à chaque écriture, jamais de recréation de dossier/INDEX, réessai unique, INDEX en échec → fichier remis à l'état d'avant, copies de version avant écriture, élagage par corbeille. À conserver intégralement.
5. **INDEX = source de vérité de la liste et de la révision** (pas le fichier) ; colonne Usine dérivée du fichier. Lecture « archive » sans accent.
6. **Propriétés de script** comme stockage d'état par projet (quota 9 Ko/valeur, 500 Ko total) : `AA_SHEET_`, `AA_RACC_`, `AA_SITE_`, `AA_JOUR_` ; mémoire site bornée. Envisager un fichier d'état.
7. **Mode dégradé « fichier HTML seul »** et **export HTML embarqué (RO/éditable, confidentiel nettoyé)** : deux modes d'exécution à préserver.
8. **Synchronisation locale/Drive** riche (envoi différé 3 s, 45 s de délai, reconnaissance de sa propre sauvegarde après F5, deux onglets, chargement sur poste neuf, poll 3 min) : nombreux cas limites à rejouer en recette.
9. **Indice documentaire** : n'avance qu'à l'édition, hash du contenu hors réglages d'affichage, objet obligatoire, instantané pour le diff, indices séparés par Dossier d'affaire.
10. **Projet usine** : invariant « un seul projet actif par usine » vérifié à la création, à chaque écriture, à la restauration, à la publication ; `data.usine.objet` et `affaireLiee.objet` doivent égaler le code (copie ≠ original).
11. **Marqueurs d'affaire** : règles de pose/refus/effacement complexes (barre « Je travaille pour », reprises en cours vs tel que construit, existant de site sans marqueur) — à spécifier en tests avant réécriture.
12. **Aide intégrée** (28 rubriques, `DOC_SECTIONS`) = spécification la plus à jour ; la réécrire en même temps.
13. Sécurité : aucune ID Drive dans les messages (`messageSansId_`), annexes servies uniquement depuis le dossier Annexes du projet, échappement HTML systématique, JSON injecté via `jsonPourPage_`.
14. Limites Apps Script : DIAG coupés à 4 min 30 ; tailles (projet 40 Mo, annexe 20 Mo, facette 4 Ko).
15. Dépendance au **service avancé Drive v3** pour Google Docs (refus clair sinon).
