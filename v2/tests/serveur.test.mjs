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

/* ---------- Interventions (T1) : document par projet, fusion par champ, photos, dépôt des PDF ---------- */
const PRJ_INT = 'prj-projet-traitement';
const int = (env, a, x) => appel(env, 'interventions', a, { code: '24-117', projet: PRJ_INT, ...x });
/** Crée une fiche (n° calculé comme l'appareil le ferait) ; rend le document. */
const creerFiche = (env, rev, op, extra = {}) => int(env, 'appliquer', { rev, op, operation: 'creerFiche', date: '2026-11-30', creeLe: '2026-11-30T08:00:00.000Z', numero: extra.numero || 'INT-2026-001', ...extra });

for (const cible of ['bureau', 'terrain']) {
  test(`interventions (${cible}) : création à la première écriture, révision, op rejouée une seule fois, journal, droits`, () => {
    const env = installe(cible);
    avecProjet(env);
    const vide = int(env, 'lire', {}).r;
    assert.deepEqual([vide.format, vide.rev, vide.fiches.length], ['autopilot2-interventions', 0, 0]);
    const r1 = creerFiche(env, 0, 'op-int-fiche01', { titre: 'Pompe P-301' });
    assert.equal(r1.ok, true, r1.message);
    assert.equal(r1.r.rev, 1);
    assert.equal(r1.r.fiches[0].id, 'int-int-fiche01', 'id dérivé de l\'op');
    assert.equal(creerFiche(env, 0, 'op-int-fiche01', { titre: 'Pompe P-301' }).r.fiches.length, 1, 'renvoi après réponse perdue : pas de doublon');
    assert.match(appel(env, 'affaires', 'journal', { code: '24-117' }).r[0].quoi, /^Interventions prj-projet-traitement · Fiche INT-2026-001 créée : Pompe P-301$/);
    const m = int(env, 'appliquer', { rev: 1, op: 'op-int-modif01', operation: 'modifierFiche', id: 'int-int-fiche01', champs: { objectif: 'Remettre en service', technique: 'Roulement' }, avant: { objectif: '', technique: '' } });
    assert.equal(m.ok, true, m.message);
    assert.equal(appel(env, 'affaires', 'journal', { code: '24-117' }).r[0].quoi, 'Interventions prj-projet-traitement · Fiche INT-2026-001 : objectif, technique');
    assert.equal(int(env, 'appliquer', { rev: 2, op: 'op-int-photo01', operation: 'ajouterPhoto', id: 'int-int-fiche01' }).code, 'REQUETE', 'une photo ne passe jamais sans son image');
    assert.equal(int(env, 'appliquer', { rev: 2, op: 'op-int-mauvais', operation: 'modifierFiche', id: 'int-int-fiche01', champs: { photos: [] }, avant: {} }).code, 'SAISIE');
    assert.equal(appel(env, 'interventions', 'lire', { code: '24-117', projet: 'prj-inconnu' }).code, 'ABSENT');
    env.script.setProperty('AP2_ROLES', JSON.stringify({ 'lecteur@exemple.fr': 'lecture' }));
    env.etat.email = 'lecteur@exemple.fr';
    assert.equal(int(env, 'lire', {}).r.fiches.length, 1);
    assert.equal(int(env, 'appliquer', { rev: 2, op: 'op-int-lect001', operation: 'delierAction', id: 'int-int-fiche01' }).code, 'ACCES');
    assert.equal(int(env, 'deposer', { genre: 'fiche', numero: 'INT-2026-001', jour: '2026-11-30', html: '<p>x</p>' }).code, 'ACCES');
  });
}

