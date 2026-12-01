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
  assert.deepEqual(J(C.analyserSaisie('/i Livraison carte AI reçue', LUNDI)), { type: 'info', responsable: '', echeance: null, prefixe: true, texte: 'Livraison carte AI reçue' });
  // v19 parseAndAdd : /action et /info en toutes lettres ; @Nom = tout jusqu'à l'espace
  assert.deepEqual(J(C.analyserSaisie('/action Tirer la fibre', LUNDI)), { type: 'action', responsable: '', echeance: null, prefixe: true, texte: 'Tirer la fibre' });
  assert.equal(C.analyserSaisie('/info Décision validée', LUNDI).type, 'info');
  assert.deepEqual(J(C.analyserSaisie('Appeler @O\'Neil demain', LUNDI)), { type: 'action', responsable: 'O\'Neil', echeance: null, texte: 'Appeler demain' });
  assert.equal(C.analyserSaisie('Voir @Jean/Paul', LUNDI).responsable, 'Jean/Paul');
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
  appliquer(d, { operation: 'promouvoirNote', id: d.notes[0].id, responsable: 'Thomas' }, 'op-promu1');
  // v19 (AT_Chantier ckForcageAppliquer_) : le titre devient l'action, les détails sa première note
  assert.equal(d.actions[0].texte, 'Client souhaite un report');
  assert.deepEqual(J(d.actions[0].notes.map(n => [n.id, n.texte])), [['com-promu1-2', 'Appel de M. Martin']]);
  assert.equal(d.notes[0].promu, d.actions[0].id);
  appliquer(d, { operation: 'poserForcage', adresse: '%M10.0' });
  assert.equal(d.forcages[1].motif, '', 'motif / risque facultatif, comme en v19');
  // N7 (v19 ckPoser) : « Posé par » vide s'il n'est pas saisi (pas d'adresse de l'utilisateur), 80 caractères au plus
  assert.equal(d.forcages[1].posePar, '', 'sans saisie, pas de « · par tech »');
  assert.equal(d.forcages[1].pose.par, 'tech@x.fr', 'la trace garde qui a fait le geste');
  appliquer(d, { operation: 'poserForcage', adresse: '%M10.1', posePar: 'P'.repeat(80) });
  assert.equal(d.forcages[2].posePar.length, 80);
  assert.throws(() => appliquer(d, { operation: 'poserForcage', adresse: '%M10.2', posePar: 'P'.repeat(81) }), /posé par.*80/);
  const ev = { id: 'evt1', titre: 'Réunion 24-117', debut: '2026-12-01T09:00:00Z', fin: '2026-12-01T10:00:00Z', lieu: 'Saint-Fons' };
  appliquer(d, { operation: 'rattacherRdv', evenement: ev });
  assert.throws(() => appliquer(d, { operation: 'rattacherRdv', evenement: ev }), /déjà rattaché/);
  // ↻ Mettre à jour la copie (rendez-vous déplacé dans l'agenda) ; une note « à propos du rendez-vous » garde son origine, l'action aussi
  appliquer(d, { operation: 'majRdv', id: d.rdv[0].id, evenement: { ...ev, debut: '2026-12-02T09:00:00Z', fin: '2026-12-02T11:00:00Z', lieu: 'Visio' } });
  assert.deepEqual([d.rdv[0].debut, d.rdv[0].fin, d.rdv[0].lieu], ['2026-12-02T09:00:00Z', '2026-12-02T11:00:00Z', 'Visio']);
  assert.throws(() => appliquer(d, { operation: 'majRdv', id: d.rdv[0].id, evenement: { ...ev, id: 'autre' } }), /même rendez-vous/);
  assert.throws(() => appliquer(d, { operation: 'noter', texte: 'x', origine: { rdv: 'rdv-inconnu' } }), /introuvable/);
  appliquer(d, { operation: 'noter', texte: 'Compte rendu oral', origine: { rdv: d.rdv[0].id } });
  appliquer(d, { operation: 'promouvoirNote', id: d.notes[1].id });
  assert.equal(d.actions[1].origine.rdv, d.rdv[0].id);
  assert.equal(d.actions[1].notes.length, 0, 'sans détails, pas de note');
  appliquer(d, { operation: 'rattacherMail', mail: { threadId: 't1', sujet: '24-117 planning', lien: 'javascript:alert(1)' } });
  assert.equal(d.mails[0].lien, '', 'seuls les liens Gmail sont gardés');
  appliquer(d, { operation: 'detacherMail', id: d.mails[0].id });
  assert.equal(d.mails.length, 0);
});

test('Cockpit : après-demain toujours « Cette semaine », semaine prochaine, projets qui dorment', () => {
  const SAMEDI = '2026-12-05', act = (echeance, statut = 'a-faire') => ({ type: 'action', statut, echeance });
  assert.equal(C.etat(act('2026-12-07'), SAMEDI), 'plustard', 'le Suivi garde son classement');
  assert.equal(C.etatCockpit(act('2026-12-07'), SAMEDI), 'semaine', 'J+2 après la fin de la semaine : dans « Cette semaine » au Cockpit');
  assert.equal(C.etatCockpit(act('2026-12-08'), SAMEDI), 'plustard');
  assert.equal(C.semaineProchaine(act('2026-12-07'), SAMEDI), false, 'J+2 déjà rangé');
  assert.equal(C.semaineProchaine(act('2026-12-08'), SAMEDI), true);
  assert.equal(C.semaineProchaine(act('2026-12-13'), SAMEDI), true, 'dimanche prochain');
  assert.equal(C.semaineProchaine(act('2026-12-14'), SAMEDI), false);
  assert.equal(C.semaineProchaine(act('2026-12-07'), LUNDI), true, 'lundi prochain vu d\'un lundi');
  // N9 (v19 synMesurerChantier_) : une action en cours datée est rangée par son échéance au Cockpit (rubriques et dues)
  assert.equal(C.etatCockpit(act(SAMEDI, 'en-cours'), SAMEDI), 'aujourdhui', 'en cours pour aujourd\'hui : rubrique Aujourd\'hui');
  assert.equal(C.etatCockpit(act('2026-12-06', 'en-cours'), SAMEDI), 'demain');
  assert.equal(C.etatCockpit(act('2026-12-07', 'en-cours'), SAMEDI), 'semaine', 'après-demain : Cette semaine');
  assert.equal(C.etatCockpit(act('2026-12-03', 'en-cours'), LUNDI), 'semaine');
  assert.equal(C.etatCockpit(act('2026-12-08', 'en-cours'), SAMEDI), 'plustard');
  assert.equal(C.semaineProchaine(act('2026-12-08', 'en-cours'), SAMEDI), true, 'en cours la semaine prochaine : À surveiller (v19 plusLoin)');
  assert.equal(C.etatCockpit(act('2026-12-20', 'en-cours'), SAMEDI), 'encours', 'au-delà : rubrique En cours (ajout v2)');
  assert.equal(C.etatCockpit(act('2026-12-01', 'en-cours'), SAMEDI), 'encours', 'échéance passée : jamais « en retard » (v19), rubrique En cours');
  assert.equal(C.etatCockpit(act(null, 'en-cours'), SAMEDI), 'encours', 'sans échéance : rubrique En cours');
  assert.equal(C.etat(act(SAMEDI, 'en-cours'), SAMEDI), 'encours', 'le Suivi garde son classement');
  const d = C.vide('24-117', 'prj-a'), maintenant = Date.parse('2026-11-30T08:00:00Z');
  C.appliquer(d, { operation: 'ajouterAction', texte: 'A' }, { par: 'x', le: '2026-10-20T08:00:00.000Z', op: 'op-d1' });
  assert.deepEqual(J(C.dormant(d, maintenant)), { ouvertes: 1, jours: 41 });
  C.appliquer(d, { operation: 'noter', texte: 'N' }, { par: 'x', le: '2026-11-10T08:00:00.000Z', op: 'op-d2' });
  assert.equal(C.dormant(d, maintenant), null, 'une note récente réveille le projet');
  const e = C.vide('24-117', 'prj-b');
  assert.equal(C.dormant(e, maintenant), null, 'sans action ouverte, rien ne dort');
});

