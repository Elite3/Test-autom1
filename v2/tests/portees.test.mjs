// Garde-fou : deux déclarations « function nom » dans la même portée se masquent sans erreur (la dernière gagne).
// Cas réel : interventions.js avait deux « oublier » ; la restauration refusée appelait celle de la demande du Suivi
// (images laissées sur l'appareil, demande effacée). Portée estimée par l'indentation (style du dépôt : 2 espaces).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const racine = new URL('..', import.meta.url).pathname;
function fichiers(d) {
  return readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? fichiers(p) : p.endsWith('.js') ? [p] : []; });
}
export function doublons(source) {
  const lignes = source.split('\n'), vues = new Map(), trouves = [];
  lignes.forEach((l, i) => {
    const m = /^(\s*)function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(l);
    if (!m) return;
    const n = m[1].length;
    let j = i - 1;
    while (j >= 0 && !(/\bfunction\b|=>/.test(lignes[j]) && (/^\s*/.exec(lignes[j])[0].length < n))) j--;
    const cle = j + ':' + m[2];
    if (vues.has(cle)) trouves.push(m[2] + ' (lignes ' + (vues.get(cle) + 1) + ' et ' + (i + 1) + ')');
    else vues.set(cle, i);
  });
  return trouves;
}

test('détecteur : deux « function oublier » dans la même vue sont signalées, pas dans deux vues', () => {
  assert.deepEqual(doublons('function vue() {\n  function oublier(a) {}\n  function oublier(b) {}\n}'), ['oublier (lignes 2 et 3)']);
  assert.deepEqual(doublons('function a() {\n  function peindre() {}\n}\nfunction b() {\n  function peindre() {}\n}'), []);
});

test('aucune fonction déclarée deux fois dans la même portée (app et partage)', () => {
  const f = [...fichiers(join(racine, 'app')), ...fichiers(join(racine, 'partage'))];
  const erreurs = f.flatMap(p => doublons(readFileSync(p, 'utf8')).map(d => p.slice(racine.length) + ' : ' + d));
  assert.deepEqual(erreurs, []);
});
