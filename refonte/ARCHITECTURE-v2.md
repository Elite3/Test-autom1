# AutoPilot v2 — Architecture cible (refonte de zéro)

> Statut : **proposition à valider**. Elle découle de l'audit v19 (`audit/AUDIT-DETTE-TECHNIQUE-v19.md`).
> La v19 est le **prototype** : on n'en reprend pas le code, on en reprend **les réponses**. Ces réponses sont le modèle de données du référentiel commun, les règles métier, les écrans qui fonctionnent, et le principe des pages hébergées sur Drive.
> Le cahier de recette, c'est-à-dire la liste exhaustive des fonctionnalités à conserver, est dans `refonte/inventaire/`.

---

## 1. Principes non négociables

| # | Principe | Ce qu'il élimine (dettes v19) |
|---|---|---|
| P1 | **Une seule source de vérité** : le référentiel de l'affaire. Plus de fichiers par app, plus de miroir. | Double écriture, B5, ancres, resync |
| P2 | **Organisation par domaine métier**, pas par ancienne app. Une fonctionnalité existe une seule fois. | 6 implémentations du concept « affaire », bibliothèque copiée 5 fois |
| P3 | **Un seul kit d'interface** et des thèmes faits de jetons. Aucun composant ne fixe une couleur ou une taille en dur. | 3 kits d'interface, 307 variables CSS, adaptateurs injectés |
| P4 | **Serveur fin, client riche** : le serveur garde, protège et produit les documents. Les calculs sont du JS pur, testable, exécuté dans le navigateur. | Fichiers serveur de 14 000 lignes, simulation des services Google |
| P5 | **Mise à jour par Drive** : l'interface et les modules sont des fichiers dans un dossier Drive versionné. Le serveur change rarement. | Copier-coller de 9 fichiers d'environ 1 Mo, deux projets à recoller |
| P6 | **API en liste blanche**, déclarée par domaine | `api()` en liste noire |
| P7 | **Code testé, sources dans git, livraison par script** | Aucun test visible, zip = sortie de build |
| P8 | **Commentaires « pourquoi »** ; l'historique va dans git et dans `CHANGELOG.md` | Commentaires-journal (40 % du code) devenus faux |

---

## 2. Vue d'ensemble

```
 Navigateur (ordinateur / mobile terrain)
 ┌────────────────────────────────────────────────────────────────────┐
 │  Coquille v2 (shell)                                               │
 │   ├─ ui/   kit unique : jetons + thèmes + composants (Tableau,     │
 │   │        Modale, Toast, Fiche, Formulaire, Carte d'état, Arbre…) │
 │   ├─ noyau-client/  store, routeur (#vue), appels serveur typés,   │
 │   │        cache, file d'attente hors-ligne (terrain)              │
 │   └─ domaines/  chargés à la demande depuis Drive                  │
 │        affaires · automates-materiel · es · process · reseau ·     │
 │        essais-controle · terrain · carte-bilan · catalogue ·       │
 │        documents · outils-terrain                                  │
 └──────────────▲─────────────────────────────────────────────────────┘
                │ google.script.run → rpc(domaine, action, données, rev)
 ┌──────────────┴─────────────────────────────────────────────────────┐
 │  Serveur Apps Script v2 (stable, ≈ 3 000 à 5 000 lignes visées)    │
 │   Entree.gs     doGet : sert la coquille, lit le manifeste Drive    │
 │   Rpc.gs        point d'entrée unique + LISTE BLANCHE par domaine   │
 │   Droits.gs     rôles (propriétaire, bureau, terrain, lecture)      │
 │   Referentiel.gs lecture / écriture d'une affaire : révision +      │
 │                 verrou + journal (une seule implémentation)         │
 │   Drive.gs      arborescence, pièces jointes, photos, archives      │
 │   Documents.gs  PDF / Sheets / CSV produits à partir de gabarits    │
 │   Pages.gs      lecture du manifeste et des fichiers Drive (cache)  │
 │   Admin.gs      diagnostic unique, installation neuve               │
 └──────────────▲─────────────────────────────────────────────────────┘
                │
 Drive  AutoPilot/
   ├─ Affaires/<code>/referentiel.json   ← LA source de vérité
   ├─ Affaires/<code>/Documents, Photos, Exports
   ├─ Bibliotheques/  (catalogue matériel commun, gabarits)
   ├─ Archives/
   └─ _app/v2.3.0/  manifest.json + coquille, ui, domaines (HTML/JS/CSS)
                    ← mise à jour = déposer un nouveau dossier de version
```

---

## 3. Mise à jour par Drive (P5)

**Reprise de l'idée v19 (`pages-drive`), poussée jusqu'au bout.**

