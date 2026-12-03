/* Menu du téléphone (≤ 760 px) : le menu latéral .lateral devient un tiroir, ouvert par le bouton .menu-mobile.
   À copier avec apparence.js : sans ce script, le bouton ☰ est inerte.

   Balisage attendu (voir demo.html) :
     <nav class="lateral" id="lateral" aria-label="Menu principal">…</nav>
     <button class="btn icone menu-mobile" type="button" aria-label="Ouvrir le menu" aria-controls="lateral"
             aria-expanded="false">…</button>

   Comportement : ouverture → classe .ouvert, aria-expanded="true", voile cliquable, focus sur le premier lien ;
   fermeture (bouton, voile, Échap, clic sur un lien, passage en grand écran) → focus rendu au bouton.
   Fermé, le tiroir est en visibility:hidden (composants.css) : ses liens sortent de l'ordre de tabulation. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var PETIT = '(max-width: 760px)';

  function brancher(btn) {
    var lat = document.getElementById(btn.getAttribute('aria-controls'));
    if (!lat) return;
    var voile = null;

    function ouvert() { return lat.classList.contains('ouvert'); }
    function fermer(rendreFocus) {
      if (!ouvert()) return;
      lat.classList.remove('ouvert');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-label', 'Ouvrir le menu');
      if (voile) { voile.parentNode.removeChild(voile); voile = null; }
      if (rendreFocus !== false) btn.focus();
    }
    function ouvrir() {
      lat.classList.add('ouvert');
      btn.setAttribute('aria-expanded', 'true');
      btn.setAttribute('aria-label', 'Fermer le menu');
      voile = document.createElement('div');
      voile.className = 'voile';
      voile.addEventListener('click', function () { fermer(); });
      document.body.appendChild(voile);
      var premier = lat.querySelector('a[href], button:not([disabled])');
      if (premier) premier.focus();
    }

    btn.addEventListener('click', function () { if (ouvert()) fermer(); else ouvrir(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ouvert()) fermer(); });
    // Un lien choisi dans le tiroir ferme le menu (la page change ou défile), sans voler le focus à la page.
    lat.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href]')) fermer(false); });
    // Retour en grand écran : le tiroir n'existe plus, on retire voile et état ouvert.
    if (window.matchMedia) {
      var mq = window.matchMedia(PETIT);
      var change = function () { if (!mq.matches) fermer(false); };
      if (mq.addEventListener) mq.addEventListener('change', change); else if (mq.addListener) mq.addListener(change);
    }
  }

  function demarrer() { Array.prototype.forEach.call(document.querySelectorAll('.menu-mobile[aria-controls]'), brancher); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
