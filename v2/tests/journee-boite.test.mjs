// « 🖨 Ma journée », version à jour (tranche J2) sur le banc navigateur (vrai serveur, vrais magasin.js et journee.js) :
// v19 mjImprimer_ + synAJour_ (envois attendus 8 s au plus, puis relecture), écarts Q3 (copie de l'appareil, dite en tête),
// Q4 (saisies de la file, sans les ops automatiques), Q8 (affaires non préchargées lues en ligne), F5 (second clic ignoré).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serveur, onglet, ouvert, couper, retablir, vider, attendre, j, etatsFile } from './navigateur.mjs';

const NOYAU = ['noyau/journee.js'];
const CTX = { affaire: () => '', domaine: () => true };
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
/** Les minuteries du banc sont détachées (unref) : on garde le processus en vie le temps d'une attente du noyau. */
const vivant = (p) => { const t = setInterval(() => {}, 20); return Promise.resolve(p).finally(() => clearInterval(t)); };
const preparer = (o, qui = '') => vivant(o.AP2.journee.preparer(CTX, qui));
const textes = (m) => m.projets.flatMap(p => p.lignes.map(l => p.nom + ' | ' + l.etiquette + ' | ' + l.quoi));
/** Serveur avec un second projet (BOUES) dans 24-117 et son action, pour les écritures d'un collègue. */
function serveur2() {
  const srv = serveur();
  const a = srv.appel('affaires', 'lire', { code: '24-117' }).r;
  srv.prjB = srv.appel('affaires', 'ajouterProjet', { code: '24-117', rev: a.rev, nom: 'Boues', op: 'op-projet-boues' }).r.projets[1].id;
  srv.ecrire = (prj, x, op) => {
    const rev = srv.appel('chantier', 'lire', { code: '24-117', projet: prj }).r.rev;
    const r = srv.appel('chantier', 'appliquer', Object.assign({ code: '24-117', projet: prj, rev, op }, x));
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.r;
  };
  return srv;
}

test('saisie en attente : elle part (M.forcer), puis les projets sont relus, avant que la feuille soit faite', async () => {
  const srv = serveur2();
  const f = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-mj-fiche', operation: 'creerFiche', date: aujourdhui(), numero: 'INT-2026-001', creeLe: new Date().toISOString(), titre: 'Pompe P-12' }).r.fiches[0].id;
  const o = await ouvert(srv, { noyau: NOYAU });
  // saisie retenue (frappe en cours dans une fiche) : elle n'est pas encore partie
  await o.M.appliquer('interventions', '24-117', srv.prj, { operation: 'modifierFiche', id: f, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } }, { retenir: 60000 });
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'attente']]);
  o.reseau.journal.length = 0;
  const r = await preparer(o);
  const jl = o.reseau.journal.map(x => x.a + ':' + x.code);
  const envoi = jl.indexOf('appliquer:ok'), relu = jl.lastIndexOf('tout:ok');
  assert.ok(envoi >= 0, 'la saisie est partie : ' + jl.join(' '));
  assert.ok(relu > envoi, 'puis les projets ont été relus : ' + jl.join(' '));
  assert.deepEqual(etatsFile(o), [], 'plus rien dans la file');
  assert.match(textes(r.modele).join('\n'), /TRAITEMENT \| Intervention à suivre \| Pompe P-12/);
  assert.match(r.modele.quand, /^Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données lues à \d\d:\d\d$/, 'aucune saisie « pas encore envoyée »');
  assert.match(r.html, /Feuille de route/);
  assert.equal(srv.interv().fiches[0].statut, 'a-suivre');
});

