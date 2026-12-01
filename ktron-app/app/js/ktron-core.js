(function (root) {
    'use strict';

    // Version de l'algorithme : toute modification des calculs DOIT l'incrémenter
    // (invalide les synthèses mises en cache dans la Google Sheet).
    const ANALYSIS_VERSION = 6;

    // ------------------------------------------------------------------
    // Seuils (spec §4) - centralisés pour réglage terrain
    // ------------------------------------------------------------------
    const TH = {
        GAP_SEC: 25,              // au-delà : saut temporel (gap), pas d'intégration
        SEG_MIN_SEC: 45,          // D1 : durée mini segment gravimétrique pur
        SEG_MIN_KG: 0.03,         // D1 : perte de poids mini pour calculer R²
        R2_MIN: 0.990,            // D1 : linéarité NetWeight vs ∫DriveCommand
        CALIB_CORR_MIN: 85,       // D1 : CalibCorrLimit mini (%)
        STOPWIN_MIN_SEC: 10,      // D2 : fenêtre d'arrêt mini analysée
        STOPWIN_SETTLE_SEC: 2,    // D2 : temps de stabilisation ignoré après l'arrêt
        STOPWIN_DRIFT_MIN_SEC: 30,// D2 : durée mini pour estimer une dérive fiable
        NOISE_G: 5,               // D2 : σ(NetWeight) à l'arrêt (g)
        NOISE_CRIT_G: 15,
        DRIFT_G_MIN: 20,          // D2 : |dNetWeight/dt| à l'arrêt (g/min)
        FF_DEV_PCT: 10,           // D3 : écart AveFeedFactor vs dernier InitialFeedFact
        FLEET_FF_Z: 2.5,          // D3 : écart inter-machines (z-score robuste)
        MASS_ERR_OK_PCT: 1.8,     // Bilan masse vs peson
        MASS_ERR_CRIT_PCT: 3.0,
        TARE_JUMP_PCT: 5,         // D4 : variation brutale entre deux tares
        TARE_JUMP_KG: 0.3,
        TARE_DRIFT_KG_30D: 0.25,  // D4 : dérive lente de la tare (kg / 30 j)
        PERT_PEAK: 200,           // D5 : pic PertValue (%)
        DRV_MIN_AVG: 15,          // Process : vis surdimensionnée
        DRV_MAX_AVG: 85,          // Process : vis sous-dimensionnée
        GRAV_WARN_PCT: 94,
        GRAV_CRIT_PCT: 80,
        MICROSTOP_SEC: 300,       // arrêt < 5 min = micro-arrêt
        RESTART_WIN_SEC: 60,      // fenêtre d'observation après redémarrage
        FF_RESTART_DROP_PCT: 3,   // chute AveFeedFactor au redémarrage
        CALIB_WINDOW_SEC: 900,    // regroupement des lignes d'une calibration FF
        STOPWINS_MAX: 300,        // fenêtres d'arrêt gardées par trace (suivi dans le temps)
        ZERO_FENETRE_SEC: 180,    // après une vidange : délai pour trouver une fenêtre d'arrêt stable
        ZERO_RESIDU_KG: 0.5,      // résidu après vidange au-delà duquel on alerte (produit resté ou zéro décalé)
        ZERO_NEGATIF_KG: -0.05,   // poids négatif après vidange : zéro décalé
        ZERO_SAUT_KG: 0.2,        // variation du résidu entre deux vidanges successives
        TENDANCE_JOURS: 7,        // durée mini couverte pour juger une évolution
        TENDANCE_RATIO: 2         // évolution signalée si la fin de période vaut 2× le début
    };

    // ------------------------------------------------------------------
    // Parc : 28 machines - Zone 1 : 01-16, Zone 2 : 21-32 (17-20 n'existent pas)
    // ------------------------------------------------------------------
    const TUBE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
    const MACHINE_IDS = TUBE_NUMBERS.map(n => 'E' + String(n).padStart(2, '0'));
    const isValidTubeNum = (n) => (n >= 1 && n <= 16) || (n >= 21 && n <= 32);
    /** Zone d'implantation : 1 (E01-E16) ou 2 (E21-E32). */
    const zoneOf = (id) => (parseInt(String(id).replace(/\D/g, ''), 10) <= 16 ? 1 : 2);

    /** Détecte une machine (E01..E16, E21..E32) dans un chemin : "E15/", "Tube_04", "T22", "21/". */
    function extractMachineIdFromPath(relPath, fallbackId) {
        if (fallbackId === undefined) fallbackId = null;
        if (!relPath) return fallbackId;
        const parts = String(relPath).split(/[\\/]/).map(x => x.trim()).filter(Boolean);
        // Dossiers seulement (le dernier segment est le nom de fichier), du plus proche du fichier
        // vers la racine, en ignorant les sous-dossiers de rangement. Un chemin d'un seul segment
        // est traité comme un nom de dossier (ex. "E15", "21").
        const dirs = (parts.length > 1 ? parts.slice(0, -1) : parts).filter(x => !/^(traces?|histor(y|ies|ique|iques)|screens?|captures?)$/i.test(x)).reverse();
        const toId = (n) => (isValidTubeNum(n) ? 'E' + String(n).padStart(2, '0') : null);
        // 1) Préfixe explicite (E05, T05, L05, Tube_05, Tube 05, Ligne 05) - prioritaire sur un nombre nu
        for (const d of dirs) {
            const m = d.match(/^(?:E|T|L|M|TUBE|LIGNE|MACHINE)[-_\s]?0*(\d{1,2})$/i);
            if (m && toId(+m[1])) return toId(+m[1]);
        }
        // 2) Nombre nu (01, 1, 21)
        for (const d of dirs) {
            const m = d.match(/^0*(\d{1,2})$/);
            if (m && toId(+m[1])) return toId(+m[1]);
        }
        // 3) Préfixe inclus dans un nom plus long ("Parc E05 export")
        for (const d of dirs) {
            const m = d.match(/(?:^|[^A-Za-z0-9])(?:E|T|L|TUBE|LIGNE)[-_\s]?0*(\d{1,2})(?:[^0-9]|$)/i);
            if (m && toId(+m[1])) return toId(+m[1]);
        }
        return fallbackId;
    }

    // ------------------------------------------------------------------
    // Décodage texte : UTF-8 strict -> UTF-16 (BOM) -> Windows-1252
    // ------------------------------------------------------------------
    function decodeBytes(u8) {
        if (!u8 || !u8.length) return '';
        if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
        if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
        let start = (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) ? 3 : 0;
        try {
            return new TextDecoder('utf-8', { fatal: true }).decode(u8.subarray(start));
        } catch (e) {
            return new TextDecoder('windows-1252').decode(u8.subarray(start));
        }
    }

    // ------------------------------------------------------------------
    // Horodatage : "YYYY-MM-DD HH:MM:SS(.mmm)" -> ms "naïf" (repère UTC,
    // aucune conversion de fuseau / heure d'été : l'heure KCM est conservée)
    // ------------------------------------------------------------------
    function parseTs(s) {
        if (!s) return NaN;
        s = String(s).trim();
        if (s.length >= 19 && s.charCodeAt(4) === 45 && s.charCodeAt(7) === 45 && s.charCodeAt(13) === 58 && s.charCodeAt(16) === 58) {
            const y = +s.substr(0, 4), mo = +s.substr(5, 2), d = +s.substr(8, 2);
            const h = +s.substr(11, 2), mi = +s.substr(14, 2), se = +s.substr(17, 2);
            let ms = 0;
            if (s.length > 20 && (s[19] === '.' || s[19] === ',')) {
                const frac = s.substr(20).replace(/[^0-9].*$/, '');
                if (frac) ms = Math.round(parseFloat('0.' + frac) * 1000);
            }
            if (y > 1990 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h <= 23 && mi <= 59 && se <= 60) {
                return Date.UTC(y, mo - 1, d, h, mi, se, ms);
            }
            return NaN;
        }
        // Formats européens de secours : 14.03.2025 09:15:00(.120) / 14/03/2025
        const eu = s.match(/^(\d{2})[\/.-](\d{2})[\/.-](\d{4})[ T](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/);
        if (eu) return Date.UTC(+eu[3], +eu[2] - 1, +eu[1], +eu[4], +eu[5], +eu[6], eu[7] ? Math.round(parseFloat('0.' + eu[7]) * 1000) : 0);
        return NaN;
    }

    const pad2 = (n) => String(n).padStart(2, '0');
    /** Accord : nb(0,'segment') « aucun segment », nb(1,…) « 1 segment », nb(3,…) « 3 segments ». */
    const nb = (n, un, plusieurs, aucun) => (n === 0 ? (aucun || 'aucun ' + un) : n === 1 ? '1 ' + un : n + ' ' + (plusieurs || un + 's'));
    /** ms naïf -> "YYYY-MM-DD HH:MM:SS" */
    function fmtTs(ms, withDate) {
        if (!Number.isFinite(ms)) return '-';
        const d = new Date(ms);
        const hms = pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds());
        if (withDate === false) return hms;
        return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + ' ' + hms;
    }
    function fmtDuration(sec) {
        if (!Number.isFinite(sec)) return '-';
        sec = Math.round(sec);
        if (sec < 60) return sec + ' s';
        if (sec < 3600) return Math.floor(sec / 60) + ' min ' + pad2(sec % 60) + ' s';
        const h = Math.floor(sec / 3600);
        if (h < 48) return h + ' h ' + pad2(Math.floor((sec % 3600) / 60)) + ' min';
        return (sec / 86400).toFixed(1).replace('.', ',') + ' j';
    }

    // ------------------------------------------------------------------
    // MDU1Status (4 car. hex sans 0x)
    // ------------------------------------------------------------------
    const MDU_STATUS = {
        '0207': 'Run Grav', '0247': 'Run Refill',
        '0007': 'Stop', '0006': 'Stop',
        '0047': 'Stop Refill', '0046': 'Stop Refill'
    };
    function normMdu(v) {
        let s = String(v == null ? '' : v).trim().toUpperCase();
        if (s.startsWith('0X')) s = s.slice(2);
        if (/^[0-9A-F]{1,4}$/.test(s)) s = s.padStart(4, '0');
        return s || '----';
    }

    // ------------------------------------------------------------------
    // Classification de fichier
    // ------------------------------------------------------------------
    function classifyText(filename, text) {
        const fn = String(filename || '').toLowerCase();
        const head = String(text || '').slice(0, 2000);
        if (/massflow|netweight|drivecommand|avefeedfactor/i.test(head.split(/\r?\n/)[0] || '')) return 'trace';
        if (/^\s*HW\s*:/i.test(head) || /\t(?:CommandStatus|StartedBy|StoppedBy|TareWeight|PENDING ALARM|NEW ALARM|RESET PENDING ALARM)\t/.test(head) || /KCM-III START UP/i.test(head)) return 'history';
        if (/^history/i.test(fn.split(/[\\/]/).pop()) || /hist/.test(fn)) return 'history';
        if (/massflow|netweight|drivecommand/i.test(head)) return 'trace';
        if (/^trace/i.test(fn.split(/[\\/]/).pop()) || /_lwf/.test(fn)) return 'trace';
        return 'other';
    }

    // ------------------------------------------------------------------
    // PARSEUR TRACE (spec §2) : ligne 1 = 17 en-têtes + SW:/SN:/DEVICE_ID:/TRACE_VER:
    // ------------------------------------------------------------------
    const TRACE_COLS = [
        ['date', /^date/i], ['sp', /^setpoint/i], ['mf', /^massflow/i], ['drv', /^drivecommand/i],
        ['load', /^mdu1load/i], ['mdu', /^mdu1status/i], ['nw', /^netweight/i], ['ff', /^avefeedfactor/i],
        ['gain', /^adaptgain/i], ['pertVal', /^pertvalue/i], ['acf', /^acfdisplval/i], ['pw', /^pressureweight/i],
        ['PERT', /^pert$/i], ['REFIL', /^refill?$/i], ['GRAV', /^grav$/i], ['DENA', /^dena$/i], ['SALR', /^salr$/i]
    ];

    function parseTrace(text, filename) {
        const out = { rows: [], meta: { sw: '-', sn: '-', dev: '-', ver: '-', filename: filename || 'Trace' }, stats: { lines: 0, bad: 0, unsorted: 0 }, error: null };
        if (!text || text.length < 20) { out.error = 'Fichier vide'; return out; }
        const lines = text.split(/\r?\n/);

        // Recherche de la ligne d'en-tête (normalement la ligne 1) - tolère des lignes "#" legacy
        let hIdx = -1;
        for (let i = 0; i < Math.min(60, lines.length); i++) {
            const ln = lines[i];
            if (!ln.trim()) continue;
            if (/^\s*(#|\/\/)/.test(ln)) {
                const kv = ln.replace(/^\s*(#|\/\/)\s*/, '');
                let m;
                if ((m = kv.match(/^(?:SW|SoftwareVersion)\s*[:=\t ]\s*(.+)$/i))) out.meta.sw = m[1].trim();
                if ((m = kv.match(/^(?:SN|SerialNumber)\s*[:=\t ]\s*(.+)$/i))) out.meta.sn = m[1].trim();
                if ((m = kv.match(/^(?:DEVICE_ID|DeviceID)\s*[:=\t ]\s*(.+)$/i))) out.meta.dev = m[1].trim();
                if ((m = kv.match(/^(?:TRACE_VER|FileVersion)\s*[:=\t ]\s*(.+)$/i))) out.meta.ver = m[1].trim();
                continue;
            }
            if (/massflow|netweight|setpoint/i.test(ln)) { hIdx = i; break; }
        }
        if (hIdx < 0) { out.error = 'En-tête Trace introuvable (colonnes Setpoint/Massflow/NetWeight)'; return out; }

        const delim = lines[hIdx].indexOf('\t') >= 0 ? '\t' : (lines[hIdx].split(';').length > 4 ? ';' : ',');
        const hdr = lines[hIdx].split(delim).map(h => h.trim().replace(/^"|"$/g, ''));
        const idx = {};
        TRACE_COLS.forEach(([k]) => { idx[k] = -1; });
        hdr.forEach((h, c) => {
            // Métadonnées en fin de ligne d'en-tête (colonnes 18-21)
            const mm = h.match(/^(SW|SN|DEVICE_ID|TRACE_VER)\s*:\s*(.*)$/i);
            if (mm) {
                const key = mm[1].toUpperCase();
                const val = mm[2].trim();
                if (key === 'SW') out.meta.sw = val;
                else if (key === 'SN') out.meta.sn = val;
                else if (key === 'DEVICE_ID') out.meta.dev = val;
                else out.meta.ver = val;
                return;
            }
            const name = h.replace(/\[.*?\]/g, '').trim();
            for (const [k, re] of TRACE_COLS) {
                if (idx[k] < 0 && re.test(name)) { idx[k] = c; break; }
            }
        });
        if (idx.date < 0 || (idx.mf < 0 && idx.nw < 0)) { out.error = 'Colonnes Date / Massflow / NetWeight absentes'; return out; }

        const num = (v) => {
            if (v === undefined || v === '') return 0;
            const n = +v;
            if (n === n) return n; // !NaN
            const n2 = parseFloat(String(v).replace(',', '.'));
            return Number.isFinite(n2) ? n2 : 0;
        };
        const bit = (v) => (v === '1' || v === 'true' || v === 'TRUE' || v === 'on') ? 1 : 0;
        const colOr = (cols, k) => (idx[k] >= 0 ? cols[idx[k]] : undefined);

        const rows = out.rows;
        let lastTs = -Infinity;
        for (let i = hIdx + 1; i < lines.length; i++) {
            const ln = lines[i];
            if (!ln || ln.charCodeAt(0) === 35 /* # */) continue;
            out.stats.lines++;
            const cols = ln.split(delim);
            if (cols.length < 6) { out.stats.bad++; continue; }
            const dateStr = cols[idx.date].trim();
            const ts = parseTs(dateStr);
            if (ts !== ts) { out.stats.bad++; continue; }
            if (ts < lastTs) out.stats.unsorted++;
            lastTs = ts;
            const r = {
                idx: rows.length, ts, dateStr,
                timeShort: dateStr.length >= 19 ? dateStr.substr(11, 8) : dateStr,
                sp: num(colOr(cols, 'sp')), mf: num(colOr(cols, 'mf')), drv: num(colOr(cols, 'drv')),
                load: num(colOr(cols, 'load')), mduHex: normMdu(colOr(cols, 'mdu')),
                nw: num(colOr(cols, 'nw')), ff: num(colOr(cols, 'ff')), gain: num(colOr(cols, 'gain')),
                pertVal: num(colOr(cols, 'pertVal')), acf: num(colOr(cols, 'acf')), pw: num(colOr(cols, 'pw')),
                PERT: 0, REFIL: 0, GRAV: 0, DENA: 0, SALR: 0, dep30: 0
            };
            r.PERT = idx.PERT >= 0 ? bit((cols[idx.PERT] || '').trim()) : (r.pertVal >= 100 ? 1 : 0);
            r.REFIL = idx.REFIL >= 0 ? bit((cols[idx.REFIL] || '').trim()) : (r.mduHex === '0247' || r.mduHex === '0047' ? 1 : 0);
            r.DENA = idx.DENA >= 0 ? bit((cols[idx.DENA] || '').trim()) : ((r.drv > 0.05 || r.mf > 0.05) ? 1 : 0);
            r.GRAV = idx.GRAV >= 0 ? bit((cols[idx.GRAV] || '').trim()) : ((r.DENA && !r.PERT && !r.REFIL) ? 1 : 0);
            r.SALR = idx.SALR >= 0 ? bit((cols[idx.SALR] || '').trim()) : 0;
            rows.push(r);
        }
        // Fichier non trié (concaténation d'exports) : tri stable par horodatage
        if (out.stats.unsorted > 0) {
            rows.sort((a, b) => a.ts - b.ts);
            rows.forEach((r, k) => { r.idx = k; });
        }
        if (rows.length < 3) { out.error = 'Moins de 3 lignes de données valides'; return out; }
        computeSlidingDepesage(rows);
        return out;
    }

    /** Dépesage glissant 30 s : −ΔNetWeight/Δt (kg/h), hors REFIL et hors gap */
    function computeSlidingDepesage(rows) {
        let left = 0;
        for (let i = 0; i < rows.length; i++) {
            if (i > 0 && rows[i].ts - rows[i - 1].ts > TH.GAP_SEC * 1000) left = i;
            while (left < i && (rows[i].ts - rows[left].ts) > 30000) left++;
            const dtH = (rows[i].ts - rows[left].ts) / 3600000;
            let refInWin = false;
            for (let k = left; k <= i && !refInWin; k++) if (rows[k].REFIL || rows[k].PERT) refInWin = true;
            if (dtH > 0.002 && !refInWin) {
                rows[i].dep30 = Math.max(-50, Math.min(5000, (rows[left].nw - rows[i].nw) / dtH));
            } else {
                rows[i].dep30 = rows[i].mf;
            }
        }
    }

    // ------------------------------------------------------------------
    // PARSEUR HISTORY (spec §3) : sans en-tête, lignes à 2 / 4 / 5 colonnes
    // ------------------------------------------------------------------
    const ALARM_STATES = ['RESET PENDING ALARM', 'NEW ALARM (TIMED)', 'PENDING ALARM', 'NEW ALARM'];
    const ALARM_NAMES = {
        16: 'MDU NO ENCODER', 42: 'START IGNORED', 43: 'MASSFLOW HIGH', 44: 'MASSFLOW LOW',
        49: 'RESETWHILERUNNING', 52: 'FF TOLERANCE', 53: 'SCALE OVERRANGE', 54: 'SCALE UNDERRANGE',
        56: 'NETWT < LIMIT', 57: 'REFILL EXPIRED', 61: 'LOW ADAPT GAIN'
    };
    const TS_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/;

    function parseHistory(text, filename) {
        const out = { meta: { hw: '-', sn: '-', sw: '-', filename: filename || 'History' }, entries: [], stats: { lines: 0, partial: 0, unknown: 0 } };
        if (!text) return out;
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const raw = lines[i].replace(/\s+$/, '');
            if (!raw.trim()) continue;
            // Ligne 1 : HW: <ref>\tSN: <numéro>
            if (/^\s*HW\s*:/i.test(raw)) {
                const mHw = raw.match(/HW\s*:\s*([^\t]*)/i);
                const mSn = raw.match(/SN\s*:\s*([^\t]*)/i);
                if (mHw) out.meta.hw = mHw[1].trim() || '-';
                if (mSn) out.meta.sn = mSn[1].trim() || '-';
                continue;
            }
            out.stats.lines++;
            const cols = raw.split('\t').map(c => c.trim());
            while (cols.length > 1 && cols[cols.length - 1] === '') cols.pop();
            const time = cols[0] || '';
            const hasTs = TS_RE.test(time);
            const e = {
                ts: hasTs ? parseTs(time) : NaN, time, partial: !hasTs,
                kind: 'unknown', cat: '', code: null, value: null, label: '', origin: '', state: '', raw
            };
            if (!hasTs) out.stats.partial++;
            const c2 = cols[1] || '';
            const c2u = c2.toUpperCase();
            if (cols.length === 2 && /START\s*UP/i.test(c2)) {
                e.kind = 'boot'; e.cat = 'START UP'; e.label = c2;
                const sw = c2.match(/SW:\s*([^)]+)\)/i);
                if (sw) { e.value = null; e.sw = sw[1].trim(); out.meta.sw = e.sw; }
            } else if (ALARM_STATES.indexOf(c2u) >= 0 || /ALARM/.test(c2u)) {
                e.kind = 'alarm';
                e.state = ALARM_STATES.find(s => c2u === s) || c2u;
                e.cat = e.state;
                e.code = parseInt(cols[2], 10);
                if (!Number.isFinite(e.code)) e.code = null;
                e.label = cols[3] || (e.code != null ? (ALARM_NAMES[e.code] || '') : '');
            } else if (cols.length >= 4) {
                e.cat = c2;
                const v = cols[2];
                const nv = parseFloat(String(v).replace(',', '.'));
                e.value = Number.isFinite(nv) ? nv : null;
                e.code = /^-?\d+$/.test(v || '') ? parseInt(v, 10) : null;
                const last = cols[cols.length - 1];
                if (/^by\s+/i.test(last)) {
                    e.origin = last.replace(/^by\s+/i, '');
                    e.label = cols.length >= 5 ? cols.slice(3, cols.length - 1).join(' ').trim() : '';
                } else {
                    e.label = cols.slice(3).join(' ').trim();
                }
                if (/^CommandStatus$/i.test(c2)) e.kind = 'cmd';
                else if (/^StartedBy$/i.test(c2)) e.kind = 'start';
                else if (/^StoppedBy$/i.test(c2)) e.kind = 'stop';
                else e.kind = 'param';
            } else {
                e.kind = 'unknown'; e.label = cols.slice(1).join(' | ');
                out.stats.unknown++;
            }
            out.entries.push(e);
        }
        return out;
    }

    /**
     * Fusion de plusieurs exports History d'un même tube (buffers qui se chevauchent).
     * Une ligne identique présente k fois dans un fichier et j fois dans un autre est
     * conservée max(k, j) fois. Les fragments sans horodatage (début de buffer tronqué) sont écartés.
     */
    function mergeHistories(parsedList) {
        const best = new Map(); // key -> {count, entry}
        for (const p of parsedList) {
            if (!p || !p.entries) continue;
            const local = new Map();
            for (const e of p.entries) {
                if (e.partial || !Number.isFinite(e.ts)) continue;
                const key = e.raw.replace(/\s+/g, ' ').trim();
                let l = local.get(key);
                if (!l) { l = []; local.set(key, l); }
                l.push(e);
            }
            for (const [key, arr] of local) {
                const b = best.get(key);
                if (!b || arr.length > b.length) best.set(key, arr);
            }
        }
        const merged = [];
        for (const arr of best.values()) for (const e of arr) merged.push(e);
        merged.sort((a, b) => a.ts - b.ts);
        return merged;
    }

    // ------------------------------------------------------------------
    // Statistiques utilitaires
    // ------------------------------------------------------------------
    function linReg(xs, ys) {
        const n = xs.length;
        if (n < 2) return { slope: 0, r2: 1, intercept: ys[0] || 0 };
        let sx = 0, sy = 0;
        for (let k = 0; k < n; k++) { sx += xs[k]; sy += ys[k]; }
        const mx = sx / n, my = sy / n;
        let sxy = 0, sxx = 0, syy = 0;
        for (let k = 0; k < n; k++) {
            const dx = xs[k] - mx, dy = ys[k] - my;
            sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
        }
        const slope = sxx > 0 ? sxy / sxx : 0;
        const r2 = (sxx > 0 && syy > 0) ? (sxy * sxy) / (sxx * syy) : 1;
        return { slope, r2, intercept: my - slope * mx, sxx, syy };
    }
    function median(arr) {
        const a = arr.filter(Number.isFinite).slice().sort((x, y) => x - y);
        if (!a.length) return NaN;
        const m = Math.floor(a.length / 2);
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }

    // ------------------------------------------------------------------
    // ANALYSE TRACE : détecteurs D1, D2, D4 (NetWeight<0), D5 (pics), process
    // ------------------------------------------------------------------
    function emptySummary() {
        return {
            v: ANALYSIS_VERSION, files: 0, pts: 0, tStart: NaN, tEnd: NaN,
            runSec: 0, gravSec: 0, stopSec: 0, gapCount: 0, gapSec: 0,
            drvSum: 0, drvCnt: 0, drvMin: Infinity, drvMax: -Infinity, drvLowSec: 0, drvHighSec: 0,
            loadMax: 0, spSum: 0, spCnt: 0, spMin: Infinity, spMax: -Infinity,
            ffSum: 0, ffCnt: 0, ffMin: Infinity, ffMax: -Infinity, ffLast: NaN,
            stops: 0, microStops: 0, restarts: 0, ffDropMaxPct: 0, ffDropCount: 0, gainMinAfterRestart: Infinity,
            pertEdges: 0, pert200: 0, maxPert: 0, refils: 0, refilKgSum: 0, salrEdges: 0,
            nwNegEpisodes: 0, nwMin: Infinity,
            segCount: 0, lostKg: 0, intKg: 0, r2Min: NaN, r2Bad: 0,
            stopWinCount: 0, noiseMaxG: NaN, noiseMedG: NaN, driftMaxGmin: NaN, driftWinCount: 0,
            stopWins: [], stopWinsTrunc: false, // [début (ms), durée (s), poids moyen (kg), σ (g), pente (g/min) | null]
            mduCodes: {}, sn: '-', sw: '-', dev: '-', ver: '-'
        };
    }

    function analyzeTrace(rows, meta) {
        const S = emptySummary();
        const res = { summary: S, segments: [], events: [], stopWindows: [], restarts: [], gaps: [], refs: {} };
        if (!rows || rows.length < 2) return res;
        S.files = 1; S.pts = rows.length;
        S.tStart = rows[0].ts; S.tEnd = rows[rows.length - 1].ts;
        if (meta) { S.sn = meta.sn; S.sw = meta.sw; S.dev = meta.dev; S.ver = meta.ver; }

        const refs = res.refs;
        const ev = res.events;
        const gapMs = TH.GAP_SEC * 1000;
        let pertPeakOpen = false, nwNegOpen = false;
        let stopStartIdx = -1, lastRunIdx = -1;
        let segStart = -1;
        let swStart = -1; // fenêtre d'arrêt (DENA=0 && REFIL=0)
        let refilStartNw = NaN;
        const noiseList = [];

        const closeSegment = (i0, i1) => {
            if (i0 < 0 || i1 - i0 < 4) return;
            const r0 = rows[i0], r1 = rows[i1];
            const durSec = (r1.ts - r0.ts) / 1000;
            if (durSec < TH.SEG_MIN_SEC) return;
            const xs = [0], ys = [r0.nw];
            let cumDrv = 0, intMf = 0, ffSum = 0;
            for (let k = i0 + 1; k <= i1; k++) {
                const dt = (rows[k].ts - rows[k - 1].ts) / 1000;
                intMf += ((rows[k].mf + rows[k - 1].mf) / 2) * (dt / 3600);
                cumDrv += ((rows[k].drv + rows[k - 1].drv) / 2) * dt;
                ffSum += rows[k].ff;
                xs.push(cumDrv); ys.push(rows[k].nw);
            }
            const lost = r0.nw - r1.nw;
            if (lost <= TH.SEG_MIN_KG || intMf <= TH.SEG_MIN_KG) return;
            const reg = linReg(xs, ys);
            res.segments.push({
                num: res.segments.length + 1, iStart: i0, iEnd: i1,
                tStart: r0.timeShort, tEnd: r1.timeShort, durSec,
                wStart: r0.nw, wEnd: r1.nw, lostRealKg: lost, intMfKg: intMf,
                errPct: ((intMf - lost) / lost) * 100, r2: reg.r2, ffAvg: ffSum / (i1 - i0)
            });
        };

        const closeStopWindow = (i0, i1) => {
            if (i0 < 0 || i1 <= i0) return;
            // Ignore la stabilisation mécanique juste après l'arrêt
            let a = i0;
            while (a < i1 && (rows[a].ts - rows[i0].ts) / 1000 < TH.STOPWIN_SETTLE_SEC) a++;
            const n = i1 - a + 1;
            const durSec = (rows[i1].ts - rows[a].ts) / 1000;
            if (n < 6 || durSec < TH.STOPWIN_MIN_SEC) return;
            const xs = [], ys = [];
            let m = 0;
            for (let k = a; k <= i1; k++) { xs.push((rows[k].ts - rows[a].ts) / 60000); ys.push(rows[k].nw * 1000); m += rows[k].nw * 1000; }
            m /= n;
            let v = 0;
            for (let k = 0; k < n; k++) v += (ys[k] - m) * (ys[k] - m);
            const reg = linReg(xs, ys);
            // Bruit = écart-type des résidus après retrait de la tendance linéaire
            let rv = 0;
            for (let k = 0; k < n; k++) { const d = ys[k] - (reg.intercept + reg.slope * xs[k]); rv += d * d; }
            const sigmaG = Math.sqrt(rv / Math.max(1, n - 2));
            const w = {
                iStart: a, iEnd: i1, tStart: rows[a].timeShort, tEnd: rows[i1].timeShort, durSec, n,
                sigmaG, sigmaRawG: Math.sqrt(v / Math.max(1, n - 1)),
                slopeGmin: durSec >= TH.STOPWIN_DRIFT_MIN_SEC ? reg.slope : NaN,
                nwMean: m / 1000
            };
            res.stopWindows.push(w);
            noiseList.push(sigmaG);
            if (S.stopWins.length < TH.STOPWINS_MAX) {
                S.stopWins.push([rows[a].ts, Math.round(durSec), Math.round(w.nwMean * 10000) / 10000, Math.round(sigmaG * 100) / 100,
                    Number.isFinite(w.slopeGmin) ? Math.round(w.slopeGmin * 100) / 100 : null]);
            } else S.stopWinsTrunc = true;
            S.stopWinCount++;
            if (!(S.noiseMaxG >= sigmaG)) { S.noiseMaxG = sigmaG; refs.noiseIdx = a; }
            if (Number.isFinite(w.slopeGmin)) {
                S.driftWinCount++;
                if (!(Math.abs(S.driftMaxGmin) >= Math.abs(w.slopeGmin))) { S.driftMaxGmin = w.slopeGmin; refs.driftIdx = a; }
            }
        };

        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const p = i > 0 ? rows[i - 1] : null;
            const dtRaw = p ? (r.ts - p.ts) : 0;
            const gap = p && dtRaw > gapMs;
            const dt = (p && !gap) ? Math.max(0, dtRaw / 1000) : 0;

            if (gap) {
                S.gapCount++; S.gapSec += dtRaw / 1000;
                res.gaps.push({ idx: i, durSec: dtRaw / 1000 });
                ev.push({ idx: i, type: 'gap', time: r.timeShort, badge: 'GAP', desc: `Saut temporel de ${fmtDuration(dtRaw / 1000)} (pas d'enregistrement)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
            }

            S.mduCodes[r.mduHex] = (S.mduCodes[r.mduHex] || 0) + 1;
            if (r.pertVal > S.maxPert) { S.maxPert = r.pertVal; refs.maxPertIdx = i; }
            if (r.load > S.loadMax) S.loadMax = r.load;
            if (r.nw < S.nwMin) S.nwMin = r.nw;

            // Temps de marche (le temps d'un échantillon est attribué à l'état du point précédent)
            if (p && !gap) {
                if (p.DENA === 1) {
                    S.runSec += dt;
                    if (p.GRAV === 1) S.gravSec += dt;
                    if (p.drv > 0.1) {
                        if (p.drv < TH.DRV_MIN_AVG) S.drvLowSec += dt;
                        if (p.drv > TH.DRV_MAX_AVG) S.drvHighSec += dt;
                    }
                } else S.stopSec += dt;
            }
            if (r.DENA === 1) {
                if (r.drv > 0.1) { S.drvSum += r.drv; S.drvCnt++; if (r.drv < S.drvMin) S.drvMin = r.drv; if (r.drv > S.drvMax) S.drvMax = r.drv; }
                if (r.sp > 0.05) { S.spSum += r.sp; S.spCnt++; if (r.sp < S.spMin) S.spMin = r.sp; if (r.sp > S.spMax) S.spMax = r.sp; }
                if (r.ff > 0.5) { S.ffSum += r.ff; S.ffCnt++; if (r.ff < S.ffMin) S.ffMin = r.ff; if (r.ff > S.ffMax) S.ffMax = r.ff; S.ffLast = r.ff; }
            }

            // Pics PertValue > 200 % (épisodes)
            if (r.pertVal > TH.PERT_PEAK) {
                if (!pertPeakOpen) { S.pert200++; pertPeakOpen = true; if (refs.firstPert200Idx == null) refs.firstPert200Idx = i; }
            } else pertPeakOpen = false;

            // NetWeight < 0 (épisodes)
            if (r.nw < 0) {
                if (!nwNegOpen) { S.nwNegEpisodes++; nwNegOpen = true; if (refs.nwNegIdx == null) refs.nwNegIdx = i; ev.push({ idx: i, type: 'alarm', time: r.timeShort, badge: 'NW<0', desc: `Poids net négatif (${r.nw.toFixed(3).replace('.', ',')} kg) : tare ou sous-charge balance`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex }); }
            } else nwNegOpen = false;

            if (p) {
                if (r.PERT === 1 && p.PERT === 0) {
                    S.pertEdges++; if (refs.firstPertIdx == null) refs.firstPertIdx = i;
                    ev.push({ idx: i, type: 'pert', time: r.timeShort, badge: 'PERT=1', desc: `Perturbation balance (PertValue = ${r.pertVal.toFixed(1).replace('.', ',')} %)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.REFIL === 1 && p.REFIL === 0) {
                    S.refils++; refilStartNw = p.nw;
                    ev.push({ idx: i, type: 'refil', time: r.timeShort, badge: 'REFIL=1', desc: `Rechargement trémie (poids départ ${p.nw.toFixed(2).replace('.', ',')} kg)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.REFIL === 0 && p.REFIL === 1 && Number.isFinite(refilStartNw)) {
                    const added = p.nw - refilStartNw;
                    if (added > 0) S.refilKgSum += added;
                    refilStartNw = NaN;
                }
                if (r.SALR === 1 && p.SALR === 0) {
                    S.salrEdges++;
                    ev.push({ idx: i, type: 'alarm', time: r.timeShort, badge: 'SALR=1', desc: 'Alarme système active', nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.DENA === 1 && p.DENA === 1 && r.GRAV !== p.GRAV) {
                    ev.push({ idx: i, type: 'vol', time: r.timeShort, badge: r.GRAV ? 'GRAV=1' : 'GRAV=0', desc: r.GRAV ? 'Retour en régulation gravimétrique' : `Passage volumétrique (FF = ${r.ff.toFixed(1).replace('.', ',')} kg/h)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                // Arrêt DENA 1 -> 0
                if (r.DENA === 0 && p.DENA === 1) {
                    S.stops++; stopStartIdx = i; lastRunIdx = i - 1;
                    if (refs.firstStopIdx == null) refs.firstStopIdx = i;
                    ev.push({ idx: i, type: 'stop', time: r.timeShort, badge: 'DENA=0', desc: 'Arrêt (Drive Enable retiré)', nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                // Redémarrage DENA 0 -> 1 : mesure chute FF / AdaptGain
                if (r.DENA === 1 && p.DENA === 0 && stopStartIdx >= 0) {
                    const stopDur = (r.ts - rows[stopStartIdx].ts) / 1000;
                    if (stopDur < TH.MICROSTOP_SEC) S.microStops++;
                    const ffBefore = rows[lastRunIdx].ff;
                    let ffMinAfter = Infinity, gMin = Infinity;
                    for (let k = i; k < rows.length && (rows[k].ts - r.ts) / 1000 <= TH.RESTART_WIN_SEC; k++) {
                        // Fenêtre limitée à la reprise elle-même : un REFIL/PERT ou un saut temporel la termine
                        if (rows[k].DENA !== 1 || rows[k].REFIL || rows[k].PERT) break;
                        if (k > i && rows[k].ts - rows[k - 1].ts > gapMs) break;
                        if (rows[k].ff > 0.5 && rows[k].ff < ffMinAfter) ffMinAfter = rows[k].ff;
                        if (rows[k].gain < gMin) gMin = rows[k].gain;
                    }
                    const drop = (ffBefore > 0.5 && Number.isFinite(ffMinAfter)) ? ((ffBefore - ffMinAfter) / ffBefore) * 100 : 0;
                    S.restarts++;
                    if (drop > TH.FF_RESTART_DROP_PCT) S.ffDropCount++;
                    if (drop > S.ffDropMaxPct) { S.ffDropMaxPct = drop; refs.ffDropIdx = i; }
                    if (gMin < S.gainMinAfterRestart) S.gainMinAfterRestart = gMin;
                    res.restarts.push({ idx: i, time: r.timeShort, stopDurSec: stopDur, ffBefore, ffMinAfter: Number.isFinite(ffMinAfter) ? ffMinAfter : null, ffDropPct: drop, gainMin: Number.isFinite(gMin) ? gMin : null });
                    stopStartIdx = -1;
                }
            }

            // Segments gravimétriques purs (D1 + bilan masse)
            const pure = r.DENA === 1 && r.GRAV === 1 && r.REFIL === 0 && r.PERT === 0;
            if (pure && !gap) { if (segStart < 0) segStart = i; }
            else { if (segStart >= 0) closeSegment(segStart, i - 1); segStart = pure ? i : -1; }

            // Fenêtres d'arrêt (D2)
            const still = r.DENA === 0 && r.REFIL === 0 && r.PERT === 0;
            if (still && !gap) { if (swStart < 0) swStart = i; }
            else { if (swStart >= 0) closeStopWindow(swStart, i - 1); swStart = still ? i : -1; }
        }
        if (segStart >= 0) closeSegment(segStart, rows.length - 1);
        if (swStart >= 0) closeStopWindow(swStart, rows.length - 1);

        res.segments.forEach(sg => {
            S.segCount++; S.lostKg += sg.lostRealKg; S.intKg += sg.intMfKg;
            if (!(S.r2Min <= sg.r2)) { S.r2Min = sg.r2; refs.r2BadIdx = sg.iStart; }
            if (sg.r2 < TH.R2_MIN) S.r2Bad++;
        });
        S.noiseMedG = median(noiseList);
        return res;
    }

    /** Agrège plusieurs synthèses de traces (multi-fichiers d'un même tube). */
    function mergeSummaries(list) {
        const T = emptySummary();
        const valid = (list || []).filter(s => s && s.pts > 0);
        if (!valid.length) return null;
        valid.sort((a, b) => (a.tStart || 0) - (b.tStart || 0));
        const sumKeys = ['files', 'pts', 'runSec', 'gravSec', 'stopSec', 'gapCount', 'gapSec', 'drvSum', 'drvCnt', 'drvLowSec', 'drvHighSec', 'spSum', 'spCnt', 'ffSum', 'ffCnt',
            'stops', 'microStops', 'restarts', 'ffDropCount', 'pertEdges', 'pert200', 'refils', 'refilKgSum', 'salrEdges', 'nwNegEpisodes', 'segCount', 'lostKg', 'intKg', 'r2Bad', 'stopWinCount', 'driftWinCount'];
        const minKeys = ['tStart', 'drvMin', 'spMin', 'ffMin', 'gainMinAfterRestart', 'nwMin', 'r2Min'];
        const maxKeys = ['tEnd', 'drvMax', 'spMax', 'ffMax', 'loadMax', 'ffDropMaxPct', 'maxPert', 'noiseMaxG'];
        const noiseMeds = [];
        for (const s of valid) {
            sumKeys.forEach(k => { T[k] += (s[k] || 0); });
            minKeys.forEach(k => { const v = s[k]; if (Number.isFinite(v) && !(T[k] <= v)) T[k] = v; });
            maxKeys.forEach(k => { const v = s[k]; if (Number.isFinite(v) && !(T[k] >= v)) T[k] = v; });
            if (Number.isFinite(s.driftMaxGmin) && !(Math.abs(T.driftMaxGmin) >= Math.abs(s.driftMaxGmin))) T.driftMaxGmin = s.driftMaxGmin;
            if (Number.isFinite(s.noiseMedG)) noiseMeds.push(s.noiseMedG);
            Object.entries(s.mduCodes || {}).forEach(([k, c]) => { T.mduCodes[k] = (T.mduCodes[k] || 0) + c; });
            if (Number.isFinite(s.ffLast)) T.ffLast = s.ffLast;
            if (s.sn && s.sn !== '-') { T.sn = s.sn; T.sw = s.sw; T.dev = s.dev; T.ver = s.ver; }
        }
        T.noiseMedG = median(noiseMeds);
        T.stopWins = [];
        for (const s of valid) { if (Array.isArray(s.stopWins)) T.stopWins.push(...s.stopWins); if (s.stopWinsTrunc) T.stopWinsTrunc = true; }
        T.stopWins.sort((a, b) => a[0] - b[0]);
        return T;
    }

    /** KPIs dérivés d'une synthèse (simple ou agrégée). */
    function derive(S) {
        if (!S) return null;
        const fin = (v) => (Number.isFinite(v) ? v : null);
        return {
            gravPct: S.runSec > 0 ? (S.gravSec / S.runSec) * 100 : null,
            depErrPct: (S.lostKg > 0.05 && S.intKg > 0.05) ? ((S.intKg - S.lostKg) / S.lostKg) * 100 : null,
            avgDrv: S.drvCnt > 0 ? S.drvSum / S.drvCnt : null,
            avgSp: S.spCnt > 0 ? S.spSum / S.spCnt : null,
            ffMean: S.ffCnt > 0 ? S.ffSum / S.ffCnt : null,
            ffSpreadPct: (S.ffCnt > 0 && S.ffMin > 0 && Number.isFinite(S.ffMax)) ? ((S.ffMax - S.ffMin) / S.ffMin) * 100 : null,
            r2Min: fin(S.r2Min), noiseMaxG: fin(S.noiseMaxG), noiseMedG: fin(S.noiseMedG), driftMaxGmin: fin(S.driftMaxGmin),
            runH: S.runSec / 3600, pert200PerDay: S.runSec > 0 ? S.pert200 / Math.max(1 / 24, S.runSec / 86400) : 0
        };
    }

    // ------------------------------------------------------------------
    // ANALYSE HISTORY : alarmes, tares, calibrations, arrêts, boots
    // ------------------------------------------------------------------
    function analyzeHistory(entries) {
        const H = {
            v: ANALYSIS_VERSION, n: 0, tStart: NaN, tEnd: NaN,
            alarms: {},          // code -> {name, occ, timed, reset, last}
            tares: [],           // {ts, value, origin}
            calibs: [],          // {ts, origin, corr, iff, matFed, ffTol, ignored, ok, manualIff}
            stoppedBy: {},       // "5 Stop Input" -> n
            startedBy: {},
            starts: 0, stopsCmd: 0, boots: 0, powerCuts: 0,
            iffLast: null, iffLastTs: NaN, calibCorrLast: null, calibCorrMin: null,
            setpointRatio: [], refillEna: [], cmdByOrigin: {},
            vidanges: []         // {ts, tEnd, origin, alarm56} : CommandStatus 2048 EMPTY FEEDER -> StoppedBy 8 Emptying
        };
        if (!entries || !entries.length) return H;
        let openCalib = null, openVid = null;
        let lastBootTs = NaN;
        for (const e of entries) {
            if (!Number.isFinite(e.ts)) continue;
            H.n++;
            if (!(H.tStart <= e.ts)) H.tStart = e.ts;
            if (!(H.tEnd >= e.ts)) H.tEnd = e.ts;
            if (openCalib && (e.ts - openCalib.ts) / 1000 > TH.CALIB_WINDOW_SEC) openCalib = null;
            if (openVid && (e.ts - openVid.ts) > 3600000) openVid = null; // vidange sans fin enregistrée

            if (e.kind === 'boot') { H.boots++; lastBootTs = e.ts; continue; }
            if (e.kind === 'alarm' && e.code === 56 && openVid && e.state !== 'RESET PENDING ALARM') openVid.alarm56 = true;
            if (e.kind === 'alarm' && e.code != null) {
                const a = H.alarms[e.code] || (H.alarms[e.code] = { code: e.code, name: e.label || ALARM_NAMES[e.code] || '', occ: 0, timed: 0, reset: 0, first: e.ts, last: e.ts });
                if (e.state === 'RESET PENDING ALARM') a.reset++;
                else if (e.state === 'NEW ALARM (TIMED)') a.timed++;
                else a.occ++;
                a.last = e.ts;
                if (e.code === 49 && e.state !== 'RESET PENDING ALARM') H.powerCuts++;
                if (openCalib && e.state !== 'RESET PENDING ALARM') {
                    if (e.code === 52) openCalib.ffTol = true;
                    if (e.code === 42) openCalib.ignored = true;
                }
                continue;
            }
            const cat = (e.cat || '').toLowerCase();
            if (e.kind === 'cmd') {
                const o = e.origin || '?';
                H.cmdByOrigin[o] = (H.cmdByOrigin[o] || 0) + 1;
                if (e.code === 16) H.starts++;
                if (e.code === 8) H.stopsCmd++;
                if (e.code === 2048) {
                    openVid = { ts: e.ts, tEnd: null, origin: e.origin, alarm56: false };
                    H.vidanges.push(openVid);
                }
                if (e.code === 1024) {
                    openCalib = { ts: e.ts, origin: e.origin, corr: null, iff: null, matFed: null, ffTol: false, ignored: false, manualIff: null };
                    H.calibs.push(openCalib);
                }
                continue;
            }
            if (e.kind === 'stop' && openVid && (e.code === 8 || /empty/i.test(e.label || ''))) { openVid.tEnd = e.ts; openVid = null; }
            if (e.kind === 'stop') { const k = (e.code != null ? e.code + ' ' : '') + (e.label || ''); H.stoppedBy[k.trim()] = (H.stoppedBy[k.trim()] || 0) + 1; continue; }
            if (e.kind === 'start') { const k = (e.code != null ? e.code + ' ' : '') + (e.label || ''); H.startedBy[k.trim()] = (H.startedBy[k.trim()] || 0) + 1; continue; }
            if (e.kind === 'param') {
                if (cat === 'tareweight' && e.value != null) H.tares.push({ ts: e.ts, value: e.value, origin: e.origin });
                else if (cat === 'calibcorrlimit' && e.value != null) {
                    H.calibCorrLast = e.value;
                    H.calibCorrMin = H.calibCorrMin == null ? e.value : Math.min(H.calibCorrMin, e.value);
                    if (openCalib) openCalib.corr = e.value;
                } else if (cat === 'initialfeedfact' && e.value != null) {
                    const bySystem = /system/i.test(e.origin || '');
                    if (openCalib && bySystem) openCalib.iff = e.value;
                    else if (openCalib && !bySystem) openCalib.manualIff = e.value;
                    if (e.value > 0) { H.iffLast = e.value; H.iffLastTs = e.ts; }
                } else if (cat === 'calibmatfed' && e.value != null) {
                    if (openCalib) openCalib.matFed = e.value;
                } else if (cat === 'setpointratio' && e.value != null) H.setpointRatio.push({ ts: e.ts, value: e.value });
                else if (cat === 'refillena') H.refillEna.push({ ts: e.ts, value: e.code, label: e.label });
            }
            // RESETWHILERUNNING juste après un boot = coupure secteur en marche (déjà compté via l'alarme)
            void lastBootTs;
        }
        H.calibs.forEach(c => {
            c.ok = (c.corr != null && c.corr >= TH.CALIB_CORR_MIN) && (c.iff != null && c.iff > 0) && !c.ffTol && !c.ignored;
            c.iffZero = c.iff === 0;
        });
        // Tares : sauts et dérive
        const t = H.tares;
        H.tareJumps = [];
        for (let k = 1; k < t.length; k++) {
            const d = t[k].value - t[k - 1].value;
            const pct = t[k - 1].value !== 0 ? Math.abs(d / t[k - 1].value) * 100 : 100;
            if (Math.abs(d) >= TH.TARE_JUMP_KG && pct >= TH.TARE_JUMP_PCT) H.tareJumps.push({ ts: t[k].ts, from: t[k - 1].value, to: t[k].value, delta: d, pct });
        }
        H.tareDriftKg30d = null;
        if (t.length >= 3 && (t[t.length - 1].ts - t[0].ts) > 86400000) {
            const reg = linReg(t.map(x => (x.ts - t[0].ts) / (86400000 * 30)), t.map(x => x.value));
            H.tareDriftKg30d = reg.slope;
        }
        H.tareLast = t.length ? t[t.length - 1].value : null;
        return H;
    }

    // Occurrences = PENDING + NEW ALARM ; un « NEW ALARM (TIMED) » est l'escalade d'un PENDING (non recompté)
    function alarmOcc(H, code) { const a = H && H.alarms && H.alarms[code]; return a ? Math.max(a.occ, a.timed) : 0; }

    // ------------------------------------------------------------------
    // SUIVI DANS LE TEMPS : zéro après vidange, évolution à l'arrêt, CatchTests
    // ------------------------------------------------------------------
    /**
     * Zéro après vidange : pour chaque vidange du History (EMPTY FEEDER, fin = StoppedBy 8),
     * poids moyen de la première fenêtre d'arrêt stable de la Trace qui suit (≤ 180 s).
     * Trémie vide, ce poids devrait être proche de 0 : un résidu qui varie trahit un zéro qui dérive.
     */
    function zeroChecks(stopWins, H) {
        const out = { list: [], valid: [], jumps: [], trendKg30d: null, last: null };
        if (!H || !H.vidanges || !H.vidanges.length) return out;
        const wins = (stopWins || []).filter(w => Array.isArray(w) && w[1] >= TH.STOPWIN_MIN_SEC);
        for (const v of H.vidanges) {
            const te = Number.isFinite(v.tEnd) ? v.tEnd : v.ts;
            const w = wins.find(x => x[0] >= te - 5000 && x[0] <= te + TH.ZERO_FENETRE_SEC * 1000);
            const r = { ts: te, origin: v.origin || '', alarm56: !!v.alarm56, residuKg: w ? w[2] : null, sigmaG: w ? w[3] : null, durSec: w ? w[1] : null };
            out.list.push(r);
            if (w) out.valid.push(r);
        }
        const val = out.valid;
        for (let k = 1; k < val.length; k++) {
            const d = val[k].residuKg - val[k - 1].residuKg;
            if (Math.abs(d) >= TH.ZERO_SAUT_KG) out.jumps.push({ ts: val[k].ts, from: val[k - 1].residuKg, to: val[k].residuKg, delta: d });
        }
        if (val.length >= 3 && (val[val.length - 1].ts - val[0].ts) > 86400000) {
            out.trendKg30d = linReg(val.map(x => (x.ts - val[0].ts) / (86400000 * 30)), val.map(x => x.residuKg)).slope;
        }
        out.last = val.length ? val[val.length - 1] : null;
        return out;
    }

    /**
     * Évolution à l'arrêt : bruit σ et |pente| des fenêtres d'arrêt, premier tiers contre dernier tiers
     * de la période couverte par les traces (≥ 7 jours et ≥ 6 fenêtres par tiers pour conclure).
     */
    function evolution(traceSummaries) {
        const sums = (traceSummaries || []).filter(s => s && s.pts > 0 && Number.isFinite(s.tStart)).sort((a, b) => a.tStart - b.tStart);
        const wins = [];
        sums.forEach(s => (s.stopWins || []).forEach(w => { if (Array.isArray(w)) wins.push(w); }));
        wins.sort((a, b) => a[0] - b[0]);
        const files = sums.map(s => { const d = derive(s); return { t: s.tStart, tEnd: s.tEnd, noiseMedG: d.noiseMedG, noiseMaxG: d.noiseMaxG, driftMaxGmin: d.driftMaxGmin, ffMean: d.ffMean, gravPct: d.gravPct }; });
        const out = { files, wins, spanDays: 0, sigma: null, derive: null };
        if (wins.length < 2) return out;
        const t0 = wins[0][0], t1 = wins[wins.length - 1][0];
        out.spanDays = (t1 - t0) / 86400000;
        if (out.spanDays < TH.TENDANCE_JOURS) return out;
        const tiers = (x) => x[0] < t0 + (t1 - t0) / 3 ? 0 : x[0] > t1 - (t1 - t0) / 3 ? 2 : 1;
        const debut = wins.filter(w => tiers(w) === 0), fin = wins.filter(w => tiers(w) === 2);
        const cmp = (f) => {
            const a = debut.map(f).filter(Number.isFinite), b = fin.map(f).filter(Number.isFinite);
            if (a.length < 6 || b.length < 6) return null;
            const ma = median(a), mb = median(b);
            return { debut: ma, fin: mb, ratio: ma > 0 ? mb / ma : (mb > 0 ? Infinity : 1), nDebut: a.length, nFin: b.length };
        };
        out.sigma = cmp(w => w[3]);
        out.derive = cmp(w => (w[4] == null ? NaN : Math.abs(w[4])));
        return out;
    }

    /** CatchTests saisis pour une machine (du plus ancien au plus récent) : dernier verdict et évolution. */
    function catchSummary(catches) {
        const list = (catches || []).filter(c => c && Number.isFinite(c.errPct)).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
        if (!list.length) return null;
        const last = list[list.length - 1];
        const verdict = Math.abs(last.errPct) <= 0.5 ? 'ok' : Math.abs(last.errPct) <= 1.0 ? 'warn' : 'crit';
        return { n: list.length, last, prev: list.length > 1 ? list[list.length - 2] : null, verdict, list };
    }

    /** Données de suivi d'une machine : toutes ses traces + History fusionné + CatchTests. */
    function tubeExtras(traceSummaries, H, catches) {
        const S = mergeSummaries(traceSummaries);
        return { zero: zeroChecks(S ? S.stopWins : [], H), evol: evolution(traceSummaries), catches: catchSummary(catches) };
    }

    // ------------------------------------------------------------------
    // CONSTATS EXPERTS (5 détecteurs balance + diagnostics process)
    // ------------------------------------------------------------------
    function buildFindings(S, H, refs, extra) {
        extra = extra || {};
        refs = refs || {};
        const F = [];
        const add = (sev, det, title, desc, action, targetIdx, metro) => F.push({ sev, det, title, desc, action, targetIdx: (targetIdx == null ? null : targetIdx), metro: !!metro });
        const D = derive(S);
        const hasTrace = !!(S && S.pts > 0);
        const hasHist = !!(H && H.n > 0);
        const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '-');

        // ---- D1 : point dur / frottement
        if (hasTrace && S.segCount > 0 && D.r2Min < TH.R2_MIN) {
            add('crit', 'D1', `Point dur / frottement balance (R² min = ${f(D.r2Min, 4)})`,
                `${nb(S.r2Bad, 'segment gravimétrique pur', 'segments gravimétriques purs')} sur ${S.segCount} : décroissance de NetWeight non linéaire vis-à-vis de ∫DriveCommand (seuil ${f(TH.R2_MIN, 3)}).`,
                'Test de frottement § 6.4.5 : vérifier contacts mécaniques (manchettes, câbles, capots), dépôt sous plateau, puis contrôle Zéro/Span.', refs.r2BadIdx, true);
        }
        if (hasHist && H.calibCorrLast != null && H.calibCorrLast < TH.CALIB_CORR_MIN) {
            add('crit', 'D1', `CalibCorrLimit dernière calibration = ${f(H.calibCorrLast, 1)} % (< ${TH.CALIB_CORR_MIN} %)`,
                `La corrélation interne KCM de la dernière CALIB FF est insuffisante (min historique ${f(H.calibCorrMin, 1)} %) : linéarité dégradée / frottement probable.`,
                'Refaire une CALIB FF après contrôle mécanique (frottement § 6.4.5) ; vérifier l\'écoulement produit.', null, true);
        } else if (hasHist && H.calibCorrMin != null && H.calibCorrMin < TH.CALIB_CORR_MIN) {
            add('warn', 'D1', `Calibrations FF passées avec CalibCorrLimit < ${TH.CALIB_CORR_MIN} % (min ${f(H.calibCorrMin, 1)} %)`,
                `La dernière calibration est correcte (${f(H.calibCorrLast, 1)} %) mais l'historique contient des échecs de linéarité.`,
                'Surveiller la répétabilité des calibrations.', null, true);
        }

        // ---- D2 : bruit / dérive capteur à l'arrêt
        if (hasTrace && Number.isFinite(S.noiseMaxG) && S.noiseMaxG > TH.NOISE_G) {
            add(S.noiseMaxG > TH.NOISE_CRIT_G ? 'crit' : 'warn', 'D2', `Bruit balance à l'arrêt σ = ${f(S.noiseMaxG, 1)} g (> ${TH.NOISE_G} g)`,
                `Sur ${nb(S.stopWinCount, 'fenêtre', 'fenêtres', 'aucune fenêtre')} DENA=0 & REFIL=0 (≥ ${TH.STOPWIN_MIN_SEC} s), l'écart-type détendancé du NetWeight atteint ${f(S.noiseMaxG, 1)} g (médiane ${f(S.noiseMedG, 1)} g).`,
                'Rechercher les sources vibratoires (machines voisines, agitateur, ventilation), vérifier les silent-blocs et la fixation du châssis.', refs.noiseIdx, true);
        }
        if (hasTrace && Number.isFinite(S.driftMaxGmin) && Math.abs(S.driftMaxGmin) > TH.DRIFT_G_MIN) {
            add('crit', 'D2', `Dérive capteur K-SFT à l'arrêt : ${f(S.driftMaxGmin, 1)} g/min`,
                `Le poids évolue de façon continue alors que la vis est arrêtée (seuil ±${TH.DRIFT_G_MIN} g/min) : fuite produit, dérive thermique du capteur ou contrainte mécanique.`,
                'Vérifier l\'étanchéité trémie/vis, les manchettes souples et la stabilité thermique ; contrôler le capteur K-SFT.', refs.driftIdx, true);
        }

        // ---- D3 : justesse (SPAN) & FeedFactor
        if (hasHist) {
            const ffTol = alarmOcc(H, 52);
            const iffZero = H.calibs.filter(c => c.iffZero).length;
            if (iffZero > 0) {
                add('crit', 'D3', `Échec de calibration FF : InitialFeedFact = 0 (${iffZero}×)`,
                    `${nb(iffZero, 'calibration a', 'calibrations ont')} renvoyé un FeedFactor nul${H.calibs.some(c => c.manualIff) ? ' puis une valeur forcée manuellement (HPORT1/Local)' : ''}.`,
                    'Contrôler la vis (bourrage, usure), le produit et l\'étalonnage balance avant de recalibrer ; éviter de forcer l\'IFF à la main.', null, true);
            }
            if (ffTol > 0) {
                add(ffTol >= 3 ? 'crit' : 'warn', 'D3', `Alarme 52 FF TOLERANCE (${ffTol}×)`,
                    'Le FeedFactor sort de sa tolérance : dérive de justesse, variation de densité produit ou calibration échouée.',
                    'Réaliser un CatchTest (balance étalon vs totalisateur) et vérifier le SPAN.', null, true);
            }
        }
        if (hasTrace && hasHist && H.iffLast > 0 && D.ffMean != null) {
            const dev = ((D.ffMean - H.iffLast) / H.iffLast) * 100;
            if (Math.abs(dev) > TH.FF_DEV_PCT) {
                add('warn', 'D3', `AveFeedFactor moyen ${f(D.ffMean, 1)} kg/h vs IFF ${f(H.iffLast, 1)} kg/h (${dev >= 0 ? '+' : ''}${f(dev, 1)} %)`,
                    `Écart > ${TH.FF_DEV_PCT} % entre le facteur adaptatif et la dernière calibration : changement produit, usure vis ou dérive SPAN.`,
                    'Recalibrer (CALIB FF) et valider par CatchTest.', null, true);
            }
        }

        // ---- Bilan masse vs peson
        if (hasTrace && D.depErrPct != null) {
            const e = D.depErrPct;
            if (Math.abs(e) > TH.MASS_ERR_OK_PCT) {
                add(Math.abs(e) > TH.MASS_ERR_CRIT_PCT ? 'crit' : 'warn', 'P4', `Bilan masse vs peson : ${e >= 0 ? '+' : ''}${f(e, 2)} %`,
                    `Sur ${nb(S.segCount, 'segment pur', 'segments purs')}, ∫Massflow = ${f(S.intKg, 2)} kg contre −ΔNetWeight = ${f(S.lostKg, 2)} kg.`,
                    'Planifier un contrôle métrologique (tarage + poids étalons + CatchTest).', null, true);
            }
        }

        // ---- D4 : tare & sous-charge
        if (hasHist) {
            const und = alarmOcc(H, 54);
            if (und > 0) add('warn', 'D4', `Alarme 54 SCALE UNDERRANGE (${und}×)`, 'Sous-charge balance K-SFT : capteur déchargé, mauvaise tare ou trémie soulevée.', 'Vérifier la tare (§ 6.4.4), l\'absence de butée mécanique et le câblage capteur.', null, true);
            if (H.tareJumps && H.tareJumps.length) {
                const j = H.tareJumps[H.tareJumps.length - 1];
                add('warn', 'D4', `Variation brutale de tare (${H.tareJumps.length}×, dernière ${f(j.from, 3)} → ${f(j.to, 3)} kg)`,
                    'Écart important entre deux tarages successifs : tarage réalisé trémie non vide ou intervention mécanique.', 'Refaire la tare trémie vide et propre ; tracer l\'intervention.', null, true);
            }
            if (H.tareDriftKg30d != null && Math.abs(H.tareDriftKg30d) > TH.TARE_DRIFT_KG_30D) {
                add('warn', 'D4', `Dérive lente de la tare : ${H.tareDriftKg30d >= 0 ? '+' : ''}${f(H.tareDriftKg30d, 3)} kg / 30 j`,
                    `Le poids mort augmente/diminue régulièrement sur ${H.tares.length} tarages : colmatage ou encrassement de la trémie probable.`, 'Nettoyer la trémie et la vis, puis refaire la tare.', null, true);
            }
        }
        if (hasTrace && S.nwNegEpisodes > 0) {
            add('warn', 'D4', `NetWeight négatif (${nb(S.nwNegEpisodes, 'épisode')}, min ${f(S.nwMin, 3)} kg)`, 'Le poids net passe sous zéro : tare erronée ou effort parasite soulevant la trémie.', 'Contrôler la tare (§ 6.4.4) et les liaisons souples.', refs.nwNegIdx, true);
        }

        // ---- D5 : fatigue mécanique / surcharges
        const ovr = hasHist ? alarmOcc(H, 53) : 0;
        if ((hasTrace && S.pert200 > 0) || ovr > 0) {
            const sev = (ovr >= 3 || (hasTrace && S.runSec >= 3600 && D.pert200PerDay > 20)) ? 'crit' : 'warn';
            add(sev, 'D5', `Surcharges balance : ${nb(hasTrace ? S.pert200 : 0, 'pic')} PertValue > ${TH.PERT_PEAK} %, ${nb(ovr, 'alarme', 'alarmes', 'aucune alarme')} 53 OVERRANGE`,
                `${hasTrace ? `PertValue max ${f(S.maxPert, 0)} % (≈ ${f(D.pert200PerDay, 1)} pics / jour de marche). ` : ''}Les chocs répétés (rechargement, coups sur la trémie) fatiguent le capteur K-SFT.`,
                'Amortir le rechargement (clapet, vitesse de remplissage), interdire les appuis sur la trémie, contrôler la butée de surcharge.', refs.firstPert200Idx != null ? refs.firstPert200Idx : refs.maxPertIdx, true);
        }

        // ---- Process : dimensionnement vis
        if (hasTrace && D.avgDrv != null) {
            if (D.avgDrv < TH.DRV_MIN_AVG) add('warn', 'P1', `Vis surdimensionnée (DriveCommand moyen ${f(D.avgDrv, 1)} %)`, `Commande entre ${f(S.drvMin, 1)} et ${f(S.drvMax, 1)} %, sous la plage optimale 20-80 %.`, 'Revoir le dimensionnement vis/réducteur (cible 35-60 %).', null, false);
            else if (D.avgDrv > TH.DRV_MAX_AVG) add('warn', 'P1', `Vis sous-dimensionnée (DriveCommand moyen ${f(D.avgDrv, 1)} %)`, 'Réserve de vitesse insuffisante pour corriger les écarts de débit.', 'Augmenter le pas de vis ou le rapport de réduction.', null, false);
        }
        // ---- Process : taux gravimétrique
        if (hasTrace && D.gravPct != null && S.runSec > 120) {
            if (D.gravPct < TH.GRAV_CRIT_PCT) add('crit', 'P3', `Taux gravimétrique faible : ${f(D.gravPct, 1)} %`, `Seulement ${fmtDuration(S.gravSec)} en GRAV sur ${fmtDuration(S.runSec)} de marche.`, 'Analyser les causes de passage volumétrique (refills trop fréquents, PERT, redémarrages).', null, false);
            else if (D.gravPct < TH.GRAV_WARN_PCT) add('warn', 'P3', `Taux gravimétrique perfectible : ${f(D.gravPct, 1)} %`, `${fmtDuration(S.runSec - S.gravSec)} en volumétrique sur ${fmtDuration(S.runSec)} de marche.`, 'Optimiser les seuils de rechargement et la durée de stabilisation.', null, false);
        }
        // ---- Process : micro-arrêts & resets FF
        if (hasTrace && (S.ffDropCount > 0 || S.microStops >= 3)) {
            add('warn', 'P2', `Micro-arrêts : ${nb(S.stops, 'arrêt')} dont ${S.microStops} de moins de ${TH.MICROSTOP_SEC / 60} min ; chute FF max ${f(S.ffDropMaxPct, 1)} %`,
                `${nb(S.ffDropCount, 'redémarrage', 'redémarrages')} avec chute d'AveFeedFactor > ${TH.FF_RESTART_DROP_PCT} % ; AdaptGain min après redémarrage ${f(S.gainMinAfterRestart, 0)} %.`,
                'Limiter les coupures DENA par l\'automate amont ; vérifier la gestion du FeedFactor à la reprise.', refs.ffDropIdx != null ? refs.ffDropIdx : refs.firstStopIdx, false);
        }
        if (hasHist) {
            const stopIn = Object.entries(H.stoppedBy).filter(([k]) => /^5\b|stop input/i.test(k)).reduce((a, [, v]) => a + v, 0);
            const zeroSp = Object.entries(H.stoppedBy).filter(([k]) => /^7\b|zero sp/i.test(k)).reduce((a, [, v]) => a + v, 0);
            if (zeroSp > 0) add('warn', 'P2', `Consigne tombée à 0 en marche (StoppedBy 7 Zero SP : ${zeroSp}×)`, 'Le doseur s\'arrête car la consigne reçue passe à 0 kg/h.', 'Vérifier la consigne envoyée par l\'automate (DIO/HPORT1).', null, false);
            if (stopIn >= 5) add('warn', 'P2', `Arrêts automate amont fréquents (StoppedBy 5 Stop Input : ${stopIn}×)`, 'Nombreux arrêts commandés par l\'entrée Stop (DIO).', 'Analyser la séquence de ligne amont.', null, false);
            const mdu = alarmOcc(H, 16);
            if (mdu > 0) add('crit', 'H16', `Défaut codeur variateur : alarme 16 MDU NO ENCODER (${mdu}×)`, 'Perte du retour codeur moteur (StoppedBy 20 MDU Alarm).', 'Contrôler câble/connecteur codeur, moteur et variateur MDU.', null, false);
            if (H.powerCuts > 0) add('warn', 'H49', `Coupure électrique en marche : alarme 49 RESETWHILERUNNING (${H.powerCuts}×)`, `${nb(H.boots, 'redémarrage KCM-III', 'redémarrages KCM-III')} au total.`, 'Vérifier l\'alimentation (onduleur, disjoncteur, arrêt d\'urgence).', null, false);
            const low = alarmOcc(H, 61);
            if (low > 0) add('warn', 'H61', `Alarme 61 LOW ADAPT GAIN (${low}×)`, 'Instabilité gravimétrique prolongée.', 'Vérifier l\'écoulement produit, les perturbations et les paramètres de régulation.', null, false);
            const rex = alarmOcc(H, 57);
            if (rex > 0) add('warn', 'H57', `Alarme 57 REFILL EXPIRED (${rex}×)`, 'Le rechargement n\'a pas abouti dans le temps imparti.', 'Vérifier l\'alimentation amont (vanne, niveau silo, voûtage).', null, false);
            const hi = alarmOcc(H, 43), lo = alarmOcc(H, 44);
            if (hi + lo >= 3) add('warn', 'H43', `Alarmes débit : ${hi}× MASSFLOW HIGH, ${lo}× MASSFLOW LOW`, 'Écarts de débit répétés vs consigne.', 'Vérifier l\'écoulement produit et le dimensionnement.', null, false);
        }

        // ---- D4 : zéro après vidange (trémie vide)
        const Z = extra.zero;
        if (Z && Z.last) {
            const r = Z.last.residuKg;
            if (r < TH.ZERO_NEGATIF_KG) {
                add('crit', 'D4', `Poids négatif après vidange : ${f(r, 3)} kg`,
                    `Trémie vidée (EMPTY FEEDER), la balance lit ${f(r, 3)} kg : le zéro est décalé vers le bas.`,
                    'Vérifier la tare trémie vide (§ 6.4.4), l\'absence d\'effort qui soulève la trémie, puis refaire la tare.', null, true);
            } else if (r > TH.ZERO_RESIDU_KG) {
                add('warn', 'D4', `Résidu après vidange : ${f(r, 3)} kg`,
                    `Après la dernière vidange, la balance lit encore ${f(r, 3)} kg (seuil ${f(TH.ZERO_RESIDU_KG, 1)} kg) : produit resté dans la trémie ou la vis, ou zéro décalé.`,
                    'Contrôler visuellement la trémie vide ; si elle est vide, refaire la tare et surveiller la dérive.', null, true);
            }
            if (Z.jumps.length) {
                const j = Z.jumps[Z.jumps.length - 1];
                add('warn', 'D4', `Résidu après vidange instable (${nb(Z.jumps.length, 'écart')} ≥ ${f(TH.ZERO_SAUT_KG, 1)} kg)`,
                    `Entre deux vidanges successives, le poids trémie vide passe de ${f(j.from, 3)} à ${f(j.to, 3)} kg : dérive du zéro ou vidange incomplète.`,
                    'Comparer avec un contrôle trémie vide ; si l\'écart se confirme, contrôler le capteur K-SFT.', null, true);
            }
            if (Z.trendKg30d != null && Math.abs(Z.trendKg30d) > TH.TARE_DRIFT_KG_30D) {
                add('warn', 'D4', `Zéro après vidange qui dérive : ${Z.trendKg30d >= 0 ? '+' : ''}${f(Z.trendKg30d, 3)} kg / 30 j`,
                    `Sur ${nb(Z.valid.length, 'vidange')}, le poids trémie vide évolue régulièrement : encrassement progressif ou dérive du capteur.`,
                    'Nettoyer la trémie, refaire la tare, puis suivre les prochaines vidanges.', null, true);
            }
        }
        // ---- D2 : évolution du bruit et de la dérive à l'arrêt dans le temps
        const E = extra.evol;
        if (E && E.sigma && E.sigma.ratio >= TH.TENDANCE_RATIO && E.sigma.fin > TH.NOISE_G / 2) {
            add('warn', 'D2', `Bruit à l'arrêt en hausse : ${f(E.sigma.debut, 1)} g puis ${f(E.sigma.fin, 1)} g`,
                `Médiane du σ des fenêtres d'arrêt, début contre fin de période (${f(E.spanDays, 0)} jours couverts).`,
                'Rechercher ce qui a changé (machine voisine, fixation, silent-blocs, câble capteur).', null, true);
        }
        if (E && E.derive && E.derive.ratio >= TH.TENDANCE_RATIO && E.derive.fin > TH.DRIFT_G_MIN / 2) {
            add('warn', 'D2', `Dérive à l'arrêt en hausse : ${f(E.derive.debut, 1)} puis ${f(E.derive.fin, 1)} g/min`,
                `Médiane de la pente des fenêtres d'arrêt, début contre fin de période (${f(E.spanDays, 0)} jours couverts).`,
                'Contrôler l\'étanchéité trémie et vis, la température du capteur et les liaisons souples.', null, true);
        }
        // ---- D3 : justesse mesurée par CatchTest
        const C = extra.catches;
        if (C && C.verdict !== 'ok') {
            add(C.verdict, 'D3', `Dernier CatchTest : ${C.last.errPct >= 0 ? '+' : ''}${f(C.last.errPct, 2)} % (${C.last.date || 'date inconnue'})`,
                `Écart entre le totalisateur KCM et la balance étalon${C.prev ? ` ; CatchTest précédent ${C.prev.errPct >= 0 ? '+' : ''}${f(C.prev.errPct, 2)} %` : ''}.`,
                C.verdict === 'crit' ? 'Contrôle Zéro/Span avec poids étalons, puis recalibration.' : 'Répéter le CatchTest pour confirmer.', null, true);
        }

        if (!F.some(x => x.sev !== 'ok')) {
            add('ok', 'OK', hasTrace ? `Aucune anomalie détectée${D.depErrPct != null ? ` (bilan ${D.depErrPct >= 0 ? '+' : ''}${f(D.depErrPct, 2)} %, R² ${f(D.r2Min, 4)})` : ''}` : 'Aucune anomalie dans les journaux History',
                hasTrace ? `${nb(S.segCount, 'segment gravimétrique pur', 'segments gravimétriques purs')}, ${nb(S.stopWinCount, 'fenêtre d\'arrêt analysée', 'fenêtres d\'arrêt analysées', 'aucune fenêtre d\'arrêt analysée')}.` : `${nb(H ? H.n : 0, 'événement analysé', 'événements analysés')}.`,
                'RAS - poursuivre la surveillance périodique.', null, false);
        }
        const order = { crit: 0, warn: 1, info: 2, ok: 3 };
        F.sort((a, b) => order[a.sev] - order[b.sev]);
        return F;
    }

    /** Score de priorité métrologique (Détecteur 5 : classement préventif). */
    function priorityScore(S, H, findings) {
        const br = {};
        br.constats = (findings || []).reduce((a, x) => a + (x.metro ? (x.sev === 'crit' ? 10 : x.sev === 'warn' ? 3 : 0) : (x.sev === 'crit' ? 4 : x.sev === 'warn' ? 1 : 0)), 0);
        br.pert200 = S ? Math.min(15, S.pert200 * 0.5) : 0;
        br.overrange = H ? 2 * alarmOcc(H, 53) : 0;
        br.underrange = H ? 1.5 * alarmOcc(H, 54) : 0;
        br.ffTol = H ? 2 * alarmOcc(H, 52) : 0;
        const score = Object.values(br).reduce((a, b) => a + b, 0);
        return { score: Math.round(score * 10) / 10, breakdown: br };
    }

    function healthOf(findings) {
        if ((findings || []).some(f => f.sev === 'crit')) return 'crit';
        if ((findings || []).some(f => f.sev === 'warn')) return 'warn';
        return 'ok';
    }

    /** Synthèse tube : traces agrégées + History fusionné. */
    /**
     * Écarte les synthèses de traces doublonnées ou entièrement incluses dans une autre
     * (même export déposé deux fois, export cumulatif) et mesure les chevauchements partiels.
     */
    function dedupeTraceSummaries(list) {
        const v = (list || []).filter(s => s && s.pts > 0 && Number.isFinite(s.tStart) && Number.isFinite(s.tEnd))
            .sort((a, b) => (b.tEnd - b.tStart) - (a.tEnd - a.tStart) || b.pts - a.pts);
        const kept = [];
        let dropped = 0, overlapSec = 0;
        for (const s of v) {
            if (kept.some(k => s.tStart >= k.tStart && s.tEnd <= k.tEnd)) { dropped++; continue; }
            kept.forEach(k => { const o = Math.min(k.tEnd, s.tEnd) - Math.max(k.tStart, s.tStart); if (o > 0) overlapSec += o / 1000; });
            kept.push(s);
        }
        // Synthèses sans horodatage exploitable : conservées telles quelles
        (list || []).forEach(s => { if (s && s.pts > 0 && !(Number.isFinite(s.tStart) && Number.isFinite(s.tEnd))) kept.push(s); });
        return { kept, dropped, overlapSec };
    }

    function summarizeTube(tubeId, traceSummaries, H, catches) {
        const dd = dedupeTraceSummaries(traceSummaries);
        const S = mergeSummaries(dd.kept);
        const X = tubeExtras(dd.kept, H, catches);
        const findings = buildFindings(S, H, {}, X);
        if (dd.dropped || dd.overlapSec > 10) {
            findings.push({ sev: 'warn', det: 'DATA', metro: false, targetIdx: null,
                title: dd.overlapSec > 10 ? `Traces qui se chevauchent (${fmtDuration(dd.overlapSec)}) : compteurs possiblement surestimés` : `${nb(dd.dropped, 'trace en double ignorée', 'traces en double ignorées')}`,
                desc: `${nb(dd.dropped, 'fichier entièrement inclus dans un autre écarté', 'fichiers entièrement inclus dans un autre écartés', 'aucun fichier écarté')} ; chevauchement partiel restant : ${fmtDuration(dd.overlapSec)}.`,
                action: 'Supprimer les exports redondants du dossier Drive de la machine.' });
            if (findings.length > 1 && findings[0].sev === 'ok') findings.shift();
        }
        const D = derive(S) || {};
        const pr = priorityScore(S, H, findings);
        const lastCalib = H && H.calibs.length ? H.calibs[H.calibs.length - 1] : null;
        return {
            v: ANALYSIS_VERSION, tube: tubeId, health: (S || (H && H.n)) ? healthOf(findings) : 'none',
            score: pr.score, scoreBreakdown: pr.breakdown,
            sn: S ? S.sn : '-', sw: S ? S.sw : (H && H.boots ? '' : '-'), dev: S ? S.dev : '-',
            traceFiles: S ? S.files : 0, pts: S ? S.pts : 0, dupTraces: dd.dropped, overlapSec: dd.overlapSec,
            tStart: S ? S.tStart : (H ? H.tStart : NaN), tEnd: S ? S.tEnd : (H ? H.tEnd : NaN),
            runH: S ? S.runSec / 3600 : 0,
            gravPct: D.gravPct, depErrPct: D.depErrPct, r2Min: D.r2Min, avgDrv: D.avgDrv, ffMean: D.ffMean,
            noiseMaxG: D.noiseMaxG, driftMaxGmin: D.driftMaxGmin,
            stops: S ? S.stops : 0, microStops: S ? S.microStops : 0, pertEdges: S ? S.pertEdges : 0, pert200: S ? S.pert200 : 0, maxPert: S ? S.maxPert : 0,
            ffDropMaxPct: S ? S.ffDropMaxPct : 0,
            hist: H ? {
                n: H.n, a53: alarmOcc(H, 53), a54: alarmOcc(H, 54), a52: alarmOcc(H, 52), a61: alarmOcc(H, 61), a16: alarmOcc(H, 16), a49: H.powerCuts,
                calibs: H.calibs.length, calibFails: H.calibs.filter(c => !c.ok).length,
                calibCorrLast: H.calibCorrLast, iffLast: H.iffLast, tareLast: H.tareLast, tareDriftKg30d: H.tareDriftKg30d,
                tareJumps: (H.tareJumps || []).length, boots: H.boots,
                lastCalibTs: lastCalib ? lastCalib.ts : null
            } : null,
            zero: X.zero.list.length ? { n: X.zero.list.length, nValid: X.zero.valid.length, last: X.zero.last ? X.zero.last.residuKg : null,
                lastTs: X.zero.last ? X.zero.last.ts : null, jumps: X.zero.jumps.length, trendKg30d: X.zero.trendKg30d } : null,
            evol: { spanDays: X.evol.spanDays, files: X.evol.files.length,
                sigmaDebut: X.evol.sigma ? X.evol.sigma.debut : null, sigmaFin: X.evol.sigma ? X.evol.sigma.fin : null,
                deriveDebut: X.evol.derive ? X.evol.derive.debut : null, deriveFin: X.evol.derive ? X.evol.derive.fin : null },
            catchTest: X.catches ? { n: X.catches.n, errPct: X.catches.last.errPct, date: X.catches.last.date || '', verdict: X.catches.verdict } : null,
            findings: findings.map(x => ({ sev: x.sev, det: x.det, title: x.title, metro: x.metro }))
        };
    }

    /** Comparaison inter-machines de l'écart AveFeedFactor / InitialFeedFact (z-score robuste). */
    function fleetFeedFactorOutliers(tubeSummaries) {
        const devs = [];
        for (const t of tubeSummaries) {
            if (t && t.ffMean > 0 && t.hist && t.hist.iffLast > 0) devs.push({ tube: t.tube, dev: ((t.ffMean - t.hist.iffLast) / t.hist.iffLast) * 100 });
        }
        if (devs.length < 4) return { devs, outliers: [], median: NaN, mad: NaN };
        const med = median(devs.map(d => d.dev));
        // Plancher de 1 % : évite qu'un écart infime soit « atypique » quand la moitié du parc est identique
        const mad = Math.max(1.0, median(devs.map(d => Math.abs(d.dev - med))) * 1.4826);
        devs.forEach(d => { d.z = (d.dev - med) / mad; });
        return { devs, outliers: devs.filter(d => Math.abs(d.z) > TH.FLEET_FF_Z), median: med, mad };
    }

    /** Clé de tri depuis le nom KCM : Trace_20250314T091500_LWF.txt -> "20250314T091500" (sinon ''). */
    function fileDateKey(name) {
        const m = String(name || '').match(/(\d{8})[T_-]?(\d{6})?/);
        return m ? m[1] + 'T' + (m[2] || '000000') : '';
    }
    /** Tri du plus récent au plus ancien (spec v2 §2). */
    function sortFilesNewestFirst(list) {
        return list.sort((a, b) => {
            const ka = fileDateKey(a.name), kb = fileDateKey(b.name);
            if (ka !== kb) return ka < kb ? 1 : -1;
            return String(b.name).localeCompare(String(a.name));
        });
    }

    /** Calculateur CatchTest : masse pesée étalon vs totalisateur KCM. */
    function catchTest(refKg, kcmKg) {
        if (!(refKg > 0) || !(kcmKg >= 0)) return null;
        const errPct = ((kcmKg - refKg) / refKg) * 100;
        return { errPct, corrFactor: refKg / Math.max(1e-9, kcmKg), verdict: Math.abs(errPct) <= 0.5 ? 'ok' : (Math.abs(errPct) <= 1.0 ? 'warn' : 'crit') };
    }

    const KCM = {
        ANALYSIS_VERSION, TH, TUBE_NUMBERS, MACHINE_IDS, MDU_STATUS, ALARM_NAMES,
        isValidTubeNum, zoneOf, extractMachineIdFromPath, decodeBytes, parseTs, fmtTs, fmtDuration, normMdu,
        classifyText, parseTrace, parseHistory, mergeHistories, analyzeTrace, mergeSummaries, derive,
        analyzeHistory, alarmOcc, buildFindings, priorityScore, healthOf, summarizeTube,
        fleetFeedFactorOutliers, catchTest, linReg, median, dedupeTraceSummaries, zeroChecks, evolution, catchSummary, tubeExtras, fileDateKey, sortFilesNewestFirst
    };
    root.KCM = KCM;
    if (typeof module !== 'undefined' && module.exports) module.exports = KCM;
})(typeof window !== 'undefined' ? window : globalThis);
