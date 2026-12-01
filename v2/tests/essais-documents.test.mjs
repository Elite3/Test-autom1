// Essais, tranche E5 : « ⚠ Punch list » (v19 punchDetails_ / punchListHtml_ E:5931-5980, mise en page et couleurs v19
// sans charte) et « ⬇ Export JSON » du plan d'actions (v19 exportActionPlan E:2708 : format EXACT de l'état du Suivi
// Chantier v19), relu par CHANTIER_.lireSauvegarde (vraie cible v19, A14). Les gestes de l'écran (⋯ › ⚠ Punch list, ⬇,
// ↗ Envoyer au Suivi chantier) sont parcourus dans interface.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lire = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const J = o => JSON.parse(JSON.stringify(o));
/** essais-docs.js exécuté avec les règles partagées (ESSAIS_, CHANTIER_), comme dans le noyau. */
function charger() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(lire('partage/essais.js') + '\n' + lire('partage/chantier.js') + '\nwindow.ESSAIS_ = ESSAIS_; window.CHANTIER_ = CHANTIER_;', ctx);
  vm.runInContext('var ESSAIS_ = window.ESSAIS_; var AP2 = window.AP2 = {};' + lire('app/noyau/essais-docs.js'), ctx);
  return { D: ctx.window.AP2.essaisDocs, E: ctx.window.ESSAIS_, C: ctx.window.CHANTIER_ };
}
const { D, E, C } = charger();
const LE = '2026-12-01T08:00:00.000Z';
let n = 0;
const ap = (d, x, op) => E.appliquer(d, x, { par: 'tech@x.fr', le: LE, op: op || 'op-d' + (++n) });
const crit = o => ({ id: 'cri-' + (++n), type: 'mesurable', description: '', forme: 'egal', cible: '', cible2: '', tolerance: '', modeTolerance: 'abs', unite: '', mesure: '', statutManuel: 'auto', ...o });
const essai = o => ({ id: 'ess-' + (++n), nom: 'Essai 1', objectif: '', conditions: '', criteres: [], observations: '', photos: [], operateur: '', date: '', avis: '', motif: '', ...o });

