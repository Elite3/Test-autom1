// Interventions côté navigateur (magasin.js + photos.js) contre le vrai serveur : registre par domaine, photos d'une
// fiche, coalescence de la saisie continue, fusion par champ, ops automatiques silencieuses, file qui survit au
// stockage plein. Les alias du Suivi chantier restent ceux d'avant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serveur, ouvert, onglet, couper, retablir, vider, JPEG, j, etatsFile } from './navigateur.mjs';

const D = 'interventions';
const creer = (o, srv, extra = {}) => o.M.appliquer(D, '24-117', srv.prj, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T08:00:00.000Z', ...extra });
/** Fiche créée directement sur le serveur (un collègue, ou avant l'ouverture de l'onglet). */
const ficheServeur = (srv, op, extra = {}) => {
  const doc = srv.interv();
  return srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: doc.rev, op, operation: 'creerFiche', date: '2026-11-30', creeLe: '2026-11-30T08:00:00.000Z', numero: 'INT-2026-00' + (doc.fiches.length + 1), ...extra }).r;
};
const modifier = (o, srv, id, champs, avant) => o.M.appliquer(D, '24-117', srv.prj, { operation: 'modifierFiche', id, champs, avant });

test('interventions hors ligne : op projetée (marque « en attente »), rangée dans la file, envoyée au retour du réseau', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches.length, 0, 'préchargé vide (pas encore de fichier)');
  couper(o);
  const d = await creer(o, srv, { titre: 'Pompe P-301' });
  assert.equal(d.fiches[0].titre, 'Pompe P-301');
  assert.equal(d.fiches[0]._local, true, 'fiche marquée en attente de synchronisation');
  assert.match(o.M.file()[0].quoi, /^TRAITEMENT · Fiche INT-2026-001 créée : Pompe P-301$/);
  assert.deepEqual(etatsFile(o), [['creerFiche', 'attente']]);
  assert.deepEqual(o.M.documents(D).map(x => x.cle), ['interventions:24-117/' + srv.prj]);
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const s = srv.interv();
  assert.deepEqual(s.fiches.map(f => [f.numero, f.titre]), [['INT-2026-001', 'Pompe P-301']]);
  assert.equal(o.M.rev(D, '24-117', srv.prj), s.rev);
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0]._local, undefined, 'marque retirée après la synchro');
  const lu = await o.M.lireDocument(D, '24-117', srv.prj);
  assert.equal(lu.fiches[0].id, s.fiches[0].id);
});

test('photo d\'une fiche hors ligne : rangée avec son domaine, envoyée dans Interventions/Photos, lue par interventions.lirePhoto', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-photo01').fiches[0].id;
  const o = await ouvert(srv);
  couper(o);
  const d = await o.M.photo(D, '24-117', srv.prj, fiche, JPEG, 'Plaque');
  const idPh = d.fiches[0].photos[0].id;
  const enr = o.stock.get(idPh);
  assert.deepEqual([enr.domaine, enr.element, enr.legende, enr.action], [D, fiche, 'Plaque', undefined]);
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const p = srv.interv().fiches[0].photos;
  assert.deepEqual(p.map(x => [x.id, x.legende, !!x.fichier]), [[idPh, 'Plaque', true]]);
  assert.equal(srv.fichiers('Interventions').length, 1, 'fichier dans Affaires/24-117/Interventions/Photos');
  assert.equal(srv.fichiers().length, 0, 'rien dans le dossier du Suivi chantier');
  // image lue depuis le serveur par le bon domaine quand l'appareil ne l'a plus
  o.stock.delete(idPh);
  const lue = await o.P.lire('24-117', srv.prj, idPh, D);
  assert.equal(lue, JPEG);
  assert.ok(o.reseau.journal.some(x => x.d === D && x.a === 'lirePhoto'));
});

test('photo d\'une fiche jamais mise en file (onglet fermé avant) : reprise au démarrage suivant avec son domaine', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-orph01').fiches[0].id;
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  await o.P.garder('pho-orpheline-int-1', '24-117', srv.prj, JPEG, false, { domaine: D, element: fiche, legende: 'retrouvée' });
  const o2 = onglet(srv, { ls, stock });
  await o2.M.demarrer(); await vider(80);
  assert.deepEqual(srv.interv().fiches[0].photos.map(x => [x.id, x.legende, !!x.fichier]), [['pho-orpheline-int-1', 'retrouvée', true]]);
  assert.equal((srv.doc().actions[0].photos || []).length, 0, 'pas envoyée sur le chantier');
  assert.deepEqual(etatsFile(o2), []);
});

