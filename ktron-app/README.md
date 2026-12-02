# K-Tron KCM-III - Diagnostic Parc 28 Doseurs

Application web de diagnostic métrologique et process pour **28 doseurs gravimétriques à perte de poids** (contrôleurs **K-Tron KCM-III**, balances **K-SFT**).
Machines : **zone 1 = E01-E16**, **zone 2 = E21-E32** (les numéros 17 à 20 n'existent pas).

- **Mode Google Apps Script** : web app connectée à Google Drive. Les exports KCM (`Trace_*_LWF.txt`, `History_*.txt`, captures) sont déposés **au fil de l'eau** et rangés automatiquement dans le dossier Drive de la machine, puis l'app analyse l'ensemble du parc.
- **Mode local hors-ligne** : ouvrir `src/index.html` dans le navigateur, puis glisser-déposer des fichiers ou un dossier.

```
ktron-app/
├── src/                  ← fichiers à déployer dans Apps Script
│   ├── Code.gs           back-end (Drive, Google Sheet, audits, apparence par compte)
│   ├── index.html        application, fichier unique GÉNÉRÉ par build.mjs (ne pas modifier à la main)
│   └── appsscript.json   manifeste (scopes, service avancé Drive, web app)
├── app/                  sources de index.html
│   ├── index.src.html    balisage (coque menu latéral + barre haute + 6 écrans)
│   ├── anti-flash.html   script du système d'apparence (avant le premier rendu)
│   ├── ui/               jetons.css, couleurs.css, skins.css, polices.css, composants.css
│   └── js/               apparence.js, menu.js, ktron-core.js (moteur KCM), ktron-ui.js (interface)
├── build.mjs             assemble app/ en src/index.html
├── samples/              exports randomisés issus de la spec (tests)
└── tests/                tests automatisés (moteur, simulation Apps Script, interface)
```

Après toute modification dans `app/`, régénérer le fichier déployable :

```bash
node ktron-app/build.mjs
```

---

## 1. Déploiement Google Apps Script

### Option A - Copier-coller dans l'éditeur (5 min)

L'éditeur Apps Script ne contient que des fichiers `.gs` et `.html`. Seuls **2 fichiers** sont à créer ; tout le reste du dossier (`app/`, `build.mjs`, `tests/`, `samples/`) sert à fabriquer et tester l'app et ne va pas dans Apps Script.

| Fichier dans Apps Script | Contenu à coller |
|---|---|
| `Code.gs` (déjà présent dans un nouveau projet) | `src/Code.gs` |
| `index.html` : **+ → HTML**, nommer **`index`** (l'éditeur ajoute `.html`) | `src/index.html` |

1. Ouvrir <https://script.google.com> → **Nouveau projet**, le nommer « K-Tron Diag Parc ».
2. Remplacer tout le contenu de `Code.gs` par celui de `src/Code.gs`.
3. **+ → HTML**, nommer le fichier `index`, remplacer son contenu par celui de `src/index.html`.
4. Facultatif, recommandé au-delà de quelques centaines d'exports : **Services** (colonne de gauche) **→ +** → **Drive API** → **Ajouter**. L'indexation du parc est alors bien plus rapide ; sans ce service, l'app utilise `DriveApp` automatiquement.
5. **Déployer → Nouveau déploiement** → type **Application Web** :
   - *Exécuter en tant que* : **Utilisateur accédant à l'application Web** ;
   - *Qui a accès* : **Tous les utilisateurs disposant d'un compte Google** (ou **Tous les utilisateurs de \<domaine\>** sur Google Workspace).
   Pour un usage strictement personnel : **Moi** / **Moi uniquement** fonctionne aussi.
6. Autoriser les accès demandés (Google Drive, Google Sheets, adresse e-mail), puis ouvrir l'URL qui se termine par `/exec`. Vous devenez automatiquement **administrateur** et l'app crée le dossier `KTRON_KCM_III_Parc` dans votre Drive.
7. Pour les collègues : voir [Plusieurs utilisateurs](#plusieurs-utilisateurs).

`src/appsscript.json` est le **manifeste** du projet : ce n'est pas un fichier à ajouter (il existe déjà, caché par défaut) et il n'est **pas nécessaire** avec cette méthode, car Apps Script déduit les autorisations du code. Il ne sert qu'avec `clasp` (option B), ou si l'on veut fixer les autorisations à l'avance : **Paramètres du projet → Afficher le fichier manifeste « appsscript.json »**, puis coller son contenu.

> Après toute modification du code : **Déployer → Gérer les déploiements → ✏️ → Version : Nouvelle version**. L'URL `/dev` (bouton *Tester les déploiements*) reflète toujours le dernier code enregistré.

### Option B - `clasp` (ligne de commande)

```bash
npm install -g @google/clasp
```

```bash
clasp login
```

```bash
cd ktron-app && clasp create --type webapp --title "K-Tron Diag Parc" --rootDir src
```

```bash
clasp push
```

```bash
clasp deploy --description "v1"
```

### Service avancé Drive

`appsscript.json` active le **service avancé Drive (v3)**. Il permet d'indexer chaque dossier en un seul appel, ce qui reste rapide même avec des milliers d'exports. Avec la méthode copier-coller, il est activé par le manifeste ; sinon : **Services → + → Drive API → v3**. S'il est absent, l'app se rabat automatiquement sur `DriveApp`, plus lent.

### Sécurité

Les fonctions de lecture (`getDriveFilePayload`, `getDriveFileText`, `getDriveImageDataUrl`) refusent tout fichier situé hors du dossier racine du parc.

### Plusieurs utilisateurs

L'app s'exécute **avec le compte Google de chaque personne** : chacun ne voit et ne modifie que ce que Drive lui autorise. Il n'y a qu'**un seul parc** (dossier racine et Google Sheet communs, mémorisés dans les propriétés du script).

**Partager avec un collègue (2 actions) :**

1. Partager le **dossier racine** `KTRON_KCM_III_Parc` avec son compte Google :
   - **Éditeur** : il dépose des fichiers, enregistre des CatchTests et les synthèses ;
   - **Lecteur** : il consulte le parc et peut analyser des fichiers sur son poste, sans rien enregistrer.
   La Google Sheet de synthèse est rangée dans ce dossier et suit le même partage.
2. Lui envoyer le lien `/exec` (bouton **Copier le lien** dans **Google Drive, accès et partage**).

À sa première ouverture, il autorise l'app une fois. Avec un compte Gmail personnel, Google affiche « Cette application n'a pas été validée » : **Paramètres avancés → Accéder à K-Tron Diag Parc**. Une app non validée est limitée à 100 utilisateurs, largement suffisant pour une équipe.

**Rôles :**

| Rôle | Qui | Ce qu'il peut faire |
|---|---|---|
| Administrateur | la personne qui ouvre l'app en premier, puis la liste qu'elle définit | tout, plus : changer le dossier racine, créer les 28 dossiers, gérer la liste des administrateurs |
| Contributeur | compte Éditeur du dossier racine | importer dans Drive, CatchTests, rapports d'audit |
| Lecture seule | compte Lecteur du dossier racine | consulter ; les imports sont analysés localement, sans dépôt |
| Sans accès | dossier non partagé | message explicite avec l'administrateur à contacter |

Le compte et le rôle sont affichés en bas du menu latéral. Les actions sont **aussi vérifiées côté serveur** : masquer un bouton ne suffit pas à contourner un droit.

**Garde-fous :**

- si le dossier racine est inaccessible pour un compte, l'app ne recrée **jamais** un autre dossier (ce qui casserait la configuration de tous) : elle explique quoi demander et à qui ;
- l'apparence (thème, police, taille) est enregistrée **par utilisateur** ;
- les dépôts et l'ajout de lignes dans la Sheet sont protégés par un verrou : deux collègues peuvent importer en même temps.

**Variante « Exécuter en tant que : Moi »** : tous les fichiers sont écrits avec le compte qui déploie et les collègues n'ont pas besoin d'accès au dossier. Mais hors Google Workspace, Google ne communique pas l'e-mail des visiteurs : l'app ne reconnaît alors que le propriétaire (administrateur) ; les visiteurs apparaissent sans e-mail et sans rôle d'administration. À réserver à un domaine Workspace ou à un usage personnel.

---

## 2. Apparence

L'interface suit le système d'apparence standard (skin « apparence-web ») : cinq réglages indépendants, choisis par chaque utilisateur dans le panneau **Apparence** (barre haute).

| Réglage | Valeurs |
|---|---|
| Couleurs | Atelier (défaut), Signal, Cockpit, Salle de contrôle, Bureau d'études, Plein soleil, Forêt |
| Skin | Moderne (défaut), À l'ancienne, Industriel, Épuré, Arrondi |
| Police | Inter (défaut), DM Sans, IBM Plex Sans, Atkinson Hyperlegible, Source Sans 3, Barlow, Hanken Grotesk, police du système |
| Densité | Compacte, Confort (défaut), Tactile |
| Disposition | Menu sur le côté (défaut), menu en haut |

Préréglages : Bureau, Poste de nuit, Au pied du doseur, Terrain plein soleil, Pupitre à l'ancienne, Bureau d'études. Le bouton ☀ (plein soleil) et Aa (taille d'affichage) valent pour l'appareil seulement.

- **Contraintes d'usage retenues** : équipes maintenance, métrologie et process ; analyse des exports sur poste de bureau (défaut Bureau, clair) ; consultation possible sur tablette au pied du doseur (préréglages tactiles) ; un poste réglé en sombre au niveau du système démarre en Cockpit tant que rien n'est choisi.
- **Enregistrement** : sur l'appareil (localStorage) et, sous Apps Script, dans les propriétés utilisateur du compte (`lireApparence` / `enregistrerApparence`, liste blanche identique à `apparence.js`). Avec « Exécuter en tant que : Moi », ces propriétés sont celles du compte qui déploie : le choix est alors commun à tous les utilisateurs de l'app, et seul le cache de chaque appareil est individuel.
- **Contrôles** (scripts du skill, depuis `ktron-app/`) : `verifier-couleurs-en-dur.mjs app/` (0 signalement), `verifier-contrastes.mjs app/ui/couleurs.css` (AA sur les 7 palettes), `verifier-axes.mjs app/ui --js=app/js/apparence.js --html=app/index.src.html --serveur=src/Code.gs`, `detecter-look-ia.mjs app/`.

### Aide et visite guidée

- **« ? »** : petit bouton rond à côté de chaque titre et de chaque mesure clé (31 au total). Il ouvre une bulle qui explique en langage simple ce que l'on regarde, comment le lire et quoi faire. Fermeture : Échap, clic ailleurs ou ✕.
- **Visite guidée** : 13 étapes qui présentent l'app écran par écran, en encadrant chaque zone (Précédent / Suivant, flèches du clavier, Échap pour quitter). Proposée par un bandeau à la première ouverture, relançable à tout moment par le bouton « ? » de la barre haute.
- Les textes sont dans `app/js/aide.js` (objets `AIDE` et `ETAPES_VISITE`) : les modifier puis lancer `node build.mjs`.

## 3. Arborescence Drive

Au premier lancement, l'app crée (ou réutilise) le dossier **`KTRON_KCM_III_Parc`** dans *Mon Drive*. Pour utiliser un dossier existant : bouton **Connexion Google Drive** de la barre haute, champ **Autre dossier racine** (coller l'URL du dossier).

```
KTRON_KCM_III_Parc/
├── E01/ … E16/  (zone 1)         ← créés par « Créer les 28 dossiers Drive »
├── E21/ … E32/  (zone 2)
│   ├── Trace_20260314T091500_LWF.txt
│   ├── History_20260314T091500.txt
│   └── Traces/ Histories/ Screens/  (sous-dossiers optionnels, supportés)
├── _Audits/                         ← rapports JSON (bouton Rapport d'audit de la barre haute)
└── KTRON_Synthese_Parc              ← Google Sheet (cache des analyses + journal)
```

Noms de dossiers machines reconnus : `01`, `1`, `E01`, `T01`, `L01`, `Tube_01`, `Tube 01`, `Ligne 01`… (normalisés en `E01`).

La **Google Sheet de synthèse** contient quatre onglets :

| Écran | Contenu |
|---|---|
| `Fichiers` | une ligne par Trace analysée (période, % GRAV, bilan masse, R², arrêts, pics PERT…) |
| `Machines` | une ligne par machine : santé, score de priorité, constats, CalibCorr, alarmes 53/54, dérive de tare |
| `Audits` | journal des rapports d'audit (date, utilisateur, lien JSON) |
| `CatchTests` | CatchTests saisis dans l'écran Métrologie (date, machine, masse étalon, totalisateur, écart, durée, note, utilisateur) |

Ce cache évite de recharger les gros fichiers Trace : seules les machines dont les fichiers ont changé sont réanalysées.

---

## 4. Utilisation au quotidien

1. **Récupérer les exports** sur le KCM : `History_2026xxxx.txt`, `Trace_2026xxxx_LWF.txt` (clé USB, ou interface web du KCM : voir [Interfaces web des KCM](#interfaces-web-des-kcm)). **Au moins une fois par semaine** : sans l'option « Data Logging / Traceability Bundle » (page *About* du KCM), le contrôleur ne garde qu'environ 7 jours de traces. Le Synoptique affiche « À collecter » pour les machines dont le dernier fichier a plus de 7 jours.
2. **Glisser-déposer** les fichiers (ou un dossier, ou un `.zip`) n'importe où dans l'app.
3. Le panneau latéral **« Ranger N fichiers dans Google Drive »** propose une machine pour chaque fichier :
   - d'après le **nom de dossier** (`E07/…`, `Tube 07/…`) ;
   - sinon d'après le **n° de série KCM** (`SN:` dans l'en-tête de la Trace ou la ligne `HW:/SN:` du History), appris au premier dépôt ;
   - sinon la machine active (**encadrée en ambre : à vérifier**).
4. **Envoyer vers Drive et analyser** : les fichiers sont compressés (gzip), envoyés, rangés, et leur analyse est mise en cache.
   Un fichier déjà présent (contenu identique, comparé par **empreinte MD5**) n'est pas dupliqué ; s'il a le même nom mais un contenu différent, il est enregistré sous `nom__2.txt`.
   Un fichier reconnu par son contenu mais mal nommé (ex. `KCM07_20260105.txt`) est rangé dans `Traces/` ou `Histories/` pour rester bien classé.
5. Écran **Synoptique** → **Analyser le parc** : met à jour les machines modifiées et établit le **classement préventif** (Top priorités métrologie).

Écrans (menu latéral) :

| Écran | Contenu |
|---|---|
| Synoptique (parc) | synoptique 28 machines groupé par zone, classement préventif (score), FeedFactor inter-machines, remplissages et régulation par machine, perturbations croisées entre doseurs, comparatif métrologique |
| Diagnostic | plan d'intervention (actions des constats, sans doublon, critiques d'abord), constats experts (Trace active + History fusionnés), KPI, vue d'ensemble |
| Remplissages | trace affichée : remplissages par heure, durée, niveau au départ, retour à la consigne, précision 2σ, marge moteur P95 ; courbe et liste des cycles (« Voir » ouvre l'oscilloscope) ; perturbations classées (arrivée du produit, après remplissage, isolées, rythme régulier) |
| Oscilloscope | 4 voies synchronisées (sous-échantillonnage min/max par pixel : aucun pic perdu), zoom, curseur |
| Métrologie balance | 5 détecteurs, segments purs (R², bilan masse), fenêtres d'arrêt (σ, dérive), redémarrages, calibrations FF, courbe de tare, calculateur CatchTest |
| Journal | History fusionnés et dédoublonnés (ou fichier par fichier), filtres par type et recherche ; transitions détectées dans la Trace |
| Captures | captures d'écran du pupitre, chargées à la demande depuis Drive |

### Interfaces web des KCM

Chaque KCM-III a une page web sur le réseau de l'usine (ex. `http://192.168.x.x/dir.cgi#`).

- **Synoptique → Interfaces web des KCM** : une adresse par machine (`192.168.1.20` suffit, complété en `http://192.168.1.20/dir.cgi`). Sous Apps Script, les adresses sont communes à tous les utilisateurs et modifiables par les comptes Éditeur ; en mode local, elles restent sur l'appareil.
- Le bouton écran ↗ de la barre du haut (et le lien sous « Machine en cours ») ouvre l'interface de la machine affichée dans un nouvel onglet. Il ne fonctionne que depuis un poste branché sur le réseau des machines (ou en VPN).
- **Favori « Récupérer les fichiers KCM »** (même tiroir) : à glisser dans la barre de favoris. Lancé sur la page des fichiers du KCM, il reconnaît la machine (adresse enregistrée, sinon n° de série affiché sur la page), télécharge les derniers Trace / History sous la forme `E05__Trace_….txt`, que l'import range tout seul dans E05. Il a été testé sur une page simulée : le format réel de `dir.cgi` n'est pas documenté publiquement ; s'il ne trouve aucun fichier, il le dit.
- Pourquoi l'app ne lit pas directement les KCM : elle est servie en HTTPS par Google, le KCM en `http` sur le réseau local. Les navigateurs bloquent ce mélange (contenu mixte, accès au réseau local) et les serveurs Google ne voient pas les adresses `192.168.x.x`. La seule automatisation complète serait un petit agent sur un PC de l'usine (téléchargement planifié vers un dossier Google Drive Desktop), à valider avec l'informatique.

Recherche détaillée (conseils Coperion, fichiers à ajouter, détecteurs possibles) : [`docs/recherche-coperion.md`](docs/recherche-coperion.md).

### Affichage

Aucun défilement horizontal : un tableau trop large pour sa carte se resserre, puis passe en fiches empilées, selon la place réellement disponible (et non la seule largeur d'écran). La barre du haut passe sur deux lignes sur les écrans moyens. Contrôlé par `tests/ui-debordement.js` (7 vues, 6 machines, 7 largeurs de 390 à 1920 px, taille de texte normale et grande).

---

## 5. Algorithmes (résumé)

| Détecteur | Calcul | Seuil (spec) |
|---|---|---|
| **D1** Point dur / frottement (§ 6.4.5) | R² entre `NetWeight(t)` et ∫`DriveCommand` sur chaque segment pur (`DENA=1 & GRAV=1 & REFIL=0 & PERT=0`, ≥ 45 s, sans saut temporel) ; `CalibCorrLimit` du History | R² < 0,990 ou CalibCorr < 85 % |
| **D2** Bruit & dérive à l'arrêt | fenêtres `DENA=0 & REFIL=0` ≥ 10 s (2 s de stabilisation ignorées) : σ des résidus détendancés ; pente sur fenêtres ≥ 30 s | σ > 5 g ; \|pente\| > 20 g/min |
| **D3** Justesse SPAN & FeedFactor | alarmes 52, `InitialFeedFact = 0`, AveFF moyen vs dernier IFF, comparaison inter-machines (z-score robuste), CatchTest | écart > 10 % ; \|z\| > 2,5 ; CatchTest > 0,5 % / 1 % |
| **D4** Tare & sous-charge (§ 6.4.4) | historique `TareWeight` (sauts, dérive kg/30 j), alarmes 54, `NetWeight < 0` | saut ≥ 0,3 kg et ≥ 5 % ; dérive > 0,25 kg/30 j |
| **D4** Zéro après vidange | chaque vidange du History (`CommandStatus 2048 EMPTY FEEDER`, fin `StoppedBy 8`) est croisée avec la Trace : poids de la première fenêtre d'arrêt stable qui suit (trémie vide) ; écarts entre vidanges et évolution en kg/30 j | poids < -0,05 kg ; résidu > 0,5 kg ; saut ≥ 0,2 kg |
| **D2** Évolution à l'arrêt | σ et pente de toutes les fenêtres d'arrêt de toutes les traces de la machine : médiane du premier tiers de la période contre le dernier tiers (≥ 7 jours couverts) | hausse × 2 |
| **D3** CatchTest suivi | chaque CatchTest est enregistré (Google Sheet, onglet `CatchTests`, ou appareil en mode local) ; le dernier verdict alimente les constats et le classement | 0,5 % / 1 % |
| **D5** Fatigue / surcharges | épisodes `PertValue > 200 %` + alarmes 53 → score de classement préventif | - |
| **P1-P4** Process | DriveCommand moyen (< 15 % ou > 85 %), micro-arrêts et chute FF/AdaptGain à la reprise, taux GRAV, bilan ∫Massflow vs −ΔNetWeight | GRAV < 94 % / 80 % ; bilan > 1,8 % / 3 % |
| **R1** Remplissages | chaque passage `REFIL=1` : durée, poids avant / après ; « plein observé » = 90e centile des poids en fin de remplissage (la capacité de la trémie n'est pas dans la Trace) | durée médiane > 20 s / 40 s ; > 15 /h ; départ < 15 % du plein ; > 20 % de remplissages sous 85 % du plein |
| **R2** Après remplissage | temps pour revenir à ± 5 % de la consigne (max 120 s), écart de débit sur la minute suivante | retour médian > 30 s ; écart > 5 % |
| **R3** Fuite au remplissage | le poids remonte dans les 30 s qui suivent la fin du remplissage, vis en marche | > 0,05 kg et > 1 % de l'ajout, sur ≥ 30 % des remplissages |
| **P5** Précision 2σ | méthode Coperion : débit moyen / consigne sur fenêtres de 30 s de pesée pure (20 s de stabilisation après remplissage ou reprise, blocages exclus), 2σ des écarts | ≥ 30 fenêtres ; ± 2 % / 5 % (indicatif) |
| **P6** Marge moteur | 95e centile de `DriveCommand` en marche (hors blocages) | > 90 % / 97 % |
| **P7** Voûte / blocage | vis ≥ 80 %, débit < 20 % de la consigne, hors remplissage, pendant ≥ 20 s | 1 épisode |
| **P8** Encrassement | feed factor et commande moyens d'un fichier à l'autre (premier tiers contre dernier tiers, ≥ 7 jours) | FF −5 % avec commande en hausse |
| **P9** Perturbations | grille Coperion : arrivée du produit (normal), dans la minute après un remplissage, isolées ; rythme régulier si les intervalles varient de moins de 30 % | ≥ 30 % après remplissage ; rythme régulier |
| Perturbations croisées (parc) | le début de remplissage de A précède-t-il (≤ 60 s) les perturbations de B plus souvent que le hasard, sur ≥ 1 h de marche commune ? | ≥ 3 coïncidences, × 3 le hasard, ≥ 30 % des perturbations de B |

Les seuils marqués « spec » viennent du document de spécification ; les autres (tare, chute FF, micro-arrêt < 5 min…) sont des heuristiques réglables dans l'objet `TH` du script `ktron-core` (`index.html`).
**Toute modification d'un calcul doit incrémenter `ANALYSIS_VERSION`**, ce qui invalide le cache de la Google Sheet.

Comptage des alarmes : une occurrence = `PENDING ALARM` ou `NEW ALARM` ; un `NEW ALARM (TIMED)` est l'escalade d'un `PENDING` et n'est pas recompté.
Les horodatages KCM sont conservés tels quels (aucune conversion de fuseau horaire ni d'heure d'été).

---

## 6. Limites connues

- Taille d'envoi : un fichier compressé doit rester sous ~45 Mo en base64, soit environ 300 Mo de Trace brute. Une journée à 1 Hz fait environ 13 Mo bruts.
- Le mode local ne conserve rien après fermeture de l'onglet. Pour l'historique, utilisez le mode Drive.
- Remplissages : la Trace ne donne ni la capacité de la trémie ni les réglages de remplissage du KCM ; les niveaux sont exprimés en % du « plein observé ». Pour garder un démarrage rapide, chaque synthèse de fichier garde au plus 120 remplissages et 150 perturbations détaillés, tirés au hasard dans chaque tranche de la trace et pondérés : les compteurs sont calculés exactement sur la trace complète, l'échantillon ne sert qu'aux médianes ; les perturbations croisées portent sur les 72 dernières heures de données de chaque machine (horodatages compacts, plafond de garde de 1 500 événements) ; la vue Remplissages calcule sur tous les cycles de la trace affichée.
- Hasard de référence : P9 compare la part de perturbations « après remplissage » à la part du temps de marche couverte par ces fenêtres (écart binomial z ≥ 3) ; les perturbations croisées ne comptent que le temps de marche commun aux deux doseurs.
- Seuils de précision 2σ indicatifs : la fiche de performance du doseur (Coperion) fait foi.
- Navigateur récent requis : Chrome, Edge, Firefox ou Safari ≥ 16.4 (pour `CompressionStream`). Sans cette API, l'envoi se fait sans compression.

## 7. Tests

Moteur métier (Node, sans dépendance) :

```bash
node ktron-app/tests/core-tests.js
```

Simulation Apps Script complète (faux Drive / Sheets / Utilities en mémoire, `index.html` dans Chromium via Playwright) :

```bash
NODE_PATH=$(npm root -g) node ktron-app/tests/gas-e2e.js
```

```bash
NODE_PATH=$(npm root -g) node ktron-app/tests/gas-edge.js
```

Autres suites : `demo-cas.js` (chaque cas de démonstration déclenche le constat qu'il illustre, sans faux positif), `ui-liens-kcm.js` (adresses des KCM, favori sur un faux KCM), `ui-debordement.js` (aucun défilement horizontal), `gas-multiuser.js` et `ui-multiuser.js` (administrateurs, lecture seule, dossier non partagé), `gas-catchtest.js` (enregistrement des CatchTests), `api-mock-gas.js` (dépôt idempotent, contrôle d'accès), `ui-local.js`, `ui-gas.js` (scénarios d'interface, courses async), `ui-idcheck.js` (cohérence des identifiants DOM).
