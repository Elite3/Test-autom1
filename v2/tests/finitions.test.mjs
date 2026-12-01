// Lot « finitions » de l'audit 2 : aide à jour des écrans (N3), code mort retiré de chantier-ui.js (N8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const lire = f => readFileSync(path.join(app, f), 'utf8');

/** Chapitres de l'aide : aide.js exécuté avec un AP2 minimal, le texte de chaque chapitre sans balises. */
function chapitres() {
  let vue = null;
  const ctx = { window: {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('domaines/aide/aide.js'), ctx);
  const sections = {};
  const zone = {
    set innerHTML(h) {
      for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) sections[m[1]] = m[2].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    },
    querySelector: () => ({ addEventListener() {} })
  };
  vue(zone, [''], { fil() {} });
  return sections;
}

test('N3 : aide, chapitre Cockpit à jour (shunt, À surveiller, indicateurs, bandeau, ✎ Noter)', () => {
  const t = chapitres().cockpit;
  for (const m of ['＋ Poser un shunt', '⚠ À surveiller', 'Projets, En retard, Sous 3 j, À valider, En cours, À traiter, Terminées', 'bandeau', '✎ Noter', '→ Action', '🗂 Affaire', 'Semaine prochaine', '↻ Mettre à jour la copie'])
    assert.ok(t.includes(m), 'Cockpit : « ' + m + ' » manque');
});

test('N3 : aide, chapitre Suivi chantier à jour (Générer CR n°N, ↩ / Ctrl+Z, ☰ Réglages, /action et /info)', () => {
  const t = chapitres().chantier;
  assert.ok(t.includes('Générer CR n°N'));
  assert.ok(!t.includes('Générer le CR'), 'le bouton dit « Générer CR n°N »');
  for (const m of ['Ctrl+Z', '☰', '/action', '/info', '⬇ Télécharger la sauvegarde (.json)', 'Import JSON IA', 'Gestion des projets', '🕓 Historique des versions', 'Modification non enregistrée'])
    assert.ok(t.includes(m), 'Suivi : « ' + m + ' » manque');
  assert.match(t, /exporte le projet ouvert \(photos : référence seulement/);
});

test('A5 : aide, chapitre Suivi chantier : « hors affaire », bandeau Ouvrir / Non, lien d\'office d\'un nouveau projet (v19 AT_Aide 208-214)', () => {
  const t = chapitres().chantier;
  assert.match(t, /marqué « hors affaire »/);
  assert.match(t, /Un seul projet dans l'affaire[^.]*bandeau propose de l'ouvrir \(Ouvrir \/ Non\)/);
  assert.match(t, /« ＋ Nouveau chantier… » avec une affaire choisie : le projet est créé lié d'office à cette affaire/);
});

test('N3 : aide, Cockpit : seuls Fait et Reporter gardent le projet du Suivi ; Ouvrir ouvre le Suivi sur ce projet (v19 AT_Aide 414)', () => {
  const t = chapitres().cockpit;
  assert.ok(!t.includes('Rien ne change le projet ouvert'), 'Ouvrir change bien le projet ouvert dans le Suivi');
  assert.match(t, /Ouvrir ouvre le Suivi chantier sur ce projet, à la carte de l'action/);
  assert.match(t, /Fait et Reporter agissent sans changer le projet ouvert dans le Suivi chantier/);
});

test('N3 : aide, CR : le dépôt dans le Drive dépend de la case « Déposer chaque CR émis » (depotAuto)', () => {
  const t = chapitres().chantier;
  assert.doesNotMatch(t, /émet le CR \([^)]*\) et le dépose/, 'le dépôt n’est pas promis à chaque fois');
  assert.match(t, /si cette case est cochée, le dépose en PDF dans Affaires\/<code>\/Suivi chantier\/CR\//);
  assert.match(t, /décochée, le CR est émis sans être déposé/);
});

test('N3 : aide, chapitre Affaires sans le « statut » retiré (E5)', () => {
  const t = chapitres().affaires;
  assert.ok(!/statut/i.test(t), 'plus de statut d’affaire');
  for (const m of ['en cours', '✎ Corriger', '🗄 Archiver…', '＋ Nouveau chantier']) assert.ok(t.includes(m), 'Affaires : « ' + m + ' » manque');
});

test('N8 : chantier-ui.js sans les fenêtres retirées (forçage, statut, modifier, commenter, supprimer)', () => {
  const s = lire('noyau/chantier-ui.js');
  for (const mort of ['C.poserForcage', 'C.leverForcage', "geste === 'statut'", "geste === 'supprimer'", "geste === 'modifier'", "geste === 'commenter'", 'opts.complet', 'opts.statut', 'reporterSurPlace', "'Reporter l\\'échéance'"])
    assert.ok(!s.includes(mort), 'code mort encore présent : ' + mort);
  // aucun appelant ne reste dans l'interface
  const fichiers = [];
  const parcourir = d => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) parcourir(p); else if (/\.(js|html)$/.test(f)) fichiers.push(p); } };
  parcourir(app);
  for (const f of fichiers) assert.doesNotMatch(readFileSync(f, 'utf8'), /\.(poserForcage|leverForcage)\s*\(|complet\s*:\s*true|reporterSurPlace/, f);
});

test('Ma journée : aide, les deux choix dans l\'ordre v19 (PDF de ce matin, puis la même feuille faite à l\'instant ; AT_Aide 499-500)', () => {
  const t = chapitres().cockpit;
  const pdf = t.indexOf('📄 Ouvrir le PDF de ce matin : du lundi au vendredi'), imp = t.indexOf('🖨 Imprimer la version à jour : la même feuille, faite à l\'instant.');
  assert.ok(pdf > 0 && imp > pdf, 'PDF de ce matin d\'abord, puis la version à jour');
  assert.ok(t.includes('rien ne s\'imprime et la boîte le dit : « Les projets n’ont pas pu être relus : réessayer. »'));
});
