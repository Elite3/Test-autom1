# Catalogue anti « look IA » (web apps métier)

Sommaire : 0. Principe · 1. Ce que l'utilisateur rejette en priorité · 2. Couleurs · 3. Typographie ·
4. Formes · 5. Contenu et texte · 6. Mise en page · 7. Interactions · 8. Ce qui donne une identité ·
9. Faux positifs · 10. Balayage grep · 11. Checklist de revue

Les codes (C1, T2…) sont ceux affichés par `scripts/detecter-look-ia.mjs`.

## 0. Principe

Un « look IA », c'est l'ensemble des valeurs par défaut que personne n'a choisies : Tailwind/shadcn tels
quels, une landing page SaaS, le ton marketing. Chaque marqueur pris seul est défendable ; c'est leur
accumulation sans raison métier qui fait générique.

- **Test « cache le logo »** : sans le nom de l'app, devine-t-on le métier (ordre de maintenance, relevé,
  inventaire) ? Sinon l'écran est générique.
- **Règle de revue** : tout choix visuel se justifie par une contrainte d'usage (soleil, gants, réseau
  absent, double écran, lecture de chiffres). Sinon on revient au jeton neutre.

## 1. Ce que l'utilisateur rejette en priorité

Constaté sur ses propres écrans ; à vérifier sur chaque livraison :

- **H1** titre-slogan en deux tons qui occupe un quart de l'écran mobile (« Planning, / tout en un coup
  d'œil. ») → nom de l'écran, une ligne, un ton.
- **T4** surtitre avec petit trait de couleur au-dessus de chaque page (souvent coupé sous la barre fixe).
- Phrase d'intro qui paraphrase l'écran ; accroches marketing dans le menu (« Moins de clics. Plus de
  temps. »).
- **M1** hero avec dégradé et cercles concentriques décoratifs.
- **F4** tout dans des cartes bordées et arrondies sur fond gris très clair ; cartes en double bordure
  (en-tête gris + corps).
- État vide centré en gros caractères.
- **T7** micro-libellés gris de 9 à 11px partout.
- **T5** puces mono « Dossier », « Zone A » utilisées comme décoration.
- **X10** fautes générées : « 0 projet » cassé sur deux lignes, « 0 action ouverte », « tâche(s) ».
- Et surtout : **un design qui s'éloigne du workflow métier** (maquette de tableau de bord générique au lieu
  du déroulé réel, par exemple saisie → contrôle → rapport).

## 2. Couleurs

| Code | Symptôme | Pourquoi c'est un tic | Correction |
|---|---|---|---|
| C1 | dégradé violet/indigo/rose (`from-indigo-500`, `#6366F1`, `#8B5CF6`…) | couleurs par défaut de Tailwind, associées aux produits IA ; ne disent rien | aucun dégradé décoratif ; `--prim` uni d'une palette nommée ; le violet n'est que `--bloq` |
| C2 | texte en dégradé (`bg-clip-text`, `-webkit-background-clip:text`) | effet vitrine | `var(--texte)`, accent par la graisse ou la taille |
| C3 | néons, halos (`box-shadow: 0 0 30px`, `text-shadow`, cyan vif) | esthétique « cyber » vide, illisible au soleil | focus = contour net, alerte = fond `--nok-f` + liseré |
| C4 | sombre par défaut sans raison (`class="dark"`, `color-scheme: dark` sur `:root`) | « fait tech », pire choix en plein jour | clair par défaut ; sombre = palette nommée (cockpit), par défaut seulement si une contrainte d'usage écrite le justifie (poste de nuit, cabine) ; la préférence sombre du système peut la présélectionner tant que rien n'est choisi |
| C5 | pastels arc-en-ciel, une teinte par carte ou icône | la couleur ne signifie rien, l'œil apprend à l'ignorer | 90 % de neutres ; fonds teintés réservés aux 5 états |
| C6 | gris slate et couleurs en dur hors palette | personne ne les a choisis | tout par les jetons (`verifier-couleurs-en-dur.mjs`) |
| C7 | `--prim` partout (titres, icônes, bordures, liens) | plus rien ne ressort | une action primaire colorée par écran |

