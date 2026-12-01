// Règles des Essais (partage/essais.js) : le même code tourne dans le navigateur et sur le serveur (feuille de 6 h).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../partage/essais.js', import.meta.url), 'utf8');
const charger = () => { const c = {}; vm.createContext(c); vm.runInContext(SOURCE, c); return c.ESSAIS_; };
const E = charger();
const J = o => JSON.parse(JSON.stringify(o));
const LE = '2026-12-01T08:00:00.000Z';
let n = 0;
const appliquer = (doc, x, op = 'op-t' + (++n) + '-' + Math.random().toString(36).slice(2, 8), par = 'tech@x.fr', le = LE) => E.appliquer(doc, x, { par, le, op });
const nouveau = () => E.vide('24-117', 'prj-traitement');
/** Document avec une campagne (cmp-c1) et trois points (pt-p1, pt-p2, pt-p3). */
function avecPoints() {
  const d = nouveau();
  appliquer(d, { operation: 'creerCampagne', nom: 'FAT armoire', creeLe: '2026-11-30T09:00:00.000Z' }, 'op-c1');
  for (const k of [1, 2, 3]) appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1', titre: 'Point ' + k }, 'op-p' + k);
  return d;
}
const camp = d => d.campagnes[0];
const refus = (f, re) => assert.throws(f, e => e.saisie === true && (!re || re.test(e.message)), String(re));
const crit = (o) => ({ type: 'mesurable', forme: 'egal', cible: '', cible2: '', tolerance: '', modeTolerance: 'abs', unite: '', mesure: '', statutManuel: 'auto', ...o });
const essai = (o = {}) => ({ nom: 'Essai', criteres: [], avis: '', date: '', ...o });
const ok = () => essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' })] });
const nok = () => essai({ criteres: [crit({ type: 'binaire', mesure: 'nok' })] });
const prepare = () => essai({ criteres: [crit({ cible: '50' })] });
const reserve = () => essai({ avis: 'reserve', motif: 'à lever' });

test('ids dérivés de l\'op, identiques dans deux contextes (navigateur, serveur) ; campagne aux défauts v19, ajoutée en fin', () => {
  const a = nouveau(), b = nouveau(), E2 = charger();
  const x = { operation: 'creerCampagne', nom: '  FAT  ', creeLe: '2026-11-30T09:00:00.000Z' };
  E.appliquer(a, x, { par: 'p', le: LE, op: 'op-abc-123' });
  E2.appliquer(b, J(x), { par: 'p', le: LE, op: 'op-abc-123' });
  assert.deepEqual(J(a), J(b));
  const c = a.campagnes[0];
  assert.equal(c.id, 'cmp-abc-123');
  assert.equal(c.nom, 'FAT');
  assert.deepEqual([c.positionConclusion, c.libelleProtocole, c.revision, c.revisionDate, c.visas, c.intercalaires, c.releve], ['fin', 'Protocole', '', '', true, true, null]);
  for (const k of ['client', 'machine', 'site', 'auteur', 'introduction', 'references', 'conclusion', 'visaObjet', 'visaClient', 'visaIntegrateur']) assert.equal(c[k], '', k);
  assert.deepEqual(J([c.points, c.actions, c.revisions, c.imports]), [[], [], [], {}]);
  assert.equal(c.creeLe, '2026-11-30T09:00:00.000Z');
  assert.deepEqual(J(c.cree), { par: 'p', le: LE });
  appliquer(a, { operation: 'creerCampagne', nom: '' }, 'op-deux');
  assert.deepEqual(J(a.campagnes.map(x => x.nom)), ['FAT', 'Nouvelle campagne'], 'vide → « Nouvelle campagne », en fin (ordre de création, A15)');
  assert.equal(a.campagnes[1].creeLe, LE, 'sans creeLe : heure de l\'écriture');
  assert.equal(a.format, 'autopilot2-essais');
  refus(() => appliquer(a, { operation: 'importerCampagnes', campagnes: [] }), /Opération inconnue/);
  refus(() => E.appliquer(a, { operation: 'creerCampagne' }, { par: 'p', le: LE, op: '' }), /Identifiant/);
});

test('point : réf. P + (max + 1) sur 3 chiffres, calculée à l\'application, trou jamais repris, P010 après P009 ; défauts v19', () => {
  const d = avecPoints();
  const p = camp(d).points[0];
  assert.deepEqual([p.id, p.ref, p.titre, p.statut, p.categorie, p.contexte, p.conclusion], ['pt-p1', 'P001', 'Point 1', 'auto', '', '', '']);
  assert.deepEqual(J(p.etude), { objectif: '', hypotheses: '', protocole: '', materiel: '', conclusion: '', photos: [] });
  assert.deepEqual(J(p.essais), []);
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1' }, 'op-p4');
  assert.equal(camp(d).points[3].titre, 'Nouveau point', 'sans titre : « Nouveau point »');
  appliquer(d, { operation: 'supprimerPoint', id: 'pt-p2' });
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1' }, 'op-p5');
  assert.deepEqual(J(camp(d).points.map(x => x.ref)), ['P001', 'P003', 'P004', 'P005'], 'le trou P002 n\'est jamais repris');
  appliquer(d, { operation: 'supprimerPoint', id: 'pt-p5' });
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1' }, 'op-p6');
  assert.equal(camp(d).points.at(-1).ref, 'P005', 'max + 1 (le dernier supprimé est repris, comme la v19)');
  const c = { points: [{ ref: 'P009' }, { ref: 'x' }, {}] };
  assert.equal(E.refSuivante(c), 'P010');
  assert.equal(E.refSuivante({ points: [] }), 'P001');
  assert.equal(E.refSuivante({ points: [{ ref: 'P999' }] }), 'P1000');
  // deux appareils hors ligne : la règle calcule sur le document où l'op s'applique (jamais deux P004)
  const s = avecPoints();
  appliquer(s, { operation: 'creerPoint', campagne: 'cmp-c1' }, 'op-appareilA');
  appliquer(s, { operation: 'creerPoint', campagne: 'cmp-c1' }, 'op-appareilB');
  assert.deepEqual(J(camp(s).points.slice(-2).map(x => x.ref)), ['P004', 'P005']);
  refus(() => appliquer(d, { operation: 'creerPoint', campagne: 'cmp-absente' }), /Campagne introuvable/);
  refus(() => appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1', titre: 'x'.repeat(201) }), /dépasse 200/);
});

test('modifier : liste blanche par type d\'élément (préfixe de l\'id), contrôles, champs interdits, statut d\'action et termineLe', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1', date: '2026-12-01' }, 'op-e1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k1');
  appliquer(d, { operation: 'creerAction', campagne: 'cmp-c1', description: 'Reprendre le câblage' }, 'op-a1');
  appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { client: ' Veolia ', visas: false, positionConclusion: 'debut', libelleProtocole: 'Procédure', introduction: '  texte\nlong  ' } });
  const c = camp(d);
  assert.deepEqual([c.client, c.visas, c.positionConclusion, c.libelleProtocole, c.introduction], ['Veolia', false, 'debut', 'Procédure', '  texte\nlong  ']);
  appliquer(d, { operation: 'modifier', id: 'pt-p1', champs: { titre: 'Sécurité porte', statut: 'observation', 'etude.objectif': 'Vérifier' } });
  assert.deepEqual([c.points[0].titre, c.points[0].statut, c.points[0].etude.objectif], ['Sécurité porte', 'observation', 'Vérifier']);
  appliquer(d, { operation: 'modifier', id: 'ess-e1', champs: { operateur: 'Damien', avis: 'reserve', motif: 'Câble à reprendre' } });
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { forme: 'max', cible: '≤ 2', unite: 's', mesure: '2,6' } });
  const v = c.points[0].essais[0];
  assert.deepEqual([v.operateur, v.avis, v.motif, v.criteres[0].cible, v.criteres[0].mesure], ['Damien', 'reserve', 'Câble à reprendre', '≤ 2', '2,6']);
  appliquer(d, { operation: 'modifier', id: 'act-a1', champs: { statut: 'fait', responsable: 'Paul', echeance: '2026-12-10' } }, 'op-fait', 'p', '2026-12-02T10:00:00.000Z');
  assert.equal(c.actions[0].termineLe, '2026-12-02T10:00:00.000Z', '« fait » pose termineLe (v19 completedAt)');
  appliquer(d, { operation: 'modifier', id: 'act-a1', champs: { statut: 'a-faire' } });
  assert.equal(c.actions[0].termineLe, null, '« à faire » l\'efface');
  // refus
  for (const [id, champs, re] of [
    ['pt-p1', { statut: 'wip' }, /Statut du point invalide/],
    ['act-a1', { statut: 'ok' }, /Statut d’action invalide/],
    ['cmp-c1', { positionConclusion: 'milieu' }, /Position/],
    ['cmp-c1', { libelleProtocole: 'Méthode' }, /Libellé/],
    ['cmp-c1', { visas: 'oui' }, /oui ou non/],
    ['ess-e1', { date: '01/12/2026' }, /Date invalide/],
    ['ess-e1', { avis: 'ok' }, /Avis invalide/],
    ['cri-k1', { forme: 'environ' }, /Forme/],
    ['cri-k1', { type: 'texte' }, /Type de critère/],
    ['cri-k1', { modeTolerance: 'pct' }, /Mode de tolérance/],
    ['cri-k1', { cible: '1'.repeat(61) }, /dépasse 60/],
    ['cmp-c1', { introduction: 'x'.repeat(20001) }, /dépasse 20000/],
    ['pt-p1', { contexte: 'x'.repeat(10001) }, /dépasse 10000/],
    ['pt-p1', {}, /Rien à modifier/]
  ]) refus(() => appliquer(d, { operation: 'modifier', id, champs }), re);
  for (const [id, k] of [['cmp-c1', 'id'], ['cmp-c1', 'points'], ['cmp-c1', 'revision'], ['cmp-c1', 'revisionDate'], ['cmp-c1', 'revisions'], ['cmp-c1', 'imports'], ['pt-p1', 'ref'], ['pt-p1', 'ebRef'], ['pt-p1', 'essais'], ['pt-p1', 'etude.photos'], ['ess-e1', 'criteres'], ['ess-e1', 'photos'], ['cri-k1', 'statutManuel'], ['act-a1', 'notes'], ['act-a1', 'termineLe']]) {
    refus(() => appliquer(d, { operation: 'modifier', id, champs: { [k]: 'x' } }), /Champ non modifiable/);
  }
  refus(() => appliquer(d, { operation: 'modifier', id: 'pt-absent', champs: { titre: 'x' } }), /introuvable/);
  refus(() => appliquer(d, { operation: 'modifier', id: 'zz-p1', champs: { titre: 'x' } }), /introuvable/);
  // critère binaire : mesure ok, nok ou vide ; un changement de type garde la mesure (v19 updateCriterion)
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { type: 'binaire' } });
  assert.equal(v.criteres[0].mesure, '2,6', 'mesure gardée au changement de type');
  refus(() => appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: '3' } }), /OK\/NOK/);
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: 'nok' } });
  refus(() => appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { type: 'binaire', mesure: '12' } }), /OK\/NOK/);
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { type: 'mesurable', mesure: '12' } });
  assert.equal(v.criteres[0].mesure, '12');
});

