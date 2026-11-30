import { test } from 'node:test';
import assert from 'node:assert/strict';
import { environnement, fichiersServeur, sha256 } from './faux-gas.mjs';

function installe(cible = 'bureau') {
  const env = environnement(fichiersServeur(cible));
  env.ctx.INSTALLER();
  return env;
}
// JSON aller-retour : les objets du contexte vm n'ont pas les prototypes de Node (comparaison stricte).
const appel = (env, d, a, x) => JSON.parse(JSON.stringify(env.ctx.rpc({ d, a, x })));

/** Dépose une version d'interface minimale et l'active. */
function deposerVersion(env, version, fichiers, cible = 'bureau', dossierCible = cible) {
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const base = racine.getFoldersByName('_app').next().getFoldersByName(dossierCible).next();
  const v = base.createFolder('v' + version);
  const m = { format: 'autopilot2-manifeste', version, cible, serveurMin: '2.0.0', coquille: 'coquille.html',
    noyau: { css: ['ui.css'], js: ['noyau.js'] }, domaines: [], fichiers: {} };
  for (const [n, t] of Object.entries(fichiers)) { v.createFile(n, t); m.fichiers[n] = sha256(t); }
  v.createFile('manifest.json', JSON.stringify(m));
  return v;
}
const VERSION_MINI = {
  'coquille.html': '<style>/*@NOYAU_CSS@*/</style><script>/*@AMORCE@*/</script><script>/*@NOYAU_JS@*/</script>',
  'ui.css': 'body{color:red}', 'noyau.js': 'console.log("é")'
};

test('installation : propriétaire enregistré et admin, arborescence créée', () => {
  const env = installe();
  assert.equal(env.script.getProperty('AP2_PROPRIETAIRE'), 'damien@exemple.fr');
  const r = appel(env, 'session', 'moi');
  assert.equal(r.ok, true);
  assert.equal(r.r.role, 'admin');
  assert.equal(r.r.cible, 'bureau');
});

test('INSTALLER ne peut pas être relancé par un autre compte', () => {
  const env = installe();
  env.etat.email = 'intrus@exemple.fr';
  assert.throws(() => env.ctx.INSTALLER(), /réservé au propriétaire/);
});

test('Bureau et Terrain retrouvent le même dossier AutoPilot v2', () => {
  const env = installe('bureau');
  const id = env.script.getProperty('AP2_RACINE_ID');
  env.script.deleteProperty('AP2_RACINE_ID');
  env.ctx.INSTALLER();
  assert.equal(env.script.getProperty('AP2_RACINE_ID'), id);
});

test('rpc : action inconnue, domaine inconnu, fonction privée refusés', () => {
  const env = installe();
  assert.equal(appel(env, 'affaires', 'supprimerTout').code, 'INCONNUE');
  assert.equal(appel(env, 'routes_', 'x').code, 'INCONNUE');
  assert.equal(appel(env, 'affaires', 'toString').code, 'INCONNUE');
  assert.equal(appel(env, 'affaires', '__proto__').code, 'INCONNUE');
  assert.equal(env.ctx.rpc(null).code, 'REQUETE');
  assert.equal(appel(env, 'affaires', 'liste', [1]).code, 'REQUETE');
});

test('droits : sans rôle aucun accès ; lecture ne peut pas écrire ; admin réservé', () => {
  const env = installe();
  env.etat.email = 'inconnu@exemple.fr';
  assert.equal(appel(env, 'affaires', 'liste').code, 'ACCES');
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'Lecteur@Exemple.fr': 'lecture', 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'lecteur@exemple.fr';
  assert.equal(appel(env, 'affaires', 'liste').ok, true);
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' }).code, 'ACCES');
  env.etat.email = 'tech@exemple.fr';
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' }).ok, true);
  assert.equal(appel(env, 'admin', 'roles').code, 'ACCES');
});

