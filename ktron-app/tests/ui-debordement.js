/**
 * tests/ui-debordement.js - Aucun défilement horizontal : ni la page, ni un bloc interne (tableau, carte…).
 *   NODE_PATH=$(npm root -g) node tests/ui-debordement.js
 * Parc de démonstration, 6 vues, plusieurs machines, 7 largeurs d'écran, taille de texte normale et grande.
 */
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const HTML = 'file://' + path.join(__dirname, '..', 'src', 'index.html');
const LARGEURS = [390, 768, 1024, 1280, 1366, 1536, 1920];
const VUES = ['fleet', 'diag', 'oscillo', 'remplissages', 'depesage', 'events', 'screens'];
const MACHINES = ['E01', 'E07', 'E12', 'E15', 'E22', 'E30'];
// Réglages d'apparence (préréglages du kit) : défaut, puis les dispositions « menu en haut » en police large / tactile
const APPARENCES = [
  null,
  { c: 'atelier', s: 'moderne', p: 'atkinson', d: 'tactile', n: 'haut' },
  { c: 'soleil', s: 'industriel', p: 'atkinson', d: 'tactile', n: 'haut' },
  { c: 'etudes', s: 'epure', p: 'plex', d: 'compacte', n: 'haut' },
];

(async () => {
  const browser = await chromium.launch();
  const pb = [];
  let n = 0;
  const CONFIGS = [{ ap: null, grand: false }, { ap: null, grand: true }, ...APPARENCES.slice(1).map(ap => ({ ap, grand: false }))];
  for (const { ap, grand } of CONFIGS) {
    const machines = ap ? ['E01', 'E22'] : MACHINES;
    for (const w of LARGEURS) {
      const page = await browser.newPage({ viewport: { width: w, height: 900 } });
      page.on('pageerror', e => pb.push({ err: e.message }));
      await page.goto(HTML); await page.waitForTimeout(1200);
      if (grand) await page.evaluate(() => { const b = document.querySelector('[data-apparence="taille"]'); b.click(); b.click(); });
      if (ap) await page.evaluate(a => { Object.keys(a).forEach(k => document.documentElement.setAttribute('data-' + k, a[k])); window.dispatchEvent(new Event('resize')); }, ap);
      const tag = ap ? ap.n + '/' + ap.d + '/' + ap.p : (grand ? 'G' : '');
      for (const m of machines) {
        await page.evaluate(id => selectMachine(id), m); await page.waitForTimeout(250);
        for (const v of VUES) {
          if (v === 'fleet' && m !== 'E01') continue;
          await page.evaluate(x => switchMainTab(x), v); await page.waitForTimeout(220);
          n++;
          const r = await page.evaluate((verifTiroir) => {
            const out = [];
            const docW = document.documentElement.scrollWidth, vw = document.documentElement.clientWidth;
            if (docW > vw + 1) out.push({ quoi: 'page', de: docW - vw });
            for (const el of document.querySelectorAll('body *')) {
              if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
              const cs = getComputedStyle(el);
              if (!/(auto|scroll)/.test(cs.overflowX)) continue;
              if (el.closest('[hidden]')) continue;
              const de = el.scrollWidth - el.clientWidth;
              if (de > 1) out.push({ quoi: (el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : el.tagName) + ' > ' + ((el.querySelector('h2,table')||{}).id || (el.closest('section') && (el.closest('section').querySelector('h2')||{}).textContent) || ''), de });
            }
            return out;
          }, false);
          r.forEach(x => pb.push(Object.assign({ w, grand: tag, m, v }, x)));
        }
      }
      // Tiroir des interfaces KCM (tableau dans un conteneur à marges internes)
      await page.evaluate(() => { if (!GASBridge.isGasEnv()) stock.ecrire('ktron:kcmLinks', JSON.stringify(Object.fromEntries(MACHINE_IDS.map((id, i) => [id, 'http://192.168.117.' + (150 + i) + '/dir.cgi'])))); ouvrirLiensKcm('E01'); }); await page.waitForTimeout(250);
      const t = await page.evaluate(() => { const d = document.getElementById('kcm-modal'); return { de: d.scrollWidth - d.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      if (t.de > 1 || t.page > 1) pb.push({ w, grand: tag, m: '-', v: 'tiroir-kcm', quoi: 'kcm-modal', de: Math.max(t.de, t.page) });
      await page.close();
    }
  }
  await browser.close();
  const uniq = {};
  pb.forEach(p => { const k = (p.quoi || p.err) + '|' + p.v; (uniq[k] = uniq[k] || []).push(p.w + (p.grand ? '[' + p.grand + ']' : '') + ':' + (p.m || '') + ':' + (p.de || '')); });
  console.log(`${n} écrans contrôlés, ${pb.length} débordement(s)`);
  Object.keys(uniq).forEach(k => console.log('  ' + k + '  ' + uniq[k].slice(0, 8).join(' ') + (uniq[k].length > 8 ? ' …+' + (uniq[k].length - 8) : '')));
  process.exit(pb.length ? 1 : 0);
})();
