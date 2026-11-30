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

test('compte rendu : n°, instantané, marquages nouveau / clôturée / était depuis le dernier CR', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le = '2026-11-30T08:00:00.000Z') => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'A1', echeance: '2026-12-01' }, 'op-a1', '2026-11-25T08:00:00.000Z');
  op({ operation: 'ajouterAction', texte: 'A2', echeance: '2026-12-02' }, 'op-a2', '2026-11-25T09:00:00.000Z');
  op({ operation: 'majReunion', presents: 'Damien, Thomas, M. Martin', prochaine: 'jeudi 9 h', libelle: 'Réunion de chantier' }, 'op-r1');
  let c = C.contenuCR(d, '2026-11-26', '2026-11-26T10:00:00.000Z');
  assert.equal(c.numero, 1);
  assert.equal(c.requises.length, 2);
  assert.ok(c.requises.every(r => !r.nouveau), 'rien n\'est marqué au CR n°1');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-26' }, 'op-cr1', '2026-11-26T10:00:00.000Z');
  assert.equal(d.cr.emis[0].numero, 1);
  assert.equal(d.cr.emis[0].instantane.requises.length, 2);
  assert.equal(d.cr.prochainNumero, 2);
  assert.equal(d.cr.prochaine, '', 'prochaine réunion vidée');
  assert.equal(d.cr.presents, 'Damien, Thomas, M. Martin', 'présents gardés');
  // après le CR n°1 : une nouvelle action, une clôture, un report
  op({ operation: 'ajouterAction', texte: 'A3' }, 'op-a3', '2026-11-27T08:00:00.000Z');
  op({ operation: 'terminerAction', id: 'act-a1' }, 'op-t1', '2026-11-27T09:00:00.000Z');
  op({ operation: 'modifierAction', id: 'act-a2', champs: { echeance: '2026-12-09' } }, 'op-m2', '2026-11-27T10:00:00.000Z');
  const m = C.depuisCR(d);
  assert.equal(m.nouveau(d.actions[2]), true);
  assert.equal(m.nouveau(d.actions[1]), false);
  c = C.contenuCR(d, '2026-11-30', '2026-11-30T10:00:00.000Z');
  assert.equal(c.numero, 2);
  assert.deepEqual(c.precedent.numero, 1);
  assert.equal(c.requises.find(r => r.texte === 'A3').nouveau, true);
  assert.equal(c.requises.find(r => r.texte === 'A2').etait, '2026-12-02');
  assert.equal(c.terminees.find(r => r.texte === 'A1').cloturee, true);
  assert.deepEqual(J(c.compte), { requises: 2, terminees: 1, notes: 0, clotures: 1, reports: 1, nouvelles: 1 });
  op({ operation: 'fixerNumeroCR', numero: 1 }, 'op-n1');
  assert.equal(C.contenuCR(d, '2026-11-30').numeroDejaEmis, true);
  assert.throws(() => op({ operation: 'fixerNumeroCR', numero: 0 }, 'op-n0'), /invalide/);
  op({ operation: 'noterPdfCR', id: d.cr.emis[0].id, fichier: 'f1', nom: 'CR1.pdf', lien: 'https://drive.google.com/file/d/f1' }, 'op-pdf');
  assert.equal(d.cr.emis[0].pdf.lien, 'https://drive.google.com/file/d/f1');
});