test('photo d\'une fiche prise puis supprimée hors ligne : envoi annulé sur place (annulation générique), rien n\'est envoyé', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-annul1').fiches[0].id;
  const o = await ouvert(srv);
  couper(o);
  const d = await o.M.photo(D, '24-117', srv.prj, fiche, JPEG, '');
  const idPh = d.fiches[0].photos[0].id;
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'legenderPhoto', id: fiche, photo: idPh, legende: 'Vue' });
  const apres = await o.M.appliquer(D, '24-117', srv.prj, { operation: 'retirerPhoto', id: fiche, photo: idPh });
  assert.equal(apres.fiches[0].photos.length, 0);
  await vider();
  assert.equal(o.stock.has(idPh), false, 'image effacée de l\'appareil');
  assert.deepEqual(etatsFile(o), []);
  await retablir(o);
  assert.equal(o.reseau.journal.filter(x => x.d === D && x.a !== 'lire').length, 0, 'rien n\'a été envoyé pour la photo');
});

test('T4 (E2) : fiche supprimée hors ligne → ses images quittent l\'appareil seulement une fois la suppression acceptée ; fichiers Drive à la corbeille', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-e2-001').fiches[0].id;
  const autre = ficheServeur(srv, 'op-int-e2-002').fiches[0].id;
  const o = await ouvert(srv);
  const a = await o.M.photo(D, '24-117', srv.prj, fiche, JPEG, 'Armoire');
  const b = await o.M.photo(D, '24-117', srv.prj, fiche, JPEG, 'Plaque');
  const c = await o.M.photo(D, '24-117', srv.prj, autre, JPEG, 'Autre fiche');
  await vider();
  const idA = a.fiches.find(f => f.id === fiche).photos[0].id, idB = b.fiches.find(f => f.id === fiche).photos[1].id, idC = c.fiches.find(f => f.id === autre).photos[0].id;
  assert.equal(srv.fichiers('Interventions').length, 3);
  couper(o);
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'supprimerFiche', id: fiche });
  await vider();
  assert.ok(o.stock.has(idA) && o.stock.has(idB), 'hors ligne : rien n\'est effacé tant que le serveur n\'a pas accepté');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.interv().fiches.some(f => f.id === fiche), false);
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB)], [false, false], 'images de la fiche supprimée effacées de l\'appareil (v19 : orphelines)');
  assert.equal(o.stock.has(idC), true, 'la photo d\'une autre fiche reste');
  assert.equal(srv.fichiers('Interventions').length, 1, 'fichiers de la fiche à la corbeille de Drive');
});

test('T4 (E2) : fiche supprimée hors ligne, onglet rechargé, fiche supprimée aussi par un collègue : images effacées au retour du réseau', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-e2-101').fiches[0].id;
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  const a = await o.M.photo(D, '24-117', srv.prj, fiche, JPEG, '');
  await vider();
  const idA = a.fiches[0].photos[0].id;
  couper(o);
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'supprimerFiche', id: fiche });
  await vider();
  assert.deepEqual(j(o.M.file().map(x => x.emporte)), [[idA]], 'photos emportées notées avec l\'op (gardées avec la file)');
  // un collègue supprime la même fiche ; l\'onglet est rechargé hors ligne, puis le réseau revient
  const d = srv.interv();
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: d.rev, op: 'op-col-e2', operation: 'supprimerFiche', id: fiche });
  const o2 = onglet(srv, { ls, stock, reseau: { coupe: true } });
  await o2.M.demarrer(); await vider();
  assert.equal(stock.has(idA), true, 'toujours là tant que rien n\'est accepté');
  await retablir(o2);
  assert.deepEqual(etatsFile(o2), [], 'même résultat des deux côtés : pas de conflit');
  assert.equal(stock.has(idA), false, 'image effacée de l\'appareil');
});

