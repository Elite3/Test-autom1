// File d'attente, synchronisation et photos côté navigateur (magasin.js + photos.js) contre le vrai serveur.
// Principe vérifié partout : une photo prise n'est jamais perdue sans l'accord explicite de l'utilisateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serveur, ouvert, onglet, couper, retablir, vider, attendre, JPEG, j, etatsFile } from './navigateur.mjs';

const PRJ = (srv) => srv.prj;
const photosServeur = (srv, i = 0) => srv.doc().actions[i].photos || [];
const envoisImage = (o) => o.reseau.journal.filter(x => x.aImage).length;

test('photo prise puis supprimée hors ligne : envoi annulé sur place, rien n\'est envoyé, la suite de la file part', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'legenderPhoto', id: srv.act, photo: idPh, legende: 'Vue face' });
  const apres = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  assert.equal((apres.actions[0].photos || []).length, 0, 'la photo disparaît de la vue locale');
  await vider();
  assert.equal(o.stock.has(idPh), false, 'image effacée de l\'appareil (suppression voulue)');
  assert.deepEqual(etatsFile(o), [], 'ni envoi, ni légende, ni suppression en file');
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 0);
  assert.equal(srv.doc().actions[1].statut, 'termine', 'la saisie suivante est arrivée');
  assert.equal(o.reseau.journal.filter(x => x.a === 'envoyerPhoto' || /Photo$/.test(x.operation || '')).length, 0, 'rien n\'a été envoyé pour la photo');
});

test('photo envoyée puis supprimée hors ligne : l\'image n\'est effacée qu\'une fois la suppression acceptée par le serveur', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  await vider();
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  await vider();
  assert.equal(o.stock.has(idPh), true, 'image gardée tant que la suppression n\'est pas faite');
  await retablir(o);
  assert.equal(photosServeur(srv).length, 0);
  await vider();
  assert.equal(o.stock.has(idPh), false);
});

test('photo en ligne : un geste sur le même projet pendant l\'envoi part après elle, sans conflit ni perte', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 60 : 5);
  const p = o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await attendre(10);
  const g1 = o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  const [r, rg] = await Promise.all([p, g1]);
  assert.equal(r.actions[0].photos.length, 1, 'photo dans la vue');
  assert.equal(rg.actions[1].statut, 'termine', 'geste visible tout de suite (projeté, rangé derrière la photo)');
  await vider();
  assert.equal(photosServeur(srv).length, 1);
  assert.equal(srv.doc().actions[1].statut, 'termine');
  assert.deepEqual(etatsFile(o), []);
  assert.equal(o.reseau.journal.filter(x => x.code === 'CONFLIT').length, 0);
});

test('Y2 envoi lent d\'une photo en ligne : un geste du même projet répond sans attendre la fin du téléversement', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 600 : 5);
  const p = o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await attendre(20);
  const t0 = Date.now();
  const rg = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  const dt = Date.now() - t0;
  assert.ok(dt < 300, 'geste résolu après ' + dt + ' ms (téléversement : 600 ms)');
  assert.equal(rg.actions[1].statut, 'termine', 'projeté sur la vue');
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'envoi'], ['terminerAction', 'attente']], 'rangé derrière la photo');
  await p; await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 1);
  assert.equal(srv.doc().actions[1].statut, 'termine');
  assert.equal(o.reseau.journal.filter(x => x.code === 'CONFLIT').length, 0, 'le geste part avec la révision rendue par la photo');
});

test('Y2-A photo refusée par le serveur pendant son envoi direct : le geste rangé derrière elle part quand même', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 80 : 3);
  o.reseau.avant = (d, a, x) => { if (a === 'envoyerPhoto') x.donnees = 'data:text/plain;base64,QUJD'; };   // refusée (SAISIE)
  const p = o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '').then(() => 'ok', e => e.code);
  await attendre(15);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  assert.notEqual(await p, 'ok', 'la photo est refusée');
  await attendre(60); await vider();
  assert.equal(srv.doc().actions[1].statut, 'termine', 'le geste n\'est pas resté bloqué derrière la photo refusée');
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'refusee']], 'la photo reste sur l\'appareil, rangée « refusée »');
  assert.equal(o.stock.size, 1, 'image gardée');
});

