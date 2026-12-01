/**
 * =====================================================================
 *  K-TRON KCM-III — DIAGNOSTIC PARC 28 DOSEURS (Google Apps Script)
 * =====================================================================
 *  Back-end de l'application web (HtmlService) connecté à Google Drive.
 *
 *  Arborescence Drive gérée (créée automatiquement si absente) :
 *    <Racine> (par défaut « KTRON_KCM_III_Parc » dans Mon Drive)
 *      ├── E01 … E16 (zone 1), E21 … E32 (zone 2)  (17–20 n'existent pas)
 *      │     ├── Trace_*_LWF.txt / History_*.txt / captures (à plat)
 *      │     └── Traces/ Histories/ Screens/ (sous-dossiers optionnels)
 *      ├── _Audits/               (rapports d'audit JSON)
 *      └── KTRON_Synthese_Parc    (Google Sheet : cache des analyses + audits)
 *
 *  Fonctions appelées par le front (google.script.run) :
 *    getAppConfig, setRootFolder, initFleetFolders,
 *    getFleetIndexFromDrive, getDriveFileText, getDriveFilePayload,
 *    getDriveImageDataUrl, uploadFileToTube, setSnMapping,
 *    saveFileSummaries, saveTubeSummary, saveAuditReportToDrive
 * =====================================================================
 */

var APP = {
  TITLE: 'K-Tron KCM-III — Diagnostic Parc 28 Doseurs',
  ROOT_NAME: 'KTRON_KCM_III_Parc',
  SHEET_NAME: 'KTRON_Synthese_Parc',
  AUDIT_FOLDER: '_Audits',
  TUBES: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
  MAX_SCAN_DEPTH: 2,                 // dossier machine + 2 niveaux de sous-dossiers
  MAX_UPLOAD_B64_CHARS: 45 * 1024 * 1024,
  MAX_IMAGE_BYTES: 8 * 1024 * 1024,
  MAX_CELL_CHARS: 49000,             // limite Google Sheets : 50 000 caractères / cellule
  PROP_ROOT: 'ROOT_FOLDER_ID',
  PROP_SHEET: 'SHEET_ID',
  PROP_SNMAP: 'SN_MAP'
};

var TEXT_EXT = /\.(txt|tsv|csv|log)$/i;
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
  if (!id) throw new Error('Identifiant machine invalide : ' + tubeId + ' (attendu E01–E16 ou E21–E32)');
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

/** Dossier racine du parc : propriété ROOT_FOLDER_ID, sinon recherche/creation dans Mon Drive. */
function getRootFolder_() {
  var p = props_();
  var id = p.getProperty(APP.PROP_ROOT);
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* dossier supprimé ou inaccessible : on recrée */ }
  }
  var it = DriveApp.getRootFolder().getFoldersByName(APP.ROOT_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(APP.ROOT_NAME);
  p.setProperty(APP.PROP_ROOT, folder.getId());
  return folder;
}

function getSnMap_() {
  try { return JSON.parse(props_().getProperty(APP.PROP_SNMAP) || '{}'); } catch (e) { return {}; }
}

function getAppConfig() {
  var root = getRootFolder_();
  var sheetId = props_().getProperty(APP.PROP_SHEET);
  var sheetUrl = null;
  if (sheetId) { try { sheetUrl = SpreadsheetApp.openById(sheetId).getUrl(); } catch (e) { sheetUrl = null; } }
  var user = '';
  try { user = Session.getActiveUser().getEmail(); } catch (e) { user = ''; }
  return {
    rootId: root.getId(), rootName: root.getName(), rootUrl: root.getUrl(),
    sheetUrl: sheetUrl, user: user, snMap: getSnMap_(), tubes: allTubeIds_()
  };
}

