// Essais, tranches E2 et E3 : déclaration du domaine (menu, cibles, fichiers) et chapitre d'aide. Le comportement de
// l'écran (navigation, en-tête, barres, tableau de bord, cartes, ⠿, verdict rapide, toast « Annuler » ; détail du point,
// étude, essais, critères, ‹ ›, retour à la carte) est vérifié en l'exécutant, dans le parcours navigateur
// interface.spec.mjs ; l'op imposée du verdict, sur le banc (essais-magasin.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { assemblerCible } from '../outils/construire.mjs';

const v2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = f => readFileSync(path.join(v2, f), 'utf8');

test('E2 : domaine Essais dans Bureau et Terrain (Q1), menu à la place 7, route essais, ses six fichiers (essais-dossier.js : E6)', () => {
  const d = JSON.parse(lire('app/domaines/essais/domaine.json'));
  assert.equal(d.ordre, 7, 'entre le Suivi chantier (5) et les Interventions (8)');
  assert.deepEqual(d.routes, ['essais']);
  assert.deepEqual(d.fichiers, { js: ['essais.js', 'essais-point.js', 'essais-dossier.js', 'essais-ia.js', 'essais-boucles.js'], css: ['essais.css'] });
  for (const cible of ['bureau', 'terrain']) {
    const m = assemblerCible(cible).manifeste;
    const dom = m.domaines.find(x => x.id === 'essais');
    assert.ok(dom, cible + ' : domaine présent');
    assert.equal(dom.icone, 'essais');
    assert.deepEqual(m.domaines.filter(x => x.menu).sort((a, b) => a.ordre - b.ordre).map(x => x.id), ['cockpit', 'chantier', 'essais', 'interventions', 'affaires'], cible + ' : ordre du menu');
    assert.equal(dom.fichiers.js.length, 5);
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
    'Règle prudente du statut d\'un point', 'il reste N essais préparés à faire', '← Retour au tableau de bord', 'lecture', '🗑 Archiver projet', '+ Nouveau projet'])
    assert.ok(t.includes(mot), 'aide Essais : ' + mot);
  assert.match(sections.demarrer, /Cockpit · Chantier · Essais · Interv\. · Affaires/, 'onglets du téléphone dans l\'ordre du menu');
});