test('affaires : création, index, unicité, validation', () => {
  const env = installe();
  const c = appel(env, 'affaires', 'creer', { code: ' 24-117 ', nom: 'STEP Lyon-Sud', client: 'Métropole' });
  assert.equal(c.ok, true);
  assert.equal(c.r.code, '24-117');
  assert.equal(c.r.rev, 1);
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'Autre' }).code, 'EXISTE');
  assert.equal(appel(env, 'affaires', 'creer', { code: 'x', nom: 'A' }).code, 'SAISIE');
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-118', nom: '  ' }).code, 'SAISIE');
  appel(env, 'affaires', 'creer', { code: '25-001', nom: 'Usine eau' });
  const l = appel(env, 'affaires', 'liste').r;
  assert.deepEqual(l.map(a => a.code), ['25-001', '24-117']);
  assert.equal(l[1].client, 'Métropole');
});

test('affaires : révision contrôlée, conflit refusé, journal tenu', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  const m = appel(env, 'affaires', 'modifier', { code: '24-117', rev: 1, champs: { site: 'Lyon-Sud' } });
  assert.equal(m.ok, true);
  assert.equal(m.r.rev, 2);
  const conflit = appel(env, 'affaires', 'modifier', { code: '24-117', rev: 1, champs: { site: 'Autre' } });
  assert.equal(conflit.code, 'CONFLIT');
  assert.equal(appel(env, 'affaires', 'lire', { code: '24-117' }).r.site, 'Lyon-Sud');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { rev: 99 } }).code, 'SAISIE');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { statut: 'fini' } }).code, 'SAISIE');
  const p = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 2, nom: 'Lot 2 Traitement' });
  assert.equal(p.ok, true);
  assert.match(p.r.projets[0].id, /^prj-[0-9a-f]{10}$/);
  assert.equal(appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 3, nom: 'lot 2 traitement' }).code, 'EXISTE');
  assert.equal(appel(env, 'affaires', 'liste').r[0].projets, 1);
  const j = appel(env, 'affaires', 'journal', { code: '24-117' }).r;
  assert.deepEqual(j.map(e => e.rev), [3, 2, 1]);
  assert.equal(j[1].quoi, 'Modification : site');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 3, champs: { site: 'Lyon-Sud', nom: 'STEP' } }).code, 'INCHANGE');
});

test('verrou occupé : refus propre, rien écrit', () => {
  const env = installe();
  env.etat.verrouLibre = false;
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' }).code, 'OCCUPE');
  env.etat.verrouLibre = true;
  assert.equal(appel(env, 'affaires', 'liste').r.length, 0);
});

test('apparence : défaut de la cible, liste blanche, propre à chaque utilisateur', () => {
  const env = installe('terrain');
  assert.equal(appel(env, 'apparence', 'lire').r.c, 'cockpit');
  const r = appel(env, 'apparence', 'enregistrer', { c: 'soleil', s: 'pirate', p: 'atkinson' }).r;
  assert.deepEqual([r.c, r.s, r.p], ['soleil', 'moderne', 'atkinson']);
  env.script.setProperty('AP2_ROLE_DEFAUT', 'lecture');
  env.etat.email = 'autre@exemple.fr';
  assert.equal(appel(env, 'apparence', 'lire').r.c, 'cockpit');
});