/** Change le dossier racine (ID ou URL Drive). */
function setRootFolder(idOrUrl) {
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

/** Crée les 28 dossiers machines manquants (zone 1 : E01–E16, zone 2 : E21–E32). */
function initFleetFolders() {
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
// Indexation du parc (contrat spec §6 + extensions préfixées "_")
// ---------------------------------------------------------------------
function classifyName_(name) {
  if (IMAGE_EXT.test(name)) return 'screens';
  if (!TEXT_EXT.test(name)) return null;
  var base = name.toLowerCase();
  if (/hist|alarm|event/.test(base)) return 'histories';
  if (/trace|_lwf/.test(base)) return 'traces';
  return 'others';
}

function scanFolder_(folder, prefix, depth, bucket) {
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    var name = f.getName();
    var kind = classifyName_(name);
    if (!kind) continue;
    bucket[kind].push({
      id: f.getId(), name: name, path: prefix + name, size: f.getSize(),
      updated: f.getLastUpdated().getTime(), mimeType: f.getMimeType()
    });
  }
  if (depth >= APP.MAX_SCAN_DEPTH) return;
  var subs = folder.getFolders();
  while (subs.hasNext()) {
    var s = subs.next();
    scanFolder_(s, prefix + s.getName() + '/', depth + 1, bucket);
  }
}

/**
 * Retourne { E01: {traces, histories, screens, others, folderId, folderUrl}, …,
 *            _config: {...}, _cache: {files: {...}, tubes: {...}} }
 * Les captures ne sont PAS encodées en base64 ici (chargement lazy via getDriveImageDataUrl).
 */
function getFleetIndexFromDrive() {
  var root = getRootFolder_();
  var map = mapTubeFolders_(root);
  var out = {};
  allTubeIds_().forEach(function (id) {
    var bucket = { traces: [], histories: [], screens: [], others: [] };
    var folder = map[id];
    if (folder) {
      scanFolder_(folder, '', 0, bucket);
      bucket.folderId = folder.getId();
      bucket.folderUrl = folder.getUrl();
    }
    out[id] = bucket;
  });
  out._config = getAppConfig();
  out._cache = readCache_();
  return out;
}

// ---------------------------------------------------------------------
// Lecture de fichiers
// ---------------------------------------------------------------------
/** Contrat spec : texte brut (UTF-8, repli ISO-8859-1 si caractères invalides). */
function getDriveFileText(fileId) {
  var blob = DriveApp.getFileById(fileId).getBlob();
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
  var file = DriveApp.getFileById(fileId);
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
  var file = DriveApp.getFileById(fileId);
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

/** Sous-dossier de rangement si l'utilisateur l'a choisi (Traces/Histories/Screens). */
function getSubFolder_(tubeFolder, sub) {
  if (!sub) return tubeFolder;
  var allowed = { Traces: 1, Histories: 1, Screens: 1 };
  if (!allowed[sub]) return tubeFolder;
  var it = tubeFolder.getFoldersByName(sub);
  return it.hasNext() ? it.next() : tubeFolder.createFolder(sub);
}

function findSameNameInTube_(tubeFolder, name) {
  var hits = [];
  var collect = function (folder, depth) {
    var it = folder.getFilesByName(name);
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) hits.push(f); }
    if (depth >= APP.MAX_SCAN_DEPTH) return;
    var subs = folder.getFolders();
    while (subs.hasNext()) collect(subs.next(), depth + 1);
  };
  collect(tubeFolder, 0);
  return hits;
}

