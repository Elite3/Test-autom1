// Mesure la taille JSON des synthèses (cache Sheet) et la taille de l'index renvoyé
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const m = html.match(/<script id="ktron-core">([\s\S]*?)<\/script>/);
const sandbox = { module: { exports: {} }, console, TextDecoder };
vm.runInNewContext(m[1], sandbox);
const KCM = sandbox.module.exports.KCM || sandbox.module.exports || sandbox.KCM;
const dec = (f) => { const b = fs.readFileSync(path.join(__dirname, '../samples', f)); return KCM.decodeBytes ? KCM.decodeBytes(new Uint8Array(b)) : b.toString('latin1'); };
const t = KCM.parseTrace(dec('Trace_20250314T091500_LWF.txt'), 'Trace_20250314T091500_LWF.txt');
const an = KCM.analyzeTrace(t.rows, t.meta);
const sj = JSON.stringify(an.summary);
console.log('trace rows', t.rows.length, 'summary JSON chars', sj.length);
const h = KCM.parseHistory(dec('History_20250310T061200.txt'), 'History_20250310T061200.txt');
const ha = KCM.analyzeHistory(KCM.mergeHistories([h]));
const ts = KCM.summarizeTube('E01', [an.summary], ha);
console.log('tube summary JSON chars', JSON.stringify(ts).length);
console.log('est. getFleetIndexFromDrive _cache for 24 machines x 200 traces:', ((sj.length * 24 * 200) / 1e6).toFixed(1), 'MB');
