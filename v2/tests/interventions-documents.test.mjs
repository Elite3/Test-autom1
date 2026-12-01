// Interventions, tranche T5 : documents (mise en page v19 de la fiche client et du rapport complet) et file des dépôts
// Drive (v19 apDeposerImpression_ : gardé sur l'appareil, renvoyé au retour du réseau, une réimpression remplace l'entrée
// en attente, échec définitif avec « Réessayer », projet archivé). Les gestes de l'écran (🖨, 📤, 🖼) sont parcourus dans
// interface.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { serveur, ouvert, onglet, couper, retablir, vider, j } from './navigateur.mjs';

const lire = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/** interventions-docs.js exécuté avec les règles partagées et une lecture de photos simulée. */
function docs(photosDispo = {}) {
  const ctx = { window: {}, Promise, console };
  ctx.window.AP2 = { photos: { lire: (c, p, id, dom) => Promise.resolve(dom === 'interventions' ? photosDispo[id] || null : null), reduire: (d) => Promise.resolve(d + '#r') } };
  vm.createContext(ctx);
  vm.runInContext(lire('partage/interventions.js') + '\nwindow.INTERVENTIONS_ = INTERVENTIONS_; var INTERVENTIONS_ = window.INTERVENTIONS_;', ctx);
  vm.runInContext('var AP2 = window.AP2;' + lire('app/noyau/interventions-docs.js'), ctx);
  return { D: ctx.window.AP2.interventionsDocs, R: ctx.window.INTERVENTIONS_ };
}
const FICHE = {
  id: 'int-1', numero: 'INT-2026-004', date: '2026-11-28', site: 'Bassin d\'aération', projetLigne: 'Ligne 2', titre: 'Défaut <LT-101>', duree: 150, statut: 'a-suivre',
  intervenant: 'Damien (AutoPilot)', heureAppel: '07:40', heureArrivee: '', heureFin: '10:15', equipement: '',
  etat: 'Mesure figée\nà 2,30 m', objectif: 'Rétablir une mesure fiable.', technique: '', programmation: 'Bloc FB12 modifié', alerte: 'Capteur provisoire', etatFinal: 'provisoire',
  suiteQuoi: 'Remplacer le capteur', suiteQui: '', suiteQuand: '2026-12-05', rex: 'Toujours vérifier la sonde', photos: [{ id: 'pho-1', legende: 'Sonde encrassée' }, { id: 'pho-2', legende: '' }],
  creeLe: '2026-11-28T08:00:00.000Z'
};