1. Le dossier Drive `_app/` contient un sous-dossier par version (`v2.3.0/`) et un fichier `courante.json` qui indique la version active.
2. Chaque version a un `manifest.json` : la liste des fichiers, l'empreinte SHA-256 de chacun, la version minimale du serveur requise, et les domaines avec leurs dépendances.
3. `doGet` lit `courante.json`, puis le manifeste, et sert la coquille. La coquille charge ensuite les domaines **à la demande**, ce qui évite le découpage en morceaux de 500 Ko de la v19. Le contenu est mis en cache (`CacheService`) avec l'empreinte comme clé.
4. **Mettre à jour = déposer le dossier `v2.x.y/`, puis changer `courante.json`.** Il n'y a ni redéploiement ni copier-coller.
5. **Revenir en arrière = remettre l'ancienne version dans `courante.json`.** Les anciennes versions restent sur Drive.
6. Le diagnostic vérifie les empreintes. Un fichier modifié à la main ou incomplet est **refusé**, au lieu d'être servi silencieusement.

### Et le code serveur ?

| Option | Mise à jour serveur | Avantages | Risques | Avis |
|---|---|---|---|---|
| **A. Serveur fin + `clasp`** | Rare : une commande `clasp push` (ou un bouton de CI), plus de copier-coller | Sûr, simple, rapide | Il faut quand même publier une nouvelle version du déploiement de temps en temps | **Recommandé** |
| B. Serveur chargé depuis Drive (`new Function`) | Comme les pages : déposer sur Drive | Toutes les mises à jour se font par Drive | Quiconque peut écrire dans `_app/` exécute du code avec les droits du propriétaire ; débogage difficile ; chaque appel est plus lent | Seulement si `_app/` est réservé au propriétaire **et** que les empreintes du manifeste sont contrôlées |

Avec le principe P4 (calculs côté client), **plus de 90 % des évolutions sont des fichiers Drive**. Le serveur ne change que pour une nouvelle action d'écriture ou un nouveau type de document.

Étape suivante possible : une action « Mettre à jour » dans l'admin, qui récupère elle-même la dernière version publiée (release GitHub) et la dépose dans `_app/`.

---

## 4. Données (P1)

- **Reprise du contrat v19 `referentiel-v1`** : entités affaire, projet, ligne, automate, station, E/S, équipement, réseau, VLAN, rack… avec des identifiants préfixés (`aut-`, `prj-`, `lig-`, `vl-`, `rk-`…). C'est la partie la plus aboutie du prototype. Elle sera documentée précisément dans `inventaire/SOCLE-MegaApp.md`, section 4, puis figée dans `refonte/contrats/referentiel-v2.md`.
- **Un fichier `referentiel.json` par affaire**, avec une révision (`rev`). Chaque écriture se fait sous verrou avec contrôle de la révision lue : si elle a changé, l'écriture est refusée et l'utilisateur est prévenu, sans écrasement silencieux.
- **Les écritures sont des opérations nommées** (`es.ajouter`, `essai.valider`, `automate.deplacer`…). Elles sont validées par un schéma partagé client/serveur et notées dans un journal par affaire (qui, quand, quoi, avant → après).
- Les préférences utilisateur (thème, densité, dernières affaires) vont dans `UserProperties`. **Aucune donnée métier dans les propriétés du script.**
- **Aucune migration (décision)** : AutoPilot v2 Bureau et Terrain sont des logiciels **neufs**, installés à neuf avec leur propre dossier Drive. Ils ne lisent ni n'importent aucune donnée v19 : pas d'assistant d'import, pas de compatibilité de format, pas de cohabitation. La v19 sert uniquement de référence fonctionnelle (inventaires) ; les affaires en cours y restent jusqu'à leur fin.

---

## 5. Domaines (P2) — découpage provisoire

> À confirmer quand les 6 inventaires seront terminés. Chaque fonctionnalité inventoriée (`AP-F12`, `PIO-F40`…) recevra un domaine cible dans une matrice de correspondance (`refonte/inventaire/MATRICE.md`). C'est elle qui garantit qu'aucune fonctionnalité n'est perdue.

| Domaine v2 | Reprend (v19) | Contenu |
|---|---|---|
| `affaires` | Socle (Navigation, Referentiel, Paquet, Remise, Journal, Recherche) | Affaires, projets, lignes, droits, recherche globale, journal, export de paquet |
| `automates-materiel` | PIO, catalogue commun | Architecture automate, racks et cartes, face avant, adressage, armoires, nomenclature, catalogue |
| `es` | PIO, Socle (EntreesSorties), AP | Liste d'E/S unique, repères, étiquettes, contrôles de cohérence |
| `process` | AP | Synoptiques, logique, schémas, échanges, annexes, pré-étude |
| `reseau` | AA, RA, Socle (Reseau) | Architecture, VLAN, plan d'adressage IP, racks réseau, vue 3D |
| `essais-controle` | AC, AT (Essais, MES), Socle (Essais, Atelier) | Campagnes, essais boucle, réserves (punch list), rapports, mise en service |
| `terrain` | AT (Suivi, Chantier, Interventions, Affaires) | Suivi chantier, interventions, photos, feuille de route, mode hors ligne |
| `outils-terrain` | AT Outils (Électricité, Régulation, Réseau, Codage, Process) | Calculettes et outils, en JS pur et sans serveur |
| `carte-bilan` | CA | Carte des sites, bilan |
| `documents` | Socle (Pret, Propositions), modules | Propositions d'étude, PDF, exports Sheets et CSV, gabarits |

