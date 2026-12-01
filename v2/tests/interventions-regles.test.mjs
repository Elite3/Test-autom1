// Règles des Interventions (partage/interventions.js) : le même code tourne dans le navigateur et sur le serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../partage/interventions.js', import.meta.url), 'utf8');
const charger = () => { const c = {}; vm.createContext(c); vm.runInContext(SOURCE, c); return c.INTERVENTIONS_; };
const I = charger();
const J = o => JSON.parse(JSON.stringify(o));
const LE = '2026-11-30T08:00:00.000Z';
let n = 0;
const appliquer = (doc, x, op = 'op-t' + (++n) + '-' + Math.random().toString(36).slice(2, 8), par = 'tech@x.fr') => I.appliquer(doc, x, { par, le: LE, op });
const nouveau = () => I.vide('24-117', 'prj-traitement');
/** Document avec deux fiches créées par l'appareil (n° calculés sur l'appareil, comme l'interface le fera). */
function avecFiches() {
  const d = nouveau();
  appliquer(d, { operation: 'creerFiche', date: '2026-11-28', numero: I.numeroSuivant(d, '2026-11-28', '2026-11-30'), creeLe: '2026-11-28T09:00:00.000Z', titre: 'Pompe P-301' }, 'op-fiche-0001');
  appliquer(d, { operation: 'creerFiche', date: '2026-11-29', numero: I.numeroSuivant(d, '2026-11-29', '2026-11-30'), creeLe: '2026-11-29T09:00:00.000Z', titre: 'Vanne V-410' }, 'op-fiche-0002');
  return d;
}

