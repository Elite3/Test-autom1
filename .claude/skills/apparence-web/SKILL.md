---
name: apparence-web
description: "Système d'apparence standard des web apps de l'utilisateur : 5 réglages indépendants posés sur la balise html (couleurs data-c, skin data-s, police data-p, densité data-d, disposition data-n), contrat de jetons CSS, kit prêt à copier (CSS, apparence.js, menu.js, panneau « Apparence » enregistré par utilisateur, plein soleil, taille Aa) et règles pour un design métier, moins « style IA ». À utiliser quand on crée ou refait une web app de l'utilisateur (HTML, Apps Script, framework) sans design system imposé, quand on y ajoute un écran, ou qu'on parle de thème, skin, palette, police, mode sombre, densité, couleurs d'état ou de rendu « moins IA » (ça fait template, ChatGPT, générique), même si le mot « thème » n'est pas prononcé. Pas pour un e-mail HTML, les couleurs d'un graphique (dataviz), une page marketing ni une app qui a déjà son propre design system (Tabler, MUI, Bootstrap…). EN : theming, skin, dark mode, design tokens, color palette, font picker, density, AI look, generic UI, make it look less AI-generated."
---

# Apparence web : thèmes, skins, polices, densité, disposition

Ce skill donne à chaque web app le même système d'apparence, que l'utilisateur a choisi et aime :
l'utilisateur final règle lui-même couleurs, skin, police, densité et disposition dans un panneau
« Apparence », son choix est enregistré pour lui, et l'interface reste sobre, dense et métier plutôt que
« template généré ». Le kit dans `assets/kit/` est la base à copier ; les références détaillent le reste.

## Principe en 30 secondes

Cinq attributs sur `<html>`, indépendants : **toute combinaison doit rester lisible**.

| Attribut | Axe | Valeurs du kit | Fichier |
|---|---|---|---|
| `data-c` | Couleurs (palette) | atelier, signal, cockpit, controle, etudes, soleil, foret | `couleurs.css` |
| `data-s` | Skin (formes) | moderne, classique, industriel, epure, arrondi | `skins.css` (+ variantes dans `composants.css`) |
| `data-p` | Police | inter, dmsans, plex, atkinson, source, barlow, hanken, systeme | `polices.css` |
| `data-d` | Densité | compacte, confort, tactile | `polices.css` |
| `data-n` | Disposition | cote, haut | `composants.css` |

Les composants n'utilisent **que** des variables (`--fond`, `--prim`, `--r-btn`, `--cible`…). Changer un
attribut change les variables ; aucun composant n'a à connaître le thème. Contrat complet :
`references/jetons.md`.

## Règles d'or (et pourquoi)

1. **Aucune couleur, aucun rayon, aucune ombre, aucune police ni taille de texte en dur hors des 4 fichiers
   de thème** (`jetons.css`, `couleurs.css`, `skins.css`, `polices.css`). Sinon un réglage de l'utilisateur
   « casse » l'écran (texte noir sur Cockpit sombre, coin arrondi en Industriel). Teintes dérivées :
   `color-mix(in srgb, var(--x) N%, transparent | var(--y) | var(--mix-clair) | var(--mix-sombre))`.
2. **Une palette ne fixe que des couleurs ; un skin ne fixe que des formes.** C'est ce qui rend les axes
   combinables. Seule exception assumée : `soleil` impose `--trait-min:2px`.
3. **Cinq états métier fixes**, même sens partout : `ok` (conforme, fait), `nok` (non conforme, en retard,
   erreur), `res` (réserve, attente), `cours` (en cours, info), `bloq` (bloqué, à valider). Chacun a une
   couleur et un fond (`--ok` / `--ok-f`…), et s'affiche **toujours avec un libellé** ou une forme
   (pastille `.etat`, liseré `.rub`), jamais par la couleur seule.
4. **Cible tactile** : tout élément cliquable a `min-height: var(--cible)` (32 / 40 / 52 px, 56 en plein
   soleil). Champs en `font-size: max(16px, var(--corps))` (pas de zoom iOS).
5. **Focus visible** : `outline: 3px solid var(--focus)` sur `:focus-visible`, lien d'évitement.
6. **Contraste AA** sur chaque palette (texte 4,5:1, interface 3:1) ; plein soleil vise l'AAA.
   `prefers-reduced-motion` respecté, contraste forcé géré, impression sur fond blanc.
   `prefers-color-scheme: dark` peut présélectionner la palette sombre de l'app (`<html data-sombre="cockpit">`)
   **seulement comme défaut** : sans choix mémorisé ni choix du compte, rien d'écrit tant que l'utilisateur
   n'a pas choisi, jamais par-dessus un choix enregistré, aucun écouteur ensuite (`references/integration.md` § 2).
