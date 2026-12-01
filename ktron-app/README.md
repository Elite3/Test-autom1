# K-Tron KCM-III — Diagnostic Parc 28 Doseurs

Application web de diagnostic métrologique et process pour **28 doseurs gravimétriques à perte de poids** (contrôleurs **K-Tron KCM-III**, balances **K-SFT**).
Machines : **zone 1 = E01–E16**, **zone 2 = E21–E32** (les numéros 17 à 20 n'existent pas).

- **Mode Google Apps Script** : web app connectée à Google Drive. Les exports KCM (`Trace_*_LWF.txt`, `History_*.txt`, captures) sont déposés **au fil de l'eau** et rangés automatiquement dans le dossier Drive de la machine, puis l'app analyse l'ensemble du parc.
- **Mode local hors-ligne** : ouvrir `src/index.html` dans le navigateur, puis glisser-déposer des fichiers ou un dossier.

```
ktron-app/
├── src/                  ← fichiers à déployer dans Apps Script
│   ├── Code.gs           back-end (Drive, Google Sheet, audits)
│   ├── index.html        application (fichier unique : moteur KCM + interface)
│   └── appsscript.json   manifeste (scopes, web app)
├── samples/              exports randomisés issus de la spec (tests)
└── tests/                tests automatisés (moteur, simulation Apps Script)
```

---

## 1. Déploiement Google Apps Script

### Option A — Copier-coller (5 min)

1. Ouvrir <https://script.google.com> → **Nouveau projet**, le nommer « K-Tron Diag Parc ».
2. **Paramètres du projet** (roue dentée) → cocher **Afficher le fichier manifeste « appsscript.json »**.
3. Remplacer le contenu de `Code.gs` par `src/Code.gs`.
4. Remplacer le contenu de `appsscript.json` par `src/appsscript.json`.
5. **+ → HTML**, nommer le fichier **`index`** (sans extension), coller le contenu de `src/index.html`.
6. **Déployer → Nouveau déploiement → Application Web** :
   - *Exécuter en tant que* : **Moi** ;
   - *Qui a accès* : **Moi uniquement** (par défaut), ou **Tous les utilisateurs de \<domaine\>** si vous êtes sur Google Workspace et que l'équipe Maintenance/Métrologie doit l'utiliser.
7. Autoriser les accès demandés (Drive, Sheets, adresse e-mail), puis ouvrir l'URL `/exec`.

> Après toute modification du code : **Déployer → Gérer les déploiements → ✏️ → Version : Nouvelle version**. L'URL `/dev` (bouton *Tester les déploiements*) reflète toujours le dernier code enregistré.

### Option B — `clasp` (ligne de commande)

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

### Accès « Exécuter en tant que : Moi »

Tous les fichiers sont écrits dans le Drive **du compte qui déploie**, ce qui donne une base de données de parc unique et partagée. Les utilisateurs n'ont pas besoin d'accès direct au dossier Drive.
Pour que chacun utilise son propre Drive, passer `executeAs` à `USER_ACCESSING` dans `appsscript.json` (chaque utilisateur aura alors son propre dossier racine).

---

## 2. Arborescence Drive

Au premier lancement, l'app crée (ou réutilise) le dossier **`KTRON_KCM_III_Parc`** dans *Mon Drive*. Pour utiliser un dossier existant : **⚙️ Drive → Changer de dossier racine** (coller l'URL du dossier).

```
KTRON_KCM_III_Parc/
├── E01/ … E16/  (zone 1)         ← créés par « 📁 Créer les 28 dossiers »
├── E21/ … E32/  (zone 2)
│   ├── Trace_20260314T091500_LWF.txt
│   ├── History_20260314T091500.txt
│   └── Traces/ Histories/ Screens/  (sous-dossiers optionnels, supportés)
├── _Audits/                         ← rapports JSON (bouton « 💾 Rapport d'audit »)
└── KTRON_Synthese_Parc              ← Google Sheet (cache des analyses + journal)
```

Noms de dossiers machines reconnus : `01`, `1`, `E01`, `T01`, `L01`, `Tube_01`, `Tube 01`, `Ligne 01`… (normalisés en `E01`).

La **Google Sheet de synthèse** contient trois onglets :

| Onglet | Contenu |
|---|---|
| `Fichiers` | une ligne par Trace analysée (période, % GRAV, bilan masse, R², arrêts, pics PERT…) |
| `Machines` | une ligne par machine : santé, score de priorité, constats, CalibCorr, alarmes 53/54, dérive de tare |
| `Audits` | journal des rapports d'audit (date, utilisateur, lien JSON) |

Ce cache évite de recharger les gros fichiers Trace : seules les machines dont les fichiers ont changé sont réanalysées.

---

## 3. Utilisation au quotidien

1. **Récupérer les exports** sur le KCM : `History_2026xxxx.txt`, `Trace_2026xxxx_LWF.txt`.
2. **Glisser-déposer** les fichiers (ou un dossier, ou un `.zip`) n'importe où dans l'app.
3. Le fenêtre **« Ranger N fichier(s) dans Google Drive »** propose une machine pour chaque fichier :
   - d'après le **nom de dossier** (`E07/…`, `Tube 07/…`) ;
   - sinon d'après le **n° de série KCM** (`SN:` dans l'en-tête de la Trace ou la ligne `HW:/SN:` du History), appris au premier dépôt ;
   - sinon la machine active (**bordure orange = à vérifier**).
