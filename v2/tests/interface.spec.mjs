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
async function page(cible, largeur = 1280, hash = 'affaires') {
  const p = await b.newPage({ viewport: { width: largeur, height: 860 } });
  p.on('pageerror', e => { erreurs.push(cible + ' : ' + e.message); console.error('✗ ' + cible + ' : ' + e.message); });
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) erreurs.push(cible + ' console : ' + m.text()); });
  await p.goto('file://' + path.join(dist, cible + '.html') + (hash ? '#' + hash : ''));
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

// Cockpit (page d'accueil) et Suivi chantier
const k = await page('bureau', 1400, '');
await k.waitForSelector('#rub-retard .rangee');
assert.match(await k.textContent('#fil'), /Cockpit/);
assert.match(await k.textContent('#chiffres'), /2 en retard/);
assert.match(await k.textContent('#forcages'), /%I0\.4/);
await k.waitForSelector('#agenda .rangee');
await k.waitForSelector('#mails .rangee');
await shot(k, '9-cockpit');
// Fait sur une action en retard
await k.click('#rub-retard .rangee:has-text("armoire AR-01") [data-geste="fait"]');
await k.waitForSelector('#chiffres:has-text("1 en retard")');
// Reporter à demain
await k.click('#rub-retard .rangee:has-text("P-301.DF") [data-geste="reporter"]');
await k.click('.modale button:text-is("Demain")');
await k.waitForSelector('#chiffres:has-text("0 en retard")');
assert.match(await k.textContent('#rub-demain'), /P-301\.DF.*reportée 1×/s);
// Saisie rapide avec @responsable et #date du jour
const ajd = await k.evaluate(() => { const d = new Date(); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); });
await k.selectOption('#sr-projet', { label: '24-117 · Lot 2 · Traitement eaux' });
await k.fill('#sr-texte', 'Contrôler les borniers X12 @Paul #' + ajd);
assert.match(await k.textContent('#sr-apercu'), /Action · @Paul · échéance/);
await k.click('.saisie-rapide >> text=Ajouter');
await k.waitForSelector('#rub-aujourdhui:has-text("Contrôler les borniers X12")');
// Rattacher le rendez-vous suggéré (titre qui cite 24-117)
await k.click('#agenda [data-sug]:not([data-sug="-1"])');
await k.click('.modale button:text-is("Rattacher")');
await k.waitForSelector('#agenda >> text=rattaché à 24-117');
// Rattacher un mail
await k.click('#mails .rangee:has-text("Planning des essais") [data-mail]');
await k.selectOption('#ch-projet', { label: '24-117 · Lot 2 · Traitement eaux' });
await k.click('.modale button:text-is("Rattacher")');
await k.waitForSelector('#mails .rangee:has-text("Planning des essais") >> text=Rattaché');
// Lever le forçage
await k.click('#forcages >> text=Lever');
await k.click('.modale button:text-is("Lever")');
await k.waitForSelector('#chiffres:has-text("0 forçage actif")');
const srv = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  return { borniers: c.actions.some(x => x.texte === 'Contrôler les borniers X12' && x.responsable === 'Paul'), rdv: c.rdv.length, mails: c.mails.length, leve: !!c.forcages[0].leve };
});
assert.deepEqual(srv, { borniers: true, rdv: 1, mails: 1, leve: true });
// Suivi chantier : Saisie → Suivi → CR (déroulé v19), ouvert depuis le Cockpit
await k.click('#rub-aujourdhui .rangee:has-text("Contrôler les borniers") a[href^="#chantier/"]');
await k.waitForSelector('#choix-chantier');
assert.match((await k.$eval('#choix-chantier', s => s.selectedOptions[0].textContent)), /Traitement eaux/);
await k.waitForSelector('[data-onglet="suivi"][aria-selected="true"]');   // « Ouvrir » du Cockpit mène au Suivi
assert.match(await k.textContent('.carte-action:has-text("Contrôler les borniers")'), /nouveau/, 'aucun CR émis : tout est nouveau');
// Fil de notes (v19) : 💬 ouvre le fil sous la carte, curseur dans le champ ; « ↳ répondre » ; on enchaîne sans recliquer
await k.click('.carte-action:has-text("Contrôler les borniers") [data-notes]');
await k.waitForFunction(() => document.activeElement && document.activeElement.closest('.saisie-note:not([data-reponse-a])'));
await k.keyboard.type('Borniers X12 vérifiés à 50 %');
await k.keyboard.press('Enter');
await k.waitForSelector('.carte-action:has-text("Contrôler les borniers") .fil-notes >> text=Borniers X12 vérifiés à 50 %');
await k.click('.carte-action:has-text("Contrôler les borniers") [data-repondre]');
await k.waitForFunction(() => document.activeElement && document.activeElement.closest('.saisie-note[data-reponse-a]'));
await k.keyboard.type('Reste le bornier X13');
await k.keyboard.press('Enter');
await k.waitForSelector('.carte-action:has-text("Contrôler les borniers") .fil-notes .reponse >> text=Reste le bornier X13');
await k.waitForFunction(() => document.activeElement && document.activeElement.closest('.saisie-note[data-reponse-a]'));
assert.equal(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); const n = c.actions.find(x => x.texte === 'Contrôler les borniers X12').notes; return n[1].reponseA === n[0].id; }), true);
await shot(k, '9b-fil-notes');
// Photos (v19) : 🖼️ sur la carte → réduite en JPEG, rangée dans Drive ; légende ; visionneuse ; hors ligne puis envoi
const image = await k.screenshot({ clip: { x: 0, y: 0, width: 640, height: 420 } });   // une vraie image PNG
const photoSur = async (texte, nom) => {
  const [choix] = await Promise.all([k.waitForEvent('filechooser'), k.click(`.carte-action:has-text("${texte}") [data-photo-prendre="galerie"]`)]);
  await choix.setFiles({ name: nom, mimeType: 'image/png', buffer: image });
};
await photoSur('Contrôler les borniers', 'tgbt.png');
await k.waitForSelector('.carte-action:has-text("Contrôler les borniers") .vignette img[src^="data:image/jpeg"]');
const ph1 = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  const p = c.actions.find(x => x.texte === 'Contrôler les borniers X12').photos[0];
  return { id: p.id, fichier: !!p.fichier, type: DriveApp.getFileById(p.fichier).getMimeType() };
});
assert.deepEqual({ fichier: ph1.fichier, type: ph1.type }, { fichier: true, type: 'image/jpeg' }, 'PNG réduit et converti en JPEG, déposé dans Drive');
await k.fill('.carte-action:has-text("Contrôler les borniers") [data-legende]', 'TGBT avant reprise');
await k.press('.carte-action:has-text("Contrôler les borniers") [data-legende]', 'Tab');
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.actions.find(x => x.texte === 'Contrôler les borniers X12').photos[0].legende === 'TGBT avant reprise'; });
await k.click('.carte-action:has-text("Contrôler les borniers") .vignette .voir');
await k.waitForSelector('.visionneuse img');
await k.click('.visionneuse');
assert.equal(await k.locator('.visionneuse').count(), 0);
await k.evaluate(() => window.AP2_DEMO.reseau(true));
await photoSur('Valider l\'échelle LT-101', 'lt101.png');
await k.waitForSelector('.carte-action:has-text("Valider l\'échelle LT-101") .vignette >> text=à envoyer');
await k.waitForSelector('.carte-action:has-text("Valider l\'échelle LT-101") .vignette img[src^="data:image/jpeg"]');   // affichée depuis l'appareil
await k.waitForSelector('#statut:has-text("1 en attente")');
await shot(k, '10a-photos-hors-ligne');
await k.evaluate(() => window.AP2_DEMO.reseau(false));
await k.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); const p = c.actions.find(x => /LT-101/.test(x.texte)).photos[0]; return p && !!p.fichier; });
assert.equal(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.actions.find(x => /LT-101/.test(x.texte)).photos[0].id; }).then(id => /^pho-op-/.test(id) || /^pho-/.test(id)), true);
// Suppression d'une photo (confirmation, corbeille Drive)
await k.click('.carte-action:has-text("Valider l\'échelle LT-101") .vignette .retirer');
await k.click('.modale button:text-is("Supprimer")');
await k.waitForFunction(() => !document.querySelector('.carte-action[data-carte-el] .vignette') || ![...document.querySelectorAll('.carte-action')].some(c => /LT-101/.test(c.textContent) && c.querySelector('.vignette')));
assert.equal(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.actions.find(x => /LT-101/.test(x.texte)).photos.length; }), 0);
// Photo ratée prise puis supprimée hors ligne : son envoi est annulé sur place, rien ne part au serveur
const sansVignetteLT = () => ![...document.querySelectorAll('.carte-action')].some(c => /LT-101/.test(c.textContent) && c.querySelector('.vignette'));
await k.evaluate(() => window.AP2_DEMO.reseau(true));
await photoSur('Valider l\'échelle LT-101', 'ratee.png');
await k.waitForSelector('.carte-action:has-text("Valider l\'échelle LT-101") .vignette >> text=à envoyer');
await k.click('.carte-action:has-text("Valider l\'échelle LT-101") .vignette .retirer');
await k.click('.modale button:text-is("Supprimer")');
await k.waitForFunction(sansVignetteLT);
assert.equal(await k.evaluate(() => AP2.magasin.file().length), 0, 'ni envoi, ni suppression en file');
await k.evaluate(() => window.AP2_DEMO.reseau(false));
await k.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
// Photo refusée par le serveur : gardée sur l'appareil ; l'abandon demande confirmation ; « Réessayer » la renvoie
await k.evaluate(() => { const vrai = window.AP2_FAUX_SERVEUR; window.AP2_REFUS = true; window.AP2_FAUX_SERVEUR = r => (window.AP2_REFUS && r.a === 'envoyerPhoto' ? { ok: false, code: 'SAISIE', message: 'Refus de test.' } : vrai(r)); });
await photoSur('Valider l\'échelle LT-101', 'refusee.png');
await k.waitForSelector('#statut:has-text("1 modification refusée")', { timeout: 10000 });
assert.match(await k.textContent('body'), /La photo reste sur cet appareil/);
await k.click('#statut');
await k.click('.modale button:text-is("Abandonner (effacer la photo)")');
await k.waitForSelector('.modale header:text-is("Effacer cette photo ?")');
await k.click('.modale button:text-is("Garder la photo")');
assert.equal(await k.evaluate(() => AP2.magasin.file().filter(o => o.etat === 'refusee').length), 1, 'photo toujours là après « Garder la photo »');
await k.evaluate(() => { window.AP2_REFUS = false; });
await k.click('.modale button:text-is("Réessayer")');
await k.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); const p = c.actions.find(x => /LT-101/.test(x.texte)).photos[0]; return p && !!p.fichier; });
await k.click('.carte-action:has-text("Valider l\'échelle LT-101") .vignette .retirer');
await k.click('.modale button:text-is("Supprimer")');
await k.waitForFunction(sansVignetteLT);
// Saisie hors ligne, puis case « Terminée » dans le Suivi
await k.evaluate(() => window.AP2_DEMO.reseau(true));
await k.click('[data-onglet="saisie"]');
await k.fill('#saisie-texte', 'Photo du tableau TGBT @Thomas');
await k.press('#saisie-texte', 'Enter');
await k.waitForSelector('.groupe:has-text("Ajouté cette session") >> text=Photo du tableau TGBT');
await k.click('[data-onglet="suivi"]');
await k.waitForSelector('.carte-action:has-text("Photo du tableau TGBT") >> text=en attente de synchronisation');
await k.check('.carte-action:has-text("Photo du tableau TGBT") input[data-fait]');
await k.waitForSelector('#statut:has-text("2 en attente")');
await shot(k, '10-chantier-hors-ligne');
await k.evaluate(() => window.AP2_DEMO.reseau(false));
await k.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
assert.equal(await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  const x = c.actions.find(z => z.texte === 'Photo du tableau TGBT');
  return x && x.statut;
}), 'termine', 'action créée hors ligne puis terminée hors ligne : même id côté serveur');
// CR : présents, génération du CR n°1, PDF déposé, le rouge disparaît
await k.click('[data-onglet="cr"]');
await k.fill('#ch-presents', 'Damien, Thomas, M. Martin');
await k.press('#ch-presents', 'Tab');
await k.waitForSelector('.apercu-cr >> text=Damien, Thomas, M. Martin');
// Photos dans le CR : ligne pleine largeur sous l'action, légende, taille Compact / Normal / Grand
await k.waitForSelector('.apercu-cr .cr-imgs img[src^="data:image/jpeg"]');
assert.match(await k.textContent('.apercu-cr .cr-imgs figcaption'), /TGBT avant reprise/);
await k.click('.reglage-photos [data-taille="grand"]');
await k.waitForSelector('.apercu-cr .cr-imgs.t-grand img');
await shot(k, '10b-cr-photos-grand');
await k.click('.reglage-photos [data-taille="normal"]');
await k.waitForSelector('.apercu-cr .cr-imgs.t-normal img');
await k.click('[data-generer]');
await k.click('.modale button:text-is("Générer le CR n°1")');
await k.waitForSelector('.groupe:has-text("Derniers CR émis") >> text=PDF ✓', { timeout: 10000 });
await k.waitForSelector('#pastille-cr >> text=CR n°2');
await shot(k, '11-cr-emis');
// CR par responsable : tous projets confondus, non numéroté ; « Générer » efface le rouge de la personne seulement
await k.click('[data-vue-cr="resp"]');
await k.selectOption('#cr-resp', { label: 'Thomas' });
await k.waitForSelector('.apercu-cr >> text=Compte rendu — Thomas');
assert.match(await k.textContent('.apercu-cr .cr-doc'), /Tous projets confondus — 2 projets/);
assert.match(await k.textContent('.apercu-cr .cr-legende'), /premier compte rendu de Thomas/);
await shot(k, '11b-cr-responsable');
await k.click('[data-generer-resp]');
await k.click('.modale button:text-is("Générer")');
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }); return [0, 1].every(i => { const c = Chantier_.lire({ code: '24-117', projet: a.projets[i].id }); return c.crResp && c.crResp.THOMAS; }); });
await k.waitForFunction(() => document.querySelector('.apercu-cr .cr-doc') && !document.querySelector('.apercu-cr .cr-legende'));
assert.equal(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.cr.emis.length; }), 1, 'le CR par projet n\'est pas touché');
const crSrv = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  return { n: c.cr.emis.length, numero: c.cr.emis[0].numero, presents: c.cr.emis[0].presents, pdf: !!c.cr.emis[0].pdf, prochain: c.cr.prochainNumero };
});
assert.deepEqual(crSrv, { n: 1, numero: 1, presents: 'Damien, Thomas, M. Martin', pdf: true, prochain: 2 });
await k.click('[data-onglet="suivi"]');
assert.equal(await k.locator('.carte-action.nouveau').count(), 0, 'après le CR, plus rien n\'est nouveau');
await k.click('[data-onglet="saisie"]');
await k.fill('#saisie-texte', 'Vérifier le sens de rotation de P-302');
await k.press('#saisie-texte', 'Enter');
await k.click('[data-onglet="suivi"]');
await k.waitForSelector('.carte-action.nouveau:has-text("P-302")');
// « Suivi chantier » du menu : dernier chantier, directement sur la Saisie, curseur dans le champ ; menu déroulant
await k.click('nav#nav >> text=Cockpit');
await k.waitForSelector('#rubriques .groupe');
await k.click('nav#nav >> text=Suivi chantier');
await k.waitForSelector('[data-onglet="saisie"][aria-selected="true"]');
assert.match((await k.$eval('#choix-chantier', s => s.selectedOptions[0].textContent)), /Traitement eaux/);
await k.waitForFunction(() => document.activeElement && document.activeElement.id === 'saisie-texte');
await k.selectOption('#choix-chantier', { label: '24-117 · Lot 3 · Boues' });
await k.waitForFunction(() => /Boues/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
assert.equal(await k.locator('#choix-chantier option[value="__nouveau"]').count(), 1);

// Terrain sur téléphone : apparence par défaut du terrain
const t = await page('terrain', 390);
await t.waitForSelector('#liste .rangee-ligne');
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
// Suivi chantier sur téléphone : carte avec photo et fil de notes, puis CR ; rien ne déborde à 390 px
await t.click('#btn-menu');
await t.waitForSelector('.lateral.ouvert');
await t.click('.lateral.ouvert >> text=Suivi chantier');
await t.waitForSelector('#choix-chantier');
await t.selectOption('#choix-chantier', { label: '24-117 · Lot 2 · Traitement eaux' });
await t.click('[data-onglet="suivi"]');
const carteLT = '.carte-action:has-text("Valider l\'échelle LT-101")';
await t.waitForSelector(carteLT);
const [choixT] = await Promise.all([t.waitForEvent('filechooser'), t.click(carteLT + ' [data-photo-prendre="galerie"]')]);
await choixT.setFiles({ name: 'lt101.png', mimeType: 'image/png', buffer: image });
await t.waitForSelector(carteLT + ' .vignette img[src^="data:image/jpeg"]');
await t.click(carteLT + ' [data-notes]');
await t.waitForFunction(() => document.activeElement && document.activeElement.closest('.saisie-note'));
await t.keyboard.type('Échelle relevée : 0–4 m');
await t.keyboard.press('Enter');
await t.waitForSelector(carteLT + ' .fil-notes >> text=Échelle relevée');
await t.evaluate(() => document.activeElement && document.activeElement.blur());
assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390, 'Suivi : aucune carte ne déborde à 390 px');
// Densité « tactile » du Terrain : chaque bouton de la carte (photo, notes, ×, ↳ répondre, statut) fait au moins 40 px de côté
const petits = await t.$$eval(carteLT + ' button', l => l.filter(x => x.offsetParent).map(x => { const r = x.getBoundingClientRect(); return [x.getAttribute('aria-label') || x.textContent.trim(), Math.round(Math.min(r.width, r.height))]; }).filter(x => x[1] < 40));
assert.deepEqual(petits, [], 'cibles tactiles trop petites');
await t.$eval(carteLT, e => e.scrollIntoView({ block: 'start' }));
await t.screenshot({ path: captures ? path.join(captures, '12-terrain-suivi-photos.png') : undefined });
await t.click('[data-onglet="cr"]');
await t.waitForSelector('.apercu-cr .cr-imgs img[src^="data:image/jpeg"]');
assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390, 'CR : l\'aperçu ne déborde pas à 390 px');
await shot(t, '13-terrain-cr');

await b.close();
assert.deepEqual(erreurs, []);
console.log('✓ parcours d\'interface bureau + terrain');
