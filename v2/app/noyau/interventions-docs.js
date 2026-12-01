/* Documents du module Interventions, mise en page de la v19 (AT_Interventions ficheDocumentHtml_, crDocumentHtml).
   - fiche(f, o) : D1, le rapport d'intervention d'UNE fiche, pour le client (🖨 Imprimer, puis déposé en PDF) : A4,
     cartouche de 8 lignes, cadre d'état final, blocs remplis, suite à donner, photos, visas, pied « page n / N ».
     Le REX n'y est jamais (il reste interne, v19).
   - rapport(fiches, o) : D2 / D3, le rapport complet de la liste filtrée (🖼 téléchargé en .html autoportant, 📤 déposé
     en PDF), une section par fiche, REX compris (choix 3 : fidélité v19).
   - markdown, rex, csv : D4 (📄 Markdown, texte seul), D5 (💡 Fiches REX seules), D6 (📊 CSV du temps passé), sur la
     liste filtrée, textes de la v19.
   Sans charte d'entreprise (commune, à venir) : couleurs neutres de la v19 (#1a1a1a, #cfd4da). Les couleurs sont celles
   du papier, pas de l'apparence de l'appli : elles restent ici, hors des domaines.
   Écarts v19 corrigés (sans changer la mise en page) : le rapport complet dit ses filtres (V4), porte une 2e ligne
   (n°, intervenant, heures, équipement, état final, suite : V13) et un pied de secours (V12). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var R = INTERVENTIONS_;
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var multi = function (s) { return esc(s).replace(/\n/g, '<br>'); };
  var rempli = function (v) { return String(v === null || v === undefined ? '' : v).trim(); };
  /**
   * Texte d'un pied de page dans une règle CSS (le n° et le site viennent de la saisie). « < » et « > » échappés en CSS
   * (\3C, \3E) : un « </style> » saisi ne ferme jamais la feuille de style (sinon le balisage qui suit s'exécuterait
   * dans le cadre d'impression, de même origine que l'appli). Le pied imprimé reste le texte saisi.
   */
  var chaineCss = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\3C ').replace(/>/g, '\\3E ').replace(/[\r\n]+/g, ' ') + '"'; };
  var deux = function (n) { return ('0' + n).slice(-2); };
  /** « jj/mm/aaaa à HH:MM », heure de l'appareil (v19 : édité le …). */
  var editeLe = function (d) { return deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + '/' + d.getFullYear() + ' à ' + deux(d.getHours()) + ':' + deux(d.getMinutes()); };
  /** Le navigateur gère-t-il le pied dans la marge (@page @bottom-center) ? Alors le pied de secours est masqué à l'impression. */
  var SCRIPT_MARGE = '<script>if(typeof CSSMarginRule!=="undefined")document.documentElement.className="mb";<\/script>';
  var P = '#1a1a1a', A = '#cfd4da';   // sans charte (v19)

  /** Photos d'une liste de fiches : [{ id, fiche }] (pour les charger avant de composer). */
  function photos(fiches) {
    var t = [];
    (fiches || []).forEach(function (f) { (f.photos || []).forEach(function (q) { if (q && q.id) t.push({ id: q.id, fiche: f.id }); }); });
    return t;
  }
  /**
   * Images des photos : l'appareil, sinon Drive (en ligne), réduites à leur taille d'impression → { images: { id: dataURL },
   * manquantes: n }. Une photo pas encore disponible (hors ligne et jamais vue ici) manque : on le dit avant (v19).
   */
  function images(code, projet, fiches, px) {
    var r = { images: {}, manquantes: 0 };
    return Promise.all(photos(fiches).map(function (q) {
      return AP2.photos.lire(code, projet, q.id, 'interventions').then(function (d) {
        if (!d) { r.manquantes++; return; }
        return AP2.photos.reduire(d, px || 680).then(function (x) { r.images[q.id] = x; }, function () { r.images[q.id] = d; });
      }, function () { r.manquantes++; });
    })).then(function () { return r; });
  }
  function figures(f, im) {
    return (f.photos || []).map(function (q) {
      var src = im && im[q.id];
      return src ? '<figure><img src="' + esc(src) + '">' + (q.legende ? '<figcaption>' + esc(q.legende) + '</figcaption>' : '') + '</figure>' : '';
    }).join('');
  }
  var heures = function (f) { return [f.heureAppel ? 'appel ' + f.heureAppel : '', f.heureArrivee ? 'arrivée ' + f.heureArrivee : '', f.heureFin ? 'fin ' + f.heureFin : ''].filter(Boolean).join(' · '); };

  /**
   * D1 — Rapport d'intervention (v19 ficheDocumentHtml_, I:1058-1111). o = { images: { id: dataURL }, maintenant: Date }.
   */
  function fiche(f, o) {
    o = o || {};
    var num = rempli(f.numero) || '(sans n°)';
    var pied = 'Rapport d’intervention n° ' + num + (f.date ? ' du ' + R.fmtDate(f.date) : '') + ' — édité le ' + editeLe(o.maintenant || new Date());
    var ligne = function (t, v) { return '<tr><th>' + t + '</th><td>' + (rempli(v) ? esc(v) : '<span class="vide">—</span>') + '</td></tr>'; };
    var bloc = function (t, v, cls) { return rempli(v) ? '<div class="b ' + (cls || '') + '"><h3>' + t + '</h3><p>' + multi(rempli(v)) + '</p></div>' : ''; };
    var etat = f.etatFinal && R.ETATS_FINAUX[f.etatFinal] ? R.ETATS_FINAUX[f.etatFinal] : 'État final non précisé';
    var clsEtat = f.etatFinal === 'service' ? 'ok' : f.etatFinal === 'arret' ? 'ko' : f.etatFinal ? 'moyen' : 'vide';
    var suite = rempli(f.suiteQuoi)
      ? '<b>Suite à donner :</b> ' + esc(rempli(f.suiteQuoi)) + ' — <b>par</b> ' + (rempli(f.suiteQui) ? esc(rempli(f.suiteQui)) : '<span class="vide">qui ?</span>') + ' — <b>pour le</b> ' + (f.suiteQuand ? esc(R.fmtDate(f.suiteQuand)) : '<span class="vide">quand ?</span>')
      : (f.etatFinal === 'service' && f.statut !== 'a-suivre' ? '<b>Suite à donner :</b> aucune.' : '<b>Suite à donner :</b> <span class="vide">non précisée</span>');
    var ph = figures(f, o.images);
    var css = '*{box-sizing:border-box}body{font:10.5pt/1.45 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1a1a1a;margin:0}' +
      'h1{font:700 18pt inherit;margin:0}.emet{font-size:9pt;text-transform:uppercase;letter-spacing:.06em;color:#555}.sous{font-size:12pt;font-weight:600;margin-top:2px}' +
      '.tete{display:flex;align-items:center;gap:14px;border-bottom:4px solid ' + A + ';padding-bottom:8px;margin-bottom:12px}.tete .tt{flex:1;min-width:0}.tete .ch-logo{height:13mm;width:auto;margin-left:3mm}' +
      'table.cart{width:100%;border-collapse:collapse;margin:0 0 10px;font-size:10pt}table.cart th{width:30%;text-align:left;font-weight:600;color:#555;background:#f5f5f4;padding:4px 8px;border:1px solid #ddd;-webkit-print-color-adjust:exact;print-color-adjust:exact}table.cart td{padding:4px 8px;border:1px solid #ddd}' +
      '.vide{color:#999;font-style:italic}.etat{margin:8px 0 10px;padding:8px 12px;border:2px solid #888;font-size:11.5pt;font-weight:700}.etat.ok{border-color:#1D6B3A}.etat.ko{border-color:#B42318}.etat.moyen{border-color:#B45309}.etat.vide{border-style:dashed;color:#777}' +
      '.b{margin:0 0 8px;break-inside:avoid;page-break-inside:avoid}.b h3{font-size:9pt;text-transform:uppercase;letter-spacing:.05em;color:' + P + ';margin:0 0 2px;border-bottom:1px solid #e3e3e0}.b p{margin:2px 0 0}' +
      '.b.al{background:#FEF6F4;border-left:3px solid #B42318;padding:6px 10px;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      '.suite{margin:6px 0 10px;padding:7px 10px;background:#f5f5f4;border-left:4px solid ' + A + ';-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      '.ph{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}figure{margin:0;max-width:56mm;break-inside:avoid;page-break-inside:avoid}figure img{width:100%;border:1px solid #ddd;border-radius:3px;display:block}figcaption{font-size:8.5pt;color:#666;font-style:italic;padding-top:2px}' +
      '.visas{width:100%;border-collapse:collapse;margin-top:12px;break-inside:avoid;page-break-inside:avoid}.visas th,.visas td{border:1px solid #999;padding:5px 8px;width:50%;text-align:left;vertical-align:top;font-size:9.5pt}.visas th{background:#f5f5f4;font-size:8.5pt;text-transform:uppercase;letter-spacing:.04em;-webkit-print-color-adjust:exact;print-color-adjust:exact}.visas .cadre{height:20mm}' +
      '.pied{margin-top:12px;padding-top:6px;border-top:1px solid #ddd;font-size:8.5pt;color:#888;text-align:center}' +
      '@page{size:A4;margin:14mm 14mm 16mm;@bottom-center{content:' + chaineCss(pied) + ' " · page " counter(page) " / " counter(pages);font:8pt Arial,sans-serif;color:#9a9a9a;}}' +
      '@media print{html.mb .pied{display:none}}';
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rapport d’intervention ' + esc(num) + ' — ' + esc(f.titre || '') + '</title>' +
      SCRIPT_MARGE + '<style>' + css + '</style></head><body>' +
      '<div class="tete"><div class="tt"><h1>Rapport d’intervention n° ' + esc(num) + '</h1>' +
      '<div class="sous">' + esc(f.titre || 'Sans objet') + '</div></div></div>' +
      '<table class="cart">' +
      ligne('Client / site', f.site) + ligne('Projet / ligne', f.projetLigne) + ligne('Date', f.date ? R.fmtDate(f.date) : '') +
      ligne('Intervenant', f.intervenant) + ligne('Heures', heures(f)) + ligne('Durée', Number(f.duree) ? R.fmtDuree(f.duree) : '') +
      ligne('Équipement / référence', f.equipement) + ligne('Statut de la fiche', R.LIBELLES[f.statut] || f.statut) +
      '</table>' +
      '<div class="etat ' + clsEtat + '">État final : ' + esc(etat) + '</div>' +
      bloc('État observé à l’arrivée', f.etat) + bloc('Objectif', f.objectif) + bloc('Ce qui a été fait', f.technique) +
      bloc('Modifications logicielles', f.programmation) + bloc('⚠ Point d’attention', f.alerte, 'al') +
      '<div class="suite">' + suite + '</div>' +
      (ph ? '<div class="ph">' + ph + '</div>' : '') +
      '<table class="visas"><tr><th>Pour le client</th><th>Pour l’intervenant</th></tr><tr>' +
      '<td>Nom : <br>Date : <div class="cadre"></div></td><td>Nom : ' + esc(f.intervenant || '') + '<br>Date : <div class="cadre"></div></td></tr></table>' +
      '<div class="pied">' + esc(pied) + '</div>' +
      '</body></html>';
  }

  /**
   * D2 / D3 — Rapport complet de la liste filtrée (v19 crDocumentHtml, I:3302-3365). fiches : déjà filtrées et triées
   * (R.filtrer). o = { site (filtre site), filtres (R.texteFiltres), images, aujourdhui 'AAAA-MM-JJ' }. '' si vide.
   */
  function rapport(fiches, o) {
    o = o || {};
    var l = fiches || [];
    if (!l.length) return '';
    var site = o.site || '', total = l.reduce(function (s, f) { return s + (Number(f.duree) || 0); }, 0);
    var jour = R.fmtDate(o.aujourdhui);
    var pied = 'Interventions' + (site ? ' — ' + site : '') + ' — export du ' + jour;
    var corps = l.map(function (f) {
      var ent = [];
      if (f.site) ent.push('<b>Site :</b> ' + esc(f.site));
      if (f.projetLigne) ent.push('<b>Projet :</b> ' + esc(f.projetLigne));
      if (Number(f.duree)) ent.push('<b>Durée :</b> ' + esc(R.fmtDuree(f.duree)));
      ent.push('<b>Statut :</b> ' + esc(R.LIBELLES[f.statut] || f.statut));
      // V13 : les champs de la fiche client (n°, intervenant, heures, équipement, état final, suite), sur une 2e ligne
      var plus = [];
      if (rempli(f.numero)) plus.push('<b>N° :</b> ' + esc(rempli(f.numero)));
      if (rempli(f.intervenant)) plus.push('<b>Intervenant :</b> ' + esc(rempli(f.intervenant)));
      if (heures(f)) plus.push('<b>Heures :</b> ' + esc(heures(f)));
      if (rempli(f.equipement)) plus.push('<b>Équipement :</b> ' + esc(rempli(f.equipement)));
      if (f.etatFinal && R.ETATS_FINAUX[f.etatFinal]) plus.push('<b>État final :</b> ' + esc(R.ETATS_FINAUX[f.etatFinal]));
      if (rempli(f.suiteQuoi)) plus.push('<b>Suite :</b> ' + esc(rempli(f.suiteQuoi)) + (rempli(f.suiteQui) ? ' — par ' + esc(rempli(f.suiteQui)) : '') + (f.suiteQuand ? ' — pour le ' + esc(R.fmtDate(f.suiteQuand)) : ''));
      var s = function (t, v, cls) { return rempli(v) ? '<div class="b ' + (cls || '') + '"><h3>' + t + '</h3><p>' + multi(rempli(v)) + '</p></div>' : ''; };
      var ph = figures(f, o.images);
      return '<section><h2>' + (esc(R.fmtDate(f.date)) || 'Sans date') + ' — ' + esc(f.titre || 'Sans titre') + '</h2>' +
        '<p class="meta">' + ent.join(' &middot; ') + '</p>' +
        (plus.length ? '<p class="meta">' + plus.join(' &middot; ') + '</p>' : '') +
        s('État observé', f.etat) + s('Objectif', f.objectif) +
        s('Cas technique', f.technique) + s('Programmation', f.programmation) +
        s('⚠ Point d\'attention', f.alerte, 'al') + s('💡 Retour d\'expérience', f.rex, 'rx') +
        (ph ? '<div class="ph">' + ph + '</div>' : '') +
        '</section>';
    }).join('');
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">' +
      '<title>Interventions' + (site ? ' — ' + esc(site) : '') + '</title>' + SCRIPT_MARGE + '<style>' +
      'body{font-family:-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a1a;max-width:820px;' +
      'margin:0 auto;padding:32px 24px;line-height:1.5;font-size:14px;}' +
      'h1{font-size:22px;margin:0 0 4px;} .head{color:#666;font-size:12px;margin-bottom:22px;' +
      'padding-bottom:12px;border-bottom:2px solid #1a1a1a;}' +
      'section{border-top:1px solid #E8E8E6;padding-top:16px;margin-top:16px;}' +
      'h2,.meta{break-after:avoid;page-break-after:avoid;} .b{break-inside:avoid;page-break-inside:avoid;}' +
      'h2{font-size:16px;margin:0 0 4px;} .meta{color:#666;font-size:12px;margin:0 0 10px;}' +
      '.b{margin-bottom:9px;} .b h3{font-size:10px;text-transform:uppercase;letter-spacing:.05em;' +
      'color:#555;margin:0 0 2px;} .b p{margin:0;}' +
      '.b.al{background:#FEF2F2;border-left:3px solid #E53E3E;padding:8px 11px;border-radius:0 4px 4px 0;}' +
      '.b.rx{background:#F0FDF4;border-left:3px solid #22854a;padding:8px 11px;border-radius:0 4px 4px 0;}' +
      '.ph{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;}' +
      'figure{margin:0;max-width:250px;page-break-inside:avoid;}' +
      'figure img{width:100%;border:1px solid #ddd;border-radius:4px;display:block;}' +
      'figcaption{font-size:11px;color:#666;font-style:italic;padding-top:3px;}' +
      '.pied{margin-top:24px;padding-top:8px;border-top:1px solid #ddd;font-size:11px;color:#888;text-align:center;}' +
      '@media print{body{padding:0;}html.mb .pied{display:none;}}' +
      '@page{margin:15mm 15mm 17mm;@bottom-center{content:' + chaineCss(pied) + ' " · page " counter(page) " / " counter(pages);' +
      'font:9px -apple-system,"Segoe UI",Roboto,sans-serif;color:#9a9a9a;}}' +
      '</style></head><body>' +
      '<h1>Interventions' + (site ? ' — ' + esc(site) : '') + '</h1>' +
      '<div class="head">' + l.length + ' intervention(s) &middot; ' + esc(R.fmtDuree(total)) +
      ' cumulées &middot; export du ' + jour + (o.filtres ? ' &middot; ' + esc(o.filtres) : '') + '</div>' +
      corps + '<div class="pied">' + esc(pied) + '</div></body></html>';
  }

  /* ---------- D4, D5, D6 : fichiers texte de la liste filtrée (v19 exportMarkdown, exportRex, exportCsv) ---------- */

  /** 2e ligne méta (V13) : n°, intervenant, heures, équipement, état final, suite — en texte, pour le Markdown. */
  function plusTexte(f) {
    var t = [];
    if (rempli(f.numero)) t.push('**N° :** ' + rempli(f.numero));
    if (rempli(f.intervenant)) t.push('**Intervenant :** ' + rempli(f.intervenant));
    if (heures(f)) t.push('**Heures :** ' + heures(f));
    if (rempli(f.equipement)) t.push('**Équipement :** ' + rempli(f.equipement));
    if (f.etatFinal && R.ETATS_FINAUX[f.etatFinal]) t.push('**État final :** ' + R.ETATS_FINAUX[f.etatFinal]);
    if (rempli(f.suiteQuoi)) t.push('**Suite :** ' + rempli(f.suiteQuoi) + (rempli(f.suiteQui) ? ' — par ' + rempli(f.suiteQui) : '') + (f.suiteQuand ? ' — pour le ' + R.fmtDate(f.suiteQuand) : ''));
    return t.join(' · ');
  }
  /**
   * D4 — Markdown, texte seul (v19 exportMarkdown, I:3262-3285). fiches : déjà filtrées et triées. o = { site, filtres,
   * aujourdhui }. Comme le rapport complet : la ligne d'en-tête dit les filtres (V4) et une 2e ligne méta suit la
   * première (V13). '' si la liste est vide.
   */
  function markdown(fiches, o) {
    o = o || {};
    var l = fiches || [];
    if (!l.length) return '';
    var total = l.reduce(function (s, f) { return s + (Number(f.duree) || 0); }, 0);
    var m = '# Interventions' + (o.site ? ' — ' + o.site : '') + '\n\n';
    m += '_' + l.length + ' intervention(s) · ' + R.fmtDuree(total) + ' cumulées · export du ' + R.fmtDate(o.aujourdhui) + (o.filtres ? ' · ' + o.filtres : '') + '_\n';
    l.forEach(function (f) {
      m += '\n---\n\n## ' + R.fmtDate(f.date) + ' — ' + (f.titre || 'Sans titre') + '\n\n';
      var e = [];
      if (f.site) e.push('**Site :** ' + f.site);
      if (f.projetLigne) e.push('**Projet :** ' + f.projetLigne);
      if (Number(f.duree)) e.push('**Durée :** ' + R.fmtDuree(f.duree));
      e.push('**Statut :** ' + (R.LIBELLES[f.statut] || f.statut));
      m += e.join(' · ') + '\n';
      var plus = plusTexte(f);
      if (plus) m += '\n' + plus + '\n';   // paragraphe à part : une simple fin de ligne la collerait à la première
      var s = function (t, v) { if (rempli(v)) m += '\n**' + t + '**\n\n' + rempli(v) + '\n'; };
      s('État observé', f.etat);
      s('Objectif', f.objectif);
      s('Cas technique', f.technique);
      s('Programmation', f.programmation);
      s('⚠ Point d\'attention', f.alerte);
      s('💡 Retour d\'expérience', f.rex);
    });
    return m;
  }
  /**
   * D5 — Fiches REX seules (v19 exportRex, I:3390-3403) : les fiches de la liste dont le retour d'expérience est rempli.
   * o = { aujourdhui }. → { texte, n } ; n = 0 (texte '') : aucun REX renseigné.
   */
  function rex(fiches, o) {
    o = o || {};
    var l = (fiches || []).filter(function (f) { return rempli(f.rex); });
    if (!l.length) return { texte: '', n: 0 };
    var m = '# Retours d\'expérience\n\n_' + l.length + ' fiche(s) · export du ' + R.fmtDate(o.aujourdhui) + '_\n';
    l.forEach(function (f) {
      m += '\n---\n\n## ' + (f.titre || 'Sans titre') + '\n\n';
      m += '_' + R.fmtDate(f.date) + (f.site ? ' · ' + f.site : '') + (f.projetLigne ? ' · ' + f.projetLigne : '') + '_\n\n';
      if (rempli(f.etat)) m += '**Contexte :** ' + rempli(f.etat) + '\n\n';
      m += rempli(f.rex) + '\n';
      if (rempli(f.alerte)) m += '\n> ⚠ ' + rempli(f.alerte) + '\n';
    });
    return { texte: m, n: l.length };
  }
  /**
   * D6 — CSV du temps passé (v19 exportCsv, I:3405-3416) : marque BOM, « ; », toutes les valeurs et l'en-tête entre
   * guillemets, fins de ligne CRLF ; date ISO brute, durée en minutes (0 sans durée), statut en libellé, Alerte et REX
   * « oui » ou vide. '' si la liste est vide.
   */
  function csv(fiches) {
    var l = fiches || [];
    if (!l.length) return '';
    var q = function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; };
    var lignes = [['Date', 'Site', 'Projet', 'Objet', 'Duree_min', 'Statut', 'Alerte', 'REX'].map(q).join(';')];
    l.forEach(function (f) {
      lignes.push([f.date, f.site, f.projetLigne, f.titre, Number(f.duree) || 0, R.LIBELLES[f.statut] || f.statut,
        rempli(f.alerte) ? 'oui' : '', rempli(f.rex) ? 'oui' : ''].map(q).join(';'));
    });
    return '\ufeff' + lignes.join('\r\n');
  }

  AP2.interventionsDocs = { fiche: fiche, rapport: rapport, markdown: markdown, rex: rex, csv: csv, photos: photos, images: images };
})();
