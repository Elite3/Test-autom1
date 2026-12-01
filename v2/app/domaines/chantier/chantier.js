/* Suivi chantier, sur le déroulé de la v19 : Saisie → Suivi → CR n°N.
   - Comme en v19 : pas de page intermédiaire, le projet se choisit dans un menu déroulant de l'en-tête (regroupé par
     affaire, avec « ＋ Nouveau chantier… » pour créer affaire + projet en un formulaire). « Suivi chantier » ouvre le
     dernier chantier, directement sur la Saisie, curseur dans le champ.
   - En-tête : ↩ Annuler (Ctrl+Z, 30 gestes) et ☰ Réglages (sauvegarde .json, import JSON IA, gestion des projets).
   - Saisie (écran par défaut) : « Saisie rapide », responsable et échéance, « ajouté cette session » (8 dernières).
   - Suivi, en une colonne comme en v19 : compteurs, forçages et notes du journal à traiter (lecture), actions actives,
     rendez-vous (✎ Noter, → Action, ✕), journal de bord, archives. Le texte de ce qui est nouveau depuis le dernier CR
     est en rouge foncé ; Modifier se déplie sous la carte ; supprimer ne demande rien (↩ rattrape).
   - CR : présents, prochaine réunion, aperçu ; « Contrôle » imprime sans émettre ; « Générer CR n°N » fige l'état,
     efface le rouge, imprime et dépose le PDF sur Drive.
   Toutes les écritures passent par le magasin (hors ligne compris) et les règles partagées CHANTIER_. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI;
  var DERNIER = 'ap2:chantier:dernier', RECENTS = 'ap2:chantier:recents';
  var lireLocal = function (k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } };
  var ecrireLocal = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* facultatif */ } };
  var CYCLE = { 'a-faire': 'planifie', planifie: 'en-cours', 'en-cours': 'a-valider', 'a-valider': 'a-faire' };

  /* ↩ Annuler (v19 btnUndo « Annuler (Ctrl+Z) ») : les 30 derniers gestes du projet ouvert, vidée au changement de projet.
     Chaque entrée est l'opération inverse (« remettre »), calculée avant l'écriture ; elle passe par le magasin comme
     toute saisie. Le numéro de CR, les forçages et les notes du journal n'en font pas partie (comme en v19). */
  var MAX_ANNULER = 30, PILE = { cle: '', l: [] }, annulerVue = null;
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.key !== 'z' || !annulerVue) return;
    var t = document.activeElement && document.activeElement.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA' || document.querySelector('.voile')) return;
    e.preventDefault(); annulerVue();
  });

  /** Format donné à l'IA (v19 IA_FORMAT_CHANTIER, « 📋 Copier le format pour l'IA »). */
  var IA_FORMAT = 'Tu transformes des notes de reunion ou de chantier en JSON structure.\nReponds UNIQUEMENT par le JSON, sans commentaire, sans texte autour, sans balise de code.\n\n{\n  "type": "chantier_actions",\n  "project": "NOM DU PROJET",\n  "date": "AAAA-MM-JJ",\n  "actions": [\n    { "description": "Action a realiser", "responsible": "Prenom", "deadline": "AAAA-MM-JJ", "status": "todo" }\n  ]\n}\n\nRegles :\n- une action = un objet du tableau, formulee a l\'infinitif\n- status : "todo" (a faire), "planned" (planifiee), "in_progress" (en cours), "to_validate" (faite, a verifier) ou "done" (terminee)\n- deadline et responsible : chaine vide si non precise, ne jamais inventer\n- notes (facultatif) : remarques et echanges sur une action, "notes": [ { "text": "Remarque", "replies": ["Reponse"] } ] ; omets le champ s\'il n\'y en a pas, ne jamais inventer\n- project : reprends le nom exact que je donne, sinon laisse vide\n\nVoici mes notes :\n<<< colle ici tes notes ou le compte rendu de reunion >>>';
  /** Nom de projet comparé à la casse, aux accents, aux espaces et à la ponctuation près (v19 prjCleDoublon). */
  var cleNom = function (n) { return String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '').toUpperCase(); };

  /** Tous les projets des affaires en cours, les récents d'abord. */
  function projets() { return CU.projets(RECENTS); }
  function memoriser(code, projet) {
    var cle = code + '/' + projet, rec = lireLocal(RECENTS, []).filter(function (k) { return k !== cle; });
    rec.unshift(cle); ecrireLocal(RECENTS, rec.slice(0, 12)); ecrireLocal(DERNIER, cle);
  }

  /**
   * Options du menu déroulant : un groupe par affaire en cours, puis « ＋ Nouveau chantier… ».
   * Affaire choisie sous la barre (v19 prjAffaireOptions) : ses projets seulement ; le projet ouvert, s'il n'en est pas,
   * reste dans la liste, marqué « — hors affaire » (jamais basculé d'office).
   */
  function optionsChantiers(actif, ctx) {
    return CU.optionsProjets(projets(), actif, ctx, ctx.peut('ecriture') ? '<optgroup label="—"><option value="__nouveau">＋ Nouveau chantier…</option></optgroup>' : '');
  }

  /**
   * Bandeau « Un seul projet dans l'affaire X : « P ». L'ouvrir ? » (v19 prjProposerSeul_) : l'affaire choisie n'a qu'un
   * projet et ce n'est pas le projet ouvert. « Non » est retenu pour ce couple affaire / projet jusqu'au prochain choix d'affaire.
   */
  var refusSeul = '';
  document.addEventListener('ap2:affaire', function () { refusSeul = ''; });
  function seulAOuvrir(ctx, actif) { return CU.seulAOuvrir(projets(), ctx, actif); }

  /** « ＋ Nouveau chantier » : le formulaire v19 du domaine Affaires (affaire nouvelle ou en cours, puis le projet). */
  function nouveauChantier(ctx, surChoix) { AP2.affaires.nouveauChantier(ctx, { ouvrir: surChoix }); }

  /* ---------- « Suivi chantier » du menu : le dernier chantier (ou le premier), sans page intermédiaire ---------- */
  function vueEntree(zone, params, ctx) {
    var d = lireLocal(DERNIER, ''), tous = projets(), aff = ctx.affaire();
    var premier = tous.filter(function (p) { return p.code === aff; })[0] || tous[0];   // sans dernier chantier : celui de l'affaire choisie
    var cible = d && tous.some(function (p) { return p.cle === d; }) ? d : (premier && premier.cle);
    if (cible) { ctx.remplacer('chantier/' + cible + '/saisie'); return; }   // Retour ne revient pas sur « chantiers »
    ctx.fil([['Suivi chantier']]); ctx.contexte(null);
    zone.innerHTML = ui.entete({ surtitre: 'Suivi chantier', titre: 'Aucun chantier en cours', sousTitre: 'Créez le premier : affaire et projet en un seul formulaire.' }) +
      (ctx.peut('ecriture') ? '<div><button class="btn prim" type="button" id="premier">' + AP2.icone('plus') + ' Nouveau chantier</button></div>' : '');
    var b = zone.querySelector('#premier');
    if (b) b.addEventListener('click', function () { nouveauChantier(ctx, function (code, prj) { ctx.aller('chantier/' + code + '/' + prj + '/saisie'); }); });
  }

  /* ---------- Le chantier d'un projet ---------- */
  function vueChantier(zone, params, ctx) {
    var code = params[0] || '', projet = params[1] || '', onglet = ['saisie', 'suivi', 'cr'].indexOf(params[2]) >= 0 ? params[2] : 'saisie';
    var aff = M.affaire(code), p = aff && aff.projets.filter(function (x) { return x.id === projet; })[0];
    if (!p || p.statut === 'archive') { ecrireLocal(DERNIER, ''); ctx.fil([['Suivi chantier', 'chantiers']]); zone.innerHTML = ui.vide('Chantier introuvable sur cet appareil.', '<a class="btn" href="#chantiers">Choisir un chantier</a>'); return; }
    memoriser(code, projet);
    var nomProjet = p.nom;
    ctx.fil([['Suivi chantier', 'chantiers'], [code + ' · ' + nomProjet]]);
    ctx.contexte({ titre: 'Chantier en cours', libelle: code + ' · ' + nomProjet, hash: 'chantier/' + code + '/' + projet });
    var doc = M.chantier(code, projet) || CHANTIER_.vide(code, projet);
    var session = [];   // « ajouté cette session » (onglet Saisie, 8 au plus comme en v19)
    var notesOuvertes = {}, reponsesOuvertes = {}, focusNote = null;   // panneaux 💬 ouverts (gardés d'une repeinture à l'autre)
    var edition = {};                                                   // panneaux « Modifier » dépliés sous la carte
    var rdvNoter = '';                                                  // rendez-vous dont le formulaire « ✎ Noter » est ouvert
    var vueCR = 'projet', respChoisi = '';                              // onglet CR : « Par projet » / « Par responsable »
    // v19 geler_ : après un appui sur la pastille ou la case, l'ordre des cartes est figé 4 s (le doigt ne tombe pas sur une autre)
    var ordreVu = [], ordreGele = null, geleT = null;
    var cleP = code + '/' + projet;
    if (PILE.cle !== cleP) PILE = { cle: cleP, l: [] };
    // « 📋 Faire en intervention » et les fiches liées sous l'action : seulement si Interventions est dans cette cible (C10)
    var interv = !!(ctx.domaine && ctx.domaine('interventions'));
    var intervNonLues = false, intervEnLecture = false;   // C30 : fiches absentes de l'appareil et serveur injoignable

    zone.innerHTML = '<section class="tete-chantier"><div class="surtitre">Suivi chantier · ' + esc(aff.nom) + '</div>' +
      '<div class="rang tete-ligne"><span class="rang tete-gauche"><label class="selecteur-chantier"><span class="sr">Chantier</span><select id="choix-chantier">' + optionsChantiers(code + '/' + projet, ctx) + '</select></label>' +
      (ctx.peut('ecriture') ? '<button class="btn petit discret" type="button" id="archiver-projet" title="Archiver le projet actif (non destructif)">🗑</button>' : '') + '</span>' +
      '<span class="rang tete-droite"><span class="pastille-cr" id="pastille-cr"></span>' +
      (ctx.peut('ecriture') ? '<button class="btn petit" type="button" id="annuler" title="Annuler (Ctrl+Z)" aria-label="Annuler (Ctrl+Z)">↩</button>' : '') +
      '<button class="btn petit" type="button" id="reglages" title="Réglages" aria-label="Réglages" aria-expanded="false">☰</button></span></div>' +
      '<div class="bandeau-seul" id="bandeau-seul" role="status" hidden></div>' +
      '<section class="carte reglages-chantier" id="panneau-reglages" hidden></section>' +
      '<div class="onglets onglets-etapes" role="tablist">' +
      '<button role="tab" type="button" data-onglet="saisie">' + AP2.icone('plus') + ' Saisie</button>' +
      '<button role="tab" type="button" data-onglet="suivi">' + AP2.icone('chantier') + ' Suivi <span class="badge-urgent" id="badge-urgent" hidden></span></button>' +
      '<button role="tab" type="button" data-onglet="cr">' + AP2.icone('documents') + ' CR</button></div></section><div id="contenu" class="contenu-chantier"></div>';
    // La zone est réutilisée par la vue suivante (autre chantier) : on garde CET élément, et une réponse tardive qui le
    // trouve détaché ne repeint rien (sinon les cartes du chantier A s'afficheraient sous l'en-tête du chantier B).
    var contenu = zone.querySelector('#contenu'), arreter = null, attente = false;

    zone.querySelector('#choix-chantier').addEventListener('change', function (e) {
      var v = e.target.value;
      if (v === '__nouveau') { e.target.value = code + '/' + projet; nouveauChantier(ctx, ouvrirCree); return; }
      ctx.aller('chantier/' + v + '/' + onglet);   // la garde (ctx.avantDeQuitter) protège un « Modifier » modifié
    });

    /* ---- Affaire choisie sous la barre (v19 L1-AT-74) : sélecteur filtré et bandeau « Un seul projet dans l'affaire » ---- */
    function peindreAffaireChoisie() {
      var sel = zone.querySelector('#choix-chantier'), b = zone.querySelector('#bandeau-seul');
      if (document.activeElement !== sel) sel.innerHTML = optionsChantiers(cleP, ctx);
      var aff = ctx.affaire(), seul = seulAOuvrir(ctx, cleP);
      if (!seul || refusSeul === aff + '\n' + seul.cle) { b.hidden = true; b.innerHTML = ''; return; }
      if (b.dataset.cle === seul.cle && !b.hidden) return;
      b.dataset.cle = seul.cle; b.hidden = false;
      b.innerHTML = '<span>Un seul projet dans l’affaire ' + esc(aff) + ' : « ' + esc(seul.nom) + ' ». L’ouvrir ?</span>' +
        '<button class="btn petit prim" type="button" data-seul="ouvrir">Ouvrir</button><button class="btn petit" type="button" data-seul="non">Non</button>';
    }
    zone.querySelector('#bandeau-seul').addEventListener('click', function (e) {
      var q = e.target.closest('[data-seul]'); if (!q) return;
      var b = zone.querySelector('#bandeau-seul'), cle = b.dataset.cle, aff = ctx.affaire();
      b.hidden = true;
      if (q.dataset.seul !== 'ouvrir') { refusSeul = aff + '\n' + cle; return; }
      var seul = seulAOuvrir(ctx, cleP);
      if (!seul || seul.cle !== cle) return;   // v19 : archivé, déjà ouvert ou autre affaire depuis l'affichage → rien
      ctx.aller('chantier/' + seul.cle + '/' + onglet);   // le chemin du sélecteur (garde comprise)
    });
    document.addEventListener('ap2:affaire', function changer() {
      if (!contenu.isConnected) { document.removeEventListener('ap2:affaire', changer); return; }
      peindreAffaireChoisie();
    });
    peindreAffaireChoisie();

    /* ---- « Modification non enregistrée » (v19 ckAvantChangement_, L1-AT-68/70/73) ----
       Avant de changer de projet ou de page, et avant un import : si un « Modifier » déplié a un champ modifié, fenêtre
       Enregistrer / Abandonner / Rester. Rester (ou Enregistrer refusé) : rien ne change, le sélecteur revient au projet affiché. */
    var question = null;   // { avantDe, p, fin } : la question posée (v19 _ckQuitter)
    function editionsModifiees() {
      return [].filter.call(contenu.querySelectorAll('.panneau-edition'), function (p) {
        return [].some.call(p.querySelectorAll('input,textarea'), function (i) { return String(i.value) !== String(i.defaultValue); });
      });
    }
    /**
     * Pose la question avant le geste `avantDe` → promesse : vrai = on y va, faux = on reste. Le même geste redemandé
     * reprend la question posée ; un AUTRE geste la referme à « Rester » (son geste n'a pas lieu) et pose la sienne
     * (v19 ckAvantChangement_ : « if(_ckQuitter){if(_ckQuitter.cible===cle)return _ckQuitter.p;_ckQuitter.fin(false);} »).
     */
    function garde(avantDe, apresRefus) {
      if (question) { if (question.avantDe === avantDe) return question.p; question.fin(false); }
      if (!contenu.isConnected || !editionsModifiees().length) return Promise.resolve(true);
      var q = { avantDe: avantDe }, fenetre = null, resoudre;
      q.p = new Promise(function (r) { resoudre = r; });
      q.fin = function (ok) { if (question === q) question = null; if (fenetre) fenetre.fermer(); resoudre(ok); };
      question = q;
      fenetre = ui.modale({ titre: 'Modification non enregistrée sur « ' + nomProjet + ' »', corps: '<p>Un « ✏ Modifier » est ouvert avec des changements. Avant ' + esc(avantDe) + ' :</p>',
        surFermeture: function () { q.fin(false); },
        actions: [
          { libelle: 'Enregistrer', prim: true, fn: function () {
            if (question === q) question = null;   // la fenêtre se ferme : un autre geste ne la reprend plus
            var liste = editionsModifiees(), suite = Promise.resolve(true);
            liste.forEach(function (p) { suite = suite.then(function (ok) { return ok && enregistrerEdition(p); }); });
            suite.then(function (ok) { return ok ? '' : 'description vide'; }, function (err) { return err.message; }).then(function (pourquoi) {
              if (pourquoi) ui.toast('« ✏ Modifier » non enregistré (' + pourquoi + ') : ' + apresRefus, 'nok');
              q.fin(!pourquoi);
            });
          } },
          { libelle: 'Abandonner', fn: function () { q.fin(true); } },
          { libelle: 'Rester', fn: function () { q.fin(false); } }
        ] });
      return q.p;
    }
    /** Texte du geste d'après l'adresse visée : un autre projet, une autre page, ou ce projet repeint (synchronisation). */
    function gesteVers(vise) {
      var k = decodeURIComponent(vise || '').replace(/^#\/?/, '').split('/'), cle = k[1] + '/' + k[2];
      if (k[0] === 'chantier' && cle === cleP) return 'de recharger « ' + nomProjet + ' »';
      var cible = k[0] === 'chantier' && projets().filter(function (x) { return x.cle === cle; })[0];
      return cible ? 'd’ouvrir « ' + cible.nom + ' »' : 'd’ouvrir une autre page';
    }
    ctx.avantDeQuitter(function (vise) {
      if (!question && !editionsModifiees().length) return true;
      return garde(gesteVers(vise), 'tu restes sur « ' + nomProjet + ' »').then(function (ok) {
        var sel = zone.querySelector('#choix-chantier');
        if (!ok && sel) sel.value = cleP;
        return ok;
      });
    });
    /**
     * « ＋ Nouveau chantier » créé (v19 relireProjets_) : le sélecteur est refait avec lui ; il s'ouvre après la question
     * (✏ modifié). Rester : créé, non ouvert, et on le dit.
     */
    function ouvrirCree(c, prj) {
      var cle = c + '/' + prj, p = projets().filter(function (x) { return x.cle === cle; })[0], nom = p ? p.nom : prj;
      var sel = zone.querySelector('#choix-chantier');
      if (sel && contenu.isConnected) { sel.innerHTML = optionsChantiers(cleP, ctx); sel.value = cleP; }
      garde('d’ouvrir « ' + nom + ' »', 'tu restes sur « ' + nomProjet + ' »').then(function (ok) {
        if (ok || !contenu.isConnected) { ctx.avantDeQuitter(null); ctx.aller('chantier/' + cle + '/saisie'); return; }   // la question a déjà été posée
        if (sel) sel.value = cleP;
        ui.toast('Projet « ' + nom + ' » créé, mais non ouvert : tu restes sur « ' + nomProjet + ' »', 'info');
      });
    }
    var bArch = zone.querySelector('#archiver-projet');
    if (bArch) bArch.addEventListener('click', function () { AP2.affaires.archiverProjet(code, projet, function () { ctx.aller('chantiers'); }); });
    zone.querySelector('.onglets-etapes').addEventListener('click', function (e) {
      var b = e.target.closest('[data-onglet]'); if (!b) return;
      onglet = b.dataset.onglet;
      if (onglet === 'cr') vueCR = 'projet';   // comme en v19 : l'onglet CR s'ouvre toujours « Par projet »
      history.replaceState(null, '', '#chantier/' + code + '/' + projet + '/' + onglet);
      peindre();
    });

    function recharger() { doc = M.chantier(code, projet) || doc; repeindreBientot(); }
    /** Écrit une opération ; après un CONFLIT, CU.appliquer a relu la vue et la promesse est rejetée (rien d'écrit). */
    function ecrire(x, succes) { return CU.appliquer(code, projet, x, succes).then(function (r) { recharger(); return r; }, function (e) { recharger(); throw e; }); }

    /* ---- ↩ Annuler ---- */
    var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
    var parId = function (l, id) { return (l || []).filter(function (z) { return z.id === id; })[0]; };
    /** Opération inverse d'un geste, d'après le document d'avant et celui d'après : { operation: 'remettre', … } ou null. */
    function inverse(x, avant, apres) {
      var r = { operation: 'remettre', actions: [], retirer: [], rdv: [] };
      var sans = function (a) { a = copie(a); delete a.photos; delete a._local; return a; };
      if (x.operation === 'ajouterAction') apres.actions.forEach(function (z) { if (!parId(avant.actions, z.id) && z.texte === String(x.texte).trim()) r.retirer.push(z.id); });
      else if (x.operation === 'archiverTermines') avant.actions.forEach(function (z) { if (z.type !== 'info' && z.statut === 'termine' && !z.archive) r.actions.push(sans(z)); });
      else if (x.operation === 'detacherRdv') { var rv = parId(avant.rdv, x.id); if (rv) r.rdv.push(copie(rv)); }
      else if (x.id) { var a = parId(avant.actions, x.id); if (a) r.actions.push(sans(a)); }
      return r.actions.length || r.retirer.length || r.rdv.length ? r : null;
    }
    /** Écrit un geste qu'on peut annuler (↩) : l'inverse est empilé une fois l'écriture faite. */
    function ecrireAnnulable(x, succes) {
      var avant = copie(doc);
      return ecrire(x, succes).then(function (d) {
        var inv = inverse(x, avant, d);
        if (inv && PILE.cle === cleP) { PILE.l.push(inv); if (PILE.l.length > MAX_ANNULER) PILE.l.shift(); }
        return d;
      });
    }
    function annuler() {
      if (PILE.cle !== cleP || !PILE.l.length) { ui.toast('Rien à annuler', 'info'); return; }
      ecrire(PILE.l.pop(), 'Annulé ✓').catch(function (err) { ui.toast(err.message, 'nok'); });
    }
    annulerVue = function () { if (!contenu.isConnected) { annulerVue = null; return; } annuler(); };
    var bAnnuler = zone.querySelector('#annuler');
    if (bAnnuler) bAnnuler.addEventListener('click', annuler);
    /** v19 geler_ : fige l'ordre des cartes 4 s, puis le tri reprend. */
    function geler() {
      ordreGele = ordreVu.slice(); clearTimeout(geleT);
      geleT = setTimeout(function () { ordreGele = null; if (onglet === 'suivi' && contenu.isConnected) repeindreBientot(); }, 4000);
    }

    /* ---- Menu ☰ « Réglages » (v19) : sauvegarde / restauration, import JSON IA, gestion des projets ---- */
    var panneau = zone.querySelector('#panneau-reglages'), bReglages = zone.querySelector('#reglages');
    bReglages.addEventListener('click', function () {
      panneau.hidden = !panneau.hidden; bReglages.setAttribute('aria-expanded', !panneau.hidden);
      if (!panneau.hidden) peindreReglages();
    });
    function peindreReglages() {
      var ecr = ctx.peut('ecriture');
      panneau.innerHTML = '<div class="corps"><h3>Sauvegarde / Restauration</h3>' +
        '<div class="rang ligne-reglage"><span class="attenue">Historique : le journal de l\'affaire (revenir à une version précédente : plus tard) :</span><a class="btn petit" id="historique" href="#affaire/' + esc(code) + '/journal">🕓 Historique des versions</a></div>' +
        '<div class="rang ligne-reglage"><span class="attenue">Exporter ce projet (items, compteurs CR ; photos : référence seulement, l\'image reste dans Drive) :</span><button class="btn petit" type="button" id="exporter">⬇ Télécharger la sauvegarde (.json)</button></div>' +
        (ecr ? '<div class="rang ligne-reglage"><span class="attenue">Restaurer depuis un fichier de sauvegarde :</span><button class="btn petit" type="button" id="importer">⬆ Importer un fichier .json</button><input type="file" id="fichier-import" accept=".json" hidden></div>' : '') +
        '<p class="attenue">La sauvegarde contient le projet ouvert ; tout est déjà gardé sur le Drive, elle sert de copie à part. L\'import ajoute ses éléments au projet ouvert (pas d\'écrasement des items déjà présents) ; les photos n\'en sont pas reprises.</p>' +
        (ecr ? '<hr><h3>Import JSON IA (Gemini)</h3><div class="import-ia"><span class="attenue">Colle ici le JSON produit par un Gem Gemini (« Note Nebo », « Quick Intervention »…) — types <code>quick_intervention</code> et <code>chantier_actions</code> pris en charge directement sur tablette.</span>' +
          '<textarea id="ia-json" rows="4" placeholder=\'{"type": "quick_intervention", "site": "...", ...}\'></textarea>' +
          '<button class="btn petit discret" type="button" id="ia-format">📋 Copier le format pour l\'IA</button><textarea id="ia-format-texte" rows="6" readonly hidden></textarea>' +
          '<button class="btn petit prim" type="button" id="ia-importer">📥 Importer JSON IA</button><div id="ia-message" role="status"></div></div>' : '') +
        '<hr><h3>Gestion des projets</h3><div id="liste-projets"></div></div>';
      peindreProjets();
      panneau.querySelector('#exporter').addEventListener('click', exporter);
      if (!ecr) return;
      var fi = panneau.querySelector('#fichier-import');
      panneau.querySelector('#importer').addEventListener('click', function () { fi.click(); });
      fi.addEventListener('change', function () { var f = fi.files && fi.files[0]; fi.value = ''; if (f) importerFichier(f); });
      panneau.querySelector('#ia-format').addEventListener('click', function () {
        var b = this, box = panneau.querySelector('#ia-format-texte');
        box.value = IA_FORMAT; box.hidden = false;
        var fini = function () { var l = b.textContent; b.textContent = 'Copie ✓'; setTimeout(function () { b.textContent = l; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(IA_FORMAT).then(fini, function () { box.select(); });
        else box.select();
      });
      panneau.querySelector('#ia-importer').addEventListener('click', importerIA);
    }
    /** « Gestion des projets » : un projet par ligne (éléments actifs et archivés du projet ouvert), libellé du CR, × pour l'archiver. */
    function peindreProjets() {
      var l = panneau.querySelector('#liste-projets'), tous = projets().sort(function (x, y) { return x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom); });
      var ecr = ctx.peut('ecriture');
      l.innerHTML = tous.map(function (p) {
        var actif = p.cle === cleP, n = 0, na = 0;
        if (actif) doc.actions.forEach(function (z) { if (z.archive) na++; else n++; });
        return '<div class="projet-reglage' + (actif ? ' actif' : '') + '"><div class="pr-info"><span><b>' + esc(p.code + ' · ' + p.nom) + '</b> <span class="attenue">' +
          (actif ? n + ' actif' + (n !== 1 ? 's' : '') + (na ? ' · ' + na + ' archivé' + (na !== 1 ? 's' : '') : '') : '') + '</span></span>' +
          (actif ? '<label class="rang pr-libelle"><span class="attenue">Libellé CR :</span><input type="text" id="libelle-cr" maxlength="200" value="' + esc((doc.cr && doc.cr.libelle) || '') + '" placeholder="Ex: Client, Automatisme…"' + (ecr ? '' : ' disabled') + '></label>'
            : '<span class="attenue">Libellé CR : ouvre ce projet pour le modifier</span>') + '</div>' +
          (ecr && tous.length > 1 ? '<button class="icone-btn petit" type="button" data-archiver-projet="' + esc(p.cle) + '" title="Archiver ce projet" aria-label="Archiver ce projet">×</button>' : '') + '</div>';
      }).join('');
      var lib = l.querySelector('#libelle-cr');
      if (lib && ecr) {
        lib.addEventListener('keydown', function (e) { if (e.key === 'Enter') lib.blur(); });
        lib.addEventListener('change', function () { ecrire({ operation: 'majReunion', libelle: lib.value }).catch(function (err) { ui.toast(err.message, 'nok'); }); });
      }
      l.addEventListener('click', function (e) {
        var b = e.target.closest('[data-archiver-projet]'); if (!b) return;
        var k = b.dataset.archiverProjet.split('/');
        AP2.affaires.archiverProjet(k[0], k[1], function () { if (k[0] + '/' + k[1] === cleP) ctx.aller('chantiers'); else peindreProjets(); });
      });
    }
    /** ⬇ Sauvegarde du projet ouvert (photos : référence seulement, l'image reste dans Drive). */
    function exporter() {
      var d = copie(doc); delete d._local;
      var a = document.createElement('a'), maintenant = new Date();
      var jour = maintenant.getFullYear() + '-' + ('0' + (maintenant.getMonth() + 1)).slice(-2) + '-' + ('0' + maintenant.getDate()).slice(-2);
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
      a.download = 'suivi-chantier-' + code + '-' + nomProjet.replace(/[^A-Za-z0-9À-ÿ_-]+/g, '_') + '-' + jour + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      ui.toast('Sauvegarde téléchargée ✓');
      return a.download;
    }
    /** Importe des éléments (sauvegarde ou IA) dans ce projet ; rend le nombre d'éléments créés. */
    function importer(actions) {
      var vus = {};
      doc.actions.forEach(function (z) { vus[z.id] = true; });
      return ecrire({ operation: 'importerActions', actions: actions }).then(function (d) {
        var nouveaux = d.actions.filter(function (z) { return !vus[z.id]; }).map(function (z) { return z.id; });
        if (nouveaux.length && PILE.cle === cleP) { PILE.l.push({ operation: 'remettre', actions: [], retirer: nouveaux, rdv: [] }); if (PILE.l.length > MAX_ANNULER) PILE.l.shift(); }
        return { n: nouveaux.length, local: !!d._local };
      });
    }
    function importerFichier(f) {
      var lecteur = new FileReader();
      lecteur.onload = function () {
        var data;
        try { data = JSON.parse(lecteur.result); } catch (e) { ui.toast('Erreur de lecture du fichier', 'nok'); return; }
        var r = CHANTIER_.lireSauvegarde(data);
        if (!r.ok) { ui.toast(r.message, 'nok'); return; }
        garde('d’importer la sauvegarde', 'rien n’est importé').then(function (ok) {   // v19 L1-AT-73 : avant toute écriture
          if (!ok) { ui.toast('Import annulé : rien n’a été importé, ton « ✏ Modifier » reste ouvert', 'info'); return null; }
          return importer(r.actions);
        }).then(function (b) {
          if (!b) return;
          ui.toast(b.n + ' item(s) importé(s)' + (b.local ? ' sur cet appareil — ' + M.quandEnvoi() : ' ✓'), b.local ? 'info' : 'ok');
          panneau.hidden = true; bReglages.setAttribute('aria-expanded', 'false');
        }, function (err) { ui.toast(err.message, 'nok'); });
      };
      lecteur.readAsText(f);
    }
    function importerIA() {
      var champ = panneau.querySelector('#ia-json'), msg = panneau.querySelector('#ia-message');
      var dire = function (t, ok) { msg.textContent = t; msg.className = ok ? 'msg-ok' : 'msg-nok'; };
      var brut = champ.value.trim(), data;
      if (!brut) { dire('Colle d\'abord le JSON produit par Gemini.'); return; }
      try { data = JSON.parse(brut); } catch (e) { dire('JSON invalide — vérifie les accolades/virgules/guillemets.'); return; }
      var plan = CHANTIER_.lireImportIA(data);
      if (!plan.ok) { dire(plan.message); return; }
      garde('d’importer la réponse de l’IA', 'rien n’est importé').then(function (ok) {   // v19 L1-AT-73 : avant toute écriture
        if (ok) importerPlan(plan); else dire('Import annulé — rien n’a été importé : ton « ✏ Modifier » reste ouvert.');
      });
    }
    function importerPlan(plan) {
      var champ = panneau.querySelector('#ia-json'), msg = panneau.querySelector('#ia-message');
      var dire = function (t, ok) { msg.textContent = t; msg.className = ok ? 'msg-ok' : 'msg-nok'; };
      // Projet : vide = le projet ouvert ; sinon le même nom (casse, accents, espaces près) parmi les chantiers en cours.
      var cible = { code: code, projet: projet, nom: nomProjet };
      if (plan.projet) {
        var tel = cleNom(plan.projet), trouve = projets().filter(function (p) { return cleNom(p.nom) === tel || cleNom(p.code + ' ' + p.nom) === tel; })[0];
        if (!trouve) { dire('Import annulé — le projet « ' + plan.projet + ' » n\'existe pas et n\'a pas été créé. Crée-le (＋ Nouveau chantier) ou vide « project » pour importer dans le projet ouvert.'); return; }
        cible = { code: trouve.code, projet: trouve.projet, nom: trouve.nom };
      }
      var fin = function (b) {
        var t = plan.message(cible.code + ' · ' + cible.nom) + (b && b.local ? ' (sur cet appareil, ' + M.quandEnvoi() + ')' : '');
        champ.value = ''; dire(t, true); ui.toast(t, b && b.local ? 'info' : 'ok');
      };
      if (cible.code === code && cible.projet === projet) importer(plan.actions).then(fin, function (err) { dire(err.message); });
      else CU.appliquer(cible.code, cible.projet, { operation: 'importerActions', actions: plan.actions }).then(function (d) {
        fin({ local: !!d._local }); ctx.avantDeQuitter(null); ctx.aller('chantier/' + cible.code + '/' + cible.projet + '/' + onglet);   // la question a déjà été posée avant l'import
      }, function (err) { dire(err.message); });
    }

    /* ---- Saisies en cours et repeinture ----
       Une écriture qui se termine, une relecture ou une synchronisation repeignent la vue. Si l'on tape dans un champ,
       la repeinture attend que l'on en sorte ; et toute repeinture garde le texte non validé des champs (notes,
       légendes, réunion, saisie) ainsi que le curseur. Un formulaire en cours d'envoi (data-envoi) n'est pas gardé. */
    var estTexte = function (el) { return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|date)$/.test(el.type))); };
    function cleChamp(el) {
      var f = el.closest('.saisie-note');
      if (f) return 'note:' + f.dataset.pour + ':' + (f.dataset.reponseA || '');
      var v = el.matches('[data-legende]') && el.closest('.vignette');
      if (v) return 'legende:' + v.dataset.el + ':' + v.dataset.photo;
      return el.id ? '#' + el.id : '';
    }
    function enSaisie() {
      var a = document.activeElement;
      // « Prochaine réunion » pré-remplie par le prochain rendez-vous (v19) et pas touchée : pas une saisie en cours
      return contenu.contains(a) && estTexte(a) && !!a.value && !a.closest('[data-envoi]') && !(a.hasAttribute('data-propose') && a.value === a.defaultValue);
    }
    function garderSaisies() {
      var g = { champs: {}, focus: '' }, actif = document.activeElement;
      contenu.querySelectorAll('input,textarea').forEach(function (el) {
        if (!estTexte(el) || el.closest('[data-envoi]')) return;
        var k = cleChamp(el), focus = el === actif;
        if (!k || (el.value === el.defaultValue && !focus)) return;
        var s = { valeur: el.value, modifie: el.value !== el.defaultValue };
        try { s.debut = el.selectionStart; s.fin = el.selectionEnd; } catch (e) { /* pas de sélection pour ce champ */ }
        g.champs[k] = s; if (focus) g.focus = k;
      });
      return g;
    }
    function rendreSaisies(g) {
      if (!Object.keys(g.champs).length) return;
      contenu.querySelectorAll('input,textarea').forEach(function (el) {
        var k = estTexte(el) && cleChamp(el), s = k && g.champs[k];
        if (!s) return;
        if (s.modifie) el.value = s.valeur;
        if (k === g.focus) { el.focus({ preventScroll: true }); try { el.setSelectionRange(s.debut, s.fin); } catch (e) { /* idem */ } }
      });
    }
    function repeindreBientot() { if (enSaisie()) attente = true; else peindre(); }
    contenu.addEventListener('focusout', function () {
      // après un court délai : un clic commencé sur un bouton doit pouvoir se terminer avant la repeinture
      if (attente) setTimeout(function () { if (attente && !enSaisie()) peindre(); }, 300);
    });

    function peindre() {
      if (!contenu.isConnected) { if (arreter) arreter(); return; }   // vue quittée entre-temps (réponse tardive du serveur)
      attente = false;
      var j = M.aujourdhui(), dernier = CHANTIER_.dernierCR(doc), n = (doc.cr && doc.cr.prochainNumero) || 1;
      zone.querySelector('#pastille-cr').innerHTML = '<span class="etat e-cours">CR n°' + n + '</span>' + (dernier ? '<span class="attenue">dernier : n°' + dernier.numero + ' du ' + esc(ui.jour(dernier.le)) + '</span>' : '<span class="attenue">aucun CR émis</span>') +
        (doc._local ? ui.etat('res', 'En attente de synchronisation') : '');
      var urgent = doc.actions.filter(function (a) { return !a.archive && CHANTIER_.etat(a, j) === 'retard'; }).length;
      var badge = zone.querySelector('#badge-urgent'); badge.hidden = !urgent; badge.textContent = urgent;
      zone.querySelectorAll('[data-onglet]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.onglet === onglet); });
      var g = garderSaisies();
      contenu.innerHTML = '';
      ({ saisie: peindreSaisie, suivi: peindreSuivi, cr: peindreCR })[onglet](contenu, j);
      rendreSaisies(g);
      if (onglet === 'suivi') rendreFocusNote(contenu);
      remontrer();
      verifierInterventions();
    }
    // Carte « montrée » (Ouvrir du Cockpit) : une repeinture pendant les 2,5 s (relecture du serveur, fiches
    // d'intervention) reconstruit la carte ; on lui remet l'entourage jusqu'à la fin du délai.
    var montree = null;
    function remontrer() {
      if (!montree || Date.now() > montree.fin || onglet !== 'suivi') return;
      var c = Array.prototype.filter.call(contenu.querySelectorAll('[data-carte-el]'), function (x) { return x.dataset.carteEl === montree.id; })[0];
      if (c) c.classList.add('montree');
    }

    /* ---- Fiches d'intervention liées (v19 L1-AT-77 : intRelire_, intAppliquer_) ----
       En ligne, relues au serveur à l'ouverture du projet et au retour sur l'onglet (v19 : apRpc load à l'ouverture, au
       focus et à visibilitychange, avant intAppliquer_) ; hors ligne, la copie de l'appareil (préchargée avec les affaires)
       sert ; absente, lue au serveur au retour du réseau. La règle « toutes les fiches liées terminées → À valider » est
       appliquée à l'affichage de ce projet (onglet quelconque, comme la v19), une fois la relecture faite, sauf pour une
       action dont le « ✏ Modifier » est ouvert avec un champ modifié. relire : relire même si une copie existe. */
    function lireInterventions(relire) {
      if (!interv || intervEnLecture || (!relire && M.document('interventions', code, projet))) return;
      intervEnLecture = true;
      M.lireDocument('interventions', code, projet, true).then(function () {
        intervEnLecture = false; intervNonLues = false; recharger();
      }, function () {
        intervEnLecture = false; intervNonLues = true;
        if (contenu.isConnected) repeindreBientot();
      });
    }
    function verifierInterventions() {
      if (!interv || intervEnLecture) return;   // relecture en cours : la règle attend les fiches du serveur
      CU.verifierInterventions(ctx, code, projet, { editionModifiee: function (id) { return editionsModifiees().some(function (p) { return p.dataset.edition === id; }); } }).then(function () {
        var d = M.chantier(code, projet);   // op automatique écrite (ou projetée hors ligne) : la vue la montre
        if (contenu.isConnected && d && JSON.stringify(d) !== JSON.stringify(doc)) recharger();
      });
    }
    var signatureInterv = function () {
      var d = interv && M.document('interventions', code, projet);
      return d ? JSON.stringify(d.fiches.filter(function (f) { return INTERVENTIONS_.lien(f); }).map(function (f) { return [f.id, f.numero, f.date, f.statut, f.actionSuivi.id]; })) : '';
    };

    /* ---- Saisie (v19 « Saisie rapide ») ---- */
    var PH = { action: 'Ex : Tirer la fibre optique entre l\'atelier et le TGBT @Paul #25/03', info: 'Ex : Décision validée : passage en tranchée ouverte côté nord' };
    var typeSaisie = 'action';
    function peindreSaisie(z, j) {
      if (!ctx.peut('ecriture')) { z.innerHTML = ui.vide('Votre rôle ne permet pas la saisie.'); return; }
      var type = typeSaisie;
      var f = ui.el('<form class="carte saisie-terrain"><div class="corps">' +
        '<div class="rang tete-saisie"><h2>Saisie rapide</h2><span class="puce" id="saisie-projet">' + esc(code + ' · ' + nomProjet) + '</span></div>' +
        '<div class="aide-saisie attenue"><span><code>/a</code> action</span> · <span><code>/i</code> info</span> · <span><code>@Nom</code> responsable</span> · <span><code>#jj/mm</code> échéance</span></div>' +
        '<div class="segments" role="radiogroup" aria-label="Type"><button type="button" role="radio" aria-checked="' + (type === 'action') + '" data-type="action">Action</button><button type="button" role="radio" aria-checked="' + (type === 'info') + '" data-type="info">Info</button></div>' +
        '<label class="sr" for="saisie-texte">Ce qu\'il faut noter</label><textarea id="saisie-texte" rows="2" placeholder="' + esc(PH[type]) + '"></textarea>' +
        '<div class="rang meta-saisie"><input type="text" id="saisie-resp" maxlength="40" placeholder="Responsable" aria-label="Responsable"' + (type === 'info' ? ' hidden' : '') + '>' +
        '<input type="date" id="saisie-echeance" aria-label="Échéance"' + (type === 'info' ? ' hidden' : '') + '>' +
        '<button class="btn prim" type="submit">Ajouter ↵</button></div></div></form>');
      var t = f.querySelector('#saisie-texte'), resp = f.querySelector('#saisie-resp'), ech = f.querySelector('#saisie-echeance');
      f.querySelector('.segments').addEventListener('click', function (e) {
        var b = e.target.closest('[data-type]'); if (!b) return;
        type = typeSaisie = b.dataset.type;
        f.querySelectorAll('[data-type]').forEach(function (x) { x.setAttribute('aria-checked', x === b); });
        resp.hidden = ech.hidden = type === 'info';   // v19 setEntryType : responsable et échéance pour une action seulement
        t.placeholder = PH[type];
        t.focus();
      });
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (f.dataset.envoi) return;   // déjà en cours d'envoi (2e Entrée)
        // v19 parseAndAdd : le préfixe /a /i l'emporte sur le bouton, @Nom et #jj/mm sur les champs
        var brut = t.value, r = CHANTIER_.analyserSaisie(brut, j), ty = r.prefixe ? r.type : type;
        if (!r.texte) { t.focus(); return; }
        var qui = r.responsable || resp.value.trim(), quand = ty === 'info' ? null : (r.echeance || ech.value || null);
        var b = f.querySelector('[type="submit"]'), fin = function () { delete f.dataset.envoi; t.readOnly = false; b.disabled = false; };
        f.dataset.envoi = '1'; t.readOnly = true; b.disabled = true;
        ecrireAnnulable({ operation: 'ajouterAction', type: ty, texte: r.texte, responsable: qui, echeance: quand }, ty === 'info' ? 'Info notée ✓' : 'Action ajoutée ✓').then(function () {
          fin();
          session.unshift({ type: ty, texte: r.texte, responsable: qui, echeance: quand });
          if (session.length > 8) session.length = 8;
          t.value = ''; resp.value = ''; ech.value = '';
          peindre();
          ['#saisie-resp', '#saisie-echeance'].forEach(function (k) { var c = contenu.querySelector(k); if (c) c.value = ''; });
          var t2 = contenu.querySelector('#saisie-texte'); if (t2) t2.focus();
        }, function (err) {
          fin(); ui.toast(err.message, 'nok');
          var t3 = contenu.querySelector('#saisie-texte'); if (t3 && !t3.value) t3.value = brut;   // non enregistré (CONFLIT…) : texte rendu
        });
      });
      z.appendChild(f);
      // « Ajouté cette session » (v19) : masqué tant que rien n'est ajouté, 8 dernières saisies
      if (session.length) z.appendChild(ui.groupe({ titre: 'Ajouté cette session', icone: 'note', compteur: session.length,
        lignes: session.map(function (s) { return { code: s.type === 'info' ? 'INFO' : 'ACTION', libelle: s.texte, detail: s.responsable ? '@' + s.responsable : '' }; }) }));
      setTimeout(function () { t.focus(); }, 0);
    }

    /* ---- Suivi : tableau de bord du projet ---- */
    var TITRE_PASTILLE = 'À faire → Planifié → En cours → À valider (Terminé : la case à cocher)';
    function carteAction(a, j, m) {
      var e = CHANTIER_.etat(a, j), termine = a.statut === 'termine', nouveau = m.nouveau(a);   // v19 isNew : aussi sur une action terminée
      var ecr = ctx.peut('ecriture'), der = (a.notes || []).slice(-1)[0];
      // v19 pillLabel : « En retard » (« · planifié »), sinon le statut ; « Terminé » sur une terminée (la pastille la rouvre)
      var pastille = termine ? 'Terminé' : e === 'retard' ? (a.statut === 'planifie' ? 'En retard · planifié' : 'En retard') : CHANTIER_.LIBELLES[a.statut];
      var meta = (a.responsable ? '<span>@' + esc(a.responsable) + '</span>' : '') + (a.echeance ? '<span class="' + (e === 'retard' ? 'txt-retard' : '') + '">' + (e === 'retard' ? '⚠ ' : '') + esc(CU.echeance(a)) + '</span>' : '');
      return '<li class="carte-action' + (nouveau ? ' nouveau' : '') + (termine ? ' terminee' : '') + (e === 'retard' ? ' retard' : '') + '" data-carte-el="' + esc(a.id) + '">' +
        '<label class="case-fait" title="' + (termine ? 'Réouvrir' : 'Terminer') + '"><input type="checkbox" data-fait="' + esc(a.id) + '"' + (termine ? ' checked' : '') + (ecr ? '' : ' disabled') + '><span class="sr">Terminée</span></label>' +
        '<div class="corps-action"><div class="texte-action">' + esc(a.texte) + (a._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</div>' +
        '<div class="meta-action">' + meta + '</div>' + (interv ? CU.lignesInterventions(code, projet, a.id) : '') +
        (der && !notesOuvertes[a.id] ? '<div class="note-action">💬 ' + esc(der.texte) + ' <span class="attenue">— ' + esc(der.par.split('@')[0]) + ', ' + esc(ui.jour(der.le)) + '</span></div>' : '') +
        CU.bandePhotos(a, ecr) + panneauEdition(a) + panneauNotes(a, m) + '</div>' +
        '<div class="gestes-action gestes" data-code="' + esc(code) + '" data-projet="' + esc(projet) + '" data-id="' + esc(a.id) + '">' +
        '<button class="etat e-' + (termine ? 'ok' : CU.ETATS[e][0]) + '" type="button" data-cycle="' + esc(a.id) + '" title="' + esc(TITRE_PASTILLE) + '"' + (ecr ? '' : ' disabled') + '>' + esc(pastille) + '</button>' +
        boutonNotes(a) +
        // v19 L1-AT-77 : « 📋 Faire en intervention », après la pastille et les notes, sur toute action non terminée (« À valider » compris)
        (ecr && interv && !termine ? '<button class="btn petit btn-interv" type="button" data-interv-faire="' + esc(a.id) + '">📋 Faire en intervention</button>' : '') +
        (ecr ? CU.boutonsPhoto() + gestesEdition() : '') +
        '</div></li>';
    }
    /**
     * « Modifier » (v19 edit-panel) : panneau déplié sous la carte. Action : Description, Responsable, Échéance ;
     * info : Texte, Resp. Annuler / Enregistrer. Coller ou déposer une image pendant qu'il est ouvert l'ajoute en photo.
     */
    function panneauEdition(a) {
      if (!edition[a.id]) return '';
      var info = a.type === 'info', p = info ? 'ei' : 'ed';
      var ligne = function (lib, id, champ) { return '<label class="ligne-edition"><span>' + lib + '</span>' + champ.replace('<input', '<input id="' + p + '-' + id + '-' + esc(a.id) + '"') + '</label>'; };
      return '<div class="panneau-edition" data-edition="' + esc(a.id) + '">' +
        ligne(info ? 'Texte' : 'Description', 'desc', '<input type="text" maxlength="2000" value="' + esc(a.texte) + '">') +
        ligne(info ? 'Resp.' : 'Responsable', 'resp', '<input type="text" maxlength="40" value="' + esc(a.responsable || '') + '">') +
        (info ? '' : ligne('Échéance', 'dead', '<input type="date" value="' + esc(a.echeance || '') + '">')) +
        '<div class="rang"><button class="btn petit" type="button" data-edition-annuler>Annuler</button><button class="btn petit prim" type="button" data-edition-enregistrer>Enregistrer</button></div></div>';
    }
    function gestesEdition() {
      return '<button class="icone-btn petit" type="button" data-geste="modifier" aria-label="Modifier" title="Modifier">' + AP2.icone('note') + '</button><button class="icone-btn petit" type="button" data-geste="supprimer" aria-label="Supprimer" title="Supprimer">' + AP2.icone('corbeille') + '</button>';
    }
    /** 💬 avec le nombre de notes (réponses non comptées, comme en v19) : ouvre ou ferme le fil sous la carte. */
    function boutonNotes(a) {
      var n = (a.notes || []).filter(function (x) { return !x.reponseA; }).length;
      return '<button class="icone-btn petit bouton-notes' + (n ? ' a-notes' : '') + '" type="button" data-notes="' + esc(a.id) + '" aria-expanded="' + !!notesOuvertes[a.id] + '" aria-label="Notes (' + n + ')" title="Notes">' + AP2.icone('commentaire') + (n ? '<span class="nb-notes">' + n + '</span>' : '') + '</button>';
    }
    /** Fil de notes d'un élément (v19) : notes datées, réponses « ↳ », « ↳ répondre » toujours là, × pour supprimer (sans confirmation). */
    function panneauNotes(a, m) {
      if (!notesOuvertes[a.id]) return '';
      var ecr = ctx.peut('ecriture');
      var fil = CHANTIER_.filNotes(a.notes), html = '';
      var date = function (n) { var d = new Date(n.le); return isNaN(d) ? '' : CU.jourMois(n.le) + (n.reponseA ? '' : ' ' + ui.heure(n.le)); };
      var ligneReponse = function (id) {
        return (ecr ? '<button class="lien-repondre" type="button" data-repondre="' + esc(id) + '" title="Répondre">↳ répondre</button>' : '') +
          (ecr && reponsesOuvertes[id] ? '<form class="saisie-note" data-reponse-a="' + esc(id) + '" data-pour="' + esc(a.id) + '"><input type="text" maxlength="2000" placeholder="Réponse…" aria-label="Réponse"><button class="btn petit" type="submit" aria-label="Ajouter la réponse">+</button></form>' : '');
      };
      fil.forEach(function (n, i) {
        var nouvelle = m.noteNouvelle(n, a);
        html += '<li class="note' + (n.reponseA ? ' reponse' : '') + (nouvelle ? ' nouvelle' : '') + '"><span class="txt">' + (n.reponseA ? '↳ ' : '') + esc(n.texte) + '</span> <span class="date">' + esc(date(n)) + ' · ' + esc(String(n.par || '').split('@')[0]) + '</span>' +
          (ecr ? '<button class="suppr-note" type="button" data-suppr-note="' + esc(n.id) + '" data-pour="' + esc(a.id) + '" aria-label="Supprimer" title="Supprimer">×</button>' : '') + '</li>';
        // après la dernière réponse d'une note : « ↳ répondre »
        var suivante = fil[i + 1], racine = n.reponseA || n.id;
        if (!suivante || (suivante.reponseA || suivante.id) !== racine) html += '<li class="repondre">' + ligneReponse(racine) + '</li>';
      });
      return '<div class="panneau-notes"><ul class="fil-notes">' + html + '</ul>' + (fil.length ? '' : '<p class="attenue">Aucune note pour l\'instant.</p>') +
        (ecr ? '<form class="saisie-note" data-pour="' + esc(a.id) + '"><input type="text" maxlength="2000" placeholder="' + (a.type === 'info' ? 'Ajouter un commentaire…' : 'Ajouter une note…') + '" aria-label="Nouvelle note"><button class="btn petit" type="submit" aria-label="Ajouter la note">+</button></form>' : '') + '</div>';
    }
    /** Gestes du fil de notes (sur le conteneur de la vue Suivi). */
    function brancherNotes(racine) {
      racine.addEventListener('click', function (e) {
        var b = e.target.closest('[data-notes]');
        if (b) { var id = b.dataset.notes; notesOuvertes[id] = !notesOuvertes[id]; if (notesOuvertes[id]) focusNote = { id: id }; peindre(); return; }
        var r = e.target.closest('[data-repondre]');
        if (r) { var n = r.dataset.repondre; reponsesOuvertes[n] = !reponsesOuvertes[n]; if (reponsesOuvertes[n]) focusNote = { reponse: n }; peindre(); return; }
        var x = e.target.closest('[data-suppr-note]');
        if (x && !x.disabled) {
          x.disabled = true;   // pas de second envoi pendant le premier
          ecrire({ operation: 'supprimerNote', id: x.dataset.pour, note: x.dataset.supprNote }).catch(function (err) { x.disabled = false; ui.toast(err.message, 'nok'); });
        }
      });
      racine.addEventListener('submit', function (e) {
        var f = e.target.closest('.saisie-note'); if (!f) return;
        e.preventDefault();
        if (f.dataset.envoi) return;   // déjà en cours d'envoi (2e Entrée) : la note ne part qu'une fois
        var i = f.querySelector('input'), b = f.querySelector('button'), t = i.value.trim(); if (!t) return;
        var x = { operation: 'commenterAction', id: f.dataset.pour, texte: t };
        if (f.dataset.reponseA) x.reponseA = f.dataset.reponseA;
        focusNote = f.dataset.reponseA ? { reponse: f.dataset.reponseA } : { id: f.dataset.pour };   // on enchaîne sans recliquer
        // lecture seule plutôt que désactivé : le champ garde le curseur (et le clavier du téléphone reste ouvert)
        f.dataset.envoi = '1'; i.readOnly = true; b.disabled = true;
        var sel = '.saisie-note[data-pour="' + f.dataset.pour + '"]' + (f.dataset.reponseA ? '[data-reponse-a="' + f.dataset.reponseA + '"]' : ':not([data-reponse-a])') + ' input';
        ecrire(x).then(function () { i.value = ''; }, function (err) {
          ui.toast(err.message, 'nok');
          var n = contenu.querySelector(sel); if (n && !n.value) n.value = t;   // la note n'est pas partie (CONFLIT…) : on la rend
        }).then(function () { delete f.dataset.envoi; i.readOnly = false; b.disabled = false; });
      });
    }
    function rendreFocusNote(z) {
      if (!focusNote) return;
      var a = document.activeElement;
      if (z.contains(a) && estTexte(a) && !a.readOnly) { focusNote = null; return; }   // on tape déjà ailleurs : on n'y touche pas
      var sel = focusNote.reponse ? '.saisie-note[data-reponse-a="' + focusNote.reponse + '"] input' : '.saisie-note[data-pour="' + focusNote.id + '"]:not([data-reponse-a]) input';
      focusNote = null;
      var i = z.querySelector(sel); if (i) i.focus();
    }
    /** Carte d'info du journal de bord (décisions, constats) : photos et notes comme une action, sans case ni statut. */
    function carteInfo(a, m) {
      var nouveau = m.nouveau(a), ecr = ctx.peut('ecriture'), der = (a.notes || []).slice(-1)[0];   // v19 : rouge dès la saisie, même avant le 1er CR
      return '<li class="carte-action carte-info' + (nouveau ? ' nouveau' : '') + '" data-carte-el="' + esc(a.id) + '"><span class="date-info">' + esc(ui.jourCourt(a.cree.le.slice(0, 10))) + '</span>' +
        '<div class="corps-action"><div class="texte-action">' + esc(a.texte) + (a._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</div>' +
        (a.responsable ? '<div class="meta-action">@' + esc(a.responsable) + '</div>' : '') +
        (der && !notesOuvertes[a.id] ? '<div class="note-action">💬 ' + esc(der.texte) + ' <span class="attenue">— ' + esc(der.par.split('@')[0]) + ', ' + esc(ui.jour(der.le)) + '</span></div>' : '') +
        CU.bandePhotos(a, ecr) + panneauEdition(a) + panneauNotes(a, m) + '</div>' +
        '<div class="gestes-action gestes" data-code="' + esc(code) + '" data-projet="' + esc(projet) + '" data-id="' + esc(a.id) + '">' + boutonNotes(a) + (ecr ? CU.boutonsPhoto() + gestesEdition() : '') + '</div></li>';
    }
    /** Gestes Modifier / Supprimer des cartes (Suivi) : panneau sous la carte, suppression sans fenêtre (↩ la rattrape, v19). */
    function brancherEdition(racine) {
      racine.addEventListener('click', function (e) {
        var b = e.target.closest('[data-geste]');
        if (b && racine.contains(b)) {
          var id = b.closest('.gestes').dataset.id;
          if (b.dataset.geste === 'modifier') { edition[id] = !edition[id]; peindre(); if (edition[id]) { var c = contenu.querySelector('[data-edition="' + id + '"] input'); if (c) c.focus(); } return; }
          if (b.dataset.geste === 'supprimer' && !b.disabled) {
            b.disabled = true;
            // v19 : « Pas de fenêtre de confirmation » — suppression immédiate, rattrapable par ↩
            ecrireAnnulable({ operation: 'supprimerAction', id: id }, 'Supprimé — ↩ pour annuler').catch(function (err) { b.disabled = false; ui.toast(err.message, 'nok'); });
          }
          return;
        }
        var p = e.target.closest('[data-edition]'); if (!p) return;
        var idp = p.dataset.edition;
        if (e.target.closest('[data-edition-annuler]')) { delete edition[idp]; peindre(); return; }
        var g = e.target.closest('[data-edition-enregistrer]'); if (!g || g.disabled) return;
        g.disabled = true;
        enregistrerEdition(p, true).then(function (ok) { if (ok) peindre(); else g.disabled = false; }, function (err) { g.disabled = false; ui.toast(err.message, 'nok'); });
      });
    }
    /**
     * Enregistre un panneau « Modifier » (son bouton Enregistrer, ou la fenêtre « Modification non enregistrée »).
     * Promesse : vrai = enregistré (ou rien à changer), faux = description vide (v19 : rien n'est enregistré) ; rejet = refus.
     */
    function enregistrerEdition(p, direInchange) {
      var idp = p.dataset.edition, a = parId(doc.actions, idp);
      if (!a) return Promise.resolve(true);
      var info = a.type === 'info', pre = info ? '#ei-' : '#ed-', val = function (k) { var c = p.querySelector(pre + k + '-' + CSS.escape(idp)); return c ? c.value.trim() : ''; };
      var champs = {}, texte = val('desc');
      if (!texte) return Promise.resolve(false);
      if (texte !== a.texte) champs.texte = texte;
      if (val('resp') !== (a.responsable || '')) champs.responsable = val('resp');
      if (!info && (val('dead') || null) !== (a.echeance || null)) champs.echeance = val('dead') || null;
      if (!Object.keys(champs).length) { delete edition[idp]; if (direInchange) ui.toast('Modifié ✓'); return Promise.resolve(true); }
      p.dataset.envoi = '1';
      return ecrireAnnulable({ operation: 'modifierAction', id: idp, champs: champs }, 'Modifié ✓').then(function () { delete edition[idp]; return true; }, function (err) { delete p.dataset.envoi; throw err; });
    }

    var jjmm = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); };
    var jourHeure = function (iso) { return iso ? jjmm(iso) + ' ' + ui.heure(iso) : ''; };
    function peindreSuivi(z, j) {
      var m = CHANTIER_.depuisCR(doc), ecr = ctx.peut('ecriture');
      var tri = CHANTIER_.trierSuivi(doc.actions, j), ouvertes = tri.ouvertes, terminees = tri.terminees;
      var retard = ouvertes.filter(function (a) { return CHANTIER_.etat(a, j) === 'retard'; }).length;
      var forc = doc.forcages.filter(function (f) { return !f.leve; });
      var rdvs = doc.rdv.slice().sort(function (a, b) { return String(a.debut).localeCompare(String(b.debut)); });
      var aTraiter = doc.notes.filter(function (n) { return !n.promu; });   // v19 : statut « trace », 10 dernières
      var journal = doc.actions.filter(function (a) { return a.type === 'info' && !a.archive; }).sort(function (a, b) { return String(b.cree.le).localeCompare(String(a.cree.le)); });
      var archives = doc.actions.filter(function (a) { return a.archive; });

      // Compteurs (v19 stats-strip : Ouvertes / En retard / Terminé) ; « nouvelles depuis le CR » : ajout v2
      var pile = ui.el('<div class="suivi-pile"></div>');
      pile.appendChild(ui.el('<div class="pile chiffres"><span class="puce"><b>' + ouvertes.length + '</b> Ouvertes</span><span class="puce ' + (retard ? 'r' : '') + '"><b>' + retard + '</b> En retard</span><span class="puce ' + (terminees.length ? 'ok' : '') + '"><b>' + terminees.length + '</b> Terminé</span>' +
        (m.dernier ? '<span class="puce r"><b>' + ouvertes.filter(function (a) { return m.nouveau(a); }).length + '</b> nouvelles depuis le CR n°' + m.dernier.numero + '</span>' : '') + '</div>'));

      // ⚠ Forçages actifs et 📝 Notes du journal à traiter (v19 renderForcagesChantier_) : en lecture, masqués si vides
      if (forc.length || aTraiter.length) {
        var gf = ui.el('<div class="suivi-registre"></div>');
        if (forc.length) gf.appendChild(ui.el('<section class="groupe groupe-alerte"><header><h3>⚠ Forçages actifs</h3><span class="compteur">' + forc.length + '</span></header>' +
          forc.map(function (f) {
            return '<div class="rangee"><div class="rangee-ligne"><span class="libelle"><b>' + esc(f.adresse + (f.valeur ? ' = ' + f.valeur : '')) + '</b>' +
              '<small>' + esc([CHANTIER_.LIBELLES_FORCAGE[f.type] || f.type, f.zone, f.automate].filter(Boolean).join(' · ')) + '</small>' +
              '<small>' + esc('Depuis le ' + jourHeure(f.pose.le) + (f.posePar ? ' · par ' + f.posePar : '') + (f.motif ? ' · ' + f.motif : '')) + '</small></span></div></div>';
          }).join('') + '</section>'));
        if (aTraiter.length) gf.appendChild(ui.el('<section class="groupe"><header><h3>📝 Notes du journal à traiter</h3><span class="compteur">' + aTraiter.length + '</span></header>' +
          aTraiter.slice(-10).reverse().map(function (n) {
            return '<div class="rangee"><div class="rangee-ligne"><span class="libelle"><b>' + esc(n.texte) + '</b><small>' + esc(jourHeure(n.le) + (n.details ? ' · ' + n.details : '')) + '</small></span></div></div>';
          }).join('') + '<p class="aide-registre attenue">Lever un shunt, noter, passer une note en action : depuis le 🧭 Cockpit (Synthèse).</p></section>'));
        pile.appendChild(gf);
      }

      // Actions actives ; l'ordre est figé 4 s après un appui sur la pastille ou la case (v19 cartesOrdonnees_)
      var cartes = ouvertes.concat(terminees);
      if (ordreGele) { var pos = {}; ordreGele.forEach(function (id, i) { pos[id] = i; }); cartes.sort(function (x, y) { return (pos[x.id] === undefined ? 1e9 : pos[x.id]) - (pos[y.id] === undefined ? 1e9 : pos[y.id]); }); }
      else ordreVu = cartes.map(function (a) { return a.id; });
      var ga = ui.el('<section class="groupe"><header><span class="pastille-ico">' + AP2.icone('chantier') + '</span><h3>Actions actives</h3>' +
        (ecr && terminees.length ? '<button class="btn petit discret" type="button" data-archiver>Archiver terminés</button>' : '') + '</header>' +
        // E15 / C30 : une seule mention en tête (v19 : sur chaque carte ouverte), seulement si les fiches n'ont pas pu être lues
        (interv && intervNonLues && !M.document('interventions', code, projet) ? '<div class="act-int act-int-non" role="status">📋 interventions non relues</div>' : '') +
        (cartes.length ? '<ul class="liste-actions">' + cartes.map(function (a) { return carteAction(a, j, m); }).join('') + '</ul>' : '<div class="vide"><span class="vide-coche">✓</span><p>Aucune action en cours — bien joué.</p></div>') + '</section>');
      ga.addEventListener('change', function (e) {
        var c = e.target.closest('[data-fait]'); if (!c) return;
        geler();
        ecrireAnnulable({ operation: 'terminerAction', id: c.dataset.fait, fait: c.checked }, (c.checked ? 'Terminée ✓' : 'Réouverte') + ' — ↩ pour annuler').catch(function (err) { ui.toast(err.message, 'nok'); recharger(); });
      });
      ga.addEventListener('click', function (e) {
        var fi = e.target.closest('[data-interv-faire]');
        if (fi) { CU.demanderIntervention(ctx, code, projet, fi.dataset.intervFaire); return; }
        var b = e.target.closest('[data-cycle]');
        if (b) {
          var a = parId(doc.actions, b.dataset.cycle); if (!a) return;
          geler();
          // v19 cycleStatus : la pastille d'une terminée la rouvre « À faire »
          var x = a.statut === 'termine' ? { operation: 'terminerAction', id: a.id, fait: false } : { operation: 'modifierAction', id: a.id, champs: { statut: CYCLE[a.statut] || 'a-faire' } };
          var lib = CHANTIER_.LIBELLES[a.statut === 'termine' ? 'a-faire' : CYCLE[a.statut] || 'a-faire'];
          ecrireAnnulable(x, 'Statut : ' + lib + ' — ↩ pour annuler').catch(function (err) { ui.toast(err.message, 'nok'); });
          return;
        }
        if (e.target.closest('[data-archiver]')) {
          var n = doc.actions.filter(function (z) { return z.type !== 'info' && z.statut === 'termine' && !z.archive; }).length;
          ecrireAnnulable({ operation: 'archiverTermines' }, n + ' item(s) archivé(s)').catch(function (err) { ui.toast(err.message, 'nok'); });
        }
      });
      pile.appendChild(ga);

      // 📅 Rendez-vous rattachés (v19 renderRdvChantier_) : tous, triés ; ✎ Noter, ✕ détacher ; notes liées et → Action
      if (rdvs.length) {
        var quand = function (r) { var d = String(r.debut || ''); return jjmm(d) + (r.journee ? ' (journée)' : ' ' + ui.heure(d) + (r.fin ? '–' + ui.heure(r.fin) : '')); };
        var suite = function (r) {
          return doc.notes.filter(function (n) { return n.origine && n.origine.rdv === r.id; }).map(function (n) {
            var act = n.promu && parId(doc.actions, n.promu);
            return '<div class="note-rdv">📝 ' + esc(n.texte) + (n.promu ? ' · <i>→ action' + (act && !act.archive ? ' : ' + esc(act.texte) : '') + '</i>' : ecr ? ' <button class="btn petit" type="button" data-rdv-promouvoir="' + esc(n.id) + '">→ Action</button>' : '') + '</div>';
          }).join('') + (rdvNoter === r.id ? '<div class="rdv-noter"><input type="text" id="rdv-titre" maxlength="140" placeholder="Note (titre court) *" aria-label="Note (titre court)"><textarea id="rdv-details" maxlength="2000" rows="2" placeholder="Détails (facultatif)" aria-label="Détails"></textarea><button class="btn petit" type="button" data-rdv-envoyer="' + esc(r.id) + '">✎ Noter</button></div>' : '');
        };
        var gr = ui.el('<section class="groupe"><header><h3>📅 Rendez-vous</h3><span class="compteur">' + rdvs.length + '</span></header>' + rdvs.map(function (r) {
          return '<div class="rangee rdv-chantier"><div class="rangee-ligne"><span class="libelle"><b>' + esc(r.titre || '(sans titre)') + '</b><small>' + esc(quand(r) + (r.lieu ? ' · 📍 ' + r.lieu : '')) + '</small></span>' +
            (ecr ? '<span class="valeur rang"><button class="btn petit" type="button" data-rdv-noter="' + esc(r.id) + '" title="Noter au journal, à propos de ce rendez-vous">✎ Noter</button>' +
              '<button class="icone-btn petit" type="button" data-rdv-detacher="' + esc(r.id) + '" title="Détacher du projet (l’agenda n’est pas modifié)" aria-label="Détacher le rendez-vous">✕</button></span>' : '') + '</div>' + suite(r) + '</div>';
        }).join('') + '<p class="aide-registre attenue">Copies de ton agenda : rattacher et mettre à jour depuis le 🧭 Cockpit. ✕ détache (l’agenda n’est jamais modifié). ✎ Noter : une note du journal liée au rendez-vous, → Action pour la passer en action.</p></section>');
        gr.addEventListener('click', function (e) {
          var b = e.target.closest('[data-rdv-detacher],[data-rdv-noter],[data-rdv-envoyer],[data-rdv-promouvoir]'); if (!b || b.disabled) return;
          if (b.dataset.rdvDetacher) { b.disabled = true; ecrireAnnulable({ operation: 'detacherRdv', id: b.dataset.rdvDetacher }, 'Supprimé — ↩ pour annuler').catch(function (err) { b.disabled = false; ui.toast(err.message, 'nok'); }); return; }
          if (b.dataset.rdvNoter) { rdvNoter = rdvNoter === b.dataset.rdvNoter ? '' : b.dataset.rdvNoter; peindre(); var ti = contenu.querySelector('#rdv-titre'); if (ti) ti.focus(); return; }
          // Une écriture hors ↩, comme en v19 (même chemin que le Cockpit)
          if (b.dataset.rdvPromouvoir) { b.disabled = true; ecrire({ operation: 'promouvoirNote', id: b.dataset.rdvPromouvoir }, '✓ Action créée dans « ' + code + ' · ' + nomProjet + ' »').catch(function (err) { b.disabled = false; ui.toast('⚠ ' + err.message, 'nok'); }); return; }
          var titre = (contenu.querySelector('#rdv-titre') || {}).value || '', details = (contenu.querySelector('#rdv-details') || {}).value || '';
          if (!titre.trim()) { ui.toast('⚠ Écris la note.', 'nok'); return; }
          var form = b.closest('.rdv-noter'); form.dataset.envoi = '1'; b.disabled = true;
          ecrire({ operation: 'noter', texte: titre.trim(), details: details, origine: { rdv: b.dataset.rdvEnvoyer } }, '✓ Noté au journal de « ' + code + ' · ' + nomProjet + ' »').then(function () { rdvNoter = ''; peindre(); }, function (err) {
            delete form.dataset.envoi; b.disabled = false; ui.toast('⚠ ' + err.message, 'nok');
          });
        });
        pile.appendChild(gr);
      }

      // Journal de bord (infos)
      var gj = ui.el('<section class="groupe"><header><span class="pastille-ico">' + AP2.icone('journal') + '</span><h3>Journal de bord</h3><span class="compteur">' + journal.length + ' note' + (journal.length !== 1 ? 's' : '') + '</span></header>' +
        (journal.length ? '<ul class="liste-actions">' + journal.map(function (a) { return carteInfo(a, m); }).join('') + '</ul>' : ui.vide('Aucune note pour ce projet.')) + '</section>');
      pile.appendChild(gj);
      // Archives (v19 : seulement s'il y en a)
      if (archives.length) {
        var det = ui.el('<details class="archives"><summary>Archives (' + archives.length + ')</summary></details>');
        det.appendChild(ui.groupe({ titre: 'Actions archivées', icone: 'documents', lignes: archives.map(function (a) {
          return { code: a.type === 'info' ? 'INFO' : 'ACTION', libelle: a.texte, detail: a.responsable ? '@' + a.responsable : '' };
        }) }));
        pile.appendChild(det);
      }
      // Mails rattachés (ajout v2, lecture seule), en dernier
      if (doc.mails.length) pile.appendChild(ui.groupe({ titre: 'Mails rattachés', icone: 'mail', lignes: doc.mails.map(function (x) {
        return { code: ui.jour(x.date), libelle: x.sujet, detail: x.de, valeur: x.lien ? '<a class="btn petit discret" href="' + esc(x.lien) + '" target="_blank" rel="noopener">Ouvrir</a>' : '' };
      }) }));

      var optsPhotos = { code: code, projet: projet, ecr: ecr, apres: recharger, discret: function () { doc = M.chantier(code, projet) || doc; } };
      [ga, gj].forEach(function (g) { brancherEdition(g); CU.brancherPhotos(g, optsPhotos); });
      // Coller ou déposer une image dans un panneau « Modifier » ouvert : photo de cet élément (v19)
      pile.querySelectorAll('[data-edition]').forEach(function (p) { CU.accepterPhotos(p, p, code, projet, p.dataset.edition, recharger); });
      brancherNotes(pile);
      z.appendChild(pile);
      CU.remplirVignettes(z, code, projet);
    }

    /* ---- CR ---- */
    function meta(controle, emis, images) { return { affaire: code, nomAffaire: aff.nom, projet: nomProjet, client: aff.client, site: aff.site, controle: controle, emis: emis, images: images || {}, taille: CU.tailleCR() }; }
    /** Document complet d'un contenu de CR, photos chargées (celles qui manquent sont omises, comme en v19). */
    function documentAvecPhotos(c, controle, emis) {
      return CU.imagesCR(CU.photosDuCR(c, code, projet), CU.tailleCR()).then(function (r) { return CU.documentCR(c, meta(controle, emis, r.images)); });
    }
    /** Dépôt (ou nouvel essai) du document d'un CR émis ; la liste « Derniers CR émis » montre l'état. */
    function deposer(e, remplacer) {
      var p = CU.deposerCR(code, projet, e, remplacer).then(function (d) { doc = d; peindre(); }, function (err) {
        ui.toast(err.code === 'RESEAU' ? 'CR n°' + e.numero + ' : pas encore déposé (hors ligne) — renvoyé tout seul au retour du réseau' : err.message, err.code === 'RESEAU' ? 'info' : 'nok');
        peindre();
      });
      peindre();   // « dépôt en cours… »
      return p;
    }
    /** Bascule « Par projet » / « Par responsable » de l'onglet CR. */
    function basculeCR() {
      var el = ui.el('<div class="rang bascule-cr"><div class="segments" role="radiogroup" aria-label="Compte rendu"><button type="button" role="radio" data-vue-cr="projet" aria-checked="' + (vueCR === 'projet') + '">Par projet</button>' +
        '<button type="button" role="radio" data-vue-cr="resp" aria-checked="' + (vueCR === 'resp') + '">Par responsable</button></div></div>');
      el.addEventListener('click', function (e) { var b = e.target.closest('[data-vue-cr]'); if (!b || b.dataset.vueCr === vueCR) return; vueCR = b.dataset.vueCr; peindre(); });
      return el;
    }
    /** Réglage de la taille des photos (Compact / Normal / Grand), commun aux deux vues. */
    function reglagePhotos() {
      var taille = CU.tailleCR();
      var el = ui.el('<div class="rang reglage-photos"><span class="attenue">Photos</span><div class="segments" role="radiogroup" aria-label="Taille des photos dans le CR">' +
        CU.TAILLES_CR.map(function (t) { return '<button type="button" role="radio" data-taille="' + t[0] + '" aria-checked="' + (t[0] === taille) + '" title="' + esc(t[2]) + '">' + esc(t[1]) + '</button>'; }).join('') + '</div></div>');
      el.addEventListener('click', function (e) { var b = e.target.closest('[data-taille]'); if (!b) return; CU.choisirTailleCR(b.dataset.taille); peindre(); });
      return el;
    }
    /** Chantiers chargés sur l'appareil (affaires en cours) pour le CR par responsable. */
    function chantiersConnus() {
      return projets().map(function (p) {
        var d = M.chantier(p.code, p.projet);
        return d ? { code: p.code, projet: p.projet, nom: p.code + ' · ' + p.nom, doc: d } : null;
      }).filter(Boolean);
    }
    /**
     * Affaires en cours listées mais dont le document n'est pas sur l'appareil : au-delà du préchargement (60 affaires,
     * drapeau « tronque » du serveur), ou ouvertes nulle part. Leurs projets manqueraient au CR par responsable.
     */
    function affairesNonLues() {
      return M.liste().filter(function (a) { return a.statut === 'en-cours' && a.projets > 0 && !M.affaire(a.code); });
    }
    /**
     * Projets des affaires en cours dont le document est chargé mais pas le chantier (fiche ouverte seule dans
     * Affaires, lecture du chantier en échec…) : ils manqueraient aussi au CR par responsable.
     */
    function projetsNonLus() { return projets().filter(function (p) { return !M.chantier(p.code, p.projet); }); }
    /** Ce qui manque au CR par responsable : { affaires, projets, n }. */
    function nonLus() { var a = affairesNonLues(), p = projetsNonLus(); return { affaires: a, projets: p, n: a.length + p.length }; }
    var texteNonLues = function (nl) {
      var l = nl.affaires, p = nl.projets, s = function (n, m) { return n > 1 ? m : ''; }, morceaux = [];
      if (l.length) morceaux.push(l.length + ' affaire' + s(l.length, 's') + ' en cours non chargée' + s(l.length, 's') + ' sur cet appareil (' +
        l.slice(0, 6).map(function (a) { return a.code; }).join(', ') + (l.length > 6 ? '…' : '') + ')');
      if (p.length) morceaux.push(p.length + ' projet' + s(p.length, 's') + ' en cours dont le suivi n\'est pas chargé' + ' (' +
        p.slice(0, 6).map(function (x) { return x.code + ' · ' + x.nom; }).join(', ') + (p.length > 6 ? '…' : '') + ')');
      return morceaux.join(' et ');
    };
    /**
     * En ligne : lit les affaires non chargées puis les chantiers de leurs projets, et les chantiers manquants des
     * affaires déjà chargées (sans relire l'affaire). Un échec reste signalé (l'affaire ou le projet reste « non lu »).
     */
    function lireNonLues() {
      var chantierManquant = function (code, prj) {
        return M.chantier(code, prj) ? Promise.resolve() : M.lireChantier(code, prj).catch(function () { /* projet toujours signalé */ });
      };
      var p = affairesNonLues().reduce(function (p, a) {
        return p.then(function () {
          return M.lireAffaire(a.code).then(function (d) {
            return (d.projets || []).reduce(function (q, pr) { return q.then(function () { return chantierManquant(a.code, pr.id); }); }, Promise.resolve());
          }).catch(function () { /* affaire toujours signalée comme non lue */ });
        });
      }, Promise.resolve());
      return p.then(function () {
        return projetsNonLus().reduce(function (q, pr) { return q.then(function () { return chantierManquant(pr.code, pr.projet); }); }, Promise.resolve());
      });
    }
    /** Avant de composer un CR par responsable : en ligne, relire tous les chantiers (la copie locale peut dater). */
    function relireTout() {
      if (!M.etat().enLigne) return Promise.resolve();
      return M.rafraichir().catch(function () { /* hors ligne entre-temps : copie locale */ }).then(lireNonLues);
    }
    /**
     * Référence du rouge pour un projet imprimé : la date SERVEUR de la copie imprimée (doc.modifie.le, posée par le
     * serveur à chaque écriture et que la projection locale ne touche pas). Tout ce qui n'a pas été imprimé porte une
     * date serveur postérieure et reste rouge, même si l'op part plus tard ou après un CONFLIT. Jamais l'heure de l'appareil.
     */
    function referenceImprimee(d) { return (d.modifie && d.modifie.le) || M.etat().le || '2000-01-01T00:00:00Z'; }

    /* ---- CR par responsable (v19 AT-F68) : tous projets confondus, non numéroté ---- */
    function peindreCRResp(z, j, boutons) {
      var tous = chantiersConnus(), liste = CHANTIER_.responsables(tous), ecr = ctx.peut('ecriture'), nonLues = nonLus();
      if (respChoisi && !liste.some(function (r) { return r.cle === respChoisi; })) respChoisi = '';
      // v19 : « Générer » dans l'en-tête ; « Choisis un responsable : … toutes ses actions, tous projets confondus »
      if (ecr) boutons.appendChild(ui.el('<button class="btn prim" type="button" data-generer-resp' + (respChoisi ? '' : ' disabled') + '>' + AP2.icone('documents') + ' Générer</button>'));
      var aide = ui.el('<p class="aide-cr">Choisis un responsable : <select id="cr-resp" aria-label="Responsable"><option value="">— choisir —</option>' +
        liste.map(function (r) { return '<option value="' + esc(r.cle) + '"' + (r.cle === respChoisi ? ' selected' : '') + '>' + esc(r.libelle) + '</option>'; }).join('') + '</select> <span class="attenue">toutes ses actions, tous projets confondus</span></p>');
      aide.querySelector('#cr-resp').addEventListener('change', function (e) { respChoisi = e.target.value; peindre(); });
      z.appendChild(aide);
      // Affaires non chargées : signalées, avec « Réessayer » (lecture en ligne)
      var avertLus = ui.el('<div class="avert-photos avert-non-lus" role="status"' + (nonLues.n ? '' : ' hidden') + '><span></span> <button class="btn petit" type="button">Réessayer</button></div>');
      avertLus.querySelector('span').textContent = nonLues.n ? '⚠ ' + texteNonLues(nonLues) + ' : leurs actions manquent à ce compte rendu.' : '';
      avertLus.querySelector('button').addEventListener('click', function () {
        if (!M.etat().enLigne) { ui.toast('Réseau requis pour lire ces affaires.', 'info'); return; }
        var b = this; b.disabled = true; b.textContent = 'Lecture…';
        lireNonLues().then(peindre);
      });
      z.appendChild(avertLus);
      z.appendChild(reglagePhotos());   // v19 : le choix Photos est toujours affiché, dans les deux vues
      if (!respChoisi) { z.appendChild(ui.el('<div>' + ui.vide(liste.length ? 'Choisissez un responsable ci-dessus.' : 'Aucun responsable pour le moment (aucune action ne porte de responsable).') + '</div>')); return; }
      var c = CHANTIER_.contenuCRResponsable(tous, respChoisi, j, new Date().toISOString());
      var refs = CU.photosDuCRResp(c), taille = CU.tailleCR();
      var avert = ui.el('<div class="avert-photos" role="status" hidden><span></span> <button class="btn petit" type="button">Recharger les photos</button></div>');
      var apercu = ui.el('<section class="carte apercu-cr"><header>Aperçu — ' + esc(c.responsable) + ' <span class="attenue">' + c.compte.projets + ' projet' + (c.compte.projets > 1 ? 's' : '') + ' · ' + c.compte.requises + ' à faire · ' + c.compte.terminees + ' terminées · ' + c.compte.nouvelles + ' nouvelles</span></header><div class="feuille"></div></section>');
      var feuille = apercu.querySelector('.feuille'), style = '<style>' + CU.STYLE_CR + '</style>';
      var peindreApercu = function (images) { feuille.innerHTML = style + CU.corpsCRResponsable(c, { images: images || {}, taille: taille }); };
      var chargerPhotos = function () {
        if (!refs.length) return Promise.resolve();
        return CU.imagesCR(refs, taille).then(function (r) {
          if (!document.body.contains(feuille)) return;
          peindreApercu(r.images);
          avert.hidden = !r.manquantes;
          avert.querySelector('span').textContent = r.manquantes ? CU.avertissementPhotos(r.manquantes) : '';
        });
      };
      avert.querySelector('button').addEventListener('click', function () {
        var b = this; b.disabled = true; b.textContent = 'Chargement…';
        chargerPhotos().then(function () { b.disabled = false; b.textContent = 'Recharger les photos'; });
      });
      z.appendChild(avert);
      z.appendChild(apercu);
      peindreApercu({}); chargerPhotos();
      var bg = boutons.querySelector('[data-generer-resp]');
      if (bg) bg.addEventListener('click', function () { genererCRResp(c.responsable, respChoisi, bg); });
    }

    /**
     * « Générer » le CR d'une personne, comme en v19 (printCRResponsable) : un clic, sans fenêtre de confirmation.
     * (1) En ligne, relire les chantiers et les affaires non chargées ; s'il en reste d'illisibles, « Imprimer quand
     * même ? » ; (2) composer et imprimer ; (3) dès l'impression lancée, effacer son rouge projet par projet, avec pour
     * référence la date serveur de la copie imprimée. Impression refusée : rien n'est remis à zéro.
     */
    function genererCRResp(nom, cle, b) {
      if (b.disabled) return;
      b.disabled = true;
      relireTout().then(function () {
        var restent = nonLus();
        if (!restent.n) return true;
        return new Promise(function (ok) {
          ui.modale({ titre: 'Imprimer quand même ?', corps: '<p>⚠ ' + esc(texteNonLues(restent)) + ' : leurs actions manqueront à ce compte rendu.</p>', surFermeture: function () { ok(false); },
            actions: [{ libelle: 'Annuler', fn: function () { ok(false); } }, { libelle: 'Imprimer quand même', prim: true, fn: function () { ok(true); } }] });
        });
      }).then(function (go) {
        if (!go) return;
        var tous2 = chantiersConnus(), c2 = CHANTIER_.contenuCRResponsable(tous2, cle, M.aujourdhui(), new Date().toISOString());
        if (!c2.projets.length) throw new Error('Aucune action attribuée à ' + nom + ' : rien à imprimer.');
        var refsRouge = {};
        tous2.forEach(function (t) { refsRouge[t.code + '/' + t.projet] = referenceImprimee(t.doc); });
        return CU.imagesCR(CU.photosDuCRResp(c2), CU.tailleCR()).then(function (r) {
          return CU.imprimerPuis(CU.documentCRResponsable(c2, { images: r.images, taille: CU.tailleCR() }));
        }).then(function () { return effacerRouge(c2, refsRouge); }, function (e) {
          throw new Error(e.message + ' Le compte rendu n’a pas été remis à zéro : le rouge de ' + c2.responsable + ' est gardé.');
        });
      }).catch(function (err) { ui.toast(err.message, 'nok'); }).then(function () { b.disabled = false; });
    }
    /** Efface le rouge de la personne dans chaque projet imprimé (référence : la copie imprimée). */
    function effacerRouge(c2, refsRouge) {
      var une = function (pr, encore) {
        // vus = ce qui a été imprimé pour la personne dans ce projet (lignes et notes) : seul cela perd son rouge.
        var vus = [];
        pr.requises.concat(pr.terminees).forEach(function (l) { vus.push(l.id); (l.notes || []).forEach(function (n) { if (n.id) vus.push(n.id); }); });
        var x = { operation: 'noterCRResponsable', responsable: c2.cle, libelle: c2.responsable, le: refsRouge[pr.code + '/' + pr.projet], vus: vus };
        return M.chantierAppliquer(pr.code, pr.projet, x).catch(function (e) {
          // Révision dépassée (un collègue a écrit depuis) : on relit et on renvoie la MÊME référence, celle de la copie
          // imprimée ; ce qui a été écrit depuis porte une date serveur postérieure et reste donc rouge.
          if (e.code === 'CONFLIT' && encore) return M.rafraichir().then(function () { return une(pr, false); });
          throw e;
        });
      };
      return c2.projets.reduce(function (p, pr) { return p.then(function () { return une(pr, true); }); }, Promise.resolve()).then(function () {
        var local = M.etat().attente > 0;
        ui.toast('Compte rendu de ' + c2.responsable + ' imprimé : rouge remis à zéro dans ' + c2.projets.length + ' projet' + (c2.projets.length > 1 ? 's' : '') + (local ? ' (' + M.quandEnvoi() + ')' : ''), local ? 'info' : 'ok');
        doc = M.chantier(code, projet) || doc; peindre();
      });
    }

    var jourHeureCR = function (iso) { return CU.jourHeure(iso); };
    /** v19 crDoublons_ : n° émis plusieurs fois sans reprise volontaire → { n: [CR…] } (traces gardées, rien n'est renuméroté). */
    function doublons(emis) {
      var par = {}, r = {};
      emis.forEach(function (e) { if (e.reprise !== true) (par[e.numero] = par[e.numero] || []).push(e); });
      Object.keys(par).forEach(function (n) { if (par[n].length > 1) r[n] = par[n].slice().sort(function (a, b) { return String(a.le).localeCompare(String(b.le)); }); });
      return r;
    }
    /** Ligne d'un CR émis (v19 renderJournalCR_) : n°, date et heure, comptes, puis l'état du dépôt dans le Drive. */
    function ligneEmis(e, dbl, ecr) {
      var c = e.compte || {}, p = e.pdf, etat = CU.etatDepot(e.id), pl = function (n, m) { return n + ' ' + m + (n > 1 ? 's' : ''); };
      var comptes = [pl(c.requises || 0, 'requise'), pl(c.terminees || 0, 'terminée'), pl(c.notes || 0, 'note')];
      if (c.clotures) comptes.push(pl(c.clotures, 'clôture'));
      if (c.reports) comptes.push(pl(c.reports, 'report'));
      var enDouble = (dbl[e.numero] || []).some(function (x) { return x.id === e.id; });
      var lien = function (t) { return p && /^https:\/\//.test(p.lien || '') ? ' <a class="crj-lien" href="' + esc(p.lien) + '" target="_blank" rel="noopener">' + t + '</a>' : ''; };
      var arch;
      if (p && p.voie !== 'html') arch = '<span class="crj-ok">✓ PDF déposé dans Suivi chantier/CR</span>' + lien('📄 Réimprimer (PDF du Drive)');
      else if (p) arch = '<span class="crj-ko">⚠ déposé en HTML, pas en PDF</span>' + lien('ouvrir') + (ecr && !doc._local ? ' <button class="btn petit" type="button" data-reessayer="' + esc(e.id) + '"' + (etat === 'envoi' ? ' disabled' : '') + '>Réessayer</button>' : '');
      else if (etat === 'envoi') arch = '<span class="crj-att">dépôt en cours…</span>';
      else if (etat) arch = '<span class="crj-ko">⚠ pas déposé : ' + esc(etat) + '</span>' + (ecr ? ' <button class="btn petit" type="button" data-deposer="' + esc(e.id) + '">Réessayer</button>' : '');
      else if (e.depot !== false && e.par === ctx.moi.email && (doc._local || !M.etat().enLigne)) arch = '<span class="crj-ko">⚠ pas encore déposé (hors ligne)</span> <span class="crj-gris">— gardé sur cet appareil, renvoyé tout seul au retour du réseau</span>';
      else arch = '<span class="crj-gris">non déposé</span>' + (ecr && !doc._local ? ' <button class="btn petit" type="button" data-deposer="' + esc(e.id) + '">Déposer le PDF</button>' : '');
      // Sans PDF déposé, « Réimprimer » refait le document depuis ce qui a été figé à l'émission
      if (!p || p.voie === 'html') arch += ' <button class="btn petit" type="button" data-reimprimer="' + esc(e.id) + '">Réimprimer</button>';
      return '<li><b>CR n°' + e.numero + '</b>' + (enDouble ? ' <span class="crj-ko">⚠ n° en double</span>' : e.reprise === true ? ' <span class="crj-gris">(n° repris volontairement)</span>' : '') +
        ' — émis le ' + esc(jourHeureCR(e.le)) + ' · ' + comptes.join(' · ') + '<br>' + arch + '</li>';
    }

    /**
     * Onglet CR, disposition v19 : titre « Compte rendu » et boutons à droite, bascule Par projet / Par responsable,
     * phrase d'aide, bloc de la réunion (Présents, Prochaine réunion, « Derniers CR émis », case de dépôt), Photos, aperçu.
     */
    function peindreCR(z, j) {
      var tete = ui.el('<div class="rang tete-cr"><h2>Compte rendu</h2><span class="rang cr-boutons"></span></div>');
      var boutons = tete.querySelector('.cr-boutons');
      z.appendChild(tete);
      z.appendChild(basculeCR());
      if (vueCR === 'resp') { peindreCRResp(z, j, boutons); return; }
      var cr = doc.cr || CHANTIER_.vide(code, projet).cr;
      var contenu = CHANTIER_.contenuCR(doc, j, new Date().toISOString());
      var ecr = ctx.peut('ecriture');
      boutons.innerHTML = '<button class="btn" type="button" data-controle title="Imprimer l’aperçu pour relecture : ne consomme pas de numéro, ne dépose rien, garde le rouge « nouveau »">🖨 Contrôle</button>' +
        (ecr ? '<button class="btn prim" type="button" data-generer title="Impression effective : émet le CR (numéro consommé, journal, dépôt dans le Drive)">' + AP2.icone('documents') + ' Générer CR n°' + contenu.numero + '</button>' +
          '<button class="btn" type="button" data-numero title="Changer le numéro du prochain CR">✎ n°</button>' : '');
      z.appendChild(ui.el('<p class="aide-cr attenue">Aperçu du compte rendu. « Générer » émet le CR : numéroté, daté à la minute, listé dans « Derniers CR émis » et, si la case « Déposer chaque CR émis » est cochée, déposé dans le Drive du projet. « Contrôle » imprime le même document marqué « non émis », sans consommer de numéro. « ✎ n° » change le numéro du prochain CR.</p>'));
      // Bloc de la réunion (v19 renderJournalCR_)
      var proposee = cr.prochaine ? '' : CU.prochaine(contenu), emis = (cr.emis || []).slice().reverse(), dbl = doublons(cr.emis || []);
      var nsDbl = Object.keys(dbl).sort(function (a, b) { return a - b; });
      var bloc = ui.el('<section class="carte crj"><div class="corps"><div class="deux-col">' +
        ui.champ('presents', 'Présents', cr.presents, { max: 2000, indice: 'Noms et sociétés — gardés d’un CR à l’autre' }) +
        '<div>' + ui.champ('prochaine', 'Prochaine réunion', proposee || cr.prochaine, { max: 200, indice: 'ex. jeudi 15/10 à 9 h, sur site' }) +
        (proposee ? '<span class="crj-gris">📅 proposée par le prochain rendez-vous rattaché — modifiable</span>' : '') + '</div></div>' +
        (nsDbl.length ? '<div class="crj-ko" role="alert">⚠ ' + nsDbl.map(function (n) { return 'Le CR n°' + n + ' a été émis ' + dbl[n].length + ' fois (' + dbl[n].map(function (e) { return esc(jourHeureCR(e.le)); }).join(' et ') + ')'; }).join(' ; ') +
          ' : en général, deux appareils l’ont numéroté sans s’être échangé leurs données (un n° repris volontairement avec « ✎ n° » n’est pas compté). Les traces sont gardées ; aucun CR émis n’est renuméroté (il est déjà remis). Le prochain CR portera le n°' + contenu.numero + ' — préviens les destinataires si deux documents portent le même numéro.</div>' : '') +
        '<details class="crj-liste"' + (emis.length ? ' open' : '') + '><summary>Derniers CR émis (' + emis.length + ')</summary>' +
        (emis.length ? '<ul>' + emis.slice(0, 6).map(function (e) { return ligneEmis(e, dbl, ecr); }).join('') + '</ul>' +
          (emis.length > 6 ? '<details class="crj-plus"><summary>+ ' + (emis.length - 6) + ' plus anciens</summary><ul>' + emis.slice(6).map(function (e) { return ligneEmis(e, dbl, ecr); }).join('') + '</ul></details>' : '')
          : '<p class="crj-gris">Aucun CR émis pour ce projet. Chaque CR généré sera listé ici, avec sa date, son heure et son PDF.</p>') + '</details>' +
        '<label class="crj-auto"><input type="checkbox" id="cr-depot-auto"' + (cr.depotAuto !== false ? ' checked' : '') + (ecr ? '' : ' disabled') + '> Déposer chaque CR émis dans le Drive du projet (Affaires/' + esc(code) + '/Suivi chantier/CR/)</label></div></section>');
      if (proposee) bloc.querySelector('#ch-prochaine').setAttribute('data-propose', '');
      if (!ecr) bloc.querySelectorAll('#ch-presents,#ch-prochaine').forEach(function (c) { c.disabled = true; });
      var cible = function (id) { return (cr.emis || []).filter(function (x) { return x.id === id; })[0]; };
      bloc.addEventListener('change', function (e) {
        if (!ecr) return;
        if (e.target.id === 'cr-depot-auto') { ecrire({ operation: 'majReunion', depotAuto: e.target.checked }).catch(function (err) { ui.toast(err.message, 'nok'); }); return; }
        var c = e.target.closest('#ch-presents,#ch-prochaine'); if (!c) return;
        var x = { operation: 'majReunion' }; x[c.name] = c.value;
        ecrire(x).catch(function (err) { ui.toast(err.message, 'nok'); });
      });
      bloc.addEventListener('click', function (e) {
        var r = e.target.closest('[data-reimprimer]'), d = e.target.closest('[data-deposer]'), re = e.target.closest('[data-reessayer]');
        if (r) CU.documentEmis(code, projet, cible(r.dataset.reimprimer)).then(CU.imprimer);
        if (d && !d.disabled) { d.disabled = true; deposer(cible(d.dataset.deposer)); }
        if (re && !re.disabled) { re.disabled = true; deposer(cible(re.dataset.reessayer), true); }
      });
      z.appendChild(bloc);
      // Numéro déjà émis (repris avec ✎ n°) : dit à l'écran, jamais imprimé (v19)
      if (contenu.numeroDejaEmis) z.appendChild(ui.el('<div class="avert-photos" role="status">⚠ Le CR n°' + contenu.numero + ' a déjà été émis pour ce projet : il sera marqué « n° repris volontairement » dans « Derniers CR émis ».</div>'));
      // Taille des photos (réglage de l'appareil, toujours affiché comme en v19) et « photo(s) pas encore chargée(s) »
      var taille = CU.tailleCR();
      var avert = ui.el('<div class="avert-photos" role="status" hidden><span></span> <button class="btn petit" type="button">Recharger les photos</button></div>');
      var apercu = ui.el('<section class="carte apercu-cr"><header>Aperçu du CR n°' + contenu.numero + ' <span class="attenue">' + contenu.compte.requises + ' à faire · ' + contenu.compte.terminees + ' terminées · ' + contenu.compte.nouvelles + ' nouvelles' + (contenu.compte.photos ? ' · ' + contenu.compte.photos + ' photo' + (contenu.compte.photos > 1 ? 's' : '') : '') + '</span></header><div class="feuille"></div></section>');
      var feuille = apercu.querySelector('.feuille'), styleApercu = '<style>' + CU.STYLE_CR + '</style>';
      function peindreApercu(images) { feuille.innerHTML = styleApercu + CU.corpsCR(contenu, meta(false, false, images)); }
      function chargerPhotos() {
        var refs = CU.photosDuCR(contenu, code, projet);
        if (!refs.length) return Promise.resolve();
        return CU.imagesCR(refs, taille).then(function (r) {
          if (!document.body.contains(feuille)) return;
          peindreApercu(r.images);
          avert.hidden = !r.manquantes;
          avert.querySelector('span').textContent = r.manquantes ? CU.avertissementPhotos(r.manquantes) : '';
        });
      }
      avert.querySelector('button').addEventListener('click', function () {
        var b = this; b.disabled = true; b.textContent = 'Chargement…';
        chargerPhotos().then(function () { b.disabled = false; b.textContent = 'Recharger les photos'; });
      });
      peindreApercu({});
      z.appendChild(reglagePhotos());
      z.appendChild(avert);
      z.appendChild(apercu);
      chargerPhotos();
      boutons.addEventListener('click', function (e) {
        if (e.target.closest('[data-controle]')) {
          documentAvecPhotos(CHANTIER_.contenuCR(doc, M.aujourdhui(), new Date().toISOString()), true, false).then(function (html) {
            return CU.imprimerPuis(html).then(function () { ui.toast('Impression de contrôle — aucun numéro consommé, rien de déposé'); }, function (err) { ui.toast(err.message, 'nok'); });
          });
        }
        var g = e.target.closest('[data-generer]'); if (g) generer(g);
        if (e.target.closest('[data-numero]')) changerNumero();
      });
    }

    /**
     * « Générer CR n°N » (v19 printCR) : un clic, sans confirmation. Le contenu est figé à la minute (n°, heure de
     * l'appareil, état du projet, taille des photos), imprimé, émis avec ce qui a été imprimé, puis déposé dans le Drive
     * (case cochée) ; hors ligne, le dépôt part tout seul au retour du réseau.
     */
    function generer(b) {
      if (b.disabled) return;
      b.disabled = true;
      var maintenant = new Date().toISOString(), j2 = M.aujourdhui(), taille = CU.tailleCR();
      var c = CHANTIER_.contenuCR(doc, j2, maintenant), depot = !doc.cr || doc.cr.depotAuto !== false;
      c.document = { affaire: code, nomAffaire: aff.nom || '', projet: nomProjet, client: aff.client || '', site: aff.site || '', taille: taille };
      CU.imagesCR(CU.photosDuCR(c, code, projet), taille).then(function (r) {
        var html = CU.documentCR(c, meta(false, true, r.images));
        return ecrire({ operation: 'emettreCR', numero: c.numero, le: maintenant, aujourdhui: j2, instantane: c, reprise: !!c.numeroDejaEmis }).then(function (d) {
          var e = ((d.cr && d.cr.emis) || []).filter(function (x) { return x.le === maintenant && x.numero === c.numero; }).pop() || CHANTIER_.dernierCR(d);
          CU.garderDocumentEmis(e.id, html);
          return CU.imprimerPuis(html).then(function () { return true; }, function () { return false; }).then(function (imprime) {
            var attente = !!d._local;
            ui.toast('CR n°' + e.numero + ' émis le ' + jourHeureCR(e.le) + (depot ? ' — dépôt dans le Drive ' + (!attente ? 'en cours' : M.etat().enLigne ? 'après l’envoi' : 'au retour du réseau') : '') +
              (imprime ? '' : ' — fenêtre d’impression bloquée : réimprime-le depuis « Derniers CR émis »'), imprime ? 'ok' : 'info');
            if (depot && !attente) deposer(e);
          });
        });
      }).catch(function (err) { ui.toast(err.message, 'nok'); }).then(function () { b.disabled = false; });
    }

    /** « ✎ n° » (v19 changerNumeroCR) : numéro du prochain CR ; un n° déjà émis, ou des n° suivants déjà émis, demandent confirmation. */
    function changerNumero() {
      var actuel = (doc.cr && doc.cr.prochainNumero) || 1;
      ui.modale({ titre: 'Numéro du prochain CR', corps: '<div class="formulaire">' + ui.champ('numero', 'Numéro du prochain compte rendu pour « ' + nomProjet + ' » :', String(actuel), { type: 'number' }) + '</div><p class="attenue">(les suivants continueront à partir de lui)</p>',
        actions: [{ libelle: 'Annuler' }, { libelle: 'OK', prim: true, fn: function (mo) {
          var n = Number(String(mo.racine.querySelector('#ch-numero').value).trim());
          if (!Number.isInteger(n) || n < 1 || n > 9999) throw new Error('Un nombre entier, de 1 à 9999.');
          if (n === actuel) return;
          var emisCR = (doc.cr && doc.cr.emis) || [], deja = emisCR.filter(function (e) { return e.numero === n; });
          var apres = emisCR.map(function (e) { return e.numero; }).filter(function (k, i, l) { return k > n && l.indexOf(k) === i; }).sort(function (a, b) { return a - b; });
          var fixer = function () { return ecrire({ operation: 'fixerNumeroCR', numero: n }, 'Prochain CR : n°' + n); };
          if (!deja.length && !apres.length) return fixer();
          var plus = apres.length > 1, lesSuivants = plus ? 'Les CR n°' + apres.join(', ') : 'Le CR n°' + apres[0], reprendront = 'les CR suivants reprendront ' + (plus ? 'ces numéros' : 'ce numéro');
          var texte = (deja.length ? 'Le CR n°' + n + ' a déjà été émis le ' + jourHeureCR(deja[deja.length - 1].le) + '.' : '') +
            (!apres.length ? '' : deja.length ? ' (' + lesSuivants + ' aussi : ' + reprendront + '.)' : lesSuivants + (plus ? ' ont' : ' a') + ' déjà été émis : ' + reprendront + '.');
          setTimeout(function () {
            ui.modale({ titre: 'Numéroter quand même ?', corps: '<p>' + esc(texte) + '</p><p>Numéroter quand même le prochain n°' + n + ' ?</p>', actions: [{ libelle: 'Annuler' }, { libelle: 'OK', prim: true, fn: fixer }] });
          }, 0);
        } }] });
    }

    var vuLe = M.etat().le, vuInterv = signatureInterv();
    arreter = M.sur(function (r) {
      if (!contenu.isConnected) { arreter(); return; }
      var si = signatureInterv();
      if (r.le !== vuLe) { vuLe = r.le; vuInterv = si; recharger(); }   // recharger attend la fin d'une saisie en cours
      else if (M.revChantier(code, projet) !== null && M.revChantier(code, projet) !== doc.rev && !doc._local) { vuInterv = si; recharger(); }   // dépôt d'un CR fait en arrière-plan
      else if (si !== vuInterv) { vuInterv = si; recharger(); }   // fiches liées changées (relecture, saisie dans Interventions)
      if (intervNonLues && r.enLigne) lireInterventions();   // relues au retour du réseau
    });
    // retour sur l'onglet (v19 focus, visibilitychange) : fiches relues au serveur, en ligne
    var auRetour = function () {
      if (!contenu.isConnected) { document.removeEventListener('visibilitychange', auRetour); window.removeEventListener('focus', auRetour); return; }
      if (document.visibilityState !== 'hidden' && M.etat().enLigne) lireInterventions(true);
    };
    if (interv) { document.addEventListener('visibilitychange', auRetour); window.addEventListener('focus', auRetour); }
    lireInterventions(M.etat().enLigne);
    peindre();
    // « Ouvrir » du Cockpit (#chantier/<code>/<projet>/suivi/<id>) : montrer la carte de l'action, centrée et entourée
    // 2,5 s (v19 ckMontrer_ : quelques essais si la carte n'est pas encore peinte).
    if (onglet === 'suivi' && params[3]) (function montrer(essai) {
      if (!contenu.isConnected) return;
      var c = Array.prototype.filter.call(contenu.querySelectorAll('[data-carte-el]'), function (x) { return x.dataset.carteEl === params[3]; })[0];
      if (c) {
        c.scrollIntoView({ block: 'center' }); c.classList.add('montree');
        montree = { id: params[3], fin: Date.now() + 2500 };
        setTimeout(function () { montree = null; contenu.querySelectorAll('.montree').forEach(function (x) { x.classList.remove('montree'); }); }, 2500);
        return;
      }
      if (essai < 15) setTimeout(function () { montrer(essai + 1); }, 200);
    })(0);
    M.lireChantier(code, projet).then(function (d) {
      if (contenu.isConnected && (d.rev !== doc.rev || !!d._local !== !!doc._local)) { doc = d; repeindreBientot(); }
    }).catch(function () { /* copie locale affichée */ });
  }

  AP2.domaine({ id: 'chantier', vues: { chantiers: vueEntree, chantier: vueChantier } });
})();
