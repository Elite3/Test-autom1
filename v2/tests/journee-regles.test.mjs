// Règles de « 🖨 Ma journée » (partage/journee.js) : le même code pour la version à jour (navigateur), le Cockpit et le
// PDF du matin (serveur). Repères v19 : AT_Charpente apJourneeModele / apJourneeHtml, AT_Suivi mjResponsables_ / ckQui_.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lire = f => readFileSync(new URL('../partage/' + f, import.meta.url), 'utf8');
const ctx = {};
vm.createContext(ctx);
// ordre volontairement inverse : journee.js ne lit CHANTIER_, INTERVENTIONS_ et ESSAIS_ qu'à l'appel (Apps Script ne garantit pas l'ordre)
for (const f of ['journee.js', 'essais.js', 'interventions.js', 'chantier.js']) vm.runInContext(lire(f), ctx);
const { JOURNEE_: J, CHANTIER_: C, INTERVENTIONS_: I, ESSAIS_: E } = ctx;
const N = o => JSON.parse(JSON.stringify(o));
const AUJ = '2026-12-01';                 // mardi : fin de semaine dimanche 06/12, semaine prochaine jusqu'au 13/12
const MAINTENANT = Date.parse('2026-12-01T08:00:00Z');
let n = 0;
const act = (texte, statut, echeance, responsable = '', o = {}) => Object.assign({ id: 'act-' + (++n), type: 'action', texte, statut, echeance: echeance || null, responsable,
  cree: { par: 'x', le: '2026-11-30T08:00:00.000Z' } }, o);
const chantier = actions => ({ format: 'autopilot2-chantier', actions, forcages: [], notes: [], rdv: [], mails: [], modifie: { par: 'x', le: '2026-11-30T08:00:00.000Z' } });
const fiche = (titre, statut, o = {}) => Object.assign({ id: 'int-' + (++n), titre, statut, alerte: '', photos: [], cree: { par: 'x', le: '2026-11-30T08:00:00.000Z' }, modifie: { par: 'x', le: '2026-11-30T08:00:00.000Z' } }, o);
const interv = fiches => ({ format: 'autopilot2-interventions', fiches, compteurs: {} });
const projet = (code, prj, nom, ch, iv = interv([])) => ({ cle: code + '/' + prj, code, projet: prj, libelle: code + ' · ' + nom, chantier: ch, interventions: iv });
const modele = (projets, o = {}) => N(J.modele(Object.assign({ auj: AUJ, maintenant: MAINTENANT, quand: '', qui: '', affaire: '', suivis: { interventions: true, essais: false }, projets }, o)));

test('jour long, jour court, JJ/MM, aperçu (v19 apJourLong_, SYN_JOURS_COURTS, synQuand_) ; constantes v19', () => {
  assert.equal(J.jourLong(AUJ), 'mardi 1 décembre 2026', 'minuscules, sans zéro devant le jour');
  assert.equal(J.jourLong('2026-11-30'), 'lundi 30 novembre 2026');
  assert.equal(J.jourCourt(AUJ), 'mar.');
  assert.equal(J.jourCourt('2026-12-06'), 'dim.');
  assert.equal(J.jjmm('2026-12-01'), '01/12');
  assert.equal(J.quandPlus({ jours: 0, echeance: AUJ }), 'aujourd’hui');
  assert.equal(J.quandPlus({ jours: 1, echeance: '2026-12-02' }), 'demain');
  assert.equal(J.quandPlus({ jours: 2, echeance: '2026-12-03' }), 'après-demain · jeu.');
  assert.equal(J.quandPlus({ jours: 9, echeance: '2026-12-10' }), 'jeu. 10/12');
  assert.equal(J.JOURS_PROCHE, 2);
  assert.equal(J.PLUS_MAX, 30);
});

