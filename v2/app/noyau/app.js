/* Coquille : menu, routeur (#route/param…), chargement des domaines à la demande depuis Drive.
   Un domaine s'enregistre avec AP2.domaine({ id, vues: { route: function (zone, params, ctx) {} } }).
   Les domaines et leurs routes sont annoncés par le manifeste (window.AP2_AMORCE.domaines), donc la
   coquille sait quel fichier charger avant de l'avoir chargé. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var ui = AP2.ui, esc = ui.esc;
  var A = window.AP2_AMORCE || {};
  var NIVEAUX = ['lecture', 'ecriture', 'admin'];
  var vues = {}, charges = {}, enCours = {};

  AP2.domaine = function (def) {
    Object.keys(def.vues).forEach(function (r) { vues[r] = def.vues[r]; });
    charges[def.id] = true;
  };

  var domaines = (A.domaines || []).slice().sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); });
  function domaineDeRoute(route) { return domaines.filter(function (d) { return (d.routes || []).indexOf(route) >= 0; })[0]; }

  /** Charge les fichiers d'un domaine depuis Drive (via le serveur) et les injecte. */
  function charger(d) {
    if (charges[d.id]) return Promise.resolve();
    if (enCours[d.id]) return enCours[d.id];
    var f = d.fichiers || { css: [], js: [] };
    enCours[d.id] = Promise.all((f.css || []).concat(f.js || []).map(function (n) { return AP2.rpc('pages', 'fichier', { nom: n }).then(function (t) { return [n, t]; }); }))
      .then(function (paires) {
        paires.forEach(function (p) {
          var el = document.createElement(/\.css$/.test(p[0]) ? 'style' : 'script');
          el.textContent = p[1] + (/\.js$/.test(p[0]) ? '\n//# sourceURL=' + p[0] : '');
          el.dataset.fichier = p[0];
          document.head.appendChild(el);
        });
        if (!charges[d.id]) throw new Error('Le domaine « ' + d.id + ' » ne s\'est pas enregistré.');
      })
      .catch(function (e) { delete enCours[d.id]; throw e; });
    return enCours[d.id];
  }

  var ctx = {
    rpc: AP2.rpc, ui: ui, moi: A.moi || { email: '', role: 'lecture' },
    peut: function (niveau) { return NIVEAUX.indexOf(ctx.moi.role) >= NIVEAUX.indexOf(niveau); },
    aller: function (hash) { if (location.hash === '#' + hash) afficher(); else location.hash = hash; },
    /** Fil d'Ariane : [[libellé, hash?], …] */
    fil: function (items) {
      document.getElementById('fil').innerHTML = items.map(function (it, i) {
        return i < items.length - 1 && it[1] ? '<a href="#' + esc(it[1]) + '" style="color:inherit">' + esc(it[0]) + '</a>' : '<b>' + esc(it[0]) + '</b>';
      }).join('<span aria-hidden="true">›</span>');
    }
  };
  AP2.ctx = ctx;

  function peindreMenu(route) {
    var d = domaineDeRoute(route);
    document.getElementById('nav').innerHTML = domaines.filter(function (x) { return x.menu !== false; }).map(function (x) {
      return '<a href="#' + esc(x.routes[0]) + '"' + (d && d.id === x.id ? ' aria-current="page"' : '') + '>' + esc(x.titre) + '</a>';
    }).join('');
  }

  function afficher() {
    var morceaux = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    var route = morceaux[0] || (domaines[0] && domaines[0].routes[0]) || '';
    var params = morceaux.slice(1);
    var zone = document.getElementById('zone');
    peindreMenu(route);
    var d = domaineDeRoute(route);
    if (!d) { zone.innerHTML = ui.vide('Page inconnue : « ' + route + ' ».', '<a class="btn" href="#">Accueil</a>'); return; }
    ctx.fil([[d.titre]]);
    ui.chargement(zone);
    charger(d).then(function () {
      var v = vues[route];
      if (!v) throw new Error('Vue absente : ' + route);
      zone.innerHTML = '';
      v(zone, params, ctx);
      zone.focus({ preventScroll: true });
    }).catch(function (e) { ui.panne(zone, e, afficher); });
  }

  function demarrer() {
    if (A.apparence) AP2.appliquerApparence(A.apparence);
    document.getElementById('marque').textContent = A.nomCible || 'AutoPilot';
    document.getElementById('moi').textContent = (ctx.moi.email || '') + ' · ' + ctx.moi.role;
    document.getElementById('btn-apparence').addEventListener('click', AP2.ouvrirApparence);
    AP2.version = A.version || '?';
    window.addEventListener('hashchange', afficher);
    afficher();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
