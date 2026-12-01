// Essais côté navigateur (magasin.js + photos.js) contre le vrai serveur : domaine déclaré au registre, hors ligne,
// coalescence de `modifier` par élément, valeur revenue (le type vient de l'élément : revenu reçoit l'op), saisie retenue,
// photos emportées par une suppression, volume (R4) et clé localStorage à part (Q12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { serveur, ouvert, onglet, couper, retablir, vider, JPEG, j, etatsFile } from './navigateur.mjs';

const D = 'essais';
const CLE = 'ap2:terrain:damien@exemple.fr', CLE_ESSAIS = CLE + ':docs:essais';
const ap = (o, srv, x, opts) => o.M.appliquer(D, '24-117', srv.prj, x, opts);
const lu = srv => srv.appel(D, 'lire', { code: '24-117', projet: srv.prj }).r;
/** Écrit une op directement sur le serveur (un collègue, ou avant l'ouverture de l'onglet). */
const surServeur = (srv, op, x) => srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: lu(srv).rev, op, ...x }).r;
/** Campagne cmp-ess-mag01, point pt-ess-mag02 (P001), essai ess-ess-mag03, critères cri-ess-mag04 et cri-ess-mag05. */
function campagne(srv) {
  surServeur(srv, 'op-ess-mag01', { operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-30T08:00:00.000Z' });
  surServeur(srv, 'op-ess-mag02', { operation: 'creerPoint', campagne: 'cmp-ess-mag01', titre: 'Arrêt d\'urgence' });
  surServeur(srv, 'op-ess-mag03', { operation: 'creerEssai', point: 'pt-ess-mag02', date: '2026-12-01' });
  surServeur(srv, 'op-ess-mag04', { operation: 'creerCritere', essai: 'ess-ess-mag03' });
  return surServeur(srv, 'op-ess-mag05', { operation: 'creerCritere', essai: 'ess-ess-mag03' });
}
const envois = (o, operation) => o.reseau.journal.filter(e => e.d === D && e.operation === operation && e.code === 'ok').length;

test('essais hors ligne : préchargés (vide sans fichier), op projetée (campagne marquée « en attente »), libellé, envoyée au retour du réseau', async () => {
  const srv = serveur();
  const o = await ouvert(srv);
  assert.deepEqual(j(o.M.document(D, '24-117', srv.prj).campagnes), [], 'préchargé par affaires.tout, vide sans fichier');
  couper(o);
  let d = await ap(o, srv, { operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-30T08:00:00.000Z' });
  assert.equal(d.campagnes[0].nom, 'FAT armoire TE-01');
  assert.equal(d.campagnes[0]._local, true, 'campagne marquée en attente de synchronisation');
  const cmp = d.campagnes[0].id;
  d = await ap(o, srv, { operation: 'creerPoint', campagne: cmp, titre: 'Arrêt d\'urgence' });
  d = await ap(o, srv, { operation: 'creerEssai', point: d.campagnes[0].points[0].id, verdict: 'ok', date: '2026-12-01' });
  assert.equal(ESSAIS(o).statutPoint(d.campagnes[0].points[0]).statut, 'ok', 'statut prudent calculé sur la vue locale');
  assert.deepEqual(etatsFile(o), [['creerCampagne', 'attente'], ['creerPoint', 'attente'], ['creerEssai', 'attente']]);
  assert.deepEqual(o.M.file().map(x => x.quoi), ['TRAITEMENT · Campagne « FAT armoire TE-01 » créée', 'TRAITEMENT · Point ajouté à la campagne « FAT armoire TE-01 » : Arrêt d\'urgence', 'TRAITEMENT · Essai ajouté au point P001 : ✓']);
  assert.deepEqual(o.M.documents(D).map(x => x.cle), ['essais:24-117/' + srv.prj]);
  assert.ok(o.ls.get(CLE_ESSAIS).includes('Arrêt d'), 'document Essais sauvé dans sa propre clé');
  assert.ok(!o.ls.get(CLE).includes('FAT armoire'), 'pas dans la clé des autres documents');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const s = lu(srv);
  assert.deepEqual(s.campagnes[0].points[0].essais[0].criteres.map(c => [c.type, c.description, c.mesure]), [['binaire', 'Verdict rapide', 'ok']]);
  assert.equal(s.campagnes[0].points[0].ref, 'P001');
  assert.equal(o.M.rev(D, '24-117', srv.prj), s.rev);
  assert.equal(o.M.document(D, '24-117', srv.prj).campagnes[0]._local, undefined, 'marque retirée après la synchro');
  // onglet rechargé hors ligne : le document Essais revient de sa clé
  const o2 = onglet(srv, { ls: o.ls, stock: o.stock, reseau: { coupe: true } });
  await o2.M.demarrer(); await vider();
  assert.equal(o2.M.document(D, '24-117', srv.prj).campagnes[0].points[0].titre, 'Arrêt d\'urgence');
});
const ESSAIS = o => o.ctx.ESSAIS_;

test('coalescence : la saisie d\'une mesure ne fait qu\'une op par critère (première valeur vue gardée), deux critères = deux ops', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  couper(o);
  const m = (id, v, av) => ap(o, srv, { operation: 'modifier', id, champs: { mesure: v }, avant: { mesure: av } });
  await m('cri-ess-mag04', '1', '');
  await m('cri-ess-mag04', '12', '1');
  await m('cri-ess-mag05', '7', '');
  const d = await m('cri-ess-mag04', '12,5', '12');
  assert.equal(d.campagnes[0].points[0].essais[0].criteres[0].mesure, '12,5', 'vue locale à jour à chaque frappe');
  assert.deepEqual(etatsFile(o), [['modifier', 'attente'], ['modifier', 'attente'], ['modifier', 'attente']], 'un autre critère entre deux : pas fondu dans l\'avant-dernière');
  assert.deepEqual(j(o.M.file()[0].x), { ...j(o.M.file()[0].x), id: 'cri-ess-mag04', champs: { mesure: '12' }, avant: { mesure: '' } });
  assert.match(o.M.file()[0].quoi, /Critère/);
  await m('cri-ess-mag04', '12,6', '12,5');
  assert.equal(o.M.file().length, 3, 'fondu dans la dernière (même critère, même op)');
  assert.deepEqual(j(o.M.file()[2].x.avant), { mesure: '12' });
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(lu(srv).campagnes[0].points[0].essais[0].criteres.map(c => c.mesure), ['12,6', '7']);
});

test('hors ligne, une mesure puis le Type « Binaire (OK/NOK) » : deux ops (jamais fondues), acceptées au retour du réseau, mesure gardée (v19 updateCriterion)', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '1,6' }, avant: { mesure: '' } });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { type: 'binaire' }, avant: { type: 'mesurable' } });
  assert.deepEqual(o.M.file().map(x => j(x.x.champs)), [{ mesure: '1,6' }, { type: 'binaire' }], 'fondues, la règle refuserait les deux (« Critère OK/NOK »)');
  // un OK touché ensuite se fond dans l'op du type (même sens qu'à part)
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: 'ok' }, avant: { mesure: '1,6' } });
  assert.deepEqual(o.M.file().map(x => j(x.x.champs)), [{ mesure: '1,6' }, { type: 'binaire', mesure: 'ok' }]);
  await retablir(o);
  assert.deepEqual(etatsFile(o), [], 'ni refus ni conflit');
  assert.deepEqual(lu(srv).campagnes[0].points[0].essais[0].criteres.map(c => [c.type, c.mesure]), [['binaire', 'ok'], ['mesurable', '']]);
  // sans le OK : la mesure tapée reste telle quelle sous le nouveau type, comme en v19
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag05', champs: { mesure: '1,6' }, avant: { mesure: '' } });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag05', champs: { type: 'binaire' }, avant: { type: 'mesurable' } });
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(lu(srv).campagnes[0].points[0].essais[0].criteres[1], { ...lu(srv).campagnes[0].points[0].essais[0].criteres[1], type: 'binaire', mesure: '1,6' });
});

