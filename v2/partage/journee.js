/* Feuille de route « 🖨 Ma journée » (v19 AT-F43, AT-F44 : apJourneeModele, apJourneeHtml, mjResponsables_, synQuand_) :
   UN SEUL code, exécuté à l'identique par le navigateur (version à jour, Cockpit) et par le serveur (PDF du matin,
   copié en .gs à la construction). « Le PDF ne peut pas dire autre chose que l'écran. » Aucune dépendance : ni Apps
   Script, ni DOM. CHANTIER_ et INTERVENTIONS_ ne sont lus qu'à l'appel (Apps Script ne garantit pas l'ordre des fichiers).
   La mesure d'un chantier est bâtie sur CHANTIER_.etatCockpit : la feuille et le Cockpit ne peuvent pas se contredire.
   Les dates sont des textes 'AAAA-MM-JJ' ; « aujourd'hui » est toujours passé par l'appelant.
   Les couleurs du papier vivent ici (document neutre, sans charte), jamais dans un domaine. */
var JOURNEE_ = (function () {
  /** Proche : aujourd'hui, demain, après-demain (v19 OUBLI_JOURS_PROCHE). */
  var JOURS_PROCHE = 2;
  /** Aperçu « D'ici la fin de la semaine prochaine » : au-delà, « … et N autre(s) » (v19 AP_JOURNEE_PLUS_MAX). */
  var PLUS_MAX = 30;
  var JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var MODULES = { chantier: 'Suivi Chantier', interventions: 'Interventions', essais: 'Essais' };

  var date = function (j) { return new Date(String(j || '').slice(0, 10) + 'T12:00:00Z'); };
  var compare = function (a, b) { return String(a).localeCompare(String(b), 'fr', { sensitivity: 'base' }); };
  /** « mardi 1 décembre 2026 » : minuscules, sans zéro devant le jour (v19 apJourLong_). */
  function jourLong(auj) {
    var d = date(auj);
    return isNaN(d.getTime()) ? String(auj || '') : JOURS_LONGS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MOIS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  /** « 01/12 » (v19 fmtJour_). */
  function jjmm(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] : String(iso || ''); }
  /** « lun. » (v19 SYN_JOURS_COURTS). */
  function jourCourt(iso) { var d = date(iso); return isNaN(d.getTime()) ? '' : JOURS_COURTS[d.getUTCDay()]; }
  function joursEntre(j, auj) { return Math.round((date(j).getTime() - date(auj).getTime()) / 864e5); }
  /** Ligne de l'aperçu : « aujourd’hui », « demain », « après-demain · mer. », sinon « jeu. 08/10 » (v19 synQuand_). */
  function quandPlus(l) {
    if (l.jours === 0) return 'aujourd’hui';
    if (l.jours === 1) return 'demain';
    if (l.jours === 2) return 'après-demain · ' + jourCourt(l.echeance);
    return jourCourt(l.echeance) + ' ' + jjmm(l.echeance);
  }

  /**
   * Mesure d'un document chantier (v19 synMesurerChantier_ + classerAction_), par CHANTIER_.etatCockpit :
   *   retard → retard ; aujourd'hui / demain / semaine à J+2 → proche (jours 0, 1, 2) ; semaine (J+3 à dimanche) → plus ;
   *   semaine prochaine → plus (suivante) ; à valider → avalider (avec ou sans échéance) ; le reste (en cours sans
   *   échéance, échue ou lointaine, sans échéance, plus tard) → nulle part. Seule l'échéance décide (pas les reports).
   * Ligne : { qui, quoi, echeance, id, jours?, suivante? }. `ouvertes` = actions ni info, ni archivées, ni terminées.
   */
  function mesurerChantier(doc, auj) {
    var C = CHANTIER_, r = { retard: [], proche: [], avalider: [], plus: [], ouvertes: 0 }, j2 = C.plusJours(auj, JOURS_PROCHE);
    ((doc && doc.actions) || []).forEach(function (a) {
      if (!a || a.type === 'info' || a.archive || a.statut === 'termine') return;
      r.ouvertes++;
      var e = C.etatCockpit(a, auj), l = { qui: String(a.responsable || ''), quoi: String(a.texte || ''), echeance: a.echeance || '', id: String(a.id || '') };
      if (e === 'retard') { l.jours = joursEntre(a.echeance, auj); r.retard.push(l); }
      else if (e === 'debloquer') r.avalider.push(l);
      else if (e === 'aujourdhui' || e === 'demain' || (e === 'semaine' && a.echeance === j2)) { l.jours = joursEntre(a.echeance, auj); r.proche.push(l); }
      else if (e === 'semaine' || (e === 'plustard' && C.semaineProchaine(a, auj))) { l.jours = joursEntre(a.echeance, auj); l.suivante = e !== 'semaine'; r.plus.push(l); }
    });
    var parJours = function (x, y) { return x.jours - y.jours; };
    r.retard.sort(parJours); r.proche.sort(parJours); r.plus.sort(parJours);
    return r;
  }

  /** Filtre « Lignes » : vrai sans filtre, sans responsable, ou même nom (espaces autour et casse ignorés ; v19 Charp:5889). */
  function garde(qui) {
    var q = String(qui || '').trim().toLowerCase();
    return function (nom) { var n = String(nom || '').trim(); return !q || !n || n.toLowerCase() === q; };
  }

  /**
   * Responsables des lignes que la feuille peut contenir (v19 mjResponsables_) : retard, proche, à valider ET aperçu, sur
   * les chantiers lisibles des projets vus. Nom rogné, sensible à la casse (« Paul » et « paul » : deux entrées, alors que
   * le filtre les confond — petite manière v19). Les plus chargés d'abord, puis le nom. → [{ qui, n }]
   */
  function responsables(projets, auj) {
    var n = {};
    (projets || []).forEach(function (p) {
      if (!p || p.affaireNonLue || !p.chantier) return;
      var m = mesurerChantier(p.chantier, auj);
      ['retard', 'proche', 'avalider', 'plus'].forEach(function (k) {
        m[k].forEach(function (l) { var q = String(l.qui || '').trim(); if (q) n[q] = (n[q] || 0) + 1; });
      });
    });
    return Object.keys(n).sort(function (a, b) { return (n[b] - n[a]) || compare(a, b); }).map(function (q) { return { qui: q, n: n[q] }; });
  }
  /** Mémoire « Lignes » : le nom retenu s'il a encore des lignes (casse comprise), sinon '' ; la mémoire n'est jamais réécrite (v19 ckQui_). */
  function quiRetenu(memo, liste) {
    var m = String(memo || '');
    return m && (liste || []).some(function (r) { return r.qui === m; }) ? m : '';
  }

  /**
   * Le modèle de la feuille (v19 apJourneeModele).
   * e = { auj, maintenant (ms), quand, qui, affaire ('<code> · <nom>' ou ''), suivis: { interventions, essais },
   *       projets: [{ cle, code, projet, libelle: '<code> · <nom>', chantier: doc|null, interventions: doc|null, essais: doc|null }
   *                 | { cle, code, libelle, affaireNonLue: true }] }
   * Un document null est ILLISIBLE, jamais vide (L1-AT-13) ; un document jamais créé est passé vide par l'appelant.
   * Sortie : { auj, jourLong, compteurs (après filtre ; null pour un module non suivi), projets: [{ nom, cle, code, projet,
   * lignes, retard, jour }], plusLoin, dormants, illisibles, illisiblesModules, quand, filtre, affaire, suivis }.
   * Ligne : { type, etiquette, quoi, qui, quand, rang, ordre, id, code, projet, echeance } (pour une « Intervention à
   * suivre », id = id de la fiche ; pour un essai « Sous réserve », campagne et point en plus) ; code et projet ne servent
   * pas au papier.
   * plusLoin : { projet (libellé), cle, code, prj (id du projet), quoi, qui, quand, suivante, jours, id, echeance } ;
   * dormants : { projet (libellé), cle, code, prj, ouvertes, jours }. code, prj et id servent à l'aperçu à l'écran (F9 :
   * chaque ligne mène à sa carte du Suivi ou à sa fiche), jamais au papier.
   */
  /** Dernière écriture des autres modules du projet (v19 synDerniereActivite_ : tous modules, A18) : la plus récente des Interventions et des Essais. */
  function autreActivite(p) {
    var i = p.interventions ? INTERVENTIONS_.derniereActivite(p.interventions) : '', e = p.essais ? ESSAIS_.derniereActivite(p.essais) : '';
    return e > i ? e : i;
  }
  function modele(e) {
    e = e || {};
    var auj = String(e.auj || '').slice(0, 10), g = garde(e.qui);
    var suivis = { interventions: !!(e.suivis && e.suivis.interventions), essais: !!(e.suivis && e.suivis.essais) };
    var maintenant = typeof e.maintenant === 'number' ? e.maintenant : date(auj).getTime();
    var cpt = { retard: 0, jour: 0, demain: 0, apres: 0, avalider: 0, essais: suivis.essais ? 0 : null, interv: suivis.interventions ? 0 : null };
    var projets = [], plusLoin = [], dormants = [], illisibles = [], illisiblesModules = [];
    (e.projets || []).forEach(function (p) {
      if (!p) return;
      var nom = String(p.libelle || ''), ko = [], lignes = [], n = { retard: 0, jour: 0 };
      var ligne = function (o) { o.code = p.code || ''; o.projet = p.projet || ''; o.id = o.id || ''; o.echeance = o.echeance || ''; lignes.push(o); };
      if (p.affaireNonLue) {
        nom += ' (projets non lus)';
        illisibles.push(nom);
        illisiblesModules.push({ projet: nom, modules: [MODULES.chantier].concat(suivis.interventions ? [MODULES.interventions] : [], suivis.essais ? [MODULES.essais] : []) });
        return;
      }
      if (!p.chantier) { illisibles.push(nom); ko.push(MODULES.chantier); }
      else {
        var ch = mesurerChantier(p.chantier, auj);
        ch.retard.forEach(function (l) {
          if (!g(l.qui)) return;
          cpt.retard++; n.retard++;
          ligne({ type: 'retard', etiquette: 'En retard', quoi: l.quoi, qui: l.qui, id: l.id, echeance: l.echeance, quand: jjmm(l.echeance) + ' · −' + (-l.jours) + ' j', rang: 0, ordre: l.jours });
        });
        ch.proche.forEach(function (l) {
          if (!g(l.qui)) return;
          var t = l.jours === 0 ? 'jour' : (l.jours === 1 ? 'demain' : 'apres');
          cpt[t]++; if (t === 'jour') n.jour++;
          ligne({ type: t, etiquette: t === 'jour' ? 'Aujourd’hui' : (t === 'demain' ? 'Demain' : 'Après-demain'), quoi: l.quoi, qui: l.qui, id: l.id, echeance: l.echeance,
            quand: jourCourt(l.echeance) + ' ' + jjmm(l.echeance), rang: 1 + l.jours, ordre: 0 });
        });
        ch.avalider.forEach(function (l) {
          if (!g(l.qui)) return;
          cpt.avalider++;
          ligne({ type: 'avalider', etiquette: 'À valider', quoi: l.quoi, qui: l.qui, id: l.id, echeance: l.echeance, quand: l.echeance ? 'éch. ' + jjmm(l.echeance) : '', rang: 4, ordre: 0 });
        });
        ch.plus.forEach(function (l) {
          if (g(l.qui)) plusLoin.push({ projet: nom, cle: p.cle || '', code: p.code || '', prj: p.projet || '', quoi: l.quoi, qui: l.qui, quand: quandPlus(l), suivante: !!l.suivante, jours: l.jours, id: l.id, echeance: l.echeance });
        });
        var dort = CHANTIER_.dormant(p.chantier, maintenant, autreActivite(p));
        if (dort) dormants.push({ projet: nom, cle: p.cle || '', code: p.code || '', prj: p.projet || '', ouvertes: dort.ouvertes, jours: dort.jours });
      }
      // Essais (v19 R:5913) : un point « Sous réserve » (statut effectif) par ligne, rang 5, quand = nom de la campagne,
      // sans responsable (gardé par le filtre « Lignes ») ; un rejeté n'y est jamais (L1-AT-96). campagne et point (ids)
      // pour l'aperçu à l'écran (F9 : la ligne mène au point, X3), jamais au papier.
      if (suivis.essais) {
        if (!p.essais) ko.push(MODULES.essais);
        else ESSAIS_.lignesJournee(p.essais).forEach(function (l) { cpt.essais++; ligne(l); });
      }
      if (suivis.interventions) {
        if (!p.interventions) ko.push(MODULES.interventions);
        else INTERVENTIONS_.fichesASuivre(p.interventions.fiches).forEach(function (f) {
          cpt.interv++;
          ligne({ type: 'interv', etiquette: 'Intervention à suivre', quoi: f.titre || 'Sans titre', qui: '', id: String(f.id || ''), quand: f.alerte || '', rang: 6, ordre: 0 });
        });
      }
      if (ko.length) illisiblesModules.push({ projet: nom, modules: ko });
      lignes.sort(function (a, b) { return (a.rang - b.rang) || (a.ordre - b.ordre); });
      if (lignes.length) projets.push({ nom: nom, cle: p.cle || '', code: p.code || '', projet: p.projet || '', lignes: lignes, retard: n.retard, jour: n.jour });
    });
    projets.sort(function (a, b) { return (b.retard - a.retard) || (b.jour - a.jour) || (b.lignes.length - a.lignes.length) || compare(a.nom, b.nom); });
    plusLoin.sort(function (a, b) { return (a.jours - b.jours) || compare(a.projet, b.projet); });
    dormants.sort(function (a, b) { return (b.jours - a.jours) || compare(a.projet, b.projet); });
    illisibles.sort(compare);
    illisiblesModules.sort(function (a, b) { return compare(a.projet, b.projet); });
    return { auj: auj, jourLong: jourLong(auj), compteurs: cpt, projets: projets, plusLoin: plusLoin, dormants: dormants,
      illisibles: illisibles, illisiblesModules: illisiblesModules, quand: String(e.quand || ''), filtre: String(e.qui || '').trim(),
      affaire: String(e.affaire || ''), suivis: suivis };
  }

  var pluriel = function (n, s, p) { return n > 1 ? p : s; };
  /**
   * La ligne « quand » de l'en-tête. Sur le papier, une heure — jamais « à jour » : la feuille vieillit dès qu'elle sort.
   * o = { auto, heure ('HH:MM'), jour ('JJ/MM/AAAA'), lu ('HH:MM' ou ''), luLe ('JJ/MM' si ce n'est pas le jour même),
   *       horsLigne, relecture: { impossible: message } | null, nonEnvoyees, enVol, aResoudre }
   *   « Préparée automatiquement à HH:MM » (PDF du matin)
   *   « Imprimée le JJ/MM/AAAA à HH:MM — données lues à HH:MM » (relue au serveur, v19)
   *   « … — données de cet appareil, lues [le JJ/MM ]à HH:MM — relecture impossible : <message> »
   *   « … — données de cet appareil, lues [le JJ/MM ]à HH:MM — hors ligne »
   * puis « — ⚠ N saisie(s) de cet appareil pas encore envoyée(s) : elle(s) figure(nt) ici, pas encore chez les autres »
   * (rangées dans la file, donc sur la copie de l'appareil), « — ⚠ N saisie(s) en cours d’envoi n’y figure(nt) pas » (envoi
   * parti mais pas fini au bout de l'attente : ni sur la copie relue, ni encore sur le serveur ; v19 « … pas encore
   * envoyée(s) n’y figure(nt) pas ») et « — ⚠ N saisie(s) à résoudre (conflit ou refus) : voir Synchronisation ».
   */
  function texteQuand(o) {
    o = o || {};
    if (o.auto) return 'Préparée automatiquement à ' + (o.heure || '?');
    var t = 'Imprimée le ' + (o.jour || '?') + ' à ' + (o.heure || '?');
    var lu = o.lu ? ', lues ' + (o.luLe ? 'le ' + o.luLe + ' ' : '') + 'à ' + o.lu : '';
    if (o.horsLigne) t += ' — données de cet appareil' + lu + ' — hors ligne';
    else if (o.relecture && o.relecture.impossible) t += ' — données de cet appareil' + lu + ' — relecture impossible : ' + o.relecture.impossible;
    else t += ' — données lues à ' + (o.lu || o.heure || '?');
    var n = Number(o.nonEnvoyees) || 0, v = Number(o.enVol) || 0, r = Number(o.aResoudre) || 0;
    if (n > 0) t += ' — ⚠ ' + n + ' ' + pluriel(n, 'saisie', 'saisies') + ' de cet appareil pas encore ' + pluriel(n, 'envoyée', 'envoyées') + ' : ' +
      pluriel(n, 'elle figure', 'elles figurent') + ' ici, pas encore chez les autres';
    if (v > 0) t += ' — ⚠ ' + v + ' ' + pluriel(v, 'saisie', 'saisies') + ' en cours d’envoi n’y ' + pluriel(v, 'figure', 'figurent') + ' pas';
    if (r > 0) t += ' — ⚠ ' + r + ' ' + pluriel(r, 'saisie', 'saisies') + ' à résoudre (conflit ou refus) : voir Synchronisation';
    return t;
  }

  var ech = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  /**
   * La page A4 (v19 apJourneeHtml) : tableaux simples seulement (le convertisseur PDF d'Apps Script ne connaît ni flex ni
   * grid). Document neutre, sans charte (titres en Arial). opts.pourPdf (PDF du matin) : accepté ; sans charte, rien ne
   * change (la v19 y retirait la police embarquée). Tout texte est échappé ; aucun script.
   */
  function html(m, opts) {
    opts = opts || {};
    var E = ech, c = m.compteurs;
    var P = '#1a1a1a', A = '#d9dde3', S = '#d6d6d2', SC = '#f4f4f2', fT = 'Arial, Helvetica, sans-serif';
    var css = '@page{size:A4;margin:11mm 11mm 13mm;}'
      + '*{box-sizing:border-box;}'
      + 'body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#111;line-height:1.3;-webkit-print-color-adjust:exact;print-color-adjust:exact;}'
      + 'table{border-collapse:collapse;width:100%;}'
      + '.tete td{vertical-align:middle;padding:0;}'
      + '.t1{font-family:' + fT + ';font-weight:700;font-size:19pt;color:' + P + ';}'
      + '.t2{font-family:' + fT + ';font-weight:700;font-size:13pt;margin-top:1px;}'
      + '.t3{font-size:8.5pt;color:#555;margin-top:3px;}'
      + '.filet{height:4px;background:' + A + ';margin:7px 0 9px;}'
      + '.kpi td{border:1px solid ' + S + ';text-align:center;padding:4px 2px;width:14.28%;}'
      + '.kpi b{display:block;font-family:' + fT + ';font-size:15pt;line-height:1.1;}'
      + '.kpi span{font-size:7.5pt;text-transform:uppercase;letter-spacing:.03em;color:#444;}'
      + '.kpi .k-retard b{color:#B42318;}'
      + 'h2{font-family:' + fT + ';font-size:11pt;font-weight:700;margin:12px 0 5px;padding:0 0 3px;border-bottom:2px solid ' + A + ';text-transform:uppercase;letter-spacing:.03em;}'
      + '.pj{margin:0 0 8px;page-break-inside:avoid;}'
      + '.pj .pj-t td{background:' + P + ';color:#fff;font-weight:700;padding:4px 7px;font-size:10pt;}'
      + '.pj .pj-t span{font-weight:400;opacity:.8;font-size:8.5pt;}'
      + '.pj td{border-bottom:1px solid ' + S + ';padding:4px 5px;vertical-align:top;}'
      + '.pj td.ck{width:22px;padding:5px 4px 0 6px;}'
      + '.bx{width:11px;height:11px;border:1.5px solid #111;}'
      + '.pj td.et{width:96px;font-size:7.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.02em;color:#444;padding-top:6px;}'
      + '.pj td.d{width:130px;font-size:8.5pt;color:#333;text-align:right;}'
      + '.qui{font-weight:700;}'
      + '.l-retard td.et{color:#B42318;}.l-retard td.q{font-weight:700;}.l-retard td.d{color:#B42318;font-weight:700;}'
      + '.l-jour td.et{color:#1a1a1a;}.l-jour td{background:' + SC + ';}'
      + '.rien{padding:10px 12px;border:1px solid ' + S + ';background:' + SC + ';font-weight:700;}'
      + '.plus td{border-bottom:1px solid ' + S + ';padding:3px 5px;font-size:9pt;vertical-align:top;}'
      + '.plus td.qd{width:92px;white-space:nowrap;}.plus td.pr{width:120px;font-weight:700;}'
      + '.plus .gr td{font-size:7.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#555;padding-top:6px;border-bottom:1px solid #999;}'
      + '.mini{font-size:9pt;margin:0;padding-left:16px;}'
      + '.note-l td{height:8.5mm;border-bottom:1px solid #999;}'
      + '.avert{font-size:8.5pt;color:#8a3d06;margin:6px 0 0;}'
      + '.fin{page-break-inside:avoid;break-inside:avoid;}'
      + '.pied{margin-top:10px;font-size:7.5pt;color:#777;text-align:center;border-top:1px solid ' + S + ';padding-top:4px;}';

    var h = '<table class="tete"><tr><td><div class="t1">Feuille de route</div><div class="t2">' + E(m.jourLong) + '</div>'
      + (m.quand ? '<div class="t3">' + E(m.quand) + '</div>' : '')
      + (m.filtre ? '<div class="t3"><b>Lignes de @' + E(m.filtre) + '</b> et celles sans responsable — les autres sont masquées.</div>' : '')
      + (m.affaire ? '<div class="t3">Projets de l’affaire ' + E(m.affaire) + ' seulement.</div>' : '')
      + '</td></tr></table><div class="filet"></div>';
    var v = function (x) { return x === null || x === undefined ? '—' : E(x); };
    var k = function (cls, x, l) { return '<td class="' + cls + '"><b>' + v(x) + '</b><span>' + l + '</span></td>'; };
    h += '<table class="kpi"><tr>' + k('k-retard', c.retard, 'En retard') + k('', c.jour, 'Aujourd’hui') + k('', c.demain, 'Demain') + k('', c.apres, 'Après-demain')
      + k('', c.avalider, 'À valider') + k('', c.essais, 'Sous réserve') + k('', c.interv, 'Interv. à suivre') + '</tr></table>';

    h += '<h2>À faire, projet par projet</h2>';
    var ko = m.illisiblesModules || [];
    // L1-AT-13 : « ✓ Rien… » ne rassure pas quand une lecture a échoué ; ni n'affirme rien d'un module que personne ne suit.
    if (!m.projets.length) h += ko.length
      ? '<div class="rien">Rien à signaler dans ce qui a pu être lu — mais certaines lectures ont échoué (voir l’avertissement plus bas) : cette feuille est incomplète.</div>'
      : '<div class="rien">✓ Rien en retard, rien qui tombe d’ici après-demain, rien à valider' + (c.essais === null ? '' : ', aucun essai sous réserve')
        + (c.interv === null ? '' : ', aucune intervention à suivre') + '.</div>';
    m.projets.forEach(function (p) {
      h += '<table class="pj"><tr class="pj-t"><td colspan="4">' + E(p.nom) + ' <span>— ' + p.lignes.length + ' ligne' + (p.lignes.length > 1 ? 's' : '')
        + (p.retard ? ' · ' + p.retard + ' en retard' : '') + '</span></td></tr>';
      p.lignes.forEach(function (l) {
        h += '<tr class="l-' + E(l.type) + '"><td class="ck"><div class="bx">&nbsp;</div></td><td class="et">' + E(l.etiquette) + '</td>'
          + '<td class="q">' + E(l.quoi) + (l.qui ? ' <span class="qui">@' + E(l.qui) + '</span>' : '') + '</td><td class="d">' + E(l.quand) + '</td></tr>';
      });
      h += '</table>';
    });
    if (ko.length) h += '<p class="avert">⚠ Illisible, donc absent de cette feuille : ' + ko.map(function (x) { return '<b>' + E(x.projet) + '</b> (' + x.modules.map(E).join(', ') + ')'; }).join(' ; ') + ' — vérifier dans l’application.</p>';

    if (m.plusLoin.length) {
      h += '<h2>D’ici la fin de la semaine prochaine</h2><table class="plus">';
      var vus = m.plusLoin.slice(0, PLUS_MAX), groupe = null;
      vus.forEach(function (l) {
        var gr = l.suivante ? 'Semaine prochaine' : 'Cette semaine';
        if (gr !== groupe) { groupe = gr; h += '<tr class="gr"><td colspan="3">' + gr + '</td></tr>'; }
        h += '<tr><td class="qd">' + E(l.quand) + '</td><td class="pr">' + E(l.projet) + '</td><td>' + E(l.quoi) + (l.qui ? ' <span class="qui">@' + E(l.qui) + '</span>' : '') + '</td></tr>';
      });
      h += '</table>';
      if (m.plusLoin.length > vus.length) h += '<p class="avert">… et ' + (m.plusLoin.length - vus.length) + ' autre(s) : voir le Cockpit.</p>';
    }
    if (m.dormants.length) {
      h += '<h2>Projets qui dorment</h2><ul class="mini">' + m.dormants.map(function (d) {
        return '<li><b>' + E(d.projet) + '</b> — ' + d.ouvertes + ' action' + (d.ouvertes > 1 ? 's' : '') + ' ouverte' + (d.ouvertes > 1 ? 's' : '') + ', rien depuis ' + d.jours + ' jours</li>';
      }).join('') + '</ul>';
    }
    // Les notes et le pied restent ensemble : jamais un pied seul sur une page blanche.
    h += '<div class="fin"><h2>Notes</h2><table class="notes">';
    for (var i = 0; i < 4; i++) h += '<tr class="note-l"><td>&nbsp;</td></tr>';
    h += '</table><div class="pied">AutoPilot — feuille de route du ' + E(m.jourLong) + '</div></div>';

    return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Feuille de route — ' + E(m.jourLong) + '</title><style>' + css + '</style></head><body>' + h + '</body></html>';
  }

  return {
    JOURS_PROCHE: JOURS_PROCHE, PLUS_MAX: PLUS_MAX,
    jourLong: jourLong, jjmm: jjmm, jourCourt: jourCourt, quandPlus: quandPlus,
    mesurerChantier: mesurerChantier, garde: garde, responsables: responsables, quiRetenu: quiRetenu,
    modele: modele, autreActivite: autreActivite, texteQuand: texteQuand, html: html
  };
})();