/** Une campagne de FAT : 7 points de tous les statuts, deux actions ouvertes (dont une avec notes) et une faite. */
function campagne() {
  const d = E.vide('24-117', 'prj-t');
  ap(d, { operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-20T09:00:00.000Z' }, 'op-c');
  const c = d.campagnes[0];
  Object.assign(c, { client: 'Métropole', machine: 'Armoire TE-01', site: 'STEP Nord', revision: 'B' });
  const pt = (titre, o) => { ap(d, { operation: 'creerPoint', campagne: c.id, titre }); return Object.assign(c.points[c.points.length - 1], o); };
  pt('Arrêt d\'urgence', { categorie: 'Sécurité', essais: [essai({ date: '2026-11-28', criteres: [crit({ type: 'binaire', mesure: 'ok' })] })] });
  pt('Temps de bascule', { categorie: 'Automatisme', essais: [essai({ nom: 'Bascule A/B', date: '2026-11-28', criteres: [crit({ description: 'Temps de bascule', cible: '≤ 2', unite: 's', mesure: '2,6' })] })], conclusion: 'Reprendre la tempo T12.' });
  pt('Isolement <câbles>', { essais: [essai({ nom: 'Mégohmmètre', date: '2026-11-27', criteres: [crit({ description: 'Isolement', forme: 'min', cible: '1', unite: 'MΩ', mesure: '0,4 MΩ' }), crit({ type: 'binaire', description: 'Repérage', mesure: 'nok' })] })] });
  pt('Débit pompe', { essais: [essai({ nom: 'Essai débit', date: '2026-11-29', avis: 'reserve', motif: 'Vanne V3 à régler par le client avant la SAT' })] });
  pt('Sans motif', { essais: [essai({ date: '2026-11-29', avis: 'reserve', motif: '  ' })] });
  pt('Bruit armoire', { statut: 'observation', conclusion: 'Ventilateur bruyant, sans effet sur les essais.' });
  pt('Rejet dépassé', { essais: [essai({ nom: 'Premier', date: '2026-11-20', criteres: [crit({ type: 'binaire', mesure: 'nok' })] }), essai({ nom: 'Second', date: '2026-11-25', criteres: [crit({ type: 'binaire', mesure: 'ok' })] })] });
  pt('Pas encore fait', {});
  ap(d, { operation: 'creerAction', campagne: c.id, description: 'Régler la tempo T12', creeLe: '2026-11-28T10:00:00.000Z' }, 'op-a1');
  ap(d, { operation: 'creerAction', campagne: c.id, description: 'Changer le ventilateur', creeLe: '2026-11-28T10:05:00.000Z' }, 'op-a2');
  ap(d, { operation: 'creerAction', campagne: c.id, description: 'Repérer les câbles', creeLe: '2026-11-28T10:10:00.000Z' }, 'op-a3');
  ap(d, { operation: 'modifier', id: 'act-a1', champs: { responsable: 'Paul', echeance: '2026-12-05' }, avant: {} });
  ap(d, { operation: 'ajouterNote', action: 'act-a1', texte: 'Attendre le client', creeLe: '2026-11-29T08:00:00.000Z' }, 'op-n1');
  ap(d, { operation: 'modifier', id: 'act-a3', champs: { statut: 'fait' }, avant: {} });
  return d;
}

test('punch list : modèle (punchModele, punchDetails) — statut effectif, seuls les essais qui comptent, textes v19', () => {
  const c = campagne().campagnes[0], m = E.punchModele(c);
  assert.deepEqual(J([m.total, m.nok.map(p => p.ref), m.reserve.map(p => p.ref), m.observation.map(p => p.ref), m.ouverts]), [8, ['P002', 'P003'], ['P004', 'P005'], ['P006'], ['P008']]);
  assert.deepEqual(J(m.nok[0].details), [
    { genre: 'critere', essai: 'Bascule A/B', texte: 'Temps de bascule : mesuré 2,6 s, accepté ≤ 2 s' },
    { genre: 'conclusion', essai: '', texte: 'Reprendre la tempo T12.' }], 'unité ajoutée à une mesure qui n\'en a pas ; attendu libre « ≤ 2 s » (bornes)');
  assert.deepEqual(J(m.nok[1].details.map(x => x.texte)), ['Isolement : mesuré 0,4 MΩ, accepté ≥ 1 MΩ', 'Repérage : NOK'], 'mesure qui porte son unité : pas doublée ; binaire : NOK');
  assert.deepEqual(J(m.reserve.map(p => p.details[0].texte)), ['accepté sous réserve : Vanne V3 à régler par le client avant la SAT', 'accepté sous réserve : motif non précisé']);
  assert.equal(E.statutEffectif(c.points[6]), 'ok', 'P007 : le rejet est dépassé par un essai validé après');
  assert.deepEqual(J(E.punchDetails(c.points[6])), [], 'un rejet dépassé n\'est plus « à lever » (L1-AT-94)');
  assert.deepEqual(J(m.actions), [{ description: 'Régler la tempo T12', responsable: 'Paul', echeance: '2026-12-05', notes: ['Attendre le client'] },
    { description: 'Changer le ventilateur', responsable: '', echeance: '', notes: [] }], 'actions ouvertes seulement');
});

test('punch list : page v19 (A4 14/12/14 mm, sans charte, sections #9B1C1C #B45309 #1E40AF, tables, bilan, pied), tout échappé, sans script', () => {
  const c = campagne().campagnes[0];
  const h = D.punchList(c, { maintenant: new Date(2026, 11, 1, 9, 5) });
  assert.match(h, /^<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Punch list — FAT armoire TE-01<\/title><style>@page\{size:A4;margin:14mm 12mm 14mm\}/);
  assert.match(h, /body\{font:10\.5pt\/1\.4 Arial,Helvetica,sans-serif;color:#111;margin:0\}/, 'police sans charte de la v19');
  assert.match(h, /border-bottom:3px solid #ddd/);
  assert.match(h, /h2\.pl-nok\{border-left-color:#9B1C1C\}h2\.pl-res\{border-left-color:#B45309\}h2\.pl-obs\{border-left-color:#1E40AF\}h2\.pl-act\{border-left-color:#333\}/);
  assert.match(h, /th\{background:#eee;color:#333;font-size:8\.5pt;/);
  assert.match(h, /<h1>Punch list — FAT armoire TE-01<\/h1>\n<div class="pl-sous">Métropole · Armoire TE-01 · STEP Nord · dossier en révision B<\/div>\n<div class="pl-sous">Éditée le 01\/12\/2026 à 09:05 — état de la campagne à cette heure\.<\/div>/);
  assert.match(h, /<p class="pl-bilan"><b>8 points<\/b> : 2 rejetés · 2 sous réserve · 1 observation · <b>1 pas encore tranché<\/b> \(P008\) · 2 actions ouvertes\.<\/p>/);
  assert.deepEqual([...h.matchAll(/<h2 class="([a-z-]+)">([^<]+)<\/h2>/g)].map(x => x[1] + ' ' + x[2]),
    ['pl-nok Points rejetés (2)', 'pl-res Points sous réserve (2)', 'pl-obs Observations (1)', 'pl-act Actions ouvertes du plan d’actions (2)']);
  assert.match(h, /<thead><tr><th style="width:5%">#<\/th><th style="width:9%">Réf\.<\/th><th style="width:30%">Point d’essai<\/th><th>Ce qui reste à lever<\/th><\/tr><\/thead>/);
  assert.match(h, /<tr><td class="c">1<\/td><td class="ref">P002<\/td><td>Temps de bascule<div class="pl-gris">Automatisme<\/div><\/td><td><ul><li><b>Bascule A\/B<\/b> — Temps de bascule : mesuré 2,6 s, accepté ≤ 2 s<\/li><li><i>Conclusion :<\/i> Reprendre la tempo T12\.<\/li><\/ul><\/td><\/tr>/);
  assert.match(h, /<td>Isolement &lt;câbles&gt;<\/td>/, 'texte saisi échappé');
  assert.match(h, /<li><b>Essai 1<\/b> — accepté sous réserve : motif non précisé<\/li>/);
  assert.match(h, /<td class="ref">P006<\/td><td>Bruit armoire<\/td><td><ul><li><i>Conclusion :<\/i> Ventilateur bruyant, sans effet sur les essais\.<\/li><\/ul><\/td>/);
  assert.match(h, /<th style="width:5%">#<\/th><th>Action<\/th><th style="width:20%">Responsable<\/th><th style="width:14%">Échéance<\/th>/);
  assert.match(h, /<tr><td class="c">1<\/td><td>Régler la tempo T12<div class="pl-gris">↳ Attendre le client<\/div><\/td><td>Paul<\/td><td>05\/12\/2026<\/td><\/tr>/);
  assert.doesNotMatch(h, /Repérer les câbles/, 'action faite absente');
  assert.doesNotMatch(h, /Rien à lever/);
  assert.match(h, /<div class="pl-pied">FAT armoire TE-01 — punch list éditée le 01\/12\/2026 à 09:05\. Le détail des essais est dans le dossier complet\.<\/div>\n<\/body><\/html>$/);
  assert.doesNotMatch(h, /<script|<img|logo"/i, 'ni script ni logo (sans charte)');
  assert.doesNotMatch(lire('app/noyau/essais-docs.js'), /<\/script/i, 'pas de </script littéral dans un JS inliné');
});

test('punch list : « Rien à lever », point au singulier, sous-titre sans client ni révision, point sans rien à dire « — »', () => {
  const d = E.vide('24-117', 'prj-t');
  ap(d, { operation: 'creerCampagne', nom: 'SAT' });
  const c = d.campagnes[0];
  ap(d, { operation: 'creerPoint', campagne: c.id, titre: 'Validé' });
  Object.assign(c.points[0], { essais: [essai({ date: '2026-11-28', criteres: [crit({ type: 'binaire', mesure: 'ok' })] })] });
  const h = D.punchList(c, { maintenant: new Date(2026, 0, 2, 3, 4) });
  assert.match(h, /<div class="pl-sous"><\/div>\n<div class="pl-sous">Éditée le 02\/01\/2026 à 03:04/);
  assert.match(h, /<b>1 point<\/b> : 0 rejeté · 0 sous réserve · 0 observation · 0 action ouverte\./);
  assert.match(h, /<div class="pl-rien">Rien à lever : aucun point rejeté, sous réserve ou en observation, aucune action ouverte\.<\/div>/);
  assert.doesNotMatch(h, /<h2/);
  c.revision = 'A';
  assert.match(D.punchList(c), /<div class="pl-sous">dossier en révision A<\/div>/, 'sans client, machine ni site : pas de « · » devant');
  c.points[0].statut = 'observation';
  assert.match(D.punchList(c), /<td class="ref">P001<\/td><td>Validé<\/td><td><span class="pl-gris">—<\/span><\/td>/);
});

test('⬇ Export JSON : format v19 exact (items, projects, crCounters, crLabels, activeProject), statuts todo / done, notes', () => {
  const c = campagne().campagnes[0];
  const x = E.exportPlan(c, 'TRAITEMENT EAUX');
  assert.deepEqual(Object.keys(x), ['items', 'projects', 'crCounters', 'crLabels', 'activeProject'], 'clés et ordre v19');
  assert.deepEqual(J(x.items[0]), { id: 'act-a1', project: 'TRAITEMENT EAUX', type: 'action', description: 'Régler la tempo T12', responsible: 'Paul', deadline: '2026-12-05', status: 'todo',
    notes: [{ id: 'nte-n1', text: 'Attendre le client', createdAt: '2026-11-29T08:00:00.000Z', isNew: false, reply: null }], createdAt: '2026-11-28T10:00:00.000Z', isNew: false, completedAt: null });
  assert.deepEqual(J(x.items.map(i => [i.status, i.completedAt])), [['todo', null], ['todo', null], ['done', LE]], 'fait → done, avec la date de fin (v19 completedAt)');
  assert.deepEqual(J([x.projects, x.crCounters, x.crLabels, x.activeProject]), [['TRAITEMENT EAUX'], { 'TRAITEMENT EAUX': 0 }, {}, 'TRAITEMENT EAUX'], 'projet existant : jamais de libellé de CR (v19 L2-AT-02b)');
  assert.equal(E.nomPlanActions(c, '2026-12-01'), 'plan-actions-FAT-armoire-TE-01-2026-12-01.json');
  assert.equal(E.nomPlanActions({ nom: 'Réception d\'usine' }, '2026-12-01'), 'plan-actions-R-ception-d-usine-2026-12-01.json', 'v19 : [^a-zA-Z0-9] → -');
  assert.equal(E.exportPlan({ nom: 'x', actions: [] }, 'P'), null, 'plan vide : rien (« Le plan d\'actions est vide. »)');
});

test('⬇ Export JSON : projet technique « _… » ou absent → nom de la campagne normalisé (accents, majuscules, apostrophes, signes) et libellé de CR', () => {
  const c = { nom: 'Réception d\'usine « TE-01 » / lot_2', actions: [{ id: 'act-1', description: 'A', responsable: '', echeance: '', statut: 'a-faire', notes: [], creeLe: LE, termineLe: null }] };
  const x = E.exportPlan(c, '_NON-CLASSE');
  assert.equal(x.activeProject, 'RECEPTION DUSINE TE-01 LOT_2');
  assert.deepEqual(J([x.projects, x.crLabels, x.items[0].project]), [['RECEPTION DUSINE TE-01 LOT_2'], { 'RECEPTION DUSINE TE-01 LOT_2': 'RECEPTION DUSINE TE-01 LOT_2' }, 'RECEPTION DUSINE TE-01 LOT_2']);
  assert.equal(E.exportPlan(c, '').activeProject, 'RECEPTION DUSINE TE-01 LOT_2');
  assert.equal(E.exportPlan(Object.assign({}, c, { nom: '' }), '').activeProject, 'ESSAIS');
});

test('⬇ Export JSON relu par le Suivi chantier (CHANTIER_.lireSauvegarde, A14) : actions, statuts, notes ; un 2e import ne double rien', () => {
  const c = campagne().campagnes[0];
  const r = C.lireSauvegarde(J(E.exportPlan(c, 'TRAITEMENT EAUX')));
  assert.equal(r.ok, true);
  assert.deepEqual(J(r.actions[0]), { type: 'action', texte: 'Régler la tempo T12', responsable: 'Paul', echeance: '2026-12-05', statut: 'a-faire', source: 'act-a1', notes: [{ texte: 'Attendre le client', reponses: [] }] });
  assert.deepEqual(J(r.actions.map(a => a.statut)), ['a-faire', 'a-faire', 'termine']);
  const s = C.vide('24-117', 'prj-t');
  C.appliquer(s, { operation: 'importerActions', actions: r.actions }, { par: 'p', le: LE, op: 'op-i1' });
  C.appliquer(s, { operation: 'importerActions', actions: r.actions }, { par: 'p', le: LE, op: 'op-i2' });
  assert.deepEqual(J(s.actions.map(a => [a.texte, a.statut, a.responsable, a.echeance, a.importDe])), [
    ['Régler la tempo T12', 'a-faire', 'Paul', '2026-12-05', 'act-a1'], ['Changer le ventilateur', 'a-faire', '', null, 'act-a2'], ['Repérer les câbles', 'termine', '', null, 'act-a3']]);
  assert.equal(s.actions[0].notes[0].texte, 'Attendre le client');
});

/* ======================= E6 : 📚 Dossier complet / PV (v19 construireDossierHtml_ E:6278-6704) ======================= */

/** La campagne de FAT, complétée de tout ce que le dossier imprime : contexte, références, conclusion, visas, matériel, protocole, photos. */
function campagneDossier() {
  const d = campagne(), c = d.campagnes[0];
  Object.assign(c, { revision: 'B', revisionDate: '2026-11-20', auteur: 'Damien Martin', introduction: 'FAT de l\'armoire TE-01 avant expédition.', references: 'NF EN 60204-1\n\n  CdC client v1.2  ',
    conclusion: 'Validé sous réserve de P004.', visaObjet: 'PV de FAT', visaClient: 'M. Client, chef de projet' });
  const p1 = c.points[0], p2 = c.points[1];
  Object.assign(p1.etude, { objectif: 'Couper la puissance', protocole: '1. Armer le circuit\n2) Appuyer sur l\'AU\n\n  3.Vérifier la coupure', materiel: 'Multimètre Fluke 87V, pince 0,5 A ; chronomètre (réf. 12, étalonné 2025)',
    conclusion: 'Rien à signaler.', photos: [{ id: 'pho-1', legende: 'Bouton AU', fichier: 'f1' }, { id: 'pho-2', legende: 'Même image', fichier: 'f2' }, { id: 'pho-3', legende: 'Introuvable', fichier: 'f3' }] });
  Object.assign(p2.etude, { materiel: 'multimetre FLUKE 87v.\n- Oscilloscope' });
  p1.contexte = 'Armoire alimentée';
  return d;
}
const IM = { 'pho-1': 'data:image/jpeg;base64,AAAA', 'pho-2': 'data:image/jpeg;base64,AAAA' };
const sections = h => [...h.matchAll(/<(?:section|div) class="(pdf-cover|pdf-intro page-break|pdf-sommaire page-break|pdf-materiel page-break|pdf-point page-break|pdf-point-valid|pdf-intercalaire|pdf-conclusion page-break|pdf-visas-page page-break|pdf-footer)"[^>]*>/g)]
  .map(m => m[1].replace(' page-break', ''));
const titresBandes = h => [...h.matchAll(/<h2 class="pdf-intro-h">([^<]+)<\/h2>/g)].map(m => m[1]);

test('dossier : ordre v19 — couverture, contexte, sommaire, matériel, points, [intercalaire] conclusion (+ visas), [intercalaire] plan d\'actions, pied fixe ; conclusion en début : avant les points, visas à part en fin', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM });
  const s = sections(h);
  assert.deepEqual(s.slice(0, 4), ['pdf-cover', 'pdf-intro', 'pdf-sommaire', 'pdf-materiel']);
  assert.equal(s.filter(x => x === 'pdf-point').length, 8, 'un point = étude puis essais');
  assert.deepEqual(s.slice(4, 6), ['pdf-point', 'pdf-point-valid']);
  assert.deepEqual(s.slice(-6), ['pdf-point-valid', 'pdf-intercalaire', 'pdf-conclusion', 'pdf-intercalaire', 'pdf-conclusion', 'pdf-footer']);
  assert.deepEqual(titresBandes(h), ['Contexte & objectif général', 'Sommaire des points d\'essai', 'Récapitulatif du matériel', 'Conclusion générale', 'Plan d\'actions']);
  assert.deepEqual([...h.matchAll(/<div class="pdf-intercalaire-title">([^<]+)<\/div>/g)].map(m => m[1]), ['Conclusion générale', 'Plan d&#39;actions']);
  assert.match(h, /<div class="pdf-intercalaire-sub">FAT armoire TE-01<\/div>/, 'sous-titre de l\'intercalaire = nom de la campagne');
  const conc = h.slice(h.indexOf('<h2 class="pdf-intro-h">Conclusion générale'), h.indexOf('<h2 class="pdf-intro-h">Plan d'));
  assert.match(conc, /<div class="pdf-intro-text">Validé sous réserve de P004\.<\/div>[\s\S]*<div class="pdf-summary">[\s\S]*<div class="pdf-visas">/, 'synthèse puis visas sur la page de conclusion (fin)');
  assert.doesNotMatch(h, /pdf-visas-page/);
  // conclusion au début : conclusion + plan d'actions avant les points ; visas sur une dernière page à eux
  c.positionConclusion = 'debut';
  const h2 = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM }), s2 = sections(h2);
  assert.deepEqual(s2.slice(0, 8), ['pdf-cover', 'pdf-intro', 'pdf-sommaire', 'pdf-materiel', 'pdf-intercalaire', 'pdf-conclusion', 'pdf-intercalaire', 'pdf-conclusion']);
  assert.deepEqual(s2.slice(-3), ['pdf-point-valid', 'pdf-visas-page', 'pdf-footer']);
  assert.doesNotMatch(h2.slice(h2.indexOf('Conclusion générale</h2>'), h2.indexOf('Plan d\'actions</h2>')), /pdf-visas/, 'pas de visas sur une conclusion en début');
  // sans conclusion : visas à part ; sans contexte, sans points ni matériel, sans plan : sections absentes
  const vide = { id: 'cmp-x', nom: 'Vide', points: [], actions: [], revision: '', revisionDate: '' };
  assert.deepEqual(sections(D.dossier(vide, { revision: 'A', revisionDate: '2026-12-01' })), ['pdf-cover', 'pdf-visas-page', 'pdf-footer']);
  assert.deepEqual(sections(D.dossier(Object.assign({}, vide, { visas: false }), { revision: 'A', revisionDate: '2026-12-01' })), ['pdf-cover', 'pdf-footer'], 'case des visas décochée');
});

test('dossier : intercalaires 257 mm #4a5568 présents par défaut, absents si la case est décochée (c.intercalaires = false)', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(h, /\.pdf-intercalaire \{ page-break-before: always; margin: 0 -15mm; height: 257mm; overflow: hidden; padding: 88mm 20mm 20mm; box-sizing: border-box; background: #4a5568;/);
  assert.equal((h.match(/<section class="pdf-intercalaire">/g) || []).length, 2);
  c.intercalaires = false;
  const h2 = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.equal((h2.match(/<section class="pdf-intercalaire">/g) || []).length, 0);
  assert.deepEqual(titresBandes(h2).slice(-2), ['Conclusion générale', 'Plan d\'actions'], 'les pages restent, sans intercalaire');
});

test('dossier : couverture et pied — diffusion (révision suivante datée), relecture (« Relecture — non diffusé »), archive sans révision (A12 : « Rév.  — »)', () => {
  const c = campagneDossier().campagnes[0];
  // diffusion : la révision imprimée est celle que la boîte annonce (C), datée du jour de Paris
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM });
  assert.match(h, /^<!DOCTYPE html><html><head><meta charset="UTF-8"><script>if \(typeof CSSMarginRule !== "undefined"\) document\.documentElement\.className = "mb";<\/script><title>Rapport d'essais — FAT armoire TE-01 — Rév\. C<\/title>/);
  assert.match(h, /<h1>FAT armoire TE-01<\/h1>\n  <div class="pdf-cover-sub">\n    <span>Rapport d'essais industriels<\/span>\n    <span class="pdf-rev">Rév\. C — 01\/12\/2026<\/span>/);
  assert.match(h, /<tr><td>Client<\/td><td>Métropole<\/td><\/tr>\n    <tr><td>Machine \/ Installation<\/td><td>Armoire TE-01<\/td><\/tr>\n    <tr><td>Site<\/td><td>STEP Nord<\/td><\/tr>\n    <tr><td>Auteur<\/td><td>Damien Martin<\/td><\/tr>\n    <tr><td>Date du rapport<\/td><td>01\/12\/2026<\/td><\/tr>\n    <tr><td>Indice de révision<\/td><td>C<\/td><\/tr>\n    <tr><td>Nombre de points<\/td><td>8<\/td><\/tr>/);
  assert.match(h, /<div class="pdf-avancement">Rapport d’avancement : 1 point sur 8 pas encore tranché \(à tester, en cours ou brouillon\) à la date du rapport\.<\/div>/);
  assert.match(h, /<div class="pdf-refs-h">Documents de référence<\/div>\n      <ul>\n        <li>NF EN 60204-1<\/li><li>CdC client v1\.2<\/li>/, 'une ligne = une référence, lignes vides retirées');
  assert.match(h, /<strong>Synthèse :<\/strong>\n      <span style="color:#22854a;">2 validés<\/span> ·\n      <span style="color:#9B1C1C;">2 rejetés<\/span> ·\n      <span style="color:#B45309;">0 en cours<\/span> ·\n      1 à tester ·\n      1 observation ·\n      2 sous réserve ·\n      0 brouillon/);
  assert.match(h, /@bottom-left \{ content: "FAT armoire TE-01 — Métropole \/ Armoire TE-01 — Rév\. C"; font: 8pt -apple-system/);
  assert.match(h, /@bottom-right \{ content: "01\/12\/2026 · page " counter\(page\) " \/ " counter\(pages\);/);
  assert.match(h, /@media print \{ html\.mb \.pdf-footer \{ display: none !important; \} \}/);
  assert.match(h, /<div class="pdf-footer">\n  <span>FAT armoire TE-01 — Métropole \/ Armoire TE-01 — Rév\. C<\/span>\n  <span>01\/12\/2026<\/span>\n<\/div>/, 'pied fixe de secours (Safari, archive)');
  assert.doesNotMatch(h, /<div class="pdf-relecture">|RELECTURE|ne pas signer/);
  // relecture : la révision B reste, le document le dit (couverture, tableau, pied, titre, visas)
  const r = D.dossier(c, { relecture: true, aujourdhui: '2026-12-01', images: IM });
  assert.match(r, /<title>Rapport d'essais — FAT armoire TE-01 — Rév\. B — RELECTURE<\/title>/);
  assert.match(r, /<span class="pdf-rev">Rév\. B · relecture du 01\/12\/2026<\/span>/);
  assert.match(r, /<div class="pdf-relecture">Relecture — non diffusé · imprimé le 01\/12\/2026 · la révision B reste en vigueur<\/div>/);
  assert.match(r, /<tr><td>Date d'impression<\/td><td>01\/12\/2026 — relecture, non diffusé<\/td><\/tr>\n    <tr><td>Indice de révision<\/td><td>B du 20\/11\/2026 \(inchangé\)<\/td><\/tr>/);
  assert.match(r, /@bottom-right \{ content: "RELECTURE — NON DIFFUSÉ · 01\/12\/2026 · page "/);
  assert.match(r, /<p class="pdf-visa-rel">Copie de relecture, non diffusée : ne pas signer\.<\/p>/);
  // relecture sans révision diffusée
  const r0 = D.dossier(Object.assign({}, c, { revision: '', revisionDate: '' }), { relecture: true, aujourdhui: '2026-12-01' });
  assert.match(r0, /<span class="pdf-rev">Relecture du 01\/12\/2026<\/span>/);
  assert.match(r0, /· aucune révision diffusée<\/div>/);
  assert.match(r0, /<td>Indice de révision<\/td><td>aucun \(jamais diffusé\)<\/td>/);
  // 📤 Archiver sans révision diffusée (A12 reproduit) : « Rév.  — », date et indice vides, nom « revA » ; pied fixe seul, sans script
  const a = D.dossier(Object.assign({}, c, { revision: '', revisionDate: '' }), { archive: true });
  assert.match(a, /<span class="pdf-rev">Rév\.  — <\/span>/);
  assert.match(a, /<tr><td>Date du rapport<\/td><td><\/td><\/tr>\n    <tr><td>Indice de révision<\/td><td><\/td><\/tr>/);
  assert.match(a, /<title>Rapport d'essais — FAT armoire TE-01 — Rév\. —<\/title>/);
  assert.doesNotMatch(a, /<script|@bottom-left|html\.mb/, 'archive : ancien pied fixe, aucun script (v19 pourArchive)');
  assert.equal(E.nomDepot(c.nom, '', '2026-12-01'), 'essais-FAT-armoire-TE-01-revA-2026-12-01');
  // archive avec révision : la révision en vigueur et sa date, sans monter
  assert.match(D.dossier(c, { archive: true }), /<span class="pdf-rev">Rév\. B — 20\/11\/2026<\/span>/);
});

test('dossier : visas (A10) — objet, révision, compte des points sans les observations, « non tranché(s) » seulement s\'il y en a, intégrateur = l\'auteur à défaut', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  const v = h.slice(h.indexOf('<div class="pdf-visas">'));
  assert.match(v, /<h3>Visas — PV de FAT<\/h3>\n      <p>Campagne « FAT armoire TE-01 », Métropole — Armoire TE-01 · révision C · 01\/12\/2026\.<\/p>\n      <p>8 points : 2 validés · 2 sous réserve · 2 rejetés · 1 non tranché\.<\/p>/, 'P006 (observation) compté nulle part');
  assert.match(v, /<tr><th>Pour le client<\/th><th>Pour l’intégrateur<\/th><\/tr>/);
  assert.match(v, /<td><div>Nom, fonction : <b>M\. Client, chef de projet<\/b><\/div><div style="margin-top:6px;">Date : <span class="ligne"><\/span><\/div><div class="cadre">Visa<\/div><\/td>\n          <td><div>Nom, fonction : <b>Damien Martin<\/b><\/div>/, 'intégrateur : l\'auteur, faute de visa saisi');
  c.visaIntegrateur = 'Intégrateur SA'; c.visaClient = ''; c.visaObjet = '';
  c.points.forEach(p => { if (p.ref === 'P008') p.statut = 'observation'; });
  const v2 = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(v2, /<h3>Visas — Procès-verbal d’essais<\/h3>/);
  assert.match(v2, /<p>8 points : 2 validés · 2 sous réserve · 2 rejetés\.<\/p>/, 'aucun non tranché : rien dit');
  assert.match(v2, /<td><div>Nom, fonction : <span class="ligne"><\/span><\/div>/, 'client sans nom : la ligne à remplir');
  assert.match(v2, /Nom, fonction : <b>Intégrateur SA<\/b>/);
});

test('dossier : sommaire (réf., intitulé, catégorie, essais, critères OK, statut coloré, Page « — » remplie par la pagination, reportée dans le dépôt X8)', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(h, /<th style="width:8%;">Réf\.<\/th>\n            <th>Intitulé<\/th>\n            <th style="width:16%;">Catégorie<\/th>\n            <th style="width:9%;">Essais<\/th>\n            <th style="width:9%;">Critères OK<\/th>\n            <th style="width:12%;">Statut<\/th>\n            <th style="width:6%;">Page<\/th>/);
  const p3 = c.points[2], p8 = c.points[7];
  assert.match(h, new RegExp('<td class="som-ref">P003</td>\\n        <td class="som-title">Isolement &lt;câbles&gt;</td>\\n        <td class="som-cat"></td>\\n        <td class="som-count">1 essai</td>\\n        <td class="som-count">0/2</td>\\n        <td class="som-status" style="color:#9B1C1C;">Rejeté</td>\\n        <td class="som-page" id="som-page-' + p3.id + '">—</td>'));
  assert.match(h, new RegExp('<td class="som-ref">P008</td>\\n        <td class="som-title">Pas encore fait</td>\\n        <td class="som-cat"></td>\\n        <td class="som-count">—</td>\\n        <td class="som-count">—</td>\\n        <td class="som-status" style="color:#1E40AF;">À tester</td>'));
  assert.match(h, /<td class="som-status" style="color:#22854a;">Validé<\/td>/);
  assert.match(h, /<td class="som-status" style="color:#B45309;">Sous réserve<\/td>/);
  const avec = D.avecPages(h, { [c.points[0].id]: 3, [p3.id]: 5 });
  assert.match(avec, new RegExp('id="som-page-' + c.points[0].id + '">3</td>'));
  assert.match(avec, new RegExp('id="som-page-' + p3.id + '">5</td>'));
  assert.match(avec, new RegExp('id="som-page-' + p8.id + '">—</td>'), 'point non paginé : « — »');
  assert.equal(avec.length, h.length, 'rien d\'autre ne change');
});

test('dossier : récapitulatif du matériel (découpe v19 : virgules d\'un nombre et entre parenthèses gardées, doublons d\'écriture fondus, points sans matériel nommés)', () => {
  assert.deepEqual(J(E.decouperMateriel('Multimètre Fluke 87V, pince 0,5 A ; chronomètre (réf. 12, étalonné 2025)\n• Clé [12, 14]\n1. Mégohmmètre.\n- Oscilloscope…\netc')),
    ['Multimètre Fluke 87V', 'pince 0,5 A', 'chronomètre (réf. 12, étalonné 2025)', 'Clé [12, 14]', 'Mégohmmètre', 'Oscilloscope']);
  const c = campagneDossier().campagnes[0];
  assert.deepEqual(J(E.materiel(c)), [{ nom: 'Chronomètre (réf. 12, étalonné 2025)', points: ['P001'] }, { nom: 'Multimètre Fluke 87V', points: ['P001', 'P002'] },
    { nom: 'Oscilloscope', points: ['P002'] }, { nom: 'Pince 0,5 A', points: ['P001'] }], 'tri français, 1re écriture gardée, 1re lettre en majuscule');
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(h, /<p class="pdf-mat-intro">4 matériels ou instruments, repris du champ « Matériel \/ instrumentation » de chaque point d’essai\. Sans matériel renseigné : P003, P004, P005, P006, P007, P008\.<\/p>/);
  assert.match(h, /<thead><tr><th style="width:6%;">#<\/th><th>Matériel \/ instrumentation<\/th><th style="width:32%;">Points d’essai<\/th><th style="width:7%;">Nb<\/th><th style="width:8%;">Prêt<\/th><\/tr><\/thead>/);
  assert.match(h, /<tr><td class="c">2<\/td><td>Multimètre Fluke 87V<\/td><td>P001, P002<\/td><td class="c">2<\/td><td class="c">☐<\/td><\/tr>/);
  c.points.forEach(p => { p.etude.materiel = ''; });
  assert.doesNotMatch(D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' }), /Récapitulatif du matériel/, 'sans matériel : pas de page');
});

test('dossier : un point — bande, étude (protocole renuméroté, encadré de conclusion), essais (réserve, critères attendu / plage / mesuré / statut), « Non renseignée. »', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM });
  const p1 = h.slice(h.indexOf('<section class="pdf-point page-break" data-ref="' + c.points[0].id + '"'), h.indexOf('<section class="pdf-point page-break" data-ref="' + c.points[1].id + '"'));
  assert.match(p1, /<span class="pdf-point-band-ref">P001<\/span>\n          <span class="pdf-point-band-title">Arrêt d&#39;urgence<\/span>\n          <span class="pdf-point-band-section" style="margin-left:auto;">Statut du point<\/span>\n          <div class="pdf-status pdf-status-ok">Validé<\/div>/);
  assert.match(p1, /<h3 class="pdf-sec-h">1 · Étude préliminaire<\/h3>\n        \n        <div class="pdf-category" style="margin-bottom:8px;">Sécurité<\/div>\n        <p class="pdf-context">Armoire alimentée<\/p>/);
  assert.match(p1, /<div class="pdf-field-label">Protocole<\/div>\n    <ol class="pdf-protocol"><li>Armer le circuit<\/li><li>Appuyer sur l&#39;AU<\/li><li>Vérifier la coupure<\/li><\/ol>/, 'les « 1. » « 2) » saisis sont retirés, lignes vides aussi');
  assert.match(p1, /<div class="pdf-conclusion-label">Conclusion des observations préliminaires<\/div>\n            <div class="pdf-conclusion-text">Rien à signaler\.<\/div>/);
  assert.match(p1, /<h3 class="pdf-sec-h">P001 · 2 · Essais de validation <span class="pdf-sec-statut">— point validé<\/span><\/h3>/);
  c.libelleProtocole = 'Procédure';
  assert.match(D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' }), /<div class="pdf-field-label">Procédure<\/div>/, 'libellé de la campagne');
  // essais : réserve avec ou sans motif, critères
  assert.match(h, /<div class="pdf-reserve"><strong>Accepté sous réserve :<\/strong> Vanne V3 à régler par le client avant la SAT<\/div>/);
  assert.match(h, /<div class="pdf-reserve"><strong>Accepté sous réserve :<\/strong> motif non précisé<\/div>/);
  assert.match(h, /<th style="width:4%;">#<\/th><th>Critère<\/th><th style="width:17%;">Attendu<\/th><th style="width:17%;">Plage acceptée<\/th><th style="width:14%;">Mesuré<\/th><th style="width:10%;">Statut<\/th>/);
  assert.match(h, /<td>Temps de bascule<\/td>\n      <td>≤ 2 s<\/td>\n      <td class="pdf-crit-bornes">≤ 2 s<\/td>\n      <td><strong>2,6<\/strong> s<\/td>\n      <td class="pdf-crit-status nok">✗ NOK<\/td>/, 'attendu libre ; unité ajoutée à la mesure');
  assert.match(h, /<td>Isolement<\/td>\n      <td>minimum 1 MΩ<\/td>\n      <td class="pdf-crit-bornes">≥ 1 MΩ<\/td>\n      <td><strong>0,4 MΩ<\/strong><\/td>/, 'mesure qui porte son unité : pas doublée');
  assert.match(h, /<td>Repérage<\/td>\n      <td>OK<\/td>\n      <td class="pdf-crit-bornes">—<\/td>\n      <td><strong>NOK<\/strong><\/td>/, 'binaire');
  assert.match(h, /<div class="pdf-valid-meta">\n        \n        <span><strong>Date :<\/strong> 28\/11\/2026<\/span>/);
  // critère illisible, en attente
  c.points[7].essais = [essai({ nom: 'À faire', criteres: [crit({ description: 'Tension', cible: 'env. 230', unite: 'V' }), crit({ description: 'Courant', cible: '10', mesure: '' })], operateur: 'Paul' })];
  const h3 = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(h3, /<td>Tension<\/td>\n      <td>env\. 230 V<\/td>\n      <td class="pdf-crit-bornes">—<\/td>\n      <td><strong>—<\/strong><\/td>\n      <td class="pdf-crit-status pending">⚠ illisible<\/td>/);
  assert.match(h3, /<td>Courant<\/td>[\s\S]*?<td class="pdf-crit-status pending">—<\/td>/);
  assert.match(h3, /<span><strong>Opérateur :<\/strong> Paul<\/span>/);
  // point sans rien : « Non renseignée. » et « Aucun essai de validation renseigné. »
  c.points[7].essais = [];
  const p8 = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(p8, /<h3 class="pdf-sec-h">1 · Étude préliminaire<\/h3>\n        <p class="pdf-muted">Non renseignée\.<\/p>/);
  assert.match(p8, /<p class="pdf-muted">Aucun essai de validation renseigné\.<\/p>/);
});

test('dossier : photos (une colonne, légende en italique), dédoublonnées sur le CONTENU, introuvable → « Photo non disponible — légende » et ligne sur la couverture', () => {
  const c = campagneDossier().campagnes[0];
  assert.deepEqual(J(D.photos(c)), [{ id: 'pho-1', origine: '', ref: 'P001' }, { id: 'pho-2', origine: '', ref: 'P001' }, { id: 'pho-3', origine: '', ref: 'P001' }]);
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM, manque: { n: 1, points: ['P001'] } });
  assert.equal((h.match(/<img src="data:image\/jpeg;base64,AAAA" alt="">/g) || []).length, 1, 'deux photos au même contenu : une seule imprimée');
  assert.match(h, /<div class="pdf-images">\n      <div class="pdf-img-wrap">\n        <img src="data:image\/jpeg;base64,AAAA" alt="">\n        <div class="pdf-img-caption">Bouton AU<\/div>\n      <\/div>\n    <div class="pdf-img-wrap pdf-img-manque">Photo non disponible — Introuvable<\/div><\/div>/);
  assert.match(h, /<div class="pdf-avancement pdf-manque">⚠ 1 photo non disponible au moment de l’impression \(points P001\) : la mention « Photo non disponible » les remplace dans le dossier\.<\/div>/);
  assert.match(h, /\.pdf-img-manque \{ border-style: dashed; border-color: #B42318; color: #B42318;/);
  assert.match(D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM, manque: { n: 2, points: ['P001', 'P004'] } }), /⚠ 2 photos non disponibles au moment de l’impression \(points P001, P004\)/);
  // un second dossier repart de zéro (v19 _pdfPhotosVues remis à null)
  assert.equal((D.dossier(c, { revision: 'C', revisionDate: '2026-12-01', images: IM }).match(/<img /g) || []).length, 1);
});

test('dossier : plan d\'actions (N/M terminée(s), barrée si faite, notes ↳, ✓ Terminé / À faire), couleurs v19 en dur, tout échappé, un « </style> » saisi ne sort jamais de la feuille de style', () => {
  const c = campagneDossier().campagnes[0];
  const h = D.dossier(c, { revision: 'C', revisionDate: '2026-12-01' });
  assert.match(h, /<p style="font-size:10pt;color:#555;margin:0 0 12px;">1\/3 actions terminée<\/p>/);
  assert.match(h, /<div style="font-weight:500;">Régler la tempo T12<\/div>\n          <div style="font-size:9pt;color:#555;padding-left:8px;">↳ Attendre le client<\/div>\n        <\/td>\n        <td style="font-size:10pt;">Paul<\/td>\n        <td style="font-size:10pt;">05\/12\/2026<\/td>\n        <td style="text-align:center;font-weight:600;font-size:10pt;color:#B45309;">À faire<\/td>/);
  assert.match(h, /<div style="font-weight:500;text-decoration:line-through;color:#666;">Repérer les câbles<\/div>[\s\S]*?color:#22854a;">✓ Terminé<\/td>/);
  for (const coul of ['#4a5568', '#22854a', '#9B1C1C', '#B45309', '#1E40AF', '#3d4f6b', '#EFF6FF', '#F0FDF4', '#FEF2F2', '#FFFBEB', '#8A3D06', '#B42318'])
    assert.ok(h.includes(coul), 'couleur v19 ' + coul);
  assert.match(h, /@media screen \{ body \{ width: 180mm; margin: 0 auto; \} \}/, 'largeur imprimable à l\'écran : la pagination la mesure');
  const piege = Object.assign({}, c, { nom: 'X</style><svg onload=alert(1)>', client: '"cli"' });
  const p = D.dossier(piege, { revision: 'C', revisionDate: '2026-12-01' });
  assert.doesNotMatch(p, /<svg/);
  assert.match(p, /@bottom-left \{ content: "X\\3C \/style\\3E \\3C svg onload=alert\(1\)\\3E  — \\"cli\\" \/ Armoire TE-01 — Rév\. C";/);
  assert.equal((p.match(/<\/style>/g) || []).length, 1, 'une seule fin de feuille de style');
  assert.equal((p.match(/<script/g) || []).length, 1, 'seulement la ligne v19 du pied en marge');
});
