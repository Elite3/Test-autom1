# Palettes

Source de vérité : `assets/kit/couleurs.css` (valeurs ci-dessous recopiées pour lecture ; en cas d'écart,
le CSS fait foi). Une palette porte ses couleurs ; **les 5 états gardent le même sens partout**.
Chaque palette a une intention écrite : on ne choisit jamais une palette « pour faire joli ».

## Vue d'ensemble

| id | Libellé | Intention | Choisir pour | `color-scheme` |
|---|---|---|---|---|
| `atelier` | Atelier | clair neutre chaud, bleu marine | défaut bureau, tout usage | light |
| `signal` | Signal | gris très clair, un accent rouge vif, en-tête blanc | apps de référence technique, marque à accent rouge (voir la mise en garde plus bas) | light |
| `cockpit` | Cockpit | sombre, bleu ciel, focus ambre | poste de nuit, cabine, salle de contrôle, longue lecture en faible lumière ; **sombre par défaut seulement si une contrainte d'usage écrite le justifie, jamais par goût** | dark |
| `controle` | Salle de contrôle | gris-bleu, surfaces moyennes | pupitre, supervision, écrans allumés toute la journée | light |
| `etudes` | Bureau d'études | papier blanc, traits et primaire noirs, sélection surligneur jaune | plans, nomenclatures, documents denses | light |
| `soleil` | Plein soleil | noir/blanc, sélection jaune, traits 2px, cibles 56px | extérieur, tablette au soleil, reflets ; activable d'une touche ☀ | light |
| `foret` | Forêt | vert sauge, focus ambre | ambiance calme, environnement, alternative à atelier | light |

## Valeurs

Ordre : fond, panneau, carte, bord, texte, discret, prim, prim-texte, entete, entete-texte, lien, focus, select.

| id | Surfaces et texte | Action et repères |
|---|---|---|
| atelier | `#FAFAF9 #F1F1EE #FFF #D4D4D2 #1A1A1A #595959` | prim `#1F3A5F`/`#FFF`, entete `#1F3A5F`/`#FFF`, lien `#1F3A5F`, focus `#1E40AF`, select `#DBE7F7` |
| signal | `#F6F7F9 #F0F1F4 #FFF #E2E4E9 #202126 #666A73` | prim `#C8091F`/`#FFF`, entete `#FFF`/`#202126`, lien `#C8091F`, focus `#C8416B`, select `#FFF0F2` |
| cockpit | `#0F141C #18202C #1F2937 #334155 #F1F5F9 #94A3B8` | prim `#38BDF8`/`#0F141C`, entete `#18202C`/`#F1F5F9`, lien `#38BDF8`, focus `#FBBF24`, select `#172A4A` |
| controle | `#D5DBE0 #C9D0D6 #E8ECEF #97A2AC #101417 #3B454D` | prim `#2B3640`/`#FFF`, entete `#2B3640`/`#FFF`, lien `#0B4F9E`, focus `#0B63CE`, select `#BFD3EA` |
| etudes | `#FFF #F4F4F1 #FFF #1A1A1A #0E0E0E #545454` | prim `#0E0E0E`/`#FFF`, entete `#FFF`/`#0E0E0E`, lien `#1F4FD8`, focus `#1F4FD8`, select `#FFF59E` |
| soleil | `#FFF #FFF #FFF #000 #000 #1F1F1F` (+ `--trait-min:2px`) | prim `#000`/`#FFF`, entete `#000`/`#FFF`, lien `#0033CC`, focus `#0047FF`, select `#FFE600` |
| foret | `#F3F5F1 #E6EBE3 #FFF #C3CCBE #17201A #4D5A50` | prim `#2F5D46`/`#FFF`, entete `#2F5D46`/`#FFF`, lien `#2F5D46`, focus `#B45309`, select `#D7E6DB` |

États (couleur / fond) :

| id | ok | nok | res | cours | bloq |
|---|---|---|---|---|---|
| atelier | `#1B7A40`/`#E6F4EA` | `#9B1C1C`/`#FDE8E8` | `#8A4B08`/`#FEF3C7` | `#1E40AF`/`#E0E9FB` | `#6D28D9`/`#EDE9FE` |
| signal | `#1F7A50`/`#EAF6EF` | `#B4081D`/`#FDE8EA` | `#8F5606`/`#FCF2DF` | `#2F5F96`/`#EDF3FC` | `#6D28D9`/`#EDE9FE` |
| cockpit | `#22C55E`/`#10291B` | `#F87171`/`#361515` | `#F59E0B`/`#33270A` | `#38BDF8`/`#0E2A3D` | `#C4B5FD`/`#261D42` |
| controle | `#1D6B3A`/`#D4E5D9` | `#A8120A`/`#F5D2CF` | `#7A5000`/`#F1E2B4` | `#0B4F9E`/`#D2E0F2` | `#5B3A8E`/`#E0D8EE` |
| etudes | `#146C2E`/`#E2F2E6` | `#B00020`/`#FBE0E4` | `#875500`/`#FFF3B0` | `#1F4FD8`/`#E1E8FB` | `#5E35B1`/`#ECE6F7` |
| soleil | `#005A1F`/`#C6EFD0` | `#A00000`/`#FFD0D0` | `#5E3A00`/`#FFDE7A` | `#003FB3`/`#CFE0FF` | `#4B1E8C`/`#E3D6FF` |
| foret | `#1B7A40`/`#E1F1E5` | `#A3261E`/`#F9E1DE` | `#8A4B08`/`#FBEFC9` | `#245A8C`/`#DFEAF5` | `#6A3D8F`/`#ECE3F3` |

