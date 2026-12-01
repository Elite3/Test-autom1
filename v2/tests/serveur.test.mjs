import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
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
  assert.equal(c2.r.existait, undefined, 'renvoi de la même création : pas « existait »');
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP', op: 'op-autre-0002' }).r.existait, true, 'autre création du même code : rendue telle quelle (v19)');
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
  const rap = appel(env, 'affaires', 'archivageRapport', { code: '25-001', sens: 'archiver' }).r;
  appel(env, 'affaires', 'archiverConfirmer', { code: '25-001', sens: 'archiver', le: rap.le });
  const t = appel(env, 'affaires', 'tout').r;
  assert.equal(t.liste.length, 1, 'les archivées ne sont plus dans la liste des affaires en cours');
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
  // un projet sans aucune saisie (pas encore de fichier) est préchargé vide : l'appareil le sait chargé
  const p2 = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: appel(env, 'affaires', 'lire', { code: '24-117' }).r.rev, nom: 'Régulation', op: 'op-projet-regul' }).r.projets[1].id;
  const t2 = appel(env, 'affaires', 'tout').r;
  assert.deepEqual(JSON.parse(JSON.stringify([t2.chantiers['chantier:24-117/' + p2].rev, t2.chantiers['chantier:24-117/' + p2].actions])), [0, []]);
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
  // N4 : tous les codes que la règle des affaires permet (v19 : 1 à 40 caractères), et eux seuls
  const long = 'CHANTIER-SAINT-FONS-2026-LIGNE-B.ETAPE-3';
  assert.equal(long.length, 40);
  env.etat.fils = [{ id: 't2', sujet: 'Point ' + long + ' et X', de: 'client@x.fr', date: new Date(), corps: '…' }];
  const m2 = appel(env, 'mails', 'lies', { codes: [long, 'X', 'DEFAUT', 'ZZ-24-117', 'A_B'] }).r;
  assert.match(env.etat.derniereRecherche, new RegExp('^newer_than:14d \\("' + long.replace(/\./g, '\\.') + '" OR "X"\\)$'), 'codes de 40 et d\'1 caractère gardés ; réservés et non normalisés écartés');
  assert.deepEqual(m2[0].codes, [long, 'X']);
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
  // E51 : nom v19 « chantier-CR<n>-<Projet>-AAAA-MM-JJ-HHhMM », à l'heure locale du script
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(cr.le)).replace(' ', '-').replace(':', 'h');
  assert.equal(d1.r.cr.emis[0].pdf.nom, 'chantier-CR1-TRAITEMENT-' + local + '.pdf');
  assert.equal(d1.r.cr.emis[0].pdf.voie, 'direct');
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const dossierCR = racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName('Suivi chantier').next().getFoldersByName('CR').next();
  assert.equal(dossierCR.fichiers.length, 1);
  assert.doesNotMatch(dossierCR.fichiers[0].contenu, /<script/);
  appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>' });
  assert.equal(dossierCR.fichiers.length, 1, 'pas de second PDF');
  assert.equal(appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: 'cr-inconnu', html: '<p>x</p>' }).code, 'ABSENT');
});