test('Y2-B conflit sur l\'envoi direct d\'une photo : le geste rangé derrière reste visible pendant le nouvel envoi', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 120 : 3);
  let une = false;
  o.reseau.avant = (d, a) => {
    if (a === 'envoyerPhoto' && !une) { une = true; srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-y2b', operation: 'commenterAction', id: srv.act, texte: 'collègue' }); }
  };
  const p = o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await attendre(15);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  await attendre(180);   // conflit reçu, copie relue, photo renvoyée (en cours)
  assert.equal(o.M.chantier('24-117', PRJ(srv)).actions[1].statut, 'termine', 'le geste ne disparaît pas de la vue');
  await p; await attendre(150); await vider();
  assert.equal(photosServeur(srv).length, 1);
  assert.equal(srv.doc().actions[1].statut, 'termine');
  assert.equal(srv.doc().actions[0].notes.length, 1, 'la note du collègue est conservée');
  assert.deepEqual(etatsFile(o), []);
});

test('photos prises coup sur coup (appels séparés) avec un envoi lent : toutes arrivent, chaque image une seule fois', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 40 : 3);
  const res = [];
  for (let i = 0; i < 4; i++) { res.push(o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '').then(() => 'ok', e => e.code)); await attendre(15); }
  assert.deepEqual(await Promise.all(res), ['ok', 'ok', 'ok', 'ok']);
  await attendre(250); await vider();   // les suivantes, rangées derrière la première, partent une à une
  assert.equal(photosServeur(srv).length, 4);
  assert.equal(envoisImage(o), 4);
  assert.equal(srv.fichiers().length, 4);
});

test('légende puis geste aussitôt (deux écritures en vol) : la seconde part avec la révision rendue par la première', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  o.reseau.delai = () => 30;
  const a = o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'legenderPhoto', id: srv.act, photo: idPh, legende: 'Légende 2d' });
  const b = o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act });
  const r = await Promise.allSettled([a, b]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'fulfilled']);
  const s = srv.doc().actions[0];
  assert.equal(s.photos[0].legende, 'Légende 2d');
  assert.equal(s.statut, 'termine');
});

test('serveur occupé pendant l\'envoi en ligne d\'une photo : la photo reste en attente puis part', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.avant = (d, a) => { srv.env.etat.verrouLibre = a !== 'envoyerPhoto'; };
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  assert.equal(d._local, true, 'gardée sur l\'appareil, envoi plus tard');
  await vider();
  assert.equal(o.stock.size, 1, 'image gardée');
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'attente']]);
  o.reseau.avant = null; srv.env.etat.verrouLibre = true;
  await o.M.synchroniser(); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 1);
});

test('conflit avec un collègue pendant l\'envoi en ligne d\'une photo : relue et renvoyée, jamais perdue', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-01', operation: 'commenterAction', id: srv.act2, texte: 'collègue' });
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await vider();
  assert.equal(photosServeur(srv).length, 1, 'photo arrivée');
  assert.equal(srv.doc().actions[1].notes.length, 1, 'la note du collègue est conservée');
  assert.deepEqual(etatsFile(o), []);
  assert.ok(d);
});

test('erreur passagère pendant la synchro (OCCUPE, ERREUR) : l\'op reste en attente et repart, jamais « refusée »', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  let n = 0;
  o.reseau.avant = (d, a) => { srv.env.etat.verrouLibre = !(a === 'envoyerPhoto' && ++n === 1); };
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'attente']]);
  assert.equal(o.M.etat().enLigne, true);
  await o.M.synchroniser(); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 1);
});