test('mesure d\'un chantier : retard, proche, à valider, aperçu ; ce qui n\'entre nulle part', () => {
  const doc = chantier([
    act('Échue récente', 'a-faire', '2026-11-30', 'Thomas'),
    act('Échue ancienne', 'planifie', '2026-11-28', 'Thomas'),
    act('En cours J0', 'en-cours', AUJ, 'Damien'),
    act('En cours J+1', 'en-cours', '2026-12-02'),
    act('En cours J+2', 'en-cours', '2026-12-03'),
    act('En cours J−1', 'en-cours', '2026-11-30'),
    act('En cours sans date', 'en-cours', null),
    act('À valider échue', 'a-valider', '2026-11-20'),
    act('À valider sans date', 'a-valider', null),
    act('Info', 'a-faire', '2026-11-20', '', { type: 'info' }),
    act('Archivée', 'a-faire', '2026-11-20', '', { archive: true }),
    act('Terminée', 'termine', '2026-11-20'),
    act('Samedi', 'a-faire', '2026-12-05'),
    act('Mercredi prochain', 'a-faire', '2026-12-09'),
    act('Dimanche prochain', 'en-cours', '2026-12-13'),
    act('Trop loin', 'a-faire', '2026-12-14'),
    act('Sans date', 'a-faire', null)
  ]);
  const m = N(J.mesurerChantier(doc, AUJ));
  assert.deepEqual(m.retard.map(l => [l.quoi, l.jours]), [['Échue ancienne', -3], ['Échue récente', -1]], 'le plus ancien d\'abord');
  assert.deepEqual(m.proche.map(l => [l.quoi, l.jours]), [['En cours J0', 0], ['En cours J+1', 1], ['En cours J+2', 2]], 'une action en cours datée de J0 à J+2 y entre (v19)');
  assert.deepEqual(m.avalider.map(l => [l.quoi, l.echeance]), [['À valider échue', '2026-11-20'], ['À valider sans date', '']], 'à valider : jamais en retard');
  assert.deepEqual(m.plus.map(l => [l.quoi, l.jours, l.suivante]), [['Samedi', 4, false], ['Mercredi prochain', 8, true], ['Dimanche prochain', 12, true]]);
  assert.equal(m.ouvertes, 14, 'ouvertes : ni info, ni archivée, ni terminée');
  assert.equal(m.retard[0].qui, 'Thomas');
  assert.ok(m.retard[0].id.startsWith('act-'), 'id de l\'action gardé (v19 L1-AT-55)');
});

// Oracle : la mesure v19 (classerAction_ + synMesurerChantier_), réécrite ici sur le modèle v2.
function mesureV19(doc, auj) {
  const jours = j => Math.round((Date.parse(j + 'T12:00:00Z') - Date.parse(auj + 'T12:00:00Z')) / 864e5);
  const js = new Date(auj + 'T12:00:00Z').getUTCDay() || 7, H = { semaine: 7 - js, suivante: 14 - js };
  const r = { retard: [], proche: [], avalider: [], plus: [] };
  doc.actions.forEach(a => {
    if (a.type === 'info' || a.archive || a.statut === 'termine') return;
    const k = a.statut === 'en-cours' ? 'encours' : a.statut === 'a-valider' ? 'avalider' : (a.echeance && a.echeance < auj ? 'urgent' : 'atraiter');
    if (k === 'urgent') r.retard.push([a.texte, jours(a.echeance)]);
    else if (k === 'avalider') r.avalider.push([a.texte]);
    else if (a.echeance) {
      const j = jours(a.echeance);
      if (j >= 0 && j <= 2) r.proche.push([a.texte, j]);
      else if (j > 2 && j <= H.suivante) r.plus.push([a.texte, j, j > H.semaine]);
    }
  });
  return r;
}

test('test croisé sur 21 jours × tous les statuts × 7 jours de la semaine : la mesure = la v19 = les rubriques du Cockpit (etatCockpit)', () => {
  const statuts = ['a-faire', 'planifie', 'en-cours', 'a-valider', 'termine'];
  for (const auj of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']) {
    const actions = [];
    for (let d = -3; d <= 17; d++) for (const s of statuts) actions.push(act(s + ' ' + d, s, C.plusJours(auj, d)));
    for (const s of statuts) actions.push(act(s + ' sans date', s, null));
    const doc = chantier(actions), m = N(J.mesurerChantier(doc, auj)), v = mesureV19(doc, auj);
    assert.deepEqual(m.retard.map(l => [l.quoi, l.jours]), v.retard, auj + ' retard');
    assert.deepEqual(m.proche.map(l => [l.quoi, l.jours]), v.proche, auj + ' proche');
    assert.deepEqual(m.avalider.map(l => [l.quoi]), v.avalider, auj + ' à valider');
    assert.deepEqual(m.plus.map(l => [l.quoi, l.jours, l.suivante]), v.plus, auj + ' aperçu');
    // Cockpit : la feuille et les rubriques ne peuvent pas se contredire
    const md = modele([projet('24-117', 'p', 'P', doc)], { auj });
    const rub = e => actions.filter(a => a.type !== 'info' && C.etatCockpit(a, auj) === e).length;
    assert.equal(md.compteurs.retard, rub('retard'), auj + ' « En retard »');
    assert.equal(md.compteurs.jour, rub('aujourdhui'), auj + ' « Aujourd\'hui »');
    assert.equal(md.compteurs.demain, rub('demain'), auj + ' « Demain »');
    assert.equal(md.compteurs.avalider, rub('debloquer'), auj + ' « À débloquer »');
    assert.equal(md.compteurs.apres + md.plusLoin.filter(l => !l.suivante).length, rub('semaine'), auj + ' « Cette semaine » = après-demain + aperçu de la semaine');
    assert.equal(md.plusLoin.filter(l => l.suivante).length, actions.filter(a => C.semaineProchaine(a, auj)).length, auj + ' « 📅 Semaine prochaine »');
  }
});

