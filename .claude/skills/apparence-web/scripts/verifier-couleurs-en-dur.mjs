#!/usr/bin/env node
// Signale les valeurs d'apparence écrites en dur hors des fichiers de thème : couleurs (hex, rgb(), hsl(), oklch(),
// noms CSS), rayons, ombres, polices et tailles de texte. Vérifie aussi la séparation palette = couleurs seules,
// skin = formes seules. Code de sortie 1 s'il reste un signalement.
//
//   node verifier-couleurs-en-dur.mjs [chemins…] [--themes=jetons.css,couleurs.css,skins.css,polices.css]
//                                     [--ignorer=dossier1,dossier2] [--sans-noms] [--sans-formes]
//
// Raccourci font: chaque composante est lue (taille et famille en dur signalées séparément).
// Ombres : toute couche hors jeton (var(--ombre*), var(--reflet)…) est signalée, sauf un liseré dessiné sans flou
// (« inset 0 -3px 0 var(--prim) », anneau « 0 0 0 2px var(--x) »), qui est un trait et non une ombre.
// Échappatoire assumée : ajouter le commentaire « apparence-ok » (avec la raison) sur la ligne concernée.
import { lireArgs, listerFichiers, lire, fabriqueLigne, declarationsCss, cssDansHtml, jsDansHtml, sansCommentairesJs,
  couleursLitterales, formater, ligneDe, estToleree, EXT_CSS, EXT_JS, EXT_HTML } from './lib-analyse.mjs';
import { basename } from 'node:path';

const { chemins, options } = lireArgs(process.argv.slice(2));
const THEMES = new Set((options.themes || 'jetons.css,couleurs.css,skins.css,polices.css').split(',').map((s) => s.trim()));
const ignores = options.ignorer ? options.ignorer.split(',') : [];
const nommees = !options['sans-noms'];
const formes = !options['sans-formes'];

const PROPS_COULEUR = /^(color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|box-shadow|text-shadow|fill|stroke|caret-color|accent-color|text-decoration(-color)?|column-rule(-color)?|scrollbar-color|--.*)$/;
const JETONS_COULEUR = new Set(['--fond', '--panneau', '--carte', '--bord', '--texte', '--discret', '--prim', '--prim-texte', '--entete', '--entete-texte', '--lien', '--focus', '--select',
  '--ok', '--ok-f', '--nok', '--nok-f', '--res', '--res-f', '--cours', '--cours-f', '--bloq', '--bloq-f']);
const JETONS_FORME = new Set(['--r-carte', '--r-btn', '--r-pastille', '--trait', '--bord-etat', '--ombre', '--ombre-flottant', '--reflet', '--creux', '--enfonce', '--casse', '--graisse-btn', '--espacement-btn']);

const signalements = [];
const ajouter = (f, texte, pos, code, msg) => {
  if (estToleree(texte, pos)) return;
  signalements.push(formater(f, fabriqueLigne(texte)(pos), code, msg, ligneDe(texte, pos)));
};

const MOTS_CLES = /^(inherit|initial|unset|revert|revert-layer|none)$/;
const TAILLE_LITTERALE = /^\d*\.?\d+(px|rem|pt)$/;

