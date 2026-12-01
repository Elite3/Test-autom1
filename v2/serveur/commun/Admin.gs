/**
 * Administration : installation neuve, versions de l'interface, rôles, diagnostic.
 *
 * Les fonctions en MAJUSCULES se lancent depuis l'éditeur Apps Script (menu Exécuter). Apps Script les
 * rend aussi appelables par google.script.run par n'importe quel visiteur : chacune vérifie donc que
 * l'appelant est le propriétaire enregistré (AP2_PROPRIETAIRE). Seule la toute première installation,
 * quand aucun propriétaire n'est encore enregistré, passe, et elle enregistre son auteur.
 */
var NOM_RACINE_ = 'AutoPilot v2';

function garderProprietaire_(nom) {
  var actif = '';
  try { actif = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { actif = ''; }
  var proprio = String(PropertiesService.getScriptProperties().getProperty('AP2_PROPRIETAIRE') || '').toLowerCase();
  if (!actif) throw new Error(nom + ' : adresse de l\'utilisateur illisible.');
  if (proprio && actif !== proprio) throw new Error(nom + ' : réservé au propriétaire enregistré (' + proprio + ').');
  if (!proprio && nom !== 'INSTALLER') throw new Error(nom + ' : lancez d\'abord INSTALLER.');
  return actif;
}

/**
 * Installation neuve (une fois par projet). Bureau et Terrain partagent le même dossier « AutoPilot v2 » :
 * le second projet installé retrouve le dossier créé par le premier.
 */
function INSTALLER() {
  var auteur = garderProprietaire_('INSTALLER');
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('AP2_PROPRIETAIRE')) p.setProperty('AP2_PROPRIETAIRE', auteur);
  var racine = null, lignes = [];
  var id = p.getProperty('AP2_RACINE_ID');
  if (id) { try { racine = DriveApp.getFolderById(id); if (racine.isTrashed()) racine = null; } catch (e) { racine = null; } }
  if (!racine) {
    var trouves = [], it = DriveApp.getFoldersByName(NOM_RACINE_);
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) trouves.push(f); }
    if (trouves.length > 1) throw new Error('INSTALLER : plusieurs dossiers « ' + NOM_RACINE_ + ' » trouvés. Renommez ou supprimez les doublons, ou réglez la propriété AP2_RACINE_ID.');
    racine = trouves[0] || DriveApp.createFolder(NOM_RACINE_);
    lignes.push(trouves[0] ? 'Dossier existant repris : ' + racine.getName() : 'Dossier créé : ' + racine.getName());
  } else {
    lignes.push('Dossier déjà réglé : ' + racine.getName());
  }
  p.setProperty('AP2_RACINE_ID', racine.getId());
  ['Affaires', 'Archives', '_app'].forEach(function (n) { Stockage_.dossier(racine, n, true); });
  Stockage_.dossier(Stockage_.dossier(racine, '_app', true), CIBLE_.id, true);
  lignes.push('Propriétaire (admin) : ' + p.getProperty('AP2_PROPRIETAIRE'));
  lignes.push('Partagez le dossier « ' + racine.getName() + ' » avec les membres de l\'équipe (l\'application agit avec leurs droits Drive), puis donnez-leur un rôle dans l\'écran Administration.');
  lignes.push('Arborescence prête : Affaires, Archives, _app/' + CIBLE_.id);
  lignes.push('Étape suivante : déposez le dossier v2.x.y de l\'interface dans _app/' + CIBLE_.id + ', puis lancez ACTIVER_DERNIERE_VERSION.');
  var t = 'INSTALLER — ' + CIBLE_.nom + '\n' + lignes.join('\n');
  Logger.log(t);
  return t;
}

/** Active la version la plus récente déposée dans _app/<cible>. */
function ACTIVER_DERNIERE_VERSION() {
  garderProprietaire_('ACTIVER_DERNIERE_VERSION');
  var v = Admin_.versions();
  if (!v.length) throw new Error('Aucun dossier v2.x.y dans _app/' + CIBLE_.id + '.');
  var t = 'Version active : ' + Admin_.activer({ version: v[0].version }).version;
  Logger.log(t);
  return t;
}

function DIAGNOSTIC() {
  garderProprietaire_('DIAGNOSTIC');
  var t = Admin_.diagnostic().map(function (l) { return (l.ok ? '✓ ' : '✗ ') + l.texte; }).join('\n');
  Logger.log(t);
  return t;
}

