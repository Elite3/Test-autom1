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

// Bureau (v19 AT_Affaires) : liste des affaires en cours par code, création, fiche, projet, ✎ Corriger, journal, archivage
const p = await page('bureau');
await p.waitForSelector('#liste .rangee-ligne');
assert.equal(await p.locator('#liste .rangee-ligne').count(), 3);
assert.deepEqual(await p.locator('#liste .rangee-ligne .code').allTextContents(), ['24-117', '25-031', '25-044'], 'codes croissants');
const l1 = await p.textContent('#liste .rangee-ligne >> nth=0');
assert.match(l1, /Client : Métropole de Lyon · Site : Saint-Fons · Projets : PRÉTRAITEMENT, TRAITEMENT EAUX, BOUES/);
assert.match(l1, /⏰ 2 en retard/);
assert.match(await p.textContent('#liste .rangee-ligne >> nth=1'), /rien en retard/);
assert.match(await p.textContent('#liste .rangee-ligne >> nth=2'), /Projets : aucun/);
await p.waitForSelector('#resume summary:has-text("3 affaires en cours · 0 archivée")');
assert.match(await p.textContent('#etat-lecture'), /^Lu à \d\d:\d\d$/);
assert.deepEqual((await p.locator('.entete-page .rang .btn').allTextContents()).map(t => t.trim()), ['＋ Nouveau chantier', '🔄 Relire', '＋ Nouvelle affaire']);
await p.click('#relire');
await p.waitForFunction(() => /^Lu à \d\d:\d\d$/.test(document.querySelector('#etat-lecture').textContent));
await shot(p, '1-liste');
await p.click('#nouvelle');
await p.click('.modale button:text-is("Créer l’affaire")');
await p.waitForSelector('.message-erreur:not([hidden])');
assert.match(await p.textContent('.message-erreur'), /Saisis le code de l’affaire/);
await p.fill('#ch-code', 'a2099 041');
assert.equal(await p.textContent('[data-code-retenu="code"]'), 'Code retenu : A2099-041');
await p.fill('#ch-code', 'zz-1');
assert.match(await p.textContent('[data-code-retenu="code"]'), /Code retenu : ZZ-1 — ⚠ code commençant par ZZ- réservé/);
await p.fill('#ch-code', '25-100');
await p.fill('#ch-nom', 'Station de pompage Nord');
await p.fill('#ch-client', 'SIE Nord');
await p.click('.modale button:text-is("Créer l’affaire")');
await p.waitForSelector('#message-affaires:has-text("✓ Affaire 25-100 créée.")');
assert.equal(await p.locator('#liste .rangee-ligne').count(), 4);
assert.match(p.url(), /#affaires$/, 'on reste sur la liste (v19)');
await p.click('#nouvelle');
await p.fill('#ch-code', '24-117');
await p.click('.modale button:text-is("Créer l’affaire")');
await p.waitForSelector('#message-affaires:has-text("Affaire 24-117 : elle existait déjà, rien n’a été changé.")');
await p.click('#liste >> text=Station de pompage Nord');
await p.waitForSelector('h1:has-text("Station de pompage Nord")');
assert.match(await p.textContent('#fil'), /Affaires.*25-100/);
assert.equal(await p.locator('#corrigee').count(), 0, '« corrigée par » seulement après une correction');
await p.click('#ajout-projet');
await p.fill('#ch-nom', 'auto/matisme');
await p.click('.modale >> text=Ajouter');
await p.waitForSelector('.message-erreur:not([hidden])');
assert.match(await p.textContent('.message-erreur'), /le caractère « \/ » n’est pas permis/);
await p.fill('#ch-nom', 'Automatisme');
await p.click('.modale >> text=Ajouter');
await p.waitForSelector('.choix:has-text("AUTOMATISME")');
await p.click('#corriger');
assert.equal(await p.textContent('.modale header'), 'Corriger l’affaire 25-100');
assert.match(await p.textContent('.modale'), /Le code ne se corrige jamais\./);
assert.equal(await p.locator('.modale #ch-statut, .modale #ch-description').count(), 0);
await p.fill('#ch-site', 'Bourg-en-Bresse');
await p.click('.modale button:text-is("Enregistrer la correction")');
await p.waitForSelector('h1:has-text("Bourg-en-Bresse")');
assert.match(await p.textContent('#corrigee'), /^corrigée par demo@exemple\.fr le \d\d\/\d\d\/\d{4}$/);
assert.match(await p.textContent('.bandeau .meta'), /r3/);
assert.match(await p.textContent('#contexte'), /25-100/);
await p.waitForSelector('#drive:has-text("📂 Ouvrir dans Drive")');
await shot(p, '2-fiche');
// Journal : depuis hier par défaut, par jour, plus récent en haut
await p.click('#voir-journal');
await p.waitForSelector('#journal .rangee:nth-child(3)');
const tj = await p.locator('#journal .rangee .libelle').allTextContents();
assert.match(tj[0], /Affaire 25-100\s*modifié \(site\)/);
assert.match(tj[1], /Projet AUTOMATISME\s*créé/);
assert.match(tj[2], /Affaire 25-100\s*créé/);
assert.match(await p.textContent('#journal .rangee .code'), /^\d\d:\d\d$/);
await p.click('[data-raccourci="7"]');
await p.waitForSelector('#journal .rangee');
await p.click('text=Retour à l’affaire');
// 🗑 Archiver le projet, puis 🗄 Archiver… l'affaire (rapport, confirmation) et 📤 Désarchiver…
await p.click('#archiver-projet');
await p.click('.modale button:text-is("🗑 Archiver le projet")');
await p.waitForSelector('text=Aucun projet en cours dans cette affaire.');
assert.match(await p.textContent('#zone'), /Projets archivés : AUTOMATISME/);
await p.click('#archiver');
await p.waitForSelector('.modale >> text=rien n’a bougé. Lis-le, puis confirme.');
assert.match(await p.textContent('.modale'), /AUTOMATISME — archivé/);
await p.click('.modale button:text-is("Confirmer l’archivage")');
await p.waitForSelector('.modale >> text=✓ 25-100 archivée (Drive › AutoPilot v2 › Archives).');
// le compte rendu reste affiché quand la liste revient sous lui (il se fermait au retour sur la liste)
await p.waitForSelector('#resume summary:has-text("3 affaires en cours · 1 archivée ▸")');
await p.waitForTimeout(100);
assert.ok(await p.isVisible('.modale >> text=✓ 25-100 archivée (Drive › AutoPilot v2 › Archives).'), 'compte rendu de l’archivage gardé');
await p.click('.modale button:text-is("Fermer")');
assert.equal(await p.locator('#liste .rangee-ligne').count(), 3);
await p.click('#resume summary');
await p.click('[data-desarchiver="25-100"]');
await p.click('.modale button:text-is("Confirmer le désarchivage")');
await p.waitForSelector('.modale >> text=✓ 25-100 de nouveau en cours');
await p.click('.modale button:text-is("Fermer")');
await p.waitForSelector('#resume summary:has-text("4 affaires en cours · 0 archivée")');
// ＋ Nouveau chantier depuis la liste : nom du projet proposé « CODE NOM », rapport des étapes
await p.click('#nouveau-chantier');
await p.fill('#ch-code', '25-300');
await p.fill('#ch-nomAffaire', 'Pompage');
assert.equal(await p.inputValue('#ch-projet'), '25-300 Pompage');
await p.fill('#ch-client', 'SIE');
await p.click('.modale button:text-is("Créer le chantier")');
await p.waitForSelector('.modale >> text=✓ Projet « 25-300 POMPAGE » créé.');
assert.match(await p.textContent('.modale'), /✓ Affaire 25-300 « Pompage » créée\./);
await p.click('.modale button:text-is("Ouvrir le chantier")');
await p.waitForSelector('#choix-chantier');
assert.match((await p.$eval('#choix-chantier', s => s.selectedOptions[0].textContent)), /25-300 · 25-300 POMPAGE/);
// 🗑 de l'en-tête du Suivi chantier : la question d'abord, puis ce qui attend est envoyé ; hors ligne, rien ne part,
// l'archivage est refusé (v19 prjEnvoyerAvantArchive, « Archivage annulé »)
await p.evaluate(() => window.AP2_DEMO.reseau(true));
await p.fill('#saisie-texte', 'Relever les seuils');
await p.press('#saisie-texte', 'Enter');
await p.click('#archiver-projet');
assert.match(await p.textContent('.modale'), /Archiver le projet « 25-300 POMPAGE » et ses 1 élément\(s\) \?/);
await p.click('.modale button:text-is("🗑 Archiver le projet")');
await p.waitForSelector('.modale >> text=Archivage annulé : 1 saisie de « 25-300 POMPAGE » n’est pas encore partie vers le serveur.');
await p.click('.modale button:text-is("Fermer")');
await p.evaluate(() => window.AP2_DEMO.reseau(false));
await p.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
await p.click('#archiver-projet');
assert.match(await p.textContent('.modale'), /Archiver le projet « 25-300 POMPAGE » et ses 1 élément\(s\) \?/);
await p.click('.modale button:text-is("🗑 Archiver le projet")');
await p.waitForURL(/#chantier\/(?!25-300)/);
assert.equal(await p.locator('#choix-chantier option:text-matches("POMPAGE")').count(), 0, 'projet archivé : plus dans le menu des chantiers');
await p.click('nav#nav >> text=Affaires');
await p.click('#nouveau-chantier');
await p.selectOption('#ch-affaire', '24-117');
assert.equal(await p.inputValue('#ch-projet'), '24-117 Station d\'épuration Lyon-Sud');
await p.fill('#ch-projet', 'boues');
await p.click('.modale button:text-is("Créer le chantier")');
await p.waitForSelector('.modale >> text=✓ Projet « BOUES » : déjà en cours, repris (rien en double).');
await p.click('.modale button:text-is("Fermer")');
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
await h.click('#corriger');
await h.fill('#ch-site', 'Saint-Fons (hors ligne)');
await h.click('.modale button:text-is("Enregistrer la correction")');
await h.waitForSelector('.bandeau >> text=En attente de synchronisation');
await h.click('#ajout-projet');
await h.fill('#ch-nom', 'Supervision');
await h.click('.modale >> text=Ajouter');
await h.waitForSelector('.choix:has-text("SUPERVISION")');
await h.click('nav#nav >> text=Affaires');
await h.click('#nouvelle');
await h.fill('#ch-code', '25-200');
await h.fill('#ch-nom', 'Créée sans réseau');
await h.click('.modale button:text-is("Créer l’affaire")');
await h.waitForSelector('#message-affaires:has-text("✓ Affaire 25-200 créée. Sur cet appareil : envoi au retour du réseau.")');
await h.waitForSelector('#statut:has-text("3 en attente")');
await shot(h, '7-hors-ligne');
assert.equal(await h.evaluate(() => { try { Affaires_.lire({ code: '25-200' }); return 'existe'; } catch (e) { return 'absente'; } }), 'absente');
await h.evaluate(() => window.AP2_DEMO.reseau(false));
await h.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
const serveur = await h.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }); return { site: a.site, projets: a.projets.map(p => p.nom), cree: Affaires_.lire({ code: '25-200' }).nom }; });
assert.equal(serveur.site, 'Saint-Fons (hors ligne)');
assert.ok(serveur.projets.includes('SUPERVISION'));
assert.equal(serveur.cree, 'Créée sans réseau');
// Conflit : modification hors ligne pendant qu'un collègue modifie la même affaire sur le serveur
await h.click('nav#nav >> text=Affaires');
await h.click('#liste >> text=Station d\'épuration Lyon-Sud');
await h.waitForSelector('.bandeau');
await h.evaluate(() => window.AP2_DEMO.reseau(true));
await h.click('#corriger');
await h.fill('#ch-client', 'Ma version depuis le chantier');
await h.click('.modale button:text-is("Enregistrer la correction")');
await h.evaluate(() => window.AP2_DEMO.collegue('24-117'));
await h.evaluate(() => window.AP2_DEMO.reseau(false));
await h.waitForSelector('#statut:has-text("1 conflit")', { timeout: 10000 });
await h.click('#statut');
await h.waitForSelector('.modale >> text=Réappliquer sur la version actuelle');
await shot(h, '8-conflit');
await h.click('.modale >> text=Réappliquer sur la version actuelle');
await h.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
assert.equal(await h.evaluate(() => Affaires_.lire({ code: '24-117' }).client), 'Ma version depuis le chantier');
assert.equal(await h.evaluate(() => Affaires_.journal({ code: '24-117' })[0].quoi), 'Correction : client');
const journal = await h.evaluate(() => Affaires_.journal({ code: '24-117' }).map(e => e.par));
assert.ok(journal.includes('collegue@exemple.fr'));
// Badge d'état en bas à droite (v19) : « ✓ sauvé HH:MM » ; ↻ relit le serveur s'il n'y a rien à envoyer ;
// hors ligne : « ○ hors ligne » et bandeau « ne recharge pas cet onglet »
await h.waitForSelector('#badge-synchro:has-text("✓ sauvé")');
assert.match(await h.textContent('#badge-synchro'), /✓ sauvé \d\d:\d\d/);
assert.equal(await h.isVisible('#bandeau-hors-ligne'), false);
await h.click('#btn-forcer');
await h.waitForSelector('#badge-synchro:has-text("✓ à jour")');
await h.evaluate(() => window.AP2_DEMO.reseau(true));
await h.waitForSelector('#badge-synchro:has-text("○ hors ligne")');
assert.equal(await h.isVisible('#bandeau-hors-ligne'), true);
assert.match(await h.textContent('#bandeau-hors-ligne'), /Hors ligne — tes saisies restent sur cet appareil.*Ne ferme pas et ne recharge pas cet onglet/);
await h.click('#btn-forcer');
await h.waitForSelector('#badge-synchro:has-text("hors ligne — en attente")');
await h.evaluate(() => window.AP2_DEMO.reseau(false));
await h.waitForSelector('#badge-synchro:has-text("✓ sauvé")', { timeout: 10000 });
assert.equal(await h.isVisible('#bandeau-hors-ligne'), false);
// Fenêtre « Synchronisation » : « ↻ Envoyer / relire maintenant » toujours proposé
await h.click('#badge-synchro');
await h.click('.modale button:text-is("↻ Envoyer / relire maintenant")');
await h.waitForSelector('#badge-synchro:has-text("✓ à jour")');
// Saisie protégée (v19 « Modification non enregistrée ») : voile, Échap et changement de page → Enregistrer / Abandonner / Rester
const QUESTION = '.modale header:text-is("Modification non enregistrée")';
await h.click('nav#nav >> text=Affaires');
await h.click('#nouvelle');
await h.keyboard.press('Escape');
assert.equal(await h.locator('.voile').count(), 0, 'sans saisie, Échap ferme tout de suite');
await h.click('#nouvelle');
await h.fill('#ch-nom', 'Brouillon');
await h.keyboard.press('Escape');
await h.waitForSelector(QUESTION);
await h.click('.modale button:text-is("Rester")');
assert.equal(await h.inputValue('#ch-nom'), 'Brouillon');
await h.click('.voile', { position: { x: 5, y: 5 } });
await h.waitForSelector(QUESTION);
await h.click('.modale button:text-is("Rester")');
const hashAvant = await h.evaluate(() => location.hash);
await h.evaluate(() => { location.hash = 'cockpit'; });
await h.waitForSelector(QUESTION);
await h.click('.modale button:text-is("Rester")');
assert.equal(await h.evaluate(() => location.hash), hashAvant, '« Rester » remet l\'adresse d\'avant');
assert.equal(await h.inputValue('#ch-nom'), 'Brouillon', 'la saisie est intacte');
await h.keyboard.press('Escape');
await h.click('.modale button:text-is("Enregistrer")');           // comme le bouton Créer : refusé (code manquant) → on reste, avec le message
await h.waitForSelector('.modale .message-erreur:not([hidden])');
assert.match(await h.textContent('.modale .message-erreur'), /Saisis le code de l’affaire/);
await h.evaluate(() => { location.hash = 'cockpit'; });
await h.waitForSelector(QUESTION);
await h.click('.modale button:text-is("Abandonner")');
await h.waitForSelector('#rubriques');
assert.equal(await h.locator('.voile').count(), 0);
assert.equal(await h.evaluate(() => location.hash), '#cockpit');
// Barre du haut (v19) : « ? » ouvre l'aide au chapitre de l'onglet affiché ; Aa et ☀ sont des réglages de l'appareil
await h.click('#btn-aide');
await h.waitForSelector('#aide-cockpit.cible');
assert.equal(await h.evaluate(() => location.hash), '#aide/cockpit');
await h.fill('#recherche-aide', 'ne recharge');
assert.equal(await h.isVisible('#aide-sauvegarde'), true);
assert.equal(await h.isVisible('#aide-affaires'), false);
await h.click('#btn-taille');
await h.waitForSelector('.toast:has-text("Taille d\'affichage : 90 %")');
assert.equal(await h.evaluate(() => getComputedStyle(document.querySelector('.zone-page')).zoom), '0.9');
for (const n of ['100 %', '115 %', '130 %', '150 %']) { await h.click('#btn-taille'); await h.waitForSelector('.toast:has-text("Taille d\'affichage : ' + n + '")'); }
assert.equal(await h.evaluate(() => getComputedStyle(document.querySelector('.haut')).zoom), '1.5', 'la barre suit quand on agrandit');
await h.click('#btn-taille');
await h.waitForSelector('.toast:has-text("Taille d\'affichage : auto — 100 %")');
assert.equal(await h.evaluate(() => localStorage.getItem('ap2:taille')), 'auto');
const couleurCompte = await h.getAttribute('html', 'data-c');
await h.click('#btn-soleil');
assert.deepEqual([await h.getAttribute('html', 'data-c'), await h.getAttribute('#btn-soleil', 'aria-pressed'), await h.evaluate(() => localStorage.getItem('ap2:soleil'))], ['soleil', 'true', '1']);
await h.click('#btn-soleil');
assert.deepEqual([await h.getAttribute('html', 'data-c'), await h.getAttribute('#btn-soleil', 'aria-pressed')], [couleurCompte, 'false'], 'retour à la palette du compte');

// Cockpit (page d'accueil) et Suivi chantier — déroulé v19 (AT_Suivi ckPoser_)
const k = await page('bureau', 1400, '');
await k.waitForSelector('#rub-retard .rangee');
assert.match(await k.textContent('#fil'), /Cockpit/);
assert.match(await k.textContent('.cockpit h1'), /Cockpit.*quoi faire maintenant/);
assert.match(await k.textContent('#bandeau'), /⏰ 2 en retard/);
assert.deepEqual(await k.$$eval('#chiffres .puce', l => l.map(x => x.textContent.replace(/^\s*\d+\s*/, ''))), ['Projets', 'En retard', 'Sous 3 j', 'À valider', 'En cours', 'À traiter', 'Terminées'], 'les 7 indicateurs de la v19');
assert.match(await k.textContent('#chiffres'), /2 En retard/);
// ordre des blocs : bandeau, forçages, indicateurs, puis à gauche les lignes, à droite Journal puis Agenda
assert.deepEqual(await k.$$eval('.cockpit > *', l => l.map(x => x.id || x.className)), ['entete-page', 'forcages', 'chiffres', 'cockpit-grille']);
assert.deepEqual(await k.$$eval('#cote > *', l => l.map(x => x.id)), ['journal', 'agenda', 'mails']);
// forçage : « adresse = valeur », projet · zone · automate · type, « Depuis le … · par … », « Motif : … »
const lf = await k.textContent('#forcages');
assert.match(lf, /⚠ Forçages actifs/); assert.match(lf, /%I0\.4 = 1/); assert.match(lf, /Pompe relevage P-301 · API-02 · Shunt/); assert.match(lf, /Depuis le \d\d\/\d\d \d\d:\d\d \(aujourd'hui\) · par Thomas/); assert.match(lf, /Motif : Défaut pompe/);
// lignes regroupées par projet (intertitre), sans répéter le projet ; « −N j » sur un retard
assert.ok(await k.locator('#rub-retard .intertitre').count() >= 1);
assert.match(await k.textContent('#rub-retard .rangee:has-text("armoire AR-01") small'), /· −\d+ j/);
await k.waitForSelector('#agenda .ag-ev');
assert.match(await k.textContent('#agenda'), /Aujourd'hui.*7 jours/s);
assert.match(await k.textContent('#bandeau'), /📅 /);
await k.waitForSelector('#mails .rangee');
await shot(k, '9-cockpit');
// Fait sur une action en retard ; N6 (v19 ckDemander_ : « _ckReport = '' » à toute demande) : le panneau Reporter
// ouvert sur une autre ligne se ferme et ne revient pas à la repeinture
await k.click('#rub-retard .rangee:has-text("P-301.DF") [data-geste="reporter"]');
await k.waitForSelector('#rub-retard .ck-rep');
await k.click('#rub-retard .rangee:has-text("armoire AR-01") [data-geste="fait"]');
await k.waitForSelector('#chiffres:has-text("1 En retard")');
assert.equal(await k.locator('.ck-rep').count(), 0, 'N6 : Fait sur une autre ligne ferme le panneau Reporter');
assert.notEqual(await k.getAttribute('#rub-retard .rangee:has-text("P-301.DF") [data-geste="reporter"]', 'aria-expanded'), 'true');
// Reporter : panneau déplié sous la ligne (Demain, Dans 1 semaine, date, OK), sans fenêtre
await k.click('#rub-retard .rangee:has-text("P-301.DF") [data-geste="reporter"]');
await k.waitForSelector('#rub-retard .ck-rep');
assert.equal(await k.locator('.modale').count(), 0);
await k.click('#rub-retard .ck-rep [data-vers="date"]');
await k.waitForSelector('.ck-rep:has-text("Choisis une date.")');
// N6 (v19 _ckReport) : une nouvelle copie du serveur repeint le Cockpit, le panneau reste ouvert avec la date choisie
await k.fill('#rub-retard .ck-rep .ck-date', '2031-01-15');
await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  Chantier_.appliquer({ code: '24-117', projet: a.projets[1].id, rev: c.rev, op: 'op-n6-collegue', operation: 'ajouterAction', texte: 'Ajout du collègue pendant le report', responsable: 'Thomas', echeance: AP2.magasin.aujourdhui() }, { email: 'collegue@exemple.fr' });
  return AP2.magasin.rafraichir();
});
await k.waitForSelector('#gauche :text("Ajout du collègue pendant le report")');
assert.equal(await k.locator('#rub-retard .ck-rep').count(), 1, 'panneau Reporter gardé après repeinture');
assert.equal(await k.inputValue('#rub-retard .ck-rep .ck-date'), '2031-01-15');
assert.equal(await k.getAttribute('#rub-retard .rangee:has-text("P-301.DF") [data-geste="reporter"]', 'aria-expanded'), 'true');
await k.fill('#rub-retard .ck-rep .ck-date', '');
await k.click('.ck-rep button:text-is("Demain")');
await k.waitForSelector('#chiffres:has-text("0 En retard")');
assert.match(await k.textContent('#bandeau'), /✓ Rien en retard/);
assert.match(await k.textContent('#rub-demain'), /P-301\.DF.*reportée 1×/s);
// Saisie rapide avec @responsable et #date du jour
const ajd = await k.evaluate(() => { const d = new Date(); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); });
await k.selectOption('#sr-projet', { label: '24-117 · TRAITEMENT EAUX' });
await k.fill('#sr-texte', 'Contrôler les borniers X12 @Paul #' + ajd);
assert.match(await k.textContent('#sr-apercu'), /Action · @Paul · échéance/);
await k.click('.saisie-rapide >> text=Ajouter');
await k.waitForSelector('#rub-aujourdhui:has-text("Contrôler les borniers X12")');
// Filtre « Lignes » : « @X (n) et sans responsable »
assert.match(await k.textContent('#ch-f-qui'), /@Paul \(1\) et sans responsable/);
// Ma journée J1 (v19 mjResponsables_, ckQui_, apDormant_ ; critique C4, A4, A5, C6) : la liste « Lignes » et ses (n) sont ceux de la
// feuille de route (retard, proche, à valider, aperçu) ; mémoire commune ap2:journee:qui ; « 💤 » compte aussi les Interventions
{
  const j = await page('bureau', 1400, '');
  await j.waitForSelector('#rub-retard .rangee');
  await j.evaluate(() => {
    const u = { email: 'demo@exemple.fr' }, a = Affaires_.lire({ code: '24-117' }), prj = a.projets[0].id, jour = n => CHANTIER_.plusJours(AP2.magasin.aujourdhui(), n);
    let rev = Chantier_.lire({ code: '24-117', projet: prj }).rev;
    const aj = (x, op) => { rev = Chantier_.appliquer(Object.assign({ code: '24-117', projet: prj, rev, op, operation: 'ajouterAction' }, x), u).rev; };
    aj({ texte: 'Ranger le local technique', responsable: 'Sylvie' }, 'op-j1-sans-date');                 // sans échéance : jamais sur la feuille
    aj({ texte: 'Relire le plan de masse', responsable: 'Sylvie', echeance: jour(40) }, 'op-j1-lointaine');  // au-delà de la semaine prochaine
    aj({ texte: 'Étiqueter les borniers X14', responsable: 'Paul', echeance: jour(0) }, 'op-j1-paul-jour');
    aj({ texte: 'Serrer les borniers X15', responsable: 'Paul', echeance: jour(1) }, 'op-j1-paul-demain');
    // « Paul␣ » : un nom gardé avec une espace finale (document écrit hors de l'appli)
    const dossier = Affaires_.dossierDe_('24-117'), nom = Chantier_.fichier(prj), lu = Stockage_.lireJson(dossier, nom);
    lu.doc.actions.find(x => x.texte === 'Serrer les borniers X15').responsable = 'Paul ';
    lu.doc.rev++;
    Stockage_.ecrireJson(dossier, nom, lu.doc, lu.fichier);
    return AP2.magasin.rafraichir();
  });
  await j.waitForSelector('#ch-f-qui option:has-text("@Paul (2)")', { state: 'attached' });
  const options = await j.$$eval('#ch-f-qui option', l => l.map(x => x.textContent));
  assert.deepEqual(options, ['Tout le monde', '@Damien (3) et sans responsable', '@Thomas (3) et sans responsable', '@Paul (2) et sans responsable', '@Électricien (1) et sans responsable'],
    'Sylvie (actions sans échéance ou lointaines) n\'est pas proposée ; « Paul␣ » compté avec Paul');
  const attendu = await j.evaluate(() => JOURNEE_.responsables(AP2.journee.projets(AP2.ctx), AP2.magasin.aujourdhui()).map(r => '@' + r.qui + ' (' + r.n + ') et sans responsable'));
  assert.deepEqual(options.slice(1), attendu, 'mêmes noms et mêmes (n) que la feuille de route');
  await j.selectOption('#ch-f-qui', 'Paul');
  await j.waitForSelector('#chiffres:has-text("En retard @Paul")');
  assert.equal(await j.evaluate(() => localStorage.getItem('ap2:journee:qui')), 'Paul', 'mémoire commune avec Ma journée');
  assert.equal(await j.evaluate(() => localStorage.getItem('ap2:cockpit:filtres')), null, 'l\'ancienne clé du Cockpit n\'est plus écrite');
  assert.match(await j.textContent('#rub-demain'), /Serrer les borniers X15/, 'le responsable « Paul␣ » est gardé par le filtre « Paul » (espaces ignorés, v19)');
  assert.doesNotMatch(await j.textContent('#rubriques'), /Reprendre le câblage/, 'les lignes de Thomas sont masquées');
  // nom périmé (plus aucune ligne) : « Tout le monde », la mémoire n'est pas réécrite (v19 ckQui_)
  await j.evaluate(() => { localStorage.setItem('ap2:journee:qui', 'Sylvie'); location.hash = 'affaires'; });
  await j.waitForSelector('#liste .rangee-ligne');
  await j.evaluate(() => { location.hash = 'cockpit'; });
  await j.waitForSelector('#ch-f-qui');
  assert.equal(await j.inputValue('#ch-f-qui'), '');
  assert.equal(await j.$eval('#ch-f-qui', s => s.selectedOptions[0].textContent), 'Tout le monde');
  assert.match(await j.textContent('#rubriques'), /Reprendre le câblage/);
  assert.equal(await j.evaluate(() => localStorage.getItem('ap2:journee:qui')), 'Sylvie', 'clé intacte');
  // stockage de l'appareil plein ou refusé (le magasin y range tous les documents) : le filtre choisi s'applique quand
  // même pour la session, simplement sans être retenu (comme les réglages d'apparence)
  await j.evaluate(() => {
    const o = Storage.prototype.setItem; window.__setItem = o;
    Storage.prototype.setItem = function (k, v) { if (k === 'ap2:journee:qui') throw new DOMException('quota', 'QuotaExceededError'); return o.call(this, k, v); };
  });
  await j.selectOption('#ch-f-qui', 'Paul');
  await j.waitForSelector('#chiffres:has-text("En retard @Paul")');
  assert.equal(await j.inputValue('#ch-f-qui'), 'Paul', 'le choix reste affiché');
  assert.doesNotMatch(await j.textContent('#rubriques'), /Reprendre le câblage/, 'filtre appliqué malgré l\'écriture refusée');
  assert.equal(await j.evaluate(() => localStorage.getItem('ap2:journee:qui')), 'Sylvie', 'rien d\'écrit');
  await j.evaluate(() => { location.hash = 'affaires'; });
  await j.waitForSelector('#liste .rangee-ligne');
  await j.evaluate(() => { location.hash = 'cockpit'; });
  await j.waitForSelector('#chiffres:has-text("En retard @Paul")');
  assert.equal(await j.inputValue('#ch-f-qui'), 'Paul', 'gardé pour la session');
  // stockage rendu : l'écriture suivante repart sur l'appareil
  await j.evaluate(() => { Storage.prototype.setItem = window.__setItem; });
  await j.selectOption('#ch-f-qui', '');
  await j.waitForFunction(() => /Reprendre le câblage/.test(document.querySelector('#rubriques').textContent));
  assert.equal(await j.evaluate(() => localStorage.getItem('ap2:journee:qui')), '', 'écrit de nouveau sur l\'appareil');
  await j.evaluate(() => { localStorage.setItem('ap2:journee:qui', 'Sylvie'); location.hash = 'affaires'; });
  await j.waitForSelector('#liste .rangee-ligne');
  await j.evaluate(() => { location.hash = 'cockpit'; });
  await j.waitForSelector('#ch-f-qui');
  assert.equal(await j.inputValue('#ch-f-qui'), '', 'la clé de l\'appareil fait de nouveau foi');
  // « 💤 Projets qui dorment » : un chantier sans écriture depuis 60 jours dort… tant qu'aucune fiche d'intervention récente ne bouge
  await j.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' }), prj = a.projets[2].id, dossier = Affaires_.dossierDe_('24-117'), nom = Chantier_.fichier(prj), lu = Stockage_.lireJson(dossier, nom);
    const vieux = new Date(Date.now() - 60 * 864e5).toISOString();
    lu.doc.actions.forEach(x => { x.cree = { par: 'demo@exemple.fr', le: vieux }; if (x.modifie) x.modifie.le = vieux; });
    lu.doc.modifie = { par: 'demo@exemple.fr', le: vieux };
    lu.doc.rev++;
    Stockage_.ecrireJson(dossier, nom, lu.doc, lu.fichier);
    return AP2.magasin.rafraichir();
  });
  await j.waitForSelector('#rub-surveiller .rangee:has-text("24-117 · BOUES")');
  assert.match(await j.textContent('#rub-surveiller .rangee:has-text("24-117 · BOUES")'), /1 action ouverte · rien depuis 60 j/);
  await j.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' }), prj = a.projets[2].id, d = AP2.magasin.aujourdhui();
    Interventions_.appliquer({ code: '24-117', projet: prj, rev: Interventions_.lire({ code: '24-117', projet: prj }).rev, op: 'op-j1-fiche', operation: 'creerFiche', date: d, numero: 'INT-' + d.slice(0, 4) + '-900', creeLe: new Date().toISOString(), titre: 'Agitateur M-502 : contrôle' }, { email: 'demo@exemple.fr' });
    return AP2.magasin.rafraichir();
  });
  await j.waitForFunction(() => !/24-117 · BOUES/.test((document.querySelector('#surveiller') || {}).textContent || ''), null, { timeout: 5000 });
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await j.close();
}
// Ma journée J2 (v19 mjOuvrir, mjMajBouton_, mjImprimer_, apiJournee ; plan § 3.1 à § 3.4, critique A2, A5, A6, C9, C14) : bouton
// « 🖨 Ma journée » du Cockpit, boîte dans l'ordre v19, focus sur « Imprimer », voile (mousedown) / Échap / Fermer sans question,
// les six états du PDF du matin (document commun journee.json dans le faux Drive), sous-texte, impression de la version à jour
{
  const mj = await page('bureau', 1400, '');
  await mj.waitForSelector('#rub-retard .rangee');
  // bouton : dans l'en-tête, avant le bandeau, title v19, 44 px
  assert.deepEqual(await mj.$$eval('.cockpit .entete-page .rang > *', l => l.map(x => (x.matches('[data-journee]') ? 'journee' : x.id))), ['journee', 'bandeau']);
  assert.equal((await mj.textContent('[data-journee]')).trim(), '🖨 Ma journée');
  assert.equal(await mj.getAttribute('[data-journee]', 'title'), 'La feuille de route du jour, à imprimer');
  assert.ok(await mj.$eval('[data-journee]', x => x.getBoundingClientRect().height) >= 44, 'bouton de 44 px');
  const poserJournee = (doc) => mj.evaluate((doc) => {
    const d = Stockage_.dossier(Stockage_.racine(), 'Feuilles de route', true), auj = Affaires_.jourParis_(new Date());
    const t = typeof doc === 'string' ? doc : JSON.stringify(Object.assign({ format: 'autopilot2-journee', version: 1, rev: 1 }, JSON.parse(JSON.stringify(doc).replace(/AUJ/g, auj))));
    const f = Stockage_.fichier_(d, 'journee.json');
    if (f) f.setContent(t); else d.createFile('journee.json', t, 'application/json');
  }, doc);
  const ouvrir = async () => { await mj.click('[data-journee]'); await mj.waitForSelector('.mj-boite'); };
  /** Texte de l'état une fois la réponse du serveur arrivée (ou le lien du PDF affiché). */
  const etatPdf = async () => {
    await mj.waitForFunction(() => { const e = document.querySelector('#mj-etat'), l = document.querySelector('#mj-pdf'); return e && (e.textContent !== 'Recherche de la feuille préparée ce matin…' || (l && !l.hidden)); });
    return mj.evaluate(() => ({ texte: document.querySelector('#mj-etat').textContent, alerte: document.querySelector('#mj-etat').classList.contains('mj-alerte'), visible: getComputedStyle(document.querySelector('#mj-etat')).display !== 'none', lien: !document.querySelector('#mj-pdf').hidden }));
  };
  const fermerParFermer = async () => { await mj.click('.mj-boite footer button:text-is("Fermer")'); await mj.waitForSelector('.mj-boite', { state: 'detached' }); };

  // ordre v19 (Suivi:1309-1317) : titre, jour, « Lignes », Imprimer, PDF, état, Fermer ; lien masqué tant que le serveur n'a pas répondu
  await mj.evaluate(() => { const o = window.__appel = AP2.magasin.appel; window.__lachers = []; AP2.magasin.appel = (d, a, x, t) => (d === 'journee' ? new Promise(r => window.__lachers.push(() => r(o(d, a, x, t)))) : o(d, a, x, t)); });
  await ouvrir();
  assert.equal(await mj.textContent('.mj-boite header'), '🖨 Ma journée');
  assert.deepEqual(await mj.$$eval('.mj-boite .corps > *', l => l.filter(x => !x.classList.contains('message-erreur')).map(x => x.className + (x.id ? '#' + x.id : ''))),
    ['mj-jour', 'mj-qui', 'mj-choix mj-imp#mj-imp', 'mj-choix#mj-pdf', 'mj-choix mj-voir#mj-voir', 'mj-etat#mj-etat']);   // F8 (J4) après les deux choix v19
  assert.deepEqual(await mj.$$eval('.mj-boite footer button', l => l.map(x => x.textContent)), ['Fermer']);
  const jourLong = await mj.evaluate(() => JOURNEE_.jourLong(AP2.magasin.aujourdhui()));
  assert.equal(await mj.textContent('.mj-jour'), 'Feuille de route du ' + jourLong + ' — regroupée par projet.');
  assert.match(jourLong, /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) [1-9]\d? [a-zéû]+ \d{4}$/, 'jour long sans zéro devant le jour');
  assert.equal(await mj.textContent('.mj-qui'), 'Lignes Toutes les lignes (tous les responsables)Seulement @Damien (3) et sans responsableSeulement @Thomas (3) et sans responsableSeulement @Électricien (1) et sans responsable');
  assert.equal(await mj.evaluate(() => document.activeElement && document.activeElement.id), 'mj-imp', 'focus sur « Imprimer la version à jour » (v19)');
  assert.equal(await mj.isHidden('#mj-pdf'), true);
  assert.equal(await mj.textContent('#mj-etat'), 'Recherche de la feuille préparée ce matin…');
  assert.equal(await mj.getAttribute('#mj-pdf', 'target'), '_blank');
  assert.equal(await mj.getAttribute('#mj-pdf', 'rel'), 'noopener');
  assert.match(await mj.textContent('#mj-imp'), /^🖨 Imprimer la version à jour9 lignes à cocher, puis la semaine prochaine en aperçu et des lignes pour les notes\. Les dernières saisies partent et les projets se relisent d’abord\.$/);
  // une boîte fermée avant la réponse du serveur n'est plus touchée ; une seule boîte à la fois (la nouvelle remplace l'ancienne)
  await fermerParFermer();
  await mj.evaluate(() => AP2.journee.ouvrir(AP2.ctx, {}));
  await mj.evaluate(() => document.querySelector('[data-journee]').click());
  assert.equal(await mj.locator('.mj-boite').count(), 1, 'une seule boîte à la fois');
  assert.equal(await mj.evaluate(() => window.__lachers.length), 3);
  await mj.evaluate(() => { window.__lachers.shift()(); window.__lachers.shift()(); });   // réponses des deux boîtes fermées
  await mj.waitForTimeout(150);
  assert.equal(await mj.textContent('#mj-etat'), 'Recherche de la feuille préparée ce matin…', 'rien si la boîte a été fermée entre-temps');
  assert.equal(await mj.isHidden('#mj-pdf'), true);
  await mj.evaluate(() => { AP2.magasin.appel = window.__appel; window.__lachers.shift()(); });
  // pas activée (aucun document commun) : alerte rouge
  let e = await etatPdf();
  assert.deepEqual(e, { texte: 'La préparation automatique du matin n’est pas activée : c’est une étape d’installation que l’administrateur fait une fois (voir l’aide, Administration). La version à jour s’imprime quand même.', alerte: true, visible: true, lien: false });
  assert.equal(await mj.$eval('#mj-etat', x => getComputedStyle(x).color), await mj.evaluate(() => { const t = document.createElement('i'); t.style.color = 'var(--nok)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return c; }), 'alerte en --nok');
  // voile (mousedown, A6) après un changement de « Lignes » : fermée sans « Modification non enregistrée », clé écrite, Cockpit repeint (F4)
  await mj.selectOption('#mj-qui', 'Thomas');
  assert.match(await mj.textContent('#mj-imp-s'), /^5 lignes à cocher \(lignes de @Thomas et sans responsable\), puis la semaine prochaine/);
  assert.equal(await mj.evaluate(() => localStorage.getItem('ap2:journee:qui')), 'Thomas', 'retenu tout de suite (v19)');
  await mj.dispatchEvent('.voile', 'mousedown');
  await mj.waitForSelector('.mj-boite', { state: 'detached' });
  assert.equal(await mj.locator('.modale').count(), 0, 'aucune question');
  await mj.waitForSelector('#chiffres:has-text("En retard @Thomas")');
  assert.equal(await mj.inputValue('#ch-f-qui'), 'Thomas', 'Cockpit repeint avec le choix de la boîte');
  // Échap (F1), même après un changement ; Fermer
  await ouvrir();
  assert.equal(await mj.inputValue('#mj-qui'), 'Thomas', 'option retenue');
  await mj.selectOption('#mj-qui', '');
  await mj.keyboard.press('Escape');
  await mj.waitForSelector('.mj-boite', { state: 'detached' });
  assert.equal(await mj.locator('.modale').count(), 0);
  await mj.waitForFunction(() => document.querySelector('#ch-f-qui').value === '');
  await ouvrir();
  await fermerParFermer();
  // mémoire périmée (A5) : « Toutes les lignes » affiché, clé intacte
  await mj.evaluate(() => localStorage.setItem('ap2:journee:qui', 'Sylvie'));
  await ouvrir();
  assert.equal(await mj.inputValue('#mj-qui'), '');
  await fermerParFermer();
  assert.equal(await mj.evaluate(() => localStorage.getItem('ap2:journee:qui')), 'Sylvie', 'clé non réécrite');
  // les autres états du PDF du matin, dans l'ordre v19 (« ce matin » d'après le jour de Paris du serveur)
  await poserJournee('{ pas du json');
  await ouvrir();
  e = await etatPdf();
  assert.equal(e.alerte, true);
  assert.match(e.texte, /^Serveur injoignable \(journee\.json est illisible \(JSON invalide\)\..*\) : la version à jour s’imprime quand même\.$/);
  await fermerParFermer();
  // réponse vide du serveur : « Serveur injoignable (pas de réponse) », pas « pas activée » (v19 Suivi:1336 `!r || !r.ok`)
  await mj.evaluate(() => { const o = window.__appel = AP2.magasin.appel; AP2.magasin.appel = (d, a, x, t) => (d === 'journee' ? Promise.resolve(null) : o(d, a, x, t)); });
  await ouvrir();
  e = await etatPdf();
  assert.deepEqual(e, { texte: 'Serveur injoignable (pas de réponse) : la version à jour s’imprime quand même.', alerte: true, visible: true, lien: false });
  await mj.evaluate(() => { AP2.magasin.appel = window.__appel; });
  await fermerParFermer();
  const inst = { cible: 'terrain', par: 'demo@exemple.fr', le: '2026-11-30T05:00:00.000Z' };
  await poserJournee({ installation: inst, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj: 'AUJ', heure: '06:12' } });
  await ouvrir();
  e = await etatPdf();
  assert.deepEqual(e, { texte: '', alerte: false, visible: false, lien: true });
  assert.equal(await mj.getAttribute('#mj-pdf', 'href'), 'https://drive.google.com/file/d/f1');
  assert.equal(await mj.textContent('#mj-pdf'), '📄 Ouvrir le PDF de ce matinPréparé à 06:12 avec toutes les lignes, rangé dans le Drive (dossier « Feuilles de route »). Il ne tient pas compte de ce qui a changé depuis.');
  // ouvrir le PDF ferme la boîte juste après (v19 setTimeout 0) ; la navigation est bloquée ici (pas de réseau)
  await mj.evaluate(() => document.addEventListener('click', (ev) => { if (ev.target.closest('#mj-pdf')) ev.preventDefault(); }, true));
  await mj.click('#mj-pdf');
  await mj.waitForSelector('.mj-boite', { state: 'detached' });
  await poserJournee({ installation: inst, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj: 'AUJ', heure: '06:12', lecturesEnEchec: 1 } });
  await ouvrir();
  await etatPdf();
  assert.match(await mj.textContent('#mj-pdf-s'), /^Préparé à 06:12 — ⚠ INCOMPLET : une lecture a échoué \(voir le bas de la feuille\), rangé dans le Drive/);
  await fermerParFermer();
  await poserJournee({ installation: inst, dernier: { id: 'f0', url: 'https://drive.google.com/file/d/f0', auj: '2001-01-01', heure: '06:05' }, erreur: { auj: 'AUJ', heure: '06:01', message: 'Conversion refusée' } });
  await ouvrir();
  e = await etatPdf();
  assert.deepEqual(e, { texte: '⚠ La préparation de ce matin a échoué : Conversion refusée. La version à jour s’imprime quand même.', alerte: true, visible: true, lien: false }, 'PDF d\'un autre jour jamais proposé');
  await fermerParFermer();
  await poserJournee({ installation: inst, dernier: null, erreur: { auj: '2001-01-01', heure: '06:01', message: 'vieille erreur' } });
  await ouvrir();
  e = await etatPdf();
  assert.deepEqual(e, { texte: 'Pas encore de feuille préparée aujourd’hui : elle se prépare les jours ouvrés entre 6 h et 7 h.', alerte: false, visible: true, lien: false });
  await fermerParFermer();
  // hors ligne : pas d'appel, état normal ; « Imprimer » part quand même, depuis l'appareil, et le dit en tête (Q3, F2)
  await mj.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = (html) => { window.__imprimes.push(html); return Promise.resolve(); }; });
  await mj.evaluate(() => window.AP2_DEMO.reseau(true));
  await ouvrir();
  e = await etatPdf();
  assert.deepEqual(e, { texte: 'Hors connexion au serveur : seule la version à jour peut s’imprimer.', alerte: false, visible: true, lien: false });
  await mj.click('#mj-imp');
  await mj.waitForSelector('.mj-boite', { state: 'detached' });
  await mj.waitForFunction(() => window.__imprimes.length === 1);
  assert.match(await mj.evaluate(() => window.__imprimes[0]), /Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données de cet appareil, lues à \d\d:\d\d — hors ligne/);
  await mj.evaluate(() => window.AP2_DEMO.reseau(false));
  await mj.waitForFunction(() => AP2.magasin.etat().enLigne);
  // version à jour en ligne : « Lecture des dernières saisies… », un second clic ignoré (F5), boîte fermée, puis impression ;
  // la feuille dit le filtre, l'affaire choisie (F3) et l'heure de lecture
  await mj.evaluate(() => { window.__imprimes = []; AP2.ctx.choisirAffaire('24-117'); const f = AP2.magasin.forcer; AP2.magasin.forcer = () => new Promise(r => { window.__lacherForcer = () => { AP2.magasin.forcer = f; r(f()); }; }); });
  await mj.waitForSelector('#rubriques');
  await ouvrir();
  await mj.selectOption('#mj-qui', 'Damien');
  await mj.click('#mj-imp');
  assert.equal(await mj.textContent('#mj-etat'), 'Lecture des dernières saisies…');
  await mj.click('#mj-imp');
  await mj.evaluate(() => window.__lacherForcer());
  await mj.waitForSelector('.mj-boite', { state: 'detached' });
  await mj.waitForTimeout(300);
  const imprimes = await mj.evaluate(() => window.__imprimes);
  assert.equal(imprimes.length, 1, 'deux clics, une impression');
  assert.match(imprimes[0], /<title>Feuille de route — /);
  assert.match(imprimes[0], /Lignes de @Damien<\/b> et celles sans responsable — les autres sont masquées\./);
  assert.match(imprimes[0], /Projets de l’affaire 24-117 · Station d&#39;épuration Lyon-Sud seulement\./);
  assert.match(imprimes[0], /Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données lues à \d\d:\d\d</);
  await mj.waitForSelector('#chiffres:has-text("En retard @Damien")');   // F4 : le Cockpit suit le choix fait dans la boîte
  // boîte fermée pendant la préparation, puis rouverte : l'état du PDF du matin y est dit (pas figé sur « Recherche… ») ;
  // au départ de l'impression, c'est la boîte ouverte à ce moment-là qui se ferme ; un clic dans la nouvelle boîte suit la
  // préparation en cours (« Lecture des dernières saisies… », aria-busy) ; une seule impression à chaque fois
  const retenirForcer = () => mj.evaluate(() => { window.__imprimes = []; const f = AP2.magasin.forcer; AP2.magasin.forcer = () => new Promise(r => { window.__lacherForcer = () => { AP2.magasin.forcer = f; r(f()); }; }); });
  for (const cliquer of [false, true]) {
    await retenirForcer();
    await ouvrir();
    await etatPdf();
    await mj.click('#mj-imp');
    assert.equal(await mj.textContent('#mj-etat'), 'Lecture des dernières saisies…');
    await mj.keyboard.press('Escape');
    await mj.waitForSelector('.mj-boite', { state: 'detached' });
    await ouvrir();
    e = await etatPdf();
    assert.deepEqual(e, { texte: 'Pas encore de feuille préparée aujourd’hui : elle se prépare les jours ouvrés entre 6 h et 7 h.', alerte: false, visible: true, lien: false }, 'état du PDF dit dans la boîte rouverte');
    assert.equal(await mj.getAttribute('#mj-imp', 'aria-busy'), null);
    if (cliquer) {
      await mj.click('#mj-imp');
      assert.equal(await mj.textContent('#mj-etat'), 'Lecture des dernières saisies…', 'le clic suit la préparation en cours');
      assert.equal(await mj.getAttribute('#mj-imp', 'aria-busy'), 'true');
    }
    await mj.evaluate(() => window.__lacherForcer());
    await mj.waitForSelector('.mj-boite', { state: 'detached' });
    await mj.waitForTimeout(300);
    assert.equal(await mj.evaluate(() => window.__imprimes.length), 1, 'une seule impression');
  }
  // impression refusée par le navigateur : toast, rien d'écrit
  await mj.evaluate(() => { AP2.chantierUI.imprimerPuis = () => Promise.reject(new Error('Impression indisponible ici.')); });
  await ouvrir();
  await mj.click('#mj-imp');
  await mj.waitForSelector('.toast:has-text("Impression refusée par le navigateur.")');
  // sous-texte : « 0 ligne » (affaire sans projet : « Lignes » masqué), « 1 ligne », recalculé à la fin du chargement (F6)
  await mj.evaluate(() => AP2.ctx.choisirAffaire('25-044'));
  await ouvrir();
  assert.equal(await mj.isHidden('.mj-qui'), true, '« Lignes » masqué sans responsable');
  assert.match(await mj.textContent('#mj-imp-s'), /^0 ligne à cocher, puis/);
  await fermerParFermer();
  await mj.evaluate(() => {
    const a = Affaires_.lire({ code: '25-031' }), prj = a.projets[0].id;
    Chantier_.appliquer({ code: '25-031', projet: prj, rev: Chantier_.lire({ code: '25-031', projet: prj }).rev, op: 'op-mj-j2-filtres', operation: 'ajouterAction', texte: 'Laver les filtres', echeance: AP2.magasin.aujourdhui() }, { email: 'demo@exemple.fr' });
    AP2.ctx.choisirAffaire('25-031');
    window.__estCharge = AP2.magasin.estCharge; AP2.magasin.estCharge = () => false;   // projets pas encore chargés
  });
  await ouvrir();
  assert.equal(await mj.textContent('#mj-imp-s'), 'Les projets finissent de se charger ; la feuille partira dès que c’est fini.');
  assert.equal(await mj.isEnabled('#mj-imp'), true);
  // projets jamais chargés et pas de relecture possible (hors ligne) : rien ne s'imprime, la boîte le dit (v19 L1-AT-54) ;
  // la réponse sur le PDF du matin, arrivée après (ici : en échec, réseau coupé), n'efface pas ce message (réparation MJ-J3 :
  // l'ordre des deux réponses dépendait du réseau, le message d'échec pouvait disparaître)
  await fermerParFermer();
  await mj.evaluate(() => { window.__lachers = []; AP2.magasin.appel = (d, a, x, t) => (d === 'journee' ? new Promise((r, k) => window.__lachers.push(() => window.__appel(d, a, x, t).then(r, k))) : window.__appel(d, a, x, t)); });
  await ouvrir();
  await mj.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = (html) => { window.__imprimes.push(html); return Promise.resolve(); }; window.AP2_DEMO.reseau(true); });
  await mj.click('#mj-imp');
  await mj.waitForFunction(() => document.querySelector('#mj-etat').classList.contains('mj-alerte'));
  assert.equal(await mj.textContent('#mj-etat'), 'Les projets n’ont pas pu être relus : réessayer.');
  await mj.evaluate(() => { AP2.magasin.appel = window.__appel; window.__lachers.splice(0).forEach(f => f()); });
  await mj.waitForTimeout(200);
  assert.equal(await mj.textContent('#mj-etat'), 'Les projets n’ont pas pu être relus : réessayer.', 'réponse tardive du serveur : l\'échec reste dit');
  assert.equal(await mj.getAttribute('#mj-imp', 'aria-busy'), null);
  assert.equal(await mj.locator('.mj-boite').count(), 1, 'la boîte reste ouverte');
  assert.equal(await mj.evaluate(() => window.__imprimes.length), 0, 'rien d\'imprimé');
  await mj.evaluate(() => window.AP2_DEMO.reseau(false));
  await mj.waitForFunction(() => AP2.magasin.etat().enLigne);
  await mj.evaluate(() => { AP2.magasin.estCharge = window.__estCharge; return AP2.magasin.rafraichir(); });
  await mj.waitForFunction(() => /^1 ligne à cocher, puis/.test(document.querySelector('#mj-imp-s').textContent));
  await fermerParFermer();
  // aucun projet actif dans aucune affaire en cours : bouton désactivé (v19 _synVide)
  await mj.evaluate(() => {
    const u = { email: 'demo@exemple.fr' };
    ['24-117', '25-031'].forEach(code => { let d = Affaires_.lire({ code }); d.projets.map(p => p.id).forEach(id => { d = Affaires_.archiverProjet({ code, rev: d.rev, projet: id }, u); }); });
    AP2.ctx.choisirAffaire('');
    return AP2.magasin.rafraichir();
  });
  await ouvrir();
  assert.equal(await mj.isDisabled('#mj-imp'), true);
  assert.equal(await mj.textContent('#mj-imp-s'), 'Aucun projet trouvé : rien à imprimer.');
  await fermerParFermer();
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await mj.close();
  // Téléphone 390 px (Terrain) : rien ne déborde, cibles de 44 px ; rôle lecture : bouton et boîte, impression permise
  const mt = await page('terrain', 390, '');
  await mt.waitForSelector('#rub-retard .rangee');
  assert.equal(await mt.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Cockpit : rien ne déborde');
  await mt.evaluate(() => {
    const d = Stockage_.dossier(Stockage_.racine(), 'Feuilles de route', true), auj = Affaires_.jourParis_(new Date());
    d.createFile('journee.json', JSON.stringify({ format: 'autopilot2-journee', version: 1, rev: 1, installation: { cible: 'terrain' }, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:12' } }), 'application/json');
    AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller('cockpit');
  });
  await mt.waitForSelector('[data-journee]');
  await mt.click('[data-journee]');
  await mt.waitForSelector('#mj-pdf:not([hidden])');
  assert.equal(await mt.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'boîte : rien ne déborde');
  assert.ok(await mt.$eval('.mj-boite', x => x.getBoundingClientRect().width <= innerWidth));
  const petitsMj = await mt.$$eval('[data-journee], #mj-qui, #mj-imp, #mj-pdf, .mj-boite footer .btn', l => l.filter(x => x.getBoundingClientRect().height < 44).map(x => x.id || x.textContent));
  assert.deepEqual(petitsMj, [], 'cibles de 44 px');
  await shot(mt, '24-ma-journee-telephone');
  await mt.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = (html) => { window.__imprimes.push(html); return Promise.resolve(); }; });
  await mt.click('#mj-imp');
  await mt.waitForFunction(() => window.__imprimes.length === 1);
  assert.equal(await mt.locator('.mj-boite').count(), 0);
  await mt.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await mt.close();
}
// Ma journée J3 (v19 preparerJournee, Aide:1181-1187) : « Préparer la feuille de route du matin » (menu du compte de la démo)
// lance le vrai PREPARER_JOURNEE sur le faux Drive → « 📄 Ouvrir le PDF de ce matin » ; chapitre d'aide « Administration »
{
  const mm = await page('terrain', 1280, '');
  await mm.waitForSelector('#rub-retard .rangee');
  await mm.click('#avatar');
  await mm.click('#demo-journee');
  await mm.waitForSelector('.toast:has-text("ligne(s) sur") >> text=le PDF de ce matin est dans « 🖨 Ma journée »');
  const fdr = await mm.evaluate(() => {
    const d = Stockage_.dossier(Stockage_.racine(), 'Feuilles de route', false), j = JSON.parse(Stockage_.fichier_(d, 'journee.json').getBlob().getDataAsString());
    return { pdfs: d.f.filter(f => !f.corbeille && /\.pdf$/.test(f.nom)).map(f => f.nom), dernier: j.dernier, auj: Affaires_.jourParis_(new Date()) };
  });
  assert.deepEqual(fdr.pdfs, ['Feuille de route ' + fdr.auj + '.pdf']);
  assert.ok(fdr.dernier.lignes > 0 && fdr.dernier.projets > 0, JSON.stringify(fdr.dernier));
  await mm.click('[data-journee]');
  await mm.waitForSelector('#mj-pdf:not([hidden])');
  assert.equal(await mm.getAttribute('#mj-pdf', 'href'), fdr.dernier.url);
  assert.equal(await mm.textContent('#mj-pdf-s'), 'Préparé à ' + fdr.dernier.heure + ' avec toutes les lignes, rangé dans le Drive (dossier « Feuilles de route »). Il ne tient pas compte de ce qui a changé depuis.');
  await mm.click('.mj-boite footer button:text-is("Fermer")');
  // aide : chapitre « Administration » (sans module), section « Feuille de route du matin — à poser une fois »
  await mm.evaluate(() => { location.hash = 'aide/admin/admin-journee'; });
  await mm.waitForSelector('#aide-admin.cible #aide-admin-journee');
  assert.equal(await mm.textContent('#aide-admin-journee'), 'Feuille de route du matin — à poser une fois');
  assert.deepEqual((await mm.locator('.aide-sommaire a').allTextContents()).slice(-1), ['Administration']);
  const admin = await mm.textContent('#aide-admin');
  for (const t of ['INSTALLER_JOURNEE', 'dans AutoPilot Terrain', 'ETAT_JOURNEE', 'PREPARER_JOURNEE', 'RETIRER_JOURNEE', '✓ feuille de route posée : du lundi au vendredi, entre 6 h et 7 h, dans le dossier « Feuilles de route »', 'plus de 30 jours', 'mail d\'échec des déclencheurs']) assert.ok(admin.includes(t), t);
  // dernier chapitre : la page défile jusqu'en bas, la section est dans la moitié haute de l'écran
  await mm.waitForFunction(() => { const t = document.querySelector('#aide-admin-journee').getBoundingClientRect().top; return t > -2 && t < innerHeight / 2; }, null, { timeout: 3000 });
  // le dépannage du Cockpit y mène
  await mm.evaluate(() => { location.hash = 'aide/cockpit/cockpit-journee-depannage'; });
  await mm.waitForSelector('#aide-cockpit.cible');
  await mm.click('#aide-cockpit-journee-depannage + p a[href="#aide/admin/admin-journee"]');
  await mm.waitForFunction(() => location.hash === '#aide/admin/admin-journee' && document.querySelector('#aide-admin.cible'));
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await mm.close();
}
// Ma journée J4 — ajouts v2 (plan § 9.1, Q9) : « 👁 Voir la feuille à l'écran » (F8, troisième choix après les deux choix v19 ;
// même préparation et même garde que l'impression, puis une vue plein écran faite à partir du MÊME modèle), lignes qui mènent
// à la carte du Suivi ou à la fiche (F9), « voir l’aide, Administration » cliquable (F10) ; jeu du parcours guidé (captures)
{
  const mv = await page('bureau', 1280, '');
  await mv.waitForSelector('#rub-retard .rangee');
  await mv.evaluate(() => window.AP2_DEMO.parcoursJournee());
  await mv.waitForSelector('#rubriques:has-text("DÉSODORISATION"), #surveiller:has-text("DÉSODORISATION")');
  const ids = await mv.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' }), te = a.projets.find(p => p.nom === 'TRAITEMENT EAUX').id, pt = a.projets.find(p => p.nom === 'PRÉTRAITEMENT').id;
    const de = a.projets.find(p => p.nom === 'DÉSODORISATION').id;
    const c = Chantier_.lire({ code: '24-117', projet: te }), i = Interventions_.lire({ code: '24-117', projet: te });
    return { te, pt, de, cablage: c.actions.find(x => /Reprendre le câblage/.test(x.texte)).id, fiche: i.fiches.find(f => f.statut === 'a-suivre').id };
  });
  const ouvrir = async () => { await mv.click('[data-journee]'); await mv.waitForSelector('.mj-boite'); };
  await ouvrir();
  await mv.waitForSelector('#mj-pdf:not([hidden])');   // jeu du parcours : feuille du matin préparée
  assert.deepEqual(await mv.$$eval('.mj-boite .corps > .mj-choix', l => l.map(x => x.id)), ['mj-imp', 'mj-pdf', 'mj-voir'], 'ordre v19 intact, aperçu en troisième');
  assert.equal(await mv.textContent('#mj-voir'), '👁 Voir la feuille à l’écranLa même feuille, lisible sur le téléphone ; rien n’est imprimé.');
  assert.ok(await mv.$eval('#mj-voir', x => x.getBoundingClientRect().height) >= 44);
  assert.equal(await mv.evaluate(() => document.activeElement && document.activeElement.id), 'mj-imp', 'focus v19 inchangé');
  await shot(mv, '25-ma-journee-boite-1280');
  // la feuille imprimée, filtre @Thomas (HTML intercepté)
  await mv.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = (html) => { window.__imprimes.push(html); return Promise.resolve(); }; });
  await mv.selectOption('#mj-qui', 'Thomas');
  await mv.click('#mj-imp');
  await mv.waitForFunction(() => window.__imprimes.length === 1);
  const papier = await mv.evaluate(() => window.__imprimes[0]);
  // même déroulé et même garde : « Lecture des dernières saisies… », un clic sur « Imprimer » pendant la préparation de
  // l'aperçu est ignoré ; puis la boîte se ferme et l'aperçu s'ouvre (filtre retenu : @Thomas)
  await mv.evaluate(() => { const f = AP2.magasin.forcer; AP2.magasin.forcer = () => new Promise(r => { window.__lacherForcer = () => { AP2.magasin.forcer = f; r(f()); }; }); });
  await ouvrir();
  assert.equal(await mv.inputValue('#mj-qui'), 'Thomas');
  await mv.click('#mj-voir');
  assert.equal(await mv.textContent('#mj-etat'), 'Lecture des dernières saisies…');
  assert.equal(await mv.getAttribute('#mj-voir', 'aria-busy'), 'true');
  await mv.click('#mj-imp');
  await mv.evaluate(() => window.__lacherForcer());
  await mv.waitForSelector('.mj-vue');
  assert.equal(await mv.locator('.mj-boite').count(), 0, 'la boîte se ferme au départ (comme l\'impression)');
  assert.equal(await mv.evaluate(() => window.__imprimes.length), 1, 'rien d\'imprimé par l\'aperçu ; second clic ignoré');
  // mêmes blocs, mêmes lignes, mêmes compteurs, mêmes mentions que la feuille imprimée pour le même filtre
  const lirePapier = (html) => mv.evaluate((html) => {
    const d = new DOMParser().parseFromString(html, 'text/html'), t = x => x.textContent.replace(/\s+/g, ' ').trim();
    return {
      tete: [...d.querySelectorAll('.tete .t3')].map(t).filter(x => !/^Imprimée le/.test(x)),
      kpi: [...d.querySelectorAll('.kpi td')].map(x => t(x.querySelector('b')) + ' ' + t(x.querySelector('span'))),
      sections: [...d.querySelectorAll('h2')].map(t).filter(x => x !== 'Notes'),
      blocs: [...d.querySelectorAll('table.pj')].map(b => ({ nom: t(b.querySelector('.pj-t td').firstChild), compte: t(b.querySelector('.pj-t span')),
        lignes: [...b.querySelectorAll('tr[class^="l-"]')].map(r => [r.className.slice(2), t(r.querySelector('.et')), t(r.querySelector('.q')), t(r.querySelector('.d'))]) })),
      plus: [...d.querySelectorAll('table.plus tr')].map(r => r.classList.contains('gr') ? t(r) : t(r.querySelector('.qd')) + ' | ' + t(r.querySelector('.pr')) + ' ' + t(r.lastElementChild)),
      dort: [...d.querySelectorAll('ul.mini li')].map(t), rien: [...d.querySelectorAll('.rien, .avert')].map(t),
      quand: t(d.querySelector('.tete .t3'))
    };
  }, html);
  const lireVue = () => mv.evaluate(() => {
    const v = document.querySelector('.mj-vue'), t = x => x.textContent.replace(/\s+/g, ' ').trim();
    return {
      tete: [...v.querySelectorAll('.mj-tete .mj-t3')].map(t).filter(x => !/^Imprimée le/.test(x)),
      kpi: [...v.querySelectorAll('.mj-k')].map(x => t(x.querySelector('b')) + ' ' + t(x.querySelector('span'))),
      sections: [...v.querySelectorAll('.mj-h')].map(t),
      blocs: [...v.querySelectorAll('.mj-pj')].map(b => ({ nom: t(b.querySelector('header h3')), compte: t(b.querySelector('header .compteur')),
        lignes: [...b.querySelectorAll('.mj-l')].map(r => [[...r.classList].find(c => /^mj-l-/.test(c)).slice(5), t(r.querySelector('.mj-et')), t(r.querySelector('.libelle')), t(r.querySelector('.valeur'))]) })),
      plus: [...v.querySelectorAll('.mj-plus > *')].map(r => r.classList.contains('mj-gr') ? t(r) : t(r.querySelector('.mj-qd')) + ' | ' + t(r.querySelector('.mj-pr')) + ' ' + t(r.querySelector('.libelle')).slice(t(r.querySelector('.mj-pr')).length + 1)),
      dort: [...v.querySelectorAll('.mj-dort .libelle')].map(t), rien: [...v.querySelectorAll('.mj-rien, .mj-avert')].map(t),
      quand: t(v.querySelector('[data-quand]'))
    };
  });
  const p1 = await lirePapier(papier), v1 = await lireVue();
  assert.match(v1.quand, /^Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données lues à \d\d:\d\d$/, 'mêmes mentions en tête');
  delete p1.quand; const q1 = v1.quand; delete v1.quand;
  assert.deepEqual(v1, p1);
  assert.deepEqual(p1.tete, ['Lignes de @Thomas et celles sans responsable — les autres sont masquées.', 'Projets de l’affaire 24-117 · Station d\'épuration Lyon-Sud seulement.']);
  assert.ok(p1.blocs.length >= 2 && p1.blocs.some(b => b.lignes.some(l => l[0] === 'interv')), JSON.stringify(p1.blocs));
  assert.deepEqual(p1.dort, ['24-117 · DÉSODORISATION — 2 actions ouvertes, rien depuis 45 jours']);
  assert.ok(p1.plus.includes('Semaine prochaine'), JSON.stringify(p1.plus));
  // « 🖨 Imprimer » de l'aperçu : ce modèle, sans relire (mêmes mentions, aucune relecture) ; l'aperçu reste ouvert
  await mv.evaluate(() => { window.__relu = 0; const r = AP2.magasin.rafraichir; AP2.magasin.rafraichir = function () { window.__relu++; return r.apply(this, arguments); }; });
  await mv.click('.mj-vue footer button:text-is("🖨 Imprimer")');
  await mv.waitForFunction(() => window.__imprimes.length === 2);
  const papier2 = await mv.evaluate(() => window.__imprimes[1]);
  const p2 = await lirePapier(papier2);
  assert.equal(p2.quand, q1, 'le modèle de l\'aperçu, tel quel');
  delete p2.quand;
  assert.deepEqual(p2, v1);
  assert.equal(await mv.evaluate(() => window.__relu), 0, 'rien n\'est relu');
  assert.equal(await mv.locator('.mj-vue').count(), 1);
  await shot(mv, '26-ma-journee-apercu-1280');
  // la feuille imprimée elle-même, rendue (captures du parcours guidé)
  if (captures) {
    const fp = await b.newPage({ viewport: { width: 1280, height: 860 } });
    await fp.setContent(papier); await shot(fp, '27-ma-journee-feuille-1280');
    await fp.setViewportSize({ width: 390, height: 860 }); await shot(fp, '27-ma-journee-feuille-390');
    await fp.close();
  }
  // F9 : une ligne d'action mène à sa carte du Suivi, montrée et entourée ; l'aperçu se ferme
  await mv.click('.mj-vue .mj-l-retard a:has-text("Reprendre le câblage")');
  await mv.waitForSelector('.mj-vue', { state: 'detached' });
  assert.equal(await mv.evaluate(() => location.hash), '#chantier/24-117/' + ids.te + '/suivi/' + ids.cablage);
  await mv.waitForSelector('.carte-action.montree:has-text("Reprendre le câblage")');
  assert.equal(await mv.locator('.modale').count(), 0);
  // F9 : une « Intervention à suivre » mène à sa fiche ; un projet qui dort, à son Suivi
  await mv.evaluate(() => { location.hash = 'cockpit'; });
  await ouvrir();
  await mv.click('#mj-voir');
  await mv.waitForSelector('.mj-vue');
  assert.equal(await mv.getAttribute('.mj-vue .mj-dort a', 'href'), '#chantier/24-117/' + ids.de + '/suivi');
  assert.equal(await mv.getAttribute('.mj-vue .mj-plus a:has-text("Réception des grilles")', 'href').then(h => h.replace(/[^/]+$/, '')), '#chantier/24-117/' + ids.pt + '/suivi/');
  await mv.click('.mj-vue .mj-l-interv a');
  await mv.waitForSelector('.mj-vue', { state: 'detached' });
  assert.equal(await mv.evaluate(() => location.hash), '#intervention/24-117/' + ids.te + '/' + ids.fiche);
  await mv.waitForSelector('.int-fiche[data-id="' + ids.fiche + '"]');
  assert.equal(await mv.inputValue('#int-f-titre'), 'Défaut capteur de niveau LT-101');
  // Échap ferme l'aperçu, sans question
  await mv.evaluate(() => { location.hash = 'cockpit'; });
  await ouvrir();
  await mv.click('#mj-voir');
  await mv.waitForSelector('.mj-vue');
  await mv.keyboard.press('Escape');
  await mv.waitForSelector('.mj-vue', { state: 'detached' });
  assert.equal(await mv.locator('.modale').count(), 0);
  await ouvrir();
  await mv.click('#mj-voir');
  await mv.waitForSelector('.mj-vue');
  await mv.click('.mj-vue footer button:text-is("Fermer")');
  await mv.waitForSelector('.mj-vue', { state: 'detached' });
  // F9 au clavier : le piège à focus de l'aperçu compte ses liens ; depuis « 🖨 Imprimer » (focus d'ouverture), Maj+Tab
  // atteint la dernière ligne, Tab tourne par les lignes ; Entrée sur une ligne ouvre sa carte (l'aperçu se ferme)
  await ouvrir();
  await mv.click('#mj-voir');
  await mv.waitForSelector('.mj-vue');
  const focus = () => mv.evaluate(() => { const a = document.activeElement; return a.matches('a.rangee-ligne') ? 'ligne:' + a.getAttribute('data-aller') : a.tagName + ':' + a.textContent.trim(); });
  const lignesVue = await mv.$$eval('.mj-vue a.rangee-ligne', l => l.map(a => 'ligne:' + a.getAttribute('data-aller')));
  assert.ok(lignesVue.length >= 5, JSON.stringify(lignesVue));
  assert.equal(await focus(), 'BUTTON:🖨 Imprimer');
  await mv.keyboard.press('Shift+Tab');
  assert.equal(await focus(), lignesVue[lignesVue.length - 1], 'Maj+Tab depuis « Imprimer » : la dernière ligne');
  await mv.keyboard.press('Tab');
  assert.equal(await focus(), 'BUTTON:🖨 Imprimer');
  await mv.keyboard.press('Tab');
  assert.equal(await focus(), 'BUTTON:Fermer');
  await mv.keyboard.press('Tab');
  assert.equal(await focus(), lignesVue[0], 'Tab depuis « Fermer » : la première ligne, pas « Imprimer »');
  await mv.keyboard.press('Tab');
  assert.equal(await focus(), lignesVue[1]);
  assert.equal(await mv.evaluate(() => { const a = document.activeElement, c = document.querySelector('.mj-vue .corps').getBoundingClientRect(), b = a.getBoundingClientRect(); return b.top >= c.top - 0.5 && b.bottom <= c.bottom + 0.5; }), true, 'la ligne prise au clavier est dans le corps visible');
  await mv.keyboard.press('Enter');
  await mv.waitForSelector('.mj-vue', { state: 'detached' });
  assert.equal(await mv.evaluate(() => location.hash), '#' + lignesVue[1].slice(6));
  assert.equal(await mv.locator('.modale').count(), 0);
  await mv.evaluate(() => { location.hash = 'cockpit'; });
  await mv.waitForSelector('[data-journee]');
  // aperçu et feuille imprimée identiques dans les autres états du papier : un projet illisible (document du Suivi absent),
  // une affaire non lue (« Rien à signaler… incomplète »), aucune ligne (« ✓ Rien… »), plus de 30 lignes à venir (« … et N
  // autre(s) : voir le Cockpit. ») ; AP2.journee.projets est la source commune de l'impression et de l'aperçu
  const comparer = async (cas, transformer) => {
    await mv.evaluate((src) => { const f = window.__projetsOrig = window.__projetsOrig || AP2.journee.projets; AP2.journee.projets = (ctx) => (0, eval)('(' + src + ')')(f(ctx)); }, transformer.toString());
    const n = await mv.evaluate(() => window.__imprimes.length);
    await ouvrir(); await mv.click('#mj-imp');
    await mv.waitForFunction((n) => window.__imprimes.length === n + 1, n);
    const p = await lirePapier(await mv.evaluate(() => window.__imprimes[window.__imprimes.length - 1]));
    await ouvrir(); await mv.click('#mj-voir'); await mv.waitForSelector('.mj-vue');
    const v = await lireVue();
    await mv.click('.mj-vue footer button:text-is("Fermer")');
    await mv.waitForSelector('.mj-vue', { state: 'detached' });
    await mv.evaluate(() => { AP2.journee.projets = window.__projetsOrig; });
    delete p.quand; delete v.quand;
    assert.deepEqual(v, p, cas);
    return p;
  };
  const deso = '24-117 · DÉSODORISATION';
  const c1 = await comparer('projet illisible', (t) => t.map(x => x.libelle === '24-117 · DÉSODORISATION' ? Object.assign({}, x, { chantier: null }) : x));
  assert.ok(c1.blocs.length >= 2, JSON.stringify(c1.blocs));
  assert.deepEqual(c1.rien, ['⚠ Illisible, donc absent de cette feuille : ' + deso + ' (Suivi Chantier) — vérifier dans l’application.']);
  const c2 = await comparer('affaire non lue', (t) => [{ cle: '24-117', code: '24-117', projet: '', libelle: '24-117 · Station d\'épuration Lyon-Sud', affaireNonLue: true, chantier: null, interventions: null }]);
  assert.deepEqual(c2.blocs, []);
  assert.deepEqual(c2.rien, ['Rien à signaler dans ce qui a pu être lu — mais certaines lectures ont échoué (voir l’avertissement plus bas) : cette feuille est incomplète.',
    '⚠ Illisible, donc absent de cette feuille : 24-117 · Station d\'épuration Lyon-Sud (projets non lus) (Suivi Chantier, Interventions, Essais) — vérifier dans l’application.']);
  const c3 = await comparer('aucune ligne', () => []);
  assert.deepEqual(c3.blocs, []);
  assert.deepEqual(c3.rien, ['✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider, aucun essai sous réserve, aucune intervention à suivre.']);
  const c4 = await comparer('plus de 30 lignes à venir', (t) => [].concat.apply([], Array.from({ length: 40 }, (_, i) => i).map(i => t.map(x => Object.assign({}, x, { cle: x.cle + '#' + i, libelle: x.libelle + ' ' + i })))));
  assert.ok(c4.rien.some(x => /^… et \d+ autre\(s\) : voir le Cockpit\.$/.test(x)), JSON.stringify(c4.rien) + ' ' + c4.plus.length);
  assert.equal(c4.plus.filter(x => / \| /.test(x)).length, 30, 'aperçu de la semaine : 30 lignes au plus');
  // F10 : préparation du matin pas activée → « voir l’aide, Administration » (texte inchangé) mène à la section d'aide
  await mv.evaluate(() => { const d = Stockage_.dossier(Stockage_.racine(), 'Feuilles de route', true); Stockage_.fichier_(d, 'journee.json').setContent(JSON.stringify({ format: 'autopilot2-journee', version: 1, rev: 9, dernier: null, erreur: null, installation: null })); });
  await ouvrir();
  await mv.waitForSelector('#mj-etat a');
  assert.equal(await mv.textContent('#mj-etat'), 'La préparation automatique du matin n’est pas activée : c’est une étape d’installation que l’administrateur fait une fois (voir l’aide, Administration). La version à jour s’imprime quand même.');
  assert.equal(await mv.textContent('#mj-etat a'), 'voir l’aide, Administration');
  assert.equal(await mv.getAttribute('#mj-etat a', 'href'), '#aide/admin/admin-journee');
  await mv.click('#mj-etat a');
  await mv.waitForSelector('.mj-boite', { state: 'detached' });
  await mv.waitForFunction(() => location.hash === '#aide/admin/admin-journee' && document.querySelector('#aide-admin.cible #aide-admin-journee'));
  assert.equal(await mv.locator('.modale').count(), 0);
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await mv.close();
  // téléphone 390 px (Terrain), rôle lecture : boîte et aperçu lisibles, rien ne déborde, compteurs en 4 + 3, cibles de 44 px ;
  // l'aperçu s'imprime et ses lignes mènent à la carte
  const mw = await page('terrain', 390, '');
  await mw.waitForSelector('#rub-retard .rangee');
  await mw.evaluate(() => window.AP2_DEMO.parcoursJournee());
  await mw.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller('cockpit'); });
  await mw.waitForSelector('[data-journee]');
  await mw.click('[data-journee]');
  await mw.waitForSelector('#mj-pdf:not([hidden])');
  assert.equal(await mw.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'boîte : rien ne déborde');
  await shot(mw, '25-ma-journee-boite-390');
  await mw.click('#mj-voir');
  await mw.waitForSelector('.mj-vue .mj-pj');
  const deborde = await mw.evaluate(() => {
    const w = innerWidth, r = [];
    document.querySelectorAll('.mj-vue *').forEach(x => { const b = x.getBoundingClientRect(); if (b.width && (b.right > w + 0.5 || b.left < -0.5)) r.push(x.className || x.tagName); });
    const c = document.querySelector('.mj-vue .corps');
    return { r, page: document.documentElement.scrollWidth <= w, corps: c.scrollWidth <= c.clientWidth };
  });
  assert.deepEqual(deborde, { r: [], page: true, corps: true }, 'aperçu : rien ne déborde à 390 px');
  const rangs = await mw.$$eval('.mj-vue .mj-k', l => l.map(x => Math.round(x.getBoundingClientRect().top)));
  assert.equal(rangs.length, 7);
  assert.equal(new Set(rangs.slice(0, 4)).size, 1); assert.equal(new Set(rangs.slice(4)).size, 1); assert.ok(rangs[4] > rangs[0], 'compteurs en 4 + 3');
  const petits = await mw.$$eval('.mj-vue a.rangee-ligne, .mj-vue footer .btn', l => l.filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent));
  assert.deepEqual(petits, [], 'cibles de 44 px');
  await shot(mw, '26-ma-journee-apercu-390');
  await mw.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = (html) => { window.__imprimes.push(html); return Promise.resolve(); }; });
  await mw.click('.mj-vue footer button:text-is("🖨 Imprimer")');
  await mw.waitForFunction(() => window.__imprimes.length === 1);
  await mw.click('.mj-vue .mj-l-jour a:has-text("Essais boucle")');
  await mw.waitForSelector('.carte-action.montree:has-text("Essais boucle")');
  await mw.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
  assert.equal(erreurs.length, 0, erreurs.join('\n'));
  await mw.close();
}
// Rendez-vous : rattaché en un clic au projet cité par le titre (« ＋ projet ? »)
await k.click('#agenda .ag-ev:has-text("Essais boucle") button:has-text("TRAITEMENT EAUX ?")');
await k.waitForSelector('#agenda .ag-ev:has-text("Essais boucle") >> text=📌 Déjà rattaché à 24-117 · TRAITEMENT EAUX');
// « ＋ Projet » : choix sur place, refus sans projet
await k.click('#agenda .ag-ev:has-text("Consignation TGBT") button:text-is("＋ Projet")');
await k.click('#agenda .ag-ev:has-text("Consignation TGBT") button:text-is("Rattacher")');
await k.waitForSelector('#agenda >> text=⚠ Choisis le projet.');
// Rattacher un mail
await k.click('#mails .rangee:has-text("Planning des essais") [data-mail]');
await k.selectOption('#ch-projet', { label: '24-117 · TRAITEMENT EAUX' });
await k.click('.modale button:text-is("Rattacher")');
await k.waitForSelector('#mails .rangee:has-text("Planning des essais") >> text=Rattaché');
// Lever le forçage : tout de suite, sans fenêtre ; le bloc reste, avec « ＋ Poser un shunt »
await k.click('#forcages button:text-is("Lever")');
await k.waitForSelector('#forcages:has-text("Aucun forçage actif —")');
assert.equal(await k.locator('#forcages button:text-is("＋ Poser un shunt")').count(), 1);
const srv = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  return { borniers: c.actions.some(x => x.texte === 'Contrôler les borniers X12' && x.responsable === 'Paul'), rdv: c.rdv.length, mails: c.mails.length, leve: !!c.forcages[0].leve };
});
assert.deepEqual(srv, { borniers: true, rdv: 1, mails: 1, leve: true });
// ＋ Poser un shunt depuis le Cockpit : formulaire sur place (projet, adresse / mnémonique obligatoires)
await k.click('#forcages button:text-is("＋ Poser un shunt")');
await k.click('#forcages button:text-is("Poser")');
await k.waitForSelector('#forcages >> text=⚠ Choisis le projet et remplis l\'adresse / mnémonique.');
await k.selectOption('[data-ckc="sh-projet"]', { label: '24-117 · TRAITEMENT EAUX' });
await k.fill('[data-ckc="sh-adresse"]', '%M20.1');
await k.selectOption('[data-ckc="sh-type"]', { label: 'Défaut inhibé' });
assert.equal(await k.$eval('[data-ckc="sh-auteur"]', s => s.maxLength), 80, 'N7 : « Posé par » 80 caractères (v19)');
await k.fill('[data-ckc="sh-auteur"]', 'Paul @ API-02');
await k.click('#forcages button:text-is("Poser")');
await k.waitForSelector('#forcages:has-text("⚠ Forçages actifs") >> text=%M20.1');
assert.match(await k.textContent('#forcages'), /Défaut inhibé/);
assert.match(await k.textContent('#forcages'), /· par Paul @ API-02/, 'A4 : « Posé par » affiché tel quel (v19 f.auteur)');
// 📝 Journal : formulaire en tête, « — choisir — », titre et détails ; → Action : le titre devient l'action, les détails sa note
assert.equal(await k.$eval('[data-ckc="jn-projet"]', s => s.value), '');
await k.fill('[data-ckc="jn-titre"]', 'Vanne V12 fuit');
await k.click('#journal button:text-is("✎ Noter")');
await k.waitForSelector('#journal >> text=⚠ Choisis le projet et écris la note.');
await k.selectOption('[data-ckc="jn-projet"]', { label: '24-117 · TRAITEMENT EAUX' });
await k.fill('[data-ckc="jn-details"]', 'À remplacer avant les essais');
await k.press('[data-ckc="jn-titre"]', 'Enter');
await k.waitForSelector('#journal .rangee:has-text("Vanne V12 fuit") >> text=À remplacer avant les essais');
assert.match(await k.textContent('#journal .rangee:has-text("Vanne V12 fuit")'), /24-117 · TRAITEMENT EAUX · le \d\d\/\d\d \d\d:\d\d \(aujourd'hui\)/);
assert.equal(await k.$eval('[data-ckc="jn-titre"]', s => s.value), '', 'formulaire vidé après l\'envoi');
await k.click('#journal .rangee:has-text("Vanne V12 fuit") button:text-is("→ Action")');
await k.waitForFunction(() => !/Vanne V12 fuit/.test(document.querySelector('#journal').textContent), null, { timeout: 5000 });
// ✎ Noter depuis un rendez-vous rattaché : la note garde son origine
await k.click('#agenda .ag-ev:has-text("Essais boucle") button:text-is("✎ Noter")');
await k.waitForSelector('#journal >> text=À propos du rendez-vous');
await k.fill('[data-ckc="jn-titre"]', 'Client présent aux essais');
await k.press('[data-ckc="jn-titre"]', 'Enter');
await k.waitForSelector('#journal .rangee:has-text("Client présent aux essais") >> text=📅');
const promu = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }), act = c.actions.find(x => x.texte === 'Vanne V12 fuit');
  return { notes: act.notes.map(n => n.texte), origine: !!c.notes.find(n => n.texte === 'Client présent aux essais').origine.rdv };
});
assert.deepEqual(promu, { notes: ['À remplacer avant les essais'], origine: true });
// Rendez-vous déplacé dans l'agenda : signalé, la copie n'est mise à jour que sur clic
await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }), r = c.rdv[0];
  Chantier_.appliquer({ code: '24-117', projet: a.projets[1].id, rev: c.rev, op: 'op-rdv-ancien', operation: 'majRdv', id: r.id, evenement: { id: r.eventId, titre: r.titre, debut: r.debut, fin: r.fin, journee: r.journee, lieu: 'Ancien lieu' } }, { email: 'collegue@exemple.fr' });
  return AP2.magasin.rafraichir();
});
await k.waitForSelector('#agenda >> text=⚠ Déplacé dans l\'agenda — copie du projet');
await k.click('#agenda button:text-is("↻ Mettre à jour la copie")');
await k.waitForFunction(() => !/Déplacé dans l'agenda/.test(document.querySelector('#agenda').textContent), null, { timeout: 5000 });
// Suivi chantier : Saisie → Suivi → CR (déroulé v19), ouvert depuis le Cockpit sur la carte de l'action
await k.click('#rub-aujourdhui .rangee:has-text("Contrôler les borniers") a[href^="#chantier/"]');
await k.waitForSelector('#choix-chantier');
assert.match((await k.$eval('#choix-chantier', s => s.selectedOptions[0].textContent)), /TRAITEMENT EAUX/);
await k.waitForSelector('[data-onglet="suivi"][aria-selected="true"]');   // « Ouvrir » du Cockpit mène au Suivi
await k.waitForSelector('.carte-action.montree:has-text("Contrôler les borniers")');   // carte montrée (v19 ckMontrer_)
// une relecture du serveur pendant les 2,5 s reconstruit la carte : elle garde son entourage jusqu'à la fin du délai
const borniers = () => [...document.querySelectorAll('.carte-action')].find(x => /Contrôler les borniers/.test(x.textContent));
await k.evaluate((f) => { const c = eval(f)(); c.__avant = true; return AP2.magasin.rafraichir(); }, '(' + borniers + ')');
await k.waitForFunction((f) => { const c = eval(f)(); return c && !c.__avant; }, '(' + borniers + ')', { timeout: 2000 });
assert.ok(await k.evaluate((f) => eval(f)().classList.contains('montree'), '(' + borniers + ')'), 'carte reconstruite : toujours montrée');
await k.waitForSelector('.carte-action.nouveau:has-text("Contrôler les borniers")');   // aucun CR émis : tout est nouveau (texte en rouge foncé, v19)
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
assert.match(await k.textContent('#bandeau-echec'), /⚠ Envoi en échec — 24-117\. Tes saisies restent sur cet appareil/);
assert.match(await k.textContent('#badge-synchro'), /⚠ envoi en échec — toucher/);
await k.click('#statut');
await k.click('.modale button:text-is("Abandonner (effacer la photo)")');
await k.waitForSelector('.modale header:text-is("Effacer cette photo ?")');
await k.click('.modale button:text-is("Garder la photo")');
assert.equal(await k.evaluate(() => AP2.magasin.file().filter(o => o.etat === 'refusee').length), 1, 'photo toujours là après « Garder la photo »');
await k.evaluate(() => { window.AP2_REFUS = false; });
await k.click('.modale button:text-is("Réessayer")');
await k.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
assert.equal(await k.isVisible('#bandeau-echec'), false);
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
// Disposition v19 : titre et boutons, bascule, aide, bloc de la réunion (Derniers CR émis, case de dépôt), Photos, aperçu
assert.deepEqual((await k.locator('.tete-cr .cr-boutons .btn').allTextContents()).map(t => t.trim()), ['🖨 Contrôle', 'Générer CR n°1', '✎ n°']);
assert.equal(await k.locator('#ch-libelle').count(), 0, 'E46 : le libellé du CR se règle dans ☰ Gestion des projets');
assert.equal(await k.isChecked('#cr-depot-auto'), true, 'E49 : « Déposer chaque CR émis dans le Drive du projet », cochée par défaut');
assert.match(await k.textContent('.apercu-cr .cr-doc .cr-title'), /^Compte Rendu — /);
// Contrôle : même document, bandeau et pied « CONTRÔLE, NON ÉMIS », aucun numéro consommé
await k.evaluate(() => { window.__imprime = []; AP2.chantierUI.imprimerPuis = h => { window.__imprime.push(h); return Promise.resolve(); }; });
await k.click('[data-controle]');
await k.waitForFunction(() => window.__imprime.length === 1);
const ctl = await k.evaluate(() => window.__imprime[0]);
assert.match(ctl, /DOCUMENT DE CONTRÔLE — NON ÉMIS · le n°1 n’est pas consommé, rien n’est enregistré ni déposé/);
assert.match(ctl, /@bottom-center\{content:"CONTRÔLE, NON ÉMIS — CR n°1 — [^"]+" " · page " counter\(page\) " \/ " counter\(pages\)/, 'E41 : pied répété avec « page n / N »');
await k.waitForSelector('.toast:has-text("Impression de contrôle — aucun numéro consommé, rien de déposé")');
// E47 : « Générer CR n°1 » d'un clic, sans fenêtre ; imprimé, émis, déposé ; toast v19
await k.click('[data-generer]');
await k.waitForSelector('.toast:has-text("CR n°1 émis le")');
assert.equal(await k.locator('.modale').count(), 0, 'aucune fenêtre de confirmation');
await k.waitForSelector('.crj-liste >> text=📄 Réimprimer (PDF du Drive)', { timeout: 10000 });
await k.waitForSelector('#pastille-cr >> text=CR n°2');
const emisHtml = await k.evaluate(() => window.__imprime[1]);
assert.match(emisHtml, /<title>CR1 [^<]+ - [a-z]+ \d{1,2} [a-zéû]+ \d{4}<\/title>/, 'E51 : titre « CR1 <projet> - <date longue> »');
assert.match(emisHtml, /<div class="cr-crnum">CR n°1<\/div><div class="cr-edite">Édité le \d\d\/\d\d\/\d{4} à \d\d:\d\d — état du projet à cette heure<\/div>/, 'E40 : en-tête v19');
assert.match(emisHtml, /<div class="cr-presents"><b>Présents :<\/b> Damien, Thomas, M. Martin<\/div>/, 'E42');
assert.match(emisHtml, /<div class="cr-pied">CR n°1 — [^<]+<\/div><\/body>/);
const ligneCR = await k.textContent('.crj-liste li');
assert.match(ligneCR, /^CR n°1 — émis le \d\d\/\d\d\/\d{4} à \d\d:\d\d · \d+ requises? · \d+ terminées? · \d+ notes?/);
assert.match(ligneCR, /✓ PDF déposé dans Suivi chantier\/CR/);
assert.match(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.cr.emis[0].pdf.nom; }), /^chantier-CR1-TRAITEMENT-EAUX-\d{4}-\d\d-\d\d-\d\dh\d\d\.pdf$/);
await shot(k, '11-cr-emis');
// CR par responsable : tous projets confondus, non numéroté ; « Générer » efface le rouge de la personne seulement
await k.click('[data-vue-cr="resp"]');
await k.selectOption('#cr-resp', { label: 'Thomas' });
await k.waitForSelector('.apercu-cr >> text=Compte rendu — Thomas');
assert.match(await k.textContent('.apercu-cr .cr-doc'), /Tous projets confondus — 2 projets/);
assert.match(await k.textContent('.apercu-cr .cr-legende'), /premier compte rendu de Thomas/);
await shot(k, '11b-cr-responsable');
await k.click('[data-generer-resp]');   // E54 : un clic, imprimé puis rouge remis à zéro, sans fenêtre (v19)
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }); return [0, 1].every(i => { const c = Chantier_.lire({ code: '24-117', projet: a.projets[i].id }); return c.crResp && c.crResp.THOMAS; }); });
await k.waitForFunction(() => document.querySelector('.apercu-cr .cr-doc') && !document.querySelector('.apercu-cr .cr-legende'));
assert.equal(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.cr.emis.length; }), 1, 'le CR par projet n\'est pas touché');
const crSrv = await k.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id });
  return { n: c.cr.emis.length, numero: c.cr.emis[0].numero, presents: c.cr.emis[0].presents, pdf: !!c.cr.emis[0].pdf, prochain: c.cr.prochainNumero };
});
assert.deepEqual(crSrv, { n: 1, numero: 1, presents: 'Damien, Thomas, M. Martin', pdf: true, prochain: 2 });
// C4 : « ✎ n° » vers un n° déjà émis : contrôle 1 à 9999, seconde confirmation (date d'émission), puis « Prochain CR : n°1 »
await k.click('[data-vue-cr="projet"]');
await k.click('[data-numero]');
assert.match(await k.textContent('.modale'), /Numéro du prochain compte rendu pour « TRAITEMENT EAUX » :.*\(les suivants continueront à partir de lui\)/s);
await k.fill('.modale #ch-numero', '0');
await k.click('.modale button:text-is("OK")');
await k.waitForSelector('.modale .message-erreur:has-text("Un nombre entier, de 1 à 9999.")');
await k.fill('.modale #ch-numero', '1');
await k.click('.modale button:text-is("OK")');
await k.waitForSelector('.modale:has-text("Numéroter quand même ?")');
assert.match(await k.textContent('.modale:has-text("Numéroter quand même ?")'), /Le CR n°1 a déjà été émis le \d\d\/\d\d\/\d{4} à \d\d:\d\d\..*Numéroter quand même le prochain n°1 \?/s);
await k.click('.modale:has-text("Numéroter quand même ?") button:text-is("OK")');
await k.waitForSelector('.toast:has-text("Prochain CR : n°1")');
await k.waitForSelector('.avert-photos:has-text("a déjà été émis pour ce projet")');   // E52 : dit à l'écran, jamais imprimé
assert.doesNotMatch(await k.textContent('.apercu-cr .cr-doc'), /déjà été émis/);
// E38 et C1 : CR émis hors ligne → déposé tout seul au retour du réseau, avec ses valeurs ; « (n° repris volontairement) »
await k.evaluate(() => window.AP2_DEMO.reseau(true));
await k.click('[data-generer]');
await k.waitForSelector('.toast:has-text("dépôt dans le Drive au retour du réseau")');
await k.waitForSelector('.crj-liste >> text=gardé sur cet appareil, renvoyé tout seul au retour du réseau');
await k.evaluate(() => window.AP2_DEMO.reseau(false));
await k.waitForFunction(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return c.cr.emis.length === 2 && !!c.cr.emis[1].pdf; }, null, { timeout: 10000 });
assert.deepEqual(await k.evaluate(() => { const a = Affaires_.lire({ code: '24-117' }), c = Chantier_.lire({ code: '24-117', projet: a.projets[1].id }); return [c.cr.emis[1].numero, c.cr.emis[1].reprise, c.cr.prochainNumero, c.cr.emis[1].pdf.fichier === c.cr.emis[0].pdf.fichier]; }), [1, true, 2, false]);
await k.waitForSelector('.crj-liste li >> text=(n° repris volontairement)');
await k.waitForFunction(() => document.querySelectorAll('.crj-liste a.crj-lien').length === 2, null, { timeout: 5000 });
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
assert.match((await k.$eval('#choix-chantier', s => s.selectedOptions[0].textContent)), /TRAITEMENT EAUX/);
await k.waitForFunction(() => document.activeElement && document.activeElement.id === 'saisie-texte');
await k.selectOption('#choix-chantier', { label: '24-117 · BOUES' });
await k.waitForFunction(() => /BOUES/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
assert.equal(await k.locator('#choix-chantier option[value="__nouveau"]').count(), 1);

// N2 (v19 ckAvantChangement_, L1-AT-68/70/73) : un « Modifier » déplié et modifié n'est jamais perdu sans rien dire.
// Changer de projet, de page ou importer → « Modification non enregistrée sur « P » » : Enregistrer / Abandonner / Rester.
const g = await page('bureau', 1280, 'chantiers');
await g.waitForSelector('#choix-chantier');
assert.match(await g.$eval('#choix-chantier', s => s.selectedOptions[0].textContent), /24-117 · BOUES/);
const cleBoues = await g.inputValue('#choix-chantier');
await g.click('[data-onglet="suivi"]');
const carteM = '.carte-action:has-text("agitateur M-502")';
await g.click(carteM + ' [data-geste="modifier"]');
await g.fill(carteM + ' .panneau-edition input[id^="ed-desc-"]', 'Consignation de l\'agitateur M-502 (revue)');
const QN2 = '.modale header:text-is("Modification non enregistrée sur « BOUES »")';
await g.selectOption('#choix-chantier', { label: '24-117 · PRÉTRAITEMENT' });
await g.waitForSelector(QN2);
assert.match(await g.textContent('.modale .corps'), /Un « ✏ Modifier » est ouvert avec des changements\. Avant d’ouvrir « PRÉTRAITEMENT » :/);
assert.deepEqual(await g.$$eval('.modale footer button', l => l.map(x => x.textContent)), ['Enregistrer', 'Abandonner', 'Rester']);
await g.click('.modale button:text-is("Rester")');
assert.equal(await g.inputValue('#choix-chantier'), cleBoues, '« Rester » remet le sélecteur sur le projet affiché');
assert.match(await g.evaluate(() => location.hash), /\/suivi$/, "« Rester » garde l’adresse de l’onglet affiché");
const hashBoues = await g.evaluate(() => location.hash);
assert.equal(await g.inputValue(carteM + ' .panneau-edition input[id^="ed-desc-"]'), 'Consignation de l\'agitateur M-502 (revue)', 'la saisie est intacte');
// changement de page (menu, Cockpit…) : même fenêtre ; « Rester » remet l'adresse
await g.click('nav#nav >> text=Cockpit');
await g.waitForSelector(QN2);
assert.match(await g.textContent('.modale .corps'), /Avant d’ouvrir une autre page :/);
await g.keyboard.press('Escape');                                    // Échap vaut « Rester »
assert.equal(await g.evaluate(() => location.hash), hashBoues, '« Rester » remet le hash');
assert.equal(await g.locator('#rubriques').count(), 0);
assert.equal(await g.inputValue(carteM + ' .panneau-edition input[id^="ed-desc-"]'), 'Consignation de l\'agitateur M-502 (revue)');
// import JSON IA : la question vient avant toute écriture ; « Rester » : rien n'est importé
await g.click('#reglages');
await g.fill('#ia-json', JSON.stringify({ type: 'chantier_actions', project: '', actions: [{ description: 'Action venue de l\'IA', responsible: '', deadline: '', status: 'todo' }] }));
await g.click('#ia-importer');
await g.waitForSelector(QN2);
assert.match(await g.textContent('.modale .corps'), /Avant d’importer la réponse de l’IA :/);
await g.click('.modale button:text-is("Rester")');
await g.waitForSelector('#ia-message:has-text("Import annulé — rien n’a été importé : ton « ✏ Modifier » reste ouvert.")');
assert.equal(await g.locator('.carte-action:has-text("Action venue de l\'IA")').count(), 0, 'rien n\'est importé');
await g.click('#reglages');
// « Enregistrer » : le « Modifier » est enregistré, puis le projet visé s'ouvre
await g.selectOption('#choix-chantier', { label: '24-117 · PRÉTRAITEMENT' });
await g.waitForSelector(QN2);
await g.click('.modale button:text-is("Enregistrer")');
await g.waitForSelector('.carte-action:has-text("dégrilleur")');   // le projet visé est ouvert (le sélecteur l'affichait déjà)
assert.equal(await g.evaluate(() => { const a = AP2.magasin.liste(); const d = AP2.magasin.affaire('24-117'); const p = d.projets.filter(x => x.nom === 'BOUES')[0]; return AP2.magasin.chantier('24-117', p.id).actions.some(x => x.texte === 'Consignation de l\'agitateur M-502 (revue)'); }), true, 'modification enregistrée');
// sans changement dans le « Modifier » : on change de projet sans question
await g.click('[data-onglet="suivi"]');
await g.click('.carte-action:has-text("dégrilleur") [data-geste="modifier"]');
await g.selectOption('#choix-chantier', { label: '24-117 · BOUES' });
await g.waitForSelector('[data-onglet="suivi"][aria-selected="true"]');
await g.waitForSelector(carteM);
assert.equal(await g.locator('.voile').count(), 0, 'panneau ouvert sans changement : aucune question');
// « Abandonner » : la page visée s'ouvre, rien n'est enregistré
await g.click('[data-onglet="suivi"]');
await g.click(carteM + ' [data-geste="modifier"]');
await g.fill(carteM + ' .panneau-edition input[id^="ed-resp-"]', 'Brouillon');
await g.evaluate(() => { location.hash = 'cockpit'; });
await g.waitForSelector(QN2);
await g.click('.modale button:text-is("Abandonner")');
await g.waitForSelector('#rubriques .groupe');
assert.equal(await g.evaluate(() => location.hash), '#cockpit');
assert.equal(await g.evaluate(() => AP2.magasin.chantier('24-117', AP2.magasin.affaire('24-117').projets.filter(x => x.nom === 'BOUES')[0].id).actions.some(x => x.responsable === 'Brouillon')), false);

// E20 (v19 #apAffSel, L1-AT-74) : « 🗂 Affaire » sous la barre, commun au Cockpit et au Suivi chantier (ctx.affaire).
// Le sélecteur de projet ne montre que ses projets, le projet ouvert hors de l'affaire reste, « — hors affaire » ;
// un seul projet dans l'affaire : bandeau « L'ouvrir ? » (Ouvrir / Non). Filtre d'affichage, gardé sur l'appareil.
assert.equal(await g.isVisible('#choix-affaire'), true);
assert.equal(await g.textContent('#choix-affaire label'), '🗂 Affaire');
assert.deepEqual(await g.$$eval('#choix-affaire-liste option', l => l.map(x => x.textContent)), ['Toutes les affaires', '24-117 — Station d\'épuration Lyon-Sud', '25-031 — Usine d\'eau potable', '25-044 — Poste de relevage Les Saules']);
assert.equal(await g.locator('#ch-f-affaire').count(), 0, 'plus de filtre d\'affaire propre au Cockpit');
assert.match(await g.textContent('#chiffres'), /4\s*Projets/);
await g.selectOption('#choix-affaire-liste', '25-031');
await g.waitForFunction(() => /1\s*Projets/.test(document.querySelector('#chiffres').textContent));
assert.equal(await g.evaluate(() => localStorage.getItem('ap2:affaire')), '25-031');
assert.equal(await g.evaluate(() => AP2.ctx.affaire()), '25-031');
assert.deepEqual(await g.$$eval('#rubriques .intertitre', l => l.filter(x => /24-117/.test(x.textContent)).length), 0, 'le Cockpit ne montre que les projets de l\'affaire');
await g.click('nav#nav >> text=Suivi chantier');
await g.waitForSelector('#bandeau-seul:not([hidden])');
assert.deepEqual(await g.$$eval('#choix-chantier option', l => l.map(x => x.textContent)), ['24-117 · BOUES — hors affaire', '25-031 · FILTRATION', '＋ Nouveau chantier…']);
assert.match(await g.$eval('#choix-chantier', s => s.selectedOptions[0].textContent), /BOUES — hors affaire/, 'jamais basculé d\'office');
assert.equal((await g.textContent('#bandeau-seul span')), 'Un seul projet dans l’affaire 25-031 : « FILTRATION ». L’ouvrir ?');
await g.click('#bandeau-seul button:text-is("Non")');
assert.equal(await g.isVisible('#bandeau-seul'), false);
await g.click('[data-onglet="cr"]');
await g.click('[data-onglet="saisie"]');
assert.equal(await g.isVisible('#bandeau-seul'), false, '« Non » est retenu pour cette affaire');
await g.selectOption('#choix-affaire-liste', '');
await g.waitForFunction(() => document.querySelectorAll('#choix-chantier option').length === 5);
assert.equal(await g.locator('#choix-chantier option:has-text("hors affaire")').count(), 0);
await g.selectOption('#choix-affaire-liste', '25-031');
await g.waitForSelector('#bandeau-seul:not([hidden])');
await g.click('#bandeau-seul button:text-is("Ouvrir")');
await g.waitForFunction(() => /FILTRATION/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
assert.deepEqual(await g.$$eval('#choix-chantier option', l => l.map(x => x.textContent)), ['25-031 · FILTRATION', '＋ Nouveau chantier…']);
assert.equal(await g.isVisible('#bandeau-seul'), false, 'le projet est ouvert : plus rien à proposer');
// commun aux modules : le Cockpit rouvert garde l'affaire choisie (la démo efface ap2:* au rechargement)
await g.click('nav#nav >> text=Affaires');
await g.click('nav#nav >> text=Cockpit');
await g.waitForSelector('#chiffres .puce');
assert.match(await g.textContent('#chiffres'), /^\s*1\s*Projets/);
assert.equal(await g.inputValue('#choix-affaire-liste'), '25-031');
await g.close();

// A3 (v19 AT_Affaires) : « ＋ Nouveau chantier » de l'écran Affaires s'ouvre neuf, sur « ＋ Nouvelle affaire », même avec
// une affaire choisie sous la barre (le lien d'office ne vaut que depuis le Suivi chantier)
const na = await page('bureau', 1280, 'affaires');
await na.waitForSelector('#nouveau-chantier');
const affAvant = await na.evaluate(() => { const v = localStorage.getItem('ap2:affaire'); localStorage.setItem('ap2:affaire', '25-031'); return v; });
await na.click('#nouveau-chantier');
await na.waitForSelector('.modale header:text-is("＋ Nouveau chantier")');
assert.equal(await na.inputValue('#ch-affaire'), '', 'écran Affaires : formulaire neuf, sur « ＋ Nouvelle affaire »');
assert.ok(await na.isVisible('.modale .nouvelle-affaire'));
await na.click('.modale button:text-is("Fermer")');
await na.evaluate(v => { if (v === null) localStorage.removeItem('ap2:affaire'); else localStorage.setItem('ap2:affaire', v); }, affAvant);
await na.close();

// E20 (v19 prjCreerProjet_(…, lier), AT_Aide « lié d'office ») : « ＋ Nouveau chantier… » avec une affaire choisie la propose.
// N2 (v19 relireProjets_, ckAvantChangement_) : créé puis « Rester » → le sélecteur le montre, « créé, mais non ouvert » ;
// une question posée est refermée (Rester) par un AUTRE geste ; une repeinture par le code (synchronisation) est gardée.
// (entrée par le menu depuis le Cockpit : Retour a une page de l'appli où revenir, l'adresse « chantiers » n'est pas gardée)
const n = await page('bureau', 1280, 'cockpit');
await n.waitForSelector('#bandeau');
await n.click('nav#nav >> text=Suivi chantier');
await n.waitForSelector('#choix-chantier');
const cleB = await n.inputValue('#choix-chantier');
assert.match(await n.$eval('#choix-chantier', s => s.selectedOptions[0].textContent), /BOUES/);
await n.selectOption('#choix-affaire-liste', '25-031');
await n.selectOption('#choix-chantier', '__nouveau');
await n.waitForSelector('.modale header:text-is("＋ Nouveau chantier")');
assert.equal(await n.inputValue('#ch-affaire'), '25-031', 'l’affaire choisie sous la barre est proposée');
assert.equal(await n.isVisible('.modale .nouvelle-affaire'), false);
assert.notEqual(await n.inputValue('#ch-projet'), '', 'nom de projet proposé depuis cette affaire');
await n.click('.modale button:text-is("Fermer")');
await n.selectOption('#choix-affaire-liste', '');
await n.waitForFunction(() => document.querySelectorAll('#choix-chantier option').length === 5);
// créé pendant un « Modifier » modifié, puis « Rester »
await n.click('[data-onglet="suivi"]');
const EDN = carteM + ' .panneau-edition input[id^="ed-desc-"]';
await n.click(carteM + ' [data-geste="modifier"]');
await n.fill(EDN, 'Agitateur M-502 (brouillon)');
await n.selectOption('#choix-chantier', '__nouveau');
await n.waitForSelector('.modale header:text-is("＋ Nouveau chantier")');
await n.selectOption('#ch-affaire', '25-044');
await n.fill('#ch-projet', 'NOUVEAU-P');
await n.click('.modale button:text-is("Créer le chantier")');
await n.waitForSelector(QN2);
assert.match(await n.textContent('.modale .corps'), /Avant d’ouvrir « NOUVEAU-P » :/);
await n.click('.modale button:text-is("Rester")');
await n.waitForSelector('.toast:has-text("Projet « NOUVEAU-P » créé, mais non ouvert : tu restes sur « BOUES »")');
assert.ok((await n.$$eval('#choix-chantier option', l => l.map(x => x.textContent))).includes('25-044 · NOUVEAU-P'), 'le sélecteur montre le projet créé');
assert.equal(await n.inputValue('#choix-chantier'), cleB);
assert.equal(await n.inputValue(EDN), 'Agitateur M-502 (brouillon)', 'la saisie est intacte');
// question de l'import JSON IA ouverte, puis retour arrière : elle est refermée (rien d'importé), la question du départ la remplace
await n.click('#reglages');
await n.fill('#ia-json', JSON.stringify({ type: 'chantier_actions', project: '', actions: [{ description: 'Action IA remplacée', responsible: '', deadline: '', status: 'todo' }] }));
await n.click('#ia-importer');
await n.waitForSelector('.modale .corps:has-text("Avant d’importer la réponse de l’IA :")');
await n.goBack({ waitUntil: 'commit' });
await n.waitForSelector('.modale .corps:has-text("Avant d’ouvrir une autre page :")');
assert.equal(await n.locator('.modale').count(), 1, 'une seule question : celle du départ');
assert.equal(await n.textContent('#ia-message'), 'Import annulé — rien n’a été importé : ton « ✏ Modifier » reste ouvert.');
await n.click('.modale button:text-is("Rester")');
assert.equal(await n.locator('.modale').count(), 0);
assert.equal(await n.locator('.carte-action:has-text("Action IA remplacée")').count(), 0, 'rien n’est importé');
assert.equal(await n.inputValue(EDN), 'Agitateur M-502 (brouillon)');
// conflit résolu dans « Synchronisation » pendant ce « Modifier » : la repeinture demande d'abord
const conflit = async () => {
  await n.evaluate(() => window.AP2_DEMO.reseau(true));
  await n.evaluate(() => { const d = AP2.magasin.affaire('24-117'); return AP2.magasin.ecrire('modifier', { code: '24-117', rev: d.rev, champs: { client: 'Moi hors ligne' } }).catch(e => e.message); });
  await n.evaluate(() => window.AP2_DEMO.collegue('24-117'));
  await n.evaluate(() => window.AP2_DEMO.reseau(false));
  await n.waitForFunction(() => AP2.magasin.file().some(o => o.etat === 'conflit'), null, { timeout: 10000 });
};
await conflit();
const hashSuivi = await n.evaluate(() => location.hash);
assert.match(hashSuivi, /\/suivi$/);                               // onglet changé sans repeindre : l'adresse d'ouverture était /saisie
await n.click('#statut');
await n.click('.modale [data-choix="abandonner"]');
await n.waitForSelector('.modale .corps:has-text("Avant de recharger « BOUES » :")');
await n.click('.modale button:text-is("Rester")');
assert.equal(await n.inputValue(EDN), 'Agitateur M-502 (brouillon)', 'rien n’est repeint sous la saisie');
assert.equal(await n.evaluate(() => location.hash), hashSuivi, '« Rester » garde l’adresse de l’onglet affiché');
assert.equal(await n.getAttribute('[data-onglet="suivi"]', 'aria-selected'), 'true');
// même adresse que la page peinte (ouverte directement sur /suivi) : la question vient aussi ; « Abandonner » repeint
await n.click(carteM + ' [data-edition-annuler]');
await n.evaluate(h => { location.hash = h.replace(/\/suivi$/, '/cr'); }, hashSuivi);
await n.waitForSelector('[data-onglet="cr"][aria-selected="true"]');
await n.evaluate(h => { location.hash = h; }, hashSuivi);
await n.waitForSelector(carteM);
await conflit();
await n.click(carteM + ' [data-geste="modifier"]');
await n.fill(EDN, 'Agitateur M-502 (perdu ?)');
await n.click('#statut');
await n.click('.modale [data-choix="reappliquer"]');
await n.waitForSelector('.modale .corps:has-text("Avant de recharger « BOUES » :")');
await n.click('.modale button:text-is("Abandonner")');
await n.waitForFunction(() => !document.querySelector('.panneau-edition'));
assert.equal(await n.evaluate(() => location.hash), hashSuivi);
await n.close();

// Écran Suivi chantier avec un réseau lent (Apps Script répond en une à deux secondes) : réponses tardives, saisies en cours
const r = await page('bureau', 1280, 'chantiers');
await r.waitForSelector('#choix-chantier');
const SRV = `var a = Affaires_.lire({ code: '24-117' }), prj = i => a.projets[i].id, lire = i => Chantier_.lire({ code: '24-117', projet: prj(i) });`;   // var : visible hors de eval
const collegue = (texte, i = 1) => r.evaluate(([s, texte, i]) => { eval(s); const c = lire(i); Chantier_.appliquer({ code: '24-117', projet: prj(i), rev: c.rev, op: 'op-col-' + Math.random().toString(36).slice(2), operation: 'ajouterAction', texte, responsable: 'Thomas' }, { email: 'collegue@exemple.fr' }); }, [SRV, texte, i]);
const lenteur = ms => r.evaluate(ms => {
  window.__brut = window.__brut || AP2.rpcBrut;
  const brut = window.__brut, attendre = v => new Promise(ok => setTimeout(() => ok(v), ms));
  AP2.rpcBrut = (d, a, x) => { const p = brut(d, a, x); return d === 'chantier' && a !== 'lire' && a !== 'lirePhoto' && ms ? p.then(attendre, e => attendre().then(() => { throw e; })) : p; };
}, ms);
await r.selectOption('#choix-chantier', { label: '24-117 · TRAITEMENT EAUX' });
await r.waitForFunction(() => /TRAITEMENT/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
await r.click('[data-onglet="suivi"]');
const LT = '.carte-action:has-text("LT-101")', V410 = '.carte-action:has-text("V-410")';
await r.waitForSelector(LT);
await r.click(LT + ' [data-notes]');
await r.click(V410 + ' [data-notes]');
await lenteur(1200);
// Constat 24 : la note part une seule fois ; le champ est vidé ou bloqué pendant l'envoi, un 2e Entrée ne renvoie rien
const noteLT = LT + ' .saisie-note:not([data-reponse-a]) input', noteV = V410 + ' .saisie-note:not([data-reponse-a]) input';
await r.fill(noteLT, 'Note unique');
await r.press(noteLT, 'Enter');
await r.waitForTimeout(150);
{ const i = await r.$(noteLT); if (i) await i.evaluate(x => x.form.requestSubmit()); }   // 2e Entrée pendant l'envoi
// Constat 23 : on tape aussitôt dans la note d'une autre carte ; la réponse du serveur ne doit ni effacer ni déplacer
await r.click(noteV);
await r.keyboard.type('Texte en cours de frappe');
await r.waitForFunction(s => { eval(s); return lire(1).actions.find(x => /LT-101/.test(x.texte)).notes.length > 0; }, SRV, { timeout: 5000 });
await r.waitForTimeout(1600);   // réponse reçue : la repeinture attend que l'on quitte le champ
assert.equal(await r.inputValue(noteV), 'Texte en cours de frappe', 'la frappe en cours survit à la repeinture');
assert.equal(await r.evaluate(() => { const a = document.activeElement; return !!(a && a.closest('.carte-action') && /V-410/.test(a.closest('.carte-action').textContent)); }), true, 'le curseur reste dans le champ où l\'on tape');
assert.deepEqual(await r.evaluate(s => { eval(s); return lire(1).actions.find(x => /LT-101/.test(x.texte)).notes.map(n => n.texte); }, SRV), ['Note unique'], 'une seule note enregistrée');
assert.equal(await r.locator('.toast:has-text("pas été enregistrés")').count(), 0, 'aucun faux message d\'échec');
await r.fill(noteV, '');
await r.evaluate(() => document.activeElement.blur());
await r.waitForSelector(LT + ' .fil-notes >> text=Note unique', { timeout: 3000 });   // repeinte une fois le champ quitté
assert.equal(await r.inputValue(noteLT), '', 'la note envoyée ne reste pas dans le champ');
// Constat 19 : une réponse tardive du chantier A ne repeint pas la vue du chantier B
await r.check(LT + ' input[data-fait]');
await r.waitForTimeout(100);
await r.selectOption('#choix-chantier', { label: '24-117 · BOUES' });
await r.waitForFunction(() => /BOUES/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
await r.click('[data-onglet="suivi"]');
await r.waitForSelector('.carte-action:has-text("M-502")');
await r.waitForTimeout(1800);
assert.deepEqual(await r.$$eval('.carte-action .texte-action', l => l.map(x => x.textContent).filter(t => /LT-101|P-301|V-410/.test(t))), [], 'la vue Boues n\'affiche pas les cartes de Traitement eaux');
await lenteur(0);
// Constat 27 : dans « Modifier », glisser du texte ou coller texte + image dans un champ reste du texte
await r.selectOption('#choix-chantier', { label: '24-117 · TRAITEMENT EAUX' });
await r.waitForFunction(() => /TRAITEMENT/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
await r.click('[data-onglet="suivi"]');
await r.click(V410 + ' [data-geste="modifier"]');
await r.waitForSelector('[data-edition] input[id^="ed-desc-"]');
const gestesTexte = await r.evaluate(async () => {
  const ta = document.querySelector('[data-edition] input[id^="ed-desc-"]'), dt = new DataTransfer();
  dt.setData('text/plain', 'texte glissé');
  const over = ta.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  const drop = ta.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  const cb = new DataTransfer();
  cb.setData('text/plain', 'Tableau copié depuis un tableur');
  const c = document.createElement('canvas'); c.width = 4; c.height = 4;
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  cb.items.add(new File([blob], 'image.png', { type: 'image/png' }));
  const colle = ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cb, bubbles: true, cancelable: true }));
  await new Promise(ok => setTimeout(ok, 400));
  return { over, drop, colle, toastNok: [...document.querySelectorAll('.toast.nok')].some(t => /pas une image/.test(t.textContent)) };
});
assert.deepEqual(gestesTexte, { over: true, drop: true, colle: true, toastNok: false }, 'texte glissé ou collé laissé au navigateur');
await r.click('[data-edition] [data-edition-annuler]');
assert.equal(await r.locator('[data-edition]').count(), 0);
assert.equal(await r.evaluate(s => { eval(s); return (lire(1).actions.find(x => /V-410/.test(x.texte)).photos || []).length; }, SRV), 0, 'pas de photo ajoutée par un collage de texte');
// C3 (v19 AT-F04/F06 : fusion) : un collègue a écrit depuis l'affichage. La vue est relue et le geste rejoué sur la
// version à jour : rien n'est perdu, ni le geste ni l'écriture du collègue, et aucune fenêtre de conflit ne s'ouvre
await collegue('Action du collègue pendant la modification');
await r.click(V410 + ' [data-geste="modifier"]');
await r.waitForSelector('[data-edition] input[id^="ed-desc-"]');
await r.fill('[data-edition] input[id^="ed-desc-"]', 'Vanne V-410 : texte gardé malgré le collègue');
await r.click('[data-edition] [data-edition-enregistrer]');
await r.waitForFunction(() => !document.querySelector('[data-edition]'), null, { timeout: 5000 });
assert.deepEqual(await r.evaluate(s => { eval(s); const c = lire(1); return [c.actions.some(x => /texte gardé malgré le collègue/.test(x.texte)), c.actions.some(x => /pendant la modification/.test(x.texte))]; }, SRV), [true, true]);
await r.waitForSelector('.carte-action:has-text("Action du collègue pendant la modification")', { timeout: 5000 });   // vue relue
await collegue('Autre action du collègue');
if (!(await r.$(noteLT))) await r.click(LT + ' [data-notes]');
await r.fill(noteLT, 'Note gardée malgré le collègue');
await r.press(noteLT, 'Enter');
await r.waitForFunction(s => { eval(s); return lire(1).actions.find(x => /LT-101/.test(x.texte)).notes.some(n => /gardée malgré le collègue/.test(n.texte)); }, SRV, { timeout: 5000 });
await r.waitForSelector('.carte-action:has-text("Autre action du collègue")', { timeout: 5000 });
assert.equal(await r.locator('.toast.nok').count(), 0, 'aucun message de refus');
await r.fill(noteLT, '');
// Constats 7, 21, 22 et E54 : CR par responsable. En ligne, on relit avant de composer ; comme en v19, « Générer » imprime
// d'un clic et le rouge est remis à zéro dès l'impression lancée, pour ce qui a été imprimé seulement (référence = date
// serveur de la copie imprimée, pas l'heure de l'appareil) ; impression refusée : rien n'est remis à zéro.
await r.click('[data-onglet="cr"]');
await r.click('[data-vue-cr="resp"]');
await r.selectOption('#cr-resp', { label: 'Thomas' });
await r.waitForSelector('.apercu-cr >> text=Compte rendu — Thomas');
await collegue('Action du collègue avant impression');          // la copie de l'appareil est maintenant périmée
await r.evaluate(() => { window.__imprime = []; window.__echec = false; window.__pendant = null; AP2.chantierUI.imprimerPuis = h => { window.__imprime.push(h); const f = window.__pendant; window.__pendant = null; return (f ? f() : Promise.resolve()).then(() => window.__echec ? Promise.reject(new Error('Impression refusée par le navigateur.')) : undefined); }; });
const crResp = () => r.evaluate(s => { eval(s); return [0, 1].map(i => (lire(i).crResp || {}).THOMAS || null); }, SRV);
// impression en échec : rien n'est remis à zéro, et c'est dit
await r.evaluate(() => { window.__echec = true; });
await r.click('[data-generer-resp]');
await r.waitForSelector('.toast:has-text("pas été remis à zéro")');
assert.equal(await r.locator('.modale').count(), 0, 'aucune fenêtre autour de « Générer » (v19)');
assert.deepEqual(await crResp(), [null, null], 'impression en échec : rouge gardé');
assert.match(await r.evaluate(() => window.__imprime[0] || ''), /Action du collègue avant impression/, 'en ligne, la copie est relue avant de composer');
assert.match(await r.evaluate(() => window.__imprime[0] || ''), /@bottom-center\{content:"Compte rendu — Thomas — [^"]+" " · page "/, 'E41 : pied du CR par responsable');
// impression lancée ; pendant ce temps un collègue ajoute une action (CONFLIT au premier envoi) : elle reste rouge
await r.evaluate(() => { window.__echec = false; });
await r.evaluate(s => { eval(s); window.__pendant = () => { const d = lire(1); Chantier_.appliquer({ code: '24-117', projet: prj(1), rev: d.rev, op: 'op-tardif-0001', operation: 'ajouterAction', texte: 'Ajout tardif non imprimé', responsable: 'Thomas' }, { email: 'collegue@exemple.fr' }); return Promise.resolve(); }; }, SRV);
await r.click('[data-generer-resp]');
await r.waitForSelector('.toast:has-text("rouge remis à zéro")', { timeout: 8000 });
const apres = await r.evaluate(s => {
  eval(s);
  const chantiers = [0, 1].map(i => ({ code: '24-117', projet: prj(i), nom: String(i), doc: lire(i) }));
  const c = CHANTIER_.contenuCRResponsable(chantiers, 'THOMAS', AP2.magasin.aujourdhui(), new Date().toISOString());
  const lignes = [].concat(...c.projets.map(p => p.requises));
  const rouge = t => (lignes.find(l => l.texte === t) || {}).nouveau;
  // A1 : l'appareil envoie les ids imprimés (vus) ; le serveur garde aussi son heure (ref)
  const idDe = t => (lignes.find(l => l.texte === t) || {}).id;
  const e1 = (chantiers[1].doc.crResp || {}).THOMAS || {};
  const vus = Array.isArray(e1.vus) ? e1.vus : [];
  return { crResp: chantiers.map(x => !!(x.doc.crResp && x.doc.crResp.THOMAS)), imprime: rouge('Action du collègue avant impression'), tardif: rouge('Ajout tardif non imprimé'),
    vus: [vus.includes(idDe('Action du collègue avant impression')), vus.includes(idDe('Ajout tardif non imprimé')), !!e1.ref] };
}, SRV);
assert.deepEqual(apres, { crResp: [true, true], imprime: false, tardif: true, vus: [true, false, true] }, 'seul ce qui a été imprimé perd son rouge');
// Constat 10 : une affaire en cours non préchargée (au-delà de 60) est signalée, puis lue avant l'impression
await r.evaluate(() => {
  const u = { email: 'collegue@exemple.fr' };
  let d = Affaires_.creer({ code: '25-300', nom: 'Hors préchargement', op: 'op-hors-pre-1' }, u);
  d = Affaires_.ajouterProjet({ code: '25-300', rev: d.rev, nom: 'Automatisme', op: 'op-hors-pre-2' }, u);
  Chantier_.appliquer({ code: '25-300', projet: d.projets[0].id, rev: 0, op: 'op-hors-pre-3', operation: 'ajouterAction', texte: 'Action de Thomas sur l\'affaire non préchargée', responsable: 'Thomas' }, u);
  const brut = window.__brut || AP2.rpcBrut;
  AP2.rpcBrut = (dd, a, x) => brut(dd, a, x).then(t => { if (dd === 'affaires' && a === 'tout') { delete t.docs['25-300']; Object.keys(t.chantiers).forEach(k => { if (/^chantier:25-300\//.test(k)) delete t.chantiers[k]; }); t.tronque = true; } return t; });
});
await r.evaluate(() => AP2.magasin.rafraichir());
await r.evaluate(() => window.AP2_DEMO.reseau(true));
await r.click('[data-vue-cr="projet"]');
await r.click('[data-vue-cr="resp"]');
await r.selectOption('#cr-resp', { label: 'Thomas' });
await r.waitForSelector('.avert-non-lus:not([hidden])');
assert.match(await r.textContent('.avert-non-lus'), /25-300/);
// hors ligne, l'affaire ne peut pas être lue : « Imprimer quand même ? » (v19), Annuler → rien d'imprimé
await r.evaluate(() => { window.__imprime = []; });
await r.click('[data-generer-resp]');
await r.waitForSelector('.modale:has-text("Imprimer quand même ?")');
assert.match(await r.textContent('.modale'), /25-300.*leurs actions manqueront à ce compte rendu/s);
await r.click('.modale button:text-is("Annuler")');
assert.equal(await r.evaluate(() => window.__imprime.length), 0);
await r.evaluate(() => window.AP2_DEMO.reseau(false));
await r.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
await r.click('[data-generer-resp]');
await r.waitForFunction(() => window.__imprime.length === 1, null, { timeout: 8000 });
assert.match(await r.evaluate(() => window.__imprime[0] || ''), /affaire non préchargée/, 'l\'affaire non préchargée est lue avant de composer');
assert.equal(await r.locator('.modale').count(), 0, 'tout a été lu : pas de question');

// U1 : affaire dont le document est chargé mais pas un de ses chantiers (lecture en échec, fiche ouverte seule) :
// le projet est nommé dans le bandeau, puis son chantier est lu (sans relire l'affaire) avant l'impression
await r.evaluate(() => {
  const u = { email: 'collegue@exemple.fr' };
  let d = Affaires_.creer({ code: '25-301', nom: 'Chantier non lu', op: 'op-non-lu-1' }, u);
  d = Affaires_.ajouterProjet({ code: '25-301', rev: d.rev, nom: 'Régulation', op: 'op-non-lu-2' }, u);
  Chantier_.appliquer({ code: '25-301', projet: d.projets[0].id, rev: 0, op: 'op-non-lu-3', operation: 'ajouterAction', texte: 'Action de Thomas sur le chantier non lu', responsable: 'Thomas' }, u);
  const brut = AP2.rpcBrut;
  window.__lectures = [];
  AP2.rpcBrut = (dd, a, x) => { window.__lectures.push(dd + '.' + a + ':' + ((x && x.code) || '')); return brut(dd, a, x).then(t => { if (dd === 'affaires' && a === 'tout') Object.keys(t.chantiers).forEach(k => { if (/^chantier:25-301\//.test(k)) delete t.chantiers[k]; }); return t; }); };
});
await r.evaluate(() => AP2.magasin.rafraichir());
await r.evaluate(() => window.AP2_DEMO.reseau(true));
await r.click('[data-vue-cr="projet"]');
await r.click('[data-vue-cr="resp"]');
await r.selectOption('#cr-resp', { label: 'Thomas' });
await r.waitForSelector('.avert-non-lus:not([hidden])');
assert.match(await r.textContent('.avert-non-lus'), /25-301 · RÉGULATION/, 'le projet non lu est nommé dans le bandeau');
await r.evaluate(() => window.AP2_DEMO.reseau(false));
await r.waitForSelector('#statut:has-text("Synchronisé")', { timeout: 10000 });
await r.evaluate(() => { window.__imprime = []; window.__lectures = []; });
await r.click('[data-generer-resp]');
await r.waitForFunction(() => window.__imprime.length === 1, null, { timeout: 8000 });
assert.match(await r.evaluate(() => window.__imprime[0] || ''), /chantier non lu/, 'le chantier manquant est lu avant de composer');
assert.equal(await r.evaluate(() => window.__lectures.filter(l => l === 'affaires.lire:25-301').length), 0, 'l\'affaire déjà chargée n\'est pas relue');
// U2 : suppression d'une photo encore citée par un CR émis : la fenêtre ne promet pas la corbeille, et l'avertissement
// du serveur (fichier laissé dans Drive) est affiché
await r.click('[data-vue-cr="projet"]');
await r.click('[data-onglet="suivi"]');
await r.waitForSelector(V410);
const [choixR] = await Promise.all([r.waitForEvent('filechooser'), r.click(V410 + ' [data-photo-prendre="galerie"]')]);
await choixR.setFiles({ name: 'v410.png', mimeType: 'image/png', buffer: image });
await r.waitForFunction(s => { eval(s); const p = (lire(1).actions.find(x => /V-410/.test(x.texte)).photos || [])[0]; return p && !!p.fichier; }, SRV, { timeout: 10000 });
await r.evaluate(s => { eval(s); Chantier_.appliquer({ code: '24-117', projet: prj(1), rev: lire(1).rev, op: 'op-u2-emis-cr01', operation: 'emettreCR' }, { email: 'collegue@exemple.fr' }); }, SRV);
await r.evaluate(() => AP2.magasin.rafraichir());
await r.waitForSelector(V410 + ' .vignette .retirer');
await r.click(V410 + ' .vignette .retirer');
assert.match(await r.textContent('.modale'), /compte rendu émis/, 'la fenêtre dit quand le fichier reste dans Drive');
await r.click('.modale button:text-is("Supprimer")');
await r.waitForSelector('.toast:has-text("un compte rendu émis la cite encore")', { timeout: 5000 });
assert.equal(await r.evaluate(s => { eval(s); return (lire(1).actions.find(x => /V-410/.test(x.texte)).photos || []).length; }, SRV), 0);
// Terrain sur téléphone : apparence par défaut du terrain
// Suivi chantier conforme à la v19 : Saisie (responsable, échéance), sections, pastilles, ↩ / Ctrl+Z, Modifier sous la
// carte, suppression sans fenêtre, rendez-vous (✎ Noter, → Action, ✕), menu ☰ (sauvegarde, import JSON IA)
const s = await page('bureau', 1280, 'chantiers');
await s.waitForSelector('#choix-chantier');
await s.selectOption('#choix-chantier', { label: '24-117 · TRAITEMENT EAUX' });
await s.waitForFunction(() => /TRAITEMENT/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
const SRV2 = `var a = Affaires_.lire({ code: '24-117' }), prj = a.projets[1].id, lire = () => Chantier_.lire({ code: '24-117', projet: prj });`;
assert.match(await s.textContent('.saisie-terrain'), /Saisie rapide/);
assert.match(await s.textContent('.saisie-terrain .aide-saisie'), /\/a action · \/i info · @Nom responsable · #jj\/mm échéance/);
assert.equal(await s.locator('.groupe:has-text("Ajouté cette session")').count(), 0, 'masqué tant que rien n\'est ajouté');
await s.click('.saisie-terrain [data-type="info"]');
assert.equal(await s.isVisible('#saisie-resp'), false, 'Info : ni responsable ni échéance (v19)');
assert.equal(await s.getAttribute('#saisie-texte', 'placeholder'), 'Ex : Décision validée : passage en tranchée ouverte côté nord');
await s.click('.saisie-terrain [data-type="action"]');
await s.fill('#saisie-texte', 'Relever les compteurs');
await s.fill('#saisie-resp', 'Paul');
await s.fill('#saisie-echeance', '2030-01-15');
await s.press('#saisie-texte', 'Enter');
await s.waitForSelector('.toast:has-text("Action ajoutée ✓")');
await s.waitForSelector('.groupe:has-text("Ajouté cette session") >> text=Relever les compteurs');
assert.equal(await s.inputValue('#saisie-resp'), '', 'champs vidés après l\'ajout');
assert.deepEqual(await s.evaluate(x => { eval(x); const c = lire().actions.find(z => z.texte === 'Relever les compteurs'); return [c.responsable, c.echeance]; }, SRV2), ['Paul', '2030-01-15']);
await s.fill('#saisie-texte', '/action Contrôler @O\'Neil');
await s.press('#saisie-texte', 'Enter');
await s.waitForSelector('.groupe:has-text("Ajouté cette session") >> text=@O\'Neil');
// Suivi : sections dans l'ordre de la v19 (une seule colonne)
await s.click('[data-onglet="suivi"]');
await s.waitForSelector('.suivi-pile');
assert.deepEqual(await s.$$eval('.suivi-pile > *', l => l.map(x => x.querySelector('h3') ? x.querySelector('h3').textContent : x.className)),
  ['pile chiffres', '⚠ Forçages actifs', 'Actions actives', 'Journal de bord']);
assert.match(await s.textContent('.chiffres'), /Ouvertes.*En retard.*Terminé/);
const registre = await s.textContent('.suivi-registre');
assert.match(registre, /%I0\.4 = 1/); assert.match(registre, /Shunt · Pompe relevage P-301 · API-02/); assert.match(registre, /Depuis le \d\d\/\d\d\/\d{4} \d\d:\d\d · par Thomas · Défaut pompe/);
assert.match(registre, /📝 Notes du journal à traiter/); assert.match(registre, /Le client souhaite décaler la réunion/);
assert.equal(await s.locator('.suivi-registre button').count(), 0, 'forçages et notes en lecture (poser, lever : Cockpit)');
assert.equal(await s.locator('details.archives').count(), 0, 'pas d\'archives : pas de section');
// Pastille v19 : « En retard » ; ordre v19 (retard d'abord)
const LT2 = '.carte-action:has-text("P-301")';
assert.equal((await s.textContent(LT2 + ' [data-cycle]')).trim(), 'En retard');
assert.match(await s.textContent(LT2 + ' .meta-action'), /⚠ /);
assert.match(await s.$eval('.liste-actions .carte-action', c => c.textContent), /P-301/);
assert.equal((await s.textContent('.carte-action:has-text("LT-101") [data-cycle]')).trim(), 'À valider');
// Case « Terminée » : toast v19, pastille « Terminé » ; ↩ remet l'action
await s.check(LT2 + ' input[data-fait]');
await s.waitForSelector('.toast:has-text("Terminée ✓ — ↩ pour annuler")');
await s.waitForSelector(LT2 + ' [data-cycle]:text-is("Terminé")');
assert.equal(await s.$eval('.liste-actions .carte-action', c => /P-301/.test(c.textContent)), true, 'ordre figé 4 s après l\'appui (v19 geler_)');
await s.click('#annuler');
await s.waitForSelector('.toast:has-text("Annulé ✓")');
await s.waitForFunction(x => { eval(x); return lire().actions.find(z => /P-301/.test(z.texte)).statut === 'a-faire'; }, SRV2);
// Suppression sans fenêtre, rattrapée par Ctrl+Z
const RC = '.carte-action:has-text("Relever les compteurs")';
await s.click(RC + ' [data-geste="supprimer"]');
await s.waitForSelector('.toast:has-text("Supprimé — ↩ pour annuler")');
assert.equal(await s.locator('.modale').count(), 0, 'pas de fenêtre de confirmation (v19)');
await s.waitForFunction(() => !document.querySelector('.carte-action[data-carte-el]') || ![...document.querySelectorAll('.carte-action')].some(c => /Relever les compteurs/.test(c.textContent)));
await s.evaluate(() => document.activeElement && document.activeElement.blur());
await s.keyboard.press('Control+z');
await s.waitForSelector(RC);
assert.deepEqual(await s.evaluate(x => { eval(x); const c = lire().actions.find(z => z.texte === 'Relever les compteurs'); return c && [c.responsable, c.echeance]; }, SRV2), ['Paul', '2030-01-15']);
// Modifier : panneau sous la carte (v19), sans statut ; « Modifié ✓ »
await s.click(RC + ' [data-geste="modifier"]');
await s.waitForSelector(RC + ' [data-edition]');
assert.deepEqual(await s.$$eval(RC + ' .ligne-edition span', l => l.map(x => x.textContent)), ['Description', 'Responsable', 'Échéance']);
await s.fill(RC + ' input[id^="ed-resp-"]', 'Julie');
await s.click(RC + ' [data-edition-enregistrer]');
await s.waitForSelector('.toast:has-text("Modifié ✓")');
await s.waitForFunction(x => { eval(x); return lire().actions.find(z => z.texte === 'Relever les compteurs').responsable === 'Julie'; }, SRV2);
// Rendez-vous rattaché : ✎ Noter (note liée), → Action, ✕ détacher (↩ le remet)
await s.evaluate(x => { eval(x); const c = lire(); Chantier_.appliquer({ code: '24-117', projet: prj, rev: c.rev, op: 'op-rdv-test', operation: 'rattacherRdv', evenement: { id: 'evt-x', titre: 'Réunion de chantier', debut: '2030-01-10T09:00:00.000Z', fin: '2030-01-10T10:30:00.000Z', lieu: 'Saint-Fons' } }, { email: 'collegue@exemple.fr' }); }, SRV2);
await s.selectOption('#choix-chantier', { label: '24-117 · BOUES' });
await s.waitForFunction(() => /BOUES/.test(document.querySelector('#choix-chantier').selectedOptions[0].textContent));
await s.selectOption('#choix-chantier', { label: '24-117 · TRAITEMENT EAUX' });
await s.waitForSelector('.groupe:has-text("📅 Rendez-vous") >> text=Réunion de chantier', { timeout: 5000 });
assert.deepEqual(await s.$$eval('.suivi-pile > *', l => l.map(x => x.querySelector('h3') ? x.querySelector('h3').textContent : x.className)).then(t => t.slice(2, 5)), ['Actions actives', '📅 Rendez-vous', 'Journal de bord']);
assert.match(await s.textContent('.rdv-chantier'), /10\/01\/2030 \d\d:\d\d–\d\d:\d\d · 📍 Saint-Fons/);
await s.click('[data-rdv-noter]');
await s.fill('#rdv-titre', 'Prévoir la nacelle');
await s.click('[data-rdv-envoyer]');
await s.waitForSelector('.rdv-chantier >> text=📝 Prévoir la nacelle');
await s.click('.rdv-chantier [data-rdv-promouvoir]');
await s.waitForSelector('.rdv-chantier >> text=→ action : Prévoir la nacelle');
await s.waitForSelector('.carte-action:has-text("Prévoir la nacelle")');
await s.click('[data-rdv-detacher]');
await s.waitForFunction(() => !document.querySelector('.rdv-chantier'));
await s.click('#annuler');
await s.waitForSelector('.rdv-chantier >> text=Réunion de chantier');
// Menu ☰ : sauvegarde .json, import JSON IA (validé en entier avant d'écrire)
await s.click('#reglages');
assert.match(await s.textContent('#panneau-reglages'), /Sauvegarde \/ Restauration.*Import JSON IA \(Gemini\).*Gestion des projets/s);
// N5 : les textes disent ce que fait la v2 (projet ouvert, photos en référence, journal de l'affaire), pas la v19
const reglages = await s.textContent('#panneau-reglages');
assert.match(reglages, /Exporter ce projet .*photos : référence seulement/);
assert.match(reglages, /Historique : le journal de l'affaire \(revenir à une version précédente : plus tard\)/);
assert.match(reglages, /La sauvegarde contient le projet ouvert/);
assert.doesNotMatch(reglages, /Exporter toutes les données|tous tes projets|pour tout récupérer|versions gardées par le serveur/);
const [telech] = await Promise.all([s.waitForEvent('download'), s.click('#exporter')]);
assert.match(telech.suggestedFilename(), /^suivi-chantier-24-117-.*\.json$/);
await s.fill('#ia-json', '{"type":"chantier_actions","actions":[]}');
await s.click('#ia-importer');
await s.waitForSelector('#ia-message:has-text("Aucune action dans le JSON")');
await s.fill('#ia-json', JSON.stringify({ type: 'chantier_actions', actions: [{ description: 'Étalonner FT-201', responsible: 'Paul', deadline: '2030-02-01', status: 'planned', notes: [{ text: 'Banc réservé' }] }] }));
await s.click('#ia-importer');
await s.waitForSelector('#ia-message:has-text("1 action(s) importée(s) dans 24-117 · TRAITEMENT EAUX ✓ — 1 note(s) et 0 réponse(s) importée(s)")');
assert.deepEqual(await s.evaluate(x => { eval(x); const c = lire().actions.find(z => z.texte === 'Étalonner FT-201'); return [c.statut, c.echeance, c.notes.length]; }, SRV2), ['planifie', '2030-02-01', 1]);
assert.match(await s.textContent('#liste-projets'), /Libellé CR :/);
await shot(s, '9c-suivi-v19');
// A4 (v19 AT_Chantier f.auteur) : « · par » affiche « Posé par » tel quel, sans le couper au « @ »
await s.evaluate(x => { eval(x); Chantier_.appliquer({ code: '24-117', projet: prj, rev: lire().rev, op: 'op-pose-par-a4', operation: 'poserForcage', adresse: '%M30.1', type: 'shunt', posePar: 'Paul @ API-02' }, { email: 'collegue@exemple.fr' }); }, SRV2);
await s.click('#btn-forcer');
await s.click('[data-onglet="suivi"]');
await s.waitForSelector('.suivi-registre >> text=%M30.1', { timeout: 8000 });
assert.match(await s.textContent('.suivi-registre'), /· par Paul @ API-02/, 'A4 : « Posé par » tel quel dans le registre du Suivi');
await s.close();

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
// v19 : sur téléphone, tous les onglets restent dans la barre (icône + nom court) ; un seul appui pour changer de module.
// L'état de la synchronisation reste visible (badge en bas à droite et ↻) ; Aa est masqué (on zoome aux doigts).
assert.deepEqual(await t.$$eval('#onglets a', l => l.map(a => a.textContent.trim())), ['Cockpit', 'Chantier', 'Essais', 'Interv.', 'Affaires']);
assert.ok(await t.isVisible('#onglets a[aria-current]:has-text("Affaires")'));
assert.ok(await t.isVisible('#badge-synchro:has-text("✓ sauvé")'));
assert.ok(await t.isVisible('#btn-forcer'));
assert.equal(await t.isVisible('#btn-taille'), false);
const coins = await t.evaluate(() => [document.querySelector('#barre-synchro').getBoundingClientRect().right, ...[...document.querySelectorAll('#onglets a')].map(a => Math.round(a.getBoundingClientRect().height))]);
assert.ok(coins[0] <= 390 && coins.slice(1).every(hh => hh >= 54), 'onglets de 54 px au moins, badge dans l\'écran : ' + coins);
// A2 (v19 AT_Suivi.html : puce du bandeau en max-width:100%, coupée par « … ») : le Cockpit ne déborde pas à 390 px
await t.click('#onglets >> text=Cockpit');
await t.waitForSelector('#bandeau .puce:has-text("📅")');
const largeCk = await t.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('.cockpit').scrollWidth, [...document.querySelectorAll('#bandeau .puce')].map(x => [getComputedStyle(x).textOverflow, Math.round(x.getBoundingClientRect().right)])]);
assert.deepEqual(largeCk.slice(0, 2), [390, Math.min(largeCk[1], 390)], 'Cockpit : rien ne déborde à 390 px : ' + JSON.stringify(largeCk));
assert.ok(largeCk[2].every(([o, r]) => o === 'ellipsis' && r <= 390), 'puces du bandeau coupées par « … » : ' + JSON.stringify(largeCk[2]));
// Rien de coupé non plus : aucun élément ne dépasse le bord droit d'un ancêtre qui le rogne (overflow:hidden), ex. le bouton
// « ＋ 24-117 · … ? » de l'Agenda, qui passe à la ligne comme les .ck-b de la v19 (AT_Suivi.html, overflow-wrap:anywhere)
await t.waitForSelector('#agenda .ag-c .rang .btn');
const coupes = await t.evaluate(() => [...document.querySelectorAll('.cockpit *')].filter(x => x.getClientRects().length).map(x => {
  let a = x.parentElement;
  while (a && !/hidden|clip|auto|scroll/.test(getComputedStyle(a).overflowX)) a = a.parentElement;
  if (a && /auto|scroll/.test(getComputedStyle(a).overflowX)) return null; // défilable : rien n'est perdu
  const r = x.getBoundingClientRect().right, b = a ? a.getBoundingClientRect().right : 390;
  return r > Math.min(b, 390) + 0.5 && getComputedStyle(x).textOverflow !== 'ellipsis' ? [x.tagName + '.' + x.className, (x.textContent || '').trim().slice(0, 40), Math.round(r), Math.round(b)] : null;
}).filter(Boolean));
assert.deepEqual(coupes, [], 'Cockpit à 390 px : contenu coupé : ' + JSON.stringify(coupes));
// Suivi chantier sur téléphone : carte avec photo et fil de notes, puis CR ; rien ne déborde à 390 px
await t.click('#onglets >> text=Chantier');
await t.waitForSelector('#choix-chantier');
await t.selectOption('#choix-chantier', { label: '24-117 · TRAITEMENT EAUX' });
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
// Constat 26 : les boutons du fil de notes (+, ×, ↳ répondre) restent dans la carte (la carte coupe ce qui dépasse)
const horsCarte = await t.$eval(carteLT, c => { const bord = c.getBoundingClientRect().right; return [...c.querySelectorAll('.panneau-notes button, .panneau-notes input')].map(x => [x.getAttribute('aria-label') || x.textContent.trim(), Math.round(x.getBoundingClientRect().right), Math.round(bord)]).filter(x => x[1] > x[2] || x[1] > 390); });
assert.deepEqual(horsCarte, [], 'fil de notes coupé à 390 px');
// Densité « tactile » du Terrain : chaque bouton de la carte (photo, notes, ×, ↳ répondre, statut) fait au moins 40 px de côté
const petits = await t.$$eval(carteLT + ' button', l => l.filter(x => x.offsetParent).map(x => { const r = x.getBoundingClientRect(); return [x.getAttribute('aria-label') || x.textContent.trim(), Math.round(Math.min(r.width, r.height))]; }).filter(x => x[1] < 40));
assert.deepEqual(petits, [], 'cibles tactiles trop petites');
await t.$eval(carteLT, e => e.scrollIntoView({ block: 'start' }));
await t.screenshot({ path: captures ? path.join(captures, '12-terrain-suivi-photos.png') : undefined });
await t.click('[data-onglet="cr"]');
await t.waitForSelector('.apercu-cr .cr-imgs img[src^="data:image/jpeg"]');
assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390, 'CR : l\'aperçu ne déborde pas à 390 px');
await shot(t, '13-terrain-cr');

// Interventions T2 (v19 AT_Interventions, écran Liste) : entrée par le menu, en-tête dans l'ordre v19, barre projet, filtres,
// quatre chiffres, avis des n° en double, drapeaux dans l'ordre, menu ⋯, panneau ☰, annonce d'un doublon après relecture,
// gestes des tranches à venir désactivés, rôle lecture, téléphone 390 px (T3 : + Intervention, 🗑 Archiver et les cartes sont actifs)
const iv = await page('terrain', 1280, 'cockpit');
await iv.waitForSelector('#bandeau');
assert.deepEqual(await iv.$$eval('#nav a', l => l.map(a => a.textContent.trim())), ['Cockpit', 'Suivi chantier', 'Essais', 'Interventions', 'Affaires'], 'Essais (7) et Interventions (8) entre le Suivi (5) et les Affaires (10)');
await iv.click('nav#nav >> text=Interventions');
await iv.waitForSelector('#int-projet');
assert.match(iv.url(), /#intervention\/24-117\/prj-/, 'sans projet retenu : le premier projet (pas de page intermédiaire)');
// Retour (navigateur, Android) après l'entrée par le menu : on revient au Cockpit (l'adresse qui redirige n'est pas gardée)
await iv.goBack();
await iv.waitForSelector('#bandeau');
assert.match(iv.url(), /#cockpit$/, 'Retour : Cockpit, pas de nouveau renvoi vers le projet');
await iv.click('nav#nav >> text=Suivi chantier');
await iv.waitForFunction(() => /^#chantier\/24-117\/prj-[^/]+\/saisie$/.test(location.hash));
await iv.goBack();
await iv.waitForSelector('#bandeau');
assert.match(iv.url(), /#cockpit$/, 'Suivi chantier : Retour mène aussi au Cockpit');
await iv.click('nav#nav >> text=Interventions');
await iv.waitForSelector('#int-projet');
assert.equal(await iv.locator('#int-projet option:text-is("＋ Nouveau chantier…")').count(), 0, 'pas de « Nouveau chantier » dans le sélecteur (bouton « + Projet »)');
await iv.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await iv.waitForSelector('.int-carte');
assert.match(await iv.textContent('#fil'), /Interventions.*24-117 · TRAITEMENT EAUX/);
assert.equal(await iv.textContent('.int-titre'), 'Suivi d\'intervention· 5?');
assert.equal(await iv.getAttribute('#int-compte', 'title'), '5 fiches dans ce projet, sans filtre');
assert.deepEqual(await iv.$$eval('.int-actions > .btn', l => l.map(x => x.textContent.trim())), ['📤', '☰', '+ Intervention', '⋯'], 'en-tête dans l\'ordre v19');
assert.equal(await iv.getAttribute('#int-deposer', 'aria-label'), 'Déposer le rapport complet dans le Drive du projet');
assert.equal(await iv.getAttribute('#int-deposer', 'title'), 'Déposer le rapport complet (liste filtrée) dans Interventions/Rapports du projet (Drive)', 'infobulle v19 (T5 livrée)');
assert.equal(await iv.getAttribute('#int-menu', 'title'), 'Export / sauvegarde');
assert.equal(await iv.getAttribute('#int-plus', 'title'), 'Autres actions : temps passé');
assert.equal(await iv.locator('.vue-interv [data-tranche], .vue-interv [aria-disabled="true"]').count(), 0, 'T7 livrée : plus aucun geste grisé (temps passé, exports texte, sauvegarde)');
assert.equal(await iv.locator('.int-carte[data-tranche], #int-nouvelle[data-tranche], #int-archiver[data-tranche]').count(), 0, 'T3 livrée : cartes, + Intervention et 🗑 Archiver actifs');
assert.equal(await iv.getAttribute('#int-archiver', 'title'), 'Archiver le projet actif (non destructif : ses documents restent dans le dossier de l’affaire)');
// Liste : quatre chiffres, avis (singulier), cartes de la plus récente à la plus ancienne, drapeaux dans l'ordre
assert.deepEqual(await iv.$$eval('.int-tuile', l => l.map(t => [t.querySelector('b').textContent, t.querySelector('span').textContent, t.querySelector('b').className])),
  [['5', 'Interventions', ''], ['8 h 15', 'Temps cumulé', ''], ['1', 'À suivre', 'int-rouge'], ['1', 'Alertes', 'int-rouge']]);
assert.match(await iv.textContent('.int-avis-dbl'), /^⚠ 1 n° d’intervention est porté par plusieurs fiches : INT-\d{4}-002\. Ouvre une fiche marquée « N° en double » : l’écran propose de la renuméroter \(rien ne change sans ton accord\)\.$/);
assert.equal(await iv.getAttribute('.int-avis-dbl', 'role'), 'alert');
assert.deepEqual(await iv.$$eval('.int-carte-titre', l => l.map(t => t.textContent)), ['Visite de contrôle armoire AR-01', 'Contrôle échelle LT-101 avec l\'exploitant', 'Reprise programmation séquence dégrillage', 'Défaut capteur de niveau LT-101', 'Mise en service pompes de relevage P-301 / P-302']);
const carteLt = '.int-carte:has-text("Défaut capteur de niveau LT-101")';
assert.deepEqual(await iv.$$eval(carteLt + ' .int-drapeau', l => l.map(x => x.textContent)), ['⚠ N° en double', '⚠ Alerte', '💡 REX']);
assert.deepEqual(await iv.$$eval('.int-carte:has-text("Reprise programmation") .int-drapeau', l => l.map(x => x.textContent)), ['⚠ N° en double', '⌨ Prog.']);
assert.equal(await iv.getAttribute('.int-carte:has-text("Reprise programmation") .f-doublon', 'title'), 'Ce n° est aussi porté par une autre fiche');
assert.match(await iv.textContent(carteLt), /^\d\d\/\d\d\/\d{4}Bassin d'aérationDéfaut capteur de niveau LT-1012 h 30À suivreRétablir une mesure fiable\./);
assert.equal(await iv.$eval(carteLt + ' .int-pill', x => getComputedStyle(x).textTransform), 'uppercase');
assert.equal(await iv.textContent('.int-carte:has-text("Visite de contrôle") .int-duree'), '—', 'sans durée : « — » (v19 fmtDuree)');
const lisere = await iv.$$eval('.int-carte', l => l.map(c => c.className.replace('int-carte ', '') + ':' + getComputedStyle(c).borderLeftColor));
const couleurDe = s => lisere.find(x => x.startsWith(s)).split(':')[1];
assert.ok(couleurDe('s-terminee') !== couleurDe('s-a-suivre') && couleurDe('s-en-cours') !== couleurDe('s-terminee'), 'liseré selon le statut : ' + lisere);
// Filtres (E1 : le n° est cherché ; site en égalité stricte ; période)
await iv.fill('#int-q', 'INT-');
assert.equal(await iv.locator('.int-carte').count(), 5);
const n003 = await iv.evaluate(() => AP2.magasin.documents('interventions').find(d => d.doc.fiches.length === 5).doc.fiches.find(f => /-003$/.test(f.numero)).numero);
await iv.fill('#int-q', n003.toLowerCase());
await iv.waitForFunction(() => document.querySelectorAll('.int-carte').length === 1);
assert.match(await iv.textContent('.int-carte'), /Contrôle échelle LT-101/);
assert.equal(await iv.textContent('.int-tuile b >> nth=0'), '1', 'chiffres sur la liste filtrée');
assert.equal(await iv.textContent('.int-titre'), 'Suivi d\'intervention· 5?', '« · N » ne suit pas les filtres');
await iv.fill('#int-q', 'aucune fiche ne contient ceci');
await iv.waitForSelector('.int-vide:text-is("Aucune intervention ne correspond à ces filtres.")');
assert.equal(await iv.locator('.int-avis-dbl').count(), 0);
await iv.fill('#int-q', '');
assert.deepEqual(await iv.$$eval('#int-site option', l => l.map(o => o.textContent)), ['Tous les sites', 'Bassin d\'aération', 'Poste de relevage', 'Prétraitement']);
assert.deepEqual(await iv.$$eval('#int-statut option', l => l.map(o => o.textContent)), ['Tous statuts', 'Terminée', 'En cours', 'À suivre']);
assert.deepEqual(await iv.$$eval('#int-periode option', l => l.map(o => o.textContent)), ['Toute période', '30 derniers jours', '3 derniers mois', '12 derniers mois']);
assert.equal(await iv.getAttribute('#int-q', 'placeholder'), 'Rechercher (titre, site, texte…)');
await iv.selectOption('#int-site', 'Bassin d\'aération');
await iv.waitForFunction(() => document.querySelectorAll('.int-carte').length === 2);
await iv.selectOption('#int-statut', 'a-suivre');
await iv.waitForFunction(() => document.querySelectorAll('.int-carte').length === 1);
await iv.selectOption('#int-site', '');
await iv.selectOption('#int-statut', '');
// une fiche sans date sort de la liste dès qu'une période est choisie (v19 : (date||'') < limite)
// créée hors ligne : « · en attente de synchronisation » sur la carte, jusqu'au retour du réseau
await iv.evaluate(() => window.AP2_DEMO.reseau(true));
await iv.evaluate(() => { const d = AP2.magasin.documents('interventions').find(x => x.doc.fiches.length === 5); return AP2.magasin.appliquer('interventions', d.code, d.projet, { operation: 'creerFiche', date: '', numero: 'INT-2026-090', creeLe: new Date().toISOString(), titre: 'Fiche sans date' }); });
await iv.waitForFunction(() => document.querySelectorAll('.int-carte').length === 6);
assert.equal(await iv.textContent('.int-carte:has-text("Fiche sans date") .int-carte-titre'), 'Fiche sans date · en attente de synchronisation');
assert.equal(await iv.locator('.int-carte:has-text("en attente de synchronisation")').count(), 1, 'seule la fiche saisie sur l\'appareil');
await iv.evaluate(() => window.AP2_DEMO.reseau(false));
await iv.waitForFunction(() => !/en attente de synchronisation/.test(document.querySelector('#int-liste').textContent));
assert.equal(await iv.textContent('.int-carte:has-text("Fiche sans date") .int-carte-titre'), 'Fiche sans date', 'libellé retiré une fois la fiche envoyée');
await iv.selectOption('#int-periode', '30');
await iv.waitForFunction(() => document.querySelectorAll('.int-carte').length === 5);
assert.equal(await iv.locator('.int-carte:has-text("Fiche sans date")').count(), 0);
// filtres gardés pour la session, d'un projet à l'autre (v19 : en mémoire seulement)
await iv.selectOption('#int-projet', { label: '24-117 · BOUES' });
await iv.waitForSelector('.int-vide');
assert.equal(await iv.inputValue('#int-periode'), '30');
await iv.selectOption('#int-periode', '');
assert.equal(await iv.innerHTML('.int-vide'), '<b>Aucune intervention</b>Ajoute la première.', 'liste vide (sans la clause « 📥 IA », reportée)');
assert.equal(await iv.textContent('.int-titre'), 'Suivi d\'intervention?', 'aucune fiche : pas de « · 0 »');
// « Interventions » du menu rouvre le dernier projet ouvert sur l'appareil
await iv.evaluate(() => location.hash = 'cockpit');
await iv.waitForSelector('#bandeau');
await iv.click('nav#nav >> text=Interventions');
await iv.waitForFunction(() => /BOUES/.test(document.querySelector('#int-projet') && document.querySelector('#int-projet').selectedOptions[0].textContent));
await iv.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await iv.waitForSelector('.int-carte');
// après plusieurs vues : toucher une carte ouvre sa fiche une seule fois (écouteurs propres à la vue : une seule entrée
// d'historique, Retour ramène à la liste)
await iv.click('.int-carte >> nth=0');
await iv.waitForSelector('.int-fiche');
assert.match(iv.url(), /#intervention\/24-117\/prj-[^/]+\/int-[^/]+$/);
await iv.goBack();
await iv.waitForSelector('.int-carte');
assert.match(iv.url(), /#intervention\/24-117\/prj-[^/]+$/, 'Retour : la liste');
// Menu ⋯ (v19 plusBascule_) : focus sur la 1re action, Échap ferme et rend le focus, 2e clic et clic ailleurs ferment
await iv.click('#int-plus');
assert.equal(await iv.getAttribute('#int-plus', 'aria-expanded'), 'true');
assert.equal(await iv.evaluate(() => document.activeElement.id), 'int-stats');
assert.equal(await iv.textContent('#int-stats'), '📊 Temps passé', 'libellé toujours visible');
await iv.keyboard.press('Escape');
assert.ok(await iv.locator('#int-plus-menu').isHidden());
assert.equal(await iv.evaluate(() => document.activeElement.id), 'int-plus');
await iv.click('#int-plus');
await iv.click('#int-plus');
assert.ok(await iv.locator('#int-plus-menu').isHidden(), '2e clic : fermé');
await iv.click('#int-plus');
await iv.click('.int-chiffres');
assert.ok(await iv.locator('#int-plus-menu').isHidden(), 'clic ailleurs : fermé');
assert.equal(await iv.getAttribute('#int-plus', 'aria-expanded'), 'false');
await iv.click('#int-plus');
await iv.click('#int-stats');
await iv.waitForSelector('#int-panneau-stats:not([hidden])');
assert.ok(await iv.locator('#int-plus-menu').isHidden(), 'clic sur une action du menu : fermé (v19 : tout clic hors de ⋯)');
assert.equal(await iv.getAttribute('#int-plus', 'aria-expanded'), 'false');
await iv.click('#int-plus');
await iv.click('#int-stats');
assert.ok(await iv.locator('#int-panneau-stats').isHidden(), '📊 recliqué : refermé');
// Panneau ☰ (Export / sauvegarde) : notes v19 mot pour mot, recliquer referme
await iv.click('#int-menu');
assert.ok(await iv.isVisible('#int-panneau-menu'));
assert.match(await iv.textContent('#int-panneau-menu'), /Les exports tiennent compte des filtres actifs — filtre par site ou par période, puis exporte\. Le rapport complet est un fichier HTML autoportant : photos incluses, s'ouvre partout et s'imprime en PDF \(Ctrl\+P\)\. Le Markdown reste léger, sans photos, pour un copier-coller dans un CR\./);
assert.match(await iv.textContent('#int-panneau-menu'), /La restauration ajoute les fiches absentes dans le projet ouvert, après confirmation, quelle que soit leur étiquette « Projet \/ ligne » ; une fiche déjà présente \(ici ou dans un autre projet\) n'est pas recopiée, mais les photos que la sauvegarde contient pour elle sont reprises \(dossier du projet de la fiche\)\. Aucun écrasement\./);
assert.equal(await iv.locator('#int-panneau-menu :text("Historique")').count(), 0, '🕓 Historique : reporté, absent');
// « ? » du titre « Export » (v19 data-aide="interv-exports") : l'aide s'ouvre sur la section « Exports et sauvegarde (☰) »
assert.deepEqual(await iv.$eval('#int-panneau-menu h3 a.int-aide', a => [a.parentNode.firstChild.textContent, a.getAttribute('href'), a.textContent, a.title, a.getAttribute('aria-label')]),
  ['Export', '#aide/interventions/interv-exports', '?', 'Aide', 'Aide : exports']);
await iv.click('#int-panneau-menu h3 a.int-aide');
await iv.waitForSelector('#aide-interv-exports');
await iv.waitForFunction(() => { const t = document.querySelector('#aide-interv-exports').getBoundingClientRect().top; return t > -2 && t < 160; }, null, { timeout: 3000 });
assert.ok(await iv.evaluate(() => document.querySelector('#aide-interventions').getBoundingClientRect().top < 0), 'la section, pas seulement le chapitre');
await iv.goBack();
await iv.waitForSelector('.int-carte');
assert.ok(await iv.isVisible('#int-panneau-menu'), 'retour de l\'aide : le panneau ☰ est resté ouvert (v19)');
await iv.click('#int-menu');
assert.ok(await iv.locator('#int-panneau-menu').isHidden());
// C18 : un collègue crée une fiche sous un n° déjà porté ; la relecture l'annonce une fois (v19 annoncerDoublons_)
await iv.evaluate(() => { window.AP2_DEMO.collegueIntervention(); return AP2.magasin.forcer(); });
await iv.waitForSelector('.toast:has-text("est en double après la fusion avec un autre appareil — ouvre la fiche marquée « N° en double » pour la renuméroter.")');
assert.match(await iv.textContent('.toast:has-text("après la fusion")'), /^⚠ Le n° INT-\d{4}-\d{3} est en double après la fusion/);
await iv.waitForFunction(() => /^⚠ 2 n° d’intervention sont portés par plusieurs fiches : /.test(document.querySelector('.int-avis-dbl').textContent));
await iv.waitForSelector('.int-carte:has-text("saisi par un collègue")');
await iv.evaluate(() => AP2.magasin.forcer());
await iv.waitForTimeout(300);
assert.equal(await iv.locator('.toast:has-text("après la fusion")').count(), 1, 'annoncé une seule fois');
// une saisie de l'appareil qui crée un n° en double n'annonce rien (v19 : seule une relecture annonce, pas save), en ligne
// comme hors ligne puis synchronisée ; l'avis en tête de liste, lui, la compte
await iv.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const localDbl = (titre) => iv.evaluate(([num, t]) => { const d = AP2.magasin.documents('interventions').find(x => x.doc.fiches.some(f => f.numero === num)); return AP2.magasin.appliquer('interventions', d.code, d.projet, { operation: 'creerFiche', date: '', numero: num, creeLe: new Date().toISOString(), titre: t }); }, [n003, titre]);
await localDbl('Doublon saisi ici');
await iv.waitForSelector('.int-carte:has-text("Doublon saisi ici")');
await iv.waitForFunction(() => /^⚠ 3 n° d’intervention sont portés/.test(document.querySelector('.int-avis-dbl').textContent));
await iv.evaluate(() => window.AP2_DEMO.reseau(true));
await localDbl('Doublon saisi hors ligne');
await iv.waitForSelector('.int-carte:has-text("Doublon saisi hors ligne")');
await iv.evaluate(() => window.AP2_DEMO.reseau(false));
await iv.waitForFunction(() => !/en attente de synchronisation/.test(document.querySelector('#int-liste').textContent));
await iv.evaluate(() => AP2.magasin.forcer());
await iv.waitForTimeout(300);
assert.equal(await iv.locator('.toast:has-text("après la fusion")').count(), 0, 'saisie de l\'appareil : pas d\'annonce « fusion avec un autre appareil »');
// + Projet : le formulaire commun, « Créer le projet » ; le projet créé s'ouvre
await iv.click('#int-nouveau-projet');
assert.equal(await iv.textContent('.modale header'), '＋ Projet');
await iv.selectOption('#ch-affaire', '25-044');
await iv.fill('#ch-projet', 'Télégestion');
await iv.click('.modale button:text-is("Créer le projet")');
await iv.waitForFunction(() => /TÉLÉGESTION/.test(document.querySelector('#int-projet').selectedOptions[0].textContent));
assert.match(iv.url(), /#intervention\/25-044\/prj-/);
await iv.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await iv.waitForSelector('.int-carte');
await shot(iv, '14-interventions-liste');
// C8 : rôle lecture, écran consultatif
await iv.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
await iv.waitForSelector('.int-carte');
for (const s of ['#int-nouvelle', '#int-nouveau-projet', '#int-deposer', '#int-archiver', '#int-restaurer']) assert.equal(await iv.locator(s).count(), 0, s + ' masqué en lecture');
assert.ok(await iv.isVisible('#int-q') && await iv.isVisible('#int-menu') && await iv.isVisible('#int-plus'), 'filtres, ☰ et ⋯ restent');
await iv.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
await iv.close();
// Téléphone 390 px : « · N » masqué, cibles de 44 px, tuiles 2 × 2, rien ne déborde
const it = await page('terrain', 390, 'interventions');
await it.waitForSelector('#int-projet');
await it.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await it.waitForSelector('.int-carte');
assert.equal(await it.isVisible('#int-compte'), false, '« · 5 » masqué sous 560 px');
assert.ok(await it.isVisible('#onglets a[aria-current]:has-text("Interv.")'), 'onglet court « Interv. »');
const mesures = await it.evaluate(() => ({
  large: document.documentElement.scrollWidth,
  petits: [...document.querySelectorAll('.int-actions > .btn, .int-barre-projet .btn, .int-filtres input, .int-filtres select')].map(x => [x.id || x.textContent.trim(), Math.round(x.getBoundingClientRect().height), Math.round(x.getBoundingClientRect().width)]).filter(x => x[1] < 44 || x[2] < 44),
  tuiles: [...new Set([...document.querySelectorAll('.int-tuile')].map(t => Math.round(t.getBoundingClientRect().top)))].length,
  titres: [...document.querySelectorAll('.int-carte-titre')].map(t => Math.round(t.getBoundingClientRect().width)).filter(w => w < 120)
}));
assert.equal(mesures.large, 390, 'rien ne déborde à 390 px');
assert.deepEqual(mesures.petits, [], 'cibles de 44 px');
assert.equal(mesures.tuiles, 2, 'tuiles en 2 × 2');
assert.deepEqual(mesures.titres, [], 'l\'objet passe à la ligne au lieu d\'être écrasé');
await it.click('#int-plus');
const menuL = await it.$eval('#int-plus-menu', m => { const r = m.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; });
assert.ok(menuL[0] >= 12 && menuL[1] <= 378, 'menu ⋯ pleine largeur dans l\'écran : ' + menuL);
await shot(it, '15-interventions-telephone');
await it.click('#int-plus');
// v19 .header sticky : en bas de la liste, l'en-tête (+ Intervention, ⋯) reste sous la barre haute et les onglets
await it.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await it.waitForFunction(() => window.scrollY > 200);
const colle = await it.evaluate(() => ({ entete: Math.round(document.querySelector('.int-entete').getBoundingClientRect().top), onglets: Math.round(document.querySelector('#onglets').getBoundingClientRect().bottom), bouton: Math.round(document.querySelector('#int-nouvelle').getBoundingClientRect().top) }));
assert.ok(Math.abs(colle.entete - colle.onglets) <= 1 && colle.bouton >= colle.onglets, 'en-tête collé sous les onglets : ' + JSON.stringify(colle));
await it.close();
// Ordinateur : collé sous la barre collée en haut (barre haute, ou menu en haut selon la disposition)
const ic = await page('terrain', 1280, 'interventions');
await ic.setViewportSize({ width: 1280, height: 500 });
await ic.waitForSelector('#int-projet');
await ic.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await ic.waitForSelector('.int-carte');
await ic.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await ic.waitForFunction(() => window.scrollY > 200);
const colleO = await ic.evaluate(() => [Math.round(document.querySelector('.int-entete').getBoundingClientRect().top),
  Math.round(Math.max(...['.haut', '.lateral'].map(s => document.querySelector(s).getBoundingClientRect()).filter(r => r.width > r.height).map(r => r.bottom))),
  Math.round(document.querySelector('#int-nouvelle').getBoundingClientRect().top)]);
assert.ok(colleO[1] > 0 && Math.abs(colleO[0] - colleO[1]) <= 1 && colleO[2] > colleO[1], 'en-tête collé sous la barre du haut : ' + colleO);
// disposition « menu sur le côté » : sous la barre haute (64 px)
await ic.evaluate(() => AP2.appliquerApparence({ n: 'cote' }));
await ic.waitForTimeout(100);
const colleC = await ic.evaluate(() => [Math.round(document.querySelector('.int-entete').getBoundingClientRect().top), Math.round(document.querySelector('.haut').getBoundingClientRect().bottom)]);
assert.ok(colleC[1] > 0 && Math.abs(colleC[0] - colleC[1]) <= 1, 'menu sur le côté : en-tête sous la barre haute : ' + colleC);
await ic.close();
// C30 : document Interventions absent de l'appareil (projet ajouté par un collègue après le chargement, comme une affaire
// hors préchargement) et réseau coupé → « Interventions non lues », pas « Aucune intervention » ; lu au retour du réseau
const ih = await page('terrain', 1280, 'cockpit');
await ih.waitForSelector('#bandeau');
const prjH = await ih.evaluate(() => {
  const a = Affaires_.lire({ code: '24-117' });
  Affaires_.ajouterProjet({ code: '24-117', rev: a.rev, nom: 'Télésurveillance', op: 'op-essai-c30' }, { email: FAUX_GAS.email });
  Interventions_.appliquer({ code: '24-117', projet: 'prj-essai-c30', rev: 0, op: 'op-essai-c30-f1', operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-301', creeLe: new Date().toISOString(), titre: 'Fiche lue au serveur' }, { email: FAUX_GAS.email });
  return 'prj-essai-c30';
});
await ih.evaluate(() => AP2.magasin.lireAffaire('24-117'));
assert.equal(await ih.evaluate(p => AP2.magasin.document('interventions', '24-117', p), prjH), null, 'projet connu, document Interventions pas sur l\'appareil');
await ih.evaluate(() => window.AP2_DEMO.reseau(true));
await ih.evaluate(p => { location.hash = 'intervention/24-117/' + p; }, prjH);
await ih.waitForSelector('#int-liste .int-vide');
assert.equal(await ih.textContent('#int-liste'), 'Interventions non lues (hors ligne : pas chargées avant la coupure).');
assert.equal(await ih.locator('.int-tuile').count(), 0, 'pas de chiffres à 0');
assert.equal(await ih.textContent('.int-titre'), 'Suivi d\'intervention?', 'pas de « · N »');
await ih.evaluate(() => window.AP2_DEMO.reseau(false));
await ih.waitForSelector('.int-carte:has-text("Fiche lue au serveur")');
assert.equal(await ih.textContent('.int-titre'), 'Suivi d\'intervention· 1?', 'relu au retour du réseau, sans changer de vue');
await ih.close();

// Interventions T3 (v19 renderDetail, écran Fiche) : champs dans l'ordre v19, enregistrement continu sans repeinture,
// statut, n° en double et renumérotation, + Intervention, ⎘ Dupliquer, 🗑 Supprimer, lien d'action et ✂ Délier,
// repeinture différée pendant une saisie, rôle lecture, 🗑 Archiver le projet, téléphone 390 px
const fi = await page('terrain', 1280, 'interventions');
await fi.waitForSelector('#int-projet');
await fi.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await fi.waitForSelector('.int-carte');
const PRJ = fi.url().match(/prj-[^/]+$/)[0];
const ficheSrv = (titre) => fi.evaluate(([p, t]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => f.titre === t), [PRJ, titre]);
const ficheSrvRe = (re) => fi.evaluate(([p, re]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => new RegExp(re).test(f.titre)), [PRJ, re]);
const marquer = () => fi.evaluate(() => { document.querySelector('.int-fiche').dataset.marque = '1'; });
const marque = () => fi.evaluate(() => !!(document.querySelector('.int-fiche') && document.querySelector('.int-fiche').dataset.marque));
const fileInterv = () => fi.evaluate(() => AP2.magasin.file().filter(o => o.d === 'interventions').map(o => [o.x.operation, o.etat, Object.keys(o.x.champs || {}).join(',')]));
// une fiche : ordre des libellés, placeholders et infobulles (v19 I:1270-1324)
await fi.click('.int-carte:has-text("Défaut capteur de niveau LT-101")');
await fi.waitForSelector('.int-fiche');
assert.equal(await fi.textContent('#int-retour'), '← Retour à la liste');
assert.equal(await fi.inputValue('#int-f-titre'), 'Défaut capteur de niveau LT-101');
assert.equal(await fi.getAttribute('#int-f-titre', 'placeholder'), 'Objet de l\'intervention');
assert.deepEqual(await fi.$$eval('.int-fiche-gestes .btn', l => l.map(x => x.textContent.trim())), ['📷 Photo', '🖼️ Galerie', '🖨 Imprimer', '⎘ Dupliquer', '🗑 Supprimer'], 'boutons dans l\'ordre v19 (reports absents)');
assert.deepEqual(await fi.$$eval('.int-fiche-gestes .btn', l => l.map(x => (x.getAttribute('aria-label') || '') + '|' + (x.title || ''))),
  ['|Prendre une photo', '|Choisir une photo du telephone', '|Imprimer (ou enregistrer en PDF) le rapport de CETTE intervention, pour le client', '|', '|'], 'infobulles v19 (⎘ et 🗑 sans infobulle ; 📷 et 🖼️ actifs depuis T4, 🖨 depuis T5)');
assert.ok(await fi.$eval('#int-supprimer', x => x.classList.contains('danger')));
assert.deepEqual(await fi.$$eval('.int-fiche label, .int-fiche .int-sect-t', l => l.map(x => x.firstChild.textContent.trim())),
  ['Date', 'Site / client', 'Projet / ligne', 'Durée (min)', 'Statut', 'N° d’intervention', 'Intervenant', 'Heure d’appel', 'Arrivée', 'Fin', 'Équipement / référence',
   '📷 Photos', 'État observé', 'Objectif', 'Cas technique', 'Programmation', '⚠ Point d\'attention', 'État final et suite', 'État final', 'Suite : quoi', 'Par qui', 'Pour quand', '💡 Retour d\'expérience'], 'champs dans l\'ordre v19');
assert.deepEqual(await fi.$$eval('.int-sect-t small', l => l.map(x => x.textContent)), ['aucune', 'à l\'arrivée', 'ce qu\'il fallait obtenir', 'ce qui a été fait', 'modifications logicielles', 'à surveiller / à reprendre', 'ce que le client doit savoir en partant (imprimé sur la fiche)', 'capitalisable']);
assert.deepEqual(await fi.$$eval('.int-fiche [data-f]', l => l.map(x => x.dataset.f + '=' + (x.placeholder || ''))),
  ['titre=Objet de l\'intervention', 'date=', 'site=Ex : nom du site', 'projetLigne=Ex : Ligne 2', 'duree=120', 'statut=', 'numero=INT-AAAA-NNN', 'intervenant=Nom (société)', 'heureAppel=', 'heureArrivee=', 'heureFin=', 'equipement=Ex : variateur M12, armoire A3',
   'etat=Ce que tu as trouvé en arrivant : symptôme, message, comportement…', 'objectif=Résultat attendu à la fin de l\'intervention…', 'technique=Diagnostic, manipulations, câblage, mesures, remise en service…',
   'programmation=Blocs modifiés, variables ajoutées, version sauvegardée, où et sous quel nom…', 'alerte=Provisoire en place, risque identifié, pièce à commander, retour à prévoir…',
   'etatFinal=', 'suiteQuoi=Ex : remplacer le relais K4', 'suiteQui=Ex : Élec Ouest', 'suiteQuand=', 'rex=Ce que tu retiens et qui resservira ailleurs. C\'est ce champ qui construit ton corpus.']);
assert.deepEqual(await fi.$$eval('#int-f-statut option', l => l.map(o => o.textContent)), ['Terminée', 'En cours', 'À suivre']);
assert.deepEqual(await fi.$$eval('#int-f-etatFinal option', l => l.map(o => o.textContent)), ['— à préciser —', 'Installation remise en service', 'En service avec une solution provisoire', 'En service, fonctionnement dégradé', 'Installation à l’arrêt — intervention à poursuivre']);
assert.deepEqual(await fi.$eval('#int-f-duree', x => [x.type, x.min, x.max, x.step]), ['number', '0', '100000', '15']);
assert.deepEqual(await fi.$$eval('#int-sites option', l => l.map(o => o.value)), ['Bassin d\'aération', 'Poste de relevage', 'Prétraitement'], 'suggestions des sites du projet');
assert.equal(await fi.textContent('.int-depot'), 'Toucher pour choisir une photo, glisser-déposer ici, ou Ctrl+V pour coller une capture');
// avis du n° en double, fiche la moins récente (C15) : texte complet et « Renuméroter celle-ci »
assert.match(await fi.textContent('#int-avis-num'), /^⚠ Le n° INT-\d{4}-002 est aussi porté par « Reprise programmation séquence dégrillage » \(\d\d\/\d\d\/\d{4}\) — deux appareils l’ont attribué sans s’être échangé leurs fiches \(ou il a été saisi à la main\)\. Cette fiche n’est pas la plus récente : garde plutôt son n°, et renumérote la plus récente\. Rien ne change tant que tu ne le demandes pas\.Renuméroter celle-ci en INT-\d{4}-005$/);
// frappe continue (C2, C32) : projetée et rangée tout de suite, aucune repeinture (curseur gardé), une seule op, rien
// n'est envoyé avant la sortie du champ
await marquer();
await fi.click('#int-f-objectif');
await fi.press('#int-f-objectif', 'End');
await fi.keyboard.type(' Et la contrôler.', { delay: 15 });
assert.ok(await marque(), 'aucune repeinture pendant la frappe');
assert.equal(await fi.evaluate(() => document.activeElement.id), 'int-f-objectif', 'curseur gardé');
assert.equal(await fi.evaluate(() => document.activeElement.selectionStart), 'Rétablir une mesure fiable. Et la contrôler.'.length);
assert.deepEqual(await fileInterv(), [['modifierFiche', 'attente', 'objectif']], 'une seule op pour toute la frappe, rangée sur l\'appareil');
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).objectif, 'Rétablir une mesure fiable.', 'rien n\'est parti pendant la frappe');
assert.equal(await fi.evaluate(p => AP2.magasin.document('interventions', '24-117', p).fiches.find(f => /capteur/.test(f.titre)).objectif, PRJ), 'Rétablir une mesure fiable. Et la contrôler.', 'vue de l\'appareil à jour à chaque frappe');
await fi.click('#int-f-intervenant');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).objectif, 'Rétablir une mesure fiable. Et la contrôler.', 'envoyé à la sortie du champ');
assert.ok(await marque(), 'l\'envoi ne repeint pas');
// hors ligne : la frappe reste sur l'appareil et part au retour du réseau
await fi.evaluate(() => window.AP2_DEMO.reseau(true));
await fi.fill('#int-f-intervenant', 'Thomas (Automatisme)');
await fi.click('#int-f-equipement');
await fi.waitForTimeout(100);
assert.deepEqual(await fileInterv(), [['modifierFiche', 'attente', 'intervenant']]);
await fi.evaluate(() => window.AP2_DEMO.reseau(false));
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).intervenant, 'Thomas (Automatisme)');
// statut : envoyé tout de suite, la fiche repeinte (v19 renderDetail) ; la liste le montre
await marquer();
await fi.selectOption('#int-f-statut', 'terminee');
await fi.waitForFunction(() => !document.querySelector('.int-fiche').dataset.marque);
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).statut, 'terminee');
assert.equal(await fi.inputValue('#int-f-statut'), 'terminee');
// n° saisi à la main : l'avis est redessiné sans repeindre la fiche (v19 majAvisNumero_)
await marquer();
await fi.fill('#int-f-numero', 'INT-2026-777');
await fi.waitForFunction(() => document.querySelector('#int-avis-num').textContent === '');
assert.ok(await marque(), 'pas de repeinture');
await fi.fill('#int-f-numero', (await ficheSrvRe('Reprise programmation')).numero);
await fi.waitForFunction(() => /^⚠ Le n° /.test(document.querySelector('#int-avis-num').textContent));
assert.ok(await marque() && await fi.evaluate(() => document.activeElement.id) === 'int-f-numero', 'curseur gardé dans le n°');
await fi.click('#int-f-titre');
await fi.waitForFunction(() => !AP2.magasin.file().length);
// valeur refusée par les règles (audit après T3, n° 1) : le champ ne montre jamais une chose quand une autre est
// enregistrée. 200000 min : ni la frappe ni le préfixe accepté (20000) ne restent ; champ signalé pendant la saisie,
// remis à la valeur enregistrée à la sortie ; un seul toast pour le champ
const dureeApp = () => fi.evaluate(p => AP2.magasin.document('interventions', '24-117', p).fiches.find(f => /capteur/.test(f.titre)).duree, PRJ);
const toastsDuree = () => fi.locator('.toast:has-text("Durée invalide")').count();
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 150);
await fi.click('#int-f-duree');
await fi.press('#int-f-duree', 'Control+a');
await fi.keyboard.type('200000', { delay: 15 });
await fi.waitForFunction(() => document.querySelector('#int-f-duree').getAttribute('aria-invalid') === 'true');
assert.equal(await fi.inputValue('#int-f-duree'), '200000', 'la frappe reste visible tant qu\'on est dans le champ (signalée)');
assert.equal(await dureeApp(), 150, 'pendant la saisie refusée, l\'appareil garde la valeur d\'avant (pas 20000)');
await fi.keyboard.press('Tab');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal(await fi.inputValue('#int-f-duree'), '150', 'champ remis à la valeur enregistrée à la sortie');
assert.equal(await fi.getAttribute('#int-f-duree', 'aria-invalid'), null);
assert.equal(await dureeApp(), 150);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 150, 'rien d\'enregistré sur le serveur');
assert.equal(await toastsDuree(), 1, 'un seul toast pour le champ');
// même frappe refusée pendant qu'un collègue passe la durée à 200 (pas encore relue ici) : l'appareil n'a rien changé
// au final, donc rien ne part et aucun faux conflit (audit T3 exactitude) ; idem pour « 1505 » puis Retour arrière
const dureeCollegue = (v, op) => fi.evaluate(([p, v, op]) => {
  const d = Interventions_.lire({ code: '24-117', projet: p }), f = d.fiches.find(x => /capteur/.test(x.titre));
  Interventions_.appliquer({ code: '24-117', projet: p, rev: d.rev, op, operation: 'modifierFiche', id: f.id, champs: { duree: v } }, { email: 'collegue@exemple.fr' });
}, [PRJ, v, op]);
await fi.click('#int-f-duree');
await dureeCollegue(200, 'op-col-duree-200');
await fi.press('#int-f-duree', 'Control+a');
await fi.keyboard.type('200000', { delay: 15 });
await fi.waitForFunction(() => document.querySelector('#int-f-duree').getAttribute('aria-invalid') === 'true');
assert.deepEqual(await fileInterv(), [], 'frappe refusée : plus rien en file');
await fi.press('#int-f-duree', 'Control+a');
await fi.keyboard.type('1505', { delay: 15 });
await fi.keyboard.press('Backspace');
await fi.waitForFunction(() => !document.querySelector('#int-f-duree').hasAttribute('aria-invalid'));
await fi.waitForTimeout(100);
assert.deepEqual(await fileInterv(), [], 'revenue à 150 : plus rien en file');
await fi.keyboard.press('Tab');
await fi.waitForTimeout(300);
assert.deepEqual(await fileInterv(), [], 'rien n\'est parti, aucun conflit');
assert.equal(await fi.locator('.modale').count(), 0);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 200, 'la durée du collègue est intacte');
await dureeCollegue(150, 'op-col-duree-150');   // remise comme avant pour la suite
// corrigée avant de sortir : la valeur valide est gardée, le signal retiré
await fi.click('#int-f-duree');
await fi.press('#int-f-duree', 'Control+a');
await fi.keyboard.type('1800000', { delay: 15 });
await fi.waitForFunction(() => document.querySelector('#int-f-duree').getAttribute('aria-invalid') === 'true');
await fi.keyboard.press('Backspace');
await fi.keyboard.press('Backspace');
await fi.keyboard.press('Backspace');
await fi.waitForFunction(() => !document.querySelector('#int-f-duree').hasAttribute('aria-invalid'));
await fi.keyboard.press('Tab');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal(await fi.inputValue('#int-f-duree'), '1800');
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 1800);
// négative : rien d'écrit, champ remis
await fi.fill('#int-f-duree', '-30');
await fi.waitForFunction(() => document.querySelector('#int-f-duree').getAttribute('aria-invalid') === 'true');
await fi.click('#int-f-titre');
await fi.waitForFunction(() => document.querySelector('#int-f-duree').value === '1800');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 1800);
await fi.fill('#int-f-duree', '150');
await fi.click('#int-f-titre');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Défaut capteur de niveau LT-101')).duree, 150);
// ← Retour à la liste (ouverte depuis la liste : par l'historique)
await fi.click('#int-retour');
await fi.waitForSelector('.int-carte');
assert.match(fi.url(), new RegExp(PRJ + '$'));
// fiche la plus récente du doublon : variante « plus récente », Renuméroter (question v19, toast, avis retiré)
await fi.click('.int-carte:has-text("Reprise programmation")');
await fi.waitForSelector('.int-fiche');
assert.match(await fi.textContent('#int-avis-num'), /Cette fiche est la plus récente : c’est elle qu’il faut renuméroter avant de l’imprimer\. Rien ne change tant que tu ne le demandes pas\.Renuméroter celle-ci en (INT-\d{4}-\d{3})$/);
const propose = (await fi.textContent('[data-renum]')).replace('Renuméroter celle-ci en ', '');
const ancien = await fi.inputValue('#int-f-numero');
await fi.click('[data-renum]');
assert.equal(await fi.textContent('.modale .corps p >> nth=0'), 'Renuméroter « Reprise programmation séquence dégrillage » (' + await fi.evaluate(p => { const f = AP2.magasin.document('interventions', '24-117', p).fiches.find(x => /Reprise/.test(x.titre)); return f.date.split('-').reverse().join('/'); }, PRJ) + ') : ' + ancien + ' → ' + propose + ' ?');
assert.equal(await fi.textContent('.modale .corps p >> nth=1'), 'Si cette fiche a déjà été imprimée ou remise au client, il a l’ancien n° : garde-le sur celle-là, et renumérote plutôt la plus récente.');
await fi.click('.modale button:text-is("Renuméroter")');
await fi.waitForSelector('.toast:has-text("Renumérotée : ' + propose + '")');
await fi.waitForFunction(() => document.querySelector('#int-avis-num').textContent === '');
assert.equal(await fi.inputValue('#int-f-numero'), propose);
assert.equal((await ficheSrvRe('Reprise programmation')).numero, propose);
// ⎘ Dupliquer (v19 dupliquer) : toast, la copie s'ouvre (datée du jour, « (copie) », En cours, n° suivant) ; Retour : la liste
await fi.click('#int-dupliquer');
await fi.waitForSelector('.toast:has-text("Dupliquée")');
await fi.waitForFunction(() => /\(copie\)$/.test(document.querySelector('#int-f-titre') && document.querySelector('#int-f-titre').value));
assert.equal(await fi.inputValue('#int-f-titre'), 'Reprise programmation séquence dégrillage (copie)');
assert.equal(await fi.inputValue('#int-f-statut'), 'en-cours');
assert.equal(await fi.inputValue('#int-f-date'), await fi.evaluate(() => AP2.magasin.aujourdhui()));
assert.equal(await fi.inputValue('#int-f-programmation'), 'Temporisation de relance du dégrilleur portée à 30 s ; bloc FB12 modifié, sauvegarde API-02 du jour.', 'programmation gardée');
assert.equal(await fi.inputValue('#int-f-duree'), '', 'durée remise à vide');
assert.match(await fi.inputValue('#int-f-numero'), /^INT-\d{4}-\d{3}$/);
assert.notEqual(await fi.inputValue('#int-f-numero'), propose);
await fi.click('#int-retour');
await fi.waitForSelector('.int-carte');
assert.match(fi.url(), new RegExp(PRJ + '$'), 'Retour depuis la copie : la liste');
assert.equal(await fi.textContent('.int-titre'), 'Suivi d\'intervention· 6?');
// 🗑 Supprimer (question v19, toast, retour à la liste)
await fi.click('.int-carte:has-text("(copie)")');
await fi.waitForSelector('.int-fiche');
await fi.click('#int-supprimer');
assert.equal(await fi.textContent('.modale .corps p'), 'Supprimer cette intervention ? Action irréversible.');
await fi.click('.modale button:text-is("Annuler")');
assert.equal(await fi.locator('.int-fiche').count(), 1, 'Annuler : rien ne bouge');
await fi.click('#int-supprimer');
await fi.click('.modale button:text-is("🗑 Supprimer")');
await fi.waitForSelector('.toast:has-text("Supprimée")');
await fi.waitForSelector('.int-carte');
assert.match(fi.url(), new RegExp(PRJ + '$'));
assert.equal(await fi.locator('.int-carte:has-text("(copie)")').count(), 0);
assert.equal(await fi.evaluate(p => Interventions_.lire({ code: '24-117', projet: p }).fiches.length, PRJ), 5);
// + Intervention (v19 btnNew) : datée du jour, En cours, n° suivant, toast, la fiche s'ouvre
await fi.click('#int-nouvelle');
await fi.waitForSelector('.toast:has-text("Intervention créée")');
await fi.waitForSelector('.int-fiche');
assert.match(fi.url(), new RegExp(PRJ + '/int-[^/]+$'));
assert.equal(await fi.inputValue('#int-f-titre'), '');
assert.equal(await fi.inputValue('#int-f-date'), await fi.evaluate(() => AP2.magasin.aujourdhui()));
assert.equal(await fi.inputValue('#int-f-statut'), 'en-cours');
const nNouvelle = await fi.inputValue('#int-f-numero');
assert.match(nNouvelle, /^INT-\d{4}-\d{3}$/);
assert.equal(await fi.locator('#int-avis-num .int-avis-dbl').count(), 0, 'n° suivant : jamais un doublon');
await fi.fill('#int-f-titre', 'Remplacement relais K4');
await fi.click('#int-f-site');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrv('Remplacement relais K4')).numero, nNouvelle, 'le n° montré est celui enregistré');
// Retour (navigateur, Android) depuis une fiche : la liste
await fi.goBack();
await fi.waitForSelector('.int-carte');
assert.match(fi.url(), new RegExp(PRJ + '$'));
// lien d'action du Suivi (texte actuel de l'action) et ✂ Délier (question v19)
await fi.click('.int-carte:has-text("Contrôle échelle LT-101")');
await fi.waitForSelector('.int-fiche');
assert.equal(await fi.textContent('.int-lien-act span'), '↳ Action du Suivi Chantier : « Valider l\'échelle LT-101 avec l\'exploitant »');
await fi.click('[data-delier]');
assert.equal(await fi.innerHTML('.modale .corps p'), 'Délier cette fiche de l’action du Suivi Chantier ?<br>« Valider l\'échelle LT-101 avec l\'exploitant »<br>La fiche reste ; l’action n’en tiendra plus compte.');
await fi.click('.modale button:text-is("✂ Délier")');
await fi.waitForFunction(() => !document.querySelector('.int-lien-act'));
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrvRe('Contrôle échelle')).actionSuivi, null, 'lien mis à null (il ne revient pas)');
// repeinture différée (v19 apExterneInterv) : un collègue change un autre champ de la fiche pendant une saisie → rien ne
// bouge sous le curseur ; à la sortie du champ, sa valeur apparaît et la saisie est gardée (fusion par champ)
const collegueFiche = (champs) => fi.evaluate(([p, champs]) => {
  const d = Interventions_.lire({ code: '24-117', projet: p }), f = d.fiches.find(x => /Contrôle échelle/.test(x.titre));
  Interventions_.appliquer({ code: '24-117', projet: p, rev: d.rev, op: 'op-col-' + Math.random().toString(36).slice(2), operation: 'modifierFiche', id: f.id, champs }, { email: 'collegue@exemple.fr' });
}, [PRJ, champs]);
await marquer();
await fi.click('#int-f-technique');
await fi.keyboard.type('Échelle relevée');
await collegueFiche({ equipement: 'Sonde radar LT-101 (collègue)' });
await fi.evaluate(() => AP2.magasin.forcer());
await fi.waitForFunction(p => AP2.magasin.document('interventions', '24-117', p).fiches.find(f => /Contrôle échelle/.test(f.titre)).equipement === 'Sonde radar LT-101 (collègue)', PRJ);
await fi.keyboard.type(' sur site.');
assert.ok(await marque(), 'pas de repeinture pendant la saisie');
assert.equal(await fi.inputValue('#int-f-equipement'), '', 'la valeur du collègue attend la sortie du champ');
await fi.evaluate(() => document.activeElement.blur());
await fi.waitForFunction(() => !document.querySelector('.int-fiche').dataset.marque);
assert.equal(await fi.inputValue('#int-f-equipement'), 'Sonde radar LT-101 (collègue)');
assert.equal(await fi.inputValue('#int-f-technique'), 'Échelle relevée sur site.');
await fi.waitForFunction(() => !AP2.magasin.file().length);
const fus = await ficheSrvRe('Contrôle échelle');
assert.deepEqual([fus.technique, fus.equipement], ['Échelle relevée sur site.', 'Sonde radar LT-101 (collègue)'], 'rien n\'est perdu, aucune fenêtre');
// la valeur du collègue arrive pendant une saisie, puis on passe directement à un autre champ de la fiche (toucher ou
// Tab) : la fiche est repeinte au passage (v19 : render au blur), le champ montre la valeur du collègue, la frappe s'y
// ajoute ; ni écrasement silencieux ni fenêtre
await fi.click('#int-f-programmation');
await fi.keyboard.type('Bloc FB3');
await collegueFiche({ alerte: 'Pièce à commander (collègue)' });
await fi.evaluate(() => AP2.magasin.forcer());
await fi.waitForFunction(p => AP2.magasin.document('interventions', '24-117', p).fiches.find(f => /Contrôle échelle/.test(f.titre)).alerte === 'Pièce à commander (collègue)', PRJ);
assert.equal(await fi.inputValue('#int-f-alerte'), '', 'pendant la saisie : rien ne bouge');
await fi.click('#int-f-alerte');
await fi.waitForFunction(() => document.querySelector('#int-f-alerte').value === 'Pièce à commander (collègue)');
assert.equal(await fi.evaluate(() => document.activeElement.id), 'int-f-alerte', 'le curseur est dans le champ touché');
assert.equal(await fi.inputValue('#int-f-programmation'), 'Bloc FB3', 'la saisie de l\'autre champ est gardée');
await fi.keyboard.type(' ; retour à prévoir');
await fi.evaluate(() => document.activeElement.blur());
await fi.waitForFunction(() => !AP2.magasin.file().length);
const fus2 = await ficheSrvRe('Contrôle échelle');
assert.deepEqual([fus2.programmation, fus2.alerte], ['Bloc FB3', 'Pièce à commander (collègue) ; retour à prévoir'], 'la valeur du collègue n\'est pas perdue');
// même chose au clavier : Tab vers le champ que le collègue vient de changer
await fi.fill('#int-f-intervenant', 'Paul');
await collegueFiche({ heureAppel: '07:45' });
await fi.evaluate(() => AP2.magasin.forcer());
await fi.waitForFunction(p => AP2.magasin.document('interventions', '24-117', p).fiches.find(f => /Contrôle échelle/.test(f.titre)).heureAppel === '07:45', PRJ);
await fi.keyboard.press('Tab');
await fi.waitForFunction(() => document.querySelector('#int-f-heureAppel').value === '07:45');
assert.equal(await fi.evaluate(() => document.activeElement.id), 'int-f-heureAppel');
await fi.evaluate(() => document.activeElement.blur());
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal(await fi.evaluate(() => AP2.magasin.etat().conflits.length), 0, 'aucune fenêtre « Synchronisation »');
const fus3 = await ficheSrvRe('Contrôle échelle');
assert.deepEqual([fus3.intervenant, fus3.heureAppel], ['Paul', '07:45']);
// une saisie finie par une espace (le serveur la garde rognée), puis un autre appareil écrit ailleurs : la saisie
// suivante du même champ n'est pas un conflit (sa valeur vue est comparée rognée)
const le0 = await fi.evaluate(() => AP2.magasin.etat().le);
await fi.fill('#int-f-intervenant', 'Thomas ');
await fi.evaluate(() => document.activeElement.blur());
await fi.waitForFunction(() => !AP2.magasin.file().length);
await fi.waitForFunction(le => AP2.magasin.etat().le !== le, le0);   // relecture de fin d'envoi faite : l'écriture du collègue ne sera pas vue avant la frappe
await fi.evaluate(p => {
  const d = Interventions_.lire({ code: '24-117', projet: p }), f = d.fiches.find(x => /Défaut capteur/.test(x.titre));
  Interventions_.appliquer({ code: '24-117', projet: p, rev: d.rev, op: 'op-col-ailleurs', operation: 'modifierFiche', id: f.id, champs: { equipement: 'Autre fiche (collègue)' } }, { email: 'collegue@exemple.fr' });
}, PRJ);
await fi.click('#int-f-intervenant');
await fi.press('#int-f-intervenant', 'End');
await fi.keyboard.type('D');
await fi.evaluate(() => document.activeElement.blur());
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrvRe('Contrôle échelle')).intervenant, 'Thomas D', 'enregistré, sans fenêtre « Synchronisation »');
// en quittant la page pendant une frappe, la saisie part (avant le délai)
await fi.click('#int-f-suiteQuoi');
await fi.keyboard.type('Rien');
await fi.evaluate(() => { location.hash = 'cockpit'; });
await fi.waitForSelector('#bandeau');
await fi.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await ficheSrvRe('Contrôle échelle')).suiteQuoi, 'Rien');
await fi.goBack();
await fi.waitForSelector('.int-fiche');
// fiche supprimée par un collègue pendant qu'elle est affichée : retour à la liste (v19 render)
await fi.evaluate(p => {
  const d = Interventions_.lire({ code: '24-117', projet: p }), f = d.fiches.find(x => /Contrôle échelle/.test(x.titre));
  Interventions_.appliquer({ code: '24-117', projet: p, rev: d.rev, op: 'op-col-suppr', operation: 'supprimerFiche', id: f.id }, { email: 'collegue@exemple.fr' });
  return AP2.magasin.forcer();
}, PRJ);
await fi.waitForSelector('.int-carte');
assert.match(fi.url(), new RegExp(PRJ + '$'));
await shot(fi, '16-interventions-fiche');
// C8 : rôle lecture, fiche consultative
await fi.click('.int-carte:has-text("Défaut capteur")');
await fi.waitForSelector('.int-fiche');
await fi.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
await fi.waitForSelector('.int-fiche');
assert.equal(await fi.$$eval('.int-fiche [data-f]', l => l.filter(x => !x.disabled).length), 0, 'champs désactivés');
for (const s of ['#int-dupliquer', '#int-supprimer', '#int-photo', '#int-galerie', '.int-depot', '[data-renum]', '[data-delier]']) assert.equal(await fi.locator(s).count(), 0, s + ' masqué en lecture');
assert.equal(await fi.locator('#int-imprimer').count(), 1, '🖨 reste');
await fi.evaluate(() => { AP2.ctx.moi.role = 'admin'; AP2.ctx.aller(location.hash.slice(1)); });
await fi.waitForSelector('#int-dupliquer');
// 🗑 Archiver le projet (choix 2 : l'archivage commun) : question v19 (« et ses N intervention(s) ») d'abord ; puis ce
// qui attend part (v19 prjEnvoyerAvantArchive) ; hors ligne, rien ne part : refusé, rien n'a bougé ; le projet sort des
// sélecteurs, Interventions comme Suivi chantier
await fi.evaluate(() => window.AP2_DEMO.reseau(true));
await fi.fill('#int-f-rex', 'Hors ligne');
await fi.click('#int-archiver');
assert.equal(await fi.textContent('.modale .corps p'), 'Archiver le projet "TRAITEMENT EAUX" et ses 5 intervention(s) ? Les données ne sont jamais supprimées : le projet sort des sélecteurs ; ses documents restent dans Affaires/24-117/ sur Drive.');
await fi.click('.modale button:text-is("🗑 Archiver le projet")');
await fi.waitForSelector('.modale header:text-is("Archivage annulé")');
assert.match(await fi.textContent('.modale .corps'), /^Archivage annulé : 1 saisie de « TRAITEMENT EAUX » n’est pas encore partie vers le serveur\. Rien n’a bougé : réessaie quand le badge affiche « ✓ sauvé »\.$/);
assert.equal(await fi.locator('.modale').count(), 1, 'la question est fermée');
await fi.click('.modale button:text-is("Fermer")');
assert.equal(await fi.evaluate(() => Affaires_.lire({ code: '24-117' }).projets.find(p => p.nom === 'TRAITEMENT EAUX').statut || ''), '', 'rien n\'a bougé');
await fi.evaluate(() => window.AP2_DEMO.reseau(false));
await fi.waitForFunction(() => !AP2.magasin.file().length);
await fi.click('#int-archiver');
assert.equal(await fi.textContent('.modale .corps p'), 'Archiver le projet "TRAITEMENT EAUX" et ses 5 intervention(s) ? Les données ne sont jamais supprimées : le projet sort des sélecteurs ; ses documents restent dans Affaires/24-117/ sur Drive.');
await fi.click('.modale button:text-is("Annuler")');
await fi.selectOption('#int-projet', { label: '24-117 · BOUES' });
await fi.waitForSelector('.int-vide');
await fi.click('#int-archiver');
assert.equal(await fi.textContent('.modale .corps p'), 'Archiver le projet "BOUES" ? Les données ne sont jamais supprimées : le projet sort des sélecteurs ; ses documents restent dans Affaires/24-117/ sur Drive.');
await fi.click('.modale button:text-is("Annuler")');
// en ligne, une saisie qui vient d'être tapée (encore retenue dans la file) part d'abord, puis le projet est archivé
// (v19 E-107 : la dernière saisie manquait dans l'archive) ; jamais « Archivage annulé » pour elle
await fi.click('#int-nouvelle');
await fi.waitForSelector('.int-fiche');
await fi.waitForFunction(() => !AP2.magasin.file().length);
await fi.click('#int-f-titre');
await fi.keyboard.type('Dernière saisie avant archivage');
assert.equal((await fi.evaluate(() => AP2.magasin.file().map(o => o.etat))).join(), 'attente', 'la frappe attend dans la file');
await fi.click('#int-archiver');
assert.equal(await fi.textContent('.modale .corps p'), 'Archiver le projet "BOUES" et ses 1 intervention(s) ? Les données ne sont jamais supprimées : le projet sort des sélecteurs ; ses documents restent dans Affaires/24-117/ sur Drive.');
await fi.click('.modale button:text-is("🗑 Archiver le projet")');
await fi.waitForSelector('.toast:has-text("Projet « BOUES » archivé")');
assert.equal(await fi.locator('.modale header:text-is("Archivage annulé")').count(), 0);
assert.deepEqual(await fi.evaluate(() => { const p = Affaires_.lire({ code: '24-117' }).projets.find(x => x.nom === 'BOUES'); return Interventions_.lire({ code: '24-117', projet: p.id }).fiches.map(f => f.titre); }), ['Dernière saisie avant archivage'], 'la saisie est dans le document archivé');
await fi.waitForFunction(() => document.querySelector('#int-projet') && document.querySelector('#int-projet').selectedOptions[0].textContent === '24-117 · PRÉTRAITEMENT', null, { timeout: 5000 });   // v19 : le premier projet restant
assert.equal(await fi.locator('#int-projet option:has-text("BOUES")').count(), 0, 'sorti du sélecteur des Interventions');
assert.equal(await fi.evaluate(() => Affaires_.lire({ code: '24-117' }).projets.find(p => p.nom === 'BOUES').statut), 'archive');
await fi.click('nav#nav >> text=Suivi chantier');
await fi.waitForSelector('#choix-chantier');
assert.equal(await fi.locator('#choix-chantier option:has-text("BOUES")').count(), 0, 'archiver, c\'est archiver partout : sorti du Suivi chantier');
await fi.close();
// Téléphone 390 px : fiche sans débordement, boutons et champs de 44 px, grilles sur une colonne (heures par deux)
const ft = await page('terrain', 390, 'interventions');
await ft.waitForSelector('#int-projet');
await ft.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await ft.waitForSelector('.int-carte');
await ft.click('.int-carte:has-text("Défaut capteur")');
await ft.waitForSelector('.int-fiche');
const mf = await ft.evaluate(() => ({
  large: document.documentElement.scrollWidth,
  petits: [...document.querySelectorAll('.int-fiche .btn, .int-fiche [data-f], .int-retour')].filter(x => x.offsetParent && x.tagName !== 'TEXTAREA').map(x => [x.id || x.textContent.trim(), Math.round(x.getBoundingClientRect().height)]).filter(x => x[1] < 44),
  colonnes: ['#int-f-site', '#int-f-heureAppel', '#int-f-heureArrivee'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().width))
}));
assert.equal(mf.large, 390, 'rien ne déborde à 390 px');
assert.deepEqual(mf.petits, [], 'cibles de 44 px');
assert.ok(mf.colonnes[0] > 300 && mf.colonnes[1] < 200 && Math.abs(mf.colonnes[1] - mf.colonnes[2]) <= 1, 'une colonne, heures par deux : ' + mf.colonnes);
await shot(ft, '17-interventions-fiche-telephone');
// fiche ouverte par son adresse (pas depuis la liste), puis ⎘ Dupliquer : « ← Retour à la liste » mène à la liste, pas à la page d'avant
const hashFiche = await ft.evaluate(() => location.hash);
await ft.evaluate(() => { location.hash = 'cockpit'; });
await ft.waitForSelector('#bandeau');
await ft.evaluate(h => { location.hash = h; }, hashFiche);
await ft.waitForSelector('.int-fiche');
await ft.click('#int-dupliquer');
await ft.waitForFunction(() => /\(copie\)$/.test(document.querySelector('#int-f-titre') && document.querySelector('#int-f-titre').value));
await ft.click('#int-retour');
await ft.waitForSelector('.int-carte');
assert.match(ft.url(), /#intervention\/24-117\/prj-[^/]+$/, 'la liste du projet');
// ⎘ Dupliquer : un double clic ne fait qu'une copie ; ⎘ puis + Intervention coup sur coup : deux n° distincts, jamais
// un doublon (v19 attribuerNumero_, synchrone)
const PRJ_T = ft.url().match(/prj-[^/]+$/)[0];
const numeros = () => ft.evaluate(p => Interventions_.lire({ code: '24-117', projet: p }).fiches.map(f => f.numero), PRJ_T);
const avantDbl = await numeros();
await ft.click('.int-carte:has-text("Défaut capteur")');
await ft.waitForSelector('.int-fiche');
await ft.dblclick('#int-dupliquer');
await ft.waitForFunction(() => /\(copie\)$/.test(document.querySelector('#int-f-titre') && document.querySelector('#int-f-titre').value));
await ft.waitForTimeout(300);
assert.equal((await numeros()).length, avantDbl.length + 1, 'double clic : une seule copie');
await ft.evaluate(() => { document.querySelector('#int-dupliquer').click(); document.querySelector('#int-nouvelle').click(); });
await ft.waitForFunction(([p, n]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.length === n, [PRJ_T, avantDbl.length + 3]);
const apresDbl = await numeros(), neufs = apresDbl.filter((x, i, l) => avantDbl.indexOf(x) < 0);
assert.equal(new Set(neufs).size, 3, '⎘, ⎘ puis + : trois n° distincts, jamais repris : ' + neufs);
assert.equal(await ft.locator('#int-avis-num .int-avis-dbl').count(), 0, 'aucun avis « deux appareils » pour ses propres créations');
// + Intervention hors ligne (C7) : l'op rangée porte le n° montré et l'heure de création de l'appareil
await ft.evaluate(() => window.AP2_DEMO.reseau(true));
await ft.click('#int-nouvelle');
await ft.waitForFunction(() => document.querySelector('#int-f-titre') && document.querySelector('#int-f-titre').value === '');
const opCree = await ft.evaluate(() => AP2.magasin.file().find(o => o.x.operation === 'creerFiche').x);
assert.equal(opCree.numero, await ft.inputValue('#int-f-numero'), 'n° calculé sur l\'appareil, porté par l\'op');
assert.ok(!isNaN(Date.parse(opCree.creeLe)) && Math.abs(Date.parse(opCree.creeLe) - Date.now()) < 60000, 'heure de création portée par l\'op : ' + opCree.creeLe);
await ft.evaluate(() => window.AP2_DEMO.reseau(false));
await ft.waitForFunction(() => !AP2.magasin.file().length);
const ficheNeuve = () => ft.evaluate(([p, n]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => f.numero === n), [PRJ_T, opCree.numero]);
assert.equal((await ficheNeuve()).creeLe, opCree.creeLe);
// saisie continue (C2), curseur dans le champ : partie seule au bout de 10 s ; onglet masqué ; page fermée (pagehide)
await ft.click('#int-f-titre');
await ft.keyboard.type('Relais');
assert.deepEqual(await ft.evaluate(() => AP2.magasin.file().map(o => o.etat)), ['attente'], 'retenue');
const t10 = Date.now();
await ft.waitForTimeout(7000);
assert.equal((await ficheNeuve()).titre, '', 'rien n\'est parti avant le délai');
await ft.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 6000 });
assert.ok(Date.now() - t10 >= 9500, 'au bout de 10 s : ' + (Date.now() - t10));
assert.equal((await ficheNeuve()).titre, 'Relais');
assert.equal(await ft.evaluate(() => document.activeElement.id), 'int-f-titre', 'toujours dans le champ');
await ft.keyboard.type(' K4');
assert.equal((await ft.evaluate(() => AP2.magasin.file().length)), 1);
await ft.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
await ft.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 3000 });
await ft.evaluate(() => { delete document.visibilityState; });
assert.equal((await ficheNeuve()).titre, 'Relais K4', 'onglet masqué : partie');
await ft.keyboard.type(' bis');
assert.equal((await ft.evaluate(() => AP2.magasin.file().length)), 1);
await ft.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await ft.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 3000 });
assert.equal((await ficheNeuve()).titre, 'Relais K4 bis', 'page fermée : partie');
await ft.close();

// Interventions T4 (v19 renderGalerie, ajouterImages) : 📷 (caméra arrière), 🖼️ (plusieurs), zone de dépôt (toucher,
// glisser-déposer), Ctrl+V sur la fiche, légende, ✕ avec confirmation, visionneuse ; hors ligne : rangée sur l'appareil,
// envoyée au retour du réseau dans Affaires/<code>/Interventions/Photos/ ; fiche supprimée : images effacées (E2) ; lecture
const ph = await page('terrain', 1280, 'interventions');
await ph.waitForSelector('#int-projet');
await ph.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await ph.waitForSelector('.int-carte');
const PRJ4 = ph.url().match(/prj-[^/]+$/)[0];
const photosSrv = (re) => ph.evaluate(([p, re]) => { const f = Interventions_.lire({ code: '24-117', projet: p }).fiches.find(x => new RegExp(re).test(x.titre)); return f ? f.photos : null; }, [PRJ4, re]);
const cheminDrive = (id) => ph.evaluate(id => { const f = DriveApp.getFileById(id), t = []; for (let d = f.parent; d; d = d.parent) t.unshift(d.nom); return { chemin: t.slice(t.indexOf('Affaires')).join('/'), type: f.type, corbeille: f.corbeille }; }, id);
const IMG64 = image.toString('base64');
await ph.click('.int-carte:has-text("Défaut capteur")');
await ph.waitForSelector('.int-fiche');
assert.equal(await ph.locator('.int-fiche [data-tranche="T4"], .int-depot[aria-disabled]').count(), 0, 'T4 livrée : plus rien de grisé pour les photos');
assert.equal(await ph.textContent('.int-sect-t small >> nth=0'), 'aucune');
// 📷 : un seul fichier, caméra arrière (capture=environment, v19 fileImagesCam) ; toast v19 « 1 photo ajoutée » (sans ✓)
const [cam] = await Promise.all([ph.waitForEvent('filechooser'), ph.click('#int-photo')]);
assert.equal(cam.isMultiple(), false);
assert.equal(await cam.element().getAttribute('capture'), 'environment');
await cam.setFiles({ name: 'armoire.png', mimeType: 'image/png', buffer: image });
await ph.waitForSelector('.int-gitem img[src^="data:image/jpeg"]');
await ph.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent.trim() === '1 photo ajoutée'));
assert.equal(await ph.textContent('.int-sect-t small >> nth=0'), '1');
let phs = await photosSrv('Défaut capteur');
assert.equal(phs.length, 1);
assert.deepEqual(await cheminDrive(phs[0].fichier), { chemin: 'Affaires/24-117/Interventions/Photos', type: 'image/jpeg', corbeille: false }, 'PNG réduit en JPEG, rangé dans Interventions/Photos de l\'affaire');
// 🖼️ : plusieurs à la fois ; un fichier qui n'est pas une image est ignoré (v19 : seuls les image/*)
const [gal] = await Promise.all([ph.waitForEvent('filechooser'), ph.click('#int-galerie')]);
assert.equal(gal.isMultiple(), true);
assert.equal(await gal.element().getAttribute('capture'), null);
await gal.setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: image }, { name: 'b.png', mimeType: 'image/png', buffer: image }]);
await ph.waitForFunction(() => document.querySelectorAll('.int-gitem img[src^="data:image/jpeg"]').length === 3);
await ph.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent.trim() === '2 photos ajoutées'));
// zone de dépôt : le toucher ouvre la galerie (plusieurs) ; Entrée aussi (bouton au clavier)
const [zone] = await Promise.all([ph.waitForEvent('filechooser'), ph.click('#int-depot')]);
assert.equal(zone.isMultiple(), true);
await zone.setFiles([]);
const [zoneClavier] = await Promise.all([ph.waitForEvent('filechooser'), ph.focus('#int-depot').then(() => ph.keyboard.press('Enter'))]);
assert.equal(zoneClavier.isMultiple(), true);
await zoneClavier.setFiles([]);
// glisser-déposer sur la zone (v19 dragover : zone en surbrillance ; drop : ajoutée)
const depot = await ph.evaluate(b64 => {
  const z = document.querySelector('#int-depot'), dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'glisse.png', { type: 'image/png' }));
  z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  const surligne = z.classList.contains('depot');
  const pris = !z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  return { surligne, pris };
}, IMG64);
assert.deepEqual(depot, { surligne: true, pris: true });
await ph.waitForFunction(() => document.querySelectorAll('.int-gitem img[src^="data:image/jpeg"]').length === 4);
// un fichier qui n'est pas une image (déposé ou choisi) est ignoré sans message (v19 ajouterImages : continue, return 0)
const nonImage = await ph.evaluate(async () => {
  const z = document.querySelector('#int-depot'), dt = new DataTransfer();
  dt.items.add(new File(['note'], 'note.txt', { type: 'text/plain' }));
  z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  const pris = !z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  await new Promise(ok => setTimeout(ok, 400));
  return { pris, toast: [...document.querySelectorAll('.toast')].some(t => /pas une image/.test(t.textContent)) };
});
assert.deepEqual(nonImage, { pris: true, toast: false }, 'fichier texte déposé : ignoré sans toast');
const [galTxt] = await Promise.all([ph.waitForEvent('filechooser'), ph.click('#int-galerie')]);
await galTxt.setFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('note') });
await ph.waitForTimeout(400);
assert.equal(await ph.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /pas une image/.test(t.textContent))), false, 'fichier texte choisi : ignoré sans toast');
assert.equal(await ph.locator('.int-gitem').count(), 4);
// Ctrl+V sur la fiche (v19 : écouteur du document) : la capture est ajoutée ; du texte collé dans un champ reste au champ
const colle4 = await ph.evaluate(b64 => {
  const f = () => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'capture.png', { type: 'image/png' });
  const cb = new DataTransfer(); cb.items.add(f());
  const image = !document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cb, bubbles: true, cancelable: true }));
  const cbTexte = new DataTransfer(); cbTexte.setData('text/plain', 'Texte Office'); cbTexte.items.add(f());
  const texte = !document.querySelector('#int-f-technique').dispatchEvent(new ClipboardEvent('paste', { clipboardData: cbTexte, bubbles: true, cancelable: true }));
  return { image, texte };
}, IMG64);
assert.deepEqual(colle4, { image: true, texte: false }, 'image prise (collage empêché), texte laissé au champ');
await ph.waitForFunction(() => document.querySelectorAll('.int-gitem img[src^="data:image/jpeg"]').length === 5);
await ph.waitForFunction(() => !AP2.magasin.file().length);
phs = await photosSrv('Défaut capteur');
assert.equal(phs.length, 5, 'cinq photos sur la fiche au serveur');
assert.ok(phs.every(p => p.fichier), 'toutes dans Drive');
// légende (placeholder v19 « Légende… ») : enregistrée en quittant le champ
assert.deepEqual(await ph.$$eval('.int-gcap', l => l.map(x => x.placeholder)), ['Légende…', 'Légende…', 'Légende…', 'Légende…', 'Légende…']);
await ph.fill('.int-gitem >> nth=0 >> .int-gcap', 'Armoire A3 avant reprise');
await ph.press('.int-gitem >> nth=0 >> .int-gcap', 'Tab');
await ph.waitForFunction(([p, id]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.find(x => x.id === id).legende === 'Armoire A3 avant reprise', [PRJ4, phs[0].id]);
// légende en cours de frappe, puis changement de page : enregistrée (crochet avantDeQuitter), puis onglet fermé (pagehide)
await ph.fill('.int-gitem >> nth=1 >> .int-gcap', 'Plaque signalétique');
await ph.evaluate(() => { location.hash = 'cockpit'; });
await ph.waitForSelector('#bandeau');
await ph.waitForFunction(([p, id]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.find(x => x.id === id).legende === 'Plaque signalétique', [PRJ4, phs[1].id]);
await ph.goBack();
await ph.waitForSelector('.int-gitem');
await ph.fill('.int-gitem >> nth=2 >> .int-gcap', 'Bornier X12');
await ph.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await ph.waitForFunction(([p, id]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.find(x => x.id === id).legende === 'Bornier X12', [PRJ4, phs[2].id]);
// deux légendes de suite, puis un autre champ : la réponse à la première arrive pendant la seconde ; la seconde, quittée
// pendant que son envoi est en vol, reste affichée pendant la frappe dans le champ suivant (pas de repeinture à vide)
const legendesVues = () => ph.$$eval('.int-gcap', l => l.slice(3, 5).map(x => x.value));
await ph.click('.int-gitem >> nth=3 >> .int-gcap');
await ph.keyboard.type('Capteur LT-101');
await ph.click('.int-gitem >> nth=4 >> .int-gcap');
await ph.waitForFunction(([p, id]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.find(x => x.id === id).legende === 'Capteur LT-101', [PRJ4, phs[3].id]);
await ph.waitForTimeout(300);
await ph.keyboard.type('Câblage repris');
await ph.click('#int-f-equipement');
assert.deepEqual(await legendesVues(), ['Capteur LT-101', 'Câblage repris'], 'seconde légende gardée à la sortie du champ');
await ph.waitForFunction(([p, id]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.find(x => x.id === id).legende === 'Câblage repris', [PRJ4, phs[4].id]);
await ph.keyboard.type('X');
await ph.waitForTimeout(600);
assert.deepEqual(await legendesVues(), ['Capteur LT-101', 'Câblage repris'], 'seconde légende affichée pendant la frappe dans Équipement');
assert.equal(await ph.evaluate(() => document.activeElement.id), 'int-f-equipement');
await ph.keyboard.press('Backspace');
await ph.evaluate(() => document.activeElement.blur());
await ph.waitForFunction(() => !AP2.magasin.file().length);
assert.deepEqual(await legendesVues(), ['Capteur LT-101', 'Câblage repris']);
// visionneuse : toucher la vignette l'agrandit (image seule, sans légende : v19 ouvrirImage), un toucher ou Échap ferme
await ph.click('.int-gitem >> nth=0 >> .int-gthumb');
await ph.waitForSelector('.visionneuse img[src^="data:image/jpeg"]');
assert.equal(await ph.locator('.visionneuse .vis-legende').count(), 0, 'pas de légende dans la visionneuse');
assert.equal((await ph.textContent('.visionneuse')).trim(), '');
await ph.keyboard.press('Escape');
assert.equal(await ph.locator('.visionneuse').count(), 0);
await ph.click('.int-gitem >> nth=0 >> .int-gthumb');
await ph.click('.visionneuse');
assert.equal(await ph.locator('.visionneuse').count(), 0);
// ✕ : « Supprimer cette photo ? » (v19 confirm) ; Annuler ne change rien ; Supprimer → fichier à la corbeille de Drive
const fichierRetire = phs[4].fichier;
await ph.click('.int-gitem >> nth=4 >> .int-gdel');
assert.equal(await ph.textContent('.modale header'), 'Supprimer la photo');
assert.equal(await ph.textContent('.modale .corps p >> nth=0'), 'Supprimer cette photo ?');
await ph.click('.modale button:text-is("Annuler")');
assert.equal(await ph.locator('.int-gitem').count(), 5);
await ph.click('.int-gitem >> nth=4 >> .int-gdel');
await ph.click('.modale button:text-is("Supprimer")');
await ph.waitForFunction(() => document.querySelectorAll('.int-gitem').length === 4);
await ph.waitForFunction(([p]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Défaut capteur/.test(f.titre)).photos.length === 4, [PRJ4]);
assert.equal((await cheminDrive(fichierRetire)).corbeille, true, 'fichier à la corbeille');
assert.equal(await ph.textContent('.int-sect-t small >> nth=0'), '4');
// hors ligne : rangée sur l'appareil (« à envoyer », image affichée depuis l'appareil), envoyée au retour du réseau
await ph.evaluate(() => window.AP2_DEMO.reseau(true));
const [galHL] = await Promise.all([ph.waitForEvent('filechooser'), ph.click('#int-galerie')]);
await galHL.setFiles({ name: 'hl.png', mimeType: 'image/png', buffer: image });
await ph.waitForSelector('.int-gitem:has-text("à envoyer") img[src^="data:image/jpeg"]');
await ph.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /^1 photo ajoutée \(sur cet appareil, envoi au retour du réseau\)$/.test(t.textContent.trim())));
assert.deepEqual(await ph.evaluate(() => AP2.magasin.file().map(o => [o.d, o.a])), [['interventions', 'envoyerPhoto']]);
await shot(ph, '18-interventions-photos-hors-ligne');
await ph.evaluate(() => window.AP2_DEMO.reseau(false));
await ph.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
phs = await photosSrv('Défaut capteur');
assert.equal(phs.length, 5);
assert.equal((await cheminDrive(phs[4].fichier)).chemin, 'Affaires/24-117/Interventions/Photos');
await ph.waitForFunction(() => !document.querySelector('.int-gitem .a-envoyer'));
// rôle lecture : vignettes et légendes visibles ; ni zone, ni 📷 / 🖼️, ni légende modifiable, ni ✕
await ph.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
await ph.waitForSelector('.int-gitem img[src^="data:image/jpeg"]');
assert.equal(await ph.locator('.int-gitem').count(), 5);
assert.equal(await ph.locator('.int-gitem input, .int-gdel, #int-depot, #int-photo, #int-galerie').count(), 0);
assert.equal(await ph.textContent('.int-gitem >> nth=0 >> figcaption'), 'Armoire A3 avant reprise');
await ph.click('.int-gitem >> nth=0 >> .int-gthumb');
await ph.waitForSelector('.visionneuse img[src^="data:image/jpeg"]');
await ph.click('.visionneuse');
await ph.evaluate(() => { AP2.ctx.moi.role = 'admin'; AP2.ctx.aller(location.hash.slice(1)); });
await ph.waitForSelector('#int-depot');
// Ctrl+V sur la liste : rien (v19 : seulement sur l'écran fiche)
await ph.click('#int-retour');
await ph.waitForSelector('.int-carte');
assert.equal(await ph.evaluate(b64 => { const cb = new DataTransfer(); cb.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'x.png', { type: 'image/png' })); return !document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cb, bubbles: true, cancelable: true })); }, IMG64), false, 'collage laissé au navigateur sur la liste');
// E2 : fiche supprimée → ses fichiers à la corbeille de Drive, ses images effacées de l'appareil
const idsPh = phs.map(p => p.id), fichiersPh = phs.map(p => p.fichier);
assert.deepEqual(await ph.evaluate(ids => Promise.all(ids.map(id => AP2.photos.local(id).then(r => !!r))), idsPh), [true, true, true, true, true], 'images gardées sur l\'appareil');
await ph.click('.int-carte:has-text("Défaut capteur")');
await ph.waitForSelector('.int-fiche');
await ph.click('#int-supprimer');
await ph.click('.modale button:text-is("🗑 Supprimer")');
await ph.waitForSelector('.int-carte');
await ph.waitForFunction(() => !AP2.magasin.file().length);
await ph.waitForFunction(ids => Promise.all(ids.map(id => AP2.photos.local(id))).then(l => l.every(r => !r)), idsPh);
for (const f of fichiersPh) assert.equal((await cheminDrive(f)).corbeille, true, 'fichier de la fiche supprimée à la corbeille');
await ph.close();
// Téléphone 390 px : deux vignettes par ligne, ✕ et légende de 44 px, rien ne déborde
const pt = await page('terrain', 390, 'interventions');
await pt.waitForSelector('#int-projet');
await pt.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await pt.waitForSelector('.int-carte');
await pt.click('.int-carte:has-text("Défaut capteur")');
await pt.waitForSelector('.int-fiche');
const [galT] = await Promise.all([pt.waitForEvent('filechooser'), pt.click('#int-galerie')]);
await galT.setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: image }, { name: 'b.png', mimeType: 'image/png', buffer: image }, { name: 'c.png', mimeType: 'image/png', buffer: image }]);
await pt.waitForFunction(() => document.querySelectorAll('.int-gitem img[src^="data:image/jpeg"]').length === 3);
const mt = await pt.evaluate(() => {
  const it = [...document.querySelectorAll('.int-gitem')].map(x => x.getBoundingClientRect());
  return { large: document.documentElement.scrollWidth, parLigne: it.filter(r => Math.abs(r.top - it[0].top) < 2).length,
    petits: [...document.querySelectorAll('.int-gdel, .int-gcap')].map(x => Math.round(Math.min(x.getBoundingClientRect().height, x.classList.contains('int-gdel') ? x.getBoundingClientRect().width : 99))).filter(h => h < 44) };
});
assert.deepEqual(mt, { large: 390, parLigne: 2, petits: [] }, 'téléphone : ' + JSON.stringify(mt));
await shot(pt, '19-interventions-photos-telephone');
await pt.close();

// Interventions T5 (v19 imprimerFiche_, btnArchiveCR, exportHtml) : 🖨 Imprimer (n° attribué s'il manque, n° en double,
// ce qui manque au client, photos pas chargées, impression puis dépôt du PDF ; refusée : rien de déposé), file des dépôts
// (hors ligne : gardé, bandeau rouge, déposé au retour du réseau ; une réimpression remplace l'entrée en attente),
// 📤 (rapport complet de la liste filtrée déposé sans fenêtre), ☰ › 🖼 Rapport complet (photos) téléchargé
const dc = await page('terrain', 1280, 'interventions');
await dc.waitForSelector('#int-projet');
await dc.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
await dc.waitForSelector('.int-carte');
const PRJ5 = dc.url().match(/prj-[^/]+$/)[0];
const rapportsDemo = () => dc.evaluate(() => {
  const racine = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('AP2_RACINE_ID'));
  try { return racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Interventions').next().getFoldersByName('Rapports').next().f.filter(f => !f.corbeille).map(f => ({ nom: f.nom, c: String(f.c), desc: f.description })); } catch (e) { return []; }
});
const JOUR5 = await dc.evaluate(() => AP2.magasin.aujourdhui());
await dc.evaluate(() => { window.__imprime = []; window.__refus = false; AP2.chantierUI.imprimerPuis = h => { window.__imprime.push(h); return window.__refus ? Promise.reject(new Error('Impression refusée par le navigateur.')) : Promise.resolve(); }; });
assert.equal(await dc.locator('#int-deposer[data-tranche], #int-rapport[data-tranche]').count(), 0, 'T5 livrée : 📤 et 🖼 actifs');
// fiche la moins récente d'un n° en double : une seule question (v19), Annuler → rien d'imprimé ni de déposé
await dc.click('.int-carte:has-text("Défaut capteur de niveau LT-101")');
await dc.waitForSelector('.int-fiche');
assert.equal(await dc.locator('#int-imprimer[data-tranche]').count(), 0, '🖨 actif');
await dc.click('#int-imprimer');
await dc.waitForSelector('.modale header:text-is("N° en double")');
assert.match(await dc.textContent('.modale .corps'), /^Le n° INT-\d{4}-002 est aussi porté par « Reprise programmation séquence dégrillage » \(\d\d\/\d\d\/\d{4}\) \(fiche plus récente : c’est elle qu’il faut renuméroter\)\.Imprimer cette fiche sous ce n° \?$/);
assert.deepEqual(await dc.$$eval('.modale footer button', l => l.map(x => x.textContent)), ['Annuler', 'OK']);
await dc.click('.modale button:text-is("Annuler")');
await dc.waitForFunction(() => !document.querySelector('.modale'));
await dc.waitForTimeout(300);
assert.equal(await dc.evaluate(() => window.__imprime.length), 0, 'Annuler : rien d\'imprimé');
// OK → imprimée (fiche complète : pas d'autre question), puis le PDF déposé dans Interventions/Rapports, bandeau vert
await dc.click('#int-imprimer');
await dc.click('.modale button:text-is("OK")');
await dc.waitForFunction(() => window.__imprime.length === 1);
const fiche5 = await dc.evaluate(() => window.__imprime[0]);
assert.match(fiche5, /<title>Rapport d’intervention INT-\d{4}-002 — Défaut capteur de niveau LT-101<\/title>/);
assert.match(fiche5, /<h1>Rapport d’intervention n° INT-\d{4}-002<\/h1>/);
assert.deepEqual([...fiche5.matchAll(/<tr><th>([^<]+)<\/th>/g)].map(m => m[1]).slice(0, 8), ['Client / site', 'Projet / ligne', 'Date', 'Intervenant', 'Heures', 'Durée', 'Équipement / référence', 'Statut de la fiche'], 'cartouche v19');
assert.match(fiche5, /<td>appel 07:45 · arrivée 09:10 · fin 11:40<\/td>/);
assert.match(fiche5, /<div class="etat moyen">État final : En service avec une solution provisoire<\/div>/);
assert.match(fiche5, /<div class="pied">Rapport d’intervention n° INT-\d{4}-002 du \d\d\/\d\d\/\d{4} — édité le \d\d\/\d\d\/\d{4} à \d\d:\d\d<\/div>/);
assert.doesNotMatch(fiche5, /capot pare-soleil/, 'le REX reste interne (v19)');
await dc.waitForSelector('.depot-bandeau.ok');
const nomFiche5 = 'interventions-fiche-TRAITEMENT-EAUX-' + fiche5.match(/INT-\d{4}-002/)[0] + '-' + JOUR5 + '.pdf';
assert.equal(await dc.textContent('.depot-bandeau.ok span'), '✓ PDF déposé dans Interventions/Rapports (' + nomFiche5 + ')');
assert.equal(await dc.getAttribute('.depot-bandeau.ok', 'role'), 'status');
let r5 = await rapportsDemo();
assert.deepEqual(r5.map(f => f.nom), [nomFiche5]);
assert.equal(r5[0].desc, 'autopilot2:interventions:' + PRJ5);
assert.doesNotMatch(r5[0].c, /<script/i, 'scripts retirés au dépôt');
const fermer = await dc.$eval('.depot-bandeau .depot-fermer', x => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), x.getAttribute('aria-label')]; });
assert.ok(fermer[0] >= 44 && fermer[1] >= 44 && fermer[2] === 'Fermer', '✕ de 44 px : ' + fermer);
await dc.click('.depot-bandeau .depot-fermer');
await dc.waitForFunction(() => !document.querySelector('.depot-bandeau'));
// impression refusée par le navigateur : toast, rien de déposé (C12, v19 : return avant le dépôt)
await dc.evaluate(() => { window.__refus = true; });
await dc.click('#int-imprimer');
await dc.click('.modale button:text-is("OK")');
await dc.waitForSelector('.toast.nok:has-text("Impression refusée par le navigateur.")');
await dc.waitForTimeout(400);
assert.equal(await dc.locator('.depot-bandeau').count(), 0);
assert.equal((await rapportsDemo()).length, 1);
await dc.evaluate(() => { window.__refus = false; });
// fiche la plus récente du doublon : « OK = la renuméroter en … puis continuer » → renumérotée sans autre question ;
// ce qui manque au client (ordre v19) : « Imprimer quand même ? »
await dc.click('#int-retour');
await dc.click('.int-carte:has-text("Reprise programmation")');
await dc.waitForSelector('.int-fiche');
await dc.click('#int-imprimer');
await dc.waitForSelector('.modale header:text-is("N° en double")');
assert.match(await dc.textContent('.modale .corps'), /^Le n° INT-\d{4}-002 est aussi porté par « Défaut capteur de niveau LT-101 » \(\d\d\/\d\d\/\d{4}\)\.Cette fiche est la plus récente\.OK = la renuméroter en INT-\d{4}-005 puis continuer\. Annuler = autre choix\.$/);
await dc.click('.modale button:text-is("Annuler")');
await dc.waitForSelector('.modale .corps:has-text("Imprimer quand même cette fiche")');
assert.match(await dc.textContent('.modale .corps'), /^Imprimer quand même cette fiche sous le n° INT-\d{4}-002, qui est en double \?$/);
await dc.click('.modale button:text-is("Annuler")');
await dc.waitForTimeout(300);
assert.equal(await dc.evaluate(() => window.__imprime.length), 2, 'Annuler puis Annuler : arrêt');
await dc.click('#int-imprimer');
await dc.click('.modale button:text-is("OK")');
await dc.waitForSelector('.toast:has-text("Renumérotée : INT-")');
await dc.waitForSelector('.modale header:text-is("Fiche incomplète")');
assert.equal(await dc.textContent('.modale .corps'), 'Pour que le client comprenne la fiche, il manque : l’heure d’arrivée, l’heure de fin.Imprimer quand même ?');
await dc.click('.modale button:text-is("OK")');
await dc.waitForFunction(() => window.__imprime.length === 3);
assert.match(await dc.evaluate(() => window.__imprime[2]), /<h1>Rapport d’intervention n° INT-\d{4}-005<\/h1>/, 'imprimée sous le nouveau n°');
assert.match(await dc.inputValue('#int-f-numero'), /^INT-\d{4}-005$/, 'la fiche est repeinte avec son nouveau n°');
await dc.waitForFunction(() => document.querySelectorAll('.depot-bandeau.ok').length === 1);
assert.equal((await rapportsDemo()).length, 2);
// fiche sans n° : un n° lui est attribué avant l'impression (année de sa date), puis enregistré
await dc.evaluate(() => { const d = AP2.magasin.document('interventions', '24-117', location.hash.split('/')[2]); return AP2.magasin.appliquer('interventions', '24-117', location.hash.split('/')[2], { operation: 'modifierFiche', id: d.fiches.find(f => /Visite de contrôle/.test(f.titre)).id, champs: { numero: '' } }); });
await dc.click('#int-retour');
await dc.click('.int-carte:has-text("Visite de contrôle")');
await dc.waitForSelector('.int-fiche');
assert.equal(await dc.inputValue('#int-f-numero'), '');
await dc.click('#int-imprimer');
await dc.waitForSelector('.modale header:text-is("Fiche incomplète")');
assert.equal(await dc.textContent('.modale .corps'), 'Pour que le client comprenne la fiche, il manque : le client / site, l’heure d’arrivée, l’heure de fin, l’état final.Imprimer quand même ?');
await dc.click('.modale button:text-is("Annuler")');
await dc.waitForFunction(() => /^INT-\d{4}-006$/.test(document.querySelector('#int-f-numero').value));
assert.match((await dc.evaluate(p => Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => /Visite de contrôle/.test(f.titre)).numero, PRJ5)), /^INT-\d{4}-006$/, 'n° enregistré même si l\'impression est abandonnée (v19 : save() d\'abord)');
// hors ligne : imprimée, gardée sur l'appareil (bandeau rouge persistant) ; réimprimée : une seule entrée ; déposée au retour du réseau
await dc.evaluate(() => window.AP2_DEMO.reseau(true));
await dc.click('#int-imprimer');
await dc.click('.modale button:text-is("OK")');
await dc.waitForSelector('.depot-bandeau.ko');
const nomVisite = 'interventions-fiche-TRAITEMENT-EAUX-' + (await dc.inputValue('#int-f-numero')) + '-' + JOUR5;
assert.equal(await dc.textContent('.depot-bandeau.ko span'), '⚠ « ' + nomVisite + ' » pas encore déposé dans Interventions/Rapports : hors ligne. Gardé sur cet appareil, renvoyé tout seul au retour du réseau.');
assert.equal(await dc.getAttribute('.depot-bandeau.ko', 'role'), 'alert');
assert.equal(await dc.locator('.depot-bandeau.ko button:text-is("Réessayer")').count(), 0);
await dc.fill('#int-f-titre', 'Visite de contrôle armoire AR-01 (réimprimée)');
await dc.click('#int-imprimer');
await dc.click('.modale button:text-is("OK")');
await dc.waitForFunction(() => window.__imprime.length === 5);
await dc.waitForTimeout(300);
assert.equal(await dc.locator('.depot-bandeau:has-text("' + nomVisite + '")').count(), 1, 'un bandeau par document');
assert.deepEqual(await dc.evaluate(() => AP2.depots.enAttente().then(l => l.map(x => x.nom))), [nomVisite], 'une seule entrée en attente');
assert.equal((await rapportsDemo()).length, 2, 'rien de déposé hors ligne');
await dc.evaluate(() => window.AP2_DEMO.reseau(false));
await dc.waitForSelector('.depot-bandeau.ok:has-text("' + nomVisite + '")', { timeout: 8000 });
assert.equal(await dc.locator('.depot-bandeau.ko').count(), 0, 'le rouge est remplacé par le vert');
r5 = await rapportsDemo();
assert.equal(r5.length, 3);
assert.match(r5.find(f => f.nom === nomVisite + '.pdf').c, /\(réimprimée\)/, 'c\'est la dernière impression qui est déposée');
assert.deepEqual(await dc.evaluate(() => AP2.depots.enAttente()), []);
// 📤 : rapport complet de la liste filtrée, déposé sans fenêtre (REX compris : choix 3), filtres dits ; liste vide : « Rien à déposer »
await dc.click('#int-retour');
await dc.waitForSelector('.int-carte');
await dc.selectOption('#int-site', 'Bassin d\'aération');
await dc.waitForFunction(() => document.querySelectorAll('.int-carte').length === 2);
await dc.selectOption('#int-statut', 'terminee');
await dc.waitForFunction(() => document.querySelectorAll('.int-carte').length === 1);
await dc.click('#int-deposer');
await dc.waitForFunction(() => document.querySelectorAll('.depot-bandeau.ok').length === 1 && /interventions-rapport/.test(document.querySelector('.depot-bandeau.ok').textContent));
assert.equal(await dc.locator('.modale').count(), 0, 'aucune fenêtre');
const nomRapport = 'interventions-rapport-TRAITEMENT-EAUX-' + JOUR5 + '.pdf';
assert.equal(await dc.textContent('.depot-bandeau.ok span'), '✓ PDF déposé dans Interventions/Rapports (' + nomRapport + ')');
const rap = (await rapportsDemo()).find(f => f.nom === nomRapport).c;
assert.match(rap, /<h1>Interventions — Bassin d'aération<\/h1><div class="head">1 intervention\(s\) &middot; 45 min cumulées &middot; export du \d\d\/\d\d\/\d{4} &middot; filtres : statut Terminée<\/div>/);
assert.deepEqual([...rap.matchAll(/<h2>[^<]+ — ([^<]+)<\/h2>/g)].map(m => m[1]), ['Contrôle échelle LT-101 avec l\'exploitant']);
await dc.fill('#int-q', 'aucune fiche ne contient ceci');
await dc.waitForSelector('.int-vide');
await dc.click('#int-deposer');
await dc.waitForSelector('.toast:has-text("Rien à déposer")');
await dc.fill('#int-q', '');
await dc.selectOption('#int-statut', '');
await dc.selectOption('#int-site', '');
// ☰ › 🖼 Rapport complet (photos) : fichier .html autoportant interventions[-site]-AAAA-MM-JJ.html, toast v19, REX compris
await dc.click('#int-menu');
const [tele] = await Promise.all([dc.waitForEvent('download'), dc.click('#int-rapport')]);
assert.equal(tele.suggestedFilename(), 'interventions-' + JOUR5 + '.html');
const html5 = (await import('node:fs')).readFileSync(await tele.path(), 'utf8');
assert.match(html5, /^<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Interventions<\/title>/);
assert.match(html5, /<div class="head">5 intervention\(s\) &middot; 8 h 15 cumulées &middot; export du \d\d\/\d\d\/\d{4}<\/div>/);
assert.match(html5, /💡 Retour d'expérience<\/h3><p>Prévoir un capot pare-soleil/);
await dc.waitForSelector('.toast:has-text("Rapport complet exporté")');
// nom avec le site, accents gardés (E13) : vérifié sur le nom demandé au navigateur (le Chromium des tests remplace un nom
// non ASCII par « download » : à vérifier sur un vrai déploiement, PLAN-SUITE § 7)
await dc.evaluate(() => { const t = AP2.ui.telecharger; window.__noms = []; AP2.ui.telecharger = (n, c, ty) => { window.__noms.push(n); return t(n, c, ty); }; });
await dc.selectOption('#int-site', 'Bassin d\'aération');
await dc.click('#int-rapport');
await dc.waitForFunction(() => window.__noms.length === 1);
assert.deepEqual(await dc.evaluate(() => window.__noms), ['interventions-Bassin d\'aération-' + JOUR5 + '.html']);
await dc.selectOption('#int-site', '');
// photos de la fiche : imprimées (56 mm au plus, légende) ; une photo pas encore chargée (hors ligne, absente de
// l'appareil) est dite avant : « 1 photo n’est pas encore chargée et manquera à la fiche. Imprimer quand même ? »
await dc.click('.int-carte:has-text("Défaut capteur")');
await dc.waitForSelector('.int-fiche');
const idPh5 = await dc.evaluate(png => AP2.photos.reduire('data:image/png;base64,' + png, 1400).then(jpg => {
  const prj = location.hash.split('/')[2], f = AP2.magasin.document('interventions', '24-117', prj).fiches.find(x => /Défaut capteur/.test(x.titre));
  return AP2.magasin.photo('interventions', '24-117', prj, f.id, jpg, 'Sonde encrassée').then(() => AP2.magasin.document('interventions', '24-117', prj).fiches.find(x => x.id === f.id).photos[0].id);
}), IMG64);
await dc.waitForSelector('.int-gitem img[src^="data:image/"]');
const nImp = await dc.evaluate(() => window.__imprime.length);
await dc.click('#int-imprimer');
await dc.waitForFunction(n => window.__imprime.length === n + 1, nImp);
assert.match(await dc.evaluate(() => window.__imprime[window.__imprime.length - 1]), /<div class="ph"><figure><img src="data:image\/(jpeg|png);base64,[^"]+"><figcaption>Sonde encrassée<\/figcaption><\/figure><\/div>/);
// légende modifiée puis 🖨 aussitôt (son envoi est encore en vol) : la fiche imprimée et le PDF déposé portent la
// légende tapée (v19 : enregistrée à chaque frappe)
await dc.fill('.int-gitem [data-legende]', 'Sonde après nettoyage');
await dc.click('#int-imprimer');
await dc.waitForFunction(n => window.__imprime.length === n + 2, nImp);
assert.match(await dc.evaluate(() => window.__imprime[window.__imprime.length - 1]), /<figcaption>Sonde après nettoyage<\/figcaption>/, 'légende tapée sur la fiche imprimée');
await dc.waitForFunction(id => { const p = location.hash.split('/')[2]; return Interventions_.lire({ code: '24-117', projet: p }).fiches.some(f => (f.photos || []).some(q => q.id === id && q.legende === 'Sonde après nettoyage')); }, idPh5);
{
  let dernier = '';
  for (let i = 0; i < 40 && !/Sonde après nettoyage/.test(dernier); i++) { await dc.waitForTimeout(100); dernier = ((await rapportsDemo()).find(f => /-fiche-/.test(f.nom) && /Sonde/.test(f.c)) || {}).c || ''; }
  assert.match(dernier, /<figcaption>Sonde après nettoyage<\/figcaption>/, 'légende tapée sur le PDF déposé');
}
await dc.evaluate(id => AP2.photos.oublier(id).then(() => window.AP2_DEMO.reseau(true)), idPh5);
await dc.click('#int-imprimer');
await dc.waitForSelector('.modale header:text-is("Photos manquantes")');
assert.equal(await dc.textContent('.modale .corps'), '1 photo n’est pas encore chargée et manquera à la fiche.Imprimer quand même ?');
await dc.click('.modale button:text-is("Annuler")');
await dc.waitForTimeout(300);
assert.equal(await dc.evaluate(() => window.__imprime.length), nImp + 2, 'Annuler : rien d\'imprimé');
await dc.evaluate(() => window.AP2_DEMO.reseau(false));
await dc.click('#int-retour');
await dc.waitForSelector('.int-carte');
// rôle lecture : 🖨 imprime sans attribuer de n° ni déposer ; 📤 absent ; 🖼 reste
await dc.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
await dc.waitForSelector('.int-carte');
assert.equal(await dc.locator('#int-deposer').count(), 0);
assert.equal(await dc.locator('#int-rapport').count(), 1);
await dc.click('.int-carte:has-text("Mise en service pompes")');
await dc.waitForSelector('.int-fiche');
const avantLecture = (await rapportsDemo()).length, nLecture = await dc.evaluate(() => window.__imprime.length);
await dc.click('#int-imprimer');
await dc.waitForFunction(n => window.__imprime.length === n + 1, nLecture);
await dc.waitForTimeout(400);
assert.equal((await rapportsDemo()).length, avantLecture, 'lecture : rien de déposé');
await dc.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
await shot(dc, '20-interventions-documents');
await dc.close();

// Interventions T6 (v19 L1-AT-77, CH:2403-2484, IV:802-888) : « 📋 Faire en intervention » sur une action ouverte du Suivi,
// bandeau « Demande du Suivi Chantier » (Créer la fiche / Lier une fiche existante / Ignorer), lignes 📋 sous l'action,
// règle « toutes les fiches liées terminées → À valider » et son toast, lignes « Intervention à suivre » du Cockpit
const t6 = await page('terrain', 1280, 'cockpit');
await t6.waitForSelector('#rub-debloquer .rangee');
const P6 = await t6.evaluate(() => { const d = AP2.magasin.documents('interventions').find(x => x.doc.fiches.length === 5); return { code: d.code, projet: d.projet }; });
const act6 = t => t6.evaluate(([c, p, t]) => AP2.magasin.chantier(c, p).actions.find(a => a.texte.includes(t)), [P6.code, P6.projet, t]);
const fiches6 = () => t6.evaluate(([c, p]) => AP2.magasin.document('interventions', c, p).fiches, [P6.code, P6.projet]);
// Cockpit (lecture seule) : « Intervention à suivre » dans À débloquer, après les « À valider » du projet ; l'alerte en
// détail ; ↗ Ouvrir seul (pas de Fait ni de Reporter) ; le compteur de la rubrique la compte, la puce « À valider » non
assert.deepEqual(await t6.$$eval('#rub-debloquer .rangee .libelle', l => l.map(x => x.childNodes[0].textContent)), ['Valider l\'échelle LT-101 avec l\'exploitant', 'P002 Sectionneur de porte', 'Défaut capteur de niveau LT-101'], 'E5 : « Sous réserve » entre À valider et Intervention à suivre');
const ligneInt = '#rub-debloquer .rangee:has-text("Défaut capteur de niveau LT-101")';
assert.equal(await t6.textContent(ligneInt + ' small'), 'Intervention à suivre · Échelle à faire valider par l\'exploitant avant la remise en automatique.');
assert.equal(await t6.locator(ligneInt + ' [data-geste]').count(), 0, 'ni ✓ Fait ni ⏭ Reporter (v19 : sans identifiant d\'action)');
assert.equal(await t6.textContent('#rub-debloquer header .compteur'), '3');
assert.match(await t6.textContent('#chiffres'), /1 À valider/, 'la puce « À valider » ne compte que les actions (v19 cpt.avalider)');
// une fiche terminée liée à une action ouverte : le Cockpit n'écrit rien (C3), même après une nouvelle copie du serveur
await t6.evaluate(([c, p]) => { const d = AP2.magasin.document('interventions', c, p), f = d.fiches.find(x => /Mise en service pompes/.test(x.titre)), a = AP2.magasin.chantier(c, p).actions.find(x => /V-410/.test(x.texte));
  return AP2.magasin.appliquer('interventions', c, p, { operation: 'lierAction', id: f.id, action: { id: a.id, description: a.texte } }); }, [P6.code, P6.projet]);
await t6.evaluate(() => AP2.magasin.forcer());
await t6.waitForTimeout(400);
assert.equal((await act6('V-410')).statut, 'a-faire', 'le Cockpit n\'applique pas la règle (v19 : seul le Suivi l\'applique)');
assert.deepEqual(await t6.evaluate(() => AP2.magasin.file()), []);
// ↗ Ouvrir mène à la fiche (E17 ; v19 : au projet), « Projet … ouvert »
await t6.click(ligneInt + ' [data-ouvrir-interv]');
await t6.waitForSelector('.int-fiche');
assert.equal(await t6.inputValue('#int-f-titre'), 'Défaut capteur de niveau LT-101');
await t6.waitForSelector('.toast:has-text("Projet TRAITEMENT EAUX ouvert")');
// Suivi chantier du projet : la règle s'applique à l'affichage (op automatique, toast v19 compté sur les actions qui n'étaient pas « À valider »)
await t6.evaluate(([c, p]) => { location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [P6.code, P6.projet]);
await t6.waitForSelector('.carte-action:has-text("V-410")');
await t6.waitForSelector('.toast:has-text("1 action(s) à valider : interventions terminées")');
await t6.waitForFunction(() => !AP2.magasin.file().length);
const v410 = await act6('V-410');
assert.equal(v410.statut, 'a-valider');
assert.equal(v410.intervValidees.length, 1);
await t6.waitForSelector('.carte-action:has-text("V-410") [data-cycle]:text-is("À valider")');
// lignes 📋 sous l'action (n° · date · statut), lues dans la copie de l'appareil
const ligneV410 = await t6.textContent('.carte-action:has-text("V-410") .act-int');
assert.match(ligneV410, /^📋 INT-\d{4}-001 · \d\d\/\d\d\/\d{4} · Terminée$/);
assert.match(await t6.textContent('.carte-action:has-text("LT-101") .act-int'), /^📋 INT-\d{4}-003 · \d\d\/\d\d\/\d{4} · Terminée$/);
// remise « À faire » par la pastille : pas reforcée tant que le même ensemble de fiches reste terminé (v19 intervValidees)
await t6.click('.carte-action:has-text("V-410") [data-cycle]');
await t6.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await act6('V-410')).statut, 'a-faire');
await t6.evaluate(() => AP2.magasin.forcer());
await t6.waitForTimeout(400);
assert.equal((await act6('V-410')).statut, 'a-faire', 'remise « À faire » : non reforcée');
// « 📋 Faire en intervention » : sur toute action ouverte (« À valider » compris), après la pastille et les notes ; pas sur une terminée
const gestes410 = await t6.$$eval('.carte-action:has-text("V-410") .gestes-action > *', l => l.map(x => x.dataset.cycle ? 'pastille' : x.dataset.notes ? 'notes' : x.dataset.intervFaire ? x.textContent : '…'));
assert.deepEqual(gestes410.slice(0, 3), ['pastille', 'notes', '📋 Faire en intervention']);
assert.equal(await t6.locator('.carte-action:has-text("LT-101") [data-interv-faire]').count(), 1, 'reste sur « À valider »');
assert.equal(await t6.locator('.carte-action.terminee [data-interv-faire]').count(), 0);
const hBtn = await t6.$eval('.carte-action:has-text("V-410") [data-interv-faire]', x => x.getBoundingClientRect().height);
assert.ok(hBtn >= 44, 'cible tactile : ' + hBtn);
// clic : rien n'est écrit ; Interventions s'ouvre sur le projet, bandeau v19 (sans le « — » final)
await t6.click('.carte-action:has-text("Essais boucle FT-201") [data-interv-faire]');
await t6.waitForSelector('#int-demande:not([hidden])');
assert.match(t6.url(), new RegExp('#intervention/' + P6.code + '/' + P6.projet + '$'));
await t6.waitForSelector('.toast:has-text("Projet TRAITEMENT EAUX ouvert")');
assert.equal(await t6.textContent('#int-demande .ba-t'), 'Demande du Suivi Chantier : action « Essais boucle FT-201 à FT-208 avec le client »');
assert.deepEqual(await t6.$$eval('#int-demande .ba-b .btn', l => l.map(x => x.textContent)), ['Créer la fiche', 'Lier une fiche existante ▾', 'Ignorer']);
assert.deepEqual(await t6.evaluate(() => AP2.magasin.file()), [], 'rien n\'est écrit avant le choix');
for (const h of await t6.$$eval('#int-demande .btn', l => l.map(x => x.getBoundingClientRect().height))) assert.ok(h >= 44, 'boutons de 44 px : ' + h);
// Lier une fiche existante ▾ : les fiches libres « n° · date · titre » (une fiche liée, même à une action supprimée, n'y est pas)
await t6.click('[data-ba="lier"]');
assert.equal(await t6.getAttribute('[data-ba="lier"]', 'aria-expanded'), 'true');
const libres6 = await t6.$$eval('#int-demande .ba-liste .btn', l => l.map(x => x.textContent));
assert.equal(libres6.length, 3, 'les 5 fiches moins les 2 liées : ' + libres6);
assert.ok(libres6.every(t => /^INT-\d{4}-00\d · \d\d\/\d\d\/\d{4} · /.test(t)), libres6.join(' | '));
// Créer la fiche : objet = description (120 caractères), objectif, En cours, site unique du projet (ici plusieurs : vide),
// « Projet / ligne » = le projet, n° suivant ; la fiche s'ouvre ; un double clic n'en crée qu'une
const avant6 = (await fiches6()).length;
await t6.$eval('[data-ba="creer"]', b => { b.click(); b.click(); });
await t6.waitForSelector('.int-fiche');
await t6.waitForSelector('.toast:has-text("Fiche créée pour l’action du Suivi Chantier")');
await t6.waitForFunction(() => !AP2.magasin.file().length);
const f6 = await fiches6();
assert.equal(f6.length, avant6 + 1, 'une seule fiche');
const cree6 = f6[0], ft6 = await act6('Essais boucle FT-201');
assert.deepEqual([cree6.titre, cree6.objectif, cree6.statut, cree6.site, cree6.projetLigne, cree6.actionSuivi.id], [ft6.texte, ft6.texte, 'en-cours', '', 'TRAITEMENT EAUX', ft6.id]);
assert.match(cree6.numero, /^INT-\d{4}-005$/);
assert.equal(await t6.isHidden('#int-demande'), true, 'demande effacée');
assert.equal(await t6.textContent('.int-lien-act span'), '↳ Action du Suivi Chantier : « Essais boucle FT-201 à FT-208 avec le client »');
// la fiche passe « Terminée » : la règle part tout de suite (v19 signalerLien_), toast, l'action est « À valider »
await t6.selectOption('#int-f-statut', 'terminee');
await t6.waitForSelector('.toast:has-text("1 action(s) à valider : interventions terminées")');
await t6.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await act6('Essais boucle FT-201')).statut, 'a-valider');
// pas de retour arrière automatique (v19, choix 4) : la fiche rouverte « En cours » laisse l'action « À valider »
await t6.selectOption('#int-f-statut', 'en-cours');
await t6.waitForFunction(() => !AP2.magasin.file().length);
assert.equal((await act6('Essais boucle FT-201')).statut, 'a-valider');
// Ignorer : rien n'est écrit, le bandeau disparaît ; Lier (fiche déjà terminée) : la vue n'ouvre pas la fiche, la règle s'applique
await t6.evaluate(([c, p]) => { location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [P6.code, P6.projet]);
await t6.waitForSelector('.carte-action:has-text("Remise du dossier") [data-interv-faire]');
await t6.click('.carte-action:has-text("Remise du dossier") [data-interv-faire]');
await t6.waitForSelector('#int-demande:not([hidden])');
await t6.click('[data-ba="ignorer"]');
assert.equal(await t6.isHidden('#int-demande'), true);
assert.deepEqual(await t6.evaluate(() => AP2.magasin.file()), []);
await t6.evaluate(([c, p]) => { location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [P6.code, P6.projet]);
await t6.waitForSelector('.carte-action:has-text("Remise du dossier") [data-interv-faire]');
await t6.click('.carte-action:has-text("Remise du dossier") [data-interv-faire]');
await t6.waitForSelector('#int-demande:not([hidden])');
await t6.click('[data-ba="lier"]');
await t6.click('#int-demande .ba-liste .btn:has-text("Reprise programmation")');
await t6.waitForSelector('.toast:has-text("Fiche liée à l’action du Suivi Chantier")');
await t6.waitForSelector('.toast:has-text("1 action(s) à valider : interventions terminées")');
await t6.waitForFunction(() => !AP2.magasin.file().length);
assert.equal(await t6.locator('.int-fiche').count(), 0, 'Lier ne quitte pas la liste (v19 render)');
assert.equal(await t6.isHidden('#int-demande'), true);
assert.equal((await act6('Remise du dossier')).statut, 'a-valider');
// rôle lecture : ni bouton ni bandeau ; les lignes 📋 restent
await t6.evaluate(([c, p]) => { AP2.ctx.moi.role = 'lecture'; location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [P6.code, P6.projet]);
await t6.waitForSelector('.carte-action:has-text("V-410") .act-int');
assert.equal(await t6.locator('[data-interv-faire]').count(), 0);
await t6.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
// domaine absent de la cible (C10) : ni bouton, ni lignes, ni règle ; au Cockpit, pas de ligne « Intervention à suivre »
await t6.evaluate(() => { window.__domaine = AP2.ctx.domaine; AP2.ctx.domaine = id => id !== 'interventions' && window.__domaine(id); AP2.ctx.aller(location.hash.slice(1)); });
await t6.waitForSelector('.carte-action:has-text("V-410")');
assert.equal(await t6.locator('[data-interv-faire], .act-int').count(), 0);
await t6.evaluate(() => { location.hash = '#cockpit'; });
await t6.waitForSelector('#chiffres .puce');
assert.equal(await t6.locator('[data-ouvrir-interv]').count(), 0);
await t6.evaluate(() => { AP2.ctx.domaine = window.__domaine; });
await t6.close();
// C30 / E15 : fiches absentes de l'appareil et serveur injoignable → une seule mention « 📋 interventions non relues » en
// tête des actions (v19 : sur chaque carte ouverte) ; relues au retour du réseau, la ligne 📋 apparaît sous l'action
const nr = await page('terrain', 1280, 'cockpit');
await nr.waitForSelector('#bandeau');
const prjNR = await nr.evaluate(() => {
  const u = { email: FAUX_GAS.email }, a = Affaires_.lire({ code: '24-117' });
  Affaires_.ajouterProjet({ code: '24-117', rev: a.rev, nom: 'Télégestion', op: 'op-essai-t6nr' }, u);
  const c = Chantier_.appliquer({ code: '24-117', projet: 'prj-essai-t6nr', rev: 0, op: 'op-essai-t6nr-a', operation: 'ajouterAction', texte: 'Paramétrer le poste local' }, u);
  Interventions_.appliquer({ code: '24-117', projet: 'prj-essai-t6nr', rev: 0, op: 'op-essai-t6nr-f', operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-302', creeLe: new Date().toISOString(), titre: 'Paramétrage', actionSuivi: { id: c.actions[0].id, description: c.actions[0].texte } }, u);
  return 'prj-essai-t6nr';
});
await nr.evaluate(p => AP2.magasin.lireAffaire('24-117').then(() => AP2.magasin.lireDocument('chantier', '24-117', p)), prjNR);
assert.equal(await nr.evaluate(p => AP2.magasin.document('interventions', '24-117', p), prjNR), null);
await nr.evaluate(() => window.AP2_DEMO.reseau(true));
await nr.evaluate(p => { location.hash = 'chantier/24-117/' + p + '/suivi'; }, prjNR);
await nr.waitForSelector('.act-int-non');
assert.equal(await nr.locator('.act-int-non').count(), 1, 'une seule mention, en tête');
assert.equal(await nr.textContent('.act-int-non'), '📋 interventions non relues');
assert.equal(await nr.locator('.carte-action .act-int').count(), 0);
await nr.evaluate(() => window.AP2_DEMO.reseau(false));
await nr.waitForSelector('.carte-action:has-text("Paramétrer le poste local") .act-int');
assert.equal(await nr.textContent('.carte-action:has-text("Paramétrer le poste local") .act-int'), '📋 INT-2026-302 · 30/11/2026 · En cours');
assert.equal(await nr.locator('.act-int-non').count(), 0);
await nr.close();
// Deux appareils : en ligne, le Suivi relit les fiches au serveur à l'ouverture du projet et au retour sur l'onglet (v19 apRpc
// load, CH:2420-2446, 2482-2484) avant la règle « À valider » : une fiche rouverte ailleurs ne la déclenche pas, la ligne 📋
// montre le statut du serveur ; refermée ailleurs, le retour sur l'onglet la relit et la règle s'applique
const da = await page('terrain', 1280, 'cockpit');
await da.waitForSelector('#rub-debloquer .rangee');
const PA = await da.evaluate(() => { const d = AP2.magasin.documents('interventions').find(x => x.doc.fiches.length === 5); return { code: d.code, projet: d.projet }; });
const infoA = await da.evaluate(([c, p]) => {
  const u = { email: FAUX_GAS.email }, a = Chantier_.lire({ code: c, projet: p }).actions.find(x => /V-410/.test(x.texte));
  const d = Interventions_.appliquer({ code: c, projet: p, rev: Interventions_.lire({ code: c, projet: p }).rev, op: 'op-essai-2app-f', operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-910', creeLe: new Date().toISOString(), titre: 'Deux appareils', statut: 'terminee', actionSuivi: { id: a.id, description: a.texte } }, u);
  return { act: a.id, f: d.fiches[0].id };
}, [PA.code, PA.projet]);
await da.evaluate(() => AP2.magasin.forcer());
await da.waitForFunction(([c, p, f]) => (AP2.magasin.document('interventions', c, p).fiches.find(x => x.id === f) || {}).statut === 'terminee', [PA.code, PA.projet, infoA.f]);
const autreAppareil = (statut, avant, op) => da.evaluate(([c, p, f, statut, avant, op]) => { const d = Interventions_.lire({ code: c, projet: p });
  Interventions_.appliquer({ code: c, projet: p, rev: d.rev, op, operation: 'modifierFiche', id: f, champs: { statut }, avant: { statut: avant } }, { email: 'collegue@exemple.fr' }); }, [PA.code, PA.projet, infoA.f, statut, avant, op]);
const actSrvA = () => da.evaluate(([c, p, a]) => Chantier_.lire({ code: c, projet: p }).actions.find(x => x.id === a).statut, [PA.code, PA.projet, infoA.act]);
await autreAppareil('en-cours', 'terminee', 'op-essai-2app-r1');
await da.evaluate(([c, p]) => { location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [PA.code, PA.projet]);
await da.waitForSelector('.carte-action:has-text("V-410") .act-int:has-text("En cours")');
await da.waitForTimeout(800);
assert.equal(await da.textContent('.carte-action:has-text("V-410") .act-int'), '📋 INT-2026-910 · 30/11/2026 · En cours', 'statut relu au serveur');
assert.equal(await da.locator('.toast:has-text("à valider : interventions terminées")').count(), 0);
assert.equal(await actSrvA(), 'a-faire');
assert.deepEqual(await da.evaluate(() => AP2.magasin.file()), []);
// refermée ailleurs : le retour sur l'onglet relit les fiches, la règle s'applique
await autreAppareil('terminee', 'en-cours', 'op-essai-2app-r2');
await da.evaluate(() => window.dispatchEvent(new Event('focus')));
await da.waitForSelector('.toast:has-text("1 action(s) à valider : interventions terminées")');
await da.waitForFunction(() => !AP2.magasin.file().length);
assert.equal(await actSrvA(), 'a-valider');
assert.equal(await da.textContent('.carte-action:has-text("V-410") .act-int'), '📋 INT-2026-910 · 30/11/2026 · Terminée');
await da.close();
// Téléphone 390 px : « 📋 Faire en intervention » et le bandeau (liste dépliée) sans débordement, boutons de 44 px
const tm = await page('terrain', 390, 'chantiers');
await tm.waitForFunction(() => /#chantier\//.test(location.hash));
await tm.evaluate(() => { const d = AP2.magasin.documents('interventions').find(x => x.doc.fiches.length === 5); location.hash = '#chantier/' + d.code + '/' + d.projet + '/suivi'; });
await tm.waitForSelector('.carte-action:has-text("V-410") [data-interv-faire]');
assert.equal(await tm.evaluate(() => document.documentElement.scrollWidth), 390, 'Suivi : rien ne déborde');
await tm.click('.carte-action:has-text("V-410") [data-interv-faire]');
await tm.waitForSelector('#int-demande:not([hidden])');
await tm.click('[data-ba="lier"]');
const mt6 = await tm.evaluate(() => ({ large: document.documentElement.scrollWidth, petits: [...document.querySelectorAll('#int-demande .btn')].map(x => Math.round(x.getBoundingClientRect().height)).filter(h => h < 44) }));
assert.deepEqual(mt6, { large: 390, petits: [] }, 'bandeau à 390 px');
await shot(tm, '16-demande-suivi-telephone');
await tm.close();
// C12 : l'impression attend les polices et le décodage des images de l'iframe (photos d'une fiche ou d'un CR), 3 s au plus
const im = await page('bureau', 1280, 'affaires');
await im.waitForSelector('#liste .rangee-ligne');
await im.route('https://exemple.test/lente.png', async rt => { await new Promise(ok => setTimeout(ok, 800)); await rt.fulfill({ contentType: 'image/png', body: image }); });
await im.route('https://exemple.test/jamais.png', () => { /* jamais servie */ });
const imprime = await im.evaluate(async () => {
  const vu = [];
  new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
    if (n.tagName === 'IFRAME') n.contentWindow.print = () => vu.push([...n.contentDocument.images].map(i => i.complete && i.naturalWidth > 0));
  }))).observe(document.body, { childList: true });
  const t0 = Date.now();
  await AP2.chantierUI.imprimerPuis('<!DOCTYPE html><html><body><img src="https://exemple.test/lente.png"></body></html>');
  const lente = Date.now() - t0, t1 = Date.now();
  await AP2.chantierUI.imprimerPuis('<!DOCTYPE html><html><body><img src="https://exemple.test/jamais.png"></body></html>');
  return { vu, lente, jamais: Date.now() - t1 };
});
assert.deepEqual(imprime.vu[0], [true], 'image chargée et décodée avant print() : ' + JSON.stringify(imprime));
assert.ok(imprime.lente >= 700, 'attend l\'image lente : ' + imprime.lente);
assert.ok(imprime.vu.length === 2 && imprime.jamais >= 2900 && imprime.jamais < 4500, 'image qui ne vient pas : imprimé après 3 s : ' + JSON.stringify(imprime));
// pied des documents : un n° (fiche), un site (rapport complet) ou un pied de CR saisi avec « </style><svg onload=…> »
// n'exécute rien dans le cadre d'impression (même origine que l'appli) et n'y ajoute aucun élément
const piege = await im.evaluate(async () => {
  const p = '</style><svg onload=parent.__pwn=1>', vus = [];
  new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
    if (n.tagName === 'IFRAME') { const w = n.contentWindow; w.print = () => vus.push([n.contentDocument.querySelectorAll('svg').length, n.contentDocument.querySelectorAll('style').length]); }
  }))).observe(document.body, { childList: true });
  const D = AP2.interventionsDocs, f = { id: 'x', numero: p, date: '2026-11-28', site: p, titre: 'T', statut: 'en-cours', photos: [] };
  await AP2.chantierUI.imprimerPuis(D.fiche(f, {}));
  await AP2.chantierUI.imprimerPuis(D.rapport([f], { site: p, aujourdhui: '2026-11-30' }));
  await AP2.chantierUI.imprimerPuis(AP2.chantierUI.documentImprimable('CR', '<p>x</p>', 'CR n°1 — ' + p));
  await new Promise(ok => setTimeout(ok, 200));
  return { pwn: window.__pwn, vus };
});
assert.equal(piege.pwn, undefined, 'aucun script exécuté : ' + JSON.stringify(piege));
assert.deepEqual(piege.vus.map(v => v[0]), [0, 0, 0], 'aucun élément ajouté au document imprimé : ' + JSON.stringify(piege));
// Essais E6, banc R7 (Q2) : dans le cadre caché 0 × 0 de imprimerPuis, la pagination du dossier (AP2.essaisDocs.paginer,
// v19 essaisPaginer_) remplit la colonne Page du sommaire AVANT print() (o.avant), avec les mêmes n° qu'un cadre visible :
// le dossier s'imprime donc par le cadre caché, pas par une fenêtre (repli v19 non nécessaire)
const banc = await im.evaluate(async () => {
  const lignes = (n) => Array.from({ length: n }, (_, i) => '<p>Ligne ' + i + ' de l\'étude préliminaire, assez longue pour occuper une ligne de la page imprimée.</p>').join('');
  const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>@page{size:A4;margin:18mm 15mm 20mm}body{font:11pt sans-serif;margin:0}.page-break{page-break-before:always}@media screen{body{width:180mm;margin:0 auto}}</style></head><body>' +
    '<div class="pdf-cover"><h1>Couverture</h1></div>' +
    '<section class="pdf-sommaire page-break"><table>' + ['pt-1', 'pt-2', 'pt-3'].map(id => '<tr><td class="som-page" id="som-page-' + id + '">—</td></tr>').join('') + '</table></section>' +
    '<section class="pdf-point page-break" data-ref="pt-1">' + lignes(60) + '</section>' +
    '<section class="pdf-point page-break" data-ref="pt-2">' + lignes(5) + '</section><section class="pdf-point page-break" data-ref="pt-3">' + lignes(5) + '</section></body></html>';
  const vus = [], cases = d => ['pt-1', 'pt-2', 'pt-3'].map(id => d.getElementById('som-page-' + id).textContent);
  new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
    if (n.tagName === 'IFRAME') n.contentWindow.print = () => vus.push({ cases: cases(n.contentDocument), largeur: n.offsetWidth });
  }))).observe(document.body, { childList: true });
  let pages = null;
  await AP2.chantierUI.imprimerPuis(html, { avant: d => { pages = AP2.essaisDocs.paginer(d, 20); } });
  // le même document dans un cadre visible de 900 px : mêmes n° (la largeur vient de la feuille de style, 180 mm)
  const f = document.createElement('iframe'); f.style.cssText = 'width:900px;height:900px'; document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  await new Promise(ok => setTimeout(ok, 200));
  const visibles = AP2.essaisDocs.paginer(f.contentDocument, 20); f.remove();
  // sans o.avant : la colonne reste « — » (la v19 la remplissait 150 ms après les polices : trop tard pour le cadre caché)
  await AP2.chantierUI.imprimerPuis(html);
  // o.avant qui lève : rien n'est imprimé, la promesse est rejetée avec son erreur
  let refus = '';
  await AP2.chantierUI.imprimerPuis(html, { avant: () => { throw new Error('mise en page impossible'); } }).catch(e => { refus = e.message; });
  // mettreEnPage (📤 Archiver) : même mise en page, sans print()
  const archive = await AP2.chantierUI.mettreEnPage(html, d => AP2.essaisDocs.paginer(d, 18));
  return { vus, pages, visibles, refus, archive, cadres: document.querySelectorAll('iframe').length };
});
assert.equal(banc.vus.length, 2, 'deux impressions (la 3e a levé avant print) : ' + JSON.stringify(banc));
assert.equal(banc.vus[0].largeur, 0, 'cadre caché 0 × 0');
assert.equal(banc.vus[0].cases[0], '3', 'P001 après la couverture et le sommaire : ' + JSON.stringify(banc));
assert.ok(Number(banc.vus[0].cases[1]) > Number(banc.vus[0].cases[0]) + 1, 'le 2e point, après un 1er point long, est plus loin : ' + JSON.stringify(banc));
assert.deepEqual(banc.vus[0].cases, Object.values(banc.pages).map(String), 'colonne Page remplie AVANT print()');
assert.deepEqual(banc.pages, banc.visibles, 'mêmes n° que dans un cadre visible');
assert.deepEqual(banc.vus[1].cases, ['—', '—', '—'], 'sans o.avant, rien n\'est calculé avant print()');
assert.equal(banc.refus, 'mise en page impossible');
assert.equal(banc.archive['pt-1'], 3, 'mise en page sans impression : ' + JSON.stringify(banc.archive));
await im.close();

// Interventions T7 (v19 renderStats, exportMarkdown, exportRex, exportCsv, exporterSauvegarde_, fusionnerPerProjet_) :
// ⋯ › 📊 Temps passé (par site, par mois, recalculé à chaque filtre : E3) ; ☰ › 📄 Markdown, 💡 REX, 📊 CSV de la liste
// filtrée ; ⬇ Télécharger (.json) : tous les projets, photos comprises ; ⬆ Restaurer un .json dans le projet ouvert
// (question v19, fiches déjà présentes ici ou ailleurs non recopiées, photos manquantes seules reprises, lien gardé) ;
// sauvegarde v19 refusée ; fichier illisible ; hors ligne : envoi en attente
{
  const fs = await import('node:fs');
  const t7 = await page('terrain', 1280, 'interventions');
  await t7.waitForSelector('#int-projet');
  await t7.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await t7.waitForSelector('.int-carte');
  const PRJ7 = t7.url().match(/prj-[^/]+$/)[0];
  const JOUR7 = await t7.evaluate(() => AP2.magasin.aujourdhui());
  const lu = async (tele) => fs.readFileSync(await tele.path(), 'utf8');
  const modaleTexte = () => t7.textContent('.modale .corps');
  // 📊 Temps passé : deux tableaux v19 (Site | Interv. | Durée par durée décroissante ; Mois | Interv. | Durée du plus récent)
  await t7.click('#int-plus');
  await t7.click('#int-stats');
  await t7.waitForSelector('#int-panneau-stats:not([hidden])');
  assert.equal(await t7.getAttribute('#int-stats', 'aria-expanded'), 'true');
  const tableau = (id) => t7.$$eval('#' + id + ' tr', l => l.map(tr => [...tr.cells].map(c => c.textContent)));
  assert.deepEqual(await t7.$$eval('#int-panneau-stats h3', l => l.map(h => h.textContent)), ['Temps passé par site', 'Par mois']);
  assert.deepEqual(await t7.$$eval('#int-panneau-stats thead tr', l => l.map(tr => tr.textContent)), ['SiteInterv.Durée', 'MoisInterv.Durée']);
  assert.deepEqual(await tableau('int-stats-site'), [['Poste de relevage', '1', '3 h 30'], ['Bassin d\'aération', '2', '3 h 15'], ['Prétraitement', '1', '1 h 30'], ['(sans site)', '1', '—']]);
  const mois = await t7.evaluate(() => {
    const l = Interventions_.lire({ code: '24-117', projet: location.hash.match(/prj-[^/]+$/)[0] }).fiches, t = {};
    l.forEach(f => { const m = f.date.slice(0, 7); t[m] = t[m] || [0, 0]; t[m][0]++; t[m][1] += Number(f.duree) || 0; });
    return Object.keys(t).sort().reverse().map(m => [m, String(t[m][0]), INTERVENTIONS_.fmtDuree(t[m][1])]);
  });
  assert.deepEqual(await tableau('int-stats-mois'), mois, 'par mois, du plus récent au plus ancien');
  // E3 : recalculé à chaque filtre, panneau ouvert ; « Aucune donnée. » si rien
  await t7.selectOption('#int-site', 'Bassin d\'aération');
  await t7.waitForFunction(() => document.querySelectorAll('#int-stats-site tr').length === 1);
  assert.deepEqual(await tableau('int-stats-site'), [['Bassin d\'aération', '2', '3 h 15']]);
  await t7.fill('#int-q', 'rien ne correspond à ceci');
  await t7.waitForFunction(() => /Aucune donnée\./.test(document.querySelector('#int-stats-site').textContent));
  assert.deepEqual(await tableau('int-stats-mois'), [['Aucune donnée.']]);
  await t7.fill('#int-q', '');
  // v19 (ouvrir / fermer ne font que render()) : le panneau ouvert le reste en ouvrant une fiche et en revenant à la liste
  await t7.click('.int-carte >> nth=0');
  await t7.waitForSelector('#int-ecran.int-ecran-fiche .int-fiche-titre');
  assert.ok(await t7.isVisible('#int-panneau-stats'), '📊 resté ouvert sur la fiche');
  assert.equal(await t7.getAttribute('#int-stats', 'aria-expanded'), 'true');
  assert.deepEqual(await tableau('int-stats-site'), [['Bassin d\'aération', '2', '3 h 15']], 'toujours la liste filtrée');
  await t7.click('.int-retour');
  await t7.waitForSelector('.int-carte');
  assert.ok(await t7.isVisible('#int-panneau-stats'), '📊 resté ouvert au retour à la liste');
  // panneaux exclusifs (v19 bascule) : ☰ ferme 📊, et inversement
  await t7.click('#int-menu');
  assert.ok(await t7.locator('#int-panneau-stats').isHidden() && await t7.isVisible('#int-panneau-menu'), '☰ ouvert : 📊 refermé');
  assert.equal(await t7.getAttribute('#int-stats', 'aria-expanded'), 'false');
  // ☰ › 📄 Markdown (filtre site : nom avec le site, accents gardés ; en-tête v19 et filtres dits)
  await t7.evaluate(() => { const t = AP2.ui.telecharger; window.__t7 = []; AP2.ui.telecharger = (n, c, ty) => { window.__t7.push([n, ty]); return t(n, c, ty); }; });
  await t7.selectOption('#int-statut', 'terminee');
  const [md] = await Promise.all([t7.waitForEvent('download'), t7.click('#int-md')]);
  const mdT = await lu(md);
  assert.match(mdT, /^# Interventions — Bassin d'aération\n\n_1 intervention\(s\) · 45 min cumulées · export du \d\d\/\d\d\/\d{4} · filtres : statut Terminée_\n\n---\n\n## \d\d\/\d\d\/\d{4} — Contrôle échelle LT-101 avec l'exploitant\n\n\*\*Site :\*\* Bassin d'aération · /);
  await t7.waitForSelector('.toast:has-text("Rapport exporté")');
  assert.deepEqual(await t7.evaluate(() => window.__t7.pop()), ['interventions-Bassin d\'aération-' + JOUR7 + '.md', 'text/markdown;charset=utf-8']);
  await t7.selectOption('#int-statut', '');
  await t7.selectOption('#int-site', '');
  // 💡 Fiches REX seules : la seule fiche au REX rempli ; puis « Aucun REX renseigné » quand la liste filtrée n'en a pas
  const [rx] = await Promise.all([t7.waitForEvent('download'), t7.click('#int-rex')]);
  assert.equal(rx.suggestedFilename(), 'rex-' + JOUR7 + '.md');
  assert.match(await lu(rx), /^# Retours d'expérience\n\n_1 fiche\(s\) · export du \d\d\/\d\d\/\d{4}_\n\n---\n\n## Défaut capteur de niveau LT-101\n\n_\d\d\/\d\d\/\d{4} · Bassin d'aération_\n\n\*\*Contexte :\*\* [^\n]+\n\nPrévoir un capot pare-soleil[^]*\n\n> ⚠ /);
  await t7.waitForSelector('.toast:has-text("1 fiche(s) REX exportée(s)")');
  await t7.selectOption('#int-statut', 'terminee');
  await t7.click('#int-rex');
  await t7.waitForSelector('.toast:has-text("Aucun REX renseigné")');
  // 📊 CSV : BOM, en-tête entre guillemets, « ; », CRLF, 0 sans durée, statut en libellé
  await t7.selectOption('#int-statut', '');
  const [cs] = await Promise.all([t7.waitForEvent('download'), t7.click('#int-csv')]);
  assert.equal(cs.suggestedFilename(), 'temps-interventions-' + JOUR7 + '.csv');
  const csvL = (await lu(cs)).split('\r\n');
  assert.equal(csvL[0], '﻿"Date";"Site";"Projet";"Objet";"Duree_min";"Statut";"Alerte";"REX"');
  assert.equal(csvL.length, 6);
  assert.match(csvL[1], /^"\d{4}-\d\d-\d\d";"";"[^"]*";"Visite de contrôle armoire AR-01";"0";"En cours";"";""$/);
  assert.ok(csvL.some(l => /;"150";"À suivre";"oui";"oui"$/.test(l)), 'À suivre, alerte et REX');
  await t7.waitForSelector('.toast:has-text("CSV exporté")');
  await t7.fill('#int-q', 'rien ne correspond à ceci');
  for (const id of ['#int-md', '#int-csv']) { await t7.click(id); await t7.waitForSelector('.toast:has-text("Rien à exporter")'); }
  await t7.fill('#int-q', '');

  // ⬇ Télécharger (.json) : tous les projets (4), photos comprises, « Sauvegarde téléchargée (1 photo) »
  const idPompe = await t7.evaluate(() => [...document.querySelectorAll('.int-carte')].find(c => /pompes de relevage/.test(c.textContent)).dataset.id);
  await t7.evaluate(([prj, id, img]) => AP2.magasin.photo('interventions', '24-117', prj, id, img, 'Armoire'), [PRJ7, idPompe, 'data:image/jpeg;base64,' + Buffer.from('image de test').toString('base64')]);
  const [sv] = await Promise.all([t7.waitForEvent('download'), t7.click('#int-sauver')]);
  assert.equal(sv.suggestedFilename(), 'sauvegarde-interventions-' + JOUR7 + '.json', 'pas de site dans le nom (E7)');
  await t7.waitForSelector('.toast:has-text("Sauvegarde téléchargée (1 photo)")');
  const sauvegarde = await lu(sv), S7 = JSON.parse(sauvegarde);
  assert.equal(S7.format, 'autopilot2-interventions');
  assert.equal(S7._export.complete, true);
  assert.deepEqual(S7.projets.map(p => p.nom).sort(), ['24-117 · BOUES', '24-117 · PRÉTRAITEMENT', '24-117 · TRAITEMENT EAUX', '25-031 · FILTRATION']);
  const traitement = S7.projets.find(p => p.projet === PRJ7);
  assert.equal(traitement.fiches.length, 5);
  const photoSauvee = traitement.fiches.find(f => f.id === idPompe).photos[0];
  assert.match(photoSauvee.donnees, /^data:image\/jpeg;base64,/);
  const lt101 = traitement.fiches.find(f => /Contrôle échelle/.test(f.titre));
  assert.ok(lt101.actionSuivi && lt101.actionSuivi.id, 'fiche liée à une action du Suivi');

  // la photo et une fiche (liée) disparaissent du projet ; puis on ouvre BOUES et on restaure
  await t7.evaluate(([prj, id, ph, f]) => AP2.magasin.appliquer('interventions', '24-117', prj, { operation: 'retirerPhoto', id, photo: ph }).then(() => AP2.magasin.appliquer('interventions', '24-117', prj, { operation: 'supprimerFiche', id: f })), [PRJ7, idPompe, photoSauvee.id, lt101.id]);
  await t7.selectOption('#int-projet', { label: '24-117 · BOUES' });
  await t7.waitForSelector('.int-vide');
  const PRJB = t7.url().match(/prj-[^/]+$/)[0];
  assert.ok(await t7.isVisible('#int-panneau-menu'), 'v19 : ☰ resté ouvert au changement de projet');
  assert.equal(await t7.getAttribute('#int-menu', 'aria-expanded'), 'true');
  const restaurer = async (nom, contenu) => {
    const [fc] = await Promise.all([t7.waitForEvent('filechooser'), t7.click('#int-restaurer')]);
    await fc.setFiles({ name: nom, mimeType: 'application/json', buffer: Buffer.from(contenu) });
  };
  await restaurer('sauvegarde.json', sauvegarde);
  await t7.waitForSelector('.modale header:text-is("Restaurer une sauvegarde")');
  assert.equal((await modaleTexte()).replace(/\s+/g, ' ').trim(), (
    '1 fiche va être restaurée dans le projet « 24-117 · BOUES ».' +
    'Toutes vont dans le projet OUVERT, quelle que soit leur étiquette « Projet / ligne » (elle reste affichée telle quelle : elle ne range rien). Leurs photos vont dans le dossier de « 24-117 · BOUES ».' +
    '• 4 fiches déjà rangées dans un autre projet (« 24-117 · TRAITEMENT EAUX » : 4) : laissées où elles sont.' +
    '• 1 photo de fiches déjà présentes, contenue dans la sauvegarde, sera reprise : gardée sur cet appareil puis envoyée dans le dossier du projet de leur fiche (« 24-117 · TRAITEMENT EAUX » : 1) (une photo restée en ⏳ revient). Ces fiches ne sont pas modifiées.' +
    'Pour ranger ces fiches ailleurs : Annuler, ouvrir le bon projet, puis restaurer de nouveau.').replace(/\s+/g, ' '));
  // Annuler : rien n'a changé
  await t7.click('.modale button:text-is("Annuler")');
  await t7.waitForSelector('.toast:has-text("Restauration annulée : rien n\'a changé")');
  assert.equal(await t7.evaluate(([p]) => Interventions_.lire({ code: '24-117', projet: p }).fiches.length, [PRJB]), 0);
  // OK : la fiche dans BOUES (lien d'action gardé), la photo revient sur sa fiche dans TRAITEMENT EAUX (origine gardée)
  await restaurer('sauvegarde.json', sauvegarde);
  await t7.waitForSelector('.modale header:text-is("Restaurer une sauvegarde")');
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForSelector('.toast:has-text("1 intervention(s) importée(s) — 1 photo(s) de fiches déjà présentes reprise(s)")');
  await t7.waitForSelector('.int-carte:has-text("Contrôle échelle LT-101")');
  assert.ok(await t7.locator('#int-panneau-menu').isHidden(), 'v19 : le menu ☰ se referme');
  const apres = await t7.evaluate(([b, p, id]) => ({ boues: Interventions_.lire({ code: '24-117', projet: b }).fiches, pompe: Interventions_.lire({ code: '24-117', projet: p }).fiches.find(f => f.id === id) }), [PRJB, PRJ7, idPompe]);
  assert.deepEqual(apres.boues.map(f => [f.id, f.numero, f.actionSuivi && f.actionSuivi.id]), [[lt101.id, lt101.numero, lt101.actionSuivi.id]], 'id, n° et lien gardés');
  assert.equal(apres.pompe.photos.length, 1);
  assert.equal(apres.pompe.photos[0].origine, photoSauvee.id);
  assert.equal(apres.pompe.photos[0].legende, 'Armoire');
  assert.ok(apres.pompe.photos[0].fichier, 'image redéposée dans Drive');
  assert.deepEqual(await t7.evaluate(() => AP2.magasin.file()), [], 'tout est parti');
  // recommencer ne double rien : « Rien à restaurer … Rien n'a changé. »
  await t7.click('#int-menu');
  await restaurer('sauvegarde.json', sauvegarde);
  await t7.waitForSelector('.modale header:text-is("Rien à restaurer")');
  assert.equal((await modaleTexte()).replace(/\s+/g, ' ').trim(), ('Rien à restaurer dans « 24-117 · BOUES » : les 5 fiches de la sauvegarde sont déjà là (même identifiant), sans photo à reprendre.' +
    '• 1 fiche déjà présente dans « 24-117 · BOUES » (même identifiant) : non recopiée.• 4 fiches déjà rangées dans un autre projet (« 24-117 · TRAITEMENT EAUX » : 4) : laissées où elles sont.Rien n\'a changé.').replace(/\s+/g, ' '));
  await t7.click('.modale button:text-is("OK")');
  // v19 : après l'alerte, « 0 intervention(s) importée(s) » et le menu ☰ se referme
  await t7.waitForSelector('.toast:has-text("0 intervention(s) importée(s)")');
  assert.equal(await t7.isVisible('#int-panneau-menu'), false, 'menu ☰ refermé après « Rien à restaurer »');
  await t7.click('#int-menu');
  // sauvegarde v19 : « Import refusé », aucune migration ; fichier illisible ; autre chose
  await restaurer('v19.json', JSON.stringify({ interventions: [{ id: 'x', titre: 'v19' }] }));
  await t7.waitForSelector('.toast:has-text("Import refusé")');
  assert.equal(await modaleTexte(), 'Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.');
  await t7.click('.modale button:text-is("OK")');
  await restaurer('casse.json', '{ pas du json');
  await t7.waitForSelector('.toast:has-text("Erreur de lecture du fichier")');
  assert.match(await modaleTexte(), /^Restauration interrompue : .+Fichier illisible, ou projet impossible à lire\. Rien n'a été écrit si la question « … vont être restaurées » n'a pas été acceptée\.$/);
  await t7.click('.modale button:text-is("OK")');
  await restaurer('autre.json', JSON.stringify({ quoi: 'autre chose' }));
  await t7.waitForSelector('.toast:has-text("Fichier invalide")');
  // sauvegarde sans aucune fiche : « Rien à restaurer », puis le menu ☰ se referme (v19 : rend 0)
  await restaurer('vide.json', JSON.stringify({ format: 'autopilot2-interventions', sauvegarde: 1, projets: [] }));
  await t7.waitForSelector('.modale header:text-is("Rien à restaurer")');
  assert.equal((await modaleTexte()).replace(/\s+/g, ' ').trim(), 'Rien à restaurer dans « 24-117 · BOUES » : la sauvegarde ne contient aucune fiche.Rien n\'a changé.');
  assert.equal(await t7.isVisible('#int-panneau-menu'), true, 'menu ouvert tant que la fenêtre est là');
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForFunction(() => document.getElementById('int-panneau-menu').hidden);
  await t7.click('#int-menu');
  const IMG7 = 'data:image/jpeg;base64,' + Buffer.from('image de la course').toString('base64');
  const uneFiche = (o) => JSON.stringify({ format: 'autopilot2-interventions', sauvegarde: 1, projets: [{ code: '24-117', projet: PRJ7, nom: 'x', fiches: [{ id: 'int-x', numero: '', date: '2026-11-20', titre: 'X', statut: 'en-cours', photos: [], ...o }] }] });
  // fiche refusée par les règles (objet trop long) : dit AVANT la question, rien n'est écrit ni gardé
  await restaurer('invalide.json', uneFiche({ id: 'int-trop-long', numero: 'INT-2026-950', titre: 'x'.repeat(201), photos: [{ id: 'pho-inv', donnees: IMG7 }] }));
  await t7.waitForSelector('.toast:has-text("Fichier invalide")');
  await t7.waitForSelector('.modale header:text-is("Fichier invalide")');
  assert.equal((await modaleTexte()).replace(/\s+/g, ' ').trim(), 'Fichier invalide : Fiche INT-2026-950 : « objet » dépasse 200 caractères.Rien n\'a été écrit.');
  assert.equal(await t7.locator('.modale header:text-is("Restaurer une sauvegarde")').count(), 0, 'aucune question posée');
  await t7.click('.modale button:text-is("OK")');
  assert.equal(await t7.evaluate(([b]) => Interventions_.lire({ code: '24-117', projet: b }).fiches.length, [PRJB]), 1);
  assert.deepEqual(await t7.evaluate(() => AP2.photos.enAttente().then(l => l.map(x => x.origine).filter(Boolean))), [], 'aucune image gardée');
  // course entre deux appareils : la même fiche restaurée au serveur pendant que la question est ouverte → « 0 importée »,
  // et sa photo part quand même sur la fiche (jamais « Erreur de lecture du fichier »)
  const course = { id: 'int-course', numero: 'INT-2026-951', titre: 'Fiche de la course', photos: [{ id: 'pho-course', legende: 'Course', donnees: IMG7 }] };
  await restaurer('course.json', uneFiche(course));
  await t7.waitForSelector('.modale header:text-is("Restaurer une sauvegarde")');
  await t7.evaluate(([b, f]) => {
    const d = Interventions_.lire({ code: '24-117', projet: b });
    Interventions_.appliquer({ code: '24-117', projet: b, rev: d.rev, op: 'op-course-autre', operation: 'restaurerFiches', fiches: [{ ...f, photos: undefined }] }, { email: 'collegue@exemple.fr' });
  }, [PRJB, course]);
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForSelector('.toast:has-text("0 intervention(s) importée(s) — 1 photo(s) de fiches déjà présentes reprise(s)")');
  await t7.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  const fc = await t7.evaluate(([b]) => Interventions_.lire({ code: '24-117', projet: b }).fiches.filter(f => f.id === 'int-course'), [PRJB]);
  assert.equal(fc.length, 1, 'une seule fiche');
  assert.deepEqual(fc[0].photos.map(q => [q.origine, q.legende, !!q.fichier]), [['pho-course', 'Course', true]], 'photo déposée sur la fiche');
  assert.equal(await t7.locator('.toast:has-text("Erreur de lecture du fichier")').count(), 0);
  await t7.click('#int-menu');
  // hors ligne : une fiche neuve restaurée reste sur l'appareil (« envoi en attente » et l'alerte v19), puis part
  const neuve = JSON.parse(sauvegarde);
  neuve.projets = [{ code: '24-117', projet: PRJ7, nom: 'x', fiches: [{ ...traitement.fiches[0], id: 'int-sauvegarde-neuve', titre: 'Fiche d\'une autre sauvegarde', photos: [] }] }];
  await t7.evaluate(() => window.AP2_DEMO.reseau(true));
  await restaurer('neuve.json', JSON.stringify(neuve));
  await t7.waitForSelector('.modale header:text-is("Restaurer une sauvegarde")');
  assert.match(await modaleTexte(), /^1 fiche va être restaurée dans le projet « 24-117 · BOUES »\./);
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForSelector('.toast:has-text("1 intervention(s) importée(s) — envoi en attente")');
  assert.equal((await modaleTexte()).replace(/\s+/g, ' ').trim(), 'Importé sur cet appareil, mais pas encore envoyé au serveur pour : 24-117 · BOUES.L\'envoi repartira seul au retour du réseau ; ne vide pas les données du navigateur d\'ici là.');
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForSelector('.int-carte:has-text("Fiche d\'une autre sauvegarde")');
  // hors ligne, la sauvegarde est INCOMPLÈTE (projets non vérifiés auprès du serveur) : téléchargée, et c'est dit
  await t7.click('#int-menu');
  const [svHL] = await Promise.all([t7.waitForEvent('download'), t7.click('#int-sauver')]);
  await t7.waitForSelector('.toast:has-text("⚠ Sauvegarde INCOMPLÈTE téléchargée")');
  // le projet ouvert (BOUES) compte comme lu, comme le projet actif de la v19 ; seuls les trois autres sont « non vérifiés »
  assert.match(await modaleTexte(), /^⚠ Le fichier est téléchargé, mais il est INCOMPLET : 3 projets lus sur cet appareil seulement, non vérifiés auprès du serveur \(24-117 · PRÉTRAITEMENT, 24-117 · TRAITEMENT EAUX, 25-031 · FILTRATION\)\.\s*Reviens en ligne puis recommence avant de t'en servir comme sauvegarde\.$/);
  assert.equal(JSON.parse(await lu(svHL))._export.complete, false);
  await t7.click('.modale button:text-is("OK")');
  await t7.evaluate(() => window.AP2_DEMO.reseau(false));
  await t7.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  assert.equal(await t7.evaluate(([b]) => Interventions_.lire({ code: '24-117', projet: b }).fiches.length, [PRJB]), 3);
  await shot(t7, '22-interventions-t7');
  // grosse sauvegarde (501 fiches, au-delà d'une op) : une seule question, plusieurs envois, un seul bilan (v19 : aucune limite)
  const grosse = { format: 'autopilot2-interventions', sauvegarde: 1, projets: [{ code: '24-117', projet: PRJ7, nom: 'x', fiches: Array.from({ length: 501 }, (_, i) => ({ id: 'int-grosse-' + i, numero: 'INT-2027-' + String(i + 1).padStart(3, '0'), date: '2026-11-20', titre: 'Grosse ' + i, statut: 'terminee', photos: [] })) }] };
  if (!(await t7.isVisible('#int-panneau-menu'))) await t7.click('#int-menu');
  await restaurer('grosse.json', JSON.stringify(grosse));
  await t7.waitForSelector('.modale header:text-is("Restaurer une sauvegarde")');
  assert.match(await modaleTexte(), /^501 fiches vont être restaurées dans le projet « 24-117 · BOUES »\./);
  await t7.click('.modale button:text-is("OK")');
  await t7.waitForSelector('.toast:has-text("501 intervention(s) importée(s)")', { timeout: 20000 });
  assert.equal(await t7.locator('.toast:has-text("Fichier invalide")').count(), 0);
  await t7.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 20000 });
  assert.equal(await t7.evaluate(([b]) => Interventions_.lire({ code: '24-117', projet: b }).fiches.length, [PRJB]), 504);
  assert.deepEqual(await t7.evaluate(() => Affaires_.journal({ code: '24-117' }).map(e => e.quoi).filter(q => / · Restauration de /.test(q)).slice(0, 2).map(q => q.replace(/^.* · /, ''))), ['Restauration de 1 fiche', 'Restauration de 500 fiches'], 'deux envois (le plus récent en haut)');
  // rôle lecture : ⬇ Télécharger et les exports restent, ⬆ Restaurer masqué
  await t7.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
  await t7.waitForSelector('.int-carte');
  assert.equal(await t7.locator('#int-restaurer').count(), 0);
  for (const id of ['#int-sauver', '#int-md', '#int-rex', '#int-csv', '#int-stats']) assert.equal(await t7.locator(id).count(), 1, id + ' reste en lecture');
  await t7.evaluate(() => { AP2.ctx.moi.role = 'admin'; });
  await t7.close();
  // Téléphone 390 px : panneau 📊 et ☰ sans débordement, boutons de 44 px
  const t7m = await page('terrain', 390, 'interventions');
  await t7m.waitForSelector('#int-projet');
  await t7m.selectOption('#int-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await t7m.waitForSelector('.int-carte');
  await t7m.click('#int-plus');
  await t7m.click('#int-stats');
  await t7m.waitForSelector('#int-panneau-stats:not([hidden])');
  assert.equal(await t7m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '📊 : rien ne déborde');
  await t7m.click('#int-menu');
  const petits = await t7m.$$eval('#int-panneau-menu .btn', l => l.filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent));
  assert.deepEqual(petits, [], 'boutons du ☰ de 44 px');
  // « ? » du titre et d'« Export » : rond de 28 px, zone de clic élargie à 44 px (v19 .ap-aide::after)
  const zoneAide = await t7m.evaluate(() => ['.int-titre .int-aide', '#int-panneau-menu h3 .int-aide'].map(s => {
    const a = document.querySelector(s), r = a.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].map(([px, py]) => { const e = document.elementFromPoint(px, py); return !!(e && e.closest(s)); });
  }));
  assert.deepEqual(zoneAide, [[true, true, true, true], [true, true, true, true]], '« ? » : cible de 44 px');
  assert.equal(await t7m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '☰ : rien ne déborde');
  await shot(t7m, '23-interventions-t7-telephone');
  await t7m.close();
}

// Essais E2 (v19 AT_Essais : en-tête, barres projet et campagne, tableau de bord, cartes, ⠿, verdict rapide, toast « Annuler »)
{
  const e = await page('bureau', 1280, 'cockpit');
  await e.waitForSelector('#bandeau');
  // « Essais » du menu : le premier projet de l'affaire (pas de page intermédiaire) ; Retour revient au Cockpit
  await e.click('nav#nav >> text=Essais');
  await e.waitForSelector('#ess-projet');
  assert.match(e.url(), /#essais\/24-117\/prj-[^/]+$/, 'sans projet retenu : le premier projet');
  await e.goBack();
  await e.waitForSelector('#bandeau');
  assert.match(e.url(), /#cockpit$/, 'l\'adresse qui redirige n\'est pas gardée');
  // aucun projet : « + Nouveau projet », le libellé v19 des Essais (E:5073), pas « + Projet » des Interventions
  await e.evaluate(() => { window.__projets = AP2.chantierUI.projets; AP2.chantierUI.projets = () => []; location.hash = '#essais'; });
  await e.waitForSelector('#ess-premier-projet');
  assert.equal(await e.textContent('#ess-premier-projet'), '+ Nouveau projet');
  await e.evaluate(() => { AP2.chantierUI.projets = window.__projets; location.hash = '#cockpit'; });
  await e.waitForSelector('#bandeau');
  await e.click('nav#nav >> text=Essais');
  await e.waitForSelector('.ess-vide');
  // projet sans campagne (A1) : ni ✍ ni 📚, ni ⚠ Punch list ni 📤 Archiver ; « + Créer une campagne », nom vide → « Nouvelle campagne »
  assert.equal(await e.textContent('.ess-vide'), 'Aucune campagneCrée une première campagne pour commencer à ajouter des points d\'essai.+ Créer une campagne');
  assert.deepEqual(await e.$$eval('#ess-actions > *:not(.ess-plus-menu)', l => l.map(x => x.textContent.trim())), ['⚡ Essais de boucles', '⋯']);
  assert.deepEqual(await e.$$eval('#ess-plus-menu .btn', l => l.map(x => x.textContent)), ['↓ Importer', '↑ Exporter', '🤖 IA']);
  assert.equal(await e.textContent('#ess-campagne'), '— aucune campagne —');
  // 🗑 Archiver projet sans campagne : pas de « et ses 0 campagne(s) » (v19 E:1534-1536, n > 0)
  await e.click('#ess-archiver');
  assert.match(await e.textContent('.modale p'), /^Archiver le projet "[^"]+" \? Les données ne sont jamais supprimées/);
  await e.click('.modale button:text-is("Annuler")');
  await e.waitForSelector('.modale', { state: 'detached' });
  await e.click('#ess-creer-campagne');
  await e.waitForSelector('.modale label:has-text("Nom de la campagne :")');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.ess-vide:has-text("Aucun point d\'essai")');
  assert.deepEqual(await e.$$eval('#ess-campagne option', l => l.map(x => x.textContent)), ['Nouvelle campagne']);
  assert.deepEqual(await e.$$eval('#ess-actions > *:not(.ess-plus-menu)', l => l.map(x => x.textContent.trim())), ['⚡ Essais de boucles', '✍ Relevé à la main', '📚 Dossier complet', '?', '⋯']);
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const CMP = await e.inputValue('#ess-campagne');
  const CLEP = CODE + '/' + PRJ;
  assert.equal(await e.evaluate(() => localStorage.getItem('ap2:essais:dernier')), CLEP);
  // dernier projet retenu : « Essais » y revient
  await e.click('nav#nav >> text=Cockpit');
  await e.waitForSelector('#bandeau');
  await e.click('nav#nav >> text=Essais');
  await e.waitForSelector('.ess-carte');
  assert.ok(e.url().endsWith('#essais/' + CLEP), 'le dernier projet : ' + e.url());
  assert.equal(await e.inputValue('#ess-campagne'), CMP);
  const fileVide = () => e.evaluate(() => AP2.magasin.file().length);
  const doc = () => e.evaluate(([c, p]) => AP2.magasin.document('essais', c, p), [CODE, PRJ]);
  const nEssais = async () => (await doc()).campagnes[0].points.reduce((t, p) => t + p.essais.length, 0);
  const ids = async () => Object.fromEntries((await doc()).campagnes[0].points.map(p => [p.ref, p.id]));
  const ID = await ids();
  const carte = ref => '#ess-carte-' + ID[ref];
  const toastA = () => e.textContent('.toast-action .ta-texte');
  const serveur = () => e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const synchro = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });

  // En-tête (v19 renderHeader) : titre, ⚡ ✍ 📚 ? ⋯ dans cet ordre ; gestes des tranches à venir grisés, l'infobulle v19 dans aria-label
  assert.equal(await e.textContent('.ess-titre'), 'Essais— rapports d\'essais industriels?');
  assert.equal(await e.getAttribute('.ess-titre .ess-aide', 'href'), '#aide/essais/essais');
  assert.deepEqual(await e.$$eval('#ess-actions > *:not(.ess-plus-menu)', l => l.map(x => x.textContent.trim())), ['⚡ Essais de boucles', '✍ Relevé à la main', '📚 Dossier complet', '?', '⋯']);
  assert.deepEqual(await e.$$eval('#ess-actions > [data-tranche]', l => l.map(x => [x.getAttribute('aria-disabled'), x.title, x.getAttribute('aria-label')])), [
    ['true', 'Arrive avec la tranche E8', 'Importer le CSV d\'une campagne d\'essais de boucles : une fiche par écart, un récapitulatif nommé pour les conformes'],
    ['true', 'Arrive avec la tranche E8', 'Relever les boucles à la main, repère par repère — même contrôle et mêmes fiches que l\'import']]);
  // 📚 actif depuis E6 (title v19) ; son « ? » mène à la section « essais-dossier » de l'aide
  assert.deepEqual(await e.$eval('#ess-dossier', b => [b.tagName, b.getAttribute('aria-disabled'), b.dataset.tranche, b.title]),
    ['BUTTON', null, undefined, 'Dossier complet avec toutes les preuves — pour diffusion (la révision monte) ou pour relecture (elle reste)']);
  assert.deepEqual(await e.$eval('#ess-actions > .ess-aide', a => [a.tagName, a.getAttribute('href'), a.getAttribute('aria-label'), a.getAttribute('aria-disabled')]), ['A', '#aide/essais/essais-dossier', 'Aide : dossier PDF', null]);
  await e.click('#ess-actions .ess-boucles', { force: true });   // aria-disabled : Playwright le croit inactif, le doigt non
  await e.waitForSelector('.toast:has-text("Arrive avec la tranche E8")');
  assert.equal(await fileVide(), 0, 'un geste grisé n\'écrit rien');
  // ⋯ (v19 plusBascule_) : focus sur la 1re action, Échap ferme et rend le focus à ⋯, un clic ailleurs ferme
  assert.equal(await e.getAttribute('#ess-plus', 'aria-label'), 'Autres actions');
  await e.click('#ess-plus');
  assert.equal(await e.getAttribute('#ess-plus', 'aria-expanded'), 'true');
  // ↓ ↑ 🤖 actifs depuis E7, avec l'infobulle v19 (title)
  assert.deepEqual(await e.$$eval('#ess-plus-menu .btn', l => l.map(x => [x.textContent, x.dataset.tranche, x.getAttribute('aria-disabled'), x.title])), [
    ['↓ Importer', undefined, null, 'Importer une sauvegarde'], ['↑ Exporter', undefined, null, 'Exporter une sauvegarde JSON'],
    ['🤖 IA', undefined, null, 'Préparer une campagne avec une IA : copier le prompt, coller sa réponse, importer'],
    ['⚠ Punch list', undefined, null, 'Ce qui reste à lever : points rejetés ou sous réserve, observations, actions ouvertes — sur une ou deux pages'],
    ['📤 Archiver', undefined, null, 'Déposer ce dossier dans le Drive du projet']]);
  assert.equal(await e.getAttribute('#ess-archiver-dossier', 'title'), 'Déposer ce dossier dans le Drive du projet', '📤 actif depuis E6 (title v19)');
  assert.equal(await e.evaluate(() => document.activeElement.textContent), '↓ Importer', 'focus sur la 1re action');
  await e.keyboard.press('Escape');
  assert.equal(await e.isVisible('#ess-plus-menu'), false);
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-plus', 'Échap rend le focus à ⋯');
  await e.click('#ess-plus');
  await e.click('.ess-progression');
  assert.equal(await e.isVisible('#ess-plus-menu'), false, 'un clic ailleurs ferme');
  await e.click('#ess-plus');
  await e.click('#ess-plus');
  assert.deepEqual([await e.isVisible('#ess-plus-menu'), await e.getAttribute('#ess-plus', 'aria-expanded')], [false, 'false'], 'un 2ᵉ clic sur ⋯ referme');
  // Barre projet et barre campagne (v19 E:5077) : campagnes triées « Nom — Client », badge de révision
  // libellés v19 des Essais (E:5073-5074), pas ceux des Interventions (« + Projet », « 🗑 Archiver le projet »)
  assert.deepEqual((await e.$$eval('.ess-barre-projet .btn', l => l.map(x => x.textContent.trim()))), ['+ Nouveau projet', '🗑 Archiver projet']);
  assert.deepEqual(await e.$$eval('#ess-campagne option', l => l.map(x => x.textContent)), ['FAT armoire TE-01 — Métropole de Lyon', 'SAT poste de relevage']);
  assert.deepEqual(await e.$$eval('#ess-barre-campagne > .btn, #ess-barre-campagne > .ess-rev', l => l.map(x => x.textContent.trim())), ['+ Nouvelle campagne', 'Aucun rapport généré', '🗑 Supprimer campagne']);
  assert.match(await e.getAttribute('#ess-rev', 'title'), /^Indice de révision du dernier dossier diffusé/);

  // Tableau de bord dans l'ordre v19 (renderDashboard E:5153)
  assert.deepEqual(await e.$$eval('#ess-ecran > *', l => l.map(x => x.dataset.volet || x.className)), ['ess-meta', 'contexte', 'references', 'ess-progression', 'ess-filtres', 'ess-liste', 'ess-ajout', 'conclusion', 'visas', 'plan']);
  assert.deepEqual(await e.$$eval('.ess-meta label', l => l.map(x => x.textContent)), ['Campagne', 'Client', 'Machine / Installation', 'Site', 'Auteur / Responsable']);
  assert.deepEqual(await e.$$eval('.ess-meta input', l => l.map(x => x.placeholder)), ['Nom de la campagne', 'Nom du client', 'Machine ou installation', 'Site / lieu', 'Auteur du rapport']);
  assert.deepEqual(await e.$$eval('#ess-ecran > details > summary', l => l.map(x => x.textContent)), ['📝 Contexte & objectif général 162 caractères', '📚 Documents de référence 3 références',
    '🏁 Conclusion générale 88 caractères', '✍ Visas du procès-verbal Réception usine de l\'armoire TE-01 — en fin de dossier', '📋 Plan d\'actions 1/3 terminé⬇ Export JSON↗ Envoyer au Suivi chantier']);
  assert.equal(await e.getAttribute('details[data-volet="plan"]', 'data-tranche'), null, '📋 actif depuis E5');
  // en-tête du plan (v19 renderActionPlan E:2823-2825) : titre, « N/M terminé(s) », ⬇ Export JSON dès une action ; ↗ Envoyer (X4)
  assert.deepEqual(await e.$$eval('details[data-volet="plan"] > summary > *', l => l.map(x => x.textContent)), ['1/3 terminé', '⬇ Export JSON↗ Envoyer au Suivi chantier']);
  assert.deepEqual(await e.$eval('details[data-volet="plan"] .ess-export', b => [b.tagName, b.className, b.getAttribute('aria-disabled'), b.dataset.tranche]),
    ['BUTTON', 'btn petit ess-export', null, undefined]);
  assert.equal(await e.textContent('.ess-progression'), '1/8 validés · 1 rejetés · 4 en cours');
  assert.deepEqual(await e.$$eval('.ess-puce', l => l.map(x => x.textContent)), ['Tous', 'Brouillons · 1', 'À tester · 2', 'En cours · 1', 'Validés · 1', 'Rejetés · 1', 'Observations · 1', 'Sous réserve · 1']);
  assert.equal(await e.getAttribute('#ess-ajout', 'placeholder'), 'Titre du nouveau point d\'essai — Entrée pour ajouter');
  // carte (v19 renderPointCard) : ⠿, réf., titre, « catégorie · contexte », méta, badge, ✓ ✗ ⚠
  assert.deepEqual(await e.$$eval(carte('P001') + ' > *', l => l.map(x => x.className)), ['ess-poignee', 'ess-ref', 'ess-principal', 'ess-meta-pt', 'ess-badge b-ok', 'ess-zone']);
  assert.equal(await e.textContent(carte('P001') + ' .ess-contexte'), 'Sécurité · Coup de poing en façade et sur le pupitre.');
  assert.deepEqual(await e.$$eval(carte('P001') + ' .ess-meta-pt span', l => l.map(x => [x.title, x.textContent])), [['Essais', '1 essai'], ['Critères', '2 critères']]);
  assert.deepEqual(await e.$$eval(carte('P001') + ' .ess-pc', l => l.map(x => [x.textContent, x.title])), [['✓', 'Essai validé aujourd’hui'], ['✗', 'Essai rejeté aujourd’hui'], ['⚠', 'Accepté sous réserve… (le motif est demandé)']]);
  assert.equal(await e.getAttribute(carte('P001') + ' .ess-poignee', 'title'), 'Glisser pour réordonner');

  // Méta : saisie retenue, sans repeinture ; partie à la sortie du champ. Un verdict d'un collègue pendant la frappe : montré à la sortie
  await e.evaluate(() => { document.querySelector('#ess-liste').dataset.temoin = '1'; });
  await e.click('#ess-c-client');
  await e.keyboard.press('End');
  await e.keyboard.type(' (usine)');
  assert.deepEqual(await e.evaluate(() => AP2.magasin.file().map(o => [o.x.operation, Object.keys(o.x.champs).join(), !!o.retenu])), [['modifier', 'client', true]], 'une seule op retenue pour toute la frappe');
  const refCollegue = await e.evaluate(() => { const r = window.AP2_DEMO.collegueEssai(); AP2.magasin.forcer(); return r; });
  assert.equal(refCollegue, 'P006');
  await e.waitForFunction(([c, p]) => AP2.magasin.document('essais', c, p).campagnes[0].points[5].essais.length === 2, [CODE, PRJ]);
  await e.waitForTimeout(150);
  assert.equal(await e.getAttribute('#ess-liste', 'data-temoin'), '1', 'aucune repeinture pendant la frappe');
  assert.equal(await e.textContent(carte('P006') + ' .ess-meta-pt'), '1 essai1 critère', 'la relecture attend la sortie du champ');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-c-client');
  await e.click('.ess-progression');
  await e.waitForSelector(carte('P006') + ' .ess-meta-pt:has-text("2 essais")');
  await synchro();
  assert.equal((await serveur()).campagnes[0].client, 'Métropole de Lyon (usine)', 'envoyée à la sortie du champ');

  // Filtres et campagne : gardés sur l'appareil, jamais écrits (R10)
  const revAvant = (await serveur()).rev;
  await e.click('.ess-puce:has-text("Rejetés")');
  assert.deepEqual(await e.$$eval('.ess-carte .ess-ref', l => l.map(x => x.textContent)), ['P003']);
  assert.equal(await e.getAttribute('.ess-puce:has-text("Rejetés")', 'aria-pressed'), 'true');
  await e.selectOption('#ess-campagne', { label: 'SAT poste de relevage' });
  await e.waitForSelector('.ess-vide:has-text("Aucun point d\'essai")');
  assert.equal(await e.textContent('.ess-vide'), 'Aucun point d\'essaiAjoute un premier point ci-dessous pour commencer.');
  assert.equal(await e.textContent('details[data-volet="plan"] > summary'), '📋 Plan d\'actions à renseigner', 'sans action : ni compte ni ⬇ (v19 totalCount > 0)');
  assert.equal(await e.locator('details[data-volet="plan"] .ess-export').count(), 0);
  const CMP2 = /\/([^/]+)$/.exec(e.url())[1];
  assert.notEqual(CMP2, CMP);
  assert.deepEqual(JSON.parse(await e.evaluate(k => localStorage.getItem(k), 'ap2:essais:' + CLEP)), { cmp: CMP2, filtre: 'nok' });
  await e.click('nav#nav >> text=Cockpit');
  await e.waitForSelector('#bandeau');
  await e.click('nav#nav >> text=Essais');
  await e.waitForSelector('.ess-vide');
  assert.equal(await e.inputValue('#ess-campagne'), CMP2, 'la campagne retenue sur l\'appareil');
  await e.selectOption('#ess-campagne', { label: 'FAT armoire TE-01 — Métropole de Lyon (usine)' });
  await e.waitForSelector('.ess-carte');
  assert.deepEqual(await e.$$eval('.ess-carte .ess-ref', l => l.map(x => x.textContent)), ['P003'], 'le filtre retenu');
  await e.click('.ess-puce:text-is("Tous")');
  assert.equal(await fileVide(), 0);
  assert.equal((await serveur()).rev, revAvant, 'ni campagne ni filtre n\'écrivent');

  // X1 : un volet ouvert le reste (repeinture, point ouvert puis retour, autre campagne)
  await e.click('details[data-volet="contexte"] > summary');
  await e.click('.ess-puce:has-text("Validés")');
  await e.click('.ess-puce:text-is("Tous")');
  assert.equal(await e.getAttribute('details[data-volet="contexte"]', 'open'), '', 'ouvert après une repeinture');
  assert.equal(await e.getAttribute('details[data-volet="conclusion"]', 'open'), null);

  // Ajout (v19 E:5249) : Entrée crée ET ouvre ; « ← Retour au tableau de bord » revient ; « + Ajouter » vide : « Nouveau point »
  await e.fill('#ess-ajout', '  Contrôle des borniers ');
  await e.press('#ess-ajout', 'Enter');
  await e.waitForSelector('.ess-point');
  assert.match(e.url(), new RegExp('#essais/' + CLEP + '/' + CMP + '/pt-[^/]+$'));
  assert.deepEqual([await e.textContent('.ess-pt-tete .ess-ref'), await e.inputValue('#ess-p-titre')], ['P009', 'Contrôle des borniers']);
  assert.equal(await e.textContent('#ess-retour'), '← Retour au tableau de bord');
  await e.click('#ess-retour');
  await e.waitForSelector('.ess-liste');
  assert.match(e.url(), new RegExp('#essais/' + CLEP + '(/' + CMP + ')?$'), 'retour par l\'historique : ' + e.url());
  assert.equal(await e.inputValue('#ess-ajout'), '');
  assert.equal(await e.getAttribute('details[data-volet="contexte"]', 'open'), '', 'X1 : ouvert au retour d\'un point');
  await e.press('#ess-ajout', 'Enter');
  assert.equal(await e.locator('.ess-carte').count(), 9, 'Entrée sans titre : rien');
  await e.click('#ess-ajouter');
  await e.waitForFunction(() => document.querySelector('.ess-pt-tete .ess-ref')?.textContent === 'P010' && document.querySelector('#ess-p-titre').value === 'Nouveau point');
  await e.click('#ess-retour');
  await e.waitForSelector('.ess-liste');
  assert.equal(await e.locator('.ess-carte').count(), 10);
  Object.assign(ID, await ids());

  // ⠿ à la souris (glisser HTML5) puis au doigt (événements pointer, X7) : le point se pose juste avant la carte visée
  const titres = () => e.$$eval('.ess-carte .ess-ref', l => l.map(x => x.textContent));
  // (cartes voisines : pendant un glisser, la page ne défile pas sous la souris de Playwright)
  await e.dragAndDrop(carte('P010') + ' .ess-poignee', carte('P009'));
  await e.waitForFunction(() => [...document.querySelectorAll('.ess-carte .ess-ref')].map(x => x.textContent).slice(-3).join() === 'P008,P010,P009');
  await e.evaluate(([de, vers]) => {
    document.querySelector(vers).scrollIntoView({ block: 'center' });
    const h = document.querySelector(de + ' .ess-poignee'), r0 = h.getBoundingClientRect(), r1 = document.querySelector(vers).getBoundingClientRect();
    const ev = (cible, type, x, y) => cible.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y }));
    ev(h, 'pointerdown', r0.left + 4, r0.top + 4);
    ev(document, 'pointermove', r1.left + 200, r1.top + r1.height / 2);
    if (!document.querySelector(vers).classList.contains('drag-over')) throw new Error('drag-over absent');
    if (!document.querySelector(de).classList.contains('dragging')) throw new Error('dragging absent');
    ev(document, 'pointerup', r1.left + 200, r1.top + r1.height / 2);
  }, [carte('P009'), carte('P008')]);
  await e.waitForFunction(() => [...document.querySelectorAll('.ess-carte .ess-ref')].map(x => x.textContent).slice(-3).join() === 'P009,P008,P010');
  assert.equal(await e.locator('.ess-carte.dragging, .ess-carte.drag-over').count(), 0);
  // une relecture (un collègue change le contexte de P001) pendant un glisser au doigt n'est pas peinte sous le doigt ; geste annulé : elle l'est
  await e.evaluate(h => { const p = document.querySelector(h), r = p.getBoundingClientRect(); p.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'touch', clientX: r.left + 4, clientY: r.top + 4 })); }, carte('P002') + ' .ess-poignee');
  await e.evaluate(([c, p, id]) => {
    Essais_.appliquer({ code: c, projet: p, rev: Essais_.lire({ code: c, projet: p }).rev, op: 'op-collegue-glisse', operation: 'modifier', id, champs: { contexte: 'Repris par un collègue' } }, { email: 'collegue@exemple.fr' });
    AP2.magasin.forcer();
  }, [CODE, PRJ, ID.P001]);
  await e.waitForFunction(([c, p]) => AP2.magasin.document('essais', c, p).campagnes[0].points.some(x => x.contexte === 'Repris par un collègue'), [CODE, PRJ]);
  await e.waitForTimeout(150);
  assert.equal(await e.locator(carte('P002') + '.dragging').count(), 1, 'pas de repeinture pendant le geste');
  assert.equal(await e.textContent(carte('P001') + ' .ess-contexte'), 'Sécurité · Coup de poing en façade et sur le pupitre.');
  await e.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 8, pointerType: 'touch' })));
  await e.waitForSelector(carte('P001') + ' .ess-contexte:text-is("Sécurité · Repris par un collègue")');
  assert.equal(await e.locator('.ess-carte.dragging').count(), 0);
  await e.click(carte('P002') + ' .ess-poignee');
  assert.equal(await e.locator('.ess-point').count(), 0, 'toucher ⠿ n\'ouvre pas le point');
  await synchro();
  assert.deepEqual((await serveur()).campagnes[0].points.slice(-3).map(p => p.ref), ['P009', 'P008', 'P010'], 'ordre écrit');

  // Verdict rapide (v19 L1-AT-87) : ✓ sur P008 → essai du jour, toast « Essai ajouté · P008 ✓ » 7 s ; Annuler le retire par son id
  const n0 = await nEssais();
  await e.click(carte('P008') + ' .ess-pc-ok');
  await e.waitForSelector('.toast-action');
  assert.equal(await toastA(), 'Essai ajouté · P008 ✓');
  assert.equal(await e.getAttribute('.toast-action', 'role'), 'status');
  assert.equal(await e.textContent('.toast-action .ta-action'), 'Annuler');
  assert.ok((await e.$eval('.toast-action .ta-action', x => x.getBoundingClientRect().height)) >= 44, 'Annuler : 44 px');
  await e.waitForSelector(carte('P008') + ' .ess-badge:text-is("Validé")');
  assert.equal(await e.locator(carte('P008')).count(), 1, 'la carte n\'a pas ouvert le point');
  assert.equal(await nEssais(), n0 + 1);
  const pose = (await doc()).campagnes[0].points.find(p => p.ref === 'P008').essais[0];
  assert.deepEqual([pose.date, pose.criteres.map(c => [c.description, c.mesure])], [await e.evaluate(() => ESSAIS_.jourLocal()), [['Verdict rapide', 'ok']]], 'daté du jour local');
  await e.click('.toast-action .ta-action');
  await e.waitForSelector('.toast-action', { state: 'detached' });
  await e.waitForSelector(carte('P008') + ' .ess-badge:text-is("À tester")');
  await synchro();
  assert.equal((await serveur()).campagnes[0].points.find(p => p.ref === 'P008').essais.length, 0, 'Annuler : retiré au serveur');
  // ✗ ; puis note A4 : ✓ sur un point qui a un essai préparé, puis sur un point au statut forcé (la note suit le dernier verdict
  // posé, reste après les 7 s du toast, disparaît quand le statut rejoint le verdict)
  await e.click(carte('P008') + ' .ess-pc-nok');
  await e.waitForSelector('.toast-action:has-text("Essai ajouté · P008 ✗")');
  await e.waitForSelector(carte('P008') + ' .ess-badge:text-is("Rejeté")');
  await e.click(carte('P004') + ' .ess-pc-ok');
  await e.waitForSelector('.toast-action:has-text("Essai ajouté · P004 ✓ · En cours : il reste 1 essai préparé à faire")');
  await e.waitForSelector(carte('P004') + ' .ess-pc-note:text-is("En cours · il reste 1 essai préparé à faire")');
  await e.waitForTimeout(650);
  const t0 = Date.now();
  await e.click(carte('P007') + ' .ess-pc-ok');
  assert.equal(await toastA(), 'Essai ajouté · P007 ✓ · Statut forcé : passe le Statut du point sur Auto pour que l’essai compte');
  assert.equal(await e.locator('.toast-action').count(), 1, 'un seul toast à la fois');
  await e.waitForSelector(carte('P007') + ' .ess-pc-note');
  assert.equal(await e.locator(carte('P004') + ' .ess-pc-note').count(), 0);
  await e.waitForSelector('.toast-action', { state: 'detached', timeout: 10000 });
  const duree = Date.now() - t0;
  assert.ok(duree >= 6500 && duree < 9500, 'toast de 7 s : ' + duree);
  assert.equal(await e.textContent(carte('P007') + ' .ess-pc-note'), 'Statut forcé : passe le Statut du point sur Auto pour que l’essai compte', 'la note reste après le toast');
  await e.evaluate(([c, p, id]) => AP2.magasin.appliquer('essais', c, p, { operation: 'modifier', id, champs: { statut: 'auto' }, avant: { statut: 'draft' } }), [CODE, PRJ, ID.P007]);
  await e.waitForSelector(carte('P007') + ' .ess-badge:text-is("Validé")');
  assert.equal(await e.locator(carte('P007') + ' .ess-pc-note').count(), 0, 'statut rejoint : la note disparaît');

  // ⚠ : motif obligatoire (Entrée valide, Échap annule), champ centré
  await e.waitForTimeout(650);
  await e.click(carte('P008') + ' .ess-pc-reserve');
  await e.waitForSelector('#ess-motif');
  assert.deepEqual(await e.evaluate(() => [document.activeElement.id, document.activeElement.placeholder, document.activeElement.getAttribute('aria-label')]), ['ess-motif', 'Motif de la réserve', 'Motif de la réserve']);
  assert.deepEqual(await e.$$eval('.ess-pc-form .btn', l => l.map(x => x.textContent)), ['Valider', 'Annuler']);
  const vue = await e.evaluate(() => { const r = document.querySelector('#ess-motif').getBoundingClientRect(), h = document.querySelector('#ess-entete').getBoundingClientRect(); return [r.top >= h.bottom, r.bottom <= innerHeight - 60, Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 120]; });
  assert.deepEqual(vue, [true, true, true], 'champ du motif centré, ni sous l\'en-tête ni sous la barre du bas');
  await e.click('#ess-motif-valider');
  await e.waitForSelector('.ess-pc-err[role="alert"]:text-is("Le motif est obligatoire.")');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-motif');
  await e.keyboard.press('Escape');
  assert.equal(await e.locator('#ess-motif').count(), 0, 'Échap ferme le formulaire');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-pc-reserve-' + ID.P008, 'le focus revient au ⚠ de la carte');
  await e.click(carte('P008') + ' .ess-pc-reserve');
  await e.fill('#ess-motif', 'Étiquette absente');
  await e.press('#ess-motif', 'Enter');
  await e.waitForSelector('.toast-action:has-text("Essai ajouté · P008 ⚠")');
  await e.waitForSelector(carte('P008') + ' .ess-badge:text-is("Sous réserve")');
  const reserve = (await doc()).campagnes[0].points.find(p => p.ref === 'P008').essais.slice(-1)[0];
  assert.deepEqual([reserve.avis, reserve.motif, reserve.date], ['reserve', 'Étiquette absente', await e.evaluate(() => ESSAIS_.jourLocal())]);
  // A5 : un motif commencé sur une AUTRE carte VISIBLE n'est pas remplacé (le champ revient) ; vide, ou carte hors filtre : le formulaire bascule
  await e.waitForTimeout(650);
  await e.click(carte('P001') + ' .ess-pc-reserve');
  await e.fill('#ess-motif', 'Repère');
  await e.click(carte('P002') + ' .ess-pc-reserve');
  assert.deepEqual(await e.evaluate(() => [document.activeElement.id, document.activeElement.dataset.pid, document.activeElement.value]), ['ess-motif', ID.P001, 'Repère'], 'le motif en cours garde le formulaire');
  await e.fill('#ess-motif', '');
  await e.click(carte('P002') + ' .ess-pc-reserve');
  assert.equal(await e.getAttribute('#ess-motif', 'data-pid'), ID.P002, 'motif vide : le formulaire bascule');
  await e.fill('#ess-motif', 'Plaque');
  await e.click('.ess-puce:has-text("Validés")');
  assert.equal(await e.locator('#ess-motif').count(), 0);
  await e.click(carte('P001') + ' .ess-pc-reserve');
  assert.equal(await e.getAttribute('#ess-motif', 'data-pid'), ID.P001, 'carte du motif hors filtre : le formulaire bascule');
  await e.keyboard.press('Escape');
  await e.click('.ess-puce:text-is("Tous")');

  // Anti double appui (600 ms) : même point → ignoré ; filtre actif → ignoré (la carte d'à côté vient sous le doigt) ; « Tous », autre point → posé
  const double = (a, b) => e.evaluate(([a, b]) => { document.querySelector(a).click(); document.querySelector(b).click(); }, [a, b]);
  /** Attend k essais dans la copie de l'appareil, puis vérifie qu'aucun autre n'arrive. */
  const essaisAttendus = async (k, m) => {
    await e.waitForFunction(([c, p, k]) => AP2.magasin.document('essais', c, p).campagnes[0].points.reduce((t, x) => t + x.essais.length, 0) >= k, [CODE, PRJ, k]);
    await e.waitForTimeout(200);
    assert.equal(await nEssais(), k, m);
  };
  let n = await nEssais();
  await double(carte('P005') + ' .ess-pc-ok', carte('P005') + ' .ess-pc-ok');
  await essaisAttendus(n + 1, 'même point : un seul essai');
  await e.waitForTimeout(650);
  await e.click('.ess-puce:has-text("À tester")');
  const aTester = await titres();
  assert.ok(aTester.length >= 2, 'deux points à tester : ' + aTester);
  n = await nEssais();
  await double('.ess-carte:nth-child(1) .ess-pc-ok', '.ess-carte:nth-child(1) .ess-pc-ok');
  await essaisAttendus(n + 1, 'filtre actif : la carte suivante n\'est pas validée par le rebond');
  assert.equal(await e.locator('.toast-action').count(), 1);
  await e.waitForTimeout(650);
  await e.click('.ess-puce:text-is("Tous")');
  n = await nEssais();
  await double(carte('P009') + ' .ess-pc-ok', carte('P010') + ' .ess-pc-nok');
  await essaisAttendus(n + 2, 'filtre « Tous », deux points : deux essais');
  assert.equal(await toastA(), 'Essai ajouté · P010 ✗');

  // X11 : « · en attente de synchronisation » tant que la saisie du point n'est pas partie
  await synchro();
  await e.evaluate(() => window.AP2_DEMO.reseau(true));
  await e.waitForTimeout(650);
  await e.click(carte('P003') + ' .ess-pc-ok');
  await e.waitForSelector(carte('P003') + ' .ess-attente:text-is("· en attente de synchronisation")');
  assert.equal(await e.locator('.ess-attente').count(), 1, 'seulement le point concerné');
  await e.evaluate(() => window.AP2_DEMO.reseau(false));
  await e.waitForSelector('.ess-attente', { state: 'detached', timeout: 10000 });

  // + Nouvelle campagne (« Nom de la campagne : ») : créée et ouverte ; Annuler : rien ; 🗑 Supprimer campagne → la 1re restante (A15)
  await e.click('#ess-nouvelle');
  await e.waitForSelector('.modale label:has-text("Nom de la campagne :")');
  await e.click('.modale button:text-is("Annuler")');
  assert.equal(await fileVide(), 0);
  await e.click('#ess-nouvelle');
  await e.fill('#ess-demande', 'Essais pompes');
  await e.press('#ess-demande', 'Enter');
  await e.waitForSelector('.ess-vide:has-text("Aucun point d\'essai")');
  assert.deepEqual(await e.$$eval('#ess-campagne option', l => l.map(x => [x.textContent, x.selected])), [['Essais pompes', true], ['FAT armoire TE-01 — Métropole de Lyon (usine)', false], ['SAT poste de relevage', false]]);
  await e.click('#ess-suppr-campagne');
  assert.equal(await e.textContent('.modale .corps, .modale-corps, .modale p'), 'Supprimer la campagne "Essais pompes" et tous ses points ? Cette action est irréversible.');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.ess-carte');
  assert.equal(await e.inputValue('#ess-campagne'), CMP, 'la première campagne restante, par création (A15)');
  await shot(e, '24-essais-e2');

  // compte : « Un collègue pose un verdict » (démo)
  await e.click('#avatar');
  await e.click('#demo-collegue-essai');
  await e.waitForSelector('.toast:has-text("Un collègue vient de valider")');
  await e.close();
}
{
  // Écritures d'un collègue reçues pendant une saisie (repeinture différée, v19 repeindreSiLibre_) : jamais écrasées en
  // silence, toujours peintes à la sortie de l'élément actif, sélecteurs compris, barres et adresse comprises
  const s = await page('bureau', 1280, 'essais');
  await s.waitForSelector('#ess-projet');
  await s.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await s.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(s.url());
  const serveur = () => s.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const surAppareil = (fn, arg) => s.waitForFunction(([c, p, f, arg]) => new Function('d', 'arg', 'return ' + f)(AP2.magasin.document('essais', c, p), arg), [CODE, PRJ, fn, arg]);
  const [CMP, CMP2] = (await serveur()).campagnes.map(c => c.id);
  const carte = async ref => '#ess-carte-' + (await serveur()).campagnes[0].points.find(p => p.ref === ref).id;
  const collegue = (x, op) => s.evaluate(([c, p, x, op]) => {
    Essais_.appliquer(Object.assign({ code: c, projet: p, rev: Essais_.lire({ code: c, projet: p }).rev, op }, x), { email: 'collegue@exemple.fr' });
    AP2.magasin.forcer();
  }, [CODE, PRJ, x, op]);
  const conflitPuisAbandon = async () => {
    await s.waitForFunction(() => AP2.magasin.file().some(o => o.etat === 'conflit'), null, { timeout: 10000 });
    await s.evaluate(() => AP2.magasin.resoudre(AP2.magasin.file().find(o => o.etat === 'conflit').id, 'abandonner'));
    await s.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  };
  // le curseur est dans « Site » ; un collègue y écrit ; le champ montre encore l'ancienne valeur, la frappe part avec
  // elle pour « avant » et la révision montrée : CONFLIT (« Réappliquer » / « Abandonner »), pas d'écrasement silencieux
  const site0 = await s.inputValue('#ess-c-site');
  await s.click('#ess-c-site');
  await collegue({ operation: 'modifier', id: CMP, champs: { site: 'Usine de Vénissieux (collègue)' } }, 'op-col-site-1');
  await surAppareil('d.campagnes[0].site === arg', 'Usine de Vénissieux (collègue)');
  await s.waitForTimeout(150);
  assert.equal(await s.inputValue('#ess-c-site'), site0, 'repeinture différée pendant la saisie');
  await s.keyboard.press('End');
  await s.keyboard.type(' - hall 2');
  assert.deepEqual(await s.evaluate(() => AP2.magasin.file().map(o => o.x.avant)), [{ site: site0 }], '« avant » : la valeur montrée');
  await s.click('.ess-progression');
  await conflitPuisAbandon();
  assert.equal((await serveur()).campagnes[0].site, 'Usine de Vénissieux (collègue)', 'la valeur du collègue n\'est pas écrasée');
  await s.waitForFunction(() => document.querySelector('#ess-c-site').value === 'Usine de Vénissieux (collègue)');
  // au clavier : une frappe dans « Machine », le collègue écrit « Site », Tab vers « Site » : l'écran est repeint au
  // passage (v19 repeindreSiLibre_ : render au blur, même vers un autre champ ; comme la fiche des Interventions), « Site »
  // montre la valeur du collègue, la frappe s'y ajoute : ni conflit ni écrasement
  await s.click('#ess-c-machine');
  await s.keyboard.press('End');
  await s.keyboard.type(' bis');
  await collegue({ operation: 'modifier', id: CMP, champs: { site: 'Usine de Vénissieux (collègue, bis)' } }, 'op-col-site-2');
  await surAppareil('d.campagnes[0].site === arg', 'Usine de Vénissieux (collègue, bis)');
  await s.waitForTimeout(150);
  assert.equal(await s.inputValue('#ess-c-site'), 'Usine de Vénissieux (collègue)', 'pendant la saisie dans « Machine » : rien ne bouge');
  await s.keyboard.press('Tab');
  await s.waitForFunction(() => document.querySelector('#ess-c-site').value === 'Usine de Vénissieux (collègue, bis)');
  assert.equal(await s.evaluate(() => document.activeElement.id), 'ess-c-site', 'le focus suit le Tab malgré la repeinture');
  await s.keyboard.press('End');
  await s.keyboard.type(' - hall 3');
  await s.click('.ess-progression');
  await s.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  assert.equal(await s.evaluate(() => AP2.magasin.etat().conflits.length), 0, 'aucun faux conflit');
  assert.equal((await serveur()).campagnes[0].site, 'Usine de Vénissieux (collègue, bis) - hall 3');
  assert.match((await serveur()).campagnes[0].machine, / bis$/, 'la frappe dans « Machine » est partie');

  // le focus sur le sélecteur de campagne, puis de projet (hors de l'écran) : la relecture est peinte en le quittant
  for (const sel of ['#ess-campagne', '#ess-projet']) {
    await s.focus(sel);
    const ref = await s.evaluate(() => { const r = window.AP2_DEMO.collegueEssai(); AP2.magasin.forcer(); return r; });
    const n = (await serveur()).campagnes[0].points.find(p => p.ref === ref).essais.length;
    await surAppareil('d.campagnes[0].points.find(x => x.ref === arg[0]).essais.length === arg[1]', [ref, n]);
    await s.waitForTimeout(150);
    assert.doesNotMatch(await s.textContent(await carte(ref) + ' .ess-meta-pt'), new RegExp('^' + n + ' essai'), sel + ' : rien ne bouge sous le sélecteur');
    await s.click('.ess-progression');
    await s.waitForSelector(await carte(ref) + ' .ess-meta-pt:has-text("' + n + ' essai")', { timeout: 5000 });
  }
  // la liste des projets aussi : un projet créé ailleurs pendant que le sélecteur de projet a le focus
  await s.focus('#ess-projet');
  await s.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' });
    Affaires_.ajouterProjet({ code: '24-117', rev: a.rev, nom: 'Bassin tampon' }, { email: 'collegue@exemple.fr' });
    AP2.magasin.forcer();
  });
  await s.waitForFunction(() => AP2.magasin.affaire('24-117').projets.some(p => p.nom === 'BASSIN TAMPON'));
  await s.waitForTimeout(150);
  assert.equal(await s.locator('#ess-projet option:has-text("BASSIN TAMPON")').count(), 0, 'la liste ouverte ne change pas sous le doigt');
  await s.click('.ess-progression');
  await s.waitForSelector('#ess-projet option:has-text("BASSIN TAMPON")', { state: 'attached', timeout: 5000 });

  // campagne renommée puis supprimée par un collègue pendant une saisie dans la méta : à la sortie du champ, la barre
  // campagne et l'adresse suivent (comme sans saisie)
  await s.evaluate(h => { location.hash = h; }, 'essais/' + CODE + '/' + PRJ + '/' + CMP);
  await s.waitForFunction(c => location.hash.endsWith('/' + c) && document.querySelector('.ess-carte'), CMP);
  await s.click('#ess-c-site');
  await s.keyboard.press('End');
  await s.keyboard.type('.');
  await collegue({ operation: 'modifier', id: CMP, champs: { nom: 'FAT renommée par un collègue' } }, 'op-col-nom');
  await surAppareil('d.campagnes[0].nom === arg', 'FAT renommée par un collègue');
  await s.waitForTimeout(150);
  assert.equal(await s.inputValue('#ess-c-nom'), 'FAT armoire TE-01', 'pendant la saisie : rien ne bouge');
  await s.click('.ess-progression');
  await s.waitForSelector('#ess-campagne option:checked:text-is("FAT renommée par un collègue — Métropole de Lyon")', { state: 'attached', timeout: 5000 });
  assert.equal(await s.inputValue('#ess-c-nom'), 'FAT renommée par un collègue');
  await s.click('#ess-c-site');
  await s.keyboard.press('End');
  await s.keyboard.type('.');
  await collegue({ operation: 'supprimerCampagne', id: CMP }, 'op-col-suppr');
  await surAppareil('d.campagnes.length === 1');
  await s.waitForTimeout(150);
  await s.click('.ess-progression');
  await s.waitForFunction(h => location.hash === '#' + h, 'essais/' + CODE + '/' + PRJ, { timeout: 5000 });
  await s.waitForSelector('.ess-meta');
  assert.deepEqual(await s.$$eval('#ess-campagne option', l => l.map(x => [x.value, x.selected])), [[CMP2, true]], 'la campagne restante');
  assert.equal(await s.inputValue('#ess-c-nom'), 'SAT poste de relevage');
  await s.close();
}
{
  // adresse d'un point (onglet compris) : « ← Retour au tableau de bord » sans historique remplace l'adresse ; adresses périmées
  const q = await page('bureau', 1280, 'essais');
  await q.waitForSelector('#ess-projet');
  await q.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await q.waitForSelector('.ess-carte');
  const base = q.url().split('#')[1] + '/' + await q.inputValue('#ess-campagne'), pt = await q.getAttribute('.ess-carte >> nth=1', 'data-id');
  await q.evaluate(h => { location.hash = h; }, base + '/' + pt + '/essais');
  await q.waitForSelector('.ess-point[data-onglet="essais"]');
  assert.deepEqual([await q.textContent('.ess-pt-tete .ess-ref'), await q.inputValue('#ess-p-titre')], ['P002', 'Sectionneur de porte']);
  await q.click('#ess-retour');
  await q.waitForSelector('.ess-liste');
  assert.ok(q.url().endsWith(base), 'tableau de bord');
  await q.evaluate(h => { location.hash = h; }, base + '/pt-inconnu');
  await q.waitForFunction(b => location.hash === '#' + b, base);
  await q.evaluate(h => { location.hash = h; }, base.replace(/\/[^/]+$/, '/cmp-inconnue'));
  await q.waitForFunction(b => location.hash === '#' + b.replace(/\/[^/]+$/, ''), base);
  // 🗑 Archiver le projet (v19 « et ses N campagne(s) ») : le projet sort des sélecteurs ; « Essais » ouvre un autre projet
  await q.click('#ess-archiver');
  assert.match(await q.textContent('.modale p'), /^Archiver le projet "TRAITEMENT EAUX" et ses 2 campagne\(s\) \? Les données ne sont jamais supprimées/);
  await q.click('.modale button:text-is("🗑 Archiver le projet")');
  await q.waitForFunction(() => /^#essais\/[^/]+\/[^/]+/.test(location.hash) && ![...document.querySelectorAll('#ess-projet option')].some(o => /TRAITEMENT EAUX/.test(o.textContent)));
  await q.close();
}
{
  // Rôle lecture (Q17) : consultatif — ni ✓ ✗ ⚠, ni ⠿, ni + ni 🗑 ; champs en lecture seule ; filtres, 📚 et ⋯ (↑ Exporter, ⚠ Punch list) restent
  const l = await page('terrain', 1280, 'essais');
  await l.waitForSelector('#ess-projet');
  await l.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await l.waitForSelector('.ess-carte');
  await l.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
  await l.waitForSelector('.vue-essais.lecture .ess-carte');
  for (const s of ['.ess-pc', '.ess-poignee', '[draggable="true"]', '#ess-nouvelle', '#ess-suppr-campagne', '#ess-nouveau-projet', '#ess-archiver', '#ess-ajout', '.ess-boucles', '.ess-releve'])
    assert.equal(await l.locator(s).count(), 0, 'lecture : ' + s);
  assert.equal(await l.locator('.ess-meta input:not([readonly]), .ess-volet textarea:not([readonly]), .ess-visa-grille input:not([readonly]), .ess-volet input[type=radio]:not([disabled]), .ess-volet input[type=checkbox]:not([disabled])').count(), 0);
  assert.equal(await l.locator('.ess-dossier').count(), 1);
  assert.equal(await l.locator('details[data-volet="plan"] .ess-export').count(), 1, 'lecture : ⬇ Export JSON reste (v19 : exporter n\'écrit rien)');
  assert.equal(await l.locator('#ess-envoyer, #ess-plan-ajout, .ess-act-suppr, [data-note-ajout], .ess-act-note-suppr').count(), 0, 'lecture : ni ↗ Envoyer ni saisie du plan');
  assert.equal(await l.locator('.ess-act-case:not([disabled])').count(), 0, 'lecture : cases inactives');
  await l.click('#ess-plus');
  assert.deepEqual(await l.$$eval('#ess-plus-menu .btn', x => x.map(b => b.textContent)), ['↑ Exporter', '⚠ Punch list']);
  await l.keyboard.press('Escape');
  // 📚 (E6) : « 👁 Pour relecture » seul (ni diffusion ni 📤 Archiver) ; la case vaut pour l'impression, sans être écrite
  await l.click('#ess-dossier');
  await l.waitForSelector('.modale.ess-dr-boite');
  assert.deepEqual(await l.$$eval('.ess-dr-choix b', x => x.map(b => b.textContent)), ['👁 Pour relecture']);
  assert.equal(await l.evaluate(() => document.activeElement.dataset.dr), 'relecture', 'focus sur le seul choix');
  await l.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = h => { window.__imprimes.push(h); return Promise.resolve(); }; });
  await l.uncheck('#ess-dr-inter');
  await l.click('.ess-dr-choix');
  await l.waitForFunction(() => window.__imprimes.length === 1);
  assert.match(await l.evaluate(() => window.__imprimes[0]), /<div class="pdf-relecture">/);
  assert.doesNotMatch(await l.evaluate(() => window.__imprimes[0]), /<div class="pdf-intercalaire"/, 'case décochée : sans intercalaires');
  await l.waitForSelector('.depot-bandeau.info');
  await l.click('.ess-puce:has-text("Validés")');
  assert.equal(await l.locator('.ess-carte').count(), 1);
  await l.click('.ess-carte');
  await l.waitForSelector('.ess-point');
  assert.equal(await l.evaluate(() => AP2.magasin.file().length), 0, 'rien n\'est écrit');
  await l.close();
}
{
  // Téléphone 390 px : rien ne déborde, réf. et méta masquées (v19 720 px), cibles de 44 px, toast au-dessus de la barre du bas
  const m = await page('terrain', 390, 'essais');
  await m.waitForSelector('#ess-projet');
  await m.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await m.waitForSelector('.ess-carte');
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'rien ne déborde à 390 px');
  assert.equal(await m.isVisible('.ess-carte .ess-ref'), false);
  assert.equal(await m.isVisible('.ess-carte .ess-meta-pt'), false);
  // v19 garde le sous-titre à toutes les largeurs (renderHeader E:5051) : sous 560 px, sur sa propre ligne, entier, sous l'en-tête des actions
  assert.equal(await m.isVisible('.ess-sous'), true, 'sous-titre gardé à 390 px');
  const sous = await m.evaluate(() => {
    const s = document.querySelector('.ess-sous'), r = s.getBoundingClientRect(), e = document.querySelector('.ess-entete').getBoundingClientRect();
    const dessus = [document.querySelector('.ess-titre .ess-aide'), ...document.querySelectorAll('#ess-actions > .btn')].map(x => x.getBoundingClientRect().bottom);
    return { texte: s.textContent, entier: s.scrollWidth <= s.clientWidth, dedans: r.left >= e.left && r.right <= e.right && r.bottom <= e.bottom, dessous: dessus.every(b => r.top >= b - 1) };
  });
  assert.deepEqual(sous, { texte: '— rapports d\'essais industriels', entier: true, dedans: true, dessous: true }, 'sous-titre à 390 px : ' + JSON.stringify(sous));
  const ligne = await m.evaluate(() => [document.querySelector('.ess-titre'), ...document.querySelectorAll('#ess-actions > *:not(.ess-plus-menu)')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
  assert.ok(ligne.every(([h, b]) => h < ligne[0][1] && b > ligne[0][0]), 'en-tête sur une ligne à 390 px : ' + JSON.stringify(ligne));
  const petits = await m.evaluate(() => [...document.querySelectorAll('.ess-pc, .ess-puce, .ess-poignee, .ess-volet > summary, .ess-export, #ess-actions > .btn, .ess-barre-projet .btn, .ess-barre-campagne .btn, #ess-ajouter, #ess-ajout')]
    .filter(x => x.getBoundingClientRect().height < 44 || x.getBoundingClientRect().width < 44).map(x => x.className + ' ' + x.textContent.trim().slice(0, 20)));
  assert.deepEqual(petits, [], 'cibles de 44 px');
  const zoneAide = await m.evaluate(() => {
    const a = document.querySelector('.ess-titre .ess-aide'), r = a.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].map(([px, py]) => { const el = document.elementFromPoint(px, py); return !!(el && el.closest('.ess-aide')); });
  });
  assert.deepEqual(zoneAide, [true, true, true, true], '« ? » : cible de 44 px');
  await m.click('.ess-carte >> nth=7 >> .ess-pc-reserve');
  await m.waitForSelector('#ess-motif');
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'formulaire du motif sans débordement');
  await m.keyboard.press('Escape');
  await m.waitForTimeout(650);
  await m.click('.ess-carte >> nth=7 >> .ess-pc-ok');
  await m.waitForSelector('.toast-action');
  const bas = await m.evaluate(() => [document.querySelector('.toast-action').getBoundingClientRect(), document.querySelector('#barre-synchro').getBoundingClientRect()].map(r => [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)]));
  assert.ok(bas[0][0] >= 0 && bas[0][1] <= 390 && bas[0][3] <= bas[1][2], 'toast dans l\'écran, au-dessus de la barre du bas : ' + JSON.stringify(bas));
  await shot(m, '25-essais-e2-telephone');
  await m.close();
}

// Essais E3 (v19 renderPointDetail, renderPreliminary, renderValidations, renderValidationCard, renderCriterionRow) :
// détail du point, étude, essais, critères (tableau, cartes sous 560 px), avis, statut, ⎘, 🗑, ‹ › (X5), retour à la carte (X6)
{
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const serveur = () => e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const appareil = () => e.evaluate(([c, p]) => AP2.magasin.document('essais', c, p), [CODE, PRJ]);
  const surAppareil = (fn, arg) => e.waitForFunction(([c, p, f, arg]) => new Function('d', 'arg', 'return ' + f)(AP2.magasin.document('essais', c, p), arg), [CODE, PRJ, fn, arg]);
  const fileEss = () => e.evaluate(() => AP2.magasin.file().filter(o => o.d === 'essais').map(o => ({ op: o.x.operation, id: o.x.id, champs: o.x.champs, avant: o.x.avant, retenu: !!o.retenu, etat: o.etat })));
  const fileVide = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 15000 });
  const sortir = async () => { await e.evaluate(() => document.activeElement && document.activeElement.blur()); await fileVide(); };
  const [CMP, CMP2] = (await serveur()).campagnes.map(c => c.id);
  const pt = async ref => (await serveur()).campagnes[0].points.find(p => p.ref === ref);
  const collegue = (x, op) => e.evaluate(([c, p, x, op]) => {
    Essais_.appliquer(Object.assign({ code: c, projet: p, rev: Essais_.lire({ code: c, projet: p }).rev, op }, x), { email: 'collegue@exemple.fr' });
    AP2.magasin.forcer();
  }, [CODE, PRJ, x, op]);
  const ouvrir = async (ref, onglet) => {
    const p = await pt(ref);
    await e.evaluate(h => { location.hash = h; }, 'essais/' + CODE + '/' + PRJ + '/' + CMP + '/' + p.id + (onglet ? '/essais' : ''));
    await e.waitForFunction(id => document.querySelector('.ess-point[data-point="' + id + '"]'), p.id);
    return p;
  };
  const texte = s => e.textContent(s).then(t => t.trim());
  const choisir = async (s, v) => { await e.focus(s); await e.selectOption(s, v); };   // comme au doigt : la liste a le focus
  const question = async (attendu, choix) => {
    await e.waitForSelector('.modale p');
    assert.equal(await e.textContent('.modale p'), attendu);
    await e.click('.modale button:text-is("' + choix + '")');
    await e.waitForSelector('.modale', { state: 'detached' });
  };

  // ouvrir un point depuis sa carte (v19 openPoint : onglet 1, haut de page) ; l'adresse le dit, l'historique aussi
  const P4 = await pt('P004');
  await e.evaluate(() => window.scrollTo(0, 400));
  await e.click('#ess-carte-' + P4.id);
  await e.waitForSelector('.ess-point[data-onglet="etude"]');
  assert.ok(e.url().endsWith('/' + CMP + '/' + P4.id), e.url());
  assert.equal(await e.evaluate(() => window.scrollY), 0, 'haut de page');
  // ordre exact des libellés, placeholders et titles (v19 E:5494-5640)
  const lister = sel => e.$$eval(sel, l => l.map(x => x.matches('input, textarea') ? 'ph:' + x.placeholder : x.matches('select') ? 'sel:' + [...x.options].map(o => o.textContent).join('|') + (x.title ? ' — ' + x.title : '') : (x.matches('label, .ess-section-titre') && x.firstChild ? x.firstChild.textContent : x.textContent).trim() + (x.title ? ' — ' + x.title : '')));
  const ELEMENTS = '.ess-point :is(a.ess-retour, .ess-ref, .ess-badge, button, .ess-voisin, .ess-pt-champ label, .ess-section-titre, .ess-aide-texte, .ess-depot, input:not([type=date]), textarea, select)';
  assert.deepEqual(await lister(ELEMENTS), [
    '← Retour au tableau de bord', 'P004', 'ph:Titre du point', 'En cours', '⎘ Dupliquer — Dupliquer ce point', '🗑 Supprimer',
    '‹ P003 — Point précédent (Alt+←)', 'P005 › — Point suivant (Alt+→)',
    'Catégorie', 'ph:ex. Mesure électrique', 'Statut', 'sel:Brouillon (manuel)|À tester (manuel)|Auto (selon essais)|✓ Validé (manuel)|✗ Rejeté (manuel)|Observation (manuel)|Sous réserve (manuel)',
    'Contexte / description courte', 'ph:Pourquoi ce point est testé, contexte industriel, enjeu…',
    '1. Étude préliminaire', '2. Essais de validation · 2',
    'Objectif', 'ph:Objectif mesurable de l\'essai…', 'Hypothèses / comportement attendu', 'ph:Ce qu\'on s\'attend à observer si tout fonctionne correctement…',
    'Protocole — une étape par ligne', 'sel:Protocole|Procédure — Changer le label de cette section', 'ph:1. Mettre la machine en mode manuel\n2. Désactiver la sécurité X\n3. Appliquer la consigne de 10 bar\n…',
    'Chaque ligne sera numérotée automatiquement dans le rapport PDF.',
    'Matériel / instrumentation', 'ph:Multimètre Fluke 87V (réf. XX), oscilloscope, capteur de pression 0-16 bar…',
    '🔍 Conclusion des observations préliminaires', 'ph:Synthèse de l\'étude préliminaire :\n• comportement observé conforme/non conforme aux hypothèses\n• anomalie ou point d\'attention identifié\n• prêt pour les essais de validation / pré-requis manquant…',
    'Images / captures d\'écran', 'Choisir une photo du téléphone ou un fichier, glisse-dépose ici, ou Ctrl+V pour coller une capture', '📷 Prendre une photo'
  ]);
  assert.equal(await e.inputValue('#ess-p-titre'), 'Séquence de démarrage des pompes');
  assert.equal(await e.inputValue('#ess-p-statut'), 'auto');
  assert.equal(await e.inputValue('#ess-p-protocole'), P4.etude.protocole);
  // onglet 2 : dans l'adresse, sans entrée d'historique ni retour en haut (v19 setTab)
  const hist = await e.evaluate(() => history.length);
  await e.evaluate(() => window.scrollTo(0, 120));
  await e.click('#ess-onglet-essais');
  await e.waitForSelector('.ess-point[data-onglet="essais"] .ess-essai');
  assert.ok(e.url().endsWith('/' + P4.id + '/essais'));
  assert.equal(await e.evaluate(() => history.length), hist, 'l\'onglet ne crée pas d\'entrée d\'historique');
  assert.equal(await e.evaluate(() => window.scrollY), 120, 'l\'onglet ne remonte pas la page');
  assert.equal(await e.getAttribute('#ess-onglet-essais', 'aria-selected'), 'true');
  const E2 = P4.essais[1], K1 = E2.criteres[0];
  assert.deepEqual(await lister('#ess-essai-' + E2.id + ' :is(.ess-badge, button, .ess-section-titre, th, input:not([type=date]), textarea, select, .ess-muet, .ess-kstat, .ess-bornes, .ess-pied-champ, .ess-resume)'), [
    'ph:', 'En attente', '🗑 — Supprimer l\'essai',
    'Objectif de l\'essai', 'ph:Ce que cet essai cherche spécifiquement à valider…', 'Conditions d\'essai', 'ph:Vitesse, charge, température, configuration particulière…',
    'Critères d\'acceptation', '#', 'Critère', 'Type', 'Attendu', 'Tol. ±', 'Unité', 'Mesuré', 'Statut', '',
    'ph:Description du critère', 'sel:Mesurable|Binaire (OK/NOK)', 'sel:=|≥ min|≤ max|plage — Forme du critère : égal ± tolérance, minimum, maximum ou plage', 'ph:Valeur',
    'ph:±', 'sel:abs.|% — Mode de tolérance', 'ph:ex. V', 'ph:Valeur mesurée', 'En attente', '≤ 2 — Plage acceptée', '✕ — Supprimer', '+ Ajouter un critère',
    'Avis sur l\'essai', 'sel:Selon les critères (automatique)|Accepté sous réserve — Selon les critères, ou accepté sous réserve (avec le motif)',
    'Résultats bruts / observations', 'ph:Valeurs mesurées détaillées, anomalies, remarques de l\'opérateur…',
    'Images / captures d\'écran', '📷 Prendre une photo',
    'Opérateur :', 'ph:Nom', 'Date :', '0 OK · 0 NOK · 1 en attente'
  ]);
  assert.equal(await e.inputValue('#ess-v-' + E2.id + '-nom'), 'Essai 2');
  assert.equal(await e.inputValue('#ess-v-' + E2.id + '-date'), E2.date);
  assert.deepEqual(await e.$$eval('.ess-point > .ess-panneau > :is(.ess-ajout-tiret, .ess-section) :is(label, textarea)', l => l.map(x => x.placeholder || x.textContent)), ['🏁 Conclusion des essais',
    'Verdict d\'ingénieur sur les essais de validation :\n• validé en l\'état\n• validé sous réserve de…\n• rejeté — cause identifiée : …\n• à reprendre après action corrective…']);
  await shot(e, '26-essais-e3');

  // un collègue mesure un critère du même essai pendant qu'on saisit l'autre : pas de fenêtre, peint à la sortie du champ
  await e.click('#ess-v-' + E2.id + '-ajout-critere');
  await e.waitForFunction(id => document.querySelectorAll('#ess-criteres-' + id + ' tr.ess-crit').length === 2, E2.id);
  await fileVide();
  const K2 = (await serveur()).campagnes[0].points.find(p => p.id === P4.id).essais[1].criteres[1];
  const k = (c, s) => '#ess-k-' + c.id + '-' + s;
  await e.click(k(K2, 'description'));
  await e.keyboard.type('Courant P-302');
  const mesure = await e.evaluate(() => window.AP2_DEMO.collegueMesure());
  assert.equal(mesure, 'P004 · Essai 2 · « Temps de basculement P-301 → P-302 » : 1,6');
  await e.evaluate(() => AP2.magasin.forcer());
  await surAppareil('d.campagnes[0].points[3].essais[1].criteres[0].mesure === "1,6"');
  await e.waitForTimeout(150);
  assert.equal(await e.inputValue(k(K1, 'mesure')), '', 'pendant la saisie : rien ne bouge');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K2.id + '-description');
  await sortir();
  await e.waitForFunction(s => document.querySelector(s).value === '1,6', k(K1, 'mesure'));
  assert.equal(await texte('#ess-kstat-' + K1.id), 'Validé');
  assert.equal(await e.evaluate(() => AP2.magasin.etat().conflits.length), 0, 'aucune fenêtre « Synchronisation »');
  const K2s = () => serveur().then(d => d.campagnes[0].points.find(p => p.id === P4.id).essais[1].criteres[1]);
  assert.equal((await K2s()).description, 'Courant P-302');
  // le collègue mesure encore le 1er critère pendant une frappe dans le 2e ; on touche DIRECTEMENT la mesure du 1er (autre
  // champ de l'écran) : repeint au passage (v19 : render au blur), sa valeur est montrée, la frappe s'y ajoute sans conflit
  await e.click(k(K2, 'description'));
  await e.keyboard.press('End');
  await e.keyboard.type(' (secours)');
  await collegue({ operation: 'modifier', id: K1.id, champs: { mesure: '1,7' } }, 'op-col-mesure-2');
  await surAppareil('d.campagnes[0].points[3].essais[1].criteres[0].mesure === "1,7"');
  await e.waitForTimeout(150);
  assert.equal(await e.inputValue(k(K1, 'mesure')), '1,6', 'pendant la saisie : rien ne bouge');
  await e.click(k(K1, 'mesure'));
  await e.waitForFunction(s => document.querySelector(s).value === '1,7', k(K1, 'mesure'));
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K1.id + '-mesure', 'le focus reste sur le champ touché');
  await e.keyboard.press('End');
  await e.keyboard.type('5');
  await sortir();
  assert.equal(await e.evaluate(() => AP2.magasin.etat().conflits.length), 0, 'aucun faux conflit');
  const K1s = await serveur().then(d => d.campagnes[0].points.find(p => p.id === P4.id).essais[1].criteres[0]);
  assert.deepEqual([K1s.mesure, (await K2s()).description], ['1,75', 'Courant P-302 (secours)']);
  assert.equal(await texte('#ess-kstat-' + K1.id), 'Validé');

  // frappe dans l'attendu : ni repeinture ni curseur perdu, une seule op retenue, envoyée à la sortie du champ ;
  // statut, rouge, plage acceptée, badge et résumé de l'essai, badge du point mis à jour EN PLACE (refreshCriterionStatus)
  await e.click(k(K2, 'cible'));
  await e.evaluate(s => { document.querySelector(s).dataset.marque = 'm'; }, k(K2, 'cible'));
  await e.keyboard.type('env. 50');
  assert.equal(await e.getAttribute(k(K2, 'cible'), 'data-marque'), 'm', 'le champ n\'a pas été repeint');
  assert.equal(await e.evaluate(() => [document.activeElement.id, document.activeElement.selectionStart]).then(x => x.join()), 'ess-k-' + K2.id + '-cible,7');
  assert.equal(await texte('#ess-kstat-' + K2.id), '⚠ attendu non numérique');
  assert.match(await e.getAttribute(k(K2, 'cible'), 'class'), /num-invalide/);
  for (let i = 0; i < 5; i++) await e.keyboard.press('Backspace');
  assert.equal(await e.inputValue(k(K2, 'cible')), 'en');
  await e.keyboard.press('Backspace'); await e.keyboard.press('Backspace');
  await e.keyboard.type('50');
  assert.doesNotMatch(await e.getAttribute(k(K2, 'cible'), 'class'), /num-invalide/);
  assert.equal(await texte('#ess-kbornes-' + K2.id), '= 50');
  assert.deepEqual(await fileEss(), [{ op: 'modifier', id: K2.id, champs: { cible: '50' }, avant: { cible: '' }, retenu: true, etat: 'attente' }], 'une seule op, retenue');
  assert.equal((await K2s()).cible, '', 'rien n\'est parti pendant la frappe');
  await sortir();
  assert.equal((await K2s()).cible, '50');
  // quatre formes (v19 apCritForme_) : seules la forme et le type repeignent la ligne (le focus reste sur la liste)
  await choisir(k(K2, 'forme'), 'min');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K2.id + '-forme');
  assert.equal(await e.getAttribute(k(K2, 'cible'), 'placeholder'), 'minimum');
  assert.equal(await texte('#ess-crit-' + K2.id + ' .c-tol'), '—');
  await e.click(k(K2, 'mesure'));
  await e.keyboard.type('49');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['Rejeté', '≥ 50']);
  assert.deepEqual([await texte('#ess-vbadge-' + E2.id), await texte('#ess-vsum-' + E2.id), await texte('#ess-pbadge')], ['Rejeté', '1 OK · 1 NOK', 'Rejeté'], 'badges et résumé en place');
  assert.equal(await e.getAttribute(k(K2, 'mesure'), 'inputmode'), 'decimal');
  await e.click(k(K2, 'unite'));
  await e.keyboard.type('A');
  assert.equal(await texte('#ess-kbornes-' + K2.id), '≥ 50 A');
  await choisir(k(K2, 'forme'), 'max');
  assert.deepEqual([await e.getAttribute(k(K2, 'cible'), 'placeholder'), await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['maximum', 'Validé', '≤ 50 A']);
  await choisir(k(K2, 'forme'), 'plage');
  assert.deepEqual([await e.getAttribute(k(K2, 'cible'), 'placeholder'), await e.getAttribute(k(K2, 'cible2'), 'placeholder')], ['de', 'à']);
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['En attente', ''], 'plage pas finie : en attente, pas illisible');
  await e.click(k(K2, 'cible2'));
  await e.keyboard.type('60');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['Rejeté', '[50 ; 60] A']);
  await choisir(k(K2, 'forme'), 'egal');
  assert.equal(await e.getAttribute(k(K2, 'cible'), 'placeholder'), 'Valeur');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['Rejeté', '= 50 A'], 'sans tolérance : égalité stricte');
  await e.click(k(K2, 'tolerance'));
  await e.keyboard.type('2');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['Validé', '[48 ; 52] A']);
  await choisir(k(K2, 'modeTolerance'), 'rel');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-kbornes-' + K2.id)], ['Validé', '[49 ; 51] A'], '± 2 %');
  // mesure non numérique : rouge, « ⚠ mesure non numérique »
  await e.fill(k(K2, 'mesure'), '49 à 50');
  assert.equal(await texte('#ess-kstat-' + K2.id), '⚠ mesure non numérique');
  assert.match(await e.getAttribute(k(K2, 'mesure'), 'class'), /num-invalide/);
  await e.fill(k(K2, 'mesure'), '49,5');
  await sortir();
  assert.deepEqual(await K2s().then(c => [c.forme, c.cible, c.cible2, c.tolerance, c.modeTolerance, c.unite, c.mesure, c.statutManuel]), ['egal', '50', '60', '2', 'rel', 'A', '49,5', 'auto'], 'statut manuel jamais écrit (A3)');
  // hors ligne, une mesure tapée puis le Type « Binaire (OK/NOK) » : deux ops, jamais fondues (fondues, la règle
  // « Critère OK/NOK » les refuserait toutes les deux) ; au retour du réseau, ni refus ni perte (v19 updateCriterion
  // garde la mesure)
  await e.evaluate(() => window.AP2_DEMO.reseau(true));
  await e.fill(k(K2, 'mesure'), '50,5');
  // binaire : « OK attendu », pas de tolérance, unité vide (A8), bascule OK / NOK (re-toucher vide)
  await choisir(k(K2, 'type'), 'binaire');
  await e.waitForFunction(() => AP2.magasin.file().length === 2);
  assert.deepEqual((await fileEss()).map(o => [o.champs, o.etat]), [[{ mesure: '50,5' }, 'attente'], [{ type: 'binaire' }, 'attente']]);
  await e.evaluate(() => window.AP2_DEMO.reseau(false));
  await fileVide();
  assert.equal(await e.evaluate(() => AP2.magasin.etat().conflits.length), 0, 'ni refus ni conflit');
  assert.deepEqual(await K2s().then(c => [c.type, c.mesure]), ['binaire', '50,5'], 'rien de perdu');
  assert.deepEqual([await texte('#ess-crit-' + K2.id + ' .c-att'), await texte('#ess-crit-' + K2.id + ' .c-tol'), await e.innerHTML('#ess-crit-' + K2.id + ' .c-unite')], ['OK attendu', '—', '']);
  assert.equal(await e.locator('#ess-kbornes-' + K2.id).count(), 0);
  // relecture d'un collègue attendue (la liste Type a le focus), serveur lent : OK touché, la sortie de la liste ne
  // repeint pas l'écran en arrière avant la réponse (le document n'a pas encore le geste) ; repeint une fois revenu
  await collegue({ operation: 'modifier', id: CMP, champs: { site: 'Usine de Vénissieux (collègue E3)' } }, 'op-col-site-e3');
  await surAppareil('d.campagnes[0].site === arg', 'Usine de Vénissieux (collègue E3)');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K2.id + '-type');
  await e.evaluate(cid => {
    const brut = window.__rpcAvantLent = AP2.rpcBrut;
    AP2.rpcBrut = (d, a, x, ms) => brut(d, a, x, ms).then(r => new Promise(ok => setTimeout(() => ok(r), a === 'appliquer' ? 300 : 0)));
    const etat = () => (document.getElementById('ess-kstat-' + cid) || {}).textContent + ' / ' + (document.getElementById('ess-k-' + cid + '-ok') || { getAttribute: () => '' }).getAttribute('aria-pressed');
    const vu = window.__vuOk = [etat()];
    window.__obsOk = new MutationObserver(() => { const t = etat(); if (vu[vu.length - 1] !== t) vu.push(t); });
    window.__obsOk.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  }, K2.id);
  await e.click(k(K2, 'ok'));
  await e.waitForFunction(s => document.querySelector(s).getAttribute('aria-pressed') === 'true', k(K2, 'ok'));
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K2.id + '-ok', 'le focus reste sur la bascule');
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-vsum-' + E2.id)], ['Validé', '2 OK · 0 NOK']);
  await fileVide();
  await e.waitForTimeout(100);
  assert.deepEqual(await e.evaluate(() => { window.__obsOk.disconnect(); AP2.rpcBrut = window.__rpcAvantLent; return window.__vuOk; }), ['En attente / false', 'Validé / true'], 'jamais en arrière');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-k-' + K2.id + '-ok', 'repeint au retour : le focus reste sur la bascule');
  await e.click(k(K2, 'ok'));
  await e.waitForFunction(s => document.querySelector(s).getAttribute('aria-pressed') === 'false', k(K2, 'ok'));
  assert.equal(await texte('#ess-kstat-' + K2.id), 'En attente');
  await e.click(k(K2, 'nok'));
  await e.waitForFunction(s => document.querySelector(s).getAttribute('aria-pressed') === 'true', k(K2, 'nok'));
  assert.deepEqual([await texte('#ess-kstat-' + K2.id), await texte('#ess-vbadge-' + E2.id), await texte('#ess-pbadge')], ['Rejeté', 'Rejeté', 'Rejeté']);
  await fileVide();
  assert.deepEqual(await K2s().then(c => [c.type, c.mesure]), ['binaire', 'nok']);
  // trois touches rapides, serveur lent : la réponse de la première ne repeint pas l'écran en arrière (Validé puis En
  // attente puis Rejeté, rien d'autre) ; les trois partent dans l'ordre
  await e.evaluate(([cid, vid]) => {
    const brut = window.__rpcBrut = AP2.rpcBrut;
    AP2.rpcBrut = (d, a, x, ms) => brut(d, a, x, ms).then(r => new Promise(ok => setTimeout(() => ok(r), a === 'appliquer' ? 300 : 0)));
    const vu = window.__vu = [];
    window.__obs = new MutationObserver(() => {
      const t = ['ess-kstat-' + cid, 'ess-vbadge-' + vid].map(i => (document.getElementById(i) || {}).textContent).join(' / ');
      if (vu[vu.length - 1] !== t) vu.push(t);
    });
    window.__obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }, [K2.id, E2.id]);
  await e.click(k(K2, 'ok'));
  await e.click(k(K2, 'ok'));
  await e.click(k(K2, 'nok'));
  await fileVide();
  await e.waitForTimeout(400);
  assert.deepEqual(await e.evaluate(() => { window.__obs.disconnect(); AP2.rpcBrut = window.__rpcBrut; return window.__vu; }), ['Validé / Validé', 'En attente / En attente', 'Rejeté / Rejeté']);
  assert.equal((await K2s()).mesure, 'nok');
  // avis « Accepté sous réserve » (A8) : le motif paraît, l'essai et le point passent « Sous réserve »
  await choisir('#ess-v-' + E2.id + '-avis', 'reserve');
  await e.waitForSelector('#ess-v-' + E2.id + '-motif');
  assert.equal(await e.getAttribute('#ess-v-' + E2.id + '-motif', 'placeholder'), 'La réserve : ce qui reste à lever, par qui, pour quand');
  assert.deepEqual([await texte('#ess-vbadge-' + E2.id), await texte('#ess-pbadge')], ['Sous réserve', 'Sous réserve']);
  await e.click('#ess-v-' + E2.id + '-motif');
  await e.keyboard.type('Reprise du câblage de P-302');
  await sortir();
  const E2s = (await serveur()).campagnes[0].points.find(p => p.id === P4.id).essais[1];
  assert.deepEqual([E2s.avis, E2s.motif], ['reserve', 'Reprise du câblage de P-302']);
  // ✕ critère et 🗑 essai : confirmés (Annuler garde)
  await e.click(k(K2, 'suppr'));
  await question('Supprimer ce critère ?', 'Annuler');
  assert.equal(await e.locator('#ess-crit-' + K2.id).count(), 1);
  await e.click(k(K2, 'suppr'));
  await question('Supprimer ce critère ?', 'OK');
  await e.waitForSelector('#ess-crit-' + K2.id, { state: 'detached' });
  await e.click('#ess-v-' + E2.id + '-suppr');
  await question('Supprimer cet essai ?', 'OK');
  await e.waitForSelector('#ess-essai-' + E2.id, { state: 'detached' });
  assert.equal(await texte('#ess-onglet-essais'), '2. Essais de validation · 1');
  await fileVide();
  assert.equal((await pt('P004')).essais.length, 1);

  // statut du point (7 choix, v19) : écrit tout de suite, badge en place
  await choisir('#ess-p-statut', 'ok');
  assert.equal(await texte('#ess-pbadge'), 'Validé');
  await fileVide();
  assert.equal((await pt('P004')).statut, 'ok');
  await choisir('#ess-p-statut', 'auto');
  await fileVide();
  // titre : jamais repeint à la frappe, le curseur reste (v19 updatePoint, corrigé le 01/10)
  await e.click('#ess-p-titre');
  await e.keyboard.press('End');
  await e.keyboard.type(' (P-301)');
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-p-titre');
  await sortir();
  assert.equal((await pt('P004')).titre, 'Séquence de démarrage des pompes (P-301)');

  // + Ajouter un essai de validation : daté du jour de l'appareil (L1-AT-94)
  await e.click('#ess-ajout-essai');
  await e.waitForFunction(() => document.querySelectorAll('.ess-essai').length === 2);
  const nv = (await appareil()).campagnes[0].points.find(p => p.id === P4.id).essais[1];
  assert.deepEqual([nv.nom, nv.date], ['Essai 2', await e.evaluate(() => ESSAIS_.jourLocal())]);
  await fileVide();

  // « Protocole | Procédure » : réglage de la campagne, changé depuis n'importe quel point, suivi sur les autres
  await e.click('#ess-onglet-etude');
  await choisir('#ess-p-libelle-protocole', 'Procédure');
  assert.equal(await texte('#ess-libelle-protocole'), 'Procédure — une étape par ligne');
  await fileVide();
  assert.equal((await serveur()).campagnes[0].libelleProtocole, 'Procédure');
  await ouvrir('P001');
  assert.equal(await texte('#ess-libelle-protocole'), 'Procédure — une étape par ligne');
  assert.equal(await e.inputValue('#ess-p-libelle-protocole'), 'Procédure');
  await choisir('#ess-p-libelle-protocole', 'Protocole');
  await fileVide();

  // Catégorie : les suggestions viennent de toutes les campagnes, triées comme la v19 (collectCategories : sort() simple)
  await collegue({ operation: 'creerPoint', campagne: CMP2, titre: 'Pompe de relevage P-1' }, 'op-col-pt2');
  await surAppareil('d.campagnes[1].points.length === 1');
  await collegue({ operation: 'modifier', id: 'pt-col-pt2', champs: { categorie: 'Hydraulique' } }, 'op-col-cat');
  await surAppareil('d.campagnes[1].points[0].categorie === "Hydraulique"');
  await e.click('#ess-onglet-essais');
  await e.click('#ess-onglet-etude');
  assert.deepEqual(await e.$$eval('#ess-categories option', l => l.map(o => o.value)), ['Automatisme', 'Documentation', 'Hydraulique', 'Puissance', 'Supervision', 'Sécurité']);
  assert.equal(await e.getAttribute('#ess-p-categorie', 'list'), 'ess-categories');

  // même champ changé des deux côtés : CONFLIT (« Réappliquer » / « Abandonner »), rien de perdu ; la saisie reste dans son champ
  await e.click('#ess-onglet-essais');
  const P1 = await pt('P001'), T1 = P1.essais[0].criteres[1];
  await e.click(k(T1, 'mesure'));
  await collegue({ operation: 'modifier', id: T1.id, champs: { mesure: '0,4' } }, 'op-col-mes');
  await surAppareil('d.campagnes[0].points[0].essais[0].criteres[1].mesure === "0,4"');
  await e.waitForTimeout(150);
  assert.equal(await e.inputValue(k(T1, 'mesure')), '0,3', 'repeinture différée pendant la saisie');
  await e.keyboard.press('End');
  await e.keyboard.type('5');
  assert.deepEqual((await fileEss()).map(o => o.avant), [{ mesure: '0,3' }], '« avant » : la valeur montrée');
  await e.evaluate(() => document.activeElement.blur());
  await e.waitForFunction(() => AP2.magasin.file().some(o => o.etat === 'conflit'), null, { timeout: 10000 });
  assert.equal((await serveur()).campagnes[0].points[0].essais[0].criteres[1].mesure, '0,4', 'la mesure du collègue n\'est pas écrasée');
  await e.waitForFunction(s => document.querySelector(s).value === '0,35', k(T1, 'mesure'));
  await e.waitForSelector('#statut:has-text("conflit")');
  await e.evaluate(() => AP2.magasin.resoudre(AP2.magasin.file().find(o => o.etat === 'conflit').id, 'reappliquer'));
  await fileVide();
  assert.equal((await serveur()).campagnes[0].points[0].essais[0].criteres[1].mesure, '0,35', 'Réappliquer : la saisie gagne');

  // ⎘ Dupliquer (A2) : sans question, on reste sur l'original ; la copie en fin de liste, brouillon, avis et motif gardés
  const P2 = await ouvrir('P002');
  const n0 = (await serveur()).campagnes[0].points.length;
  await e.click('#ess-dupliquer');
  await e.waitForSelector('.toast:has-text("Copie ajoutée en fin de liste : P009 Sectionneur de porte (copie)")');
  assert.equal(await e.getAttribute('.ess-point', 'data-point'), P2.id, 'on reste sur l\'original');
  await fileVide();
  const copieP = (await serveur()).campagnes[0].points;
  assert.equal(copieP.length, n0 + 1);
  const cp = copieP[n0];
  assert.deepEqual([cp.ref, cp.titre, cp.statut, cp.essais[0].avis, cp.essais[0].motif, cp.essais[0].date, cp.essais[0].operateur],
    ['P009', 'Sectionneur de porte (copie)', 'draft', 'reserve', P2.essais[0].motif, '', '']);

  // ‹ › (ajout X5) : le voisin dans la liste FILTRÉE ; Alt+← / Alt+→ hors d'un champ ; l'onglet est gardé
  await e.click('#ess-retour');
  await e.waitForSelector('.ess-liste');
  await e.click('.ess-puce[data-filtre="todo"]');
  const todo = await e.evaluate(([c, p]) => ESSAIS_.filtrer(AP2.magasin.document('essais', c, p).campagnes[0].points, 'todo').map(x => [x.id, x.ref]), [CODE, PRJ]);
  assert.ok(todo.length >= 2, JSON.stringify(todo));
  await e.click('#ess-carte-' + todo[0][0]);
  await e.waitForSelector('.ess-point[data-point="' + todo[0][0] + '"]');
  assert.deepEqual(await e.$$eval('.ess-voisin', l => l.map(a => a.textContent)), [todo[1][1] + ' ›'], 'premier du filtre : seulement le suivant');
  await e.click('#ess-onglet-essais');
  await e.click('.ess-voisin');
  await e.waitForSelector('.ess-point[data-point="' + todo[1][0] + '"][data-onglet="essais"]');
  assert.ok(e.url().endsWith('/' + todo[1][0] + '/essais'), 'onglet gardé : ' + e.url());
  assert.equal(await e.evaluate(() => window.scrollY), 0);
  await e.keyboard.press('Alt+ArrowLeft');
  await e.waitForSelector('.ess-point[data-point="' + todo[0][0] + '"]');
  await e.click('#ess-p-titre');
  await e.keyboard.press('Alt+ArrowRight');
  await e.waitForTimeout(200);
  assert.equal(await e.getAttribute('.ess-point', 'data-point'), todo[0][0], 'dans un champ, Alt+→ reste au champ');
  await e.evaluate(() => document.activeElement.blur());
  await e.keyboard.press('Alt+ArrowRight');
  await e.waitForSelector('.ess-point[data-point="' + todo[1][0] + '"]');
  // « ← Retour au tableau de bord » : par l'historique (une seule entrée pour toute la visite), filtre gardé
  await e.click('#ess-retour');
  await e.waitForSelector('.ess-liste');
  assert.equal(await e.getAttribute('.ess-puce[aria-pressed=true]', 'data-filtre'), 'todo');
  // retour sur la carte quittée (ajout X6) : centrée et focalisée (v19 : en haut de page)
  await e.waitForFunction(id => document.activeElement && document.activeElement.id === 'ess-carte-' + id, todo[1][0]);
  await e.click('.ess-puce[data-filtre="all"]');
  const der = copieP[n0].id;
  await e.click('#ess-carte-' + der);
  await e.waitForSelector('.ess-point[data-point="' + der + '"]');
  await e.goBack();   // le Retour du téléphone
  await e.waitForFunction(id => document.activeElement && document.activeElement.id === 'ess-carte-' + id, der);
  const vue = await e.evaluate(id => { const r = document.getElementById('ess-carte-' + id).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && scrollY > 0; }, der);
  assert.ok(vue, 'la carte quittée est à l\'écran');

  // 🗑 Supprimer le point : « Supprimer ce point ? », puis le tableau de bord
  await e.click('#ess-carte-' + der);
  await e.waitForSelector('#ess-supprimer-point');
  await e.click('#ess-supprimer-point');
  await question('Supprimer ce point ?', 'OK');
  await e.waitForSelector('.ess-liste');
  await e.waitForSelector('#ess-carte-' + der, { state: 'detached' });
  await fileVide();
  assert.equal((await serveur()).campagnes[0].points.some(p => p.id === der), false);
  // point sans essai : vide v19
  await ouvrir('P008', true);
  assert.equal(await texte('.ess-vide-essais'), 'Aucun essai de validation pour ce point.');
  assert.equal(await texte('#ess-onglet-essais'), '2. Essais de validation');
  await e.close();
}
{
  // rôle lecture : le point se consulte (champs en lecture seule, onglets et ‹ › gardés), ni ⎘ ni 🗑 ni + ni ✕
  const l = await page('terrain', 1280, 'essais');
  await l.waitForSelector('#ess-projet');
  await l.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await l.waitForSelector('.ess-carte');
  await l.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
  await l.waitForSelector('.vue-essais.lecture .ess-carte');
  await l.click('.ess-carte');
  await l.waitForSelector('.ess-point');
  await l.click('#ess-onglet-essais');
  await l.waitForSelector('.ess-essai');
  for (const s of ['#ess-dupliquer', '#ess-supprimer-point', '#ess-ajout-essai', '[data-ajout-critere]', '[data-suppr-essai]', '[data-suppr-critere]', '.ess-depot', '.ess-cam', '.ess-point [data-tranche]'])
    assert.equal(await l.locator(s).count(), 0, 'lecture : ' + s);
  assert.equal(await l.locator('.ess-point :is(input, textarea):not([readonly]), .ess-point select:not([disabled]), .ess-bascule button:not([disabled])').count(), 0, 'champs en lecture seule');
  assert.equal(await l.locator('.ess-voisin').count(), 1);
  await l.click('#ess-onglet-etude');
  await l.waitForSelector('#ess-p-objectif');
  assert.equal(await l.evaluate(() => AP2.magasin.file().length), 0, 'rien n\'est écrit');
  await l.close();
}
{
  // téléphone 390 px : rien ne déborde ; critères en cartes (ajout X2 : mêmes champs, mêmes libellés, même ordre) ; 44 px
  const m = await page('terrain', 390, 'essais');
  await m.waitForSelector('#ess-projet');
  await m.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await m.waitForSelector('.ess-carte');
  await m.click('.ess-carte >> nth=0');
  await m.waitForSelector('.ess-point');
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'étude : rien ne déborde');
  const ecart = await m.evaluate(() => Math.round(document.querySelector('.ess-pt-gestes').getBoundingClientRect().top - document.querySelector('#ess-p-titre').getBoundingClientRect().bottom));
  assert.ok(ecart < 80, 'en-tête du point resserré sous 720 px (titre, badge, puis ⎘ 🗑) : ' + ecart);
  await m.click('#ess-onglet-essais');
  await m.waitForSelector('.ess-crit');
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'essais : rien ne déborde');
  assert.equal(await m.isVisible('.ess-criteres thead'), false);
  const cartes = await m.evaluate(() => [...document.querySelectorAll('.ess-crit')].map(tr => [getComputedStyle(tr).display,
    [...tr.children].filter(td => getComputedStyle(td).display !== 'none').map(td => getComputedStyle(td, '::before').content.replace(/^"|"$/g, '').replace(/^none$/, ''))]));
  assert.deepEqual(cartes, [
    ['grid', ['', 'Critère', 'Type', 'Attendu', 'Tol. ±', 'Mesuré', 'Statut', '']],
    ['grid', ['', 'Critère', 'Type', 'Attendu', 'Tol. ±', 'Unité', 'Mesuré', 'Statut', '']]
  ], 'une carte par critère, libellés des colonnes v19 (unité vide d\'un critère binaire non montrée)');
  const petits = await m.evaluate(() => [...document.querySelectorAll('.ess-point :is(button, select, input, .ess-voisin, .ess-retour, .ess-onglet)')]
    .filter(x => x.getBoundingClientRect().height < 44 || (x.matches('button, .ess-voisin') && x.getBoundingClientRect().width < 44)).map(x => (x.id || x.className) + ' ' + Math.round(x.getBoundingClientRect().height)));
  assert.deepEqual(petits, [], 'cibles de 44 px');
  // la bascule OK / NOK se touche dans la carte
  const B = await m.getAttribute('.ess-crit >> nth=0', 'data-cri');
  await m.click('#ess-k-' + B + '-nok');
  await m.waitForFunction(id => document.getElementById('ess-kstat-' + id).textContent === 'Rejeté', B);
  await m.click('#ess-k-' + B + '-ok');
  await m.waitForFunction(id => document.getElementById('ess-kstat-' + id).textContent === 'Validé', B);
  await shot(m, '27-essais-e3-telephone');
  await m.close();
}

// Essais E4 (v19 renderImageSection E:5854, addImageToTarget E:1948, collage global E:2038, openImageModal E:2072) :
// photos de l'étude et des essais : 📷, zone de dépôt (toucher : plusieurs ; glisser-déposer), Ctrl+V (A7), légende à la
// sortie du champ (Q11), ✕ confirmé, visionneuse, cible disparue (texte v19), hors ligne puis envoi dans
// Affaires/<code>/Essais/Photos/, ⎘ (photos partagées, photos non envoyées nommées : X10), essai supprimé (images
// effacées de l'appareil), compteur 🖼 de la carte, rôle lecture, 390 px
{
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const serveur = () => e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const fileVide = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 15000 });
  const CMP = (await serveur()).campagnes[0].id;
  const pt = async ref => (await serveur()).campagnes[0].points.find(p => p.ref === ref);
  const ouvrir = async (ref, onglet) => {
    const p = await pt(ref);
    await e.evaluate(h => { location.hash = h; }, 'essais/' + CODE + '/' + PRJ + '/' + CMP + '/' + p.id + (onglet ? '/essais' : ''));
    await e.waitForFunction(([id, o]) => document.querySelector('.ess-point[data-point="' + id + '"][data-onglet="' + o + '"]'), [p.id, onglet ? 'essais' : 'etude']);
    return p;
  };
  const cheminDriveE = (id) => e.evaluate(id => { const f = DriveApp.getFileById(id), t = []; for (let d = f.parent; d; d = d.parent) t.unshift(d.nom); return { chemin: t.slice(t.indexOf('Affaires')).join('/'), type: f.type, corbeille: f.corbeille }; }, id);
  const imgs = s => e.locator(s + ' .ess-vign img[src^="data:image/jpeg"]').count();
  const attendreImgs = (s, n) => e.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .ess-vign img[src^="data:image/jpeg"]').length === n, [s, n]);
  const toasts = () => e.$$eval('.toast', l => l.map(t => t.textContent.trim()));
  const coller = (sel, b64, o = {}) => e.evaluate(([sel, b64, o]) => {
    const fichier = nom => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], nom, { type: 'image/png' });
    const cb = new DataTransfer();
    if (o.texte) cb.setData('text/plain', o.texte);
    for (let i = 0; i < (o.n || 1); i++) cb.items.add(fichier('capture' + i + '.png'));
    return !document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: cb, bubbles: true, cancelable: true }));
  }, [sel, b64, o]);
  const question = async (attendu, choix) => {
    await e.waitForSelector('.modale p');
    assert.equal(await e.textContent('.modale p'), attendu);
    await e.click('.modale button:text-is("' + choix + '")');
    await e.waitForSelector('.modale', { state: 'detached' });
  };

  // étude du point P004 : la section v19 dans l'ordre (titre, zone de dépôt, 📷), plus rien de grisé ; ni ☁ Drive ni 🧩 visuel
  const P4 = await ouvrir('P004');
  const ETUDE = '#ess-photos-' + P4.id;
  assert.equal(await e.locator('.ess-point [data-tranche]').count(), 0, 'E4 livrée : rien de grisé dans le point');
  assert.deepEqual(await e.$$eval(ETUDE + ' > *', l => l.map(x => x.textContent.trim())), ['Images / captures d\'écran', 'Choisir une photo du téléphone ou un fichier, glisse-dépose ici, ou Ctrl+V pour coller une capture', '📷 Prendre une photo']);
  assert.equal(await e.locator('.ess-point :text("Google Drive"), .ess-point :text("visuel HTML")').count(), 0, '☁ et 🧩 reportés (absents)');
  const contraste = await e.$eval('#ess-cam-' + P4.id, b => { const s = getComputedStyle(b); return s.color !== s.backgroundColor; });
  assert.ok(contraste, '📷 lisible (texte et fond différents, v19 .btn-cam sombre)');
  // 📷 : un seul fichier, caméra arrière (v19 fileInputCam) ; aucune annonce (v19 : la galerie se repeint, sans message)
  const [cam] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-cam-' + P4.id)]);
  assert.equal(cam.isMultiple(), false);
  assert.equal(await cam.element().getAttribute('capture'), 'environment');
  await cam.setFiles({ name: 'plaque.png', mimeType: 'image/png', buffer: image });
  await attendreImgs(ETUDE, 1);
  await fileVide();
  let p4 = await pt('P004');
  assert.equal(p4.etude.photos.length, 1);
  assert.deepEqual(await cheminDriveE(p4.etude.photos[0].fichier), { chemin: 'Affaires/24-117/Essais/Photos', type: 'image/jpeg', corbeille: false }, 'PNG réduit en JPEG, rangé dans Essais/Photos de l\'affaire');
  assert.equal((await toasts()).filter(t => /photo/i.test(t)).length, 0, 'v19 : aucun message à l\'ajout');
  // zone de dépôt : le toucher choisit plusieurs photos (v19 fileInputImages multiple) ; Entrée aussi (bouton au clavier)
  const [zone] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-depot-' + P4.id)]);
  assert.equal(zone.isMultiple(), true);
  assert.equal(await zone.element().getAttribute('capture'), null);
  await zone.setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: image }, { name: 'b.png', mimeType: 'image/png', buffer: image }]);
  await attendreImgs(ETUDE, 3);
  const [zoneClavier] = await Promise.all([e.waitForEvent('filechooser'), e.focus('#ess-depot-' + P4.id).then(() => e.keyboard.press('Enter'))]);
  assert.equal(zoneClavier.isMultiple(), true);
  await zoneClavier.setFiles([]);
  // glisser-déposer (v19 ondragover : zone en surbrillance ; ondrop : ajoutée)
  const depot = await e.evaluate(([sel, b64]) => {
    const z = document.querySelector(sel), dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'glisse.png', { type: 'image/png' }));
    z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const surligne = z.classList.contains('depot');
    z.dispatchEvent(new DragEvent('dragleave', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const eteinte = !z.classList.contains('depot');
    z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const pris = !z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return { surligne, eteinte, pris, apres: z.classList.contains('depot') };
  }, ['#ess-depot-' + P4.id, IMG64]);
  assert.deepEqual(depot, { surligne: true, eteinte: true, pris: true, apres: false });
  await attendreImgs(ETUDE, 4);
  await fileVide();
  p4 = await pt('P004');
  assert.equal(p4.etude.photos.length, 4);
  assert.ok(p4.etude.photos.every(q => q.fichier), 'toutes dans Drive');
  assert.equal(await e.locator(ETUDE + ' .a-envoyer').count(), 0);

  // Ctrl+V (A7) : onglet 1 → l'étude ; UNE image par collage ; du texte collé dans un champ reste au champ
  assert.equal(await coller('body', IMG64, { n: 2 }), true, 'collage pris');
  await attendreImgs(ETUDE, 5);
  await e.waitForTimeout(300);
  assert.equal(await imgs(ETUDE), 5, 'une seule image par collage');
  assert.equal(await coller('#ess-p-objectif', IMG64, { texte: 'Texte Office' }), false, 'texte (avec son image) collé dans un champ : laissé au champ');
  await e.waitForTimeout(300);
  assert.equal(await imgs(ETUDE), 5);
  await fileVide();
  // onglet 2 → le DERNIER essai
  await e.click('#ess-onglet-essais');
  await e.waitForSelector('.ess-essai');
  const E1 = p4.essais[0].id, E2 = p4.essais[1].id;
  assert.equal(await coller('body', IMG64), true);
  await attendreImgs('#ess-photos-' + E2, 1);
  assert.equal(await e.locator('#ess-photos-' + E1 + ' .ess-vign').count(), 0, 'le dernier essai, pas le premier');
  await fileVide();
  // point sans essai, onglet 2 : message v19, rien d'ajouté
  const P8 = await ouvrir('P008', true);
  assert.equal(await coller('body', IMG64), true);
  await question('Crée d\'abord un essai de validation avant de coller une image.', 'OK');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  // tableau de bord : collage laissé au navigateur, rien d'ajouté
  await e.click('#ess-retour');
  await e.waitForSelector('.ess-liste');
  assert.equal(await coller('body', IMG64), false, 'tableau de bord : rien');
  await e.waitForTimeout(300);
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  // compteur « 🖼 N » de la carte (étude et essais)
  assert.equal(await e.textContent('#ess-carte-' + P4.id + ' [title="Images"]'), '🖼 6');

  // légende (« Légende… ») : écrite en quittant le champ (Q11), une seule op ; puis en quittant la page, et onglet fermé
  await ouvrir('P004');
  const ids = (await pt('P004')).etude.photos.map(q => q.id);
  assert.deepEqual(await e.$$eval(ETUDE + ' .ess-vcap', l => l.map(x => x.placeholder)), Array(5).fill('Légende…'));
  await e.fill('#ess-cap-' + ids[0], 'Plaque signalétique TE-01');
  await e.waitForTimeout(300);
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0, 'rien n\'est écrit pendant la frappe');
  await e.press('#ess-cap-' + ids[0], 'Tab');
  await e.waitForFunction(([c, p, id]) => Essais_.lire({ code: c, projet: p }).campagnes[0].points.some(x => (x.etude.photos || []).some(q => q.id === id && q.legende === 'Plaque signalétique TE-01')), [CODE, PRJ, ids[0]]);
  assert.equal(await e.inputValue('#ess-cap-' + ids[0]), 'Plaque signalétique TE-01');
  await e.fill('#ess-cap-' + ids[1], 'Bornier X12');
  await e.evaluate(() => { location.hash = 'cockpit'; });
  await e.waitForFunction(([c, p, id]) => Essais_.lire({ code: c, projet: p }).campagnes[0].points.some(x => (x.etude.photos || []).some(q => q.id === id && q.legende === 'Bornier X12')), [CODE, PRJ, ids[1]]);
  await e.goBack();
  await e.waitForSelector(ETUDE + ' .ess-vign');
  await e.fill('#ess-cap-' + ids[2], 'Câblage repris');
  await e.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await e.waitForFunction(([c, p, id]) => Essais_.lire({ code: c, projet: p }).campagnes[0].points.some(x => (x.etude.photos || []).some(q => q.id === id && q.legende === 'Câblage repris')), [CODE, PRJ, ids[2]]);
  await e.evaluate(() => document.activeElement.blur());
  await fileVide();
  // visionneuse (v19 openImageModal : l'image seule) : Échap, un toucher, ou Fermer
  await e.click('.ess-vign[data-photo="' + ids[0] + '"] .ess-vthumb');
  await e.waitForSelector('.visionneuse img[src^="data:image/jpeg"]');
  assert.equal(await e.locator('.visionneuse .vis-legende').count(), 0, 'sans légende (v19)');
  await e.keyboard.press('Escape');
  assert.equal(await e.locator('.visionneuse').count(), 0);
  await e.click('.ess-vign[data-photo="' + ids[0] + '"] .ess-vthumb');
  await e.click('.visionneuse img');
  assert.equal(await e.locator('.visionneuse').count(), 0);
  await e.click('.ess-vign[data-photo="' + ids[0] + '"] .ess-vthumb');
  await e.click('.visionneuse button[aria-label="Fermer"]');
  assert.equal(await e.locator('.visionneuse').count(), 0);
  // ✕ : « Supprimer cette image ? » (v19 confirm) ; Annuler ne change rien ; Supprimer → fichier à la corbeille de Drive
  const retire = (await pt('P004')).etude.photos[4];
  await e.click('.ess-vign[data-photo="' + retire.id + '"] .ess-vdel');
  assert.equal(await e.textContent('.modale header'), 'Supprimer l\'image');
  assert.equal(await e.textContent('.modale .corps p >> nth=0'), 'Supprimer cette image ?');
  await e.click('.modale button:text-is("Annuler")');
  assert.equal(await e.locator(ETUDE + ' .ess-vign').count(), 5);
  await e.click('.ess-vign[data-photo="' + retire.id + '"] .ess-vdel');
  await e.click('.modale button:text-is("Supprimer")');
  await e.waitForFunction(s => document.querySelectorAll(s + ' .ess-vign').length === 4, ETUDE);
  await fileVide();
  assert.equal((await pt('P004')).etude.photos.length, 4);
  assert.equal((await cheminDriveE(retire.fichier)).corbeille, true, 'fichier à la corbeille');

  // cible disparue pendant l'ajout (v19 alerteNonRattachee_) : un collègue supprime l'essai pendant que le sélecteur est ouvert
  await e.click('#ess-onglet-essais');
  await e.waitForSelector('#ess-cam-' + E1);
  const [camE1] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-cam-' + E1)]);
  await e.evaluate(([c, p, id]) => {
    Essais_.appliquer({ code: c, projet: p, rev: Essais_.lire({ code: c, projet: p }).rev, op: 'op-collegue-suppr-e1', operation: 'supprimerEssai', id }, { email: 'collegue@exemple.fr' });
    return AP2.magasin.forcer();
  }, [CODE, PRJ, E1]);
  await e.waitForSelector('#ess-essai-' + E1, { state: 'detached' });
  await camE1.setFiles({ name: 'tard.png', mimeType: 'image/png', buffer: image });
  await question('Photo non rattachée : le point ou l\'essai visé n\'existe plus (supprimé ou remplacé pendant l\'ajout). Elle n\'a pas été ajoutée ; reprends-la sur le bon point.', 'OK');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0, 'rien en file');
  assert.equal(await e.evaluate(() => AP2.photos.enAttente().then(l => l.length)), 0, 'image oubliée sur l\'appareil');

  // hors ligne : rangée sur l'appareil (« à envoyer », image de l'appareil), envoyée au retour du réseau au bon chemin
  await e.evaluate(() => window.AP2_DEMO.reseau(true));
  const E2S = '#ess-photos-' + E2;
  const [camE2] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-cam-' + E2)]);
  await camE2.setFiles({ name: 'hl.png', mimeType: 'image/png', buffer: image });
  await e.waitForSelector(E2S + ' .ess-vign:has-text("à envoyer") img[src^="data:image/jpeg"]');
  assert.deepEqual(await e.evaluate(() => AP2.magasin.file().map(o => [o.d, o.a, o.x.id])), [['essais', 'envoyerPhoto', E2]]);
  // hors ligne toujours : une photo de l'étude pas encore envoyée, puis ⎘ Dupliquer (Q7, X10)
  await e.click('#ess-onglet-etude');
  await e.waitForSelector('#ess-cam-' + P4.id);
  const [camP] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-cam-' + P4.id)]);
  await camP.setFiles({ name: 'pas-partie.png', mimeType: 'image/png', buffer: image });
  await e.waitForSelector(ETUDE + ' .ess-vign:has-text("à envoyer") img[src^="data:image/jpeg"]');
  await shot(e, '28-essais-e4-photos-hors-ligne');
  const n0 = (await serveur()).campagnes[0].points.length;
  await e.click('#ess-dupliquer');
  await e.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent.trim() === '1 photo(s) pas encore envoyée(s) n’ont pas été copiée(s) : reprends-les sur la copie après l’envoi.'));
  assert.ok((await toasts()).some(t => /^Copie ajoutée en fin de liste : P\d+ Séquence de démarrage des pompes \(copie\)$/.test(t)));
  assert.equal(await e.getAttribute('.ess-point', 'data-point'), P4.id, 'on reste sur l\'original');
  // la copie, ouverte hors ligne : ses photos partagées s'affichent avec l'image de l'appareil de la photo d'origine
  const copieApp = await e.evaluate(([c, p]) => { const d = AP2.magasin.document('essais', c, p); return d.campagnes[0].points[d.campagnes[0].points.length - 1]; }, [CODE, PRJ]);
  assert.deepEqual(copieApp.etude.photos.map(q => q.origine), ids.slice(0, 4), 'les 4 photos envoyées, partagées ; pas celle hors ligne');
  await e.evaluate(h => { location.hash = h; }, 'essais/' + CODE + '/' + PRJ + '/' + CMP + '/' + copieApp.id);
  await e.waitForSelector('.ess-point[data-point="' + copieApp.id + '"]');
  await attendreImgs('#ess-photos-' + copieApp.id, 4);
  assert.equal(await e.locator('#ess-photos-' + copieApp.id + ' .a-envoyer').count(), 0, 'même fichier Drive : rien à envoyer');
  // retour du réseau : tout part ; au serveur, la copie cite les mêmes fichiers (aucun fichier copié)
  await e.evaluate(() => window.AP2_DEMO.reseau(false));
  await fileVide();
  const s = await serveur(), pts = s.campagnes[0].points, copie = pts[pts.length - 1];
  assert.equal(pts.length, n0 + 1);
  assert.equal(copie.id, copieApp.id);
  p4 = pts.find(q => q.id === P4.id);
  assert.deepEqual(copie.etude.photos.map(q => [q.origine, q.fichier]), p4.etude.photos.slice(0, 4).map(q => [q.id, q.fichier]), 'mêmes fichiers Drive');
  assert.equal(p4.etude.photos.length, 5, 'la photo hors ligne est arrivée sur l\'original');
  const e2 = p4.essais.find(v => v.id === E2);
  assert.equal(e2.photos.length, 2);
  assert.equal((await cheminDriveE(e2.photos[1].fichier)).chemin, 'Affaires/24-117/Essais/Photos');
  // essai supprimé : ses images quittent l'appareil une fois la suppression acceptée
  const idsE2 = e2.photos.map(q => q.id);
  assert.deepEqual(await e.evaluate(l => Promise.all(l.map(id => AP2.photos.local(id).then(r => !!r))), idsE2), [true, true]);
  await ouvrir('P004', true);
  await e.waitForFunction(s => !document.querySelector(s + ' .a-envoyer') && document.querySelectorAll(s + ' .ess-vign').length === 2, E2S);
  await e.click('[data-suppr-essai="' + E2 + '"]');
  await question('Supprimer cet essai ?', 'OK');
  await fileVide();
  await e.waitForFunction(l => Promise.all(l.map(id => AP2.photos.local(id))).then(r => r.every(x => !x)), idsE2);
  assert.equal((await cheminDriveE(e2.photos[0].fichier)).corbeille, true);

  // rôle lecture : vignettes, légendes en texte, visionneuse ; ni zone, ni 📷, ni légende modifiable, ni ✕, ni collage
  await ouvrir('P004');
  await e.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
  await e.waitForSelector('.vue-essais.lecture ' + ETUDE + ' .ess-vign img[src^="data:image/jpeg"]');
  assert.equal(await e.locator(ETUDE + ' .ess-vign').count(), 5);
  assert.equal(await e.locator('.ess-point :is(.ess-depot, .ess-cam, .ess-vdel, input[data-legende])').count(), 0);
  assert.deepEqual(await e.$$eval(ETUDE + ' figcaption', l => l.map(x => x.textContent)), ['Plaque signalétique TE-01', 'Bornier X12', 'Câblage repris']);
  assert.equal(await coller('body', IMG64), false, 'lecture : aucun collage');
  await e.click(ETUDE + ' .ess-vign >> nth=0 >> .ess-vthumb');
  await e.waitForSelector('.visionneuse img[src^="data:image/jpeg"]');
  await e.click('.visionneuse');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  await e.close();
}
{
  // téléphone 390 px : deux vignettes par ligne, ✕ et légende de 44 px, rien ne déborde
  const m = await page('terrain', 390, 'essais');
  await m.waitForSelector('#ess-projet');
  await m.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await m.waitForSelector('.ess-carte');
  await m.click('.ess-carte >> nth=0');
  await m.waitForSelector('.ess-point');
  const idP = await m.getAttribute('.ess-point', 'data-point');
  const [ch] = await Promise.all([m.waitForEvent('filechooser'), m.click('#ess-depot-' + idP)]);
  await ch.setFiles([1, 2, 3].map(i => ({ name: i + '.png', mimeType: 'image/png', buffer: image })));
  await m.waitForFunction(() => document.querySelectorAll('.ess-vign img[src^="data:image/jpeg"]').length === 3);
  await m.waitForFunction(() => !AP2.magasin.file().length);
  const g = await m.$$eval('.ess-vign', l => l.map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.left)]; }));
  assert.ok(g[0][0] === g[1][0] && g[2][0] > g[0][0] && g[0][1] < g[1][1], 'deux vignettes par ligne : ' + JSON.stringify(g));
  const tailles = await m.$$eval('.ess-vign .ess-vdel, .ess-vign .ess-vcap, .ess-cam', l => l.map(x => { const r = x.getBoundingClientRect(); return Math.min(r.height, x.matches('.ess-vdel') ? r.width : 99); }));
  assert.ok(tailles.every(t => t >= 44), 'cibles de 44 px : ' + tailles);
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'rien ne déborde');
  await m.evaluate(s => document.querySelector(s).scrollIntoView(), '.ess-photos');
  await shot(m, '29-essais-e4-telephone');
  await m.close();
}
{
  // Réparation ES-E4 : une image collée (Ctrl+V, image seule) ou déposée pendant que le curseur est dans un champ du point
  // paraît tout de suite dans la galerie (v19 addImageToTarget puis render()), sans quitter le champ : focus, valeur et
  // curseur gardés ; la repeinture complète attend toujours la sortie du champ (repeindreSiLibre_)
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const s0 = await e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const CMP = s0.campagnes[0].id, P = s0.campagnes[0].points.find(q => q.ref === 'P004'), V1 = P.essais[0].id;
  const ETU = '#ess-photos-' + P.id, ESS = '#ess-photos-' + V1;
  const n0 = (P.etude.photos || []).length;
  await e.evaluate(h => { location.hash = h; }, 'essais/' + CODE + '/' + PRJ + '/' + CMP + '/' + P.id);
  await e.waitForSelector('#ess-p-objectif');
  const imgsE = sel => e.locator(sel + ' .ess-vign img[src^="data:image/jpeg"]').count();
  const collerIci = b64 => e.evaluate(b64 => {
    const cb = new DataTransfer();
    cb.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'capture.png', { type: 'image/png' }));
    return !document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: cb, bubbles: true, cancelable: true }));
  }, b64);
  const focus = () => e.evaluate(() => { const a = document.activeElement; return [a.id, a.value, a.selectionStart]; });
  // (1) curseur dans Objectif : collage d'une capture seule
  const obj0 = await e.inputValue('#ess-p-objectif');
  await e.click('#ess-p-objectif');
  await e.keyboard.press('End');
  await e.keyboard.type(' abc');
  assert.equal(await collerIci(IMG64), true, 'collage pris dans le champ');
  await e.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .ess-vign img[src^="data:image/jpeg"]').length === n, [ETU, n0 + 1], { timeout: 5000 });
  assert.deepEqual(await focus(), ['ess-p-objectif', obj0 + ' abc', (obj0 + ' abc').length], 'le champ garde focus, valeur et curseur');
  await e.keyboard.type('d');
  assert.equal(await e.inputValue('#ess-p-objectif'), obj0 + ' abcd', 'la frappe continue');
  // (2) curseur dans la légende de cette photo : un nouveau collage ajoute une 2e vignette, la légende garde sa frappe
  const idNeuf = await e.getAttribute(ETU + ' .ess-vign >> nth=' + n0, 'data-photo');
  // serveur lent (1,5 s) : l'Objectif quitté part, la repeinture attendue suit son retour, pendant la frappe de la légende
  await e.evaluate(() => {
    const run = () => { let ok, ko; const b = { withSuccessHandler: f => { ok = f; return b; }, withFailureHandler: f => { ko = f; return b; },
      rpc: r => setTimeout(() => { try { ok(window.AP2_FAUX_SERVEUR(JSON.parse(JSON.stringify(r)))); } catch (x) { ko(x); } }, 1500) }; return b; };
    window.google = { script: { get run() { return run(); } } };
  });
  await e.click('#ess-cap-' + idNeuf);
  await e.keyboard.type('Armoire');
  await e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 15000 });
  await e.waitForTimeout(200);
  await e.evaluate(() => { delete window.google; });
  assert.deepEqual(await focus(), ['ess-cap-' + idNeuf, 'Armoire', 7], 'repeinte pendant la frappe : la légende garde sa frappe, son focus et son curseur');
  assert.equal(await collerIci(IMG64), true);
  await e.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .ess-vign img[src^="data:image/jpeg"]').length === n, [ETU, n0 + 2], { timeout: 5000 });
  assert.deepEqual(await focus(), ['ess-cap-' + idNeuf, 'Armoire', 7], 'la légende garde focus, valeur et curseur');
  await e.keyboard.press('Tab');
  await e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 15000 });
  let pt = (await e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ])).campagnes[0].points.find(q => q.id === P.id);
  assert.equal(pt.etude.photos.length, n0 + 2, 'deux photos, pas de doublon');
  assert.equal(pt.etude.objectif, obj0 + ' abcd');
  assert.equal(pt.etude.photos.find(q => q.id === idNeuf).legende, 'Armoire');
  assert.equal(await imgsE(ETU), n0 + 2);
  // (3) onglet des essais, curseur dans l'Objectif d'un essai : dépôt d'une image sur la zone de cet essai
  await e.click('#ess-onglet-essais');
  await e.waitForSelector('#ess-v-' + V1 + '-objectif');
  const m0 = await imgsE(ESS);
  await e.click('#ess-v-' + V1 + '-objectif');
  await e.keyboard.type('Z');
  const vObj = await e.inputValue('#ess-v-' + V1 + '-objectif');
  const pris = await e.evaluate(([sel, b64]) => {
    const z = document.querySelector(sel), dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'glisse.png', { type: 'image/png' }));
    z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return !z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, ['#ess-depot-' + V1, IMG64]);
  assert.equal(pris, true);
  await e.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .ess-vign img[src^="data:image/jpeg"]').length === n, [ESS, m0 + 1], { timeout: 5000 });
  assert.deepEqual(await focus(), ['ess-v-' + V1 + '-objectif', vObj, vObj.length], 'dépôt : le champ de l\'essai garde focus, valeur et curseur');
  await e.keyboard.press('Tab');
  await e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 15000 });
  pt = (await e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ])).campagnes[0].points.find(q => q.id === P.id);
  assert.equal(pt.essais[0].photos.length, m0 + 1);
  assert.equal(await e.locator(ESS + ' .ess-vign').count(), m0 + 1, 'après la sortie du champ : aucune vignette en double');
  await e.close();
}

// Essais E5 (v19 renderActionPlan E:2780, exportActionPlan, punchListHtml_ E:5947 ; plan § 3.8 et § 3.12) : plan d'actions
// (case, description qui grandit, 🗑 confirmé, Responsable, Échéance, notes « ↳ » et ✕ sans question, + Ajouter vide sans
// effet : A9), ⬇ Export JSON (format v19, le volet ne bouge pas), ↗ Envoyer au Suivi chantier (X4), ⚠ Punch list imprimée
// et jamais déposée, Cockpit « Sous réserve » (↗ vers le point : X3), 💤 avec l'activité Essais (A18), aperçu de Ma journée
{
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const CMP = await e.inputValue('#ess-campagne');
  const synchro = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  const serveur = () => e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }).campagnes[0], [CODE, PRJ]);
  const actions = async () => (await serveur()).actions;
  const PLAN = 'details[data-volet="plan"]';
  const meta = () => e.textContent(PLAN + ' > summary .ess-volet-meta');
  const nActs = () => e.locator(PLAN + ' .ess-act').count();
  // volet replié au départ : ⬇ ne l'ouvre pas (v19 preventDefault) et télécharge le plan au format v19
  assert.equal(await e.getAttribute(PLAN, 'open'), null);
  // le jour que l'écran calcule (ESSAIS_.jourParis) : entre minuit et 1 h (heure de Paris), le faux Utilities.formatDate de la
  // démo, sans fuseau, donnait encore la veille
  const jour = await e.evaluate(() => ESSAIS_.jourParis());
  let [tele] = await Promise.all([e.waitForEvent('download'), e.click('#ess-export')]);
  assert.equal(tele.suggestedFilename(), 'plan-actions-FAT-armoire-TE-01-' + jour + '.json');
  const exporte = JSON.parse((await import('node:fs')).readFileSync(await tele.path(), 'utf8'));
  assert.deepEqual(Object.keys(exporte), ['items', 'projects', 'crCounters', 'crLabels', 'activeProject']);
  assert.deepEqual([exporte.projects, exporte.activeProject, exporte.crCounters, exporte.crLabels], [['TRAITEMENT EAUX'], 'TRAITEMENT EAUX', { 'TRAITEMENT EAUX': 0 }, {}]);
  assert.deepEqual(exporte.items.map(x => [x.type, x.project, x.description, x.responsible, x.status, !!x.completedAt]), [
    ['action', 'TRAITEMENT EAUX', 'Poser l\'étiquette de repérage du sectionneur de porte', 'Thomas', 'todo', false],
    ['action', 'TRAITEMENT EAUX', 'Reprendre l\'isolement du départ M-12 et refaire la mesure', 'Damien', 'todo', false],
    ['action', 'TRAITEMENT EAUX', 'Envoyer la liste des alarmes à l\'exploitant', 'Damien', 'done', true]]);
  assert.equal(await e.getAttribute(PLAN, 'open'), null, '⬇ ne déplie pas le volet');
  await e.click(PLAN + ' > summary', { position: { x: 12, y: 12 } });
  await e.waitForSelector(PLAN + '[open] .ess-act');
  [tele] = await Promise.all([e.waitForEvent('download'), e.click('#ess-export')]);
  assert.equal(await e.getAttribute(PLAN, 'open'), '', '⬇ ne replie pas le volet');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0, '⬇ n\'écrit rien');
  // contenu du volet (v19) : case, description, 🗑, Responsable, Échéance, champ de note ; ligne d'ajout
  assert.equal(await meta(), '1/3 terminé');
  const A = (await actions()).map(x => x.id);
  assert.deepEqual(await e.$$eval(PLAN + ' .ess-act', l => l.map(x => [x.classList.contains('fait'), x.querySelector('.ess-act-case').getAttribute('aria-pressed'), x.querySelector('.ess-act-case').title,
    x.querySelector('.ess-act-desc').value, x.querySelector('.ess-act-resp').value, [...x.querySelectorAll('.ess-act-meta label')].map(y => y.textContent).join('|'), x.querySelector('[data-note-ajout]').placeholder])), [
    [false, 'false', 'Marquer terminé', 'Poser l\'étiquette de repérage du sectionneur de porte', 'Thomas', 'Responsable|Échéance', 'Ajouter une note — Entrée pour valider'],
    [false, 'false', 'Marquer terminé', 'Reprendre l\'isolement du départ M-12 et refaire la mesure', 'Damien', 'Responsable|Échéance', 'Ajouter une note — Entrée pour valider'],
    [true, 'true', 'Marquer à faire', 'Envoyer la liste des alarmes à l\'exploitant', 'Damien', 'Responsable|Échéance', 'Ajouter une note — Entrée pour valider']]);
  assert.equal(await e.getAttribute('#ess-plan-ajout', 'placeholder'), 'Nouvelle action — Entrée pour ajouter');
  assert.equal(await e.textContent('#ess-plan-ajouter'), '+ Ajouter');
  // A9 : « + Ajouter » ou Entrée sur un champ vide (ou d'espaces) ne fait rien
  await e.click('#ess-plan-ajouter');
  await e.fill('#ess-plan-ajout', '   ');
  await e.press('#ess-plan-ajout', 'Enter');
  await e.waitForTimeout(200);
  assert.equal(await nActs(), 3, 'A9 : rien d\'ajouté');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0, 'A9 : rien d\'écrit');
  // Entrée, puis « + Ajouter » : deux actions de plus, en bas, le champ vidé
  await e.fill('#ess-plan-ajout', 'Contrôler les serrages du bornier X1');
  await e.press('#ess-plan-ajout', 'Enter');
  await e.waitForFunction(s => document.querySelectorAll(s + ' .ess-act').length === 4, PLAN);
  assert.equal(await e.inputValue('#ess-plan-ajout'), '');
  await e.fill('#ess-plan-ajout', 'Photographier la plaque signalétique');
  await e.click('#ess-plan-ajouter');
  await e.waitForFunction(s => document.querySelectorAll(s + ' .ess-act').length === 5, PLAN);
  assert.equal(await meta(), '1/5 terminé');
  await synchro();
  let acts = await actions();
  assert.deepEqual(acts.map(x => [x.description, x.statut]).slice(3), [['Contrôler les serrages du bornier X1', 'a-faire'], ['Photographier la plaque signalétique', 'a-faire']]);
  const N4 = acts[3].id, N5 = acts[4].id;
  // case : « fait » pose la date de fin (v19 completedAt), recochée « à faire » l'efface
  await e.click('[data-act-case="' + N4 + '"]');
  await e.waitForSelector('#ess-act-' + N4 + '.fait');
  assert.equal(await meta(), '2/5 terminés');
  await synchro();
  let a4 = (await actions()).find(x => x.id === N4);
  assert.equal(a4.statut, 'fait');
  assert.match(a4.termineLe, /^\d{4}-\d\d-\d\dT/);
  await e.click('[data-act-case="' + N4 + '"]');
  await e.waitForSelector('#ess-act-' + N4 + ':not(.fait)');
  await synchro();
  a4 = (await actions()).find(x => x.id === N4);
  assert.deepEqual([a4.statut, a4.termineLe], ['a-faire', null]);
  // serveur lent (ordre d'Apps Script) : la case bascule dès l'appui (v19 updateActionItem puis render()), un 2e appui
  // pendant l'aller-retour la remet « à faire » ; ni l'écran ni le serveur ne restent à « fait »
  await e.evaluate(() => {
    const brut = window.__rpcAvantPlanLent = AP2.rpcBrut;
    AP2.rpcBrut = (d, a, x, ms) => brut(d, a, x, ms).then(r => new Promise(ok => setTimeout(() => ok(r), a === 'appliquer' ? 1200 : 0)));
  });
  await e.click('[data-act-case="' + N4 + '"]');
  assert.deepEqual(await e.$eval('[data-act-case="' + N4 + '"]', b => [b.getAttribute('aria-pressed'), b.title, b.classList.contains('coche'), b.closest('.ess-act').classList.contains('fait')]),
    ['true', 'Marquer à faire', true, true], 'la case bascule tout de suite');
  assert.equal(await meta(), '2/5 terminés', 'méta tout de suite');
  await e.waitForTimeout(300);
  await e.click('[data-act-case="' + N4 + '"]');
  assert.deepEqual(await e.$eval('[data-act-case="' + N4 + '"]', b => [b.getAttribute('aria-pressed'), b.title]), ['false', 'Marquer terminé'], '2e appui : remise à faire tout de suite');
  assert.equal(await meta(), '1/5 terminé');
  await synchro();
  await e.waitForTimeout(300);
  a4 = (await actions()).find(x => x.id === N4);
  assert.deepEqual([a4.statut, a4.termineLe], ['a-faire', null], 'deux appuis : à faire sur le serveur');
  assert.deepEqual([await e.getAttribute('[data-act-case="' + N4 + '"]', 'aria-pressed'), await meta()], ['false', '1/5 terminé'], 'deux appuis : à faire à l\'écran');
  await e.evaluate(() => { AP2.rpcBrut = window.__rpcAvantPlanLent; });
  // description : la zone grandit avec son texte ; saisie retenue (une seule op coalescée), partie à la sortie du champ
  const D = '#ess-a-' + N4 + '-description';
  const h0 = await e.$eval(D, t => t.offsetHeight);
  await e.click(D);
  await e.keyboard.press('End');
  await e.keyboard.type(' : bornes 1 à 24, puis consigner le résultat dans le dossier de l\'armoire et prévenir le client avant la livraison');
  await e.keyboard.press('Shift+Enter');
  await e.keyboard.type('Deuxième ligne');
  const tx = await e.$eval(D, t => [t.offsetHeight, t.scrollHeight <= t.clientHeight + 1]);
  assert.ok(tx[0] > h0 && tx[1], 'la description grandit sans barre de défilement : ' + JSON.stringify([h0, tx]));
  assert.ok((await e.evaluate(() => AP2.magasin.file().length)) <= 1, 'saisie coalescée');
  await e.fill('#ess-a-' + N4 + '-responsable', 'Thomas');
  await e.fill('#ess-a-' + N4 + '-echeance', '2026-12-04');
  await e.press('#ess-a-' + N4 + '-echeance', 'Tab');
  await synchro();
  a4 = (await actions()).find(x => x.id === N4);
  assert.deepEqual([a4.description, a4.responsable, a4.echeance], ['Contrôler les serrages du bornier X1 : bornes 1 à 24, puis consigner le résultat dans le dossier de l\'armoire et prévenir le client avant la livraison\nDeuxième ligne', 'Thomas', '2026-12-04']);
  // notes : Entrée ajoute « ↳ … », une note vide n'est rien (A9), ✕ supprime sans question (v19 deleteActionNote)
  const NOTE = '#ess-a-' + N4 + '-note';
  await e.press(NOTE, 'Enter');
  await e.fill(NOTE, 'Clé dynamométrique étalonnée');
  await e.press(NOTE, 'Enter');
  await e.waitForSelector('#ess-act-' + N4 + ' .ess-act-note');
  await e.fill(NOTE, 'Prévoir 2 h');
  await e.press(NOTE, 'Enter');
  await e.waitForFunction(id => document.querySelectorAll('#ess-act-' + id + ' .ess-act-note').length === 2, N4);
  assert.deepEqual(await e.$$eval('#ess-act-' + N4 + ' .ess-act-note span', l => l.map(x => x.textContent)), ['↳ Clé dynamométrique étalonnée', '↳ Prévoir 2 h']);
  await e.click('#ess-act-' + N4 + ' .ess-act-note-suppr >> nth=0');
  await e.waitForFunction(id => document.querySelectorAll('#ess-act-' + id + ' .ess-act-note').length === 1, N4);
  assert.equal(await e.locator('.modale').count(), 0, '✕ d\'une note : aucune question');
  await synchro();
  assert.deepEqual((await actions()).find(x => x.id === N4).notes.map(n => n.texte), ['Prévoir 2 h']);
  // 🗑 : confirmé (Annuler garde l'action, OK la supprime)
  await e.click('[data-act-suppr="' + N5 + '"]');
  await e.waitForSelector('.modale p:text-is("Supprimer cette action ?")');
  await e.click('.modale button:text-is("Annuler")');
  await e.waitForSelector('.modale', { state: 'detached' });
  assert.equal(await nActs(), 5);
  await e.click('[data-act-suppr="' + N5 + '"]');
  await e.click('.modale button:text-is("OK")');
  await e.waitForFunction(s => document.querySelectorAll(s + ' .ess-act').length === 4, PLAN);
  await synchro();
  assert.deepEqual((await actions()).map(x => x.id), [...A, N4]);
  await shot(e, '30-essais-e5-plan');
  // ↗ Envoyer au Suivi chantier (X4) : même chemin que l'import d'un fichier ; une action déjà envoyée n'est pas doublée
  const suivi = () => e.evaluate(([c, p]) => Chantier_.lire({ code: c, projet: p }).actions, [CODE, PRJ]);
  const nSuivi = (await suivi()).length;
  await e.click('#ess-envoyer');
  await e.waitForSelector('.toast:has-text("4 action(s) envoyée(s) au Suivi chantier")');
  await synchro();
  let s1 = await suivi();
  assert.equal(s1.length, nSuivi + 4);
  assert.deepEqual(s1.filter(x => x.importDe).map(x => [x.texte.split('\n')[0], x.responsable, x.statut, x.importDe]), [
    ['Poser l\'étiquette de repérage du sectionneur de porte', 'Thomas', 'a-faire', A[0]],
    ['Reprendre l\'isolement du départ M-12 et refaire la mesure', 'Damien', 'a-faire', A[1]],
    ['Envoyer la liste des alarmes à l\'exploitant', 'Damien', 'termine', A[2]],
    ['Contrôler les serrages du bornier X1 : bornes 1 à 24, puis consigner le résultat dans le dossier de l\'armoire et prévenir le client avant la livraison', 'Thomas', 'a-faire', N4]]);
  assert.equal(s1.find(x => x.importDe === N4).echeance, '2026-12-04');
  await e.fill('#ess-plan-ajout', 'Remettre le dossier au client');
  await e.press('#ess-plan-ajout', 'Enter');
  await e.waitForFunction(s => document.querySelectorAll(s + ' .ess-act').length === 5, PLAN);
  await synchro();
  await e.click('#ess-envoyer');
  await e.waitForSelector('.toast:has-text("1 action(s) envoyée(s) au Suivi chantier")');
  await synchro();
  assert.equal((await suivi()).length, nSuivi + 5, 'un second envoi ne double rien');
  // les actions arrivent dans le Suivi chantier du projet
  await e.evaluate(([c, p]) => { location.hash = '#chantier/' + c + '/' + p + '/suivi'; }, [CODE, PRJ]);
  await e.waitForSelector('.carte-action:has-text("Remettre le dossier au client")');
  await e.waitForSelector('.carte-action:has-text("Poser l\'étiquette de repérage du sectionneur de porte")');
  await e.goBack();
  await e.waitForSelector('.ess-carte');
  // ⚠ Punch list : imprimée par le cadre caché (interceptée ici), jamais déposée dans le Drive ; refus → message v19
  const fichiersDrive = () => e.evaluate(() => { let n = 0; const voir = d => { n += d.f.filter(f => !f.corbeille).length; d.d.forEach(voir); }; voir(DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('AP2_RACINE_ID'))); return n; });
  const nDrive = await fichiersDrive();
  await e.evaluate(() => { window.__imprimes = []; AP2.chantierUI.imprimerPuis = h => { window.__imprimes.push(h); return Promise.resolve(); }; });
  await e.click('#ess-plus');
  await e.click('#ess-punch');
  await e.waitForFunction(() => window.__imprimes.length === 1);
  assert.equal(await e.isVisible('#ess-plus-menu'), false, 'le menu se ferme');
  const punch = await e.evaluate(() => { const d = new DOMParser().parseFromString(window.__imprimes[0], 'text/html'), t = x => x.textContent.replace(/\s+/g, ' ').trim();
    return { titre: t(d.querySelector('title')), h1: t(d.querySelector('h1')), bilan: t(d.querySelector('.pl-bilan')), h2: [...d.querySelectorAll('h2')].map(t), scripts: d.querySelectorAll('script').length, pied: t(d.querySelector('.pl-pied')) }; });
  assert.deepEqual(punch.h2, ['Points rejetés (1)', 'Points sous réserve (1)', 'Observations (1)', 'Actions ouvertes du plan d’actions (4)']);
  assert.equal(punch.titre, 'Punch list — FAT armoire TE-01');
  assert.match(punch.bilan, /^8 points : 1 rejeté · 1 sous réserve · 1 observation · 4 pas encore tranchés \(P004, P006, P007, P008\) · 4 actions ouvertes\.$/);
  assert.equal(punch.scripts, 0);
  assert.match(punch.pied, /^FAT armoire TE-01 — punch list éditée le \d\d\/\d\d\/\d{4} à \d\d:\d\d\. Le détail des essais est dans le dossier complet\.$/);
  await e.waitForTimeout(300);
  assert.equal(await fichiersDrive(), nDrive, 'punch list : rien de déposé');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0, 'punch list : rien d\'écrit');
  await e.evaluate(() => { AP2.chantierUI.imprimerPuis = () => Promise.reject(new Error('Impression refusée par le navigateur.')); });
  await e.click('#ess-plus');
  await e.click('#ess-punch');
  await e.waitForSelector('.toast:has-text("Impression refusée par le navigateur.")');
  // campagne sans action : « Aucune action pour l'instant. », ni ⬇ ni ↗
  await e.selectOption('#ess-campagne', { label: 'SAT poste de relevage' });
  await e.waitForSelector('.ess-vide');
  if (!(await e.getAttribute(PLAN, 'open') === '')) await e.click(PLAN + ' > summary', { position: { x: 12, y: 12 } });
  await e.waitForSelector(PLAN + ' .ess-plan-vide');
  assert.equal(await e.textContent(PLAN + ' .ess-plan-vide'), 'Aucune action pour l\'instant.');
  assert.equal(await e.locator('#ess-export, #ess-envoyer').count(), 0);
  // sans Suivi chantier dans la cible : pas de ↗ Envoyer
  await e.selectOption('#ess-campagne', { label: 'FAT armoire TE-01 — Métropole de Lyon' });
  await e.waitForSelector('#ess-envoyer');
  await e.evaluate(() => { const d = AP2.ctx.domaine; window.__domaine = d; AP2.ctx.domaine = id => id !== 'chantier' && d(id); AP2.ctx.aller(location.hash.slice(1)); });
  await e.waitForSelector('#ess-export');
  assert.equal(await e.locator('#ess-envoyer').count(), 0, 'sans Suivi chantier : pas de ↗');
  await e.evaluate(() => { AP2.ctx.domaine = window.__domaine; });
  await e.close();
}
{
  // Cockpit : « Sous réserve » dans À débloquer, entre « À valider » et « Intervention à suivre », compté ; ↗ Ouvrir mène au
  // point (X3) avec « Projet … ouvert » ; rien sans le domaine Essais ; 💤 tient compte de l'activité des Essais (A18)
  const k = await page('bureau', 1280, 'cockpit');
  await k.waitForSelector('#rub-debloquer .rangee');
  const ligneEss = '#rub-debloquer .rangee:has-text("P002 Sectionneur de porte")';
  assert.deepEqual(await k.$$eval('#rub-debloquer .rangee', l => l.map(x => [x.querySelector('.libelle').childNodes[0].textContent, x.querySelector('small').textContent.split(' · ')[0]])),
    [['Valider l\'échelle LT-101 avec l\'exploitant', '@Damien'], ['P002 Sectionneur de porte', 'Sous réserve'], ['Défaut capteur de niveau LT-101', 'Intervention à suivre']]);
  assert.equal(await k.textContent(ligneEss + ' small'), 'Sous réserve · FAT armoire TE-01');
  assert.equal(await k.textContent('#rub-debloquer header .compteur'), '3', '(n) compte la ligne');
  assert.equal(await k.locator(ligneEss + ' [data-geste]').count(), 0, 'ni ✓ Fait ni ⏭ Reporter');
  const pointReserve = pg => pg.evaluate(() => { const d = AP2.magasin.documents('essais').find(x => x.doc.campagnes.length); const c = d.doc.campagnes[0]; return { code: d.code, projet: d.projet, cmp: c.id, pt: c.points.find(p => p.titre === 'Sectionneur de porte').id }; });
  let P = await pointReserve(k);
  assert.equal(await k.getAttribute(ligneEss + ' [data-ouvrir-essai]', 'href'), '#essais/' + P.code + '/' + P.projet + '/' + P.cmp + '/' + P.pt);
  await k.click(ligneEss + ' [data-ouvrir-essai]');
  await k.waitForSelector('.ess-point[data-point="' + P.pt + '"]');
  await k.waitForSelector('.toast:has-text("Projet TRAITEMENT EAUX ouvert")');
  await k.evaluate(() => { location.hash = '#cockpit'; });
  await k.waitForSelector(ligneEss);
  await k.evaluate(() => { const d = AP2.ctx.domaine; AP2.ctx.domaine = id => id !== 'essais' && d(id); AP2.ctx.aller('affaires'); });
  await k.waitForSelector('#liste .rangee-ligne');
  await k.evaluate(() => { location.hash = '#cockpit'; });
  await k.waitForSelector('#rub-debloquer .rangee');
  assert.equal(await k.locator(ligneEss).count(), 0, 'sans le domaine Essais : aucune ligne');
  assert.equal(await k.textContent('#rub-debloquer header .compteur'), '2');
  await k.close();
  // 💤 : un chantier sans écriture depuis 60 jours dort… tant qu'aucune campagne d'essais récente ne bouge
  const j = await page('bureau', 1280, 'cockpit');
  await j.waitForSelector('#rub-debloquer .rangee');
  await j.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' }), prj = a.projets[2].id, dossier = Affaires_.dossierDe_('24-117'), nom = Chantier_.fichier(prj), lu = Stockage_.lireJson(dossier, nom);
    const vieux = new Date(Date.now() - 60 * 864e5).toISOString();
    lu.doc.actions.forEach(x => { x.cree = { par: 'demo@exemple.fr', le: vieux }; if (x.modifie) x.modifie.le = vieux; });
    lu.doc.modifie = { par: 'demo@exemple.fr', le: vieux };
    lu.doc.rev++;
    Stockage_.ecrireJson(dossier, nom, lu.doc, lu.fichier);
    return AP2.magasin.rafraichir();
  });
  await j.waitForSelector('#rub-surveiller .rangee:has-text("24-117 · BOUES")');
  await j.evaluate(() => {
    const a = Affaires_.lire({ code: '24-117' }), prj = a.projets[2].id;
    Essais_.appliquer({ code: '24-117', projet: prj, rev: Essais_.lire({ code: '24-117', projet: prj }).rev, op: 'op-e5-dormant', operation: 'creerCampagne', nom: 'Essais agitateur M-502', creeLe: new Date().toISOString() }, { email: 'demo@exemple.fr' });
    return AP2.magasin.rafraichir();
  });
  await j.waitForFunction(() => !/24-117 · BOUES/.test((document.querySelector('#surveiller') || {}).textContent || ''), null, { timeout: 5000 });
  await j.close();
  // Ma journée, aperçu (F9) : la ligne « Sous réserve » mène au point
  const v = await page('bureau', 1280, 'cockpit');
  await v.waitForSelector('#rub-debloquer .rangee');
  await v.click('[data-journee]');
  await v.waitForSelector('.mj-boite');
  await v.click('#mj-voir');
  await v.waitForSelector('.mj-vue');
  P = await pointReserve(v);
  const lv = '.mj-vue .mj-l-essai';
  assert.deepEqual(await v.$$eval(lv, l => l.map(r => [r.querySelector('.mj-et').textContent.trim(), r.querySelector('.libelle').textContent.replace(/\s+/g, ' ').trim(), /FAT armoire TE-01/.test(r.textContent)])), [['Sous réserve', 'P002 Sectionneur de porte', true]]);
  assert.equal(await v.getAttribute(lv + ' a', 'title'), 'Ouvrir le point dans les Essais');
  assert.match(await v.textContent('.mj-vue .mj-k:has-text("Sous réserve")'), /1\s*Sous réserve/);
  await v.click(lv + ' a');
  await v.waitForSelector('.mj-vue', { state: 'detached' });
  assert.equal(await v.evaluate(() => location.hash), '#essais/' + P.code + '/' + P.projet + '/' + P.cmp + '/' + P.pt);
  await v.waitForSelector('.ess-point[data-point="' + P.pt + '"]');
  await v.close();
}
// Essais E6 (v19 dossierChoisir E:6047, generatePDF E:6173, archiverDossier E:6011 ; plan § 4.2) : boîte 📚 (ordre, focus,
// Annuler / Échap / voile sans rien écrire, case mémorisée au choix), préparation des photos (2e geste ignoré), photos
// introuvables (Annuler : rien ; « (la révision monte) » seulement pour une diffusion : K5), diffusion → pages du sommaire
// remplies AVANT print() dans le cadre caché, op `reviser` APRÈS l'impression (K2), dépôt du dossier paginé (X8, bandeau
// vert) ; impression refusée → rien d'écrit ni déposé ; relecture → bandeau 8 s sans dépôt ; 📤 Archiver sans monter (A12 :
// revA) ; hors ligne → file puis dépôt ; deux diffusions concurrentes → doublon dit dans la boîte (X9)
{
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const camp = (nom = 'FAT armoire TE-01') => e.evaluate(([c, p, n]) => Essais_.lire({ code: c, projet: p }).campagnes.find(x => x.nom === n), [CODE, PRJ, nom]);
  const dossiers = () => e.evaluate(() => {
    const racine = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('AP2_RACINE_ID'));
    try { return racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Essais').next().getFoldersByName('Dossier complet').next().f.filter(f => !f.corbeille).map(f => ({ nom: f.nom, c: String(f.c), desc: f.description })); } catch (x) { return []; }
  });
  const synchro = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  const JOUR = await e.evaluate(() => ESSAIS_.jourLocal()), JP = await e.evaluate(() => ESSAIS_.jourParis());
  const MOI = await e.evaluate(() => AP2_AMORCE.moi.email);
  const fmt = j => j.slice(8) + '/' + j.slice(5, 7) + '/' + j.slice(0, 4);
  const BOITE = '.modale.ess-dr-boite';
  // une photo présente (sur Drive seulement : lue au serveur) dans l'étude de P001, une introuvable (fichier absent) dans P003
  await e.evaluate(async ([c, p, png]) => {
    const jpg = await AP2.photos.reduire('data:image/png;base64,' + png, 1400);
    const d = Essais_.lire({ code: c, projet: p }), k = d.campagnes.find(x => x.nom === 'FAT armoire TE-01');
    Essais_.envoyerPhoto({ code: c, projet: p, rev: d.rev, op: 'op-e6-photo01', id: k.points[0].id, legende: 'Coup de poing en façade', donnees: jpg }, { email: AP2_AMORCE.moi.email });
    const dossier = Affaires_.dossierDe_(c), nom = 'essais-' + p + '.json', lu = Stockage_.lireJson(dossier, nom);
    lu.doc.campagnes.find(x => x.nom === 'FAT armoire TE-01').points[2].etude.photos.push({ id: 'pho-e6-absente', legende: 'Bornier M-12', fichier: 'fichier-disparu', par: AP2_AMORCE.moi.email, le: new Date().toISOString() });
    lu.doc.rev++;
    Stockage_.ecrireJson(dossier, nom, lu.doc, lu.fichier);
    await AP2.magasin.rafraichir();
  }, [CODE, PRJ, IMG64]);
  // impression : le vrai cadre caché ; print() intercepté (contenu, colonne Page, révision du serveur et file à cet instant)
  await e.evaluate(([c, p]) => {
    window.__imprimes = []; window.__refus = false;
    new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => {
      if (n.tagName !== 'IFRAME') return;
      n.contentWindow.print = () => {
        const d = n.contentDocument, k = Essais_.lire({ code: c, projet: p }).campagnes.find(x => x.nom === 'FAT armoire TE-01');
        window.__imprimes.push({ html: '<!DOCTYPE html>' + d.documentElement.outerHTML, pages: [...d.querySelectorAll('.som-page')].map(x => x.textContent), largeur: n.offsetWidth,
          revServeur: k.revision || '', reviserEnFile: AP2.magasin.file().filter(o => o.x && o.x.operation === 'reviser').length });
        if (window.__refus) throw new Error('refusée');
      };
    }))).observe(document.body, { childList: true });
  }, [CODE, PRJ]);
  const imprimes = () => e.evaluate(() => window.__imprimes.length);

  // la boîte (v19 #dr-boite) : titre, révision en vigueur, 📤 puis 👁, case cochée, Annuler ; focus sur « 📤 Pour diffusion »
  await e.click('#ess-dossier');
  await e.waitForSelector(BOITE);
  assert.equal(await e.textContent(BOITE + ' > header'), '📚 Dossier complet — FAT armoire TE-01');
  assert.equal(await e.textContent(BOITE + ' .ess-dr-etat'), 'Aucune révision diffusée pour l’instant.');
  assert.deepEqual(await e.$$eval(BOITE + ' .ess-dr-choix', l => l.map(x => [x.querySelector('b').textContent, x.querySelector('span').textContent])), [
    ['📤 Pour diffusion', 'Le dossier passe en révision A, datée d’aujourd’hui. C’est la version à fournir.'],
    ['👁 Pour relecture', 'La révision ne bouge pas. Le document porte « Relecture — non diffusé » et sa date d’impression.']]);
  assert.equal(await e.evaluate(() => document.activeElement.dataset.dr), 'diffusion', 'focus sur « 📤 Pour diffusion »');
  assert.equal(await e.textContent(BOITE + ' .ess-dr-opt'), ' Pages intercalaires (avant la conclusion et le plan d’actions)');
  assert.equal(await e.isChecked('#ess-dr-inter'), true);
  assert.deepEqual(await e.$$eval(BOITE + ' footer .btn', l => l.map(x => x.textContent)), ['Annuler']);
  assert.equal(await e.evaluate(() => document.querySelector('.ess-dr-boite').getBoundingClientRect().width), 520, '520 px');
  await shot(e, '32-essais-e6-boite');
  // Annuler, Échap, le voile : fermée, rien d'écrit (la case décochée n'est retenue qu'au choix d'une impression)
  await e.uncheck('#ess-dr-inter');
  await e.click(BOITE + ' footer .btn');
  await e.waitForSelector(BOITE, { state: 'detached' });
  await e.click('#ess-dossier');
  await e.keyboard.press('Escape');
  await e.waitForSelector(BOITE, { state: 'detached' });
  await e.click('#ess-dossier');
  await e.mouse.click(5, 5);
  await e.waitForSelector(BOITE, { state: 'detached' });
  assert.deepEqual([await e.evaluate(() => AP2.magasin.file().length), await imprimes()], [0, 0], 'Annuler, Échap, voile : rien d\'écrit ni imprimé');

  // 👁 relecture, case décochée : retenue pour la campagne ; photos en préparation (dans la boîte, aria-busy), 2e geste ignoré
  await e.evaluate(() => { const l = AP2.photos.lire; window.__photos = null; window.__lire = l; AP2.photos.lire = (...a) => new Promise(ok => { const f = () => l(...a).then(ok); if (window.__photos === true) f(); else (window.__enAttente = window.__enAttente || []).push(f); }); });
  await e.click('#ess-dossier');
  await e.uncheck('#ess-dr-inter');
  await e.click(BOITE + ' [data-dr="relecture"]');
  await e.waitForSelector(BOITE + ' .corps[aria-busy="true"] .ess-dr-prep');
  assert.equal(await e.textContent(BOITE + ' .ess-dr-prep'), 'Préparation du dossier… récupération des photos.');
  await e.evaluate(() => document.querySelector('#ess-dossier').click());   // sous le voile : un 2e geste (clavier, double appui)
  await e.waitForTimeout(200);
  assert.equal(await e.locator('.modale').count(), 1, 'un seul dossier à la fois : le 2e geste est ignoré');
  await e.evaluate(() => { window.__photos = true; (window.__enAttente || []).forEach(f => f()); });
  // P003 : photo introuvable → question v19, sans « (la révision monte) » (relecture : K5) ; Annuler → rien d'imprimé
  await e.waitForSelector('.modale header:text-is("Photos introuvables")');
  assert.equal(await e.textContent('.modale .corps'), '1 photo du dossier est introuvable (ni sur cet appareil ni sur Drive) : points P003.Le dossier sortira avec la mention « Photo non disponible » à leur place.OK : continuer.  Annuler : rien n’est modifié, tu peux réessayer plus tard.');
  assert.equal(await e.$eval('.modale .corps', x => x.innerHTML), '<p>1 photo du dossier est introuvable (ni sur cet appareil ni sur Drive) : points P003.<br>Le dossier sortira avec la mention « Photo non disponible » à leur place.</p><p>OK : continuer.  Annuler : rien n’est modifié, tu peux réessayer plus tard.</p><div class="message-erreur" hidden=""></div>', 'lignes et paragraphes v19');
  await e.click('.modale button:text-is("Annuler")');
  await synchro();
  assert.equal(await imprimes(), 0, 'Annuler : rien d\'imprimé');
  const c0 = await camp();
  assert.deepEqual([c0.intercalaires, c0.revision || '', (c0.revisions || []).length], [false, '', 0], 'la case est retenue (v19 saveState au choix) ; la révision ne bouge pas');

  // boîte fermée par l'utilisateur pendant « Préparation du dossier… » (Échap, le voile ; 📤 Archiver aussi) : annulation comme
  // la v19 (onglet d'attente fermé, E:6187) — dit après les photos, sans la question ; ni impression, ni reviser, ni dépôt
  const FERMEE = 'Boîte du dossier fermée pendant la préparation : rien n’a été modifié (la révision n’a pas bougé). Recommence quand tu veux.';
  const diffuser = async () => { await e.click('#ess-dossier'); await e.click(BOITE + ' [data-dr="diffusion"]'); };
  for (const [ouvrir, fermer, texte] of [
    [diffuser, () => e.keyboard.press('Escape'), FERMEE],
    [diffuser, () => e.mouse.click(5, 5), FERMEE],
    [async () => { await e.click('#ess-plus'); await e.click('#ess-archiver-dossier'); }, () => e.keyboard.press('Escape'),
      'Boîte d’archivage fermée pendant la préparation : rien n’a été déposé. Recommence quand tu veux.']]) {
    await e.evaluate(() => { window.__photos = null; window.__enAttente = []; });
    await ouvrir();
    await e.waitForSelector(BOITE + ' .corps[aria-busy="true"] .ess-dr-prep');
    await fermer();
    await e.waitForSelector(BOITE, { state: 'detached' });
    await e.evaluate(() => { window.__photos = true; (window.__enAttente || []).forEach(f => f()); });
    await e.waitForSelector('.modale .corps:has-text("pendant la préparation")');
    assert.equal(await e.innerText('.modale .corps'), texte);
    assert.equal(await e.locator('.modale').count(), 1, 'pas de question des photos après l\'annulation');
    await e.click('.modale button:text-is("OK")');
    await e.waitForSelector('.modale', { state: 'detached' });
  }
  await e.waitForTimeout(300);
  assert.deepEqual([await imprimes(), await e.evaluate(() => AP2.magasin.file().length), (await camp()).revision || '', (await dossiers()).length, await e.locator('.depot-bandeau').count()],
    [0, 0, '', 0, 0], 'boîte fermée pendant la préparation : rien d\'imprimé, écrit ni déposé');
  assert.equal(await e.evaluate(() => AP2.essais.dossierEnCours()), false, 'un nouveau dossier peut partir');

  // 📤 diffusion : question avec « (la révision monte) » ; OK → pages remplies avant print(), sans intercalaires (case), photo
  // présente lue au serveur, l'absente « Photo non disponible — Bornier M-12 » ; reviser écrit APRÈS ; dossier paginé déposé
  await e.click('#ess-dossier');
  assert.equal(await e.isChecked('#ess-dr-inter'), false, 'case retenue');
  await e.click(BOITE + ' [data-dr="diffusion"]');
  await e.waitForSelector('.modale header:text-is("Photos introuvables")');
  assert.match(await e.textContent('.modale .corps'), /OK : continuer \(la révision monte\)\.  Annuler : rien n’est modifié/);
  await e.click('.modale button:text-is("OK")');
  await e.waitForFunction(() => window.__imprimes.length === 1);
  let im = await e.evaluate(() => window.__imprimes[0]);
  assert.equal(im.largeur, 0, 'cadre caché');
  assert.equal(im.pages.length, 8);
  assert.ok(im.pages.every(x => /^\d+$/.test(x)) && Number(im.pages[1]) > Number(im.pages[0]), 'colonne Page remplie avant print() : ' + im.pages);
  assert.deepEqual([im.revServeur, im.reviserEnFile], ['', 0], 'à l\'impression, la révision n\'est pas encore écrite (K2)');
  assert.match(im.html, /<span class="pdf-rev">Rév\. A — /);
  assert.doesNotMatch(im.html, /<div class="pdf-intercalaire"/, 'case décochée : sans intercalaires');
  assert.match(im.html, /Photo non disponible — Bornier M-12/);
  assert.match(im.html, /<img src="data:image\/(jpeg|png);base64,[^"]+" alt="">\s*<div class="pdf-img-caption">Coup de poing en façade<\/div>/, 'photo lue au serveur (pas sur l\'appareil)');
  await e.waitForSelector('.depot-bandeau.ok');
  const NOM_A = 'essais-FAT-armoire-TE-01-revA-' + JOUR + '.pdf';
  assert.equal(await e.textContent('.depot-bandeau.ok span'), '✓ PDF déposé dans Essais/Dossier complet (' + NOM_A + ')');
  await synchro();
  let c = await camp();
  assert.deepEqual([c.revision, c.revisionDate, c.revisions.length, c.revisions[0].de, c.revisions[0].a, !!c.revisions[0].doublon], ['A', JP, 1, '', 'A', false], 'une seule écriture : reviser');
  let dep = await dossiers();
  assert.deepEqual(dep.map(f => [f.nom, f.desc]), [[NOM_A, 'autopilot2:essais:' + PRJ + ':' + c.id]]);
  assert.doesNotMatch(dep[0].c, /<script/i, 'scripts retirés');
  assert.doesNotMatch(dep[0].c, /id="som-page-[^"]+">—</, 'X8 : colonne Page remplie dans le PDF déposé');
  assert.match(dep[0].c, new RegExp('id="som-page-' + c.points[0].id + '">' + im.pages[0] + '<'));
  await e.waitForSelector('#ess-rev:has-text("Rév. A")');
  await e.click('.depot-bandeau .depot-fermer');
  // capture : le dossier tel qu'imprimé (colonne Page remplie)
  const vue = await b.newPage({ viewport: { width: 900, height: 1200 } });
  await vue.setContent(im.html);
  await shot(vue, '33-essais-e6-dossier-imprime');
  await vue.close();

  // impression refusée : message v19, rien d'écrit ni déposé
  await e.evaluate(() => { window.__refus = true; });
  await e.click('#ess-dossier');
  assert.equal(await e.textContent(BOITE + ' .ess-dr-etat'), 'Révision en vigueur : A du ' + fmt(JP));
  await e.click(BOITE + ' [data-dr="diffusion"]');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.modale .corps:has-text("Impression refusée par le navigateur.")');
  assert.equal(await e.innerText('.modale .corps'), 'Impression refusée par le navigateur. Rien n’a été modifié (la révision du dossier n’a pas bougé).');
  await e.click('.modale button:text-is("OK")');
  await e.waitForTimeout(300);
  assert.deepEqual([await e.evaluate(() => AP2.magasin.file().length), (await camp()).revision, (await dossiers()).length, await e.locator('.depot-bandeau').count()], [0, 'A', 1, 0], 'refus : rien d\'écrit ni déposé');
  await e.evaluate(() => { window.__refus = false; });

  // 👁 relecture : « Relecture — non diffusé », révision inchangée, rien de déposé, bandeau ℹ 8 s
  await e.click('#ess-dossier');
  await e.click(BOITE + ' [data-dr="relecture"]');
  await e.click('.modale button:text-is("OK")');
  await e.waitForFunction(() => window.__imprimes.length === 3);
  im = await e.evaluate(() => window.__imprimes[2]);
  assert.match(im.html, /<div class="pdf-relecture">/);
  assert.match(im.html, new RegExp('<span class="pdf-rev">Rév\\. A · relecture du ' + fmt(JP).replace(/\//g, '\\/') + '</span>'));
  await e.waitForSelector('.depot-bandeau.info');
  assert.equal(await e.textContent('.depot-bandeau.info span'), 'ℹ Copie de relecture : non déposée dans le Drive (seul un dossier pour diffusion va dans Essais/Dossier complet).');
  await e.waitForSelector('.depot-bandeau.info', { state: 'detached', timeout: 10000 });
  assert.deepEqual([await e.evaluate(() => AP2.magasin.file().length), (await camp()).revision, (await dossiers()).length], [0, 'A', 1], 'relecture : ni révision ni dépôt');

  // 📤 Archiver (⋯) : sans impression ni révision ; même nom le même jour → remplace le dépôt de la diffusion (A11)
  await e.click('#ess-plus');
  await e.click('#ess-archiver-dossier');
  await e.waitForSelector('.modale header:text-is("Photos introuvables")');
  assert.match(await e.textContent('.modale .corps'), /OK : continuer\.  Annuler/, 'archive : la révision ne monte pas (K5)');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.depot-bandeau.ok');
  assert.equal(await e.textContent('.depot-bandeau.ok span'), '✓ PDF déposé dans Essais/Dossier complet (' + NOM_A + ')');
  assert.equal(await imprimes(), 3, 'archive : rien d\'imprimé');
  dep = await dossiers();
  assert.equal(dep.length, 1, 'même révision, même jour : remplacé');
  assert.match(dep[0].c, /<span class="pdf-rev">Rév\. A — /);
  assert.doesNotMatch(dep[0].c, /id="som-page-[^"]+">—</, 'archive paginée sans impression');
  assert.equal((await camp()).revision, 'A');
  await e.click('.depot-bandeau .depot-fermer');
  // campagne jamais diffusée : « revA » et couverture « Rév.  — » (A12, comme la v19)
  await e.selectOption('#ess-campagne', { label: 'SAT poste de relevage' });
  await e.waitForSelector('.ess-vide');
  await e.click('#ess-plus');
  await e.click('#ess-archiver-dossier');
  await e.waitForSelector('.depot-bandeau.ok:has-text("essais-SAT-poste-de-relevage-revA-' + JOUR + '.pdf")');
  assert.match((await dossiers()).find(f => /SAT/.test(f.nom)).c, /<span class="pdf-rev">Rév\.  — <\/span>/);
  assert.equal((await camp('SAT poste de relevage')).revision || '', '');
  await e.click('.depot-bandeau .depot-fermer');
  await e.selectOption('#ess-campagne', { label: 'FAT armoire TE-01 — Métropole de Lyon' });
  await e.waitForSelector('.ess-carte');

  // hors ligne : imprimé, reviser en file, dossier gardé (bandeau rouge) ; au retour du réseau : révision B et dépôt
  await e.evaluate(() => window.AP2_DEMO.reseau(true));
  await e.click('#ess-dossier');
  await e.click(BOITE + ' [data-dr="diffusion"]');
  await e.waitForSelector('.modale header:text-is("Photos introuvables")');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.depot-bandeau.ko');
  const NOM_B = 'essais-FAT-armoire-TE-01-revB-' + JOUR;
  assert.equal(await e.textContent('.depot-bandeau.ko span'), '⚠ « ' + NOM_B + ' » pas encore déposé dans Essais/Dossier complet : hors ligne. Gardé sur cet appareil, renvoyé tout seul au retour du réseau.');
  assert.deepEqual(await e.evaluate(() => AP2.magasin.file().map(o => [o.d, o.x.operation, o.x.de, o.x.a])), [['essais', 'reviser', 'A', 'B']]);
  assert.equal((await camp()).revision, 'A', 'rien au serveur hors ligne');
  await e.waitForSelector('#ess-rev:has-text("Rév. B")');
  // un collègue diffuse lui aussi B → C au serveur pendant que cet appareil, hors ligne, diffuse B → C
  await e.evaluate(([c, p]) => {
    const d = Essais_.lire({ code: c, projet: p }), k = d.campagnes.find(x => x.nom === 'FAT armoire TE-01');
    PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
    Essais_.appliquer({ code: c, projet: p, rev: d.rev, op: 'op-e6-collegue-b', operation: 'reviser', campagne: k.id, de: 'A', a: 'B', date: ESSAIS_.jourParis() }, { email: 'collegue@exemple.fr' });
  }, [CODE, PRJ]);
  await e.evaluate(() => window.AP2_DEMO.reseau(false));
  await e.waitForSelector('.depot-bandeau.ok:has-text("' + NOM_B + '.pdf")', { timeout: 8000 });
  await synchro();
  c = await camp();
  assert.deepEqual([c.revision, c.revisions.map(r => [r.a, r.par, !!r.doublon])], ['B', [['A', MOI, false], ['B', 'collegue@exemple.fr', false], ['B', MOI, true]]], 'jamais renumérotée : la 2e diffusion de B est notée doublon');
  assert.ok((await dossiers()).some(f => f.nom === NOM_B + '.pdf'));
  // X9 : la boîte le dit
  await e.click('#ess-dossier');
  assert.equal(await e.textContent(BOITE + ' .ess-dr-doublon'), '⚠ La révision B a été diffusée deux fois (le ' + fmt(JP) + ' par collegue@exemple.fr, le ' + fmt(JP) + ' par ' + MOI + ').');
  assert.match(await e.textContent(BOITE + ' .ess-dr-diff span'), /passe en révision C,/);
  await e.keyboard.press('Escape');
  await e.close();
}
{
  // téléphone 390 px : plan d'actions déplié sans débordement, cibles de 44 px
  const m = await page('terrain', 390, 'essais');
  await m.waitForSelector('#ess-projet');
  await m.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await m.waitForSelector('.ess-carte');
  await m.click('details[data-volet="plan"] > summary', { position: { x: 12, y: 12 } });
  await m.waitForSelector('details[data-volet="plan"][open] .ess-act');
  await m.evaluate(() => document.querySelector('details[data-volet="plan"]').scrollIntoView());
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'rien ne déborde à 390 px');
  const petits = await m.evaluate(() => [...document.querySelectorAll('.ess-plan > summary, #ess-export, #ess-envoyer, .ess-act-case, .ess-act-suppr, .ess-act-note-suppr, .ess-act-resp, .ess-act-ech, [data-note-ajout], #ess-plan-ajout, #ess-plan-ajouter')]
    .filter(x => { const r = x.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(x => x.className + '#' + x.id));
  assert.deepEqual(petits, [], 'cibles de 44 px');
  const deborde = await m.$$eval('.ess-act', l => l.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.id));
  assert.deepEqual(deborde, [], 'actions sans débordement');
  // le volet a overflow:hidden : chaque carte et la ligne d'ajout tiennent DANS le volet (ni coupées à droite, ni à gauche
  // après un scrollIntoView), et le chevron du résumé reste sur la ligne du titre
  const dansVolet = () => m.evaluate(() => {
    const v = document.querySelector('details[data-volet="plan"]').getBoundingClientRect();
    return [...document.querySelectorAll('details[data-volet="plan"] .ess-act, #ess-plan-ajouter, #ess-plan-ajout')]
      .map(x => [x.id, x.getBoundingClientRect()]).filter(([, r]) => r.left < v.left - 0.5 || r.right > v.right + 0.5)
      .map(([id, r]) => id + ' ' + Math.round(r.left) + '→' + Math.round(r.right) + ' / ' + Math.round(v.left) + '→' + Math.round(v.right));
  });
  assert.deepEqual(await dansVolet(), [], 'plan dans le volet à 390 px');
  await m.evaluate(() => document.querySelector('#ess-plan-ajouter').scrollIntoView());
  assert.deepEqual(await dansVolet(), [], 'plan dans le volet après scrollIntoView');
  assert.equal(await m.evaluate(() => document.querySelector('details[data-volet="plan"] .ess-volet-corps').scrollLeft), 0, 'corps du volet sans défilement horizontal');
  // le chevron (::after, sans boîte mesurable) ne passe pas seul sur une 3e ligne : rien sous la ligne des boutons
  const resume = await m.evaluate(() => {
    const s = document.querySelector('.ess-plan > summary').getBoundingClientRect(), b = document.querySelector('.ess-plan-boutons').getBoundingClientRect();
    return [Math.round(s.bottom - b.bottom), Math.round(s.height)];
  });
  assert.ok(resume[0] <= 11, 'chevron du résumé sur une ligne existante : ' + JSON.stringify(resume));
  await shot(m, '31-essais-e5-telephone');
  await m.close();
}

// Essais E7 (v19 iaOuvrir E:2607, iaCopier_ E:2567, iaApercu_ E:2578, iaImporter_ E:2597 ; exportBackup E:2170, restauration
// E:2324-2419 ; plan § 3.9.1 et § 4.5) : 🤖 (prompt v19, copier « Copié ✓ » et secours, voir / masquer, aperçu à la frappe,
// Importer grisé tant que l'aperçu n'est pas bon, voile sans rien écrire, import = une op, la DERNIÈRE campagne s'ouvre sans
// point) ; ↑ Exporter (tous les projets, photos, nom v19, état du bouton) puis ↓ Importer dans un autre état (sauvegarde v19 et
// JSON illisible refusés, question v19, Annuler, OK, recommencer sans doublon)
{
  const e = await page('bureau', 1280, 'essais');
  await e.waitForSelector('#ess-projet');
  await e.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await e.waitForSelector('.ess-carte');
  const [, CODE, PRJ] = /#essais\/([^/]+)\/([^/]+)$/.exec(e.url());
  const doc = () => e.evaluate(([c, p]) => AP2.magasin.document('essais', c, p), [CODE, PRJ]);
  const serveur = () => e.evaluate(([c, p]) => Essais_.lire({ code: c, projet: p }), [CODE, PRJ]);
  const synchro = () => e.waitForFunction(() => !AP2.magasin.file().length, null, { timeout: 10000 });
  const BOITE = '.modale.ess-ia-boite';
  const ouvrirIA = async () => { await e.click('#ess-plus'); await e.click('#ess-ia'); await e.waitForSelector(BOITE); };
  await ouvrirIA();
  assert.equal(await e.isVisible('#ess-plus-menu'), false, 'le menu ⋯ se ferme');
  assert.equal(await e.textContent(BOITE + ' > header'), '🤖 Préparer une campagne avec une IA?');
  assert.deepEqual(await e.$eval(BOITE + ' header .ess-aide', a => [a.getAttribute('href'), a.getAttribute('aria-label')]), ['#aide/essais/essais-ia', 'Aide : campagne préparée avec une IA']);
  assert.deepEqual(await e.$$eval(BOITE + ' .ess-ia-n', l => l.map(x => x.textContent)), ['1', '2', '3']);
  assert.deepEqual(await e.$$eval(BOITE + ' .ess-ia-c', l => l.map(x => x.childNodes[0].textContent)), [
    'Copie le prompt et colle-le dans ton IA (Gemini, ChatGPT, Claude…). Discute avec elle de l’installation et de ce que tu veux tester, puis dis-lui « génère ».',
    'Colle ici sa réponse (le JSON).',
    'Importer : la campagne arrive dans le projet actif, en brouillon, avec ses points, essais et critères. Mesures, statuts et photos restent à faire sur le terrain. Tu peux ensuite tout modifier comme une campagne saisie à la main.']);
  assert.deepEqual(await e.$$eval(BOITE + ' footer .btn', l => l.map(x => [x.textContent, x.disabled])), [['Fermer', false], ['Importer', true]]);
  assert.equal(await e.getAttribute('#ess-ia-coller', 'placeholder'), '{ "campaign": { "name": "…", "points": [ … ] } }');
  assert.deepEqual(await e.$$eval('#ess-ia-prompt, #ess-ia-coller', l => l.map(x => x.rows)), [8, 7]);
  assert.equal(await e.evaluate(() => document.activeElement.id), 'ess-ia-copier', 'focus sur « 📋 Copier le prompt »');
  assert.equal(await e.evaluate(() => document.querySelector('.modale.ess-ia-boite').getBoundingClientRect().width), 760, 'boîte de 760 px');
  // Voir / Masquer le prompt : le prompt v19 mot pour mot (lecture seule)
  assert.equal(await e.isVisible('#ess-ia-prompt'), false);
  await e.click('#ess-ia-voir');
  assert.deepEqual([await e.isVisible('#ess-ia-prompt'), await e.textContent('#ess-ia-voir'), await e.getAttribute('#ess-ia-prompt', 'readonly')], [true, 'Masquer le prompt', '']);
  const prompt = await e.inputValue('#ess-ia-prompt');
  assert.ok(prompt.startsWith('Tu aides un automaticien à préparer une CAMPAGNE D\'ESSAIS (recette, mise en service, FAT/SAT) pour l\'outil AutoTerrain.\nDiscute d\'abord avec moi'), prompt.slice(0, 80));
  assert.ok(prompt.includes('\nRÈGLES\n- type "measurable" : target et tolerance sont des nombres écrits en texte (point décimal)'));
  assert.ok(prompt.endsWith('Voici le contexte :\n<<< décris ici l\'installation et ce que tu veux tester, ou colle tes notes >>>'));
  assert.equal(prompt.split('\n').length, 48, 'les 48 lignes du prompt v19');
  await e.click('#ess-ia-voir');
  assert.deepEqual([await e.isVisible('#ess-ia-prompt'), await e.textContent('#ess-ia-voir')], [false, 'Voir le prompt']);
  // 📋 Copier : presse-papiers → « Copié ✓ » 1,6 s ; refusé et execCommand en échec → le prompt affiché et le texte v19
  await e.evaluate(() => { window.__copie = null; navigator.clipboard.writeText = t => { window.__copie = t; return Promise.resolve(); }; });
  await e.click('#ess-ia-copier');
  await e.waitForSelector('#ess-ia-copier:text-is("Copié ✓")');
  assert.equal(await e.evaluate(() => window.__copie), prompt);
  await e.waitForSelector('#ess-ia-copier:text-is("📋 Copier le prompt")', { timeout: 2500 });
  await e.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('refusé')); document.execCommand = () => false; });
  await e.click('#ess-ia-copier');
  await e.waitForSelector('.modale:not(.ess-ia-boite) .corps:has-text("Copie automatique impossible : le prompt est affiché, sélectionne-le et copie-le à la main.")');
  await e.click('.modale:not(.ess-ia-boite) button:text-is("OK")');
  assert.equal(await e.isVisible('#ess-ia-prompt'), true, 'secours : le prompt est affiché');
  await e.evaluate(() => { document.execCommand = () => true; });
  await e.click('#ess-ia-copier');
  await e.waitForSelector('#ess-ia-copier:text-is("Copié ✓")');
  // aperçu à la frappe : erreurs v19, Importer grisé ; puis bon aperçu
  await e.fill('#ess-ia-coller', 'Voici ta campagne : {');
  await e.waitForSelector('.ess-ia-err');
  assert.match(await e.textContent('.ess-ia-err'), /^JSON invalide : .+\. Colle la réponse telle quelle, sans texte autour\.$/);
  assert.equal(await e.isDisabled('#ess-ia-oui'), true);
  await e.fill('#ess-ia-coller', '{"nom":"x"}');
  assert.equal(await e.textContent('.ess-ia-err'), 'Format non reconnu : il faut { "campaign": {...} } ou { "campaigns": [...] }.');
  await e.fill('#ess-ia-coller', '');
  assert.equal(await e.innerHTML('#ess-ia-apercu'), '');
  const reponse = '```json\n' + JSON.stringify({ campaigns: [
    { name: 'FAT pompes', points: [{ title: 'Démarrage', validations: [{ name: 'Essai 1', criteria: [{ type: 'measurable', description: 'Délai', target: '2,5', unit: 's', sens: '<=' }] }] }] },
    { name: 'SAT pompes', client: 'Métropole', points: [
      { title: 'Débit', preliminary: { objective: '50 m³/h' }, validations: [{ criteria: [{ type: 'measurable', description: 'Débit', target: '50', tolerance: '5', toleranceMode: 'rel', unit: 'm³/h' }, { type: 'binary', description: 'Pas de fuite' }] }, { name: 'Essai 2' }] },
      { title: 'Alarme', validations: [{ criteria: [{ type: 'measurable', description: 'Seuil', target: '3', sens: 'environ' }] }] },
      { title: 'Sans essai' }] }] }, null, 1) + '\n```';
  await e.fill('#ess-ia-coller', reponse);
  await e.waitForSelector('.ess-ia-apercu');
  assert.equal(await e.textContent('.ess-ia-apercu > b'), 'Prêt à importer dans « 24-117 · TRAITEMENT EAUX »');
  assert.deepEqual(await e.$$eval('.ess-ia-apercu li', l => l.map(x => x.textContent)), [
    'FAT pompes — 1 point, 1 essai, 1 critère',
    'SAT pompes — 3 points, 3 essais, 3 critères · 2 points sans critère (à compléter) · 1 critère au sens non reconnu, lu « = » (à corriger)']);
  assert.equal(await e.$$eval('.ess-ia-ambre', l => l.length), 2);
  assert.equal(await e.isDisabled('#ess-ia-oui'), false);
  // le voile ferme sans rien écrire (v19), même avec une réponse collée
  const avant = (await doc()).campagnes.length;
  await e.mouse.click(5, 5);
  await e.waitForSelector(BOITE, { state: 'detached' });
  assert.equal((await doc()).campagnes.length, avant);
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  // Importer : une op ; la DERNIÈRE campagne importée s'ouvre, aucun point ouvert ; la boîte se ferme
  await ouvrirIA();
  await e.fill('#ess-ia-coller', reponse);
  await e.waitForSelector('.ess-ia-apercu');
  await e.evaluate(() => { window.__ops = []; const a0 = AP2.magasin.appliquer; AP2.magasin.appliquer = function (d, c, p, x) { window.__ops.push(x.operation); return a0.apply(this, arguments); }; });
  await e.click('#ess-ia-oui');
  await e.waitForSelector(BOITE, { state: 'detached' });
  await e.waitForFunction(() => document.querySelector('#ess-campagne').selectedOptions[0].textContent.startsWith('SAT pompes'));
  assert.deepEqual(await e.evaluate(() => window.__ops), ['importerCampagnes'], 'une seule op');
  const d = await doc(), sat = d.campagnes.find(c => c.nom === 'SAT pompes');
  assert.equal(d.campagnes.length, avant + 2);
  assert.ok(e.url().endsWith('#essais/' + CODE + '/' + PRJ + '/' + sat.id), 'tableau de bord de la dernière campagne, sans point : ' + e.url());
  assert.deepEqual(await e.$$eval('.ess-carte .ess-titre-pt, .ess-carte .ess-ref', l => l.length > 0), true);
  assert.equal(await e.locator('.ess-carte').count(), 3);
  assert.deepEqual(sat.points.map(p => [p.ref, p.titre, p.statut]), [['P001', 'Débit', 'auto'], ['P002', 'Alarme', 'auto'], ['P003', 'Sans essai', 'auto']]);
  assert.equal(sat.points[0].etude.objectif, '50 m³/h');
  assert.deepEqual(d.campagnes.find(c => c.nom === 'FAT pompes').points[0].essais[0].criteres.map(c => [c.forme, c.cible]), [['max', '2.5']]);
  await synchro();
  assert.ok((await serveur()).campagnes.some(c => c.nom === 'SAT pompes'), 'écrit au serveur');
  await shot(e, '40-essais-e7-ia');

  // ↑ Exporter : tous les projets, photos comprises, « essais-backup-AAAA-MM-JJ.json », bouton « ✓ Exporté (N images) »
  const JOUR = await e.evaluate(() => AP2.magasin.aujourdhui());
  await e.evaluate(async ([c, p, png]) => {
    const jpg = await AP2.photos.reduire('data:image/png;base64,' + png, 1400);
    const d = AP2.magasin.document('essais', c, p), k = d.campagnes.find(x => x.nom === 'SAT pompes');
    await AP2.magasin.photo('essais', c, p, k.points[0].id, jpg, 'Plaque pompe');
  }, [CODE, PRJ, IMG64]);
  await synchro();
  await e.click('#ess-plus');
  const [tele] = await Promise.all([e.waitForEvent('download'), e.click('#ess-exporter')]);
  assert.equal(tele.suggestedFilename(), 'essais-backup-' + JOUR + '.json');
  const texte = (await import('node:fs')).readFileSync(await tele.path(), 'utf8'), S = JSON.parse(texte);
  assert.equal(S.format, 'autopilot2-essais-sauvegarde');
  assert.equal(S._export.complete, true, JSON.stringify(S._export));
  assert.ok(S.projets.length >= 1);
  const bloc = S.projets.find(x => x.projet === PRJ);
  assert.equal(bloc.nom, '24-117 · TRAITEMENT EAUX');
  assert.deepEqual(bloc.campagnes.map(c => c.nom), d.campagnes.map(c => c.nom));
  assert.match(bloc.campagnes.find(c => c.nom === 'SAT pompes').points[0].etude.photos[0].donnees, /^data:image\/(png|jpeg);base64,/, 'image comprise (petite : laissée telle quelle par reduire)');
  await e.waitForSelector('.toast:has-text("✓ Exporté (")');
  assert.match(await e.textContent('#ess-exporter'), /^✓ Exporté \(\d+ images?\)$/, 'état du bouton (v19)');
  await e.waitForSelector('#ess-exporter:text-is("↑ Exporter")', { state: 'attached', timeout: 4000 });

  // un autre état : SAT pompes supprimée, la photo d'origine aussi
  await e.evaluate(([c, p, id]) => AP2.magasin.appliquer('essais', c, p, { operation: 'supprimerCampagne', id }), [CODE, PRJ, sat.id]);
  await synchro();
  await e.waitForFunction(n => ![...document.querySelectorAll('#ess-campagne option')].some(o => o.textContent.startsWith(n)), 'SAT pompes');
  const importer = async (nom, contenu) => {
    await e.click('#ess-plus');
    const [fc] = await Promise.all([e.waitForEvent('filechooser'), e.click('#ess-importer')]);
    await fc.setFiles({ name: nom, mimeType: 'application/json', buffer: Buffer.from(contenu) });
  };
  // refus v19 (textes mot pour mot, rien d'écrit)
  await importer('essais-backup-2026-10-01.json', JSON.stringify({ _export: { complet: true }, campaigns: { c1: { id: 'c1', points: [] } } }));
  await e.waitForSelector('.modale header:text-is("Importer une sauvegarde")');
  assert.equal(await e.textContent('.modale .corps'), 'Erreur lors de la restauration :Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.');
  await e.click('.modale button:text-is("OK")');
  await importer('pas-du-json.json', '{ pas du json');
  await e.waitForSelector('.modale .corps:has-text("Fichier JSON invalide ou corrompu.")');
  await e.click('.modale button:text-is("OK")');
  await importer('plan.json', JSON.stringify({ items: [], projects: ['X'] }));
  await e.waitForSelector('.modale .corps:has-text("Ce fichier est un export de plan d\'actions, pas une sauvegarde complète. Utilisez le fichier généré par \\"↑ Exporter\\".")');
  await e.click('.modale button:text-is("OK")');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  // question v19 : Annuler → rien ; OK → la campagne revient (avec sa photo) ; recommencer → rien de doublé
  const nCampagnes = S.projets.reduce((t, x) => t + x.campagnes.length, 0), nPoints = S.projets.reduce((t, x) => t + x.campagnes.reduce((u, c) => u + c.points.length, 0), 0);
  const question = 'Importer cette sauvegarde ?• ' + nCampagnes + ' campagnes• ' + nPoints + ' points d\'essai• ';
  await importer('essais-backup-' + JOUR + '.json', texte);
  await e.waitForSelector('.modale header:text-is("Importer une sauvegarde")');
  const q = await e.textContent('.modale .corps');
  assert.ok(q.startsWith(question), q.slice(0, 120));
  assert.ok(q.includes('L\'import fusionne avec les données actuelles (le statut le plus avancé gagne, jamais d\'écrasement d\'un point déjà validé/rejeté).'));
  assert.ok(q.endsWith('Chaque campagne, et ses photos, retourne dans le projet de la campagne (pas forcément le projet ouvert).'), q.slice(-140));
  await e.click('.modale button:text-is("Annuler")');
  await e.waitForSelector('.modale', { state: 'detached' });
  await e.waitForTimeout(200);
  assert.equal((await doc()).campagnes.some(c => c.nom === 'SAT pompes'), false, 'Annuler : rien ne change');
  assert.equal(await e.evaluate(() => AP2.magasin.file().length), 0);
  await importer('essais-backup-' + JOUR + '.json', texte);
  await e.waitForSelector('.modale header:text-is("Importer une sauvegarde")');
  await e.click('.modale button:text-is("OK")');
  await e.waitForFunction(n => [...document.querySelectorAll('#ess-campagne option')].some(o => o.textContent.startsWith(n)), 'SAT pompes', { timeout: 10000 });
  await synchro();
  const apres = await serveur(), satR = apres.campagnes.find(c => c.nom === 'SAT pompes');
  assert.equal(satR.id, sat.id, 'même campagne, même id');
  assert.equal(satR.points[0].etude.photos.length, 1, 'sa photo revient');
  assert.ok(satR.points[0].etude.photos[0].origine, 'photo reprise sous son origine');
  const sig = JSON.stringify(apres.campagnes.map(c => [c.id, c.points.length, c.points.map(p => p.etude.photos.length)]));
  await importer('essais-backup-' + JOUR + '.json', texte);
  await e.waitForSelector('.modale header:text-is("Importer une sauvegarde")');
  await e.click('.modale button:text-is("OK")');
  await e.waitForSelector('.modale', { state: 'detached' });
  await e.waitForTimeout(400);
  await synchro();
  assert.equal(JSON.stringify((await serveur()).campagnes.map(c => [c.id, c.points.length, c.points.map(p => p.etude.photos.length)])), sig, 'recommencer : rien de doublé');
  await e.close();
}
{
  // Rôle lecture : ↑ Exporter reste (un téléchargement n'écrit rien) ; ni 🤖 ni ↓
  const l = await page('terrain', 1280, 'essais');
  await l.waitForSelector('#ess-projet');
  await l.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await l.waitForSelector('.ess-carte');
  await l.evaluate(() => { AP2.ctx.moi.role = 'lecture'; AP2.ctx.aller(location.hash.slice(1)); });
  await l.waitForSelector('.vue-essais.lecture .ess-carte');
  assert.equal(await l.locator('#ess-ia, #ess-importer, #ess-fichier').count(), 0, 'lecture : ni 🤖 ni ↓');
  await l.click('#ess-plus');
  const [tele] = await Promise.all([l.waitForEvent('download'), l.click('#ess-exporter')]);
  assert.match(tele.suggestedFilename(), /^essais-backup-\d{4}-\d\d-\d\d\.json$/);
  assert.equal(await l.evaluate(() => AP2.magasin.file().length), 0, 'rien n\'est écrit');
  await l.close();
}
{
  // Téléphone 390 px : la boîte 🤖 tient dans l'écran, sans défilement horizontal, cibles de 44 px
  const m = await page('terrain', 390, 'essais');
  await m.waitForSelector('#ess-projet');
  await m.selectOption('#ess-projet', { label: '24-117 · TRAITEMENT EAUX' });
  await m.waitForSelector('.ess-carte');
  await m.click('#ess-plus');
  await m.click('#ess-ia');
  await m.waitForSelector('.modale.ess-ia-boite');
  await m.click('#ess-ia-voir');
  await m.fill('#ess-ia-coller', '{"campaign":{"name":"' + 'Campagne au nom très long '.repeat(4) + '","points":[{"title":"P"}]}}');
  await m.waitForSelector('.ess-ia-apercu');
  assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 390, 'rien ne déborde à 390 px');
  const boite = await m.evaluate(() => { const r = document.querySelector('.modale.ess-ia-boite').getBoundingClientRect(); return [r.left >= 0, r.right <= 390, document.querySelector('.modale.ess-ia-boite').scrollWidth <= document.querySelector('.modale.ess-ia-boite').clientWidth]; });
  assert.deepEqual(boite, [true, true, true], 'boîte dans l\'écran');
  const petits = await m.evaluate(() => [...document.querySelectorAll('.ess-ia-boite .btn, .ess-ia-boite header .ess-aide')].filter(x => x.getBoundingClientRect().height < 44 && !x.classList.contains('ess-aide')).map(x => x.textContent));
  assert.deepEqual(petits, [], 'cibles de 44 px');
  assert.equal(await m.evaluate(() => getComputedStyle(document.querySelector('#ess-ia-coller')).fontSize), '16px', 'champ à 16 px (pas de zoom iOS)');
  await shot(m, '41-essais-e7-telephone');
  await m.close();
}

await b.close();
assert.deepEqual(erreurs, []);
console.log('✓ parcours d\'interface bureau + terrain');
