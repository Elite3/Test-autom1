// « 🖨 Ma journée », serveur : route journee.etat (J2, lecture seule) et PDF du matin (J3), d'après le document Drive commun
// « AutoPilot v2/Feuilles de route/journee.json » (critique C1, C2, C14 ; v19 apiJournee).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { environnement, fichiersServeur } from './faux-gas.mjs';
import { serveur as serveurBanc, ouvert } from './navigateur.mjs';

const j = (o) => JSON.parse(JSON.stringify(o));
/** Serveur installé ; ScriptApp lève s'il est seulement lu (aucune route ne doit l'appeler, C2). */
function installe(cible = 'terrain') {
  const env = environnement(fichiersServeur(cible));
  env.ctx.INSTALLER();
  env.scriptApp = 0;
  Object.defineProperty(env.ctx, 'ScriptApp', { configurable: true, get() { env.scriptApp++; throw new Error('ScriptApp appelé par une route'); } });
  return env;
}
const appel = (env, d, a, x) => j(env.ctx.rpc({ d, a, x }));
const racine = (env) => env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
/** Pose le document commun (comme la préparation du matin, tranche J3). */
function poser(env, doc) {
  const r = racine(env);
  const d = r.getFoldersByName('Feuilles de route').hasNext() ? r.getFoldersByName('Feuilles de route').next() : r.createFolder('Feuilles de route');
  const f = d.getFilesByName('journee.json');
  const texte = JSON.stringify(Object.assign({ format: 'autopilot2-journee', version: 1, rev: 1 }, doc));
  if (f.hasNext()) f.next().setContent(texte); else d.createFile('journee.json', texte, 'application/json');
}
const aujDe = (env) => env.ctx.Affaires_.jourParis_(new Date());
const veille = (auj) => { const d = new Date(auj + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const INSTALLATION = { cible: 'terrain', par: 'damien@exemple.fr', le: '2026-11-30T05:00:00.000Z' };

test('journee.etat sans dossier ni document : pas activée, aucun PDF, aucune erreur', () => {
  const env = installe();
  const r = appel(env, 'journee', 'etat', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.r, { auj: aujDe(env), installee: false, cible: '', aujourdhui: null, erreur: '' });
  // dossier présent, fichier absent : pareil
  racine(env).createFolder('Feuilles de route');
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj: aujDe(env), installee: false, cible: '', aujourdhui: null, erreur: '' });
  assert.equal(env.scriptApp, 0, 'jamais ScriptApp');
});

test('journee.etat avec le PDF du jour : lien, heure, complet ou INCOMPLET', () => {
  const env = installe();
  const auj = aujDe(env);
  poser(env, { installation: INSTALLATION, erreur: null, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:12', cree: auj + 'T05:12:00.000Z', projets: 3, lignes: 12 } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: { url: 'https://drive.google.com/file/d/f1', heure: '06:12', incomplete: false }, erreur: '' });
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:12', lecturesEnEchec: 2 } });
  assert.equal(appel(env, 'journee', 'etat', {}).r.aujourdhui.incomplete, true);
  // une adresse qui n'est pas en https:// n'est jamais proposée (v19)
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'javascript:alert(1)', auj, heure: '06:12' } });
  assert.equal(appel(env, 'journee', 'etat', {}).r.aujourdhui, null);
  assert.equal(env.scriptApp, 0);
});

test('journee.etat : le PDF d\'hier n\'est pas « ce matin » ; seule l\'erreur du jour est rendue', () => {
  const env = installe();
  const auj = aujDe(env), hier = veille(auj);
  poser(env, { installation: INSTALLATION, dernier: { id: 'f0', url: 'https://drive.google.com/file/d/f0', auj: hier, heure: '06:05' }, erreur: { auj: hier, heure: '06:01', message: 'Drive injoignable' } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: null, erreur: '' }, 'PDF et erreur d\'hier ignorés');
  poser(env, { installation: INSTALLATION, dernier: { id: 'f0', url: 'https://drive.google.com/file/d/f0', auj: hier, heure: '06:05' }, erreur: { auj, heure: '06:01', message: 'Conversion refusée' } });
  assert.deepEqual(appel(env, 'journee', 'etat', {}).r, { auj, installee: true, cible: 'terrain', aujourdhui: null, erreur: 'Conversion refusée' });
  // sans installation : « pas activée », même si une feuille a été préparée à la main
  poser(env, { installation: null, dernier: { id: 'f2', url: 'https://drive.google.com/file/d/f2', auj, heure: '09:40' } });
  const r = appel(env, 'journee', 'etat', {}).r;
  assert.equal(r.installee, false);
  assert.equal(r.aujourdhui.heure, '09:40');
  assert.equal(env.scriptApp, 0);
});

test('journee.etat : le droit « lecture » suffit, sans rôle refusé ; même réponse depuis Bureau et Terrain', () => {
  const env = installe('bureau');
  const auj = aujDe(env);
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj, heure: '06:30' } });
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'lecteur@exemple.fr';
  const r = appel(env, 'journee', 'etat', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.r.installee, true, 'Bureau lit l\'installation faite dans Terrain (document commun)');
  assert.equal(r.r.cible, 'terrain');
  assert.equal(r.r.aujourdhui.heure, '06:30');
  env.etat.email = 'inconnu@exemple.fr';
  assert.equal(appel(env, 'journee', 'etat', {}).code, 'ACCES');
  assert.equal(env.scriptApp, 0);
});

