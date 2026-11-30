/* Éléments du Suivi chantier partagés par le Cockpit et l'écran Suivi chantier : ligne d'action, gestes
   (fait, reporter, modifier, commenter, supprimer), saisie rapide, pose d'un forçage. Toute écriture passe par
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
    var a = it.action, e = CHANTIER_.etat(a, M.aujourdhui());
    var detail = opts.cockpit ? [a.responsable ? '@' + a.responsable : '', C.quandCockpit(a, M.aujourdhui())].filter(Boolean).join(' · ')
      : [opts.contexte ? it.nomProjet : '', a.responsable ? '@' + a.responsable : 'sans responsable', C.echeance(a), (a.notes || []).length ? a.notes.length + ' commentaire' + (a.notes.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
    var termine = a.statut === 'termine';
    var gestes = '<span class="rang gestes" data-code="' + esc(it.code) + '" data-projet="' + esc(it.projet) + '" data-id="' + esc(a.id) + '">' +
      (opts.statut ? '<button class="etat e-' + ETATS[e][0] + '" type="button" data-geste="statut" title="Changer le statut">' + esc(termine ? 'Terminé' : CHANTIER_.LIBELLES[a.statut]) + '</button>' : '') +
      (termine ? bouton('rouvrir', 'reporter', 'Rouvrir') : bouton('fait', 'fait', 'Fait') + bouton('reporter', 'reporter', 'Reporter')) +
      (opts.complet ? bouton('modifier', 'note', 'Modifier') + bouton('commenter', 'commentaire', 'Commenter') + bouton('supprimer', 'corbeille', 'Supprimer') : '') +
      (opts.ouvrir ? '<a class="btn petit discret" aria-label="Ouvrir le Suivi chantier" title="Ouvrir le Suivi chantier" href="#chantier/' + esc(it.code) + '/' + esc(it.projet) + '/suivi/' + esc(a.id) + '">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a>' : '') +
      '</span>';
    return { code: opts.contexte ? it.code : '', libelle: a.texte, detail: detail + (a._local ? ' · en attente de synchronisation' : ''), valeur: gestes };
  };

  /**
   * Écrit une opération et annonce le succès. Rend le document écrit (ou projeté s'il attend son envoi).
   * Un collègue a écrit depuis : le magasin relit et rejoue l'op sur la version actuelle (C3, fusion v19). Un CONFLIT
   * n'arrive donc ici que pour une op non rejouable (émission d'un CR) : la vue est relue, puis la promesse est REJETÉE
   * (rien n'est enregistré) ; l'appelant garde la fenêtre ouverte ou rend le texte saisi, et affiche l'erreur.
   */
  function appliquer(code, projet, x, succes) {
    return M.chantierAppliquer(code, projet, x).then(function (doc) {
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

  var CYCLE = { 'a-faire': 'planifie', planifie: 'en-cours', 'en-cours': 'a-valider', 'a-valider': 'a-faire' };

  /**
   * Panneau « Reporter » déplié sous la ligne (Cockpit, v19 ckLigneHtml_) : Demain, Dans 1 semaine, une date (pas avant
   * aujourd'hui) et OK ; un seul ouvert à la fois. fin(promesse) termine le geste.
   */
  function panneauReporter(racine, b, code, projet, id, fin) {
    var rangee = b.closest('.rangee'), ouvert = rangee.querySelector('.ck-rep');
    racine.querySelectorAll('.ck-rep').forEach(function (p) { p.remove(); });
    racine.querySelectorAll('[data-geste="reporter"][aria-expanded="true"]').forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
    if (ouvert) return;
    b.setAttribute('aria-expanded', 'true');
    var p = ui.el('<div class="ck-rep rang"><button class="btn petit" type="button" data-vers="demain">Demain</button><button class="btn petit" type="button" data-vers="semaine">Dans 1 semaine</button>' +
      '<input type="date" class="ck-date" aria-label="Nouvelle échéance" min="' + esc(M.aujourdhui()) + '"><button class="btn petit" type="button" data-vers="date">OK</button><span class="erreur-ligne" role="status"></span></div>');
    rangee.appendChild(p);
    p.addEventListener('click', function (ev) {
      var v = ev.target.closest('[data-vers]'); if (!v) return;
      ev.stopPropagation();
      var vers = v.dataset.vers;
      if (vers === 'date') { vers = p.querySelector('.ck-date').value; if (!vers) { p.querySelector('.erreur-ligne').textContent = '⚠ Choisis une date.'; return; } }
      p.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
      fin(appliquer(code, projet, { operation: 'reporterAction', id: id, vers: vers, aujourdhui: M.aujourdhui() },
        vers === 'demain' ? 'Reportée à demain' : vers === 'semaine' ? 'Reportée d\'une semaine' : 'Échéance reportée au ' + ui.jourCourt(vers)));
    });
  }

  /**
   * Branche les gestes sur un conteneur ; apres() est appelé après chaque écriture réussie.
   * opts.reporterSurPlace : « Reporter » déplie un panneau sous la ligne (Cockpit) au lieu d'ouvrir une fenêtre (Suivi).
   */
  C.brancher = function (racine, apres, opts) {
    opts = opts || {};
    racine.addEventListener('click', function (e) {
      var b = e.target.closest('[data-geste]');
      if (!b || !racine.contains(b)) return;
      var g = b.closest('.gestes'); if (!g) return;
      var code = g.dataset.code, projet = g.dataset.projet, id = g.dataset.id, geste = b.dataset.geste;
      var act = trouver(code, projet, id);
      if (!act) { ui.toast('Action introuvable : rechargez.', 'nok'); return; }
      var fin = function (p) { return p.then(function (r) { if (apres) apres(); return r; }).catch(function (err) { ui.toast(err.message, 'nok'); }); };
      if (geste === 'fait') fin(appliquer(code, projet, { operation: 'terminerAction', id: id }, 'Action terminée'));
      else if (geste === 'rouvrir') fin(appliquer(code, projet, { operation: 'terminerAction', id: id, fait: false }, 'Action rouverte'));
      else if (geste === 'statut') { if (act.statut !== 'termine') fin(appliquer(code, projet, { operation: 'modifierAction', id: id, champs: { statut: CYCLE[act.statut] || 'a-faire' } })); }
      else if (geste === 'supprimer') ui.modale({ titre: 'Supprimer cette action ?', corps: '<p>« ' + esc(act.texte) + ' »</p><p class="attenue">Elle disparaît du suivi (le journal de l\'affaire garde la trace de la suppression).</p>',
        actions: [{ libelle: 'Annuler' }, { libelle: 'Supprimer', danger: true, fn: function () { return appliquer(code, projet, { operation: 'supprimerAction', id: id }, 'Action supprimée').then(function (r) { if (apres) apres(); return r; }); } }] });
      else if (geste === 'reporter' && opts.reporterSurPlace) panneauReporter(racine, b, code, projet, id, fin);
      else if (geste === 'reporter') { var mr = ui.modale({ titre: 'Reporter l\'échéance', corps: '<p>' + esc(act.texte) + '</p><div class="rang">' +
        '<button class="btn" type="button" data-vers="demain">Demain</button><button class="btn" type="button" data-vers="semaine">Dans une semaine</button></div>' +
        '<div class="formulaire" style="margin-top:12px">' + ui.champ('vers', 'Ou une date précise', act.echeance || '', { type: 'date' }) + '</div>',
        actions: [{ libelle: 'Annuler' }, { libelle: 'Reporter à cette date', prim: true, fn: function (m) {
          var v = m.racine.querySelector('#ch-vers').value;
          if (!v) throw new Error('Choisissez une date.');
          return appliquer(code, projet, { operation: 'reporterAction', id: id, vers: v }, 'Échéance reportée au ' + ui.jourCourt(v)).then(function (r) { if (apres) apres(); return r; });
        } }] });
        mr.racine.addEventListener('click', function (ev) {
          var v = ev.target.closest('[data-vers]'); if (!v) return;
          mr.fermer();
          fin(appliquer(code, projet, { operation: 'reporterAction', id: id, vers: v.dataset.vers }, v.dataset.vers === 'demain' ? 'Reportée à demain' : 'Reportée d\'une semaine'));
        }); }
      else if (geste === 'modifier') {
        var info = act.type === 'info';
        var mm = ui.modale({ titre: info ? 'Modifier l\'info' : 'Modifier l\'action', corps: '<div class="formulaire">' + ui.champ('texte', info ? 'Info' : 'Action', act.texte, { requis: true, long: true, max: 2000 }) +
          '<div class="deux-col">' + ui.champ('responsable', 'Responsable', act.responsable, { max: 40, indice: 'ex. Thomas' }) + (info ? '' : ui.champ('echeance', 'Échéance', act.echeance || '', { type: 'date' })) + '</div>' +
          (info ? '' : ui.champ('statut', 'Statut', act.statut === 'termine' ? 'a-faire' : act.statut, { choix: ['a-faire', 'planifie', 'en-cours', 'a-valider'].map(function (s) { return [s, CHANTIER_.LIBELLES[s]]; }) })) + '</div>' +
          '<p class="attenue zone-coller">Photo : collez une image (Ctrl+V) ou déposez-la dans cette fenêtre.</p>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Enregistrer', prim: true, fn: function (m) {
            var v = ui.valeurs(m.racine), champs = {};
            (info ? ['texte', 'responsable'] : ['texte', 'responsable', 'echeance']).forEach(function (k) { if (String(v[k] || '') !== String(act[k] || '')) champs[k] = v[k] || null; });
            if (!info && act.statut !== 'termine' && v.statut !== act.statut) champs.statut = v.statut;
            if (!Object.keys(champs).length) { ui.toast('Aucune modification', 'info'); return true; }
            return appliquer(code, projet, { operation: 'modifierAction', id: id, champs: champs }, info ? 'Info enregistrée' : 'Action enregistrée').then(function (r) { if (apres) apres(); return r; });
          } }] });
        C.accepterPhotos(mm.racine, mm.racine.querySelector('.modale'), code, projet, id, apres);
      }
      else if (geste === 'commenter') ui.modale({ titre: 'Notes', corps: '<p><b>' + esc(act.texte) + '</b></p>' +
        ((act.notes || []).length ? '<div style="display:grid;gap:8px;margin:10px 0">' + CHANTIER_.filNotes(act.notes).map(function (n) { return '<div class="ligne' + (n.reponseA ? ' reponse' : '') + '"><span>' + (n.reponseA ? '↳ ' : '') + esc(n.texte) + '</span><span class="attenue">' + esc(String(n.par).split('@')[0]) + ' · ' + esc(ui.date(n.le)) + '</span></div>'; }).join('') + '</div>' : '<p class="attenue">Aucune note.</p>') +
        '<div class="formulaire">' + ui.champ('texte', 'Nouvelle note', '', { long: true, max: 2000 }) + '</div>',
        actions: [{ libelle: 'Fermer' }, { libelle: 'Ajouter', prim: true, fn: function (m) {
          var t = m.racine.querySelector('#ch-texte').value;
          if (!t.trim()) throw new Error('Écrivez la note.');
          return appliquer(code, projet, { operation: 'commenterAction', id: id, texte: t }, 'Note ajoutée').then(function (r) { if (apres) apres(); return r; });
        } }] });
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

  /** Fenêtre « Poser un shunt » : champs et libellés du formulaire de la v19 (seule l'adresse / mnémonique est obligatoire). */
  C.poserForcage = function (code, projet, apres) {
    ui.modale({ titre: 'Poser un shunt', corps: '<div class="formulaire"><div class="deux-col">' + ui.champ('zone', 'Zone / équipement', '', { max: 200 }) + ui.champ('automate', 'Automate / CPU', '', { max: 200, indice: 'ex. API-02' }) + '</div>' +
      '<div class="deux-col">' + ui.champ('adresse', 'Adresse / mnémonique', '', { requis: true, max: 200, indice: 'ex. %I0.4' }) + ui.champ('type', 'Type', 'forcage', { choix: C.choixTypesForcage() }) + '</div>' +
      ui.champ('valeur', 'Valeur forcée', '', { max: 200 }) + ui.champ('motif', 'Motif / risque', '', { long: true, max: 2000 }) + ui.champ('posePar', 'Posé par', '', { max: 40 }) + '</div>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Poser', prim: true, danger: false, fn: function (m) {
        var v = ui.valeurs(m.racine); v.operation = 'poserForcage';
        return appliquer(code, projet, v, 'Forçage posé').then(function (r) { if (apres) apres(); return r; });
      } }] });
  };

  C.leverForcage = function (code, projet, f, apres) {
    ui.modale({ titre: 'Lever le forçage ' + f.adresse, corps: '<p>' + esc(f.motif) + '</p><div class="formulaire">' + ui.champ('commentaire', 'Commentaire (facultatif)', '', { long: true, max: 2000 }) + '</div><p class="attenue">Le forçage reste au registre, marqué levé.</p>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Lever', prim: true, fn: function (m) {
        return appliquer(code, projet, { operation: 'leverForcage', id: f.id, commentaire: m.racine.querySelector('#ch-commentaire').value }, 'Forçage levé').then(function (r) { if (apres) apres(); return r; });
      } }] });
  };

  /** Choix d'un projet (rattachement d'un rendez-vous ou d'un mail). projets = [{ code, projet, libelle }]. */
  C.choisirProjet = function (titre, projets, suggere, valider) {
    if (!projets.length) { ui.toast('Aucun projet en cours : créez d\'abord un projet dans une affaire.', 'nok'); return; }
    ui.modale({ titre: titre, corps: '<div class="formulaire">' + ui.champ('projet', 'Projet', String(Math.max(0, suggere)), { choix: projets.map(function (p, i) { return [String(i), p.libelle]; }) }) + '</div>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Rattacher', prim: true, fn: function (m) { return valider(projets[+m.racine.querySelector('#ch-projet').value]); } }] });
  };

  /* ---------- Photos (cartes d'action et d'info du Suivi) ----------
     Comme en v19 : 📷 « Prendre une photo » (caméra arrière, une photo) et 🖼️ « Choisir une photo du téléphone »
     (plusieurs) directement sur la carte ; vignettes 104×78 avec leur légende (enregistrée en quittant le champ) et
     « × » pour supprimer (confirmation). Une photo prise hors ligne attend sur l'appareil et part au retour du réseau. */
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

  /** Charge les images des vignettes affichées dans racine (appareil, sinon serveur). */
  C.remplirVignettes = function (racine, code, projet) {
    racine.querySelectorAll('.vignette[data-photo]').forEach(function (f) {
      var img = f.querySelector('img');
      if (img.getAttribute('src')) return;
      AP2.photos.lire(code, projet, f.dataset.photo).then(function (d) {
        if (!d || !document.body.contains(f)) return;
        img.src = d; img.hidden = false;
        var a = f.querySelector('.attente'); if (a) a.remove();
        f.querySelector('[data-voir]').disabled = false;
      });
    });
  };

  /** Visionneuse plein écran : toucher n'importe où (ou Échap) ferme. */
  C.visionneuse = function (src, legende) {
    var avant = document.activeElement;
    var v = ui.el('<div class="visionneuse" role="dialog" aria-modal="true" aria-label="Photo"><img alt=""><div class="vis-legende"></div><button class="icone-btn" type="button" aria-label="Fermer">' + AP2.icone('fermer') + '</button></div>');
    v.querySelector('img').src = src;
    v.querySelector('.vis-legende').textContent = legende || '';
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
   * la fenêtre Synchronisation).
   */
  C.ajouterPhotos = function (code, projet, id, fichiers, apres) {
    var liste = Array.prototype.slice.call(fichiers || []);
    var images = liste.filter(function (f) { return /^image\//.test(f.type || ''); });
    if (liste.length && !images.length) { ui.toast('Ce fichier n\'est pas une image : rien n\'a été ajouté.', 'nok'); return Promise.resolve(0); }
    var n = 0;
    return images.reduce(function (p, f) {
      return p.then(function () {
        return AP2.photos.preparer(f).then(function (r) { return M.chantierPhoto(code, projet, id, r.donnees, ''); }).then(function () { n++; })
          .catch(function (e) { ui.toast('Photo non enregistrée : ' + e.message, 'nok'); });
      });
    }, Promise.resolve()).then(function () {
      if (n) {
        var doc = M.chantier(code, projet), local = doc && doc._local;
        ui.toast((n > 1 ? n + ' photos ajoutées ✓' : '1 photo ajoutée ✓') + (local ? ' (sur cet appareil, ' + M.quandEnvoi() + ')' : ''), local ? 'info' : 'ok');
      }
      if (apres) apres();
      return n;
    });
  };

  /**
   * Gestes photo d'un conteneur (cartes du Suivi) : prendre / choisir, agrandir, légender, supprimer,
   * glisser-déposer une image sur une carte. opts = { code, projet, ecr, apres (après ajout ou suppression), discret (après légende) }.
   */
  C.brancherPhotos = function (racine, opts) {
    var entrees = ui.el('<span hidden><input type="file" accept="image/*" capture="environment" data-entree="camera"><input type="file" accept="image/*" multiple data-entree="galerie"></span>');
    racine.appendChild(entrees);
    var cible = null;
    entrees.addEventListener('change', function (e) {
      var i = e.target; if (!cible || !i.files || !i.files.length) return;
      var id = cible; cible = null;
      C.ajouterPhotos(opts.code, opts.projet, id, i.files, opts.apres).then(function () { i.value = ''; });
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
      if (e.target.closest('[data-voir]')) { var img = f.querySelector('img'); if (img.getAttribute('src')) C.visionneuse(img.src, (f.querySelector('[data-legende]') || f.querySelector('figcaption') || {}).value || (f.querySelector('figcaption') || {}).textContent || ''); return; }
      if (e.target.closest('[data-retirer]')) {
        var idPh = f.dataset.photo, idEl = f.dataset.el;
        ui.modale({ titre: 'Supprimer cette photo ?', corps: '<p>La photo est retirée de l\'élément. Son fichier part à la corbeille de Drive (récupérable 30 jours), sauf s\'il est cité par un compte rendu émis ou s\'il appartient à un collègue : il reste alors dans Drive, et un message le précise.</p>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Supprimer', danger: true, fn: function () {
            // l'image de l'appareil est effacée par le magasin : sur place si la photo n'était pas encore envoyée
            // (son envoi est annulé), sinon une fois la suppression acceptée par le serveur
            return appliquer(opts.code, opts.projet, { operation: 'retirerPhoto', id: idEl, photo: idPh }, 'Photo supprimée').then(function (r) { if (opts.apres) opts.apres(); return r; });
          } }] });
      }
    });
    racine.addEventListener('change', function (e) {
      var c = e.target.closest('[data-legende]'); if (!c) return;
      var f = c.closest('.vignette');
      appliquer(opts.code, opts.projet, { operation: 'legenderPhoto', id: f.dataset.el, photo: f.dataset.photo, legende: c.value })
        .then(function () { if (opts.discret) opts.discret(); }, function (err) { ui.toast(err.message, 'nok'); });
    });
    // Glisser-déposer une image sur une carte (ordinateur).
    var carte = function (e) { return opts.ecr && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0 ? e.target.closest('[data-carte-el]') : null; };
    racine.addEventListener('dragover', function (e) { var c = carte(e); if (!c) return; e.preventDefault(); c.classList.add('depot'); });
    racine.addEventListener('dragleave', function (e) { var c = e.target.closest('[data-carte-el]'); if (c && !c.contains(e.relatedTarget)) c.classList.remove('depot'); });
    racine.addEventListener('drop', function (e) {
      var c = carte(e); if (!c) return;
      e.preventDefault(); c.classList.remove('depot');
      C.ajouterPhotos(opts.code, opts.projet, c.dataset.carteEl, e.dataTransfer.files, opts.apres);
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
  C.accepterPhotos = function (racine, zone, code, projet, id, apres) {
    racine.addEventListener('paste', function (ev) {
      var cb = ev.clipboardData, cible = ev.target;
      if (cible && /^(INPUT|TEXTAREA)$/.test(cible.tagName) && cb && types(cb).indexOf('text/plain') >= 0) return;
      var im = C.imagesDe(cb); if (!im.length) return;
      ev.preventDefault(); C.ajouterPhotos(code, projet, id, im, apres);
    });
    zone.addEventListener('dragover', function (ev) { if (!deposeFichiers(ev)) return; ev.preventDefault(); ev.stopPropagation(); zone.classList.add('depot'); });
    zone.addEventListener('dragleave', function (ev) { if (!zone.contains(ev.relatedTarget)) zone.classList.remove('depot'); });
    zone.addEventListener('drop', function (ev) {
      if (!deposeFichiers(ev)) return;
      ev.preventDefault(); ev.stopPropagation(); zone.classList.remove('depot');
      var im = C.imagesDe(ev.dataTransfer); if (im.length) C.ajouterPhotos(code, projet, id, im, apres); else ui.toast('Ce fichier n\'est pas une image : rien n\'a été ajouté.', 'nok');
    });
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

  /* ---------- Compte rendu : document imprimable (aperçu, impression, PDF déposé) ---------- */
  var jour = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
  var jourHeure = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : jour(iso) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  var jj = function (j) { return j ? j.slice(8, 10) + '/' + j.slice(5, 7) : ''; };
  var LIB = CHANTIER_.LIBELLES;

  /**
   * Corps HTML du CR. c = CHANTIER_.contenuCR(...) ou l'instantané d'un CR émis ;
   * m = { affaire, nomAffaire, projet, client, site, controle (bool), emis (bool), images ({ id: dataURL }), taille }.
   */
  C.prochaine = function (c) { return c.prochaine || (c.prochaineRdv ? c.prochaineRdv.titre + ' — ' + (c.prochaineRdv.journee ? jour(c.prochaineRdv.debut) : jourHeure(c.prochaineRdv.debut)) : ''); };
  C.corpsCR = function (c, m) {
    var marques = function (r) {
      return (r.nouveau ? ' <span class="cr-m cr-nouveau">● nouveau</span>' : '') + (r.etait ? ' <span class="cr-m">● était le ' + esc(jj(r.etait)) + '</span>' : '') +
        (r.cloturee && c.precedent ? ' <span class="cr-m cr-clos">● clôturée depuis le CR n°' + c.precedent.numero + '</span>' : '');
    };
    var quand = function (r) { return r.echeance ? esc(jj(r.echeance)) + (r.reports ? ' <span class="cr-gris">(reportée ' + r.reports + '×' + (r.echeanceInitiale ? ' depuis le ' + esc(jj(r.echeanceInitiale)) : '') + ')</span>' : '') : '—'; };
    var statut = function (r) { return r.etat === 'retard' ? '<b class="cr-retard">EN RETARD</b>' : r.statut === 'en-cours' ? '<b class="cr-encours">EN COURS</b>' : esc(LIB[r.statut] || r.statut); };
    var notes = function (r) { return C.notesCR(r.notes); };
    var figures = function (r) { return C.figuresCR(r, m); };
    var ligne = function (r, cellules, n) {
      var f = figures(r);
      return '<tr class="' + (r.nouveau ? 'cr-ligne-nouvelle' : '') + (f ? ' cr-has-imgs' : '') + '">' + cellules + '</tr>' + (f ? '<tr class="cr-tr-imgs"><td colspan="' + n + '">' + f + '</td></tr>' : '');
    };
    return '<article class="cr-doc">' + (m.controle ? '<div class="cr-controle">DOCUMENT DE CONTRÔLE — NON ÉMIS</div>' : '') +
      '<header class="cr-tete"><div><div class="cr-affaire">' + esc(m.affaire + ' · ' + m.nomAffaire) + '</div><h1>Compte rendu n°' + c.numero + (c.libelle ? ' — ' + esc(c.libelle) : '') + '</h1>' +
      '<div class="cr-projet">' + esc(m.projet) + (m.site ? ' · ' + esc(m.site) : '') + (m.client ? ' · client : ' + esc(m.client) : '') + '</div></div>' +
      '<div class="cr-meta">Édité le ' + esc(jourHeure(c.edite)) + '<br>État du projet à cette heure' + (c.precedent ? '<br>CR précédent : n°' + c.precedent.numero + ' du ' + esc(jour(c.precedent.le)) : '<br>Premier compte rendu') + '</div></header>' +
      (c.numeroDejaEmis ? '<p class="cr-alerte">Attention : le n°' + c.numero + ' a déjà été émis pour ce projet (numéro repris volontairement).</p>' : '') +
      (c.precedent && C.aDuNouveau(c, m.images) ? '<p class="cr-legende"><span class="cr-nouveau">●</span> En rouge foncé : nouveau depuis le CR n°' + c.precedent.numero + ' — y compris les actions clôturées et les échéances déplacées depuis ce CR.</p>' : '') +
      '<section><h2>Présents</h2><p>' + (esc(c.presents) || '—') + '</p>' + (C.prochaine(c) ? '<p><b>Prochaine réunion :</b> ' + esc(C.prochaine(c)) + '</p>' : '') + '</section>' +
      (c.forcages.length ? '<section><h2>Forçages actifs</h2><table><thead><tr><th>Adresse</th><th>Automate / zone</th><th>Motif et risque</th><th>Posé le</th></tr></thead><tbody>' +
        c.forcages.map(function (f) { return '<tr><td><b>' + esc(f.adresse) + '</b></td><td>' + esc([f.automate, f.zone].filter(Boolean).join(' · ')) + '</td><td>' + esc(f.motif) + '</td><td>' + esc(jour(f.pose)) + '</td></tr>'; }).join('') + '</tbody></table></section>' : '') +
      '<section><h2>Actions requises (' + c.requises.length + ')</h2>' + (c.requises.length ? '<table><thead><tr><th>Qui</th><th>Quoi</th><th>Quand</th><th>Statut</th></tr></thead><tbody>' +
        c.requises.map(function (r) { return ligne(r, '<td>' + (esc(r.responsable) || '—') + '</td><td>' + esc(r.texte) + marques(r) + notes(r) + '</td><td>' + quand(r) + '</td><td>' + statut(r) + '</td>', 4); }).join('') + '</tbody></table>' : '<p>Aucune action ouverte.</p>') + '</section>' +
      (c.terminees.length ? '<section><h2>Actions terminées (' + c.terminees.length + ')</h2><table><thead><tr><th>Qui</th><th>Quoi</th><th>Terminée le</th></tr></thead><tbody>' +
        c.terminees.map(function (r) { return ligne(r, '<td>' + (esc(r.responsable) || '—') + '</td><td>' + esc(r.texte) + marques(r) + notes(r) + '</td><td>' + esc(jour(r.termine)) + (r.echeance ? ' <span class="cr-gris">éch. ' + esc(jj(r.echeance)) + '</span>' : '') + '</td>', 3); }).join('') + '</tbody></table></section>' : '') +
      (c.journal.length ? '<section><h2>Journal de bord — décisions et notes</h2>' + c.journal.map(function (j) { return '<div class="cr-info-item">' + (j.nouveau ? '<span class="cr-m cr-nouveau">●</span> ' : '') + '<b>' + esc(jour(j.le)) + '</b> — <span' + (j.nouveau ? ' class="cr-nouveau"' : '') + '>' + esc(j.texte) + '</span> <span class="cr-gris">(' + esc(String(j.par || '').split('@')[0]) + ')</span>' + notes(j) + figures(j) + '</div>'; }).join('') + '</section>' : '') +
      (c.rdv.length ? '<section><h2>Réunions et rendez-vous</h2><ul>' + c.rdv.map(function (r) { return '<li><b>' + esc(r.journee ? jour(r.debut) : jourHeure(r.debut)) + '</b> — ' + esc(r.titre) + (r.lieu ? ' · ' + esc(r.lieu) : '') + (r.avenir ? ' <span class="cr-gris">(à venir)</span>' : '') + '</li>'; }).join('') + '</ul></section>' : '') +
      '<footer class="cr-pied">' + esc(m.affaire + ' · ' + m.projet) + ' — Compte rendu n°' + c.numero + (m.emis ? '' : m.controle ? ' — contrôle, non émis' : ' — aperçu') + '</footer></article>';
  };

  var jourMois = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }); };
  C.jourMois = jourMois;
  /**
   * Notes d'un élément dans le CR, dans l'ordre du fil (« ↳ texte 05 oct. », réponses décalées) ; nouvelle = rouge foncé,
   * précédée de « ● » dans le CR par projet (sansPoint : CR par responsable, comme en v19).
   */
  C.notesCR = function (liste, sansPoint) {
    if (!liste || !liste.length) return '';
    return '<div class="cr-notes">' + liste.map(function (n) {
      return '<div class="cr-note' + (n.nouveau ? ' is-new' : '') + (n.reponseA ? ' cr-reply' : '') + '">↳ ' + (n.nouveau && !sansPoint ? '● ' : '') + esc(String(n.texte).replace(/^(\s*↳\s*)+/, '')) +
        '<span class="cr-note-date">' + esc(jourMois(n.le)) + '</span></div>';
    }).join('') + '</div>';
  };
  /** Vrai si le CR marque quelque chose en rouge (élément, note, photo, clôture ou report depuis le CR précédent). */
  C.aDuNouveau = function (c, images) {
    // une photo nouvelle ne compte que si son image est imprimée (sinon la légende annoncerait un rouge absent)
    var n = function (l) { return l.nouveau || l.cloturee || l.etait || (l.notes || []).some(function (x) { return x.nouveau; }) ||
      (l.photos || []).some(function (p) { return p.nouveau && images && images[p.id]; }); };
    return [].concat(c.requises || [], c.terminees || [], c.journal || []).some(n);
  };

  /* ---------- CR par responsable : tous projets confondus, non numéroté (v19 AT-F68) ---------- */
  var jourLong = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  /** Toutes les photos d'un CR par responsable : [{ id, code, projet }]. */
  C.photosDuCRResp = function (c) {
    return C.photosDuCR({ requises: [].concat.apply([], c.projets.map(function (p) { return p.requises; })), terminees: [].concat.apply([], c.projets.map(function (p) { return p.terminees; })), journal: [] });
  };
  C.corpsCRResponsable = function (c, m) {
    var STATUTS = { retard: 'EN RETARD', encours: 'EN COURS', debloquer: 'À VALIDER' };
    var statut = function (l) { var t = STATUTS[l.etat] || (l.statut === 'planifie' ? 'PLANIFIÉ' : 'À FAIRE'); return l.etat === 'retard' ? '<b class="cr-retard">' + t + '</b>' : l.etat === 'encours' ? '<b class="cr-encours">' + t + '</b>' : t; };
    var quand = function (l) { return l.echeance ? esc(jour(l.echeance + 'T12:00:00')) + (l.reports ? ' <span class="cr-gris">reportée ' + l.reports + '×' + (l.echeanceInitiale ? ' depuis le ' + esc(jour(l.echeanceInitiale + 'T12:00:00')) : '') + '</span>' : '') : '—'; };
    var ligne = function (l, cellules, n) {
      var f = C.figuresCR(l, m);
      return '<tr class="' + (l.nouveau ? 'cr-ligne-nouvelle' : '') + (f ? ' cr-has-imgs' : '') + '">' + cellules + '</tr>' + (f ? '<tr class="cr-tr-imgs"><td colspan="' + n + '">' + f + '</td></tr>' : '');
    };
    var quoi = function (l) { return (l.nouveau ? '<span class="cr-nouveau">● ' + esc(l.texte) + '</span>' : esc(l.texte)) + C.notesCR(l.notes, true); };
    var noms = c.projets.map(function (p) { return p.nom; });
    return '<article class="cr-doc">' +
      '<header class="cr-tete"><div><h1>Compte rendu — ' + esc(c.responsable) + '</h1><div class="cr-projet">' + esc(jourLong(c.edite)) + '</div>' +
      (c.projets.length ? '<div class="cr-projet">Tous projets confondus — ' + c.projets.length + ' projet' + (c.projets.length > 1 ? 's' : '') + ' : ' + esc(noms.join(' · ')) + '</div>' : '') + '</div>' +
      '<div class="cr-meta">Édité le ' + esc(jourHeure(c.edite)) + '<br>état à cette heure</div></header>' +
      (c.rouge ? '<p class="cr-legende"><span class="cr-nouveau">●</span> En rouge foncé : ' + (c.premier ? 'nouveau (premier compte rendu de ' + esc(c.responsable) + ').' : 'nouveau depuis le dernier compte rendu de ' + esc(c.responsable) + '.') + '</p>' : '') +
      (c.projets.length ? '' : '<p>Aucune action attribuée à ' + esc(c.responsable) + '.</p>') +
      c.projets.map(function (p) {
        return '<section><h2>Projet ' + esc(p.nom) + '</h2><p class="cr-ref">' + (p.reference ? 'Référence : dernier CR du projet, n°' + p.reference.numero + ' du ' + esc(jour(p.reference.le)) + '.' : 'Référence : aucun CR du projet émis.') + '</p>' +
          (p.requises.length ? '<table><thead><tr><th>Quoi</th><th style="width:16%">Quand</th><th style="width:16%">Statut</th></tr></thead><tbody>' +
            p.requises.map(function (l) { return ligne(l, '<td>' + quoi(l) + '</td><td>' + quand(l) + '</td><td>' + statut(l) + '</td>', 3); }).join('') + '</tbody></table>' : '') +
          (p.terminees.length ? '<table class="cr-terminees"><thead><tr><th>Quoi (terminé)</th><th style="width:16%">Terminée le</th></tr></thead><tbody>' +
            p.terminees.map(function (l) { return ligne(l, '<td>' + esc(l.texte) + C.notesCR(l.notes, true) + '</td><td>' + (l.termine ? esc(jour(l.termine)) : l.echeance ? '<span class="cr-gris">éch. ' + esc(jour(l.echeance + 'T12:00:00')) + '</span>' : '—') + '</td>', 2); }).join('') + '</tbody></table>' : '') +
          (p.journal.length ? '<h3>Journal de bord du projet (30 derniers jours)</h3><ul>' + p.journal.map(function (j) { return '<li>' + esc(j.texte) + (j.responsable ? ' — @' + esc(j.responsable) : '') + ' <span class="cr-gris">' + esc(jourMois(j.le)) + '</span></li>'; }).join('') + '</ul>' : '') +
          '</section>';
      }).join('') +
      '<footer class="cr-pied">Compte rendu — ' + esc(c.responsable) + ' — ' + esc(jourLong(c.edite)) + '</footer></article>';
  };
  C.documentCRResponsable = function (c, m) {
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>CR ' + esc(c.responsable) + ' - ' + esc(jourLong(c.edite)) + '</title><style>' + STYLE_CR + 'body{margin:0;padding:12px}</style></head><body>' + C.corpsCRResponsable(c, m) + '</body></html>';
  };

  var DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  /** Photos d'un élément dans le CR (seulement celles chargées ; m.images = { id: dataURL }). En « Grand », l'action est rappelée au-dessus. */
  C.figuresCR = function (r, m) {
    var imgs = (r.photos || []).filter(function (p) { return m.images && DATA_IMAGE.test(m.images[p.id] || ''); });
    if (!imgs.length) return '';
    return '<div class="cr-imgs t-' + esc(m.taille || 'normal') + '">' + imgs.map(function (p) {
      // Photo ajoutée depuis le CR précédent : légende en rouge foncé, précédée de « ● nouvelle ».
      var leg = p.nouveau ? '<span class="cr-nouveau">● nouvelle' + (p.legende ? ' — ' + esc(p.legende) : '') + '</span>' : esc(p.legende || '');
      return '<figure><div class="cr-img-ctx">' + esc(r.texte) + '</div><img alt="" src="' + m.images[p.id] + '">' + (leg ? '<figcaption>' + leg + '</figcaption>' : '') + '</figure>';
    }).join('') + '</div>';
  };

  var STYLE_CR = '.cr-doc{font:12px/1.45 Arial,Helvetica,sans-serif;color:#111;max-width:780px;margin:0 auto}' +
    '.cr-doc h1{font-size:19px;margin:2px 0}.cr-doc h2{font-size:13px;margin:16px 0 6px;padding-bottom:3px;border-bottom:1.5px solid #111;text-transform:uppercase;letter-spacing:.03em}' +
    '.cr-tete{display:flex;justify-content:space-between;gap:16px;border-bottom:3px solid #111;padding-bottom:8px}.cr-affaire{font-weight:700}.cr-projet{color:#444}.cr-meta{text-align:right;color:#444;font-size:11px}' +
    '.cr-doc table{width:100%;border-collapse:collapse}.cr-doc th{text-align:left;font-size:11px;font-weight:700;color:#111;background:#eee;padding:4px 6px;border:1px solid #bbb;height:auto}.cr-doc td{padding:4px 6px;border:1px solid #bbb;vertical-align:top;height:auto;color:#111}.cr-doc tr:hover td{background:none}' +
    '.cr-m{font-size:11px;font-weight:700;white-space:nowrap}.cr-nouveau{color:#8b0000}.cr-clos{color:#14632e}.cr-gris{color:#666;font-size:11px}.cr-retard{color:#b00020}.cr-encours{color:#8a5a00}' +
    '.cr-ligne-nouvelle td{background:#fff1f1}.cr-controle{border:3px solid #b00020;color:#b00020;font-weight:700;text-align:center;padding:6px;margin-bottom:10px;letter-spacing:.08em}' +
    '.cr-alerte{color:#b00020;font-weight:700}.cr-pied{margin-top:20px;border-top:1px solid #999;padding-top:4px;color:#666;font-size:10px}.cr-doc ul{margin:0;padding-left:18px}' +
    '.cr-notes{padding:3px 0 3px 10px;border-left:2px solid #ddd;margin-top:4px}.cr-note{font-size:11px;color:#555;padding:1px 0}.cr-note.is-new{color:#8b0000;font-weight:600}.cr-note-date{color:#999;font-size:10px;margin-left:6px;font-weight:400}.cr-reply{margin-left:14px}' +
    '.cr-info-item{padding:5px 0;border-bottom:1px solid #eee}.cr-legende{font-size:11px;color:#555;margin:6px 0}.cr-ref{font-size:11.5px;color:#555;margin:-2px 0 8px}.cr-doc h3{font-size:12px;margin:10px 0 4px}.cr-terminees td{color:#14632e}.cr-doc table+table{margin-top:8px}' +
    '.cr-imgs{display:flex;flex-wrap:wrap;gap:14px 16px;margin-top:8px;align-items:flex-start;--iw:320px;--ih:340px}.cr-imgs.t-compact{--iw:205px;--ih:210px}.cr-imgs.t-grand{--iw:660px;--ih:880px;justify-content:center}' +
    '.cr-img-ctx{display:none}.t-grand .cr-img-ctx{display:block;font-size:10.5px;font-weight:600;color:#777;text-transform:uppercase;letter-spacing:.4px;padding-bottom:4px}' +
    '.cr-imgs figure{margin:0;max-width:min(var(--iw),100%);page-break-inside:avoid;break-inside:avoid}.cr-imgs img{display:block;max-width:min(var(--iw),100%);max-height:var(--ih);width:auto;height:auto;border:1px solid #d8d8d6;border-radius:4px;background:#fff}' +
    '.cr-imgs figcaption{font-size:10.5px;color:#555;font-style:italic;padding-top:4px;line-height:1.35}.cr-doc tr.cr-has-imgs>td{border-bottom:none;padding-bottom:2px}.cr-doc .cr-tr-imgs>td{padding:0 6px 12px}' +
    '@media print{.cr-doc thead{display:table-header-group}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
    '@page{size:A4;margin:14mm 12mm 16mm}';
  C.STYLE_CR = STYLE_CR;

  /** Document HTML complet (impression et PDF). */
  C.documentCR = function (c, m) {
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>CR n°' + c.numero + ' — ' + esc(m.affaire) + '</title><style>' + STYLE_CR + 'body{margin:0;padding:12px}</style></head><body>' + C.corpsCR(c, m) + '</body></html>';
  };

  /**
   * Imprime un document HTML (cadre caché) → Promise, résolue une fois le dialogue d'impression rendu, rejetée si le
   * navigateur refuse. Le navigateur ne dit pas si l'utilisateur a imprimé ou annulé : à l'appelant de le demander.
   */
  C.imprimerPuis = function (html) {
    return new Promise(function (ok, ko) {
      var f;
      try {
        f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
        document.body.appendChild(f);
        f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
      } catch (e) { if (f) f.remove(); ko(new Error('Impression indisponible ici.')); return; }
      setTimeout(function () {
        try { f.contentWindow.focus(); f.contentWindow.print(); ok(); } catch (e) { ko(new Error('Impression refusée par le navigateur.')); }
        setTimeout(function () { f.remove(); }, 4000);
      }, 150);
    });
  };
  /** Imprime un CR par projet (émis ou contrôle) ; en cas de refus, renvoie au PDF déposé sur Drive. */
  C.imprimer = function (html) {
    C.imprimerPuis(html).catch(function (e) { ui.toast(e.message + ' Pour un CR émis, utilisez le PDF déposé sur Drive.', 'nok'); });
    return true;
  };
})();
