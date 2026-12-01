/* Faux Apps Script dans le navigateur (démonstration et tests d'interface uniquement, jamais déployé).
   Il permet d'exécuter le VRAI code serveur (.gs) dans la page : la démo se comporte comme la production.
   Drive et propriétés sont en mémoire : tout est perdu au rechargement. */
(function (g) {
  var n = 0;
  function Iter(t) { var i = 0; return { hasNext: function () { return i < t.length; }, next: function () { return t[i++]; } }; }
  // Octets simulés : la démo garde le base64 tel quel (pas de conversion octet par octet dans le navigateur).
  function Octets(b64) { this.b64 = b64; this.length = Math.floor(b64.length * 3 / 4); }
  function Fichier(nom, c, type, parent) { this.id = 'f' + (++n); this.nom = nom; this.c = c; this.type = type || 'text/plain'; this.parent = parent; this.corbeille = false; this.cree = new Date(); this.proprio = g.FAUX_GAS ? g.FAUX_GAS.email : ''; index[this.id] = this; }
  Fichier.prototype = {
    getId: function () { return this.id; }, getName: function () { return this.nom; }, setName: function (x) { this.nom = x; return this; },
    isTrashed: function () { return this.corbeille; }, setTrashed: function (b) { this.corbeille = b; return this; },
    getMimeType: function () { return this.type; }, getParents: function () { return Iter(this.parent ? [this.parent] : []); },
    getBlob: function () { var c = this.c, t = this.type; return { getDataAsString: function () { return c instanceof Octets ? atob(c.b64) : c; }, getBytes: function () { return c; }, getContentType: function () { return t; } }; },
    setContent: function (t) { this.c = t; return this; }, getDateCreated: function () { return this.cree; },
    getUrl: function () { return 'https://drive.google.com/file/d/' + this.id; },
    setDescription: function (d) { this.description = String(d); return this; }, getDescription: function () { return this.description || ''; },
    getOwner: function () { var e = this.proprio; return e ? { getEmail: function () { return e; } } : null; }
  };
  var index = {};
  function Dossier(nom) { this.id = 'd' + (++n); this.nom = nom; this.d = []; this.f = []; this.cree = new Date(); index[this.id] = this; }
  Dossier.prototype = {
    getId: function () { return this.id; }, getName: function () { return this.nom; }, isTrashed: function () { return false; },
    getDateCreated: function () { return this.cree; },
    getFoldersByName: function (x) { return Iter(this.d.filter(function (d) { return d.nom === x; })); },
    getFolders: function () { return Iter(this.d.slice()); },
    getFilesByName: function (x) { return Iter(this.f.filter(function (f) { return f.nom === x; })); },
    getFiles: function () { return Iter(this.f.slice()); },
    /** Seule forme reconnue : 'title contains "<texte>" and trashed = false'. */
    searchFiles: function (q) { var m = /^title contains "([^"]*)" and trashed = false$/.exec(q); if (!m) throw new Error('recherche non simulée'); return Iter(this.f.filter(function (f) { return !f.corbeille && f.nom.indexOf(m[1]) >= 0; })); },
    createFolder: function (x) { var d = new Dossier(x); d.parent = this; this.d.push(d); return d; },
    getUrl: function () { return 'https://drive.google.com/drive/folders/' + this.id; },
    moveTo: function (dest) { var moi = this; if (moi.parent) moi.parent.d = moi.parent.d.filter(function (d) { return d !== moi; }); dest.d.push(moi); moi.parent = dest; return moi; },
    createFile: function (x, c, t) { if (typeof x === 'object') { c = x.contenu; t = x.type; x = x.nom; } var f = new Fichier(x, c, t, this); this.f.push(f); return f; }
  };
  function Props() { this.m = {}; }
  Props.prototype = {
    getProperty: function (k) { return Object.prototype.hasOwnProperty.call(this.m, k) ? this.m[k] : null; },
    setProperty: function (k, v) { this.m[k] = String(v); return this; }, deleteProperty: function (k) { delete this.m[k]; return this; }
  };
  var drive = new Dossier('Mon Drive'), script = new Props(), utilisateur = new Props(), cache = {};
  g.FAUX_GAS = { email: 'demo@exemple.fr' };
  g.DriveApp = {
    getFolderById: function (id) { if (!(index[id] instanceof Dossier)) throw new Error('introuvable'); return index[id]; },
    getFileById: function (id) { if (!(index[id] instanceof Fichier)) throw new Error('introuvable'); return index[id]; },
    getFoldersByName: function (x) { return drive.getFoldersByName(x); },
    createFolder: function (x) { return drive.createFolder(x); }
  };
  g.PropertiesService = { getScriptProperties: function () { return script; }, getUserProperties: function () { return utilisateur; } };
  g.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  g.CacheService = { getScriptCache: function () { return { get: function (k) { return cache[k] === undefined ? null : cache[k]; }, put: function (k, v) { cache[k] = v; } }; } };
  g.Session = { getActiveUser: function () { return { getEmail: function () { return g.FAUX_GAS.email; } }; }, getEffectiveUser: function () { return { getEmail: function () { return g.FAUX_GAS.email; } }; }, getScriptTimeZone: function () { return 'Europe/Paris'; } };
  g.Utilities = {
    getUuid: function () { return (g.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2) + String(Date.now()); },
    base64Decode: function (b) { return new Octets(String(b)); },
    base64Encode: function (o) { return o instanceof Octets ? o.b64 : btoa(String(o)); },
    newBlob: function (o, type, nom) { return { contenu: o, type: type, nom: nom, getBytes: function () { return o; }, getContentType: function () { return type; }, setName: function (x) { this.nom = x; return this; } }; },
    // démo : heure locale du navigateur (motifs du serveur : yyyy MM dd HH mm et texte entre apostrophes)
    formatDate: function (d, tz, motif) {
      var z = function (n) { return ('0' + n).slice(-2); }, v = { yyyy: String(d.getFullYear()), MM: z(d.getMonth() + 1), dd: z(d.getDate()), HH: z(d.getHours()), mm: z(d.getMinutes()) };
      return motif.replace(/'([^']*)'|yyyy|MM|dd|HH|mm/g, function (m, lit) { return lit !== undefined ? lit : v[m]; });
    }
  };
  g.Logger = { log: function () {} };
  g.HtmlService = { createHtmlOutput: function (h) { return { getAs: function (mime) { if (g.FAUX_GAS.pdfRefuse) throw new Error('Conversion refusée'); return { contenu: h, type: mime, nom: '', setName: function (n) { this.nom = n; return this; } }; } }; } };
  g.FAUX_GAS.evenements = []; g.FAUX_GAS.fils = [];
  g.CalendarApp = { getDefaultCalendar: function () { return { getEvents: function (debut, fin) {
    return g.FAUX_GAS.evenements.filter(function (e) { return e.debut < fin && e.fin > debut; }).map(function (e) {
      return { getId: function () { return e.id; }, getTitle: function () { return e.titre; }, getStartTime: function () { return e.debut; }, getEndTime: function () { return e.fin; },
        isAllDayEvent: function () { return !!e.journee; }, getLocation: function () { return e.lieu || ''; } };
    });
  } }; } };
  g.GmailApp = { search: function () {
    return g.FAUX_GAS.fils.map(function (f) {
      return { getId: function () { return f.id; }, getFirstMessageSubject: function () { return f.sujet; }, getLastMessageDate: function () { return f.date; },
        getMessages: function () { return [{ getFrom: function () { return f.de; }, getPlainBody: function () { return f.corps; } }]; } };
    });
  } };
})(window);