test('op refusée : « Réessayer » la remet en attente et la renvoie ; abandonner une photo retire aussi ses légendes', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'note' });
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act2, JPEG, '');
  const idPh = d.actions[1].photos[0].id;
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'legenderPhoto', id: srv.act2, photo: idPh, legende: 'L' });
  // le compte perd le droit d'écrire : tout est refusé (ACCES)
  srv.env.script.setProperty('AP2_ROLES', JSON.stringify({ 'damien@exemple.fr': 'lecture' }));
  srv.env.script.setProperty('AP2_PROPRIETAIRE', 'autre@exemple.fr');
  await retablir(o);
  assert.deepEqual(etatsFile(o).map(x => x[1]), ['refusee', 'refusee', 'refusee']);
  srv.env.script.setProperty('AP2_ROLES', JSON.stringify({ 'damien@exemple.fr': 'ecriture' }));
  const note = o.M.file()[0];
  await o.M.resoudre(note.id, 'reessayer'); await vider();
  assert.equal(srv.doc().actions[0].notes.length, 1, 'la note est partie');
  const photo = o.M.file().find(x => x.a === 'envoyerPhoto');
  await o.M.resoudre(photo.id, 'abandonner'); await vider();
  assert.deepEqual(etatsFile(o), [], 'la légende de la photo abandonnée part avec elle');
  assert.equal(o.stock.has(idPh), false);
});

test('connexion IndexedDB perdue : la photo reste en attente (pas « introuvable »), la base est rouverte et l\'envoi se fait', async () => {
  const srv = serveur();
  let perdue = false;
  const o = await ouvert(srv, { idb: { perdue: () => perdue } });
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  perdue = true;
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'attente']], 'pas refusée : l\'image est toujours là');
  await assert.rejects(o.P.local(o.M.file()[0].id.replace(/^op-/, 'pho-')), 'une erreur de lecture n\'est pas une absence');
  perdue = false;
  await o.M.synchroniser(); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 1);
  assert.ok(o.idb.compte.ouvertures >= 2, 'base rouverte après la perte de connexion');
});

test('image vraiment absente de l\'appareil : refusée « introuvable » (seul cas où l\'image manque)', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.stock.clear();
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'refusee']]);
  assert.match(o.M.file()[0].message, /introuvable/i);
});

test('synchro interrompue : les ops restantes partent avec la révision enchaînée, sans faux conflit', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  for (let i = 0; i < 3; i++) await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.reseau.coupe = false;
  let n = 0;
  o.reseau.avant = (d, a) => { if (a === 'envoyerPhoto' && ++n === 2) o.reseau.coupe = true; };
  o.M.sonder(); await vider();
  assert.equal(photosServeur(srv).length, 1);
  o.reseau.coupe = false; o.reseau.avant = null;
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 3);
});

test('synchro interrompue sans aucun succès : la vue locale ne double pas les saisies en attente', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.reseau.coupe = false;
  o.reseau.avant = () => { o.reseau.coupe = true; };
  o.M.sonder(); await vider();
  assert.equal(o.M.chantier('24-117', PRJ(srv)).actions[0].photos.length, 1);
});

test('op ajoutée pendant une synchro en cours : envoyée à la fin du tour, sans autre déclencheur', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.reseau.coupe = false;
  o.reseau.delai = (d, a) => (a === 'envoyerPhoto' ? 40 : 1);
  o.M.sonder(); await attendre(15);
  assert.equal(o.M.etat().synchro, true);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await attendre(150); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 2);
});

test('C3 saisies hors ligne pendant qu\'un collègue écrit sur le même projet : relues et rejouées, rien n\'est perdu (v19 : fusion)', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'a' });
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'b' });
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-02', operation: 'commenterAction', id: srv.act2, texte: 'collègue' });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [], 'aucune fenêtre de conflit : la fusion s\'est faite');
  assert.deepEqual(srv.doc().actions[0].notes.map(n => n.texte), ['a', 'b']);
  assert.deepEqual(srv.doc().actions[1].notes.map(n => n.texte), ['collègue'], 'la saisie du collègue est gardée');
  assert.equal(o.reseau.journal.filter(x => x.code === 'CONFLIT').length, 1, 'un seul conflit, résolu par la relecture');
});

