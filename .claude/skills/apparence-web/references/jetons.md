# Contrat de jetons (liste exhaustive)

Tout composant n'utilise QUE ces variables. Qui les fixe : **J** = `jetons.css` (défaut), **C** = palette
(`couleurs.css`), **S** = skin (`skins.css`), **P** = police, **D** = densité (`polices.css`), **JS** = `apparence.js`.

## Couleurs (C : chaque palette définit les 23)

| Jeton | Rôle | Usage typique |
|---|---|---|
| `--fond` | fond de page | `body`, `.app` ; texte des notifications sombres |
| `--panneau` | surface secondaire | survol, en-têtes de groupe, carte en skin épuré |
| `--carte` | surface des objets | cartes, champs, barre haute, menu latéral, tiroir |
| `--bord` | filets et bordures | toutes les bordures |
| `--texte` | texte principal | texte, fond des notifications (inversé) |
| `--discret` | texte atténué | méta, libellés de champ, en-têtes de tableau |
| `--prim` | action principale, repère actif | bouton primaire, barre d'onglet active, repère de nav |
| `--prim-texte` | texte sur `--prim` | libellé du bouton primaire |
| `--entete` / `--entete-texte` | barre d'en-tête colorée facultative | bandeau de marque si l'app en veut un |
| `--lien` | liens, boutons discrets, codes | `a`, `.btn.discret`, `.rangee .code`, rubrique active |
| `--focus` | contour de focus | `:focus-visible` |
| `--select` | élément sélectionné / actif | rubrique active, ligne choisie, survol des boutons discrets |
| `--ok` `--ok-f` | conforme, fait (vert) | pastille, liseré, point d'état |
| `--nok` `--nok-f` | non conforme, en retard, erreur (rouge) | idem, bouton danger, message d'erreur |
| `--res` `--res-f` | réserve, attente, aujourd'hui (ambre) | idem, bandeau hors ligne, bouton ☀ actif |
| `--cours` `--cours-f` | en cours, information (bleu) | idem, notification info |
| `--bloq` `--bloq-f` | bloqué, à valider (violet) | idem ; le violet ne sert à rien d'autre |

Chaque palette pose aussi `color-scheme` (light/dark) pour les contrôles natifs et les barres de défilement.

## Formes (J par défaut = skin moderne ; S les surcharge)

| Jeton | Défaut | Rôle |
|---|---|---|
| `--r-carte` | 12px | rayon des cartes, groupes, conteneurs |
| `--r-btn` | 10px | rayon des boutons, liens de nav, onglets |
| `--r-pastille` | 999px | rayon des pastilles d'état et compteurs (2px en classique/industriel) |
| `--trait` | 1px | épaisseur de bordure voulue par le skin (0 en épuré) |
| `--trait-min` | 1px | plancher imposé par la palette (2px en plein soleil) |
| `--bord-etat` | 4px | liseré coloré d'état (`.rub`, `.bandeau`) ; 6px en industriel |
| `--ombre` | 0 1px 2px rgba(0,0,0,.08) | relief des cartes ; `none` en épuré et industriel |
| `--ombre-flottant` | 0 8px 30px rgba(0,0,0,.2) | vraie superposition seulement : tiroir, menu mobile, notification |
| `--reflet` `--creux` `--enfonce` | none | reliefs du skin classique (bouton, champ, bouton pressé) |
| `--casse` | none | `text-transform` des boutons et onglets (uppercase en industriel) |
| `--graisse-btn` | 600 | `font-weight` des boutons (700 en industriel) |
| `--espacement-btn` | 0 | `letter-spacing` des boutons (.05em en industriel) |

## Typographie et densité

| Jeton | Défaut | Fixé par | Rôle |
|---|---|---|---|
| `--police` | Inter, system-ui… | P | texte |
| `--police-titre` | `var(--police)` | P (dmsans → Manrope) | h1-h3, marque |
| `--mono` | 'JetBrains Mono', ui-monospace… | P (plex, systeme) | repères, codes, heures, mesures |
| `--corps` | 15px | D | texte courant |
| `--second` | 13px | D | méta, libellés, tableaux, pastilles (jamais plus petit) |
| `--titre` | 19px | D | h2 ; h1 = `calc(var(--titre) + 5px)` (24px en confort) |
| `--cible` | 40px | D, et soleil | hauteur minimale de tout élément touchable |
| `--esp` | 12px | D | espacement de base des grilles |

## Divers

| Jeton | Fixé par | Rôle |
|---|---|---|
| `--mix-clair` / `--mix-sombre` | J (#FFF / #000) | seuls « blanc » et « noir » autorisés hors palettes, dans `color-mix()` |
| `--duree` | J (.15s) | durée des transitions de retour d'état |
| `--ech` + classe `.ech` sur `<html>` | JS | zoom de `.page` (taille Aa) |

## Idiomes à réutiliser

- **Bordure avec plancher** : `border: max(var(--trait), var(--trait-min), 1px) solid var(--bord)` pour ce
  qui doit toujours avoir un trait (boutons, champs) ; `max(var(--trait), var(--trait-min))` sans `1px`
  pour ce que le skin épuré peut rendre sans cadre (cartes, groupes). Le skin choisit l'épaisseur, la
  palette plein soleil impose un minimum, sans que l'un connaisse l'autre.
- **Teintes dérivées** sans nouveau jeton : survol `color-mix(in srgb, var(--select) 45%, transparent)`,
  en-tête de groupe `color-mix(in srgb, var(--panneau) 50%, var(--carte))`, voile
  `color-mix(in srgb, var(--mix-sombre) 40%, transparent)`, primaire survolé
  `color-mix(in srgb, var(--prim) 88%, var(--mix-sombre))`.
- **Texte sur fond d'état plein** : `color: var(--fond)` (s'inverse avec la palette).
- **currentColor** pour la bordure et le point des pastilles : une seule classe `.e-x` colore tout.
- **Rayons bornés** : champs `min(var(--r-btn), 12px)` (les pilules du skin arrondi ne déforment pas les
  champs) ; rayons imbriqués `max(calc(var(--r-carte) - 2px), 0px)`.
- **Spécificité** : une règle qui doit battre les variantes de skin se double d'un sélecteur
  `:root[data-s] .composant`.
- **Règle croisée** entre axes : la placer dans le fichier de l'axe qu'elle modifie
  (ex. `:root[data-c=soleil]:not([data-d=compacte]){--cible:56px}` dans `polices.css`).
- **Aperçu local** : `[data-apercu-c=nom]` et `[data-apercu-p=nom]` appliquent une palette ou une police à
  un sous-arbre (nuancier du panneau, planche des palettes). Les skins et la disposition, eux, ne
  s'appliquent qu'à la page entière.

## Lire un jeton depuis JS (graphique, canvas)

```js
const css = getComputedStyle(document.documentElement);
const couleurOk = css.getPropertyValue('--ok').trim();
document.addEventListener('apparence:change', redessiner); // re-lire après chaque changement
```
