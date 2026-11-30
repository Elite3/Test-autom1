# Inventaire fonctionnel — AutoProcess (préfixe AP), référence v19

Sources lues : `split/bureau/M_AP.gs` (serveur), `pages-drive/AP_*.html` (14 pages), `inv/api-surface.json`.
Hors périmètre détaillé (blocs communs à 5 modules, à inventorier une seule fois ailleurs) : `AFFAIRE_` (dossier d'affaire, serveur + `AP_AffaireNav.html` côté page), `EXPORT_` (exports Sheets/Docs « export-v1 »), `COLLAGE_` (contrôle de collage des fichiers), socle `SUITE` (dates Paris, échappement, cellule CSV), mécanique d'emballage `MONDE_AP` / Proxy / `MEGA_VERSIONS_`.

---

## 1. Rôle du module et utilisateurs

AutoProcess (« Étude process ») est l'atelier de **conception fonctionnelle** d'une installation automatisée : découpage en ouvrages, pose d'équipements depuis la bibliothèque PLC IO Lite (E/S engendrées et nommées selon les règles de Lite), saisie de la logique de conduite (mesures, seuils, détecteurs, modes, défauts, règles SI/ALORS, séquences GRAFCET, régulations PID, fonctions programmées, arrêts d'urgence, échanges inter-automates), contrôles de cohérence poussés, puis **production des livrables** : analyse fonctionnelle (AF), synthèse chantier/exploitation, dossier client, liste des E/S (CSV contrat F4), liste des équipements (« motor list »), synoptique interactif. Il alimente PLC IO Lite (proposition de synchro) et les autres apps via le dossier d'affaire AutoPilot.
Le serveur ne calcule rien de métier : toute la logique est côté page (fonctions pures), le serveur lit/vérifie/écrit sur Drive.

Utilisateurs : automaticien / chargé d'études (saisie, génération), propriétaire du projet Apps Script (réglages), conducteur de travaux et exploitant (lecteurs de la synthèse), client (lecteur de l'AF/dossier, accord client), IA externe (Gem / autre IA qui remplit la pré-étude via consigne).

---

## 2. Écrans / vues

```
En-tête (barre fixe)
├── Titre + code/nom d'affaire (entete-affaire)
├── Pastilles : Drive « 💻 Local »/en ligne · « ⚠ Copie locale impossible » · état du document (modifié / enregistré)
├── 🕒 Thème · 💾 Enregistrer · 📂 Ouvrir · ⏪ Points (restauration) · ⋯ Menu Plus
├── Bandeau « Nouveau dans l'affaire » (reprise installation AutoArchi) [Voir] [Ignorer] [✕]
├── Bandeau de panne JS (erreurs visibles, contrôle des versions des fichiers)
└── Onglets : 📁 Affaire · 📝 Pré-étude · 🏗 Ouvrages · ⚙ Équipements · 🧾 Liste · 📎 Annexes · 🔀 Logique · ✏ Synoptique · 📄 AF · 🔗 Synchro · 📋 Synthèse
Panneau ❓ Aide (latéral, par onglet, recherche, impression, Google Doc)
Modales : liste des études, conflit d'enregistrement, homonyme, suppression, import (rapport), coller JSON, points de restauration,
          thème, Paramètres (3 cartes), première connexion, instance (équipement), reprise installation, annexe design, visionneuse.
```

### 2.1 📁 Affaire
- **Carte dossier d'affaire AutoPilot** (en tête pour une étude neuve) : « Choisir l'affaire dans la liste » (lecture au clic), recherche (code/désignation/client/site, sans accents), choix d'un clic, « ＋ Nouvelle affaire » (aperçu du code normalisé, affaires proches à une faute de frappe, archivées signalées), Créer et lier / Lier / Créer quand même, « Plus tard ». Une fois liée : fiche d'affaire (code, nom, client, site) avec bouton de mise à jour de la fiche, liste des fichiers publiés par les autres apps (télécharger, ouvrir dans Drive, [Ignorer], « Tous »), ↻ Actualiser, Délier (affaire introuvable), boutons « ⤵ Reprendre l'installation » et « 📤 Tel que construit ».
- **Affaire** (champs code, nom/désignation du projet, client, site, auteur) — client/site remplacés par la fiche quand l'étude est liée.
- **Nommage des repères automate** : ordre (SIG_REP…), séparateur, casse, gestion des doublons, identifiant + place, longueur max, contrôle de caractères (PAC ME), règles du catalogue oui/non ; exemples de repères calculés.
- **Bibliothèque PLC IO** : état (source, date, nb modèles, règles de nommage présentes/absentes), 🔄 Relire depuis PLC IO, 📥 Importer un fichier bibliothèque.
- **Fichier de l'étude** : 💾 Enregistrer, 📂 Ouvrir, ➕ Nouvelle étude, ⬇ Exporter (.json), ⬆ Importer (.json).