test('pages : version absente puis activée ; coquille assemblée ; fichier retouché refusé', () => {
  const env = installe();
  assert.match(env.ctx.doGet().contenu, /Aucune version/);
  const v = deposerVersion(env, '2.0.0', VERSION_MINI);
  assert.match(env.ctx.ACTIVER_DERNIERE_VERSION(), /2\.0\.0/);
  const html = env.ctx.doGet().contenu;
  assert.match(html, /body\{color:red\}/);
  assert.match(html, /window\.AP2_AMORCE=\{"version":"2\.0\.0","cible":"bureau"/);
  assert.match(html, /console\.log\("é"\)/);
  assert.equal(appel(env, 'pages', 'fichier', { nom: 'ui.css' }).r, 'body{color:red}');
  assert.equal(appel(env, 'pages', 'fichier', { nom: '../secret' }).code, 'ABSENT');
  // retouche manuelle d'un fichier sur Drive → refus (après vidage du cache)
  v.getFilesByName('noyau.js').next().setContent('alert(1)');
  env.cache.clear();
  assert.equal(appel(env, 'pages', 'fichier', { nom: 'noyau.js' }).code, 'INSTALLATION');
});

test('pages : activation refusée si fichier manquant ou mauvaise cible', () => {
  const env = installe();
  const v = deposerVersion(env, '2.1.0', VERSION_MINI);
  v.getFilesByName('ui.css').next().setTrashed(true);
  assert.match(appel(env, 'admin', 'activer', { version: '2.1.0' }).message, /ui\.css manquant/);
  const terrain = installe('terrain');
  deposerVersion(terrain, '2.0.0', VERSION_MINI, 'bureau', 'terrain');
  assert.match(appel(terrain, 'admin', 'activer', { version: '2.0.0' }).message, /construite pour « bureau »/);
});

test('coquille : un « < » dans les données ne peut pas fermer la balise script', () => {
  const env = installe();
  env.script.setProperty('AP2_ROLES', JSON.stringify({}));
  deposerVersion(env, '2.0.0', VERSION_MINI);
  env.ctx.ACTIVER_DERNIERE_VERSION();
  env.ctx.PropertiesService.getUserProperties().setProperty('ap2.apparence', '{"c":"</script><b>"}');
  assert.doesNotMatch(env.ctx.doGet().contenu, /<\/script><b>/);
});

test('hors ligne : une modification renvoyée avec le même identifiant n\'est appliquée qu\'une fois', () => {
  const env = installe();
  const c1 = appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP', op: 'op-creation-0001' });
  const c2 = appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP', op: 'op-creation-0001' });
  assert.equal(c2.ok, true);
  assert.equal(c2.r.rev, c1.r.rev);
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP', op: 'op-autre-0002' }).code, 'EXISTE');
  const p1 = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Lot 2', op: 'op-projet-0003' });
  // réponse perdue : la file renvoie la même modification avec la même révision de départ
  const p2 = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Lot 2', op: 'op-projet-0003' });
  assert.equal(p2.ok, true);
  assert.equal(p2.r.rev, p1.r.rev);
  assert.equal(p2.r.projets.length, 1);
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117' }).r.length, 2);
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { site: 'x' }, op: 'court' }).code, 'REQUETE');
});

test('préchargement : liste complète + documents des affaires en cours', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  appel(env, 'affaires', 'creer', { code: '25-001', nom: 'Usine' });
  appel(env, 'affaires', 'modifier', { code: '25-001', rev: 1, champs: { statut: 'archivee' } });
  const t = appel(env, 'affaires', 'tout').r;
  assert.equal(t.liste.length, 2);
  assert.deepEqual(Object.keys(t.docs), ['24-117']);
  assert.equal(t.docs['24-117'].nom, 'STEP');
  assert.equal(t.tronque, false);
});

function avecProjet(env) {
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  return appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Traitement', op: 'op-projet-traitement' }).r.projets[0].id;
}

