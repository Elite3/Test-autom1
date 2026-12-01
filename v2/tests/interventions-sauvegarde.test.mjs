// Interventions, tranche T7 : sauvegarde et restauration (v19 exporterSauvegarde_, fusionnerPerProjet_,
// texteRestauration_, apBilanExport_). Règles pures (lecture du fichier, analyse, textes v19, bilan) et, sur le banc du
// noyau (vrai serveur, vrais magasin.js et photos.js), la collecte de tous les projets avec leurs images et la reprise
// d'une photo sous son identifiant d'origine. Les gestes de l'écran (☰ › ⬇ / ⬆) sont parcourus dans interface.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { serveur, ouvert, couper, retablir, vider, j, JPEG } from './navigateur.mjs';

const lire = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/** interventions-sauvegarde.js seul, avec les règles partagées (fonctions pures). */
function module() {
  const ctx = { window: { AP2: {} }, console, Promise };
  vm.createContext(ctx);
  vm.runInContext(lire('partage/interventions.js') + '\nwindow.INTERVENTIONS_ = INTERVENTIONS_; var INTERVENTIONS_ = window.INTERVENTIONS_;', ctx);
  vm.runInContext('var AP2 = window.AP2;' + lire('app/noyau/interventions-sauvegarde.js'), ctx);
  return ctx.window.AP2.interventionsSauvegarde;
}
/** Onglet du banc avec le module de sauvegarde (et AFFAIRES_ pour lister les projets des affaires). */
async function ongletSauvegarde(srv, opts) {
  const o = await ouvert(srv, { ...opts, noyau: ['noyau/interventions-sauvegarde.js'] });
  vm.runInContext(lire('partage/affaires.js') + '\nwindow.AFFAIRES_ = AFFAIRES_;', o.ctx);
  o.ctx.AFFAIRES_ = o.ctx.window.AFFAIRES_;
  o.S = o.AP2.interventionsSauvegarde;
  return o;
}
const IMG = 'data:image/jpeg;base64,QUJD';

test('lire : sauvegarde v2 (projets mis bout à bout) ou document d\'un projet ; v19, autre module ou version plus récente refusés ; le reste invalide', () => {
  const S = module();
  const r = S.lire({ format: 'autopilot2-interventions', sauvegarde: 1, projets: [{ code: 'A', fiches: [{ id: 'int-1' }, null] }, { fiches: [{ id: 'int-2' }, { pas: 'de id' }] }, {}] });
  assert.deepEqual(j(r.fiches.map(f => f.id)), ['int-1', 'int-2']);
  assert.deepEqual(j(S.lire({ format: 'autopilot2-interventions', fiches: [{ id: 'int-9' }] }).fiches), [{ id: 'int-9' }], 'un document de projet');
  const v19 = S.lire({ interventions: [{ id: 'x' }], _export: { complet: true } });
  assert.equal(v19.refus, 'v19');
  assert.equal(v19.message, 'Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.');
  assert.equal(S.lire({ format: 'autopilot2-chantier', actions: [] }).refus, 'autre');
  assert.match(S.lire({ format: 'autopilot2-chantier' }).message, /pas une sauvegarde des Interventions \(« autopilot2-chantier »\)/);
  assert.equal(S.lire({ format: 'autopilot2-interventions', sauvegarde: 2, projets: [] }).refus, 'autre', 'version plus récente');
  for (const o of [null, [], 'texte', { format: 'autopilot2-interventions' }, { fiches: [] }]) assert.equal(S.lire(o).refus, 'invalide', JSON.stringify(o));
});