test('aucune route du domaine journee n\'écrit (lecture seule)', () => {
  const env = installe();
  poser(env, { installation: INSTALLATION });
  const avant = JSON.stringify(racine(env).getFoldersByName('Feuilles de route').next().fichiers.map(f => [f.nom, f.contenu]));
  appel(env, 'journee', 'etat', {});
  const d = racine(env).getFoldersByName('Feuilles de route').next();
  assert.equal(JSON.stringify(d.fichiers.map(f => [f.nom, f.contenu])), avant);
  assert.deepEqual(Object.keys(env.ctx.Journee_.routes()), ['etat']);
  assert.equal(env.ctx.Journee_.routes().etat.droit, 'lecture');
});

/* ======================= Tranche J3 : PDF du matin, document commun, déclencheur, fonctions d'éditeur ======================= */

// Mardi 1er décembre 2026, 06:20 à Paris (05:20 UTC).
const MARDI = Date.parse('2026-12-01T05:20:00Z');
/** Serveur installé, à l'heure donnée (date injectable du faux Apps Script) ; ScriptApp réel (faux). */
function serveurJ3(cible = 'terrain', quand = MARDI) {
  const env = environnement(fichiersServeur(cible));
  env.etat.maintenant = quand;
  env.ctx.INSTALLER();
  return env;
}
/** Piège ScriptApp : toute lecture lève (routes, diagnostic, Bureau). */
function pieger(env) {
  env.scriptApp = 0;
  Object.defineProperty(env.ctx, 'ScriptApp', { configurable: true, get() { env.scriptApp++; throw new Error('ScriptApp appelé'); } });
}
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r.r; };
/** Affaire et ses projets ; rend { code: id du projet par nom }. */
function affaire(env, code, nom, projets) {
  let doc = ok(appel(env, 'affaires', 'creer', { code, nom }));
  const ids = {};
  for (const p of projets) { doc = ok(appel(env, 'affaires', 'ajouterProjet', { code, rev: doc.rev, nom: p })); ids[p] = doc.projets[doc.projets.length - 1].id; }
  return ids;
}
function action(env, code, prj, texte, extra = {}) {
  const rev = ok(appel(env, 'chantier', 'lire', { code, projet: prj })).rev;
  return ok(appel(env, 'chantier', 'appliquer', Object.assign({ code, projet: prj, rev, operation: 'ajouterAction', texte }, extra)));
}
const dossierFdr = (env) => racine(env).getFoldersByName('Feuilles de route').next();
const vivants = (env) => dossierFdr(env).fichiers.filter(f => !f.corbeille);
const pdfs = (env) => vivants(env).filter(f => /\.pdf$/.test(f.nom));
const docJ = (env) => JSON.parse(dossierFdr(env).getFilesByName('journee.json').next().contenu);
const dossierAff = (env, code) => racine(env).getFoldersByName('Affaires').next().getFoldersByName(code).next();
/** Un fichier du dossier « Feuilles de route », créé à la date donnée. */
function poserPdf(env, nom, creeIso) {
  const r = racine(env);
  const d = r.getFoldersByName('Feuilles de route').hasNext() ? r.getFoldersByName('Feuilles de route').next() : r.createFolder('Feuilles de route');
  const f = d.createFile(nom, '%PDF ancien', 'application/pdf');
  f.cree = new Date(creeIso);
  return f;
}

test('J3 PREPARER_JOURNEE : lit TOUTES les affaires (PRECHARGE_MAX à 1), crée « Feuille de route AAAA-MM-JJ.pdf » hors verrou, note `dernier`, écrit le journal', () => {
  const env = serveurJ3();
  const a = affaire(env, '24-117', 'STEP', ['Traitement']), b = affaire(env, '25-001', 'Usine', ['Filtration']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { responsable: 'Thomas', echeance: '2026-12-01' });
  action(env, '25-001', b.Filtration, 'Vanne V-410', { responsable: 'Damien', echeance: '2026-11-28' });
  env.ctx.Affaires_.PRECHARGE_MAX = 1;   // le préchargement n'en lirait qu'une
  assert.equal(Object.keys(ok(appel(env, 'affaires', 'tout')).docs).length, 1, 'préchargement plafonné');
  env.etat.creations.length = 0;
  const texte = env.ctx.PREPARER_JOURNEE();
  const f = pdfs(env);
  assert.deepEqual(f.map(x => x.nom), ['Feuille de route 2026-12-01.pdf']);
  assert.equal(f[0].type, 'application/pdf');
  assert.match(f[0].contenu, /^%PDF <!DOCTYPE html>/);
  assert.match(f[0].contenu, /Préparée automatiquement à 06:20/);
  assert.match(f[0].contenu, /24-117 · TRAITEMENT/);
  assert.match(f[0].contenu, /25-001 · FILTRATION/, 'la seconde affaire (au-delà du préchargement) est lue');
  assert.doesNotMatch(f[0].contenu, /Lignes de @/, 'sans filtre de responsable');
  assert.equal(env.etat.creations.find(c => /\.pdf$/.test(c.nom)).sousVerrou, false, 'PDF créé hors verrou');
  const d = docJ(env);
  assert.equal(d.format, 'autopilot2-journee');
  assert.equal(d.erreur, null);
  assert.equal(d.installation, null);
  assert.deepEqual(Object.keys(d.dernier).sort(), ['auj', 'cree', 'heure', 'id', 'lignes', 'projets', 'quand', 'url'].sort(), 'aucune lecture en échec : ni lecturesEnEchec ni avertissement');
  assert.deepEqual([d.dernier.id, d.dernier.url, d.dernier.auj, d.dernier.heure, d.dernier.projets, d.dernier.lignes], [f[0].id, 'https://drive.google.com/file/d/' + f[0].id, '2026-12-01', '06:20', 2, 2]);
  assert.equal(d.dernier.cree, f[0].cree.toISOString());
  assert.equal(d.dernier.quand, new Date(MARDI).toISOString());
  assert.equal(texte, 'Feuille de route 2026-12-01 : 2 ligne(s) sur 2 projet(s) — ' + d.dernier.url);
  assert.deepEqual(env.etat.journal.slice(-1), [texte], 'journal de l\'éditeur (Logger)');
  const jl = JSON.parse(dossierFdr(env).getFilesByName('journal.json').next().contenu).entrees;
  assert.match(jl[jl.length - 1].op, /^jrn-[0-9a-f]{32}$/, 'une op propre au passage');
  assert.deepEqual(ok(appel(env, 'journee', 'etat', {})).aujourdhui, { url: d.dernier.url, heure: '06:20', incomplete: false });
  // second passage le même jour (op nouvelle) : il remplace la feuille, l'ancienne part à la corbeille
  env.etat.maintenant = MARDI + 30 * 60e3;
  env.ctx.PREPARER_JOURNEE();
  assert.equal(pdfs(env).length, 1);
  assert.notEqual(pdfs(env)[0].id, f[0].id);
  assert.equal(docJ(env).dernier.heure, '06:50');
  assert.equal(docJ(env).dernier.id, pdfs(env)[0].id);
});