test('Ma journée C6 : dormant compte aussi la dernière activité des autres modules (v19 synDerniereActivite_ : tous modules)', () => {
  const d = C.vide('24-117', 'prj-a'), maintenant = Date.parse('2026-11-30T08:00:00Z');
  C.appliquer(d, { operation: 'ajouterAction', texte: 'A' }, { par: 'x', le: '2026-10-20T08:00:00.000Z', op: 'op-c6-1' });
  assert.equal(C.dormant(d, maintenant, '2026-11-25T08:00:00.000Z'), null, 'une fiche d\'intervention récente réveille le projet');
  assert.deepEqual(J(C.dormant(d, maintenant, '2026-10-01T08:00:00.000Z')), { ouvertes: 1, jours: 41 }, 'une activité plus ancienne ne compte pas');
  assert.deepEqual(J(C.dormant(d, maintenant, '')), { ouvertes: 1, jours: 41 }, 'sans autre module : le chantier seul');
  assert.deepEqual(J(C.dormant(d, maintenant, 'n\'importe quoi')), { ouvertes: 1, jours: 41 }, 'date illisible ignorée');
  const v = C.vide('24-117', 'prj-b');
  v.actions.push({ id: 'a1', type: 'action', texte: 'Sans trace', statut: 'a-faire' });
  assert.equal(C.dormant(v, maintenant), null, 'aucune date connue : rien ne dort');
  assert.deepEqual(J(C.dormant(v, maintenant, '2026-10-01T08:00:00.000Z')), { ouvertes: 1, jours: 60 }, 'l\'autre module seul donne la date');
});

test('C2 : les notes du journal du Cockpit, promues ou non, n\'entrent jamais dans le CR', () => {
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'noter', texte: 'Vanne V12 fuit', details: 'à remplacer' });
  appliquer(d, { operation: 'noter', texte: 'Client absent' });
  appliquer(d, { operation: 'promouvoirNote', id: d.notes[0].id });
  appliquer(d, { operation: 'ajouterAction', type: 'info', texte: 'Livraison reçue' });
  const c = C.contenuCR(d, LUNDI, '2026-11-30T09:00:00.000Z');
  assert.deepEqual(J(c.journal.map(j => j.texte)), ['Livraison reçue']);
  assert.deepEqual(J(c.requises.map(r => r.texte)), ['Vanne V12 fuit'], 'la note promue n\'y figure qu\'une fois, comme action');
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
  assert.deepEqual(J(c.compte), { requises: 2, terminees: 1, notes: 0, clotures: 1, reports: 1, nouvelles: 1, photos: 0 });
  op({ operation: 'fixerNumeroCR', numero: 1 }, 'op-n1');
  assert.equal(C.contenuCR(d, '2026-11-30').numeroDejaEmis, true);
  assert.throws(() => op({ operation: 'fixerNumeroCR', numero: 0 }, 'op-n0'), /invalide/);
  op({ operation: 'noterPdfCR', id: d.cr.emis[0].id, fichier: 'f1', nom: 'CR1.pdf', lien: 'https://drive.google.com/file/d/f1' }, 'op-pdf');
  assert.equal(d.cr.emis[0].pdf.lien, 'https://drive.google.com/file/d/f1');
});

test('photos : id dérivé de l\'op, légende, retrait, plafond ; reprises avec les notes dans le CR', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le = '2026-11-30T08:00:00.000Z') => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'Tableau TGBT', echeance: '2026-12-01' }, 'op-act1', '2026-11-25T08:00:00.000Z');
  op({ operation: 'ajouterPhoto', id: 'act-act1', legende: 'Avant' }, 'op-photo1');
  assert.deepEqual(J(d.actions[0].photos[0]), { id: 'pho-photo1', legende: 'Avant', fichier: null, par: 'tech@x.fr', le: '2026-11-30T08:00:00.000Z' });
  op({ operation: 'legenderPhoto', id: 'act-act1', photo: 'pho-photo1', legende: 'Avant reprise' }, 'op-leg1');
  assert.equal(d.actions[0].photos[0].legende, 'Avant reprise');
  assert.equal(C.trouverPhoto(d, 'pho-photo1').el.id, 'act-act1');
  op({ operation: 'commenterAction', id: 'act-act1', texte: 'Borniers repris à 50 %' }, 'op-com1', '2026-11-26T08:00:00.000Z');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-26' }, 'op-cr1', '2026-11-26T10:00:00.000Z');
  const l1 = d.cr.emis[0].instantane.requises[0];
  assert.deepEqual(J(l1.photos), [{ id: 'pho-photo1', legende: 'Avant reprise', fichier: null }], 'légende seule, sans marque de nouveauté (v19 imgCR)');
  assert.equal(l1.notes[0].texte, 'Borniers repris à 50 %');
  assert.equal(l1.notes[0].nouveau, false, 'rien n\'est marqué au CR n°1');
  op({ operation: 'commenterAction', id: 'act-act1', texte: 'Terminé côté armoire' }, 'op-com2', '2026-11-27T08:00:00.000Z');
  const c2 = C.contenuCR(d, '2026-11-30', '2026-11-30T10:00:00.000Z');
  assert.deepEqual(J(c2.requises[0].notes.map(n => n.nouveau)), [false, true], 'note nouvelle depuis le CR n°1 marquée');
  assert.equal(c2.compte.photos, 1);
  op({ operation: 'retirerPhoto', id: 'act-act1', photo: 'pho-photo1' }, 'op-ret1');
  assert.equal(d.actions[0].photos.length, 0);
  assert.equal(C.trouverPhoto(d, 'pho-photo1').el, null, 'encore trouvée dans le CR n°1 émis (réimpression)');
  assert.throws(() => op({ operation: 'retirerPhoto', id: 'act-act1', photo: 'pho-photo1' }, 'op-ret2'), /introuvable/);
  for (let i = 0; i < 100; i++) op({ operation: 'ajouterPhoto', id: 'act-act1' }, 'op-max' + i);
  assert.throws(() => op({ operation: 'ajouterPhoto', id: 'act-act1' }, 'op-max100'), /100 photos au plus/);
});

test('notes : fil de réponses sur 2 niveaux, suppression d\'une note avec ses réponses ; infos jamais archivées', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le = '2026-11-30T08:00:00.000Z') => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'Câblage' }, 'op-a');
  op({ operation: 'commenterAction', id: 'act-a', texte: 'N1' }, 'op-n1');
  op({ operation: 'commenterAction', id: 'act-a', texte: 'N2' }, 'op-n2');
  op({ operation: 'commenterAction', id: 'act-a', texte: 'R1', reponseA: 'com-n1' }, 'op-r1');
  op({ operation: 'commenterAction', id: 'act-a', texte: 'R2', reponseA: 'com-r1' }, 'op-r2');   // réponse à une réponse → rattachée à la note
  assert.equal(d.actions[0].notes.find(n => n.texte === 'R2').reponseA, 'com-n1');
  assert.deepEqual(J(C.filNotes(d.actions[0].notes).map(n => n.texte)), ['N1', 'R1', 'R2', 'N2'], 'chaque note suivie de ses réponses');
  op({ operation: 'supprimerNote', id: 'act-a', note: 'com-n1' }, 'op-s1');
  assert.deepEqual(J(d.actions[0].notes.map(n => n.texte)), ['N2'], 'la note part avec ses réponses');
  op({ operation: 'ajouterAction', type: 'info', texte: 'Décision : tranchée nord' }, 'op-i');
  op({ operation: 'terminerAction', id: 'act-a' }, 'op-t');
  op({ operation: 'archiverTermines' }, 'op-arch');
  assert.ok(d.actions[0].archive);
  assert.equal(d.actions[1].archive, undefined, 'une info reste dans le journal de bord');
});