test('envoi trop lent : on n\'attend pas plus que le plafond (8 s), on relit quand même, et l\'envoi pas fini est dit en tête', async () => {
  const srv = serveur2();
  const f = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-mj-fiche-lente', operation: 'creerFiche', date: aujourdhui(), numero: 'INT-2026-001', creeLe: new Date().toISOString(), titre: 'Pompe P-12' }).r.fiches[0].id;
  const o = await ouvert(srv, { noyau: NOYAU, reseau: { delai: (d, a) => (a === 'appliquer' ? 2500 : 1) } });
  o.AP2.journee.delais.envoi = 300;   // le plafond v19 de 8 s, réduit pour le test
  // saisie retenue : M.forcer la fait partir, mais le serveur met 2,5 s à répondre
  await o.M.appliquer('interventions', '24-117', srv.prj, { operation: 'modifierFiche', id: f, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } }, { retenir: 60000 });
  // un collègue écrit sur un autre projet : seule une relecture l'apporte (celle de fin d'envoi arriverait trop tard)
  srv.ecrire(srv.prjB, { operation: 'ajouterAction', texte: 'Ajout du collègue', echeance: aujourdhui() }, 'op-collegue-mj2');
  const t0 = Date.now();
  const r = await preparer(o);
  assert.ok(Date.now() - t0 < 2000, 'pas d\'attente de l\'envoi au-delà du plafond (' + (Date.now() - t0) + ' ms)');
  const t = textes(r.modele).join('\n');
  assert.match(t, /BOUES \| Aujourd’hui \| Ajout du collègue/, 'les projets ont été relus');
  // l'envoi parti n'a pas fini : la saisie n'est ni sur la copie relue ni encore sur le serveur, la feuille le dit (v19)
  assert.doesNotMatch(t, /Pompe P-12/);
  assert.match(r.modele.quand, /— données lues à \d\d:\d\d — ⚠ 1 saisie en cours d’envoi n’y figure pas$/);
  await vivant(attendre(2700)); await vivant(vider());
  assert.deepEqual(etatsFile(o), [], 'l\'envoi a fini plus tard');
  assert.equal(srv.interv().fiches[0].statut, 'a-suivre');
});

test('envoi déjà en cours (M.forcer rend { enCours }) : on attend sa fin, dans le même plafond', async () => {
  const srv = serveur2();
  const o = await ouvert(srv, { noyau: NOYAU, reseau: { delai: (d, a) => (a === 'appliquer' ? 400 : 1) } });
  couper(o);
  await o.M.appliquer('chantier', '24-117', srv.prj, { operation: 'ajouterAction', texte: 'Saisie hors ligne', echeance: aujourdhui() });
  o.reseau.coupe = false;
  o.M.sonder();                     // retour du réseau : le tour de synchronisation part
  await vivant(attendre(20));
  assert.equal(o.M.etat().synchro, true, 'un tour de synchronisation tourne');
  const r = await preparer(o);
  assert.deepEqual(etatsFile(o), [], 'l\'envoi en cours a été attendu');
  assert.doesNotMatch(r.modele.quand, /⚠/);
  assert.match(textes(r.modele).join('\n'), /Saisie hors ligne/);
});

test('relecture impossible (serveur en panne) : la feuille est faite sur la copie de l\'appareil, et le dit en tête', async () => {
  const srv = serveur2();
  srv.ecrire(srv.prj, { operation: 'ajouterAction', texte: 'Action du jour', responsable: 'Paul', echeance: aujourdhui() }, 'op-mj-jour-1');
  const o = await ouvert(srv, { noyau: NOYAU });
  srv.env.etat.apresLecture = () => { throw new Error('Drive indisponible'); };
  const r = await preparer(o);
  assert.equal(o.M.etat().enLigne, true);
  assert.match(r.modele.quand, /^Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données de cet appareil, lues à \d\d:\d\d — relecture impossible : .*Drive indisponible$/);
  assert.match(textes(r.modele).join('\n'), /Action du jour/, 'feuille faite quand même (Q3)');
  assert.match(r.html, /relecture impossible/);
});

test('hors ligne : aucun appel au serveur, feuille de la copie de l\'appareil, « hors ligne » en tête', async () => {
  const srv = serveur2();
  srv.ecrire(srv.prj, { operation: 'ajouterAction', texte: 'Action du jour', echeance: aujourdhui() }, 'op-mj-jour-2');
  const o = await ouvert(srv, { noyau: NOYAU });
  couper(o);
  o.reseau.journal.length = 0;
  const r = await preparer(o, 'Paul');
  assert.deepEqual(o.reseau.journal, [], 'rien n\'a été demandé au serveur');
  assert.match(r.modele.quand, /^Imprimée le \d\d\/\d\d\/\d{4} à \d\d:\d\d — données de cet appareil, lues à \d\d:\d\d — hors ligne$/);
  assert.equal(r.modele.filtre, 'Paul');
  assert.match(r.html, /Lignes de @Paul/);
  assert.match(textes(r.modele).join('\n'), /Action du jour/, 'ligne sans responsable gardée par le filtre');
});