test('J3 lecture du matin : projet archivé et affaire archivée absents ; projet sans saisie lu vide, pas illisible', () => {
  const env = serveurJ3();
  const a = affaire(env, '24-117', 'STEP', ['Traitement', 'Boues', 'Neuf']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-01' });
  action(env, '24-117', a.Boues, 'Projet archivé, jamais sur la feuille', { echeance: '2026-12-01' });
  ok(appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: ok(appel(env, 'affaires', 'lire', { code: '24-117' })).rev, projet: a.Boues }));
  const b = affaire(env, '25-001', 'Usine', ['Filtration']);
  action(env, '25-001', b.Filtration, 'Affaire archivée, jamais sur la feuille', { echeance: '2026-12-01' });
  const rap = ok(appel(env, 'affaires', 'archivageRapport', { code: '25-001', sens: 'archiver' }));
  ok(appel(env, 'affaires', 'archiverConfirmer', { code: '25-001', sens: 'archiver', le: rap.le }));
  const p = j(env.ctx.Journee_.donnees_());
  assert.deepEqual(p.map(x => x.libelle), ['24-117 · TRAITEMENT', '24-117 · NEUF']);
  assert.ok(p.every(x => !x.illisible && x.chantier && x.interventions), 'projet sans fichier : documents vides, pas illisibles');
  assert.deepEqual(p.map(x => [x.cle, x.code, x.projet]), [['24-117/' + a.Traitement, '24-117', a.Traitement], ['24-117/' + a.Neuf, '24-117', a.Neuf]]);
  env.ctx.PREPARER_JOURNEE();
  const html = pdfs(env)[0].contenu;
  assert.doesNotMatch(html, /jamais sur la feuille|BOUES|25-001/);
  assert.doesNotMatch(html, /Illisible/);
});