test('relevé (brouillon dans la campagne) : recopié champ par champ, vide ≠ 0, profils P0 à P4, refus nommant le repère', () => {
  const d = avecPoints();
  const l = { idx: 1, repere: ' XV-101 ', sortie: 'Q1.0', am: 'I2.0', ad: '', profil: 'P2', code: 0, libelle: '', gravite: '', detail: null, ton: null, toff: 120, flags: 64, cause: '', action: '', alertes: '', pirate: 'x' };
  appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [l, { repere: 'XV-102' }], maj: '2026-12-01T08:00:00.000Z' } } });
  const r = camp(d).releve;
  assert.deepEqual(J(r.lignes[0]), { idx: 1, repere: 'XV-101', sortie: 'Q1.0', am: 'I2.0', ad: '', profil: 'P2', code: 0, libelle: '', gravite: '', detail: null, ton: null, toff: 120, flags: 64, cause: '', action: '', alertes: '' });
  assert.deepEqual([r.lignes[1].idx, r.lignes[1].profil, r.lignes[1].ton, r.lignes[1].flags], [2, 'P1', null, 0], 'défauts v19 ebsNouvelle_, t_ON non mesuré : null');
  refus(() => appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [{ repere: 'A' }, { profil: 'P7' }] } } }), /repère 2 : profil invalide/);
  refus(() => appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [{ ton: -1 }] } } }), /t_ON invalide/);
  refus(() => appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [{ code: 2.5 }] } } }), /code invalide/);
  refus(() => appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: new Array(2001).fill({}) } } }), /2000 repères/);
  refus(() => appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: 'x' } }), /Relevé invalide/);
  appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: null } });
  assert.equal(camp(d).releve, null);
});

test('dupliquerPoint (A2) : en fin, réf. suivante, « (copie) », Brouillon, ebRef retiré, avis et motif gardés, mesures et photos d\'essai remises, photos de l\'étude partagées par fichier', () => {
  const d = avecPoints();
  const o = camp(d).points[0];
  Object.assign(o, { categorie: 'Sécurité', contexte: 'Porte', conclusion: 'RAS', statut: 'ok', creeLe: '2026-11-01T00:00:00.000Z', ebRef: { s: 'lot', i: 'IO1', r: 'XV' } });
  Object.assign(o.etude, { objectif: 'Obj', protocole: 'a\nb', photos: [
    { id: 'pho-a', legende: 'vue', fichier: 'drv-a', par: 'p', le: LE },
    { id: 'pho-b', legende: 'pas envoyée', fichier: null, par: 'p', le: LE },
    { id: 'pho-c', legende: 'autre', fichier: 'drv-c', par: 'p', le: LE }] });
  o.essais = [{ id: 'ess-x', nom: 'Essai 1', objectif: 'O', conditions: 'C', observations: 'vu', operateur: 'Damien', date: '2026-11-30', avis: 'reserve', motif: 'à lever',
    photos: [{ id: 'pho-v', legende: '', fichier: 'drv-v' }], criteres: [crit({ id: 'cri-x', cible: '50', unite: 'V', mesure: '49', statutManuel: 'ok', description: 'Tension' })], cree: { par: 'p', le: LE }, modifie: { par: 'p', le: LE } }];
  appliquer(d, { operation: 'dupliquerPoint', id: 'pt-p1' }, 'op-dup', 'tech@x.fr', '2026-12-02T10:00:00.000Z');
  const ps = camp(d).points, c = ps.at(-1);
  assert.equal(ps.length, 4);
  assert.equal(ps[0].id, 'pt-p1', 'l\'original reste en tête, la copie va en fin');
  assert.deepEqual([c.id, c.ref, c.titre, c.statut, c.ebRef], ['pt-dup', 'P004', 'Point 1 (copie)', 'draft', undefined]);
  assert.deepEqual([c.categorie, c.contexte, c.conclusion, c.etude.objectif, c.etude.protocole, c.creeLe], ['Sécurité', 'Porte', 'RAS', 'Obj', 'a\nb', '2026-11-01T00:00:00.000Z'], 'gardés, creeLe d\'origine (copie JSON v19)');
  assert.deepEqual(J(c.etude.photos.map(p => [p.legende, p.fichier, p.origine])), [['vue', 'drv-a', 'pho-a'], ['autre', 'drv-c', 'pho-c']], 'photos envoyées partagées par fichier, la non envoyée laissée');
  assert.ok(c.etude.photos.every(p => /^pho-dup-\d+$/.test(p.id) && p.id !== 'pho-a'), 'nouveaux ids dérivés de l\'op');
  const v = c.essais[0];
  assert.ok(/^ess-dup-\d+$/.test(v.id) && /^cri-dup-\d+$/.test(v.criteres[0].id));
  assert.deepEqual([v.nom, v.objectif, v.conditions, v.avis, v.motif], ['Essai 1', 'O', 'C', 'reserve', 'à lever'], 'avis et motif gardés (A2)');
  assert.deepEqual([v.operateur, v.date, v.observations, J(v.photos)], ['', '', '', []]);
  assert.deepEqual([v.criteres[0].mesure, v.criteres[0].statutManuel, v.criteres[0].cible, v.criteres[0].description], ['', 'auto', '50', 'Tension']);
  assert.deepEqual(J(v.modifie), { par: 'tech@x.fr', le: '2026-12-02T10:00:00.000Z' });
  assert.equal(o.essais[0].criteres[0].mesure, '49', 'l\'original n\'est pas touché');
  // x.photos : seules les photos vues envoyées par l'appareil (le toast reste vrai)
  appliquer(d, { operation: 'dupliquerPoint', id: 'pt-p1', photos: ['pho-c'] }, 'op-dup2');
  assert.deepEqual(J(camp(d).points.at(-1).etude.photos.map(p => p.origine)), ['pho-c']);
  const sans = avecPoints();
  camp(sans).points[1].titre = '';
  appliquer(sans, { operation: 'dupliquerPoint', id: 'pt-p2' }, 'op-dup3');
  assert.equal(camp(sans).points.at(-1).titre, '(copie)');
  refus(() => appliquer(d, { operation: 'dupliquerPoint', id: 'pt-absent' }), /Point introuvable/);
});