test('id int-<op> identique dans deux contextes (navigateur, serveur) ; fiche créée en tête, champs vides', () => {
  const a = nouveau(), b = nouveau(), I2 = charger();
  const x = { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T07:59:00.000Z' };
  I.appliquer(a, x, { par: 'p', le: LE, op: 'op-abc-123' });
  I2.appliquer(b, J(x), { par: 'p', le: LE, op: 'op-abc-123' });
  assert.equal(a.fiches[0].id, 'int-abc-123');
  assert.deepEqual(J(a), J(b));
  const f = a.fiches[0];
  assert.equal(f.statut, 'en-cours', '+ Intervention : En cours');
  assert.equal(f.duree, null);
  for (const k of ['site', 'projetLigne', 'titre', 'intervenant', 'heureAppel', 'heureArrivee', 'heureFin', 'equipement', 'etat', 'objectif', 'technique', 'programmation', 'alerte', 'etatFinal', 'suiteQuoi', 'suiteQui', 'suiteQuand', 'rex']) assert.equal(f[k], '', k);
  assert.deepEqual(J(f.photos), []);
  assert.equal(f.actionSuivi, null);
  const d = avecFiches();
  assert.deepEqual(J(d.fiches.map(x => x.titre)), ['Vanne V-410', 'Pompe P-301'], 'nouvelles en tête');
});

test('numérotation : compteur au maximum, jamais redonné, année de la date, n° manuel compté sans graver, n° de l\'op gardé même en double', () => {
  const d = avecFiches();
  assert.deepEqual(J(d.fiches.map(f => f.numero)), ['INT-2026-002', 'INT-2026-001']);
  assert.deepEqual(J(d.compteurs), { 2026: 2 });
  // suppression : le n° n'est jamais redonné (compteur gardé)
  appliquer(d, { operation: 'supprimerFiche', id: d.fiches[0].id });
  assert.equal(I.numeroSuivant(d, '2026-12-01', '2026-12-01'), 'INT-2026-003');
  // année prise sur la date de la fiche ; date absente → année d'aujourd'hui
  assert.equal(I.numeroSuivant(d, '2025-06-01', '2026-12-01'), 'INT-2025-001');
  assert.equal(I.numeroSuivant(d, '', '2027-01-02'), 'INT-2027-001');
  // n° saisi à la main (v19 maj) : porté par la fiche, il compte tant qu'elle le porte, mais ne touche pas au compteur
  appliquer(d, { operation: 'modifierFiche', id: d.fiches[0].id, champs: { numero: 'INT-2026-040' }, avant: { numero: 'INT-2026-001' } });
  assert.equal(d.compteurs['2026'], 2, 'seule l\'attribution (création, copie, renumérotation) grave le compteur');
  assert.equal(I.numeroSuivant(d, '2026-12-01', '2026-12-01'), 'INT-2026-041', 'le plus grand des deux repères');
  // faute de frappe corrigée (n° libre ici) : les n° sautés ne sont pas perdus
  appliquer(d, { operation: 'modifierFiche', id: d.fiches[0].id, champs: { numero: 'Bon 12' }, avant: { numero: 'INT-2026-040' } });
  assert.equal(d.fiches[0].numero, 'Bon 12');
  assert.equal(I.numeroSuivant(d, '2026-12-01', '2026-12-01'), 'INT-2026-003', 'le compteur gravé (2) reste : jamais redescendu, jamais gonflé par une saisie');
  const t = nouveau();
  appliquer(t, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: LE }, 'op-typo-1');
  appliquer(t, { operation: 'modifierFiche', id: t.fiches[0].id, champs: { numero: 'INT-2026-0100' }, avant: { numero: 'INT-2026-001' } });
  appliquer(t, { operation: 'modifierFiche', id: t.fiches[0].id, champs: { numero: 'INT-2026-001' }, avant: { numero: 'INT-2026-0100' } });
  assert.deepEqual(J(t.compteurs), { 2026: 1 });
  assert.equal(I.numeroSuivant(t, '2026-12-01', '2026-12-01'), 'INT-2026-002');
  // deux appareils hors ligne ont donné le même n° : le serveur garde celui de l'op, sans refus
  const e = nouveau();
  appliquer(e, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T09:00:00.000Z' }, 'op-app-a');
  appliquer(e, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T08:00:00.000Z' }, 'op-app-b');
  assert.deepEqual(J(e.fiches.map(f => f.numero)), ['INT-2026-001', 'INT-2026-001']);
  // n° absent (ne doit pas arriver : l'interface l'envoie toujours) → repli sur le suivant
  appliquer(e, { operation: 'creerFiche', date: '2026-11-30', creeLe: '2026-11-30T10:00:00.000Z' }, 'op-app-c');
  assert.equal(e.fiches[0].numero, 'INT-2026-002');
  // renumérotation : n° de l'op, compteur gravé ; repli sur l'année de l'ancien n°
  appliquer(e, { operation: 'renumeroterFiche', id: e.fiches[1].id, numero: 'INT-2026-003' });
  assert.equal(e.fiches[1].numero, 'INT-2026-003');
  assert.equal(e.compteurs['2026'], 3);
  const g = I.vide('A', 'prj-x');
  appliquer(g, { operation: 'creerFiche', date: '2026-03-01', numero: 'INT-2025-009', creeLe: LE }, 'op-g-1');
  assert.equal(I.numeroRenumerotation(g, g.fiches[0], '2026-12-01'), 'INT-2025-010', 'année de l\'ancien n°, pas de la date');
  appliquer(g, { operation: 'modifierFiche', id: g.fiches[0].id, champs: { numero: '' }, avant: { numero: 'INT-2025-009' } });
  assert.equal(I.numeroRenumerotation(g, g.fiches[0], '2026-12-01'), 'INT-2026-001', 'sans n° : année de la date');
});

test('creeLe : heure de l\'appareil gardée telle quelle (pas l\'heure de synchronisation)', () => {
  const d = nouveau();
  appliquer(d, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: '2026-11-30T09:00:00.000Z' });
  assert.equal(d.fiches[0].creeLe, '2026-11-30T09:00:00.000Z');
  assert.equal(d.fiches[0].cree.le, LE, 'la trace d\'écriture garde l\'heure du serveur');
  appliquer(d, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-002', creeLe: 'hier' });
  assert.equal(d.fiches[0].creeLe, LE, 'heure illisible : celle de l\'écriture');
});

test('n° en double : groupes par n° (casse ignorée), du plus ancien au plus récent (creeLe puis id), annonce des nouveaux groupes', () => {
  const d = nouveau();
  appliquer(d, { operation: 'creerFiche', date: '2026-11-30', numero: 'int-2026-002 ', creeLe: '2026-11-30T10:00:00.000Z', titre: 'B' }, 'op-dbl-b');
  appliquer(d, { operation: 'creerFiche', date: '2026-11-29', numero: 'INT-2026-002', creeLe: '2026-11-30T09:00:00.000Z', titre: 'A' }, 'op-dbl-a');
  appliquer(d, { operation: 'creerFiche', date: '2026-11-29', numero: 'INT-2026-003', creeLe: LE, titre: 'C' }, 'op-dbl-c');
  const dbl = I.numerosEnDouble(d.fiches);
  assert.deepEqual(Object.keys(dbl), ['INT-2026-002']);
  assert.deepEqual(J(dbl['INT-2026-002'].fiches.map(f => f.titre)), ['A', 'B']);
  const g = I.doublonDe(d.fiches.find(f => f.titre === 'A'), dbl);
  assert.equal(g.recente.titre, 'B', 'la plus récente est celle à renuméroter');
  assert.equal(I.doublonDe(d.fiches.find(f => f.titre === 'C'), dbl), null);
  // même creeLe : départage par id (le même choix sur tous les appareils)
  const e = nouveau();
  appliquer(e, { operation: 'creerFiche', date: '', numero: 'X', creeLe: LE }, 'op-zz');
  appliquer(e, { operation: 'creerFiche', date: '', numero: 'X', creeLe: LE }, 'op-aa');
  assert.deepEqual(J(I.numerosEnDouble(e.fiches).X.fiches.map(f => f.id)), ['int-aa', 'int-zz']);
  // annonce après relecture : seulement les groupes nouveaux ; un groupe réglé puis revenu est annoncé de nouveau
  const avant = J(d);
  assert.deepEqual(J(I.nouveauxDoublons(avant, d)), []);
  assert.deepEqual(J(I.nouveauxDoublons(null, d)), ['INT-2026-002']);
  const apres = J(d);
  apres.fiches.find(f => f.titre === 'C').numero = 'INT-2026-002';
  assert.deepEqual(J(I.nouveauxDoublons(avant, apres)), ['INT-2026-002'], 'groupe agrandi : annoncé');
  assert.equal(I.texteNouveauxDoublons(['INT-2026-002']), '⚠ Le n° INT-2026-002 est en double après la fusion avec un autre appareil — ouvre la fiche marquée « N° en double » pour la renuméroter.');
  assert.match(I.texteNouveauxDoublons(['A', 'B']), /^⚠ Des n° d’intervention sont en double après la fusion/);
  const regle = J(d); regle.fiches.find(f => f.titre === 'B').numero = 'INT-2026-009';
  assert.deepEqual(J(I.nouveauxDoublons(regle, d)), ['INT-2026-002'], 'réglé puis revenu : annoncé de nouveau');
});

test('modifierFiche : liste blanche, validations, champs interdits', () => {
  const d = avecFiches(), id = d.fiches[0].id;
  appliquer(d, { operation: 'modifierFiche', id, champs: { titre: '  Objet  ', duree: '120', statut: 'a-suivre', heureArrivee: '08:30', etatFinal: 'provisoire', suiteQuand: '2026-12-15', etat: 'Ligne 1\n  ligne 2' }, avant: {} });
  const f = d.fiches[0];
  assert.equal(f.titre, 'Objet');
  assert.equal(f.duree, 120);
  assert.equal(f.statut, 'a-suivre');
  assert.equal(f.etat, 'Ligne 1\n  ligne 2', 'rubrique gardée telle quelle');
  appliquer(d, { operation: 'modifierFiche', id, champs: { duree: '' }, avant: {} });
  assert.equal(d.fiches[0].duree, null);
  const refus = (champs, motif) => assert.throws(() => appliquer(d, { operation: 'modifierFiche', id, champs, avant: {} }), e => e.saisie && motif.test(e.message), JSON.stringify(champs));
  for (const k of ['id', 'photos', 'actionSuivi', 'cree', 'creeLe', 'modifie', '__proto__']) refus({ [k]: 'x' }, /Champ non modifiable/);
  refus({}, /Rien à modifier/);
  refus({ statut: 'encours' }, /Statut invalide/);
  refus({ date: '30/11/2026' }, /Date invalide/);
  refus({ heureFin: '25:00' }, /Heure invalide/);
  refus({ duree: -5 }, /Durée invalide/);
  refus({ duree: 100001 }, /Durée invalide/);
  refus({ etatFinal: 'ok' }, /État final invalide/);
  refus({ titre: 'x'.repeat(201) }, /dépasse 200/);
  refus({ site: 'x'.repeat(121) }, /dépasse 120/);
  refus({ numero: 'x'.repeat(41) }, /dépasse 40/);
  refus({ suiteQuoi: 'x'.repeat(501) }, /dépasse 500/);
  refus({ rex: 'x'.repeat(10001) }, /dépasse 10000/);
  assert.throws(() => appliquer(d, { operation: 'modifierFiche', id: 'int-inconnue', champs: { titre: 'x' } }), /Fiche introuvable/);
  assert.throws(() => appliquer(d, { operation: 'supprimerTout' }), /Opération inconnue/);
  assert.throws(() => I.appliquer(d, { operation: 'creerFiche' }, { par: 'p', le: LE, op: '' }), /Identifiant de modification manquant/);
});

test('fusion par champ : champs disjoints → fusionnable ; même champ changé entre-temps → non ; créations toujours', () => {
  const d = avecFiches(), [f2, f1] = d.fiches;
  const vu = J(d);   // version vue par l'appareil A
  // un collègue modifie l'objectif de la fiche 1 et le titre de la fiche 2
  appliquer(d, { operation: 'modifierFiche', id: f1.id, champs: { objectif: 'Remettre en service' }, avant: { objectif: '' } });
  appliquer(d, { operation: 'modifierFiche', id: f2.id, champs: { titre: 'Vanne V-410 (collègue)' }, avant: { titre: 'Vanne V-410' } });
  const avantDe = (id, k) => vu.fiches.find(f => f.id === id)[k];
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { technique: 'Câble repris' }, avant: { technique: avantDe(f1.id, 'technique') } }), true, 'autre champ de la même fiche');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { objectif: 'Autre' }, avant: { objectif: avantDe(f1.id, 'objectif') } }), false, 'même champ changé des deux côtés');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f2.id, champs: { duree: 30 }, avant: { duree: null } }), true);
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f2.id, champs: { duree: 30 } }), false, 'sans valeur vue : pas de fusion');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: 'int-absente', champs: { titre: 'x' }, avant: { titre: '' } }), false);
  for (const operation of ['creerFiche', 'dupliquerFiche', 'restaurerFiches']) assert.equal(I.fusionnable(d, { operation, id: f1.id }), true, operation);
  for (const operation of ['legenderPhoto', 'retirerPhoto', 'lierAction', 'delierAction', 'supprimerFiche', 'ajouterPhoto']) {
    assert.equal(I.fusionnable(d, { operation, id: f1.id }), true, operation);
    if (operation !== 'supprimerFiche') assert.equal(I.fusionnable(d, { operation, id: 'int-absente' }), false, operation + ' sur une fiche disparue');
  }
  assert.equal(I.fusionnable(d, { operation: 'renumeroterFiche', id: f1.id, numero: 'INT-2026-009', avant: { numero: f1.numero } }), true);
  assert.equal(I.fusionnable(d, { operation: 'renumeroterFiche', id: f1.id, numero: 'INT-2026-009', avant: { numero: 'INT-2026-005' } }), false);
});