## 3. Typographie

| Code | Symptôme | Correction |
|---|---|---|
| T1 | Inter / Geist / Poppins / Plus Jakarta imposés sans choix | choisir pour l'usage (atkinson terrain, plex technique, source dense, system-ui hors ligne) ; Inter est légitime comme défaut choisi (c'est celui du système de référence) et comme option de l'axe Police |
| T2 | tailles de héros (`text-5xl+`, `clamp()` géant, ≥ 40px) | échelle bornée (13 / 15 / 19 px, h1 ≤ 28px) ; le plus gros élément est une donnée métier |
| T3 | graisse uniforme (tout en 500-600) | 400 texte, 600 libellés et valeurs clés, 700 titres / boutons industriels |
| T4 | surtitre en capitales espacées (« FEATURES ») | supprimer ; capitales seulement via `--casse` du skin industriel, de façon systématique |
| T5 | mono pour « faire tech » sur titres et badges | mono réservée aux codes, références, colonnes de valeurs |
| T6 | chiffres non tabulaires dans des tableaux | `tabular-nums`, alignement à droite, unité écrite (MPa, bar, mm) |
| T7 | micro-libellés < 12px | `--second` (12 à 15px selon la densité) |

## 4. Formes

| Code | Symptôme | Correction |
|---|---|---|
| F1 | `rounded-2xl` partout, rayons ≥ 16px en dur | rayon = jeton de skin, une valeur par rôle (industriel 0, classique 3-4, moderne 10-12, arrondi 20/999 assumé) |
| F2 | ombres diffuses (`shadow-lg/xl`, flou ≥ 20px) | `--ombre` ; ombre seulement pour une vraie superposition (tiroir, menu) ; sinon un trait ou rien |
| F3 | glassmorphism (`backdrop-filter`, blanc translucide) | fonds opaques : contraste stable, GPU de tablette ménagé, lisible au soleil |
| F4 | cartes dans des cartes | une carte = un objet ; sections à plat, intertitre et filet |
| F5 | bordure + ombre + rayon + fond teinté à la fois | un seul moyen de séparation par skin |
| F6 | orbes floues, grilles, grain, motifs à points en fond | le fond, c'est `--fond` |
| F7 | pastilles arrondies omniprésentes | voir M5 |
| F8 | logo en carré dégradé avec initiale ou ⚡ ✨ | nom de l'app en texte ou pictogramme métier sobre |

## 5. Contenu et texte

| Code | Symptôme | Correction |
|---|---|---|
| X1 | emojis décoratifs (« 🚀 Démarrer », « 📊 Statistiques », « 🎉 Bravo ») | interdits devant les titres, dans les notifications et les états vides ; glyphe d'action toléré s'il est constant, désigne une action, porte un `aria-label` et est au même endroit partout (☀ ✕ ⎘ ⬇) |
| X2 | ✨, « Magic », baguette | nommer l'action (« Proposer un libellé », « Remplir depuis le relevé précédent ») |
| X3 | une icône sur chaque titre et chaque ligne | icônes dans la navigation et les actions répétées seulement ; un jeu, une taille |
| X4 | texte marketing creux (seamless, boostez, en quelques clics, intuitif, puissant, fluide, Bienvenue sur…) | verbe + objet métier + chiffre ou date : « 3 relevés à reprendre avant le 05/12 » |
| X5 | tirets cadratins dans l'interface | deux-points, parenthèses, virgule, ou deux phrases |
| X6 | calques de l'anglais : Majuscule À Chaque Mot, guillemets droits, pas d'espace avant `: ; ? !`, triades (« Rapide. Simple. Fiable. »), « Pas X, mais Y », question rhétorique en titre | typographie française, casse de phrase, phrases déclaratives |
| X7 | Lorem, John Doe, Acme, « +12 % », « 99,9 % » | données d'exemple réalistes du domaine ; aucune tendance sans référence |
| X8 | « Oups ! », « Rien à voir ici 👀 » | dire pourquoi c'est vide ou ce qui a échoué, puis l'action suivante |
| X9 | « Search anything… ⌘K » sur une app de terrain | dire ce qu'on cherche : « N° d'ordre ou équipement » |
| X10 | « 0 projet », « 0 action ouverte » en dur, pluriel entre parenthèses (« tâche(s) ») | fonction d'accord (voir composants.md § 6) |