test('C1 CR émis hors ligne pendant qu\'un collègue écrit : renvoyé avec ses propres valeurs (n°, heure, contenu imprimé), jamais renuméroté ; E38 rappel après la synchro', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  let rappels = 0;
  o.M.apresSynchro(() => { rappels++; });
  couper(o);
  const d0 = o.M.chantier('24-117', PRJ(srv));
  const le = new Date(Date.now() - 60000).toISOString();
  const imprime = o.ctx.CHANTIER_.contenuCR(d0, o.M.aujourdhui(), le);
  const local = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'emettreCR', numero: imprime.numero, le, aujourdhui: o.M.aujourdhui(), instantane: imprime });
  assert.equal(local._local, true);
  const idCR = local.cr.emis[0].id;
  // le collègue ajoute une action et émet le n°1 avant le retour du réseau
  let rev = srv.doc().rev;
  rev = srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev, op: 'op-collegue-cr1', operation: 'ajouterAction', texte: 'Ajout du collègue' }).r.rev;
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev, op: 'op-collegue-cr2', operation: 'emettreCR' });
  await retablir(o); await vider();
  assert.deepEqual(etatsFile(o), [], 'pas de fenêtre « Réappliquer » : l\'émission est renvoyée telle quelle');
  const e = srv.doc().cr.emis.find(x => x.id === idCR);
  assert.equal(e.numero, 1, 'n° imprimé gardé (doublon signalé, pas renuméroté)');
  assert.equal(e.le, le, 'heure de l\'appareil');
  assert.equal(e.instantane.requises.length, imprime.requises.length, 'contenu imprimé, sans l\'ajout du collègue');
  assert.ok(rappels >= 1, 'le noyau est rappelé après la synchronisation (dépôt des CR en attente)');
});

test('C3 geste en ligne sur une version dépassée : rejoué sur la version actuelle, sans perte ni message de conflit', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-04', operation: 'commenterAction', id: srv.act2, texte: 'collègue' });
  const d = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act });
  assert.equal(d.actions[0].statut, 'termine', 'le geste est fait');
  assert.equal(d.actions[1].notes.length, 1, 'la vue rendue contient l\'écriture du collègue');
  assert.equal(srv.doc().actions[0].statut, 'termine');
  assert.deepEqual(etatsFile(o), []);
});

test('C3 geste en ligne qui ne s\'applique plus sur la version actuelle (action supprimée par un collègue) : refusé, avec la raison', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-05', operation: 'supprimerAction', id: srv.act });
  await assert.rejects(o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act }), /collègue a modifié ce projet entre-temps/);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.doc().actions.length, 1);
});

test('C3 hors ligne : saisie qui ne s\'applique plus après relecture → « refusée » (Réessayer ou Abandonner), la suite part', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act });
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act2, texte: 'suite' });
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-06', operation: 'supprimerAction', id: srv.act });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['terminerAction', 'refusee']]);
  assert.deepEqual(srv.doc().actions[0].notes.map(n => n.texte), ['suite']);
});

test('conflit qui persiste au nouvel essai : « Réappliquer / Abandonner » ; abandonner relance la synchro des saisies restées en attente', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'a' });
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'b' });
  let n = 0;
  // un collègue écrit juste avant chacun des deux premiers envois : l'op relue tombe encore en conflit
  o.reseau.avant = (d, a) => { if (d === 'chantier' && a === 'appliquer' && n < 2) srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-1' + (n++), operation: 'commenterAction', id: srv.act2, texte: 'collègue ' + n }); };
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['commenterAction', 'conflit'], ['commenterAction', 'attente']]);
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await vider();
  assert.deepEqual(etatsFile(o), [], 'la 2e saisie est partie (relue et rejouée)');
  assert.deepEqual(srv.doc().actions[0].notes.map(n => n.texte), ['b']);
});

test('envoi d\'une image : délai proportionnel à sa taille ; un délai dépassé ne coupe pas l\'appli et l\'image n\'est pas renvoyée si le serveur l\'a', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  const grosse = 'data:image/jpeg;base64,' + 'A'.repeat(400000);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, grosse, '');
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act2, texte: 'note' });
  o.reseau.expirer = (d, a) => (a === 'envoyerPhoto' ? 'apres' : null);
  await retablir(o);
  const envoi = o.reseau.journal.find(x => x.a === 'envoyerPhoto');
  assert.ok(envoi.delai > 45000 + 90000, 'délai allongé pour 400 Ko : ' + envoi.delai);
  assert.equal(o.M.etat().enLigne, true, 'l\'appli reste en ligne');
  assert.equal(photosServeur(srv).length, 1, 'le serveur a appliqué l\'envoi');
  o.reseau.expirer = null;
  await o.M.synchroniser(); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(envoisImage(o), 1, 'image envoyée une seule fois');
  assert.equal(srv.fichiers().length, 1);
  assert.equal(srv.doc().actions[1].notes.length, 1, 'la note est partie');
});