test('deplacerPoint (v19 reorderPoints) : posé juste avant la cible, vers le haut comme vers le bas ; jamais en dernier ; cible absente : rien', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1', titre: 'Point 4' }, 'op-p4');
  const refs = () => camp(d).points.map(p => p.ref).join(' ');
  appliquer(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-p1' });
  assert.equal(refs(), 'P004 P001 P002 P003', 'vers le haut');
  appliquer(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-p3' });
  assert.equal(refs(), 'P001 P002 P004 P003', 'vers le bas : juste avant la cible, jamais après');
  assert.equal(E.sansEffet(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-p3' }), true, 'déjà à sa place');
  assert.equal(E.sansEffet(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-p1' }), false);
  assert.equal(E.sansEffet(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-absent' }), true);
  appliquer(d, { operation: 'deplacerPoint', id: 'pt-p4', avant: 'pt-absent' });
  appliquer(d, { operation: 'deplacerPoint', id: 'pt-absent', avant: 'pt-p1' });
  assert.equal(refs(), 'P001 P002 P004 P003', 'point ou cible absent : rien, sans refus (v19)');
});

test('creerEssai : « Essai N », date du jour local portée par l\'op ; verdict rapide ✓ ✗ (critère binaire « Verdict rapide ») et ⚠ (motif obligatoire)', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1', date: '2026-12-01' }, 'op-e1');
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1', date: '2026-12-01', verdict: 'ok' }, 'op-e2');
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1', date: '2026-12-01', verdict: 'reserve', motif: ' Câble à reprendre ' }, 'op-e3');
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e4');
  const vs = camp(d).points[0].essais;
  assert.deepEqual(J(vs.map(v => [v.id, v.nom, v.date])), [['ess-e1', 'Essai 1', '2026-12-01'], ['ess-e2', 'Essai 2', '2026-12-01'], ['ess-e3', 'Essai 3', '2026-12-01'], ['ess-e4', 'Essai 4', '']]);
  assert.deepEqual(J(vs[0]), { id: 'ess-e1', nom: 'Essai 1', objectif: '', conditions: '', criteres: [], observations: '', photos: [], operateur: '', date: '2026-12-01', avis: '', motif: '', cree: { par: 'tech@x.fr', le: LE }, modifie: { par: 'tech@x.fr', le: LE } });
  assert.deepEqual(J(vs[1].criteres), [{ id: 'cri-e2-2', type: 'binaire', description: 'Verdict rapide', forme: 'egal', cible: '', cible2: '', tolerance: '', modeTolerance: 'abs', unite: '', mesure: 'ok', statutManuel: 'auto' }]);
  assert.deepEqual(J([vs[2].avis, vs[2].motif, vs[2].criteres.length]), ['reserve', 'Câble à reprendre', 0]);
  refus(() => appliquer(d, { operation: 'creerEssai', point: 'pt-p1', verdict: 'reserve', motif: '  ' }), /^Le motif est obligatoire\.$/);
  refus(() => appliquer(d, { operation: 'creerEssai', point: 'pt-p1', verdict: 'peut-être' }), /Verdict invalide/);
  refus(() => appliquer(d, { operation: 'creerEssai', point: 'pt-p1', date: '1/12' }), /Date invalide/);
  refus(() => appliquer(d, { operation: 'creerEssai', point: 'pt-absent' }), /Point introuvable/);
  // Annuler du toast : supprimerEssai de l'id dérivé de l'op de pose
  appliquer(d, { operation: 'supprimerEssai', id: 'ess-e2' });
    assert.deepEqual(J(camp(d).points[0].essais.map(v => v.id)), ['ess-e1', 'ess-e3', 'ess-e4']);
});

test('suppressions : déjà supprimé des deux côtés → rien, sans refus, et sansEffet (servi sans écrire) ; critères, actions, notes', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k2');
  assert.deepEqual(J(camp(d).points[0].essais[0].criteres[0]), { id: 'cri-k1', type: 'mesurable', description: '', forme: 'egal', cible: '', cible2: '', tolerance: '', modeTolerance: 'abs', unite: '', mesure: '', statutManuel: 'auto' }, 'critère par défaut v19');
  appliquer(d, { operation: 'supprimerCritere', id: 'cri-k1' });
  assert.deepEqual(J(camp(d).points[0].essais[0].criteres.map(c => c.id)), ['cri-k2']);
  appliquer(d, { operation: 'creerAction', campagne: 'cmp-c1', description: 'Reprendre', creeLe: '2026-11-30T10:00:00.000Z' }, 'op-a1');
  const act = camp(d).actions[0];
  assert.deepEqual(J(act), { id: 'act-a1', description: 'Reprendre', responsable: '', echeance: '', statut: 'a-faire', notes: [], creeLe: '2026-11-30T10:00:00.000Z', termineLe: null });
  refus(() => appliquer(d, { operation: 'creerAction', campagne: 'cmp-c1', description: '  ' }), /Description de l’action manquante/);
  appliquer(d, { operation: 'ajouterNote', action: 'act-a1', texte: '  appelé le client ' }, 'op-n1');
  assert.deepEqual(J([act.notes[0].id, act.notes[0].texte]), ['nte-n1', 'appelé le client']);
  refus(() => appliquer(d, { operation: 'ajouterNote', action: 'act-a1', texte: ' ' }), /Note vide/);
  refus(() => appliquer(d, { operation: 'ajouterNote', action: 'act-absente', texte: 'x' }), /Action introuvable/);
  assert.equal(E.sansEffet(d, { operation: 'supprimerNote', action: 'act-a1', note: 'nte-n1' }), false);
  appliquer(d, { operation: 'supprimerNote', action: 'act-a1', note: 'nte-n1' });
  assert.equal(act.notes.length, 0);
  assert.equal(E.sansEffet(d, { operation: 'supprimerNote', action: 'act-a1', note: 'nte-n1' }), true);
  for (const [op, id] of [['supprimerCritere', 'cri-k2'], ['supprimerEssai', 'ess-e1'], ['supprimerAction', 'act-a1'], ['supprimerPoint', 'pt-p1'], ['supprimerCampagne', 'cmp-c1']]) {
    assert.equal(E.sansEffet(d, { operation: op, id }), false, op + ' : présent');
    appliquer(d, { operation: op, id });
    assert.equal(E.sansEffet(d, { operation: op, id }), true, op + ' : déjà supprimé');
    appliquer(d, { operation: op, id });   // sans refus
  }
  assert.deepEqual(J(d.campagnes), []);
  assert.equal(E.sansEffet(d, { operation: 'supprimerPoint', id: 'cmp-x' }), true, 'id d\'un autre type : rien à supprimer');
  assert.equal(E.sansEffet(d, { operation: 'modifier', id: 'x', champs: {} }), false);
});

test('supprimerPoint / supprimerAction d\'une fiche importée (ebRef) : noté dans les imports de la campagne (v19 ebOublier_)', () => {
  const d = avecPoints();
  const c = camp(d);
  c.points[0].ebRef = { s: 'lot-1', i: 'IO-17', r: 'XV-101', h: { 'p.title': 'h-titre' } };
  c.actions = [{ id: 'act-z', description: 'x', notes: [], ebRef: { s: 'lot-1', i: '', r: 'XV-102', h: 'h-action' } }];
  appliquer(d, { operation: 'supprimerPoint', id: 'pt-p1' });
  appliquer(d, { operation: 'supprimerAction', id: 'act-z' });
  assert.deepEqual(J(c.imports), { 'lot-1': { exporte: '', fichier: '', sup: { 'p:XV-101': ['IO-17', 'h-titre'], 'a:XV-102': ['', 'h-action'] } } });
  appliquer(d, { operation: 'supprimerPoint', id: 'pt-p2' });
  assert.deepEqual(Object.keys(c.imports), ['lot-1'], 'point sans ebRef : rien de noté');
});

test('R14 : toute op qui touche un essai ou ses critères pose modifie { par, le } sur l\'essai (et son point) ; campagne pour ses champs et son plan', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k1');
  const v = () => camp(d).points[0].essais[0], p = () => camp(d).points[0];
  const ici = (le, x) => appliquer(d, x, 'op-' + le.slice(11, 13) + 'h-' + Math.random().toString(36).slice(2, 7), 'collegue@x.fr', le);
  ici('2026-12-02T09:00:00.000Z', { operation: 'modifier', id: 'cri-k1', champs: { mesure: '12' } });
  assert.deepEqual(J([v().modifie, p().modifie]), [{ par: 'collegue@x.fr', le: '2026-12-02T09:00:00.000Z' }, { par: 'collegue@x.fr', le: '2026-12-02T09:00:00.000Z' }]);
  ici('2026-12-02T10:00:00.000Z', { operation: 'creerCritere', essai: 'ess-e1' });
  assert.equal(v().modifie.le, '2026-12-02T10:00:00.000Z');
  ici('2026-12-02T11:00:00.000Z', { operation: 'supprimerCritere', id: 'cri-k1' });
  assert.equal(v().modifie.le, '2026-12-02T11:00:00.000Z');
  ici('2026-12-02T12:00:00.000Z', { operation: 'modifier', id: 'ess-e1', champs: { observations: 'ok' } });
  assert.equal(v().modifie.le, '2026-12-02T12:00:00.000Z');
  v().photos = [{ id: 'pho-1', legende: '', fichier: 'f' }];
  ici('2026-12-02T13:00:00.000Z', { operation: 'legenderPhoto', id: 'ess-e1', photo: 'pho-1', legende: 'Vue' });
  assert.equal(v().modifie.le, '2026-12-02T13:00:00.000Z');
  ici('2026-12-02T14:00:00.000Z', { operation: 'modifier', id: 'cmp-c1', champs: { site: 'Lyon' } });
  assert.equal(camp(d).modifie.le, '2026-12-02T14:00:00.000Z');
  assert.equal(v().modifie.le, '2026-12-02T13:00:00.000Z', 'une écriture de la campagne ne touche pas l\'essai');
  assert.equal(E.derniereActivite(d), '2026-12-02T14:00:00.000Z');
});

test('photos : étude d\'un point ou essai ; origine déjà là → rien ; 100 au plus ; légende, retrait ; trouverPhoto et elementPhotos', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e1');
  appliquer(d, { operation: 'ajouterPhoto', id: 'pt-p1', legende: ' Plaque ' }, 'op-ph1');
  appliquer(d, { operation: 'ajouterPhoto', id: 'ess-e1', legende: '', origine: 'pho-sauve' }, 'op-ph2');
  appliquer(d, { operation: 'ajouterPhoto', id: 'ess-e1', legende: 'doublon', origine: 'pho-sauve' }, 'op-ph3');
  const p = camp(d).points[0];
  assert.deepEqual(J(p.etude.photos), [{ id: 'pho-ph1', legende: 'Plaque', fichier: null, par: 'tech@x.fr', le: LE }]);
  assert.deepEqual(J(p.essais[0].photos.map(x => [x.id, x.origine])), [['pho-ph2', 'pho-sauve']], 'même origine : pas ajoutée deux fois');
  assert.equal(E.trouverPhoto(d, 'pho-ph1').el, p.etude);
  assert.equal(E.trouverPhoto(d, 'pho-ph2').essai.id, 'ess-e1');
  assert.equal(E.trouverPhoto(d, 'pho-x'), null);
  assert.equal(E.elementPhotos(d, 'pt-p1'), p.etude);
  assert.equal(E.elementPhotos(d, 'ess-e1'), p.essais[0]);
  assert.equal(E.elementPhotos(d, 'cmp-c1'), null);
  assert.deepEqual(J(E.photosDe(d, 'cmp-c1')), ['pho-ph1', 'pho-ph2']);
  assert.deepEqual(J(E.photosDe(d, 'ess-e1')), ['pho-ph2']);
  appliquer(d, { operation: 'legenderPhoto', id: 'pt-p1', photo: 'pho-ph1', legende: 'Après' });
  assert.equal(p.etude.photos[0].legende, 'Après');
  refus(() => appliquer(d, { operation: 'legenderPhoto', id: 'pt-p1', photo: 'pho-ph2', legende: 'x' }), /Photo introuvable/);
  refus(() => appliquer(d, { operation: 'ajouterPhoto', id: 'cmp-c1', legende: '' }), /Point ou essai introuvable/);
  refus(() => appliquer(d, { operation: 'ajouterPhoto', id: 'pt-p1', legende: 'x'.repeat(201) }), /dépasse 200/);
  appliquer(d, { operation: 'retirerPhoto', id: 'pt-p1', photo: 'pho-ph1' });
  assert.equal(p.etude.photos.length, 0);
  p.etude.photos = new Array(100).fill(0).map((x, i) => ({ id: 'pho-' + i }));
  refus(() => appliquer(d, { operation: 'ajouterPhoto', id: 'pt-p1', legende: '' }), /100 photos au plus/);
});

test('reviser : jamais renumérotée, révision la plus avancée gardée, trace de chaque diffusion, doublon marqué ; revSuivante et ordre', () => {
  assert.deepEqual(['', 'A', 'Y', 'Z', 'AZ', 'ZZ'].map(E.revSuivante), ['A', 'B', 'Z', 'AA', 'BA', 'AAA']);
  assert.ok(E.comparerRev('Z', 'AA') < 0 && E.comparerRev('', 'A') < 0 && E.comparerRev('B', 'A') > 0 && E.comparerRev('C', 'C') === 0);
  const d = avecPoints();
  appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: '', a: 'A', date: '2026-12-01' }, 'op-rev-a');
  const c = camp(d);
  assert.deepEqual([c.revision, c.revisionDate], ['A', '2026-12-01']);
  assert.deepEqual(J(c.revisions), [{ de: '', a: 'A', date: '2026-12-01', par: 'tech@x.fr', le: LE, op: 'op-rev-a' }]);
  // deux diffusions concurrentes (hors ligne) : la seconde s'applique quand même, doublon noté
  appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: 'A', a: 'B', date: '2026-12-02' }, 'op-rev-b1');
  appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: 'A', a: 'B', date: '2026-12-03' }, 'op-rev-b2', 'collegue@x.fr');
  assert.deepEqual([c.revision, c.revisionDate], ['B', '2026-12-03']);
  assert.deepEqual(J(c.revisions.map(r => [r.a, r.par, !!r.doublon])), [['A', 'tech@x.fr', false], ['B', 'tech@x.fr', false], ['B', 'collegue@x.fr', true]]);
  // une diffusion en retard (A → B arrivée après C) : la révision reste la plus avancée
  appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: 'B', a: 'C', date: '2026-12-04' });
  appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: 'A', a: 'b', date: '2026-12-05' });
  assert.deepEqual([c.revision, c.revisionDate], ['C', '2026-12-04']);
  assert.equal(c.revisions.at(-1).a, 'B', 'lettres en capitales, jamais renumérotée');
  refus(() => appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: '', a: '', date: '2026-12-01' }), /Révision diffusée invalide/);
  refus(() => appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: '1', a: 'B', date: '2026-12-01' }), /Révision d’origine invalide/);
  refus(() => appliquer(d, { operation: 'reviser', campagne: 'cmp-c1', de: '', a: 'B' }), /Date de la révision manquante/);
  refus(() => appliquer(d, { operation: 'reviser', campagne: 'cmp-x', de: '', a: 'B', date: '2026-12-01' }), /Campagne introuvable/);
  assert.match(E.decrire({ operation: 'reviser', campagne: 'cmp-c1', de: 'A', a: 'B' }, d), /^Dossier diffusé en révision B \(après A\) : « FAT armoire » — révision déjà diffusée$/);
  // E6, ajout X9 : les révisions diffusées plus d'une fois, avec la date et l'auteur de chaque diffusion (la boîte 📚 le dit)
  assert.deepEqual(J(E.revisionsEnDouble(c)), [{ a: 'B', traces: [{ date: '2026-12-02', par: 'tech@x.fr' }, { date: '2026-12-03', par: 'collegue@x.fr' }, { date: '2026-12-05', par: 'tech@x.fr' }] }]);
  assert.deepEqual(J(E.revisionsEnDouble({ revisions: [{ a: 'A' }, { a: 'B' }] })), [], 'aucune révision en double');
  assert.deepEqual(J(E.revisionsEnDouble({})), []);
});

