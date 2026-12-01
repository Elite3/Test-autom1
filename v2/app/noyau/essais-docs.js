/* Documents du module Essais, mise en page de la v19 (AT_Essais punchListHtml_ E:5947 ; le dossier complet arrive en E6).
   - punchList(campagne, o) : « ⚠ Punch list », ce qui reste à lever sur une ou deux pages A4 (points rejetés, sous
     réserve, observations, actions ouvertes du plan d'actions), datée à la minute : une copie périmée se reconnaît.
     Imprimée seulement (cadre caché de l'appli), JAMAIS déposée dans le Drive (v19 identique).
   Le contenu vient des règles partagées (ESSAIS_.punchModele, punchDetails : seuls les essais qui comptent). Sans charte
   d'entreprise (commune, à venir) : les couleurs EXACTES de la v19 sans charte (#333, #ddd, #eee ; sections #9B1C1C,
   #B45309, #1E40AF), en dur ici, hors des domaines (couleurs du papier, pas de l'apparence de l'appli, R8 / A20). Ni
   logos ni police embarquée (la charte les apportera). Aucun script dans la page. */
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

  AP2.essaisDocs = { punchList: punchList };
})();