test('fusion par champ : la valeur vue est comparée telle que les règles la gardent (texte rogné, durée en nombre)', () => {
  const d = avecFiches(), [f2, f1] = d.fiches;
  // l'appareil a tapé « Thomas  » puis « 0120 » : le serveur a gardé « Thomas » et 120
  appliquer(d, { operation: 'modifierFiche', id: f1.id, champs: { intervenant: 'Thomas  ', duree: '0120' }, avant: { intervenant: '', duree: null } });
  assert.deepEqual([f1.intervenant, f1.duree], ['Thomas', 120]);
  appliquer(d, { operation: 'modifierFiche', id: f2.id, champs: { titre: 'Vanne V-410 (collègue)' }, avant: { titre: 'Vanne V-410' } });   // un autre appareil écrit
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { intervenant: 'Thomas  D' }, avant: { intervenant: 'Thomas  ' } }), true, 'texte court : « Thomas  » vu = « Thomas » gardé');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { duree: '01205' }, avant: { duree: '0120' } }), true, 'durée : « 0120 » vu = 120 gardé');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { intervenant: 'X' }, avant: { intervenant: 'Paul ' } }), false, 'valeur vue vraiment différente : conflit');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { date: '2026-11-30' }, avant: { date: '30/11' } }), false, 'valeur vue invalide : comparée telle quelle');
});

