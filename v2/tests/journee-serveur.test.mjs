// « 🖨 Ma journée », serveur (tranche J2) : route journee.etat, en lecture seule, d'après le document Drive commun
// « AutoPilot v2/Feuilles de route/journee.json » (critique C1, C2, C14 ; v19 apiJournee).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { environnement, fichiersServeur } from './faux-gas.mjs';

const j = (o) => JSON.parse(JSON.stringify(o));
/** Serveur installé ; ScriptApp lève s'il est seulement lu (aucune route ne doit l'appeler, C2). */
function installe(cible = 'terrain') {
  const env = environnement(fichiersServeur(cible));
  env.ctx.INSTALLER();
  env.scriptApp = 0;
  Object.defineProperty(env.ctx, 'ScriptApp', { configurable: true, get() { env.scriptApp++; throw new Error('ScriptApp appelé par une route'); } });
  return env;
}
const appel = (env, d, a, x) => j(env.ctx.rpc({ d, a, x }));
const racine = (env) => env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
/** Pose le document commun (comme la préparation du matin, tranche J3). */
function poser(env, doc) {
  const r = racine(env);
  const d = r.getFoldersByName('Feuilles de route').hasNext() ? r.getFoldersByName('Feuilles de route').next() : r.createFolder('Feuilles de route');
  const f = d.getFilesByName('journee.json');
  const texte = JSON.stringify(Object.assign({ format: 'autopilot2-journee', version: 1, rev: 1 }, doc));
  if (f.hasNext()) f.next().setContent(texte); else d.createFile('journee.json', texte, 'application/json');
}
const aujDe = (env) => env.ctx.Affaires_.jourParis_(new Date());
const veille = (auj) => { const d = new Date(auj + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const INSTALLATION = { cible: 'terrain', par: 'damien@exemple.fr', le: '2026-11-30T05:00:00.000Z' };

test('journee.etat sans dossier ni document : pas activée, aucun PDF, aucune erreur', () => {
  const env = installe();
  const r = appel(env, 'journee', 'etat', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.r, { auj: aujDe(env), installee: false, cible: '', aujourdhui: null, erreur: '' });
  // dossier présent, fichier absent : pareil
  racine(env).createFolder('Feuilles de route');
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj: aujDe(env), installee: false, cible: '', aujourdhui: null, erreur: '' });
  assert.equal(env.scriptApp, 0, 'jamais ScriptApp');
});

test('journee.etat avec le PDF du jour : lien, heure, complet ou INCOMPLET', () => {
  const env = installe();
  const auj = aujDe(env);
  poser(env, { installation: INSTALLATION, erreur: null, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:12', cree: auj + 'T05:12:00.000Z', projets: 3, lignes: 12 } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: { url: 'https://drive.google.com/file/d/f1', heure: '06:12', incomplete: false }, erreur: '' });
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:12', lecturesEnEchec: 2 } });
  assert.equal(appel(env, 'journee', 'etat', {}).r.aujourdhui.incomplete, true);
  // une adresse qui n'est pas en https:// n'est jamais proposée (v19)
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'javascript:alert(1)', auj, heure: '06:12' } });
  assert.equal(appel(env, 'journee', 'etat', {}).r.aujourdhui, null);
  assert.equal(env.scriptApp, 0);
});

test('journee.etat : le PDF d\'hier n\'est pas « ce matin » ; seule l\'erreur du jour est rendue', () => {
  const env = installe();
  const auj = aujDe(env), hier = veille(auj);
  poser(env, { installation: INSTALLATION, dernier: { id: 'f0', url: 'https://drive.google.com/file/d/f0', auj: hier, heure: '06:05' }, erreur: { auj: hier, heure: '06:01', message: 'Drive injoignable' } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: null, erreur: '' }, 'PDF et erreur d\'hier ignorés');
  poser(env, { installation: INSTALLATION, dernier: { id: 'f0', url: 'https://drive.google.com/file/d/f0', auj: hier, heure: '06:05' }, erreur: { auj, heure: '06:01', message: 'Conversion refusée' } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: null, erreur: 'Conversion refusée' });
  // sans installation : « pas activée », même si une feuille a été préparée à la main
  poser(env, { installation: null, dernier: { id: 'f2', url: 'https://drive.google.com/file/d/f2', auj, heure: '09:40' } });
  const r = appel(env, 'journee', 'etat', {}).r;
  assert.equal(r.installee, false);
  assert.equal(r.aujourdhui.heure, '09:40');
  assert.equal(env.scriptApp, 0);
});

test('journee.etat : le droit « lecture » suffit, sans rôle refusé ; même réponse depuis Bureau et Terrain', () => {
  const env = installe('bureau');
  const auj = aujDe(env);
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:30' } });
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'lecteur@exemple.fr';
  const r = appel(env, 'journee', 'etat', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.r.installee, true, 'Bureau lit l\'installation faite dans Terrain (document commun)');
  assert.equal(r.r.cible, 'terrain');
  assert.equal(r.r.aujourdhui.heure, '06:30');
  env.etat.email = 'inconnu@exemple.fr';
  assert.equal(appel(env, 'journee', 'etat', {}).code, 'ACCES');
  assert.equal(env.scriptApp, 0);
});

test('aucune route du domaine journee n\'écrit (lecture seule)', () => {
  const env = installe();
  poser(env, { installation: INSTALLATION });
  const avant = JSON.stringify(racine(env).getFoldersByName('Feuilles de route').next().fichiers.map(f => [f.nom, f.contenu]));
  appel(env, 'journee', 'etat', {});
  const d = racine(env).getFoldersByName('Feuilles de route').next();
  assert.equal(JSON.stringify(d.fichiers.map(f => [f.nom, f.contenu])), avant);
  assert.deepEqual(Object.keys(env.ctx.Journee_.routes()), ['etat']);
  assert.equal(env.ctx.Journee_.routes().etat.droit, 'lecture');
});
