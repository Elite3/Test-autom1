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

  /** Heure d'un aller-retour : « 14:32 », avec le jour s'il n'est pas d'aujourd'hui (v19 apHeure_). */
  function heureSauve(iso) {
    var d = new Date(iso || ''); if (isNaN(d)) return '';
    var h = ui.heure(iso);
    return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + h;
  }
  /** Badge d'état en bas à droite (v19 #autopilot-badge) : [texte, classe, à toucher]. */
  function texteBadge(r) {
    if (r.conflits.length) return ['⚠ conflit — toucher', 'erreur', true];
    if (r.refusees.length) return ['⚠ envoi en échec — toucher', 'erreur', true];
    if (r.stockagePlein) return ['⚠ stockage plein', 'erreur', true];
    var photos = r.photos ? '  • ' + r.photos + ' photo' + (r.photos > 1 ? 's' : '') : '';
    if (!r.enLigne) return ['○ hors ligne' + (r.attente ? ' · ' + r.attente : '') + photos, 'attente'];
    if (r.synchro) return ['↻ envoi' + photos, 'envoi'];
    if (r.attente) return ['● à envoyer' + photos, 'local'];
    return ['✓ sauvé' + (r.le ? ' ' + heureSauve(r.le) : ''), 'ok'];
  }
  var flashJusqua = 0, flashMinuterie = null;
  /** Message passager dans le badge (réponse du bouton ↻), puis retour à l'état réel. */
  function flash(texte, classe) {
    var b = $('badge-synchro');
    b.textContent = texte; b.className = 'badge-synchro ' + classe;
    flashJusqua = Date.now() + 2600;
    clearTimeout(flashMinuterie);
    flashMinuterie = setTimeout(function () { flashJusqua = 0; peindreEtat(AP2.magasin.etat()); }, 2600);
  }

  /** Indicateurs d'état : bas du menu, badge en bas à droite, bandeaux « Hors ligne » et « Envoi en échec ». */
  function peindreEtat(r) {
    var classe = r.conflits.length || r.refusees.length || r.stockagePlein ? 'erreur' : !r.enLigne ? 'attente' : '';
    var texte = r.conflits.length ? r.conflits.length + ' conflit' + (r.conflits.length > 1 ? 's' : '') + ' à résoudre'
      : r.refusees.length ? r.refusees.length + ' modification' + (r.refusees.length > 1 ? 's' : '') + ' refusée' + (r.refusees.length > 1 ? 's' : '')
      : r.stockagePlein ? 'Stockage de l’appareil plein'
      : !r.enLigne ? 'Hors ligne' + (r.attente ? ' · ' + r.attente + ' en attente' : '')
      : r.synchro ? 'Synchronisation…'
      : r.attente ? r.attente + ' en attente' : 'Synchronisé avec le Drive';
    var s = $('statut');
    s.className = 'statut ' + classe;
    s.querySelector('span').textContent = texte;
    if (Date.now() >= flashJusqua) {
      var t = texteBadge(r), b = $('badge-synchro');
      b.textContent = t[0]; b.className = 'badge-synchro ' + t[1];
      b.title = t[2] ? 'Toucher pour voir les modifications en attente et choisir' : 'Synchronisation : toucher pour le détail';
    }
    $('bandeau-hors-ligne').hidden = r.enLigne;
    var z = $('bandeau-echec');
    if (!r.refusees.length) { z.hidden = true; return; }
    var codes = r.refusees.map(function (o) { return o.code; }).filter(function (c, i, t) { return c && t.indexOf(c) === i; });
    var derniere = r.refusees[r.refusees.length - 1].message;
    z.querySelector('span').textContent = '⚠ Envoi en échec — ' + codes.join(', ') + '. Tes saisies restent sur cet appareil ; ne vide pas les données du navigateur d’ici là.' + (derniere ? ' Dernière erreur : ' + derniere : '');
    z.hidden = false;
  }

  /**
   * Bouton ↻ (v19 _syncForcer) : envoie tout de suite ce qui attend ; s'il n'y a rien à envoyer, relit le serveur.
   * Réponses de la v19 dans le badge : « ✓ envoyé », « ✓ à jour », « hors ligne — en attente », « échec : … ».
   */
  var forceEnCours = false;
  function forcer(depuisFenetre) {
    if (forceEnCours) return;
    var r = AP2.magasin.etat();
    if ((r.conflits.length || r.refusees.length) && depuisFenetre !== true) { fenetreSynchro(); return; }
    forceEnCours = true;
    var bouton = $('btn-forcer'); bouton.disabled = true;
    AP2.magasin.forcer().then(function (res) {
      if (res.horsLigne) return flash('hors ligne — en attente', 'attente');
      if (res.enCours) return flash('↻ envoi', 'envoi');
      var e = AP2.magasin.etat();
      if ((e.conflits.length || e.refusees.length) && depuisFenetre !== true) { fenetreSynchro(); return; }
      if (res.reste && !res.envoyees) {
        var op = AP2.magasin.file().filter(function (o) { return o.message; })[0];
        return flash('échec : ' + (op ? op.message : 'réessaie'), 'erreur');
      }
      flash(res.envoyees ? '✓ envoyé' : '✓ à jour', 'ok');
    }, function (err) { flash('échec : ' + (err && err.message ? err.message : err), 'erreur'); }).then(function () {
      forceEnCours = false; bouton.disabled = false;
    });
  }

  function fenetreSynchro() {
    var ops = AP2.magasin.file(), r = AP2.magasin.etat();
    var LIB = { attente: ['res', 'En attente'], envoi: ['cours', 'Envoi…'], conflit: ['nok', 'Conflit'], refusee: ['nok', 'Refusée'] };
    var corps = '<p>' + (r.enLigne ? 'Connecté au Drive.' : 'Hors ligne : la navigation continue sur les données chargées ; vos saisies partiront au retour du réseau.') +
      (r.le ? ' Dernière copie : ' + esc(ui.date(r.le)) + '.' : '') + '</p>' +
      (r.stockagePlein ? '<p class="erreur-ligne">⚠ Stockage plein : la copie des projets n’a pas pu être enregistrée sur cet appareil. Les modifications en attente sont gardées à part ; envoyez-les dès que possible et ne videz pas les données du navigateur.</p>' : '') +
      (ops.length ? '<div style="display:grid;gap:8px">' + ops.map(function (o) {
        var l = LIB[o.etat] || ['cours', o.etat];
        return '<div class="ligne" data-op="' + esc(o.id) + '"><div class="rang" style="justify-content:space-between"><b>' + esc(o.code) + ' · ' + esc(o.quoi) + '</b>' + ui.etat(l[0], l[1]) + '</div>' +
          '<span class="attenue">' + esc(ui.date(o.le)) + (o.message ? ' · ' + esc(o.message) : '') + '</span>' +
          (o.etat === 'conflit' || o.etat === 'refusee' ? '<div class="rang">' +
            (o.etat === 'conflit' ? '<button class="btn" type="button" data-choix="reappliquer">Réappliquer sur la version actuelle</button>' : '<button class="btn" type="button" data-choix="reessayer">Réessayer</button>') +
            '<button class="btn danger" type="button" data-choix="abandonner">' + (o.a === 'envoyerPhoto' ? 'Abandonner (effacer la photo)' : 'Abandonner ma modification') + '</button></div>' : '') + '</div>';
      }).join('') + '</div>' : ui.vide('Aucune modification en attente.'));
    var m = ui.modale({ titre: 'Synchronisation', corps: corps, actions: [{ libelle: 'Fermer' }, { libelle: '↻ Envoyer / relire maintenant', prim: true, fn: function () { forcer(true); } }] });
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

  var avantQuitter = null, gardeEnCours = false;
  function affairesEnCours() {
    return AP2.magasin.liste().filter(function (a) { return a.statut === 'en-cours'; }).sort(function (x, y) { return String(x.code).localeCompare(String(y.code)); });
  }
  /** Sélecteur « 🗂 Affaire » sous la barre (v19 #apAffSel) : « Toutes les affaires », puis « code — nom » des affaires en cours. */
  var signatureAffaires = null;
  function peindreAffaire() {
    var z = $('choix-affaire'), s = $('choix-affaire-liste');
    if (!z || z.hidden || document.activeElement === s) return;   // liste ouverte : on ne la referme pas sous le doigt
    var l = affairesEnCours(), c = ctx.affaire(), sig = JSON.stringify([c, l.map(function (a) { return [a.code, a.nom]; })]);
    if (sig === signatureAffaires) return;
    signatureAffaires = sig;
    s.innerHTML = '<option value="">Toutes les affaires</option>' + l.map(function (a) {
      return '<option value="' + esc(a.code) + '"' + (a.code === c ? ' selected' : '') + '>' + esc(a.code) + (a.nom ? ' — ' + esc(a.nom) : '') + '</option>';
    }).join('');
    s.value = c;
  }

  var ctx = {
    rpc: function (d, a, x) { return AP2.rpc(d, a, x); }, ui: ui, moi: A.moi || { email: '', role: 'lecture' },
    peut: function (niveau) { return NIVEAUX.indexOf(ctx.moi.role) >= NIVEAUX.indexOf(niveau); },
    /** Le domaine id est-il dans cette cible ? (« 📋 Faire en intervention » et les lignes du Cockpit n'existent qu'avec Interventions, C10). */
    domaine: function (id) { return domaines.some(function (d) { return d.id === id; }); },
    aller: function (hash) { if (location.hash === '#' + hash) afficher(); else location.hash = hash; },
    /**
     * Comme aller, mais remplace l'adresse au lieu d'en empiler une (redirection d'une entrée de menu vers le projet) :
     * Retour ne ramène pas sur l'adresse qui redirige, donc on peut toujours quitter l'écran par Retour.
     */
    remplacer: function (hash) {
      if (location.hash !== '#' + hash) history.replaceState(null, '', '#' + hash);
      afficher();
    },
    /** Fil d'Ariane : [[libellé, hash?], …] */
    fil: function (items) {
      $('fil').innerHTML = items.map(function (it, i) {
        return i < items.length - 1 && it[1] ? '<a href="#' + esc(it[1]) + '">' + esc(it[0]) + '</a>' : '<b>' + esc(it[0]) + '</b>';
      }).join('<span class="barre-oblique" aria-hidden="true">/</span>');
    },
    /**
     * Affaire choisie, commune à tous les modules (v19 #apAffSel, « 🗂 Affaire » sous la barre), gardée par appareil.
     * Filtre d'affichage seulement (rien n'est écrit) : le Cockpit et le sélecteur de projet du Suivi chantier ne montrent
     * que ses projets. '' = « Toutes les affaires » ; un code qui n'est plus une affaire en cours vaut « Toutes » (v19 effectif).
     * choisirAffaire(code) la change et prévient les vues par l'événement « ap2:affaire » sur document.
     */
    affaire: function () {
      var c = '';
      try { c = localStorage.getItem('ap2:affaire') || ''; } catch (e) { return ''; }
      return c && affairesEnCours().some(function (a) { return a.code === c; }) ? c : '';
    },
    choisirAffaire: function (code) {
      try { localStorage.setItem('ap2:affaire', code || ''); } catch (e) { /* refusé : rien n'est retenu */ }
      peindreAffaire();
      document.dispatchEvent(new CustomEvent('ap2:affaire', { detail: ctx.affaire() }));
    },
    /**
     * Garde de la vue affichée (v19 ckAvantChangement_) : fn(hashVise) est appelée avant tout changement de page ; elle
     * rend vrai (on part), faux (on reste) ou une promesse de l'un ou l'autre. Effacée à chaque nouvelle vue.
     */
    avantDeQuitter: function (fn) { avantQuitter = typeof fn === 'function' ? fn : null; },
    /** Élément en cours, rappelé en bas du menu : { titre, libelle, hash } ou null. */
    contexte: function (c) {
      var el = $('contexte');
      if (!c) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      el.innerHTML = '<small>' + esc(c.titre) + '</small><a href="#' + esc(c.hash) + '">' + esc(c.libelle) + '</a>';
    }
  };
  AP2.ctx = ctx;

  /** Libellés courts des onglets sur téléphone (v19 : COURT de la coque, icône au-dessus d'un nom court). */
  var COURT = { chantier: 'Chantier', interventions: 'Interv.' };
  var chapitreAide = '';
  function peindreMenu(route, params) {
    var d = domaineDeRoute(route), visibles = domaines.filter(function (x) { return x.menu !== false; });
    $('nav').innerHTML = visibles.map(function (x) {
      return '<a href="#' + esc(x.routes[0]) + '"' + (d && d.id === x.id ? ' aria-current="page"' : '') + '>' + AP2.icone(x.icone) + '<span>' + esc(x.titre) + '</span></a>';
    }).join('');
    // Téléphone : tous les onglets d'un coup, sans tiroir ni défilement (v19, barre d'onglets à 600 px)
    $('onglets').innerHTML = visibles.map(function (x) {
      return '<a href="#' + esc(x.routes[0]) + '" title="' + esc(x.titre) + '"' + (d && d.id === x.id ? ' aria-current="page"' : '') + '>' + AP2.icone(x.icone) + '<span class="lc">' + esc(x.court || COURT[x.id] || x.titre) + '</span></a>';
    }).join('');
    var actif = $('onglets').querySelector('[aria-current]');
    if (actif && actif.scrollIntoView) { try { actif.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { /* vieux navigateur */ } }
    // L'aide suit l'onglet affiché (v19 : le « ? » mène au chapitre du module)
    if (route !== 'aide') chapitreAide = d ? d.id : '';
    $('btn-aide').href = '#aide' + (route === 'aide' ? (params[0] ? '/' + params[0] : '') : chapitreAide ? '/' + chapitreAide : '');
  }

  function menuMobile(ouvert) {
    $('lateral').classList.toggle('ouvert', ouvert);
    $('voile-menu').hidden = !ouvert;
    $('btn-menu').setAttribute('aria-expanded', ouvert);
    $('btn-menu').setAttribute('aria-label', ouvert ? 'Fermer le menu' : 'Ouvrir le menu');
  }

  /**
   * Changement de page pendant une saisie dans une fenêtre (v19 ckAvantChangement_) : fenêtre « Modification non
   * enregistrée » — Enregistrer / Abandonner / Rester ; « Rester » remet l'adresse d'avant sans repeindre. Sans saisie
   * modifiée, les fenêtres ouvertes sont fermées avant de repeindre. Rend vrai si la page peut être repeinte.
   */
  var hashAffiche = null;
  /** « événement » d'un départ repris après une question (la page visée est déjà à l'adresse) : un départ, pas une repeinture. */
  var SUITE = { type: 'suite' };
  function quitterLesModales(ev) {
    var m = ui.modaleOuverte();
    if (!m) return true;
    var vise = location.hash;
    if (m.modifiee() && ev && vise !== hashAffiche) {   // sans événement : repeinture de la même page (voir plus bas)
      history.replaceState(null, '', ev.oldURL || hashAffiche || location.pathname + location.search);
      m.quitter('d\'ouvrir une autre page').then(function (ok) {
        if (!ok) return;
        while (ui.modaleOuverte()) ui.modaleOuverte().fermer();
        if (location.hash === vise) afficher(SUITE); else location.hash = vise;
      });
      return false;
    }
    // même page (repeint demandé par le code) : une saisie modifiée reste à l'écran
    // (un compte rendu « garder » reste : la page a changé à cause du geste qu'il rapporte)
    document.querySelectorAll('.voile').forEach(function (v) { if (v._modale && !v._modale.modifiee() && !v._modale.garder) v._modale.fermer(); });
    return true;
  }

  /**
   * Changement de page pendant une saisie de la vue (crochet ctx.avantDeQuitter, v19 ckAvantChangement_) : l'adresse
   * d'avant est remise tout de suite ; si la vue répond « on part », la page visée est ouverte. Rend vrai si on peut repeindre.
   * Sans événement (repeinture demandée par le code : synchronisation, ctx.aller vers la même adresse), la vue serait
   * détruite tout autant : même crochet, même à adresse égale ; l'adresse, inchangée, n'est pas touchée (c'est celle de
   * l'onglet affiché, qu'une vue peut avoir changée sans repeindre).
   */
  function garderLaVue(ev) {
    var vise = location.hash;
    if (hashAffiche === null) return true;
    if (ev && vise === hashAffiche) return true;
    var remettre = function () { if (ev) history.replaceState(null, '', ev.oldURL || hashAffiche || location.pathname + location.search); };
    if (gardeEnCours) { remettre(); return false; }   // une question est déjà posée
    if (!avantQuitter) return true;
    var r;
    try { r = avantQuitter(vise); } catch (e) { r = true; }
    if (r === true || r === undefined || r === null) return true;
    remettre();
    gardeEnCours = true;
    Promise.resolve(r).then(function (ok) { return ok; }, function () { return false; }).then(function (ok) {
      gardeEnCours = false;
      if (!ok) return;
      avantQuitter = null;
      if (location.hash === vise) afficher(SUITE); else location.hash = vise;
    });
    return false;
  }

  function afficher(ev) {
    ev = ev && (ev.type === 'hashchange' || ev === SUITE) ? ev : null;   // null : repeinture demandée par le code
    if (!garderLaVue(ev)) return;
    if (!quitterLesModales(ev)) return;
    hashAffiche = location.hash;
    avantQuitter = null;   // la vue qui va être peinte pose sa propre garde
    peindreAffaire();
    var morceaux = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
    var route = morceaux[0] || (domaines[0] && domaines[0].routes[0]) || '';
    var params = morceaux.slice(1);
    var zone = $('zone');
    menuMobile(false);
    peindreMenu(route, params);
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
      majHautColle();
    }).catch(function (e) { ui.panne(zone, e, afficher); });
  }

  /**
   * Bas des barres collées en haut de l'écran (barre haute, onglets du téléphone, menu en haut) : variable --haut-colle
   * (posée sur body), sous laquelle se collent les en-têtes des modules (v19 Interventions : .header sticky). Exprimée
   * dans l'échelle de la zone de page (réglage « Aa » : zoom), recalculée au redimensionnement et à chaque réglage.
   */
  var hautColle = '';
  function majHautColle() {
    var bas = 0;
    ['.haut', '#onglets', '#lateral'].forEach(function (sel) {
      var el = document.querySelector(sel);
      if (!el) return;
      var cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.position !== 'sticky' || cs.display === 'none' || r.width < r.height) return;   // menu latéral en colonne : pas une barre
      bas = Math.max(bas, (parseFloat(cs.top) || 0) * (parseFloat(cs.zoom) || 1) + r.height);
    });
    var z = parseFloat(getComputedStyle($('zone')).zoom) || 1, v = Math.round(bas / z * 100) / 100 + 'px';
    if (v !== hautColle) { hautColle = v; document.body.style.setProperty('--haut-colle', v); }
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
        '<button class="btn" type="button" id="demo-collegue">Un collègue modifie l\'affaire 24-117</button>' +
        '<button class="btn" type="button" id="demo-collegue-int">Un collègue ajoute une intervention (n° en double)</button>' +
        '<button class="btn" type="button" id="demo-collegue-essai">Un collègue pose un verdict</button>' +
        '<button class="btn" type="button" id="demo-collegue-mesure">Un collègue mesure un critère</button>' +
        '<button class="btn" type="button" id="demo-journee">Préparer la feuille de route du matin</button>' +
        '<button class="btn" type="button" id="demo-parcours-journee">Jeu complet « Ma journée » (parcours guidé)</button></div>');
      demo.querySelector('#demo-reseau').addEventListener('click', function () { window.AP2_DEMO.reseau(!coupe); b.remove(); ui.toast(coupe ? 'Réseau rétabli : synchronisation' : 'Réseau coupé (simulation)', 'info'); });
      demo.querySelector('#demo-collegue').addEventListener('click', function () { window.AP2_DEMO.collegue('24-117'); b.remove(); ui.toast('Un collègue vient de modifier 24-117 sur le serveur', 'info'); });
      demo.querySelector('#demo-collegue-int').addEventListener('click', function () { window.AP2_DEMO.collegueIntervention(); b.remove(); ui.toast('Un collègue vient d\'ajouter une intervention sur 24-117 · Traitement eaux', 'info'); AP2.magasin.forcer(); });
      // Essais : un collègue pose ✓ sur un point « À tester » de « FAT armoire TE-01 » ; la relecture le montre sans toucher à une saisie en cours
      demo.querySelector('#demo-collegue-essai').addEventListener('click', function () {
        var ref = window.AP2_DEMO.collegueEssai(); b.remove();
        ui.toast(ref ? 'Un collègue vient de valider ' + ref + ' (FAT armoire TE-01, 24-117 · Traitement eaux)' : 'Aucun point dans « FAT armoire TE-01 »', 'info'); AP2.magasin.forcer();
      });
      // Essais (E3) : un collègue mesure un critère ; un autre critère du même essai en cours de saisie ici n'est pas gêné (pas de fenêtre)
      demo.querySelector('#demo-collegue-mesure').addEventListener('click', function () {
        var r = window.AP2_DEMO.collegueMesure(); b.remove();
        ui.toast(r ? 'Un collègue vient de mesurer ' + r + ' (FAT armoire TE-01, 24-117 · Traitement eaux)' : 'Aucun critère à mesurer dans « FAT armoire TE-01 »', 'info'); AP2.magasin.forcer();
      });
      // le vrai PREPARER_JOURNEE (comme le déclencheur de 6 h) sur le faux Drive : « 📄 Ouvrir le PDF de ce matin » apparaît
      demo.querySelector('#demo-journee').addEventListener('click', function () {
        b.remove();
        try { ui.toast(window.AP2_DEMO.journee().split('\n')[0].split(' — ')[0] + ' : le PDF de ce matin est dans « 🖨 Ma journée »', 'ok'); }
        catch (e) { ui.toast('Feuille de route du matin : ' + (e && e.message || e), 'nok'); }
      });
      // jeu du parcours guidé « 🖨 Ma journée » : une ligne de chaque type, un projet qui dort, 24-117 choisie, feuille du matin préparée
      demo.querySelector('#demo-parcours-journee').addEventListener('click', function () {
        b.remove();
        Promise.resolve().then(function () { return window.AP2_DEMO.parcoursJournee(); })
          .then(function () { ui.toast('Jeu « Ma journée » prêt : affaire 24-117 choisie, feuille du matin préparée', 'ok'); }, function (e) { ui.toast('Jeu « Ma journée » : ' + (e && e.message || e), 'nok'); });
      });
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
    // Barre du haut, comme la v19 : ? (aide), Aa (taille d'affichage), ☀ (plein soleil) — réglages de l'appareil
    $('btn-taille').addEventListener('click', function () { ui.toast(AP2.taille.suivante(), 'info'); });
    window.addEventListener('resize', AP2.taille.appliquer);
    AP2.taille.appliquer();
    window.addEventListener('resize', majHautColle);
    if (window.MutationObserver) new MutationObserver(majHautColle).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-c', 'data-s', 'data-p', 'data-d', 'data-n'] });
    majHautColle();
    $('btn-soleil').addEventListener('click', function () { AP2.soleil.basculer(); });
    AP2.soleil.basculer(AP2.soleil.actif());
    $('btn-forcer').addEventListener('click', function () { forcer(); });
    $('badge-synchro').addEventListener('click', fenetreSynchro);
    $('bandeau-echec').addEventListener('click', fenetreSynchro);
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
    // « 🗂 Affaire » sous la barre, comme la v19, dès qu'un module a un sélecteur de projet (Suivi chantier)
    if (domaines.some(function (d) { return d.id === 'chantier'; })) {
      $('choix-affaire').hidden = false;
      $('choix-affaire-liste').addEventListener('change', function (e) { ctx.choisirAffaire(e.target.value); });
      $('choix-affaire-liste').addEventListener('blur', peindreAffaire);
      AP2.magasin.sur(peindreAffaire);
    }
    $('statut').addEventListener('click', fenetreSynchro);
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
