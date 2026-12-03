'use strict';
/* =====================================================================
   K-Tron KCM-III : interface (mode local + Google Apps Script)
   Rendu avec les composants du système d'apparence (composants.css) :
   aucune couleur, taille ou police en dur ; les graphiques lisent les jetons.
   ===================================================================== */
const { MACHINE_IDS, TH } = KCM;
const TOTAL_MACHINES = MACHINE_IDS.length; // 28

// =====================================================================
// 0. UTILITAIRES
// =====================================================================
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NB_FR = (v, d) => (Number.isFinite(v) ? v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-');
const fx = (v, d, suf) => (Number.isFinite(v) ? NB_FR(v, d) + (suf || '') : '-');
const sgn = (v, d, suf) => (Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + NB_FR(Math.abs(v), d) + (suf || '') : '-');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/** Accord : nb(0,'trace') « aucune trace » si féminin fourni, nb(3,'trace') « 3 traces ». */
const nb = (n, un, plusieurs, aucun) => (n === 0 ? (aucun || 'aucun ' + un) : n === 1 ? '1 ' + un : NB_FR(n, 0) + ' ' + (plusieurs || un + 's'));
const etat = (cls, libelle) => `<span class="etat e-${cls}">${esc(libelle)}</span>`;
const unite = (u) => `<span class="unite">${esc(u)}</span>`;
function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
/** Stockage de l'appareil (repli mémoire si localStorage est refusé, comme dans apparence.js). */
const stock = {
    lire(k) { return window.Apparence ? Apparence.stockage.lire(k) : null; },
    ecrire(k, v) { if (window.Apparence) Apparence.stockage.ecrire(k, v); }
};
function lireJson(k, defaut) { try { return JSON.parse(stock.lire(k) || 'null') || defaut; } catch (e) { return defaut; } }

function bytesToB64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
}
function b64ToBytes(b64) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
}
const HAS_STREAMS = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
async function gzipBytes(u8) {
    const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzipBytes(u8) {
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
function showToast(msg, isErr) {
    if (window.Apparence) Apparence.toast(msg, isErr ? 'nok' : '');
}

/** États métier (5, vocabulaire fermé, même sens partout). */
const SANTE = {
    crit: ['nok', 'Critique'], warn: ['res', 'À surveiller'], ok: ['ok', 'Conforme'], none: ['cours', 'À analyser']
};
const SEV = { crit: ['nok', 'Prioritaire'], warn: ['res', 'À surveiller'], info: ['cours', 'Information'], ok: ['ok', 'Conforme'] };
const santeEtat = (h) => etat(...(SANTE[h] || SANTE.none));

// =====================================================================
// 1. PONT GOOGLE APPS SCRIPT (GASBridge)
// =====================================================================
const GASBridge = {
    isGasEnv() { return !!(typeof google !== 'undefined' && google.script && google.script.run); },

    /** Appel serveur promisifié : GASBridge.call('fn', arg1, ...) */
    call(fn, ...args) {
        // google.script.run n'accepte que des valeurs JSON : Infinity/NaN -> null, undefined retirés
        args = args.map(a => (a && typeof a === 'object') ? JSON.parse(JSON.stringify(a)) : (typeof a === 'number' && !Number.isFinite(a) ? null : a));
        return new Promise((resolve, reject) => {
            if (!this.isGasEnv()) return reject(new Error('Hors Google Apps Script'));
            google.script.run.withSuccessHandler(resolve).withFailureHandler(err => reject(err instanceof Error ? err : new Error(err && err.message || String(err))))[fn](...args);
        });
    },

    initEnvBadge() {
        const gas = this.isGasEnv();
        document.querySelectorAll('[data-gas-only]').forEach(el => { el.hidden = !gas; });
        appliquerDroits();
        majEtatSysteme();
    },

    /** Lit le contenu brut d'un fichier Drive -> texte décodé */
    async fetchText(driveId) {
        let p;
        if (HAS_STREAMS) {
            p = await this.call('getDriveFilePayload', driveId, { gzip: true });
            return KCM.decodeBytes(await gunzipBytes(b64ToBytes(p.data)));
        }
        p = await this.call('getDriveFilePayload', driveId, { gzip: false });
        return KCM.decodeBytes(b64ToBytes(p.data));
    },

    async syncFromDrive(silent) {
        if (!this.isGasEnv()) {
            showToast('Mode local : importez des fichiers ou un dossier, ou déployez l\'app sous Google Apps Script.');
            return;
        }
        busy.start('Lecture de l\'arborescence du parc sur Google Drive…');
        try {
            const idx = await this.call('getFleetIndexFromDrive');
            app.derniereLecture = new Date();
            this.onDriveIndexReceived(idx);
            if (!silent) showToast(`Drive relu : ${nb(MACHINE_IDS.filter(id => slotHasFiles(app.fleet[id])).length, 'machine avec fichiers', 'machines avec fichiers', 'aucune machine avec fichiers')}.`);
        } catch (err) {
            app.erreurDrive = err.message;
            showToast('Lecture Google Drive impossible : ' + err.message, true);
        } finally {
            busy.end();
            majEtatSysteme();
        }
    },

    onDriveIndexReceived(idx) {
        if (!idx || typeof idx !== 'object') { showToast('Index Drive vide ou invalide.', true); return; }
        app.erreurDrive = null;
        if (idx._config) { app.config = idx._config; app.snMap = Object.assign({}, app.snMap, idx._config.snMap || {}); KCM.appliquerSeuils(idx._config.seuils || {}); }
        appliquerDroits();
        if (app.config && app.config.erreurAcces) { app.erreurDrive = app.config.erreurAcces; showToast(app.config.erreurAcces, true); return; }
        app.cache = idx._cache || { files: {}, tubes: {} };
        if (idx._catchTests) app.catchTests = idx._catchTests;
        for (const id of MACHINE_IDS) {
            const payload = idx[id];
            if (!payload) continue;
            const slot = app.fleet[id];
            slot.folderUrl = payload.folderUrl || null;
            // Conserve les fichiers déjà chargés en mémoire (même nom) et retire la démo
            const keepT = new Map(slot.traces.filter(t => !t.demo).map(t => [t.driveId || t.name, t]));
            const keepH = new Map(slot.histories.filter(h => !h.demo).map(h => [h.driveId || h.name, h]));
            const keepS = new Map(slot.screens.map(s => [s.driveId || s.name, s]));
            slot.traces = (payload.traces || []).map(f => {
                const old = keepT.get(f.id) || keepT.get(f.name);
                if (old) { old.driveId = f.id; return old; }
                const c = app.cache.files[f.id];
                return { name: f.name, path: f.path || f.name, driveId: f.id, size: f.size, updated: f.updated, lazy: true, rows: null,
                    meta: c && c.summary ? { sn: c.summary.sn, sw: c.summary.sw, dev: c.summary.dev, ver: c.summary.ver } : null,
                    summary: (c && c.v === KCM.ANALYSIS_VERSION) ? c.summary : null };
            });
            keepT.forEach(t => { if (!t.driveId && !slot.traces.includes(t)) slot.traces.push(t); });
            slot.histories = (payload.histories || []).map(f => {
                const old = keepH.get(f.id) || keepH.get(f.name);
                if (old) { old.driveId = f.id; return old; }
                return { name: f.name, path: f.path || f.name, driveId: f.id, size: f.size, updated: f.updated, lazy: true, parsed: null };
            });
            keepH.forEach(h => { if (!h.driveId && !slot.histories.includes(h)) slot.histories.push(h); });
            slot.screens = (payload.screens || []).map(f => keepS.get(f.id) || { name: f.name, path: f.path || f.name, driveId: f.id, url: f.dataUrl || '' });
            keepS.forEach(s => { if (!s.driveId && !slot.screens.includes(s)) slot.screens.push(s); });
            const keepC = new Map((slot.configs || []).map(c => [c.driveId || c.name, c]));
            const keepR = new Map((slot.reglages || []).map(c => [c.driveId || c.name, c]));
            slot.reglages = (payload.configs || []).filter(f => estNomReglages(f.name)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 1)
                .map(f => keepR.get(f.id) || { name: f.name, path: f.path || f.name, driveId: f.id, size: f.size, updated: f.updated, lazy: true, parsed: null, kind: 'reglages' });
            keepR.forEach(c => { if (!c.driveId && !slot.reglages.length) slot.reglages.push(c); });
            const keepRH = new Map((slot.reglagesHist || []).filter(c => c.driveId).map(c => [c.driveId, c]));
            slot.reglagesHist = (payload.configsHist || []).filter(f => estNomReglages(f.name)).map(f => keepRH.get(f.id) || { name: f.name, path: f.path || f.name, driveId: f.id, updated: f.updated, parsed: null, kind: 'reglages' })
                .concat((slot.reglagesHist || []).filter(c => !c.driveId))
                .sort((a, b) => dateVersionKgr(b) - dateVersionKgr(a));
            slot.configs = (payload.configs || []).filter(f => !estNomReglages(f.name)).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 1)
                .map(f => keepC.get(f.id) || { name: f.name, path: f.path || f.name, driveId: f.id, size: f.size, updated: f.updated, lazy: true, parsed: null, kind: 'kgr' });
            keepC.forEach(c => { if (!c.driveId && !slot.configs.length) slot.configs.push(c); });
            const keepCH = new Map((slot.configsHist || []).filter(c => c.driveId).map(c => [c.driveId, c]));
            slot.configsHist = (payload.configsHist || []).filter(f => !estNomReglages(f.name)).map(f => keepCH.get(f.id) || { name: f.name, path: f.path || f.name, driveId: f.id, updated: f.updated, parsed: null, kind: 'kgr' })
                .concat((slot.configsHist || []).filter(c => !c.driveId))
                .sort((a, b) => dateVersionKgr(b) - dateVersionKgr(a));
            KCM.sortFilesNewestFirst(slot.traces);
            KCM.sortFilesNewestFirst(slot.histories);
            slot.activeTraceIdx = 0;
            slot.histMerged = null; slot.histAnalysis = null;
            const ct = app.cache.tubes[id];
            slot.tubeSummary = (ct && ct.v === KCM.ANALYSIS_VERSION && ct.sig === tubeSignature(slot)) ? ct.summary : null;
            slot.summaryStale = slotHasFiles(slot) && !slot.tubeSummary;
        }
        renderFleetUI();
        selectMachine(app.activeMachineId);
        renderSettings();
        chargerToutesConfigs().then(() => { renderFleetUI(); renderVirtualTree(); }).catch(() => { });
    }
};

/** Activité en cours (lecture Drive, analyse) : visible seulement si elle dure. */
const busy = {
    depth: 0, minuterie: null,
    start(msg) {
        this.depth++;
        this.set(msg, null);
        clearTimeout(this.minuterie);
        this.minuterie = setTimeout(() => { if (this.depth) $('busy-box').hidden = false; }, 300);
    },
    set(msg, pct) {
        if (msg != null) $('busy-msg').textContent = msg;
        const bar = $('busy-bar');
        if (pct == null) bar.removeAttribute('value'); else bar.value = Math.max(2, Math.min(100, pct));
    },
    end() {
        this.depth = Math.max(0, this.depth - 1);
        if (!this.depth) { clearTimeout(this.minuterie); $('busy-box').hidden = true; }
    }
};

// =====================================================================
// 2. ÉTAT APPLICATIF
// =====================================================================
function createEmptyMachineSlot(id) {
    return { id, traces: [], histories: [], screens: [], configs: [], configsHist: [], reglages: [], reglagesHist: [], activeTraceIdx: 0, histView: -1,
        histMerged: null, histAnalysis: null, tubeSummary: null, summaryStale: false, folderUrl: null };
}
const app = {
    activeTab: 'diag', eventsSubMode: 'histories', activeMachineId: 'E01',
    forcedTargetMachineId: null, fleet: {},
    rows: [], meta: null, analysis: null, events: [], segments: [], findings: [],
    cursorIdx: 0, zoomStartPct: 0, zoomEndPct: 100,
    config: null, cache: { files: {}, tubes: {} },
    snMap: {}, catchTests: {}, extras: null, autoUpload: true, pending: [], analyzing: false,
    derniereLecture: null, erreurDrive: null, viewSeq: 0
};
MACHINE_IDS.forEach(id => { app.fleet[id] = createEmptyMachineSlot(id); });
const slotHasFiles = (m) => !!(m && (m.traces.length || m.histories.length || m.screens.length));
const curSlot = () => app.fleet[app.activeMachineId];

/** Signature des fichiers d'une machine (invalide le cache si un fichier est ajouté/modifié). */
function tubeSignature(slot) {
    const parts = [...slot.traces, ...slot.histories].filter(f => !f.demo).map(f => (f.driveId || ('local:' + f.name)) + ':' + (f.size || 0)).sort();
    const ct = (app.catchTests[slot.id] || []).length;
    if (ct) parts.push('catch:' + ct);
    const sg = KCM.seuilsSignature();
    if (sg && parts.length) parts.push('seuils:' + sg); // seuils du site modifiés : synthèses recalculées
    return parts.length ? hashStr(parts.join('|')) : '';
}

/** État du système en pied de menu : source des données, erreurs, date de lecture. */
function majEtatSysteme() {
    const el = $('etat-systeme');
    if (!el) return;
    el.classList.remove('attente', 'erreur');
    if (!GASBridge.isGasEnv()) {
        el.classList.add('attente');
        el.textContent = 'Mode local : fichiers lus sur cet appareil, rien n\'est enregistré';
    } else if (app.erreurDrive) {
        el.classList.add('erreur');
        el.textContent = (app.config && app.config.erreurAcces ? 'Accès refusé : ' : 'Google Drive injoignable : ') + app.erreurDrive;
    } else {
        const h = app.derniereLecture, c = app.config;
        el.textContent = 'Google Drive' + (c ? ' : ' + c.rootName : '') + (h ? ', relu à ' + h.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '') +
            (c ? '. ' + (c.user || 'Compte non communiqué') + ', ' + libelleRole() : '');
        if (c && c.ecriture === false) el.classList.add('attente');
    }
}

// ---------------------------------------------------------------------
// Plusieurs utilisateurs : rôle et droits (fournis par getAppConfig côté serveur)
// ---------------------------------------------------------------------
/** Peut-on déposer des fichiers et enregistrer (Drive, Sheet) ? Toujours vrai en mode local. */
function droitEcriture() {
    if (!GASBridge.isGasEnv()) return true;
    const c = app.config;
    return !!(c && !c.erreurAcces && c.ecriture !== false); // champ absent (Code.gs antérieur) : écriture permise
}
function estAdmin() { return !!(GASBridge.isGasEnv() && app.config && app.config.admin); }
function libelleRole() {
    const c = app.config;
    if (!c) return '';
    if (c.erreurAcces) return 'sans accès';
    return (c.admin ? 'administrateur' : c.ecriture !== false ? 'contributeur' : 'lecture seule');
}
/** Affiche ou masque ce qui dépend du rôle (data-admin-only, data-ecriture-only). */
function appliquerDroits() {
    const gas = GASBridge.isGasEnv();
    document.querySelectorAll('[data-admin-only]').forEach(el => { el.hidden = !estAdmin(); });
    document.querySelectorAll('[data-ecriture-only]').forEach(el => { el.hidden = gas && !droitEcriture(); });
    if (typeof majBoutonKcm === 'function') majBoutonKcm();
    const b = $('bandeau-acces');
    if (b) {
        const c = app.config;
        let msg = '';
        if (gas && c && c.erreurAcces) msg = c.erreurAcces;
        else if (gas && c && c.ecriture === false) msg = 'Lecture seule : vous consultez le parc partagé. Les fichiers importés sont analysés sur cet appareil sans être déposés dans Drive, et les CatchTests ne peuvent pas être enregistrés. Pour contribuer, demandez un partage du dossier du parc en Éditeur' + (c.admins && c.admins.length ? ' à ' + c.admins.join(', ') : '') + '.';
        b.hidden = !msg;
        b.className = 'bandeau ' + (c && c.erreurAcces ? 'nok' : 'res');
        $('bandeau-acces-texte').textContent = msg;
    }
}

// =====================================================================
// 3. DONNÉES DE DÉMONSTRATION (format KCM-III exact, 100 % synthétiques)
// =====================================================================
function generateDemoTrace() {
    const head = ['Date', 'Setpoint[kg/h]', 'Massflow[kg/h]', 'DriveCommand[%]', 'MDU1Load[%]', 'MDU1Status', 'NetWeight[kg]', 'AveFeedFactor[kg/h]',
        'AdaptGain[%]', 'PertValue[%]', 'AcfDisplVal[%]', 'PressureWeight[kg]', 'PERT', 'REFIL', 'GRAV', 'DENA', 'SALR',
        'SW: V1.1 Demo', 'SN: DEMO0000001', 'DEVICE_ID: 1', 'TRACE_VER: 1.1'];
    const lines = [head.join('\t')];
    const t0 = Date.UTC(2026, 0, 15, 6, 0, 0, 120);
    let nw = 26.0, ff = 316, gain = 100, seed = 7, phase = 'grav', phaseT = 0;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const N = 3 * 3600;
    const stops = [[2600, 40], [5600, 15], [8400, 95]];
    const pad = (n) => String(n).padStart(2, '0');
    for (let s = 0; s < N; s++) {
        const stopped = stops.some(([a, d]) => s >= a && s < a + d);
        // Recharge : seuil bas 10 kg -> choc PERT 2 s -> REFIL jusqu'à 28 kg -> stabilisation 8 s
        if (phase === 'grav' && nw < 10 && !stopped) { phase = 'pert'; phaseT = s; }
        if (phase === 'pert' && s - phaseT >= 2) { phase = 'refil'; phaseT = s; }
        if (phase === 'refil' && nw >= 28) { phase = 'settle'; phaseT = s; gain = 15; }
        if (phase === 'settle' && s - phaseT >= 8) { phase = 'grav'; }
        const sp = 110 + 8 * Math.sin(s / 900);
        const DENA = stopped ? 0 : 1;
        const PERT = phase === 'pert' ? 1 : 0, REFIL = phase === 'refil' ? 1 : 0;
        const GRAV = DENA && phase === 'grav' ? 1 : 0;
        if (!DENA) gain = 90; else if (GRAV) gain = Math.min(100, gain + 9);
        const drv = DENA ? (sp / ff) * 100 * (1 + rnd() * 0.01) : 0;
        const real = DENA ? drv / 100 * 320 : 0;
        const stick = (s > 7400 && s < 9600) ? 0.004 * Math.sign(Math.sin(s / 7)) : 0;
        if (REFIL) nw += 1.6; else if (DENA) nw -= real / 3600;
        const nwOut = nw + stick + rnd() * 0.0016;
        if (DENA && GRAV) ff += (320 - ff) * 0.003;
        const pv = PERT ? 230 + 60 * (rnd() + 0.5) : (REFIL ? 140 : (phase === 'settle' ? 60 : 12 + rnd() * 3));
        const mdu = DENA ? (REFIL ? '0247' : '0207') : (REFIL ? '0047' : '0007');
        const mf = DENA ? (GRAV ? real * (1 + rnd() * 0.004) : drv / 100 * ff) : 0;
        const d = new Date(t0 + s * 1000);
        if (s >= 6000 && s < 6240) continue; // saut temporel de 4 min (enregistreur coupé)
        const ts = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.120`;
        lines.push([ts, sp.toFixed(6), mf.toFixed(6), drv.toFixed(2), (DENA ? 18 + drv * 0.3 : 0).toFixed(6), mdu,
            nwOut.toFixed(6), ff.toFixed(6), gain.toFixed(6), pv.toFixed(6), '0.000000', '0.000000', PERT, REFIL, GRAV, DENA, 0].join('\t'));
    }
    return lines.join('\r\n');
}
function generateDemoHistory() {
    return [
        'HW:  DEMO-KCM3\tSN: DEMO0000001',
        '2026-01-15 05:58:02\t*-*-* KCM-III START UP (SW: V1.1 Demo) *-*-*',
        '2026-01-15 05:59:10\tCommandStatus\t512\tTARE\tby Local',
        '2026-01-15 05:59:12\tTareWeight\t6.402100\tkg\tby System',
        '2026-01-15 06:00:00\tCommandStatus\t16\tSTART & CLR ALARMS\tby DIO',
        '2026-01-15 06:00:00\tCommandStatus\t128\tCHANGE TO GRAV MODE\tby DIO',
        '2026-01-15 06:00:00\tStartedBy\t5\tStart Input\tby System',
        '2026-01-15 06:25:00\tPENDING ALARM\t53\tSCALE OVERRANGE',
        '2026-01-15 06:25:02\tRESET PENDING ALARM\t53\tSCALE OVERRANGE',
        '2026-01-15 06:43:20\tStoppedBy\t5\tStop Input\tby System',
        '2026-01-15 07:33:20\tStoppedBy\t7\tZero SP\tby System',
        '2026-01-15 08:00:00\tCommandStatus\t1024\tCALIB FF\tby Local',
        '2026-01-15 08:01:10\tCalibCorrLimit\t83.100000\t%\tby System',
        '2026-01-15 08:01:10\tInitialFeedFact\t319.200000\tkg/h\tby System',
        '2026-01-15 08:01:10\tCalibMatFed\t1.620000\tkg\tby System'
    ].join('\r\n');
}

// =====================================================================
// 4. CHARGEMENT / ANALYSE DES FICHIERS
// =====================================================================
function computeTraceSummary(item) {
    const an = KCM.analyzeTrace(item.rows, item.meta);
    item.summary = an.summary;
    item.derived = KCM.derive(an.summary);
    return an;
}
async function ensureTraceLoaded(item) {
    if (item.rows && item.rows.length) return true;
    if (!item.driveId) return false;
    const text = await GASBridge.fetchText(item.driveId);
    const p = KCM.parseTrace(text, item.name);
    if (p.error) throw new Error(`${item.name} : ${p.error}`);
    item.rows = p.rows; item.meta = p.meta; item.lazy = false; item.size = item.size || text.length;
    if (!item.summary || item.summary.v !== KCM.ANALYSIS_VERSION) computeTraceSummary(item);
    return true;
}
async function ensureHistoryLoaded(item) {
    if (item.parsed) return true;
    if (!item.driveId) return false;
    const text = await GASBridge.fetchText(item.driveId);
    item.parsed = KCM.parseHistory(text, item.name);
    item.lazy = false;
    return true;
}
/** Configuration Modbus (KGR_BuiltIn) de la machine, lue sur Drive à la demande. */
async function ensureKgrLoaded(slot) {
    const c = (slot.configs || [])[0];
    if (!c) return null;
    if (!c.parsed && c.driveId) {
        try { c.parsed = KCM.parseKgr(await GASBridge.fetchText(c.driveId), c.name); c.lazy = false; } catch (e) { c.erreur = e.message; }
    }
    return c.parsed || null;
}
/** Réglages du doseur (LWF_Settings.json) */
const estNomReglages = (n) => /settings[^\/]*\.json$/i.test(String(n || ''));
async function ensureReglagesLoaded(slot) {
    const c = (slot.reglages || [])[0];
    if (!c) return null;
    if (!c.parsed && c.driveId) {
        try { c.parsed = KCM.parseReglages(await GASBridge.fetchText(c.driveId), c.name); c.lazy = false; } catch (e) { c.erreur = e.message; }
    }
    return c.parsed || null;
}
/** Dernière mesure de l'horloge du KCM (prise à la collecte), ou null. */
function horlogeMachine(id) { const h = lireJson('ktron:horloges', {})[id]; return h && Number.isFinite(h.ts) ? h : null; }
async function historiqueReglages(slot) {
    const cur = await ensureReglagesLoaded(slot);
    const H = slot.reglagesHist || [];
    for (const v of H) if (!v.parsed && v.driveId) { try { v.parsed = KCM.parseReglages(await GASBridge.fetchText(v.driveId), v.name); } catch (e) { v.erreur = e.message; } }
    const out = [];
    let suivante = cur;
    for (const v of H) {
        out.push({ ts: dateVersionKgr(v), ancienne: v, diff: v.parsed && suivante ? KCM.compareReglages(v.parsed, suivante) : null });
        if (v.parsed) suivante = v.parsed;
    }
    return out;
}
/** Date de remplacement d'une version archivée (KGR_BuiltIn_vAAAAMMJJ-HHMMSS.txt), sinon date du fichier. */
function dateVersionKgr(c) {
    const m = String(c && c.name || '').match(/_v(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    return Number.isFinite(c && c.remplaceLe) ? c.remplaceLe : (Number.isFinite(c && c.updated) ? c.updated : 0);
}
/** Changements successifs de configuration : [{ts, diff, ancienne}] du plus récent au plus ancien. */
async function historiqueConfig(slot) {
    const cur = await ensureKgrLoaded(slot);
    const H = slot.configsHist || [];
    for (const v of H) if (!v.parsed && v.driveId) { try { v.parsed = KCM.parseKgr(await GASBridge.fetchText(v.driveId), v.name); } catch (e) { v.erreur = e.message; } }
    const out = [];
    let suivante = cur;
    for (const v of H) {
        out.push({ ts: dateVersionKgr(v), ancienne: v, diff: v.parsed && suivante ? KCM.compareKgr(v.parsed, suivante) : null });
        if (v.parsed) suivante = v.parsed;
    }
    return out;
}
async function ouvrirConfig(id) {
    const slot = app.fleet[id || app.activeMachineId];
    $('t-config').textContent = `Réglages et configuration ${slot.id}`;
    $('config-corps').innerHTML = '<p class="attenue">Lecture…</p>';
    ouvrirTiroir('config-modal');
    const K = await ensureKgrLoaded(slot);
    const histo = await historiqueConfig(slot);
    const c = (slot.configs || [])[0];
    const kv = K ? `<table class="tableau"><tbody>
        <tr><th scope="row">Fichier</th><td class="mono">${esc(c.name)}${c.driveId ? '' : ' (local)'}</td></tr>
        <tr><th scope="row">Adresse IP / masque / passerelle</th><td class="mono">${K.mbtcp ? esc(`${K.mbtcp.ip} / ${K.mbtcp.masque} / ${K.mbtcp.passerelle}`) : '-'}</td></tr>
        <tr><th scope="row">Liaison série</th><td class="mono">${esc(K.serie || '-')}</td></tr>
        <tr><th scope="row">N° de nœud / REGMAX</th><td class="mono">${esc(String(K.noeud == null ? '-' : K.noeud))} / ${esc(String(K.regmax == null ? '-' : K.regmax))}</td></tr>
        <tr><th scope="row">Registres</th><td>${K.registres.length}</td></tr></tbody></table>`
        : '<p class="vide">Pas encore de fichier KGR_BuiltIn pour cette machine : il est récupéré à chaque collecte depuis le KCM.</p>';
    const h = histo.length ? histo.map(x => `<details ${x === histo[0] ? 'open' : ''}><summary><b>${esc(KCM.fmtTs(x.ts - new Date(x.ts).getTimezoneOffset() * 60000).slice(0, 16))}</b> : ${x.diff ? (x.diff.length ? etat('res', nb(x.diff.length, 'modification')) : etat('ok', 'contenu identique')) : etat('cours', 'version illisible')}</summary>
        ${x.diff && x.diff.length ? `<table class="tableau empilable"><thead><tr><th scope="col">Paramètre ou registre</th><th scope="col">Avant</th><th scope="col">Après</th></tr></thead><tbody>${x.diff.slice(0, 200).map(d => `<tr><td data-l="Paramètre">${esc(d.libelle)}</td><td data-l="Avant" class="mono">${esc(d.a == null ? '-' : String(d.a))}</td><td data-l="Après" class="mono">${esc(d.b == null ? '-' : String(d.b))}</td></tr>`).join('')}</tbody></table>` : ''}
        ${x.ancienne.driveId ? `<p class="attenue">Ancienne version : <a href="https://drive.google.com/file/d/${encodeURIComponent(x.ancienne.driveId)}/view" target="_blank" rel="noopener">${esc(x.ancienne.name)}</a></p>` : ''}</details>`).join('')
        : '<p class="attenue">Aucune modification enregistrée depuis la première collecte.</p>';
    const RG = await ensureReglagesLoaded(slot), histoR = await historiqueReglages(slot), cr = (slot.reglages || [])[0];
    const horl = horlogeMachine(slot.id);
    const tonCtl = { warn: 'res', info: 'cours', ok: 'ok' };
    const reg = `<h3>Réglages du doseur (LWF_Settings)</h3>` + (RG ? `<p class="attenue">Fichier <span class="mono">${esc(cr.name)}</span>${cr.driveId ? '' : ' (local)'}, ${nb(RG.n, 'paramètre')}.</p>` +
        (() => { const C = KCM.controlesReglages(RG, slot.tubeSummary); return C.length ? `<ul class="liste-resultats">${C.map(c => `<li>${etat(tonCtl[c.sev] || 'cours', c.sev === 'warn' ? 'À vérifier' : c.sev === 'ok' ? 'Conforme' : 'Info')} <b>${esc(c.titre)}</b><br><span class="attenue">${esc(c.detail)}</span></li>`).join('')}</ul>` : ''; })() +
        KCM.reglagesPrincipaux(RG).map(g => `<details><summary><b>${esc(g.groupe)}</b> (${g.lignes.length})</summary><table class="tableau"><tbody>${g.lignes.map(l => `<tr><th scope="row">${esc(l[0])} <span class="attenue mono">${esc(l[2])}</span></th><td class="mono">${esc(l[1])}</td></tr>`).join('')}</tbody></table></details>`).join('') +
        `<h4>Modifications des réglages</h4>` + (histoR.length ? histoR.map(x => `<details ${x === histoR[0] ? 'open' : ''}><summary><b>${esc(KCM.fmtTs(x.ts - new Date(x.ts).getTimezoneOffset() * 60000).slice(0, 16))}</b> : ${x.diff ? (x.diff.length ? etat('res', nb(x.diff.length, 'modification')) : etat('ok', 'contenu identique')) : etat('cours', 'version illisible')}</summary>
        ${x.diff && x.diff.length ? `<table class="tableau empilable"><thead><tr><th scope="col">Réglage</th><th scope="col">Avant</th><th scope="col">Après</th></tr></thead><tbody>${x.diff.slice(0, 200).map(d => `<tr${d.important ? ' class="important"' : ''}><td data-l="Réglage">${d.important ? '<b>' + esc(d.libelle) + '</b>' : esc(d.libelle)}</td><td data-l="Avant" class="mono">${esc(String(d.a))}</td><td data-l="Après" class="mono">${esc(String(d.b))}</td></tr>`).join('')}</tbody></table>` : ''}
        ${x.ancienne.driveId ? `<p class="attenue">Ancienne version : <a href="https://drive.google.com/file/d/${encodeURIComponent(x.ancienne.driveId)}/view" target="_blank" rel="noopener">${esc(x.ancienne.name)}</a></p>` : ''}</details>`).join('') : '<p class="attenue">Aucune modification enregistrée depuis la première collecte.</p>')
        : '<p class="vide">Pas encore de fichier LWF_Settings.json pour cette machine : il est récupéré à chaque collecte depuis le KCM.</p>');
    const hz = horl ? `<h3>Horloge du KCM</h3><p>${etat(horl.verdict === 'ok' ? 'ok' : 'res', horl.verdict === 'ok' ? 'À l\'heure' : 'Décalée')} ${esc(horl.texte)} <span class="attenue">(mesure du ${esc(new Date(horl.ts).toLocaleString('fr-FR').slice(0, 16))})</span></p>` : '';
    $('config-corps').innerHTML = reg + hz + `<h3>Configuration Modbus (KGR_BuiltIn)</h3>` + kv + `<h4>Modifications de la configuration Modbus</h4>` + h +
        `<div class="rang"><button class="btn" type="button" onclick="fermerTiroir('config-modal'); ouvrirComparaison('${slot.id}')">Comparer avec une autre machine</button></div>`;
}
async function chargerToutesConfigs() {
    for (const id of MACHINE_IDS) {
        const sl = app.fleet[id];
        if (sl.configs && sl.configs[0] && !sl.configs[0].parsed && sl.configs[0].driveId) await ensureKgrLoaded(sl);
        if (sl.reglages && sl.reglages[0] && !sl.reglages[0].parsed && sl.reglages[0].driveId) await ensureReglagesLoaded(sl);
    }
}
/** Libère la mémoire d'une trace issue de Drive (rechargeable à la demande). */
function releaseRows(item) {
    if (item.driveId && item.summary) { item.rows = null; item.lazy = true; }
}
/** Charge et fusionne tous les History d'une machine (petits fichiers). */
async function loadTubeHistories(slot) {
    const lazy = slot.histories.filter(h => !h.parsed && h.driveId);
    for (let i = 0; i < lazy.length; i++) {
        busy.set(`${slot.id} : lecture de ${lazy[i].name}`, ((i + 1) / lazy.length) * 100);
        try { await ensureHistoryLoaded(lazy[i]); } catch (e) { showToast(`Lecture de ${lazy[i].name} impossible : ${e.message}`, true); }
    }
    const parsed = slot.histories.filter(h => h.parsed).map(h => h.parsed);
    slot.histMerged = KCM.mergeHistories(parsed);
    slot.histAnalysis = parsed.length ? KCM.analyzeHistory(slot.histMerged) : null;
}
/** Recalcule la synthèse machine à partir de ce qui est disponible en mémoire ou en cache. */
function refreshTubeSummary(slot) {
    const sums = slot.traces.map(t => t.summary).filter(Boolean);
    const histReady = slot.histories.length === 0 || slot.histories.every(h => h.parsed);
    if (!sums.length && !slot.histAnalysis) return;
    slot.summaryStale = (slot.traces.length && sums.length < slot.traces.length) || !histReady;
    slot.tubeSummary = KCM.summarizeTube(slot.id, sums, slot.histAnalysis, app.catchTests[slot.id] || []);
}

/** Tiroir : réglages KCM qui s'écartent de la valeur commune du parc. */
async function ouvrirEcartsReglages() {
    busy.start('Lecture des réglages des machines…');
    try { await chargerConfigsParc(); } finally { busy.end(); }
    const er = KCM.ecartsReglagesParc(reglagesParc());
    const der = Object.keys(er.parMachine).sort((a, b) => er.parMachine[b].length - er.parMachine[a].length);
    $('ecarts-reglages-corps').innerHTML = er.n < 3
        ? `<p class="vide">${er.n} machine(s) avec LWF_Settings.json : il en faut au moins 3 pour dégager une valeur commune. Le fichier est récupéré à chaque collecte depuis le KCM.</p>`
        : `<p class="attenue">${er.n} machines comparées, ${nb(er.compares, 'paramètre', 'paramètres')} : ${er.standards} ont une valeur commune au parc, ${er.specifiques} sont propres à chaque doseur (tare, span, IFF…) et ne sont pas jugés.</p>
        ${der.length ? `<h3>Par machine</h3><table class="tableau"><thead><tr><th>Machine</th><th>Écarts</th><th>Réglages différents (machine / parc)</th></tr></thead><tbody>${der.map(id => { const L = er.parMachine[id]; return `<tr><td data-l="Machine"><button class="lien mono" type="button" onclick="fermerTiroir('ecarts-reglages-modal'); ouvrirConfig('${id}')">${id}</button></td><td data-l="Écarts" class="num">${L.length}${L.some(x => x.important) ? ` <span class="attenue">(${nb(L.filter(x => x.important).length, 'important', 'importants')})</span>` : ''}</td><td data-l="Réglages">${L.map(x => `${x.important ? '<b>' : ''}${esc(x.libelle)}${x.important ? '</b>' : ''} : ${esc(String(x.valeur))} / ${esc(String(x.majorite))}`).join(' ; ')}</td></tr>`; }).join('')}</tbody></table>
        <h3>Par réglage</h3><table class="tableau"><thead><tr><th>Réglage</th><th>Valeur du parc</th><th>Machines différentes</th></tr></thead><tbody>${er.ecarts.map(e => `<tr><td data-l="Réglage">${e.important ? '<b>' : ''}${esc(e.libelle)}${e.important ? '</b>' : ''}<br><small class="attenue">${esc(e.groupe)}</small></td><td data-l="Parc">${esc(String(e.majorite))}${e.unite ? ' ' + esc(e.unite) : ''} <small class="attenue">(${e.nMaj} sur ${e.n})</small></td><td data-l="Machines">${e.machines.map(m => `${m.id} : ${esc(String(m.valeur))}`).join(', ')}</td></tr>`).join('')}</tbody></table>`
        : '<p class="vide">Toutes les machines ont les mêmes réglages communs.</p>'}`;
    ouvrirTiroir('ecarts-reglages-modal');
}

// =====================================================================
// Seuils du site
// =====================================================================
function peutModifierSeuils() { return GASBridge.isGasEnv() ? estAdmin() : true; }
function ouvrirSeuils() {
    const D = KCM.seuilsDefaut(), A = KCM.seuilsActuels(), ok = peutModifierSeuils();
    $('seuils-info').textContent = (GASBridge.isGasEnv() ? 'Seuils communs à tous les utilisateurs de l\'app. ' + (ok ? '' : 'Modification réservée aux administrateurs. ') : 'Mode local : seuils gardés sur cet appareil. ')
        + 'Ils décident des états À surveiller et Critique ; la valeur par défaut est rappelée à droite.';
    const groupes = [...new Set(KCM.SEUILS_SITE.map(d => d.groupe))];
    $('seuils-form').innerHTML = groupes.map(g => `<fieldset><legend>${esc(g)}</legend>${KCM.SEUILS_SITE.filter(d => d.groupe === g).map(d => `
        <label class="champ">${esc(d.libelle)}${d.unite ? ` (${esc(d.unite)})` : ''}
          <span class="rang"><input type="number" name="${d.cle}" step="any" min="${d.min}" max="${d.max}" value="${A[d.cle]}" ${ok ? '' : 'disabled'} inputmode="decimal">
          <small class="attenue">défaut ${esc(String(D[d.cle]))}${A[d.cle] !== D[d.cle] ? ' · modifié' : ''}</small></span></label>`).join('')}</fieldset>`).join('')
        + (ok ? `<div class="rang"><button class="btn prim" type="submit">Enregistrer et recalculer</button><button class="btn" type="button" onclick="enregistrerSeuils(true)">Revenir aux valeurs par défaut</button></div>` : '');
    ouvrirTiroir('seuils-modal');
}
async function enregistrerSeuils(defaut) {
    const D = KCM.seuilsDefaut(), o = {};
    if (!defaut) $('seuils-form').querySelectorAll('input[name]').forEach(i => { const v = Number(String(i.value).replace(',', '.')); if (Number.isFinite(v) && v !== D[i.name]) o[i.name] = v; });
    const retenus = KCM.appliquerSeuils(o);
    const refuses = Object.keys(o).filter(k => !(k in retenus));
    try {
        if (GASBridge.isGasEnv()) { await GASBridge.call('saveSeuils', retenus); if (app.config) app.config.seuils = retenus; }
        else stock.ecrire('ktron:seuils', JSON.stringify(retenus));
    } catch (e) { showToast('Enregistrement des seuils impossible : ' + e.message, true); return; }
    MACHINE_IDS.forEach(id => { const sl = app.fleet[id]; if (slotHasFiles(sl)) refreshTubeSummary(sl); });
    renderFleetUI();
    if (curSlot().tubeSummary) await selectMachine(app.activeMachineId);
    fermerTiroir('seuils-modal');
    showToast(`Seuils ${defaut ? 'remis par défaut' : 'enregistrés'} : états et scores recalculés.${refuses.length ? ` Valeurs hors bornes ignorées : ${refuses.join(', ')}.` : ''}`, refuses.length > 0);
}

/** Analyse du parc : machines dont les fichiers ont changé (ou toutes si force). */
async function analyzeFleet(force) {
    if (app.analyzing) return;
    app.analyzing = true;
    const btn = $('btn-analyze-fleet');
    if (btn) btn.disabled = true;
    busy.start('Analyse du parc…');
    const ids = MACHINE_IDS.filter(id => slotHasFiles(app.fleet[id]));
    let done = 0, errors = 0;
    try {
        for (const id of ids) {
            const slot = app.fleet[id];
            const sig = tubeSignature(slot);
            const ct = app.cache.tubes[id];
            if (!force && slot.tubeSummary && !slot.summaryStale && ct && ct.sig === sig && ct.v === KCM.ANALYSIS_VERSION) { done++; continue; }
            busy.set(`${id} : lecture des History`, (done / ids.length) * 100);
            await loadTubeHistories(slot);
            const toCache = [];
            for (let k = 0; k < slot.traces.length; k++) {
                const t = slot.traces[k];
                busy.set(`${id} : trace ${k + 1} sur ${slot.traces.length} (${t.name})`, ((done + (k + 1) / (slot.traces.length + 1)) / ids.length) * 100);
                const cf = t.driveId ? app.cache.files[t.driveId] : null;
                if (!force && t.summary && t.summary.v === KCM.ANALYSIS_VERSION) continue;
                if (!force && cf && cf.v === KCM.ANALYSIS_VERSION) { t.summary = cf.summary; continue; }
                try {
                    const wasLoaded = !!(t.rows && t.rows.length);
                    await ensureTraceLoaded(t);
                    if (force || !t.summary || t.summary.v !== KCM.ANALYSIS_VERSION) computeTraceSummary(t);
                    if (t.driveId) toCache.push({ fileId: t.driveId, tube: id, name: t.name, kind: 'trace', v: KCM.ANALYSIS_VERSION, summary: t.summary, derived: KCM.derive(t.summary) });
                    const isActive = id === app.activeMachineId && k === slot.activeTraceIdx;
                    if (!wasLoaded && !isActive) releaseRows(t);
                } catch (e) { errors++; showToast(`${id}, ${t.name} : ${e.message}`, true); }
                await sleep(0);
            }
            refreshTubeSummary(slot);
            if (GASBridge.isGasEnv()) {
                try {
                    if (toCache.length) await GASBridge.call('saveFileSummaries', toCache);
                    toCache.forEach(c => { app.cache.files[c.fileId] = { v: c.v, summary: c.summary }; });
                    if (slot.tubeSummary && !slot.summaryStale) {
                        await GASBridge.call('saveTubeSummary', id, sig, KCM.ANALYSIS_VERSION, slot.tubeSummary);
                        app.cache.tubes[id] = { sig, v: KCM.ANALYSIS_VERSION, summary: slot.tubeSummary };
                    }
                } catch (e) { showToast('Synthèse non enregistrée dans la Google Sheet : ' + e.message, true); }
            }
            done++;
            renderFleetUI();
        }
        chargerConfigsParc().then(renderFleetUI).catch(() => {}); // écarts de réglages du parc sur le synoptique
        showToast(`Analyse terminée : ${nb(ids.length, 'machine')}${errors ? `, ${nb(errors, 'erreur', 'erreurs', 'aucune erreur')}` : ''}.`, errors > 0);
    } finally {
        app.analyzing = false;
        if (btn) btn.disabled = false;
        busy.end();
        renderFleetUI();
        if (curSlot().histAnalysis) refreshActiveDiagnostics();
    }
}

// =====================================================================
// 5. DIAGNOSTIC DE LA MACHINE ACTIVE
// =====================================================================
function mesure(id, valeurHtml, idSub, etatCls, libelleEtat, complement) {
    $(id).innerHTML = valeurHtml;
    $(idSub).innerHTML = (etatCls ? etat(etatCls, libelleEtat) + ' ' : '') + esc(complement || '');
}

function refreshActiveDiagnostics() {
    const slot = curSlot();
    const H = slot.histAnalysis;
    const an = app.analysis;
    const S = an ? an.summary : null;
    const D = S ? KCM.derive(S) : null;
    app.events = an ? an.events : [];
    app.segments = an ? an.segments : [];
    // Suivi dans le temps : toutes les traces de la machine (chargées ou en cache) + History + CatchTests
    app.extras = KCM.tubeExtras(slot.traces.map(t => t.summary).filter(Boolean), H, app.catchTests[slot.id] || []);
    app.findings = KCM.buildFindings(S, H, an ? an.refs : {}, app.extras);

    if (S) {
        mesure('kpi-grav-pct', fx(D.gravPct, 1) + unite('%'), 'kpi-grav-sub',
            D.gravPct == null ? null : D.gravPct >= TH.GRAV_WARN_PCT ? 'ok' : D.gravPct >= TH.GRAV_CRIT_PCT ? 'res' : 'nok',
            D.gravPct >= TH.GRAV_WARN_PCT ? 'Conforme' : D.gravPct >= TH.GRAV_CRIT_PCT ? 'À surveiller' : 'Critique',
            `${KCM.fmtDuration(S.gravSec)} sur ${KCM.fmtDuration(S.runSec)} de marche`);
        mesure('kpi-dep-err', sgn(D.depErrPct, 2) + (D.depErrPct == null ? '' : unite('%')), 'kpi-dep-sub',
            D.depErrPct == null ? null : Math.abs(D.depErrPct) <= TH.MASS_ERR_OK_PCT ? 'ok' : Math.abs(D.depErrPct) <= TH.MASS_ERR_CRIT_PCT ? 'res' : 'nok',
            D.depErrPct == null ? '' : Math.abs(D.depErrPct) <= TH.MASS_ERR_OK_PCT ? 'Conforme' : 'Hors tolérance',
            S.segCount ? `${fx(S.intKg, 2)} contre ${fx(S.lostKg, 2)} kg sur ${nb(S.segCount, 'segment')}` : 'aucun segment pur ≥ 45 s');
        mesure('kpi-r2-val', fx(D.r2Min, 4), 'kpi-r2-sub',
            D.r2Min == null ? null : D.r2Min >= TH.R2_WARN ? 'ok' : D.r2Min >= TH.R2_MIN ? 'res' : 'nok', D.r2Min == null ? '' : D.r2Min >= TH.R2_WARN ? 'Conforme' : D.r2Min >= TH.R2_MIN ? 'À surveiller' : 'Frottement probable',
            D.r2Min == null ? 'pas de segment exploitable' : `conforme ≥ ${NB_FR(TH.R2_WARN, 3)}, critique < ${NB_FR(TH.R2_MIN, 3)}`);
        mesure('kpi-drv-avg', fx(D.avgDrv, 1) + (D.avgDrv == null ? '' : unite('%')), 'kpi-drv-sub',
            D.avgDrv == null ? null : (D.avgDrv >= 20 && D.avgDrv <= 80) ? 'ok' : 'res', (D.avgDrv >= 20 && D.avgDrv <= 80) ? 'Dans la plage' : 'Hors plage',
            S.drvCnt ? `de ${fx(S.drvMin, 1)} à ${fx(S.drvMax, 1)} %, optimum 20 à 80 %` : 'optimum 20 à 80 %');
        mesure('kpi-stops', NB_FR(S.stops, 0), 'kpi-stops-sub',
            S.microStops >= 3 || S.ffDropCount ? 'res' : 'ok', S.microStops >= 3 || S.ffDropCount ? 'À surveiller' : 'Conforme',
            `${nb(S.microStops, 'micro-arrêt')}, ${nb(S.ffDropCount, 'chute FF', 'chutes FF', 'aucune chute FF')}`);
        mesure('kpi-pert-refil', `${NB_FR(S.pert200, 0)} / ${NB_FR(S.refils, 0)}`, 'kpi-pert-sub',
            S.pert200 ? 'res' : 'ok', S.pert200 ? 'Surcharges' : 'Conforme', `PertValue max ${fx(S.maxPert, 0)} %`);
    } else {
        ['kpi-grav-pct', 'kpi-dep-err', 'kpi-r2-val', 'kpi-drv-avg', 'kpi-stops', 'kpi-pert-refil'].forEach(k => { $(k).textContent = '-'; });
        ['kpi-grav-sub', 'kpi-dep-sub', 'kpi-r2-sub', 'kpi-drv-sub', 'kpi-stops-sub', 'kpi-pert-sub'].forEach(k => { $(k).textContent = 'pas de trace'; });
    }

    // Débit ligne déduit du taux de dosage
    const recipePct = Math.min(99, Math.max(0.1, parseFloat(String($('input-recipe-pct').value).replace(',', '.')) || 5.0));
    const modeSel = $('input-recipe-mode');
    if (modeSel && !modeSel.dataset.init) { modeSel.dataset.init = '1'; modeSel.value = stock.lire('ktron:modeTaux') === 'absolu' ? 'absolu' : 'recette'; }
    const modeTaux = modeSel ? modeSel.value : 'recette';
    const L0 = KCM.debitsLigne(1, recipePct, modeTaux);
    $('calc-line-coef').textContent = L0 ? `${NB_FR(L0.coefConsigne * 100, 2)} kg/h d'arôme (taux absolu ${NB_FR(L0.tauxAbsoluPct, 2)} %)` : '-';
    $('calc-line-note').textContent = !L0 ? '' : modeTaux === 'recette'
        ? `Taux recette ${NB_FR(recipePct, 1)} % : ${NB_FR(recipePct, 1)} kg d'arôme pour ${NB_FR(100 - recipePct, 1)} kg de produit. Si le KCM reçoit le poids de produit passant en consigne analogique, son rapport doit être de ${NB_FR(L0.tauxAbsoluPct, 2)} % (et non ${NB_FR(recipePct, 1)} %).`
        : `Taux absolu ${NB_FR(recipePct, 1)} % : ${NB_FR(recipePct, 1)} kg d'arôme pour 100 kg de produit, soit ${NB_FR(L0.tauxRecettePct, 2)} % en taux recette.`;
    if (S && S.spCnt > 0) {
        const moy = KCM.debitsLigne(S.spSum / S.spCnt, recipePct, modeTaux), mi = KCM.debitsLigne(S.spMin, recipePct, modeTaux), ma = KCM.debitsLigne(S.spMax, recipePct, modeTaux);
        $('calc-line-avg').textContent = `${NB_FR(moy.produit, 0)} kg/h`;
        $('calc-line-minmax').textContent = `${NB_FR(mi.produit, 0)} à ${NB_FR(ma.produit, 0)} kg/h`;
        $('calc-line-total').textContent = `${NB_FR(moy.total, 0)} kg/h`;
    } else { $('calc-line-avg').textContent = '-'; $('calc-line-minmax').textContent = '-'; $('calc-line-total').textContent = '-'; }

    const aTraiter = app.findings.filter(f => f.sev !== 'ok').length;
    $('badge-anom-count').textContent = aTraiter;
    $('findings-count').textContent = nb(aTraiter, 'constat à traiter', 'constats à traiter', 'aucun constat à traiter');
    $('sub-trace-evt-count').textContent = app.events.length;
    renderExpertFindings();
    renderDetectors();
    renderDepesageTable();
    renderStopWindows();
    renderCalibAndTares();
    renderSuivi();
    renderPlan();
    renderRemplissages();
    renderEventsTable();
    drawAllCharts();
}

function renderExpertFindings() {
    const box = $('expert-findings-grid');
    if (!box) return;
    if (!app.rows.length && !curSlot().histAnalysis) {
        const id = app.activeMachineId;
        box.innerHTML = `<p class="vide">Aucun fichier pour ${id}. Importez un export <span class="mono">Trace_…_LWF.txt</span> ou <span class="mono">History_….txt</span>${GASBridge.isGasEnv() ? ' : il sera rangé dans le dossier Drive de la machine' : ''}. <button class="btn petit" type="button" onclick="promptImportForMachine('${id}')">Importer pour ${id}</button>${lienKcm(id) ? ` <button class="btn petit" type="button" onclick="collecterDepuisKcm('${id}')">Collecter depuis le KCM</button>` : ''}</p>`;
        return;
    }
    box.innerHTML = app.findings.map(f => {
        const [cls, lib] = SEV[f.sev] || SEV.info;
        return `<article class="constat rub ${cls}">
            <span class="code" title="Détecteur">${esc(f.det)}</span>
            <div>
                <h3>${esc(f.title)}</h3>
                <p>${esc(f.desc)}</p>
                <p class="action">Action : ${esc(f.action)}${f.metro ? ' (contrôle métrologique)' : ''}</p>
            </div>
            <div class="cote">${etat(cls, lib)}${f.targetIdx != null && app.rows.length ? `<button class="btn petit discret" type="button" onclick="zoomAroundIndex(${f.targetIdx})">Voir sur la courbe</button>` : ''}</div>
        </article>`;
    }).join('');
}

/** Tableau des 5 détecteurs balance (onglet Métrologie). */
function renderDetectors() {
    const tb = $('detectors-grid');
    if (!tb) return;
    const an = app.analysis, S = an ? an.summary : null, H = curSlot().histAnalysis, D = S ? KCM.derive(S) : {};
    const st = (det) => {
        const fs = app.findings.filter(f => f.det === det);
        if (!S && !H) return etat('cours', 'Sans données');
        return fs.some(f => f.sev === 'crit') ? etat('nok', 'Critique') : fs.some(f => f.sev === 'warn') ? etat('res', 'À surveiller') : etat('ok', 'Conforme');
    };
    const ligne = (det, nom, mesureTxt, seuil, complement) => `<tr>
        <td data-l="Détecteur"><span class="mono">${det}</span> ${esc(nom)}</td>
        <td data-l="Mesure" class="mono">${mesureTxt}</td>
        <td data-l="Seuil">${esc(seuil)}</td>
        <td data-l="Complément">${complement}</td>
        <td data-l="État">${st(det)}</td></tr>`;
    tb.innerHTML = [
        ligne('D1', 'Point dur, frottement (§ 6.4.5)', `R² min ${fx(D.r2Min, 4)}`, `R² ≥ ${NB_FR(TH.R2_WARN, 3)} (critique < ${NB_FR(TH.R2_MIN, 3)}) ; CalibCorr ≥ ${TH.CALIB_CORR_MIN} %`,
            `${S ? nb(S.segCount, 'segment pur', 'segments purs') : 'pas de trace'} ; CalibCorr ${H && H.calibCorrLast != null ? fx(H.calibCorrLast, 1, ' %') : 'inconnu'}`),
        ligne('D2', 'Bruit et dérive à l\'arrêt', `σ ${fx(D.noiseMaxG, 1, ' g')} ; ${fx(D.driftMaxGmin, 1, ' g/min')}`, `σ ≤ ${TH.NOISE_G} g ; dérive ≤ ${TH.DRIFT_G_MIN} g/min`,
            (S ? nb(S.stopWinCount, 'fenêtre d\'arrêt analysée', 'fenêtres d\'arrêt analysées', 'aucune fenêtre d\'arrêt ≥ 10 s') : 'pas de trace') +
            (app.extras && app.extras.evol.sigma ? ` ; σ ${fx(app.extras.evol.sigma.debut, 1)} puis ${fx(app.extras.evol.sigma.fin, 1)} g sur ${fx(app.extras.evol.spanDays, 0)} j` : '')),
        ligne('D3', 'Justesse SPAN et FeedFactor', `AveFF ${fx(D.ffMean, 1, ' kg/h')}`, `écart à l'IFF ≤ ${TH.FF_DEV_PCT} %`,
            (H ? `IFF ${H.iffLast ? fx(H.iffLast, 1, ' kg/h') : 'inconnu'} ; ${nb(KCM.alarmOcc(H, 52), 'alarme 52', 'alarmes 52', 'aucune alarme 52')} ; ${nb(H.calibs.filter(c => c.iffZero).length, 'IFF nul', 'IFF nuls')}` : 'pas de History') +
            (app.extras && app.extras.catches ? ` ; dernier CatchTest ${sgn(app.extras.catches.last.errPct, 2, ' %')}` : ' ; aucun CatchTest')),
        ligne('D4', 'Tare et sous-charge (§ 6.4.4)', `tare ${H && H.tareLast != null ? fx(H.tareLast, 3, ' kg') : '-'}`, `saut < ${NB_FR(TH.TARE_JUMP_KG, 1)} kg ; dérive < ${NB_FR(TH.TARE_DRIFT_KG_30D, 2)} kg/30 j`,
            `${H ? nb(KCM.alarmOcc(H, 54), 'alarme 54', 'alarmes 54', 'aucune alarme 54') : 'pas de History'} ; ${S ? nb(S.nwNegEpisodes, 'poids négatif', 'poids négatifs', 'aucun poids négatif') : ''}` +
            (app.extras && app.extras.zero.last ? ` ; après vidange ${fx(app.extras.zero.last.residuKg, 3, ' kg')}` : '')),
        ligne('D5', 'Fatigue, surcharges', `${S ? nb(S.pert200, 'pic', 'pics', 'aucun pic') : '-'} > ${TH.PERT_PEAK} %`, 'classement préventif',
            `${H ? nb(KCM.alarmOcc(H, 53), 'alarme 53', 'alarmes 53', 'aucune alarme 53') : 'pas de History'} ; PertValue max ${S ? fx(S.maxPert, 0, ' %') : '-'}`),
        ligneProduction(S, H)
    ].join('');
}

/** Ligne C1 : ce qui a été analysé (production ± abords) et ce qui a été écarté (machine arrêtée, manutention). */
function ligneProduction(S, H) {
    const hors = H && H.alarmsHors ? Object.entries(H.alarmsHors).map(([c, n]) => `${n}× ${c}`).join(', ') : '';
    const etatC1 = !S ? (hors ? etat('ok', 'Isolé') : etat('cours', 'Sans données')) : S.prodMarches > 0 ? etat('ok', 'Isolé') : etat('res', 'Pas de production');
    const compl = S ? [S.horsEssais ? nb(S.horsEssais, 'essai de vis', 'essais de vis') : '', S.horsPert200 ? nb(S.horsPert200, 'choc', 'chocs') : '',
        S.horsNwNeg ? nb(S.horsNwNeg, 'poids négatif', 'poids négatifs') : '', S.horsRefils ? nb(S.horsRefils, 'demande de remplissage', 'demandes de remplissage') : ''].filter(Boolean).join(', ') : '';
    const calmes = S && S.stopWinsCalmesHors ? ` ; ${nb(S.stopWinsCalmesHors, 'arrêt calme gardé', 'arrêts calmes gardés')} pour D2` : '';
    return `<tr>
        <td data-l="Détecteur"><span class="mono">C1</span> Production analysée, hors production écarté</td>
        <td data-l="Mesure" class="mono">${S ? `${KCM.fmtDuration(S.runSec)} de marche ; ${KCM.fmtDuration(S.horsSec || 0)} écartés` : '-'}</td>
        <td data-l="Seuil">${esc(`vis en marche ≥ ${TH.PROD_MARCHE_MIN_SEC} s (ou cycles répétés), ± ${Math.round(TH.PROD_MARGE_SEC / 60)} min`)}</td>
        <td data-l="Complément">${esc((S ? `${nb(S.prodMarches || 0, 'marche de production', 'marches de production', 'aucune marche de production')}${compl ? ' ; écartés : ' + compl : ''}${calmes}` : 'pas de trace') + (hors ? ` ; alarmes History écartées : ${hors}` : ''))}</td>
        <td data-l="État">${etatC1}</td></tr>`;
}

function renderDepesageTable() {
    const tbody = $('depesage-segments-tbody');
    if (!tbody) return;
    if (!app.segments.length) { tbody.innerHTML = `<tr><td colspan="11"><p class="vide">Aucun segment gravimétrique pur d'au moins ${TH.SEG_MIN_SEC} s dans la trace active.</p></td></tr>`; return; }
    tbody.innerHTML = app.segments.map(s => {
        const okErr = Math.abs(s.errPct) <= TH.MASS_ERR_OK_PCT, okR2 = s.r2 >= TH.R2_MIN;
        return `<tr>
            <td data-l="N°" class="mono">${s.num}</td>
            <td data-l="Plage" class="mono">${s.tStart} à ${s.tEnd}</td>
            <td data-l="Durée" class="num">${Math.round(s.durSec)}${unite('s')}</td>
            <td data-l="Poids" class="num">${fx(s.wStart, 3)} → ${fx(s.wEnd, 3)}${unite('kg')}</td>
            <td data-l="−Δ poids" class="num">${fx(s.lostRealKg, 3)}${unite('kg')}</td>
            <td data-l="Masse KCM" class="num">${fx(s.intMfKg, 3)}${unite('kg')}</td>
            <td data-l="Écart" class="num">${sgn(s.errPct, 2)}${unite('%')}</td>
            <td data-l="R²" class="num">${fx(s.r2, 4)}</td>
            <td data-l="FF moyen" class="num">${fx(s.ffAvg, 1)}${unite('kg/h')}</td>
            <td data-l="État">${okErr && okR2 ? etat('ok', 'Conforme') : !okR2 ? etat('nok', 'Non linéaire') : etat('res', 'Écart de masse')}</td>
            <td class="action"><button class="btn petit discret" type="button" onclick="zoomSegment(${s.iStart}, ${s.iEnd})">Voir</button></td>
        </tr>`;
    }).join('');
}

function renderStopWindows() {
    const tb = $('stopwin-tbody'), tr = $('restart-tbody');
    const an = app.analysis;
    if (tb) {
        const list = an ? an.stopWindows : [];
        tb.innerHTML = !list.length ? `<tr><td colspan="7"><p class="vide">Aucune fenêtre d'arrêt d'au moins ${TH.STOPWIN_MIN_SEC} s (DENA=0 et REFIL=0).</p></td></tr>`
            : list.map(w => {
                const bruit = w.sigmaG > TH.NOISE_G, derive = Number.isFinite(w.slopeGmin) && Math.abs(w.slopeGmin) > TH.DRIFT_G_MIN;
                return `<tr>
                <td data-l="Début" class="mono">${w.tStart}</td>
                <td data-l="Durée" class="num">${KCM.fmtDuration(w.durSec)}</td>
                <td data-l="Poids moyen" class="num">${fx(w.nwMean, 3)}${unite('kg')}</td>
                <td data-l="σ" class="num">${fx(w.sigmaG, 1)}${unite('g')}</td>
                <td data-l="Dérive" class="num">${Number.isFinite(w.slopeGmin) ? sgn(w.slopeGmin, 1) + unite('g/min') : '<span class="attenue">fenêtre &lt; 30 s</span>'}</td>
                <td data-l="État">${derive ? etat('nok', 'Dérive') : bruit ? etat('res', 'Bruit') : etat('ok', 'Stable')}</td>
                <td class="action"><button class="btn petit discret" type="button" onclick="zoomSegment(${w.iStart}, ${w.iEnd})">Voir</button></td>
            </tr>`; }).join('');
    }
    if (tr) {
        const list = an ? an.restarts : [];
        tr.innerHTML = !list.length ? `<tr><td colspan="6"><p class="vide">Aucun redémarrage (DENA 0 → 1) dans la trace active.</p></td></tr>`
            : list.map(r => `<tr>
                <td data-l="Reprise" class="mono">${r.time}</td>
                <td data-l="Arrêt" class="num">${KCM.fmtDuration(r.stopDurSec)}</td>
                <td data-l="FF avant → min" class="num">${fx(r.ffBefore, 1)} → ${fx(r.ffMinAfter, 1)}${unite('kg/h')}</td>
                <td data-l="Chute FF" class="num">${sgn(-r.ffDropPct, 2)}${unite('%')}</td>
                <td data-l="Gain min" class="num">${fx(r.gainMin, 0)}${unite('%')}</td>
                <td class="action"><button class="btn petit discret" type="button" onclick="zoomAroundIndex(${r.idx})">Voir</button></td>
            </tr>`).join('');
    }
}

function renderCalibAndTares() {
    const H = curSlot().histAnalysis;
    const tb = $('calib-tbody');
    if (tb) {
        const list = H ? H.calibs.slice().reverse() : [];
        tb.innerHTML = !list.length ? `<tr><td colspan="7"><p class="vide">Aucune calibration FF (CommandStatus 1024) dans les History de la machine.</p></td></tr>`
            : list.map(c => `<tr>
                <td data-l="Date" class="mono">${KCM.fmtTs(c.ts)}</td>
                <td data-l="Origine">${esc(c.origin || '-')}</td>
                <td data-l="CalibCorr" class="num">${c.corr != null ? fx(c.corr, 1) + unite('%') : '-'}</td>
                <td data-l="IFF" class="num">${c.iff != null ? fx(c.iff, 2) + unite('kg/h') : '-'}${c.manualIff ? `<br><span class="attenue">forcé à ${fx(c.manualIff, 1)}</span>` : ''}</td>
                <td data-l="Matière" class="num">${c.matFed != null ? fx(c.matFed, 3) + unite('kg') : '-'}</td>
                <td data-l="Alarmes">${[c.ffTol ? '52 FF TOLERANCE' : '', c.ignored ? '42 START IGNORED' : ''].filter(Boolean).join(', ') || '-'}</td>
                <td data-l="Résultat">${c.ok ? etat('ok', 'Réussie') : etat('nok', 'Échec')}</td>
            </tr>`).join('');
    }
    const sum = $('tare-summary');
    if (sum) sum.textContent = H && H.tares.length
        ? `${nb(H.tares.length, 'tarage')}, dernière tare ${fx(H.tareLast, 3, ' kg')}, dérive ${H.tareDriftKg30d != null ? sgn(H.tareDriftKg30d, 3, ' kg par 30 jours') + ((H.tarePaliers || []).length > 1 ? ` (${H.tarePalierLast || 'palier du dernier tarage'})` : '') : 'non calculable (moins de 3 tarages sur plus d\'un jour)'}, ${nb((H.tareJumps || []).length, 'saut', 'sauts', 'aucun saut')}${(H.tarePaliers || []).length > 1 ? `, ${nb((H.tareChangements || []).length, 'changement de trémie', 'changements de trémie')} (${H.tarePaliers.map(p => p.libelle + ' ≈ ' + NB_FR(p.centre, 2) + ' kg').join(', ')})` : ''}.`
        : 'Aucun événement TareWeight dans les History de la machine.';
    drawTareChart();
}

function renderCatchTest() {
    const ref = parseFloat(String($('catch-ref').value).replace(',', '.'));
    const kcm = parseFloat(String($('catch-kcm').value).replace(',', '.'));
    const r = KCM.catchTest(ref, kcm);
    const out = $('catch-result');
    if (!r) { out.innerHTML = '<p class="attenue">Saisir la masse pesée et la valeur du totalisateur sur la même durée de prélèvement.</p>'; return; }
    const st = r.verdict === 'ok' ? etat('ok', 'Conforme') : r.verdict === 'warn' ? etat('res', 'À surveiller') : etat('nok', 'Non conforme');
    out.innerHTML = `<dl class="valeurs">
        <dt>Écart KCM contre étalon</dt><dd>${sgn(r.errPct, 2, ' %')}</dd>
        <dt>Facteur de correction SPAN</dt><dd>${NB_FR(r.corrFactor, 4)}</dd>
        <dt>Verdict</dt><dd>${st}</dd></dl>
        <p class="attenue">${r.verdict === 'ok' ? 'Écart ≤ 0,5 %.' : r.verdict === 'warn' ? 'Écart entre 0,5 et 1 % : répéter le CatchTest.' : 'Écart > 1 % : contrôle Zéro/Span et recalibration.'}</p>`;
}

/** Zéro après vidange, évolution à l'arrêt et CatchTests (écran Métrologie). */
function renderSuivi() {
    const X = app.extras, slot = curSlot();
    if (!X || !$('zero-tbody')) return;
    // Zéro après vidange
    const Z = X.zero;
    const nonAnalysees = slot.traces.filter(t => !t.summary).length;
    $('zero-summary').textContent = !Z.list.length
        ? 'Aucune vidange (CommandStatus 2048 EMPTY FEEDER) dans les History de la machine.'
        : `${nb(Z.list.length, 'vidange')}, ${nb(Z.valid.length, 'mesurée', 'mesurées', 'aucune mesurée')} dans une Trace` +
          (Z.last ? ` ; dernière : ${fx(Z.last.residuKg, 3, ' kg')} trémie vide` : '') +
          (Z.trendKg30d != null ? ` ; évolution ${sgn(Z.trendKg30d, 3, ' kg par 30 jours')}` : '') +
          (Z.list.length > Z.valid.length ? '. Les vidanges sans mesure ne sont couvertes par aucune Trace importée.' : '.');
    const sautTs = new Set(Z.jumps.map(j => j.ts));
    $('zero-tbody').innerHTML = !Z.list.length ? '<tr><td colspan="5"><p class="vide">Pas de vidange enregistrée.</p></td></tr>'
        : Z.list.slice().reverse().map(r => {
            const st = r.residuKg == null ? etat('cours', 'Pas de Trace')
                : r.residuKg < TH.ZERO_NEGATIF_KG ? etat('nok', 'Zéro négatif')
                : r.residuKg > TH.ZERO_RESIDU_KG ? etat('res', 'Résidu élevé')
                : sautTs.has(r.ts) ? etat('res', 'Saut') : etat('ok', 'Conforme');
            return `<tr>
                <td data-l="Fin de vidange" class="mono">${KCM.fmtTs(r.ts)}</td>
                <td data-l="Poids trémie vide" class="num">${r.residuKg == null ? '-' : fx(r.residuKg, 3) + unite('kg')}</td>
                <td data-l="σ" class="num">${r.sigmaG == null ? '-' : fx(r.sigmaG, 1) + unite('g')}</td>
                <td data-l="Alarme 56">${r.alarm56 ? 'NETWT &lt; LIMIT' : '-'}</td>
                <td data-l="État">${st}</td></tr>`;
        }).join('');
    // Évolution à l'arrêt
    const E = X.evol;
    $('evol-summary').textContent = !E.wins.length
        ? (nonAnalysees ? `${nb(nonAnalysees, 'trace non analysée', 'traces non analysées')} : lancez « Analyser le parc ».` : 'Aucune fenêtre d\'arrêt dans les traces de la machine.')
        : `${nb(E.files.length, 'trace')}, ${nb(E.wins.length, 'fenêtre d\'arrêt', 'fenêtres d\'arrêt', 'aucune fenêtre d\'arrêt')} sur ${fx(E.spanDays, 1)} jours` +
          (E.sigma ? ` ; σ médian ${fx(E.sigma.debut, 1)} g en début de période, ${fx(E.sigma.fin, 1)} g en fin` : (E.spanDays < TH.TENDANCE_JOURS ? ` ; tendance calculée à partir de ${TH.TENDANCE_JOURS} jours de données` : '')) +
          (E.derive ? ` ; |pente| médiane ${fx(E.derive.debut, 1)} puis ${fx(E.derive.fin, 1)} g/min` : '') +
          (nonAnalysees ? `. ${nb(nonAnalysees, 'trace non analysée', 'traces non analysées')} : lancez « Analyser le parc ».` : '.');
    $('evol-tbody').innerHTML = !E.files.length ? '<tr><td colspan="5"><p class="vide">Pas de trace analysée.</p></td></tr>'
        : E.files.slice().reverse().map(f => `<tr>
            <td data-l="Trace" class="mono">${KCM.fmtTs(f.t).slice(0, 16)}</td>
            <td data-l="σ médian" class="num">${f.noiseMedG == null ? '-' : fx(f.noiseMedG, 1) + unite('g')}</td>
            <td data-l="σ max" class="num">${f.noiseMaxG == null ? '-' : fx(f.noiseMaxG, 1) + unite('g')}</td>
            <td data-l="Dérive max" class="num">${f.driftMaxGmin == null ? '-' : sgn(f.driftMaxGmin, 1) + unite('g/min')}</td>
            <td data-l="AveFF moyen" class="num">${f.ffMean == null ? '-' : fx(f.ffMean, 1) + unite('kg/h')}</td></tr>`).join('');
    renderCatchHistory();
    drawSuiviCharts();
}

function renderCatchHistory() {
    const list = (app.catchTests[app.activeMachineId] || []).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
    $('catch-dest').textContent = !GASBridge.isGasEnv() ? 'enregistré sur cet appareil' : droitEcriture() ? 'enregistré dans la Google Sheet (onglet CatchTests)' : 'lecture seule : enregistrement réservé aux comptes Éditeur du dossier du parc';
    $('btn-catch-save').disabled = !droitEcriture();
    const C = app.extras && app.extras.catches;
    $('catch-summary').textContent = C ? `${nb(C.n, 'CatchTest enregistré', 'CatchTests enregistrés')} pour ${app.activeMachineId} ; dernier ${sgn(C.last.errPct, 2, ' %')}${C.prev ? `, précédent ${sgn(C.prev.errPct, 2, ' %')}` : ''}.` : `Aucun CatchTest enregistré pour ${app.activeMachineId}.`;
    const verdict = (e) => Math.abs(e) <= 0.5 ? etat('ok', 'Conforme') : Math.abs(e) <= 1 ? etat('res', 'À surveiller') : etat('nok', 'Non conforme');
    $('catch-tbody').innerHTML = !list.length ? '<tr><td colspan="7"><p class="vide">Pas encore de CatchTest pour cette machine.</p></td></tr>'
        : list.map(c => `<tr>
            <td data-l="Date" class="mono">${esc(c.date || '-')}</td>
            <td data-l="Étalon" class="num">${fx(c.refKg, 3)}${unite('kg')}</td>
            <td data-l="KCM" class="num">${fx(c.kcmKg, 3)}${unite('kg')}</td>
            <td data-l="Écart" class="num">${sgn(c.errPct, 2)}${unite('%')}</td>
            <td data-l="Durée" class="num">${c.dureeMin ? fx(c.dureeMin, 1) + unite('min') : '-'}</td>
            <td data-l="Note">${esc(c.note || '')}${c.user ? ` <span class="attenue">${esc(c.user)}</span>` : ''}</td>
            <td data-l="Verdict">${verdict(c.errPct)}</td></tr>`).join('');
}

async function saveCatchTest() {
    const num = (id) => parseFloat(String($(id).value).replace(',', '.'));
    const ref = num('catch-ref'), kcm = num('catch-kcm'), duree = num('catch-duree');
    const r = KCM.catchTest(ref, kcm);
    if (!r) { showToast('Saisir la masse pesée et le totalisateur KCM avant d\'enregistrer.', true); return; }
    if (!droitEcriture()) { showToast('Lecture seule : votre compte ne peut pas enregistrer de CatchTest.', true); return; }
    const id = app.activeMachineId;
    const c = { tube: id, refKg: ref, kcmKg: kcm, dureeMin: Number.isFinite(duree) && duree > 0 ? duree : null, note: $('catch-note').value.trim() };
    const btn = $('btn-catch-save');
    btn.disabled = true;
    try {
        if (GASBridge.isGasEnv()) {
            app.catchTests[id] = await GASBridge.call('saveCatchTest', c);
        } else {
            const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
            (app.catchTests[id] = app.catchTests[id] || []).push(Object.assign(c, { ts: d.getTime(), errPct: r.errPct, date: `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}` }));
            stock.ecrire('ktron:catchtests', JSON.stringify(app.catchTests));
        }
        ['catch-ref', 'catch-kcm', 'catch-duree', 'catch-note'].forEach(k => { $(k).value = ''; });
        renderCatchTest();
        const slot = curSlot();
        refreshTubeSummary(slot);
        refreshActiveDiagnostics();
        renderFleetUI();
        if (GASBridge.isGasEnv() && droitEcriture() && slot.tubeSummary && !slot.summaryStale) {
            const sig = tubeSignature(slot);
            GASBridge.call('saveTubeSummary', id, sig, KCM.ANALYSIS_VERSION, slot.tubeSummary).then(() => { app.cache.tubes[id] = { sig, v: KCM.ANALYSIS_VERSION, summary: slot.tubeSummary }; }).catch(() => { });
        }
        showToast(`CatchTest enregistré pour ${id} : ${sgn(r.errPct, 2, ' %')}.`);
    } catch (e) {
        showToast('CatchTest non enregistré : ' + e.message, true);
    } finally { btn.disabled = false; }
}

/**
 * Courbe temporelle (axe X = date) : séries de points [t, v], deux axes possibles, seuils en tirets.
 * Couleurs lues dans les jetons du thème.
 */
function drawTimeChart(canvasId, series, opts) {
    const canvas = $(canvasId);
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const T = jetons();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, Hh = rect.height, padL = 56, padR = series.some(s => s.axis === 1) ? 56 : 16, padT = 10, padB = 24;
    ctx.fillStyle = T.fond; ctx.fillRect(0, 0, W, Hh);
    ctx.font = `${T.second} ${T.mono}`;
    const pts = series.flatMap(s => s.points);
    if (!pts.length) { ctx.fillStyle = T.discret; ctx.textAlign = 'left'; ctx.fillText(opts.vide || 'Pas de données', padL, padT + 20); return; }
    let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0]));
    if (opts.serre) { const m = Math.max(60000, (x1 - x0) * 0.04); x0 -= m; x1 += m; }
    else if (x1 - x0 < 3600000) { x0 -= 1800000; x1 += 1800000; }
    const lib = (t) => (x1 - x0 < 2 * 86400000 ? KCM.fmtTs(t).slice(0, 16) : KCM.fmtTs(t).slice(0, 10));
    const borne = (axis) => {
        const v = series.filter(s => (s.axis || 0) === axis).flatMap(s => s.points.map(p => p[1])).concat((opts.seuils || []).filter(z => (z.axis || 0) === axis).map(z => z.v));
        if (!v.length) return null;
        let a = Math.min(...v), b = Math.max(...v);
        if (b - a < 1e-6) { a -= 1; b += 1; }
        const m = (b - a) * 0.1;
        return { a: opts.zero ? Math.min(0, a - m) : a - m, b: b + m };
    };
    const bL = borne(0) || { a: 0, b: 1 }, bR = borne(1);
    const X = (t) => padL + ((t - x0) / (x1 - x0)) * (W - padL - padR);
    const Y = (v, b) => padT + (Hh - padT - padB) - ((v - b.a) / (b.b - b.a)) * (Hh - padT - padB);
    ctx.strokeStyle = T.grille; ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) { const y = Math.round(padT + g * (Hh - padT - padB) / 3) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); }
    (opts.seuils || []).forEach(z => {
        const b = (z.axis || 0) === 1 ? bR : bL; if (!b) return;
        const y = Math.round(Y(z.v, b)) + 0.5;
        ctx.strokeStyle = T[z.couleur] || T.nok; ctx.lineWidth = 1.2 * T.trait; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); ctx.setLineDash([]);
    });
    series.forEach(s => {
        const b = (s.axis || 0) === 1 ? bR : bL;
        const c = T[s.couleur] || T.texte;
        if (s.ligne && s.points.length > 1) {
            ctx.strokeStyle = c; ctx.lineWidth = 1.5 * T.trait; ctx.beginPath();
            s.points.forEach((p, k) => { if (k) ctx.lineTo(X(p[0]), Y(p[1], b)); else ctx.moveTo(X(p[0]), Y(p[1], b)); });
            ctx.stroke();
        }
        s.points.forEach(p => { ctx.fillStyle = p[2] ? (T[p[2]] || c) : c; ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1], b), s.rayon || 3, 0, Math.PI * 2); ctx.fill(); });
    });
    const f = (v) => NB_FR(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : (opts.decimales != null ? opts.decimales : 2));
    ctx.fillStyle = T.axe; ctx.textAlign = 'right';
    ctx.fillText(f(bL.b), padL - 6, padT + 10); ctx.fillText(f(bL.a), padL - 6, Hh - padB);
    if (bR) { ctx.textAlign = 'left'; ctx.fillText(f(bR.b), W - padR + 6, padT + 10); ctx.fillText(f(bR.a), W - padR + 6, Hh - padB); }
    ctx.textAlign = 'left'; ctx.fillText(lib(x0), padL, Hh - 6);
    ctx.textAlign = 'right'; ctx.fillText(lib(x1), W - padR, Hh - 6);
}

