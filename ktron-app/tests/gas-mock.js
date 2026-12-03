/**
 * tests/gas-mock.js
 * ------------------------------------------------------------------
 * In-memory emulation of the Google Apps Script services used by
 * src/Code.gs, faithful to the documented behaviour where it matters:
 *   - Utilities.base64Decode / Blob.getBytes return SIGNED byte arrays
 *     (Java byte[] -> JS numbers in [-128, 127]), base64Encode accepts them.
 *   - Utilities.gzip / ungzip are real gzip (zlib).
 *   - Range.setValues / Sheet.appendRow parse strings like user input
 *     (numbers -> Number, "yyyy-MM-dd HH:mm:ss" -> Date, "=..." -> formula),
 *     and reject cells > 50 000 chars, as Google Sheets does.
 *   - PropertiesService values are strings, 9 KB per value limit.
 *   - Folder iterators skip nothing (trashed items are flagged, the caller filters).
 *
 * Usage:
 *   const { createGasEnv } = require('./gas-mock');
 *   const env = createGasEnv();            // loads ../src/Code.gs in a vm context
 *   env.call('initFleetFolders');          // runs a server function (JSON-safe check)
 *   env.drive.findFolderByPath(['KTRON_KCM_III_Parc','E07'])
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const crypto = require('crypto');

// ------------------------------------------------------------------
// Byte helpers (signed Java bytes <-> Buffer)
// ------------------------------------------------------------------
function toSigned(buf) { const a = new Array(buf.length); for (let i = 0; i < buf.length; i++) a[i] = buf[i] > 127 ? buf[i] - 256 : buf[i]; return a; }
function fromBytesLike(data) {
  if (Buffer.isBuffer(data)) return Buffer.from(data);
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (Array.isArray(data)) {
    const b = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < -128 || v > 255) throw new Error('Mock: invalid byte value at ' + i + ': ' + v);
      b[i] = v & 0xff;
    }
    return b;
  }
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  throw new Error('Mock: unsupported byte source ' + typeof data);
}

function newId(len) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const rnd = crypto.randomBytes(len || 33);
  let s = '1';
  for (let i = 1; i < (len || 33); i++) s += chars[rnd[i] % chars.length];
  return s;
}

// ------------------------------------------------------------------
// Blob
// ------------------------------------------------------------------
class MockBlob {
  constructor(buf, contentType, name) { this._buf = Buffer.from(buf); this._type = contentType || null; this._name = name || null; }
  getBytes() { return toSigned(this._buf); }
  getDataAsString(charset) {
    const cs = String(charset || 'UTF-8').toUpperCase();
    if (cs === 'UTF-8' || cs === 'UTF8') return this._buf.toString('utf8');
    if (cs === 'ISO-8859-1' || cs === 'LATIN1') return this._buf.toString('latin1');
    if (cs === 'UTF-16LE') return this._buf.toString('utf16le');
    throw new Error('Mock: unsupported charset ' + charset);
  }
  getContentType() { return this._type; }
  setContentType(t) { this._type = t; return this; }
  getName() { return this._name; }
  setName(n) { this._name = n; return this; }
  setBytes(d) { this._buf = fromBytesLike(d); return this; }
  setDataFromString(s) { this._buf = Buffer.from(String(s), 'utf8'); return this; }
  copyBlob() { return new MockBlob(this._buf, this._type, this._name); }
  getBlob() { return this; }
  isGoogleType() { return false; }
  getAs(t) {
    if (t === 'application/pdf') {
      if (this._type !== 'text/html') throw new Error('Mock: conversion PDF attendue depuis text/html');
      return new MockBlob(Buffer.concat([Buffer.from('%PDF-mock\n'), this._buf]), 'application/pdf', (this._name || 'x').replace(/\.[^.]*$/, '') + '.pdf');
    }
    return new MockBlob(this._buf, t, this._name);
  }
}

// ------------------------------------------------------------------
// Iterator
// ------------------------------------------------------------------
function iter(list) {
  let i = 0;
  return { hasNext: () => i < list.length, next: () => { if (i >= list.length) throw new Error('Cannot retrieve the next object: iterator has reached the end.'); return list[i++]; }, getContinuationToken: () => null };
}

// ------------------------------------------------------------------
// Drive
// ------------------------------------------------------------------
function createDrive(clock) {
  const items = new Map(); // id -> {type:'folder'|'file', name, parents:Set, trashed, buf, mime, updated}
  const ROOT_ID = '0A' + newId(17);
  items.set(ROOT_ID, { id: ROOT_ID, type: 'folder', name: 'My Drive', parents: new Set(), trashed: false, updated: clock() });
  const stats = { getFolderById: 0, getFileById: 0, createFile: 0, createFolder: 0, getBlob: 0 };

  function wrap(rec) { return rec.type === 'folder' ? new MockFolder(rec) : new MockFile(rec); }
  const denied = new Set(); // ids invisibles pour l'utilisateur courant (dossier non partagé)
  const access = new Map(); // e-mail -> 'VIEW' | 'EDIT' (Folder.getAccess), défaut OWNER
  function need(id, type) {
    const rec = items.get(String(id));
    if (!rec || rec.type !== type || rec.deleted || denied.has(String(id))) {
      throw new Error((type === 'folder' ? 'No item with the given ID could be found. Possibly because you have not edited this item or you do not have permission to access it.' : 'No item with the given ID could be found. Possibly because you have not edited this item or you do not have permission to access it.'));
    }
    return rec;
  }
  function children(folderId, type) {
    const out = [];
    for (const r of items.values()) if (r.type === type && r.parents.has(folderId) && !r.deleted) out.push(r);
    return out;
  }

  class MockFolder {
    constructor(rec) { this._r = rec; }
    getId() { return this._r.id; }
    getName() { return this._r.name; }
    setName(n) { this._r.name = n; return this; }
    getUrl() { return 'https://drive.google.com/drive/folders/' + this._r.id; }
    isTrashed() { return !!this._r.trashed; }
    setTrashed(t) { this._r.trashed = !!t; return this; }
    getAccess(email) { return access.get(String(email)) || 'OWNER'; }
    getLastUpdated() { return new Date(this._r.updated); }
    getFolders() { return iter(children(this._r.id, 'folder').map(wrap)); }
    getParents() { return iter([...this._r.parents].filter(id => items.has(id)).map(id => wrap(items.get(id)))); }
    getFiles() { return iter(children(this._r.id, 'file').map(wrap)); }
    getFoldersByName(n) { return iter(children(this._r.id, 'folder').filter(r => r.name === n).map(wrap)); }
    getFilesByName(n) { return iter(children(this._r.id, 'file').filter(r => r.name === n).map(wrap)); }
    createFolder(name) {
      if (typeof name !== 'string') throw new Error('Mock: createFolder(name:string) expected');
      stats.createFolder++;
      const id = newId(33);
      const rec = { id, type: 'folder', name, parents: new Set([this._r.id]), trashed: false, updated: clock() };
      items.set(id, rec);
      return wrap(rec);
    }
    createFile(a, content, mime) {
      stats.createFile++;
      let name, buf, type;
      if (a && typeof a === 'object' && typeof a.getBytes === 'function') {
        const blob = a.getBlob ? a.getBlob() : a;
        name = blob.getName() || 'Untitled';
        buf = Buffer.from(blob._buf);
        type = blob.getContentType() || 'application/octet-stream';
      } else {
        if (typeof a !== 'string' || typeof content !== 'string') throw new Error('Mock: createFile(name, content[, mime]) expects strings');
        if (mime === 'application/vnd.google-apps.folder' || /^application\/vnd\.google-apps\./.test(mime || '')) throw new Error('Invalid argument: mimeType');
        name = a; buf = Buffer.from(content, 'utf8'); type = mime || 'text/plain';
      }
      const id = newId(33);
      const rec = { id, type: 'file', name, parents: new Set([this._r.id]), trashed: false, buf, mime: type, updated: clock() };
      items.set(id, rec);
      return wrap(rec);
    }
  }

  class MockFile {
    constructor(rec) { this._r = rec; }
    getId() { return this._r.id; }
    getName() { return this._r.name; }
    setName(n) { this._r.name = n; return this; }
    getUrl() { return this._r.mime === 'application/vnd.google-apps.spreadsheet' ? 'https://docs.google.com/spreadsheets/d/' + this._r.id + '/edit' : 'https://drive.google.com/file/d/' + this._r.id + '/view?usp=drivesdk'; }
    getSize() { return this._r.mime && this._r.mime.indexOf('application/vnd.google-apps.') === 0 ? 0 : this._r.buf.length; }
    getLastUpdated() { return new Date(this._r.updated); }
    getDateCreated() { return new Date(this._r.updated); }
    getMimeType() { return this._r.mime; }
    isTrashed() { return !!this._r.trashed; }
    setTrashed(t) { this._r.trashed = !!t; return this; }
    setContent(c) { this._r.buf = Buffer.from(String(c), 'utf8'); this._r.updated = Date.now(); return this; }
    getBlob() {
      stats.getBlob++;
      if (this._r.mime === 'application/vnd.google-apps.spreadsheet') return new MockBlob(Buffer.from('%PDF-mock'), 'application/pdf', this._r.name + '.pdf');
      return new MockBlob(this._r.buf, this._r.mime, this._r.name);
    }
    getAs(t) { return this.getBlob().setContentType(t); }
    getParents() { return iter([...this._r.parents].map(id => wrap(items.get(id)))); }
    moveTo(folder) {
      if (!folder || typeof folder.getId !== 'function') throw new Error('Mock: moveTo(Folder) expected');
      need(folder.getId(), 'folder');
      this._r.parents = new Set([folder.getId()]);
      return this;
    }
  }

  const DriveApp = {
    getRootFolder() { return wrap(items.get(ROOT_ID)); },
    getFolderById(id) { stats.getFolderById++; return wrap(need(id, 'folder')); },
    getFileById(id) { stats.getFileById++; return wrap(need(id, 'file')); },
    getFilesByName(n) { return iter([...items.values()].filter(r => r.type === 'file' && r.name === n).map(wrap)); },
    getFoldersByName(n) { return iter([...items.values()].filter(r => r.type === 'folder' && r.name === n).map(wrap)); },
    createFolder(n) { return wrap(items.get(ROOT_ID)).createFolder(n); },
    createFile(a, b, c) { return wrap(items.get(ROOT_ID)).createFile(a, b, c); }
  };

  // Test helpers (not part of the GAS API)
  const helpers = {
    ROOT_ID, items, stats, denied, access,
    _createRaw(parentId, name, mime) {
      const id = newId(44);
      const rec = { id, type: 'file', name, parents: new Set([parentId]), trashed: false, buf: Buffer.alloc(0), mime, updated: clock() };
      items.set(id, rec);
      return rec;
    },
    findFolderByPath(parts) {
      let cur = ROOT_ID;
      for (const p of parts) {
        const hit = children(cur, 'folder').filter(r => r.name === p);
        if (!hit.length) return null;
        cur = hit[0].id;
      }
      return items.get(cur);
    },
    listChildren(folderId) { return [...items.values()].filter(r => r.parents.has(folderId) && !r.deleted); },
    countFoldersNamed(parentId, name) { return children(parentId, 'folder').filter(r => r.name === name).length; },
    tree(id, depth) {
      id = id || ROOT_ID; depth = depth || 0;
      const r = items.get(id);
      let s = '  '.repeat(depth) + (r.type === 'folder' ? '[D] ' : '[F] ') + r.name + (r.type === 'file' ? ' (' + (r.buf ? r.buf.length : 0) + ' B, ' + r.mime + ')' : '') + (r.trashed ? ' {trashed}' : '') + '\n';
      for (const c of helpers.listChildren(id)) s += helpers.tree(c.id, depth + 1);
      return s;
    }
  };
  return { DriveApp, helpers, MockFile, MockFolder };
}

// ------------------------------------------------------------------
// Spreadsheet
// ------------------------------------------------------------------
const MAX_CELL = 50000;
function sheetsParse(v) {
  // Emulates Sheets' interpretation of a value written via setValues/appendRow.
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return new Date(v.getTime());
  if (typeof v === 'number') {
    if (!isFinite(v)) throw new Error('Mock Sheets: cannot write non-finite number ' + v);
    return v;
  }
  if (typeof v === 'boolean') return v;
  if (typeof v === 'object') return String(v); // Sheets writes toString() of objects
  const s = String(v);
  if (s.length > MAX_CELL) throw new Error('Your input contains more than the maximum of 50000 characters in a single cell.');
  if (/^=/.test(s)) return { formula: s };
  const t = s.trim();
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return Number(t);
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return { __date: true, y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
  if (/^(TRUE|FALSE)$/i.test(t)) return /^TRUE$/i.test(t);
  return s;
}

function createSheets(drive, clock, tzOf) {
  const books = new Map();
  class MockRange {
    constructor(sheet, r, c, nr, nc) {
      if (!(r >= 1 && c >= 1 && nr >= 1 && nc >= 1)) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      this._s = sheet; this._r = r; this._c = c; this._nr = nr; this._nc = nc;
    }
    setValues(vals) {
      if (!Array.isArray(vals) || vals.length !== this._nr) throw new Error('The number of rows in the data does not match the number of rows in the range. The data has ' + (vals && vals.length) + ' but the range has ' + this._nr + '.');
      vals.forEach(row => { if (!Array.isArray(row) || row.length !== this._nc) throw new Error('The number of columns in the data does not match the number of columns in the range. The data has ' + (row && row.length) + ' but the range has ' + this._nc + '.'); });
      vals.forEach((row, i) => row.forEach((v, j) => this._s._set(this._r + i, this._c + j, sheetsParse(v))));
      return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    getValues() {
      const out = [];
      for (let i = 0; i < this._nr; i++) { const row = []; for (let j = 0; j < this._nc; j++) row.push(this._s._get(this._r + i, this._c + j)); out.push(row); }
      return out;
    }
    getValue() { return this.getValues()[0][0]; }
    getDisplayValues() { return this.getValues().map(r => r.map(v => v instanceof Date ? v.toISOString() : String(v))); }
    setFontWeight() { return this; }
    setNumberFormat() { return this; }
    setWrap() { return this; }
    setFontSize() { return this; }
    setFontColor() { return this; }
    setBackground(c) { this._s._bg = this._s._bg || []; this._s._bg.push([this._r, c]); return this; }
    setVerticalAlignment() { return this; }
  }
  class MockSheet {
    constructor(book, name) { this._b = book; this._name = name; this._cells = []; this._frozen = 0; }
    getName() { return this._name; }
    setName(n) { this._name = String(n); return this; }
    setColumnWidth() { return this; }
    _set(r, c, v) {
      while (this._cells.length < r) this._cells.push([]);
      const row = this._cells[r - 1];
      if (v && v.__date) {
        // Sheets stores the wall-clock time in the spreadsheet time zone; getValues returns a JS Date for that instant
        v = wallToDate(v, tzOf(this._b));
      }
      row[c - 1] = v;
    }
    _get(r, c) {
      const row = this._cells[r - 1];
      const v = row ? row[c - 1] : undefined;
      if (v === undefined || v === null) return '';
      if (v instanceof Date) return new Date(v.getTime());
      if (v && v.formula) return '#ERROR!';
      return v;
    }
    getRange(r, c, nr, nc) {
      if (typeof r === 'string') throw new Error('Mock: A1 notation not implemented');
      return new MockRange(this, r, c, nr == null ? 1 : nr, nc == null ? 1 : nc);
    }
    getLastRow() {
      for (let i = this._cells.length; i >= 1; i--) { const row = this._cells[i - 1]; if (row && row.some(v => v !== undefined && v !== '' && v !== null)) return i; }
      return 0;
    }
    getLastColumn() { let m = 0; this._cells.forEach(r => { for (let j = r.length; j >= 1; j--) if (r[j - 1] !== undefined && r[j - 1] !== '') { m = Math.max(m, j); break; } }); return m; }
    appendRow(row) {
      if (!Array.isArray(row)) throw new Error('Mock: appendRow(array) expected');
      const r = this.getLastRow() + 1;
      row.forEach((v, j) => this._set(r, j + 1, sheetsParse(v)));
      return this;
    }
    setFrozenRows(n) { this._frozen = n; return this; }
    getMaxRows() { return Math.max(1000, this._cells.length); }
    getFrozenRows() { return this._frozen; }
    clear() { this._cells = []; return this; }
  }
  class MockSpreadsheet {
    constructor(rec) { this._rec = rec; this._sheets = [new MockSheet(this, 'Sheet1')]; this._tz = 'Europe/Paris'; }
    getId() { return this._rec.id; }
    getName() { return this._rec.name; }
    getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this._rec.id + '/edit'; }
    getSpreadsheetTimeZone() { return this._tz; }
    getSheets() { return this._sheets.slice(); }
    getSheetByName(n) { return this._sheets.find(s => s.getName() === n) || null; }
    insertSheet(n) {
      if (this.getSheetByName(n)) throw new Error('A sheet with the name "' + n + '" already exists. Please enter another name.');
      const s = new MockSheet(this, n); this._sheets.push(s); return s;
    }
    deleteSheet(s) {
      if (this._sheets.length <= 1) throw new Error("You can't remove all the sheets in a document.");
      const i = this._sheets.indexOf(s); if (i < 0) throw new Error('Mock: sheet not in spreadsheet'); this._sheets.splice(i, 1);
    }
  }
  const SpreadsheetApp = {
    create(name) {
      const rec = drive.helpers._createRaw(drive.helpers.ROOT_ID, name, 'application/vnd.google-apps.spreadsheet');
      const book = new MockSpreadsheet(rec);
      books.set(rec.id, book);
      return book;
    },
    openById(id) {
      const book = books.get(String(id));
      const rec = drive.helpers.items.get(String(id));
      if (!book || !rec || rec.deleted) throw new Error('Unexpected error while getting the method or property openById on object SpreadsheetApp.');
      return book;
    },
    flush() { }
  };
  return { SpreadsheetApp, books };
}

function createDocs(drive) {
  const docs = new Map();
  const texte = (o) => ({ setBold() { return this; }, setFontSize() { return this; }, setBackgroundColor() { return this; } });
  class Par { constructor(t, kind) { this.t = String(t); this.kind = kind || 'p'; this.heading = null; }
    setText(t) { this.t = String(t); return this; } setHeading(h) { this.heading = h; return this; } editAsText() { return texte(this); }
    setGlyphType(g) { this.glyph = g; return this; } }
  class Cell { constructor(t) { this.t = t; } editAsText() { return texte(this); } setBackgroundColor(c) { this.bg = c; return this; } }
  class Row { constructor(cells) { this.cells = cells.map(c => new Cell(c)); } getNumCells() { return this.cells.length; } getCell(i) { return this.cells[i]; } }
  class Table { constructor(rows) { if (!Array.isArray(rows) || rows.some(r => !Array.isArray(r) || r.some(c => typeof c !== 'string'))) throw new Error('Mock: appendTable(string[][]) expected');
      this.rows = rows.map(r => new Row(r)); this.kind = 'table'; }
    getNumRows() { return this.rows.length; } getRow(i) { return this.rows[i]; } setBorderColor() { return this; } }
  class Body { constructor() { this.items = [new Par('')]; }
    setMarginTop() { return this; } setMarginBottom() { return this; } setMarginLeft() { return this; } setMarginRight() { return this; }
    getParagraphs() { return this.items.filter(i => i instanceof Par); }
    clear() { this.items = [new Par('')]; return this; }
    appendParagraph(t) { const p = new Par(t); this.items.push(p); return p; }
    appendListItem(t) { const p = new Par(t, 'li'); this.items.push(p); return p; }
    appendTable(rows) { const tb = new Table(rows); this.items.push(tb); return tb; }
    appendPageBreak() { const p = new Par('', 'pagebreak'); this.items.push(p); return p; } }
  class Doc { constructor(rec) { this._rec = rec; this.body = new Body(); this.closed = false; }
    getId() { return this._rec.id; } getUrl() { return 'https://docs.google.com/document/d/' + this._rec.id + '/edit'; }
    getBody() { return this.body; } saveAndClose() { this.closed = true; } }
  const DocumentApp = {
    ParagraphHeading: { TITLE: 'TITLE', SUBTITLE: 'SUBTITLE', HEADING1: 'H1', HEADING2: 'H2' },
    GlyphType: { BULLET: 'BULLET', NUMBER: 'NUMBER' },
    create(name) { const rec = drive.helpers._createRaw(drive.helpers.ROOT_ID, name, 'application/vnd.google-apps.document'); const d = new Doc(rec); docs.set(rec.id, d); return d; },
    openById(id) { const d = docs.get(id); if (!d) throw new Error('Mock: document introuvable ' + id); d.closed = false; return d; }
  };
  return { DocumentApp, docs };
}

function wallToDate(w, tz) {
  // Find the UTC instant whose wall clock in tz equals w
  let guess = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
  for (let k = 0; k < 3; k++) {
    const p = wallParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    guess += Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - asUtc;
  }
  return new Date(guess);
}
function wallParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz === 'GMT' ? 'UTC' : tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const o = {};
  f.formatToParts(date).forEach(p => { o[p.type] = p.value; });
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, ms: date.getUTCMilliseconds() };
}

// ------------------------------------------------------------------
// Utilities
// ------------------------------------------------------------------
function createUtilities() {
  const pad = (n, l) => String(n).padStart(l || 2, '0');
  return {
    base64Encode(data, charset) {
      if (typeof data === 'string') return Buffer.from(data, 'utf8').toString('base64');
      return fromBytesLike(data).toString('base64');
    },
    DigestAlgorithm: { MD5: 'md5', SHA_1: 'sha1', SHA_256: 'sha256' },
    computeDigest(alg, data) { return toSigned(require('crypto').createHash(alg).update(typeof data === 'string' ? Buffer.from(data, 'utf8') : fromBytesLike(data)).digest()); },
    base64EncodeWebSafe(data) { return this.base64Encode(data).replace(/\+/g, '-').replace(/\//g, '_'); },
    base64Decode(s) {
      if (typeof s !== 'string') throw new Error('Mock: base64Decode(string) expected');
      // Java's decoder rejects illegal chars
      if (/[^A-Za-z0-9+/=\s]/.test(s)) throw new Error('Could not decode string.');
      return toSigned(Buffer.from(s, 'base64'));
    },
    newBlob(data, contentType, name) {
      if (data === undefined) return new MockBlob(Buffer.alloc(0), contentType, name);
      return new MockBlob(fromBytesLike(data), contentType || null, name || null);
    },
    gzip(blob, name) {
      const src = blob.getBlob ? blob.getBlob() : blob;
      const out = zlib.gzipSync(src._buf);
      return new MockBlob(out, 'application/x-gzip', name || ((src.getName() || 'archive') + '.gz'));
    },
    ungzip(blob) {
      const src = blob.getBlob ? blob.getBlob() : blob;
      let out;
      try { out = zlib.gunzipSync(src._buf); } catch (e) { throw new Error('Exception: Could not ungzip the blob. ' + e.message); }
      const n = src.getName();
      return new MockBlob(out, null, n ? n.replace(/\.gz$/i, '') : null);
    },
    formatDate(date, tz, fmt) {
      if (!(date instanceof Date) && !(date && typeof date.getTime === 'function')) throw new Error('Mock: formatDate expects a Date');
      const p = wallParts(new Date(date.getTime()), tz);
      return fmt.replace(/yyyy|MM|dd|HH|mm|ss|SSS/g, t => ({ yyyy: pad(p.y, 4), MM: pad(p.mo), dd: pad(p.d), HH: pad(p.h), mm: pad(p.mi), ss: pad(p.s), SSS: pad(p.ms, 3) }[t]));
    },
    sleep() { },
    getUuid() { return crypto.randomUUID(); }
  };
}

// ------------------------------------------------------------------
// Properties / Lock / Session / HtmlService
// ------------------------------------------------------------------
function createProperties() {
  const store = {};
  const props = {
    getProperty(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setProperty(k, v) {
      const s = String(v);
      if (Buffer.byteLength(s, 'utf8') > 9 * 1024) throw new Error('Exception: Argument too large: value');
      store[k] = s; return props;
    },
    deleteProperty(k) { delete store[k]; return props; },
    getProperties() { return Object.assign({}, store); },
    setProperties(o) { Object.keys(o).forEach(k => props.setProperty(k, o[k])); return props; },
    getKeys() { return Object.keys(store); }
  };
  return { PropertiesService: { getScriptProperties: () => props, getUserProperties: () => props, getDocumentProperties: () => null }, store };
}

function createLock() {
  const state = { held: false, waits: 0, maxDepth: 0, misuse: [] };
  function makeLock() {
    let mine = false;
    return {
      waitLock(ms) {
        state.waits++;
        if (state.held && !mine) throw new Error('Lock timeout: another process was holding the lock for too long.');
        state.held = true; mine = true;
      },
      tryLock() { if (state.held && !mine) return false; state.held = true; mine = true; return true; },
      releaseLock() { if (mine) { state.held = false; mine = false; } },
      hasLock() { return mine; }
    };
  }
  return { LockService: { getScriptLock: makeLock, getUserLock: makeLock, getDocumentLock: () => null }, state };
}

// ------------------------------------------------------------------
// Environment factory
// ------------------------------------------------------------------
function createGasEnv(opts) {
  opts = opts || {};
  const codePath = opts.codePath || path.join(__dirname, '..', 'src', 'Code.gs');
  const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(codePath), 'appsscript.json'), 'utf8'));
  const scriptTz = manifest.timeZone || 'America/New_York';
  let now = opts.now || Date.UTC(2026, 11, 1, 9, 0, 0);
  const clock = () => (now += 1000);

  const drive = createDrive(clock);
  const sheets = createSheets(drive, clock, (book) => book.getSpreadsheetTimeZone());
  const docsMock = createDocs(drive);
  const utils = createUtilities();
  const props = createProperties();
  const lock = createLock();
  const logs = [];

  let user = opts.userEmail !== undefined ? opts.userEmail : 'tester@example.com';
  const Session = {
    getActiveUser: () => ({ getEmail: () => user }),
    getEffectiveUser: () => ({ getEmail: () => user || 'owner@example.com' }),
    getScriptTimeZone: () => scriptTz,
    getTemporaryActiveUserKey: () => 'tmpkey'
  };
  const htmlOut = () => {
    const o = { _title: '', _meta: {}, _xfo: null, _content: '' };
    o.setTitle = (t) => { o._title = t; return o; };
    o.addMetaTag = (k, v) => { o._meta[k] = v; return o; };
    o.setXFrameOptionsMode = (m) => { if (m === undefined) throw new Error('Invalid argument: mode'); o._xfo = m; return o; };
    o.getContent = () => o._content;
    o.setSandboxMode = () => o;
    return o;
  };
  const HtmlService = {
    XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
    SandboxMode: { IFRAME: 'IFRAME' },
    createHtmlOutputFromFile(name) {
      const p = path.join(path.dirname(codePath), name.endsWith('.html') ? name : name + '.html');
      if (!fs.existsSync(p)) throw new Error('No HTML file named ' + name + ' was found.');
      const o = htmlOut(); o._content = fs.readFileSync(p, 'utf8'); return o;
    },
    createHtmlOutput(s) { const o = htmlOut(); o._content = String(s || ''); return o; },
    createTemplateFromFile() { throw new Error('Mock: templates not implemented'); }
  };

  const sandbox = {
    DriveApp: drive.DriveApp,
    SpreadsheetApp: sheets.SpreadsheetApp,
    DocumentApp: docsMock.DocumentApp,
    Utilities: utils,
    PropertiesService: props.PropertiesService,
    LockService: lock.LockService,
    Session,
    HtmlService,
    Logger: { log: (...a) => { logs.push(a.join(' ')); } },
    console: { log: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')), info: (...a) => logs.push(a.join(' ')) }
  };
  const builtinKeys = new Set(Object.keys(sandbox));
  const context = vm.createContext(sandbox);
  const code = fs.readFileSync(codePath, 'utf8');
  vm.runInContext(code, context, { filename: 'Code.gs' });

  // Public server functions = top-level functions not ending with "_" (google.script.run rule)
  const publicFns = Object.keys(context).filter(k => typeof context[k] === 'function' && !/_$/.test(k) && !builtinKeys.has(k));

  /** Detects values google.script.run cannot carry (Date, function, undefined in arrays, NaN/Infinity, class instances…) */
  function findIllegal(v, p, seen) {
    p = p || '$'; seen = seen || new Set();
    if (v === null) return null;
    const t = typeof v;
    if (t === 'string' || t === 'boolean') return null;
    if (t === 'number') return Number.isFinite(v) ? null : p + ' = ' + v + ' (non-finite number)';
    if (t === 'undefined') return p + ' = undefined';
    if (t === 'function') return p + ' is a function';
    if (t === 'bigint' || t === 'symbol') return p + ' is a ' + t;
    if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') return p + ' is a Date';
    if (seen.has(v)) return p + ' is a circular reference';
    seen.add(v);
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const r = findIllegal(v[i], p + '[' + i + ']', seen); if (r) return r; } return null; }
    const proto = Object.getPrototypeOf(v);
    if (proto !== null && proto !== Object.prototype && Object.getPrototypeOf(proto) !== null) return p + ' is a class instance (' + (v.constructor && v.constructor.name) + ')';
    for (const k of Object.keys(v)) { if (v[k] === undefined) continue; const r = findIllegal(v[k], p + '.' + k, seen); if (r) return r; }
    return null;
  }

  const callLog = [];
  /**
   * Runs a server function like google.script.run does: args/return value must be
   * JSON-safe; they are deep-copied through JSON in both directions.
   */
  function call(fn, args) {
    args = args || [];
    if (!publicFns.includes(fn)) throw new Error('Script function not found: ' + fn);
    const entry = { fn, args: args.map(a => typeof a === 'string' && a.length > 200 ? a.slice(0, 200) + '…(' + a.length + ')' : a), ok: false, illegalArg: null, illegalRet: null };
    callLog.push(entry);
    const bad = findIllegal(args, '$args');
    if (bad) { entry.illegalArg = bad; throw new Error('google.script.run: illegal argument ' + bad); }
    // Arguments materialise in the server's realm as plain objects
    const argsInCtx = vm.runInContext('(function(s){return JSON.parse(s);})', context)(JSON.stringify(args));
    let ret;
    try { ret = context[fn].apply(null, argsInCtx); }
    catch (e) { entry.error = e && e.message; throw new Error(e && e.message ? e.message : String(e)); }
    // Normalise realm then check
    const illegal = findIllegalCrossRealm(ret, '$ret');
    if (illegal) { entry.illegalRet = illegal; }
    entry.ok = true;
    return ret === undefined ? undefined : JSON.parse(JSON.stringify(ret));
  }
  function findIllegalCrossRealm(v, p) {
    if (v === null || v === undefined) return null;
    const tag = Object.prototype.toString.call(v);
    if (tag === '[object Date]') return p + ' is a Date (google.script.run would fail / return null)';
    if (typeof v === 'function') return p + ' is a function';
    if (typeof v === 'number' && !Number.isFinite(v)) return p + ' = ' + v;
    if (typeof v === 'object') {
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const r = findIllegalCrossRealm(v[i], p + '[' + i + ']'); if (r) return r; } return null; }
      for (const k of Object.keys(v)) { const r = findIllegalCrossRealm(v[k], p + '.' + k); if (r) return r; }
    }
    return null;
  }

  return {
    context, call, callLog, publicFns, logs,
    drive: drive.helpers, DriveApp: drive.DriveApp, sheets, docs: docsMock.docs, props: props.store, lock: lock.state, Utilities: utils,
    setNow(ms) { now = ms; }, scriptTz,
    setUser(email) { user = email; }
  };
}

module.exports = { createGasEnv, toSigned, fromBytesLike, sheetsParse };
