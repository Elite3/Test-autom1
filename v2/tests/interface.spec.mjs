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

// Hors ligne : navigation sur les données préchargées, saisies en file, synchronisation au retour, conflit.
const h = await page('bureau');
await h.waitForSelector('#liste .rangee-ligne');
await h.click('#liste >> text=Station d\'épuration Lyon-Sud');
await h.waitForSelector('.bandeau');
await h.evaluate(() => window.AP2_DEMO.reseau(true));
await h.waitForSelector('#statut:has-text("Hors ligne")');
await h.click('nav#nav >> text=Affaires');
await h.click('#liste >> text=Usine d\'eau potable');
await h.waitForSelector('h1:has-text("Usine d\'eau potable")');          // affaire jamais ouverte : vient du préchargement
await h.click('nav#nav >> text=Affaires');
await h.click('#liste >> text=Station d\'épuration Lyon-Sud');
await h.click('#modifier');
await h.fill('#ch-site', 'Saint-Fons (hors ligne)');
await h.click('.modale >> text=Enregistrer');
await h.waitForSelector('.bandeau >> text=En attente de synchronisation');
await h.click('#ajout-projet');
await h.fill('#ch-nom', 'Supervision');
await h.click('.modale >> text=Ajouter');
await h.waitForSelector('.choix:has-text("Supervision")');
await h.click('nav#nav >> text=Affaires');
await h.click('#nouvelle');
await h.fill('#ch-code', '25-200');
await h.fill('#ch-nom', 'Créée sans réseau');
await h.click('.modale >> text=Créer');
await h.waitForSelector('h1:has-text("Créée sans réseau")');
await h.waitForSelector('#statut:has-text("3 en attente")');
await shot(h, '7-hors-ligne');
assert.equal(await h.evaluate(() => { try { Affaires_.lire({ code: '25-200' }); return 'existe'; } catch (e) { return 'absente'; } }), 'absente');
await h.evaluate(() => window.AP2_DEMO.reseau(false));
await h.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
const serveur = await h.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }); return { site: a.site, projets: a.projets.map(p => p.nom), cree: Affaires_.lire({ code: '25-200' }).nom }; });
assert.equal(serveur.site, 'Saint-Fons (hors ligne)');
assert.ok(serveur.projets.includes('Supervision'));
assert.equal(serveur.cree, 'Créée sans réseau');
// Conflit : modification hors ligne pendant qu'un collègue modifie la même affaire sur le serveur
await h.click('nav#nav >> text=Affaires');
await h.click('#liste >> text=Station d\'épuration Lyon-Sud');
await h.waitForSelector('.bandeau');
await h.evaluate(() => window.AP2_DEMO.reseau(true));
await h.click('#modifier');
await h.fill('#ch-description', 'Ma version depuis le chantier');
await h.click('.modale >> text=Enregistrer');
await h.evaluate(() => window.AP2_DEMO.collegue('24-117'));
await h.evaluate(() => window.AP2_DEMO.reseau(false));
await h.waitForSelector('#statut:has-text("1 conflit")', { timeout: 10000 });
await h.click('#statut');
await h.waitForSelector('.modale >> text=Réappliquer sur la version actuelle');
await shot(h, '8-conflit');
await h.click('.modale >> text=Réappliquer sur la version actuelle');
await h.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
assert.equal(await h.evaluate(() => Affaires_.lire({ code: '24-117' }).description), 'Ma version depuis le chantier');
assert.equal(await h.evaluate(() => Affaires_.journal({ code: '24-117' })[0].quoi), 'Modification : description');
const journal = await h.evaluate(() => Affaires_.journal({ code: '24-117' }).map(e => e.par));
assert.ok(journal.includes('collegue@exemple.fr'));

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