function drawSuiviCharts() {
    if (app.activeTab !== 'depesage' || !app.extras) return;
    const Z = app.extras.zero, E = app.extras.evol;
    const saut = new Set(Z.jumps.map(j => j.ts));
    drawTimeChart('canvas-zero', [{ points: Z.valid.map(r => [r.ts, r.residuKg, (r.residuKg < TH.ZERO_NEGATIF_KG || r.residuKg > TH.ZERO_RESIDU_KG || saut.has(r.ts)) ? 'nok' : null]), couleur: 'cours', ligne: true, rayon: 3.5 }],
        { vide: 'Aucune vidange mesurée dans une Trace', seuils: [{ v: 0, couleur: 'discret' }, { v: TH.ZERO_RESIDU_KG }], decimales: 3 });
    drawTimeChart('canvas-evol', [
        { points: E.wins.map(w => [w[0], w[3]]), couleur: 'cours', rayon: 2.5 },
        { points: E.wins.filter(w => w[4] != null).map(w => [w[0], Math.abs(w[4])]), couleur: 'res', axis: 1, rayon: 2.5 }
    ], { vide: 'Aucune fenêtre d\'arrêt', zero: true, seuils: [{ v: TH.NOISE_G }, { v: TH.DRIFT_G_MIN, axis: 1 }], decimales: 1 });
}

