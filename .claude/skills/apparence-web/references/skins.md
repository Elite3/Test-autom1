# Skins

Un skin fixe **la forme** : angles, épaisseur des traits, reliefs, casse, graisse des boutons, style des
onglets, des champs et de l'état actif dans la navigation. Jamais une couleur de palette : les reliefs
n'utilisent que du blanc ou du noir translucide (valables sur toutes les palettes) ou des `color-mix()`
sur les jetons.

Deux étages : les **jetons** dans `skins.css`, et les **règles propres** dans `composants.css`, en
sélecteurs `:root[data-s=nom] .composant`.

## Les 5 skins du kit

| id | Libellé | Description (panneau) | Jetons |
|---|---|---|---|
| `moderne` | Moderne | Plat, arrondi léger | r-carte 12, r-btn 10, r-pastille 999, trait 1, ombre 0 1px 2px .08 |
| `classique` | À l'ancienne | Reliefs, dégradés, biseaux | r-carte 4, r-btn 3, r-pastille 2, trait 1, ombre .22, `--reflet`, `--creux`, `--enfonce` |
| `industriel` | Industriel | Angles vifs, traits épais, majuscules | r 0, r-pastille 2, trait 2, bord-etat 6, ombre none, casse uppercase, graisse 700, espacement .05em |
| `epure` | Épuré | Sans cadres, boutons texte | r 8, trait 0, ombre none |
| `arrondi` | Arrondi | Pilules, ombres douces | r-carte 20, r-btn 999, trait 1, ombre 0 4px 14px .09 |

## Règles propres (composants.css)

- **classique** : bouton en dégradé `color-mix(carte 70 %, clair) → color-mix(carte 88 %, sombre)`, bordure
  assombrie, `box-shadow: var(--reflet)` ; bouton primaire en dégradé à trois arrêts sur `--prim` ;
  `:active` → `var(--enfonce)` ; champs `var(--creux)` ; en-tête de carte en dégradé carte → panneau ;
  onglet actif « papier » (fond carte, bordure 1px, bas couleur carte, `margin-bottom:-1px`).
- **industriel** : rubrique active sans fond, barre de repère de 5px carrée ; en-tête de carte sur
  `--panneau`, en capitales espacées (.04em) à `--second` ; pastilles à 2px (jeton `--r-pastille`).
  Les capitales sont légitimes ici parce qu'elles sont systématiques et choisies.
- **epure** : carte sans bordure sur `--panneau`, en-tête sans filet ; boutons non primaires sans fond ni
  bordure, couleur `--lien`, survol `--select` ; champs soulignés seulement (`border-width:0 0 2px`,
  rayon 0, fond transparent) ; rangées sans filet ; rubrique active sans fond.
- **arrondi** : boutons non primaires et non danger en pilule neutre
  (`color-mix(in srgb, var(--panneau) 70%, var(--carte))`, bordure `--bord` à 50 %) ; pas `--select`, qui est un
  surligneur jaune en Bureau d'études et Plein soleil et ferait ressortir « Annuler » plus que l'action
  primaire ; onglets sans filet, onglet actif en pilule sur `--select`.

## Garde-fous de forme

- Champs, recherche, listes déroulantes : `border-radius: min(var(--r-btn), 12px)` pour que le rayon 999
  du skin arrondi ne transforme pas un champ en pilule. Options du panneau : `min(var(--r-btn), 14px)`.
- Rayons imbriqués : `max(calc(var(--r-carte) - 2px), 0px)` pour un élément posé dans une carte.
- Bordures à plancher (voir jetons.md) : épuré (trait 0) garde quand même un trait de 2px en plein soleil.
- Les variantes de skin ne doivent jamais masquer une information : en épuré, un bouton reste repérable
  (couleur lien + libellé), un champ garde son soulignement et son libellé.

## Créer un skin

1. Bloc `:root[data-s=nom]{…}` dans `skins.css` avec au minimum `--r-carte`, `--r-btn`, `--r-pastille`,
   `--trait`, `--ombre` (et `--casse`, `--graisse-btn`, `--espacement-btn`, `--bord-etat` si différents).
2. Règles propres seulement si les jetons ne suffisent pas, dans `composants.css`, regroupées par
   composant (bouton, champ, carte, onglets, nav) pour rester lisibles.
3. Entrée `['nom', 'Libellé', 'description courte de la forme']` dans `AXES.s` + liste serveur.
4. Passer chaque palette avec le skin (bouton « Combinaison suivante » de la planche) et vérifier :
   contraste des reliefs en Cockpit, lisibilité en Plein soleil, aucun débordement à 390 px.
5. Nommer le skin par sa forme ou son époque (« Industriel », « À l'ancienne »), pas par un adjectif
   promotionnel.
