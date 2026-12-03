/**
 * =====================================================================
 *  K-TRON KCM-III - DIAGNOSTIC PARC 28 DOSEURS (Google Apps Script)
 * =====================================================================
 *  Back-end de l'application web (HtmlService) connecté à Google Drive.
 *
 *  Projet Apps Script = 2 fichiers seulement :
 *    - Code.gs     (ce fichier)
 *    - index.html  (fichier HTML nommé « index », contenu de src/index.html)
 *  Le manifeste appsscript.json est facultatif (autorisations déduites du code).
 *  Service avancé Drive facultatif (menu Services → Drive API) : indexation plus
 *  rapide ; sans lui, repli automatique sur DriveApp.
 *
 *  Plusieurs utilisateurs : déployer « Exécuter en tant que : utilisateur accédant »
 *  + « Tous les utilisateurs disposant d'un compte Google ». Les droits viennent du
 *  partage du dossier racine (Éditeur = dépôt, Lecteur = consultation). Le premier
 *  utilisateur identifié devient administrateur (propriété ADMIN_EMAILS).
 *
 *  Arborescence Drive gérée (créée automatiquement si absente) :
 *    <Racine> (par défaut « KTRON_KCM_III_Parc » dans Mon Drive)
 *      ├── E01 … E16 (zone 1), E21 … E32 (zone 2)  (17-20 n'existent pas)
 *      │     ├── Trace_*_LWF.txt / History_*.txt / captures (à plat)
 *      │     └── Traces/ Histories/ Screens/ (sous-dossiers optionnels)
 *      ├── _Audits/               (rapports d'audit JSON)
 *      └── KTRON_Synthese_Parc    (Google Sheet : cache des analyses + audits)
 *
 *  Fonctions appelées par le front (google.script.run) :
 *    getAppConfig, setRootFolder, initFleetFolders, setAdmins, resetRootFolder, setKcmLinks,
 *    getFleetIndexFromDrive, getDriveFileText, getDriveFilePayload,
 *    getDriveImageDataUrl, uploadFileToTube, setSnMapping,
 *    saveFileSummaries, saveTubeSummary, saveAuditReportToDrive,
 *    lireApparence, enregistrerApparence, saveCatchTest
 * =====================================================================
 */

var APP = {
  TITLE: 'K-Tron KCM-III - Diagnostic Parc 28 Doseurs',
  ROOT_NAME: 'KTRON_KCM_III_Parc',
  SHEET_NAME: 'KTRON_Synthese_Parc',
  AUDIT_FOLDER: '_Audits',
  SYNTHESE_FOLDER: 'Synthèse machines', // Google Doc cumulatif par machine + version texte pour une IA
  TUBES: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
  MAX_SCAN_DEPTH: 2,                 // dossier machine + 2 niveaux de sous-dossiers
  MAX_UPLOAD_B64_CHARS: 45 * 1024 * 1024,
  MAX_IMAGE_BYTES: 8 * 1024 * 1024,
  MAX_CELL_CHARS: 49000,             // limite Google Sheets : 50 000 caractères / cellule
  PROP_ROOT: 'ROOT_FOLDER_ID',
  PROP_SHEET: 'SHEET_ID',
  PROP_SNMAP: 'SN_MAP',
  PROP_SEUILS: 'SEUILS_SITE',
  PROP_ADMINS: 'ADMIN_EMAILS',     // administrateurs de l'app (e-mails séparés par des virgules)
  PROP_KCMLINKS: 'KCM_LINKS'       // { E05: 'http://192.168.x.x/dir.cgi' } : interface web de chaque KCM
};

var TEXT_EXT = /\.(txt|tsv|csv|log|json)$/i;
var IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif)$/i;

// ---------------------------------------------------------------------
// Point d'entrée Web App
// ---------------------------------------------------------------------
function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle(APP.TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

// ---------------------------------------------------------------------
// Utilitaires tubes
// ---------------------------------------------------------------------
function tubeId_(n) { return 'E' + ('0' + n).slice(-2); }
function isValidTubeNum_(n) { return (n >= 1 && n <= 16) || (n >= 21 && n <= 32); }
function allTubeIds_() { return APP.TUBES.map(tubeId_); }

/** Normalise un nom de dossier (01, 1, E01, T01, L01, Tube_01, Tube 01, Ligne 01) -> "E01" ou null. */
function normalizeTubeName_(name) {
  var m = String(name || '').trim().match(/^(?:E|T|L|M|TUBE|LIGNE)?[\s_-]?0*(\d{1,2})$/i);
  if (!m) return null;
  var n = parseInt(m[1], 10);
  return isValidTubeNum_(n) ? tubeId_(n) : null;
}

function assertTube_(tubeId) {
  var id = normalizeTubeName_(tubeId);
  if (!id) throw new Error('Identifiant machine invalide : ' + tubeId + ' (attendu E01-E16 ou E21-E32)');
  return id;
}

// ---------------------------------------------------------------------
// Configuration (Script Properties)
// ---------------------------------------------------------------------
function props_() { return PropertiesService.getScriptProperties(); }

function extractDriveId_(idOrUrl) {
  var s = String(idOrUrl || '').trim();
  var m = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/) || s.match(/^([a-zA-Z0-9_-]{10,})$/);
  return m ? m[1] : null;
}

/**
 * Dossier racine du parc (propriété ROOT_FOLDER_ID, commune à tous les utilisateurs).
 * Plusieurs utilisateurs : si le dossier est configuré mais inaccessible pour l'utilisateur courant
 * (pas partagé avec lui, ou supprimé), on lève une erreur explicite ; on ne recrée JAMAIS en silence
 * un autre dossier, ce qui casserait la configuration de tous. La création n'a lieu qu'au tout premier
 * lancement (aucun dossier configuré), par un administrateur.
 */
function getRootFolder_() {
  var p = props_();
  var id = p.getProperty(APP.PROP_ROOT);
  if (id) {
    var f = null;
    try { f = DriveApp.getFolderById(id); } catch (e) { f = null; }
    if (f && !f.isTrashed()) return f;
    throw new Error(messageAcces_());
  }
  if (!isAdmin_()) throw new Error('Le dossier du parc n\'est pas encore configuré : un administrateur de l\'app doit l\'ouvrir une première fois.');
  var it = DriveApp.getRootFolder().getFoldersByName(APP.ROOT_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(APP.ROOT_NAME);
  p.setProperty(APP.PROP_ROOT, folder.getId());
  return folder;
}

function messageAcces_() {
  var u = activeUser_();
  var a = admins_();
  return 'Le dossier Google Drive du parc n\'est pas accessible' + (u ? ' avec le compte ' + u : '') +
    ' : il n\'a pas été partagé avec ce compte, ou il a été supprimé. Demandez l\'accès' +
    (a.length ? ' à ' + a.join(', ') : ' à l\'administrateur de l\'app') + ' (partage du dossier en Éditeur pour déposer, en Lecteur pour consulter).';
}

// ---------------------------------------------------------------------
// Utilisateurs : identité, administrateurs, droits sur le dossier du parc
// ---------------------------------------------------------------------
/**
 * E-mail de l'utilisateur qui utilise l'app. Disponible quand l'app s'exécute « en tant qu'utilisateur
 * qui accède » ; vide pour un autre compte quand elle s'exécute « en tant que moi » hors Google Workspace.
 * Volontairement sans repli sur le compte d'exécution : sinon tout visiteur passerait pour le propriétaire.
 */
function activeUser_() {
  try { return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase(); } catch (e) { return ''; }
}

function admins_() {
  return String(props_().getProperty(APP.PROP_ADMINS) || '').split(',')
    .map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
}

/** Le premier utilisateur identifié devient administrateur (en pratique : la personne qui déploie). */
function isAdmin_() {
  var u = activeUser_();
  if (!u) return false;
  var a = admins_();
  if (!a.length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      a = admins_();
      if (!a.length) { props_().setProperty(APP.PROP_ADMINS, u); return true; }
    } finally { lock.releaseLock(); }
  }
  return a.indexOf(u) >= 0;
}

function assertAdmin_() {
  if (!isAdmin_()) throw new Error('Action réservée aux administrateurs de l\'app' + (admins_().length ? ' (' + admins_().join(', ') + ')' : '') + '.');
}

/** Peut-on déposer dans le dossier du parc ? Service avancé Drive si présent (exact), sinon partage déclaré. */
function peutEcrire_(folder) {
  if (hasAdvancedDrive_()) {
    try {
      var r = Drive.Files.get(folder.getId(), { fields: 'capabilities(canAddChildren)', supportsAllDrives: true });
      if (r && r.capabilities) return !!r.capabilities.canAddChildren;
    } catch (e) { /* repli ci-dessous */ }
  }
  var u = activeUser_();
  if (!u) return true; // exécution en tant que propriétaire : l'app écrit avec ses droits
  try {
    var acc = String(folder.getAccess(u));
    if (/VIEW|COMMENT/.test(acc)) return false;
  } catch (e) { /* inconnu : on laisse Drive trancher au moment de l'écriture */ }
  return true;
}

