/* Faux Apps Script dans le navigateur (démonstration et tests d'interface uniquement, jamais déployé).
   Il permet d'exécuter le VRAI code serveur (.gs) dans la page : la démo se comporte comme la production.
   Drive et propriétés sont en mémoire : tout est perdu au rechargement. */
(function (g) {
  var n = 0;
  function Iter(t) { var i = 0; return { hasNext: function () { return i < t.length; }, next: function () { return t[i++]; } }; }
  function Fichier(nom, c) { this.id = 'f' + (++n); this.nom = nom; this.c = c; this.cree = new Date(); }
  Fichier.prototype = {
    getId: function () { return this.id; }, getName: function () { return this.nom; }, isTrashed: function () { return false; },
    getBlob: function () { var c = this.c; return { getDataAsString: function () { return c; } }; },
    setContent: function (t) { this.c = t; return this; }, getDateCreated: function () { return this.cree; },
    getUrl: function () { return 'https://drive.google.com/file/d/' + this.id; }
  };
  var index = {};
  function Dossier(nom) { this.id = 'd' + (++n); this.nom = nom; this.d = []; this.f = []; this.cree = new Date(); index[this.id] = this; }
  Dossier.prototype = {
    getId: function () { return this.id; }, getName: function () { return this.nom; }, isTrashed: function () { return false; },
    getDateCreated: function () { return this.cree; },
    getFoldersByName: function (x) { return Iter(this.d.filter(function (d) { return d.nom === x; })); },
    getFolders: function () { return Iter(this.d.slice()); },
    getFilesByName: function (x) { return Iter(this.f.filter(function (f) { return f.nom === x; })); },
    createFolder: function (x) { var d = new Dossier(x); this.d.push(d); return d; },
    createFile: function (x, c) { if (typeof x === 'object') { c = x.contenu; x = x.nom; } var f = new Fichier(x, c); this.f.push(f); return f; }
  };
  function Props() { this.m = {}; }
  Props.prototype = {
    getProperty: function (k) { return Object.prototype.hasOwnProperty.call(this.m, k) ? this.m[k] : null; },
    setProperty: function (k, v) { this.m[k] = String(v); return this; }, deleteProperty: function (k) { delete this.m[k]; return this; }
  };
  var drive = new Dossier('Mon Drive'), script = new Props(), utilisateur = new Props(), cache = {};
  g.FAUX_GAS = { email: 'demo@exemple.fr' };
  g.DriveApp = {
    getFolderById: function (id) { if (!index[id]) throw new Error('introuvable'); return index[id]; },
    getFoldersByName: function (x) { return drive.getFoldersByName(x); },
    createFolder: function (x) { return drive.createFolder(x); }
  };
  g.PropertiesService = { getScriptProperties: function () { return script; }, getUserProperties: function () { return utilisateur; } };
  g.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  g.CacheService = { getScriptCache: function () { return { get: function (k) { return cache[k] === undefined ? null : cache[k]; }, put: function (k, v) { cache[k] = v; } }; } };
  g.Session = { getActiveUser: function () { return { getEmail: function () { return g.FAUX_GAS.email; } }; }, getEffectiveUser: function () { return { getEmail: function () { return g.FAUX_GAS.email; } }; } };
  g.Utilities = { getUuid: function () { return (g.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2) + String(Date.now()); } };
  g.Logger = { log: function () {} };
  g.HtmlService = { createHtmlOutput: function (h) { return { getAs: function (mime) { return { contenu: h, type: mime, nom: '', setName: function (n) { this.nom = n; return this; } }; } }; } };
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