## 6. Mise en page

| Code | Symptôme | Correction |
|---|---|---|
| M1 | héros centré en accueil d'app, deux boutons d'appel | l'accueil montre le travail en cours (à reprendre, en retard, bloqué), aligné à gauche |
| M2 | grille de 3 cartes « fonctionnalités » | grille pilotée par les données, ou liste / tableau triable des vrais objets |
| M3 | bento, rangée de 4 tuiles d'indicateurs avec flèches | un chiffre seulement s'il déclenche une action et a une référence réelle |
| M4 | espace vide excessif, conteneur étroit sur des tableaux | densité réglable (`--esp`, `--corps`, `--cible`) ; tableaux pleine largeur |
| M5 | badges partout (Nouveau, Bêta, Pro, IA) | badge = état d'un objet, vocabulaire fermé, mapping constant |
| M6 | structure SaaS (carte « Passer à Pro », pied en 4 colonnes) | coque métier, aucune vente |
| M7 | une modale pour tout | édition en ligne ou panneau latéral ; modale = confirmation destructrice |

## 7. Interactions

| Code | Symptôme | Correction |
|---|---|---|
| I1 | animations gratuites (pulse, bounce, framer-motion, `hover:scale`, `transition-all`, > 200 ms, au défilement) | 150 ms au plus, couleur et opacité, retour d'état seulement ; `prefers-reduced-motion` ; spinner seulement au-delà de ~300 ms |
| I2 | compteurs qui défilent, texte qui s'écrit, confettis, squelettes pour 50 ms | affichage direct |
| I3 | actions révélées au survol | toujours visibles ; le survol embellit seulement, sous `@media (hover:hover)` |
| I4 | cibles trop petites | `--cible` : 32 compacte, 40 confort, 52 tactile, 56 plein soleil ; jamais sous 24px (WCAG 2.5.8) ; 44px au moins dans le panneau |

## 8. Ce qui donne une identité (leviers positifs)

1. Contraintes d'usage écrites d'abord (qui, où, avec quoi) : elles décident contraste, densité, cibles, police.
2. Hiérarchie par la donnée : valeur métier la plus grosse et la plus à gauche, comparée à son seuil.
3. Palettes nommées à intention (atelier, soleil, cockpit, controle, etudes, foret, signal).
4. Skins assumés qui ne fixent que des formes.
5. Axes indépendants (data-c/s/p/d/n), préréglages nommés par situation de travail.
6. Densité réglable.
7. Typographie choisie pour la lisibilité dans le contexte, chiffres tabulaires.
8. 5 états constants, chacun couleur + fond + libellé + forme.
9. Couleur rare : test en niveaux de gris, l'information reste lisible.
10. Texte concret : libellés métier, verbes d'action, dates et noms, aucun adjectif promotionnel.
11. La forme suit l'objet : un bornier est dessiné, un repère est en mono, une priorité est un point.
12. L'état réel du système est affiché (hors ligne, enregistré localement, date et source des données).

## 9. Faux positifs à ne pas sanctionner

- Violet utilisé comme état `--bloq`.
- Sombre si c'est une palette nommée et choisie (cockpit), ou un défaut justifié par une contrainte d'usage
  écrite (poste de nuit, cabine, app terrain lue longtemps), ou présélectionné par `prefers-color-scheme`
  tant que l'utilisateur n'a rien choisi.
- Teintes Tailwind (gris slate, sky, amber, violet-700) **dans `couleurs.css` seulement** : cockpit et
  `--bloq` les reprennent du système de référence (écart documenté dans palettes.md). Ailleurs, C6 s'applique.