En palette sombre (cockpit), les fonds `-f` sont sombres et les couleurs d'état claires.

### Écarts connus, à dire honnêtement

- **Teintes Tailwind par défaut.** `cockpit` reprend presque entièrement les gris slate, le bleu sky et
  l'ambre de Tailwind (`#334155`, `#94A3B8`, `#F1F5F9`, `#38BDF8`, `#F59E0B`, `#FBBF24`, `#22C55E`), et
  `--bloq:#6D28D9` (violet-700) sert dans atelier et signal. Ce sont les valeurs du système de référence,
  gardées telles quelles. Elles sont tolérées **dans `couleurs.css` seulement** (anti-look-ia.md § 9) :
  si l'app doit se démarquer, retoucher cockpit (gris moins bleutés, accent propre) plutôt que de réutiliser
  ces teintes ailleurs.
- **Signal : primaire, lien et erreur sont tous rouges** (`--prim` et `--lien` `#C8091F`, `--nok`
  `#B4081D`). Le bouton primaire ressemble au bouton danger et un lien à une erreur. Dans cette palette :
  distinguer `.btn.danger` par son libellé (« Supprimer le relevé ») et son contour, ne jamais mettre un
  lien dans un message d'erreur rouge, et préférer une action principale en libellé explicite. Si
  l'utilisateur l'accepte, faire porter `--lien` par un neutre foncé (ex. `#202126`) dans le bloc signal.
- **Controle : `--nok` assombri** de `#B3140B` (valeur d'origine) à `#A8120A` : l'origine donnait 4,46:1
  sur `--panneau` (bouton danger au survol, carte du skin épuré), sous l'AA.

## Contrastes mesurés (scripts/verifier-contrastes.mjs sur le kit)

- **Toutes les paires obligatoires passent l'AA** dans les 7 palettes (texte/fond, texte/carte,
  texte/panneau, texte/select, discret sur les 3 surfaces et sur select, prim-texte/prim, entete, lien sur
  carte/fond/select/panneau, notification inversée, 5 pastilles d'état, nok sur carte et panneau, texte sur
  les fonds res-f, ok-f, nok-f et cours-f des bandeaux, focus et prim à 3:1).
- **Plein soleil vise l'AAA (7:1)** : 3 pastilles restent entre 6 et 7:1 (AA atteint, AAA manqué) :
  ok/ok-f 6,71, nok/nok-f 6,09, cours/cours-f 6,67. Pour atteindre 7:1 si un client l'exige :
  assombrir les couleurs (ex. `--nok:#8A0000`) ou éclaircir les fonds `-f`, puis relancer le script.
- **Filets `--bord` sur `--carte`** : entre 1,3 et 2,2:1 sauf etudes et soleil. C'est voulu (filets
  discrets) et acceptable tant que le trait n'est pas le seul indice d'un composant : les champs ont un
  libellé, les boutons un fond ou un libellé. Ne pas s'en servir pour signaler un état.

## Règles pour créer ou modifier une palette

1. Copier un bloc proche, renommer `data-c` **et** `data-apercu-c`, définir les 23 jetons + `color-scheme`.
2. Partir de 90 % de neutres ; un seul accent fort (`--prim`), employé pour l'action et l'actif, jamais en
   aplat décoratif. Pas d'indigo/violet par défaut (le violet est réservé à `--bloq`).
3. Garder le sens des 5 états (vert, rouge, ambre, bleu, violet) ; seule la nuance change.
4. Si `--prim` est trop sombre ou trop saturé sur le fond (palette sombre), faire porter les repères fins
   (barre de nav, soulignement d'onglet) par `--lien` dans une règle `:root[data-c=nom] …`.
5. `node scripts/verifier-contrastes.mjs chemin/couleurs.css --palette=nom` : AA obligatoire.
6. Ajouter `['nom', 'Libellé', 'intention']` dans `AXES.c` (apparence.js) et dans la liste du serveur,
   puis `node scripts/verifier-axes.mjs`.
7. Contrôler à l'œil la planche (`demo.html`) : la palette apparaît automatiquement dans « Les palettes avec
   les mêmes composants ».

## Défauts suggérés par contexte

Défauts réels du système de référence de l'utilisateur (à reprendre tels quels sauf contrainte contraire) :

| Application | c | s | p | d | n |
|---|---|---|---|---|---|
| **Bureau** (poste fixe, souris) | atelier | moderne | inter | confort | cote |
| **Terrain** (tablette, téléphone) | cockpit | moderne | inter | tactile | haut |

Le terrain démarre en sombre parce que c'est une contrainte d'usage écrite de ces apps (cabine, début et fin
de journée, écran lu longtemps) ; le plein soleil reste à une touche (☀). Pour une nouvelle app terrain
sans cette contrainte, partir de `atelier` ou `soleil`.

Autres contextes :

| Contexte | c | s | p | d | n |
|---|---|---|---|---|---|
| Référence technique dense | signal | moderne | dmsans | confort | cote |
| Extérieur, plein jour | soleil | industriel | atkinson | tactile | haut |
| Supervision, pupitre | controle | classique | systeme | compacte | cote |
| Bureau d'études, plans | etudes | epure | hanken ou plex | compacte | haut |

Préférence sombre du système (`prefers-color-scheme: dark`) : elle peut présélectionner la palette sombre de
l'app (`<html data-sombre="cockpit">`), seulement tant que rien n'est choisi (voir integration.md § 2).
