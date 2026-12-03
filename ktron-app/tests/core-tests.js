#!/usr/bin/env node
/*
 * Tests du moteur métier <script id="ktron-core"> (src/index.html) contre la spécification
 * K-Tron KCM-III (v1 + v2). Sans dépendance : `node tests/core-tests.js`.
 *
 * Les tests marqués [DEFECT] vérifient le comportement attendu par la spec et ÉCHOUENT
 * tant que le défaut correspondant n'est pas corrigé (code de sortie 1).
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SAMPLES = path.join(ROOT, 'samples');

// ---------------------------------------------------------------- chargement du moteur
function loadCore() {
    const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
    const open = '<script id="ktron-core">';
    const a = html.indexOf(open);
    if (a < 0) throw new Error('<script id="ktron-core"> introuvable');
    const b = html.indexOf('</script>', a);
    const src = html.slice(a + open.length, b);
    const mod = { exports: {} };
    new Function('module', 'exports', src)(mod, mod.exports);
    return mod.exports;
}
const K = loadCore();

// ---------------------------------------------------------------- mini-harnais
const results = [];
function test(name, fn) {
    try { fn(); results.push({ name, ok: true }); }
    catch (e) { results.push({ name, ok: false, err: e }); }
}
// Seuils d'origine des détecteurs (bruit 5/15 g, R² 0,990, pas de temps de marche minimal) pour les tests unitaires de détection.
const SEUILS_STRICTS = { NOISE_G: 5, NOISE_CRIT_G: 15, R2_WARN: 0.99, R2_MIN: 0.99, MIN_PROD_H: 0 };
const avecSeuils = (o, fn) => () => { K.appliquerSeuils(o); try { fn(); } finally { K.appliquerSeuils({}); } };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} attendu ≈${b} ±${eps}, obtenu ${a}`);
const readSample = (n) => fs.readFileSync(path.join(SAMPLES, n), 'utf8');

// ---------------------------------------------------------------- générateur de traces
const HDR17 = ['Date', 'Setpoint[kg/h]', 'Massflow[kg/h]', 'DriveCommand[%]', 'MDU1Load[%]', 'MDU1Status', 'NetWeight[kg]',
    'AveFeedFactor[kg/h]', 'AdaptGain[%]', 'PertValue[%]', 'AcfDisplVal[%]', 'PressureWeight[kg]', 'PERT', 'REFIL', 'GRAV', 'DENA', 'SALR'];
const HDR = HDR17.concat(['SW: V9.9 Test', 'SN: 123456', 'DEVICE_ID: 7', 'TRACE_VER: 1.1']).join('\t');
const T0 = Date.UTC(2026, 0, 5, 8, 0, 0, 120);
function fmt(ms) {
    const d = new Date(ms); const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.${p(d.getUTCMilliseconds(), 3)}`;
}
function row(t, o) {
    o = Object.assign({ sp: 36, mf: 36, drv: 50, load: 20, mdu: '0207', nw: 10, ff: 300, gain: 100, pv: 10, PERT: 0, REFIL: 0, GRAV: 1, DENA: 1, SALR: 0 }, o);
    return [fmt(t), o.sp, o.mf, o.drv, o.load, o.mdu, o.nw.toFixed(6), o.ff, o.gain, o.pv, 0, 0, o.PERT, o.REFIL, o.GRAV, o.DENA, o.SALR].join('\t');
}
const STOP = { DENA: 0, GRAV: 0, mf: 0, drv: 0, mdu: '0006' };
const analyze = (lines, eol) => { const p = K.parseTrace(lines.join(eol || '\r\n'), 't'); return { p, a: K.analyzeTrace(p.rows, p.meta) }; };
let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * Math.sqrt(3); // σ≈1

// =====================================================================
// 1. parseTrace
// =====================================================================
const TRACE_TXT = readSample('Trace_20250314T091500_LWF.txt');

test('parseTrace : métadonnées SW/SN/DEVICE_ID/TRACE_VER en colonnes 18-21 de la ligne 1', () => {
    const p = K.parseTrace(TRACE_TXT, 'Trace_20250314T091500_LWF.txt');
    assert.equal(p.error, null);
    assert.deepEqual([p.meta.sw, p.meta.sn, p.meta.dev, p.meta.ver], ['V1.1 Sim01', '99887766554', '12', '1.1']);
    assert.equal(p.rows.length, 30);
    assert.equal(p.stats.bad, 0);
});

test('parseTrace : 17 colonnes mappées, MDU1Status 4 hex sans 0x, bits', () => {
    const p = K.parseTrace(TRACE_TXT);
    const r0 = p.rows[0];
    assert.equal(r0.dateStr, '2025-03-14 09:15:00.120');
    assert.equal(r0.ts, Date.UTC(2025, 2, 14, 9, 15, 0, 120));
    assert.equal(r0.sp, 32.450001); assert.equal(r0.mf, 32.450005); assert.equal(r0.drv, 10.22);
    assert.equal(r0.load, 18); assert.equal(r0.mduHex, '0207'); assert.equal(r0.nw, 11.42511);
    assert.equal(r0.ff, 317.5142); assert.equal(r0.gain, 100); assert.equal(r0.pertVal, 13.4125);
    assert.deepEqual([r0.PERT, r0.REFIL, r0.GRAV, r0.DENA, r0.SALR], [0, 0, 1, 1, 0]);
    assert.deepEqual([...new Set(p.rows.map(r => r.mduHex))].sort(), ['0006', '0007', '0207', '0247']);
    assert.equal(K.normMdu('0x0247'), '0247');
    assert.equal(K.normMdu('207'), '0207');
    assert.equal(K.MDU_STATUS['0046'], 'Stop Refill');
});

test('parseTrace : LF, ligne vide finale, tabulations finales donnent le même résultat que CRLF', () => {
    const ref = K.parseTrace(TRACE_TXT).rows;
    const lf = K.parseTrace(TRACE_TXT.replace(/\r\n/g, '\n') + '\n\n').rows;
    const tabs = K.parseTrace(TRACE_TXT.split('\r\n').map(l => l + '\t\t').join('\r\n') + '\r\n').rows;
    for (const v of [lf, tabs]) {
        assert.equal(v.length, ref.length);
        assert.deepEqual(v.map(r => [r.ts, r.nw, r.DENA, r.GRAV, r.mduHex]), ref.map(r => [r.ts, r.nw, r.DENA, r.GRAV, r.mduHex]));
    }
    const pt = K.parseTrace(TRACE_TXT.split('\r\n').map(l => l + '\t\t').join('\r\n'));
    assert.equal(pt.meta.ver, '1.1');
});

test('parseTrace : fichier non trié -> trié, compteur unsorted, analyse identique', () => {
    const lines = TRACE_TXT.split('\r\n');
    const body = lines.slice(1).filter(Boolean);
    const shuffled = [lines[0]].concat(body.slice(15), body.slice(0, 15));
    const p = K.parseTrace(shuffled.join('\r\n'));
    assert.ok(p.stats.unsorted > 0);
    assert.deepEqual(p.rows.map(r => r.ts), K.parseTrace(TRACE_TXT).rows.map(r => r.ts));
    assert.deepEqual(p.rows.map(r => r.idx), p.rows.map((_, i) => i));
    const s1 = K.analyzeTrace(p.rows).summary, s0 = K.analyzeTrace(K.parseTrace(TRACE_TXT).rows).summary;
    assert.equal(s1.stops, s0.stops); near(s1.runSec, s0.runSec, 1e-9);
});

test('parseTrace : gap détecté (~198 s) entre 09:15:27.120 et 09:18:45.610', () => {
    const a = K.analyzeTrace(K.parseTrace(TRACE_TXT).rows);
    assert.equal(a.gaps.length, 1);
    near(a.gaps[0].durSec, 198.49, 1e-6);
    assert.equal(a.summary.gapCount, 1);
});

test('decodeBytes : UTF-8 (+BOM), UTF-16LE/BE (BOM), Windows-1252', () => {
    const s = 'HW:  SIM\tSN: 1 µ°é';
    assert.equal(K.decodeBytes(new Uint8Array(Buffer.from(s, 'utf8'))), s);
    assert.equal(K.decodeBytes(new Uint8Array(Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(s, 'utf8')]))), s);
    assert.equal(K.decodeBytes(new Uint8Array(Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(s, 'utf16le')]))), s);
    const be = Buffer.from(s, 'utf16le'); be.swap16();
    assert.equal(K.decodeBytes(new Uint8Array(Buffer.concat([Buffer.from([0xFE, 0xFF]), be]))), s);
    assert.equal(K.decodeBytes(new Uint8Array(Buffer.from(s, 'latin1'))), s); // octets 0xB5 0xB0 0xE9 = cp1252
    // Trace complète encodée UTF-16LE avec BOM
    const p = K.parseTrace(K.decodeBytes(new Uint8Array(Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(TRACE_TXT, 'utf16le')]))));
    assert.equal(p.rows.length, 30); assert.equal(p.meta.sn, '99887766554');
});

test('[DEFECT] decodeBytes : BOM UTF-8 + octet cp1252 -> le BOM ne doit pas rester dans le texte', () => {
    const bytes = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('HW:  SIM-KCM3-001\tSN: 99887766554\r\n2025-03-10 06:14:25\tTareWeight\t6.412890\tkg\tby System \xb0\r\n', 'latin1')]);
    const txt = K.decodeBytes(new Uint8Array(bytes));
    assert.ok(!txt.startsWith('ï»¿'), 'le BOM est décodé en "ï»¿" par le repli windows-1252');
    const h = K.parseHistory(txt);
    assert.equal(h.meta.hw, 'SIM-KCM3-001');
});

// =====================================================================
// 2. parseHistory
// =====================================================================
const H1_TXT = readSample('History_20250310T061200.txt');      // échantillon v1 (fragment ":20:10")
const H2_TXT = readSample('History_20250310T061204_v2.txt');   // échantillon v2 (HW/SN)

test('parseHistory v2 : ligne HW/SN en métadonnées (pas un événement), SW du boot', () => {
    const h = K.parseHistory(H2_TXT);
    assert.equal(h.meta.hw, 'SIM-KCM3-001');
    assert.equal(h.meta.sn, '99887766554');
    assert.equal(h.meta.sw, 'V1.1 Sim01');
    assert.equal(h.entries.length, 25);
    assert.ok(!h.entries.some(e => /HW\s*:/.test(e.raw)));
    assert.equal(h.stats.unknown, 0);
});

test('parseHistory : routage 2 / 4 / 5 colonnes', () => {
    const h = K.parseHistory(H2_TXT);
    const boot = h.entries[0];
    assert.equal(boot.kind, 'boot'); assert.equal(boot.sw, 'V1.1 Sim01');
    const al = h.entries[1];
    assert.deepEqual([al.kind, al.state, al.code, al.label, al.origin], ['alarm', 'NEW ALARM', 49, 'RESETWHILERUNNING', '']);
    const tare = h.entries.find(e => e.cat === 'TareWeight');
    assert.deepEqual([tare.kind, tare.value, tare.label, tare.origin], ['param', 6.41289, 'kg', 'System']);
    const cmd = h.entries.find(e => e.kind === 'cmd' && e.code === 1024);
    assert.deepEqual([cmd.label, cmd.origin], ['CALIB FF', 'Local']);
    const st = h.entries.filter(e => e.kind === 'stop').map(e => [e.code, e.label]);
    assert.deepEqual(st, [[5, 'Stop Input'], [7, 'Zero SP'], [20, 'MDU Alarm']]);
});

test('parseHistory v1 : colonne 4 vide (MCSin2), fragment tronqué ":20:10", origines DIO/HPORT1/System/Local', () => {
    const h = K.parseHistory(H1_TXT);
    const frag = h.entries[0];
    assert.equal(frag.partial, true); assert.ok(Number.isNaN(frag.ts));
    assert.equal(frag.kind, 'alarm'); assert.equal(frag.code, 61);
    assert.equal(h.stats.partial, 1);
    const mc = h.entries.find(e => e.cat === 'MCSin2');
    assert.deepEqual([mc.kind, mc.value, mc.label, mc.origin], ['param', 0, '', 'System']);
    const amp = h.entries.find(e => e.cat === 'MCAmpl'); assert.equal(amp.value, 0.5);
    const origins = new Set(h.entries.map(e => e.origin).filter(Boolean));
    for (const o of ['DIO', 'HPORT1', 'System', 'Local']) assert.ok(origins.has(o), o);
    assert.equal(h.stats.unknown, 0);
});

test('parseHistory : toutes les alarmes de la spec (16,42,43,44,49,52,53,54,56,57,61) et 4 états', () => {
    const h = K.parseHistory(H1_TXT + '\r\n' + H2_TXT);
    const codes = new Set(h.entries.filter(e => e.kind === 'alarm').map(e => e.code));
    for (const c of [16, 42, 43, 44, 49, 52, 53, 54, 56, 57, 61]) {
        assert.ok(codes.has(c), 'code ' + c);
        const e = h.entries.find(x => x.kind === 'alarm' && x.code === c);
        assert.equal(e.label, K.ALARM_NAMES[c]);
    }
    const states = new Set(h.entries.filter(e => e.kind === 'alarm').map(e => e.state));
    for (const s of ['PENDING ALARM', 'NEW ALARM', 'NEW ALARM (TIMED)', 'RESET PENDING ALARM']) assert.ok(states.has(s), s);
});

test('parseHistory : LF / tabulations finales / ligne vide finale', () => {
    const ref = K.parseHistory(H2_TXT).entries.map(e => [e.ts, e.kind, e.code, e.label, e.origin]);
    const v = K.parseHistory(H2_TXT.replace(/\r\n/g, '\n').split('\n').map(l => l + '\t').join('\n') + '\n\n').entries.map(e => [e.ts, e.kind, e.code, e.label, e.origin]);
    assert.deepEqual(v, ref);
});

test('classifyText : Trace / History (v1 avec fragment, v2 avec HW:)', () => {
    assert.equal(K.classifyText('x.txt', TRACE_TXT), 'trace');
    assert.equal(K.classifyText('x.txt', H1_TXT), 'history');
    assert.equal(K.classifyText('x.txt', H2_TXT), 'history');
});

// =====================================================================
// 3. mergeHistories
// =====================================================================
test('mergeHistories : exports qui se chevauchent -> pas de double comptage', () => {
    const lines = H1_TXT.split('\r\n');
    const A = lines.slice(0, 40).join('\r\n');
    const B = lines.slice(20).join('\r\n');
    const full = K.analyzeHistory(K.mergeHistories([K.parseHistory(H1_TXT)]));
    const merged = K.mergeHistories([K.parseHistory(A), K.parseHistory(B)]);
    const H = K.analyzeHistory(merged);
    assert.equal(merged.length, 59); // 60 lignes moins le fragment sans horodatage
    assert.equal(H.n, full.n);
    assert.deepEqual(H.alarms, full.alarms);
    assert.equal(H.calibs.length, 2);
    assert.equal(H.powerCuts, 1);
    // même fichier déposé deux fois
    const twice = K.analyzeHistory(K.mergeHistories([K.parseHistory(H2_TXT), K.parseHistory(H2_TXT)]));
    assert.equal(twice.n, 25); assert.equal(K.alarmOcc(twice, 53), 1);
    // ordre chronologique
    for (let i = 1; i < merged.length; i++) assert.ok(merged[i].ts >= merged[i - 1].ts);
});

test('mergeHistories : ligne répétée k fois dans un fichier conservée max(k, j) fois', () => {
    const l = '2025-03-10 07:00:00\tPENDING ALARM\t53\tSCALE OVERRANGE';
    const a = K.parseHistory([l, l].join('\n')), b = K.parseHistory(l);
    assert.equal(K.mergeHistories([a, b]).length, 2);
});

// =====================================================================
// 4. analyzeTrace sur l'échantillon (calculs refaits à la main)
// =====================================================================
test('analyzeTrace échantillon : temps de marche, taux GRAV, arrêt/redémarrage, PERT, REFIL, pics', () => {
    const p = K.parseTrace(TRACE_TXT);
    const { summary: S, restarts, segments, stopWindows } = K.analyzeTrace(p.rows, p.meta);
    // Intervalles attribués à l'état du point précédent, hors gap :
    // run = 0→6 (6.004 s) + 9→27 (18 s) + 28→29 (1 s) = 25.004 s ; GRAV : 6.004 + 9 + 4 + 1 = 20.004 s
    near(S.runSec, 25.004, 1e-6, 'runSec');
    near(S.gravSec, 20.004, 1e-6, 'gravSec');
    near(S.stopSec, 2.996, 1e-6, 'stopSec');
    near(K.derive(S).gravPct, 80.0032, 1e-3, 'gravPct');
    assert.equal(S.stops, 1); assert.equal(S.restarts, 1); assert.equal(S.microStops, 1);
    near(restarts[0].stopDurSec, 2.996, 1e-6);
    assert.equal(S.pertEdges, 1);
    assert.equal(S.refils, 1);
    near(S.refilKgSum, 16.4521 - 10.89214, 1e-9, 'masse rechargée');
    assert.equal(S.pert200, 1, 'pics >200 % contigus (17→23) = 1 épisode');
    near(S.maxPert, 289.4105, 1e-9);
    assert.equal(segments.length, 0, 'aucun segment pur ≥ 45 s');
    assert.equal(stopWindows.length, 0, 'arrêt de 3 s < fenêtre mini');
    assert.equal(S.nwNegEpisodes, 0);
    near(K.derive(S).avgDrv, 290.88 / 27, 1e-9);
    assert.equal(S.sn, '99887766554');
});

test('[DEFECT] analyzeTrace échantillon : AdaptGain min au redémarrage = 72.9 % (la chute à 15 % vient du REFIL)', () => {
    const { summary: S, restarts } = K.analyzeTrace(K.parseTrace(TRACE_TXT).rows);
    near(restarts[0].gainMin, 72.900002, 1e-6, 'gainMin du redémarrage 09:15:09');
    near(S.gainMinAfterRestart, 72.900002, 1e-6);
});

test('[DEFECT] analyzeTrace : un REFIL < 60 s après un redémarrage ne doit pas être compté comme chute FF de redémarrage', () => {
    let t = T0; const L = [HDR];
    for (let i = 0; i < 10; i++) L.push(row(t += 1000, { ff: 300 }));
    for (let i = 0; i < 5; i++) L.push(row(t += 1000, STOP));
    for (let i = 0; i < 10; i++) L.push(row(t += 1000, { ff: 300, gain: 90 }));             // reprise : FF inchangé
    for (let i = 0; i < 5; i++) L.push(row(t += 1000, { ff: 285, REFIL: 1, GRAV: 0, mdu: '0247' })); // refill
    for (let i = 0; i < 25; i++) L.push(row(t += 1000, { ff: 290 }));
    const { a } = analyze(L);
    assert.equal(a.restarts.length, 1);
    near(a.restarts[0].ffDropPct, 0, 1e-9, 'chute FF imputée au redémarrage');
    assert.equal(a.summary.ffDropCount, 0);
    assert.ok(!K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'P2'), 'constat P2 "micro-arrêts" faux positif');
});

// =====================================================================
// 5. Détecteurs sur traces synthétiques
// =====================================================================
test('D1 : segment pur 120 s linéaire -> R² ≈ 1, aucun constat D1', () => {
    const L = [HDR]; let nw = 10;
    for (let i = 0; i < 120; i++) { L.push(row(T0 + i * 1000, { nw })); nw -= 0.01; }
    const { a } = analyze(L);
    assert.equal(a.segments.length, 1);
    assert.ok(a.segments[0].r2 > 0.9999);
    assert.ok(!K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'D1'));
});

test('D1 : point dur (NetWeight bloqué 30 s) -> R² < 0.990 sur segment ≥ 45 s -> constat crit', avecSeuils(SEUILS_STRICTS, () => {
    const L = [HDR]; let nw = 10;
    for (let i = 0; i < 120; i++) { L.push(row(T0 + i * 1000, { nw })); if (!(i >= 40 && i < 70)) nw -= 0.02; }
    const { a } = analyze(L);
    assert.equal(a.segments.length, 1);
    assert.ok(a.segments[0].durSec >= 45);
    assert.ok(a.segments[0].r2 < 0.990, 'r2=' + a.segments[0].r2);
    assert.equal(a.summary.r2Bad, 1);
    const f = K.buildFindings(a.summary, null, a.refs).find(x => x.det === 'D1');
    assert.ok(f && f.sev === 'crit');
}));

test('D1 : segment non linéaire de 40 s (< 45 s) ignoré ; segment coupé par PERT/REFIL/gap', () => {
    let L = [HDR]; let nw = 10;
    for (let i = 0; i < 41; i++) { L.push(row(T0 + i * 1000, { nw })); if (i < 10 || i > 30) nw -= 0.05; }
    assert.equal(analyze(L).a.segments.length, 0);
    // 2 × 50 s séparés par un PERT=1
    L = [HDR]; nw = 10;
    for (let i = 0; i < 101; i++) { L.push(row(T0 + i * 1000, { nw, PERT: i === 50 ? 1 : 0 })); nw -= 0.01; }
    const segs = analyze(L).a.segments;
    assert.equal(segs.length, 2, '0..49 = 49 s ≥ 45 ; 51..100 = 49 s');
    assert.ok(segs.every(s => s.iEnd < 50 || s.iStart > 50), 'la ligne PERT=1 est exclue');
    // gap de 60 s au milieu -> deux segments de 49 s, aucun ne franchit le gap
    L = [HDR]; nw = 10;
    for (let i = 0; i < 100; i++) { L.push(row(T0 + i * 1000 + (i >= 50 ? 60000 : 0), { nw })); nw -= 0.01; }
    const { a } = analyze(L);
    assert.equal(a.segments.length, 2);
    assert.ok(a.segments.every(s => s.durSec < 60));
});

test('D2 : arrêt 120 s, bruit σ≈8 g + dérive 30 g/min -> constats bruit et dérive', avecSeuils(SEUILS_STRICTS, () => {
    seed = 7; const L = [HDR];
    for (let i = 0; i < 10; i++) L.push(row(T0 + i * 1000, { nw: 10 - i * 0.01 }));
    for (let i = 10; i < 130; i++) L.push(row(T0 + i * 1000, Object.assign({}, STOP, { nw: 9.9 + gauss() * 0.008 + (i - 10) * (0.030 / 60) })));
    const { a } = analyze(L);
    assert.equal(a.stopWindows.length, 1);
    const w = a.stopWindows[0];
    assert.ok(w.sigmaG > 5 && w.sigmaG < 12, 'σ=' + w.sigmaG);
    near(w.slopeGmin, 30, 8, 'dérive g/min');
    const F = K.buildFindings(a.summary, null, a.refs).filter(f => f.det === 'D2');
    assert.equal(F.length, 2);
}));

test('D2 : arrêt stable (σ 1 g, pas de dérive) -> aucun constat ; fenêtre DENA=0 & REFIL=1 exclue', () => {
    seed = 3; let L = [HDR];
    for (let i = 0; i < 10; i++) L.push(row(T0 + i * 1000, { nw: 10 }));
    for (let i = 10; i < 130; i++) L.push(row(T0 + i * 1000, Object.assign({}, STOP, { nw: 9.9 + gauss() * 0.001 })));
    let { a } = analyze(L);
    assert.ok(a.summary.noiseMaxG < 5); assert.ok(Math.abs(a.summary.driftMaxGmin) < 20);
    assert.ok(!K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'D2'));
    L = [HDR];
    for (let i = 0; i < 10; i++) L.push(row(T0 + i * 1000, { nw: 10 }));
    for (let i = 10; i < 130; i++) L.push(row(T0 + i * 1000, Object.assign({}, STOP, { REFIL: 1, mdu: '0046', nw: 9.9 + i * 0.05 })));
    ({ a } = analyze(L));
    assert.equal(a.stopWindows.length, 0);
});

test('Hors production : essais de vis, chocs, poids négatif et REFIL à l\'arrêt écartés -> seul C1', () => {
    seed = 3; const L = [HDR]; let t = T0;
    // 2 min d'arrêt calme, puis 14 essais de vis de 4 s séparés de chocs (manutention), poids négatif, demandes de remplissage
    for (let i = 0; i < 120; i++, t += 1000) L.push(row(t, Object.assign({}, STOP, { sp: 0, nw: 5 + gauss() * 0.001 })));
    for (let k = 0; k < 14; k++) {
        for (let i = 0; i < 4; i++, t += 1000) L.push(row(t, { sp: 0, mf: 0, drv: 12.5, nw: 5 }));
        for (let i = 0; i < 60; i++, t += 1000) L.push(row(t, Object.assign({}, STOP, { sp: 0, nw: i === 10 ? -0.4 : i === 20 ? 9.8 : 5 + gauss() * 0.05, pv: i === 20 ? 999 : 150, REFIL: i % 30 === 5 ? 1 : 0 })));  // manutention : PertValue agitée
    }
    const { a } = analyze(L);
    const S = a.summary;
    assert.equal(S.prodMarches, 0);
    assert.equal(S.horsPts, L.length - 1);
    assert.equal(S.horsEssais, 14); assert.equal(S.horsPert200, 14); assert.equal(S.horsNwNeg, 14); assert.equal(S.horsRefils, 28);
    // Seul l'arrêt calme du début (balance stable, PertValue faible) est gardé pour le bruit à l'arrêt (D2), sans constat
    assert.equal(S.stopWinCount, 1); assert.equal(S.stopWinsCalmesHors, 1); assert.ok(S.noiseMaxG < 3, 'σ=' + S.noiseMaxG);
    assert.equal(S.pert200, 0); assert.equal(S.nwNegEpisodes, 0); assert.equal(S.refils, 0); assert.equal(S.stops, 0);
    const F = K.buildFindings(S, null, a.refs);
    assert.deepEqual(F.map(f => f.det), ['C1'], F.map(f => f.det + ' ' + f.title).join(' | '));
    assert.ok(/Aucune production/.test(F[0].title) && /14 essais de vis/.test(F[0].desc));
    assert.ok(a.events.some(e => e.type === 'hors'));
});

test('Production ± 10 min analysée, manutention pendant la longue pause écartée', () => {
    seed = 5; const L = [HDR]; let t = T0;
    const arret = (n, fn) => { for (let i = 0; i < n; i++, t += 1000) L.push(row(t, Object.assign({}, STOP, fn(i)))); };
    for (let i = 0; i < 60; i++, t += 1000) L.push(row(t, { nw: 10 - i * 0.01 }));   // 1 min de production
    arret(300, () => ({ nw: 9.4 + gauss() * 0.001 }));                                // 5 min juste après : analysées
    arret(1800, i => ({ nw: i % 300 === 100 ? 12 : 9.4 + gauss() * 0.001, pv: i % 300 === 100 ? 800 : 10 }));  // 30 min : 6 chocs
    const iReprise = L.length;
    arret(120, () => ({ nw: 9.4 + gauss() * 0.001 }));                                // 2 min avant la reprise : analysées
    for (let i = 0; i < 60; i++, t += 1000) L.push(row(t, { nw: 9.4 - i * 0.01 }));
    const { p, a } = analyze(L);
    const S = a.summary;
    assert.equal(S.prodMarches, 2); assert.equal(S.horsPeriodes, 1);
    // Fin de la 1re marche à 59 s, reprise à 2280 s : analysé jusqu'à 659 s et à partir de 1680 s.
    // Chocs à 460 et 1960 s dans les abords (comptés), à 760, 1060, 1360 et 1660 s écartés.
    assert.equal(S.pert200, 2, 'chocs dans les abords : comptés'); assert.equal(S.horsPert200, 4);
    assert.ok(a.masqueProd[60 + 299] === 1 && a.masqueProd[iReprise - 1] === 1, 'abords inclus');
    assert.equal(a.masqueProd[60 + 300 + 900], 0, 'milieu de la pause écarté');
    assert.equal(S.restarts, 1, 'reprise après la longue pause mesurée');
    near(S.horsSec, 1679 - 660, 1, 'temps écarté');
    assert.ok(K.buildFindings(S, null, a.refs).some(f => f.det === 'C1' && /Hors production écarté/.test(f.title)));
    void p;
});

test('Marche coupée par le bord du fichier : comptée dès 8 s, pas un essai de vis de 4 s', () => {
    const mk = (nRun) => { const L = [HDR]; for (let i = 0; i < nRun; i++) L.push(row(T0 + i * 1000, {})); for (let i = nRun; i < nRun + 40; i++) L.push(row(T0 + i * 1000, Object.assign({}, STOP))); return analyze(L).a.summary; };
    const S10 = mk(10);
    assert.equal(S10.prodMarches, 1); assert.equal(S10.horsPts, 0); assert.equal(S10.stops, 1);
    const S5 = mk(5);
    assert.equal(S5.prodMarches, 0); assert.equal(S5.horsEssais, 1);
});

test('History : alarmes 53/54 apparues et retombées pendant un arrêt certain écartées, les autres gardées', () => {
    const H_ = (lignes) => K.analyzeHistory(K.mergeHistories([K.parseHistory(lignes.join('\n'))]));
    const base = ['2025-03-10 06:00:00\t*-*-* KCM-III START UP (SW: V1.1) *-*-*',
        '2025-03-10 06:15:11\tStartedBy\t5\tStart Input\tby System',
        '2025-03-10 06:30:00\tPENDING ALARM\t53\tSCALE OVERRANGE',
        '2025-03-10 06:30:05\tRESET PENDING ALARM\t53\tSCALE OVERRANGE',
        '2025-03-10 06:42:18\tStoppedBy\t5\tStop Input\tby System',
        '2025-03-10 06:50:00\tNEW ALARM\t54\tSCALE UNDERRANGE',
        '2025-03-10 06:50:10\tRESET PENDING ALARM\t54\tSCALE UNDERRANGE',
        '2025-03-10 07:30:00\tStartedBy\t8\tEmptying\tby HPORT1',
        '2025-03-10 07:33:00\tStoppedBy\t8\tEmptying\tby System',
        '2025-03-10 07:34:00\tNEW ALARM\t54\tSCALE UNDERRANGE',
        '2025-03-10 07:34:30\tRESET PENDING ALARM\t54\tSCALE UNDERRANGE',
        '2025-03-10 08:00:00\tPENDING ALARM\t53\tSCALE OVERRANGE',
        '2025-03-10 08:00:20\tRESET PENDING ALARM\t53\tSCALE OVERRANGE',
        '2025-03-10 09:00:00\tStartedBy\t5\tStart Input\tby System',
        '2025-03-10 10:00:00\tStoppedBy\t5\tStop Input\tby System'];
    const H = H_(base);
    assert.equal(K.alarmOcc(H, 53), 1, '53 en marche gardée'); assert.equal(K.alarmOcc(H, 54), 1, '54 à +8 min de l\'arrêt gardée');
    assert.deepEqual(H.alarmsHors, { 53: 1, 54: 1 }, 'vidange : maintenance, l\'arrêt continue');
    assert.ok(K.buildFindings(null, H).some(f => f.det === 'C1' && /53 SCALE OVERRANGE/.test(f.title)));
    // Alarme toujours active à la reprise (pas de RESET avant 09:00) : gardée
    assert.equal(K.alarmOcc(H_(base.filter(l => !/08:00:20/.test(l))), 53), 2);
    // Démarrage non journalisé (StoppedBy 7 Zero SP puis StoppedBy) : pas d'arrêt certain, tout est gardé
    const zsp = base.slice(); zsp.splice(11, 0, '2025-03-10 07:50:00\tStoppedBy\t7\tZero SP\tby System');
    assert.deepEqual(H_(zsp).alarmsHors, {}); assert.equal(K.alarmOcc(H_(zsp), 53), 2);
    // Coupure en marche (49) pendant l'arrêt supposé : la machine tournait, rien n'est écarté
    const cut = base.slice(); cut.splice(11, 0, '2025-03-10 07:50:00\t*-*-* KCM-III START UP (SW: V1.1) *-*-*', '2025-03-10 07:50:04\tNEW ALARM\t49\tRESETWHILERUNNING');
    assert.deepEqual(H_(cut).alarmsHors, {});
    // Tentative de démarrage de 3 s qui déclenche une 54 : en marche, gardée
    const essai = base.slice(); essai.splice(11, 0, '2025-03-10 07:50:00\tStartedBy\t5\tStart Input\tby System', '2025-03-10 07:50:03\tNEW ALARM\t54\tSCALE UNDERRANGE', '2025-03-10 07:50:04\tStoppedBy\t20\tMDU Alarm\tby System');
    assert.equal(K.alarmOcc(H_(essai), 54), 2);
    // PENDING pendant l'arrêt, escaladée (TIMED) en production : pas de « 0× » écarté
    const esc = base.filter(l => !/08:00:20/.test(l)).concat(['2025-03-10 09:00:10\tNEW ALARM (TIMED)\t53\tSCALE OVERRANGE']).sort();
    const He = H_(esc); assert.ok(!(53 in He.alarmsHors)); assert.equal(K.alarmOcc(He, 53), 2);
});

// ---- Revue : la production réelle n'est jamais écartée, les frontières production / hors production sont cohérentes
const gen = (segs, dt) => { // segs : [[durée s, options de ligne | fn(i)]] -> lignes
    const L = [HDR]; let t = T0; dt = dt || 1000;
    for (const [d, o] of segs) for (let i = 0; i < d * 1000 / dt; i++, t += dt) L.push(row(t, typeof o === 'function' ? o(i) : o));
    return L;
};
const ST = (o) => Object.assign({}, STOP, o || {});
test('Production gardée : consigne à 0 en marche, sans colonne Setpoint, micro-doseur, cycles courts, pas lent', () => {
    // DENA=1 tout du long, consigne 20 kg/h puis 0 (ligne en pause, DENA maintenu)
    let S = analyze(gen([[600, ST()], [1200, { sp: 20, mf: 20 }], [1800, { sp: 0, mf: 0, drv: 0 }], [600, ST()]])).a.summary;
    assert.equal(S.prodMarches, 1); near(S.runSec, 3000, 2);
    // Sans colonne Setpoint
    const sansSp = gen([[3600, {}]]).map(l => l.split('\t').filter((_, k) => k !== 1).join('\t'));
    S = analyze(sansSp).a.summary; assert.equal(S.prodMarches, 1); assert.equal(S.horsPts, 0);
    // Micro-doseur 30 g/h
    S = analyze(gen([[3600, { sp: 0.03, mf: 0.03 }]])).a.summary; assert.equal(S.prodMarches, 1);
    // Dosage par cycles : 10 s de marche toutes les 60 s
    const cyc = []; for (let k = 0; k < 60; k++) cyc.push([10, {}], [50, ST()]);
    S = analyze(gen(cyc)).a.summary; assert.ok(S.prodMarches >= 60 && S.horsPts === 0, 'cycles : ' + S.prodMarches + ' / ' + S.horsPts);
    // ... mais des essais de vis de 4 s espacés de 2 min ou plus restent des essais
    const jog = [[300, ST()]]; for (let k = 0; k < 6; k++) jog.push([4, { sp: 7.2, drv: 12.5 }], [120 + k * 40, ST()]);
    S = analyze(gen(jog)).a.summary; assert.equal(S.prodMarches, 0); assert.equal(S.horsEssais, 6);
    // Trace à pas lent (30 s) : la marche de 6 h est vue
    S = analyze(gen([[3600, ST()], [21600, {}], [3600, ST()]], 30000)).a.summary; assert.equal(S.prodMarches, 1);
});

test('Frontières : remplissage, épisodes, reprise après un trou, FF recalibré pendant la maintenance', () => {
    // Remplissage demandé en marche sans prise de poids (silo vide), qui dure 1 h machine arrêtée
    let a = analyze(gen([[1800, i => ({ nw: 20 - i * 0.01 })], [60, { REFIL: 1, nw: 2 }], [3600, ST({ REFIL: 1, nw: 2 })], [1800, ST({ nw: 2 })], [600, { nw: 2 }]])).a;
    assert.equal(a.summary.refilsSansPrise, 1, 'sans prise vu'); assert.equal(a.summary.refils, 0, 'pas compté comme remplissage réussi');
    // Poids négatif qui commence dans les abords et continue hors production : un seul épisode, côté production
    a = analyze(gen([[1800, i => ({ nw: 10 - i * 0.005 })], [3600, ST({ nw: -0.02 })]])).a;
    assert.equal(a.summary.nwNegEpisodes, 1); assert.equal(a.summary.horsNwNeg, 0);
    // Arrêt long sans ligne pendant 700 s puis reprise avec FF plus bas : redémarrage mesuré
    const L = gen([[1200, { ff: 300 }], [1200, ST({ ff: 300 })]]); let t = T0 + 2400e3 + 700e3;
    for (let i = 0; i < 60; i++, t += 1000) L.push(row(t, { ff: 250, mf: 20 }));
    a = analyze(L).a; assert.equal(a.summary.restarts, 1); assert.ok(a.summary.ffDropMaxPct > 10, 'chute ' + a.summary.ffDropMaxPct);
    // FF recalibré de 60 à 40 pendant la maintenance : la reprise à 40 n'est pas une chute
    a = analyze(gen([[1800, { ff: 60 }], [1700, ST({ ff: 60 })], [4, { ff: 40, drv: 12.5 }], [2500, ST({ ff: 40 })], [600, { ff: 40 }]])).a;
    assert.equal(a.summary.ffDropCount, 0, 'chute FF ' + a.summary.ffDropMaxPct);
    // Événement et constat C1 donnent la même durée enregistrée
    const evH = a.events.find(e => e.type === 'hors'); assert.ok(/enregistrés/.test(evH.desc), evH.desc);
});

test('Arrêts calmes hors production gardés pour D2 ; trace sans production « À analyser », pas « Conforme »', avecSeuils(SEUILS_STRICTS, () => {
    // Trace d'arrêt seul, balance bruitée σ≈10 g mais calme (PertValue normale) : D2 mesuré
    seed = 9; let a = analyze(gen([[600, ST({ nw: 0 })]].map(([d]) => [d, () => ST({ nw: 5 + gauss() * 0.010 })]))).a;
    assert.equal(a.summary.prodMarches, 0); assert.equal(a.summary.stopWinsCalmesHors, 1);
    assert.ok(K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'D2'), 'bruit à l\'arrêt signalé');
    // Fuite lente (30 g/min) qui commence 11 min après l'arrêt : dérive vue
    a = analyze(gen([[1800, i => ({ nw: 20 - i * 0.005 })], [660, ST({ nw: 11 })], [1800, i => ST({ nw: 11 + i * 0.0005 })]])).a;
    assert.ok(Math.abs(a.summary.driftMaxGmin) > 20, 'dérive ' + a.summary.driftMaxGmin);
    // Machine à l'arrêt avec chocs de manutention seulement : santé « none » (À analyser)
    a = analyze(gen([[3600, i => ST({ pv: i % 600 < 3 ? 500 : 150, nw: i % 600 < 3 ? -0.5 : 5 })]])).a;
    const T = K.summarizeTube('E01', [a.summary], null, []);
    assert.equal(T.health, 'none'); assert.equal(T.score, 0);
    // Trace saine avec un long arrêt écarté : le verdict OK reste affiché
    a = analyze(gen([[1800, i => ({ nw: 20 - i * 0.01 })], [3600, ST({ nw: 2, pv: 150 })]])).a;
    const F = K.buildFindings(a.summary, null, a.refs);
    assert.ok(F.some(f => f.det === 'C1') && F.some(f => f.det === 'OK'), F.map(f => f.det).join(','));
}));

test('D4 : NetWeight < 0 compté par épisode', () => {
    const L = [HDR];
    for (let i = 0; i < 30; i++) L.push(row(T0 + i * 1000, { nw: (i >= 5 && i < 10) || (i >= 20 && i < 22) ? -0.2 : 0.5 }));
    const { a } = analyze(L);
    assert.equal(a.summary.nwNegEpisodes, 2);
    near(a.summary.nwMin, -0.2, 1e-9);
    assert.ok(K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'D4' && /NetWeight négatif/.test(f.title)));
});

test('Bilan masse : ∫Massflow dt (trapèzes) vs −ΔNetWeight sur segment pur', () => {
    const L = [HDR]; let nw = 10;
    for (let i = 0; i <= 100; i++) { L.push(row(T0 + i * 1000, { nw })); nw -= 0.0098; } // 36 kg/h = 10 g/s ; peson 9.8 g/s
    const { a } = analyze(L, '\n');
    const s = a.segments[0];
    near(s.intMfKg, 1.0, 1e-9); near(s.lostRealKg, 0.98, 1e-9);
    near(s.errPct, (1 - 0.98) / 0.98 * 100, 1e-9);
    near(K.derive(a.summary).depErrPct, 2.0408, 1e-3);
    const f = K.buildFindings(a.summary, null, a.refs).find(x => x.det === 'P4');
    assert.ok(f && f.sev === 'warn');
});

test('D5 : pics PertValue > 200 % comptés par épisode (pas par échantillon)', () => {
    const L = [HDR];
    for (let i = 0; i < 40; i++) L.push(row(T0 + i * 1000, { pv: (i >= 5 && i < 9) || i === 20 || (i >= 30 && i < 32) ? 250 : 20 }));
    assert.equal(analyze(L).a.summary.pert200, 3);
});

// =====================================================================
// 6. analyzeHistory
// =====================================================================
test('analyzeHistory v1 : calibrations (CalibCorrLimit, IFF=0 puis IFF forcé HPORT1, ALARM 52, 42)', () => {
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H1_TXT)]));
    assert.equal(H.calibs.length, 2);
    const [c1, c2] = H.calibs;
    assert.deepEqual([c1.origin, c1.corr, c1.iff, c1.matFed, c1.ok], ['HPORT1', 88.4215, 312.64012, 0.24185, true]);
    assert.deepEqual([c2.corr, c2.iff, c2.iffZero, c2.manualIff, c2.ffTol, c2.ignored, c2.ok], [74.152, 0, true, 315, true, true, false]);
    assert.equal(H.iffLast, 315);
    assert.equal(H.calibCorrLast, 74.152); assert.equal(H.calibCorrMin, 74.152);
    assert.equal(K.alarmOcc(H, 52), 1, 'PENDING + TIMED = 1 occurrence');
    assert.equal(K.alarmOcc(H, 54), 1);
    assert.equal(H.tares.length, 1); assert.equal(H.tares[0].value, 6.41289);
    assert.equal(H.boots, 1); assert.equal(H.powerCuts, 1);
    assert.deepEqual(H.cmdByOrigin, { DIO: 6, HPORT1: 7, System: 1, Local: 2 });
    const F = K.buildFindings(null, H);
    assert.ok(F.some(f => f.det === 'D1' && f.sev === 'crit'), 'CalibCorrLimit 74 % < 85 %');
    assert.ok(F.some(f => f.det === 'D3' && /InitialFeedFact = 0/.test(f.title) && /forcée/.test(f.desc)));
    assert.ok(F.some(f => f.det === 'D3' && /52/.test(f.title)));
    assert.ok(F.some(f => f.det === 'H16' && f.sev === 'crit'));
});

test('analyzeHistory v2 : tares, StoppedBy 5/7/20, ALARM 49/53/54/61/16/52', () => {
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H2_TXT)]));
    assert.deepEqual(H.stoppedBy, { '5 Stop Input': 1, '7 Zero SP': 1, '20 MDU Alarm': 1 });
    assert.deepEqual(H.startedBy, { '5 Start Input': 1 });
    assert.equal(H.tares.length, 1);
    for (const [c, n] of [[49, 1], [53, 1], [54, 1], [61, 1], [16, 1], [52, 1]]) assert.equal(K.alarmOcc(H, c), n, 'alarme ' + c);
    assert.equal(H.alarms[53].reset, 1);
    assert.equal(H.calibs.length, 1);
    assert.deepEqual([H.calibs[0].corr, H.calibs[0].iff, H.calibs[0].matFed, H.calibs[0].ok], [94.2, 315.4, 1.842, true]);
    const dets = K.buildFindings(null, H).map(f => f.det + ':' + f.sev);
    for (const d of ['H16:crit', 'D3:warn', 'D4:warn', 'D5:warn', 'P2:warn', 'H49:warn', 'H61:warn']) assert.ok(dets.includes(d), d + ' dans ' + dets);
    assert.ok(!dets.some(d => d.startsWith('D1')), 'CalibCorrLimit 94.2 % OK');
});

test('analyzeHistory : tares - saut brutal et dérive lente', () => {
    const day = 86400000; const base = Date.UTC(2026, 0, 1);
    const mk = (ts, v) => ({ ts, kind: 'param', cat: 'TareWeight', value: v, origin: 'System' });
    let H = K.analyzeHistory([mk(base, 6.4), mk(base + day, 7.0)]);
    assert.equal(H.tareJumps.length, 1);
    H = K.analyzeHistory([0, 10, 20, 30].map(d => mk(base + d * day, 6.0 + d * 0.012)));
    near(H.tareDriftKg30d, 0.36, 1e-9);
    assert.ok(K.buildFindings(null, H).some(f => /Dérive lente de la tare/.test(f.title)));
});

test('analyzeHistory : tares - trémie simple / double hauteur : changements de trémie, pas des sauts', () => {
    const day = 86400000; const base = Date.UTC(2026, 0, 1);
    const mk = (ts, v) => ({ ts, kind: 'param', cat: 'TareWeight', value: v, origin: 'System' });
    // Alternance 4,7 kg / 8,4 kg (deux trémies), dérive nulle dans chaque palier, un vrai saut dans la trémie simple
    const v = [4.70, 8.40, 4.72, 8.42, 4.69, 8.41, 4.71, 4.70, 5.30, 8.40];
    const H = K.analyzeHistory(v.map((x, i) => mk(base + i * day, x)));
    assert.equal(H.tarePaliers.length, 2, JSON.stringify(H.tarePaliers));
    assert.deepEqual(H.tarePaliers.map(p => p.libelle), ['trémie simple', 'trémie double']);
    assert.equal(H.tareChangements.length, 7, JSON.stringify(H.tareChangements.map(c => c.from + '>' + c.to)));
    assert.equal(H.tareJumps.length, 1, JSON.stringify(H.tareJumps));
    near(H.tareJumps[0].to, 5.30, 1e-9);
    assert.equal(H.tarePalierLast, 'trémie double');
    assert.ok(Math.abs(H.tareDriftKg30d) < 0.25, String(H.tareDriftKg30d));
    assert.ok(!K.buildFindings(null, H).some(f => /Dérive lente/.test(f.title)));
    const vie = K.ficheDeVie(H, [], [], null);
    assert.equal(vie.filter(e => e.type === 'Trémie').length, 7);
    assert.equal(vie.filter(e => e.type === 'Balance').length, 1);
});

// =====================================================================
// 7. buildFindings / summarizeTube / mergeSummaries / priorityScore / flotte
// =====================================================================
test('buildFindings : trace + History v2 - constats attendus', () => {
    const p = K.parseTrace(TRACE_TXT); const a = K.analyzeTrace(p.rows, p.meta);
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H2_TXT)]));
    const F = K.buildFindings(a.summary, H, a.refs);
    const sev = F.map(f => f.sev);
    assert.deepEqual(sev, sev.slice().sort((x, y) => ({ crit: 0, warn: 1, ok: 3 })[x] - ({ crit: 0, warn: 1, ok: 3 })[y]), 'tri crit > warn');
    assert.ok(F.some(f => f.det === 'P1' && /surdimensionnée/.test(f.title)), 'DriveCommand moyen 10.8 % < 15 %');
    assert.ok(F.some(f => f.det === 'D5' && /1 pic/.test(f.title) && /1 alarme/.test(f.title)));
    assert.ok(!F.some(f => f.det === 'P3'), 'runSec 25 s < 120 s : taux GRAV non jugé');
    assert.ok(!F.some(f => f.sev === 'ok'));
});

test('buildFindings : aucune donnée -> un constat OK unique ; summarizeTube "none"', () => {
    assert.deepEqual(K.buildFindings(null, null).map(f => f.sev), ['ok']);
    assert.equal(K.summarizeTube('E01', [], null).health, 'none');
});

test('mergeSummaries / summarizeTube : robustes au JSON round-trip (NaN/Infinity -> null) du cache Sheet', () => {
    const p = K.parseTrace(TRACE_TXT); const S = K.analyzeTrace(p.rows, p.meta).summary;
    const rt = JSON.parse(JSON.stringify(S));
    assert.equal(rt.r2Min, null); assert.equal(rt.drvMin, 9.81);
    assert.deepEqual(K.derive(K.mergeSummaries([rt])), K.derive(K.mergeSummaries([S])));
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H2_TXT)]));
    const a = K.summarizeTube('E01', [S], H), b = K.summarizeTube('E01', [rt], JSON.parse(JSON.stringify(H)));
    assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
    // synthèse sans redémarrage : gainMinAfterRestart Infinity -> null : pas de "null" ni "Infinity" dans les textes
    const L = [HDR]; for (let i = 0; i < 20; i++) L.push(row(T0 + i * 1000, { drv: 5 }));
    const s2 = JSON.parse(JSON.stringify(analyze(L).a.summary));
    const txt = K.buildFindings(K.mergeSummaries([s2]), null).map(f => f.title + f.desc).join(' ');
    assert.ok(!/null|Infinity|NaN/.test(txt), txt);
});

test('mergeSummaries : deux fichiers disjoints s\'additionnent', () => {
    const lines = TRACE_TXT.split('\r\n');
    const A = [lines[0]].concat(lines.slice(1, 27)), B = [lines[0]].concat(lines.slice(27));
    const sa = K.analyzeTrace(K.parseTrace(A.join('\r\n')).rows).summary, sb = K.analyzeTrace(K.parseTrace(B.join('\r\n')).rows).summary;
    const m = K.mergeSummaries([sb, sa]);
    assert.equal(m.files, 2); assert.equal(m.pts, 30);
    assert.equal(m.stops, 1); assert.equal(m.pert200, 1);
    assert.equal(m.tStart, Date.UTC(2025, 2, 14, 9, 15, 0, 120));
});

test('summarizeTube : trace en double ou incluse ignorée ; chevauchement partiel signalé', () => {
    const lines = TRACE_TXT.split('\r\n');
    const sumOf = (ls) => K.analyzeTrace(K.parseTrace(ls.join('\r\n')).rows).summary;
    const full = sumOf(lines);
    // Même fichier déposé deux fois + extrait entièrement inclus : comptes identiques au fichier unique
    const inner = sumOf([lines[0]].concat(lines.slice(5, 20)));
    const t = K.summarizeTube('E01', [full, full, inner], null);
    assert.equal(t.stops, full.stops); assert.equal(t.pert200, full.pert200); assert.equal(t.dupTraces, 2);
    // Chevauchement partiel (09:15:04 → 09:15:21) : conservé mais signalé (constat DATA)
    const A = sumOf([lines[0]].concat(lines.slice(1, 23))), B = sumOf([lines[0]].concat(lines.slice(5)));
    const t2 = K.summarizeTube('E01', [A, B], null);
    assert.ok(t2.overlapSec > 0);
    assert.ok(t2.findings.some(f => f.det === 'DATA'), 'constat DATA attendu');
});

test('priorityScore : décomposition conforme à la formule', avecSeuils(SEUILS_STRICTS, () => {
    const p = K.parseTrace(TRACE_TXT); const a = K.analyzeTrace(p.rows, p.meta);
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H1_TXT)]));
    const F = K.buildFindings(a.summary, H, a.refs);
    const r = K.priorityScore(a.summary, H, F);
    assert.equal(r.breakdown.pert200, 0.5);
    assert.equal(r.breakdown.overrange, 2); assert.equal(r.breakdown.underrange, 1.5); assert.equal(r.breakdown.ffTol, 2);
    const constats = F.reduce((s, x) => s + (x.metro ? (x.sev === 'crit' ? 10 : x.sev === 'warn' ? 3 : 0) : (x.sev === 'crit' ? 4 : x.sev === 'warn' ? 1 : 0)), 0);
    assert.equal(r.breakdown.constats, constats);
    assert.equal(r.score, Math.round((constats + 6) * 10) / 10);
    assert.equal(K.priorityScore(null, null, []).score, 0);
}));

test('fleetFeedFactorOutliers : z-score robuste, < 4 machines -> pas de classement', () => {
    const mk = (n, ff) => ({ tube: 'E' + String(n).padStart(2, '0'), ffMean: ff, hist: { iffLast: 300 } });
    const r = K.fleetFeedFactorOutliers([mk(1, 300), mk(2, 303), mk(3, 297), mk(4, 301.5), mk(5, 298.5), mk(6, 360)]);
    assert.deepEqual(r.outliers.map(o => o.tube), ['E06']);
    assert.equal(K.fleetFeedFactorOutliers([mk(1, 300), mk(2, 330), mk(3, 301)]).outliers.length, 0);
    assert.equal(K.fleetFeedFactorOutliers([mk(1, 300), { tube: 'E02', ffMean: 300, hist: null }]).devs.length, 1);
});

test('[DEFECT] fleetFeedFactorOutliers : MAD = 0 -> un écart de 0,1 % ne doit pas être signalé aberrant', () => {
    const mk = (n, ff) => ({ tube: 'E0' + n, ffMean: ff, hist: { iffLast: 100 } });
    const r = K.fleetFeedFactorOutliers([mk(1, 100), mk(2, 100), mk(3, 100), mk(4, 100.1), mk(5, 104)]);
    assert.ok(!r.outliers.some(o => o.tube === 'E04'), 'z(E04)=' + r.devs[3].z);
});

// =====================================================================
// 8. extractMachineIdFromPath / sortFilesNewestFirst / liste machines
// =====================================================================
test('extractMachineIdFromPath : variantes de nommage spec -> E01', () => {
    for (const d of ['01', '1', 'E01', 'T01', 'L01', 'Tube_01', 'Tube 01', 'e01', 'TUBE-01'])
        assert.equal(K.extractMachineIdFromPath(`${d}/Trace_20250314T091500_LWF.txt`), 'E01', d);
    assert.equal(K.extractMachineIdFromPath('Parc_KTron_Racine/02/Traces/Trace_20250314T080000_LWF.txt'), 'E02');
    assert.equal(K.extractMachineIdFromPath('Parc_KTron_Racine/E28/Histories/History_20250314T080000.txt'), 'E28');
    assert.equal(K.extractMachineIdFromPath('21/Screens/Capture_01.jpg'), 'E21');
    assert.equal(K.extractMachineIdFromPath('16/x.txt'), 'E16');
});

test('extractMachineIdFromPath : 17-20 et 0 rejetés ; nom de fichier seul non pris pour une machine', () => {
    for (const d of ['17', '18', '19', '20', 'E17', 'Tube_20', '0', '00'])
        assert.equal(K.extractMachineIdFromPath(`${d}/a.txt`, null), null, d);
    assert.equal(K.extractMachineIdFromPath('Trace_20250314T091500_LWF.txt', null), null);
    assert.equal(K.extractMachineIdFromPath('History_20250310T061200.txt', null), null);
    assert.equal(K.extractMachineIdFromPath('Racine/Trace_20250314T091500_LWF.txt', 'E05'), 'E05');
});

test('parc = 28 machines : zone 1 = 01-16, zone 2 = 21-32 ; 17-20 et 33 rejetés', () => {
    assert.deepEqual(K.TUBE_NUMBERS, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
    assert.equal(K.MACHINE_IDS.length, 28);
    for (const d of ['29', 'E30', 'Tube_32']) assert.notEqual(K.extractMachineIdFromPath(`${d}/a.txt`, null), null, d);
    for (const d of ['17', 'E20', '33']) assert.equal(K.extractMachineIdFromPath(`${d}/a.txt`, null), null, d);
    assert.equal(K.zoneOf('E16'), 1); assert.equal(K.zoneOf('E21'), 2); assert.equal(K.zoneOf('E32'), 2);
});

test('[DEFECT] extractMachineIdFromPath : dossiers de date (2026/03/E05) ne doivent pas donner E03', () => {
    assert.equal(K.extractMachineIdFromPath('Archives/2026/03/E05/Trace_20260314T091500_LWF.txt', null), 'E05');
});

test('sortFilesNewestFirst : du plus récent au plus ancien, non datés en dernier', () => {
    const l = [{ name: 'History_20250310T061200.txt' }, { name: 'Trace_20250310T060000_LWF.txt' }, { name: 'notes.txt' },
    { name: 'History_20250310T061204_v2.txt' }, { name: 'Trace_20250314T091500_LWF.txt' }, { name: 'Trace_20260102_LWF.txt' }];
    assert.deepEqual(K.sortFilesNewestFirst(l).map(x => x.name), ['Trace_20260102_LWF.txt', 'Trace_20250314T091500_LWF.txt',
        'History_20250310T061204_v2.txt', 'History_20250310T061200.txt', 'Trace_20250310T060000_LWF.txt', 'notes.txt']);
});

test('catchTest : erreur % et verdict', () => {
    const c = K.catchTest(10, 10.08);
    near(c.errPct, 0.8, 1e-9); assert.equal(c.verdict, 'warn');
    assert.equal(K.catchTest(0, 1), null);
});

// =====================================================================
// 9. Robustesse / performance
// =====================================================================
test('perf : trace synthétique 100 000 lignes parse + analyse < 3 s', () => {
    const L = [HDR17.join('\t')]; let nw = 20;
    for (let i = 0; i < 100000; i++) {
        const ph = i % 900; let REFIL = 0, DENA = 1, GRAV = 1;
        if (ph >= 800 && ph < 820) { REFIL = 1; GRAV = 0; nw += 0.5; } else if (ph >= 850 && ph < 880) { DENA = 0; GRAV = 0; } else nw -= 0.01;
        L.push(row(T0 + i * 1000, { nw, REFIL, DENA, GRAV, mf: DENA ? 36 : 0, drv: DENA ? 50 : 0, mdu: REFIL ? '0247' : (DENA ? '0207' : '0006'), pv: ph === 810 ? 250 : 10 }));
    }
    const txt = L.join('\r\n');
    const t0 = Date.now();
    const p = K.parseTrace(txt); const a = K.analyzeTrace(p.rows, p.meta);
    const ms = Date.now() - t0;
    assert.equal(p.rows.length, 100000);
    assert.equal(a.summary.stops, Math.ceil((100000 - 850) / 900)); assert.equal(a.summary.pert200, Math.ceil((100000 - 810) / 900)); assert.equal(a.summary.refils, Math.ceil((100000 - 800) / 900));
    assert.ok(ms < 3000, `${ms} ms`);
});

test('robustesse : lignes corrompues ignorées et comptées', () => {
    const lines = TRACE_TXT.split('\r\n');
    lines.splice(3, 0, 'garbage', '2025-99-99 00:00:00.000\t1\t2\t3\t4\t0207\t5');
    const p = K.parseTrace(lines.join('\r\n'));
    assert.equal(p.rows.length, 30); assert.equal(p.stats.bad, 2);
    assert.ok(K.parseTrace('').error); assert.ok(K.parseTrace('a\tb\tc\nd\te\tf\n1\t2\t3\n4\t5\t6').error);
});

// ---------------------------------------------------------------- suivi dans le temps
const SUIVI_HEAD = 'Date\tSetpoint[kg/h]\tMassflow[kg/h]\tDriveCommand[%]\tMDU1Load[%]\tMDU1Status\tNetWeight[kg]\tAveFeedFactor[kg/h]\tAdaptGain[%]\tPertValue[%]\tAcfDisplVal[%]\tPressureWeight[kg]\tPERT\tREFIL\tGRAV\tDENA\tSALR\tSW: x\tSN: 1\tDEVICE_ID: 1\tTRACE_VER: 1.1';
const p2 = (n) => String(n).padStart(2, '0');
// avant : 'vidange' = 20 s de vis en rotation sans consigne juste avant l'arrêt (fin de vidange),
//         'prod' = 20 s de marche en production juste avant l'arrêt
function traceArret(day, startSec, n, nwFn, avant) {
    const L = [SUIVI_HEAD];
    for (let s = -20; s < 0 && avant; s++) {
        const t = startSec + s, h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), se = t % 60;
        const prod = avant === 'prod';
        L.push([`2025-03-${p2(day)} ${p2(h)}:${p2(m)}:${p2(se)}.000`, prod ? 36 : 0, prod ? 36 : 0, prod ? 50 : 100, 20, '0207', (nwFn(0) + 0.1).toFixed(4), 300, 100, 10, 0, 0, 0, 0, prod ? 1 : 0, prod ? 1 : 0, 0].join('\t'));
    }
    for (let s = 0; s < n; s++) {
        const t = startSec + s, h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), se = t % 60;
        L.push([`2025-03-${p2(day)} ${p2(h)}:${p2(m)}:${p2(se)}.000`, 0, 0, 0, 0, '0007', nwFn(s).toFixed(4), 300, 100, 10, 0, 0, 0, 0, 0, 0, 0].join('\t'));
    }
    return K.analyzeTrace(K.parseTrace(L.join('\n')).rows).summary;
}
const histVidanges = (days) => K.analyzeHistory(K.mergeHistories([K.parseHistory(days.map(d =>
    `2025-03-${p2(d)} 06:32:05\tCommandStatus\t2048\tEMPTY FEEDER\tby HPORT1\n2025-03-${p2(d)} 06:34:40\tStoppedBy\t8\tEmptying\tby System`).join('\n'))]));

test('analyzeHistory : vidanges EMPTY FEEDER (2048) terminées par StoppedBy 8', () => {
    const H = K.analyzeHistory(K.mergeHistories([K.parseHistory(H1_TXT)]));
    assert.equal(H.vidanges.length, 1);
    assert.equal(H.vidanges[0].tEnd - H.vidanges[0].ts, (2 * 60 + 35) * 1000);
});

test('zéro après vidange : résidu, saut entre vidanges, dérive, constats D4', () => {
    const res = [[1, 0.12], [5, 0.15], [10, 0.45]];
    const sums = res.map(([d, r]) => traceArret(d, 6 * 3600 + 34 * 60 + 41, 120, s => r + (s % 2) * 0.001, 'vidange'));
    const H = histVidanges(res.map(x => x[0]));
    const X = K.tubeExtras(sums, H, []);
    assert.deepEqual(X.zero.valid.map(v => Math.round(v.residuKg * 100) / 100), [0.12, 0.15, 0.45]);
    assert.equal(X.zero.jumps.length, 1);
    assert.ok(X.zero.trendKg30d > K.TH.TARE_DRIFT_KG_30D);
    const T = K.summarizeTube('E05', sums, H, []);
    assert.ok(T.findings.some(f => f.det === 'D4' && /instable/.test(f.title)));
    assert.ok(T.findings.some(f => f.det === 'D4' && /dérive/.test(f.title)));
    assert.equal(T.zero.nValid, 3);
    // Poids négatif après vidange : constat critique
    const Tneg = K.summarizeTube('E05', [traceArret(1, 6 * 3600 + 34 * 60 + 41, 120, () => -0.2, 'vidange')], histVidanges([1]), []);
    assert.ok(Tneg.findings.some(f => f.det === 'D4' && f.sev === 'crit' && /négatif/.test(f.title)));
    // Vidange non couverte par une Trace : listée, sans mesure
    const Xv = K.tubeExtras([], histVidanges([2]), []);
    assert.equal(Xv.zero.list.length, 1); assert.equal(Xv.zero.valid.length, 0);
});

test('évolution à l\'arrêt : bruit ×4 entre début et fin de période -> constat D2', avecSeuils(SEUILS_STRICTS, () => {
    const ev = [];
    for (let d = 1; d <= 21; d++) { const sig = d < 8 ? 0.001 : d > 14 ? 0.004 : 0.002; ev.push(traceArret(d, 3600, 400, s => 10 + (s % 2 ? sig : -sig), 'prod')); }
    const E = K.evolution(ev);
    assert.ok(E.spanDays >= 19);
    near(E.sigma.debut, 1, 0.1); near(E.sigma.fin, 4, 0.1);
    assert.ok(K.summarizeTube('E05', ev, null, []).findings.some(f => f.det === 'D2' && /hausse/.test(f.title)));
    // Moins de 7 jours : pas de conclusion
    assert.equal(K.evolution(ev.slice(0, 3)).sigma, null);
}));

test('CatchTests : dernier verdict, constat D3 et synthèse machine', () => {
    const c = [{ ts: 1, date: '10/03', errPct: 0.3 }, { ts: 2, date: '20/03', errPct: 1.4 }];
    const C = K.catchSummary(c);
    assert.equal(C.verdict, 'crit'); assert.equal(C.prev.errPct, 0.3);
    const T = K.summarizeTube('E05', [], null, c);
    assert.ok(T.findings.some(f => f.det === 'D3' && f.sev === 'crit'));
    assert.equal(T.catchTest.errPct, 1.4);
    assert.equal(K.catchSummary([]), null);
    assert.ok(JSON.stringify(K.summarizeTube('E05', [], null, c)).length < 49000);
});

test('refillStats : durée, plein observé, incomplets, retours, montée de poids', () => {
    const r = (ts, dur, a, b, ret, mont) => [ts, dur, a, b, 1, ret, 0, 0, mont];
    const S = { runSec: 7200, refils: 4, refilSec: 100, refills: [r(1, 8, 5, 30, 10, 0), r(2, 10, 6, 30, 12, 0), r(3, 50, 6, 20, -1, 0), r(4, 9, 5, 30, 40, 0.5)] };
    const R = K.refillStats(S);
    assert.equal(R.n, 4); near(R.perH, 2, 1e-9); near(R.pleinKg, 30, 1e-9);
    assert.equal(R.incomplets, 1); assert.equal(R.retourLents, 2); assert.equal(R.montees, 1);
    near(R.durMed, 9.5, 1e-9); assert.equal(R.durMax, 50);
    assert.equal(K.refillStats(null).n, 0);
});

test('precisionStats, drvCentile, pertStats : 2σ, centile, périodicité', () => {
    const P = K.precisionStats({ precN: 4, precSum: 0, precSq: 4 });
    near(P.deuxSigmaPct, 2 * Math.sqrt(4 / 3), 1e-9);
    assert.equal(K.precisionStats({ precN: 0 }).deuxSigmaPct, null);
    const h = new Array(101).fill(0); h[50] = 90; h[95] = 10;
    assert.equal(K.drvCentile({ drvHist: h }, 0.95), 95);
    assert.equal(K.drvCentile({ drvHist: new Array(101).fill(0) }, 0.95), null);
    const L = []; for (let k = 0; k < 8; k++) L.push([k * 240000, 0]); L.push([5000, 1], [7000, 2]);
    const Q = K.pertStats({ pertList: L.sort((a, b) => a[0] - b[0]) });
    assert.equal(Q.isolees, 8); assert.equal(Q.remplissage, 1); assert.equal(Q.apres, 1);
    assert.ok(Q.periodique); near(Q.periodeSec, 240, 1e-6);
});

test('ffTendance, fleetCrossDisturbances, actionPlan', () => {
    const J = 86400000;
    const T = K.ffTendance([{ t: 0, ffMean: 300, avgDrv: 40 }, { t: 5 * J, ffMean: 280, avgDrv: 43 }, { t: 10 * J, ffMean: 255, avgDrv: 47 }]);
    near(T.ffPct, -15, 1e-9); assert.ok(T.drvPct > 0);
    assert.equal(K.ffTendance([{ t: 0, ffMean: 1, avgDrv: 1 }]), null);
    const rA = [], pB = [], pC = [];
    for (let k = 0; k < 10; k++) { rA.push(k * 600000); pB.push(k * 600000 + 3000); pC.push(k * 600000 + 300000); }
    const X = K.fleetCrossDisturbances([
        { tube: 'E13', refillTs: rA, pertTs: [], tStart: 0, tEnd: 6000000 },
        { tube: 'E14', refillTs: [], pertTs: pB, tStart: 0, tEnd: 6000000 },
        { tube: 'E15', refillTs: [], pertTs: pC, tStart: 0, tEnd: 6000000 }]);
    assert.equal(X.length, 1); assert.equal(X[0].source, 'E13'); assert.equal(X[0].cible, 'E14'); assert.equal(X[0].coincidences, 10);
    const plan = K.actionPlan([{ sev: 'warn', det: 'A', action: 'Faire X' }, { sev: 'crit', det: 'B', action: 'faire x' }, { sev: 'warn', det: 'C', action: 'Faire Y' }, { sev: 'ok', det: 'D', action: 'Rien' }]);
    assert.equal(plan.length, 2); assert.equal(plan[0].sev, 'crit'); assert.deepEqual(plan[0].dets, ['A', 'B']);
});

// ---- Régressions de la revue (remplissages)
/** Doseur à remplissages : la trémie descend de 30 à 8 kg puis se remplit en refilSec secondes. */
function traceRempl(o) {
    o = Object.assign({ n: 3600, sp: 360, refilSec: 8, gapAt: -1, gapSec: 3600, debutRempli: false, grav: 1, spPas: 0, pertApres: false }, o);
    const L = [HDR]; let nw = o.debutRempli ? 12 : 30, enRefil = o.debutRempli, t = T0, mf = o.sp, apres = -1;
    for (let k = 0; k < o.n; k++) {
        if (k === o.gapAt) t += o.gapSec * 1000;
        const sp = o.spPas ? (Math.floor(k / o.spPas) % 2 ? o.sp * 1.3 : o.sp) : o.sp;
        mf += (sp - mf) * 0.1;
        if (!enRefil && nw <= 8) enRefil = true;
        let PERT = 0, nwAff = nw;
        if (enRefil) { nw += 22 / o.refilSec; if (nw >= 30) { nw = 30; enRefil = false; apres = k; } }
        else nw -= mf / 3600;
        if (o.debutRempli && k === 2) PERT = 1;
        if (o.pertApres && apres >= 0 && k - apres >= 5 && k - apres <= 6) { PERT = 1; nwAff = nw + 0.4; }
        L.push(row(t, { sp, mf: enRefil ? sp : mf, nw: nwAff, REFIL: enRefil ? 1 : 0, GRAV: enRefil ? 0 : o.grav, PERT }));
        t += 1000;
    }
    return L;
}

