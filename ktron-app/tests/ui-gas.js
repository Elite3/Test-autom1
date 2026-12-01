// tests/ui-gas.js — scénarios UI en mode GAS simulé (stub google.script.run injecté par addInitScript).
//   NODE_PATH=$(npm root -g) node tests/ui-gas.js
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const HTML = 'file://' + path.join(ROOT, 'src', 'index.html');
const TR = fs.readFileSync(path.join(ROOT, 'samples/Trace_20250314T091500_LWF.txt'), 'latin1');
const H1 = fs.readFileSync(path.join(ROOT, 'samples/History_20250310T061200.txt'), 'latin1');
const XSS = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
const trWithSn = (sn) => TR.replace('SN: 99887766554', 'SN: ' + sn);
const gz = (t) => zlib.gzipSync(Buffer.from(t, 'latin1')).toString('base64');

// Contenu Drive simulé : id -> {text, delay, fail}
const files = {
  t01: { text: trWithSn('SN-E01'), delay: 20 }, h01: { text: H1, delay: 20 },
  t03: { text: trWithSn('SN-E03'), delay: 1500 },
  t05: { text: trWithSn('SN-E05'), delay: 30 },
  t07: { text: trWithSn('SN-E07'), delay: 50, fail: 'Quota Drive dépassé' },
  t08: { text: trWithSn('SN-E08'), delay: 20 }, h08: { text: H1, delay: 20 },
  t09a: { text: trWithSn('SN-E09A'), delay: 1200 }, t09b: { text: trWithSn('SN-E09B'), delay: 30 }
};
const store = {}; for (const [k, v] of Object.entries(files)) store[k] = { data: gz(v.text), raw: Buffer.from(v.text, 'latin1').toString('base64'), delay: v.delay, fail: v.fail || null, size: v.text.length };
const F = (id, name, updated) => ({ id, name, path: name, size: files[id] ? files[id].text.length : 10, updated: updated || 1 });
const index = {
  _config: { rootName: 'Parc', rootUrl: 'https://drive/root', sheetUrl: 'https://sheet', user: 'u', snMap: {} },
  _cache: { files: {}, tubes: {} },
  E01: { folderUrl: 'https://drive/E01', traces: [F('t01', 'Trace_20250314T091500_LWF.txt')], histories: [F('h01', 'History_20250310T061200.txt')], screens: [] },
  E03: { folderUrl: 'https://drive/E03', traces: [F('t03', 'Trace_20250314T091500_LWF.txt')], histories: [], screens: [] },
  E05: { folderUrl: 'https://drive/E05', traces: [F('t05', 'Trace_20250314T091500_LWF.txt')], histories: [], screens: [] },
  E07: { folderUrl: 'https://drive/E07', traces: [F('t07', 'Trace_20250314T091500_LWF.txt')], histories: [], screens: [] },
  E08: { folderUrl: 'https://drive/E08', traces: [F('t08', 'Trace_' + XSS + '_LWF.txt')], histories: [F('h08', 'History_' + XSS + '.txt')], screens: [{ id: 's08', name: 'Screen' + XSS + '.png', path: 'x', dataUrl: '' }] },
  E09: { folderUrl: 'https://drive/E09', traces: [F('t09b', 'Trace_20250316T000000_LWF.txt', 3), F('t09a', 'Trace_20250315T000000_LWF.txt', 2)], histories: [], screens: [] }
};