test('décomptes de la file : saisies non envoyées sans les ops automatiques, conflits et refus « à résoudre »', async () => {
  const srv = serveur2();
  const b = srv.ecrire(srv.prjB, { operation: 'ajouterAction', texte: 'Action B' }, 'op-mj-action-b').actions[0].id;
  const o = await ouvert(srv, { noyau: NOYAU });
  // une saisie refusée (l'action a été supprimée par un collègue pendant la coupure)
  couper(o);
  await o.M.chantierAppliquer('24-117', srv.prjB, { operation: 'terminerAction', id: b });
  srv.ecrire(srv.prjB, { operation: 'supprimerAction', id: b }, 'op-collegue-mj-suppr');
  await vivant(retablir(o));
  assert.deepEqual(etatsFile(o), [['terminerAction', 'refusee']]);
  // hors ligne : deux saisies et une op automatique (« À valider » posé par l'appareil)
  couper(o);
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'ajouterAction', texte: 'Une' });
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'ajouterAction', texte: 'Deux' });
  await o.M.appliquer('chantier', '24-117', srv.prj, { operation: 'validerParInterventions', id: srv.act, fiches: ['int-mj-1'], auto: true });
  assert.equal(o.M.file().length, 4);
  const r = await preparer(o);
  assert.match(r.modele.quand, /— hors ligne — ⚠ 2 saisies de cet appareil pas encore envoyées : elles figurent ici, pas encore chez les autres — ⚠ 1 saisie à résoudre \(conflit ou refus\) : voir Synchronisation$/);
});

test('affaire non préchargée : lue au serveur avant la feuille en ligne ; hors ligne, dite illisible (jamais vide)', async () => {
  const srv = serveur2();
  srv.env.ctx.Affaires_.PRECHARGE_MAX = 1;
  assert.equal(srv.appel('affaires', 'creer', { code: '25-031', nom: 'Usine d\'eau' }).ok, true);
  const p = srv.appel('affaires', 'ajouterProjet', { code: '25-031', rev: 1, nom: 'Filtration', op: 'op-projet-filtration' }).r.projets[0].id;
  assert.equal(srv.appel('chantier', 'appliquer', { code: '25-031', projet: p, rev: 0, op: 'op-mj-filtres', operation: 'ajouterAction', texte: 'Laver les filtres', echeance: aujourdhui() }).ok, true);
  await attendre(5);
  const a = srv.appel('affaires', 'lire', { code: '24-117' }).r;
  assert.equal(srv.appel('affaires', 'modifier', { code: '24-117', rev: a.rev, champs: { client: 'Métropole' }, op: 'op-mj-recente' }).ok, true);   // 24-117 la plus récente
  // en ligne
  const o = await ouvert(srv, { noyau: NOYAU });
  assert.equal(o.M.affaire('25-031'), null, 'hors du préchargement');
  const r = await preparer(o);
  assert.match(textes(r.modele).join('\n'), /25-031 · FILTRATION \| Aujourd’hui \| Laver les filtres/);
  assert.deepEqual(j(r.modele.illisiblesModules), []);
  // hors ligne, sur un autre appareil qui ne l'a jamais lue
  const o2 = await ouvert(srv, { noyau: NOYAU });
  couper(o2);
  const r2 = await preparer(o2);
  assert.doesNotMatch(textes(r2.modele).join('\n'), /Laver les filtres/);
  assert.deepEqual(j(r2.modele.illisiblesModules), [{ projet: '25-031 · Usine d\'eau (projets non lus)', modules: ['Suivi Chantier', 'Interventions', 'Essais'] }]);
  assert.match(r2.html, /⚠ Illisible, donc absent de cette feuille/);
  assert.doesNotMatch(r2.html, /✓ Rien/);
});