// =====================================================================
// 6. JOURNAL HISTORY & TRANSITIONS DE LA TRACE
// =====================================================================
function switchEventsSubMode(mode) {
    app.eventsSubMode = mode;
    const isHist = mode === 'histories';
    $('panel-histories-table').hidden = !isHist;
    $('panel-trace-events-table').hidden = isHist;
    $('history-file-select-wrap').hidden = !isHist;
    $('trace-event-filter-wrap').hidden = isHist;
    $('subevt-histories').setAttribute('aria-selected', String(isHist));
    $('subevt-trace').setAttribute('aria-selected', String(!isHist));
}

const TYPE_HIST = { alarm: 'Alarme', boot: 'Démarrage KCM', cmd: 'Commande', start: 'Marche par', stop: 'Arrêt par', param: 'Paramètre', unknown: 'Non reconnu' };
function etatAlarme(e) {
    if (e.state === 'RESET PENDING ALARM') return etat('ok', 'Levée');
    if (e.state === 'PENDING ALARM') return etat('res', 'En attente');
    return etat('nok', e.state === 'NEW ALARM (TIMED)' ? 'Alarme temporisée' : 'Alarme');
}

function renderHistoriesPanel() {
    const slot = curSlot();
    const hList = slot.histories;
    $('badge-hist-count').textContent = hList.length;
    $('sub-hist-count').textContent = hList.length;
    const sel = $('select-history-file'), tbody = $('histories-tbody');
    if (!hList.length) {
        sel.innerHTML = '<option>Aucun fichier History</option>';
        tbody.innerHTML = `<tr><td colspan="6"><p class="vide">Aucun fichier History pour ${app.activeMachineId}. Importez un export <span class="mono">History_….txt</span>.</p></td></tr>`;
        $('hist-stats').textContent = '';
        return;
    }
    const mergedN = slot.histMerged ? slot.histMerged.length : 0;
    sel.innerHTML = `<option value="-1" ${slot.histView === -1 ? 'selected' : ''}>Fusion des ${nb(hList.length, 'fichier')} (${nb(mergedN, 'événement unique', 'événements uniques')})</option>` +
        hList.map((h, i) => `<option value="${i}" ${i === slot.histView ? 'selected' : ''}>${esc(h.name)}${h.parsed ? '' : ' (sur Drive)'}</option>`).join('');

    let entries;
    if (slot.histView === -1) {
        entries = slot.histMerged || [];
        const H = slot.histAnalysis;
        $('hist-stats').textContent = H ? `Du ${KCM.fmtTs(H.tStart)} au ${KCM.fmtTs(H.tEnd)} ; ${nb(H.boots, 'démarrage KCM', 'démarrages KCM', 'aucun démarrage KCM')} ; ${nb(Object.values(H.alarms).reduce((a, x) => a + Math.max(x.occ, x.timed), 0), 'alarme', 'alarmes', 'aucune alarme')}.` : '';
    } else {
        const h = hList[slot.histView];
        if (!h) { slot.histView = -1; return renderHistoriesPanel(); }
        if (!h.parsed) {
            tbody.innerHTML = '<tr><td colspan="6"><p class="vide">Lecture du fichier sur Google Drive…</p></td></tr>';
            ensureHistoryLoaded(h).then(() => renderHistoriesPanel()).catch(e => showToast(e.message, true));
            return;
        }
        entries = h.parsed.entries;
        $('hist-stats').textContent = `HW ${h.parsed.meta.hw}, SN ${h.parsed.meta.sn} ; ${nb(h.parsed.stats.lines, 'ligne')}${h.parsed.stats.partial ? ` ; ${nb(h.parsed.stats.partial, 'fragment tronqué', 'fragments tronqués')}` : ''}.`;
    }
    const kind = $('hist-kind-filter').value;
    const q = $('hist-search').value.trim().toLowerCase();
    let list = entries;
    if (kind !== 'all') list = list.filter(e => kind === 'calib' ? /tareweight|calib|initialfeedfact|checkweight/i.test(e.cat) || e.code === 1024 || e.code === 512 : e.kind === kind);
    if (q) list = list.filter(e => e.raw.toLowerCase().includes(q));
    const MAX = 3000;
    const view = slot.histView === -1 ? list.slice(-MAX).reverse() : list.slice(0, MAX);
    if (!view.length) { tbody.innerHTML = '<tr><td colspan="6"><p class="vide">Aucun événement pour ce filtre.</p></td></tr>'; return; }
    tbody.innerHTML = view.map(e => `<tr>
        <td data-l="Horodatage" class="mono">${esc(e.time)}${e.partial ? ' <span class="attenue">(tronqué)</span>' : ''}</td>
        <td data-l="Type">${e.kind === 'alarm' ? etatAlarme(e) : esc(TYPE_HIST[e.kind] || TYPE_HIST.unknown)}</td>
        <td data-l="Code" class="num mono">${e.code != null ? e.code : ''}</td>
        <td data-l="Événement">${esc(e.kind === 'alarm' ? e.label : (e.cat || e.label))}</td>
        <td data-l="Valeur" class="mono">${e.kind === 'param' && e.value != null ? esc(NB_FR(e.value, Math.min(6, (String(e.value).split('.')[1] || '').length)) + ' ' + e.label) : esc(e.kind === 'alarm' ? '' : e.label)}</td>
        <td data-l="Origine">${esc(e.origin)}</td>
    </tr>`).join('') + (list.length > MAX ? `<tr><td colspan="6"><p class="bandeau res">Affichage limité aux ${NB_FR(MAX, 0)} événements ${slot.histView === -1 ? 'les plus récents' : 'premiers'} sur ${NB_FR(list.length, 0)} : affinez le filtre.</p></td></tr>` : '');
}
function loadActiveHistory(idx) { curSlot().histView = idx; renderHistoriesPanel(); renderVirtualTree(); }