test('J3 + Essais (E5) : le PDF de 6 h porte les points « Sous réserve » (rang 5, campagne en date, compteur), jamais un rejeté ; Essais illisibles dits illisibles', () => {
  const env = serveurJ3();
  const a = affaire(env, '24-117', 'STEP', ['Traitement']), b = affaire(env, '25-001', 'Usine', ['Filtration']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-08' });
  let rev = 0, n = 0;
  const essai = x => { const r = ok(appel(env, 'essais', 'appliquer', Object.assign({ code: '24-117', projet: a.Traitement, rev, op: 'op-essai' + (++n) }, x))); rev = r.rev; return r; };
  essai({ operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-30T08:00:00.000Z' });
  const cmp = 'cmp-essai1';
  essai({ operation: 'creerPoint', campagne: cmp, titre: 'Débit pompe' });
  essai({ operation: 'creerPoint', campagne: cmp, titre: 'Arrêt d\'urgence' });
  essai({ operation: 'creerEssai', point: 'pt-essai2', date: '2026-11-30', verdict: 'reserve', motif: 'Vanne V3' });
  essai({ operation: 'creerEssai', point: 'pt-essai3', date: '2026-11-30', verdict: 'nok' });
  dossierAff(env, '25-001').getFilesByName('essais-' + b.Filtration + '.json').hasNext() || dossierAff(env, '25-001').createFile('essais-' + b.Filtration + '.json', '{ abîmé', 'application/json');
  const p = j(env.ctx.Journee_.donnees_());
  assert.equal(p[0].essais.campagnes[0].nom, 'FAT armoire TE-01', 'les Essais du projet sont lus (lireAffaire_)');
  assert.deepEqual([p[1].essais, p[1].illisible], [null, { essais: p[1].illisible.essais }]);
  assert.match(p[1].illisible.essais, /essais-.*\.json est illisible/);
  env.ctx.PREPARER_JOURNEE();
  const html = pdfs(env)[0].contenu;
  assert.match(html, /<tr class="l-essai"><td class="ck"><div class="bx">&nbsp;<\/div><\/td><td class="et">Sous réserve<\/td><td class="q">P001 Débit pompe<\/td><td class="d">FAT armoire TE-01<\/td><\/tr>/);
  assert.doesNotMatch(html, /Arrêt d&#39;urgence|Arrêt d'urgence/, 'un rejeté n\'est jamais dans « à faire » (L1-AT-96)');
  assert.match(html, /<td class=""><b>1<\/b><span>Sous réserve<\/span><\/td>/, 'compteur « Sous réserve » (plus « — » : le module est suivi)');
  assert.match(html, /⚠ Illisible, donc absent de cette feuille : <b>25-001 · FILTRATION<\/b> \(Essais\)/);
  const d = docJ(env).dernier;
  assert.equal(d.lecturesEnEchec, 1);
  assert.equal(d.lignes, 1, 'la ligne « Sous réserve » compte (le Tableau TGBT est à la semaine prochaine, dans l\'aperçu)');
});

test('J3 illisible : chantier JSON invalide et affaire.json illisible → avertissement, `incomplete` dans journee.etat, jamais « ✓ Rien »', () => {
  const env = serveurJ3();
  const a = affaire(env, '24-117', 'STEP', ['Traitement']), b = affaire(env, '25-001', 'Usine', ['Filtration']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-08' });
  dossierAff(env, '24-117').getFilesByName('chantier-' + a.Traitement + '.json').next().setContent('{ pas du json');
  dossierAff(env, '25-001').getFilesByName('affaire.json').next().setContent('{ abîmé');
  const p = j(env.ctx.Journee_.donnees_());
  assert.equal(p[0].chantier, null);
  assert.match(p[0].illisible.chantier, /chantier-.*\.json est illisible/);
  assert.ok(p[0].interventions, 'les interventions du même projet restent lues');
  assert.deepEqual([p[1].affaireNonLue, p[1].libelle, p[1].chantier, p[1].interventions], [true, '25-001 · Usine', null, null]);
  assert.match(p[1].illisible.chantier, /affaire\.json est illisible/);
  env.ctx.PREPARER_JOURNEE();
  const d = docJ(env).dernier;
  assert.equal(d.lecturesEnEchec, 4);
  assert.equal(d.avertissement, '4 lecture(s) en échec — la feuille est incomplète : 24-117 · TRAITEMENT (Suivi Chantier) ; 25-001 · Usine (projets non lus) (Suivi Chantier, Interventions, Essais)');
  const html = pdfs(env)[0].contenu;
  assert.match(html, /⚠ Illisible, donc absent de cette feuille/);
  assert.match(html, /Rien à signaler dans ce qui a pu être lu/);
  assert.doesNotMatch(html, /✓ Rien en retard/);
  assert.equal(ok(appel(env, 'journee', 'etat', {})).aujourdhui.incomplete, true);
  assert.match(env.etat.journal.slice(-1)[0], /\n⚠ 4 lecture\(s\) en échec/);
});

test('J3 budget (240 s, réglable) dépassé : « pas lu à temps » → illisible, jamais vide', () => {
  const env = serveurJ3();
  assert.equal(env.ctx.Journee_.BUDGET_MS, 240000);
  const a = affaire(env, '24-117', 'STEP', ['Traitement']);
  affaire(env, '25-001', 'Usine', ['Filtration']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-01' });
  // chaque lecture Drive prend 100 s : index (100 s), affaire.json de 24-117 (200 s), son chantier (lu à 200 s, fini à
  // 300 s) ; ses interventions viennent après 240 s, l'affaire 25-001 aussi
  env.etat.apresLecture = () => { env.etat.maintenant += 100e3; };
  const p = j(env.ctx.Journee_.donnees_());
  env.etat.apresLecture = null;
  assert.equal(p[0].libelle, '24-117 · TRAITEMENT');
  assert.equal(p[0].chantier.actions[0].texte, 'Tableau TGBT', 'commencé dans le budget : lu');
  assert.deepEqual([p[0].interventions, p[0].essais, p[0].illisible], [null, null, { interventions: 'pas lu à temps', essais: 'pas lu à temps' }], 'après le budget : illisible, pas vide');
  assert.deepEqual([p[1].affaireNonLue, p[1].libelle, p[1].illisible], [true, '25-001 · Usine', { chantier: 'pas lu à temps', interventions: 'pas lu à temps', essais: 'pas lu à temps' }], 'affaire suivante : non lue');
  // le budget se règle : sans temps qui passe, mais budget négatif, tout est « pas lu à temps »
  env.ctx.Journee_.BUDGET_MS = -1;
  const q = j(env.ctx.Journee_.donnees_());
  assert.ok(q.every(x => x.affaireNonLue && x.illisible.chantier === 'pas lu à temps'), JSON.stringify(q));
  env.ctx.PREPARER_JOURNEE();
  assert.equal(docJ(env).dernier.lecturesEnEchec, 6, 'deux affaires non lues : Suivi, Interventions et Essais de chacune');
});

test('J3 conversion refusée : erreur notée puis relevée, aucun fichier (ni PDF ni HTML) ; un passage réussi l\'efface', () => {
  const env = serveurJ3();
  env.etat.pdfRefuse = true;
  assert.throws(() => env.ctx.PREPARER_JOURNEE(), /La conversion en PDF a échoué \(Conversion refusée\)\./);
  assert.deepEqual(vivants(env).map(f => f.nom).sort(), ['journal.json', 'journee.json'], 'aucun fichier de feuille');
  assert.deepEqual(docJ(env).erreur, { auj: '2026-12-01', heure: '06:20', message: 'La conversion en PDF a échoué (Conversion refusée).' });
  assert.equal(docJ(env).dernier, null);
  assert.equal(ok(appel(env, 'journee', 'etat', {})).erreur, 'La conversion en PDF a échoué (Conversion refusée).');
  env.etat.pdfRefuse = false;
  env.ctx.PREPARER_JOURNEE();
  assert.equal(docJ(env).erreur, null);
  assert.equal(ok(appel(env, 'journee', 'etat', {})).erreur, '');
});

test('J3 ménage : même jour plus ancien jeté, plus de 30 jours jeté, 29 et 30 jours gardés, autres noms intacts', () => {
  const env = serveurJ3();
  const vieux = poserPdf(env, 'Feuille de route 2026-12-01.pdf', '2026-12-01T05:01:00Z');
  const j31 = poserPdf(env, 'Feuille de route 2026-10-31.pdf', '2026-10-31T05:10:00Z');
  const j30 = poserPdf(env, 'Feuille de route 2026-11-01.pdf', '2026-11-01T05:10:00Z');
  const j29 = poserPdf(env, 'Feuille de route 2026-11-02.pdf', '2026-11-02T05:10:00Z');
  const autres = [poserPdf(env, 'notes.pdf', '2026-01-01T00:00:00Z'), poserPdf(env, 'Feuille de route 2026-12-01 (copie).pdf', '2026-10-01T00:00:00Z'), poserPdf(env, 'Feuille de route 2025-01-01.html', '2025-01-01T00:00:00Z')];
  env.ctx.PREPARER_JOURNEE();
  const cite = docJ(env).dernier.id;
  assert.equal(vieux.corbeille, true, 'même jour, plus ancien que le cité');
  assert.equal(j31.corbeille, true, 'plus de 30 jours');
  assert.deepEqual([j30.corbeille, j29.corbeille], [false, false], '30 et 29 jours : gardés');
  assert.ok(autres.every(f => !f.corbeille), 'les autres noms ne sont jamais touchés');
  assert.ok(vivants(env).some(f => f.id === cite));
  assert.equal(vivants(env).filter(f => f.nom === 'journee.json' || f.nom === 'journal.json').length, 2);
});

test('J3 ménage : le fichier cité n\'est jamais jeté (même vieux), un fichier du jour plus récent que le cité est gardé', () => {
  const env = serveurJ3();
  const x = poserPdf(env, 'Feuille de route 2026-12-01.pdf', '2026-12-01T05:00:00Z');
  const y = poserPdf(env, 'Feuille de route 2026-12-01.pdf', '2026-12-01T04:30:00Z');
  const z = poserPdf(env, 'Feuille de route 2026-12-01.pdf', '2026-12-01T05:30:00Z');
  poser(env, { dernier: { id: x.id, url: x.getUrl(), auj: '2026-12-01', heure: '06:00', cree: x.cree.toISOString() } });
  assert.equal(env.ctx.Journee_.menage_(dossierFdr(env), '2026-12-01'), 1);
  assert.deepEqual([x.corbeille, y.corbeille, z.corbeille], [false, true, false], 'cité gardé, plus ancien jeté, plus récent gardé (un passage en vol le revendiquera)');
  // un document qui cite une feuille de 47 jours : elle reste, les autres vieilles partent
  const w = poserPdf(env, 'Feuille de route 2026-10-15.pdf', '2026-10-15T05:00:00Z'), v = poserPdf(env, 'Feuille de route 2026-10-16.pdf', '2026-10-16T05:00:00Z');
  poser(env, { dernier: { id: w.id, url: w.getUrl(), auj: '2026-10-15', heure: '06:00', cree: w.cree.toISOString() } });
  env.ctx.Journee_.menage_(dossierFdr(env), '2026-12-01');
  assert.deepEqual([w.corbeille, v.corbeille], [false, true]);
  // document sans feuille citée : aucun fichier du jour n'est jeté
  poser(env, { dernier: null });
  env.ctx.Journee_.menage_(dossierFdr(env), '2026-12-01');
  assert.deepEqual([x.corbeille, z.corbeille], [false, false]);
});

test('J3 passage concurrent : le document cite déjà une feuille du jour plus récente → la nôtre part au ménage, document inchangé', () => {
  const env = serveurJ3();
  const k = poserPdf(env, 'Feuille de route 2026-12-01.pdf', '2026-12-01T05:25:00Z');   // préparée par l'autre projet à 06:25
  poser(env, { installation: INSTALLATION, erreur: null, dernier: { id: k.id, url: k.getUrl(), auj: '2026-12-01', heure: '06:25', cree: k.cree.toISOString(), projets: 1, lignes: 4 } });
  const avant = dossierFdr(env).getFilesByName('journee.json').next().contenu;
  const texte = env.ctx.PREPARER_JOURNEE();   // notre passage a commencé à 06:20 : son fichier est plus ancien
  assert.equal(dossierFdr(env).getFilesByName('journee.json').next().contenu, avant, 'document inchangé (ni révision ni journal)');
  assert.deepEqual(pdfs(env).map(f => f.id), [k.id], 'la nôtre est à la corbeille, la plus récente reste');
  assert.equal(texte, 'Feuille de route 2026-12-01 : une feuille plus récente (préparée à 06:25) est déjà rangée — ' + k.getUrl());
  // l'inverse : le document cite une feuille plus ancienne du jour → la nôtre la remplace
  env.etat.maintenant = Date.parse('2026-12-01T05:40:00Z');
  env.ctx.PREPARER_JOURNEE();
  assert.equal(k.corbeille, true);
  assert.equal(docJ(env).dernier.heure, '06:40');
  assert.deepEqual(docJ(env).installation, INSTALLATION, 'installation gardée');
});

test('J3 JOURNEE_DU_MATIN : rien le samedi ni le dimanche (jour de Paris) ; visiteur refusé ; propriétaire (utilisateur effectif) accepté', () => {
  const env = serveurJ3();
  // déclencheur : adresse active vide, utilisateur effectif = propriétaire
  const declencheur = () => { env.etat.email = ''; env.etat.effectif = 'damien@exemple.fr'; };
  declencheur();
  for (const t of ['2026-12-05T05:10:00Z', '2026-12-06T05:10:00Z', '2026-12-04T23:30:00Z']) {   // samedi, dimanche, samedi 00:30 à Paris
    env.etat.maintenant = Date.parse(t);
    assert.equal(env.ctx.JOURNEE_DU_MATIN({ triggerUid: 'decl-1' }), null, t);
    assert.equal(env.etat.journal.slice(-1)[0], 'Feuille de route : week-end, rien à préparer');
  }
  assert.equal(racine(env).getFoldersByName('Feuilles de route').hasNext(), false, 'rien préparé le week-end');
  // visiteur : google.script.run.JOURNEE_DU_MATIN s'exécute en son nom (actif = effectif = visiteur), même avec un triggerUid
  env.etat.maintenant = Date.parse('2026-12-07T05:10:00Z');   // lundi
  env.etat.email = 'visiteur@exemple.fr'; env.etat.effectif = null;
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'visiteur@exemple.fr': 'ecriture' }));
  assert.throws(() => env.ctx.JOURNEE_DU_MATIN({ triggerUid: 'decl-1' }), /JOURNEE_DU_MATIN : réservé au déclencheur du matin posé par le propriétaire enregistré\./);
  assert.equal(racine(env).getFoldersByName('Feuilles de route').hasNext(), false, 'visiteur : rien d\'écrit');
  // lundi 00:30 à Paris (dimanche en UTC) : jour ouvré
  declencheur();
  env.etat.maintenant = Date.parse('2026-12-06T23:30:00Z');
  const info = j(env.ctx.JOURNEE_DU_MATIN({ triggerUid: 'decl-1' }));
  assert.equal(info.auj, '2026-12-07');
  assert.deepEqual(pdfs(env).map(f => f.nom), ['Feuille de route 2026-12-07.pdf']);
  assert.equal(pdfs(env)[0].proprietaire, 'damien@exemple.fr', 'fichier au propriétaire (utilisateur effectif)');
  assert.equal(docJ(env).modifie.par, 'damien@exemple.fr');
});

test('J3 JOURNEE_DU_MATIN sur une installation incomplète : rien fait, le journal le dit, aucune erreur (v19 minuterieSansReglage_)', () => {
  // jamais installé : ni propriétaire ni dossier
  const env = environnement(fichiersServeur('terrain'));
  env.etat.maintenant = MARDI;
  env.etat.email = ''; env.etat.effectif = 'damien@exemple.fr';
  assert.equal(env.ctx.JOURNEE_DU_MATIN({ triggerUid: 'decl-1' }), null);
  assert.equal(env.etat.journal.slice(-1)[0], 'JOURNEE_DU_MATIN : AutoPilot n\'est pas installé (propriétaire, dossier AutoPilot non enregistrés) — rien fait (aucune lecture, aucune écriture).'
    + ' Le propriétaire lance INSTALLER depuis l\'éditeur Apps Script, puis INSTALLER_JOURNEE dans AutoPilot Terrain.');
  assert.equal(env.ctx.DriveApp.getFoldersByName('AutoPilot v2').hasNext(), false, 'aucun dossier créé');
  // propriétaire enregistré mais dossier racine oublié (propriété retirée) : rien non plus
  const env2 = serveurJ3();
  env2.script.deleteProperty('AP2_RACINE_ID');
  env2.etat.email = ''; env2.etat.effectif = 'damien@exemple.fr';
  assert.equal(env2.ctx.JOURNEE_DU_MATIN({ triggerUid: 'decl-1' }), null);
  assert.match(env2.etat.journal.slice(-1)[0], /^JOURNEE_DU_MATIN : AutoPilot n'est pas installé \(dossier AutoPilot non enregistré\) — rien fait/);
  // même installation incomplète, appel par un visiteur (google.script.run) : refusé AVANT le contrôle d'installation (ordre v19 :
  // gardeEditeur_ puis minuterieSansReglage_), rien de plus au journal
  const notes = env2.etat.journal.length;
  env2.etat.email = 'visiteur@exemple.fr'; env2.etat.effectif = null;
  assert.throws(() => env2.ctx.JOURNEE_DU_MATIN({ triggerUid: 'x' }), /réservé au déclencheur du matin posé par le propriétaire enregistré/);
  assert.equal(env2.etat.journal.length, notes, 'visiteur : aucune ligne au journal du propriétaire');
});

test('J3 INSTALLER_JOURNEE : Terrain → un déclencheur à 6 h (Paris), installation notée, feuille préparée ; réinstallation = un seul ; Bureau et autre compte refusés', () => {
  const env = serveurJ3();
  const a = affaire(env, '24-117', 'STEP', ['Traitement']);
  action(env, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-01' });
  const t = env.ctx.INSTALLER_JOURNEE();
  const d = docJ(env);
  assert.equal(t, '✓ feuille de route posée : du lundi au vendredi, entre 6 h et 7 h, dans le dossier « Feuilles de route »\n✓ feuille du jour prête : 1 ligne(s) sur 1 projet(s)\n  ' + d.dernier.url);
  const decl = () => env.etat.declencheurs.map(x => [x.fonction, x.temps, x.jours, x.heure, x.fuseau, x.proprio]);
  assert.deepEqual(decl(), [['JOURNEE_DU_MATIN', true, 1, 6, 'Europe/Paris', 'damien@exemple.fr']]);
  assert.deepEqual(d.installation, { cible: 'terrain', par: 'damien@exemple.fr', le: new Date(MARDI).toISOString() });
  assert.equal(ok(appel(env, 'journee', 'etat', {})).installee, true);
  env.ctx.INSTALLER_JOURNEE();
  assert.equal(env.etat.declencheurs.length, 1, 'réinstallation : l\'ancien est retiré');
  // préparation en échec : le déclencheur est posé quand même
  env.etat.pdfRefuse = true;
  assert.match(env.ctx.INSTALLER_JOURNEE(), /\n✗ feuille du jour : La conversion en PDF a échoué \(Conversion refusée\)\. — le déclencheur est posé, il réessaiera demain matin$/);
  assert.equal(env.etat.declencheurs.length, 1);
  // autre compte
  env.etat.email = 'admin2@exemple.fr';
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'admin2@exemple.fr': 'admin' }));
  assert.throws(() => env.ctx.INSTALLER_JOURNEE(), /INSTALLER_JOURNEE : réservé au propriétaire enregistré \(damien@exemple\.fr\)\./);
  for (const f of ['PREPARER_JOURNEE', 'ETAT_JOURNEE', 'RETIRER_JOURNEE']) assert.throws(() => env.ctx[f](), new RegExp(f + ' : réservé au propriétaire enregistré'));
  // Bureau : refus clair, sans jamais toucher ScriptApp (pas de portée dans son manifeste)
  const bur = serveurJ3('bureau');
  pieger(bur);
  assert.throws(() => bur.ctx.INSTALLER_JOURNEE(), (e) => e.message === 'INSTALLER_JOURNEE : la feuille de route du matin se pose dans AutoPilot Terrain (déclencheur unique pour les deux projets).');
  assert.throws(() => bur.ctx.RETIRER_JOURNEE(), /RETIRER_JOURNEE : la feuille de route du matin se retire dans AutoPilot Terrain/);
  assert.equal(bur.scriptApp, 0);
  assert.equal(racine(bur).getFoldersByName('Feuilles de route').hasNext(), false, 'rien d\'écrit dans Bureau');
});

test('J3 RETIRER_JOURNEE et ETAT_JOURNEE : textes v19 (noms v2) ; les feuilles restent', () => {
  const env = serveurJ3();
  assert.equal(env.ctx.ETAT_JOURNEE(), 'Déclencheur du matin : ABSENT — lancer INSTALLER_JOURNEE\nDernière feuille : aucune');
  env.ctx.INSTALLER_JOURNEE();
  const url = docJ(env).dernier.url;
  assert.equal(env.ctx.ETAT_JOURNEE(), 'Déclencheur du matin : en place\nDernière feuille : 2026-12-01 à 06:20 — ' + url);
  env.ctx.ScriptApp.newTrigger('JOURNEE_DU_MATIN').timeBased().everyDays(1).atHour(6).create();   // posé deux fois à la main
  env.ctx.ScriptApp.newTrigger('AUTRE').timeBased().everyDays(1).atHour(2).create();
  env.etat.maintenant += 60e3;
  env.etat.pdfRefuse = true;
  assert.throws(() => env.ctx.PREPARER_JOURNEE());
  const d = docJ(env);
  d.dernier.avertissement = '1 lecture(s) en échec — la feuille est incomplète : 24-117 · TRAITEMENT (Suivi Chantier)';
  poser(env, d);
  assert.equal(env.ctx.ETAT_JOURNEE(), 'Déclencheur du matin : en place (2 — relancer INSTALLER_JOURNEE)\nDernière feuille : 2026-12-01 à 06:20 — ' + url
    + '\nAvertissement : 1 lecture(s) en échec — la feuille est incomplète : 24-117 · TRAITEMENT (Suivi Chantier)'
    + '\nDernière erreur : 2026-12-01 à 06:21 — La conversion en PDF a échoué (Conversion refusée).');
  assert.equal(env.ctx.RETIRER_JOURNEE(), '2 déclencheur(s) retiré(s)');
  assert.deepEqual(env.etat.declencheurs.map(x => x.fonction), ['AUTRE'], 'seuls ceux du matin');
  assert.equal(docJ(env).installation, null);
  assert.equal(pdfs(env).length, 1, 'les feuilles restent');
  assert.match(env.ctx.ETAT_JOURNEE(), /^Déclencheur du matin : ABSENT — lancer INSTALLER_JOURNEE\nDernière feuille : 2026-12-01 à 06:20/);
  assert.equal(env.ctx.RETIRER_JOURNEE(), '0 déclencheur(s) retiré(s)');
});

test('J3 diagnostic (route et DIAGNOSTIC) : ligne « Feuille de route du matin » d\'après le document commun, jamais ScriptApp', () => {
  const env = serveurJ3('terrain');
  pieger(env);
  const ligne = () => ok(appel(env, 'admin', 'diagnostic', {})).find(l => /^Feuille de route du matin/.test(l.texte));
  assert.deepEqual(ligne(), { ok: false, texte: 'Feuille de route du matin : jamais préparée — AUCUN DÉCLENCHEUR : lancer INSTALLER_JOURNEE dans AutoPilot Terrain' });
  poser(env, { installation: INSTALLATION, dernier: null, erreur: null });
  assert.deepEqual(ligne(), { ok: true, texte: 'Feuille de route du matin : jamais préparée (déclencheur posé dans AutoPilot Terrain)' });
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj: '2026-12-01', heure: '06:12' }, erreur: null });
  assert.deepEqual(ligne(), { ok: true, texte: 'Feuille de route du matin : dernière le 2026-12-01 à 06:12 (déclencheur posé dans AutoPilot Terrain)' });
  poser(env, { installation: INSTALLATION, dernier: { id: 'f1', url: 'https://drive.google.com/file/d/f1', auj: '2026-11-30', heure: '06:12' }, erreur: { auj: '2026-12-01', heure: '06:05', message: 'Drive injoignable' } });
  assert.deepEqual(ligne(), { ok: false, texte: 'Feuille de route du matin : dernière le 2026-11-30 à 06:12 (déclencheur posé dans AutoPilot Terrain) — dernier échec le 2026-12-01 à 06:05 : Drive injoignable' });
  assert.match(env.ctx.DIAGNOSTIC(), /\n✗ Feuille de route du matin : dernière le 2026-11-30/);
  assert.equal(env.scriptApp, 0, 'jamais ScriptApp');
});