test('coalescence : la saisie continue d\'une fiche ne fait qu\'une op dans la file (champs fondus, première valeur vue gardée)', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-coal01', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  couper(o);
  await modifier(o, srv, fiche, { objectif: 'R' }, { objectif: '' });
  await modifier(o, srv, fiche, { objectif: 'Remplacer' }, { objectif: 'R' });
  const d = await modifier(o, srv, fiche, { titre: 'Pompe P-301' }, { titre: 'Départ' });
  assert.equal(d.fiches[0].objectif, 'Remplacer', 'vue locale à jour à chaque frappe');
  assert.equal(o.M.file().length, 1, 'une seule op');
  const op = o.M.file()[0];
  assert.deepEqual(j(op.x.champs), { objectif: 'Remplacer', titre: 'Pompe P-301' });
  assert.deepEqual(j(op.x.avant), { objectif: '', titre: 'Départ' }, 'valeur vue avant la première frappe');
  assert.match(op.quoi, /Fiche INT-2026-001 : objectif, titre$/);
  // une autre fiche, ou une autre opération, n'est pas fondue
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'delierAction', id: fiche });
  await modifier(o, srv, fiche, { objectif: 'Remplacer la pompe' }, { objectif: 'Remplacer' });
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'attente'], ['delierAction', 'attente'], ['modifierFiche', 'attente']]);
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const f = srv.interv().fiches[0];
  assert.deepEqual([f.titre, f.objectif], ['Pompe P-301', 'Remplacer la pompe']);
});

test('coalescence : jamais dans une op déjà tentée (le serveur l\'a peut-être appliquée et ignorerait l\'ajout)', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-coal02').fiches[0].id;
  const o = await ouvert(srv);
  // la réponse de la 1re écriture est perdue : elle reste en file, marquée « tentée »
  let perdre = true;
  o.reseau.perdreReponse = (d, a, x) => d === D && x.operation === 'modifierFiche' && perdre;
  await modifier(o, srv, fiche, { objectif: 'A' }, { objectif: '' });
  couper(o); perdre = false;
  assert.equal(o.M.file()[0].tente, true);
  await modifier(o, srv, fiche, { technique: 'B' }, { technique: '' });
  assert.equal(o.M.file().length, 2, 'la seconde saisie a sa propre op');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const f = srv.interv().fiches[0];
  assert.deepEqual([f.objectif, f.technique], ['A', 'B']);
});

test('fusion par champ : deux appareils sur deux fiches (ou deux champs) → pas de conflit, rien n\'est perdu', async () => {
  const srv = serveur();
  ficheServeur(srv, 'op-int-fus001', { titre: 'Une' });
  const d0 = ficheServeur(srv, 'op-int-fus002', { titre: 'Deux' });
  const [f2, f1] = d0.fiches.map(f => f.id);
  const o = await ouvert(srv);
  couper(o);
  await modifier(o, srv, f1, { objectif: 'côté terrain' }, { objectif: '' });
  await modifier(o, srv, f2, { titre: 'Deux (terrain)' }, { titre: 'Deux' });
  // un collègue écrit entre-temps sur la fiche 1 (autre champ) et crée une fiche
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-f1', operation: 'modifierFiche', id: f1, champs: { technique: 'côté bureau' }, avant: { technique: '' } });
  ficheServeur(srv, 'op-int-fus003', { titre: 'Trois' });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [], 'aucun conflit');
  const s = srv.interv();
  const par = Object.fromEntries(s.fiches.map(f => [f.titre, f]));
  assert.deepEqual([par.Une.objectif, par.Une.technique], ['côté terrain', 'côté bureau']);
  assert.ok(par['Deux (terrain)'] && par.Trois);
  assert.deepEqual(o.M.document(D, '24-117', srv.prj).fiches.map(f => f.titre).sort(), ['Deux (terrain)', 'Trois', 'Une']);
});

test('même champ changé des deux côtés : conflit « Réappliquer », document relu par interventions.lire, saisie rejouée', async () => {
  const srv = serveur();
  const f = ficheServeur(srv, 'op-int-cfl001', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  couper(o);
  await modifier(o, srv, f, { titre: 'Terrain' }, { titre: 'Départ' });
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-cf', operation: 'modifierFiche', id: f, champs: { titre: 'Bureau' }, avant: { titre: 'Départ' } });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit']]);
  assert.equal(srv.interv().fiches[0].titre, 'Bureau', 'rien n\'est écrasé en silence');
  o.reseau.journal.length = 0;
  await o.M.resoudre(o.M.file()[0].id, 'reappliquer'); await vider();
  assert.deepEqual(o.reseau.journal[0] && [o.reseau.journal[0].d, o.reseau.journal[0].a], [D, 'lire']);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.interv().fiches[0].titre, 'Terrain');
});

