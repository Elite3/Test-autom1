/* Essais (v19 AT_Essais, « rapports d'essais industriels ») : les campagnes d'essais d'un projet (FAT, SAT, mise en service).
   Tranche E2, sur le déroulé de la v19 (renderHeader E:5046, renderDashboard E:5153, renderPointCard E:5296, verdict
   rapide E:5336-5453) :
   - Navigation : « Essais » du menu ouvre le dernier projet de l'appareil (sinon le premier de l'affaire choisie), sans
     page intermédiaire ; #essais/<code>/<prj>[/<campagne>[/<point>[/essais]]]. La campagne retenue et le filtre de
     statut sont gardés sur l'appareil (ap2:essais:<code>/<prj>, v19 currentCampaignId / filters) : changer de campagne
     ou de filtre n'écrit JAMAIS rien (R10).
   - En-tête (collant) : « Essais — rapports d'essais industriels » + ?, puis ⚡ Essais de boucles, ✍ Relevé à la main et
     📚 Dossier complet (+ ?) — ces deux derniers seulement si une campagne est ouverte (A1) —, ⋯ (↓ Importer, ↑ Exporter,
     🤖 IA, ⚠ Punch list, 📤 Archiver ; v19 plusBascule_ : focus sur la 1re action, Échap rend le focus à ⋯, clic ou focus
     ailleurs ferme). Les gestes des tranches à venir sont là, grisés (« Arrive avec la tranche En », l'infobulle v19 dans
     aria-label). 📚 et 📤 Archiver (E6) : essais-dossier.js ; ↓ Importer, ↑ Exporter (aussi au rôle lecture) et 🤖 IA (E7) :
     essais-ia.js.
   - Barre projet (sélecteur commun avec le Suivi et les Interventions, + Nouveau projet, 🗑 Archiver projet : libellés v19 des Essais), barre campagne
     (select trié « Nom — Client », + Nouvelle campagne, badge de révision, 🗑 Supprimer campagne → la 1re restante par
     création, A15).
   - Tableau de bord dans l'ordre v19 : méta (saisie retenue, sans repeinture, envoyée à la sortie du champ), 📝 Contexte,
     📚 Documents de référence, progression, filtres, liste, ajout (Entrée crée ET ouvre ; « + Ajouter » vide : « Nouveau
     point »), 🏁 Conclusion générale, ✍ Visas, 📋 Plan d'actions (E5 : ⬇ Export JSON v19, ↗ Envoyer au Suivi chantier X4). Ajout X1 : un volet ouvert le reste
     pendant la session, même après une repeinture (v19 : refermé à chaque geste, B1).
   - Cartes : liseré du statut, ⠿ (glisser à la souris, HTML5, et au doigt par événements pointer : ajout X7), réf., titre,
     « catégorie · contexte », méta, badge, ✓ ✗ ⚠ (verdict rapide : un essai daté du jour local, motif obligatoire pour ⚠,
     anti double appui 600 ms, toast « Essai ajouté · P002 ✓ » avec Annuler 7 s, note sur la carte A4) ; « · en attente de
     synchronisation » tant qu'une saisie du point n'est pas partie (ajout X11). Sous 720 px : réf. et méta masquées.
   - Point (#…/<point>[/essais]) : essais-point.js (E3 : étude, essais, critères ; E4 : photos). Les saisies d'un point,
     d'un essai ou d'un critère passent par la même saisie retenue que la méta de la campagne (data-el : l'élément). Ajouts
     X5 (‹ P003 · P005 › du filtre) et X6 (retour au tableau de bord sur la carte quittée).
   - Rôle « lecture » : écran consultatif (aucune écriture ; ✓ ✗ ⚠, ⠿, + et 🗑 absents ; champs en lecture seule).
   Les fichiers du domaine communiquent par AP2.essais (aucune variable globale). */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI, R = ESSAIS_;
  /** Espace du domaine : essais-point.js (E3, E4), essais-ia.js (E7), essais-boucles.js (E8) s'y rangent. */
  var E = AP2.essais = AP2.essais || {};
  var DERNIER = 'ap2:essais:dernier';
  /** Saisie continue : une frappe part au plus tard au bout de ce délai (v19 : enregistrée à chaque frappe). */
  var RETENIR_MS = 10000;
  /** Anti double appui du verdict rapide (v19 pcDernier, L1-AT-94). */
  var DOUBLE_APPUI_MS = 600;
  var lireLocal = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var ecrireLocal = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* facultatif */ } };
  var a = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
  var copie = function (o) { return o === undefined || o === null ? null : JSON.parse(JSON.stringify(o)); };
  /** Valeur d'un champ d'un élément, « etude.objectif » compris : { a (présent), v }. */
  function lireChamp(el, k) {
    var p = String(k).split('.'), o = el;
    for (var i = 0; i < p.length - 1; i++) { if (!o || typeof o !== 'object') return { a: false }; o = o[p[i]]; }
    return a(o, p[p.length - 1]) ? { a: true, v: o[p[p.length - 1]] } : { a: false };
  }
  /** Point quitté pour revenir au tableau de bord (ajout X6) : { cle: '<code>/<prj>/<campagne>', id }, gardé le temps du retour. */
  E.quittee = null;

  /* Campagne retenue et filtre de statut d'un projet, sur l'appareil (v19 currentCampaignId, filters : état local jamais
     synchronisé). Aucune op n'en sort (R10). */
  function memo(cleP) {
    var o = null;
    try { o = JSON.parse(lireLocal('ap2:essais:' + cleP) || 'null'); } catch (e) { o = null; }
    return o && typeof o === 'object' ? o : {};
  }
  function noterMemo(cleP, champs) {
    var o = memo(cleP);
    Object.keys(champs).forEach(function (k) { o[k] = champs[k]; });
    ecrireLocal('ap2:essais:' + cleP, JSON.stringify(o));
  }
  /** Volets ouverts du tableau de bord ('<campagne>/<volet>' → vrai), gardés pendant la session (ajout X1). */
  var VOLETS = {};
  /*
   * Verdict rapide (v19 pcReserve, pcAnnuler, pcNote, pcDernier) : état de la session, commun aux vues.
   * reserve = { id, motif, err } : formulaire « Motif de la réserve » ouvert sur la carte de ce point ;
   * annuler = { pid, vid, code, projet } : le dernier essai posé (« Annuler » du toast) ;
   * note = { id, verdict } : la carte de ce point dit pourquoi son statut n'est pas le verdict posé (recalculée à chaque rendu) ;
   * dernier = instant de la dernière pose (performance.now) : anti double appui.
   */
  var PC = { reserve: null, annuler: null, note: null, dernier: -1e9 };
  var maintenant = function () { return window.performance && performance.now ? performance.now() : Date.now(); };
  /** Point id → point, pour rattacher à son point une op d'essai ou de critère déjà retirée du document (X11). */
  var PARENTS = {};

  /* « Non » au bandeau « Un seul projet dans l'affaire » : retenu pour ce couple affaire / projet jusqu'au prochain choix d'affaire. */
  var refusSeul = '';
  document.addEventListener('ap2:affaire', function () { refusSeul = ''; });

  function projets() { return CU.projets(); }
  function trouverProjet(cle) { return projets().filter(function (p) { return p.cle === cle; })[0] || null; }

  /** « + Nouveau projet » (v19 promptNewProject) : le formulaire commun « affaire et projet », bouton « Créer le projet ». */
  function nouveauProjet(ctx) {
    if (!AP2.affaires) { ui.toast('Chargement en cours : réessaie dans un instant.', 'info'); return; }
    AP2.affaires.nouveauChantier(ctx, { titre: '＋ Projet', bouton: 'Créer le projet', ouvrir: function (code, prj) { ctx.aller('essais/' + code + '/' + prj); } });
  }

  /** Paragraphes d'une question v19 (confirm : lignes séparées par \n). */
  var paragraphes = function (t) { return t.split('\n\n').map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); };
  /** Question v19 (confirm : OK / Annuler, même texte) → Promise<booléen> ; Échap ou le voile valent Annuler. */
  function question(titre, texte) {
    return new Promise(function (ok) {
      ui.modale({ titre: titre, corps: paragraphes(texte), surFermeture: function () { ok(false); },
        actions: [{ libelle: 'Annuler', fn: function () { ok(false); } }, { libelle: 'OK', prim: true, fn: function () { ok(true); } }] });
    });
  }
  E.question = question;
  /** Saisie v19 (prompt : un champ, OK / Annuler) → Promise<texte | null> ; Entrée vaut OK, Échap ou le voile Annuler. */
  function demander(titre, libelle) {
    return new Promise(function (ok) {
      var fini = false, fin = function (v) { if (!fini) { fini = true; ok(v); } };
      var m = ui.modale({ titre: titre, corps: '<label class="champ" for="ess-demande">' + esc(libelle) + '<input id="ess-demande" type="text" maxlength="' + R.MAX.nom + '" autocomplete="off"></label>',
        surFermeture: function () { fin(null); },
        actions: [{ libelle: 'Annuler', fn: function () { fin(null); } }, { libelle: 'OK', prim: true, fn: function (md) { fin(md.racine.querySelector('#ess-demande').value); } }] });
      m.racine.querySelector('#ess-demande').addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault(); fin(e.target.value); m.fermer();
      });
    });
  }
  /** 'AAAA-MM-JJ' → « JJ/MM/AAAA » (v19 formatDate). */
  function fmtJour(j) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(j || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(j || ''); }
  /** Geste d'une tranche à venir : présent, grisé ; l'infobulle v19 dans aria-label, « Arrive avec la tranche En » au survol et au toucher. */
  function bientot(tranche, html, titreV19, classe) {
    return '<button class="btn petit' + (classe ? ' ' + classe : '') + '" type="button" aria-disabled="true" data-tranche="' + tranche + '" title="Arrive avec la tranche ' + tranche + '" aria-label="' + esc(titreV19) + '">' + html + '</button>';
  }

  /* ---------- « Essais » du menu : le dernier projet de l'appareil (ou le premier), sans page intermédiaire ---------- */
  function vueEntree(zone, ctx) {
    var d = lireLocal(DERNIER), tous = projets().sort(function (x, y) { return x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom); }), aff = ctx.affaire();
    var premier = tous.filter(function (p) { return p.code === aff; })[0] || tous[0];
    var cible = d && tous.some(function (p) { return p.cle === d; }) ? d : (premier && premier.cle);
    if (cible) { ctx.remplacer('essais/' + cible); return; }   // Retour ne revient pas sur « essais »
    ctx.fil([['Essais']]); ctx.contexte(null);
    zone.innerHTML = ui.entete({ surtitre: 'Essais', titre: 'Essais', sousTitre: 'Aucun projet en cours.' }) +
      (ctx.peut('ecriture') ? '<div><button class="btn prim" type="button" id="ess-premier-projet">+ Nouveau projet</button></div>' : '');
    var b = zone.querySelector('#ess-premier-projet');
    if (b) b.addEventListener('click', function () { nouveauProjet(ctx); });
  }

  function vue(zone, params, ctx) {
    if (params.length < 2 || !params[0] || !params[1]) { vueEntree(zone, ctx); return; }
    vueProjet(zone, params, ctx);
  }

  /* ---------- Le projet : en-tête, barres, puis le tableau de bord ou un point ---------- */
  function vueProjet(zone, params, ctx) {
    var code = params[0], projet = params[1], cleP = code + '/' + projet;
    var idCmp = params[2] || '', idPoint = params[3] || '', onglet = params[4] === 'essais' ? 'essais' : 'etude';   // l'onglet change sans repeindre la vue
    var p = trouverProjet(cleP), ecr = ctx.peut('ecriture');
    if (!p) {
      if (lireLocal(DERNIER) === cleP) ecrireLocal(DERNIER, '');
      ctx.fil([['Essais', 'essais']]); ctx.contexte(null);
      zone.innerHTML = ui.vide('Projet introuvable sur cet appareil (archivé, ou affaire close).', '<a class="btn" href="#essais">Choisir un projet</a>');
      return;
    }
    ecrireLocal(DERNIER, cleP);
    // ouvert depuis un autre module (Cockpit, Ma journée) : v19 ouvrirDepuisSynthese_ (A19)
    if (CU.ouvertureAnnoncee(cleP)) ui.toast('Projet ' + p.nom + ' ouvert', 'info');
    ctx.fil([['Essais', 'essais'], [code + ' · ' + p.nom]]);
    ctx.contexte({ titre: 'Essais', libelle: code + ' · ' + p.nom, hash: 'essais/' + cleP });

    zone.innerHTML = '<div class="vue-essais' + (ecr ? '' : ' lecture') + '">' +
      '<div class="ess-entete" id="ess-entete">' +
      '<h1 class="ess-titre">Essais<span class="ess-sous">— rapports d\'essais industriels</span><a class="ess-aide" href="#aide/essais/essais" title="Aide" aria-label="Aide : Essais">?</a></h1>' +
      '<div class="ess-actions" id="ess-actions"></div></div>' +
      '<section class="ess-tete">' +
      '<div class="ess-barre-projet"><label class="selecteur-chantier"><span class="sr">Projet</span><select id="ess-projet"></select></label>' +
      (ecr ? '<button class="btn petit" type="button" id="ess-nouveau-projet">+ Nouveau projet</button>' +
        '<button class="btn petit danger" type="button" id="ess-archiver" title="Archiver le projet actif (non destructif : ses documents restent dans le dossier de l’affaire)">🗑 Archiver projet</button>' : '') + '</div>' +
      '<div class="bandeau-seul" id="ess-seul" role="status" hidden></div>' +
      '<div class="ess-barre-campagne" id="ess-barre-campagne"></div></section>' +
      '<div class="ess-ecran" id="ess-ecran"><div class="chargement" role="status">Chargement…</div></div></div>';

    // la zone sert aussi aux vues suivantes : les écouteurs vont sur les éléments de CETTE vue
    var racine = zone.querySelector('.vue-essais'), ecran = zone.querySelector('#ess-ecran'), $ = function (s) { return racine.querySelector(s); };
    var doc = M.document('essais', code, projet), lu = !!doc, erreurLecture = '';
    var vivante = function () { return ecran.isConnected; };
    var sigProjets = '', sigActions = '', sigBarre = '';
    /* Ce qui est affiché : la copie du document peinte, tenue à jour par les saisies de l'appareil (une frappe ne repeint
       jamais : sa propre écriture revient du magasin identique à ce qui est montré). */
    var montre = null, affiche = '', attendue = false, vus = {};
    /* Gestes de cet écran partis et pas encore revenus : tant qu'il en reste, la réponse du premier (qui ne contient pas
       encore les suivants : OK puis re-toucher, deux choix de liste) ne repeint pas l'écran en arrière ; une seule
       repeinture, s'il le faut, quand le dernier est revenu. */
    var enVol = 0;
    /* Sortie d'un champ pendant qu'un geste est en vol (relecture attendue) : repeinte au retour du dernier geste, même si
       le focus est alors dans un autre champ ; tout de suite, le document n'aurait pas encore le geste (en ligne, il n'y
       entre qu'à la réponse) et l'écran reviendrait en arrière (Validé, En attente, Validé). */
    var auRetour = false;
    function suivi(p) {
      enVol++;
      var fin = function () {
        if (--enVol || !vivante() || !doc) return;
        if (auRetour) { auRetour = false; if (attendue) { peindreTout(); return; } }
        if (signer(doc) === affiche) return;
        if (enSaisie()) attendue = true; else if (!doigt && !glisse) peindreTout();
      };
      p.then(fin, fin);
      return p;
    }

    function campagnes() { return (doc && doc.campagnes) || []; }
    /** La campagne affichée : celle de l'adresse, sinon celle retenue sur l'appareil, sinon la 1re par création (A15). */
    function courante() {
      var cs = campagnes();
      if (idCmp) return cs.filter(function (c) { return c.id === idCmp; })[0] || null;
      var m = memo(cleP).cmp;
      return cs.filter(function (c) { return c.id === m; })[0] || cs[0] || null;
    }
    function filtre() {
      var f = memo(cleP).filtre;
      return R.FILTRES.some(function (x) { return x.cle === f; }) ? f : 'all';
    }
    var saisieOk = function () { return ecr && lu && !!courante(); };
    var hashProjet = 'essais/' + cleP;
    var hashTableau = function (c) { return hashProjet + '/' + c.id; };

    /* ---- Sélecteur de projet et bandeau « Un seul projet dans l'affaire » (comme le Suivi et les Interventions) ---- */
    function peindreProjets() {
      var sel = $('#ess-projet'), b = $('#ess-seul'), tous = projets();
      if (document.activeElement !== sel) { sel.innerHTML = CU.optionsProjets(tous, cleP, ctx, ''); sel.value = cleP; }
      var aff = ctx.affaire(), seul = CU.seulAOuvrir(tous, ctx, cleP);
      if (!seul || refusSeul === aff + '\n' + seul.cle) { b.hidden = true; b.innerHTML = ''; return; }
      if (b.dataset.cle === seul.cle && !b.hidden) return;
      b.dataset.cle = seul.cle; b.hidden = false;
      b.innerHTML = '<span>Un seul projet dans l’affaire ' + esc(aff) + ' : « ' + esc(seul.nom) + ' ». L’ouvrir ?</span>' +
        '<button class="btn petit prim" type="button" data-seul="ouvrir">Ouvrir</button><button class="btn petit" type="button" data-seul="non">Non</button>';
    }
    $('#ess-projet').addEventListener('change', function (e) { ctx.aller('essais/' + e.target.value); });
    $('#ess-seul').addEventListener('click', function (e) {
      var q = e.target.closest('[data-seul]'); if (!q) return;
      var b = $('#ess-seul'), cle = b.dataset.cle, aff = ctx.affaire();
      b.hidden = true;
      if (q.dataset.seul !== 'ouvrir') { refusSeul = aff + '\n' + cle; return; }
      var seul = CU.seulAOuvrir(projets(), ctx, cleP);
      if (seul && seul.cle === cle) ctx.aller('essais/' + seul.cle);
    });
    document.addEventListener('ap2:affaire', function changer() {
      if (!vivante()) { document.removeEventListener('ap2:affaire', changer); return; }
      peindreProjets();
    });
    var bProjet = $('#ess-nouveau-projet');
    if (bProjet) bProjet.addEventListener('click', function () { nouveauProjet(ctx); });
    /* 🗑 Archiver projet (v19 confirmArchiveProject : « et ses N campagne(s) ») : l'archivage de projet commun */
    var bArchiver = $('#ess-archiver');
    if (bArchiver) bArchiver.addEventListener('click', function () {
      if (!AP2.affaires) { ui.toast('Chargement en cours : réessaie dans un instant.', 'info'); return; }
      AP2.affaires.archiverProjet(code, projet, function () { ctx.aller('essais'); }, { outil: 'essais', n: campagnes().length });
    });

    /* ---- En-tête : ⚡ ✍ 📚 ⋯ (v19 renderHeader E:5046 ; ✍ et 📚 seulement avec une campagne, A1) ---- */
    function htmlActions(c) {
      return (ecr ? bientot('E8', '⚡<span class="ess-lib"> Essais de boucles</span>', 'Importer le CSV d\'une campagne d\'essais de boucles : une fiche par écart, un récapitulatif nommé pour les conformes', 'ess-boucles') : '') +
        (ecr && c ? bientot('E8', '✍<span class="ess-lib"> Relevé à la main</span>', 'Relever les boucles à la main, repère par repère — même contrôle et mêmes fiches que l\'import', 'ess-releve') : '') +
        // 📚 (E6, essais-dossier.js) : aussi au rôle lecture, qui n'y trouve que « 👁 Pour relecture » ; son « ? » mène à la section de l'aide
        (c ? '<button class="btn petit ess-dossier" type="button" id="ess-dossier" title="Dossier complet avec toutes les preuves — pour diffusion (la révision monte) ou pour relecture (elle reste)">📚<span class="ess-lib"> Dossier complet</span></button>' +
          '<a class="ess-aide" href="#aide/essais/essais-dossier" title="Aide" aria-label="Aide : dossier PDF">?</a>' : '') +
        // title v19 sans « historique, pièces » tant qu'ils sont reportés (il dirait faux, plan § 7)
        '<button class="btn petit" type="button" id="ess-plus" aria-haspopup="true" aria-expanded="false" aria-controls="ess-plus-menu" aria-label="Autres actions" title="Autres actions : importer, exporter, IA, punch list, archiver">⋯</button>' +
        '<div class="ess-plus-menu" id="ess-plus-menu" hidden>' +
        // ↓ et 🤖 (E7, essais-ia.js) : écriture seulement ; ↑ Exporter aussi au rôle lecture (un téléchargement n'écrit rien)
        (ecr ? '<button class="btn petit" type="button" id="ess-importer" title="Importer une sauvegarde">↓ Importer</button><input type="file" id="ess-fichier" accept=".json,application/json" hidden>' : '') +
        '<button class="btn petit" type="button" id="ess-exporter" title="Exporter une sauvegarde JSON">↑ Exporter</button>' +
        (ecr ? '<button class="btn petit" type="button" id="ess-ia" title="Préparer une campagne avec une IA : copier le prompt, coller sa réponse, importer">🤖 IA</button>' : '') +
        (c ? '<button class="btn petit" type="button" id="ess-punch" title="Ce qui reste à lever : points rejetés ou sous réserve, observations, actions ouvertes — sur une ou deux pages">⚠ Punch list</button>' : '') +
        (ecr && c ? '<button class="btn petit" type="button" id="ess-archiver-dossier" title="Déposer ce dossier dans le Drive du projet">📤 Archiver</button>' : '') + '</div>';
    }
    function peindreActions() {
      var c = lu ? courante() : null, sig = c ? 'c' : '-';
      if (sig === sigActions) return;
      fermerPlus(false);
      sigActions = sig;
      $('#ess-actions').innerHTML = htmlActions(c);
    }
    /* ⋯ (v19 plusBascule_, E:5097-5126) : focus sur la 1re action ; Échap ferme et rend le focus à ⋯ ; un clic ailleurs, le
       focus qui sort ou une action choisie ferment ; un 2e clic sur ⋯ referme. État non mémorisé. */
    var bPlus = function () { return $('#ess-plus'); }, menuPlus = function () { return $('#ess-plus-menu'); };
    function fermerPlus(rendreFocus) {
      var m = menuPlus(), b = bPlus();
      if (!m || m.hidden) return;
      m.hidden = true; b.setAttribute('aria-expanded', 'false');
      if (rendreFocus) b.focus();
    }
    $('#ess-entete').addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (t && t.id === 'ess-punch') { fermerPlus(false); imprimerPunch(); return; }
      if (t && t.id === 'ess-dossier') { if (DOS) DOS.choisir(); return; }
      if (t && t.id === 'ess-archiver-dossier') { fermerPlus(false); if (DOS) DOS.archiver(); return; }
      if (t && t.id === 'ess-exporter') { fermerPlus(false); if (FIC) FIC.exporter(t); return; }
      if (t && t.id === 'ess-importer') { fermerPlus(false); var choix = $('#ess-fichier'); if (choix && FIC) choix.click(); return; }
      if (t && t.id === 'ess-ia') { fermerPlus(false); if (!lu) { ui.toast('Campagnes non lues : réessaie quand elles seront chargées.', 'nok'); return; } if (FIC) FIC.ia(); return; }
      if (t && t.id === 'ess-plus') {
        var m = menuPlus();
        if (!m.hidden) { fermerPlus(false); return; }
        m.hidden = false; t.setAttribute('aria-expanded', 'true');
        var premiere = m.querySelector('button:not([disabled])');
        if (premiere) premiere.focus();
      }
    });
    // ↓ Importer : le fichier choisi (v19 fileInputRestore) ; le même fichier peut être choisi de nouveau
    $('#ess-entete').addEventListener('change', function (e) {
      if (e.target.id !== 'ess-fichier') return;
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f && FIC) FIC.importer(f);
    });
    function horsMenu(e) {
      if (!vivante()) { document.removeEventListener('keydown', echap); document.removeEventListener('click', horsMenu); document.removeEventListener('focusin', horsMenu); return; }
      var m = menuPlus(), b = bPlus();
      // v19 : tout clic hors de ⋯ ferme, y compris sur une action du menu ; le focus, lui, peut parcourir le menu
      if (!m || m.hidden || b.contains(e.target) || (e.type === 'focusin' && m.contains(e.target))) return;
      fermerPlus(false);
    }
    function echap(e) {
      if (!vivante()) return horsMenu(e);
      var m = menuPlus();
      if (e.key === 'Escape' && m && !m.hidden) { e.preventDefault(); e.stopPropagation(); fermerPlus(true); }
    }
    document.addEventListener('keydown', echap);
    document.addEventListener('click', horsMenu);
    document.addEventListener('focusin', horsMenu);
    // geste d'une tranche à venir (en-tête, menu) : rien ne se fait, on le dit
    racine.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tranche]');
      if (!t || !racine.contains(t)) return;
      e.preventDefault();
      ui.toast('Arrive avec la tranche ' + t.getAttribute('data-tranche'), 'info');
    });

    /**
     * ⚠ Punch list (v19 imprimerPunchList E:5983) : la campagne affichée, datée à la minute, imprimée par le cadre caché
     * de l'appli ; JAMAIS déposée dans le Drive. Refus du navigateur : « Impression refusée par le navigateur. ».
     */
    function imprimerPunch() {
      var c = lu ? courante() : null;
      if (!c) { avertir('Punch list', 'Aucune campagne sélectionnée.'); return; }
      CU.imprimerPuis(AP2.essaisDocs.punchList(c)).then(null, function () { ui.toast('Impression refusée par le navigateur.', 'nok'); });
    }

    /* ---- Barre campagne (v19 E:5077-5091) : select trié par nom, + Nouvelle campagne, badge de révision, 🗑 ---- */
    function htmlBarreCampagne() {
      var cs = campagnes(), c = lu ? courante() : null;
      var tri = cs.slice().sort(function (x, y) { return String(x.nom || '').localeCompare(String(y.nom || '')); });
      var options = !lu ? '<option value="">— campagnes non lues —</option>' : (cs.length ? '' : '<option value="">— aucune campagne —</option>') +
        tri.map(function (x) { return '<option value="' + esc(x.id) + '"' + (c && x.id === c.id ? ' selected' : '') + '>' + esc(x.nom) + (x.client ? ' — ' + esc(x.client) : '') + '</option>'; }).join('');
      return '<label class="ess-sel-campagne"><span class="sr">Campagne</span><select id="ess-campagne"' + (lu ? '' : ' disabled') + '>' + options + '</select></label>' +
        (ecr ? '<button class="btn petit" type="button" id="ess-nouvelle"' + (lu ? '' : ' disabled') + '>+ Nouvelle campagne</button>' : '') +
        (c ? '<span class="ess-rev' + (c.revision ? '' : ' vide') + '" id="ess-rev" title="Indice de révision du dernier dossier diffusé (monte à chaque dossier imprimé « pour diffusion » ; une impression « pour relecture » le laisse tel quel)">' +
          (c.revision ? 'Rév. ' + esc(c.revision) + ' · ' + esc(fmtJour(c.revisionDate)) : 'Aucun rapport généré') + '</span>' +
          (ecr ? '<button class="btn petit danger" type="button" id="ess-suppr-campagne">🗑 Supprimer campagne</button>' : '') : '');
    }
    function peindreBarreCampagne() {
      var z = $('#ess-barre-campagne'), h = htmlBarreCampagne();
      if (h === sigBarre || z.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;   // liste ouverte : on ne la referme pas sous le doigt
      sigBarre = h; z.innerHTML = h;
    }
    $('#ess-barre-campagne').addEventListener('change', function (e) {
      if (e.target.id !== 'ess-campagne' || !e.target.value) return;
      // v19 switchCampaign : état local seulement (rien n'est écrit), le tableau de bord de la campagne
      noterMemo(cleP, { cmp: e.target.value });
      ctx.remplacer(hashProjet + '/' + e.target.value);
    });
    $('#ess-barre-campagne').addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.id === 'ess-nouvelle') nouvelleCampagne();
      else if (t.id === 'ess-suppr-campagne') supprimerCampagne();
    });
    /** + Nouvelle campagne (v19 promptNewCampaign) : « Nom de la campagne : » ; vide → « Nouvelle campagne » ; Annuler → rien. La campagne créée s'ouvre. */
    function nouvelleCampagne() {
      if (!ecr || !lu) return;
      demander('Nouvelle campagne', 'Nom de la campagne :').then(function (nom) {
        if (nom === null) return;
        var op = M.nouvelOp(), id = 'cmp-' + op.replace(/^op-/, ''), x = { operation: 'creerCampagne', creeLe: new Date().toISOString() };
        if (nom.trim()) x.nom = nom.trim();
        return M.appliquer('essais', code, projet, x, { op: op }).then(function (d) {
          if (!d || !R.trouverCampagne(d, id)) return;
          noterMemo(cleP, { cmp: id });
          if (vivante()) ctx.remplacer(hashProjet + '/' + id);
        });
      }).then(null, function (err) { ui.toast(err.message, 'nok'); });
    }
    /** 🗑 Supprimer campagne (v19 confirmDeleteCampaign) : puis la 1re restante, dans l'ordre de création (A15). */
    function supprimerCampagne() {
      var c = courante(); if (!c || !ecr) return;
      question('Supprimer la campagne', 'Supprimer la campagne "' + c.nom + '" et tous ses points ? Cette action est irréversible.').then(function (oui) {
        if (!oui) return;
        return M.appliquer('essais', code, projet, { operation: 'supprimerCampagne', id: c.id }).then(function (d) {
          var reste = ((d && d.campagnes) || []).filter(function (x) { return x.id !== c.id; })[0] || null;
          noterMemo(cleP, { cmp: reste ? reste.id : '' });
          if (vivante()) ctx.remplacer(hashProjet + (reste ? '/' + reste.id : ''));
        });
      }).then(null, function (err) { ui.toast(err.message, 'nok'); });
    }

    /* ======================= Le document : ce qui est affiché, ce qui attend ======================= */
    /** Points dont une saisie attend dans la file (ajout X11) : l'op rattachée à son point (point, essai, critère, photo). */
    function pointsEnAttente() {
      var cle = 'essais:' + cleP, s = {};
      M.file().forEach(function (o) {
        if (o.cle !== cle || !o.x) return;
        var id = pointDeOp(o.x, o.id);
        if (id) s[id] = true;
      });
      return s;
    }
    function pointDeOp(x, opId) {
      var base = String(opId || '').replace(/^op-/, '');
      if (x.operation === 'creerPoint' || x.operation === 'dupliquerPoint') return 'pt-' + base;
      if (x.point) return String(x.point);
      var id = x.id || x.essai;
      if (R.typeDe(id) === 'point') return id;
      var t = doc && id ? R.localiser(doc, id) : null;
      if (t && t.point) return t.point.id;
      return PARENTS[id] || '';
    }
    /** Signature de ce qui est montré : le document (sans révision ni marques d'écriture) et, sur le tableau de bord, les points en attente (X11). */
    function signer(d) {
      if (!d) return '';
      return JSON.stringify(d, function (k, v) { return k === 'rev' || k === 'modifie' || k === 'cree' || k === '_local' ? undefined : v; }) +
        (idPoint ? '' : '\n' + Object.keys(pointsEnAttente()).sort().join(','));
    }
    /**
     * Une saisie de l'appareil : la copie montrée la porte déjà, telle que les règles la gardent (texte court rogné,
     * « etude.objectif » dans l'étude) ; aucune repeinture.
     */
    function montrer(id, k, v) {
      var t = montre && R.localiser(montre, id);
      if (!t) return;
      var x = { operation: 'modifier', id: id, champs: {}, avant: {} };
      x.champs[k] = v;
      try { R.appliquer(montre, x, { op: 'op-montre', par: '', le: '' }); }
      catch (e) {
        // refusée par les règles (le magasin le dira) : la frappe est montrée telle quelle
        var p = String(k).split('.'), o = t.el;
        for (var i = 0; i < p.length - 1; i++) o = o[p[i]] = o[p[i]] && typeof o[p[i]] === 'object' ? o[p[i]] : {};
        o[p[p.length - 1]] = v;
      }
      affiche = signer(montre);
    }
    /* Sortie d'un champ en cours (change, focusout) : le focus n'a pas encore rejoint le champ suivant (document.activeElement
       = body). L'envoi qu'elle lance prévient tout de suite les écouteurs du magasin ; une repeinture à ce moment
       détruirait le champ touché avant qu'il ne prenne le focus (clic perdu). Elle compte comme une saisie : la
       repeinture attendue suit, une fois le focus arrivé (focusout, setTimeout 0), qui le rend au champ. */
    var sortie = false;
    function envoyerEnSortie() { sortie = true; try { envoyer(); } finally { sortie = false; } }
    function enSaisie() {
      if (sortie) return true;
      var el = document.activeElement;
      return !!(el && racine.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && ['checkbox', 'radio', 'file', 'range', 'button', 'submit'].indexOf(el.type) < 0);
    }

    /* ======================= Saisie continue de la campagne (méta, volets) ======================= */
    function envoyer() { return M.envoyer('essais', code, projet).catch(function () { /* la file réessaiera */ }); }
    /**
     * Écrit un champ d'un élément (campagne, point, essai, critère) : retenu (frappe, envoyé à la sortie du champ ou au
     * plus 10 s après), ou tout de suite (case, bouton radio, liste, bascule OK / NOK). Une seule op « modifier » par
     * élément tant qu'elle attend (le magasin fond les frappes). L'écran d'un point met à jour en place ce qui en dépend
     * (V.apresSaisie : statut d'un critère, badges, résumé), sans repeinture.
     */
    function saisir(id, k, valeur, immediat) {
      if (!saisieOk()) return Promise.resolve(null);
      var src = (montre && R.localiser(montre, id)) || (doc && R.localiser(doc, id));
      if (!src) return Promise.resolve(null);
      var cle = id + ':' + k, avant = {}, champs = {}, vu = lireChamp(src.el, k);
      /* « avant » : la valeur MONTRÉE (copie peinte), jamais celle du document à jour : une écriture d'un collègue reçue
         pendant la saisie (repeinture différée) n'est pas à l'écran, la fusion par champ (R1) doit la voir en conflit */
      avant[k] = a(vus, cle) ? vus[cle] : (vu.a ? vu.v : '');
      champs[k] = valeur;
      vus[cle] = valeur;
      montrer(id, k, valeur);
      if (V.apresSaisie) V.apresSaisie(id, k);
      // révision de la copie montrée : une écriture reçue pendant la saisie (pas encore peinte) est contrôlée par le serveur
      var opts = { rev: montre ? montre.rev : undefined };
      if (!immediat) opts.retenir = RETENIR_MS;
      return suivi(M.appliquer('essais', code, projet, { operation: 'modifier', id: id, champs: champs, avant: avant }, opts)).then(null, function (err) {
        if (vivante()) ui.toast(err.message, 'nok');
        throw err;
      });
    }
    /** L'élément d'un champ saisi : data-el (point, essai, critère, campagne du libellé Protocole), sinon la campagne affichée. */
    function elementDe(el) { var c = courante(); return (el.dataset && el.dataset.el) || (c ? c.id : ''); }
    ecran.addEventListener('input', function (e) {
      var el = e.target, k = el.dataset && el.dataset.champ;
      // une liste s'écrit à son « change », tout de suite (comme la v19 onchange)
      if (k && ecr && el.type !== 'checkbox' && el.type !== 'radio' && el.tagName !== 'SELECT') { saisir(elementDe(el), k, el.value, false).catch(function () {}); return; }
      // motif de la réserve : gardé pour les repeintures (v19 : pcReserve.motif)
      if (el.hasAttribute && el.hasAttribute('data-pc-motif') && PC.reserve) { PC.reserve.motif = el.value; PC.reserve.err = false; }
    });
    ecran.addEventListener('change', function (e) {
      var el = e.target, k = el.dataset && el.dataset.champ;
      if (!k || !ecr) return;
      if (el.type === 'checkbox') { saisir(elementDe(el), k, el.checked, true).catch(function () {}); return; }
      if (el.type === 'radio') { if (el.checked) saisir(elementDe(el), k, el.value, true).catch(function () {}); return; }
      if (el.tagName === 'SELECT') { saisir(elementDe(el), k, el.value, true).catch(function () {}); return; }
      envoyerEnSortie();   // sortie d'un champ modifié : l'envoi part
    });
    /* Relecture venue d'ailleurs pendant une saisie : repeinte à la sortie du champ (v19 repeindreSiLibre_ : au blur de
       l'élément actif, quel qu'il soit). Écouté sur toute la vue : les sélecteurs de projet et de campagne sont hors de
       l'écran ; repeinture complète (barres, adresse d'une campagne ou d'un point supprimé ailleurs), comme suivre(). */
    racine.addEventListener('focusout', function (e) {
      var t = e.target;
      if (t.id === 'ess-projet') setTimeout(function () { if (vivante() && document.activeElement !== t) peindreProjets(); }, 0);
      /* même vers un autre champ de l'écran (v19 : render au blur, comme la fiche des Interventions ; peindreEcran lui rend
         focus et curseur) : sinon ce champ montrerait l'ancienne valeur et la frappe finirait en faux conflit. Seul un
         sélecteur de projet ou de campagne (hors de l'écran) qui prend le focus la diffère jusqu'à sa sortie : peindreTout
         ne le change pas sous le doigt, la repeinture serait faite à moitié. */
      if (t.dataset && t.dataset.champ && ecran.contains(t)) envoyerEnSortie();
      if (attendue && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) setTimeout(function () {
        if (!vivante() || !attendue || (enSaisie() && !ecran.contains(document.activeElement))) return;
        if (enVol) auRetour = true; else peindreTout();
      }, 0);
    });
    /* Avant de quitter (autre page, Retour, onglet masqué ou fermé) : ce qui est retenu part. Retour d'un point vers le
       tableau de bord (bouton, Retour du navigateur ou d'Android) : la carte quittée est retenue (ajout X6). */
    var sansCarte = false;
    /** Légende de photo en cours de frappe : enregistrée en quittant le champ (Q11), avant de changer de page, onglet masqué ou fermé compris. */
    function quitterLegende() {
      var l = document.activeElement;
      if (l && ecran.contains(l) && l.hasAttribute('data-legende')) l.blur();
    }
    ctx.avantDeQuitter(function (vise) {
      quitterLegende();
      var c = lu ? courante() : null;
      if (idPoint && c && !sansCarte && (vise === '#' + hashTableau(c) || vise === '#' + hashProjet) && R.trouverPoint(doc, idPoint)) E.quittee = { cle: cleP + '/' + c.id, id: idPoint };
      envoyer();
      return true;
    });
    function masque(ev) {
      if (!vivante()) { document.removeEventListener('visibilitychange', masque); window.removeEventListener('pagehide', masque); return; }
      if (ev.type === 'pagehide' || document.visibilityState !== 'visible') { quitterLegende(); envoyer(); }
    }
    document.addEventListener('visibilitychange', masque);
    window.addEventListener('pagehide', masque);
    // volets (ajout X1) : un volet ouvert le reste pendant la session, d'une repeinture à l'autre, campagne par campagne
    ecran.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d || !d.matches || !d.matches('details[data-volet]') || d.hasAttribute('data-tranche')) return;
      var c = courante(); if (c) VOLETS[c.id + '/' + d.getAttribute('data-volet')] = d.open;
    }, true);

    /* ======================= Écran : tableau de bord (v19 renderDashboard E:5153) ou point ======================= */
    function htmlTableau(c) {
      if (!c) {
        return '<div class="ess-vide"><h3>Aucune campagne</h3><p>Crée une première campagne pour commencer à ajouter des points d\'essai.</p>' +
          (ecr ? '<button class="btn prim" type="button" id="ess-creer-campagne">+ Créer une campagne</button>' : '') + '</div>';
      }
      var ro = ecr ? '' : ' readonly', dis = ecr ? '' : ' disabled';
      var val = function (k) { return esc(a(c, k) && c[k] !== null && c[k] !== undefined ? c[k] : ''); };
      var indice = function (t) { return esc(t).replace(/\n/g, '&#10;'); };
      var champ = function (k, libelle, ph, max) {
        return '<div class="ess-champ"><label for="ess-c-' + k + '">' + libelle + '</label><input id="ess-c-' + k + '" type="text" data-champ="' + k + '" maxlength="' + max + '" value="' + val(k) + '" placeholder="' + esc(ph) + '"' + ro + '></div>';
      };
      var zone = function (k, ph) { return '<textarea id="ess-c-' + k + '" data-champ="' + k + '" maxlength="' + R.MAX.texte + '" placeholder="' + indice(ph) + '"' + ro + '>' + val(k) + '</textarea>'; };
      var volet = function (cle, titre, meta, corps) {
        return '<details class="ess-volet" data-volet="' + cle + '"' + (VOLETS[c.id + '/' + cle] ? ' open' : '') + '><summary>' + titre + ' <span class="ess-volet-meta">' + esc(meta) + '</span></summary><div class="ess-volet-corps">' + corps + '</div></details>';
      };
      // 1. Méta (v19 E:5166) : saisie à la frappe, sans repeinture
      var h = '<div class="ess-meta">' + champ('nom', 'Campagne', 'Nom de la campagne', R.MAX.nom) + champ('client', 'Client', 'Nom du client', R.MAX.court) +
        champ('machine', 'Machine / Installation', 'Machine ou installation', R.MAX.court) + champ('site', 'Site', 'Site / lieu', R.MAX.court) +
        champ('auteur', 'Auteur / Responsable', 'Auteur du rapport', R.MAX.court) + '</div>';
      // 2-3. Contexte & objectif, Documents de référence (v19 E:5176-5193)
      var nIntro = String(c.introduction || '').trim().length;
      var nRefs = String(c.references || '').trim().split('\n').filter(function (l) { return l.trim(); }).length;
      h += volet('contexte', '📝 Contexte & objectif général', nIntro > 0 ? nIntro + ' caractères' : 'à renseigner',
        zone('introduction', 'Contexte de la campagne d\'essais : pourquoi, périmètre, contraintes, objectif général à atteindre, livrables attendus…'));
      h += volet('references', '📚 Documents de référence', nRefs > 0 ? nRefs + ' référence' + (nRefs > 1 ? 's' : '') : 'à renseigner',
        zone('references', 'Une référence par ligne :\nNF EN 60204-1 — Sécurité des machines\nCdC client réf. CDC-2025-042 v1.2\nPlan d\'implantation PI-101 ind. C\nSpécification firmware v3.1.4') +
        '<div class="ess-aide-texte">Une ligne = une référence. Apparaîtra en page de garde du rapport PDF.</div>');
      // 4. Progression (v19 E:5196) : cachée sans point
      var s = R.progression(c), pct = function (v) { return s.total > 0 ? Math.round(v * 10000 / s.total) / 100 : 0; };
      if (s.total) {
        h += '<div class="ess-progression"><span><strong>' + s.ok + '</strong>/' + s.total + ' validés · <span class="ess-rouge">' + s.nok + ' rejetés</span> · ' + s.enCours + ' en cours</span>' +
          '<div class="ess-barre" aria-hidden="true"><div class="s-ok" style="width:' + pct(s.ok) + '%"></div><div class="s-nok" style="width:' + pct(s.nok) + '%"></div><div class="s-wip" style="width:' + pct(s.wip) + '%"></div></div></div>';
      }
      // 5. Filtres (v19 E:5215) : gardés sur l'appareil, jamais écrits
      var f = filtre(), n = R.compteFiltres(c);
      h += '<div class="ess-filtres" role="group" aria-label="Filtrer les points">' + R.FILTRES.map(function (x) {
        return '<button type="button" class="ess-puce" data-filtre="' + x.cle + '" aria-pressed="' + (f === x.cle) + '">' + esc(x.libelle) +
          (x.cle !== 'all' && n[x.cle] ? '<span class="ess-sep"> · </span><span class="ess-n">' + n[x.cle] + '</span>' : '') + '</button>';
      }).join('') + '</div>';
      // 6. Liste
      var l = R.filtrer(c.points, f), attente = pointsEnAttente();
      h += !l.length ? '<div class="ess-vide">' + ((c.points || []).length ? '<p>Aucun point ne correspond à ce filtre.</p>' : '<h3>Aucun point d\'essai</h3><p>Ajoute un premier point ci-dessous pour commencer.</p>') + '</div>'
        : '<div class="ess-liste" id="ess-liste">' + l.map(function (p) { return carte(p, !!attente[p.id]); }).join('') + '</div>';
      // 7. Ajout (v19 E:5249) : Entrée crée et ouvre ; « + Ajouter » vide crée « Nouveau point »
      if (ecr) {
        h += '<div class="ess-ajout"><input id="ess-ajout" type="text" data-garder maxlength="' + R.MAX.nom + '" placeholder="Titre du nouveau point d\'essai — Entrée pour ajouter" aria-label="Titre du nouveau point d\'essai">' +
          '<button class="btn prim" type="button" id="ess-ajouter">+ Ajouter</button></div>';
      }
      // 8. Conclusion générale (v19 E:5258), position du PDF
      var nConc = String(c.conclusion || '').trim().length, pos = c.positionConclusion === 'debut' ? 'debut' : 'fin';
      var radio = function (v, t) { return '<label><input type="radio" name="ess-pos-' + esc(c.id) + '" value="' + v + '" data-champ="positionConclusion"' + (pos === v ? ' checked' : '') + dis + '><span>' + t + '</span></label>'; };
      h += volet('conclusion', '🏁 Conclusion générale', nConc > 0 ? nConc + ' caractères' : 'à renseigner après les essais',
        '<div class="ess-position"><span>Position dans le rapport PDF :</span>' + radio('debut', 'Après la page de garde (début)') + radio('fin', 'Après les points (fin)') + '</div>' +
        zone('conclusion', 'Verdict global de la campagne, points en suspens, recommandations, prochaines étapes…\n\nExemple :\nL\'ensemble des essais est validé sous réserve de la reprise du point P004 (étanchéité raccord 7) avant mise en service. Une re-vérification du point P002 est recommandée après 50 h de fonctionnement.'));
      // 9. Visas du procès-verbal (v19 E:5279)
      var visas = c.visas !== false;
      var champVisa = function (k, libelle, ph) { return '<label for="ess-c-' + k + '">' + libelle + '<input id="ess-c-' + k + '" type="text" data-champ="' + k + '" maxlength="' + (k === 'visaObjet' ? R.MAX.nom : R.MAX.court) + '" value="' + val(k) + '" placeholder="' + esc(ph) + '"' + ro + '></label>'; };
      h += volet('visas', '✍ Visas du procès-verbal', visas ? (c.visaObjet || 'Procès-verbal d’essais') + ' — en fin de dossier' : 'non imprimés',
        '<label class="ess-visa-case"><input type="checkbox" data-champ="visas"' + (visas ? ' checked' : '') + dis + '> Imprimer le bloc de visas (client et intégrateur : nom, date, visa)</label>' +
        '<div class="ess-visa-grille">' + champVisa('visaObjet', 'Objet', 'Procès-verbal d’essais (ex. PV de FAT)') + champVisa('visaClient', 'Pour le client', 'Nom, fonction') +
        champVisa('visaIntegrateur', 'Pour l’intégrateur', c.auteur || 'Nom, fonction') + '</div>');
      // 10. Plan d'actions (v19 renderActionPlan E:2777)
      h += htmlPlan(c);
      return h;
    }

    /**
     * 📋 Plan d'actions (v19 renderActionPlan E:2777) : « N/M terminé(s) » ou « à renseigner » ; « ⬇ Export JSON » dès une
     * action (ne replie pas le volet), et « ↗ Envoyer au Suivi chantier » à côté (ajout X4 : écriture, si le Suivi est
     * dans la cible). Une action : case (title « Marquer terminé » / « Marquer à faire »), description sur une ligne qui
     * grandit, 🗑 (« Supprimer cette action ? »), Responsable, Échéance, notes « ↳ » avec ✕ SANS question, « Ajouter une
     * note — Entrée pour valider ». Vide : « Aucune action pour l'instant. » ; « + Ajouter » sans texte : rien (A9).
     */
    function htmlPlan(c) {
      var acts = c.actions || [], faites = acts.filter(function (x) { return x.statut === 'fait'; }).length, ro = ecr ? '' : ' readonly';
      var meta = acts.length ? faites + '/' + acts.length + ' terminé' + (faites !== 1 ? 's' : '') : 'à renseigner';
      var envoi = ecr && acts.length && ctx.domaine && ctx.domaine('chantier');
      var h = '<details class="ess-volet ess-plan" data-volet="plan"' + (VOLETS[c.id + '/plan'] ? ' open' : '') + '><summary>📋 Plan d\'actions <span class="ess-volet-meta">' + esc(meta) + '</span>' +
        (acts.length ? '<span class="ess-plan-boutons"><button class="btn petit ess-export" type="button" id="ess-export">⬇ Export JSON</button>' +
          (envoi ? '<button class="btn petit ess-envoyer" type="button" id="ess-envoyer" title="Envoyer les actions de ce plan au Suivi chantier du même projet (une action déjà envoyée n’est pas doublée)">↗ Envoyer au Suivi chantier</button>' : '') + '</span>' : '') +
        '</summary><div class="ess-volet-corps">';
      h += acts.length ? acts.map(function (x) {
        var id = esc(x.id), fait = x.statut === 'fait', notes = x.notes || [];
        return '<div class="ess-act' + (fait ? ' fait' : '') + '" id="ess-act-' + id + '" data-act="' + id + '">' +
          '<div class="ess-act-tete">' +
          '<button type="button" class="ess-act-case' + (fait ? ' coche' : '') + '" data-act-case="' + id + '" aria-pressed="' + fait + '" title="' + (fait ? 'Marquer à faire' : 'Marquer terminé') + '" aria-label="' + (fait ? 'Marquer à faire' : 'Marquer terminé') + '"' + (ecr ? '' : ' disabled') + '>' + (fait ? '<span>✓</span>' : '') + '</button>' +
          '<textarea class="ess-act-desc" rows="1" id="ess-a-' + id + '-description" data-el="' + id + '" data-champ="description" maxlength="' + R.MAX.action + '" placeholder="Description de l\'action…" aria-label="Description de l\'action"' + ro + '>' + esc(x.description) + '</textarea>' +
          (ecr ? '<button type="button" class="ess-act-suppr" data-act-suppr="' + id + '" title="Supprimer" aria-label="Supprimer cette action">🗑</button>' : '') + '</div>' +
          '<div class="ess-act-meta"><label for="ess-a-' + id + '-responsable">Responsable</label><input type="text" class="ess-act-resp" id="ess-a-' + id + '-responsable" data-el="' + id + '" data-champ="responsable" maxlength="' + R.MAX.court + '" value="' + esc(x.responsable) + '" placeholder="Nom…"' + ro + '>' +
          '<label for="ess-a-' + id + '-echeance">Échéance</label><input type="date" class="ess-act-ech" id="ess-a-' + id + '-echeance" data-el="' + id + '" data-champ="echeance" value="' + esc(x.echeance) + '"' + ro + '></div>' +
          (notes.length ? '<div class="ess-act-notes">' + notes.map(function (n) {
            return '<div class="ess-act-note"><span>↳ ' + esc(n.texte) + '</span>' + (ecr ? '<button type="button" class="ess-act-note-suppr" data-note-suppr="' + esc(n.id) + '" data-act="' + id + '" title="Supprimer" aria-label="Supprimer la note">✕</button>' : '') + '</div>';
          }).join('') + '</div>' : '') +
          (ecr ? '<div class="ess-act-note-champ"><input type="text" id="ess-a-' + id + '-note" data-note-ajout="' + id + '" data-garder maxlength="' + R.MAX.note + '" placeholder="Ajouter une note — Entrée pour valider" aria-label="Ajouter une note"></div>' : '') +
          '</div>';
      }).join('') : '<p class="ess-plan-vide">Aucune action pour l\'instant.</p>';
      if (ecr) {
        h += '<div class="ess-ajout ess-plan-ajout"><input id="ess-plan-ajout" type="text" data-garder maxlength="' + R.MAX.action + '" placeholder="Nouvelle action — Entrée pour ajouter" aria-label="Nouvelle action">' +
          '<button class="btn prim petit" type="button" id="ess-plan-ajouter">+ Ajouter</button></div>';
      }
      return h + '</div></details>';
    }

    /** Carte d'un point (v19 renderPointCard E:5296). */
    function carte(p, attente) {
      var st = R.statutEffectif(p), vs = p.essais || [];
      var nv = vs.length, nc = vs.reduce(function (t, v) { return t + ((v.criteres || []).length); }, 0);
      var ni = (((p.etude || {}).photos) || []).length + vs.reduce(function (t, v) { return t + ((v.photos || []).length); }, 0);
      var id = esc(p.id);
      return '<div class="ess-carte" id="ess-carte-' + id + '" data-st="' + esc(st) + '" data-id="' + id + '" tabindex="0"' + (ecr && !(PC.reserve && PC.reserve.id === p.id) ? ' draggable="true"' : '') + '>' +
        (ecr ? '<span class="ess-poignee" title="Glisser pour réordonner" aria-hidden="true">⠿</span>' : '') +
        '<div class="ess-ref">' + esc(p.ref) + '</div>' +
        '<div class="ess-principal"><div class="ess-titre-pt">' + esc(p.titre || 'Sans titre') + (attente ? ' <span class="ess-attente">· en attente de synchronisation</span>' : '') + '</div>' +
        '<div class="ess-contexte">' + esc(p.categorie || '') + (p.categorie && p.contexte ? ' · ' : '') + esc(p.contexte || '') + '</div></div>' +
        '<div class="ess-meta-pt">' + (nv ? '<span title="Essais">' + nv + ' essai' + (nv > 1 ? 's' : '') + '</span>' : '') +
        (nc ? '<span title="Critères">' + nc + ' critère' + (nc > 1 ? 's' : '') + '</span>' : '') + (ni ? '<span title="Images">🖼 ' + ni + '</span>' : '') + '</div>' +
        '<span class="ess-badge b-' + esc(st) + '">' + esc(R.libelle(st)) + '</span>' + (ecr ? zoneVerdict(p) : '') + '</div>';
    }
    /** ✓ ✗ ⚠ sur la carte (v19 pcZoneHtml_ E:5357), ou le formulaire du motif ; puis la note (A4), recalculée à chaque rendu. */
    function zoneVerdict(p) {
      var id = esc(p.id), dis = saisieOk() ? '' : ' disabled', h = '<div class="ess-zone" data-pc-zone>';
      if (PC.reserve && PC.reserve.id === p.id) {
        h += '<div class="ess-pc-form"><input type="text" id="ess-motif" data-pc-motif data-pid="' + id + '" maxlength="' + R.MAX.motif + '" value="' + esc(PC.reserve.motif) + '" placeholder="Motif de la réserve" aria-label="Motif de la réserve">' +
          '<button type="button" class="btn prim" id="ess-motif-valider" data-pc-valider data-pid="' + id + '">Valider</button>' +
          '<button type="button" class="btn" id="ess-motif-annuler" data-pc-annuler data-pid="' + id + '">Annuler</button>' +
          (PC.reserve.err ? '<span class="ess-pc-err" role="alert">Le motif est obligatoire.</span>' : '') + '</div>';
      } else {
        h += '<button type="button" class="ess-pc ess-pc-ok" id="ess-pc-ok-' + id + '" data-pc-act="ok" data-pid="' + id + '" aria-label="Essai validé aujourd’hui" title="Essai validé aujourd’hui"' + dis + '>✓</button>' +
          '<button type="button" class="ess-pc ess-pc-nok" id="ess-pc-nok-' + id + '" data-pc-act="nok" data-pid="' + id + '" aria-label="Essai rejeté aujourd’hui" title="Essai rejeté aujourd’hui"' + dis + '>✗</button>' +
          '<button type="button" class="ess-pc ess-pc-reserve" id="ess-pc-reserve-' + id + '" data-pc-act="reserve" data-pid="' + id + '" aria-label="Accepté sous réserve… (le motif est demandé)" title="Accepté sous réserve… (le motif est demandé)"' + dis + '>⚠</button>';
      }
      // recalculée : vide dès que le statut rejoint le verdict posé (v19 L1-AT-95)
      var note = PC.note && PC.note.id === p.id ? R.noteVerdict(p, PC.note.verdict) : '';
      if (note) h += '<span class="ess-pc-note">' + esc(note) + '</span>';
      return h + '</div>';
    }

    function contenu() {
      if (!lu) {
        // un document illisible n'est pas un document vide (C30 : ni « Aucune campagne », ni zéros)
        return erreurLecture ? '<div class="ess-vide" role="status">Essais non lus ' + esc(erreurLecture) + '</div>' : '<div class="chargement" role="status">Chargement…</div>';
      }
      var c = courante();
      if (idPoint && c) {
        var pt = R.trouverPoint(doc, idPoint);
        return E.htmlPoint ? E.htmlPoint(pt, { hashTableau: hashTableau(c), onglet: onglet, campagne: c, categories: R.categories(doc), ecr: ecr, voisins: voisins() }) : '';
      }
      return htmlTableau(c);
    }
    /* ---- Ajout X5 : le point voisin dans la liste FILTRÉE du tableau de bord (ordre de la campagne) ---- */
    var hashPoint = function (c, id) { return hashTableau(c) + '/' + id + (onglet === 'essais' ? '/essais' : ''); };
    /** { prec, suiv, hash(id) } : les points du filtre juste avant et juste après le point affiché (qu'il soit dans le filtre ou non). */
    function voisins() {
      var c = lu ? courante() : null, ps = (c && c.points) || [], i = -1, r = { prec: null, suiv: null }, dans = {};
      if (!c) return r;
      r.hash = function (id) { return hashPoint(c, id); };
      ps.forEach(function (p, n) { if (p.id === idPoint) i = n; });
      if (i < 0) return r;
      R.filtrer(ps, filtre()).forEach(function (p) { dans[p.id] = true; });   // la règle du tableau de bord
      var garde = function (p) { return !!dans[p.id]; };
      for (var j = i - 1; j >= 0 && !r.prec; j--) if (garde(ps[j])) r.prec = ps[j];
      for (j = i + 1; j < ps.length && !r.suiv; j++) if (garde(ps[j])) r.suiv = ps[j];
      return r;
    }
    /** Ouvre le point voisin à la place de celui-ci (même onglet) : Retour et « ← Retour au tableau de bord » mènent toujours au tableau. */
    function allerVoisin(id) {
      var c = courante(); if (!c || !R.trouverPoint(doc, id)) return;
      var h = hashPoint(c, id);
      try { history.replaceState(history.state, '', '#' + h); } catch (e) { /* historique refusé : simple changement d'adresse */ }
      ctx.remplacer(h);
    }
    /** Onglet du point (v19 setTab : rien n'est écrit) : dans l'adresse, sans entrée d'historique ni nouvelle vue. */
    function changerOnglet(o) {
      var c = courante();
      if (!c || !idPoint || (o !== 'etude' && o !== 'essais') || o === onglet) return;
      onglet = o;
      try { history.replaceState(history.state, '', '#' + hashPoint(c, idPoint)); } catch (e) { /* historique refusé */ }
      peindreEcran();
    }
    /** Repeint l'écran ; le champ où l'on était garde le focus et son curseur ; les volets ouverts le restent (X1). */
    function peindreEcran() {
      var ac = document.activeElement && ecran.contains(document.activeElement) ? document.activeElement : null;
      var actif = ac ? ac.id : '', valeur = ac ? ac.value : '', sel = null;
      try { if (ac && typeof ac.selectionStart === 'number') sel = [ac.selectionStart, ac.selectionEnd]; } catch (e) { sel = null; }
      var garde = {};
      [].forEach.call(ecran.querySelectorAll('[data-garder]'), function (i) { if (i.id) garde[i.id] = i.value; });
      (doc && doc.campagnes || []).forEach(function (c) {
        (c.points || []).forEach(function (pt) { (pt.essais || []).forEach(function (v) { PARENTS[v.id] = pt.id; (v.criteres || []).forEach(function (k) { PARENTS[k.id] = pt.id; }); }); });
      });
      ecran.innerHTML = contenu();
      Object.keys(garde).forEach(function (id) { var i = document.getElementById(id); if (i && ecran.contains(i)) i.value = garde[id]; });
      ajusterPlan();
      montre = copie(doc); affiche = signer(montre); attendue = false; vus = {};
      if (V && V.apresPeinture) V.apresPeinture();
      if (lu) { var c = courante(); if (c) noterMemo(cleP, { cmp: c.id }); }
      // ajout X6 : de retour d'un point, la carte quittée est montrée (centrée) et reçoit le focus, après le « haut de page » de la vue
      var q = E.quittee;
      if (q && lu && !idPoint && c && q.cle === cleP + '/' + c.id) {
        E.quittee = null;
        setTimeout(function () {
          var k = document.getElementById('ess-carte-' + q.id);
          if (!k || !ecran.contains(k)) return;
          if (k.scrollIntoView) k.scrollIntoView({ block: 'center' });
          k.focus({ preventScroll: true });
        }, 0);
      }
      if (!actif) return;
      var el = document.getElementById(actif);
      if (!el || !ecran.contains(el)) return;
      // légende en cours de frappe : écrite seulement en quittant le champ (Q11), le document ne l'a pas encore ; une
      // repeinture (retour d'un geste parti d'un autre champ) ne la perd pas
      if (ac.hasAttribute('data-legende') && el.hasAttribute('data-legende') && el.value !== valeur) el.value = valeur;
      el.focus({ preventScroll: true });
      try { if (sel) { if (el.value === valeur) el.setSelectionRange(sel[0], sel[1]); else el.setSelectionRange(el.value.length, el.value.length); } } catch (e) { /* type sans curseur */ }
    }
    function peindreTout() {
      peindreActions(); peindreBarreCampagne();
      // adresse d'une campagne ou d'un point qui n'existe plus (supprimé ici ou ailleurs) : la campagne, sinon le projet
      if (lu && idCmp && !courante()) { ctx.remplacer(hashProjet); return; }
      if (lu && idPoint && !R.trouverPoint(doc, idPoint)) { ctx.remplacer(hashTableau(courante())); return; }
      peindreEcran();
    }

    /* ======================= Gestes du tableau de bord ======================= */
    function ecrire(x, opts) {
      return suivi(M.appliquer('essais', code, projet, x, opts)).then(function (d) {
        if (d && d.avertissement) ui.toast(d.avertissement, 'info');
        return d;
      });
    }
    /* Ouvrir un point (v19 openPoint : onglet 1, haut de page) ; il est marqué « ouvert depuis le tableau de bord », le retour
       y revient par l'historique (Retour du navigateur et d'Android compris). */
    function ouvrirPoint(id) {
      var c = courante(); if (!c) return;
      var h = hashTableau(c) + '/' + id;
      try { history.pushState({ ap2Essais: cleP + '/' + c.id }, '', '#' + h); } catch (e) { /* historique refusé : simple changement d'adresse */ }
      ctx.aller(h);
    }
    /** « ← Retour au tableau de bord » (v19 closePoint) ; sansCarte : le point vient d'être supprimé, aucune carte à retrouver (X6). */
    function retourTableau(sans) {
      var c = courante(); if (!c) { ctx.remplacer(hashProjet); return; }
      if (sans) sansCarte = true;
      if (history.state && history.state.ap2Essais === cleP + '/' + c.id) history.back(); else ctx.remplacer(hashTableau(c));
    }
    /** Ajout d'un point (v19 createPoint puis openPoint) : un à la fois (un double appui n'en crée pas deux), puis il s'ouvre. */
    var creation = false;
    function ajouterPoint(titre) {
      var c = courante();
      if (!c || creation || !saisieOk()) return;
      creation = true;
      var op = M.nouvelOp(), id = 'pt-' + op.replace(/^op-/, ''), x = { operation: 'creerPoint', campagne: c.id, creeLe: new Date().toISOString() };
      if (titre) x.titre = titre;
      ecrire(x, { op: op }).then(function (d) {
        creation = false;
        if (vivante() && d && R.trouverPoint(d, id)) ouvrirPoint(id);
      }, function (err) { creation = false; ui.toast(err.message, 'nok'); });
    }
    /** ⠿ (v19 reorderPoints) : le point déplacé est posé juste avant la carte visée. */
    function deplacer(src, cible) {
      if (!src || !cible || src === cible || !saisieOk()) return;
      ecrire({ operation: 'deplacerPoint', id: src, avant: cible }).then(null, function (err) { ui.toast(err.message, 'nok'); });
    }

    ecran.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-pc-zone]')) { e.preventDefault(); verdictClic(e); return; }   // ni ouverture du point, ni glisser (v19 : capture)
      if (t.closest('#ess-retour')) { e.preventDefault(); retourTableau(); return; }
      if (planClic(e)) return;
      if (t.closest('#ess-creer-campagne')) { nouvelleCampagne(); return; }
      if (t.closest('#ess-ajouter')) {
        var i = ecran.querySelector('#ess-ajout'), v = i ? i.value.trim() : '';
        if (i) i.value = '';
        ajouterPoint(v);
        return;
      }
      var f = t.closest('[data-filtre]');
      if (f) {
        // v19 setFilter : état de l'appareil seulement (rien n'est écrit, R10)
        noterMemo(cleP, { filtre: f.getAttribute('data-filtre') });
        peindreEcran();
        return;
      }
      if (t.closest('.ess-poignee')) return;   // v19 : toucher ⠿ n'ouvre pas le point
      var c = t.closest('.ess-carte');
      if (c && ecran.contains(c)) ouvrirPoint(c.getAttribute('data-id'));
    });
    ecran.addEventListener('keydown', function (e) {
      var t = e.target;
      // plan d'actions (v19 E:2817, E:2830) : Entrée ajoute la note ou l'action ; champ vide → rien
      if (e.key === 'Enter' && (t.id === 'ess-plan-ajout' || (t.hasAttribute && t.hasAttribute('data-note-ajout')))) {
        e.preventDefault();
        if (t.id === 'ess-plan-ajout') ajouterAction(t); else ajouterNote(t);
        return;
      }
      if (t.id === 'ess-ajout' && e.key === 'Enter') {
        e.preventDefault();
        var v = t.value.trim();
        if (v) { t.value = ''; ajouterPoint(v); }
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-pc-motif')) {
        // v19 E:5449 : Échap annule, Entrée valide
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermerMotif(t.getAttribute('data-pid')); }
        else if (e.key === 'Enter') { e.preventDefault(); valider(t.getAttribute('data-pid')); }
        return;
      }
      if (t.classList && t.classList.contains('ess-carte') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ouvrirPoint(t.getAttribute('data-id')); }
    });

    /* ---- 📋 Plan d'actions (v19 E:2644-2838) : chaque geste est une op ; le plan se repeint à son retour ---- */
    /** Écrit puis repeint (v19 : render() après chaque geste du plan) ; le champ où l'on est garde focus et curseur. */
    function gestePlan(x) {
      return ecrire(x).then(function (d) { if (vivante() && !enVol) peindreTout(); return d; }, function (err) { ui.toast(err.message, 'nok'); throw err; });
    }
    /** « Nouvelle action — Entrée pour ajouter » et « + Ajouter » : champ vide → rien (A9 ; v19 createActionItem). */
    function ajouterAction(i) {
      var c = courante(), v = i ? i.value.trim() : '';
      if (!c || !v || !saisieOk()) return;
      i.value = '';
      gestePlan({ operation: 'creerAction', campagne: c.id, description: v, creeLe: new Date().toISOString() }).catch(function () { if (vivante() && !i.value) i.value = v; });
    }
    /** « Ajouter une note — Entrée pour valider » (v19 addActionNote : texte rogné, jamais vide). */
    function ajouterNote(i) {
      var v = i.value.trim(), id = i.getAttribute('data-note-ajout');
      if (!v || !saisieOk()) return;
      i.value = '';
      gestePlan({ operation: 'ajouterNote', action: id, texte: v, creeLe: new Date().toISOString() }).catch(function () { if (vivante() && !i.value) i.value = v; });
    }
    /** Clics du plan : ⬇, ↗, case, 🗑, ✕ de note, + Ajouter. Rend vrai si le clic était pour lui. */
    function planClic(e) {
      var t = e.target, b;
      if ((b = t.closest('#ess-export'))) { e.preventDefault(); exporterPlan(); return true; }        // v19 preventDefault : le volet ne se replie pas
      if ((b = t.closest('#ess-envoyer'))) { e.preventDefault(); envoyerAuSuivi(b); return true; }
      if ((b = t.closest('#ess-plan-ajouter'))) { ajouterAction(ecran.querySelector('#ess-plan-ajout')); return true; }
      if ((b = t.closest('[data-act-case]'))) {
        if (b.disabled || !saisieOk()) return true;
        var id = b.getAttribute('data-act-case'), act = R.trouverAction(montre || doc, id) || R.trouverAction(doc, id);
        if (!act) return true;
        // v19 updateActionItem(status) puis render() : « fait » pose la date de fin, « à faire » l'efface (règle partagée) ;
        // la case bascule tout de suite (copie montrée comprise) : un 2e appui pendant l'aller-retour la remet « à faire »
        var avant = act.statut, x = { operation: 'modifier', id: id, champs: { statut: avant === 'fait' ? 'a-faire' : 'fait' }, avant: { statut: avant } };
        montrerOp(x);
        basculerCase(id, x.champs.statut === 'fait');
        gestePlan(x).catch(function () { if (vivante() && !enVol) peindreTout(); });
        return true;
      }
      if ((b = t.closest('[data-act-suppr]'))) {
        var ida = b.getAttribute('data-act-suppr');
        question('Supprimer l’action', 'Supprimer cette action ?').then(function (oui) {
          if (oui && vivante()) gestePlan({ operation: 'supprimerAction', id: ida }).catch(function () {});
        });
        return true;
      }
      if ((b = t.closest('[data-note-suppr]'))) {   // v19 deleteActionNote : sans question
        gestePlan({ operation: 'supprimerNote', action: b.getAttribute('data-act'), note: b.getAttribute('data-note-suppr') }).catch(function () {});
        return true;
      }
      return false;
    }
    /** La case d'une action et la méta « N/M terminé(s) » mises à jour en place, comme les peindrait htmlPlan. */
    function basculerCase(id, fait) {
      var b = ecran.querySelector('[data-act-case="' + id + '"]'), carteAct = document.getElementById('ess-act-' + id), t = fait ? 'Marquer à faire' : 'Marquer terminé';
      if (b) {
        b.classList.toggle('coche', fait);
        b.setAttribute('aria-pressed', String(fait));
        b.title = t;
        b.setAttribute('aria-label', t);
        b.innerHTML = fait ? '<span>✓</span>' : '';
      }
      if (carteAct) carteAct.classList.toggle('fait', fait);
      var c = courante(), acts = (c && c.id && montre && (montre.campagnes || []).filter(function (k) { return k.id === c.id; })[0] || c || {}).actions || [];
      var faites = acts.filter(function (k) { return k.statut === 'fait'; }).length, m = ecran.querySelector('.ess-plan > summary .ess-volet-meta');
      if (m && acts.length) m.textContent = faites + '/' + acts.length + ' terminé' + (faites !== 1 ? 's' : '');
    }
    /** ⬇ Export JSON (v19 exportActionPlan) : format v19 exact, « plan-actions-<campagne>-<jour>.json ». */
    function exporterPlan() {
      var c = courante(); if (!c) return;
      var data = R.exportPlan(c, p.nom);
      if (!data) { avertir('Plan d’actions', 'Le plan d\'actions est vide.'); return; }
      ui.telecharger(R.nomPlanActions(c), JSON.stringify(data, null, 2), 'application/json');
    }
    /**
     * Ajout X4 : « ↗ Envoyer au Suivi chantier » — le même chemin que le fichier exporté puis importé dans le Suivi (v19 :
     * ⬇ puis « 📂 Importer une sauvegarde ») : ESSAIS_.exportPlan, lu par CHANTIER_.lireSauvegarde, écrit par l'op
     * importerActions du Suivi du MÊME projet. Une action déjà envoyée n'est pas doublée (id d'origine).
     */
    var envoiSuivi = false;
    function envoyerAuSuivi(b) {
      var c = courante();
      if (!c || !ecr || envoiSuivi || !(ctx.domaine && ctx.domaine('chantier'))) return;
      var data = R.exportPlan(c, p.nom);
      if (!data) { avertir('Plan d’actions', 'Le plan d\'actions est vide.'); return; }
      var r = CHANTIER_.lireSauvegarde(data);
      if (!r.ok) { ui.toast(r.message, 'nok'); return; }
      envoiSuivi = true; b.disabled = true;
      var deja = function (d) { var s = {}; ((d && d.actions) || []).concat((d && d.supprimees) || []).forEach(function (z) { s[z.id] = true; if (z.importDe) s[z.importDe] = true; }); return s; };
      var avant = null;
      (M.chantier(code, projet) ? Promise.resolve(M.chantier(code, projet)) : M.lireDocument('chantier', code, projet, true)).then(function (d) {
        avant = deja(d);
        return M.chantierAppliquer(code, projet, { operation: 'importerActions', actions: r.actions });
      }).then(function (d) {
        var n = r.actions.filter(function (x) { return !avant[x.source]; }).length;
        ui.toast(n + ' action(s) envoyée(s) au Suivi chantier' + (d && d._local ? ' — ' + M.quandEnvoi() : ''), d && d._local ? 'info' : 'ok');
      }).then(null, function (err) { ui.toast(err.message, 'nok'); }).then(function () {
        envoiSuivi = false;
        var bb = ecran.querySelector('#ess-envoyer'); if (bb) bb.disabled = false;
      });
    }
    /** alert v19 : une fenêtre au même texte, bouton OK. */
    function avertir(titre, texte) { ui.modale({ titre: titre, corps: paragraphes(texte), actions: [{ libelle: 'OK', prim: true }] }); }
    /** Description d'une action : la zone grandit avec son texte (v19 oninput / onfocus : height = scrollHeight). */
    function ajuster(t) {
      if (!t || !t.classList || !t.classList.contains('ess-act-desc')) return;
      t.style.height = 'auto';
      if (t.scrollHeight) t.style.height = t.scrollHeight + 'px';
    }
    function ajusterPlan() { [].forEach.call(ecran.querySelectorAll('.ess-plan[open] .ess-act-desc'), ajuster); }
    ecran.addEventListener('input', function (e) { ajuster(e.target); });
    ecran.addEventListener('focusin', function (e) { ajuster(e.target); });
    ecran.addEventListener('toggle', function (e) { if (e.target && e.target.classList && e.target.classList.contains('ess-plan') && e.target.open) ajusterPlan(); }, true);

    /* ---- ⠿ à la souris (v19 : glisser HTML5, classes dragging / drag-over) ---- */
    var glisse = null;
    var carteDe = function (el) { var c = el && el.closest ? el.closest('.ess-carte') : null; return c && ecran.contains(c) ? c : null; };
    function nettoyerGlisse() { [].forEach.call(ecran.querySelectorAll('.ess-carte.dragging, .ess-carte.drag-over'), function (c) { c.classList.remove('dragging', 'drag-over'); }); }
    ecran.addEventListener('dragstart', function (e) {
      var c = carteDe(e.target);
      if (!c) return;
      if (!ecr || e.target.closest('[data-pc-zone]')) { e.preventDefault(); return; }
      glisse = c.getAttribute('data-id'); c.classList.add('dragging');
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', glisse); } catch (x) { /* navigateur sans dataTransfer */ }
    });
    ecran.addEventListener('dragend', function () { glisse = null; nettoyerGlisse(); rattraper(); });
    /** Fin d'un glisser : une relecture arrivée pendant le geste (suivre l'a gardée) est peinte maintenant. */
    function rattraper() {
      if (vivante() && !doigt && !glisse && lu && signer(doc) !== affiche && !enSaisie()) peindreTout();
    }
    ecran.addEventListener('dragover', function (e) {
      var c = carteDe(e.target); if (!c || !glisse) return;
      e.preventDefault();
      if (c.getAttribute('data-id') !== glisse) c.classList.add('drag-over');
    });
    ecran.addEventListener('dragleave', function (e) {
      var c = carteDe(e.target);
      if (c && !(e.relatedTarget && c.contains(e.relatedTarget))) c.classList.remove('drag-over');
    });
    ecran.addEventListener('drop', function (e) {
      var c = carteDe(e.target); if (!c || !glisse) return;
      e.preventDefault();
      var src = glisse; glisse = null; nettoyerGlisse();
      deplacer(src, c.getAttribute('data-id'));
    });
    /* ---- ⠿ au doigt (ajout X7 : le glisser HTML5 ne prend pas au doigt) : la même poignée suivie par événements pointer ---- */
    var doigt = null;
    function finDoigt(ev) {
      if (!doigt || (ev && ev.pointerId !== doigt.pointeur)) return;
      var d = doigt; doigt = null;
      document.removeEventListener('pointermove', bougeDoigt, true);
      document.removeEventListener('pointerup', finDoigt, true);
      document.removeEventListener('pointercancel', finDoigt, true);
      nettoyerGlisse();
      if (ev && ev.type === 'pointerup' && d.sur && vivante()) deplacer(d.id, d.sur);
      else rattraper();
    }
    function bougeDoigt(ev) {
      if (!doigt || ev.pointerId !== doigt.pointeur) return;
      if (ev.cancelable) ev.preventDefault();
      if (!vivante()) { finDoigt(); return; }
      var sous = carteDe(document.elementFromPoint(ev.clientX, ev.clientY));
      var id = sous ? sous.getAttribute('data-id') : '';
      if (id === doigt.id) id = '';
      if (id !== doigt.sur) {
        [].forEach.call(ecran.querySelectorAll('.ess-carte.drag-over'), function (c) { c.classList.remove('drag-over'); });
        if (sous && id) sous.classList.add('drag-over');
        doigt.sur = id;
      }
      // près du bord de l'écran, la liste défile sous le doigt
      var bord = 56, h = window.innerHeight || 0;
      if (ev.clientY < bord) window.scrollBy(0, -12); else if (h && ev.clientY > h - bord) window.scrollBy(0, 12);
    }
    ecran.addEventListener('pointerdown', function (e) {
      var h = e.target.closest && e.target.closest('.ess-poignee'), c = carteDe(h);
      if (!h || !c || !ecr || e.pointerType === 'mouse') return;   // la souris passe par le glisser HTML5 (v19)
      e.preventDefault();
      if (doigt) finDoigt();
      doigt = { id: c.getAttribute('data-id'), pointeur: e.pointerId, sur: '' };
      try { h.setPointerCapture(e.pointerId); } catch (x) { /* pointeur synthétique */ }
      c.classList.add('dragging');
      document.addEventListener('pointermove', bougeDoigt, true);
      document.addEventListener('pointerup', finDoigt, true);
      document.addEventListener('pointercancel', finDoigt, true);
    });

    /* ---- Verdict rapide (v19 L1-AT-87, E:5336-5453) ---- */
    function verdictClic(e) {
      var b = e.target.closest('button'); if (!b || b.disabled || !ecr) return;
      var pid = b.getAttribute('data-pid');
      if (b.hasAttribute('data-pc-act')) {
        var v = b.getAttribute('data-pc-act');
        // double appui (rebond, double clic) : ignoré sur le MÊME point, ou quand un filtre est actif (la carte d'à côté
        // vient sous le doigt) ; un ✓ voulu sur une autre carte, filtre « Tous », est posé (v19 L1-AT-94, L1-AT-95)
        if (maintenant() - PC.dernier < DOUBLE_APPUI_MS && (filtre() !== 'all' || (PC.annuler && PC.annuler.pid === pid))) return;
        PC.note = null;
        if (v === 'reserve') {
          if (!saisieOk()) return;
          // un motif est en cours sur une AUTRE carte VISIBLE : on ne le remplace pas (A5) ; carte sortie de la liste : le formulaire bascule
          if (PC.reserve && PC.reserve.id !== pid && String(PC.reserve.motif || '').trim() && ecran.querySelector('[data-pc-motif]')) { focusMotif(); return; }
          PC.reserve = { id: pid, motif: '' }; peindreEcran(); focusMotif();
          return;
        }
        poser(pid, v);
      } else if (b.hasAttribute('data-pc-valider')) valider(pid);
      else if (b.hasAttribute('data-pc-annuler')) fermerMotif(pid);
    }
    /** Ferme le formulaire du motif (Échap, Annuler) ; le focus revient au ⚠ de la carte (v19 : perdu, ajout clavier). */
    function fermerMotif(pid) {
      PC.reserve = null; peindreEcran();
      var b = document.getElementById('ess-pc-reserve-' + pid);
      if (b && ecran.contains(b)) b.focus({ preventScroll: true });
    }
    /** Le champ du motif : focus, curseur en fin, centré à l'écran (jamais sous la barre du bas ni sous l'en-tête collant). */
    function focusMotif() {
      var i = ecran.querySelector('[data-pc-motif]'); if (!i) return;
      i.focus({ preventScroll: true });
      var n = i.value.length; try { i.setSelectionRange(n, n); } catch (x) { /* rien */ }
      if (i.parentNode.scrollIntoView) i.parentNode.scrollIntoView({ block: 'center' });
    }
    function valider(pid) {
      var motif = (PC.reserve && PC.reserve.id === pid ? String(PC.reserve.motif || '') : '').trim();
      if (!motif) { PC.reserve = { id: pid, motif: '', err: true }; peindreEcran(); focusMotif(); return; }
      PC.reserve = null;
      poser(pid, 'reserve', motif);
    }
    /**
     * Pose un essai daté du jour local (v19 pcPoser_) : ✓ / ✗ → critère binaire « Verdict rapide » ; ⚠ → avis sous réserve
     * et son motif. L'id de l'essai dérive de l'op (M.nouvelOp) : « Annuler » le retire par son id, quel que soit le moment
     * où l'op part. Le message dit la note (statut forcé, rejet, essais préparés) : la carte peut sortir du filtre.
     */
    function poser(pid, verdict, motif) {
      var p = doc && R.trouverPoint(doc, pid);
      if (!saisieOk() || !p) return false;
      var op = M.nouvelOp(), vid = 'ess-' + op.replace(/^op-/, '');
      var x = { operation: 'creerEssai', point: pid, date: R.jourLocal(), verdict: verdict };
      if (verdict === 'reserve') x.motif = motif;
      var apres;
      try { apres = R.trouverPoint(R.appliquer(copie(doc), x, { op: op, par: (ctx.moi && ctx.moi.email) || '', le: new Date().toISOString() }), pid); }
      catch (err) { ui.toast(err.message, 'nok'); return false; }
      var note = R.noteVerdict(apres, verdict), sym = verdict === 'ok' ? '✓' : verdict === 'nok' ? '✗' : '⚠';
      var pose = { pid: pid, vid: vid, code: code, projet: projet };
      var t = ui.toastAction('Essai ajouté · ' + (p.ref || p.titre || '') + ' ' + sym + (note ? ' · ' + note.replace('En cours · ', 'En cours : ') : ''), 'Annuler',
        function () { defaire(pose); }, { surFermeture: function () { if (PC.annuler === pose) PC.annuler = null; } });
      PC.note = { id: pid, verdict: verdict };
      PC.annuler = pose;
      PC.dernier = maintenant();
      peindreEcran();
      ecrire(x, { op: op }).then(null, function (err) {
        t.fermer();
        if (PC.note && PC.note.id === pid) PC.note = null;
        ui.toast(err.message, 'nok');
        if (vivante()) peindreEcran();
      });
      return true;
    }
    /** « Annuler » du toast (v19 pcDefaire_) : l'essai posé est retiré (op supprimerEssai, jamais fondue avec une saisie). */
    function defaire(pose) {
      if (PC.annuler === pose) PC.annuler = null;
      PC.note = null;
      M.appliquer('essais', pose.code, pose.projet, { operation: 'supprimerEssai', id: pose.vid }).then(null, function (err) { ui.toast(err.message, 'nok'); });
      if (vivante()) peindreEcran();
    }

    /* ======================= Le document du projet : copie de l'appareil, suivie ======================= */
    function suivre() {
      if (!vivante()) { if (arret) arret(); finDoigt(); return; }
      var sp = JSON.stringify([ctx.affaire(), projets().map(function (x) { return [x.cle, x.nom, x.nomAffaire]; })]);
      if (sp !== sigProjets) { sigProjets = sp; peindreProjets(); }
      var d = M.document('essais', code, projet);
      if (!d) { if (!lu && !enLecture && M.etat().enLigne) lire(); return; }   // non lu avant la coupure : relu au retour du réseau
      doc = d; lu = true;
      if (signer(d) === affiche) return;   // rien de neuf à l'écran (sa propre saisie, une révision)
      if (doigt || glisse) return;          // un glisser en cours : repeint à sa fin
      if (enVol) return;                    // d'autres gestes de l'appareil sont en route : repeint au retour du dernier
      if (enSaisie()) { attendue = true; peindreActions(); return; }   // une frappe ne repeint jamais l'écran (v19 repeindreSiLibre_)
      peindreTout();
    }
    /** Projet créé sur cet appareil et pas encore envoyé : son document n'existe nulle part ailleurs, il est vraiment vide. */
    function projetNeuf() {
      return M.file().some(function (o) { return o.d === 'affaires' && o.a === 'ajouterProjet' && 'prj-' + String(o.id).replace(/^op-/, '') === projet; });
    }
    /** Affaire hors préchargement : lu au serveur ; absent et serveur injoignable : « Essais non lus », jamais vide (C30). */
    var enLecture = false;
    function lire() {
      enLecture = true;
      M.lireDocument('essais', code, projet, true).then(function (d) {
        enLecture = false;
        if (!vivante()) return;
        doc = d; lu = true; erreurLecture = ''; peindreTout();
      }, function (err) {
        enLecture = false;
        if (!vivante()) return;
        erreurLecture = err.code === 'HORS_LIGNE' || err.code === 'RESEAU' ? '(hors ligne : pas chargés avant la coupure).' : ': ' + err.message;
        peindreTout();
      });
    }
    /* L'écran d'un point (essais-point.js) : ses gestes, et la mise à jour en place après une saisie (V.apresSaisie) */
    /** Un geste de l'écran d'un point (légende quittée) porté tout de suite par la copie montrée : son retour ne repeint pas. */
    function montrerOp(x) {
      if (!montre) return;
      try { R.appliquer(montre, x, { op: 'op-montre', par: '', le: '' }); } catch (e) { return; }
      affiche = signer(montre);
    }
    /** Ouvrir une campagne (import 🤖 : la dernière importée, aucun point ouvert) : retenue sur l'appareil, son tableau de bord. */
    function ouvrirCampagne(id) { noterMemo(cleP, { cmp: id }); ctx.remplacer(hashProjet + '/' + id); }
    var V = { ecran: ecran, racine: racine, ctx: ctx, code: code, projet: projet, cleP: cleP, nomProjet: code + ' · ' + p.nom, ouvrirCampagne: ouvrirCampagne, ecr: ecr, idPoint: idPoint, apresSaisie: null, apresPeinture: null,
      vivante: vivante, doc: function () { return doc; }, montre: function () { return montre; }, montrerOp: montrerOp, campagne: courante, saisieOk: saisieOk,
      saisir: saisir, ecrire: ecrire, question: question, avertir: avertir, retourTableau: retourTableau, changerOnglet: changerOnglet, allerVoisin: allerVoisin, voisins: voisins };
    if (E.brancherPoint) E.brancherPoint(V);
    /** 📚 Dossier complet et 📤 Archiver (E6) : essais-dossier.js. */
    var DOS = E.brancherDossier ? E.brancherDossier(V) : null;
    /** 🤖 IA, ↑ Exporter, ↓ Importer (E7) : essais-ia.js. */
    var FIC = E.brancherFichiers ? E.brancherFichiers(V) : null;
    var arret = M.sur(suivre);
    peindreProjets();
    if (!doc) { if (projetNeuf()) { doc = R.vide(code, projet); lu = true; } else lire(); }
    peindreTout();
  }

  AP2.domaine({ id: 'essais', vues: { essais: vue } });
})();