test('CR par responsable : noms rapprochés, tous projets, rouge propre à la personne et indépendant du CR projet', () => {
  const mk = (code, projet) => C.vide(code, projet);
  const d1 = mk('24-117', 'prj-a'), d2 = mk('25-031', 'prj-b');
  const op = (d, x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op(d1, { operation: 'ajouterAction', texte: 'Câblage P-301', responsable: 'Éric', echeance: '2026-11-20' }, 'op-1', '2026-11-10T08:00:00.000Z');
  op(d1, { operation: 'ajouterAction', texte: 'Essais boucle', responsable: 'eric ' }, 'op-2', '2026-11-10T09:00:00.000Z');
  op(d1, { operation: 'ajouterAction', texte: 'Autre', responsable: 'Thomas' }, 'op-3', '2026-11-10T09:00:00.000Z');
  op(d1, { operation: 'ajouterAction', type: 'info', texte: 'Info à personne' }, 'op-4', '2026-11-25T09:00:00.000Z');
  op(d1, { operation: 'ajouterAction', type: 'info', texte: 'Info ancienne' }, 'op-5', '2026-10-01T09:00:00.000Z');
  op(d2, { operation: 'ajouterAction', texte: 'Filtration : vanne', responsable: 'Éric' }, 'op-6', '2026-11-12T08:00:00.000Z');
  const chantiers = () => [{ code: '24-117', projet: 'prj-a', nom: '24-117 · Traitement', doc: d1 }, { code: '25-031', projet: 'prj-b', nom: '25-031 · Filtration', doc: d2 }];
  const liste = J(C.responsables(chantiers()));
  assert.deepEqual(liste, [{ cle: 'ERIC', libelle: 'Éric' }, { cle: 'THOMAS', libelle: 'Thomas' }], '« Éric » et « eric » : la même personne, écriture la plus fréquente');
  let c = C.contenuCRResponsable(chantiers(), 'ERIC', '2026-11-30', '2026-11-30T10:00:00.000Z');
  assert.equal(c.responsable, 'Éric');
  assert.deepEqual(J(c.projets.map(p => p.nom)), ['24-117 · Traitement', '25-031 · Filtration']);
  assert.equal(c.projets[0].requises.length, 2);
  assert.equal(c.projets[0].requises[0].etat, 'retard');
  assert.deepEqual(J(c.projets[0].journal.map(j => j.texte)), ['Info à personne'], 'journal sur 30 jours, infos à elle ou à personne');
  assert.equal(c.premier, true);
  assert.ok(c.projets.every(p => p.requises.every(l => l.nouveau)), 'premier CR de la personne : tout est nouveau');
  // Générer : le rouge d'Éric est effacé dans chaque projet ; le CR du projet n'est pas touché
  op(d1, { operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T10:00:00.000Z' }, 'op-cr1', '2026-11-30T10:05:00.000Z');
  op(d2, { operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T10:00:00.000Z' }, 'op-cr2', '2026-11-30T10:05:00.000Z');
  assert.equal(d1.crResp.ERIC.le, '2026-11-30T10:00:00.000Z', 'heure de l\'impression, pas celle de l\'envoi');
  assert.equal(d1.cr.emis.length, 0);
  op(d1, { operation: 'commenterAction', id: 'act-1', texte: 'Repris côté armoire' }, 'op-n', '2026-11-30T11:00:00.000Z');
  op(d1, { operation: 'modifierAction', id: 'act-3', champs: { responsable: 'ERIC' } }, 'op-att', '2026-11-30T12:00:00.000Z');
  op(d1, { operation: 'modifierAction', id: 'act-2', champs: { responsable: 'Eric' } }, 'op-casse', '2026-11-30T12:00:00.000Z');
  c = C.contenuCRResponsable(chantiers(), 'ERIC', '2026-11-30', '2026-11-30T13:00:00.000Z');
  const p1 = c.projets.find(p => p.code === '24-117');
  assert.equal(c.premier, false);
  assert.equal(p1.requises.find(l => l.texte === 'Autre').nouveau, true, 'attribuée à Éric depuis son dernier CR');
  assert.equal(p1.requises.find(l => l.texte === 'Essais boucle').nouveau, false, 'simple changement de casse : pas « nouveau » (défaut v19 corrigé)');
  const cab = p1.requises.find(l => l.texte === 'Câblage P-301');
  assert.equal(cab.nouveau, false);
  assert.deepEqual(J(cab.notes.map(n => n.nouveau)), [true], 'note ajoutée depuis : rouge');
  assert.equal(c.rouge, true);
  assert.equal(c.projets.find(p => p.code === '25-031').requises[0].nouveau, false);
  assert.throws(() => op(d1, { operation: 'noterCRResponsable', responsable: ' ' }, 'op-x', '2026-11-30T13:00:00.000Z'), /Responsable manquant/);
});

test('A1 CR par responsable : ce qui a été imprimé pour la personne n\'est plus nouveau, quelle que soit l\'heure serveur (v19 isNewResp)', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'Ancienne', responsable: 'Éric' }, 'op-0', '2026-11-30T08:00:00.000Z');
  op({ operation: 'ajouterAction', texte: 'Chez Paul', responsable: 'Paul' }, 'op-p', '2026-11-30T08:00:00.000Z');
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T08:30:00.000Z' }, 'op-cr0', '2026-11-30T08:30:00.000Z');
  // Action saisie hors ligne à 10:00 : elle n'arrive au serveur qu'à 17:30 (heure serveur posée à 17:30)
  op({ operation: 'ajouterAction', texte: 'Saisie hors ligne', responsable: 'Éric' }, 'op-1', '2026-11-30T17:30:00.000Z');
  const ch = () => [{ code: '24-117', projet: 'prj-a', nom: 'x', doc: d }];
  // Le CR d'Éric imprimé à 10:05 (copie locale de l'appareil) la contient
  let c = C.contenuCRResponsable(ch(), 'ERIC', '2026-11-30', '2026-11-30T10:05:00.000Z');
  const p = c.projets[0];
  const vus = p.requises.concat(p.terminees).flatMap(l => [l.id].concat(l.notes.map(n => n.id)));
  assert.ok(vus.includes('act-1'));
  // L'impression part avec la synchro de 17:30
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T10:05:00.000Z', vus }, 'op-cr1', '2026-11-30T17:30:01.000Z');
  assert.equal(d.crResp.ERIC.ref, '2026-11-30T17:30:01.000Z', 'ref = heure du serveur');
  assert.equal(d.crResp.ERIC.le, '2026-11-30T10:05:00.000Z', 'heure imprimée gardée pour l\'affichage');
  c = C.contenuCRResponsable(ch(), 'ERIC', '2026-11-30', '2026-11-30T18:00:00.000Z');
  assert.deepEqual(J(c.projets[0].requises.map(l => [l.texte, l.nouveau])), [['Ancienne', false], ['Saisie hors ligne', false]], 'imprimée : plus rouge, même arrivée au serveur après l\'impression');
  assert.equal(c.rouge, false);
  // Après l'impression : une action attribuée à Éric (créée avant) et une note sont nouvelles
  op({ operation: 'modifierAction', id: 'act-p', champs: { responsable: 'Éric' } }, 'op-att', '2026-11-30T18:10:00.000Z');
  op({ operation: 'commenterAction', id: 'act-0', texte: 'Repris' }, 'op-n', '2026-11-30T18:20:00.000Z');
  c = C.contenuCRResponsable(ch(), 'ERIC', '2026-11-30', '2026-11-30T18:30:00.000Z');
  const r = c.projets[0].requises;
  assert.equal(r.find(l => l.texte === 'Chez Paul').nouveau, true, 'attribuée après l\'impression : nouvelle');
  assert.deepEqual(J(r.find(l => l.texte === 'Ancienne').notes.map(n => n.nouveau)), [true], 'note non imprimée : rouge');
  assert.equal(c.rouge, true);
  // Une impression plus ancienne rejouée ne recule pas l'heure et ne retire rien de ce qui a été vu
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T09:00:00.000Z', vus: ['act-0'] }, 'op-cr2', '2026-11-30T18:40:00.000Z');
  assert.equal(d.crResp.ERIC.le, '2026-11-30T10:05:00.000Z');
  assert.ok(d.crResp.ERIC.vus.includes('act-1'), 'vus réunis');
  assert.ok(!d.crResp.ERIC.vus.includes('inconnu'));
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T09:00:00.000Z', vus: ['inconnu', 42] }, 'op-cr3', '2026-11-30T18:41:00.000Z');
  assert.ok(!d.crResp.ERIC.vus.includes('inconnu'), 'seuls les ids du projet sont gardés');
  // Aller-retour : déjà imprimée pour Éric, passée à Paul puis rendue à Éric → de nouveau rouge (v19 isNewResp:true)
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T18:51:00.000Z', vus: ['act-0', 'act-1', 'act-p'] }, 'op-cr4', '2026-11-30T18:51:00.000Z');
  c = C.contenuCRResponsable(ch(), 'ERIC', '2026-11-30', '2026-11-30T18:52:00.000Z');
  assert.equal(c.projets[0].requises.find(l => l.texte === 'Saisie hors ligne').nouveau, false);
  op({ operation: 'modifierAction', id: 'act-1', champs: { responsable: 'Paul' } }, 'op-ab1', '2026-11-30T18:53:00.000Z');
  op({ operation: 'modifierAction', id: 'act-1', champs: { responsable: 'Éric' } }, 'op-ab2', '2026-11-30T18:54:00.000Z');
  c = C.contenuCRResponsable(ch(), 'ERIC', '2026-11-30', '2026-11-30T18:55:00.000Z');
  assert.equal(c.projets[0].requises.find(l => l.texte === 'Saisie hors ligne').nouveau, true, 'Éric → Paul → Éric : nouvelle pour Éric');
  assert.equal(c.projets[0].requises.find(l => l.texte === 'Chez Paul').nouveau, false, 'les autres lignes imprimées restent vues');
  assert.equal(c.rouge, true);
});

test('CR par responsable : une op d\'impression plus ancienne (rejouée après conflit) ne recule pas la date', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T19:59:09.000Z' }, 'op-crb', '2026-11-30T20:00:00.000Z');
  op({ operation: 'noterCRResponsable', responsable: 'eric', libelle: 'eric', le: '2026-11-30T18:59:09.000Z' }, 'op-cra', '2026-11-30T20:05:00.000Z');
  assert.equal(d.crResp.ERIC.le, '2026-11-30T19:59:09.000Z', 'la date la plus récente est gardée');
  assert.equal(d.crResp.ERIC.libelle, 'Éric');
  op({ operation: 'noterCRResponsable', responsable: 'Éric', libelle: 'Éric', le: '2026-11-30T21:00:00.000Z' }, 'op-crc', '2026-11-30T21:01:00.000Z');
  assert.equal(d.crResp.ERIC.le, '2026-11-30T21:00:00.000Z', 'une impression plus récente avance la date');
});

test('E37 CR du projet : le journal de bord garde toutes les infos non archivées, d\'un CR à l\'autre (v19 renderExport)', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', type: 'info', texte: 'Livraison armoire', responsable: 'Thomas' }, 'op-inf1', '2026-11-01T08:00:00.000Z');
  op({ operation: 'ajouterAction', type: 'info', texte: 'Info sans suite' }, 'op-inf2', '2026-11-02T08:00:00.000Z');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-05' }, 'op-cr1', '2026-11-05T10:00:00.000Z');
  op({ operation: 'commenterAction', id: 'act-inf1', texte: 'Porte abîmée' }, 'op-com1', '2026-11-10T08:00:00.000Z');
  op({ operation: 'ajouterAction', type: 'info', texte: 'Décision du 11' }, 'op-inf3', '2026-11-11T08:00:00.000Z');
  let c = C.contenuCR(d, '2026-11-12', '2026-11-12T10:00:00.000Z');
  assert.deepEqual(J(c.journal.map(j => j.texte)), ['Décision du 11', 'Info sans suite', 'Livraison armoire'], 'toutes les infos, de la plus récente à la plus ancienne');
  assert.deepEqual(J(c.journal.map(j => j.nouveau)), [true, false, false], 'seule l\'info d\'après le CR n°1 est marquée');
  assert.equal(c.journal[2].responsable, 'Thomas', 'E44 : le responsable de l\'info est transmis (« — @Thomas »)');
  assert.deepEqual(J(c.journal[2].notes.map(n => n.nouveau)), [true], 'la note récente est marquée nouvelle');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-12' }, 'op-cr2', '2026-11-12T10:00:00.000Z');
  assert.equal(d.cr.emis[1].instantane.journal.length, 3, 'une info d\'avant le CR n°1 figure encore au CR n°2');
});