test('affaire non préchargée déjà ouverte sur l\'appareil (Suivi : affaire + chantier seulement) : ses Essais et Interventions sont lus, ses « Sous réserve » figurent, rien d\'illisible', async () => {
  const srv = serveur2();
  srv.env.ctx.Affaires_.PRECHARGE_MAX = 1;
  assert.equal(srv.appel('affaires', 'creer', { code: '25-031', nom: 'Usine d\'eau' }).ok, true);
  const p = srv.appel('affaires', 'ajouterProjet', { code: '25-031', rev: 1, nom: 'Filtration', op: 'op-projet-filtration2' }).r.projets[0].id;
  const ess = (op, x) => {
    const rev = srv.appel('essais', 'lire', { code: '25-031', projet: p }).r.rev;
    const r = srv.appel('essais', 'appliquer', Object.assign({ code: '25-031', projet: p, rev, op }, x));
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.r;
  };
  ess('op-mj-cmp1', { operation: 'creerCampagne', nom: 'FAT filtres', creeLe: new Date().toISOString() });
  ess('op-mj-pt01', { operation: 'creerPoint', campagne: 'cmp-mj-cmp1', titre: 'Débit filtre F1' });
  ess('op-mj-es01', { operation: 'creerEssai', point: 'pt-mj-pt01', verdict: 'reserve', motif: 'Débit à reprendre', date: aujourdhui() });
  await attendre(5);
  const a = srv.appel('affaires', 'lire', { code: '24-117' }).r;
  assert.equal(srv.appel('affaires', 'modifier', { code: '24-117', rev: a.rev, champs: { client: 'Métropole' }, op: 'op-mj-recente2' }).ok, true);   // 24-117 la plus récente
  const o = await ouvert(srv, { noyau: NOYAU });
  assert.equal(o.M.affaire('25-031'), null, 'hors du préchargement');
  // l'écran Suivi l'ouvre : l'affaire et le suivi de chaque projet, pas les Essais ni les Interventions
  const doc = await vivant(o.M.lireAffaire('25-031'));
  await vivant(Promise.all(doc.projets.map(x => o.M.lireDocument('chantier', '25-031', x.id))));
  assert.deepEqual([!!o.M.affaire('25-031'), o.M.document('essais', '25-031', p), o.M.document('interventions', '25-031', p)], [true, null, null]);
  const r = await preparer(o);
  assert.deepEqual(j(r.modele.illisiblesModules), [], 'rien d\'illisible : ' + JSON.stringify(r.modele.illisiblesModules));
  assert.match(textes(r.modele).join('\n'), /25-031 · FILTRATION \| Sous réserve \| P001 Débit filtre F1/);
  assert.notEqual(o.M.document('essais', '25-031', p), null, 'Essais rangés sur l\'appareil (le Cockpit les voit aussi)');
  // un module non suivi n'est pas lu
  const o2 = await ouvert(srv, { noyau: NOYAU });
  const d2 = await vivant(o2.M.lireAffaire('25-031'));
  await vivant(Promise.all(d2.projets.map(x => o2.M.lireDocument('chantier', '25-031', x.id))));
  o2.reseau.journal.length = 0;
  await vivant(o2.AP2.journee.preparer({ affaire: () => '25-031', domaine: (id) => id !== 'essais' && id !== 'interventions' }, ''));
  assert.deepEqual(o2.reseau.journal.filter(x => x.d === 'essais' || x.d === 'interventions').map(x => x.d + '.' + x.a), [], 'modules non suivis : pas lus');
});

test('« Imprimer la version à jour » : deux clics = une impression ; rien n\'est écrit ; refus du navigateur → toast', async () => {
  const srv = serveur2();
  const o = await ouvert(srv, { noyau: NOYAU });
  const imprimes = [], toasts = [], ordre = [];
  o.AP2.ui = { toast: (t, type) => toasts.push([t, type]) };
  o.AP2.chantierUI = { imprimerPuis: (html) => { ordre.push('imprimer'); imprimes.push(html); return Promise.resolve(); } };
  o.reseau.journal.length = 0;
  const p1 = o.AP2.journee.imprimer(CTX, '', { depart: () => ordre.push('depart') });
  const p2 = o.AP2.journee.imprimer(CTX, '', { depart: () => ordre.push('depart') });
  assert.equal(p2, null, 'second clic pendant la préparation : ignoré (F5)');
  assert.equal(o.AP2.journee.enPreparation(), true);
  assert.equal(await vivant(p1), true);
  assert.equal(imprimes.length, 1);
  assert.deepEqual(ordre, ['depart', 'imprimer'], 'la boîte se ferme, puis l\'impression part');
  assert.match(imprimes[0], /<title>Feuille de route — /);
  assert.deepEqual(o.reseau.journal.filter(x => !['tout', 'lire'].includes(x.a)), [], 'lecture seule : rien n\'est écrit au serveur');
  // une fois finie, une nouvelle impression est possible ; refusée par le navigateur → toast, faux
  o.AP2.chantierUI.imprimerPuis = () => Promise.reject(new Error('Impression indisponible ici.'));
  assert.equal(await vivant(o.AP2.journee.imprimer(CTX, '')), false);
  assert.deepEqual(toasts, [['Impression refusée par le navigateur.', 'nok']]);
  assert.equal(o.AP2.journee.enPreparation(), false);
});

