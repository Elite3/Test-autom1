// Essais, tranche E7 : ↑ Exporter / ↓ Importer (v19 exportBackup, collecterToutesLesDonnees, restaurerPerProjet_,
// envoiPhotosRestaurees_, mergeEssaisState). Sur le banc du noyau (vrai serveur, vrais magasin.js et photos.js) : tous les
// projets avec leurs photos, sauvegarde incomplète hors ligne, chaque campagne rendue à son projet, projet introuvable → le
// projet ouvert, lots, photos reprises jamais doublées, sauvegarde v19 et plan d'actions refusés avec leur message.
// Les gestes de l'écran (⋯ › ↑ / ↓) sont parcourus dans interface.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serveur, ouvert, couper, retablir, vider, j, JPEG } from './navigateur.mjs';

/** Onglet du banc avec les deux modules de sauvegarde (celui des Essais reprend la collecte de celui des Interventions). */
async function onglet(srv, opts) {
  const o = await ouvert(srv, { ...opts, noyau: ['noyau/interventions-sauvegarde.js', 'noyau/essais-sauvegarde.js'] });
  o.S = o.AP2.essaisSauvegarde;
  return o;
}
let n = 0;
/** Une op Essais écrite au serveur (par « un autre appareil »). */
function ecrire(srv, projet, x, le) {
  const rev = srv.appel('essais', 'lire', { code: '24-117', projet }).r.rev || 0;
  const r = srv.appel('essais', 'appliquer', { code: '24-117', projet, rev, op: 'op-srv-' + (++n), ...x, ...(le ? {} : {}) });
  assert.ok(r.ok, JSON.stringify(r));
  return r.r;
}
const lireEss = (srv, projet) => srv.appel('essais', 'lire', { code: '24-117', projet }).r;
function deuxiemeProjet(srv, nom = 'Boues') {
  const rev = srv.appel('affaires', 'lire', { code: '24-117' }).r.rev;
  return srv.appel('affaires', 'ajouterProjet', { code: '24-117', rev, nom, op: 'op-projet-' + nom }).r.projets.find(p => p.nom.toUpperCase() === nom.toUpperCase()).id;
}
/** Campagne FAT (P001 avec un essai et une photo d'étude au Drive) dans le projet prj. */
function campagneAvecPhoto(srv, prj, nom = 'FAT') {
  let d = ecrire(srv, prj, { operation: 'creerCampagne', nom });
  const cmp = d.campagnes[d.campagnes.length - 1].id;
  d = ecrire(srv, prj, { operation: 'creerPoint', campagne: cmp, titre: 'Arrêt' });
  const pt = d.campagnes.find(c => c.id === cmp).points[0].id;
  d = ecrire(srv, prj, { operation: 'creerEssai', point: pt, verdict: 'ok' });
  const ess = d.campagnes.find(c => c.id === cmp).points[0].essais[0].id;
  const r = srv.appel('essais', 'envoyerPhoto', { code: '24-117', projet: prj, rev: lireEss(srv, prj).rev, op: 'op-photo-' + (++n), id: pt, legende: 'Vue', donnees: JPEG });
  assert.ok(r.ok, JSON.stringify(r));
  return { cmp, pt, ess };
}

test('lire : sauvegarde v2 (blocs par projet) ou document d\'un projet ; v19 et plan d\'actions refusés avec leur message ; autre module, version plus récente, invalide', async () => {
  const srv = serveur();
  const o = await onglet(srv);
  const S = o.S;
  const r = j(S.lire({ format: 'autopilot2-essais-sauvegarde', sauvegarde: 1, projets: [{ code: 'A', projet: 'p', nom: 'A · P', campagnes: [{ id: 'cmp-1' }, null] }, null] }));
  assert.deepEqual(r, { blocs: [{ code: 'A', projet: 'p', nom: 'A · P', campagnes: [{ id: 'cmp-1' }] }] });
  assert.deepEqual(j(S.lire({ format: 'autopilot2-essais', affaire: 'A', projet: 'p', campagnes: [{ id: 'cmp-2' }] })).blocs[0].campagnes, [{ id: 'cmp-2' }]);
  const v19 = S.lire({ campaigns: { c1: { id: 'c1', points: [] } }, _export: { complet: true } });
  assert.equal(v19.refus, 'v19');
  assert.equal(v19.message, 'Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.');
  const plan = S.lire({ items: [], projects: ['X'] });
  assert.equal(plan.refus, 'plan');
  assert.equal(plan.message, 'Ce fichier est un export de plan d\'actions, pas une sauvegarde complète. Utilisez le fichier généré par "↑ Exporter".');
  assert.match(S.lire({ format: 'autopilot2-interventions', projets: [] }).message, /pas une sauvegarde des Essais \(« autopilot2-interventions »\)/);
  assert.equal(S.lire({ format: 'autopilot2-essais-sauvegarde', sauvegarde: 2, projets: [] }).refus, 'autre');
  assert.equal(S.lire(null).message, 'Le fichier ne contient pas de données valides.');
  assert.equal(S.lire({ x: 1 }).message, 'Sauvegarde invalide : propriété "campaigns" manquante ou incorrecte.');
  assert.deepEqual(j(S.compter([{ campagnes: [{ points: [{ etude: { photos: [{ id: 'pho-a', donnees: JPEG }, { id: 'pho-b' }] }, essais: [{ photos: [{ id: 'pho-c', donnees: JPEG }] }] }, {}] }, { points: [] }] }])),
    { campagnes: 2, points: 2, images: 2 });
});