test('J3 Bureau et Terrain sur le même Drive : journee.etat identique ; Bureau prépare sans ScriptApp et lit l\'installation de Terrain', () => {
  const ter = serveurJ3('terrain');
  const a = affaire(ter, '24-117', 'STEP', ['Traitement']);
  action(ter, '24-117', a.Traitement, 'Tableau TGBT', { echeance: '2026-12-01' });
  ter.ctx.INSTALLER_JOURNEE();
  const bur = environnement(fichiersServeur('bureau'));
  bur.etat.maintenant = MARDI;
  for (const k of ['AP2_RACINE_ID', 'AP2_PROPRIETAIRE']) bur.script.setProperty(k, ter.script.getProperty(k));
  pieger(bur);
  const e1 = ok(appel(ter, 'journee', 'etat', {})), e2 = ok(appel(bur, 'journee', 'etat', {}));
  assert.deepEqual(e2, e1);
  assert.deepEqual([e1.installee, e1.cible, e1.aujourdhui.heure], [true, 'terrain', '06:20']);
  assert.equal(bur.ctx.ETAT_JOURNEE().split('\n')[0], 'Déclencheur du matin : posé dans AutoPilot Terrain');
  // PREPARER_JOURNEE à la main dans Bureau : remplace la feuille du jour, Terrain la voit
  bur.etat.maintenant = MARDI + 10 * 60e3;
  bur.activer();
  assert.match(bur.ctx.PREPARER_JOURNEE(), /^Feuille de route 2026-12-01 : 1 ligne\(s\) sur 1 projet\(s\)/);
  ter.activer();
  assert.equal(ok(appel(ter, 'journee', 'etat', {})).aujourdhui.heure, '06:30');
  assert.deepEqual(ok(appel(bur, 'journee', 'etat', {})), ok(appel(ter, 'journee', 'etat', {})));
  assert.equal(pdfs(ter).length, 1, 'une seule feuille du jour');
  assert.equal(bur.scriptApp, 0);
});

