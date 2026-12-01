// Banc d'essai du noyau navigateur : vrai serveur (faux Apps Script) + vrais magasin.js et photos.js (et, à la demande,
// d'autres fichiers du noyau : noyau/journee.js…) dans un
// contexte vm, avec un faux IndexedDB (connexion qui peut être perdue, stockage qui peut être plein) et un faux
// réseau réglable (coupure, délai, réponse perdue, délai dépassé).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { environnement, fichiersServeur } from './faux-gas.mjs';

const APP = new URL('../app/', import.meta.url);
const PARTAGE = new URL('../partage/chantier.js', import.meta.url);
const PARTAGE_INTERV = new URL('../partage/interventions.js', import.meta.url);
const PARTAGE_ESSAIS = new URL('../partage/essais.js', import.meta.url);
const PARTAGE_AFFAIRES = new URL('../partage/affaires.js', import.meta.url);
const PARTAGE_JOURNEE = new URL('../partage/journee.js', import.meta.url);

export const attendre = (ms = 0) => new Promise(r => setTimeout(r, ms));
/** Laisse s'écouler les promesses et minuteries courtes en attente. */
export const vider = async (n = 40) => { for (let i = 0; i < n; i++) await attendre(1); };
export const JPEG = 'data:image/jpeg;base64,' + Buffer.from('faux jpeg ÿØÿ').toString('base64');
export const j = (o) => JSON.parse(JSON.stringify(o));

/** Serveur avec une affaire 24-117, un projet et une action. */
export function serveur() {
  const env = environnement(fichiersServeur('terrain'));
  env.ctx.INSTALLER();
  const appel = (d, a, x) => JSON.parse(JSON.stringify(env.ctx.rpc({ d, a, x })));
  appel('affaires', 'creer', { code: '24-117', nom: 'STEP' });
  const prj = appel('affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Traitement', op: 'op-projet-traitement' }).r.projets[0].id;
  const r = appel('chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-act-000001', operation: 'ajouterAction', texte: 'Tableau TGBT' }).r;
  const r2 = appel('chantier', 'appliquer', { code: '24-117', projet: prj, rev: r.rev, op: 'op-act-000002', operation: 'ajouterAction', texte: 'Vanne V-410' }).r;
  const doc = () => appel('chantier', 'lire', { code: '24-117', projet: prj }).r;
  const fichiers = (dossier = 'Suivi chantier') => {
    const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
    try { return racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getFoldersByName(dossier).next().getFoldersByName('Photos').next().fichiers.filter(f => !f.corbeille && !(f.isTrashed && f.isTrashed())); } catch (e) { return []; }
  };
  const interv = () => appel('interventions', 'lire', { code: '24-117', projet: prj }).r;
  return { env, appel, prj, act: r.actions[0].id, act2: r2.actions[1].id, doc, fichiers, interv };
}

/**
 * Faux IndexedDB. stock = Map partagée (survit à un « rechargement »).
 * o.perdue() vrai : la connexion ouverte est perdue (toute transaction lève, comme WebKit au retour d'arrière-plan),
 *   une nouvelle ouverture redonne une connexion valide si o.perdue() est redevenu faux.
 * o.plein(stock) vrai : une écriture échoue (QuotaExceededError).
 * o.avortee() vrai : la connexion ouverte est perdue, mais l'échec arrive par t.onabort (UnknownError), sans
 *   exception ; toutes les transactions suivantes de cette connexion avortent aussi, une nouvelle ouverture répare.
 */
