# Inventaire fonctionnel — AutoTerrain (préfixe AT, projet « AutoPilot Terrain »)

Référence : v19 (lot `2026-11-16-C`, AT_LOT). Sources lues : `split/terrain/M_AT.gs` (serveur, ~14 200 lignes), `src/terrain/pages-drive/AT_*.html` (pages), `inv/api-surface.json` (70 fonctions `api*`, 46 fonctions éditeur), et surtout l'aide intégrée `AT_Aide.html` (documentation utilisateur détaillée, servie par `?p=aide`), recoupée avec le code.
But : cahier de recette de la réécriture. **Aucune fonctionnalité listée ici ne doit disparaître.**

Hors périmètre (une ligne) : mécanique d'emballage méga-app (`MONDE_AT`, Proxy, `M_AT_()`, `EDITEUR_AT`, `MEGA_VERSIONS_`) ; blocs communs aux 5 modules `AFFAIRE_` (dossier d'affaire AutoPilot, ex-Affaire.gs), `COLLAGE_` (contrôle de collage/versions des fichiers), `EXPORT_` (exports Google Sheets / Docs) — décrits seulement par leur usage côté AT.

---

## 1. Rôle, utilisateurs, contraintes terrain

### 1.1 Rôle
Suite d'outils de terrain de l'automaticien industriel :
- **Suivi Chantier** : carnet d'actions (qui / quoi / quand), journal de bord, comptes rendus numérotés (CR), registre des forçages, journal de notes, rendez-vous rattachés.
- **Synthèse / Cockpit** : vue transverse de tous les projets, « à ne pas oublier », feuille de route du jour, passation, dossier de projet, vue Affaires.
- **Mise en service (MES)** : recette des E/S point par point à partir d'une liste importée (module « gelé », ancien fonctionnement).
- **Essais** : campagnes de points d'essai avec critères d'acceptation, PV / dossier PDF révisé, punch list, import des essais de boucles AutoControl, relevé de boucles manuel, campagne préparée par IA.
- **Interventions** : fiches d'intervention, rapports client, REX, temps passé, import IA, **Variables SCADA** (comparaison Citect/automate, tags inutilisés).
- **Boîte à outils** : 29 calculatrices de terrain hors ligne en 5 familles (Électricité, Codage, Régulation dont PID, Réseau, Process), tiroir projet et « pièces » envoyées vers les modules.
- **Administration** : réglages (classeur INDEX, dossier racine, dossier AutoPilot), sauvegarde de nuit, historique des versions, feuille de route PDF de 6 h, émetteur Pivot vers Jarvis pro, index IA, diagnostics/réparations depuis l'éditeur.

### 1.2 Utilisateurs
- **Automaticien / chargé d'affaires sur chantier** (utilisateur principal, tablette ou téléphone, souvent dehors, réseau intermittent).
- **Le même au bureau** (PC) : relecture, CR, impression, exports.
- **Propriétaire du projet Apps Script** (administrateur, souvent le même utilisateur) : réglages, minuteries, agenda, organisation (arbre usines), périmètres, archivage d'affaires, index IA, fonctions éditeur. Garde `gardeProprietaire_` / `gardeEditeur_` (adresse active ; repli propriété `AT_PROPRIETAIRE`).
- **Autres comptes du domaine** (collègues, prestataires) : utilisent l'app publiée « exécuter en tant que propriétaire » ; voient « Réservé au propriétaire » pour l'agenda, l'import Drive, les réglages, l'organisation, etc.
- **Destinataires des documents** : client (CR, PV d'essais avec visas, rapport d'intervention), remplaçant (passation), Jarvis pro (Pivot), IA Gemini (index IA du dossier AutoPilot).

### 1.3 Contraintes terrain (à reproduire)
- **Mobile d'abord** : tablette/téléphone/PC ; barre d'onglets compacte sur téléphone (icône + nom court), boutons ≥ 40 px, menus `⋯` pour les actions rares, viewport géré, taille d'affichage `Aa` (90/100/115/130/150 %/Auto, Auto = 100 % jusqu'à 1500 px puis croît ; masqué sur téléphone), **mode plein soleil ☀** (contraste fort, mémorisé, tous onglets, aussi sur l'aide).
- **Hors ligne** : chaque saisie écrite d'abord sur l'appareil (localStorage + IndexedDB pour photos) puis envoyée (3 s sans frappe, passage en arrière-plan, fermeture, retour réseau) ; file d'envoi des photos ; bandeau hors ligne ; la boîte à outils calcule 100 % localement. Limite : la page elle-même est servie par Apps Script (pas de rechargement hors ligne).
- **Multi-appareils / multi-onglets** : relecture automatique (retour d'onglet, retour réseau, toutes les 2 min), fusion champ par champ, journal « modifié sur deux appareils », synchronisation immédiate entre onglets (événement `storage`).
- **Photos** : prise caméra arrière, galerie, import Drive, collage Ctrl+V, glisser-déposer ; réduction 1400 px JPEG ; légende ; annotation ; visuel HTML/SVG ; envoi différé ; nom Drive = `<id> - <légende>`.
- **Stockage navigateur limité (~5 Mo)** : ménage automatique, jauge, « Libérer de la place », alerte stockage plein, écran de récupération des données illisibles.
- **Impression** : A4 avec pied « page n / N », charte d'entreprise (logos, couleurs, police) facultative via `Charte.html`, dépôt PDF automatique dans le Drive.
- **Pas de QR dans AT** : la bibliothèque QR (`QrLib.html`, écran « Étiquettes QR ») appartient à la coque commune, pas à AutoTerrain.
- Langue : français, tutoiement dans les messages ; dates jour/heure locales de l'appareil ; fuseau serveur `Europe/Paris` / fuseau du script.

---

## 2. Écrans / vues (arbre)

Pages servies par `doGet(e)` : `?p=suivi` (défaut), `?p=outils`, `?p=tout` (filet : tous les modules), `?p=aide&s=<passage>`, `?p=reglages[&premiere=<page>]`, `&plusTard=1`, `&piece=<id>` (rouvrir une pièce dans l'outil).

```
Coque (Charpente) — barre du haut : ? Aide · 🧮/📋 bascule Suivi⇄Outils · Aa · ☀ · 🗂 (panneau affaire) · sélecteur 🗂 Affaire (filtre)
│   bandeaux : non réglé / réglages changés / déploiement incomplet / charte illisible / hors ligne / envoi en échec / rappel d'export
│
├─ Page SUIVI
│   ├─ 📊 Synthèse (AT_Suivi)
│   │   ├─ vue Synthèse : tuiles (7), À ne pas oublier, Mes projets du jour, cartes projet (3 lignes), noms quasi identiques
│   │   ├─ 🧭 Cockpit (écran sombre pleine largeur) : forçages actifs, 7 chiffres, rubriques (En retard, Aujourd'hui, À débloquer,
│   │   │     Demain, Cette semaine), ⚠ À surveiller, 📝 Journal, 📅 Agenda (+ rattachement projet)
│   │   ├─ 🗂 Affaires (AT_Affaires, cadre imbriqué) : arbre usine→zones→lignes, cartes affaire, ＋ Nouveau chantier,
│   │   │     ＋ Nouvelle affaire, 🌳 Organisation, 🎯 Périmètre, 🗄 Archiver / 📤 Désarchiver, 📇 Index IA
│   │   ├─ 🖨 Ma journée (boîte : PDF du matin / imprimer version à jour / filtre @responsable)
│   │   ├─ 🤝 Passation (formulaire + rapport A4 / texte)
│   │   └─ 📁 Dossier de projet (sélection, options, aperçu, imprimer, archiver, mémoriser/reprendre)
│   ├─ 🏗 Suivi Chantier (AT_Chantier) : en-tête (projet, +, 🗑, pastille CR n°N, ↩, ☰, 📎)
│   │   ├─ Saisie (saisie rapide Action/Info)
│   │   ├─ Suivi (tableau de bord : forçages et notes du projet, 📅 Rendez-vous, compteurs, actions actives, journal de bord, ▸ Archives)
│   │   ├─ CR (Par projet / Par responsable ; Présents, Prochaine réunion, Derniers CR émis, aperçu, taille photos)
│   │   └─ ☰ : sauvegarde/restauration JSON, import JSON IA, 🕓 Historique, Gestion des projets
│   ├─ 🔧 Mise en service (AT_MES) : import, liste E/S, filtres statut/zone, progression, export résultats
│   ├─ 🧪 Essais (AT_Essais) : en-tête (↓ Importer, ↑ Exporter, 🕓, ⚡ Essais de boucles, 🤖 IA, ✍ Relevé à la main,
│   │     ⚠ Punch list, 📚 Dossier complet, 📤 Archiver, 📎 Pièces), liste campagnes → campagne (volets) → point
│   │     (1. Étude préliminaire / 2. Essais de validation / critères)
│   └─ 📋 Interventions (AT_Interventions) : liste filtrée + bandeau, fiche, ☰ exports, 📥 IA, 📊 temps passé, 📎,
│         🔍 Variables SCADA (🔍 Comparaison Citect/automate · 🧹 Tags inutilisés · Historique)
│
├─ Page OUTILS (AT_Outils + 5 familles)
│   ├─ ⌂ Accueil : ★ favoris, ⟲ récents, « Je dois… » (4 missions), Chercher, Tous les outils
│   ├─ barre : Accueil + favoris + outil ouvert ; chaque outil : titre, ☆/★, ⬆ (envoyer), ⬇ (reprendre), ?
│   ├─ ⚡ Électricité : 4-20, Câble, Bornier, Relevé, Croquis, Unités, Moteur, Armoire
│   ├─ 🔢 Codage : Bits, Temps, Variat., IO-Link, Gray, Codeur
│   ├─ 🌡 Régulation : Températ., PID (cadre imbriqué AT_Outils_Regulation#pid), Échelle
│   ├─ 🌐 Réseau : Réseau (cadre imbriqué #net), Modbus, COMMREQ, EGD
│   └─ ⚙ Process : GEMMA, Sécurité, Convoy., Dosage, Niveau, C / E, Référ.
│
├─ Page AIDE (AT_Aide) : sommaire, recherche, chapitres, lien retour, bouton « Vérifier le déploiement »
└─ Page RÉGLAGES (AT_Reglages) : état des 3 réglages, Tester / Enregistrer / Reprendre le réglage précédent (propriétaire),
      mode « première connexion » ; section `bandeau` injectée dans les autres pages
```

Écrans transverses (socle Charpente) : écran de récupération « données illisibles », boîte 🕓 Historique (+ jauge stockage, sauvegarde de nuit), boîte « ⚠ Conflit de sauvegarde », boîte « Projet introuvable », voile « Chargement / Serveur injoignable », fenêtre « Modifications non enregistrées » (Enregistrer / Abandonner / Rester), visionneuse photo + éditeur d'annotation, fenêtre ☁ Import Drive (4 onglets), fenêtre 🧩 visuel HTML/SVG, fenêtre 📤 Archiver un CR, fenêtre 📎 Pièces, fenêtre ⬆ Envoyer vers un projet / ⬇ Reprendre (tiroir), panneau 🗂 dossier d'affaire.

---

## 3. Fonctionnalités

Convention : **Action → Résultat · Règle(s) · Fonctions porteuses** (serveur `M_AT.gs` ; client : fichier/section).

### 3.A Socle commun (coque, synchronisation, projets)

**AT-F01 — Deux pages, bascule.** Bouton 🧮/📋 → recharge l'autre page (Suivi ⇄ Outils). Tous les onglets d'une page sont chargés simultanément (iframes `srcdoc`) : changement d'onglet instantané. Un seul déploiement pour partager l'origine (localStorage commun). · `doGet`, `assemblerPage_`, `bascule_`, `PAGES`, `MODULES`, `lireModule_`, `section_`.

**AT-F02 — Aide contextuelle.** `?` de la barre → aide au chapitre de l'onglet ouvert, nouvel onglet ; petits `?` ronds dans les écrans → passage exact ; chaque outil a une aide courte en place. Recherche plein texte des chapitres. · `pageAide_`, `coqueAvecAide_`, AT_Aide, Charpente `aide`.

**AT-F03 — Taille d'affichage et plein soleil.** `Aa` (cycle 90→150 %→Auto) et ☀ mémorisés par appareil (`ap_taille`, `ap_soleil`). · Charpente `coque`/`soleil`.

**AT-F04 — Sauvegarde automatique.** Pas de bouton Enregistrer : écriture locale immédiate, envoi après 3 s sans frappe, en arrière-plan, à la fermeture, au retour réseau. Révision par document : le serveur refuse une révision périmée (`conflit`). Verrou script 20 s (« serveur occupé, réessayer »). Payload objet obligatoire. · `apiLoad`, `apiSave` (double signature), `load_`, `save_`, `ecrireDocument_`, `verrouScript_` ; Charpente `sync`, `rpc`.

**AT-F05 — Badge d'état et ↻.** Badge bas-droite : `● à envoyer`, `○ local`, `○ hors ligne`, `↻ envoi`, `✓ sauvé HH:MM`, `⚠ conflit — toucher`, `⚠ projet introuvable`, `⚠ nom refusé`, `⚠ projet archivé`, `• N photo(s)`, `⚠ envoi en échec` (3 échecs en ligne + bandeau rouge), `⚠ stockage plein`. ↻ envoie tout de suite (photos comprises) ou relit ; réponses « ✓ envoyé / ✓ à jour / ✓ à jour — projet encore vide / hors ligne — en attente / échec : … ». Envoi sans réponse > 25 s : relecture avant renvoi (pas de faux conflit). MES : libellés « ● local / ✓ sauvé ». · Charpente `badge`, `sync`.

**AT-F06 — Relecture et fusion multi-appareils.** Chantier/Essais/Interventions relisent le serveur au retour d'onglet, au retour réseau, toutes les 2 min ; onglets du même appareil synchronisés immédiatement. Fusion à trois voies élément par élément et champ par champ : ajouts des deux côtés gardés ; champs différents gardés ; même champ → plus récent gagne (dernière modif de l'élément), l'autre noté ; suppression ne revient pas sauf modification postérieure ; projet/point affiché propre à chaque appareil ; repeinture différée pendant une saisie ; une écriture sur version non à jour est fusionnée. Compteurs (CR, n° d'intervention) : le plus grand gagne. Gardes serveur pour pages anciennes : forçages/journal (`forcagesGarder_`), traces d'échéance (`echeancesGarder_`), rendez-vous (`rdvGarder_`) relus si la page ne les connaît pas (marqueurs d'envoi `tracesEcheance`, `rendezVous` retirés avant écriture). · Charpente `sync` ; `forcagesARelire_`, `echeancesARelire_`, `rdvGarder_`.