test('Revue : remplissage coupé par la fin du fichier ou par un saut, fichier qui commence en remplissage', () => {
    // 1 h, un remplissage toutes les ~220 s : on coupe en plein remplissage
    const base = analyze(traceRempl({})).p.rows;
    const debuts = base.map((r, k) => (k && r.REFIL === 1 && base[k - 1].REFIL === 0 ? k : -1)).filter(k => k > 0);
    let { a } = analyze(traceRempl({ n: debuts[5] + 3 })); // le fichier s'arrête 3 s après le début du 6e remplissage
    assert.equal(a.refills[a.refills.length - 1].enCours, 1);
    assert.equal(a.summary.refills.length, a.refills.length - 1);
    assert.equal(K.refillStats(a.summary).incomplets, 0, 'aucun cycle terminé n\'est incomplet');
    ({ a } = analyze(traceRempl({ gapAt: debuts[3] + 3 }))); // saut d'1 h au milieu du 4e remplissage
    assert.ok(Math.max(...a.summary.refills.map(r => r[1])) <= 10, 'durée sans le saut');
    ({ a } = analyze(traceRempl({ debutRempli: true })));
    assert.equal(a.summary.pertList[0][1], 1, 'perturbation pendant le remplissage initial = arrivée du produit');
});

test('Revue : volumétrique permanent sans R2, consigne qui change sans fausse précision, choc sans R3', () => {
    let { a } = analyze(traceRempl({ grav: 0 }));
    assert.equal(K.refillStats(a.summary).retourMesures, 0);
    assert.ok(!K.buildFindings(a.summary, null, a.refs, {}).some(f => f.det === 'R2'));
    ({ a } = analyze(traceRempl({ n: 7200, spPas: 600 })));
    const P = K.precisionStats(a.summary);
    assert.ok(P.n >= 30 && P.deuxSigmaPct < 0.5, 'précision ' + P.deuxSigmaPct);
    ({ a } = analyze(traceRempl({ pertApres: true })));
    assert.equal(K.refillStats(a.summary).montees, 0);
    assert.ok(!K.buildFindings(a.summary, null, a.refs, {}).some(f => f.det === 'R3'));
});