test('interventions, restaurerFiches sans effet (fiches déjà là, op rejouée de la file) : rien écrit, ni révision ni journal ; liste vide refusée', () => {
  const env = installe('terrain');
  avecProjet(env);
  const fiches = [{ id: 'int-rest-a', numero: 'INT-2026-010', date: '2026-11-20', titre: 'A', statut: 'en-cours' }, { id: 'int-rest-b', numero: 'INT-2026-011', date: '2026-11-21', titre: 'B', statut: 'terminee' }];
  const journal = () => appel(env, 'affaires', 'journal', { code: '24-117' }).r.map(e => e.quoi).filter(q => q.startsWith('Interventions'));
  const r1 = int(env, 'appliquer', { rev: 0, op: 'op-rest-un0001', operation: 'restaurerFiches', fiches });
  assert.equal(r1.ok, true, r1.message);
  assert.deepEqual([r1.r.rev, r1.r.fiches.length], [1, 2]);
  assert.deepEqual(journal(), ['Interventions prj-projet-traitement · Restauration de 2 fiches']);
  // même sauvegarde restaurée par un autre appareil, ou op restée en file : servie sans rien écrire
  const r2 = int(env, 'appliquer', { rev: 0, op: 'op-rest-deux01', operation: 'restaurerFiches', fiches });
  assert.equal(r2.ok, true, r2.message);
  assert.deepEqual([r2.r.rev, r2.r.fiches.length], [1, 2], 'pas de nouvelle révision');
  assert.deepEqual(journal(), ['Interventions prj-projet-traitement · Restauration de 2 fiches'], 'aucune ligne au journal');
  // en partie déjà là : le journal compte les fiches réellement ajoutées
  const r3 = int(env, 'appliquer', { rev: 1, op: 'op-rest-trois1', operation: 'restaurerFiches', fiches: [...fiches, { id: 'int-rest-c', numero: 'INT-2026-012', date: '2026-11-22', titre: 'C', statut: 'a-suivre' }] });
  assert.deepEqual([r3.r.rev, r3.r.fiches.length], [2, 3]);
  assert.equal(journal()[0], 'Interventions prj-projet-traitement · Restauration de 1 fiche');
  const r4 = int(env, 'appliquer', { rev: 2, op: 'op-rest-vide01', operation: 'restaurerFiches', fiches: [] });
  assert.equal(r4.code, 'SAISIE');
  assert.match(r4.message, /Aucune fiche à restaurer/);
  assert.equal(int(env, 'lire', {}).r.rev, 2);
  assert.equal(journal().length, 2);
});

test('interventions, fusion par champ (v19) : deux appareils sur deux fiches → pas de CONFLIT ; même champ des deux côtés → CONFLIT', () => {
  const env = installe('terrain');
  avecProjet(env);
  let d = creerFiche(env, 0, 'op-fu-fiche01').r;
  d = creerFiche(env, d.rev, 'op-fu-fiche02', { numero: 'INT-2026-002' }).r;
  const vu = d.rev;   // les deux appareils partent de cette version
  const a = int(env, 'appliquer', { rev: vu, op: 'op-fu-appA001', operation: 'modifierFiche', id: 'int-fu-fiche01', champs: { titre: 'A' }, avant: { titre: '' } });
  assert.equal(a.ok, true, a.message);
  const b = int(env, 'appliquer', { rev: vu, op: 'op-fu-appB001', operation: 'modifierFiche', id: 'int-fu-fiche02', champs: { titre: 'B' }, avant: { titre: '' } });
  assert.equal(b.ok, true, 'autre fiche : appliquée sur la version actuelle (' + b.message + ')');
  assert.equal(b.r.rev, vu + 2);
  const c = int(env, 'appliquer', { rev: vu, op: 'op-fu-appB002', operation: 'modifierFiche', id: 'int-fu-fiche01', champs: { objectif: 'O' }, avant: { objectif: '' } });
  assert.equal(c.ok, true, 'même fiche, autre champ : appliquée');
  const lu = int(env, 'lire', {}).r;
  assert.deepEqual(lu.fiches.map(f => [f.titre, f.objectif]), [['B', ''], ['A', 'O']], 'rien n\'est perdu');
  const k = int(env, 'appliquer', { rev: vu, op: 'op-fu-appB003', operation: 'modifierFiche', id: 'int-fu-fiche01', champs: { titre: 'B pour la fiche 1' }, avant: { titre: '' } });
  assert.equal(k.code, 'CONFLIT', 'même champ changé des deux côtés');
  assert.equal(int(env, 'lire', {}).r.fiches[1].titre, 'A', 'pas d\'écrasement');
  // créations hors ligne sur deux appareils : les deux fiches, même n° (signalé plus tard, jamais renuméroté)
  const n1 = creerFiche(env, vu, 'op-fu-hl-a001', { numero: 'INT-2026-003' }), n2 = creerFiche(env, vu, 'op-fu-hl-b001', { numero: 'INT-2026-003' });
  assert.equal(n1.ok && n2.ok, true);
  assert.deepEqual(n2.r.fiches.filter(f => f.numero === 'INT-2026-003').length, 2);
  assert.equal(n2.r.compteurs['2026'], 3);
  // une écriture de l'autre projet Apps Script pendant la modification : CONFLIT même pour une op fusionnable
  const nom = 'interventions-' + PRJ_INT + '.json';
  let fait = false;
  env.etat.apresLecture = f => {
    if (fait || f.nom !== nom || !env.etat.verrouTenu) return;
    fait = true;
    const j = JSON.parse(f.contenu); j.rev += 1; j.fiches[0].titre = 'Terrain'; f.contenu = JSON.stringify(j);
  };
  const t = int(env, 'appliquer', { rev: 1, op: 'op-fu-croise1', operation: 'modifierFiche', id: 'int-fu-fiche01', champs: { site: 'STEP' }, avant: { site: '' } });
  env.etat.apresLecture = null;
  assert.equal(t.code, 'CONFLIT', 'relecture juste avant l\'écriture gardée');
});

