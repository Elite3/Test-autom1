#!/usr/bin/env node
// Construit src/index.html (fichier unique déployable sous Apps Script et ouvrable en local)
// à partir des sources app/ : thème (jetons → couleurs → skins → polices → composants),
// apparence.js, menu.js, moteur KCM (ktron-core.js) et interface (ktron-ui.js).
//   node ktron-app/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const app = (f) => readFileSync(join(ici, 'app', f), 'utf8');
const CSS = ['jetons', 'couleurs', 'skins', 'polices', 'composants'];
const JS = [['apparence', 'apparence.js'], ['menu', 'menu.js'], ['ktron-core', 'ktron-core.js'], ['ktron-ui', 'ktron-ui.js'], ['remplissages', 'remplissages.js'], ['liens-kcm', 'liens-kcm.js'], ['ajuste', 'ajuste.js'], ['demo', 'demo.js'], ['aide', 'aide.js']];

const refuser = (texte, motif, f) => { if (texte.toLowerCase().includes(motif)) throw new Error(`${f} contient « ${motif} » : interdit dans un bloc inliné`); };
const css = CSS.map((n) => {
  const t = app(`ui/${n}.css`); refuser(t, '</style', `${n}.css`);
  return `<style id="theme-${n}">\n${t.trim()}\n</style>`;
}).join('\n');
const js = JS.map(([id, f]) => {
  // « </script » (exemples d'usage en commentaire) neutralisé en « <\/script » : sans effet sur le JavaScript
  const t = app(`js/${f}`).replace(/<\/script/gi, '<\\/script');
  refuser(t, '</script', f);
  return `<script id="${id}">\n${t.trim()}\n</script>`;
}).join('\n');
const antiFlash = app('anti-flash.html').replace(/<!--[\s\S]*?-->\s*/, '').trim();

let html = app('index.src.html');
for (const [marque, contenu] of [['<!--@anti-flash-->', antiFlash], ['<!--@css-->', css], ['<!--@js-->', js]]) {
  if (!html.includes(marque)) throw new Error(`marque ${marque} absente de index.src.html`);
  html = html.replace(marque, () => contenu);
}
html = '<!-- Fichier GÉNÉRÉ par build.mjs à partir de app/ : ne pas modifier à la main. -->\n' + html;
writeFileSync(join(ici, 'src', 'index.html'), html);
console.log(`src/index.html : ${(html.length / 1024).toFixed(0)} Ko`);