test('fusion par champ : les deux côtés arrivés au même résultat → pas de conflit (v19 apFusion3_ : local égal au serveur)', () => {
  const d = avecFiches(), [f2, f1] = d.fiches;
  // un collègue termine la fiche 1 et supprime la fiche 2
  appliquer(d, { operation: 'modifierFiche', id: f1.id, champs: { statut: 'terminee', objectif: 'Remettre en service' }, avant: { statut: 'en-cours', objectif: '' } });
  appliquer(d, { operation: 'supprimerFiche', id: f2.id });
  // cet appareil, parti de la version d'avant, fait la même chose
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } }), true, 'même valeur des deux côtés');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { objectif: 'Remettre en service', technique: 'Câble repris' }, avant: { objectif: '', technique: '' } }), true, 'même valeur + champ libre');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { objectif: 'Remettre en service', statut: 'a-suivre' }, avant: { objectif: '', statut: 'en-cours' } }), false, 'un champ vraiment contredit suffit');
  assert.equal(I.fusionnable(d, { operation: 'modifierFiche', id: f1.id, champs: { duree: 'abc' }, avant: { duree: 5 } }), false, 'valeur invalide : pas de fusion (le serveur refusera)');
  assert.equal(I.fusionnable(d, { operation: 'renumeroterFiche', id: f1.id, numero: f1.numero, avant: { numero: 'INT-2026-005' } }), true, 'renuméroté au même n°');
  // fiche supprimée des deux côtés : elle disparaît simplement, sans conflit ni « Fiche introuvable »
  assert.equal(I.fusionnable(d, { operation: 'supprimerFiche', id: f2.id }), true);
  const avant = J(d.fiches);
  appliquer(d, { operation: 'supprimerFiche', id: f2.id });
  assert.deepEqual(J(d.fiches), avant, 'déjà supprimée : rien ne change');
});

test('dupliquer (v19 I:915-940), lier, délier', () => {
  const d = avecFiches(), o = d.fiches[1];
  appliquer(d, { operation: 'modifierFiche', id: o.id, avant: {}, champs: { site: 'STEP', projetLigne: 'Ligne 2', etat: 'E', objectif: 'O', technique: 'T', programmation: 'P', intervenant: 'Damien', equipement: 'M12',
    duree: 90, rex: 'R', alerte: 'A', heureAppel: '07:00', heureArrivee: '08:00', heureFin: '09:00', etatFinal: 'service', suiteQuoi: 'Q', suiteQui: 'W', suiteQuand: '2026-12-01', statut: 'terminee' } });
  appliquer(d, { operation: 'lierAction', id: o.id, action: { id: 'act-x-1', description: 'Valider LT-101' } });
  appliquer(d, { operation: 'dupliquerFiche', id: o.id, date: '2026-11-30', numero: 'INT-2026-003', creeLe: '2026-11-30T10:00:00.000Z' }, 'op-copie-01');
  const c = d.fiches[0];
  assert.equal(c.id, 'int-copie-01');
  assert.equal(c.titre, 'Pompe P-301 (copie)');
  assert.equal(c.statut, 'en-cours');
  assert.equal(c.numero, 'INT-2026-003');
  assert.equal(c.date, '2026-11-30');
  for (const k of ['site', 'projetLigne', 'etat', 'objectif', 'technique', 'programmation', 'intervenant', 'equipement']) assert.equal(c[k], o[k], 'gardé : ' + k);
  for (const k of ['rex', 'alerte', 'heureAppel', 'heureArrivee', 'heureFin', 'etatFinal', 'suiteQuoi', 'suiteQui', 'suiteQuand']) assert.equal(c[k], '', 'vidé : ' + k);
  assert.equal(c.duree, null);
  assert.equal(c.actionSuivi, null, 'la copie ne sert aucune action');
  assert.deepEqual(J(c.photos), []);
  const s = nouveau();
  appliquer(s, { operation: 'creerFiche', date: '', numero: 'N', creeLe: LE }, 'op-sans-titre');
  appliquer(s, { operation: 'dupliquerFiche', id: s.fiches[0].id, date: '', numero: 'N2', creeLe: LE }, 'op-sans-titre-2');
  assert.equal(s.fiches[0].titre, '(copie)', 'sans titre : pas d\'espace devant (E5)');
  // une fiche sert au plus une action
  assert.throws(() => appliquer(d, { operation: 'lierAction', id: o.id, action: { id: 'act-y', description: 'autre' } }), /Cette fiche sert déjà une autre action\./);
  appliquer(d, { operation: 'lierAction', id: o.id, action: { id: 'act-x-1', description: 'Valider LT-101 (relu)' } });
  assert.equal(d.fiches[2].actionSuivi.description, 'Valider LT-101 (relu)', 'même action : lien mis à jour');
  appliquer(d, { operation: 'delierAction', id: o.id });
  assert.equal(d.fiches[2].actionSuivi, null, 'délié : null (pas retiré)');
  assert.ok('actionSuivi' in d.fiches[2]);
  appliquer(d, { operation: 'lierAction', id: o.id, action: { id: 'act-y', description: 'x'.repeat(6000) } });
  assert.equal(d.fiches[2].actionSuivi.description.length, 5000);
  assert.throws(() => appliquer(d, { operation: 'creerFiche', date: '', numero: 'Z', actionSuivi: { id: 'a b' } }), /Action du Suivi chantier invalide/);
});

