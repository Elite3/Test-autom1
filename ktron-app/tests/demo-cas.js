/**
 * tests/demo-cas.js - Chaque cas de démonstration déclenche bien le constat qu'il illustre, et seulement lui
 * pour les machines saines. Exécute le générateur de démo et le moteur dans Node (sans navigateur).
 *   node tests/demo-cas.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const KCM = require('../app/js/ktron-core.js');
const ctx = vm.createContext({ console, Math, Date, KCM });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'demo.js'), 'utf8') + '\nthis.DEMO_PARC = DEMO_PARC;', ctx);
const { fichiers, catches, cas } = ctx.DEMO_PARC.construire();

const parTube = {};
for (const f of fichiers) {
  const t = (parTube[f.tube] = parTube[f.tube] || { traces: [], hist: [] });
  if (f.kind === 'trace') { const p = KCM.parseTrace(f.texte, f.name); t.traces.push(KCM.analyzeTrace(p.rows, p.meta).summary); }
  else t.hist.push(KCM.parseHistory(f.texte, f.name));
}
const resumes = {};
for (const id of Object.keys(parTube)) {
  const t = parTube[id];
  const H = t.hist.length ? KCM.analyzeHistory(KCM.mergeHistories(t.hist).entries || KCM.mergeHistories(t.hist)) : null;
  resumes[id] = KCM.summarizeTube(id, t.traces, H, catches[id] || []);
}
const croises = KCM.fleetCrossDisturbances(Object.values(resumes).map(r => ({ tube: r.tube, refillTs: r.refillTs, pertTs: r.pertTs, refillSpans: r.refillSpans, pertSpans: r.pertSpans, tStart: r.tStart, tEnd: r.tEnd })));

// Constat attendu par cas (code détecteur) ; machines saines : aucun constat crit/warn
const ATTENDU = { E01: [], E02: [], E05: [], E09: [], E21: [], E24: [], E03: ['D1'], E07: ['D2'], E10: ['D2'], E12: ['D4'], E15: ['D5'], E22: ['D3'],
  E25: ['P2'], E27: ['P1'], E28: ['P3', 'R1', 'R2'], E04: ['R1'], E06: ['R3', 'R2', 'P5'], E08: ['P7'], E11: ['P6', 'P8'], E13: [], E16: ['P5', 'P9'] };
// Codes qui ne doivent PAS apparaître (nouveaux détecteurs) sur les cas existants : faux positifs
const NOUVEAUX = ['R1', 'R2', 'R3', 'P5', 'P6', 'P7', 'P8', 'P9'];
let ko = 0;
const check = (nom, ok, d) => { if (!ok) ko++; console.log((ok ? '  PASS ' : '  FAIL ') + nom + (!ok && d !== undefined ? '  -> ' + JSON.stringify(d) : '')); };
for (const id of Object.keys(resumes).sort()) {
  const r = resumes[id];
  const actifs = r.findings.filter(f => f.sev === 'crit' || f.sev === 'warn' || (f.sev === 'info' && f.det === 'P8'));
  const codes = [...new Set(actifs.map(f => f.det))];
  const att = ATTENDU[id];
  console.log(`${id} ${cas[id]}\n     -> ${actifs.map(f => f.sev + ' ' + f.det + ' ' + f.title).join('\n        ') || 'aucun constat'}`);
  if (!att) continue;
  att.forEach(c => check(`${id} déclenche ${c}`, codes.includes(c), codes));
  const intrus = codes.filter(c => NOUVEAUX.includes(c) && !att.includes(c));
  check(`${id} : pas de faux positif des nouveaux détecteurs`, intrus.length === 0, intrus);
  if (!att.length) check(`${id} saine : aucun constat`, codes.length === 0, codes);
}
console.log('Perturbations croisées :', JSON.stringify(croises.map(c => `${c.source}→${c.cible} ${c.coincidences}/${c.pertCible} (×${c.ratio.toFixed(1)})`)));
check('Perturbations croisées : E13 → E14 détectée', croises.some(c => c.source === 'E13' && c.cible === 'E14'), croises);
check('Perturbations croisées : aucune autre paire', croises.every(c => c.source === 'E13' && c.cible === 'E14'), croises);
console.log(ko ? `\n${ko} échec(s)` : '\nTous les cas de démonstration sont conformes.');
process.exit(ko ? 1 : 0);