test('filtre « Lignes » : espaces et casse ignorés ; lignes sans responsable et interventions gardées ; compteurs après filtre', () => {
  const g = J.garde(' paul ');
  assert.equal(g('Paul'), true); assert.equal(g('PAUL '), true); assert.equal(g(''), true, 'sans responsable'); assert.equal(g('Thomas'), false);
  assert.equal(J.garde('')('Thomas'), true, 'sans filtre');
  const doc = chantier([act('A', 'a-faire', '2026-11-29', 'Paul'), act('B', 'a-faire', '2026-11-29', 'Thomas'), act('C', 'a-faire', AUJ, 'paul '),
    act('D', 'a-faire', AUJ), act('E', 'a-valider', null, 'Thomas'), act('F', 'a-faire', '2026-12-04', 'Thomas'), act('G', 'a-faire', '2026-12-04', 'Paul')]);
  const m = modele([projet('24-117', 'p', 'P', doc, interv([fiche('Pompe', 'a-suivre')]))], { qui: ' Paul ' });
  assert.deepEqual(N(m.compteurs), { retard: 1, jour: 2, demain: 0, apres: 0, avalider: 0, essais: null, interv: 1 });
  assert.deepEqual(m.projets[0].lignes.map(l => l.quoi), ['A', 'C', 'D', 'Pompe']);
  assert.deepEqual(m.plusLoin.map(l => l.quoi), ['G'], 'le filtre vaut aussi pour l\'aperçu');
  assert.equal(m.filtre, 'Paul', 'filtre rogné');
});

test('responsables (v19 mjResponsables_, critique A4) : retard + proche + à valider + aperçu ; casse respectée ; tri', () => {
  const doc = chantier([
    act('sans date', 'a-faire', null, 'Sylvie'), act('loin', 'a-faire', '2026-12-30', 'Sylvie'), act('en cours sans date', 'en-cours', null, 'Sylvie'),
    act('r', 'a-faire', '2026-11-29', 'Thomas'), act('p', 'a-faire', '2026-12-02', 'Paul'), act('v', 'a-valider', null, 'paul'),
    act('a', 'a-faire', '2026-12-09', ' Paul '), act('t', 'termine', AUJ, 'Zoé'), act('i', 'a-faire', AUJ, 'Zoé', { type: 'info' })
  ]);
  const autre = chantier([act('r2', 'a-faire', '2026-11-29', 'Thomas')]);
  const projets = [projet('24-117', 'p1', 'A', doc), projet('24-117', 'p2', 'B', autre), projet('24-117', 'p3', 'Illisible', null), { cle: '25-031', code: '25-031', libelle: '25-031', affaireNonLue: true }];
  assert.deepEqual(N(J.responsables(projets, AUJ)), [{ qui: 'Paul', n: 2 }, { qui: 'Thomas', n: 2 }, { qui: 'paul', n: 1 }],
    'Sylvie (sans échéance, lointaine) absente ; « Paul » et « paul » deux entrées ; nom rogné ; n décroissant puis nom');
  // « Seulement @Paul » garde aussi les lignes de « paul » (v19 : le filtre ignore la casse)
  const m = modele(projets.slice(0, 1), { qui: 'Paul' });
  assert.deepEqual(m.projets[0].lignes.map(l => l.quoi), ['p', 'v']);
});

test('quiRetenu (v19 ckQui_, critique A5) : un nom sans ligne vaut tout le monde, la casse compte, rien n\'est réécrit', () => {
  const liste = [{ qui: 'Paul', n: 2 }, { qui: 'Thomas', n: 1 }];
  assert.equal(J.quiRetenu('Paul', liste), 'Paul');
  assert.equal(J.quiRetenu('paul', liste), '', 'casse respectée');
  assert.equal(J.quiRetenu('Sylvie', liste), '', 'nom périmé');
  assert.equal(J.quiRetenu('', liste), '');
  assert.equal(J.quiRetenu(null, []), '');
  assert.equal(J.quiRetenu('Paul', liste), 'Paul', 'pur : la liste et la mémoire ne changent pas');
  assert.deepEqual(N(liste), [{ qui: 'Paul', n: 2 }, { qui: 'Thomas', n: 1 }]);
});

