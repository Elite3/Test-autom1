#!/usr/bin/env node
// Calcule les contrastes WCAG 2.x de chaque palette lue dans couleurs.css et signale les paires sous le seuil.
//
//   node verifier-contrastes.mjs [chemin/vers/couleurs.css] [--palette=nom] [--aaa=soleil] [--avertir] [--tout]
//
// Seuils : texte 4,5:1 (AA, texte courant), éléments d'interface 3:1 (WCAG 1.4.11 : focus, bouton primaire sur le fond).
// Palettes listées dans --aaa (défaut : soleil) : texte 7:1 (AAA).
// Code de sortie 1 si une paire obligatoire (AA) échoue, sauf --avertir ; un AAA visé mais manqué est un avertissement
// (--aaa-strict en fait un échec). --tout affiche aussi les paires réussies.
import { lireArgs, lire, declarationsCss } from './lib-analyse.mjs';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chemins, options } = lireArgs(process.argv.slice(2));
const ici = dirname(fileURLToPath(import.meta.url));
let fichier = chemins[0] || join(ici, '..', 'assets', 'kit', 'couleurs.css');
if (existsSync(fichier) && statSync(fichier).isDirectory()) fichier = join(fichier, 'couleurs.css'); // un dossier : on y cherche couleurs.css
if (!existsSync(fichier)) { console.error(`Fichier introuvable : ${fichier}`); process.exit(2); }
const AAA = new Set((options.aaa ?? 'soleil').split(',').filter(Boolean));