const INIT = `(() => {
  const STORE = ${JSON.stringify(store)};
  const INDEX = ${JSON.stringify(index)};
  window.__calls = [];
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  let upN = 0;
  const impl = {
    async getFleetIndexFromDrive() { await wait(10); return JSON.parse(JSON.stringify(INDEX)); },
    async getDriveFilePayload(id, opts) { const s = STORE[id]; if (!s) throw new Error('not found ' + id); await wait(s.delay); if (s.fail) throw new Error(s.fail); return { id, name: id, size: s.size, enc: opts && opts.gzip ? 'gzip-b64' : 'b64', data: opts && opts.gzip ? s.data : s.raw }; },
    async uploadFileToTube(tube, name, payload, meta) { await wait(5); upN++; return { status: 'created', id: 'up' + upN, name, url: 'u', tube }; },
    async saveFileSummaries(list) { return true; },
    async saveTubeSummary() { return true; },
    async saveAuditReportToDrive(json) { window.__audit = JSON.parse(json); return { url: 'x', name: 'Audit.json' }; },
    async getDriveImageDataUrl(id) { await wait(5); return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='; }
  };
  function runner(ok, ko) {
    return new Proxy({}, { get(_, k) {
      if (k === 'withSuccessHandler') return f => runner(f, ko);
      if (k === 'withFailureHandler') return f => runner(ok, f);
      if (k === 'withUserObject') return () => runner(ok, ko);
      return (...a) => { window.__calls.push([k, a.length]); Promise.resolve().then(() => impl[k](...JSON.parse(JSON.stringify(a)))).then(r => setTimeout(() => ok && ok(r), 0), e => setTimeout(() => ko && ko({ message: e.message }), 0)); };
    } });
  }
  window.google = { script: { run: runner(null, null) } };
})();`;

