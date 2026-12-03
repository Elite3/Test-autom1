'use strict';
// =====================================================================
// REMPLISSAGES ET RÉGULATION (recommandations Coperion)
// ---------------------------------------------------------------------
// - vue « Remplissages » de la machine active (trace affichée) : mesures clés, cycles, perturbations ;
// - « Plan d'intervention » en tête du diagnostic : actions des constats, sans doublon ;
// - synoptique : tableau Remplissages et régulation du parc + perturbations croisées entre doseurs.
// Les calculs sont dans ktron-core.js (refillStats, precisionStats, drvCentile, pertStats,
// fleetCrossDisturbances, actionPlan) ; ce fichier ne fait que l'affichage.
// =====================================================================

const REMPL_LIGNES_MAX = 200;

/** Classe d'état d'un remplissage (durée, incomplet, retour, montée de poids). */
function etatRemplissage(r, R) {
    if (r.enCours) return ['cours', 'En cours en fin de fichier'];
    if (r.sansPrise) return ['nok', 'Sans prise de poids'];
    const lent = r.durSec > TH.REFILL_DUR_CRIT || r.retourSec === -1;
    const incomplet = R.pleinKg > 0 && Number.isFinite(r.nwEnd) && r.nwEnd < R.pleinKg * TH.REFILL_INCOMPLET_PCT / 100;
    const fuite = Number.isFinite(r.monteeKg) && r.monteeKg > Math.max(TH.FUITE_KG, TH.FUITE_PART_AJOUT * Math.max(0, r.nwEnd - r.nwStart));
    if (fuite) return ['nok', 'Produit qui continue d\'entrer'];
    if (lent) return ['nok', r.retourSec === -1 ? 'Pas de retour à la consigne' : 'Très lent'];
    if (incomplet) return ['res', 'Incomplet'];
    if (r.durSec > TH.REFILL_DUR_WARN || (r.retourSec != null && r.retourSec > TH.RETOUR_WARN_SEC)) return ['res', 'Lent'];
    return ['ok', 'Normal'];
}

