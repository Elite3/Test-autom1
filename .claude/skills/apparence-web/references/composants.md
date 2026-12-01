# Composants et coque

Un seul jeu de composants par application (`composants.css`), construit uniquement avec les jetons.
Avant de créer une classe, chercher celle qui existe. Classes du kit entre parenthèses.

Sommaire : 1. Coque de navigation · 2. En-tête de page · 3. Vue de travail · 4. Composants ·
5. États d'écran · 6. Textes · 7. Accessibilité · 8. Téléphone et impression

## 1. Coque de navigation (modèle préféré de l'utilisateur)

Menu latéral + barre haute + page. Ordre du menu latéral (`.lateral`), de haut en bas :

1. **Marque** (`.marque`) : nom de l'app en texte (`b`) + précision discrète (`span`). Pas de carré
   dégradé ni d'icône ⚡.
2. **Étiquette d'espace** (`.etiquette`) à `--second`, casse de phrase (« Votre espace »).
3. **Rubriques** (`.nav a`) : icône au trait 18px + libellé + compteur facultatif (`.compte`, mono,
   chiffres tabulaires). Active : `aria-current="page"`, fond `--select`, texte `--lien`, graisse 650,
   barre `--prim` de 3px collée au bord du menu.
4. **Contexte en cours** (`.contexte`) : l'objet sur lequel on travaille (ordre, équipement, fiche).
5. **État du système** en pied (`.etat-systeme`, `.attente`, `.erreur`) : « Enregistré sur cet appareil »,
   « 2 relevés en attente d'envoi », « Hors ligne ». Aucune accroche marketing.

Barre haute (`.haut`) : fil d'Ariane (`.fil`, séparateur `/` discret, dernier élément en `b`) ; à droite
(`.actions-haut`) l'état si utile, **une seule** action principale, Aa, ☀, Apparence (icône palette), avatar
en initiales.

Disposition `data-n="haut"` : le menu devient une barre horizontale (étiquette, contexte et pied masqués,
repère actif en trait de 3px sous la rubrique). Téléphone (≤ 760px) : menu en tiroir (`.lateral.ouvert`
+ `.voile`, bouton `.menu-mobile` avec `aria-controls` et `aria-expanded`), quelle que soit la disposition.
Le comportement est dans **`assets/kit/menu.js`** (à copier avec `apparence.js`, sinon ☰ est inerte) :
ouverture, voile, Échap, focus sur le premier lien puis rendu au bouton. Fermé, le tiroir est en
`visibility:hidden` : ses liens ne prennent pas le focus et les lecteurs d'écran ne les lisent pas.

## 2. En-tête de page (`.entete-page`)

- `h1` = nom de l'écran ou de l'objet, une ligne, un ton, `calc(var(--titre) + 5px)`.
- Ligne de résumé (`.resume`) seulement si elle dit un fait : compte, échéance, source et date des données
  (« 12 ouverts, dont 3 en retard · données du 01/12 à 07:40 »).
- À droite : l'action principale de l'écran (`.btn.prim`).
- Pas de surtitre décoratif, pas de phrase d'accroche, pas d'illustration. Sur téléphone l'en-tête tient
  en 2 lignes environ et les données sont visibles sans défiler.

## 3. Vue de travail

- Suivre le déroulé réel de l'écran (étapes, objets, états). Exemple : onglets de contexte
  (`.onglets`, `role="tablist"`) puis grille `.travail` : liste ou tableau principal à gauche, détail /
  saisie / schéma à droite (ou formulaire étroit à gauche et résultats à droite).
- Le plus gros, le plus gras et le plus à gauche, c'est la valeur métier (code, résultat, échéance), pas
  le titre de page.
- Les grilles sont pilotées par les données : `repeat(auto-fit, minmax(min(100%, 240px), 1fr))`, pas
  « 3 cartes » ni « 4 tuiles d'indicateurs ». Un chiffre n'est affiché que s'il déclenche une action et
  se compare à une référence (seuil, échéance, norme).
- Les tableaux prennent toute la largeur disponible.

## 4. Composants