const out = [];
const log = (k, v) => { out.push([k, v]); console.log(k.padEnd(58), typeof v === 'string' ? v : JSON.stringify(v)); };
const state = (page) => page.evaluate(() => ({ active: app.activeMachineId, header: document.getElementById('header-machine-select').value, tabExx: document.getElementById('tab-exx-lbl')?.textContent, metaSn: document.getElementById('meta-sn').textContent, appMetaSn: app.meta && app.meta.sn, analysisRows: app.analysis && app.analysis.summary ? app.rows.length : 0, period: document.getElementById('trace-period-label').textContent }));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.dismiss());
  const takeErr = () => errors.splice(0);
  await page.goto(HTML);
  await page.waitForFunction(() => app.fleet.E01.traces.length && app.meta, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  log('boot GAS: badge / active / metaSn', await page.evaluate(() => [document.getElementById('env-mode-badge').textContent, app.activeMachineId, document.getElementById('meta-sn').textContent]));
  log('boot GAS: errors', takeErr());

  // XSS : noms de fichiers Drive dans arbre / historique / captures / modal
  await page.evaluate(() => selectMachine('E08')); await page.waitForTimeout(600);
  await page.click('#mtab-events'); await page.waitForTimeout(200);
  await page.click('#mtab-screens'); await page.waitForTimeout(300);
  await page.evaluate(() => openScreenModal(0)); await page.waitForTimeout(200); await page.evaluate(() => closeScreenModal());
  await page.evaluate(async (x) => { const dt = new DataTransfer(); dt.items.add(new File(['x\\r\\n'], 'Trace_' + x + '_LWF.txt')); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, XSS);
  await page.waitForTimeout(600);
  await page.evaluate(() => closeUploadModal());
  log('XSS: window.__xss / img injectés', await page.evaluate(() => [window.__xss || 0, document.querySelectorAll('img[src="x"]').length]));
  await page.click('#mtab-diag');

  // Course 1 : selectMachine('E03') (trace lente) puis selectMachine('E05') sans attendre
  await page.evaluate(() => { selectMachine('E03'); selectMachine('E05'); });
  await page.waitForTimeout(2500);
  log('race E03->E05 : état final', await state(page));
  // Export audit dans cet état
  await page.evaluate(() => exportAuditReport()); await page.waitForTimeout(300);
  log('audit après course : activeTube / equipment.sn', await page.evaluate(() => [window.__audit && window.__audit.activeTube, window.__audit && window.__audit.activeTubeDetail.equipment && window.__audit.activeTubeDetail.equipment.sn]));

  // Course 2 : échec de lecture Drive (E07) -> données précédentes conservées ?
  await page.evaluate(() => selectMachine('E05')); await page.waitForTimeout(500);
  await page.evaluate(() => selectMachine('E07')); await page.waitForTimeout(800);
  log('E05 -> E07 (lecture échoue) : état', await state(page));
  log('E07 diag findings titres', await page.evaluate(() => app.findings.slice(0, 3).map(f => f.title)));

  // Course 3 : arbre — clic trace lente (09a) puis rapide (09b) dans E09
  await page.evaluate(() => selectMachine('E09')); await page.waitForTimeout(600);
  log('E09 initial', await page.evaluate(() => [app.meta.sn, curSlot().activeTraceIdx, curSlot().traces.map(t => t.name)]));
  await page.evaluate(() => { loadActiveTrace(1); loadActiveTrace(0); });
  await page.waitForTimeout(1800);
  log('E09 clic 09a(lent) puis 09b : affiché / activeIdx / rows libérées', await page.evaluate(() => [app.meta.sn, curSlot().activeTraceIdx, curSlot().traces.map(t => [t.meta && t.meta.sn, !!t.rows]), app.rows === curSlot().traces[curSlot().activeTraceIdx].rows]));

  // analyzeFleet pendant la navigation
  await page.evaluate(() => { analyzeFleet(true); selectMachine('E03'); setTimeout(() => selectMachine('E01'), 100); });
  await page.waitForFunction(() => !app.analyzing, null, { timeout: 30000 }); await page.waitForTimeout(2000);
  log('analyzeFleet + navigation : état', await state(page));
  log('analyzeFleet : trace active a ses rows ?', await page.evaluate(() => { const s = curSlot(); const t = s.traces[s.activeTraceIdx]; return [s.id, !!(t && t.rows), app.rows === (t && t.rows)]; }));
  log('analyzeFleet : errors', takeErr());

  // Modal d'affectation en mode GAS
  await page.evaluate(() => { app.snMap = {}; app.autoUpload = true; });
  const dropTwo = () => page.evaluate(async ([t, h]) => { const dt = new DataTransfer(); dt.items.add(new File([t], 'Trace_20250320T000000_LWF.txt')); dt.items.add(new File([h], 'History_20250320T000000.txt')); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, [trWithSn('SN-NEW'), H1.replace('99887766554', 'SN-NEWH')]);
  // a) annuler
  let n0 = await page.evaluate(() => window.__calls.filter(c => c[0] === 'uploadFileToTube').length);
  await dropTwo(); await page.waitForTimeout(800);
  log('modal GAS ouverte ?', await page.evaluate(() => !document.getElementById('upload-modal').classList.contains('hidden')));
  await page.click('#upload-modal button:has-text("Annuler")'); await page.waitForTimeout(300);
  log('annuler : uploads / E01 traces', await page.evaluate((n) => [window.__calls.filter(c => c[0] === 'uploadFileToTube').length - n, app.fleet.E01.traces.map(t => t.name)], n0));
  // b) décocher 1, "Tout affecter à" E11, confirmer
  n0 = await page.evaluate(() => window.__calls.filter(c => c[0] === 'uploadFileToTube').length);
  await dropTwo(); await page.waitForTimeout(800);
  await page.locator('#upload-tbody input[type=checkbox]').nth(1).uncheck();
  await page.selectOption('#upload-modal select[onchange^="setAllPendingTube"]', 'E11');
  log('Tout affecter E11 : flags upload', await page.evaluate(() => app.pending.map(c => [c.name, c.upload, c.tube])));
  await page.click('#upload-confirm-btn'); await page.waitForTimeout(1500);
  log('confirm : nb uploadFileToTube (attendu 1)', await page.evaluate((n) => window.__calls.filter(c => c[0] === 'uploadFileToTube').length - n, n0));
  // c) changer la machine d'une ligne
  await page.evaluate(() => { app.fleet.E12.traces = []; });
  await dropTwo(); await page.waitForTimeout(800);
  await page.locator('#upload-tbody select').nth(0).selectOption('E12');
  await page.click('#upload-confirm-btn'); await page.waitForTimeout(1500);
  log('ligne changée -> E12 traces', await page.evaluate(() => app.fleet.E12.traces.map(t => [t.name, t.driveId])));
  log('modal : errors', takeErr());

  log('final errors', takeErr());
  fs.writeFileSync(path.join(__dirname, 'ui-gas-results.json'), JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