test('même champ changé des deux côtés, en ligne : même conflit « Réappliquer » qu\'hors ligne, la saisie n\'est pas perdue', async () => {
  const srv = serveur();
  const f = ficheServeur(srv, 'op-int-cfl101', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  // un collègue change le titre après l'ouverture de l'onglet
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-c1', operation: 'modifierFiche', id: f, champs: { titre: 'Bureau' }, avant: { titre: 'Départ' } });
  const r = await modifier(o, srv, f, { titre: 'Terrain' }, { titre: 'Départ' });
  await vider();
  assert.equal(r.fiches[0].titre, 'Terrain', 'pas d\'erreur : la saisie reste affichée');
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit']], 'gardée dans la file, en conflit');
  const op = o.M.file()[0];
  assert.match(op.message, /^Modifié entre-temps par .*Réappliquer : votre saisie est rejouée sur la version actuelle/);
  assert.doesNotMatch(op.message, /Rechargez|pas été enregistrés/);
  assert.equal(o.M.rev(D, '24-117', srv.prj), srv.interv().rev, 'document relu (révision du serveur)');
  assert.equal(srv.interv().fiches[0].titre, 'Bureau', 'rien n\'est écrasé en silence');
  // la frappe suivante attend derrière le conflit, sans nouveau refus
  const r2 = await modifier(o, srv, f, { titre: 'Terrain 2' }, { titre: 'Terrain' });
  await vider();
  assert.equal(r2.fiches[0].titre, 'Terrain 2');
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit'], ['modifierFiche', 'attente']]);
  // Réappliquer : la saisie est rejouée sur la version actuelle
  await o.M.resoudre(op.id, 'reappliquer'); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.interv().fiches[0].titre, 'Terrain 2');
});

test('même champ changé des deux côtés, en ligne : Abandonner rend la valeur du collègue', async () => {
  const srv = serveur();
  const f = ficheServeur(srv, 'op-int-cfl201', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-c2', operation: 'modifierFiche', id: f, champs: { titre: 'Bureau' }, avant: { titre: 'Départ' } });
  await modifier(o, srv, f, { titre: 'Terrain' }, { titre: 'Départ' });
  await vider();
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0].titre, 'Bureau');
  assert.equal(srv.interv().fiches[0].titre, 'Bureau');
});

test('op automatique (validerParInterventions) en conflit, en ligne puis hors ligne : abandonnée sans fenêtre, document relu', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const auto = { operation: 'validerParInterventions', id: srv.act, fiches: ['int-a-1'], auto: true };
  // un collègue a écrit après notre lecture : l'op part avec une révision dépassée
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.doc().rev, op: 'op-collegue-a1', operation: 'commenterAction', id: srv.act2, texte: 'collègue' });
  const r = await o.M.appliquer('chantier', '24-117', srv.prj, auto); await vider();
  assert.equal(r, null);
  assert.deepEqual(etatsFile(o), [], 'pas de conflit à résoudre');
  assert.equal(srv.doc().actions[0].statut === 'a-valider', false, 'rien d\'écrit');
  assert.equal(o.M.chantier('24-117', srv.prj).actions[1].notes[0].texte, 'collègue', 'document relu');
  // hors ligne : abandonnée à la synchro, sans « conflit »
  couper(o);
  await o.M.appliquer('chantier', '24-117', srv.prj, { ...auto, fiches: ['int-a-2'] });
  assert.equal(o.M.chantier('24-117', srv.prj).actions[0].statut, 'a-valider', 'projetée localement en attendant');
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.doc().rev, op: 'op-collegue-a2', operation: 'commenterAction', id: srv.act2, texte: 'encore' });
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.notEqual(o.M.chantier('24-117', srv.prj).actions[0].statut, 'a-valider', 'vue relue : la règle sera recalculée');
  assert.notEqual(srv.doc().actions[0].statut, 'a-valider');
  // sans conflit, elle passe (le serveur la vérifie sur ses fiches : une fiche liée, terminée)
  const fa = srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-int-a3', operation: 'creerFiche', date: '2026-11-30', creeLe: '2026-11-30T08:00:00.000Z', numero: 'INT-2026-093', actionSuivi: { id: srv.act, description: 'x' } }).r.fiches[0].id;
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-int-a3-s', operation: 'modifierFiche', id: fa, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  const ok = await o.M.appliquer('chantier', '24-117', srv.prj, { ...auto, fiches: [fa] });
  assert.equal(ok.actions[0].statut, 'a-valider');
  assert.deepEqual(srv.doc().actions[0].intervValidees, [fa]);
});

