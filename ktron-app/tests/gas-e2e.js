/**
 * tests/gas-e2e.js - End-to-end test of the Apps Script integration WITHOUT Google.
 *
 *   NODE_PATH=$(npm root -g) node tests/gas-e2e.js
 *
 * - src/Code.gs runs in Node inside tests/gas-mock.js (in-memory Drive / Sheets / Properties…).
 * - src/index.html runs in Chromium; a fake google.script.run is injected BEFORE page scripts
 *   (page.addInitScript) and every call is routed to Code.gs via page.exposeFunction, with a
 *   JSON round-trip and a legality check of the arguments (Date / function / class instance…
 *   are rejected, as google.script.run does).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { chromium } = require('playwright');
const { createGasEnv } = require('./gas-mock');

const ROOT = path.join(__dirname, '..');
const SAMPLES = ['Trace_20250314T091500_LWF.txt', 'History_20250310T061200.txt', 'History_20250310T061204_v2.txt'].map(n => path.join(ROOT, 'samples', n));
const HTML = 'file://' + path.join(ROOT, 'src', 'index.html');
const TMP = path.join(__dirname, 'gas-tmp');

const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail === undefined ? '' : detail });
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (detail !== undefined && !cond ? '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
}

function initScript(fns) {
  return `(() => {
    const FNS = ${JSON.stringify(fns)};
    window.__gas = { calls: [], violations: [], pending: 0 };
    function illegal(v, p, seen) {
      if (v === null) return null;
      const t = typeof v;
      if (t === 'string' || t === 'boolean' || t === 'number') return null;
      if (t === 'undefined') return null;               // dropped like JSON
      if (t === 'function') return p + ' is a function';
      if (t === 'bigint' || t === 'symbol') return p + ' is ' + t;
      if (v instanceof Date) return p + ' is a Date';
      if (typeof Node !== 'undefined' && v instanceof Node && !(v instanceof HTMLFormElement)) return p + ' is a DOM node';
      if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return p + ' is a typed array / ArrayBuffer';
      if (v instanceof Map || v instanceof Set || v instanceof Blob) return p + ' is a ' + v.constructor.name;
      seen = seen || new Set();
      if (seen.has(v)) return p + ' is circular';
      seen.add(v);
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const r = illegal(v[i], p + '[' + i + ']', seen); if (r) return r; } return null; }
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) return p + ' is a class instance';
      for (const k of Object.keys(v)) { const r = illegal(v[k], p + '.' + k, seen); if (r) return r; }
      return null;
    }
    function nonFinite(v, p) {
      if (typeof v === 'number' && !Number.isFinite(v)) return p;
      if (v && typeof v === 'object') for (const k of Object.keys(v)) { const r = nonFinite(v[k], p + '.' + k); if (r) return r; }
      return null;
    }
    function runner(ok, ko, user) {
      const r = {
        withSuccessHandler: (f) => runner(f, ko, user),
        withFailureHandler: (f) => runner(ok, f, user),
        withUserObject: (o) => runner(ok, ko, o)
      };
      FNS.forEach(fn => {
        r[fn] = (...args) => {
          const bad = illegal(args, 'args');
          if (bad) { window.__gas.violations.push({ fn, bad }); throw new Error('Failed due to illegal value in property: ' + bad); }
          const nf = nonFinite(args, 'args');
          if (nf) window.__gas.violations.push({ fn, bad: nf + ' is NaN/Infinity (sent as null)' });
          window.__gas.calls.push({ fn, t: Date.now() });
          window.__gas.pending++;
          window.__gasInvoke(fn, JSON.stringify(args)).then(s => {
            const res = JSON.parse(s);
            setTimeout(() => {
              window.__gas.pending--;
              if (res.ok) { if (ok) ok(res.ret, user); }
              else { const e = new Error(res.message); e.name = 'ScriptError'; if (ko) ko(e, user); else console.error('Uncaught ScriptError (no failure handler): ' + res.message); }
            }, 0);
          });
        };
      });
      return r;
    }
    window.google = { script: { run: runner(null, null, undefined), host: { close() {}, setHeight() {}, setWidth() {}, editor: { focus() {} } }, url: { getLocation(cb) { cb({ hash: '', parameter: {}, parameters: {} }); } } } };
  })();`;
}

async function openSession(browser, env, label) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const logs = { console: [], pageerror: [], serverCalls: [] };
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.console.push(`[${label}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => logs.pageerror.push(`[${label}] ${e.message}`));
  await page.exposeFunction('__gasInvoke', async (fn, argsJson) => {
    const args = JSON.parse(argsJson);
    try {
      const ret = env.call(fn, args);
      logs.serverCalls.push({ fn, args: summarizeArgs(args), status: ret && ret.status });
      return JSON.stringify({ ok: true, ret });
    } catch (e) {
      logs.serverCalls.push({ fn, args: summarizeArgs(args), error: e.message });
      return JSON.stringify({ ok: false, message: e.message });
    }
  });
  await page.addInitScript(initScript(env.publicFns));
  await page.goto(HTML, { waitUntil: 'load' });
  await waitIdle(page);
  return { context, page, logs };
}
function summarizeArgs(args) {
  return JSON.parse(JSON.stringify(args, (k, v) => typeof v === 'string' && v.length > 120 ? v.slice(0, 40) + '…(' + v.length + ' chars)' : v));
}
async function waitIdle(page, ms) {
  const t0 = Date.now();
  await page.waitForTimeout(150);
  while (Date.now() - t0 < (ms || 20000)) {
    const st = await page.evaluate(() => ({ p: window.__gas.pending, b: typeof busy !== 'undefined' ? busy.depth : 0, a: typeof app !== 'undefined' ? app.analyzing : false }));
    if (!st.p && !st.b && !st.a) { await page.waitForTimeout(200); const st2 = await page.evaluate(() => window.__gas.pending + (typeof busy !== 'undefined' ? busy.depth : 0)); if (!st2) return; }
    await page.waitForTimeout(100);
  }
  throw new Error('waitIdle timeout');
}
const toast = (page) => page.evaluate(() => [...document.querySelectorAll('.toasts .toast')].map(t => t.textContent).join(' | '));

async function importFiles(page, files, tube, opts) {
  opts = opts || {};
  const inputValueBefore = await page.evaluate(() => document.getElementById('input-files').value);
  let changeFiredWithoutReset = null;
  if (opts.probeSameFiles) {
    // Same files re-selected without clearing the input: Chromium fires no "change" event
    await page.setInputFiles('#input-files', files);
    await page.waitForTimeout(800);
    changeFiredWithoutReset = await page.evaluate(() => !document.getElementById('upload-modal').hidden);
    if (!changeFiredWithoutReset) await page.evaluate(() => { document.getElementById('input-files').value = ''; });
  }
  if (!changeFiredWithoutReset) await page.setInputFiles('#input-files', files);
  await page.waitForSelector('#upload-modal:not(.hidden)', { timeout: 10000 });
  const info = await page.evaluate(() => ({
    pending: app.pending.map(c => ({ name: c.name, kind: c.kind, sn: c.sn, tube: c.tube, tubeFrom: c.tubeFrom, upload: c.upload })),
    allSelectValue: document.querySelector('#upload-modal select').value
  }));
  info.inputValueBefore = inputValueBefore;
  info.changeFiredWithoutReset = changeFiredWithoutReset;
  if (opts.beforeAssign) await opts.beforeAssign(page);
  if (tube) await page.selectOption('#upload-modal select', tube);
  info.afterAssign = await page.evaluate(() => app.pending.map(c => ({ name: c.name, tube: c.tube, upload: c.upload })));
  await page.click('#upload-confirm-btn');
  await waitIdle(page);
  info.toast = await toast(page);
  return info;
}

module.exports = { initScript, openSession, waitIdle, importFiles, toast, SAMPLES, TMP };
if (require.main === module) (async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const env = createGasEnv();
  const browser = await chromium.launch();
  const sampleBufs = SAMPLES.map(p => fs.readFileSync(p));
  let S1, S2;
  try {
    // ------------------------------------------------------------------
    console.log('\n[1] Démarrage - parc vide');
    S1 = await openSession(browser, env, 'S1');
    const p1 = S1.page;
    const N = await p1.evaluate(() => MACHINE_IDS.length);
    check('GAS env detected (badge)', (await p1.textContent('#etat-systeme')).includes('Google Drive'));
    check('getFleetIndexFromDrive called at boot', S1.logs.serverCalls.some(c => c.fn === 'getFleetIndexFromDrive'));
    check('Empty fleet badge', /^Aucune machine avec fichiers/.test((await p1.textContent('#fleet-loaded-badge')).trim()), await p1.textContent('#fleet-loaded-badge'));
    check('Root folder created in My Drive', !!env.drive.findFolderByPath(['KTRON_KCM_III_Parc']));

    // ------------------------------------------------------------------
    console.log('\n[2] initFolders()');
    await p1.evaluate(() => initFolders());
    await waitIdle(p1);
    const root = env.drive.findFolderByPath(['KTRON_KCM_III_Parc']);
    const ids = await p1.evaluate(() => MACHINE_IDS.slice());
    const missing = ids.filter(id => !env.drive.findFolderByPath(['KTRON_KCM_III_Parc', id]));
    check(`${N} machine folders created`, missing.length === 0, missing);
    check('No folder for 17-20', ['E17', 'E18', 'E19', 'E20'].every(id => !env.drive.findFolderByPath(['KTRON_KCM_III_Parc', id])));
    const sheetId = env.props.SHEET_ID;
    const book = sheetId && env.sheets.books.get(sheetId);
    check('Synthesis Sheet created with 5 tabs, default tab removed', book && book.getSheets().map(s => s.getName()).join(',') === 'Fichiers,Machines,Audits,Configurations KCM,CatchTests', book && book.getSheets().map(s => s.getName()));
    check('Sheet moved into root folder', env.drive.items.get(sheetId).parents.has(root.id));
    check('Toast after init', /Dossiers créés/.test(await toast(p1)), await toast(p1));

    // ------------------------------------------------------------------
    console.log('\n[3] Import des 3 samples -> E07');
    const imp1 = await importFiles(p1, SAMPLES, 'E07');
    console.log('    pending:', JSON.stringify(imp1.pending));
    check('Upload modal listed 3 files with kinds trace/history/history', imp1.pending.map(c => c.kind).sort().join(',') === 'history,history,trace', imp1.pending);
    check('All pending set to E07 by "Tout affecter à"', imp1.afterAssign.every(c => c.tube === 'E07'), imp1.afterAssign);
    const e07 = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E07']);
    const e07files = env.drive.listChildren(e07.id).filter(r => r.type === 'file');
    check('3 files created in E07', e07files.length === 3, e07files.map(f => f.name));
    SAMPLES.forEach((p, i) => {
      const f = e07files.find(r => r.name === path.basename(p));
      check(`Byte-identical on Drive: ${path.basename(p)}`, f && Buffer.compare(f.buf, sampleBufs[i]) === 0, f ? `${f.buf.length} vs ${sampleBufs[i].length}` : 'missing');
    });
    const ups = S1.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube');
    check('Uploads used the gzip-b64 path', ups.length === 3 && ups.every(u => u.args[2].enc === 'gzip-b64'), ups.map(u => u.args[2].enc));
    check('Upload statuses = created', ups.every(u => u.status === 'created'), ups.map(u => u.status));
    check('SN_MAP stored server-side (99887766554 -> E07)', JSON.parse(env.props.SN_MAP || '{}')['99887766554'] === 'E07', env.props.SN_MAP);
    check('Import toast', /3 fichiers envoyés/.test(imp1.toast), imp1.toast);
    await waitIdle(p1);
    const filesSheet = book.getSheetByName('Fichiers'), tubesSheet = book.getSheetByName('Machines'), auditSheet = book.getSheetByName('Audits');
    check('Fichiers cache row written for the trace', filesSheet.getLastRow() === 2, filesSheet.getLastRow());
    check('Machines cache row written for E07', tubesSheet.getLastRow() === 2 && tubesSheet.getRange(2, 1).getValue() === 'E07', tubesSheet.getLastRow());
    const sigAtUpload = tubesSheet.getLastRow() >= 2 ? tubesSheet.getRange(2, 2).getValue() : null;
    const sigClient = await p1.evaluate(() => tubeSignature(app.fleet.E07));
    check('Tube signature stored in Sheet == client signature', String(sigAtUpload).replace(/^s:/, '') === sigClient, { sheet: sigAtUpload, client: sigClient });

    // ------------------------------------------------------------------
    console.log('\n[4] Ré-import (dédoublonnage)');
    const imp2 = await importFiles(p1, SAMPLES, 'E07', {
      probeSameFiles: true,
      beforeAssign: async (page) => { await page.click('#upload-tbody tr:nth-child(1) input[type=checkbox]'); }
    });
    check('File input cleared after import (value)', imp2.inputValueBefore === '', imp2.inputValueBefore);
    check('Re-selecting the SAME files in #input-files opens the modal', imp2.changeFiredWithoutReset === true, { changeFired: imp2.changeFiredWithoutReset });
    check('"Tout affecter à" select reset between imports', imp2.allSelectValue === '', imp2.allSelectValue);
    check('Unchecked "Drive" box survives "Tout affecter à"', imp2.afterAssign[0].upload === false, imp2.afterAssign[0]);
    const ups2 = S1.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').slice(3);
    check('Re-import statuses = duplicate', ups2.length >= 2 && ups2.every(u => u.status === 'duplicate'), ups2.map(u => u.status));
    check('Still exactly 3 files in E07', env.drive.listChildren(e07.id).filter(r => r.type === 'file').length === 3);
    check('Duplicate toast', /déjà présent/.test(imp2.toast), imp2.toast);
    await waitIdle(p1);
    const callsS1 = S1.logs.serverCalls.map(c => c.fn);

    // ------------------------------------------------------------------
    console.log('\n[5] Nouvelle session (rechargement, localStorage vierge)');
    S2 = await openSession(browser, env, 'S2');
    const p2 = S2.page;
    check('Index re-read from Drive', S2.logs.serverCalls.some(c => c.fn === 'getFleetIndexFromDrive'), S2.logs.serverCalls.map(c => c.fn));
    const st = await p2.evaluate(() => {
      const s = app.fleet.E07;
      return {
        traces: s.traces.map(t => ({ name: t.name, lazy: t.lazy, hasRows: !!(t.rows && t.rows.length), hasSummary: !!t.summary, driveId: t.driveId })),
        histories: s.histories.map(h => ({ name: h.name, lazy: h.lazy })),
        tubeSummary: !!s.tubeSummary, stale: s.summaryStale, snMap: app.snMap, cacheFiles: Object.keys(app.cache.files).length, cacheTubes: Object.keys(app.cache.tubes),
        sig: tubeSignature(s), cacheSig: app.cache.tubes.E07 && app.cache.tubes.E07.sig
      };
    });
    console.log('    E07 after reload:', JSON.stringify(st));
    check('E07 has 1 trace + 2 histories from index', st.traces.length === 1 && st.histories.length === 2);
    check('Trace is lazy (not downloaded at boot)', st.traces[0] && st.traces[0].lazy && !st.traces[0].hasRows);
    check('No getDriveFilePayload at boot', !S2.logs.serverCalls.some(c => c.fn === 'getDriveFilePayload'), S2.logs.serverCalls.map(c => c.fn));
    check('Trace summary restored from Sheet cache', st.traces[0] && st.traces[0].hasSummary);
    check('E07 tube summary restored from Sheet cache (not stale)', st.tubeSummary && !st.stale, { sig: st.sig, cacheSig: st.cacheSig });
    check('SN map restored from server config', st.snMap['99887766554'] === 'E07', st.snMap);

    console.log('\n[6] Lecture lazy (selectMachine E07)');
    await p2.evaluate(() => selectMachine('E07'));
    await waitIdle(p2);
    const pay = S2.logs.serverCalls.filter(c => c.fn === 'getDriveFilePayload');
    check('getDriveFilePayload called with gzip for trace + 2 histories', pay.length >= 3 && pay.every(c => c.args[1] && c.args[1].gzip === true), pay.map(c => c.args));
    const nRows = await p2.evaluate(() => app.rows.length);
    const expectedRows = sampleBufs[0].toString('utf8').split(/\r?\n/).filter(l => /^\d{4}-/.test(l)).length;
    check('Trace rows decoded from gzip payload', nRows === expectedRows, { nRows, expectedRows });
    check('Badge source = Google Drive', (await p2.textContent('#meta-badge-source')).includes('Google Drive'));

    console.log('\n[7] analyzeFleet(true)');
    const before = S2.logs.serverCalls.length;
    await p2.evaluate(() => analyzeFleet(true));
    await waitIdle(p2);
    const after = S2.logs.serverCalls.slice(before).map(c => c.fn);
    const ts = await p2.evaluate(() => { const s = app.fleet.E07.tubeSummary; return s && { tube: s.tube, health: s.health, score: s.score, sn: s.sn, stale: app.fleet.E07.summaryStale }; });
    console.log('    E07 tubeSummary:', JSON.stringify(ts), 'calls:', after.join(','));
    check('analyzeFleet produced E07 synthesis', ts && ts.tube === 'E07' && !ts.stale, ts);
    check('analyzeFleet saved file + tube summaries', after.includes('saveFileSummaries') && after.includes('saveTubeSummary'), after);
    check('Fichiers sheet still one row per trace (upsert)', filesSheet.getLastRow() === 2, filesSheet.getLastRow());

    console.log('\n[8] exportAuditReport()');
    await p2.evaluate(() => exportAuditReport());
    await waitIdle(p2);
    const audits = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', '_Audits']);
    const auditFiles = audits ? env.drive.listChildren(audits.id) : [];
    check('Audit JSON created in _Audits', auditFiles.length === 1 && /^Audit_KTron_E07_\d{8}_\d{6}\.json$/.test(auditFiles[0].name), auditFiles.map(f => f.name));
    let rep = null; try { rep = JSON.parse(auditFiles[0].buf.toString('utf8')); } catch (e) { }
    check('Audit content parses and references E07', rep && rep.activeTube === 'E07' && rep.fleetComparison && rep.fleetComparison.E07, rep && Object.keys(rep));
    check('Audits sheet row appended', auditSheet.getLastRow() === 2 && auditSheet.getRange(2, 3).getValue() === 'E07', auditSheet.getLastRow() >= 2 ? auditSheet.getRange(2, 1, 1, 5).getValues() : auditSheet.getLastRow());
    check('Audit toast', /Rapport enregistré dans Drive/.test(await toast(p2)), await toast(p2));

    console.log('\n[9] Pré-affectation par n° de série (nouveau fichier, même SN)');
    await p2.evaluate(() => selectMachine('E01'));
    await waitIdle(p2);
    const newTrace = path.join(TMP, 'Trace_20250321T080000_LWF.txt');
    fs.writeFileSync(newTrace, sampleBufs[0].toString('latin1').replace(/2025-03-14/g, '2025-03-21'), 'latin1');
    const imp3 = await importFiles(p2, [newTrace], null);
    console.log('    pending:', JSON.stringify(imp3.pending));
    check('New file with known SN pre-assigned to E07 (auto : n° série)', imp3.pending[0].tube === 'E07' && imp3.pending[0].tubeFrom === 'n° de série', imp3.pending[0]);
    check('New file created in E07', env.drive.listChildren(e07.id).some(r => r.name === 'Trace_20250321T080000_LWF.txt'));

    // ------------------------------------------------------------------
    console.log('\n[10] Erreurs console / pageerror / violations google.script.run');
    for (const S of [S1, S2]) {
      const v = await S.page.evaluate(() => window.__gas.violations);
      check(`No illegal google.script.run argument (${S === S1 ? 'S1' : 'S2'})`, v.length === 0, v);
    }
    const errs = [...S1.logs.pageerror, ...S2.logs.pageerror];
    check('No pageerror', errs.length === 0, errs);
    const cerr = [...S1.logs.console, ...S2.logs.console].filter(m => !/cdn\.tailwindcss\.com should not be used in production/.test(m));
    check('No console error/warning (excluding Tailwind CDN notice)', cerr.length === 0, cerr);
    const illegalRet = env.callLog.filter(c => c.illegalRet);
    check('No illegal server return value', illegalRet.length === 0, illegalRet);
    const srvErr = [...S1.logs.serverCalls, ...S2.logs.serverCalls].filter(c => c.error);
    check('No server exception', srvErr.length === 0, srvErr);

    console.log('\nServer calls S1:', callsS1.join(', '));
    console.log('Server calls S2:', S2.logs.serverCalls.map(c => c.fn).join(', '));
    console.log('\nDrive tree:\n' + env.drive.tree(root.id));
  } catch (e) {
    console.error('FATAL', e);
    results.push({ name: 'fatal', ok: false, detail: String(e && e.stack) });
  } finally {
    await browser.close();
  }
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  fs.writeFileSync(path.join(TMP, 'gas-e2e-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = failed.length ? 1 : 0;
})();
