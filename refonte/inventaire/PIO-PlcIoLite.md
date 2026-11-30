# Inventaire fonctionnel — PLC IO Lite / PLC IO Configurator (préfixe PIO)

Référence : AutoPilot v19. Sources lues : `split/bureau/M_PIO.gs` (serveur, ~12 200 lignes), `src/bureau/pages-drive/PIO_*.html` (17 pages, ~43 900 lignes), `inv/api-surface.json`.
Cet inventaire sert de cahier de recette : chaque ligne PIO-Fxx doit être vérifiée sur la refonte.

> Hors périmètre de cet inventaire (une ligne chacun) : la mécanique d'emballage `MONDE_PIO` / `M_PIO_()` / Proxy en tête et en fin de fichier ; les blocs communs **AFFAIRE_** (dossier d'affaire, serveur, v2026-11-10.2), **COLLAGE_** (contrôle des fichiers collés, utilisé par `verifierFichiers`), **EXPORT_** (exports Google Sheets / Docs, v2026-10-25.1), ainsi que les blocs navigateur communs `SUITE` (socle SuiteNav, en tête de PIO_Modele), `AFFAIRE` (PIO_AffaireNav) et la zone « atelier » (noyau pur Contrôles / Nomenclature copié de `_suite/atelier/`). Ils sont partagés par les 5 modules et doivent être inventoriés une seule fois au niveau suite ; ce document ne décrit que ce que PIO en fait.

---

## 1. Rôle du module et utilisateurs