- Tiret seul comme valeur vide d'une cellule (`valeur || '—'`) : ce n'est pas une phrase (le script l'ignore).
- Inter si c'est une option de l'axe Police.
- Rayon 20px ou 999px s'il vient du skin « arrondi » choisi.
- Dégradés du skin « classique » (règles `:root[data-s=classique]`).
- Glyphe d'action constant avec `aria-label`.
- Couleurs en dur dans `couleurs.css` (c'est leur place), ombres en dur dans `skins.css` / `jetons.css`.
- Capitales imposées par le skin industriel (`--casse`).
- « Libérez de la place sur l'appareil » (sens propre, pas marketing).
- Aperçu papier d'un document imprimable en blanc et noir (marquer la ligne `apparence-ok`).

## 10. Balayage grep (premier passage, à trier à la main)

```bash
rg -niP "linear-gradient|bg-gradient-to|from-(indigo|violet|purple)|bg-clip-text|backdrop-(filter|blur)|blur-3xl|rounded-(2xl|3xl)|shadow-(lg|xl|2xl)|text-[5-9]xl|grid-cols-3|tracking-widest|animate-(pulse|bounce|ping)|framer-motion|hover:scale|transition-all|group-hover:opacity|✨|[Ss]parkles|—|seamless|effortless|unlock|supercharge|boostez|révolution|en quelques clics|sans effort|Lorem|Acme|John Doe" --glob '!dist/**' --glob '!node_modules/**'
rg -nP "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]"            # emojis et symboles
```

Dans le navigateur : `document.querySelectorAll('.carte .carte, .card .card').length` (cartes imbriquées).

## 11. Checklist de revue (oui / non, 5 minutes, sur l'écran réel à 390 et 1440 px)

- [ ] Test « cache le logo » : on devine le métier. L'écran suit le déroulé réel.
- [ ] Titre = nom de l'écran ou de l'objet, une ligne, un ton ; pas de surtitre ni d'intro paraphrase.
- [ ] Sur téléphone, des données sont visibles sans défiler.
- [ ] Aucun dégradé décoratif, texte en dégradé, halo, verre dépoli ni orbe.
- [ ] Clair par défaut, sauf contrainte d'usage écrite ; le sombre est une palette nommée.
- [ ] Couleurs, rayons, ombres, polices et tailles passent par les jetons (`verifier-couleurs-en-dur.mjs` = 0).
- [ ] Au plus une action primaire colorée par écran ; écran à 90 % neutre.
- [ ] Couleur = état, toujours doublée d'un libellé ou d'une forme ; mapping des 5 états identique.
- [ ] Titre d'app ≤ 28px, rien sous 12px ; la donnée métier est l'élément le plus visible.
- [ ] Police choisie pour le contexte ; `tabular-nums` sur les nombres ; unités affichées ; mono = données.
- [ ] Un rayon et une ombre par rôle, définis par le skin ; pas de carte dans une carte.
- [ ] Pas d'emoji devant les titres ni dans les messages ; glyphes d'action constants et étiquetés ; pas de ✨.
- [ ] Icônes seulement dans la navigation et les actions répétées.
- [ ] Aucun mot marketing, aucun tiret cadratin, typographie française, pluriels accordés.
- [ ] États vides et erreurs : la cause, puis l'action suivante, en taille normale.
- [ ] Pas de héros centré ni de grille de 3 cartes ; l'accueil montre le travail en cours.
- [ ] Badges réservés aux états d'objets.
- [ ] État du système visible (hors ligne, enregistré, date des données).
- [ ] Compacte, confort et tactile testées ; cibles = `var(--cible)` (32 compacte, 40 confort, 52 tactile,
  56 soleil), jamais sous 24px (WCAG 2.5.8), 44px au moins dans le panneau.
- [ ] Aucune action seulement au survol ; `:hover` sous `@media (hover:hover)` ; animations ≤ 150 ms ;
  `prefers-reduced-motion` respecté.
- [ ] Contrastes AA vérifiés (`verifier-contrastes.mjs`), plein soleil essayé.
- [ ] Données d'exemple réalistes, aucun chiffre ni tendance inventé.