test('Revue : fusion sans doublon, P9 comparé au hasard, perturbations croisées sur les seules périodes couvertes', () => {
    const { a } = analyze(traceRempl({}));
    const M = K.mergeSummaries([a.summary, JSON.parse(JSON.stringify(a.summary))]);
    assert.equal(M.refills.length, a.summary.refills.length);
    const Q = K.pertStats({ runSec: 3600, refilSec: 0, apresCouvSec: 2400, pertList: [1, 2, 3, 4, 5, 6].map(k => [k * 1e5, 2]).concat([7, 8, 9, 10].map(k => [k * 1e5, 0])) });
    assert.equal(Q.apresSignificatif, false, 'fenêtres « après » qui couvrent 2/3 du temps : 60 % n\'est pas anormal');
    // A : remplissages toutes les 150 s pendant ~16 h, puis un fichier 30 jours plus tard ; B : perturbations au hasard le 1er jour
    const J = 86400000, rA = [];
    for (let k = 0; k < 400; k++) rA.push(T0 + k * 150000);
    rA.push(T0 + 30 * J);
    let faux = 0;
    for (let n = 0; n < 50; n++) {
        const pB = []; for (let k = 0; k < 20; k++) pB.push(T0 + Math.floor(rnd() * 400 * 150000));
        const X = K.fleetCrossDisturbances([
            { tube: 'E01', refillTs: rA, pertTs: [], refillSpans: [[T0, T0 + 400 * 150000], [T0 + 30 * J, T0 + 30 * J + 3600000]], tStart: T0, tEnd: T0 + 30 * J + 3600000 },
            { tube: 'E02', refillTs: [], pertTs: pB.sort((x, y) => x - y), pertSpans: [[T0, T0 + 400 * 150000]], tStart: T0, tEnd: T0 + 400 * 150000 }]);
        if (X.length) faux++;
    }
    assert.equal(faux, 0, faux + ' fausses perturbations croisées sur 50 tirages');
});

