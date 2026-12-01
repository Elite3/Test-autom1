# Polices, densités, plein soleil, taille Aa

## Polices proposées

| id | Libellé | `--police` | `--mono` | Pour quoi |
|---|---|---|---|---|
| `inter` | Inter | Inter | défaut | **défaut du système de référence** (bureau et terrain) : neutre, chiffres lisibles |
| `dmsans` | DM Sans + Manrope | DM Sans (titres Manrope via `--police-titre`) | défaut | apps de référence, titres plus marqués |
| `plex` | IBM Plex Sans | IBM Plex Sans | IBM Plex Mono | technique, bureau d'études, bureau |
| `atkinson` | Atkinson Hyperlegible | Atkinson Hyperlegible | défaut | terrain, plein soleil, basse vision (I l 1 et 0 O bien distincts) |
| `source` | Source Sans 3 | Source Sans 3 | défaut | affichage dense |
| `barlow` | Barlow | Barlow | défaut | signalétique, écrans industriels |
| `hanken` | Hanken Grotesk | Hanken Grotesk | défaut | sobre, documents |
| `systeme` | Police du système | system-ui… | ui-monospace… | hors ligne, poids minimal, aucun chargement |

Mono par défaut (`jetons.css`) : `'JetBrains Mono', ui-monospace, Consolas, Menlo, monospace` (JetBrains en
premier : chargée par la page, elle serait sinon remplacée par la mono du système sur macOS et iOS). Repli de
`--police` sans attribut : `Inter, system-ui, …`.

Défaut d'une app : `inter`, comme le système de référence de l'utilisateur. S'en écarter seulement sur une
contrainte d'usage écrite (atkinson pour basse vision ou plein soleil, plex pour un bureau d'études, source
pour du très dense, systeme hors ligne), jamais par goût.

## Chargement

- Ne proposer dans `AXES.p` que des polices réellement chargées par la page. Sinon l'aperçu ment.
- Google Fonts (lien complet dans `assets/kit/demo.html`) : `preconnect` vers `fonts.googleapis.com` et
  `fonts.gstatic.com`, `display=swap`, seulement les familles de `AXES.p` (+ Manrope pour les titres de
  dmsans, JetBrains Mono et IBM Plex Mono) et seulement les graisses 400, 600 et 700 (Manrope : 700).
- Hors ligne ou intranet : auto-héberger les `woff2` et déclarer des `@font-face` dans `polices.css`
  (c'est un fichier de thème : les noms de famille y sont permis).
- Apps Script HtmlService : le lien Google Fonts fonctionne dans la page servie ; le CSS inliné ne doit
  jamais contenir la chaîne `</style`.
- Pour une app très légère, réduire `AXES.p` à 2 ou 3 polices (ex. systeme, atkinson, plex) et supprimer
  les blocs correspondants dans `polices.css` (puis `verifier-axes.mjs`).

## Échelle typographique

- Deux tailles de texte courant : `--corps` et `--second`. Titres : h2 = `--titre`, h1 = `--titre + 5px`
  (24px en confort, 28px au plus).
- Rien sous 12px. Pas de micro-libellés gris de 9 à 11px.
- `font-variant-numeric: tabular-nums` sur toute colonne ou valeur chiffrée ; nombres alignés à droite ;
  unité écrite à côté de la valeur (`.unite`).
- Mono réservée aux données : repères (FT-201), adresses (%IW1.2), codes, numéros d'ordre, heures, mesures.
- 2 à 3 graisses avec un rôle : 400 texte, 600 libellés et valeurs clés, 700 titres et boutons industriels.
- Letter-spacing négatif léger possible sur les grands titres (-0.3 à -1px), jamais sur le texte courant.

## Densités

| id | Libellé | corps | second | titre | cible | esp |
|---|---|---|---|---|---|---|
| `compacte` | Plus d'infos à l'écran | 13 | 12 | 16 | 32 | 8 |
| `confort` | Équilibrée (défaut, valeurs de jetons.css) | 15 | 13 | 19 | 40 | 12 |
| `tactile` | Gros boutons, gants | 17 | 15 | 21 | 52 | 14 |

La densité change aussi les cibles : tout élément touchable suit `--cible` (ou `calc(var(--cible) - 6px)`
pour un bouton « petit »). Là où l'accessibilité l'exige (actions de notification, bandeaux, panneau),
imposer un plancher : `min-height: max(44px, var(--cible))` (le kit le fait pour tous les boutons et options
du panneau `.tiroir`). Jamais de cible sous 24px (WCAG 2.5.8) : la compacte (32px, boutons petits à 26px) reste
au-dessus. Agrandir une zone de clic sans changer le visuel : pseudo-élément `::after` en `inset` négatif.

`confort` doit rester dense (beaucoup d'informations par écran, rangées serrées) sans descendre sous 13px.

## Plein soleil ☀ (réglage de l'APPAREIL)

- Bouton `data-apparence="soleil"` (glyphe ☀ + `aria-label`, `aria-pressed`). Clé `<cle>:soleil` en
  localStorage ('1'/'0').
- Pose `data-c="soleil"` **par-dessus** la palette du compte sans l'écraser : un second appui rend la
  palette choisie. Choisir une palette ou un préréglage dans le panneau retire ☀.
- La palette soleil impose `--trait-min:2px` ; `polices.css` monte `--cible` à 56px sauf en compacte.
- Bouton actif : fond `--res-f`, bordure `--res` (`.btn[aria-pressed=true]`).

## Taille Aa (réglage de l'APPAREIL)

- Bouton `data-apparence="taille"` : cycle auto → 90 → 100 → 115 → 130 → 150 %. Clé `<cle>:taille`.
- Auto = 100 %, sauf à la souris (`pointer:fine`) sur un écran d'au moins 1500px : proportionnel à la
  largeur, plafonné à 150 %.
- Applique `--ech` et la classe `.ech` sur `<html>` ; seul `.page` est zoomé (`zoom: var(--ech)`), la coque
  garde sa taille. Annulé à l'impression. Notification « Taille d'affichage : N % ».
- Le script anti-flash (`assets/kit/anti-flash.html`) pose déjà `--ech` et `.ech` avant le premier rendu :
  pas de saut de zoom sur une page lente.
- Le libellé « Aa » n'est jamais mis en capitales (`text-transform:none`, même en skin industriel).
- Masquer le bouton sur téléphone si la place manque.

## Texte du panneau

« Enregistré pour votre compte, sur tous vos appareils. Le plein soleil et la taille Aa valent pour cet
appareil seulement. » (sans serveur : « Enregistré sur cet appareil. »). Dire où le choix est gardé
évite les surprises quand l'utilisateur change d'appareil.