export function fauxIDB(stock0, o = {}) {
  const compte = { ouvertures: 0 };
  const idb = {
    compte,
    open(nom) {
      // une base par nom : les photos dans stock0 (les tests l'inspectent), les autres (file des dépôts) à côté, sur le
      // même objet pour survivre comme lui à un « rechargement »
      const stock = !nom || /^ap2-photos/.test(nom) ? stock0 : ((stock0.bases = stock0.bases || new Map()).get(nom) || stock0.bases.set(nom, new Map()).get(nom));
      const req = {};
      setTimeout(() => {
        compte.ouvertures++;
        let morte = false, avortee = false;
        const db = {
          close() { morte = true; },
          transaction() {
            if (o.perdue && o.perdue()) morte = true;
            if (morte) { const e = new Error('Connection to Indexed Database server lost. Refresh the page to try again'); e.name = 'InvalidStateError'; throw e; }
            if (o.avortee && o.avortee()) avortee = true;
            const t = { error: null };
            const fin = (ok) => setTimeout(() => {
              if (avortee) { t.error = { name: 'UnknownError' }; t.onabort && t.onabort(); return; }
              if (ok) t.oncomplete && t.oncomplete(); else { t.error = { name: 'QuotaExceededError' }; t.onabort && t.onabort(); }
            }, 0);
            const req = (v) => { const r = { result: v }; return r; };
            const st = {
              put(v) { if (o.plein && o.plein(stock, v)) { fin(false); return {}; } stock.set(v.id, JSON.parse(JSON.stringify(v))); fin(true); return req(v.id); },
              get(k) { fin(true); return req(stock.has(k) ? JSON.parse(JSON.stringify(stock.get(k))) : undefined); },
              delete(k) { stock.delete(k); fin(true); return req(undefined); },
              getAll() { fin(true); return req([...stock.values()].map(v => JSON.parse(JSON.stringify(v)))); },
              openCursor() {
                const r = {}; const cles = [...stock.keys()]; let i = 0;
                const suivant = () => setTimeout(() => {
                  while (i < cles.length && !stock.has(cles[i])) i++;
                  if (i >= cles.length) { r.result = null; r.onsuccess && r.onsuccess({ target: r }); fin(true); return; }
                  const k = cles[i++];
                  r.result = { key: k, value: JSON.parse(JSON.stringify(stock.get(k))), continue: suivant };
                  r.onsuccess && r.onsuccess({ target: r });
                }, 0);
                suivant();
                return r;
              }
            };
            t.objectStore = () => st;
            return t;
          }
        };
        req.result = db;
        req.onsuccess && req.onsuccess();
      }, 0);
      return req;
    }
  };
  return idb;
}

/**
 * Onglet : contexte navigateur avec chantier.js, interventions.js, essais.js, photos.js, magasin.js.
 * lsPlein(cle, valeur) vrai : cette écriture localStorage lève (QuotaExceededError).
 * reseau = { coupe, delai(d,a,x), avant(d,a,x), perdreReponse(d,a,x), expirer(d,a,x) → 'avant' | 'apres' | falsy, journal: [] }
 *   expirer : simule un délai dépassé (rpc.js : RESEAU avec delai = vrai), la requête atteint le serveur ('apres') ou non ('avant').
 */
