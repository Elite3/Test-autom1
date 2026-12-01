/* « 🖨 Ma journée » côté navigateur (v19 AT-F43, AT-F44) : mémoire « Lignes » commune au Cockpit et à la boîte, projets
   de la feuille lus dans le magasin (copie de l'appareil), boîte « 🖨 Ma journée » du Cockpit et impression de la version à
   jour. Les règles (modèle, page A4) sont dans partage/journee.js (JOURNEE_), les mêmes que celles du PDF du matin.
   La mémoire « Lignes » (v19 MJ_CLE_QUI « ap_journee_qui ») : un nom, gardé sur l'appareil ; un nom qui n'a plus de
   lignes vaut « tout le monde » sans que la clé soit réécrite (JOURNEE_.quiRetenu, v19 ckQui_).
   La version à jour (v19 mjImprimer_ + synAJour_) : les saisies de l'appareil partent (8 s au plus), les projets sont
   relus au serveur (45 s au plus), puis la feuille est faite sur la copie de l'appareil et imprimée par le cadre caché
   des CR (AP2.chantierUI.imprimerPuis). Hors ligne ou relecture impossible, elle part quand même et le dit en tête (Q3) ;
   mais si les projets n'ont jamais été lus sur l'appareil, rien ne part (v19 L1-AT-54 : la feuille ne se dit jamais vide
   à tort). Rien n'est écrit au serveur. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var CLE_QUI = 'ap2:journee:qui';
  /* Copie en mémoire (comme apparence.js) : stockage plein (le magasin y range tous les documents) ou refusé (bac à
     sable), le choix vaut pour la session au lieu de retomber sur l'ancienne valeur de la clé à la repeinture suivante. */
  var memoire = '', refuse = false;
  var boite = null;         // fermeture de la boîte ouverte : une seule à la fois
  var enCours = null;       // l'impression de la version à jour qui se prépare (promesse) : un second clic est ignoré (F5)
  var rien = function () {};
  var z = function (n) { return ('0' + n).slice(-2); };
  /** Une promesse bornée : rejette avec message si p n'a pas fini dans ms. */
  function sous(ms, p, message) {
    return new Promise(function (ok, ko) {
      var t = setTimeout(function () { ko(new Error(message)); }, ms);
      p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); ko(e); });
    });
  }
  /** Applique fn à chaque élément, n à la fois (lecture des affaires non préchargées : quelques appels à la fois). */
  function parLots(t, n, fn) {
    return t.reduce(function (p, x, i) { return i % n ? p : p.then(function () { return Promise.all(t.slice(i, i + n).map(fn)); }); }, Promise.resolve());
  }
  var suivis = function (ctx) { return { interventions: !!(ctx && typeof ctx.domaine === 'function' && ctx.domaine('interventions')), essais: false }; };
  var affaireDe = function (ctx) { return ctx && typeof ctx.affaire === 'function' ? ctx.affaire() : ''; };

  /**
   * v19 synAJour_ (première moitié) : les saisies de l'appareil partent (M.forcer), puis on attend la fin des envois en
   * cours (tour de synchronisation, écriture directe), en sondant toutes les 300 ms ; le tout borné à 8 s.
   */
  function attendreEnvois(M) {
    var D = AP2.journee.delais, fin = Date.now() + D.envoi;
    var calme = function () { return !M.etat().synchro && !M.file().some(function (o) { return o.etat === 'envoi'; }); };
    var sonder = function () {
      return new Promise(function (ok) { (function s() { if (calme() || Date.now() >= fin) { ok(); return; } setTimeout(s, D.sonde); })(); });
    };
    var f;
    try { f = Promise.resolve(M.forcer()); } catch (e) { f = Promise.resolve(); }
    return sous(D.envoi, f.then(null, rien).then(sonder), 'envoi').then(null, rien);
  }
  /**
   * v19 synAJour_ (seconde moitié) : relecture des projets au serveur (affaires.tout), puis des affaires du périmètre qui
   * ne sont pas sur l'appareil (au-delà du préchargement, Q8) et des documents de leurs projets actifs. Une affaire ou un
   * document illisible n'arrête rien : il sera dit illisible sur la feuille, jamais vide.
   */
  function relire(ctx, M) {
    return M.rafraichir().then(function () {
      var aff = affaireDe(ctx), interv = suivis(ctx).interventions;
      var manquantes = M.liste().filter(function (a) { return a.statut === 'en-cours' && (!aff || a.code === aff) && !M.affaire(a.code); });
      return parLots(manquantes.map(function (a) { return a.code; }), 3, function (code) {
        return M.lireAffaire(code).then(function (doc) {
          return Promise.all(AFFAIRES_.projetsActifs(doc).map(function (p) {
            var lus = [M.lireDocument('chantier', code, p.id, true).then(null, rien)];
            if (interv) lus.push(M.lireDocument('interventions', code, p.id, true).then(null, rien));
            return Promise.all(lus);
          }));
        }).then(null, rien);
      });
    });
  }

  AP2.journee = {
    CLE_QUI: CLE_QUI,
    /** Attentes de la version à jour (v19 synAJour_ : 8 s pour les envois, 45 s pour la relecture, sondage de 300 ms) ; réglables par les tests. */
    delais: { envoi: 8000, relecture: 45000, sonde: 300 },
    /** Le responsable retenu ('' = tout le monde) : la clé de l'appareil ; écriture ou lecture refusée : la copie de la session. */
    qui: function () {
      if (refuse) return memoire;
      try { return localStorage.getItem(CLE_QUI) || ''; } catch (e) { return memoire; }
    },
    /** Retient le responsable choisi ; un stockage refusé ne bloque rien : le choix vaut pour la session (v19 Suivi:2330). */
    retenirQui: function (v) {
      memoire = String(v || '');
      try { localStorage.setItem(CLE_QUI, memoire); refuse = false; }
      catch (e) { refuse = true; console.warn('[cockpit] filtre non retenu sur cet appareil (gardé pour la session) :', e); }
    },
    /**
     * Projets de la feuille (entrée `projets` de JOURNEE_.modele) : affaires en cours de l'appareil, filtrées par
     * « 🗂 Affaire » (ctx.affaire(), v19 synVus_), projets actifs. Une affaire dont le document n'est pas sur l'appareil
     * (au-delà du préchargement) donne une entrée `affaireNonLue` ; un document de projet absent vaut null (illisible,
     * jamais vide : le préchargement range un document vide pour un projet sans suivi).
     */
    projets: function (ctx) {
      var M = AP2.magasin, aff = ctx && typeof ctx.affaire === 'function' ? ctx.affaire() : '', r = [];
      M.liste().filter(function (a) { return a.statut === 'en-cours' && (!aff || a.code === aff); }).forEach(function (a) {
        var doc = M.affaire(a.code);
        if (!doc) { r.push({ cle: a.code, code: a.code, projet: '', libelle: a.code + (a.nom ? ' · ' + a.nom : ''), affaireNonLue: true, chantier: null, interventions: null }); return; }
        AFFAIRES_.projetsActifs(doc).forEach(function (p) {
          r.push({ cle: a.code + '/' + p.id, code: a.code, projet: p.id, libelle: a.code + ' · ' + p.nom,
            chantier: M.chantier(a.code, p.id) || null, interventions: M.document('interventions', a.code, p.id) || null });
        });
      });
      return r;
    },

    /**
     * La version à jour (v19 mjImprimer_ + synAJour_ + mjModele_) → Promise<{ modele, html }>. Ne rejette pas sur une
     * panne : en ligne, les saisies partent (8 s au plus), puis les projets sont relus (45 s au plus) ; une relecture
     * impossible ou une coupure laisse la copie de l'appareil, et la ligne « quand » le dit en tête (Q3, F2). Les saisies
     * restées dans la file y sont comptées (sans les ops automatiques, A1) : rangées, elles figurent sur la feuille, pas
     * encore chez les autres (Q4) ; en cours d'envoi au-delà de l'attente, elles n'y figurent pas (v19) si la copie a
     * été relue, sinon elles y figurent encore (comptées avec les saisies pas encore envoyées) ; en conflit ou refusées,
     * elles sont dites « à résoudre ». Projets jamais chargés sur l'appareil (hors ligne dès l'ouverture, relecture en
     * échec sans copie) : rejette « Les projets n’ont pas pu être relus : réessayer. » (v19 L1-AT-54, table § 3.6), au
     * lieu d'une feuille à zéro qui dirait « ✓ Rien… » à tort.
     */
    preparer: function (ctx, qui) {
      var M = AP2.magasin, relecture = null;
      var etape = !M.etat().enLigne ? Promise.resolve() : attendreEnvois(M).then(function () {
        return sous(AP2.journee.delais.relecture, relire(ctx, M), 'pas de réponse en ' + Math.round(AP2.journee.delais.relecture / 1000) + ' s');
      }).then(null, function (e) { relecture = { impossible: (e && e.message) || 'erreur inconnue' }; });
      return etape.then(function () {
        if (!M.estCharge()) throw new Error('Les projets n’ont pas pu être relus : réessayer.');
        var e = M.etat(), d = new Date(), le = e.le ? new Date(e.le) : null;
        if (le && isNaN(le.getTime())) le = null;
        // la file, sans les ops automatiques : rangées (sur la copie de l'appareil, donc sur la feuille), en cours d'envoi
        // au-delà de l'attente (ni sur la copie relue, ni encore sur le serveur), en conflit ou refusées (à résoudre).
        // Sans relecture réussie, la copie n'a pas été remplacée : un envoi en vol y est encore projeté, il figure ici.
        var relue = !relecture && e.enLigne;
        var n = { attente: 0, envoi: 0, resoudre: 0 };
        M.file().forEach(function (o) {
          if (o.x && o.x.auto) return;
          n[o.etat === 'conflit' || o.etat === 'refusee' ? 'resoudre' : o.etat === 'envoi' && relue ? 'envoi' : 'attente']++;
        });
        var quand = JOURNEE_.texteQuand({
          jour: z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear(), heure: z(d.getHours()) + ':' + z(d.getMinutes()),
          lu: le ? z(le.getHours()) + ':' + z(le.getMinutes()) : '', luLe: le && le.toDateString() !== d.toDateString() ? z(le.getDate()) + '/' + z(le.getMonth() + 1) : '',
          horsLigne: !e.enLigne, relecture: relecture, nonEnvoyees: n.attente, enVol: n.envoi, aResoudre: n.resoudre
        });
        var code = affaireDe(ctx), a = code ? M.liste().filter(function (x) { return x.code === code; })[0] : null;
        var modele = JOURNEE_.modele({ auj: M.aujourdhui(), maintenant: Date.now(), quand: quand, qui: qui || '',
          affaire: a ? a.code + (a.nom ? ' · ' + a.nom : '') : '', suivis: suivis(ctx), projets: AP2.journee.projets(ctx) });
        return { modele: modele, html: JOURNEE_.html(modele, {}) };
      });
    },

    /**
     * « 🖨 Imprimer la version à jour » : préparation, puis impression par le cadre caché (AP2.chantierUI.imprimerPuis,
     * comme les CR). Un second appel pendant la préparation est ignoré et rend null (F5 ; v19 : deux fenêtres) ; la
     * préparation en cours reste lisible par AP2.journee.preparation().
     * opts.depart() est appelé juste avant l'impression (la boîte se ferme, v19). Rend une promesse : vrai si l'impression
     * est partie, faux si le navigateur l'a refusée (toast « Impression refusée par le navigateur. », rien n'est écrit).
     */
    imprimer: function (ctx, qui, opts) {
      if (enCours) return null;
      var fin = function (v) { enCours = null; return v; };
      enCours = AP2.journee.preparer(ctx, qui).then(function (r) {
        if (opts && typeof opts.depart === 'function') opts.depart(r);
        return AP2.chantierUI.imprimerPuis(r.html).then(function () { return true; }, function () {
          AP2.ui.toast('Impression refusée par le navigateur.', 'nok');
          return false;
        });
      }).then(fin, function (e) { fin(); throw e; });
      return enCours;
    },
    /** Une impression de la version à jour se prépare. */
    enPreparation: function () { return !!enCours; },
    /** La promesse de l'impression qui se prépare (celle qu'AP2.journee.imprimer a rendue), ou null. */
    preparation: function () { return enCours; },

    /**
     * La boîte « 🖨 Ma journée » (v19 mjOuvrir, Suivi:1302-1349), dans l'ordre v19 : jour, « Lignes », Imprimer la version
     * à jour, PDF de ce matin, état, Fermer. opts.apres() : appelé à la fermeture si « Lignes » a changé (le Cockpit se
     * repeint, F4). Le choix « Lignes » est retenu tout de suite (mémoire commune avec le Cockpit) : le voile, Échap (F1)
     * et Fermer ferment sans question.
     */
    ouvrir: function (ctx, opts) {
      opts = opts || {};
      var ui = AP2.ui, esc = ui.esc, M = AP2.magasin;
      if (boite) boite();
      var jour = M.aujourdhui();
      var resp = JOURNEE_.responsables(AP2.journee.projets(ctx), jour), retenu = JOURNEE_.quiRetenu(AP2.journee.qui(), resp);
      var options = '<option value="">Toutes les lignes (tous les responsables)</option>' + resp.map(function (r) {
        return '<option value="' + esc(r.qui) + '"' + (r.qui === retenu ? ' selected' : '') + '>Seulement @' + esc(r.qui) + ' (' + r.n + ') et sans responsable</option>';
      }).join('');
      var ferme = false, arreter = rien;
      var suivie = null;   // l'impression que cette boîte suit (lancée par elle, ou déjà en cours quand on y a cliqué)
      var echecDit = false;   // un échec de l'impression est affiché : la réponse tardive sur le PDF du matin ne l'efface pas
      var m = ui.modale({
        titre: '🖨 Ma journée', classe: 'mj-boite',
        corps: '<p class="mj-jour">Feuille de route du ' + esc(JOURNEE_.jourLong(jour)) + ' — regroupée par projet.</p>'
          + '<label class="mj-qui"' + (resp.length ? '' : ' hidden') + '>Lignes <select id="mj-qui">' + options + '</select></label>'
          + '<button type="button" class="mj-choix mj-imp" id="mj-imp"><b>🖨 Imprimer la version à jour</b><span id="mj-imp-s"></span></button>'
          + '<a class="mj-choix" id="mj-pdf" target="_blank" rel="noopener" hidden><b>📄 Ouvrir le PDF de ce matin</b><span id="mj-pdf-s"></span></a>'
          + '<div class="mj-etat" id="mj-etat" role="status">Recherche de la feuille préparée ce matin…</div>',
        actions: [{ libelle: 'Fermer', fn: function () { fermer(); return false; } }],
        surFermeture: function () { fermer(); }   // voile (mousedown) et Échap : fermer, sans « Modification non enregistrée »
      });
      var racine = m.racine, $ = function (s) { return racine.querySelector(s); };
      var sel = $('#mj-qui'), imp = $('#mj-imp'), lien = $('#mj-pdf'), initial = sel.value;
      var vivante = function () { return !ferme && racine.isConnected; };
      function fermer() {
        if (ferme) return;
        ferme = true;
        m.fermer(); arreter();
        if (boite === fermer) boite = null;
        if (sel.value !== initial && typeof opts.apres === 'function') opts.apres();   // F4
      }
      boite = fermer;
      /** L'impression suivie a échoué (relecture sans projets, erreur) : dit dans la boîte, en alerte. */
      fermer.echec = function (p, message) {
        if (suivie !== p || !vivante()) return false;
        suivie = null; imp.removeAttribute('aria-busy'); etat(message, true); echecDit = true;
        return true;
      };
      function etat(t, alerte) {
        if (!vivante()) return;
        var e = $('#mj-etat');
        e.textContent = t;
        e.className = 'mj-etat' + (alerte ? ' mj-alerte' : '');
      }
      /** Aucun projet actif dans aucune affaire en cours, une fois les projets chargés (v19 _synVide). */
      function aucunProjet() {
        if (!M.estCharge()) return false;
        return !M.liste().some(function (a) {
          if (a.statut !== 'en-cours') return false;
          var d = M.affaire(a.code);
          return d ? AFFAIRES_.projetsActifs(d).length > 0 : Number(a.projets) !== 0;   // affaire pas sur l'appareil : sa liste dit combien
        });
      }
      /** Texte du bouton d'impression (v19 mjMajBouton_) : combien de lignes, avec le filtre choisi. */
      function majBouton() {
        if (!vivante()) return;
        var s = $('#mj-imp-s');
        if (aucunProjet()) { imp.disabled = true; s.textContent = 'Aucun projet trouvé : rien à imprimer.'; return; }
        imp.disabled = false;
        if (!M.estCharge()) { s.textContent = 'Les projets finissent de se charger ; la feuille partira dès que c’est fini.'; return; }
        var mo = JOURNEE_.modele({ auj: M.aujourdhui(), maintenant: Date.now(), qui: sel.value, suivis: suivis(ctx), projets: AP2.journee.projets(ctx) }), n = 0;
        mo.projets.forEach(function (p) { n += p.lignes.length; });
        s.textContent = n + ' ligne' + (n > 1 ? 's' : '') + ' à cocher' + (mo.filtre ? ' (lignes de @' + mo.filtre + ' et sans responsable)' : '')
          + ', puis la semaine prochaine en aperçu et des lignes pour les notes. Les dernières saisies partent et les projets se relisent d’abord.';
      }
      majBouton();
      sel.addEventListener('change', function () {
        AP2.journee.retenirQui(sel.value);
        // retenu tout de suite (v19) : la valeur choisie devient celle « d'ouverture », la boîte n'a rien « de non enregistré »
        var i = sel.selectedIndex;
        [].forEach.call(sel.options, function (o, k) { o.defaultSelected = k === i; });
        sel.selectedIndex = i;
        majBouton();
      });
      imp.addEventListener('click', function () {
        if (imp.disabled) return;
        if (aucunProjet()) { etat('Aucun projet trouvé : rien à imprimer.', true); return; }
        // filtre lu au moment du clic ; au départ, la boîte ouverte à ce moment-là se ferme (v19 mjFermer_), même si ce
        // n'est plus celle du clic (fermée pendant la préparation, puis rouverte)
        var p = AP2.journee.imprimer(ctx, sel.value, { depart: function () { if (boite) boite(); } });
        if (p) {
          p.catch(function (e) {   // dit dans la boîte qui la suit encore, sinon par un toast
            if (!(boite && boite.echec && boite.echec(p, e.message))) ui.toast(e.message, 'nok');
          });
        } else p = AP2.journee.preparation();   // déjà en préparation (F5) : cette boîte la suit (lancée par une boîte fermée depuis)
        if (!p || p === suivie) return;
        suivie = p; echecDit = false;
        etat('Lecture des dernières saisies…');
        imp.setAttribute('aria-busy', 'true');
      });
      lien.addEventListener('click', function () { setTimeout(fermer, 0); });   // le PDF s'ouvre, la boîte se ferme juste après (v19)
      // F6 : le texte du bouton suit la fin du chargement des projets (et toute nouvelle copie du serveur) tant que la boîte est ouverte
      var vuLe = M.etat().le;
      arreter = M.sur(function (r) {
        if (!vivante()) { arreter(); return; }
        if (r.le !== vuLe) { vuLe = r.le; majBouton(); }
      });
      try { imp.focus(); } catch (e) { /* focus refusé : sans gravité */ }   // v19 : focus sur « Imprimer la version à jour »

      // PDF de ce matin (v19 Suivi:1332-1348) : « ce matin » d'après le jour de Paris rendu par le serveur (C14)
      // « Lecture des dernières saisies… » reste affiché dans la boîte qui imprime, et l'échec d'une impression (« Les projets
      // n’ont pas pu être relus : réessayer. ») n'est pas effacé par une réponse sur le PDF du matin arrivée après lui
      var poserEtat = function (t, alerte) { if (!suivie && !echecDit) etat(t, alerte); };
      if (!M.etat().enLigne) { etat('Hors connexion au serveur : seule la version à jour peut s’imprimer.'); return; }
      M.appel('journee', 'etat', {}, 20000).then(function (r) {
        if (!vivante()) return;
        var a = r && r.aujourdhui;
        if (a && /^https:\/\//.test(a.url || '')) {
          lien.href = a.url; lien.hidden = false;
          $('#mj-pdf-s').textContent = 'Préparé à ' + (a.heure || '?') + (a.incomplete ? ' — ⚠ INCOMPLET : une lecture a échoué (voir le bas de la feuille)' : ' avec toutes les lignes')
            + ', rangé dans le Drive (dossier « Feuilles de route »). Il ne tient pas compte de ce qui a changé depuis.';
          poserEtat('');
        } else if (!r || !r.installee) {
          poserEtat('La préparation automatique du matin n’est pas activée : c’est une étape d’installation que l’administrateur fait une fois (voir l’aide, Administration). La version à jour s’imprime quand même.', true);
        } else if (r.erreur) {
          poserEtat('⚠ La préparation de ce matin a échoué : ' + r.erreur + '. La version à jour s’imprime quand même.', true);
        } else {
          poserEtat('Pas encore de feuille préparée aujourd’hui : elle se prépare les jours ouvrés entre 6 h et 7 h.');
        }
      }, function (e) {
        if (!vivante()) return;
        poserEtat('Serveur injoignable (' + ((e && e.message) || 'pas de réponse') + ') : la version à jour s’imprime quand même.', true);
      });
    }
  };
})();