test('E50 deposerCR : conversion PDF refusée → document déposé en HTML ; « Réessayer » le remplace par le PDF', () => {
  const env = installe();
  const prj = avecProjet(env);
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-ht-action01', operation: 'ajouterAction', texte: 'Câblage' }).r;
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-ht-emis0001', operation: 'emettreCR' }).r;
  const cr = r.cr.emis[0];
  env.etat.pdfRefuse = true;
  const d1 = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>' });
  assert.equal(d1.ok, true);
  const p1 = d1.r.cr.emis[0].pdf;
  assert.equal(p1.voie, 'html');
  assert.match(p1.nom, /^chantier-CR1-TRAITEMENT-.*\.html$/);
  assert.match(d1.r.avertissement, /déposé en HTML/);
  const dossierCR = dossierAffaire(env, 'Suivi chantier', 'CR');
  assert.equal(vivants(dossierCR).length, 1);
  appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>' });
  assert.equal(vivants(dossierCR).length, 1, 'sans « Réessayer », le dépôt HTML est gardé');
  const d2 = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>', remplacer: true });
  assert.equal(d2.r.cr.emis[0].pdf.fichier, p1.fichier, 'toujours refusé : l\'ancien dépôt reste');
  env.etat.pdfRefuse = false;
  const d3 = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR n°1</h1>', remplacer: true });
  assert.equal(d3.r.cr.emis[0].pdf.voie, 'direct');
  assert.match(d3.r.cr.emis[0].pdf.nom, /\.pdf$/);
  assert.equal(vivants(dossierCR).length, 1, 'le fichier HTML part à la corbeille');
  assert.equal(dossierCR.fichiers.find(f => f.id === p1.fichier).corbeille, true);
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

/* ---------- Revue « serveur » : verrou entre projets, fichiers Drive des photos et des CR ---------- */
const JPEG_ESSAI = 'data:image/jpeg;base64,' + Buffer.from('faux jpeg ÿØÿ').toString('base64');
function dossierAffaire(env, ...chemin) {
  let d = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID')).getFoldersByName('Affaires').next().getFoldersByName('24-117').next();
  for (const n of chemin) d = d.getFoldersByName(n).next();
  return d;
}
/** Projet avec une action et une photo envoyée par damien : { prj, act, ph, rev }. */
function avecPhoto(env, prefixe = 'rv') {
  const prj = avecProjet(env);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-' + prefixe + '-action01', operation: 'ajouterAction', texte: 'Tableau TGBT' }).r;
  const act = r.actions[0].id;
  const p = appel(env, 'chantier', 'envoyerPhoto', { code: '24-117', projet: prj, rev: r.rev, op: 'op-' + prefixe + '-photo001', id: act, legende: 'Vue', donnees: JPEG_ESSAI });
  assert.equal(p.ok, true, p.message);
  return { prj, act, ph: p.r.actions[0].photos[0], rev: p.r.rev };
}
const vivants = d => d.fichiers.filter(f => !f.corbeille);

test('verrou entre projets : le fichier de la photo est créé hors verrou', () => {
  const env = installe();
  avecPhoto(env);
  const images = env.etat.creations.filter(c => c.type === 'image/jpeg');
  assert.equal(images.length, 1);
  assert.equal(images[0].sousVerrou, false, 'envoi Drive de l\'image hors de la section sous verrou');
});

test('verrou entre projets : une écriture de l\'autre projet pendant la modification provoque un CONFLIT, sans écrasement', () => {
  const env = installe();
  const prj = avecProjet(env);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-xp-action01', operation: 'ajouterAction', texte: 'A' }).r;
  const nom = 'chantier-' + prj + '.json';
  // Le projet Terrain (autre verrou) écrit le document juste après la lecture faite sous le verrou du Bureau.
  let fait = false;
  env.etat.apresLecture = f => {
    if (fait || f.nom !== nom || !env.etat.verrouTenu) return;
    fait = true;
    const d = JSON.parse(f.contenu);
    d.actions.push({ id: 'act-terrain', type: 'action', texte: 'B (Terrain)', statut: 'a-faire', notes: [], cree: { par: 'terrain@x.fr', le: new Date().toISOString() } });
    d.rev += 1; d.modifie = { par: 'terrain@x.fr', le: new Date().toISOString() };
    f.contenu = JSON.stringify(d);
  };
  const r2 = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-xp-action02', operation: 'ajouterAction', texte: 'C (Bureau)' });
  assert.equal(r2.code, 'CONFLIT', 'révision relue juste avant l\'écriture');
  env.etat.apresLecture = null;
  const lu = appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r;
  assert.deepEqual(lu.actions.map(a => a.texte), ['A', 'B (Terrain)'], 'la saisie de l\'autre projet n\'est pas écrasée');
});

test('retirerPhoto par un autre que le propriétaire : fichier gardé, trace dans le document, avertissement, corbeille à la prochaine saisie du propriétaire', () => {
  const env = installe();
  const { prj, act, ph, rev } = avecPhoto(env, 'pr');
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev, op: 'op-pr-retire01', operation: 'retirerPhoto', id: act, photo: ph.id });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.r.actions[0].photos.length, 0, 'photo sortie du document');
  assert.match(r.r.avertissement, /reste dans Drive.*damien@exemple\.fr/, 'avertissement affichable par l\'interface');
  const photos = dossierAffaire(env, 'Suivi chantier', 'Photos');
  assert.equal(vivants(photos).length, 1, 'fichier pas (encore) à la corbeille');
  assert.deepEqual(r.r.photosARetirer.map(p => [p.fichier, p.proprietaire, p.par]), [[ph.fichier, 'damien@exemple.fr', 'tech@exemple.fr']]);
  assert.equal(appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r.avertissement, undefined, 'l\'avertissement n\'est pas enregistré');
  // prochaine saisie du propriétaire sur ce projet : le fichier part à la corbeille, la trace disparaît
  env.etat.email = 'damien@exemple.fr';
  const r2 = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.r.rev, op: 'op-pr-note0001', operation: 'noter', texte: 'RAS' });
  assert.equal(r2.ok, true, r2.message);
  assert.equal(vivants(photos).length, 0, 'mis à la corbeille par son propriétaire');
  assert.deepEqual(r2.r.photosARetirer, []);
});