test('interventions à suivre ; modules non suivis (null, sans ligne ni illisible)', () => {
  const f1 = fiche('', 'a-suivre', { alerte: 'Échelle à valider' }), f2 = fiche('Vanne', 'en-cours'), f3 = fiche('Pompe', 'terminee');
  const p = projet('24-117', 'p', 'P', chantier([]), interv([f1, f2, f3]));
  const m = modele([p]);
  assert.deepEqual(N(m.projets[0].lignes), [{ type: 'interv', etiquette: 'Intervention à suivre', quoi: 'Sans titre', qui: '', id: f1.id, quand: 'Échelle à valider', rang: 6, ordre: 0, code: '24-117', projet: 'p', echeance: '' }],
    'id = id de la fiche ; « Sans titre » ; alerte à droite ; en cours et terminées absentes');
  assert.equal(m.compteurs.interv, 1);
  assert.equal(m.compteurs.essais, null, 'Essais : module pas encore là');
  const sans = modele([Object.assign({}, p, { interventions: null })], { suivis: { interventions: false, essais: false } });
  assert.equal(sans.compteurs.interv, null);
  assert.equal(sans.projets.length, 0, 'aucune ligne');
  assert.deepEqual(N(sans.illisiblesModules), [], 'un module non suivi n\'est jamais illisible');
  assert.deepEqual(N(sans.suivis), { interventions: false, essais: false });
});

test('illisible, jamais vide (L1-AT-13) : chantier null, interventions null, affaire non lue ; tri par libellé', () => {
  const m = modele([
    projet('24-117', 'p2', 'TRAITEMENT', null, null),
    projet('24-117', 'p1', 'BOUES', chantier([act('A', 'a-faire', AUJ)]), null),
    { cle: '25-031', code: '25-031', libelle: '25-031 · Usine', affaireNonLue: true }
  ]);
  assert.deepEqual(N(m.illisibles), ['24-117 · TRAITEMENT', '25-031 · Usine (projets non lus)']);
  assert.deepEqual(N(m.illisiblesModules), [
    { projet: '24-117 · BOUES', modules: ['Interventions'] },
    { projet: '24-117 · TRAITEMENT', modules: ['Suivi Chantier', 'Interventions'] },
    { projet: '25-031 · Usine (projets non lus)', modules: ['Suivi Chantier', 'Interventions'] }
  ]);
  assert.deepEqual(m.projets.map(p => p.nom), ['24-117 · BOUES'], 'ce qui a pu être lu reste sur la feuille');
});

test('tri des blocs (retards, lignes du jour, lignes, libellé), lignes par rang puis ordre, projet sans ligne absent', () => {
  const m = modele([
    projet('A', '1', 'zeta', chantier([act('j', 'a-faire', AUJ), act('j2', 'a-faire', AUJ)])),
    projet('A', '2', 'alpha', chantier([act('d', 'a-faire', '2026-12-02'), act('d2', 'a-faire', '2026-12-02'), act('d3', 'a-faire', '2026-12-03')])),
    projet('A', '3', 'beta', chantier([act('d', 'a-faire', '2026-12-02'), act('d2', 'a-faire', '2026-12-02'), act('d3', 'a-faire', '2026-12-03')])),
    projet('A', '4', 'retard', chantier([act('v', 'a-valider', null), act('n', 'a-faire', AUJ), act('r1', 'a-faire', '2026-11-30'), act('r3', 'a-faire', '2026-11-28')], ), interv([fiche('F', 'a-suivre')])),
    projet('A', '5', 'vide', chantier([act('loin', 'a-faire', '2027-01-30')]))
  ]);
  assert.deepEqual(m.projets.map(p => p.nom), ['A · retard', 'A · zeta', 'A · alpha', 'A · beta']);
  assert.deepEqual(m.projets[0].lignes.map(l => l.quoi), ['r3', 'r1', 'n', 'v', 'F']);
  assert.deepEqual(m.projets[0].lignes.map(l => l.quand), ['28/11 · −3 j', '30/11 · −1 j', 'mar. 01/12', '', ''], 'retard « JJ/MM · −N j », jour « lun. JJ/MM », à valider sans date vide');
  assert.deepEqual([m.projets[0].retard, m.projets[0].jour], [2, 1]);
  assert.equal(m.jourLong, 'mardi 1 décembre 2026');
});

