import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';
import { construireCible, construireDemo, PORTEE_DECLENCHEURS } from '../outils/construire.mjs';
import { environnement, fichiersServeur } from './faux-gas.mjs';

const sha = t => createHash('sha256').update(t, 'utf8').digest('hex');

for (const cible of ['bureau', 'terrain']) {
  test(`construction ${cible} : manifeste exact, fichiers déposés identiques`, () => {
    const r = construireCible(cible);
    const m = JSON.parse(readFileSync(path.join(r.dossierApp, 'manifest.json'), 'utf8'));
    assert.equal(m.cible, cible);
    const deposes = readdirSync(r.dossierApp).filter(f => f !== 'manifest.json').sort();
    assert.deepEqual(deposes, Object.keys(m.fichiers).sort());
    for (const f of deposes) assert.equal(sha(readFileSync(path.join(r.dossierApp, f), 'utf8')), m.fichiers[f], f);
    for (const n of [m.coquille, ...m.noyau.css, ...m.noyau.js]) assert.ok(m.fichiers[n], n);
    for (const d of m.domaines) for (const n of [...d.fichiers.js, ...d.fichiers.css]) assert.ok(m.fichiers[n], n);
    assert.ok(readdirSync(r.dossierServeur).includes('Cible.gs'));
    // règles partagées : le même fichier côté serveur (Partage_*.gs) et dans le noyau du navigateur
    for (const p of ['chantier', 'interventions', 'essais', 'journee']) {
      assert.ok(readdirSync(r.dossierServeur).includes('Partage_' + p + '.gs'), 'Partage_' + p + '.gs');
      assert.ok(m.noyau.js.some(n => n.includes(p + '.js')), p + '.js dans le noyau');
    }
    // ESSAIS_ juste après INTERVENTIONS_ ; Ma journée : JOURNEE_ après les règles qu'elle lit (CHANTIER_, INTERVENTIONS_,
    // ESSAIS_), noyau/journee.js juste avant app.js
    const js = m.noyau.js, ou = n => js.findIndex(x => x.endsWith(n));
    assert.ok(ou('partage__essais.js') === ou('partage__interventions.js') + 1 && ou('partage__interventions.js') > ou('partage__chantier.js'), 'partage/essais.js juste après interventions.js');
    assert.equal(ou('partage__journee.js'), ou('partage__essais.js') + 1, 'partage/journee.js juste après essais.js');
    assert.ok(ou('partage__essais.js') < ou('noyau__magasin.js'), 'ESSAIS_ chargé avant le magasin qui le déclare');
    assert.match(readFileSync(path.join(r.dossierServeur, 'Partage_essais.gs'), 'utf8'), /^\/\*[\s\S]*?\*\/\nvar ESSAIS_ = \(function \(\) \{/, 'Partage_essais.gs : une déclaration, rien d\'exécuté au chargement');
    assert.equal(ou('noyau__journee.js'), ou('noyau__app.js') - 1, 'noyau/journee.js juste avant app.js');
    assert.match(readFileSync(path.join(r.dossierServeur, 'Partage_journee.gs'), 'utf8'), /^\/\*[\s\S]*?\*\/\nvar JOURNEE_ = \(function \(\) \{/, 'Partage_journee.gs : une déclaration, rien d\'exécuté au chargement');
    for (const g of ['DocProjet.gs', 'Interventions.gs', 'Essais.gs']) assert.ok(readdirSync(r.dossierServeur).includes(g), g);
    assert.match(readFileSync(path.join(r.dossierServeur, 'Cible.gs'), 'utf8'), new RegExp(`id: '${cible}'`));
  });
}

test('le serveur sert la coquille construite (version déposée sur le faux Drive)', () => {
  const r = construireCible('bureau');
  const env = environnement(fichiersServeur('bureau'));
  env.ctx.INSTALLER();
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const v = racine.getFoldersByName('_app').next().getFoldersByName('bureau').next().createFolder('v' + r.manifeste.version);
  for (const f of readdirSync(r.dossierApp)) v.createFile(f, readFileSync(path.join(r.dossierApp, f), 'utf8'));
  assert.match(env.ctx.ACTIVER_DERNIERE_VERSION(), new RegExp(r.manifeste.version.replace(/\./g, '\\.')));
  const html = env.ctx.doGet().contenu;
  assert.doesNotMatch(html, /\/\*@(NOYAU_CSS|NOYAU_JS|AMORCE)@\*\//);
  assert.match(html, /AP2\.domaine|AP2\.rpc/);
  assert.match(html, /"domaines":\[\{"id":"affaires"/);
});

test('apparence : mêmes valeurs côté serveur (Apparence.gs) et interface (apparence.js), et une règle CSS par valeur', () => {
  const env = environnement(fichiersServeur('bureau'));
  const serveur = JSON.parse(JSON.stringify(env.ctx.AXES_APPARENCE_));
  const ctx = { AP2: { ui: { esc: s => s } }, document: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../app/noyau/apparence.js', import.meta.url), 'utf8'), ctx);
  const client = {};
  for (const [k, a] of Object.entries(JSON.parse(JSON.stringify(ctx.window.AP2.AXES_APPARENCE)))) client[k] = a.v.map(v => v[0]);
  assert.deepEqual(client, serveur);
  const css = ['couleurs', 'skins', 'polices'].map(f => readFileSync(new URL(`../app/ui/${f}.css`, import.meta.url), 'utf8')).join('\n');
  for (const k of ['c', 's', 'p']) for (const v of serveur[k]) assert.match(css, new RegExp(`:root\\[data-${k}=${v}\\]`), `${k}=${v}`);
  for (const v of serveur.d.filter(v => v !== 'confort')) assert.match(css, new RegExp(`:root\\[data-d=${v}\\]`), `d=${v}`);
});

test('aucun domaine ne contient de couleur en dur (tout passe par les jetons)', () => {
  const base = new URL('../app/domaines/', import.meta.url).pathname;
  for (const d of readdirSync(base)) for (const f of readdirSync(base + d).filter(f => /\.(js|css)$/.test(f))) {
    const t = readFileSync(base + d + '/' + f, 'utf8');
    assert.doesNotMatch(t, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, `${d}/${f} : couleur en dur`);
  }
});

test('manifestes : la portée des déclencheurs (script.scriptapp) dans celui de Terrain seulement ; Bureau inchangé', () => {
  assert.equal(PORTEE_DECLENCHEURS, 'https://www.googleapis.com/auth/script.scriptapp');
  const source = JSON.parse(readFileSync(new URL('../serveur/commun/appsscript.json', import.meta.url), 'utf8'));
  assert.ok(!source.oauthScopes.includes(PORTEE_DECLENCHEURS), 'le manifeste commun ne la demande pas');
  const man = (c) => JSON.parse(readFileSync(path.join(construireCible(c).dossierServeur, 'appsscript.json'), 'utf8'));
  const terrain = man('terrain'), bureau = man('bureau');
  assert.deepEqual(terrain.oauthScopes, [...source.oauthScopes, PORTEE_DECLENCHEURS]);
  assert.deepEqual(bureau, source, 'Bureau : manifeste commun tel quel');
  assert.deepEqual({ ...terrain, oauthScopes: source.oauthScopes }, source, 'Terrain : rien d\'autre ne change');
  // la cible qui porte la feuille du matin est celle dont Cible.gs dit journee: true
  for (const [c, v] of [['terrain', true], ['bureau', false]]) assert.equal(environnement(fichiersServeur(c)).ctx.CIBLE_.journee, v, c);
});

test('démo : le code serveur est collé tel quel, même avec « $\' » (expression régulière de partage/essais.js)', async () => {
  const sortie = await construireDemo('bureau', path.join(mkdtempSync(path.join(os.tmpdir(), 'ap2-demo-')), 'bureau.html'));
  const html = readFileSync(sortie, 'utf8');
  const ligne = readFileSync(new URL('../partage/essais.js', import.meta.url), 'utf8').split('\n').find(l => l.includes("{1,160}$'"));
  assert.ok(ligne, 'la ligne témoin existe dans partage/essais.js');
  assert.ok(html.includes(ligne), 'la ligne au « $\' » est intacte dans la démo');
  // chaque script de la page se compile (un « $\' » interprété par String.replace y recollait la fin de la page)
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length >= 2);
  for (const s of scripts) assert.doesNotThrow(() => new vm.Script(s), s.slice(0, 80));
});