test('↑ Exporter (banc) : tous les projets relus, photos en base64 (Drive), marques de l\'appareil retirées, essais-backup-AAAA-MM-JJ.json ; hors ligne : INCOMPLET (non vérifiés), projet ouvert compté lu', async () => {
  const srv = serveur();
  const prj2 = deuxiemeProjet(srv);
  const a = campagneAvecPhoto(srv, srv.prj);
  const o = await onglet(srv);
  // après le chargement, un autre appareil crée une campagne dans BOUES : relue à l'export
  ecrire(srv, prj2, { operation: 'creerCampagne', nom: 'SAT' });
  const r = await o.S.sauvegarder('2026-12-01');
  assert.equal(r.nom, 'essais-backup-2026-12-01.json');
  assert.equal(r.bilan.complet, true, JSON.stringify(r.bilan));
  assert.equal(r.photos, 1);
  const f = JSON.parse(r.texte);
  assert.equal(f.format, 'autopilot2-essais-sauvegarde');
  assert.equal(f.sauvegarde, 1);
  assert.deepEqual(f.projets.map(p => [p.nom, p.campagnes.map(c => c.nom)]).sort(), [['24-117 · BOUES', ['SAT']], ['24-117 · TRAITEMENT', ['FAT']]]);
  const pt = f.projets.find(p => p.projet === srv.prj).campagnes[0].points[0];
  assert.equal(pt.id, a.pt);
  assert.equal(pt.etude.photos[0].donnees, JPEG, 'image lue au Drive');
  // hors ligne, une saisie non envoyée : dans le fichier ; copies non vérifiées (sauf le projet ouvert)
  couper(o);
  await o.M.appliquer('essais', '24-117', prj2, { operation: 'creerCampagne', nom: 'Hors ligne' });
  const h = await o.S.sauvegarder('2026-12-01', '24-117/' + srv.prj);
  assert.equal(h.bilan.complet, false);
  assert.deepEqual(j(h.bilan.marque.nonVerifies), ['24-117 · BOUES']);
  assert.match(h.bilan.texte, /^1 projet lu sur cet appareil seulement, non vérifié auprès du serveur \(24-117 · BOUES\)$/);
  const fh = JSON.parse(h.texte);
  assert.deepEqual(fh._export.nonVerifies, ['24-117 · BOUES']);
  assert.ok(fh.projets.find(p => p.projet === prj2).campagnes.some(c => c.nom === 'Hors ligne'));
  assert.ok(!h.texte.includes('"_local"'), 'aucune marque de l\'appareil');
  await retablir(o); await vider(80);
});