test('nomDepot (E6, v19 nomDossierDepot_ E:6000) : nom et révision IMPRIMÉS (R3), blancs → -, 40 caractères, rev A sans révision (A12), jour donné', () => {
  assert.equal(E.nomDepot('  FAT armoire  TE-01 ', 'B', '2026-12-01'), 'essais-FAT-armoire-TE-01-revB-2026-12-01');
  assert.equal(E.nomDepot('FAT', '', '2026-12-01'), 'essais-FAT-revA-2026-12-01');
  assert.equal(E.nomDepot('', 'C', '2026-12-01'), 'essais-campagne-revC-2026-12-01');
  assert.equal(E.nomDepot('y'.repeat(45), 'C', '2026-12-01'), 'essais-' + 'y'.repeat(40) + '-revC-2026-12-01');
  assert.equal(E.nomDossier({ nom: 'FAT', revision: 'D' }, '2026-12-02'), E.nomDepot('FAT', 'D', '2026-12-02'), 'nomDossier : le même nom');
});

test('apNum_ (R:5614) : tablette française, unité facultative, illisible plutôt que lu à moitié', () => {
  const cas = [['47,9', 47.9], ['1 250,5', 1250.5], ['1 250,5', 1250.5], ['1 250,5', 1250.5], ['1.250,5', 1250.5], ['0.5', 0.5], ['.5', 0.5], ['-3,2', -3.2], ['+4', 4],
    ['230 V', 230], ['12,5 m3/h', 12.5], ['20 °C', 20], ['5 %', 5], ['3 µs', 3], ['10 Ω', 10], ['2e3', 2000], ['50mA', 50], ['1,5 m²', 1.5]];
  for (const [v, r] of cas) assert.equal(E.num(v), r, v);
  for (const v of ['2 à 3', '1/2', '< 2', 'env. 50', '', 'abc', 'V 230', '2,5,3', null, undefined, '≤ 2']) assert.ok(Number.isNaN(E.num(v)), String(v));
  assert.equal(E.num(42), 42);
  assert.equal(E.nonNumerique(' 12 V '), false);
  assert.equal(E.nonNumerique('< 2'), true);
  assert.equal(E.nonNumerique('  '), false, 'vide : pas « non numérique »');
});