function renderRemplissages() {
    if (!$('view-remplissages')) return;
    const an = app.analysis, S = an ? an.summary : null;
    // Trace affichée : statistiques sur tous ses cycles (la synthèse enregistrée n'en garde que les plus récents)
    const SA = S ? Object.assign({}, S, { refills: an.refillsRec || S.refills, pertList: an.pertListAll || S.pertList }) : null;
    const R = KCM.refillStats(SA), P = KCM.precisionStats(S), Q = KCM.pertStats(SA);
    const p95 = KCM.drvCentile(S, 0.95);
    const cls = (v, w, c) => (v == null ? null : v > c ? 'nok' : v > w ? 'res' : 'ok');
    const lib = { ok: 'Conforme', res: 'À surveiller', nok: 'Critique' };
    const kpi = (id, val, c, sous) => mesure(id, val, id + '-sub', c, c ? lib[c] : '', sous);
    if (!S) {
        ['rk-perh', 'rk-dur', 'rk-depart', 'rk-retour', 'rk-prec', 'rk-p95'].forEach(k => { $(k).textContent = '-'; $(k + '-sub').textContent = 'pas de trace'; });
    } else {
        kpi('rk-perh', fx(R.perH, 1) + (R.perH == null ? '' : unite('/h')), cls(R.perH, TH.REFILL_PER_H_MAX, TH.REFILL_PER_H_MAX * 1.5),
            R.perH == null ? `${nb(R.n, 'remplissage')} ; il faut 30 min de marche` : `${nb(S.refilsMarche, 'remplissage')} en marche, ${fx(R.volPct, 1)} % du temps en volumétrique ; max ${TH.REFILL_PER_H_MAX}/h`);
        kpi('rk-dur', R.durMed == null ? '-' : fx(R.durMed, 0) + unite('s'), cls(R.durMed, TH.REFILL_DUR_WARN, TH.REFILL_DUR_CRIT),
            R.durMed == null ? 'aucun remplissage' : `max ${fx(R.durMax, 0)} s ; viser 6 à 10 s, alerte au-delà de ${TH.REFILL_DUR_WARN} s`);
        const cDep = R.departMedPct == null ? null : R.departMedPct < TH.REFILL_START_MIN_PCT ? 'res' : (R.incompletPart || 0) > TH.REFILL_INCOMPLET_PART ? 'res' : 'ok';
        kpi('rk-depart', R.departMedPct == null ? '-' : fx(R.departMedPct, 0) + unite('%'), cDep,
            R.departMedPct == null ? 'aucun remplissage' : `du plein observé (${fx(R.pleinKg, 1)} kg) ; ${nb(R.incomplets, 'incomplet', 'incomplets', 'aucun incomplet')}`);
        kpi('rk-retour', R.retourMed == null ? '-' : (R.retourMed > TH.RETOUR_MAX_SEC ? '> ' + TH.RETOUR_MAX_SEC : fx(R.retourMed, 0)) + unite('s'), cls(R.retourMed, TH.RETOUR_WARN_SEC, TH.RETOUR_MAX_SEC),
            R.retourMesures ? `médiane ; ${nb(R.retourLents, 'retour lent', 'retours lents', 'aucun retour lent')} sur ${R.retourMesures}` : 'non mesuré');
        kpi('rk-prec', P.deuxSigmaPct == null ? '-' : '±' + fx(P.deuxSigmaPct, 2) + unite('%'), P.n >= TH.PREC_MIN_FENETRES ? cls(P.deuxSigmaPct, TH.PREC_2S_WARN, TH.PREC_2S_CRIT) : null,
            P.n ? `2σ sur ${nb(P.n, 'fenêtre')} de ${TH.PREC_FENETRE_SEC} s${P.n < TH.PREC_MIN_FENETRES ? ` (${TH.PREC_MIN_FENETRES} requises)` : ''}` : 'aucune fenêtre stable');
        kpi('rk-p95', p95 == null ? '-' : fx(p95, 0) + unite('%'), cls(p95, TH.DRV_P95_WARN, TH.DRV_P95_CRIT),
            p95 == null ? 'pas assez de marche' : `95 % du temps sous cette commande${S.blocEpisodes ? ` ; ${nb(S.blocEpisodes, 'blocage', 'blocages')}` : ''}`);
    }
    const tr = curSlot().traces[curSlot().activeTraceIdx];
    $('rempl-resume').textContent = !S ? 'Aucune trace chargée' : tr ? `Trace affichée : ${tr.name}` : 'Trace affichée';

    // Cycles de remplissage (trace affichée)
    const L = (an && an.refills) || [];
    $('rempl-count').textContent = nb(L.length, 'remplissage');
    const tb = $('rempl-tbody');
    if (!L.length) tb.innerHTML = `<tr><td colspan="9"><p class="vide">${S ? 'Aucun remplissage dans cette trace.' : 'Chargez une trace pour voir les remplissages.'}</p></td></tr>`;
    else {
        const lignes = L.slice(-REMPL_LIGNES_MAX).reverse();
        tb.innerHTML = lignes.map(r => {
            const [c, l] = etatRemplissage(r, R);
            return `<tr>
                <td data-l="Début" class="mono">${esc(r.time)}</td>
                <td data-l="Durée" class="num">${fx(r.durSec, 0)}${unite('s')}</td>
                <td data-l="Poids" class="num">${fx(r.nwStart, 1)} → ${fx(r.nwEnd, 1)}${unite('kg')}</td>
                <td data-l="Retour consigne" class="num">${r.retourSec == null ? '-' : r.retourSec === -1 ? '> ' + TH.RETOUR_MAX_SEC + unite('s') : fx(r.retourSec, 0) + unite('s')}</td>
                <td data-l="Écart débit après" class="num">${Number.isFinite(r.ecartPct) ? sgn(r.ecartPct, 1) + unite('%') : '-'}</td>
                <td data-l="Saut de commande" class="num">${Number.isFinite(r.sautPct) ? sgn(r.sautPct, 1) + unite('%') : '-'}</td>
                <td data-l="Poids qui remonte" class="num">${Number.isFinite(r.monteeKg) ? fx(r.monteeKg, 3) + unite('kg') : '-'}</td>
                <td data-l="État">${etat(c, l)}</td>
                <td class="action"><button class="btn petit discret" type="button" onclick="zoomAroundIndex(${r.idx})" aria-label="Voir le remplissage de ${esc(r.time)} sur l'oscilloscope">Voir</button></td>
            </tr>`;
        }).join('');
    }
    $('rempl-trunc').hidden = !(L.length > REMPL_LIGNES_MAX);
    $('rempl-trunc').textContent = `Seuls les ${REMPL_LIGNES_MAX} remplissages les plus récents sont listés.`;

    // Perturbations, grille Coperion
    const box = $('rempl-pert');
    box.innerHTML = !S ? '<p class="vide">Pas de trace.</p>' : `<dl class="valeurs">
        <dt>À l'arrivée du produit (normal)</dt><dd>${NB_FR(Q.remplissage, 0)}</dd>
        <dt>Juste après un remplissage</dt><dd>${NB_FR(Q.apres, 0)}${Q.apresPart != null ? ` <span class="attenue">(${fx(Q.apresPart, 0)} % des autres)</span>` : ''}</dd>
        <dt>Isolées</dt><dd>${NB_FR(Q.isolees, 0)}</dd>
        <dt>Doseur à l'arrêt</dt><dd>${NB_FR(Q.arret, 0)}</dd>
        <dt>Rythme régulier</dt><dd>${Q.periodique ? etat('res', 'environ toutes les ' + KCM.fmtDuration(Math.round(Q.periodeSec))) : 'non'}</dd>
    </dl>
    <p class="attenue">${Q.periodique ? 'Un rythme régulier évoque une machine voisine (vibreur, cycle de presse, dépoussiérage).'
        : Q.apresSignificatif ? `Beaucoup plus de perturbations suivent les remplissages que le hasard (${fx(Q.apresAttendu, 0)} %) : évent, vanne, dépoussiérage.`
            : Q.isolees ? 'Une perturbation isolée est un choc ponctuel (opérateur, porte, chariot).'
                : 'Aucune perturbation en dehors de l\'arrivée normale du produit.'}</p>`;
    drawRemplissages();
}

