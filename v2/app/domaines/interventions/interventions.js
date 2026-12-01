/* Interventions (v19 AT_Interventions, « Suivi d'intervention ») : les fiches d'intervention d'un projet.
   Tranches T2 (écran Liste), T3 (écran Fiche), T4 (photos de la fiche), T5 (documents), T6 (« 📋 Faire en
   intervention ») et T7 (temps passé, exports texte, sauvegarde), sur le déroulé de la v19.
   - En-tête : « Suivi d'intervention · N » (N fiches du projet, sans filtre), puis 📤, ☰ (Export / sauvegarde), + Intervention
     et ⋯ (Autres actions : 📊 Temps passé) ; sous lui, la barre projet (sélecteur groupé par affaire, + Projet,
     🗑 Archiver le projet) et le bandeau « Un seul projet dans l'affaire » (affaire choisie sous la barre, comme le Suivi).
   - Liste : recherche, site, statut, période (filtres gardés pour la session, jamais enregistrés), quatre chiffres de la
     liste filtrée, avis des n° en double, cartes (liseré du statut, drapeaux). Une relecture qui fait apparaître un nouveau
     n° en double l'annonce une fois (v19 annoncerDoublons_).
   - Fiche (#intervention/<code>/<prj>/<id>, v19 renderDetail) : « ← Retour à la liste », objet, 📷 🖼️ 🖨 ⎘ 🗑, les champs
     dans l'ordre v19, avis du n° en double (Renuméroter), lien d'action du Suivi (✂ Délier), 📷 Photos, rubriques.
     Photos (T4) : 📷 (caméra), 🖼️ (galerie, plusieurs), zone de dépôt (toucher, glisser-déposer), Ctrl+V sur la fiche ;
     vignettes avec légende (enregistrée en quittant le champ), ✕ (confirmation) et visionneuse ; hors ligne, l'image
     attend sur l'appareil (IndexedDB) et part par la file (interventions.envoyerPhoto).
     Enregistrement continu (v19 : à chaque frappe) : chaque frappe est projetée sur l'appareil et rangée dans la file, sans
     repeindre la fiche (curseur gardé) ; l'envoi part à la sortie du champ, à la navigation, onglet masqué, et au plus
     toutes les 10 s pendant une frappe continue (magasin : saisie « retenue », fondue en une op). Seuls le statut
     (repeinture) et le n° (avis) redessinent. Une relecture venue d'ailleurs pendant une saisie attend la sortie du champ.
   - Rôle « lecture » : écran consultatif (+ Intervention, + Projet, 📤, Restaurer, 🗑, ⎘, ✂ Délier, Renuméroter masqués ;
     champs de la fiche désactivés, photos sans ajout, légende ni ✕).
   - Documents (T5, v19 imprimerFiche_, btnArchiveCR, exportHtml ; mise en page : noyau/interventions-docs.js) :
     🖨 Imprimer (n° attribué s'il manque, n° en double, ce qui manque au client, photos pas chargées, puis impression
     et dépôt du PDF dans Interventions/Rapports par la file des dépôts, noyau/depots.js) ; 📤 dépose le rapport complet
     de la liste filtrée ; ☰ › 🖼 Rapport complet (photos) le télécharge en .html autoportant.
   - « 📋 Faire en intervention » (T6, v19 L1-AT-77) : la demande posée par le Suivi chantier (AP2.chantierUI) s'affiche
     en bandeau « Demande du Suivi Chantier » sur son projet : Créer la fiche (liée, ouverte), Lier une fiche existante
     (fiches libres), Ignorer. Après un geste sur une fiche (statut, lien, délien, suppression), la règle « toutes les
     fiches liées terminées → À valider » est appliquée (AP2.chantierUI.verifierInterventions).
   - Temps passé, exports et sauvegarde (T7, v19 renderStats, exportMarkdown, exportRex, exportCsv, exporterSauvegarde_,
     fusionnerPerProjet_) : ⋯ › 📊 Temps passé (par site, par mois, sur la liste filtrée, recalculé à chaque filtre : E3) ;
     ☰ › 📄 Markdown, 💡 Fiches REX seules, 📊 CSV (liste filtrée) ; ⬇ Télécharger (.json) : tous les projets, photos
     comprises ; ⬆ Restaurer un .json : fiches absentes ajoutées au projet ouvert, après la question v19
     (noyau/interventions-sauvegarde.js). */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI, R = INTERVENTIONS_;
  var DERNIER = 'ap2:interventions:dernier';
  /** Saisie continue : une frappe part au plus tard au bout de ce délai (v19 : enregistrée à chaque frappe ; C2). */
  var RETENIR_MS = 10000;
  var CHAMPS_RUBRIQUES = { etat: 1, objectif: 1, technique: 1, programmation: 1, alerte: 1, rex: 1 };
  var lireLocal = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var ecrireLocal = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* facultatif */ } };

  /* Filtres de la liste (v19 : en mémoire seulement, gardés d'un projet à l'autre pendant la session). */
  var FILTRES = { q: '', site: '', statut: '', periode: '' };
  /* Panneau ouvert sous l'en-tête ('menu' : ☰, 'stats' : 📊, '' : aucun). v19 : il reste ouvert quand on ouvre une fiche,
     revient à la liste ou change de projet (seul le contenu est redessiné) ; gardé ici pour la session, comme les filtres. */
  var PANNEAU = '';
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

  /* ---------- Écriture d'une opération de fiche, avec son annonce (comme le Suivi : « sur cet appareil » si différée) ---------- */
  function ecrire(code, projet, x, succes, opts) {
    return M.appliquer('interventions', code, projet, x, opts).then(function (doc) {
      if (doc && doc.avertissement) ui.toast(doc.avertissement, 'info');
      else if (succes) ui.toast(doc && doc._local ? succes + ' (sur cet appareil, ' + M.quandEnvoi() + ')' : succes, doc && doc._local ? 'info' : 'ok');
      return doc;
    });
  }
  /**
   * Créations de fiches (+ Intervention, ⎘ Dupliquer) l'une après l'autre : le n° de la suivante est calculé sur le
   * document qui contient déjà la précédente (en ligne, la fiche n'y entre qu'à la réponse du serveur). Un double clic,
   * ou ⎘ puis + coup sur coup, ne reprend donc jamais le même n° (v19 attribuerNumero_, synchrone). fabriquer(j, n, cree)
   * rend l'op ; la promesse rend la fiche créée (retrouvée par son n° et son heure de création).
   */
  var creations = Promise.resolve();
  function creerFiche(code, projet, fabriquer, succes) {
    var suite = creations.then(function () {
      var d = M.document('interventions', code, projet) || R.vide(code, projet);
      var j = M.aujourdhui(), n = R.numeroSuivant(d, j, j), cree = new Date().toISOString();
      return ecrire(code, projet, fabriquer(j, n, cree), succes).then(function (doc) { return creee(doc, n, cree); });
    });
    creations = suite.catch(function () { /* l'appelant annonce l'échec ; la suivante part quand même */ });
    return suite;
  }
  /** « « titre » (jj/mm/aaaa) » : une fiche nommée dans les avis et les questions (v19 libelleFiche_). */
  var libelleFiche = function (f) { return '« ' + String(f.titre || 'Sans titre') + ' » (' + (R.fmtDate(f.date) || 'sans date') + ')'; };
  /** Fiche créée par une op de l'appareil : retrouvée par son n° et son heure de création (portés par l'op). */
  var creee = function (doc, numero, cree) { return ((doc && doc.fiches) || []).filter(function (f) { return f.numero === numero && f.creeLe === cree; })[0] || null; };
  /** Paragraphes d'une question v19 (confirm : lignes séparées par \n). */
  var paragraphes = function (t) { return t.split('\n\n').map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); };
  /** Message v19 (alert : un seul bouton OK, même texte) → Promise résolue à la fermeture (OK, Échap ou le voile), comme alert() rend la main. */
  function alerte(titre, texte) {
    return new Promise(function (ok) {
      ui.modale({ titre: titre, corps: paragraphes(texte), surFermeture: ok, actions: [{ libelle: 'OK', prim: true, fn: function () { ok(); } }] });
    });
  }
  /** Question v19 (confirm : OK / Annuler, même texte) → Promise<booléen> ; Échap ou le voile valent Annuler. */
  function question(titre, texte) {
    return new Promise(function (ok) {
      ui.modale({ titre: titre, corps: paragraphes(texte), surFermeture: function () { ok(false); },
        actions: [{ libelle: 'Annuler', fn: function () { ok(false); } }, { libelle: 'OK', prim: true, fn: function () { ok(true); } }] });
    });
  }
  /** v19 : « N photos ne sont pas encore chargées et manqueront » / « 1 photo n’est pas encore chargée et manquera », puis « à la fiche. » ou « au rapport. ». */
  var textePhotos = function (n, ou) { return n + (n > 1 ? ' photos ne sont pas encore chargées et manqueront' : ' photo n’est pas encore chargée et manquera') + ' ' + ou + '.'; };

  /* ---------- Le projet : en-tête, barre projet, panneaux, puis la liste ou une fiche ---------- */
  function vueProjet(zone, params, ctx) {
    var code = params[0] || '', projet = params[1] || '', cleP = code + '/' + projet, idFiche = params[2] || '';
    var p = trouverProjet(cleP), ecr = ctx.peut('ecriture');
    if (!p) {
      if (lireLocal(DERNIER) === cleP) ecrireLocal(DERNIER, '');
      ctx.fil([['Interventions', 'interventions']]); ctx.contexte(null);
      zone.innerHTML = ui.vide('Projet introuvable sur cet appareil (archivé, ou affaire close).', '<a class="btn" href="#interventions">Choisir un projet</a>');
      return;
    }
    ecrireLocal(DERNIER, cleP);
    // ouvert depuis un autre module (« 📋 Faire en intervention » du Suivi, ↗ Ouvrir du Cockpit) : v19 ouvrirDepuisSynthese_
    if (CU.ouvertureAnnoncee(cleP)) ui.toast('Projet ' + p.nom + ' ouvert', 'info');
    ctx.fil([['Interventions', 'interventions'], [code + ' · ' + p.nom]]);
    ctx.contexte({ titre: 'Interventions', libelle: code + ' · ' + p.nom, hash: 'intervention/' + cleP });

    zone.innerHTML = '<div class="vue-interv">' +
      '<div class="int-entete"><h1 class="int-titre">Suivi d\'intervention<span class="int-compte" id="int-compte"></span>' +
      '<a class="int-aide" href="#aide/interventions" title="Aide" aria-label="Aide : Interventions">?</a></h1>' +
      '<div class="int-actions">' +
      (ecr ? '<button class="btn petit" type="button" id="int-deposer" title="Déposer le rapport complet (liste filtrée) dans Interventions/Rapports du projet (Drive)" aria-label="Déposer le rapport complet dans le Drive du projet">📤</button>' : '') +
      '<button class="btn petit" type="button" id="int-menu" title="Export / sauvegarde" aria-label="Export / sauvegarde" aria-expanded="false" aria-controls="int-panneau-menu">☰</button>' +
      (ecr ? '<button class="btn petit prim" type="button" id="int-nouvelle">+ Intervention</button>' : '') +
      '<button class="btn petit" type="button" id="int-plus" aria-haspopup="true" aria-expanded="false" aria-controls="int-plus-menu" aria-label="Autres actions" title="Autres actions : temps passé">⋯</button>' +
      '<div class="int-plus-menu" id="int-plus-menu" hidden><button class="btn petit" type="button" id="int-stats" aria-label="Temps passé" title="Temps passé" aria-expanded="false" aria-controls="int-panneau-stats">📊 Temps passé</button></div>' +
      '</div></div><section class="tete-interv">' +
      '<div class="int-barre-projet"><label class="selecteur-chantier"><span class="sr">Projet</span><select id="int-projet"></select></label>' +
      (ecr ? '<button class="btn petit" type="button" id="int-nouveau-projet">+ Projet</button>' +
        '<button class="btn petit danger" type="button" id="int-archiver" title="Archiver le projet actif (non destructif : ses documents restent dans le dossier de l’affaire)">🗑 Archiver le projet</button>' : '') + '</div>' +
      '<div class="int-bandeau-act" id="int-demande" role="region" aria-label="Demande du Suivi Chantier" hidden></div>' +
      '<div class="bandeau-seul" id="int-seul" role="status" hidden></div>' +
      // v19 panelStats : deux tableaux de la liste filtrée
      '<section class="carte int-panneau" id="int-panneau-stats" hidden><div class="corps">' +
      '<h3>Temps passé par site</h3><table class="int-tableau"><thead><tr><th>Site</th><th>Interv.</th><th>Durée</th></tr></thead><tbody id="int-stats-site"></tbody></table>' +
      '<hr><h3>Par mois</h3><table class="int-tableau"><thead><tr><th>Mois</th><th>Interv.</th><th>Durée</th></tr></thead><tbody id="int-stats-mois"></tbody></table>' +
      '</div></section>' +
      '<section class="carte int-panneau" id="int-panneau-menu" hidden><div class="corps">' +
      '<h3>Export<a class="int-aide" href="#aide/interventions/interv-exports" title="Aide" aria-label="Aide : exports">?</a></h3><div class="rang int-rangee">' +
      '<button class="btn petit" type="button" id="int-rapport">🖼 Rapport complet (photos)</button>' +
      '<button class="btn petit" type="button" id="int-md">📄 Markdown (texte seul)</button>' +
      '<button class="btn petit" type="button" id="int-rex">💡 Fiches REX seules</button>' +
      '<button class="btn petit" type="button" id="int-csv">📊 CSV (temps passé)</button></div>' +
      '<p class="int-note">Les exports tiennent compte des filtres actifs — filtre par site ou par période, puis exporte. Le <b>rapport complet</b> est un fichier HTML autoportant : photos incluses, s\'ouvre partout et s\'imprime en PDF (Ctrl+P). Le <b>Markdown</b> reste léger, sans photos, pour un copier-coller dans un CR.</p>' +
      '<hr><h3>Sauvegarde</h3><div class="rang int-rangee">' +
      '<button class="btn petit" type="button" id="int-sauver">⬇ Télécharger (.json)</button>' +
      (ecr ? '<button class="btn petit" type="button" id="int-restaurer">⬆ Restaurer un .json</button><input type="file" id="int-fichier" accept=".json,application/json" hidden>' : '') + '</div>' +
      '<p class="int-note">La restauration ajoute les fiches absentes <b>dans le projet ouvert</b>, après confirmation, quelle que soit leur étiquette « Projet / ligne » ; une fiche déjà présente (ici ou dans un autre projet) n\'est pas recopiée, mais les photos que la sauvegarde contient pour elle sont reprises (dossier du projet de la fiche). Aucun écrasement.</p>' +
      '</div></section></section>' +
      (idFiche ? '<div class="int-ecran-fiche" id="int-ecran"><div class="chargement" role="status">Chargement…</div></div>' :
      '<div class="int-ecran-liste" id="int-ecran">' +
      '<div class="int-filtres">' +
      '<input type="search" id="int-q" placeholder="Rechercher (titre, site, texte…)" aria-label="Rechercher (titre, site, texte…)">' +
      '<select id="int-site" aria-label="Site"></select>' +
      '<select id="int-statut" aria-label="Statut"><option value="">Tous statuts</option>' + R.STATUTS.map(function (s) { return '<option value="' + s + '">' + esc(R.LIBELLES[s]) + '</option>'; }).join('') + '</select>' +
      '<select id="int-periode" aria-label="Période"><option value="">Toute période</option><option value="30">30 derniers jours</option><option value="90">3 derniers mois</option><option value="365">12 derniers mois</option></select>' +
      '</div><div class="int-chiffres" id="int-chiffres"></div><div class="int-liste" id="int-liste"></div></div>') + '</div>';

    // la zone sert aussi aux vues suivantes : les écouteurs vont sur les éléments de CETTE vue
    var racine = zone.querySelector('.vue-interv'), ecran = zone.querySelector('#int-ecran'), $ = function (s) { return racine.querySelector(s); };
    var doc = M.document('interventions', code, projet), lu = !!doc, erreurLecture = '';
    var signature = '', sigProjets = '';
    var vivante = function () { return ecran.isConnected; };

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
      if (!vivante()) { document.removeEventListener('ap2:affaire', changer); return; }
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
      if (!vivante()) { document.removeEventListener('keydown', echap); document.removeEventListener('click', horsMenu); document.removeEventListener('focusin', horsMenu); return; }
      // v19 : tout clic hors de ⋯ ferme, y compris sur une action du menu ; le focus, lui, peut parcourir le menu
      if (menuPlus.hidden || bPlus.contains(e.target) || (e.type === 'focusin' && menuPlus.contains(e.target))) return;
      fermerPlus(false);
    }
    function echap(e) {
      if (!vivante()) return horsMenu(e);
      if (e.key === 'Escape' && !menuPlus.hidden) { e.preventDefault(); e.stopPropagation(); fermerPlus(true); }
    }
    document.addEventListener('keydown', echap);
    document.addEventListener('click', horsMenu);
    document.addEventListener('focusin', horsMenu);

    /* ---- Panneaux exclusifs (v19 bascule : ouvrir l'un ferme l'autre, recliquer referme) : 📊 Temps passé et ☰ ---- */
    var bMenu = $('#int-menu'), panneauMenu = $('#int-panneau-menu'), bStats = $('#int-stats'), panneauStats = $('#int-panneau-stats');
    function bascule(panneau, bouton) {
      var ouvrir = panneau.hidden;
      fermerPanneaux();
      if (!ouvrir) return;
      panneau.hidden = false; bouton.setAttribute('aria-expanded', 'true');
      PANNEAU = panneau === panneauStats ? 'stats' : 'menu';
      if (panneau === panneauStats) peindreStats();
    }
    function fermerPanneaux() {
      [[panneauMenu, bMenu], [panneauStats, bStats]].forEach(function (q) { q[0].hidden = true; q[1].setAttribute('aria-expanded', 'false'); });
      PANNEAU = '';
    }
    bMenu.addEventListener('click', function () { bascule(panneauMenu, bMenu); });
    bStats.addEventListener('click', function () { bascule(panneauStats, bStats); });
    if (PANNEAU === 'menu') bascule(panneauMenu, bMenu);
    else if (PANNEAU === 'stats') bascule(panneauStats, bStats);
    /**
     * 📊 Temps passé (v19 renderStats) : par site (durée décroissante) et par mois (du plus récent), sur la liste filtrée.
     * Recalculé à chaque filtre et à chaque changement du document tant qu'il est ouvert (v19 : seulement à l'ouverture, E3).
     */
    function peindreStats() {
      if (panneauStats.hidden) return;
      var l = lu ? R.filtrer(fiches(), FILTRES, M.aujourdhui()) : [];
      var lignes = function (t) {
        return t.map(function (x) { return '<tr><td>' + esc(x.cle) + '</td><td>' + x.n + '</td><td>' + esc(R.fmtDuree(x.minutes)) + '</td></tr>'; }).join('') ||
          '<tr><td colspan="3" class="attenue">' + (lu ? 'Aucune donnée.' : 'Interventions non lues.') + '</td></tr>';
      };
      $('#int-stats-site').innerHTML = lignes(R.tempsParSite(l));
      $('#int-stats-mois').innerHTML = lignes(R.tempsParMois(l));
    }

    var bProjet = $('#int-nouveau-projet');
    if (bProjet) bProjet.addEventListener('click', function () { nouveauProjet(ctx); });

    function fiches() { return (doc && doc.fiches) || []; }
    function peindreEntete() {
      var n = fiches().length, c = $('#int-compte');
      c.textContent = n ? '· ' + n : '';
      if (n) c.title = n + ' fiche' + (n > 1 ? 's' : '') + ' dans ce projet, sans filtre'; else c.removeAttribute('title');
    }

    /* ---- Ouvrir une fiche, revenir à la liste (Retour du navigateur et d'Android compris) ---- */
    var hashListe = 'intervention/' + cleP;
    /** La fiche est une page à part (#…/<id>) : marquée comme ouverte depuis la liste, « ← Retour à la liste » y revient par l'historique. */
    function ouvrirFiche(id, remplacer) {
      var h = hashListe + '/' + id;
      // remplacer (copie, nouvelle fiche depuis une fiche) : la marque n'est gardée que si la fiche remplacée venait de la liste
      var marque = !remplacer || (history.state && history.state.ap2Liste === cleP) ? { ap2Liste: cleP } : null;
      try { history[remplacer ? 'replaceState' : 'pushState'](marque, '', '#' + h); } catch (e) { /* historique refusé : simple changement d'adresse */ }
      ctx.aller(h);
    }
    function retourListe() {
      if (history.state && history.state.ap2Liste === cleP) history.back(); else ctx.remplacer(hashListe);
    }

    /* ---- + Intervention (v19 btnNew : datée du jour, « En cours », n° suivant, toast, la fiche s'ouvre) ---- */
    var bNouvelle = $('#int-nouvelle');
    if (bNouvelle) bNouvelle.addEventListener('click', function () {
      if (!lu) { ui.toast('Interventions non lues : réessaie quand elles seront chargées.', 'nok'); return; }
      bNouvelle.disabled = true;
      creerFiche(code, projet, function (j, n, cree) { return { operation: 'creerFiche', date: j, statut: 'en-cours', numero: n, creeLe: cree }; }, 'Intervention créée').then(function (f) {
        bNouvelle.disabled = false;
        if (f && vivante()) ouvrirFiche(f.id, !!idFiche);
      }, function (e) { bNouvelle.disabled = false; ui.toast(e.message, 'nok'); });
    });

    /* ---- 🗑 Archiver le projet (choix 2 : l'archivage de projet commun, Affaires E4 ; archiver, c'est archiver partout) ---- */
    var bArchiver = $('#int-archiver');
    if (bArchiver) bArchiver.addEventListener('click', function () {
      if (!AP2.affaires) { ui.toast('Chargement en cours : réessaie dans un instant.', 'info'); return; }
      AP2.affaires.archiverProjet(code, projet, function () { ctx.aller('interventions'); }, { outil: 'interventions', n: fiches().length });
    });

    /* ======================= Documents (T5) : dépôt 📤 et rapport complet 🖼 (liste filtrée) ======================= */
    var D = AP2.interventionsDocs;
    /** Projet dans les noms de fichiers, tel que le serveur le lit dans l'affaire (lot puis nom) : jamais l'étiquette « Projet / ligne ». */
    function nomProjet() {
      var a = M.affaire(code), q = a && (a.projets || []).filter(function (x) { return x.id === projet; })[0];
      return q ? (q.lot ? q.lot + ' ' : '') + q.nom : p.nom;
    }
    /**
     * Dépôt dans Affaires/<code>/Interventions/Rapports/ par la file des dépôts (v19 interventionsDeposer_) : la clé est
     * la série d'une fiche (une réimpression remplace celle en attente), sinon le nom du rapport.
     */
    function deposer(genre, numero, html) {
      var j = M.aujourdhui(), n = R.nomDepot(genre, nomProjet(), numero, j);
      return AP2.depots.deposer({ cle: 'interventions|' + cleP + '|' + (n.serie || n.nom), domaine: 'interventions', code: code, projet: projet,
        genre: genre, numero: numero, jour: j, html: html, nom: n.nom, ou: 'Interventions/Rapports' });
    }
    /**
     * Rapport complet de la liste filtrée (v19 crDocumentHtml, accepterRapportIncomplet_) → le document, ou '' : liste
     * vide (toast « rien »), ou photos pas encore chargées et « Continuer quand même ? » refusé.
     */
    function rapportComplet(rien) {
      if (!lu) { ui.toast('Interventions non lues : réessaie quand elles seront chargées.', 'nok'); return Promise.resolve(''); }
      var l = R.filtrer(fiches(), FILTRES, M.aujourdhui());
      if (!l.length) { ui.toast(rien, 'info'); return Promise.resolve(''); }
      return D.images(code, projet, l).then(function (r) {
        var html = function () { return D.rapport(l, { site: FILTRES.site, filtres: R.texteFiltres(FILTRES), images: r.images, aujourdhui: M.aujourdhui() }); };
        if (!r.manquantes) return html();
        return question('Photos manquantes', textePhotos(r.manquantes, 'au rapport') + '\n\nContinuer quand même ?').then(function (oui) { return oui ? html() : ''; });
      });
    }
    /** Un geste de document à la fois par bouton (les photos se chargent : un double clic ne fait qu'un document). */
    function unSeul(bouton, fn) {
      if (!bouton) return;
      bouton.addEventListener('click', function () {
        if (bouton.dataset.occupe) return;
        bouton.dataset.occupe = '1';
        var libre = function () { delete bouton.dataset.occupe; };
        fn().then(libre, function (e) { libre(); ui.toast(e.message, 'nok'); });
      });
    }
    // 📤 (v19 btnArchiveCR) : aucune fenêtre ; « Rien à déposer » si la liste filtrée est vide
    unSeul($('#int-deposer'), function () {
      return rapportComplet('Rien à déposer').then(function (html) { if (html) deposer('rapport', '', html); });
    });
    // ☰ › 🖼 Rapport complet (photos) (v19 exportHtml) : fichier .html autoportant, photos incluses
    unSeul($('#int-rapport'), function () {
      return rapportComplet('Rien à exporter').then(function (html) {
        if (!html) return;
        ui.telecharger(R.nomExport('interventions', FILTRES.site, M.aujourdhui(), 'html'), html, 'text/html;charset=utf-8');
        ui.toast('Rapport complet exporté', 'ok');
      });
    });

    /* ======================= Exports texte, sauvegarde et restauration (T7) ======================= */
    /** La liste filtrée, ou null (document pas encore lu : on le dit). */
    function filtree() {
      if (!lu) { ui.toast('Interventions non lues : réessaie quand elles seront chargées.', 'nok'); return null; }
      return R.filtrer(fiches(), FILTRES, M.aujourdhui());
    }
    var surClic = function (b, fn) { if (b) b.addEventListener('click', fn); };
    // ☰ › 📄 Markdown (texte seul) (v19 exportMarkdown) : « Rien à exporter » si la liste filtrée est vide
    surClic($('#int-md'), function () {
      var l = filtree(), j = M.aujourdhui(); if (!l) return;
      if (!l.length) { ui.toast('Rien à exporter', 'info'); return; }
      ui.telecharger(R.nomExport('interventions', FILTRES.site, j, 'md'), D.markdown(l, { site: FILTRES.site, filtres: R.texteFiltres(FILTRES), aujourdhui: j }), 'text/markdown;charset=utf-8');
      ui.toast('Rapport exporté', 'ok');
    });
    // ☰ › 💡 Fiches REX seules (v19 exportRex) : les fiches filtrées dont le REX est rempli
    surClic($('#int-rex'), function () {
      var l = filtree(), j = M.aujourdhui(); if (!l) return;
      var r = D.rex(l, { aujourdhui: j });
      if (!r.n) { ui.toast('Aucun REX renseigné', 'info'); return; }
      ui.telecharger(R.nomExport('rex', FILTRES.site, j, 'md'), r.texte, 'text/markdown;charset=utf-8');
      ui.toast(r.n + ' fiche(s) REX exportée(s)', 'ok');
    });
    // ☰ › 📊 CSV (temps passé) (v19 exportCsv)
    surClic($('#int-csv'), function () {
      var l = filtree(), j = M.aujourdhui(); if (!l) return;
      if (!l.length) { ui.toast('Rien à exporter', 'info'); return; }
      ui.telecharger(R.nomExport('temps-interventions', FILTRES.site, j, 'csv'), D.csv(l), 'text/csv;charset=utf-8');
      ui.toast('CSV exporté', 'ok');
    });
    var S = AP2.interventionsSauvegarde;
    // ☰ › ⬇ Télécharger (.json) (v19 exporterSauvegarde_) : tous les projets, sans filtre, photos comprises ; ce qui n'a pas
    // pu être lu est dit (« INCOMPLÈTE »). Aussi en lecture (un téléchargement n'écrit rien).
    unSeul($('#int-sauver'), function () {
      ui.toast('Préparation de la sauvegarde…', 'info');
      return S.sauvegarder(M.aujourdhui(), lu ? cleP : '').then(function (r) {
        ui.telecharger(r.nom, r.texte, 'application/json');
        if (r.bilan.complet) { ui.toast('Sauvegarde téléchargée' + (r.photos ? ' (' + r.photos + ' photo' + (r.photos > 1 ? 's' : '') + ')' : ''), 'ok'); return; }
        ui.toast('⚠ Sauvegarde INCOMPLÈTE téléchargée', 'nok');
        alerte('Sauvegarde incomplète', '⚠ Le fichier est téléchargé, mais il est INCOMPLET : ' + r.bilan.texte + '.\n\nReviens en ligne puis recommence avant de t\'en servir comme sauvegarde.');
      });
    });
    // ☰ › ⬆ Restaurer un .json (v19 fusionnerPerProjet_) : écriture seulement
    var bRestaurer = $('#int-restaurer'), choixFichier = $('#int-fichier');
    if (bRestaurer) {
      bRestaurer.addEventListener('click', function () { if (!bRestaurer.dataset.occupe) choixFichier.click(); });
      choixFichier.addEventListener('change', function () {
        var f = choixFichier.files && choixFichier.files[0];
        choixFichier.value = '';
        if (!f) return;
        bRestaurer.dataset.occupe = '1';
        restaurer(f).then(function () { delete bRestaurer.dataset.occupe; });
      });
    }
    /** Lecture ou restauration interrompue (v19 : toast et alerte, l'erreur brute dite). */
    function interrompue(e) {
      ui.toast('Erreur de lecture du fichier', 'nok');
      alerte('Restauration interrompue', 'Restauration interrompue : ' + (e && e.message ? e.message : String(e)) + '\n\nFichier illisible, ou projet impossible à lire. Rien n\'a été écrit si la question « … vont être restaurées » n\'a pas été acceptée.');
    }
    function lireFichier(f) {
      return new Promise(function (ok, ko) {
        var rd = new FileReader();
        rd.onload = function () { ok(String(rd.result || '')); };
        rd.onerror = function () { ko(rd.error || new Error('lecture impossible')); };
        rd.readAsText(f);
      });
    }
    /**
     * Restauration (v19 fusionnerPerProjet_) : le fichier lu et vérifié (format v2), les autres projets lus pour
     * reconnaître une fiche déjà rangée ailleurs, la question v19, puis : images gardées sur l'appareil d'abord (refusées :
     * rien n'est écrit), fiches ajoutées au projet ouvert (restaurerFiches), puis chaque photo envoyée au projet de sa fiche.
     */
    function restaurer(f) {
      return lireFichier(f).then(function (texte) {
        var o;
        try { o = JSON.parse(texte); } catch (e) { interrompue(e); return; }
        var l = S.lire(o), nomCible = S.nomDe(code, projet);
        if (l.refus === 'invalide') { ui.toast('Fichier invalide', 'nok'); return; }
        if (l.refus) { ui.toast('Import refusé', 'nok'); alerte('Import refusé', l.message); return; }
        if (!lu) { ui.toast('Restauration annulée : aucun projet valide ouvert', 'nok'); return; }
        if (!l.fiches.length) return rien('Rien à restaurer dans « ' + nomCible + ' » : la sauvegarde ne contient aucune fiche.\n\nRien n\'a changé.');
        ui.toast('Restauration : lecture des projets…', 'info');
        return S.autresProjets(cleP).then(function (a) {
          var an = S.analyser(l.fiches, { cle: cleP, nom: nomCible, doc: M.document('interventions', code, projet) || doc }, a.autres);
          var reprises = an.photos.filter(function (q) { return q.deja; }).length;
          if (!an.nouvelles.length && !reprises) return rien(S.texteRien(nomCible, an.vus, an.dejaIci, an.dejaAilleurs, a.nonLus));
          // fiche refusée par les règles (champ trop long, statut inconnu…) : dit AVANT la question, rien n'est gardé ni écrit
          var cause = essaiRestauration(an.nouvelles);
          if (cause) { ui.toast('Fichier invalide', 'nok'); return alerte('Fichier invalide', 'Fichier invalide : ' + cause + '\n\nRien n\'a été écrit.'); }
          return question('Restaurer une sauvegarde', S.texteRestauration(an.nouvelles.length, nomCible, an.dejaIci, an.dejaAilleurs, a.nonLus, an.photosDeja)).then(function (oui) {
            if (!oui) { ui.toast('Restauration annulée : rien n\'a changé', 'info'); return; }
            return ecrireRestauration(an, reprises, nomCible);
          });
        });
      }).catch(interrompue);
    }
    /**
     * Fiches à restaurer, en lots de R.MAX.restauration (taille d'un appel au serveur) : une op restaurerFiches par lot.
     * La v19 n'avait pas de limite : une grosse sauvegarde passe en une seule question et un seul bilan.
     */
    function lotsRestauration(l) {
      var lots = [];
      for (var i = 0; i < l.length; i += R.MAX.restauration) lots.push(l.slice(i, i + R.MAX.restauration));
      return lots;
    }
    /**
     * restaurerFiches appliquée à blanc (chaque lot) sur une copie du projet ouvert (les règles du serveur) → '' si elle
     * passe, sinon la cause du refus (« Fiche INT-… : « objet » dépasse 200 caractères… »). La v19 ne vérifiait rien.
     */
    function essaiRestauration(l) {
      var d = JSON.parse(JSON.stringify(M.document('interventions', code, projet) || doc || R.vide(code, projet)));
      try {
        lotsRestauration(l).forEach(function (lot, i) {
          R.appliquer(d, { operation: 'restaurerFiches', fiches: lot }, { op: 'op-essai-' + i, par: (ctx.moi && ctx.moi.email) || '', le: new Date().toISOString() });
        });
        return '';
      } catch (e) { if (e && e.saisie) return e.message; throw e; }
    }
    /**
     * Rien à restaurer (v19 fusionnerPerProjet_ rend 0 après l'alerte) : une fois la fenêtre fermée, le gestionnaire v19
     * continue comme après un import : toast « 0 intervention(s) importée(s) » et le menu ☰ se referme.
     */
    function rien(texte) {
      return alerte('Rien à restaurer', texte).then(function () {
        fermerPanneaux();
        var d = M.document('interventions', code, projet);
        ui.toast('0 intervention(s) importée(s)' + (d && Object.keys(R.numerosEnDouble(d.fiches)).length ? ' — ⚠ n° en double : voir les fiches marquées' : ''), 'info');
      });
    }
    function ecrireRestauration(an, reprises, nomCible) {
      var gardees = [], ARRET = {};
      // 1. toutes les images d'abord, sur l'appareil (v19 apGarderPhotosLot_ : refusées → « Import annulé », rien d'écrit)
      return an.photos.reduce(function (suite, q) {
        return suite.then(function () {
          var op = M.nouvelOp(), k = q.cle.split('/');
          return AP2.photos.garder(M.idPhoto(op), k[0], k[1], q.donnees, false, { domaine: 'interventions', element: q.fiche, legende: q.legende, origine: q.id }).then(function () { gardees.push({ q: q, op: op }); });
        });
      }, Promise.resolve()).then(null, function () {
        oublierPhotos(gardees);
        ui.toast('Import annulé : photos non enregistrées', 'nok');
        throw ARRET;
      }).then(function () {
        // 2. les fiches absentes, dans le projet ouvert. En ligne, le projet est relu juste avant : un autre appareil a pu
        // restaurer les mêmes fiches depuis la question (elles ne comptent plus comme importées ; leurs photos, si la
        // fiche ne les a pas déjà, partent comme celles d'une fiche déjà présente). La règle ne refuse pas une
        // restauration devenue sans effet (envoi différé, ou course dans l'intervalle) : les photos partent quand même.
        if (!an.nouvelles.length) return null;
        var relu = M.etat().enLigne ? M.lireDocument('interventions', code, projet, true).then(null, function () { return null; }) : Promise.resolve(null);
        return relu.then(function (d) {
          var la = {};
          ((d && d.fiches) || []).forEach(function (f) { la[f.id] = f; });
          an.nouvelles = an.nouvelles.filter(function (f) { return !la[f.id]; });
          gardees = gardees.filter(function (g) {
            var f = g.q.cle === cleP && la[g.q.fiche];
            if (!f || g.q.deja) return true;
            if (R.photoPresente(f, g.q.id)) { AP2.photos.oublier(M.idPhoto(g.op)); return false; }   // déjà reprise par l'autre appareil
            g.q.deja = true; reprises++;
            return true;
          });
          if (!an.nouvelles.length) return null;
          return lotsRestauration(an.nouvelles).reduce(function (suite, lot) {
            return suite.then(function () { return M.appliquer('interventions', code, projet, { operation: 'restaurerFiches', fiches: lot }); });
          }, Promise.resolve());
        }).then(null, function (e) { oublierPhotos(gardees); throw e; });
      }).then(function () {
        // 3. chaque photo, dans le projet de sa fiche, l'une après l'autre (une refusée n'arrête pas les autres)
        var refus = [];
        return gardees.reduce(function (suite, g) {
          return suite.then(function () {
            var k = g.q.cle.split('/');
            return M.photo('interventions', k[0], k[1], g.q.fiche, g.q.donnees, g.q.legende, { op: g.op, gardee: true, origine: g.q.id }).then(null, function (e) { refus.push(e.message); });
          });
        }, Promise.resolve()).then(function () { return refus; });
      }).then(function (refus) {
        bilanRestauration(an, reprises, nomCible, refus);
      }, function (e) { if (e !== ARRET) interrompue(e); });
    }
    function oublierPhotos(gardees) { gardees.forEach(function (g) { AP2.photos.oublier(M.idPhoto(g.op)); }); }
    /** Ce que la restauration a fait (v19 : importée(s), envoi en attente, import incomplet). */
    function bilanRestauration(an, reprises, nomCible, refus) {
      var n = an.nouvelles.length, cles = {};
      an.photos.forEach(function (q) { cles[q.cle] = true; });
      if (n) cles[cleP] = true;
      var noms = function (l) { return l.map(function (c) { var k = c.split('/'); return S.nomDe(k[0], k[1]); }).join(', '); };
      var enAttente = Object.keys(cles).filter(function (c) { return M.file().some(function (o) { return o.cle === 'interventions:' + c; }); });
      fermerPanneaux();   // v19 : le menu se referme
      if (M.etat().stockagePlein) {
        ui.toast('⚠ Import incomplet', 'nok');
        alerte('Import incomplet', '⚠ Import INCOMPLET : non enregistré sur cet appareil (stockage plein) pour : ' + noms(Object.keys(cles)) + '.\n\nLibère de la place (exporte une sauvegarde, archive un projet) puis recommence : l\'import ne double rien.');
      } else if (refus.length) {
        ui.toast('⚠ Import incomplet', 'nok');
        alerte('Import incomplet', '⚠ Import INCOMPLET : ' + refus.length + ' photo' + (refus.length > 1 ? 's' : '') + ' refusée' + (refus.length > 1 ? 's' : '') + ' (' + refus[0] + ').\n\nElles restent sur cet appareil (fenêtre Synchronisation : Réessayer ou Abandonner) ; recommencer la restauration ne double rien.');
      } else if (enAttente.length) {
        ui.toast(n + ' intervention(s) importée(s) — envoi en attente', 'info');
        alerte('Envoi en attente', 'Importé sur cet appareil, mais pas encore envoyé au serveur pour : ' + noms(enAttente) + '.\n\nL\'envoi repartira seul au retour du réseau ; ne vide pas les données du navigateur d\'ici là.');
      } else {
        var d = M.document('interventions', code, projet);
        ui.toast(n + ' intervention(s) importée(s)' + (reprises ? ' — ' + reprises + ' photo(s) de fiches déjà présentes reprise(s)' : '') +
          (d && Object.keys(R.numerosEnDouble(d.fiches)).length ? ' — ⚠ n° en double : voir les fiches marquées' : ''), 'ok');
      }
    }

    /* ======================= « 📋 Faire en intervention » : bandeau « Demande du Suivi Chantier » (T6, v19 IV:802-888) =======================
       Visible en liste comme dans une fiche, seulement sur le projet de la demande (recalculé à chaque repeinture), avec le
       droit d'écriture. Rien n'est écrit avant un des trois choix ; chacun efface la demande d'abord (un double clic
       n'écrit qu'une fiche). */
    var listeLiee = false;   // « Lier une fiche existante ▾ » déplié
    function demandeIci() { var q = CU.demandeIntervention(); return q && q.code + '/' + q.projet === cleP ? q : null; }
    function peindreDemande() {
      var b = $('#int-demande'), q = demandeIci();
      if (!q || !ecr || !lu) { b.hidden = true; b.innerHTML = ''; return; }
      var d = q.action.description, desc = d.length > 200 ? d.slice(0, 200) + '…' : d, libres = R.fichesLibres(fiches());
      // v19 : « … action « desc » — » ; le « — » final, qui ne précède rien, est retiré (E18)
      var h = '<div class="ba-t">Demande du Suivi Chantier : action « <b>' + esc(desc) + '</b> »</div>' +
        '<div class="ba-b"><button type="button" class="btn prim" data-ba="creer">Créer la fiche</button>' +
        '<button type="button" class="btn" data-ba="lier" aria-expanded="' + listeLiee + '">Lier une fiche existante ▾</button>' +
        '<button type="button" class="btn" data-ba="ignorer">Ignorer</button></div>' +
        (listeLiee ? '<div class="ba-liste">' + (libres.length ? libres.map(function (f) {
          return '<button type="button" class="btn" data-ba-lier="' + esc(f.id) + '">' + esc((f.numero || 'sans n°') + ' · ' + (R.fmtDate(f.date) || 'sans date') + (f.titre ? ' · ' + f.titre : '')) + '</button>';
        }).join('') : '<div>Aucune fiche libre dans ce projet (toutes servent déjà une action).</div>') + '</div>' : '');
      b.hidden = false;
      if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; }
    }
    function oublier(q) { CU.oublierDemande(q.jeton); listeLiee = false; peindreDemande(); }
    /** Règle « toutes terminées → À valider » après un geste sur une fiche (v19 signalerLien_ : le Suivi relit et l'applique). */
    function verifier() { return CU.verifierInterventions(ctx, code, projet); }
    $('#int-demande').addEventListener('click', function (e) {
      var t = e.target.closest('button'), q = demandeIci();
      if (!t || !q) return;
      var action = { id: q.action.id, description: q.action.description };
      if (t.hasAttribute('data-ba-lier')) {
        // v19 lierDepuisAction_ : seulement une fiche encore libre ; la vue est repeinte, la fiche n'est pas ouverte
        var f = R.trouverFiche(doc, t.getAttribute('data-ba-lier'));
        if (!f || R.lien(f)) return;
        oublier(q);
        ecrire(code, projet, { operation: 'lierAction', id: f.id, action: action }, 'Fiche liée à l’action du Suivi Chantier').then(function () { verifier(); }, function (err) { ui.toast(err.message, 'nok'); });
        return;
      }
      var quoi = t.getAttribute('data-ba');
      if (quoi === 'lier') { listeLiee = !listeLiee; peindreDemande(); return; }
      if (quoi === 'ignorer') { oublier(q); return; }
      if (quoi !== 'creer') return;
      // v19 creerDepuisAction_ : objet = 120 premiers caractères, objectif = la description, En cours, site s'il est unique
      // parmi les fiches du projet, « Projet / ligne » = le projet, lien vers l'action ; la fiche s'ouvre
      var site = R.siteUnique(fiches());
      oublier(q);
      creerFiche(code, projet, function (j, n, cree) {
        return { operation: 'creerFiche', date: j, numero: n, creeLe: cree, titre: action.description.slice(0, 120), objectif: action.description, statut: 'en-cours',
          site: site, projetLigne: String(p.nom || '').slice(0, R.MAX.court), actionSuivi: action };
      }, 'Fiche créée pour l’action du Suivi Chantier').then(function (f) {
        verifier();
        if (f && vivante()) ouvrirFiche(f.id, !!idFiche);
      }, function (err) { ui.toast(err.message, 'nok'); });
    });

    var peindreEcran = idFiche ? ecranFiche() : ecranListe();
    var peindreDoc = function () { peindreEcran(); peindreDemande(); peindreStats(); };

    /* ======================= Écran Liste ======================= */
    function ecranListe() {
      /* Filtres (v19 : la recherche filtre à chaque frappe ; le site est une égalité stricte) */
      $('#int-q').value = FILTRES.q; $('#int-statut').value = FILTRES.statut; $('#int-periode').value = FILTRES.periode;
      $('#int-q').addEventListener('input', function (e) { FILTRES.q = e.target.value; peindreListe(); peindreStats(); });
      $('#int-site').addEventListener('change', function (e) { FILTRES.site = e.target.value; peindreListe(); peindreStats(); });
      $('#int-statut').addEventListener('change', function (e) { FILTRES.statut = e.target.value; peindreListe(); peindreStats(); });
      $('#int-periode').addEventListener('change', function (e) { FILTRES.periode = e.target.value; peindreListe(); peindreStats(); });
      /* Toucher une carte ouvre la fiche, en haut de page (v19 ouvrir) */
      var liste = $('#int-liste');
      liste.addEventListener('click', function (e) { var c = e.target.closest('.int-carte'); if (c) ouvrirFiche(c.dataset.id); });
      liste.addEventListener('keydown', function (e) {
        var c = e.target.closest('.int-carte');
        if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ouvrirFiche(c.dataset.id); }
      });

      function peindreSites() {
        var sel = $('#int-site');
        if (document.activeElement === sel) return;   // liste ouverte : on ne la referme pas sous le doigt
        var l = R.sites(fiches());
        // un site filtré absent de ce projet reste affiché (sinon « Tous les sites » à l'écran et une liste vide)
        if (FILTRES.site && l.indexOf(FILTRES.site) < 0) l.push(FILTRES.site);
        sel.innerHTML = '<option value="">Tous les sites</option>' + l.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('');
        sel.value = FILTRES.site;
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
        return '<div class="int-carte s-' + esc(f.statut) + '" data-id="' + esc(f.id) + '" role="button" tabindex="0">' +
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
      return function () { peindreEntete(); peindreSites(); peindreListe(); };
    }

    /* ======================= Écran Fiche (v19 renderDetail, I:1270-1324) ======================= */
    function ecranFiche() {
      var modele = null;      // la fiche telle qu'affichée, tenue à jour à chaque frappe
      var vus = {};           // champ → valeur vue avant la frappe (fusion par champ : « avant » de l'op)
      var attendue = false;   // repeinture attendue à la sortie du champ (relecture venue d'ailleurs pendant une saisie)
      var enGeste = false;    // un geste (statut, renuméroter, délier…) repeint lui-même la fiche
      var entree = null;      // { k, v } : champ où l'on est entré et sa valeur enregistrée à l'entrée
      var signale = {};       // champ → refus déjà annoncé (un seul toast par champ, jusqu'à la sortie)
      var legendes = {};      // photo → { v : légende quittée, n : envois en vol } : écrite en direct, pas encore dans le document

      var dis = ecr ? '' : ' disabled';
      var champ = function (f, k, libelle, attrs, classe) {
        return '<div class="int-fld' + (classe ? ' ' + classe : '') + '"><label for="int-f-' + k + '">' + libelle + '</label><input id="int-f-' + k + '" data-f="' + k + '" value="' + esc(f[k] === null || f[k] === undefined ? '' : f[k]) + '"' + (attrs || '') + dis + '></div>';
      };
      var bloc = function (f, k, titre, aide, indice, classe) {
        return '<div class="int-sect' + (classe ? ' ' + classe : '') + '"><label class="int-sect-t" for="int-f-' + k + '">' + titre + ' <small>' + aide + '</small></label>' +
          '<textarea id="int-f-' + k + '" data-f="' + k + '" maxlength="' + R.MAX.rubrique + '" placeholder="' + esc(indice) + '"' + dis + '>' + esc(f[k] || '') + '</textarea></div>';
      };
      var options = function (liste, libelles, choisi) { return liste.map(function (k) { return '<option value="' + esc(k) + '"' + (k === (choisi || '') ? ' selected' : '') + '>' + esc(libelles[k]) + '</option>'; }).join(''); };

      /** Avis du n° en double (v19 avisNumeroHtml_, C15) ; « Renuméroter » masqué en lecture. */
      function avisNumero(f) {
        var info = R.doublonDe(f, R.numerosEnDouble(fiches()));
        if (!info) return '';
        var autres = info.fiches.filter(function (x) { return x.id !== f.id; }).map(function (x) { return esc(libelleFiche(x)); }).join(', ');
        var recente = info.recente.id === f.id;
        return '<div class="int-avis-dbl" role="alert">⚠ Le n° <b>' + esc(f.numero) + '</b> est aussi porté par ' + autres +
          ' — deux appareils l’ont attribué sans s’être échangé leurs fiches (ou il a été saisi à la main). ' +
          (recente ? 'Cette fiche est la <b>plus récente</b> : c’est elle qu’il faut renuméroter avant de l’imprimer.' : 'Cette fiche n’est pas la plus récente : garde plutôt son n°, et renumérote la plus récente.') +
          ' Rien ne change tant que tu ne le demandes pas.' +
          (ecr ? '<br><button type="button" class="btn petit" data-renum="' + esc(f.id) + '">Renuméroter celle-ci en ' + esc(R.numeroRenumerotation(doc, f, M.aujourdhui())) + '</button>' : '') + '</div>';
      }
      /** Lien vers l'action du Suivi (v19 lienActionHtml_) : texte actuel de l'action, sinon celui gardé et « (supprimée du Suivi) » (E16). */
      function lienAction(f) {
        var l = R.lien(f);
        if (!l) return '';
        var ch = M.document('chantier', code, projet), act = ch && (ch.actions || []).filter(function (a) { return a.id === l.id; })[0];
        var texte = act ? act.texte : l.description, absente = ch && !act;
        return '<div class="int-lien-act"><span>↳ Action du Suivi Chantier : « ' + esc(texte) + ' »' + (absente ? ' (supprimée du Suivi)' : '') + '</span>' +
          (ecr ? '<button type="button" class="btn petit" data-delier>✂ Délier</button>' : '') + '</div>';
      }
      function texteLien(f) {
        var l = R.lien(f), ch = M.document('chantier', code, projet), act = l && ch && (ch.actions || []).filter(function (a) { return a.id === l.id; })[0];
        return act ? act.texte : l ? l.description : '';
      }
      function html(f) {
        var nPh = (f.photos || []).length;
        return '<div class="int-fiche" data-id="' + esc(f.id) + '">' +
          '<a class="int-retour" href="#' + esc(hashListe) + '" id="int-retour">← Retour à la liste</a>' +
          '<div class="int-fiche-tete"><input class="int-fiche-titre" id="int-f-titre" data-f="titre" maxlength="' + R.MAX.titre + '" value="' + esc(f.titre) + '" placeholder="Objet de l\'intervention" aria-label="Objet de l\'intervention"' + dis + '>' +
          '<div class="int-fiche-gestes">' +
          (ecr ? '<button class="btn petit" type="button" id="int-photo" data-photo-prendre="camera" title="Prendre une photo">📷 Photo</button>' +
            '<button class="btn petit" type="button" id="int-galerie" data-photo-prendre="galerie" title="Choisir une photo du telephone">🖼️ Galerie</button>' : '') +
          '<button class="btn petit" type="button" id="int-imprimer" title="Imprimer (ou enregistrer en PDF) le rapport de CETTE intervention, pour le client">🖨 Imprimer</button>' +
          (ecr ? '<button class="btn petit" type="button" id="int-dupliquer">⎘ Dupliquer</button>' +
            '<button class="btn petit danger" type="button" id="int-supprimer">🗑 Supprimer</button>' : '') +
          '</div></div>' +
          '<div class="int-meta">' +
          champ(f, 'date', 'Date', ' type="date"') +
          champ(f, 'site', 'Site / client', ' list="int-sites" maxlength="' + R.MAX.court + '" placeholder="Ex : nom du site"') +
          champ(f, 'projetLigne', 'Projet / ligne', ' maxlength="' + R.MAX.court + '" placeholder="Ex : Ligne 2"') +
          champ(f, 'duree', 'Durée (min)', ' type="number" min="0" max="' + R.MAX.duree + '" step="15" placeholder="120" inputmode="numeric"') +
          '<div class="int-fld"><label for="int-f-statut">Statut</label><select id="int-f-statut" data-f="statut"' + dis + '>' + options(R.STATUTS, R.LIBELLES, f.statut) + '</select></div>' +
          '</div>' +
          '<div id="int-avis-num">' + avisNumero(f) + '</div>' +
          lienAction(f) +
          '<div class="int-meta">' +
          champ(f, 'numero', 'N° d’intervention', ' maxlength="' + R.MAX.numero + '" placeholder="INT-AAAA-NNN"') +
          champ(f, 'intervenant', 'Intervenant', ' maxlength="' + R.MAX.court + '" placeholder="Nom (société)"') +
          champ(f, 'heureAppel', 'Heure d’appel', ' type="time"', 'heure') +
          champ(f, 'heureArrivee', 'Arrivée', ' type="time"', 'heure') +
          champ(f, 'heureFin', 'Fin', ' type="time"', 'heure') +
          champ(f, 'equipement', 'Équipement / référence', ' maxlength="' + R.MAX.equipement + '" placeholder="Ex : variateur M12, armoire A3"') +
          '</div>' +
          '<datalist id="int-sites">' + R.sites(fiches()).map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist>' +
          galerie(f, nPh) +
          bloc(f, 'etat', 'État observé', 'à l\'arrivée', 'Ce que tu as trouvé en arrivant : symptôme, message, comportement…') +
          bloc(f, 'objectif', 'Objectif', 'ce qu\'il fallait obtenir', 'Résultat attendu à la fin de l\'intervention…') +
          bloc(f, 'technique', 'Cas technique', 'ce qui a été fait', 'Diagnostic, manipulations, câblage, mesures, remise en service…') +
          bloc(f, 'programmation', 'Programmation', 'modifications logicielles', 'Blocs modifiés, variables ajoutées, version sauvegardée, où et sous quel nom…') +
          bloc(f, 'alerte', '⚠ Point d\'attention', 'à surveiller / à reprendre', 'Provisoire en place, risque identifié, pièce à commander, retour à prévoir…', 'alerte') +
          '<div class="int-sect fin"><div class="int-sect-t">État final et suite <small>ce que le client doit savoir en partant (imprimé sur la fiche)</small></div><div class="int-meta">' +
          '<div class="int-fld"><label for="int-f-etatFinal">État final</label><select id="int-f-etatFinal" data-f="etatFinal"' + dis + '>' + options(R.ORDRE_ETATS_FINAUX, R.ETATS_FINAUX, f.etatFinal) + '</select></div>' +
          champ(f, 'suiteQuoi', 'Suite : quoi', ' maxlength="' + R.MAX.suiteQuoi + '" placeholder="Ex : remplacer le relais K4"') +
          champ(f, 'suiteQui', 'Par qui', ' maxlength="' + R.MAX.court + '" placeholder="Ex : Élec Ouest"') +
          champ(f, 'suiteQuand', 'Pour quand', ' type="date"') +
          '</div></div>' +
          bloc(f, 'rex', '💡 Retour d\'expérience', 'capitalisable', 'Ce que tu retiens et qui resservira ailleurs. C\'est ce champ qui construit ton corpus.', 'rex') +
          '</div>';
      }

      /**
       * 📷 Photos (v19 renderGalerie, I:1546-1568) : zone de dépôt (toucher : galerie ; glisser-déposer ; Ctrl+V sur la
       * fiche), puis les vignettes : image (appareil, sinon Drive ; « ⏳ chargement… » en attendant), légende
       * « Légende… », ✕. Toucher une vignette l'agrandit. « à envoyer » tant que la photo n'est pas sur Drive.
       */
      function galerie(f, nPh) {
        return '<div class="int-sect"><div class="int-sect-t">📷 Photos <small>' + (nPh || 'aucune') + '</small></div>' +
          (ecr ? '<div class="int-depot" id="int-depot" role="button" tabindex="0" data-photo-prendre="galerie" data-carte-el="' + esc(f.id) + '">Toucher pour choisir une photo, glisser-déposer ici, ou <kbd>Ctrl</kbd>+<kbd>V</kbd> pour coller une capture</div>' : '') +
          (nPh ? '<div class="int-gal">' + f.photos.map(function (q) {
            return '<figure class="int-gitem vignette" data-photo="' + esc(q.id) + '" data-el="' + esc(f.id) + '">' +
              '<button type="button" class="int-gthumb voir" data-voir aria-label="Agrandir la photo' + (q.legende ? ' : ' + esc(q.legende) : '') + '" disabled><img alt="" hidden><span class="attente">⏳ chargement…</span></button>' +
              (q.fichier ? '' : '<span class="a-envoyer" title="Pas encore envoyée sur Drive : elle partira avec la synchronisation">à envoyer</span>') +
              (ecr ? '<input class="int-gcap" id="int-cap-' + esc(q.id) + '" type="text" data-legende maxlength="' + R.MAX.legende + '" placeholder="Légende…" aria-label="Légende de la photo" value="' + esc(q.legende) + '">' +
                '<button type="button" class="int-gdel" data-retirer title="Supprimer" aria-label="Supprimer la photo">✕</button>'
                : (q.legende ? '<figcaption class="int-gcap">' + esc(q.legende) + '</figcaption>' : '')) + '</figure>';
          }).join('') + '</div>' : '') + '</div>';
      }

      /** Valeur d'un champ telle que les règles la gardent (texte court rogné, durée en nombre) : pour comparer sans repeindre. */
      function norme(k, v) {
        if (k === 'duree') return v === '' || v === null || v === undefined ? '' : String(Number(v));
        if (CHAMPS_RUBRIQUES[k] || k === 'statut' || k === 'etatFinal') return String(v === null || v === undefined ? '' : v);
        return String(v === null || v === undefined ? '' : v).trim();
      }
      var signer = function (f) { return JSON.stringify([R.CHAMPS.map(function (k) { return norme(k, f[k]); }), (f.photos || []).map(function (q) { return [q.id, q.legende, !!q.fichier]; }), R.lien(f), texteLien(f)]); };

      /** La fiche avec les légendes quittées dont l'envoi est en vol : une repeinture garde ce qui vient d'être saisi. */
      function avecLegendes(f) {
        if (!f || !Object.keys(legendes).length) return f;
        var g = JSON.parse(JSON.stringify(f));
        (g.photos || []).forEach(function (q) { if (legendes[q.id]) q.legende = legendes[q.id].v; });
        return g;
      }
      function peindreFiche(f) {
        modele = JSON.parse(JSON.stringify(f)); vus = {}; attendue = false;
        R.CHAMPS.forEach(function (k) { vus[k] = f[k] === null || f[k] === undefined ? '' : f[k]; });
        var a = document.activeElement && ecran.contains(document.activeElement) ? document.activeElement : null;
        var actif = a ? a.id : '', valeur = a ? a.value : '', sel = null;
        try { if (a && typeof a.selectionStart === 'number') sel = [a.selectionStart, a.selectionEnd]; } catch (e) { /* date, nombre : pas de curseur */ }
        ecran.innerHTML = html(f);
        CU.remplirVignettes(ecran, code, projet, 'interventions');
        if (!actif) return;
        var el = ecran.querySelector('#' + actif);
        if (!el) return;
        el.focus({ preventScroll: true });
        // champ où l'on vient d'entrer : curseur gardé si sa valeur n'a pas bougé, sinon à la fin de la valeur reçue
        try { if (sel) { if (el.value === valeur) el.setSelectionRange(sel[0], sel[1]); else el.setSelectionRange(el.value.length, el.value.length); } } catch (e) { /* type sans curseur */ }
      }
      function enSaisie() {
        var a = document.activeElement;
        return !!(a && ecran.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
      }

      /* ---- Enregistrement continu ---- */
      function envoyer() { return M.envoyer('interventions', code, projet).catch(function () { /* la file réessaiera */ }); }
      function saisir(k, valeur, immediat, silencieux) {
        if (!modele) return Promise.resolve(null);
        var avant = {}; avant[k] = vus[k];
        var champs = {}; champs[k] = valeur;
        var ancien = vus[k];
        vus[k] = valeur; modele[k] = valeur;
        return M.appliquer('interventions', code, projet, { operation: 'modifierFiche', id: modele.id, champs: champs, avant: avant }, immediat ? null : { retenir: RETENIR_MS }).then(function (d) {
          if (d) { doc = d; signature = JSON.stringify(d); }
          return d;
        }, function (e) {
          if (vus[k] === valeur) { vus[k] = ancien; modele[k] = ancien; }   // une frappe suivante a pu passer entre-temps
          if (vivante() && !silencieux) ui.toast(e.message, 'nok');
          throw e;
        });
      }
      /* Frappe refusée par les règles (durée hors bornes…) : la v19 enregistrait tout sans contrôle ; ici rien de la
         frappe ne reste, ni un début accepté en chemin (200000 → pas 20000) : l'appareil revient à la valeur d'entrée
         dans le champ. Le champ garde la frappe, signalée (aria-invalid), tant qu'on y est, et y est remis en sortant :
         jamais une valeur affichée et une autre enregistrée. Un seul toast par champ. */
      function texteChamp(v) { return v === null || v === undefined ? '' : String(v); }
      function refuser(el, k, message, depart) {
        var sorti = document.activeElement !== el;   // déjà sorti du champ quand le refus arrive : remis et envoyé tout de suite
        el.setAttribute('aria-invalid', 'true');
        if (!signale[k]) { signale[k] = true; ui.toast(message, 'nok'); }
        if (depart !== undefined && norme(k, vus[k]) !== norme(k, depart)) saisir(k, depart, sorti, true).catch(function () {});
        if (sorti) remettre(el, k);
      }
      function remettre(el, k) {
        if (el.getAttribute('aria-invalid') !== 'true') return;
        el.removeAttribute('aria-invalid');
        if (modele) el.value = texteChamp(modele[k]);
      }
      ecran.addEventListener('focusin', function (e) {
        var k = e.target.dataset && e.target.dataset.f;
        if (k && (!entree || entree.k !== k)) entree = { k: k, v: vus[k] };
      });
      ecran.addEventListener('input', function (e) {
        var el = e.target, k = el.dataset && el.dataset.f;
        if (!k || el.tagName === 'SELECT' || !ecr) return;
        if (el.type === 'number' && el.validity && el.validity.badInput) return;   // nombre pas fini : rien n'est écrit
        var valeur = el.value, depart = entree && entree.k === k ? entree.v : undefined;
        saisir(k, valeur, false, true).then(function () {
          if (!vivante()) return;
          if (el.value === valeur) el.removeAttribute('aria-invalid');   // corrigée avant de sortir
          if (k === 'numero') majAvis();   // v19 majAvisNumero_
        }, function (err) {
          if (vivante() && el.value === valeur && el.isConnected) refuser(el, k, err.message, depart);
        });
      });
      ecran.addEventListener('change', function (e) {
        var el = e.target, k = el.dataset && el.dataset.f;
        if (!k || !ecr) return;
        if (el.tagName !== 'SELECT') { envoyer(); return; }   // sortie d'un champ modifié : l'envoi part
        // liste (statut, état final) : un geste, envoyé tout de suite ; le statut repeint la fiche (v19 renderDetail)
        enGeste = true;
        saisir(k, el.value, true).then(function () {
          enGeste = false;
          if (k === 'statut') verifier();   // fiche liée passée « Terminée » (ou rouverte) : la règle du Suivi (v19 maj → signalerLien_)
          if (k === 'statut' && vivante()) repeindre();
        }, function () { enGeste = false; if (vivante()) repeindre(); });
      });
      // légende quittée (son envoi part par AP2.chantierUI) : gardée par la fiche affichée jusqu'à la réponse, pour que la
      // repeinture de la sortie du champ (relecture attendue) ne la remette pas à sa valeur d'avant
      ecran.addEventListener('change', function (e) {
        var c = e.target.closest && e.target.closest('[data-legende]'), v = c && c.closest('.vignette');
        if (!v || !ecr) return;
        var id = v.dataset.photo, l = legendes[id] || (legendes[id] = { v: '', n: 0 });
        l.v = c.value; l.n++;
        (modele && modele.photos || []).forEach(function (q) { if (q.id === id) q.legende = c.value; });
      });
      ecran.addEventListener('focusout', function (e) {
        var k = e.target.dataset && e.target.dataset.f;
        // relecture venue d'ailleurs pendant la saisie : repeinte dès la sortie du champ (une légende comprise), même vers
        // un autre champ de la fiche (v19 apExterneInterv : render au blur) ; sinon le champ suivant montrerait l'ancienne
        // valeur, et la frappe écraserait celle du collègue sans conflit (son « avant » serait celui d'avant la relecture)
        if (attendue && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) setTimeout(function () { if (vivante() && attendue) repeindre(); }, 0);
        if (!k) return;
        remettre(e.target, k);
        delete signale[k];
        if (entree && entree.k === k) entree = null;
        envoyer();
      });

      /* ---- Gestes de la fiche ---- */
      ecran.addEventListener('click', function (e) {
        var t = e.target;
        if (t.closest('#int-retour')) { e.preventDefault(); retourListe(); return; }
        if (t.closest('#int-imprimer')) { imprimer(t.closest('#int-imprimer')); return; }
        if (t.closest('#int-dupliquer')) { dupliquer(t.closest('#int-dupliquer')); return; }
        if (t.closest('#int-supprimer')) { supprimer(); return; }
        if (t.closest('[data-renum]')) { renumeroter(); return; }
        if (t.closest('[data-delier]')) { delier(); }
      });
      /* ---- Photos (v19 : 📷, 🖼️, zone de dépôt, Ctrl+V sur la fiche ; légende, ✕, visionneuse) ----
         Mêmes gestes que les cartes du Suivi (AP2.chantierUI), sur le document Interventions : la photo est rangée sur
         l'appareil (IndexedDB), puis part par la file (interventions.envoyerPhoto) ; hors ligne, au retour du réseau.
         Les champs de choix de fichier sont posés hors de la fiche (elle est repeinte pendant que le sélecteur est ouvert). */
      // visionneuse aussi en lecture (ni ajout, ni légende, ni ✕ : absents de la fiche)
      CU.brancherPhotos(racine, { code: code, projet: projet, ecr: ecr, domaine: 'interventions',
        // v19 : confirm('Supprimer cette photo ?') ; puis ce que fait la v2 du fichier Drive
        suppression: { titre: 'Supprimer la photo', corps: '<p>Supprimer cette photo ?</p><p>Son fichier part à la corbeille de Drive (récupérable 30 jours), sauf s\'il appartient à un collègue : il reste alors dans Drive, et un message le précise.</p>' },
        // légende écrite (ou refusée) : la fiche affichée reprend les photos du document ; refusée, elle y revient
        discret: function (idPh, err) {
          if (legendes[idPh] && --legendes[idPh].n <= 0) delete legendes[idPh];
          var d = M.document('interventions', code, projet), f = avecLegendes(d && R.trouverFiche(d, idFiche));
          if (f && modele) modele.photos = JSON.parse(JSON.stringify(f.photos || []));
          if (err && vivante() && !enGeste) { if (enSaisie()) attendue = true; else repeindre(); }
        } });
      if (ecr) {
        // la zone de dépôt est un bouton : Entrée ou Espace choisit une photo, comme le toucher
        ecran.addEventListener('keydown', function (e) {
          if (e.target.id === 'int-depot' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
        });
        // Ctrl+V sur l'écran fiche (v19 : écouteur du document, seulement quand une fiche est ouverte)
        document.addEventListener('paste', function coller(e) {
          if (!vivante()) { document.removeEventListener('paste', coller); return; }
          if (!modele || !R.trouverFiche(doc, idFiche)) return;
          var im = CU.imagesCollees(e); if (!im.length) return;
          e.preventDefault();
          CU.ajouterPhotos(code, projet, idFiche, im, null, 'interventions');
        });
      }
      /** Légende en cours de frappe : enregistrée en quittant le champ (avant de changer de page, onglet masqué ou fermé compris). */
      function quitterLegende() {
        var a = document.activeElement;
        if (a && ecran.contains(a) && a.hasAttribute('data-legende')) a.blur();
      }

      function courante() { return modele && R.trouverFiche(doc, modele.id); }

      /**
       * 🖨 Imprimer (v19 imprimerFiche_, I:1112-1130), dans l'ordre : n° attribué s'il manque (année de la date) ;
       * n° en double (C16 : la plus récente → « OK = la renuméroter… puis continuer », sinon « Imprimer quand même… ») ;
       * ce qui manque pour que le client comprenne la fiche ; photos pas encore chargées. Puis l'impression (polices et
       * images attendues), et le PDF déposé dans Interventions/Rapports seulement si le navigateur a ouvert l'impression
       * (refusée : rien n'est déposé). La fiche est repeinte. En lecture : ni n° attribué, ni renumérotation, ni dépôt.
       */
      function imprimer(bouton) {
        var f = courante();
        if (!f || bouton.dataset.occupe) return;
        bouton.dataset.occupe = '1';
        enGeste = true;
        // légende quittée en allant sur 🖨 : son envoi est en vol, la fiche la tient (v19 : enregistrée à chaque frappe,
        // la fiche imprimée et le PDF déposé portent toujours la légende tapée)
        var relire = function () { return avecLegendes(R.trouverFiche(doc, f.id)) || f; };
        var renumeroterEn = function (n, annonce) {
          return M.appliquer('interventions', code, projet, { operation: 'renumeroterFiche', id: f.id, numero: n }).then(function (d) {
            if (d) doc = d;
            if (annonce) ui.toast('Renumérotée : ' + n + (d && d._local ? ' (sur cet appareil, ' + M.quandEnvoi() + ')' : ''), d && d._local ? 'info' : 'ok');
            f = relire();
          });
        };
        var etape = Promise.resolve(true);
        if (!String(f.numero || '').trim() && ecr) etape = renumeroterEn(R.numeroRenumerotation(doc, f, M.aujourdhui()), false).then(function () { return true; });
        etape.then(function () {
          f = relire();
          var info = R.doublonDe(f, R.numerosEnDouble(fiches()));
          if (!info) return true;
          var autres = info.fiches.filter(function (x) { return x.id !== f.id; }).map(libelleFiche).join(', ');
          var quandMeme = function () { return question('N° en double', 'Imprimer quand même cette fiche sous le n° ' + f.numero + ', qui est en double ?'); };
          if (info.recente.id !== f.id) return question('N° en double', 'Le n° ' + f.numero + ' est aussi porté par ' + autres + ' (fiche plus récente : c’est elle qu’il faut renuméroter).\n\nImprimer cette fiche sous ce n° ?');
          if (!ecr) return quandMeme();
          var propose = R.numeroRenumerotation(doc, f, M.aujourdhui());
          return question('N° en double', 'Le n° ' + f.numero + ' est aussi porté par ' + autres + '.\n\nCette fiche est la plus récente.\nOK = la renuméroter en ' + propose + ' puis continuer. Annuler = autre choix.').then(function (oui) {
            return oui ? renumeroterEn(propose, true).then(function () { return true; }) : quandMeme();
          });
        }).then(function (suite) {
          if (!suite) return false;
          f = relire();
          var m = R.ficheManques(f);
          return m.length ? question('Fiche incomplète', 'Pour que le client comprenne la fiche, il manque : ' + m.join(', ') + '.\n\nImprimer quand même ?') : true;
        }).then(function (suite) {
          if (!suite) return null;
          f = relire();
          return D.images(code, projet, [f]).then(function (r) {
            if (!r.manquantes) return r;
            return question('Photos manquantes', textePhotos(r.manquantes, 'à la fiche') + '\n\nImprimer quand même ?').then(function (oui) { return oui ? r : null; });
          });
        }).then(function (r) {
          if (!r) return;
          var html = D.fiche(f, { images: r.images });
          return CU.imprimerPuis(html).then(function () {
            if (ecr) deposer('fiche', f.numero, html);   // après l'ouverture de l'impression (v19 E8c)
          }, function (e) { ui.toast(e.message, 'nok'); });
        }).catch(function (e) { ui.toast(e.message, 'nok'); }).then(function () {
          delete bouton.dataset.occupe;
          enGeste = false;
          if (!vivante()) return;
          if (enSaisie()) attendue = true; else repeindre();   // v19 renderDetail
        });
      }
      function dupliquer(bouton) {
        var f = courante(); if (!f) return;
        bouton.disabled = true;   // comme + Intervention : un double clic ne fait qu'une copie
        creerFiche(code, projet, function (j, n, cree) { return { operation: 'dupliquerFiche', id: f.id, date: j, numero: n, creeLe: cree }; }, 'Dupliquée').then(function (c) {
          bouton.disabled = false;
          if (c && vivante()) ouvrirFiche(c.id, true);
        }, function (err) { bouton.disabled = false; ui.toast(err.message, 'nok'); });
      }
      function supprimer() {
        var f = courante(); if (!f) return;
        ui.modale({ titre: 'Supprimer l’intervention', corps: paragraphes('Supprimer cette intervention ? Action irréversible.'),
          actions: [{ libelle: 'Annuler' }, { libelle: '🗑 Supprimer', danger: true, fn: function () {
            enGeste = true;   // la fiche disparaît du document : on revient à la liste par Retour, pas par la repeinture
            // E2 / défaut liens n°3 : une fiche liée supprimée relance la règle (v19 : le Suivi n'était pas prévenu)
            return ecrire(code, projet, { operation: 'supprimerFiche', id: f.id }, 'Supprimée').then(function () { if (R.lien(f)) verifier(); if (vivante()) retourListe(); }, function (err) { enGeste = false; throw err; });
          } }] });
      }
      function renumeroter() {
        var f = courante(); if (!f) return;
        var propose = R.numeroRenumerotation(doc, f, M.aujourdhui());
        ui.modale({ titre: 'Renuméroter', corps: paragraphes('Renuméroter ' + libelleFiche(f) + ' : ' + (f.numero || '(sans n°)') + ' → ' + propose + ' ?\n\nSi cette fiche a déjà été imprimée ou remise au client, il a l’ancien n° : garde-le sur celle-là, et renumérote plutôt la plus récente.'),
          actions: [{ libelle: 'Annuler' }, { libelle: 'Renuméroter', prim: true, fn: function () {
            enGeste = true;
            return M.appliquer('interventions', code, projet, { operation: 'renumeroterFiche', id: f.id, numero: propose }).then(function (d) {
              enGeste = false;
              ui.toast('Renumérotée : ' + propose + (d && d._local ? ' (sur cet appareil, ' + M.quandEnvoi() + ')' : ''), d && d._local ? 'info' : 'ok');
              if (vivante()) { doc = d || doc; repeindre(); }
            }, function (err) { enGeste = false; throw err; });
          } }] });
      }
      function delier() {
        var f = courante(); if (!f || !R.lien(f)) return;
        ui.modale({ titre: 'Délier la fiche', corps: paragraphes('Délier cette fiche de l’action du Suivi Chantier ?\n« ' + texteLien(f) + ' »\nLa fiche reste ; l’action n’en tiendra plus compte.'),
          actions: [{ libelle: 'Annuler' }, { libelle: '✂ Délier', prim: true, fn: function () {
            enGeste = true;
            return ecrire(code, projet, { operation: 'delierAction', id: f.id }).then(function (d) {
              enGeste = false;
              verifier();   // v19 signalerLien_ (défaut liens n°6 conservé : délier peut reforcer « À valider »)
              if (vivante()) { doc = d || doc; repeindre(); }
            }, function (err) { enGeste = false; throw err; });
          } }] });
      }

      /** Avis du n° redessiné seul (la fiche n'est pas repeinte : le curseur reste dans « N° d'intervention »). */
      function majAvis() {
        var f = R.trouverFiche(doc, modele.id), z = ecran.querySelector('#int-avis-num');
        if (!f || !z) return;
        var h = avisNumero(f);
        if (z.innerHTML !== h && !z.contains(document.activeElement)) z.innerHTML = h;
      }
      /** La fiche a disparu (supprimée ailleurs, ou d'ici) : retour à la liste (v19 render : la fiche absente montre la liste). */
      function repeindre() {
        var f = R.trouverFiche(doc, idFiche);
        if (!f) { if (lu) ctx.remplacer(hashListe); return; }
        peindreFiche(avecLegendes(f));
      }
      /** Le document a changé (relecture, synchro, saisie de l'appareil) : repeint seulement si la fiche affichée en diffère. */
      function suivreFiche() {
        if (!lu) {
          ecran.innerHTML = erreurLecture ? '<div class="int-vide" role="status">Interventions non lues ' + esc(erreurLecture) + '</div>' : '<div class="chargement" role="status">Chargement…</div>';
          return;
        }
        var f = R.trouverFiche(doc, idFiche);
        if (!modele) { if (!f) { ctx.remplacer(hashListe); return; } peindreFiche(f); return; }
        if (enGeste) return;
        if (f && signer(avecLegendes(f)) === signer(modele)) { majAvis(); return; }
        if (enSaisie()) { attendue = true; return; }   // une frappe ne repeint jamais la fiche (C32)
        repeindre();
      }

      /* ---- Avant de quitter (autre page, Retour, onglet masqué ou fermé) : ce qui est retenu part ---- */
      ctx.avantDeQuitter(function () { quitterLegende(); envoyer(); return true; });
      function masque(e) {
        if (!vivante()) { document.removeEventListener('visibilitychange', masque); window.removeEventListener('pagehide', masque); return; }
        if (e.type === 'pagehide' || document.visibilityState !== 'visible') { quitterLegende(); envoyer(); }   // la saisie est déjà sur l'appareil ; elle part si le réseau le permet
      }
      document.addEventListener('visibilitychange', masque);
      window.addEventListener('pagehide', masque);

      return function () { peindreEntete(); suivreFiche(); };
    }

    /* ---- Le document du projet : copie de l'appareil, suivie à chaque relecture ou saisie ---- */
    function suivre() {
      if (!vivante()) { if (arret) arret(); return; }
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
        if (!vivante()) return;
        doc = d; lu = true; erreurLecture = ''; signature = JSON.stringify(d); annoncerDoublons(code, projet, d); peindreDoc();
      }, function (err) {
        enLecture = false;
        if (!vivante()) return;
        erreurLecture = err.code === 'HORS_LIGNE' || err.code === 'RESEAU' ? '(hors ligne : pas chargées avant la coupure).' : ': ' + err.message;
        peindreDoc();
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