test('photos : ajout (100 au plus, légende 200), légende, retrait ; trouverPhoto', () => {
  const d = avecFiches(), id = d.fiches[0].id;
  appliquer(d, { operation: 'ajouterPhoto', id, legende: 'Vue' }, 'op-photo-01');
  assert.deepEqual(J(d.fiches[0].photos.map(p => [p.id, p.legende, p.fichier])), [['pho-photo-01', 'Vue', null]]);
  assert.equal(I.trouverPhoto(d, 'pho-photo-01').el.id, id);
  appliquer(d, { operation: 'legenderPhoto', id, photo: 'pho-photo-01', legende: 'Après' });
  assert.equal(d.fiches[0].photos[0].legende, 'Après');
  assert.throws(() => appliquer(d, { operation: 'legenderPhoto', id, photo: 'pho-x', legende: 'a' }), /Photo introuvable/);
  assert.throws(() => appliquer(d, { operation: 'legenderPhoto', id, photo: 'pho-photo-01', legende: 'x'.repeat(201) }), /dépasse 200/);
  appliquer(d, { operation: 'retirerPhoto', id, photo: 'pho-photo-01' });
  assert.equal(d.fiches[0].photos.length, 0);
  assert.equal(I.trouverPhoto(d, 'pho-photo-01'), null);
  for (let i = 0; i < 100; i++) appliquer(d, { operation: 'ajouterPhoto', id, legende: '' });
  assert.throws(() => appliquer(d, { operation: 'ajouterPhoto', id, legende: '' }), /100 photos au plus/);
});

test('filtrer (v19 filtrees) : site strict, statut, période (fiche sans date exclue), recherche étendue (E1), tri départagé (E4)', () => {
  const d = nouveau();
  const cree = (champs, creeLe, op) => { appliquer(d, { operation: 'creerFiche', date: champs.date || '', numero: champs.numero || '', creeLe }, op); appliquer(d, { operation: 'modifierFiche', id: d.fiches[0].id, champs, avant: {} }); };
  cree({ date: '2026-11-29', site: 'STEP', titre: 'A', numero: 'INT-2026-001', intervenant: 'Paul Martin' }, '2026-11-29T08:00:00.000Z', 'op-f-a');
  cree({ date: '2026-11-29', site: 'STEP nord', titre: 'B', numero: 'INT-2026-005', statut: 'a-suivre' }, '2026-11-29T09:00:00.000Z', 'op-f-b');
  cree({ date: '2026-07-01', site: 'Usine', titre: 'C', numero: 'INT-2026-002', equipement: 'variateur M12', suiteQui: 'Élec Ouest' }, '2026-07-01T08:00:00.000Z', 'op-f-c');
  cree({ date: '', titre: 'D', numero: 'INT-2026-003', rex: 'Leçon' }, '2026-11-30T08:00:00.000Z', 'op-f-d');
  const titres = (f) => J(I.filtrer(d.fiches, f, '2026-11-30').map(x => x.titre));
  assert.deepEqual(titres({}), ['B', 'A', 'C', 'D'], 'date décroissante, puis la plus récemment créée ; sans date à la fin');
  assert.deepEqual(titres({ site: 'STEP' }), ['A'], 'site : égalité stricte');
  assert.deepEqual(titres({ statut: 'a-suivre' }), ['B']);
  assert.deepEqual(titres({ periode: 30 }), ['B', 'A'], 'fiche sans date exclue dès qu\'une période est choisie');
  assert.deepEqual(titres({ periode: 365 }), ['B', 'A', 'C']);
  assert.deepEqual(titres({ q: 'int-2026-005' }), ['B'], 'n° cherché (E1)');
  assert.deepEqual(titres({ q: 'martin' }), ['A'], 'intervenant cherché (E1)');
  assert.deepEqual(titres({ q: 'M12' }), ['C'], 'équipement cherché (E1)');
  assert.deepEqual(titres({ q: 'élec ouest' }), ['C'], 'suite : par qui (E1)');
  assert.deepEqual(titres({ q: 'leçon' }), ['D'], 'REX cherché');
  assert.deepEqual(titres({ q: 'step nord' }), ['B']);
  assert.deepEqual(J(I.sites(d.fiches)), ['STEP', 'STEP nord', 'Usine']);
  assert.equal(I.siteUnique(d.fiches), '');
  assert.equal(I.siteUnique(d.fiches.filter(f => f.titre === 'A' || f.titre === 'D')), 'STEP', 'les fiches sans site ne comptent pas');
});

