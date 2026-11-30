// Parcours d'interface sur la démo construite (vrai code serveur + faux Drive). Lancer après construire.mjs.
//   node v2/tests/interface.spec.mjs [dossierCaptures]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'dev');
const captures = process.argv[2];
const b = await chromium.launch();
const erreurs = [];
async function page(cible, largeur = 1280) {
  const p = await b.newPage({ viewport: { width: largeur, height: 860 } });
  p.on('pageerror', e => erreurs.push(cible + ' : ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) erreurs.push(cible + ' console : ' + m.text()); });
  await p.goto('file://' + path.join(dist, cible + '.html'));
  return p;
}
const shot = async (p, n) => { if (captures) await p.screenshot({ path: path.join(captures, n + '.png'), fullPage: true }); };

// Bureau : liste, création, fiche, projet, modification, journal
const p = await page('bureau');
await p.waitForSelector('#liste .rangee-ligne');
assert.equal(await p.locator('#liste .rangee-ligne').count(), 3);
await shot(p, '1-liste');
await p.click('#nouvelle');
await p.click('text=Créer');
await p.waitForSelector('.message-erreur:not([hidden])');
assert.match(await p.textContent('.message-erreur'), /Code d'affaire invalide/);
await p.fill('#ch-code', '25-100');
await p.fill('#ch-nom', 'Station de pompage Nord');
await p.fill('#ch-client', 'SIE Nord');
await p.click('text=Créer');
await p.waitForSelector('h1:has-text("Station de pompage Nord")');
assert.match(await p.textContent('#fil'), /Affaires.*25-100/);
await p.click('#ajout-projet');
await p.fill('#ch-nom', 'Automatisme');
await p.fill('#ch-lot', 'Lot 1');
await p.click('.modale >> text=Ajouter');
await p.waitForSelector('.choix:has-text("Automatisme")');
await p.click('#modifier');
await p.fill('#ch-site', 'Bourg-en-Bresse');
await p.click('text=Enregistrer');
await p.waitForSelector('h1:has-text("Bourg-en-Bresse")');
assert.match(await p.textContent('.bandeau .meta'), /Révision 3/);
await p.waitForSelector('#journal .rangee:nth-child(3)');
assert.equal(await p.locator('#journal .rangee').count(), 3);
assert.match(await p.textContent('#contexte'), /25-100/);
await shot(p, '2-fiche');
// Filtre et tri de la liste
await p.click('nav#nav >> text=Affaires');
await p.waitForSelector('#liste .rangee-ligne');
await p.fill('#filtre-affaires', 'GIVORS');
assert.equal(await p.locator('#liste .rangee-ligne').count(), 1);
await p.fill('#filtre-affaires', '');
await p.evaluate(() => document.activeElement.blur());
await p.keyboard.press('/');
assert.equal(await p.evaluate(() => document.activeElement.id), 'filtre-affaires');
assert.equal(await p.inputValue('#filtre-affaires'), '');
// Apparence : préréglage, appliqué sur <html>
await p.click('#btn-apparence');
await p.click('.tiroir >> text=Pupitre à l\'ancienne');
assert.equal(await p.getAttribute('html', 'data-s'), 'classique');
await p.click('.opt[data-k="c"][data-v="cockpit"]');
assert.equal(await p.getAttribute('html', 'data-c'), 'cockpit');
await shot(p, '3-apparence');
await p.click('[data-fermer]');
await shot(p, '4-liste-cockpit-classique');
await p.click('#btn-apparence');
await p.click('.tiroir [data-preset="1"]');
assert.equal(await p.getAttribute('html', 'data-c'), 'signal');
await p.click('[data-fermer]');
await shot(p, '4b-liste-signal');
// Page inconnue
await p.goto(p.url().replace(/#.*$/, '') + '#nimporte');
await p.waitForSelector('text=Page inconnue');

// Terrain sur téléphone : apparence par défaut du terrain
const t = await page('terrain', 390);
await t.waitForSelector('#liste .rangee-ligne');
assert.equal(await t.getAttribute('html', 'data-c'), 'cockpit');
assert.equal(await t.getAttribute('html', 'data-d'), 'tactile');
assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390);
await shot(t, '5-terrain-mobile');
await t.click('#btn-menu');
await t.waitForSelector('.lateral.ouvert');
assert.ok(await t.isVisible('.lateral.ouvert >> text=Affaires'));
await t.waitForFunction(() => document.querySelector('.lateral').getBoundingClientRect().x >= 0, null, { timeout: 2000 });
await shot(t, '6-terrain-menu');
await t.click('#voile-menu', { position: { x: 370, y: 400 } });
assert.equal(await t.locator('.lateral.ouvert').count(), 0);

await b.close();
assert.deepEqual(erreurs, []);
console.log('✓ parcours d\'interface bureau + terrain');