test('analyser : nouvelles (sans images) dans le projet ouvert ; déjà ici ou ailleurs non recopiées ; photos reprises seulement si leur fiche ne les a pas (id ou origine) ; un id répété pris une fois', () => {
  const S = module();
  const cible = { cle: 'A/p1', nom: 'A · UN', doc: { fiches: [{ id: 'int-ici', photos: [{ id: 'pho-a' }, { id: 'pho-z', origine: 'pho-b' }] }] } };
  const autres = [{ cle: 'A/p2', nom: 'A · DEUX', doc: { fiches: [{ id: 'int-la', photos: [] }] } }];
  const fichier = [
    { id: 'int-neuve', titre: 'N', actionSuivi: { id: 'act-1', description: 'Vanne' }, photos: [{ id: 'pho-n', legende: 'Vue', donnees: IMG }, { id: 'pho-ref' }] },
    { id: 'int-ici', photos: [{ id: 'pho-a', donnees: IMG }, { id: 'pho-b', donnees: IMG }, { id: 'pho-c', legende: 'x'.repeat(300), donnees: IMG }] },
    { id: 'int-la', photos: [{ id: 'pho-d', donnees: IMG }, { id: 'pho-e', donnees: 'pas une image' }] },
    { id: 'int-neuve', titre: 'doublon dans le fichier', photos: [{ id: 'pho-n', donnees: IMG }] }
  ];
  const r = j(S.analyser(fichier, cible, autres));
  assert.equal(r.vus, 3);
  assert.deepEqual(r.nouvelles, [{ id: 'int-neuve', titre: 'N', actionSuivi: { id: 'act-1', description: 'Vanne' } }], 'lien d\'action gardé, images retirées');
  assert.equal(r.dejaIci, 1);
  assert.deepEqual(r.dejaAilleurs, { 'A · DEUX': 1 });
  assert.deepEqual(r.photos.map(p => [p.cle, p.fiche, p.id, p.deja, p.legende.length]), [
    ['A/p1', 'int-neuve', 'pho-n', false, 3],
    ['A/p1', 'int-ici', 'pho-c', true, 200],
    ['A/p2', 'int-la', 'pho-d', true, 0]], 'pho-a (même id) et pho-b (déjà reprise : origine) ne sont pas doublées ; une photo sans image ne part pas');
  assert.deepEqual(r.photosDeja, { 'A · UN': 1, 'A · DEUX': 1 });
});