**AT-F07 — « Modifié sur deux appareils ».** Valeur écartée par la fusion conservée (40 dernières, 60 jours, 600 caractères) et affichée en tête de 🕓 (date, élément, champ, valeur gardée/écartée, sélectionnable) ; voyage avec le projet ; alerte complète si stockage plein ; champs projet (Présents, Prochaine réunion, libellé CR) aussi. · Charpente `sync`/`historique`.

**AT-F08 — Boîte de conflit.** Si la fusion échoue (ou MES) : détail des deux versions ; `⬆ Envoyer — garder CET appareil`, `⬇ Récupérer — garder le SERVEUR`, `Plus tard`. Cas « serveur plus ancien » (projet recréé/restauré) signalé. · Charpente `sync`.

**AT-F09 — Projet introuvable.** Projet archivé/supprimé ailleurs : rien envoyé ; `Plus tard`, `⬆ Recréer « nom » avec la copie de cet appareil`, `✕ Retirer la copie de cet appareil`. · Charpente `projets`/`sync`.

**AT-F10 — Choisir / créer un projet.** Sélecteur trié, dernier projet mémorisé. Création depuis n'importe quel module (+) → projet créé d'un seul coup dans le Drive (arborescence complète des 3 modules) et inscrit dans les 3 listes ; visible des autres onglets sans recharger. Nom en MAJUSCULES, espaces normalisés. Refus : `/ \ : * ? " < > |`, > 80 caractères, préfixe `zz-` ou `_`, `DEFAUT` ; doublon casse/accents/espaces refusé (nomme l'existant) ; différence de ponctuation acceptée avec bandeau d'avertissement ; restes dans `Projets/<nom>` signalés (`apiProjetVerifier`) ; réseau obligatoire, idempotent. Avec une affaire choisie : lien automatique (message « créé, mais non lié » si échec). · `apiProjetCreer`, `apiProjetsConnus`, `apiProjetEtat`, `apiProjetVerifier`, `regleNomProjet_`, `refusNomProjet_`, `creerArborescence_`, `projetConnu_`, `statutProjet_` ; Charpente `projets`.

**AT-F11 — Nom refusé (héritage).** Projet au nom invalide arrivé par une page ancienne/sauvegarde : badge `⚠ nom refusé`, bandeau, aucune écriture serveur ; 🗑 propose de télécharger ses saisies puis le retire de la liste (file photos vidée). · `refusNomProjet_` ; Charpente `projets`.

**AT-F12 — Archiver un projet.** 🗑 + confirmation : envoi préalable des saisies et photos en attente (sinon refus « Archivage annulé ») ; liste _META à jour exigée ; document renommé `zz-<nom>` (INDEX + Drive) outil par outil puis retrait des listes ; dossier Drive entier déplacé sous `Projets/zz-<nom>` et `Historique/zz-<nom>` (déplacer, jamais copier ; conflit de nom → « (2) » ; dossiers vidés à la corbeille ; budget temps) ; message de fin vert/rouge détaillé ; copie locale effacée. Refus : dernier projet du module, archive homonyme déjà dans l'INDEX (geste de correction indiqué). Pas de restauration dans l'app (lecture via Dossier de projet). DEFAUT/_NON-CLASSE exclus partout sauf Synthèse. · `apiArchiver`, `apiDeplacer`, `apiArchiverDossier`, `rangerArchive_`, `rangerDossier_`, `deplacerHistorique_`, `refusArchive_`, `listeSansArchives_`, `defaireDeplacement_`.

**AT-F13 — Voile de démarrage / installation à terminer.** Appareil neuf : voile « Chargement de la liste des projets… » puis « ⚠ Serveur injoignable » (réessai auto 30 s + au retour réseau, bouton). Bandeau « Installation à terminer » si un module n'est pas rangé par projet. · Charpente `projets` ; `amorcerModeParProjet`.

**AT-F14 — Ménage du stockage local.** Au démarrage (> 50 % : projets non ouverts depuis 30 j), sur saturation (non ouverts depuis 1 h puis réessai), à la main (🕓 → jauge → Libérer de la place, 24 h). Jamais : projet ouvert, envois en attente, listes, MES, photos. · Charpente `sync`/`historique`.

**AT-F15 — Écran de récupération (données locales illisibles).** Module couvert ; 3 choix : télécharger la donnée brute, restaurer une sauvegarde .json du même module, repartir à vide ; copie de sûreté `<clé>__illisible-<jour>-<heure>` ; jamais envoyé au serveur. Outils : message en tête (`atbx-reprise`, `atbx-illisible`). · Charpente `recuperation` (`apRecup_`).

**AT-F16 — Marque des sauvegardes.** Toute sauvegarde JSON porte la marque de son module (`_export`) ; autre module / version plus récente refusée ; ancienne sans marque acceptée. · Charpente `recuperation`.

**AT-F17 — Rappel d'export.** « ⚠ Dernière sauvegarde exportée il y a N jours » après 7 jours de modifications sans export ; ✕ masque 24 h. · modules (Chantier/Essais/Interventions/MES).

**AT-F18 — Annulation ↩.** Suivi Chantier : 30 dernières modifications de la session (Ctrl+Z hors champ), remise à zéro au changement de projet ; ne fait jamais redescendre un n° de CR. Interventions : ↶ Annuler après import IA. Essais : « Annuler » sur ajout d'essai rapide. · AT_Chantier, AT_Interventions, AT_Essais.

**AT-F19 — Fenêtre « modifications non enregistrées ».** Avant changement de projet/ouverture depuis Cockpit/tuile/Nouveau projet/import, si un ✏ Modifier (Chantier) ou un tri Variables SCADA (Interventions) n'est pas enregistré : Enregistrer / Abandonner / Rester. · AT_Chantier, AT_Interventions, AT_Suivi.

**AT-F20 — Filtre « 🗂 Affaire » global.** Sélecteur sous la barre : « Toutes les affaires » ou une affaire en cours ; filtre l'affichage des sélecteurs de projet des 3 modules et de toute la Synthèse/Cockpit/Ma journée ; projet ouvert hors affaire gardé (« hors affaire ») ; bandeau « ouvrir le seul projet de l'affaire ». Mémorisé (`ap_affaire_choisie`, noms `ap_affaire_noms_at74`). · Charpente `affaire` ; `apiAffaires`, `apiAffaireProjets`.

**AT-F21 — Contrôle de déploiement.** Chaque fichier porte un tampon de lot ; bandeau rouge « Déploiement incomplet » nommant les fichiers non recopiés (mémoire 6 h `ap_depl`, purgée au changement de lot) ; bandeau ambre si contrôle impossible ; « Charte illisible ». · `apiDeploiement`, `etatDeploiement_`, `verifierDeploiement`, `AT_FICHIERS`, `AT_LOT`, `ordreCollage_`.

**AT-F22 — Réglages non faits / changés.** Bandeau « AutoTerrain n'est pas réglé » (rien lu/écrit), « les réglages ont changé : recharge la page » ; première connexion du propriétaire → écran Réglages. · `bandeauReglages_`, `premiereConnexion_`, `nonRegle_`, `exigerReglage_`, AT_Reglages `bandeau`.

### 3.B Photos, visuels, import Drive, pièces

**AT-F23 — Ajouter une photo.** 📷 caméra arrière (PC : sélecteur), 🖼️ galerie, ☁ Drive, Ctrl+V, glisser-déposer. Réduction 1400 px JPEG ; stockage IndexedDB par module (`chantier_facile_images`, `essais_facile_images`, `autopilot_interventions_images`) ; état JSON = `{id, caption}` ; file d'envoi `autopilot-img-file::<outil>` ; vignette ⏳ si non chargée ; Chantier : photos multiples envoyées une fois toutes ajoutées, annulées si changement de projet ; messages « Photo non enregistrée », « Photo non rattachée », « Anciennes photos non rangées » (migration d'ancien format inline). Rangement Drive : `Projets/<projet>/<module>/Photos/` (projet de l'élément, pas forcément l'ouvert) ; refus si module/projet inconnu ou archivé. · `apiImagePut`, `apiImageGet`, `apiImageDel`, `apiImageUrl`, `imagesFolder_`, `modulePhoto_`, `refusPhotoSansModule_`, `imageArchivee_` ; Charpente `images` (`creerImageStore_`, AutopilotImages).

**AT-F24 — Légende et nom de fichier.** Légende sous chaque photo (enregistrée en quittant le champ), reprise dans CR/rapports ; nom Drive `<id> - <légende>` (80 car., caractères interdits nettoyés, extension selon MIME) suivi à chaque enregistrement (20 renommages max par sauvegarde) ; légende en attente si photo pas encore montée (propriété `photo:legende:<id>`, 300 max). · `nomPhoto_`, `renommerPhotos_`, `noterLegende_`, `legendeEnAttente_`, `PHOTO_NOMS`.

**AT-F25 — Visionneuse et annotation.** Toucher → agrandir ; ✎ Annoter : trait libre, flèche, cercle, texte, repère numéroté (légende reprise dans le CR), 5 couleurs, épaisseur, ↩, Tout effacer ; enregistrer remplace l'original (nouvel id, original conservé) ou ajoute une copie « (annotée) » (case « Garder aussi l'original »). · Charpente `annoter`.

**AT-F26 — Visuel HTML/SVG 🧩.** Coller un schéma HTML/SVG (généré par IA), régler largeur/hauteur, aperçu exact, insérer comme image ; contenu statique uniquement. · Charpente `images`/`annoter`.