test('formes et attendus libres (R:5637), verdict (eps 1e-9, en attente), bornes lisibles (R:5680), attendu illisible', () => {
  const v = (o) => E.verdict(crit(o));
  // forme égal ± tolérance
  assert.equal(v({ cible: '50', tolerance: '2', mesure: '52' }), 'ok');
  assert.equal(v({ cible: '50', tolerance: '± 2', mesure: '52,1' }), 'nok', '« ± » retiré de la tolérance');
  assert.equal(v({ cible: '50', tolerance: '10', modeTolerance: 'rel', mesure: '55' }), 'ok', 'rel = % de |cible|');
  assert.equal(v({ cible: '50', tolerance: '10', modeTolerance: 'rel', mesure: '55,1' }), 'nok');
  assert.equal(v({ cible: '50', tolerance: '', mesure: '50' }), 'ok', 'tolérance vide : égalité stricte');
  assert.equal(v({ cible: '50', tolerance: '0', mesure: '50,0001' }), 'nok');
  assert.equal(v({ cible: '0,3', tolerance: '0,1', mesure: '0,4' }), 'ok', 'eps 1e-9 : 0,3 + 0,1 accepté');
  // attendus libres dans la forme égal
  for (const [cible, mesure, r] of [['≤ 2', '2', 'ok'], ['<= 2', '2,5', 'nok'], ['=< 2', '2', 'ok'], ['< 2', '2', 'nok'], ['< 2', '1,9', 'ok'],
    ['≥ 50', '60', 'ok'], ['>= 50', '50', 'ok'], ['=> 50', '49', 'nok'], ['> 50', '50', 'nok'], ['> 50', '50,1', 'ok'],
    ['[2 ; 4]', '3', 'ok'], ['[2 ; 4]', '4,5', 'nok'], ['2 à 4', '2', 'ok'], ['4 à 2', '3', 'ok'], ['2..4', '4', 'ok'], ['2..4', '1', 'nok']]) {
    assert.equal(v({ cible, mesure }), r, cible + ' / ' + mesure);
  }
  // formes explicites
  assert.equal(v({ forme: 'min', cible: '50', mesure: '50' }), 'ok');
  assert.equal(v({ forme: 'max', cible: '2', mesure: '2,6' }), 'nok');
  assert.equal(v({ forme: 'plage', cible: '4', cible2: '2', mesure: '3' }), 'ok', 'plage = min et max des deux bornes');
  assert.equal(v({ forme: 'plage', cible: '2', cible2: '', mesure: '3' }), 'pending');
  // en attente : mesure ou attendu illisible
  assert.equal(v({ cible: '50', mesure: '' }), 'pending');
  assert.equal(v({ cible: '50', mesure: '< 2' }), 'pending');
  assert.equal(v({ cible: 'env. 50', mesure: '50' }), 'pending');
  assert.equal(v({ forme: 'min', cible: '', mesure: '3' }), 'pending');
  // bornes
  const b = (o) => E.bornes(crit(o));
  assert.equal(b({ cible: '50', tolerance: '2,5', unite: 'm³/h' }), '[47,5 ; 52,5] m³/h');
  assert.equal(b({ cible: '≥ 50', unite: 'm³/h' }), '≥ 50 m³/h');
  assert.equal(b({ cible: '> 50' }), '> 50');
  assert.equal(b({ cible: '≤ 2', unite: 's' }), '≤ 2 s');
  assert.equal(b({ cible: '< 2' }), '< 2');
  assert.equal(b({ cible: '50', unite: 'V' }), '= 50 V');
  assert.equal(b({ forme: 'plage', cible: '2', cible2: '4', unite: 'bar' }), '[2 ; 4] bar');
  assert.equal(b({ cible: '1/3', tolerance: '' }), '', 'illisible : vide');
  assert.equal(b({ type: 'binaire', cible: '50' }), '', 'binaire : vide');
  assert.equal(b({ cible: '0,1', tolerance: '0,0000004' }), '[0,1 ; 0,1]', 'arrondi à 6 décimales');
  assert.equal(E.fmtNum(1250), '1250');
  assert.equal(E.fmtNum(-3.25), '-3,25');
  assert.equal(E.fmtNum(1 / 3), '0,333333');
  assert.equal(E.fmtNum(NaN), '?');
  // attendu illisible ≠ vide ou plage pas finie
  assert.equal(E.attenduIllisible(crit({ cible: '' })), false);
  assert.equal(E.attenduIllisible(crit({ forme: 'plage', cible: '2', cible2: '' })), false);
  assert.equal(E.attenduIllisible(crit({ cible: 'env. 50' })), true);
  assert.equal(E.attenduIllisible(crit({ forme: 'min', cible: 'x' })), true);
  assert.equal(E.attenduIllisible(crit({ type: 'binaire', cible: 'x' })), false);
  assert.equal(E.attenduIllisible(crit({ cible: '≤ 2' })), false);
});

