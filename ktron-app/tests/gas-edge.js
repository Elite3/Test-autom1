/**
 * tests/gas-edge.js - Edge cases of the Apps Script integration (front + Code.gs via gas-mock).
 *   NODE_PATH=$(npm root -g) node tests/gas-edge.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createGasEnv } = require('./gas-mock');
const { openSession, waitIdle, importFiles, SAMPLES, TMP } = require('./gas-e2e');

const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (!cond && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''));
}

(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const browser = await chromium.launch();
  try {
    // --------------------------------------------------------------
    console.log('\n[A] Trace whose file name contains neither "trace" nor "_lwf"');
    {
      const env = createGasEnv();
      const S1 = await openSession(browser, env, 'A1');
      const f = path.join(TMP, 'KCM07_20260105.txt');
      fs.copyFileSync(SAMPLES[0], f);
      const imp = await importFiles(S1.page, [f], 'E07');
      check('Front classifies it as a trace (content-based)', imp.pending[0].kind === 'trace', imp.pending[0]);
      const e07 = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E07']);
      // Fichier reconnu par son contenu mais pas par son nom : rangé dans E07/Traces/ pour être classé à la réindexation
      const e07all = [...env.drive.listChildren(e07.id), ...env.drive.listChildren(e07.id).filter(r => r.type === 'folder').flatMap(d => env.drive.listChildren(d.id))];
      check('Uploaded to E07', e07all.some(r => r.name === 'KCM07_20260105.txt'));
      const inS1 = await S1.page.evaluate(() => app.fleet.E07.traces.length);
      const S2 = await openSession(browser, env, 'A2');
      const idx = env.call('getFleetIndexFromDrive');
      const inS2 = await S2.page.evaluate(() => ({ traces: app.fleet.E07.traces.length, files: app.fleet.E07.traces.length + app.fleet.E07.histories.length }));
      console.log('    index E07:', JSON.stringify({ traces: idx.E07.traces.map(x => x.name), others: idx.E07.others.map(x => x.name) }), 'S1 traces', inS1, 'S2', inS2);
      check('After reload the uploaded trace is still visible in E07', inS2.traces === 1, { session1: inS1, afterReload: inS2, serverBucket: idx.E07.others.length ? 'others' : 'traces' });
      await S1.context.close(); await S2.context.close();
    }

    // --------------------------------------------------------------
    console.log('\n[B] Re-import of a GROWN file with the same name (server answers "updated": old version trashed, replaced)');
    {
      const env = createGasEnv();
      const S1 = await openSession(browser, env, 'B1');
      await importFiles(S1.page, [SAMPLES[0]], 'E07');
      const dir = path.join(TMP, 'b'); fs.mkdirSync(dir, { recursive: true });
      const mod = path.join(dir, path.basename(SAMPLES[0]));
      const txt = fs.readFileSync(SAMPLES[0], 'latin1');
      fs.writeFileSync(mod, txt.replace(/\r\n$/, '') + '\r\n' + txt.split('\r\n').filter(Boolean).slice(-1)[0].replace('2025-03-14 ', '2025-03-14 ').replace(/:(\d\d)\.120/, (m, s) => ':' + String((+s + 1) % 60).padStart(2, '0') + '.120') + '\r\n', 'latin1');
      await importFiles(S1.page, [mod], 'E07');
      const ups = S1.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').map(c => c.status);
      const e07 = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E07']);
      const driveNames = env.drive.listChildren(e07.id).filter(r => !r.trashed).map(r => r.name).sort();
      const trashed = env.drive.listChildren(e07.id).filter(r => r.trashed).length;
      const uiNames = await S1.page.evaluate(() => app.fleet.E07.traces.map(t => t.name).sort());
      console.log('    statuses', ups, 'drive', driveNames, 'trashed', trashed, 'ui', uiNames);
      check('Server replaced the grown file (created, updated) : one live file, old one in the trash', ups.join() === 'created,updated' && driveNames.length === 1 && trashed === 1, { ups, driveNames, trashed });
      check('UI shows a single E07 trace in the same session', uiNames.length === 1, { uiNames, driveNames });
      check('Index (DriveApp fallback) ignores the trashed version', env.call('getFleetIndexFromDrive').E07.traces.length === 1);
      await S1.page.waitForTimeout(300);
      const book = env.sheets.books.get(env.props.SHEET_ID);
      const sigSaved = String(book.getSheetByName('Machines').getRange(2, 2).getValue());
      const S2 = await openSession(browser, env, 'B2');
      const st = await S2.page.evaluate(() => ({ stale: app.fleet.E07.summaryStale, sig: tubeSignature(app.fleet.E07) }));
      check('Tube summary saved after the update is still valid after reload', !st.stale, { sigSaved, sigAfterReload: st.sig });
      // Contenu différent qui n'est pas un ajout en fin de fichier : les deux versions sont gardées (renamed)
      const mod2 = path.join(dir, 'x', path.basename(SAMPLES[0])); fs.mkdirSync(path.dirname(mod2), { recursive: true });
      fs.writeFileSync(mod2, txt.replace(/\t0\.0+\t/, '\t0.5\t'), 'latin1');
      await importFiles(S1.page, [mod2], 'E07');
      const ups2 = S1.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').map(c => c.status);
      const live2 = env.drive.listChildren(e07.id).filter(r => !r.trashed).map(r => r.name).sort();
      check('Different content (not appended) : both versions kept (renamed)', ups2[2] === 'renamed' && live2.length === 2, { ups2, live2 });
      // Ancienne copie (début du fichier) réimportée après la version longue : doublon, la version longue reste affichée
      const tailleLongue = fs.statSync(mod).size;
      const avantSum = S1.logs.serverCalls.filter(c => c.fn === 'saveFileSummaries').length;
      await importFiles(S1.page, [SAMPLES[0]], 'E07');
      const ups3 = S1.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').map(c => c.status);
      const ui3 = await S1.page.evaluate(() => app.fleet.E07.traces.map(t => ({ n: t.name, s: t.size, id: t.driveId })));
      const idLong = env.drive.listChildren(e07.id).filter(r => !r.trashed && r.name === path.basename(SAMPLES[0]))[0].id;
      const sums3 = S1.logs.serverCalls.filter(c => c.fn === 'saveFileSummaries').slice(avantSum);
      check('Older prefix copy re-imported : duplicate, UI keeps the long version (2 traces, no short copy)', ups3[3] === 'duplicate' && ui3.length === 2 && ui3.filter(t => t.id === idLong).length === 1 && ui3.find(t => t.id === idLong).s === tailleLongue, { ups3, ui3, tailleLongue });
      check('Older prefix copy : no summary of the short copy saved under the long file id', !sums3.some(c => JSON.stringify(c).indexOf(idLong) >= 0), sums3.length);
      check('Older prefix copy : the active trace is the long version that was kept', await S1.page.evaluate(id => { const s = app.fleet.E07; return s.traces[s.activeTraceIdx] && s.traces[s.activeTraceIdx].driveId === id; }, idLong));
      // « Envoyer vers Drive » des fichiers locaux : la trace affichée ne change pas
      const autre = txt.replace(/2025-03-14/g, '2025-04-02');
      const actifAvant = await S1.page.evaluate(async (t) => {
        const f = new File([t], 'Trace_20250402T091500_LWF.txt', { type: 'text/plain' });
        const c = await collectCandidates([f], 'test'); c.forEach(x => { x.tube = 'E07'; x.upload = true; });
        await commitCandidates(c, false);
        const s = app.fleet.E07, k = s.traces.findIndex(x => x.driveId);
        await loadActiveTrace(k);
        return s.traces[s.activeTraceIdx].driveId;
      }, autre);
      await S1.page.evaluate(() => uploadLocalOnly());
      await waitIdle(S1.page);
      const apres = await S1.page.evaluate(() => { const s = app.fleet.E07; return { id: s.traces[s.activeTraceIdx].driveId, locaux: s.traces.filter(x => !x.driveId).length }; });
      check('Upload of local files keeps the displayed trace active', apres.id === actifAvant && apres.locaux === 0, { actifAvant, apres });
      // Serveur : une version plus ancienne (début du fichier) renvoyée après la grande -> doublon ; plusieurs versions
      // plus petites (nom et nom__2) -> toutes remplacées par la nouvelle
      {
        const env2 = createGasEnv();
        env2.call('initFleetFolders');
        const b64 = (t) => ({ enc: 'b64', data: Buffer.from(t, 'latin1').toString('base64') });
        const N = 'History_20260101T000000.txt';
        const l1 = 'HW: X\tSN: 1\n2026-01-01 00:00:00\tStartedBy\t1\tDIO\tby DIO\n', l2 = l1 + '2026-01-01 00:10:00\tStoppedBy\t5\tStop Input\tby DIO\n', l3 = l2 + '2026-01-01 00:20:00\tStartedBy\t1\tDIO\tby DIO\n';
        const r1 = env2.call('uploadFileToTube', ['E09', N, b64(l2), { kind: 'history' }]);
        const r0 = env2.call('uploadFileToTube', ['E09', N, b64(l1), { kind: 'history' }]);
        check('Server: older (prefix) version sent after the larger one is a duplicate', r1.status === 'created' && r0.status === 'duplicate' && r0.id === r1.id, { r1: r1.status, r0: r0.status });
        const rx = env2.call('uploadFileToTube', ['E09', N, b64(l1.replace('DIO\n', 'HPORT1\n')), { kind: 'history' }]);
        const r3 = env2.call('uploadFileToTube', ['E09', N, b64(l3), { kind: 'history' }]);
        const e09 = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E09']);
        const live = env2.drive.listChildren(e09.id).filter(r => !r.trashed).map(r => r.name).sort();
        check('Server: grown file replaces its prefix version, the unrelated version stays', rx.status === 'renamed' && r3.status === 'updated' && r3.name === N && (r3.replacedIds || []).length === 1 && live.join() === [N, 'History_20260101T000000__2.txt'].sort().join(), { rx: rx.status, r3, live });
        // Deux versions préfixes (nom et nom__2) : les deux partent à la corbeille
        const M = 'History_20260202T000000.txt';
        env2.call('uploadFileToTube', ['E09', M, b64(l1), { kind: 'history' }]);
        const items = env2.drive.listChildren(e09.id).filter(r => r.name === M && !r.trashed);
        const copie = env2.call('uploadFileToTube', ['E09', M, b64(l1.replace('DIO\n', 'HPORT1\n')), { kind: 'history' }]);
        env2.drive.listChildren(e09.id).filter(r => r.name === copie.name)[0].buf = Buffer.from(l1, 'latin1'); // M__2 = même début que M
        const r4 = env2.call('uploadFileToTube', ['E09', M, b64(l3), { kind: 'history' }]);
        const liveM = env2.drive.listChildren(e09.id).filter(r => /^History_20260202/.test(r.name) && !r.trashed).map(r => r.name);
        check('Server: every prefix version (name and name__2) replaced by the grown file', copie.status === 'renamed' && items.length === 1 && r4.status === 'updated' && (r4.replacedIds || []).length === 2 && liveM.join() === M, { copie: copie.status, r4, liveM });
        // Configuration Modbus (KGR_BuiltIn) : sous-dossier Config, contenu différent -> remplace l'ancien, identique -> doublon
        const K1 = 'KCM Modbus/TCP protocl\nMBTCP 10.0.0.1 255.255.255.0 10.0.0.254\nHREG\n40001 0 2 7 0 0 F:0 Massflow\n';
        const k1 = env2.call('uploadFileToTube', ['E09', 'KGR_BuiltIn.txt', b64(K1), { kind: 'kgr' }]);
        const k1b = env2.call('uploadFileToTube', ['E09', 'KGR_BuiltIn.txt', b64(K1), { kind: 'kgr' }]);
        const k2 = env2.call('uploadFileToTube', ['E09', 'KGR_BuiltIn.txt', b64(K1.replace('10.0.0.1 ', '10.0.0.2 ')), { kind: 'kgr', kgrDiff: [{ libelle: 'Adresse IP Modbus/TCP', a: '10.0.0.1', b: '10.0.0.2' }] }]);
        const cfgDir = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E09', 'Config']);
        const liveK = cfgDir ? env2.drive.listChildren(cfgDir.id).filter(r => !r.trashed && r.type !== 'folder').map(r => r.name) : [];
        const histDir = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E09', 'Config', 'Historique']);
        const arch = histDir ? env2.drive.listChildren(histDir.id).filter(r => !r.trashed).map(r => r.name) : [];
        const idx = env2.call('getFleetIndexFromDrive');
        const cfgIdx = (idx.E09.configs || []).map(f => f.name);
        check('Server: KGR_BuiltIn stored in Config, identical = duplicate, changed = replaced (one file), indexed as configs',
            k1.status === 'created' && k1b.status === 'duplicate' && k2.status === 'updated' && (k2.replacedIds || []).length === 1 && liveK.join() === 'KGR_BuiltIn.txt' && cfgIdx.join() === 'KGR_BuiltIn.txt' && !(idx.E09.others || []).some(f => /KGR/.test(f.name)),
            { k1: k1.status, k1b: k1b.status, k2, liveK, cfgIdx });
        const book = env2.sheets.SpreadsheetApp.openById(env2.props[Object.keys(env2.props).find(k => /SHEET/i.test(k))]);
        const jr = book.getSheetByName('Configurations KCM');
        const lignesJ = jr ? jr.getRange(1, 1, jr.getLastRow(), 6).getValues() : [];
        check('Server: old KGR archived in Config/Historique (indexed as configsHist, same file id), change journaled with detail',
            arch.length === 1 && /^KGR_BuiltIn_v\d{8}-\d{6}\.txt$/.test(arch[0]) && (idx.E09.configsHist || []).length === 1 && idx.E09.configsHist[0].id === k1.id && k2.archives && k2.archives[0].id === k1.id
            && lignesJ.length === 2 && lignesJ[1][2] === 'E09' && lignesJ[1][3] === 1 && /10\.0\.0\.1 -> 10\.0\.0\.2/.test(lignesJ[1][4]),
            { arch, hist: idx.E09.configsHist, archives: k2.archives, lignesJ });
        // Réglages du doseur (LWF_Settings.json) : même traitement que le KGR (Config, archive, journal avec nom du fichier)
        const RG1 = JSON.stringify({ FeederName: { Value: ['F1'] }, TareWeight: { Value: ['5.25'] } }, null, 4);
        const rg1 = env2.call('uploadFileToTube', ['E09', 'LWF_Settings.json', b64(RG1), { kind: 'reglages' }]);
        const rg1b = env2.call('uploadFileToTube', ['E09', 'LWF_Settings.json', b64(RG1), { kind: 'reglages' }]);
        const rg2 = env2.call('uploadFileToTube', ['E09', 'LWF_Settings.json', b64(RG1.replace('5.25', '9.1')), { kind: 'reglages', kgrDiff: [{ libelle: 'Tare (TareWeight)', a: '5.25 kg', b: '9.1 kg' }] }]);
        env2.call('uploadFileToTube', ['E09', 'autre.json', b64('{"x":1}'), { kind: 'other' }]);
        const idxR = env2.call('getFleetIndexFromDrive');
        const parentR = (id) => [...env2.drive.items.get(id).parents].map(x => env2.drive.items.get(x).name).join();
        const lignesR = jr.getRange(1, 1, jr.getLastRow(), 7).getValues();
        check('Server: LWF_Settings.json stored in Config, changed = archived in Config/Historique, journaled with file name; other JSON not indexed',
            rg1.status === 'created' && rg1b.status === 'duplicate' && rg2.status === 'updated' && parentR(rg2.id) === 'Config' && rg2.archives && rg2.archives[0].id === rg1.id && parentR(rg1.id) === 'Historique'
            && /^LWF_Settings_v\d{8}-\d{6}\.json$/.test(rg2.archives[0].name)
            && (idxR.E09.configs || []).map(f => f.name).sort().join() === 'KGR_BuiltIn.txt,LWF_Settings.json' && (idxR.E09.configsHist || []).length === 2
            && !['traces', 'histories', 'others'].some(k => (idxR.E09[k] || []).some(f => /\.json$/.test(f.name)))
            && lignesR[0][6] === 'Fichier' && lignesR[lignesR.length - 1][6] === 'LWF_Settings.json' && /9\.1 kg/.test(lignesR[lignesR.length - 1][4]),
            { rg1: rg1.status, rg2, cfg: idxR.E09.configs, hist: idxR.E09.configsHist, lignesR });
        // Rapport d'audit : HTML, PDF, Google Doc, Google Sheet rangés dans E09/Rapports, fichier de suivi, journalisés
        const modele = { machine: 'E09', titre: 'Rapport d\'audit E09', sousTitre: 'Doseur', date: '2026-12-03', heure: '10:00', sections: [
            { titre: 'Synthèse', blocs: [{ t: 'etat', code: 'warn', libelle: 'À surveiller', texte: '1 point' }, { t: 'kv', lignes: [['Machine', 'E09'], ['Score', '=1+1']] }] },
            { titre: 'Constats', blocs: [{ t: 'table', entetes: ['Priorité', 'Code', 'Constat'], tons: ['warn'], lignes: [['À surveiller', 'R1', 'Remplissages lents']] }] },
            { titre: 'Plan', blocs: [{ t: 'liste', ordonnee: true, items: ['Vérifier la vanne'] }, { t: 'p', texte: 'Note', petit: true }] }] };
        const rp = env2.call('genererRapportAudit', [modele, 'pdf', '<!DOCTYPE html><html><body><h1>E09</h1></body></html>']);
        const rd = env2.call('genererRapportAudit', [modele, 'doc', '']);
        const rs = env2.call('genererRapportAudit', [modele, 'sheet', '']);
        const rh = env2.call('genererRapportAudit', [Object.assign({}, modele, { etatLibelle: 'À surveiller', score: 42, resume: '=HACK()' }), 'html', '<!DOCTYPE html><html><body>E09</body></html>']);
        const audDir = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E09', 'Rapports']);
        const sv = rh.suivi ? env2.sheets.SpreadsheetApp.openById(rh.suivi.split('/d/')[1].split('/')[0]).getSheets()[0] : null;
        const lignesSv = sv ? sv.getRange(1, 1, sv.getLastRow(), 7).getValues() : [];
        const idxA = env2.call('getFleetIndexFromDrive');
        check('Server: reports land in E09/Rapports with a Suivi_E09 sheet (one row per report, formulas neutralised), not indexed as machine files',
            !!audDir && /\.html$/.test(rh.name) && rp.suivi === rh.suivi && lignesSv.length === 5 && lignesSv[0][0] === 'Date' && lignesSv[4][2] === 'À surveiller' && lignesSv[4][3] === 42 && lignesSv[4][4] === "'=HACK()" && lignesSv[4][5] === 'HTML'
            && !['traces', 'histories', 'others', 'configs'].some(k => (idxA.E09[k] || []).some(f => /Audit_KTron|Suivi_/.test(f.name))), { rh, lignesSv });
        const aud = audDir ? env2.drive.listChildren(audDir.id).filter(r => !r.trashed && !/^Suivi_/.test(r.name) && !/\.html$/.test(r.name)).map(r => r.mime).sort() : [];
        const d = [...env2.docs.values()].pop();
        const sh = env2.sheets.SpreadsheetApp.openById(rs.url.split('/d/')[1].split('/')[0]).getSheets()[0];
        const vals = sh.getRange(1, 1, sh.getLastRow(), 5).getValues().map(r => r.join('|')).join('\n');
        const ja = book.getSheetByName('Audits'); const la = ja.getRange(1, 1, ja.getLastRow(), 5).getValues();
        check('Server: audit report as PDF and Google Sheet in E09/Rapports, Google Doc rendered, formula text neutralised, journaled',
            /\.pdf$/.test(rp.name) && aud.length === 2 && aud.includes('application/pdf') && aud.includes('application/vnd.google-apps.spreadsheet')
            && d.closed && d.body.items.some(i => i.kind === 'table') && d.body.items.some(i => i.kind === 'li')
            && /Remplissages lents/.test(vals) && /'=1\+1/.test(vals) && sh.getName() === 'Rapport E09' && la.filter(r => r[2] === 'E09').length === 4,
            { rp, rd, rs, aud, vals: vals.slice(0, 300), la });
        // Google Doc : un seul document cumulatif par machine dans « Synthèse machines » (racine), + texte Markdown pour une IA
        const rd2 = env2.call('genererRapportAudit', [Object.assign({}, modele, { date: '2026-12-10' }), 'doc', '']);
        const syn = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'Synthèse machines']);
        const synNoms = syn ? env2.drive.listChildren(syn.id).filter(r => !r.trashed).map(r => r.name).sort() : [];
        const docSyn = env2.docs.get(rd2.url.split('/d/')[1].split('/')[0]);
        const mdRec = syn && env2.drive.listChildren(syn.id).find(r => r.name === 'Synthese_E09.md');
        const mdTxt = mdRec ? mdRec.buf.toString('utf8') : '';
        const idxS = env2.call('getFleetIndexFromDrive');
        check('Server: Google Doc reports appended to one Synthese_E09 doc in « Synthèse machines » (page break between reports), Markdown copy + LISEZ-MOI_IA for an AI, folder not a machine',
            rd.url === rd2.url && rd2.name === 'Synthese_E09' && synNoms.join() === 'LISEZ-MOI_IA.md,Synthese_E09,Synthese_E09.md'
            && docSyn.body.items.some(i => i.kind === 'pagebreak') && docSyn.body.items.filter(i => i.heading === 'H1').length === 2
            && (mdTxt.match(/^## Rapport du /gm) || []).length === 2 && /\| Priorité \| Code \| Constat \|/.test(mdTxt) && /Remplissages lents/.test(mdTxt)
            && !Object.keys(idxS).some(k => /Synth/.test(k)) && !!rd2.texteIa, { rd: rd.url, rd2, synNoms, md: mdTxt.slice(0, 400) });
        // Synthèse du parc : HTML + PDF (+ Doc réécrit) dans « Synthèse machines », Suivi_Parc, Synthese_Parc.md cumulatif
        const mp = { machine: 'PARC', parc: true, titre: 'Synthèse du parc K-Tron', titreDoc: 'Synthèse du parc K-Tron', sousTitre: '28 doseurs', date: '2026-12-03', heure: '11:00', etatLibelle: '1 critique', resume: '1 critique', sections: [
            { titre: 'Dosage par machine', blocs: [{ t: 'table', entetes: ['Machine', 'État', 'Marche', 'GRAV', 'Bilan', 'R²', 'Drv', 'Arrêts', 'PERT', 'Max'], tons: ['crit'], lignes: [['E09', 'Critique', '5', '96 %', '0 %', '0,99', '30 %', '1 / 0', '0 / 3', '100 %']] }] }] };
        const ph = env2.call('genererRapportAudit', [mp, 'html', '<!DOCTYPE html><html><body>PARC</body></html>']);
        const pp = env2.call('genererRapportAudit', [mp, 'pdf', '<!DOCTYPE html><html><body>PARC</body></html>']);
        const pd1 = env2.call('genererRapportAudit', [mp, 'doc', '']);
        const pd2 = env2.call('genererRapportAudit', [Object.assign({}, mp, { date: '2026-12-10' }), 'doc', '']);
        const ps = env2.call('genererRapportAudit', [mp, 'sheet', '']);
        const synP = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'Synthèse machines']);
        const nomsP = env2.drive.listChildren(synP.id).filter(r => !r.trashed).map(r => r.name);
        const docP = env2.docs.get(pd2.url.split('/d/')[1].split('/')[0]);
        const mdP = (env2.drive.listChildren(synP.id).find(r => r.name === 'Synthese_Parc.md') || { buf: Buffer.from('') }).buf.toString('utf8');
        const shP = env2.sheets.SpreadsheetApp.openById(ps.url.split('/d/')[1].split('/')[0]).getSheets()[0];
        check('Server: fleet synthesis (PARC) HTML + PDF + Sheet in « Synthèse machines » with Suivi_Parc, Synthese_Parc doc rewritten (not appended), Markdown history kept, 10-column table intact',
            /^Synthese_Parc_KTron_.*\.html$/.test(ph.name) && /\.pdf$/.test(pp.name) && nomsP.includes('Suivi_Parc') && pd1.url === pd2.url && pd2.name === 'Synthese_Parc'
            && docP.body.items.filter(i => i.heading === 'H1').length === 1 && !docP.body.items.some(i => i.kind === 'pagebreak') && docP.body.items[0].t === 'Synthèse du parc K-Tron'
            && (mdP.match(/^## Synthèse du parc du /gm) || []).length === 2 && !env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'PARC'])
            && shP.getRange(1, 1, shP.getLastRow(), 10).getValues().some(r => r[9] === '100 %') && shP.getName() === 'Synthèse du parc',
            { ph: ph.name, nomsP, h1: docP.body.items.filter(i => i.heading === 'H1').length, md: mdP.slice(0, 200) });
        const td = env2.call('testerGoogleDocs');
        check('Server: testerGoogleDocs creates then trashes a test document', td.ok === true && ![...env2.drive.items.values()].some(r => !r.trashed && /Test K-Tron Diag/.test(r.name)), td);
        // Collecte (sans sous-dossier demandé) : le History va dans le dossier Histories existant, la trace reste à la racine
        const e10 = env2.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E10']);
        env2.DriveApp.getFolderById(e10.id).createFolder('Histories');
        const hc = env2.call('uploadFileToTube', ['E10', 'History_20261127T000000.txt', b64(l1), { kind: 'history' }]);
        const tc = env2.call('uploadFileToTube', ['E10', 'Trace_20261127T052651_LWF.txt', b64('Date\tMassflow[kg/h]\n'), { kind: 'trace' }]);
        const parentDe = (id) => [...env2.drive.items.get(id).parents].map(x => env2.drive.items.get(x).name).join();
        check('Server: collected History goes into the existing Histories folder, trace stays at the machine root',
            hc.status === 'created' && parentDe(hc.id) === 'Histories' && parentDe(tc.id) === 'E10', { h: parentDe(hc.id), t: parentDe(tc.id) });
        let refus = '';
        try { env2.call('genererRapportAudit', [{ machine: 'E99', sections: [] }, 'pdf', 'x']); } catch (e) { refus = e.message; }
        check('Server: audit report refused for an unknown machine', /invalide/.test(refus), refus);
      }
      await S1.context.close(); await S2.context.close();
    }

    // --------------------------------------------------------------
    console.log('\n[C] Sheets cache: signature written as text is read back unchanged');
    {
      const env = createGasEnv();
      env.call('initFleetFolders');
      const samples = ['pgrdjo', '1e5', '12e3', '7e10'];
      const out = samples.map(sig => { env.call('saveTubeSummary', ['E07', sig, 3, { health: 'ok', findings: [] }]); return env.call('getFleetIndexFromDrive')._cache.tubes.E07.sig; });
      console.log('    written -> read:', samples.map((s, i) => s + ' -> ' + out[i]).join(', '));
      check('Signature round-trips through the Machines sheet', out.every((o, i) => o === samples[i]), samples.map((s, i) => [s, out[i]]));
      // Same for SN column / FileId column: what a numeric-looking SN becomes
      const book = env.sheets.books.get(env.props.SHEET_ID);
      env.call('saveTubeSummary', ['E07', 'x', 3, { health: 'ok', findings: [], sn: '00123456' }]);
      console.log('    SN "00123456" stored as:', JSON.stringify(book.getSheetByName('Machines').getRange(2, 7).getValue()));
    }

    // --------------------------------------------------------------
    console.log('\n[D] Sub-folder option (Traces/ Histories/)');
    {
      const env = createGasEnv();
      const S1 = await openSession(browser, env, 'D1');
      await S1.page.setInputFiles('#input-files', SAMPLES);
      await S1.page.waitForSelector('#upload-modal:not(.hidden)');
      await S1.page.check('#upload-subfolder-chk');
      await S1.page.selectOption('#upload-modal select', 'E07');
      await S1.page.click('#upload-confirm-btn');
      await waitIdle(S1.page);
      const idx = env.call('getFleetIndexFromDrive');
      check('Files stored in Traces/ and Histories/ and indexed with path', idx.E07.traces[0] && idx.E07.traces[0].path === 'Traces/Trace_20250314T091500_LWF.txt' && idx.E07.histories.length === 2, { t: idx.E07.traces.map(x => x.path), h: idx.E07.histories.map(x => x.path) });
      const S2 = await openSession(browser, env, 'D2');
      const st = await S2.page.evaluate(() => ({ stale: app.fleet.E07.summaryStale, n: app.fleet.E07.traces.length + app.fleet.E07.histories.length }));
      check('Cache valid after reload with sub-folders', st.n === 3 && !st.stale, st);
      await S1.context.close(); await S2.context.close();
    }

    // --------------------------------------------------------------
    console.log('\n[E] KCM screenshot (320x240 PNG) named like the spec example');
    {
      const env = createGasEnv();
      const S1 = await openSession(browser, env, 'E1');
      const png = path.join(TMP, 'Screen_KCM_01.png');
      await S1.page.screenshot({ path: png, clip: { x: 0, y: 0, width: 320, height: 240 } });
      const size = fs.statSync(png).size;
      await S1.page.setInputFiles('#input-files', [png]);
      await S1.page.waitForTimeout(1500);
      const st = await S1.page.evaluate(() => ({ modal: !document.getElementById('upload-modal').hidden, toast: [...document.querySelectorAll('.toasts .toast')].map(t => t.textContent).join(' | ') }));
      console.log('    png bytes', size, JSON.stringify(st));
      check('Screenshot is offered for upload to the machine folder (not swallowed as an icon)', st.modal, { size, toast: st.toast });
      await S1.context.close();
    }
  } catch (e) {
    console.error('FATAL', e); results.push({ name: 'fatal', ok: false, detail: String(e.stack) });
  } finally { await browser.close(); }
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exitCode = failed.length ? 1 : 0;
})();