test('op automatique : rien n\'est écrit tant qu\'une saisie du même document attend un choix (refus ou conflit)', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'terminerAction', id: srv.act2 });
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.doc().rev, op: 'op-collegue-r1', operation: 'supprimerAction', id: srv.act2 });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['terminerAction', 'refusee']]);
  o.reseau.journal.length = 0;
  const r = await o.M.appliquer('chantier', '24-117', srv.prj, { operation: 'validerParInterventions', id: srv.act, fiches: ['int-b-1'], auto: true });
  assert.equal(r, null);
  assert.deepEqual(etatsFile(o), [['terminerAction', 'refusee']]);
  assert.equal(o.reseau.journal.filter(x => x.operation === 'validerParInterventions').length, 0, 'rien n\'est parti');
});

test('stockage plein : la file survit dans sa propre clé, l\'état l\'annonce, un rechargement la retrouve et l\'envoie', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const plein = (k) => !/:file$/.test(k);   // seule la petite clé de la file trouve encore de la place
  const o = await ouvert(srv, { ls, stock, lsPlein: plein });
  assert.equal(o.M.etat().stockagePlein, true);
  couper(o);
  await creer(o, srv, { titre: 'Sauvée malgré tout' });
  const cles = [...ls.keys()];
  assert.equal(cles.length, 1);
  assert.match(cles[0], /:file$/);
  assert.equal(JSON.parse(ls.get(cles[0]))[0].x.titre, 'Sauvée malgré tout');
  // onglet fermé puis rouvert sans réseau : la file est là
  const o2 = onglet(srv, { ls, stock, lsPlein: plein, reseau: { coupe: true } });
  await o2.M.demarrer(); await vider();
  assert.deepEqual(etatsFile(o2), [['creerFiche', 'attente']]);
  await retablir(o2);
  assert.deepEqual(etatsFile(o2), []);
  assert.equal(srv.interv().fiches[0].titre, 'Sauvée malgré tout');
  assert.equal(o2.M.etat().stockagePlein, true);
});

test('ancienne sauvegarde (file dans la clé des documents) relue ; la nouvelle range la file à part', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  couper(o);
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'commenterAction', id: srv.act, texte: 'avant mise à jour' });
  const cle = [...ls.keys()].find(k => !/:file$/.test(k));
  const s = JSON.parse(ls.get(cle)); s.file = JSON.parse(ls.get(cle + ':file'));
  assert.equal(s.file.length, 1);
  ls.clear(); ls.set(cle, JSON.stringify(s));   // forme d'avant
  const o2 = onglet(srv, { ls, stock, reseau: { coupe: true } });
  await o2.M.demarrer(); await vider();
  assert.deepEqual(etatsFile(o2), [['commenterAction', 'attente']]);
  assert.equal(JSON.parse(ls.get(cle + ':file')).length, 1);
  assert.equal(JSON.parse(ls.get(cle)).file, undefined);
  await retablir(o2);
  assert.deepEqual(srv.doc().actions[0].notes.map(n => n.texte), ['avant mise à jour']);
});

test('alias du Suivi chantier : mêmes documents que l\'API générique', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  assert.deepEqual(j(o.M.chantiers()), j(o.M.documents('chantier')));
  assert.deepEqual(j(o.M.chantier('24-117', srv.prj)), j(o.M.document('chantier', '24-117', srv.prj)));
  assert.equal(o.M.revChantier('24-117', srv.prj), o.M.rev('chantier', '24-117', srv.prj));
  couper(o);
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'reporterAction', id: srv.act, vers: 'demain' });
  assert.match(o.M.file()[0].x.aujourdhui, /^\d{4}-\d{2}-\d{2}$/, 'reporterAction complété par la date du jour de l\'appareil');
  assert.match(o.M.file()[0].quoi, /^TRAITEMENT · Report d'une échéance$/);
  await assert.rejects(o.M.appliquer('inconnu', '24-117', srv.prj, { operation: 'x' }), /Domaine inconnu/);
});