test('valeur revenue : « 1 » puis effacé (mesure), statut forcé puis rendu à « auto » → aucune op en file, rien n\'est envoyé (revenu reçoit l\'op)', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '1' }, avant: { mesure: '' } });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '' }, avant: { mesure: '1' } });
  assert.deepEqual(etatsFile(o), [], 'mesure revenue à la valeur vue : op retirée');
  await ap(o, srv, { operation: 'modifier', id: 'pt-ess-mag02', champs: { statut: 'reserve' }, avant: { statut: 'auto' } });
  const d = await ap(o, srv, { operation: 'modifier', id: 'pt-ess-mag02', champs: { statut: 'auto' }, avant: { statut: 'reserve' } });
  assert.deepEqual(etatsFile(o), []);
  assert.equal(d.campagnes[0].points[0].statut, 'auto');
  assert.equal(d.campagnes[0]._local, undefined, 'plus rien n\'attend : marques retirées');
  const rev = lu(srv).rev;
  await retablir(o);
  assert.equal(o.reseau.journal.filter(e => e.d === D && e.a === 'appliquer').length, 0, 'rien n\'est parti');
  assert.equal(lu(srv).rev, rev);
});

test('saisie retenue : projetée et rangée tout de suite, une seule op pour toute la frappe, partie à M.envoyer (sortie du champ)', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  for (const [v, av] of [['P', 'Arrêt d\'urgence'], ['Po', 'P'], ['Porte', 'Po']]) await ap(o, srv, { operation: 'modifier', id: 'pt-ess-mag02', champs: { titre: v }, avant: { titre: av } }, { retenir: 10000 });
  await vider();
  assert.equal(o.M.document(D, '24-117', srv.prj).campagnes[0].points[0].titre, 'Porte');
  assert.equal(o.M.file().length, 1, 'une seule op en file');
  assert.ok(o.ls.get(CLE + ':file').includes('Porte'), 'file sauvée sur l\'appareil dès la frappe');
  assert.equal(envois(o, 'modifier'), 0, 'rien n\'est envoyé pendant la frappe');
  await o.M.envoyer(D, '24-117', srv.prj); await vider();
  assert.equal(envois(o, 'modifier'), 1, 'un seul envoi');
  assert.deepEqual(etatsFile(o), []);
  assert.equal(lu(srv).campagnes[0].points[0].titre, 'Porte');
  // une autre opération n'est jamais retenue : elle part tout de suite (et fait partir la saisie retenue d'abord)
  await ap(o, srv, { operation: 'modifier', id: 'pt-ess-mag02', champs: { titre: 'Porte avant' }, avant: { titre: 'Porte' } }, { retenir: 10000 });
  await ap(o, srv, { operation: 'creerCritere', essai: 'ess-ess-mag03' }, { retenir: 10000 });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  const s = lu(srv).campagnes[0].points[0];
  assert.deepEqual([s.titre, s.essais[0].criteres.length], ['Porte avant', 3]);
});