test('E3 : aide, sections « Le point » (essais-point) et « Critères d\'acceptation » (essais-criteres, le « ? » des critères)', () => {
  let vue = null;
  const ctx = { window: {}, setTimeout: () => {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('app/domaines/aide/aide.js'), ctx);
  const brut = {};
  const zone = {
    set innerHTML(h) { for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) brut[m[1]] = m[2]; },
    querySelector: () => ({ addEventListener() {} })
  };
  vue(zone, ['essais', 'essais-criteres'], { fil() {} });
  const h = brut.essais;
  assert.match(h, /<h3 id="aide-essais-point">Le point<\/h3>/, '#aide/essais/essais-point mène à la section');
  assert.match(h, /<h3 id="aide-essais-criteres">Critères d'acceptation<\/h3>/, '#aide/essais/essais-criteres (le « ? » des critères)');
  assert.ok(h.indexOf('aide-essais-campagne') < h.indexOf('aide-essais-point') && h.indexOf('aide-essais-point') < h.indexOf('aide-essais-criteres'), 'ordre des sections');
  assert.ok(lire('app/domaines/essais/essais-point.js').includes('href="#aide/essais/essais-criteres"'), 'le « ? » des critères y mène');
  const texte = x => x.replace(/<[^>]+>/g, '');
  const point = texte(h.slice(h.indexOf('aide-essais-point'), h.indexOf('aide-essais-criteres')));
  for (const mot of ['⎘ Dupliquer', '🗑 Supprimer', 'Supprimer ce point ?', 'Catégorie', 'toutes les campagnes', 'Statut', 'Contexte / description courte', '‹ P003 · P005 ›', 'filtrée', 'Alt+←', 'Alt+→', 'l\'onglet ouvert est gardé',
    '1. Étude préliminaire', 'une étape par ligne', 'Procédure', 'pour toute la campagne', '🔍 conclusion des observations préliminaires', '2. Essais de validation · N', '+ Ajouter un essai de validation', 'jour de l\'appareil',
    '2 OK · 0 NOK · 1 en attente', '🏁 Conclusion des essais', 'après confirmation', 'Tout s\'enregistre en tapant', '10 s', 'dans l\'adresse', 'un autre critère', 'quand vous quittez votre champ', '⚠ conflit — toucher', 'rien n\'est perdu',
    'en Brouillon', 'sans les mesures', 'On reste sur l\'original', 'en fin de liste', 'lecture'])
    assert.ok(point.includes(mot), 'aide « Le point » : ' + mot);
  const crit = texte(h.slice(h.indexOf('aide-essais-criteres')));
  // le tableau des formes de la v19 (A:728-735), mot pour mot
  for (const mot of ['binaire', 'mesurable', 'forme', 'attendu ± tolérance (absolue ou en %) ; sans tolérance, l\'égalité doit être exacte', '« [47,5 ; 52,5] m³/h » pour 50 ± 5 %', '≥ min', '« ≥ 50 m³/h »', '≤ max', '« ≤ 2 s »', 'plage', '« [2 ; 4] bar »',
    'Plage acceptée', '« ≤ 2 », « &lt; 2 », « ≥ 50 », « 2 à 4 » ou « [2 ; 4] »', 'Avis sur l\'essai', 'Accepté sous réserve', 'quels que soient ses critères', 'chaque critère devient une carte', 'Auto (selon essais)', 'par défaut',
    'Pièges', 'virgule', '⚠ mesure non numérique', '⚠ attendu non numérique', 'le champ passe en rouge', 'sans attendre de quitter le champ'])
    assert.ok(crit.includes(mot), 'aide « Critères d\'acceptation » : ' + mot);
  assert.ok(!h.includes('les critères et les photos du point arrivent'), 'l\'étude, les essais et les critères sont là (E3)');
});

test('E4 : aide, section « Photos » du chapitre Essais (entre « Le point » et les critères), plus rien de grisé pour les photos', () => {
  let vue = null;
  const ctx = { window: {}, setTimeout: () => {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('app/domaines/aide/aide.js'), ctx);
  const brut = {};
  const zone = {
    set innerHTML(h) { for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) brut[m[1]] = m[2]; },
    querySelector: () => ({ addEventListener() {} })
  };
  vue(zone, ['essais', 'essais-photos'], { fil() {} });
  const h = brut.essais;
  assert.match(h, /<h3 id="aide-essais-photos">Photos<\/h3>/, '#aide/essais/essais-photos mène à la section');
  assert.ok(h.indexOf('aide-essais-point') < h.indexOf('aide-essais-photos') && h.indexOf('aide-essais-photos') < h.indexOf('aide-essais-criteres'), 'ordre des sections');
  const t = h.slice(h.indexOf('aide-essais-photos'), h.indexOf('aide-essais-criteres')).replace(/<[^>]+>/g, '');
  for (const mot of ['Images / captures d\'écran', 'une ou plusieurs photos', 'glisser-déposer', '📷 Prendre une photo', 'Ctrl + V', 'une image par collage', 'dernier essai',
    'Crée d\'abord un essai de validation avant de coller une image.', '1400 px', 'Affaires/&lt;code&gt;/Essais/Photos/', 'à envoyer', 'reprends-la sur le bon point',
    'Légende…', 'en quittant le champ', 'Supprimer cette image ?', 'corbeille', '🖼 N', '⎘ Dupliquer', 'même fichier Drive',
    'N photo(s) pas encore envoyée(s) n’ont pas été copiée(s) : reprends-les sur la copie après l’envoi.', 'emporte ses images', 'lecture'])
    assert.ok(t.includes(mot), 'aide « Photos » : ' + mot);
  assert.ok(!h.includes('leur zone est déjà à sa place, grisée'), 'les photos sont là (E4)');
  const pt = lire('app/domaines/essais/essais-point.js');
  assert.ok(!/data-tranche="E4"|tranchePhotos/.test(pt), 'plus de geste grisé « E4 » dans le point');
});


test('E6 : aide, section « Dossier PDF » (essais-dossier, le « ? » de 📚 y mène), 📚 et 📤 Archiver plus grisés', () => {
  let vue = null;
  const ctx = { window: {}, setTimeout: () => {} };
  ctx.window.AP2 = { ui: { esc: t => String(t), entete: () => '', recherche: () => '' }, domaine: d => { vue = d.vues.aide; } };
  vm.runInNewContext(lire('app/domaines/aide/aide.js'), ctx);
  const brut = {};
  const zone = {
    set innerHTML(h) { for (const m of h.matchAll(/<section class="groupe aide-chapitre[^"]*" id="aide-([^"]+)">([\s\S]*?)<\/section>/g)) brut[m[1]] = m[2]; },
    querySelector: () => ({ addEventListener() {} })
  };
  vue(zone, ['essais', 'essais-dossier'], { fil() {} });
  const h = brut.essais;
  assert.match(h, /<h3 id="aide-essais-dossier">Dossier PDF<\/h3>/, '#aide/essais/essais-dossier mène à la section');
  assert.ok(h.indexOf('aide-essais-criteres') < h.indexOf('aide-essais-dossier'), 'après les critères');
  const t = h.slice(h.indexOf('aide-essais-dossier')).replace(/<[^>]+>/g, '');
  for (const mot of ['📚 Dossier complet', '📤 Pour diffusion', '(A → B → … → Z → AA)', 'La boîte annonce la lettre qui viendra', '👁 Pour relecture', '« Relecture — non diffusé »', 'Pages intercalaires', 'gardé pour la campagne',
    'boîte d\'impression', 'Enregistrer en PDF', 'récupère les photos', 'Préparation du dossier… récupération des photos.', 'Fermer cette boîte pendant la préparation (Échap, ou un appui à côté) annule : rien n\'est imprimé ni modifié', '« Photo non disponible »', 'une fois l\'impression partie', 'Impression refusée par le navigateur.',
    'a été diffusée deux fois', 'Un seul dossier à la fois', '« ⚠ illisible »', '680 px', 'colonne Page', 'aussi remplie dans le PDF déposé', 'Rapport d\'avancement', 'ne pas signer', 'reprend l\'auteur',
    'Chrome ou Edge', 'Récapitulatif du matériel', '0,5 bar', 'charte', 'Affaires/&lt;code&gt;/Essais/Dossier complet/', 'essais-&lt;campagne&gt;-rev&lt;X&gt;-AAAA-MM-JJ.pdf', 'le même jour remplace', 'collègue',
    'Copie de relecture : non déposée dans le Drive', '📤 Archiver', 'sans changer la révision', 'revA', 'Projet archivé', 'lecture'])
    assert.ok(t.includes(mot), 'aide « Dossier PDF » : ' + mot);
  const e = lire('app/domaines/essais/essais.js');
  assert.ok(e.includes('href="#aide/essais/essais-dossier"'), 'le « ? » de 📚 y mène');
  assert.ok(!/data-tranche="E6"|bientot\('E6'/.test(e), 'plus de geste grisé « E6 »');
});