**Bureau et Terrain restent deux projets Apps Script** (décision : la limite de taille d'un projet Apps Script a imposé la séparation, et on ne pourra pas l'éviter). Mais il y aura **une seule base de code** : le même dépôt produit les deux projets. Le serveur commun est identique à l'octet, et chaque projet ne reçoit que ses domaines (cible bureau / terrain). Les deux lisent le même référentiel Drive. Une correction commune se fait une seule fois dans le dépôt, puis elle est publiée sur les deux projets par le même script. Les pages étant hébergées sur Drive, le serveur reste petit et la limite ne gêne plus la croissance de l'interface.

**Références de conception** : **Suivi chantier** (AT, le module terrain le plus abouti et le plus utilisé) et **Essais** sont les modèles de la v2. Leurs écrans (rubriques par échéance avec bord d'état, agenda du jour, puces de compteurs, essai boucle avec OK / Réserve / NOK) servent de patrons pour les autres domaines. Ils sont refaits en premier côté terrain.

---

## 6. Interface (P3)

- `ui/jetons.css` contient les jetons, avec le même contrat que la planche d'essais (`refonte/design/essais-themes.html`) : `--fond`, `--carte`, `--texte`, `--prim`, les 5 états métier (`--ok`, `--nok`, `--res`, `--cours`, `--bloq`), `--cible`, les rayons et les polices.
- **Apparence libre, choisie par chaque utilisateur** dans un panneau « Apparence » de l'application. Elle a 5 axes indépendants, et toute combinaison est valide :

  | Axe | Rôle | Valeurs actuelles (planche) |
  |---|---|---|
  | Couleurs | palette uniquement | Atelier, Cockpit, Salle de contrôle, Bureau d'études, Plein soleil, Forêt |
  | Skin | formes et reliefs : angles, bordures, boutons, onglets, champs, majuscules | Moderne, À l'ancienne, Industriel, Épuré, Arrondi |
  | Police | texte + mono assortie | Inter, IBM Plex Sans, Atkinson Hyperlegible, Source Sans 3, Barlow, Hanken Grotesk, Police du système |
  | Densité | tailles, cibles tactiles | Compacte, Confort, Tactile |
  | Disposition | emplacement du menu | Sur le côté, En haut |

  Des **préréglages** combinent les 5 axes (Bureau, Cockpit, Chantier plein soleil, Pupitre à l'ancienne, Bureau d'études). Le choix est enregistré dans `UserProperties`, donc il suit l'utilisateur sur tous ses appareils. L'administrateur fixe un préréglage par défaut par projet (par exemple Terrain = Chantier plein soleil). Ajouter une palette ou un skin revient à déposer un fichier CSS de jetons sur Drive, sans toucher aux composants. Fichiers : `ui/couleurs/*.css`, `ui/skins/*.css`, `ui/polices.css`. Une palette ne fixe **que** des couleurs ; un skin ne fixe **que** des formes.
- `ui/composants.js` : Tableau (tri, filtre, sélection, édition en ligne, export), Modale, Toast, Fiche, Formulaire (validation), Carte d'état, Arbre, Onglets, Fil d'Ariane, Recherche, Barre d'actions, États vides, d'erreur et de chargement. **Chaque domaine n'utilise que ces composants.**
- Accessibilité reprise de la v19 : cibles de 44 px minimum, contrastes mesurés, focus visible, mode plein soleil.
- Impression et PDF : feuille `@media print` commune, indépendante du thème.
- **Technique** : JS moderne sans étape de compilation obligatoire (Preact + htm, environ 4 Ko, embarqués dans `_app/`, sans dépendance à un CDN), ou composants natifs. À trancher au premier prototype de la coquille.

---

## 7. Qualité (P7)

- Dépôt git : `v2/serveur/` (`.gs`), `v2/app/` (coquille, ui, domaines), `v2/contrats/`, `v2/outils/` (construction du dossier de version + manifeste, publication sur Drive).
- Tests : la logique pure des domaines (adressage, calculs électriques, PID, contrôles, conversions) est testée avec `node --test`. Le parcours d'interface est testé avec Playwright et un faux `google.script.run`, en captures dans les 5 thèmes.
- CI : tests, construction, `audit/outils/mesures.py` (pour suivre les doublons) et publication de la version comme artefact.
- **Recette** : chaque fonctionnalité de la matrice est cochée quand elle est démontrée en v2.

---

## 8. Feuille de route

| Phase | Contenu | Critère de sortie |
|---|---|---|
| **0. Cadrage** (en cours) | Inventaire exhaustif, matrice de correspondance, choix du thème, validation de cette architecture | Matrice complète et validée par toi |
| **1. Fondations** | Serveur v2 (Rpc, Droits, Referentiel, Pages), mise à jour par Drive, coquille, kit d'interface et thèmes, installation neuve | Une affaire créée de zéro en v2, navigable, et une mise à jour déposée par Drive |
| **2. Domaines cœur** | `affaires`, `es`, `automates-materiel` | Fonctionnalités cochées dans la matrice |
| **3. Domaines métier** | `process`, `reseau`, `essais-controle` | idem |
| **4. Terrain** | `terrain`, `outils-terrain`, hors ligne | idem, testé sur mobile |
| **5. Mise en service** | `documents`, `carte-bilan`, installation des deux projets neufs | Matrice à 100 % ; les nouvelles affaires démarrent en v2 |

La **v19 reste en service** pendant la refonte pour les affaires en cours. La v2 démarre **vide** : les nouvelles affaires y sont créées dès sa mise en service, sans transfert de données.

---

## 9. Décisions attendues

1. Valeurs à garder sur chaque axe d'apparence, et préréglage par défaut de chaque projet (planche `refonte/design/essais-themes.html`).
2. ~~Un seul projet ou deux~~ : **deux projets, une seule base de code** (décidé).
3. Serveur : option A (`clasp`, recommandée) ou B (chargé depuis Drive) ?
4. ~~Hors ligne~~ : **décidé**. Tout est chargé à la connexion, puis la navigation et la saisie continuent sans réseau, et la synchronisation se fait au retour (voir § 10).

---

## 10. Hors ligne (décision)

- **À la connexion**, la page charge le code de toutes les rubriques, la liste des affaires et le document des affaires en cours (60 plus récentes ; les autres restent consultables une fois ouvertes). Tout est gardé dans le navigateur, par projet et par compte.
- **Sans réseau**, la navigation continue (affaires, projets). Les saisies sont appliquées tout de suite sur la copie locale et rangées dans une **file d'attente**, conservée même si l'onglet se ferme.
- **Au retour du réseau** (détecté par un test toutes les 15 s et par le navigateur), la file part **dans l'ordre**. Chaque saisie porte un identifiant unique : le serveur ignore une saisie déjà appliquée, donc une réponse perdue puis renvoyée ne crée jamais de doublon.
- **Conflit** : si quelqu'un a modifié la même affaire entre-temps, la saisie passe « en conflit ». L'utilisateur choisit entre réappliquer sa saisie sur la version actuelle (seuls ses champs changent) et l'abandonner. Rien n'est écrasé en silence.
- **Limite d'Apps Script** : la page ne peut pas être *rechargée* sans réseau. Tant que l'onglet reste ouvert, tout fonctionne.
- **Piste pour plus tard** (hypothétique, non bloquante) : un HTML local autonome qui travaille hors ligne et se synchronise avec Apps Script au retour du réseau, avec les mêmes identifiants de saisie et la même file.

---

## 11. Cockpit et Suivi chantier (décisions)

- **Cockpit = page d'accueil de Bureau et de Terrain.** Il centralise les actions de tous les projets en cours, classées par échéance (en retard, aujourd'hui, à débloquer, demain, cette semaine, en cours), les forçages actifs, l'agenda, les mails liés et le journal de notes. Il propose aussi une saisie rapide (`@responsable`, `#JJ/MM`, `/i` pour une info) et des filtres par affaire et par responsable.
- **Agenda : chacun le sien** (Google Agenda principal de l'utilisateur, aujourd'hui + 7 jours, lecture seule). Un rendez-vous n'entre dans un projet que s'il est rattaché. Le projet est suggéré quand le titre cite le code de l'affaire.
- **Mails : lecture seule.** Il s'agit des fils des 14 derniers jours qui citent le code d'une affaire en cours, rattachables à un projet. Pas d'envoi pour l'instant.
- **Règles partagées** (`v2/partage/chantier.js`) : un seul code pour le serveur (copié en `.gs`) et le navigateur, qui couvre les opérations, les validations, le classement par échéance et la saisie rapide. Les identifiants créés dérivent de l'identifiant de la saisie : un élément créé hors ligne garde le même id une fois synchronisé.
- **Stockage** : `Affaires/<code>/chantier-<prj-id>.json`, créé à la première écriture. L'historique va dans le journal de l'affaire.
- **Suivi chantier = déroulé v19 Saisie → Suivi → CR n°N** (décision, après une première version jugée trop « gestionnaire de tâches »). Il n'y a pas de page intermédiaire : « Suivi chantier » ouvre le dernier chantier, on en change par le sélecteur de l'en-tête (recherche, récents d'abord) ou par « Nouveau chantier » (affaire + projet en un formulaire). Le CR fige un instantané, consomme son numéro, efface le marquage « nouveau depuis le dernier CR », vide la prochaine réunion et dépose le PDF dans `Affaires/<code>/Suivi chantier/CR/`. Les forçages actifs figurent au CR (absents du CR en v19, point qui était « à trancher »).
- **Photos** : réduites dans le navigateur (1400 px, JPEG 0,82, fond blanc, orientation de l'appareil respectée). L'image est rangée d'abord sur l'appareil, dans **IndexedDB** (`noyau/photos.js` ; localStorage est trop petit). La file d'attente ne porte qu'une référence : l'op `chantier.envoyerPhoto` emporte l'image au moment de l'envoi. Le serveur applique l'ajout et dépose le fichier dans `Affaires/<code>/Suivi chantier/Photos/<id> - <légende>.jpg` dans la même écriture (op idempotente : un renvoi ne crée pas de second fichier). L'id de la photo dérive de l'op (`pho-…`), et **seul le serveur écrit l'id du fichier Drive** (`appliquer` refuse `ajouterPhoto`). La légende renomme le fichier et la suppression le met à la corbeille, après l'écriture et sans bloquer. Lecture : l'appareil d'abord, sinon `chantier.lirePhoto` (mise en cache).
- **Photos au CR** : taille au choix (Compact, Normal, Grand ; réglage gardé par appareil). Les images sont réduites à la taille d'impression avant d'être embarquées, et le document déposé est limité à 25 Mo. Une photo pas encore disponible (hors ligne, pas envoyée) est signalée avant l'impression.
- **Notes en fil** : une note peut recevoir des réponses (`reponseA`, deux niveaux). Supprimer une note supprime ses réponses.
- **CR par responsable** : tous projets confondus, non numéroté. La personne est reconnue par une clé normalisée (accents, casse, espaces) ; le libellé affiché est l'écriture la plus fréquente. Le rouge propre à chaque personne repose sur **ce qui lui a été imprimé** (comme le CR du projet) : par projet, `crResp[CLÉ]` garde `le` (heure d'impression, affichage), `ref` (heure du serveur à la réception) et `vus` (ids des lignes et des notes imprimées pour elle, réunis d'une impression à l'autre). Est « nouveau » ce qui est absent de `vus` : créé, attribué à la personne ou annoté depuis, quelle que soit l'heure posée par le serveur (saisie hors ligne imprimée avant d'arriver) ; tout l'est au premier CR de la personne. Une entrée sans `vus` (ancien client) se juge sur la date. « Générer » imprime, puis note l'impression dans chaque projet concerné (op `noterCRResponsable`).
- **Feuille de route « Ma journée »** (v19 AT-F43/F44) : règles partagées `v2/partage/journee.js` (`JOURNEE_`), exécutées par le navigateur (version à jour, Cockpit) et par le serveur (PDF du matin) — « le PDF ne peut pas dire autre chose que l'écran ». La mesure d'un chantier est bâtie sur `CHANTIER_.etatCockpit` / `semaineProchaine` (après-demain à part, aperçu jusqu'au dimanche suivant) : la feuille et les rubriques du Cockpit ne peuvent pas se contredire (test croisé). Le Cockpit prend sa liste « Lignes » et ses (n) dans `JOURNEE_.responsables` (comme la v19, qui partageait `mjResponsables_`), sa mémoire dans `AP2.journee.qui()` (clé `ap2:journee:qui`, commune avec la boîte) ; « dort » = chantier, Interventions et Essais sans écriture depuis 30 jours (`CHANTIER_.dormant(doc, maintenant, autreActivite)`, `JOURNEE_.autreActivite` = la plus récente de `INTERVENTIONS_.derniereActivite` et `ESSAIS_.derniereActivite`, A18). Lignes « Sous réserve » des Essais (rang 5, `ESSAIS_.lignesJournee`) dans la feuille, l'aperçu (vers le point) et le PDF de 6 h (`suivis.essais`), et dans « À débloquer » du Cockpit entre « À valider » et « Intervention à suivre » (↗ vers le point, X3). Un document absent de l'appareil est **illisible**, jamais vide. Fait : tranche J1 (règles, page A4, Cockpit aligné), tranche J2 (bouton et boîte « 🖨 Ma journée » dans `app/noyau/journee.js`, impression de la version à jour après envoi des saisies et relecture sous 45 s, copie de l'appareil dite en tête sinon, refus si l'appareil n'a jamais chargé les projets ; route en lecture seule `journee.etat`, `serveur/commun/Journee.gs`, qui lit le document commun). Tranche J3 (PDF de 6 h) : `Journee_.preparer_` lit **toutes** les affaires en cours (sans le plafond du préchargement ; une liste Drive par affaire par `Affaires_.lireAffaire_`, extraite du préchargement ; budget de 240 s, au-delà « pas lu à temps » → illisible), fait le modèle et la page A4 avec les mêmes `JOURNEE_` que le navigateur (un test compare les deux), convertit par `HtmlService…getAs('application/pdf')` (seule voie), crée « Feuille de route AAAA-MM-JJ.pdf » hors verrou dans `AutoPilot v2/Feuilles de route/`, puis note `dernier` dans le document commun `journee.json` par `Stockage_.modifier` (une op `jrn-…` par passage, « le plus récent gagne ») ; le ménage relit le document, ne jette jamais le fichier cité ni un fichier du jour plus récent, et jette ce qui a plus de 30 jours (noms reconnus seulement). Le déclencheur est posé par `INSTALLER_JOURNEE` dans **AutoPilot Terrain seulement** (`CIBLE_.journee` ; la construction ajoute la portée `script.scriptapp` au seul manifeste de Terrain ; Bureau refuse) ; `JOURNEE_DU_MATIN` exige l'utilisateur **effectif** = propriétaire (un visiteur qui l'appelle s'exécute en son nom) et ne fait rien le week-end (jour de Paris). Aucune route n'appelle `ScriptApp` : `journee.etat` et `DIAGNOSTIC` lisent le document commun. Reste J4 (aperçu à l'écran, lignes cliquables, lien d'aide) et l'écran Administration (boutons État / Installer / Retirer).
- **Reste à faire sur ce domaine** (inventaire AT) : annotation des photos, import Drive, visuel HTML/SVG, export Google Docs des CR, « Ma journée » J4 (aperçu à l'écran, lignes cliquables, lien d'aide), passation, dossier de projet, filtre d'organisation (usines, zones, lignes).