| Composant | Classes | Règles |
|---|---|---|
| Bouton | `.btn` + `.prim` `.discret` `.danger` `.petit` `.icone` | `min-height: var(--cible)` ; une seule `.prim` par zone ; `aria-pressed` pour une bascule ; `.danger` toujours avec un libellé explicite (« Supprimer le relevé »), surtout en palette signal où primaire et danger sont tous deux rouges |
| Champ | `.champ` (label englobant) + input/select/textarea ; `.formulaire` (grille) | libellé visible toujours, `font-size: max(16px, var(--corps))`, rayon borné |
| Carte | `.carte` > `header` + `.corps` | une carte = un objet métier ; jamais de carte dans une carte : à l'intérieur, sections à plat |
| Liste groupée | `.groupe` > `header` (titre + `.compteur`) + `.rangee` | à préférer aux cartes ; en-tête plat |
| Rangée | `.rangee` > `.code` `.libelle`(+`small`) `.valeur` `.etat` ; `.rub.nok/res/cours/bloq/ok` | code mono à gauche, valeur alignée à droite (grise si vide, grasse si remplie), état en pastille |
| Rangée cliquable (liste + fiche) | `<a class="rangee" href="…">` ou `<button class="rangee" type="button">` | toute la rangée est la cible ; elle garde la couleur du texte, sans soulignement (seul `.code` reste en `--lien`) ; `aria-current="true"` sur la rangée dont la fiche est affichée (fond `--select`) ; jamais un lien dans une rangée cliquable |
| Pastille d'état | `.etat.e-ok/e-nok/e-res/e-cours/e-bloq` | libellé toujours présent ; vocabulaire fermé ; même mapping partout |
| Tableau | `.tableau` (+ `.empilable` sous 600px), `td.num`, `.unite` | en-têtes `--second` discrets, chiffres tabulaires à droite, unité écrite ; `data-l` pour l'empilement |
| Onglets | `.onglets` + `button[role=tab][aria-selected]` | soulignement `--prim` ; variantes de skin |
| Bandeau | `.bandeau.res/.nok/.cours/.ok` | état du système ou avertissement, liseré d'état, phrase concrète |
| Notification | `Apparence.toast(msg, type)` → `.toasts` `.toast` | sombre, centrée en bas, point coloré, 3 au plus, `role=status` ; 3,5 s (7 s si erreur) |
| Panneau Apparence | `.tiroir` `.opts` `.opt[aria-pressed]` `.nuancier` `.apercu-police` | rendu avec les composants de l'app, donc dans le thème en cours ; s'ouvre sous la barre haute ; boutons et options à `max(44px, var(--cible))` |
| Code / mono | `.mono`, `.rangee .code` | données uniquement (repères, adresses, heures, mesures, n° d'ordre) |
| Nombre | `.num` | `tabular-nums`, aligné à droite, sans retour à la ligne |

Icônes : un seul jeu au trait (24×24, `stroke: currentColor`, épaisseur 1.7, `aria-hidden="true"`), une
seule taille (18px dans la nav), seulement dans la navigation et les actions répétées. Glyphes d'action
tolérés s'ils sont constants et étiquetés (`aria-label`) : ☀ plein soleil, ✕ supprimer, ⎘ copier, ⬇ export.

Modale : réservée aux confirmations destructrices. Le reste : édition en ligne ou panneau latéral.

## 5. États d'écran

- **Vide** (`.vide`) : taille normale, aligné à gauche, discret, dit pourquoi et donne l'action exacte
  (« Aucune pièce réservée pour cet ordre. Réserver une pièce »). Jamais d'état vide géant centré.
- **Chargement** : seulement si l'attente dépasse ~300 ms ; anneau simple ou squelette de mise en page connue.
- **Erreur** : la cause, puis l'action suivante (« Hors ligne : enregistré sur l'appareil, envoi au retour
  du réseau »). Pas de « Oups ! ».
- **État système toujours visible** : hors ligne, enregistré, en attente d'envoi, date des données.

## 6. Textes de l'interface

- Vocabulaire du métier, repris des écrans d'origine ou des documents de l'utilisateur plutôt qu'inventé.
- Verbe + objet : « Enregistrer le relevé », « Réserver une pièce », pas « Valider » partout.
- En palette signal (lien, primaire et erreur rouges), pas de lien dans un message d'erreur : mettre l'action
  dans un bouton à côté du message.
- Accords gérés par une fonction, jamais « 0 action ouverte » ni un nombre seul sur une ligne :

```js
const nb = (n, un, plusieurs, aucun) => n === 0 ? (aucun || 'aucun ' + un) : n === 1 ? '1 ' + un : n + ' ' + (plusieurs || un + 's');
nb(0, 'projet');                                     // « aucun projet »
nb(3, 'action ouverte', 'actions ouvertes', 'aucune action ouverte');
```

- Typographie française : espace insécable avant `: ; ? !`, guillemets « », casse de phrase, dates
  `01/12`, nombres `4,2`. Pas de tiret cadratin : deux-points, parenthèses ou virgule.
- Empêcher les coupures absurdes : `white-space: nowrap` sur les couples nombre + unité et sur les pastilles.

## 7. Accessibilité (rappel)

Lien d'évitement `.evitement` ; `:focus-visible` 3px `--focus` ; zone principale `<main id="contenu"
tabindex="-1">` ; `aria-current` sur la rubrique active ; `aria-live="polite"` sur les notifications et
les compteurs mis à jour ; contrôles de bascule en `aria-pressed` ; panneau Apparence au clavier (Échap
ferme, focus rendu) ; menu du téléphone fermé hors de l'ordre de tabulation (`visibility:hidden`), focus
envoyé au premier lien à l'ouverture et rendu au bouton à la fermeture ; `prefers-reduced-motion` coupe toute
animation ; transitions de 150 ms sur la couleur seulement ; aucune action visible seulement au survol, et
tout `:hover` sous `@media (hover:hover)` (sinon il reste « collé » au doigt sur tablette).

**Contraste forcé** (Windows, contraste élevé) : le système remplace les couleurs de fond, donc les points
d'état, le nuancier et la barre de la rubrique active disparaîtraient. `composants.css` contient un bloc
`@media (forced-colors: active)` : points en `CanvasText`, rubrique active, option choisie et rangée choisie
soulignées par un contour `Highlight`. Tout nouveau repère porté par un fond seul y prend sa ligne.

## 8. Téléphone et impression

- 390px sans défilement horizontal : `min-width: 0` sur les enfants de grille, `overflow-wrap: anywhere`
  sur les noms longs, tableaux `.empilable`, textes de boutons secondaires masqués (`.btn .txt`) avec
  `aria-label` conservé.
- Impression : barres, menu, tiroir, notifications et boutons masqués ; palette papier forcée en fin de
  `couleurs.css` (tous les jetons, y compris sélection et états : une page imprimée depuis cockpit reste
  lisible) ; zoom Aa annulé.
