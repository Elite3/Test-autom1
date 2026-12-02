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
const VUES = ['fleet', 'diag', 'oscillo', 'depesage', 'events', 'screens'];
const MACHINES = ['E01', 'E07', 'E12', 'E15', 'E22', 'E30'];

(async () => {
  const browser = await chromium.launch();
  const pb = [];
  let n = 0;
  for (const grand of [false, true]) {
    for (const w of LARGEURS) {
      const page = await browser.newPage({ viewport: { width: w, height: 900 } });
      page.on('pageerror', e => pb.push({ err: e.message }));
      await page.goto(HTML); await page.waitForTimeout(1200);
      if (grand) await page.evaluate(() => { const b = document.querySelector('[data-apparence="taille"]'); b.click(); b.click(); });
      for (const m of MACHINES) {
        await page.evaluate(id => selectMachine(id), m); await page.waitForTimeout(250);
        for (const v of VUES) {
          if (v === 'fleet' && m !== 'E01') continue;
          await page.evaluate(x => switchMainTab(x), v); await page.waitForTimeout(220);
          n++;
          const r = await page.evaluate(() => {
            const out = [];
            const docW = document.documentElement.scrollWidth, vw = document.documentElement.clientWidth;
            if (docW > vw + 1) out.push({ quoi: 'page', de: docW - vw });
            for (const el of document.querySelectorAll('body *')) {
              if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
              const cs = getComputedStyle(el);
              if (!/(auto|scroll)/.test(cs.overflowX)) continue;
              if (el.closest('[hidden],.tiroir')) continue;
              const de = el.scrollWidth - el.clientWidth;
              if (de > 1) out.push({ quoi: (el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : el.tagName) + ' > ' + ((el.querySelector('h2,table')||{}).id || (el.closest('section') && (el.closest('section').querySelector('h2')||{}).textContent) || ''), de });
            }
            return out;
          });
          r.forEach(x => pb.push(Object.assign({ w, grand, m, v }, x)));
        }
      }
      await page.close();
    }
  }
  await browser.close();
  const uniq = {};
  pb.forEach(p => { const k = (p.quoi || p.err) + '|' + p.v; (uniq[k] = uniq[k] || []).push(p.w + (p.grand ? 'G' : '') + ':' + (p.m || '') + ':' + (p.de || '')); });
  console.log(`${n} écrans contrôlés, ${pb.length} débordement(s)`);
  Object.keys(uniq).forEach(k => console.log('  ' + k + '  ' + uniq[k].slice(0, 8).join(' ') + (uniq[k].length > 8 ? ' …+' + (uniq[k].length - 8) : '')));
  process.exit(pb.length ? 1 : 0);
})();