test('projets jamais chargés sur l\'appareil (hors ligne dès l\'ouverture, relecture en échec) : rien ne s\'imprime, jamais « ✓ Rien » (v19 L1-AT-54)', async () => {
  const srv = serveur2();
  srv.ecrire(srv.prj, { operation: 'ajouterAction', texte: 'Action du jour', echeance: aujourdhui() }, 'op-mj-jamais');
  // hors ligne dès l'ouverture : aucune copie
  const o = onglet(srv, { noyau: NOYAU, reseau: { coupe: true } });
  await vivant(o.M.demarrer().catch(() => {})); await vivant(vider());
  assert.equal(o.M.estCharge(), false);
  const imprimes = [], toasts = [];
  o.AP2.ui = { toast: (t, type) => toasts.push([t, type]) };
  o.AP2.chantierUI = { imprimerPuis: (html) => { imprimes.push(html); return Promise.resolve(); } };
  await assert.rejects(preparer(o), { message: 'Les projets n’ont pas pu être relus : réessayer.' });
  let depart = 0;
  await assert.rejects(vivant(o.AP2.journee.imprimer(CTX, '', { depart: () => depart++ })), { message: 'Les projets n’ont pas pu être relus : réessayer.' });
  assert.deepEqual([imprimes.length, depart, toasts.length], [0, 0, 0], 'rien imprimé, boîte gardée ouverte (le message y est dit)');
  assert.equal(o.AP2.journee.enPreparation(), false, 'un nouvel essai est possible');
  // en ligne, mais la relecture échoue et l'appareil n'a aucune copie
  srv.env.etat.apresLecture = () => { throw new Error('Drive indisponible'); };
  await vivant(retablir(o));
  assert.deepEqual([o.M.etat().enLigne, o.M.estCharge()], [true, false]);
  await assert.rejects(preparer(o), { message: 'Les projets n’ont pas pu être relus : réessayer.' });
  // la relecture réussit : la feuille part
  srv.env.etat.apresLecture = null;
  const r = await preparer(o);
  assert.match(textes(r.modele).join('\n'), /Action du jour/);
});

test('envoi en vol et relecture impossible : la copie de l\'appareil a encore la saisie, la tête dit qu\'elle y figure (pas « n’y figure pas »)', async () => {
  const srv = serveur2();
  const f = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-mj-fiche-vol', operation: 'creerFiche', date: aujourdhui(), numero: 'INT-2026-001', creeLe: new Date().toISOString(), titre: 'Pompe P-12' }).r.fiches[0].id;
  const o = await ouvert(srv, { noyau: NOYAU, reseau: { delai: (d, a) => (a === 'appliquer' ? 2500 : 1) } });
  o.AP2.journee.delais.envoi = 300;
  await o.M.appliquer('interventions', '24-117', srv.prj, { operation: 'modifierFiche', id: f, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } }, { retenir: 60000 });
  srv.env.etat.apresLecture = () => { throw new Error('Drive indisponible'); };
  const r = await preparer(o);
  srv.env.etat.apresLecture = null;
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'envoi']], 'l\'envoi est encore en vol');
  assert.match(textes(r.modele).join('\n'), /Intervention à suivre \| Pompe P-12/, 'la saisie est sur la copie de l\'appareil');
  assert.match(r.modele.quand, /— relecture impossible : .*Drive indisponible — ⚠ 1 saisie de cet appareil pas encore envoyée : elle figure ici, pas encore chez les autres$/);
  assert.doesNotMatch(r.modele.quand, /n’y figure pas/);
  await vivant(attendre(2700)); await vivant(vider());
});