test('C5 CR du projet : une photo n\'est jamais marquée « nouvelle » (v19 : légende seule)', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'Câblage' }, 'op-act1', '2026-11-01T08:00:00.000Z');
  op({ operation: 'ajouterPhoto', id: 'act-act1', legende: 'Avant' }, 'op-pho1', '2026-11-02T08:00:00.000Z');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-05' }, 'op-cr1', '2026-11-05T10:00:00.000Z');
  op({ operation: 'ajouterPhoto', id: 'act-act1', legende: 'Après' }, 'op-pho2', '2026-11-06T08:00:00.000Z');
  const c = C.contenuCR(d, '2026-11-07', '2026-11-07T10:00:00.000Z');
  assert.deepEqual(J(c.requises[0].photos.map(p => Object.keys(p).sort())), [['fichier', 'id', 'legende'], ['fichier', 'id', 'legende']]);
  assert.equal(c.requises[0].nouveau, false, 'une photo ajoutée ne rend pas l\'action nouvelle');
});

test('E45 CR du projet : actions requises dans l\'ordre v19 (retard, en cours, à valider, à faire, planifié)', () => {
  const d = C.vide('24-117', 'prj-a');
  const aj = (texte, champs, op) => { appliquer(d, Object.assign({ operation: 'ajouterAction', texte }, champs), op); return d.actions[d.actions.length - 1]; };
  aj('Planifiée proche', { echeance: '2026-12-01' }, 'op-1').statut = 'planifie';
  aj('À faire lointaine', { echeance: '2027-03-01' }, 'op-2');
  aj('En cours', { echeance: '2027-05-01' }, 'op-4').statut = 'en-cours';
  aj('En retard', { echeance: '2026-11-20' }, 'op-5');
  aj('À valider', {}, 'op-6').statut = 'a-valider';
  const c = C.contenuCR(d, LUNDI, '2026-11-30T10:00:00.000Z');
  assert.deepEqual(J(c.requises.map(r => r.texte)), ['En retard', 'En cours', 'À valider', 'À faire lointaine', 'Planifiée proche']);
});

test('E53 CR du projet : rendez-vous passés depuis le CR précédent puis à venir ; prochaine réunion proposée avec le lieu', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  const rdv = (id, titre, debut, lieu) => op({ operation: 'rattacherRdv', evenement: { id, titre, debut, fin: debut, lieu } }, 'op-' + id, '2026-11-01T08:00:00.000Z');
  rdv('e1', 'Avant le CR', '2026-11-03T09:00:00.000Z');
  op({ operation: 'emettreCR', aujourdhui: '2026-11-05' }, 'op-cr1', '2026-11-05T10:00:00.000Z');
  rdv('e2', 'Réunion passée', '2026-11-08T09:00:00.000Z');
  rdv('e3', 'Réunion à venir', '2026-11-20T09:00:00.000Z', 'Salle B');
  const c = C.contenuCR(d, '2026-11-10', '2026-11-10T10:00:00.000Z');
  assert.deepEqual(J(c.rdv.map(r => [r.titre, r.avenir])), [['Réunion passée', false], ['Réunion à venir', true]], 'celui d\'avant le CR précédent n\'y est plus');
  assert.deepEqual(J(c.prochaineRdv), { titre: 'Réunion à venir', debut: '2026-11-20T09:00:00.000Z', journee: false, lieu: 'Salle B' });
});