7. **Le thème change l'apparence, jamais le déroulé.** L'écran suit le déroulé réel du métier, pas une
   maquette de tableau de bord.
8. **Choisir plutôt qu'imposer** : proposer les options dans le panneau, avec des préréglages nommés
   d'après des situations de travail (Bureau, Terrain plein soleil, Pupitre à l'ancienne, Bureau d'études,
   Cockpit), et laisser l'utilisateur trancher sur une planche d'essais.

## Nouvelle web app : pas à pas

1. **Écrire les contraintes d'usage en 3 lignes** : qui, où, avec quoi (bureau double écran, tablette au
   soleil, gants, réseau intermittent). Elles décident des défauts. Défauts réels du système de référence :
   **bureau** → `atelier/moderne/inter/confort/cote` ; **terrain** → `cockpit/moderne/inter/tactile/haut`
   (sombre justifié par l'usage écrit de ces apps ; ☀ à une touche). Sans contrainte écrite qui le
   justifie, une nouvelle app part en clair (`references/palettes.md`, « Défauts suggérés »).
2. **Copier le kit** : `assets/kit/{jetons,couleurs,skins,polices,composants}.css`, `apparence.js` et
   `menu.js` (menu du téléphone : sans lui, le bouton ☰ est inerte). Garder les noms de fichiers (les
   scripts de contrôle les reconnaissent). Si l'outil de construction concatène les CSS, respecter l'ordre
   jetons → couleurs → skins → polices → composants.
3. **Écrire les défauts dans le HTML statique** :
   `<html lang="fr" data-c="atelier" data-s="moderne" data-p="inter" data-d="confort" data-n="cote">`
   (+ `data-sombre="cockpit"` si la préférence sombre du système doit compter), puis coller
   **`assets/kit/anti-flash.html`** en tête de `<head>` en changeant la clé : il pose le choix mémorisé,
   ☀ et la taille Aa avant le premier rendu et garde les défauts dans `window.APPARENCE_HTML`.
4. **Charger les polices proposées** (lien Google Fonts de la démo, ou auto-hébergement) : ne proposer
   que des polices réellement chargées. Détails : `references/typo-densite.md`.
5. **Brancher le panneau** : boutons `data-apparence="panneau"`, `"soleil"`, `"taille"` dans la barre haute,
   puis `Apparence.demarrer({ cle: 'nomapp:apparence', echantillon: 'Aa Il1 0O <un repère métier>' })`.
6. **Persister par utilisateur** : localStorage avec repli mémoire (déjà dans `apparence.js`) ; si l'app a un
   serveur, passer `initial` (choix du compte injecté dans la page) et `serveur.enregistrer` (appel
   temporisé 600 ms), avec une **liste blanche identique** côté serveur. Apps Script et app web classique :
   `references/integration.md`.
7. **Construire les écrans avec les composants du kit** (coque menu latéral + barre haute + page, listes
   groupées, tableaux, pastilles d'état, bandeaux) : `references/composants.md`. Ajouter des composants
   dans `composants.css`, toujours avec les jetons.
8. **Livrer une planche d'essais** (modèle : `assets/kit/demo.html`) qui montre les **vrais écrans** de
   l'app avec le panneau ouvert, pour que l'utilisateur choisisse les défauts avant de figer.
9. **Contrôle final** (section plus bas).

## Ajouter un écran ou un composant à une app existante

- Lire d'abord `composants.css` de l'app : réutiliser une classe existante avant d'en créer une.
- Partir des étapes réelles et des objets métier de l'écran, puis choisir la forme : liste groupée,
  tableau, formulaire à gauche et résultats à droite… Une carte = un objet métier.
- Écrire le CSS nouveau uniquement avec les jetons ; vérifier les variantes de skin qui le concernent
  (épuré sans cadre, industriel en capitales, classique en relief) et la disposition `haut`.
- Lancer `verifier-couleurs-en-dur.mjs` et `detecter-look-ia.mjs` sur les fichiers touchés.

## « Rends-le moins IA » (refonte d'une interface)

1. Lancer `node <skill>/scripts/detecter-look-ia.mjs <dossier-de-l-app>` pour un premier tri.
2. Parcourir la checklist de `references/anti-look-ia.md` sur l'écran réel (capture 390 px et 1440 px).
3. Corriger dans cet ordre, du plus visible au plus fin : titre-slogan et héros → cartes en trop → couleurs
   décoratives → micro-libellés et mono décorative → textes (marketing, tirets cadratins, accords).
4. Si l'app n'a pas encore le système d'apparence, l'introduire (étapes 2 à 6 ci-dessus) : les couleurs
   en dur deviennent des jetons, ce qui supprime au passage la plupart des tics.

Les règles qui comptent le plus pour cet utilisateur (détail et checklist : `references/anti-look-ia.md`) :
titre = nom de l'écran, une ligne, un ton ; pas de hero, de dégradé décoratif, de verre dépoli ni d'emoji ;
moins de cartes, plus de listes et tableaux à filets ; typo bornée (2 tailles de texte, h1 ≤ 28 px, rien
sous 12 px, mono = données) ; la couleur porte du sens (une action primaire, 5 états) ; textes concrets,
pluriels accordés, état du système visible.

## Ajouter une palette, un skin, une police, une densité

| Ajout | Où | Puis |
|---|---|---|
| Palette | un bloc `:root[data-c=nom],[data-apercu-c=nom]{color-scheme:…;--fond:…}` avec **les 23 jetons de couleur** dans `couleurs.css` | entrée `['nom','Libellé','intention']` dans `AXES.c` de `apparence.js` (+ liste serveur) ; `verifier-contrastes.mjs` |
| Skin | un bloc `:root[data-s=nom]{--r-carte;--r-btn;--r-pastille;--trait;--ombre;…}` dans `skins.css`, règles propres dans `composants.css` | entrée dans `AXES.s` (+ serveur) ; capture de chaque composant |
| Police | un bloc `:root[data-p=nom],[data-apercu-p=nom]{--police:…;--mono:…}` dans `polices.css` + chargement de la famille | entrée dans `AXES.p` (+ serveur) |
| Densité | un bloc `:root[data-d=nom]{--corps;--second;--titre;--cible;--esp}` | entrée dans `AXES.d` (+ serveur) ; `--corps` ≥ 13 px |

Toujours finir par `node <skill>/scripts/verifier-axes.mjs <dossier-css> [--serveur=…]`. Intention et
valeurs de chaque palette : `references/palettes.md` ; skins : `references/skins.md`.

## Contrôle final (avant de livrer)

Depuis la racine de l'app (`<skill>` = dossier de ce skill) :

```bash
node <skill>/scripts/verifier-couleurs-en-dur.mjs src/          # 0 signalement exigé (code de sortie 1 sinon)
node <skill>/scripts/verifier-contrastes.mjs src/ui/couleurs.css # AA exigé sur chaque palette
node <skill>/scripts/verifier-axes.mjs src/ui --js=src/apparence.js --html=src/index.html [--serveur=serveur/Apparence.gs]
node <skill>/scripts/detecter-look-ia.mjs src/                   # trier chaque « attention »
```

- `verifier-couleurs-en-dur` accepte `--themes=…` (autres noms de fichiers de thème), `--ignorer=…`,
  `--sans-formes` (adoption progressive : couleurs seulement). Échappatoire : commentaire `apparence-ok`
  avec la raison sur la ligne (ex. aperçu « papier » d'un document imprimé).
- `verifier-axes` lit l'objet `AXES` même dans un script qui dépend du reste de l'app (lecture statique en
  repli) ; sans `--js`, il cherche `apparence.js` autour du dossier CSS ; sans `--html`, il contrôle les
  `*.html` du dossier CSS et de son parent.
- `detecter-look-ia` accepte `--glyphes-plus=⚠☰` pour ajouter des glyphes d'action tolérés.
- Ouvrir l'app (ou la planche) et vérifier : panneau au clavier (Échap ferme, le focus revient), plein
  soleil, réinitialisation, rechargement sans flash, **aucun défilement horizontal à 390 px** pour toutes
  les combinaisons, **menu ☰ à 390 px dans les deux dispositions** (s'ouvre, focus dedans, aucun Tab hors
  écran une fois fermé), impression depuis Cockpit, captures à 390 px et 1440 px dans au moins Atelier,
  Cockpit et Plein soleil.
- Relire la checklist de `references/anti-look-ia.md` (le script ne voit pas tout).
- Dire honnêtement à l'utilisateur ce qui n'est pas conforme (contraste, écart toléré) plutôt que de le taire.

## Carte des références (à lire à la demande)

| Fichier | Quand le lire |
|---|---|
| `references/jetons.md` | écrire ou relire un composant ; doute sur un jeton |
| `references/palettes.md` | choisir les défauts d'une app, créer ou corriger une palette |
| `references/skins.md` | créer un skin, écrire les variantes de skin d'un composant |
| `references/typo-densite.md` | polices, chargement, densités, plein soleil, taille Aa |
| `references/integration.md` | brancher la persistance (Apps Script, app web classique, framework), anti-flash |
| `references/composants.md` | construire la coque et les écrans (navigation, listes, tableaux, états) |
| `references/anti-look-ia.md` | revue « style IA » complète, faux positifs, checklist |
| `assets/kit/demo.html` | modèle de planche d'essais et de page complète (liste à rangées cliquables) |
| `assets/kit/anti-flash.html` | script à coller en tête de `<head>` (étape 3) |
| `evals/` | jeux d'essai du skill : 3 cas réalistes et les requêtes qui doivent ou non le déclencher |