export function onglet(srv, { ls = new Map(), stock = new Map(), idb = {}, reseau = {}, lsPlein = null, noyau = [] } = {}) {
  reseau.journal = reseau.journal || [];
  const fenetre = { AP2_AMORCE: { cible: 'terrain', moi: { email: 'damien@exemple.fr' } }, addEventListener() {} };
  const localStorage = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { if (lsPlein && lsPlein(k, String(v))) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } ls.set(k, String(v)); }, removeItem: k => ls.delete(k) };
  const indexedDB = fauxIDB(stock, idb);
  // minuteries détachées : un onglet oublié (sonde réseau, nouvel essai) ne retient pas le processus de test
  const detache = (f) => (...a) => { const t = f(...a); if (t && t.unref) t.unref(); return t; };
  const ctx = { window: fenetre, localStorage, indexedDB, console, setTimeout: detache(setTimeout), clearTimeout, setInterval: detache(setInterval), clearInterval, Date, Promise, JSON, Math, Error, String, Object, Array, RegExp, isNaN };
  fenetre.indexedDB = indexedDB;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(PARTAGE, 'utf8') + '\nwindow.CHANTIER_ = CHANTIER_;', ctx, { filename: 'chantier.js' });
  ctx.CHANTIER_ = fenetre.CHANTIER_;
  vm.runInContext(readFileSync(PARTAGE_INTERV, 'utf8') + '\nwindow.INTERVENTIONS_ = INTERVENTIONS_;', ctx, { filename: 'interventions.js' });
  ctx.INTERVENTIONS_ = fenetre.INTERVENTIONS_;
  vm.runInContext(readFileSync(PARTAGE_ESSAIS, 'utf8') + '\nwindow.ESSAIS_ = ESSAIS_;', ctx, { filename: 'essais.js' });
  ctx.ESSAIS_ = fenetre.ESSAIS_;
  // règles des affaires et de la feuille de route (Ma journée : noyau/journee.js)
  vm.runInContext(readFileSync(PARTAGE_AFFAIRES, 'utf8') + '\nwindow.AFFAIRES_ = AFFAIRES_;', ctx, { filename: 'affaires.js' });
  ctx.AFFAIRES_ = fenetre.AFFAIRES_;
  vm.runInContext(readFileSync(PARTAGE_JOURNEE, 'utf8') + '\nwindow.JOURNEE_ = JOURNEE_;', ctx, { filename: 'journee.js' });
  ctx.JOURNEE_ = fenetre.JOURNEE_;
  vm.runInContext('var AP2 = window.AP2 = {};', ctx);
  fenetre.AP2.rpcBrut = (d, a, x, delai) => new Promise((ok, ko) => {
    const erreur = (code, m, extra) => Object.assign(new Error(m), { code }, extra || {});
    setTimeout(() => {
      if (reseau.avant) reseau.avant(d, a, x);
      const entree = { d, a, op: x && x.op, operation: x && x.operation, rev: x && x.rev, aImage: !!(x && x.donnees), delai };
      reseau.journal.push(entree);
      if (reseau.coupe) { entree.code = 'RESEAU'; return ko(erreur('RESEAU', 'coupé')); }
      const exp = reseau.expirer && reseau.expirer(d, a, x);
      if (exp === 'avant') { entree.code = 'RESEAU'; return ko(erreur('RESEAU', 'pas de réponse', { delai: true })); }
      const rep = JSON.parse(JSON.stringify(srv.env.ctx.rpc({ d, a, x: JSON.parse(JSON.stringify(x || {})) })));
      entree.code = rep.ok ? 'ok' : rep.code;
      if (exp === 'apres') return ko(erreur('RESEAU', 'pas de réponse', { delai: true }));
      if (reseau.perdreReponse && reseau.perdreReponse(d, a, x)) return ko(erreur('RESEAU', 'réponse perdue'));
      if (rep.ok) ok(rep.r); else ko(erreur(rep.code, rep.message));
    }, (reseau.delai && reseau.delai(d, a, x)) || 1);
  });
  for (const f of ['noyau/photos.js', 'noyau/magasin.js', ...noyau]) {
    vm.runInContext('(function(window){' + readFileSync(new URL(f, APP), 'utf8') + '}).call(this, window);', ctx, { filename: f });
  }
  return { ctx, AP2: fenetre.AP2, M: fenetre.AP2.magasin, P: fenetre.AP2.photos, D: fenetre.AP2.depots, ls, stock, idb: indexedDB, reseau };
}

/** Onglet démarré et chargé. */
export async function ouvert(srv, opts) {
  const o = onglet(srv, opts);
  await o.M.demarrer(); await vider();
  return o;
}
/** Coupe le réseau (et prévient le magasin). */
export function couper(o) { o.reseau.coupe = true; o.M.passerHorsLigne(); }
/** Rétablit le réseau et laisse la synchronisation se faire. */
export async function retablir(o) { o.reseau.coupe = false; o.M.sonder(); await vider(); }
export const etatsFile = (o) => o.M.file().map(x => [x.x.operation, x.etat]);
