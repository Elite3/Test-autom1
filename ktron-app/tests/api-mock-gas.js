// Harnais minimal simulant les services Apps Script pour exécuter src/Code.gs sous Node.
// Usage : node tests/api-mock-gas.js
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), assert = require('assert');

let idSeq = 0; const nid = (p) => p + 'X' + String(++idSeq).padStart(12, '0');
class Blob {
  constructor(bytes, ct, name) { this.b = Buffer.from(bytes || []); this.ct = ct || null; this.n = name || null; }
  getBytes() { return Array.from(this.b).map(x => x > 127 ? x - 256 : x); }
  setContentType(c) { this.ct = c; return this; } getContentType() { return this.ct; }
  setName(n) { this.n = n; return this; } getName() { return this.n; }
  getDataAsString(cs) { return this.b.toString(cs === 'ISO-8859-1' ? 'latin1' : 'utf8'); }
}
const toBuf = (bytes) => Buffer.from(bytes.map(x => x & 255));
const files = {}, folders = {};
function iter(arr) { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; }
function mkFile(blob, parent) {
  const f = { id: nid('F'), name: blob.getName(), blob: new Blob(blob.b, blob.ct, blob.n), parent, trashed: false, t: Date.now() };
  files[f.id] = f; return api(f);
}
function api(f) {
  return { getId: () => f.id, getName: () => f.name, getSize: () => f.blob.b.length, getLastUpdated: () => new Date(f.t),
    getMimeType: () => f.blob.ct, getBlob: () => new Blob(f.blob.b, f.blob.ct, f.name), isTrashed: () => f.trashed,
    getUrl: () => 'https://drive/' + f.id, moveTo: (d) => { f.parent = d.getId(); },
    getParents: () => iter(f.parent && folders[f.parent] ? [fapi(folders[f.parent])] : []) };
}
function mkFolder(name, parent) { const d = { id: nid('D'), name, parent, trashed: false }; folders[d.id] = d; return fapi(d); }
function fapi(d) {
  return { getId: () => d.id, getName: () => d.name, getUrl: () => 'https://drive/' + d.id, isTrashed: () => d.trashed,
    getParents: () => iter(d.parent && folders[d.parent] ? [fapi(folders[d.parent])] : []),
    getFolders: () => iter(Object.values(folders).filter(x => x.parent === d.id).map(fapi)),
    getFoldersByName: (n) => iter(Object.values(folders).filter(x => x.parent === d.id && x.name === n).map(fapi)),
    getFiles: () => iter(Object.values(files).filter(x => x.parent === d.id).map(api)),
    getFilesByName: (n) => iter(Object.values(files).filter(x => x.parent === d.id && x.name === n).map(api)),
    createFolder: (n) => mkFolder(n, d.id),
    createFile: (a, c, m) => typeof a === 'string' ? mkFile(new Blob(Buffer.from(c), m, a), d.id) : mkFile(a, d.id) };
}
const myDrive = mkFolder('My Drive', null);
const props = {};
const ctx = {
  console,
  DriveApp: { getRootFolder: () => myDrive, getFolderById: (id) => { if (!folders[id]) throw new Error('nf'); return fapi(folders[id]); },
    getFileById: (id) => { if (!files[id]) throw new Error('nf'); return api(files[id]); } },
  Utilities: {
    base64Encode: (b) => toBuf(b).toString('base64'),
    base64Decode: (s) => Array.from(Buffer.from(s, 'base64')).map(x => x > 127 ? x - 256 : x),
    newBlob: (bytes, ct, name) => new Blob(Array.isArray(bytes) ? toBuf(bytes) : Buffer.from(bytes), ct, name),
    gzip: (bl) => new Blob(zlib.gzipSync(bl.b), 'application/x-gzip'),
    ungzip: (bl) => new Blob(zlib.gunzipSync(bl.b)),
    formatDate: (d) => d.toISOString(),
    DigestAlgorithm: { MD5: 'md5' },
    computeDigest: (alg, bytes) => Array.from(require('crypto').createHash(alg).update(toBuf(bytes)).digest()).map(x => x > 127 ? x - 256 : x),
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  Session: { getActiveUser: () => ({ getEmail: () => 'owner@example.com' }), getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }), getScriptTimeZone: () => 'Europe/Paris' },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/Code.gs'), 'utf8'), ctx);

const gzb64 = (s) => zlib.gzipSync(Buffer.from(s)).toString('base64');
const results = [];
const check = (label, fn) => { try { fn(); results.push('PASS ' + label); } catch (e) { results.push('FAIL ' + label + ' -> ' + e.message); } };

// 1. Idempotence : renvoi du MÊME contenu modifié plusieurs fois
const name = 'History_20260110T061200.txt';
const r1 = ctx.uploadFileToTube('E05', name, { enc: 'gzip-b64', data: gzb64('A\tB\r\n1\t2\r\n') }, {});
const r2 = ctx.uploadFileToTube('E05', name, { enc: 'gzip-b64', data: gzb64('A\tB\r\n1\t2\r\n3\t4\r\n') }, {});
const r3 = ctx.uploadFileToTube('E05', name, { enc: 'gzip-b64', data: gzb64('A\tB\r\n1\t2\r\n3\t4\r\n') }, {});
console.log('upload statuses:', r1.status, r1.name, '|', r2.status, r2.name, '|', r3.status, r3.name);
check('re-upload of identical content (already stored as __2) is detected as duplicate', () => assert.strictEqual(r3.status, 'duplicate'));

// 2. Même nom, même taille, contenu différent -> faussement "duplicate"
const n2 = 'Trace_20260111T080000_LWF.txt';
ctx.uploadFileToTube('E06', n2, { enc: 'gzip-b64', data: gzb64('X\t1.00\r\n') }, {});
const r5 = ctx.uploadFileToTube('E06', n2, { enc: 'gzip-b64', data: gzb64('X\t9.99\r\n') }, {});
check('same name+size but different content is not discarded', () => assert.notStrictEqual(r5.status, 'duplicate'));

// 3. Lecture d'un fichier hors arborescence racine (getDriveFilePayload sans contrôle)
const secret = mkFile(new Blob(Buffer.from('confidentiel'), 'text/plain', 'paie.txt'), myDrive.getId());
let p = null, refused = false;
try { p = ctx.getDriveFilePayload(secret.getId(), { gzip: false }); } catch (e) { refused = /Accès refusé/.test(e.message); }
check('getDriveFilePayload refuses a file outside the fleet root', () => assert.ok(refused && !p));

// 4. Aller-retour gzip-b64 serveur -> client
const pl = ctx.getDriveFilePayload(r1.id, {});
check('getDriveFilePayload gzip roundtrip', () => assert.strictEqual(zlib.gunzipSync(Buffer.from(pl.data, 'base64')).toString(), 'A\tB\r\n1\t2\r\n'));

console.log(results.join('\n'));