/* ---------- Lecture des palettes ---------- */
const palettes = new Map();
for (const d of declarationsCss(lire(fichier))) {
  if (d.contexte.some((c) => /print/.test(c)) || !d.propriete.startsWith('--')) continue;
  const noms = [...d.selecteur.matchAll(/data-(?:apercu-)?c\s*=\s*["']?([\w-]+)/g)].map((m) => m[1]);
  for (const nom of new Set(noms)) {
    if (!palettes.has(nom)) palettes.set(nom, {});
    palettes.get(nom)[d.propriete] = d.valeur;
  }
}
if (!palettes.size) { console.error(`Aucune palette « [data-c=…] » trouvée dans ${fichier}`); process.exit(2); }

/* ---------- Couleurs ---------- */
function resoudre(p, v, prof = 0) {
  const m = v && v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/);
  if (m && prof < 10) return resoudre(p, p[m[1]] ?? m[2], prof + 1);
  return v;
}
function rgb(v) {
  if (!v) return null;
  v = v.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  if (v === 'white') return [255, 255, 255];
  if (v === 'black') return [0, 0, 0];
  return null;
}
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/* ---------- Paires contrôlées : [avant-plan, arrière-plan, type, usage] ---------- */
const PAIRES = [
  ['--texte', '--fond', 'texte', 'texte courant sur le fond de page'],
  ['--texte', '--carte', 'texte', 'texte dans une carte, un champ'],
  ['--texte', '--panneau', 'texte', 'texte sur surface secondaire (survol, en-tête de groupe)'],
  ['--texte', '--select', 'texte', 'texte de la ligne sélectionnée'],
  ['--discret', '--fond', 'texte', 'texte atténué sur le fond'],
  ['--discret', '--carte', 'texte', 'texte atténué dans une carte'],
  ['--discret', '--panneau', 'texte', 'texte atténué sur surface secondaire'],
  ['--prim-texte', '--prim', 'texte', 'libellé du bouton primaire'],
  ['--entete-texte', '--entete', 'texte', "texte de l'en-tête"],
  ['--lien', '--carte', 'texte', 'lien, bouton discret dans une carte'],
  ['--lien', '--fond', 'texte', 'lien sur le fond'],
  ['--lien', '--select', 'texte', 'rubrique active du menu'],
  ['--fond', '--texte', 'texte', 'notification sombre (texte = fond inversé)'],
  ['--ok', '--ok-f', 'texte', 'pastille OK'],
  ['--nok', '--nok-f', 'texte', 'pastille NOK'],
  ['--res', '--res-f', 'texte', 'pastille Réserve'],
  ['--cours', '--cours-f', 'texte', 'pastille En cours'],
  ['--bloq', '--bloq-f', 'texte', 'pastille Bloqué'],
  ['--nok', '--carte', 'texte', 'texte d\'erreur, bouton danger'],
  ['--nok', '--panneau', 'texte', 'bouton danger au survol, erreur dans une carte du skin épuré'],
  ['--lien', '--panneau', 'texte', 'boutons du skin épuré posés sur une carte --panneau'],
  ['--texte', '--res-f', 'texte', 'texte dans un bandeau Réserve'],
  ['--texte', '--ok-f', 'texte', 'texte dans un bandeau OK'],
  ['--texte', '--nok-f', 'texte', 'texte dans un bandeau NOK'],
  ['--texte', '--cours-f', 'texte', 'texte dans un bandeau En cours'],
  ['--discret', '--select', 'texte', 'méta (small) d\'une rangée choisie'],
  ['--focus', '--fond', 'ui', 'contour de focus sur le fond'],
  ['--focus', '--carte', 'ui', 'contour de focus dans une carte'],
  ['--prim', '--fond', 'ui', 'bouton primaire repérable sur le fond'],
  ['--prim', '--carte', 'ui', 'repère actif, onglet sélectionné'],
  ['--bord', '--carte', 'info', 'filets (indicatif : 3:1 seulement si le trait seul identifie le composant)']
];

const lignes = [];
let echecs = 0, avertissements = 0, aaaManques = 0;
const fmt = (x) => x.toFixed(2).replace('.', ',');
for (const [nom, p] of palettes) {
  if (options.palette && options.palette !== nom) continue;
  const aaa = AAA.has(nom);
  const res = [];
  let ech = 0;
  for (const [av, ar, type, usage] of PAIRES) {
    const a = rgb(resoudre(p, p[av])), b = rgb(resoudre(p, p[ar]));
    if (!a || !b) { res.push(`    ?    ${av} / ${ar} : valeur absente ou illisible (${p[av] ?? '-'} / ${p[ar] ?? '-'})`); avertissements++; continue; }
    const r = ratio(a, b);
    const seuil = type === 'texte' ? 4.5 : 3;
    const ok = r >= seuil;
    if (type === 'info') { if (options.tout || !ok) res.push(`  info   ${fmt(r).padStart(5)}:1  ${av} / ${ar}  ${usage}`); continue; }
    if (!ok) { echecs++; ech++; }
    const aaaManque = ok && aaa && type === 'texte' && r < 7;
    if (aaaManque) { avertissements++; aaaManques++; if (options['aaa-strict']) echecs++; }
    if (!ok || aaaManque || options.tout)
      res.push(`  ${!ok ? 'ÉCHEC ' : aaaManque ? 'AA    ' : 'ok    '} ${fmt(r).padStart(5)}:1  (seuil ${fmt(aaaManque ? 7 : seuil)}${aaaManque ? ' visé, AA atteint' : ''})  ${av} / ${ar}  ${usage}`);
  }
  lignes.push(`\n[${nom}]${aaa ? ' (visée AAA pour le texte)' : ''}${ech ? '' : ' : toutes les paires obligatoires (AA) passent'}`, ...res);
}

console.log(`verifier-contrastes : ${palettes.size} palette(s) lue(s) dans ${fichier}`);
console.log(lignes.join('\n'));
console.log(`\nBilan : ${echecs} paire(s) sous le seuil AA` + (aaaManques ? `, ${aaaManques} paire(s) AA mais sous l'AAA visé` : '') + (avertissements - aaaManques ? `, ${avertissements - aaaManques} valeur(s) illisible(s)` : '') + '.');
if (echecs) console.log('Corriger la palette (assombrir le texte, éclaircir le fond) ou documenter l\'écart dans references/palettes.md.');
process.exit(echecs && !options.avertir ? 1 : 0);
