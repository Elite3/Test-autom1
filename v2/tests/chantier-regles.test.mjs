import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../partage/chantier.js', import.meta.url), 'utf8'), ctx);
const C = ctx.CHANTIER_;
const J = o => JSON.parse(JSON.stringify(o));
const LUNDI = '2026-11-30';
const appliquer = (doc, x, op = 'op-' + Math.random().toString(36).slice(2, 12)) => C.appliquer(doc, x, { par: 'tech@x.fr', le: '2026-11-30T08:00:00.000Z', op });

test('saisie rapide : @responsable, #date, /i', () => {
  assert.deepEqual(J(C.analyserSaisie('Reprendre câblage P-301 @Thomas #02/12', LUNDI)), { type: 'action', responsable: 'Thomas', echeance: '2026-12-02', texte: 'Reprendre câblage P-301' });
  assert.deepEqual(J(C.analyserSaisie('/i Livraison carte AI reçue', LUNDI)), { type: 'info', responsable: '', echeance: null, texte: 'Livraison carte AI reçue' });
  assert.equal(C.analyserSaisie('Essai #31/02', LUNDI).echeance, null, 'date impossible ignorée');
  assert.equal(C.analyserSaisie('Essai #5/1/27', LUNDI).echeance, '2027-01-05');
  assert.equal(C.analyserSaisie('Mail à x@y.fr', LUNDI).responsable, '', 'piège v19 corrigé : une adresse mail n\'est pas un responsable');
});

test('classement par échéance (semaine du lundi 30/11/2026)', () => {
  const e = (echeance, statut = 'a-faire') => C.etat({ type: 'action', statut, echeance }, LUNDI);
  assert.equal(e('2026-11-29'), 'retard');
  assert.equal(e(LUNDI), 'aujourdhui');
  assert.equal(e('2026-12-01'), 'demain');
  assert.equal(e('2026-12-06'), 'semaine');
  assert.equal(e('2026-12-07'), 'plustard');
  assert.equal(e(null), 'sans');
  assert.equal(e('2026-11-01', 'a-valider'), 'debloquer', 'à valider : jamais en retard');
  assert.equal(e('2026-11-01', 'en-cours'), 'encours');
  assert.equal(e('2026-11-01', 'termine'), 'termine');
});

test('opérations : ids dérivés de op (identiques navigateur/serveur), reports tracés, refus explicites', () => {
  const d1 = C.vide('24-117', 'prj-a'), d2 = C.vide('24-117', 'prj-a');
  appliquer(d1, { operation: 'ajouterAction', texte: 'Câblage', echeance: '2026-12-01' }, 'op-abc12345');
  appliquer(d2, { operation: 'ajouterAction', texte: 'Câblage', echeance: '2026-12-01' }, 'op-abc12345');
  assert.equal(d1.actions[0].id, 'act-abc12345');
  assert.deepEqual(J(d1), J(d2));
  const id = d1.actions[0].id;
  appliquer(d1, { operation: 'reporterAction', id, vers: 'semaine', aujourdhui: LUNDI });
  appliquer(d1, { operation: 'modifierAction', id, champs: { echeance: '2026-12-10' } });
  assert.equal(d1.actions[0].echeance, '2026-12-10');
  assert.equal(d1.actions[0].echeanceInitiale, '2026-12-01');
  assert.equal(d1.actions[0].reports.length, 2);
  appliquer(d1, { operation: 'terminerAction', id });
  assert.equal(C.etat(d1.actions[0], LUNDI), 'termine');
  appliquer(d1, { operation: 'archiverTermines' });
  assert.equal(C.trier(d1.actions, LUNDI).length, 0);
  assert.throws(() => appliquer(d1, { operation: 'archiverTermines' }), /Aucune action terminée/);
  assert.throws(() => appliquer(d1, { operation: 'terminerAction', id: 'act-inconnue' }), /introuvable/);
  assert.throws(() => appliquer(d1, { operation: 'eval' }), /Opération inconnue/);
  assert.throws(() => appliquer(d1, { operation: 'ajouterAction', texte: ' ' }), e => e.saisie === true);
});

test('forçages, notes promues, rendez-vous et mails rattachés', () => {
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'poserForcage', adresse: '%I0.4', automate: 'API-02', motif: 'Défaut pompe inversé, en attente recâblage' });
  assert.throws(() => appliquer(d, { operation: 'poserForcage', adresse: '', motif: 'x' }), /adresse/);
  appliquer(d, { operation: 'leverForcage', id: d.forcages[0].id });
  assert.ok(d.forcages[0].leve);
  assert.throws(() => appliquer(d, { operation: 'leverForcage', id: d.forcages[0].id }), /déjà levé/);
  appliquer(d, { operation: 'noter', texte: 'Client souhaite un report', details: 'Appel de M. Martin' });
  appliquer(d, { operation: 'promouvoirNote', id: d.notes[0].id, responsable: 'Thomas' });
  assert.equal(d.actions[0].texte, 'Client souhaite un report — Appel de M. Martin');
  assert.equal(d.notes[0].promu, d.actions[0].id);
  const ev = { id: 'evt1', titre: 'Réunion 24-117', debut: '2026-12-01T09:00:00Z', fin: '2026-12-01T10:00:00Z', lieu: 'Saint-Fons' };
  appliquer(d, { operation: 'rattacherRdv', evenement: ev });
  assert.throws(() => appliquer(d, { operation: 'rattacherRdv', evenement: ev }), /déjà rattaché/);
  appliquer(d, { operation: 'rattacherMail', mail: { threadId: 't1', sujet: '24-117 planning', lien: 'javascript:alert(1)' } });
  assert.equal(d.mails[0].lien, '', 'seuls les liens Gmail sont gardés');
  appliquer(d, { operation: 'detacherMail', id: d.mails[0].id });
  assert.equal(d.mails.length, 0);
});