test('C1 emettreCR : n°, heure de l\'appareil et contenu imprimé gardés tels quels, même rejoués plus tard', () => {
  const d = C.vide('24-117', 'prj-a');
  const op = (x, o, le) => C.appliquer(d, x, { par: 'tech@x.fr', le, op: o });
  op({ operation: 'ajouterAction', texte: 'Câblage', echeance: '2026-11-30' }, 'op-a1', '2026-11-28T08:00:00.000Z');
  op({ operation: 'ajouterPhoto', id: 'act-a1', legende: 'Vue' }, 'op-p1', '2026-11-28T08:10:00.000Z');
  d.actions[0].photos[0].fichier = 'fichier-du-serveur';
  // l'appareil imprime à 10 h 05 (hors ligne), puis un collègue ajoute une action et émet le n°1 avant la synchro
  const imprime = C.contenuCR(d, '2026-11-30', '2026-11-30T10:05:00.000Z');
  imprime.requises[0].photos[0].fichier = 'fichier-pirate';
  imprime.document = { affaire: '24-117', projet: 'Traitement', taille: 'grand' };
  op({ operation: 'ajouterAction', texte: 'Ajout du collègue' }, 'op-a2', '2026-11-30T11:00:00.000Z');
  op({ operation: 'emettreCR' }, 'op-crc', '2026-11-30T11:30:00.000Z');
  op({ operation: 'emettreCR', numero: 1, le: '2026-11-30T10:05:00.000Z', aujourdhui: '2026-11-30', instantane: imprime }, 'op-cra', '2026-12-01T17:30:00.000Z');
  const e = d.cr.emis[1];
  assert.equal(e.numero, 1, 'le numéro imprimé est gardé (jamais renuméroté)');
  assert.equal(e.le, '2026-11-30T10:05:00.000Z', 'heure de l\'appareil');
  assert.equal(e.instantane.requises.length, 1, 'contenu imprimé, pas celui recalculé sur le serveur');
  assert.equal(e.instantane.requises[0].etat, 'aujourdhui', 'retards calculés au jour de l\'impression');
  assert.equal(e.instantane.requises[0].photos[0].fichier, 'fichier-du-serveur', 'le fichier Drive vient du document, jamais de la copie envoyée');
  assert.equal(e.instantane.document.taille, 'grand', 'taille des photos et méta figées pour la réimpression');
  assert.equal(e.instantane.numero, 1);
  assert.equal(e.reprise, undefined, 'doublon d\'appareils, pas une reprise volontaire');
  assert.equal(d.cr.prochainNumero, 2, 'la suite continue après le plus grand n°');
  // heure trop en avance sur le serveur : celle du serveur
  op({ operation: 'emettreCR', le: '2027-01-01T00:00:00.000Z', instantane: C.contenuCR(d, '2026-12-01', '2026-12-01T18:00:00.000Z') }, 'op-crf', '2026-12-01T18:00:00.000Z');
  assert.equal(d.cr.emis[2].le, '2026-12-01T18:00:00.000Z');
  assert.equal(d.cr.emis[2].numero, 2);
  assert.throws(() => op({ operation: 'emettreCR', instantane: { requises: [{ texte: 'x'.repeat(1100000) }] } }, 'op-gros', '2026-12-01T19:00:00.000Z'), /trop volumineux/);
  // reprise volontaire (✎ n°) : marquée ; case de dépôt décochée : retenue sur le CR émis
  op({ operation: 'fixerNumeroCR', numero: 1 }, 'op-fx');
  op({ operation: 'majReunion', depotAuto: false }, 'op-dep');
  op({ operation: 'emettreCR', reprise: true, instantane: C.contenuCR(d, '2026-12-02', '2026-12-02T09:00:00.000Z'), le: '2026-12-02T09:00:00.000Z' }, 'op-crr', '2026-12-02T09:00:01.000Z');
  assert.equal(d.cr.emis[3].reprise, true);
  assert.equal(d.cr.emis[3].depot, false);
  assert.equal(d.cr.prochainNumero, 2, 'v19 : les suivants continuent à partir du n° repris');
  op({ operation: 'noterPdfCR', id: d.cr.emis[3].id, fichier: 'f9', nom: 'x.html', lien: 'https://drive.google.com/file/d/f9', voie: 'html' }, 'op-pdfh');
  assert.equal(d.cr.emis[3].pdf.voie, 'html');
});

test('N1 « nouveau » après un CR imprimé hors ligne ou à une horloge décalée : jugé sur ce qui a été imprimé, pas sur l\'heure de l\'appareil', () => {
  const op = (doc, x, o, le) => C.appliquer(doc, x, { par: 'tech@x.fr', le, op: o });
  // Serveur : CR n°1 la veille, deux actions ouvertes
  const d = C.vide('24-117', 'prj-a');
  op(d, { operation: 'ajouterAction', texte: 'Ancienne', echeance: '2026-12-03' }, 'op-a0', '2026-11-30T08:00:00.000Z');
  op(d, { operation: 'ajouterAction', texte: 'À clore', echeance: '2026-12-04' }, 'op-a1', '2026-11-30T08:10:00.000Z');
  op(d, { operation: 'emettreCR' }, 'op-cr1', '2026-11-30T09:00:00.000Z');
  // Appareil hors ligne : à 10 h, une action, une clôture, un report, une note ; CR n°2 imprimé à 10 h 05
  const gestes = [
    [{ operation: 'ajouterAction', texte: 'Saisie hors ligne' }, 'op-h1'],
    [{ operation: 'terminerAction', id: 'act-a1' }, 'op-h2'],
    [{ operation: 'reporterAction', id: 'act-a0', vers: '2026-12-10' }, 'op-h3'],
    [{ operation: 'commenterAction', id: 'act-a0', texte: 'Vu avec le client' }, 'op-h4']
  ];
  const local = J(d);
  gestes.forEach(([x, o]) => op(local, x, o, '2026-12-01T10:00:00.000Z'));
  const imprime = C.contenuCR(local, '2026-12-01', '2026-12-01T10:05:00.000Z');
  // pendant ce temps, un collègue écrit en ligne à 12 h (après l'impression, pas dans le CR n°2)
  op(d, { operation: 'ajouterAction', texte: 'Du collègue' }, 'op-c1', '2026-12-01T12:00:00.000Z');
  // synchro à 17 h 30 : le serveur pose SES heures, puis reçoit l'émission imprimée à 10 h 05
  gestes.forEach(([x, o], i) => op(d, x, o, '2026-12-01T17:30:0' + i + '.000Z'));
  op(d, { operation: 'emettreCR', numero: 2, le: '2026-12-01T10:05:00.000Z', aujourdhui: '2026-12-01', instantane: imprime }, 'op-cr2', '2026-12-01T17:30:05.000Z');
  const e = C.dernierCR(d);
  assert.equal(e.le, '2026-12-01T10:05:00.000Z', 'heure imprimée gardée pour l\'affichage');
  assert.equal(e.ref, '2026-12-01T17:30:05.000Z', 'référence = heure du serveur à l\'émission');
  const c3 = C.contenuCR(d, '2026-12-02', '2026-12-02T09:00:00.000Z');
  const l = t => c3.requises.concat(c3.terminees).find(r => r.texte === t);
  assert.equal(l('Saisie hors ligne').nouveau, false, 'imprimée au CR n°2 : plus « NOUVEAU » au n°3');
  assert.equal(l('À clore').cloturee, false, 'clôture imprimée au CR n°2 : plus « ● clôturée »');
  assert.equal(l('Ancienne').etait, null, 'report imprimé au CR n°2 : plus « ● était le »');
  assert.equal(l('Ancienne').notes[0].nouveau, false, 'note imprimée au CR n°2');
  assert.equal(l('Du collègue').nouveau, true, 'écrite par un collègue et absente du CR imprimé : nouvelle');
  const m = C.depuisCR(d);
  assert.equal(m.nouveau(d.actions.find(a => a.texte === 'Saisie hors ligne')), false, 'plus rouge dans le Suivi');
  assert.equal(m.noteNouvelle(d.actions[0].notes[0], d.actions[0]), false);
  // après le CR n°2 (heure serveur), une clôture et un report : marqués
  op(d, { operation: 'terminerAction', id: 'act-a0' }, 'op-t9', '2026-12-01T18:00:00.000Z');
  op(d, { operation: 'commenterAction', id: 'act-a0', texte: 'Fait' }, 'op-n9', '2026-12-01T18:01:00.000Z');
  const c4 = C.contenuCR(d, '2026-12-02', '2026-12-02T09:00:00.000Z');
  const a0 = c4.terminees.find(r => r.texte === 'Ancienne');
  assert.equal(a0.cloturee, true);
  assert.deepEqual(J(a0.notes.map(n => n.nouveau)), [false, true]);

  // Horloge de l'appareil en RETARD de 3 min, en ligne : l'action imprimée ne redevient pas nouvelle
  const r = C.vide('24-117', 'prj-b');
  op(r, { operation: 'emettreCR' }, 'op-r1', '2026-11-30T09:00:00.000Z');
  op(r, { operation: 'ajouterAction', texte: 'B', echeance: '2026-12-05' }, 'op-r2', '2026-12-01T10:04:00.000Z');
  op(r, { operation: 'reporterAction', id: 'act-r2', vers: '2026-12-08' }, 'op-r3', '2026-12-01T10:04:30.000Z');
  op(r, { operation: 'emettreCR', numero: 2, le: '2026-12-01T10:02:00.000Z', instantane: C.contenuCR(r, '2026-12-01', '2026-12-01T10:02:00.000Z') }, 'op-r4', '2026-12-01T10:05:00.000Z');
  const br = C.contenuCR(r, '2026-12-02', '2026-12-02T09:00:00.000Z').requises[0];
  assert.equal(br.nouveau, false, 'horloge en retard : B imprimée n\'est plus nouvelle');
  assert.equal(br.etait, null, 'horloge en retard : le report imprimé n\'est plus « était le »');

  // Horloge de l'appareil en AVANCE de 10 min : ce qu'un collègue écrit juste après l'émission reste rouge
  const v = C.vide('24-117', 'prj-c');
  op(v, { operation: 'ajouterAction', texte: 'Imprimée', echeance: '2026-12-05' }, 'op-v1', '2026-12-01T09:00:00.000Z');
  op(v, { operation: 'emettreCR' }, 'op-v0', '2026-12-01T09:30:00.000Z');
  op(v, { operation: 'emettreCR', numero: 2, le: '2026-12-01T10:10:00.000Z', instantane: C.contenuCR(v, '2026-12-01', '2026-12-01T10:10:00.000Z') }, 'op-v2', '2026-12-01T10:00:00.000Z');
  op(v, { operation: 'ajouterAction', texte: 'Juste après' }, 'op-v3', '2026-12-01T10:03:00.000Z');
  op(v, { operation: 'terminerAction', id: 'act-v1' }, 'op-v4', '2026-12-01T10:04:00.000Z');
  const cv = C.contenuCR(v, '2026-12-02', '2026-12-02T09:00:00.000Z');
  assert.equal(cv.requises.find(x => x.texte === 'Juste après').nouveau, true, 'horloge en avance : l\'ajout du collègue reste nouveau');
  assert.equal(cv.requises.find(x => x.texte === 'Juste après').notes.length, 0);
  assert.equal(cv.terminees.find(x => x.texte === 'Imprimée').cloturee, true, 'horloge en avance : la clôture d\'après l\'émission est marquée');
  assert.equal(cv.requises.find(x => x.texte === 'Imprimée'), undefined);
});

