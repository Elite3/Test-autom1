// Interventions T6 : « 📋 Faire en intervention » côté navigateur (noyau/chantier-ui.js sur le vrai magasin et le vrai
// serveur) : demande posée par le Suivi sans rien écrire, règle « toutes les fiches liées terminées → À valider » (une
// op automatique par action, jamais deux en vol, rien sans droit d'écriture ni sans le domaine, rien pour une action
// dont le « ✏ Modifier » est modifié), toast compté sur les actions qui n'étaient pas « À valider », pas de retour arrière.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { serveur, ouvert, couper, retablir, vider, j, etatsFile } from './navigateur.mjs';

const D = 'interventions';
const AFF = readFileSync(new URL('../partage/affaires.js', import.meta.url), 'utf8');
/** Onglet chargé, avec chantier-ui.js (toasts relevés). */
async function avecUI(srv) {
  const o = await ouvert(srv);
  o.toasts = [];
  vm.runInContext(AFF + '\nwindow.AFFAIRES_ = AFFAIRES_; var AFFAIRES_ = window.AFFAIRES_;', o.ctx);
  o.AP2.ui = { esc: s => String(s), toast: (t, k) => o.toasts.push(t), el: () => ({}), jourCourt: s => s };
  o.AP2.icone = () => '';
  vm.runInContext('(function(window){' + readFileSync(new URL('../app/noyau/chantier-ui.js', import.meta.url), 'utf8') + '}).call(this, window);', o.ctx);
  o.C = o.AP2.chantierUI;
  return o;
}
const ctxDe = (role = 'ecriture', domaine = true) => ({ peut: n => ['lecture', 'ecriture', 'admin'].indexOf(role) >= ['lecture', 'ecriture', 'admin'].indexOf(n), domaine: id => id !== 'interventions' || domaine, vu: [], aller(h) { this.vu.push(h); } });
/** Fiche créée sur le serveur, liée à une action, au statut voulu. */
function fiche(srv, op, idAction, statut) {
  const d = srv.interv();
  const f = srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: d.rev, op, operation: 'creerFiche', date: '2026-11-30', creeLe: '2026-11-30T08:00:00.000Z', numero: 'INT-2026-0' + op.slice(-2), actionSuivi: { id: idAction, description: 'x' } }).r.fiches[0];
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: op + '-s', operation: 'modifierFiche', id: f.id, champs: { statut }, avant: { statut: 'en-cours' } });
  return f.id;
}
const statut = (srv, id) => srv.doc().actions.find(a => a.id === id).statut;

test('T6 : « 📋 Faire en intervention » pose la demande et ouvre Interventions sur le projet, sans rien écrire ; action fermée : rien', async () => {
  const srv = serveur();
  const o = await avecUI(srv), ctx = ctxDe();
  assert.equal(o.C.demanderIntervention(ctx, '24-117', srv.prj, srv.act), true);
  const q = j(o.C.demandeIntervention());
  assert.deepEqual([q.code, q.projet, q.action], ['24-117', srv.prj, { id: srv.act, description: 'Tableau TGBT' }]);
  assert.match(q.jeton, /^int-/);
  assert.deepEqual(ctx.vu, ['intervention/24-117/' + srv.prj]);
  assert.equal(o.C.ouvertureAnnoncee('24-117/' + srv.prj), true, '« Projet X ouvert » annoncé une fois');
  assert.equal(o.C.ouvertureAnnoncee('24-117/' + srv.prj), false);
  assert.deepEqual(etatsFile(o), [], 'rien n\'est écrit');
  // une nouvelle demande remplace l'ancienne ; un jeton dépassé n'efface pas la plus récente
  o.C.demanderIntervention(ctx, '24-117', srv.prj, srv.act2);
  o.C.oublierDemande(q.jeton);
  assert.equal(o.C.demandeIntervention().action.id, srv.act2);
  o.C.oublierDemande(o.C.demandeIntervention().jeton);
  assert.equal(o.C.demandeIntervention(), null);
  // action terminée : pas de demande (v19 intDemander_)
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'terminerAction', id: srv.act });
  assert.equal(o.C.demanderIntervention(ctx, '24-117', srv.prj, srv.act), false);
  assert.equal(o.C.demandeIntervention(), null);
});