/** Remplace la liste des administrateurs (au moins un ; l'administrateur courant ne peut pas s'en retirer seul). */
function setAdmins(liste) {
  assertAdmin_();
  var a = (Array.isArray(liste) ? liste : String(liste || '').split(/[,;\s]+/))
    .map(function (x) { return String(x).trim().toLowerCase(); })
    .filter(function (x) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); });
  var u = activeUser_();
  if (u && a.indexOf(u) < 0) a.unshift(u);
  a = a.filter(function (x, i) { return a.indexOf(x) === i; }).slice(0, 20);
  props_().setProperty(APP.PROP_ADMINS, a.join(','));
  return getAppConfig();
}

/** Un administrateur repart d'un nouveau dossier racine (ancien dossier supprimé ou perdu). */
function resetRootFolder() {
  assertAdmin_();
  props_().deleteProperty(APP.PROP_ROOT);
  props_().deleteProperty(APP.PROP_SHEET);
  return getAppConfig();
}

function getSnMap_() {
  try { return JSON.parse(props_().getProperty(APP.PROP_SNMAP) || '{}'); } catch (e) { return {}; }
}

/** E-mail affiché dans les audits et CatchTests (vide si Google ne le communique pas). */
function currentUser_() { return activeUser_(); }

/**
 * Configuration et droits de l'utilisateur courant. Ne lève pas d'erreur : un accès manquant est
 * décrit dans erreurAcces pour que la page l'explique (au lieu d'un échec muet).
 */
function getAppConfig() {
  var user = activeUser_();
  var admin = isAdmin_();
  // admins : affichés dans le message d'accès refusé (à qui demander). snMap et kcmLinks (plan d'adressage
  // du réseau machines) seulement après un accès réussi au dossier du parc.
  var cfg = { user: user, admin: admin, admins: admins_(), snMap: {}, kcmLinks: {}, tubes: allTubeIds_(),
    rootId: null, rootName: null, rootUrl: null, sheetUrl: null, ecriture: false, erreurAcces: null, appUrl: null };
  try { cfg.appUrl = ScriptApp.getService().getUrl(); } catch (e) { cfg.appUrl = null; }
  var root;
  try { root = getRootFolder_(); } catch (e) { cfg.erreurAcces = e.message; return cfg; }
  cfg.rootId = root.getId(); cfg.rootName = root.getName(); cfg.rootUrl = root.getUrl();
  cfg.ecriture = peutEcrire_(root);
  cfg.snMap = getSnMap_(); cfg.kcmLinks = getKcmLinks_(); cfg.seuils = getSeuils_();
  var sheetId = props_().getProperty(APP.PROP_SHEET);
  if (sheetId) { try { cfg.sheetUrl = SpreadsheetApp.openById(sheetId).getUrl(); } catch (e) { cfg.sheetUrl = null; } }
  return cfg;
}

/**
 * Test de Google Docs pour l'utilisateur connecté : crée puis met à la corbeille un document vide.
 * Renvoie le message exact de Google en cas de refus (droit non accordé, service désactivé par l'administrateur…).
 */
function testerGoogleDocs() {
  var etape = 'création';
  try {
    var d = DocumentApp.create('Test K-Tron Diag (à supprimer)');
    etape = 'écriture';
    d.getBody().appendParagraph('test'); d.saveAndClose();
    etape = 'suppression';
    DriveApp.getFileById(d.getId()).setTrashed(true);
    return { ok: true };
  } catch (e) {
    var msg = String(e && e.message || e);
    var conseil = /autoris|permission|scope|authori/i.test(msg)
      ? 'Droit Google Docs non accordé à ce compte : dans l\'éditeur Apps Script, vérifiez que appsscript.json (Paramètres du projet > Afficher le fichier manifeste) contient bien le scope documents, exécutez une fonction pour accepter les autorisations, puis Déployer > Gérer les déploiements > Modifier > Nouvelle version. Si le message persiste, révoquez l\'accès de l\'app (myaccount.google.com > Sécurité > Applications tierces) et rouvrez-la.'
      : /disabled|désactiv|admin|domain|policy/i.test(msg) ? 'Google Docs semble bloqué par l\'administrateur Google Workspace pour ce compte ou cette app : à voir avec le service informatique.'
      : 'Erreur à l\'étape « ' + etape + ' ». Utilisez les formats HTML et PDF en attendant.';
    return { ok: false, etape: etape, detail: msg.slice(0, 500), conseil: conseil };
  }
}

