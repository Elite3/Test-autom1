// tests/ui-local.js — scénarios UI en mode local (file://). NODE_PATH=$(npm root -g) node tests/ui-local.js
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), TMP = path.join(__dirname, 'ui-tmp');
const HTML = 'file://' + path.join(ROOT, 'src', 'index.html');
const S = (n) => path.join(ROOT, 'samples', n);
const TR = 'Trace_20250314T091500_LWF.txt', H1 = 'History_20250310T061200.txt';
function mk(p, src) { fs.mkdirSync(path.dirname(p), { recursive: true }); if (src === null) fs.writeFileSync(p, ''); else if (typeof src === 'string' && fs.existsSync(src)) fs.copyFileSync(src, p); else fs.writeFileSync(p, src); }
// Arborescence de test
fs.rmSync(TMP, { recursive: true, force: true });
mk(path.join(TMP, 'Parc/E03', TR), S(TR));
mk(path.join(TMP, 'Parc/E03', H1), S(H1));
mk(path.join(TMP, 'Parc/Tube 22/Traces', TR), S(TR));
mk(path.join(TMP, 'Only/E05', H1), S(H1));
mk(path.join(TMP, 'Only/E06', TR), S(TR));
mk(path.join(TMP, 'Bad/E07/notes.txt'), 'bonjour\r\nrien a voir\r\n');
mk(path.join(TMP, 'Bad/E07/vide.txt'), null);
mk(path.join(TMP, 'Bad/E07/Trace_20250101T000000_LWF.txt'), null);