test('C30 : document absent de l\'appareil et serveur injoignable → lecture stricte refusée (HORS_LIGNE), pas un document vide', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  // projet ajouté après le préchargement (comme une affaire hors préchargement) : son document n'est pas sur l'appareil
  const aff = srv.appel('affaires', 'lire', { code: '24-117' }).r;
  const p2 = srv.appel('affaires', 'ajouterProjet', { code: '24-117', rev: aff.rev, nom: 'Boues', op: 'op-projet-boues' }).r.projets.find(p => p.nom === 'BOUES').id;
  srv.appel(D, 'appliquer', { code: '24-117', projet: p2, rev: 0, op: 'op-int-boues1', operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T08:00:00.000Z' });
  assert.equal(o.M.document(D, '24-117', p2), null, 'pas sur l\'appareil');
  couper(o);
  await assert.rejects(o.M.lireDocument(D, '24-117', p2, true), e => e.code === 'HORS_LIGNE' && /pas chargé avant la coupure/.test(e.message));
  assert.equal((await o.M.lireDocument(D, '24-117', p2)).fiches.length, 0, 'sans « strict » : document vide, comme avant (Suivi chantier)');
  await retablir(o);
  assert.equal((await o.M.lireDocument(D, '24-117', p2, true)).fiches.length, 1, 'en ligne : lu au serveur');
  couper(o);
  assert.equal((await o.M.lireDocument(D, '24-117', p2, true)).fiches.length, 1, 'gardé ensuite sur l\'appareil');
});

test('C18 : relectures — une saisie de l\'appareil acceptée telle quelle ne compte pas, une écriture d\'ailleurs compte', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const n = () => o.M.relectures(D, '24-117', srv.prj);
  const n0 = n();
  await creer(o, srv, { titre: 'En ligne' });
  assert.equal(n(), n0, 'écriture directe acceptée (révision + 1) : pas une relecture');
  // un collègue écrit, puis l'appareil écrit sur la révision qu'il avait : le serveur fusionne (révision dépassée acceptée)
  ficheServeur(srv, 'op-int-coll01', { titre: 'Collègue' });
  await creer(o, srv, { numero: 'INT-2026-003', creeLe: '2026-11-30T09:00:00.000Z', titre: 'Après le collègue' });
  assert.equal(n(), n0 + 1, 'réponse qui porte l\'écriture d\'un collègue : relecture');
  assert.ok(o.M.document(D, '24-117', srv.prj).fiches.some(f => f.titre === 'Collègue'));
  couper(o);
  await creer(o, srv, { numero: 'INT-2026-004', creeLe: '2026-11-30T10:00:00.000Z', titre: 'Hors ligne' });
  assert.equal(n(), n0 + 1, 'projection locale : pas une relecture');
  await retablir(o);
  const n1 = n();
  await o.M.forcer(); await vider();
  assert.ok(n() > n1, 'relecture du serveur (↻) : relecture');
});

// T3 (C2) : saisie continue de la fiche. Projection et file tout de suite (rien n'est perdu si l'onglet se ferme), envoi
// au bout du délai, à la sortie du champ (M.envoyer) ou avant toute autre écriture du document.
const saisir = (o, srv, id, champs, avant, retenir = 10000) => o.M.appliquer(D, '24-117', srv.prj, { operation: 'modifierFiche', id, champs, avant }, { retenir });
const envoisModifier = (o) => o.reseau.journal.filter(e => e.d === D && e.operation === 'modifierFiche').length;

test('T3 saisie retenue : projetée et rangée tout de suite, rien ne part avant M.envoyer ; une seule op pour toute la frappe', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret001', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  for (const [v, av] of [['P', 'Départ'], ['Po', 'P'], ['Pompe', 'Po']]) await saisir(o, srv, fiche, { titre: v }, { titre: av });
  await vider();
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0].titre, 'Pompe', 'vue locale à jour à chaque frappe');
  assert.equal(o.M.file().length, 1, 'une seule op en file');
  assert.ok(o.ls.get('ap2:terrain:damien@exemple.fr:file').includes('Pompe'), 'file sauvée sur l\'appareil dès la frappe');
  assert.equal(envoisModifier(o), 0, 'rien n\'est envoyé pendant la frappe');
  assert.equal(srv.interv().fiches[0].titre, 'Départ');
  await o.M.envoyer(D, '24-117', srv.prj); await vider();
  assert.equal(envoisModifier(o), 1, 'un seul envoi');
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.interv().fiches[0].titre, 'Pompe');
});

test('T3 saisie retenue : partie seule au bout du délai ; la frappe suivante ouvre un nouveau délai (au plus un envoi par délai)', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret002').fiches[0].id;
  const o = await ouvert(srv);
  await saisir(o, srv, fiche, { objectif: 'A' }, { objectif: '' }, 60);
  await saisir(o, srv, fiche, { objectif: 'AB' }, { objectif: 'A' }, 60);
  await vider(5);
  assert.equal(envoisModifier(o), 0);
  await new Promise(r => setTimeout(r, 120)); await vider();
  assert.equal(envoisModifier(o), 1, 'envoyé au bout du délai, sans autre geste');
  assert.equal(srv.interv().fiches[0].objectif, 'AB');
  await saisir(o, srv, fiche, { objectif: 'ABC' }, { objectif: 'AB' }, 60);
  await vider(5);
  assert.equal(envoisModifier(o), 1, 'nouvelle frappe : nouveau délai');
  await new Promise(r => setTimeout(r, 120)); await vider();
  assert.equal(envoisModifier(o), 2);
  assert.equal(srv.interv().fiches[0].objectif, 'ABC');
});