test('verdict rapide (E2) : op imposée (M.nouvelOp) → l\'essai porte l\'id qui en dérive, ici et au serveur ; « Annuler » le retire par cet id, même hors ligne, sans toucher la saisie retenue', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  // en ligne : l'id annoncé est celui du serveur
  const op1 = o.M.nouvelOp(), id1 = 'ess-' + op1.replace(/^op-/, '');
  let d = await ap(o, srv, { operation: 'creerEssai', point: 'pt-ess-mag02', date: '2026-12-01', verdict: 'ok' }, { op: op1 });
  assert.ok(d.campagnes[0].points[0].essais.some(e => e.id === id1), 'essai projeté sous l\'id dérivé de l\'op imposée');
  await vider();
  assert.ok(lu(srv).campagnes[0].points[0].essais.some(e => e.id === id1), 'même id au serveur');
  // hors ligne, une saisie retenue (nom de la campagne) puis ✗ et « Annuler » : trois ops distinctes, rien de fondu
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cmp-ess-mag01', champs: { nom: 'FAT 2' }, avant: { nom: 'FAT armoire TE-01' } }, { retenir: 10000 });
  const op2 = o.M.nouvelOp(), id2 = 'ess-' + op2.replace(/^op-/, '');
  d = await ap(o, srv, { operation: 'creerEssai', point: 'pt-ess-mag02', date: '2026-12-01', verdict: 'nok' }, { op: op2 });
  assert.equal(ESSAIS(o).statutEffectif(d.campagnes[0].points[0]), 'nok');
  assert.ok(o.M.file().some(x => x.id === op2 && x.x.operation === 'creerEssai'), 'l\'op en file porte l\'identifiant imposé');
  d = await ap(o, srv, { operation: 'supprimerEssai', id: id2 });
  assert.ok(!d.campagnes[0].points[0].essais.some(e => e.id === id2), 'retiré de la copie de l\'appareil');
  assert.equal(d.campagnes[0].nom, 'FAT 2', 'la saisie retenue reste');
  assert.deepEqual(etatsFile(o).map(x => x[0]), ['modifier', 'creerEssai', 'supprimerEssai'], 'jamais fondue avec la saisie retenue');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const s = lu(srv).campagnes[0];
  assert.equal(s.nom, 'FAT 2');
  assert.deepEqual(s.points[0].essais.map(e => e.id), ['ess-ess-mag03', id1], 'l\'essai annulé n\'est plus au serveur, l\'autre reste');
});

test('fusion par champ entre appareils : deux mesures de deux critères (dont une hors ligne) → pas de conflit ; même mesure → « Réappliquer »', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '12' }, avant: { mesure: '' } });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag05', champs: { mesure: '3' }, avant: { mesure: '' } });
  surServeur(srv, 'op-collegue-01', { operation: 'modifier', id: 'cri-ess-mag05', champs: { mesure: '4' }, avant: { mesure: '' } });
  surServeur(srv, 'op-collegue-02', { operation: 'modifier', id: 'pt-ess-mag02', champs: { categorie: 'Sécurité' } });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['modifier', 'conflit']], 'la mesure du critère 1 passe ; celle du critère 2 (changée des deux côtés) attend un choix');
  const s = lu(srv).campagnes[0].points[0];
  assert.deepEqual([s.categorie, s.essais[0].criteres.map(c => c.mesure)], ['Sécurité', ['12', '4']], 'rien d\'écrasé');
  assert.equal(o.M.document(D, '24-117', srv.prj).campagnes[0].points[0].essais[0].criteres[1].mesure, '3', 'la saisie reste projetée sur la version relue');
});

