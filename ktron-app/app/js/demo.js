'use strict';
/* =====================================================================
   Parc de démonstration (mode local uniquement) : 23 machines fictives,
   chacune illustrant un cas. Les fichiers Trace et History sont générés
   au format KCM-III exact puis lus par les mêmes parseurs que les vrais
   exports. Toutes les valeurs sont inventées.
   ===================================================================== */
const DEMO_PARC = (function () {
    const p2 = (n) => String(n).padStart(2, '0');
    const ENTETE = ['Date', 'Setpoint[kg/h]', 'Massflow[kg/h]', 'DriveCommand[%]', 'MDU1Load[%]', 'MDU1Status', 'NetWeight[kg]', 'AveFeedFactor[kg/h]',
        'AdaptGain[%]', 'PertValue[%]', 'AcfDisplVal[%]', 'PressureWeight[kg]', 'PERT', 'REFIL', 'GRAV', 'DENA', 'SALR'];
    const tsTxt = (ms, avecMs) => {
        const d = new Date(ms);
        const base = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
        return avecMs ? base + '.' + String(d.getUTCMilliseconds()).padStart(3, '0') : base;
    };
    const debut = (jour, heure) => Date.UTC(2026, 10, jour, heure, 0, 0, 120); // novembre 2026

    /**
     * Génère une Trace au format KCM-III et la liste des événements utiles au History.
     * o : sp, ffReel, ffDepart, haut, bas, stops [[t, durée]], bruitArretG, deriveArretGmin, frottement {de, amp, periode},
     *     picRecharge, chocsParHeure, stabilisation, resetFF, vidange {t, residuKg}, decalageZeroKg, graine,
     *     refilKgS (vitesse de remplissage), refilIncomplet (probabilité d'un remplissage arrêté à mi-hauteur),
     *     fuite {kgS, dureeS} (produit qui continue d'entrer après le remplissage), blocages [[t, durée]] (voûte),
     *     periodiqueS (choc toutes les N s : machine voisine), chocPv, chocsA [s] (chocs à des instants donnés),
     *     oscPct, oscPeriode (débit réel qui oscille)
     */
    function trace(m, jour, heure, dureeS, o) {
        o = Object.assign({ sp: 80, ffReel: 300, ffDepart: 298, haut: 28, bas: 8, stops: [], bruitArretG: 1.5, deriveArretGmin: 0, picRecharge: 140,
            chocsParHeure: 0, stabilisation: 8, resetFF: false, decalageZeroKg: 0, graine: 1, refilKgS: 1.6, refilIncomplet: 0, fuite: null, blocages: [],
            periodiqueS: 0, chocPv: 0, chocsA: [], oscPct: 0, oscPeriode: 90 }, o);
        let graine = o.graine * 7919 + jour * 104729 + heure;
        const rnd = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647 - 0.5; };
        const t0 = debut(jour, heure);
        const lignes = [ENTETE.concat([`SW: V1.1 Rev3`, `SN: ${m.sn}`, `DEVICE_ID: ${m.dev}`, 'TRACE_VER: 1.1']).join('\t')];
        const ev = { arrets: [], reprises: [], fin: t0 + dureeS * 1000, vidangeFin: null, remplissages: [] };
        let nw = o.haut - 2 + rnd() * 2, ff = o.ffDepart, gain = 100, phase = 'grav', tPhase = 0, enArret = false, chocJusqua = -1, vide = false;
        let cible = o.haut, fuiteJusqua = -1;
        for (let s = 0; s < dureeS; s++) {
            const t = t0 + s * 1000;
            const arret = o.stops.find(([a, d]) => s >= a && s < a + d);
            if (arret && !enArret) { enArret = true; ev.arrets.push(t); }
            if (!arret && enArret) {
                enArret = false; ev.reprises.push(t); gain = 90;
                if (o.resetFF) ff = o.ffDepart * (0.93 + rnd() * 0.02);
            }
            // Vidange : la vis tourne jusqu'à la trémie vide (sans recharge), puis arrêt
            const enVidange = o.vidange && s >= o.vidange.t;
            if (enVidange && !vide && nw <= o.vidange.residuKg) { vide = true; ev.vidangeFin = t; }
            const marche = !enArret && !vide;
            // Recharge : choc PERT 2 s, REFIL jusqu'au niveau haut, stabilisation volumétrique
            if (!enVidange && marche && phase === 'grav' && nw < o.bas) { phase = 'pert'; tPhase = s; }
            if (phase === 'pert' && s - tPhase >= 2) {
                phase = 'refil'; tPhase = s; ev.remplissages.push(s);
                cible = o.refilIncomplet && rnd() + 0.5 < o.refilIncomplet ? o.bas + (o.haut - o.bas) * 0.45 : o.haut;
            }
            if (phase === 'refil' && nw >= cible) { phase = 'stab'; tPhase = s; gain = 15; if (o.fuite) fuiteJusqua = s + o.fuite.dureeS; }
            if (phase === 'stab' && s - tPhase >= o.stabilisation) phase = 'grav';
            // Chocs mécaniques : aléatoires, périodiques (machine voisine) ou à des instants donnés
            if (marche && phase === 'grav' && o.chocsParHeure && rnd() + 0.5 < o.chocsParHeure / 3600) chocJusqua = s + 2;
            if (marche && phase === 'grav' && o.periodiqueS && s > 0 && s % o.periodiqueS === 0) chocJusqua = s + 2;
            if (marche && o.chocsA.includes(s)) chocJusqua = s + 2;
            const choc = s < chocJusqua;
            const bloque = marche && phase === 'grav' && o.blocages.some(([a, d]) => s >= a && s < a + d);
            const fuit = marche && s < fuiteJusqua;
            const PERT = phase === 'pert' || choc ? 1 : 0, REFIL = phase === 'refil' ? 1 : 0;
            const DENA = marche ? 1 : 0;
            const GRAV = DENA && phase === 'grav' && !choc ? 1 : 0;
            if (DENA && GRAV) { ff += (o.ffReel - ff) * 0.004; gain = Math.min(100, gain + 3); }
            const osc = GRAV && o.oscPct ? 1 + o.oscPct / 100 * Math.sin(2 * Math.PI * s / o.oscPeriode) : 1;
            // Fuite : le KCM voit moins de perte de poids, il accélère (surdosage réel)
            const accel = fuit && GRAV ? 1 + Math.min(0.5, o.fuite.kgS * 3600 / o.sp * 0.5) : 1;
            const drv = DENA ? (bloque ? 100 : Math.min(100, (o.sp / (GRAV ? o.ffReel : ff)) * 100 * (1 + rnd() * 0.01) * accel)) : 0;
            const reel = DENA && !bloque ? (drv / 100) * o.ffReel * osc : 0;
            if (REFIL) nw += o.refilKgS;
            else if (DENA) nw -= reel / 3600;
            else nw += o.deriveArretGmin / 60000; // fuite ou apport à l'arrêt (poids réel qui bouge)
            let lu = nw + o.decalageZeroKg + rnd() * 0.0016;
            if (fuit) nw += o.fuite.kgS;
            if (!DENA) lu += rnd() * o.bruitArretG / 1000 * 3.46;
            if (o.frottement && DENA && GRAV && s >= o.frottement.de) lu += o.frottement.amp * ((s % o.frottement.periode) / o.frottement.periode - 0.5);
            const pv = PERT ? (choc ? (o.chocPv || 250 + (rnd() + 0.5) * 70) + rnd() * 10 : o.picRecharge + rnd() * 20) : REFIL ? 120 : phase === 'stab' ? 50 : 11 + rnd() * 4;
            const vu = fuit ? Math.max(0, reel - o.fuite.kgS * 3600) : reel; // débit déduit de la perte de poids
            const mf = DENA ? (GRAV ? vu * (1 + rnd() * 0.004) : o.sp) : 0;
            const mdu = DENA ? (REFIL ? '0247' : '0207') : (REFIL ? '0047' : '0007');
            lignes.push([tsTxt(t, true), (DENA ? o.sp : o.sp).toFixed(6), mf.toFixed(6), drv.toFixed(2), (DENA ? 16 + drv * 0.3 : 0).toFixed(6), mdu,
                lu.toFixed(6), ff.toFixed(6), gain.toFixed(6), pv.toFixed(6), '0.000000', '0.000000', PERT, REFIL, GRAV, DENA, 0].join('\t'));
            if (vide && ev.vidangeFin && t - ev.vidangeFin > 150000) break;
        }
        return { nom: `Trace_2026${p2(11)}${p2(jour)}T${p2(heure)}0000_LWF.txt`, texte: lignes.join('\r\n'), ev, t0 };
    }

    /** History : démarrages, arrêts, tares, calibrations, vidanges et alarmes, triés par date. */
    function history(m, traces, extras) {
        const L = [];
        const at = (ms, txt) => L.push([ms, `${tsTxt(ms)}\t${txt}`]);
        traces.forEach((tr, k) => {
            if (k === 0) at(tr.t0 - 600000, `*-*-* KCM-III START UP (SW: V1.1 Rev3) *-*-*`);
            at(tr.t0 - 2000, 'CommandStatus\t16\tSTART & CLR ALARMS\tby DIO');
            at(tr.t0 - 2000, 'CommandStatus\t128\tCHANGE TO GRAV MODE\tby DIO');
            at(tr.t0 - 1000, 'StartedBy\t5\tStart Input\tby System');
            tr.ev.arrets.forEach((a, i) => {
                at(a, `CommandStatus\t8\tSTOP & CLR ALARMS\tby ${m.arretLocal ? 'Local' : 'DIO'}`);
                at(a, m.arretLocal ? 'StoppedBy\t1\tStop Key\tby Local' : `StoppedBy\t${m.zeroSp && i % 4 === 3 ? '7\tZero SP' : '5\tStop Input'}\tby System`);
            });
            tr.ev.reprises.forEach(r => { at(r, 'CommandStatus\t16\tSTART & CLR ALARMS\tby DIO'); at(r + 1000, 'StartedBy\t5\tStart Input\tby System'); });
            if (tr.vidange) {
                at(tr.t0 + tr.vidange.t * 1000, 'CommandStatus\t2048\tEMPTY FEEDER\tby HPORT1');
                at(tr.t0 + tr.vidange.t * 1000 + 1000, 'StartedBy\t8\tEmptying\tby System');
                if (tr.ev.vidangeFin) {
                    at(tr.ev.vidangeFin, 'StoppedBy\t8\tEmptying\tby System');
                    at(tr.ev.vidangeFin, 'PENDING ALARM\t56\tNETWT < LIMIT');
                    at(tr.ev.vidangeFin + 2000, 'RESET PENDING ALARM\t56\tNETWT < LIMIT');
                }
            }
        });
        (extras || []).forEach(([ms, txt]) => at(ms, txt));
        L.sort((a, b) => a[0] - b[0]);
        return { nom: `History_2026${p2(11)}${p2(28)}T070000.txt`, texte: [`HW:  KCM-III-S2\tSN: ${m.sn}`].concat(L.map(x => x[1])).join('\r\n') };
    }
    const tare = (jour, h, kg) => [[debut(jour, h) - 900000, 'CommandStatus\t512\tTARE\tby Local'], [debut(jour, h) - 898000, `TareWeight\t${kg.toFixed(6)}\tkg\tby System`]];
    const calib = (jour, h, corr, iff, opts) => {
        const t = debut(jour, h) - 3600000, r = [[t, 'CommandStatus\t1024\tCALIB FF\tby Local'], [t, 'StartedBy\t10\tCalib\tby System']];
        if (opts && opts.ignore) r.push([t, 'NEW ALARM\t42\tSTART IGNORED']);
        r.push([t + 90000, `CalibCorrLimit\t${corr.toFixed(6)}\t%\tby System`], [t + 90000, `InitialFeedFact\t${iff.toFixed(6)}\tkg/h\tby System`],
            [t + 95000, `CalibMatFed\t${(iff ? 1.7 : 0).toFixed(6)}\tkg\tby System`], [t + 95000, 'StoppedBy\t10\tCalib\tby System']);
        if (opts && opts.ffTol) r.push([t + 100000, 'PENDING ALARM\t52\tFF TOLERANCE'], [t + 130000, 'NEW ALARM (TIMED)\t52\tFF TOLERANCE']);
        if (opts && opts.forceIff) r.push([t + 200000, `InitialFeedFact\t${opts.forceIff.toFixed(6)}\tkg/h\tby HPORT1`], [t + 205000, 'CommandStatus\t2\tCLR ALARMS\tby HPORT1'], [t + 205000, 'RESET PENDING ALARM\t52\tFF TOLERANCE']);
        return r;
    };
    const alarme = (jour, h, min, code, nom, timed) => {
        const t = debut(jour, h) + min * 60000;
        return timed ? [[t, `PENDING ALARM\t${code}\t${nom}`], [t + 30000, `NEW ALARM (TIMED)\t${code}\t${nom}`], [t + 60000, `RESET PENDING ALARM\t${code}\t${nom}`]]
            : [[t, `PENDING ALARM\t${code}\t${nom}`], [t + 8000, `RESET PENDING ALARM\t${code}\t${nom}`]];
    };

    /** Les 23 machines : [id, cas, construction]. */
    const SCENARIOS = [
        ['E01', 'Machine saine (référence)', (m) => {
            const T = [trace(m, 24, 6, 5400, { sp: 85, stops: [[1700, 40]] }), trace(m, 26, 6, 5400, { sp: 82, stops: [[2100, 35]], graine: 2 })];
            return { T, H: history(m, T, [...tare(2, 6, 6.402), ...calib(2, 6, 93.4, 299)]), catch: [[20, 10.0, 10.02, 'contrôle annuel']] };
        }],
        ['E02', 'Machine saine', (m) => { const T = [trace(m, 25, 7, 5400, { sp: 60, ffReel: 240, ffDepart: 238, stops: [[2500, 50]] })]; return { T, H: history(m, T, [...tare(3, 6, 5.981), ...calib(3, 6, 91.2, 239)]) }; }],
        ['E05', 'Machine saine', (m) => { const T = [trace(m, 25, 8, 5400, { sp: 110, ffReel: 380, ffDepart: 377, stops: [[900, 30]] })]; return { T, H: history(m, T, [...tare(5, 6, 7.214), ...calib(5, 6, 95.0, 379)]) }; }],
        ['E09', 'Machine saine', (m) => { const T = [trace(m, 26, 9, 5400, { sp: 45, ffReel: 160, ffDepart: 159, haut: 18, bas: 6 })]; return { T, H: history(m, T, [...tare(6, 6, 4.530), ...calib(6, 6, 92.1, 159)]) }; }],
        ['E21', 'Machine saine (zone 2)', (m) => { const T = [trace(m, 26, 10, 5400, { sp: 95, ffReel: 320, ffDepart: 318, stops: [[1200, 45]] })]; return { T, H: history(m, T, [...tare(7, 6, 6.880), ...calib(7, 6, 94.3, 319)]) }; }],
        ['E24', 'Machine saine (zone 2)', (m) => { const T = [trace(m, 27, 6, 5400, { sp: 70, ffReel: 250, ffDepart: 249 })]; return { T, H: history(m, T, [...tare(8, 6, 6.112), ...calib(8, 6, 90.6, 249)]) }; }],
        ['E03', 'Frottement / point dur sur la balance (D1)', (m) => {
            const o = { sp: 75, haut: 16, bas: 8, frottement: { de: 300, amp: 0.9, periode: 80 }, stops: [[2000, 40]] };
            const T = [trace(m, 23, 6, 5400, o), trace(m, 27, 6, 5400, Object.assign({}, o, { graine: 3 }))];
            return { T, H: history(m, T, [...tare(4, 6, 6.330), ...calib(22, 6, 81.2, 296)]) };
        }],
        ['E07', 'Vibrations à l\'arrêt qui augmentent depuis 2 semaines (D2)', (m) => {
            const T = [];
            // Arrêts opérateur de plus de 5 min (relevés à l'arrêt), le bruit augmente de jour en jour
            [3, 4, 6, 7, 9, 10, 12, 13, 15, 16].forEach((j, k) => T.push(trace(m, j, 7, 2400, { sp: 65, stops: [[300, 310], [1000, 310], [1700, 310]], bruitArretG: 14 + k * 13, graine: k + 1 })));
            return { T, H: history(m, T, [...tare(2, 6, 6.051), ...calib(2, 6, 92.8, 299)]) };
        }],
        ['E10', 'Dérive du capteur à l\'arrêt (D2)', (m) => {
            const o = { sp: 80, stops: [[1000, 320], [2400, 320]], deriveArretGmin: -34 };
            const T = [trace(m, 25, 6, 5400, o), trace(m, 27, 6, 5400, Object.assign({}, o, { graine: 4 }))];
            return { T, H: history(m, T, [...tare(10, 6, 6.505), ...calib(10, 6, 91.0, 299)]) };
        }],
        ['E12', 'Zéro après vidange qui dérive, puis tare ratée (D4)', (m) => {
            const v = (dec, g) => ({ sp: 120, haut: 14, bas: 6, vidange: { t: 1500, residuKg: 0.05 }, decalageZeroKg: dec, graine: g });
            const T = [trace(m, 4, 6, 3000, v(0.03, 1)), trace(m, 9, 6, 3000, v(0.11, 2)), trace(m, 15, 6, 3000, v(0.23, 3)), trace(m, 22, 6, 3000, v(-0.14, 4))];
            T.forEach(t => { t.vidange = { t: 1500 }; });
            return { T, H: history(m, T, [...tare(1, 6, 6.402), ...tare(21, 6, 6.758), ...calib(1, 6, 92.0, 299)]), catch: [[23, 12.0, 12.07, 'après nettoyage trémie']] };
        }],
        ['E15', 'Chocs au rechargement et surcharges de balance (D5)', (m) => {
            const o = { sp: 95, picRecharge: 285, chocsParHeure: 8, haut: 24, bas: 10 };
            const T = [trace(m, 24, 6, 5400, o), trace(m, 27, 6, 5400, Object.assign({}, o, { graine: 5 }))];
            return { T, H: history(m, T, [...tare(11, 6, 6.990), ...calib(11, 6, 90.2, 299), ...alarme(24, 6, 12, 53, 'SCALE OVERRANGE'), ...alarme(24, 6, 41, 53, 'SCALE OVERRANGE'), ...alarme(27, 6, 18, 53, 'SCALE OVERRANGE'), ...alarme(27, 6, 50, 53, 'SCALE OVERRANGE', true)]) };
        }],
        ['E22', 'Calibration ratée et justesse hors tolérance (D3)', (m) => {
            const T = [trace(m, 26, 6, 5400, { sp: 88, ffReel: 345, ffDepart: 312, stops: [[2200, 40]] })];
            return { T, H: history(m, T, [...tare(12, 6, 6.640), ...calib(12, 6, 90.4, 306), ...calib(25, 8, 72.6, 0, { ffTol: true, ignore: true, forceIff: 310 }), ...alarme(26, 6, 25, 52, 'FF TOLERANCE', true), ...alarme(26, 6, 48, 52, 'FF TOLERANCE')]),
                catch: [[10, 10.0, 10.04, 'contrôle mensuel'], [26, 11.5, 11.66, 'après calibration ratée']] };
        }],
        ['E25', 'Micro-arrêts de la ligne aval, réglage perdu au redémarrage (P2)', (m) => {
            const stops = []; for (let t = 200; t < 3400; t += 260) stops.push([t, 20 + (t % 3) * 15]);
            const T = [trace(m, 27, 6, 5400, { sp: 70, stops, resetFF: true })];
            return { T, H: history(m, T, [...tare(13, 6, 6.210), ...calib(13, 6, 92.5, 299)]) };
        }],
        ['E27', 'Vis surdimensionnée pour le débit demandé (P1)', (m) => { const T = [trace(m, 26, 7, 5400, { sp: 20, ffReel: 880, ffDepart: 875, haut: 30, bas: 10 })]; return { T, H: history(m, T, [...tare(14, 6, 9.120), ...calib(14, 6, 93.0, 878)]) }; }],
        ['E28', 'Taux gravimétrique faible : recharges trop fréquentes (P3, R1)', (m) => { const T = [trace(m, 27, 7, 5400, { sp: 110, haut: 12, bas: 8, stabilisation: 50 })]; return { T, H: history(m, T, [...tare(15, 6, 6.330), ...calib(15, 6, 91.7, 299)]) }; }],
        ['E04', 'Remplissages lents et incomplets (R1)', (m) => {
            const o = { sp: 90, refilKgS: 0.35, refilIncomplet: 0.45, graine: 6 };
            const T = [trace(m, 25, 6, 5400, o), trace(m, 27, 6, 5400, Object.assign({}, o, { graine: 7 }))];
            return { T, H: history(m, T, [...tare(17, 6, 6.280), ...calib(17, 6, 92.6, 299), [debut(27, 6) + 1800000, 'NEW ALARM\t57\tREFILL EXPIRED']]) };
        }],
        ['E06', 'Produit qui continue d\'entrer après le remplissage (R2, R3)', (m) => {
            const o = { sp: 80, fuite: { kgS: 0.06, dureeS: 25 }, graine: 8 };
            const T = [trace(m, 26, 6, 5400, o), trace(m, 27, 8, 5400, Object.assign({}, o, { graine: 9 }))];
            return { T, H: history(m, T, [...tare(18, 6, 6.150), ...calib(18, 6, 93.1, 299)]) };
        }],
        ['E08', 'Voûte : la vis tourne sans débiter (P6)', (m) => {
            const T = [trace(m, 26, 7, 5400, { sp: 75, blocages: [[600, 45], [1500, 70], [2700, 95]], graine: 10 })];
            return { T, H: history(m, T, [...tare(19, 6, 6.090), ...calib(19, 6, 92.0, 299), ...alarme(26, 7, 26, 44, 'MASSFLOW LOW'), ...alarme(26, 7, 46, 44, 'MASSFLOW LOW')]) };
        }],
        ['E11', 'Vis qui s\'encrasse : feed factor en baisse, moteur près du maximum (P5, P7)', (m) => {
            const T = [[2, 300], [9, 288], [16, 274], [23, 255]].map(([j, ff], k) => trace(m, j, 6, 5400, { sp: 235, ffReel: ff, ffDepart: ff, graine: 11 + k }));
            return { T, H: history(m, T, [...tare(1, 5, 6.360), ...calib(1, 5, 93.8, 300)]) };
        }],
        ['E13', 'Ses remplissages perturbent la machine voisine E14', (m) => {
            const T = [trace(m, 26, 8, 5400, { sp: 120, graine: 13 })];
            return { T, H: history(m, T, [...tare(20, 6, 6.420), ...calib(20, 6, 92.4, 299)]) };
        }],
        ['E14', 'Perturbée par les remplissages de E13 (perturbations croisées)', (m) => {
            // Mêmes réglages et même graine que E13 : on retrouve les instants de ses remplissages
            const ref = trace({ sn: 'x', dev: '13' }, 26, 8, 5400, { sp: 120, graine: 13 });
            const chocsA = ref.ev.remplissages.map(t => t + 3);
            const T = [trace(m, 26, 8, 5400, { sp: 70, ffReel: 250, ffDepart: 249, chocsA, chocPv: 180, graine: 14 })];
            return { T, H: history(m, T, [...tare(20, 7, 6.010), ...calib(20, 7, 91.9, 249)]) };
        }],
        ['E16', 'Vibrations périodiques d\'une machine voisine, précision dégradée (P4, P8)', (m) => {
            const o = { sp: 85, periodiqueS: 240, chocPv: 170, oscPct: 6, oscPeriode: 90, graine: 16 };
            const T = [trace(m, 25, 9, 5400, o), trace(m, 27, 9, 5400, Object.assign({}, o, { graine: 17 }))];
            return { T, H: history(m, T, [...tare(21, 7, 6.560), ...calib(21, 7, 92.2, 299)]) };
        }],
        ['E30', 'History seul : défaut codeur moteur et coupures secteur', (m) => {
            const ex = [[debut(20, 5), '*-*-* KCM-III START UP (SW: V1.1 Rev3) *-*-*'], [debut(20, 5) + 4000, 'NEW ALARM\t49\tRESETWHILERUNNING'],
                [debut(24, 5), '*-*-* KCM-III START UP (SW: V1.1 Rev3) *-*-*'], [debut(24, 5) + 4000, 'NEW ALARM\t49\tRESETWHILERUNNING'],
                [debut(25, 9), 'CommandStatus\t8\tSTOP & CLR ALARMS\tby System'], [debut(25, 9), 'StoppedBy\t20\tMDU Alarm\tby System'], [debut(25, 9), 'NEW ALARM\t16\tMDU NO ENCODER'],
                [debut(27, 14), 'CommandStatus\t8\tSTOP & CLR ALARMS\tby System'], [debut(27, 14), 'StoppedBy\t20\tMDU Alarm\tby System'], [debut(27, 14), 'NEW ALARM\t16\tMDU NO ENCODER'],
                ...alarme(26, 10, 5, 61, 'LOW ADAPT GAIN', true), [debut(26, 11), 'NEW ALARM\t57\tREFILL EXPIRED'], ...tare(16, 6, 6.450), ...calib(16, 6, 91.3, 299)];
            return { T: [], H: history(m, [], ex) };
        }]
    ];

    /** Fichiers prêts pour commitCandidates + CatchTests de démonstration. */
    function construire() {
        const fichiers = [], catches = {}, cas = {};
        for (const [id, libelle, fab] of SCENARIOS) {
            const m = { id, sn: 'DEMO' + id.slice(1).padStart(7, '0'), dev: String(+id.slice(1)), zeroSp: id === 'E25', arretLocal: id === 'E07' };
            const r = fab(m);
            cas[id] = libelle;
            r.T.forEach(t => fichiers.push({ name: t.nom, relPath: `${id}/${t.nom}`, texte: t.texte, kind: 'trace', tube: id }));
            fichiers.push({ name: r.H.nom, relPath: `${id}/${r.H.nom}`, texte: r.H.texte, kind: 'history', tube: id });
            if (r.catch) catches[id] = r.catch.map(([j, ref, kcm, note], k) => ({ tube: id, ts: Date.UTC(2026, 10, j, 9, 30) + k, date: `${p2(j)}/11/2026 09:30`, refKg: ref, kcmKg: kcm, errPct: (kcm - ref) / ref * 100, dureeMin: 5, note, user: 'démo' }));
        }
        return { fichiers, catches, cas };
    }
    return { construire, SCENARIOS };
})();