/** Remplace var(…) et les fonctions qui en contiennent par VAR, les autres calc()/min()… par LIT (positions ignorées). */
function jetonner(v) {
  let t = v, avant;
  do { avant = t; t = t.replace(/\b(calc|min|max|clamp)\(([^()]*)\)/g, (m, f, x) => (/VAR|var\(/.test(x) ? 'VAR' : 'LIT')); t = t.replace(/var\([^()]*\)/g, 'VAR'); }
  while (t !== avant);
  return t;
}

/** Raccourci font : [style] [variant] [graisse] taille[/interligne] famille. Rend les composantes en dur. */
function composantesFont(v) {
  if (MOTS_CLES.test(v) || /^(caption|icon|menu|message-box|small-caption|status-bar)$/.test(v)) return [];
  const t = jetonner(v).trim();
  const jetons = t.match(/"[^"]*"|'[^']*'|[^\s]+/g) || [];
  const estTaille = (x) => /^(\d*\.?\d+(px|rem|pt|em|%)|LIT|VAR|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)(\/\S+)?$/.test(x);
  const i = jetons.findIndex(estTaille);
  if (i < 0) return /^VAR$/.test(t) ? [] : [['police', `raccourci font illisible « ${v} » : écrire font-size et font-family avec les jetons`]];
  const r = [], taille = jetons[i].split('/')[0], famille = jetons.slice(i + 1).join(' ').trim();
  if (TAILLE_LITTERALE.test(taille) || taille === 'LIT') r.push(['taille', `taille en dur « ${taille} » dans le raccourci font : var(--corps), var(--second), var(--titre) ou calc() sur ces jetons`]);
  if (famille && !/^VAR(\s*,\s*VAR)*$/.test(famille) && !MOTS_CLES.test(famille)) r.push(['police', `police en dur « ${famille} » dans le raccourci font : var(--police), var(--police-titre) ou var(--mono)`]);
  return r;
}

/** Ombre : chaque couche doit être un jeton, ou un liseré dessiné sans flou. Rend la couche fautive ou null. */
function ombreEnDur(v) {
  if (MOTS_CLES.test(v)) return null;
  const couches = []; let prof = 0, debut = 0;
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '(') prof++; else if (v[i] === ')') prof--;
    else if (v[i] === ',' && prof === 0) { couches.push(v.slice(debut, i)); debut = i + 1; }
  }
  couches.push(v.slice(debut));
  for (const brute of couches) {
    const c = brute.trim();
    if (/^var\(\s*--(ombre[\w-]*|reflet|creux|enfonce)\s*\)$/.test(c)) continue;
    const t = jetonner(c);
    const longueurs = (t.match(/-?\d*\.?\d+(px|rem|em)?\b|LIT/g) || []).filter((x) => !/^VAR$/.test(x));
    const n = longueurs.map((x) => (x === 'LIT' ? NaN : parseFloat(x)));
    const inset = /\binset\b/.test(t);
    const flou = n.length >= 3 ? n[2] : 0;
    const decale = (n[0] || 0) !== 0 || (n[1] || 0) !== 0;
    const lisere = n.length >= 2 && n.every((x) => !Number.isNaN(x)) && flou === 0 && (inset || !decale);
    if (!lisere) return c;
  }
  return null;
}