/** Seuils du site (valeurs modifiées par rapport aux valeurs par défaut de l'app). */
function getSeuils_() {
  try { var o = JSON.parse(props_().getProperty(APP.PROP_SEUILS) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
/** Enregistre les seuils du site (administrateurs) : nombres seulement, clés en majuscules ; {} = valeurs par défaut. */
function saveSeuils(seuils) {
  assertAdmin_();
  var out = {};
  Object.keys(seuils || {}).slice(0, 60).forEach(function (k) {
    var v = Number(seuils[k]);
    if (/^[A-Z][A-Z0-9_]{1,40}$/.test(k) && isFinite(v)) out[k] = v;
  });
  props_().setProperty(APP.PROP_SEUILS, JSON.stringify(out));
  return out;
}

/** Change le dossier racine (ID ou URL Drive). */
function setRootFolder(idOrUrl) {
  assertAdmin_();
  var id = extractDriveId_(idOrUrl);
  if (!id) throw new Error('ID ou URL de dossier Drive invalide.');
  var f = DriveApp.getFolderById(id); // lève une erreur si inaccessible
  props_().setProperty(APP.PROP_ROOT, f.getId());
  return getAppConfig();
}

// ---------------------------------------------------------------------
// Dossiers machines
// ---------------------------------------------------------------------
/** Map E01 -> Folder pour les sous-dossiers directs de la racine reconnus comme machines. */
function mapTubeFolders_(root) {
  var map = {};
  var it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var id = normalizeTubeName_(f.getName());
    if (id && !map[id]) map[id] = f;
  }
  return map;
}

function getOrCreateTubeFolder_(tubeId) {
  var root = getRootFolder_();
  var map = mapTubeFolders_(root);
  return map[tubeId] || root.createFolder(tubeId);
}

/** Crée les 28 dossiers machines manquants (zone 1 : E01-E16, zone 2 : E21-E32). */
function initFleetFolders() {
  assertAdmin_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var root = getRootFolder_();
    var map = mapTubeFolders_(root);
    var created = [];
    allTubeIds_().forEach(function (id) {
      if (!map[id]) { root.createFolder(id); created.push(id); }
    });
    getSheet_(); // initialise aussi la feuille de synthèse
    return { created: created, rootUrl: root.getUrl() };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Listage Drive : service avancé Drive (1 appel paginé par dossier) si
// activé dans appsscript.json, sinon repli DriveApp (plus lent).
// ---------------------------------------------------------------------
var FOLDER_MIME = 'application/vnd.google-apps.folder';

function hasAdvancedDrive_() {
  try { return typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.list === 'function'; } catch (e) { return false; }
}

/** Enfants directs d'un dossier : {files:[{id,name,size,updated,mimeType,md5}], folders:[{id,name}]} */
function listChildren_(folderId) {
  var out = { files: [], folders: [] };
  if (hasAdvancedDrive_()) {
    try {
      var token = null;
      do {
        var req = {
          q: "'" + folderId + "' in parents and trashed = false",
          pageSize: 1000, supportsAllDrives: true, includeItemsFromAllDrives: true
        };
        if (token) req.pageToken = token;
        req.fields = 'nextPageToken, files(id, name, size, modifiedTime, mimeType, md5Checksum)';
        var res = Drive.Files.list(req);
        var items = res.files || res.items || [];
        items.forEach(function (f) {
          var name = f.name || f.title;
          if (f.mimeType === FOLDER_MIME) { out.folders.push({ id: f.id, name: name }); return; }
          out.files.push({
            id: f.id, name: name, size: Number(f.size || f.fileSize || 0),
            updated: Date.parse(f.modifiedTime || f.modifiedDate) || 0,
            mimeType: f.mimeType, md5: f.md5Checksum || ''
          });
        });
        token = res.nextPageToken;
      } while (token);
      return out;
    } catch (e) {
      out = { files: [], folders: [] }; // service avancé mal configuré : repli DriveApp
    }
  }
  var folder = DriveApp.getFolderById(folderId);
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue; // DriveApp liste aussi les éléments mis à la corbeille
    out.files.push({ id: f.getId(), name: f.getName(), size: f.getSize(), updated: f.getLastUpdated().getTime(), mimeType: f.getMimeType(), md5: '' });
  }
  var sub = folder.getFolders();
  while (sub.hasNext()) { var d = sub.next(); if (!d.isTrashed()) out.folders.push({ id: d.getId(), name: d.getName() }); }
  return out;
}

// ---------------------------------------------------------------------
// Indexation du parc (contrat spec §6 + extensions préfixées "_")
// ---------------------------------------------------------------------
function classifyName_(name) {
  if (IMAGE_EXT.test(name)) return 'screens';
  if (!TEXT_EXT.test(name)) return null;
  var base = name.toLowerCase();
  if (/^kgr/.test(base) || /settings[^\/]*\.json$/.test(base)) return 'configs';
  if (/\.json$/.test(base)) return null; // autre JSON : ignoré
  if (/hist|alarm|event/.test(base)) return 'histories';
  if (/trace|_lwf/.test(base)) return 'traces';
  return 'others';
}

/** Type imposé par un sous-dossier de rangement (Traces/, Histories/, Screens/). */
function kindOfFolder_(name) {
  var n = String(name || '').trim().toLowerCase();
  if (/^traces?$/.test(n)) return 'traces';
  if (/^histor(y|ies|ique|iques)$/.test(n)) return 'histories';
  if (/^(screens?|captures?)$/.test(n)) return 'screens';
  if (/^configs?$/.test(n)) return 'configs';
  return null;
}

function scanFolder_(folderId, prefix, depth, bucket, folderKind) {
  var ch = listChildren_(folderId);
  ch.files.forEach(function (f) {
    var kind = classifyName_(f.name);
    if (!kind) return;
    if (folderKind === 'configsHist') { if (kind !== 'configs') return; kind = 'configsHist'; }
    if (kind === 'others' && folderKind && folderKind !== 'screens') kind = folderKind;
    bucket[kind].push({ id: f.id, name: f.name, path: prefix + f.name, size: f.size, updated: f.updated, mimeType: f.mimeType });
  });
  if (depth >= APP.MAX_SCAN_DEPTH) return;
  ch.folders.forEach(function (d) {
    if (/^rapports?$/i.test(String(d.name).trim())) return; // rapports d'audit : pas des fichiers de la machine
    var k = folderKind === 'configs' && /^historique$/i.test(String(d.name).trim()) ? 'configsHist' : (kindOfFolder_(d.name) || folderKind);
    scanFolder_(d.id, prefix + d.name + '/', depth + 1, bucket, k);
  });
}

/**
 * Retourne { E01: {traces, histories, screens, others, folderId, folderUrl}, …,
 *            _config: {...}, _cache: {files: {...}, tubes: {...}} }
 * Les captures ne sont PAS encodées en base64 ici (chargement lazy via getDriveImageDataUrl).
 */
function getFleetIndexFromDrive() {
  var cfg = getAppConfig();
  if (cfg.erreurAcces) return { _config: cfg, _cache: { files: {}, tubes: {} }, _catchTests: {} };
  var root = getRootFolder_();
  var map = mapTubeFolders_(root);
  var out = {};
  var known = {};
  allTubeIds_().forEach(function (id) {
    var bucket = { traces: [], histories: [], screens: [], configs: [], configsHist: [], others: [] };
    var folder = map[id];
    if (folder) {
      scanFolder_(folder.getId(), '', 0, bucket, null);
      bucket.folderId = folder.getId();
      bucket.folderUrl = folder.getUrl();
      bucket.traces.forEach(function (f) { known[f.id] = 1; });
    }
    out[id] = bucket;
  });
  out._config = cfg;
  out._cache = readCache_(known);
  out._catchTests = readCatchTests_();
  return out;
}

// ---------------------------------------------------------------------
// Lecture de fichiers (limitée à l'arborescence du parc)
// ---------------------------------------------------------------------
/** Renvoie le fichier s'il est situé sous le dossier racine du parc, sinon lève une erreur. */
function getFileInRoot_(fileId) {
  var rootId = getRootFolder_().getId();
  var file = DriveApp.getFileById(fileId);
  var frontier = [file];
  for (var depth = 0; depth < 6 && frontier.length; depth++) {
    var next = [];
    for (var i = 0; i < frontier.length; i++) {
      var it = frontier[i].getParents();
      while (it.hasNext()) {
        var p = it.next();
        if (p.getId() === rootId) return file;
        next.push(p);
      }
    }
    frontier = next;
  }
  throw new Error('Accès refusé : ce fichier n\'appartient pas au dossier du parc.');
}

/** Contrat spec : texte brut (UTF-8, repli ISO-8859-1 si caractères invalides). */
function getDriveFileText(fileId) {
  var blob = getFileInRoot_(fileId).getBlob();
  var txt = blob.getDataAsString('UTF-8');
  if (txt.indexOf('�') >= 0) txt = blob.getDataAsString('ISO-8859-1');
  return txt;
}

/**
 * Contenu brut compressé gzip + base64 (≈ 10× plus léger pour les Traces 1 Hz).
 * Le décodage du texte (UTF-8 / Windows-1252) est fait côté navigateur.
 */
function getDriveFilePayload(fileId, opts) {
  opts = opts || {};
  var file = getFileInRoot_(fileId);
  var blob = file.getBlob();
  var data, enc;
  if (opts.gzip === false) {
    data = Utilities.base64Encode(blob.getBytes());
    enc = 'b64';
  } else {
    data = Utilities.base64Encode(Utilities.gzip(blob).getBytes());
    enc = 'gzip-b64';
  }
  return { id: fileId, name: file.getName(), size: file.getSize(), enc: enc, data: data };
}

function getDriveImageDataUrl(fileId) {
  var file = getFileInRoot_(fileId);
  if (file.getSize() > APP.MAX_IMAGE_BYTES) throw new Error('Image trop volumineuse : ' + file.getName());
  var blob = file.getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// ---------------------------------------------------------------------
// Dépôt de fichiers dans le dossier machine
// ---------------------------------------------------------------------
function sanitizeFileName_(name) {
  var s = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, '_').trim();
  if (!s || s === '.' || s === '..') throw new Error('Nom de fichier invalide.');
  return s.slice(0, 200);
}

/** Sous-dossier de rangement (Traces/Histories/Screens) ; vide = à plat. */
function getSubFolder_(tubeFolder, sub) {
  if (!sub) return tubeFolder;
  var allowed = { Traces: 1, Histories: 1, Screens: 1, Config: 1 };
  if (!allowed[sub] && !kindOfFolder_(sub)) return tubeFolder; // nom existant reconnu (Trace, History, Historiques…)
  var it = tubeFolder.getFoldersByName(sub);
  return it.hasNext() ? it.next() : tubeFolder.createFolder(sub);
}

/** Tous les fichiers de l'arborescence d'une machine (dossier + sous-dossiers). */
function listTubeFiles_(folderId, depth, acc) {
  acc = acc || [];
  var ch = listChildren_(folderId);
  ch.files.forEach(function (f) { acc.push(f); });
  if ((depth || 0) < APP.MAX_SCAN_DEPTH) ch.folders.forEach(function (d) { listTubeFiles_(d.id, (depth || 0) + 1, acc); });
  return acc;
}

/** Vrai si les octets a sont exactement le début des octets b. */
function isPrefix_(a, b) {
  if (a.length > b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function md5Hex_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes).map(function (b) {
    var h = (b & 0xff).toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('');
}

function escapeRe_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/**
 * Dépose un fichier dans le dossier machine (idempotent, comparaison par empreinte MD5).
 * @param {string} tubeId   E01..E16 / E21..E32
 * @param {string} fileName nom d'origine (Trace_2026…_LWF.txt, History_2026….txt, capture…)
 * @param {{enc:string, data:string}} payload  'gzip-b64' (texte compressé) ou 'b64' (brut)
 * @param {{mimeType?:string, sn?:string, kind?:string, subFolder?:string}} meta
 * @return {{status:'created'|'duplicate'|'renamed'|'updated', id, name, url, tube}}
 *   - duplicate : un fichier au contenu IDENTIQUE (même MD5) existe déjà sous ce nom ou « nom__k » : rien n'est écrit ;
 *                 contientPlus=true : le nouveau contenu est le début d'une version plus longue déjà présente (id renvoyé)
 *   - updated   : le fichier a grossi (History ou Trace en cours d'écriture, collecté à nouveau) : l'ancienne version,
 *                 début exact du nouveau contenu, est mise à la corbeille et remplacée sous le même nom
 *   - renamed   : même nom mais contenu différent -> enregistré sous « nom__k.ext » (première valeur libre)
 */
function uploadFileToTube(tubeId, fileName, payload, meta) {
  meta = meta || {};
  var tube = assertTube_(tubeId);
  var name = sanitizeFileName_(fileName);
  if (!payload || typeof payload.data !== 'string') throw new Error('Contenu manquant.');
  if (payload.data.length > APP.MAX_UPLOAD_B64_CHARS) throw new Error('Fichier trop volumineux pour un envoi unique (' + name + ').');

  var bytes = Utilities.base64Decode(payload.data);
  var blob;
  if (payload.enc === 'gzip-b64') {
    blob = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip', name + '.gz'));
  } else {
    blob = Utilities.newBlob(bytes);
  }
  var mime = meta.mimeType || (IMAGE_EXT.test(name) ? 'image/' + name.split('.').pop().toLowerCase().replace('jpg', 'jpeg') : 'text/plain');
  blob.setContentType(mime);
  blob.setName(name);
  var content = blob.getBytes();
  var size = content.length;
  var digest = md5Hex_(content);

  // Un fichier reconnu par son CONTENU (Trace/History) mais pas par son nom est rangé dans
  // le sous-dossier correspondant, pour être correctement classé à la prochaine indexation.
  var sub = meta.subFolder || '';
  var expected = meta.kind === 'trace' ? 'traces' : meta.kind === 'history' ? 'histories' : null;
  if (expected && classifyName_(name) !== expected) sub = expected === 'traces' ? 'Traces' : 'Histories';
  var estConfig = meta.kind === 'kgr' || meta.kind === 'reglages' || classifyName_(name) === 'configs';
  if (estConfig && !meta.subFolder) sub = 'Config';

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var tubeFolder = getOrCreateTubeFolder_(tube);
    // Sans sous-dossier demandé (collecte KCM, envoi « à plat ») : suivre le rangement existant de la machine
    // (un dossier Histories / Traces / Config déjà présent reçoit les fichiers de son type).
    if (!sub) {
      var voulu = (meta.kind === 'history' || classifyName_(name) === 'histories') ? 'histories' : (meta.kind === 'trace' || classifyName_(name) === 'traces') ? 'traces' : null;
      if (voulu) {
        var sd = tubeFolder.getFolders();
        while (sd.hasNext()) { var dd = sd.next(); if (!dd.isTrashed() && kindOfFolder_(dd.getName()) === voulu) { sub = dd.getName(); break; } }
      }
    }
    var dot = name.lastIndexOf('.');
    var base = dot > 0 ? name.slice(0, dot) : name;
    var ext = dot > 0 ? name.slice(dot) : '';
    var re = new RegExp('^' + escapeRe_(base) + '(__\\d+)?' + escapeRe_(ext) + '$');
    var family = listTubeFiles_(tubeFolder.getId(), 0).filter(function (f) { return re.test(f.name); });
    for (var i = 0; i < family.length; i++) {
      var f = family[i];
      if (f.size !== size) continue;
      var md5 = f.md5 || md5Hex_(DriveApp.getFileById(f.id).getBlob().getBytes());
      if (md5 === digest) {
        if (meta.sn) saveSn_(meta.sn, tube);
        return { status: 'duplicate', id: f.id, name: f.name, url: 'https://drive.google.com/file/d/' + f.id + '/view', tube: tube };
      }
    }
    // Configuration Modbus (KGR_BuiltIn) : une seule version par machine. Un contenu différent
    // REMPLACE l'ancien (nouveau fichier créé d'abord, anciens mis à la corbeille ensuite).
    if (estConfig) {
      var dossierCfg = null;
      if (family.length) { try { var pc = DriveApp.getFileById(family[0].id).getParents(); if (pc.hasNext()) dossierCfg = pc.next(); } catch (e) { dossierCfg = null; } }
      var dossierNeuf = dossierCfg || getSubFolder_(tubeFolder, sub);
      var nfc = dossierNeuf.createFile(blob);
      // Les versions précédentes sont ARCHIVÉES (Config/Historique/KGR_BuiltIn_vAAAAMMJJ-HHMMSS.txt), pas supprimées
      var remplC = [], archives = [];
      var stampC = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
      var histo = null;
      family.forEach(function (o, k) {
        try {
          if (!histo) { var ih = dossierNeuf.getFoldersByName('Historique'); histo = ih.hasNext() ? ih.next() : dossierNeuf.createFolder('Historique'); }
          var fo = DriveApp.getFileById(o.id);
          var nomA = base + '_v' + stampC + (k ? '-' + (k + 1) : '') + ext;
          fo.setName(nomA); fo.moveTo(histo);
          remplC.push(o.id); archives.push({ id: o.id, name: nomA });
        } catch (e) {
          try { DriveApp.getFileById(o.id).setTrashed(true); remplC.push(o.id); } catch (e2) { /* conservé */ }
        }
      });
      if (meta.sn) saveSn_(meta.sn, tube);
      var resC = { status: remplC.length ? 'updated' : 'created', id: nfc.getId(), name: name, url: nfc.getUrl(), tube: tube, size: size, updated: nfc.getLastUpdated().getTime() };
      if (remplC.length) { resC.replacedId = remplC[0]; resC.replacedIds = remplC; resC.archives = archives; }
      journaliserConfig_(tube, meta.kgrDiff, archives.length ? archives[0] : null, name);
      return resC;
    }
    // Versions successives d'un fichier en cours d'écriture (History, Trace collectée pendant l'enregistrement) :
    //  - le nouveau contenu est le DÉBUT d'une version plus grande déjà présente -> doublon, rien n'est écrit ;
    //  - des versions plus petites sont le début du nouveau contenu -> le nouveau fichier est créé D'ABORD
    //    (rien n'est perdu si la création échoue), puis toutes ces versions partent à la corbeille.
    var octets = {};
    var lire = function (f) {
      if (!(f.id in octets)) { try { octets[f.id] = DriveApp.getFileById(f.id).getBlob().getBytes(); } catch (e) { octets[f.id] = null; } }
      return octets[f.id];
    };
    for (var h = 0; h < family.length; h++) {
      var big = family[h];
      if (!(big.size > size)) continue;
      var bb = lire(big);
      if (bb && isPrefix_(content, bb)) {
        if (meta.sn) saveSn_(meta.sn, tube);
        return { status: 'duplicate', id: big.id, name: big.name, url: 'https://drive.google.com/file/d/' + big.id + '/view', tube: tube, contientPlus: true, size: big.size };
      }
    }
    var prefixes = family.filter(function (o) { if (!(o.size > 0 && o.size < size)) return false; var ob = lire(o); return !!ob && isPrefix_(ob, content); });
    if (prefixes.length) {
      prefixes.sort(function (x, y) { return (x.name === name ? 0 : 1) - (y.name === name ? 0 : 1); });
      var dossier = null;
      try { var par = DriveApp.getFileById(prefixes[0].id).getParents(); if (par.hasNext()) dossier = par.next(); } catch (e) { dossier = null; }
      var nomsPris = {};
      family.forEach(function (f) { nomsPris[f.name] = 1; });
      prefixes.forEach(function (o) { delete nomsPris[o.name]; });
      var nomNeuf = name;
      if (nomsPris[nomNeuf]) { var kk = 2; while (nomsPris[base + '__' + kk + ext]) kk++; nomNeuf = base + '__' + kk + ext; }
      blob.setName(nomNeuf);
      var nf = (dossier || getSubFolder_(tubeFolder, sub)).createFile(blob);
      var remplaces = [], gardes = [];
      prefixes.forEach(function (o) {
        try { DriveApp.getFileById(o.id).setTrashed(true); remplaces.push(o.id); } catch (e) { gardes.push(o.name); }
      });
      if (gardes.indexOf(nomNeuf) >= 0) { // ancienne version impossible à supprimer et de même nom : le nouveau prend un nom libre
        nomsPris[nomNeuf] = 1; gardes.forEach(function (g) { nomsPris[g] = 1; });
        var k3 = 2; while (nomsPris[base + '__' + k3 + ext]) k3++;
        nomNeuf = base + '__' + k3 + ext;
        nf.setName(nomNeuf);
      }
      if (meta.sn) saveSn_(meta.sn, tube);
      if (!remplaces.length) return { status: 'renamed', id: nf.getId(), name: nomNeuf, url: nf.getUrl(), tube: tube, size: size, updated: nf.getLastUpdated().getTime() };
      return { status: 'updated', id: nf.getId(), name: nomNeuf, url: nf.getUrl(), tube: tube, size: size, updated: nf.getLastUpdated().getTime(), replacedId: remplaces[0], replacedIds: remplaces };
    }
    var status = 'created';
    var taken = {};
    family.forEach(function (f) { taken[f.name] = 1; });
    if (taken[name]) {
      var k = 2;
      while (taken[base + '__' + k + ext]) k++;
      name = base + '__' + k + ext;
      blob.setName(name);
      status = 'renamed';
    }
    var file = getSubFolder_(tubeFolder, sub).createFile(blob);
    if (meta.sn) saveSn_(meta.sn, tube);
    return { status: status, id: file.getId(), name: name, url: file.getUrl(), tube: tube, size: size, updated: file.getLastUpdated().getTime() };
  } finally {
    lock.releaseLock();
  }
}

/** Journal des changements de configuration Modbus (onglet « Configurations KCM »). */
function journaliserConfig_(tube, diff, archive, fichier) {
  if (!Array.isArray(diff) || !diff.length) return;
  try {
    var det = diff.slice(0, 60).map(function (d) {
      return String(d && d.libelle || '').slice(0, 80) + ' : ' + String(d && d.a != null ? d.a : '-').slice(0, 80) + ' -> ' + String(d && d.b != null ? d.b : '-').slice(0, 80);
    }).join('\n') + (diff.length > 60 ? '\n(+' + (diff.length - 60) + ')' : '');
    var sh = getSheet_().getSheetByName(SHEETS.CONFIGS.name);
    if (sh.getRange(1, 7).getValue() === '') sh.getRange(1, 7).setValue('Fichier').setFontWeight('bold'); // onglet créé avant cette colonne
    sh.appendRow([
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
      currentUser_(), tube, diff.length, "'" + det, archive ? 'https://drive.google.com/file/d/' + archive.id + '/view' : '', String(fichier || '').slice(0, 80)
    ]);
  } catch (e) { /* journal facultatif : le fichier est déjà enregistré */ }
}

// ---------------------------------------------------------------------
// Association numéro de série KCM -> machine (routage automatique des dépôts)
// ---------------------------------------------------------------------
function saveSn_(sn, tube) {
  sn = String(sn || '').trim();
  if (!sn || sn === '-' || sn.length > 40) return;
  var map = getSnMap_();
  if (map[sn] === tube) return;
  map[sn] = tube;
  props_().setProperty(APP.PROP_SNMAP, JSON.stringify(map));
}

// ---------------------------------------------------------------------
// Liens vers l'interface web de chaque KCM (réseau local de l'usine)
// ---------------------------------------------------------------------
/**
 * Normalise une adresse saisie : « 192.168.1.20 » -> « http://192.168.1.20/dir.cgi ».
 * Seuls http et https sont acceptés (jamais javascript:, data:, file:). Renvoie '' si vide, null si invalide.
 */
function normalizeKcmUrl_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^:\/]+:\d+/.test(s)) return null; // autre schéma (javascript:, data:…)
    s = 'http://' + s;
  }
  var m = s.match(/^(https?):\/\/([A-Za-z0-9.\-]+|\[[0-9A-Fa-f:]+\])(:\d{1,5})?(\/[^\s"'<>\\]*)?$/i);
  if (!m) return null;
  var chemin = m[4] || '';
  if (chemin === '' || chemin === '/') chemin = '/dir.cgi';
  return m[1].toLowerCase() + '://' + m[2] + (m[3] || '') + chemin;
}

function getKcmLinks_() {
  try { var o = JSON.parse(props_().getProperty(APP.PROP_KCMLINKS) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
}

/** Enregistre les liens des machines fournies ({ E05: '192.168.1.20', E06: '' }). Réservé aux comptes Éditeur. */
function setKcmLinks(map) {
  if (!map || typeof map !== 'object') throw new Error('Liens invalides.');
  if (!peutEcrire_(getRootFolder_())) throw new Error('Lecture seule : votre compte ne peut pas modifier les liens des KCM.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var cur = getKcmLinks_(), erreurs = [];
    Object.keys(map).forEach(function (k) {
      var id = normalizeTubeName_(k);
      if (!id) { erreurs.push(k + ' : machine inconnue'); return; }
      var u = normalizeKcmUrl_(map[k]);
      if (u === null) { erreurs.push(id + ' : adresse invalide'); return; }
      if (u) cur[id] = u; else delete cur[id];
    });
    if (erreurs.length) throw new Error('Rien n\'a été enregistré. ' + erreurs.join(' ; ') + '. Format attendu : 192.168.1.20 ou http://192.168.1.20/dir.cgi');
    props_().setProperty(APP.PROP_KCMLINKS, JSON.stringify(cur));
    return cur;
  } finally { lock.releaseLock(); }
}

function setSnMapping(sn, tubeId) {
  if (!peutEcrire_(getRootFolder_())) throw new Error('Lecture seule : votre compte ne peut pas modifier les numéros de série des KCM.');
  if (!String(sn == null ? '' : sn).trim() || String(sn).trim() === '-' || String(sn).trim().length > 40) throw new Error('N° de série invalide.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!tubeId) {
      var map = getSnMap_();
      delete map[String(sn).trim()];
      props_().setProperty(APP.PROP_SNMAP, JSON.stringify(map));
    } else {
      saveSn_(sn, assertTube_(tubeId));
    }
    return getSnMap_();
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Google Sheet de synthèse (cache des analyses + journal des audits)
// ---------------------------------------------------------------------
var SHEETS = {
  FILES: { name: 'Fichiers', textCols: [1, 2, 3], head: ['FileId', 'Machine', 'Nom', 'Type', 'Version', 'MAJ', 'Début', 'Fin', 'Points', '% GRAV', 'Bilan masse %', 'R² min', 'Vis moy. %', 'Arrêts', 'Pics PERT>200', 'JSON'] },
  TUBES: { name: 'Machines', textCols: [1, 2, 7], head: ['Machine', 'Signature', 'Version', 'MAJ', 'Santé', 'Score priorité', 'SN', '% GRAV', 'Bilan masse %', 'R² min', 'CalibCorr %', 'Alarmes 53', 'Alarmes 54', 'Dérive tare kg/30j', 'Constats', 'JSON'] },
  AUDITS: { name: 'Audits', head: ['Date', 'Utilisateur', 'Machine active', 'Machines analysées', 'Fichier JSON'] },
  CONFIGS: { name: 'Configurations KCM', textCols: [3], head: ['Date', 'Utilisateur', 'Machine', 'Différences', 'Détail', 'Ancienne version', 'Fichier'] },
  CATCH: { name: 'CatchTests', textCols: [2], head: ['Date', 'Machine', 'Masse étalon (kg)', 'Totalisateur KCM (kg)', 'Écart (%)', 'Durée (min)', 'Note', 'Utilisateur', 'Horodatage (ms)'] }
};

function getSheet_() {
  var p = props_();
  var id = p.getProperty(APP.PROP_SHEET);
  var ss = null;
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
    if (!ss) throw new Error('La Google Sheet de synthèse n\'est pas accessible avec ce compte : elle doit être dans le dossier du parc partagé (ou partagée en Éditeur).');
  }
  if (!ss) {
    var root = getRootFolder_();
    ss = SpreadsheetApp.create(APP.SHEET_NAME);
    // La Sheet doit être dans le dossier du parc pour hériter de son partage : sinon on l'annule
    // (compte en lecture seule) plutôt que de pointer tout le monde vers une Sheet privée.
    try { DriveApp.getFileById(ss.getId()).moveTo(root); }
    catch (e) {
      try { DriveApp.getFileById(ss.getId()).setTrashed(true); } catch (e2) { /* ignoré */ }
      throw new Error('Impossible de créer la Google Sheet de synthèse dans le dossier du parc : ce compte n\'a pas le droit d\'y écrire (partage en Éditeur nécessaire).');
    }
    p.setProperty(APP.PROP_SHEET, ss.getId());
  }
  Object.keys(SHEETS).forEach(function (k) {
    var def = SHEETS[k];
    var sh = ss.getSheetByName(def.name);
    if (!sh) {
      sh = ss.insertSheet(def.name);
      sh.getRange(1, 1, 1, def.head.length).setValues([def.head]).setFontWeight('bold');
      sh.setFrozenRows(1);
      // Colonnes d'identifiants en texte brut : Sheets convertirait « 1e5 » ou « 00123 » en nombres
      (def.textCols || []).forEach(function (c) { sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'); });
    }
  });
  var dflt = ss.getSheetByName('Feuille 1') || ss.getSheetByName('Sheet1');
  if (dflt && ss.getSheets().length > 1) ss.deleteSheet(dflt);
  return ss;
}

/** Lit le cache. Si `known` (map fileId -> 1) est fourni, ne renvoie que les fichiers encore présents. */
function readCache_(known) {
  var cache = { files: {}, tubes: {} };
  var id = props_().getProperty(APP.PROP_SHEET);
  if (!id) return cache;
  var ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) { return cache; }
  var shF = ss.getSheetByName(SHEETS.FILES.name);
  if (shF && shF.getLastRow() > 1) {
    var vf = shF.getRange(2, 1, shF.getLastRow() - 1, SHEETS.FILES.head.length).getValues();
    vf.forEach(function (r) {
      var id = String(r[0]);
      if (known && !known[id]) return;
      if (!r[15]) return;
      try { cache.files[id] = { v: Number(r[4]), summary: JSON.parse(r[15]) }; } catch (e) { /* ligne corrompue ignorée */ }
    });
  }
  var shT = ss.getSheetByName(SHEETS.TUBES.name);
  if (shT && shT.getLastRow() > 1) {
    var vt = shT.getRange(2, 1, shT.getLastRow() - 1, SHEETS.TUBES.head.length).getValues();
    vt.forEach(function (r) {
      if (!r[15]) return;
      try { cache.tubes[String(r[0])] = { sig: String(r[1]).replace(/^s:/, ''), v: Number(r[2]), summary: JSON.parse(r[15]) }; } catch (e) { /* ignorée */ }
    });
  }
  return cache;
}

/** Texte de cellule tronqué (colonnes lisibles uniquement - jamais pour du JSON). */
function clip_(s) {
  s = String(s);
  return s.length > APP.MAX_CELL_CHARS ? s.slice(0, APP.MAX_CELL_CHARS - 1) + '…' : s;
}
/** JSON de cache : jamais tronqué (JSON invalide) ; vide si toujours trop long après réduction. */
function jsonCell_(obj) {
  var json = JSON.stringify(obj);
  return json.length > APP.MAX_CELL_CHARS ? '' : json;
}
function num_(v) { return (typeof v === 'number' && isFinite(v)) ? v : ''; }
function date_(ms) { return (typeof ms === 'number' && isFinite(ms)) ? Utilities.formatDate(new Date(ms), 'UTC', 'yyyy-MM-dd HH:mm:ss') : ''; }

/** Upsert d'une ligne dont la clé est en colonne A. */
function upsertRows_(sh, rows) {
  var last = sh.getLastRow();
  var keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  rows.forEach(function (row) {
    var i = keys.indexOf(String(row[0]));
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
    else { sh.appendRow(row); keys.push(String(row[0])); }
  });
}

/** Cache des synthèses par fichier Trace (évite de recharger les gros fichiers). */
function saveFileSummaries(list) {
  if (!list || !list.length) return 0;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = getSheet_().getSheetByName(SHEETS.FILES.name);
    var rows = list.filter(function (x) { return x && x.fileId && x.summary; }).map(function (x) {
      var s = x.summary, d = x.derived || {};
      var json = jsonCell_(s);
      if (!json) { s.mduCodes = {}; json = jsonCell_(s); }
      return [x.fileId, x.tube || '', x.name || '', x.kind || 'trace', x.v || s.v || '', date_(new Date().getTime()),
        date_(s.tStart), date_(s.tEnd), num_(s.pts), num_(d.gravPct), num_(d.depErrPct), num_(d.r2Min), num_(d.avgDrv),
        num_(s.stops), num_(s.pert200), json];
    });
    upsertRows_(sh, rows);
    return rows.length;
  } finally {
    lock.releaseLock();
  }
}

/** Cache de la synthèse machine (Traces agrégées + History fusionné). */
function saveTubeSummary(tubeId, signature, version, summary) {
  var tube = assertTube_(tubeId);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = getSheet_().getSheetByName(SHEETS.TUBES.name);
    var s = summary || {};
    var h = s.hist || {};
    var json = jsonCell_(s);
    if (!json) { s.findings = (s.findings || []).slice(0, 30); json = jsonCell_(s); }
    var constats = (s.findings || []).filter(function (f) { return f.sev !== 'ok'; })
      .map(function (f) { return '[' + f.det + '] ' + f.title; }).join('\n');
    // Préfixe « s: » : empêche Sheets d'interpréter la signature (base 36) comme un nombre (« 1e5 » -> 100000)
    upsertRows_(sh, [[tube, 's:' + String(signature || ''), version || s.v || '', date_(new Date().getTime()), s.health || '', num_(s.score), s.sn || '',
      num_(s.gravPct), num_(s.depErrPct), num_(s.r2Min), num_(h.calibCorrLast), num_(h.a53), num_(h.a54), num_(h.tareDriftKg30d),
      clip_(constats), json]]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Rapport d'audit (contrat spec §6)
// ---------------------------------------------------------------------
function saveAuditReportToDrive(reportJsonString) {
  var report;
  try { report = JSON.parse(reportJsonString); } catch (e) { throw new Error('Rapport JSON invalide.'); }
  var root = getRootFolder_();
  var it = root.getFoldersByName(APP.AUDIT_FOLDER);
  var folder = it.hasNext() ? it.next() : root.createFolder(APP.AUDIT_FOLDER);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  var name = 'Audit_KTron_' + (report.activeTube || 'Parc') + '_' + stamp + '.json';
  var file = folder.createFile(name, reportJsonString, 'application/json');
  var user = '';
  user = currentUser_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    getSheet_().getSheetByName(SHEETS.AUDITS.name).appendRow([
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
      user, report.activeTube || '', report.loadedTubesCount || 0, file.getUrl()
    ]);
  } finally {
    lock.releaseLock();
  }
  return { url: file.getUrl(), name: name };
}

// ---------------------------------------------------------------------
// Rapport d'audit d'une machine : HTML, PDF, Google Doc ou Google Sheet dans <machine>/Rapports (+ fichier de suivi)
// (modèle neutre construit par l'app : sections de paragraphes, tableaux et listes)
// ---------------------------------------------------------------------
var RAPPORT_TONS_ = { crit: '#FEE4E2', warn: '#FEF0C7' };
/** Dossier « Synthèse machines » à la racine du parc (Google Doc cumulatif par machine, textes pour une IA). */
function dossierSynthese_() {
  var root = getRootFolder_(), it = root.getFoldersByName(APP.SYNTHESE_FOLDER);
  while (it.hasNext()) { var d = it.next(); if (!d.isTrashed()) return d; }
  var nd = root.createFolder(APP.SYNTHESE_FOLDER);
  nd.createFile('LISEZ-MOI_IA.md', LISEZ_MOI_IA_, 'text/markdown');
  return nd;
}
/** Rapport en Markdown (même contenu que le Google Doc), pour une lecture par une IA ou un humain. */
function rapportMarkdown_(m) {
  var md = function (v) { return texteRapport_(v).replace(/\r?\n/g, ' '); };
  var cel = function (v) { return md(v).replace(/\|/g, '\\|'); };
  var L = ['', '---', '', '## ' + (m.parc ? 'Synthèse du parc du ' : 'Rapport du ') + m.date + ' à ' + m.heure + ' : ' + md(m.etatLibelle || m.etat || '') + (m.score != null ? ' (score de priorité ' + m.score + ')' : ''), '',
    m.parc ? '- Périmètre : tout le parc' : '- Machine : ' + md(m.machine) + ' (zone ' + md(m.zone || '-') + ')', '- Auteur : ' + md(m.auteur || '-'), '- Constats : ' + md(m.resume || '-'), ''];
  (m.sections || []).forEach(function (s) {
    L.push('### ' + md(s.titre), '');
    (s.blocs || []).forEach(function (b) {
      if (b.t === 'p') L.push(md(b.texte), '');
      else if (b.t === 'etat') L.push('**[' + md(b.libelle) + ']** ' + md(b.texte), '');
      else if (b.t === 'liste') { (b.items || []).forEach(function (it, i) { L.push((b.ordonnee ? (i + 1) + '. ' : '- ') + md(it)); }); L.push(''); }
      else if (b.t === 'kv') { (b.lignes || []).forEach(function (l) { L.push('- **' + md(l[0]) + '** : ' + md(l[1])); }); L.push(''); }
      else if (b.t === 'table' && (b.entetes || []).length) {
        L.push('| ' + b.entetes.map(cel).join(' | ') + ' |', '|' + b.entetes.map(function () { return ' --- '; }).join('|') + '|');
        (b.lignes || []).forEach(function (l) { L.push('| ' + l.map(cel).join(' | ') + ' |'); });
        L.push('');
      }
    });
  });
  return L.join('\n');
}
/** Ajoute le rapport à « Synthese_<machine>.md » (créé au premier rapport). Renvoie l'URL, ou '' en cas d'échec. */
function ajouterSyntheseTexte_(syn, id, m) {
  try {
    var nom = 'Synthese_' + id + '.md', it = syn.getFilesByName(nom), f = null;
    while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) { f = x; break; } }
    var bloc = rapportMarkdown_(m);
    if (f) f.setContent(f.getBlob().getDataAsString('UTF-8') + '\n' + bloc);
    else f = syn.createFile(nom, (id === 'Parc' ? '# Synthèse du parc K-Tron\n\nSynthèses successives de tout le parc, de la plus ancienne à la plus récente (voir LISEZ-MOI_IA.md).\n'
      : '# Synthèse de vie de la machine ' + id + '\n\nDoseur K-Tron KCM-III. Rapports d\'audit successifs, du plus ancien au plus récent (voir LISEZ-MOI_IA.md).\n') + bloc, 'text/markdown');
    return f.getUrl();
  } catch (e) { return ''; }
}
var LISEZ_MOI_IA_ = [
  '# Dossier « Synthèse machines » : mode d\'emploi pour une analyse (humaine ou IA)',
  '',
  'Parc de 28 doseurs K-Tron KCM-III (machines E01 à E16 en zone 1, E21 à E32 en zone 2), analysés par l\'application K-Tron Diag.',
  '',
  '## Contenu',
  '- `Synthese_<machine>` (Google Doc) et `Synthese_<machine>.md` (même contenu en texte) : un rapport d\'audit ajouté à la suite à chaque génération, du plus ancien au plus récent. Comparer les rapports successifs pour voir ce qui s\'améliore ou se dégrade.',
  '- `Synthese_Parc` (Google Doc, état actuel) et `Synthese_Parc.md` (synthèses successives) : tout le parc dans un document. Classement des priorités, priorités métrologie, plan d\'intervention global, constats par occurrence, dosage, remplissages, détecteurs balance D1 à D5, dérives, perturbations, alarmes, réglages KCM différents du parc (machine déréglée), écarts à la médiane, couverture des données, seuils. Commencer par ce document, puis ouvrir les synthèses des machines prioritaires.',
  '- Chaque rapport : synthèse (état, période, temps de marche), constats classés, plan d\'action, indicateurs de dosage, balance, remplissages, History (alarmes, calibrations, tares), réglages du doseur, configuration Modbus, fiche de vie.',
  '',
  '## Lecture',
  '- État : Conforme, À surveiller, Critique, Non analysée. Critique = au moins un constat critique.',
  '- Score de priorité : sans maximum, sert à classer les machines entre elles. Les alarmes plus anciennes que la fenêtre récente (30 jours par défaut, réglable dans Seuils du site) ne comptent que pour 10 %.',
  '- Non représentatif : moins de 1 h de marche dans les fichiers (réglable) ; machine non jugée, score 0.',
  '- Atypique vs parc : indicateur loin de la médiane des autres doseurs (écart robuste, au moins 5 machines).',
  '- Codes des constats : D = balance (D1 frottement / calibration, D2 bruit ou dérive à l\'arrêt, D3 feed factor, D4 zéro / tare, D5 surcharges), P = dosage et process, R = remplissages, H = alarmes du History, C = contexte (C1 aucune production), T = horloge.',
  '- Les seuils sont indicatifs : ils ne remplacent pas un CatchTest (pesée de contrôle), seule preuve de la justesse réelle du débit.',
  '- Heures : celles du KCM. Un décalage d\'horloge mesuré à la collecte est indiqué dans la synthèse (« Horloge du KCM »).',
  '- Taux d\'arôme : taux recette = arôme ÷ (produit + arôme). Si le KCM reçoit le poids de produit en consigne, son rapport doit valoir t ÷ (1 − t).',
  '',
  '## Précautions',
  '- Un temps de marche nul ou très faible rend les indicateurs de dosage non représentatifs.',
  '- Une alarme ancienne (antécédent) ne signifie pas une panne en cours : regarder la date de la dernière occurrence.',
  '- Ne pas conclure sur une seule machine sans la comparer au reste du parc et aux rapports précédents.'
].join('\n');

/** Dossier « Rapports » de la machine (dans son dossier Drive) : rapports et fichier de suivi au même endroit que ses fichiers. */
function dossierAudit_(machine) {
  var tf = getOrCreateTubeFolder_(machine);
  var sd = tf.getFolders();
  while (sd.hasNext()) { var d = sd.next(); if (!d.isTrashed() && /^rapports?$/i.test(String(d.getName()).trim())) return d; }
  return tf.createFolder('Rapports');
}
/**
 * Fichier de suivi de la machine (Google Sheet « Suivi_<machine> » dans Rapports) : une ligne par rapport généré,
 * pour garder la vie de la machine (état, score, auteur, lien) d'un audit à l'autre.
 */
function noterSuiviMachine_(dossier, id, modele, format, url) {
  try {
    var nom = 'Suivi_' + id, it = dossier.getFilesByName(nom), ss;
    if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
    else {
      ss = SpreadsheetApp.create(nom);
      DriveApp.getFileById(ss.getId()).moveTo(dossier);
      var sh0 = ss.getSheets()[0];
      sh0.setName('Suivi ' + id);
      sh0.getRange(1, 1, 1, 7).setValues([['Date', 'Auteur', 'État', 'Score de priorité', 'Constats', 'Format', 'Rapport']]).setFontWeight('bold');
      sh0.setFrozenRows(1);
    }
    var sh = ss.getSheets()[0];
    var cel = function (v) { var t = texteRapport_(v).slice(0, 500); return /^[=+@-]/.test(t) ? "'" + t : t; };
    sh.appendRow([
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'),
      cel(modele.auteur || ''), cel(modele.etatLibelle || modele.etat || ''), Number.isFinite(Number(modele.score)) ? Number(modele.score) : '',
      cel(modele.resume || ''), String(format).toUpperCase(), url
    ]);
    return ss.getUrl();
  } catch (e) { return ''; } // suivi facultatif : le rapport est déjà enregistré
}
function texteRapport_(v) { return String(v == null ? '' : v).slice(0, 5000); }
function verifierModeleRapport_(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.sections)) throw new Error('Rapport invalide.');
  var id = m.machine === 'PARC' ? 'PARC' : assertTube_(m.machine); // PARC : synthèse de tout le parc
  if (m.sections.length > 30) throw new Error('Rapport trop long.');
  return id;
}
function nomRapport_(m, id) {
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmm');
  return (id === 'PARC' ? 'Synthese_Parc_KTron_' : 'Audit_KTron_' + id + '_') + stamp;
}

/**
 * @param {Object} modele  rapportAudit() de l'app
 * @param {string} format  'pdf' | 'doc' | 'sheet'
 * @param {string} html    rendu HTML (format pdf uniquement)
 * @return {{url, name, format, machine}}
 */
function genererRapportAudit(modele, format, html) {
  var id = verifierModeleRapport_(modele);
  var parc = id === 'PARC';
  var dossier = parc ? dossierSynthese_() : dossierAudit_(id); // synthèse du parc : à la racine, dans « Synthèse machines »
  var nom = nomRapport_(modele, id);
  try { var qui = currentUser_(); if (qui) modele.auteur = qui; } catch (e) { /* anonyme */ }
  var url, fichier;
  if (format === 'html') {
    if (typeof html !== 'string' || !html || html.length > 3000000) throw new Error('Contenu du rapport manquant.');
    fichier = dossier.createFile(Utilities.newBlob(html, 'text/html', nom + '.html'));
    url = fichier.getUrl(); nom += '.html';
  } else if (format === 'pdf') {
    if (typeof html !== 'string' || !html || html.length > 3000000) throw new Error('Contenu du rapport manquant.');
    var pdf = Utilities.newBlob(html, 'text/html', nom + '.html').getAs('application/pdf').setName(nom + '.pdf');
    fichier = dossier.createFile(pdf);
    url = fichier.getUrl(); nom += '.pdf';
  } else if (format === 'doc') {
    // Google Doc : un seul document par machine dans « Synthèse machines » (racine du parc), chaque rapport ajouté à la suite
    // Synthèse du parc : un seul document « Synthese_Parc », réécrit à chaque génération (état actuel du parc) ;
    // l'historique des synthèses successives reste dans Synthese_Parc.md et les copies HTML / PDF.
    var syn = dossierSynthese_(), nomDoc = parc ? 'Synthese_Parc' : 'Synthese_' + id, itd = syn.getFilesByName(nomDoc), doc, ajout = false;
    try {
      while (itd.hasNext()) { var fd = itd.next(); if (!fd.isTrashed()) { doc = DocumentApp.openById(fd.getId()); ajout = true; break; } }
      if (!doc) { doc = DocumentApp.create(nomDoc); DriveApp.getFileById(doc.getId()).moveTo(syn); }
    } catch (e) { throw new Error('Création du Google Doc refusée : ajoutez l\'autorisation Google Docs (fichier appsscript.json, scope documents) puis redéployez. Détail : ' + e.message); }
    if (parc && ajout) { doc.getBody().clear(); ajout = false; }
    remplirDocRapport_(doc, modele, ajout);
    doc.saveAndClose();
    fichier = DriveApp.getFileById(doc.getId());
    url = doc.getUrl(); nom = nomDoc;
    var texteIa = ajouterSyntheseTexte_(syn, parc ? 'Parc' : id, modele);
  } else if (format === 'sheet') {
    var ss = SpreadsheetApp.create(nom);
    remplirSheetRapport_(ss, modele);
    fichier = DriveApp.getFileById(ss.getId()); fichier.moveTo(dossier);
    url = ss.getUrl();
  } else throw new Error('Format de rapport inconnu : ' + format);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var suivi = '';
  try {
    try {
      getSheet_().getSheetByName(SHEETS.AUDITS.name).appendRow([
        Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
        currentUser_(), id, String(format).toUpperCase(), url
      ]);
    } catch (e) { /* journal facultatif */ }
    suivi = noterSuiviMachine_(dossier, parc ? 'Parc' : id, modele, format, url); // sous verrou : un seul fichier de suivi même si deux rapports partent ensemble
  } finally { lock.releaseLock(); }
  var res = { url: url, name: nom, format: format, machine: id, suivi: suivi, dossier: dossier.getUrl() };
  if (format === 'doc') { res.dossier = dossierSynthese_().getUrl(); res.texteIa = texteIa || ''; }
  return res;
}

/**
 * Écrit un rapport dans un Google Doc. ajout = false : document neuf (titre « Synthèse de vie »), ajout = true :
 * rapport ajouté à la fin d'un document existant, après un saut de page (la vie de la machine se lit de haut en bas).
 */
function remplirDocRapport_(doc, m, ajout) {
  var body = doc.getBody();
  if (!ajout) {
    body.setMarginTop(42).setMarginBottom(42).setMarginLeft(48).setMarginRight(48);
    body.getParagraphs()[0].setText(texteRapport_(m.titreDoc || ('Synthèse de vie ' + m.machine))).setHeading(DocumentApp.ParagraphHeading.TITLE);
    body.appendParagraph(texteRapport_(m.parc ? m.sousTitre + '. Document réécrit à chaque génération : état actuel du parc. Les synthèses précédentes restent dans Synthese_Parc.md et les copies HTML / PDF de ce dossier.'
      : m.sousTitre + '. Un rapport d\'audit est ajouté à la fin de ce document à chaque génération : du plus ancien au plus récent.'));
  } else body.appendPageBreak();
  body.appendParagraph(texteRapport_('Rapport du ' + m.date + ' à ' + m.heure + ' : ' + (m.etatLibelle || m.etat || '') + (m.score != null ? ', score ' + m.score : ''))).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph(texteRapport_(m.titre + ' - édité le ' + m.date + ' à ' + m.heure + (m.auteur ? ' par ' + m.auteur : ''))).setHeading(DocumentApp.ParagraphHeading.SUBTITLE);
  m.sections.forEach(function (s) {
    body.appendParagraph(texteRapport_(s.titre)).setHeading(DocumentApp.ParagraphHeading.HEADING2);
    (s.blocs || []).forEach(function (b) {
      if (b.t === 'p') { var p = body.appendParagraph(texteRapport_(b.texte)); if (b.petit) p.editAsText().setFontSize(9); }
      else if (b.t === 'etat') {
        var lib = '[' + texteRapport_(b.libelle) + '] ';
        var q = body.appendParagraph(lib + texteRapport_(b.texte));
        q.editAsText().setBold(0, lib.length - 1, true);
        if (RAPPORT_TONS_[b.code]) q.editAsText().setBackgroundColor(0, lib.length - 2, RAPPORT_TONS_[b.code]);
      } else if (b.t === 'liste') {
        (b.items || []).forEach(function (it) { body.appendListItem(texteRapport_(it)).setGlyphType(b.ordonnee ? DocumentApp.GlyphType.NUMBER : DocumentApp.GlyphType.BULLET); });
      } else if (b.t === 'kv' || b.t === 'table') {
        var lignes = b.t === 'kv' ? b.lignes : [b.entetes].concat(b.lignes);
        if (!lignes.length) return;
        var tab = body.appendTable(lignes.map(function (l) { return l.map(texteRapport_); }));
        tab.setBorderColor('#D0D5DD');
        for (var r = 0; r < tab.getNumRows(); r++) {
          var row = tab.getRow(r);
          var ton = b.t === 'table' && r > 0 && b.tons ? RAPPORT_TONS_[b.tons[r - 1]] : null;
          for (var c = 0; c < row.getNumCells(); c++) {
            var cell = row.getCell(c);
            cell.editAsText().setFontSize(9);
            if ((b.t === 'table' && r === 0) || (b.t === 'kv' && c === 0)) { cell.editAsText().setBold(true); if (b.t === 'table') cell.setBackgroundColor('#F2F4F7'); }
            if (ton) cell.setBackgroundColor(ton);
          }
        }
      }
    });
  });
}

function remplirSheetRapport_(ss, m) {
  var sh = ss.getSheets()[0];
  sh.setName(m.parc ? 'Synthèse du parc' : 'Rapport ' + m.machine);
  var L = 5, rows = [], fmt = [];
  m.sections.forEach(function (s) { (s.blocs || []).forEach(function (b) { if (b.t === 'table') L = Math.max(L, b.entetes.length); }); }); // synthèse du parc : jusqu'à 10 colonnes
  var push = function (vals, style) {
    var r = [];
    for (var i = 0; i < L; i++) { var v = i < vals.length ? texteRapport_(vals[i]) : ''; r.push(/^[=+@]/.test(v) ? "'" + v : v); }
    rows.push(r); fmt.push(style || null);
  };
  push([m.titre], 'titre');
  push([m.sousTitre + ' - édité le ' + m.date + ' à ' + m.heure + (m.auteur ? ' par ' + m.auteur : '')], 'note');
  m.sections.forEach(function (s) {
    push([]);
    push([s.titre], 'section');
    (s.blocs || []).forEach(function (b) {
      if (b.t === 'p' || b.t === 'etat') push([b.t === 'etat' ? b.libelle + ' : ' + b.texte : b.texte], b.t === 'etat' && RAPPORT_TONS_[b.code] ? 'ton:' + b.code : (b.petit ? 'note' : null));
      else if (b.t === 'liste') (b.items || []).forEach(function (it, i) { push([(b.ordonnee ? (i + 1) + '. ' : '• ') + it]); });
      else if (b.t === 'kv') b.lignes.forEach(function (l) { push(l, 'cle'); });
      else if (b.t === 'table') {
        push(b.entetes, 'entete');
        b.lignes.forEach(function (l, i) { push(l, b.tons && RAPPORT_TONS_[b.tons[i]] ? 'ton:' + b.tons[i] : null); });
      }
    });
  });
  var range = sh.getRange(1, 1, rows.length, L);
  range.setNumberFormat('@');
  range.setValues(rows);
  range.setWrap(true).setVerticalAlignment('top');
  for (var r = 0; r < fmt.length; r++) {
    var f = fmt[r];
    if (!f) continue;
    var ligne = sh.getRange(r + 1, 1, 1, L);
    if (f === 'titre') ligne.setFontWeight('bold').setFontSize(16);
    else if (f === 'section') ligne.setFontWeight('bold').setFontSize(12).setBackground('#101828').setFontColor('#FFFFFF');
    else if (f === 'entete') ligne.setFontWeight('bold').setBackground('#F2F4F7');
    else if (f === 'note') ligne.setFontColor('#475467');
    else if (f === 'cle') sh.getRange(r + 1, 1).setFontWeight('bold');
    else if (f.indexOf('ton:') === 0) ligne.setBackground(RAPPORT_TONS_[f.slice(4)]);
  }
  sh.setColumnWidth(1, 200); sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 300);
  for (var c = 4; c <= L; c++) sh.setColumnWidth(c, 130);
  sh.setFrozenRows(2);
}