const out = [];
const log = (k, v) => { out.push([k, v]); console.log(k.padEnd(48), typeof v === 'string' ? v : JSON.stringify(v)); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const takeErr = () => errors.splice(0);
  await page.goto(HTML);
  await page.waitForFunction(() => document.getElementById('meta-pts').textContent !== '0' && document.getElementById('meta-pts').textContent !== '—', null, { timeout: 30000 });
  log('boot: meta-pts', await page.textContent('#meta-pts'));
  log('boot: errors', takeErr());

  // Navigation onglets
  for (const t of ['fleet', 'diag', 'oscillo', 'depesage', 'events', 'screens', 'diag']) { await page.click('#mtab-' + t); await page.waitForTimeout(80); }
  log('tabs: errors', takeErr());

  // Recette % (onchange="recomputeDiagnostics()")
  await page.fill('#input-recipe-pct', '10'); await page.press('#input-recipe-pct', 'Enter'); await page.locator('#input-recipe-pct').blur();
  await page.waitForTimeout(100);
  log('recipe-pct change: errors', takeErr());
  log('recipe-pct: calc-line-avg after change', await page.textContent('#calc-line-avg'));

  // Oscillo : 🎯 Cibler sur constats, Zoom segment, clic curseur
  await page.click('#mtab-diag');
  const cibler = page.locator('#expert-findings-grid button:has-text("Cibler")');
  log('diag: nb boutons Cibler', await cibler.count());
  if (await cibler.count()) { await cibler.first().click(); await page.waitForTimeout(100); log('cibler: zoom lbl', await page.textContent('#zoom-range-lbl')); }
  await page.click('#mtab-depesage');
  const zb = page.locator('#depesage-segments-tbody button');
  if (await zb.count()) { await zb.first().click(); await page.waitForTimeout(100); log('zoom segment: lbl', await page.textContent('#zoom-range-lbl')); }
  const box = await page.locator('#osc-1').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2); await page.waitForTimeout(100);
  log('cursor click: time badge', await page.textContent('#insp-time-badge'));
  log('oscillo: errors', takeErr());

  // Import dossier (webkitdirectory) : Parc/E03 + Parc/Tube 22/Traces
  await page.setInputFiles('#input-folder', path.join(TMP, 'Parc'));
  await page.waitForTimeout(1500);
  const modalOpen = await page.evaluate(() => !document.getElementById('upload-modal').classList.contains('hidden'));
  log('folder import: modal open?', modalOpen);
  log('folder import: fleet', await page.evaluate(() => ['E03', 'E22'].map(id => [id, app.fleet[id].traces.length, app.fleet[id].histories.length, app.fleet[id].traces[0] && app.fleet[id].traces[0].path])));
  log('folder import: errors', takeErr());

  // Zoom à 99 % sur une trace courte (30 points) -> E03
  await page.evaluate(() => selectMachine('E03')); await page.waitForTimeout(300);
  log('E03 rows', await page.evaluate(() => app.rows.length));
  await page.click('#mtab-oscillo');
  await page.locator('#zoom-start').fill('99'); await page.waitForTimeout(200);
  log('zoom-start=99 sur trace 30 pts: errors', takeErr());
  await page.evaluate(() => setZoomWindow(0, 100));
  // dernier point : Cibler sur dernier index
  await page.evaluate(() => zoomAroundIndex(app.rows.length - 1)); await page.waitForTimeout(150);
  log('zoomAroundIndex(last): lbl / errors', [await page.textContent('#zoom-range-lbl'), takeErr()]);

  // ZIP 02/Trace...
  const zipPath = path.join(TMP, 'arch.zip');
  const zb64 = await page.evaluate(async (txt) => { const z = new JSZip(); z.file('02/' + 'Trace_20250314T091500_LWF.txt', txt); return await z.generateAsync({ type: 'base64' }); }, fs.readFileSync(S(TR), 'latin1'));
  fs.writeFileSync(zipPath, Buffer.from(zb64, 'base64'));
  await page.setInputFiles('#input-files', zipPath); await page.waitForTimeout(1200);
  log('zip import 02/: E02 traces / modal?', await page.evaluate(() => [app.fleet.E02.traces.length, !document.getElementById('upload-modal').classList.contains('hidden')]));
  // ZIP placé dans un dossier machine, entrées à la racine
  mk(path.join(TMP, 'ZipInFolder/E09/x.zip'), '');
  const zb64b = await page.evaluate(async (txt) => { const z = new JSZip(); z.file('Trace_20250314T091500_LWF.txt', txt); return await z.generateAsync({ type: 'base64' }); }, fs.readFileSync(S(TR), 'latin1'));
  fs.writeFileSync(path.join(TMP, 'ZipInFolder/E09/x.zip'), Buffer.from(zb64b, 'base64'));
  await page.evaluate(() => { app.snMap = {}; });
  await page.setInputFiles('#input-folder', path.join(TMP, 'ZipInFolder')); await page.waitForTimeout(1200);
  log('zip dans dossier E09: modal? tube proposé', await page.evaluate(() => [!document.getElementById('upload-modal').classList.contains('hidden'), app.pending.map(c => [c.name, c.relPath, c.tube, c.tubeFrom])]));
  await page.evaluate(() => closeUploadModal());
  log('zip: errors', takeErr());

  // History seul / Trace seule
  await page.setInputFiles('#input-folder', path.join(TMP, 'Only')); await page.waitForTimeout(1200);
  await page.evaluate(() => selectMachine('E05')); await page.waitForTimeout(300);
  log('E05 history seul: badge / findings', await page.evaluate(() => [document.getElementById('meta-badge-source').textContent, document.getElementById('meta-sn').textContent, app.rows.length, document.querySelectorAll('#expert-findings-grid > div').length]));
  await page.evaluate(() => selectMachine('E06')); await page.waitForTimeout(300);
  log('E06 trace seule: rows', await page.evaluate(() => app.rows.length));
  log('only: errors', takeErr());

  // Fichiers non reconnus / vide
  await page.setInputFiles('#input-folder', path.join(TMP, 'Bad')); await page.waitForTimeout(1200);
  log('bad: toast', await page.textContent('#toast-box'));
  log('bad: modal open?', await page.evaluate(() => !document.getElementById('upload-modal').classList.contains('hidden')));
  log('bad: errors', takeErr());

  // forcedTargetMachineId persistant après annulation du sélecteur
  await page.evaluate(() => { app.forcedTargetMachineId = null; app.snMap = {}; });
  page.once('filechooser', fc => { /* annulation : on ne choisit rien */ });
  await page.evaluate(() => promptImportForMachine('E14'));
  await page.waitForTimeout(200);
  log('after cancel: forcedTargetMachineId', await page.evaluate(() => app.forcedTargetMachineId));
  mk(path.join(TMP, 'loose', 'Trace_20250314T091500_LWF.txt'), S(TR));
  await page.setInputFiles('#input-files', path.join(TMP, 'loose', TR)); await page.waitForTimeout(1200);
  log('fichier suivant (sans dossier) -> pending/E14 traces', await page.evaluate(() => [app.pending.map(c => [c.tube, c.tubeFrom]), app.fleet.E14.traces.length]));
  await page.evaluate(() => closeUploadModal());

  // Drag & drop d'un fichier (DataTransfer synthétique)
  const txt = fs.readFileSync(S(H1), 'latin1');
  await page.evaluate(async (t) => { const dt = new DataTransfer(); dt.items.add(new File([t], 'History_20250310T061200.txt')); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, txt);
  await page.waitForTimeout(1000);
  log('drop: modal open / pending', await page.evaluate(() => [!document.getElementById('upload-modal').classList.contains('hidden'), app.pending.map(c => [c.name, c.kind, c.tube, c.tubeFrom])]));
  await page.evaluate(() => closeUploadModal());
  log('drop: errors', takeErr());

  // Modal : "Tout affecter à" réinitialise les cases décochées
  await page.evaluate(() => { app.snMap = {}; });
  await page.setInputFiles('#input-files', [S(TR), S(H1)]); await page.waitForTimeout(1000);
  await page.locator('#upload-tbody input[type=checkbox]').first().uncheck();
  const before = await page.evaluate(() => app.pending.map(c => c.upload));
  await page.selectOption('#upload-modal select[onchange^="setAllPendingTube"]', 'E11');
  const after = await page.evaluate(() => app.pending.map(c => c.upload));
  log('setAllPendingTube: upload avant / après', [before, after]);
  log('setAllPendingTube: checkbox DOM après', await page.$$eval('#upload-tbody input[type=checkbox]', l => l.map(x => x.checked)));
  await page.evaluate(() => closeUploadModal());

  log('final errors', takeErr());
  fs.writeFileSync(path.join(__dirname, 'ui-local-results.json'), JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