const TRANSITIONS = { pert: 'res', refil: 'cours', stop: 'nok', gap: 'cours', alarm: 'nok', vol: 'res', hors: 'cours' };
function renderEventsTable() {
    const tbody = $('events-tbody');
    if (!tbody) return;
    const flt = $('filter-event-type')?.value || 'all';
    const list = flt === 'all' ? app.events : app.events.filter(e => e.type === flt);
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7"><p class="vide">Aucune transition pour ce filtre.</p></td></tr>'; return; }
    tbody.innerHTML = list.slice(0, 3000).map(ev => `<tr>
        <td data-l="Heure" class="mono">${ev.time}</td>
        <td data-l="Transition">${etat(ev.badge === 'GRAV=1' ? 'ok' : (TRANSITIONS[ev.type] || 'cours'), ev.badge)}</td>
        <td data-l="Description">${esc(ev.desc)}</td>
        <td data-l="Poids net" class="num">${fx(ev.nw, 3)}${unite('kg')}</td>
        <td data-l="PertValue" class="num">${fx(ev.pert, 1)}${unite('%')}</td>
        <td data-l="MDU1Status" class="mono" title="${esc(KCM.MDU_STATUS[ev.mdu] || 'Code inconnu')}">${ev.mdu}</td>
        <td class="action"><button class="btn petit discret" type="button" onclick="zoomAroundIndex(${ev.idx})">Voir</button></td>
    </tr>`).join('');
}

// =====================================================================
// 7. PUPITRE & OSCILLOSCOPE (Canvas, min/max par pixel, couleurs = jetons)
// =====================================================================
function inspectPoint(idx) {
    if (!app.rows.length) return;
    const c = Math.max(0, Math.min(app.rows.length - 1, idx));
    app.cursorIdx = c;
    const r = app.rows[c];
    $('insp-time-badge').textContent = r.timeShort;
    $('cur-sp').textContent = `${fx(r.sp, 2)} kg/h`;
    $('cur-mf').textContent = `${fx(r.mf, 2)} kg/h`;
    $('cur-dep').textContent = `${fx(r.dep30, 2)} kg/h`;
    $('cur-nw').textContent = `${fx(r.nw, 3)} kg`;
    $('cur-drv').textContent = `${fx(r.drv, 1)} % / ${fx(r.load, 0)} %`;
    $('cur-ff').textContent = `${fx(r.ff, 1)} kg/h`;
    $('cur-pert').textContent = `${fx(r.pertVal, 1)} % / ${fx(r.gain, 0)} %`;
    $('cur-mdu').textContent = `${r.mduHex} ${KCM.MDU_STATUS[r.mduHex] || '(inconnu)'}`;
    $('pupitre-etats').innerHTML = [
        r.DENA ? etat('ok', 'Marche') : etat('nok', 'Arrêt'),
        r.DENA ? (r.GRAV ? etat('ok', 'Gravimétrique') : etat('res', 'Volumétrique')) : '',
        r.PERT ? etat('res', 'Perturbation') : '',
        r.REFIL ? etat('cours', 'Recharge') : '',
        r.SALR ? etat('nok', 'Alarme système') : ''
    ].join('');
    drawAllCharts();
}

let drawPending = false;
function drawAllCharts() {
    if (drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => { drawPending = false; drawAllChartsNow(); });
}

/** Couleurs et polices du thème courant (relues à chaque dessin : suivent le panneau Apparence). */
function jetons() {
    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    return {
        fond: v('--carte'), grille: v('--bord'), axe: v('--discret'), texte: v('--texte'), discret: v('--discret'),
        cours: v('--cours'), res: v('--res'), nok: v('--nok'), ok: v('--ok'), focus: v('--focus'),
        resF: v('--res-f'), nokF: v('--nok-f'), mono: v('--mono') || 'monospace', second: v('--second') || '13px',
        trait: Math.max(parseFloat(v('--trait-min')) || 1, 1)
    };
}

// ---------------------------------------------------------------------
// Axe du temps « resserré » : proportionnel au temps pendant l'enregistrement, chaque interruption
// (> GAP_SEC sans point) ne prend que 10 s ; elle est marquée par un repère pointillé avec sa durée.
// ---------------------------------------------------------------------
const AXE_RUPTURE_SEC = 10;
const axesTemps = new WeakMap();
function axeTemps(rows) {
    let a = axesTemps.get(rows);
    if (a && a.length === rows.length) return a;
    a = new Float64Array(rows.length);
    const cap = TH.GAP_SEC;
    for (let i = 1; i < rows.length; i++) {
        const dt = (rows[i].ts - rows[i - 1].ts) / 1000;
        a[i] = a[i - 1] + (!(dt >= 0) ? 0 : dt > cap ? AXE_RUPTURE_SEC : dt);
    }
    // Trace sans durée exploitable : axe par numéro de point
    if (rows.length > 1 && !(a[rows.length - 1] > 0)) for (let i = 0; i < rows.length; i++) a[i] = i;
    axesTemps.set(rows, a);
    return a;
}
/** Premier indice dont la position sur l'axe est ≥ v. */
function indiceAxe(xe, v, lo, hi) {
    lo = lo || 0; hi = hi == null ? xe.length - 1 : hi;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xe[m] < v) lo = m + 1; else hi = m; }
    return lo;
}
/** Fenêtre affichée (indices) d'après les curseurs Début / Fin, en % de l'axe du temps. */
function fenetreOsc() {
    const n = app.rows.length, xe = axeTemps(app.rows), tot = xe[n - 1] || 1;
    let i0 = indiceAxe(xe, tot * app.zoomStartPct / 100), i1 = indiceAxe(xe, tot * app.zoomEndPct / 100);
    i1 = Math.min(n - 1, Math.max(i1, i0 + 2)); i0 = Math.max(0, Math.min(i0, i1 - 2));
    return [i0, i1];
}
const pctAxe = (i) => { const xe = axeTemps(app.rows); const tot = xe[xe.length - 1] || 1; return (xe[Math.max(0, Math.min(xe.length - 1, i))] / tot) * 100; };
function dureeCourte(sec) {
    if (sec < 3600) return Math.round(sec / 60) + ' min';
    if (sec < 48 * 3600) return Math.round(sec / 3600) + ' h';
    return Math.round(sec / 86400) + ' j';
}

function drawMultiSeriesCanvas(canvasId, startIdx, endIdx, seriesList, showBands) {
    const canvas = $(canvasId);
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const T = jetons();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    const padL = 52, padR = 52, padT = 8, padB = 22;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    ctx.fillStyle = T.fond;
    ctx.fillRect(0, 0, W, H);
    const rows = app.rows;
    const police = `${T.second} ${T.mono}`;
    if (!rows.length || endIdx <= startIdx) {
        ctx.fillStyle = T.discret; ctx.font = police; ctx.textAlign = 'left';
        ctx.fillText(`Aucune trace affichée pour ${app.activeMachineId}`, padL, padT + 20);
        return;
    }
    const count = endIdx - startIdx + 1;
    const cols = Math.max(1, Math.floor(plotW));
    const xe = axeTemps(rows), e0 = xe[startIdx], span = Math.max(1e-9, xe[endIdx] - e0);
    const xOfCol = (c) => padL + c + 0.5;
    const xOf = (i) => padL + ((xe[i] - e0) / span) * plotW;
    const colStart = new Int32Array(cols + 1);
    for (let c = 0; c < cols; c++) colStart[c] = Math.max(startIdx, Math.min(endIdx + 1, indiceAxe(xe, e0 + (c / cols) * span, startIdx, endIdx + 1)));
    colStart[0] = startIdx;
    colStart[cols] = endIdx + 1;

    if (showBands !== false) {
        // Hors production (écarté de l'analyse) : hachures discrètes
        const masque = app.analysis && app.analysis.masqueProd && app.analysis.masqueProd.length === rows.length ? app.analysis.masqueProd : null;
        let motif = null;
        if (masque) {
            const m = document.createElement('canvas'); m.width = m.height = 8;
            const mc = m.getContext('2d'); mc.strokeStyle = T.axe; mc.globalAlpha = 0.45; mc.lineWidth = 1;
            mc.beginPath(); mc.moveTo(0, 8); mc.lineTo(8, 0); mc.stroke();
            motif = ctx.createPattern(m, 'repeat');
        }
        // État par colonne de pixels (0 rien, 1 volumétrique, 2 arrêt, 3 hors production), puis plages fusionnées
        const etatCol = new Uint8Array(cols);
        for (let c = 0; c < cols; c++) {
            const a = colStart[c], z = colStart[c + 1];
            if (z <= a) { etatCol[c] = c ? etatCol[c - 1] : 0; continue; } // colonne vide : état du point précédent
            let stop = false, vol = false, prod = !masque;
            for (let i = a; i < z; i++) {
                const r = rows[i];
                if (r.DENA === 0) stop = true; else if (r.GRAV === 0) vol = true;
                if (masque && masque[i]) prod = true;
            }
            etatCol[c] = !prod && motif ? 3 : stop ? 2 : vol ? 1 : 0;
        }
        const remplir = { 1: T.resF, 2: T.nokF, 3: motif };
        for (let c = 0; c < cols;) {
            let z = c; while (z < cols && etatCol[z] === etatCol[c]) z++;
            if (etatCol[c]) { ctx.fillStyle = remplir[etatCol[c]]; ctx.fillRect(padL + c, padT, z - c, plotH); }
            c = z;
        }
        // Interruptions d'enregistrement : repère pointillé + durée (repères proches regroupés)
        const ruptures = [];
        for (let i = startIdx + 1; i <= endIdx; i++) {
            const dt = (rows[i].ts - rows[i - 1].ts) / 1000;
            if (!(dt > TH.GAP_SEC)) continue;
            const x = (xOf(i - 1) + xOf(i)) / 2, d = ruptures[ruptures.length - 1];
            if (d && x - d.x < 30) { d.sec += dt; d.n++; } else ruptures.push({ x, sec: dt, n: 1 });
        }
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = T.axe; ctx.lineWidth = 1;
        ctx.font = `11px ${T.mono}`; ctx.textAlign = 'center'; ctx.fillStyle = T.axe;
        let derniereEtiquette = -Infinity;
        for (const g of ruptures) {
            const x = Math.round(g.x) + 0.5;
            ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
            if (x - derniereEtiquette > 46 && g.sec >= 600) { ctx.fillText((g.n > 1 ? '' : '+') + dureeCourte(g.sec), Math.max(padL + 14, Math.min(W - padR - 14, x)), padT + 10); derniereEtiquette = x; }
        }
        ctx.restore();
    }
    ctx.strokeStyle = T.grille; ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) { const y = Math.round(padT + (g / 4) * plotH) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); }

    const bounds = (axis) => {
        const act = seriesList.filter(s => (s.axis || 0) === axis);
        if (!act.length) return null;
        let mn = Infinity, mx = -Infinity;
        for (const s of act) for (let i = startIdx; i <= endIdx; i++) { const v = s.get(rows[i]); if (v < mn) mn = v; if (v > mx) mx = v; }
        if (!Number.isFinite(mn)) return { min: 0, max: 1 };
        if (Math.abs(mx - mn) < 1e-6) { mn -= 1; mx += 1; }
        const m = (mx - mn) * 0.08;
        return { min: mn - m, max: mx + m };
    };
    const bL = bounds(0) || { min: 0, max: 1 }, bR = bounds(1);
    const dense = count > cols * 1.5;
    for (const s of seriesList) {
        const b = s.axis === 1 ? bR : bL;
        const yOf = (v) => padT + plotH - ((v - b.min) / (b.max - b.min)) * plotH;
        ctx.strokeStyle = T[s.color] || T.texte;
        ctx.lineWidth = (s.width || 1.5) * T.trait;
        ctx.setLineDash(s.dashed ? [5, 4] : []);
        ctx.beginPath();
        if (!dense) {
            for (let i = startIdx; i <= endIdx; i++) { const x = xOf(i), y = yOf(s.get(rows[i])); if (i === startIdx) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        } else {
            // Min/max par colonne de pixels : aucun pic perdu quel que soit le zoom
            let first = true;
            for (let c = 0; c < cols; c++) {
                const a = colStart[c], z = colStart[c + 1];
                if (z <= a) continue;
                let mn = Infinity, mx = -Infinity, iMn = a, iMx = a;
                for (let i = a; i < z; i++) { const v = s.get(rows[i]); if (v < mn) { mn = v; iMn = i; } if (v > mx) { mx = v; iMx = i; } }
                const x = xOfCol(c);
                const y1 = yOf(iMn <= iMx ? mn : mx), y2 = yOf(iMn <= iMx ? mx : mn);
                if (first) { ctx.moveTo(x, y1); first = false; } else ctx.lineTo(x, y1);
                ctx.lineTo(x, y2);
            }
        }
        ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.font = police;
    const fmtAxis = (v) => NB_FR(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);
    ctx.fillStyle = T.axe; ctx.textAlign = 'right';
    ctx.fillText(fmtAxis(bL.max), padL - 6, padT + 10); ctx.fillText(fmtAxis(bL.min), padL - 6, padT + plotH);
    if (bR) { ctx.textAlign = 'left'; ctx.fillText(fmtAxis(bR.max), W - padR + 6, padT + 10); ctx.fillText(fmtAxis(bR.min), W - padR + 6, padT + plotH); }
    ctx.textAlign = 'center';
    const nTicks = plotW < 360 ? 2 : plotW < 700 ? 3 : 5;
    const d0 = rows[startIdx].dateStr || '', d1 = rows[endIdx].dateStr || '';
    const avecDate = d0.slice(0, 10) !== d1.slice(0, 10);
    const etiquette = (r) => avecDate && r.dateStr ? `${r.dateStr.slice(8, 10)}/${r.dateStr.slice(5, 7)} ${r.dateStr.slice(11, 16)}` : r.timeShort.slice(0, 8);
    for (let t = 0; t <= nTicks; t++) {
        const i = Math.min(endIdx, indiceAxe(xe, e0 + (t / nTicks) * span, startIdx, endIdx));
        ctx.fillText(etiquette(rows[i]), Math.max(padL + 34, Math.min(W - padR - 34, xOf(i))), H - 6);
    }
    if (app.cursorIdx >= startIdx && app.cursorIdx <= endIdx) {
        const cx = Math.round(xOf(app.cursorIdx)) + 0.5;
        ctx.strokeStyle = T.focus; ctx.lineWidth = 2 * T.trait;
        ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH); ctx.stroke();
    }
    canvas._plotMeta = { startIdx, endIdx, padL, plotW, e0, span };
    if (!canvas._boundInteract) {
        canvas._boundInteract = true;
        const pick = (ev) => {
            const m = canvas._plotMeta;
            if (!m || !app.rows.length) return;
            const r = canvas.getBoundingClientRect();
            const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
            const rel = Math.max(0, Math.min(1, (clientX - r.left - m.padL) / Math.max(1, m.plotW)));
            const xa = axeTemps(app.rows), v = m.e0 + rel * m.span;
            let k = indiceAxe(xa, v, m.startIdx, m.endIdx);
            if (k > m.startIdx && v - xa[k - 1] < xa[k] - v) k--;
            inspectPoint(k);
        };
        let dragging = false;
        canvas.addEventListener('mousedown', (e) => { dragging = true; pick(e); });
        window.addEventListener('mouseup', () => { dragging = false; });
        canvas.addEventListener('mousemove', (e) => { if (dragging) pick(e); });
        canvas.addEventListener('touchstart', pick, { passive: true });
        canvas.addEventListener('touchmove', pick, { passive: true });
    }
}