test('projets qui dorment (C6, v19 « tous modules ») : plus de 30 jours ; activité Interventions récente ; tri', () => {
  const vieux = { modifie: { le: '2026-10-01T08:00:00.000Z' } }, cree = { par: 'x', le: '2026-10-01T08:00:00.000Z' };
  const ch = (le) => Object.assign(chantier([act('A', 'a-faire', null, '', { cree: { par: 'x', le } }), act('B', 'a-faire', null, '', { cree: { par: 'x', le } })]), { modifie: { le } });
  const m = modele([
    projet('24-117', 'p1', 'Récent', ch('2026-11-20T08:00:00.000Z')),
    projet('24-117', 'p2', 'Vieux', ch('2026-10-15T08:00:00.000Z')),
    projet('24-117', 'p3', 'Plus vieux', ch('2026-10-01T08:00:00.000Z')),
    projet('24-117', 'p4', 'Fiches récentes', ch('2026-10-01T08:00:00.000Z'), interv([fiche('X', 'terminee', { cree, modifie: { par: 'x', le: '2026-11-25T08:00:00.000Z' } })])),
    projet('24-117', 'p5', 'Illisible', null)
  ]);
  assert.deepEqual(N(m.dormants).map(d => [d.projet, d.ouvertes, d.jours]), [['24-117 · Plus vieux', 2, 61], ['24-117 · Vieux', 2, 47]]);
  assert.ok(vieux);
});

/** Document Essais : une campagne « FAT » avec un point sous réserve, un rejeté, un validé (statuts effectifs, v19 R:5831). */
function essais(nomCampagne = 'FAT armoire', le = '2026-11-28T08:00:00.000Z') {
  const d = E.vide('24-117', 'p1'), ap = (x, op) => E.appliquer(d, x, { par: 'x', le, op });
  ap({ operation: 'creerCampagne', nom: nomCampagne }, 'op-cmp');
  ap({ operation: 'creerPoint', campagne: 'cmp-cmp', titre: 'Débit pompe' }, 'op-p1');
  ap({ operation: 'creerPoint', campagne: 'cmp-cmp', titre: 'Arrêt d\'urgence' }, 'op-p2');
  ap({ operation: 'creerPoint', campagne: 'cmp-cmp', titre: 'Isolement' }, 'op-p3');
  ap({ operation: 'creerEssai', point: 'pt-p1', date: '2026-11-28', verdict: 'reserve', motif: 'Vanne V3' }, 'op-e1');
  ap({ operation: 'creerEssai', point: 'pt-p2', date: '2026-11-28', verdict: 'nok' }, 'op-e2');
  ap({ operation: 'creerEssai', point: 'pt-p3', date: '2026-11-28', verdict: 'ok' }, 'op-e3');
  return d;
}

test('Essais (E5, v19 R:5913) : « Sous réserve » au rang 5, entre les « À valider » et les « Intervention à suivre » ; rejeté jamais ; quand = campagne ; compteur ; ids du point', () => {
  const p = Object.assign(projet('24-117', 'p1', 'T', chantier([act('Valider LT-101', 'a-valider', null, 'Paul')]), interv([fiche('Fuite', 'a-suivre', { id: 'int-f' })])), { essais: essais() });
  const m = modele([p], { suivis: { interventions: true, essais: true } });
  assert.deepEqual(m.projets[0].lignes.map(l => [l.rang, l.type, l.etiquette, l.quoi, l.qui, l.quand]), [
    [4, 'avalider', 'À valider', 'Valider LT-101', 'Paul', ''],
    [5, 'essai', 'Sous réserve', 'P001 Débit pompe', '', 'FAT armoire'],
    [6, 'interv', 'Intervention à suivre', 'Fuite', '', '']], 'le rejeté P002 n\'apparaît jamais (L1-AT-96), ni le validé');
  const l = m.projets[0].lignes[1];
  assert.deepEqual([l.code, l.projet, l.campagne, l.point], ['24-117', 'p1', 'cmp-cmp', 'pt-p1'], 'de quoi mener au point (F9, ajout X3)');
  assert.equal(m.compteurs.essais, 1);
  // sans responsable : gardée par le filtre « Lignes » (v19 : « essais sous réserve » compris)
  const f = modele([p], { suivis: { interventions: true, essais: true }, qui: 'Thomas' });
  assert.deepEqual(f.projets[0].lignes.map(l => l.type), ['essai', 'interv']);
  assert.equal(f.compteurs.essais, 1);
  // non suivi (Essais hors de la cible) : ni ligne ni compte
  const ns = modele([p]);
  assert.deepEqual([ns.compteurs.essais, ns.projets[0].lignes.some(l => l.type === 'essai')], [null, false]);
  // la page A4 : la ligne, le compteur « Sous réserve »
  const h = J.html(m);
  assert.match(h, /<tr class="l-essai"><td class="ck"><div class="bx">&nbsp;<\/div><\/td><td class="et">Sous réserve<\/td><td class="q">P001 Débit pompe<\/td><td class="d">FAT armoire<\/td><\/tr>/);
  assert.match(h, /<td class=""><b>1<\/b><span>Sous réserve<\/span><\/td>/);
  assert.doesNotMatch(h, /pt-p1|cmp-cmp/, 'les ids ne vont jamais sur le papier');
});