test('op sans effet servie juste après l\'écriture d\'un collègue : la révision rendue n\'est pas la nôtre, la saisie suivante sur le même champ → « Réappliquer » (rien d\'écrasé)', async () => {
  const srv = serveur();
  campagne(srv);
  surServeur(srv, 'op-ess-mag06', { operation: 'creerPoint', campagne: 'cmp-ess-mag01', titre: 'Klaxon' });
  const o = await ouvert(srv);
  couper(o);
  // ⠿ posé sur la carte qui le suit : ne change rien (servi sans écrire)
  await ap(o, srv, { operation: 'deplacerPoint', id: 'pt-ess-mag02', avant: 'pt-ess-mag06' });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '7' }, avant: { mesure: '' } });
  const rev = lu(srv).rev;
  surServeur(srv, 'op-collegue-03', { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '5' }, avant: { mesure: '' } });
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['modifier', 'conflit']], 'la mesure changée des deux côtés attend un choix');
  assert.equal(lu(srv).campagnes[0].points[0].essais[0].criteres[0].mesure, '5', 'la mesure du collègue est gardée');
  assert.equal(o.M.document(D, '24-117', srv.prj).campagnes[0].points[0].essais[0].criteres[0].mesure, '7', 'la saisie reste sur l\'appareil');
  assert.equal(lu(srv).rev, rev + 1, 'seul le collègue a écrit (déplacement servi sans écrire, mesure en conflit)');
});

test('opts.rev (révision de la copie montrée, repeinture différée pendant une saisie) : l\'op en part, le serveur la contrôle → CONFLIT sur le même champ ; plus récente que l\'appareil : ignorée', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  const vue = o.M.rev(D, '24-117', srv.prj);
  // un collègue écrit le site ; l'appareil le reçoit, l'écran (en saisie) montre encore la version « vue »
  surServeur(srv, 'op-collegue-04', { operation: 'modifier', id: 'cmp-ess-mag01', champs: { site: 'Usine (collègue)' } });
  await o.M.rafraichir(); await vider();
  assert.equal(o.M.rev(D, '24-117', srv.prj), vue + 1);
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cmp-ess-mag01', champs: { site: 'Atelier - hall 2' }, avant: { site: '' } }, { rev: vue });
  assert.equal(o.M.file()[0].x.rev, vue, 'l\'op part de la révision montrée');
  await retablir(o);
  assert.deepEqual(etatsFile(o), [['modifier', 'conflit']], 'le site changé des deux côtés attend un choix');
  assert.equal(lu(srv).campagnes[0].site, 'Usine (collègue)', 'rien d\'écrasé en silence');
  // sans écriture d'ailleurs dans le champ : la même révision montrée passe (fusion par champ)
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await vider();
  couper(o);
  await ap(o, srv, { operation: 'modifier', id: 'cmp-ess-mag01', champs: { machine: 'TE-01' }, avant: { machine: '' } }, { rev: vue });
  await ap(o, srv, { operation: 'modifier', id: 'cri-ess-mag04', champs: { mesure: '7' }, avant: { mesure: '' } }, { rev: 1e6 });
  assert.deepEqual(o.M.file().map(x => x.x.rev), [vue, vue + 1], 'une révision « montrée » plus récente que l\'appareil est ignorée');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual([lu(srv).campagnes[0].machine, lu(srv).campagnes[0].site], ['TE-01', 'Usine (collègue)']);
});

test('photos : étude d\'un point et essai hors ligne → Essais/Photos ; point supprimé hors ligne → ses images quittent l\'appareil une fois la suppression acceptée', async () => {
  const srv = serveur();
  campagne(srv);
  surServeur(srv, 'op-ess-mag06', { operation: 'creerPoint', campagne: 'cmp-ess-mag01', titre: 'Porte' });
  const o = await ouvert(srv);
  couper(o);
  const a = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Plaque');
  const b = await o.M.photo(D, '24-117', srv.prj, 'ess-ess-mag03', JPEG, 'Mesure');
  const c = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag06', JPEG, 'Autre point');
  const idA = a.campagnes[0].points[0].etude.photos[0].id, idB = b.campagnes[0].points[0].essais[0].photos[0].id, idC = c.campagnes[0].points[1].etude.photos[0].id;
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB), o.stock.has(idC)], [true, true, true], 'images rangées sur l\'appareil');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(srv.fichiers('Essais').map(f => f.nom).sort(), [idA + ' - Plaque.jpg', idB + ' - Mesure.jpg', idC + ' - Autre point.jpg'].sort());
  couper(o);
  await ap(o, srv, { operation: 'supprimerPoint', id: 'pt-ess-mag02' });
  await vider();
  assert.deepEqual(j(o.M.file().map(x => x.emporte)), [[idA, idB]], 'photos de l\'étude et des essais emportées avec le point');
  assert.ok(o.stock.has(idA) && o.stock.has(idB), 'hors ligne : rien n\'est effacé tant que le serveur n\'a pas accepté');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB), o.stock.has(idC)], [false, false, true], 'images du point supprimé effacées, celle de l\'autre point reste');
  assert.deepEqual(srv.fichiers('Essais').map(f => f.nom), [idC + ' - Autre point.jpg'], 'fichiers du point à la corbeille de Drive');
});