4. **☁️ Envoyer vers Drive & analyser** : les fichiers sont compressés (gzip), envoyés, rangés, et leur analyse est mise en cache.
   Un fichier déjà présent (contenu identique, comparé par **empreinte MD5**) n'est pas dupliqué ; s'il a le même nom mais un contenu différent, il est enregistré sous `nom__2.txt`.
   Un fichier reconnu par son contenu mais mal nommé (ex. `KCM07_20260105.txt`) est rangé dans `Traces/` ou `Histories/` pour rester bien classé.
5. Onglet **🏭 Parc** → **🔬 Analyser le parc** : met à jour les machines modifiées et établit le **classement préventif** (Top priorités métrologie).

Fonctions clés par onglet :

| Onglet | Contenu |
|---|---|
| 🏭 Parc | synoptique 28 machines groupé par zone, classement préventif (score), FeedFactor inter-machines, comparatif métrologique |
| 🩺 Diag | constats experts (Trace active + History fusionnés), KPI, vue d'ensemble |
| 📈 Oscilloscope | 4 voies synchronisées (sous-échantillonnage min/max par pixel : aucun pic perdu), zoom, curseur |
| ⚖️ Métrologie | 5 détecteurs, segments purs (R², bilan masse), fenêtres d'arrêt (σ, dérive), redémarrages, calibrations FF, courbe de tare, calculateur CatchTest |
| 📋 Journal | History fusionnés et dédoublonnés (ou fichier par fichier), filtres par type et recherche ; transitions détectées dans la Trace |
| 🖼️ Screens | captures (chargées à la demande depuis Drive), icônes KCM |

---

## 4. Algorithmes (résumé)

| Détecteur | Calcul | Seuil (spec) |
|---|---|---|
| **D1** Point dur / frottement (§ 6.4.5) | R² entre `NetWeight(t)` et ∫`DriveCommand` sur chaque segment pur (`DENA=1 & GRAV=1 & REFIL=0 & PERT=0`, ≥ 45 s, sans saut temporel) ; `CalibCorrLimit` du History | R² < 0,990 ou CalibCorr < 85 % |
| **D2** Bruit & dérive à l'arrêt | fenêtres `DENA=0 & REFIL=0` ≥ 10 s (2 s de stabilisation ignorées) : σ des résidus détendancés ; pente sur fenêtres ≥ 30 s | σ > 5 g ; \|pente\| > 20 g/min |
| **D3** Justesse SPAN & FeedFactor | alarmes 52, `InitialFeedFact = 0`, AveFF moyen vs dernier IFF, comparaison inter-machines (z-score robuste), CatchTest | écart > 10 % ; \|z\| > 2,5 ; CatchTest > 0,5 % / 1 % |
| **D4** Tare & sous-charge (§ 6.4.4) | historique `TareWeight` (sauts, dérive kg/30 j), alarmes 54, `NetWeight < 0` | saut ≥ 0,3 kg et ≥ 5 % ; dérive > 0,25 kg/30 j |
| **D5** Fatigue / surcharges | épisodes `PertValue > 200 %` + alarmes 53 → score de classement préventif | — |
| **P1–P4** Process | DriveCommand moyen (< 15 % ou > 85 %), micro-arrêts et chute FF/AdaptGain à la reprise, taux GRAV, bilan ∫Massflow vs −ΔNetWeight | GRAV < 94 % / 80 % ; bilan > 1,8 % / 3 % |

Les seuils marqués « spec » viennent du document de spécification ; les autres (tare, chute FF, micro-arrêt < 5 min…) sont des heuristiques réglables dans l'objet `TH` du script `ktron-core` (`index.html`).
**Toute modification d'un calcul doit incrémenter `ANALYSIS_VERSION`**, ce qui invalide le cache de la Google Sheet.

Comptage des alarmes : une occurrence = `PENDING ALARM` ou `NEW ALARM` ; un `NEW ALARM (TIMED)` est l'escalade d'un `PENDING` et n'est pas recompté.
Les horodatages KCM sont conservés tels quels (aucune conversion de fuseau horaire ni d'heure d'été).

---

## 5. Limites connues

- Taille d'envoi : un fichier compressé doit rester sous ~45 Mo en base64, soit environ 300 Mo de Trace brute. Une journée à 1 Hz fait environ 13 Mo bruts.
- Les **icônes** personnalisées (ZIP) restent locales au navigateur : elles ne sont pas envoyées sur Drive.
- Le mode local ne conserve rien après fermeture de l'onglet. Pour l'historique, utilisez le mode Drive.
- Navigateur récent requis : Chrome, Edge, Firefox ou Safari ≥ 16.4 (pour `CompressionStream`). Sans cette API, l'envoi se fait sans compression.

## 6. Tests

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

Autres suites : `api-mock-gas.js` (dépôt idempotent, contrôle d'accès), `ui-local.js`, `ui-gas.js` (scénarios d'interface, courses async), `ui-idcheck.js` (cohérence des identifiants DOM).
