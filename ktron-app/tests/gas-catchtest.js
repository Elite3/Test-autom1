/**
 * CatchTests côté serveur (Code.gs dans la simulation Apps Script) :
 * enregistrement, relecture dans l'index du parc, validation des entrées.
 *   node tests/gas-catchtest.js
 */
const assert = require('node:assert/strict');
const { createGasEnv } = require('./gas-mock');
const env = createGasEnv();
let ok = 0, ko = 0;
const check = (nom, fn) => { try { fn(); ok++; console.log('  PASS ' + nom); } catch (e) { ko++; console.log('  FAIL ' + nom + ' -> ' + e.message); } };

env.call('initFleetFolders', []);
const l1 = env.call('saveCatchTest', [{ tube: 'E07', refKg: 10, kcmKg: 10.08, dureeMin: 5, note: 'produit A' }]);
const l2 = env.call('saveCatchTest', [{ tube: '7', refKg: 12.5, kcmKg: 12.3 }]);
check('écart calculé côté serveur (+0,8 %)', () => assert.ok(Math.abs(l1[0].errPct - 0.8) < 1e-9));
check('machine normalisée (7 -> E07) et liste cumulée', () => assert.equal(l2.length, 2));
check('durée vide acceptée, note conservée', () => { assert.equal(l2[1].dureeMin, null); assert.equal(l1[0].note, 'produit A'); });
const idx = env.call('getFleetIndexFromDrive', []);
check('CatchTests relus dans l\'index du parc (_catchTests)', () => assert.equal(idx._catchTests.E07.length, 2));
check('ordre chronologique', () => assert.ok(idx._catchTests.E07[0].ts <= idx._catchTests.E07[1].ts));
for (const [nom, c] of [['machine inexistante (E19)', { tube: 'E19', refKg: 1, kcmKg: 1 }], ['masse étalon nulle', { tube: 'E07', refKg: 0, kcmKg: 1 }], ['masse non numérique', { tube: 'E07', refKg: 'x', kcmKg: 1 }]]) {
    check('refus : ' + nom, () => assert.throws(() => env.call('saveCatchTest', [c])));
}
console.log(`\n${ok}/${ok + ko} checks passed`);
process.exit(ko ? 1 : 0);
