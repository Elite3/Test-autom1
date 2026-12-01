// Essais, tranche E2 : déclaration du domaine (menu, cibles, fichiers) et chapitre d'aide. Le comportement de l'écran
// (navigation, en-tête, barres, tableau de bord, cartes, ⠿, verdict rapide, toast « Annuler ») est vérifié en l'exécutant,
// dans le parcours navigateur interface.spec.mjs ; l'op imposée du verdict, sur le banc (essais-magasin.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { assemblerCible } from '../outils/construire.mjs';

const v2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = f => readFileSync(path.join(v2, f), 'utf8');

test('E2 : domaine Essais dans Bureau et Terrain (Q1), menu à la place 7, route essais, ses cinq fichiers', () => {
  const d = JSON.parse(lire('app/domaines/essais/domaine.json'));
  assert.equal(d.ordre, 7, 'entre le Suivi chantier (5) et les Interventions (8)');
  assert.deepEqual(d.routes, ['essais']);
  assert.deepEqual(d.fichiers, { js: ['essais.js', 'essais-point.js', 'essais-ia.js', 'essais-boucles.js'], css: ['essais.css'] });
  for (const cible of ['bureau', 'terrain']) {
    const m = assemblerCible(cible).manifeste;
    const dom = m.domaines.find(x => x.id === 'essais');
    assert.ok(dom, cible + ' : domaine présent');
    assert.equal(dom.icone, 'essais');
    assert.deepEqual(m.domaines.filter(x => x.menu).sort((a, b) => a.ordre - b.ordre).map(x => x.id), ['cockpit', 'chantier', 'essais', 'interventions', 'affaires'], cible + ' : ordre du menu');
    assert.equal(dom.fichiers.js.length, 4);
    assert.equal(dom.fichiers.css.length, 1);
  }
});

test('E2 : aide, chapitre Essais (le « ? » de l\'onglet y mène), sections « essais » et « essais-campagne »', () => {
  let vue = null;
  const ctx = { window: {}, setTimeout: () => {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('app/domaines/aide/aide.js'), ctx);
  const sections = {}, brut = {};
  const zone = {
    set innerHTML(h) { for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) { brut[m[1]] = m[2]; sections[m[1]] = m[2].replace(/<[^>]+>/g, ''); } },
    querySelector: () => ({ addEventListener() {} })
  };
  let fil = null;
  vue(zone, ['essais', 'essais-campagne'], { fil(f) { fil = f; } });
  assert.deepEqual(JSON.parse(JSON.stringify(fil)), [['Aide'], ['Essais']], 'le « ? » de l\'onglet Essais ouvre ce chapitre');
  assert.match(brut.essais, /<h3 id="aide-essais-campagne">Campagnes et points<\/h3>/, '#aide/essais/essais-campagne mène à la section');
  const t = sections.essais;
  for (const mot of ['campagne', 'points d\'essai', 'dossier PDF révisé', '⚡ Essais de boucles', '✍ Relevé à la main', '📚 Dossier complet', '⋯', '↓ Importer', '↑ Exporter', '🤖 IA', '⚠ Punch list', '📤 Archiver',
    'grisés', '+ Nouvelle campagne', 'Nom de la campagne :', 'Nouvelle campagne', 'Campagne, Client, Machine / Installation, Site, Auteur / Responsable', 'Tout s\'enregistre en tapant', '10 s', 'Aucun rapport généré',
    '🗑 Supprimer campagne', 'première campagne restante', 'une ligne = une référence', '✍ Visas du procès-verbal', 'Un volet ouvert le reste', 'filtre', 'en changer n\'écrit rien', '+ Ajouter', 'Nouveau point',
    'P001, P002', '⠿', 'au doigt', 'juste avant', 'en attente de synchronisation', 'en un geste un essai daté d\'aujourd\'hui', 'Essai ajouté · P002 ✓', 'Annuler', '7 secondes', 'second appui trop rapide',
    'Règle prudente du statut d\'un point', 'il reste N essais préparés à faire', '← Retour au tableau de bord', 'lecture', '🗑 Archiver le projet'])
    assert.ok(t.includes(mot), 'aide Essais : ' + mot);
  assert.match(sections.demarrer, /Cockpit · Chantier · Essais · Interv\. · Affaires/, 'onglets du téléphone dans l\'ordre du menu');
});