test('Revue 2 : P9 avec remplissages fréquents, échantillon réparti, rampe de consigne, rafale de chocs, fin de remplissage pendant un saut', () => {
    // Remplissages toutes les ~80 s et un choc 10 s après chaque fin : P9 doit sortir même si les fenêtres couvrent 80 % du temps
    const L = [HDR]; let nw = 30, enR = false, t = T0, fin = -100;
    for (let k = 0; k < 7200; k++) {
        if (!enR && nw <= 8) enR = true;
        if (enR) { nw += 22 / 6; if (nw >= 30) { nw = 30; enR = false; fin = k; } } else nw -= 1100 / 3600;
        L.push(row(t, { sp: 1100, mf: 1100, nw, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1, PERT: k - fin === 10 ? 1 : 0 })); t += 1000;
    }
    let { a } = analyze(L);
    const Q = K.pertStats(a.summary);
    assert.ok(Q.apresAttendu > 50 && Q.apresSignificatif, `attendu ${Q.apresAttendu}`);
    assert.ok(K.buildFindings(a.summary, null, a.refs, {}).some(f => f.det === 'P9'));
    // Plus de 120 remplissages : les premiers (lents) restent représentés
    const L2 = [HDR]; nw = 30; enR = false; t = T0; let nR = 0, dur = 0;
    for (let k = 0; k < 40000; k++) {
        if (!enR && nw <= 8) { enR = true; nR++; dur = 0; }
        if (enR) { dur++; nw += 22 / (nR <= 150 ? 60 : 8); if (nw >= 30) { nw = 30; enR = false; } } else nw -= 1100 / 3600;
        L2.push(row(t, { sp: 1100, mf: 1100, nw, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1 })); t += 1000;
    }
    ({ a } = analyze(L2));
    assert.ok(a.summary.refills.length <= 120 && K.refillStats(a.summary).n === a.refillsRec.length);
    near(K.refillStats(a.summary).durMed, K.refillStats(Object.assign({}, a.summary, { refills: a.refillsRec })).durMed, 30, 'médiane échantillon / trace complète');
    // Rampe de consigne de 90 s toutes les 10 min, régulation parfaite avec retard : pas de fausse précision
    const L3 = [HDR]; let mf = 360; t = T0;
    for (let k = 0; k < 14400; k++) {
        const ph = k % 1200, sp = ph < 600 ? 360 : ph < 690 ? 360 + 108 * (ph - 600) / 90 : 468;
        mf += (sp - mf) * 0.1;
        L3.push(row(t, { sp, mf, nw: 20 })); t += 1000;
    }
    ({ a } = analyze(L3));
    assert.ok(K.precisionStats(a.summary).deuxSigmaPct < 0.5, 'rampe ' + K.precisionStats(a.summary).deuxSigmaPct);
    // Rafale de chocs à 3 s d'écart dans une seule trace : gardés après fusion
    const S1 = Object.assign({}, a.summary, { pertList: [[100000, 0], [103000, 2], [106000, 0], [109000, 0]] });
    assert.equal(K.mergeSummaries([S1]).pertList.length, 4);
    // Remplissage terminé pendant un saut : la perturbation 10 s après le premier point observé est « après remplissage »
    const L4 = [HDR]; t = T0;
    for (let k = 0; k < 60; k++) { L4.push(row(t, { nw: 20 - k * 0.01 })); t += 1000; }
    for (let k = 0; k < 5; k++) { L4.push(row(t, { nw: 15 + k, REFIL: 1, GRAV: 0 })); t += 1000; }
    t += 300000;
    for (let k = 0; k < 60; k++) { L4.push(row(t, { nw: 30 - k * 0.01, PERT: k === 10 ? 1 : 0 })); t += 1000; }
    ({ a } = analyze(L4));
    assert.equal(a.summary.pertList[0][1], 2);
});