function drawRemplissages() {
    if (app.activeTab !== 'remplissages') return;
    const an = app.analysis, L = ((an && an.refills) || []).filter(r => !r.enCours);
    const R = KCM.refillStats(an ? Object.assign({}, an.summary, { refills: an.refillsRec || an.summary.refills }) : null);
    drawTimeChart('canvas-rempl', [
        { points: L.map(r => [r.tStart, r.durSec, etatRemplissage(r, R)[0] === 'ok' ? null : etatRemplissage(r, R)[0]]), couleur: 'cours', rayon: 3 },
        { points: R.pleinKg > 0 ? L.filter(r => Number.isFinite(r.nwStart)).map(r => [r.tStart, r.nwStart / R.pleinKg * 100]) : [], couleur: 'texte', axis: 1, rayon: 2 }
    ], { vide: 'Aucun remplissage dans la trace affichée', zero: true, seuils: [{ v: TH.REFILL_DUR_WARN, couleur: 'res' }, { v: TH.REFILL_START_MIN_PCT, axis: 1, couleur: 'discret' }], decimales: 0, serre: true });
}

/** Plan d'intervention en tête du diagnostic. */
function renderPlan() {
    const box = $('plan-box'), sec = $('plan-section');
    if (!box || !sec) return;
    const plan = KCM.actionPlan(app.findings || []);
    sec.hidden = !plan.length;
    $('plan-count').textContent = nb(plan.length, 'action');
    box.innerHTML = plan.map(a => `<li class="${a.sev === 'crit' ? 'nok' : 'res'}">${etat(a.sev === 'crit' ? 'nok' : 'res', a.sev === 'crit' ? 'En premier' : 'Ensuite')}
        <span>${esc(a.action)}${a.metro ? ' <span class="attenue">(contrôle métrologique)</span>' : ''}</span>
        <span class="mono attenue">${esc(a.dets.join(', '))}</span></li>`).join('');
}