---

## 12. Interventions (rappel des décisions)

- **Un document par projet** (`Affaires/<code>/interventions-<prj-id>.json`), règles partagées `v2/partage/interventions.js` (`INTERVENTIONS_`), mécanique serveur commune `DocProjet.gs` (verrou, révision, op idempotente, journal de l'affaire, photos dans Drive). Bureau et Terrain.
- **Fusion par champ** (v19 trois voies) : le serveur accepte une révision dépassée quand l'op ne touche rien de ce qui a changé ; seul un même champ changé des deux côtés donne un conflit. N° INT-AAAA-NNN calculé sur l'appareil et porté par l'op (doublon annoncé, jamais renuméroté sans geste).
- Détail des écrans, documents et exports : `v2/LISEZMOI.md` et PLAN-SUITE § 7.

## 13. Essais (décisions)

- **Où** : un document par projet, `Affaires/<code>/essais-<prj-id>.json`, créé à la première écriture ; le « projet » est le projet v2 d'une affaire (la v19 avait des projets propres au module). Photos de l'étude d'un point et des essais dans `Affaires/<code>/Essais/Photos/` ; le dossier complet déposé va dans `…/Essais/Dossier complet/` (E6). Bureau **et** Terrain (choix provisoire Q1, comme les Interventions).
- **Règles partagées** `v2/partage/essais.js` (`ESSAIS_`), exécutées à l'identique par le serveur (copie `Partage_essais.gs` : la feuille de route du matin lira le statut d'un point) et par le navigateur (saisie hors ligne, tableau de bord, documents). Codes de statut v19 gardés (`auto, draft, todo, wip, ok, nok, reserve, observation, pending`), noms de champs en français. Le type d'un élément se lit au préfixe de son id : `cmp-`, `pt-`, `ess-`, `cri-`, `act-`.
- **Écritures** : une op par geste par `DocProjet_` (`Essais.gs` : `lire`, `appliquer`, `envoyerPhoto`, `lirePhoto`, `deposer`). Ids dérivés de l'op (un point créé hors ligne garde son id) ; réf. P00N calculée par la règle **au moment où l'op s'applique** (deux appareils hors ligne : P004 et P005, jamais deux P004 ; Q13). Une seule op de saisie, `modifier {id, champs, avant}`, pour tous les éléments, sous liste blanche par type ; le magasin la fond par élément (`coalescer: 'modifier'`) et l'envoie en « retenue ».
- **Fusion par champ** (v19 `apFusionEssais`, trois voies) : `ESSAIS_.fusionnable(docServeur, x)` élément par élément ; deux techniciens sur deux points, deux essais ou deux critères ne se gênent jamais ; CONFLIT seulement sur un même champ d'un même élément, ou sur un élément supprimé entre-temps ; suppression des deux côtés acceptée. Une op sans effet (élément déjà supprimé, point déjà à sa place) est servie sans rien écrire (ni révision, ni journal).
- **Révision du dossier** : op `reviser {campagne, de, a, date}` écrite une fois, après que l'impression est partie ; jamais renumérotée ; deux diffusions concurrentes hors ligne : la seconde s'applique, le doublon est noté (Q3).
- **Photos d'un point copié** (⎘, Q7) : même fichier Drive, nouvelle photo (`origine`) ; la corbeille se décide **fichier par fichier** (`DocProjet_` : un fichier encore cité par une photo, ou par une trace en attente de son propriétaire, n'est jamais jeté).
- **Magasin** : `declarer('essais', { elements: ['campagnes'], tout: 'essais', coalescer: 'modifier', emporte, aPart })` ; `revenu` reçoit l'op en 4ᵉ argument (le contrôle d'un champ dépend de l'élément) ; les images d'une campagne, d'un point ou d'un essai supprimé quittent l'appareil une fois la suppression acceptée. **Volume** (R4, Q12) : 300 points (4 essais × 3 critères) + 200 repères ≈ 1,6 Mo, au-delà du seuil de 1,5 Mo : les documents Essais ont leur propre clé localStorage, qui cède sa place à la file et aux autres documents.
- **Préchargement** : `affaires.tout` et `Affaires_.lireAffaire_` rendent aussi les essais de chaque projet (vide sans fichier), sans listage Drive de plus.
- **Écran (E2)** : domaine `essais` (ordre 7, Bureau et Terrain), une seule route `essais` : sans paramètre, redirection (`ctx.remplacer`) vers le dernier projet de l'appareil (`ap2:essais:dernier`) ou le premier de l'affaire choisie ; `<code>/<prj>` montre la campagne retenue (sinon la 1re par création) sans la mettre dans l'adresse ; `…/<cmp>` une campagne ; `…/<cmp>/<pt>[/essais]` un point (adresse périmée → tableau de bord, puis projet). **L'état d'écran n'est jamais écrit** (R10) : campagne retenue et filtre dans `ap2:essais:<code>/<prj>` (`{ cmp, filtre }`), volets ouverts en mémoire de session (X1), formulaire du motif et dernier verdict posé dans l'état de session du domaine. Les fichiers du domaine se parlent par `AP2.essais` (`htmlPoint` dans `essais-point.js`).
- **Saisie sans repeinture** (comme les Interventions) : l'écran garde une copie « montrée » du document, tenue à jour par ses propres frappes (champs courts rognés comme la règle) ; une relecture dont la signature (document sans `rev` ni marques d'écriture, plus les points en attente) égale celle de la copie montrée ne repeint rien ; venue d'ailleurs pendant une saisie, elle attend la sortie du champ. Frappe : `modifier` retenu 10 s, envoyé à la sortie du champ, en quittant la page ou quand l'onglet est masqué.
- **Verdict rapide et « Annuler »** : `M.appliquer(…, { op })` accepte un identifiant d'op imposé (`M.nouvelOp()`) ; l'essai posé a donc l'id `ess-<op>` connu d'avance, que « Annuler » retire par une op `supprimerEssai` à part, quel que soit le moment où la pose part (jamais fondue avec la saisie retenue en cours). Le toast est `ui.toastAction` (noyau, un seul à la fois, `role=status`, 7 s, bouton de 44 px, fond par jeton, au-dessus de la barre du bas ; les toasts ordinaires montent au-dessus de lui).
- **« · en attente de synchronisation »** (X11) : calculé depuis `M.file()` (les ops du document du projet, rattachées à leur point : création par l'id dérivé de l'op, sinon `point`, sinon l'élément localisé, sinon le point parent mémorisé au dernier rendu), le marquage `_local` du magasin ne descendant pas dans les points. **⠿** : glisser HTML5 à la souris (v19) et, au doigt, la même poignée suivie par événements pointer (`touch-action: none`, `elementFromPoint`, défilement près des bords ; X7).
- **Écran du point (E3)** : `essais-point.js` produit le HTML (`AP2.essais.htmlPoint(p, o)`) et branche ses gestes sur la vue du projet d'`essais.js` (`AP2.essais.brancherPoint(V)`, V = ce dont il a besoin : copie affichée, saisie, écriture, question, onglet, voisins) ; il pose `V.apresSaisie(id, champ)`, appelé après chaque saisie pour les mises à jour **en place** (statut d'un critère, rouge des valeurs illisibles, plage acceptée, badge et résumé de l'essai, badge du point, motif de l'avis, libellé Protocole / Procédure) : seuls Type et forme d'un critère repeignent leur ligne. La copie affichée (`montre`) suit chaque frappe par les règles (`ESSAIS_.appliquer`) ; une relecture venue d'ailleurs attend la sortie du champ. L'onglet est dans l'adresse (`replaceState`, rien d'écrit) ; « ‹ › » (X5) va au voisin de la liste filtrée (`ESSAIS_.filtrer`) en gardant l'onglet ; le retour au tableau de bord rend le focus à la carte quittée (X6, `avantDeQuitter`). Gestes en route (`suivi`) : tant qu'un geste de l'appareil n'est pas revenu, la réponse d'un précédent ne repeint pas l'écran en arrière. Sous 560 px, une ligne de critère devient une carte par CSS seulement (grille, libellés des colonnes en `::before`), même DOM, mêmes gestes (X2).
- **Photos (E4)** : `essais-point.js` réutilise les gestes communs d'`AP2.chantierUI` (`brancherPhotos` sur la vue, champs de fichier hors de l'écran repeint ; `ajouterPhotos` ; `remplirVignettes`) avec le domaine `essais` : l'élément d'une photo est l'id du point (étude) ou de l'essai ; options `rattachee` / `nonRattachee` (cible relue dans le document courant après la réduction, message v19 sinon), `legender` (la légende passe par `V.ecrire`, geste suivi, et par la copie montrée `V.montrerOp`) ; `V.apresPeinture` remplit les vignettes après chaque repeinture avec un cache de la vue ; le collage est un écouteur du document, retiré quand la vue meurt. ⎘ envoie `photos` (ids vus envoyés) ; une copie porte `origine`, et `AP2.photos.lire(code, projet, id, domaine, origine)` prend l'image de l'appareil de l'origine avant le serveur.
- **Ce qui reste à lever (E5)** : plan d'actions dans le tableau de bord (`htmlPlan`, gestes par `modifier` retenu et ops d'action / note) ; « ⬇ Export JSON » au format v19 exact par la règle partagée `ESSAIS_.exportPlan`, que `CHANTIER_.lireSauvegarde` sait lire (forme exacte seulement, une sauvegarde complète v19 reste refusée) ; « ↗ Envoyer au Suivi chantier » (X4) réutilise ce chemin (`importerActions`, `source` = id de l'action : jamais de doublon). La punch list est un document du noyau (`app/noyau/essais-docs.js`, `AP2.essaisDocs.punchList`) : contenu par les règles partagées (`punchModele`, `punchDetails`), couleurs du papier v19 en dur hors des domaines, imprimée par `imprimerPuis`, jamais déposée. Le serveur de Ma journée lit les Essais (`Journee_.donnees_`, `suivis.essais`).
- **Dossier complet (E6)** : impression par le **cadre caché** de l'appli (Q2, prouvé par le banc R7 du parcours : dans un cadre 0 × 0, la feuille de style donne 180 mm de large à l'écran, la mise en page est donc celle d'un cadre visible). `AP2.chantierUI.imprimerPuis(html, { avant })` appelle `avant(doc)` une fois le document prêt (polices, images) et juste avant `print()` : `AP2.essaisDocs.paginer(doc, 20)` (v19 essaisPaginer_ sur le document donné, synchrone) y remplit la colonne Page du sommaire ; `mettreEnPage(html, fn)` fait la même mise en page sans imprimer (📤 Archiver, marge 18 mm). Le document (`AP2.essaisDocs.dossier`, noyau, couleurs v19 en dur hors des domaines, sans charte) est construit après la récupération des photos (`images` : appareil, puis `essais.lirePhoto`, 680 px) ; la page déposée est le texte construit plus les n° de page (`avecPages`, X8), jamais le DOM sérialisé (le pied de secours resterait masqué par `html.mb`). Boîte et déroulé : `domaines/essais/essais-dossier.js` (`AP2.essais.brancherDossier(V)` → `{ choisir, archiver }`, un dossier à la fois) ; la révision n'est écrite qu'après le départ de l'impression (op `reviser`), le dépôt part par la file des dépôts (`AP2.depots.deposer`, entrée `params` = champs du domaine : `campagne`, `campagneNom`, `revision` ; `annoncer` pour le bandeau de relecture). Serveur `Essais_.deposer` : PDF par `getAs`, hors verrou, rien d'écrit dans le document des campagnes ; description `autopilot2:essais:<prj>:<campagne>` pour ne remplacer que le dossier de la même campagne (même nom = même révision, même jour), et seulement s'il appartient au déposant.
- **IA et sauvegarde (E7)** : la campagne préparée avec une IA est lue par les règles (`ESSAIS_.lireIA`, `normaliserIA`, `apercuIA`) et écrite par **une** op `importerCampagnes` (ids dérivés de l'op). La sauvegarde (`AP2.essaisSauvegarde`, `noyau/essais-sauvegarde.js`) réutilise la collecte des Interventions (`AP2.interventionsSauvegarde.tous(ouvert, 'essais')`, `bilan`) ; format `autopilot2-essais-sauvegarde`, un bloc par projet. La restauration n'écrit jamais l'état fusionné de l'appareil : elle envoie des ops `restaurer {campagnes}` (≤ 20 campagnes, ≤ 500 points chacune, `ESSAIS_.lots`), que les règles appliquent par `ESSAIS_.fusionner` (v19 mergeEssaisState, `modifie.le`) sur le document à jour, côté appareil comme côté serveur ; une op sans effet est servie sans écrire (`sansEffet`). Les photos sont rangées sur l'appareil avant toute op (refus : rien d'écrit), puis rattachées aux éléments repris avec `origine` = id de la photo du fichier : `photoPresente` reconnaît l'id ou l'origine, aucune image n'est doublée, même par deux appareils. Sauvegarde v19 refusée (Q4) ; projet introuvable → projet ouvert, dit (Q18).
- **Tranches** : E1 (règles, données, serveur, magasin), E2 (tableau de bord, cartes, verdict rapide), E3 (détail du point), E4 (photos), E5 « ce qui reste à lever » (plan d'actions, export, punch list, Ma journée, Cockpit) E6 (dossier complet, révision, dépôt, 📤 Archiver) et E7 (🤖 IA, ↑ Exporter, ↓ Importer) livrées ; E8 essais de boucles (`partage/csv.js`, `partage/boucles.js`, places réservées dans `construire.mjs`).