test('J3 égalité écran / PDF : mêmes compteurs, projets, aperçu et projets qui dorment entre donnees_ (serveur) et AP2.journee.projets (banc navigateur)', async () => {
  const srv = serveurBanc();   // 24-117 · TRAITEMENT (deux actions sans échéance), vrai serveur
  const env = srv.env, jour = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  const auj = jour(0), maintenant = Date.parse(auj + 'T12:00:00Z');
  // un projet qui dort : actions écrites il y a 40 jours, rien depuis
  env.etat.maintenant = Date.now() - 40 * 864e5;
  const u = affaire(env, '25-031', 'Usine d\'eau', ['Filtration', 'Boues']);
  action(env, '25-031', u.Boues, 'Purge du silo', { responsable: 'Paul' });
  env.etat.maintenant = null;
  const t = srv.prj;
  action(env, '24-117', t, 'Câblage P-301 inversé', { responsable: 'Thomas', echeance: jour(-3) });
  action(env, '24-117', t, 'Essais boucle FT-201', { responsable: 'Damien', echeance: jour(0) });
  action(env, '24-117', t, 'Fin de course V-410', { responsable: 'Thomas', echeance: jour(1) });
  action(env, '24-117', t, 'Remise du dossier', { echeance: jour(2) });
  action(env, '24-117', t, 'Revue des schémas', { responsable: 'paul', echeance: jour(7) });
  const v = action(env, '24-117', t, 'Échelle LT-101', { responsable: 'Damien', echeance: jour(-1) });
  ok(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: t, rev: v.rev, operation: 'modifierAction', id: v.actions[v.actions.length - 1].id, champs: { statut: 'a-valider' } }));
  action(env, '25-031', u.Filtration, 'Lavage des filtres', { responsable: 'Damien', echeance: jour(0) });
  const fiche = ok(appel(env, 'interventions', 'appliquer', { code: '24-117', projet: t, rev: 0, operation: 'creerFiche', date: auj, numero: 'INT-2026-001', creeLe: new Date().toISOString(), titre: 'Pompe P-12' }));
  ok(appel(env, 'interventions', 'appliquer', { code: '24-117', projet: t, rev: fiche.rev, operation: 'modifierFiche', id: fiche.fiches[0].id, champs: { statut: 'a-suivre', alerte: 'Joint à changer' } }));
  const o = await ouvert(srv, { noyau: ['noyau/journee.js'] });
  const ctx = { affaire: () => '', domaine: () => true };
  const navigateur = o.AP2.journee.projets(ctx), serveurP = env.ctx.Journee_.donnees_();
  const e = { auj, maintenant, qui: '', affaire: '', suivis: { interventions: true, essais: false } };
  const mN = j(o.ctx.JOURNEE_.modele(Object.assign({ quand: 'écran', projets: navigateur }, e)));
  const mS = j(env.ctx.JOURNEE_.modele(Object.assign({ quand: 'Préparée automatiquement à 06:00', projets: serveurP }, e)));
  for (const k of ['compteurs', 'projets', 'plusLoin', 'dormants', 'illisibles', 'illisiblesModules']) assert.deepEqual(mS[k], mN[k], k);
  // le jeu couvre chaque rubrique : le test compare vraiment quelque chose
  assert.deepEqual(mS.compteurs, { retard: 1, jour: 2, demain: 1, apres: 1, avalider: 1, essais: null, interv: 1 });
  assert.deepEqual(mS.projets.map(p => p.nom), ['24-117 · TRAITEMENT', '25-031 · FILTRATION']);
  assert.equal(mS.plusLoin.length, 1);
  assert.deepEqual(mS.dormants.map(d => [d.projet, d.ouvertes]), [['25-031 · BOUES', 1]]);
  assert.deepEqual(j(navigateur).map(p => p.libelle), j(serveurP).map(p => p.libelle), 'mêmes projets, même ordre');
  // le PDF préparé au serveur porte les mêmes lignes que la version à jour faite sur l'appareil
  const lignes = (m) => m.projets.flatMap(p => p.lignes.map(l => p.nom + ' | ' + l.etiquette + ' | ' + l.quoi + ' | ' + l.qui + ' | ' + l.quand));
  assert.deepEqual(lignes(mS), lignes(mN));
});