test('interventions, fusion : les deux appareils arrivés au même résultat (même valeur, fiche supprimée des deux côtés) → pas de CONFLIT', () => {
  const env = installe('terrain');
  avecProjet(env);
  let d = creerFiche(env, 0, 'op-me-fiche01').r;
  d = creerFiche(env, d.rev, 'op-me-fiche02', { numero: 'INT-2026-002' }).r;
  const vu = d.rev;
  assert.equal(int(env, 'appliquer', { rev: vu, op: 'op-me-appA001', operation: 'modifierFiche', id: 'int-me-fiche01', champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } }).ok, true);
  assert.equal(int(env, 'appliquer', { rev: vu, op: 'op-me-appA002', operation: 'supprimerFiche', id: 'int-me-fiche02' }).ok, true);
  const b = int(env, 'appliquer', { rev: vu, op: 'op-me-appB001', operation: 'modifierFiche', id: 'int-me-fiche01', champs: { statut: 'terminee' }, avant: { statut: 'en-cours' } });
  assert.equal(b.ok, true, 'déjà terminée par l\'autre appareil : rien ne diffère (' + b.message + ')');
  const s = int(env, 'appliquer', { rev: vu, op: 'op-me-appB002', operation: 'supprimerFiche', id: 'int-me-fiche02' });
  assert.equal(s.ok, true, 'déjà supprimée : acceptée sans « Fiche introuvable » (' + s.message + ')');
  assert.deepEqual(s.r.fiches.map(f => [f.id, f.statut]), [['int-me-fiche01', 'terminee']]);
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117' }).r[0].quoi, 'Interventions prj-projet-traitement · Fiche déjà supprimée');
  const k = int(env, 'appliquer', { rev: vu, op: 'op-me-appB003', operation: 'modifierFiche', id: 'int-me-fiche01', champs: { statut: 'a-suivre' }, avant: { statut: 'en-cours' } });
  assert.equal(k.code, 'CONFLIT', 'valeur différente : toujours un conflit');
});

test('préchargement : interventions de chaque projet en cours (vide sans fichier), un seul listage Drive par affaire, plafond', () => {
  const env = installe();
  avecProjet(env);
  creerFiche(env, 0, 'op-pc-fiche01');
  appel(env, 'chantier', 'appliquer', { code: '24-117', projet: PRJ_INT, rev: 0, op: 'op-pc-note001', operation: 'noter', texte: 'x' });
  const p2 = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 2, nom: 'Boues', op: 'op-projet-boues' }).r.projets[1].id;
  appel(env, 'affaires', 'creer', { code: '25-001', nom: 'Usine' });
  env.etat.appels = {};
  const t = appel(env, 'affaires', 'tout').r;
  assert.equal(t.interventions['interventions:24-117/' + PRJ_INT].fiches.length, 1);
  assert.deepEqual([t.interventions['interventions:24-117/' + p2].rev, t.interventions['interventions:24-117/' + p2].fiches.length], [0, 0], 'projet sans fiche : document vide, l\'appareil le sait chargé');
  assert.equal(t.chantiers['chantier:24-117/' + PRJ_INT].notes.length, 1);
  // mesure : un listage par affaire préchargée, aucune recherche par nom de document, une lecture par fichier existant
  assert.equal(env.etat.appels.getFiles, 2, 'un listage par affaire');
  assert.equal(env.etat.appels.getBlob, 1 + 2 + 2, 'index, 2 affaire.json, 1 chantier, 1 interventions');
  assert.ok((env.etat.appels.getFilesByName || 0) <= 4, 'seulement les dossiers (Affaires, codes, index) : ' + env.etat.appels.getFilesByName);
  env.ctx.Affaires_.PRECHARGE_MAX = 1;
  const t2 = appel(env, 'affaires', 'tout').r;
  assert.equal(t2.tronque, true);
  const code = Object.keys(t2.docs);
  assert.equal(code.length, 1, 'plafond : seule l\'affaire la plus récente est préchargée');
  assert.ok(Object.keys(t2.interventions).every(k => k.startsWith('interventions:' + code[0] + '/')), 'ses interventions seulement');
});