test('statut d\'un critère, d\'un essai, libellés (« ⚠ attendu non numérique », « ⚠ mesure non numérique »), résumé, attendu en clair', () => {
  assert.equal(E.statutCritere(crit({ type: 'binaire', mesure: 'ok' })), 'ok');
  assert.equal(E.statutCritere(crit({ type: 'binaire', mesure: '' })), 'pending');
  assert.equal(E.statutCritere(crit({ type: 'binaire', mesure: '12' })), 'pending');
  assert.equal(E.statutCritere(crit({ cible: '50', mesure: '10', statutManuel: 'ok' })), 'ok', 'statut manuel prime (lu, jamais écrit : A3)');
  assert.equal(E.statutEssai(essai({ avis: 'reserve', criteres: [crit({ type: 'binaire', mesure: 'nok' })] })), 'reserve');
  assert.equal(E.statutEssai(essai()), 'pending');
  assert.equal(E.statutEssai(essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' }), crit({ cible: '5', mesure: '6' })] })), 'nok');
  assert.equal(E.statutEssai(essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' }), crit({ cible: '5', mesure: '' })] })), 'pending');
  assert.equal(E.statutEssai(essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' }), crit({ cible: '5', mesure: '5' })] })), 'ok');
  assert.equal(E.libelleCritere(crit({ cible: 'env. 5', mesure: '5' })), '⚠ attendu non numérique');
  assert.equal(E.libelleCritere(crit({ cible: '5', mesure: '< 2' })), '⚠ mesure non numérique');
  assert.equal(E.libelleCritere(crit({ cible: '5', mesure: '5' })), 'Validé');
  assert.equal(E.libelleCritere(crit({ cible: '5', mesure: '' })), 'En attente');
  assert.equal(E.libelleCritere(crit({ type: 'binaire', mesure: 'nok' })), 'Rejeté');
  assert.equal(E.libelleCritere(crit({ cible: 'x', mesure: '5', statutManuel: 'ok' })), 'Validé', 'statut manuel : pas d\'anomalie dite');
  assert.deepEqual(['draft', 'todo', 'wip', 'ok', 'nok', 'reserve', 'observation', 'pending', 'auto'].map(E.libelle), ['Brouillon', 'À tester', 'En cours', 'Validé', 'Rejeté', 'Sous réserve', 'Observation', 'En attente', 'auto']);
  const r = E.resumeEssai(essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' }), crit({ cible: '5', mesure: '6' }), crit({ cible: '5' })] }));
  assert.deepEqual(J(r), { ok: 1, nok: 1, attente: 1, texte: '1 OK · 1 NOK · 1 en attente' });
  assert.equal(E.resumeEssai(essai({ criteres: [crit({ type: 'binaire', mesure: 'ok' })] })).texte, '1 OK · 0 NOK');
  const t = (o) => E.attenduTexte(crit(o));
  assert.deepEqual([t({ type: 'binaire' }), t({ forme: 'min', cible: '50', unite: 'm³/h' }), t({ forme: 'max', cible: '2', unite: 's' }), t({ forme: 'max' }), t({ forme: 'plage', cible: '2', cible2: '4', unite: 'bar' }),
    t({ cible: '' }), t({ cible: '50', unite: 'V' }), t({ cible: '50', tolerance: '± 2', unite: 'V' }), t({ cible: '50', tolerance: '5', modeTolerance: 'rel', unite: 'V' }), t({ cible: '50', tolerance: '0' })],
  ['OK', 'minimum 50 m³/h', 'maximum 2 s', 'maximum ?', 'de 2 à 4 bar', '—', '50 V', '50 ± 2 V', '50 V ± 5 %', '50']);
  assert.deepEqual(J(E.OPTIONS_STATUT.map(o => o.v)), ['draft', 'todo', 'auto', 'ok', 'nok', 'observation', 'reserve'], 'ordre du select v19');
});

test('statut d\'un point, règle prudente (synPointExplique_) : forcé, aucun essai, règle d\'avant sans date, dernier daté, rejets après ou sans date, préparés, compte', () => {
  const s = (statut, essais) => J(E.statutPoint({ statut, essais }));
  assert.deepEqual(s('observation', [ok()]), { statut: 'observation', motif: 'force', compte: [0] });
  assert.deepEqual(s('auto', []), { statut: 'todo', motif: '', compte: [] });
  assert.deepEqual(s('auto', [essai()]).statut, 'todo', 'essai vide');
  // aucun essai daté non vide : la règle d'avant
  assert.equal(s('auto', [ok(), nok()]).statut, 'nok');
  assert.equal(s('auto', [ok(), reserve()]).statut, 'reserve');
  assert.equal(s('auto', [ok(), ok()]).statut, 'ok');
  assert.equal(s('auto', [ok(), prepare()]).statut, 'wip');
  assert.equal(s('auto', [prepare()]).statut, 'todo');
  // dernier essai daté
  const d = (e, j) => ({ ...e, date: j });
  assert.deepEqual(s('auto', [d(nok(), '2026-11-30'), d(ok(), '2026-12-01')]), { statut: 'ok', motif: 'dernier', compte: [1] }, 'un ✓ daté après un rejet : validé');
  assert.deepEqual(s('auto', [d(ok(), '2026-12-01'), d(nok(), '2026-11-30')]), { statut: 'ok', motif: 'dernier', compte: [0] }, 'le plus récent, pas le dernier du tableau');
  assert.deepEqual(s('auto', [d(ok(), '2026-11-30'), d(nok(), '2026-12-01')]), { statut: 'nok', motif: 'dernier', compte: [1] });
  assert.deepEqual(s('auto', [d(ok(), '2026-12-01'), nok()]), { statut: 'nok', motif: 'rejet-apres', compte: [0, 1] }, 'rejet non daté placé après');
  assert.deepEqual(s('auto', [nok(), d(ok(), '2026-12-01')]), { statut: 'nok', motif: 'rejet-sans-date', compte: [0, 1] }, 'rejet non daté placé avant');
  assert.deepEqual(s('auto', [ok(), d(ok(), '2026-12-01')]), { statut: 'ok', motif: 'dernier', compte: [1] }, 'essai non daté placé avant, non rejeté : dépassé');
  assert.deepEqual(s('auto', [d(ok(), '2026-12-01'), reserve()]), { statut: 'reserve', motif: 'dernier', compte: [0, 1] });
  assert.deepEqual(s('auto', [d(ok(), '2026-12-01'), prepare(), prepare()]), { statut: 'wip', motif: 'prepares', n: 2, compte: [0, 1, 2] });
  assert.deepEqual(s('auto', [prepare(), d(prepare(), '2026-12-01')]), { statut: 'todo', motif: 'prepares', n: 2, compte: [0, 1] }, 'seulement préparé : À tester');
  assert.deepEqual(s('auto', [d(reserve(), '2026-12-01')]), { statut: 'reserve', motif: 'dernier', compte: [0] });
  // deux essais datés du même jour : l'ordre de la liste décide (cas connu, gardé tel quel)
  assert.equal(s('auto', [d(ok(), '2026-12-01'), d(nok(), '2026-12-01')]).statut, 'nok');
  assert.equal(s('auto', [d(nok(), '2026-12-01'), d(ok(), '2026-12-01')]).statut, 'ok');
  assert.equal(E.dateEssai('2026-13-01'), '', 'mois impossible : non daté');
  assert.equal(E.dateEssai(' 2026-12-01T10:00 '), '2026-12-01');
});

test('notes du verdict rapide (pcNoteTexte_ E:5348) : les quatre textes v19, vide quand le statut rejoint le verdict posé', () => {
  const d = (e, j) => ({ ...e, date: j });
  assert.equal(E.noteVerdict({ statut: 'nok', essais: [d(ok(), '2026-12-01')] }, 'ok'), 'Statut forcé : passe le Statut du point sur Auto pour que l’essai compte');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [d(ok(), '2026-12-01'), nok()] }, 'ok'), 'Rejeté : un essai saisi après est rejeté');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [nok(), d(ok(), '2026-12-01')] }, 'ok'), 'Rejeté : un essai rejeté n’a pas de date (date cet essai rejeté ou supprime-le : le dernier essai daté décide alors)');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [prepare(), d(ok(), '2026-12-01')] }, 'ok'), 'En cours · il reste 1 essai préparé à faire');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [prepare(), prepare(), d(ok(), '2026-12-01')] }, 'ok'), 'En cours · il reste 2 essais préparés à faire');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [d(ok(), '2026-12-01')] }, 'ok'), '');
  assert.equal(E.noteVerdict({ statut: 'auto', essais: [d(reserve(), '2026-12-01')] }, 'reserve'), '');
});

test('tableau de bord : progression (en cours = wip + todo + draft), compteurs des puces, filtre, catégories de toutes les campagnes', () => {
  const c = { points: [{ statut: 'ok' }, { statut: 'nok' }, { statut: 'draft' }, { statut: 'auto', essais: [] }, { statut: 'auto', essais: [{ ...ok(), date: '2026-12-01' }, prepare()] }, { statut: 'reserve' }, { statut: 'observation' }] };
  assert.deepEqual(J(E.progression(c)), { ok: 1, nok: 1, wip: 1, todo: 1, draft: 1, reserve: 1, observation: 1, total: 7, enCours: 3 });
  assert.deepEqual(J(E.compteFiltres(c)), { all: 7, draft: 1, todo: 1, wip: 1, ok: 1, nok: 1, observation: 1, reserve: 1 });
  assert.deepEqual(J(E.FILTRES.map(f => f.libelle)), ['Tous', 'Brouillons', 'À tester', 'En cours', 'Validés', 'Rejetés', 'Observations', 'Sous réserve']);
  assert.equal(E.filtrer(c.points, 'all').length, 7);
  assert.deepEqual(J(E.filtrer(c.points, 'wip').map(p => c.points.indexOf(p))), [4]);
  assert.deepEqual(J(E.progression({ points: [] })), { ok: 0, nok: 0, wip: 0, todo: 0, draft: 0, reserve: 0, observation: 0, total: 0, enCours: 0 });
  const doc = { campagnes: [{ points: [{ categorie: 'Sécurité' }, { categorie: '' }] }, { points: [{ categorie: 'Électrique' }, { categorie: 'Sécurité' }, { categorie: 'Analogique' }] }] };
  assert.deepEqual(J(E.categories(doc)), ['Analogique', 'Sécurité', 'Électrique'], 'tri v19 (sort par défaut)');
});