test('textes v19 : question avant restauration, « Rien à restaurer », bilan d\'une sauvegarde incomplète', () => {
  const S = module();
  assert.equal(S.texteRestauration(2, 'A · UN', 1, { 'A · DEUX': 1, 'B · TROIS': 2 }, ['C · QUATRE'], { 'A · UN': 1 }),
    '2 fiches vont être restaurées dans le projet « A · UN ».' +
    '\n\nToutes vont dans le projet OUVERT, quelle que soit leur étiquette « Projet / ligne » (elle reste affichée telle quelle : elle ne range rien). Leurs photos vont dans le dossier de « A · UN ».' +
    '\n\n• 1 fiche déjà présente dans « A · UN » (même identifiant) : non recopiée.' +
    '\n• 3 fiches déjà rangées dans un autre projet (« A · DEUX » : 1, « B · TROIS » : 2) : laissées où elles sont.' +
    '\n\n• 1 photo de fiches déjà présentes, contenue dans la sauvegarde, sera reprise : gardée sur cet appareil puis envoyée dans le dossier du projet de leur fiche (« A · UN » : 1) (une photo restée en ⏳ revient). Ces fiches ne sont pas modifiées.' +
    '\n\n⚠ Projet non vérifié (document illisible) : « C · QUATRE ». Une fiche déjà rangée là serait doublée dans « A · UN ».' +
    '\n\nPour ranger ces fiches ailleurs : Annuler, ouvrir le bon projet, puis restaurer de nouveau.');
  assert.equal(S.texteRestauration(1, 'A · UN', 0, { 'A · DEUX': 1 }, [], {}),
    '1 fiche va être restaurée dans le projet « A · UN ».\n\nToutes vont dans le projet OUVERT, quelle que soit leur étiquette « Projet / ligne » (elle reste affichée telle quelle : elle ne range rien). Leurs photos vont dans le dossier de « A · UN ».' +
    '\n\n• 1 fiche déjà rangée dans un autre projet (« A · DEUX » : 1) : laissée où elle est.\n\nPour ranger ces fiches ailleurs : Annuler, ouvrir le bon projet, puis restaurer de nouveau.');
  assert.equal(S.texteRestauration(0, 'A · UN', 2, {}, [], { 'A · UN': 2 }),
    'Aucune fiche à ajouter dans le projet « A · UN » : celles de la sauvegarde sont déjà là (même identifiant).\n\n• 2 fiches déjà présentes dans « A · UN » (même identifiant) : non recopiées.' +
    '\n\n• 2 photos de fiches déjà présentes, contenues dans la sauvegarde, seront reprises : gardées sur cet appareil puis envoyées dans le dossier du projet de leur fiche (« A · UN » : 2) (une photo restée en ⏳ revient). Ces fiches ne sont pas modifiées.');
  assert.equal(S.texteRien('A · UN', 2, 1, { 'A · DEUX': 1 }, ['C · QUATRE', 'D · CINQ']),
    'Rien à restaurer dans « A · UN » : les 2 fiches de la sauvegarde sont déjà là (même identifiant), sans photo à reprendre.\n\n• 1 fiche déjà présente dans « A · UN » (même identifiant) : non recopiée.\n• 1 fiche déjà rangée dans un autre projet (« A · DEUX » : 1) : laissée où elle est.' +
    '\n\n⚠ Non vérifiés (document illisible) : « C · QUATRE », « D · CINQ ».\n\nRien n\'a changé.');
  assert.equal(S.texteRien('A · UN', 1, 1, {}, []), 'Rien à restaurer dans « A · UN » : la fiche de la sauvegarde est déjà là (même identifiant), sans photo à reprendre.\n\n• 1 fiche déjà présente dans « A · UN » (même identifiant) : non recopiée.\n\nRien n\'a changé.');
  assert.deepEqual(j(S.bilan([], [], 0)), { complet: true, texte: '', marque: { complete: true, manquantes: 0, projetsNonLus: [], nonVerifies: [] } });
  const b = j(S.bilan(['A · UN'], ['B · DEUX', 'C · TROIS'], 1));
  assert.equal(b.complet, false);
  assert.equal(b.texte, '1 projet non lu (A · UN) ; 2 projets lus sur cet appareil seulement, non vérifiés auprès du serveur (B · DEUX, C · TROIS) ; 1 photo absente de cet appareil et du Drive (ou Drive injoignable)');
  assert.deepEqual(b.marque, { complete: false, manquantes: 1, projetsNonLus: ['A · UN'], nonVerifies: ['B · DEUX', 'C · TROIS'] });
});

