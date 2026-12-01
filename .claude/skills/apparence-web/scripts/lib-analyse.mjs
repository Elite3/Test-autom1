// Outils communs aux scripts de contrôle (Node 18+, sans dépendance).
// Analyse CSS volontairement simple : assez pour des feuilles de style d'application, pas un parseur complet.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

export const EXT_CSS = new Set(['.css', '.scss', '.less']);
export const EXT_JS = new Set(['.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx', '.gs']);
export const EXT_HTML = new Set(['.html', '.htm', '.vue', '.svelte']);
const IGNORES_PAR_DEFAUT = ['node_modules', '.git', 'dist', 'build', 'coverage', '.next', '.nuxt', 'vendor'];

/** Lit les arguments : chemins + options --cle=valeur ou --drapeau. */
export function lireArgs(argv) {
  const chemins = [], options = {};
  for (const a of argv) {
    if (a.startsWith('--')) {
      const i = a.indexOf('=');
      if (i < 0) options[a.slice(2)] = true; else options[a.slice(2, i)] = a.slice(i + 1);
    } else chemins.push(a);
  }
  return { chemins, options };
}

/** Liste récursive des fichiers à analyser. */
export function listerFichiers(chemins, extensions, ignores = []) {
  const ign = new Set([...IGNORES_PAR_DEFAUT, ...ignores]);
  const sortie = [];
  const visiter = (p) => {
    let st;
    try { st = statSync(p); } catch { return; }
    if (st.isDirectory()) {
      if (ign.has(basename(p))) return;
      for (const n of readdirSync(p).sort()) visiter(join(p, n));
    } else if (extensions.has(extname(p).toLowerCase())) sortie.push(p);
  };
  for (const c of chemins.length ? chemins : ['.']) visiter(c);
  return sortie;
}

export const lire = (f) => readFileSync(f, 'utf8');

/** Numéro de ligne (1-based) d'une position dans un texte. */
export function fabriqueLigne(texte) {
  const debuts = [0];
  for (let i = 0; i < texte.length; i++) if (texte[i] === '\n') debuts.push(i + 1);
  return (pos) => {
    let bas = 0, haut = debuts.length - 1;
    while (bas < haut) { const m = (bas + haut + 1) >> 1; if (debuts[m] <= pos) bas = m; else haut = m - 1; }
    return bas + 1;
  };
}

/** Remplace les commentaires CSS par des espaces (les positions et les lignes restent justes). */
export function sansCommentairesCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

/** Remplace les commentaires JS par des espaces en respectant les chaînes. */
export function sansCommentairesJs(js) {
  let out = '', i = 0, q = null;
  while (i < js.length) {
    const c = js[i], d = js[i + 1];
    if (q) {
      out += c;
      if (c === '\\') { out += d ?? ''; i += 2; continue; }
      if (c === q) q = null;
      i++; continue;
    }
    if (c === '"' || c === "'" || c === '`') { q = c; out += c; i++; continue; }
    if (c === '/' && d === '/') { while (i < js.length && js[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && d === '*') {
      const fin = js.indexOf('*/', i + 2), stop = fin < 0 ? js.length : fin + 2;
      out += js.slice(i, stop).replace(/[^\n]/g, ' '); i = stop; continue;
    }
    out += c; i++;
  }
  return out;
}

/**
 * Découpe une feuille CSS en déclarations.
 * Rend [{ selecteur, propriete, valeur, pos, contexte }] où contexte = liste des préludes englobants (@media…).
 */
export function declarationsCss(cssBrut) {
  const css = sansCommentairesCss(cssBrut);
  const res = [], pile = [];
  let debut = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") { const f = css.indexOf(c, i + 1); if (f > 0) i = f; continue; }
    if (c === '{') {
      pile.push(css.slice(debut, i).trim());
      debut = i + 1;
    } else if (c === ';' || c === '}') {
      const morceau = css.slice(debut, i);
      const k = morceau.indexOf(':');
      const selecteur = [...pile].reverse().find((s) => !s.startsWith('@')) || '';
      if (k > 0 && pile.length && !pile[pile.length - 1].startsWith('@')) {
        const propriete = morceau.slice(0, k).trim().toLowerCase();
        if (/^(--)?[a-z-]+$/.test(propriete)) {
          const decal = morceau.length - morceau.trimStart().length;
          res.push({ selecteur, propriete, valeur: morceau.slice(k + 1).trim(), pos: debut + decal, contexte: pile.filter((s) => s.startsWith('@')) });
        }
      }
      if (c === '}') pile.pop();
      debut = i + 1;
    }
  }
  return res;
}

/** Blocs <style> et attributs style="" d'un HTML, avec leur décalage dans le fichier. */
export function cssDansHtml(html) {
  const blocs = [];
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) blocs.push({ css: m[1], decalage: m.index + m[0].indexOf('>') + 1, inline: false });
  for (const m of html.matchAll(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const v = m[2] ?? m[3];
    blocs.push({ css: `x{${v}}`, decalage: m.index + m[0].indexOf(v) - 2, inline: true });
  }
  return blocs;
}

/** Scripts <script> d'un HTML (sans src), avec décalage. */
export function jsDansHtml(html) {
  const blocs = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) blocs.push({ js: m[1], decalage: m.index + m[0].indexOf('>') + 1 });
  return blocs;
}

/** Texte visible approximatif d'un HTML : on blanchit balises, scripts et styles en gardant les positions. */
export function texteVisibleHtml(html) {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/<[^>]*>/g, (m) => m.replace(/[^\n]/g, ' '));
}

export const COULEURS_NOMMEES = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));

/** Couleur littérale dans une valeur CSS ? Rend le texte trouvé ou null. */
export function couleurLitterale(valeur, nommeesAussi = true) {
  const v = valeur.replace(/url\([^)]*\)/gi, '').replace(/var\(\s*--[\w-]+/g, 'var(');
  let m = v.match(/#[0-9a-f]{3,8}\b/i);
  if (m) return m[0];
  m = v.match(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
  if (m) return m[0] + '…)';
  if (nommeesAussi) {
    for (const mot of v.toLowerCase().match(/[a-z]+/g) || []) if (COULEURS_NOMMEES.has(mot)) return mot;
  }
  return null;
}

/** Toutes les couleurs littérales d'une valeur CSS (sans doublon). */
export function couleursLitterales(valeur, nommeesAussi = true) {
  const v = valeur.replace(/url\([^)]*\)/gi, '').replace(/var\(\s*--[\w-]+/g, 'var(');
  const r = [...(v.match(/#[0-9a-f]{3,8}\b/gi) || [])];
  for (const m of v.matchAll(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/gi)) r.push(m[0]);
  if (nommeesAussi) for (const mot of v.toLowerCase().match(/[a-z]+/g) || []) if (COULEURS_NOMMEES.has(mot)) r.push(mot);
  return [...new Set(r)];
}

/** Affichage commun : chemin:ligne  [code] message. */
export function formater(f, ligne, code, message, extrait) {
  const e = extrait ? `\n      ${extrait.trim().slice(0, 140)}` : '';
  return `  ${f}:${ligne}  [${code}] ${message}${e}`;
}

/** Ligne de texte autour d'une position (pour les extraits). */
export function ligneDe(texte, pos) {
  const a = texte.lastIndexOf('\n', pos - 1) + 1, b = texte.indexOf('\n', pos);
  return texte.slice(a, b < 0 ? texte.length : b);
}

/** Échappatoire volontaire : un commentaire « apparence-ok » sur la ligne fait ignorer le signalement. */
export const estToleree = (texte, pos) => /apparence-ok/.test(ligneDe(texte, pos));