test('fusion par champ (R1) : deux critères du même essai → fusionnable ; même champ changé → conflit ; parent supprimé → conflit ; suppressions des deux côtés → acceptées', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k2');
  // un collègue mesure le critère 1 ; nous mesurons le critère 2 (vu vide)
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: '12' }, avant: { mesure: '' } });
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k2', champs: { mesure: '7' }, avant: { mesure: '' } }), true, 'deux critères du même essai');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: '13' }, avant: { mesure: '' } }), false, 'même mesure à deux valeurs : conflit');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: ' 12 ' }, avant: { mesure: '' } }), true, 'déjà la valeur voulue : rien ne diffère');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k1', champs: { unite: 'V' }, avant: { unite: '' } }), true, 'autre champ du même critère');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cmp-c1', champs: { site: 'Lyon' }, avant: { site: '' } }), true);
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'pt-p1', champs: { 'etude.objectif': 'x' }, avant: { 'etude.objectif': '' } }), true);
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k1', champs: { mesure: '13' } }), false, 'sans valeur vue');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k1', champs: {}, avant: {} }), false);
  // relevé : champ objet comparé par JSON
  const rel = { lignes: [{ repere: 'XV-1' }], maj: '' };
  appliquer(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: rel } });
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [] } }, avant: { releve: rel } }), true, 'relevé inchangé depuis la vue');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cmp-c1', champs: { releve: { lignes: [] } }, avant: { releve: null } }), false, 'relevé changé ailleurs');
  // créations : le parent doit exister
  assert.equal(E.fusionnable(d, { operation: 'creerCampagne' }), true);
  assert.equal(E.fusionnable(d, { operation: 'creerPoint', campagne: 'cmp-c1' }), true);
  assert.equal(E.fusionnable(d, { operation: 'creerEssai', point: 'pt-p2', verdict: 'ok' }), true, 'verdict rapide sur un point existant');
  assert.equal(E.fusionnable(d, { operation: 'creerCritere', essai: 'ess-e1' }), true);
  assert.equal(E.fusionnable(d, { operation: 'reviser', campagne: 'cmp-c1', a: 'A' }), true);
  appliquer(d, { operation: 'supprimerPoint', id: 'pt-p1' });
  assert.equal(E.fusionnable(d, { operation: 'creerCritere', essai: 'ess-e1' }), false, 'essai supprimé avec son point : conflit');
  assert.equal(E.fusionnable(d, { operation: 'modifier', id: 'cri-k2', champs: { mesure: '7' }, avant: { mesure: '' } }), false, 'élément supprimé : conflit');
  assert.equal(E.fusionnable(d, { operation: 'creerEssai', point: 'pt-p1' }), false);
  assert.equal(E.fusionnable(d, { operation: 'dupliquerPoint', id: 'pt-p1' }), false);
  assert.equal(E.fusionnable(d, { operation: 'creerPoint', campagne: 'cmp-x' }), false);
  assert.equal(E.fusionnable(d, { operation: 'creerPoint', campagne: 'pt-p2' }), false, 'parent d\'un autre type');
  assert.equal(E.fusionnable(d, { operation: 'ajouterPhoto', id: 'pt-p1' }), false);
  assert.equal(E.fusionnable(d, { operation: 'ajouterPhoto', id: 'pt-p2' }), true);
  assert.equal(E.fusionnable(d, { operation: 'deplacerPoint', id: 'pt-p2', avant: 'pt-p3' }), true);
  for (const op of ['supprimerPoint', 'supprimerEssai', 'supprimerCritere', 'supprimerCampagne', 'supprimerAction', 'supprimerNote']) assert.equal(E.fusionnable(d, { operation: op, id: 'pt-p1' }), true, op + ' des deux côtés');
  assert.equal(E.fusionnable(d, { operation: 'inconnue' }), false);
  assert.equal(E.fusionnable(d, null), false);
});

test('revenu (saisie fondue revenue au départ) : lu par le type de l\'élément de l\'op (4ᵉ argument)', () => {
  assert.equal(E.revenu('titre', ' Pompe ', 'Pompe', { id: 'pt-p1' }), true);
  assert.equal(E.revenu('titre', 'Pompes', 'Pompe', { id: 'pt-p1' }), false);
  assert.equal(E.revenu('statut', 'fait', 'fait', { id: 'act-a1' }), true, 'statut d\'une action');
  assert.equal(E.revenu('statut', 'fait', 'fait', { id: 'pt-p1' }), false, 'même nom de champ, contrôle du point : « fait » invalide');
  assert.equal(E.revenu('description', 'x', 'x', { id: 'cri-k1' }), true);
  assert.equal(E.revenu('mesure', '12', '12', { id: 'cri-k1' }), true);
  assert.equal(E.revenu('mesure', '12', '12'), false, 'sans op : type inconnu');
  assert.equal(E.revenu('releve', { lignes: [] }, { lignes: [], maj: '' }, { id: 'cmp-c1' }), true, 'objet comparé par JSON');
  assert.equal(E.revenu('inconnu', 'a', 'a', { id: 'pt-p1' }), false);
});

test('journal : descriptions lisibles, élément nommé sur la version d\'avant l\'op', () => {
  const d = avecPoints();
  appliquer(d, { operation: 'creerEssai', point: 'pt-p1' }, 'op-e1');
  appliquer(d, { operation: 'creerCritere', essai: 'ess-e1' }, 'op-k1');
  appliquer(d, { operation: 'modifier', id: 'cri-k1', champs: { description: 'Tension' } });
  appliquer(d, { operation: 'creerAction', campagne: 'cmp-c1', description: 'Reprendre' }, 'op-a1');
  const t = (x) => E.decrire(x, d);
  assert.equal(t({ operation: 'creerCampagne', nom: 'SAT' }), 'Campagne « SAT » créée');
  assert.equal(t({ operation: 'creerCampagne' }), 'Campagne « Nouvelle campagne » créée');
  assert.equal(t({ operation: 'creerPoint', campagne: 'cmp-c1', titre: 'Porte' }), 'Point ajouté à la campagne « FAT armoire » : Porte');
  assert.equal(t({ operation: 'modifier', id: 'pt-p1', champs: { titre: 'x', 'etude.objectif': 'y' } }), 'Point P001 : titre, etude.objectif');
  assert.equal(t({ operation: 'modifier', id: 'cri-k1', champs: { mesure: '3' } }), 'Critère « Tension » (Essai 1 de P001) : mesure');
  assert.equal(t({ operation: 'modifier', id: 'ess-e1', champs: { avis: 'reserve' } }), 'Essai 1 de P001 : avis');
  assert.equal(t({ operation: 'modifier', id: 'act-a1', champs: { statut: 'fait' } }), 'Action « Reprendre » : statut');
  assert.equal(t({ operation: 'creerEssai', point: 'pt-p2', verdict: 'ok' }), 'Essai ajouté au point P002 : ✓');
  assert.equal(t({ operation: 'creerEssai', point: 'pt-p2', verdict: 'reserve', motif: 'x' }), 'Essai ajouté au point P002 : ⚠ sous réserve');
  assert.equal(t({ operation: 'deplacerPoint', id: 'pt-p3', avant: 'pt-p1' }), 'Point P003 déplacé avant le point P001');
  assert.equal(t({ operation: 'supprimerPoint', id: 'pt-p9' }), 'Point déjà supprimé');
  assert.equal(t({ operation: 'supprimerEssai', id: 'ess-e1' }), 'Essai 1 de P001 supprimé');
  assert.equal(t({ operation: 'ajouterPhoto', id: 'pt-p1', legende: 'Plaque' }), 'Photo ajoutée à l’étude du point P001 : Plaque');
  assert.equal(t({ operation: 'ajouterPhoto', id: 'ess-e1', legende: '' }), 'Photo ajoutée à Essai 1 de P001');
  assert.equal(t({ operation: 'ajouterNote', action: 'act-a1', texte: 'appelé' }), 'Note sur l’action « Reprendre » : appelé');
  assert.equal(t({ operation: 'dupliquerPoint', id: 'pt-p2' }), 'Point P002 dupliqué');
  assert.equal(E.decrire({ operation: 'creerEssai', point: 'pt-p2' }), 'Essai ajouté', 'sans document');
  assert.equal(E.decrire({ operation: 'autre' }), 'Modification');
});

