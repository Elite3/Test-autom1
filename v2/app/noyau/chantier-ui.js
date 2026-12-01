/* Éléments du Suivi chantier partagés par le Cockpit et l'écran Suivi chantier : ligne d'action du Cockpit et ses gestes
   (fait, rouvrir, reporter déplié sous la ligne), saisie rapide, choix d'un projet, photos. Toute écriture passe par
   AP2.magasin.chantierAppliquer : elle marche en ligne comme hors ligne (file d'attente). */
(function () {
  var AP2 = window.AP2, ui = AP2.ui, esc = ui.esc, M = AP2.magasin;
  var C = AP2.chantierUI = {};
  var ETATS = { retard: ['nok', 'En retard'], encours: ['cours', 'En cours'], debloquer: ['bloq', 'À valider'], aujourdhui: ['res', 'Aujourd\'hui'], demain: ['cours', 'Demain'], semaine: ['cours', 'Cette semaine'], plustard: ['cours', 'Plus tard'], sans: ['cours', 'Sans échéance'], termine: ['ok', 'Terminé'] };
  C.ETATS = ETATS;
  var bouton = function (geste, icone, libelle, extra) { return '<button class="btn petit" type="button" data-geste="' + geste + '" aria-label="' + esc(libelle) + '" title="' + esc(libelle) + '"' + (extra || '') + '>' + AP2.icone(icone) + '<span class="txt">' + esc(libelle) + '</span></button>'; };

  /** Texte d'échéance : « mer. 02/12 (prévue le 28/11, reportée 2×) ». */
  C.echeance = function (a) {
    if (!a.echeance) return '';
    var n = (a.reports || []).filter(function (r) { return r.a > r.de; }).length;
    return ui.jourCourt(a.echeance) + (a.echeanceInitiale && a.echeanceInitiale !== a.echeance ? ' (prévue le ' + ui.jourCourt(a.echeanceInitiale) + (n ? ', reportée ' + n + '×' : '') + ')' : '');
  };

  var jjmm = function (j) { return j ? String(j).slice(8, 10) + '/' + String(j).slice(5, 7) : ''; };
  /**
   * Quand d'une ligne du Cockpit, comme la v19 (apJourneeModele, ckReportee_) : « 28/11 · −2 j » en retard,
   * « À valider · éch. 28/11 », sinon « jeu. 03/12 » ; puis « (prévue le 28/10, reportée 2×) » après un report.
   */
  C.quandCockpit = function (a, jour) {
    var e = CHANTIER_.etat(a, jour), n = (a.reports || []).filter(function (r) { return r.a > r.de; }).length, q;
    if (e === 'retard') q = jjmm(a.echeance) + ' · −' + Math.round((Date.parse(jour + 'T12:00:00Z') - Date.parse(a.echeance + 'T12:00:00Z')) / 864e5) + ' j';
    else if (e === 'debloquer') q = 'À valider' + (a.echeance ? ' · éch. ' + jjmm(a.echeance) : '');
    else q = a.echeance ? ui.jourCourt(a.echeance) : '';
    return q + (n && a.echeance ? ' (' + (a.echeanceInitiale ? 'prévue le ' + jjmm(a.echeanceInitiale) + ', ' : '') + 'reportée ' + n + '×)' : '');
  };

  /**
   * Ligne d'action pour ui.groupe. it = { code, projet, nomProjet, action }.
   * opts.contexte : afficher l'affaire et le projet ; opts.ouvrir : bouton « Ouvrir » vers la carte de l'action dans le Suivi ;
   * opts.cockpit : détail de la v19 (« @qui · quand »), le projet étant dit par l'intertitre de la rubrique.
   */
  C.ligne = function (it, opts) {
    opts = opts || {};
    var a = it.action;
    var detail = opts.cockpit ? [a.responsable ? '@' + a.responsable : '', C.quandCockpit(a, M.aujourdhui())].filter(Boolean).join(' · ')
      : [opts.contexte ? it.nomProjet : '', a.responsable ? '@' + a.responsable : 'sans responsable', C.echeance(a), (a.notes || []).length ? a.notes.length + ' commentaire' + (a.notes.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
    var termine = a.statut === 'termine';
    var gestes = '<span class="rang gestes" data-code="' + esc(it.code) + '" data-projet="' + esc(it.projet) + '" data-id="' + esc(a.id) + '">' +
      (termine ? bouton('rouvrir', 'reporter', 'Rouvrir') : bouton('fait', 'fait', 'Fait') + bouton('reporter', 'reporter', 'Reporter')) +
      (opts.ouvrir ? '<a class="btn petit discret" aria-label="Ouvrir le Suivi chantier" title="Ouvrir le Suivi chantier" href="#chantier/' + esc(it.code) + '/' + esc(it.projet) + '/suivi/' + esc(a.id) + '">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a>' : '') +
      '</span>';
    return { code: opts.contexte ? it.code : '', libelle: a.texte, detail: detail + (a._local ? ' · en attente de synchronisation' : ''), valeur: gestes };
  };

  /**
   * Écrit une opération et annonce le succès. Rend le document écrit (ou projeté s'il attend son envoi).
   * domaine : document « un par projet » visé (« chantier » par défaut, « interventions »…).
   * Un collègue a écrit depuis : le magasin relit et rejoue l'op sur la version actuelle (C3, fusion v19). Un CONFLIT
   * n'arrive donc ici que pour une op non rejouable (émission d'un CR) : la vue est relue, puis la promesse est REJETÉE
   * (rien n'est enregistré) ; l'appelant garde la fenêtre ouverte ou rend le texte saisi, et affiche l'erreur.
   */
  function appliquer(code, projet, x, succes, domaine) {
    return (domaine && domaine !== 'chantier' ? M.appliquer(domaine, code, projet, x) : M.chantierAppliquer(code, projet, x)).then(function (doc) {
      // avertissement du serveur (ex. fichier de photo laissé dans Drive) : affiché à la place du succès
      if (doc.avertissement) ui.toast(doc.avertissement, 'info');
      else if (succes) ui.toast(doc._local ? succes + ' (sur cet appareil, ' + M.quandEnvoi() + ')' : succes, doc._local ? 'info' : 'ok');
      return doc;
    }, function (e) {
      if (e.code !== 'CONFLIT') throw e;
      e.message = e.message.replace(/ Rechargez avant de recommencer : vos changements n'ont pas été enregistrés\./, ' Vos changements n\'ont pas été enregistrés ; la vue est à jour, recommencez si besoin.');
      return M.rafraichir().catch(function () {}).then(function () { throw e; });
    });
  }
  C.appliquer = appliquer;

  function trouver(code, projet, id) {
    var d = M.chantier(code, projet);
    return d && d.actions.filter(function (a) { return a.id === id; })[0];
  }

  /**
   * Panneau « Reporter » déplié sous la ligne (Cockpit, v19 ckLigneHtml_) : Demain, Dans 1 semaine, une date (pas avant
   * aujourd'hui) et OK ; un seul ouvert à la fois. fin(promesse) termine le geste. etat = { cle, date, erreur } : la ligne
   * ouverte, gardée d'une repeinture à l'autre (v19 _ckReport, vidé quand la demande part) ; voir C.redeplierReporter.
   */
  function panneauReporter(racine, b, code, projet, id, fin, etat, rouvrir) {
    var rangee = b.closest('.rangee'), ouvert = rangee.querySelector('.ck-rep');
    racine.querySelectorAll('.ck-rep').forEach(function (p) { p.remove(); });
    racine.querySelectorAll('[data-geste="reporter"][aria-expanded="true"]').forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
    if (ouvert && !rouvrir) { etat.cle = ''; return; }
    if (!rouvrir) { etat.date = ''; etat.erreur = ''; }
    etat.cle = code + '/' + projet + '/' + id;
    b.setAttribute('aria-expanded', 'true');
    var p = ui.el('<div class="ck-rep rang"><button class="btn petit" type="button" data-vers="demain">Demain</button><button class="btn petit" type="button" data-vers="semaine">Dans 1 semaine</button>' +
      '<input type="date" class="ck-date" aria-label="Nouvelle échéance" min="' + esc(M.aujourdhui()) + '"><button class="btn petit" type="button" data-vers="date">OK</button><span class="erreur-ligne" role="status"></span></div>');
    rangee.appendChild(p);
    var date = p.querySelector('.ck-date');
    date.value = etat.date || ''; p.querySelector('.erreur-ligne').textContent = etat.erreur || '';
    date.addEventListener('input', function () { etat.date = date.value; });
    p.addEventListener('click', function (ev) {
      var v = ev.target.closest('[data-vers]'); if (!v) return;
      ev.stopPropagation();
      var vers = v.dataset.vers;
      if (vers === 'date') { vers = date.value; if (!vers) { p.querySelector('.erreur-ligne').textContent = etat.erreur = '⚠ Choisis une date.'; return; } }
      p.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
      etat.cle = '';   // v19 ckDemander_ : « _ckReport = '' » quand la demande part
      fin(appliquer(code, projet, { operation: 'reporterAction', id: id, vers: vers, aujourdhui: M.aujourdhui() },
        vers === 'demain' ? 'Reportée à demain' : vers === 'semaine' ? 'Reportée d\'une semaine' : 'Échéance reportée au ' + ui.jourCourt(vers)));
    });
  }

  /** Ferme le panneau « Reporter » ouvert et l'oublie (v19 ckDemander_ vide _ckReport dès qu'une demande part). */
  function fermerReporter(racine, etat) {
    etat.cle = ''; etat.date = ''; etat.erreur = '';
    racine.querySelectorAll('.ck-rep').forEach(function (p) { p.remove(); });
    racine.querySelectorAll('[data-geste="reporter"][aria-expanded="true"]').forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
  }

  function finGeste(apres) {
    return function (p) { return p.then(function (r) { if (apres) apres(); return r; }).catch(function (err) { ui.toast(err.message, 'nok'); }); };
  }

  /**
   * Après une repeinture du conteneur : redéplie le panneau « Reporter » resté ouvert (v19 : _ckReport gardé d'un ckPoser_
   * à l'autre), avec la date choisie. La ligne a disparu (action faite, reportée ailleurs…) : le panneau est oublié.
   */
  C.redeplierReporter = function (racine, etat, apres) {
    if (!etat || !etat.cle) return;
    var k = etat.cle.split('/'), b = null;
    [].some.call(racine.querySelectorAll('.gestes'), function (g) {
      if (g.dataset.code !== k[0] || g.dataset.projet !== k[1] || g.dataset.id !== k.slice(2).join('/')) return false;
      b = g.querySelector('[data-geste="reporter"]'); return !!b;
    });
    if (!b) { etat.cle = ''; return; }
    panneauReporter(racine, b, k[0], k[1], k.slice(2).join('/'), finGeste(apres), etat, true);
  };

  /**
   * Branche les gestes des lignes du Cockpit sur un conteneur ; apres() est appelé après chaque écriture réussie.
   * etat : objet gardé par l'appelant pour le panneau « Reporter » ouvert (C.redeplierReporter après chaque repeinture).
   */
  C.brancher = function (racine, apres, etat) {
    etat = etat || {};
    racine.addEventListener('click', function (e) {
      var b = e.target.closest('[data-geste]');
      if (!b || !racine.contains(b)) return;
      var g = b.closest('.gestes'); if (!g) return;
      var code = g.dataset.code, projet = g.dataset.projet, id = g.dataset.id, geste = b.dataset.geste;
      var act = trouver(code, projet, id);
      if (!act) { ui.toast('Action introuvable : rechargez.', 'nok'); return; }
      var fin = finGeste(apres);
      if (geste === 'fait' || geste === 'rouvrir') fermerReporter(racine, etat);   // v19 ckDemander_ : « _ckReport = '' » à toute demande
      if (geste === 'fait') fin(appliquer(code, projet, { operation: 'terminerAction', id: id }, 'Action terminée'));
      else if (geste === 'rouvrir') fin(appliquer(code, projet, { operation: 'terminerAction', id: id, fait: false }, 'Action rouverte'));
      else if (geste === 'reporter') panneauReporter(racine, b, code, projet, id, fin, etat);
    });
  };

  /**
   * Saisie rapide. projets = [{ code, projet, libelle }] (un seul = projet imposé). Renvoie l'élément.
   * Raccourcis : @Nom (responsable), #JJ/MM[/AAAA] (échéance), /i en tête (info).
   */
  C.saisieRapide = function (projets, apres) {
    var dernier = ''; try { dernier = localStorage.getItem('ap2:saisie:projet') || ''; } catch (e) { /* facultatif */ }
    var choix = projets.length > 1 ? '<label class="champ" style="min-width:220px">Projet<select id="sr-projet">' + projets.map(function (p, i) { return '<option value="' + i + '"' + (p.code + '/' + p.projet === dernier ? ' selected' : '') + '>' + esc(p.libelle) + '</option>'; }).join('') + '</select></label>' : '';
    var el = ui.el('<form class="carte saisie-rapide"><div class="corps"><div class="barre-outils" style="align-items:flex-end">' + choix +
      '<label class="champ" style="flex:1 1 320px">Nouvelle action ou info<input type="text" id="sr-texte" autocomplete="off" placeholder="Reprendre le câblage P-301 @Thomas #02/12   ·   /i pour une info"></label>' +
      '<button class="btn prim" type="submit">' + AP2.icone('plus') + ' Ajouter</button></div><span class="attenue" id="sr-apercu">@responsable · #JJ/MM pour l\'échéance · /i en tête pour une info</span></div></form>');
    var champ = el.querySelector('#sr-texte'), apercu = el.querySelector('#sr-apercu');
    champ.addEventListener('input', function () {
      var r = CHANTIER_.analyserSaisie(champ.value, M.aujourdhui());
      apercu.textContent = champ.value.trim() ? (r.type === 'info' ? 'Info' : 'Action') + (r.responsable ? ' · @' + r.responsable : '') + (r.echeance ? ' · échéance ' + ui.jourCourt(r.echeance) : '') + ' · « ' + r.texte + ' »' : '@responsable · #JJ/MM pour l\'échéance · /i en tête pour une info';
    });
    el.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = CHANTIER_.analyserSaisie(champ.value, M.aujourdhui());
      if (!r.texte) { ui.toast('Écrivez l\'action.', 'nok'); champ.focus(); return; }
      var p = projets[projets.length > 1 ? +el.querySelector('#sr-projet').value : 0];
      try { localStorage.setItem('ap2:saisie:projet', p.code + '/' + p.projet); } catch (err) { /* facultatif */ }
      var brut = champ.value;
      appliquer(p.code, p.projet, { operation: 'ajouterAction', type: r.type, texte: r.texte, responsable: r.responsable, echeance: r.echeance }, r.type === 'info' ? 'Info ajoutée' : 'Action ajoutée')
        .then(function () { champ.value = ''; champ.dispatchEvent(new Event('input')); if (apres) apres(); }, function (err) {
          ui.toast(err.message, 'nok');
          var c = document.querySelector('#sr-texte'); if (c && !c.value) c.value = brut;   // non enregistrée (CONFLIT…) : texte rendu
        });
    });
    return el;
  };

  /** Choix du type de forçage (ordre et libellés de la v19). */
  C.choixTypesForcage = function () { return CHANTIER_.TYPES_FORCAGE.map(function (t) { return [t, CHANTIER_.LIBELLES_FORCAGE[t]]; }); };

  /* ---------- Sélecteur de projet de l'en-tête (Suivi chantier, Interventions : v19 prjAffaireOptions) ---------- */
  var lireRecents = function (k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  /**
   * Projets en cours des affaires en cours (les archivés 🗑 ne s'affichent plus), les récents d'abord (cleRecents : clé
   * localStorage d'une liste 'code/prj', facultative) : [{ cle, code, projet, nom, nomAffaire, site, rang }].
   */
  C.projets = function (cleRecents) {
    var recents = cleRecents ? lireRecents(cleRecents) : [], r = [];
    M.liste().filter(function (a) { return a.statut === 'en-cours'; }).forEach(function (a) {
      AFFAIRES_.projetsActifs(M.affaire(a.code)).forEach(function (p) {
        var cle = a.code + '/' + p.id;
        r.push({ cle: cle, code: a.code, projet: p.id, nom: p.nom, nomAffaire: a.nom, site: a.site, rang: recents.indexOf(cle) });
      });
    });
    return r.sort(function (x, y) {
      var rx = x.rang < 0 ? 999 : x.rang, ry = y.rang < 0 ? 999 : y.rang;
      return rx - ry || x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom);
    });
  };
  /**
   * Options du menu déroulant : un groupe par affaire en cours (« code · nom »), projets « code · NOM », puis fin (HTML
   * ajouté en bas : « ＋ Nouveau chantier… » du Suivi ; rien pour Interventions, qui a son bouton « + Projet »).
   * Affaire choisie sous la barre (v19 prjAffaireOptions) : ses projets seulement ; le projet ouvert, s'il n'en est pas,
   * reste dans la liste, marqué « — hors affaire » (jamais basculé d'office).
   */
  C.optionsProjets = function (projets, actif, ctx, fin) {
    var groupes = {}, ordre = [], aff = ctx.affaire();
    projets.filter(function (p) { return !aff || p.code === aff || p.cle === actif; }).sort(function (x, y) { return x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom); }).forEach(function (p) {
      if (!groupes[p.code]) { groupes[p.code] = { titre: p.code + ' · ' + p.nomAffaire, items: [] }; ordre.push(p.code); }
      groupes[p.code].items.push(p);
    });
    return ordre.map(function (c) {
      return '<optgroup label="' + esc(groupes[c].titre) + '">' + groupes[c].items.map(function (p) {
        return '<option value="' + esc(p.cle) + '"' + (p.cle === actif ? ' selected' : '') + '>' + esc(p.code + ' · ' + p.nom) + (aff && p.code !== aff ? ' — hors affaire' : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + (fin || '');
  };
  /**
   * Projet à proposer dans le bandeau « Un seul projet dans l'affaire X : « P ». L'ouvrir ? » (v19 prjSeulAOuvrir_) :
   * le seul projet de l'affaire choisie, s'il n'est pas le projet ouvert ; sinon null.
   */
  C.seulAOuvrir = function (projets, ctx, actif) {
    var aff = ctx.affaire(), dans = aff ? projets.filter(function (p) { return p.code === aff; }) : [];
    return dans.length === 1 && dans[0].cle !== actif ? dans[0] : null;
  };

  /** Choix d'un projet (rattachement d'un rendez-vous ou d'un mail). projets = [{ code, projet, libelle }]. */
  C.choisirProjet = function (titre, projets, suggere, valider) {
    if (!projets.length) { ui.toast('Aucun projet en cours : créez d\'abord un projet dans une affaire.', 'nok'); return; }
    ui.modale({ titre: titre, corps: '<div class="formulaire">' + ui.champ('projet', 'Projet', String(Math.max(0, suggere)), { choix: projets.map(function (p, i) { return [String(i), p.libelle]; }) }) + '</div>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Rattacher', prim: true, fn: function (m) { return valider(projets[+m.racine.querySelector('#ch-projet').value]); } }] });
  };

  /* ---------- « 📋 Faire en intervention » : lien Suivi chantier ↔ Interventions (v19 L1-AT-77, CH:2403-2484, IV:802-888) ----------
     Le lien vit sur la FICHE (actionSuivi, écrit par Interventions seul) ; le Suivi chantier seul écrit les actions. Le
     bouton du Suivi pose une demande, gardée en mémoire (v19 _demandeAction : une seule à la fois, une nouvelle remplace
     l'ancienne), puis ouvre Interventions sur le projet, où le bandeau propose Créer la fiche / Lier une fiche existante /
     Ignorer : rien n'est écrit avant ce choix. La règle « toutes les fiches liées terminées → À valider » est écrite par
     l'appareil qui la constate (op chantier automatique validerParInterventions), au geste fait dans Interventions et à
     l'affichage du Suivi du projet ; jamais par le Cockpit (C3). */
  var demande = null, ouverture = '', verifs = {};
  var R = function () { return window.INTERVENTIONS_; };
  /**
   * Bouton « 📋 Faire en intervention » (v19 intDemander_) : l'action est relue (existe, de type action, non archivée, non
   * terminée), la demande posée, puis Interventions s'ouvre sur le projet (toast « Projet X ouvert », v19 ouvrirDepuisSynthese_).
   * Rien n'est écrit.
   */
  C.demanderIntervention = function (ctx, code, projet, id) {
    var a = trouver(code, projet, id);
    if (!a || a.type === 'info' || a.archive || a.statut === 'termine') return false;
    demande = { jeton: 'int-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), code: code, projet: projet, action: { id: a.id, description: String(a.texte || '').slice(0, 5000) } };
    C.annoncerOuverture(code + '/' + projet);
    ctx.aller('intervention/' + code + '/' + projet);
    return true;
  };
  /** La demande en attente (copie), ou null. */
  C.demandeIntervention = function () { return demande ? JSON.parse(JSON.stringify(demande)) : null; };
  /** Efface la demande (Créer, Lier, Ignorer) ; seulement celle de ce jeton si on le donne (une plus récente reste). */
  C.oublierDemande = function (jeton) { if (!jeton || (demande && demande.jeton === jeton)) demande = null; };
  /** Ouverture d'Interventions depuis un autre module (Suivi, Cockpit) : annoncée une fois par la vue (« Projet X ouvert »). */
  C.annoncerOuverture = function (cle) { ouverture = cle; };
  C.ouvertureAnnoncee = function (cle) { var ok = ouverture === cle; ouverture = ''; return ok; };

  /** Lignes des fiches liées à une action, sous sa description (v19 intCarteHtml_), lues dans la copie de l'appareil (E20). */
  C.lignesInterventions = function (code, projet, id) {
    var d = R() && M.document('interventions', code, projet), l = d ? R().fichesDeAction(d.fiches, id) : [];
    return l.length ? '<div class="act-int">' + l.map(function (f) { return '<div class="act-int-l">' + esc(R().ligneSuivi(f)) + '</div>'; }).join('') + '</div>' : '';
  };

  /**
   * Règle « toutes les fiches liées terminées → À valider » (v19 intAppliquer_) pour un projet : une op automatique par
   * action concernée (auto : jamais de fenêtre ; abandonnée sans bruit sur conflit ou refus ; rien n'est écrit tant
   * qu'une saisie du chantier attend un choix). Seulement avec le droit d'écriture, le domaine Interventions présent et
   * le document des fiches sur l'appareil. opts.editionModifiee(id) : un « ✏ Modifier » de l'action est ouvert avec un
   * champ modifié → rien pour elle (v19 ckEditionModifiee_). Toast « N action(s) à valider : interventions terminées »,
   * qui ne compte que les actions qui n'étaient pas déjà « À valider ». Pas de retour arrière automatique (v19, choix 4).
   * Rien non plus tant qu'une saisie des fiches du projet est en conflit ou refusée : la copie de l'appareil montre alors
   * un changement que le serveur n'a pas accepté (v19 : la règle partait des fiches relues au serveur, intRelire_). Le
   * serveur revérifie de toute façon sur ses propres fiches (partage/chantier.js, validerParInterventions).
   * Rend le nombre annoncé.
   */
  C.verifierInterventions = function (ctx, code, projet, opts) {
    opts = opts || {};
    if (!R() || !ctx || !ctx.peut('ecriture') || (ctx.domaine && !ctx.domaine('interventions'))) return Promise.resolve(0);
    if (M.aResoudre('interventions', code, projet)) return Promise.resolve(0);
    var di = M.document('interventions', code, projet), dc = M.chantier(code, projet);
    if (!di || !dc) return Promise.resolve(0);
    var liste = R().aValider(di, dc.actions).filter(function (v) {
      return verifs[code + '/' + projet + '/' + v.id] !== v.fiches.join(',') && !(opts.editionModifiee && opts.editionModifiee(v.id));
    });
    if (!liste.length) return Promise.resolve(0);
    return Promise.all(liste.map(function (v) {
      var k = code + '/' + projet + '/' + v.id, s = v.fiches.join(',');
      verifs[k] = s;   // une seule op en vol par action et ensemble de fiches (repeintures, gestes rapprochés)
      return M.chantierAppliquer(code, projet, { operation: 'validerParInterventions', id: v.id, fiches: v.fiches, auto: true }).then(function (d) {
        var a = d && (d.actions || []).filter(function (z) { return z.id === v.id; })[0];
        return a && a.statut === 'a-valider' && !v.deja ? 1 : 0;
      }, function () { return 0; }).then(function (n) { if (verifs[k] === s) delete verifs[k]; return n; });
    })).then(function (l) {
      var n = l.reduce(function (s, x) { return s + x; }, 0);
      if (n) ui.toast(n + ' action(s) à valider : interventions terminées', 'info');
      return n;
    });
  };

  /* ---------- Photos (cartes d'action et d'info du Suivi, fiche d'intervention) ----------
     Comme en v19 : 📷 « Prendre une photo » (caméra arrière, une photo) et 🖼️ « Choisir une photo du téléphone »
     (plusieurs) directement sur la carte ; vignettes 104×78 avec leur légende (enregistrée en quittant le champ) et
     « × » pour supprimer (confirmation). Une photo prise hors ligne attend sur l'appareil et part au retour du réseau.
     Les mêmes gestes servent à la fiche d'intervention (domaine « interventions ») : seuls le document visé et la
     présentation des vignettes changent. */
  var COCHE = { chantier: ' ✓' };   // v19 : « N photos ajoutées ✓ » au Suivi, « N photos ajoutées » aux Interventions
  // v19 Interventions (ajouterImages) : un fichier qui n'est pas une image est ignoré sans message ; au Suivi, la v2 le dit
  var NON_IMAGE_DITE = { chantier: true };
  // v19 Interventions (ouvrirImage) : la visionneuse montre l'image seule, sans sa légende
  var LEGENDE_VISIONNEUSE = { chantier: true };
  // v19 Essais (addImageToTarget puis render) : la photo paraît dans la galerie, sans message
  var AJOUT_SILENCIEUX = { essais: true };
  C.boutonsPhoto = function () {
    return '<button class="icone-btn petit" type="button" data-photo-prendre="camera" aria-label="Prendre une photo" title="Prendre une photo">' + AP2.icone('photo') + '</button>' +
      '<button class="icone-btn petit" type="button" data-photo-prendre="galerie" aria-label="Choisir une photo du téléphone" title="Choisir une photo du téléphone">' + AP2.icone('galerie') + '</button>';
  };

  /** Bande de vignettes d'un élément (action ou info). ecr = droit d'écriture (légende, suppression). */
  C.bandePhotos = function (el, ecr) {
    var ph = el.photos || [];
    if (!ph.length) return '';
    return '<div class="bande-photos">' + ph.map(function (p) {
      return '<figure class="vignette" data-photo="' + esc(p.id) + '" data-el="' + esc(el.id) + '">' +
        '<button type="button" class="voir" data-voir aria-label="Agrandir la photo' + (p.legende ? ' : ' + esc(p.legende) : '') + '" disabled><img alt="" hidden><span class="attente" title="Photo pas encore chargée sur cet appareil">⏳</span></button>' +
        (ecr ? '<button type="button" class="retirer" data-retirer aria-label="Supprimer la photo" title="Supprimer la photo">×</button>' : '') +
        (p.fichier ? '' : '<span class="a-envoyer" title="Pas encore envoyée sur Drive : elle partira avec la synchronisation">à envoyer</span>') +
        (ecr ? '<input class="legende" type="text" data-legende maxlength="200" placeholder="Légende…" aria-label="Légende de la photo" value="' + esc(p.legende) + '">'
          : (p.legende ? '<figcaption>' + esc(p.legende) + '</figcaption>' : '')) + '</figure>';
    }).join('') + '</div>';
  };

  /**
   * Charge les images des vignettes affichées dans racine (appareil, sinon serveur). domaine : « chantier » par défaut.
   * data-origine (copie d'une photo par ⎘ des Essais, même fichier Drive) : l'image de l'appareil de la photo d'origine sert.
   * cache (facultatif, { id: data URL }) : images déjà lues par la vue, posées sans attendre (une repeinture ne fait pas
   * clignoter les vignettes) ; complété à chaque lecture.
   */
  C.remplirVignettes = function (racine, code, projet, domaine, cache) {
    racine.querySelectorAll('.vignette[data-photo]').forEach(function (f) {
      var img = f.querySelector('img'), id = f.dataset.photo;
      if (img.getAttribute('src')) return;
      var poser = function (d) {
        img.src = d; img.hidden = false;
        var a = f.querySelector('.attente'); if (a) a.remove();
        f.querySelector('[data-voir]').disabled = false;
      };
      if (cache && cache[id]) { poser(cache[id]); return; }
      AP2.photos.lire(code, projet, id, domaine, f.dataset.origine || '').then(function (d) {
        if (!d) return;
        if (cache) cache[id] = d;
        if (document.body.contains(f) && !img.getAttribute('src')) poser(d);
      });
    });
  };

  /** Visionneuse plein écran : toucher n'importe où (ou Échap) ferme. */
  C.visionneuse = function (src, legende) {
    var avant = document.activeElement;
    var v = ui.el('<div class="visionneuse" role="dialog" aria-modal="true" aria-label="Photo"><img alt="">' + (legende ? '<div class="vis-legende"></div>' : '') + '<button class="icone-btn" type="button" aria-label="Fermer">' + AP2.icone('fermer') + '</button></div>');
    v.querySelector('img').src = src;
    if (legende) v.querySelector('.vis-legende').textContent = legende;
    function fermer() { v.remove(); document.removeEventListener('keydown', clavier); if (avant && document.body.contains(avant)) avant.focus({ preventScroll: true }); }
    function clavier(e) { if (e.key === 'Escape') fermer(); }
    v.addEventListener('click', fermer);
    document.addEventListener('keydown', clavier);
    document.body.appendChild(v);
    v.querySelector('button').focus();
  };

  /**
   * Ajoute des fichiers image à un élément : réduction (1400 px, JPEG), garde sur l'appareil, envoi.
   * Une à une, dans l'ordre ; le magasin met en série les écritures du projet (révision enchaînée, aussi entre
   * deux prises successives à la caméra) et garde la photo en file sur toute erreur passagère ou conflit :
   * une erreur ici veut dire que la photo n'a pas pu être rangée, ou qu'elle est refusée (elle reste alors dans
   * la fenêtre Synchronisation). domaine : document visé (« chantier » par défaut, « interventions »…).
   * o = { rattachee(id) (l'élément visé existe-t-il encore ? relu dans le document COURANT, après la réduction de
   * l'image), nonRattachee() (il a disparu pendant l'ajout : le message du domaine, une fois ; rien n'est ajouté) }.
   */
  C.ajouterPhotos = function (code, projet, id, fichiers, apres, domaine, o) {
    domaine = domaine || 'chantier'; o = o || {};
    var liste = Array.prototype.slice.call(fichiers || []);
    var images = liste.filter(function (f) { return /^image\//.test(f.type || ''); });
    if (liste.length && !images.length) { if (NON_IMAGE_DITE[domaine]) ui.toast('Ce fichier n\'est pas une image : rien n\'a été ajouté.', 'nok'); return Promise.resolve(0); }
    var n = 0, perdue = false;
    var orpheline = function () { return o.rattachee && !o.rattachee(id); };
    return images.reduce(function (p, f) {
      return p.then(function () {
        if (perdue) return;
        return AP2.photos.preparer(f).then(function (r) {
          // v19 addImageToTarget (L1-AT-07) : la cible, retenue au geste, est cherchée dans l'état courant
          if (orpheline()) { perdue = true; return false; }
          return M.photo(domaine, code, projet, id, r.donnees, '').then(function () { return true; });
        }).then(function (ok) { if (ok) n++; })
          .catch(function (e) {
            if (orpheline()) { perdue = true; return; }   // supprimé pendant l'envoi : le refus des règles devient le message du domaine
            ui.toast('Photo non enregistrée : ' + e.message, 'nok');
          });
      });
    }, Promise.resolve()).then(function () {
      if (perdue && o.nonRattachee) o.nonRattachee();
      if (n && !AJOUT_SILENCIEUX[domaine]) {
        var doc = M.document(domaine, code, projet), local = doc && doc._local, coche = COCHE[domaine] || '';
        ui.toast((n > 1 ? n + ' photos ajoutées' : '1 photo ajoutée') + coche + (local ? ' (sur cet appareil, ' + M.quandEnvoi() + ')' : ''), local ? 'info' : 'ok');
      }
      if (apres) apres();
      return n;
    });
  };

  /**
   * Gestes photo d'un conteneur (cartes du Suivi, fiche d'intervention) : prendre / choisir (bouton
   * [data-photo-prendre] dans un élément [data-id]), agrandir, légender, supprimer, glisser-déposer une image sur une
   * cible [data-carte-el]. opts = { code, projet, ecr, apres (après ajout ou suppression), discret (légende écrite ou refusée : id de la photo, erreur),
   * domaine (« chantier » par défaut), suppression ({ titre, corps, succes } de la fenêtre de confirmation),
   * rattachee / nonRattachee (voir ajouterPhotos), legender(idElement, idPhoto, legende) (la légende quittée est écrite
   * par le domaine : rend une promesse) }.
   */
  var SUPPRESSION = { titre: 'Supprimer cette photo ?', corps: '<p>La photo est retirée de l\'élément. Son fichier part à la corbeille de Drive (récupérable 30 jours), sauf s\'il est cité par un compte rendu émis ou s\'il appartient à un collègue : il reste alors dans Drive, et un message le précise.</p>', succes: 'Photo supprimée' };
  C.brancherPhotos = function (racine, opts) {
    var dom = opts.domaine || 'chantier', sup = opts.suppression || SUPPRESSION;
    var entrees = ui.el('<span hidden><input type="file" accept="image/*" capture="environment" data-entree="camera"><input type="file" accept="image/*" multiple data-entree="galerie"></span>');
    racine.appendChild(entrees);
    var cible = null;
    entrees.addEventListener('change', function (e) {
      var i = e.target; if (!cible || !i.files || !i.files.length) return;
      var id = cible; cible = null;
      C.ajouterPhotos(opts.code, opts.projet, id, i.files, opts.apres, dom, opts).then(function () { i.value = ''; });
    });
    racine.addEventListener('click', function (e) {
      var b = e.target.closest('[data-photo-prendre]');
      if (b) {
        var g = b.closest('[data-id]'); if (!g) return;
        cible = g.dataset.id;
        var i = entrees.querySelector('[data-entree="' + b.dataset.photoPrendre + '"]'); i.value = ''; i.click();
        return;
      }
      var f = e.target.closest('.vignette'); if (!f) return;
      if (e.target.closest('[data-voir]')) { var img = f.querySelector('img'); if (img.getAttribute('src')) C.visionneuse(img.src, LEGENDE_VISIONNEUSE[dom] ? (f.querySelector('[data-legende]') || f.querySelector('figcaption') || {}).value || (f.querySelector('figcaption') || {}).textContent || '' : ''); return; }
      if (e.target.closest('[data-retirer]')) {
        var idPh = f.dataset.photo, idEl = f.dataset.el;
        ui.modale({ titre: sup.titre, corps: sup.corps,
          actions: [{ libelle: 'Annuler' }, { libelle: 'Supprimer', danger: true, fn: function () {
            // l'image de l'appareil est effacée par le magasin : sur place si la photo n'était pas encore envoyée
            // (son envoi est annulé), sinon une fois la suppression acceptée par le serveur
            return appliquer(opts.code, opts.projet, { operation: 'retirerPhoto', id: idEl, photo: idPh }, sup.succes, dom).then(function (r) { if (opts.apres) opts.apres(); return r; });
          } }] });
      }
    });
    racine.addEventListener('change', function (e) {
      var c = e.target.closest('[data-legende]'); if (!c) return;
      var f = c.closest('.vignette'), idPh = f.dataset.photo;
      (opts.legender ? opts.legender(f.dataset.el, idPh, c.value) : appliquer(opts.code, opts.projet, { operation: 'legenderPhoto', id: f.dataset.el, photo: idPh, legende: c.value }, null, dom))
        .then(function () { if (opts.discret) opts.discret(idPh); }, function (err) { ui.toast(err.message, 'nok'); if (opts.discret) opts.discret(idPh, err); });
    });
    // Glisser-déposer une image sur une carte (ordinateur).
    var carte = function (e) { return opts.ecr && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0 ? e.target.closest('[data-carte-el]') : null; };
    racine.addEventListener('dragover', function (e) { var c = carte(e); if (!c) return; e.preventDefault(); c.classList.add('depot'); });
    racine.addEventListener('dragleave', function (e) { var c = e.target.closest('[data-carte-el]'); if (c && !c.contains(e.relatedTarget)) c.classList.remove('depot'); });
    racine.addEventListener('drop', function (e) {
      var c = carte(e); if (!c) return;
      e.preventDefault(); c.classList.remove('depot');
      C.ajouterPhotos(opts.code, opts.projet, c.dataset.carteEl, e.dataTransfer.files, opts.apres, dom, opts);
    });
  };

  // Un fichier lâché à côté d'une cible ne doit pas être ouvert par le navigateur à la place de l'application
  // (la page serait quittée, et une saisie en cours perdue). Les cibles (carte, « Modifier ») ont déjà traité le leur.
  function types(dt) { return Array.prototype.slice.call((dt && dt.types) || []); }
  function deposeFichiers(e) { return types(e.dataTransfer).indexOf('Files') >= 0; }
  window.addEventListener('dragover', function (e) { if (!e.defaultPrevented && deposeFichiers(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
  window.addEventListener('drop', function (e) { if (!e.defaultPrevented && deposeFichiers(e)) e.preventDefault(); });

  /**
   * Comme en v19 : coller ou glisser une image pendant que « Modifier » est ouvert l'ajoute en photo à cet élément.
   * Seuls des fichiers sont pris : du texte glissé dans un champ, ou collé dans un champ (une copie Office expose
   * aussi une image PNG du texte), reste au navigateur. racine reçoit le collage, zone le dépôt.
   */
  C.accepterPhotos = function (racine, zone, code, projet, id, apres, domaine) {
    racine.addEventListener('paste', function (ev) {
      var im = C.imagesCollees(ev); if (!im.length) return;
      ev.preventDefault(); C.ajouterPhotos(code, projet, id, im, apres, domaine);
    });
    zone.addEventListener('dragover', function (ev) { if (!deposeFichiers(ev)) return; ev.preventDefault(); ev.stopPropagation(); zone.classList.add('depot'); });
    zone.addEventListener('dragleave', function (ev) { if (!zone.contains(ev.relatedTarget)) zone.classList.remove('depot'); });
    zone.addEventListener('drop', function (ev) {
      if (!deposeFichiers(ev)) return;
      ev.preventDefault(); ev.stopPropagation(); zone.classList.remove('depot');
      var im = C.imagesDe(ev.dataTransfer); if (im.length) C.ajouterPhotos(code, projet, id, im, apres, domaine); else ui.toast('Ce fichier n\'est pas une image : rien n\'a été ajouté.', 'nok');
    });
  };
  /**
   * Images d'un collage (Ctrl+V) : liste de File, vide s'il n'y en a pas. Du texte collé dans un champ reste au
   * navigateur, même si le presse-papiers porte aussi une image (une copie Office expose une image PNG du texte).
   */
  C.imagesCollees = function (ev) {
    var cb = ev.clipboardData, cible = ev.target;
    if (cible && /^(INPUT|TEXTAREA)$/.test(cible.tagName) && cb && types(cb).indexOf('text/plain') >= 0) return [];
    return C.imagesDe(cb);
  };

  /** Images (coller, glisser) d'un événement paste ou drop : liste de File. */
  C.imagesDe = function (dt) {
    var r = [];
    Array.prototype.forEach.call((dt && dt.items) || [], function (it) { if (it.kind === 'file' && /^image\//.test(it.type)) { var f = it.getAsFile(); if (f) r.push(f); } });
    if (!r.length) Array.prototype.forEach.call((dt && dt.files) || [], function (f) { if (/^image\//.test(f.type)) r.push(f); });
    return r;
  };

  /* Photos dans le CR : trois tailles (Compact 3 par ligne, Normal 2, Grand 1 pleine largeur), comme en v19.
     Les images embarquées sont réduites à deux fois leur taille d'affichage : impression nette, PDF léger. */
  var TAILLES = { compact: 440, normal: 680, grand: 1400 };
  C.TAILLES_CR = [['compact', 'Compact', '3 par ligne'], ['normal', 'Normal', '2 par ligne'], ['grand', 'Grand', '1 par ligne, pleine largeur — pour les schémas']];
  C.tailleCR = function () { try { var v = localStorage.getItem('ap2:cr:taille-photos'); return TAILLES[v] ? v : 'normal'; } catch (e) { return 'normal'; } };
  C.choisirTailleCR = function (t) { if (TAILLES[t]) try { localStorage.setItem('ap2:cr:taille-photos', t); } catch (e) { /* facultatif */ } };
  /** Toutes les photos citées par un contenu de CR : [{ id, code, projet }]. code/projet par défaut, ou portés par la ligne (CR par responsable). */
  C.photosDuCR = function (c, code, projet) {
    var r = [], vus = {};
    [].concat(c.requises || [], c.terminees || [], c.journal || []).forEach(function (l) {
      (l.photos || []).forEach(function (p) { if (!vus[p.id]) { vus[p.id] = true; r.push({ id: p.id, code: l.code || code, projet: l.projet || projet }); } });
    });
    return r;
  };
  /** Charge (et réduit) les images d'un CR → { images: { id: dataURL }, manquantes: n }. */
  C.imagesCR = function (refs, taille) {
    var images = {}, manquantes = 0, px = TAILLES[taille] || TAILLES.normal;
    return Promise.all(refs.map(function (r) {
      return AP2.photos.lire(r.code, r.projet, r.id).then(function (d) {
        if (!d) { manquantes++; return; }
        return AP2.photos.reduire(d, px).then(function (x) { images[r.id] = x; }, function () { images[r.id] = d; });
      });
    })).then(function () { return { images: images, manquantes: manquantes }; });
  };
  C.avertissementPhotos = function (n) {
    return n === 1 ? '⚠ 1 photo n’est pas encore chargée : elle manquera au compte rendu.' : '⚠ ' + n + ' photos ne sont pas encore chargées : elles manqueront au compte rendu.';
  };

  /* ---------- Compte rendu : document imprimable (aperçu, impression, PDF déposé), mise en page v19 ---------- */
  var deux = function (n) { return ('0' + n).slice(-2); };
  /** jj/mm/aaaa (heure locale) ; une date seule 'AAAA-MM-JJ' est lue telle quelle (v19 fmtDate). */
  var jour = function (iso) {
    var s = String(iso || ''), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return m[3] + '/' + m[2] + '/' + m[1];
    var d = new Date(s); return isNaN(d) ? '' : deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + '/' + d.getFullYear();
  };
  /** v19 crJourHeure_ : « jj/mm/aaaa à hh:mm ». */
  var jourHeure = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : jour(iso) + ' à ' + deux(d.getHours()) + ':' + deux(d.getMinutes()); };
  var jourLong = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  var jourMois = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }); };
  C.jourMois = jourMois; C.jourHeure = jourHeure;
  /** v19 crRdvQuand_ : « jj/mm/aaaa (journée) » ou « jj/mm/aaaa à hh:mm ». */
  var quandRdv = function (r) { var d = new Date(r.debut || ''); return jour(r.debut) + (r.journee || isNaN(d) || /^\d{4}-\d{2}-\d{2}$/.test(String(r.debut)) ? ' (journée)' : ' à ' + deux(d.getHours()) + ':' + deux(d.getMinutes())); };
  /** « Prochaine réunion » du CR : la saisie, sinon le prochain rendez-vous rattaché (v19 crRdvTexte_). */
  C.prochaine = function (c) {
    var r = c.prochaineRdv;
    return c.prochaine || (r ? quandRdv(r) + ' — ' + (String(r.titre || '').trim() || '(sans titre)') + (String(r.lieu || '').trim() ? ', ' + String(r.lieu).trim() : '') : '');
  };
  /** v19 echeanceCR_ : « reportée n× depuis le jj/mm/aaaa ». */
  var reportee = function (r) { return r.reports && r.echeance ? ' <span class="cr-ech">reportée ' + r.reports + '×' + (r.echeanceInitiale ? ' depuis le ' + esc(jour(r.echeanceInitiale)) : '') + '</span>' : ''; };
  /** v19 finCR_ : la date de fin ; à défaut, l'échéance pour ce qu'elle est. */
  var finCR = function (r) { return r.termine ? esc(jour(r.termine)) : r.echeance ? '<span class="cr-ech">éch. ' + esc(jour(r.echeance)) + '</span>' : '—'; };
  /** Statut v19 : EN RETARD, EN COURS, PLANIFIÉ, À VALIDER, À FAIRE ; classe late / encours sur Quand et Statut. */
  var statutCR = function (r) { return r.etat === 'retard' ? 'EN RETARD' : r.statut === 'en-cours' ? 'EN COURS' : r.statut === 'planifie' ? 'PLANIFIÉ' : r.statut === 'a-valider' ? 'À VALIDER' : 'À FAIRE'; };
  var classeCR = function (r) { return r.etat === 'retard' ? ' class="late"' : r.statut === 'en-cours' ? ' class="encours"' : ''; };
  /** Ligne d'un tableau, suivie de la ligne des photos (pleine largeur) s'il y en a d'imprimées. */
  var ligneCR = function (r, m, classe, cellules, n) {
    var f = C.figuresCR(r, m), cl = (classe ? [classe] : []).concat(f ? ['cr-has-imgs'] : []).join(' ');
    return '<tr' + (cl ? ' class="' + cl + '"' : '') + '>' + cellules + '</tr>' + (f ? '<tr class="cr-tr-imgs"><td colspan="' + n + '">' + f + '</td></tr>' : '');
  };

  /**
   * Corps HTML du CR (v19 renderExport) : ce que montre l'aperçu et ce qui est imprimé et déposé (avec le pied de page
   * et, pour un contrôle, le bandeau : voir documentCR). c = CHANTIER_.contenuCR(...) ou l'instantané d'un CR émis ;
   * m = { affaire, nomAffaire, projet, images ({ id: dataURL }), taille }.
   */
  C.corpsCR = function (c, m) {
    var prec = c.precedent ? c.precedent.numero : c.numero - 1, marquer = !!c.precedent;
    var pt = function (x) { return marquer && x.nouveau ? '● ' : ''; };
    var nouv = function (x) { return marquer && x.nouveau ? ' class="cr-new"' : ''; };
    var notes = function (r) { return C.notesCR(r.notes); };
    var h = '<article class="cr-doc"><div class="cr-header">' + (m.affaire ? '<div class="cr-affaire">' + esc(m.affaire + (m.nomAffaire ? ' · ' + m.nomAffaire : '')) + '</div>' : '') +
      '<div class="cr-title">Compte Rendu — ' + esc(m.projet) + '</div><div class="cr-subtitle">' + esc(jourLong(c.edite)) + '</div>' +
      (c.libelle ? '<div class="cr-crsubtitle">Compte rendu ' + esc(c.libelle) + ' - Projet ' + esc(m.projet) + '</div>' : '') +
      '<div class="cr-crnum">CR n°' + c.numero + '</div>' +
      '<div class="cr-edite">Édité le ' + esc(jourHeure(c.edite)) + ' — état du projet à cette heure' + (c.precedent ? ' · CR précédent : n°' + c.precedent.numero + ' du ' + esc(jour(c.precedent.le)) : '') + '</div></div>';
    if (String(c.presents || '').trim()) h += '<div class="cr-presents"><b>Présents :</b> ' + esc(String(c.presents).trim()) + '</div>';
    if (marquer && C.aDuNouveau(c)) h += '<div class="cr-legende"><b>●</b> <span class="cr-new">En rouge foncé</span> : nouveau depuis le CR n°' + prec + ' — y compris les actions clôturées et les échéances déplacées depuis ce CR.</div>';
    // Forçages actifs : ajout v2 (absents en v19, question ouverte à l'utilisateur)
    if ((c.forcages || []).length) h += '<div class="cr-section"><div class="cr-section-title">Forçages actifs (' + c.forcages.length + ')</div><table class="cr-table"><thead><tr><th>Adresse</th><th>Automate / zone</th><th>Motif et risque</th><th style="width:16%">Posé le</th></tr></thead><tbody>' +
      c.forcages.map(function (f) { return '<tr><td><b>' + esc(f.adresse) + '</b></td><td>' + esc([f.automate, f.zone].filter(Boolean).join(' · ')) + '</td><td>' + esc(f.motif) + '</td><td>' + esc(jour(f.pose)) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    if (c.requises.length) h += '<div class="cr-section"><div class="cr-section-title red">Actions requises (' + c.requises.length + ')</div><table class="cr-table"><thead><tr><th style="width:12%">Qui</th><th>Quoi</th><th style="width:16%">Quand</th><th style="width:14%">Statut</th></tr></thead><tbody>' +
      c.requises.map(function (r) {
        var quand = (esc(jour(r.echeance)) || '—') + (marquer && r.etait ? ' <span class="cr-tag">● était le ' + esc(jour(r.etait)) + '</span>' : '') + reportee(r);
        return ligneCR(r, m, '', '<td' + nouv(r) + '>' + esc(r.responsable || '—') + '</td><td' + nouv(r) + '>' + pt(r) + esc(r.texte) + notes(r) + '</td><td' + classeCR(r) + '>' + quand + '</td><td' + classeCR(r) + '>' + statutCR(r) + '</td>', 4);
      }).join('') + '</tbody></table></div>';
    if (c.terminees.length) h += '<div class="cr-section"><div class="cr-section-title green">Actions terminées (' + c.terminees.length + ')</div><table class="cr-table"><thead><tr><th style="width:12%">Qui</th><th>Quoi</th><th style="width:16%">Terminée le</th></tr></thead><tbody>' +
      c.terminees.map(function (r) {
        return ligneCR(r, m, 'done-text', '<td>' + esc(r.responsable || '—') + '</td><td>' + (marquer && r.cloturee ? '<span class="cr-tag">● clôturée depuis le CR n°' + prec + '</span> ' : '') + esc(r.texte) + notes(r) + '</td><td>' + finCR(r) + '</td>', 3);
      }).join('') + '</tbody></table></div>';
    if (c.journal.length) h += '<div class="cr-section"><div class="cr-section-title">Journal de bord — décisions et notes</div>' + c.journal.map(function (j) {
      return '<div class="cr-info-item' + (marquer && j.nouveau ? ' cr-new' : '') + '">' + pt(j) + esc(j.texte) + (j.responsable ? ' — @' + esc(j.responsable) : '') + '<span class="cr-info-date">' + esc(jourMois(j.le)) + '</span>' + notes(j) + C.figuresCR(j, m) + '</div>';
    }).join('') + '</div>';
    var passes = (c.rdv || []).filter(function (r) { return !r.avenir; }), avenir = (c.rdv || []).filter(function (r) { return r.avenir; });
    if (passes.length || avenir.length) {
      var lg = function (r) { return '<div class="cr-info-item"><b>' + esc(quandRdv(r)) + '</b> — ' + esc(String(r.titre || '').trim() || '(sans titre)') + (String(r.lieu || '').trim() ? ' — 📍 ' + esc(String(r.lieu).trim()) : '') + '</div>'; };
      var grp = function (t, l) { return l.length ? '<div class="cr-rdv-groupe">' + t + ' (' + l.length + ')</div>' + l.map(lg).join('') : ''; };
      h += '<div class="cr-section"><div class="cr-section-title">📅 Réunions et rendez-vous</div>' + grp(c.precedent ? 'Depuis le CR n°' + c.precedent.numero : 'Passés', passes) + grp('À venir', avenir) + '</div>';
    }
    if (!c.requises.length && !c.terminees.length && !c.journal.length && !passes.length && !avenir.length) h += '<div class="cr-vide">Aucun item à inclure dans le compte rendu.</div>';
    var proch = C.prochaine(c);
    if (proch) h += '<div class="cr-prochaine"><b>Prochaine réunion :</b> ' + esc(proch) + '</div>';
    return h + '</article>';
  };

  /**
   * Notes d'un élément dans le CR, dans l'ordre du fil (« ↳ texte 05 oct. », réponses décalées) ; nouvelle = rouge foncé,
   * précédée de « ● » dans le CR par projet (sansPoint : CR par responsable, comme en v19).
   */
  C.notesCR = function (liste, sansPoint) {
    if (!liste || !liste.length) return '';
    return '<div class="cr-notes">' + liste.map(function (n) {
      return '<div class="' + (n.reponseA ? 'cr-reply' : 'cr-note') + (n.nouveau ? ' is-new' : '') + '">↳ ' + (n.nouveau && !sansPoint ? '● ' : '') + esc(String(n.texte).replace(/^(\s*↳\s*)+/, '')) +
        ' <span class="cr-note-date">' + esc(jourMois(n.le)) + '</span></div>';
    }).join('') + '</div>';
  };
  /** Vrai si le CR marque quelque chose en rouge (élément, note, clôture ou report depuis le CR précédent) ; v19 aNouveau. */
  C.aDuNouveau = function (c) {
    var n = function (l) { return l.nouveau || l.cloturee || l.etait || (l.notes || []).some(function (x) { return x.nouveau; }); };
    return [].concat(c.requises || [], c.terminees || [], c.journal || []).some(n);
  };

  /* ---------- CR par responsable : tous projets confondus, non numéroté (v19 AT-F68) ---------- */
  /** Toutes les photos d'un CR par responsable : [{ id, code, projet }]. */
  C.photosDuCRResp = function (c) {
    return C.photosDuCR({ requises: [].concat.apply([], c.projets.map(function (p) { return p.requises; })), terminees: [].concat.apply([], c.projets.map(function (p) { return p.terminees; })), journal: [] });
  };
  C.corpsCRResponsable = function (c, m) {
    var noms = c.projets.map(function (p) { return p.nom; });
    var quoi = function (l) { return (l.nouveau ? '● ' : '') + esc(l.texte) + C.notesCR(l.notes, true); };
    return '<article class="cr-doc"><div class="cr-header"><div class="cr-title">Compte Rendu — ' + esc(c.responsable) + '</div><div class="cr-subtitle">' + esc(jourLong(c.edite)) + '</div>' +
      (c.projets.length ? '<div class="cr-crnum">Tous projets confondus — ' + c.projets.length + ' projet' + (c.projets.length > 1 ? 's' : '') + ' : ' + esc(noms.join(' · ')) + '</div>' : '') +
      '<div class="cr-edite">Édité le ' + esc(jourHeure(c.edite)) + ' — état à cette heure</div></div>' +
      (c.rouge ? '<div class="cr-legende"><b>●</b> <span class="cr-new">En rouge foncé</span> : ' + (c.premier ? 'nouveau (premier compte rendu de ' + esc(c.responsable) + ').' : 'nouveau depuis le dernier compte rendu de ' + esc(c.responsable) + '.') + '</div>' : '') +
      (c.projets.length ? '' : '<div class="cr-vide">Aucune action attribuée à ' + esc(c.responsable) + '.</div>') +
      c.projets.map(function (p) {
        return '<div class="cr-section"><div class="cr-section-title">Projet ' + esc(p.nom) + '</div><div class="cr-ref">Référence : ' + (p.reference ? 'dernier CR du projet, n°' + p.reference.numero + ' du ' + esc(jour(p.reference.le)) : 'aucun CR du projet émis') + '.</div>' +
          (p.requises.length ? '<table class="cr-table"><thead><tr><th>Quoi</th><th style="width:16%">Quand</th><th style="width:16%">Statut</th></tr></thead><tbody>' +
            p.requises.map(function (l) { return ligneCR(l, m, '', '<td' + (l.nouveau ? ' class="cr-new"' : '') + '>' + quoi(l) + '</td><td' + classeCR(l) + '>' + (esc(jour(l.echeance)) || '—') + reportee(l) + '</td><td' + classeCR(l) + '>' + statutCR(l) + '</td>', 3); }).join('') + '</tbody></table>' : '') +
          (p.terminees.length ? '<table class="cr-table cr-terminees"><thead><tr><th>Quoi (terminé)</th><th style="width:16%">Terminée le</th></tr></thead><tbody>' +
            p.terminees.map(function (l) { return ligneCR(l, m, 'done-text', '<td>' + esc(l.texte) + C.notesCR(l.notes, true) + '</td><td>' + finCR(l) + '</td>', 2); }).join('') + '</tbody></table>' : '') +
          (p.journal.length ? '<div class="cr-section-title cr-sous-titre">Journal de bord du projet (30 derniers jours)</div>' + p.journal.map(function (j) { return '<div class="cr-info-item">' + esc(j.texte) + (j.responsable ? ' — @' + esc(j.responsable) : '') + '<span class="cr-info-date">' + esc(jourMois(j.le)) + '</span></div>'; }).join('') : '') +
          '</div>';
      }).join('') + '</article>';
  };

  var DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  /** Photos d'un élément dans le CR (seulement celles chargées ; m.images = { id: dataURL }), légende seule (v19 imgCR). En « Grand », l'action est rappelée au-dessus. */
  C.figuresCR = function (r, m) {
    var imgs = (r.photos || []).filter(function (p) { return m.images && DATA_IMAGE.test(m.images[p.id] || ''); });
    if (!imgs.length) return '';
    return '<div class="cr-imgs t-' + esc(m.taille || 'normal') + '">' + imgs.map(function (p) {
      return '<figure><div class="cr-img-ctx">' + esc(r.texte) + '</div><img alt="" src="' + m.images[p.id] + '">' + (p.legende ? '<figcaption>' + esc(p.legende) + '</figcaption>' : '') + '</figure>';
    }).join('') + '</div>';
  };

  /* Feuille de style du document (v19 CR_CSS_DOC), limitée à .cr-doc : l'aperçu est posé dans la page de l'application. */
  var D = '.cr-doc';
  var STYLE_CR = D + '{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;line-height:1.6;font-size:13px;max-width:820px;margin:0 auto}' +
    D + ' *{box-sizing:border-box}' + D + ' .cr-header{border-bottom:3px solid #1a1a1a;padding-bottom:16px;margin-bottom:32px}' + D + ' .cr-affaire{font-size:11px;color:#888}' +
    D + ' .cr-title{font-size:22px;font-weight:700;line-height:1.3}' + D + ' .cr-subtitle{font-size:13px;color:#666;margin-top:4px}' + D + ' .cr-crsubtitle{font-size:14px;font-weight:600;color:#E53E3E;margin-top:6px}' +
    D + ' .cr-crnum{font-size:12px;font-weight:600;color:#888;margin-top:2px}' + D + ' .cr-edite{font-size:11px;color:#666;margin-top:2px}' +
    D + ' .cr-section{margin-bottom:28px}' + D + ' .cr-section-title{font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;padding-bottom:6px;border-bottom:1px solid #ddd}' +
    D + ' .cr-section-title.red{color:#E53E3E;border-color:#E53E3E}' + D + ' .cr-section-title.green{color:#22854a;border-color:#22854a}' + D + ' .cr-sous-titre{margin-top:12px;font-size:12px}' +
    D + ' .cr-table{width:100%;border-collapse:collapse;font-size:13px}' + D + ' .cr-table th{text-align:left;font-weight:600;padding:8px 10px;background:#f5f5f5;border:0;border-bottom:1px solid #ddd;color:#1a1a1a;height:auto}' +
    D + ' .cr-table td{padding:8px 10px;border:0;border-bottom:1px solid #eee;vertical-align:top;height:auto}' + D + ' .cr-table tr:hover td{background:none}' + D + ' .cr-table+.cr-table{margin-top:8px}' +
    D + ' .late{color:#E53E3E;font-weight:600}' + D + ' .encours{color:#7A5200;font-weight:600}' + D + ' .done-text td{color:#22854a}' + D + ' .cr-new,' + D + ' .done-text td.cr-new{color:#9B1C1C;font-weight:600}' +
    D + ' .cr-tag{font-size:10.5px;font-weight:600;color:#9B1C1C;white-space:nowrap}' + D + ' .cr-ech{color:#999;font-size:11px;white-space:nowrap}' +
    D + ' .cr-notes{padding:4px 0 4px 12px;border-left:2px solid #E8E8E6;margin-top:4px}' + D + ' .cr-note{font-size:11px;color:#666;padding:2px 0;font-weight:400}' + D + ' .cr-note.is-new{color:#9B1C1C;font-weight:500}' +
    D + ' .cr-note-date{color:#aaa;font-size:10px;margin-left:6px;font-weight:400}' + D + ' .cr-reply{margin-left:16px;font-size:10px;color:#888;padding:1px 0;font-weight:400}' + D + ' .cr-reply.is-new{color:#9B1C1C;font-weight:500}' +
    D + ' .cr-info-item{padding:6px 0;border-bottom:1px solid #f0f0f0;font-size:13px}' + D + ' .cr-info-date{color:#888;font-size:11px;margin-left:8px;font-weight:400}' + D + ' .cr-rdv-groupe{font-weight:600;font-size:13px;margin-top:6px}' +
    D + ' .cr-legende{font-size:11px;color:#666;margin:-20px 0 24px}' + D + ' .cr-presents{font-size:12.5px;margin:-18px 0 22px}' + D + ' .cr-prochaine{font-size:12.5px;margin-top:18px;padding-top:8px;border-top:1px solid #ddd}' +
    D + ' .cr-ref{font-size:11.5px;color:#666;margin:-4px 0 8px}' + D + ' .cr-vide{text-align:center;padding:40px;color:#aaa;font-size:14px}' +
    D + ' .cr-imgs{display:flex;flex-wrap:wrap;gap:14px 16px;margin-top:10px;align-items:flex-start;--iw:320px;--ih:340px}' + D + ' .cr-imgs.t-compact{--iw:205px;--ih:210px}' + D + ' .cr-imgs.t-grand{--iw:660px;--ih:880px;justify-content:center}' +
    D + ' .cr-img-ctx{display:none}' + D + ' .t-grand .cr-img-ctx{display:block;font-size:10.5px;font-weight:600;color:#8a8a86;text-transform:uppercase;letter-spacing:.4px;padding-bottom:4px}' +
    D + ' .cr-imgs figure{margin:0;max-width:min(var(--iw),100%);page-break-inside:avoid;break-inside:avoid}' + D + ' .cr-imgs img{display:block;max-width:min(var(--iw),100%);max-height:var(--ih);width:auto;height:auto;border:1px solid #d8d8d6;border-radius:4px;background:#fff}' +
    D + ' .cr-imgs figcaption{font-size:10.5px;color:#555;font-style:italic;padding-top:4px;line-height:1.35}' + D + ' .cr-table tr.cr-has-imgs>td{border-bottom:none;padding-bottom:2px}' + D + ' .cr-tr-imgs>td{padding:0 10px 14px;border-bottom:1px solid #eee}' +
    '.cr-controle{border:2px dashed #B42318;color:#B42318;text-align:center;font-weight:700;font-size:12px;letter-spacing:.06em;padding:6px 10px;margin:0 0 18px}' +
    '.cr-pied{margin-top:40px;padding-top:12px;border-top:1px solid #ddd;font-size:11px;color:#aaa;text-align:center;break-before:avoid;page-break-before:avoid}' +
    '@media print{' + D + ' .cr-table thead{display:table-header-group}}';
  C.STYLE_CR = STYLE_CR;

  /** Pages : A4 ; pied répété sur chaque feuille avec « page n / N » là où le navigateur sait le faire (v19 crDocument_). */
  // « < » et « > » échappés en CSS : un « </style> » venu de la saisie (projet, responsable) ne ferme pas la feuille de style
  var chaineCss = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\3C ').replace(/>/g, '\\3E ').replace(/[\r\n]+/g, ' ') + '"'; };
  /** Document HTML complet (impression, PDF) : titre, contenu, pied (v19 crDocument_). */
  C.documentImprimable = function (titre, contenu, pied) {
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title>' +
      '<script>if(typeof CSSMarginRule!=="undefined")document.documentElement.className="mb";<\/script>' +
      '<style>' + STYLE_CR + 'body{margin:0;padding:40px;-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{body{padding:0}}' +
      '@page{size:A4;margin:14mm 12mm 16mm;@bottom-center{content:' + chaineCss(pied) + ' " · page " counter(page) " / " counter(pages);font:9px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#9a9a9a}}' +
      '@media print{html.mb .cr-pied{display:none}}</style></head><body>' + contenu + '<div class="cr-pied">' + esc(pied) + '</div></body></html>';
  };
  /**
   * Document d'un CR par projet. m.controle : bandeau « DOCUMENT DE CONTRÔLE — NON ÉMIS » sur la première page et pied
   * « CONTRÔLE, NON ÉMIS — … » sur chaque feuille (v19 printCRControle). Titre « CR<n> <projet> - <date longue> ».
   */
  C.documentCR = function (c, m) {
    var j = jourLong(c.edite);
    if (m.controle) {
      return C.documentImprimable('CR' + c.numero + ' (contrôle) ' + m.projet + ' - ' + j,
        '<div class="cr-controle">DOCUMENT DE CONTRÔLE — NON ÉMIS · le n°' + c.numero + ' n’est pas consommé, rien n’est enregistré ni déposé</div>' + C.corpsCR(c, m),
        'CONTRÔLE, NON ÉMIS — CR n°' + c.numero + ' — ' + m.projet + ' — ' + j);
    }
    return C.documentImprimable('CR' + c.numero + ' ' + m.projet + ' - ' + j, C.corpsCR(c, m), 'CR n°' + c.numero + ' — ' + m.projet + ' — ' + j);
  };
  C.documentCRResponsable = function (c, m) {
    var j = jourLong(c.edite);
    return C.documentImprimable('CR ' + c.responsable + ' - ' + j, C.corpsCRResponsable(c, m), 'Compte rendu — ' + c.responsable + ' — ' + j);
  };

  /* ---------- CR émis : document remis, dépôt dans le Drive du projet (v19 crEmettre_, crDeposer_) ---------- */
  var moi = ((window.AP2_AMORCE || {}).moi || {}).email || '';
  var htmlSession = {}, depotsEnCours = {}, depotsEchoues = {};
  /** Garde, pour la session, le document imprimé d'un CR émis : c'est lui qui est déposé (v19 _crHtmlSession). */
  C.garderDocumentEmis = function (id, html) { htmlSession[id] = html; };
  /**
   * Méta d'un CR émis : figée dans l'instantané à l'émission (affaire, projet, client, site, taille des photos), pour que
   * le document refait soit celui qui a été remis ; à défaut (ancien CR), celle d'aujourd'hui.
   */
  C.metaEmis = function (code, projet, inst) {
    var f = inst.document || {}, aff = M.affaire(code) || {}, prj = (aff.projets || []).filter(function (p) { return p.id === projet; })[0];
    return { affaire: f.affaire || code, nomAffaire: f.nomAffaire || aff.nom || '', projet: f.projet || (prj ? prj.nom : projet), client: f.client || aff.client || '', site: f.site || aff.site || '',
      taille: TAILLES[f.taille] ? f.taille : C.tailleCR() };
  };
  /** Document d'un CR émis, refait depuis son instantané (photos rechargées) : réimpression sans PDF déposé, dépôt différé. */
  C.documentEmis = function (code, projet, e) {
    var inst = e.instantane, m = C.metaEmis(code, projet, inst);
    return C.imagesCR(C.photosDuCR(inst, code, projet), m.taille).then(function (r) { m.images = r.images; return C.documentCR(inst, m); });
  };
  /** État du dépôt d'un CR pour « Derniers CR émis » : 'envoi', le message d'un échec, ou ''. */
  C.etatDepot = function (id) { return depotsEnCours[id] ? 'envoi' : depotsEchoues[id] || ''; };
  /**
   * Dépose le document d'un CR émis : celui imprimé pendant la session, sinon refait depuis l'instantané. remplacer :
   * « Réessayer » d'un dépôt fait en HTML. Un refus est retenu (pas de nouvel essai automatique) ; une coupure non.
   */
  C.deposerCR = function (code, projet, e, remplacer) {
    if (depotsEnCours[e.id]) return depotsEnCours[e.id];
    delete depotsEchoues[e.id];
    var p = (htmlSession[e.id] ? Promise.resolve(htmlSession[e.id]) : C.documentEmis(code, projet, e)).then(function (html) {
      return M.deposerCR(code, projet, e.id, html, remplacer);
    }).then(function (d) {
      delete depotsEnCours[e.id];
      var n = ((d.cr && d.cr.emis) || []).filter(function (x) { return x.id === e.id; })[0], html = n && n.pdf && n.pdf.voie === 'html';
      if (n && n.pdf && !html) delete htmlSession[e.id];
      if (d.avertissement) ui.toast(d.avertissement, 'info');
      else ui.toast(html ? '⚠ CR n°' + e.numero + ' déposé en HTML, pas en PDF' : '✓ PDF du CR n°' + e.numero + ' déposé dans Suivi chantier/CR', html ? 'info' : 'ok');
      return d;
    }, function (err) {
      delete depotsEnCours[e.id];
      if (err.code !== 'RESEAU') depotsEchoues[e.id] = err.message;
      throw err;
    });
    depotsEnCours[e.id] = p;
    return p;
  };
  /**
   * Au retour du réseau (après la synchronisation) et au démarrage : dépose les CR émis sur cet appareil qui attendent
   * leur PDF (case « Déposer chaque CR émis » cochée à l'émission) — v19 : file locale, « renvoyé tout seul au retour du réseau ».
   */
  C.deposerEnAttente = function () {
    if (!M.etat().enLigne) return;
    M.chantiers().forEach(function (c) {
      var d = c.doc;
      if (!d || d._local || !d.cr) return;
      (d.cr.emis || []).forEach(function (e) {
        if (e.pdf || e.depot === false || (moi && e.par !== moi) || depotsEnCours[e.id] || depotsEchoues[e.id] || !e.instantane) return;
        C.deposerCR(c.code, c.projet, e).catch(function () { /* état affiché dans « Derniers CR émis » */ });
      });
    });
  };
  if (M.apresSynchro) M.apresSynchro(function () { C.deposerEnAttente(); });

  /**
   * Imprime un document HTML (cadre caché) → Promise, résolue une fois le dialogue d'impression rendu, rejetée si le
   * navigateur refuse. Le navigateur ne dit pas si l'utilisateur a imprimé ou annulé : à l'appelant de le demander.
   */
  /**
   * Document de l'iframe prêt à imprimer : polices chargées et chaque image décodée (photos en data URL d'une fiche ou
   * d'un CR : sinon des cadres vides), 3 s au plus ; 150 ms au moins pour la mise en page.
   */
  function pretAImprimer(doc) {
    var attentes = [], sansErreur = function (p) { return Promise.resolve(p).then(null, function () { /* image illisible : imprimée telle quelle */ }); };
    try { if (doc.fonts && doc.fonts.ready) attentes.push(sansErreur(doc.fonts.ready)); } catch (e) { /* pas d'API des polices */ }
    Array.prototype.forEach.call(doc.images || [], function (img) {
      attentes.push(sansErreur(img.decode ? img.decode() : img.complete ? null : new Promise(function (ok) { img.onload = img.onerror = ok; })));
    });
    var plafond = new Promise(function (ok) { setTimeout(ok, 3000); });
    return Promise.all([Promise.race([Promise.all(attentes), plafond]), new Promise(function (ok) { setTimeout(ok, 150); })]);
  }
  /** Cadre caché (0 × 0) où le document est écrit : il y est mis en page comme à l'écran (largeur fixée par sa feuille de style). */
  function cadre(html) {
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    try { f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close(); }
    catch (e) { f.remove(); throw e; }
    return f;
  }
  /**
   * o.avant(doc) (facultatif) : appelé une fois le document prêt (polices, images), juste AVANT print(), dans le même
   * tour : ce qu'il calcule sur la mise en page (n° de page du sommaire du dossier des Essais, R7) est imprimé. S'il
   * lève, rien n'est imprimé et la promesse est rejetée avec son erreur.
   */
  C.imprimerPuis = function (html, o) {
    o = o || {};
    return new Promise(function (ok, ko) {
      var f;
      try { f = cadre(html); } catch (e) { ko(new Error('Impression indisponible ici.')); return; }
      pretAImprimer(f.contentDocument).then(function () {
        try { if (o.avant) o.avant(f.contentDocument); }
        catch (e) { f.remove(); ko(e); return; }
        try { f.contentWindow.focus(); f.contentWindow.print(); ok(); } catch (e) { ko(new Error('Impression refusée par le navigateur.')); }
        setTimeout(function () { f.remove(); }, 4000);
      });
    });
  };
  /**
   * Met un document en page dans un cadre caché, SANS l'imprimer (📤 Archiver des Essais : sommaire paginé avant le dépôt)
   * → Promise du résultat de fn(doc), appelée une fois le document prêt (polices, images) ; le cadre est ensuite retiré.
   */
  C.mettreEnPage = function (html, fn) {
    return new Promise(function (ok, ko) {
      var f;
      try { f = cadre(html); } catch (e) { ko(new Error('Mise en page indisponible ici.')); return; }
      pretAImprimer(f.contentDocument).then(function () {
        var r, err = null;
        try { r = fn(f.contentDocument); } catch (e) { err = e; }
        f.remove();
        if (err) ko(err); else ok(r);
      });
    });
  };
  /** Imprime un CR par projet (émis ou contrôle) ; en cas de refus, renvoie au PDF déposé sur Drive. */
  C.imprimer = function (html) {
    C.imprimerPuis(html).catch(function (e) { ui.toast(e.message + ' Pour un CR émis, utilisez le PDF déposé sur Drive.', 'nok'); });
    return true;
  };
})();