test('Revue 2 : perturbations croisées sur le seul temps de marche (fichier de 24 h, 8 h de production)', () => {
    let faux = 0;
    const J = 86400000, debut = T0 + 6 * 3600000, poste = 8 * 3600000;
    for (let n = 0; n < 60; n++) {
        const rA = [], pB = [];
        for (let x = debut; x < debut + poste;) { x += -Math.log(rnd()) * 180000; if (x < debut + poste) rA.push(x); } // 20 /h
        for (let x = debut; x < debut + poste;) { x += -Math.log(rnd()) * 720000; if (x < debut + poste) pB.push(x); } // 5 /h
        const marche = [[debut, debut + poste]];
        const X = K.fleetCrossDisturbances([
            { tube: 'E01', refillTs: rA, pertTs: [], refillSpans: marche, pertSpans: marche, tStart: T0, tEnd: T0 + J },
            { tube: 'E02', refillTs: [], pertTs: pB, refillSpans: marche, pertSpans: marche, tStart: T0, tEnd: T0 + J }]);
        if (X.length) faux++;
    }
    assert.ok(faux <= 1, faux + ' fausses détections sur 60');
    // Et la synthèse transmet bien les périodes de marche
    const L = [HDR]; let t = T0;
    for (let k = 0; k < 3000; k++) { L.push(row(t, k < 1000 || k >= 2000 ? {} : STOP)); t += 1000; }
    const { a } = analyze(L);
    assert.equal(a.summary.marcheSpans.length, 2);
    const T = K.summarizeTube('E01', [a.summary], null, []);
    assert.equal(T.refillSpans.length, 2);
});

