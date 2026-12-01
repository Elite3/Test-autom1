#!/usr/bin/env node
// Vérifie que les listes de valeurs des 5 axes sont cohérentes partout :
//  - AXES du script d'apparence  <->  blocs CSS :root[data-c|s|p|d=valeur] (couleurs.css, skins.css, polices.css) ;
//  - AXES  <->  attributs écrits sur <html> dans les pages (demo.html, index.html…) ;
//  - AXES  <->  liste blanche du serveur (facultatif, même ordre exigé).
//
//   node verifier-axes.mjs [dossier-css] [--js=chemin/apparence.js] [--html=page1.html,page2.html]
//                          [--serveur=chemin/Apparence.gs|liste.json]
//
// Script d'apparence (--js) : sans l'option, apparence.js est cherché dans le dossier CSS, ses sous-dossiers, puis
// le dossier parent. Format attendu : un objet AXES = { c: { v: [['atelier', 'Atelier', …], …] }, s: {…}, p, d, n },
// qu'il soit exposé en window.Apparence.AXES (kit) ou ailleurs (ex. AP2.AXES_APPARENCE). Le script est d'abord exécuté
// dans un bac à sable ; s'il dépend d'autres fichiers (AP2.ui…), l'objet AXES est lu statiquement dans le texte.
// Pages (--html) : sans l'option, tous les *.html du dossier CSS et de son parent.
// Serveur : JSON { c:[…], s:[…], … } ou script (Apps Script, Node) qui déclare un objet dont les clés c, s, p, d, n
// sont des tableaux de chaînes (ex. var AXES_APPARENCE_ = {…}).
// Code de sortie 1 en cas d'écart, 2 si un fichier est illisible.
import vm from 'node:vm';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireArgs, lire, sansCommentairesCss, sansCommentairesJs, listerFichiers } from './lib-analyse.mjs';

const { chemins, options } = lireArgs(process.argv.slice(2));
const ici = dirname(fileURLToPath(import.meta.url));
const dossier = chemins[0] || join(ici, '..', 'assets', 'kit');
const CLES = ['c', 's', 'p', 'd', 'n'];
const erreurs = [], notes = [];
const FORMAT = 'format attendu : AXES = { c: { v: [[\'atelier\', \'Atelier\', …], …] }, s: {…}, p: {…}, d: {…}, n: {…} } ' +
  '(window.Apparence.AXES dans le kit). Indiquer le fichier avec --js=chemin/apparence.js.';

/* ---------- Trouver le script d'apparence ---------- */
function trouverJs() {
  if (options.js) return options.js;
  const direct = join(dossier, 'apparence.js');
  if (existsSync(direct)) return direct;
  for (const base of [dossier, join(dossier, '..')]) {
    const r = listerFichiers([base], new Set(['.js'])).find((f) => /(^|[\\/])apparence\.js$/.test(f));
    if (r) { notes.push(`script d'apparence trouvé : ${r} (préciser --js=… pour en imposer un autre)`); return r; }
  }
  return null;
}

/* ---------- Lecture de AXES : exécution, puis lecture statique en repli ---------- */
const estAxesJs = (o) => o && typeof o === 'object' && CLES.every((k) => o[k] && Array.isArray(o[k].v));
const versListes = (A) => JSON.parse(JSON.stringify(Object.fromEntries(CLES.map((k) => [k, A[k].v.map((v) => v[0])]))));

function axesParExecution(f) {
  const ctx = { console, setTimeout, clearTimeout };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(lire(f), ctx, { filename: f, timeout: 2000 });
  if (ctx.Apparence && estAxesJs(ctx.Apparence.AXES)) return versListes(ctx.Apparence.AXES);
  // Autre exposition : chercher un objet AXES dans les globaux (profondeur 2).
  for (const k of Object.keys(ctx)) {
    const o = ctx[k];
    if (estAxesJs(o)) return versListes(o);
    if (o && typeof o === 'object') for (const j of Object.keys(o)) { try { if (estAxesJs(o[j])) return versListes(o[j]); } catch { /* accès refusé */ } }
  }
  throw new Error('aucun objet AXES exposé après exécution');
}