test('hors du module : mesurer (illisible ≠ vide), lignes « Sous réserve » de Ma journée (rang 5, jamais un rejeté), dernière activité', () => {
  const d = avecPoints();
  const ps = camp(d).points;
  ps[0].statut = 'nok';
  ps[1].essais = [{ ...reserve(), date: '2026-12-01' }];
  ps[1].titre = 'Arrêt d\'urgence';
  ps[2].statut = 'reserve';
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1', titre: 'Obs' }, 'op-p4');
  camp(d).points[3].statut = 'observation';
  appliquer(d, { operation: 'creerPoint', campagne: 'cmp-c1', titre: 'Brouillon' }, 'op-p5');
  camp(d).points[4].statut = 'draft';
  const m = E.mesurer(d);
  assert.deepEqual(J({ ...m, reprendre: undefined }), { campagnes: 1, points: 5, ok: 0, nok: 1, reserve: 2, atester: 1, encours: 0 }, 'observation non comptée');
  assert.deepEqual(J(m.reprendre.map(x => [x.ref, x.statut, x.campagne])), [['P001', 'nok', 'FAT armoire'], ['P002', 'reserve', 'FAT armoire'], ['P003', 'reserve', 'FAT armoire']]);
  assert.deepEqual(J(E.mesurer(null, 'pas lu à temps')), { erreur: 'pas lu à temps' });
  assert.deepEqual(J(E.mesurer(null)), { erreur: 'lecture impossible' });
  assert.deepEqual(J(E.mesurer(nouveau())), { campagnes: 0, points: 0, ok: 0, nok: 0, reserve: 0, atester: 0, encours: 0, reprendre: [] }, 'jamais créé : vide, pas illisible');
  const l = E.lignesJournee(d);
  assert.deepEqual(J(l), [
    { type: 'essai', etiquette: 'Sous réserve', quoi: 'P002 Arrêt d\'urgence', qui: '', quand: 'FAT armoire', rang: 5, ordre: 0, campagne: 'cmp-c1', point: 'pt-p2' },
    { type: 'essai', etiquette: 'Sous réserve', quoi: 'P003 Point 3', qui: '', quand: 'FAT armoire', rang: 5, ordre: 0, campagne: 'cmp-c1', point: 'pt-p3' }
  ], 'statut effectif (calculé ou forcé), jamais le rejeté (L1-AT-96)');
  assert.deepEqual(J(E.lignesJournee(null)), []);
  // dernière activité : document, campagnes, points, essais, photos
  const a = nouveau();
  assert.equal(E.derniereActivite(null), '');
  assert.equal(E.derniereActivite(a), '');
  appliquer(a, { operation: 'creerCampagne' }, 'op-c', 'p', '2026-11-01T00:00:00.000Z');
  appliquer(a, { operation: 'creerPoint', campagne: 'cmp-c' }, 'op-p', 'p', '2026-11-02T00:00:00.000Z');
  assert.equal(E.derniereActivite(a), '2026-11-02T00:00:00.000Z');
  camp(a).points[0].etude.photos.push({ id: 'pho-x', le: '2026-11-05T00:00:00.000Z' });
  assert.equal(E.derniereActivite(a), '2026-11-05T00:00:00.000Z');
  appliquer(a, { operation: 'creerEssai', point: 'pt-p' }, 'op-e', 'p', '2026-11-06T00:00:00.000Z');
  assert.equal(E.derniereActivite(a), '2026-11-06T00:00:00.000Z');
  a.modifie = { le: '2026-11-07T00:00:00.000Z' };
  assert.equal(E.derniereActivite(a), '2026-11-07T00:00:00.000Z');
});

test('jours (R13) : jour de Paris d\'un instant (heure d\'hiver, d\'été, changements d\'heure), jour local de l\'appareil', () => {
  assert.equal(E.jourParis('2026-12-01T22:59:59.000Z'), '2026-12-01', 'hiver : UTC+1');
  assert.equal(E.jourParis('2026-12-01T23:00:00.000Z'), '2026-12-02');
  assert.equal(E.jourParis('2026-07-14T21:59:00.000Z'), '2026-07-14', 'été : UTC+2');
  assert.equal(E.jourParis('2026-07-14T22:00:00.000Z'), '2026-07-15');
  // passage à l'heure d'été : dimanche 29 mars 2026, 1 h UTC ; retour : dimanche 25 octobre 2026, 1 h UTC
  assert.equal(E.jourParis('2026-03-29T00:59:00.000Z'), '2026-03-29');
  assert.equal(E.jourParis('2026-03-28T22:59:00.000Z'), '2026-03-28', 'veille du passage, encore UTC+1');
  assert.equal(E.jourParis('2026-03-28T23:00:00.000Z'), '2026-03-29');
  assert.equal(E.jourParis('2026-10-24T21:59:00.000Z'), '2026-10-24', 'veille du retour, encore UTC+2');
  assert.equal(E.jourParis('2026-10-24T22:00:00.000Z'), '2026-10-25');
  assert.equal(E.jourParis('2026-10-25T22:59:00.000Z'), '2026-10-25', 'après le retour : UTC+1');
  assert.equal(E.jourParis(new Date('2026-12-31T23:30:00.000Z')), '2027-01-01');
  assert.equal(E.jourParis(Date.parse('2026-06-30T22:30:00.000Z')), '2026-07-01');
  assert.equal(E.jourParis('pas une date'), '');
  assert.match(E.jourParis(), /^\d{4}-\d{2}-\d{2}$/);
  const d = new Date(), p = x => String(x).padStart(2, '0');
  assert.equal(E.jourLocal(), d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()));
});

test('noms de fichiers v19 : dossier complet déposé (jour de l\'appareil, rev A sans diffusion), export du plan d\'actions (jour de Paris)', () => {
  assert.equal(E.nomDossier({ nom: '  FAT armoire  TE-01 ', revision: 'B' }, '2026-12-01'), 'essais-FAT-armoire-TE-01-revB-2026-12-01');
  assert.equal(E.nomDossier({ nom: 'FAT', revision: '' }, '2026-12-01'), 'essais-FAT-revA-2026-12-01', 'jamais diffusé : rev A (v19)');
  assert.equal(E.nomDossier({ nom: 'x'.repeat(50), revision: 'C' }, '2026-12-01'), 'essais-' + 'x'.repeat(40) + '-revC-2026-12-01', '40 caractères');
  assert.equal(E.nomDossier({ nom: '' }, '2026-12-01'), 'essais-campagne-revA-2026-12-01');
  assert.match(E.nomDossier({ nom: 'FAT' }), /^essais-FAT-revA-\d{4}-\d{2}-\d{2}$/, 'jour de l\'appareil par défaut');
  assert.equal(E.nomPlanActions({ nom: 'FAT armoire TE-01 (rév.)' }, '2026-12-01'), 'plan-actions-FAT-armoire-TE-01--r-v---2026-12-01.json');
  assert.equal(E.nomPlanActions({ nom: 'FAT' }), 'plan-actions-FAT-' + E.jourParis() + '.json');
});

test('coalescence (magasin) : une mesure puis le Type d\'un critère restent deux ops (separees) ; le reste peut se fondre', () => {
  const x = (id, champs) => ({ operation: 'modifier', id, champs });
  assert.equal(E.separees(x('cri-k1', { mesure: '1,6' }), x('cri-k1', { type: 'binaire' })), true, 'fondues, « 1,6 » serait refusé pour un OK/NOK');
  assert.equal(E.separees(x('cri-k1', { description: 'a', mesure: '1,6' }), x('cri-k1', { type: 'mesurable' })), true);
  assert.equal(E.separees(x('cri-k1', { type: 'binaire' }), x('cri-k1', { mesure: 'ok' })), false, 'type puis OK : même sens qu\'à part');
  assert.equal(E.separees(x('cri-k1', { mesure: '1' }), x('cri-k1', { mesure: '12' })), false, 'frappe continue');
  assert.equal(E.separees(x('cri-k1', { cible: '5' }), x('cri-k1', { type: 'binaire' })), false);
});