test('T3 saisie retenue : une autre écriture du document la fait partir d\'abord (ordre gardé), une autre fiche aussi', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret003', { titre: 'Une' }).fiches[0].id;
  const o = await ouvert(srv);
  await saisir(o, srv, fiche, { titre: 'Une bis' }, { titre: 'Une' });
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'modifierFiche', id: fiche, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  const ops = o.reseau.journal.filter(e => e.d === D && e.a === 'appliquer').map(e => e.operation);
  assert.deepEqual(ops, ['modifierFiche'], 'le statut (geste, sans délai) s\'est fondu dans la frappe retenue, envoyée aussitôt');
  const f = srv.interv().fiches[0];
  assert.deepEqual([f.titre, f.statut], ['Une bis', 'terminee']);
  // retenue puis une création : la saisie part avant la création
  await saisir(o, srv, fiche, { titre: 'Une ter' }, { titre: 'Une bis' });
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'dupliquerFiche', id: fiche, date: '2026-11-30', numero: 'INT-2026-050', creeLe: '2026-11-30T10:00:00.000Z' });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(o.reseau.journal.filter(e => e.d === D && e.a === 'appliquer').map(e => e.operation).slice(-2), ['modifierFiche', 'dupliquerFiche']);
  assert.equal(srv.interv().fiches[0].titre, 'Une ter (copie)', 'la copie reprend le titre saisi juste avant');
});

test('T3 saisie retenue hors ligne puis onglet rechargé : la file est retrouvée et envoyée au retour du réseau', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret004').fiches[0].id;
  const o = await ouvert(srv);
  couper(o);
  await saisir(o, srv, fiche, { technique: 'Câblage repris' }, { technique: '' });
  const o2 = await ouvert(srv, { ls: o.ls, stock: o.stock });
  await vider();
  assert.deepEqual(etatsFile(o2), [], 'rechargé avec le réseau : envoyée au démarrage (le délai d\'avant ne compte plus)');
  assert.equal(srv.interv().fiches[0].technique, 'Câblage repris');
});

test('T3 saisie retenue : « Synchroniser maintenant » (↻) l\'envoie aussi', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret005').fiches[0].id;
  const o = await ouvert(srv);
  await saisir(o, srv, fiche, { rex: 'Capot pare-soleil' }, { rex: '' });
  const r = await o.M.forcer(); await vider();
  assert.equal(r.envoyees, 1);
  assert.equal(srv.interv().fiches[0].rex, 'Capot pare-soleil');
});

test('T3 saisie retenue en ligne, même champ changé par un collègue : conflit annoncé sans « hors ligne » (il ne l\'était pas)', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret006', { titre: 'Départ' }).fiches[0].id;
  const o = await ouvert(srv);
  await saisir(o, srv, fiche, { titre: 'Terrain' }, { titre: 'Départ' });
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-r6', operation: 'modifierFiche', id: fiche, champs: { titre: 'Bureau' }, avant: { titre: 'Départ' } });
  await o.M.envoyer(D, '24-117', srv.prj); await vider();
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit']]);
  const msg = o.M.file()[0].message;
  assert.match(msg, /^Modifié entre-temps.*Réappliquer/);
  assert.doesNotMatch(msg, /hors ligne/, msg);
  // hors ligne, le message le dit (comme avant)
  const f2 = ficheServeur(srv, 'op-int-ret007', { titre: 'Deux' }).fiches[0].id;
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await o.M.rafraichir(); await vider();
  couper(o);
  await modifier(o, srv, f2, { titre: 'Deux terrain' }, { titre: 'Deux' });
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-r7', operation: 'modifierFiche', id: f2, champs: { titre: 'Deux bureau' }, avant: { titre: 'Deux' } });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit']]);
  assert.match(o.M.file()[0].message, /^Modifié sur le serveur pendant que vous étiez hors ligne/);
});