test('N1 réparé : archivé ou supprimé à l\'émission puis remis par ↩, ancien instantané sans id de note, action créée après le CR', () => {
  const op = (doc, x, o, le) => C.appliquer(doc, x, { par: 'tech@x.fr', le, op: o });
  const cr = (doc, n, le, o) => op(doc, { operation: 'emettreCR', numero: n, le, instantane: C.contenuCR(doc, le.slice(0, 10), le) }, o, le);
  // Archivage → CR → ↩ (v19 : isNew remis à zéro sur tout le projet à l'émission, archivés compris)
  const d = C.vide('24-117', 'prj-a');
  op(d, { operation: 'ajouterAction', texte: 'Faite', echeance: '2026-11-25' }, 'op-a0', '2026-11-20T08:00:00.000Z');
  op(d, { operation: 'commenterAction', id: 'act-a0', texte: 'Note ancienne' }, 'op-a0n', '2026-11-20T08:05:00.000Z');
  op(d, { operation: 'emettreCR' }, 'op-cr1', '2026-11-21T09:00:00.000Z');
  op(d, { operation: 'terminerAction', id: 'act-a0' }, 'op-t', '2026-11-22T08:00:00.000Z');
  const avant = J(d.actions[0]);
  op(d, { operation: 'archiverTermines' }, 'op-ar', '2026-11-30T08:00:00.000Z');
  cr(d, 2, '2026-12-01T10:00:00.000Z', 'op-cr2');
  assert.deepEqual(J(C.dernierCR(d).vus['act-a0']), ['archive', ''], 'archivée à l\'émission : notée');
  op(d, { operation: 'remettre', actions: [avant], retirer: [], rdv: [] }, 'op-un', '2026-12-01T10:01:00.000Z');
  assert.equal(d.actions[0].archive, undefined);
  const m = C.depuisCR(d);
  assert.equal(m.nouveau(d.actions[0]), false, 'archivage annulé après le CR : pas rouge dans le Suivi');
  assert.equal(m.noteNouvelle(d.actions[0].notes[0], d.actions[0]), false, 'sa note d\'avant le CR non plus');
  const c3 = C.contenuCR(d, '2026-12-02', '2026-12-02T09:00:00.000Z');
  assert.deepEqual(J(c3.terminees.map(l => [l.texte, l.nouveau, l.cloturee, l.notes[0].nouveau])), [['Faite', false, false, false]], 'ni NOUVEAU ni ● clôturée au CR suivant (v19 : absente de etat)');

  // Suppression → CR → ↩
  const s = C.vide('24-117', 'prj-s');
  op(s, { operation: 'ajouterAction', texte: 'Supprimée', echeance: '2026-12-05' }, 'op-s0', '2026-11-20T08:00:00.000Z');
  op(s, { operation: 'commenterAction', id: 'act-s0', texte: 'Note' }, 'op-s0n', '2026-11-20T08:05:00.000Z');
  op(s, { operation: 'emettreCR' }, 'op-scr1', '2026-11-21T09:00:00.000Z');
  const copie = J(s.actions[0]);
  op(s, { operation: 'supprimerAction', id: 'act-s0' }, 'op-sup', '2026-11-30T08:00:00.000Z');
  cr(s, 2, '2026-12-01T10:00:00.000Z', 'op-scr2');
  op(s, { operation: 'remettre', actions: [copie], retirer: [], rdv: [] }, 'op-sun', '2026-12-01T10:01:00.000Z');
  assert.equal(s.actions.length, 1);
  assert.equal(C.depuisCR(s).nouveau(s.actions[0]), false, 'suppression annulée après le CR : pas nouvelle');
  const cs = C.contenuCR(s, '2026-12-02', '2026-12-02T09:00:00.000Z').requises[0];
  assert.deepEqual(J([cs.nouveau, cs.notes[0].nouveau]), [false, false]);

  // Émission rejouée depuis la file d'un client plus ancien : instantané sans id de note
  const o = C.vide('24-117', 'prj-o');
  op(o, { operation: 'ajouterAction', texte: 'Imprimée', echeance: '2026-12-05' }, 'op-o0', '2026-11-20T08:00:00.000Z');
  op(o, { operation: 'emettreCR' }, 'op-ocr1', '2026-11-21T09:00:00.000Z');
  op(o, { operation: 'commenterAction', id: 'act-o0', texte: 'Notée avant le CR n°2' }, 'op-on1', '2026-11-30T08:00:00.000Z');
  const ancien = C.contenuCR(o, '2026-12-01', '2026-12-01T10:00:00.000Z');
  ancien.requises.forEach(l => l.notes.forEach(n => { delete n.id; }));
  op(o, { operation: 'emettreCR', numero: 2, le: '2026-12-01T10:00:00.000Z', instantane: ancien }, 'op-ocr2', '2026-12-01T10:00:02.000Z');
  assert.equal(C.dernierCR(o).vusNotes, false);
  op(o, { operation: 'commenterAction', id: 'act-o0', texte: 'Après le CR n°2' }, 'op-on2', '2026-12-01T11:00:00.000Z');
  const mo = C.depuisCR(o), ao = o.actions[0];
  assert.deepEqual(J(ao.notes.map(n => mo.noteNouvelle(n, ao))), [false, true], 'note imprimée sans id : jugée à l\'heure du serveur, pas « nouvelle »');
  assert.deepEqual(J(C.contenuCR(o, '2026-12-02', '2026-12-02T09:00:00.000Z').requises[0].notes.map(n => n.nouveau)), [false, true]);

  // Actions créées après le CR n°2, puis closes ou reportées : ni « ● clôturée » ni « ● était le » (v19 crChangements_)
  const n = C.vide('24-117', 'prj-n');
  op(n, { operation: 'ajouterAction', texte: 'Imprimée', echeance: '2026-12-03' }, 'op-n0', '2026-11-20T08:00:00.000Z');
  op(n, { operation: 'emettreCR' }, 'op-ncr1', '2026-11-21T09:00:00.000Z');
  cr(n, 2, '2026-12-01T09:00:00.000Z', 'op-ncr2');
  op(n, { operation: 'ajouterAction', texte: 'Créée puis close', echeance: '2026-12-03' }, 'op-n1', '2026-12-01T10:00:00.000Z');
  op(n, { operation: 'terminerAction', id: 'act-n1' }, 'op-n1t', '2026-12-01T10:10:00.000Z');
  op(n, { operation: 'ajouterAction', texte: 'Créée puis reportée', echeance: '2026-12-04' }, 'op-n2', '2026-12-01T10:20:00.000Z');
  op(n, { operation: 'reporterAction', id: 'act-n2', vers: '2026-12-09' }, 'op-n2r', '2026-12-01T10:30:00.000Z');
  const cn = C.contenuCR(n, '2026-12-02', '2026-12-02T09:00:00.000Z');
  const close = cn.terminees.find(l => l.texte === 'Créée puis close'), rep = cn.requises.find(l => l.texte === 'Créée puis reportée');
  assert.deepEqual(J([close.nouveau, close.cloturee, rep.nouveau, rep.etait]), [true, false, true, null]);
  assert.deepEqual(J([cn.compte.clotures, cn.compte.reports]), [0, 0]);
});