function drawAllChartsNow() {
    const n = app.rows.length;
    if (app.activeTab === 'depesage') { drawTareChart(); drawSuiviCharts(); }
    if (app.activeTab === 'remplissages') drawRemplissages();
    if (n < 2) {
        ['canvas-overview', 'osc-1', 'osc-2', 'osc-3', 'osc-4'].forEach(id => drawMultiSeriesCanvas(id, 0, 0, []));
        return;
    }
    if (app.activeTab === 'diag') {
        drawMultiSeriesCanvas('canvas-overview', 0, n - 1, [
            { get: r => r.sp, color: 'discret', width: 1.2, dashed: true, axis: 0 },
            { get: r => r.mf, color: 'cours', width: 1.6, axis: 0 },
            { get: r => r.nw, color: 'texte', width: 1.5, axis: 1 }
        ]);
    } else if (app.activeTab === 'oscillo') {
        const [i0, i1] = fenetreOsc();
        drawMultiSeriesCanvas('osc-1', i0, i1, [
            { get: r => r.sp, color: 'discret', width: 1.2, dashed: true, axis: 0 },
            { get: r => r.mf, color: 'cours', width: 1.6, axis: 0 },
            { get: r => r.dep30, color: 'texte', width: 1.2, axis: 0 }
        ]);
        drawMultiSeriesCanvas('osc-2', i0, i1, [
            { get: r => r.nw, color: 'texte', width: 1.6, axis: 0 },
            { get: r => r.pertVal, color: 'res', width: 1.3, axis: 1 }
        ]);
        drawMultiSeriesCanvas('osc-3', i0, i1, [
            { get: r => r.ff, color: 'cours', width: 1.6, axis: 0 },
            { get: r => r.gain, color: 'texte', width: 1.2, dashed: true, axis: 1 }
        ]);
        drawMultiSeriesCanvas('osc-4', i0, i1, [
            { get: r => r.drv, color: 'cours', width: 1.6, axis: 0 },
            { get: r => r.load, color: 'texte', width: 1.2, dashed: true, axis: 1 }
        ]);
    }
}

/** Évolution de la tare (TareWeight) dans le temps : détecteur D4. */
function drawTareChart() {
    const canvas = $('canvas-tare');
    if (!canvas || !canvas.parentElement || app.activeTab !== 'depesage') return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const T = jetons();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, Hh = rect.height, padL = 60, padR = 16, padT = 10, padB = 24;
    ctx.fillStyle = T.fond; ctx.fillRect(0, 0, W, Hh);
    ctx.font = `${T.second} ${T.mono}`;
    const H = curSlot().histAnalysis;
    const t = H ? H.tares : [];
    if (!t.length) { ctx.fillStyle = T.discret; ctx.textAlign = 'left'; ctx.fillText('Aucune tare dans les History', padL, padT + 20); return; }
    let x0 = t[0].ts, x1 = t[t.length - 1].ts; if (x1 - x0 < 3600000) { x0 -= 1800000; x1 += 1800000; }
    let y0 = Math.min(...t.map(p => p.value)), y1 = Math.max(...t.map(p => p.value));
    if (y1 - y0 < 0.02) { y0 -= 0.05; y1 += 0.05; }
    const m = (y1 - y0) * 0.1; y0 -= m; y1 += m;
    const X = (v) => padL + ((v - x0) / (x1 - x0)) * (W - padL - padR);
    const Y = (v) => padT + (Hh - padT - padB) - ((v - y0) / (y1 - y0)) * (Hh - padT - padB);
    ctx.strokeStyle = T.grille; ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) { const y = Math.round(padT + g * (Hh - padT - padB) / 3) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); }
    ctx.strokeStyle = T.cours; ctx.lineWidth = 1.6 * T.trait; ctx.beginPath();
    t.forEach((p, k) => { if (k) ctx.lineTo(X(p.ts), Y(p.value)); else ctx.moveTo(X(p.ts), Y(p.value)); });
    ctx.stroke();
    // Paliers (trémie simple / double…) : bande pointillée au niveau de chaque palier
    ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = T.axe; ctx.lineWidth = 1;
    (H.tarePaliers || []).forEach(p => { if ((H.tarePaliers || []).length < 2) return; const y = Math.round(Y(p.centre)) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); ctx.fillStyle = T.axe; ctx.textAlign = 'left'; ctx.fillText(p.libelle, padL + 4, y - 4); });
    ctx.restore();
    const jumps = new Set((H.tareJumps || []).map(j => j.ts));
    const chg = new Set((H.tareChangements || []).map(j => j.ts));
    t.forEach(p => { ctx.fillStyle = jumps.has(p.ts) ? T.nok : chg.has(p.ts) ? T.ok : T.cours; ctx.beginPath(); ctx.arc(X(p.ts), Y(p.value), 3.5, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = T.axe; ctx.textAlign = 'right';
    ctx.fillText(NB_FR(y1, 3), padL - 6, padT + 10); ctx.fillText(NB_FR(y0, 3), padL - 6, Hh - padB);
    ctx.textAlign = 'left'; ctx.fillText(KCM.fmtTs(x0).slice(0, 16), padL, Hh - 6);
    ctx.textAlign = 'right'; ctx.fillText(KCM.fmtTs(x1).slice(0, 16), W - padR, Hh - 6);
}

function setZoomWindow(sPct, ePct) {
    app.zoomStartPct = Math.max(0, Math.min(99, sPct));
    app.zoomEndPct = Math.max(app.zoomStartPct + 0.2, Math.min(100, ePct));
    $('zoom-start').value = app.zoomStartPct; $('zoom-end').value = app.zoomEndPct;
    $('zoom-range-lbl').textContent = `${NB_FR(app.zoomStartPct, 1)} % à ${NB_FR(app.zoomEndPct, 1)} %`;
    drawAllCharts();
}
function onZoomSliderChange() {
    const s = parseFloat($('zoom-start').value), e = parseFloat($('zoom-end').value);
    setZoomWindow(s, Math.max(s + 0.2, e));
}
/** Zoom centré : ±5 min autour du point (ou ±8 % pour les traces courtes). */
function zoomAroundIndex(targetIdx) {
    const n = app.rows.length;
    if (!n || targetIdx == null) return;
    const centerPct = pctAxe(targetIdx);
    const spanSec = axeTemps(app.rows)[n - 1];
    const halfPct = spanSec > 0 ? Math.max(0.05, Math.min(8, (300 / spanSec) * 100)) : 8;
    switchMainTab('oscillo');
    setZoomWindow(centerPct - halfPct, centerPct + halfPct);
    inspectPoint(targetIdx);
}
function zoomSegment(iStart, iEnd) {
    const n = app.rows.length;
    if (!n) return;
    const a = pctAxe(iStart), b = pctAxe(iEnd);
    const pad = Math.max(0.2, (b - a) * 0.15);
    switchMainTab('oscillo');
    setZoomWindow(a - pad, b + pad);
    inspectPoint(iStart);
}
function jumpToFirstEvent(kind) {
    if (!app.rows.length) return;
    if (kind === 'peak') {
        let best = 0;
        for (let i = 1; i < app.rows.length; i++) if (app.rows[i].mf > app.rows[best].mf) best = i;
        return zoomAroundIndex(best);
    }
    const ev = app.events.find(e => e.type === kind);
    if (ev) zoomAroundIndex(ev.idx);
    else showToast(kind === 'pert' ? `Aucune perturbation sur ${app.activeMachineId}.` : `Aucun arrêt sur ${app.activeMachineId}.`);
}

// =====================================================================
// 8. SÉLECTION MACHINE / TRACE
// =====================================================================
function clearActiveTrace(label) {
    app.rows = []; app.analysis = null; app.meta = null; app.periode = null;
    setTimeout(renderOscSource, 0);
    $('meta-badge-source').textContent = label;
    $('trace-period-label').textContent = 'Aucune trace affichée';
    majContexte();
}
function majContexte() {
    const id = app.activeMachineId, slot = curSlot();
    const sn = app.meta && app.meta.sn !== '-' ? app.meta.sn : (slot.histories.find(h => h.parsed && h.parsed.meta.sn !== '-')?.parsed.meta.sn || null);
    $('ctx-machine').textContent = `${id} · zone ${KCM.zoneOf(id)}`;
    $('ctx-sn').textContent = sn ? `N° de série ${sn}` : 'N° de série inconnu';
    if (typeof majBoutonKcm === 'function') majBoutonKcm();
}

async function selectMachine(machineId) {
    if (!app.fleet[machineId]) return;
    app.activeMachineId = machineId;
    const tok = ++app.viewSeq;
    const slot = curSlot();
    const sel = $('header-machine-select');
    if (sel) sel.value = machineId;
    ['nav-machine', 'fil-machine', 'tree-machine-lbl', 'diag-title-exx', 'osc-title-exx', 'rem-title-exx', 'dep-title-exx', 'evt-title-exx', 'scr-title-exx'].forEach(id => { const el = $(id); if (el) el.textContent = machineId; });
    const link = $('tube-drive-link');
    if (link) { link.hidden = !slot.folderUrl; if (slot.folderUrl) link.href = slot.folderUrl; }

    clearActiveTrace(slotHasFiles(slot) ? (slot.traces.length ? 'Lecture de la trace…' : 'History seul, pas de trace') : 'Aucun fichier');
    if (slot.traces.length) {
        const ok = await loadActiveTrace(Math.min(slot.activeTraceIdx || 0, slot.traces.length - 1), true, tok);
        if (tok !== app.viewSeq) return;
        if (!ok) clearActiveTrace('Lecture Google Drive impossible');
    }
    if (slot.histories.length && (!slot.histMerged || slot.histories.some(h => !h.parsed))) {
        busy.start(`${machineId} : lecture des History…`);
        try { await loadTubeHistories(slot); } finally { busy.end(); }
    } else if (!slot.histories.length) { slot.histMerged = null; slot.histAnalysis = null; }
    if (tok !== app.viewSeq) return; // sélection dépassée entre-temps
    majContexte();
    refreshTubeSummary(slot);
    refreshActiveDiagnostics();
    renderHistoriesPanel();
    renderVirtualTree();
    renderScreenshotsAndIconsTab();
    renderFleetUI();
}

/** Import : sur la machine active si on est dans une vue machine, sinon routage automatique. */
function promptImport() { $('input-files').click(); }
function promptImportForMachine(machineId) {
    app.forcedTargetMachineId = machineId;
    $('input-files-forced').click();
}

// ---------------------------------------------------------------------
// Oscilloscope : choix de la trace affichée ou d'une période (traces enchaînées)
// ---------------------------------------------------------------------
const OSC_PERIODE_MAX_POINTS = 400000;
const jourIso = (ms) => KCM.fmtTs(ms).slice(0, 10);
/** Début / fin d'une trace : synthèse (cache) ou points chargés, sinon date du nom de fichier. */
function bornesTrace(t) {
    if (t.rows && t.rows.length) return [t.rows[0].ts, t.rows[t.rows.length - 1].ts];
    if (t.summary && Number.isFinite(t.summary.tStart)) return [t.summary.tStart, t.summary.tEnd];
    const k = KCM.fileDateKey(t.name);
    if (!k) return [NaN, NaN];
    const d = Date.UTC(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8), +k.slice(9, 11), +k.slice(11, 13), +k.slice(13, 15));
    return [d, NaN];
}
function renderOscSource() {
    const sel = $('osc-trace');
    if (!sel) return;
    const slot = curSlot();
    const L = slot.traces;
    const lib = (t) => { const [a, b] = bornesTrace(t); return Number.isFinite(a) ? `${KCM.fmtTs(a).slice(0, 16)}${Number.isFinite(b) ? ' → ' + (jourIso(b) === jourIso(a) ? KCM.fmtTs(b).slice(11, 16) : KCM.fmtTs(b).slice(0, 16)) + ` (${KCM.fmtDuration((b - a) / 1000)})` : ''}` : t.name; };
    sel.innerHTML = (app.periode ? `<option value="p" selected>Période du ${app.periode.du} au ${app.periode.au} (${nb(app.periode.n, 'trace')})</option>` : '')
        + L.map((t, i) => `<option value="${i}" ${!app.periode && i === slot.activeTraceIdx ? 'selected' : ''}>${esc(lib(t))}${t.demo ? ' (démo)' : ''}</option>`).join('');
    sel.disabled = !L.length;
    const deb = L.map(t => bornesTrace(t)[0]).filter(Number.isFinite), fin = L.map(t => { const [a, b] = bornesTrace(t); return Number.isFinite(b) ? b : a; }).filter(Number.isFinite);
    const du = $('osc-du'), au = $('osc-au');
    if (deb.length) {
        const min = jourIso(Math.min(...deb)), max = jourIso(Math.max(...fin));
        du.min = au.min = min; du.max = au.max = max;
        if (!du.value || du.value < min || du.value > max) du.value = jourIso(Math.max(...fin) - 86400000) < min ? min : jourIso(Math.max(...fin) - 86400000);
        if (!au.value || au.value < min || au.value > max) au.value = max;
    }
    $('osc-source-info').textContent = !L.length ? '' : (app.periode
        ? `${nb(app.periode.n, 'trace enchaînée', 'traces enchaînées')}, ${nb(app.rows.length, 'point')}${app.periode.tronque ? ` (limité à ${NB_FR(OSC_PERIODE_MAX_POINTS, 0)} points : période raccourcie au ${app.periode.finReelle})` : ''}.`
        : `Trace ${slot.activeTraceIdx + 1} sur ${L.length}.`) + (deb.length ? ` Traces de ${slot.id} : du ${jourIso(Math.min(...deb))} au ${jourIso(Math.max(...fin))}.` : '')
        + ' Les interruptions d\'enregistrement sont resserrées sur l\'axe (repère pointillé avec leur durée).';
}
function choisirTraceOsc(v) { if (v === 'p') return; loadActiveTrace(+v); }
function traceVoisine(sens) {
    const slot = curSlot();
    const k = (app.periode ? 0 : slot.activeTraceIdx) + sens;
    if (k < 0 || k >= slot.traces.length) { showToast(sens > 0 ? 'C\'est la trace la plus ancienne.' : 'C\'est la trace la plus récente.'); return; }
    loadActiveTrace(k);
}
/** Enchaîne les traces de la période choisie (jours inclus) dans l'oscilloscope. */
async function afficherPeriodeOsc() {
    const slot = curSlot();
    const du = $('osc-du').value, au = $('osc-au').value;
    if (!du || !au || au < du) { showToast('Choisissez une date de début et une date de fin (fin après le début).', true); return; }
    const t0 = Date.UTC(+du.slice(0, 4), +du.slice(5, 7) - 1, +du.slice(8, 10)), t1 = Date.UTC(+au.slice(0, 4), +au.slice(5, 7) - 1, +au.slice(8, 10)) + 86400000;
    const choix = slot.traces.filter(t => { const [a, b] = bornesTrace(t); return Number.isFinite(a) && a < t1 && (Number.isFinite(b) ? b : a) >= t0; })
        .sort((x, y) => bornesTrace(x)[0] - bornesTrace(y)[0]);
    if (!choix.length) { showToast(`Aucune trace de ${slot.id} entre le ${du} et le ${au}.`, true); return; }
    const tok = ++app.viewSeq;
    const morceaux = []; let total = 0, tronque = false, n = 0, meta = null;
    busy.start('Lecture des traces de la période…');
    try {
        for (let i = 0; i < choix.length && !tronque; i++) {
            const t = choix[i];
            busy.set(`${slot.id} : ${t.name} (${i + 1} sur ${choix.length})`, ((i + 1) / choix.length) * 100);
            if (!t.rows || !t.rows.length) { try { await ensureTraceLoaded(t); } catch (e) { showToast(e.message, true); continue; } }
            if (tok !== app.viewSeq || slot !== curSlot()) return;
            let r = t.rows.filter(x => x.ts >= t0 && x.ts < t1);
            if (total + r.length > OSC_PERIODE_MAX_POINTS) { r = r.slice(0, OSC_PERIODE_MAX_POINTS - total); tronque = true; }
            if (r.length) { morceaux.push(r); total += r.length; n++; meta = t.meta || meta; }
            if (t !== slot.traces[slot.activeTraceIdx]) releaseRows(t);
        }
    } finally { busy.end(); }
    if (!total) { showToast('Aucun point dans cette période.', true); return; }
    // Fusion chronologique ; un chevauchement entre fichiers ne garde que les points postérieurs au dernier retenu
    const rows = [];
    morceaux.sort((a, b) => a[0].ts - b[0].ts).forEach(m => { for (const x of m) if (!rows.length || x.ts > rows[rows.length - 1].ts) rows.push(x); });
    app.periode = { du, au, n, tronque, finReelle: tronque ? KCM.fmtTs(rows[rows.length - 1].ts).slice(0, 16) : '' };
    app.rows = rows; app.meta = meta;
    app.analysis = KCM.analyzeTrace(rows, meta);
    app.events = app.analysis.events; app.segments = app.analysis.segments;
    app.zoomStartPct = 0; app.zoomEndPct = 100;
    $('zoom-start').value = 0; $('zoom-end').value = 100; $('zoom-range-lbl').textContent = '0 % à 100 %';
    $('trace-period-label').textContent = `Période du ${rows[0].dateStr.slice(0, 16)} au ${rows[rows.length - 1].dateStr.slice(0, 16)} : ${nb(n, 'trace enchaînée', 'traces enchaînées')}, ${nb(rows.length, 'point')}`;
    renderOscSource();
    inspectPoint(Math.min(20, rows.length - 1));
    drawAllCharts();
}

async function loadActiveTrace(idx, skipDiag, tok) {
    if (tok == null) tok = ++app.viewSeq;
    const slot = curSlot();
    const item = slot.traces[idx];
    if (!item) return false;
    if (!item.rows || !item.rows.length) {
        if (!item.driveId) return false;
        busy.start(`Lecture de ${item.name}…`);
        try { await ensureTraceLoaded(item); }
        catch (e) { showToast(e.message, true); return false; }
        finally { busy.end(); }
    }
    if (tok !== app.viewSeq || slot !== curSlot()) return false;
    const prev = slot.traces[slot.activeTraceIdx];
    if (prev && prev !== item && prev.driveId) releaseRows(prev);
    slot.activeTraceIdx = idx;
    app.periode = null;
    app.rows = item.rows;
    app.meta = item.meta;
    app.analysis = KCM.analyzeTrace(item.rows, item.meta);
    item.summary = app.analysis.summary; item.derived = KCM.derive(item.summary);
    app.zoomStartPct = 0; app.zoomEndPct = 100;
    $('zoom-start').value = 0; $('zoom-end').value = 100; $('zoom-range-lbl').textContent = '0 % à 100 %';
    $('meta-badge-source').textContent = item.demo ? `Démonstration${app.demoCas && app.demoCas[app.activeMachineId] ? ' : ' + app.demoCas[app.activeMachineId] : ''}` : (item.driveId ? 'Fichier lu sur Google Drive' : 'Fichier local, non enregistré');
    const r0 = app.rows[0], r1 = app.rows[app.rows.length - 1];
    const m = app.meta;
    $('trace-period-label').textContent = `${item.name} : du ${r0.dateStr.slice(0, 19)} au ${r1.dateStr.slice(0, 19)} (${KCM.fmtDuration((r1.ts - r0.ts) / 1000)}, ${nb(app.rows.length, 'point')}) ; SN ${m.sn}, logiciel ${m.sw}, appareil ${m.dev}${m.horloge ? ` ; horloge du KCM remise à l'heure en cours de fichier (début brut ${m.horloge.debutBrut.slice(0, 16)}, ${nb(m.horloge.lignes, 'ligne recalée', 'lignes recalées')})` : ''}`;
    app.cursorIdx = Math.min(20, app.rows.length - 1);
    majContexte();
    if (!skipDiag) { refreshTubeSummary(slot); refreshActiveDiagnostics(); renderVirtualTree(); renderFleetUI(); }
    renderOscSource();
    inspectPoint(app.cursorIdx);
    drawAllCharts();
    return true;
}

// =====================================================================
// 9. IMPORT DE FICHIERS + AFFECTATION MACHINE + DÉPÔT DRIVE
// =====================================================================
/** Lit les fichiers (et archives ZIP) -> candidats {name, relPath, bytes, kind, parsed, sn, tube} */
async function collectCandidates(fileList, sourceType) {
    const out = [];
    const forcedId = sourceType === 'forced-tube' && app.forcedTargetMachineId ? app.forcedTargetMachineId : null;
    if (sourceType === 'forced-tube') app.forcedTargetMachineId = null;
    const push = async (name, relPath, bytes, zipPath) => {
        const lower = name.toLowerCase();
        if (!name || name.startsWith('.')) return;
        if (/\.(png|jpg|jpeg|webp|bmp|gif)$/.test(lower)) {
            const tubeImg = forcedId || KCM.extractMachineIdFromPath(relPath, null) || (zipPath ? KCM.extractMachineIdFromPath(zipPath, null) : null);
            out.push({ name, relPath, bytes, kind: 'screen', tube: tubeImg, tubeFrom: forcedId ? 'choix' : (tubeImg ? 'dossier' : null) });
            return;
        }
        if (!/\.(txt|tsv|csv|log|json)$/.test(lower)) return;
        const text = KCM.decodeBytes(bytes);
        const kind = KCM.classifyText(name, text);
        const c = { name, relPath, bytes, kind, parsed: null, sn: null, tube: null, error: null };
        if (kind === 'trace') {
            c.parsed = KCM.parseTrace(text, name);
            if (c.parsed.error) { c.error = c.parsed.error; c.kind = 'other'; }
            else c.sn = c.parsed.meta.sn;
        } else if (kind === 'reglages') {
            c.parsed = KCM.parseReglages(text, name);
            if (!c.parsed) { c.error = 'réglages illisibles'; c.kind = 'other'; }
        } else if (kind === 'kgr') {
            c.parsed = KCM.parseKgr(text, name);
            if (!c.parsed) { c.error = 'configuration Modbus illisible'; c.kind = 'other'; }
        } else if (kind === 'history') {
            c.parsed = KCM.parseHistory(text, name);
            c.sn = c.parsed.meta.sn;
            if (!c.parsed.entries.length) { c.error = 'aucun événement reconnu'; c.kind = 'other'; }
        }
        const bySn = c.sn && c.sn !== '-' ? app.snMap[c.sn] : null;
        // Archive ZIP : le chemin de l'archive elle-même (ex. E09/export.zip) sert de repli
        const byPath = KCM.extractMachineIdFromPath(relPath, null) || (zipPath ? KCM.extractMachineIdFromPath(zipPath, null) : null);
        c.tubeFrom = forcedId ? 'choix' : (byPath ? 'dossier' : (bySn ? 'n° de série' : null));
        c.tube = forcedId || byPath || bySn || null;
        out.push(c);
    };
    for (const file of Array.from(fileList)) {
        const relPath = file._customRelPath || file.webkitRelativePath || file.name;
        if (/\.zip$/i.test(file.name)) {
            try {
                const zip = await JSZip.loadAsync(file);
                for (const entry of Object.values(zip.files)) {
                    if (entry.dir) continue;
                    await push(entry.name.split('/').pop(), entry.name, await entry.async('uint8array'), relPath);
                }
            } catch (err) { showToast('Archive ZIP illisible : ' + err.message, true); }
        } else {
            await push(file.name, relPath, new Uint8Array(await file.arrayBuffer()));
        }
    }
    return out;
}

async function handleFileList(fileList, sourceType) {
    if (!fileList || !fileList.length) return;
    busy.start('Lecture des fichiers…');
    let files;
    try { files = await collectCandidates(fileList, sourceType); } finally { busy.end(); }
    if (!files.length) { showToast('Aucun fichier Trace, History ou capture dans la sélection.', true); return; }
    const usable = files.filter(c => c.kind !== 'other');
    const rejected = files.filter(c => c.kind === 'other');
    const raison = (c) => c.name + (c.error ? ` (${c.error})` : ' (format non reconnu)');
    if (!usable.length) { showToast('Aucun fichier exploitable : ' + rejected.map(raison).join(', '), true); return; }
    if (rejected.length) showToast(`${nb(rejected.length, 'fichier ignoré', 'fichiers ignorés')} : ` + rejected.map(raison).join(', '), true);
    const gas = GASBridge.isGasEnv() && droitEcriture();
    const needAssign = usable.some(c => !c.tube);
    if (needAssign || (gas && app.autoUpload)) openUploadModal(usable);
    else await commitCandidates(usable, false);
}

let ouvreurTiroir = null;
function ouvrirTiroir(id) {
    ouvreurTiroir = document.activeElement;
    ['upload-modal', 'settings-modal', 'screen-modal', 'kcm-modal'].forEach(t => { if (t !== id) $(t).hidden = true; });
    const el = $(id);
    el.hidden = false;
    const barre = document.querySelector('.haut');
    el.style.top = barre ? Math.max(0, Math.round(barre.getBoundingClientRect().bottom)) + 'px' : '0px';
    (el.querySelector('header .btn') || el).focus();
}
function fermerTiroir(id) {
    $(id).hidden = true;
    if (ouvreurTiroir && ouvreurTiroir.focus) ouvreurTiroir.focus();
}

const TYPE_FICHIER = { trace: 'Trace', history: 'History', kgr: 'Config. Modbus (KGR)', reglages: 'Réglages doseur', screen: 'Capture', other: 'Non reconnu' };
function openUploadModal(files) {
    app.pending = files.map(c => Object.assign(c, { tube: c.tube || app.activeMachineId, upload: c.kind === 'other' ? false : (c.upload !== undefined ? c.upload : true) }));
    const gas = GASBridge.isGasEnv() && droitEcriture();
    $('upload-modal-title').textContent = gas ? `Ranger ${nb(files.length, 'fichier')} dans Google Drive` : `Affecter ${nb(files.length, 'fichier')} aux machines`;
    $('upload-drive-opts').hidden = !gas;
    $('upload-confirm-btn').textContent = gas ? 'Envoyer vers Drive et analyser' : 'Importer et analyser';
    const opts = (sel) => [1, 2].map(z => `<optgroup label="Zone ${z}">` + MACHINE_IDS.filter(id => KCM.zoneOf(id) === z).map(id => `<option value="${id}" ${id === sel ? 'selected' : ''}>${id}</option>`).join('') + '</optgroup>').join('');
    $('upload-all-tube').innerHTML = '<option value="">Choisir…</option>' + opts(null);
    $('upload-all-tube').value = '';
    $('upload-tbody').innerHTML = app.pending.map((c, i) => {
        const info = c.kind === 'trace' ? `${nb(c.parsed.rows.length, 'point')}, début ${c.parsed.rows[0].dateStr.slice(0, 16)}` : c.kind === 'kgr' ? `${nb(c.parsed.registres.length, 'registre')}${c.parsed.mbtcp ? ', IP ' + esc(c.parsed.mbtcp.ip) : ''}` : c.kind === 'reglages' ? `${nb(c.parsed.n, 'paramètre')}${c.parsed.valeurs.FeederName ? ', ' + esc(c.parsed.valeurs.FeederName) : ''}` : c.kind === 'history' ? nb(c.parsed.entries.length, 'événement') : (c.error ? esc(c.error) : `${NB_FR(Math.round(c.bytes.length / 1024), 0)} Ko`);
        return `<tr>
            <td data-l="Drive"><input type="checkbox" aria-label="Envoyer ${esc(c.name)} vers Drive" ${c.upload ? 'checked' : ''} ${c.kind === 'other' ? 'disabled' : ''} onchange="app.pending[${i}].upload=this.checked"></td>
            <td data-l="Fichier" class="mono" title="${esc(c.relPath)}">${esc(c.name)}</td>
            <td data-l="Type">${TYPE_FICHIER[c.kind] || TYPE_FICHIER.other}</td>
            <td data-l="N° de série" class="mono">${esc(c.sn || '-')}</td>
            <td data-l="Contenu">${info}</td>
            <td data-l="Machine"><select aria-label="Machine pour ${esc(c.name)}" class="${c.tubeFrom ? '' : 'a-verifier'}" onchange="app.pending[${i}].tube=this.value">${opts(c.tube)}</select>
                <span class="attenue">${c.tubeFrom ? 'd\'après le ' + c.tubeFrom : 'à vérifier'}</span></td>
        </tr>`;
    }).join('');
    ouvrirTiroir('upload-modal');
}
function closeUploadModal() { fermerTiroir('upload-modal'); app.pending = []; }
function setAllPendingTube(tube) {
    if (!tube) return;
    app.pending.forEach(c => { c.tube = tube; });
    document.querySelectorAll('#upload-tbody select').forEach(s => { s.value = tube; s.classList.remove('a-verifier'); });
}
async function confirmUpload() {
    const files = app.pending.slice();
    fermerTiroir('upload-modal');
    app.pending = [];
    await commitCandidates(files, GASBridge.isGasEnv() && droitEcriture());
}

/** Intègre les fichiers dans les machines (+ dépôt Drive optionnel), puis relance l'analyse. */
async function commitCandidates(files, uploadToDrive) {
    const touched = new Set();
    const changementsKgr = [];
    let nT = 0, nH = 0, nS = 0, nK = 0, up = 0, dup = 0, maj = 0, upErr = 0;
    const useSub = $('upload-subfolder-chk') && $('upload-subfolder-chk').checked;
    busy.start('Intégration des fichiers…');
    try {
        for (let i = 0; i < files.length; i++) {
            const c = files[i];
            if (c.kind === 'other') continue;
            const slot = app.fleet[c.tube] || curSlot();
            slot.traces = slot.traces.filter(t => !t.demo);
            slot.histories = slot.histories.filter(h => !h.demo);
            let item = null;
            if (c.kind === 'trace') {
                const old = slot.traces.findIndex(t => t.name === c.name);
                c.replaced = old >= 0 ? slot.traces[old] : null;
                item = { name: c.name, path: c.relPath, driveId: old >= 0 ? slot.traces[old].driveId : null, size: c.bytes.length, lazy: false, rows: c.parsed.rows, meta: c.parsed.meta, summary: null };
                computeTraceSummary(item);
                if (old >= 0) slot.traces[old] = item; else slot.traces.push(item);
                KCM.sortFilesNewestFirst(slot.traces);
                slot.activeTraceIdx = slot.traces.indexOf(item);
                nT++;
            } else if (c.kind === 'history') {
                const old = slot.histories.findIndex(h => h.name === c.name);
                c.replaced = old >= 0 ? slot.histories[old] : null;
                item = { name: c.name, path: c.relPath, driveId: old >= 0 ? slot.histories[old].driveId : null, size: c.bytes.length, lazy: false, parsed: c.parsed };
                if (old >= 0) slot.histories[old] = item; else slot.histories.push(item);
                KCM.sortFilesNewestFirst(slot.histories);
                slot.histMerged = null;
                nH++;
            } else if (c.kind === 'kgr') {
                // Une seule configuration par machine : la nouvelle remplace l'ancienne
                const prev = slot.configs[0] || null;
                const avant = prev ? (prev.parsed || await ensureKgrLoaded(slot)) : null;
                c.replaced = prev;
                item = { name: c.name, path: c.relPath, driveId: prev && prev.name === c.name ? prev.driveId : null, size: c.bytes.length, lazy: false, parsed: c.parsed, updated: Date.now() };
                slot.configs = [item];
                if (avant) {
                    const d = KCM.compareKgr(avant, c.parsed);
                    if (d.length) {
                        item.kgrDiff = d;
                        // Ancienne version gardée dans l'historique (sur Drive : archivée dans Config/Historique à l'envoi)
                        slot.configsHist = [Object.assign({}, prev, { parsed: avant, remplaceLe: Date.now(), driveId: null, ancienId: prev.driveId })].concat(slot.configsHist || []);
                        changementsKgr.push({ machine: slot.id, n: d.length, libelles: d.slice(0, 4).map(x => x.libelle) });
                        showToast(`${slot.id} : configuration Modbus modifiée (${nb(d.length, 'différence')}) : ${d.slice(0, 3).map(x => x.libelle).join(', ')}${d.length > 3 ? '…' : ''}`);
                    }
                } else changementsKgr.push({ machine: slot.id, n: 0, nouvelle: true });
                nK++;
            } else if (c.kind === 'reglages') {
                const prev = (slot.reglages || [])[0] || null;
                const avant = prev ? (prev.parsed || await ensureReglagesLoaded(slot)) : null;
                c.replaced = prev;
                item = { name: c.name, path: c.relPath, driveId: prev && prev.name === c.name ? prev.driveId : null, size: c.bytes.length, lazy: false, parsed: c.parsed, updated: Date.now() };
                slot.reglages = [item];
                const quoi = 'Réglages du doseur (LWF_Settings)';
                if (avant) {
                    const d = KCM.compareReglages(avant, c.parsed);
                    if (d.length) {
                        item.kgrDiff = d;
                        slot.reglagesHist = [Object.assign({}, prev, { parsed: avant, remplaceLe: Date.now(), driveId: null, ancienId: prev.driveId })].concat(slot.reglagesHist || []);
                        changementsKgr.push({ machine: slot.id, quoi, n: d.length, libelles: d.slice(0, 4).map(x => x.libelle) });
                        showToast(`${slot.id} : réglages du doseur modifiés (${nb(d.length, 'différence')}) : ${d.slice(0, 3).map(x => x.libelle).join(', ')}${d.length > 3 ? '…' : ''}`);
                    }
                } else changementsKgr.push({ machine: slot.id, quoi, n: 0, nouvelle: true });
                nK++;
            } else if (c.kind === 'screen') {
                item = { name: c.name, path: c.relPath, driveId: null, url: URL.createObjectURL(new Blob([c.bytes])) };
                slot.screens.push(item); nS++;
            }
            touched.add(slot.id);
            if (c.sn && c.sn !== '-' && c.kind !== 'screen') app.snMap[c.sn] = slot.id;
            if (item) { item.kind = c.kind; item.sn = c.sn; item.rawBytes = c.bytes; }
            if (uploadToDrive && c.upload && item) {
                busy.set(`Envoi vers Drive ${i + 1} sur ${files.length} : ${c.name} dans ${slot.id}`, ((i + 1) / files.length) * 100);
                try {
                    const res = await uploadItemToDrive(slot, item, useSub);
                    if (res.status === 'duplicate') dup++; else if (res.status === 'updated') maj++; else up++;
                    reconcilierEnvoi(slot, item, c.replaced, res);
                } catch (e) { upErr++; showToast(`Envoi de ${c.name} impossible : ${e.message}`, true); }
            }
        }
        stock.ecrire('ktron:snMap', JSON.stringify(app.snMap));
    } finally { busy.end(); }

    for (const id of touched) {
        const slot = app.fleet[id];
        await loadTubeHistories(slot);
        refreshTubeSummary(slot);
        if (uploadToDrive && droitEcriture() && slot.tubeSummary && !slot.summaryStale) {
            const sig = tubeSignature(slot);
            GASBridge.call('saveTubeSummary', id, sig, KCM.ANALYSIS_VERSION, slot.tubeSummary)
                .then(() => { app.cache.tubes[id] = { sig, v: KCM.ANALYSIS_VERSION, summary: slot.tubeSummary }; }).catch(() => { });
        }
    }
    const arr = Array.from(touched).sort();
    if (arr.length) await selectMachine(arr.includes(app.activeMachineId) ? app.activeMachineId : arr[0]);
    if (arr.length > 1) switchMainTab('fleet');
    renderFleetUI();
    const parts = [nT ? nb(nT, 'trace') : '', nH ? nb(nH, 'History', 'History') : '', nK ? nb(nK, 'configuration') : '', nS ? nb(nS, 'capture') : ''].filter(Boolean).join(', ');
    showToast(`${arr.join(', ')} : ${parts || 'aucun fichier'} importé${nT + nH + nK + nS > 1 ? 's' : ''}` +
        (uploadToDrive ? `. Drive : ${nb(up, 'fichier envoyé', 'fichiers envoyés', 'aucun fichier envoyé')}${maj ? `, ${nb(maj, 'mis à jour', 'mis à jour')}` : ''}${dup ? `, ${nb(dup, 'déjà présent', 'déjà présents')}` : ''}${upErr ? `, ${nb(upErr, 'échec')}` : ''}` : ''), upErr > 0);
    return { envoyes: up, maj, doublons: dup, echecs: upErr, configs: changementsKgr };
}

/**
 * Met la liste des fichiers de la machine en accord avec la réponse de Drive après un envoi.
 *  - renamed : même nom, contenu différent -> la version précédente (replaced) reste listée ;
 *  - updated : les versions plus petites mises à la corbeille (replacedIds) sont retirées ;
 *  - duplicate d'une version plus longue (contientPlus) : la version de Drive fait foi, la copie courte est retirée ;
 *  - duplicate identique sous un autre nom : une seule entrée, la version remplacée par erreur est remise.
 */
function reconcilierEnvoi(slot, item, replaced, res) {
    if (item.kind === 'reglages') {
        slot.reglages = [item];
        (res && res.archives || []).forEach(a => {
            const h = (slot.reglagesHist || []).find(x => x.ancienId === a.id) || null;
            if (h) { h.driveId = a.id; h.name = a.name; delete h.ancienId; }
            else if (!(slot.reglagesHist || []).some(x => x.driveId === a.id)) slot.reglagesHist = [{ name: a.name, driveId: a.id, parsed: null, kind: 'reglages' }].concat(slot.reglagesHist || []);
        });
        return;
    }
    if (item.kind === 'kgr') {
        slot.configs = [item];
        // Version archivée par le serveur : même fichier Drive, renommé dans Config/Historique
        (res && res.archives || []).forEach(a => {
            const h = (slot.configsHist || []).find(x => x.ancienId === a.id) || null;
            if (h) { h.driveId = a.id; h.name = a.name; delete h.ancienId; }
            else if (!(slot.configsHist || []).some(x => x.driveId === a.id)) slot.configsHist = [{ name: a.name, driveId: a.id, parsed: null, kind: 'kgr' }].concat(slot.configsHist || []);
        });
        return;
    }
    const key = item.kind === 'trace' ? 'traces' : item.kind === 'history' ? 'histories' : null;
    if (!key || !res) return;
    let L = slot[key];
    const actif = key === 'traces' ? L[slot.activeTraceIdx] : null;
    let remplacant = null; // version conservée à la place de l'élément envoyé, s'il est retiré
    const remettre = (x) => { if (x && x !== item && x.driveId && !L.includes(x)) L.push(x); };
    if (res.status === 'renamed') {
        if (replaced && replaced.driveId && replaced.driveId !== res.id) remettre(replaced);
    } else if (res.status === 'updated') {
        const ids = Array.isArray(res.replacedIds) ? res.replacedIds : (res.replacedId ? [res.replacedId] : []);
        L = L.filter(x => x === item || !x.driveId || ids.indexOf(x.driveId) < 0);
        if (replaced && replaced.driveId && replaced.driveId !== res.id && ids.indexOf(replaced.driveId) < 0) remettre(replaced);
    } else if (res.status === 'duplicate') {
        const autre = L.find(x => x !== item && x.driveId === res.id);
        if (res.contientPlus) {
            const cf = app.cache.files[res.id];
            const vrai = autre || (replaced && replaced.driveId === res.id ? replaced : null) || (key === 'traces'
                ? { name: res.name, path: res.name, driveId: res.id, size: res.size, lazy: true, rows: null, kind: 'trace',
                    meta: cf && cf.summary ? { sn: cf.summary.sn, sw: cf.summary.sw, dev: cf.summary.dev, ver: cf.summary.ver } : null,
                    summary: cf && cf.v === KCM.ANALYSIS_VERSION ? cf.summary : null }
                : { name: res.name, path: res.name, driveId: res.id, size: res.size, lazy: true, parsed: null, kind: 'history' });
            remplacant = vrai;
            L = L.filter(x => x !== item);
            if (!L.includes(vrai)) L.push(vrai);
            if (replaced && replaced !== vrai && replaced.driveId && replaced.driveId !== res.id) remettre(replaced);
        } else {
            if (autre) { L = L.filter(x => x !== item); remplacant = autre; }
            if (replaced && replaced.driveId && replaced.driveId !== res.id) remettre(replaced);
        }
    }
    slot[key] = L;
    KCM.sortFilesNewestFirst(L);
    // La trace active reste la même (ou sa version conservée si c'est elle qui a été retirée)
    if (key === 'traces') {
        // Active retirée : élément envoyé -> version conservée ; ancienne version remplacée (updated) -> nouvelle version
        const cible = actif && !L.includes(actif) ? (actif === item ? remplacant : (res.status === 'updated' ? item : null)) : actif;
        const k = cible ? L.indexOf(cible) : -1;
        slot.activeTraceIdx = k >= 0 ? k : 0;
    } else slot.histMerged = null;
}

/** Dépose un fichier (Trace, History, capture) dans le dossier Drive de la machine. */
async function uploadItemToDrive(slot, item, useSub) {
    const bytes = item.rawBytes;
    if (!bytes) throw new Error('contenu brut indisponible');
    const kind = item.kind || 'trace';
    const payload = (kind !== 'screen' && HAS_STREAMS) ? { enc: 'gzip-b64', data: bytesToB64(await gzipBytes(bytes)) } : { enc: 'b64', data: bytesToB64(bytes) };
    const sub = kind === 'kgr' || kind === 'reglages' ? 'Config' : useSub ? (kind === 'trace' ? 'Traces' : kind === 'history' ? 'Histories' : 'Screens') : '';
    const meta = { sn: kind !== 'screen' && item.sn && item.sn !== '-' ? item.sn : '', kind, subFolder: sub };
    if ((kind === 'kgr' || kind === 'reglages') && item.kgrDiff) meta.kgrDiff = item.kgrDiff.slice(0, 300).map(d => ({ libelle: String(d.libelle), a: d.a == null ? null : String(d.a), b: d.b == null ? null : String(d.b) }));
    const res = await GASBridge.call('uploadFileToTube', slot.id, item.name, payload, meta);
    item.driveId = res.id;
    item.name = res.name;
    item.rawBytes = null; // libère la mémoire : relisible depuis Drive
    if (item.sn && item.sn !== '-' && kind !== 'screen') app.snMap[item.sn] = slot.id;
    // Doublon d'une version plus longue : le résumé local (contenu court) ne doit pas être rangé sous l'id du fichier long
    if (kind === 'trace' && item.summary && !(res.status === 'duplicate' && res.contientPlus)) {
        const entry = { fileId: res.id, tube: slot.id, name: item.name, kind: 'trace', v: KCM.ANALYSIS_VERSION, summary: item.summary, derived: KCM.derive(item.summary) };
        GASBridge.call('saveFileSummaries', [entry]).then(() => { app.cache.files[res.id] = { v: entry.v, summary: entry.summary }; }).catch(() => { });
    }
    return res;
}

/** Envoie vers Drive les fichiers importés localement non encore déposés (machine active). */
async function uploadLocalOnly() {
    const slot = curSlot();
    const items = [...slot.traces, ...slot.histories, ...(slot.configs || []), ...(slot.reglages || []), ...slot.screens].filter(x => !x.driveId && !x.demo && x.rawBytes);
    if (!items.length) { showToast('Aucun fichier local à envoyer.'); return; }
    if (!droitEcriture()) { showToast('Lecture seule : votre compte ne peut pas déposer dans le dossier du parc.', true); return; }
    busy.start(`Envoi de ${nb(items.length, 'fichier')} vers Drive…`);
    let ok = 0, ko = 0;
    try {
        for (let i = 0; i < items.length; i++) {
            busy.set(`Envoi ${i + 1} sur ${items.length} : ${items[i].name} dans ${slot.id}`, ((i + 1) / items.length) * 100);
            try { const res = await uploadItemToDrive(slot, items[i], false); reconcilierEnvoi(slot, items[i], null, res); ok++; } catch (e) { ko++; showToast(`Envoi de ${items[i].name} impossible : ${e.message}`, true); }
        }
        stock.ecrire('ktron:snMap', JSON.stringify(app.snMap));
    } finally { busy.end(); }
    refreshTubeSummary(slot);
    if (slot.tubeSummary && !slot.summaryStale) {
        const sig = tubeSignature(slot);
        GASBridge.call('saveTubeSummary', slot.id, sig, KCM.ANALYSIS_VERSION, slot.tubeSummary).then(() => { app.cache.tubes[slot.id] = { sig, v: KCM.ANALYSIS_VERSION, summary: slot.tubeSummary }; }).catch(() => { });
    }
    renderVirtualTree(); renderFleetUI();
    showToast(`Drive : ${nb(ok, 'fichier envoyé', 'fichiers envoyés', 'aucun fichier envoyé')}${ko ? `, ${nb(ko, 'échec')}` : ''}.`, ko > 0);
}

// =====================================================================
// 10. PARC (28 MACHINES), CLASSEMENT PRÉVENTIF, FICHIERS
// =====================================================================
/** Machines (fichiers réels, hors démo) dont le dernier Trace ou History date de plus de `seuil` jours. */
function machinesACollecter(seuil, maintenant) {
    const t0 = (maintenant || new Date()).getTime();
    return MACHINE_IDS.map(id => {
        const m = app.fleet[id];
        // Date du fichier : fin réelle des données d'une trace si elle est connue (le nom peut porter une date
        // fausse quand l'horloge du KCM n'était pas à l'heure), sinon la date du nom
        const dates = [...m.traces, ...m.histories].filter(f => !f.demo).map(f => {
            const k = KCM.fileDateKey(f.name);
            const dn = k ? new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8)).getTime() : NaN;
            const fin = f.summary && Number.isFinite(f.summary.tEnd) ? f.summary.tEnd + new Date(f.summary.tEnd).getTimezoneOffset() * 60000 : NaN;
            return Math.max(Number.isFinite(dn) ? dn : -Infinity, Number.isFinite(fin) ? fin : -Infinity);
        }).filter(Number.isFinite);
        if (!dates.length) return null;
        const jours = Math.floor((t0 - Math.max(...dates)) / 86400000);
        return jours > seuil ? { id, jours } : null;
    }).filter(Boolean);
}