test('photos (E4) : essai supprimé → ses images quittent l\'appareil une fois la suppression acceptée, celles de l\'étude restent', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  const a = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Plaque');
  const b = await o.M.photo(D, '24-117', srv.prj, 'ess-ess-mag03', JPEG, 'Mesure');
  await vider();
  const idA = a.campagnes[0].points[0].etude.photos[0].id, idB = b.campagnes[0].points[0].essais[0].photos[0].id;
  couper(o);
  await ap(o, srv, { operation: 'supprimerEssai', id: 'ess-ess-mag03' });
  await vider();
  assert.deepEqual(j(o.M.file().map(x => x.emporte)), [[idB]], 'seules les photos de l\'essai');
  assert.ok(o.stock.has(idB), 'hors ligne : gardée tant que le serveur n\'a pas accepté');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB)], [true, false]);
  assert.deepEqual(srv.fichiers('Essais').map(f => f.nom), [idA + ' - Plaque.jpg']);
});

test('⎘ hors ligne (Q7, X10) : seules les photos de l\'étude déjà envoyées sont partagées (même fichier, origine) ; la copie s\'affiche avec l\'image de l\'appareil de l\'origine, hors ligne compris', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv);
  const a = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Plaque');
  await vider();
  const idA = a.campagnes[0].points[0].etude.photos[0].id;
  couper(o);
  const b = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Pas partie');
  const ph = b.campagnes[0].points[0].etude.photos;
  assert.deepEqual(ph.map(q => !!q.fichier), [true, false], 'l\'appareil voit laquelle est envoyée');
  const envoyees = ph.filter(q => q.fichier).map(q => q.id);
  const d = await ap(o, srv, { operation: 'dupliquerPoint', id: 'pt-ess-mag02', photos: envoyees }, { op: 'op-ess-dup001' });
  const copie = d.campagnes[0].points.find(p => p.id === 'pt-ess-dup001');
  assert.deepEqual(j(copie.etude.photos.map(q => q.origine)), [idA], 'projetée : la photo envoyée seulement');
  // hors ligne : l'image de la copie (nouvel id, rien sur l'appareil) est celle de la photo d'origine
  assert.equal(await o.P.lire('24-117', srv.prj, copie.etude.photos[0].id, D), null, 'sans origine : rien hors ligne');
  assert.equal(await o.P.lire('24-117', srv.prj, copie.etude.photos[0].id, D, idA), JPEG, 'avec l\'origine : l\'image de l\'appareil');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  const s = lu(srv).campagnes[0].points, orig = s.find(p => p.id === 'pt-ess-mag02'), cp = s.find(p => p.id === 'pt-ess-dup001');
  assert.equal(orig.etude.photos.length, 2, 'la photo hors ligne est arrivée sur l\'original');
  assert.deepEqual(cp.etude.photos.map(q => [q.origine, q.fichier]), [[idA, orig.etude.photos[0].fichier]], 'la copie partage le fichier ; la photo arrivée entre-temps n\'est pas copiée');
  assert.equal(srv.fichiers('Essais').length, 2, 'aucun fichier copié');
});

test('⎘ puis ✕ de la photo d\'origine, puis son point supprimé : l\'image de l\'appareil reste tant qu\'une copie la cite (copie lue hors ligne) ; plus citée, elle part', async () => {
  const srv = serveur();
  campagne(srv);
  surServeur(srv, 'op-ess-mag06', { operation: 'creerPoint', campagne: 'cmp-ess-mag01', titre: 'Porte' });
  const o = await ouvert(srv);
  const a = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Plaque');
  const b = await o.M.photo(D, '24-117', srv.prj, 'pt-ess-mag02', JPEG, 'Bornier');
  await vider();
  const [idA, idB] = b.campagnes[0].points[0].etude.photos.map(q => q.id);
  assert.equal(a.campagnes[0].points[0].etude.photos[0].id, idA);
  const d = await ap(o, srv, { operation: 'dupliquerPoint', id: 'pt-ess-mag02', photos: [idA, idB] }, { op: 'op-ess-dup002' });
  await vider();
  const copie = d.campagnes[0].points.find(p => p.id === 'pt-ess-dup002');
  assert.deepEqual(j(copie.etude.photos.map(q => q.origine)), [idA, idB]);
  // ✕ de la photo d'origine : acceptée, son fichier reste (cité par la copie), son image aussi
  await ap(o, srv, { operation: 'retirerPhoto', id: 'pt-ess-mag02', photo: idA });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.ok(o.stock.has(idA), 'image de l\'origine gardée : la copie la cite');
  // l'original supprimé (emporte idB) : l'image de idB reste aussi
  await ap(o, srv, { operation: 'supprimerPoint', id: 'pt-ess-mag02' });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.ok(o.stock.has(idB), 'image emportée avec le point gardée : la copie la cite');
  // hors ligne : la copie s'affiche encore avec les images de l'appareil
  couper(o);
  const [cA, cB] = copie.etude.photos;
  assert.equal(await o.P.lire('24-117', srv.prj, cA.id, D, cA.origine), JPEG, 'copie lue hors ligne (origine retirée par ✕)');
  assert.equal(await o.P.lire('24-117', srv.prj, cB.id, D, cB.origine), JPEG, 'copie lue hors ligne (point d\'origine supprimé)');
  await retablir(o);
  // ✕ d'une photo de la copie : l'image de son origine (supprimée) n'a plus d'usage et part ; l'autre reste
  await ap(o, srv, { operation: 'retirerPhoto', id: 'pt-ess-dup002', photo: cA.id });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB)], [false, true]);
  // la copie supprimée à son tour : plus rien ne cite ces images, elles partent avec elle
  await ap(o, srv, { operation: 'supprimerPoint', id: 'pt-ess-dup002' });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.deepEqual(j(lu(srv).campagnes[0].points.map(p => p.id)), ['pt-ess-mag06']);
  assert.deepEqual([o.stock.has(idA), o.stock.has(idB)], [false, false], 'plus aucune copie ne les cite : effacées de l\'appareil');
});

