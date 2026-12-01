# Intégration : persistance par utilisateur, sans flash

Sommaire : 1. Principe · 2. Page statique (localStorage seul) · 3. Apps Script (HtmlService) ·
4. App web avec serveur (Node, PHP, Python…) · 5. Frameworks (React, Vue, Svelte) · 6. API de `apparence.js` ·
7. Tests à écrire

## 1. Principe

| Réglage | Portée | Stockage |
|---|---|---|
| couleurs, skin, police, densité, disposition | **compte** (suit l'utilisateur sur tous ses appareils) | serveur si l'app en a un, + cache localStorage |
| plein soleil ☀, taille Aa | **appareil** | localStorage seulement |

Quatre protections, du plus tôt au plus tard, pour qu'il n'y ait **jamais** d'attribut invalide ni de flash :

1. Défauts de l'app écrits en dur sur `<html>` dans le HTML statique.
2. Script anti-flash en tête de `<head>` (`assets/kit/anti-flash.html`, à copier tel quel) : applique le
   cache local, le plein soleil et la taille Aa avant le premier rendu.
3. `Apparence.demarrer()` valide chaque valeur contre `AXES` (côté navigateur).
4. Le serveur nettoie contre sa liste blanche et complète avec le défaut de l'app.

En plus, le premier bloc de `couleurs.css` vise `:root` seul : une valeur inconnue retombe sur atelier.

## 2. Page statique (localStorage seul)

```html
<html lang="fr" data-c="atelier" data-s="moderne" data-p="inter" data-d="confort" data-n="cote" data-sombre="cockpit">
<head>
  <meta charset="utf-8">
  <script>/* contenu de assets/kit/anti-flash.html, clé changée en 'monapp:apparence' */</script>
  <link rel="stylesheet" href="ui/jetons.css"> <!-- puis couleurs, skins, polices, composants -->
</head>
<body>
  …
  <script src="ui/apparence.js"></script>
  <script src="ui/menu.js"></script> <!-- menu du téléphone : sans lui, le bouton ☰ est inerte -->
  <script>Apparence.demarrer({ cle: 'monapp:apparence', echantillon: 'Aa Il1 0O OT-2612' });</script>
</body>
```

**Préférence sombre du système.** Sans choix mémorisé (ni sur l'appareil, ni dans le compte),
`matchMedia('(prefers-color-scheme: dark)')` peut présélectionner la palette sombre de l'app, nommée par
`data-sombre` sur `<html>` (cockpit dans le kit). Règles :

- c'est un **défaut seulement** : jamais par-dessus un choix enregistré ni un choix du compte (`initial`) ;
- rien n'est écrit tant que l'utilisateur n'a rien choisi ; dès qu'il choisit, son choix est mémorisé et la
  préférence du système n'est plus consultée ; aucun écouteur sur ses changements ;
- sans `data-sombre`, rien ne se passe (la plupart des apps de bureau restent claires) ;
- le script anti-flash et `apparence.js` appliquent la même règle, l'un avant le premier rendu, l'autre au
  démarrage ;
- avec un serveur : n'écrire `data-sombre` (ou passer `initial: null`) que si le compte n'a encore rien
  enregistré.

`localStorage` peut être refusé (iframe sandbox, navigation privée, quota plein) : `apparence.js` écrit
toujours d'abord en mémoire, le réglage vaut alors pour la session, sans erreur.

## 3. Apps Script (HtmlService)

Serveur, `Apparence.gs` (liste blanche **identique** à `AXES` de `apparence.js`, même ordre) :

```js
var AXES_APPARENCE_ = {
  c: ['atelier', 'signal', 'cockpit', 'controle', 'etudes', 'soleil', 'foret'],
  s: ['moderne', 'classique', 'industriel', 'epure', 'arrondi'],
  p: ['inter', 'dmsans', 'plex', 'atkinson', 'source', 'barlow', 'hanken', 'systeme'],
  d: ['compacte', 'confort', 'tactile'],
  n: ['cote', 'haut']
};
var APPARENCE_DEFAUT_ = { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' }; // par application
var CLE_APPARENCE_ = 'monapp.apparence';

function nettoyerApparence_(o, base) {
  var r = {};
  Object.keys(AXES_APPARENCE_).forEach(function (k) {
    r[k] = o && AXES_APPARENCE_[k].indexOf(o[k]) >= 0 ? o[k] : base[k];
  });
  return r;
}
function lireApparence() {
  var o = null;
  try { o = JSON.parse(PropertiesService.getUserProperties().getProperty(CLE_APPARENCE_) || 'null'); } catch (e) { o = null; }
  return nettoyerApparence_(o, APPARENCE_DEFAUT_);
}
/** Mise à jour partielle : une valeur inconnue ou absente garde la valeur actuelle. */
function enregistrerApparence(x) {
  var r = nettoyerApparence_(x, lireApparence());
  PropertiesService.getUserProperties().setProperty(CLE_APPARENCE_, JSON.stringify(r));
  return r;
}
```

`UserProperties` est propre à chaque utilisateur et le suit partout. Le droit nécessaire est la simple
lecture de l'app : chacun règle **son** apparence.

Injection dans la page (évite un aller-retour et le flash) :

```js
function doGet() {
  var t = HtmlService.createTemplateFromFile('page');
  // Échapper « < » : une valeur piégée en UserProperties ne doit pas pouvoir fermer le <script>.
  t.a = lireApparence();       // valeurs de la liste blanche seulement : sûres dans un attribut (<?= ?> échappe)
  t.amorce = JSON.stringify({ apparence: t.a }).replace(/</g, '\\u003c');
  return t.evaluate().setTitle('Mon app').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
```

```html
<!-- page.html -->
<html lang="fr" data-c="<?= a.c ?>" data-s="<?= a.s ?>" data-p="<?= a.p ?>" data-d="<?= a.d ?>" data-n="<?= a.n ?>">
<!-- garder aussi le script anti-flash (plein soleil, taille Aa : réglages de l'appareil) -->
<script>window.AMORCE = <?!= amorce ?>;</script>
…
<script>
  Apparence.demarrer({
    cle: 'monapp:apparence',
    defaut: { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' },
    initial: window.AMORCE.apparence,               // le compte l'emporte sur le cache local
    serveur: { enregistrer: function (v) {
      return new Promise(function (ok, ko) {
        google.script.run.withSuccessHandler(ok).withFailureHandler(ko).enregistrerApparence(v);
      });
    } }
  });
</script>
```

Si le CSS est inliné dans un `<style>` par une étape de construction : refuser tout CSS contenant
`</style` ; garder l'ordre jetons → couleurs → skins → polices → composants. L'iframe HtmlService peut
refuser `localStorage` : le repli mémoire de `apparence.js` couvre ce cas.

Tester la liste blanche : `node <skill>/scripts/verifier-axes.mjs ui --js=ui/apparence.js --serveur=Apparence.gs`.

## 4. App web avec serveur

Même contrat : une route `GET /api/moi/apparence` (lecture nettoyée) et `PUT /api/moi/apparence`
(nettoyage + mise à jour partielle), stockage dans la table des préférences de l'utilisateur.

```js
// Node (Express) : liste blanche partagée, idéalement importée d'un fichier JSON commun au navigateur.
import AXES from './apparence-axes.json' with { type: 'json' };
const nettoyer = (o, base) => Object.fromEntries(Object.keys(AXES).map((k) => [k, AXES[k].includes(o?.[k]) ? o[k] : base[k]]));
app.put('/api/moi/apparence', async (req, res) => {
  const actuel = nettoyer(await prefs.lire(req.user.id, 'apparence'), DEFAUT_APP);
  const r = nettoyer(req.body, actuel);
  await prefs.ecrire(req.user.id, 'apparence', r);
  res.json(r);
});
```

Rendu serveur (SSR, gabarit) : écrire directement les attributs du compte sur `<html>` ; le script
anti-flash reste utile pour le plein soleil (réglage d'appareil). Côté navigateur :
`serveur: { enregistrer: (v) => fetch('/api/moi/apparence', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }).then((r) => { if (!r.ok) throw new Error(r.status); }) }`.

Un échec d'enregistrement affiche « Apparence non enregistrée sur le serveur : … Elle reste active sur
cet appareil. » (notification `nok`), sans annuler le choix.

## 5. Frameworks (React, Vue, Svelte)

- Les attributs vivent sur `document.documentElement`, **pas** dans l'état d'un composant : un seul
  propriétaire (`apparence.js`), pas de re-rendu de l'arbre à chaque changement.
- Charger les CSS du kit en global (pas en CSS modules : les sélecteurs `:root[data-…]` doivent rester tels quels).
- Écouter `document.addEventListener('apparence:change', e => …)` pour ce qui lit un jeton en JS
  (graphiques, canvas) ; `e.detail` = `{ valeurs, soleil, source }`.
- Tailwind éventuel : mapper les couleurs du thème sur les variables (`colors: { prim: 'var(--prim)' }`) et
  interdire la palette par défaut, sinon les classes `bg-indigo-500` reviennent.

## 6. API de `apparence.js`

| Appel | Effet |
|---|---|
| `Apparence.demarrer({ cle, defaut, initial, serveur, echantillon, pied, barre })` | lit défaut / compte / cache (et la préférence sombre du système si `data-sombre`), pose les attributs, branche les boutons `data-apparence` ; `barre` = sélecteur de la barre haute sous laquelle s'ouvre le panneau (`.haut`) |
| `Apparence.appliquer(partiel, { enregistrer, retirerSoleil, source })` | applique un choix partiel validé ; enregistre (local immédiat, serveur à 600 ms) |
| `Apparence.courant()` / `Apparence.defaut()` | copie du choix courant / du défaut de l'app |
| `Apparence.reinitialiser()` | revient au défaut de l'app, retire ☀ |
| `Apparence.ouvrirPanneau()` / `fermerPanneau()` / `basculerPanneau()` | tiroir non modal ouvert sous la barre haute (Aa, ☀ et Apparence restent cliquables) ; Échap ferme, le focus revient au bouton |
| `Apparence.soleil.basculer(on?)` / `.actif()` | plein soleil de l'appareil |
| `Apparence.taille.suivante()` / `.appliquer()` | taille Aa de l'appareil |
| `Apparence.texteChoix()` | « Couleurs : Atelier · Skin : Moderne · … » (bouton « Copier mon choix ») |
| `Apparence.toast(message, type)` | notification (types : '', 'nok', 'info') |
| `Apparence.AXES`, `Apparence.PRESETS` | listes de valeurs et préréglages (à adapter par app) |
| évènement `apparence:change` | émis à chaque changement (`detail.valeurs`, `detail.soleil`, `detail.source`) |

Boutons reconnus partout dans la page : `data-apparence="panneau" | "soleil" | "taille"`.

`menu.js` (sans API) : branche chaque bouton `.menu-mobile[aria-controls]` sur son menu `.lateral` (tiroir sous
760 px, voile, Échap, focus sur le premier lien à l'ouverture et rendu au bouton à la fermeture).

## 7. Tests à écrire dans l'app

- Liste du navigateur = liste du serveur (`verifier-axes.mjs`, ou test unitaire équivalent).
- Serveur : valeur inconnue remplacée (`{ c:'soleil', s:'pirate' }` → s reste l'ancienne), réglage propre à
  chaque utilisateur, injection `</script>` neutralisée.
- Navigateur (Playwright) : préréglage → attributs attendus ; option du panneau → attribut ; ☀ → `data-c=soleil`,
  `aria-pressed=true`, second appui → palette du compte ; rechargement → choix conservé sans flash ;
  `localStorage.setItem` qui lève → réglage appliqué pour la session ; 390px sans défilement horizontal
  pour toutes les combinaisons ; captures dans plusieurs palettes.
- Préférence sombre (Playwright `colorScheme: 'dark'`) : sans stockage → palette `data-sombre` dès le
  premier rendu et rien d'écrit en localStorage ; avec un choix mémorisé clair → le choix l'emporte ; avec
  `initial` du compte → le compte l'emporte ; après un choix dans le panneau, recharger en sombre garde le choix.
- Menu du téléphone à 390 px, dans les deux dispositions (`cote` et `haut`) : ☰ ouvre le tiroir (x = 0),
  le focus va au premier lien, Échap le referme et rend le focus ; menu fermé, aucun Tab ne s'arrête hors écran.
- Panneau ouvert : Aa, ☀ et Apparence restent visibles et cliquables (le panneau commence sous la barre).
- Impression depuis cockpit : fond blanc, ligne choisie et pastilles lisibles.