test('D1 : rapport d\'intervention, mise en page v19 (en-tête, cartouche de 8 lignes, état final, blocs remplis, suite, photos, visas, pied) sans REX', () => {
  const { D } = docs();
  const h = D.fiche(FICHE, { images: { 'pho-1': 'data:image/jpeg;base64,AAA' }, maintenant: new Date(2026, 10, 30, 9, 5) });
  assert.match(h, /<title>Rapport d’intervention INT-2026-004 — Défaut &lt;LT-101&gt;<\/title>/);
  assert.match(h, /<h1>Rapport d’intervention n° INT-2026-004<\/h1><div class="sous">Défaut &lt;LT-101&gt;<\/div>/);
  assert.match(h, /@page\{size:A4;margin:14mm 14mm 16mm;@bottom-center\{content:"Rapport d’intervention n° INT-2026-004 du 28\/11\/2026 — édité le 30\/11\/2026 à 09:05" " · page " counter\(page\) " \/ " counter\(pages\)/);
  assert.match(h, /body\{font:10\.5pt\/1\.45 /);
  assert.match(h, /border-bottom:4px solid #cfd4da/, 'sans charte : couleur neutre v19');
  const lignes = [...h.matchAll(/<tr><th>([^<]+)<\/th><td>(.*?)<\/td><\/tr>/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(lignes.slice(0, 8), [
    ['Client / site', 'Bassin d&#39;aération'.replace('&#39;', '\'')], ['Projet / ligne', 'Ligne 2'], ['Date', '28/11/2026'], ['Intervenant', 'Damien (AutoPilot)'],
    ['Heures', 'appel 07:40 · fin 10:15'], ['Durée', '2 h 30'], ['Équipement / référence', '<span class="vide">—</span>'], ['Statut de la fiche', 'À suivre']]);
  assert.match(h, /<div class="etat moyen">État final : En service avec une solution provisoire<\/div>/);
  assert.deepEqual([...h.matchAll(/<div class="b ([a-z]*)"><h3>([^<]+)<\/h3>/g)].map(m => m[2] + (m[1] ? '/' + m[1] : '')),
    ['État observé à l’arrivée', 'Objectif', 'Modifications logicielles', '⚠ Point d’attention/al'], 'blocs remplis seulement, dans l\'ordre v19');
  assert.match(h, /<p>Mesure figée<br>à 2,30 m<\/p>/);
  assert.match(h, /<div class="suite"><b>Suite à donner :<\/b> Remplacer le capteur — <b>par<\/b> <span class="vide">qui \?<\/span> — <b>pour le<\/b> 05\/12\/2026<\/div>/);
  assert.match(h, /<div class="ph"><figure><img src="data:image\/jpeg;base64,AAA"><figcaption>Sonde encrassée<\/figcaption><\/figure><\/div>/, 'photo chargée seulement, avec sa légende');
  assert.match(h, /<table class="visas"><tr><th>Pour le client<\/th><th>Pour l’intervenant<\/th><\/tr><tr><td>Nom : <br>Date : <div class="cadre"><\/div><\/td><td>Nom : Damien \(AutoPilot\)<br>Date :/);
  assert.match(h, /<div class="pied">Rapport d’intervention n° INT-2026-004 du 28\/11\/2026 — édité le 30\/11\/2026 à 09:05<\/div><\/body><\/html>$/);
  assert.match(h, /@media print\{html\.mb \.pied\{display:none\}\}/);
  assert.doesNotMatch(h, /Toujours vérifier la sonde|Retour d/, 'le REX n\'est jamais sur la fiche client');
  assert.doesNotMatch(lire('app/noyau/interventions-docs.js'), /<\/script/i, 'pas de </script littéral dans un JS inliné');
});

test('D1 : variantes v19 — sans n°, état final vide (tirets), suite « aucune. » ou « non précisée », sans objet, sans photo', () => {
  const { D } = docs();
  const vide = { id: 'int-2', numero: '', date: '', titre: '', statut: 'terminee', etatFinal: '', photos: [] };
  const h = D.fiche(vide, { maintenant: new Date(2026, 0, 2, 3, 4) });
  assert.match(h, /<h1>Rapport d’intervention n° \(sans n°\)<\/h1><div class="sous">Sans objet<\/div>/);
  assert.match(h, /content:"Rapport d’intervention n° \(sans n°\) — édité le 02\/01\/2026 à 03:04"/, 'pas de « du … » sans date');
  assert.match(h, /<div class="etat vide">État final : État final non précisé<\/div>/);
  assert.match(h, /<b>Suite à donner :<\/b> <span class="vide">non précisée<\/span>/);
  assert.doesNotMatch(h, /<div class="ph">/);
  assert.match(D.fiche({ ...vide, etatFinal: 'service' }), /<div class="etat ok">État final : Installation remise en service<\/div>[\s\S]*<b>Suite à donner :<\/b> aucune\./);
  assert.match(D.fiche({ ...vide, etatFinal: 'service', statut: 'a-suivre' }), /<span class="vide">non précisée<\/span>/, 'À suivre : jamais « aucune. »');
  assert.match(D.fiche({ ...vide, etatFinal: 'arret' }), /<div class="etat ko">État final : Installation à l’arrêt — intervention à poursuivre<\/div>/);
});

test('D2 / D3 : rapport complet de la liste filtrée, mise en page v19, REX compris (choix 3), filtres dits (V4), 2e ligne (V13), pied de secours (V12)', () => {
  const { D, R } = docs();
  const autre = { id: 'int-3', numero: 'INT-2026-001', date: '', titre: '', statut: 'terminee', duree: 30, photos: [], etatFinal: 'service' };
  const l = R.filtrer([autre, FICHE], {}, '2026-11-30');
  const h = D.rapport(l, { site: 'Bassin d\'aération', filtres: R.texteFiltres({ statut: 'a-suivre', periode: '30', q: ' LT ', site: 'Bassin d\'aération' }), images: { 'pho-2': 'data:x' }, aujourdhui: '2026-11-30' });
  assert.match(h, /<title>Interventions — Bassin d'aération<\/title>/);
  assert.match(h, /<h1>Interventions — Bassin d'aération<\/h1><div class="head">2 intervention\(s\) &middot; 3 h cumulées &middot; export du 30\/11\/2026 &middot; filtres : statut À suivre, 30 derniers jours, recherche « LT »<\/div>/);
  assert.match(h, /max-width:820px;/); assert.match(h, /font-size:14px;/);
  assert.match(h, /@page\{margin:15mm 15mm 17mm;@bottom-center\{content:"Interventions — Bassin d'aération — export du 30\/11\/2026" " · page "/);
  assert.deepEqual([...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map(m => m[1]), ['28/11/2026 — Défaut &lt;LT-101&gt;', 'Sans date — Sans titre'], 'date décroissante ; « Sans date », « Sans titre »');
  assert.match(h, /<p class="meta"><b>Site :<\/b> Bassin d'aération &middot; <b>Projet :<\/b> Ligne 2 &middot; <b>Durée :<\/b> 2 h 30 &middot; <b>Statut :<\/b> À suivre<\/p>/);
  assert.match(h, /<p class="meta"><b>N° :<\/b> INT-2026-004 &middot; <b>Intervenant :<\/b> Damien \(AutoPilot\) &middot; <b>Heures :<\/b> appel 07:40 · fin 10:15 &middot; <b>État final :<\/b> En service avec une solution provisoire &middot; <b>Suite :<\/b> Remplacer le capteur — pour le 05\/12\/2026<\/p>/);
  const sec = h.split('<section>')[1];
  assert.deepEqual([...sec.matchAll(/<div class="b ([a-z]*)"><h3>([^<]+)<\/h3>/g)].map(m => m[2] + (m[1] ? '/' + m[1] : '')),
    ['État observé', 'Objectif', 'Programmation', '⚠ Point d\'attention/al', '💡 Retour d\'expérience/rx']);
  assert.match(sec, /<figure><img src="data:x"><\/figure>/);
  assert.match(h, /figure\{margin:0;max-width:250px;/);
  assert.match(h, /<p class="meta"><b>Durée :<\/b> 30 min &middot; <b>Statut :<\/b> Terminée<\/p><p class="meta"><b>N° :<\/b> INT-2026-001 &middot; <b>État final :<\/b> Installation remise en service<\/p>/);
  assert.match(h, /<div class="pied">Interventions — Bassin d'aération — export du 30\/11\/2026<\/div><\/body><\/html>$/);
  assert.match(h, /@media print\{body\{padding:0;\}html\.mb \.pied\{display:none;\}\}/);
  assert.equal(D.rapport([], {}), '', 'liste vide : rien');
  const sans = D.rapport([autre], { aujourdhui: '2026-11-30' });
  assert.match(sans, /<title>Interventions<\/title>/); assert.match(sans, /export du 30\/11\/2026<\/div>/, 'sans filtre : rien d\'ajouté');
});

/** Feuille de style d'un document : une seule, sans « < » (sinon un « </style> » saisi la fermerait ; « > » y est un sélecteur). */
function uneSeuleFeuille(h, quoi) {
  assert.equal((h.match(/<\/style/gi) || []).length, 1, quoi + ' : une seule fin de feuille de style');
  const css = h.slice(h.indexOf('<style>') + 7, h.search(/<\/style/i));
  assert.doesNotMatch(css, /</, quoi + ' : pas de « < » dans la feuille de style');
  assert.doesNotMatch(h, /<svg/i, quoi + ' : aucun élément ajouté');
}
/** Texte du pied d'une règle @page, tel que le navigateur le lit (échappements CSS résolus). */
const piedCss = h => h.match(/@bottom-center\{content:("(?:[^"\\]|\\.)*")/)[1].slice(1, -1)
  .replace(/\\([0-9a-fA-F]{1,6}) ?/g, (m, x) => String.fromCodePoint(parseInt(x, 16))).replace(/\\(.)/g, '$1');

test('pied des documents : un n° ou un site saisi avec « </style><svg onload=…> » n\'ajoute aucun élément, le pied garde le texte saisi', () => {
  const { D, R } = docs();
  const piege = '</style><svg onload=parent.__pwn=1>';
  const h = D.fiche({ ...FICHE, numero: piege }, { maintenant: new Date(2026, 10, 30, 9, 5) });
  uneSeuleFeuille(h, 'D1');
  assert.equal(piedCss(h), 'Rapport d’intervention n° ' + piege + ' du 28/11/2026 — édité le 30/11/2026 à 09:05');
  assert.match(h, /<h1>Rapport d’intervention n° &lt;\/style&gt;&lt;svg onload=parent\.__pwn=1&gt;<\/h1>/);
  const r = D.rapport(R.filtrer([{ ...FICHE, site: piege }], {}, '2026-11-30'), { site: piege, aujourdhui: '2026-11-30' });
  uneSeuleFeuille(r, 'D2 / D3');
  assert.equal(piedCss(r), 'Interventions — ' + piege + ' — export du 30/11/2026');
  // CR du Suivi (même motif de pied)
  const ctx = { window: {}, localStorage: { getItem: () => null }, addEventListener: () => {} };
  ctx.window = ctx;
  ctx.AP2 = { ui: { esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }, icone: () => '', magasin: {} };
  vm.createContext(ctx);
  vm.runInContext(lire('app/noyau/chantier-ui.js'), ctx);
  const cr = ctx.AP2.chantierUI.documentImprimable('CR', '<p>x</p>', 'CR n°1 — ' + piege);
  uneSeuleFeuille(cr, 'CR');
  assert.equal(piedCss(cr), 'CR n°1 — ' + piege);
});

test('texteFiltres : statut, période, recherche (le site est déjà dans le titre)', () => {
  const { R } = docs();
  assert.equal(R.texteFiltres({}), '');
  assert.equal(R.texteFiltres({ site: 'X' }), '');
  assert.equal(R.texteFiltres({ periode: '365' }), 'filtres : 12 derniers mois');
  assert.equal(R.texteFiltres({ statut: 'terminee', q: 'pompe' }), 'filtres : statut Terminée, recherche « pompe »');
});

test('images des photos : appareil sinon serveur (domaine interventions), réduites ; une photo absente est comptée', async () => {
  const { D } = docs({ 'pho-1': 'data:a' });
  const r = j(await D.images('24-117', 'p', [FICHE]));
  assert.deepEqual(r, { images: { 'pho-1': 'data:a#r' }, manquantes: 1 });
});

/* ---------- File des dépôts (noyau/depots.js) sur le vrai serveur ---------- */
const NOYAU = ['noyau/depots.js'];
function rapports(srv) {
  const racine = srv.env.ctx.DriveApp.getFolderById(srv.env.script.getProperty('AP2_RACINE_ID'));
  try { return racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Interventions').next().getFoldersByName('Rapports').next().fichiers.filter(f => !f.corbeille && !(f.isTrashed && f.isTrashed())); } catch (e) { return []; }
}
const entree = (srv, x = {}) => ({ cle: 'interventions|24-117/' + srv.prj + '|interventions-fiche-TRAITEMENT-INT-2026-001-', domaine: 'interventions', code: '24-117', projet: srv.prj,
  genre: 'fiche', numero: 'INT-2026-001', jour: '2026-11-30', html: '<h1>Fiche 1</h1>', nom: 'interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30', ou: 'Interventions/Rapports', ...x });

test('dépôt en ligne : PDF dans Interventions/Rapports, bandeau vert v19, rien ne reste dans la file', async () => {
  const srv = serveur();
  const o = await ouvert(srv, { noyau: NOYAU });
  const r = j(await o.D.deposer(entree(srv)));
  assert.equal(r.etat, 'ok');
  assert.deepEqual(rapports(srv).map(f => f.getName()), ['interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30.pdf']);
  await vider();
  assert.deepEqual(j(await o.D.enAttente()), []);
  assert.deepEqual(j(o.D.bandeaux()), [{ texte: '✓ PDF déposé dans Interventions/Rapports (interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30.pdf)', genre: 'ok', reessayer: false }]);
});

test('hors ligne : gardé sur l\'appareil (bandeau rouge v19), une réimpression remplace l\'entrée, déposé tout seul au retour du réseau', async () => {
  const srv = serveur();
  const o = await ouvert(srv, { noyau: NOYAU });
  couper(o);
  const r = j(await o.D.deposer(entree(srv)));
  assert.equal(r.etat, 'attente');
  assert.deepEqual(j(o.D.bandeaux()), [{ texte: '⚠ « interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30 » pas encore déposé dans Interventions/Rapports : hors ligne. Gardé sur cet appareil, renvoyé tout seul au retour du réseau.', genre: 'ko', reessayer: false }]);
  await o.D.deposer(entree(srv, { html: '<h1>Fiche 1 réimprimée</h1>' }));
  assert.equal(j(await o.D.enAttente()).length, 1, 'même série : une seule entrée en attente');
  assert.equal(o.reseau.journal.filter(x => x.a === 'deposer').length, 0, 'rien n\'est parti');
  await retablir(o); await vider(60);
  const f = rapports(srv);
  assert.equal(f.length, 1);
  assert.match(String(f[0].contenu), /Fiche 1 réimprimée/, 'c\'est la dernière impression qui est déposée');
  assert.deepEqual(j(await o.D.enAttente()), []);
  assert.deepEqual(j(o.D.bandeaux()).map(b => b.genre), ['ok'], 'le bandeau rouge est remplacé par le vert');
});

test('page fermée hors ligne : le dépôt survit au rechargement et part au démarrage suivant', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { noyau: NOYAU, ls, stock });
  couper(o);
  await o.D.deposer(entree(srv));
  assert.equal(rapports(srv).length, 0);
  const o2 = onglet(srv, { noyau: NOYAU, ls, stock });
  await o2.M.demarrer(); await vider(60);
  assert.equal(rapports(srv).length, 1);
  assert.deepEqual(j(await o2.D.enAttente()), []);
});

test('réponse perdue : gardé, renvoyé une fois de plus sans doublon (le serveur remplace le fichier du même nom)', async () => {
  const srv = serveur();
  let perdre = true;
  const o = await ouvert(srv, { noyau: NOYAU, reseau: { perdreReponse: (d, a) => a === 'deposer' && perdre } });
  const r = j(await o.D.deposer(entree(srv)));
  assert.equal(r.etat, 'attente');
  assert.equal(j(await o.D.enAttente()).length, 1);
  perdre = false;
  await retablir(o); await vider(60);
  assert.deepEqual(rapports(srv).map(f => f.getName()), ['interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30.pdf']);
  assert.deepEqual(j(await o.D.enAttente()), []);
});

test('refus du serveur : bandeau « pas déposé … : cause » avec Réessayer, l\'entrée quitte la file ; projet archivé : bandeau ℹ', async () => {
  const srv = serveur();
  const o = await ouvert(srv, { noyau: NOYAU });
  const r = j(await o.D.deposer(entree(srv, { jour: 'hier' })));
  assert.equal(r.etat, 'echec');
  assert.deepEqual(j(o.D.bandeaux()), [{ texte: '⚠ « interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30 » pas déposé dans Interventions/Rapports : Jour du dépôt invalide (attendu AAAA-MM-JJ).', genre: 'ko', reessayer: true }]);
  await vider();
  assert.deepEqual(j(await o.D.enAttente()), []);
  const rev = srv.appel('affaires', 'lire', { code: '24-117' }).r.rev;
  srv.appel('affaires', 'archiverProjet', { code: '24-117', projet: srv.prj, rev, op: 'op-archive-1' });
  const a = j(await o.D.deposer(entree(srv)));
  assert.equal(a.etat, 'refus');
  const b = j(o.D.bandeaux());
  assert.equal(b[b.length - 1].genre, 'info');
  // v19 apDeposerImpression_ : nom sans extension (comme les autres bandeaux), « : rien n’est déposé dans le Drive. »
  assert.equal(b[b.length - 1].texte, 'ℹ Pas de dépôt de « interventions-fiche-TRAITEMENT-INT-2026-001-2026-11-30 » : le projet « TRAITEMENT » est archivé : rien n’est déposé dans le Drive.');
  assert.equal(rapports(srv).length, 0);
});

// ---------- T7 : D4 Markdown, D5 REX, D6 CSV (v19 exportMarkdown, exportRex, exportCsv) ----------
const AUTRE = { id: 'int-3', numero: '', date: '', site: '', projetLigne: '', titre: '', duree: null, statut: 'en-cours', etat: '', rex: '', alerte: '', photos: [] };

test('D4 Markdown : en-tête v19 (titre, total, jour, filtres dits), « --- » et « ## jj/mm/aaaa — Objet » par fiche, méta v19 puis 2e ligne (V13), rubriques en gras dans l\'ordre', () => {
  const { D } = docs();
  assert.equal(D.markdown([], { aujourdhui: '2026-11-30' }), '', 'liste vide : rien');
  const m = D.markdown([FICHE, AUTRE], { site: 'Bassin d\'aération', filtres: 'filtres : statut À suivre', aujourdhui: '2026-11-30' });
  assert.equal(m.split('\n---\n')[0], '# Interventions — Bassin d\'aération\n\n_2 intervention(s) · 2 h 30 cumulées · export du 30/11/2026 · filtres : statut À suivre_\n');
  const [, f1, f2] = m.split('\n---\n');
  assert.equal(f1, '\n## 28/11/2026 — Défaut <LT-101>\n\n**Site :** Bassin d\'aération · **Projet :** Ligne 2 · **Durée :** 2 h 30 · **Statut :** À suivre\n\n' +
    '**N° :** INT-2026-004 · **Intervenant :** Damien (AutoPilot) · **Heures :** appel 07:40 · fin 10:15 · **État final :** En service avec une solution provisoire · **Suite :** Remplacer le capteur — pour le 05/12/2026\n' +
    '\n**État observé**\n\nMesure figée\nà 2,30 m\n\n**Objectif**\n\nRétablir une mesure fiable.\n\n**Programmation**\n\nBloc FB12 modifié\n\n**⚠ Point d\'attention**\n\nCapteur provisoire\n\n**💡 Retour d\'expérience**\n\nToujours vérifier la sonde\n');
  assert.equal(f2, '\n##  — Sans titre\n\n**Statut :** En cours\n', 'v19 : pas de « Sans date », seul le statut est toujours dit, pas de 2e ligne vide');
});

test('D5 REX : seulement les fiches au REX rempli ; « ## Objet | Sans titre », « _date · site · projet_ », Contexte, REX, « > ⚠ alerte »', () => {
  const { D } = docs();
  assert.deepEqual(j(D.rex([AUTRE], { aujourdhui: '2026-11-30' })), { texte: '', n: 0 }, 'aucun REX renseigné');
  const sansTitre = { ...AUTRE, id: 'int-4', rex: 'Noter les repères', date: '2026-11-02' };
  const r = D.rex([FICHE, AUTRE, sansTitre], { aujourdhui: '2026-11-30' });
  assert.equal(r.n, 2);
  assert.equal(r.texte, '# Retours d\'expérience\n\n_2 fiche(s) · export du 30/11/2026_\n' +
    '\n---\n\n## Défaut <LT-101>\n\n_28/11/2026 · Bassin d\'aération · Ligne 2_\n\n**Contexte :** Mesure figée\nà 2,30 m\n\nToujours vérifier la sonde\n\n> ⚠ Capteur provisoire\n' +
    '\n---\n\n## Sans titre\n\n_02/11/2026_\n\nNoter les repères\n');
});

test('D6 CSV : BOM, « ; », en-tête et valeurs entre guillemets (guillemet doublé), CRLF, date ISO, 0 sans durée, statut en libellé, « oui » ou vide', () => {
  const { D } = docs();
  assert.equal(D.csv([]), '');
  const c = D.csv([{ ...FICHE, titre: 'Défaut "LT-101"' }, AUTRE]);
  assert.equal(c, '﻿"Date";"Site";"Projet";"Objet";"Duree_min";"Statut";"Alerte";"REX"\r\n' +
    '"2026-11-28";"Bassin d\'aération";"Ligne 2";"Défaut ""LT-101""";"150";"À suivre";"oui";"oui"\r\n' +
    '"";"";"";"";"0";"En cours";"";""');
});