const dossierInt = (env, ...chemin) => dossierAffaire(env, 'Interventions', ...chemin);

test('interventions, photos : dépôt dans Interventions/Photos, renvoi sans doublon, fusion avec une écriture d\'un collègue, légende, relecture', () => {
  const env = installe();
  avecProjet(env);
  let d = creerFiche(env, 0, 'op-ip-fiche01').r;
  d = creerFiche(env, d.rev, 'op-ip-fiche02', { numero: 'INT-2026-002' }).r;
  const vu = d.rev;
  // un collègue modifie l'autre fiche pendant que la photo part
  int(env, 'appliquer', { rev: vu, op: 'op-ip-colleg1', operation: 'modifierFiche', id: 'int-ip-fiche02', champs: { titre: 'Collègue' }, avant: { titre: '' } });
  const x = { rev: vu, op: 'op-ip-photo001', id: 'int-ip-fiche01', legende: 'Bornier : vue', donnees: JPEG_ESSAI };
  const p = int(env, 'envoyerPhoto', x);
  assert.equal(p.ok, true, 'ajout de photo fusionné (' + p.message + ')');
  const ph = p.r.fiches[1].photos[0];
  assert.equal(ph.id, 'pho-ip-photo001');
  assert.ok(ph.fichier);
  const photos = dossierInt(env, 'Photos');
  assert.deepEqual(vivants(photos).map(f => f.nom), ['pho-ip-photo001 - Bornier vue.jpg']);
  assert.equal(int(env, 'envoyerPhoto', x).r.fiches[1].photos.length, 1, 'renvoi : pas de doublon');
  assert.equal(vivants(photos).length, 1);
  assert.equal(int(env, 'lirePhoto', { photo: ph.id }).r.donnees, JPEG_ESSAI);
  const l = int(env, 'appliquer', { rev: p.r.rev, op: 'op-ip-legende1', operation: 'legenderPhoto', id: 'int-ip-fiche01', photo: ph.id, legende: 'Après' });
  assert.equal(l.ok, true, l.message);
  assert.equal(vivants(photos)[0].nom, 'pho-ip-photo001 - Après.jpg', 'légende = nom du fichier');
  assert.equal(int(env, 'envoyerPhoto', { ...x, op: 'op-ip-photo002', id: 'int-absente', rev: 0 }).code, 'CONFLIT', 'fiche disparue : pas de fusion');
  assert.equal(vivants(photos).length, 1, 'aucun fichier laissé');
});

test('interventions, supprimerFiche avec plusieurs photos : fichiers à la corbeille ; ceux d\'un autre propriétaire gardés avec une trace et un avertissement', () => {
  const env = installe();
  avecProjet(env);
  let d = creerFiche(env, 0, 'op-sf-fiche01').r;
  for (const op of ['op-sf-photo001', 'op-sf-photo002']) d = int(env, 'envoyerPhoto', { rev: d.rev, op, id: 'int-sf-fiche01', legende: '', donnees: JPEG_ESSAI }).r;
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  d = int(env, 'envoyerPhoto', { rev: d.rev, op: 'op-sf-photo003', id: 'int-sf-fiche01', legende: 'de tech', donnees: JPEG_ESSAI }).r;
  const photos = dossierInt(env, 'Photos');
  assert.equal(vivants(photos).length, 3);
  const s = int(env, 'appliquer', { rev: d.rev, op: 'op-sf-suppr001', operation: 'supprimerFiche', id: 'int-sf-fiche01' });
  assert.equal(s.ok, true, s.message);
  assert.equal(s.r.fiches.length, 0);
  assert.deepEqual(vivants(photos).map(f => f.proprietaire), ['damien@exemple.fr', 'damien@exemple.fr'], 'la photo de tech part à la corbeille, celles de damien restent');
  assert.equal(s.r.avertissement, '2 photos retirées de la fiche, mais leurs fichiers restent dans Drive : seul damien@exemple.fr (qui les a envoyées) peut les mettre à la corbeille. Ce sera fait à sa prochaine saisie sur ce projet.');
  assert.equal(s.r.photosARetirer.length, 2);
  env.etat.email = 'damien@exemple.fr';
  const n = creerFiche(env, s.r.rev, 'op-sf-fiche02', { numero: 'INT-2026-002' });
  assert.equal(n.ok, true, n.message);
  assert.equal(vivants(photos).length, 0, 'corbeille à la prochaine saisie du propriétaire');
  assert.deepEqual(n.r.photosARetirer, []);
});