// ---------------------------------------------------------------------
// Apparence (système d'apparence : couleurs, skin, police, densité, disposition)
// Liste blanche IDENTIQUE à AXES de apparence.js (même ordre) : contrôlée par
// verifier-axes.mjs. Stockage par utilisateur (UserProperties). Le plein soleil
// et la taille Aa restent des réglages de l'appareil (localStorage).
// ---------------------------------------------------------------------
var AXES_APPARENCE_ = {
  c: ['atelier', 'signal', 'cockpit', 'controle', 'etudes', 'soleil', 'foret'],
  s: ['moderne', 'classique', 'industriel', 'epure', 'arrondi'],
  p: ['inter', 'dmsans', 'plex', 'atkinson', 'source', 'barlow', 'hanken', 'systeme'],
  d: ['compacte', 'confort', 'tactile'],
  n: ['cote', 'haut']
};
var APPARENCE_DEFAUT_ = { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' };
var CLE_APPARENCE_ = 'ktron.apparence';

function nettoyerApparence_(o, base) {
  var r = {};
  Object.keys(AXES_APPARENCE_).forEach(function (k) {
    r[k] = o && AXES_APPARENCE_[k].indexOf(o[k]) >= 0 ? o[k] : base[k];
  });
  return r;
}

/** Choix enregistré pour le compte, ou null si l'utilisateur n'a encore rien choisi
 *  (la préférence sombre du système peut alors présélectionner la palette cockpit). */
function lireApparence() {
  var brut = PropertiesService.getUserProperties().getProperty(CLE_APPARENCE_);
  if (!brut) return null;
  var o = null;
  try { o = JSON.parse(brut); } catch (e) { o = null; }
  return nettoyerApparence_(o, APPARENCE_DEFAUT_);
}

/** Mise à jour partielle : une valeur inconnue ou absente garde la valeur actuelle. */
function enregistrerApparence(x) {
  var r = nettoyerApparence_(x, lireApparence() || APPARENCE_DEFAUT_);
  PropertiesService.getUserProperties().setProperty(CLE_APPARENCE_, JSON.stringify(r));
  return r;
}

// ---------------------------------------------------------------------
// CatchTests (justesse : masse pesée sur balance étalon contre totalisateur KCM)
// ---------------------------------------------------------------------
/** { E05: [{ts, date, refKg, kcmKg, errPct, dureeMin, note, user}, …] } du plus ancien au plus récent. */
function readCatchTests_() {
  var out = {};
  var id = props_().getProperty(APP.PROP_SHEET);
  if (!id) return out;
  var sh;
  try { sh = SpreadsheetApp.openById(id).getSheetByName(SHEETS.CATCH.name); } catch (e) { return out; }
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, SHEETS.CATCH.head.length).getValues().forEach(function (r) {
    var tube = normalizeTubeName_(r[1]);
    var err = Number(r[4]);
    if (!tube || !isFinite(err)) return;
    (out[tube] = out[tube] || []).push({
      ts: Number(r[8]) || 0, date: String(r[0]), refKg: Number(r[2]), kcmKg: Number(r[3]), errPct: err,
      dureeMin: r[5] === '' ? null : Number(r[5]), note: String(r[6] || ''), user: String(r[7] || '')
    });
  });
  Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a.ts - b.ts; }); });
  return out;
}

/** Enregistre un CatchTest et renvoie la liste à jour de la machine. */
function saveCatchTest(c) {
  c = c || {};
  var tube = assertTube_(c.tube);
  var ref = Number(c.refKg), kcm = Number(c.kcmKg);
  if (!(ref > 0) || !(kcm >= 0) || ref > 100000 || kcm > 100000) throw new Error('Masses du CatchTest invalides.');
  var err = (kcm - ref) / ref * 100;
  var duree = Number(c.dureeMin);
  var now = new Date();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    getSheet_().getSheetByName(SHEETS.CATCH.name).appendRow([
      Utilities.formatDate(now, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'), tube, ref, kcm,
      Math.round(err * 1000) / 1000, isFinite(duree) && duree > 0 ? duree : '', clip_(String(c.note || '').slice(0, 500)),
      currentUser_(), now.getTime()
    ]);
  } finally {
    lock.releaseLock();
  }
  return readCatchTests_()[tube] || [];
}
