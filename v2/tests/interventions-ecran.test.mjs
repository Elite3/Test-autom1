// Interventions, tranche T2 (écran Liste) : déclaration du domaine, sélecteur de projet commun, aide.
// Le parcours de l'écran lui-même est dans interface.spec.mjs (navigateur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { construireCible } from '../outils/construire.mjs';

const v2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = f => readFileSync(path.join(v2, f), 'utf8');

test('T2 : domaine Interventions dans Bureau et Terrain, menu à la place 8, onglet court « Interv. », icône propre', () => {
  const d = JSON.parse(lire('app/domaines/interventions/domaine.json'));
  assert.equal(d.ordre, 8, 'entre le Suivi chantier (5) et les Affaires (10) ; 6 et 7 gardés pour MES et Essais');
  assert.deepEqual(d.routes, ['interventions', 'intervention']);
  for (const cible of ['bureau', 'terrain']) {
    const m = construireCible(cible).manifeste;
    const dom = m.domaines.find(x => x.id === 'interventions');
    assert.ok(dom, cible + ' : domaine présent');
    assert.deepEqual(m.domaines.filter(x => x.menu).sort((a, b) => a.ordre - b.ordre).map(x => x.id), ['cockpit', 'chantier', 'interventions', 'affaires'], cible + ' : ordre du menu');
    assert.equal(dom.icone, 'intervention');
    assert.equal(dom.fichiers.css.length, 1);
  }
  assert.match(lire('app/noyau/icones.js'), /\n\s+intervention: '/);
  assert.match(lire('app/noyau/app.js'), /interventions: 'Interv\.'/, 'v19 : libellé court « Interv. » sur téléphone');
});

/** chantier-ui.js exécuté avec un magasin minimal : deux affaires en cours, un projet archivé. */
function chantierUI() {
  const affaires = {
    '24-117': { code: '24-117', nom: 'STEP', projets: [{ id: 'p2', nom: 'TRAITEMENT EAUX' }, { id: 'p1', nom: 'BOUES' }, { id: 'p9', nom: 'VIEUX', statut: 'archive' }] },
    '25-031': { code: '25-031', nom: 'Usine', projets: [{ id: 'p3', nom: 'FILTRATION' }] }
  };
  const ctx = {};
  ctx.window = ctx;
  ctx.localStorage = { getItem: () => null };
  ctx.addEventListener = () => {};
  ctx.AFFAIRES_ = vm.runInNewContext(lire('partage/affaires.js') + '\nAFFAIRES_');
  ctx.AP2 = { ui: { esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') }, icone: () => '',
    magasin: { liste: () => Object.values(affaires).map(a => ({ code: a.code, nom: a.nom, statut: 'en-cours' })), affaire: c => affaires[c] } };
  vm.createContext(ctx);
  vm.runInContext(lire('app/noyau/chantier-ui.js'), ctx);
  return ctx.AP2.chantierUI;
}

test('T2 : sélecteur de projet commun (Suivi, Interventions) — groupes par affaire, « hors affaire », fin facultative, projet seul de l\'affaire', () => {
  const C = chantierUI();
  const tous = C.projets();
  assert.deepEqual(JSON.parse(JSON.stringify(tous.map(p => p.cle))), ['24-117/p1', '24-117/p2', '25-031/p3'], 'projets en cours seulement (archivé retiré), par code puis nom');
  const ctx = aff => ({ affaire: () => aff });
  const sans = C.optionsProjets(tous, '24-117/p2', ctx(''), '');
  assert.equal((sans.match(/<optgroup/g) || []).length, 2);
  assert.match(sans, /<option value="24-117\/p2" selected>24-117 · TRAITEMENT EAUX<\/option>/);
  assert.doesNotMatch(sans, /Nouveau chantier/, 'Interventions : pas d\'option de création (bouton « + Projet »)');
  const filtre = C.optionsProjets(tous, '24-117/p2', ctx('25-031'), '<optgroup label="—"><option value="__nouveau">＋ Nouveau chantier…</option></optgroup>');
  assert.match(filtre, /24-117 · TRAITEMENT EAUX — hors affaire/);
  assert.doesNotMatch(filtre, /BOUES/, 'les autres projets hors affaire ne sont pas proposés');
  assert.match(filtre, /＋ Nouveau chantier…<\/option><\/optgroup>$/);
  assert.equal(C.seulAOuvrir(tous, ctx('25-031'), '24-117/p2').cle, '25-031/p3');
  assert.equal(C.seulAOuvrir(tous, ctx('25-031'), '25-031/p3'), null, 'déjà ouvert');
  assert.equal(C.seulAOuvrir(tous, ctx('24-117'), '25-031/p3'), null, 'deux projets dans l\'affaire');
});

test('T2 : « + Projet » ouvre le formulaire commun avec « Créer le projet » (critique C26)', () => {
  const t = lire('app/domaines/affaires/affaires.js');
  assert.match(t, /titre: opts\.titre \|\| '＋ Nouveau chantier'/);
  assert.match(t, /libelle: opts\.bouton \|\| 'Créer le chantier'/);
  assert.match(lire('app/domaines/interventions/interventions.js'), /bouton: 'Créer le projet'/);
});

test('T2 : aide, chapitre Interventions (le « ? » de l\'onglet y mène) et onglets du téléphone', () => {
  let vue = null;
  const ctx = { window: {}, setTimeout: () => {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('app/domaines/aide/aide.js'), ctx);
  const sections = {};
  const zone = {
    set innerHTML(h) { for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) sections[m[1]] = m[2].replace(/<[^>]+>/g, ''); },
    querySelector: () => ({ addEventListener() {} })
  };
  let fil = null;
  vue(zone, ['interventions'], { fil(f) { fil = f; } });
  assert.deepEqual(JSON.parse(JSON.stringify(fil)), [['Aide'], ['Interventions']], 'le « ? » de l\'onglet Interventions ouvre ce chapitre');
  const t = sections.interventions;
  for (const mot of ['Suivi d\'intervention · N', '📤', '☰', '+ Intervention', '⋯', '30 derniers jours', 'Temps cumulé', '⚠ N° en double', '💡 REX', '⌨ Prog.', 'en attente de synchronisation', 'lecture', 'Arrive avec la tranche T4',
    // T3 : la fiche
    '← Retour à la liste', 'Tout s\'enregistre en tapant', 'quittant le champ', '10 s', 'Renuméroter celle-ci en INT-…', '⎘ Dupliquer', '🗑 Supprimer', '✂ Délier', '🗑 Archiver le projet', 'la plus récente'])
    assert.ok(t.includes(mot), 'aide Interventions : ' + mot);
  assert.match(sections.demarrer, /Cockpit · Chantier · Interv\. · Affaires/);
});

test('T3 (C7) : toute création de fiche par l\'écran porte son n° et son heure de création (calculés sur l\'appareil)', () => {
  const t = lire('app/domaines/interventions/interventions.js');
  const creations = [...t.matchAll(/operation: '(creerFiche|dupliquerFiche)'[^}]*\}/g)].map(m => m[0]);
  assert.equal(creations.length, 2, '+ Intervention et ⎘ Dupliquer');
  for (const c of creations) { assert.match(c, /numero: n\b/); assert.match(c, /creeLe: cree\b/); }
  assert.doesNotMatch(t, /data-tranche="T3"|plusTard\('T3'\)/, 'plus aucun geste « Arrive avec la tranche T3 »');
});

test('T3 : la saisie continue passe par une écriture retenue (envoi au plus toutes les 10 s, à la sortie du champ et en quittant)', () => {
  const t = lire('app/domaines/interventions/interventions.js');
  assert.match(t, /var RETENIR_MS = 10000;/);
  assert.match(t, /\{ retenir: RETENIR_MS \}/);
  assert.match(t, /M\.envoyer\('interventions', code, projet\)/);
  assert.match(t, /ctx\.avantDeQuitter\(function \(\) \{ envoyer\(\); return true; \}\)/);
  assert.match(t, /'visibilitychange'/);
  assert.match(t, /'pagehide'/);
});