test('stockage plein : les images déjà envoyées sont libérées puis la photo est rangée', async () => {
  const srv = serveur();
  const o = await ouvert(srv, { idb: { plein: (stock, v) => !stock.has(v.id) && stock.size >= 3 } });
  for (let i = 0; i < 3; i++) await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await vider();
  assert.equal(photosServeur(srv).length, 3);
  const r = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '').then(() => 'ok', e => e.message);
  assert.equal(r, 'ok');
  assert.equal(photosServeur(srv).length, 4);
});

test('cache des images envoyées plafonné ; images en attente jamais touchées', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  for (let i = 0; i < 5; i++) await o.P.garder('pho-env-' + i, '24-117', PRJ(srv), JPEG, true);
  await o.P.garder('pho-att', '24-117', PRJ(srv), JPEG, false);
  const n = await o.P.nettoyer(2);
  assert.equal(n, 3);
  assert.equal(o.stock.has('pho-att'), true);
  assert.equal([...o.stock.values()].filter(v => v.envoyee).length, 2);
});

test('onglet fermé pendant un envoi en ligne : l\'op est retrouvée au rechargement et repart (sans doublon)', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  o.reseau.delai = () => 1000;   // l'envoi n'aboutit jamais côté onglet
  o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  await attendre(20);
  const o2 = onglet(srv, { ls, stock });
  await o2.M.demarrer(); await vider();
  assert.deepEqual(etatsFile(o2), []);
  assert.equal(photosServeur(srv).length, 1);
});

test('photo rangée sur l\'appareil mais jamais mise en file (onglet fermé avant) : renvoyée au démarrage suivant', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  await o.P.garder('pho-orpheline-1', '24-117', PRJ(srv), JPEG, false, { action: srv.act, legende: 'retrouvée' });
  const o2 = onglet(srv, { ls, stock });
  await o2.M.demarrer(); await vider(80);
  const p = photosServeur(srv);
  assert.deepEqual(p.map(x => [x.id, x.legende, !!x.fichier]), [['pho-orpheline-1', 'retrouvée', true]]);
  assert.deepEqual(etatsFile(o2), []);
});

test('abandon d\'une photo pendant une panne d\'IndexedDB : l\'effacement est refait au démarrage suivant', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  let perdue = false;
  const o = await ouvert(srv, { ls, stock, idb: { perdue: () => perdue } });
  couper(o);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  perdue = true;
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await vider();
  assert.equal(stock.has(idPh), true, 'base illisible : rien n\'a pu être effacé');
  perdue = false;
  const o2 = onglet(srv, { ls, stock });
  await o2.M.demarrer(); await vider(80);
  assert.equal(stock.has(idPh), false);
  assert.equal(photosServeur(srv).length, 0, 'la photo abandonnée n\'est pas renvoyée');
});

test('C3 photo et légende hors ligne pendant qu\'un collègue écrit : relues et rejouées, la légende suit sans faux conflit', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  couper(o);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'legenderPhoto', id: srv.act, photo: idPh, legende: 'Vue face' });
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: PRJ(srv), rev: srv.doc().rev, op: 'op-collegue-03', operation: 'commenterAction', id: srv.act2, texte: 'collègue' });
  await retablir(o); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(photosServeur(srv).map(p => [p.legende, !!p.fichier]), [['Vue face', true]]);
  assert.equal(srv.doc().actions[1].notes.length, 1);
});