/** Charge le parc de démonstration dans l'app (mode local). */
async function chargerDemoParc() {
    busy.start('Préparation du parc de démonstration…');
    try {
        await sleep(0);
        const { fichiers, catches, cas } = DEMO_PARC.construire();
        app.demoCas = cas;
        for (const f of fichiers) {
            const slot = app.fleet[f.tube];
            if (f.kind === 'trace') {
                const p = KCM.parseTrace(f.texte, f.name);
                const item = { name: f.name, path: f.relPath, demo: true, rows: p.rows, meta: p.meta, lazy: false, size: f.texte.length };
                computeTraceSummary(item);
                // Les traces non affichées gardent leur synthèse mais libèrent leurs lignes
                slot.traces.push(item);
            } else {
                slot.histories.push({ name: f.name, path: f.relPath, demo: true, size: f.texte.length, parsed: KCM.parseHistory(f.texte, f.name) });
            }
        }
        Object.assign(app.catchTests, catches);
        for (const id of KCM.MACHINE_IDS) {
            const slot = app.fleet[id];
            if (!slotHasFiles(slot)) continue;
            // Réglages LWF_Settings fictifs : valeurs communes au parc, quelques machines déréglées (E12, E16, E22)
            const n = +id.slice(1), v = (x) => ({ Value: [String(x)] });
            const R = { FeederName: v('Doseur ' + id), IP: v(((192 << 24) >>> 0) + (168 << 16) + (1 << 8) + 100 + n), NM: v(4294967040),
                TareWeight: v((6 + n * 0.031).toFixed(3)), ScaleSpan: v((1.02 + n * 0.0013).toFixed(4)), InitialFeedFact: v(299 + n % 5),
                MassflowFiltLen: v(id === 'E12' ? 32 : 8), ControlType: v(id === 'E22' ? 2 : 1), AdaptTuning: v(1), AdaptGain: v(id === 'E12' ? 20 : 50),
                MassflowLowLim: v(10), MassflowHiLim: v(id === 'E16' ? 25 : 10), DrvCmdHiLimit: v(100), FeedFactAlrmLim: v(10), SampleTime: v(100) };
            const texte = JSON.stringify(R);
            slot.reglages = [{ name: 'LWF_Settings.json', path: `${id}/LWF_Settings.json`, demo: true, size: texte.length, parsed: KCM.parseReglages(texte, 'LWF_Settings.json') }];
            KCM.sortFilesNewestFirst(slot.traces);
            await loadTubeHistories(slot);
            refreshTubeSummary(slot);
            await sleep(0);
        }
        const b = $('bandeau-demo');
        if (b) b.hidden = false;
    } finally { busy.end(); }
}

/** Retire toutes les données de démonstration. */
function effacerDemo() {
    for (const id of KCM.MACHINE_IDS) {
        const slot = app.fleet[id];
        const avant = slot.traces.length + slot.histories.length;
        slot.traces = slot.traces.filter(t => !t.demo);
        slot.reglages = (slot.reglages || []).filter(r => !r.demo);
        slot.histories = slot.histories.filter(h => !h.demo);
        if (avant !== slot.traces.length + slot.histories.length) {
            slot.histMerged = null; slot.histAnalysis = null; slot.tubeSummary = null; slot.activeTraceIdx = 0;
            if (slotHasFiles(slot)) refreshTubeSummary(slot);
        }
        if (app.catchTests[id]) app.catchTests[id] = app.catchTests[id].filter(c => c.user !== 'démo');
    }
    app.demoCas = null;
    const b = $('bandeau-demo'); if (b) b.hidden = true;
    renderFleetUI();
    selectMachine(app.activeMachineId);
    showToast('Données de démonstration retirées.');
}
