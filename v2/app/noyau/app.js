/* Coquille : menu latéral, barre haute, routeur (#route/param…), chargement des domaines à la demande depuis Drive.
   Un domaine s'enregistre avec AP2.domaine({ id, vues: { route: function (zone, params, ctx) {} } }).
   Les domaines, leurs routes et leur icône sont annoncés par le manifeste (window.AP2_AMORCE.domaines) : la
   coquille sait quel fichier charger avant de l'avoir chargé. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var ui = AP2.ui, esc = ui.esc;
  var A = window.AP2_AMORCE || {};
  var NIVEAUX = ['lecture', 'ecriture', 'admin'];
  var vues = {}, charges = {}, enCours = {};
  var $ = function (id) { return document.getElementById(id); };

  AP2.domaine = function (def) {
    Object.keys(def.vues).forEach(function (r) { vues[r] = def.vues[r]; });
    charges[def.id] = true;
  };

  var domaines = (A.domaines || []).slice().sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); });
  function domaineDeRoute(route) { return domaines.filter(function (d) { return (d.routes || []).indexOf(route) >= 0; })[0]; }

  /* État de la liaison avec le serveur, affiché en bas du menu et dans la barre haute. */
  var rpcBrut = AP2.rpc;
  function etat(ok, texte) {
    ['statut', 'statut-court'].forEach(function (id) {
      var el = $(id); if (!el) return;
      var cible = el.classList.contains('statut') ? el : el.parentNode;
      cible.classList.toggle('erreur', !ok);
    });
    var s = $('statut'); if (s) s.querySelector('span').textContent = texte;
    var c = $('statut-court'); if (c) c.textContent = ok ? 'Drive' : 'Hors ligne';
  }
  AP2.rpc = function (d, a, x) {
    return rpcBrut(d, a, x).then(function (r) { etat(true, 'Connecté au Drive'); return r; }, function (e) {
      if (e.code === 'RESEAU') etat(false, 'Serveur injoignable'); else etat(true, 'Connecté au Drive');
      throw e;
    });
  };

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
    rpc: function (d, a, x) { return AP2.rpc(d, a, x); }, ui: ui, moi: A.moi || { email: '', role: 'lecture' },
    peut: function (niveau) { return NIVEAUX.indexOf(ctx.moi.role) >= NIVEAUX.indexOf(niveau); },
    aller: function (hash) { if (location.hash === '#' + hash) afficher(); else location.hash = hash; },
    /** Fil d'Ariane : [[libellé, hash?], …] */
    fil: function (items) {
      $('fil').innerHTML = items.map(function (it, i) {
        return i < items.length - 1 && it[1] ? '<a href="#' + esc(it[1]) + '">' + esc(it[0]) + '</a>' : '<b>' + esc(it[0]) + '</b>';
      }).join('<span class="barre-oblique" aria-hidden="true">/</span>');
    },
    /** Élément en cours, rappelé en bas du menu : { titre, libelle, hash } ou null. */
    contexte: function (c) {
      var el = $('contexte');
      if (!c) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      el.innerHTML = '<small>' + esc(c.titre) + '</small><a href="#' + esc(c.hash) + '">' + esc(c.libelle) + '</a>';
    }
  };
  AP2.ctx = ctx;

  function peindreMenu(route) {
    var d = domaineDeRoute(route);
    $('nav').innerHTML = domaines.filter(function (x) { return x.menu !== false; }).map(function (x) {
      return '<a href="#' + esc(x.routes[0]) + '"' + (d && d.id === x.id ? ' aria-current="page"' : '') + '>' + AP2.icone(x.icone) + '<span>' + esc(x.titre) + '</span></a>';
    }).join('');
  }

  function menuMobile(ouvert) {
    $('lateral').classList.toggle('ouvert', ouvert);
    $('voile-menu').hidden = !ouvert;
    $('btn-menu').setAttribute('aria-expanded', ouvert);
    $('btn-menu').setAttribute('aria-label', ouvert ? 'Fermer le menu' : 'Ouvrir le menu');
  }

  function afficher() {
    var morceaux = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    var route = morceaux[0] || (domaines[0] && domaines[0].routes[0]) || '';
    var params = morceaux.slice(1);
    var zone = $('zone');
    menuMobile(false);
    peindreMenu(route);
    var d = domaineDeRoute(route);
    if (!d) { ctx.fil([['Page inconnue']]); zone.innerHTML = ui.vide('Page inconnue : « ' + route + ' ».', '<a class="btn" href="#">Accueil</a>'); return; }
    ctx.fil([[d.titre]]);
    ui.chargement(zone);
    charger(d).then(function () {
      var v = vues[route];
      if (!v) throw new Error('Vue absente : ' + route);
      zone.innerHTML = '';
      v(zone, params, ctx);
      zone.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }).catch(function (e) { ui.panne(zone, e, afficher); });
  }

  function bulleCompte() {
    var deja = document.querySelector('.bulle');
    var bouton = $('avatar');
    if (deja) { deja.remove(); bouton.setAttribute('aria-expanded', 'false'); return; }
    var b = ui.el('<div class="bulle" role="dialog" aria-label="Votre compte"><div><b>' + esc(ctx.moi.email) + '</b><p class="attenue">Rôle : ' + esc(ctx.moi.role) + '</p></div>' +
      '<button class="btn" type="button" data-app>' + AP2.icone('palette') + ' Apparence</button><p class="attenue">' + esc(A.nomCible || 'AutoPilot') + ' · interface v' + esc(A.version || '?') + '</p></div>');
    b.querySelector('[data-app]').addEventListener('click', function () { b.remove(); AP2.ouvrirApparence(); });
    document.body.appendChild(b);
    bouton.setAttribute('aria-expanded', 'true');
    setTimeout(function () {
      document.addEventListener('click', function fermer(e) {
        if (!b.contains(e.target) && e.target !== bouton) { b.remove(); bouton.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', fermer); }
      });
    }, 0);
  }

  function initiales(email) {
    var n = String(email || '?').split('@')[0].split(/[._-]+/).filter(Boolean);
    return ((n[0] || '?')[0] + (n[1] ? n[1][0] : '')).toUpperCase();
  }

  function demarrer() {
    if (A.apparence) AP2.appliquerApparence(A.apparence);
    $('nom-cible').textContent = String(A.nomCible || 'AutoPilot').replace(/^AutoPilot\s*/, '') || 'v2';
    $('version').textContent = 'Interface v' + (A.version || '?');
    AP2.version = A.version || '?';
    $('avatar').textContent = initiales(ctx.moi.email);
    $('avatar').setAttribute('aria-label', 'Votre compte : ' + ctx.moi.email);
    $('avatar').addEventListener('click', bulleCompte);
    $('btn-apparence').innerHTML = AP2.icone('palette') + '<span class="txt">Apparence</span>';
    $('btn-apparence').setAttribute('aria-label', 'Apparence');
    $('btn-apparence').addEventListener('click', AP2.ouvrirApparence);
    $('btn-menu').innerHTML = AP2.icone('menu');
    $('btn-menu').addEventListener('click', function () { menuMobile(!$('lateral').classList.contains('ouvert')); });
    $('voile-menu').addEventListener('click', function () { menuMobile(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') menuMobile(false);
      var champ = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
      if (e.key === '/' && !champ) { var r = document.querySelector('[data-raccourci="/"]'); if (r) { e.preventDefault(); r.focus(); } }
    });
    window.addEventListener('hashchange', afficher);
    afficher();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