/** Tableau du parc + perturbations croisées (synoptique). */
function renderRemplissagesParc(resumes) {
    const tb = $('rempl-parc-tbody');
    if (!tb) return;
    const avec = resumes.filter(s => s.refill);
    tb.innerHTML = !avec.length ? '<tr><td colspan="9"><p class="vide">Pas encore de données : lancez « Analyser le parc ».</p></td></tr>'
        : avec.map(s => {
            const r = s.refill;
            const t = s.ffTendance;
            return `<tr>
                <td data-l="Machine"><span class="mono">${s.id}</span>&nbsp;<span class="attenue">Z${KCM.zoneOf(s.id)}</span></td>
                <td data-l="Remplissages / h" class="num">${r.perH != null ? fx(r.perH, 1) : '-'}</td>
                <td data-l="Durée médiane" class="num">${r.durMed != null ? fx(r.durMed, 0) + unite('s') : '-'}</td>
                <td data-l="Départ" class="num">${r.departMedPct != null ? fx(r.departMedPct, 0) + unite('%') : '-'}</td>
                <td data-l="Incomplets" class="num">${r.incompletPart != null ? fx(r.incompletPart, 0) + unite('%') : '-'}</td>
                <td data-l="Retour consigne" class="num">${r.retourMed == null ? '-' : r.retourMed > TH.RETOUR_MAX_SEC ? '&gt; ' + TH.RETOUR_MAX_SEC + unite('s') : fx(r.retourMed, 0) + unite('s')}</td>
                <td data-l="Précision 2σ" class="num">${s.prec2s != null ? '±' + fx(s.prec2s, 2) + unite('%') : '-'}</td>
                <td data-l="Commande P95" class="num">${s.drvP95 != null ? fx(s.drvP95, 0) + unite('%') : '-'}</td>
                <td data-l="Feed factor" class="num" title="${t ? `sur ${fx(t.jours, 0)} jours, commande ${sgn(t.drvPct, 1, ' %')}` : ''}">${t ? sgn(t.pct, 1) + unite('%') : '-'}</td>
            </tr>`;
        }).join('');

    const croise = KCM.fleetCrossDisturbances(resumes.map(s => ({ tube: s.id, refillTs: s.refillTs || '', pertTs: s.pertTs || '', refillSpans: s.refillSpans, pertSpans: s.pertSpans, tStart: s.tStart, tEnd: s.tEnd })));
    const cb = $('croise-box');
    cb.innerHTML = !croise.length
        ? `<p class="attenue">Aucune perturbation croisée repérée${resumes.length < 2 ? ' (il faut au moins 2 machines analysées sur la même période)' : ''}.</p>`
        : `<ul class="croise">${croise.map(c => `<li>${etat('res', 'À vérifier')}
            <span>Le remplissage de <button class="btn petit discret mono" type="button" onclick="ouvrirRemplissages('${c.source}')">${c.source}</button>
            précède ${c.coincidences} des ${c.pertCible} perturbations de <button class="btn petit discret mono" type="button" onclick="ouvrirRemplissages('${c.cible}')">${c.cible}</button>
            (dans les ${TH.CROISE_FENETRE_SEC} s ; ${Number.isFinite(c.ratio) ? fx(c.ratio, 1) + ' fois' : 'bien'} plus que le hasard).</span></li>`).join('')}</ul>
        <p class="attenue">Causes fréquentes : dépoussiérage ou mise à l'air commun, vibration de la structure, à-coup d'azote. Contrôler les évents et les fixations entre ces doseurs.</p>`;
}

/** Ouvre la vue Remplissages d'une machine une fois ses données chargées (évite d'afficher l'ancienne machine). */
async function ouvrirRemplissages(id) {
    await selectMachine(id);
    switchMainTab('remplissages');
}