function renderFleetUI() {
    const loaded = MACHINE_IDS.filter(id => slotHasFiles(app.fleet[id]));
    const resumes = loaded.map(id => app.fleet[id].tubeSummary).filter(Boolean);
    const nCrit = resumes.filter(s => s.health === 'crit').length, nWarn = resumes.filter(s => s.health === 'warn').length;
    const stale = loaded.filter(id => !app.fleet[id].tubeSummary || app.fleet[id].summaryStale).length;
    $('fleet-loaded-badge').textContent = loaded.length ? `${loaded.length} sur ${TOTAL_MACHINES} machines avec fichiers` : `Aucune machine avec fichiers (${TOTAL_MACHINES} au parc)`;
    $('badge-fleet-count').textContent = `${loaded.length}/${TOTAL_MACHINES}`;
    $('fleet-resume').textContent = loaded.length
        ? `${nb(nCrit, 'machine critique', 'machines critiques', 'aucune machine critique')}, ${nb(nWarn, 'à surveiller', 'à surveiller', 'aucune à surveiller')} sur ${nb(resumes.length, 'machine analysée', 'machines analysées')}.`
        : 'Aucune machine n\'a encore de fichiers. Importez des exports Trace et History.';
    const bk = $('fleet-kgr');
    if (bk) {
        const cfgs = {};
        MACHINE_IDS.forEach(id => { const c = (app.fleet[id].configs || [])[0]; if (c && c.parsed) cfgs[id] = c.parsed; });
        const k = KCM.fleetKgrChecks(cfgs);
        const regs = {};
        MACHINE_IDS.forEach(id => { const c = (app.fleet[id].reglages || [])[0]; if (c && c.parsed) regs[id] = c.parsed; });
        const kr = KCM.fleetReglagesChecks(regs);
        const er = KCM.ecartsReglagesParc(regs);
        const der = Object.keys(er.parMachine).sort((a, b) => er.parMachine[b].length - er.parMachine[a].length);
        const msgs = (der.length ? [`réglages différents du reste du parc : ${der.map(id => `${id} (${er.parMachine[id].length})`).join(', ')}`] : []).concat(k.ipDoublons.map(d => `adresse IP Modbus ${d.ip} déclarée sur ${d.machines.join(', ')}`)
            .concat(k.atypiques.length ? [`table de registres Modbus différente de la majorité : ${k.atypiques.join(', ')}`] : [])
            .concat(kr.ipDoublons.map(d => `adresse IP de KCM ${d.valeur} réglée sur ${d.machines.join(', ')}`))
            .concat(kr.nomDoublons.map(d => `nom de doseur « ${d.valeur} » sur ${d.machines.join(', ')}`)));
        bk.hidden = !msgs.length;
        bk.innerHTML = msgs.length ? `Configurations KCM : ${esc(msgs.join(' ; '))}. <button class="btn petit" type="button" onclick="ouvrirComparaison('${(k.atypiques[0] || (k.ipDoublons[0] && k.ipDoublons[0].machines[0]) || (kr.ipDoublons[0] && kr.ipDoublons[0].machines[0]) || (kr.nomDoublons[0] && kr.nomDoublons[0].machines[0]) || '')}')">Comparer</button>${der.length ? ' <button class="btn petit" type="button" onclick="ouvrirEcartsReglages()">Voir les écarts de réglages</button>' : ''}` : '';
    }
    const band = $('fleet-bandeau');
    band.hidden = !stale;
    band.textContent = stale ? `${nb(stale, 'machine a', 'machines ont')} des fichiers non encore analysés : lancez « Analyser le parc ».` : '';
    // Sans l'option « Data Logging / Traceability Bundle », le KCM-III ne garde qu'environ 7 jours de traces :
    // au-delà, les fichiers non collectés sont perdus. On signale les machines dont le dernier fichier est ancien.
    const anciennes = machinesACollecter(7);
    const bc = $('fleet-collecte');
    if (bc) {
        bc.hidden = !anciennes.length;
        bc.innerHTML = anciennes.length ? `À collecter : ${anciennes.map(x => lienKcm(x.id)
            ? `<button class="btn petit" type="button" onclick="collecterDepuisKcm('${x.id}')" title="Ouvrir la page du KCM de ${x.id} pour collecter ses fichiers">${x.id} (${nb(x.jours, 'jour', 'jours')})</button>`
            : `${x.id} (${nb(x.jours, 'jour', 'jours')})`).join(' ')}. Dernières données de plus de 7 jours : sans l'option de traçabilité étendue, le KCM ne garde qu'environ 7 jours, les plus anciens sont perdus.` : '';
    }

    const headerSel = $('header-machine-select');
    if (headerSel) headerSel.innerHTML = [1, 2].map(z => `<optgroup label="Zone ${z}">` + MACHINE_IDS.filter(id => KCM.zoneOf(id) === z).map(id => {
        const m = app.fleet[id], s = m.tubeSummary;
        const tag = s ? ` · ${(SANTE[s.health] || SANTE.none)[1]}` : (slotHasFiles(m) ? ' · à analyser' : '');
        return `<option value="${id}" ${id === app.activeMachineId ? 'selected' : ''}>${id}${tag}</option>`;
    }).join('') + '</optgroup>').join('');

    const grid = $('fleet-24-grid');
    const ecartsP = KCM.ecartsParc(MACHINE_IDS.map(m => app.fleet[m].tubeSummary).filter(Boolean));
    const ecartsR = KCM.ecartsReglagesParc(reglagesParc());
    if (grid) grid.innerHTML = [1, 2].map(z => {
        const ids = MACHINE_IDS.filter(id => KCM.zoneOf(id) === z);
        const avec = ids.filter(id => slotHasFiles(app.fleet[id])).length;
        return `<div class="zone-titre"><h2>Zone ${z}</h2><span class="attenue mono">${z === 1 ? 'E01 à E16' : 'E21 à E32'}</span><span class="attenue">${nb(avec, 'machine avec fichiers', 'machines avec fichiers', 'aucune machine avec fichiers')}</span></div>
        <div class="synoptique">${ids.map(id => {
            const aty = (ecartsP.parMachine[id] || []);
            const der = (ecartsR.parMachine[id] || []);
            const m = app.fleet[id], s = m.tubeSummary;
            const cur = id === app.activeMachineId ? ' aria-current="true"' : '';
            if (!slotHasFiles(m)) return `<button class="poste vide-poste" type="button"${cur} onclick="promptImportForMachine('${id}')" aria-label="${id} : aucun fichier, importer"><span class="tete"><span class="code">${id}</span></span><span>Aucun fichier</span><span class="fichiers">Importer</span></button>`;
            return `<button class="poste" type="button"${cur} onclick="selectMachine('${id}'); switchMainTab('diag');">
                <span class="tete"><span class="code">${id}</span>${s ? santeEtat(s.health) : etat('cours', 'À analyser')}</span>
                ${s ? `<dl><dt>GRAV</dt><dd>${fx(s.gravPct, 1, ' %')}</dd><dt>R² min</dt><dd>${fx(s.r2Min, 3)}</dd><dt>Score</dt><dd>${NB_FR(s.score, 1)}</dd></dl>` : ''}
                ${der.length ? `<span class="fichiers" title="${esc(der.slice(0, 8).map(x => `${x.libelle} : ${x.valeur} (parc ${x.majorite})`).join(' ; '))}">Réglages ≠ parc : ${nb(der.length, 'écart')}${der.some(x => x.important) ? ` (dont ${nb(der.filter(x => x.important).length, 'important', 'importants')})` : ''}</span>` : ''}
                ${aty.length ? `<span class="fichiers" title="${esc(aty.map(a => `${a.libelle} : ${NB_FR(a.valeur, a.dec)} (médiane ${NB_FR(a.mediane, a.dec)})`).join(' ; '))}">Atypique vs parc : ${esc(aty.slice(0, 2).map(a => a.libelle).join(', '))}${aty.length > 2 ? '…' : ''}</span>` : ''}
                ${app.demoCas && app.demoCas[id] && m.traces.concat(m.histories).some(f => f.demo) ? `<span class="fichiers">Démo : ${esc(app.demoCas[id])}</span>` : ''}
                <span class="fichiers">${nb(m.traces.length, 'trace')}, ${nb(m.histories.length, 'History', 'History')}${m.screens.length ? ', ' + nb(m.screens.length, 'capture') : ''}${m.summaryStale && s ? ' ; synthèse partielle' : ''}</span>
            </button>`;
        }).join('')}</div>`;
    }).join('');

    // Classement préventif (Détecteur 5)
    const pr = $('priority-tbody');
    const ranked = loaded.map(id => app.fleet[id].tubeSummary ? Object.assign({ id }, app.fleet[id].tubeSummary) : null).filter(Boolean).sort((a, b) => b.score - a.score);
    if (pr) pr.innerHTML = !ranked.length ? '<tr><td colspan="9"><p class="vide">Pas encore de classement : lancez « Analyser le parc ».</p></td></tr>'
        : ranked.map((s, k) => {
            const top = s.findings.filter(f => f.sev !== 'ok').slice(0, 2);
            const h = s.hist || {};
            return `<tr>
                <td data-l="Rang" class="num">${k + 1}</td>
                <td data-l="Machine"><span class="mono">${s.id}</span>&nbsp;<span class="attenue">Z${KCM.zoneOf(s.id)}</span></td>
                <td data-l="Score" class="num" title="${esc(Object.entries(s.scoreBreakdown || {}).map(([a, b]) => a + ' ' + b).join(', '))}">${NB_FR(s.score, 1)}</td>
                <td data-l="État">${santeEtat(s.health)}</td>
                <td data-l="Constats">${top.map(f => `<div><span class="mono">${esc(f.det)}</span> ${esc(f.title)}</div>`).join('') || '<span class="attenue">aucun</span>'}</td>
                <td data-l="Pics PERT" class="num">${NB_FR(s.pert200, 0)}</td>
                <td data-l="Alarmes 53 / 54" class="num">${h.a53 != null ? h.a53 : '-'} / ${h.a54 != null ? h.a54 : '-'}</td>
                <td data-l="CalibCorr" class="num">${h.calibCorrLast != null ? fx(h.calibCorrLast, 1) + unite('%') : '-'}</td>
                <td class="action"><button class="btn petit discret" type="button" onclick="selectMachine('${s.id}'); switchMainTab('diag');">Ouvrir</button></td>
            </tr>`;
        }).join('');

    renderRemplissagesParc(ranked);

    // Comparaison inter-machines du FeedFactor (D3)
    const ffBox = $('ff-fleet-box');
    if (ffBox) {
        const r = KCM.fleetFeedFactorOutliers(ranked);
        ffBox.innerHTML = r.devs.length < 4
            ? `D3, FeedFactor inter-machines : comparaison possible à partir de 4 machines analysées avec History (${nb(r.devs.length, 'machine', 'machines', 'aucune')} pour l'instant).`
            : `D3, FeedFactor inter-machines : écart médian AveFF/IFF du parc ${sgn(r.median, 1, ' %')}, dispersion ${fx(r.mad, 1, ' %')}. ` +
            (r.outliers.length ? 'Machines atypiques : ' + r.outliers.map(o => `<button class="btn petit discret" type="button" onclick="selectMachine('${o.tube}')">${o.tube} (${sgn(o.dev, 1, ' %')})</button>`).join(' ') : 'aucune machine atypique.');
    }

    const tbody = $('fleet-compare-tbody');
    if (tbody) tbody.innerHTML = !loaded.length ? '<tr><td colspan="15"><p class="vide">Aucune machine avec fichiers.</p></td></tr>'
        : loaded.map(id => {
            const m = app.fleet[id], s = m.tubeSummary, h = s && s.hist || {};
            const ligne = id === app.activeMachineId ? ' class="choisie"' : '';
            return `<tr${ligne}>
                <td data-l="Machine"><span class="mono">${id}</span>&nbsp;<span class="attenue">Z${KCM.zoneOf(id)}</span></td>
                <td data-l="N° de série" class="mono">${s ? esc(s.sn) : '-'}</td>
                <td data-l="Dernière donnée" class="mono">${s && Number.isFinite(s.tEnd) ? KCM.fmtTs(s.tEnd).slice(0, 10) : '-'}</td>
                <td data-l="GRAV" class="num">${s ? fx(s.gravPct, 1) + unite('%') : '-'}</td>
                <td data-l="Bilan masse" class="num">${s && s.depErrPct != null ? sgn(s.depErrPct, 2) + unite('%') : '-'}</td>
                <td data-l="R² min" class="num">${s ? fx(s.r2Min, 4) : '-'}</td>
                <td data-l="σ arrêt" class="num">${s && s.noiseMaxG != null ? fx(s.noiseMaxG, 1) + unite('g') : '-'}</td>
                <td data-l="Dérive" class="num">${s && s.driftMaxGmin != null ? fx(s.driftMaxGmin, 1) + unite('g/min') : '-'}</td>
                <td data-l="CalibCorr" class="num">${h.calibCorrLast != null ? fx(h.calibCorrLast, 1) + unite('%') : '-'}</td>
                <td data-l="Vis" class="num">${s && s.avgDrv != null ? fx(s.avgDrv, 1) + unite('%') : '-'}</td>
                <td data-l="PERT / A53 / A54" class="num">${s ? `${s.pert200} / ${h.a53 != null ? h.a53 : '-'} / ${h.a54 != null ? h.a54 : '-'}` : '-'}</td>
                <td data-l="Arrêts" class="num">${s ? `${s.stops} (${s.microStops} micro)` : '-'}</td>
                <td data-l="Après vidange" class="num">${s && s.zero && s.zero.last != null ? fx(s.zero.last, 3) + unite('kg') : '-'}</td>
                <td data-l="CatchTest" class="num">${s && s.catchTest ? sgn(s.catchTest.errPct, 2) + unite('%') : '-'}</td>
                <td data-l="État">${santeEtat(s ? s.health : 'none')}</td>
            </tr>`;
        }).join('');
}