test('↓ Importer (banc) : chaque campagne retourne dans SON projet ; projet introuvable → le projet ouvert, dit ; fusion v19 appliquée par le serveur ; photos des éléments repris envoyées avec leur origine ; recommencer ne double rien', async () => {
  const srv = serveur();
  const prj2 = deuxiemeProjet(srv);
  const a = campagneAvecPhoto(srv, srv.prj);
  const b = campagneAvecPhoto(srv, prj2, 'SAT');
  const o = await onglet(srv);
  const sauve = JSON.parse((await o.S.sauvegarder('2026-12-01')).texte);
  // l'état change ensuite : la campagne SAT est supprimée, l'essai de FAT est retouché (mesure plus récente ici)
  ecrire(srv, prj2, { operation: 'supprimerCampagne', id: b.cmp });
  // le fichier porte aussi un bloc d'un projet qui n'existe plus ici
  const vieux = JSON.parse(JSON.stringify(sauve.projets.find(p => p.projet === prj2)));
  vieux.code = '23-001'; vieux.projet = 'prj-disparu'; vieux.nom = '23-001 · VIEUX';
  vieux.campagnes[0].id = 'cmp-vieux'; vieux.campagnes[0].nom = 'Ancienne';
  vieux.campagnes[0].points[0].id = 'pt-vieux'; vieux.campagnes[0].points[0].essais[0].id = 'ess-vieux';
  sauve.projets.push(vieux);
  await vider(80);
  const l = o.S.lire(sauve);
  assert.deepEqual(j(o.S.compter(l.blocs)), { campagnes: 3, points: 3, images: 3 });
  // ouvert : BOUES (prj2)
  const p = await o.S.preparer(l.blocs, { code: '24-117', projet: prj2 });
  assert.deepEqual(j(p.absents), ['23-001 · VIEUX']);
  assert.deepEqual(j(p.cibles.map(c => [c.nom, c.campagnes.map(x => x.nom)])).sort(), [['24-117 · BOUES', ['SAT', 'Ancienne']], ['24-117 · TRAITEMENT', ['FAT']]]);
  assert.equal(await o.S.verifier(p.cibles), '');
  const r = await o.S.restaurer(p.cibles);
  await vider(120);
  assert.deepEqual(j(r.echecs), []);
  assert.deepEqual(j(r.enAttente), []);
  assert.deepEqual(j(r.refus), []);
  assert.equal(r.photos, 2, 'SAT (supprimée, revenue) et Ancienne : leurs photos ; celle de FAT est déjà là');
  const d1 = lireEss(srv, srv.prj), d2 = lireEss(srv, prj2);
  assert.deepEqual(d1.campagnes.map(c => c.nom), ['FAT'], 'rien de doublé dans TRAITEMENT');
  assert.equal(d1.campagnes[0].points[0].etude.photos.length, 1);
  assert.deepEqual(d2.campagnes.map(c => c.nom), ['SAT', 'Ancienne']);
  const ph = d2.campagnes[0].points[0].etude.photos;
  assert.equal(ph.length, 1);
  assert.equal(ph[0].origine, sauve.projets.find(x => x.projet === prj2).campagnes[0].points[0].etude.photos[0].id, 'origine = id de la photo dans la sauvegarde');
  assert.ok(ph[0].fichier, 'fichier déposé au Drive');
  const fichiers = srv.fichiers('Essais').length;
  // recommencer : rien de doublé, aucune photo renvoyée ; les ops sont servies sans écrire
  const revs = [d1.rev, d2.rev];
  const p2 = await o.S.preparer(o.S.lire(sauve).blocs, { code: '24-117', projet: prj2 });
  const r2 = await o.S.restaurer(p2.cibles);
  await vider(120);
  assert.equal(r2.photos, 0);
  assert.deepEqual([lireEss(srv, srv.prj).rev, lireEss(srv, prj2).rev], revs, 'restauration sans effet : rien écrit');
  assert.equal(srv.fichiers('Essais').length, fichiers, 'aucun fichier Drive de plus');
  assert.deepEqual(j(o.M.file()), []);
});

test('↓ Importer (banc) : essai plus récent dans la sauvegarde → remplacé, photos de l\'appareil gardées, ses photos absentes reprises ; essai plus récent ici → non repris ; statut le plus avancé', async () => {
  const srv = serveur();
  const a = campagneAvecPhoto(srv, srv.prj);
  const o = await onglet(srv);
  const sauve = JSON.parse((await o.S.sauvegarder('2026-12-01')).texte);
  const c = sauve.projets[0].campagnes[0];
  const e = c.points[0].essais[0];
  e.criteres[0].mesure = 'nok';
  e.modifie = { par: 'autre@x.fr', le: '2099-01-01T00:00:00.000Z' };
  e.photos = [{ id: 'pho-de-la-sauvegarde', legende: 'Plaque', donnees: JPEG }];
  c.points[0].statut = 'reserve';
  // ici, une photo propre à cet appareil sur l'essai
  await o.M.photo('essais', '24-117', srv.prj, a.ess, JPEG, 'Ici');
  await vider(80);
  const p = await o.S.preparer(o.S.lire(sauve).blocs, { code: '24-117', projet: srv.prj });
  const r = await o.S.restaurer(p.cibles);
  await vider(120);
  assert.deepEqual(j(r.rapport.remplacees), [{ ou: 'FAT › P001 Arrêt', essai: 'Essai 1', photosGardees: 1, criteresRemplaces: true }]);
  const d = lireEss(srv, srv.prj), ess = d.campagnes[0].points[0].essais[0];
  assert.equal(ess.criteres[0].mesure, 'nok');
  assert.deepEqual(ess.photos.map(q => [q.legende, q.origine || '']), [['Ici', ''], ['Plaque', 'pho-de-la-sauvegarde']], 'aucune photo perdue, celle du fichier ajoutée à la suite');
  assert.equal(d.campagnes[0].points[0].statut, 'reserve', 'auto → reserve : plus avancé');
  // un essai plus récent ici que dans la sauvegarde : non repris
  const p2 = await o.S.preparer(o.S.lire(JSON.parse((await o.S.sauvegarder('2026-12-01')).texte)).blocs, { code: '24-117', projet: srv.prj });
  p2.cibles[0].campagnes[0].points[0].essais[0].criteres[0].mesure = 'ok';
  p2.cibles[0].campagnes[0].points[0].essais[0].modifie = { par: 'x', le: '2000-01-01T00:00:00.000Z' };
  const r2 = await o.S.restaurer(p2.cibles);
  await vider(80);
  assert.deepEqual(j(r2.rapport.nonReprises), [{ ou: 'FAT › P001 Arrêt', essai: 'Essai 1' }]);
  assert.equal(lireEss(srv, srv.prj).campagnes[0].points[0].essais[0].criteres[0].mesure, 'nok');
});