test('archivage d\'un projet : envoyerProjet envoie ce qui attend (saisie retenue, Suivi chantier compris) et rend ce qui reste', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-arc001', { titre: 'Avant' }).fiches[0].id;
  const o = await ouvert(srv, { reseau: { delai: () => 30 } });
  await saisir(o, srv, fiche, { titre: 'Dernière saisie' }, { titre: 'Avant' });
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'ajouterAction', texte: 'Relever les seuils' });
  o.M.envoyer(D, '24-117', srv.prj);   // un envoi est déjà en cours (sortie du champ) : il est attendu, pas doublé
  const reste = await o.M.envoyerProjet('24-117', srv.prj);
  assert.deepEqual(j(reste), [], 'tout est parti avant la réponse');
  assert.equal(srv.interv().fiches[0].titre, 'Dernière saisie');
  assert.ok(srv.doc().actions.some(a => a.texte === 'Relever les seuils'));
  // hors ligne : rien ne part, la saisie est rendue (l'archivage est refusé)
  couper(o);
  await saisir(o, srv, fiche, { titre: 'Hors ligne' }, { titre: 'Dernière saisie' });
  const reste2 = await o.M.envoyerProjet('24-117', srv.prj);
  assert.deepEqual(reste2.map(x => x.x.operation), ['modifierFiche']);
  assert.equal(srv.interv().fiches[0].titre, 'Dernière saisie');
  assert.deepEqual(j(await o.M.envoyerProjet('24-117', 'prj-autre')), [], 'autre projet : rien à envoyer');
});

// Audit T3 (exactitude) : une frappe qui revient à la valeur d'entrée (refus remis à la valeur de départ, ou « 1505 »
// puis Retour arrière) n'a rien changé : aucune op ne reste, rien ne part, et le changement d'un collègue sur le même
// champ ne devient pas un faux conflit.
test('T3 saisie revenue à la valeur d\'entrée : aucune op en file, rien n\'est envoyé, pas de conflit avec un collègue', async () => {
  const srv = serveur();
  const fiche = ficheServeur(srv, 'op-int-ret008').fiches[0].id;
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-int-ret008d', operation: 'modifierFiche', id: fiche, champs: { duree: 150 } });
  const o = await ouvert(srv);
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0].duree, 150);
  // le collègue passe la durée à 200, pas encore relu par l'appareil
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-r8', operation: 'modifierFiche', id: fiche, champs: { duree: 200 }, avant: { duree: 150 } });
  await saisir(o, srv, fiche, { duree: '2' }, { duree: 150 });
  await saisir(o, srv, fiche, { duree: '20' }, { duree: '2' });
  // frappe refusée : l'écran remet la valeur d'entrée (texte ou nombre : même valeur pour les règles)
  const d = await saisir(o, srv, fiche, { duree: 150 }, { duree: '20' });
  assert.deepEqual(etatsFile(o), [], 'plus rien en file');
  assert.equal(d.fiches[0].duree, 150);
  assert.ok(!d._local && !d.fiches[0]._local, 'plus de marque « en attente de synchronisation »');
  await o.M.envoyer(D, '24-117', srv.prj); await vider();
  assert.deepEqual(etatsFile(o), [], 'aucun conflit');
  assert.equal(envoisModifier(o), 0, 'rien n\'est parti');
  assert.equal(srv.interv().fiches[0].duree, 200, 'la valeur du collègue est intacte');
  // « 1505 » puis Retour arrière : même chose
  await saisir(o, srv, fiche, { duree: '1505' }, { duree: 150 });
  await saisir(o, srv, fiche, { duree: '150' }, { duree: '1505' });
  assert.deepEqual(etatsFile(o), []);
  // plusieurs champs dans la même op : seul celui revenu au départ est retiré, l'autre part
  await saisir(o, srv, fiche, { titre: 'Pompe' }, { titre: '' });
  await saisir(o, srv, fiche, { duree: '15' }, { duree: 150 });
  await saisir(o, srv, fiche, { duree: '150 ' }, { duree: '15' });
  assert.deepEqual(o.M.file().map(x => j(x.x.champs)), [{ titre: 'Pompe' }]);
  assert.deepEqual(o.M.file().map(x => j(x.x.avant)), [{ titre: '' }]);
  assert.match(o.M.file()[0].quoi, /: titre$/);
  await o.M.envoyer(D, '24-117', srv.prj); await vider();
  assert.deepEqual(etatsFile(o), [], 'le titre part sans conflit (la durée n\'y est plus)');
  const f = srv.interv().fiches[0];
  assert.deepEqual([f.titre, f.duree], ['Pompe', 200]);
});