test('interventions, dépôt des PDF : noms v19, série d\'un même n°, projet homonyme non touché, ancien PDF d\'un autre propriétaire gardé, refus explicites', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  const prj = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Traitement eaux', op: 'op-projet-traitement' }).r.projets[0].id;
  const homonyme = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 2, nom: 'Traitement-eaux', op: 'op-projet-homonyme' }).r.projets[1].id;
  const dep = (x, projet = prj) => appel(env, 'interventions', 'deposer', { code: '24-117', projet, genre: 'fiche', numero: 'INT-2026-002', jour: '2026-11-30', html: '<h1>Rapport</h1><script>alert(1)</script>', ...x });
  const r1 = dep({});
  assert.equal(r1.ok, true, r1.message);
  assert.equal(r1.r.nom, 'interventions-fiche-TRAITEMENT-EAUX-INT-2026-002-2026-11-30.pdf');
  const rapports = dossierInt(env, 'Rapports');
  const f1 = rapports.fichiers.find(f => f.id === r1.r.fichier);
  assert.equal(f1.description, 'autopilot2:interventions:' + prj);
  assert.doesNotMatch(String(f1.contenu.contenu || f1.contenu), /<script/, 'scripts retirés');
  // même n° réimprimé un autre jour : remplace (série) ; le même jour : remplace aussi (même nom)
  const autre = dep({ projet: homonyme }, homonyme);
  assert.equal(autre.r.nom, r1.r.nom, 'projet homonyme : même nom de fichier…');
  const r2 = dep({ jour: '2026-12-02' });
  assert.equal(r2.r.nom, 'interventions-fiche-TRAITEMENT-EAUX-INT-2026-002-2026-12-02.pdf');
  assert.deepEqual(vivants(rapports).map(f => f.nom).sort(), [r1.r.nom, r2.r.nom].sort(), '…mais son fichier n\'est pas touché ; l\'ancien du projet est remplacé');
  assert.equal(vivants(rapports).find(f => f.nom === r1.r.nom).description, 'autopilot2:interventions:' + homonyme);
  dep({ jour: '2026-12-02' });
  assert.equal(vivants(rapports).filter(f => f.description.endsWith(prj)).length, 1, 'rejouable sans doublon');
  // rapport complet : remplacé le même jour seulement
  const rp = dep({ genre: 'rapport', numero: '' });
  assert.equal(rp.r.nom, 'interventions-rapport-TRAITEMENT-EAUX-2026-11-30.pdf');
  dep({ genre: 'rapport', jour: '2026-12-01' });
  assert.equal(vivants(rapports).filter(f => /rapport/.test(f.nom)).length, 2);
  // ancien PDF déposé par un collègue : il reste, le nouveau est créé, la réponse le dit
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  const r3 = dep({ jour: '2026-12-03' });
  assert.equal(r3.ok, true, r3.message);
  assert.equal(r3.r.avertissement, 'Ancien PDF laissé dans Rapports : seul damien@exemple.fr peut le retirer.');
  assert.equal(vivants(rapports).filter(f => f.description.endsWith(prj) && /fiche/.test(f.nom)).length, 2);
  env.etat.email = 'damien@exemple.fr';
  // refus
  assert.equal(dep({ jour: '30/11/2026' }).code, 'SAISIE');
  assert.equal(dep({ genre: 'autre' }).code, 'SAISIE');
  assert.match(dep({ html: 'x'.repeat(25 * 1024 * 1024 + 1) }).message, /document trop lourd \(plus de 25 Mo\) : retirer des photos/);
  env.etat.pdfRefuse = true;
  const k = dep({ jour: '2026-12-05' });
  env.etat.pdfRefuse = false;
  assert.equal(k.code, 'CONVERSION');
  assert.equal(vivants(rapports).filter(f => /2026-12-05/.test(f.nom)).length, 0, 'conversion refusée : rien de déposé');
  assert.equal(dep({ numero: '' }).r.nom, 'interventions-fiche-TRAITEMENT-EAUX-sans-numero-2026-11-30.pdf');
  assert.equal(dep({ numero: 'A/B:C' }).r.nom, 'interventions-fiche-TRAITEMENT-EAUX-A-B-C-2026-11-30.pdf', 'interdits remplacés par « - » côté serveur');
  const aff = appel(env, 'affaires', 'lire', { code: '24-117' }).r;
  appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: aff.rev, projet: homonyme, op: 'op-arch-homonyme' });
  assert.equal(dep({}, homonyme).code, 'ARCHIVE', 'projet archivé : pas de dépôt (v19)');
});