test('Revue 3 : compteurs exacts, médianes pondérées, chevauchement échantillonné, listes croisées complètes', () => {
    // 600 cycles : E01 remplit 20 s toutes les 200 s, E02 a une perturbation 30 s après chaque début de remplissage de E01
    const A = [HDR], B = [HDR]; let t = T0, nw = 30;
    for (let k = 0; k < 600 * 200; k++) {
        const ph = k % 200, enR = ph >= 180;
        nw = enR ? 8 + 22 * (ph - 179) / 20 : 30 - 22 * ph / 180;
        A.push(row(t, { nw, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1 }));
        B.push(row(t, { nw: 20, PERT: ph === 10 && k > 200 ? 1 : 0 }));
        t += 1000;
    }
    const sA = analyze(A).a.summary, sB = analyze(B).a.summary;
    const tA = K.summarizeTube('E01', [sA], null, []), tB = K.summarizeTube('E02', [sB], null, []);
    const X = K.fleetCrossDisturbances([tA, tB].map(x => ({ tube: x.tube, refillTs: x.refillTs, pertTs: x.pertTs, refillSpans: x.refillSpans, pertSpans: x.pertSpans, tStart: x.tStart, tEnd: x.tEnd })));
    assert.ok(X.length === 1 && X[0].partPct >= 90, JSON.stringify(X));
    // Un remplissage sur deux incomplet (240 cycles) : la synthèse machine le voit
    const C = [HDR]; t = T0; nw = 30; let enR = false, nR = 0;
    for (let k = 0; k < 240 * 120; k++) {
        if (!enR && nw <= 8) { enR = true; nR++; }
        if (enR) { nw += 2; if (nw >= (nR % 2 ? 30 : 18)) enR = false; } else nw -= 0.2;
        C.push(row(t, { nw, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1 })); t += 1000;
    }
    const rC = K.summarizeTube('E03', [analyze(C).a.summary], null, []).refill;
    assert.ok(rC.incompletPart > 40 && rC.incompletPart < 60, 'incomplets ' + rC.incompletPart);
    // Médiane pondérée après fusion de synthèses de poids différents (anciennes synthèses sans compteurs exacts)
    const base = { pts: 10, runSec: 36000, refils: 700, refilSec: 0, files: 1 };
    const s1 = Object.assign({}, base, { tStart: 0, tEnd: 1000, refills: Array.from({ length: 120 }, (_, k) => [k, 20, 8, 30, 1, 10, 0, 0, 0, 5]) });
    const s2 = Object.assign({}, base, { tStart: 2000, tEnd: 3000, refills: Array.from({ length: 100 }, (_, k) => [2000 + k, 60, 8, 30, 1, 10, 0, 0, 0]) });
    assert.equal(K.refillStats(K.mergeSummaries([s1, s2])).durMed, 20);
    // Exports qui se chevauchent : les événements du second dans la période du premier sont écartés
    const s3 = Object.assign({}, base, { tStart: 500, tEnd: 1500, refills: Array.from({ length: 50 }, (_, k) => [500 + k * 20, 20, 8, 30, 1, 10, 0, 0, 0, 2]) });
    assert.equal(K.mergeSummaries([s1, s3]).refills.length, 120 + 24); // 500 à 1000 ms inclus : 26 écartés
    // Trace sans aucune marche : n'ajoute aucune période de marche connue
    const D = [HDR]; t = T0 + 5 * 3600000;
    for (let k = 0; k < 3600; k++) { D.push(row(t, STOP)); t += 10000; }
    const T2 = K.summarizeTube('E01', [sA, analyze(D).a.summary], null, []);
    assert.ok(T2.refillSpans.every(x => x[1] <= sA.tEnd + 1000), JSON.stringify(T2.refillSpans.slice(-2)));
});

test('Revue 4 : plein fusionné pour les incomplets, fenêtre de 72 h commune pour les perturbations croisées', () => {
    // Trace A : remplissages jusqu'à 30 kg ; trace B, 3 h plus tard : tous s'arrêtent à 22 kg (73 % du plein)
    const gen = (t0, n, haut) => { const L = [HDR]; let t = t0, nw = haut, enR = false; for (let k = 0; k < n; k++) { if (!enR && nw <= 8) enR = true; if (enR) { nw += 2; if (nw >= haut) { nw = haut; enR = false; } } else nw -= 0.2; L.push(row(t, { nw, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1 })); t += 1000; } return analyze(L).a.summary; };
    const sA = gen(T0, 120 * 91, 30), sB = gen(T0 + 120 * 91 * 1000 + 3 * 3600000, 80 * 144, 22);
    const R = K.summarizeTube('E01', [sA, sB], null, []);
    assert.ok(R.refill.incompletPart > 50, 'incomplets ' + R.refill.incompletPart);
    assert.ok(R.findings.some(f => f.det === 'R1' && /incomplets/.test(f.title)));
    // 72 h : E01 remplit toutes les 200 s ; E02 perturbée 10 s après chaque remplissage pendant 60 h, puis calme 12 h
    const A = [HDR], B = [HDR]; let t = T0;
    for (let k = 0; k < 72 * 720; k++) { // pas de 5 s
        const ph = k % 40, enR = ph >= 36;
        A.push(row(t, { nw: enR ? 8 + 5.5 * (ph - 35) : 30 - 22 * ph / 36, REFIL: enR ? 1 : 0, GRAV: enR ? 0 : 1 }));
        B.push(row(t, { nw: 20, PERT: ph === 38 && k < 60 * 720 ? 1 : 0 }));
        t += 5000;
    }
    const tA = K.summarizeTube('E01', [analyze(A).a.summary], null, []), tB = K.summarizeTube('E02', [analyze(B).a.summary], null, []);
    assert.ok(typeof tA.refillTs === 'string' && JSON.stringify(tA).length < 49000);
    const X = K.fleetCrossDisturbances([tA, tB].map(x => ({ tube: x.tube, refillTs: x.refillTs, pertTs: x.pertTs, refillSpans: x.refillSpans, pertSpans: x.pertSpans, tStart: x.tStart, tEnd: x.tEnd })));
    assert.ok(X.length === 1 && X[0].source === 'E01' && X[0].partPct >= 90, JSON.stringify(X));
    assert.deepEqual(K.decTs(K.encTs([T0, T0 + 200000, T0 + 260000])), [Math.round(T0 / 1000) * 1000, Math.round(T0 / 1000) * 1000 + 200000, Math.round(T0 / 1000) * 1000 + 260000]);
});

test('Revue 5 : plein et incomplets exacts (une trace), histogramme fin et prudent (fusion), micro-trémie', () => {
    const gen = (t0, fins) => { // un remplissage par entrée de fins, départ à 20 % du plus haut
        const haut = Math.max(...fins), L = [HDR]; let t = t0, niv = haut;
        fins.forEach(f => {
            for (let k = 0; k < 60; k++) { L.push(row(t, { nw: niv - (niv - haut * 0.2) * k / 60 })); t += 1000; }
            for (let k = 1; k <= 5; k++) { L.push(row(t, { nw: haut * 0.2 + (f - haut * 0.2) * k / 5, REFIL: 1, GRAV: 0 })); t += 1000; }
            niv = f; // la descente suivante part du niveau atteint
        });
        for (let k = 0; k < 60; k++) { L.push(row(t, { nw: fins[fins.length - 1] - 0.001 * k })); t += 1000; }
        return analyze(L).a.summary;
    };
    let S = gen(T0, [30, 30, 40, 40, 40, 40, 40, 40, 40, 50]);
    let R = K.refillStats(S);
    assert.equal(R.incomplets, S.refillCounts.incomplets); assert.equal(R.pleinKg, S.refillCounts.pleinKg);
    S = gen(T0, [84.8, 84.8, 84.8, 100, 100, 100, 100, 100, 100, 100, 100, 100]);
    assert.equal(K.refillStats(S).incomplets, 3);
    const T = K.summarizeTube('E01', [S, gen(T0 + 86400000, [84.8, 84.8, 84.8, 100, 100, 100, 100, 100, 100, 100, 100, 100])], null, []);
    near(T.refill.incompletPart, 25, 0.01);
    assert.ok(T.findings.some(f => f.det === 'R1' && /incomplets/.test(f.title)));
    S = gen(T0, [0.44, 0.5, 0.5, 0.44, 0.5, 0.5, 0.44, 0.5, 0.5, 0.44, 0.5, 0.5]); // micro-trémie : 0,44 kg = 88 % du plein, complet
    const T2 = K.summarizeTube('E01', [S, gen(T0 + 86400000, [0.44, 0.5, 0.5, 0.44, 0.5, 0.5])], null, []);
    assert.equal(T2.refill.incompletPart, 0);
});

test('Revue 6 : fusion de traces aux pleins différents, ni incomplet perdu ni incomplet inventé', () => {
    // Passe par de vraies traces pour avoir l'histogramme réel
    const gen = (t0, fins) => { const haut = Math.max(...fins), L = [HDR]; let t = t0, niv = haut;
        fins.forEach(f => { for (let k = 0; k < 60; k++) { L.push(row(t, { nw: niv - (niv - 20) * k / 60 })); t += 1000; }
            for (let k = 1; k <= 5; k++) { L.push(row(t, { nw: 20 + (f - 20) * k / 5, REFIL: 1, GRAV: 0 })); t += 1000; } niv = f; });
        for (let k = 0; k < 60; k++) { L.push(row(t, { nw: niv - 0.001 * k })); t += 1000; }
        return analyze(L).a.summary; };
    const rep = (n, v) => Array.from({ length: n }, () => v);
    let M = K.mergeSummaries([gen(T0, [100].concat(rep(9, 99.95))), gen(T0 + 86400000, [85].concat(rep(9, 84.95)))]);
    const inc = K.refillStats(M).incomplets;
    // 9 vrais incomplets (84,95 kg < 85 % de 99,95) ; la case de 85 kg frôle le seuil : +1 toléré (< 0,2 % du plein)
    assert.ok(inc === 9 || inc === 10, 'incomplets réels à 84,95 kg : ' + inc);
    M = K.mergeSummaries([gen(T0, rep(9, 100).concat([42.499])), gen(T0 + 86400000, rep(100, 49.884))]);
    assert.equal(K.refillStats(M).incomplets, 0, '42,499 kg est au-dessus de 85 % de 49,884 kg');
});

test('Horloge du KCM remise à l\'heure en cours de trace : partie d\'avant recalée, constat T1', () => {
    const vieux = Date.UTC(2025, 2, 18, 7, 19, 14, 238), neuf = Date.UTC(2026, 9, 8, 10, 50, 24, 980);
    const L = [HDR];
    for (let k = 0; k < 120; k++) L.push(row(vieux + k * 1000, { nw: 10 - k * 0.01 }));
    for (let k = 0; k < 120; k++) L.push(row(neuf + k * 1000, { nw: 8.8 - k * 0.01 }));
    const { p, a } = analyze(L);
    assert.equal(p.error, null);
    assert.ok(p.meta.horloge && p.meta.horloge.sauts === 1 && p.meta.horloge.jours > 500, JSON.stringify(p.meta.horloge));
    assert.equal(p.meta.horloge.debutBrut.slice(0, 19), '2025-03-18 07:19:14');
    assert.equal(p.rows[119].ts, neuf - (K.TH.GAP_SEC + 1) * 1000, 'dernière ligne d\'avant : juste avant la remise à l\'heure, jonction comptée comme un trou');
    assert.ok(p.meta.horloge.decalageJours > 500);
    assert.equal(p.rows[0].dateStr.slice(0, 10), '2026-10-08', 'dates affichées recalées');
    assert.equal(p.rows[0].timeShort, p.rows[0].dateStr.substr(11, 8));
    assert.ok(p.rows.every((r, i) => !i || r.ts > p.rows[i - 1].ts), 'ordre conservé');
    const S = a.summary;
    assert.equal(S.tStart, neuf - (K.TH.GAP_SEC + 1) * 1000 - 119000);
    assert.equal(S.horlogeSauts, 1);
    assert.ok(K.buildFindings(S, null, {}, {}).some(f => f.det === 'T1' && f.sev === 'warn'));
    // Fusion : les sauts s'additionnent, le plus grand est gardé ; une trace normale n'a pas de T1
    const normal = analyze([HDR].concat(Array.from({ length: 60 }, (_, k) => row(T0 + k * 1000, {})))).a.summary;
    assert.equal(normal.horlogeSauts, 0);
    assert.ok(!K.buildFindings(normal, null, {}, {}).some(f => f.det === 'T1'));
    const M = K.mergeSummaries([S, normal, S]);
    assert.equal(M.horlogeSauts, 2);
    assert.ok(M.horlogeJours > 500);
    // Un arrêt de 4 jours (fichier ouvert, rien écrit) n'est pas un saut d'horloge
    const L2 = [HDR];
    for (let k = 0; k < 30; k++) L2.push(row(T0 + k * 1000, {}));
    for (let k = 0; k < 30; k++) L2.push(row(T0 + 4 * 86400000 + k * 1000, {}));
    assert.equal(analyze(L2).p.meta.horloge, undefined);
});

test('Horloge : arrêt de 31 jours ou fichier concaténé non recalés ; History recalé ; trace isolée écartée des tendances', () => {
    // Arrêt de 31 jours (sous le seuil) : pas de recalage
    const L = [HDR];
    for (let k = 0; k < 30; k++) L.push(row(T0 + k * 1000, {}));
    for (let k = 0; k < 30; k++) L.push(row(T0 + 31 * 86400000 + k * 1000, {}));
    assert.equal(analyze(L).p.meta.horloge, undefined);
    // Fichier non chronologique (concaténation d'exports) : pas de recalage, tri seul
    const vieux = Date.UTC(2025, 2, 18, 7, 19, 14), neuf = Date.UTC(2026, 9, 8, 10, 50, 24);
    const L2 = [HDR];
    for (let k = 0; k < 30; k++) L2.push(row(neuf + k * 1000, {}));
    for (let k = 0; k < 30; k++) L2.push(row(vieux + k * 1000, {}));
    for (let k = 30; k < 60; k++) L2.push(row(neuf + k * 1000, {}));
    const p2 = analyze(L2).p;
    assert.ok(p2.stats.unsorted > 0);
    assert.equal(p2.meta.horloge, undefined);
    assert.equal(p2.rows[0].ts, vieux);
    // History : même recalage
    const fh = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
    const H = K.parseHistory(['HW: X\tSN: 1', fh(vieux) + '\tStartedBy\t1\tDIO\tby DIO', fh(vieux + 60000) + '\tStoppedBy\t5\tStop Input\tby DIO',
        fh(neuf) + '\tStartedBy\t1\tDIO\tby DIO'].join('\n'), 'h');
    assert.ok(H.meta.horloge && H.meta.horloge.sauts === 1, JSON.stringify(H.meta.horloge));
    assert.equal(H.entries[0].time.slice(0, 10), '2026-10-08');
    assert.ok(H.entries[1].ts < neuf && H.entries[1].ts > neuf - 3600000);
    // Machine : trace isolée (fermée avant la remise à l'heure) écartée des tendances, constat info T1
    const tr = (t) => analyze([HDR].concat(Array.from({ length: 60 }, (_, k) => row(t + k * 1000, {})))).a.summary;
    const sums = [tr(vieux), tr(neuf), tr(neuf + 86400000), tr(neuf + 2 * 86400000)];
    const E = K.evolution(sums);
    assert.equal(E.isoles, 1);
    assert.equal(E.files.length, 3);
    const T = K.summarizeTube('E05', sums, null, []);
    assert.ok(T.findings.some(f => f.det === 'T1' && f.sev === 'info' && /ancienne/.test(f.title)), T.findings.map(f => f.det + ' ' + f.title).join(' | '));
    assert.equal(K.evolution(sums.slice(1)).isoles, 0);
});

test('Horloge (revue) : long arrêt réel jamais recalé, remise à l\'heure reconnue malgré un petit recul', () => {
    const fh = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
    const J = 86400000, jan = Date.UTC(2025, 0, 10, 8), nov = Date.UTC(2025, 10, 2, 7);
    // History : machine utilisée de janvier à mars, arrêtée 7 mois, redémarrée (StartedBy) : pas de recalage
    const H1 = K.parseHistory(['HW: X\tSN: 1', fh(jan) + '\tStartedBy\t1\tDIO\tby DIO', fh(jan + 69 * J) + '\tNEW ALARM\t44\tx', fh(jan + 69 * J + 300000) + '\tStoppedBy\t5\tStop Input\tby DIO',
        fh(nov) + '\tStartedBy\t1\tDIO\tby DIO'].join('\n'), 'h1');
    assert.equal(H1.meta.horloge, undefined, 'segment de 69 jours : arrêt réel');
    assert.equal(H1.entries[1].time.slice(0, 10), fh(jan + 69 * J).slice(0, 10));
    // History : segment court mais nouveau démarrage après le silence (coupure de courant) : pas de recalage
    const H2 = K.parseHistory(['HW: X\tSN: 1', fh(jan) + '\tSTART UP (SW: V1.3.1)', fh(jan + 600000) + '\tStartedBy\t1\tDIO\tby DIO', fh(nov) + '\tSTART UP (SW: V1.3.1)'].join('\n'), 'h2');
    assert.equal(H2.meta.horloge, undefined, 'démarrage après le saut');
    // History : démarrage à une date ancienne, 1 h d'événements, puis heure corrigée sans redémarrage : recalé
    const H3 = K.parseHistory(['HW: X\tSN: 1', fh(jan) + '\tSTART UP (SW: V1.3.1)', fh(jan + 3600000) + '\tStartedBy\t1\tDIO\tby DIO', fh(nov) + '\tStoppedBy\t5\tStop Input\tby DIO'].join('\n'), 'h3');
    assert.ok(H3.meta.horloge && H3.meta.horloge.sauts === 1, JSON.stringify(H3.meta.horloge));
    // Trace : 3 jours d'enregistrement puis 200 jours plus tard (fichier resté ouvert) : pas de recalage
    const L = [HDR];
    for (let k = 0; k < 30; k++) L.push(row(jan + k * 3 * J / 30, {}));
    for (let k = 0; k < 30; k++) L.push(row(jan + 203 * J + k * 1000, {}));
    assert.equal(analyze(L).p.meta.horloge, undefined);
    // Trace : vraie remise à l'heure + un recul d'1 s ailleurs (resynchronisation) : recalée quand même
    const vieux = Date.UTC(2025, 2, 18, 7, 19, 14), neuf = Date.UTC(2026, 9, 8, 10, 50, 24);
    const L2 = [HDR];
    for (let k = 0; k < 30; k++) L2.push(row(vieux + k * 1000, {}));
    for (let k = 0; k < 30; k++) L2.push(row(neuf + k * 1000 - (k === 10 ? 2000 : 0), {}));
    const p2 = analyze(L2).p;
    assert.ok(p2.stats.unsorted > 0);
    assert.ok(p2.meta.horloge && p2.meta.horloge.sauts === 1, 'recul de 2 s toléré');
    // Machine : 40 traces de janvier à mars puis 1 trace 7 mois plus tard : rien n'est écarté (long arrêt)
    const tr = (t) => analyze([HDR].concat(Array.from({ length: 60 }, (_, k) => row(t + k * 1000, {})))).a.summary;
    const sums = Array.from({ length: 40 }, (_, k) => tr(jan + k * 2 * J)).concat([tr(jan + 300 * J)]);
    assert.equal(K.evolution(sums).isoles, 0);
    assert.ok(!K.summarizeTube('E05', sums, null, []).findings.some(f => f.det === 'T1'));
});