test('chantier : création à la première écriture, révision, op rejouée une seule fois, journal de l\'affaire', () => {
  const env = installe();
  const prj = avecProjet(env);
  assert.equal(prj, 'prj-projet-traitement', 'id de projet dérivé de l\'op');
  const vide = appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r;
  assert.equal(vide.rev, 0);
  const x = { code: '24-117', projet: prj, rev: 0, op: 'op-action-00001', operation: 'ajouterAction', texte: 'Reprendre câblage', responsable: '@Thomas', echeance: '2026-12-01' };
  const r1 = appel(env, 'chantier', 'appliquer', x);
  assert.equal(r1.ok, true);
  assert.equal(r1.r.rev, 1);
  assert.equal(r1.r.actions[0].id, 'act-action-00001');
  assert.equal(r1.r.actions[0].responsable, 'Thomas');
  assert.equal(appel(env, 'chantier', 'appliquer', x).r.actions.length, 1, 'renvoi après réponse perdue : pas de doublon');
  assert.equal(appel(env, 'chantier', 'appliquer', { ...x, op: 'op-action-00002' }).code, 'CONFLIT');
  assert.equal(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 1, op: 'op-action-00003', operation: 'ajouterAction', texte: '' }).code, 'SAISIE');
  assert.equal(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: 'prj-inconnu', rev: 0, operation: 'noter', texte: 'x' }).code, 'ABSENT');
  assert.match(appel(env, 'affaires', 'journal', { code: '24-117' }).r[0].quoi, /Chantier prj-projet-traitement · Action : Reprendre câblage/);
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'lecteur@exemple.fr';
  assert.equal(appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r.actions.length, 1);
  assert.equal(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 1, operation: 'noter', texte: 'x' }).code, 'ACCES');
});

test('préchargement : inclut les chantiers des affaires en cours', () => {
  const env = installe();
  const prj = avecProjet(env);
  appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-note-000001', operation: 'noter', texte: 'Démarrage' });
  const t = appel(env, 'affaires', 'tout').r;
  assert.equal(t.chantiers['chantier:24-117/' + prj].notes[0].texte, 'Démarrage');
});

test('agenda et mails : lecture seule de l\'utilisateur, refus d\'autorisation explicite', () => {
  const env = installe();
  const maintenant = Date.now();
  env.etat.evenements = [{ id: 'e1', titre: 'Réunion 24-117', debut: new Date(maintenant + 3600e3), fin: new Date(maintenant + 7200e3), lieu: 'Saint-Fons' },
    { id: 'e2', titre: 'Trop tard', debut: new Date(maintenant + 40 * 86400e3), fin: new Date(maintenant + 41 * 86400e3) }];
  const ev = appel(env, 'agenda', 'evenements', {}).r;
  assert.deepEqual(ev.map(e => e.titre), ['Réunion 24-117']);
  env.etat.agendaRefuse = true;
  assert.equal(appel(env, 'agenda', 'evenements', {}).code, 'AUTORISATION');
  env.etat.fils = [{ id: 't1', sujet: 'Planning essais 24-117', de: 'client@x.fr', date: new Date(), corps: 'Bonjour, pour la 24-117…' }];
  const m = appel(env, 'mails', 'lies', { codes: ['24-117', 'bad code"', '25-031'] }).r;
  assert.equal(m[0].sujet, 'Planning essais 24-117');
  assert.deepEqual(m[0].codes, ['24-117']);
  assert.match(env.etat.derniereRecherche, /^newer_than:14d \("24-117" OR "25-031"\)$/, 'code invalide écarté de la requête');
  assert.deepEqual(appel(env, 'mails', 'lies', { codes: [] }).r, []);
});

test('compte rendu : émission puis dépôt du PDF sur Drive, rejouable sans doublon', () => {
  const env = installe();
  const prj = avecProjet(env);
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-cr-action01', operation: 'ajouterAction', texte: 'Câblage' }).r;
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-cr-emis0001', operation: 'emettreCR' }).r;
  const cr = r.cr.emis[0];
  assert.equal(cr.numero, 1);
  const d1 = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1><script>alert(1)</script>' });
  assert.equal(d1.ok, true);
  assert.match(d1.r.cr.emis[0].pdf.nom, /^CR1 24-117 prj-projet-traitement \d{4}-\d{2}-\d{2}\.pdf$/);
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const dossierCR = racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Suivi chantier').next().getFoldersByName('CR').next();
  assert.equal(dossierCR.fichiers.length, 1);
  assert.doesNotMatch(dossierCR.fichiers[0].contenu, /<script/);
  appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>' });
  assert.equal(dossierCR.fichiers.length, 1, 'pas de second PDF');
  assert.equal(appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: 'cr-inconnu', html: '<p>x</p>' }).code, 'ABSENT');
});