test('sauvegarde (banc) : tous les projets, photos en base64 (appareil ou Drive), marques de l\'appareil retirées ; hors ligne : incomplète (non vérifiés, document absent)', async () => {
  const srv = serveur();
  const prj2 = srv.appel('affaires', 'ajouterProjet', { code: '24-117', rev: srv.appel('affaires', 'lire', { code: '24-117' }).r.rev, nom: 'Boues', op: 'op-projet-boues' }).r.projets[1].id;
  // une fiche avec une photo déjà sur le serveur (déposée par un autre appareil)
  const d1 = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-fiche-s1', operation: 'creerFiche', date: '2026-11-20', numero: 'INT-2026-001', creeLe: '2026-11-20T08:00:00.000Z', titre: 'Pompe' }).r;
  srv.appel('interventions', 'envoyerPhoto', { code: '24-117', projet: srv.prj, rev: d1.rev, op: 'op-photo-s1', id: d1.fiches[0].id, legende: 'Vue', donnees: JPEG });
  const o = await ongletSauvegarde(srv);
  // une fiche créée hors ligne dans l'autre projet : gardée sur l'appareil, marquée _local
  couper(o);
  await o.M.appliquer('interventions', '24-117', prj2, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T08:00:00.000Z', titre: 'Boues' });
  const h = await o.S.sauvegarder('2026-11-30');
  assert.equal(h.nom, 'sauvegarde-interventions-2026-11-30.json', 'pas de suffixe de site (E7)');
  assert.equal(h.bilan.complet, false, 'hors ligne : copies non vérifiées auprès du serveur');
  assert.deepEqual(j(h.bilan.marque.nonVerifies), ['24-117 · BOUES', '24-117 · TRAITEMENT'].sort());
  // le projet ouvert compte comme lu, hors ligne aussi (v19 collecterToutesLesDonnees : le projet actif est « lu ») ;
  // seuls les autres sont « non vérifiés »
  const ho = await o.S.sauvegarder('2026-11-30', '24-117/' + srv.prj);
  assert.deepEqual(j(ho.bilan.marque.nonVerifies), ['24-117 · BOUES'], 'projet ouvert : jamais « non vérifié »');
  assert.match(ho.bilan.texte, /^1 projet lu sur cet appareil seulement, non vérifié auprès du serveur \(24-117 · BOUES\)( ;|$)/);
  await retablir(o); await vider(80);
  const r = await o.S.sauvegarder('2026-11-30');
  assert.equal(r.bilan.complet, true, JSON.stringify(r.bilan));
  assert.equal(r.photos, 1);
  const f = JSON.parse(r.texte);
  assert.equal(f.format, 'autopilot2-interventions');
  assert.equal(f.sauvegarde, 1);
  assert.deepEqual(f._export, { complete: true, manquantes: 0, projetsNonLus: [], nonVerifies: [] });
  assert.deepEqual(f.projets.map(p => [p.code, p.nom, p.fiches.map(x => x.titre)]).sort(), [['24-117', '24-117 · BOUES', ['Boues']], ['24-117', '24-117 · TRAITEMENT', ['Pompe']]]);
  const pompe = f.projets.find(p => p.projet === srv.prj).fiches[0];
  assert.equal(pompe.photos[0].donnees, JPEG, 'image lue au Drive, en base64');
  assert.ok(!JSON.stringify(f).includes('"_local"'), 'aucune marque de l\'appareil');
  // une photo introuvable (fichier retiré du Drive, absente de l'appareil) : sauvegarde incomplète, le nombre est dit
  srv.fichiers('Interventions').forEach(x => x.setTrashed(true));
  await o.P.oublier(pompe.photos[0].id);
  const r2 = await o.S.sauvegarder('2026-11-30');
  assert.equal(r2.bilan.complet, false);
  assert.equal(r2.bilan.marque.manquantes, 1);
  // hors ligne, un projet dont le document n'est pas sur l'appareil (affaire hors préchargement) : non lu
  couper(o);
  const doc0 = o.M.document, lire0 = o.M.lireDocument;
  o.M.document = (dom, c, p) => (p === prj2 ? null : doc0(dom, c, p));
  o.M.lireDocument = (dom, c, p, strict) => (p === prj2 ? Promise.reject(Object.assign(new Error('Non disponible hors ligne'), { code: 'HORS_LIGNE' })) : lire0(dom, c, p, strict));
  const r3 = await o.S.sauvegarder('2026-11-30');
  o.M.document = doc0; o.M.lireDocument = lire0;
  assert.deepEqual(j(r3.bilan.marque.projetsNonLus), ['24-117 · BOUES']);
  assert.match(r3.bilan.texte, /^1 projet non lu \(24-117 · BOUES\) ; 1 projet lu sur cet appareil seulement/);
  assert.deepEqual(JSON.parse(r3.texte).projets.map(p => p.nom), ['24-117 · TRAITEMENT'], 'le projet non lu n\'est pas dans le fichier');
});

test('reprise d\'une photo (banc) : image rangée d\'abord, puis envoyée avec son op ; le serveur garde son origine ; une 2e analyse ne la reprend pas', async () => {
  const srv = serveur();
  const d = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-fiche-r1', operation: 'creerFiche', date: '2026-11-20', numero: 'INT-2026-001', creeLe: '2026-11-20T08:00:00.000Z', titre: 'Pompe' }).r;
  const fiche = d.fiches[0].id;
  const o = await ongletSauvegarde(srv);
  const op = o.M.nouvelOp();
  await o.P.garder(o.M.idPhoto(op), '24-117', srv.prj, JPEG, false, { domaine: 'interventions', element: fiche, legende: 'Vue', origine: 'pho-ancienne' });
  couper(o);
  await o.M.photo('interventions', '24-117', srv.prj, fiche, JPEG, 'Vue', { op, gardee: true, origine: 'pho-ancienne' });
  assert.equal(o.M.document('interventions', '24-117', srv.prj).fiches[0].photos[0].origine, 'pho-ancienne', 'projection : origine gardée');
  await retablir(o); await vider(80);
  const p = srv.interv().fiches[0].photos[0];
  assert.equal(p.id, o.M.idPhoto(op));
  assert.equal(p.origine, 'pho-ancienne', 'serveur : origine gardée');
  assert.ok(p.fichier, 'fichier déposé dans Interventions/Photos');
  assert.equal(srv.fichiers('Interventions').length, 1);
  const cible = { cle: '24-117/' + srv.prj, nom: 'X', doc: srv.interv() };
  const r = o.S.analyser([{ id: fiche, photos: [{ id: 'pho-ancienne', donnees: IMG }] }], cible, []);
  assert.equal(r.photos.length, 0, 'déjà reprise : pas doublée');
});

test('sauvegarde et restauration (banc), en ligne : chaque projet relu au serveur (v19 apLireProjetExport_), une fiche écrite ailleurs depuis le chargement n\'est ni oubliée ni doublée', async () => {
  const srv = serveur();
  const prj2 = srv.appel('affaires', 'ajouterProjet', { code: '24-117', rev: srv.appel('affaires', 'lire', { code: '24-117' }).r.rev, nom: 'Boues', op: 'op-projet-boues' }).r.projets[1].id;
  srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-fiche-a1', operation: 'creerFiche', date: '2026-11-20', numero: 'INT-2026-001', creeLe: '2026-11-20T08:00:00.000Z', titre: 'Pompe' });
  const o = await ongletSauvegarde(srv);
  // après le chargement, un autre appareil ajoute « Vanne » dans TRAITEMENT et « F » dans BOUES
  srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-fiche-b2', operation: 'creerFiche', date: '2026-11-21', numero: 'INT-2026-002', creeLe: '2026-11-21T08:00:00.000Z', titre: 'Vanne' });
  const F = srv.appel('interventions', 'appliquer', { code: '24-117', projet: prj2, rev: 0, op: 'op-fiche-f1', operation: 'creerFiche', date: '2026-11-22', numero: 'INT-2026-003', creeLe: '2026-11-22T08:00:00.000Z', titre: 'F' }).r.fiches[0];
  const r = await o.S.sauvegarder('2026-12-01');
  assert.equal(r.bilan.complet, true, JSON.stringify(r.bilan));
  const f = JSON.parse(r.texte);
  assert.deepEqual(f.projets.map(p => [p.nom, p.fiches.map(x => x.titre).sort()]).sort(), [['24-117 · BOUES', ['F']], ['24-117 · TRAITEMENT', ['Pompe', 'Vanne']]]);
  assert.equal(o.M.document('interventions', '24-117', srv.prj).fiches.length, 2, 'la copie de l\'appareil est mise à jour au passage');
  // restauration dans TRAITEMENT d'une sauvegarde contenant F, écrite dans BOUES par un autre appareil depuis la relecture
  const G = srv.appel('interventions', 'appliquer', { code: '24-117', projet: prj2, rev: srv.appel('interventions', 'lire', { code: '24-117', projet: prj2 }).r.rev, op: 'op-fiche-g1', operation: 'creerFiche', date: '2026-11-23', numero: 'INT-2026-004', creeLe: '2026-11-23T08:00:00.000Z', titre: 'G' }).r.fiches.find(x => x.titre === 'G');
  const a = await o.S.autresProjets('24-117/' + srv.prj);
  assert.deepEqual(j(a.nonLus), []);
  const an = o.S.analyser([F, G], { cle: '24-117/' + srv.prj, nom: 'T', doc: o.M.document('interventions', '24-117', srv.prj) }, a.autres);
  assert.equal(an.nouvelles.length, 0, 'rien n\'est recopié dans le projet ouvert');
  assert.deepEqual(j(an.dejaAilleurs), { '24-117 · BOUES': 2 });
  // le serveur ne répond plus (erreur) pour BOUES : la copie de l'appareil est prise, mais dite non vérifiée
  const lire0 = o.M.lireDocument;
  o.M.lireDocument = (dom, c, p, strict) => (p === prj2 ? Promise.reject(Object.assign(new Error('Serveur occupé'), { code: 'OCCUPE' })) : lire0(dom, c, p, strict));
  const r2 = await o.S.sauvegarder('2026-12-01');
  o.M.lireDocument = lire0;
  assert.equal(r2.bilan.complet, false);
  assert.deepEqual(j(r2.bilan.marque.nonVerifies), ['24-117 · BOUES']);
  assert.deepEqual(JSON.parse(r2.texte).projets.find(p => p.projet === prj2).fiches.map(x => x.titre).sort(), ['F', 'G'], 'copie de l\'appareil gardée dans le fichier');
});

test('reprise d\'une photo (banc) : deux appareils hors ligne restaurent la même sauvegarde ; une seule photo sur le serveur et dans Drive, les deux files vidées, images marquées envoyées', async () => {
  const srv = serveur();
  const fiche = srv.appel('interventions', 'appliquer', { code: '24-117', projet: srv.prj, rev: 0, op: 'op-fiche-r1', operation: 'creerFiche', date: '2026-11-20', numero: 'INT-2026-001', creeLe: '2026-11-20T08:00:00.000Z', titre: 'Pompe' }).r.fiches[0].id;
  const A = await ongletSauvegarde(srv), B = await ongletSauvegarde(srv);
  for (const o of [A, B]) {
    couper(o);
    const an = o.S.analyser([{ id: fiche, photos: [{ id: 'pho-ancienne', donnees: JPEG }] }], { cle: '24-117/' + srv.prj, nom: 'X', doc: o.M.document('interventions', '24-117', srv.prj) }, []);
    assert.equal(an.photos.length, 1);
    const q = an.photos[0], op = o.M.nouvelOp();
    await o.P.garder(o.M.idPhoto(op), '24-117', srv.prj, q.donnees, false, { domaine: 'interventions', element: fiche, legende: '', origine: q.id });
    await o.M.photo('interventions', '24-117', srv.prj, fiche, q.donnees, '', { op, gardee: true, origine: q.id });
  }
  await retablir(A); await vider(80); await retablir(B); await vider(80);
  assert.deepEqual(j(srv.interv().fiches[0].photos.map(p => p.origine)), ['pho-ancienne'], 'une seule photo reprise');
  assert.equal(srv.fichiers('Interventions').filter(f => !f.isTrashed()).length, 1, 'un seul fichier Drive');
  assert.deepEqual(j(B.M.file()), [], 'l\'op de B est servie (« déjà là »), pas refusée');
  assert.deepEqual(j(A.M.file()), []);
  assert.deepEqual(j((await B.P.enAttente()).map(e => e.id)), [], 'image de B marquée envoyée');
  assert.equal(B.M.document('interventions', '24-117', srv.prj).fiches[0].photos.length, 1, 'B voit la photo de A');
});
