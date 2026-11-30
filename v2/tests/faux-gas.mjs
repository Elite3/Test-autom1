// Faux environnement Apps Script pour tester le serveur v2 sous Node (sans Google).
// Couvre seulement ce que le serveur utilise : DriveApp, PropertiesService, LockService, CacheService,
// Session, Utilities, HtmlService, Logger.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';

let compteur = 0;
const nouvelId = () => 'id' + (++compteur);

class Iter { constructor(t) { this.t = t; this.i = 0; } hasNext() { return this.i < this.t.length; } next() { return this.t[this.i++]; } }

class Fichier {
  constructor(nom, contenu, type, parent) { this.id = nouvelId(); this.nom = nom; this.contenu = contenu; this.type = type || 'text/plain'; this.parent = parent; this.corbeille = false; this.cree = new Date(); }
  getId() { return this.id; } getName() { return this.nom; } setName(n) { this.nom = n; return this; } isTrashed() { return this.corbeille; } setTrashed(b) { this.corbeille = b; return this; }
  getMimeType() { return this.type; } getSize() { return Buffer.isBuffer(this.contenu) ? this.contenu.length : Buffer.byteLength(String(this.contenu)); }
  getParents() { return new Iter(this.parent ? [this.parent] : []); }
  getBlob() { const c = this.contenu, t = this.type; return { getDataAsString: () => (Buffer.isBuffer(c) ? c.toString('utf8') : c), getBytes: () => Array.from(Buffer.isBuffer(c) ? c : Buffer.from(String(c))), getContentType: () => t }; }
  setContent(t) { this.contenu = t; return this; }
  getDateCreated() { return this.cree; }
  getUrl() { return 'https://drive.google.com/file/d/' + this.id; }
}

class Dossier {
  constructor(nom) { this.id = nouvelId(); this.nom = nom; this.dossiers = []; this.fichiers = []; this.corbeille = false; this.cree = new Date(); }
  getId() { return this.id; } getName() { return this.nom; } isTrashed() { return this.corbeille; } setTrashed(b) { this.corbeille = b; }
  getDateCreated() { return this.cree; }
  getFoldersByName(n) { return new Iter(this.dossiers.filter(d => d.nom === n)); }
  getFolders() { return new Iter(this.dossiers.slice()); }
  getFilesByName(n) { return new Iter(this.fichiers.filter(f => f.nom === n)); }
  createFolder(n) { const d = new Dossier(n); this.dossiers.push(d); index.set(d.id, d); return d; }
  createFile(n, c, t) { if (typeof n === 'object') { c = n.contenu; t = n.type; n = n.nom; } const f = new Fichier(n, c, t, this); this.fichiers.push(f); index.set(f.id, f); return f; }
}

const index = new Map();

class Proprietes {
  constructor() { this.m = new Map(); }
  getProperty(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setProperty(k, v) { this.m.set(k, String(v)); return this; }
  deleteProperty(k) { this.m.delete(k); return this; }
}

/** Crée un environnement neuf et y charge les fichiers .gs donnés. */
export function environnement(fichiersGs) {
  compteur = 0; index.clear();
  const monDrive = new Dossier('Mon Drive');
  const script = new Proprietes();
  const parUtilisateur = new Map();
  const cache = new Map();
  const etat = { email: 'damien@exemple.fr', verrouLibre: true, evenements: [], fils: [], agendaRefuse: false };
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Logger: { log() {} },
    DriveApp: {
      getFolderById(id) { const d = index.get(id); if (!(d instanceof Dossier)) throw new Error('introuvable'); return d; },
      getFileById(id) { const f = index.get(id); if (!(f instanceof Fichier)) throw new Error('introuvable'); return f; },
      getFoldersByName(n) { return monDrive.getFoldersByName(n); },
      createFolder(n) { return monDrive.createFolder(n); }
    },
    PropertiesService: {
      getScriptProperties: () => script,
      getUserProperties: () => { if (!parUtilisateur.has(etat.email)) parUtilisateur.set(etat.email, new Proprietes()); return parUtilisateur.get(etat.email); }
    },
    LockService: { getScriptLock: () => ({ tryLock: () => etat.verrouLibre, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v) }) },
    Session: { getActiveUser: () => ({ getEmail: () => etat.email }), getEffectiveUser: () => ({ getEmail: () => etat.email }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (algo, texte) => Array.from(createHash('sha256').update(texte, 'utf8').digest()).map(o => (o > 127 ? o - 256 : o)),
      getUuid: () => randomUUID(),
      base64Decode: b => Array.from(Buffer.from(String(b), 'base64')).map(o => (o > 127 ? o - 256 : o)),
      base64Encode: octets => Buffer.from(Array.from(octets, o => o & 255)).toString('base64'),
      newBlob: (octets, type, nom) => ({ contenu: Buffer.from(Array.from(octets, o => o & 255)), type, nom, getBytes() { return Array.from(this.contenu); }, getContentType() { return type; }, setName(n) { this.nom = n; return this; } })
    },
    CalendarApp: {
      getDefaultCalendar() {
        if (etat.agendaRefuse) throw new Error('Autorisation requise');
        return { getEvents: (debut, fin) => etat.evenements.filter(e => e.debut < fin && e.fin > debut).map(e => ({
          getId: () => e.id, getTitle: () => e.titre, getStartTime: () => e.debut, getEndTime: () => e.fin, isAllDayEvent: () => !!e.journee, getLocation: () => e.lieu || '' })) };
      }
    },
    GmailApp: {
      search(requete) {
        etat.derniereRecherche = requete;
        return etat.fils.map(f => ({ getId: () => f.id, getFirstMessageSubject: () => f.sujet, getLastMessageDate: () => f.date,
          getMessages: () => [{ getFrom: () => f.de, getPlainBody: () => f.corps }] }));
      }
    },
    HtmlService: { createHtmlOutput: h => ({ contenu: h, setTitle() { return this; }, addMetaTag() { return this; },
      getAs: mime => ({ contenu: '%PDF ' + h, type: mime, nom: '', setName(n) { this.nom = n; return this; } }) }) }
  };
  vm.createContext(ctx);
  for (const f of fichiersGs) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
  return { ctx, etat, monDrive, script, cache, Dossier };
}

export function fichiersServeur(cible) {
  const base = new URL('../serveur/', import.meta.url).pathname;
  const liste = d => readdirSync(base + d).filter(f => f.endsWith('.gs')).map(f => base + d + '/' + f);
  const partage = new URL('../partage/', import.meta.url).pathname;
  return [...readdirSync(partage).filter(f => f.endsWith('.js')).map(f => partage + f), ...liste('commun'), ...liste(cible)];
}

export const sha256 = t => createHash('sha256').update(t, 'utf8').digest('hex');