test('T6 : règle « À valider » : une op automatique par action, jamais deux en vol, toast compté sur les nouvelles seulement', async () => {
  const srv = serveur();
  fiche(srv, 'op-int-f01', srv.act, 'terminee');
  fiche(srv, 'op-int-f02', srv.act2, 'terminee');
  // act2 déjà « À valider » à la main : réécrite (intervValidees), mais pas comptée dans le toast
  srv.appel('chantier', 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.doc().rev, op: 'op-act2-av', operation: 'modifierAction', id: srv.act2, champs: { statut: 'a-valider' } });
  const o = await avecUI(srv), ctx = ctxDe();
  o.reseau.journal.length = 0;
  const [n, n2] = await Promise.all([o.C.verifierInterventions(ctx, '24-117', srv.prj), o.C.verifierInterventions(ctx, '24-117', srv.prj)]);
  await vider();
  assert.deepEqual([n, n2], [1, 0], 'deux appels rapprochés (repeintures) : une seule op par action');
  assert.equal(o.reseau.journal.filter(e => e.operation === 'validerParInterventions').length, 2, 'une op par action');
  assert.deepEqual(o.toasts, ['1 action(s) à valider : interventions terminées']);
  assert.equal(statut(srv, srv.act), 'a-valider');
  assert.equal(srv.doc().actions.find(a => a.id === srv.act2).intervValidees.length, 1);
  // déjà fait : plus rien ; remise « À faire » : pas reforcée tant que l'ensemble ne change pas
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  await o.M.chantierAppliquer('24-117', srv.prj, { operation: 'modifierAction', id: srv.act, champs: { statut: 'a-faire' } });
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  assert.equal(statut(srv, srv.act), 'a-faire');
  // une fiche de plus, terminée : l'ensemble change, la règle repart
  fiche(srv, 'op-int-f03', srv.act, 'terminee');
  await o.M.lireDocument(D, '24-117', srv.prj);
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 1);
  assert.equal(statut(srv, srv.act), 'a-valider');
  // pas de retour arrière automatique (v19, choix 4) : une fiche rouverte laisse l'action « À valider »
  const f = srv.interv().fiches.find(x => x.numero === 'INT-2026-003');
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'modifierFiche', id: f.id, champs: { statut: 'en-cours' }, avant: { statut: 'terminee' } });
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  assert.equal(statut(srv, srv.act), 'a-valider');
});

test('T6 : règle « À valider » : rien sans droit d\'écriture, sans le domaine Interventions, ni pour un « ✏ Modifier » modifié ; hors ligne, projetée puis envoyée', async () => {
  const srv = serveur();
  fiche(srv, 'op-int-f11', srv.act, 'terminee');
  const o = await avecUI(srv);
  o.reseau.journal.length = 0;
  assert.equal(await o.C.verifierInterventions(ctxDe('lecture'), '24-117', srv.prj), 0);
  assert.equal(await o.C.verifierInterventions(ctxDe('ecriture', false), '24-117', srv.prj), 0);
  assert.equal(await o.C.verifierInterventions(ctxDe(), '24-117', srv.prj, { editionModifiee: id => id === srv.act }), 0);
  assert.equal(o.reseau.journal.length, 0, 'rien n\'est parti');
  assert.equal(statut(srv, srv.act), 'a-faire');
  couper(o);
  assert.equal(await o.C.verifierInterventions(ctxDe(), '24-117', srv.prj), 1);
  assert.equal(o.M.chantier('24-117', srv.prj).actions[0].statut, 'a-valider', 'projetée sur l\'appareil');
  await retablir(o);
  assert.deepEqual(etatsFile(o), []);
  assert.equal(statut(srv, srv.act), 'a-valider');
});