**AT-F27 — Import depuis Google Drive ☁.** Onglets Récentes / Rechercher / Parcourir / Coller un lien ; multi-sélection ; images seulement, copiées ; limité au dossier AutoTerrain et sous-dossiers (« hors du dossier AutoTerrain ») ; réservé au compte propriétaire (« indisponible pour ce compte ») ; vignettes par lots ; cache 120 s. Disponible dans Chantier, Essais, Interventions, Relevé, Croquis. · `apiDriveLister`, `apiDriveVignettes`, `apiDriveLire`, `contexteDrive_`, `dansRacineDrive_`, `refusDrive_`, `memoDrive*`, `DEPOT` ; Charpente `drive`.

**AT-F28 — Suppression de photo.** Fichier Drive à la corbeille (30 j). · `apiImageDel`.

**AT-F29 — Pièces des outils 📎 (consultation côté modules).** Liste des pièces envoyées par la boîte à outils pour le projet ouvert : 👁 voir/imprimer, PDF, 🧮 Rouvrir dans l'outil (`?piece=<id>` → `window.AP_PIECE`), rattacher à une action / un point d'essai / une intervention (« 📎 1 » sur la ligne), 🗑 retirer (corbeille). Aucune écriture dans les documents suivis. · `apiPiecesLister`, `apiPieceLire`, `apiPieceRattacher`, `apiPieceSupprimer`, `PIECES` ; Charpente `pieces`.

### 3.C Historique des versions et sauvegarde serveur

**AT-F30 — Versions automatiques.** Avant chaque écriture : copie de l'état précédent (au plus 1 par 15 min, 20 gardées), dans `Historique/<projet>/<outil>/<date>__r<rev>__v.json`. · `versionnerAvantEcriture_`, `HIST`, `nomVersion_`, `elaguerHistorique_`.

**AT-F31 — Sauvegarde de nuit.** Minuterie 2 h–3 h : copie des documents modifiés dans la journée (`j`, 30 j), mensuelle (`m`, première de nuit du mois, 12 mois) ; reprise des échecs ; finit les archivages en attente ; recalcule l'index IA ensuite ; dernier passage affiché dans 🕓. · `sauvegardeNocturne`, `finirArchivesNuit_`, `installerSauvegardes`, `etatSauvegardes`, `desinstallerSauvegardes`.

**AT-F32 — 🕓 Historique (restauration).** Chantier (☰), Essais (en-tête), Interventions (☰) : versions par jour ; diff nommé (supprimés qui reviendraient, créés qui disparaîtraient, modifiés) ; `↩ Récupérer seulement les supprimés` ou `Remplacer par cette version…` ; copie « avant restauration » (`r`) ; passe par la sauvegarde normale (fusion, détection d'écriture concurrente) ; compteurs CR ne reculent jamais ; réseau requis. · `apiHistorique`, `apiHistoriqueLire`, `apiHistoriqueMarquer` ; Charpente `historique`.

### 3.D Synthèse (onglet 📊)

**AT-F33 — Synthèse : affichage immédiat + relecture.** Montre la dernière Synthèse lue (`at_synthese_copie`, « Lu à HH:MM · mise à jour… ») puis relit Chantier/Essais/Interventions de tous les projets (hors zz-) ; « ⚠ Non à jour » si échec ; relecture auto après une saisie locale ; 🔄 Actualiser ; installation neuve expliquée. Module « illisible » ≠ « vide ». · AT_Suivi ; `apiProjetEtat`, `apiLoad` via relais ; règles Charpente `regles` (`synMesurer*`).

**AT-F34 — Sept tuiles.** Projets (dont N en retard), En retard, Sous 3 j, À valider, En cours, À traiter, Terminées. · Charpente `regles`.

**AT-F35 — À ne pas oublier.** Sections : 🔴 En retard (À faire/Planifié échéance dépassée, jours de retard), 🟣 À valider, ⏰ Sous 3 jours, 📅 Cette semaine / Semaine prochaine, 🧪 Points d'essai à reprendre (rejetés + sous réserve), 📋 Interventions à suivre, 💤 Projets qui dorment (travail ouvert, rien depuis 30 j) ; 8 lignes + « + N autres » ; toucher → module au projet ; jamais filtré par « Mes projets du jour ». · Charpente `regles`, AT_Suivi.

**AT-F36 — Mes projets du jour.** Pastilles par projet (« N⚠ »), sélection masque les autres cartes, « Prendre les N projets en retard », « Tout afficher », expire à minuit, « Reprendre (N) » le lendemain (`ap_jour`). · AT_Suivi.

**AT-F37 — Cartes projet.** Tri par activité la plus ancienne ; 3 lignes (Chantier : barre rouge/ambre/violet/gris + % fait ; Essais : campagnes/points/répartition ; Interventions : fiches/à suivre/en cours) ; pastille de dernière activité (< 7 j / 8–30 / 31–90 / > 90 / jamais) ; ligne → ouvre le module ; `+ Ajouter` complète un module manquant ; `≈ ouvrir « X »` pour orthographe voisine ; noms quasi identiques ⚠ listés ; projets archivés encore en liste comptés ; « lecture impossible ⚠ ». · AT_Suivi ; `apiProjetCreer`.

**AT-F38 — 🧭 Cockpit.** Écran du matin (choix mémorisé `at_vue_synthese`) : rubriques En retard / Aujourd'hui / À débloquer (à valider, essai sous réserve, intervention à suivre) / Demain / Cette semaine, par projet avec responsable, compte dans le titre ; ligne des 7 chiffres (navigation vers rubrique ; chiffres filtrés « @… ») ; filtre « @responsable et sans responsable » ; gestes ✓ Fait, ⏭ Reporter (demain / 1 semaine / date), ↗ Ouvrir, exécutés par le Suivi Chantier sur le projet visé sans changer le projet affiché (refus si ✏ Modifier ouvert non enregistré ou conflit à trancher ; rien sur la copie locale) ; ⚠ À surveiller (projets qui dorment, semaine prochaine, « + N autres ») ; deux colonnes > 1200 px. · AT_Suivi (`cockpitAgir`), AT_Chantier.

**AT-F39 — Registre des forçages (shunts).** ＋ Poser un shunt (projet, zone/équipement, automate/CPU, adresse obligatoire, type, valeur forcée, motif/risque, posé par) ; liste « ⚠ Forçages actifs » en tête du Cockpit (cadre rouge) et du tableau de bord projet ; Lever (statut `leve`, gardé au registre, jamais effacé). Stocké dans le document chantier (`shunts`). Pas encore dans CR / PDF 6 h / sauvegarde ☰ (à décider). · AT_Chantier (`poserShunt`), `forcagesGarder_`.

**AT-F40 — 📝 Journal de notes.** Choix projet, note courte + détails, ✎ Noter / Entrée ; → Action transforme la note en action « À faire » (détails = 1ʳᵉ note), note marquée `promu`. Stocké `journal` du document chantier. · AT_Chantier/AT_Suivi.

**AT-F41 — 📅 Agenda (propriétaire).** Agenda Google principal, aujourd'hui + 7 jours, lecture seule, jamais stocké ; autres comptes « Réservé au propriétaire » ; signale rendez-vous un jour d'actions dues. · `apiAgenda`, `agendaEvenement_`, `DIAG_AGENDA`.

**AT-F42 — Rendez-vous rattachés.** ＋ Projet sur un rendez-vous → copie (titre, début, fin, journée, lieu, id évènement) en item `rdv` du projet ; suggestion « ＋ <projet> ? » si le titre cite un projet ; « 📌 Déjà rattaché » ; « ⚠ Déplacé dans l'agenda » + ↻ Mettre à jour la copie ; « Rattachés, introuvables » ; ✕ détacher (↩) ; ✎ Noter depuis un rdv → note liée (`origine.rdv`), promouvable ; occurrences de réunion récurrente rattachées une à une ; un rdv n'est pas une action (ni retard, ni feuille de route). · AT_Chantier (rdv), AT_Suivi, `rdvGarder_`.

**AT-F43 — 🖨 Ma journée (feuille de route).** Boîte : `📄 Ouvrir le PDF de ce matin` (si existe), `🖨 Imprimer la version à jour` (attend l'envoi des saisies puis relit ; « Imprimée le … — données lues à … »), filtre « Toutes les lignes » / « Seulement @X et sans responsable » (`ap_journee_qui`). Contenu A4 : 7 compteurs (retard, aujourd'hui, demain, après-demain, à valider, essais sous réserve, interventions à suivre), bloc par projet avec cases à cocher, aperçu fin de semaine prochaine (30 lignes), projets qui dorment, lignes de notes ; projets illisibles listés ; « INCOMPLET » ; état de l'automatisation affiché. · AT_Suivi, Charpente `regles` (`apJourneeModele`, `apJourneeHtml`) ; `apiJournee`.

**AT-F44 — Feuille de route PDF automatique.** Lundi–vendredi 6 h–7 h (fuseau du script) : même règles exécutées côté serveur (`new Function` sur la section `regles`), PDF `Feuille de route AAAA-MM-JJ.pdf` dans `AutoTerrain/Feuilles de route/`, conservé 30 j (au-delà corbeille), charte appliquée, lectures en échec signalées. · `journeeDuMatin`, `preparerJournee`, `donneesJournee_`, `reglesJournee_`, `installerJournee`, `etatJournee`, `desinstallerJournee`, `JOURNEE`.

**AT-F45 — 🤝 Passation.** Dates d'absence, durée récap (7/14/30/60 j), remplaçant, filtre @responsable, cases projets, consigne par projet ; rapport par projet : consigne, actions classées (En retard, À faire avant départ, Échéance pendant l'absence, À valider, Après retour, Sans échéance), forçages actifs, essais sous réserve, interventions à suivre/en cours, rdv pendant l'absence, activité récente (terminées, interventions, notes, essais datés) ; projets sans sujet nommés ; modules illisibles en rouge ; 🖨 Imprimer/PDF, 📋 Copier le texte ; mémorisé localement (`ap_passation_v1`), rien envoyé. · AT_Suivi.

**AT-F46 — 📁 Dossier de projet.** Choix projet (case « Inclure le projet archivé zz- »), Charger ; sélection des éléments des 3 modules (Tout cocher, Hors archives, `↳ lier` comme suite d'une autre ligne) ; options photos, chronologie croisée (règles de datation : date d'essai / clôture / création / échéance avec mention), titre ; photos manquantes signalées + confirmation ; 👁 Aperçu, 🖨 Imprimer (pied « Dossier de projet — projet · édité le · page x/y »), 📤 Archiver dans le projet, 💾 Mémoriser / ↺ Reprendre la sélection (sous `outils/` du projet ou de zz-). · `apiDossierSources`, `apiDossierCharger`, `apiDossierImages`, `apiOutilsEnregistrer/Charger`, `apiCrArchiver` ; AT_Suivi.

**AT-F47 — Vue 🗂 Affaires (consultation).** Liste des affaires en cours du dossier AutoPilot : code, nom, client, site, pastille par application ayant publié (date, nombre), projets AT liés, actions en retard ; rangée par arbre d'organisation (usine → zones → lignes, repliable, « Toute l'usine », hors arbre, périmètre illisible, sans périmètre, nœuds retirés) ; archivées comptées ; copie locale immédiate (`at_affaires_copie`) puis relecture par lots de 5 (« ⚠ non à jour » par lot) ; 📂 Ouvrir dans Drive (propriétaire). · AT_Affaires ; `apiAffairesTableau`, `apiAffairesCodes`, `apiOrganisation`.

**AT-F48 — ＋ Nouveau chantier.** Formulaire unique : crée/reprend l'affaire, crée le projet AT (3 modules, nom proposé), pose le périmètre (propriétaire, si arbre), lie (raccourci) ; rapport étape par étape, idempotent, « Pour finir ». · AT_Affaires ; `apiAffaireCreer`, `apiProjetCreer`, `apiAffaireLier`, `apiAffairePerimetre`.