test('retirerPhoto : un fichier encore cité par un CR émis n\'est pas mis à la corbeille (réimpression, dépôt PDF différé)', () => {
  const env = installe();
  const { prj, act, ph, rev } = avecPhoto(env, 'ci');
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev, op: 'op-ci-emis0001', operation: 'emettreCR' }).r;
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-ci-retire01', operation: 'retirerPhoto', id: act, photo: ph.id });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.r.actions[0].photos.length, 0);
  assert.match(r.r.avertissement, /compte rendu émis/);
  assert.equal(vivants(dossierAffaire(env, 'Suivi chantier', 'Photos')).length, 1, 'fichier gardé');
  assert.equal(appel(env, 'chantier', 'lirePhoto', { code: '24-117', projet: prj, photo: ph.id }).ok, true, 'réimpression du CR n°1 : la photo se relit');
});

test('envoyerPhoto : un échec d\'écriture ne laisse pas de fichier orphelin ; un orphelin d\'une exécution interrompue est réutilisé', () => {
  const env = installe();
  const prj = avecProjet(env);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-or-action01', operation: 'ajouterAction', texte: 'Tableau' }).r;
  const x = { code: '24-117', projet: prj, rev: r.rev, op: 'op-or-photo001', id: r.actions[0].id, legende: 'Vue', donnees: JPEG_ESSAI };
  const ecrire = env.ctx.Stockage_.ecrireJson;
  let panne = true;
  env.ctx.Stockage_.ecrireJson = function (...a) { if (panne) { panne = false; throw new Error('Drive indisponible'); } return ecrire.apply(this, a); };
  assert.equal(appel(env, 'chantier', 'envoyerPhoto', x).ok, false);
  env.ctx.Stockage_.ecrireJson = ecrire;
  const photos = dossierAffaire(env, 'Suivi chantier', 'Photos');
  assert.equal(vivants(photos).length, 0, 'fichier créé puis remis à la corbeille');
  assert.equal(appel(env, 'chantier', 'envoyerPhoto', { ...x, rev: 99 }).code, 'CONFLIT');
  assert.equal(vivants(photos).length, 0, 'CONFLIT : aucun fichier laissé');
  // exécution interrompue (délai dépassé) après la création du fichier : le renvoi réutilise ce fichier
  const orphelin = photos.createFile({ nom: 'pho-or-photo001 - Vue.jpg', contenu: Buffer.from('x'), type: 'image/jpeg' });
  const p = appel(env, 'chantier', 'envoyerPhoto', x);
  assert.equal(p.ok, true, p.message);
  assert.equal(p.r.actions[0].photos[0].fichier, orphelin.id, 'fichier existant réutilisé');
  assert.equal(vivants(photos).length, 1, 'une photo, un fichier');
});

test('deposerCR : une écriture concurrente pendant la conversion ne fait ni CONFLIT ni PDF en double', () => {
  const env = installe();
  const prj = avecProjet(env);
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-dp-action01', operation: 'ajouterAction', texte: 'Câblage' }).r;
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-dp-emis0001', operation: 'emettreCR' }).r;
  const cr = r.cr.emis[0];
  const html = env.ctx.HtmlService.createHtmlOutput;
  env.ctx.HtmlService.createHtmlOutput = h => { // « Présents » saisi pendant la conversion
    const m = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-dp-reunion1', operation: 'majReunion', presents: 'Damien' });
    assert.equal(m.ok, true, m.message);
    return html(h);
  };
  const d = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR</h1>' });
  env.ctx.HtmlService.createHtmlOutput = html;
  assert.equal(d.ok, true, d.message);
  assert.ok(d.r.cr.emis[0].pdf, 'PDF noté');
  assert.equal(d.r.cr.presents, 'Damien', 'saisie concurrente conservée');
  const dossierCR = dossierAffaire(env, 'Suivi chantier', 'CR');
  assert.equal(vivants(dossierCR).length, 1);
  appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: cr.id, html: '<h1>CR</h1>' });
  assert.equal(vivants(dossierCR).length, 1, 'pas de second PDF');
});

/** Journal (Stockage_.noter) en panne une fois : le document est écrit, l'entrée du journal non. */
function journalEnPanne(env) {
  const noter = env.ctx.Stockage_.noter;
  let panne = true;
  env.ctx.Stockage_.noter = function (...a) { if (panne) { panne = false; throw new Error('Service error: Drive'); } return noter.apply(this, a); };
  return () => { env.ctx.Stockage_.noter = noter; };
}