/**
 * Dépose un fichier dans le dossier machine.
 * @param {string} tubeId   E01..E16 / E21..E32
 * @param {string} fileName nom d'origine (Trace_2026…_LWF.txt, History_2026….txt, capture…)
 * @param {{enc:string, data:string}} payload  'gzip-b64' (texte compressé) ou 'b64' (brut)
 * @param {{mimeType?:string, sn?:string, kind?:string, subFolder?:string}} meta
 * @return {{status:'created'|'duplicate'|'renamed', id, name, url, tube}}
 *   - duplicate : un fichier de même nom ET même taille existe déjà (rien n'est écrit)
 *   - renamed   : même nom mais contenu différent -> enregistré sous « nom__2.ext »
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
  var size = blob.getBytes().length;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var tubeFolder = getOrCreateTubeFolder_(tube);
    var same = findSameNameInTube_(tubeFolder, name);
    for (var i = 0; i < same.length; i++) {
      if (same[i].getSize() === size) {
        if (meta.sn) saveSn_(meta.sn, tube);
        return { status: 'duplicate', id: same[i].getId(), name: name, url: same[i].getUrl(), tube: tube };
      }
    }
    var status = 'created';
    if (same.length) {
      var dot = name.lastIndexOf('.');
      var base = dot > 0 ? name.slice(0, dot) : name;
      var ext = dot > 0 ? name.slice(dot) : '';
      var k = 2;
      while (findSameNameInTube_(tubeFolder, base + '__' + k + ext).length) k++;
      name = base + '__' + k + ext;
      blob.setName(name);
      status = 'renamed';
    }
    var file = getSubFolder_(tubeFolder, meta.subFolder).createFile(blob);
    if (meta.sn) saveSn_(meta.sn, tube);
    return { status: status, id: file.getId(), name: name, url: file.getUrl(), tube: tube, size: size, updated: file.getLastUpdated().getTime() };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
// Association numéro de série KCM -> machine (routage automatique des dépôts)
// ---------------------------------------------------------------------
function saveSn_(sn, tube) {
  sn = String(sn || '').trim();
  if (!sn || sn === '—' || sn.length > 40) return;
  var map = getSnMap_();
  if (map[sn] === tube) return;
  map[sn] = tube;
  props_().setProperty(APP.PROP_SNMAP, JSON.stringify(map));
}

function setSnMapping(sn, tubeId) {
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
  FILES: { name: 'Fichiers', head: ['FileId', 'Machine', 'Nom', 'Type', 'Version', 'MAJ', 'Début', 'Fin', 'Points', '% GRAV', 'Bilan masse %', 'R² min', 'Vis moy. %', 'Arrêts', 'Pics PERT>200', 'JSON'] },
  TUBES: { name: 'Machines', head: ['Machine', 'Signature', 'Version', 'MAJ', 'Santé', 'Score priorité', 'SN', '% GRAV', 'Bilan masse %', 'R² min', 'CalibCorr %', 'Alarmes 53', 'Alarmes 54', 'Dérive tare kg/30j', 'Constats', 'JSON'] },
  AUDITS: { name: 'Audits', head: ['Date', 'Utilisateur', 'Machine active', 'Machines analysées', 'Fichier JSON'] }
};

function getSheet_() {
  var p = props_();
  var id = p.getProperty(APP.PROP_SHEET);
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(APP.SHEET_NAME);
    try { DriveApp.getFileById(ss.getId()).moveTo(getRootFolder_()); } catch (e) { /* reste dans Mon Drive */ }
    p.setProperty(APP.PROP_SHEET, ss.getId());
  }
  Object.keys(SHEETS).forEach(function (k) {
    var def = SHEETS[k];
    var sh = ss.getSheetByName(def.name);
    if (!sh) {
      sh = ss.insertSheet(def.name);
      sh.getRange(1, 1, 1, def.head.length).setValues([def.head]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  var dflt = ss.getSheetByName('Feuille 1') || ss.getSheetByName('Sheet1');
  if (dflt && ss.getSheets().length > 1) ss.deleteSheet(dflt);
  return ss;
}

function readCache_() {
  var cache = { files: {}, tubes: {} };
  var id = props_().getProperty(APP.PROP_SHEET);
  if (!id) return cache;
  var ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) { return cache; }
  var shF = ss.getSheetByName(SHEETS.FILES.name);
  if (shF && shF.getLastRow() > 1) {
    var vf = shF.getRange(2, 1, shF.getLastRow() - 1, SHEETS.FILES.head.length).getValues();
    vf.forEach(function (r) {
      try { cache.files[r[0]] = { v: Number(r[4]), summary: JSON.parse(r[15]) }; } catch (e) { /* ligne corrompue ignorée */ }
    });
  }
  var shT = ss.getSheetByName(SHEETS.TUBES.name);
  if (shT && shT.getLastRow() > 1) {
    var vt = shT.getRange(2, 1, shT.getLastRow() - 1, SHEETS.TUBES.head.length).getValues();
    vt.forEach(function (r) {
      try { cache.tubes[r[0]] = { sig: String(r[1]), v: Number(r[2]), summary: JSON.parse(r[15]) }; } catch (e) { /* ignorée */ }
    });
  }
  return cache;
}

function clip_(s) {
  s = String(s);
  return s.length > APP.MAX_CELL_CHARS ? s.slice(0, APP.MAX_CELL_CHARS) : s;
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
      var json = JSON.stringify(s);
      if (json.length > APP.MAX_CELL_CHARS) { s.mduCodes = {}; json = JSON.stringify(s); }
      return [x.fileId, x.tube || '', x.name || '', x.kind || 'trace', x.v || s.v || '', date_(new Date().getTime()),
        date_(s.tStart), date_(s.tEnd), num_(s.pts), num_(d.gravPct), num_(d.depErrPct), num_(d.r2Min), num_(d.avgDrv),
        num_(s.stops), num_(s.pert200), clip_(json)];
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
    var json = JSON.stringify(s);
    if (json.length > APP.MAX_CELL_CHARS) { s.findings = (s.findings || []).slice(0, 30); json = JSON.stringify(s); }
    var constats = (s.findings || []).filter(function (f) { return f.sev !== 'ok'; })
      .map(function (f) { return '[' + f.det + '] ' + f.title; }).join('\n');
    upsertRows_(sh, [[tube, String(signature || ''), version || s.v || '', date_(new Date().getTime()), s.health || '', num_(s.score), s.sn || '',
      num_(s.gravPct), num_(s.depErrPct), num_(s.r2Min), num_(h.calibCorrLast), num_(h.a53), num_(h.a54), num_(h.tareDriftKg30d),
      clip_(constats), clip_(json)]]);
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
  try { user = Session.getActiveUser().getEmail(); } catch (e) { user = ''; }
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
