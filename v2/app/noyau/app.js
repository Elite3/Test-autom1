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

  /* Tous les appels passent par le magasin : il détecte la perte et le retour du réseau. */
  AP2.rpc = AP2.magasin.appel;

  /** Indicateur d'état (bas du menu + barre haute) et fenêtre de synchronisation. */
  function peindreEtat(r) {
    var classe = r.conflits.length || r.refusees.length ? 'erreur' : !r.enLigne ? 'attente' : '';
    var texte = r.conflits.length ? r.conflits.length + ' conflit' + (r.conflits.length > 1 ? 's' : '') + ' à résoudre'
      : r.refusees.length ? r.refusees.length + ' modification' + (r.refusees.length > 1 ? 's' : '') + ' refusée' + (r.refusees.length > 1 ? 's' : '')
      : !r.enLigne ? 'Hors ligne' + (r.attente ? ' · ' + r.attente + ' en attente' : '')
      : r.synchro ? 'Synchronisation…'
      : r.attente ? r.attente + ' en attente' : 'Synchronisé avec le Drive';
    var s = $('statut');
    s.className = 'statut ' + classe;
    s.querySelector('span').textContent = texte;
    var c = $('statut-court');
    c.parentNode.className = 'statut-court ' + classe;
    c.textContent = !r.enLigne ? 'Hors ligne' + (r.attente ? ' · ' + r.attente : '') : r.conflits.length ? 'Conflit' : r.synchro ? 'Synchro…' : 'En ligne';
  }

  function fenetreSynchro() {
    var ops = AP2.magasin.file(), r = AP2.magasin.etat();
    var LIB = { attente: ['res', 'En attente'], envoi: ['cours', 'Envoi…'], conflit: ['nok', 'Conflit'], refusee: ['nok', 'Refusée'] };
    var corps = '<p>' + (r.enLigne ? 'Connecté au Drive.' : 'Hors ligne : la navigation continue sur les données chargées ; vos saisies partiront au retour du réseau.') +
      (r.le ? ' Dernière copie : ' + esc(ui.date(r.le)) + '.' : '') + '</p>' +
      (ops.length ? '<div style="display:grid;gap:8px">' + ops.map(function (o) {
        var l = LIB[o.etat] || ['cours', o.etat];
        return '<div class="ligne" data-op="' + esc(o.id) + '"><div class="rang" style="justify-content:space-between"><b>' + esc(o.code) + ' · ' + esc(o.quoi) + '</b>' + ui.etat(l[0], l[1]) + '</div>' +
          '<span class="attenue">' + esc(ui.date(o.le)) + (o.message ? ' · ' + esc(o.message) : '') + '</span>' +
          (o.etat === 'conflit' || o.etat === 'refusee' ? '<div class="rang">' +
            (o.etat === 'conflit' ? '<button class="btn" type="button" data-choix="reappliquer">Réappliquer sur la version actuelle</button>' : '<button class="btn" type="button" data-choix="reessayer">Réessayer</button>') +
            '<button class="btn danger" type="button" data-choix="abandonner">' + (o.a === 'envoyerPhoto' ? 'Abandonner (effacer la photo)' : 'Abandonner ma modification') + '</button></div>' : '') + '</div>';
      }).join('') + '</div>' : ui.vide('Aucune modification en attente.'));
    var m = ui.modale({ titre: 'Synchronisation', corps: corps, actions: [{ libelle: 'Fermer' }].concat(r.enLigne && r.attente ? [{ libelle: 'Synchroniser maintenant', prim: true, fn: function () { return AP2.magasin.synchroniser(); } }] : []) });
    m.racine.addEventListener('click', function (e) {
      var b = e.target.closest('[data-choix]'); if (!b) return;
      var id = b.closest('[data-op]').dataset.op, choix = b.dataset.choix, op = ops.filter(function (o) { return o.id === id; })[0];
      var faire = function () {
        b.disabled = true;
        AP2.magasin.resoudre(id, choix).then(function () { m.fermer(); ui.toast(choix === 'abandonner' ? 'Modification abandonnée' : 'Modification renvoyée'); afficher(); }, function (err) { m.erreur(err.message); b.disabled = false; });
      };
      // une photo pas encore envoyée n'existe que sur cet appareil : on ne l'efface qu'avec l'accord explicite
      if (choix === 'abandonner' && op && op.a === 'envoyerPhoto') {
        ui.modale({ titre: 'Effacer cette photo ?', corps: '<p>Elle n\'a pas été envoyée : son image n\'existe que sur cet appareil et sera effacée définitivement, avec sa légende.</p>',
          actions: [{ libelle: 'Garder la photo' }, { libelle: 'Effacer la photo', danger: true, fn: function () { faire(); } }] });
        return;
      }
      faire();
    });
  }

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
    if (window.AP2_DEMO) {
      var coupe = !AP2.magasin.etat().enLigne;
      var demo = ui.el('<div style="display:grid;gap:8px;border-top:1px dashed var(--bord);padding-top:10px"><span class="attenue">Démonstration</span>' +
        '<button class="btn" type="button" id="demo-reseau">' + (coupe ? 'Rétablir le réseau' : 'Simuler une coupure réseau') + '</button>' +
        '<button class="btn" type="button" id="demo-collegue">Un collègue modifie l\'affaire 24-117</button></div>');
      demo.querySelector('#demo-reseau').addEventListener('click', function () { window.AP2_DEMO.reseau(!coupe); b.remove(); ui.toast(coupe ? 'Réseau rétabli : synchronisation' : 'Réseau coupé (simulation)', 'info'); });
      demo.querySelector('#demo-collegue').addEventListener('click', function () { window.AP2_DEMO.collegue('24-117'); b.remove(); ui.toast('Un collègue vient de modifier 24-117 sur le serveur', 'info'); });
      b.appendChild(demo);
    }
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
    AP2.magasin.sur(peindreEtat);
    $('statut').addEventListener('click', fenetreSynchro);
    $('statut-court').parentNode.addEventListener('click', fenetreSynchro);
    // Tout charger tant que le réseau est là : la navigation continuera s'il tombe.
    var deja = AP2.magasin.estCharge();
    if (deja) afficher(); else ui.chargement($('zone'), 'Chargement des affaires…');
    AP2.magasin.demarrer().then(function () {
      domaines.forEach(function (d) { charger(d).catch(function () {}); });
      if (!deja) afficher();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