// ── Volume (R4, Q12) ─────────────────────────────────────────────────────────────────────────────────────────────────
/** Règles chargées hors navigateur pour fabriquer un gros document (même code que le serveur et l'appareil). */
function regles() {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../partage/essais.js', import.meta.url), 'utf8') + '\nthis.ESSAIS_ = ESSAIS_;', ctx);
  return ctx.ESSAIS_;
}
/**
 * Jeu R4 : une campagne de 300 points (4 essais × 3 critères, textes réalistes) et une campagne de boucles de 200 repères
 * (relevé, récapitulatif texte à colonnes fixes, 20 fiches d'écart et leurs actions).
 */
export function jeuVolume(code, projet) {
  const E = regles(), doc = E.vide(code, projet);
  let n = 0;
  const op = (x) => { n++; const b = 'vol-' + String(n).padStart(6, '0'); E.appliquer(doc, x, { par: 'damien@exemple.fr', le: '2026-12-01T08:00:00.000Z', op: 'op-' + b }); return b; };
  const c = 'cmp-' + op({ operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-12-01T08:00:00.000Z' });
  op({ operation: 'modifier', id: c, champs: { client: 'Régie des eaux', machine: 'Armoire TE-01', site: 'STEP', auteur: 'D. Martin',
    introduction: 'Essais de réception usine de l’armoire de commande TE-01 : sécurité, câblage, automatisme et supervision. '.repeat(3),
    references: 'Schémas électriques TE-01 ind. C\nAnalyse fonctionnelle AF-117 rév. 4\nCCTP lot 3', conclusion: 'Armoire conforme sous réserve de la levée des points du plan d’actions.' } });
  for (let i = 0; i < 300; i++) {
    const p = 'pt-' + op({ operation: 'creerPoint', campagne: c, titre: 'Départ moteur M' + (100 + i) + ' — pompe de relevage ' + (i % 7 + 1) });
    op({ operation: 'modifier', id: p, champs: { categorie: ['Sécurité', 'Câblage', 'Automatisme', 'Supervision'][i % 4],
      contexte: 'Vérifier le fonctionnement du départ en marche locale et à distance, les retours d’état et les alarmes en supervision.',
      'etude.objectif': 'S’assurer que le départ démarre et s’arrête sur ordre, et que ses défauts remontent.',
      'etude.protocole': '1. Mettre sous tension.\n2. Commander la marche.\n3. Simuler le défaut thermique.\n4. Relever les temps.',
      'etude.materiel': 'Multimètre, pince ampèremétrique, valise de simulation' } });
    for (let e = 0; e < 4; e++) {
      const v = 'ess-' + op({ operation: 'creerEssai', point: p, date: '2026-12-01' });
      op({ operation: 'modifier', id: v, champs: { objectif: 'Essai de marche n° ' + (e + 1), conditions: 'Armoire sous tension, moteur découplé',
        observations: 'RAS, temps de réponse conforme ; voyant de marche allumé en façade.', operateur: 'D. Martin' } });
      for (let k = 0; k < 3; k++) {
        const cr = 'cri-' + op({ operation: 'creerCritere', essai: v });
        op({ operation: 'modifier', id: cr, champs: [
          { description: 'Courant absorbé', type: 'mesurable', forme: 'plage', cible: '4,5', cible2: '5,5', unite: 'A', mesure: '4,9' },
          { description: 'Temps de démarrage', type: 'mesurable', forme: 'max', cible: '2', unite: 's', mesure: '1,6' },
          { description: 'Retour de marche', type: 'binaire' }][k] });
      }
    }
  }
  const b = 'cmp-' + op({ operation: 'creerCampagne', nom: 'Essais de boucles — TE-01', creeLe: '2026-12-01T08:00:00.000Z' });
  const lignes = [];
  for (let i = 1; i <= 200; i++) {
    const ecart = i % 10 === 0;
    lignes.push({ idx: i, repere: 'LT-' + (1000 + i), sortie: 'DO ' + (i % 32), am: '%I' + i + '.0', ad: '%Q' + i + '.1', profil: 'P' + (i % 5), code: ecart ? 3 : 0,
      libelle: ecart ? 'Retour absent' : 'Conforme', gravite: ecart ? 'Majeur' : '', ton: 120 + i, toff: 80 + i, flags: 0,
      cause: ecart ? 'Fil desserré bornier X12' : '', action: ecart ? 'Resserrer et refaire l’essai' : '', alertes: '' });
  }
  op({ operation: 'modifier', id: b, champs: { releve: { lignes, maj: '2026-12-01T09:00:00.000Z' } } });
  const recap = 'pt-' + op({ operation: 'creerPoint', campagne: b, titre: 'Essais de boucles — récapitulatif (200 repères)' });
  const rv = 'ess-' + op({ operation: 'creerEssai', point: recap, date: '2026-12-01' });
  const tableau = ['Idx  Repère       Sortie  AM        Prof  t_ON   t_OFF  Verdict'].concat(lignes.map(l => String(l.idx).padEnd(5) + l.repere.padEnd(13) +
    l.sortie.padEnd(8) + l.am.padEnd(10) + l.profil.padEnd(6) + String(l.ton).padEnd(7) + String(l.toff).padEnd(7) + (l.code ? 'Majeur — ' + l.libelle : 'Conforme'))).join('\n');
  op({ operation: 'modifier', id: rv, champs: { observations: tableau } });
  for (let i = 0; i < 20; i++) {
    const r = 'LT-' + (1010 + i * 10);
    const p = 'pt-' + op({ operation: 'creerPoint', campagne: b, titre: r + ' — Retour absent' });
    op({ operation: 'modifier', id: p, champs: { contexte: 'Repère ' + r + ', sortie DO ' + i + ', profil P2. Majeur : retour absent.' } });
    op({ operation: 'creerEssai', point: p, verdict: 'nok', date: '2026-12-01' });
    op({ operation: 'creerAction', campagne: b, description: r + ' : resserrer le fil au bornier X12 et refaire l’essai' });
  }
  return doc;
}
const ecrireSurServeur = (srv, doc) => srv.env.ctx.Stockage_.ecrireJson(srv.env.ctx.Affaires_.dossierDe_('24-117'), 'essais-' + srv.prj + '.json', doc);
/** localStorage limité à `quota` caractères en tout (clés comprises), comme un navigateur. */
const quota = (ls, q) => (k, v) => { let t = k.length + v.length; for (const [k2, v2] of ls) if (k2 !== k) t += k2.length + v2.length; return t > q.max; };

test('volume R4 : 300 points (4 essais × 3 critères) + 200 repères de boucles ≈ 1,6 Mo → au-delà du seuil Q12 (1,5 Mo), rangés dans leur propre clé', async (t) => {
  const srv = serveur();
  const doc = jeuVolume('24-117', srv.prj);
  const taille = JSON.stringify(doc).length;
  t.diagnostic('document Essais du jeu R4 : ' + taille + ' caractères JSON');
  assert.ok(taille > 1.5e6 && taille < 2e6, 'mesure notée dans PLAN-SUITE §7 : ' + taille);
  const E = regles();
  assert.deepEqual(J(E.progression(doc.campagnes[0])), J({ ...E.progression(doc.campagnes[0]), total: 300 }));
  ecrireSurServeur(srv, doc);
  const o = await ouvert(srv);
  assert.equal(o.M.document(D, '24-117', srv.prj).campagnes[0].points.length, 300, 'préchargé');
  const enEssais = o.ls.get(CLE_ESSAIS).length, principal = o.ls.get(CLE).length;
  t.diagnostic('clé des Essais : ' + enEssais + ' caractères ; clé des autres documents : ' + principal);
  assert.ok(enEssais > taille && principal < 50000, 'les Essais ne pèsent pas dans la clé du Suivi chantier');
  // une saisie sur le gros document : servie, fusionnée par le serveur
  const p = doc.campagnes[0].points[299].essais[3].criteres[1].id;
  await ap(o, srv, { operation: 'modifier', id: p, champs: { mesure: '1,7' }, avant: { mesure: '1,6' } });
  await vider();
  assert.deepEqual(etatsFile(o), []);
  assert.equal(lu(srv).campagnes[0].points[299].essais[3].criteres[1].mesure, '1,7');
});
const J = (o) => JSON.parse(JSON.stringify(o));

test('Q12 : stockage plein par les Essais → le Suivi chantier garde sa copie sur l\'appareil (relu hors ligne), les Essais seront relus du serveur', async () => {
  const srv = serveur();
  ecrireSurServeur(srv, jeuVolume('24-117', srv.prj));
  const ls = new Map(), stock = new Map(), q = { max: 1.2e6 };   // place pour tout sauf les Essais
  const o = await ouvert(srv, { ls, stock, lsPlein: quota(ls, q) });
  assert.equal(o.M.etat().stockagePlein, true, 'annoncé (« ⚠ stockage plein »)');
  assert.ok(ls.has(CLE), 'la clé des autres documents est écrite');
  assert.equal(ls.has(CLE_ESSAIS), false, 'pas de copie des Essais (ni périmée)');
  couper(o);
  await o.M.appliquer('chantier', '24-117', srv.prj, { operation: 'ajouterAction', texte: 'Pompe P-301' });
  const o2 = onglet(srv, { ls, stock, lsPlein: quota(ls, q), reseau: { coupe: true } });
  await o2.M.demarrer(); await vider();
  assert.deepEqual(o2.M.document('chantier', '24-117', srv.prj).actions.map(a => a.texte), ['Tableau TGBT', 'Vanne V-410', 'Pompe P-301'], 'Suivi chantier relu hors ligne, saisie comprise');
  assert.equal(o2.M.document(D, '24-117', srv.prj), null, 'Essais absents de l\'appareil : relus au retour du réseau');
  await retablir(o2);
  assert.deepEqual(etatsFile(o2), []);
  assert.equal(o2.M.document(D, '24-117', srv.prj).campagnes[0].points.length, 300, 'relus du serveur');
  assert.equal(srv.doc().actions.length, 3);
});

test('Q12 : la clé des Essais cède sa place quand les autres documents grossissent (le Suivi chantier passe avant)', async () => {
  const srv = serveur();
  ecrireSurServeur(srv, jeuVolume('24-117', srv.prj));
  const ls = new Map(), stock = new Map(), q = { max: 3e6 };
  const o = await ouvert(srv, { ls, stock, lsPlein: quota(ls, q) });
  assert.equal(o.M.etat().stockagePlein, false);
  assert.ok(ls.has(CLE_ESSAIS) && ls.has(CLE));
  // la place se réduit (autres données du navigateur) : Essais + autres documents n'y tiennent plus, les autres seuls oui
  q.max = ls.get(CLE_ESSAIS).length + ls.get(CLE).length + 100;
  couper(o);
  await o.M.appliquer('chantier', '24-117', srv.prj, { operation: 'ajouterAction', texte: 'Armoire TE-01 : '.padEnd(400, 'x') });
  assert.equal(o.M.etat().stockagePlein, true);
  assert.equal(ls.has(CLE_ESSAIS), false, 'clé des Essais libérée');
  assert.ok(ls.get(CLE).includes('Armoire TE-01'), 'la saisie du Suivi chantier est sur l\'appareil');
  assert.ok(ls.get(CLE + ':file').includes('Armoire TE-01'));
});

/* ---------- E6 : file des dépôts (noyau/depots.js) généralisée au dossier complet des Essais ---------- */
function dossierComplet(srv) {
  const racine = srv.env.ctx.DriveApp.getFolderById(srv.env.script.getProperty('AP2_RACINE_ID'));
  try { return racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Essais').next().getFoldersByName('Dossier complet').next().fichiers.filter(f => !f.corbeille); } catch (e) { return []; }
}
const depot = (srv, x = {}) => ({ cle: 'essais|24-117/' + srv.prj + '|cmp-ess-mag01', domaine: 'essais', code: '24-117', projet: srv.prj, genre: 'dossier', jour: '2026-12-01',
  html: '<h1>Dossier</h1>', nom: 'essais-FAT-armoire-TE-01-revB-2026-12-01', ou: 'Essais/Dossier complet',
  params: { campagne: 'cmp-ess-mag01', campagneNom: 'FAT armoire TE-01', revision: 'B', genre: 'ignoré' }, ...x });

test('dépôt du dossier (E6) : les champs propres au domaine (params) partent avec l\'appel, sans écraser les champs communs ; hors ligne, gardé puis déposé au retour du réseau', async () => {
  const srv = serveur();
  campagne(srv);
  const o = await ouvert(srv, { noyau: ['noyau/depots.js'] });
  couper(o);
  assert.equal(j(await o.D.deposer(depot(srv))).etat, 'attente');
  assert.deepEqual(j(o.D.bandeaux()), [{ texte: '⚠ « essais-FAT-armoire-TE-01-revB-2026-12-01 » pas encore déposé dans Essais/Dossier complet : hors ligne. Gardé sur cet appareil, renvoyé tout seul au retour du réseau.', genre: 'ko', reessayer: false }]);
  await retablir(o); await vider(60);
  const f = dossierComplet(srv);
  assert.deepEqual(f.map(x => [x.getName(), x.description]), [['essais-FAT-armoire-TE-01-revB-2026-12-01.pdf', 'autopilot2:essais:' + srv.prj + ':cmp-ess-mag01']]);
  assert.deepEqual(j(o.D.bandeaux()), [{ texte: '✓ PDF déposé dans Essais/Dossier complet (essais-FAT-armoire-TE-01-revB-2026-12-01.pdf)', genre: 'ok', reessayer: false }]);
  assert.deepEqual(j(await o.D.enAttente()), []);
  // annoncer : un bandeau sans dépôt (copie de relecture), remplacé par celui du même document
  o.D.annoncer('essais|relecture', 'ℹ Copie de relecture : non déposée dans le Drive (seul un dossier pour diffusion va dans Essais/Dossier complet).', 'info', 8000);
  assert.deepEqual(j(o.D.bandeaux()).map(b => b.genre), ['ok', 'info']);
  o.D.annoncer('essais|relecture', 'ℹ autre', 'info', 8000);
  assert.deepEqual(j(o.D.bandeaux()).map(b => b.texte), ['✓ PDF déposé dans Essais/Dossier complet (essais-FAT-armoire-TE-01-revB-2026-12-01.pdf)', 'ℹ autre']);
  assert.equal(dossierComplet(srv).length, 1, 'rien de plus déposé');
});