test('chiffres, temps passé (par site, par mois), formats, extrait, ce qui manque à la fiche client', () => {
  const f = (o) => Object.assign({ site: '', date: '', duree: null, statut: 'terminee', alerte: '' }, o);
  const l = [f({ site: 'STEP', date: '2026-11-02', duree: 90, statut: 'a-suivre', alerte: 'x' }), f({ site: 'STEP', date: '2026-10-05', duree: 30 }), f({ site: 'Usine', date: '2026-11-20', duree: 240, alerte: '  ' }), f({})];
  assert.deepEqual(J(I.chiffres(l)), { n: 4, minutes: 360, aSuivre: 1, alertes: 1 });
  assert.deepEqual(J(I.tempsParSite(l)), [{ cle: 'Usine', n: 1, minutes: 240 }, { cle: 'STEP', n: 2, minutes: 120 }, { cle: '(sans site)', n: 1, minutes: 0 }]);
  assert.deepEqual(J(I.tempsParMois(l)).map(x => x.cle), ['2026-11', '2026-10', '(sans date)']);
  assert.equal(I.fmtDuree(0), '—');
  assert.equal(I.fmtDuree(45), '45 min');
  assert.equal(I.fmtDuree(120), '2 h');
  assert.equal(I.fmtDuree(125), '2 h 05');
  assert.equal(I.fmtDate('2026-11-30'), '30/11/2026');
  assert.equal(I.fmtDate(''), '');
  assert.equal(I.extrait({ objectif: '', etat: 'Moteur\n  bloqué ' + 'x'.repeat(200) }).slice(0, 13), 'Moteur bloqué');
  assert.equal(I.extrait({ etat: 'x'.repeat(300) }).length, 120);
  assert.deepEqual(J(I.ficheManques({ statut: 'en-cours' })), ['le client / site', 'l’intervenant', 'l’heure d’arrivée', 'l’heure de fin', 'l’état final']);
  assert.deepEqual(J(I.ficheManques({ site: 'S', intervenant: 'I', heureArrivee: '08:00', heureFin: '09:00', etatFinal: 'service', statut: 'a-suivre' })), ['la suite à donner']);
  assert.deepEqual(J(I.ficheManques({ site: 'S', intervenant: 'I', heureArrivee: '08:00', heureFin: '09:00', etatFinal: 'arret', suiteQuoi: 'Relais' })), []);
  assert.equal(I.LIBELLES['a-suivre'], 'À suivre');
  assert.equal(I.ETATS_FINAUX.arret, 'Installation à l’arrêt — intervention à poursuivre');
});

test('noms de fichiers : dépôt (fiche, série, rapport), export téléchargé (seuls les interdits du site remplacés)', () => {
  assert.equal(I.nomPourFichier('  Traitement  eaux / lot:2 '), 'Traitement-eaux--lot2', 'v19 : espaces → « - », puis interdits retirés');
  assert.deepEqual(J(I.nomDepot('fiche', 'TRAITEMENT EAUX', 'INT-2026-002', '2026-11-30')), { nom: 'interventions-fiche-TRAITEMENT-EAUX-INT-2026-002-2026-11-30', serie: 'interventions-fiche-TRAITEMENT-EAUX-INT-2026-002-' });
  assert.equal(I.nomDepot('fiche', 'P', '  ', '2026-11-30').nom, 'interventions-fiche-P-sans-numero-2026-11-30');
  assert.equal(I.nomDepot('fiche', 'P', 'Bon n 12', '2026-11-30').serie, 'interventions-fiche-P-Bon-n-12-');
  assert.deepEqual(J(I.nomDepot('rapport', 'Traitement eaux', '', '2026-11-30')), { nom: 'interventions-rapport-Traitement-eaux-2026-11-30', serie: '' });
  assert.equal(I.nomExport('interventions', 'Évry : nord', '2026-11-30', 'html'), 'interventions-Évry _ nord-2026-11-30.html', 'accents gardés (E13)');
  assert.equal(I.nomExport('rex', '', '2026-11-30', 'md'), 'rex-2026-11-30.md');
});

