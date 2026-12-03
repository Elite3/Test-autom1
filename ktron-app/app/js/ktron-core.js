(function (root) {
    'use strict';

    // Version de l'algorithme : toute modification des calculs DOIT l'incrémenter
    // (invalide les synthèses mises en cache dans la Google Sheet).
    const ANALYSIS_VERSION = 19;

    // ------------------------------------------------------------------
    // Seuils (spec §4) - centralisés pour réglage terrain
    // ------------------------------------------------------------------
    const TH = {
        GAP_SEC: 25,              // au-delà : saut temporel (gap), pas d'intégration
        HORLOGE_SAUT_JOURS: 180,  // saut en avant plus grand dans un même fichier : horloge du KCM remise à l'heure…
        HORLOGE_SEGMENT_MAX_H: 48, // …si la partie d'avant (depuis le début du fichier ou un démarrage) est courte
        HORLOGE_RECUL_MAX_SEC: 3600, // petits retours en arrière tolérés (resynchronisation, changement d'heure)
        SEG_MIN_SEC: 45,          // D1 : durée mini segment gravimétrique pur
        SEG_MIN_KG: 0.03,         // D1 : perte de poids mini pour calculer R²
        R2_MIN: 0.900,            // D1 : linéarité NetWeight vs ∫DriveCommand, Critique en dessous (seuils du site)
        R2_WARN: 0.970,           // D1 : À surveiller en dessous
        CALIB_CORR_MIN: 85,       // D1 : CalibCorrLimit mini (%)
        STOPWIN_MIN_SEC: 10,      // D2 : fenêtre d'arrêt mini analysée
        STOPWIN_SETTLE_SEC: 2,    // D2 : temps de stabilisation ignoré après l'arrêt
        STOPWIN_DRIFT_MIN_SEC: 30,// D2 : durée mini pour estimer une dérive fiable
        NOISE_G: 100,             // D2 : σ(NetWeight) à l'arrêt (g), À surveiller au-dessus (seuils du site : vibrations de ligne)
        NOISE_CRIT_G: 1000,       // D2 : Critique au-dessus, si durable
        INTERV_STEP_KG: 0.3,      // D2 : marche de poids durable dans une fenêtre d'arrêt = intervention (produit ajouté / retiré), pas du bruit
        HIST_RECENT_DAYS: 30,     // History : alarmes et calibrations plus anciennes = antécédents (pas d'état Critique)
        MIN_PROD_H: 1.0,          // traces : moins d'1 h de marche = non représentatif (état « À analyser », score 0)
        DRIFT_G_MIN: 20,          // D2 : |dNetWeight/dt| à l'arrêt (g/min)
        FF_DEV_PCT: 10,           // D3 : écart AveFeedFactor vs dernier InitialFeedFact
        FLEET_FF_Z: 2.5,          // D3 : écart inter-machines (z-score robuste)
        MASS_ERR_OK_PCT: 1.8,     // Bilan masse vs peson
        MASS_ERR_CRIT_PCT: 3.0,
        TARE_JUMP_PCT: 5,         // D4 : variation brutale entre deux tares
        TARE_JUMP_KG: 0.3,
        TARE_DRIFT_KG_30D: 0.25,  // D4 : dérive lente de la tare (kg / 30 j), calculée dans une même configuration de trémie
        TARE_PALIER_ECART_KG: 1.5,// paliers de tare : trémie simple / double hauteur… (écart entre paliers > 1,5 kg)
        TARE_PALIER_MIN_N: 3,     // un palier (configuration de trémie) compte au moins 3 tarages  // D4 : dérive lente de la tare (kg / 30 j)
        PERT_PEAK: 200,           // D5 : pic PertValue (%)
        DRV_MIN_AVG: 15,          // Process : vis surdimensionnée (information)
        DRV_LOW_WARN: 3,          // Process : À surveiller seulement sous 3 % de DriveCommand moyen
        DRV_MAX_AVG: 85,          // Process : vis sous-dimensionnée
        GRAV_WARN_PCT: 94,
        GRAV_CRIT_PCT: 80,
        MICROSTOP_SEC: 300,       // arrêt < 5 min = micro-arrêt
        PROD_MARCHE_MIN_SEC: 15,  // production : vis en marche (DENA=1) au moins 15 s (un essai de vis de quelques secondes n'en est pas)
        PROD_BORD_MIN_SEC: 8,     // marche coupée par le début ou la fin du fichier : 8 s suffisent (fichier tourné en production)
        PROD_CYCLES_MIN: 3,       // dosage par cycles courts : au moins 3 marches...
        PROD_CYCLES_PAUSE_SEC: 60,// ... séparées de pauses ≤ 60 s, totalisant ≥ 2 × PROD_MARCHE_MIN_SEC
        PROD_MARGE_SEC: 600,      // abords analysés autour de chaque marche de production (avant / après, pauses courtes)
        PERT_CALME: 100,          // hors production : arrêt calme (PertValue ≤ 100 %, poids ≥ -0,05 kg) gardé pour le bruit à l'arrêt (D2)
        RESTART_WIN_SEC: 60,      // fenêtre d'observation après redémarrage
        FF_RESTART_DROP_PCT: 3,   // chute AveFeedFactor au redémarrage
        CALIB_WINDOW_SEC: 900,    // regroupement des lignes d'une calibration FF
        STOPWINS_MAX: 300,        // fenêtres d'arrêt gardées par trace (suivi dans le temps)
        ZERO_FENETRE_SEC: 180,    // après une vidange : délai pour trouver une fenêtre d'arrêt stable
        ZERO_RESIDU_KG: 0.5,      // résidu après vidange au-delà duquel on alerte (produit resté ou zéro décalé)
        ZERO_NEGATIF_KG: -0.05,   // poids négatif après vidange : zéro décalé
        ZERO_SAUT_KG: 0.2,        // variation du résidu entre deux vidanges successives
        TENDANCE_JOURS: 7,        // durée mini couverte pour juger une évolution
        TENDANCE_RATIO: 2,        // évolution signalée si la fin de période vaut 2× le début
        // ---- Remplissages et process (recommandations Coperion / K-Tron ; seuils indicatifs, à ajuster au site)
        REFILLS_MAX: 120,         // remplissages détaillés gardés par trace (synthèses envoyées au navigateur au démarrage)
        REFILL_PRISE_MIN_KG: 0.02, // remplissage terminé sans prise de poids supérieure : demande sans effet
        REFILL_FUSION_SEC: 5,     // impulsions REFIL séparées de moins de 5 s : un seul remplissage (sortie qui clignote pendant le cycle)
        REFILL_DUR_WARN: 20,      // durée médiane d'un remplissage (s) : Coperion vise environ 6 à 10 s
        REFILL_DUR_CRIT: 40,
        REFILL_PER_H_MAX: 15,     // remplissages par heure de marche (règle de dimensionnement Brabender)
        REFILL_START_MIN_PCT: 15, // niveau médian au départ du remplissage (% du plein observé) : environ 20 % recommandés
        REFILL_INCOMPLET_PCT: 85, // un remplissage qui s'arrête sous 85 % du plein observé est incomplet
        REFILL_INCOMPLET_PART: 20,// part de remplissages incomplets (%) au-delà de laquelle on alerte
        RETOUR_ECART_PCT: 5,      // retour à la consigne : |débit - consigne| ≤ 5 % pendant 5 s
        RETOUR_MAX_SEC: 120,      // fenêtre d'observation après la fin du remplissage
        RETOUR_WARN_SEC: 30,      // retour médian au-delà duquel on alerte
        APRES_ECART_PCT: 5,       // écart moyen débit / consigne entre 5 et 60 s après le remplissage
        FUITE_KG: 0.05,           // montée du poids après la fin du remplissage (plancher, kg)
        FUITE_PART_AJOUT: 0.01,   // ... ou 1 % de la masse ajoutée si plus grand
        FUITE_PART: 30,           // part des remplissages avec montée (%) au-delà de laquelle on alerte
        PREC_FENETRE_SEC: 30,     // précision : fenêtres de 30 s hors remplissage (méthode Coperion 15-60 s)
        PREC_ATTENTE_SEC: 20,     // fenêtres ignorées dans les 20 s après un remplissage ou un redémarrage
        PREC_ATTENTE_SP_SEC: 30,  // et dans les 30 s après un changement de consigne
        PREC_MIN_FENETRES: 30,    // au moins 30 fenêtres
        PREC_2S_WARN: 2,          // 2σ des écarts débit / consigne (%) : indicatif, la fiche du doseur fait foi
        PREC_2S_CRIT: 5,
        DRV_P95_WARN: 90,         // marge moteur : 95e centile de la commande (%)
        DRV_P95_CRIT: 97,
        BLOC_DRV: 80,             // voûte / blocage : commande ≥ 80 %, débit < 20 % de la consigne, poids immobile
        BLOC_DEBIT_PART: 0.2,
        BLOC_MIN_SEC: 20,
        PERT_APRES_SEC: 60,       // perturbation « après remplissage » : commence dans les 60 s après la fin
        PERT_AVANT_SEC: 5,        // perturbation qui précède de 5 s au plus le remplissage : arrivée du produit (normale)
        PERT_PERIODE_CV: 0.3,     // perturbations périodiques : coefficient de variation des intervalles
        PERT_LISTE_MAX: 1500,     // plafond de garde des horodatages par machine (perturbations croisées)
        CROISE_HEURES: 72,        // perturbations croisées : dernières heures de données gardées, même règle pour toutes les machines
        PERT_FICHIER_MAX: 150,    // perturbations classées gardées par trace (échantillon pour les médianes)
        CROISE_FICHIER_MAX: 1500, // plafond de garde par trace (au-delà : derniers événements, période réduite d'autant)
        FF_TENDANCE_PCT: 5,       // évolution du feed factor entre début et fin de période
        CROISE_FENETRE_SEC: 60,   // perturbations croisées : dans les 60 s après le début d'un remplissage voisin
        CROISE_MIN: 3,
        CROISE_RATIO: 3,          // au moins 3× ce que le hasard donnerait
        CROISE_PART: 30           // et au moins 30 % des perturbations de la machine touchée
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
    // Configuration Modbus du KCM (fichier KGR_BuiltIn.txt de la carte SD)
    // ------------------------------------------------------------------
    function estKgr(head) { return /KCM\s+Modbus/i.test(head) || (/^\s*HREG\s*$/m.test(head) && /^\s*(MBTCP|PLC_CHAN|REGMAX|NODENUM)\b/m.test(head)); }
    /**
     * Lit un KGR_BuiltIn : protocole, liaison série (PLC_CHAN), Modbus/TCP (IP, masque, passerelle), nœud, table des registres
     * (adresse, nombre de mots, décimales, nom). Retourne null si ce n'est pas un KGR.
     */
    function parseKgr(text, name) {
        const t = String(text || '');
        if (!estKgr(t.slice(0, 4000))) return null;
        const K = { nom: name || '', protocole: '', serie: '', mbtcp: { ip: '', masque: '', passerelle: '' }, regmax: null, noeud: null, registres: [], doublons: [], lignes: 0 };
        let section = '';
        for (const brut of t.split(/\r?\n/)) {
            const l = brut.trim();
            if (!l) continue;
            K.lignes++;
            const m = l.split(/\s+/);
            if (/modbus/i.test(l) && !K.protocole && !/^\d/.test(l)) K.protocole = l;
            else if (m[0] === 'PLC_CHAN') K.serie = m.slice(1).join(' ');
            else if (m[0] === 'MBTCP') K.mbtcp = { ip: m[1] || '', masque: m[2] || '', passerelle: m[3] || '' };
            else if (m[0] === 'REGMAX') K.regmax = Number(m[1]);
            else if (m[0] === 'NODENUM') K.noeud = Number(m[1]);
            else if (/^(HREG|IREG|COIL|DISC)/.test(m[0]) && m.length === 1) section = m[0];
            else if (/^\d{5}$/.test(m[0]) && m.length >= 8) {
                K.registres.push({ adr: Number(m[0]), mots: Number(m[2]), dec: Number(m[3]), nom: m.slice(7).join(' ') || m[m.length - 1], zone: section || 'HREG' });
            }
        }
        const vus = {};
        K.registres.forEach(r => { if (vus[r.nom]) K.doublons.push(r.nom); vus[r.nom] = 1; });
        K.doublons = [...new Set(K.doublons)];
        return K;
    }
    /** Différences entre deux KGR : réglages de communication et registres (ajoutés, retirés, déplacés, format changé). */
    function compareKgr(a, b) {
        const D = [];
        if (!a || !b) return D;
        const champ = (lib, va, vb) => { if (String(va) !== String(vb)) D.push({ type: 'reglage', libelle: lib, a: va, b: vb }); };
        champ('Liaison série (PLC_CHAN)', a.serie, b.serie);
        champ('Adresse IP Modbus/TCP', a.mbtcp.ip, b.mbtcp.ip);
        champ('Masque réseau', a.mbtcp.masque, b.mbtcp.masque);
        champ('Passerelle', a.mbtcp.passerelle, b.mbtcp.passerelle);
        champ('N° de nœud (NODENUM)', a.noeud, b.noeud);
        champ('REGMAX', a.regmax, b.regmax);
        const parAdr = (K) => new Map(K.registres.map(r => [r.zone + r.adr, r]));
        const A = parAdr(a), B = parAdr(b);
        const fmt = (r) => `${r.nom} (${r.mots} mot${r.mots > 1 ? 's' : ''}${r.dec ? ', ' + r.dec + ' déc.' : ''})`;
        A.forEach((r, k) => {
            const q = B.get(k);
            if (!q) D.push({ type: 'registre', libelle: `Registre ${r.adr}`, a: fmt(r), b: '(absent)' });
            else if (q.nom !== r.nom || String(q.mots) !== String(r.mots) || String(q.dec) !== String(r.dec)) D.push({ type: 'registre', libelle: `Registre ${r.adr}`, a: fmt(r), b: fmt(q) });
        });
        B.forEach((q, k) => { if (!A.has(k)) D.push({ type: 'registre', libelle: `Registre ${q.adr}`, a: '(absent)', b: fmt(q) }); });
        return D;
    }

    // ------------------------------------------------------------------
    // Réglages du doseur (LWF_Settings.json de la carte SD du KCM) : { Param: { Value: ["..."] } }
    // ------------------------------------------------------------------
    // [groupe, libellé, unité, important] ; important = modification signalée en tête (étalonnage, régulation, remplissage)
    const REGLAGES = {
        FeederName: ['Identité', 'Nom du doseur', '', true], FeederModel: ['Identité', 'Modèle de doseur (code)', '', true], FeederAddress: ['Identité', 'Adresse du doseur', '', true],
        ScaleSpan: ['Balance', 'Span balance (ScaleSpan)', '', true], ScaleSpan2: ['Balance', 'Span balance 2', '', true],
        TareWeight: ['Balance', 'Tare (TareWeight)', 'kg', true], TareWeight2: ['Balance', 'Tare 2', 'kg', true],
        AutoSpanLimit: ['Balance', 'Limite d\'auto-span', '%', false], SampleTime: ['Balance', 'Période d\'échantillonnage', 'ms', false],
        MassflowFiltLen: ['Balance', 'Filtre du débit (longueur)', '', true], MFDispFilter2: ['Balance', 'Filtre d\'affichage du débit', '', false],
        InitialFeedFact: ['Régulation', 'Facteur d\'alimentation initial (IFF)', 'kg/h', true], FeedFactAlrmLim: ['Régulation', 'Limite d\'alarme facteur d\'alimentation', '%', false],
        ControlType: ['Régulation', 'Type de régulation', '', true], FdrCtrlMode: ['Régulation', 'Mode de commande', '', true],
        AdaptTuning: ['Régulation', 'Réglage adaptatif', '', true], TuningMethod: ['Régulation', 'Méthode de réglage', '', true],
        AdaptGain: ['Régulation', 'Gain adaptatif', '', true], MotorCtrlGain: ['Régulation', 'Gain de commande moteur', '', true],
        MaximumFlow: ['Régulation', 'Débit maximal', 'kg/h', true], MinimumFlow: ['Régulation', 'Débit minimal', 'kg/h', true],
        DrvCmdHiLimit: ['Régulation', 'DriveCommand maxi', '%', true], DrvCmdLoLimit: ['Régulation', 'DriveCommand mini', '%', true], DrvCmdCeiling: ['Régulation', 'Plafond DriveCommand', '%', false],
        MassflowLowLim: ['Régulation', 'Tolérance débit basse (alarme)', '%', true], MassflowHiLim: ['Régulation', 'Tolérance débit haute (alarme)', '%', true],
        RefArrDevlimit: ['Régulation', 'Écart maxi du tableau de référence', '%', false], PertValueMode: ['Régulation', 'Mode de détection des perturbations', '', false],
        SetpointRatio: ['Régulation', 'Rapport de consigne', '', false], SpRampInc: ['Régulation', 'Rampe de consigne', '', false],
        RefillEna: ['Remplissage', 'Remplissage activé', '', true], RefillMode: ['Remplissage', 'Mode de remplissage', '', true],
        RefillLevelMax: ['Remplissage', 'Niveau haut (fin de remplissage)', 'kg', true], RefillLevelMin: ['Remplissage', 'Niveau bas (départ du remplissage)', 'kg', true],
        RefillDelTime: ['Remplissage', 'Temps maxi de remplissage', 's', true], PostRefillDelay: ['Remplissage', 'Délai après remplissage', 's', true],
        RefillMinTime: ['Remplissage', 'Temps mini de remplissage', 's', false], RefillRestartTime: ['Remplissage', 'Temps de relance du remplissage', 's', false],
        NetWtHighLimit: ['Remplissage', 'Limite haute du poids net', 'kg', false], NetWtLowLimit: ['Remplissage', 'Limite basse du poids net', 'kg', false],
        AlarmDelay: ['Alarmes', 'Temporisation des alarmes', 's', true], AlarmStartupDel: ['Alarmes', 'Temporisation au démarrage', 's', true], AlmBitMode: ['Alarmes', 'Mode d\'alarme', '', true],
        CalibTime: ['Calibration', 'Durée de calibration', 's', true], CalibDriveCmd: ['Calibration', 'DriveCommand de calibration', '%', true], CalibCorrLimit: ['Calibration', 'Limite de correction de calibration', '%', true],
        MDU1NominalSpeed: ['Moteur', 'Vitesse nominale moteur', 'tr/min', true], MDU1NominalPower: ['Moteur', 'Puissance nominale moteur', 'W', true], MDU1NominalVoltage: ['Moteur', 'Tension nominale moteur', 'V', false],
        MDU1GearReduction: ['Moteur', 'Rapport de réduction', '', true], MDU1EncoderTeeth: ['Moteur', 'Dents du codeur', '', false], MDU1MotorDirection: ['Moteur', 'Sens de rotation', '', true],
        GearSwitch: ['Moteur', 'Commutation de réducteur', '', false], GearReductionLo: ['Moteur', 'Rapport de réduction (petite vitesse)', '', false],
        IP: ['Réseau', 'Adresse IP du KCM', '', true], NM: ['Réseau', 'Masque réseau', '', false], GW: ['Réseau', 'Passerelle', '', false],
        HostIP: ['Réseau', 'Adresse IP de l\'hôte', '', true], HostNM: ['Réseau', 'Masque réseau hôte', '', false], HostGW: ['Réseau', 'Passerelle hôte', '', false], HostProt: ['Réseau', 'Protocole hôte', '', true],
        TraceSel: ['Enregistrement', 'Sélection de la trace', '', false], TraceStop: ['Enregistrement', 'Arrêt de la trace', '', false]
    };
    const REGLAGES_IP = { IP: 1, NM: 1, GW: 1, HostIP: 1, HostNM: 1, HostGW: 1 };
    function ipDeEntier(v) {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 4294967295) return String(v);
        return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
    }
    function estReglages(text) { return /^\s*\{/.test(String(text || '')) && /"Value"\s*:\s*\[/.test(String(text).slice(0, 4000)); }
    /**
     * Lit un LWF_Settings.json : { nom, valeurs: { Param: 'texte' | ['texte', ...] }, n }. Retourne null si ce n'est pas un fichier de réglages.
     * Les adresses IP (entiers 32 bits) sont converties en notation pointée.
     */
    function parseReglages(text, name) {
        if (!estReglages(text)) return null;
        let o;
        try { o = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { return null; }
        if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
        const valeurs = {};
        Object.keys(o).forEach(k => {
            const v = o[k] && Array.isArray(o[k].Value) ? o[k].Value.map(x => String(x == null ? '' : x)) : null;
            if (!v) return;
            const w = REGLAGES_IP[k] ? v.map(ipDeEntier) : v;
            valeurs[k] = w.length === 1 ? w[0] : w;
        });
        const n = Object.keys(valeurs).length;
        return n ? { nom: name || '', valeurs, n } : null;
    }
    /** Valeur numérique d'un réglage (null si absent ou non numérique). */
    function reglageNum(R, k) {
        const v = R && R.valeurs ? R.valeurs[k] : null;
        if (v == null || Array.isArray(v) || String(v).trim() === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }
    function infoReglage(k) { const d = REGLAGES[k]; return d ? { groupe: d[0], libelle: d[1], unite: d[2], important: d[3] } : { groupe: 'Autres', libelle: k, unite: '', important: false }; }
    function memeValeur(a, b) {
        if (a == null || b == null) return a == null && b == null;
        const x = Number(a), y = Number(b);
        if (String(a).trim() !== '' && String(b).trim() !== '' && Number.isFinite(x) && Number.isFinite(y)) return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
        return String(a) === String(b);
    }
    /**
     * Différences entre deux réglages : [{ type:'reglage', cle, groupe, libelle, a, b, important }], importants d'abord.
     * Un tableau (AlmBitMode, entrées/sorties…) est comparé case par case : « Mode d'alarme [5] ».
     */
    function compareReglages(a, b) {
        const D = [];
        if (!a || !b || !a.valeurs || !b.valeurs) return D;
        const cles = [...new Set([...Object.keys(a.valeurs), ...Object.keys(b.valeurs)])];
        cles.forEach(k => {
            const I = infoReglage(k), va = a.valeurs[k], vb = b.valeurs[k];
            const avecCle = (l) => l + (l.indexOf(k) < 0 ? ` (${k})` : '');
            const lib = avecCle(I.libelle);
            const unite = (v) => v == null ? null : (I.unite && v !== '' ? `${v} ${I.unite}` : v);
            if (Array.isArray(va) || Array.isArray(vb)) {
                const A = Array.isArray(va) ? va : (va == null ? [] : [va]), B = Array.isArray(vb) ? vb : (vb == null ? [] : [vb]);
                const n = Math.max(A.length, B.length);
                for (let i = 0; i < n; i++) if (!memeValeur(A[i], B[i])) D.push({ type: 'reglage', cle: k, groupe: I.groupe, libelle: avecCle(`${I.libelle} [${i}]`), a: A[i] == null ? '(absent)' : A[i], b: B[i] == null ? '(absent)' : B[i], important: I.important });
            } else if (!memeValeur(va, vb)) D.push({ type: 'reglage', cle: k, groupe: I.groupe, libelle: lib, a: va == null ? '(absent)' : unite(va), b: vb == null ? '(absent)' : unite(vb), important: I.important });
        });
        return D.sort((x, y) => (y.important ? 1 : 0) - (x.important ? 1 : 0));
    }
    /** Réglages principaux, regroupés pour l'affichage : [{ groupe, lignes: [[libellé, valeur, clé]] }]. */
    function reglagesPrincipaux(R) {
        if (!R || !R.valeurs) return [];
        const G = [];
        Object.keys(REGLAGES).forEach(k => {
            const d = REGLAGES[k], v = R.valeurs[k];
            if (!d[3] || v == null || Array.isArray(v)) return;
            let g = G.find(x => x.groupe === d[0]);
            if (!g) G.push(g = { groupe: d[0], lignes: [] });
            g.lignes.push([d[1], d[2] && v !== '' ? `${v} ${d[2]}` : String(v), k]);
        });
        return G;
    }
    /**
     * Contrôles croisés réglages / données observées (synthèse machine t, facultative) :
     * [{ sev: 'warn'|'info'|'ok', titre, detail }]. Aucun réglage n'est jugé « faux » : les écarts sont des pistes à vérifier.
     */
    function controlesReglages(R, t) {
        const out = [];
        if (!R || !R.valeurs) return out;
        const g = (k) => reglageNum(R, k), f = (v, d) => nombreFr(v, d);
        const add = (sev, titre, detail) => out.push({ sev, titre, detail });
        t = t || {};
        const H = t.hist || null, Rf = t.refill || null;
        // Balance : span éloigné de 1 = correction d'étalonnage importante
        const span = g('ScaleSpan');
        if (span != null && span > 0) {
            const ec = (span - 1) * 100;
            if (Math.abs(ec) > 2) add('warn', `Span balance ${f(span, 5)} (${ec >= 0 ? '+' : ''}${f(ec, 2)} %)`, 'Correction d\'étalonnage de la balance importante : vérifier les capteurs de pesage et refaire un étalonnage aux poids.');
            else add('ok', `Span balance ${f(span, 5)} (${ec >= 0 ? '+' : ''}${f(ec, 2)} %)`, 'Correction d\'étalonnage faible.');
        }
        // Tare : réglage actuel comparé au dernier tarage du History et aux configurations de trémie
        const tare = g('TareWeight');
        if (tare != null && H) {
            const P = (H.tarePaliers || []).filter(p => Number.isFinite(p.centre));
            const proche = P.length ? P.slice().sort((a, b) => Math.abs(a.centre - tare) - Math.abs(b.centre - tare))[0] : null;
            if (proche && P.length > 1 && Math.abs(proche.centre - tare) <= TH.TARE_PALIER_ECART_KG) add('info', `Tare réglée ${f(tare, 3)} kg : configuration « ${proche.libelle} »`, `Le KCM est réglé pour la ${proche.libelle} (tarages du History autour de ${f(proche.centre, 2)} kg).`);
            if (Number.isFinite(H.tareLast) && Math.abs(H.tareLast - tare) > 0.3) add('warn', `Tare réglée ${f(tare, 3)} kg, dernier tarage du History ${f(H.tareLast, 3)} kg`, 'Écart de plus de 0,3 kg : réglages lus avant le dernier tarage, ou changement de trémie depuis. Vérifier la tare trémie vide.');
        }
        // Facteur d'alimentation initial : réglage, dernier IFF du History et facteur réellement mesuré
        const iff = g('InitialFeedFact');
        if (iff != null && iff > 0) {
            if (H && H.iffLast > 0 && Math.abs(H.iffLast - iff) / iff > 0.02) add('info', `IFF réglé ${f(iff, 1)} kg/h, dernier IFF du History ${f(H.iffLast, 1)} kg/h`, 'Le facteur d\'alimentation initial a changé depuis la dernière écriture du History.');
            if (t.ffMean > 0) {
                const dev = (t.ffMean - iff) / iff * 100;
                if (Math.abs(dev) > 15) add('warn', `Facteur d'alimentation mesuré ${f(t.ffMean, 1)} kg/h, IFF réglé ${f(iff, 1)} kg/h (${dev >= 0 ? '+' : ''}${f(dev, 0)} %)`, 'L\'IFF sert au démarrage et pendant les remplissages (volumétrique) : trop éloigné du facteur réel, le débit dévie à chaque redémarrage et remplissage. Mettre l\'IFF à jour (calibration).');
            }
        }
        // Débit : consigne maximale observée par rapport au débit maximal réglé
        const qmax = g('MaximumFlow'), qmin = g('MinimumFlow');
        if (qmax > 0 && t.spMax > 0) {
            const pct = t.spMax / qmax * 100;
            if (pct > 100) add('warn', `Consigne maxi observée ${f(t.spMax, 1)} kg/h au-dessus du débit maximal réglé ${f(qmax, 1)} kg/h`, 'Consigne hors plage du doseur : vérifier MaximumFlow ou la consigne envoyée par l\'automate.');
            else if (pct > 85) add('info', `Consigne maxi à ${f(pct, 0)} % du débit maximal réglé (${f(qmax, 1)} kg/h)`, 'Peu de réserve de débit : la vis peut saturer si le produit coule moins bien.');
        }
        if (qmin > 0 && t.spMin > 0 && t.spMin < qmin) add('warn', `Consigne mini observée ${f(t.spMin, 2)} kg/h sous le débit minimal réglé ${f(qmin, 2)} kg/h`, 'Consigne hors plage basse du doseur.');
        // DriveCommand : saturation sur la limite haute
        const dhi = g('DrvCmdHiLimit');
        if (dhi > 0 && Number.isFinite(t.drvP95) && t.drvP95 >= dhi - 3) add('warn', `DriveCommand P95 ${f(t.drvP95, 1)} % proche de la limite réglée ${f(dhi, 0)} %`, 'Vis en butée une partie du temps : le débit demandé n\'est plus tenu. Voir constats de saturation et débit maximal.');
        // Tolérance de débit : précision observée par rapport aux seuils d'alarme
        const tol = Math.min(...['MassflowLowLim', 'MassflowHiLim'].map(g).filter(v => v > 0));
        if (Number.isFinite(tol) && Number.isFinite(t.prec2s)) {
            if (t.prec2s > tol) add('warn', `Précision 2σ ${f(t.prec2s, 2)} % au-delà de la tolérance d'alarme ${f(tol, 1)} %`, 'Alarmes de débit hors tolérance probables en marche normale.');
            else if (t.prec2s > tol * 0.7) add('info', `Précision 2σ ${f(t.prec2s, 2)} % proche de la tolérance d'alarme ${f(tol, 1)} %`, 'Peu de marge avant les alarmes de débit.');
        }
        // Remplissage : réglage par rapport aux remplissages observés
        const enaRaw = R.valeurs.RefillEna;
        const lmin = g('RefillLevelMin'), lmax = g('RefillLevelMax');
        if (String(enaRaw) === '0' && Rf && Rf.n > 0) add('info', 'Remplissage désactivé dans les réglages, remplissages vus dans les traces', 'Réglages lus après une modification, ou remplissage commandé autrement (manuel, automate).');
        if (lmin != null && lmax != null && lmax > 0) {
            if (lmin >= lmax) add('warn', `Niveau bas ${f(lmin, 2)} kg ≥ niveau haut ${f(lmax, 2)} kg`, 'Seuils de remplissage incohérents.');
            else {
                const pct = lmin / lmax * 100;
                if (pct < 15) add('warn', `Niveau bas de remplissage à ${f(pct, 0)} % du niveau haut (${f(lmin, 2)} / ${f(lmax, 2)} kg)`, 'Coperion recommande de garder environ 20 % de produit dans la trémie au départ du remplissage.');
                if (Rf && Number.isFinite(Rf.departMedKg) && Math.abs(Rf.departMedKg - lmin) > Math.max(0.5, lmax * 0.1)) add('info', `Départ médian observé ${f(Rf.departMedKg, 2)} kg, niveau bas réglé ${f(lmin, 2)} kg`, 'Les remplissages ne partent pas au seuil réglé : demande retardée (automate, temporisation) ou réglages modifiés depuis les traces.');
                if (Rf && Number.isFinite(Rf.pleinKg) && Rf.pleinKg < lmax * 0.85) add('info', `Plein observé ${f(Rf.pleinKg, 2)} kg, niveau haut réglé ${f(lmax, 2)} kg`, 'Les remplissages s\'arrêtent avant le niveau haut : temps maxi de remplissage atteint ou arrivée de produit insuffisante.');
            }
        }
        // Calibration
        const ccl = g('CalibCorrLimit');
        if (ccl != null && H && Number.isFinite(H.calibCorrLast) && Math.abs(H.calibCorrLast) > ccl) add('warn', `Dernière correction de calibration ${f(H.calibCorrLast, 1)} % au-delà de la limite réglée ${f(ccl, 0)} %`, 'Calibration refusée ou forcée : vérifier le produit et la vis.');
        return out;
    }
    /** Contrôles réglages à l'échelle du parc : même adresse IP de KCM sur plusieurs machines, même nom de doseur. */
    function fleetReglagesChecks(regs) {
        const ids = Object.keys(regs || {}).filter(id => regs[id] && regs[id].valeurs);
        const dbl = (k) => {
            const m = {};
            ids.forEach(id => { const v = regs[id].valeurs[k]; if (v && !Array.isArray(v) && v !== '0.0.0.0' && v !== '0') (m[v] = m[v] || []).push(id); });
            return Object.keys(m).filter(v => m[v].length > 1).map(v => ({ valeur: v, machines: m[v].sort() }));
        };
        return { n: ids.length, ipDoublons: dbl('IP'), nomDoublons: dbl('FeederName') };
    }

    /**
     * Réglages KCM qui s'écartent de la valeur commune du parc (machine « déréglée »).
     * Pour chaque paramètre présent sur au moins 3 machines, la valeur majoritaire (plus de la moitié des machines)
     * est la référence du parc ; les machines qui en diffèrent sont listées. Un paramètre sans valeur majoritaire
     * (tare, span, IFF : propres à chaque doseur) n'est pas jugé. Les tableaux sont comparés case par case.
     * regs = { E01: parseReglages, ... }
     * @returns { n, compares, standards, specifiques, ecarts: [{cle, libelle, groupe, important, unite, majorite, nMaj, n, machines:[{id, valeur}]}],
     *            parMachine: { E05: [{cle, libelle, valeur, majorite, important}] } }
     */
    const REGLAGES_UNIQUES = { FeederName: 1, FeederAddress: 1, IP: 1, HostIP: 1, SerialNumber: 1, SerNo: 1, MAC: 1 };
    function ecartsReglagesParc(regs) {
        const ids = Object.keys(regs || {}).filter(id => regs[id] && regs[id].valeurs).sort();
        const out = { n: ids.length, compares: 0, standards: 0, specifiques: 0, ecarts: [], parMachine: {} };
        if (ids.length < 3) return out;
        const plat = {}; // 'Cle' ou 'Cle[i]' -> { cle, i, vals: {id: valeur} }
        ids.forEach(id => Object.keys(regs[id].valeurs).forEach(k => {
            if (REGLAGES_UNIQUES[k]) return;
            const v = regs[id].valeurs[k];
            (Array.isArray(v) ? v : [v]).forEach((x, i) => {
                const c = Array.isArray(v) ? `${k}[${i}]` : k;
                (plat[c] = plat[c] || { cle: k, i: Array.isArray(v) ? i : null, vals: {} }).vals[id] = x;
            });
        }));
        const norm = (v) => { const t = String(v == null ? '' : v).trim(); const x = Number(t); return t !== '' && Number.isFinite(x) ? String(x) : t; };
        Object.keys(plat).forEach(c => {
            const P = plat[c], pres = Object.keys(P.vals);
            if (pres.length < 3) return;
            out.compares++;
            const cpt = {};
            pres.forEach(id => { const k = norm(P.vals[id]); cpt[k] = (cpt[k] || 0) + 1; });
            const maj = Object.keys(cpt).sort((a, b) => cpt[b] - cpt[a])[0];
            if (Object.keys(cpt).length === 1) { out.standards++; return; }
            if (!(cpt[maj] > pres.length / 2)) { out.specifiques++; return; }
            out.standards++;
            const I = infoReglage(P.cle);
            const libelle = (P.i == null ? I.libelle : `${I.libelle} [${P.i}]`) + (I.libelle.indexOf(P.cle) < 0 ? ` (${P.cle})` : '');
            const machines = pres.filter(id => norm(P.vals[id]) !== maj).map(id => ({ id, valeur: P.vals[id] }));
            const majorite = pres.map(id => P.vals[id]).find(v => norm(v) === maj);
            out.ecarts.push({ cle: c, libelle, groupe: I.groupe, important: I.important, unite: I.unite, majorite, nMaj: cpt[maj], n: pres.length, machines });
            machines.forEach(m => (out.parMachine[m.id] = out.parMachine[m.id] || []).push({ cle: c, libelle, valeur: m.valeur, majorite, important: I.important, unite: I.unite }));
        });
        out.ecarts.sort((a, b) => (b.important - a.important) || (a.machines.length - b.machines.length) || a.libelle.localeCompare(b.libelle));
        Object.values(out.parMachine).forEach(l => l.sort((a, b) => b.important - a.important));
        return out;
    }

    // ------------------------------------------------------------------
    // Seuils du site : valeurs modifiables (Paramètres > Seuils), enregistrées dans le script Apps Script
    // ------------------------------------------------------------------
    const SEUILS_SITE = [
        ['NOISE_G', 'Balance', 'Bruit à l\'arrêt σ : À surveiller au-dessus de', 'g', 1, 100000],
        ['NOISE_CRIT_G', 'Balance', 'Bruit à l\'arrêt σ : Critique au-dessus de (si durable)', 'g', 1, 100000],
        ['DRIFT_G_MIN', 'Balance', 'Dérive à l\'arrêt : signalée au-delà de', 'g/min', 1, 100000],
        ['R2_WARN', 'Balance', 'Linéarité R² min : À surveiller en dessous de', '', 0.5, 1],
        ['R2_MIN', 'Balance', 'Linéarité R² min : Critique en dessous de', '', 0.5, 1],
        ['CALIB_CORR_MIN', 'Balance', 'CalibCorrLimit de la dernière calibration : Critique en dessous de', '%', 0, 100],
        ['PREC_2S_WARN', 'Dosage', 'Précision 2σ : À surveiller au-dessus de', '%', 0.1, 100],
        ['PREC_2S_CRIT', 'Dosage', 'Précision 2σ : Critique au-dessus de', '%', 0.1, 100],
        ['GRAV_WARN_PCT', 'Dosage', 'Taux gravimétrique : À surveiller en dessous de', '%', 0, 100],
        ['GRAV_CRIT_PCT', 'Dosage', 'Taux gravimétrique : Critique en dessous de', '%', 0, 100],
        ['MASS_ERR_CRIT_PCT', 'Dosage', 'Bilan masse : Critique au-delà de', '%', 0.1, 100],
        ['DRV_MIN_AVG', 'Dosage', 'DriveCommand moyen : information « vis surdimensionnée » en dessous de', '%', 0, 100],
        ['DRV_LOW_WARN', 'Dosage', 'DriveCommand moyen : À surveiller en dessous de', '%', 0, 100],
        ['HIST_RECENT_DAYS', 'Période', 'History : alarmes plus anciennes = antécédents (jours)', 'j', 1, 3650],
        ['MIN_PROD_H', 'Période', 'Temps de marche minimal pour juger une machine', 'h', 0, 1000],
        ['PARC_Z', 'Parc', 'Écart à la médiane du parc : signalé au-delà de (écarts robustes)', '', 1, 20]
    ].filter(x => x[0] === 'PARC_Z' || x[0] in TH).map(([cle, groupe, libelle, unite, min, max]) => ({ cle, groupe, libelle, unite, min, max }));
    if (!('PARC_Z' in TH)) TH.PARC_Z = 3.5;
    const TH_DEFAUT = Object.assign({}, TH);
    /** Applique les seuils du site (valeurs hors liste ou hors bornes ignorées). Renvoie les valeurs retenues. */
    function appliquerSeuils(o) {
        SEUILS_SITE.forEach(d => { TH[d.cle] = TH_DEFAUT[d.cle]; });
        const retenus = {};
        Object.keys(o || {}).forEach(k => {
            const d = SEUILS_SITE.find(x => x.cle === k), v = Number(o[k]);
            if (d && Number.isFinite(v) && v >= d.min && v <= d.max) { TH[k] = v; retenus[k] = v; }
        });
        return retenus;
    }
    function seuilsActuels() { const o = {}; SEUILS_SITE.forEach(d => { o[d.cle] = TH[d.cle]; }); return o; }
    function seuilsDefaut() { const o = {}; SEUILS_SITE.forEach(d => { o[d.cle] = TH_DEFAUT[d.cle]; }); return o; }
    /** Signature des seuils modifiés (vide si tout est par défaut) : invalide les synthèses en cache. */
    function seuilsSignature() { return SEUILS_SITE.filter(d => TH[d.cle] !== TH_DEFAUT[d.cle]).map(d => d.cle + '=' + TH[d.cle]).join(';'); }

    /**
     * Écart à la médiane du parc : pour chaque indicateur, médiane et dispersion robuste (MAD) des machines analysées,
     * machines au-delà de PARC_Z écarts dans le mauvais sens. Compare les machines du site entre elles, sans seuil absolu.
     * @returns { indicateurs: [{libelle, mediane, n}], parMachine: { E01: [{libelle, valeur, mediane, z, unite, dec}] } }
     */
    const INDICATEURS_PARC = [
        ['Bruit à l\'arrêt σ max', t => t.noiseMaxG, +1, 'g', 0, 10],
        ['Dérive à l\'arrêt max', t => Number.isFinite(t.driftMaxGmin) ? Math.abs(t.driftMaxGmin) : null, +1, 'g/min', 1, 3],
        ['R² min', t => t.r2Min, -1, '', 3, 0.01],
        ['Précision 2σ', t => t.prec2s, +1, '%', 2, 0.5],
        ['Bilan masse (écart absolu)', t => Number.isFinite(t.depErrPct) ? Math.abs(t.depErrPct) : null, +1, '%', 2, 0.5],
        ['Taux gravimétrique', t => t.gravPct, -1, '%', 1, 2],
        ['DriveCommand P95', t => t.drvP95, +1, '%', 0, 5],
        ['Durée médiane des remplissages', t => t.refill && t.refill.durMed, +1, 's', 0, 3],
        ['Pics PertValue > 200 %', t => t.pert200, +1, '', 0, 2],
        ['Micro-arrêts', t => t.microStops, +1, '', 0, 3]
    ];
    function ecartsParc(parc) {
        const L = (parc || []).filter(t => t && t.tube && t.health !== 'none');
        const out = { indicateurs: [], parMachine: {} };
        INDICATEURS_PARC.forEach(([libelle, f, sens, unite, dec, plancher]) => {
            const vals = L.map(t => { let v = null; try { v = f(t); } catch (e) { v = null; } return [t.tube, v]; }).filter(x => Number.isFinite(x[1]));
            if (vals.length < 5) return;
            const med = median(vals.map(x => x[1]));
            // Dispersion plancher (5 % de la médiane, et un écart minimal par indicateur) : un parc très homogène ne fait pas d'un écart minime une anomalie.
            const mad = Math.max(1.4826 * median(vals.map(x => Math.abs(x[1] - med))), Math.abs(med) * 0.05, plancher || 0); // + écart minimal propre à l'indicateur
            out.indicateurs.push({ libelle, mediane: med, n: vals.length, unite, dec });
            if (!(mad > 0)) return;
            vals.forEach(([id, v]) => {
                const z = (v - med) / mad;
                if (z * sens > TH.PARC_Z) (out.parMachine[id] = out.parMachine[id] || []).push({ libelle, valeur: v, mediane: med, z, unite, dec });
            });
        });
        Object.values(out.parMachine).forEach(l => l.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)));
        return out;
    }

    /**
     * Décalage de l'horloge du KCM, mesuré à la collecte : dernière ligne de la trace (heure KCM, ms naïf)
     * comparée à l'heure locale du PC au téléchargement. Fiable seulement si la trace est en cours d'écriture :
     * confirmé par les en-têtes HTTP du KCM (Last-Modified ≈ Date, tous deux à l'heure du KCM), sinon une trace
     * arrêtée depuis une heure ressemblerait à un retard d'une heure.
     * @returns { minutes, verdict: 'ok'|'heure'|'decale'|'inconnu', heures, ecrit, texte }
     */
    function decalageHorloge(o) {
        o = o || {};
        if (!Number.isFinite(o.dernierTs) || !Number.isFinite(o.tPc)) return null;
        const maintenant = o.tPc - (Number(o.tzMin) || 0) * 60000;
        const minutes = Math.round((o.dernierTs - maintenant) / 60000);
        const dD = Date.parse(o.httpDate || ''), dM = Date.parse(o.httpModif || '');
        const ecrit = Number.isFinite(dD) && Number.isFinite(dM) ? Math.abs(dD - dM) <= 120000 : null;
        const heures = Math.round(minutes / 60);
        const sens = (m) => `${m > 0 ? 'en avance' : 'en retard'} de ${Math.abs(m) >= 60 && Math.abs(m) % 60 === 0 ? Math.abs(m) / 60 + ' h' : Math.abs(m) >= 60 ? Math.floor(Math.abs(m) / 60) + ' h ' + pad2(Math.abs(m) % 60) : Math.abs(m) + ' min'}`;
        let verdict = 'inconnu', texte = 'décalage non mesurable (trace pas en cours d\'écriture au moment de la collecte)';
        if (ecrit === false && minutes < -3) { /* trace arrêtée : inconnu */ }
        else if (Math.abs(minutes) <= 3) { verdict = 'ok'; texte = 'à l\'heure (écart de ' + Math.abs(minutes) + ' min avec le PC)'; }
        else if (heures !== 0 && Math.abs(minutes - heures * 60) <= 5 && (minutes > 0 || ecrit === true)) {
            verdict = 'heure'; texte = `${sens(heures * 60)} sur l'heure du PC : changement d'heure été / hiver non fait, ou fuseau mal réglé. Les heures des traces et du History sont celles du KCM : à corriger dans les réglages du KCM.`;
        } else if (minutes > 3 || ecrit === true) { verdict = 'decale'; texte = `${sens(minutes)} sur l'heure du PC : remettre le KCM à l'heure.`; }
        return { minutes, verdict, heures, ecrit, texte };
    }

    /**
     * Débits de ligne déduits du débit du doseur (arôme) et du taux de la recette.
     *  - taux « recette » : t = arôme / (produit + arôme) -> produit = arôme × (1 − t) / t, total = arôme / t ;
     *  - taux « absolu »  : t = arôme / produit           -> produit = arôme / t, total = arôme × (1 + t) / t.
     * coefConsigne : débit d'arôme à demander au KCM par kg de produit réel passant (signal analogique = poids produit) :
     * t / (1 − t) en recette (6 % -> 0,0638 : 6 kg d'arôme pour 94 kg de produit), t en absolu.
     */
    function debitsLigne(debitDoseur, pct, mode) {
        const t = Number(pct) / 100;
        if (!(t > 0 && t < 1) || !Number.isFinite(debitDoseur)) return null;
        const recette = mode !== 'absolu';
        const produit = recette ? debitDoseur * (1 - t) / t : debitDoseur / t;
        return { produit, total: produit + debitDoseur, coefConsigne: recette ? t / (1 - t) : t, tauxAbsoluPct: recette ? t / (1 - t) * 100 : t * 100, tauxRecettePct: recette ? t * 100 : t / (1 + t) * 100 };
    }

    // ------------------------------------------------------------------
    // Classification de fichier
    // ------------------------------------------------------------------
    function classifyText(filename, text) {
        const fn = String(filename || '').toLowerCase();
        const head = String(text || '').slice(0, 2000);
        // Configuration Modbus du KCM (KGR_BuiltIn) : contient aussi des noms de registres (Massflow…), à tester en premier
        if (estKgr(head) || (/^kgr/i.test(fn.split(/[\\/]/).pop()) && /^\s*4\d{4}\s/m.test(head))) return 'kgr';
        if (estReglages(head)) return 'reglages';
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
        const out = { rows: [], meta: { sw: '-', sn: '-', dev: '-', ver: '-', filename: filename || 'Trace' }, stats: { lines: 0, bad: 0, unsorted: 0, reculMaxSec: 0 }, error: null };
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
        out.meta.nw = idx.nw >= 0;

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
            if (ts < lastTs) { out.stats.unsorted++; out.stats.reculMaxSec = Math.max(out.stats.reculMaxSec, (lastTs - ts) / 1000); }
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
        // Horloge du KCM remise à l'heure pendant l'enregistrement (ex. démarrage au 18/03/2025 puis mise à l'heure
        // au 08/10/2026) : la partie d'avant le saut est recalée juste avant la partie à l'heure.
        // Seulement sur un fichier chronologique (petits reculs tolérés) : une concaténation d'exports a des écarts légitimes.
        // La partie mal datée part du début du fichier (créé au démarrage du KCM, date ancienne).
        if (out.stats.reculMaxSec <= TH.HORLOGE_RECUL_MAX_SEC) recalerHorloge(rows, out.meta, () => 0, r => { const ds = fmtTsUtc(r.ts); if (ds.slice(0, 19) !== r.dateStr.slice(0, 19)) { r.dateStr = ds; r.timeShort = ds.substr(11, 8); } });
        // Fichier non trié (concaténation d'exports) : tri stable par horodatage
        if (out.stats.unsorted > 0) {
            rows.sort((a, b) => a.ts - b.ts);
            rows.forEach((r, k) => { r.idx = k; });
        }
        if (rows.length < 3) { out.error = 'Moins de 3 lignes de données valides'; return out; }
        computeSlidingDepesage(rows);
        return out;
    }

    function fmtTsUtc(ts) {
        const d = new Date(ts), p = (n, l) => String(n).padStart(l || 2, '0');
        return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.${p(d.getUTCMilliseconds(), 3)}`;
    }
    /**
     * Remise à l'heure du KCM pendant l'enregistrement : le KCM démarre avec une date ancienne (ex. 18/03/2025),
     * écrit quelques minutes, puis l'heure est corrigée (ex. 08/10/2026). Critère : saut en avant de plus de
     * HORLOGE_SAUT_JOURS précédé d'un segment court (HORLOGE_SEGMENT_MAX_H) commencé à debutSegment(i) (index du début
     * du fichier ou du dernier démarrage). Un vrai long arrêt suit des semaines d'activité ou un redémarrage : pas recalé.
     * Les lignes d'avant chaque saut retenu sont décalées pour finir juste avant (jonction comptée comme un trou).
     */
    function recalerHorloge(rows, meta, debutSegment, refaire, accepteSaut) {
        const seuil = TH.HORLOGE_SAUT_JOURS * 864e5, segMax = TH.HORLOGE_SEGMENT_MAX_H * 3600e3, pas = (TH.GAP_SEC + 1) * 1000;
        // Segment d'un saut : depuis le début donné (fichier ou dernier démarrage), sans remonter avant le grand saut précédent
        const retenus = [], brut = {};
        let sautPrec = 0;
        for (let i = 1; i < rows.length; i++) {
            if (!(rows[i].ts - rows[i - 1].ts > seuil)) continue;
            const d0 = Math.max(debutSegment(i), sautPrec);
            sautPrec = i;
            if (rows[i - 1].ts - rows[d0].ts > segMax) continue;
            if (accepteSaut && !accepteSaut(i)) continue;
            retenus.push([d0, i]); brut[i] = rows[i].ts - rows[i - 1].ts; // taille du saut avant tout décalage
        }
        if (!retenus.length) return;
        const debutBrut = rows[retenus[0][0]].dateStr || rows[retenus[0][0]].time || '';
        let total = 0, joursMax = 0, lignes = 0;
        // De la fin vers le début : chaque segment finit juste avant la première ligne (déjà recalée) d'après son saut
        for (let k = retenus.length - 1; k >= 0; k--) {
            const [d0, i] = retenus[k];
            const delta = rows[i].ts - pas - rows[i - 1].ts;
            joursMax = Math.max(joursMax, brut[i] / 864e5);
            for (let j = d0; j < i; j++) rows[j].ts += delta;
            total = Math.max(total, delta + 0); lignes += i - d0;
        }
        meta.horloge = { sauts: retenus.length, jours: Math.round(joursMax * 10) / 10, decalageJours: Math.round(total / 864e5 * 10) / 10, lignes, debutBrut };
        if (refaire) rows.forEach(refaire);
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
        // Journal cumulé : un long silence est normal (machine arrêtée). Recalé seulement si la partie d'avant est courte
        // depuis le dernier démarrage (START UP) et que la ligne d'après le saut n'est pas un nouveau démarrage.
        const dat = out.entries.filter(e => Number.isFinite(e.ts));
        const debutH = (i) => { for (let k = i - 1; k > 0; k--) if (dat[k].kind === 'boot') return k; return 0; };
        if (dat.every((e, k) => !k || e.ts >= dat[k - 1].ts - TH.HORLOGE_RECUL_MAX_SEC * 1000)) recalerHorloge(dat, out.meta, debutH, e => { const ds = fmtTsUtc(e.ts).slice(0, 19); if (ds !== e.time.slice(0, 19)) e.time = ds; }, i => dat[i].kind !== 'boot');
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
            nwNegEpisodes: 0, nwMin: Infinity, horlogeSauts: 0, horlogeJours: 0, horlogeDecalage: 0,
            segCount: 0, lostKg: 0, intKg: 0, r2Min: NaN, r2Bad: 0,
            stopWinCount: 0, stopInterv: 0, noiseMaxG: NaN, noiseMedG: NaN, driftMaxGmin: NaN, driftWinCount: 0,
            stopWins: [], stopWinsTrunc: false, // [début (ms), durée (s), poids moyen (kg), σ (g), pente (g/min) | null]
            stopWinsHors: [],    // même format : arrêts hors production juste après une rotation de vis (vidange), pour le seul zéro après vidange
            // Remplissages : [début (ms), durée (s), poids départ (kg), poids arrivée (kg), en marche 0/1,
            //   retour à la consigne (s | -1 si > fenêtre | null), écart moyen après (% | null), saut de commande (% | null), montée du poids après (kg | null)]
            refills: [], refillsTrunc: false, refilSec: 0, refilsMarche: 0, refilsSansPrise: 0, refilsSansPriseMarche: 0, // refills : cycles terminés, les plus récents
            apresCouvSec: 0,                          // temps de marche couvert par les fenêtres « après remplissage » (base du hasard pour P9)
            marcheSpans: [],                          // périodes de marche [début, fin] (ms), au plus 200 (perturbations croisées)
            drvHist: new Array(101).fill(0),          // répartition de la commande en marche (1 case par %)
            precN: 0, precSum: 0, precSq: 0,          // fenêtres de précision : nombre, Σ écart, Σ écart² (%)
            blocEpisodes: 0, blocSec: 0,
            pertList: [], pertListTrunc: false,       // [début (ms), catégorie : 0 isolée, 1 arrivée produit au remplissage, 2 après remplissage]
            mduCodes: {}, sn: '-', sw: '-', dev: '-', ver: '-',
            // Hors production (KCM sous tension sans production : arrêt prolongé, maintenance, manutention, essais de vis) :
            // écarté de toute l'analyse, seulement compté pour être signalé
            prodMarches: 0, horsSec: 0, horsSpanSec: 0, horsPts: 0, horsPeriodes: 0, horsEssais: 0, horsPert200: 0, horsMaxPert: 0, horsNwNeg: 0, horsRefils: 0,
            stopWinsCalmesHors: 0  // arrêts calmes hors production gardés pour le bruit à l'arrêt (D2)
        };
    }

    /**
     * Contexte de production de chaque ligne : 1 = analysée (marche de production, pauses courtes et abords), 0 = hors production.
     * Marche de production : vis en marche (DENA=1) au moins PROD_MARCHE_MIN_SEC, ou PROD_BORD_MIN_SEC si la marche est coupée
     * par le bord du fichier, ou cycles courts répétés (dosage par cycles). La consigne n'entre pas en compte : le KCM la garde
     * à l'arrêt, et une trace peut ne pas l'enregistrer.
     * Analysé : PROD_MARGE_SEC avant et après chaque marche de production. Le reste (arrêt prolongé, maintenance,
     * manutention autour du doseur, essais de vis isolés de quelques secondes) est hors production.
     */
    function masqueProduction(rows) {
        const n = rows.length, masque = new Uint8Array(n), pasMax = TH.PROD_MARGE_SEC * 1000;
        // Marches DENA=1 [i début, i fin, durée ms] ; un pas d'enregistrement compte au plus PROD_MARGE_SEC (trace à pas lent)
        const runs = [];
        let a = -1, dur = 0;
        for (let i = 0; i <= n; i++) {
            if (i < n && rows[i].DENA === 1) {
                if (a < 0) { a = i; dur = 0; } else dur += Math.max(0, Math.min(pasMax, rows[i].ts - rows[i - 1].ts));
            } else if (a >= 0) { runs.push([a, i - 1, dur]); a = -1; }
        }
        const min = TH.PROD_MARCHE_MIN_SEC * 1000;
        const garde = runs.map(([x, y, d]) => d >= min || ((x === 0 || y === n - 1) && d >= TH.PROD_BORD_MIN_SEC * 1000));
        for (let k = 0; k < runs.length;) {
            let j = k, tot = runs[k][2];
            while (j + 1 < runs.length && rows[runs[j + 1][0]].ts - rows[runs[j][1]].ts <= TH.PROD_CYCLES_PAUSE_SEC * 1000) { j++; tot += runs[j][2]; }
            if (j - k + 1 >= TH.PROD_CYCLES_MIN && tot >= 2 * min) for (let q = k; q <= j; q++) garde[q] = true;
            k = j + 1;
        }
        const marches = runs.filter((_, k) => garde[k]).map(([x, y]) => [rows[x].ts, rows[y].ts]).sort((u, v) => u[0] - v[0]);
        const marge = TH.PROD_MARGE_SEC * 1000;
        let k = 0;
        for (let i = 0; i < n; i++) {
            const t = rows[i].ts;
            if (i && t < rows[i - 1].ts) k = 0; // horloge qui recule un peu : reprendre la recherche au début
            while (k < marches.length && marches[k][1] + marge < t) k++;
            if (k < marches.length && marches[k][0] - marge <= t) masque[i] = 1;
        }
        return { masque, marches: marches.length };
    }

    /**
     * Certains KCM font clignoter REFIL pendant le remplissage (environ 1 s allumé, 1 s éteint) :
     * les creux de moins de REFILL_FUSION_SEC entre deux impulsions sont comblés, sans traverser
     * une coupure d'enregistrement. Les lignes modifiées sont des copies : la trace brute reste intacte.
     */
    function lisserRefil(rows) {
        let out = null, dernier = -1;
        const gapMs = (TH.GAP_SEC || 10) * 1000;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].REFIL !== 1) continue;
            if (dernier >= 0 && i - dernier > 1 && rows[i].ts - rows[dernier].ts <= TH.REFILL_FUSION_SEC * 1000) {
                let coupe = false;
                for (let k = dernier + 1; k <= i; k++) if (rows[k].ts - rows[k - 1].ts > gapMs) { coupe = true; break; }
                if (!coupe) {
                    if (!out) out = rows.slice();
                    for (let k = dernier + 1; k < i; k++) out[k] = Object.assign({}, rows[k], { REFIL: 1 });
                }
            }
            dernier = i;
        }
        return out || rows;
    }

    function analyzeTrace(rows, meta) {
        if (rows && rows.length > 2) rows = lisserRefil(rows);
        const S = emptySummary();
        const res = { summary: S, segments: [], events: [], stopWindows: [], restarts: [], gaps: [], refs: {} };
        if (!rows || rows.length < 2) return res;
        S.files = 1; S.pts = rows.length;
        S.tStart = rows[0].ts; S.tEnd = rows[rows.length - 1].ts;
        if (meta) { S.sn = meta.sn; S.sw = meta.sw; S.dev = meta.dev; S.ver = meta.ver; }
        // Sans colonne NetWeight (ou poids toujours nul), la prise de poids d'un remplissage n'est pas mesurable
        const poidsMesure = (!meta || meta.nw !== false) && rows.some(r => r.nw !== 0);
        if (meta && meta.horloge) { S.horlogeSauts = meta.horloge.sauts; S.horlogeJours = meta.horloge.jours; S.horlogeDecalage = meta.horloge.decalageJours; }

        const refs = res.refs;
        const ev = res.events;
        const gapMs = TH.GAP_SEC * 1000;
        const MP = masqueProduction(rows), dansProd = MP.masque;
        S.prodMarches = MP.marches;
        res.masqueProd = dansProd;
        // Hors production : compté à part (chocs, poids négatif, demandes de remplissage, essais de vis), rien d'autre
        let horsI0 = -1, horsPertOpen = false, horsNegOpen = false, hP = 0, hN = 0, hR = 0, hE = 0, hSec = 0;
        const finHors = (iFin) => {
            if (horsI0 < 0) return;
            const span = Math.max(0, (rows[iFin].ts - rows[horsI0].ts) / 1000);
            S.horsPeriodes++; S.horsSpanSec += span;
            const d = [hE ? nb(hE, 'essai de vis', 'essais de vis') : '', hP ? nb(hP, 'choc', 'chocs') + ` PertValue > ${TH.PERT_PEAK} %` : '', hN ? nb(hN, 'passage', 'passages') + ' en poids négatif' : '', hR ? nb(hR, 'demande', 'demandes') + ' de remplissage' : ''].filter(Boolean).join(', ');
            const duree = fmtDuration(hSec) + ' enregistrés' + (span > hSec + 60 ? ` sur ${fmtDuration(span)}` : '');
            ev.push({ idx: horsI0, type: 'hors', time: rows[horsI0].timeShort, badge: 'HORS PROD', desc: `Hors production (${duree}) : écarté de l'analyse${d ? ' (' + d + ')' : ''}`, nw: rows[horsI0].nw, pert: rows[horsI0].pertVal, mdu: rows[horsI0].mduHex });
            horsI0 = -1;
        };
        // Arrêts hors production : calmes (PertValue ≤ PERT_CALME, poids non négatif) -> mesure du bruit à l'arrêt (D2) ;
        // sinon, s'ils suivent de près une rotation de vis (fin de vidange) ou ouvrent le fichier : gardés à part pour le zéro après vidange
        let swHors = -1, swHorsAct = -Infinity, swPertMax = 0, swNwMin = Infinity, derniereRotation = -Infinity;
        const closeArretHors = (i1) => {
            if (swHors < 0) return;
            if (swPertMax <= TH.PERT_CALME && swNwMin >= TH.ZERO_NEGATIF_KG) {
                const avant = res.stopWindows.length;
                closeStopWindow(swHors, i1);
                if (res.stopWindows.length > avant) S.stopWinsCalmesHors++;
            } else if ((swHors === 0 || rows[swHors].ts - swHorsAct <= TH.ZERO_FENETRE_SEC * 1000) && S.stopWinsHors.length < TH.STOPWINS_MAX) {
                const w = statsArret(swHors, i1);
                if (w) S.stopWinsHors.push(ligneArret(w));
            }
            swHors = -1;
        };
        let pertPeakOpen = false, nwNegOpen = false;
        let stopStartIdx = -1, lastRunIdx = -1, maintDansArret = false; // arrêt qui contient une période hors production
        let segStart = -1;
        let swStart = -1; // fenêtre d'arrêt (DENA=0 && REFIL=0)
        let refilStartNw = NaN;
        const noiseList = [];
        const refillBornes = [];      // {i0 : 1er point REFIL=1, iE : 1er point REFIL=0 après}
        let refilI0 = -1;
        const pertDebuts = [];        // index des débuts de PERT
        let derniereFinRefill = -Infinity, dernierRedemarrage = -Infinity, dernierChangementSp = -Infinity, spRef = NaN;
        const fenRefil = [];          // [début, fin] (ms) de chaque remplissage, y compris ceux coupés par un saut ou par le fichier
        let refilT0 = rows.length && rows[0].REFIL === 1 && dansProd[0] ? rows[0].ts : NaN;
        let precT0 = -1, precMf = 0, precSp = 0, precN = 0;
        let blocI0 = -1;
        const closeBloc = (i1) => {
            if (blocI0 < 0) return;
            const dur = (rows[i1].ts - rows[blocI0].ts) / 1000;
            if (dur >= TH.BLOC_MIN_SEC && Math.abs(rows[i1].nw - rows[blocI0].nw) < Math.max(0.05, 0.1 * rows[blocI0].sp * dur / 3600)) {
                S.blocEpisodes++; S.blocSec += dur;
                if (refs.blocIdx == null) refs.blocIdx = blocI0;
                ev.push({ idx: blocI0, type: 'alarm', time: rows[blocI0].timeShort, badge: 'BLOCAGE', desc: `Débit quasi nul malgré une commande de ${rows[blocI0].drv.toFixed(0)} % pendant ${fmtDuration(dur)} : voûte ou blocage`, nw: rows[blocI0].nw, pert: rows[blocI0].pertVal, mdu: rows[blocI0].mduHex });
            }
            blocI0 = -1;
        };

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

        // Statistiques d'une fenêtre d'arrêt [i0, i1] (null si trop courte)
        const statsArret = (i0, i1) => {
            if (i0 < 0 || i1 <= i0) return null;
            // Ignore la stabilisation mécanique juste après l'arrêt
            let a = i0;
            while (a < i1 && (rows[a].ts - rows[i0].ts) / 1000 < TH.STOPWIN_SETTLE_SEC) a++;
            const n = i1 - a + 1;
            const durSec = (rows[i1].ts - rows[a].ts) / 1000;
            if (n < 6 || durSec < TH.STOPWIN_MIN_SEC) return null;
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
            // Intervention : marche de poids durable (produit ajouté ou retiré à la main) = niveau différent avant / après
            // le plus grand saut, bien au-delà de la dispersion de chaque côté. Une vibration, même forte, ne change pas le niveau.
            let intervention = false;
            if (n >= 8) {
                let kMax = 1, dMax = -1;
                for (let k = 1; k < n; k++) { const d = Math.abs(ys[k] - ys[k - 1]); if (d > dMax) { dMax = d; kMax = k; } }
                const A = ys.slice(0, kMax), B = ys.slice(kMax);
                if (A.length >= 3 && B.length >= 3) {
                    const mA = median(A), mB = median(B);
                    const dev = A.map(y => Math.abs(y - mA)).concat(B.map(y => Math.abs(y - mB)));
                    const sr = 1.4826 * median(dev);
                    intervention = Math.abs(mB - mA) > Math.max(TH.INTERV_STEP_KG * 1000, 6 * sr);
                }
            }
            const w = {
                intervention,
                iStart: a, iEnd: i1, tStart: rows[a].timeShort, tEnd: rows[i1].timeShort, durSec, n,
                sigmaG, sigmaRawG: Math.sqrt(v / Math.max(1, n - 1)),
                slopeGmin: durSec >= TH.STOPWIN_DRIFT_MIN_SEC ? reg.slope : NaN,
                nwMean: m / 1000
            };
            return w;
        };
        const ligneArret = (w) => [rows[w.iStart].ts, Math.round(w.durSec), Math.round(w.nwMean * 10000) / 10000, Math.round(w.sigmaG * 100) / 100,
            Number.isFinite(w.slopeGmin) ? Math.round(w.slopeGmin * 100) / 100 : null];
        const closeStopWindow = (i0, i1) => {
            const w = statsArret(i0, i1);
            if (!w) return;
            const a = w.iStart, sigmaG = w.sigmaG;
            res.stopWindows.push(w);
            // Poids modifié à la main pendant l'arrêt (intervention) : ni bruit ni dérive
            if (w.intervention) { S.stopInterv++; return; }
            noiseList.push(sigmaG);
            if (S.stopWins.length < TH.STOPWINS_MAX) {
                S.stopWins.push(ligneArret(w));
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
            const tourne = r.DENA === 1 || r.drv > 0.1;
            const pr = i > 0 ? rows[i - 1] : null;
            if (!dansProd[i]) {
                // Entrée hors production : tout ce qui est ouvert se ferme sur la dernière ligne analysée (comme un saut),
                // sauf un remplissage en cours, suivi jusqu'à sa fin, et les épisodes en cours (comptés là où ils ont commencé)
                if (pr && dansProd[i - 1]) {
                    if (segStart >= 0) closeSegment(segStart, i - 1);
                    if (swStart >= 0) closeStopWindow(swStart, i - 1);
                    if (blocI0 >= 0) closeBloc(i - 1);
                    segStart = -1; swStart = -1; precT0 = -1;
                    horsPertOpen = pertPeakOpen; horsNegOpen = nwNegOpen;
                    if (stopStartIdx >= 0) maintDansArret = true;
                }
                if (horsI0 < 0) { horsI0 = i; hP = 0; hN = 0; hR = 0; hE = 0; hSec = 0; }
                const q = pr && !dansProd[i - 1] ? pr : null;  // ligne précédente hors production
                const pasOk = !!(pr && r.ts - pr.ts <= gapMs);
                S.horsPts++;
                if (q && pasOk) { S.horsSec += (r.ts - q.ts) / 1000; hSec += (r.ts - q.ts) / 1000; }
                if (r.pertVal > TH.PERT_PEAK) { if (!horsPertOpen) { S.horsPert200++; hP++; horsPertOpen = true; } } else horsPertOpen = false;
                if (r.pertVal > S.horsMaxPert) S.horsMaxPert = r.pertVal;
                if (r.nw < 0) { if (!horsNegOpen) { S.horsNwNeg++; hN++; horsNegOpen = true; } } else horsNegOpen = false;
                if (r.REFIL === 1 && (!pr || pr.REFIL === 0)) { S.horsRefils++; hR++; }
                if (r.DENA === 1 && (!pr || pr.DENA === 0)) { S.horsEssais++; hE++; }
                // Remplissage commencé en production : suivi jusqu'à sa fin (un saut d'enregistrement le rend inconnu)
                if (refilI0 > 0 && !pasOk) { refilI0 = -1; refilStartNw = NaN; }
                if (pr && r.REFIL === 0 && pr.REFIL === 1 && (refilI0 > 0 || Number.isFinite(refilT0))) {
                    if (Number.isFinite(refilStartNw) && pr.nw - refilStartNw > 0) S.refilKgSum += pr.nw - refilStartNw;
                    if (refilI0 > 0) refillBornes.push({ i0: refilI0, iE: i });
                    if (Number.isFinite(refilT0)) fenRefil.push([refilT0, r.ts]);
                    refilI0 = -1; refilT0 = NaN; refilStartNw = NaN; derniereFinRefill = r.ts;
                }
                const calme = !tourne && r.REFIL === 0 && r.PERT === 0;
                if (swHors >= 0 && (!calme || !q || !pasOk)) closeArretHors(i - 1);
                if (calme && swHors < 0) { swHors = i; swHorsAct = derniereRotation; swPertMax = 0; swNwMin = Infinity; }
                if (swHors >= 0) { if (r.pertVal > swPertMax) swPertMax = r.pertVal; if (r.nw < swNwMin) swNwMin = r.nw; }
                if (tourne) derniereRotation = r.ts;
                if (i === rows.length - 1 || dansProd[i + 1]) { closeArretHors(i); finHors(i); }
                continue;
            }
            if (tourne) derniereRotation = r.ts;
            // Première ligne analysée après une période hors production : reprise comme après un saut (pas de durée
            // attribuée), mais les fronts (redémarrage, PERT, REFIL) restent vus et les épisodes en cours continuent
            const coupe = !!(pr && !dansProd[i - 1]);
            if (coupe) {
                pertPeakOpen = horsPertOpen; nwNegOpen = horsNegOpen;
                if (r.REFIL === 1 && pr.REFIL === 1 && !Number.isFinite(refilT0)) refilT0 = r.ts;
            }
            const p = pr;
            const dtRaw = p ? (r.ts - p.ts) : 0;
            const saut = !!(p && dtRaw > gapMs);
            const gap = saut || coupe;
            const dt = (p && !gap) ? Math.max(0, dtRaw / 1000) : 0;

            if (saut && refilI0 > 0) { refilI0 = -1; refilStartNw = NaN; } // cycle traversé par un saut : durée et niveaux inconnus
            if (saut) {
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
                    const ms = S.marcheSpans, d = ms[ms.length - 1];
                    if (d && p.ts - d[1] <= 60000) d[1] = r.ts; else ms.push([p.ts, r.ts]);
                    S.runSec += dt;
                    if (p.GRAV === 1) S.gravSec += dt;
                    if (p.drv > 0.1) {
                        if (p.drv < TH.DRV_MIN_AVG) S.drvLowSec += dt;
                        if (p.drv > TH.DRV_MAX_AVG) S.drvHighSec += dt;
                    }
                } else S.stopSec += dt;
            }
            if (p && !gap && p.DENA === 1 && p.REFIL === 1) S.refilSec += dt;
            // Voûte / blocage : la vis tourne fort, rien ne sort (exclu des segments, de la précision et de la marge moteur)
            const bloque = r.DENA === 1 && r.REFIL === 0 && r.sp > 0.05 && r.drv >= TH.BLOC_DRV && r.mf < TH.BLOC_DEBIT_PART * r.sp && !gap;
            if (r.DENA === 1) {
                if (r.drv > 0.1) { S.drvSum += r.drv; S.drvCnt++; if (r.drv < S.drvMin) S.drvMin = r.drv; if (r.drv > S.drvMax) S.drvMax = r.drv; if (!bloque) S.drvHist[Math.min(100, Math.max(0, Math.round(r.drv)))]++; }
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
                    S.pertEdges++; if (refs.firstPertIdx == null) refs.firstPertIdx = i; pertDebuts.push(i);
                    ev.push({ idx: i, type: 'pert', time: r.timeShort, badge: 'PERT=1', desc: `Perturbation balance (PertValue = ${r.pertVal.toFixed(1).replace('.', ',')} %)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.REFIL === 1 && p.REFIL === 0) {
                    S.refils++; if (r.DENA === 1) S.refilsMarche++;
                    refilT0 = r.ts;
                    if (!gap) { refilStartNw = p.nw; refilI0 = i; } else { refilStartNw = NaN; refilI0 = -1; }
                    ev.push({ idx: i, type: 'refil', time: r.timeShort, badge: 'REFIL=1', desc: `Rechargement trémie (poids départ ${p.nw.toFixed(2).replace('.', ',')} kg)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.REFIL === 0 && p.REFIL === 1 && Number.isFinite(refilStartNw)) {
                    const added = p.nw - refilStartNw;
                    if (added > 0) S.refilKgSum += added;
                    refilStartNw = NaN;
                }
                if (r.REFIL === 0 && p.REFIL === 1) {
                    if (refilI0 > 0 && !gap) refillBornes.push({ i0: refilI0, iE: i });
                    if (Number.isFinite(refilT0)) fenRefil.push([refilT0, r.ts]);
                    refilI0 = -1; refilT0 = NaN; derniereFinRefill = r.ts;
                }
                // Changement de consigne, franc ou en rampe : écart à la consigne du dernier changement retenu
                if (!Number.isFinite(spRef)) spRef = p.sp;
                if (Math.abs(r.sp - spRef) > Math.max(0.01, 0.005 * Math.max(r.sp, spRef))) { dernierChangementSp = r.ts; spRef = r.sp; }
                if (r.SALR === 1 && p.SALR === 0) {
                    S.salrEdges++;
                    ev.push({ idx: i, type: 'alarm', time: r.timeShort, badge: 'SALR=1', desc: 'Alarme système active', nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                if (r.DENA === 1 && p.DENA === 1 && r.GRAV !== p.GRAV) {
                    ev.push({ idx: i, type: 'vol', time: r.timeShort, badge: r.GRAV ? 'GRAV=1' : 'GRAV=0', desc: r.GRAV ? 'Retour en régulation gravimétrique' : `Passage volumétrique (FF = ${r.ff.toFixed(1).replace('.', ',')} kg/h)`, nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                // Arrêt DENA 1 -> 0
                if (r.DENA === 0 && p.DENA === 1 && !coupe) {
                    S.stops++; stopStartIdx = i; lastRunIdx = i - 1; maintDansArret = false;
                    if (refs.firstStopIdx == null) refs.firstStopIdx = i;
                    ev.push({ idx: i, type: 'stop', time: r.timeShort, badge: 'DENA=0', desc: 'Arrêt (Drive Enable retiré)', nw: r.nw, pert: r.pertVal, mdu: r.mduHex });
                }
                // Redémarrage DENA 0 -> 1 : mesure chute FF / AdaptGain
                if (r.DENA === 1 && p.DENA === 0 && stopStartIdx >= 0) {
                    const stopDur = (r.ts - rows[stopStartIdx].ts) / 1000;
                    if (stopDur < TH.MICROSTOP_SEC) S.microStops++;
                    // Après une période hors production (maintenance, recalibration), FF de référence = juste avant la reprise
                    const ffBefore = coupe || maintDansArret ? p.ff : rows[lastRunIdx].ff;
                    maintDansArret = false;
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
                if (r.DENA === 1 && p.DENA === 0) dernierRedemarrage = r.ts;
            }

            // Segments gravimétriques purs (D1 + bilan masse)
            const pure = r.DENA === 1 && r.GRAV === 1 && r.REFIL === 0 && r.PERT === 0 && !bloque;
            if (pure && !gap) { if (segStart < 0) segStart = i; }
            else { if (segStart >= 0) closeSegment(segStart, i - 1); segStart = pure ? i : -1; }

            // Précision (méthode Coperion) : fenêtres de 30 s en gravimétrique pur, hors remplissage et sa stabilisation
            const pose = pure && !gap && r.sp > 0.05 && (r.ts - derniereFinRefill) / 1000 >= TH.PREC_ATTENTE_SEC && (r.ts - dernierRedemarrage) / 1000 >= TH.PREC_ATTENTE_SEC
                && (r.ts - dernierChangementSp) / 1000 >= TH.PREC_ATTENTE_SP_SEC;
            if (pose) {
                if (precT0 < 0) { precT0 = r.ts; precMf = 0; precSp = 0; precN = 0; }
                precMf += r.mf; precSp += r.sp; precN++;
                if ((r.ts - precT0) / 1000 >= TH.PREC_FENETRE_SEC - 0.5 && precN >= 10) {
                    const e = (precMf / precN - precSp / precN) / (precSp / precN) * 100;
                    S.precN++; S.precSum += e; S.precSq += e * e;
                    precT0 = -1;
                }
            } else precT0 = -1;

            // Voûte / blocage : épisode retenu s'il dure et que le poids ne bouge pas
            if (bloque) { if (blocI0 < 0) blocI0 = i; }
            else if (blocI0 >= 0) closeBloc(i - 1);

            // Fenêtres d'arrêt (D2)
            const still = r.DENA === 0 && r.REFIL === 0 && r.PERT === 0;
            if (still && !gap) { if (swStart < 0) swStart = i; }
            else { if (swStart >= 0) closeStopWindow(swStart, i - 1); swStart = still ? i : -1; }
        }
        // Fin de fichier : les fenêtres encore ouvertes ont été fermées à l'entrée hors production le cas échéant
        if (segStart >= 0) closeSegment(segStart, rows.length - 1);
        if (swStart >= 0) closeStopWindow(swStart, rows.length - 1);
        if (blocI0 >= 0) closeBloc(rows.length - 1);
        if (refilI0 > 0) refillBornes.push({ i0: refilI0, iE: -1 }); // remplissage en cours en fin de fichier (affiché, hors statistiques)
        if (Number.isFinite(refilT0) && rows.length) fenRefil.push([refilT0, rows[rows.length - 1].ts]);

        // ---- Remplissages : détail de chaque cycle (durée, niveaux, retour à la consigne, fuite)
        res.refills = [];
        res.refillsRec = [];  // tous les cycles terminés de la trace (la synthèse n'en garde que les plus récents)
        const moy = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
        for (const b of refillBornes) {
            const i0 = b.i0, iE = b.iE;
            const fin = iE > 0 ? iE : rows.length - 1;
            const dur = (rows[fin].ts - rows[i0].ts) / 1000;
            let nwEnd = -Infinity;
            for (let k = i0; k <= fin; k++) if (rows[k].nw > nwEnd) nwEnd = rows[k].nw;
            const nwStart = rows[i0 - 1].nw;
            const enMarche = rows[i0].DENA === 1 ? 1 : 0;
            const enCours = iE > 0 ? 0 : 1;
            let retour = null, ecart = null, saut = null, montee = null;
            if (iE > 0 && enMarche && rows[iE].DENA === 1) {
                const tE = rows[iE].ts;
                // Retour à la consigne : 5 points consécutifs à ±5 % en gravimétrique
                let ok = 0, fini = false, coupe = false, vuGrav = false;
                const ecarts = [], drvApres = [];
                let maxNw = -Infinity;
                for (let k = iE; k < rows.length; k++) {
                    const q = rows[k], t = (q.ts - tE) / 1000;
                    if (t > TH.RETOUR_MAX_SEC) { fini = true; break; }
                    if (q.DENA !== 1 || q.REFIL === 1 || (k > iE && q.ts - rows[k - 1].ts > gapMs)) { coupe = true; break; }
                    if (t > 0 && t <= 30 && q.PERT !== 1 && q.nw > maxNw) maxNw = q.nw; // un choc n'est pas du produit qui entre
                    if (retour == null) {
                        if (q.GRAV === 1 && q.sp > 0.05) {
                            vuGrav = true;
                            if (Math.abs(q.mf - q.sp) / q.sp * 100 <= TH.RETOUR_ECART_PCT) { ok++; if (ok >= 5) retour = Math.round((rows[k - 4].ts - tE) / 1000); }
                            else ok = 0;
                        } else ok = 0;
                    }
                    if (t >= 5 && t <= 60 && q.GRAV === 1 && q.sp > 0.05) ecarts.push((q.mf - q.sp) / q.sp * 100);
                    if (t >= 10 && t <= 40 && q.GRAV === 1) drvApres.push(q.drv);
                }
                if (retour == null && fini && !coupe && vuGrav) retour = -1; // volumétrique ou consigne nulle : non mesurable
                if (ecarts.length >= 10) ecart = moy(ecarts);
                const drvAvant = [];
                for (let k = i0 - 1; k >= 0 && (rows[i0].ts - rows[k].ts) / 1000 <= 40; k--) {
                    const q = rows[k];
                    if (q.DENA !== 1 || q.REFIL === 1) break;
                    if ((rows[i0].ts - q.ts) / 1000 >= 5 && q.GRAV === 1) drvAvant.push(q.drv);
                }
                if (drvAvant.length >= 5 && drvApres.length >= 5 && moy(drvAvant) > 0.5) saut = (moy(drvApres) / moy(drvAvant) - 1) * 100;
                if (Number.isFinite(maxNw)) montee = maxNw - nwEnd;
            }
            const rd = (v, d) => (v == null || !Number.isFinite(v) ? v : Math.round(v * Math.pow(10, d)) / Math.pow(10, d));
            // Sans poids mesuré : durée et fréquence gardées, poids inconnus (hors plein, départ, incomplets, montées)
            const rec = poidsMesure ? [rows[i0].ts, Math.round(dur), rd(nwStart, 3), rd(nwEnd, 3), enMarche, retour, rd(ecart, 2), rd(saut, 1), rd(montee, 3)]
                : [rows[i0].ts, Math.round(dur), null, null, enMarche, retour, rd(ecart, 2), rd(saut, 1), null];
            // Demande de remplissage terminée sans que le poids monte : silo vide, vanne fermée ou balance faussée.
            // Ce n'est pas un remplissage : compté à part, hors statistiques des remplissages.
            const sansPrise = poidsMesure && !enCours && !(nwEnd - nwStart > TH.REFILL_PRISE_MIN_KG);
            res.refills.push(Object.assign({ idx: i0, time: rows[i0].timeShort }, { tStart: rec[0], durSec: rec[1], nwStart: rec[2], nwEnd: rec[3], enMarche, enCours, sansPrise: sansPrise ? 1 : 0, retourSec: retour, ecartPct: rec[6], sautPct: rec[7], monteeKg: rec[8] }));
            if (sansPrise) { S.refilsSansPrise++; if (enMarche) S.refilsSansPriseMarche++; }
            else if (!enCours) res.refillsRec.push(rec);
        }
        // Les demandes sans prise de poids ne comptent pas comme remplissages (fréquence par heure de marche)
        S.refils = Math.max(0, S.refils - S.refilsSansPrise);
        S.refilsMarche = Math.max(0, S.refilsMarche - S.refilsSansPriseMarche);
        // Synthèse : échantillon réparti sur toute la trace ; chaque élément gardé porte son poids (dernier champ)
        // Les compteurs sont exacts (liste complète) ; l'échantillon ne sert qu'aux médianes et centiles.
        // Tirage stratifié déterministe : un élément au hasard dans chaque tranche (pas de repliement sur un motif périodique).
        const ech = (L, max) => {
            if (L.length <= max) return L.slice();
            const pas = L.length / max, out = [];
            let g = (Math.abs(Math.round(L[0][0] / 1000)) % 2147483646) + 1;
            const alea = () => ((g = (g * 16807) % 2147483647) / 2147483647);
            for (let k = 0; k < max; k++) {
                const a = Math.floor(k * pas), b = Math.max(a + 1, Math.floor((k + 1) * pas));
                out.push(L[Math.min(L.length - 1, a + Math.floor(alea() * (b - a)))].concat([Math.round(pas * 100) / 100]));
            }
            return out;
        };
        const Rc = refillStats(Object.assign({}, S, { refills: res.refillsRec, refillCounts: null }));
        // Histogramme des poids en fin de remplissage : le plein et les incomplets se recalculent exactement après fusion
        // (grille logarithmique commune à toutes les traces : cases de 0,1 % de la valeur, rangées par leur borne basse)
        const hFins = {};
        res.refillsRec.forEach(r => { if (Number.isFinite(r[3])) { const k = caseFin(r[3]); hFins[k] = (hFins[k] || 0) + 1; } });
        S.refillCounts = { n: Rc.n, nMarche: Rc.nMarche || 0, incomplets: Rc.incomplets, retourMesures: Rc.retourMesures, retourLents: Rc.retourLents, monteeMesures: Rc.monteeMesures, montees: Rc.montees,
            pleinKg: Rc.pleinKg, nSources: 1, finsKg: Object.keys(hFins).map(k => [Number(k), hFins[k]]) };
        S.refills = ech(res.refillsRec, TH.REFILLS_MAX);
        S.refillsTrunc = res.refillsRec.length > TH.REFILLS_MAX;
        // Perturbations croisées : derniers remplissages en marche, consécutifs, et date à partir de laquelle la liste est complète
        const rTs = res.refillsRec.filter(r => r[4] === 1).map(r => r[0]);
        const fenetreCroise = (L) => {
            const tCr = S.tEnd - TH.CROISE_HEURES * 3600000;
            let k = L.filter(t => t >= tCr), t0 = tCr > S.tStart ? tCr : null;
            if (k.length > TH.CROISE_FICHIER_MAX) { k = k.slice(-TH.CROISE_FICHIER_MAX); t0 = k[0]; }
            return { ts: encTs(k), t0 };
        };
        const fR = fenetreCroise(rTs);
        S.crRefillTs = fR.ts; S.crRefillT0 = fR.t0;
        if (S.marcheSpans.length > 200) {
            // Trop de périodes : on comble les plus petits arrêts (aucune période de marche n'est perdue)
            const M = S.marcheSpans, aFusionner = new Set(M.slice(1).map((x, k) => [x[0] - M[k][1], k + 1]).sort((a, b) => a[0] - b[0]).slice(0, M.length - 200).map(e => e[1]));
            const fus = [];
            M.forEach((x, k) => { if (aFusionner.has(k)) fus[fus.length - 1][1] = x[1]; else fus.push(x.slice()); });
            S.marcheSpans = fus;
        }

        // ---- Perturbations : arrivée du produit au remplissage (normale), après remplissage, ou isolées
        // Fenêtres « après » : temps qu'elles couvrent, pour comparer au hasard (P9)
        // (même base de temps que runSec - refilSec : échantillons en marche, hors remplissage, hors saut)
        if (fenRefil.length) {
            let j = 0;
            for (let i = 1; i < rows.length; i++) {
                const q = rows[i - 1], dtMs = rows[i].ts - q.ts;
                if (!dansProd[i] || !dansProd[i - 1] || dtMs > gapMs || q.DENA !== 1 || q.REFIL === 1) continue;
                while (j + 1 < fenRefil.length && fenRefil[j + 1][0] - TH.PERT_AVANT_SEC * 1000 <= q.ts) j++;
                const [tS, tF] = fenRefil[j];
                if (q.ts >= tS - TH.PERT_AVANT_SEC * 1000 && q.ts > tF && q.ts <= tF + TH.PERT_APRES_SEC * 1000) S.apresCouvSec += dtMs / 1000;
            }
        }
        res.pertListAll = [];
        for (const i of pertDebuts) {
            const t = rows[i].ts;
            let cat = 0;
            if (fenRefil.some(([tS, tF]) => t >= tS - TH.PERT_AVANT_SEC * 1000 && t <= tF)) cat = 1;
            else if (rows[i].DENA !== 1) cat = 3; // à l'arrêt : hors grille de marche
            else if (fenRefil.some(([, tF]) => t > tF && t <= tF + TH.PERT_APRES_SEC * 1000)) cat = 2;
            if (cat === 2 && refs.pertApresIdx == null) refs.pertApresIdx = i;
            res.pertListAll.push([t, cat]);
        }
        S.pertCounts = { remplissage: 0, apres: 0, isolees: 0, arret: 0 };
        res.pertListAll.forEach(q => { S.pertCounts[q[1] === 1 ? 'remplissage' : q[1] === 2 ? 'apres' : q[1] === 3 ? 'arret' : 'isolees']++; });
        S.pertList = ech(res.pertListAll, TH.PERT_FICHIER_MAX);
        S.pertListTrunc = res.pertListAll.length > TH.PERT_FICHIER_MAX;
        const pTs = res.pertListAll.filter(q => q[1] === 0 || q[1] === 2).map(q => q[0]);
        const fP = fenetreCroise(pTs);
        S.crPertTs = fP.ts; S.crPertT0 = fP.t0;

        res.segments.forEach(sg => {
            S.segCount++; S.lostKg += sg.lostRealKg; S.intKg += sg.intMfKg;
            if (!(S.r2Min <= sg.r2)) { S.r2Min = sg.r2; refs.r2BadIdx = sg.iStart; }
            if (sg.r2 < TH.R2_WARN) S.r2Bad++;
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
            'stops', 'microStops', 'restarts', 'ffDropCount', 'pertEdges', 'pert200', 'refils', 'refilKgSum', 'salrEdges', 'nwNegEpisodes', 'segCount', 'lostKg', 'intKg', 'r2Bad', 'stopWinCount', 'stopInterv', 'driftWinCount',
            'refilSec', 'precN', 'precSum', 'precSq', 'blocEpisodes', 'blocSec', 'refilsMarche', 'apresCouvSec', 'horlogeSauts', 'refilsSansPrise', 'refilsSansPriseMarche',
            'prodMarches', 'horsSec', 'horsSpanSec', 'horsPts', 'horsPeriodes', 'horsEssais', 'horsPert200', 'horsNwNeg', 'horsRefils', 'stopWinsCalmesHors'];
        const minKeys = ['tStart', 'drvMin', 'spMin', 'ffMin', 'gainMinAfterRestart', 'nwMin', 'r2Min'];
        const maxKeys = ['tEnd', 'drvMax', 'spMax', 'ffMax', 'loadMax', 'ffDropMaxPct', 'maxPert', 'noiseMaxG', 'horlogeJours', 'horlogeDecalage', 'horsMaxPert'];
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
        T.stopWinsHors = [];
        for (const s of valid) if (Array.isArray(s.stopWinsHors)) T.stopWinsHors.push(...s.stopWinsHors);
        T.stopWinsHors.sort((a, b) => a[0] - b[0]);
        T.refills = []; T.pertList = [];
        // Exports qui se chevauchent : les événements d'une synthèse situés dans la période d'une synthèse déjà prise sont écartés
        // (fonctionne aussi sur des échantillons) ; les compteurs exacts s'additionnent comme les autres compteurs (constat DATA).
        const couverts = [];
        const dans = (t) => couverts.some(([a, b]) => t >= a && t <= b);
        const cR = { n: 0, nMarche: 0, incomplets: 0, retourMesures: 0, retourLents: 0, monteeMesures: 0, montees: 0 };
        const cP = { remplissage: 0, apres: 0, isolees: 0, arret: 0 };
        let tousR = true, tousP = true, finsOk = true;
        const finsKg = [];
        for (const s of valid) {
            if (Array.isArray(s.refills)) s.refills.forEach(e => { if (!dans(e[0])) T.refills.push(e); });
            if (Array.isArray(s.pertList)) s.pertList.forEach(e => { if (!dans(e[0])) T.pertList.push(e); });
            if (Number.isFinite(s.tStart) && Number.isFinite(s.tEnd)) couverts.push([s.tStart, s.tEnd]);
            if (Array.isArray(s.marcheSpans)) T.marcheSpans.push(...s.marcheSpans);
            if (s.refillCounts) {
                Object.keys(cR).forEach(k => { cR[k] += s.refillCounts[k] || 0; });
                if (Array.isArray(s.refillCounts.finsKg)) finsKg.push(...s.refillCounts.finsKg); else finsOk = false;
            } else tousR = false;
            if (s.pertCounts) Object.keys(cP).forEach(k => { cP[k] += s.pertCounts[k] || 0; }); else tousP = false;
            if (s.refillsTrunc) T.refillsTrunc = true;
            if (s.pertListTrunc) T.pertListTrunc = true;
            if (Array.isArray(s.drvHist)) s.drvHist.forEach((c, k) => { if (k <= 100) T.drvHist[k] += c || 0; });
        }
        T.refills.sort((a, b) => a[0] - b[0]);
        T.pertList.sort((a, b) => a[0] - b[0]);
        const nSrc = valid.filter(s => s.refillCounts && s.refillCounts.n > 0).length;
        const seul = nSrc === 1 ? valid.find(s => s.refillCounts && s.refillCounts.n > 0).refillCounts : null;
        T.refillCounts = tousR ? Object.assign(cR, { finsKg: finsOk ? finsKg : null, nSources: nSrc, pleinKg: seul ? seul.pleinKg : null }) : null;
        T.pertCounts = tousP ? cP : null;
        T.marcheSpans = unionIntervalles(T.marcheSpans);
        return T;
    }

    // ------------------------------------------------------------------
    // REMPLISSAGES, PRÉCISION, MARGE MOTEUR, PERTURBATIONS (recommandations Coperion)
    // ------------------------------------------------------------------
    /** Statistiques des remplissages d'une synthèse (simple ou agrégée). */
    /** % du plein au départ ; un départ franchement négatif (zéro décalé, constat D4) n'a pas de sens : null. */
    function departPct(dep, plein) {
        if (!(plein > 0) || dep == null || !Number.isFinite(dep)) return null;
        if (dep < -Math.max(0.05, plein * 0.02)) return null;
        return Math.max(0, dep) / plein * 100;
    }
    function refillStats(S) {
        const L = (S && Array.isArray(S.refills)) ? S.refills : [];
        // Poids : une synthèse échantillonnée porte en 10e champ le nombre de cycles que représente chaque élément
        const w = (r) => (r.length > 9 && r[9] > 0 ? r[9] : 1);
        const somme = (A) => Math.round(A.reduce((a, r) => a + w(r), 0));
        const wq = (A, f, q) => { const v = centilePondere(A.map(r => [f(r), w(r)]), q); return v == null ? null : v; };
        const out = { n: somme(L), perH: null, volPct: null, durMed: null, durMax: null, pleinKg: null, departMedPct: null, departMedKg: null,
            incomplets: 0, incompletPart: null, retourMed: null, retourLents: 0, retourMesures: 0, ecartMed: null, sautMed: null,
            montees: 0, monteeMax: null, monteeMesures: 0 };
        if (S && S.runSec >= 1800) out.perH = (S.refilsMarche != null ? S.refilsMarche : S.refils) / (S.runSec / 3600);
        if (S && S.runSec > 0) out.volPct = S.refilSec / S.runSec * 100;
        if (!L.length) return out;
        // Durée : remplissages faits en marche (à l'arrêt, la temporisation n'a pas le même sens)
        const LM = L.filter(r => r[4] === 1);
        out.nMarche = somme(LM);
        if (LM.length) { out.durMed = wq(LM, r => r[1], 0.5); out.durMax = Math.max(...LM.map(r => r[1])); }
        // « Plein observé » : 90e centile des poids en fin de remplissage (la capacité réelle de la trémie n'est pas dans la trace)
        out.pleinKg = wq(L, r => r[3], 0.9);
        out.departMedKg = wq(L, r => r[2], 0.5);
        if (out.pleinKg > 0) {
            // Départ médian négatif : zéro de la balance décalé (constat D4), pas une trémie vide : pas de pourcentage
            out.departMedPct = departPct(out.departMedKg, out.pleinKg);
            out.incomplets = somme(L.filter(r => Number.isFinite(r[3]) && r[3] < out.pleinKg * TH.REFILL_INCOMPLET_PCT / 100));
            out.incompletPart = out.n ? out.incomplets / out.n * 100 : null;
        }
        const ret = L.filter(r => r[5] != null);
        out.retourMesures = somme(ret);
        if (ret.length) {
            out.retourMed = wq(ret, r => (r[5] < 0 ? TH.RETOUR_MAX_SEC + 1 : r[5]), 0.5);
            out.retourLents = somme(ret.filter(r => r[5] < 0 || r[5] > TH.RETOUR_WARN_SEC));
        }
        const ec = L.map(r => r[6]).filter(Number.isFinite);
        if (ec.length) out.ecartMed = wq(L, r => r[6], 0.5);
        const sa = L.map(r => r[7]).filter(Number.isFinite);
        if (sa.length) out.sautMed = wq(L, r => r[7], 0.5);
        const mo = L.filter(r => Number.isFinite(r[8]));
        out.monteeMesures = somme(mo);
        if (mo.length) {
            out.montees = somme(mo.filter(r => r[8] > Math.max(TH.FUITE_KG, TH.FUITE_PART_AJOUT * Math.max(0, r[3] - r[2]))));
            out.monteeMax = Math.max(...mo.map(r => r[8]));
        }
        // Compteurs exacts calculés sur la trace complète (synthèses récentes)
        const C = S && S.refillCounts;
        if (C) {
            Object.assign(out, { n: C.n, nMarche: C.nMarche, incomplets: C.incomplets, retourMesures: C.retourMesures, retourLents: C.retourLents, monteeMesures: C.monteeMesures, montees: C.montees });
            if ((C.nSources || 1) <= 1 && Number.isFinite(C.pleinKg)) {
                out.pleinKg = C.pleinKg; // une seule trace : plein et incomplets exacts de la liste complète
            } else if (Array.isArray(C.finsKg) && C.finsKg.length) {
                // Plusieurs traces aux pleins éventuellement différents : plein et incomplets recalculés sur l'histogramme fusionné
                out.pleinKg = centilePondere(C.finsKg, 0.9);
                // Seuil pris sur la borne haute de la case du plein : un remplissage vraiment incomplet est toujours compté
                const seuil = out.pleinKg * FIN_RATIO * TH.REFILL_INCOMPLET_PCT / 100;
                out.incomplets = C.finsKg.filter(x => x[0] < seuil).reduce((a, x) => a + x[1], 0);
            }
            if (out.departMedKg != null && out.pleinKg > 0) out.departMedPct = departPct(out.departMedKg, out.pleinKg);
            out.incompletPart = out.pleinKg > 0 && C.n ? out.incomplets / C.n * 100 : null;
        }
        return out;
    }

    const FIN_RATIO = 1.001;
    /** Case (borne basse) d'un poids de fin de remplissage sur la grille logarithmique à 0,1 %. */
    function caseFin(kg) {
        if (!(kg > 0)) return Math.round(kg * 10000) / 10000;
        const L = Math.log(FIN_RATIO);
        return Math.round(Math.exp(Math.floor(Math.log(kg) / L + 1e-9) * L) * 10000) / 10000;
    }

    /** Centile pondéré : vals = [[valeur, poids], ...] ; même convention que median() quand tous les poids valent 1. */
    function centilePondere(vals, q) {
        const V = vals.filter(v => Number.isFinite(v[0]) && v[1] > 0).sort((a, b) => a[0] - b[0]);
        if (!V.length) return null;
        if (q !== 0.5 && V.every(v => Number.isInteger(v[1]))) {
            // Poids entiers (histogramme, ou tous à 1) : même règle d'indice que sur la liste dépliée
            const tot = V.reduce((a, v) => a + v[1], 0), idx = Math.min(tot - 1, Math.floor(tot * q));
            let c = 0;
            for (const v of V) { c += v[1]; if (c > idx) return v[0]; }
        }
        const tot = V.reduce((a, v) => a + v[1], 0);
        let c = 0;
        for (let k = 0; k < V.length; k++) {
            c += V[k][1];
            if (c >= tot * q - 1e-9) {
                if (q === 0.5 && Math.abs(c - tot / 2) < 1e-9 && k + 1 < V.length) return (V[k][0] + V[k + 1][0]) / 2;
                return V[k][0];
            }
        }
        return V[V.length - 1][0];
    }

    /** Précision de régulation (2σ des écarts débit / consigne sur fenêtres de 30 s). */
    function precisionStats(S) {
        if (!S || !(S.precN > 0)) return { n: 0, moyPct: null, deuxSigmaPct: null };
        const m = S.precSum / S.precN;
        const v = Math.max(0, S.precSq / S.precN - m * m) * (S.precN > 1 ? S.precN / (S.precN - 1) : 1);
        return { n: S.precN, moyPct: m, deuxSigmaPct: 2 * Math.sqrt(v) };
    }

    /** Centile de la commande moteur en marche (histogramme 0-100 %). */
    function drvCentile(S, q) {
        const h = S && Array.isArray(S.drvHist) ? S.drvHist : null;
        if (!h) return null;
        const tot = h.reduce((a, b) => a + (b || 0), 0);
        if (tot < 60) return null;
        let c = 0;
        for (let k = 0; k <= 100; k++) { c += h[k] || 0; if (c >= tot * q) return k; }
        return 100;
    }

    /** Perturbations classées selon la grille Coperion (hors arrivée normale du produit au remplissage). */
    function pertStats(S) {
        const L = (S && Array.isArray(S.pertList)) ? S.pertList : [];
        const out = { n: 0, remplissage: 0, apres: 0, isolees: 0, arret: 0, periodique: false, periodeSec: null, apresPart: null };
        const w = (p) => (p.length > 2 && p[2] > 0 ? p[2] : 1); // poids d'un élément de synthèse échantillonnée
        L.forEach(p => { const k = w(p); out.n += k; if (p[1] === 1) out.remplissage += k; else if (p[1] === 2) out.apres += k; else if (p[1] === 3) out.arret += k; else out.isolees += k; });
        ['n', 'remplissage', 'apres', 'isolees', 'arret'].forEach(k => { out[k] = Math.round(out[k]); });
        if (S && S.pertCounts) { Object.assign(out, S.pertCounts); out.n = out.remplissage + out.apres + out.isolees + out.arret; } // exacts
        const hors = out.apres + out.isolees;
        if (hors > 0) out.apresPart = out.apres / hors * 100;
        // Part attendue au hasard : temps de marche couvert par les fenêtres « après » / temps de marche hors remplissage
        const horsSec = S ? S.runSec - S.refilSec : 0;
        out.apresAttendu = (S && horsSec > 0 && S.apresCouvSec != null) ? Math.min(100, S.apresCouvSec / horsSec * 100) : null;
        // Écart au hasard (loi binomiale, z ≥ 3), utilisable même quand les fenêtres couvrent la majeure partie du temps
        const pa = out.apresAttendu != null ? out.apresAttendu / 100 : 0.25;
        const z = hors > 0 && pa > 0 && pa < 1 ? (out.apres - hors * pa) / Math.sqrt(hors * pa * (1 - pa)) : (pa <= 0 && out.apres > 0 ? Infinity : -Infinity);
        out.apresZ = z;
        out.apresSignificatif = out.apres >= 3 && out.apresPart >= 50 && out.apresPart > (out.apresAttendu || 0) + 10 && z >= 3;
        // Périodicité : intervalles réguliers entre perturbations isolées (même fichier : < 1 h d'écart)
        const iso = L.some(p => w(p) > 1) ? [] : L.filter(p => p[1] === 0).map(p => p[0]); // pas de rythme sur un échantillon
        const iv = [];
        for (let k = 1; k < iso.length; k++) { const d = (iso[k] - iso[k - 1]) / 1000; if (d > 5 && d < 3600) iv.push(d); }
        if (iv.length >= 5) {
            const m = iv.reduce((a, b) => a + b, 0) / iv.length;
            const sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) * (b - m), 0) / iv.length);
            if (m > 0 && sd / m < TH.PERT_PERIODE_CV) { out.periodique = true; out.periodeSec = m; }
        }
        return out;
    }

    /** Évolution du feed factor et de la commande d'un fichier à l'autre (encrassement ou densité). */
    function ffTendance(files) {
        const L = (files || []).filter(f => f.ffMean > 0 && f.avgDrv > 0).sort((a, b) => a.t - b.t);
        if (L.length < 3) return null;
        const span = (L[L.length - 1].t - L[0].t) / 86400000;
        if (span < TH.TENDANCE_JOURS) return null;
        const t0 = L[0].t, t1 = L[L.length - 1].t;
        const deb = L.filter(f => f.t <= t0 + (t1 - t0) / 3), fin = L.filter(f => f.t >= t1 - (t1 - t0) / 3);
        if (!deb.length || !fin.length) return null;
        const ff0 = median(deb.map(f => f.ffMean)), ff1 = median(fin.map(f => f.ffMean));
        const d0 = median(deb.map(f => f.avgDrv)), d1 = median(fin.map(f => f.avgDrv));
        return { spanDays: span, files: L.length, ffDebut: ff0, ffFin: ff1, ffPct: (ff1 / ff0 - 1) * 100, drvDebut: d0, drvFin: d1, drvPct: (d1 / d0 - 1) * 100 };
    }

    /** Horodatages compacts : « t0;d1,d2… » en secondes (écarts), pour tenir dans une cellule Google Sheet. */
    function encTs(L) {
        if (!L || !L.length) return '';
        const sec = L.map(t => Math.round(t / 1000));
        return sec[0] + ';' + sec.slice(1).map((v, k) => v - sec[k]).join(',');
    }
    function decTs(x) {
        if (Array.isArray(x)) return x;
        if (typeof x !== 'string' || !x) return [];
        const [a, b] = x.split(';');
        let t = Number(a);
        const out = [t * 1000];
        if (b) b.split(',').forEach(d => { t += Number(d); out.push(t * 1000); });
        return out.filter(Number.isFinite);
    }

    /** Réunion d'intervalles [début, fin] (ms), triés et fusionnés. */
    function unionIntervalles(L) {
        const v = (L || []).filter(x => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] > x[0]).map(x => [x[0], x[1]]).sort((a, b) => a[0] - b[0]);
        const out = [];
        for (const x of v) { const d = out[out.length - 1]; if (d && x[0] <= d[1]) d[1] = Math.max(d[1], x[1]); else out.push(x); }
        return out;
    }
    function interIntervalles(A, B) {
        const out = [];
        let i = 0, j = 0;
        while (i < A.length && j < B.length) {
            const a = Math.max(A[i][0], B[j][0]), b = Math.min(A[i][1], B[j][1]);
            if (b > a) out.push([a, b]);
            if (A[i][1] < B[j][1]) i++; else j++;
        }
        return out;
    }
    const dansIntervalles = (I, t) => I.some(x => t >= x[0] && t <= x[1]);

    /**
     * Perturbations croisées entre doseurs : le remplissage de A précède-t-il des perturbations sur B
     * (dépoussiérage, azote, structure communs) plus souvent que le hasard ?
     * Le hasard est calculé sur les seules périodes où les deux listes sont réellement connues
     * (refillSpans de A ∩ pertSpans de B : fichiers présents, listes non tronquées), jamais sur les trous.
     * Entrée : [{ tube, refillTs: [ms], pertTs: [ms], refillSpans?, pertSpans?, tStart, tEnd }].
     */
    function fleetCrossDisturbances(list) {
        const W = TH.CROISE_FENETRE_SEC * 1000;
        const L = (list || []).filter(Boolean).map(x => Object.assign({}, x, { refillTs: decTs(x.refillTs), pertTs: decTs(x.pertTs) }));
        const spans = (x, k) => unionIntervalles(Array.isArray(x[k]) ? x[k] : [[x.tStart, x.tEnd]]); // [] = aucune période connue
        const out = [];
        for (const A of L) {
            if (A.refillTs.length < 3) continue;
            const sA = spans(A, 'refillSpans');
            for (const B of L) {
                if (A === B || B.pertTs.length < TH.CROISE_MIN) continue;
                const commun = interIntervalles(sA, spans(B, 'pertSpans'));
                const duree = commun.reduce((a, x) => a + x[1] - x[0], 0);
                if (!(duree > 3600000)) continue; // au moins 1 h connue des deux côtés
                const rA = A.refillTs.filter(t => dansIntervalles(commun, t)).sort((a, b) => a - b);
                const pB = B.pertTs.filter(t => dansIntervalles(commun, t)).sort((a, b) => a - b);
                if (rA.length < 3 || pB.length < TH.CROISE_MIN) continue;
                let obs = 0, j = 0;
                for (const t of pB) {
                    while (j < rA.length && rA[j] < t - W) j++;
                    if (j < rA.length && rA[j] <= t) obs++;
                }
                // Part du temps commun située dans la minute qui suit un remplissage de A
                const couvert = interIntervalles(unionIntervalles(rA.map(t => [t, t + W])), commun).reduce((a, x) => a + x[1] - x[0], 0);
                const attendu = pB.length * Math.min(1, couvert / duree);
                const part = obs / pB.length * 100;
                if (obs >= TH.CROISE_MIN && obs >= TH.CROISE_RATIO * Math.max(attendu, 0.5) && part >= TH.CROISE_PART) {
                    out.push({ source: A.tube, cible: B.tube, coincidences: obs, pertCible: pB.length, remplissagesSource: rA.length, attendu, ratio: attendu > 0 ? obs / attendu : Infinity, partPct: part });
                }
            }
        }
        return out.sort((a, b) => b.coincidences - a.coincidences);
    }

    /** Plan d'intervention : actions des constats, sans doublon, du plus grave au moins grave. */
    function actionPlan(findings) {
        const vus = new Map();
        (findings || []).filter(f => f.sev === 'crit' || f.sev === 'warn').forEach(f => {
            const a = String(f.action || '').trim();
            if (!a) return;
            const cle = a.toLowerCase();
            if (!vus.has(cle)) vus.set(cle, { action: a, sev: f.sev, dets: [f.det], metro: !!f.metro });
            else { const v = vus.get(cle); if (f.sev === 'crit') v.sev = 'crit'; if (!v.dets.includes(f.det)) v.dets.push(f.det); }
        });
        return [...vus.values()].sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'crit' ? -1 : 1));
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
                if (e.state !== 'RESET PENDING ALARM' && Number.isFinite(e.ts)) (a.ts = a.ts || []).push(e.ts);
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
        // Alarmes balance (53 / 54) hors production : chocs, manutention, vidange ou calibration machine arrêtée.
        // Prudence : une alarme n'est écartée que si elle apparaît ET retombe dans un arrêt certain, c.-à-d. entre un StoppedBy
        // et le StartedBy (de production) suivant, sans reprise automatique (Zero SP) ni coupure en marche (49) entre les deux, à plus de PROD_MARGE_SEC des deux bornes. Vidange et calibration
        // (StartedBy / StoppedBy 8 Emptying, 10 Calib) sont de la maintenance : elles ne coupent pas l'arrêt.
        H.alarmsHors = {};
        const maintenance = (e) => e.code === 8 || e.code === 10 || /empty|calib/i.test(e.label || '');
        const arrets = [];
        let a0 = NaN; // début de l'arrêt certain en cours
        for (const e of entries) {
            if (!Number.isFinite(e.ts)) continue;
            // Un arrêt ouvre un arrêt certain (le précédent, sans StartedBy entre les deux, est abandonné : démarrage non
            // journalisé) ; après Zero SP la reprise est automatique et non journalisée : état inconnu
            if (e.kind === 'stop' && !maintenance(e)) a0 = (e.code === 7 || /zero\s*sp/i.test(e.label || '')) ? NaN : e.ts;
            else if (e.kind === 'start' && !maintenance(e)) { if (Number.isFinite(a0)) arrets.push([a0, e.ts]); a0 = NaN; }
            else if (e.kind === 'alarm' && e.code === 49 && e.state !== 'RESET PENDING ALARM') a0 = NaN; // coupure en marche
        }
        if (arrets.length) {
            const m = TH.PROD_MARGE_SEC * 1000;
            // Fin de chaque occurrence : RESET PENDING ALARM du même code, ou boot ; sinon fin du History (toujours active)
            const fins = new Map();
            const ouvertes = {};
            for (const e of entries) {
                if (!Number.isFinite(e.ts)) continue;
                if (e.kind === 'boot') { Object.keys(ouvertes).forEach(c => { ouvertes[c].forEach(x => fins.set(x, e.ts)); delete ouvertes[c]; }); continue; }
                if (e.kind !== 'alarm' || (e.code !== 53 && e.code !== 54)) continue;
                if (e.state === 'RESET PENDING ALARM') { (ouvertes[e.code] || []).forEach(x => fins.set(x, e.ts)); delete ouvertes[e.code]; }
                else (ouvertes[e.code] = ouvertes[e.code] || []).push(e);
            }
            const dansArret = (t0, t1) => arrets.some(([a, b]) => t0 >= a + m && t1 <= b - m);
            for (const e of entries) {
                if (e.kind !== 'alarm' || (e.code !== 53 && e.code !== 54) || e.state === 'RESET PENDING ALARM' || !Number.isFinite(e.ts)) continue;
                if (!dansArret(e.ts, fins.has(e) ? fins.get(e) : H.tEnd)) continue;
                const a = H.alarms[e.code];
                if (e.state === 'NEW ALARM (TIMED)') a.timedHors = (a.timedHors || 0) + 1; else a.occHors = (a.occHors || 0) + 1;
                (a.tsHors = a.tsHors || []).push(e.ts);
            }
            [53, 54].forEach(c => { const a = H.alarms[c]; const d = a ? Math.max(a.occ, a.timed) - alarmOcc(H, c) : 0; if (d > 0) H.alarmsHors[c] = d; });
        }
        H.calibs.forEach(c => {
            c.ok = (c.corr != null && c.corr >= TH.CALIB_CORR_MIN) && (c.iff != null && c.iff > 0) && !c.ffTol && !c.ignored;
            c.iffZero = c.iff === 0;
        });
        // Tares : paliers (configurations de trémie : hauteur simple, double…), sauts et dérive.
        // Passer d'un palier à l'autre est un changement de trémie (normal) ; seul un écart DANS un palier,
        // ou vers une valeur isolée, est un saut de tare.
        const t = H.tares;
        const P = paliersTare(t);
        H.tarePaliers = P.paliers;
        H.tareJumps = []; H.tareChangements = [];
        for (let k = 1; k < t.length; k++) {
            const d = t[k].value - t[k - 1].value;
            const pct = t[k - 1].value !== 0 ? Math.abs(d / t[k - 1].value) * 100 : 100;
            const pa = P.de[k - 1], pb = P.de[k];
            if (pa && pb && pa !== pb) { H.tareChangements.push({ ts: t[k].ts, from: t[k - 1].value, to: t[k].value, de: pa.libelle, vers: pb.libelle }); continue; }
            if (Math.abs(d) >= TH.TARE_JUMP_KG && pct >= TH.TARE_JUMP_PCT) H.tareJumps.push({ ts: t[k].ts, from: t[k - 1].value, to: t[k].value, delta: d, pct, palier: pb ? pb.libelle : (pa ? pa.libelle : null) });
        }
        H.tareDriftKg30d = null;
        // Dérive : dans le palier du dernier tarage (mélanger les trémies n'a pas de sens)
        const pl = t.length ? P.de[t.length - 1] : null;
        const tp = pl ? t.filter((x, k) => P.de[k] === pl) : t;
        if (tp.length >= 3 && (tp[tp.length - 1].ts - tp[0].ts) > 86400000) {
            const reg = linReg(tp.map(x => (x.ts - tp[0].ts) / (86400000 * 30)), tp.map(x => x.value));
            H.tareDriftKg30d = reg.slope;
        }
        H.tarePalierLast = pl ? pl.libelle : null;
        H.tareLast = t.length ? t[t.length - 1].value : null;
        return H;
    }

    /**
     * Regroupe les tares en paliers (écart > TARE_PALIER_ECART_KG entre valeurs triées). Paliers d'au moins
     * TARE_PALIER_MIN_N tarages = configurations de trémie ; deux paliers : « trémie simple » (bas) et « trémie double » (haut).
     * de[k] : palier du tarage k (null pour une valeur isolée).
     */
    function paliersTare(t) {
        const idx = t.map((x, k) => k).filter(k => Number.isFinite(t[k].value)).sort((a, b) => t[a].value - t[b].value);
        const groupes = [];
        idx.forEach(k => { const g = groupes[groupes.length - 1]; if (g && t[k].value - t[g[g.length - 1]].value <= TH.TARE_PALIER_ECART_KG) g.push(k); else groupes.push([k]); });
        const paliers = groupes.filter(g => g.length >= TH.TARE_PALIER_MIN_N).map(g => {
            const v = g.map(k => t[k].value);
            return { centre: median(v), min: v[0], max: v[v.length - 1], n: g.length, ks: g };
        });
        paliers.forEach((p, i) => { p.libelle = paliers.length === 2 ? (i === 0 ? 'trémie simple' : 'trémie double') : paliers.length > 2 ? `configuration ${i + 1}` : 'trémie'; });
        const de = t.map(() => null);
        paliers.forEach(p => { p.ks.forEach(k => { de[k] = p; }); delete p.ks; });
        return { paliers, de };
    }

    // Occurrences = PENDING + NEW ALARM ; un « NEW ALARM (TIMED) » est l'escalade d'un PENDING (non recompté)
    // Les occurrences hors production (alarmes 53 / 54 machine arrêtée) ne comptent pas
    function alarmOcc(H, code) { const a = H && H.alarms && H.alarms[code]; return a ? Math.max(a.occ - (a.occHors || 0), a.timed - (a.timedHors || 0)) : 0; }
    /** Début de la fenêtre « récente » du History : HIST_RECENT_DAYS avant sa dernière ligne (pas l'horloge du PC). */
    function debutRecent(H) { return H && Number.isFinite(H.tEnd) ? H.tEnd - TH.HIST_RECENT_DAYS * 86400000 : -Infinity; }
    /** Occurrences en production des HIST_RECENT_DAYS derniers jours (alarmes plus anciennes : antécédents). */
    function alarmOccRecent(H, code) {
        const a = H && H.alarms && H.alarms[code];
        if (!a) return 0;
        if (!Array.isArray(a.ts)) return alarmOcc(H, code); // synthèse sans horodatage détaillé
        const t0 = debutRecent(H);
        const n = a.ts.filter(t => t >= t0).length - (a.tsHors || []).filter(t => t >= t0).length;
        return Math.max(0, Math.min(n, alarmOcc(H, code)));
    }
    const dateCourte = (ts) => Number.isFinite(ts) ? fmtTsUtc(ts).slice(0, 10) : '?';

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
    function fin0(L) { return Math.max.apply(null, L.map(s => Number.isFinite(s.tEnd) ? s.tEnd : s.tStart)); }
    function evolution(traceSummaries) {
        let sums = (traceSummaries || []).filter(s => s && s.pts > 0 && Number.isFinite(s.tStart)).sort((a, b) => a.tStart - b.tStart);
        // Traces séparées des suivantes par plus de HORLOGE_SAUT_JOURS : date douteuse (KCM démarré à une date ancienne
        // puis fichier fermé avant la remise à l'heure). Écartées des tendances, signalées.
        let cut = 0, finMax = -Infinity;
        sums.forEach((s, k) => { if (k && s.tStart - finMax > TH.HORLOGE_SAUT_JOURS * 864e5) cut = k; finMax = Math.max(finMax, Number.isFinite(s.tEnd) ? s.tEnd : s.tStart); });
        // Écartées seulement si elles sont une petite minorité : sinon c'est un vrai long arrêt de la ligne
        if (cut > Math.max(1, Math.floor(sums.length * 0.25))) cut = 0;
        const isoles = sums.slice(0, cut);
        const horlogeVue = sums.some(s => s.horlogeSauts > 0);
        sums = sums.slice(cut);
        const wins = [];
        sums.forEach(s => (s.stopWins || []).forEach(w => { if (Array.isArray(w)) wins.push(w); }));
        wins.sort((a, b) => a[0] - b[0]);
        const files = sums.map(s => { const d = derive(s); return { t: s.tStart, tEnd: s.tEnd, noiseMedG: d.noiseMedG, noiseMaxG: d.noiseMaxG, driftMaxGmin: d.driftMaxGmin, ffMean: d.ffMean, avgDrv: d.avgDrv, gravPct: d.gravPct }; });
        const out = { files, wins, spanDays: 0, sigma: null, derive: null, ff: ffTendance(files), isoles: isoles.length, isolesFin: isoles.length ? fin0(isoles) : NaN, isolesHorloge: horlogeVue };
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
        return { zero: zeroChecks(S ? (S.stopWins || []).concat(S.stopWinsHors || []).sort((a, b) => a[0] - b[0]) : [], H), evol: evolution(traceSummaries), catches: catchSummary(catches) };
    }

    // ------------------------------------------------------------------
    // CONSTATS EXPERTS (5 détecteurs balance + diagnostics process et remplissages)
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
        if (hasTrace && S.segCount > 0 && D.r2Min < TH.R2_WARN) {
            add(D.r2Min < TH.R2_MIN ? 'crit' : 'warn', 'D1', `Point dur / frottement balance (R² min = ${f(D.r2Min, 4)})`,
                `${nb(S.r2Bad, 'segment gravimétrique pur', 'segments gravimétriques purs')} sur ${S.segCount} : décroissance de NetWeight non linéaire vis-à-vis de ∫DriveCommand (À surveiller sous ${f(TH.R2_WARN, 3)}, Critique sous ${f(TH.R2_MIN, 3)}).`,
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
            // Critique seulement si le bruit est durable (médiane des fenêtres au-dessus du seuil), pas sur une fenêtre isolée
            add(S.noiseMaxG > TH.NOISE_CRIT_G && S.noiseMedG > TH.NOISE_G ? 'crit' : 'warn', 'D2', `Bruit balance à l'arrêt σ = ${f(S.noiseMaxG, 1)} g (> ${TH.NOISE_G} g${S.stopInterv ? ` ; ${nb(S.stopInterv, 'intervention écartée', 'interventions écartées')}` : ''})`,
                `Sur ${nb(S.stopWinCount, 'fenêtre', 'fenêtres', 'aucune fenêtre')} DENA=0 & REFIL=0 (≥ ${TH.STOPWIN_MIN_SEC} s), l'écart-type détendancé du NetWeight atteint ${f(S.noiseMaxG, 1)} g (médiane ${f(S.noiseMedG, 1)} g).`,
                'Rechercher les sources vibratoires (machines voisines, agitateur, ventilation), vérifier les silent-blocs et la fixation du châssis.', refs.noiseIdx, true);
        }
        if (hasTrace && Number.isFinite(S.driftMaxGmin) && Math.abs(S.driftMaxGmin) > TH.DRIFT_G_MIN) {
            add(S.driftWinCount >= 3 ? 'crit' : 'warn', 'D2', `Dérive capteur K-SFT à l'arrêt : ${f(S.driftMaxGmin, 1)} g/min`,
                `Le poids évolue de façon continue alors que la vis est arrêtée (seuil ±${TH.DRIFT_G_MIN} g/min) : fuite produit, dérive thermique du capteur ou contrainte mécanique.`,
                'Vérifier l\'étanchéité trémie/vis, les manchettes souples et la stabilité thermique ; contrôler le capteur K-SFT.', refs.driftIdx, true);
        }

        // ---- D3 : justesse (SPAN) & FeedFactor
        if (hasHist) {
            const ffTol = alarmOcc(H, 52), ffTolR = alarmOccRecent(H, 52);
            const iffZero = H.calibs.filter(c => c.iffZero).length;
            const iffZeroR = H.calibs.filter(c => c.iffZero && c.ts >= debutRecent(H)).length;
            if (iffZero > 0) {
                add(iffZeroR > 0 ? 'crit' : 'warn', 'D3', `Échec de calibration FF : InitialFeedFact = 0 (${iffZero}×${iffZeroR < iffZero ? `, dont ${iffZeroR} sur les ${TH.HIST_RECENT_DAYS} derniers jours` : ''})`,
                    `${nb(iffZero, 'calibration a', 'calibrations ont')} renvoyé un FeedFactor nul${H.calibs.some(c => c.manualIff) ? ' puis une valeur forcée manuellement (HPORT1/Local)' : ''}.`,
                    'Contrôler la vis (bourrage, usure), le produit et l\'étalonnage balance avant de recalibrer ; éviter de forcer l\'IFF à la main.', null, true);
            }
            if (ffTol > 0) {
                add(ffTolR >= 3 ? 'crit' : 'warn', 'D3', `Alarme 52 FF TOLERANCE (${ffTol}×${ffTolR < ffTol ? `, dont ${ffTolR} sur les ${TH.HIST_RECENT_DAYS} derniers jours` : ''})`,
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
                const multi = (H.tarePaliers || []).length > 1;
                add('warn', 'D4', `Variation brutale de tare (${H.tareJumps.length}×, dernière ${f(j.from, 3)} → ${f(j.to, 3)} kg)`,
                    `Écart important entre deux tarages successifs${multi ? ` dans la même configuration de trémie (${j.palier || 'valeur isolée'}) ; les ${nb((H.tareChangements || []).length, 'changement', 'changements')} entre ${H.tarePaliers.map(p => p.libelle + ' ≈ ' + f(p.centre, 2) + ' kg').join(' et ')} ne sont pas comptés` : ''} : tarage réalisé trémie non vide ou intervention mécanique.`, 'Refaire la tare trémie vide et propre ; tracer l\'intervention.', null, true);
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
        const ovr = hasHist ? alarmOcc(H, 53) : 0, ovrR = hasHist ? alarmOccRecent(H, 53) : 0;
        if ((hasTrace && S.pert200 > 0) || ovr > 0) {
            const sev = (ovrR >= 3 || (hasTrace && S.runSec >= 3600 && D.pert200PerDay > 20)) ? 'crit' : 'warn';
            add(sev, 'D5', `Surcharges balance : ${nb(hasTrace ? S.pert200 : 0, 'pic')} PertValue > ${TH.PERT_PEAK} %, ${nb(ovr, 'alarme', 'alarmes', 'aucune alarme')} 53 OVERRANGE`,
                `${hasTrace ? `PertValue max ${f(S.maxPert, 0)} % (≈ ${f(D.pert200PerDay, 1)} pics / jour de marche). ` : ''}Les chocs répétés (rechargement, coups sur la trémie) fatiguent le capteur K-SFT.`,
                'Amortir le rechargement (clapet, vitesse de remplissage), interdire les appuis sur la trémie, contrôler la butée de surcharge.', refs.firstPert200Idx != null ? refs.firstPert200Idx : refs.maxPertIdx, true);
        }

        // ---- Process : dimensionnement vis
        if (hasTrace && D.avgDrv != null) {
            if (D.avgDrv < TH.DRV_MIN_AVG) add(D.avgDrv < TH.DRV_LOW_WARN ? 'warn' : 'info', 'P1', `Vis surdimensionnée (DriveCommand moyen ${f(D.avgDrv, 1)} %)`, `Commande entre ${f(S.drvMin, 1)} et ${f(S.drvMax, 1)} %, sous la plage optimale 20-80 %.`, 'Revoir le dimensionnement vis/réducteur (cible 35-60 %).', null, false);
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
        // ---- R1 : remplissages (Coperion : refill court, trémie pas trop vide, refill complet, pas trop fréquent)
        if (hasTrace) {
            const R = refillStats(S);
            if (R.nMarche >= 3 && R.durMed > TH.REFILL_DUR_WARN) {
                add(R.durMed > TH.REFILL_DUR_CRIT ? 'crit' : 'warn', 'R1', `Remplissages lents : ${f(R.durMed, 0)} s en médiane (max ${f(R.durMax, 0)} s)`,
                    `Pendant le remplissage le doseur travaille en volumétrique, moins précis. Coperion vise environ 6 à 10 s ; seuil d'alerte ${TH.REFILL_DUR_WARN} s (${nb(R.nMarche, 'remplissage')} en marche).`,
                    'Vérifier le débit de la vanne ou de l\'écluse de remplissage, le niveau du silo amont et l\'absence de voûte au-dessus du doseur.', null, false);
            }
            if (R.perH != null && R.perH > TH.REFILL_PER_H_MAX) {
                add('warn', 'R1', `Remplissages trop fréquents : ${f(R.perH, 1)} par heure de marche`,
                    `Au-delà d'environ ${TH.REFILL_PER_H_MAX} par heure, le temps passé en volumétrique devient important (${f(R.volPct, 1)} % de la marche en remplissage).`,
                    'Élargir l\'écart entre les niveaux bas et haut de remplissage, ou augmenter la trémie de pesée.', null, false);
            }
            if (R.n >= 3 && R.departMedPct != null && R.departMedPct < TH.REFILL_START_MIN_PCT) {
                add('warn', 'R1', `Trémie presque vide au départ du remplissage : ${f(R.departMedPct, 0)} % du plein observé`,
                    `Départ médian à ${f(R.departMedKg, 2)} kg pour un plein observé de ${f(R.pleinKg, 2)} kg. Coperion recommande de garder environ 20 % de produit : écoulement plus régulier, moins de risque de vider la vis.`,
                    'Remonter le niveau bas de remplissage (environ 20 % de la trémie).', null, false);
            }
            if (R.n >= 5 && R.incompletPart != null && R.incompletPart >= TH.REFILL_INCOMPLET_PART) {
                add('warn', 'R1', `Remplissages incomplets : ${R.incomplets} sur ${R.n} (${f(R.incompletPart, 0)} %)`,
                    `Ces remplissages s'arrêtent sous ${TH.REFILL_INCOMPLET_PCT} % du plein observé (${f(R.pleinKg, 2)} kg) : Coperion juge ce défaut sérieux, il multiplie les remplissages et le temps en volumétrique.`,
                    'Contrôler l\'alimentation amont (silo, vanne, écluse), la temporisation de remplissage et l\'alarme 57 REFILL EXPIRED.', null, false);
            }
            // ---- R4 : demandes de remplissage sans prise de poids
            const nSP = S.refilsSansPrise || 0;
            if (nSP >= 5 && nSP >= 0.1 * (nSP + R.n)) {
                add('warn', 'R4', `Demandes de remplissage sans prise de poids : ${nSP} (${R.n} remplissages réels)`,
                    `Le KCM lance un remplissage (REFIL) mais le poids ne monte pas de plus de ${f(TH.REFILL_PRISE_MIN_KG * 1000, 0)} g${S.refilsSansPriseMarche ? ` (${S.refilsSansPriseMarche} en marche)` : ''}. Ces demandes sont exclues des statistiques de remplissage.`,
                    'Vérifier le silo amont (vide, voûte), la commande et l\'ouverture de la vanne ou de l\'écluse ; si la balance lit un poids négatif ou faux, le KCM redemande sans cesse : contrôler la tare et le capteur (voir D4).', null, false);
            }
            // ---- R2 : retour à la consigne après remplissage
            if (R.retourMesures >= 3 && (R.retourMed > TH.RETOUR_WARN_SEC || R.retourLents / R.retourMesures >= 0.3)) {
                add('warn', 'R2', `Retour lent à la consigne après remplissage : ${R.retourMed > TH.RETOUR_MAX_SEC ? 'plus de ' + TH.RETOUR_MAX_SEC : f(R.retourMed, 0)} s en médiane`,
                    `${R.retourLents} remplissages sur ${R.retourMesures} mettent plus de ${TH.RETOUR_WARN_SEC} s à revenir à ±${TH.RETOUR_ECART_PCT} % de la consigne${R.sautMed != null ? ` ; commande moteur ${R.sautMed >= 0 ? '+' : ''}${f(R.sautMed, 1)} % à la reprise` : ''}.`,
                    'Vérifier le délai après remplissage et la correction de remplissage (Smart Refill), le filtre d\'évent et la mise en pression de la trémie.', null, false);
            }
            if (R.ecartMed != null && Math.abs(R.ecartMed) > TH.APRES_ECART_PCT && R.n >= 3) {
                add('warn', 'R2', `Débit décalé après les remplissages : ${R.ecartMed >= 0 ? '+' : ''}${f(R.ecartMed, 1)} % en médiane (5 à 60 s après)`,
                    R.ecartMed < 0 ? 'Le KCM voit moins de perte de poids que prévu après le remplissage : produit qui continue d\'entrer ou trémie en pression, le doseur accélère et surdose réellement.'
                        : 'Le KCM voit plus de perte de poids que prévu après le remplissage : dépression de la trémie (aspiration) ou tassement, le doseur ralentit et sous-dose réellement.',
                    'Contrôler l\'étanchéité de la vanne de remplissage, l\'évent et le filtre de la trémie, et le raccordement au dépoussiérage.', null, false);
            }
            // ---- R3 : fuite au remplissage (le poids continue de monter alors que la vis débite)
            if (R.monteeMesures >= 3 && R.montees / R.monteeMesures * 100 >= TH.FUITE_PART) {
                add('crit', 'R3', `Produit qui continue d'entrer après le remplissage : ${R.montees} remplissages sur ${R.monteeMesures} (jusqu'à +${f(R.monteeMax, 2)} kg)`,
                    'Dans les 30 s après la fin du remplissage, le poids monte encore alors que la vis débite : la vanne ne ferme pas bien ou du produit reste en chute. Le contrôleur accélère et surdose.',
                    'Contrôler la fermeture et l\'étanchéité de la vanne ou de l\'écluse de remplissage ; allonger le délai après remplissage si le produit met du temps à tomber.', null, false);
            }
            // ---- P5 : précision de régulation (2σ, méthode Coperion)
            const P = precisionStats(S);
            if (P.n >= TH.PREC_MIN_FENETRES && P.deuxSigmaPct > TH.PREC_2S_WARN) {
                add(P.deuxSigmaPct > TH.PREC_2S_CRIT ? 'crit' : 'warn', 'P5', `Précision de régulation : ±${f(P.deuxSigmaPct, 1)} % (2σ)`,
                    `Écart débit mesuré / consigne sur ${P.n} fenêtres de ${TH.PREC_FENETRE_SEC} s hors remplissage (seuil indicatif ±${TH.PREC_2S_WARN} % ; la fiche du doseur fait foi). Débit mesuré par le KCM, pas par pesée externe.`,
                    'Rechercher la cause dans les autres constats (perturbations, vibrations, écoulement) ; confirmer par une série de pesées (au moins 30 prélèvements de 15 à 60 s, sans remplissage).', null, false);
            }
            // ---- P6 : marge moteur
            const p95 = drvCentile(S, 0.95);
            if (p95 != null && p95 > TH.DRV_P95_WARN) {
                add(p95 > TH.DRV_P95_CRIT ? 'crit' : 'warn', 'P6', `Marge moteur faible : commande à ${p95} % ou plus 5 % du temps`,
                    'Le doseur fonctionne près de sa vitesse maximale : il ne peut plus compenser un encrassement ou une baisse de densité, le débit finit par décrocher (alarme débit bas).',
                    'Nettoyer la vis et contrôler son usure ; si la consigne est proche du débit maximal, revoir le dimensionnement (pas de vis, réducteur).', null, false);
            }
            // ---- P7 : voûte / blocage
            if (S.blocEpisodes > 0) {
                add(S.blocEpisodes >= 3 || S.blocSec > 300 ? 'crit' : 'warn', 'P7', `Voûte ou blocage : ${nb(S.blocEpisodes, 'épisode')}, ${fmtDuration(S.blocSec)} au total`,
                    `La commande dépasse ${TH.BLOC_DRV} % mais le débit reste sous ${TH.BLOC_DEBIT_PART * 100} % de la consigne et le poids ne baisse pas : le produit ne descend plus vers la vis.`,
                    'Contrôler la voûte dans la trémie (agitateur, vibreur, forme de trémie), un corps étranger dans la vis et l\'humidité du produit.', refs.blocIdx, false);
            }
            // ---- P9 : type de perturbations (grille Coperion)
            const Q = pertStats(S);
            if (Q.apresSignificatif) {
                add('warn', 'P9', `Perturbations après les remplissages : ${Q.apres} sur ${Q.apres + Q.isolees} (${f(Q.apresPart, 0)} %)`,
                    `${Q.apresAttendu != null ? `Le hasard en donnerait environ ${f(Q.apresAttendu, 0)} %. ` : ''}Elles commencent dans les ${TH.PERT_APRES_SEC} s après la fin d'un remplissage : selon Coperion, fuite au remplissage, filtre d'évent ou aspiration.`,
                    'Contrôler le filtre d\'évent, la vanne de remplissage et le raccordement au dépoussiérage.', refs.pertApresIdx, false);
            }
            if (Q.periodique) {
                add('warn', 'P9', `Perturbations périodiques : environ toutes les ${fmtDuration(Math.round(Q.periodeSec))}`,
                    `${nb(Q.isolees, 'perturbation')} à intervalles réguliers : selon Coperion, vibrations d'un équipement voisin (agitateur, crible, compresseur, convoyeur).`,
                    'Identifier l\'équipement qui fonctionne à ce rythme, désolidariser le châssis du doseur et contrôler les silent-blocs.', refs.firstPertIdx, false);
            }
        }
        // ---- P8 : évolution du feed factor d'un fichier à l'autre
        const FT = extra.evol && extra.evol.ff;
        if (FT && Math.abs(FT.ffPct) >= TH.FF_TENDANCE_PCT) {
            if (FT.ffPct < 0) {
                // À consigne égale, la commande monte toujours quand le feed factor baisse : ce couple ne départage pas encrassement et densité
                add('warn', 'P8', `Feed factor en baisse : ${f(FT.ffPct, 1)} % en ${f(FT.spanDays, 0)} jours`,
                    `Sur ${nb(FT.files, 'trace')}, le feed factor passe de ${f(FT.ffDebut, 1)} à ${f(FT.ffFin, 1)} kg/h (commande ${FT.drvPct >= 0 ? '+' : ''}${f(FT.drvPct, 1)} %) : la vis débite moins par tour. Cause : encrassement ou usure de la vis, ou produit moins dense (nouveau lot, humidité) ; les fichiers ne permettent pas de trancher.`,
                    'Rapprocher la date des changements de lot ; si le produit n\'a pas changé, nettoyer la vis et le tube de vis et contrôler son usure.', null, false);
            } else {
                add('info', 'P8', `Feed factor qui change : ${FT.ffPct >= 0 ? '+' : ''}${f(FT.ffPct, 1)} % en ${f(FT.spanDays, 0)} jours`,
                    `De ${f(FT.ffDebut, 1)} à ${f(FT.ffFin, 1)} kg/h, commande ${FT.drvPct >= 0 ? '+' : ''}${f(FT.drvPct, 1)} % : produit plus dense (nouveau lot, fournisseur) ou vis nettoyée.`,
                    'Rapprocher la date du changement des lots de matière ; refaire une calibration FF si le produit a changé.', null, false);
            }
        }
        // ---- T1 : horloge du KCM remise à l'heure en cours de trace
        if (hasTrace && S.horlogeSauts > 0) {
            add('warn', 'T1', `Horloge du KCM remise à l'heure en cours d'enregistrement (saut de ${f(S.horlogeJours, 0)} jours)`,
                `${nb(S.horlogeSauts, 'saut', 'sauts')} d'horloge dans les traces (décalage corrigé : ${f(S.horlogeDecalage || S.horlogeJours, 0)} jours) : le KCM a démarré avec une date ancienne puis a été remis à l'heure. Les lignes d'avant le saut ont été recalées juste avant la remise à l'heure (heure approchée). Les noms de fichiers créés avant la remise à l'heure portent une date fausse.`,
                'Vérifier la date et l\'heure du KCM après chaque coupure de courant, et la synchronisation de l\'heure par l\'automate ; si l\'horloge repart d\'une date ancienne à chaque démarrage, faire contrôler la pile de sauvegarde par Coperion.', null, false);
        }
        // ---- C2 : trop peu de marche pour juger
        if (nonRepresentatif(S)) add('info', 'C2', `Temps de marche ${f(S.runSec / 3600, 1)} h < ${f(TH.MIN_PROD_H, 1)} h : non représentatif`,
            `Moins de ${f(TH.MIN_PROD_H, 1)} h de marche dans les traces : les constats ci-dessous sont indicatifs, la machine reste « À analyser » et son score vaut 0.`,
            'Collecter des traces couvrant de la production.', null, false);
        // ---- C1 : périodes hors production écartées (machine arrêtée : préventif, manutention, essais de vis)
        if (hasTrace && S.horsPts > 0) {
            const det = [S.horsEssais ? nb(S.horsEssais, 'essai de vis', 'essais de vis') + ' < ' + TH.PROD_MARCHE_MIN_SEC + ' s' : '',
                S.horsPert200 ? nb(S.horsPert200, 'choc', 'chocs') + ` PertValue > ${TH.PERT_PEAK} % (max ${f(S.horsMaxPert, 0)} %)` : '',
                S.horsNwNeg ? nb(S.horsNwNeg, 'passage', 'passages') + ' en poids négatif' : '',
                S.horsRefils ? nb(S.horsRefils, 'demande', 'demandes') + ' de remplissage' : ''].filter(Boolean).join(', ');
            const tout = !(S.prodMarches > 0);
            const duree = fmtDuration(S.horsSec) + ' enregistrés' + (S.horsSpanSec > S.horsSec + 60 ? ` sur ${fmtDuration(S.horsSpanSec)}` : '');
            add('info', 'C1', tout ? 'Aucune production dans la période : rien à analyser' : `Hors production écarté : ${duree} (${nb(S.horsPeriodes, 'période', 'périodes')})`,
                (tout ? `Pas de marche de production (vis en marche au moins ${TH.PROD_MARCHE_MIN_SEC} s, ou cycles courts répétés) : ` : `En dehors des marches de production et de ${Math.round(TH.PROD_MARGE_SEC / 60)} min avant / après chacune, `)
                + `${tout ? 'les ' : ''}${duree} (${nb(S.horsPts, 'point', 'points')}) ne sont pas pris en compte : machine arrêtée, préventif, manutention autour du doseur.`
                + (det ? ` On y relève ${det} : activité autour du doseur, pas des défauts de dosage.` : '')
                + (S.stopWinsCalmesHors ? ` Seuls ${nb(S.stopWinsCalmesHors, 'arrêt calme', 'arrêts calmes')} (balance stable, PertValue ≤ ${TH.PERT_CALME} %) ${S.stopWinsCalmesHors > 1 ? 'sont gardés' : 'est gardé'} pour le bruit à l'arrêt (D2).` : ''),
                tout ? 'Récupérer une trace couvrant une période de production.' : 'Rien à faire : information sur ce qui a été écarté.', null, false);
        }
        if (hasHist && H.alarmsHors && Object.keys(H.alarmsHors).length) {
            const L = Object.entries(H.alarmsHors).map(([c, n]) => `${n}× ${c} ${ALARM_NAMES[c] || ''}`.trim()).join(', ');
            add('info', 'C1', `Alarmes balance hors production écartées : ${L}`,
                `Ces alarmes sont apparues et retombées pendant un arrêt connu (entre un StoppedBy et le StartedBy suivant du History), à plus de ${Math.round(TH.PROD_MARGE_SEC / 60)} min de toute marche : chocs, manutention, vidange ou calibration. Elles ne comptent pas dans les constats ni dans la priorité.`,
                'Rien à faire, sauf si elles se répètent à chaque intervention (vérifier qu\'on ne s\'appuie pas sur la trémie).', null, false);
        }
        if (extra.evol && extra.evol.isoles > 0) {
            add('info', 'T1', `${nb(extra.evol.isoles, 'trace très ancienne écartée', 'traces très anciennes écartées')} des tendances`,
                `Trace(s) finissant le ${fmtTsUtc(extra.evol.isolesFin).slice(0, 10)}, plus de ${TH.HORLOGE_SAUT_JOURS} jours avant les autres : ${extra.evol.isolesHorloge ? 'le KCM a déjà été remis à l\'heure en cours d\'enregistrement, la date est probablement fausse' : 'long arrêt, ou date fausse (KCM démarré à une date ancienne)'}. Comptées dans les totaux, pas dans les évolutions (bruit, dérive, feed factor).`,
                'Vérifier la date réelle de ces fichiers ; les supprimer du dossier Drive s\'ils sont anciens et sans intérêt.', null, false);
        }
        if (hasHist) {
            const stopIn = Object.entries(H.stoppedBy).filter(([k]) => /^5\b|stop input/i.test(k)).reduce((a, [, v]) => a + v, 0);
            const zeroSp = Object.entries(H.stoppedBy).filter(([k]) => /^7\b|zero sp/i.test(k)).reduce((a, [, v]) => a + v, 0);
            if (zeroSp > 0) add('warn', 'P2', `Consigne tombée à 0 en marche (StoppedBy 7 Zero SP : ${zeroSp}×)`, 'Le doseur s\'arrête car la consigne reçue passe à 0 kg/h.', 'Vérifier la consigne envoyée par l\'automate (DIO/HPORT1).', null, false);
            if (stopIn >= 5) add('warn', 'P2', `Arrêts automate amont fréquents (StoppedBy 5 Stop Input : ${stopIn}×)`, 'Nombreux arrêts commandés par l\'entrée Stop (DIO).', 'Analyser la séquence de ligne amont.', null, false);
            const mdu = alarmOcc(H, 16), mduR = alarmOccRecent(H, 16);
            const a16 = H.alarms[16];
            if (mdu > 0) add(mduR > 0 ? 'crit' : 'warn', 'H16', `Défaut codeur variateur : alarme 16 MDU NO ENCODER (${mdu}×${mduR < mdu ? `, dont ${mduR} sur les ${TH.HIST_RECENT_DAYS} derniers jours ; dernière le ${dateCourte(a16 && a16.last)}` : ''})`, 'Perte du retour codeur moteur (StoppedBy 20 MDU Alarm).' + (mduR ? '' : ' Aucune occurrence récente : antécédent à garder en tête, pas une panne en cours.'), 'Contrôler câble/connecteur codeur, moteur et variateur MDU.', null, false);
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

        // Les notes C1 (ce qui a été écarté) n'empêchent pas le verdict ; une trace sans production n'a rien de « conforme »
        const rienAnalyse = hasTrace && S.prodMarches === 0 && !hasHist;
        if (!rienAnalyse && !F.some(x => x.sev !== 'ok' && x.det !== 'C1')) {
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
        const poids = (c) => H ? alarmOccRecent(H, c) + 0.1 * (alarmOcc(H, c) - alarmOccRecent(H, c)) : 0; // anciennes : 10 %
        br.overrange = 2 * poids(53);
        br.underrange = 1.5 * poids(54);
        br.ffTol = 2 * poids(52);
        if (nonRepresentatif(S)) return { score: 0, breakdown: { nonRepresentatif: 0 } };
        const score = Object.values(br).reduce((a, b) => a + b, 0);
        return { score: Math.round(score * 10) / 10, breakdown: br };
    }

    /** Traces présentes mais moins de MIN_PROD_H heures de marche : indicateurs non représentatifs. */
    function nonRepresentatif(S) { return !!(S && S.pts > 0 && S.runSec > 0 && S.runSec < TH.MIN_PROD_H * 3600); } // sans aucune marche : C1 suffit
    function healthOf(findings, S, H) {
        if (nonRepresentatif(S)) return 'none';
        if ((findings || []).some(f => f.sev === 'crit')) return 'crit';
        if ((findings || []).some(f => f.sev === 'warn')) return 'warn';
        // Traces sans aucune production et pas de History : rien n'a été analysé, ce n'est pas « conforme »
        if (S && S.pts > 0 && S.prodMarches === 0 && !(H && H.n > 0)) return 'none';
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

    /**
     * Horodatages pour les perturbations croisées, avec les périodes de marche où chaque liste est complète.
     * Même règle de date pour toutes les machines : les CROISE_HEURES dernières heures de données (jamais un nombre
     * d'événements propre à chaque machine, qui donnerait des fenêtres sans recouvrement).
     */
    function listesCroisees(kept, S) {
        if (!S) return { refillTs: '', pertTs: '', refillSpans: [], pertSpans: [] };
        const ok = (kept || []).filter(s => Number.isFinite(s.tStart) && Number.isFinite(s.tEnd));
        const couper = (I, t0) => I.map(x => [Math.max(x[0], t0), x[1]]).filter(x => x[1] > x[0]);
        const R = new Set(), P = new Set(), sR = [], sP = [];
        for (const s of ok) {
            // Temps de marche de la trace (anciennes synthèses sans le champ : toute la durée du fichier)
            const marche = Array.isArray(s.marcheSpans) ? s.marcheSpans : [[s.tStart, s.tEnd]];
            if (s.crRefillTs != null) {
                decTs(s.crRefillTs).forEach(t => R.add(t));
                sR.push(...(s.crRefillT0 != null ? couper(marche, s.crRefillT0) : marche));
            } else if (Array.isArray(s.refills) && !s.refills.some(r => r.length > 9)) { // ancienne liste complète
                s.refills.filter(r => r[4] === 1).forEach(r => R.add(r[0])); sR.push(...marche);
            }
            if (s.crPertTs != null) {
                decTs(s.crPertTs).forEach(t => P.add(t));
                sP.push(...(s.crPertT0 != null ? couper(marche, s.crPertT0) : marche));
            } else if (Array.isArray(s.pertList) && !s.pertList.some(q => q.length > 2)) {
                s.pertList.filter(q => q[1] === 0 || q[1] === 2).forEach(q => P.add(q[0])); sP.push(...marche);
            }
        }
        let refillSpans = unionIntervalles(sR), pertSpans = unionIntervalles(sP);
        const fin = Math.max(...ok.map(s => s.tEnd), -Infinity);
        const tCr = fin - TH.CROISE_HEURES * 3600000;
        refillSpans = couper(refillSpans, tCr); pertSpans = couper(pertSpans, tCr);
        let refillTs = [...R].filter(t => t >= tCr).sort((a, b) => a - b), pertTs = [...P].filter(t => t >= tCr).sort((a, b) => a - b);
        if (refillTs.length > TH.PERT_LISTE_MAX) { refillTs = refillTs.slice(-TH.PERT_LISTE_MAX); refillSpans = couper(refillSpans, refillTs[0]); }
        if (pertTs.length > TH.PERT_LISTE_MAX) { pertTs = pertTs.slice(-TH.PERT_LISTE_MAX); pertSpans = couper(pertSpans, pertTs[0]); }
        const rd = (I) => I.slice(-300).map(x => [Math.round(x[0]), Math.round(x[1])]);
        return { refillTs: encTs(refillTs), pertTs: encTs(pertTs), refillSpans: rd(refillSpans), pertSpans: rd(pertSpans) };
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
        const crois = listesCroisees(dd.kept, S);
        const pr = priorityScore(S, H, findings);
        const lastCalib = H && H.calibs.length ? H.calibs[H.calibs.length - 1] : null;
        return {
            v: ANALYSIS_VERSION, tube: tubeId, health: (S || (H && H.n)) ? healthOf(findings, S, H) : 'none',
            score: pr.score, scoreBreakdown: pr.breakdown,
            sn: S ? S.sn : '-', sw: S ? S.sw : (H && H.boots ? '' : '-'), dev: S ? S.dev : '-',
            traceFiles: S ? S.files : 0, pts: S ? S.pts : 0, dupTraces: dd.dropped, overlapSec: dd.overlapSec,
            tStart: S ? S.tStart : (H ? H.tStart : NaN), tEnd: S ? S.tEnd : (H ? H.tEnd : NaN),
            runH: S ? S.runSec / 3600 : 0,
            gravPct: D.gravPct, depErrPct: D.depErrPct, r2Min: D.r2Min, avgDrv: D.avgDrv, ffMean: D.ffMean,
            noiseMaxG: D.noiseMaxG, driftMaxGmin: D.driftMaxGmin,
            stops: S ? S.stops : 0, microStops: S ? S.microStops : 0, pertEdges: S ? S.pertEdges : 0, pert200: S ? S.pert200 : 0, maxPert: S ? S.maxPert : 0,
            ffDropMaxPct: S ? S.ffDropMaxPct : 0, ffDropCount: S ? S.ffDropCount || 0 : 0, refils: S ? S.refils || 0 : 0,
            segCount: S ? S.segCount || 0 : 0, stopWinCount: S ? S.stopWinCount || 0 : 0, nwNegEpisodes: S ? S.nwNegEpisodes || 0 : 0,
            drvMin: S && S.drvCnt && Number.isFinite(S.drvMin) ? S.drvMin : null, drvMax: S && S.drvCnt && Number.isFinite(S.drvMax) ? S.drvMax : null,
            spMax: S && Number.isFinite(S.spMax) ? S.spMax : null, spMin: S && Number.isFinite(S.spMin) ? S.spMin : null,
            hist: H ? {
                n: H.n, a53: alarmOcc(H, 53), a54: alarmOcc(H, 54), a52: alarmOcc(H, 52), a61: alarmOcc(H, 61), a16: alarmOcc(H, 16), a49: H.powerCuts,
                calibs: H.calibs.length, calibFails: H.calibs.filter(c => !c.ok).length,
                calibCorrLast: H.calibCorrLast, iffLast: H.iffLast, tareLast: H.tareLast, tareDriftKg30d: H.tareDriftKg30d,
                tareJumps: (H.tareJumps || []).length, boots: H.boots,
                tarePaliers: (H.tarePaliers || []).map(p => ({ libelle: p.libelle, centre: p.centre, n: p.n })), tareChangements: (H.tareChangements || []).length, tarePalierLast: H.tarePalierLast || null,
                lastCalibTs: lastCalib ? lastCalib.ts : null
            } : null,
            zero: X.zero.list.length ? { n: X.zero.list.length, nValid: X.zero.valid.length, last: X.zero.last ? X.zero.last.residuKg : null,
                lastTs: X.zero.last ? X.zero.last.ts : null, jumps: X.zero.jumps.length, trendKg30d: X.zero.trendKg30d } : null,
            evol: { spanDays: X.evol.spanDays, files: X.evol.files.length,
                sigmaDebut: X.evol.sigma ? X.evol.sigma.debut : null, sigmaFin: X.evol.sigma ? X.evol.sigma.fin : null,
                deriveDebut: X.evol.derive ? X.evol.derive.debut : null, deriveFin: X.evol.derive ? X.evol.derive.fin : null },
            catchTest: X.catches ? { n: X.catches.n, errPct: X.catches.last.errPct, date: X.catches.last.date || '', verdict: X.catches.verdict } : null,
            refill: S ? (() => { const R = refillStats(S); return { n: R.n, perH: R.perH, volPct: R.volPct, durMed: R.durMed, departMedPct: R.departMedPct, departMedKg: R.departMedKg, pleinKg: R.pleinKg, incompletPart: R.incompletPart, retourMed: R.retourMed, montees: R.montees }; })() : null,
            prec2s: S ? precisionStats(S).deuxSigmaPct : null, drvP95: S ? drvCentile(S, 0.95) : null, blocEpisodes: S ? S.blocEpisodes : 0,
            ffTendance: X.evol.ff ? { pct: X.evol.ff.ffPct, drvPct: X.evol.ff.drvPct, jours: X.evol.ff.spanDays } : null,
            // Pour les perturbations croisées entre doseurs (débuts de remplissage, perturbations hors arrivée du produit)
            refillTs: crois.refillTs, pertTs: crois.pertTs, refillSpans: crois.refillSpans, pertSpans: crois.pertSpans,
            plan: actionPlan(findings).map(a => ({ action: a.action, sev: a.sev, dets: a.dets })),
            findings: findings.map(x => ({ sev: x.sev, det: x.det, title: x.title, metro: x.metro }))
        };
    }

    /**
     * Comparaison de deux K-Tron (synthèses machine + configuration KGR) : une ligne par grandeur, écart et alerte
     * quand l'écart dépasse le seuil propre à la grandeur (abs : en unité, rel : en % de la plus grande des deux valeurs).
     */
    const COMPARAISON = [
        ['Santé', 'Score de priorité', t => t.score, { abs: 10 }, 0],
        ['Dosage', 'Temps de marche (h)', t => t.runH, null, 1],
        ['Dosage', 'Gravimétrique (% de la marche)', t => t.gravPct, { abs: 5 }, 1],
        ['Dosage', 'Bilan masse (%)', t => t.depErrPct, { abs: 1 }, 2],
        ['Dosage', 'Précision 2σ (%)', t => t.prec2s, { abs: 1 }, 2],
        ['Dosage', 'DriveCommand moyen (%)', t => t.avgDrv, { abs: 10 }, 1],
        ['Dosage', 'DriveCommand P95 (%)', t => t.drvP95, { abs: 10 }, 1],
        ['Dosage', 'AveFeedFactor moyen (kg/h)', t => t.ffMean, { rel: 5 }, 1],
        ['Dosage', 'Micro-arrêts', t => t.microStops, { abs: 5 }, 0],
        ['Dosage', 'Chute FF max au redémarrage (%)', t => t.ffDropMaxPct, { abs: 3 }, 1],
        ['Balance', 'R² min (frottement)', t => t.r2Min, { abs: 0.01 }, 4],
        ['Balance', 'Bruit à l\'arrêt σ max (g)', t => t.noiseMaxG, { abs: 3 }, 1],
        ['Balance', 'Dérive à l\'arrêt max (g/min)', t => t.driftMaxGmin, { abs: 10 }, 1],
        ['Balance', 'Pics PertValue > 200 %', t => t.pert200, { abs: 5 }, 0],
        ['Balance', 'Résidu après vidange (kg)', t => t.zero && t.zero.last, { abs: 0.2 }, 3],
        ['Remplissages', 'Remplissages par heure', t => t.refill && t.refill.perH, { rel: 30 }, 1],
        ['Remplissages', 'Durée médiane (s)', t => t.refill && t.refill.durMed, { rel: 30 }, 0],
        ['Remplissages', 'Départ médian (% du plein)', t => t.refill && t.refill.departMedPct, { abs: 10 }, 0],
        ['History', 'InitialFeedFact (kg/h)', t => t.hist && t.hist.iffLast, { rel: 5 }, 1],
        ['History', 'Tare (kg)', t => t.hist && t.hist.tareLast, { abs: 0.3 }, 3],
        ['History', 'CalibCorrLimit dernière calibration (%)', t => t.hist && t.hist.calibCorrLast, { abs: 2 }, 1],
        ['History', 'Alarmes 53 OVERRANGE', t => t.hist && t.hist.a53, { abs: 3 }, 0],
        ['History', 'Alarmes 54 UNDERRANGE', t => t.hist && t.hist.a54, { abs: 3 }, 0],
        ['History', 'Alarmes 52 FF TOLERANCE', t => t.hist && t.hist.a52, { abs: 3 }, 0],
        ['History', 'Coupures secteur en marche (49)', t => t.hist && t.hist.a49, { abs: 2 }, 0],
        ['CatchTest', 'Dernier CatchTest (%)', t => t.catchTest && t.catchTest.errPct, { abs: 0.5 }, 2]
    ];
    function compareTubes(A, B) {
        const ta = (A && A.tube) || {}, tb = (B && B.tube) || {};
        const val = (f, t) => { try { const v = f(t); return Number.isFinite(v) ? v : null; } catch (e) { return null; } };
        const lignes = COMPARAISON.map(([groupe, libelle, f, seuil, dec]) => {
            const a = val(f, ta), b = val(f, tb);
            const ecart = a != null && b != null ? b - a : null;
            let alerte = false;
            if (ecart != null && seuil) {
                if (seuil.abs != null) alerte = Math.abs(ecart) > seuil.abs;
                else if (seuil.rel != null) { const ref = Math.max(Math.abs(a), Math.abs(b)); alerte = ref > 0 && Math.abs(ecart) / ref * 100 > seuil.rel; }
            }
            return { groupe, libelle, a, b, ecart, dec, alerte, seuil: seuil ? (seuil.abs != null ? '± ' + seuil.abs : '± ' + seuil.rel + ' %') : '' };
        });
        const sev = { crit: 0, warn: 1, ok: 2, none: 3 };
        lignes.unshift({ groupe: 'Santé', libelle: 'État', a: ta.health || 'none', b: tb.health || 'none', texte: true, alerte: (ta.health || 'none') !== (tb.health || 'none') && sev[ta.health] < 2 !== sev[tb.health] < 2 });
        // Constats présents d'un côté seulement (par détecteur)
        const dets = (t) => new Set((t.findings || []).filter(f => f.sev === 'crit' || f.sev === 'warn').map(f => f.det));
        const da = dets(ta), db = dets(tb);
        const seulA = [...da].filter(d => !db.has(d)), seulB = [...db].filter(d => !da.has(d));
        const kgr = compareKgr(A && A.kgr, B && B.kgr);
        const reglages = compareReglages(A && A.reglages, B && B.reglages);
        return { lignes, ecarts: lignes.filter(l => l.alerte).length, seulA, seulB, kgr, kgrA: !!(A && A.kgr), kgrB: !!(B && B.kgr),
            reglages, reglagesA: !!(A && A.reglages), reglagesB: !!(B && B.reglages) };
    }

    /**
     * Contrôles KGR à l'échelle du parc : adresse IP Modbus/TCP utilisée par plusieurs machines,
     * table de registres différente de celle de la majorité. cfgs = { E01: parsedKgr, ... }.
     */
    function fleetKgrChecks(cfgs) {
        const ids = Object.keys(cfgs || {}).filter(id => cfgs[id] && cfgs[id].registres);
        const parIp = {};
        ids.forEach(id => { const ip = cfgs[id].mbtcp && cfgs[id].mbtcp.ip; if (ip && ip !== '0.0.0.0') (parIp[ip] = parIp[ip] || []).push(id); });
        const ipDoublons = Object.keys(parIp).filter(ip => parIp[ip].length > 1).map(ip => ({ ip, machines: parIp[ip].sort() }));
        const sig = (k) => k.registres.map(r => r.zone + r.adr + ':' + r.nom).join('|');
        const compte = {};
        ids.forEach(id => { const g = sig(cfgs[id]); compte[g] = (compte[g] || 0) + 1; });
        const maj = Object.keys(compte).sort((a, b) => compte[b] - compte[a])[0];
        const atypiques = ids.length >= 3 && compte[maj] > ids.length / 2 ? ids.filter(id => sig(cfgs[id]) !== maj).sort() : [];
        return { n: ids.length, ipDoublons, atypiques };
    }

    // ------------------------------------------------------------------
    // Rapport d'audit d'une machine : modèle neutre (sections, paragraphes, tableaux, listes),
    // rendu ensuite en HTML (impression / PDF), Google Doc ou Google Sheet par le même contenu.
    // ------------------------------------------------------------------
    const ETAT_RAPPORT = { crit: 'Critique', warn: 'À surveiller', ok: 'Conforme', none: 'Non analysée' };
    const PRIO_RAPPORT = { crit: 'Prioritaire', warn: 'À surveiller', info: 'Information', ok: 'Conforme' };
    function nombreFr(v, d) {
        if (v == null || !Number.isFinite(v)) return '-';
        const neg = v < 0, f = Math.abs(v).toFixed(d || 0).split('.');
        return (neg ? '-' : '') + f[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f[1] ? ',' + f[1] : '');
    }
    /**
     * @param t   synthèse machine (summarizeTube)
     * @param ctx { parc: [synthèses], kgr: parseKgr|null, kgrParc: fleetKgrChecks|null, fichiers: {traces:[], histories:[]},
     *              catchTests: [{date, refKg, kcmKg, errPct, ...}], auteur, genereLe (ms), lienKcm }
     */
    function rapportAudit(t, ctx) {
        ctx = ctx || {};
        t = t || { tube: ctx.tube || '?', health: 'none', findings: [], plan: [] };
        const id = t.tube, z = zoneOf(id);
        const date = new Date(Number.isFinite(ctx.genereLe) ? ctx.genereLe : Date.now());
        const jour = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
        const heure = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
        const sections = [];
        const H = t.hist, R = t.refill;
        const periode = Number.isFinite(t.tStart) && Number.isFinite(t.tEnd) ? `${fmtTs(t.tStart).slice(0, 16)} au ${fmtTs(t.tEnd).slice(0, 16)}` : '-';
        const findings = (t.findings || []).filter(f => f.sev !== 'ok');
        const nCrit = findings.filter(f => f.sev === 'crit').length, nWarn = findings.filter(f => f.sev === 'warn').length;

        // 1. Synthèse
        const verdict = t.health === 'none' ? 'Aucune donnée analysée pour cette machine : importez ou collectez ses fichiers Trace et History, puis lancez l\'analyse.'
            : t.health === 'ok' ? 'Aucun défaut significatif détecté sur la période analysée.'
            : `${nb(nCrit, 'constat prioritaire', 'constats prioritaires', 'aucun constat prioritaire')} et ${nb(nWarn, 'point à surveiller', 'points à surveiller', 'aucun point à surveiller')}. Le plan d'action ci-dessous les classe par priorité.`;
        sections.push({ titre: 'Synthèse', blocs: [
            { t: 'etat', code: t.health || 'none', libelle: ETAT_RAPPORT[t.health] || ETAT_RAPPORT.none, texte: verdict },
            { t: 'kv', lignes: [
                ['Machine', `${id} (zone ${z || '-'})`],
                ['N° de série KCM', t.sn && t.sn !== '-' ? t.sn : 'inconnu'],
                ['Logiciel / appareil', [t.sw, t.dev].filter(x => x && x !== '-').join(' / ') || '-'],
                ...(ctx.horloge && ctx.horloge.texte ? [['Horloge du KCM', ctx.horloge.texte + (Number.isFinite(ctx.horloge.ts) ? ` (mesure du ${fmtTs(ctx.horloge.ts - new Date(ctx.horloge.ts).getTimezoneOffset() * 60000).slice(0, 16)})` : '')]] : []),
                ['Période analysée', periode],
                ['Temps de marche', `${nombreFr(t.runH, 1)} h`],
                ['Score de priorité', `${nombreFr(t.score, 0)} / 100 (plus il est élevé, plus l'intervention est urgente)`],
                ['Fichiers analysés', `${nb(t.traceFiles || 0, 'trace')} (${nombreFr(t.pts || 0, 0)} points), ${nb(H ? (ctx.fichiers && ctx.fichiers.histories ? ctx.fichiers.histories.length : 1) : 0, 'History', 'History')}`]
            ] }
        ] });

        // 2. Constats
        sections.push({ titre: 'Constats', blocs: findings.length
            ? [{ t: 'table', entetes: ['Priorité', 'Code', 'Constat'], tons: findings.map(f => f.sev), lignes: findings.map(f => [PRIO_RAPPORT[f.sev] || f.sev, f.det, f.title + (f.metro ? ' (métrologie)' : '')]) }]
            : [{ t: 'p', texte: t.health === 'none' ? 'Pas de constat : machine non analysée.' : 'Aucun constat : fonctionnement conforme sur la période analysée.' }] });

        // 3. Plan d'action
        const plan = t.plan || [];
        sections.push({ titre: 'Plan d\'action', blocs: plan.length
            ? [{ t: 'liste', ordonnee: true, items: plan.map(a => `${PRIO_RAPPORT[a.sev] || a.sev} : ${a.action} (${(a.dets || []).join(', ')})`) }]
            : [{ t: 'p', texte: 'Aucune action requise.' }] });

        // 3 bis. Fiche de vie (chronologie de l'équipement)
        const vie = (ctx.vie || []).filter(v => Number.isFinite(v.ts)).sort((a, b) => b.ts - a.ts);
        sections.push({ titre: 'Fiche de vie', blocs: vie.length
            ? [{ t: 'p', texte: `${nb(vie.length, 'événement')} du ${fmtTs(vie[vie.length - 1].ts).slice(0, 10)} au ${fmtTs(vie[0].ts).slice(0, 10)}${vie.length > 150 ? ' (150 plus récents affichés)' : ''}.` },
               { t: 'table', entetes: ['Date', 'Type', 'Détail'], tons: vie.slice(0, 150).map(v => v.ton || ''), lignes: vie.slice(0, 150).map(v => [fmtTs(v.ts).slice(0, 16), v.type, v.texte]) }]
            : [{ t: 'p', texte: 'Pas d\'historique disponible (fichiers History non chargés).' }] });

        // 4. Indicateurs, comparés à la médiane du parc
        const parc = (ctx.parc || []).filter(x => x && x.tube !== id && x.health !== 'none');
        const val = (f, x) => { try { const v = f(x); return Number.isFinite(v) ? v : null; } catch (e) { return null; } };
        const lignes = [], tons = [];
        COMPARAISON.forEach(([groupe, libelle, f, seuil, dec]) => {
            const v = val(f, t);
            const autres = parc.map(x => val(f, x)).filter(x => x != null);
            const med = autres.length >= 3 ? median(autres) : null;
            if (v == null && med == null) return;
            let alerte = false;
            if (v != null && med != null && seuil) {
                const e = v - med;
                if (seuil.abs != null) alerte = Math.abs(e) > seuil.abs;
                else { const ref = Math.max(Math.abs(v), Math.abs(med)); alerte = ref > 0 && Math.abs(e) / ref * 100 > seuil.rel; }
            }
            lignes.push([groupe, libelle, nombreFr(v, dec), med == null ? '-' : nombreFr(med, dec), alerte ? 'Écart au parc' : '']);
            tons.push(alerte ? 'warn' : '');
        });
        sections.push({ titre: 'Indicateurs', blocs: lignes.length
            ? [{ t: 'p', texte: parc.length >= 3 ? `Médiane calculée sur ${nb(parc.length, 'autre machine analysée', 'autres machines analysées')} du parc. « Écart au parc » : différence supérieure au seuil de comparaison.` : 'Moins de trois autres machines analysées : pas de médiane du parc.' },
               { t: 'table', entetes: ['Rubrique', 'Indicateur', id, 'Médiane parc', 'Remarque'], lignes, tons }]
            : [{ t: 'p', texte: 'Aucun indicateur disponible.' }] });

        // 5. Balance, remplissages, History
        const det = [];
        if (R) det.push(['Remplissages', `${nombreFr(R.n, 0)} sur la période, ${nombreFr(R.perH, 1)} par heure, durée médiane ${nombreFr(R.durMed, 0)} s, départ médian ${nombreFr(R.departMedPct, 0)} % du plein`]);
        if (t.zero) det.push(['Résidu après vidange', `${nombreFr(t.zero.last, 3)} kg (${nb(t.zero.n, 'vidange')}, ${nb(t.zero.jumps, 'saut')})`]);
        if (t.evol && t.evol.files > 1) det.push(['Évolution entre fichiers', `σ à l'arrêt ${nombreFr(t.evol.sigmaDebut, 1)} → ${nombreFr(t.evol.sigmaFin, 1)} g sur ${nombreFr(t.evol.spanDays, 0)} j`]);
        if (t.ffTendance) det.push(['Tendance FeedFactor', `${nombreFr(t.ffTendance.pct, 1)} % sur ${nombreFr(t.ffTendance.jours, 0)} j (DriveCommand ${nombreFr(t.ffTendance.drvPct, 1)} %)`]);
        if (H) {
            det.push(['Calibrations (History)', `${nb(H.calibs, 'calibration')}${H.calibFails ? `, dont ${nb(H.calibFails, 'échec')}` : ''}${H.lastCalibTs ? `, dernière le ${fmtTs(H.lastCalibTs).slice(0, 10)}` : ''}`]);
            if ((H.tarePaliers || []).length > 1) det.push(['Configurations de trémie', `${H.tarePaliers.map(p => `${p.libelle} ≈ ${nombreFr(p.centre, 2)} kg (${nb(p.n, 'tarage')})`).join(', ')} ; ${nb(H.tareChangements || 0, 'changement')} de trémie, dernière : ${H.tarePalierLast || '-'}`]);
            det.push(['Tare', `${nombreFr(H.tareLast, 3)} kg${Number.isFinite(H.tareDriftKg30d) ? `, dérive ${nombreFr(H.tareDriftKg30d, 3)} kg / 30 j` : ''}${H.tareJumps ? `, ${nb(H.tareJumps, 'saut')}` : ''}`]);
            det.push(['Alarmes', `53 OVERRANGE : ${H.a53 || 0}, 54 UNDERRANGE : ${H.a54 || 0}, 52 FF TOLERANCE : ${H.a52 || 0}, 61 : ${H.a61 || 0}, 16 : ${H.a16 || 0}`]);
            det.push(['Coupures et redémarrages', `${nb(H.a49 || 0, 'coupure secteur', 'coupures secteur', 'aucune coupure secteur')}, ${nb(H.boots || 0, 'démarrage')}`]);
        }
        if (det.length) sections.push({ titre: 'Balance, remplissages et History', blocs: [{ t: 'kv', lignes: det }] });

        // 6. CatchTests
        const cts = (ctx.catchTests || []).slice(-10).reverse();
        sections.push({ titre: 'CatchTests (pesée de contrôle)', blocs: cts.length
            ? [{ t: 'table', entetes: ['Date', 'Masse pesée (kg)', 'Totalisateur KCM (kg)', 'Erreur (%)', 'Verdict'], tons: cts.map(c => { const r = catchTest(c.refKg, c.kcmKg); return r ? r.verdict : ''; }),
                lignes: cts.map(c => { const r = catchTest(c.refKg, c.kcmKg); return [String(c.date || '-').slice(0, 16), nombreFr(c.refKg, 3), nombreFr(c.kcmKg, 3), r ? nombreFr(r.errPct, 2) : '-', r ? ({ ok: 'Conforme', warn: 'À surveiller', crit: 'Hors tolérance' })[r.verdict] : '-']; }) }]
            : [{ t: 'p', texte: 'Aucun CatchTest enregistré pour cette machine.' }] });

        // 7. Configuration Modbus
        const K = ctx.kgr;
        if (K) {
            const kp = ctx.kgrParc || { ipDoublons: [], atypiques: [] };
            const dbl = (kp.ipDoublons || []).filter(d => d.machines.includes(id));
            const rem = dbl.map(d => `Adresse IP ${d.ip} aussi déclarée sur ${d.machines.filter(m => m !== id).join(', ')}.`)
                .concat((kp.atypiques || []).includes(id) ? ['Table de registres différente de celle de la majorité du parc.'] : []);
            sections.push({ titre: 'Configuration Modbus (KGR_BuiltIn)', blocs: [
                { t: 'kv', lignes: [
                    ['Adresse IP / masque / passerelle', K.mbtcp ? `${K.mbtcp.ip} / ${K.mbtcp.masque} / ${K.mbtcp.passerelle}` : '-'],
                    ['Liaison série (PLC_CHAN)', K.serie || '-'],
                    ['N° de nœud / REGMAX', `${K.noeud == null ? '-' : K.noeud} / ${K.regmax == null ? '-' : K.regmax}`],
                    ['Registres déclarés', nombreFr(K.registres.length, 0)]
                ] },
                rem.length ? { t: 'etat', code: 'warn', libelle: 'À vérifier', texte: rem.join(' ') } : { t: 'p', texte: 'Pas d\'incohérence avec le reste du parc.' }
            ] });
        } else sections.push({ titre: 'Configuration Modbus (KGR_BuiltIn)', blocs: [{ t: 'p', texte: 'Fichier KGR_BuiltIn non disponible : il est récupéré à chaque collecte depuis le KCM.' }] });

        // 7 ter. Écart à la médiane du parc (comparaison entre machines du site, sans seuil absolu)
        const EP = ecartsParc(ctx.parc || []);
        if (EP.indicateurs.length) {
            const mine = EP.parMachine[id] || [];
            sections.push({ titre: 'Comparaison au parc', blocs: [
                mine.length ? { t: 'etat', code: 'warn', libelle: 'Atypique', texte: `${nb(mine.length, 'indicateur', 'indicateurs')} nettement moins bon${mine.length > 1 ? 's' : ''} que le reste du parc (au-delà de ${nombreFr(TH.PARC_Z, 1)} écarts robustes de la médiane).` }
                    : { t: 'p', texte: `Aucun indicateur nettement à l'écart du reste du parc (${nb(EP.indicateurs[0].n, 'machine analysée', 'machines analysées')}).` },
                { t: 'table', entetes: ['Indicateur', id, 'Médiane du parc', 'Écart'], tons: EP.indicateurs.map(i => mine.some(m => m.libelle === i.libelle) ? 'warn' : 'none'),
                    lignes: EP.indicateurs.map(i => { const m = mine.find(x => x.libelle === i.libelle); let v = null; try { v = INDICATEURS_PARC.find(x => x[0] === i.libelle)[1](t); } catch (e) { v = null; }
                        return [i.libelle + (i.unite ? ` (${i.unite})` : ''), nombreFr(v, i.dec), nombreFr(i.mediane, i.dec), m ? `${m.z > 0 ? '+' : ''}${nombreFr(m.z, 1)} écarts` : '-']; }) }
            ] });
        }

        // 7 bis. Réglages du doseur (LWF_Settings.json)
        const RG = ctx.reglages;
        if (RG) {
            const ctl = controlesReglages(RG, t);
            const rp = ctx.reglagesParc || { ipDoublons: [], nomDoublons: [] };
            const remP = (rp.ipDoublons || []).filter(d => d.machines.includes(id)).map(d => `Adresse IP ${d.valeur} aussi réglée sur ${d.machines.filter(m => m !== id).join(', ')}.`)
                .concat((rp.nomDoublons || []).filter(d => d.machines.includes(id)).map(d => `Nom de doseur « ${d.valeur} » aussi utilisé sur ${d.machines.filter(m => m !== id).join(', ')}.`));
            const blocsR = [{ t: 'table', entetes: ['Groupe', 'Réglage', 'Valeur'], lignes: reglagesPrincipaux(RG).flatMap(g => g.lignes.map(l => [g.groupe, l[0], l[1]])) }];
            const pistes = ctl.filter(c => c.sev !== 'ok');
            if (pistes.length || remP.length) blocsR.push({ t: 'table', entetes: ['Contrôle', 'Constat', 'À faire'], tons: pistes.map(c => c.sev === 'warn' ? 'warn' : 'none').concat(remP.map(() => 'warn')),
                lignes: pistes.map(c => [c.sev === 'warn' ? 'À vérifier' : 'Information', c.titre, c.detail]).concat(remP.map(r => ['À vérifier', r, 'Corriger le réglage réseau ou le nom du doseur.'])) });
            else blocsR.push({ t: 'p', texte: 'Réglages cohérents avec les données observées.' });
            const chg = (ctx.reglagesChg || []).slice(0, 10);
            if (chg.length) blocsR.push({ t: 'table', entetes: ['Date', 'Modifications', 'Principales'], lignes: chg.map(c => [fmtTs(c.ts - new Date(c.ts).getTimezoneOffset() * 60000).slice(0, 16), nombreFr(c.n, 0), (c.libelles || []).join(', ')]) });
            sections.push({ titre: 'Réglages du doseur (LWF_Settings)', blocs: blocsR });
        }

        // 8. Fichiers et méthode
        const F = ctx.fichiers || {};
        const fl = [];
        if ((F.traces || []).length) fl.push(`Traces : ${F.traces.slice(0, 30).join(', ')}${F.traces.length > 30 ? ` (+${F.traces.length - 30})` : ''}`);
        if ((F.histories || []).length) fl.push(`History : ${F.histories.slice(0, 30).join(', ')}${F.histories.length > 30 ? ` (+${F.histories.length - 30})` : ''}`);
        if (t.dupTraces) fl.push(`${nb(t.dupTraces, 'trace en double ignorée', 'traces en double ignorées')}.`);
        sections.push({ titre: 'Fichiers et méthode', blocs: [
            fl.length ? { t: 'liste', items: fl } : { t: 'p', texte: 'Aucun fichier.' },
            { t: 'p', petit: true, texte: `Analyse automatique K-Tron Diag (version d'analyse ${ANALYSIS_VERSION}) à partir des exports du KCM-III. Seules les périodes de production sont prises en compte pour les indicateurs de dosage. Les seuils sont indicatifs (recommandations constructeur) et à adapter au site ; un constat de métrologie doit être confirmé par un CatchTest.` }
        ] });

        const AIDES = {
            'Synthèse': 'État global de la machine, période couverte par les fichiers et score de priorité (sans maximum : plus il est élevé, plus la machine est prioritaire) qui sert à classer les interventions du parc.',
            'Constats': 'Chaque ligne est un défaut détecté automatiquement. Prioritaire = à traiter rapidement ; À surveiller = dérive à suivre. Le code renvoie au détecteur (D = balance, R = remplissage, C = production, M = métrologie…).',
            'Plan d\'action': 'Les actions recommandées, regroupées et triées par priorité. Les codes entre parenthèses indiquent les constats à l\'origine de chaque action.',
            'Fiche de vie': 'Chronologie de l\'équipement reconstituée à partir des History, traces, CatchTests et configurations : calibrations, tares, alarmes, coupures, collectes. Utile pour relier un défaut à une intervention.',
            'Indicateurs': 'Valeurs mesurées sur la machine comparées à la médiane des autres machines analysées. Une ligne surlignée s\'écarte du parc au-delà du seuil de comparaison.',
            'Balance, remplissages et History': 'Détails de la pesée (résidu, bruit, dérive), des remplissages de la trémie et des réglages lus dans le History (calibrations, tare, alarmes).',
            'CatchTests (pesée de contrôle)': 'Comparaison entre une masse pesée sur une balance étalon et le totalisateur du KCM. Au-delà de ±0,5 % : à surveiller ; au-delà de ±1 % : hors tolérance.',
            'Comparaison au parc': 'Chaque indicateur comparé à la médiane des machines du site : repère les machines nettement à l\'écart, quels que soient les seuils.',
            'Réglages du doseur (LWF_Settings)': 'Paramètres du KCM (étalonnage, régulation, remplissage, alarmes) comparés aux données mesurées, et leurs modifications successives.',
            'Configuration Modbus (KGR_BuiltIn)': 'Configuration de communication du KCM (adresse IP, liaison série, table des registres) et cohérence avec le reste du parc.',
            'Fichiers et méthode': 'Liste des fichiers utilisés et principes de l\'analyse, pour la traçabilité du rapport.'
        };
        sections.forEach((sc, i) => { sc.id = 's' + (i + 1); sc.aide = AIDES[sc.titre] || ''; });
        return {
            machine: id, zone: z, etat: t.health || 'none', etatLibelle: ETAT_RAPPORT[t.health] || ETAT_RAPPORT.none, score: t.score,
            resume: `${nb(nCrit, 'prioritaire', 'prioritaires', '0 prioritaire')}, ${nb(nWarn, 'à surveiller', 'à surveiller', '0 à surveiller')}` + (findings.length ? ' : ' + findings.slice(0, 3).map(f => f.det).join(', ') : ''),
            titre: `Rapport d'audit ${id}`, sousTitre: `Doseur K-Tron KCM-III, zone ${z || '-'}`,
            date: jour, heure, auteur: ctx.auteur || '', nomFichier: `Audit_KTron_${id}_${jour.replace(/-/g, '')}`,
            sections
        };
    }

    /**
     * Synthèse du parc : toutes les machines dans un seul document (priorités, métrologie, plan d'intervention global,
     * constats par occurrence, indicateurs par machine, dérives, perturbations, alarmes, réglages KCM différents du parc).
     * Même modèle que rapportAudit (rendu HTML, PDF, Google Doc, Google Sheet, Markdown pour une IA).
     * @param parc  synthèses machine (summarizeTube)
     * @param ctx   { regs: {E01: parseReglages}, cfgs: {E01: parseKgr}, croisees: fleetCrossDisturbances, catchTests: {E01: [...]},
     *                avecFichiers: ['E01', ...], aCollecter: [{id, jours}], auteur, genereLe }
     */
    function rapportParc(parc, ctx) {
        ctx = ctx || {};
        const date = new Date(Number.isFinite(ctx.genereLe) ? ctx.genereLe : Date.now());
        const jour = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
        const heure = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
        const T = (parc || []).filter(t => t && t.tube).sort((a, b) => a.tube.localeCompare(b.tube));
        const A = T.filter(t => t.health && t.health !== 'none');
        const parScore = A.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
        const n = (v, d) => nombreFr(v, d);
        const pct = (v, d) => (v == null || !Number.isFinite(v) ? '-' : nombreFr(v, d) + ' %');
        const sg = (v, d) => (v == null || !Number.isFinite(v) ? '-' : (v > 0 ? '+' : '') + nombreFr(v, d));
        const etatDe = (t) => ETAT_RAPPORT[t.health] || ETAT_RAPPORT.none;
        const pire = (fs) => fs.some(f => f.sev === 'crit') ? 'crit' : fs.some(f => f.sev === 'warn') ? 'warn' : fs.some(f => f.sev === 'info') ? 'info' : 'ok';
        const actifs = (t) => (t.findings || []).filter(f => f.sev === 'crit' || f.sev === 'warn');
        const sections = [];
        const compte = (h) => T.filter(t => (t.health || 'none') === h).length;
        const nonRep = T.filter(t => (t.findings || []).some(f => f.det === 'C2'));
        const tS = T.map(t => t.tStart).filter(Number.isFinite), tE = T.map(t => t.tEnd).filter(Number.isFinite);
        const seuilsModifies = SEUILS_SITE.filter(d => TH[d.cle] !== TH_DEFAUT[d.cle]);
        const ER = ecartsReglagesParc(ctx.regs || {});
        const kgrP = fleetKgrChecks(ctx.cfgs || {});
        const regP = fleetReglagesChecks(ctx.regs || {});
        const EP = ecartsParc(T);

        // 1. Synthèse
        const nCrit = compte('crit'), nWarn = compte('warn'), nOk = compte('ok');
        const dereglees = Object.keys(ER.parMachine).sort();
        const verdict = !A.length ? 'Aucune machine analysée : importez ou collectez les fichiers Trace et History, puis lancez « Analyser le parc ».'
            : `${nb(nCrit, 'machine critique', 'machines critiques', 'aucune machine critique')}, ${nb(nWarn, 'à surveiller', 'à surveiller', 'aucune à surveiller')} et ${nb(nOk, 'conforme', 'conformes', 'aucune conforme')} sur ${nb(A.length, 'machine analysée', 'machines analysées')}.`
              + (dereglees.length ? ` Réglages différents du reste du parc sur ${dereglees.join(', ')}.` : '');
        sections.push({ titre: 'Synthèse du parc', blocs: [
            { t: 'etat', code: nCrit ? 'crit' : nWarn ? 'warn' : A.length ? 'ok' : 'none', libelle: nCrit ? 'Critique' : nWarn ? 'À surveiller' : A.length ? 'Conforme' : 'Non analysé', texte: verdict },
            { t: 'kv', lignes: [
                ['Machines avec fichiers', `${(ctx.avecFichiers || T.map(t => t.tube)).length} sur ${MACHINE_IDS.length}`],
                ['Machines analysées', `${A.length} (critiques ${nCrit}, à surveiller ${nWarn}, conformes ${nOk})`],
                ['Non représentatives', nonRep.length ? `${nonRep.map(t => t.tube).join(', ')} (moins de ${n(TH.MIN_PROD_H, 1)} h de marche)` : 'aucune'],
                ['Période couverte', tS.length ? `${fmtTs(Math.min(...tS)).slice(0, 10)} au ${fmtTs(Math.max(...tE)).slice(0, 10)}` : '-'],
                ['Temps de marche cumulé', `${n(A.reduce((a, t) => a + (t.runH || 0), 0), 0)} h`],
                ['Réglages KCM comparés', ER.n >= 3 ? `${ER.n} machines, ${nb(dereglees.length, 'machine déréglée', 'machines déréglées', 'aucune machine déréglée')}` : `${ER.n} machine(s) avec LWF_Settings : il en faut 3 pour comparer`],
                ['Seuils du site', seuilsModifies.length ? seuilsModifies.map(d => `${d.libelle} = ${n(TH[d.cle], 3).replace(/,?0+$/, '')}`).join(' ; ') : 'valeurs par défaut de l\'app']
            ] }
        ] });

        // 2. Classement des priorités
        sections.push({ titre: 'Classement des priorités', blocs: parScore.length ? [
            { t: 'table', entetes: ['Rang', 'Machine', 'État', 'Score', 'Prioritaires', 'À surveiller', 'Métrologie'], tons: parScore.map(t => t.health),
                lignes: parScore.map((t, i) => { const f = actifs(t); return [String(i + 1), t.tube, etatDe(t), n(t.score, 1), [...new Set(f.filter(x => x.sev === 'crit').map(x => x.det))].join(', ') || '-', [...new Set(f.filter(x => x.sev === 'warn').map(x => x.det))].join(', ') || '-', String(f.filter(x => x.metro).length)]; }) }
        ] : [{ t: 'p', texte: 'Aucune machine analysée.' }] });

        // 3. Priorités métrologie
        const metro = [];
        parScore.forEach(t => actifs(t).filter(f => f.metro).forEach(f => {
            const a = (t.plan || []).find(p => (p.dets || []).includes(f.det));
            metro.push({ t, f, action: a ? a.action : '' });
        }));
        metro.sort((a, b) => (a.f.sev === b.f.sev ? (b.t.score || 0) - (a.t.score || 0) : a.f.sev === 'crit' ? -1 : 1));
        sections.push({ titre: 'Priorités métrologie', blocs: metro.length ? [
            { t: 'p', texte: `${nb(metro.length, 'constat', 'constats')} de métrologie (balance, justesse, calibration) sur ${nb(new Set(metro.map(x => x.t.tube)).size, 'machine')}. À confirmer par un CatchTest avant toute correction du réglage.` },
            { t: 'table', entetes: ['Priorité', 'Machine', 'Code', 'Constat', 'Action'], tons: metro.map(x => x.f.sev), lignes: metro.map(x => [PRIO_RAPPORT[x.f.sev], x.t.tube, x.f.det, x.f.title, x.action || '-']) }
        ] : [{ t: 'p', texte: 'Aucun constat de métrologie à traiter.' }] });

        // 4. Plan d'intervention global (actions regroupées sur tout le parc)
        const actions = new Map();
        parScore.forEach(t => (t.plan || []).forEach(p => {
            const k = String(p.action || '').trim().toLowerCase();
            if (!k) return;
            const v = actions.get(k) || { action: p.action, crit: [], warn: [], dets: new Set() };
            (p.sev === 'crit' ? v.crit : v.warn).push(t.tube);
            (p.dets || []).forEach(d => v.dets.add(d));
            actions.set(k, v);
        }));
        const plan = [...actions.values()].sort((a, b) => (b.crit.length - a.crit.length) || (b.crit.length + b.warn.length - a.crit.length - a.warn.length));
        sections.push({ titre: 'Plan d\'intervention global', blocs: plan.length ? [
            { t: 'p', texte: `${nb(plan.length, 'action', 'actions')} regroupées : une même action utile sur plusieurs machines n'apparaît qu'une fois. Les machines sont classées par score (la plus prioritaire d'abord).` },
            { t: 'table', entetes: ['N°', 'Priorité', 'Action', 'Machines prioritaires', 'Machines à surveiller', 'Codes'], tons: plan.map(p => p.crit.length ? 'crit' : 'warn'),
                lignes: plan.map((p, i) => [String(i + 1), p.crit.length ? 'Prioritaire' : 'À surveiller', p.action, p.crit.join(', ') || '-', p.warn.join(', ') || '-', [...p.dets].join(', ')]) }
        ] : [{ t: 'p', texte: 'Aucune action requise.' }] });

        // 5. Constats par occurrence
        const occ = new Map();
        A.forEach(t => actifs(t).forEach(f => {
            const v = occ.get(f.det) || { det: f.det, titres: [], crit: [], warn: [], metro: f.metro };
            v.titres.push(String(f.title).split(/ ?[:(]/)[0].trim());
            const l = f.sev === 'crit' ? v.crit : v.warn;
            if (!l.includes(t.tube)) l.push(t.tube);
            occ.set(f.det, v);
        }));
        const occL = [...occ.values()].map(v => {
            const freq = {}; v.titres.forEach(x => { freq[x] = (freq[x] || 0) + 1; });
            const warn = v.warn.filter(m => !v.crit.includes(m));
            return Object.assign(v, { warn, libelle: Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0], total: v.crit.length + warn.length });
        }).sort((a, b) => (b.total - a.total) || (b.crit.length - a.crit.length));
        sections.push({ titre: 'Constats par occurrence', blocs: occL.length ? [
            { t: 'p', texte: 'Chaque type de constat avec le nombre de machines touchées : un constat présent sur beaucoup de machines oriente vers une cause commune (produit, réglage type, environnement, seuil inadapté au site).' },
            { t: 'table', entetes: ['Code', 'Constat', 'Machines', 'Critiques', 'À surveiller'], tons: occL.map(v => v.crit.length ? 'crit' : 'warn'),
                lignes: occL.map(v => [v.det, v.libelle + (v.metro ? ' (métrologie)' : ''), `${v.total} sur ${A.length}`, v.crit.join(', ') || '-', v.warn.join(', ') || '-']) }
        ] : [{ t: 'p', texte: 'Aucun constat à traiter sur le parc.' }] });

        // 6. Indicateurs de dosage par machine
        const ton = (t) => t.health === 'none' ? 'none' : t.health;
        sections.push({ titre: 'Dosage par machine', blocs: A.length ? [
            { t: 'p', texte: `Repères : gravimétrique ≥ ${n(TH.GRAV_WARN_PCT, 0)} % ; bilan masse ±${n(TH.MASS_ERR_OK_PCT, 1)} % ; R² ≥ ${n(TH.R2_WARN, 3)} (critique sous ${n(TH.R2_MIN, 3)}) ; DriveCommand optimal 20 à 80 %.` },
            { t: 'table', entetes: ['Machine', 'État', 'Marche (h)', 'Gravimétrique', 'Bilan masse', 'R² min', 'DriveCommand moy. (plage)', 'Micro-arrêts / chutes FF', 'Pics PERT > 200 % / recharges', 'PertValue max'], tons: A.map(ton),
                lignes: A.map(t => [t.tube, etatDe(t), n(t.runH, 1), pct(t.gravPct, 1), t.depErrPct == null ? '-' : sg(t.depErrPct, 2) + ' %', n(t.r2Min, 4),
                    t.avgDrv == null ? '-' : `${n(t.avgDrv, 1)} %${t.drvMin != null ? ` (${n(t.drvMin, 1)} à ${n(t.drvMax, 1)})` : ''}`, `${n(t.microStops, 0)} / ${n(t.ffDropCount, 0)}`, `${n(t.pert200, 0)} / ${n(t.refils, 0)}`, pct(t.maxPert, 0)]) }
        ] : [{ t: 'p', texte: 'Aucune machine analysée.' }] });

        // 7. Remplissages et régulation
        const AR = A.filter(t => t.refill || t.prec2s != null || t.drvP95 != null);
        sections.push({ titre: 'Remplissages et régulation', blocs: AR.length ? [
            { t: 'p', texte: `Repères : remplissage de 6 à 10 s (alerte au-delà de 20 s) ; départ vers 20 à 30 % du plein ; précision 2σ ≤ ${n(TH.PREC_2S_WARN, 1)} % ; marge moteur P95 sous 80 %.` },
            { t: 'table', entetes: ['Machine', 'Remplissages / h', 'Durée médiane', 'Niveau au départ', 'Incomplets', 'Retour à la consigne', 'Volumétrique', 'Précision 2σ', 'Marge moteur P95'], tons: AR.map(ton),
                lignes: AR.map(t => { const R = t.refill || {}; return [t.tube, n(R.perH, 1), R.durMed == null ? '-' : n(R.durMed, 0) + ' s', pct(R.departMedPct, 0), pct(R.incompletPart, 0), R.retourMed == null ? '-' : n(R.retourMed, 0) + ' s', pct(R.volPct, 1), pct(t.prec2s, 2), pct(t.drvP95, 0)]; }) }
        ] : [{ t: 'p', texte: 'Aucune donnée de remplissage.' }] });

        // 8. Métrologie balance : les 5 détecteurs par machine
        const cellD = (t, det, txt) => { const fs = (t.findings || []).filter(f => f.det === det); const s = pire(fs); return `${s === 'crit' ? 'Critique' : s === 'warn' ? 'À surveiller' : 'OK'} · ${txt}`; };
        sections.push({ titre: 'Métrologie balance (D1 à D5)', blocs: A.length ? [
            { t: 'p', texte: `D1 point dur / frottement (R², CalibCorr) ; D2 bruit et dérive à l'arrêt (σ ≤ ${n(TH.NOISE_G, 0)} g, dérive ≤ ${n(TH.DRIFT_G_MIN, 0)} g/min) ; D3 justesse (AveFF contre IFF, alarmes 52) ; D4 tare et sous-charge (alarmes 54) ; D5 fatigue et surcharges (pics > 200 %, alarmes 53).` },
            { t: 'table', entetes: ['Machine', 'D1 frottement', 'D2 bruit / dérive', 'D3 justesse', 'D4 tare', 'D5 surcharges'],
                tons: A.map(t => pire((t.findings || []).filter(f => /^D[1-5]$/.test(f.det)))),
                lignes: A.map(t => { const H = t.hist || {};
                    const ecartIff = t.ffMean && H.iffLast ? (t.ffMean - H.iffLast) / H.iffLast * 100 : null;
                    return [t.tube,
                        cellD(t, 'D1', `R² ${n(t.r2Min, 4)} ; CalibCorr ${H.calibCorrLast == null ? '-' : pct(H.calibCorrLast, 1)}`),
                        cellD(t, 'D2', t.noiseMaxG == null ? 'pas d\'arrêt mesuré' : `σ ${n(t.noiseMaxG, 0)} g ; ${t.driftMaxGmin == null ? '-' : n(t.driftMaxGmin, 1) + ' g/min'}`),
                        cellD(t, 'D3', `FF ${n(t.ffMean, 1)} / IFF ${n(H.iffLast, 1)}${ecartIff == null ? '' : ` (${sg(ecartIff, 1)} %)`} ; ${n(H.a52 || 0, 0)} × 52`),
                        cellD(t, 'D4', `tare ${H.tareLast == null ? '-' : n(H.tareLast, 3) + ' kg'} ; ${n(H.a54 || 0, 0)} × 54`),
                        cellD(t, 'D5', `${n(t.pert200, 0)} pics ; ${n(H.a53 || 0, 0)} × 53`)]; }) }
        ] : [{ t: 'p', texte: 'Aucune machine analysée.' }] });

        // 9. Dérives et évolutions dans le temps
        const AD = A.filter(t => (t.evol && t.evol.files > 1) || t.ffTendance || (t.hist && Number.isFinite(t.hist.tareDriftKg30d)) || (t.zero && Number.isFinite(t.zero.trendKg30d)) || t.catchTest);
        sections.push({ titre: 'Dérives et évolutions', blocs: AD.length ? [
            { t: 'p', texte: `Comparaison début / fin de la période et pentes ramenées à 30 jours. Repères : tare ou résidu qui dérive de plus de ${n(TH.TARE_DRIFT_KG_30D, 2)} kg / 30 j ; bruit ou dérive à l'arrêt multipliés par ${n(TH.TENDANCE_RATIO, 0)} ou plus.` },
            { t: 'table', entetes: ['Machine', 'Jours couverts', 'σ à l\'arrêt début → fin (g)', 'Dérive à l\'arrêt début → fin (g/min)', 'Tendance FeedFactor', 'Dérive de tare (kg / 30 j)', 'Sauts de tare', 'Résidu après vidange (kg / 30 j)', 'Dernier CatchTest'],
                tons: AD.map(t => pire((t.findings || []).filter(f => ['D2', 'D4'].includes(f.det) && /hausse|dérive|saut/i.test(f.title)))),
                lignes: AD.map(t => { const E = t.evol || {}, H = t.hist || {};
                    return [t.tube, n(E.spanDays, 0), E.sigmaDebut == null ? '-' : `${n(E.sigmaDebut, 1)} → ${n(E.sigmaFin, 1)}`, E.deriveDebut == null ? '-' : `${n(E.deriveDebut, 1)} → ${n(E.deriveFin, 1)}`,
                        t.ffTendance ? `${sg(t.ffTendance.pct, 1)} % sur ${n(t.ffTendance.jours, 0)} j` : '-', Number.isFinite(H.tareDriftKg30d) ? sg(H.tareDriftKg30d, 3) : '-', n(H.tareJumps || 0, 0),
                        t.zero && Number.isFinite(t.zero.trendKg30d) ? sg(t.zero.trendKg30d, 3) : '-', t.catchTest ? `${sg(t.catchTest.errPct, 2)} % (${String(t.catchTest.date).slice(0, 10)})` : '-']; }) }
        ] : [{ t: 'p', texte: 'Pas assez d\'historique pour suivre une évolution : il faut plusieurs traces espacées dans le temps, des History ou des CatchTests.' }] });

        // 10. Perturbations
        const cr = (ctx.croisees || []);
        const AP = A.filter(t => t.pert200 || t.pertEdges || (t.hist && t.hist.a53) || t.blocEpisodes);
        const blocsP = [];
        blocsP.push(cr.length ? { t: 'table', entetes: ['Remplissage de', 'Perturbe', 'Coïncidences', 'Attendu par hasard', 'Part des perturbations'], tons: cr.map(() => 'warn'),
            lignes: cr.map(c => [c.source, c.cible, n(c.coincidences, 0), n(c.attendu, 1), pct(c.partPct, 0)]) }
            : { t: 'p', texte: 'Aucune perturbation croisée détectée entre doseurs (remplissage d\'une machine suivi de perturbations sur une autre plus souvent que le hasard).' });
        if (AP.length) blocsP.push({ t: 'table', entetes: ['Machine', 'Perturbations (PERT)', 'Pics > 200 %', 'PertValue max', 'Alarmes 53 OVERRANGE', 'Voûte / blocage'], tons: AP.map(t => pire((t.findings || []).filter(f => ['D5', 'P7', 'P9'].includes(f.det)))),
            lignes: AP.map(t => [t.tube, n(t.pertEdges, 0), n(t.pert200, 0), pct(t.maxPert, 0), n(t.hist ? t.hist.a53 : 0, 0), n(t.blocEpisodes || 0, 0)]) });
        sections.push({ titre: 'Perturbations', blocs: blocsP });

        // 11. Alarmes et calibrations (History)
        const AH = T.filter(t => t.hist);
        sections.push({ titre: 'Alarmes et calibrations (History)', blocs: AH.length ? [
            { t: 'p', texte: `Nombre d'occurrences dans les History chargés. Les alarmes de plus de ${n(TH.HIST_RECENT_DAYS, 0)} jours sont des antécédents (comptées à 10 % dans le score).` },
            { t: 'table', entetes: ['Machine', '53 OVERRANGE', '54 UNDERRANGE', '52 FF TOLERANCE', '61', '16 MDU', 'Coupures (49)', 'Calibrations (échecs)', 'Dernière calibration'],
                lignes: AH.map(t => { const H = t.hist; return [t.tube, n(H.a53, 0), n(H.a54, 0), n(H.a52, 0), n(H.a61, 0), n(H.a16, 0), n(H.a49, 0), `${n(H.calibs, 0)} (${n(H.calibFails, 0)})`, H.lastCalibTs ? fmtTs(H.lastCalibTs).slice(0, 10) : '-']; }) }
        ] : [{ t: 'p', texte: 'Aucun History chargé.' }] });

        // 12. Configurations KCM : réglages différents du parc
        const blocsC = [];
        if (ER.n >= 3) {
            blocsC.push({ t: 'p', texte: `${ER.n} machines avec LWF_Settings. ${nb(ER.compares, 'paramètre comparé', 'paramètres comparés')} : ${ER.standards} ont une valeur commune au parc, ${ER.specifiques} sont propres à chaque doseur (tare, span, IFF…) et ne sont pas jugés. Une machine qui s'écarte de la valeur commune est peut-être déréglée : à vérifier, pas forcément une erreur (doseur ou produit différent).` });
            blocsC.push(dereglees.length ? { t: 'table', entetes: ['Machine', 'Écarts', 'dont importants', 'Principaux réglages différents (valeur machine / valeur du parc)'],
                tons: dereglees.map(id => ER.parMachine[id].some(x => x.important) ? 'warn' : 'none'),
                lignes: dereglees.sort((a, b) => ER.parMachine[b].length - ER.parMachine[a].length).map(id => { const L = ER.parMachine[id]; return [id, String(L.length), String(L.filter(x => x.important).length), L.slice(0, 6).map(x => `${x.libelle} : ${x.valeur} / ${x.majorite}`).join(' ; ') + (L.length > 6 ? ` (+${L.length - 6})` : '')]; }) }
                : { t: 'etat', code: 'ok', libelle: 'Homogène', texte: 'Toutes les machines ont les mêmes réglages communs.' });
            if (ER.ecarts.length) blocsC.push({ t: 'table', entetes: ['Groupe', 'Réglage', 'Valeur du parc', 'Machines différentes (valeur)'], tons: ER.ecarts.map(e => e.important ? 'warn' : 'none'),
                lignes: ER.ecarts.slice(0, 80).map(e => [e.groupe, e.libelle, `${e.majorite}${e.unite ? ' ' + e.unite : ''} (${e.nMaj} sur ${e.n})`, e.machines.map(m => `${m.id} : ${m.valeur}`).join(', ')]) });
        } else blocsC.push({ t: 'p', texte: `${ER.n} machine(s) avec LWF_Settings.json : il en faut au moins 3 pour dégager une valeur commune. Le fichier est récupéré à chaque collecte depuis le KCM.` });
        const remC = kgrP.ipDoublons.map(d => `Adresse IP Modbus ${d.ip} déclarée sur ${d.machines.join(', ')}.`)
            .concat(kgrP.atypiques.length ? [`Table de registres Modbus différente de la majorité : ${kgrP.atypiques.join(', ')}.`] : [])
            .concat(regP.ipDoublons.map(d => `Adresse IP de KCM ${d.valeur} réglée sur ${d.machines.join(', ')}.`))
            .concat(regP.nomDoublons.map(d => `Nom de doseur « ${d.valeur} » utilisé sur ${d.machines.join(', ')}.`));
        blocsC.push(remC.length ? { t: 'liste', items: remC } : { t: 'p', texte: `Réseau et Modbus : pas d'adresse IP en double ni de table de registres atypique (${kgrP.n} KGR_BuiltIn, ${regP.n} LWF_Settings).` });
        sections.push({ titre: 'Configurations KCM', blocs: blocsC });

        // 13. Écart à la médiane du parc
        const aty = Object.keys(EP.parMachine).sort();
        sections.push({ titre: 'Écarts à la médiane du parc', blocs: EP.indicateurs.length ? [
            { t: 'table', entetes: ['Indicateur', 'Médiane du parc', 'Machines', 'Atypiques'], tons: EP.indicateurs.map(i => aty.some(id => EP.parMachine[id].some(x => x.libelle === i.libelle)) ? 'warn' : 'none'),
                lignes: EP.indicateurs.map(i => [i.libelle + (i.unite ? ` (${i.unite})` : ''), n(i.mediane, i.dec), String(i.n), aty.filter(id => EP.parMachine[id].some(x => x.libelle === i.libelle)).map(id => { const x = EP.parMachine[id].find(y => y.libelle === i.libelle); return `${id} (${n(x.valeur, i.dec)})`; }).join(', ') || '-']) }
        ] : [{ t: 'p', texte: 'Il faut au moins 5 machines analysées pour comparer au parc.' }] });

        // 14. Couverture des données
        const sans = MACHINE_IDS.filter(id => !(ctx.avecFichiers || T.map(t => t.tube)).includes(id));
        const cov = [];
        if (sans.length) cov.push(`Sans fichier : ${sans.join(', ')}.`);
        if (nonRep.length) cov.push(`Non représentatives (moins de ${n(TH.MIN_PROD_H, 1)} h de marche) : ${nonRep.map(t => t.tube).join(', ')}.`);
        (ctx.aCollecter || []).length && cov.push(`Dernier fichier ancien, à collecter avant perte des traces (environ 7 jours gardés sur le KCM) : ${ctx.aCollecter.map(x => typeof x === 'string' ? x : x.id).join(', ')}.`);
        const sansH = A.filter(t => !t.hist).map(t => t.tube);
        if (sansH.length) cov.push(`Sans History (alarmes, calibrations et tare non suivies) : ${sansH.join(', ')}.`);
        const sansCt = A.filter(t => !t.catchTest).map(t => t.tube);
        if (sansCt.length) cov.push(`Sans CatchTest enregistré : ${sansCt.join(', ')}.`);
        sections.push({ titre: 'Couverture des données', blocs: [cov.length ? { t: 'liste', items: cov } : { t: 'p', texte: 'Toutes les machines ont des fichiers récents, des History et des CatchTests.' }] });

        // 15. Méthode et seuils
        sections.push({ titre: 'Méthode et seuils', blocs: [
            { t: 'p', petit: true, texte: `Analyse automatique K-Tron Diag (version d'analyse ${ANALYSIS_VERSION}). Seules les périodes de production sont prises en compte pour les indicateurs de dosage. Score de priorité sans maximum : il sert à classer les machines entre elles. Un constat de métrologie doit être confirmé par un CatchTest.` },
            { t: 'table', entetes: ['Groupe', 'Seuil', 'Valeur', 'Par défaut'], tons: SEUILS_SITE.map(d => TH[d.cle] !== TH_DEFAUT[d.cle] ? 'warn' : 'none'),
                lignes: SEUILS_SITE.map(d => [d.groupe, d.libelle + (d.unite ? ` (${d.unite})` : ''), String(TH[d.cle]).replace('.', ','), String(TH_DEFAUT[d.cle]).replace('.', ',')]) }
        ] });

        const AIDES = {
            'Synthèse du parc': 'État global des machines analysées, période couverte, machines déréglées et seuils utilisés.',
            'Classement des priorités': 'Machines classées par score de priorité (sans maximum) : traiter d\'abord le haut du tableau. Les codes renvoient aux détecteurs.',
            'Priorités métrologie': 'Constats sur la pesée et la justesse (balance, calibration, CatchTest), du plus grave au moins grave, avec l\'action recommandée.',
            'Plan d\'intervention global': 'Les actions de toutes les machines regroupées : une action commune à plusieurs machines n\'apparaît qu\'une fois, avec la liste des machines concernées.',
            'Constats par occurrence': 'Chaque type de constat et les machines touchées. Un constat très répandu oriente vers une cause commune ou un seuil à adapter au site.',
            'Dosage par machine': 'Les indicateurs de dosage de chaque machine : gravimétrique, bilan masse, R², commande vis, arrêts, perturbations.',
            'Remplissages et régulation': 'Fréquence, durée et niveau des remplissages, retour à la consigne, précision et marge moteur.',
            'Métrologie balance (D1 à D5)': 'Les 5 détecteurs de santé balance pour chaque machine, avec l\'état et la mesure principale.',
            'Dérives et évolutions': 'Évolution dans le temps : bruit et dérive à l\'arrêt, FeedFactor, tare, résidu après vidange, dernier CatchTest.',
            'Perturbations': 'Perturbations croisées entre doseurs (le remplissage de l\'un perturbe l\'autre) et perturbations propres à chaque machine.',
            'Alarmes et calibrations (History)': 'Nombre d\'alarmes principales et de calibrations lus dans les History de chaque machine.',
            'Configurations KCM': 'Réglages LWF_Settings comparés entre machines : une machine qui s\'écarte de la valeur commune du parc est peut-être déréglée. Plus les contrôles réseau et Modbus.',
            'Écarts à la médiane du parc': 'Pour chaque indicateur, la médiane des machines du site et celles nettement à l\'écart (écart robuste).',
            'Couverture des données': 'Ce qui manque pour une analyse complète : machines sans fichier, sans History, sans CatchTest ou à collecter.',
            'Méthode et seuils': 'Principes de l\'analyse et seuils utilisés (modifiés sur le site : surlignés).'
        };
        sections.forEach((sc, i) => { sc.id = 's' + (i + 1); sc.aide = AIDES[sc.titre] || ''; });
        return {
            machine: 'PARC', zone: '', parc: true, etat: nCrit ? 'crit' : nWarn ? 'warn' : A.length ? 'ok' : 'none',
            etatLibelle: `${nCrit} critiques, ${nWarn} à surveiller, ${nOk} conformes`, score: null,
            resume: `${A.length} machines analysées ; ${nCrit} critiques, ${nWarn} à surveiller` + (dereglees.length ? ` ; réglages différents : ${dereglees.join(', ')}` : ''),
            titre: 'Synthèse du parc K-Tron', titreDoc: 'Synthèse du parc K-Tron', sousTitre: `${MACHINE_IDS.length} doseurs KCM-III (zone 1 : E01 à E16, zone 2 : E21 à E32)`,
            date: jour, heure, auteur: ctx.auteur || '', nomFichier: `Synthese_Parc_KTron_${jour.replace(/-/g, '')}`,
            sections
        };
    }

    /** Rendu HTML autonome (impression navigateur, conversion PDF par Drive). */
    function rapportHtml(m, opts) {
        if (opts && opts.interactif) return rapportHtmlInteractif(m);
        const e = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const couleur = { crit: ['#B42318', '#FEE4E2'], warn: ['#93370D', '#FEF0C7'], ok: ['#05603A', '#D1FADF'], none: ['#344054', '#EAECF0'], info: ['#344054', '#EAECF0'] };
        const pastille = (code, lib) => { const c = couleur[code] || couleur.none; return `<span style="display:inline-block;padding:2px 10px;border-radius:10px;border:1px solid ${c[0]};color:${c[0]};background:${c[1]};font-weight:bold">${e(lib)}</span>`; };
        const bloc = (b) => {
            if (b.t === 'p') return `<p style="${b.petit ? 'font-size:9pt;color:#475467' : ''}">${e(b.texte)}</p>`;
            if (b.t === 'etat') return `<p>${pastille(b.code, b.libelle)} ${e(b.texte)}</p>`;
            if (b.t === 'kv') return `<table style="border-collapse:collapse;width:100%">${b.lignes.map(([k, v]) => `<tr><th style="text-align:left;vertical-align:top;width:34%;padding:4px 8px;border-bottom:1px solid #EAECF0;font-weight:600">${e(k)}</th><td style="padding:4px 8px;border-bottom:1px solid #EAECF0">${e(v)}</td></tr>`).join('')}</table>`;
            if (b.t === 'liste') { const tag = b.ordonnee ? 'ol' : 'ul'; return `<${tag}>${b.items.map(i => `<li style="margin:2px 0">${e(i)}</li>`).join('')}</${tag}>`; }
            if (b.t === 'table') return `<table style="border-collapse:collapse;width:100%;font-size:9.5pt"><thead><tr>${b.entetes.map(h => `<th style="text-align:left;padding:4px 6px;background:#F2F4F7;border-bottom:2px solid #98A2B3">${e(h)}</th>`).join('')}</tr></thead><tbody>${b.lignes.map((l, i) => { const c = b.tons && couleur[b.tons[i]] && b.tons[i] !== 'ok' && b.tons[i] !== 'none' ? couleur[b.tons[i]][1] : ''; return `<tr${c ? ` style="background:${c}"` : ''}>${l.map(v => `<td style="padding:4px 6px;border-bottom:1px solid #EAECF0">${e(v)}</td>`).join('')}</tr>`; }).join('')}</tbody></table>`;
            return '';
        };
        return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${e(m.titre)}</title>
<style>@page{size:A4;margin:16mm 14mm}body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#101828;line-height:1.4}h1{font-size:18pt;margin:0}h2{font-size:12.5pt;margin:18px 0 6px;padding-bottom:3px;border-bottom:2px solid #101828;page-break-after:avoid}table{page-break-inside:auto}tr{page-break-inside:avoid}</style></head><body>
<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td><h1>${e(m.titre)}</h1><div style="color:#475467">${e(m.sousTitre)}</div></td><td style="text-align:right;vertical-align:top;color:#475467;font-size:9pt">Édité le ${e(m.date)} à ${e(m.heure)}${m.auteur ? `<br>par ${e(m.auteur)}` : ''}<br>K-Tron Diag</td></tr></table>
${m.sections.map(s => `<h2>${e(s.titre)}</h2>${s.blocs.map(bloc).join('')}`).join('\n')}
</body></html>`;
    }

    /**
     * Fiche de vie : événements datés de l'équipement.
     * @param H analyzeHistory (ou null), traces [{name, summary:{tStart,tEnd}}], catches CatchTests, cfg {name, updated}, changements [{ts, n, libelles}]
     */
    function ficheDeVie(H, traces, catches, cfg, changements) {
        const L = [];
        if (H) {
            (H.calibs || []).forEach(c => L.push({ ts: c.ts, type: 'Calibration', ton: c.ok ? '' : 'warn', texte: `${c.ok ? 'Réussie' : 'Échec ou ignorée'}${Number.isFinite(c.corr) ? `, correction ${nombreFr(c.corr, 1)} %` : ''}${Number.isFinite(c.iff) ? `, InitialFeedFact ${nombreFr(c.iff, 1)} kg/h` : ''}${c.origin ? ` (${c.origin})` : ''}` }));
            (H.tares || []).forEach(x => L.push({ ts: x.ts, type: 'Tare', texte: `${nombreFr(x.value, 3)} kg${x.origin ? ` (${x.origin})` : ''}` }));
            (H.tareChangements || []).forEach(c => L.push({ ts: c.ts, type: 'Trémie', texte: `Changement de trémie : ${c.de} → ${c.vers} (tare ${nombreFr(c.from, 3)} → ${nombreFr(c.to, 3)} kg)` }));
            (H.tareJumps || []).forEach(j => L.push({ ts: j.ts, type: 'Balance', ton: 'warn', texte: `Saut de tare${j.palier ? ` (${j.palier})` : ''} ${nombreFr(j.from, 3)} → ${nombreFr(j.to, 3)} kg (${j.delta > 0 ? '+' : ''}${nombreFr(j.delta, 3)} kg) : intervention sur la balance probable (peson changé ou remonté, trémie modifiée, recalibrage)` }));
            Object.values(H.alarms || {}).forEach(a => {
                const n = Math.max(a.occ || 0, a.timed || 0);
                if (!n) return;
                const lib = `${a.code}${a.name ? ' ' + a.name : ''}`;
                L.push({ ts: a.last, type: 'Alarme', ton: 'warn', texte: n > 1 ? `${lib} : dernière de ${n} occurrences (première le ${fmtTs(a.first).slice(0, 16)})` : `${lib}` });
            });
        }
        (traces || []).forEach(t => { const S = t && t.summary; if (S && Number.isFinite(S.tStart)) L.push({ ts: S.tStart, type: 'Trace', texte: `${t.name}${Number.isFinite(S.tEnd) ? ` (${fmtDuration((S.tEnd - S.tStart) / 1000)})` : ''}` }); });
        (catches || []).forEach(c => {
            const ts = Number.isFinite(c.ts) ? c.ts : Date.parse(String(c.date || '').replace(' ', 'T') + 'Z');
            const r = catchTest(c.refKg, c.kcmKg);
            if (Number.isFinite(ts) && r) L.push({ ts, type: 'CatchTest', ton: r.verdict === 'ok' ? '' : r.verdict, texte: `Erreur ${nombreFr(r.errPct, 2)} % (${nombreFr(c.refKg, 3)} kg pesés)` });
        });
        if (cfg && Number.isFinite(cfg.updated) && !(changements || []).length) L.push({ ts: cfg.updated, type: 'Configuration', texte: `${cfg.name || 'KGR_BuiltIn.txt'} enregistrée` });
        (changements || []).forEach(c => { if (Number.isFinite(c.ts)) L.push({ ts: c.ts, type: 'Configuration', ton: 'warn', texte: `${c.quoi || 'Configuration Modbus'} modifiée : ${nb(c.n, 'différence')} (${(c.libelles || []).join(', ')}${c.n > (c.libelles || []).length ? '…' : ''})` }); });
        return L.sort((a, b) => b.ts - a.ts);
    }

    /** Rapport HTML autonome et navigable : menu des sections, visite guidée, impression. */
    function rapportHtmlInteractif(m) {
        const base = rapportHtml(m);
        const e = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const corps = base.slice(base.indexOf('<body>') + 6, base.lastIndexOf('</body>'));
        // Chaque <h2> devient le début d'une <section id="sN">
        let k = 0;
        const sectionne = corps.replace(/<h2>/g, () => (k++ ? '</section>' : '') + `<section id="s${k}" class="sec"><h2>`) + (k ? '</section>' : '');
        const etapes = m.sections.map(sc => ({ id: sc.id, titre: sc.titre, aide: sc.aide }));
        const nav = m.sections.map(sc => {
            const tab = sc.blocs.find(b => b.t === 'table');
            const n = tab && sc.titre !== 'Indicateurs' ? tab.lignes.length : (tab ? tab.tons.filter(Boolean).length : 0);
            return `<a href="#${sc.id}" data-id="${sc.id}">${e(sc.titre)}${n ? `<span class="nb">${n}</span>` : ''}</a>`;
        }).join('');
        const donnees = JSON.stringify(etapes).replace(/</g, '\\u003c');
        return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(m.titre)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#101828;background:#F9FAFB;line-height:1.45}
.cadre{display:grid;grid-template-columns:250px 1fr;min-height:100vh}
nav{position:sticky;top:0;align-self:start;height:100vh;overflow:auto;background:#fff;border-right:1px solid #EAECF0;padding:16px 10px}
nav .tete{padding:0 8px 12px;border-bottom:1px solid #EAECF0;margin-bottom:8px}nav .tete b{font-size:18px;display:block}nav .tete small{color:#475467}
nav a{display:flex;justify-content:space-between;gap:6px;padding:8px 10px;border-radius:6px;color:#101828;text-decoration:none}
nav a:hover{background:#F2F4F7}nav a.actif{background:#EEF4FF;color:#1D4ED8;font-weight:bold}
nav .nb{align-self:center;white-space:nowrap;background:#EAECF0;border-radius:9px;padding:0 7px;font-size:12px;color:#344054;font-weight:normal}
nav button{width:100%;margin-top:8px;padding:9px;border:1px solid #1D4ED8;background:#1D4ED8;color:#fff;border-radius:6px;font:inherit;cursor:pointer}
nav button.sec2{background:#fff;color:#1D4ED8}
main{padding:24px 32px;max-width:1100px}
.sec{background:#fff;border:1px solid #EAECF0;border-radius:10px;padding:6px 20px 16px;margin:0 0 18px;scroll-margin-top:16px;transition:box-shadow .2s}
.sec.focus{box-shadow:0 0 0 3px #1D4ED8}
.sec h2{border-bottom:2px solid #101828}
.bulle{position:fixed;right:24px;bottom:24px;width:min(420px,calc(100vw - 48px));background:#101828;color:#fff;border-radius:10px;padding:16px 18px;box-shadow:0 10px 30px rgba(0,0,0,.3);z-index:9}
.bulle h3{margin:0 0 6px;font-size:16px}.bulle p{margin:0 0 12px}.bulle .pas{color:#98A2B3;font-size:12px}
.bulle .bt{display:flex;gap:8px;justify-content:flex-end}.bulle button{padding:7px 12px;border-radius:6px;border:1px solid #fff;background:transparent;color:#fff;font:inherit;cursor:pointer}.bulle button.prim{background:#fff;color:#101828}
@media (max-width:800px){.cadre{grid-template-columns:1fr}nav{position:static;height:auto}main{padding:14px}}
@media print{nav,.bulle{display:none!important}.cadre{display:block}main{padding:0}.sec{border:0;padding:0}body{background:#fff}}
</style></head><body><div class="cadre">
<nav aria-label="Sections du rapport"><div class="tete"><b>${e(m.parc ? 'Parc' : m.machine)}</b><small>${e(m.sousTitre)}<br>Édité le ${e(m.date)} à ${e(m.heure)}</small></div>${nav}
<button type="button" onclick="visite(0)">Visite guidée</button><button type="button" class="sec2" onclick="window.print()">Imprimer / PDF</button></nav>
<main>${sectionne}</main></div>
<div class="bulle" id="bulle" hidden role="dialog" aria-live="polite"><div class="pas" id="b-pas"></div><h3 id="b-titre"></h3><p id="b-texte"></p>
<div class="bt"><button type="button" onclick="fin()">Fermer</button><button type="button" id="b-prec" onclick="visite(cur-1)">Précédent</button><button type="button" class="prim" id="b-suiv" onclick="visite(cur+1)">Suivant</button></div></div>
<script>
var ETAPES=${donnees},cur=-1;
function el(i){return document.getElementById(i)}
function visite(i){if(i<0)i=0;if(i>=ETAPES.length)return fin();cur=i;var s=ETAPES[i];
document.querySelectorAll('.sec.focus').forEach(function(x){x.classList.remove('focus')});var c=el(s.id);if(c){c.classList.add('focus');c.scrollIntoView({behavior:'smooth',block:'start'})}
el('b-pas').textContent='Étape '+(i+1)+' sur '+ETAPES.length;el('b-titre').textContent=s.titre;el('b-texte').textContent=s.aide;
el('b-prec').disabled=i===0;el('b-suiv').textContent=i===ETAPES.length-1?'Terminer':'Suivant';el('bulle').hidden=false}
function fin(){el('bulle').hidden=true;cur=-1;document.querySelectorAll('.sec.focus').forEach(function(x){x.classList.remove('focus')})}
document.addEventListener('keydown',function(ev){if(cur<0)return;if(ev.key==='Escape')fin();if(ev.key==='ArrowRight')visite(cur+1);if(ev.key==='ArrowLeft')visite(cur-1)});
var liens=document.querySelectorAll('nav a[data-id]');
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){liens.forEach(function(a){a.classList.toggle('actif',a.getAttribute('data-id')===x.target.id)})}})},{rootMargin:'-20% 0px -70% 0px'});document.querySelectorAll('.sec').forEach(function(s){io.observe(s)})}
<\/script></body></html>`;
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
        classifyText, parseKgr, compareKgr, parseReglages, compareReglages, ecartsReglagesParc, rapportParc, decalageHorloge, debitsLigne, appliquerSeuils, seuilsActuels, seuilsDefaut, seuilsSignature, SEUILS_SITE, ecartsParc, reglagesPrincipaux, controlesReglages, fleetReglagesChecks, ipDeEntier, REGLAGES, compareTubes, fleetKgrChecks, rapportAudit, rapportHtml, ficheDeVie, parseTrace, parseHistory, mergeHistories, analyzeTrace, mergeSummaries, derive,
        analyzeHistory, alarmOcc, buildFindings, priorityScore, healthOf, summarizeTube,
        fleetFeedFactorOutliers, catchTest, linReg, median, dedupeTraceSummaries, zeroChecks, evolution, catchSummary, tubeExtras, fileDateKey, sortFilesNewestFirst,
        encTs, decTs, refillStats, precisionStats, drvCentile, pertStats, ffTendance, fleetCrossDisturbances, actionPlan
    };
    root.KCM = KCM;
    if (typeof module !== 'undefined' && module.exports) module.exports = KCM;
})(typeof window !== 'undefined' ? window : globalThis);