test('↓ Importer (banc) : lots de 500 points (une seule question, plusieurs ops) ; hors ligne → « pas encore envoyé » puis envoi au retour ; photos refusées sur l\'appareil → rien d\'écrit', async () => {
  const srv = serveur();
  const o = await onglet(srv);
  const grosse = { id: 'cmp-grosse', nom: 'Grosse', points: Array.from({ length: 620 }, (_, i) => ({ id: 'pt-g' + i, ref: 'P' + String(i + 1).padStart(3, '0'), titre: 'Point ' + i, essais: [] })) };
  grosse.points[3].etude = { photos: [{ id: 'pho-g3', legende: 'g', donnees: JPEG }] };
  const blocs = o.S.lire({ format: 'autopilot2-essais-sauvegarde', sauvegarde: 1, projets: [{ code: '24-117', projet: srv.prj, nom: 'x', campagnes: [grosse] }] }).blocs;
  const p = await o.S.preparer(blocs, { code: '24-117', projet: srv.prj });
  o.reseau.journal.length = 0;
  couper(o);
  const r = await o.S.restaurer(p.cibles);
  assert.deepEqual(j(r.enAttente), ['24-117 · TRAITEMENT'], 'hors ligne : pas encore envoyé');
  assert.equal(o.M.document('essais', '24-117', srv.prj).campagnes[0].points.length, 620, 'projection : tout est là');
  await retablir(o); await vider(160);
  const ops = o.reseau.journal.filter(x => x.operation === 'restaurer' && x.code === 'ok');
  assert.equal(ops.length, 2, '620 points : deux envois');
  const d = lireEss(srv, srv.prj);
  assert.equal(d.campagnes[0].points.length, 620);
  assert.equal(d.campagnes[0].points[3].etude.photos.length, 1);
  assert.deepEqual(j(o.M.file()), []);
  // photos refusées par l'appareil (stockage plein) : annulé, rien d'écrit
  const srv2 = serveur();
  const o2 = await onglet(srv2, { idb: { plein: () => true } });
  const p2 = await o2.S.preparer(o2.S.lire({ format: 'autopilot2-essais-sauvegarde', sauvegarde: 1, projets: [{ code: '24-117', projet: srv2.prj, campagnes: [{ id: 'cmp-a', nom: 'A', points: [{ id: 'pt-a', etude: { photos: [{ id: 'pho-a', donnees: JPEG }] } }] }] }] }).blocs, { code: '24-117', projet: srv2.prj });
  const r3 = await o2.S.restaurer(p2.cibles);
  assert.equal(r3.annule, true);
  await vider(40);
  assert.deepEqual(j(lireEss(srv2, srv2.prj).campagnes || []), []);
  assert.deepEqual(j((o2.M.document('essais', '24-117', srv2.prj) || {}).campagnes || []), [], 'appareil : rien non plus');
  assert.deepEqual(j(o2.M.file()), []);
});

test('↓ Importer (banc) : deux appareils hors ligne restaurent la même sauvegarde → une seule campagne, une seule photo sur le serveur et dans Drive', async () => {
  const srv = serveur();
  const A = await onglet(srv), B = await onglet(srv);
  const fichier = { format: 'autopilot2-essais-sauvegarde', sauvegarde: 1, projets: [{ code: '24-117', projet: srv.prj, campagnes: [{ id: 'cmp-a', nom: 'A', points: [{ id: 'pt-a', titre: 'Pa', etude: { photos: [{ id: 'pho-a', legende: 'L', donnees: JPEG }] } }] }] }] };
  for (const o of [A, B]) {
    couper(o);
    const p = await o.S.preparer(o.S.lire(JSON.parse(JSON.stringify(fichier))).blocs, { code: '24-117', projet: srv.prj });
    await o.S.restaurer(p.cibles);
  }
  await retablir(A); await vider(120); await retablir(B); await vider(120);
  const d = lireEss(srv, srv.prj);
  assert.equal(d.campagnes.length, 1);
  assert.deepEqual(d.campagnes[0].points[0].etude.photos.map(q => q.origine), ['pho-a']);
  assert.equal(srv.fichiers('Essais').filter(f => !f.isTrashed()).length, 1);
  assert.deepEqual(j(A.M.file()), []);
  assert.deepEqual(j(B.M.file()), []);
});
