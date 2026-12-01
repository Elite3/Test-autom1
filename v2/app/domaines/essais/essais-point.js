/* Essais : l'écran d'un point (v19 renderPointDetail E:5462). Tranche E2 : le retour au tableau de bord et le titre du
   point ; l'étude, les essais, les critères et les photos arrivent avec les tranches E3 et E4. */
(function () {
  var esc = AP2.ui.esc;
  var E = AP2.essais = AP2.essais || {};
  /**
   * HTML de l'écran d'un point. o = { hashTableau, onglet ('etude' | 'essais') }. Le bouton « ← Retour au tableau de bord »
   * (id ess-retour) est servi par essais.js : il revient par l'historique quand le point a été ouvert depuis le tableau.
   */
  E.htmlPoint = function (p, o) {
    if (!p) return '';
    return '<div class="ess-point" data-onglet="' + esc((o && o.onglet) || 'etude') + '">' +
      '<a class="btn ess-retour" id="ess-retour" href="#' + esc((o && o.hashTableau) || 'essais') + '">← Retour au tableau de bord</a>' +
      '<h2 class="ess-point-titre"><span class="ess-ref">' + esc(p.ref) + '</span> ' + esc(p.titre || 'Sans titre') + '</h2>' +
      '<p class="ess-point-bientot">Le détail du point (étude, essais, critères, photos) arrive avec les tranches E3 et E4.</p></div>';
  };
})();