### 2.2 📝 Pré-étude (la « fiche »)
- Barre : ⟲ Reprendre l'étude actuelle dans la fiche, ✨ Compléter depuis les modèles, ↶ Fiche précédente, 🕘 Instantanés (n), 🗑 Vider la fiche.
- **① La fiche** : sections tabulaires éditables (ajout/suppression de lignes, re-rendu sans perte de focus), rubriques facultatives à cocher : §1 Ouvrages, §2 Équipements (repère, modèle, ouvrage, désignation, statut, variateur, aval, aval via stockage, tourne avec, E/S en plus…), §3 Mesures, §4 Seuils, §4 bis Détecteurs*, §5 Modes (case « standard » Auto+Manu), §5 bis Commandes/fonctions*, §5 ter Échanges inter-automates* (+ équipements d'un autre automate « externes »), §6 Défauts, §7 Règles SI/ALORS, §7 bis-quater Séquences/Étapes/Transitions*, §8 Régulations*, §9 Zones AU, §10 Descriptif/architecture/références*, Hypothèses*, Questions* (* = rubrique facultative). Aperçu des repères automate par ligne, marqueurs « proposé », candidats issus du projet PLC IO lu, candidats AutoArchi (externes), arbre d'organisation et déclarations des autres études (lecture au clic).
- **② Avec une IA** : 💎 Copier pour mon Gem, 📋 Message complet (autre IA), zone de collage + ⬇ Mettre la réponse dans la fiche.
- **③ Générer l'étude** : 🔍 Vérifier (rapport bloquants/erreurs/alertes/corrections/à compléter), ⚙ Générer l'étude (avec bilan des pertes hors fiche). État « Étude générée le … » / « pas encore générée ».

### 2.3 🏗 Ouvrages
Formulaire « Nouvel ouvrage » (numéro, libellé, fonction) + ➕ ; liste éditable en ligne ; 🗑 (annulable) avec bilan.

### 2.4 ⚙ Équipements
- **Poser des équipements** : source (équipement de base / composite), modèle, ouvrage, préfixe, début/fin/pas, nombre de chiffres (padding), suffixe(s) (A, A,B,C, A-C), libellé, statut d'intégration, lot ; résumé des options ; aperçu des repères ; ➕ Poser (erreurs/avertissements).
- **Liste des équipements** : filtre texte (repère, libellé, modèle, repères automate), cartes avec puces E/S, ✏️ éditer, 🗑 supprimer (annulable).
- **Modale instance** : repère, libellé, ouvrage, statut, lot, marque, tension, puissance (kW), variateur, contacteur de ligne ; table des E/S (signal, nature DI/DO/AI/AO, type, libellé, place du code Auto/Préfixe/Suffixe, repère automate, adresse relue) avec ajout/modif/suppression ; éléments d'un composite.

### 2.5 🧾 Liste (matrice « motor list »)
Filtre par ouvrage, tri par colonne (↑/↓), colonnes fixes (Repère, Composite, Désignation, Ouvrage, Modèle, Variateur, Puissance kW, Tension, Contacteur de ligne, Marque) + une colonne par signal (DI/DO/AI/AO), cases = adresse relue / « ● » non relue ; saisie directe (variateur, puissance, tension, contacteur, marque) ; totaux de puissance (vue et étude) ; vue cartes sur téléphone ; ⬇ CSV, 🖨 Imprimer/PDF, ↗ Google Docs, ↗ Google Sheets.

### 2.6 📎 Annexes
Boutons 📷 Photo/image, 🌐 Page interactive (.html), 📐 Étude design (.json), 📋 Coller une étude design. Cartes groupées par ouvrage : légende, ouvrage, case « Dans l'analyse fonctionnelle », ▶ Ouvrir (page), voir en grand (image/plan), ⬇ Plan SVG, ➕ Préparer la pose (depuis la nomenclature), 🗑. Visionneuse sandbox. Modale design : rapport de contrôle, différences avec l'annexe rangée, Remplacer.

### 2.7 🔀 Logique (par ouvrage, sélecteur d'ouvrage)
- E/S exigées par les asservissements (➕ Créer l'E/S).
- Synoptique de l'ouvrage (figures calculées).
- Mesures et seuils (échelle par AI : min/max/unité/signal/plateforme, ✔ Appliquer l'échelle ; seuils NTB/NB/NH/NTH/AUTRE, valeur, tempo ; ➕ Ajouter le seuil ; détecteurs TOR adossés : ➕ Adosser, ➕ Créer « Discordance … ») ; figures échelle/seuils/boucle.
- Séquences (lecture + contrôles + GRAFCET ; « 📝 Modifier dans la fiche »).
- Règles (catégorie, libellé, logique ET/OU, tempo, conditions, actions ; ✔ Appliquer, 🗑, ➕ Condition, ➕ Action, ➕ Ajouter la règle ; logigramme).
- Régulations (mesure, sorties, consigne, PID, sens, repli, « à définir » ; ➕ Sortie ; ✔ / 🗑).
- Modes (➕ Mode, 🗑, « Auto + Manu sur tous les équipements commandés »).
- Défauts (communs au projet ; ➕ Défaut, 🗑, « Proposer les défauts types (AD, ALM, mesures 4-20 mA) »).

### 2.8 ✏ Synoptique (éditeur SynoptiQ en iframe sandbox)
En-tête : affaire (lecture), ↶ ↷ (pile du dessin), Relire les adresses, ⤢ Plein écran. Sous-onglets :
- **Synoptique** : palette bibliothèque (gauche), plan (pan/zoom, ◀▲▼▶, ➖ 100% ➕, Ajuster), ■ Tirer Flux, ● Tirer Asserv., calques Flux/Asserv., ▶ Animation, + Flux matière, + Asserv., objets (silo, trémie, vis, écluse, doseur, pesage, générique, cuve), inspecteur Propriétés, Agrandir le plan, menu clic droit.
- **Dossier client** : cartouche (statut d'approbation modifiable), 4 chiffres clés, figure, chaîne de flux, fiches par actionneur, matrice cause/effet ; 📋 Copier texte, 📄 Rapport HTML, ↗ Google Docs, 🖨 Imprimer/PDF.
- **Liste I/O** : filtres Tous/DI/DO/AI/AO, 📥 CSV, 📤 Publier dans l'affaire, Relire les adresses, ＋ Ouvrage/statut/lot.
- **Flux & logique** : listes des lignes process et asservissements, + Nouvelle ligne process, + Nouvel asservissement, Suppr.

### 2.9 📄 AF
Révisions (tableau éditable, ➕ Nouvelle révision), Rédaction (références, descriptif — auto si vide —, architecture, hypothèses, questions), Zones d'arrêt d'urgence (libellé, texte, équipements cochés), Accord client (nom, qualité, date, remarques), Produire l'AF : option logigrammes (sécurité / toutes / aucune), 👁 Aperçu, 🖨 Imprimer/PDF, ↗ Google Docs.

### 2.10 🔗 Synchro PLC IO
Projet PLC IO lié (liste des projets du dossier Lite, 🔄 Actualiser, 🔗 Lier, Délier, 📂 Ouvrir un fichier projet, 🔄 Relire les adresses, nom du projet cible, alerte « Nommage différent » + Adopter le nommage de PLC IO, liens d'affaire du projet Lite). Synchroniser : mode fusionner/écraser, 🔍 Préparer la synchro (grisé si bloquants), Aperçu (chiffres + détails : ajoutés, modifiés, à retirer/supprimés, désaffectés, refusés + Rattacher, trop longs, réseau, modèles ajoutés…), 📤 Publier la proposition pour PLC IO Lite, ⬇ Télécharger le projet PLC IO, Annuler.

### 2.11 📋 Synthèse
Chiffres (ouvrages, équipements, E/S, affectées), Diagnostic (messages avec « Ouvrir »), Liste des E/S (⬇ CSV, 📤 Publier dans l'affaire, ✏️), Variables échangées avec la supervision, 🖨 Imprimer (synthèse étude) + ↗ Google Docs ; carte « Synthèse chantier et exploitation » : 👁 Aperçu, 🖨 Imprimer/PDF, ↗ Google Docs.

### 2.12 Menu ⋯ Plus
❓ Aide sur l'onglet, 🕒 Affichage, ➕ Nouvelle étude, ⬇ Exporter l'étude (.json), ⬆ Importer une étude (.json), 📋 Coller une étude (JSON/IA), 🤖 Consigne IA — pré-étude (.md), 🤖 Consigne IA — compléter l'étude (format complet, .md), 📥 Importer une bibliothèque, 🔄 Relire la bibliothèque, ⬇ Liste des E/S (.csv), 🗑 Supprimer des études (Drive), ⚙ Paramètres.

### 2.13 Partout
Bouton « ↗ Google Sheets » posé automatiquement après chaque tableau exportable (ouvrages, liste-es, liste-equipements, seuils-*, détecteurs-*, modes-*, défauts, séquence-*, révisions, supervision, nomenclature-*, résultats-*, fiche pe-*, pe-echanges, pe-externes, pe-historique, études, points).

---

## 3. Fonctionnalités

Légende : P = page (fonction JS), S = serveur (.gs).

### 3.1 Étude : cycle de vie, stockage, sécurité des données
- **AP-F01** Nouvelle étude → document vierge `etude-process` (id `etp-…`, nommage = défauts Lite) ; confirmation si modifs non enregistrées + point de restauration ; renvoi sur l'onglet Affaire. P `nouvelleEtude`, `uiNouvelleEtude`.
- **AP-F02** Copie locale automatique à chaque modification (localStorage `ETUDE_PROCESS_V2`), relue au rechargement ; gros textes (plans SVG, vignettes > 1024 car.) déportés en IndexedDB `autoprocess-annexes` avec empreinte ; migration depuis `ETUDE_PROCESS_V1` ; pastille + toast unique si stockage plein. P `marquerModifie`, `enregistrerLocal`, `restaurerLocal`, `anxLocal*`.
- **AP-F03** Refus d'enregistrer / exporter en Doc tant qu'une annexe locale manque (morceau IndexedDB absent). P `messageAnnexesLocales`.
- **AP-F04** Enregistrer sur Drive (💾) : fichier `ETUDE_<code>_<projet>.json` (ou `ETUDE_<code>.json` sans projet) dans le dossier « Étude process » ; garde anti-écrasement par date de base (conflit → modale Recharger / Enregistrer une copie / Annuler, jamais « écraser quand même ») ; refus d'homonyme (même code + même projet, lu dans le contenu) avec « Ouvrir l'existante » ; renommage annoncé d'un ancien `ETUDE_<code>.json` ; fichier hors dossier réglé → question « autre emplacement » ; fichier introuvable → nouveau fichier signalé ; panne Drive → arrêt. P `enregistrerEtudeDrive`, `htmlModaleConflitEtude` ; S `apiEnregistrerEtude`, `_texteHomonyme_`, `_modifieDepuis_`.
- **AP-F05** Sauvegarde datée automatique : avant la 1re réécriture du jour (Paris) d'une étude existante, copie `_Sauvegardes/<AAAA-MM-JJ>/SAUVEGARDE_<fichier>_<jour>.json` ; jamais supprimée ; échec = pas d'enregistrement. S `_copieDuJour_`.
- **AP-F06** Ouvrir une étude : liste des études du dossier (affaire et projet lus dans le contenu, date), copie d'affichage navigateur « Lu à HH:MM » remplacée par la liste fraîche (Ouvrir/🗑 grisés tant qu'elle n'est pas là, copie liée à l'empreinte du dossier). P `uiOuvrirListeEtudes`, `lireCopieEtudes` ; S `apiListerEtudes`, `apiChargerEtude`.
- **AP-F07** Supprimer une étude : corbeille Drive (30 j), option « avec ses annexes » (dossier `Annexes/<code>` non jeté si une autre étude vivante porte le code) ; jamais le projet Lite ni les Docs. P `uiDemanderSuppressionEtude` ; S `apiSupprimerEtude`, `_dossiersAnnexesDe_`.
- **AP-F08** Exporter l'étude en .json (téléchargement). P `exporterEtudeFichier`.
- **AP-F09** Importer une étude (.json ou collage texte d'IA tolérant : blocs ```json, texte autour, BOM) : analyse sans toucher à l'étude ouverte, rapport B/E/A/C (bloquants, erreurs, alertes, corrections automatiques), confirmation, point de restauration, « Copier le rapport » pour renvoi à l'IA. P `lireJsonTolerant`, `analyserImportEtude`, `appliquerImportEtude`, `texteRapportImport`, `controlerEtude`.
- **AP-F10** Normalisation à la lecture de toute étude (fichier, Drive, local) : module/schéma vérifiés, champs manquants complétés, directions hors DI/DO/AI/AO vidées mais conservées (`directionInconnue`), types de donnée par défaut, rôle/rang/quantité retrouvés pour anciens composites, logique et annexes normalisées, indice AF recalculé. P `normaliserEtude`, `normaliserLogique`, `normaliserAnnexes`.
- **AP-F11** Points de restauration (⏪) : instantané IndexedDB `autoprocess-restauration` pris avant chaque geste qui supprime/remplace (import, vider fiche, générer, nouvelle étude…) ; 20 points max, 40 Mo, 15 Mo/point ; lister, prendre un point, restaurer, télécharger. P `pointAvant`, `uiPoints`, `uiPointRestaurer`, `uiPointTelecharger`.
- **AP-F12** Annulation immédiate d'un geste destructif (toast « Annuler » après suppression d'ouvrage, d'équipement, de mode, de défaut, de règle…). P `gesteAnnulable`.
- **AP-F13** Mode hors ligne (page hors Apps Script) : travail local, appels serveur rejetés explicitement ; pastille « 💻 Local ». P `appelServeur`, `majPastilleDrive`.
- **AP-F14** Empreinte des réglages : toute écriture serveur refusée si les réglages ont changé depuis l'ouverture de la page (« rechargez »). P `appelServeur` (APPELS_ECRITURE) ; S `_empreinteReglages_`, `_refusPage_`.
- **AP-F15** Étude quittée pendant un appel : la réponse n'écrit rien dans l'étude affichée. P `etudeQuittee`.

### 3.2 Affaire, nommage, bibliothèque
- **AP-F16** Saisie de l'affaire (code, nom/désignation, client, site) ; code = code d'affaire, figé après le 1er enregistrement si liée. P `renderAffaire`, `uiAffaire`, `affaireLiable`.
- **AP-F17** Réglages de nommage (ordre, séparateur, casse, doublons, identifiant + place, longueur max, caractères PAC ME, règles du catalogue) ; repère automate calculé par la formule de Lite recopiée. P `uiNommage`, `assemblerRepere`, `tagEs`, `reglesNommageCourantes`, `nommageNormalise`.
- **AP-F18** Contrôles de repère : longueur > max = bloquant (pose refusée, point non envoyé à la synchro), caractères refusés par PAC ME = alerte. P `diagnostiquerRepere`, `controlerReperes`.
- **AP-F19** Place du code signal par E/S : Auto (règle du catalogue sinon ordre) / Préfixe / Suffixe. P `positionSignal`, `regleEs`.
- **AP-F20** Lire la bibliothèque PLC IO depuis le dossier Lite (`catalogue_equipements.json`, `catalogue_composites.json`, `regles_nommage.json`) ; copie locale gardée si relecture en échec ; avertissements. P `relireBibliothequeDrive`, `definirBibliotheque`, `restaurerBibliothequeLocale` ; S `apiLireBibliotheque`, `apiDemarrage`, `_lireBibliothequeLite_`.
- **AP-F21** Importer un fichier bibliothèque à la main (tableau équipements, composites, paquet complet ou règles de nommage). P `lireFichierBibliotheque`, `importerBibliothequeTexte`.
- **AP-F22** Démarrage : lecture bibliothèque + état des dossiers + empreintes ; si non réglé, la page fonctionne en local et le propriétaire voit la fenêtre de première connexion. S `apiDemarrage` ; P `ouvrirFenetrePremiereConnexion`.

### 3.3 Dossier d'affaire AutoPilot (vu depuis AP)
- **AP-F23** Lister/rechercher les affaires (au clic, cache serveur, ↻ frais), choisir, créer (idempotent, code normalisé, codes réservés refusés, proches signalés), lier (`data.affaireLiee = { code, le, precision }`, effectif après 💾). P `uiAffaireListe`, `uiAffaireRecherche`, `uiAffaireCreer`, `affaireLier`, `affaireProches` ; S `apiAffaires`, `apiAffaireCreer`, `apiAffaireOuvrir`, `apiAffaireLier`.
- **AP-F24** Fiche d'affaire fait foi : client/site de l'étude remplacés par ceux de la fiche ; correction de la fiche (nom, client, site). P `affaireAppliquerFiche`, `uiAffaireCorriger` ; S `apiAffaireCorriger`.
- **AP-F25** Fiche + fichiers publiés en un appel ; liste des publications des autres apps (PLC-IO-Lite `plc-materiel`, AutoControl `essais-boucles`, AutoTerrain `autoarchi-import`) ; télécharger tel quel (avertissement si autre code) ; [Ignorer] mémorisé par étude. P `affaireCharger`, `uiAffaireTelecharger`, `uiAffaireIgnorer` ; S `apiAffaireDetail`, `apiAffaireFichiers`, `apiAffaireLire`, `apiAffaireNoter`.
- **AP-F26** Délier une affaire introuvable (jamais recréée d'office). P `uiAffaireDelier`.
- **AP-F27** Raccourci de l'étude dans `Affaires/<code>/AutoProcess/` (« <précision> — <libellé> »), posé/retiré à l'enregistrement, mémoire `AP_RAC_<fileId>`, retraits en échec retentés. S `_tenirRaccourciEtude_`, `_planRac_`, `_jouerRac_`.
- **AP-F28** Publication automatique de la **liste des équipements** (module `liste-equipements` v1.3.0) à chaque 💾 d'une étude liée : équipements du haut (simples + parents de composite) avec `id`, `kindPropose` (pump/valve/sensor/tank/other), statut d'intégration, flux en repères, ligne + échanges ; seulement si contenu changé (empreinte) et ≤ 1 fois / 5 min ; jamais bloquant ; affaire archivée → silence ; recalcul de la vue consolidée `projet.json`. S `_publierListeEquipementsAuto_`, `_listeEquipementsData_`, `_kindPropose_`, `_echangesPublies_`, `_vueApresPublication_`.
- **AP-F29** « 📤 Tel que construit » : publication immédiate `etat: construit`, lignes STUDY omises et citées. P `uiPublierTelQueConstruit` ; S `apiAffairePublierListeEquipements`.
- **AP-F30** Publier la liste des E/S dans l'affaire (même texte que le CSV téléchargé), précision du lien. P `publierListeEsDansAffaire` ; S `apiAffairePublierListeEs`.

### 3.4 Reprise de l'installation AutoArchi
- **AP-F31** Bandeau « Nouveau dans l'affaire » à l'ouverture d'une étude liée/enregistrée si la référence AutoArchi la plus récente de l'usine n'est ni reprise ni ignorée ; lecture bornée, échec silencieux noté (`AP_REPRISE_AA_ECHEC`). P `riaSuivre`, `riaRendreBandeau` ; S `apiRepriseInstallationNouveau`.
- **AP-F32** Aperçu de reprise : périmètre de l'affaire, référence en vigueur (plus récente lisible), automates, équipements du périmètre classés par marqueurs (prévu → NEW, modifié → EXISTING avec « avant », retiré → TO_REMOVE jamais coché d'office, autre affaire/archivée → décoché cité), forme AutoProcess du repère (LT-10 → LT_10), doublons refusés. S `apiRepriseInstallationApercu`, `_marquesRepriseAA_`, `_formeAP_`.
- **AP-F33** Choix de l'automate (1 étude = 1 automate), rapprochement avec la fiche (refInstallation d'abord, repère ensuite proposé, jamais le libellé), modèle proposé seulement si nom exact, canalisations → « aval », renommages suivis ; confirmation → fiche remplacée (instantané), `data.installation`, 💾, décision « importe » notée. P `riaCalcul`, `riaAppliquer`, `uiRiaReprendre` ; S `apiRepriseInstallationNoter`.
- **AP-F34** Ignorer une publication (bandeau ou fenêtre) pour cette étude (20 dernières décisions, `AP_REPRISE_AA_<id>`). P `uiRiaIgnorer`.

### 3.5 Pré-étude (fiche, IA, génération)
- **AP-F35** Fiche éditable rangée dans l'étude (`data.preEtude.fiche`) avec rubriques facultatives (décochée = masquée, non exigée, mais conservée et générée) ; cochage d'office d'une rubrique remplie par une nouvelle fiche ou de « Commandes » si une règle cite une commande. P `renderPreEtude`, `uiPE`, `uiPERubrique`, `cocherRubriquesNouvellesPE`, `cocherCommandesCitees`.
- **AP-F36** Syntaxe textuelle SI/ALORS : conditions (« VB101 NB », « NON … », « EL201/AM = 1 », « en Auto », « défaut 2 », « G1/X3 », commande = valeur), ET/OU, parenthèses développées en plusieurs règles ; actions (démarrer, arrêter, ouvrir, fermer, interdire, secours, alarme N, activer/désactiver sortie, lancer/stopper fonction) ; E/S en plus « AD (DI) libellé ; … » ; durées « 5 », « 2,5 », « 1 min 30 », « à définir ». P `texteVersConditions`, `eclaterOu`, `texteVersActions`, `texteVersEs`, `dureeSecondes`, `tempoRegle`.
- **AP-F37** Repère saisi normalisé (sans espaces, majuscules) ; découpe préfixe/index/suffixe. P `normRepere`, `decouperRepere`.
- **AP-F38** ✨ Compléter depuis les modèles : propose (marqué « proposé ») mesures des AI, seuils NB/NH, défauts types (AD, ALM, 4-20 mA, sécurité, discordance), détecteurs adossés (contact ISA ↔ mesure même lettre/numéro, même ouvrage), positions surveillables (FDC O/F), règles types (retour de marche RM, position, AD, arrêts en cascade, niveaux de bac NIVH/NIVB), paramètres et défauts des fonctions typées ; jamais de doublon ; retrait des propositions non modifiées devenues sans objet. P `completerFicheDepuisModeles`, `propositionsModele`, `propositionsDetecteurs`, `propositionsRegles`, `reglesNiveauBac`, `cascadeLigne`, `completerReglesTypes`, `completerFonctionsTypees`, `retirerAutoDe`, `retirerNiveauxSansObjet`.
- **AP-F39** Arrêts en cascade non générés (aval sans retour de marche unique) dits par Vérifier. P `cascadesNonGenerees`.
- **AP-F40** Renommer un repère dans la fiche : propagé partout (éléments REP_X, règles texte, externes), renommage mémorisé pour garder l'identité à la génération. P `renommerRepereFiche`, `noterRenommage`, `repereRenomme`, `renommerExterneFiche`.
- **AP-F41** Robustesse au renommage d'un modèle dans PLC IO (nom ↔ id mémorisé). P `synchroniserModelesFiche`.
- **AP-F42** Reprendre l'étude actuelle dans la fiche (étude saisie à la main → fiche). P `ficheDepuisEtude`, `uiPEReprendre`.
- **AP-F43** Fiche précédente, instantanés (fiches remplacées), vider la fiche (avec point de restauration). P `remplacerFiche`, `uiPEPrecedente`, `uiPEInstantanes`, `uiPERestaurerInstantane`, `uiPEVider`.
- **AP-F44** Message pour IA : mode Gem (contrat du projet seul, numéros de sections conservés) ou message complet autonome (rôle, méthode, contrat, exemple, bibliothèque réelle, échanges de l'étude) ; fiche canonique (sans marqueurs ni vides) ; copie presse-papiers. P `messagePourIA`, `messageGem`, `consigneIAPreEtude`, `ficheCanonique`, `uiPECopierMessage`.
- **AP-F45** Charger la réponse de l'IA dans la fiche (texte tolérant), marqueurs reportés (lignes inchangées gardent « proposé », nouvelles marquées), alerte si sections réduites (« défauts 17 → 0 »). P `uiPEChargerReponse`, `ficheDepuisPreEtude`, `reporterMarqueurs`, `sectionsPlusPetitesPE`.
- **AP-F46** Télécharger la consigne IA pré-étude (.md) et la consigne « format complet » (.md) avec exemple minimal cohérent avec la bibliothèque. P `telechargerConsigneIAPreEtude`, `telechargerConsigneIA`, `exempleMinimalIA`, `consigneIA`.
- **AP-F47** 🔍 Vérifier : compilation sans toucher à l'étude → rapport bloquants / erreurs / alertes / corrections / « à compléter » (seuils non cités, fonctions incomplètes, séquences…), plus contrôles de conduite et appariement des échanges. P `compilerPreEtude`, `completude`, `verifierFichePE`.
- **AP-F48** ⚙ Générer l'étude : compile la fiche (format `autoprocess-pre-etude` v1 ; bibliothèque obligatoire) et remplace ouvrages, équipements et logique en GARDANT les identités (ouvrage même numéro, équipement même repère/étiquette, E/S même code → ids stables pour Lite et outils aval), conserve ce que la fiche ne porte pas (lot, caractéristiques, libellés…) ; avant : bilan de ce qui serait perdu (modifs faites hors fiche, par clés métier) et confirmation ; signature de génération. P `uiPEGenerer`, `genererDepuisFiche`, `appliquerEtudeCompilee`, `apparierEquipements`, `reprendreHorsFiche`, `ecartsGeneration`, `signatureEtude`, `etudeModifieeHorsFiche`.
- **AP-F49** Candidats PLC IO : équipements du projet Lite lu absents de la fiche (groupés préfixe+index), ajout d'un clic. P `candidatsLite`, `uiPELiteCandidat`.
- **AP-F50** Échanges avec d'autres automates (`data.echanges`) : déclarations émis/reçu, distant (ligne `lig-…`), repère, libellé, type TOR/état (2-32 valeurs) ; ligne de l'étude depuis l'arbre d'organisation (lecture au clic, ligne de l'automate repris proposée) ; propositions issues des autres études de l'affaire (« Reprendre comme reçu/émis », copie dans CETTE étude seulement) ; appariement vérifié. P `htmlEchangesPE`, `uiEch*`, `valeursEchange`, `propositionsEchanges`, `appariementEchanges`, `normaliserEchanges` ; S `apiEchangesAffaire`, `apiEchangesOrganisation`.
- **AP-F51** Équipements d'un autre automate (« externes », sans E/S, jamais vers Lite ni publiés) cités par les flux ; candidats tirés de la référence AutoArchi. P `htmlExternesPE`, `uiExt*`, `candidatsExt`, `normaliserExternes`.

### 3.6 Ouvrages et équipements
- **AP-F52** Ajouter / modifier / supprimer un ouvrage (numéro entier ≥ 1, libellé, fonction) ; suppression avec bilan. P `ajouterOuvrage`, `modifierOuvrage`, `supprimerOuvrage`.
- **AP-F53** Pose en série depuis la bibliothèque : préfixe + index complété (padding) de début à fin par pas × suffixes ; composite = parent sans E/S + éléments (rôle, rang, quantité ; repère `<base>_<étiquette>`) ; E/S recopiées du modèle ; ≤ 200 instances par pose ; collisions de repères automate (pose et existant) bloquantes avec conseil de suffixe ; longueur bloquante ; caractères en alerte ; variateur par défaut du modèle. P `planifierPose`, `appliquerPose`, `listeSuffixes`, `uiPoser`, `majApercuPose`.
- **AP-F54** Modifier une instance (repère avec contrôle de conflits, libellé, ouvrage — pas pour un élément de composite —, statut NEW/EXISTING/REPRISE/TO_REMOVE/STUDY, lot, caractéristiques). P `modifierInstance`, `conflitsDeTags`, `uiAppliquerInstance`.
- **AP-F55** Puissance kW saisie à la française (« 7,5 », « 7,5 kW ») sinon refus ; défaut lu dans le modèle (`puissance`, `variateur`, champs additifs). P `analyserPuissance`, `defautsModele`.
- **AP-F56** Supprimer une instance (un parent emporte ses éléments) + nettoyage de la logique qui ne servait qu'à elle (ce qu'une règle cite reste, signalé). P `supprimerInstance`, `bilanSuppression`, `nettoyerApresSuppression`.
- **AP-F57** Ajouter / modifier / supprimer une E/S (code signal, direction, type, libellé, place) avec validation et mise à jour des références (citations). P `ajouterEs`, `modifierEs`, `supprimerEs`, `validerChampsEs`, `citationsEs`, `remplacerRefsEs`.
- **AP-F58** Filtrer la liste des équipements. P `correspondFiltre`, `uiFiltre`.

### 3.7 Logique (asservissements)
- **AP-F59** Échelle d'une AI : min, max, unité, signal (4-20 mA, 0-20 mA, 0-10 V, autre), plateforme brute (RX3i 0-32000, S7 0-27648, perso) ; refus si un seuil sortirait de l'échelle ; rupture NE43 (3,6 / 21 mA). P `definirMesure`.
- **AP-F60** Seuils NTB/NB/NH/NTH (un par mesure, ordre NTB < NB < NH < NTH, dans l'échelle) ou AUTRE nommé avec sens ; valeur « à définir » admise ; tempo ; nom existant jamais renommé ; suppression refusée/avertie si citée. P `validerSeuil`, `ajouterSeuil`, `modifierSeuil`, `nomSeuilAutre`, `supprimerSeuil`.
- **AP-F61** Détecteurs TOR adossés à une mesure : position, sens (deviné du repère ISA LSH/LSL), écart de discordance (défaut 5 % de l'échelle) ou bornes, tempo (défaut 10 s), cohérence avec les seuils (détecteur haut au-dessus du NH, bas sous le NB), création du défaut « Discordance X / Y ». P `validerDetecteur`, `ajouterDetecteur`, `coherenceDetecteur`, `creerDefautDiscordance`, `sensDevine`.
- **AP-F62** Modes de marche : ajouter/modifier/supprimer ; « Auto + Manu sur tous les équipements commandés ». P `ajouterMode`, `ajouterModesStandard`.
- **AP-F63** Défauts : code numéro unique, libellé, source, gravité (alerte/défaut/sécurité), acquittement (auto/manuel) ; suppression avertie si cité ; défauts types proposés (retour AD, ALM, mesure 4-20 mA). P `ajouterDefaut`, `modifierDefaut`, `supprimerDefaut`, `proposerDefautsTypes`, `ajouterDefautsTypes`.
- **AP-F64** Règles SI/ALORS : numéro unique, catégorie (démarrage, arrêt, sécurité, secours/bascule, alarme, autre), ouvrage, logique ET/OU, tempo (nombre ou à définir), conditions (seuil, état E/S TOR, mode, défaut, étape active, commande/fonction ; négation), actions (11 types, sorties DO précises pour activer/désactiver) ; validation de chaque condition/action. P `ajouterRegle`, `modifierRegle`, `validerCondition`, `validerAction`, `ajouterCondition`, `ajouterAction`, `supprimerRegle`.
- **AP-F65** Séquences GRAFCET : étapes (numéro, initiale unique, actions maintenues limitées), transitions (de/vers, réceptivité, tempo d'étape), arrêt (fin de cycle/immédiat), reprise après AU (étape initiale/en cours) ; saisie via la fiche ; contrôles de structure, atteignabilité, puits, divergences OU non exclusives, vivacité (transition déjà vraie à l'entrée). P `controlerSequence`, `vivaciteSequence`, `vraieAEntree`.
- **AP-F66** Régulations PID : mesure (PV), sorties (AO existante ou « à créer » ; sorties conditionnelles de secours « P1104 si R17 »), consigne (valeur, source IHM), PID kp/ti/td, sens (proposé quand évident), sortie min/max, repli sur défaut, champs « à définir » (aucune valeur provisoire imprimée). P `ajouterRegulation`, `modifierRegulation`, `ajouterSortieRegulation`, `sensPropose`, `regADefinir`.
- **AP-F67** Commandes de supervision : bouton (impulsion), sélecteur (maintenu), choix parmi une liste. P (Logique, PreEtude 5 bis).
- **AP-F68** Fonctions programmées typées : modèles (dosage pondéral par recette, positionnement sur N positions, totalisation, remplissage alterné de cellules, chargement au poids, fonction libre) avec rôles lus/pilotés, paramètres (fixe/recette/écran/à définir, plage), défauts propres (+ défaut de refus de lancement), conditions de lancement, fin ; principes généraux (états, lancement, arrêt, défaut, relance, ordre dans le cycle). P `MODELES_FONCTION`, `normaliserFonction`, `controlesFonctions`, `defautsAttendusFonction`, `PRINCIPES_FONCTION`.
- **AP-F69** Flux matière (de → vers, tampon = via stockage sans arrêt en cascade) et auxiliaires (tourne avec) ; flux sur un capteur averti mais permis. P `ajouterFlux`, `supprimerFlux`, `avertFluxCapteur`, `capteurSansCommande`.
- **AP-F70** Zones d'arrêt d'urgence (libellé, texte, équipements cochés). P `ajouterZoneAU`, `modifierZoneAU`, `uiZoneEquipement`.
- **AP-F71** E/S exigées par les asservissements (ex. CONS pour une régulation, AM/AD) listées et créées d'un clic. P `esExigees`, `creerEsExigee`.
- **AP-F72** Contrôles de conduite : boucles de démarrage (interdictions croisées, stocks), polarité des détecteurs de niveau, démarrages vrais au repos, règles en double, régulation « autorisée » par sa règle de fermeture, démarrage sans Auto, sélecteur sans arrêt, AD = 1 (convention AD = 0 = défaut), discordance levée par plusieurs, etc. P `grapheDemarrages`, `bouclesDemarrage`, `polaritesNiveau`, `demarragesAuRepos`, `reglesEnDouble`, `incoherencesConduite`, `anomaliesConduite`.
- **AP-F73** Diagnostic global (erreur / alerte / info, cible cliquable) : code affaire vide, sans ouvrage, repère vide, rattachement d'ouvrage, composite orphelin, E/S sans code ou de nature inconnue, M sans AM (sauf vérin M/D), modèle absent de la bibliothèque, repère automate en double, trop long, PAC ME, ouvrage vide, E/S non encore dans PLC IO / non affectées + diagnostic logique + annexes. P `diagnostiquer`, `diagnostiquerLogique`, `diagnostiquerAnnexes`.
- **AP-F74** Seules les erreurs équipements/E/S bloquent la synchro (la logique ne part pas à PLC IO). P `bloquantsSynchro`.
- **AP-F75** Contrôle complet d'une étude importée (ids uniques sur tout le fichier, références, ordre des seuils, séquences, régulations, zones, annexes) avec corrections automatiques sans ambiguïté. P `controlerEtude`.

### 3.8 Annexes
- **AP-F76** Ajouter des photos (réduites à 2000 px JPEG, vignette 320 px) déposées sur Drive `Étude process/Annexes/<code>/` ; ≤ 10 Mo. P `preparerImage`, `uiAjouterImages` ; S `apiAnnexeDeposer`, `_dossierAnnexesAffaire_`.
- **AP-F77** Ajouter une page HTML interactive (≤ 2 Mo) sur Drive ; ouverte dans une iframe sandbox sans allow-same-origin ; canal postMessage unique (envoi d'une annexe design). P `uiAjouterPage`, `ouvrirVisionneusePage`, `recevoirMessageVisionneuse` ; S `apiAnnexeDeposer`, `apiAnnexeLire`.
- **AP-F78** Importer/coller une « étude design » (`design-annexe` schéma 1 : plan SVG, paramètres, résultats, contrôles, nomenclature) : contrôle B/E/A/C, rangée DANS l'étude, remplacement (même designId) avec différences chiffrées ; SVG affiché uniquement en `<img>`. P `controlerDesignAnnexe`, `differencesDesign`, `rangerDesign`, `urlSvg`, `svgAvecTaille`.
- **AP-F79** Modifier une annexe (légende, ouvrage, inclusion dans l'AF), supprimer (fichier Drive conservé), voir en grand, télécharger le plan SVG. P `modifierAnnexe`, `supprimerAnnexe`, `uiTelechargerPlan`.
- **AP-F80** Préparer la pose depuis une ligne de nomenclature (modèle le plus proche suggéré, préremplit l'onglet Équipements). P `suggestionModele`, `uiPreparerPose`.
- **AP-F81** Annexes dans l'AF : section 7.x par ouvrage, « 10. Annexes » générales ; photos Drive insérées dans le Google Doc. P `blocsAnnexesOuvrage`, `blocsAnnexesGenerales` ; S `_imageDriveDocAF_`.

### 3.9 Synoptique (SynoptiQ)
- **AP-F82** Vue du dessin calculée depuis l'étude (nœuds, arêtes flux/asservissements/régulations, signal, adresse relue, échelle AI, badges) ; placement initial déterministe sur grille 300×220 selon l'ordre du flux, sans écriture. P `synVue`, `ordreFlux`.
- **AP-F83** Opérations du dessin en liste blanche, atomiques (tout ou rien), passant par les fonctions métier : poser (préfixe/index), déplacer, renommer, modifier (libellé/statut/lot ; ouvrage interdit sur élément), relier (flux + ligne process repère/matière/produit/mode/débit/unité/spécification/titre + asservissement associé), délier, ligne, poserObjet/deplacerObjet/modifierObjet/supprimerObjet, supprimer, mesure, asservir, modifierRegle, seuil, supprimerRegle, reguler, statut. P `SYN_OPS`, `synAppliquer`, `synVerifierOp`.
- **AP-F84** Tirer un asservissement : fenêtre avec choix (défaut à créer/choisir, seuil AUTRE ou existant réutilisé, tempo du seuil gardée/changée, monter en sécurité) ; doublon jamais recréé ; modulation/proportionnel → régulation « à définir ». P `synAsservir`, `synDonneesAsservir`, `synReguler`.
- **AP-F85** Annuler / rétablir les gestes du dessin (pile par étude, refus si l'étude a changé autrement). P `synAnnuler`, `synRetablir`, `synPileDeLEtude`.
- **AP-F86** Relire les adresses depuis le synoptique ; plein écran ; « Ouvrir dans 🔀 Logique » d'une règle. P `synAction`, `synPleinEcran`, `synOuvrirLogique`.
- **AP-F87** Onglet Liste I/O du synoptique : filtres par nature, CSV (mêmes octets que l'onglet Synthèse), publication dans l'affaire. P `synCsv`, `synPublierEs`, `synDonneesOnglet`.
- **AP-F88** Figure du synoptique pour impression/Doc (SVG échappé, repères coupés « … » avec infobulle, légende des couleurs). P `synFigureDonnees`, `synFigure`, `synRepereAffiche`.
- **AP-F89** Éditeur chargé à la demande depuis le serveur, contrôle de version. S `apiSourceSynoptique` ; P `synChargerEditeur`.

### 3.10 Documents produits
- **AP-F90** Analyse fonctionnelle (AF) en blocs neutres : 1. Gestion des modifications (révisions), 2. Documents de référence, 3. Descriptif (auto si vide), 4. Règles de nommage, 5. Architecture, 6. Principes généraux et arrêts d'urgence, 7. Description par ouvrage (description, équipements et capteurs, modes, séquences avec GRAFCET, asservissements en phrases, régulations, paramètres de supervision, synthèse par actionneur, matrice causes/effets, annexes), 8. Liste des défauts, 9. Points en suspens (questions, hypothèses, valeurs à définir), 10. Accord client (+ annexes générales) ; phrases générées (regroupement « idem pour … », règles types, échanges inter-automates), option logigrammes sécurité/toutes/aucune. P `construireAF`, `phraseRegle`, `blocsPrincipes`, `pointsEnSuspens`, `afEnHtml`.
- **AP-F91** Figures SVG : synoptiques par ouvrage (découpés > 12 fonctions), échelle et seuils, boucle de régulation, GRAFCET, logigrammes, matrice cause/effet (≤ 8 actionneurs par matrice), vue d'ensemble des zones. P `figsSynoptique`, `figSeuils`, `figEchelle`, `figBoucle`, `figsGrafcet`, `figLogigramme`, `matricesOuvrage`, `figZones`.
- **AP-F92** Révisions de l'AF : ajout/modif/suppression ; indice suivant = lettre après le plus grand indice (A…Z, AA) ; indice du document = celui de la dernière ligne (recalculé à chaque geste et à l'ouverture). P `ajouterRevision`, `indiceRevisionSuivant`, `recalculerIndiceDocument`, `indiceDeRevisions`.
- **AP-F93** Aperçu AF (mémorisé, invalidé si l'étude change), impression habillée (couverture, en-tête/pied à la charte). P `uiApercuAF`, `uiImprimerAF`, `imprimerHabille`.
- **AP-F94** Google Doc de l'AF / synthèse chantier : figures converties en PNG ×2, envoi par paquets, même Doc à chaque export `<code>__AutoProcess__af` dans `Étude process/Exports/<code>/`, habillage charte, raccourci dans l'affaire ; refus si Doc modifié à la main sans confirmation. P `exporterGoogleDoc`, `svgEnPng`, `paquetsDeBlocs` ; S `apiExporterDoc`, `apiAjouterBlocsDocAF`, `_ecrireDocExport_`, `_docExportAutoProcess_`.
- **AP-F95** Synthèse chantier et exploitation (conducteur de travaux, exploitant) : 1. vue d'ensemble, 2. ce qui change sur le site (pose/dépose/essais), 3. conduite au quotidien, 4. fonctionnement zone par zone, 5. alarmes : que faire (première vérification, qui intervient), 6. ce qui reste à décider, 7. mots utilisés ; langage sans jargon. P `construireSynthese`, `phrasesReglesSimples`, `premiereVerification`, `quiIntervient`.
- **AP-F96** Synthèse de l'étude (onglet Synthèse) : chiffres, diagnostic, liste E/S, supervision ; impression + Google Doc `synthese-etude`. P `renderSynthese`, `uiImprimerEtude`, `boutonsExport`.
- **AP-F97** Dossier client : cartouche (affaire, indice, établi par, date locale, statut d'approbation : étude préliminaire / attente validation / BPE), 4 chiffres clés, figure, chaîne de flux, fiches par actionneur (E/S avec adresses relues + phrase de l'AF), matrice cause/effet ; sorties impression A4 paysage, rapport HTML autonome, Google Doc `dossier`, texte copié. P `dossierClient`, `dossierEnBlocs`, `dossierEnHtml`, `dossierEnTexte`, `dossierImprimer`, `synStatut`.
- **AP-F98** Liste des E/S CSV (contrat F4 v1) : BOM, ligne d'identité `#liste-es;csv-version=1;affaire=<code>;date=<jour Paris>`, 13 colonnes « ; » CRLF (Ouvrage, Repère équipement, Équipement, Modèle, Repère automate, Signal, Nature, Type, Libellé, Statut, Lot, Adresse, Id), cellules neutralisées (= + - @), nom `<jour>_<code>_liste-es.csv`. P `produireListeEsCsv`, `ligneIdentiteListeEs`, `celluleCsv`.
- **AP-F99** Matrice « motor list » : vue filtrée/triée, saisie directe, CSV, impression (redessinée en texte), Google Doc `liste-equipements`, Sheets. P `matriceEquipements`, `matriceVue`, `produireMatriceCsv`, `uiMatSaisie`, `uiImprimerMatrice`.
- **AP-F100** Export Google Sheets de n'importe quel tableau affiché → onglet du classeur `<code>__AutoProcess__tableaux` (même fichier à chaque fois, onglet par clé). P `EXPORT.boutonSheets`, `donnees` ; S `apiExporterSheet`.
- **AP-F101** Habillage à la charte (fichier facultatif « Charte » : nom, couleurs, logo, photo, police) pour impressions et Google Docs ; contrôlé (couleurs #rrggbb, images PNG/JPEG bornées). P `lireCharte`, `normaliserCharte`, `habillageGoogleDoc` ; S `_habillageDoc_`, `_habillerDocAF_`.

### 3.11 Synchro PLC IO Lite
- **AP-F102** Lister les projets du dossier Lite, lier/délier un projet (`data.lite.fileId`), ouvrir un fichier projet (projet nu ou enveloppe v1.2). P `listerProjetsLite`, `lierProjetLiteDrive`, `delierProjetLite`, `lireFichierProjetLite`, `lireProjetLite` ; S `apiListerProjetsLite`, `apiLireProjetLite`.
- **AP-F103** Relire les adresses et l'état des E/S de l'étude dans le projet Lite (lecture seule). P `relireProjetLiteDrive`, `relireAdresses`, `prendreLecture`.
- **AP-F104** Comparer le nommage (alerte « Nommage différent » détaillée) et adopter celui de PLC IO (refusé s'il crée des doublons). P `differencesNommage`, `uiAdopterNommageLite`.
- **AP-F105** Refus de synchro si Lite applique des règles de catalogue que l'étude n'a pas lues. P `reglesCatalogueManquantes`.
- **AP-F106** Préparer la synchro (fusionner / écraser) : points de l'étude reconnus par `etude.etudeId`/id ; points manuels et d'autres études intouchés ; copie de point hors étude délinkée (le plus ancien garde) ; orphelins retrouvés par repère (même voie) ; changement de nature → désaffectation ; repère pris → refusé (Rattacher possible) ; trop long → non envoyé ; disparus → TO_REMOVE (fusion) ou supprimés (écraser) ; restaurés ; points d'échange réseau (sans voie, DI/DO/AI/AO en INT) ; modèles ajoutés jamais écrasés ; ordre d'origine conservé ; rack 0 par défaut si création. P `preparerSynchro`, `fusionnerVersLite`, `pointLiteDepuisEs`, `pointLiteDepuisEchange`, `echangesEnvoyables`, `donneesLiteNeuves`, `resumeRapport`.
- **AP-F107** Aperçu chiffré et détaillé du rapport ; Rattacher une E/S refusée au point Lite existant. P `htmlRapport`, `uiRattacher`, `rattacherEsAuPointLite`.
- **AP-F108** Publier la proposition pour Lite (module `plc-proposition-etude`) : le serveur relit le fichier Lite (même date à la ms que la lecture, sinon conflit), vérifie projet + rapport, lien étude/affaire enregistré, enveloppe (id `prop-…`, base = date du fichier) dans `Affaires/<code>/AutoProcess/` ; AP n'écrit jamais chez Lite. P `publierPropositionLite` ; S `apiAffairePublierPropositionLite`.
- **AP-F109** Télécharger le projet PLC IO fusionné (enveloppe v1.2, `PROJET_<nom>_<jour>.json`) pour import manuel dans Lite (hors ligne / projet ouvert depuis fichier). P `telechargerSynchro`.
- **AP-F110** Après écriture/publication : reliaisons (E/S reposée reprend l'id du point Lite), mémorisation lecture/bilan. P `apresEcriture`, `appliquerReliaisons`.
- **AP-F111** Liens d'affaire du projet Lite affichés. P `liensAffaireLite`.
- **AP-F112** Ancien appel d'écriture du projet Lite : refus explicite. S `apiEcrireProjetLite`.

### 3.12 Réglages et interface
- **AP-F113** Paramètres (propriétaire seul pour modifier ; tous voient l'état) : 3 réglages — dossier PLC IO Lite (`AP_DOSSIER_LITE_ID`, signature = catalogues présents), dossier AutoPilot (`AUTOPILOT_RACINE_ID`), dossier « Étude process » (`ETUDE_PROCESS_DOSSIER_ID`, signature = un `ETUDE_*.json` ou `Annexes` sans fichier direct ; dossier vide seulement avec « dossier neuf, je confirme ») ; Tester puis Enregistrer ; ID ou lien Drive collé ; « ↩ Réglage précédent » ; révision + date ; contrôle croisé. P `uiMenuReglages`, `uiTester*`, `uiEnregistrer*`, `idDeSaisie`, `precedentPour` ; S `apiReglages`, `apiTesterReglages`, `apiEnregistrerReglages`, `_validerDossierLite_`, `_validerRacineAutopilot_`, `_validerDossierEtude_`, `gardeProprietaire_`.
- **AP-F114** Fenêtre de première connexion (réglages manquants ; « Plus tard » mémorisé pour les facultatifs seulement). P `ouvrirFenetrePremiereConnexion`, `uiPlusTardReglages`.
- **AP-F115** Thème clair / sombre / automatique selon plage horaire (à cheval sur minuit), appliqué avant affichage. P `lireTheme`, `themeEffectif`, `appliquerTheme`.
- **AP-F116** Aide contextuelle : boutons « ? » sur les titres de carte, panneau par onglet, recherche sans accents, impression, Google Doc `aide`. P `ouvrirAide`, `poserBoutonsAide`, `filtrerAide`, `imprimerAide`, `docAide`.
- **AP-F117** Bandeau de panne : toute erreur JS affichée ; contrôle de cohérence des versions des fichiers chargés. P (Index) `apPanne`, `AP_VERSIONS_ATTENDUES`.
- **AP-F118** Notifications (toasts) et affichage systématique des avertissements serveur. P `notifier`, `signalerAvertissements`.
- **AP-F119** Onglet actif ramené dans la barre (défilement horizontal), vue téléphone (cartes). P `ongletVisible`, `matTelephone`.

---

## 4. Données

### 4.1 Document d'étude (`ETUDE_<code>_<projet>.json`, enveloppe `automatisme/v1`)
`{ fmt:'automatisme/v1', module:'etude-process', moduleVersion:'1.0.0', schema:1, id:'etp-…', createdAt, updatedAt, auteur, affaire:{code,nom,client,site}, data:{…} }`
`data` :
- `nommage` {ordre, separateur, casse, doublons, identifiant, place, longueurMax(32), caracteres('PACME'), catalogue, [codesSens hérité sans effet]}
- `ouvrages[]` {id `ouv-`, numero, libelle, fonction}
- `equipements[]` {id, repere, libelle, prefixe, index, suffixe, ouvrage, lot, integration(NEW|EXISTING|REPRISE|TO_REMOVE|STUDY), compositeParent, etiquetteComposite, roleComposite, rangComposite, totalComposite, modele{type equipement|composite, bibliothequeId, nom, typeBibliotheque}, caracteristiques{marque, tension, variateur, contacteurLigne, puissance}, refInstallation?, es[]{id `es-`, signalCode, direction DI|DO|AI|AO, directionInconnue?, typeDonnee BOOL|INT|REAL|DINT|WORD, libelle, position auto|prefixe|suffixe, mesure?}}
- `lite` {fileId, projectName, lastUpdated, derniereSynchro, adresses{esId:{address,…}}, lueLe, bilan, nommageLite, source}
- `bibliotheque` {lueLe, source}
- Logique : `seuils[]`, `detecteurs[]`, `flux[]` {de, vers, tampon}, `auxiliaires[]` {aux, principal}, `modes[]`, `defauts[]`, `regles[]` {numero, categorie, libelle, ouvrage, logique, tempo{s}, conditions[], actions[], note}, `sequences[]` {repere, etapes[], transitions[], arret, reprise, note}, `commandes[]` {type bouton|selecteur|choix|fonction, modele, roles, params, defautsFct, lancement, fin}, `regulations[]` {pid, consigne, repli, sorties[], aDefinir[]}, `zonesAU[]`
- `document` {indice, revisions[], references, descriptif, architecture, hypotheses[], questions[], accordClient{nom,qualite,date,remarques}, statutValidation}
- `synoptique` {positions, lignes (repere, matiere, produit, mode, debit, unite, specification, titre), objets} (clé additive)
- `annexes[]` (design / image / page ; plan.contenu, vignette, fileId, ouvrage, legende, dansAF…)
- `preEtude` {fiche, precedente, instantanes[], majLe, genereeLe, rubriques[], renommes, signature}
- `affaireLiee` {code, le, precision} ; `installation` (automate repris) ; `echanges` {ligne, liste[], externes[]}

### 4.2 Fichiers Drive
| Emplacement | Contenu | R/W |
|---|---|---|
| Dossier Lite (`AP_DOSSIER_LITE_ID`) | `catalogue_equipements.json`, `catalogue_composites.json`, `regles_nommage.json`, `catalogue_materiel_automate.json` (exclu de la liste des projets, jamais lu), projets `PROJET_*.json` (format `PLC_IO_CONFIGURATOR_PROJECT` 1.2) | lecture seule |
| « Étude process » (`ETUDE_PROCESS_DOSSIER_ID`) | `ETUDE_*.json` | R/W |
| « Étude process »/`_Sauvegardes/<jour>/` | `SAUVEGARDE_<fichier>_<jour>.json` | W |
| « Étude process »/`Annexes/<code>/` | photos, pages HTML | R/W |
| « Étude process »/`Exports/<code>/` | `<code>__AutoProcess__tableaux` (Sheets), `<code>__AutoProcess__{af,synthese,synthese-etude,aide,liste-equipements,dossier}` (Docs) | W |
| « Étude process »/`_autopilot/` | `imports.json`, `precisions.json` (bloc AFFAIRE_) | W (bloc) |
| AutoPilot `Affaires/<code>/AutoProcess/` | publications `<jour>_<code>_<module>_<précision>_<hhmmss>.(csv|json)` : `liste-es` (CSV F4), `plc-proposition-etude`, `liste-equipements` ; raccourci de l'étude ; raccourcis des exports | W |
| AutoPilot `Affaires/<code>/` | `affaire.json` (fiche), `projet.json` (vue consolidée recalculée) | R (+W via bloc) |
| AutoPilot `Bibliotheques/AutoArchi/` | référence `autoarchi-installation` (précision = usine) | R |
| AutoPilot (arbre/périmètre) | `autopilot-organisation`, `autopilot-perimetre` (AutoTerrain) | R |
| Autres apps (affaire) | `plc-materiel`, `essais-boucles`, `autoarchi-import` | listés/téléchargés, jamais importés |

### 4.3 Propriétés du script
`AP_DOSSIER_LITE_ID`, `ETUDE_PROCESS_DOSSIER_ID`, `AUTOPILOT_RACINE_ID`, `AP_PROPRIETAIRE`, `AP_REGLAGES_REV`, `AP_REGLAGES_MAJ`, `AP_REGLAGES_PRECEDENT`, `ETUDE_PROCESS_ANNEXES_ID`, `ETUDE_PROCESS_ANNEXES_AFFAIRES` (carte code → dossier annexes), `AUTOPILOT_IMPORTS_ID`, `AUTOPILOT_PRECISIONS_ID`, `AUTOPILOT_ORGANISATION_ID` (indices du bloc), `AP_REPRISE_AA_<docId>`, `AP_REPRISE_AA_ECHEC`, `AP_PUB_LEQ_<docId>` {empreinte, le, nom, etat, attente, echec, code, precision}, `AP_RAC_<fileId>` {pose, aRetirer[]}.

### 4.4 Stockage navigateur
localStorage : `ETUDE_PROCESS_V2` (+ V1 héritée), `ETUDE_PROCESS_BIBLIOTHEQUE`, `autoprocess.listeEtudes` (copie d'affichage), copie des réglages (noms, jamais d'ID), thème, « plus tard ». IndexedDB : `autoprocess-annexes` (blobs), `autoprocess-restauration` (points + textes).

### 4.5 Formats d'échange / contrats cités
- Pré-étude `autoprocess-pre-etude` v1 (tableaux plats, références lisibles P101, LT101/NH).
- Annexe `design-annexe` schéma 1 (contrat `claude/autoprocess-annexe-design-contrat.md`).
- F4 liste-es CSV v1 (`_suite/contrats/F4-liste-es-csv-v1.md`), R-12 13 colonnes.
- `liste-equipements` v1.3.0 (`_suite/contrats/liste-equipements-v1.md`, § 5 équipements avec id, § 5 bis ligne + échanges ≤ 200, valeurs ≤ 32, § 8 ni E/S ni adresses).
- `plc-proposition-etude` 1.0.0 (contrat Lite `contrat-plc-proposition-etude.md`) : data {projetFileId, nomProjet, baseLastUpdated, projet, rapport}.
- `autoarchi-installation-v1` (§ 3 référence en vigueur, § 6 marqueurs prevuPar/retirePar/modifiePar).
- Règles : dossier-affaire-v1 (noms § 4.2, codes § 2), reglages-v1 v1.2, export-v1, manifeste-livraison ; projet Lite `PLC_IO_CONFIGURATOR_PROJECT` schéma 1.2 (generatedIOs, equipments, composites, hardwareTree, uiSettings, affairesLiees).

---

## 5. Échanges avec les autres modules

| Module | Sens | Quoi |
|---|---|---|
| **PIO / PLC IO Lite** | lecture | bibliothèque (catalogues + règles de nommage), projets (adresses, nommage `uiSettings`, liens d'affaire `affairesLiees`) ; formule de nommage recopiée de Lite (`assemblerRepere`, `generateIOs`) |
| PIO | écriture indirecte | proposition `plc-proposition-etude` dans l'affaire (Lite l'applique à base égale) ; ou fichier projet téléchargé à importer ; points d'échange réseau L1-PIO-32 |
| **AA / AutoArchi** | lecture | référence `autoarchi-installation` (reprise, externes, ligne de l'automate) |
| AA | publication | `liste-equipements` (kindPropose, flux, échanges, `refInstallation`) |
| **AC / AutoControl** | publication | `liste-es` CSV F4 (lu par `listeEsLire`) ; essais-boucles listés dans le panneau |
| **AT / AutoTerrain** | lecture | arbre d'organisation et périmètres (`autopilot-organisation`, `autopilot-perimetre`) ; `autoarchi-import` listé |
| **Autres études AP de la même affaire** | lecture | déclarations d'échanges (vis-à-vis) |
| **Référentiel commun AutoPilot** | R/W | fiche `affaire.json`, registre des précisions, imports.json, vue consolidée `projet.json`, raccourcis |
| RA | — | aucun échange trouvé dans le code AP |

---

## 6. Fonctions d'administration / éditeur

| Fonction | Rôle | Verdict refonte |
|---|---|---|
| `apiReglages` / `apiTesterReglages` / `apiEnregistrerReglages` (+ écran Paramètres) | réglages des 3 dossiers, garde propriétaire, précédent, empreinte | **À conserver** (vraie fonctionnalité ; éventuellement mutualisée entre modules) |
| `DIAG_REGLAGES` | état des réglages, propriétaire | Conserver comme écran « santé » (pas en fonction éditeur) |
| `DIAG_EXPORTS` | liste des exports, marques, homonymes | Conserver en diagnostic admin (commun) |
| `DIAG_AFFAIRES` | affaires, doublons, fiches, études liées | Conserver en diagnostic admin (commun) |
| `DIAG_PUBLICATIONS` | par étude liée : dernière publication liste-équipements, attente, échec | Conserver en diagnostic admin |
| `DIAG_REPRISE_INSTALLATION` | mémoire reprise/ignorée, dernier échec bandeau | Conserver en diagnostic admin |
| `APPLIQUER_AFFAIRES` (+ `CONFIRMER_AP_AFFAIRES`) | range les doublons d'affaire créés par une course | Outil de réparation : ne pas reconduire si la refonte élimine la course (verrou/idempotence) ; sinon outil admin commun |
| `APPLIQUER_RACCOURCIS` (+ `CONFIRMER_AP_RACCOURCIS`) | pose les raccourcis manquants, retente les retraits | Rattrapage/migration : à remplacer par une réconciliation automatique |
| `verifierFichiers`, `include`, `includeFacultatif`, `COLLAGE_`, `AP_VERSIONS_ATTENDUES`, bandeau versions | contrôle du copier-coller des fichiers dans l'éditeur | **Ne pas reconduire** (artefact du déploiement par collage) |
| `doGet`, `apiSourceSynoptique` | service de la page / de l'iframe | Technique, à refaire selon l'architecture |
| `apiEcrireProjetLite` | ancien appel, refus | Ne pas reconduire |
| Migrations de lecture (V1 localStorage, `codesSens`, hypothèses dans le descriptif, rôle/rang des anciens composites, indice AF faux, ancien `ETUDE_<code>.json`, clé IndexedDB V1) | compatibilité ascendante | À traiter par un script de migration unique, pas dans le code courant |

---

## 7. Points de vigilance pour la réécriture

1. **Identités stables** : `es.id` est la clé qui relie l'étude aux points Lite et aux outils aval ; la génération depuis la fiche, la synchro (reliaisons, rattachement) et l'import doivent préserver/propager les ids (`remplacerRefsEs`). Tout changement d'id casse Lite/AutoControl.
2. **Formule de nommage = celle de Lite** (copie exacte, y compris rôles traduits des composites, rang/quantité, règles du catalogue, doublons index_signal, longueur max bloquante, caractères PAC ME en alerte). Tester par comparaison avec Lite.
3. **Composites** : le parent ne porte pas d'E/S et n'existe pas dans Lite ; les éléments héritent de l'ouvrage du parent (modif d'ouvrage interdite sur un élément) ; suppression du parent emporte les éléments.
4. **Fusion Lite** : points manuels / d'autres études jamais touchés ; TO_REMOVE au lieu de suppression en mode fusion ; ce que Lite a posé sur un point (statut, symbole) est conservé ; modèles ajoutés jamais écrasés ; ordre d'origine conservé ; garde par date du fichier à la milliseconde ; refus si règles de catalogue non lues.
5. **Seules les erreurs E/S/équipements bloquent la synchro** ; la logique jamais.
6. **Conventions métier codées en dur** : M = commande, AM = retour marche, AD = défaut (AD = 0 = défaut, contact à ouverture), CONS = consigne, ALM = alarme ; vérin M/D ; seuils NTB < NB < NH < NTH ; NE43 3,6/21 mA ; plages brutes RX3i 0-32000, S7 0-27648 ; écart discordance 5 %, tempo 10 s ; ≤ 200 instances par pose ; matrice ≤ 8 actionneurs ; synoptique ≤ 12 fonctions par figure.
7. **Règles ISA déduites des repères** (LSH/LSL → sens, LT ↔ LSH même numéro, suffixes NB/NH/LSL…) : comportements implicites à documenter et tester.
8. **Indice AF** = indice de la dernière ligne des révisions (pas la longueur), recalculé à l'ouverture.
9. **Dates** : toujours jour de Paris (jamais `toISOString().slice(0,10)`).
10. **Sécurité** : pages HTML et SVG venus d'IA jamais exécutés dans la page (iframe sandbox sans same-origin, SVG en `<img>`) ; éditeur synoptique en iframe CSP stricte, opérations en liste blanche ; aucune donnée dans les `onclick` ; aucun ID Drive dans les messages (seul le propriétaire voit les ID) ; cellules CSV neutralisées ; Docs écrits seulement s'ils portent la marque export-v1 et sont dans `Exports/<code>/`.
11. **Garde propriétaire** : adresse active (pas effective) = propriétaire ; dossier non signé ⇒ aucun geste Drive d'étude (jamais de création/recherche par nom).
12. **Empreinte des réglages** renvoyée avec chaque écriture ; contrôle sous verrou pour les écritures d'étude/annexes.
13. **Publications non bloquantes** après 💾 (liste-équipements, raccourci) : l'enregistrement réussit toujours ; délai 5 min, empreinte de contenu, re-liaison = nouvelle affaire, affaire archivée = silence.
14. **Lien étude → affaire** vérifié dans l'étude ENREGISTRÉE (un lien non sauvegardé est refusé côté serveur) ; code d'étude figé après 1er enregistrement si lié.
15. **Homonymes** : unicité (code + projet) lue dans le contenu des fichiers, pas dans le nom (un code peut contenir « _ »).
16. **Annexes par code d'affaire**, partagées entre études du même code (suppression conditionnelle).
17. **Génération depuis la fiche** : bilan des pertes hors fiche avant confirmation, champs gardés (lot, caractéristiques, libellés), rubriques masquées conservées et générées.
18. **Propositions « auto »** (fiche) : marquées, retirées si devenues sans objet seulement si non modifiées ; une ligne modifiée par l'utilisateur ne disparaît jamais.
19. **Échanges inter-automates** : forme exacte du contrat (ids `ech-`, `lig-`, repère `[A-Z][A-Z0-9_]{0,23}`, 2-32 valeurs), brouillons admis dans l'étude mais jamais publiés ; externes jamais vers Lite ni publiés.
20. **Stockage local** : copie locale scindée (IndexedDB) et refus d'enregistrer tant qu'un morceau manque ; ménage des blobs multi-onglets prudent.
21. **Taille Apps Script** : Google Doc envoyé par paquets (limite 6 min / taille d'appel) ; figures PNG ×2 ; marque export reposée au dernier paquet.
22. **Tolérance IA** : JSON entouré de texte, alias (`code` pour `repere` dans les modes), « à définir »/« ? »/« TBD » = valeur absente, renvois « §9 » réécrits pour le client.

---

### Zones d'incertitude
- Contenu exact des consignes IA (`consigneIA`, `consigneIAPreEtude`, ~250 lignes chacune) et du texte d'aide (`AIDE_DOC`) non détaillés : à reprendre comme contenu, pas comme logique.
- Détail des règles de `controlerEtude` (sections 6 à 9) et des modèles de fonctions (rôles/paramètres précis de chaque modèle) seulement survolé : à extraire tel quel pour les tests.
- `catalogue_materiel_automate.json` : jamais lu par AP, sert seulement à l'exclure (avec les catalogues) de la liste des projets Lite (`apiListerProjetsLite`).
- Aucun échange avec RA identifié.
- Bloc AFFAIRE_ (création, cache, archivage, vue consolidée) volontairement non détaillé ici.