test('Y1 réponse perdue sur l\'envoi direct d\'une photo, puis suppression : la suppression part derrière la photo', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.perdreReponse = (d, a) => a === 'envoyerPhoto';
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.reseau.perdreReponse = null;
  const idPh = d.actions[0].photos[0].id;
  assert.equal(photosServeur(srv).length, 1, 'le serveur a appliqué la photo');
  assert.equal(o.M.file()[0].tente, true, 'l\'op est marquée « tentée »');
  const apres = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  assert.equal((apres.actions[0].photos || []).length, 0, 'la photo disparaît de la vue');
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'attente'], ['retirerPhoto', 'attente']], 'pas d\'annulation sur place');
  assert.equal(o.stock.has(idPh), true, 'image gardée tant que la suppression n\'est pas acceptée');
  await retablir(o); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 0, 'la photo supprimée disparaît du serveur');
  assert.equal(o.stock.has(idPh), false, 'image effacée une fois la suppression acceptée');
});

test('Y1 délai dépassé (le serveur a reçu l\'image), suppression aussitôt en ligne : la photo est retirée du serveur', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.expirer = (d, a) => (a === 'envoyerPhoto' ? 'apres' : null);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  o.reseau.expirer = null;
  const idPh = d.actions[0].photos[0].id;
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  await vider(); await o.M.synchroniser(); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 0, 'la photo supprimée disparaît du serveur');
  assert.equal(envoisImage(o), 1, 'image envoyée une seule fois');
});

test('Y1 « tentée » survit au rechargement de l\'onglet : la suppression ne peut plus annuler l\'envoi sur place', async () => {
  const srv = serveur();
  const ls = new Map(), stock = new Map();
  const o = await ouvert(srv, { ls, stock });
  o.reseau.perdreReponse = (d, a) => a === 'envoyerPhoto';
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  const o2 = onglet(srv, { ls, stock, reseau: { coupe: true } });
  o2.M.demarrer().catch(() => {}); await vider();
  assert.equal(o2.M.file()[0].tente, true);
  await o2.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  await retablir(o2); await vider();
  assert.equal(photosServeur(srv).length, 0);
  assert.deepEqual(etatsFile(o2), []);
});

test('Y3 erreur qui revient à chaque essai : après 3 essais l\'op est « refusée » (Réessayer, Abandonner), la suite du document part', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  let panne = true;
  const brut = o.AP2.rpcBrut;
  o.AP2.rpcBrut = (d, a, x, dl) => (panne && x && x.operation === 'commenterAction' ? Promise.reject(Object.assign(new Error('Erreur inattendue du serveur : bogue'), { code: 'ERREUR' })) : brut(d, a, x, dl));
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act2, texte: 'note' });
  assert.equal(o.M.etat().reessai, 1, 'nouvel essai annoncé (pas « envoi au retour du réseau »)');
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  for (let i = 0; i < 3; i++) { await o.M.synchroniser(); await vider(); }
  const f = o.M.file();
  assert.deepEqual(f.map(x => [x.x.operation, x.etat]), [['commenterAction', 'refusee']], 'file : ' + JSON.stringify(f.map(x => ({ op: x.x.operation, etat: x.etat, rev: x.x.rev, essais: x.essais, message: x.message }))) + ' · serveur rev ' + srv.doc().rev + ' · appels ' + JSON.stringify(o.reseau.journal.map(z => [z.a, z.operation, z.rev, z.code])));
  assert.match(f[0].message, /bogue/);
  assert.match(f[0].message, /3 essais/);
  assert.equal(srv.doc().actions[1].statut, 'termine', 'la saisie suivante n\'est plus bloquée');
  panne = false;
  await o.M.resoudre(f[0].id, 'reessayer'); await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(srv.doc().actions[1].notes.length, 1, 'Réessayer renvoie la note');
});

test('Y3 serveur occupé à chaque essai : l\'op reste en attente (jamais refusée pour OCCUPE)', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  o.reseau.avant = (d, a, x) => { srv.env.etat.verrouLibre = !(x && x.operation === 'commenterAction'); };
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act2, texte: 'note' });
  for (let i = 0; i < 4; i++) { await o.M.synchroniser(); await vider(); }
  assert.deepEqual(etatsFile(o), [['commenterAction', 'attente']]);
});

