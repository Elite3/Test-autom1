# Audit de dette technique — AutoPilot v19 (671712f)

> Périmètre : contenu du zip `17720812-AutoPilot-v19.zip`. Le code dézippé n'est **pas** versionné ici (code privé) : dézipper localement pour relancer les mesures.
> Méthode : analyse statique. Les 9 fichiers `Serveur_N.gs` ont été redécoupés en leurs 48 fichiers d'origine (marqueurs `/*@@FICHIER:…@@`), puis on a cherché les fonctions dupliquées et les tailles de fichiers, et lu le code clé (Routeur, Navigation, enveloppes `M_*`).
> Les mesures se relancent avec `python3 -I audit/outils/mesures.py <dossier-du-zip-dézippé>`. Tu pourras comparer avec la v20 et les suivantes.

---

## 1. Verdict en 30 secondes

**Ton intuition est juste, mais la cause est plus précise que « une fusion mal restructurée ».** La fusion n'est **pas une refonte**. C'est un **emballage**. Les 8 apps d'origine sont embarquées **entières** dans des bacs à sable, avec un `Proxy` sur `globalThis` et de faux `PropertiesService`, `HtmlService`, `CacheService`, `LockService`, `ScriptApp` et `DriveApp`. La « méga-app » (coquille, référentiel commun, écrans fusionnés) est construite **par-dessus**.

C'est un schéma *strangler fig* (remplacer l'ancien morceau par morceau) appliqué avec discipline : build reproductible, empreintes, diagnostics, dry-run par défaut. Mais il est **bloqué au milieu du gué**. Tu paies donc **les deux systèmes à la fois** : l'ancien (8 apps, leurs bibliothèques, leurs interfaces) et le nouveau (référentiel, coquille), plus **la couche de couture** qui synchronise les deux (miroir, double écriture, ancres, adaptateurs).

| Gravité | Nombre | Thèmes |
|---|---|---|
| 🔴 Critique | 2 | Deux sources de vérité (double écriture) ; fusion = emballage |
| 🟠 Élevée | 3 | Bibliothèque copiée 5 fois ; fichiers « fourre-tout » ; 3 kits d'interface en parallèle |
| 🟡 Moyenne | 4 | Code de migration laissé en production ; commentaires-journal devenus faux ; déploiement manuel en double ; routeur `api()` en liste noire |

---

## 2. Chiffres clés