// ---------------------------------------------------------------------
// Comparaison de deux machines (indicateurs + configuration Modbus KGR)
// ---------------------------------------------------------------------
async function ouvrirComparaison(idA) {
    const avec = MACHINE_IDS.filter(id => app.fleet[id].tubeSummary || (app.fleet[id].configs || []).length || (app.fleet[id].reglages || []).length);
    const a = idA && MACHINE_IDS.includes(idA) ? idA : (avec.includes(app.activeMachineId) ? app.activeMachineId : (avec[0] || app.activeMachineId));
    const b = avec.find(id => id !== a) || MACHINE_IDS.find(id => id !== a);
    const opts = (sel) => [1, 2].map(z => `<optgroup label="Zone ${z}">` + MACHINE_IDS.filter(id => KCM.zoneOf(id) === z)
        .map(id => `<option value="${id}" ${id === sel ? 'selected' : ''}>${id}${avec.includes(id) ? '' : ' (sans données)'}</option>`).join('') + '</optgroup>').join('');
    $('cmp-a').innerHTML = opts(a); $('cmp-b').innerHTML = opts(b);
    ouvrirTiroir('compare-modal');
    await rendreComparaison();
}
async function rendreComparaison() {
    const ida = $('cmp-a').value, idb = $('cmp-b').value;
    const sa = app.fleet[ida], sb = app.fleet[idb];
    $('cmp-resume').textContent = 'Lecture des configurations…';
    const [ka, kb, ra, rb] = await Promise.all([ensureKgrLoaded(sa), ensureKgrLoaded(sb), ensureReglagesLoaded(sa), ensureReglagesLoaded(sb)]);
    const r = KCM.compareTubes({ tube: sa.tubeSummary, kgr: ka, reglages: ra }, { tube: sb.tubeSummary, kgr: kb, reglages: rb });
    const seul = $('cmp-ecarts').checked;
    $('cmp-th-a').textContent = ida; $('cmp-th-b').textContent = idb;
    const fmt = (v, d) => v == null ? '-' : NB_FR(v, d);
    let groupe = '';
    $('cmp-tbody').innerHTML = r.lignes.filter(l => !seul || l.alerte).map(l => {
        const g = l.groupe !== groupe ? (groupe = l.groupe, `<tr><th colspan="4" scope="rowgroup">${esc(l.groupe)}</th></tr>`) : '';
        const ca = l.texte ? santeEtat(l.a) : fmt(l.a, l.dec), cb = l.texte ? santeEtat(l.b) : fmt(l.b, l.dec);
        const ec = l.texte ? (l.a === l.b ? '=' : '≠') : (l.ecart == null ? '-' : (l.ecart > 0 ? '+' : '') + NB_FR(l.ecart, l.dec));
        return `${g}<tr><td data-l="Indicateur">${esc(l.libelle)}</td><td data-l="${ida}" class="num">${ca}</td><td data-l="${idb}" class="num">${cb}</td>
            <td data-l="Écart" class="num">${l.alerte ? etat('res', ec) : esc(ec)}${l.seuil ? ` <small class="attenue">${esc(l.seuil)}</small>` : ''}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="vide">Aucun écart au-delà des seuils.</td></tr>';
    const titre = (t, det) => { const f = ((t && t.findings) || []).find(x => x.det === det); return f ? f.title : det; };
    const seuls = [...r.seulA.map(d => `${ida} seulement : ${titre(sa.tubeSummary, d)}`), ...r.seulB.map(d => `${idb} seulement : ${titre(sb.tubeSummary, d)}`)];
    const sansAnalyse = [!sa.tubeSummary ? ida : '', !sb.tubeSummary ? idb : ''].filter(Boolean);
    $('cmp-resume').textContent = `${nb(r.ecarts, 'écart', 'écarts', 'aucun écart')} au-delà des seuils` +
        (seuls.length ? `. Constats propres à une machine : ${seuls.join(' ; ')}` : '') +
        (sansAnalyse.length ? `. Pas encore d'analyse pour ${sansAnalyse.join(' et ')} : lancez « Analyser le parc ».` : '.');
    const kz = $('cmp-kgr');
    if (!r.kgrA || !r.kgrB) {
        const manque = [!r.kgrA ? ida : '', !r.kgrB ? idb : ''].filter(Boolean).join(' et ');
        kz.innerHTML = `<p class="vide">Pas de fichier KGR_BuiltIn pour ${manque}. Il est récupéré à chaque collecte depuis le KCM (ou importez-le).</p>`;
    } else if (!r.kgr.length) {
        kz.innerHTML = `<p>${etat('ok', 'Identiques')} ${nb(ka.registres.length, 'registre')}, liaison série ${esc(ka.serie || '-')}.</p>`;
    } else {
        kz.innerHTML = `<table class="tableau empilable"><thead><tr><th scope="col">Paramètre ou registre</th><th scope="col">${ida}</th><th scope="col">${idb}</th></tr></thead><tbody>` +
            r.kgr.slice(0, 200).map(d => `<tr><td data-l="Paramètre">${esc(d.libelle)}</td><td data-l="${ida}" class="mono">${esc(d.a == null ? '-' : String(d.a))}</td><td data-l="${idb}" class="mono">${esc(d.b == null ? '-' : String(d.b))}</td></tr>`).join('') +
            `</tbody></table>${r.kgr.length > 200 ? `<p class="attenue">${nb(r.kgr.length - 200, 'différence supplémentaire', 'différences supplémentaires')} non affichées.</p>` : ''}`;
    }
    const rz = $('cmp-reglages');
    if (rz) {
        if (!r.reglagesA || !r.reglagesB) {
            const manque = [!r.reglagesA ? ida : '', !r.reglagesB ? idb : ''].filter(Boolean).join(' et ');
            rz.innerHTML = `<p class="vide">Pas de fichier LWF_Settings.json pour ${manque}. Il est récupéré à chaque collecte depuis le KCM (ou importez-le).</p>`;
        } else if (!r.reglages.length) rz.innerHTML = `<p>${etat('ok', 'Identiques')} ${nb(ra.n, 'paramètre')}.</p>`;
        else rz.innerHTML = `<p class="attenue">${nb(r.reglages.length, 'réglage différent', 'réglages différents')} ; en gras, ceux qui agissent sur le dosage (étalonnage, régulation, remplissage, alarmes).</p><table class="tableau empilable"><thead><tr><th scope="col">Réglage</th><th scope="col">${ida}</th><th scope="col">${idb}</th></tr></thead><tbody>` +
            r.reglages.slice(0, 200).map(d => `<tr><td data-l="Réglage">${d.important ? '<b>' + esc(d.libelle) + '</b>' : esc(d.libelle)}</td><td data-l="${ida}" class="mono">${esc(String(d.a))}</td><td data-l="${idb}" class="mono">${esc(String(d.b))}</td></tr>`).join('') +
            `</tbody></table>${r.reglages.length > 200 ? `<p class="attenue">${nb(r.reglages.length - 200, 'différence supplémentaire', 'différences supplémentaires')} non affichées.</p>` : ''}`;
    }
}

function renderVirtualTree() {
    const container = $('virtual-tree');
    if (!container) return;
    const slot = curSlot();
    const src = (f) => f.demo ? 'démonstration' : (f.driveId ? 'Drive' : 'local');
    const traces = slot.traces.map((t, i) => `<button class="rangee fichier" type="button" ${i === slot.activeTraceIdx ? 'aria-current="true"' : ''} onclick="loadActiveTrace(${i})">
        <span class="code">Trace</span><span class="libelle">${esc(t.name)}<small>${t.rows && t.rows.length ? nb(t.rows.length, 'point') : 'non chargée'}, ${src(t)}</small></span></button>`).join('');
    const hist = slot.histories.map((h, i) => `<button class="rangee fichier" type="button" ${i === slot.histView ? 'aria-current="true"' : ''} onclick="loadActiveHistory(${i}); switchMainTab('events'); switchEventsSubMode('histories');">
        <span class="code">History</span><span class="libelle">${esc(h.name)}<small>${h.parsed ? nb(h.parsed.entries.length, 'événement') : 'non chargé'}, ${src(h)}</small></span></button>`).join('');
    const cfg = (slot.configs || []).map(c => `<button class="rangee fichier" type="button" onclick="ouvrirConfig('${slot.id}')">
        <span class="code">Config</span><span class="libelle">${esc(c.name)}<small>${c.parsed ? nb(c.parsed.registres.length, 'registre') + (c.parsed.mbtcp ? ', IP ' + esc(c.parsed.mbtcp.ip) : '') : 'non chargée'}, ${src(c)}${(slot.configsHist || []).length ? `, ${nb(slot.configsHist.length, 'modification')}` : ''}</small></span></button>`).join('');
 + (slot.reglages || []).map(c => `<button class="rangee fichier" type="button" onclick="ouvrirConfig('${slot.id}')">
        <span class="code">Réglages</span><span class="libelle">${esc(c.name)}<small>${c.parsed ? nb(c.parsed.n, 'paramètre') + (c.parsed.valeurs.FeederName ? ', ' + esc(c.parsed.valeurs.FeederName) : '') : 'non chargés'}, ${src(c)}${(slot.reglagesHist || []).length ? `, ${nb(slot.reglagesHist.length, 'modification')}` : ''}</small></span></button>`).join('');
    const caps = slot.screens.length ? `<button class="rangee fichier" type="button" onclick="switchMainTab('screens')"><span class="code">Captures</span><span class="libelle">${nb(slot.screens.length, 'capture')}</span></button>` : '';
    const locaux = slot.traces.concat(slot.histories, slot.configs || [], slot.reglages || [], slot.screens).filter(f => !f.driveId && !f.demo && f.rawBytes).length;
    container.innerHTML = (traces + hist + cfg + caps) || `<p class="vide">Aucun fichier pour ${app.activeMachineId}. <button class="btn petit" type="button" onclick="promptImportForMachine('${app.activeMachineId}')">Importer pour ${app.activeMachineId}</button>${lienKcm(app.activeMachineId) ? ` <button class="btn petit" type="button" onclick="collecterDepuisKcm('${app.activeMachineId}')">Collecter depuis le KCM</button>` : ''}</p>`;
    if (locaux && GASBridge.isGasEnv()) container.innerHTML += `<div class="rangee"><span class="libelle">${nb(locaux, 'fichier local non envoyé', 'fichiers locaux non envoyés')}</span><button class="btn petit" type="button" onclick="uploadLocalOnly()">Envoyer vers Drive</button></div>`;
    $('badge-screen-count').textContent = slot.screens.length;
}

function renderScreenshotsAndIconsTab() {
    const slot = curSlot();
    const gal = $('screenshots-gallery');
    if (!gal) return;
    gal.innerHTML = !slot.screens.length
        ? `<p class="vide">Aucune capture pour ${app.activeMachineId}. Utilisez « Ajouter des captures » ou déposez des images dans le dossier de la machine.</p>`
        : slot.screens.map((s, idx) => `<figure>
            <button type="button" onclick="openScreenModal(${idx})" aria-label="Agrandir ${esc(s.name)}">${s.url ? `<img src="${s.url}" alt="">` : 'Lecture sur Drive…'}</button>
            <figcaption>${esc(s.name)}</figcaption></figure>`).join('');
    if (app.activeTab === 'screens') loadLazyScreens(slot);
}
let screensLoading = false;
async function loadLazyScreens(slot) {
    if (screensLoading || !GASBridge.isGasEnv()) return;
    const todo = slot.screens.filter(s => !s.url && s.driveId);
    if (!todo.length) return;
    screensLoading = true;
    try {
        for (const s of todo) {
            try { s.url = await GASBridge.call('getDriveImageDataUrl', s.driveId); } catch (e) { s.url = ''; showToast(e.message, true); break; }
            if (slot === curSlot()) renderScreenshotsAndIconsTab();
        }
    } finally { screensLoading = false; }
}
function openScreenModal(idx) {
    const s = curSlot().screens[idx];
    if (!s) return;
    $('screen-modal-title').textContent = `${app.activeMachineId} : ${s.name}`;
    $('screen-modal-img').src = s.url || '';
    ouvrirTiroir('screen-modal');
    if (!s.url && s.driveId) GASBridge.call('getDriveImageDataUrl', s.driveId).then(u => { s.url = u; $('screen-modal-img').src = u; }).catch(e => showToast(e.message, true));
}
function closeScreenModal() { fermerTiroir('screen-modal'); }

const VUES = { fleet: 'Synoptique du parc', diag: 'Diagnostic', oscillo: 'Oscilloscope', remplissages: 'Remplissages', depesage: 'Métrologie balance', events: 'Journal', screens: 'Captures' };
function switchMainTab(tab) {
    if (!VUES[tab]) tab = 'diag';
    app.activeTab = tab;
    Object.keys(VUES).forEach(t => {
        const view = $('view-' + t), lien = $('mtab-' + t);
        if (view) view.hidden = t !== tab;
        if (lien) { if (t === tab) lien.setAttribute('aria-current', 'page'); else lien.removeAttribute('aria-current'); }
    });
    $('fil-vue').textContent = VUES[tab];
    $('fil-machine').hidden = tab === 'fleet';
    $('fil-machine').nextElementSibling.hidden = tab === 'fleet';
    if (tab === 'screens') renderScreenshotsAndIconsTab();
    if (tab === 'events') renderHistoriesPanel();
    setTimeout(drawAllCharts, 20);
}

// =====================================================================
// 11. PARAMÈTRES DRIVE (mode Apps Script)
// =====================================================================
function openSettings() { renderSettings(); ouvrirTiroir('settings-modal'); }
function closeSettings() { fermerTiroir('settings-modal'); }
function renderSettings() {
    const c = app.config;
    if (!$('settings-modal')) return;
    $('set-root-link').textContent = c ? c.rootName : '-';
    $('set-root-link').href = c ? c.rootUrl : '#';
    $('set-sheet-link').hidden = !(c && c.sheetUrl);
    if (c && c.sheetUrl) $('set-sheet-link').href = c.sheetUrl;
    $('set-user').textContent = c && c.user ? c.user : 'non communiqué par Google';
    $('set-role').textContent = c ? libelleRole() : '-';
    $('set-admins').textContent = c && c.admins && c.admins.length ? c.admins.join(', ') : '-';
    $('set-admins-input').value = c && c.admins ? c.admins.join(', ') : '';
    $('set-app-url').value = (c && c.appUrl) || '';
    $('set-app-url').placeholder = 'Lien disponible une fois l\'app déployée (URL en /exec)';
    appliquerDroits();
    $('set-autoupload').checked = app.autoUpload;
    const entries = Object.entries(app.snMap || {});
    $('set-snmap').innerHTML = entries.length ? entries.sort((a, b) => a[1].localeCompare(b[1])).map(([sn, t]) => `<span class="mono">${esc(sn)} → ${esc(t)}</span>`).join(' ; ') : '<span class="attenue">Aucune association pour l\'instant.</span>';
}
function toggleAutoUpload(v) { app.autoUpload = !!v; stock.ecrire('ktron:autoUpload', v ? '1' : '0'); }
async function saveRootFolder() {
    const v = $('set-root-input').value.trim();
    if (!v) return;
    busy.start('Changement du dossier racine…');
    try { app.config = await GASBridge.call('setRootFolder', v); renderSettings(); await GASBridge.syncFromDrive(true); showToast('Dossier racine mis à jour.'); }
    catch (e) { showToast(e.message, true); } finally { busy.end(); }
}
async function saveAdmins() {
    const v = $('set-admins-input').value.trim();
    if (!v) { showToast('Indiquer au moins une adresse e-mail.', true); return; }
    busy.start('Mise à jour des administrateurs…');
    try { app.config = await GASBridge.call('setAdmins', v); renderSettings(); majEtatSysteme(); showToast('Administrateurs : ' + app.config.admins.join(', ')); }
    catch (e) { showToast(e.message, true); } finally { busy.end(); }
}
async function copierLienApp() {
    const v = $('set-app-url').value;
    if (!v) { showToast('Lien indisponible : ouvrez l\'app depuis son URL de déploiement (/exec).', true); return; }
    try { await navigator.clipboard.writeText(v); showToast('Lien de l\'app copié.'); }
    catch (e) { $('set-app-url').select(); showToast('Copie bloquée par le navigateur : le lien est sélectionné, faites Ctrl+C.', true); }
}
async function initFolders() {
    busy.start('Création des dossiers machines…');
    try { const r = await GASBridge.call('initFleetFolders'); showToast(r.created.length ? `Dossiers créés : ${r.created.join(', ')}` : 'Les 28 dossiers existent déjà.'); await GASBridge.syncFromDrive(true); }
    catch (e) { showToast(e.message, true); } finally { busy.end(); }
}

// =====================================================================
// 12. EXPORTS
// =====================================================================
/**
 * Enregistre un fichier pour l'utilisateur : capacité « downloads » quand la page est un artefact Claude
 * (confirmation de l'utilisateur), sinon lien de téléchargement classique (navigateur, Apps Script).
 */
let capaTelechargement;
async function capaciteTelechargement() {
    if (capaTelechargement !== undefined) return capaTelechargement;
    capaTelechargement = (window.claude && typeof window.claude.use === 'function') ? await window.claude.use('downloads').catch(() => null) : null;
    return capaTelechargement;
}
async function enregistrerFichier(nom, blob) {
    const d = await capaciteTelechargement();
    if (d) {
        try { await d.save({ filename: nom, data: blob }); return true; }
        catch (e) {
            if (e && e.code === 'declined') return false;
            showToast('Téléchargement impossible ici : ' + ((e && e.message) || e), true);
            return false;
        }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click();
    return true;
}

async function downloadFolderTemplateZip() {
    if (typeof JSZip === 'undefined') return;
    const zip = new JSZip();
    const root = zip.folder('Parc_KTron_Z1-01-16_Z2-21-32');
    for (const id of MACHINE_IDS) root.folder(id).file('LISEZMOI.txt', `Machine ${id} (zone ${KCM.zoneOf(id)}) : déposez ici Trace_*_LWF.txt, History_*.txt et captures (à plat ou dans Traces/, Histories/, Screens/).`);
    const blob = await zip.generateAsync({ type: 'blob' });
    if (await enregistrerFichier('Modele_Parc_KTron_28_machines.zip', blob)) showToast('Modèle d\'arborescence téléchargé (28 dossiers).');
}

// ---------------------------------------------------------------------
// Rapport d'audit par machine (HTML interactif, PDF, Google Doc, Google Sheet, JSON)
// ---------------------------------------------------------------------
function ouvrirRapport(pre) {
    const gas = GASBridge.isGasEnv();
    const analysees = MACHINE_IDS.filter(id => app.fleet[id].tubeSummary);
    const opts = [1, 2].map(z => `<optgroup label="Zone ${z}">` + MACHINE_IDS.filter(id => KCM.zoneOf(id) === z)
        .map(id => `<option value="${id}" ${id === app.activeMachineId ? 'selected' : ''}>${id}${app.fleet[id].tubeSummary ? ' · ' + (SANTE[app.fleet[id].tubeSummary.health] || SANTE.none)[1] : slotHasFiles(app.fleet[id]) ? ' · à analyser' : ' · sans données'}</option>`).join('') + '</optgroup>').join('');
    $('rapport-machine').innerHTML = `<option value="PARC">Synthèse du parc : un document pour tout le parc (HTML + PDF)</option><option value="*">Rapport de chaque machine analysée (${analysees.length})</option>` + opts;
    $('rapport-machine').value = pre === 'PARC' ? 'PARC' : app.activeMachineId;
    $('rapport-machine').onchange = majChoixRapport;
    majChoixRapport();
    const ecrit = gas && droitEcriture();
    document.querySelectorAll('[data-rapport-gas]').forEach(l => { const i = l.querySelector('input'); i.disabled = !ecrit; l.classList.toggle('attenue', !ecrit); });
    $('rapport-pdf-note').textContent = ecrit ? '(rangé dans Drive)' : '(fenêtre d\'impression du navigateur : « Enregistrer au format PDF »)';
    $('rapport-dest').textContent = ecrit ? 'HTML, PDF et Google Sheet : dossier Drive de la machine (sous-dossier Rapports), avec le fichier de suivi Suivi_<machine>. Google Doc : un document par machine dans le dossier « Synthèse machines » à la racine du parc, chaque rapport ajouté à la suite, avec une version texte pour une IA. Le HTML est aussi téléchargé ; le JSON reste local.'
        : gas ? 'Lecture seule : Google Doc et Google Sheet réservés aux comptes Éditeur du dossier du parc.' : 'Mode local : Google Doc et Google Sheet disponibles dans l\'app déployée sur Google Apps Script.';
    $('rapport-resultats').innerHTML = '';
    ouvrirTiroir('rapport-modal');
}

/** Test de création d'un Google Doc : affiche le message exact de Google en cas de refus. */
async function testerGoogleDocs() {
    const out = $('rapport-resultats');
    busy.start('Test de création d\'un Google Doc…');
    try {
        const r = await GASBridge.call('testerGoogleDocs');
        out.innerHTML = `<li>${r.ok ? etat('ok', 'Google Docs OK') + ' Création et suppression d\'un document de test réussies : le format Google Doc doit fonctionner.' : etat('nok', 'Google Docs refusé') + ' Message de Google : <span class="mono">' + esc(r.detail) + '</span>. ' + esc(r.conseil || '')}</li>`;
    } catch (e) { out.innerHTML = `<li>${etat('nok', 'Échec du test')} ${esc(e.message)}</li>`; }
    finally { busy.end(); }
}

/** Synthèse du parc : formats imposés (HTML + PDF), texte adapté. */
function majChoixRapport() {
    const parc = $('rapport-machine').value === 'PARC';
    document.querySelector('.choix-format').hidden = parc;
    $('rapport-intro').textContent = parc
        ? 'Tout le parc dans un document : classement des priorités, priorités métrologie, plan d\'intervention global, constats par occurrence, dosage, remplissages, détecteurs balance D1 à D5, dérives, perturbations, alarmes, réglages KCM différents du parc, écarts à la médiane, couverture des données et seuils.'
        : 'Synthèse, constats, plan d\'action, fiche de vie, indicateurs comparés au parc, CatchTests et configuration Modbus de la machine.';
    if (parc) $('rapport-dest').textContent = GASBridge.isGasEnv() && droitEcriture()
        ? 'Rapport HTML (téléchargé, et copié dans Drive) et PDF, rangés dans le dossier « Synthèse machines » à la racine du parc, avec le fichier de suivi Suivi_Parc et une version texte pour une IA (Synthese_Parc.md, synthèses successives).'
        : 'Rapport HTML téléchargé ; PDF par la fenêtre d\'impression du navigateur (« Enregistrer au format PDF »).';
}

/** Charge les réglages (LWF_Settings) et configurations Modbus (KGR) de toutes les machines : comparaison du parc. */
async function chargerConfigsParc() {
    for (const id of MACHINE_IDS) {
        const sl = app.fleet[id];
        if ((sl.reglages || []).length) await ensureReglagesLoaded(sl);
        if ((sl.configs || []).length) await ensureKgrLoaded(sl);
    }
}
function reglagesParc() {
    const regs = {};
    MACHINE_IDS.forEach(m => { const c = (app.fleet[m].reglages || [])[0]; if (c && c.parsed) regs[m] = c.parsed; });
    return regs;
}

/** Contexte de la synthèse du parc. */
async function contexteParc() {
    await chargerConfigsParc();
    for (const id of MACHINE_IDS) { const sl = app.fleet[id]; if (!sl.tubeSummary && slotHasFiles(sl)) refreshTubeSummary(sl); }
    const parc = MACHINE_IDS.map(m => app.fleet[m].tubeSummary).filter(Boolean);
    const cfgs = {};
    MACHINE_IDS.forEach(m => { const c = (app.fleet[m].configs || [])[0]; if (c && c.parsed) cfgs[m] = c.parsed; });
    return {
        regs: reglagesParc(), cfgs,
        croisees: KCM.fleetCrossDisturbances(parc.map(s => ({ tube: s.tube, refillTs: s.refillTs || '', pertTs: s.pertTs || '', refillSpans: s.refillSpans, pertSpans: s.pertSpans, tStart: s.tStart, tEnd: s.tEnd }))),
        avecFichiers: MACHINE_IDS.filter(id => slotHasFiles(app.fleet[id])), aCollecter: machinesACollecter(7), genereLe: Date.now()
    };
}

/** Synthèse du parc : HTML interactif (téléchargé + copie Drive) et PDF (Drive, ou impression en local). */
async function genererSyntheseParc() {
    const sortie = $('rapport-resultats');
    sortie.innerHTML = '';
    const drive = GASBridge.isGasEnv() && droitEcriture();
    const lienDe = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
    $('btn-rapport').disabled = true;
    busy.start('Synthèse du parc : lecture des réglages des machines…');
    try {
        const m = KCM.rapportParc(MACHINE_IDS.map(id => app.fleet[id].tubeSummary).filter(Boolean), await contexteParc());
        busy.set('Synthèse du parc : rapport HTML…', 40);
        const html = KCM.rapportHtml(m, { interactif: true });
        const liens = [];
        if (await enregistrerFichier(m.nomFichier + '.html', new Blob([html], { type: 'text/html' }))) liens.push(esc(m.nomFichier + '.html') + ' téléchargé');
        if (drive) {
            try { const r = await GASBridge.call('genererRapportAudit', m, 'html', html); liens.push(lienDe(r.url, 'copie HTML dans Drive')); if (r.suivi) liens.push(lienDe(r.suivi, 'fichier de suivi')); }
            catch (e) { liens.push('copie HTML dans Drive impossible : ' + esc(e.message)); }
            busy.set('Synthèse du parc : PDF…', 70);
            try { const r = await GASBridge.call('genererRapportAudit', m, 'pdf', KCM.rapportHtml(m)); liens.push(lienDe(r.url, 'PDF dans Drive')); if (r.texteIa) liens.push(lienDe(r.texteIa, 'version texte pour IA')); if (r.dossier) liens.push(lienDe(r.dossier, 'dossier Synthèse machines')); }
            catch (e) { liens.push('PDF impossible : ' + esc(e.message)); }
        } else imprimerHtml(KCM.rapportHtml(m));
        sortie.insertAdjacentHTML('beforeend', `<li>${santeEtat(m.etat)} <b>Synthèse du parc</b> ${esc(m.resume)}<br>${liens.join(' ; ')}${drive ? '' : ' ; PDF : fenêtre d\'impression ouverte'}</li>`);
        showToast('Synthèse du parc générée.');
    } catch (e) {
        sortie.insertAdjacentHTML('beforeend', `<li>${etat('nok', 'Échec')} <b>Synthèse du parc</b> ${esc(e.message)}</li>`);
    } finally { busy.end(); $('btn-rapport').disabled = false; }
}

/** Contexte d'une machine pour le rapport (History, KGR, fiche de vie), lu sur Drive au besoin. */
async function contexteRapport(id) {
    const slot = app.fleet[id];
    if (slot.histories.some(h => !h.parsed && h.driveId) || (slot.histories.length && !slot.histAnalysis)) await loadTubeHistories(slot);
    if (!slot.tubeSummary && slotHasFiles(slot)) refreshTubeSummary(slot);
    const kgr = await ensureKgrLoaded(slot);
    const cfgs = {};
    MACHINE_IDS.forEach(m => { const c = (app.fleet[m].configs || [])[0]; if (c && c.parsed) cfgs[m] = c.parsed; });
    const catches = app.catchTests[id] || [];
    const cfg = (slot.configs || [])[0];
    const chg = (await historiqueConfig(slot)).filter(x => x.diff && x.diff.length).map(x => ({ ts: x.ts, n: x.diff.length, libelles: x.diff.slice(0, 4).map(d => d.libelle) }));
    const reglages = await ensureReglagesLoaded(slot);
    const regs = {};
    MACHINE_IDS.forEach(m => { const c = (app.fleet[m].reglages || [])[0]; if (c && c.parsed) regs[m] = c.parsed; });
    const chgR = (await historiqueReglages(slot)).filter(x => x.diff && x.diff.length).map(x => ({ ts: x.ts, n: x.diff.length, libelles: x.diff.slice(0, 4).map(d => d.libelle), quoi: 'Réglages du doseur' }));
    return {
        parc: MACHINE_IDS.map(m => app.fleet[m].tubeSummary).filter(Boolean),
        kgr, kgrParc: KCM.fleetKgrChecks(cfgs), catchTests: catches,
        reglages, reglagesParc: KCM.fleetReglagesChecks(regs), reglagesChg: chgR, horloge: horlogeMachine(id),
        fichiers: { traces: slot.traces.filter(t => !t.demo).map(t => t.name), histories: slot.histories.filter(h => !h.demo).map(h => h.name) },
        vie: KCM.ficheDeVie(slot.histAnalysis, slot.traces, catches, cfg && cfg.parsed ? { name: cfg.name, updated: cfg.updated } : null, chg.concat(chgR)),
        genereLe: Date.now()
    };
}

function imprimerHtml(html) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    f.srcdoc = html;
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { showToast('Impression impossible : ' + e.message, true); } setTimeout(() => f.remove(), 60000); };
}

async function genererRapports() {
    const choix = $('rapport-machine').value;
    if (choix === 'PARC') return genererSyntheseParc();
    const format = (document.querySelector('input[name="rapport-format"]:checked') || {}).value || 'html';
    const ids = choix === '*' ? MACHINE_IDS.filter(id => app.fleet[id].tubeSummary) : [choix];
    if (!ids.length) { showToast('Aucune machine analysée : lancez « Analyser le parc » d\'abord.', true); return; }
    if (format === 'json') { const prec = app.activeMachineId; if (choix !== '*' && choix !== prec) await selectMachine(choix); return exportAuditReport(); }
    const drive = GASBridge.isGasEnv() && droitEcriture();
    if ((format === 'doc' || format === 'sheet') && !drive) { showToast('Google Doc et Google Sheet : disponibles avec un compte Éditeur dans l\'app Apps Script.', true); return; }
    const sortie = $('rapport-resultats');
    sortie.innerHTML = '';
    const zipHtml = format === 'html' && ids.length > 1 && typeof JSZip !== 'undefined' ? new JSZip() : null;
    let ok = 0, ko = 0;
    $('btn-rapport').disabled = true;
    busy.start('Préparation des rapports…');
    try {
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            busy.set(`Rapport ${id} (${i + 1} sur ${ids.length})…`, ((i + 1) / ids.length) * 100);
            try {
                const ctx = await contexteRapport(id);
                const m = KCM.rapportAudit(app.fleet[id].tubeSummary || { tube: id, health: 'none', findings: [], plan: [] }, ctx);
                let lien = '', nom = m.nomFichier, suivi = '', archive = '';
                if (format === 'html') {
                    const html = KCM.rapportHtml(m, { interactif: true });
                    // Copie dans le dossier Rapports de la machine (Drive), en plus du téléchargement
                    if (drive) { try { const r = await GASBridge.call('genererRapportAudit', m, 'html', html); archive = r.url; suivi = r.suivi || ''; } catch (e) { showToast(`${id} : copie du rapport dans Drive impossible (${e.message})`, true); } }
                    if (zipHtml) zipHtml.file(nom + '.html', html);
                    else if (!(await enregistrerFichier(nom + '.html', new Blob([html], { type: 'text/html' })))) throw new Error('téléchargement annulé');
                } else if (format === 'pdf' && !drive) {
                    imprimerHtml(KCM.rapportHtml(m));
                } else {
                    const r = await GASBridge.call('genererRapportAudit', m, format, format === 'pdf' ? KCM.rapportHtml(m) : '');
                    lien = r.url; nom = r.name; suivi = r.suivi || '';
                    if (format === 'doc') { archive = ''; lien = r.url; nom = `${r.name} (Synthèse machines, rapport ajouté à la suite)`; if (r.texteIa) suivi = ''; m.texteIa = r.texteIa || ''; }
                }
                ok++;
                const lienDe = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
                sortie.insertAdjacentHTML('beforeend', `<li>${santeEtat(m.etat)} <b>${id}</b> ${lien ? lienDe(lien, nom) : esc(format === 'pdf' ? 'envoyé à l\'impression' : nom + '.html' + (zipHtml ? ' (dans le ZIP)' : ' téléchargé'))}${archive ? ` ; ${lienDe(archive, 'copie dans Drive')} (${id}/Rapports)` : lien && format !== 'doc' ? ` (dans ${id}/Rapports)` : ''}${m.texteIa ? ` ; ${lienDe(m.texteIa, 'version texte pour IA')}` : ''}${suivi ? ` ; ${lienDe(suivi, 'fichier de suivi')}` : ''}</li>`);
            } catch (e) {
                ko++;
                sortie.insertAdjacentHTML('beforeend', `<li>${etat('nok', 'Échec')} <b>${id}</b> ${esc(e.message)}</li>`);
                if (/autorisation Google Docs/.test(e.message)) break;
            }
            if (format === 'pdf' && !drive && ids.length > 1 && i < ids.length - 1) await new Promise(r => setTimeout(r, 1500));
        }
        if (zipHtml && ok) {
            const blob = await zipHtml.generateAsync({ type: 'blob' });
            await enregistrerFichier(`Audits_KTron_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.zip`, blob);
        }
    } finally { busy.end(); $('btn-rapport').disabled = false; }
    showToast(`${nb(ok, 'rapport généré', 'rapports générés', 'aucun rapport généré')}${ko ? `, ${nb(ko, 'échec')}` : ''}.`, ko > 0);
}