test('Y4 connexion IndexedDB perdue signalée par onabort (sans exception) : la base est rouverte au prochain essai', async () => {
  const srv = serveur();
  let avortee = false;
  const o = await ouvert(srv, { idb: { avortee: () => avortee } });
  couper(o);
  await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  avortee = true;
  await retablir(o);
  avortee = false;
  assert.deepEqual(etatsFile(o), [['ajouterPhoto', 'attente']], 'lecture en échec : en attente, pas refusée');
  const avant = o.idb.compte.ouvertures;
  await o.M.synchroniser(); await vider();
  assert.ok(o.idb.compte.ouvertures > avant, 'base rouverte');
  assert.deepEqual(etatsFile(o), []);
  assert.equal(photosServeur(srv).length, 1);
});

test('Y6 rafraîchir ne rejoue pas une saisie en attente sur un document gardé hors préchargement (déjà projeté)', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const brut = o.AP2.rpcBrut;
  const cle = 'chantier:24-117/' + PRJ(srv);
  o.AP2.rpcBrut = (d, a, x, dl) => {
    if (x && x.operation === 'commenterAction') return Promise.reject(Object.assign(new Error('Erreur inattendue du serveur'), { code: 'ERREUR' }));
    return brut(d, a, x, dl).then(t => { if (d === 'affaires' && a === 'tout') delete t.chantiers[cle]; return t; });
  };
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'commenterAction', id: srv.act, texte: 'une seule fois' });
  assert.equal(o.M.chantier('24-117', PRJ(srv)).actions[0].notes.length, 1);
  await o.M.rafraichir(); await vider();
  assert.equal(o.M.chantier('24-117', PRJ(srv)).actions[0].notes.length, 1, 'la note n\'est pas doublée dans la vue');
});

test('U3 photo envoyée encore citée par un CR émis, supprimée en ligne : image gardée sur l\'appareil, avertissement rendu à l\'appelant seulement', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  await vider();
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'emettreCR' });
  const r = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  assert.match(r.avertissement || '', /compte rendu émis/, 'avertissement du serveur rendu à l\'appelant');
  await vider();
  assert.equal(o.stock.has(idPh), true, 'image gardée : le CR émis la cite encore (réimpression)');
  assert.equal(o.M.chantier('24-117', PRJ(srv)).avertissement, undefined, 'avertissement pas gardé dans la copie locale');
  const r2 = await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'terminerAction', id: srv.act2 });
  assert.equal(r2.avertissement, undefined, 'pas d\'avertissement périmé sur l\'écriture suivante');
});

test('U3 même cas hors ligne : la suppression part à la synchro, l\'image citée par le CR émis reste sur l\'appareil', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  const d = await o.M.chantierPhoto('24-117', PRJ(srv), srv.act, JPEG, '');
  const idPh = d.actions[0].photos[0].id;
  await vider();
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'emettreCR' });
  couper(o);
  await o.M.chantierAppliquer('24-117', PRJ(srv), { operation: 'retirerPhoto', id: srv.act, photo: idPh });
  await retablir(o);
  assert.equal(photosServeur(srv).length, 0);
  assert.deepEqual(etatsFile(o), []);
  await vider();
  assert.equal(o.stock.has(idPh), true);
  assert.equal(o.M.chantier('24-117', PRJ(srv)).avertissement, undefined);
});

test('rpc : délai propre à l\'appel ; un délai dépassé est signalé (RESEAU, delai = vrai)', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const run = { withSuccessHandler() { return run; }, withFailureHandler() { return run; }, rpc() { /* jamais de réponse */ } };
  const ctx = { setTimeout, clearTimeout, Promise, Error, Object, JSON, Math };
  ctx.window = ctx; ctx.google = { script: { run } };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../app/noyau/rpc.js', import.meta.url), 'utf8'), ctx);
  const debut = Date.now();
  const e = await ctx.AP2.rpcBrut('chantier', 'envoyerPhoto', {}, 40).then(() => null, x => x);
  assert.equal(e.code, 'RESEAU');
  assert.equal(e.delai, true);
  assert.ok(Date.now() - debut < 1000, 'le délai passé à l\'appel remplace les 45 s par défaut');
});