test('Horloge (revue 2) : journal avec démarrages réels avant la remise à l\'heure, plusieurs sauts dans une trace', () => {
    const fh = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
    const a = Date.UTC(2024, 0, 10, 8), d = Date.UTC(2025, 2, 18, 0), n = Date.UTC(2026, 9, 8, 10);
    const H = K.parseHistory(['HW: X\tSN: 1', fh(a) + '\tSTART UP (SW: V1.3.1)', fh(a + 60000) + '\tStartedBy\t1\tDIO\tby DIO', fh(Date.UTC(2024, 2, 10)) + '\tStoppedBy\t5\tStop Input\tby DIO',
        fh(d) + '\tSTART UP (SW: V1.3.1)', fh(d + 1800000) + '\tStartedBy\t1\tDIO\tby DIO', fh(n) + '\tStoppedBy\t5\tStop Input\tby DIO'].join('\n'), 'h');
    assert.ok(H.meta.horloge && H.meta.horloge.sauts === 1 && H.meta.horloge.lignes === 2, JSON.stringify(H.meta.horloge));
    assert.equal(H.entries[0].time.slice(0, 10), '2024-01-10', 'entrées réelles d\'avant le démarrage inchangées');
    assert.equal(H.entries[2].time.slice(0, 10), '2024-03-10');
    assert.equal(H.entries[3].time.slice(0, 10), '2026-10-08', 'segment du démarrage à la date par défaut recalé');
    assert.equal(H.meta.horloge.debutBrut.slice(0, 10), '2025-03-18');
    // Trace : deux remises à l'heure successives -> les deux parties recalées avant la dernière
    const L = [HDR];
    [Date.UTC(2024, 0, 1), Date.UTC(2025, 0, 1), Date.UTC(2026, 0, 1)].forEach(t0 => { for (let k = 0; k < 20; k++) L.push(row(t0 + k * 1000, {})); });
    const p = analyze(L).p;
    assert.ok(p.meta.horloge && p.meta.horloge.sauts === 2, JSON.stringify(p.meta.horloge));
    assert.ok(p.rows.every((r, i) => !i || r.ts > p.rows[i - 1].ts));
    assert.equal(p.rows[0].dateStr.slice(0, 4), '2025');
    assert.ok(Date.UTC(2026, 0, 1) - p.rows[0].ts < 3600000, 'toutes les parties juste avant la dernière');
    assert.ok(p.meta.horloge.jours < 367, 'plus grand saut brut, pas le cumul : ' + p.meta.horloge.jours);
});

test('Remplissages (revue 2) : trace sans NetWeight fusionnée avec une trace pesée : pas de faux incomplets', () => {
    const H = HDR17.filter(c => c !== 'NetWeight[kg]').concat(['SW: V9.9 Test', 'SN: 1', 'DEVICE_ID: 7', 'TRACE_VER: 1.1']).join('\t');
    const r = (t, o) => row(t, o).split('\t').filter((_, i) => i !== 6).join('\t');
    const LA = [H]; let t = T0;
    for (let b = 0; b < 8; b++) { for (let k = 0; k < 30; k++) { LA.push(r(t, {})); t += 1000; } for (let k = 0; k < 5; k++) { LA.push(r(t, { REFIL: 1, GRAV: 0, mdu: '0247' })); t += 1000; } }
    for (let k = 0; k < 30; k++) { LA.push(r(t, {})); t += 1000; }
    const A = analyze(LA).a.summary;
    const LB = [HDR]; t = T0 + 86400000; let nw = 40;
    for (let b = 0; b < 8; b++) { for (let k = 0; k < 30; k++) { LB.push(row(t, { nw })); t += 1000; nw -= 0.05; } for (let k = 0; k < 5; k++) { LB.push(row(t, { nw, REFIL: 1, GRAV: 0, mdu: '0247' })); t += 1000; nw += 7; } nw = 75; }
    for (let k = 0; k < 30; k++) { LB.push(row(t, { nw })); t += 1000; nw -= 0.05; }
    const B = analyze(LB).a.summary;
    const RB = K.refillStats(B), RM = K.refillStats(K.mergeSummaries([A, B]));
    assert.equal(RM.incomplets, RB.incomplets, JSON.stringify({ RB: RB.incomplets, RM: RM.incomplets }));
    near(RM.departMedKg, RB.departMedKg, 0.01);
    assert.ok(!K.buildFindings(K.mergeSummaries([A, B]), null, {}, {}).some(f => /incomplets/.test(f.title)));
});

test('Remplissages (revue) : sans colonne NetWeight, pas de « sans prise » ni de R4 ; départ à -10 g = 0 %', () => {
    const H = HDR17.filter(c => c !== 'NetWeight[kg]').concat(['SW: V9.9 Test', 'SN: 1', 'DEVICE_ID: 7', 'TRACE_VER: 1.1']).join('\t');
    const r = (t, o) => row(t, o).split('\t').filter((_, i) => i !== 6).join('\t');
    const L = [H];
    let t = T0;
    for (let b = 0; b < 8; b++) { for (let k = 0; k < 30; k++) { L.push(r(t, {})); t += 1000; } for (let k = 0; k < 5; k++) { L.push(r(t, { REFIL: 1, GRAV: 0, mdu: '0247' })); t += 1000; } }
    for (let k = 0; k < 30; k++) { L.push(r(t, {})); t += 1000; }
    const { p, a } = analyze(L);
    assert.equal(p.error, null);
    assert.equal(p.meta.nw, false);
    assert.equal(a.summary.refilsSansPrise, 0);
    assert.equal(a.summary.refils, 8);
    assert.ok(!K.buildFindings(a.summary, null, {}, {}).some(f => f.det === 'R4'));
    near(K.refillStats({ runSec: 0, refills: [[0, 10, -0.01, 20, 1], [0, 10, -0.01, 20, 1], [0, 10, -0.01, 20, 1]] }).departMedPct, 0, 1e-9);
});

test('REFIL qui clignote pendant le remplissage (1 s sur 2) : un seul remplissage', () => {
    const L = [HDR];
    let t = T0, nw = 10;
    const run = (n) => { for (let k = 0; k < n; k++) { L.push(row(t, { nw })); t += 1000; nw -= 0.01; } };
    run(120);
    for (let c = 0; c < 3; c++) {
        for (let k = 0; k < 20; k++) { L.push(row(t, { nw, REFIL: k % 2 === 0 ? 1 : 0, GRAV: 0, mdu: '0247' })); t += 1000; nw += 0.25; }
        run(300);
    }
    const { a } = analyze(L);
    const ok = a.refills.filter(r => !r.sansPrise);
    assert.equal(a.summary.refils, 3, JSON.stringify(a.refills.map(r => r.durSec)));
    assert.equal(ok.length, 3);
    assert.ok(ok.every(r => r.durSec >= 17 && r.durSec <= 21), JSON.stringify(ok.map(r => r.durSec)));
});

test('Demandes de remplissage sans prise de poids : exclues des remplissages, constat R4', () => {
    const L = [HDR];
    let t = T0, nw = 10;
    const run = (n) => { for (let k = 0; k < n; k++) { L.push(row(t, { nw })); t += 1000; nw -= 0.01; } };
    run(60);
    for (let b = 0; b < 8; b++) { L.push(row(t, { nw, REFIL: 1, GRAV: 0, mdu: '0247' })); t += 1000; run(30); }
    // Un vrai remplissage : +5 kg
    for (let k = 0; k < 20; k++) { L.push(row(t, { nw, REFIL: 1, GRAV: 0, mdu: '0247' })); t += 1000; nw += 0.25; }
    run(60);
    const { a } = analyze(L);
    const S = a.summary;
    assert.equal(S.refilsSansPrise, 8, JSON.stringify({ r: S.refils, sp: S.refilsSansPrise }));
    assert.equal(S.refils, 1);
    assert.equal(a.refills.filter(r => r.sansPrise).length, 8);
    assert.ok(K.buildFindings(S, null, {}, {}).some(f => f.det === 'R4'));
    assert.equal(K.refillStats(S).n, 1);    // Départ médian négatif (zéro décalé) : pas de « % du plein » négatif
    assert.equal(K.refillStats({ runSec: 0, refills: [[0, 10, -5.9, 20, 1], [0, 10, -5.9, 21, 1], [0, 10, -5.8, 22, 1]] }).departMedPct, null);
});

// ---------------------------------------------------------------- KGR_BuiltIn et comparaison
const kgrTxt = (ip, extra) => ['KCM Modbus/TCP protocl', 'PLC_CHAN 9600 RTU 8 NO_PARITY 1STOPBIT MSBYTE_FIRST', 'REGMAX 0', 'NODENUM 0',
    'MBTCP ' + ip + ' 255.255.255.0 192.168.0.1', 'HREG',
    '40001 0 2 7 0 0 F:0 Massflow', '40003 0 2 7 0 0 F:0 Setpoint', '40005 0 2 7 0 0 F:0 NetWeight'].concat(extra || [], ['F:0 0 0']).join('\n');
test('KGR : classé avant Trace malgré les noms de registres, analysé', () => {
    assert.equal(K.classifyText('KGR_BuiltIn.txt', kgrTxt('192.168.0.80')), 'kgr');
    assert.equal(K.classifyText('export.txt', kgrTxt('192.168.0.80')), 'kgr');
    const k = K.parseKgr(kgrTxt('192.168.0.80'), 'KGR_BuiltIn.txt');
    assert.ok(k);
    assert.equal(k.mbtcp.ip, '192.168.0.80');
    assert.equal(k.registres.length, 3);
    assert.equal(K.parseKgr('bonjour\nrien', 'x.txt'), null);
});
test('KGR : différences de réglages et de registres', () => {
    const a = K.parseKgr(kgrTxt('192.168.0.80'), 'a'), b = K.parseKgr(kgrTxt('192.168.0.81', ['40007 0 2 7 0 0 F:0 Totalizer']), 'b');
    assert.equal(K.compareKgr(a, a).length, 0);
    const d = K.compareKgr(a, b);
    assert.ok(d.some(x => x.type === 'reglage' && /IP/i.test(x.libelle)), JSON.stringify(d));
    assert.ok(d.some(x => x.type === 'registre'), JSON.stringify(d));
});
test('KGR parc : IP en double et table de registres atypique', () => {
    const c = { E01: K.parseKgr(kgrTxt('10.0.0.1'), 'k'), E02: K.parseKgr(kgrTxt('10.0.0.1'), 'k'), E03: K.parseKgr(kgrTxt('10.0.0.3', ['40007 0 2 7 0 0 F:0 X']), 'k') };
    const r = K.fleetKgrChecks(c);
    assert.deepEqual(r.ipDoublons, [{ ip: '10.0.0.1', machines: ['E01', 'E02'] }]);
    assert.deepEqual(r.atypiques, ['E03']);
    assert.deepEqual(K.fleetKgrChecks({}).ipDoublons, []);
});
test('compareTubes : écarts au-delà du seuil, constats propres, sans données', () => {
    const A = { tube: { health: 'ok', score: 10, gravPct: 95, depErrPct: 0.2, findings: [] } };
    const B = { tube: { health: 'crit', score: 60, gravPct: 70, depErrPct: 0.3, findings: [{ sev: 'crit', det: 'D2', title: 'Bruit' }] } };
    const r = K.compareTubes(A, B);
    const l = (lib) => r.lignes.find(x => x.libelle === lib);
    assert.equal(l('État').alerte, true);
    assert.equal(l('Gravimétrique (% de la marche)').alerte, true);
    assert.equal(l('Bilan masse (%)').alerte, false);
    assert.deepEqual(r.seulB, ['D2']);
    assert.equal(r.kgrA, false);
    const vide = K.compareTubes({}, {});
    assert.equal(vide.ecarts, 0);
});

