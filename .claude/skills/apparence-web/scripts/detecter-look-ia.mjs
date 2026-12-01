#!/usr/bin/env node
// Repère les marqueurs typiques d'une interface « générée par IA » (catalogue : references/anti-look-ia.md).
// Ce sont des HEURISTIQUES : chaque signalement est à trier à la main (voir « faux positifs » dans le catalogue).
//
//   node detecter-look-ia.mjs [chemins…] [--strict] [--ignorer=dossier1,dossier2] [--glyphes-plus=⚠☰] [--glyphes=☀✕]
//
// --glyphes-plus ajoute des glyphes d'action à la liste par défaut (☀✕✓⎘⬇↗▾▸) ; --glyphes la remplace.
// Un même code n'est signalé qu'une fois par ligne.
// Code de sortie 0 (avertissements seulement) ; --strict : 1 s'il reste un signalement « attention ».
// Échappatoire assumée : commentaire « apparence-ok » (avec la raison) sur la ligne.
import { lireArgs, listerFichiers, lire, fabriqueLigne, declarationsCss, cssDansHtml, jsDansHtml, sansCommentairesJs,
  texteVisibleHtml, formater, ligneDe, estToleree, EXT_CSS, EXT_JS, EXT_HTML } from './lib-analyse.mjs';
import { basename } from 'node:path';

const { chemins, options } = lireArgs(process.argv.slice(2));
const ignores = options.ignorer ? options.ignorer.split(',') : [];
const GLYPHES_PERMIS = new Set([...(typeof options.glyphes === 'string' ? options.glyphes : '☀✕✓⎘⬇↗▾▸'),
  ...(typeof options['glyphes-plus'] === 'string' ? options['glyphes-plus'] : '')]);
const FICHIERS_THEME = new Set(['jetons.css', 'couleurs.css', 'skins.css', 'polices.css']);

const resultats = []; // { niveau, f, ligne, code, msg, extrait }
const dejaVus = new Set(), lignesDe = new Map();
function signaler(niveau, f, texte, pos, code, msg) {
  if (estToleree(texte, pos)) return;
  if (!lignesDe.has(f)) lignesDe.set(f, fabriqueLigne(texte));
  const ligne = lignesDe.get(f)(pos), cle = `${f}:${ligne}:${code}`;
  if (dejaVus.has(cle)) return; // une fois par ligne et par code
  dejaVus.add(cle);
  resultats.push({ niveau, f, ligne, code, msg, extrait: ligneDe(texte, pos) });
}