/** Bloc équilibré {…} ou […] à partir de la position i (sur un texte sans commentaires), chaînes respectées. */
function bloc(t, i) {
  const ouvre = t[i], ferme = ouvre === '{' ? '}' : ']';
  let prof = 0, q = null;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === ouvre) prof++;
    else if (c === ferme && --prof === 0) return t.slice(i, j + 1);
  }
  return null;
}
/** Première chaîne de chaque élément de premier niveau d'un tableau [[ 'id', … ], …]. */
function premiersIds(tab) {
  const ids = []; let prof = 0, q = null, debut = -1, attendre = false;
  for (let j = 0; j < tab.length; j++) {
    const c = tab[j];
    if (q) {
      if (c === '\\') { j++; continue; }
      if (c === q) { if (attendre) { ids.push(tab.slice(debut, j)); attendre = false; } q = null; }
      continue;
    }
    if (c === '"' || c === "'") { q = c; debut = j + 1; continue; }
    if (c === '[') { prof++; if (prof === 2) attendre = true; } else if (c === ']') { prof--; attendre = false; }
    else if (c === ',' && prof === 2) attendre = false;
  }
  return ids;
}
function axesStatiques(f) {
  const t = sansCommentairesJs(lire(f));
  const m = /\bAXES\w*\s*=\s*(?:[\w$.]+\s*=\s*)*\{/.exec(t);
  if (!m) throw new Error('aucune affectation « AXES… = { … } » trouvée dans le texte');
  const objet = bloc(t, m.index + m[0].length - 1);
  if (!objet) throw new Error('objet AXES non refermé');
  const r = {};
  for (const k of CLES) {
    const mk = new RegExp(`[{,\\s]['"]?${k}['"]?\\s*:\\s*\\{`).exec(objet);
    if (!mk) continue;
    const sous = bloc(objet, mk.index + mk[0].length - 1) || '';
    const mv = /\bv\s*:\s*\[/.exec(sous);
    if (mv) r[k] = premiersIds(bloc(sous, mv.index + mv[0].length - 1) || '');
  }
  if (!CLES.every((k) => r[k] && r[k].length)) throw new Error(`axes lus : ${Object.keys(r).join(', ') || 'aucun'} (il en faut 5)`);
  return r;
}
function chargerAxesJs(f) {
  try { return axesParExecution(f); } catch (e1) {
    try { const r = axesStatiques(f); notes.push(`AXES lu statiquement (exécution impossible hors de l'app : ${e1.message})`); return r; }
    catch (e2) { throw new Error(`${f} : exécution impossible (${e1.message}) ; lecture statique impossible (${e2.message}). ${FORMAT}`); }
  }
}

function chargerServeur(f) {
  if (extname(f) === '.json') return JSON.parse(lire(f));
  const ctx = {};
  vm.createContext(ctx);
  // Expose les déclarations var/const/let de premier niveau comme propriétés du contexte.
  const src = lire(f).replace(/^(\s*)(const|let)\s+/gm, '$1var ');
  vm.runInContext(src, ctx, { filename: f });
  const estAxes = (o) => o && typeof o === 'object' && CLES.every((k) => Array.isArray(o[k]) && o[k].every((x) => typeof x === 'string'));
  const trouve = (o, prof = 0) => {
    if (estAxes(o)) return o;
    if (!o || typeof o !== 'object' || prof > 2) return null;
    for (const k of Object.keys(o)) { try { const r = trouve(o[k], prof + 1); if (r) return r; } catch { /* accès refusé */ } }
    return null;
  };
  const r = trouve(ctx);
  if (!r) throw new Error(`aucun objet {c:[…], s:[…], p:[…], d:[…], n:[…]} trouvé dans ${f}`);
  return JSON.parse(JSON.stringify({ c: r.c, s: r.s, p: r.p, d: r.d, n: r.n }));
}

if (!existsSync(dossier) || !statSync(dossier).isDirectory()) { console.error(`Dossier CSS introuvable : ${dossier}`); process.exit(2); }
const fichierJs = trouverJs();
if (!fichierJs || !existsSync(fichierJs)) { console.error(`Script d'apparence introuvable${fichierJs ? ` : ${fichierJs}` : ` (ni ${join(dossier, 'apparence.js')} ni dans les sous-dossiers ou le dossier parent)`}. ${FORMAT}`); process.exit(2); }
let axes;
try { axes = chargerAxesJs(fichierJs); } catch (e) { console.error(`Lecture impossible : ${e.message}`); process.exit(2); }

/* ---------- CSS : toutes les feuilles du dossier ---------- */
const css = readdirSync(dossier).filter((n) => n.endsWith('.css')).map((n) => sansCommentairesCss(lire(join(dossier, n)))).join('\n');
if (!css.trim()) erreurs.push(`aucune feuille .css dans ${dossier} (passer le dossier des CSS en premier argument)`);
const regle = (k, v) => new RegExp(`\\[data-${k}\\s*=\\s*["']?${v}["']?\\]`).test(css);
const PAS_DE_REGLE = { d: ['confort'], n: ['cote'] }; // valeurs portées par jetons.css / la mise en page de base
for (const k of CLES) {
  if (!axes[k]) { erreurs.push(`axe « ${k} » absent de AXES`); continue; }
  for (const v of axes[k]) {
    if ((PAS_DE_REGLE[k] || []).includes(v)) continue;
    if (!regle(k, v)) erreurs.push(`data-${k}=${v} est proposé dans AXES mais aucune règle CSS [data-${k}=${v}] n'existe`);
  }
  for (const m of css.matchAll(new RegExp(`\\[data-${k}\\s*=\\s*["']?([\\w-]+)`, 'g'))) {
    if (!axes[k].includes(m[1])) notes.push(`règle CSS [data-${k}=${m[1]}] sans entrée dans AXES (valeur morte ou oubliée)`);
  }
}

/* ---------- Pages : chaque attribut écrit sur <html> doit être une valeur connue ---------- */
const pages = options.html
  ? String(options.html).split(',').map((s) => s.trim()).filter(Boolean)
  : [...new Set([dossier, join(dossier, '..')].flatMap((b) => readdirSync(b).filter((n) => /\.html?$/i.test(n)).map((n) => resolve(b, n))))];
let pagesLues = 0;
for (const page of pages) {
  if (!existsSync(page)) { erreurs.push(`page introuvable : ${page}`); continue; }
  const h = (lire(page).replace(/<!--[\s\S]*?-->/g, '').match(/<html\b[^>]*>/i) || [''])[0];
  if (!h) continue;
  pagesLues++;
  for (const m of h.matchAll(/\sdata-([cspdn])\s*=\s*["']([^"']+)["']/g)) {
    if (/<\?|\{\{|\$\{/.test(m[2])) continue; // valeur produite par un gabarit serveur
    if (!axes[m[1]]?.includes(m[2])) erreurs.push(`${page} : <html data-${m[1]}="${m[2]}"> n'est pas une valeur de AXES`);
  }
  const so = h.match(/\sdata-sombre\s*=\s*["']([^"']+)["']/);
  if (so && !axes.c.includes(so[1])) erreurs.push(`${page} : <html data-sombre="${so[1]}"> n'est pas une palette de AXES.c`);
}

/* ---------- Serveur ---------- */
if (options.serveur) {
  try {
    const srv = chargerServeur(options.serveur);
    for (const k of CLES) {
      if (JSON.stringify(srv[k]) !== JSON.stringify(axes[k]))
        erreurs.push(`axe ${k} : serveur [${(srv[k] || []).join(', ')}] ≠ navigateur [${(axes[k] || []).join(', ')}] (mêmes valeurs, même ordre)`);
    }
  } catch (e) { erreurs.push(`serveur : ${e.message}`); }
}

console.log(`verifier-axes : ${fichierJs}`);
for (const k of Object.keys(axes)) console.log(`  ${k} : ${axes[k].join(', ')}`);
console.log(`  pages contrôlées : ${pagesLues}${pagesLues ? '' : ' (aucune : --html=chemin/index.html pour en vérifier une)'}`);
for (const n of [...new Set(notes)]) console.log(`  note : ${n}`);
if (erreurs.length) { console.log(`\n${erreurs.length} écart(s) :\n  ` + erreurs.join('\n  ')); process.exit(1); }
console.log(`OK : chaque valeur proposée a sa règle CSS, les pages n'écrivent que des valeurs connues${options.serveur ? ' et la liste du serveur est identique' : ''}.`);