// ---------------------------------------------------------------- LWF_Settings.json et horloge
const regTxt = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { Value: Array.isArray(v) ? v : [v] }])), null, 4);
const REG0 = { FeederName: 'FDR_TEST', ScaleSpan: '1.000250', TareWeight: '5.250000', IP: '3221225995', InitialFeedFact: '120.5000', MaximumFlow: '500', MinimumFlow: '0.5', DrvCmdHiLimit: '98', MassflowLowLim: '5', MassflowHiLim: '5', RefillEna: '1', RefillLevelMax: '8.5', RefillLevelMin: '2.5', AlmBitMode: ['2', '2', '3'], CalibCorrLimit: '50' };
test('Réglages : reconnus, lus, IP convertie, JSON quelconque refusé', () => {
    assert.equal(K.classifyText('LWF_Settings.json', regTxt(REG0)), 'reglages');
    const r = K.parseReglages(regTxt(REG0), 'LWF_Settings.json');
    assert.equal(r.valeurs.IP, '192.0.2.11');
    assert.deepEqual(r.valeurs.AlmBitMode, ['2', '2', '3']);
    assert.equal(K.parseReglages('{"a":1}'), null);
    assert.equal(K.parseReglages('{"a":{"Value":["1"]'), null); // JSON tronqué
    assert.ok(K.reglagesPrincipaux(r).some(g => g.groupe === 'Remplissage' && g.lignes.some(l => l[2] === 'RefillLevelMin' && l[1] === '2.5 kg')));
});
test('Réglages : différences (valeur numérique identique ignorée, tableaux case par case, importants en tête)', () => {
    const a = K.parseReglages(regTxt(REG0));
    const b = K.parseReglages(regTxt(Object.assign({}, REG0, { ScaleSpan: '1.00025', TareWeight: '9.1', AlmBitMode: ['2', '4', '3', '1'], Nouveau: '7' })));
    const d = K.compareReglages(a, b);
    assert.deepEqual(d.map(x => x.cle), ['TareWeight', 'AlmBitMode', 'AlmBitMode', 'Nouveau']);
    assert.equal(d[0].libelle, 'Tare (TareWeight)');
    assert.equal(d[0].b, '9.1 kg');
    assert.equal(d[3].important, false);
    assert.deepEqual(K.compareReglages(a, K.parseReglages(regTxt(REG0))), []);
});
test('Réglages : contrôles croisés avec les données (tare/trémie, IFF, débit, saturation, remplissage)', () => {
    const r = K.parseReglages(regTxt(Object.assign({}, REG0, { TareWeight: '9.1', RefillLevelMin: '1' })));
    const C = K.controlesReglages(r, { ffMean: 150, spMax: 520, drvP95: 97, prec2s: 6, hist: { tareLast: 5.2, tarePaliers: [{ libelle: 'trémie simple', centre: 5.2, n: 4 }, { libelle: 'trémie double', centre: 9.0, n: 5 }], iffLast: 120.5, calibCorrLast: 60 }, refill: { n: 10, departMedKg: 2.4, pleinKg: 6 } });
    const t = C.map(c => c.sev + ':' + c.titre).join(' | ');
    for (const re of [/info:Tare réglée 9,100 kg : configuration « trémie double »/, /warn:Tare réglée 9,100 kg, dernier tarage du History 5,200/, /warn:Facteur d'alimentation mesuré 150,0/, /warn:Consigne maxi observée 520,0 kg\/h au-dessus/, /warn:DriveCommand P95/, /warn:Précision 2σ 6,00 % au-delà/, /warn:Niveau bas de remplissage à 12 %/, /info:Départ médian observé 2,40 kg/, /info:Plein observé 6,00 kg/, /warn:Dernière correction de calibration 60,0 %/]) assert.ok(re.test(t), re + ' absent de ' + t);
    assert.deepEqual(K.controlesReglages(null, {}), []);
    assert.ok(K.controlesReglages(K.parseReglages(regTxt(REG0)), null).every(c => c.sev === 'ok')); // sans données : rien à signaler
});
test('Réglages parc : IP de KCM et nom de doseur en double ; comparaison de deux machines', () => {
    const a = K.parseReglages(regTxt(REG0)), b = K.parseReglages(regTxt(Object.assign({}, REG0, { MaximumFlow: '400' })));
    const f = K.fleetReglagesChecks({ E01: a, E02: b, E03: K.parseReglages(regTxt(Object.assign({}, REG0, { IP: '3221225996', FeederName: 'AUTRE' }))) });
    assert.deepEqual(f.ipDoublons, [{ valeur: '192.0.2.11', machines: ['E01', 'E02'] }]);
    assert.deepEqual(f.nomDoublons, [{ valeur: 'FDR_TEST', machines: ['E01', 'E02'] }]);
    const c = K.compareTubes({ reglages: a }, { reglages: b });
    assert.equal(c.reglages.length, 1);
    assert.equal(c.reglagesA && c.reglagesB, true);
});
test('Réglages dans le rapport d\'audit et la fiche de vie', () => {
    const r = K.parseReglages(regTxt(REG0));
    const m = K.rapportAudit({ tube: 'E05', health: 'ok', findings: [], plan: [] }, { reglages: r, reglagesChg: [{ ts: Date.UTC(2026, 10, 2, 10, 0), n: 2, libelles: ['Tare (TareWeight)'] }], horloge: { texte: 'en retard de 1 h', ts: Date.now() } });
    const s = m.sections.find(x => x.titre === 'Réglages du doseur (LWF_Settings)');
    assert.ok(s && s.blocs.length >= 2);
    assert.ok(K.rapportHtml(m).includes('Horloge du KCM'));
    const v = K.ficheDeVie(null, [], [], null, [{ ts: Date.UTC(2026, 10, 2), n: 2, libelles: ['Tare'], quoi: 'Réglages du doseur' }]);
    assert.ok(JSON.stringify(v).includes('Réglages du doseur modifiée'));
});
test('Horloge du KCM : à l\'heure, retard d\'une heure confirmé, trace arrêtée non concluante', () => {
    const tPc = Date.UTC(2026, 10, 3, 9, 0, 0), tz = -60; // PC à UTC+1 : 10:00 locale
    const loc = Date.UTC(2026, 10, 3, 10, 0, 0);
    assert.equal(K.decalageHorloge({ dernierTs: loc - 20000, tPc, tzMin: tz }).verdict, 'ok');
    const h = K.decalageHorloge({ dernierTs: loc - 3600000 - 5000, tPc, tzMin: tz, httpDate: 'Tue, 03 Nov 2026 09:00:00 GMT', httpModif: 'Tue, 03 Nov 2026 08:59:58 GMT' });
    assert.equal(h.verdict, 'heure'); assert.equal(h.heures, -1); assert.ok(/en retard de 1 h/.test(h.texte));
    assert.equal(K.decalageHorloge({ dernierTs: loc - 3600000, tPc, tzMin: tz }).verdict, 'inconnu'); // pas de preuve d'écriture en cours
    assert.equal(K.decalageHorloge({ dernierTs: loc - 3600000, tPc, tzMin: tz, httpDate: 'Tue, 03 Nov 2026 09:00:00 GMT', httpModif: 'Tue, 03 Nov 2026 07:00:00 GMT' }).verdict, 'inconnu');
    assert.equal(K.decalageHorloge({ dernierTs: loc + 3600000, tPc, tzMin: tz }).verdict, 'heure'); // en avance : forcément l'horloge
    assert.equal(K.decalageHorloge({ dernierTs: loc + 17 * 60000, tPc, tzMin: tz }).verdict, 'decale');
});

test('Débit ligne : taux recette (arôme ÷ (produit + arôme)) et taux absolu (arôme ÷ produit)', () => {
    const r = K.debitsLigne(6, 6, 'recette');
    assert.ok(Math.abs(r.produit - 94) < 1e-9 && Math.abs(r.total - 100) < 1e-9);
    assert.ok(Math.abs(r.coefConsigne - 6 / 94) < 1e-12); // 6,38 % du poids produit
    const a = K.debitsLigne(6, 6, 'absolu');
    assert.ok(Math.abs(a.produit - 100) < 1e-9 && Math.abs(a.total - 106) < 1e-9 && Math.abs(a.tauxRecettePct - 600 / 106) < 1e-9);
    assert.equal(K.debitsLigne(6, 0, 'recette'), null);
    assert.equal(K.debitsLigne(6, 100, 'recette'), null);
});

test('Faux positifs : fenêtre d\'arrêt avec intervention (σ en kg) écartée du bruit et de la dérive', () => {
    seed = 5; const L = [HDR];
    for (let i = 0; i < 10; i++) L.push(row(T0 + i * 1000, { nw: 10 - i * 0.01 }));
    // à l'arrêt, quelqu'un ajoute 4 kg de produit à la main au milieu de la fenêtre
    for (let i = 10; i < 130; i++) L.push(row(T0 + i * 1000, Object.assign({}, STOP, { nw: 9.9 + (i > 70 ? 4 : 0) + gauss() * 0.001 })));
    const { a } = analyze(L);
    assert.equal(a.summary.stopInterv, 1);
    assert.ok(!Number.isFinite(a.summary.noiseMaxG) || a.summary.noiseMaxG < 5, 'σ=' + a.summary.noiseMaxG);
    assert.ok(!K.buildFindings(a.summary, null, a.refs).some(f => f.det === 'D2'));
});
test('Faux positifs : alarme 16 ancienne = antécédent (À surveiller), récente = Critique ; score amorti', () => {
    const hist = (lignes) => K.analyzeHistory(K.mergeHistories([K.parseHistory(['HW: KCM-III', ...lignes].join('\n'))]));
    const vieux = hist(['2025-01-02 08:00:00\tNEW ALARM\t16\tMDU NO ENCODER', '2025-01-02 08:00:10\tNEW ALARM\t52\tFF TOLERANCE', '2025-01-03 08:00:10\tNEW ALARM\t52\tFF TOLERANCE', '2025-01-04 08:00:10\tNEW ALARM\t52\tFF TOLERANCE',
        '2025-09-01 08:00:00\tStartedBy\t5\tStart Input\tby System', '2025-09-01 09:00:00\tStoppedBy\t5\tStop Input\tby System']);
    let F = K.buildFindings(null, vieux);
    assert.equal(F.find(f => f.det === 'H16').sev, 'warn');
    assert.ok(/dont 0 sur les 30 derniers jours/.test(F.find(f => f.det === 'H16').title));
    assert.equal(F.find(f => f.det === 'D3' && /52/.test(f.title)).sev, 'warn');
    const recent = hist(['2025-08-20 08:00:00\tNEW ALARM\t16\tMDU NO ENCODER', '2025-09-01 08:00:00\tStartedBy\t5\tStart Input\tby System']);
    F = K.buildFindings(null, recent);
    assert.equal(F.find(f => f.det === 'H16').sev, 'crit');
    assert.ok(K.priorityScore(null, vieux, []).breakdown.ffTol < 1); // 3 alarmes 52 anciennes : 3 × 0,1 × 2 = 0,6
});

test('Seuils du site : bornes, retour aux valeurs par défaut, signature', () => {
    const D = K.seuilsDefaut();
    assert.equal(D.NOISE_G, 100); assert.equal(D.NOISE_CRIT_G, 1000); assert.equal(D.R2_WARN, 0.97); assert.equal(D.R2_MIN, 0.9);
    assert.equal(D.HIST_RECENT_DAYS, 30); assert.equal(D.MIN_PROD_H, 1); assert.equal(D.DRV_LOW_WARN, 3);
    assert.equal(K.seuilsSignature(), '');
    const r = K.appliquerSeuils({ NOISE_G: 50, R2_MIN: 7, INCONNU: 3, MIN_PROD_H: 'x' });
    assert.deepEqual(r, { NOISE_G: 50 });
    assert.equal(K.seuilsActuels().NOISE_G, 50); assert.equal(K.seuilsActuels().R2_MIN, 0.9);
    assert.equal(K.seuilsSignature(), 'NOISE_G=50');
    K.appliquerSeuils({ HIST_RECENT_DAYS: 90 });
    assert.equal(K.seuilsActuels().NOISE_G, 100, 'chaque application repart des valeurs par défaut');
    K.appliquerSeuils({});
    assert.equal(K.seuilsSignature(), '');
});

test('Non représentatif : moins de 1 h de marche -> état « none », score 0 ; aucune marche -> C1 seul', () => {
    const S = { pts: 500, runSec: 1800 };
    assert.equal(K.healthOf([{ sev: 'crit', det: 'D2' }], S, null), 'none');
    assert.equal(K.priorityScore(S, null, [{ sev: 'crit', det: 'D2' }]).score, 0);
    assert.equal(K.healthOf([{ sev: 'crit', det: 'D2' }], { pts: 500, runSec: 7200 }, null), 'crit');
    K.appliquerSeuils({ MIN_PROD_H: 0.25 });
    assert.equal(K.healthOf([{ sev: 'crit', det: 'D2' }], S, null), 'crit');
    K.appliquerSeuils({});
});

test('Écart à la médiane du parc : machine atypique signalée, parc homogène ou < 5 machines ignoré', () => {
    const mk = (n, noise, r2) => ({ tube: 'E0' + n, health: 'ok', noiseMaxG: noise, r2Min: r2 });
    const P = [mk(1, 40, 0.995), mk(2, 45, 0.994), mk(3, 38, 0.996), mk(4, 50, 0.993), mk(5, 42, 0.995), mk(6, 400, 0.991)];
    const r = K.ecartsParc(P);
    assert.deepEqual(Object.keys(r.parMachine), ['E06']);
    assert.equal(r.parMachine.E06[0].libelle, 'Bruit à l\'arrêt σ max');
    assert.ok(r.indicateurs.some(i => i.libelle === 'R² min' && i.n === 6));
    assert.equal(Object.keys(K.ecartsParc(P.slice(0, 4).concat([mk(6, 400, 0.9)])).parMachine).length, 1);
    assert.equal(Object.keys(K.ecartsParc(P.slice(0, 4)).parMachine).length, 0, 'moins de 5 machines');
    // R² 0,991 au milieu de 0,995 : écart minime, pas atypique (dispersion plancher 5 %)
    assert.ok(!(r.parMachine.E06 || []).some(a => a.libelle === 'R² min'));
    // Machine non représentative exclue du calcul
    assert.equal(K.ecartsParc(P.map(t => t.tube === 'E06' ? Object.assign({}, t, { health: 'none' }) : t)).parMachine.E06, undefined);
});

test('Réglages du parc : valeur commune, machine déréglée, paramètres propres à chaque doseur ignorés', () => {
    const mk = (o) => K.parseReglages(JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { Value: Array.isArray(v) ? v.map(String) : [String(v)] }]))), 'LWF_Settings.json');
    const base = (i, o) => mk(Object.assign({ FeederName: 'D' + i, IP: 3232235776 + i, MassflowFiltLen: 8, ControlType: '1', TareWeight: 6 + i / 10, AlmBitMode: [0, 1, 1] }, o || {}));
    const regs = { E01: base(1), E02: base(2), E03: base(3, { MassflowFiltLen: 32 }), E04: base(4, { AlmBitMode: [0, 1, 0] }), E05: base(5, { ControlType: '1.0' }) };
    const r = K.ecartsReglagesParc(regs);
    assert.equal(r.n, 5);
    assert.deepEqual(Object.keys(r.parMachine).sort(), ['E03', 'E04']);
    assert.equal(r.parMachine.E03[0].cle, 'MassflowFiltLen'); assert.equal(String(r.parMachine.E03[0].majorite), '8');
    assert.equal(r.parMachine.E04[0].cle, 'AlmBitMode[2]');
    assert.ok(!r.ecarts.some(e => /TareWeight|FeederName|^IP/.test(e.cle)), 'tare propre à chaque doseur, nom et IP exclus');
    assert.ok(r.specifiques >= 1);
    assert.equal(Object.keys(K.ecartsReglagesParc({ E01: regs.E01, E03: regs.E03 }).parMachine).length, 0, 'moins de 3 machines');
});

test('Synthèse du parc : sections, classement, plan global regroupé, constats par occurrence, réglages', () => {
    const mk = (id, health, score, findings, plan) => ({ tube: id, health, score, runH: 5, gravPct: 96, findings, plan, hist: { a53: 1, a54: 0, a52: 0, a61: 0, a16: 0, a49: 0, calibs: 1, calibFails: 0 }, refill: { perH: 4, durMed: 9 } });
    const parc = [
        mk('E01', 'crit', 20, [{ sev: 'crit', det: 'D1', title: 'R² min 0,85 : frottement', metro: true }, { sev: 'crit', det: 'D1', title: 'CalibCorr bas', metro: true }], [{ action: 'Contrôler la mécanique', sev: 'crit', dets: ['D1'] }]),
        mk('E02', 'warn', 5, [{ sev: 'warn', det: 'D1', title: 'R² min 0,95 : à surveiller', metro: true }], [{ action: 'Contrôler la mécanique', sev: 'warn', dets: ['D1'] }]),
        mk('E03', 'ok', 0, [{ sev: 'ok', det: 'OK', title: 'RAS' }], [])
    ];
    const mkR = (o) => K.parseReglages(JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { Value: [String(v)] }]))), 'x.json');
    const m = K.rapportParc(parc, { regs: { E01: mkR({ AdaptGain: 50 }), E02: mkR({ AdaptGain: 50 }), E03: mkR({ AdaptGain: 20 }) }, genereLe: Date.UTC(2026, 11, 3, 10) });
    assert.equal(m.machine, 'PARC'); assert.ok(m.parc);
    const sec = (t) => m.sections.find(s => s.titre === t);
    ['Synthèse du parc', 'Classement des priorités', 'Priorités métrologie', 'Plan d\'intervention global', 'Constats par occurrence', 'Dosage par machine', 'Remplissages et régulation',
        'Métrologie balance (D1 à D5)', 'Dérives et évolutions', 'Perturbations', 'Alarmes et calibrations (History)', 'Configurations KCM', 'Écarts à la médiane du parc', 'Couverture des données', 'Méthode et seuils']
        .forEach(t => assert.ok(sec(t), 'section ' + t));
    const cl = sec('Classement des priorités').blocs[0];
    assert.deepEqual(cl.lignes.map(l => l[1]), ['E01', 'E02', 'E03']);
    assert.equal(cl.lignes[0][4], 'D1', 'codes sans doublon');
    const plan = sec('Plan d\'intervention global').blocs[1];
    assert.equal(plan.lignes.length, 1); assert.equal(plan.lignes[0][3], 'E01'); assert.equal(plan.lignes[0][4], 'E02');
    const occ = sec('Constats par occurrence').blocs[1];
    assert.equal(occ.lignes[0][0], 'D1'); assert.equal(occ.lignes[0][2], '2 sur 3');
    assert.ok(/E03/.test(JSON.stringify(sec('Configurations KCM').blocs)), 'machine déréglée signalée');
    assert.ok(/E03/.test(m.resume));
    assert.ok(K.rapportHtml(m).includes('Synthèse du parc K-Tron'));
});

// ---------------------------------------------------------------- rapport
let fail = 0;
for (const r of results) {
    if (r.ok) console.log('  ok   ' + r.name);
    else { fail++; console.log('  FAIL ' + r.name + '\n       ' + String(r.err && r.err.message).split('\n').filter(Boolean).slice(0, 4).join(' | ')); }
}
console.log(`\n${results.length - fail}/${results.length} tests OK, ${fail} échec(s)` + (fail ? ' (voir [DEFECT])' : ''));
process.exitCode = fail ? 1 : 0;