**AT-F49 — Gestes sur affaire (vue Affaires).** ＋ Nouvelle affaire (code, nom, client, site ; existante rendue telle quelle) ; ✎ Corriger nom/client/site (correction publiée par AT, fiche d'origine jamais réécrite, code immuable) ; 🔗 Lier un projet ; ✕ délier (propriétaire). Seulement sur ligne relue. · `apiAffaireCreer`, `apiAffaireCorriger`, `apiAffaireLier`, `apiAffaireDelier`.

**AT-F50 — 🌳 Organisation (propriétaire).** Arbre usines/zones/lignes partagé par les 5 apps : ＋ Usine/Zone/Ligne, ✎ renommer, ↔ déplacer une ligne (même usine, affaires impactées listées), 🗑 retirer (nœud « (retiré) » ; refus si cité par une affaire en cours ou la référence AutoArchi ; ligne avec existant PLC IO Lite → confirmation « Retirer quand même ») ; versionné, contrôle de concurrence (« l'arbre a changé : relire », saisie gardée) ; recalcul de la vue consolidée `Bibliotheques/site-<usi-id>.json`. · `apiOrganisation`, `apiOrganisationGeste`, `citationsNoeuds_`, `orgIndex_`, `vueSiteApres_`, `DIAG_ORGANISATION`.

**AT-F51 — 🎯 Périmètre d'affaire (propriétaire).** Usine puis zones et/ou lignes (rien = toute l'usine ; ligne d'une zone cochée retirée) ; proposé après Nouvelle affaire ; concurrence signalée ; recalcule la vue consolidée de l'affaire (`projet.json`) ; indice `AUTOPILOT_PERIMETRES`. · `apiAffairePerimetre`, `perimetreCourant_`, `indicePerimetresPoser_`, `vueAffaireApres_`.

**AT-F52 — 🗄 Archiver / 📤 Désarchiver une affaire (propriétaire).** Rapport d'abord (publications par app et date, projets AT liés en cours et actions ouvertes, retours AutoProcess/PLC IO Lite non repris par AutoArchi — « non vérifiable » si sources absentes) puis Confirmer (< 30 min) : dossier déplacé Affaires ⇄ Archives (même id) ; refus si doublon, déjà archivée, code en cours. · `apiAffaireArchivageRapport`, `apiAffaireArchivageConfirmer`, `archivagesPoser_`, `DIAG_ARCHIVAGE`.

**AT-F53 — 📇 Index IA (propriétaire).** Recalcule le Google Doc « 00 — Index AutoPilot (pour IA) » à la racine AutoPilot (chaque fichier : chemin, affaire, projet, app, type, date) ; aussi chaque nuit. · `apiIndexIA`, `indexIA_`, `indexIAMettreAJour_`, `indexIANuit_`, `ecrireIndexIA_`, `DIAG_INDEX_IA`.

### 3.E Panneau 🗂 dossier d'affaire (barre du haut)

**AT-F54 — Lier un projet à une affaire.** Choix projet (projets en cours des 3 modules, un seul lien par nom) ; 📋 Choisir l'affaire dans la liste (lue au clic, archivées exclues et comptées) → 🔗 Lier ; ou ➕ Créer une nouvelle affaire (code proposé = projet, « Code retenu » normalisé en direct : majuscules sans accent ni espace ; existant en cours → lier ; archivé → rien ; nouveau → désignation, client, site) ; lien gardé serveur (`_autopilot/liens.json`), raccourci du projet posé dans `Affaires/<code>/AutoTerrain/` (« précision — projet »), retiré au délier ; relier interdit sauf affaire introuvable ; création concurrente : la plus ancienne reste ; affichage rapide puis mise à jour (pastille « mis à jour » sans interrompre la frappe), 🔄 Actualiser. · `apiAffaireOuvrir`, `apiAffaireDetail`, `apiAffaireLier`, `apiAffaireCreer`, `liensLire_`, `liensEcrire_`, `raccourciApresLien_`, `raccourciApresDelier_`, `retraitMemoriser_` (retraits différés `AUTOPILOT_RACCOURCIS_A_RETIRER`).

**AT-F55 — ✎ Corriger la fiche d'affaire** (désignation, client, site ; « corrigée par AutoTerrain le … »). · `apiAffaireCorriger`.

**AT-F56 — Fichiers publiés pour l'affaire.** Liste ce que les autres apps publient pour AT : `plc-materiel` (PLC IO Lite → MES), `essais-boucles` (AutoControl → Essais) ; 📂 Ouvrir / ⬇ Télécharger ; « Ignorer pour ce projet » (mémoire `imports.json` par projet), « Afficher aussi les fichiers déjà ignorés » ; alerte « ce fichier se dit de l'affaire … ». AT n'importe rien tout seul. · `apiAffaireFichiers`, `apiAffaireLire`, `apiAffaireNoter`, `AFFAIRE_LIT`.

**AT-F57 — Affaire archivée** : lisible, non corrigeable, pas de nouveau lien. « Dossier AutoPilot non réglé » : panneau seul inopérant. · bloc `AFFAIRE_`.

### 3.F Suivi Chantier (onglet 🏗)

**AT-F58 — Saisie rapide.** Choix Action/Info ; texte avec raccourcis `@Nom` (responsable, un mot), `#JJ/MM[/AAAA]` (échéance, année courante par défaut, 1er `#` seulement), `/a` `/i` en tête ; Entrée = ajouter (Maj+Entrée = retour ligne) ; statut « À faire », marqué nouveau ; saisie bloquée tant que la liste des projets n'est pas connue. Pièges documentés (e-mail → responsable, date non validée). · AT_Chantier `parseAndAdd`.

**AT-F59 — Tableau de bord Suivi.** Compteurs Ouvertes / En retard / Terminé ; badge rouge de l'onglet = urgences ; « Actions actives » puis « Journal de bord » (infos, récentes d'abord). · AT_Chantier.

**AT-F60 — Statuts et cycle.** À faire → Planifié → En cours → À valider → À faire (pastille) ; Terminé uniquement par la case (« Terminée ✓ — ↩ ») ; « ⚠ En retard » calculé (À faire/Planifié échéance dépassée ; « En retard · planifié ») ; En cours et À valider jamais en retard ; rouvrir = À faire ; ordre : retard, en cours, à valider, à faire, planifié puis échéance ; liste figée 4 s après un appui (2ᵉ appui sur la même carte). · AT_Chantier, Charpente `regles`.

**AT-F61 — Carte d'action.** 📷 🖼️ ☁ 🧩 photos, ✏ modifier (responsable, échéance, texte…), 🗑 supprimer (sans confirmation, ↩), 💬 notes datées + « ↳ répondre » (fil), 📎 pièces rattachées ; rouge foncé = nouveau depuis le dernier CR. · AT_Chantier.

**AT-F62 — Archiver terminés.** Range toutes les actions terminées (sorties des compteurs et CR), « ▸ Archives (N) » en lecture seule ; pas de désarchivage. · AT_Chantier.

**AT-F63 — Échéance et reports tracés.** Changement d'une échéance posée (✏ ou ⏭ Cockpit) → trace (ancienne, nouvelle, quand) dans l'action (`reports`, `echeanceInitiale`) ; seuls les reports vers plus tard comptés (« reportée n× ») ; affichage « 12/11 (prévue le 28/10, reportée 2×) » ; CR « reportée 2× depuis le … » ; ↩ annule date + trace ; reports concurrents des deux appareils gardés ; serveur protège contre page ancienne. · AT_Chantier, `echeancesGarder_`.

**AT-F64 — 📋 Faire en intervention.** Sur une action ouverte → Interventions ouvert sur le projet avec bandeau « Demande du Suivi Chantier » : Créer la fiche / Lier une fiche existante (1 fiche ↔ 1 action, action ↔ N fiches) / Ignorer ; ✂ Délier ; toutes fiches liées « Terminée » → action passe « À valider » (pas reforcée si remise à faire avec les mêmes fiches). · AT_Chantier, AT_Interventions.

**AT-F65 — CR par projet (aperçu).** Présents (conservés), Prochaine réunion (vidée à chaque CR ; proposée par le prochain rdv rattaché), libellé du CR (☰ Gestion des projets) ; en-tête projet/date/libellé/« CR n°N »/« Édité le … — état du projet à cette heure »/CR précédent ; marquages « ● » nouveau (rouge foncé), « ● clôturée depuis le CR n°X », « ● était le jj/mm » (rien au CR n°1) ; Actions requises (Qui/Quoi/Quand/Statut, EN RETARD rouge, EN COURS ambre), Actions terminées (Terminée le / « éch. » gris), Journal de bord (notes + photos), rubrique « 📅 Réunions et rendez-vous » (rdv depuis CR précédent + à venir), notes/réponses/photos par élément, pied « CR n°N — projet — date · page n / N », en-tête de tableau répété, charte ; taille photos Compact/Normal/Grand (`chantier-cr-taille-img`) ; avertissement « N photo(s) pas encore chargée(s) » + Recharger les photos. · AT_Chantier, Charpente `habillage`.

**AT-F66 — 🖨 Contrôle / Générer CR n°N / 📤 Archiver.** Contrôle : impression « DOCUMENT DE CONTRÔLE — NON ÉMIS » (n° et rouge inchangés). Générer : n° consommé dès l'ouverture, rouge effacé, listé dans « Derniers CR émis » (n°, date, heure, comptes requises/terminées/notes/clôtures/reports, 📄 Réimprimer) et déposé automatiquement en PDF `chantier-CR<n>-<projet>-<date>-<heure>` dans `Suivi chantier/CR/` (case cochée d'office ; états « dépôt en cours… », « ✓ PDF déposé », « ⚠ déposé en HTML », « ⚠ dépôt interrompu », « fonction serveur absente » ; hors ligne : file `autoterrain-impressions-file`, repart après rechargement ; rien pour DEFAUT/vue tous/archivé). Archiver : copie de l'aperçu non émis (n° inchangé). · AT_Chantier, Charpente `archivecr` ; `apiCrArchiver`, `apiCrLister`, `convertirCr_`, `crViaGoogleDoc_`, `blobDataUrl_`.

**AT-F67 — Numérotation des CR.** `✎ n°` fixe le prochain numéro (n° déjà émis demandé deux fois, marque « n° repris volontairement » locale `chantier-cr-repris`) ; doublons de n° détectés et signalés une fois par appareil (`chantier-cr-doublons-annonces`), jamais renumérotés. · AT_Chantier ; `DIAG_NUMEROS`.

**AT-F68 — CR par responsable.** Liste des responsables de tous les projets (non archivés, nom normalisé casse/espaces, écriture la plus fréquente) ; aperçu « Tous projets confondus — N projets » ; bloc par projet (dernier CR du projet, à faire, terminées, journal 30 j concernant la personne ou personne), photos ; Générer imprime et efface le rouge de cette personne (indépendant du CR projet) ; non numéroté ; réseau requis ; projet non lu signalé + Réessayer + confirmation ; ↗ Google Docs dans `Responsables › Exports › Responsables › Responsables__AutoTerrain__cr-resp-<resp>`. · AT_Chantier ; `exporterDocResponsables_`.

**AT-F69 — Sauvegarde / restauration JSON (☰).** ⬇ Télécharger (tous projets + photos locales ; « INCOMPLET » listant ce qui manque, ne compte pas comme sauvegarde) ; ⬆ Importer (fusion sans écraser, actions et photos vers leur projet, nom refusé → nom permis demandé, marque de module contrôlée, « Import INCOMPLET » / « pas encore envoyé »). · AT_Chantier, Charpente `recuperation`.

**AT-F70 — Import JSON IA (Gemini).** 📋 Copier le format pour l'IA ; 📥 Importer JSON IA : validation complète avant création ; projet retrouvé exact puis approché (question si ambigu, création confirmée si inconnu) ; échéances JJ/MM/AAAA ou AAAA-MM-JJ (illisible ignorée et dite) ; notes + réponses importées ; fiche d'intervention rapide → info (+ action « [Suivi] » si alerte). · AT_Chantier.

**AT-F71 — Gestion des projets (☰).** Compteurs par projet, libellé du CR (projet ouvert seulement), archivage. · AT_Chantier.

