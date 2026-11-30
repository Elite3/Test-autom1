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
await p.waitForSelector('tbody tr.cliquable');
assert.equal(await p.locator('tbody tr.cliquable').count(), 3);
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
await p.waitForSelector('.ligne:has-text("Automatisme")');
await p.click('#modifier');
await p.fill('#ch-site', 'Bourg-en-Bresse');
await p.click('text=Enregistrer');
await p.waitForSelector('dd:has-text("Bourg-en-Bresse")');
assert.equal((await p.textContent('dd.mono')).trim(), '3');
await p.click('#voir-journal');
await p.waitForSelector('#journal tbody tr');
assert.equal(await p.locator('#journal tbody tr').count(), 3);
await shot(p, '2-fiche');
// Filtre et tri de la liste
await p.click('nav#nav >> text=Affaires');
await p.waitForSelector('tbody tr.cliquable');
await p.fill('#filtre-affaires', 'givors');
assert.equal(await p.locator('tbody tr.cliquable').count(), 1);
// Apparence : préréglage, appliqué sur <html>
await p.click('#btn-apparence');
await p.click('text=Pupitre à l\'ancienne');
assert.equal(await p.getAttribute('html', 'data-s'), 'classique');
await p.click('.opt[data-k="c"][data-v="cockpit"]');
assert.equal(await p.getAttribute('html', 'data-c'), 'cockpit');
await shot(p, '3-apparence');
await p.click('[data-fermer]');
await p.fill('#filtre-affaires', '');
await shot(p, '4-liste-cockpit-classique');
// Page inconnue
await p.goto(p.url().replace(/#.*$/, '') + '#nimporte');
await p.waitForSelector('text=Page inconnue');

// Terrain sur téléphone : apparence par défaut du terrain
const t = await page('terrain', 390);
await t.waitForSelector('tbody tr.cliquable');
assert.equal(await t.getAttribute('html', 'data-c'), 'cockpit');
assert.equal(await t.getAttribute('html', 'data-d'), 'tactile');
assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390);
await shot(t, '5-terrain-mobile');

await b.close();
assert.deepEqual(erreurs, []);
console.log('✓ parcours d\'interface bureau + terrain');
