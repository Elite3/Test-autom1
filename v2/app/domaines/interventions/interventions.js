/* Interventions (v19 AT_Interventions, « Suivi d'intervention ») : les fiches d'intervention d'un projet.
   Tranche T2 : l'écran Liste, sur le déroulé de la v19.
   - En-tête : « Suivi d'intervention · N » (N fiches du projet, sans filtre), puis 📤, ☰ (Export / sauvegarde), + Intervention
     et ⋯ (Autres actions : 📊 Temps passé) ; sous lui, la barre projet (sélecteur groupé par affaire, + Projet,
     🗑 Archiver le projet) et le bandeau « Un seul projet dans l'affaire » (affaire choisie sous la barre, comme le Suivi).
   - Liste : recherche, site, statut, période (filtres gardés pour la session, jamais enregistrés), quatre chiffres de la
     liste filtrée, avis des n° en double, cartes (liseré du statut, drapeaux). Une relecture qui fait apparaître un nouveau
     n° en double l'annonce une fois (v19 annoncerDoublons_).
   - Rôle « lecture » : écran consultatif (+ Intervention, + Projet, 📤, Restaurer, 🗑 masqués).
   Les gestes des tranches suivantes sont présents mais désactivés (« Arrive avec la tranche Tn ») : la fiche (T3), le
   dépôt et les documents (T5), le temps passé, les exports et la sauvegarde (T7).
   Lecture seule ici : aucune écriture (la fiche, en T3, écrira par AP2.magasin.appliquer('interventions', …)). */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI, R = INTERVENTIONS_;
  var DERNIER = 'ap2:interventions:dernier';
  var lireLocal = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var ecrireLocal = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* facultatif */ } };

  /* Filtres de la liste (v19 : en mémoire seulement, gardés d'un projet à l'autre pendant la session). */
  var FILTRES = { q: '', site: '', statut: '', periode: '' };
  /* « Non » au bandeau « Un seul projet dans l'affaire » : retenu pour ce couple affaire / projet jusqu'au prochain choix d'affaire. */
  var refusSeul = '';
  document.addEventListener('ap2:affaire', function () { refusSeul = ''; });
  /*
   * Dernière version de chaque document vue par ce module (clé 'code/prj'), et son compteur de relectures : une relecture
   * (écriture venue d'un autre appareil, fusion) qui y fait apparaître un nouveau groupe de n° en double l'annonce une
   * fois, même si elle est arrivée pendant qu'un autre écran était affiché (v19 annoncerDoublons_ : un doublon réglé puis
   * revenu est annoncé de nouveau). Une saisie de l'appareil n'annonce rien (v19 : seul apExterneInterv annonce, pas
   * save) : elle est seulement retenue comme vue.
   */
  var VUS = {}, RELUS = {};
  function annoncerDoublons(code, projet, doc) {
    var cle = code + '/' + projet, avant = VUS[cle], n = M.relectures('interventions', code, projet), dAilleurs = n !== RELUS[cle];
    VUS[cle] = doc; RELUS[cle] = n;
    if (!avant || !dAilleurs) return;
    var texte = R.texteNouveauxDoublons(R.nouveauxDoublons(avant, doc));
    if (texte) ui.toast(texte, 'info');
  }

  function projets() { return CU.projets(); }
  function trouverProjet(cle) { return projets().filter(function (p) { return p.cle === cle; })[0] || null; }

  /** Geste d'une tranche pas encore livrée : présent, désactivé, avec son infobulle (règle du plan, critique C35). */
  var plusTard = function (t) { return ' aria-disabled="true" data-tranche="' + t + '" title="Arrive avec la tranche ' + t + '"'; };

  /** « + Projet » (v19 createProject) : le formulaire commun « affaire et projet », bouton « Créer le projet ». */
  function nouveauProjet(ctx) {
    if (!AP2.affaires) { ui.toast('Chargement en cours : réessaie dans un instant.', 'info'); return; }
    AP2.affaires.nouveauChantier(ctx, { titre: '＋ Projet', bouton: 'Créer le projet', ouvrir: function (code, prj) { ctx.aller('intervention/' + code + '/' + prj); } });
  }

  /* ---------- « Interventions » du menu : le dernier projet de l'appareil (ou le premier), sans page intermédiaire ---------- */
  function vueEntree(zone, params, ctx) {
    var d = lireLocal(DERNIER), tous = projets().sort(function (x, y) { return x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom); }), aff = ctx.affaire();
    var premier = tous.filter(function (p) { return p.code === aff; })[0] || tous[0];
    var cible = d && tous.some(function (p) { return p.cle === d; }) ? d : (premier && premier.cle);
    if (cible) { ctx.remplacer('intervention/' + cible); return; }   // Retour ne revient pas sur « interventions »
    ctx.fil([['Interventions']]); ctx.contexte(null);
    zone.innerHTML = ui.entete({ surtitre: 'Interventions', titre: 'Suivi d\'intervention', sousTitre: 'Aucun projet en cours.' }) +
      (ctx.peut('ecriture') ? '<div><button class="btn prim" type="button" id="int-premier-projet">+ Projet</button></div>' : '');
    var b = zone.querySelector('#int-premier-projet');
    if (b) b.addEventListener('click', function () { nouveauProjet(ctx); });
  }

  /* ---------- Le projet : en-tête, barre projet, panneaux, liste ---------- */
  function vueProjet(zone, params, ctx) {
    var code = params[0] || '', projet = params[1] || '', cleP = code + '/' + projet;
    var p = trouverProjet(cleP), ecr = ctx.peut('ecriture');
    if (!p) {
      if (lireLocal(DERNIER) === cleP) ecrireLocal(DERNIER, '');
      ctx.fil([['Interventions', 'interventions']]); ctx.contexte(null);
      zone.innerHTML = ui.vide('Projet introuvable sur cet appareil (archivé, ou affaire close).', '<a class="btn" href="#interventions">Choisir un projet</a>');
      return;
    }
    ecrireLocal(DERNIER, cleP);
    ctx.fil([['Interventions', 'interventions'], [code + ' · ' + p.nom]]);
    ctx.contexte({ titre: 'Interventions', libelle: code + ' · ' + p.nom, hash: 'intervention/' + cleP });

    zone.innerHTML = '<div class="vue-interv">' +
      '<div class="int-entete"><h1 class="int-titre">Suivi d\'intervention<span class="int-compte" id="int-compte"></span>' +
      '<a class="int-aide" href="#aide/interventions" title="Aide" aria-label="Aide : Interventions">?</a></h1>' +
      '<div class="int-actions">' +
      (ecr ? '<button class="btn petit" type="button" id="int-deposer" aria-label="Déposer le rapport complet dans le Drive du projet"' + plusTard('T5') + '>📤</button>' : '') +
      '<button class="btn petit" type="button" id="int-menu" title="Export / sauvegarde" aria-label="Export / sauvegarde" aria-expanded="false" aria-controls="int-panneau-menu">☰</button>' +
      (ecr ? '<button class="btn petit prim" type="button" id="int-nouvelle"' + plusTard('T3') + '>+ Intervention</button>' : '') +
      '<button class="btn petit" type="button" id="int-plus" aria-haspopup="true" aria-expanded="false" aria-controls="int-plus-menu" aria-label="Autres actions" title="Autres actions : temps passé">⋯</button>' +
      '<div class="int-plus-menu" id="int-plus-menu" hidden><button class="btn petit" type="button" id="int-stats" aria-label="Temps passé"' + plusTard('T7') + '>📊 Temps passé</button></div>' +
      '</div></div><section class="tete-interv">' +
      '<div class="int-barre-projet"><label class="selecteur-chantier"><span class="sr">Projet</span><select id="int-projet"></select></label>' +
      (ecr ? '<button class="btn petit" type="button" id="int-nouveau-projet">+ Projet</button>' +
        '<button class="btn petit danger" type="button" id="int-archiver"' + plusTard('T3') + '>🗑 Archiver le projet</button>' : '') + '</div>' +
      '<div class="bandeau-seul" id="int-seul" role="status" hidden></div>' +
      '<section class="carte int-panneau" id="int-panneau-menu" hidden><div class="corps">' +
      '<h3>Export</h3><div class="rang int-rangee">' +
      '<button class="btn petit" type="button"' + plusTard('T5') + '>🖼 Rapport complet (photos)</button>' +
      '<button class="btn petit" type="button"' + plusTard('T7') + '>📄 Markdown (texte seul)</button>' +
      '<button class="btn petit" type="button"' + plusTard('T7') + '>💡 Fiches REX seules</button>' +
      '<button class="btn petit" type="button"' + plusTard('T7') + '>📊 CSV (temps passé)</button></div>' +
      '<p class="int-note">Les exports tiennent compte des filtres actifs — filtre par site ou par période, puis exporte. Le <b>rapport complet</b> est un fichier HTML autoportant : photos incluses, s\'ouvre partout et s\'imprime en PDF (Ctrl+P). Le <b>Markdown</b> reste léger, sans photos, pour un copier-coller dans un CR.</p>' +
      '<hr><h3>Sauvegarde</h3><div class="rang int-rangee">' +
      '<button class="btn petit" type="button"' + plusTard('T7') + '>⬇ Télécharger (.json)</button>' +
      (ecr ? '<button class="btn petit" type="button" id="int-restaurer"' + plusTard('T7') + '>⬆ Restaurer un .json</button>' : '') + '</div>' +
      '<p class="int-note">La restauration ajoute les fiches absentes <b>dans le projet ouvert</b>, après confirmation, quelle que soit leur étiquette « Projet / ligne » ; une fiche déjà présente (ici ou dans un autre projet) n\'est pas recopiée, mais les photos que la sauvegarde contient pour elle sont reprises (dossier du projet de la fiche). Aucun écrasement.</p>' +
      '</div></section></section>' +
      '<div class="int-ecran-liste" id="int-ecran">' +
      '<div class="int-filtres">' +
      '<input type="search" id="int-q" placeholder="Rechercher (titre, site, texte…)" aria-label="Rechercher (titre, site, texte…)">' +
      '<select id="int-site" aria-label="Site"></select>' +
      '<select id="int-statut" aria-label="Statut"><option value="">Tous statuts</option>' + R.STATUTS.map(function (s) { return '<option value="' + s + '">' + esc(R.LIBELLES[s]) + '</option>'; }).join('') + '</select>' +
      '<select id="int-periode" aria-label="Période"><option value="">Toute période</option><option value="30">30 derniers jours</option><option value="90">3 derniers mois</option><option value="365">12 derniers mois</option></select>' +
      '</div><div class="int-chiffres" id="int-chiffres"></div><div class="int-liste" id="int-liste"></div></div></div>';

    // la zone sert aussi aux vues suivantes : les écouteurs vont sur les éléments de CETTE vue
    var racine = zone.querySelector('.vue-interv'), ecran = zone.querySelector('#int-ecran'), $ = function (s) { return racine.querySelector(s); };
    var doc = M.document('interventions', code, projet), lu = !!doc, erreurLecture = '';
    var signature = '', sigProjets = '';

    /* ---- Sélecteur de projet et bandeau « Un seul projet dans l'affaire » (comme le Suivi chantier) ---- */
    function peindreProjets() {
      var sel = $('#int-projet'), b = $('#int-seul'), tous = projets();
      if (document.activeElement !== sel) { sel.innerHTML = CU.optionsProjets(tous, cleP, ctx, ''); sel.value = cleP; }
      var aff = ctx.affaire(), seul = CU.seulAOuvrir(tous, ctx, cleP);
      if (!seul || refusSeul === aff + '\n' + seul.cle) { b.hidden = true; b.innerHTML = ''; return; }
      if (b.dataset.cle === seul.cle && !b.hidden) return;
      b.dataset.cle = seul.cle; b.hidden = false;
      b.innerHTML = '<span>Un seul projet dans l’affaire ' + esc(aff) + ' : « ' + esc(seul.nom) + ' ». L’ouvrir ?</span>' +
        '<button class="btn petit prim" type="button" data-seul="ouvrir">Ouvrir</button><button class="btn petit" type="button" data-seul="non">Non</button>';
    }
    $('#int-projet').addEventListener('change', function (e) { ctx.aller('intervention/' + e.target.value); });
    $('#int-seul').addEventListener('click', function (e) {
      var q = e.target.closest('[data-seul]'); if (!q) return;
      var b = $('#int-seul'), cle = b.dataset.cle, aff = ctx.affaire();
      b.hidden = true;
      if (q.dataset.seul !== 'ouvrir') { refusSeul = aff + '\n' + cle; return; }
      var seul = CU.seulAOuvrir(projets(), ctx, cleP);
      if (seul && seul.cle === cle) ctx.aller('intervention/' + seul.cle);   // v19 : archivé, déjà ouvert ou autre affaire depuis → rien
    });
    document.addEventListener('ap2:affaire', function changer() {
      if (!ecran.isConnected) { document.removeEventListener('ap2:affaire', changer); return; }
      peindreProjets();
    });
    peindreProjets();

    /* ---- En-tête : ⋯ (v19 plusBascule_ : Échap ferme et rend le focus, clic ou focus ailleurs ferme, focus sur la 1re action) ---- */
    var bPlus = $('#int-plus'), menuPlus = $('#int-plus-menu');
    function fermerPlus(rendreFocus) {
      if (menuPlus.hidden) return;
      menuPlus.hidden = true; bPlus.setAttribute('aria-expanded', 'false');
      if (rendreFocus) bPlus.focus();
    }
    bPlus.addEventListener('click', function () {
      if (!menuPlus.hidden) { fermerPlus(false); return; }
      menuPlus.hidden = false; bPlus.setAttribute('aria-expanded', 'true');
      var premiere = menuPlus.querySelector('button:not([disabled])');
      if (premiere) premiere.focus();
    });
    function horsMenu(e) {
      if (!ecran.isConnected) { document.removeEventListener('keydown', echap); document.removeEventListener('click', horsMenu); document.removeEventListener('focusin', horsMenu); return; }
      // v19 : tout clic hors de ⋯ ferme, y compris sur une action du menu ; le focus, lui, peut parcourir le menu
      if (menuPlus.hidden || bPlus.contains(e.target) || (e.type === 'focusin' && menuPlus.contains(e.target))) return;
      fermerPlus(false);
    }
    function echap(e) {
      if (!ecran.isConnected) return horsMenu(e);
      if (e.key === 'Escape' && !menuPlus.hidden) { e.preventDefault(); e.stopPropagation(); fermerPlus(true); }
    }
    document.addEventListener('keydown', echap);
    document.addEventListener('click', horsMenu);
    document.addEventListener('focusin', horsMenu);

    /* ---- Panneaux exclusifs (v19 bascule : ouvrir l'un ferme l'autre, recliquer referme) : ☰ ; 📊 Temps passé en T7 ---- */
    var bMenu = $('#int-menu'), panneauMenu = $('#int-panneau-menu');
    bMenu.addEventListener('click', function () {
      var ouvrir = panneauMenu.hidden;
      panneauMenu.hidden = !ouvrir; bMenu.setAttribute('aria-expanded', String(ouvrir));
    });

    /* ---- Gestes d'une tranche à venir : rien n'est fait, on le dit (une infobulle ne se voit pas au doigt) ---- */
    racine.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tranche]');
      if (!t) return;
      e.preventDefault();
      ui.toast('Arrive avec la tranche ' + t.dataset.tranche, 'info');
    });
    racine.addEventListener('keydown', function (e) {
      var t = e.target.closest('.int-carte[data-tranche]');
      if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ui.toast('Arrive avec la tranche ' + t.dataset.tranche, 'info'); }
    });
    var bProjet = $('#int-nouveau-projet');
    if (bProjet) bProjet.addEventListener('click', function () { nouveauProjet(ctx); });

    /* ---- Filtres (v19 : la recherche filtre à chaque frappe ; le site est une égalité stricte) ---- */
    $('#int-q').value = FILTRES.q; $('#int-statut').value = FILTRES.statut; $('#int-periode').value = FILTRES.periode;
    $('#int-q').addEventListener('input', function (e) { FILTRES.q = e.target.value; peindreListe(); });
    $('#int-site').addEventListener('change', function (e) { FILTRES.site = e.target.value; peindreListe(); });
    $('#int-statut').addEventListener('change', function (e) { FILTRES.statut = e.target.value; peindreListe(); });
    $('#int-periode').addEventListener('change', function (e) { FILTRES.periode = e.target.value; peindreListe(); });

    function fiches() { return (doc && doc.fiches) || []; }
    function peindreSites() {
      var sel = $('#int-site');
      if (document.activeElement === sel) return;   // liste ouverte : on ne la referme pas sous le doigt
      var l = R.sites(fiches());
      // un site filtré absent de ce projet reste affiché (sinon « Tous les sites » à l'écran et une liste vide)
      if (FILTRES.site && l.indexOf(FILTRES.site) < 0) l.push(FILTRES.site);
      sel.innerHTML = '<option value="">Tous les sites</option>' + l.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('');
      sel.value = FILTRES.site;
    }
    function peindreEntete() {
      var n = fiches().length, c = $('#int-compte');
      c.textContent = n ? '· ' + n : '';
      if (n) c.title = n + ' fiche' + (n > 1 ? 's' : '') + ' dans ce projet, sans filtre'; else c.removeAttribute('title');
    }

    /** Avis en tête de liste (v19 avisDoublonsListe_) : n° portés par plusieurs fiches du projet. */
    function avisDoublons(dbl) {
      var k = Object.keys(dbl);
      if (!k.length) return '';
      return '<div class="int-avis-dbl" role="alert">⚠ ' + (k.length > 1 ? k.length + ' n° d’intervention sont portés' : '1 n° d’intervention est porté') + ' par plusieurs fiches : ' +
        k.map(function (x) { return esc(dbl[x].numero); }).join(', ') + '. Ouvre une fiche marquée « N° en double » : l’écran propose de la renuméroter (rien ne change sans ton accord).</div>';
    }
    function carte(f, dbl) {
      var drapeaux = (R.doublonDe(f, dbl) ? '<span class="int-drapeau f-doublon" title="Ce n° est aussi porté par une autre fiche">⚠ N° en double</span>' : '') +
        (String(f.alerte || '').trim() ? '<span class="int-drapeau f-alerte">⚠ Alerte</span>' : '') +
        (String(f.rex || '').trim() ? '<span class="int-drapeau f-rex">💡 REX</span>' : '') +
        (String(f.programmation || '').trim() ? '<span class="int-drapeau f-prog">⌨ Prog.</span>' : '');
      var sous = R.extrait(f);
      return '<div class="int-carte s-' + esc(f.statut) + '" data-id="' + esc(f.id) + '" role="button" tabindex="0"' + plusTard('T3') + '>' +
        '<div class="int-carte-haut"><span class="int-date">' + esc(R.fmtDate(f.date)) + '</span>' +
        (f.site ? '<span class="int-site">' + esc(f.site) + '</span>' : '') +
        '<span class="int-carte-titre">' + esc(f.titre || 'Sans titre') + (f._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</span>' +
        '<span class="int-duree">' + esc(R.fmtDuree(f.duree)) + '</span>' +
        '<span class="int-pill p-' + esc(f.statut) + '">' + esc(R.LIBELLES[f.statut] || f.statut) + '</span></div>' +
        (sous ? '<div class="int-extrait">' + esc(sous) + '</div>' : '') +
        (drapeaux ? '<div class="int-drapeaux">' + drapeaux + '</div>' : '') + '</div>';
    }
    /** Quatre chiffres (v19 renderStatsBar) et liste (v19 renderListe), sur la liste filtrée. */
    function peindreListe() {
      if (!lu) {
        // C30 : un document illisible n'est pas un document vide (ni « Aucune intervention », ni chiffres à 0)
        $('#int-chiffres').innerHTML = '';
        $('#int-liste').innerHTML = erreurLecture ? '<div class="int-vide" role="status">Interventions non lues ' + esc(erreurLecture) + '</div>' : '<div class="chargement" role="status">Chargement…</div>';
        return;
      }
      var l = R.filtrer(fiches(), { q: FILTRES.q, site: FILTRES.site, statut: FILTRES.statut, periode: FILTRES.periode }, M.aujourdhui());
      var c = R.chiffres(l), rouge = function (n) { return n ? ' class="int-rouge"' : ''; };
      $('#int-chiffres').innerHTML = '<div class="int-tuile"><b>' + c.n + '</b><span>Interventions</span></div>' +
        '<div class="int-tuile"><b>' + esc(R.fmtDuree(c.minutes)) + '</b><span>Temps cumulé</span></div>' +
        '<div class="int-tuile"><b' + rouge(c.aSuivre) + '>' + c.aSuivre + '</b><span>À suivre</span></div>' +
        '<div class="int-tuile"><b' + rouge(c.alertes) + '>' + c.alertes + '</b><span>Alertes</span></div>';
      var z = $('#int-liste');
      if (!l.length) {
        // v19 : « …, ou colle un JSON depuis ton Gem (📥 IA) » ; l'import IA est reporté (E-T2)
        z.innerHTML = fiches().length ? '<div class="int-vide">Aucune intervention ne correspond à ces filtres.</div>' : '<div class="int-vide"><b>Aucune intervention</b>Ajoute la première.</div>';
        return;
      }
      var dbl = R.numerosEnDouble(fiches());
      z.innerHTML = avisDoublons(dbl) + l.map(function (f) { return carte(f, dbl); }).join('');
    }
    function peindreDoc() { peindreEntete(); peindreSites(); peindreListe(); }

    /* ---- Le document du projet : copie de l'appareil, suivie à chaque relecture ou saisie ---- */
    function suivre() {
      if (!ecran.isConnected) { if (arret) arret(); return; }
      var sp = JSON.stringify([ctx.affaire(), projets().map(function (x) { return [x.cle, x.nom, x.nomAffaire]; })]);
      if (sp !== sigProjets) { sigProjets = sp; peindreProjets(); }
      var d = M.document('interventions', code, projet);
      if (!d) { if (!lu && !enLecture && M.etat().enLigne) lire(); return; }   // non lu avant la coupure : relu au retour du réseau
      annoncerDoublons(code, projet, d);   // même inchangé : une relecture sans rien de neuf est retenue comme vue
      var s = JSON.stringify(d);
      if (s === signature) return;
      signature = s; doc = d; lu = true;
      peindreDoc();
    }
    /** Projet créé sur cet appareil et pas encore envoyé : son document n'existe nulle part ailleurs, il est vraiment vide. */
    function projetNeuf() {
      return M.file().some(function (o) { return o.d === 'affaires' && o.a === 'ajouterProjet' && 'prj-' + String(o.id).replace(/^op-/, '') === projet; });
    }
    /**
     * Affaire hors préchargement : lu au serveur. Absent de l'appareil et serveur injoignable (hors ligne, ou affaire non
     * préchargée) : « Interventions non lues », jamais une liste vide (C30) ; relu au retour du réseau.
     */
    var enLecture = false;
    function lire() {
      enLecture = true;
      M.lireDocument('interventions', code, projet, true).then(function (d) {
        enLecture = false;
        if (!ecran.isConnected) return;
        doc = d; lu = true; erreurLecture = ''; signature = JSON.stringify(d); annoncerDoublons(code, projet, d); peindreDoc();
      }, function (err) {
        enLecture = false;
        if (!ecran.isConnected) return;
        erreurLecture = err.code === 'HORS_LIGNE' || err.code === 'RESEAU' ? '(hors ligne : pas chargées avant la coupure).' : ': ' + err.message;
        peindreListe();
      });
    }
    var arret = M.sur(suivre);
    if (doc) { signature = JSON.stringify(doc); annoncerDoublons(code, projet, doc); }
    else if (projetNeuf()) { doc = R.vide(code, projet); lu = true; }
    else lire();
    peindreDoc();
  }

  AP2.domaine({ id: 'interventions', vues: { interventions: vueEntree, intervention: vueProjet } });
})();
