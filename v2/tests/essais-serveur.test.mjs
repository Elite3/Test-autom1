// Serveur des Essais (Essais.gs par DocProjet_, règles ESSAIS_) contre le faux Apps Script : document par projet, ops
// idempotentes, journal, fusion par champ, droits, photos à deux niveaux (étude, essai), fichier partagé par une copie,
// préchargement (affaires.tout et lireAffaire_).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { environnement, fichiersServeur } from './faux-gas.mjs';

const appel = (env, d, a, x) => JSON.parse(JSON.stringify(env.ctx.rpc({ d, a, x })));
const JPEG = 'data:image/jpeg;base64,' + Buffer.from('faux jpeg ÿØÿ').toString('base64');
const PRJ = 'prj-projet-traitement';
function installe(cible = 'terrain') {
  const env = environnement(fichiersServeur(cible));
  env.ctx.INSTALLER();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Traitement', op: 'op-projet-traitement' });
  return env;
}
const ess = (env, a, x) => appel(env, 'essais', a, { code: '24-117', projet: PRJ, ...x });
const lire = (env) => ess(env, 'lire', {}).r;
/** Écrit une op sur la révision actuelle (ou celle donnée) ; rend la réponse. */
const op = (env, opId, x, rev) => ess(env, 'appliquer', { rev: rev === undefined ? lire(env).rev : rev, op: opId, ...x });
function dossierAff(env, ...chemin) {
  let d = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID')).getFoldersByName('Affaires').next().getFoldersByName('24-117').next();
  for (const n of chemin) d = d.getFoldersByName(n).next();
  return d;
}
const vivants = d => d.fichiers.filter(f => !f.corbeille);
const journal = env => appel(env, 'affaires', 'journal', { code: '24-117' }).r;
/** Campagne cmp-ess-c1, points pt-ess-p1 et pt-ess-p2, essai ess-ess-e1 (sur pt-ess-p1) avec deux critères cri-ess-k1 et cri-ess-k2. */
function avecCampagne(env) {
  op(env, 'op-ess-c1', { operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-30T08:00:00.000Z' });
  op(env, 'op-ess-p1', { operation: 'creerPoint', campagne: 'cmp-ess-c1', titre: 'Arrêt d\'urgence' });
  op(env, 'op-ess-p2', { operation: 'creerPoint', campagne: 'cmp-ess-c1', titre: 'Porte' });
  op(env, 'op-ess-e1', { operation: 'creerEssai', point: 'pt-ess-p1', date: '2026-12-01' });
  op(env, 'op-ess-k1', { operation: 'creerCritere', essai: 'ess-ess-e1' });
  return op(env, 'op-ess-k2', { operation: 'creerCritere', essai: 'ess-ess-e1' }).r;
}

test('essais : document vide avant la première écriture, création à la première op, révision, op rejouée une seule fois, journal de l\'affaire', () => {
  const env = installe();
  const v = lire(env);
  assert.deepEqual(v, { format: 'autopilot2-essais', version: 1, rev: 0, affaire: '24-117', projet: PRJ, campagnes: [] });
  assert.equal(dossierAff(env).getFilesByName('essais-' + PRJ + '.json').hasNext(), false, 'rien d\'écrit par une lecture');
  const x = { rev: 0, op: 'op-cmp-0001', operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: '2026-11-30T08:00:00.000Z' };
  const r = ess(env, 'appliquer', x);
  assert.equal(r.ok, true, r.message);
  assert.equal(r.r.rev, 1);
  assert.deepEqual(r.r.campagnes.map(c => [c.id, c.nom]), [['cmp-cmp-0001', 'FAT armoire TE-01']]);
  assert.equal(r.r.modifie.par, 'damien@exemple.fr');
  const r2 = ess(env, 'appliquer', x);
  assert.equal(r2.ok, true, 'renvoi après une réponse perdue : accepté…');
  assert.equal(r2.r.rev, 1, '…sans rien réappliquer');
  assert.equal(lire(env).campagnes.length, 1);
  assert.equal(journal(env)[0].quoi, 'Essais ' + PRJ + ' · Campagne « FAT armoire TE-01 » créée');
  assert.ok(dossierAff(env).getFilesByName('essais-' + PRJ + '.json').hasNext(), 'Affaires/24-117/essais-<prj>.json');
  // la même route existe dans Bureau
  const b = installe('bureau');
  assert.equal(ess(b, 'appliquer', x).ok, true);
});

test('essais : ids et réf. dérivés de l\'op, refus de saisie (SAISIE), ajouterPhoto refusée sans image, op inconnue, projet absent', () => {
  const env = installe();
  avecCampagne(env);
  const d = lire(env);
  assert.deepEqual(d.campagnes[0].points.map(p => [p.id, p.ref]), [['pt-ess-p1', 'P001'], ['pt-ess-p2', 'P002']]);
  assert.deepEqual(d.campagnes[0].points[0].essais[0].criteres.map(c => c.id), ['cri-ess-k1', 'cri-ess-k2']);
  const s = op(env, 'op-refus01', { operation: 'creerEssai', point: 'pt-ess-p1', verdict: 'reserve', motif: '' });
  assert.deepEqual([s.ok, s.code, s.message], [false, 'SAISIE', 'Le motif est obligatoire.']);
  assert.equal(op(env, 'op-refus02', { operation: 'ajouterPhoto', id: 'pt-ess-p1', legende: '' }).code, 'REQUETE', 'une photo s\'envoie avec son image');
  assert.equal(op(env, 'op-refus03', { operation: 'importerCampagnes', campagnes: [] }).code, 'SAISIE');
  assert.equal(op(env, 'op-refus04', { operation: 'modifier', id: 'pt-ess-p1', champs: { ref: 'P999' } }).code, 'SAISIE');
  assert.equal(appel(env, 'essais', 'appliquer', { code: '24-117', projet: 'prj-inconnu-x', rev: 0, op: 'op-refus05', operation: 'creerCampagne' }).code, 'ABSENT');
  assert.equal(lire(env).rev, d.rev, 'rien d\'écrit');
});

test('essais, fusion par champ : deux appareils mesurent deux critères du même essai (ou deux points) → pas de conflit ; même champ → CONFLIT, rien d\'écrasé', () => {
  const env = installe();
  const vu = avecCampagne(env).rev;
  const a = op(env, 'op-appA-001', { operation: 'modifier', id: 'cri-ess-k1', champs: { mesure: '12' }, avant: { mesure: '' } }, vu);
  assert.equal(a.ok, true, a.message);
  const b = op(env, 'op-appB-001', { operation: 'modifier', id: 'cri-ess-k2', champs: { mesure: '7' }, avant: { mesure: '' } }, vu);
  assert.equal(b.ok, true, 'révision dépassée mais autre critère : fusionné (' + b.message + ')');
  const c = op(env, 'op-appB-002', { operation: 'modifier', id: 'pt-ess-p2', champs: { titre: 'Porte avant' }, avant: { titre: 'Porte' } }, vu);
  assert.equal(c.ok, true, 'autre point : fusionné');
  const v = op(env, 'op-appB-003', { operation: 'creerEssai', point: 'pt-ess-p2', date: '2026-12-01', verdict: 'ok' }, vu);
  assert.equal(v.ok, true, 'verdict rapide pendant qu\'un collègue mesure : fusionné');
  const k = op(env, 'op-appB-004', { operation: 'modifier', id: 'cri-ess-k1', champs: { mesure: '13' }, avant: { mesure: '' } }, vu);
  assert.equal(k.code, 'CONFLIT', 'même mesure à deux valeurs');
  const d = lire(env);
  assert.deepEqual(d.campagnes[0].points[0].essais[0].criteres.map(x => x.mesure), ['12', '7'], 'la mesure du premier gardée');
  assert.equal(d.campagnes[0].points[1].titre, 'Porte avant');
  assert.equal(d.campagnes[0].points[0].essais[0].modifie.par, 'damien@exemple.fr', 'R14 : modifie posé sur l\'essai par une op de critère');
  assert.equal(op(env, 'op-appB-005', { operation: 'modifier', id: 'cri-ess-k1', champs: { mesure: '12' }, avant: { mesure: '' } }, vu).ok, true, 'déjà la valeur voulue : rien ne diffère');
  // élément supprimé entre-temps : conflit (la saisie n'est pas perdue en silence) ; suppression des deux côtés : acceptée
  const vu2 = lire(env).rev;
  op(env, 'op-appA-002', { operation: 'supprimerPoint', id: 'pt-ess-p2' }, vu2);
  assert.equal(op(env, 'op-appB-006', { operation: 'modifier', id: 'pt-ess-p2', champs: { titre: 'x' }, avant: { titre: 'Porte avant' } }, vu2).code, 'CONFLIT');
  assert.equal(op(env, 'op-appB-007', { operation: 'creerEssai', point: 'pt-ess-p2' }, vu2).code, 'CONFLIT', 'parent supprimé');
  const rev = lire(env).rev, n = journal(env).length;
  const s = op(env, 'op-appB-008', { operation: 'supprimerPoint', id: 'pt-ess-p2' }, vu2);
  assert.equal(s.ok, true, 'supprimé des deux côtés (' + s.message + ')');
  assert.deepEqual([s.r.rev, lire(env).rev, journal(env).length], [rev, rev, n], 'sans effet : ni révision ni ligne au journal');
});

test('essais, droits : le rôle lecture lit mais n\'écrit pas (appliquer, envoyerPhoto)', () => {
  const env = installe();
  avecCampagne(env);
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'lecteur@exemple.fr';
  assert.equal(ess(env, 'lire', {}).ok, true);
  assert.equal(op(env, 'op-lect-001', { operation: 'creerPoint', campagne: 'cmp-ess-c1' }).code, 'ACCES');
  assert.equal(ess(env, 'envoyerPhoto', { rev: 6, op: 'op-lect-002', id: 'pt-ess-p1', legende: '', donnees: JPEG }).code, 'ACCES');
});

test('essais, photos : étude d\'un point et essai dans Affaires/24-117/Essais/Photos, renvoi sans doublon, relecture, légende = nom, point disparu', () => {
  const env = installe();
  let d = avecCampagne(env);
  const x = { rev: d.rev, op: 'op-ph-etude01', id: 'pt-ess-p1', legende: 'Plaque : signalétique', donnees: JPEG };
  const p = ess(env, 'envoyerPhoto', x);
  assert.equal(p.ok, true, p.message);
  const ph = p.r.campagnes[0].points[0].etude.photos[0];
  assert.deepEqual([ph.id, ph.legende, !!ph.fichier], ['pho-ph-etude01', 'Plaque : signalétique', true]);
  const q = ess(env, 'envoyerPhoto', { rev: p.r.rev, op: 'op-ph-essai01', id: 'ess-ess-e1', legende: 'Mesure', donnees: JPEG });
  assert.equal(q.ok, true, q.message);
  assert.equal(q.r.campagnes[0].points[0].essais[0].photos[0].id, 'pho-ph-essai01');
  const photos = dossierAff(env, 'Essais', 'Photos');
  assert.deepEqual(vivants(photos).map(f => f.nom).sort(), ['pho-ph-essai01 - Mesure.jpg', 'pho-ph-etude01 - Plaque signalétique.jpg']);
  assert.equal(ess(env, 'envoyerPhoto', x).r.campagnes[0].points[0].etude.photos.length, 1, 'renvoi : pas de doublon');
  assert.equal(vivants(photos).length, 2);
  assert.equal(ess(env, 'lirePhoto', { photo: 'pho-ph-essai01' }).r.donnees, JPEG);
  const l = op(env, 'op-ph-leg001', { operation: 'legenderPhoto', id: 'ess-ess-e1', photo: 'pho-ph-essai01', legende: 'Après réglage' });
  assert.equal(l.ok, true, l.message);
  assert.ok(vivants(photos).some(f => f.nom === 'pho-ph-essai01 - Après réglage.jpg'), 'légende = nom du fichier');
  assert.equal(ess(env, 'envoyerPhoto', { rev: 0, op: 'op-ph-absent1', id: 'pt-absent', legende: '', donnees: JPEG }).code, 'CONFLIT', 'point disparu : pas de fusion');
  assert.equal(ess(env, 'envoyerPhoto', { rev: lire(env).rev, op: 'op-ph-absent2', id: 'cmp-ess-c1', legende: '', donnees: JPEG }).code, 'SAISIE', 'une campagne ne porte pas de photo');
  assert.equal(vivants(photos).length, 2, 'aucun fichier laissé');
  assert.equal(journal(env).find(e => e.op === 'op-ph-etude01').quoi, 'Essais ' + PRJ + ' · Photo ajoutée à l’étude du point P001 : Plaque : signalétique');
});

test('essais, suppressions : un point, un essai, une campagne emportent les fichiers de leurs photos (corbeille Drive)', () => {
  const env = installe();
  let d = avecCampagne(env);
  for (const [o, id] of [['op-sp-photo01', 'pt-ess-p1'], ['op-sp-photo02', 'ess-ess-e1'], ['op-sp-photo03', 'pt-ess-p2']]) d = ess(env, 'envoyerPhoto', { rev: d.rev, op: o, id, legende: '', donnees: JPEG }).r;
  const photos = dossierAff(env, 'Essais', 'Photos');
  assert.equal(vivants(photos).length, 3);
  assert.equal(op(env, 'op-sp-supE01', { operation: 'supprimerEssai', id: 'ess-ess-e1' }).ok, true);
  assert.deepEqual(vivants(photos).map(f => f.nom).sort(), ['pho-sp-photo01.jpg', 'pho-sp-photo03.jpg'], 'photo de l\'essai à la corbeille');
  assert.equal(op(env, 'op-sp-supP01', { operation: 'supprimerPoint', id: 'pt-ess-p1' }).ok, true);
  assert.deepEqual(vivants(photos).map(f => f.nom), ['pho-sp-photo03.jpg']);
  assert.equal(op(env, 'op-sp-supC01', { operation: 'supprimerCampagne', id: 'cmp-ess-c1' }).ok, true);
  assert.equal(vivants(photos).length, 0, 'campagne supprimée : tous ses fichiers');
});

test('essais, fichier partagé par une copie (⎘, Q7) : jamais mis à la corbeille tant qu\'une photo le cite, même par la trace d\'un collègue', () => {
  const env = installe();
  let d = avecCampagne(env);
  d = ess(env, 'envoyerPhoto', { rev: d.rev, op: 'op-fp-photo01', id: 'pt-ess-p1', legende: 'Plaque', donnees: JPEG }).r;
  const photos = dossierAff(env, 'Essais', 'Photos');
  const fichier = d.campagnes[0].points[0].etude.photos[0].fichier;
  const r = op(env, 'op-fp-dupli01', { operation: 'dupliquerPoint', id: 'pt-ess-p1' });
  assert.equal(r.ok, true, r.message);
  const copie = r.r.campagnes[0].points[2];
  assert.deepEqual([copie.ref, copie.statut, copie.etude.photos.length], ['P003', 'draft', 1]);
  assert.deepEqual([copie.etude.photos[0].fichier, copie.etude.photos[0].origine], [fichier, 'pho-fp-photo01'], 'même fichier Drive, photo neuve');
  assert.equal(vivants(photos).length, 1, 'aucun fichier copié');
  assert.equal(ess(env, 'lirePhoto', { photo: copie.etude.photos[0].id }).r.donnees, JPEG, 'la copie se lit par le fichier partagé');
  // la photo d'origine retirée : le fichier reste (la copie le cite)
  const s = op(env, 'op-fp-retir01', { operation: 'retirerPhoto', id: 'pt-ess-p1', photo: 'pho-fp-photo01' });
  assert.equal(s.ok, true, s.message);
  assert.equal(s.r.avertissement, 'Photo retirée du point, mais son fichier reste dans Drive : il sert encore à la copie d\'un point (⎘).', 'la fenêtre ✕ l\'annonce : un message le précise');
  assert.equal(vivants(photos).length, 1, 'fichier gardé tant que la copie le cite');
  // un collègue (pas propriétaire du fichier) supprime la copie : le fichier n'est plus cité → trace pour damien
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  const t = op(env, 'op-fp-supCp1', { operation: 'supprimerPoint', id: copie.id });
  assert.equal(t.ok, true, t.message);
  assert.match(t.r.avertissement, /Photo retirée du point, mais son fichier reste dans Drive : seul damien@exemple\.fr/);
  assert.equal(t.r.photosARetirer.length, 1);
  // la trace ne fait jamais jeter un fichier encore cité (par une autre photo, sous un autre id)
  env.etat.email = 'damien@exemple.fr';
  const doc = lire(env);
  doc.campagnes[0].points[1].etude.photos.push({ id: 'pho-autre-ref1', legende: '', fichier, par: 'damien@exemple.fr', le: doc.modifie.le });
  env.ctx.Stockage_.ecrireJson(env.ctx.Affaires_.dossierDe_('24-117'), 'essais-' + PRJ + '.json', doc);
  const u = op(env, 'op-fp-saisie1', { operation: 'modifier', id: 'pt-ess-p1', champs: { categorie: 'Sécurité' } });
  assert.equal(u.ok, true, u.message);
  assert.deepEqual(u.r.photosARetirer, [], 'trace levée : le fichier est de nouveau cité');
  assert.equal(vivants(photos).length, 1, 'fichier gardé');
  // plus aucune photo ne le cite : il part à la corbeille (son propriétaire écrit)
  assert.equal(op(env, 'op-fp-retir02', { operation: 'retirerPhoto', id: 'pt-ess-p2', photo: 'pho-autre-ref1' }).ok, true);
  assert.equal(vivants(photos).length, 0);
});

test('essais, fichier gardé pour une copie (⎘) : la suppression le dit (une ou plusieurs photos) ; sans copie, rien à dire', () => {
  const env = installe();
  let d = avecCampagne(env);
  for (const o of ['op-fc-photo01', 'op-fc-photo02']) d = ess(env, 'envoyerPhoto', { rev: d.rev, op: o, id: 'pt-ess-p1', legende: '', donnees: JPEG }).r;
  assert.equal(op(env, 'op-fc-dupli01', { operation: 'dupliquerPoint', id: 'pt-ess-p1' }).ok, true);
  d = ess(env, 'envoyerPhoto', { rev: lire(env).rev, op: 'op-fc-photo03', id: 'pt-ess-p1', legende: '', donnees: JPEG }).r;
  const seule = op(env, 'op-fc-retir03', { operation: 'retirerPhoto', id: 'pt-ess-p1', photo: 'pho-fc-photo03' });
  assert.equal(seule.ok, true, seule.message);
  assert.equal(seule.r.avertissement, undefined, 'photo sans copie : à la corbeille, sans message');
  const t = op(env, 'op-fc-supP01', { operation: 'supprimerPoint', id: 'pt-ess-p1' });
  assert.equal(t.ok, true, t.message);
  assert.equal(t.r.avertissement, '2 photos retirées du point, mais leurs fichiers restent dans Drive : ils servent encore à la copie d\'un point (⎘).');
  assert.equal(vivants(dossierAff(env, 'Essais', 'Photos')).length, 2);
});

test('essais, préchargement : affaires.tout rend les essais de chaque projet (vide sans fichier), un listage par affaire, une lecture par fichier existant ; lireAffaire_ aussi', () => {
  const env = installe();
  avecCampagne(env);
  const p2 = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 2, nom: 'Boues', op: 'op-projet-boues' }).r.projets[1].id;
  appel(env, 'affaires', 'creer', { code: '25-001', nom: 'Usine' });
  env.etat.appels = {};
  const t = appel(env, 'affaires', 'tout').r;
  assert.equal(t.essais['essais:24-117/' + PRJ].campagnes[0].nom, 'FAT armoire TE-01');
  assert.deepEqual(t.essais['essais:24-117/' + p2], { format: 'autopilot2-essais', version: 1, rev: 0, affaire: '24-117', projet: p2, campagnes: [] }, 'projet sans essai : document vide, l\'appareil le sait chargé');
  assert.equal(env.etat.appels.getFiles, 2, 'un listage par affaire (pas de recherche par document)');
  assert.equal(env.etat.appels.getBlob, 1 + 2 + 1, 'index, 2 affaire.json, 1 essais (ni chantier ni interventions écrits ici)');
  assert.ok((env.etat.appels.getFilesByName || 0) <= 4, 'seulement les dossiers : ' + env.etat.appels.getFilesByName);
  // lireAffaire_ (feuille de route du matin) : même lecture
  const r = env.ctx.Affaires_.lireAffaire_(env.ctx.Affaires_.dossierAffaires_(), '24-117');
  assert.deepEqual(JSON.parse(JSON.stringify(r.projets.map(x => [x.projet.id, x.essais.campagnes.length]))), [[PRJ, 1], [p2, 0]]);
  // un document illisible : la garde le reçoit sous le module « essais »
  dossierAff(env).getFilesByName('essais-' + PRJ + '.json').next().setContent('{ abîmé');
  const vus = [];
  const g = env.ctx.Affaires_.lireAffaire_(env.ctx.Affaires_.dossierAffaires_(), '24-117', (f, m, p) => { try { return f(); } catch (e) { vus.push(m + ':' + p.id); return null; } });
  assert.deepEqual(vus, ['essais:' + PRJ]);
  assert.equal(g.projets[0].essais, null);
});