test('photos : dépôt Drive avec l\'image, renvoi sans doublon, relecture, légende = nom du fichier, corbeille', () => {
  const env = installe();
  const prj = avecProjet(env);
  const JPEG = 'data:image/jpeg;base64,' + Buffer.from('faux jpeg ÿØÿ').toString('base64');
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-ph-action01', operation: 'ajouterAction', texte: 'Tableau TGBT' }).r;
  const act = r.actions[0].id;
  // une photo ne passe jamais sans son image
  assert.equal(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-ph-seule001', operation: 'ajouterPhoto', id: act }).code, 'REQUETE');
  assert.equal(appel(env, 'chantier', 'envoyerPhoto', { code: '24-117', projet: prj, rev: r.rev, op: 'op-ph-texte001', id: act, donnees: 'data:text/html;base64,PHNjcmlwdD4=' }).code, 'SAISIE');
  const x = { code: '24-117', projet: prj, rev: r.rev, op: 'op-ph-photo001', id: act, legende: 'Borniers X12 : vue/face', donnees: JPEG };
  const p1 = appel(env, 'chantier', 'envoyerPhoto', x);
  assert.equal(p1.ok, true, p1.message);
  const ph = p1.r.actions[0].photos[0];
  assert.equal(ph.id, 'pho-ph-photo001', 'id de la photo dérivé de l\'op (connu de l\'appareil avant l\'envoi)');
  assert.ok(ph.fichier);
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const photos = racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Suivi chantier').next().getFoldersByName('Photos').next();
  assert.equal(photos.fichiers.length, 1);
  assert.equal(photos.fichiers[0].nom, 'pho-ph-photo001 - Borniers X12 vue face.jpg', 'nom « <id> - <légende> », caractères interdits retirés');
  assert.equal(photos.fichiers[0].type, 'image/jpeg');
  assert.equal(appel(env, 'chantier', 'envoyerPhoto', x).r.actions[0].photos.length, 1, 'renvoi après réponse perdue : pas de doublon');
  assert.equal(photos.fichiers.length, 1, 'pas de second fichier');
  const lu = appel(env, 'chantier', 'lirePhoto', { code: '24-117', projet: prj, photo: ph.id });
  assert.equal(lu.r.donnees, JPEG, 'image relue à l\'identique (autre appareil, CR)');
  assert.equal(appel(env, 'chantier', 'lirePhoto', { code: '24-117', projet: prj, photo: 'pho-inconnue' }).code, 'ABSENT');
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: p1.r.rev, op: 'op-ph-legende1', operation: 'legenderPhoto', id: act, photo: ph.id, legende: 'Après reprise' }).r;
  assert.equal(r.actions[0].photos[0].legende, 'Après reprise');
  assert.equal(photos.fichiers[0].nom, 'pho-ph-photo001 - Après reprise.jpg');
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-ph-retire01', operation: 'retirerPhoto', id: act, photo: ph.id }).r;
  assert.equal(r.actions[0].photos.length, 0);
  assert.equal(photos.fichiers[0].corbeille, true, 'fichier mis à la corbeille Drive (30 jours)');
  assert.equal(appel(env, 'chantier', 'lirePhoto', { code: '24-117', projet: prj, photo: ph.id }).code, 'ABSENT');
  // lecture seule : peut voir, pas envoyer
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
  env.etat.email = 'lecteur@exemple.fr';
  assert.equal(appel(env, 'chantier', 'envoyerPhoto', { ...x, op: 'op-ph-lecteur1', rev: r.rev }).code, 'ACCES');
});