test('aValider : toutes les fiches liées terminées → l\'action ; ensemble déjà validé ou action fermée → rien', () => {
  const d = avecFiches(), [f2, f1] = d.fiches;
  appliquer(d, { operation: 'lierAction', id: f1.id, action: { id: 'act-1', description: 'A1' } });
  appliquer(d, { operation: 'lierAction', id: f2.id, action: { id: 'act-1', description: 'A1' } });
  const actions = [{ id: 'act-1', type: 'action', statut: 'a-faire' }, { id: 'act-2', type: 'action', statut: 'a-faire' }];
  assert.deepEqual(J(I.aValider(d, actions)), [], 'fiches pas toutes terminées');
  appliquer(d, { operation: 'modifierFiche', id: f1.id, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  assert.deepEqual(J(I.aValider(d, actions)), []);
  appliquer(d, { operation: 'modifierFiche', id: f2.id, champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  const ids = [f1.id, f2.id].sort();
  assert.deepEqual(J(I.aValider(d, actions)), [{ id: 'act-1', fiches: ids, deja: false }]);
  assert.deepEqual(J(I.aValider(d, [{ id: 'act-1', type: 'action', statut: 'a-faire', intervValidees: ids }])), [], 'remise « À faire » après validation : pas reforcée');
  assert.deepEqual(J(I.aValider(d, [{ id: 'act-1', type: 'action', statut: 'a-valider' }])), [{ id: 'act-1', fiches: ids, deja: true }]);
  for (const a of [{ statut: 'termine' }, { statut: 'a-faire', archive: { le: LE } }, { statut: 'termine', type: 'info' }]) assert.deepEqual(J(I.aValider(d, [Object.assign({ id: 'act-1', type: 'action' }, a)])), []);
  assert.deepEqual(I.fichesLibres(d.fiches).length, 0);
  appliquer(d, { operation: 'delierAction', id: f2.id });
  assert.deepEqual(J(I.aValider(d, [{ id: 'act-1', type: 'action', statut: 'a-faire', intervValidees: ids }])), [{ id: 'act-1', fiches: [f1.id], deja: false }], 'délier change l\'ensemble (défaut v19 conservé)');
  assert.deepEqual(J(I.fichesLibres(d.fiches).map(f => f.id)), [f2.id]);
  assert.deepEqual(J(I.fichesDeAction(d.fiches, 'act-1').map(f => f.id)), [f1.id]);
});

test('restaurerFiches : ids connus ignorés ; id, n°, creeLe et lien d\'action conservés ; compteur gravé ; photos non incluses', () => {
  const d = avecFiches();
  const sauvegarde = J(d.fiches);
  const e = nouveau();
  appliquer(e, { operation: 'creerFiche', date: '2026-11-30', numero: 'INT-2026-001', creeLe: LE }, 'op-fiche-0001');   // même id que la 1re fiche
  sauvegarde[0].actionSuivi = { id: 'act-9', description: 'Action' };
  sauvegarde[0].photos = [{ id: 'pho-1', legende: 'x', fichier: 'f1' }];
  sauvegarde[0].numero = 'INT-2026-007';
  appliquer(e, { operation: 'restaurerFiches', fiches: sauvegarde });
  assert.equal(e.fiches.length, 2, 'la fiche déjà présente n\'est pas recopiée');
  const r = e.fiches.find(f => f.id === sauvegarde[0].id);
  assert.equal(r.numero, 'INT-2026-007');
  assert.equal(r.creeLe, sauvegarde[0].creeLe);
  assert.deepEqual(J(r.actionSuivi), { id: 'act-9', description: 'Action' });
  assert.deepEqual(J(r.photos), [], 'les photos suivent par leurs propres envois');
  assert.equal(e.compteurs['2026'], 7);
  // toutes déjà là (même sauvegarde restaurée entre-temps par un autre appareil) : sans effet, sans refus
  const avant = JSON.stringify(e.fiches);
  assert.doesNotThrow(() => appliquer(e, { operation: 'restaurerFiches', fiches: sauvegarde }));
  assert.equal(JSON.stringify(e.fiches), avant, 'rien n\'a changé');
  assert.equal(e.compteurs['2026'], 7);
  assert.equal(I.sansEffet(e, { operation: 'restaurerFiches', fiches: sauvegarde }), true, 'le serveur ne l\'écrira pas');
  assert.equal(I.decrire({ operation: 'restaurerFiches', fiches: sauvegarde }, e), 'Restauration sans effet : fiches déjà là');
  const plus = [...sauvegarde, { id: 'int-en-plus', numero: 'INT-2026-020' }];
  assert.equal(I.sansEffet(e, { operation: 'restaurerFiches', fiches: plus }), false);
  assert.equal(I.decrire({ operation: 'restaurerFiches', fiches: plus }, e), 'Restauration de 1 fiche', 'seules les fiches absentes comptent');
  assert.equal(I.decrire({ operation: 'restaurerFiches', fiches: plus }), 'Restauration de 3 fiches');
  assert.equal(I.sansEffet(e, { operation: 'restaurerFiches', fiches: [] }), false);
  assert.throws(() => appliquer(e, { operation: 'restaurerFiches', fiches: [] }), /Aucune fiche à restaurer/);
  assert.throws(() => appliquer(e, { operation: 'restaurerFiches', fiches: [{ id: 'pas-une-fiche' }] }), /identifiant/);
  assert.throws(() => appliquer(e, { operation: 'restaurerFiches', fiches: [{ id: 'int-neuve', numero: 'N9', statut: 'bof' }] }), /Fiche N9 : Statut invalide/);
});

test('decrire : journal lisible, la fiche nommée par son n°', () => {
  const d = avecFiches(), id = d.fiches[0].id;
  assert.equal(I.decrire({ operation: 'creerFiche', numero: 'INT-2026-003', titre: 'Pompe' }), 'Fiche INT-2026-003 créée : Pompe');
  assert.equal(I.decrire({ operation: 'modifierFiche', id, champs: { objectif: 'x', technique: 'y' } }, d), 'Fiche INT-2026-002 : objectif, technique');
  assert.equal(I.decrire({ operation: 'supprimerFiche', id }, d), 'Fiche INT-2026-002 supprimée');
  assert.equal(I.decrire({ operation: 'inconnue' }), 'Modification');
});

test('revenu : la saisie continue revenue à la valeur vue avant la frappe, contrôlée comme l\'écriture le fera', () => {
  assert.equal(I.revenu('duree', '150', 150), true, 'texte tapé ou nombre : même durée');
  assert.equal(I.revenu('duree', 150, '150'), true);
  assert.equal(I.revenu('duree', '', null), true, 'vide des deux côtés');
  assert.equal(I.revenu('duree', '1505', 150), false);
  assert.equal(I.revenu('duree', '200000', '200000'), false, 'valeur voulue invalide : jamais revenue (le refus suit son cours)');
  assert.equal(I.revenu('titre', 'Pompe  ', 'Pompe'), true, 'texte court rogné');
  assert.equal(I.revenu('titre', 'Pompe', 'Pompes'), false);
  assert.equal(I.revenu('inconnu', 'a', 'a'), false, 'champ non modifiable : pas de décision ici');
});

test('T6 : ligne d\'une fiche liée sous l\'action (v19 intCarteHtml_) et fiches « À suivre » du Cockpit', () => {
  assert.equal(I.ligneSuivi({ numero: 'INT-2026-004', date: '2026-11-28', statut: 'terminee' }), '📋 INT-2026-004 · 28/11/2026 · Terminée');
  assert.equal(I.ligneSuivi({ numero: '', date: '', statut: 'en-cours' }), '📋 sans n° · En cours', 'sans n°, date omise si vide');
  assert.equal(I.ligneSuivi({ numero: 'X', date: 'mardi', statut: 'a-suivre' }), '📋 X · mardi · À suivre', 'date pas au format AAAA-MM-JJ : telle quelle');
  const d = avecFiches(), [f2, f1] = d.fiches;
  assert.deepEqual(J(I.fichesASuivre(d.fiches)), []);
  appliquer(d, { operation: 'modifierFiche', id: f1.id, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } });
  appliquer(d, { operation: 'modifierFiche', id: f2.id, champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } });
  assert.deepEqual(J(I.fichesASuivre(d.fiches).map(f => f.titre)), ['Vanne V-410', 'Pompe P-301'], 'ordre du document (v19 synMesurerInterv_)');
});

test('T7 : photo reprise d\'une sauvegarde — son identifiant d\'origine est gardé (photoPresente la reconnaît), un identifiant invalide est ignoré', () => {
  const d = avecFiches(), id = d.fiches[0].id;
  appliquer(d, { operation: 'ajouterPhoto', id, legende: 'Vue', origine: 'pho-ancienne-01' }, 'op-reprise-01');
  appliquer(d, { operation: 'ajouterPhoto', id, legende: '', origine: '<pas un id>' }, 'op-reprise-02');
  const [p1, p2] = d.fiches[0].photos;
  assert.equal(p1.id, 'pho-reprise-01', 'l\'id de la photo dérive toujours de l\'op');
  assert.equal(p1.origine, 'pho-ancienne-01');
  assert.equal('origine' in p2, false);
  assert.equal(I.photoPresente(d.fiches[0], 'pho-ancienne-01'), true, 'reprise : reconnue par son origine');
  assert.equal(I.photoPresente(d.fiches[0], 'pho-reprise-01'), true, 'même identifiant');
  assert.equal(I.photoPresente(d.fiches[0], 'pho-autre'), false);
  assert.equal(I.photoPresente(d.fiches[1], 'pho-ancienne-01'), false, 'une autre fiche ne la porte pas');
});

test('T7 : une photo reprise dont la fiche porte déjà l\'origine (ou l\'id d\'origine) n\'est pas ajoutée une seconde fois (deux appareils, même sauvegarde)', () => {
  const d = avecFiches(), id = d.fiches[0].id;
  appliquer(d, { operation: 'ajouterPhoto', id, legende: 'Vue', origine: 'pho-ancienne-01' }, 'op-reprise-a1');
  const avant = J(d);
  appliquer(d, { operation: 'ajouterPhoto', id, legende: 'Vue', origine: 'pho-ancienne-01' }, 'op-reprise-b1');
  assert.deepEqual(J(d), avant, 'seconde reprise de la même origine : fiche inchangée');
  appliquer(d, { operation: 'ajouterPhoto', id, legende: '', origine: 'pho-reprise-a1' }, 'op-reprise-b2');
  assert.deepEqual(J(d), avant, 'origine = id d\'une photo de la fiche : déjà là');
  appliquer(d, { operation: 'ajouterPhoto', id: d.fiches[1].id, legende: '', origine: 'pho-ancienne-01' }, 'op-reprise-b3');
  assert.equal(d.fiches[1].photos.length, 1, 'une autre fiche la reçoit');
});

test('Ma journée C6 : derniereActivite — document, fiches (création, modification), photos ; \'\' pour null ou un document vide', () => {
  assert.equal(I.derniereActivite(null), '');
  assert.equal(I.derniereActivite(nouveau()), '');
  const d = nouveau();
  d.modifie = { par: 'x', le: '2026-11-01T08:00:00.000Z' };
  d.fiches = [
    { id: 'int-1', cree: { par: 'x', le: '2026-11-02T08:00:00.000Z' }, modifie: { par: 'x', le: '2026-11-03T08:00:00.000Z' }, photos: [] },
    { id: 'int-2', cree: { par: 'x', le: '2026-10-02T08:00:00.000Z' }, modifie: { par: 'x', le: '2026-10-03T08:00:00.000Z' }, photos: [{ id: 'p', le: '2026-11-05T08:00:00.000Z' }] }
  ];
  assert.equal(I.derniereActivite(d), '2026-11-05T08:00:00.000Z', 'photo la plus récente');
  d.fiches[1].photos = [];
  assert.equal(I.derniereActivite(d), '2026-11-03T08:00:00.000Z', 'modification de fiche');
  d.modifie.le = '2026-11-20T08:00:00.000Z';
  assert.equal(I.derniereActivite(d), '2026-11-20T08:00:00.000Z', 'écriture du document (suppression d\'une fiche…)');
  const e = avecFiches();
  assert.equal(I.derniereActivite(e), LE, 'écrite par appliquer : l\'heure de l\'écriture');
});
