/* Documents du module Essais, mise en page de la v19 (AT_Essais punchListHtml_ E:5947, construireDossierHtml_ E:6278).
   - punchList(campagne, o) : « ⚠ Punch list », ce qui reste à lever sur une ou deux pages A4 (points rejetés, sous
     réserve, observations, actions ouvertes du plan d'actions), datée à la minute : une copie périmée se reconnaît.
     Imprimée seulement (cadre caché de l'appli), JAMAIS déposée dans le Drive (v19 identique).
   - dossier(campagne, o) : « 📚 Dossier complet / PV » (E6), mot pour mot : couverture (diffusion, relecture, archive),
     contexte, sommaire, récapitulatif du matériel, conclusion (début ou fin, intercalaires), points (étude, protocole
     numéroté, essais, critères, photos), plan d'actions, visas ; pied dans la marge (@page, html.mb posé par la page si le
     navigateur sait le faire) et pied fixe de secours. paginer(doc, margeBasMm) remplit la colonne Page du sommaire
     (v19 essaisPaginer_), appelé par le cadre caché juste avant print() (banc R7) ; avecPages(html, pages) la reporte
     dans le document déposé (ajout X8) ; photos / images : les photos du dossier et leurs images (appareil, puis Drive).
   Le contenu vient des règles partagées (ESSAIS_ : statuts, critères, matériel, punch list). Sans charte d'entreprise
   (commune, à venir) : les couleurs EXACTES de la v19 sans charte (punch list #333, #ddd, #eee ; sections #9B1C1C,
   #B45309, #1E40AF ; dossier #4a5568, #22854a, #3d4f6b…), en dur ici, hors des domaines (couleurs du papier, pas de
   l'apparence de l'appli, R8 / A20). Ni logos ni police embarquée (la charte les apportera). La punch list n'a aucun
   script ; le dossier, seulement la ligne v19 qui pose html.mb (retirée par le serveur au dépôt). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var R = ESSAIS_;
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
  var deux = function (n) { return ('0' + n).slice(-2); };
  /** « JJ/MM/AAAA à HH:MM », heure de l'appareil (v19 punchListHtml_). */
  var quand = function (d) { return deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + '/' + d.getFullYear() + ' à ' + deux(d.getHours()) + ':' + deux(d.getMinutes()); };
  /** 'AAAA-MM-JJ' → « JJ/MM/AAAA » (v19 formatDate) ; autre texte rendu tel quel. */
  var jour = function (j) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(j || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(j || ''); };
  var pl = function (n, s, p) { return n > 1 ? p : s; };
  /* Sans charte (v19 : J = null) : principale #333, accent #ddd, en-têtes de tableau #eee sur #333, Arial. */
  var P = '#333', A = '#ddd', POLICE = 'Arial,Helvetica,sans-serif';
  var CSS = '@page{size:A4;margin:14mm 12mm 14mm}*{box-sizing:border-box}body{font:10.5pt/1.4 ' + POLICE + ';color:#111;margin:0}'
    + 'h1{font:700 17pt ' + POLICE + ';margin:0 0 2px}.pl-tete{display:flex;justify-content:space-between;align-items:flex-start;gap:10mm;border-bottom:3px solid ' + A + ';padding-bottom:4mm;margin-bottom:4mm}'
    + '.pl-tete .ch-logo{height:12mm;width:auto;margin-left:3mm}.pl-sous{font-size:9.5pt;color:#444}.pl-bilan{margin:0 0 4mm;font-size:10pt}'
    + 'h2{font-size:11.5pt;margin:6mm 0 2mm;padding:2px 0 2px 8px;border-left:5px solid #888}h2.pl-nok{border-left-color:#9B1C1C}h2.pl-res{border-left-color:#B45309}h2.pl-obs{border-left-color:#1E40AF}h2.pl-act{border-left-color:' + P + '}'
    + 'table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee;color:#333;font-size:8.5pt;text-transform:uppercase;letter-spacing:.03em;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'tr{page-break-inside:avoid}td.c{text-align:center;color:#666}td.ref{font-family:Menlo,Consolas,monospace;white-space:nowrap}ul{margin:0;padding-left:16px}li{margin:1px 0}.pl-gris{color:#777;font-size:9pt}.pl-rien{font-size:11pt;padding:6mm;border:1px dashed #999;text-align:center}'
    + '.pl-pied{margin-top:6mm;font-size:8.5pt;color:#666;border-top:1px solid #ccc;padding-top:2mm}';

  /** « Ce qui reste à lever » d'un point (v19 punchDetails_) : liste, ou « — » gris. */
  function details(l) {
    if (!l.length) return '<span class="pl-gris">—</span>';
    return '<ul>' + l.map(function (x) {
      return x.genre === 'conclusion' ? '<li><i>Conclusion :</i> ' + esc(x.texte) + '</li>' : '<li><b>' + esc(x.essai) + '</b> — ' + esc(x.texte) + '</li>';
    }).join('') + '</ul>';
  }

  /**
   * La punch list d'une campagne (v19 punchListHtml_ mot pour mot, sans charte). o.maintenant (Date, facultatif) : l'heure
   * d'édition (tests). → document HTML complet.
   */
  function punchList(c, o) {
    o = o || {};
    var m = R.punchModele(c), q = quand(o.maintenant && typeof o.maintenant.getTime === 'function' ? o.maintenant : new Date());
    var ligne = function (p, i) {
      return '<tr><td class="c">' + (i + 1) + '</td><td class="ref">' + esc(p.ref) + '</td><td>' + esc(p.titre) + (p.categorie ? '<div class="pl-gris">' + esc(p.categorie) + '</div>' : '') + '</td><td>' + details(p.details) + '</td></tr>';
    };
    var table = function (titre, liste, cls) {
      return liste.length ? '<h2 class="' + cls + '">' + titre + ' (' + liste.length + ')</h2><table><thead><tr><th style="width:5%">#</th><th style="width:9%">Réf.</th><th style="width:30%">Point d’essai</th><th>Ce qui reste à lever</th></tr></thead><tbody>' + liste.map(ligne).join('') + '</tbody></table>' : '';
    };
    var acts = m.actions, nok = m.nok, res = m.reserve, obs = m.observation, ouv = m.ouverts;
    var rien = !nok.length && !res.length && !obs.length && !acts.length;
    var tableActions = acts.length ? '<h2 class="pl-act">Actions ouvertes du plan d’actions (' + acts.length + ')</h2><table><thead><tr><th style="width:5%">#</th><th>Action</th><th style="width:20%">Responsable</th><th style="width:14%">Échéance</th></tr></thead><tbody>' +
      acts.map(function (a, i) {
        return '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(a.description) + (a.notes.length ? '<div class="pl-gris">' + a.notes.map(function (n) { return '↳ ' + esc(n); }).join('<br>') + '</div>' : '') + '</td><td>' + esc(a.responsable) + '</td><td>' + (a.echeance ? jour(a.echeance) : '') + '</td></tr>';
      }).join('') + '</tbody></table>' : '';
    var sous = [m.client, m.machine, m.site].filter(Boolean).map(esc).join(' · ') + (m.revision ? (m.client || m.machine || m.site ? ' · ' : '') + 'dossier en révision ' + esc(m.revision) : '');
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Punch list — ' + esc(m.nom) + '</title><style>' + CSS + '</style></head><body>\n' +
      '<div class="pl-tete"><div><h1>Punch list — ' + esc(m.nom) + '</h1>\n' +
      '<div class="pl-sous">' + sous + '</div>\n' +
      '<div class="pl-sous">Éditée le ' + q + ' — état de la campagne à cette heure.</div></div>\n' +
      '<div></div></div>\n' +
      '<p class="pl-bilan"><b>' + m.total + ' point' + pl(m.total, '', 's') + '</b> : ' + nok.length + ' rejeté' + pl(nok.length, '', 's') + ' · ' + res.length + ' sous réserve · ' + obs.length + ' observation' + pl(obs.length, '', 's') +
      (ouv.length ? ' · <b>' + ouv.length + ' pas encore tranché' + pl(ouv.length, '', 's') + '</b> (' + ouv.map(esc).join(', ') + ')' : '') + ' · ' + acts.length + ' action' + pl(acts.length, '', 's') + ' ouverte' + pl(acts.length, '', 's') + '.</p>\n' +
      (rien ? '<div class="pl-rien">Rien à lever : aucun point rejeté, sous réserve ou en observation, aucune action ouverte.</div>' : '') + '\n' +
      table('Points rejetés', nok, 'pl-nok') + '\n' +
      table('Points sous réserve', res, 'pl-res') + '\n' +
      table('Observations', obs, 'pl-obs') + '\n' +
      tableActions + '\n' +
      '<div class="pl-pied">' + esc(m.nom) + ' — punch list éditée le ' + q + '. Le détail des essais est dans le dossier complet.</div>\n' +
      '</body></html>';
  }

  /* ======================= 📚 Dossier complet / PV (v19 construireDossierHtml_ E:6278-6704) ======================= */

  /** Date « JJ/MM/AAAA » d'un jour 'AAAA-MM-JJ' (v19 formatDate ; vide → '', autre texte rendu tel quel). */
  var date = function (j) { return j ? jour(j) : ''; };
  /**
   * Texte d'un pied de page dans une règle CSS (nom de campagne, client, machine saisis). « < » et « > » échappés en CSS
   * (\3C, \3E), comme les documents des Interventions : un « </style> » saisi ne ferme jamais la feuille de style du
   * cadre d'impression (même origine que l'appli). Le pied imprimé reste le texte saisi.
   */
  var chaineCss = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\3C ').replace(/>/g, '\\3E ').replace(/[\r\n]+/g, ' ') + '"'; };
  var POLICE_DOSSIER = '-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  /* CSS du dossier (v19 E:6424-6653, mot pour mot, sans charte : couleurs de la v19 en dur). */
  var CSS_DOSSIER = '\n' +
    '  @page { size: A4; margin: 18mm 15mm; }\n' +
    '  * { box-sizing: border-box; }\n' +
    '  body { font-family: ' + POLICE_DOSSIER + '; font-size: 11pt; color: #1a1a1a; line-height: 1.4; margin: 0; padding: 0; }\n' +
    '  h1, h2, h3 { font-weight: 700; margin: 0; }\n' +
    '  .pdf-cover { margin-bottom: 24px; position: relative; }\n' +
    '  .pdf-intro { padding-top: 6px; position: relative; }\n' +
    '  .pdf-sommaire { padding-top: 6px; position: relative; }\n' +
    '  .pdf-point { padding-top: 6px; position: relative; }\n' +
    '  .pdf-conclusion { padding-top: 6px; position: relative; }\n' +
    '  .pdf-cover-sub { color: #666; font-size: 12pt; display: flex; justify-content: space-between; align-items: baseline; }\n' +
    '  .pdf-rev { font-family: \'Courier New\', monospace; font-size: 11pt; color: #1a1a1a; background: #EFF6FF; padding: 4px 12px; border-radius: 4px; font-weight: 600; }\n' +
    '  .pdf-meta-table { width: 100%; border-collapse: collapse; margin: 16px 0; }\n' +
    '  .pdf-meta-table td { padding: 6px 10px; border-bottom: 1px solid #E8E8E6; font-size: 10pt; }\n' +
    '  .pdf-meta-table td:first-child { width: 150px; color: #666; text-transform: uppercase; font-size: 9pt; letter-spacing: 0.04em; }\n' +
    '  .pdf-summary { margin-top: 16px; padding: 12px 14px; background: #FAFAF9; border-radius: 4px; font-size: 10pt; }\n' +
    '  .pdf-refs { margin-top: 16px; }\n' +
    '  .pdf-refs-h { font-size: 9pt; text-transform: uppercase; color: #666; letter-spacing: 0.04em; font-weight: 600; margin-bottom: 6px; }\n' +
    '  .pdf-refs ul { margin: 0; padding-left: 18px; font-size: 10pt; }\n' +
    '  .pdf-refs li { padding: 2px 0; }\n' +
    '  .pdf-intro { padding-top: 6px; }\n' +
    '  .pdf-intro-h { font-size: 18pt; padding-bottom: 8px; border-bottom: 2px solid #1a1a1a; margin-bottom: 14px; }\n' +
    '  .pdf-intro-text { font-size: 11pt; white-space: pre-wrap; line-height: 1.5; }\n' +
    '  .pdf-point { padding-top: 6px; }\n' +
    '  .page-break { page-break-before: always; }\n' +
    '  .pdf-point-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1a1a1a; padding-bottom: 8px; margin-bottom: 12px; }\n' +
    '  .pdf-ref { font-family: \'Courier New\', monospace; font-size: 10pt; color: #666; margin-bottom: 2px; }\n' +
    '  .pdf-point-head h2 { font-size: 16pt; }\n' +
    '  .pdf-category { font-size: 10pt; color: #555; margin-top: 4px; }\n' +
    '  .pdf-status { padding: 4px 12px; border-radius: 999px; font-size: 10pt; font-weight: 600; white-space: nowrap; }\n' +
    '  .pdf-status-ok { background: #F0FDF4; color: #22854a; }\n' +
    '  .pdf-status-nok { background: #FEF2F2; color: #9B1C1C; }\n' +
    '  .pdf-status-wip { background: #FFFBEB; color: #B45309; }\n' +
    '  .pdf-status-reserve { background: #FFFBEB; color: #B45309; }\n' +
    '  .pdf-status-observation { background: #EFF6FF; color: #1E40AF; }\n' +
    '  .pdf-status-draft, .pdf-status-todo { background: #F4F4F2; color: #666; }\n' +
    '  .pdf-context { font-style: italic; color: #555; margin: 0 0 14px; font-size: 11pt; }\n' +
    '  .pdf-section-h { font-size: 13pt; font-weight:700; margin: 18px 0 8px; padding-bottom: 3px; border-bottom: 1px solid #E8E8E6; }\n' +
    '  .pdf-field { margin-bottom: 10px; }\n' +
    '  .pdf-field-label { font-size: 9pt; text-transform: uppercase; color: #555; letter-spacing: 0.04em; margin-bottom: 3px; font-weight: 700; }\n' +
    '  .pdf-field-value { font-size: 11pt; white-space: pre-wrap; }\n' +
    '  .pdf-protocol { counter-reset: step; padding-left: 0; list-style: none; margin: 4px 0; }\n' +
    '  .pdf-protocol li { counter-increment: step; padding: 3px 0 3px 30px; position: relative; font-size: 11pt; }\n' +
    '  .pdf-protocol li::before { content: counter(step); position: absolute; left: 0; top: 3px; width: 22px; height: 22px; background: #3d4f6b; color: #fff; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 9pt; font-weight: 600; }\n' +
    '  .pdf-images { display: grid; grid-template-columns: 1fr; gap: 12px; margin: 10px 0; page-break-inside: avoid; }\n' +
    '  .pdf-img-wrap { border: 1px solid #E8E8E6; border-radius: 4px; padding: 4px; background: #fff; page-break-inside: avoid; }\n' +
    '  .pdf-img-wrap img { width: 100%; height: auto; display: block; }\n' +
    '  .pdf-img-manque { border-style: dashed; border-color: #B42318; color: #B42318; font-size: 9pt; text-align: center; padding: 14px 6px; }\n' +
    '  .pdf-manque { border-color: #B42318; color: #B42318; }\n' +
    '  .pdf-img-caption { font-size: 9pt; color: #555; padding: 4px 2px 2px; font-style: italic; }\n' +
    '  .pdf-validation { border: 1px solid #E8E8E6; border-radius: 4px; padding: 12px 14px; margin-bottom: 14px; page-break-inside: avoid; }\n' +
    '  .pdf-valid-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid #E8E8E6; }\n' +
    '  .pdf-valid-head h4 { margin: 0; font-size: 12pt; font-weight: 700; }\n' +
    '  .pdf-crit-table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 10pt; }\n' +
    '  .pdf-crit-table th, .pdf-crit-table td { border: 1px solid #E8E8E6; padding: 5px 7px; text-align: left; vertical-align: top; }\n' +
    '  .pdf-crit-table th { background: #F4F4F2; font-size: 9pt; text-transform: uppercase; color: #555; letter-spacing: 0.03em; font-weight: 700; }\n' +
    '  .pdf-crit-status { text-align: center; font-weight: 600; }\n' +
    '  .pdf-crit-status.ok { color: #22854a; background: #F0FDF4; }\n' +
    '  .pdf-crit-status.nok { color: #9B1C1C; background: #FEF2F2; }\n' +
    '  .pdf-crit-status.pending { color: #666; }\n' +
    '  .pdf-valid-meta { display: flex; gap: 18px; font-size: 10pt; margin-top: 8px; padding-top: 6px; border-top: 1px solid #E8E8E6; color: #555; flex-wrap: wrap; }\n' +
    '  .pdf-muted { color: #666; font-style: italic; font-size: 10pt; }\n' +
    '  .pdf-conclusion-point { margin-top: 12px; margin-bottom:12px; padding: 12px 14px; background: #FAFAF9; border-left: 3px solid #1a1a1a; border-radius: 0 4px 4px 0; page-break-inside: avoid; }\n' +
    '  .pdf-conclusion-label { font-size: 9pt; text-transform: uppercase; color: #555; letter-spacing: 0.04em; font-weight: 700; margin-bottom: 4px; }\n' +
    '  .pdf-conclusion-text { font-size: 11pt; white-space: pre-wrap; }\n' +
    '  .pdf-conclusion { padding-top: 6px; }\n' +
    '  .pdf-intro-h { font-size: 18pt; background: #4a5568; color: #fff; padding: 16px 15mm; margin-left: -15mm; margin-right: -15mm; margin-bottom: 20px; font-weight: 700; letter-spacing: 0.02em; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-point-band { background: #4a5568; color: #fff; padding: 14px 15mm; margin-left: -15mm; margin-right: -15mm; margin-bottom: 18px; display: flex; align-items: center; gap: 14px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-point-band-ref { font-family: \'Courier New\', monospace; font-size: 10pt; color: rgba(255,255,255,0.6); flex-shrink: 0; }\n' +
    '  .pdf-point-band-title { font-size: 14pt; font-weight: 700; flex: 1; letter-spacing: 0.01em; }\n' +
    '  .pdf-point-band-section { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(255,255,255,0.55); flex-shrink: 0; }\n' +
    '  .pdf-intercalaire { page-break-before: always; margin: 0 -15mm; height: 257mm; overflow: hidden; padding: 88mm 20mm 20mm; box-sizing: border-box; background: #4a5568; display: flex; align-items: center; justify-content: center; flex-direction: column; text-align: center; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-intercalaire-title { font-size: 30pt; font-weight: 700; color: #fff; letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 14px; }\n' +
    '  .pdf-intercalaire-sub { font-size: 11pt; color: rgba(255,255,255,0.45); letter-spacing: 0.04em; }\n' +
    '  .pdf-intercalaire-line { width: 60px; height: 3px; background: rgba(255,255,255,0.3); margin: 16px auto; }\n' +
    '  .pdf-valid-section-head { margin-bottom: 12px; padding-bottom: 8px; border-bottom: 2px solid #1a1a1a; display: flex; align-items: baseline; gap: 10px; }\n' +
    '  .pdf-point-valid { padding-top: 6px; }\n' +
    '  .som-page { text-align: center; font-size: 9pt; color: #666; }\n' +
    '  .pdf-footer { position: fixed; bottom: 0; left: 0; right: 0; font-size: 8pt; color: #fff; background: #4a5568; display: flex; justify-content: space-between; align-items: center; padding: 5px 15mm; height: 10mm; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  @media print { .pdf-footer { display: flex; } }\n' +
    '  body { padding-bottom: 14mm; }\n' +
    '  body { counter-reset: page-num; }\n' +
    '  .page-break { counter-increment: page-num; }\n' +
    '  .pdf-cover { counter-increment: page-num; }\n' +
    '  @page { @bottom-center { content: counter(page); font-size: 8pt; color: #aaa; } }\n' +
    '  .pdf-relecture { margin: 12px 0 4px; padding: 7px 12px; border: 2px dashed #B45309; background: #FFFBEB; color: #8A3D06; font-weight: 700; font-size: 10pt; letter-spacing: 0.04em; text-transform: uppercase; text-align: center; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-materiel { padding-top: 6px; position: relative; }\n' +
    '  .pdf-mat-intro { font-size: 10pt; color: #555; margin: 0 0 8px; }\n' +
    '  .pdf-mat { width: 100%; border-collapse: collapse; font-size: 10pt; }\n' +
    '  .pdf-mat th, .pdf-mat td { border: 1px solid #E8E8E6; padding: 5px 7px; text-align: left; vertical-align: top; }\n' +
    '  .pdf-mat th { background: #F4F4F2; font-size: 9pt; text-transform: uppercase; color: #555; letter-spacing: 0.03em; font-weight: 700; }\n' +
    '  .pdf-mat td.c { text-align: center; }\n' +
    '  .pdf-mat tr { page-break-inside: avoid; }\n' +
    '  .pdf-intro-h, .pdf-point-band { margin-left: 0; margin-right: 0; padding-left: 5mm; padding-right: 5mm; }\n' +
    '  .pdf-intercalaire { margin: 0; }\n' +
    '  .pdf-sec-h { font-size: 10.5pt; text-transform: uppercase; letter-spacing: 0.06em; color: #444; border-bottom: 1px solid #ccc; padding: 0 0 3px; margin: 12px 0 8px; }\n' +
    '  .pdf-sec-statut { text-transform: none; letter-spacing: 0; font-weight: 400; color: #666; }\n' +
    '  .pdf-point-valid { padding-top: 4px; }\n' +
    '  .pdf-validation { break-inside: avoid; page-break-inside: avoid; }\n' +
    '  .pdf-crit-table tr { page-break-inside: avoid; }\n' +
    '  .pdf-crit-bornes { font-family: Menlo, Consolas, monospace; font-size: 9pt; white-space: nowrap; }\n' +
    '  .pdf-reserve { border-left: 3px solid #B45309; background: #FFFBEB; padding: 6px 10px; margin: 6px 0 10px; font-size: 10pt; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-avancement { margin: 10px 0 4px; padding: 7px 12px; border: 1.5px solid #555; font-size: 10pt; font-weight: 600; }\n' +
    '  .som-table tr { page-break-inside: avoid; }\n' +
    '  .pdf-visas { break-inside: avoid; page-break-inside: avoid; margin-top: 10mm; }\n' +
    '  .pdf-visas h3 { font-size: 12pt; margin: 0 0 4px; }\n' +
    '  .pdf-visas p { margin: 0 0 6px; font-size: 10pt; }\n' +
    '  .pdf-visa { width: 100%; border-collapse: collapse; margin-top: 6px; }\n' +
    '  .pdf-visa th, .pdf-visa td { border: 1px solid #999; padding: 6px 8px; width: 50%; text-align: left; vertical-align: top; font-size: 10pt; }\n' +
    '  .pdf-visa th { background: #F4F4F2; font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
    '  .pdf-visa .ligne { display: inline-block; min-width: 45mm; border-bottom: 1px solid #999; height: 1em; vertical-align: bottom; }\n' +
    '  .pdf-visa .cadre { height: 26mm; border: 1px dashed #aaa; margin-top: 6px; padding: 3px 5px; font-size: 8pt; color: #888; }\n' +
    '  .pdf-visa-rel { color: #8A3D06; font-weight: 700; }\n' +
    '  @media screen { body { width: 180mm; margin: 0 auto; } }\n';
  /** Couleur d'un statut au sommaire (v19 renderPdfSommaire). */
  var COULEUR_STATUT = { ok: '#22854a', nok: '#9B1C1C', wip: '#B45309', reserve: '#B45309', observation: '#1E40AF', draft: '#666', todo: '#1E40AF' };

  /** Photos du dossier (étude et essais de chaque point), avec le point qui les porte : [{ id, origine, ref }]. */
  function photosDossier(c) {
    var t = [];
    ((c && c.points) || []).forEach(function (p) {
      var ref = p.ref || p.titre || '?', voir = function (l) { (l || []).forEach(function (q) { if (q && q.id) t.push({ id: q.id, origine: q.origine || '', ref: ref }); }); };
      voir((p.etude || {}).photos);
      (p.essais || []).forEach(function (v) { voir(v.photos); });
    });
    return t;
  }
  /**
   * Images du dossier (v19 apPhotosDisponibles_ : l'appareil, puis Drive), réduites à leur taille d'impression (680 px,
   * comme les documents des Interventions) → { images: { id: dataURL }, introuvables: [id], points: ['P001', …] } (points
   * des photos introuvables, sans doublon, dans l'ordre du dossier).
   */
  function imagesDossier(code, projet, c, px) {
    var r = { images: {}, introuvables: [], points: [] }, l = photosDossier(c), faites = {};
    return Promise.all(l.map(function (q) {
      if (faites[q.id]) return faites[q.id];
      faites[q.id] = AP2.photos.lire(code, projet, q.id, 'essais', q.origine || undefined).then(function (d) {
        if (!d) return false;
        return AP2.photos.reduire(d, px || 680).then(function (x) { r.images[q.id] = x; return true; }, function () { r.images[q.id] = d; return true; });
      }, function () { return false; });
      return faites[q.id];
    })).then(function () {
      l.forEach(function (q) {
        if (r.images[q.id]) return;
        if (r.introuvables.indexOf(q.id) < 0) r.introuvables.push(q.id);
        if (r.points.indexOf(q.ref) < 0) r.points.push(q.ref);
      });
      return r;
    });
  }

  /**
   * Le dossier complet d'une campagne (v19 construireDossierHtml_, mot pour mot, sans charte). o = {
   *   relecture: vrai pour « 👁 Pour relecture » (la révision ne bouge pas, le document le dit),
   *   archive: vrai pour 📤 Archiver (pied fixe seulement, sans script : v19 pourArchive),
   *   revision, revisionDate : la révision IMPRIMÉE et sa date (diffusion : la suivante, datée du jour de Paris ;
   *     sinon celles de la campagne, défaut),
   *   aujourdhui : 'AAAA-MM-JJ' de Paris (date d'impression d'une relecture ; défaut : maintenant),
   *   images : { id de photo: dataURL } ; une photo sans image : « Photo non disponible — légende »,
   *   manque : null | { n, points } (photos introuvables, dites sur la couverture) }.
   * Les photos identiques (même contenu, ex. la copie ⎘ d'un point) ne sont imprimées qu'une fois par dossier.
   */
  function dossier(c, o) {
    o = o || {};
    var relecture = !!o.relecture, pourArchive = !!o.archive && !relecture;
    var newRev = o.revision !== undefined ? String(o.revision || '') : String(c.revision || '');
    var revDate = o.revisionDate !== undefined ? String(o.revisionDate || '') : String(c.revisionDate || '');
    var auj = o.aujourdhui || R.jourParis();
    var today = date(relecture ? auj : revDate);
    var revTexte = relecture ? (newRev ? 'Rév. ' + esc(newRev) + ' · relecture du ' + today : 'Relecture du ' + today) : 'Rév. ' + esc(newRev) + ' — ' + today;
    var images = o.images || {}, manque = o.manque || null, vues = {};
    var points = c.points || [];
    var protocolLabel = c.libelleProtocole || 'Protocole';
    var refLines = String(c.references || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var sansIntercalaires = c.intercalaires === false;
    var statut = function (p) { return R.statutEffectif(p); };
    var position = c.positionConclusion === 'debut' ? 'start' : 'end';
    /* Pied de page en marge (@page) : il ne recouvre plus la dernière ligne de chaque page et dit « page n / N » ; la page
       pose html.mb si le navigateur sait écrire dans les marges (CSSMarginRule : Chrome, Edge, Android) ; sinon (Safari)
       l'ancien pied fixe reste. L'archive (📤) garde l'ancien pied. */
    var piedMarge = !pourArchive;
    var piedGauche = ((c.nom || '') + (c.client ? ' — ' + c.client : '') + (c.machine ? ' / ' + c.machine : '') + ' — Rév. ' + (newRev || '—')).slice(0, 140);
    var piedDroite = (relecture ? 'RELECTURE — NON DIFFUSÉ · ' : '') + today + ' · page ';

    function renderPdfField(label, value) {
      if (!value || !String(value).trim()) return '';
      return '<div class="pdf-field"><div class="pdf-field-label">' + label + '</div><div class="pdf-field-value">' + esc(value) + '</div></div>';
    }
    /** Protocole numéroté (v19 renderPdfProtocol) : les « 1. » « 1) » saisis sont retirés, la liste numérote. */
    function renderPdfProtocol(text, label) {
      if (!text || !String(text).trim()) return '';
      var steps = String(text).split('\n').map(function (l) { return l.replace(/^\s*\d+[\.\)]\s*/, '').trim(); }).filter(Boolean);
      if (!steps.length) return '';
      return '<div class="pdf-field"><div class="pdf-field-label">' + esc(label || 'Protocole') + '</div>\n    <ol class="pdf-protocol">' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
    }
    /** Photos (v19 renderPdfImages) : une colonne, légende en italique ; introuvable → « Photo non disponible — légende » ; dédoublonnées sur le contenu. */
    function renderPdfImages(l) {
      if (!l || !l.length) return '';
      var items = l.map(function (q) {
        var src = images[q.id] || '';
        if (!src) return '<div class="pdf-img-wrap pdf-img-manque">Photo non disponible' + (q.legende ? ' — ' + esc(q.legende) : '') + '</div>';
        if (vues[src]) return '';
        vues[src] = true;
        return '\n      <div class="pdf-img-wrap">\n        <img src="' + esc(src) + '" alt="">\n        ' + (q.legende ? '<div class="pdf-img-caption">' + esc(q.legende) + '</div>' : '') + '\n      </div>\n    ';
      }).join('');
      return items ? '<div class="pdf-images">' + items + '</div>' : '';
    }
    function etudeVide(p) {
      var q = p.etude || {};
      return !String(p.contexte || '').trim() && !(q.photos || []).length && !['objectif', 'hypotheses', 'protocole', 'materiel', 'conclusion'].some(function (k) { return String(q[k] || '').trim(); });
    }
    /** Un essai (v19 renderPdfValidation) : réserve, champs, critères (attendu, plage acceptée, mesuré, statut), photos, opérateur et date. */
    function renderPdfValidation(v) {
      var s0 = R.statutEssai(v);
      var critRows = (v.criteres || []).map(function (k, i) {
        var s = R.statutCritere(k), bin = k.type === 'binaire', unit = bin ? '' : (k.unite || '');
        var measured = bin ? (k.mesure === 'ok' ? 'OK' : k.mesure === 'nok' ? 'NOK' : '—') : (k.mesure || '—');
        var illisible = !bin && (!k.statutManuel || k.statutManuel === 'auto') && (R.nonNumerique(k.mesure) || R.attenduIllisible(k));
        var libs = { ok: '✓ OK', nok: '✗ NOK', pending: illisible ? '⚠ illisible' : '—', reserve: 'Sous réserve' };
        return '<tr>\n      <td style="text-align:center;color:#666;">' + (i + 1) + '</td>\n      <td>' + esc(k.description || '') + '</td>\n      <td>' + esc(R.attenduTexte(k)) + '</td>\n' +
          '      <td class="pdf-crit-bornes">' + esc(bin ? '—' : (R.bornes(k) || '—')) + '</td>\n' +
          '      <td><strong>' + esc(measured) + '</strong>' + (unit && !bin && k.mesure && !R.nonNumerique(k.mesure) && !/[a-zA-Zµ°%Ω]/.test(String(k.mesure)) ? ' ' + esc(unit) : '') + '</td>\n' +
          '      <td class="pdf-crit-status ' + esc(s) + '">' + (libs[s] || esc(R.libelle(s))) + '</td>\n    </tr>';
      }).join('');
      return '\n    <div class="pdf-validation">\n      <div class="pdf-valid-head">\n        <h4>' + esc(v.nom) + '</h4>\n        <div class="pdf-status pdf-status-' + esc(s0) + '">' + esc(R.libelle(s0)) + '</div>\n      </div>\n' +
        (v.avis === 'reserve' ? '      <div class="pdf-reserve"><strong>Accepté sous réserve :</strong> ' + (v.motif && String(v.motif).trim() ? esc(v.motif) : 'motif non précisé') + '</div>\n' : '') +
        (v.objectif ? renderPdfField('Objectif de l\'essai', v.objectif) : '') +
        (v.conditions ? renderPdfField('Conditions d\'essai', v.conditions) : '') +
        (v.observations ? '\n        <div class="pdf-field">\n          <div class="pdf-field-label" style="font-weight:700;color:#1a1a1a;">Observations / résultats</div>\n          <div class="pdf-field-value">' + esc(v.observations) + '</div>\n        </div>' : '') +
        ((v.criteres || []).length ? '\n        <div class="pdf-field-label" style="font-weight:700;color:#1a1a1a;margin-top:10px;">Critères d\'acceptation</div>\n        <table class="pdf-crit-table">\n          <thead><tr>\n' +
          '            <th style="width:4%;">#</th><th>Critère</th><th style="width:17%;">Attendu</th><th style="width:17%;">Plage acceptée</th><th style="width:14%;">Mesuré</th><th style="width:10%;">Statut</th>\n          </tr></thead>\n          <tbody>' + critRows + '</tbody>\n        </table>\n      ' : '') +
        renderPdfImages(v.photos) +
        '\n      <div class="pdf-valid-meta">\n        ' + (v.operateur ? '<span><strong>Opérateur :</strong> ' + esc(v.operateur) + '</span>' : '') + '\n        ' + (v.date ? '<span><strong>Date :</strong> ' + date(v.date) + '</span>' : '') + '\n      </div>\n    </div>\n  ';
    }
    function renderPdfIntercalaire(title, sub) {
      if (sansIntercalaires) return '';
      return '\n    <section class="pdf-intercalaire">\n      <div>\n        <div class="pdf-intercalaire-title">' + esc(title) + '</div>\n        <div class="pdf-intercalaire-line"></div>\n        ' +
        (sub ? '<div class="pdf-intercalaire-sub">' + esc(sub) + '</div>' : '') + '\n      </div>\n    </section>\n  ';
    }
    /** Sommaire (v19 renderPdfSommaire) : la colonne Page (« — ») est remplie par la pagination (paginer). */
    function renderPdfSommaire() {
      var rows = points.map(function (p) {
        var s = statut(p), color = COULEUR_STATUT[s] || '#666', vs = p.essais || [];
        var vCount = vs.length, critTotal = vs.reduce(function (t, v) { return t + ((v.criteres || []).length); }, 0);
        var critOk = vs.reduce(function (t, v) { return t + (v.criteres || []).filter(function (k) { return R.statutCritere(k) === 'ok'; }).length; }, 0);
        return '\n      <tr>\n        <td class="som-ref">' + esc(p.ref) + '</td>\n        <td class="som-title">' + esc(p.titre || '—') + '</td>\n        <td class="som-cat">' + esc(p.categorie || '') + '</td>\n' +
          '        <td class="som-count">' + (vCount > 0 ? vCount + ' essai' + (vCount > 1 ? 's' : '') : '—') + '</td>\n        <td class="som-count">' + (critTotal > 0 ? critOk + '/' + critTotal : '—') + '</td>\n' +
          '        <td class="som-status" style="color:' + color + ';">' + esc(R.libelle(s)) + '</td>\n        <td class="som-page" id="som-page-' + esc(p.id) + '">—</td>\n      </tr>\n    ';
      }).join('');
      return '\n    <section class="pdf-sommaire page-break">\n      <h2 class="pdf-intro-h">Sommaire des points d\'essai</h2>\n      <table class="som-table">\n        <thead>\n          <tr>\n' +
        '            <th style="width:8%;">Réf.</th>\n            <th>Intitulé</th>\n            <th style="width:16%;">Catégorie</th>\n            <th style="width:9%;">Essais</th>\n            <th style="width:9%;">Critères OK</th>\n            <th style="width:12%;">Statut</th>\n            <th style="width:6%;">Page</th>\n' +
        '          </tr>\n        </thead>\n        <tbody>' + rows + '</tbody>\n      </table>\n    </section>\n  ';
    }
    /** Synthèse (v19 renderPdfSummary). */
    function renderPdfSummary() {
      var st = { ok: 0, nok: 0, wip: 0, todo: 0, draft: 0, reserve: 0, observation: 0 };
      points.forEach(function (p) { var s = statut(p); st[s] = (st[s] || 0) + 1; });
      return '\n    <div class="pdf-summary">\n      <strong>Synthèse :</strong>\n      <span style="color:#22854a;">' + st.ok + ' validé' + pl(st.ok, '', 's') + '</span> ·\n      <span style="color:#9B1C1C;">' + st.nok + ' rejeté' + pl(st.nok, '', 's') + '</span> ·\n' +
        '      <span style="color:#B45309;">' + st.wip + ' en cours</span> ·\n      ' + st.todo + ' à tester ·\n      ' + st.observation + ' observation' + pl(st.observation, '', 's') + ' ·\n      ' + st.reserve + ' sous réserve ·\n      ' + st.draft + ' brouillon' + pl(st.draft, '', 's') + '\n    </div>\n  ';
    }
    /** Récapitulatif du matériel (v19 renderPdfMateriel) : absent sans matériel saisi. */
    function renderPdfMateriel() {
      var liste = R.materiel(c);
      if (!liste.length) return '';
      var sans = points.filter(function (p) { return !R.decouperMateriel((p.etude || {}).materiel).length; }).map(function (p) { return p.ref || p.titre || '?'; });
      return '\n    <section class="pdf-materiel page-break">\n      <h2 class="pdf-intro-h">Récapitulatif du matériel</h2>\n      <p class="pdf-mat-intro">' + liste.length + ' matériel' + pl(liste.length, '', 's') + ' ou instrument' + pl(liste.length, '', 's') +
        ', repris du champ « Matériel / instrumentation » de chaque point d’essai.' + (sans.length ? ' Sans matériel renseigné : ' + sans.map(esc).join(', ') + '.' : '') + '</p>\n      <table class="pdf-mat">\n' +
        '        <thead><tr><th style="width:6%;">#</th><th>Matériel / instrumentation</th><th style="width:32%;">Points d’essai</th><th style="width:7%;">Nb</th><th style="width:8%;">Prêt</th></tr></thead>\n' +
        '        <tbody>' + liste.map(function (m, i) { return '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(m.nom) + '</td><td>' + m.points.map(esc).join(', ') + '</td><td class="c">' + m.points.length + '</td><td class="c">☐</td></tr>'; }).join('') + '</tbody>\n      </table>\n    </section>';
    }
    /**
     * Visas du procès-verbal (v19 renderPdfVisas) : intégrateur = visaIntegrateur, sinon l'auteur de la campagne ; « N non
     * tranché(s) » seulement s'il y en a ; les observations ne sont comptées nulle part (A10).
     */
    function renderPdfVisas(rev, dateTxt) {
      var st = { ok: 0, nok: 0, reserve: 0, autre: 0 };
      points.forEach(function (p) { var s = statut(p); if (s === 'ok' || s === 'nok' || s === 'reserve') st[s]++; else if (s !== 'observation') st.autre++; });
      var objet = String(c.visaObjet || '').trim() || 'Procès-verbal d’essais';
      var nomI = String(c.visaIntegrateur || '').trim() || String(c.auteur || '').trim(), nomC = String(c.visaClient || '').trim();
      var ligne = '<span class="ligne"></span>', n = points.length;
      return '\n    <div class="pdf-visas">\n      <h3>Visas — ' + esc(objet) + '</h3>\n      <p>Campagne « ' + esc(c.nom || '') + ' »' + (c.client ? ', ' + esc(c.client) : '') + (c.machine ? ' — ' + esc(c.machine) : '') + ' · ' + (rev ? 'révision ' + esc(rev) : 'aucune révision diffusée') + ' · ' + esc(dateTxt) + '.</p>\n' +
        '      <p>' + n + ' point' + pl(n, '', 's') + ' : ' + st.ok + ' validé' + pl(st.ok, '', 's') + ' · ' + st.reserve + ' sous réserve · ' + st.nok + ' rejeté' + pl(st.nok, '', 's') + (st.autre ? ' · ' + st.autre + ' non tranché' + pl(st.autre, '', 's') : '') + '.</p>\n' +
        '      <table class="pdf-visa">\n        <tr><th>Pour le client</th><th>Pour l’intégrateur</th></tr>\n        <tr>\n' +
        '          <td><div>Nom, fonction : ' + (nomC ? '<b>' + esc(nomC) + '</b>' : ligne) + '</div><div style="margin-top:6px;">Date : ' + ligne + '</div><div class="cadre">Visa</div></td>\n' +
        '          <td><div>Nom, fonction : ' + (nomI ? '<b>' + esc(nomI) + '</b>' : ligne) + '</div><div style="margin-top:6px;">Date : ' + ligne + '</div><div class="cadre">Visa</div></td>\n' +
        '        </tr>\n      </table>\n      ' + (relecture ? '<p class="pdf-visa-rel">Copie de relecture, non diffusée : ne pas signer.</p>' : '') + '\n    </div>';
    }

    var pointsHTML = points.map(function (p) {
      var s = statut(p), q = p.etude || {}, id = esc(p.id);
      return '\n      <section class="pdf-point page-break" data-ref="' + id + '" id="point-' + id + '">\n        <div class="pdf-point-band">\n          <span class="pdf-point-band-ref">' + esc(p.ref) + '</span>\n' +
        '          <span class="pdf-point-band-title">' + esc(p.titre) + '</span>\n          <span class="pdf-point-band-section" style="margin-left:auto;">Statut du point</span>\n          <div class="pdf-status pdf-status-' + esc(s) + '">' + esc(R.libelle(s)) + '</div>\n        </div>\n' +
        '        <h3 class="pdf-sec-h">1 · Étude préliminaire</h3>\n        ' + (etudeVide(p) ? '<p class="pdf-muted">Non renseignée.</p>' : '') + '\n' +
        '        ' + (p.categorie ? '<div class="pdf-category" style="margin-bottom:8px;">' + esc(p.categorie) + '</div>' : '') + '\n        ' + (p.contexte ? '<p class="pdf-context">' + esc(p.contexte) + '</p>' : '') + '\n' +
        '        ' + renderPdfField('Objectif', q.objectif) + '\n        ' + renderPdfField('Hypothèses / comportement attendu', q.hypotheses) + '\n        ' + renderPdfProtocol(q.protocole, protocolLabel) + '\n' +
        '        ' + renderPdfField('Matériel / instrumentation', q.materiel) + '\n' +
        '        ' + (q.conclusion && String(q.conclusion).trim() ? '\n          <div class="pdf-conclusion-point">\n            <div class="pdf-conclusion-label">Conclusion des observations préliminaires</div>\n            <div class="pdf-conclusion-text">' + esc(q.conclusion) + '</div>\n          </div>\n        ' : '') + '\n' +
        '        ' + renderPdfImages(q.photos) + '\n      </section>\n\n' +
        '      <section class="pdf-point-valid" data-ref="' + id + '">\n        <h3 class="pdf-sec-h">' + esc(p.ref) + ' · 2 · Essais de validation <span class="pdf-sec-statut">— point ' + esc(R.libelle(s).toLowerCase()) + '</span></h3>\n' +
        '        ' + (p.conclusion && String(p.conclusion).trim() ? '\n          <div class="pdf-conclusion-point" style="margin-bottom:14px;">\n            <div class="pdf-conclusion-label">Conclusion des essais</div>\n            <div class="pdf-conclusion-text">' + esc(p.conclusion) + '</div>\n          </div>\n        ' : '') + '\n' +
        '        ' + (!(p.essais || []).length ? '<p class="pdf-muted">Aucun essai de validation renseigné.</p>' : p.essais.map(renderPdfValidation).join('')) + '\n      </section>\n    ';
    }).join('');

    var introPage = c.introduction && String(c.introduction).trim() ? '\n    <section class="pdf-intro page-break">\n      <h2 class="pdf-intro-h">Contexte & objectif général</h2>\n      <div class="pdf-intro-text">' + esc(c.introduction) + '</div>\n    </section>\n  ' : '';
    var sommaireHTML = points.length ? renderPdfSommaire() : '';
    // Plan d'actions (v19 E:6362) : « N/M action(s) terminée(s) » ; barrée si faite ; « ✓ Terminé » vert / « À faire » ambre
    var acts = c.actions || [];
    var apPage = acts.length ? (function () {
      var rows = acts.map(function (item, i) {
        var fait = item.statut === 'fait', notes = item.notes || [];
        var notesHtml = notes.length ? notes.map(function (n) { return '<div style="font-size:9pt;color:#555;padding-left:8px;">↳ ' + esc(n.texte) + '</div>'; }).join('') : '';
        return '<tr>\n        <td style="text-align:center;color:#666;font-size:9pt;">' + (i + 1) + '</td>\n        <td>\n          <div style="font-weight:500;' + (fait ? 'text-decoration:line-through;color:#666;' : '') + '">' + esc(item.description) + '</div>\n          ' + notesHtml + '\n        </td>\n' +
          '        <td style="font-size:10pt;">' + esc(item.responsable || '') + '</td>\n        <td style="font-size:10pt;">' + (item.echeance ? date(item.echeance) : '') + '</td>\n' +
          '        <td style="text-align:center;font-weight:600;font-size:10pt;' + (fait ? 'color:#22854a;' : 'color:#B45309;') + '">' + (fait ? '✓ Terminé' : 'À faire') + '</td>\n      </tr>';
      }).join('');
      var faites = acts.filter(function (x) { return x.statut === 'fait'; }).length;
      var th = 'padding:6px 8px;border:1px solid #E8E8E6;font-size:9pt;color:#555;text-transform:uppercase;letter-spacing:0.03em;';
      return '\n      <section class="pdf-conclusion page-break">\n        <h2 class="pdf-intro-h">Plan d\'actions</h2>\n        <p style="font-size:10pt;color:#555;margin:0 0 12px;">' + faites + '/' + acts.length + ' action' + pl(acts.length, '', 's') + ' terminée' + pl(faites, '', 's') + '</p>\n' +
        '        <table style="width:100%;border-collapse:collapse;font-size:11pt;">\n          <thead>\n            <tr style="background:#F4F4F2;">\n' +
        '              <th style="width:4%;padding:6px 8px;border:1px solid #E8E8E6;text-align:center;font-size:9pt;color:#555;">#</th>\n              <th style="' + th + '">Action</th>\n' +
        '              <th style="width:16%;' + th + '">Responsable</th>\n              <th style="width:12%;' + th + '">Échéance</th>\n              <th style="width:12%;' + th + '">Statut</th>\n' +
        '            </tr>\n          </thead>\n          <tbody>' + rows + '</tbody>\n        </table>\n      </section>';
    })() : '';
    // Conclusion générale, précédée de son intercalaire ; visas sur sa page quand elle est en fin, sinon sur une page à eux
    var visasHTML = c.visas === false ? '' : renderPdfVisas(newRev, today);
    var visasSurConclusion = !!(c.conclusion && String(c.conclusion).trim()) && position === 'end';
    var conclusionPage = c.conclusion && String(c.conclusion).trim() ? '\n    ' + renderPdfIntercalaire('Conclusion générale', c.nom) + '\n    <section class="pdf-conclusion page-break">\n      <h2 class="pdf-intro-h">Conclusion générale</h2>\n' +
      '      <div class="pdf-intro-text">' + esc(c.conclusion) + '</div>\n      ' + renderPdfSummary() + '\n      ' + (visasSurConclusion ? visasHTML : '') + '\n    </section>\n  ' : '';
    var visasFin = visasHTML && !visasSurConclusion ? '<section class="pdf-visas-page page-break">' + visasHTML + '</section>' : '';
    var apPageFinal = apPage ? renderPdfIntercalaire('Plan d\'actions', c.nom) + apPage : '';
    var beforePoints = position === 'start' ? conclusionPage + apPageFinal : '';
    var afterPoints = position === 'end' ? conclusionPage + apPageFinal : '';
    var nonTranches = points.filter(function (p) { return ['todo', 'wip', 'draft'].indexOf(statut(p)) >= 0; }).length;

    return '<!DOCTYPE html><html><head><meta charset="UTF-8">' + (piedMarge ? '<script>if (typeof CSSMarginRule !== "undefined") document.documentElement.className = "mb";<\/script>' : '') +
      '<title>Rapport d\'essais — ' + esc(c.nom) + ' — Rév. ' + esc(newRev || '—') + (relecture ? ' — RELECTURE' : '') + '</title>\n<style>' + CSS_DOSSIER +
      (piedMarge ? '  @page { size: A4; margin: 18mm 15mm 20mm;\n' +
        '    @bottom-left { content: ' + chaineCss(piedGauche) + '; font: 8pt ' + POLICE_DOSSIER + '; color: #fff; background: #4a5568; padding-left: 15mm; margin-left: -15mm; margin-bottom: 7mm; vertical-align: middle; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
        '    @bottom-center { content: ""; background: #4a5568; margin-bottom: 7mm; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
        '    @bottom-right { content: ' + chaineCss(piedDroite) + ' counter(page) " / " counter(pages); font: 8pt ' + POLICE_DOSSIER + '; color: #fff; background: #4a5568; padding-right: 15mm; margin-right: -15mm; margin-bottom: 7mm; vertical-align: middle; text-align: right; print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n' +
        '  }\n  @media print { html.mb .pdf-footer { display: none !important; } }\n' : '') +
      '</style></head><body>\n<div class="pdf-cover">\n  <h1>' + esc(c.nom) + '</h1>\n  <div class="pdf-cover-sub">\n    <span>Rapport d\'essais industriels</span>\n    <span class="pdf-rev">' + revTexte + '</span>\n  </div>\n' +
      '  ' + (relecture ? '<div class="pdf-relecture">Relecture — non diffusé · imprimé le ' + today + ' · ' + (newRev ? 'la révision ' + esc(newRev) + ' reste en vigueur' : 'aucune révision diffusée') + '</div>' : '') + '\n' +
      '  ' + (nonTranches ? '<div class="pdf-avancement">Rapport d’avancement : ' + nonTranches + ' point' + pl(nonTranches, '', 's') + ' sur ' + points.length + ' pas encore tranché' + pl(nonTranches, '', 's') + ' (à tester, en cours ou brouillon) à la date du rapport.</div>' : '') + '\n' +
      '  ' + (manque ? '<div class="pdf-avancement pdf-manque">⚠ ' + manque.n + ' photo' + pl(manque.n, '', 's') + ' non disponible' + pl(manque.n, '', 's') + ' au moment de l’impression (points ' + esc(manque.points.join(', ')) + ') : la mention « Photo non disponible » les remplace dans le dossier.</div>' : '') + '\n' +
      '  <table class="pdf-meta-table">\n' +
      '    ' + (c.client ? '<tr><td>Client</td><td>' + esc(c.client) + '</td></tr>' : '') + '\n    ' + (c.machine ? '<tr><td>Machine / Installation</td><td>' + esc(c.machine) + '</td></tr>' : '') + '\n' +
      '    ' + (c.site ? '<tr><td>Site</td><td>' + esc(c.site) + '</td></tr>' : '') + '\n    ' + (c.auteur ? '<tr><td>Auteur</td><td>' + esc(c.auteur) + '</td></tr>' : '') + '\n' +
      '    ' + (relecture ? '<tr><td>Date d\'impression</td><td>' + today + ' — relecture, non diffusé</td></tr>\n    <tr><td>Indice de révision</td><td>' + (newRev ? esc(newRev) + (revDate ? ' du ' + date(revDate) : '') + ' (inchangé)' : 'aucun (jamais diffusé)') + '</td></tr>'
        : '<tr><td>Date du rapport</td><td>' + today + '</td></tr>\n    <tr><td>Indice de révision</td><td>' + esc(newRev) + '</td></tr>') + '\n' +
      '    <tr><td>Nombre de points</td><td>' + points.length + '</td></tr>\n  </table>\n' +
      '  ' + (refLines.length ? '\n    <div class="pdf-refs">\n      <div class="pdf-refs-h">Documents de référence</div>\n      <ul>\n        ' + refLines.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '\n      </ul>\n    </div>\n  ' : '') + '\n' +
      '  ' + renderPdfSummary() + '\n</div>\n' + introPage + '\n' + sommaireHTML + '\n' + renderPdfMateriel() + '\n' + beforePoints + '\n' + pointsHTML + '\n' + afterPoints + '\n' + visasFin + '\n' +
      '<div class="pdf-footer">\n  <span>' + esc(c.nom) + (c.client ? ' — ' + esc(c.client) : '') + (c.machine ? ' / ' + esc(c.machine) : '') + ' — Rév. ' + esc(newRev || '—') + '</span>\n' +
      '  <span>' + (relecture ? 'RELECTURE — NON DIFFUSÉ · ' : '') + today + '</span>\n</div>\n\n</body></html>';
  }
  /**
   * Le dossier avec la colonne Page du sommaire remplie (ajout X8 : la v19 ne la remplissait que dans la fenêtre
   * d'impression ; le PDF déposé avait une colonne vide, A13). pages = { <id du point>: n° } (paginer).
   */
  function avecPages(html, pages) {
    var h = String(html || '');
    Object.keys(pages || {}).forEach(function (id) {
      h = h.split('<td class="som-page" id="som-page-' + esc(id) + '">—</td>').join('<td class="som-page" id="som-page-' + esc(id) + '">' + esc(pages[id]) + '</td>');
    });
    return h;
  }

  /**
   * N° de page du sommaire (v19 essaisPaginer_ E:6735, même calcul) : rejoue la mise en page A4 du dossier écrit dans `doc`
   * (largeur imprimable 180 mm, hauteur 297 − 18 − margeBasMm) : chaque saut forcé ouvre une page, un bloc insécable qui ne
   * tient plus passe à la suivante, le reste coule. Remplit les cases « som-page-<id du point> » TOUT DE SUITE (la v19 le
   * faisait 150 ms après les polices, dans la fenêtre : le cadre caché imprime dès que le document est prêt, R7) ; à
   * appeler sur un document prêt (polices et images). → { <id du point>: n° de page }.
   */
  function paginer(doc, margeBasMm) {
    var win = doc.defaultView, MM = 96 / 25.4;
    var H = (297 - 18 - margeBasMm) * MM;
    var style = function (el) { return win.getComputedStyle(el); };
    /* Hauteur d'un bloc, marges comprises. Les marges qui touchent un saut de page disparaissent à l'impression : celle du
       haut quand le bloc ouvre une page, celle du bas quand il la ferme. */
    function mesure(el) {
      var cs = style(el);
      return { h: el.getBoundingClientRect().height, mt: parseFloat(cs.marginTop) || 0, mb: parseFloat(cs.marginBottom) || 0 };
    }
    function saut(el) {
      var cs = style(el);
      return cs.breakBefore === 'page' || cs.breakBefore === 'always' || cs.pageBreakBefore === 'always';
    }
    function insecable(el) {
      var cs = style(el);
      return cs.breakInside === 'avoid' || cs.pageBreakInside === 'avoid' || el.tagName === 'TR' || el.tagName === 'IMG';
    }
    function visible(el) {
      return el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && style(el).display !== 'none' && !el.classList.contains('pdf-footer');
    }
    var page = 1, pris = 0, debut = {};
    function nouvellePage() { page++; pris = 0; }
    function placer(el, premier) {
      if (!premier && saut(el) && pris > 0) nouvellePage();
      var m = mesure(el), haut = pris > 0 ? m.mt : 0;
      if (el.classList && el.classList.contains('pdf-point') && el.getAttribute('data-ref')) debut[el.getAttribute('data-ref')] = page;
      if (pris + haut + m.h <= H + 1) { pris += haut + m.h + m.mb; return; }
      var enfants = Array.prototype.filter.call(el.children || [], visible);
      if (insecable(el) && m.h <= H) { nouvellePage(); pris = m.h + m.mb; return; }
      if (!enfants.length) { pris += haut + m.h; while (pris > H + 1) { page++; pris -= H; } pris += m.mb; return; }
      /* Le bloc déborde : on descend dans ses enfants ; ce qui n'est pas à eux (bordures, rembourrage) est réparti avant et
         après. */
      var somme = 0;
      enfants.forEach(function (e) { var x = mesure(e); somme += x.h + x.mt + x.mb; });
      var reste = Math.max(0, m.h - somme) / 2;
      pris += haut + reste;
      enfants.forEach(function (e) { placer(e, false); });
      pris += reste;
      while (pris > H + 1) { page++; pris -= H; }
      pris += m.mb;
    }
    Array.prototype.filter.call(doc.body.children, visible).forEach(function (el, i) { placer(el, i === 0); });
    Object.keys(debut).forEach(function (r) { var cell = doc.getElementById('som-page-' + r); if (cell) cell.textContent = debut[r]; });
    return debut;
  }

  AP2.essaisDocs = { punchList: punchList, dossier: dossier, paginer: paginer, avecPages: avecPages, photos: photosDossier, images: imagesDossier };
})();