test('Essais illisibles : « Essais » dans illisiblesModules (jamais vide) ; aucun sous réserve : « ✓ Rien … aucun essai sous réserve … » ; « 💤 » compte l\'activité des Essais (A18)', () => {
  const ill = modele([Object.assign(projet('24-117', 'p1', 'T', chantier([])), { essais: null })], { suivis: { interventions: true, essais: true } });
  assert.deepEqual(N(ill.illisiblesModules), [{ projet: '24-117 · T', modules: ['Essais'] }]);
  assert.equal(ill.compteurs.essais, 0);
  assert.match(J.html(ill), /⚠ Illisible, donc absent de cette feuille : <b>24-117 · T<\/b> \(Essais\)/);
  assert.doesNotMatch(J.html(ill), /✓ Rien/);
  const d = essais(); d.campagnes[0].points.splice(0, 1);   // plus de point sous réserve : un rejeté et un validé
  const rien = modele([Object.assign(projet('24-117', 'p1', 'T', chantier([])), { essais: d })], { suivis: { interventions: true, essais: true } });
  assert.equal(rien.compteurs.essais, 0);
  assert.match(J.html(rien), /✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider, aucun essai sous réserve, aucune intervention à suivre\./);
  // projets qui dorment : un chantier sans écriture depuis 61 jours dort… sauf si les Essais du projet ont bougé il y a 5 jours
  const ch = le => Object.assign(chantier([act('A', 'a-faire', null, '', { cree: { par: 'x', le } })]), { modifie: { le } });
  const m = modele([
    Object.assign(projet('24-117', 'p1', 'Essais récents', ch('2026-10-01T08:00:00.000Z')), { essais: essais('FAT', '2026-11-26T08:00:00.000Z') }),
    Object.assign(projet('24-117', 'p2', 'Essais anciens', ch('2026-10-01T08:00:00.000Z')), { essais: essais('FAT', '2026-09-01T08:00:00.000Z') })
  ], { suivis: { interventions: true, essais: true } });
  assert.deepEqual(N(m.dormants).map(x => [x.projet, x.jours]), [['24-117 · Essais anciens', 61]]);
  assert.equal(J.autreActivite({ interventions: null, essais: essais('FAT', '2026-11-26T08:00:00.000Z') }), '2026-11-26T08:00:00.000Z');
  assert.equal(J.autreActivite({ interventions: interv([fiche('X', 'terminee', { cree: { par: 'x', le: '2026-11-01T08:00:00.000Z' }, modifie: { par: 'x', le: '2026-11-29T08:00:00.000Z' } })]), essais: essais('FAT', '2026-11-26T08:00:00.000Z') }), '2026-11-29T08:00:00.000Z', 'la plus récente des deux');
});

test('texteQuand : les quatre formes et les accords', () => {
  assert.equal(J.texteQuand({ auto: true, heure: '06:04' }), 'Préparée automatiquement à 06:04');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41' }), 'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '18:10', luLe: '30/11', horsLigne: true }), 'Imprimée le 01/12/2026 à 07:42 — données de cet appareil, lues le 30/11 à 18:10 — hors ligne');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:30', relecture: { impossible: 'pas de réponse' } }),
    'Imprimée le 01/12/2026 à 07:42 — données de cet appareil, lues à 07:30 — relecture impossible : pas de réponse');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41', nonEnvoyees: 1 }),
    'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41 — ⚠ 1 saisie de cet appareil pas encore envoyée : elle figure ici, pas encore chez les autres');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41', nonEnvoyees: 2, aResoudre: 1 }),
    'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41 — ⚠ 2 saisies de cet appareil pas encore envoyées : elles figurent ici, pas encore chez les autres — ⚠ 1 saisie à résoudre (conflit ou refus) : voir Synchronisation');
  assert.match(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41', aResoudre: 3 }), /— ⚠ 3 saisies à résoudre \(conflit ou refus\) : voir Synchronisation$/);
});