| Mesure | Valeur |
|---|---|
| Fichiers / lignes / poids | 94 fichiers · **233 910 lignes** · **18,1 Mo** |
| Code serveur Bureau (5 `Serveur_N.gs`) | ≈ 57 000 lignes · 4,2 Mo |
| Code serveur Terrain (4 `Serveur_N.gs`) | ≈ 40 000 lignes · 3,1 Mo |
| Fichiers identiques à l'octet entre Bureau et Terrain | 8 (`Coque`, `QrLib`, `Adaptateur*`, `EcransDifferes`, `Confirmations`) |
| Fichiers serveur d'origine communs Bureau/Terrain | 40, dont **37 identiques** (hors ligne de métadonnées) |
| Fonctions serveur (Bureau + `M_AT`) | 3 957 |
| **Lignes serveur redondantes** (corps identiques, ≥ 4 lignes) | **≈ 9 200** (177 groupes) |
| **Lignes HTML/JS redondantes** | **≈ 2 900** (73 groupes) |
| Fonctions d'éditeur `DIAG_*` / `APPLIQUER_*` | **131** |
| Interrupteurs dans `Confirmations.gs` | 43 |
| Propriétés de script `MEGA:*` (drapeaux d'état ou de migration) | ≈ 40 |
| Part commentaires + chaînes (en caractères) | 35 à 52 % selon le fichier |
| Documents de plan `_audit/*.md` cités dans le code | 46 (absents du zip) |
| `catch {}` vides | 29 |

### Les plus gros fichiers d'origine

| Fichier | Lignes | Nature |
|---|---|---|
| `M_AT.gs` (AutoTerrain) | 14 207 | App d'origine embarquée |
| `M_PIO.gs` (PLC IO Lite) | 12 225 | App d'origine embarquée |
| `Navigation.gs` | 6 821 | **Un seul objet `NAV_`** : une fonction auto-exécutée de 6 600 lignes, 408 fonctions |
| `M_AA.gs` / `M_AP.gs` / `M_AC.gs` | 5 848 / 5 801 / 4 472 | Apps d'origine embarquées |
| `Vision.gs` | 3 370 | Adaptateurs app ↔ référentiel |
| `Routeur.gs` | 1 661 | `MODULES_()` à elle seule ≈ 1 400 lignes |

---

## 3. Architecture constatée

```
            ┌──────────── Coque.html (coquille, 307 Ko, identique Bureau/Terrain) ────────────┐
            │  écrans fusionnés FX_*.html     │  pages d'origine des modules + Adaptateur*.html │
            └───────────────┬─────────────────┴──────────────┬──────────────────────────────────┘
                            │ google.script.run                │ apiPage(module) → doGet du module, découpé en morceaux de 500 Ko
                            ▼                                  ▼
  Routeur.gs : api(module, fn, args) ─► M_<MOD>_()  = fermeture paresseuse contenant l'APP D'ORIGINE ENTIÈRE
                                         ├─ MONDE_<MOD>  : Proxy sur globalThis
                                         ├─ PROPS_/HTML_/CACHE_/VERROU_/SCRIPT_/DRIVE_ : services Google simulés
                                         └─ sa propre copie de AFFAIRE_ + COLLAGE_ + EXPORT_ (≈ 2 500 lignes)
                            │
                            ▼ crochets « miroir » (double écriture, R5→R12)
  Navigation.gs (NAV_) ◄──► Vision.gs (versApp / depuisApp) ◄──► Referentiel.gs (référentiel commun)
                            ▲
                 bascule B5 (MEGA:B5_*) : « le référentiel devient la source, le fichier de l'app devient une ancre »
                 → ÉTEINTE par défaut (Confirmations.gs : MEGA_B5 = { pio:'', ap:'', aa:'', ac:'', ra:'', at:'' })
```

---

## 4. Constats détaillés

### 🔴 C1 — Deux sources de vérité : la migration des données est à moitié faite

- Chaque geste fait dans un module (créer une affaire, corriger un automate, modifier des E/S…) écrit **dans le fichier de l'app d'origine**, puis un crochet **« miroir »** le recopie dans le référentiel commun. Le mot « miroir » revient 224 fois dans `Navigation.gs` (`NAV_.refleterCorrection`, `miroirEs`, `planEquipements`…).
- La bascule vers une source unique (lots B5) existe. `B5_DISPONIBLES` liste les 6 modules. Mais elle est **éteinte par défaut** : `MEGA_B5` est vide pour tous.
- Conséquences :
  - les données peuvent diverger. La preuve : il existe des outils pour les réparer, comme `DIAG/APPLIQUER_MEGA_RESYNC` (« fichier différent »), `MEGA_RA_DOUBLONS` (« objets en double depuis la bascule ») et `MEGA_RETRAITS` ;
  - chaque nouvelle fonction doit être écrite **trois fois** : dans l'app, dans l'adaptateur `Vision`, et dans le miroir ou l'ancre de `NAV_` ;
  - la complexité de `NAV_` vient surtout de cette cohabitation.
- **C'est la dette n° 1.** Tant que la bascule n'est pas finie et le miroir supprimé, toute refonte se fait sur un sol mouvant.

### 🔴 C2 — La fusion est un emballage, pas une refonte

- Chaque app d'origine (`M_AA`, `M_AC`, `M_AP`, `M_AS`, `M_CA`, `M_PIO`, `M_RA`, `M_AT`) est générée « depuis `<App>/src` : NE JAMAIS ÉDITER À LA MAIN ». Le code d'origine est **copié intact** dans une fermeture `(function (globalThis, PropertiesService, HtmlService, ScriptApp, CacheService, LockService) {…})`.
- Chaque module garde ses restes d'app autonome : `doGet` (9 définitions dans le projet), `include`, `verifierFichiers` (7), sa charte, son interface et son préfixe de propriétés (`PROPS_('AA')` → clés `AA:…`, plus un magasin Drive `_mega/etat-aa.json` pour les grosses valeurs).
- `Routeur.gs` doit **simuler** une partie de l'API Google : `PROPS_` seul fait ≈ 200 lignes, avec garde propriétaire, magasin Drive, cache et verrou. Tout appel d'API Google que la simulation ne gère pas déclenche « non simulée par la méga-app ». Chaque évolution d'un module peut donc casser la simulation.
- **Coût d'exécution (à mesurer)** : Apps Script lit tous les fichiers du projet à chaque exécution, soit ≈ 4,2 Mo de JS côté Bureau. Le premier appel à un module exécute aussi tout le haut de son code (12 000 lignes pour PIO).

### 🟠 C3 — La bibliothèque « affaire » est copiée 5 fois, à l'octet près

| Bloc | Lignes | Présent à l'identique dans |
|---|---|---|
| `AFFAIRE_` (dossiers, fiches, imports, précisions, raccourcis, bibliothèques) | 2 060 | M_AA, M_AC, M_AP, M_PIO, M_AT |
| `COLLAGE_` (vérification du copier-coller) | 262 | idem |
| `EXPORT_` | 197 | idem |

- Cela fait ≈ **10 000 lignes redondantes** pour ces trois blocs seuls. C'est l'essentiel des 9 200 lignes mesurées côté Bureau, plus M_AT côté Terrain.
- Chaque copie a **son propre état**. Le code dit lui-même : *« `AUTOPILOT_IMPORTS_ID` : ID d'imports.json, **propre à chaque app** »*. On a donc 5 mémoires d'import, 5 fichiers de précisions, 5 logiques de raccourcis.
- La coquille a en plus sa propre gestion des affaires (`NAV_`, `REFERENTIEL_`). Cela fait **6 implémentations du concept « affaire »**.
- **Gain rapide, risque faible** : les copies sont identiques à l'octet. Le build peut n'en garder qu'une et l'injecter dans chaque fermeture.

### 🟠 C4 — Des fichiers « fourre-tout »

- `NAV_` regroupe la navigation, la création et la correction d'affaires, de projets et d'automates, le miroir, la bascule B5 et les ancres, les retraits, l'export au format d'origine, la resynchronisation, les doublons RA, les copies internes, et 15 commandes `DIAG_`/`APPLIQUER_`.
- `Routeur.gs` mélange le routage, la simulation des services Google, l'interrupteur des écrans fusionnés, `DIAG_MEGA`, les sources de contrats et une configuration `MODULES_()` d'environ 1 400 lignes.
- À découper **après** C1 : une fois la bascule finie, une bonne partie de `NAV_` (miroir, resync, ancres) disparaît.

### 🟠 C5 — Côté navigateur : trois kits d'interface en parallèle et beaucoup de « coutures »

1. **Kit de la coquille** (`tableau`, `modale`, `toast`, `bouton`, `clavier`, `filtrer`, `carte`, `pastille`, `focusables`, `sansAccents`…) **recopié dans 10 fichiers** : `Coque.html` et les 9 écrans `FX_*.html`.
2. **Kit « navigation affaire »** (`apercu`, `code`, `refus`, `lireNom`, `ficheHtml`, `jourParis`, `csvCellule`, `envoyer`, `donnees`…) **recopié dans 5 modules** : AA, AC, AP, AT, PIO.
3. **L'interface d'origine** de chaque app, avec sa charte : 54 blocs `<style>`, **307 variables CSS différentes**, et des noms concurrents comme `--bg`, `--border` et le Tailwind compilé (`--tw-*`).

Couche de couture : `Adaptateur`, `AdaptateurClic`, `AdaptateurCatalogue`, `AdaptateurCatalogueRa`, `AdaptateurFusion` et `EcransDifferes`. Ces scripts s'injectent dans des pages qui ne les connaissent pas. Ils sont fragiles : tout changement du DOM d'un module peut les casser sans erreur visible.

Bibliothèques embarquées : `RA_Lib_Three.html` (three.js, 600 Ko) et `RA_Lib_Styles.html` (polices + CSS, 345 Ko). C'est acceptable en Apps Script, mais leur version n'est pas tracée.

### 🟡 C6 — Le code de migration ponctuelle reste en production

- 131 fonctions `DIAG_*`/`APPLIQUER_*`, 43 interrupteurs dans `Confirmations.gs`, environ 40 drapeaux `MEGA:*` : `B5_*_ANCRES`, `RA_GEL`, `RA_ATTENTE`, `AA_INCHANGE`, `COPIEDE`…
- `Import.gs`, `Conversion.gs`, `Reprise.gs` (≈ 3 900 lignes) servent à la migration ponctuelle des données des apps séparées. `Exemple.gs` fait 300 lignes.
- Les `verifierFichiers` et `COLLAGE_` de chaque module servaient au copier-coller des apps séparées. Dans la méga-app, `api()` les bloque (liste `EDITEUR_<MOD>`). **Probablement du code mort**, à confirmer par une recherche dans les sources.
- Chaque drapeau multiplie les chemins possibles : une combinaison B5 × FUSION × MIROIR × module jamais testée finira par arriver chez un utilisateur.

### 🟡 C7 — Les commentaires sont devenus un journal de chantier, et ils sont déjà faux

- 35 à 52 % des caractères sont des commentaires ou des chaînes. Ils citent des numéros de lot (`R5-3`, `B5-Z-FIN-d`, `R-fix49`, `M10h`…) et 46 plans `_audit/*.md` **absents du zip**.
- **Contradiction relevée** :
  - `Navigation.gs` (doc de `DIAG_MEGA_B5`) dit : *« B5-1 : aucun module n'est encore basculable »* ;
  - `Confirmations.gs` dit : *« pio et ap sont disponibles […] les autres : refus »* ;
  - le code dit : `B5_DISPONIBLES = ['pio','ap','aa','ac','ra','at']`.
- Les commentaires racontent **l'historique**, au lieu du **pourquoi actuel**. L'historique a sa place dans git et dans un journal de modifications.

### 🟡 C8 — Déploiement manuel, en double, et sources hors du zip

- Chaque mise à jour demande de copier-coller 9 fichiers d'environ 1 Mo et de glisser 81 HTML dans 2 dossiers Drive, sur **2 projets Apps Script** (Bureau et Terrain) qui partagent 37 fichiers identiques. Une correction de la coquille doit donc être déployée deux fois. Un collage incomplet est détecté par `DIAG_MEGA`, mais seulement après coup.
- Le zip est une **sortie de build**. La vraie source (`_dev/mega/build.js`, `MegaApp/src`, `_suite/`, les dépôts des 8 apps, `appsscript.json`) n'y est pas. On ne voit **aucun test**.

### 🟡 C9 — Le routeur `api()` filtre par liste noire

`api(module, fn, args)` sert **toute** fonction exportée d'un module, sauf les noms qui finissent par `_`, ceux qui commencent par `DIAG_`, `APPLIQUER_` ou `CONFIRMER_`, et ceux de la liste `EDITEUR_<MOD>`. Toute nouvelle fonction publique d'une app d'origine devient donc **appelable depuis le navigateur sans que personne l'ait décidé**.
À compléter : `setXFrameOptionsMode(ALLOWALL)` (9 occurrences, page intégrable par n'importe quel site), 29 `catch {}` vides, et des droits d'accès qui dépendent du déploiement (`appsscript.json` absent du zip, donc non vérifiable).

---

## 5. Ce qui est bien fait (à garder)

- Build **reproductible** : empreintes par fichier (`MEGA_VERSIONS_`, `MEGA_CIBLE_`), et `DIAG_MEGA` vérifie le collage.
- **Une seule source pour Bureau et Terrain** : les 37 fichiers communs sont identiques, la divergence est maîtrisée.
- **Prudence** sur les écritures : dry-run par défaut, `CONFIRMER_… = 'OUI'`, verrous (`LockService` : 71 appels), garde propriétaire sur les clés communes, retour arrière prévu (B5 « éteint », export au format d'origine).
- Les modules sont **isolés** : préfixes de propriétés et un `globalThis` par module, donc pas de collision de noms entre apps.

La base est **saine et défensive**. Le problème est la **durée du régime transitoire**, pas la qualité ligne à ligne.

---

## 6. Plan de remédiation (par ordre de priorité)

| # | Action | Résout | Risque | Gain |
|---|---|---|---|---|
| 0 | **Mettre les vraies sources dans git** (`_dev`, `MegaApp/src`, `_suite`, les 8 apps, `appsscript.json`) + `clasp push` pour les 2 projets + CI qui lance le build et `mesures.py` | C8 | Faible | Traçabilité, fin du copier-coller |
| 1 | **Finir la bascule B5 module par module** (PIO → AP → RA → AA → AC → AT), puis **supprimer le miroir**, `RESYNC`, `RA_DOUBLONS` et les drapeaux B5 | C1, C6, C4 | **Élevé** (données) : faire `DIAG_MEGA_B5` et un export au format d'origine avant chaque module | Énorme : une seule source de vérité |
| 2 | **N'avoir qu'une copie de `AFFAIRE_`/`COLLAGE_`/`EXPORT_`** : un fichier partagé, injecté en paramètre de chaque fermeture `M_*`. Fusionner les mémoires d'import ensuite | C3 | Faible (copies identiques) | ≈ −10 000 lignes |
| 3 | **Passer `api()` en liste blanche** : `MODULES_().<mod>.api = [...]` explicite | C9 | Faible | Sécurité, surface d'appel connue |
| 4 | **Un seul kit d'interface** : sortir le kit de la coquille dans un `Ui.html` partagé, utilisé par les `FX_*` et les pages des modules ; un seul jeu de variables CSS | C5 | Moyen | ≈ −3 000 lignes, interface cohérente |
| 5 | **Retirer, module par module, les restes d'app autonome** (`doGet`, `include`, `verifierFichiers`, charte propre, `COLLAGE_`) au fur et à mesure que les écrans `FX_*` remplacent les pages d'origine ; supprimer ensuite les `Adaptateur*` devenus inutiles | C2, C5, C6 | Moyen | Fin de la simulation des services Google |
| 6 | **Découper `NAV_` et `Routeur.gs`** par domaine (affaires, projets, automates, réseau, services simulés, diagnostics) **après l'étape 1** | C4 | Faible | Lisibilité |
| 7 | **Hygiène** : commentaires « pourquoi » seulement, historique dans `CHANGELOG.md`, purge des `DIAG_`/`APPLIQUER_` de migration terminée, `catch {}` vides journalisés | C6, C7 | Faible | Maintenabilité |

**Règle à adopter dès maintenant** : *aucune nouvelle fonction dans une app d'origine `M_*`*. Toute évolution va dans la couche commune (référentiel, écrans `FX_*`), sinon la dette continue de grossir.

### Indicateurs à suivre à chaque version (`mesures.py`)

| Indicateur | v19 | Cible |
|---|---|---|
| Lignes serveur redondantes | ≈ 9 200 | < 500 |
| Lignes HTML redondantes | ≈ 2 900 | < 300 |
| `DIAG_*` + `APPLIQUER_*` | 131 | < 30 |
| Drapeaux `MEGA:*` | ≈ 40 | < 10 |
| Modules basculés B5 | 0 (par défaut) | 6 |
| `Navigation.gs` | 6 821 l | < 2 000 l, découpé |

---

## 7. Limites de cet audit

- Analyse **statique** de la sortie de build uniquement : pas d'exécution, pas de mesure de performance réelle, sources et plans `_audit/*.md` absents.
- La détection des fonctions dupliquées ne repère que les copies **exactes** (espaces ignorés). Les quasi-copies ne sont pas comptées, donc les chiffres sont des **minimums**. L'analyseur ignore les regex littérales : quelques longueurs de fonctions peuvent être fausses (elles n'ont pas été utilisées ici).
- « Code mort » (C6) signifie *non atteignable par `api()`*. Il faut le confirmer par une recherche dans les sources avant de supprimer quoi que ce soit.