test('essais, dépôt du dossier complet (E6) : Essais/Dossier complet, nom v19, même révision le même jour remplacée, autre jour ou autre campagne gardés, ancien d\'un collègue gardé, refus explicites', () => {
  const env = installe();
  avecCampagne(env);
  const n = journal(env).length, rev = lire(env).rev;
  const dep = x => ess(env, 'deposer', { genre: 'dossier', campagne: 'cmp-ess-c1', campagneNom: 'FAT armoire TE-01', revision: 'B', jour: '2026-12-01', html: '<h1>Dossier</h1><script>alert(1)</script>', ...x });
  const r1 = dep({});
  assert.equal(r1.ok, true, r1.message);
  assert.equal(r1.r.nom, 'essais-FAT-armoire-TE-01-revB-2026-12-01.pdf');
  const dossier = dossierAff(env, 'Essais', 'Dossier complet');
  const f1 = dossier.fichiers.find(f => f.id === r1.r.fichier);
  assert.equal(f1.description, 'autopilot2:essais:' + PRJ + ':cmp-ess-c1');
  assert.doesNotMatch(String(f1.contenu.contenu || f1.contenu), /<script/, 'scripts retirés');
  assert.equal(r1.r.avertissement, undefined);
  assert.deepEqual([lire(env).rev, journal(env).length], [rev, n], 'rien d\'écrit dans le document des campagnes ni au journal');
  // même révision le même jour (A11) : remplacée ; un autre jour : un autre fichier ; une autre campagne du même nom : non touchée
  dep({});
  assert.deepEqual(vivants(dossier).map(f => f.nom), [r1.r.nom], 'rejouable sans doublon');
  assert.equal(dep({ jour: '2026-12-02' }).r.nom, 'essais-FAT-armoire-TE-01-revB-2026-12-02.pdf');
  dep({ campagne: 'cmp-autre-c2' });
  assert.equal(vivants(dossier).length, 3, 'autre jour et campagne homonyme : gardés');
  // sans révision diffusée (📤 Archiver avant toute diffusion) : « revA » (A12) ; nom long, blancs et interdits
  assert.equal(dep({ revision: '' }).r.nom, 'essais-FAT-armoire-TE-01-revA-2026-12-01.pdf');
  assert.equal(dep({ campagneNom: '  Essais  de  la  porte : côté A/B  ' }).r.nom, 'essais-Essais-de-la-porte---côté-A-B-revB-2026-12-01.pdf');
  assert.equal(dep({ campagneNom: 'x'.repeat(60) }).r.nom, 'essais-' + 'x'.repeat(40) + '-revB-2026-12-01.pdf', '40 caractères du nom');
  // ancien dossier déposé par un collègue : il reste, le nouveau est créé, la réponse le dit
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture', 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'tech@exemple.fr';
  const r3 = dep({});
  assert.equal(r3.ok, true, r3.message);
  assert.equal(r3.r.avertissement, 'Ancien PDF laissé dans Dossier complet : seul damien@exemple.fr peut le retirer.');
  assert.equal(vivants(dossier).filter(f => f.nom === r1.r.nom && f.description.endsWith(':cmp-ess-c1')).length, 2);
  env.etat.email = 'lecteur@exemple.fr';
  assert.equal(dep({ jour: '2026-12-04' }).code, 'ACCES', 'rôle lecture : pas de dépôt (relecture seulement)');
  env.etat.email = 'damien@exemple.fr';
  // refus
  assert.equal(dep({ jour: '01/12/2026' }).code, 'SAISIE');
  assert.equal(dep({ genre: 'fiche' }).code, 'SAISIE');
  assert.equal(dep({ revision: 'b2' }).code, 'SAISIE');
  assert.equal(dep({ html: '' }).code, 'SAISIE');
  assert.match(dep({ html: 'x'.repeat(25 * 1024 * 1024 + 1) }).message, /document trop lourd \(plus de 25 Mo\) : retirer des photos/);
  env.etat.pdfRefuse = true;
  const k = dep({ jour: '2026-12-05' });
  env.etat.pdfRefuse = false;
  assert.equal(k.code, 'CONVERSION');
  assert.equal(vivants(dossier).filter(f => /2026-12-05/.test(f.nom)).length, 0, 'conversion refusée : rien de déposé');
  assert.equal(appel(env, 'essais', 'deposer', { code: '24-117', projet: 'prj-inconnu-x', genre: 'dossier', jour: '2026-12-01', html: '<p>x</p>' }).code, 'ABSENT');
  const aff = appel(env, 'affaires', 'lire', { code: '24-117' }).r;
  appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: aff.rev, projet: PRJ, op: 'op-arch-traitement' });
  const a = dep({ jour: '2026-12-06' });
  assert.deepEqual([a.code, a.message], ['ARCHIVE', 'le projet « TRAITEMENT » est archivé : rien n’est déposé dans le Drive'], 'projet archivé : pas de dépôt (v19)');
  // la même route existe dans Bureau
  const b = installe('bureau');
  avecCampagne(b);
  assert.equal(ess(b, 'deposer', { genre: 'dossier', campagneNom: 'FAT', revision: 'A', jour: '2026-12-01', html: '<p>x</p>' }).ok, true);
});