test('texteQuand (J2) : envoi parti mais pas fini au bout de l\'attente → « en cours d’envoi n’y figure(nt) pas » (v19), entre les rangées et les à résoudre', () => {
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41', enVol: 1 }), 'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41 — ⚠ 1 saisie en cours d’envoi n’y figure pas');
  assert.equal(J.texteQuand({ jour: '01/12/2026', heure: '07:42', lu: '07:41', nonEnvoyees: 1, enVol: 2, aResoudre: 1 }),
    'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41 — ⚠ 1 saisie de cet appareil pas encore envoyée : elle figure ici, pas encore chez les autres — ⚠ 2 saisies en cours d’envoi n’y figurent pas — ⚠ 1 saisie à résoudre (conflit ou refus) : voir Synchronisation');
});

const texte = h => h.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

test('page A4 (v19 apJourneeHtml) : ordre des sections, compteurs, « — », blocs, illisibles, aperçu, qui dorment, notes et pied', () => {
  const plus = [];
  for (let i = 0; i < 31; i++) plus.push(act('Plus ' + i, 'a-faire', i < 3 ? '2026-12-05' : '2026-12-10'));
  const dort = Object.assign(chantier([act('Vieille', 'a-faire', null, '', { cree: { par: 'x', le: '2026-10-17T08:00:00.000Z' } })]), { modifie: { le: '2026-10-17T08:00:00.000Z' } });
  const m = modele([
    projet('24-117', 'p1', 'TRAITEMENT', chantier([act('Câbler <img src=x onerror=alert(1)>', 'a-faire', '2026-11-29', 'Thomas'), act('Essais', 'a-faire', AUJ, 'Paul')].concat(plus))),
    projet('24-117', 'p2', 'BOUES', dort),
    projet('24-117', 'p3', 'PRÉTRAITEMENT', null, null)
  ], { quand: 'Imprimée le 01/12/2026 à 07:42 — données lues à 07:41', affaire: '24-117 · Station', qui: '' });
  const h = J.html(m, {});
  assert.match(h, /^<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Feuille de route — mardi 1 décembre 2026<\/title>/);
  assert.doesNotMatch(h, /<script|<\/script/i);
  assert.doesNotMatch(h, /<img/, 'tout est échappé');
  assert.match(h, /Câbler &lt;img src=x onerror=alert\(1\)&gt;/);
  const t = texte(h);
  const ordre = ['Feuille de route', 'mardi 1 décembre 2026', 'Imprimée le 01/12/2026', 'Projets de l’affaire 24-117 · Station seulement.', 'En retard', 'Interv. à suivre',
    'À faire, projet par projet', '24-117 · TRAITEMENT', '⚠ Illisible, donc absent de cette feuille', 'D’ici la fin de la semaine prochaine', 'Cette semaine', 'Semaine prochaine',
    '… et 1 autre(s) : voir le Cockpit.', 'Projets qui dorment', 'Notes', 'AutoPilot — feuille de route du mardi 1 décembre 2026'];
  let pos = -1;
  for (const s of ordre) { const i = t.indexOf(s, pos + 1); assert.ok(i > pos, 'ordre : ' + s); pos = i; }
  assert.match(t, /1 En retard 1 Aujourd’hui 0 Demain 0 Après-demain 0 À valider — Sous réserve 0 Interv\. à suivre/, '7 libellés ; « — » pour Essais');
  assert.match(t, /24-117 · TRAITEMENT — 2 lignes · 1 en retard/);
  assert.match(h, /<tr class="l-retard"><td class="ck"><div class="bx">&nbsp;<\/div><\/td><td class="et">En retard<\/td><td class="q">Câbler [^<]*<span class="qui">@Thomas<\/span><\/td><td class="d">29\/11 · −2 j<\/td><\/tr>/);
  assert.match(t, /⚠ Illisible, donc absent de cette feuille : 24-117 · PRÉTRAITEMENT \(Suivi Chantier, Interventions\) — vérifier dans l’application\./);
  assert.equal((h.match(/<tr><td class="qd">/g) || []).length, 30, 'aperçu de 30 lignes au plus');
  assert.match(t, /24-117 · BOUES — 1 action ouverte, rien depuis 45 jours/, '« jours » au pluriel figé (v19)');
  assert.equal((h.match(/<tr class="note-l">/g) || []).length, 4, '4 lignes de notes');
  assert.match(h, /<div class="fin"><h2>Notes<\/h2><table class="notes">(<tr class="note-l"><td>&nbsp;<\/td><\/tr>){4}<\/table><div class="pied">AutoPilot — feuille de route du mardi 1 décembre 2026<\/div><\/div>/, 'pied dans .fin, avec les notes');
  assert.match(h, /@page\{size:A4;margin:11mm 11mm 13mm;\}/);
  assert.doesNotMatch(t, /Lignes de @/, 'pas de ligne de filtre sans filtre');
  // filtre écrit en tête, échappé
  const f = J.html(modele([projet('24-117', 'p1', 'T', chantier([act('A', 'a-faire', AUJ, 'P<b>')]))], { qui: 'P<b>' }), { pourPdf: true });
  assert.match(f, /<div class="t3"><b>Lignes de @P&lt;b&gt;<\/b> et celles sans responsable — les autres sont masquées\.<\/div>/);
  assert.doesNotMatch(f, /Projets de l’affaire/);
});