test('envoyerPhoto : document écrit mais journal en échec → le fichier cité n\'est pas mis à la corbeille', () => {
  const env = installe();
  const prj = avecProjet(env);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-jp-action01', operation: 'ajouterAction', texte: 'T' }).r;
  const retablir = journalEnPanne(env);
  const p = appel(env, 'chantier', 'envoyerPhoto', { code: '24-117', projet: prj, rev: r.rev, op: 'op-jp-photo001', id: r.actions[0].id, legende: 'V', donnees: JPEG_ESSAI });
  retablir();
  assert.equal(p.ok, true, 'la photo est enregistrée : seul le journal manque');
  const ph = appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r.actions[0].photos[0];
  assert.ok(ph && ph.fichier, 'photo notée dans le document');
  const l = appel(env, 'chantier', 'lirePhoto', { code: '24-117', projet: prj, photo: ph.id });
  assert.equal(l.ok, true, l.message);
  assert.equal(vivants(dossierAffaire(env, 'Suivi chantier', 'Photos')).length, 1);
});

test('envoyerPhoto : renvoi concurrent de la même op → un seul fichier vivant, celui cité', () => {
  const env = installe();
  const prj = avecProjet(env);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-cc-action01', operation: 'ajouterAction', texte: 'T' }).r;
  const x = { code: '24-117', projet: prj, rev: r.rev, op: 'op-cc-photo001', id: r.actions[0].id, legende: 'V', donnees: JPEG_ESSAI };
  const dec = env.ctx.Utilities.base64Decode;
  let n = 0;
  // L'autre exécution (délai dépassé côté navigateur, renvoi) écrit pendant que celle-ci décode l'image.
  env.ctx.Utilities.base64Decode = function (s) { if (++n === 1) assert.equal(appel(env, 'chantier', 'envoyerPhoto', x).ok, true); return dec.call(this, s); };
  const p = appel(env, 'chantier', 'envoyerPhoto', x);
  env.ctx.Utilities.base64Decode = dec;
  assert.equal(p.ok, true, p.message);
  const photos = vivants(dossierAffaire(env, 'Suivi chantier', 'Photos'));
  assert.equal(p.r.actions[0].photos.length, 1);
  assert.deepEqual(photos.map(f => f.id), [p.r.actions[0].photos[0].fichier], 'pas de fichier orphelin');
});

test('deposerCR : document écrit mais journal en échec → le PDF cité n\'est pas mis à la corbeille', () => {
  const env = installe();
  const prj = avecProjet(env);
  let r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-jc-action01', operation: 'ajouterAction', texte: 'T' }).r;
  r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-jc-emis0001', operation: 'emettreCR' }).r;
  const retablir = journalEnPanne(env);
  const d = appel(env, 'chantier', 'deposerCR', { code: '24-117', projet: prj, id: r.cr.emis[0].id, html: '<h1>CR</h1>' });
  retablir();
  assert.equal(d.ok, true, 'le PDF est noté : seul le journal manque');
  const pdf = appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r.cr.emis[0].pdf;
  assert.ok(pdf, 'PDF noté');
  const dossierCR = dossierAffaire(env, 'Suivi chantier', 'CR');
  assert.equal(dossierCR.fichiers.find(f => f.id === pdf.fichier).corbeille, false, 'le PDF cité reste vivant');
  assert.equal(vivants(dossierCR).length, 1);
});

test('dates : posées sous le verrou, jamais antérieures à la date du document', () => {
  const env = installe();
  const prj = avecProjet(env);
  // Horloge qui avance d'une seconde à chaque lecture : une date prise avant le verrou serait plus ancienne.
  vm.runInContext('var DateVraie_ = Date, t_ = Date.parse("2026-11-30T08:00:00.000Z");' +
    'Date = class extends DateVraie_ { constructor(...a) { if (a.length) super(...a); else { t_ += 1000; super(t_); } } static now() { t_ += 1000; return t_; } };', env.ctx);
  const r = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-dt-action01', operation: 'ajouterAction', texte: 'T' }).r;
  assert.equal(r.actions[0].cree.le, r.modifie.le, 'appliquer');
  const p = appel(env, 'chantier', 'envoyerPhoto', { code: '24-117', projet: prj, rev: r.rev, op: 'op-dt-photo001', id: r.actions[0].id, legende: 'V', donnees: JPEG_ESSAI }).r;
  assert.equal(p.actions[0].photos[0].le, p.modifie.le, 'envoyerPhoto');
  const e = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: p.rev, op: 'op-dt-emis0001', operation: 'emettreCR' }).r;
  assert.equal(e.cr.emis[0].le, e.modifie.le, 'emettreCR');
  vm.runInContext('Date = DateVraie_;', env.ctx);
});