test('Suivi : ordre v19 (retard, en cours, à valider, à faire, planifié, puis échéance) ; terminées les plus récentes d\'abord', () => {
  const d = C.vide('24-117', 'prj-a');
  const aj = (texte, champs, op) => { appliquer(d, Object.assign({ operation: 'ajouterAction', texte }, champs), op); return d.actions[d.actions.length - 1]; };
  const plan = aj('Planifiée proche', { echeance: '2026-12-01' }, 'op-1'); plan.statut = 'planifie';
  aj('À faire lointaine', { echeance: '2027-03-01' }, 'op-2');
  aj('À faire sans échéance', {}, 'op-3');
  const enc = aj('En cours', { echeance: '2027-05-01' }, 'op-4'); enc.statut = 'en-cours';
  aj('En retard', { echeance: '2026-11-20' }, 'op-5');
  const val = aj('À valider', {}, 'op-6'); val.statut = 'a-valider';
  const t = C.trierSuivi(d.actions, LUNDI);
  assert.deepEqual(J(t.ouvertes.map(a => a.texte)), ['En retard', 'En cours', 'À valider', 'À faire lointaine', 'À faire sans échéance', 'Planifiée proche']);
  assert.equal(C.trier(d.actions, LUNDI)[3].texte, 'Planifiée proche', 'le Cockpit et le CR gardent le classement par échéance');
});

test('↩ Annuler : remettre une action supprimée (photos comprises), modifiée, archivée ; retirer un ajout', () => {
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'ajouterAction', texte: 'Câblage', responsable: 'Paul', echeance: '2026-12-01' }, 'op-a1');
  const id = d.actions[0].id;
  d.actions[0].photos = [{ id: 'pho-x', legende: '', fichier: 'drive-1', par: 'tech@x.fr', le: '2026-11-30T08:00:00.000Z' }];
  appliquer(d, { operation: 'commenterAction', id, texte: 'Note 1' }, 'op-n1');
  const avant = J(d.actions[0]);
  appliquer(d, { operation: 'supprimerAction', id });
  assert.equal(d.actions.length, 0); assert.equal(d.supprimees.length, 1, 'copie gardée pour ↩');
  const sans = J(avant); delete sans.photos; sans.cree = { par: 'pirate', le: '2000-01-01T00:00:00Z' };
  appliquer(d, { operation: 'remettre', actions: [sans] });
  assert.equal(d.actions[0].id, id);
  assert.deepEqual(J(d.actions[0].photos), J(avant.photos), 'photos reprises de la copie supprimée, jamais du navigateur');
  assert.deepEqual(J(d.actions[0].cree), J(avant.cree), 'date de création reprise du document');
  assert.equal(d.supprimees.length, 0);
  // modification, puis retour à l'état d'avant
  const av2 = J(d.actions[0]);
  appliquer(d, { operation: 'modifierAction', id, champs: { texte: 'Câblage modifié', statut: 'en-cours' } });
  appliquer(d, { operation: 'supprimerNote', id, note: av2.notes[0].id });
  appliquer(d, { operation: 'remettre', actions: [av2] });
  assert.equal(d.actions[0].texte, 'Câblage'); assert.equal(d.actions[0].statut, 'a-faire');
  assert.deepEqual(J(d.actions[0].notes.map(n => n.texte)), ['Note 1'], 'note supprimée remise');
  // archivage puis ↩
  appliquer(d, { operation: 'terminerAction', id });
  const av3 = J(d.actions[0]);
  appliquer(d, { operation: 'archiverTermines' });
  appliquer(d, { operation: 'remettre', actions: [av3] });
  assert.equal(d.actions[0].archive, undefined); assert.equal(d.actions[0].statut, 'termine');
  // ajout, puis ↩ : l'élément est retiré
  appliquer(d, { operation: 'ajouterAction', texte: 'Erreur' }, 'op-err');
  appliquer(d, { operation: 'remettre', retirer: ['act-err'] });
  assert.equal(d.actions.some(a => a.id === 'act-err'), false);
  assert.throws(() => appliquer(d, { operation: 'remettre', actions: [{ id: 'act-inconnue', texte: 'x' }] }), /introuvable/);
  assert.throws(() => appliquer(d, { operation: 'remettre' }), /Rien à annuler/);
  assert.equal(d.cr.prochainNumero, 1, '↩ ne touche jamais au numéro de CR');
});

test('import : JSON de l\'IA validé en entier (v19 iaValider), sauvegarde .json fusionnée sans doublon', () => {
  assert.match(C.lireImportIA({}).message, /champ "type"/);
  assert.match(C.lireImportIA({ type: 'chantier_actions', actions: [] }).message, /Aucune action/);
  assert.match(C.lireImportIA({ type: 'autre' }).message, /non pris en charge sur tablette/);
  assert.match(C.lireImportIA({ type: 'quick_intervention', fiche_id: 'F1', subject: 'x' }).message, /module Interventions/);
  const p = C.lireImportIA({ type: 'chantier_actions', project: 'Boues', actions: [
    { description: 'Tirer la fibre', responsible: 'Paul', deadline: '25/03/2027', status: 'in_progress', notes: [{ text: 'Câble commandé', replies: ['Livré lundi'] }] },
    { description: '' }, { description: 'Essais', deadline: 'bientôt', status: 'done' }] });
  assert.equal(p.ok, true); assert.equal(p.projet, 'Boues');
  assert.deepEqual(J(p.actions[0]), { type: 'action', texte: 'Tirer la fibre', responsable: 'Paul', echeance: '2027-03-25', statut: 'en-cours', notes: [{ texte: 'Câble commandé', reponses: ['Livré lundi'] }] });
  assert.equal(p.message('24-117 · BOUES'), '2 action(s) importée(s) dans 24-117 · BOUES ✓ — 1 note(s) et 1 réponse(s) importée(s) — 1 ignorée(s) sans description — 1 échéance(s) illisible(s) ignorée(s) (format attendu JJ/MM/AAAA)');
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'importerActions', actions: p.actions }, 'op-imp');
  assert.equal(d.actions.length, 2);
  assert.equal(d.actions[1].statut, 'termine'); assert.ok(d.actions[1].termine);
  assert.equal(d.actions[0].notes[1].reponseA, d.actions[0].notes[0].id);
  const q = C.lireImportIA({ type: 'quick_intervention', site: 'STEP', subject: 'Pompe', alert: 'Roulement à changer' });
  assert.deepEqual(J(q.actions.map(a => a.type)), ['info', 'action']);
  assert.equal(q.actions[1].texte, '[Suivi] Roulement à changer');
  // sauvegarde : export du document, puis import dans un autre projet ; un 2e import ne double rien
  const s = C.lireSauvegarde(J(d));
  assert.equal(s.ok, true);
  const d2 = C.vide('24-117', 'prj-b');
  appliquer(d2, { operation: 'importerActions', actions: s.actions }, 'op-s1');
  appliquer(d2, { operation: 'importerActions', actions: s.actions }, 'op-s2');
  assert.equal(d2.actions.length, 2, 'fusion : pas de doublon');
  assert.deepEqual(J(d2.actions[0].notes.map(n => !!n.reponseA)), [false, true]);
  assert.equal(C.lireSauvegarde({ items: [], projects: [] }).ok, false, 'pas de migration depuis la v19');
});