test('page A4 : « ✓ Rien… » sans la clause d\'un module non suivi ; « Rien à signaler… incomplète » dès qu\'une lecture échoue', () => {
  const vide = [Object.assign(projet('24-117', 'p1', 'T', chantier([])), { essais: E.vide('24-117', 'p1') })];
  assert.match(J.html(modele(vide, { suivis: { interventions: true, essais: true } })), /<div class="rien">✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider, aucun essai sous réserve, aucune intervention à suivre\.<\/div>/, 'v19 entière quand tout est suivi');
  assert.match(J.html(modele(vide)), /<div class="rien">✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider, aucune intervention à suivre\.<\/div>/, 'sans Essais');
  assert.match(J.html(modele(vide, { suivis: { interventions: false, essais: false } })), /<div class="rien">✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider\.<\/div>/);
  const ko = J.html(modele([projet('24-117', 'p1', 'T', chantier([]), null)]));
  assert.match(ko, /Rien à signaler dans ce qui a pu être lu — mais certaines lectures ont échoué \(voir l’avertissement plus bas\) : cette feuille est incomplète\./);
  assert.doesNotMatch(ko, /✓ Rien/);
  assert.doesNotMatch(J.html(modele(vide)), /D’ici la fin|Projets qui dorment|Illisible/, 'sections vides absentes');
});

test('F9 (J4) : chaque ligne du modèle porte de quoi mener à sa carte ou à sa fiche (code, projet, id) ; l\'aperçu et les projets qui dorment portent l\'id du projet', () => {
  const vieux = '2026-10-01T08:00:00.000Z';
  const m = modele([
    projet('24-117', 'prj-a', 'A', chantier([act('Retard', 'a-faire', '2026-11-30', 'Thomas', { id: 'act-r' }), act('Mercredi prochain', 'a-faire', '2026-12-09', 'Thomas', { id: 'act-p' })]),
      interv([fiche('Fuite', 'a-suivre', { id: 'int-x', alerte: 'Surveiller' })])),
    projet('25-031', 'prj-b', 'B', Object.assign(chantier([act('Vieille', 'a-faire', null, '', { cree: { par: 'x', le: vieux } })]), { modifie: { le: vieux } }))
  ]);
  assert.deepEqual(m.projets[0].lignes.map(l => [l.type, l.code, l.projet, l.id]), [['retard', '24-117', 'prj-a', 'act-r'], ['interv', '24-117', 'prj-a', 'int-x']]);
  assert.deepEqual(m.plusLoin.map(l => [l.code, l.prj, l.id, l.projet]), [['24-117', 'prj-a', 'act-p', '24-117 · A']]);
  assert.deepEqual(m.dormants.map(d => [d.code, d.prj, d.projet]), [['25-031', 'prj-b', '25-031 · B']]);
  // le papier n'en montre rien
  const h = J.html(J.modele({ auj: AUJ, maintenant: MAINTENANT, suivis: { interventions: true }, projets: [projet('24-117', 'prj-a', 'A', chantier([act('Retard', 'a-faire', '2026-11-30', '', { id: 'act-r' })]))] }));
  assert.doesNotMatch(h, /prj-a|act-r/);
});