/** Contrôle d'une déclaration hors fichier de thème. Rend une liste de [code, message]. */
function controler(d) {
  const { propriete: p, valeur: v } = d;
  const r = [];
  const aVar = /var\(/.test(v);
  // Couleurs : toutes celles de la valeur, pas seulement la première.
  const couleurs = PROPS_COULEUR.test(p) || /gradient\(|color-mix\(/.test(v) ? couleursLitterales(v, nommees) : couleursLitterales(v, false);
  if (couleurs.length) r.push(['couleur', `couleur${couleurs.length > 1 ? 's' : ''} en dur ${couleurs.map((c) => `« ${c} »`).join(', ')} dans ${p} : utiliser un jeton (var(--prim), var(--nok-f)…) ou color-mix() sur jetons`]);
  if (!formes) return r;
  // Rayons
  if (/^border(-[a-z]+)*-radius$/.test(p) && !aVar && !/^(0|0px|50%|inherit|initial|unset)(\s+(0|0px|50%))*$/.test(v))
    r.push(['rayon', `rayon en dur « ${v} » : utiliser var(--r-carte), var(--r-btn) ou var(--r-pastille) (50 % et 0 tolérés)`]);
  // Ombres
  if (p === 'box-shadow' || p === 'text-shadow') {
    const c = ombreEnDur(v);
    if (c) r.push(['ombre', `ombre en dur « ${c} » : utiliser var(--ombre), var(--ombre-flottant), var(--reflet)… (fixées par le skin) ; seul un liseré sans flou est toléré`]);
  }
  // Polices et tailles
  if (p === 'font-family' && !aVar && !MOTS_CLES.test(v))
    r.push(['police', `police en dur « ${v} » : utiliser var(--police), var(--police-titre) ou var(--mono)`]);
  if (p === 'font') r.push(...composantesFont(v));
  if (p === 'font-size' && TAILLE_LITTERALE.test(jetonner(v).trim()))
    r.push(['taille', `taille de texte en dur « ${v} » : utiliser var(--corps), var(--second), var(--titre) ou calc() sur ces jetons`]);
  return r;
}

/** Séparation stricte dans les fichiers de thème. */
function separation(f, texte, decls) {
  const nom = basename(f);
  for (const d of decls) {
    if (!d.selecteur) continue;
    if (nom === 'couleurs.css' && /data-c|data-apercu-c|^:root/.test(d.selecteur) && d.contexte.length === 0) {
      const permis = JETONS_COULEUR.has(d.propriete) || d.propriete === 'color-scheme' || d.propriete === '--trait-min';
      if (JETONS_FORME.has(d.propriete)) ajouter(f, texte, d.pos, 'separation', `la palette fixe une forme (${d.propriete}) : une palette ne fixe QUE des couleurs`);
      else if (!permis && d.propriete.startsWith('--') && !couleursLitterales(d.valeur, true).length)
        ajouter(f, texte, d.pos, 'separation', `la palette fixe « ${d.propriete} » qui n'est pas une couleur (une palette ne fixe QUE des couleurs)`);
    }
    if (nom === 'skins.css' && /data-s/.test(d.selecteur) && JETONS_COULEUR.has(d.propriete))
      ajouter(f, texte, d.pos, 'separation', `le skin fixe une couleur de palette (${d.propriete}) : un skin ne fixe QUE des formes`);
  }
}

const fichiers = listerFichiers(chemins, new Set([...EXT_CSS, ...EXT_JS, ...EXT_HTML]), ignores);
let analyses = 0;
for (const f of fichiers) {
  const texte = lire(f), ext = f.slice(f.lastIndexOf('.')).toLowerCase(), theme = THEMES.has(basename(f));
  analyses++;
  if (EXT_CSS.has(ext)) {
    const decls = declarationsCss(texte);
    if (theme) { separation(f, texte, decls); continue; }
    for (const d of decls) for (const r of controler(d)) ajouter(f, texte, d.pos, r[0], r[1]);
  } else if (EXT_HTML.has(ext)) {
    for (const b of cssDansHtml(texte)) {
      for (const d of declarationsCss(b.css))
        for (const r of controler(d)) ajouter(f, texte, b.decalage + d.pos, r[0], (b.inline ? 'style="" : ' : '<style> : ') + r[1]);
    }
    for (const b of jsDansHtml(texte)) controlerJs(f, texte, b.js, b.decalage);
  } else if (EXT_JS.has(ext)) controlerJs(f, texte, texte, 0);
}

/** JS : couleurs littérales dans les chaînes (hex 6/8 chiffres partout, hex 3/4 après « : ( , », rgb()/hsl()). */
function controlerJs(f, texteFichier, js, decalage) {
  const propre = sansCommentairesJs(js);
  const motifs = [
    /(['"`])#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\1/g,
    /(?<=['"`][^'"`\n]*?(?:[:(,]\s*))#[0-9a-fA-F]{3,4}\b(?![-\w])/g,
    /(?<=['"`][^'"`\n]*?:[^'"`\n]*?\s)#[0-9a-fA-F]{3,4}\b(?![-\w])/g,
    /(?<=['"`][^'"`\n]*?[:(,\s]\s*)#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/g,
    /(['"`])[^'"`\n]*\b(rgba?|hsla?|oklch|oklab)\([^'"`\n]*\1/g
  ];
  const vus = new Set();
  for (const m of motifs) for (const r of propre.matchAll(m)) {
    const ligne = fabriqueLigne(texteFichier)(decalage + r.index);
    if (vus.has(ligne)) continue;
    vus.add(ligne);
    ajouter(f, texteFichier, decalage + r.index, 'couleur-js', `couleur en dur dans une chaîne JS « ${r[0].slice(0, 40)} » : poser une classe ou lire un jeton (getComputedStyle(…).getPropertyValue('--prim'))`);
  }
}

console.log(`verifier-couleurs-en-dur : ${analyses} fichier(s) analysé(s), fichiers de thème : ${[...THEMES].join(', ')}`);
if (signalements.length) {
  console.log(`\n${signalements.length} valeur(s) en dur à remplacer par des jetons :\n`);
  console.log(signalements.join('\n'));
  process.exit(1);
}
console.log('OK : aucune couleur, aucun rayon, aucune ombre, aucune police ni taille en dur hors des fichiers de thème.');