**AT-F72 — ↗ Exports Google Sheets / Docs (tous modules).** Après chaque tableau : « ↗ Google Sheets » → onglet du classeur `<projet>__AutoTerrain__tableaux` ; à côté de chaque impression (CR, dossiers, punch list, fiche, rapport, PV, fiches Outils) : « ↗ Google Docs » (titres/listes structurés) ; rangés `Projets/<projet>/Exports/<projet>/` ; même fichier mis à jour (onglets manuels gardés, fichier modifié à la main → confirmation) ; projet archivé refusé ; raccourci dans le dossier d'affaire ; Docs = service avancé Drive v3. · `apiExporterSheet`, `apiExporterDoc`, `projetExport_`, `situerAffaireExport_`, bloc `EXPORT_` ; Charpente `export`/`exportat` ; `DIAG_EXPORTS`.

### 3.G Mise en service (onglet 🔧, module gelé)

**AT-F73 — Import de la liste E/S.** 📥 fichier du PLC IO Configurator (enveloppe `automatisme/v1`, modules `plc-besoins` ou `plc-materiel` : tag, libellé, adresse, type DI/DO/AI/AO, zone, rack/slot/voie, lecture tolérante des champs B) ou ancien fichier « Autopilot PC » (`autopilot-mes-payload`) ; récapitulatif avant application (E/S du fichier, déjà connues — relevé conservé —, nouvelles, retirées de l'étude) ; ré-import retire les E/S retirées (relevé compris) ; import PC écrase les statuts. · AT_MES `chargerListeES`, `estListeES`.

**AT-F74 — Recette point par point.** Ligne : tag (libellé, adresse), type, zone, rack/slot/voie, statut, Par, date (auto), note terrain ; cycle ⬜ En attente → 🔌 Câblé → 🔎 Testé → ✅ Validé → En attente (pas de retour d'un cran) ; filtres statut et zone ; barre de progression (Validé). · AT_MES.

**AT-F75 — 📤 Exporter résultats.** Format de la provenance : vers configurateur `automatisme/v1` module `mes-resultats` (`es, repere, statut, par, date, note`, fichier `…_mes-resultats.json`) ou `autopilot-mes-results` v1 ; non rechargeable. · AT_MES `exporterVersConfigurateur`.

**AT-F76 — Stockage et synchro MES.** Un seul document pour toutes les affaires (`Projets/_TOUS/mes.json`, outil `mes`), multi-projets internes (`projects`, `activeId`) ; ancien fonctionnement : pas de relecture auto ni fusion, conflit → boîte ; changer de projet = modification ; pas de photos ni impression ; historique serveur mais pas de bouton 🕓 ; rappel d'export. · AT_MES (`AutopilotSync`, `AutopilotImages`, clé `autopilot-mes`).

### 3.H Essais (onglet 🧪)

**AT-F77 — Campagnes.** + Nouvelle campagne : Campagne, Client, Machine/Installation, Site, Auteur/Responsable ; volets contexte & objectif, documents de référence (1 ligne = 1 réf., page de garde), conclusion générale (début ou fin du PDF), ✍ Visas du PV (objet, noms client/intégrateur, case d'affichage), plan d'actions ; 🗑 Supprimer campagne (irréversible). · AT_Essais.

**AT-F78 — Points d'essai.** Titre + Ajouter, référence automatique P001… ; réordonner (poignée ⠿) ; ⎘ Dupliquer (en Brouillon, sans mesures ni photos d'essai) ; onglet 1 Étude préliminaire (objectif, hypothèses, protocole étape par étape, matériel, photos) ; onglet 2 Essais de validation (+ essai : conditions, critères, avis, résultats, opérateur, date, photos). · AT_Essais.

**AT-F79 — Verdict rapide.** ✓ / ✗ / ⚠ (motif demandé) sur la carte d'un point → essai daté du jour ; message « Essai ajouté · P002 ✓ · Annuler » ; anti double appui ; « il reste N essais préparés à faire ». · AT_Essais.

**AT-F80 — Critères d'acceptation.** Binaire (OK/NOK) ou mesurable avec forme `=` (± tolérance absolue ou %), `≥ min`, `≤ max`, `plage` (bornes comprises) ; attendus libres compris (« ≤ 2 », « < 2 », « 2 à 4 », « [2 ; 4] ») ; plage acceptée affichée (écran et dossier) ; virgule décimale et unité tolérées ; valeur non numérique → rouge « ⚠ mesure non numérique » (jamais lue à moitié) ; résumé « 2 OK · 0 NOK ». · AT_Essais, Charpente `regles` (`apCritAttenduIllisible_`).

**AT-F81 — Statut d'un point.** Manuel (Brouillon, À tester, Observation, Sous réserve, Validé, Rejeté) fige ; Auto (défaut) : dernier essai daté décide, rejet postérieur ou sans date compte toujours, essai préparé → En cours, aucun verdict → À tester ; avis d'essai « Selon les critères » ou « Accepté sous réserve » (motif, imprimé). Mêmes règles écran/Synthèse/feuille de route. · Charpente `regles` (`synMesurerEssais_`), AT_Essais.

**AT-F82 — ⚠ Punch list.** Impression 1–2 pages datée à la minute : points rejetés (critères hors plage « mesuré 2,6 s, accepté ≤ 2 s »), sous réserve (motif), observations, actions ouvertes du plan d'actions, points non tranchés. · AT_Essais.

**AT-F83 — 📚 Dossier complet (PV).** Choix 📤 Pour diffusion (révision A→B→…→Z→AA, datée) ou 👁 Pour relecture (« Relecture — non diffusé », « ne pas signer ») ; case Pages intercalaires (mémorisée par campagne) ; contenu : page de garde (charte, photo usine, révision, encadré « Rapport d'avancement : N points sur M pas encore tranchés »), contexte, sommaire avec pages A4 calculées, récapitulatif du matériel (dédoublonné accents/casse, points utilisateurs, case « Prêt », découpe intelligente des virgules), points (bande réf/titre/statut, étude + essais, critères attendu/plage/mesure/verdict, « ⚠ illisible »), conclusion, visas (client/intégrateur, objet, révision, état), plan d'actions ; pied « page n / N » ; récupération préalable des photos manquantes (question si introuvables, « Photo non disponible ») ; révision non consommée si fenêtre bloquée/fermée ; dépôt PDF auto par révision dans `Essais/Dossier complet/` (même révision remplace) ; 📤 Archiver = même document sans changer la révision. · AT_Essais ; `apiCrArchiver`.

**AT-F84 — Campagne préparée avec une IA 🤖.** 📋 Copier le prompt ; coller la réponse JSON (balises ```json tolérées) ; aperçu (campagne, points, essais, critères, points sans critère) ; import en brouillon dans le projet actif ; plusieurs campagnes (`{"campaigns":[…]}`) ; champ `sens` (`=`, `≤`, `≥`, `entre` avec `target2`) → forme du critère ; sens inconnu lu `=` et signalé. · AT_Essais.

**AT-F85 — ✍ Relevé de boucles à la main.** Campagne ouverte ; + Un repère ou Coller une liste (`repère;sortie;entrée AM;entrée AD;profil`) ; adresses et profil (P0 aucune commande, P1 AD câblé, P2 AD forcé à 1, P3 variateur, P4 variateur + ligne) ; constat (Conforme, Pas de retour AM, Non testé, autre code + gravité ; croisement vers repère) ; t_ON / t_OFF ms (vide = non mesuré) comparés au max du profil (P1/P2 300 ms ; P3/P4 3000 ms ON, 2000 ms OFF) → critères « ≤ max » ; aperçu → Créer les fiches ; brouillon enregistré avec la campagne (reprise multi-appareil) ; sans constat → non testé ; mode A seulement. · AT_Essais (`essais-releve`).

**AT-F86 — ⚡ Import CSV des essais de boucles (AutoControl).** Fichier déposé/choisi/collé ; séparateur deviné (`;` tab `,` `|`), UTF-8 ; ligne de contrat `#essais-boucles;csv-version=N;…;mode=A|B` (v1 par noms de colonnes avec confirmation « format ancien » ; v2 16 colonnes fixes Idx…Alertes ; v3 + `date=`, `operateur=`, colonnes `Id`, `Gravite code`) ; refus `#essais-perso` ; date de campagne (date= → nom de fichier → jour de Paris de l'export) ; parseur CSV strict sur guillemets (refus avec n° de ligne) ; encadré de lecture (lignes lues/ignorées/courtes, index en double, en-tête incomplet) ; aperçu (repères, conformes, bloquants, majeurs, mineurs, non testés, fiches = une par écart) ; gravité → statut (Bloquant/Majeur → Rejeté ; Mineur → Sous réserve ; Non testé → À tester ; Conforme → Validé) ; drapeaux du mode séquence → Réserve (sauf « rejoué après correction », affiché « écart levé en passe 2 ») ; destination nouvelle campagne / ajouter à l'ouverte / mettre à jour la campagne déjà importée. **Réimport idempotent** : reconnaissance affaire+lot+groupe+mode, clé Id d'E/S sinon repère ; bilan mises à jour / nouvelles / inchangées / absentes (gardées) ; saisie utilisateur jamais remplacée (champ retouché = à l'utilisateur) ; actions engagées gardées + nouvelle ouverte ; suppressions mémorisées non recréées (case « Les recréer ») ; fichier plus ancien signalé. Messages d'erreur typés (version inconnue, colonne k, guillemets…). · AT_Essais (`essais-import`), Charpente `csv`.

**AT-F87 — Fichiers AutoControl publiés pour l'affaire.** En haut du dialogue ⚡ : CSV publiés pour l'affaire du projet ; Voir l'aperçu / Importer (puis plus proposé à ce projet) / Ignorer pour ce projet ; alerte si autre affaire (confirmation) ; serveur muet signalé. · `apiAffaireEssais`, `apiAffaireEssaisLire`, `apiAffaireEssaisNoter`, `lienDuProjet_`.

**AT-F88 — ↑ Exporter / ↓ Importer (sauvegarde Essais).** Export JSON complet photos comprises (« ✓ Exporté » / « ⚠ Export INCOMPLET ») ; import en fusion : statut le plus avancé gagne, validé/rejeté jamais écrasé, essai même id → plus récent gagne (photos de l'appareil conservées), alerte des essais remplacés/non repris, campagne et photos vers leur projet, nom refusé → nom permis, marque de module. · AT_Essais.

**AT-F89 — Plan d'actions ⬇ Export JSON** au format d'import IA du Suivi Chantier. · AT_Essais.

**AT-F90 — Pièces 📎 rattachables à un point d'essai** (cf. AT-F29).

### 3.I Interventions (onglet 📋)

**AT-F91 — Liste filtrée.** Recherche (titre, site, projet, textes), site, statut (Terminée/En cours/À suivre), période (30 j/3 mois/12 mois) ; tri récent → ancien ; bandeau (nombre, temps cumulé, À suivre, alertes) ; carte : date, site, titre, durée, statut, drapeaux ⚠ Alerte / 💡 REX / ⌨ Prog ; « ⚠ N° en double ». · AT_Interventions.

**AT-F92 — Fiche d'intervention.** + Intervention (fiche du jour, En cours, sauvegarde à la frappe) ; titre, date, site/client, « Projet / ligne » (étiquette libre, ne range rien), durée (min), statut ; N° `INT-AAAA-NNN` attribué à la création (modifiable ; doublon hors ligne signalé, renumérotation sur demande seulement, question avant impression) ; intervenant, heures d'appel/arrivée/fin, équipement/référence ; 6 rubriques : État observé, Objectif, Cas technique, Programmation, ⚠ Point d'attention, 💡 REX ; État final (remise en service / provisoire / dégradé / à l'arrêt) et suite (quoi, qui, quand) ; photos ; 🗑 supprimer. · AT_Interventions.

**AT-F93 — 🖨 Rapport d'intervention (client).** A4 : émetteur/logos (charte), n°, client/site, intervenant, heures, durée, équipement, trouvé/fait, état final en une phrase, suite, photos, visas client/intervenant, « édité le … · page n / N » ; contrôle des champs manquants avant ; REX non imprimé ; dépôt PDF auto `interventions-fiche-<projet>-<n°>-<date>` dans `Interventions/Rapports/` (même n° remplace). · AT_Interventions ; `apiCrArchiver`.

**AT-F94 — ⎘ Dupliquer une fiche** (jour même, « (copie) », nouveau n°, sans durée/heures/état final/suite/REX/point d'attention/photos/chantier SCADA). · AT_Interventions.

**AT-F95 — 📊 Temps passé** par site et par mois selon les filtres. · AT_Interventions.

**AT-F96 — Exports ☰ (sur la liste filtrée).** 🖼 Rapport complet HTML autonome avec photos (pied page n/N, confirmation si photos manquantes) ; 📄 Markdown ; 💡 Fiches REX seules ; 📊 CSV `Date;Site;Projet;Objet;Durée;Statut;Alerte;REX` ; 📤 de l'en-tête : rapport complet déposé `interventions-rapport-<projet>-<date>` dans `Interventions/Rapports/`. · AT_Interventions (`interv-exports`) ; `apiCrArchiver`.

**AT-F97 — Sauvegarde / restauration (☰).** ⬇ Télécharger .json (tout, sans filtre, photos ; « INCOMPLÈTE ») ; ⬆ Restaurer : ajoute les fiches absentes au projet ouvert après confirmation chiffrée, fiche déjà présente (même id, tout projet) non recopiée, photos des fiches existantes reprises dans le projet de leur fiche, marque de module. · AT_Interventions.

**AT-F98 — Import IA (Gem « Quick Intervention »).** 📋 Copier le format ; JSON (objet, `{"interventions":[…]}` ou tableau ; texte autour toléré, 1er bloc lisible) ; champs `date, site, project, subject, duration_min, state, objective, case_desc, programming, alert, rex` ; alerte → « À suivre » sinon « Terminée » ; n° attribué ; JSON vide refusé (« Aucune intervention exploitable »). **Aller-retour** : 📤 Extraire pour l'IA (consigne + fiche JSON avec `fiche_id` + légendes photos) → réponse → écran « Compléter la fiche » (champs vides remplis, conflits côte à côte, le sien par défaut ; statut/photos/n° jamais changés) → Appliquer / ↶ Annuler / Fermer ; `fiche_id` d'un autre projet refusé. · AT_Interventions (`interv-ia`).

**AT-F99 — 🔍 Variables SCADA — principe check-list.** Décisions par ligne + note (motif obligatoire pour dérogation) ; « Enregistrer et continuer plus tard » crée une fiche d'intervention « en cours » (reprise par bandeau/Reprendre) ; preuve par disparition à la passe suivante (« Corrigés / Traités depuis la dernière passe », « ⚠ Revenu ») ; dérogation reconduite ; Terminer → fiche CR (corrigés, dérogations, reste à faire), détail purgé, décisions en Historique ; historique dans les fiches du projet. · AT_Interventions.

**AT-F100 — Comparaison Citect / automate.** ① export Citect (CSV/TXT), ② table des symboles automate, rapprochement de colonnes (Nom*, Adresse*, Périphérique, Type, Commentaire), ③ périphérique (nomme la passe) ; familles : Orphelins SCADA, Doublons d'adresse, Types incompatibles (bool/mot), Tags sans adresse ; adresses normalisées (`DB010.DBW0020 = DB10.DBW20`, `%`/espaces ignorés) ; sens supervision → automate seulement ; décisions À faire / Corrigé / Accepté (dérogation) ; pages de 50, filtre, À traiter / Déjà traités ; contrôle du nombre de lignes lues et des guillemets. · AT_Interventions, Charpente `csv`.

**AT-F101 — Tags inutilisés (compilation W1005).** Tableau d'erreurs de compilation Citect/Plant SCADA (Type, Nom, Champ, Tab, Erreur, Contexte) par fichier ou collage ; ligne « Première ligne W1005 lue » ; périmètre (« Compilation Citect ») ; Analyser → À faire / Supprimé / Conservé (motif) ; réimport après recompilation → « Traités depuis la dernière compilation » ; séparateurs multiples, `sep=`, titre avant tableau, UTF-16, guillemet isolé gérés ; collage sans en-tête = ordre Citect ; un tag multi-contextes = 1 ligne ; autres messages comptés à part ; encadré « Un seul tag ». · AT_Interventions.

**AT-F102 — Pièces 📎 rattachables à une intervention** (cf. AT-F29).

### 3.J Boîte à outils (page Outils)

**AT-F103 — Accueil et navigation.** Barre (gauche paysage / bas portrait) : ⌂, favoris, outil ouvert ; dernier outil rouvert au démarrage ; ★ favoris par appareil (défaut : 4-20, Câble, Bornier, Bits, Réseau, Échelle) ; ⟲ 6 récents ; « Je dois… » 4 missions (Mettre en service, Dépanner, Dimensionner, Documenter) → outil ; recherche par mots du métier (préfixe de mot, sans accents) ; « Tous les outils » par famille repliée avec phrase d'usage. · AT_Outils (`SOM_DESC`, `SOM_MISSIONS`, `SOM_FAV_DEFAUT`, `somRendu`, `barreRendu`).

**AT-F104 — Mémoire locale des outils.** État dans `atbx` (+ `atbx_sketch`), PID `ap-pid-v1` / `ap-pid-forms`, Réseau rien ; bandeau « Stockage local plein » ; image du Relevé en IndexedDB (bouton « ⇪ Passer l'image en IndexedDB ») ; plafonds RX3i (60 automates, 200 liens, 200 échanges, 120 plages, 30 consommateurs/échange ; 40 étages/bloc Échelle) avec refus explicite ; troncature visible des champs (8 car. programme/bloc distants, 40 car. noms) ; ✕ de lignes saisies avec confirmation. · AT_Outils (`stoEcriture`, `STO_REPRISE`).

**AT-F105 — Tiroir projet (⬆/⬇).** ⬆ Envoyer → destination « Tiroir des outils » : projet obligatoire (liste des projets en cours des 3 modules sans zz-/DEFAUT/_NON-CLASSE, rien présélectionné, liste incomplète signalée), nom `outil-AAAA-MM-JJ-HHMM.json` (toucher un fichier existant = remplacer volontairement), Déposer dans `Projets/<projet>/outils/` ; ⬇ Reprendre : liste des dépôts de cet outil, Charger (remplace après confirmation) ; 🗑 corbeille ; Relevé/Croquis : choix image JPG/PNG (non rechargeable) ou état complet ; COMMREQ/EGD partagent l'état (confirmation chiffrée). Pas une synchronisation. · `apiOutilsProjets`, `apiOutilsLister`, `apiOutilsEnregistrer`, `apiOutilsCharger`, `apiOutilsSupprimer` ; AT_Outils.

**AT-F106 — Envoyer une pièce vers un module.** ⬆ → destination 📎 Pièce pour Suivi Chantier / Essais / Interventions (`atbx-dest` mémorisé) ; titre ; pièce = fiche de l'outil (PV Chaîne d'échelle, fiches COMM_REQ/EGD, sinon l'outil affiché avec valeurs) + données ; PDF déposé dans `Projets/<projet>/pieces/` ; Croquis/Relevé = image à plat (non rouvrable) ; rouvrir depuis un module (AT-F29). · `apiPieceDeposer`, `nettoyerPieceOrpheline_`, `pieceMeta_` ; AT_Outils.

**AT-F107 — Charte dans les fiches Outils** (PV, fiches A4). · `apiCharte`.

Outils (chacun : calcul local, ☆, ⬆ ⬇, ?, souvent export CSV / fiche A4 / ↗ Sheets-Docs) :

**AT-F108 — 4-20 (`ana`) Mise à l'échelle analogique.** Signal mA ⇄ % ⇄ brut automate (Siemens 27648, GE 32000, Schneider 10000…) ⇄ grandeur ; zones cartes Siemens et NAMUR (défauts) ; points de contrôle boucle 5 points ; racine carrée et coupure bas débit (débit par ΔP) ; filtrage (passe-bas, moyenne glissante, simulation) ; génération du bloc de mise à l'échelle/filtrage en SCL ou ST.

**AT-F109 — Câble (`cable`).** Chute de tension d'une ligne (24 V DC, 230 V, 400 V), longueur max, section mini, tension mini au récepteur en 24 V ; charge max d'une boucle 4-20 mA.

**AT-F110 — Bornier (`bnr`).** N° de borne ⇄ adresse automate selon la marque (Siemens, GE, Schneider, AB, Mitsubishi, Omron) ; table complète de la carte.

**AT-F111 — Relevé de bornier sur photo (`rlv`).** Photo (caméra/Drive), chaque appui sur une borne crée une ligne (repère, fil, vers, section) ; comparaison avec la calculette Bornier ; image en IndexedDB ; export image ou état.

**AT-F112 — Croquis & annotation (`sketch`).** Dessin sur photo ou fond blanc (cercle, flèche, texte), export image ; import Drive.

**AT-F113 — Unités (`units`).** 12 grandeurs procédé (pression, débit, masse, puissance, couple…), toutes les unités d'un coup.

**AT-F114 — Moteur & variateur (`mot`).** Courant nominal tri/mono, couple, réglage protection thermique, couplage étoile-triangle, mode 87 Hz ; fréquence ⇄ vitesse tapis ⇄ débit (réducteur).

**AT-F115 — Bilan armoire (`arm`).** Bilan des départs, calibre de tête, dissipation, plaque signalétique de l'ensemble ; thermique de l'enveloppe CEI 60890 simplifiée (7 poses) : ventilateur, climatiseur, chauffage anti-condensation ; ⬇ Référentiel.

**AT-F116 — Bits (`bits`).** Mot 16 bits (grille cliquable, hexa/binaire), 2 registres → REAL / DINT / UDINT dans les 4 ordres d'octets.

**AT-F117 — Temps (`time`).** ms ⇄ T# ⇄ S5Time hexadécimal.

**AT-F118 — Mots variateur (`drive`).** StatusWord/ControlWord CiA 402, ZSW1/STW1 PROFIdrive : bits cliquables, état, commande suivante, mots types, séquence de démarrage.

**AT-F119 — IO-Link (`iol`).** Trame PDIn hexa → bits (IODD) → champs (UINT, INT, BOOL, Float32, échelle) → code de décodage SCL ou ST.

**AT-F120 — Code Gray (`gray`).** Gray ⇄ binaire ⇄ position/angle, bits d'état SSI, positions voisines (bit bloqué), code de décodage.

**AT-F121 — Codeur incrémental (`count`).** Résolution, fréquence voie A, compteur rapide vs entrée TOR, débordement ; limites par carte (S7-1200, S7-1500, TM Count, TM PosInput), voie A seule ou A/B.

**AT-F122 — Températures (`rtd`).** Pt100/500/1000, Ni, thermocouples K/J/T/E/N : °C ⇄ Ω ou mV, montage 2/3/4 fils, compensation de soudure froide, classe de tolérance, erreur câble 2 fils, table rapide, couleurs des câbles de compensation.

**AT-F123 — Régulation PID (`pid`, cadre imbriqué).** Onglets : Régulateur (cibles Siemens PID_Compact, Allen-Bradley, GE RX3i PID_IND / PID_ISA, régulateur de façade… ; réglage manuel structure, gain ou BP, Ti en s ou min ; « Mes formules » nommées) ; Essai (échelon boucle ouverte 28,3 %/63,2 % ou K, τ, θ ; pompage Ku/Tu ; relais TOR ; oscillation observée → modèle 2ᵉ ordre sous-amorti ; ⏱ TOP crête) ; Réglages (SIMC/IMC dont iSIMC Td = θ/3, CHR, Cohen-Coon, Ziegler-Nichols, Tyreus-Luyben… ; « → Simu ») ; Simu (FOPDT : dépassement, temps d'établissement, écart résiduel) ; Convertir (standard, parallèle, série, BP ; équivalences) ; Aide-mémoire (choix de méthode, boucle qui oscille, 3 formules). Stockage `ap-pid-v1`, `ap-pid-forms`. · AT_Outils_Regulation `pid`.

**AT-F124 — Chaîne d'échelle (`ech`).** Essai, point d'essai, diagnostic, balayage 0→100 %, chaîne étage par étage (automate, sortie analogique, variateur/positionneur, process, capteur, entrée, mise à l'échelle : gain, zéro, non-linéarité) ; fautes classiques reconnues (4-20/0-20 mA, 27648/32767/16384, 50/60/87 Hz, unités de débit, sens inversé) ; raccords rompus, dépassements ; étalonnage process ; procès-verbal A4 (charte, visas) et CSV ; 40 étages/bloc.

**AT-F125 — Réseau (`net`, cadre imbriqué, sans stockage).** Sous-réseau (IP + masque/CIDR → réseau, diffusion, plage, type, « attribuable ? », passerelle, test « même sous-réseau ? » avec IP proposée pour le PC) ; Découpage VLSM ; Noms PROFINET (IEC 61158-6-10, suggestion conforme) ; Audit liste « nom;IP » (doublons, hors sous-réseau, réseau/diffusion, noms non conformes) ; Ports usuels industriels/IT ; « Ça ne ping pas » (arbre de diagnostic) ; Commandes Windows / Linux / macOS à copier. · AT_Outils_Reseau `net`.

**AT-F126 — Modbus (`modbus`).** Adresse doc ⇄ offset de trame (4 tables, codes fonction, Modicon 5 et 6 chiffres, mappage MB_SERVER avec HR_Start_Offset, limites mémoire image S7-1200/1500) ; table d'échange avec détection des chevauchements ; export CSV.

**AT-F127 — COMM_REQ RX3i (`creq`).** Automates communs avec EGD (port intégré par défaut rack 0 emplacement 1) ; architecture dessinée ; liens SRTP (lecture 2003, écriture 2004) ; bloc de commande mot à mot avec adresses, SYSID, TASK ; bits d'état du canal ; mot d'état décodé ; init en ST ; contrôles (canaux en double, zones, deux écritures même adresse) ; recherche d'un lien par adresse dans un programme existant ; CSV et fiche A4 ; ⧉ Dupliquer (« (copie) », 40 car.).

**AT-F128 — EGD RX3i (`egd`).** Producteur (Producer ID, Exchange ID, destination, période), données ordonnées avec décalages, consommation (mot d'état, timeout) ; contrôles (1400 octets, alignement, timeout ≥ 2 × période, unicité des ID, recouvrements) ; mot d'état décodé ; recherche par adresse ; CSV et fiche A4 (pied page x/y).

**AT-F129 — Export d'architecture AutoArchi.** « AutoArchi ⬇ » (fichier) et « 🗂 Publier dans l'affaire » (projet lié requis) : JSON `autoarchi-import` (deux sens d'une paire d'automates = une liaison ; mot de vie reconnu VIE / MOT DE VIE / HEARTBEAT / WATCHDOG en tête de nom ; « Bits » 16 = WORD ; échange sans nom → signaux préfixés de l'automate producteur) ; crée un nouveau fichier dans le dossier de l'affaire, recalcule la vue consolidée de l'affaire. · `apiAffaireArchiContexte`, `apiAffairePublierArchi`, `controleArchi_`, `AFFAIRE_PRODUIT`.

**AT-F130 — GEMMA (`gem`).** Cocher les modes utiles ; logigramme sur grille ADEPA ; alertes (mode inatteignable, pas de retour à A1…).

**AT-F131 — Performance Level (`secu`).** PL requis (graphe de risque, annexe A) ; architecture : catégorie, MTTFd (aide B10d), DCavg ; CCF (annexe F, ≥ 65 points) ; PL atteint (ISO 13849-1 méthode simplifiée).

**AT-F132 — Cascade convoyeurs (`cvy`).** Temporisations démarrage/vidange par tronçon, chrono terrain (validation des transits), anti-bourrage (fenêtres de surveillance) ; ⬇ Référentiel.

**AT-F133 — Dosage arôme (`dos`).** Ratio ligne proportionnel au débit MP (kg/h, mL/min, % pompe, mA), calibration par pesée.

**AT-F134 — Niveau & cuve (`niv`).** Niveau hydrostatique (densité, position de prise), échelle du transmetteur, volume de cuve, table de jaugeage cylindre horizontal (pour linéarisation automate).

**AT-F135 — Matrice cause-effet (`ce`).** Causes × effets, case X directe / T temporisée / M mémorisée ; export CSV/JSON ; import JSON (confirmation chiffrée si matrice non vide ; refus format/version) ; ⬇ Référentiel.

**AT-F136 — Référentiel d'équipements (`eq`).** Liste des équipements du chantier, reprise par Convoyeurs, Armoire, Cause-effet (« ⬇ Référentiel » remplace après confirmation ; « ↥ Reprendre » côté Référentiel complète sans écraser).

### 3.K Réglages et administration (écran)

**AT-F137 — Écran ⚙ Réglages.** État pour tous (réglé, nom classeur/dossier, accessible, corbeille, signature, date/auteur du dernier réglage) ; propriétaire seul : identifiants (ID ou lien collé), Tester (n'écrit rien), Enregistrer (vérifie tout), « Reprendre le réglage précédent » (seuls les réglages changés) ; règles : classeur avec onglet INDEX ligne 1 `projet|outil|revision|maj|fileId|taille|par|doc` (jamais créé par AT) ; dossier avec `Projets`, `_meta`, `Pivot` (dossier vide accepté avec case « dossier neuf » → création des 3) ; dossier AutoPilot avec exactement `Affaires`, `Archives`, `Bibliotheques` (jamais créés) et contrôle croisé (le dossier AT ne doit pas être AutoPilot ni dans ses 3 sous-dossiers, 6 niveaux) ; révision des réglages (pages ouvertes averties) ; première connexion (Plus tard = cette ouverture ; AutoPilot facultatif, « plus tard » retenu `at.reglages.plusTard`). Non réglé : rien lu/écrit/créé, minuteries inertes, installer… refusent. Corbeille → arrêt. · `apiReglages`, `apiReglagesEtat`, `apiTesterReglages`, `apiEnregistrerReglages`, `valider*_`, `pageReglages_`, `DIAG_REGLAGES` ; AT_Reglages.

**AT-F138 — Charte d'entreprise.** `Charte.html` facultatif (logos, photo de couverture, police des titres, couleurs) appliqué à : CR projet et responsable, dossier Essais, rapport Interventions, Dossier de projet, PV/fiches Outils, feuille de route ; images embarquées (impression hors ligne) ; fichier abîmé ignoré + bandeau. · `apiCharte`, `charteScript_`, `charteEtat_`, `charteJetonsServeur_` ; Charpente `habillage`.

**AT-F139 — Émetteur Pivot (vers Jarvis pro).** Minuterie 5 min : si le Chantier a changé (signature, calme 30 s, battement 24 h), écrit `AutoTerrain/Pivot/suivi-chantier.json` (enveloppe `automatisme/v1`, module `suivi-chantier`, schéma `suivi-chantier/actions/1`, `data.actions[]` : actions non archivées avec id, statut mappé todo/ongoing/done, terminées ≤ 7 jours, notes aplaties « ↳ », échéance, responsable, projet) ; exclusions comptées ; refus de publier un pivot vide par-dessus un pivot garni (sauf APPLIQUER_PIVOT_VIDE). · `pivotMinuterie`, `publierPivot`, `pivotPublier_`, `pivotInstantane_`, `pivotAction_`, `installerPivot`, `desinstallerPivot`, `etatPivot`, `APPLIQUER_PIVOT_VIDE`.

**AT-F140 — Ping / diagnostic de connexion.** · `apiPing`.

**AT-F141 — Index des documents.** Liste filtrée de l'INDEX (non branchée côté client historiquement). · `apiIndex`, `list_`.

---

## 4. Données

### 4.1 Classeur INDEX (Google Sheets, propriété `AT_SHEET_ID`)
Onglet `INDEX`, une ligne par document : `projet | outil | revision | maj | fileId | taille | par | doc` (colonnes A–H, `doc` ajoutée en H). Clé `(projet, outil, doc)` ; `doc` vide par défaut. Ne jamais trier/modifier à la main. Projets spéciaux : `_META` (listes de projets par outil), `_TOUS` (ancien document unique ; MES), `DEFAUT`, `_NON-CLASSE`, `zz-<nom>` (archives).
Outils (= clés `outil`) : `chantier`, `essais`, `interventions`, `mes`.

### 4.2 Drive (dossier racine `AT_FOLDER_ID`)
```
AutoTerrain/
  Projets/<NOM>/
     Suivi chantier/ chantier.json, Photos/, CR/            (CR PDF : chantier-CR<n>-<projet>-<date>-<heure>)
     Essais/ <documents>.json, Photos/, Dossier complet/    (PDF par révision)
     Interventions/ <documents>.json, Photos/, Rapports/    (interventions-fiche-…, interventions-rapport-…)
     outils/   (tiroir : outil-AAAA-MM-JJ-HHMM.json, sélections du Dossier de projet)
     pieces/   (JSON + PDF des pièces, description tag autoterrain:piece:, autoterrain:piece-pdf)
     Exports/<NOM>/ (<projet>__AutoTerrain__tableaux [Sheets], Google Docs)
  Projets/zz-<NOM>/   (archive, même forme)
  Projets/_TOUS/mes.json, images/   (MES gelée)
  _meta/<outil>.json   (listes de projets par module)
  Historique/<projet>/<outil>/<AAAA-MM-JJTHH-MM-SSZ>__r<rev>__<v|r|j|m>.json
  Feuilles de route/Feuille de route AAAA-MM-JJ.pdf   (30 jours)
  Pivot/suivi-chantier.json
  _autopilot/ liens.json, imports.json, precisions.json   (liens projet→affaire, fichiers ignorés, précisions)
  Responsables/Exports/Responsables/…cr-resp-<resp>   (Docs CR par responsable)
  _technique/ (conversions temporaires de CR), _Sauvegardes/<jour>/ (photos orphelines avant corbeille)
Dossier AutoPilot (AUTOPILOT_RACINE_ID) : Affaires/<code>/(AutoTerrain/ raccourcis…), Archives/, Bibliotheques/(organisation, site-<usi-id>.json),
  « 00 — Index AutoPilot (pour IA) » (Google Doc)
```
Photos : `<id>[ - <légende>].<ext>`.

### 4.3 Formats JSON des documents (payload)
- **chantier** : `{ items:[…], crCounters:{projet:n}, crLabels:{}, crJournal:{} (CR émis), shunts:[{id:'sh-…', zone, automate, adresse, type, valeur, motif, auteur, quand, statut:'actif'|'leve', leve}], journal:[{id:'jn-…', quand, mode, zone, titre, details, impact, statut:'trace'|'promu', action, origine:{rdv}}] }` ; item : `{id, project, type:'action'|'info'|'rdv', description, responsible, deadline, status:'todo'|'planifie'|'ongoing'|'avalider'|'done'(|'late' ancien), notes:[{id,text,createdAt,isNew,isNewResp,reply|replies}], photos:[{id,caption}], createdAt, updatedAt, completedAt, archived, isNew, isNewResp, reports[], echeanceInitiale, journal (id note d'origine), interventions liées ; rdv : titre, debut, fin, journee, lieu, evenement}`. Liste `_META/chantier` : `{projects:[…]}`.
- **essais** (`essais_facile_v1`) : campagnes (champs campagne, client, machine, site, auteur, contexte, références, conclusion + position, visas, plan d'actions, révision, intercalaires, brouillon de relevé, métadonnées d'import de lot), points (réf, titre, statut, étude, essais[{conditions, critères[{type, forme, cible, cible2, tolérance, unité, measured, verdict}], avis, réserve, résultats, opérateur, date, photos}]).
- **interventions** (`autopilot-interventions`) : fiches (id, n°, date, site, projet/ligne, titre, durée, statut, intervenant, heures, équipement, 6 rubriques, état final, suite, photos, action liée, chantier SCADA/historique des décisions).
- **mes** : `{projects:{id:{projectId, projectName, source, affaire, tags:[{id, name, label, address, type, zone, rack, slot, channel, commStatus, commBy, commDate, commNote}]}}, activeId}`.
- Enveloppes d'échange : `automatisme/v1` (`fmt, module, moduleVersion, schema, id, affaire, createdAt, data`) pour Pivot, MES, AutoArchi.
- CSV : essais de boucles (contrat v1–v3), Citect/automate, compilation W1005, temps passé, exports outils.

### 4.4 Propriétés du script
`AT_SHEET_ID`, `AT_FOLDER_ID`, `AUTOPILOT_RACINE_ID`, `AT_PROPRIETAIRE`, `AT_REGLAGES_REV`, `AT_REGLAGES_MAJ`, `AT_REGLAGES_PRECEDENT`, `AT_GARDES` (off = gardes désactivées), `AT_DESARCHIVAGE` (reprise), `hist:nuit:passage|bilan|jusqua|reessayer`, clés d'horodatage historique par document (`cleProprieteHist_`), `journee:dernier`, `journee:erreur`, `photo:legende:<id>`, `PIVOT_ETAT`, `AUTOPILOT_PERIMETRES`, `AUTOPILOT_ARCHIVAGES`, `AUTOPILOT_RACCOURCIS_A_RETIRER`, `AUTOPILOT_ORGANISATION_ID`, `PREMIER_PROJET`. Cache : ids de dossiers (6 h), mémo Drive (120 s), `PIVOT_ETAT_ECHEC`. Constantes « CONFIRMER_* » (dans la méga-app : `Confirmations.gs`).

### 4.5 Stockage navigateur (même origine pour toutes les pages)
localStorage : `chantier-facile-data`, `chantier-facile-active-project`, `chantier-facile-meta`, `chantier-cr-taille-img`, `chantier-cr-repris`, `chantier-cr-doublons-annonces` ; `essais_facile_v1`, `essais_facile_v1-meta`, `essais-active-project` ; `autopilot-interventions`, `autopilot-interventions-active-project`, `autopilot-interventions-meta` ; `autopilot-mes` (+ rev, marques de sauvegarde) ; `atbx`, `atbx_sketch`, `atbx-reprise`, `atbx-illisible[-…]`, `atbx-dest`, `atbx-piece-vue`, `ap-pid-v1`, `ap-pid-forms` ; `ap_soleil`, `ap_taille`, `ap_depl`, `ap_affaire_choisie`, `ap_affaire_noms_at74`, `ap_jour`, `ap_passation_v1`, `ap_journee_qui`, `at_synthese_copie`, `at_vue_synthese`, `at_affaires_copie`, `at.reglages`, `at.reglages.plusTard`, `autoterrain-impressions-file`, `autopilot-img-file::<outil>`, `<clé>__illisible-<jour>-<heure>`. IndexedDB : `chantier_facile_images`, `essais_facile_images`, `autopilot_interventions_images` (store `images`) + image du Relevé.

---

## 5. Échanges

| Avec | Sens | Contenu | Fonctions |
|---|---|---|---|
| Dossier d'affaire AutoPilot (5 apps) | lecture/écriture | fiche affaire, création, correction, liens projet→affaire, raccourcis, fichiers publiés | bloc `AFFAIRE_`, `apiAffaire*` |
| PLC IO Lite | lecture | `plc-materiel` (liste matériel/E/S) → MES (téléchargement puis import manuel) ; existant de ligne (garde du retrait d'organisation) | `AFFAIRE_LIT`, AT_MES |
| PLC IO Configurator | aller/retour fichier | liste E/S `plc-besoins`/`plc-materiel` → MES ; `mes-resultats` ← MES | AT_MES |
| AutoControl | lecture | `essais-boucles` CSV → Essais (dialogue ⚡, Ignorer par projet) | `apiAffaireEssais*` |
| AutoArchi | écriture | `autoarchi-import` (architecture COMM_REQ/EGD) ; vues consolidées affaire/site ; contrôle retours non repris à l'archivage | `apiAffairePublierArchi`, `vueAffaireApres_` |
| AutoProcess | lecture | `liste-equipements` (contrôle d'archivage d'affaire) | `ARCHIVAGE_RETOURS` |
| Référentiel (Bibliotheques) | écriture/lecture | arbre d'organisation `autopilot-organisation`, périmètres `autopilot-perimetre`, `site-<usi-id>.json` | `apiOrganisation*`, `apiAffairePerimetre` |
| Jarvis pro | écriture | `Pivot/suivi-chantier.json` toutes les 5 min | Pivot |
| Google Agenda | lecture | événements 8 jours (propriétaire) | `apiAgenda` |
| Google Sheets/Docs | écriture | exports tableaux et impressions | `apiExporter*` |
| IA (Gemini, autre) | copier/coller manuel | prompts/formats : import JSON IA Chantier, campagne Essais, Quick Intervention (aller-retour), visuel HTML/SVG ; Index IA du dossier AutoPilot | — (aucun appel IA par l'app) |
| Bureau (PC) | synchro | même documents, fusion | `apiLoad/apiSave` |
| Intra-AT | interne | Synthèse lit les 3 modules ; Cockpit pilote le Chantier ; Chantier → Interventions (Faire en intervention) ; Essais → Chantier (plan d'actions JSON) ; Outils → modules (pièces) ; Variables SCADA → fiches | relais coque (`apRpc`, postMessage) |

---

## 6. Fonctions éditeur (46) : conserver vs migration

**À conserver (exploitation courante, en équivalent dans la nouvelle app — idéalement écran admin) :**
- Installation/minuteries : `installerSauvegardes`, `etatSauvegardes`, `desinstallerSauvegardes`, `sauvegardeNocturne` ; `installerJournee`, `etatJournee`, `desinstallerJournee`, `preparerJournee`, `journeeDuMatin` ; `installerPivot`, `etatPivot`, `desinstallerPivot`, `publierPivot`, `pivotMinuterie`, `APPLIQUER_PIVOT_VIDE`.
- Diagnostics lecture seule : `verifierInstallation`, `verifierDeploiement`, `verifierFichiers` (si assemblage conservé), `DIAG_REGLAGES`, `DIAG_AGENDA` (indispensable : consentement calendar.readonly), `DIAG_AFFAIRES`, `DIAG_ORGANISATION`, `DIAG_ARCHIVAGE`, `DIAG_EXPORTS`, `DIAG_INDEX_IA`, `DIAG_IMPRESSIONS`, `verifierArchivageCR`, `DIAG_NUMEROS`, `DIAG_RANGEMENT` (13 mesures de cohérence INDEX/Drive/historique).
- Entretien : `DIAG_PHOTOS_ORPHELINES` / `APPLIQUER_PHOTOS_ORPHELINES` (purge > 30 j vers `_Sauvegardes` puis corbeille), `APPLIQUER_AFFAIRES` (doublons d'affaires créés par AT), `APPLIQUER_RACCOURCIS` (pose/retrait raccourcis), `DIAG_DESARCHIVER` / `APPLIQUER_DESARCHIVER` (seule voie de désarchivage d'un projet, avec reprise), `doGet`.

**Migration / héritage (à exécuter avant bascule puis supprimer, ou à intégrer dans un script de migration unique) :**
`etatProjets`, `amorcerModeParProjet` (passage document unique `_TOUS` → par projet), `DIAG_PHOTOS_PARTAGEES` (photos partagées issues de `_TOUS`), `DIAG_META_ARCHIVES` / `APPLIQUER_META_ARCHIVES` (archives revenues dans les listes, DEFAUT inventé, avant 08/10/2026), `APPLIQUER_ARCHIVES` (archivages d'avant 18/10/2026 inachevés), `DIAG_RECONCILIER` / `APPLIQUER_RECONCILIER` (anciens chemins → ARBO), `DIAG_NOMS_PHOTOS` / `APPLIQUER_NOMMER_PHOTOS` (renommage `<id> - <légende>` rétroactif).
Toutes : garde propriétaire/éditeur, mode rapport tant que `CONFIRMER_*` ≠ 'OUI', budget temps et reprise.

---

## 7. Points de vigilance pour la réécriture

1. **Une seule origine** : Suivi et Outils doivent partager le localStorage/IndexedDB (sinon perte des données Outils/PID) ; conserver les **noms de clés locales et de bases IndexedDB** ou prévoir une migration côté client (appareils en service avec données non envoyées).
2. **Compatibilité des documents** : formats JSON existants (items chantier avec statuts anciens `late`, notes `reply`/`replies`, `reports`, `shunts`, `journal`, `rdv`), INDEX 8 colonnes, arborescence ARBO, noms d'historique ; pas de migration silencieuse.
3. **Fusion à trois voies et révisions** : cœur de la fiabilité terrain (champ par champ, suppressions, compteurs max, journal des valeurs écartées, gardes contre pages anciennes). À spécifier et tester avant tout écran. MES : décider si on l'aligne (aujourd'hui gelé, sans fusion).
4. **Règles métier partagées navigateur/serveur** (`regles`) : retard, sous 3 j, semaine prochaine, statut d'essai, projet qui dort, feuille de route — un seul code exécuté des deux côtés (aujourd'hui via `new Function` sur une section HTML). Indispensable pour que PDF de 6 h et écran ne se contredisent pas.
5. **Hors ligne réel** : files d'envoi (données, photos, impressions CR), reprise après rechargement, voile « serveur injoignable », distinction « illisible » ≠ « vide », stockage plein, ménage sûr, écran de récupération. Apps Script ne sert pas la page hors ligne (envisager PWA/Service Worker si la plateforme change).
6. **Numérotations concurrentes** (CR, INT-AAAA-NNN) : doublons possibles hors ligne, jamais renuméroter un document émis ; `✎ n°`.
7. **Révisions et consommation** : n° de CR consommé à l'ouverture, révision du dossier d'essais consommée seulement si l'impression s'ouvre et les photos sont résolues ; dépôts PDF automatiques (conversion directe → via Google Doc → HTML de secours).
8. **Archivage multi-étapes non atomique** : ordre (envoi préalable, liste à jour, documents puis listes puis dossier), budget temps, « (2) », reprises éditeur ; refus d'archive homonyme ; DEFAUT/_NON-CLASSE.
9. **Validation des noms de projet** identique client/serveur (caractères, longueur, `zz-`, `_`, DEFAUT, doublons normalisés).
10. **Sécurité/accès** : app « exécuter en tant que propriétaire » → gardes sur l'adresse active (agenda, import Drive limité au dossier AT, réglages, organisation, délier, index IA) ; échappement HTML systématique (`apEchap`), jamais de nom dans un `onclick` ; aucun identifiant de classeur/dossier dans le code.
11. **Import CSV robuste** (parseur à guillemets stricts avec n° de ligne, séparateur deviné, UTF-16, `sep=`) partagé par Essais et Variables SCADA ; contrat essais-boucles v1/v2/v3 et réimport idempotent (clé Id E/S, saisies utilisateur protégées, suppressions mémorisées) — logique fine à reprendre à l'identique.
12. **Photos** : réduction 1400 px, ids stables, annotation = nouvel id, nommage par légende avec renommage différé, rangement par projet de l'élément (pas le projet ouvert), corbeille 30 j.
13. **Quotas Apps Script** : verrous (20 s save, 15 s dossiers), budgets 240–270 s, lots (5 affaires, 40 vignettes, 60 images), caches ; à réévaluer selon la plateforme.
14. **Bloc commun AFFAIRE/EXPORT/SUITE** copié à l'identique dans 5 apps : la réécriture doit le factoriser sans casser les contrats de fichiers partagés (liens.json, imports.json, precisions.json, organisation, périmètres, raccourcis).
15. **Fonctionnalités incomplètes à trancher** (ne pas perdre, mais décider) : forçages/journal absents du CR, du PDF 6 h et de la sauvegarde ☰ ; MES gelé (pas de photos, pas d'impression, pas de 🕓) ; pas de désarchivage projet ni d'actions terminées dans l'écran ; `apiIndex` non utilisé ; page `tout` (filet).
16. **Impression** : pied « page n / N » dans la marge (Chrome/Edge/Android) vs repli iOS/Firefox ; sommaire paginé A4 ; charte embarquée.
17. **Agenda** : consentement case par case (calendar.readonly dans `oauthScopes`), sinon échec des minuteries (PDF 6 h, nuit) — à intégrer dans l'installation.
18. **Aide intégrée** (~170 Ko de texte, passages par `?p=aide&s=`) : documentation exhaustive et à jour des règles ; à conserver comme référence de recette et à réécrire en parallèle.