test('T6 : lignes 📋 sous l\'action, lues dans la copie de l\'appareil (E20 : avant même l\'envoi)', async () => {
  const srv = serveur();
  const o = await avecUI(srv);
  assert.equal(o.C.lignesInterventions('24-117', srv.prj, srv.act), '');
  couper(o);
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-007', creeLe: '2026-11-30T08:00:00.000Z', actionSuivi: { id: srv.act, description: 'Tableau TGBT' } });
  assert.equal(o.C.lignesInterventions('24-117', srv.prj, srv.act), '<div class="act-int"><div class="act-int-l">📋 INT-2026-007 · 30/11/2026 · En cours</div></div>');
  assert.equal(o.C.lignesInterventions('24-117', srv.prj, srv.act2), '');
});

test('T6 : passage « Terminée » en CONFLIT dans Interventions : rien vers le Suivi tant que la saisie attend un choix ; Abandonner laisse l\'action « À faire »', async () => {
  const srv = serveur();
  const f = fiche(srv, 'op-int-f21', srv.act2, 'en-cours');
  const o = await avecUI(srv), ctx = ctxDe();
  // un autre appareil passe la fiche « À suivre » au serveur, puis l'appareil la passe « Terminée »
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-f21', operation: 'modifierFiche', id: f, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } });
  await o.M.appliquer(D, '24-117', srv.prj, { operation: 'modifierFiche', id: f, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } }).catch(() => {});
  await vider();
  assert.deepEqual(etatsFile(o), [['modifierFiche', 'conflit']]);
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0].statut, 'terminee', 'la copie de l\'appareil montre la saisie refusée');
  o.reseau.journal.length = 0;
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  await vider();
  assert.equal(o.reseau.journal.filter(e => e.operation === 'validerParInterventions').length, 0, 'rien n\'est parti');
  assert.deepEqual(o.toasts, []);
  assert.equal(o.M.chantier('24-117', srv.prj).actions[1].statut, 'a-faire', 'rien de projeté');
  // Abandonner : la fiche revient « À suivre » ; l'action reste « À faire » partout
  await o.M.resoudre(o.M.file()[0].id, 'abandonner'); await vider();
  assert.equal(srv.interv().fiches[0].statut, 'a-suivre');
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  await vider();
  assert.equal(statut(srv, srv.act2), 'a-faire');
});

test('T6 : la règle « À valider » est vérifiée par le serveur sur ses fiches : copie de l\'appareil périmée (fiche rouverte ailleurs) → rien ne change, sans refus ni toast', async () => {
  const srv = serveur();
  const f = fiche(srv, 'op-int-f31', srv.act, 'terminee');
  const o = await avecUI(srv), ctx = ctxDe();
  assert.equal(o.M.document(D, '24-117', srv.prj).fiches[0].statut, 'terminee', 'copie gardée sur l\'appareil');
  // un autre appareil rouvre la fiche (« Terminée » → « En cours ») ; la copie de l'appareil n'est pas relue
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-f31', operation: 'modifierFiche', id: f, champs: { statut: 'en-cours' }, avant: { statut: 'terminee' } });
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  await vider();
  assert.deepEqual(o.toasts, []);
  assert.deepEqual(etatsFile(o), [], 'ni conflit ni refus');
  assert.equal(statut(srv, srv.act), 'a-faire');
  assert.equal(srv.doc().actions[0].intervValidees, undefined);
  // une fiche liée de plus au serveur, encore « En cours » : l'ensemble transmis (une seule fiche terminée) ne suffit pas
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-f31b', operation: 'modifierFiche', id: f, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  const f2 = fiche(srv, 'op-int-f32', srv.act, 'en-cours');
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 0);
  await vider();
  assert.equal(statut(srv, srv.act), 'a-faire');
  // fiches relues : la règle repart et le serveur l'accepte
  srv.appel(D, 'appliquer', { code: '24-117', projet: srv.prj, rev: srv.interv().rev, op: 'op-collegue-f32', operation: 'modifierFiche', id: f2, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  await o.M.lireDocument(D, '24-117', srv.prj);
  assert.equal(await o.C.verifierInterventions(ctx, '24-117', srv.prj), 1);
  assert.equal(statut(srv, srv.act), 'a-valider');
});
