/* Essais : 📚 Dossier complet et 📤 Archiver (tranche E6, v19 dossierChoisir E:6047, generatePDF E:6173, archiverDossier
   E:6011, essaisDeposer_ E:6003). Le document lui-même (mise en page v19, pagination du sommaire) est construit par
   noyau/essais-docs.js ; ici, la boîte et le déroulé :
   - Boîte 📚 (v19 #dr-boite, 520 px) : « 📚 Dossier complet — <campagne> », révision en vigueur (ou « Aucune révision
     diffusée pour l’instant. »), [ajout X9 : « ⚠ La révision B a été diffusée deux fois (…) » si deux diffusions ont porté
     la même révision], « 📤 Pour diffusion » (bord épais, focus) et « 👁 Pour relecture » (textes v19), case « Pages
     intercalaires » (mémorisée au choix d'une impression par une op `modifier`, comme la v19 saveState), « Annuler » ; le
     voile et Échap ferment. Rôle lecture : « 👁 Pour relecture » seul, la case vaut pour cette impression.
   - Déroulé (v19 generatePDF, sans fenêtre : impression par le cadre caché de l'appli, Q2 tranché par le banc R7) :
     1. photos du dossier (appareil, puis Drive), « Préparation du dossier… récupération des photos. » dans la boîte
        (aria-busy) ; campagne disparue pendant l'attente → texte v19, rien n'est modifié ; boîte fermée par Échap ou le
        voile pendant l'attente (la v19 testait win.closed, E:6187) → annulation, rien n'est imprimé, écrit ni déposé, et
        c'est dit (texte v19 PDF_FENETRE_FERMEE adapté ; archive : ajout X12) ;
     2. photos introuvables → question v19 (« (la révision monte) » seulement si elle monte : écart K5) ; Annuler → rien ;
     3. construction (diffusion : la révision suivante, datée du jour de Paris ; sinon la révision en vigueur) ; échec →
        « Le dossier n’a pas pu être construit : …\nLa révision n’a pas bougé. » ;
     4. impression : la page numérote le sommaire (paginer) puis imprime ; refus du navigateur → « Impression refusée par
        le navigateur. Rien n’a été modifié (la révision du dossier n’a pas bougé). » ;
     5. impression partie : diffusion → UNE op `reviser { campagne, de, a, date }` (écart K2 : la v19 écrivait la révision
        avant d'imprimer, puis la rendait en cas d'échec), puis dépôt du dossier paginé (ajout X8) par la file des dépôts
        (Essais/Dossier complet) ; relecture → bandeau 8 s v19, rien n'est déposé.
   - 📤 Archiver (menu ⋯) : mêmes étapes 1 à 3 sans monter la révision, pagination dans un cadre caché sans impression,
     dépôt ; sans révision diffusée : « revA » et couverture « Rév.  — », comme la v19 (A12, Q9).
   Un seul dossier à la fois : un 2e geste pendant la préparation est ignoré (v19 _pdfEnCours). */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI, R = ESSAIS_;
  var E = AP2.essais = AP2.essais || {};
  var OU = 'Essais/Dossier complet';
  /** Marge du bas de la page A4 (mm) : pied en marge à l'impression (@page 18 15 20), pied dans la page pour l'archive. */
  var MARGE_IMPRESSION = 20, MARGE_ARCHIVE = 18;
  var RELECTURE_MS = 8000;
  var TXT = {
    preparation: 'Préparation du dossier… récupération des photos.',
    disparue: 'La campagne n’existe plus (supprimée ou remplacée pendant la préparation du dossier). Rien n’a été modifié.',
    refus: 'Impression refusée par le navigateur. Rien n’a été modifié (la révision du dossier n’a pas bougé).',
    fermee: 'Boîte du dossier fermée pendant la préparation : rien n’a été modifié (la révision n’a pas bougé). Recommence quand tu veux.',
    fermeeArchive: 'Boîte d’archivage fermée pendant la préparation : rien n’a été déposé. Recommence quand tu veux.',
    relecture: 'ℹ Copie de relecture : non déposée dans le Drive (seul un dossier pour diffusion va dans Essais/Dossier complet).'
  };
  /** Un dossier à la fois, toutes vues confondues (v19 _pdfEnCours : un double clic n'en fait pas deux). */
  var enCours = false;
  E.dossierEnCours = function () { return enCours; };

  function fmtJour(j) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(j || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(j || ''); }
  /** Ajout X9 : « ⚠ La révision B a été diffusée deux fois (le 01/12/2026 par …, le 01/12/2026 par …). » */
  function texteDoublons(c) {
    return R.revisionsEnDouble(c).map(function (d) {
      var n = d.traces.length;
      return '⚠ La révision ' + d.a + ' a été diffusée ' + (n === 2 ? 'deux' : n === 3 ? 'trois' : String(n)) + ' fois (' +
        d.traces.map(function (t) { return 'le ' + fmtJour(t.date) + (t.par ? ' par ' + t.par : ''); }).join(', ') + ').';
    });
  }
  /** Question v19 des photos introuvables ; « (la révision monte) » seulement pour une diffusion (écart K5). */
  function texteManque(n, points, monte) {
    return n + ' photo' + (n > 1 ? 's' : '') + ' du dossier ' + (n > 1 ? 'sont introuvables' : 'est introuvable') + ' (ni sur cet appareil ni sur Drive) : points ' + points.join(', ') + '.\n' +
      'Le dossier sortira avec la mention « Photo non disponible » à leur place.\n\n' +
      'OK : continuer' + (monte ? ' (la révision monte)' : '') + '.  Annuler : rien n’est modifié, tu peux réessayer plus tard.';
  }

  /**
   * Branche le dossier sur la vue d'un projet (essais.js) : V = { code, projet, ecr, vivante, doc, campagne, ecrire,
   * question, avertir }. → { choisir (📚), archiver (📤) }.
   */
  E.brancherDossier = function (V) {
    var code = V.code, projet = V.projet;
    var campagneDe = function (id) { var d = M.document('essais', code, projet) || V.doc(); return d ? R.trouverCampagne(d, id) : null; };
    var avertir = function (t) { V.avertir('Dossier complet', t); };
    /**
     * La boîte du dossier (choix, puis préparation) : le voile et Échap la ferment. → la modale, avec fermeeParGeste() :
     * vrai si l'utilisateur l'a fermée (pas le code), ce qui annule une préparation en cours (v19 fenetreFermee, E:6187).
     */
    function boiteDossier(titre, corps, actions) {
      var ferme = false;
      var m = ui.modale({ titre: titre, corps: corps, classe: 'ess-dr-boite', actions: actions, surFermeture: function () { ferme = true; } });
      m.fermeeParGeste = function () { return ferme; };
      return m;
    }

    /** 📚 : la boîte de choix (v19 dossierChoisir). */
    function choisir() {
      var c = V.campagne();
      if (!c) { avertir('Aucune campagne sélectionnée.'); return; }
      if (enCours) return;
      var ecr = V.ecr, inter0 = c.intercalaires !== false;
      var corps = '<p class="ess-dr-etat">' + (c.revision ? 'Révision en vigueur : <b>' + esc(c.revision) + '</b>' + (c.revisionDate ? ' du ' + esc(fmtJour(c.revisionDate)) : '') : 'Aucune révision diffusée pour l’instant.') + '</p>' +
        texteDoublons(c).map(function (t) { return '<p class="ess-dr-doublon" role="note">' + esc(t) + '</p>'; }).join('') +
        '<div class="ess-dr-choix-zone">' +
        (ecr ? '<button type="button" class="ess-dr-choix ess-dr-diff" data-dr="diffusion"><b>📤 Pour diffusion</b><span>Le dossier passe en révision <b>' + esc(R.revSuivante(c.revision)) + '</b>, datée d’aujourd’hui. C’est la version à fournir.</span></button>' : '') +
        '<button type="button" class="ess-dr-choix" data-dr="relecture"><b>👁 Pour relecture</b><span>La révision ' + (c.revision ? '<b>' + esc(c.revision) + '</b> ' : '') + 'ne bouge pas. Le document porte « Relecture — non diffusé » et sa date d’impression.</span></button>' +
        '<label class="ess-dr-opt"><input type="checkbox" id="ess-dr-inter"' + (inter0 ? ' checked' : '') + '> Pages intercalaires (avant la conclusion et le plan d’actions)</label></div>';
      var m = boiteDossier('📚 Dossier complet — ' + (c.nom || 'campagne'), corps, [{ libelle: 'Annuler' }]);
      var premier = m.racine.querySelector('.ess-dr-choix');
      if (premier) premier.focus();
      m.racine.querySelector('.ess-dr-choix-zone').addEventListener('click', function (e) {
        var b = e.target.closest('[data-dr]');
        if (!b || enCours) return;
        var mode = b.getAttribute('data-dr'), inter = m.racine.querySelector('#ess-dr-inter').checked;
        // v19 : la case est retenue au choix d'une impression (pas à « Annuler ») ; le rôle lecture n'écrit rien
        if (ecr && inter !== inter0) V.ecrire({ operation: 'modifier', id: c.id, champs: { intercalaires: inter }, avant: { intercalaires: inter0 } }).then(null, function (err) { ui.toast(err.message, 'nok'); });
        produire(c.id, mode, inter, m);
      });
    }

    /** 📤 Archiver (v19 archiverDossier) : sans monter la révision. */
    function archiver() {
      var c = V.campagne();
      if (!c) { avertir('Aucune campagne sélectionnée.'); return; }
      if (enCours || !V.ecr) return;
      var m = boiteDossier('📤 Archiver — ' + (c.nom || 'campagne'), '', []);
      produire(c.id, 'archive', c.intercalaires !== false, m);
    }

    /**
     * Le déroulé commun (v19 generatePDF). mode : 'diffusion' | 'relecture' | 'archive' ; boite : la modale qui montre la
     * préparation (fermée ensuite ; fermée par l'utilisateur pendant l'attente : annulation, rien ne bouge). Rend une
     * promesse résolue à la fin (jamais rejetée : tout est dit à l'écran).
     */
    function produire(id, mode, inter, boite) {
      enCours = true;
      var corps = boite.racine.querySelector('.corps');
      corps.setAttribute('aria-busy', 'true');
      corps.innerHTML = '<p class="ess-dr-prep chargement" role="status">' + esc(TXT.preparation) + '</p>';
      boite.racine.querySelector('footer').innerHTML = '';
      var fin = function () { enCours = false; boite.fermer(); };
      var c0 = campagneDe(id) || V.campagne();
      return AP2.essaisDocs.images(code, projet, c0, 680).then(function (ph) {
        var c = campagneDe(id);   // relue APRÈS l'attente : une synchronisation a pu la retirer
        var annulee = boite.fermeeParGeste();   // v19 : testé après les photos ; ensuite, la boîte est fermée par le code
        boite.fermer();
        if (!c) { avertir(TXT.disparue); return null; }
        if (annulee) { avertir(mode === 'archive' ? TXT.fermeeArchive : TXT.fermee); return null; }
        if (!ph.introuvables.length) return { c: c, ph: ph, manque: null };
        var n = ph.introuvables.length;
        return V.question('Photos introuvables', texteManque(n, ph.points, mode === 'diffusion')).then(function (oui) {
          var c2 = oui ? campagneDe(id) : null;
          if (oui && !c2) avertir(TXT.disparue);
          return c2 ? { c: c2, ph: ph, manque: { n: n, points: ph.points } } : null;
        });
      }).then(function (p) {
        if (!p) return null;
        return mode === 'archive' ? deposerArchive(p, inter) : imprimer(p, mode, inter);
      }).then(fin, function (err) { fin(); ui.toast(err && err.message || String(err), 'nok'); });
    }

    /** Construction (v19 construireDossierHtml_) ; échec → message v19, rien n'est modifié. → html | null. */
    function construire(p, mode, inter, rev) {
      var c = JSON.parse(JSON.stringify(p.c));
      c.intercalaires = inter;
      try {
        return AP2.essaisDocs.dossier(c, { relecture: mode === 'relecture', archive: mode === 'archive', revision: rev.a, revisionDate: rev.date,
          aujourdhui: R.jourParis(), images: p.ph.images, manque: p.manque });
      } catch (e) {
        avertir('Le dossier n’a pas pu être construit : ' + (e && e.message ? e.message : e) + '\nLa révision n’a pas bougé.');
        return null;
      }
    }
    /** Dépôt par la file des dépôts : nom v19 sur le nom et la révision imprimés, jour de l'appareil (v19 ArchiveCR.jour). */
    function deposer(c, revision, html) {
      var jour = R.jourLocal(), nom = R.nomDepot(c.nom, revision, jour);
      return AP2.depots.deposer({ cle: 'essais|' + code + '/' + projet + '|' + nom, domaine: 'essais', code: code, projet: projet, genre: 'dossier', jour: jour,
        html: html, nom: nom, ou: OU, params: { campagne: c.id, campagneNom: c.nom || '', revision: revision || '' } });
    }

    /** 📚 : impression, puis (diffusion) l'op `reviser` et le dépôt, ou (relecture) le bandeau. */
    function imprimer(p, mode, inter) {
      var c = p.c, de = c.revision || '', jour = R.jourParis();
      var rev = mode === 'diffusion' ? { a: R.revSuivante(c.revision), date: jour } : { a: de, date: c.revisionDate || '' };
      var html = construire(p, mode, inter, rev);
      if (html === null) return null;
      var pages = {};
      return CU.imprimerPuis(html, { avant: function (doc) { pages = AP2.essaisDocs.paginer(doc, MARGE_IMPRESSION); } }).then(function () {
        if (mode === 'relecture') { AP2.depots.annoncer('essais|' + code + '/' + projet + '|relecture', TXT.relecture, 'info', RELECTURE_MS); return; }
        // une seule écriture, une fois l'impression partie (écart K2) ; jamais renumérotée (deux diffusions : X9)
        V.ecrire({ operation: 'reviser', campagne: c.id, de: de, a: rev.a, date: jour }).then(null, function (err) { ui.toast(err.message, 'nok'); });
        deposer(c, rev.a, AP2.essaisDocs.avecPages(html, pages));
      }, function (err) {
        var m = err && err.message || '';
        avertir(/^Impression (refusée|indisponible)/.test(m) ? TXT.refus : 'Le dossier n’a pas pu être construit : ' + m + '\nLa révision n’a pas bougé.');
      });
    }

    /** 📤 : le dossier tel quel (révision en vigueur), paginé dans un cadre caché sans impression, puis déposé. */
    function deposerArchive(p, inter) {
      var c = p.c, html = construire(p, 'archive', inter, { a: c.revision || '', date: c.revisionDate || '' });
      if (html === null) return null;
      return CU.mettreEnPage(html, function (doc) { return AP2.essaisDocs.paginer(doc, MARGE_ARCHIVE); }).then(function (pages) {
        return AP2.essaisDocs.avecPages(html, pages);
      }, function () { return html; }).then(function (h) { deposer(c, c.revision || '', h); });
    }

    return { choisir: choisir, archiver: archiver };
  };
})();