/* ---------- Motifs « grep » valables sur tout le texte source (classes Tailwind, mots, symboles) ---------- */
const MOTIFS_SOURCE = [
  ['attention', 'C1', /bg-gradient-to-|from-(indigo|violet|purple|fuchsia)-\d|via-(purple|pink|violet)-\d|to-(pink|purple|fuchsia)-\d/g, 'dégradé violet/indigo/rose (défaut Tailwind) : couleur unie var(--prim)'],
  ['attention', 'C2', /bg-clip-text|text-transparent/g, 'texte en dégradé : texte en var(--texte), accent par la graisse'],
  ['attention', 'C4', /<html[^>]*class="[^"]*\bdark\b/g, 'sombre imposé par défaut : clair par défaut, sauf contrainte d\'usage écrite (poste de nuit, cabine) ; sombre = palette nommée (cockpit)'],
  ['attention', 'F1', /\brounded-(2xl|3xl)\b/g, 'rayon fort non choisi : rayon = jeton de skin (--r-carte, --r-btn)'],
  ['attention', 'F2', /\bshadow-(lg|xl|2xl)\b/g, 'ombre diffuse : var(--ombre), une ombre seulement pour une vraie superposition'],
  ['attention', 'F3', /\bbackdrop-blur(-\w+)?\b|\bbg-(white|black)\/(5|10|20|30)\b/g, 'verre dépoli : fonds opaques (--panneau, --carte)'],
  ['attention', 'F6', /\bblur-(2xl|3xl)\b|\bbg-grid\b|dot-pattern|\bnoise\b|\bgrain\b/g, 'décor de fond (orbe floue, grille, grain) : le fond, c\'est --fond'],
  ['attention', 'T2', /\btext-(5|6|7|8|9)xl\b/g, 'taille de héros : titre d\'app de 28 px au plus, la donnée métier est le plus gros élément'],
  ['info', 'T4', /\buppercase\b[^"'\n]*\btracking-(wide|wider|widest)\b[^"'\n]*\btext-xs\b/g, 'surtitre en capitales espacées : à supprimer (capitales = choix du skin industriel)'],
  ['info', 'M2', /\b(md:|lg:)?grid-cols-3\b/g, 'grille de 3 cartes « fonctionnalités » ? préférer une liste ou un tableau des vrais objets'],
  ['info', 'M3', /\bgrid-cols-4\b|\bcol-span-2\b[^"'\n]*\brow-span-2\b/g, 'tuiles d\'indicateurs / bento ? un chiffre seulement s\'il déclenche une action et a une référence'],
  ['attention', 'M6', /\bUpgrade\b|Passer à Pro|\bPro plan\b/g, 'structure de SaaS (vente dans l\'app) : coque métier, aucune vente'],
  ['attention', 'I1', /\banimate-(pulse|bounce|ping)\b|framer-motion|whileHover|data-aos|animate__|hover:scale-1\d\d|hover:-translate-y|\btransition-all\b|\bduration-(500|700|1000)\b/g, 'animation gratuite : 150 ms au plus, couleur/opacité, prefers-reduced-motion'],
  ['attention', 'I3', /opacity-0[^"'\n]*group-hover:opacity-100/g, 'action révélée au survol (inutilisable au doigt) : actions toujours visibles'],
  ['attention', 'X2', /✨|\bSparkles(Icon)?\b|\bMagicWand\b|\bwand\b/g, 'étincelle « IA » à la place d\'un libellé : nommer l\'action'],
  ['info', 'X9', /⌘K|Cmd\+K|Ctrl\+K|[Ss]earch anything|Rechercher n'importe quoi/g, 'recherche générique : dire ce qu\'on cherche (« N° d\'ordre ou équipement »)']
];

/* ---------- Motifs de TEXTE visible (HTML) et de chaînes JS ---------- */
const MOTS_MARKETING = /\b(seamless(ly)?|effortless(ly)?|unlock|supercharge|elevate|empower|revolutioni[sz]e|game.?changer|cutting.?edge|next.?level|streamline|harness|leverage|all.?in.?one|boost|transformez|boostez|libérez (votre|vos)|révolution\w*|sans effort|en toute simplicité|en quelques clics|simplifiez|optimisez votre|propulsez|tout.en.un|nouvelle génération|intuiti(f|ve)|puissant(e|es|s)?|fluide|au bout des doigts|Bienvenue (sur|dans))\b/gi;
const MOTIFS_TEXTE = [
  ['attention', 'X4', MOTS_MARKETING, 'texte marketing creux : verbe + objet métier + chiffre ou date'],
  // Un tiret SEUL (valeur vide d'une cellule : c || '—') n'est pas une phrase : il n'est pas signalé.
  ['attention', 'X5', /(?<![>\s'"`]\s*)(?:—|–|&mdash;|&ndash;)|(?:—|–|&mdash;|&ndash;)(?!\s*(?:<|['"`]|$))/gm, 'tiret cadratin/demi-cadratin dans un libellé : deux-points, parenthèses, virgule ou deux phrases'],
  ['attention', 'X7', /Lorem ipsum|John Doe|Jane Doe|\bAcme\b|\b10k\+|99[.,]9 ?%|[↑↗] ?\+?\d+ ?%/g, 'faux contenu ou tendance inventée : données d\'exemple réalistes du domaine'],
  ['attention', 'X8', /\bOups\b|\bOops\b|Rien à voir ici|Quelque chose s'est mal passé|Something went wrong/gi, 'message « mignon » : la cause, puis l\'action suivante'],
  ['info', 'X6', /(?:^|[>\s])(\p{Lu}[\p{Ll}]+\.\s+){2}\p{Lu}[\p{Ll}]+\./gu, 'triade de slogan (« Rapide. Simple. Fiable. ») : phrase déclarative concrète']
];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B06}\u{2B07}]/gu;

function motifsSur(f, texte, zone, decalage, motifs) {
  for (const [niveau, code, re, msg] of motifs) {
    re.lastIndex = 0;
    for (const m of zone.matchAll(re)) signaler(niveau, f, texte, decalage + m.index, code, `${msg} (« ${m[0].trim().slice(0, 40)} »)`);
  }
}

function emojis(f, texte, zone, decalage, contexte) {
  for (const m of zone.matchAll(EMOJI)) {
    if (GLYPHES_PERMIS.has(m[0])) continue;
    // Pictogrammes (🚀 📊 🎉) : toujours « attention ». Symboles (⚠ ☰ ✎) : « à vérifier », sauf dans un titre.
    const picto = m[0].codePointAt(0) >= 0x1F300;
    signaler(picto || contexte === 'dans un titre' ? 'attention' : 'info', f, texte, decalage + m.index, 'X1',
      `${picto ? 'emoji décoratif' : 'symbole'} « ${m[0]} » ${contexte} : supprimer, ou glyphe d'action constant avec aria-label (liste --glyphes)`);
  }
}

/* ---------- Règles CSS (déclaration par déclaration) ---------- */
const VIOLETS = /#(6366F1|4F46E5|4338CA|818CF8|8B5CF6|7C3AED|6D28D9|A855F7|9333EA|C084FC|EC4899|D946EF|A78BFA)\b/i;
const SLATE = /#(64748B|94A3B8|CBD5E1|E2E8F0|F1F5F9|0F172A|1E293B|334155)\b/i;
function reglesCss(f, texte, css, decalage) {
  const theme = FICHIERS_THEME.has(basename(f));
  let animations = false, reduit = /prefers-reduced-motion/.test(css);
  for (const d of declarationsCss(css)) {
    const { propriete: p, valeur: v, selecteur: s } = d, pos = decalage + d.pos;
    const skin = /data-s\s*=/.test(s);
    const px = (re) => { const m = v.match(re); return m ? parseFloat(m[1]) : 0; };
    if (/gradient\(/.test(v) && VIOLETS.test(v)) signaler('attention', f, texte, pos, 'C1', 'dégradé violet/indigo : couleur unie var(--prim)');
    else if (/gradient\(/.test(v) && !skin && !theme) signaler('info', f, texte, pos, 'C1', 'dégradé hors règle de skin : décoratif ? (toléré seulement comme choix de skin, ex. classique)');
    if (/background-clip/.test(p) && /text/.test(v)) signaler('attention', f, texte, pos, 'C2', 'texte en dégradé');
    if ((p === 'box-shadow' && /(^|,)\s*0 0 (\d{2,})px/.test(v) && !/var\(/.test(v)) || p === 'text-shadow' && v !== 'none')
      signaler('attention', f, texte, pos, 'C3', 'halo / néon : focus = contour net, alerte = fond --nok-f');
    if (p === 'color-scheme' && /^dark/.test(v) && /^:root\s*$|^html\s*$|^body\s*$/.test(s)) signaler('attention', f, texte, pos, 'C4', 'sombre imposé sur :root : en faire une palette nommée (défaut sombre seulement si une contrainte d\'usage écrite le justifie)');
    if (!theme && SLATE.test(v)) signaler('info', f, texte, pos, 'C6', 'gris slate Tailwind non choisi : jetons de palette');
    if (/radius$/.test(p) && !theme && !skin && !/var\(/.test(v) && px(/(\d+(?:\.\d+)?)px/) >= 16 && !/50%/.test(v))
      signaler('attention', f, texte, pos, 'F1', `rayon fort en dur (${v}) : jeton de skin`);
    if (p === 'box-shadow' && !theme && !/var\(/.test(v) && px(/\s(\d{2,})px\s+-?\d+px\s+(?:rgba|#)/) >= 20)
      signaler('attention', f, texte, pos, 'F2', 'ombre large et diffuse : var(--ombre) ou un trait');
    if (/backdrop-filter/.test(p)) signaler('attention', f, texte, pos, 'F3', 'verre dépoli (backdrop-filter) : fond opaque');
    if (p === 'filter' && px(/blur\((\d+)px/) >= 20) signaler('attention', f, texte, pos, 'F6', 'orbe floue décorative');
    if (/(\.carte|\.card)\b[^,{]*\s+(\.carte|\.card)\b/.test(s)) signaler('attention', f, texte, pos, 'F4', `carte dans une carte (${s.slice(0, 60)}) : sections à plat dans un seul objet`);
    if (p === 'font-size' && (px(/(\d+(?:\.\d+)?)px/) >= 40 || px(/(\d+(?:\.\d+)?)rem/) >= 2.5)) signaler('attention', f, texte, pos, 'T2', `taille de héros (${v}) : titre d'app ≤ 28 px`);
    if (p === 'font-size' && !/var\(/.test(v) && px(/^(\d+(?:\.\d+)?)px$/) > 0 && px(/^(\d+(?:\.\d+)?)px$/) < 12) signaler('attention', f, texte, pos, 'T7', `micro-libellé (${v}) : jamais de texte sous 12 px (--second)`);
    if (p === 'letter-spacing' && px(/(\d*\.?\d+)em/) >= 0.1 && /uppercase/.test(css.slice(Math.max(0, d.pos - 200), d.pos + 200)) && !skin)
      signaler('info', f, texte, pos, 'T4', 'capitales très espacées (surtitre ?) : réservé au skin industriel');
    if (/font(-family)?$/.test(p) && /--mono/.test(v) && /(^|[\s,>])h[1-3]\b|titre|title|badge/.test(s)) signaler('attention', f, texte, pos, 'T5', 'mono sur un titre ou un badge : mono réservée aux codes, repères, mesures');
    if (/font(-family)?$/.test(p) && /\b(Poppins|Geist|Plus Jakarta|Space Grotesk)\b/.test(v)) signaler('info', f, texte, pos, 'T1', 'police « par défaut IA » imposée : choisir pour l\'usage, ou en faire une option de l\'axe Police');
    if (/^(transition|transition-duration|animation|animation-duration)$/.test(p)) {
      animations = true;
      const ms = Math.max(...[...v.matchAll(/(\d*\.?\d+)(ms|s)\b/g)].map((m) => parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1)), 0);
      if (ms > 200 && !/infinite/.test(v)) signaler('info', f, texte, pos, 'I1', `animation de ${ms} ms : 150 ms au plus pour un retour d'état`);
      if (/\ball\b/.test(v)) signaler('info', f, texte, pos, 'I1', 'transition: all : cibler couleur/opacité');
    }
    if (p === 'transform' && /scale\(1\.0[2-9]|scale\(1\.[1-9]/.test(v) && /:hover/.test(s)) signaler('attention', f, texte, pos, 'I1', 'zoom au survol : retour d\'état par la couleur');
    if (p === 'opacity' && v === '0' && /:hover|group/.test(s) === false && /actions?|outils?/.test(s)) signaler('info', f, texte, pos, 'I3', 'actions masquées (révélées au survol ?) : toujours visibles');
    if (p === 'grid-template-columns' && /repeat\(\s*3\s*,\s*(1fr|minmax)/.test(v)) signaler('info', f, texte, pos, 'M2', 'grille fixe de 3 colonnes : piloter par les données (auto-fill/minmax) ou une liste');
    if (p === 'text-align' && v === 'center' && /hero|accueil|landing|banniere/i.test(s)) signaler('attention', f, texte, pos, 'M1', 'héros centré : l\'accueil montre le travail en cours, aligné à gauche');
  }
  for (const m of css.matchAll(/@keyframes\s+(float|shimmer|glow|gradient|wiggle|pulse|bounce)\b/gi)) signaler('attention', f, texte, decalage + m.index, 'I1', `animation décorative @keyframes ${m[1]}`);
  return { animations, reduit };
}

/* ---------- Règles HTML ---------- */
/* ---------- Accords (X10) : « 0 projet » écrit en dur, « projet(s) » ---------- */
const ZERO_EN_DUR = /(?<![\d,.\p{L}-])0 (?!(?:px|ms|fr|em|rem|vh|vw|auto|solid|none)\b)(\p{Ll}{3,})\b/gu;
const PLURIEL_PARENTHESE = /\p{L}{2,}\(e?s\)/gu;
function accords(f, texte, zone, decalage) {
  for (const m of zone.matchAll(ZERO_EN_DUR)) signaler('info', f, texte, decalage + m.index, 'X10', `« ${m[0]} » écrit en dur : accorder (aucun / 1 … / N …s), voir composants.md`);
  for (const m of zone.matchAll(PLURIEL_PARENTHESE)) signaler('info', f, texte, decalage + m.index, 'X10', `pluriel entre parenthèses « ${m[0]} » : accorder avec une fonction (aucun / 1 … / N …s)`);
}
/** Une chaîne JS qui contient du CSS (« margin:0 auto; », « .x{…} ») n'est pas du texte affiché. */
const RESSEMBLE_CSS = /[a-z-]+\s*:\s*[^;:]*;|\{[^}]*:[^}]*\}|^\s*[a-z-]+\s*:\s*[^:]+$/;

function reglesHtml(f, texte) {
  const visible = texteVisibleHtml(texte);
  motifsSur(f, texte, visible, 0, MOTIFS_TEXTE);
  accords(f, texte, visible, 0);
  // Emojis : dans le texte visible ET dans les attributs (aria-label exclu des « décoratifs » si glyphe permis).
  for (const m of texte.matchAll(/<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const contenu = m[2], pos = m.index + m[0].indexOf(contenu);
    emojis(f, texte, contenu, pos, 'dans un titre');
    if (/<svg|<i\s|Icon\b/.test(contenu)) signaler('info', f, texte, pos, 'X3', 'icône sur un titre : icônes réservées à la navigation et aux actions répétées');
    if (m[1].toLowerCase() === 'h1' && /<span[^>]*>[^<]{2,}<\/span>/.test(contenu) && contenu.replace(/<[^>]*>/g, '').trim().length > 18)
      signaler('attention', f, texte, pos, 'H1', 'titre en deux tons (slogan) ? le titre = nom de l\'écran ou de l\'objet, un seul ton, une ligne');
    const brut = contenu.replace(/<[^>]*>/g, '').trim();
    const mots = brut.split(/\s+/).filter((w) => /^\p{L}{3,}/u.test(w));
    if (mots.length >= 3 && mots.every((w) => /^\p{Lu}/u.test(w))) signaler('info', f, texte, pos, 'X6', `Majuscule À Chaque Mot (« ${brut.slice(0, 40)} ») : casse de phrase`);
  }
  const horsTitres = texteVisibleHtml(texte.replace(/<(h[1-6])[^>]*>[\s\S]*?<\/\1>/gi, (x) => x.replace(/[^\n]/g, ' ')));
  emojis(f, texte, horsTitres, 0, 'dans le texte');
  if (/class="[^"]*\b(eyebrow|surtitre|kicker|overline)\b/.test(texte)) {
    const i = texte.search(/class="[^"]*\b(eyebrow|surtitre|kicker|overline)\b/);
    signaler('info', f, texte, i, 'T4', 'surtitre au-dessus du titre : à supprimer sauf information concrète (état, source)');
  }
  for (const m of texte.matchAll(/class="[^"]*\b(hero|jumbotron)\b[^"]*"/gi)) signaler('attention', f, texte, m.index, 'M1', 'bloc « hero » dans une app : montrer le travail en cours');
  // Cartes imbriquées : profondeur des class="…carte|card…"
  let profondeur = 0; const pile = [];
  for (const m of texte.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/gi)) {
    const [, fin, tag, attrs] = m;
    if (/^(br|img|input|meta|link|hr|use|path|source|col|area|wbr)$/i.test(tag) || /\/$/.test(attrs)) continue;
    if (!fin) {
      const carte = /class="[^"]*\b(carte|card)\b/.test(attrs);
      if (carte && profondeur > 0) signaler('attention', f, texte, m.index, 'F4', 'carte dans une carte : sections à plat dans un seul objet');
      pile.push(carte); if (carte) profondeur++;
    } else if (pile.length) { if (pile.pop()) profondeur--; }
  }
  return /<table/i.test(texte);
}

/* ---------- Règles JS (chaînes seulement) ---------- */
function reglesJs(f, texte, js, decalage) {
  const propre = sansCommentairesJs(js);
  // Chaînes seulement (le reste est blanchi) ; les chaînes qui contiennent du CSS sont blanchies aussi.
  const chaines = propre.replace(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1|[^'"`]+/g, (m, q, contenu) =>
    (q ? (RESSEMBLE_CSS.test(contenu) ? ' ' + contenu.replace(/[^\n]/g, ' ') + ' ' : ' ' + contenu + ' ') : m.replace(/[^\n]/g, ' ')));
  motifsSur(f, texte, chaines, decalage, MOTIFS_TEXTE);
  emojis(f, texte, chaines, decalage, 'dans une chaîne affichée');
  accords(f, texte, chaines, decalage);
}

/* ---------- Parcours ---------- */
const fichiers = listerFichiers(chemins, new Set([...EXT_CSS, ...EXT_JS, ...EXT_HTML]), ignores);
let tableaux = false, tabulaires = false, animations = false, reduit = false;
for (const f of fichiers) {
  const texte = lire(f), ext = f.slice(f.lastIndexOf('.')).toLowerCase();
  const sansComm = EXT_CSS.has(ext) ? texte.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')) : EXT_JS.has(ext) ? sansCommentairesJs(texte) : texte.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  motifsSur(f, texte, sansComm, 0, MOTIFS_SOURCE);
  if (/tabular-nums/.test(texte)) tabulaires = true;
  if (EXT_CSS.has(ext)) { const r = reglesCss(f, texte, texte, 0); animations ||= r.animations; reduit ||= r.reduit; }
  else if (EXT_HTML.has(ext)) {
    if (reglesHtml(f, texte)) tableaux = true;
    for (const b of cssDansHtml(texte)) { const r = reglesCss(f, texte, b.css, b.decalage); animations ||= r.animations; reduit ||= r.reduit; }
    for (const b of jsDansHtml(texte)) reglesJs(f, texte, b.js, b.decalage);
  } else if (EXT_JS.has(ext)) { reglesJs(f, texte, texte, 0); if (/<table|createElement\(['"]table/.test(texte)) tableaux = true; }
}
const globaux = [];
if (tableaux && !tabulaires) globaux.push('[T6] des tableaux sont affichés mais aucune règle font-variant-numeric: tabular-nums : chiffres alignés, unités écrites');
if (animations && !reduit) globaux.push('[I1] des transitions/animations existent sans @media (prefers-reduced-motion: reduce)');

/* ---------- Rapport ---------- */
resultats.sort((a, b) => a.f.localeCompare(b.f) || a.ligne - b.ligne);
const att = resultats.filter((r) => r.niveau === 'attention'), inf = resultats.filter((r) => r.niveau === 'info');
console.log(`detecter-look-ia : ${fichiers.length} fichier(s) analysé(s).`);
for (const [titre, liste] of [['ATTENTION (à corriger sauf justification)', att], ['À VÉRIFIER (souvent légitime)', inf]]) {
  if (!liste.length) continue;
  console.log(`\n${titre} : ${liste.length}`);
  for (const r of liste) console.log(formater(r.f, r.ligne, r.code, r.msg, r.extrait));
}
if (globaux.length) console.log('\nPROJET :\n  ' + globaux.join('\n  '));
const codes = [...new Set(resultats.map((r) => r.code))].sort();
console.log(`\nBilan : ${att.length} à corriger, ${inf.length} à vérifier, ${globaux.length} remarque(s) projet.` + (codes.length ? ` Codes : ${codes.join(', ')} (détail et faux positifs : references/anti-look-ia.md).` : ''));
console.log('Rappel : ce script ne voit pas tout. Faire aussi la revue visuelle (checklist du catalogue) et des captures à 390 px et 1440 px.');
process.exit(options.strict && (att.length || globaux.length) ? 1 : 0);