var Admin_ = {
  routes: function () {
    return {
      diagnostic: { droit: 'admin', fn: function () { return Admin_.diagnostic(); } },
      versions: { droit: 'admin', fn: function () { return Admin_.versions(); } },
      activer: { droit: 'admin', fn: function (x) { return Admin_.activer(x); } },
      roles: { droit: 'admin', fn: function () { return Droits_.lireRoles_(PropertiesService.getScriptProperties().getProperty('AP2_ROLES')); } },
      ecrireRoles: { droit: 'admin', fn: function (x) { return Droits_.ecrireRoles_(x.roles); } }
    };
  },

  /** Versions déposées, de la plus récente à la plus ancienne. */
  versions: function () {
    var base = Pages_.dossierCible_(), r = [], it = base.getFolders();
    var c = Stockage_.lireJson(base, 'courante.json');
    while (it.hasNext()) {
      var f = it.next();
      var m = /^v(\d+\.\d+\.\d+)$/.exec(f.getName());
      if (m && !f.isTrashed()) r.push({ version: m[1], active: c.existe && c.doc.version === m[1], depose: f.getDateCreated().toISOString() });
    }
    return r.sort(function (a, b) { return -Pages_.comparer_(a.version, b.version); });
  },

  /** Active une version après avoir contrôlé son manifeste et TOUS ses fichiers. */
  activer: function (x) {
    var version = String(x.version || '');
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw erreur_('SAISIE', 'Version invalide : ' + version);
    var base = Pages_.dossierCible_();
    var dossier = Stockage_.dossier(base, 'v' + version, false);
    if (!dossier) throw erreur_('ABSENT', 'Version ' + version + ' non déposée.');
    var m = Stockage_.lireJson(dossier, 'manifest.json');
    if (!m.existe) throw erreur_('INSTALLATION', 'manifest.json absent de la version ' + version + '.');
    Pages_.verifierManifeste_(m.doc, version);
    var fautes = [];
    Object.keys(m.doc.fichiers).forEach(function (nom) {
      var f = Stockage_.fichier_(dossier, nom);
      if (!f) fautes.push(nom + ' manquant');
      else if (Pages_.sha256_(f.getBlob().getDataAsString('UTF-8')) !== m.doc.fichiers[nom]) fautes.push(nom + ' modifié ou incomplet');
    });
    if (fautes.length) throw erreur_('INSTALLATION', 'Version ' + version + ' refusée : ' + fautes.join(' ; '));
    Stockage_.sousVerrou(function () { Stockage_.ecrireJson(base, 'courante.json', { version: version, par: Droits_.courant().email, le: new Date().toISOString() }); });
    return { version: version };
  },

  diagnostic: function () {
    var l = [], ok = function (b, t) { l.push({ ok: !!b, texte: t }); };
    ok(true, CIBLE_.nom + ' · serveur ' + SERVEUR_VERSION_);
    try { var r = Stockage_.racine(); ok(true, 'Dossier AutoPilot : ' + r.getName()); } catch (e) { ok(false, e.message); return l; }
    try { var a = Pages_.active(); ok(true, 'Interface active : ' + a.version + ' (' + Object.keys(a.manifeste.fichiers).length + ' fichiers)'); } catch (e) { ok(false, e.message); }
    try { routes_(); ok(true, 'Routes : ' + Object.keys(routes_()).join(', ')); } catch (e) { ok(false, 'Routes : ' + e.message); }
    var p = PropertiesService.getScriptProperties();
    ok(true, 'Rôle par défaut : ' + (p.getProperty('AP2_ROLE_DEFAUT') || 'aucun accès'));
    // Feuille de route du matin (v19 verifierInstallation, S2:4791-4797) : d'après le document commun SEULEMENT, jamais
    // ScriptApp (route lancée par un admin qui n'a pas posé le déclencheur, et Bureau n'a pas la portée ; C2).
    try {
      var j = Journee_.lireEtat_() || {}, fd = j.dernier, inst = j.installation, er = j.erreur;
      ok(!!inst && !er, 'Feuille de route du matin : ' + (fd ? 'dernière le ' + fd.auj + ' à ' + fd.heure : 'jamais préparée')
        + (inst ? ' (déclencheur posé dans AutoPilot Terrain)' : ' — AUCUN DÉCLENCHEUR : lancer INSTALLER_JOURNEE dans AutoPilot Terrain')
        + (er ? ' — dernier échec le ' + er.auj + ' à ' + er.heure + ' : ' + er.message : ''));
    } catch (e) { ok(false, 'Feuille de route du matin : ' + e.message); }
    return l;
  }
};