test('lireSauvegarde lit aussi le ⬇ Export JSON du plan d\'actions des Essais (format v19 exact, A14) ; une sauvegarde complète du Chantier v19 reste refusée', () => {
  const plan = {
    items: [
      { id: 'act-a1', project: 'TRAITEMENT EAUX', type: 'action', description: 'Régler la tempo T12', responsible: 'Paul', deadline: '2026-12-05', status: 'todo',
        notes: [{ id: 'nte-1', text: 'Attendre le client', createdAt: '2026-11-29T08:00:00.000Z', isNew: false, reply: null }, { id: 'nte-2', text: '  ', createdAt: '', isNew: false, reply: null }], createdAt: '2026-11-28T10:00:00.000Z', isNew: false, completedAt: null },
      { id: 'act-a2', project: 'TRAITEMENT EAUX', type: 'action', description: 'Repérer', responsible: '', deadline: 'bientôt', status: 'done', notes: [], createdAt: '', isNew: false, completedAt: '2026-11-30T08:00:00.000Z' },
      { id: 'act-a3', project: 'TRAITEMENT EAUX', type: 'action', description: 'En cours', responsible: '', deadline: '', status: 'ongoing', notes: [], createdAt: '', isNew: false, completedAt: null },
      { id: 'act-a4', project: 'TRAITEMENT EAUX', type: 'action', description: '   ', responsible: '', deadline: '', status: 'todo', notes: [], createdAt: '', isNew: false, completedAt: null }],
    projects: ['TRAITEMENT EAUX'], crCounters: { 'TRAITEMENT EAUX': 0 }, crLabels: {}, activeProject: 'TRAITEMENT EAUX' };
  const r = C.lireSauvegarde(J(plan));
  assert.equal(r.ok, true);
  assert.deepEqual(J(r.actions), [
    { type: 'action', texte: 'Régler la tempo T12', responsable: 'Paul', echeance: '2026-12-05', statut: 'a-faire', source: 'act-a1', notes: [{ texte: 'Attendre le client', reponses: [] }] },
    { type: 'action', texte: 'Repérer', responsable: '', echeance: null, statut: 'termine', source: 'act-a2', notes: [] },
    { type: 'action', texte: 'En cours', responsable: '', echeance: null, statut: 'en-cours', source: 'act-a3', notes: [] }], 'statuts v19 du Chantier traduits ; description vide ignorée ; échéance illisible : aucune');
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'importerActions', actions: r.actions }, 'op-pl1');
  appliquer(d, { operation: 'importerActions', actions: r.actions }, 'op-pl2');
  assert.equal(d.actions.length, 3, 'renvoyé deux fois : rien n\'est doublé');
  // ce n'est PAS une migration : une sauvegarde complète du Chantier v19 (autres clés, plusieurs projets, info) est refusée
  assert.deepEqual(J(C.lireSauvegarde(Object.assign(J(plan), { crJournal: {}, shunts: [], journal: [] }))), { ok: false, message: 'Fichier invalide' });
  assert.equal(C.lireSauvegarde(Object.assign(J(plan), { projects: ['TRAITEMENT EAUX', 'BOUES'] })).ok, false);
  assert.equal(C.lireSauvegarde(Object.assign(J(plan), { items: plan.items.concat([{ id: 'i', project: 'BOUES', type: 'action', description: 'x' }]) })).ok, false, 'item d\'un autre projet');
  assert.equal(C.lireSauvegarde(Object.assign(J(plan), { items: [{ id: 'i', project: 'TRAITEMENT EAUX', type: 'info', description: 'x' }] })).ok, false, 'info du journal : sauvegarde du Chantier');
  assert.deepEqual(J(C.lireSauvegarde(Object.assign(J(plan), { items: [plan.items[3]] }))), { ok: false, message: 'Aucun élément dans ce fichier.' });
});

test('validerParInterventions au serveur (ctx.fichesInterventions) : posée seulement si les fiches liées du serveur sont toutes terminées et forment l\'ensemble transmis', () => {
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'ajouterAction', texte: 'Valider LT-101' }, 'op-vs-1');
  const [act] = d.actions;
  const srv = (fiches) => (x) => C.appliquer(d, x, { par: 'tech@x.fr', le: '2026-11-30T08:00:00.000Z', op: 'op-' + Math.random().toString(36).slice(2, 12), fichesInterventions: fiches });
  const lie = (id, statut) => ({ id, statut, actionSuivi: { id: act.id, description: 'x' } });
  const x = { operation: 'validerParInterventions', id: act.id, fiches: ['int-a'], auto: true };
  srv([lie('int-a', 'en-cours')])(x);
  assert.equal(act.statut, 'a-faire', 'fiche rouverte au serveur : rien');
  srv([])(x);
  assert.equal(act.statut, 'a-faire', 'fiche absente du serveur : rien');
  srv([{ id: 'int-a', statut: 'terminee', actionSuivi: { id: 'act-autre', description: 'y' } }])(x);
  assert.equal(act.statut, 'a-faire', 'fiche liée à une autre action : rien');
  srv([lie('int-a', 'terminee'), lie('int-b', 'terminee')])(x);
  assert.equal(act.statut, 'a-faire', 'ensemble différent de celui du serveur : rien');
  srv([lie('int-a', 'terminee'), { id: 'int-c', statut: 'en-cours' }])(x);
  assert.equal(act.statut, 'a-valider', 'fiches liées du serveur toutes terminées : posée');
  assert.deepEqual(J(act.intervValidees), ['int-a']);
});

test('validerParInterventions (v19 intAppliquer_) : « À valider » une fois par ensemble de fiches, sans effet sur une action fermée, gardé par ↩', () => {
  const d = C.vide('24-117', 'prj-a');
  appliquer(d, { operation: 'ajouterAction', texte: 'Valider LT-101' }, 'op-va-1');
  appliquer(d, { operation: 'ajouterAction', texte: 'Fermée' }, 'op-va-2');
  appliquer(d, { operation: 'terminerAction', id: 'act-va-2' });
  const [act] = d.actions;
  appliquer(d, { operation: 'modifierAction', id: act.id, champs: { statut: 'en-cours' } });
  appliquer(d, { operation: 'validerParInterventions', id: act.id, fiches: ['int-b', 'int-a'], auto: true });
  assert.equal(act.statut, 'a-valider');
  assert.deepEqual(J(act.intervValidees), ['int-a', 'int-b'], 'ids triés');
  assert.equal(C.decrire({ operation: 'validerParInterventions' }), 'Action à valider : interventions terminées');
  // remise « À faire » : le même ensemble ne la reforce pas
  appliquer(d, { operation: 'modifierAction', id: act.id, champs: { statut: 'a-faire' } });
  appliquer(d, { operation: 'validerParInterventions', id: act.id, fiches: ['int-a', 'int-b'] });
  assert.equal(act.statut, 'a-faire');
  // ↩ d'un autre geste sur l'action : l'ensemble validé est gardé (pas de nouvelle validation forcée)
  const avant = J(act);
  appliquer(d, { operation: 'modifierAction', id: act.id, champs: { texte: 'Valider LT-101 avec l\'exploitant' } });
  appliquer(d, { operation: 'remettre', actions: [avant] });
  assert.deepEqual(J(d.actions[0].intervValidees), ['int-a', 'int-b']);
  // ensemble changé (fiche ajoutée) : de nouveau « À valider »
  appliquer(d, { operation: 'validerParInterventions', id: act.id, fiches: ['int-a', 'int-b', 'int-c'] });
  assert.equal(d.actions[0].statut, 'a-valider');
  // terminée, archivée, info ou absente : sans effet, jamais de refus
  appliquer(d, { operation: 'validerParInterventions', id: 'act-va-2', fiches: ['int-z'] });
  assert.equal(d.actions[1].statut, 'termine');
  appliquer(d, { operation: 'validerParInterventions', id: 'act-absente', fiches: ['int-z'] });
  assert.throws(() => appliquer(d, { operation: 'validerParInterventions', id: act.id, fiches: [] }), /Aucune fiche/);
  // jamais dans le CR
  const cr = C.contenuCR(d, '2026-11-30', '2026-11-30T09:00:00.000Z');
  assert.ok(!JSON.stringify(cr).includes('intervValidees'));
});