async function exportAuditReport() {
    const slot = curSlot();
    const fleet = {};
    MACHINE_IDS.forEach(id => { if (app.fleet[id].tubeSummary) fleet[id] = app.fleet[id].tubeSummary; });
    const ranked = Object.values(fleet).sort((a, b) => b.score - a.score).map(s => ({ tube: s.tube, score: s.score, health: s.health }));
    const report = {
        generatedAt: new Date().toISOString(), analysisVersion: KCM.ANALYSIS_VERSION, thresholds: TH,
        activeTube: app.activeMachineId, activeZone: KCM.zoneOf(app.activeMachineId), loadedTubesCount: Object.keys(fleet).length,
        priorityRanking: ranked, fleetFeedFactor: KCM.fleetFeedFactorOutliers(Object.values(fleet)),
        fleetComparison: fleet,
        activeTubeDetail: {
            id: app.activeMachineId, equipment: app.meta, totalPoints: app.rows.length,
            traceFile: slot.traces[slot.activeTraceIdx]?.name || null,
            findings: app.findings, metrologySegments: app.segments,
            stopWindows: app.analysis ? app.analysis.stopWindows : [], restarts: app.analysis ? app.analysis.restarts : [],
            calibrations: slot.histAnalysis ? slot.histAnalysis.calibs : [], tares: slot.histAnalysis ? slot.histAnalysis.tares : [],
            historyFiles: slot.histories.map(h => h.name)
        }
    };
    const json = JSON.stringify(report, null, 2);
    if (GASBridge.isGasEnv()) {
        busy.start('Enregistrement du rapport dans Drive…');
        try { const r = await GASBridge.call('saveAuditReportToDrive', json); showToast(`Rapport enregistré dans Drive : ${r.name}`); return; }
        catch (e) { showToast('Rapport non enregistré dans Drive, téléchargement local : ' + e.message, true); }
        finally { busy.end(); }
    }
    if (await enregistrerFichier(`Audit_KTron_${app.activeMachineId}_${new Date().toISOString().slice(0, 10)}.json`, new Blob([json], { type: 'application/json' }))) showToast('Rapport d\'audit téléchargé.');
}

async function readDroppedEntries(dataTransfer) {
    const outFiles = [];
    const traverse = (entry, prefix) => new Promise(resolve => {
        if (!entry) return resolve();
        if (entry.isFile) entry.file(f => { f._customRelPath = prefix + f.name; outFiles.push(f); resolve(); }, () => resolve());
        else if (entry.isDirectory) {
            const reader = entry.createReader();
            const readBatch = () => reader.readEntries(async entries => {
                if (!entries || !entries.length) return resolve();
                for (const child of entries) await traverse(child, `${prefix}${entry.name}/`);
                readBatch();
            }, () => resolve());
            readBatch();
        } else resolve();
    });
    if (dataTransfer.items?.length && dataTransfer.items[0].webkitGetAsEntry) {
        const entries = Array.from(dataTransfer.items).map(it => it.webkitGetAsEntry()).filter(Boolean);
        for (const e of entries) await traverse(e, '');
        if (outFiles.length) return outFiles;
    }
    return Array.from(dataTransfer.files || []);
}
function setupGlobalDragAndDrop() {
    const racine = document.documentElement;
    window.addEventListener('dragover', e => { e.preventDefault(); racine.classList.add('depot-actif'); });
    window.addEventListener('dragleave', e => { if (e.target === document.body || e.clientY <= 0) racine.classList.remove('depot-actif'); });
    window.addEventListener('drop', async e => {
        e.preventDefault(); racine.classList.remove('depot-actif');
        const files = await readDroppedEntries(e.dataTransfer);
        if (files.length) handleFileList(files, 'drop');
    });
}

// =====================================================================
// 13. APPARENCE (persistance par compte sous Apps Script) ET DÉMARRAGE
// =====================================================================
function demarrerApparence() {
    const gas = GASBridge.isGasEnv();
    Apparence.demarrer({
        cle: 'ktron:apparence',
        echantillon: 'Aa Il1 0O 317,51 kg/h',
        serveur: gas ? { enregistrer: (v) => GASBridge.call('enregistrerApparence', v) } : null
    });
    // Choix enregistré pour le compte : il l'emporte sur le cache de l'appareil (sans réécrire le serveur)
    if (gas) GASBridge.call('lireApparence').then(v => { if (v) Apparence.appliquer(v, { enregistrer: false, source: 'compte' }); }).catch(() => { });
    document.addEventListener('apparence:change', drawAllCharts);
}

function loadDemo() {
    const slot = app.fleet.E01;
    const p = KCM.parseTrace(generateDemoTrace(), 'Trace_20260115T060000_LWF.txt');
    const item = { name: 'Trace_20260115T060000_LWF.txt', path: 'E01/Trace_20260115T060000_LWF.txt', demo: true, rows: p.rows, meta: p.meta, lazy: false };
    computeTraceSummary(item);
    slot.traces = [item];
    slot.histories = [{ name: 'History_20260115T055800.txt', path: 'E01/History_20260115T055800.txt', demo: true, parsed: KCM.parseHistory(generateDemoHistory(), 'History_20260115T055800.txt') }];
    slot.histMerged = null;
}

window.addEventListener('load', async () => {
    app.snMap = lireJson('ktron:snMap', {});
    if (!GASBridge.isGasEnv()) { app.catchTests = lireJson('ktron:catchtests', {}); KCM.appliquerSeuils(lireJson('ktron:seuils', {})); }
    app.autoUpload = stock.lire('ktron:autoUpload') !== '0';
    demarrerApparence();
    capaciteTelechargement(); // résolue en arrière-plan (artefact Claude), prête au premier clic
    GASBridge.initEnvBadge();
    setupGlobalDragAndDrop();
    window.addEventListener('resize', drawAllCharts);
    // Navigation : liens du menu et du fil d'Ariane
    document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[data-vue]');
        if (!a) return;
        e.preventDefault();
        switchMainTab(a.getAttribute('data-vue'));
        $('contenu').focus({ preventScroll: true });
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        ['upload-modal', 'settings-modal', 'screen-modal', 'kcm-modal'].forEach(id => { if (!$(id).hidden) { if (id === 'upload-modal') closeUploadModal(); else fermerTiroir(id); } });
    });
    renderCatchTest();
    switchMainTab('diag');
    if (GASBridge.isGasEnv()) {
        renderFleetUI();
        await GASBridge.syncFromDrive(true);
        if (!MACHINE_IDS.some(id => slotHasFiles(app.fleet[id]))) {
            switchMainTab('fleet');
            showToast(droitEcriture() ? 'Parc vide : importez des fichiers Trace et History pour les ranger dans Drive.' : 'Parc vide : aucun fichier n\'a encore été déposé dans le dossier partagé.');
        } else if (MACHINE_IDS.some(id => app.fleet[id].summaryStale)) {
            switchMainTab('fleet');
        }
    } else if (typeof chargerDemoParc === 'function') {
        await chargerDemoParc();
        renderFleetUI();
        await selectMachine('E01');
        switchMainTab('fleet');
    } else {
        loadDemo();
        await selectMachine('E01');
    }
});