- **Rôle** : configurateur matériel d'automate GE / Emerson **PACSystems RX3i, Series 90-30 et VersaMax** : de la bibliothèque d'équipements types (moteur, vanne, capteur…) jusqu'à la **liste d'E/S adressée** (repères, adresses %I/%Q/%AI/%AQ, voies), aux **exports automate** (Proficy/PAC ME, TIA, Schneider), au **carnet de bornes électricien**, à la **nomenclature** et à la **synthèse/diagnostic** imprimable.
- Gère châssis, alimentations, CPU, coupleurs, stations PROFINET déportées (PNS), nœuds de bus de terrain, cartes d'E/S, armoires ; génère les points d'E/S par instanciation de modèles avec des règles de nommage ; affecte les points aux voies ; suit le revamping (statuts Nouveau / Existant / Reprise / À déposer / Étude).
- S'intègre à la suite AutoPilot : dossier d'affaire commun (liens, fiche, publications), propositions d'étude d'AutoProcess, reprise de l'automate depuis la référence AutoArchi, rattachement à une ligne d'usine (organisation AutoTerrain), publication du résumé d'automate et de la Liste E/S (MES).
- **Utilisateurs** : automaticiens (étude, configuration, export PAC ME), chargés d'affaires (liens d'affaire, publications), électriciens / tableautiers (carnet de bornes, nomenclature), propriétaire du projet Apps Script (réglages, fonctions d'éditeur).
- Titre de page : « PACSystems RX3i & VersaMax Hardware Architect » ; nom dans la suite : `PLC-IO-Lite` (AFFAIRE_MOI) ; aide : « PLC IO Configurator Lite ».

---

## 2. Écrans / vues (arbre)

```
Page unique (doGet → Index + 14 fichiers de script inclus dans l'ordre :
Modele, Catalogue, Echanges, Symboles, [AffaireNav facultatif], AffaireFenetre, PropositionEtude,
RepriseAutomate, Controles, Nomenclature, FaceAvant, Assistant, Adressage, Armoires, Interface ;
facultatifs : Aide, Charte)
├── Bandeaux haut de page
│   ├── Bandeau rouge « Le dossier Drive de Lite a changé » (+ 🔄 Recharger la page, verdict « travail gardé / à exporter »)
│   ├── Bandeau bleu « Proposition d'étude AutoProcess » (Voir / Plus tard / ✕)
│   └── Bandeau vert « Nouveau dans l'affaire » (référence AutoArchi : Voir / Ignorer / ✕)
├── En-tête
│   ├── Nom du projet, pastille synchro Drive (✓ / ● modifié / ● pas encore sur Drive / ⚠ Drive plus récent),
│   │   pastille Drive (☁️ Connecté / 💻 Local / ⚠️ Erreur / dossier changé), chemin 🏭 usine › zone › ligne
│   └── Boutons : 🛡 Contrôles (badge N), 📁 Projets Drive, 💾 Enregistrer sur Drive, 📚 Catalogues, ⚙ Paramètres,
│       🔗 Affaire, ↩️ Annuler (compteur), ↪️ Rétablir, 🕘 Historique, ❓ Aide, 📂 Importer JSON, 💾 Exporter JSON
├── Onglets
│   ├── 1. 🔌 Équipements de base
│   ├── 2. 📦 Modèles composites
│   ├── 3. 🖧 Racks & Stations PME
│   ├── 4. 🖼️ Visualisation Racks & LED I/O (vue LED | vue Face avant)
│   ├── 5. 🔲 Schéma Bloc & Archi Terrain
│   ├── 6. 🚀 Instanciation & Plages
│   ├── 7. 📋 Table d'I/O (badge nombre de points)
│   └── 8. 🩺 Synthèse & Diagnostic (panneau Contrôles + bilan)
├── Fenêtres (modales)
│   ├── 📁 Projets Google Drive · 🕘 Historique · ⚙ Paramètres · 🔗 Affaire AutoPilot (+ section 🏭 Usine / ligne)
│   ├── 📥 Proposition d'étude AutoProcess · ⤵ Reprendre l'automate (référence AutoArchi)
│   ├── 📚 Catalogues séparés · 🎛️ Gestionnaire de catalogue matériel (5 onglets)
│   ├── ✏️ Modifier carte · ✏️ Modifier châssis · ✏️ Modifier station PNS · ✏️ Modifier point d'E/S · 🔍 Détails de la voie
│   ├── 📥 Import tags PME (CSV/TXT) · ⚡ Auto-affecter · 🧹 Compacter · 🔢 Proposer les adresses
│   ├── 📄 Avant l'export : ce qui change dans l'automate · ⚡📊 Carnet de bornes · 📋 Nomenclature (3-4 onglets)
│   ├── 🖨️ Imprimer / PDF synthèse · ✨ Assistant de dimensionnement (étapes)
│   └── Écran rouge « projet enregistré sur ce poste illisible » (récupération)
└── Pleine page d'aide : `<URL>?page=aide` (et panneau latéral ❓ / icônes « ? » par bloc)
```

### 2.1 En-tête (global)
- Voit : nom du projet, état Drive, état de synchronisation, rattachement ligne d'usine, badge Contrôles (erreurs/avertissements).
- Actions : ouvrir Contrôles ; Projets Drive ; Enregistrer ; Catalogues ; Paramètres ; Affaire ; Annuler / Rétablir / Historique ; Aide ; Import / Export JSON du projet. Échap ferme toute fenêtre.

### 2.2 Onglet 1 — Équipements de base
- Formulaire « Définition d'un équipement type » : nom (unique, sans casse), catégorie (Actionneur, Capteur, Instrumentation, Sécurité, Autre), symbole SVG (≈20 symboles industriels : moteur, vérin, vanne, pompe, cuve, convoyeur, ventilateur, résistance, coffret, FDC, ZS, BP, AU, commutateur, pressostat, PT100, débitmètre, niveau, transmetteur pression) ou image personnalisée (fichier PNG/JPEG/GIF/WebP réduit, SVG converti, ou URL https).
- Lignes de signaux : code mnémonique, nature DI/DO/AI/AO, type PAC ME (BOOL/INT/REAL/DINT/WORD), symbole/image du signal, désignation, « Dans le repère » (règle de nommage catalogue : texte, masqué si rôle, place). Boutons ➕ Ajouter un signal, Enregistrer / Mettre à jour, Annuler la modification.
- Liste « Équipements répertoriés » : ✏️ modifier, 🗑️ supprimer (retire aussi des composites et supprime ses règles), badge « propre au projet ».

### 2.3 Onglet 2 — Modèles composites
- Formulaire : nom du composite, éléments (équipement, quantité, rôle facultatif G/D/O/F…), ➕ Intégrer un équipement, Enregistrer.
- Champ « Rôles écrits autrement dans les repères » (table commune : O=OUV, F=FER) + 💾 Rôles.
- Liste « Modèles composites disponibles » : ✏️, 🗑️.

### 2.4 Onglet 3 — Racks & stations
- Boutons de tête : ✨ Assistant, 🎛️ Gérer le catalogue, ⤵ Reprendre l'automate.
- Section Armoires (liste, créer, modifier, supprimer, affecter châssis/stations).
- ➕ Ajouter un châssis d'extension : numéro (1-7), modèle châssis (+ lien ➕ Gérer catalogue), alimentation slot 0.
- ➕ Ajouter une station PROFINET : nom (Device Name), numéro, IP, tête de réseau ; indicateur contrôleur PROFINET trouvé / « ⚠️ Aucun contrôleur PROFINET ».
- 🌐 Nœuds réseau (esclaves de bus de terrain) : carte maître, nom, adresse/n° esclave, protocole, référence constructeur, désignation ; ajouter / modifier / annuler ; liste.
- 🔧 Modules système : châssis, type (COM / CPU / PSU), référence, slot (premier libre proposé) ; ajouter / modifier / supprimer (PSU/CPU non supprimables) ; liste.
- ➕ Insertion de carte d'E/S : destination (châssis, station, nœud), slot, catalogue filtré par compatibilité, adresse de départ (centaine libre proposée), voies de réserve, nombre de voies (bloc générique), champs bloc sorties pour carte mixte ; cadre « informations électriques » (communs, raccordement, isolement).
- 🌳 Arborescence Proficy Machine Edition interactive (✏️ / 🗑️ par élément).
- 📊 Tableau « Cartes configurées et plages d'adresses » (emplacement, slot, référence, type, voies, occupation/réserve, communs, adresse début/fin, actions) + filtre texte + ↗ Google Sheets.

### 2.5 Onglet 4 — Visualisation racks & LED
- Barre : 📥 Importer tags PME, ⚡📊 Carnet de bornes, 📸 Exporter visuel PNG, 🖨️ Imprimer/PDF (+ ↗ Google Docs), 🔄 Actualiser.
- Filtres : châssis, statut de voie (utilisées/libres/réserve), nature. Légende.
- Sélecteur « Vue : LED | Face avant ». Vue LED : une LED par voie, clic = fenêtre de voie (affecter / désaffecter / supprimer le point). Vue face avant : SVG par châssis et station, cadre rouge/orange selon contrôles, clic carte = encart (Modifier, Retirer, Voir ses voies), clic emplacement vide = pose rapide, sélecteur d'armoire.

### 2.6 Onglet 5 — Schéma bloc & architecture terrain
- Barre : 📸 Exporter tous en PNG, 🖨️ Imprimer/PDF (+ ↗ Docs), 🔄 Actualiser.
- 🧩 Règles de regroupement du projet : mode, séparateur, n° de segment, longueur de préfixe, regex, champ, clé par défaut ; aperçu ; ✅ Appliquer au projet ; ↩️ Revenir à l'heuristique.
- Filtres : mode Instances / Catalogue types, disposition pleine largeur / grille 2 colonnes, densité confort / compacte, puces de statut (6), puces de nature (4), liste déroulante d'équipements à cocher (recherche, tout cocher/décocher), recherche rapide, réinitialiser. Statistiques.
- Schémas blocs par équipement (cartes de signaux, symboles, voies) ; export SVG/PNG par bloc ; tableau Étude dépliable.

### 2.7 Onglet 6 — Instanciation & plages
- Type d'entité (composite / équipement), sélection, préfixe/racine, indice début / fin, pas, padding (0/2/3).
- Formatage des tags : doublon de signal (index après signal / à la fin / aucun), ordre (Signal_Repère / Repère_Signal), séparateur (_ . - aucun), casse, identifiant d'installation + place (4 choix), longueur max (32), contrôle des caractères (PAC ME / aucun), règles du catalogue (appliquer / ignorer).
- 📤 Exporter les règles, 📥 Importer des règles, 🔎 Vérifier les repères du projet.
- Statut d'intégration initial (5 choix) et lot / chantier / zone.
- Aperçu des tags de la 1ʳᵉ instance (⛔ / ⚠️) ; bouton Générer.

### 2.8 Onglet 7 — Table d'I/O
- Filtre texte, nature (dont ↔ Échanges), statut (6), tri (10 critères) + tri par clic d'en-tête.
- Boutons : 📥 Importer tags PME, ⚡ Auto-affecter, 🧹 Compacter, 🔢 Proposer les adresses, ⚡ Carnet, 📋 Nomenclature, 🔗 Liste E/S (MES), 📤 Publier dans l'affaire, format d'export (Proficy / TIA / Schneider / Standard) + 📄 Exporter, 📋 Copier, 🗑️ Tout vider, ↗ Google Sheets.
- Lignes : n°, statut éditable (liste) + lot + « 🔗 Réf » de l'original, tag, nature, type, adresse éditable en cellule (⚠️ Doublon, désactivée pour un point réseau), emplacement/chemin, voie, désignation, actions ✏️ / 🧬 Étude / 🗑️.

### 2.9 Onglet 8 — Synthèse & diagnostic
- Barre : 🖨️ Imprimer/PDF, ⚡ Auto-affecter, 📄 Exporter rapport audit, 🔄 Réanalyser.
- Panneau Contrôles (constats par gravité, remède, « localiser ») + « Bilan par châssis et station ».
- Sections : score de santé & résumé exécutif ; matrice de revamping & bilan d'intégration (+ comparateur Étude/Reprise) ; grille KPI matériel ; capacité DI/DO/AI/AO ; état châssis & stations ; bilan fond de panier +5 V / +3,3 V / +24 V ; points de vigilance ; tags non affectés / orphelins avec actions directes.

### 2.10 Fenêtres principales
- **📁 Projets Drive** : liste (ouvrir, 🗑️ corbeille), 🔄 Actualiser, Nouveau projet vierge (nom + ➕ Créer), Ouvrir l'exemple, Enregistrer une copie sous….
- **🕘 Historique** : 10 derniers états (heure, action, projet, nb d'E/S) + « Revenir ici ».
- **⚙ Paramètres** : 3 cartes (dossier de Lite, dossier AutoPilot, classeur INDEX) : état, 🔍 Tester, 💾 Enregistrer, ↩ Réglage précédent, cases « dossier neuf / classeur neuf, je confirme », Plus tard (1ʳᵉ connexion).
- **🔗 Affaire** : affaires liées (code, désignation, état, active), 📋 Choisir dans la liste, créer (code normalisé + fiche), 🔗 Lier, ➕ Lier une autre, ✂ Délier, ✎ Corriger la fiche, fichiers publiés (📂 Drive, ⬇ Télécharger, Ignorer, afficher ignorés), 📤 Tel que construit, 🔄 Actualiser ; section 🏭 Usine / ligne (📋 Choisir la ligne, 🏭 Rattacher, ✂ Détacher).
- **📚 Catalogues** : Bibliothèque commune (état ☁️/⚠️, ⬇️ Insérer, 🗑️, modèles propres au projet, ⬆️ Publier équipements / composites, Enregistrer maintenant / Réessayer), Équipements (export/import JSON, 💾 Drive), Composites (idem), Règles de nommage du catalogue (résumé, export, import), Matériel automate (🔄 Recharger depuis Drive), 📦 Exporter bibliothèque complète.
- **🎛️ Catalogue matériel** : onglets Cartes d'E/S / Alimentations / CPU & contrôleurs / Têtes PNS / Châssis ; recherche, filtre famille ; ➕ Nouveau, ✏️, 📋 dupliquer, 🗑️ ; formulaire repliable ; 💾 Sauvegarder sur Drive, 📤 Exporter JSON, 📂 Importer JSON, ↩️ Annuler l'import, 🔄 Rétablir usine.
- **⚡📊 Carnet de bornes** : choix .xlsx / Google Sheets (+ lien ↗ Ouvrir) / CSV (lot) ; Lancer.
- **🖨️ Impression synthèse** : 10 sections à cocher (en-tête, score, matrice revamping, KPI, capacité, châssis/stations, vigilance, schémas blocs, fond de panier, tags non affectés), Tout cocher/décocher, case Charte, page de garde, orientation, format A4/A3, Imprimer ou « Document imprimable » (onglet dédié).

---

## 3. Fonctionnalités

### 3.A Démarrage, stockage local, synchronisation
- **PIO-F01** Ouvrir l'application → assemblage de la page ; fichier manquant = page d'erreur qui nomme le fichier et renvoie à `verifierFichiers` ; Aide et Charte facultatives (sans Aide, les « ? » disent quoi installer). `doGet`, `include`, `includeFacultatif`, `_pageErreurAssemblage_`.
- **PIO-F02** Démarrage en un aller-retour → catalogues (matériel, équipements, composites, règles de nommage), dernier projet du dossier, nom du dossier, jeton de dossier, auteur (adresse active), URL de l'app ; échec = catalogue usine de repli et pastille ⚠️. `apiBootstrap`, `_getLatestProject_`, `onBootstrapLoaded/Failed`, `initApp`.
- **PIO-F03** Mode local (page hors Apps Script) → tout reste sur le poste, pastille 💻. `isGoogleAppsScriptEnvironment`.
- **PIO-F04** Sauvegarde automatique locale du projet à chaque modification (clé `PLC_ARCHITECT_PME_MULTIRACK_V14`) ; copie d'urgence ; quota dépassé = message rouge persistant, jamais de faux « succès ». `saveData`, `loadData`, `recoverEmergencyBackup`, `sauverPuisAnnoncer`.
- **PIO-F05** Projet local illisible → écran rouge de récupération : télécharger la copie `PLC_PROJET_ILLISIBLE_….txt`, afficher le texte, purger ; aucune écriture ni appel Drive avant choix. `afficherEcranRecuperation`, `telechargerProjetIllisible`, `purgerProjetIllisible`.
- **PIO-F06** Copie locale illisible du catalogue matériel / de la bibliothèque → recopiée sous `…_CORROMPU(_n)`, signalée ; l'usine affichée est provisoire (ni écrite ni publiée). `signalerCleCorrompue`, `copierCleIllisible`.
- **PIO-F07** Pastille de synchronisation projet ↔ Drive (empreinte d'état, base Drive) ; au rechargement, version Drive plus récente ouverte si pas de modif locale, sinon modifs gardées et pastille ⚠. `empreinteProjet`, `majPastilleDrive`, `lireSynchroDrive`, `reprendreSynchroDuFichier`.
- **PIO-F08** Jeton de dossier : chaque écriture renvoie l'empreinte du dossier ; dossier changé = refus « Rien n'a été écrit », bandeau rouge, page bloquée en écriture ; page sans jeton (démarrage raté) = refus `pageSansJeton` ; vérification « votre travail est-il gardé sur ce poste ? » avant rechargement. `_jetonDossier_`, `_refusPageObsolete_`, `marquerPageObsolete`, `travailNonGardeSurLePoste`, `rechargerPageApresVerification`.
- **PIO-F09** Réglages manquants à la 1ʳᵉ connexion → ⚙ Paramètres s'ouvre seul pour le propriétaire, limité aux réglages manquants ; « Plus tard » (dossier Lite redemandé à chaque ouverture, les 2 facultatifs plus demandés sur ce navigateur). `verifierPremiereConnexion`, `reglagesADemander`, `reglagesPlusTard`.
- **PIO-F10** Préférences d'affichage mémorisées dans le projet (`uiSettings` : disposition, densité, filtres…). `persistUiSettings`, `restoreUiSettings`.

### 3.B Projets Drive
- **PIO-F11** 💾 Enregistrer sur Drive → nom demandé au 1ᵉʳ enregistrement ; contrôle d'intégrité préalable (enregistrer quand même / aller au diagnostic) ; fichier JSON dans le dossier de Lite ; description du fichier = signature (auteur, date). `saveActiveProjectToDrive`, `apiSaveProject`, `apiSaveProjetCoeur_`.
- **PIO-F12** Anti-écrasement : mise à jour refusée si le fichier Drive a changé depuis `baseLastUpdated` ou si la base est inconnue → comparaison des deux versions (nb E/S, cartes, date, auteur, **E/S en place qui changeraient**) puis confirmation « Remplacer sur Drive, N E/S en place changent ». `demanderEcrasement`, `comparaisonVersions`, `ecartsEsEnPlaceDrive`, `_resumeVersionDrive_`.
- **PIO-F13** Renommage / homonyme : jamais vers le nom d'un autre projet du dossier (refus avant écriture). `apiSaveProjetCoeur_`.
- **PIO-F14** Fichier lié introuvable ou à la corbeille → nouveau fichier créé et dit ; panne Drive → rien créé (pas de fourche). `_fichierPourEcriture_`.
- **PIO-F15** Règle D15 : seuls les projets posés **directement** dans le dossier de Lite sont ouverts / écrasés / mis à la corbeille ; exports et catalogues jamais pris pour des projets. `_estDans_`, `_nomDeProjetPossible_`, `_estProjet_`, `_estExport_`.
- **PIO-F16** Verrou de script non bloquant (« un autre enregistrement est en cours »). `_acquireLock_`.
- **PIO-F17** Lister les projets Drive / ouvrir un projet (remplace l'état, instantané avant) / mettre à la corbeille (jamais suppression définitive, sous verrou). `apiListProjects`, `apiLoadProject`, `apiDeleteProject`, `loadDriveProjectById`, `deleteDriveProjectById`.
- **PIO-F18** Nouveau projet vierge (châssis 0 IC695CHS012 + PSA040 slot 0 + CPE310 slot 2, sans carte ni E/S ; instantané avant) / Ouvrir l'exemple (châssis, coupleur PROFINET, station, 3 cartes) / Enregistrer une copie sous (E/S comprises, nouveau fichier, liens non repris). `creerNouveauProjet`, `projetVierge`, `ouvrirProjetExemple`, `saveAsNewDriveProject`.
- **PIO-F19** Classeur INDEX Projets tenu à chaque enregistrement (ligne : ID fichier, nom, création, maj, auteur, taille, URL) ; non réglé / invalide = avertissement non bloquant. `_majIndexSpreadsheet_`.
- **PIO-F20** Import JSON projet (enveloppe `PLC_IO_CONFIGURATOR_PROJECT` 1.0→1.3 ou ancien format brut) → migration, instantané, aucun fichier Drive lié (le 1ᵉʳ 💾 crée le sien), annonce du nombre d'E/S adressées remplacées. Export JSON `PROJET_<nom>_<date>.json` (schéma 1.3 si armoires, sinon 1.2). `importData`, `exportData`, `normalizeData`.

### 3.C Annuler / Rétablir / Historique
- **PIO-F21** Instantané de l'état complet avant chaque action lourde (liste : tout vider, supprimer point, compacter, auto-affecter, générer, désaffecter, affecter sur voie occupée, imports CSV/JSON/règles, supprimer/remplacer/modifier carte, supprimer châssis/station/nœud/module système, ouvrir projet, rechargement Drive, suppression modèle bibliothèque, réalignement bibliothèque, propositions, reprise, assistant, adressage, armoires). `prendreInstantane`.
- **PIO-F22** ↩️ Annuler pas à pas (question rappelant l'action et l'heure), ↪️ Rétablir (vidé à toute nouvelle action lourde et au rechargement), 🕘 Historique 10 états, « Revenir ici » (copie d'abord l'état actuel) ; état d'un autre projet = rouvre ce projet. `annulerDerniereAction`, `retablirAction`, `restaurerInstantane`, `renderHistorique`.
- **PIO-F23** Un retour arrière **garde** les liens d'affaire, le rattachement et la mémoire d'export actuels du même fichier Drive (ne ressuscite ni ne retire) ; si des E/S en place changent, liste « actuelle → restaurée » et bouton « Revenir, N E/S en place changent ». `lienGardeALaReprise`, `rattachementGardeALaReprise`, `exportGardeALaReprise`, `ecartsEsEnPlaceEtats`, `montrerRetourEtat`.
- **PIO-F24** Historique persistant (~2,5 Mo, `PLC_INSTANTANES`), au-delà conservé en mémoire jusqu'à fermeture (signalé). `ecrireInstantanes`, `libererStockageInstantanes`.

### 3.D Bibliothèque commune (équipements, composites) et règles de nommage catalogue
- **PIO-F25** Créer / modifier / supprimer un équipement (nom unique sans casse, signaux code/nature/type/désignation/symbole/image) ; type suit la nature (TOR=BOOL, ANA=INT ou REAL) ; suppression retire des composites et des règles. `saveEquipment`, `editEquipment`, `deleteEquipment`, `handleIoTypeChange`, `typeDonneeParDefaut`.
- **PIO-F26** Image personnalisée : fichier réduit (PNG/JPEG/GIF/WebP, SVG converti) ou URL https ; http/relatif/autre format refusé à la saisie ; image refusée déjà présente = non affichée mais conservée, listée au diagnostic. `resizeImageFileToDataUrl`, `imageAcceptee`, `imageSure`, `rapportImagesRefusees`.
- **PIO-F27** Créer / modifier / supprimer un composite (éléments, quantité, rôle). `saveComposite`, `editComposite`, `deleteComposite`.
- **PIO-F28** Table des rôles écrits autrement (O=OUV…) commune au catalogue. `enregistrerRolesSaisis`, `definirRoles`, `traduireRole`.
- **PIO-F29** Règles de nommage par signal (texte ≤16 car. remplaçant le code, masqué si rôle, place devant/derrière), prioritaires sur le projet sauf « Ignorer pour ce projet » ; stockées dans `regles_nommage.json`. `definirReglesModele`, `regleSignalCatalogue`, `reglesCatalogue`.
- **PIO-F30** Bibliothèque partagée par tous les projets : envoi Drive automatique ~1,5 s après modification ; hors ligne = file au prochain démarrage ; état ☁️ / ⚠️ / échec (Enregistrer maintenant / Réessayer). `planifierPublicationDrive`, `pousserBibliothequeDrive`, `majEtatBibliotheque`.
- **PIO-F31** Fusion trois voies multi-postes (modèle par modèle, rôle par rôle) avec empreinte Drive : modifié ici seul → ici ; ailleurs seul → Drive ; des deux côtés → question ; homonymes « (2) » ; équipement supprimé ailleurs mais utilisé gardé ; base perdue = fusion sans suppression avec question unique ; fichier Drive illisible = arrêt sans écraser. `fusionTroisVoies`, `fusionnerAvecDrive`, `demanderConflit`, `apiSaveCatalogue` (empreinteBase).
- **PIO-F32** À l'ouverture, réalignement des modèles du projet sur la bibliothèque (identifiant puis nom) → message nommant les modèles et ce qui change, instantané ; E/S déjà générées inchangées. `appliquerBibliotheque`, `annoncerRealignement_`.
- **PIO-F33** Modèles propres au projet (anciens projets) signalés, jamais supprimés ; ⬆️ Publier vers la bibliothèque ; ⬇️ Insérer depuis la bibliothèque ; 🗑️ supprimer de la bibliothèque (instantané). `publierVersBibliotheque`, `insererDepuisBibliotheque`, `supprimerDeBibliotheque`, `modelesPropresAuProjet`.
- **PIO-F34** Import / export JSON équipements et composites (mise à jour par id/nom, ajout, aucune suppression, liste des renommages avant application), envoi Drive manuel ; export « bibliothèque complète » (matériel + équipements + composites). `importEquipmentsCatalogJson`, `importCompositesCatalogJson`, `renommagesParImport`, `exportFullLibraryBundle`.
- **PIO-F35** Import / export des règles de nommage du catalogue (contrôle du fichier, aperçu par modèle, confirmation). `exporterReglesCatalogue`, `importerReglesCatalogue`, `validerReglesCatalogue`, `afficherResumeReglesCatalogue`.

### 3.E Catalogue matériel
- **PIO-F36** Éditeur du catalogue matériel par catégorie (cartes d'E/S, alimentations, CPU/contrôleurs, têtes PNS, châssis) : recherche, filtre famille, ➕ / ✏️ / 📋 dupliquer / 🗑️ ; champs : nature, voies, répartition E/S d'une carte mixte, communs, consommations +5 V / +3,3 V / +24 V ; ✏️/📋 conservent les champs non affichés (fusion champ à champ). `openHardwareItemForm`, `saveHardwareItemForm`, `fusionnerFicheMateriel`, `fusionnerElectrique`, `deleteHardwareItem`.
- **PIO-F37** Sauvegarde Drive **manuelle** du catalogue matériel ; pas de fusion : si Drive a changé ou base inconnue → question montrant Drive (nb cartes, version, date) et poste. Modifications non publiées gardées localement (drapeau DIRTY) au lieu d'être écrasées au démarrage. `saveMaterielCatalogToDrive`, `envoyerCatalogueMateriel`, `_resumeCatalogueMateriel_`.
- **PIO-F38** Import JSON catalogue matériel section par section (sections absentes inchangées), contrôle de forme (sections non vides, une référence par fiche, voies et slots), bilan retirées/ajoutées/modifiées, copie de secours + ↩️ Annuler l'import ; stockage plein = import annulé. Export JSON. 🔄 Rétablir usine. `importMaterielCatalogJson`, `validerFormeCatalogueMateriel`, `bilanImportCatalogueMateriel`, `annulerImportCatalogueMateriel`, `resetMaterielCatalogToFactory`.
- **PIO-F39** Catalogue provisoire (Drive en panne, fichier absent) : affiché mais 💾 / 📂 / modifications refusés tant que Drive n'a pas répondu ; 🔄 Recharger depuis Drive (prévient de la perte des modifs locales). `reloadCataloguesFromDrive`, `modificationMaterielRefusee`.
- **PIO-F40** Normalisation d'un catalogue local ancien au schéma électrique courant. `normaliserCatalogueMateriel`, `signalerNormalisationCatalogue`.

### 3.F Matériel : châssis, stations, modules, cartes, armoires
- **PIO-F41** Rack 0 : alimentation slot 0 et CPU obligatoires (référence/position modifiables, non supprimables) ; CPU double largeur décale le 1ᵉʳ slot carte. Racks d'extension 1 à 7 avec alimentation slot 0. `addExpansionRack`, `deleteExpansionRack`, `moduleSystemeSupprimable`, `getSystemModuleWidth`.
- **PIO-F42** Modifier un châssis (référence, numéro, désignation) : refus motivé si une carte dépasserait le nouveau châssis ; recalcul des chemins matériels. `openEditRackModal`, `saveRackEdit`, `recalculerCheminsMateriels`.
- **PIO-F43** Station PROFINET (nom, numéro, IP, tête) : cartes dès le slot 1 ; contrôleur PROFINET requis (coupleur PNC001/PNC010 ou CPU à PROFINET intégré type CPE400), sinon confirmation et constat critique ; identifiant de suite `uid` (`sta-…`) posé une fois. `addPnsStation`, `savePnsEdit`, `deletePnsStation`, `controleurProfinet`.
- **PIO-F44** Modules système (PSU/CPU/COM) : slot contrôlé (chevauchement, double largeur), nb de slots, largeur, 1ᵉʳ emplacement libre proposé ; coupleurs ajout/retrait libres. `saveSystemModule`, `deleteSystemModule`, `verifierEmplacementRack`, `premierSlotLibre`.
- **PIO-F45** Nœuds réseau (esclaves PROFIBUS / PROFINET / DeviceNet / Modbus / passerelle) rattachés à une carte maître ; deviennent destination de blocs d'E/S génériques ; renommer/rattacher recalcule les chemins ; suppression du châssis porteur = cascade annoncée (nœuds, blocs, points). `saveNetworkNode`, `deleteNetworkNode`, `planSuppressionEnCascade`.
- **PIO-F46** Insérer une carte : compatibilité famille/destination (RX3i ← RX3i + 90-30 ; VersaMax ← VersaMax ; nœud ← blocs génériques) ; adresse %I/%Q/%AI/%AQ + 5 chiffres cohérente avec la nature ; 1ʳᵉ centaine libre proposée ; réserve = dernières voies ; carte mixte = 2 blocs (adresse + réserve chacun) ; chevauchement de plage refusé (carte en cause + centaine libre) ; slot système refusé ; slot occupé = remplacement proposé (points désaffectés, tags gardés). `addModuleToTarget`, `incompatibiliteCarte`, `adresseLibreParCentaine`, `rangesOverlap`, `getModuleLayout`, `filtrerCatalogueCartes`.
- **PIO-F47** Raccrochage : poser une carte dont des voies portent exactement l'adresse et la nature d'E/S sans carte propose de les raccrocher (adresse inchangée). `proposerRaccrochageCarte`, `planRaccrochage`.
- **PIO-F48** Modifier une carte (emplacement, slot, adresse, réserve) → liste ancienne → nouvelle adresse des E/S, ⛔ si adresse tenue (refus), réalignement automatique des E/S affectées. `openEditModuleModal`, `planReadressageCarte`, `saveModuleEdit`, `applyChannelToIo`.
- **PIO-F49** Supprimer / remplacer une carte, un châssis, une station, un nœud, une carte maître → liste des E/S portées (dont « Existant »), E/S en place gardées par défaut avec leur adresse (sans carte), case « supprimer aussi les E/S en place ». `planRetraitCarte(s)`, `validerRetrait`, `deleteHardwareModule`, `validerSuppressionCarte`.
- **PIO-F50** Informations électriques de la carte (communs, points par commun, raccordement, isolement ; « non renseigné » jamais deviné). `renderSelectedModuleElectricalInfo`, `getModuleElectrical`, `getChannelElectricalSpec`.
- **PIO-F51** Arborescence type PAC Machine Edition (✏️/🗑️) et tableau des cartes et plages (filtre toutes colonnes). `renderProficyTree`, `renderHardwareModulesTable`.
- **PIO-F52** Armoires d'automatisme (projet 1.3) : créer / modifier (nom, repère, emplacement, réf. baie 19" texte libre, notes) / supprimer (instantané, châssis et stations redeviennent « sans armoire ») / affecter châssis et stations (liste + sélecteur face avant) ; lien vers armoire absente gardé. Clé `armoires` créée seulement à la 1ʳᵉ armoire. `armoireCreer`, `armoireModifier`, `armoireSupprimer`, `armoireAffecter`, `armoiresSelecteurHtml`.
- **PIO-F53** Assistant de dimensionnement (✨, étapes) : famille, CPU ou tête, nb de voies DI/DO/AI/AO, tension DI, type DO, signal AI/AO, réserve %, implantation (châssis principal / N stations) → revue (liste, mini face avant, décisions justifiées, avertissements, constats de contrôles sur le brouillon), file de plusieurs automates, Construire (un instantané). Règles déterministes : signaux par motifs explicites, familles compatibles, moins de cartes puis courant 5 V le plus faible, cartes sans 5 V exclues, SPECIAL jamais pour AI, réserve arrondie au-dessus, plus petit châssis tenant cartes + système + 20 % libres sinon extensions, alimentation couvrant somme + 20 %, répartition équilibrée sur stations (maxModules), IP jamais inventée, PNC001 ajouté si CPU sans PROFINET, châssis 0 vide remplacé. `assistantProposer`, `assistantConstruire`, `assistantControles`, `_astChoisirCarte`, `_astAlimentation`.

### 3.G Visualisation et face avant
- **PIO-F54** Vue LED des voies (utilisée / réserve / libre / 🔒 adresse tenue), filtres châssis/statut/nature ; fenêtre de voie : détail (adresse, commun, borne), affecter un point sans adresse de même nature, « Affecter » sur voie occupée (ancien occupant libéré, nommé), 🔓 Désaffecter, 🗑️ Supprimer le point (tous annulables). `renderRackVisualizer`, `openChannelDetails`, `assignTagToChannel`, `unassignChannelTag`.
- **PIO-F55** Vue Face avant (SVG lecture seule) : fond de panier, emplacements numérotés, modules système à leur largeur, cartes (réf. courte, nature, jauge voies utilisées), vides en pointillé ; cadre rouge (erreurs) / orange (avertissements) issu des contrôles ; encart carte (Modifier / Retirer / Voir ses voies). `faceAvantRendre`, `faceAvantModele`, `faceAvantVoirVoies`.
- **PIO-F56** Pose rapide depuis un emplacement vide : menu filtrable des seules cartes compatibles, groupées par type, cartes trop larges grisées avec raison → même chemin que l'insertion normale. `faceAvantCartesPosables`, `faceAvantPoserCarte`, `quickAddModuleToLocation`.
- **PIO-F57** Export PNG du visuel des racks ; impression / PDF des racks (pied « projet · type · date », Page x/y, charte). `exportVisualizerPng`, `printRackVisualizer`.

### 3.H Schémas blocs / architecture terrain
- **PIO-F58** Règles de regroupement (Heuristique par défaut : repère moins codes connus et identifiant d'installation ; segment ; préfixe ; regex groupe 1 ; champ du point ; valeur saisie) avec aperçu, Appliquer, Revenir à l'heuristique ; clé par défaut `DIVERS` ; n'altère jamais les points (affichage, impressions, zones Liste E/S). `getGroupingRules`, `resolveEquipmentBlock`, `previsualiserRegroupement`, `applyGroupingRules`.
- **PIO-F59** Schémas blocs Instances (points regroupés par équipement avec voies) ou Catalogue types ; filtres 6 statuts / 4 natures / équipements / recherche ; disposition et densité mémorisées ; Existant apparié à une Reprise masqué et cité ; « ⚠️ Adresse partagée ». `buildFieldArchitectureModel`, `renderFieldArchitectureTab`.
- **PIO-F60** Export SVG / PNG par bloc, export PNG de tous les schémas, impression des schémas (Google Docs possible). `exportBlockSvg`, `exportBlockPng`, `exportAllFieldArchPng`, `printFieldArchitecture`.

### 3.I Instanciation et nommage
- **PIO-F61** Générer les points d'un composite ou d'un équipement sur une plage (début → fin, pas entier ≥ 1, ≤ 2 000 instances, padding) : aucun adressage ; statut initial et lot ; type du modèle sinon défaut de la nature ; désignation « Fonction repère · Équipement - Signal » ; `equipmentId` par équipement ; instantané. `generateIOs`, `updateGenSourceOptions`.
- **PIO-F62** Assemblage du repère : préfixe+indice, rôle collé par `_`, ordre Signal_Repère / Repère_Signal, séparateur, casse, index de doublon (après signal / fin / aucun), identifiant d'installation + place (4), règles du catalogue prioritaires. `computeInstanceTag`, `assemblerRepere`, `repereElement`, `reglesNommageCourantes`.
- **PIO-F63** Contrôles de repère : longueur max (32, bloquant), caractères PAC ME (lettres, chiffres, `_`, 1ᵉʳ = lettre ou $ ; question), doublon avec le projet ou dans la génération (question) ; aperçu 1ʳᵉ instance ⛔/⚠️. `diagnostiquerRepere`, `updateNamingPreview`.
- **PIO-F64** 🔎 Vérifier les repères du projet (rapport longueur / caractères / doublons, sans modification). `verifierReperesProjet`.
- **PIO-F65** Export / import des règles de nommage du projet (`AAAA-MM-JJ_<projet>_plc-nommage.json`, enveloppe automatisme/v1 module plc-nommage ; contrôle, compléments annoncés, exemples, confirmation, instantané ; E/S existantes inchangées). `exporterReglesNommage`, `importerReglesNommage`, `validerReglesNommage`, `exemplesReperes`.
- **PIO-F66** Retrait de l'identifiant d'installation d'un repère (segment entier, sans casse) pour comparaisons. `retirerIdentifiantInstallation` (page), `_sansIdentifiantInstallation_` (serveur).

### 3.J Table d'E/S, affectation, adressage
- **PIO-F67** Filtrer (texte, nature, ↔ Échanges, statut) et trier (10 critères, clic en-tête). `renderFinalIOs`, `sortFinalIos`.
- **PIO-F68** Saisie d'adresse en cellule : format strict (lettre O vs 0, espaces, préfixe), cohérence nature, adresse tenue par un autre point actif refusée (occupant nommé) ; tombe sur une voie posée = affectation, sinon gardée sans carte ; Étude / À déposer / couple Reprise↔Existant non bloquants. `updateIoAddress`, `controlerSaisiePoint`, `erreurAdressePoint`, `findAddressConflict`, `estCoupleReprise`.
- **PIO-F69** ✏️ Modifier un point (tag, nature, type, adresse, désignation, statut, lot) avec mêmes contrôles qu'à la génération (unicité parmi actifs) ; ancien doublon modifiable tant qu'adresse et tag inchangés ; point réseau : adresse non saisissable. `openEditSingleIoModal`, `saveSingleIoEdit`.
- **PIO-F70** Statut d'intégration éditable en ligne (6 statuts ; alias `EXISTING_REPRISE` = `REPRISE_SOURCE`) ; repasser Étude/À déposer à actif refusé si adresse ou repère pris. `setIoIntegrationStatus`, `statutIntegrationCanon`.
- **PIO-F71** 🧬 Étude : copie liée à l'original (sans adresse, garde l'équipement, `originalTagName/Ref/Address`), jamais rattachée à l'étude AutoProcess. `duplicateIoForStudy`.
- **PIO-F72** Supprimer un point (instantané) ; 🗑️ Tout vider (confirmation, instantané). `deleteSingleIO`, `clearAllIOs`.
- **PIO-F73** ⚡ Auto-affecter : fenêtre comptant les points sans adresse par nature, cible « toutes les cartes » ou un châssis / station / nœud, voies libres par nature et alerte de manque ; 1ʳᵉ voie libre de même nature, cartes dans l'ordre de pose, réserves sautées ; jamais une E/S en place ni un point réseau ; points non placés comptés ; un seul ↩️. `ouvrirAutoAffectation`, `validerAutoAffectation`, `autoRouteUnassignedTags`, `ciblesAutoAffectation`, `voiesLibresParNature`, `estCandidatAutoAffectation`.
- **PIO-F74** 🧹 Compacter : boucher les trous ; par défaut aucune E/S adressée ne bouge ; option « déplacer aussi les E/S adressées (hors Existant) » avec liste ancienne → nouvelle ; Existant jamais. `realignIoAllocations`, `planCompactage`, `validerCompactage`.
- **PIO-F75** 🔢 Proposer les adresses (adresses de début des cartes) : mode « compléter les cartes sans adresse » ou « tout renuméroter », alignement centaine (1, 101, 201…) ou contigu ; ordre châssis/slot puis stations puis nœuds ; curseur par famille %I/%Q/%AI/%AQ continu ; cartes portant un Existant jamais déplacées ; adresses tenues réservées ; aperçu avant/après (cartes changées, E/S réadressées, conflits) ; un instantané. `adressagePlanifier`, `adressageAppliquer`.
- **PIO-F76** Verrou « E/S en place » (adresse portée ou statut Existant/Existant à reprendre) : ne change jamais sans geste explicite ; adresse réservée même sans carte ; « 🔒 Adresse tenue » ; règle appliquée par auto-affectation, compactage, modif/suppression de carte, propositions. `estEsEnPlace`, `tenantAdresse`, `registreVoiesOccupees`, `_verrouEsEnPlace_`.
- **PIO-F77** Doublons d'adresse : seuls les points actifs comptent ; Reprise + Existant/Existant à reprendre sur la même adresse = reprise voulue. `conflitsAdresse`, `cleAdressePoint`.
- **PIO-F78** Points d'échange réseau (`reseau = { echange 'ech-…', sens emis|recu, distant 'lig-…' }`) : jamais de voie ; emplacement « ↔ Réseau : reçu de / émis vers <ligne> » (nom lu dans l'organisation, sinon id) ; voie arrivée avec lui retirée à l'ouverture et dite ; exclus d'auto-affecter, des non-affectés, de la Liste E/S, du carnet, des exports automate (comptés à part). `reseauValide`, `estPointReseau`, `retirerVoiesReseau`, `nomLigneReseau`, `reseauLireNoms`.

### 3.K Exports, imports, impressions, documents
- **PIO-F79** Export automate CSV : Proficy/PAC ME (Tag Name, Data Type, Address, Description, `,`), TIA (Name, Path « PLC Tags », Data Type, Logical Address, Comment), Schneider (NAME, TYPE, ADDRESS, COMMENT, `;`), Standard (Tag, Nature, Type, Adresse, Chemin, Voie, Désignation ; BOM, tous points). Points sans adresse non exportés (proposition « affectés seulement », fichier `_PARTIEL-n-sur-N`) ; aucun affecté = refus ; erreurs critiques comptées → « exporter quand même ». Nom `<projet>_<format>_AAAA-MM-JJ_HHMM.csv`. `executeExport`, `contenuCsvExport`, `confirmerExportMalgreErreurs`, `nomFichierLivrable`.
- **PIO-F80** Comparaison avant export avec le dernier export complet (par projet, `PLC_DERNIER_EXPORT`) : adresses changées en rouge (repère réattribué, adresse reprise), repères changés, retirées, autres, ajoutées ; 📄 Export complet ou 🆕 Nouveautés seulement (`_NOUVEAUTES-n`, grisé si autre format) ; après export complet, « importé dans l'automate ? » Oui = nouvelle référence. `ouvrirComparaisonExport`, `comparerDernierExport`, `validerExportAutomate`, `confirmerImportAutomate`.
- **PIO-F81** 📋 Copier la table (texte tabulé, cellules neutralisées contre les formules). `copyTableText`.
- **PIO-F82** Import tags PAC ME (fichier CSV/TXT ou collage) : séparateur détecté, seules %I/%Q/%AI/%AQ retenues, aperçu 25 lignes avec routage (carte/voie), mode Ajouter/Fusionner ou Remplacer (annonce des E/S adressées remplacées), conflits d'adresse → importer sans adresse ou rien ; bilan importés / ignorés (repère présent) / sans adresse ; instantané. `parsePmeExportCsv`, `previewPmeCsvContent`, `conflitsImportPme`, `executePmeImport`.
- **PIO-F83** Carnet de bornes électricien (15 colonnes : emplacement, référence, voie, adresse, bornier/borne « à définir », commun, voies du commun, raccordement, signal, logique/polarité, isolement, tag, type, désignation, statut ; onglets Synthèse + DI/DO/AI/AO) : .xlsx natif (générateur zip interne, titres figés et répétés, paysage), lot CSV (`;`, BOM), Google Sheets (5 onglets marqués du classeur d'export du projet, mise en forme serveur, projet enregistré requis). `getElectricienDataset`, `exportElectricienXlsx`, `exportElectricienCsvBundle`, `apiExportElectricienSpreadsheet`, `_formaterCarnet_`.
- **PIO-F84** ↗ Google Sheets sous chaque tableau / ↗ Google Docs à côté de chaque impression → fichiers `<projet>__PLC-IO-Lite__tableaux` / `__<impression>` dans `<dossier Lite>/Exports/<projet>/`, ré-export = même fichier (même lien), onglets ajoutés à la main gardés, fichier modifié à la main réécrit après confirmation, raccourci posé une fois dans la 1ʳᵉ affaire en cours liée. `apiExporterSheet`, `apiExporterDoc`, `poserBoutonsExport`, `poserBoutonsDocsExport`, `docRacks/docSchemas/docSynthese/docAide`.
- **PIO-F85** 📋 Nomenclature : liste du matériel (une ligne par référence : châssis, alims, CPU, coupleurs, cartes, têtes, nœuds référencés ; quantité, emplacements, « hors catalogue ») ; onglet Adresses E/S par carte ; onglet Réseau (stations, nœuds) ; vue « Par armoire » si armoires ; Copier pour Excel ; Classeur .xlsx (3 feuilles + `4_Par_armoire`). `nomenclatureCalculer`, `atelierNomenclatureCalculer`, `nomenclatureCopier`, `nomenclatureExporterXlsx`.
- **PIO-F86** 🔗 Liste E/S (MES) : enveloppe automatisme/v1, module `plc-materiel` 2.0.0, schéma 1 ; seules les E/S affectées (ordre carte/voie), zones = blocs du regroupement, adresse stockée si elle diffère de la voie, bornier ou « à définir », type par défaut ; id stable par projet ; contrôle du contrat champ par champ (écart = blocage) ; nom `AAAA-MM-JJ_<projet>_plc-materiel.json`. `construireReferentielEs`, `construireEnveloppeReferentiel`, `validerReferentielEs`, `exporterReferentielEs`.
- **PIO-F87** Impression / PDF de la synthèse : choix des sections, orientation, A4/A3, « Document imprimable » (onglet dédié), pied « projet · document · édité le » + Page x/y, charte facultative (logos, police, couleurs, page de garde avec sommaire, chiffres clés, photo) ou document neutre. `openPrintDiagnosticModal`, `executePrintDiagnostic`, `imprimerSyntheseCharte`, `assemblerContenuSynthese`, `etatCharte`, `pageCharte`.
- **PIO-F88** 📄 Rapport d'audit texte. `exportDiagnosticReport`.

### 3.L Contrôles et diagnostic
- **PIO-F89** Contrôles continus (badge en-tête, panneau onglet 8, « localiser » ouvre l'onglet et surligne) : règles `famille/regle` avec gravité, message chiffré, remède, cible. Règles applicables à PIO : structure/emplacement-double, emplacement-hors-capacite, emplacement-occupe, carte-incompatible, integrite, livraison ; reseau/profinet-sans-controleur, ip-invalide, ip-double, numero-station-double ; capacite/budget-depasse, marge-faible (20 %), consommation-inconnue, emplacements-libres (20 %), nature-sans-voie ; politique/repere-double, adresse-double, alimentation-seule, station-vide, carte-sans-adresse, sans-armoire ; controles/regle-en-panne. (Règles du noyau commun non vérifiables sur un projet PIO : reseau/ip-double-affaire, ip-hors-vlan, vlan-double, appareil-sans-catalogue, baie/*.) `controlesEvaluer`, `atelierControlesEvaluer`, `depuisProjetPio`, `ATELIER_FONCTIONS_PIO`, `controlesRafraichir`, `controlesLocaliser`.
- **PIO-F90** Bilan par châssis et station : consommation par rail, puissance contre alimentation, chaleur estimée (rendement hypothétique 0,85, 3,412 BTU/h par W), cartes et modules non chiffrés (0 mA jamais pris pour une valeur), cartes déportées exclues, emplacements, voies. `bilanEvaluer`, `atelierBilanEvaluer`.
- **PIO-F91** Score de santé /100 (pénalités : doublons d'adresse, points sur carte disparue, nature sans voies libres, sans adresse, intégrité, type incohérent avec nature, type absent, modèle bibliothèque typé contre nature) ; bandeau fixé par le constat le plus grave (une erreur critique = CRITIQUE, score plafonné à 59). `renderDiagnosticTab`, `validateProjectIntegrity`, `controlesLivraison`, `erreursCritiquesProjet`, `natureTypeIncoherents`.
- **PIO-F92** Matrice de revamping (compte par statut, comparateur Étude/Reprise ↔ original), KPI matériel, capacité DI/DO/AI/AO, état châssis/stations, bilan fond de panier (+5 V/+3,3 V/+24 V vs alim, « sans donnée » listé), points de vigilance (images refusées, adresse stockée ≠ voie…), tags non affectés avec actions. `renderDiagnosticTab`, `computeBackplanePowerBudget`, `computeRackSlotUsage`, `listerModulesHorsCapacite`.

### 3.M Réglages (⚙ Paramètres)
- **PIO-F93** Voir l'état des 3 réglages (tout le monde : nom, source, accessible, signature, dernier réglage date/auteur) ; ID et réglage précédent visibles seulement par le propriétaire (garde serveur sur l'adresse active). `apiReglages`, `gardeProprietaire_`, `_proprietaireProjet_`.
- **PIO-F94** Tester sans écrire / Enregistrer (écriture conditionnelle à la révision, une seule écriture des propriétés) / ↩ Réglage précédent, lien Drive collé accepté. Dossier de Lite : signature = 3 catalogues, dossier vide seulement avec « dossier neuf ». Dossier AutoPilot : exactement Affaires/Archives/Bibliotheques, contrôle croisé (Lite ni racine ni dedans, directement sous AutoPilot accepté). Classeur INDEX : onglet INDEX + en-tête, classeur vide avec « classeur neuf » (seule écriture : pose de l'onglet et de l'en-tête). `apiTesterReglages`, `apiEnregistrerReglages`, `_validerDossier_`, `_validerRacineAutopilot_`, `_validerClasseurIndex_`, `_poserSignatureIndex_`.
- **PIO-F95** Changement de dossier de Lite → page bloquée (cf. F08) ; premier démarrage dans un dossier sans aucun JSON = création des catalogues d'usine (seule situation de création). `_dossierSansJson_`, `_loadCataloguesFromFolder_`, `apiGetCatalogues`.
- **PIO-F96** Lecture sûre des JSON du dossier : fichiers natifs Google homonymes ignorés et signalés, homonymes JSON (plus récent lu, autres signalés), fichier absent non recréé (catalogue provisoire), message nommant le fichier illisible. `_trouverFichierJson_`, `_avertissementHomonymes_`, `_lireJson_`, `_avertissementNatif_`.

### 3.N Affaire AutoPilot, propositions, reprise, publications, rattachement
- **PIO-F97** Lister les affaires (en cours ; nombre d'archivées), au clic seulement, cache serveur 300 s, 🔄 relit Drive. `apiAffaires`, `affaireListe`.
- **PIO-F98** Créer une affaire (code normalisé, ex. « a2099 042 » → A2099-042 ; idempotent) avec fiche (désignation, client, site) / Lier une affaire existante ; « Code retenu » à chaque frappe. `apiAffaireCreer`, `apiAffaireOuvrir`, `affaireCreer`, `affaireLier`.
- **PIO-F99** Lien dans le projet (`affairesLiees[] = { code, le, precision, objet }`, ancien `affaireLiee` lu comme liste d'un lien), objet = ID du fichier Drive (une copie n'est liée à rien, « lien d'un autre projet ») ; précision (nom court kebab ≤30 car., unique par affaire, jamais réattribuée) fixée par le serveur au lien ; projet enregistré requis ; 5 affaires max (refus au lien et au 💾). `apiAffaireLier`, `_liensAffaire_`, `affaireEcrireLiens`, `affaireRefusBorne`.
- **PIO-F100** Plusieurs affaires : affaire active (non enregistrée, 1ʳᵉ au rechargement) pour reprise, Tel que construit, F1, fiche, fichiers ; ✂ Délier (confirmation, effectif au 💾). `affaireActiver`, `affaireDelier`.
- **PIO-F101** Fiche : ✎ Corriger (publie une fiche corrigée dans PLC-IO-Lite, jamais réécrite ; code jamais corrigé) ; fiche absente = « Compléter la fiche ». `apiAffaireCorriger`.
- **PIO-F102** Fichiers publiés pour Lite par les autres apps (aujourd'hui `plc-proposition-etude` d'AutoProcess) : liste sans lire le contenu, 📂 Drive, ⬇ Télécharger (avertit si autre affaire), Ignorer pour ce projet seulement, afficher ignorés, nombre d'autres projets ayant traité ; ouverture en un aller-retour. `apiAffaireDetail`, `apiAffaireFichiers`, `apiAffaireLire`, `apiAffaireNoter`.
- **PIO-F103** Raccourci du projet dans `Affaires/<code>/PLC-IO-Lite/` tenu à chaque 💾 (posé, renommé, retiré au déliage ; échec non bloquant, mémoire de retraits `PIO_RACC_<fichier>` retentée). `_planRaccourciProjet_`, `_tenirRaccourcisProjet_`, `_majRestesRaccourci_`.
- **PIO-F104** 📤 Publier dans l'affaire la Liste E/S F1 (`plc-materiel`) : nouveau fichier daté jamais réécrit `AAAA-MM-JJ_<code>_plc-materiel_<précision>_HHMMSS.json`, client/site de la fiche, code/nom = nom du projet Lite, lien relu dans le fichier enregistré, même contrôle de contrat. `publierReferentielDansAffaire`, `apiAffairePublier`.
- **PIO-F105** Proposition d'étude AutoProcess : à l'ouverture d'un projet lié, recherche par affaire liée des propositions visant ce fichier, non appliquées (plus récente par étude) → bandeau ; Voir = rapport (E/S ajoutées, modifiées avant→après, passées À déposer, retouches Lite écrasées, libellés de terrain gardés, E/S en place « proposé, non appliqué », points refusés, voies réseau ignorées) ; 🔄 Vérifier les propositions. `apiPropositionsEtude`, `propositionChercher`, `rapportPropositionEtude`, `rendreProposition`.
- **PIO-F106** Appliquer une proposition : refus si projet modifié localement non enregistré, si base Drive ≠ `baseLastUpdated` (« relancer la synchro »), si plus récente existe ; sinon confirmation, instantané, le **serveur** écrit le projet (lien gardé, id dans `metadata.propositionsAppliquees`, alias REPRISE_SOURCE, `prevuPar` = affaire apporteuse, desc/étude d'un point d'une autre affaire et libellé de terrain d'un Existant gardés, verrou E/S en place, repères des ajouts contrôlés : doublon, doublon hors identifiant d'installation, trop long = refus ; caractère PAC ME = alerte), note « importe », page recharge. `apiAppliquerPropositionEtude`, `_ecrireProposition_`, `_tracePrevuPar_`, `_verrouEsEnPlace_`, `_controleAjoutsProposition_`, `_reseauProposition_`.
- **PIO-F107** ⤵ Reprendre l'automate depuis la référence AutoArchi (projet lié, ou rattaché à une ligne) : périmètre de l'affaire (usine, zones, lignes ; vide = toute l'usine ; sans affaire = la ligne et sa zone), référence la plus récente lisible ; aperçu à cases : CPU (référence catalogue si reconnue, sinon « à choisir »), coupleurs maîtres → stations PNS (tête reconnue sinon à choisir) ; « déjà là » par nom ou IP jamais dupliqué ; marqueurs prevuPar autre affaire/archivée → décoché, retirePar → cité, modifiePar → ancienne valeur citée ; doublon de repère/IP dans la référence refusé ; un seul automate par projet ; confirmation, instantané, modification puis 💾 normal ; aucune E/S créée ; `metadata.automateRef = { usine, automate, nom }` ; note « importe » après enregistrement. `apiRepriseAAApercu`, `repriseAACalcul`, `repriseAAAppliquer`, `repriseAAReprendre`, `apiRepriseAANoter`.
- **PIO-F108** Bandeau « Nouveau dans l'affaire » : un appel borné après délai à l'ouverture d'un projet lié ; Voir / Ignorer (« ne plus proposer », mémoire `PIO_REPRISE_AA_<fichier>`, 20 entrées) / ✕. `apiRepriseAANouveau`, `rendreBandeauRepriseAA`, `repriseAAIgnorer`.
- **PIO-F109** Résumé d'automate (`liste-automates` 1.3.0) publié automatiquement après chaque 💾 d'un projet lié, par affaire liée en cours : data = projet (précision), état « en-cours », automateRef, CPU (1ʳᵉ CPU du plus petit châssis), nb châssis, stations (nom, IP, tête, id `sta-…`), E/S actives par nature + non affectées (hors STUDY/TO_REMOVE et points réseau) ; seulement si l'empreinte change, au plus toutes les 5 min, jamais bloquant ; message de publication. `_publierListeAutomatesAuto_`, `_publierListeAutomatesLien_`, `_listeAutomatesData_`, `_empreinteListeAutomates_`.
- **PIO-F110** 📤 Tel que construit : publie le résumé du projet enregistré avec état « construit », sans délai, après confirmation. `apiAffairePublierAutomate`, `affairePublierConstruit`.
- **PIO-F111** Après publication réussie, recalcul de la vue consolidée (`Affaires/<code>/projet.json` ou `Bibliotheques/site-<usine>.json`), non bloquant, dit dans le message. `_vueApresPublication_`, `_vueSite_`.
- **PIO-F112** Rattacher le projet à sa ligne d'usine (organisation AutoTerrain, nœuds actifs) : choisir usine/zone/ligne, refus ligne retirée ou tenue par un autre projet du dossier (nommé), stockage `data.rattachement = { usine, ligne, objet, le, projet }` écrit au 💾, recontrôle « une ligne = un projet » sous verrou au 💾 ; en-tête 🏭 usine › zone › ligne ; ✂ Détacher. `apiSiteOrganisation`, `apiSiteRattacher`, `siteRattacher`, `siteDetacher`, `_ligneTenue_`.
- **PIO-F113** Existant de la ligne : projet rattaché publie au 💾 le même résumé (état « existant », sans affaire, `data.site`) dans `Bibliotheques/PLC-IO-Lite/`, précision `<lig-id>-<nom court>` ; gelé tant qu'une affaire en cours est liée ; empreinte + délai 5 min ; non bloquant. `_publierListeSiteAuto_`, `_precisionSite_`, `_affaireEnCoursLiee_`.

### 3.O Aide
- **PIO-F114** Aide intégrée : panneau latéral (❓ et « ? » contextuels par bloc, ≈40 sections), sommaire, pleine page imprimable `?page=aide`, export Google Docs de l'aide. `PIO_Aide.html`, `_pageAide_`, `docAide`.

---

## 4. Données

### 4.1 Propriétés du script
| Propriété | Rôle |
|---|---|
| `PIO_DOSSIER_ID` | dossier Drive de Lite (obligatoire, aucun repli) |
| `AUTOPILOT_RACINE_ID` | dossier AutoPilot commun aux 5 apps (facultatif) |
| `INDEX_SHEET_ID` | classeur INDEX Projets (facultatif) |
| `PIO_PROPRIETAIRE` | adresse du propriétaire (Drive partagé) |
| `PIO_REGLAGES_REV` / `_MAJ` / `_PRECEDENT` | révision, dernier réglage (date, auteur), valeurs précédentes |
| `PIO_RACC_<fichier>` | retraits de raccourci en échec (≤5 codes) |
| `PIO_REPRISE_AA_<fichier>` / `PIO_REPRISE_AA_ECHEC` | décisions reprise/ignorée par publication (≤20) ; dernier échec bandeau |
| `PIO_PUB_LAU_<fichier>` | mémoire publications liste-automates par affaire (≤5) |
| `PIO_PUB_LAU_SITE_<fichier>` | mémoire publication existant de ligne |
| `AUTOPILOT_IMPORTS_ID`, `AUTOPILOT_PRECISIONS_ID`, `AUTOPILOT_ORGANISATION_ID` | indices posés par le bloc AFFAIRE_ |

### 4.2 Fichiers Drive (dossier de Lite)
- `catalogue_materiel_automate.json` : `{ catalogVersion "2026.09.14-5", electricalSchema "1.0", racks[11], powerSupplies[12], cpuAndControllers[15], pnsScanners[5], ioModules[55] }` = **98 références**. Familles : châssis RX3i 5 / Series 90-30 3 / VersaMax 3 ; alims RX3i 4, RX3i/90-30 2, 90-30 4, VersaMax 2 ; CPU RX3i 14 + 1 générique ; têtes PNS VersaMax 4 + RX3i 1 ; cartes RX3i 24, VersaMax 17, 90-30 8, « Générique Réseau » 6. Fiche carte : catalog, family, type, channels, label, defaultAddr, signalType, logic, commonGroups, connectorType, backplaneCurrent5V/3V3/24V_mA, optocouplerIsolationV, wiringGuide, electrical (communs par bloc IN/OUT, channelWiring, signal). Trois exemplaires identiques : Drive, `_defaultCatalogMateriel_` (serveur), littéral `CATALOGUE_MATERIEL` (PIO_Catalogue, régénéré, ne pas éditer).
- `catalogue_equipements.json` : `[ { id, name, type, symbolType, customImage, ios: [{ signalCode, ioType, dataType, desc, symbolType, customImage }] } ]` (défaut : 4 équipements FDC, ZS, moteur, transmetteur débit).
- `catalogue_composites.json` : `[ { id, name, items: [{ eqId, count, label }] } ]` (défaut : « Poste Convoyeur TK20 »).
- `regles_nommage.json` : enveloppe automatisme/v1 module `plc-nommage` 1.0.0, `data = { portee: 'catalogue', roles: {}, modeles: {} }` (stocké, non interprété par le serveur).
- Projets `*.json` (un par projet, directement dans le dossier) : enveloppe `{ format: 'PLC_IO_CONFIGURATOR_PROJECT', schemaVersion '1.2'|'1.3', metadata: { projectName, exportedAt, application, totalIOs, totalModules }, data }` ou données brutes.
  - `data.equipments[]`, `data.composites[]` (copie des modèles utilisés).
  - `data.hardwareTree = { racks[{ id, rackNum, catalog, desc, fixedSlots[{ slot, catalog, role PSU|CPU|COM, desc }], armoire? }], stationsPNS[{ id, uid 'sta-…', deviceName, stationNum, ip, headCatalog, headDesc, armoire? }], networkNodes[{ id, name, address, protocol, vendorRef, desc, parentRackId, parentSlot, parentCatalog }], ioModules[{ id, target, slot, catalog, type, channels, channelsIn, channelsOut, reserve, reserveOut, startAddr, startAddrOut, desc }], armoires?[{ id 'arm_…', nom, repere, emplacement, baieRef, notes }] }`.
  - `data.generatedIOs[]` : id, tag, ioType, dataType, address, desc, moduleId, channel, hardwarePath, integrationStatus, integrationLot, signalCode, symbolType, customImage, equipmentId/Name/Type/Block/Prefix/Index/SymbolType/CustomImage, fonction, installationId, originalTagName/Ref/Address, etude, reglages, prevuPar, reseau, entityId.
  - `data.groupingRules = { mode, separator, segmentIndex, prefixLength, pattern, field, fallback }` ; `data.uiSettings` (génération, nommage : genPrefix, genStep, padding, duplicateMode, namingOrder, namingSeparator, namingCase, installId, installPos, maxTagLength, charRule, catalogRules, + affichage).
  - `data.metadata = { propositionsAppliquees[], automateRef { usine, automate, nom } }` ; `data.affairesLiees[]` (ou ancien `affaireLiee`) ; `data.rattachement`.
- `_autopilot/imports.json` (mémoire importe/ignore par projet) et `_autopilot/precisions.json` (registre des précisions) : écrits par le bloc AFFAIRE_, invisibles des listes.
- `Exports/<projet>/` : `<projet>__PLC-IO-Lite__tableaux` (Google Sheets, onglets marqués export-v1 : tableaux de la page + `carnet-synthese`, `carnet-di/do/ai/ao`) et `<projet>__PLC-IO-Lite__<impression>` (Google Docs).
- Classeur INDEX (onglet `INDEX`, en-tête `ID_Fichier, Nom_Projet, Date_Creation, Date_Derniere_Maj, Auteur, Taille_Octets, URL_Fichier`).

### 4.3 Dossier AutoPilot (via AFFAIRE_)
- Lus : `Affaires|Archives/<code>/affaire.json` (fiche), `Affaires/<code>/AutoProcess/*_plc-proposition-etude_*.json`, `Bibliotheques/AutoArchi/*autoarchi-installation*` (référence d'usine, précision = id usine), arbre d'organisation et périmètres (`autopilot-organisation`, `autopilot-perimetre`, produits par AutoTerrain).
- Écrits : `Affaires/<code>/PLC-IO-Lite/` → fiche corrigée, `…_plc-materiel_<précision>_HHMMSS.json`, `…_liste-automates_<précision>_HHMMSS.json`, raccourci du projet, raccourci du dossier d'exports ; `Bibliotheques/PLC-IO-Lite/…_SANS-AFFAIRE_liste-automates_<lig-id>-<nom>_…json` ; vues `Affaires/<code>/projet.json`, `Bibliotheques/site-<usi>.json` (recalcul par le bloc).
- Nommage des publications : `AAAA-MM-JJ_<CODE>_<module>[_<précision>]_HHMMSS[-n].(json|csv)`.

### 4.4 Stockage navigateur (localStorage)
`PLC_ARCHITECT_PME_MULTIRACK_V14` (projet), `PLC_EMERGENCY_BACKUP_STORE`, `PLC_LAST_LOCAL_SAVE_STAMP`, `PLC_INSTANTANES`, `PLC_PROJET_ILLISIBLE`, `PLC_BASE_PROJET_LOCAL`, `PLC_EMPREINTE_DRIVE`, `LAST_ACTIVE_DRIVE_FILE_ID`, `LAST_ACTIVE_PROJECT_NAME`, `LOCAL_CATALOG_MATERIEL` (+ `_DIRTY`, `_AVANT_IMPORT`, `_CORROMPU`), `PLC_BIBLIOTHEQUE_METIER` (+ `_DIRTY`, `_BASE`, `_CORROMPU`), `PLC_REGLES_NOMMAGE_DIRTY`, `PLC_DERNIER_EXPORT`, copie des réglages « plus tard ».

### 4.5 Contrats cités
- Projet PLC IO 1.2 / 1.3 (`PLC_IO_CONFIGURATOR_PROJECT`) — lu aussi par AutoProcess.
- `plc-materiel` 2.0.0 schéma 1 (Liste E/S, lu par Mise en service d'AutoTerrain).
- `plc-nommage` 1.0.0 (règles de nommage projet et catalogue).
- `plc-proposition-etude` schéma 1 (`docs/annexes/contrat-plc-proposition-etude.md`) : `data = { projetFileId, nomProjet, baseLastUpdated, projet, rapport }`.
- `autoarchi-installation` (`_suite/contrats/autoarchi-installation-v1.md`).
- `liste-automates` 1.1.0 → 1.3.0 (`_suite/contrats/liste-automates-v1.md` ; 1.2.0 existant de ligne, 1.3.0 stations[].id).
- `autopilot-affaire`, `autopilot-imports`, `autopilot-precisions`, `autopilot-organisation`, `autopilot-perimetre`, `autopilot-projet` (vue) — règle `dossier-affaire-v1.md`.
- Règles suite : `reglages-v1.md`, `export-v1`, `identifiants-v1.md` (ids `<préfixe>-<[a-z0-9]{6,40}>`), format commun Charte `AP_CHARTE`.
- Échange réseau : `reseau = { echange 'ech-…', sens, distant 'lig-…' }` (PLAN-ECHANGES-AUTOMATES).

---

## 5. Échanges avec les autres modules

| Module | Sens | Contenu |
|---|---|---|
| **AutoProcess** | lit le dossier de Lite (mêmes projets, même `PIO_DOSSIER_ID`) ; publie → Lite lit | Propositions d'étude `plc-proposition-etude` (Lite applique lui-même, seul écrivain) ; règle de lecture des liens d'affaire identique (`liensAffaireLite`) ; projet téléchargé depuis AutoProcess importable par 📂 Importer JSON ; bibliothèque d'équipements partagée (modèles « reçus d'AutoProcess »). AutoProcess ne lit pas encore les règles de nommage du catalogue. |
| **AutoArchi** | publie → Lite lit ; Lite publie → AutoArchi lit | Lit la référence d'usine `autoarchi-installation` (reprise CPU/coupleurs) ; publie `liste-automates` (en-cours / construit / existant) qu'AutoArchi propose de reprendre ; « Tel que construit » efface les marqueurs « prévu par ». Stations : id `sta-…` (rapprochement par identifiant). |
| **AutoTerrain** | publie → Lite lit ; Lite publie → AutoTerrain lit | Lit l'organisation (usines/zones/lignes) et les périmètres d'affaire ; Mise en service lit `plc-materiel` (téléchargé ou publié dans l'affaire ; code/nom = nom du projet Lite). |
| **AutoControl** | aucun échange direct relevé | partage seulement le dossier AutoPilot et les blocs communs. |
| **RackArchitect** (cité) | référence textuelle | l'armoire ne porte que `baieRef` (baie 19" gérée ailleurs). |
| Suite (blocs communs) | — | AFFAIRE_ / AFFAIRE (affaires), EXPORT_ (Sheets/Docs), COLLAGE_ (vérif fichiers), SUITE (dates Paris, CSV sûr, ids), atelier (contrôles/nomenclature), Charte. |

---

## 6. Administration / éditeur

| Fonction | Nature | Verdict refonte |
|---|---|---|
| `doGet`, `include`, `includeFacultatif` | assemblage de page | à remplacer par la mécanique de la refonte (fonction à conserver : page + aide pleine page) |
| `verifierFichiers` (+ COLLAGE_) | contrôle des fichiers collés dans l'éditeur | **outil de collage : ne pas reconduire** |
| `DIAG_REGLAGES` | état des 3 réglages, propriétaire, révision (lecture seule) | **à conserver** (diagnostic d'installation) |
| `apiReglages` / `apiTesterReglages` / `apiEnregistrerReglages` | écran ⚙ Paramètres | **vraie fonctionnalité à conserver** |
| `DIAG_EXPORTS` | version bloc, service Drive v3, fichiers d'export | à conserver comme diagnostic (léger) |
| `DIAG_AFFAIRES` | réglage, signature, affaires, doublons, fiches, mémoire, précisions, projets liés | **à conserver** |
| `APPLIQUER_AFFAIRES` (+ `CONFIRMER_AFFAIRES`) | range les doublons d'affaire nés d'une course | réparation de données : à conserver sous forme d'outil d'admin, mais la refonte doit empêcher la course (création atomique) |
| `APPLIQUER_RACCOURCIS` (+ `CONFIRMER_RACCOURCIS`) | pose les raccourcis manquants des projets déjà liés, retente les retraits | **migration / rattrapage : ne pas reconduire** (garder seulement la retente des retraits au 💾) |
| `DIAG_IDENTIFIANTS_ES` / `APPLIQUER_IDENTIFIANTS_ES` (+ `CONFIRMER_IDENTIFIANTS_ES`) | E/S sans id ou id en double ; pose des ids | **migration : ne pas reconduire** si la refonte garantit un id à la lecture/import ; sinon fonction de réparation à prévoir |
| `DIAG_REPRISE_AA` | par projet lié : usine, référence, automates, automateRef, décision, dernier échec | à conserver comme diagnostic |
| `DIAG_PUBLICATIONS` | dernières publications liste-automates / site, attente, gel, échec | à conserver comme diagnostic |
| `apiPing`, `apiInfoStockage` | connectivité Drive, infos d'environnement | à conserver (technique) |
| Constantes `CONFIRMER_*` (« sans effet dans la méga-app : régler dans Confirmations.gs ») | garde-fou éditeur | mécanique de collage : à remplacer par une confirmation d'admin |
| Bandeau / garde « page sur ancien dossier », `SANS_JETON` | protection lors d'un changement de dossier | à conserver fonctionnellement (sécurité des écritures) |
| Messages « Code.gs pas à jour », « Affaire.gs absent, collez-le », « Ancienne charte : recopiez celle d'AutoProcess » | liés au collage manuel | **ne pas reconduire** |

---

## 7. Points de vigilance pour la réécriture

1. **Toute la logique métier est côté navigateur** (adressage, compatibilité, contrôles, nomenclature, assistant, exports CSV/xlsx/zip, comparaison d'export, fusion trois voies) ; le serveur fait stockage, verrous, affaires et publications. Décider où vit chaque calcul et éviter les doubles implémentations : déjà dupliqués aujourd'hui `retirerIdentifiantInstallation` / `_sansIdentifiantInstallation_`, `cleAdressePoint` / `_cleAdresse_`, `reseauValide` / `_reseauValide_`, statuts d'existant, et le catalogue usine en **3 exemplaires** (Drive, serveur, page).
2. **Verrou « E/S en place »** (exigence forte) : aucune E/S adressée ou Existant ne change sans geste explicite ; à préserver dans auto-affectation, compactage, adressage, modification/suppression de carte, import, propositions, retours d'historique, écrasement Drive. Rapprochement par **id**, jamais par rang.
3. **Anti-écrasement partout** : base Drive (`lastUpdated` pris après toutes les écritures), empreintes de bibliothèque/catalogue, révision des réglages, jeton de dossier. Ne jamais créer de fichier en double sur panne Drive ; jamais d'écriture silencieuse.
4. **Compatibilité des formats** : projets 1.0/1.1/1.2/1.3, ancien `affaireLiee` vs `affairesLiees`, alias `EXISTING_REPRISE`, projet brut vs enveloppé, cartes mixtes migrées. Un projet sans armoires doit rester 1.2 à l'octet. Les contrats `plc-materiel` (schéma 1 gelé pour Mise en service), `liste-automates`, `plc-proposition-etude` sont consommés par d'autres apps : ne pas les changer sans versionner.
5. **Règle « Lite seul écrivain du projet »** : les propositions sont appliquées par le serveur de Lite ; AutoProcess lit le même dossier. La garde D15 (projets directement dans le dossier) et l'exclusion des exports/catalogues/`_autopilot` des listes de projets sont des règles métier.
6. **Points d'échange réseau** : catégorie à part (pas de voie), exclue de nombreux calculs ; à traiter comme un type distinct dans le modèle.
7. **Nommage** : interaction subtile règles projet / règles catalogue / rôles / identifiant d'installation / index de doublon ; « aucun repère existant n'est renommé en silence » ; les modifications de modèles n'affectent que les générations futures. Prévoir des tests de non-régression sur les exemples de l'aide (OUV_VA1004, VA1004_OUV, MON_RE600…).
8. **Constats du score** : une erreur critique plafonne à 59 et fixe le bandeau ; « 0 mA » ou valeur absente jamais prise pour une vraie valeur (catalogue incomplet : IC200ALG328, IC200MDL742, IC200ALG266, modules système).
9. **Sécurité** : `escapeHtml` systématique, data-attributs plutôt que `onclick` concaténé, neutralisation des formules (CSV/presse-papiers), aucun ID Drive dans les réponses au navigateur ni messages, garde propriétaire sur l'adresse **active**, images https seulement.
10. **Publications automatiques non bloquantes** (liste-automates affaire et site, raccourcis, vue consolidée, INDEX) : toujours hors verrou, empreinte + délai 5 min, mémoires en propriétés ; à reproduire avec un mécanisme plus simple (file de publication) sans perdre la règle « jamais de doublon, jamais bloquant, dit à l'écran ».
11. **Historique local** limité (~2,5 Mo, 10 états) et mémoire du dernier export par navigateur : comportement poste-dépendant à expliciter (ou à déplacer côté serveur).
12. **Bibliothèque commune** synchronisée automatiquement et partagée par tous les projets : fusion trois voies + réalignement à l'ouverture = complexité élevée ; la refonte doit en garder les garanties (pas de perte, question en cas de conflit, homonymes).
13. Fonctionnalités récentes (L6) **absentes de l'aide** : Contrôles, Bilan, Nomenclature, Face avant / pose rapide, Assistant, Proposer les adresses, Armoires — la recette doit s'appuyer sur les en-têtes de `PIO_Controles/Nomenclature/FaceAvant/Assistant/Adressage/Armoires.html`.
14. Le catalogue électrique (communs, bornes, signaux) alimente carnet, Liste E/S et fenêtre de voie : « non renseigné » / « à définir » ne doivent jamais être inventés (ancien « TB1 / voie N » supprimé).
