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

  /**
   * Ligne d'action pour ui.groupe. it = { code, projet, nomProjet, action }.
   * opts.contexte : afficher l'affaire et le projet (Cockpit) ; opts.ouvrir : bouton vers le Suivi chantier.
   */
  C.ligne = function (it, opts) {
    opts = opts || {};
    var a = it.action, e = CHANTIER_.etat(a, M.aujourdhui());
    var detail = [opts.contexte ? it.nomProjet : '', a.responsable ? '@' + a.responsable : 'sans responsable', C.echeance(a), (a.notes || []).length ? a.notes.length + ' commentaire' + (a.notes.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
    var termine = a.statut === 'termine';
    var gestes = '<span class="rang gestes" data-code="' + esc(it.code) + '" data-projet="' + esc(it.projet) + '" data-id="' + esc(a.id) + '">' +
      (opts.statut ? '<button class="etat e-' + ETATS[e][0] + '" type="button" data-geste="statut" title="Changer le statut">' + esc(termine ? 'Terminé' : CHANTIER_.LIBELLES[a.statut]) + '</button>' : '') +
      (termine ? bouton('rouvrir', 'reporter', 'Rouvrir') : bouton('fait', 'fait', 'Fait') + bouton('reporter', 'reporter', 'Reporter')) +
      (opts.complet ? bouton('modifier', 'note', 'Modifier') + bouton('commenter', 'commentaire', 'Commenter') + bouton('supprimer', 'corbeille', 'Supprimer') : '') +
      (opts.ouvrir ? '<a class="btn petit discret" aria-label="Ouvrir le Suivi chantier" title="Ouvrir le Suivi chantier" href="#chantier/' + esc(it.code) + '/' + esc(it.projet) + '/suivi">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a>' : '') +
      '</span>';
    return { code: opts.contexte ? it.code : '', libelle: a.texte, detail: detail + (a._local ? ' · en attente de synchronisation' : ''), valeur: gestes };
  };

  function appliquer(code, projet, x, succes) {
    return M.chantierAppliquer(code, projet, x).then(function (doc) {
      if (succes) ui.toast(doc._local ? succes + ' (sur cet appareil, envoi au retour du réseau)' : succes, doc._local ? 'info' : 'ok');
      return doc;
    }, function (e) {
      if (e.code === 'CONFLIT') { ui.toast(e.message, 'nok'); return M.rafraichir().catch(function () {}); }
      throw e;
    });
  }
  C.appliquer = appliquer;

  function trouver(code, projet, id) {
    var d = M.chantier(code, projet);
    return d && d.actions.filter(function (a) { return a.id === id; })[0];
  }

  var CYCLE = { 'a-faire': 'planifie', planifie: 'en-cours', 'en-cours': 'a-valider', 'a-valider': 'a-faire' };

  /** Branche les gestes sur un conteneur ; apres() est appelé après chaque écriture réussie. */
  C.brancher = function (racine, apres) {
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
      else if (geste === 'modifier') ui.modale({ titre: 'Modifier l\'action', corps: '<div class="formulaire">' + ui.champ('texte', 'Action', act.texte, { requis: true, long: true, max: 2000 }) +
        '<div class="deux-col">' + ui.champ('responsable', 'Responsable', act.responsable, { max: 40, indice: 'ex. Thomas' }) + ui.champ('echeance', 'Échéance', act.echeance || '', { type: 'date' }) + '</div>' +
        ui.champ('statut', 'Statut', act.statut === 'termine' ? 'a-faire' : act.statut, { choix: ['a-faire', 'planifie', 'en-cours', 'a-valider'].map(function (s) { return [s, CHANTIER_.LIBELLES[s]]; }) }) + '</div>',
        actions: [{ libelle: 'Annuler' }, { libelle: 'Enregistrer', prim: true, fn: function (m) {
          var v = ui.valeurs(m.racine), champs = {};
          ['texte', 'responsable', 'echeance'].forEach(function (k) { if (String(v[k] || '') !== String(act[k] || '')) champs[k] = v[k] || null; });
          if (act.statut !== 'termine' && v.statut !== act.statut) champs.statut = v.statut;
          if (!Object.keys(champs).length) { ui.toast('Aucune modification', 'info'); return true; }
          return appliquer(code, projet, { operation: 'modifierAction', id: id, champs: champs }, 'Action enregistrée').then(function (r) { if (apres) apres(); return r; });
        } }] });
      else if (geste === 'commenter') ui.modale({ titre: 'Commentaires', corps: '<p><b>' + esc(act.texte) + '</b></p>' +
        ((act.notes || []).length ? '<div style="display:grid;gap:8px;margin:10px 0">' + act.notes.map(function (n) { return '<div class="ligne"><span>' + esc(n.texte) + '</span><span class="attenue">' + esc(n.par) + ' · ' + esc(ui.date(n.le)) + '</span></div>'; }).join('') + '</div>' : '<p class="attenue">Aucun commentaire.</p>') +
        '<div class="formulaire">' + ui.champ('texte', 'Nouveau commentaire', '', { long: true, max: 2000 }) + '</div>',
        actions: [{ libelle: 'Fermer' }, { libelle: 'Ajouter', prim: true, fn: function (m) {
          var t = m.racine.querySelector('#ch-texte').value;
          if (!t.trim()) throw new Error('Écrivez le commentaire.');
          return appliquer(code, projet, { operation: 'commenterAction', id: id, texte: t }, 'Commentaire ajouté').then(function (r) { if (apres) apres(); return r; });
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
      appliquer(p.code, p.projet, { operation: 'ajouterAction', type: r.type, texte: r.texte, responsable: r.responsable, echeance: r.echeance }, r.type === 'info' ? 'Info ajoutée' : 'Action ajoutée')
        .then(function () { champ.value = ''; champ.dispatchEvent(new Event('input')); if (apres) apres(); }, function (err) { ui.toast(err.message, 'nok'); });
    });
    return el;
  };

  /** Fenêtre « Poser un forçage ». */
  C.poserForcage = function (code, projet, apres) {
    ui.modale({ titre: 'Poser un forçage', corps: '<div class="formulaire"><div class="deux-col">' + ui.champ('adresse', 'Adresse', '', { requis: true, max: 200, indice: 'ex. %I0.4' }) + ui.champ('automate', 'Automate / CPU', '', { max: 200, indice: 'ex. API-02' }) + '</div>' +
      '<div class="deux-col">' + ui.champ('zone', 'Zone / équipement', '', { max: 200 }) + ui.champ('type', 'Type', 'forcage', { choix: CHANTIER_.TYPES_FORCAGE.map(function (t) { return [t, t.charAt(0).toUpperCase() + t.slice(1)]; }) }) + '</div>' +
      '<div class="deux-col">' + ui.champ('valeur', 'Valeur forcée', '', { max: 200 }) + ui.champ('posePar', 'Posé par', '', { max: 40 }) + '</div>' +
      ui.champ('motif', 'Motif et risque', '', { requis: true, long: true, max: 2000 }) + '</div>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Poser le forçage', prim: true, danger: false, fn: function (m) {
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

  /* ---------- Compte rendu : document imprimable (aperçu, impression, PDF déposé) ---------- */
  var jour = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
  var jourHeure = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : jour(iso) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  var jj = function (j) { return j ? j.slice(8, 10) + '/' + j.slice(5, 7) : ''; };
  var LIB = CHANTIER_.LIBELLES;

  /**
   * Corps HTML du CR. c = CHANTIER_.contenuCR(...) ou l'instantané d'un CR émis ;
   * m = { affaire, nomAffaire, projet, client, site, controle (bool), emis (bool) }.
   */
  C.prochaine = function (c) { return c.prochaine || (c.prochaineRdv ? c.prochaineRdv.titre + ' — ' + (c.prochaineRdv.journee ? jour(c.prochaineRdv.debut) : jourHeure(c.prochaineRdv.debut)) : ''); };
  C.corpsCR = function (c, m) {
    var marques = function (r) {
      return (r.nouveau ? ' <span class="cr-m cr-nouveau">● nouveau</span>' : '') + (r.etait ? ' <span class="cr-m">● était le ' + esc(jj(r.etait)) + '</span>' : '') +
        (r.cloturee && c.precedent ? ' <span class="cr-m cr-clos">● clôturée depuis le CR n°' + c.precedent.numero + '</span>' : '');
    };
    var quand = function (r) { return r.echeance ? esc(jj(r.echeance)) + (r.reports ? ' <span class="cr-gris">(reportée ' + r.reports + '×' + (r.echeanceInitiale ? ' depuis le ' + esc(jj(r.echeanceInitiale)) : '') + ')</span>' : '') : '—'; };
    var statut = function (r) { return r.etat === 'retard' ? '<b class="cr-retard">EN RETARD</b>' : r.statut === 'en-cours' ? '<b class="cr-encours">EN COURS</b>' : esc(LIB[r.statut] || r.statut); };
    return '<article class="cr-doc">' + (m.controle ? '<div class="cr-controle">DOCUMENT DE CONTRÔLE — NON ÉMIS</div>' : '') +
      '<header class="cr-tete"><div><div class="cr-affaire">' + esc(m.affaire + ' · ' + m.nomAffaire) + '</div><h1>Compte rendu n°' + c.numero + (c.libelle ? ' — ' + esc(c.libelle) : '') + '</h1>' +
      '<div class="cr-projet">' + esc(m.projet) + (m.site ? ' · ' + esc(m.site) : '') + (m.client ? ' · client : ' + esc(m.client) : '') + '</div></div>' +
      '<div class="cr-meta">Édité le ' + esc(jourHeure(c.edite)) + '<br>État du projet à cette heure' + (c.precedent ? '<br>CR précédent : n°' + c.precedent.numero + ' du ' + esc(jour(c.precedent.le)) : '<br>Premier compte rendu') + '</div></header>' +
      (c.numeroDejaEmis ? '<p class="cr-alerte">Attention : le n°' + c.numero + ' a déjà été émis pour ce projet (numéro repris volontairement).</p>' : '') +
      '<section><h2>Présents</h2><p>' + (esc(c.presents) || '—') + '</p>' + (C.prochaine(c) ? '<p><b>Prochaine réunion :</b> ' + esc(C.prochaine(c)) + '</p>' : '') + '</section>' +
      (c.forcages.length ? '<section><h2>Forçages actifs</h2><table><thead><tr><th>Adresse</th><th>Automate / zone</th><th>Motif et risque</th><th>Posé le</th></tr></thead><tbody>' +
        c.forcages.map(function (f) { return '<tr><td><b>' + esc(f.adresse) + '</b></td><td>' + esc([f.automate, f.zone].filter(Boolean).join(' · ')) + '</td><td>' + esc(f.motif) + '</td><td>' + esc(jour(f.pose)) + '</td></tr>'; }).join('') + '</tbody></table></section>' : '') +
      '<section><h2>Actions requises (' + c.requises.length + ')</h2>' + (c.requises.length ? '<table><thead><tr><th>Qui</th><th>Quoi</th><th>Quand</th><th>Statut</th></tr></thead><tbody>' +
        c.requises.map(function (r) { return '<tr' + (r.nouveau ? ' class="cr-ligne-nouvelle"' : '') + '><td>' + (esc(r.responsable) || '—') + '</td><td>' + esc(r.texte) + marques(r) + '</td><td>' + quand(r) + '</td><td>' + statut(r) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p>Aucune action ouverte.</p>') + '</section>' +
      (c.terminees.length ? '<section><h2>Actions terminées (' + c.terminees.length + ')</h2><table><thead><tr><th>Qui</th><th>Quoi</th><th>Terminée le</th></tr></thead><tbody>' +
        c.terminees.map(function (r) { return '<tr><td>' + (esc(r.responsable) || '—') + '</td><td>' + esc(r.texte) + marques(r) + '</td><td>' + esc(jour(r.termine)) + (r.echeance ? ' <span class="cr-gris">éch. ' + esc(jj(r.echeance)) + '</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table></section>' : '') +
      (c.journal.length ? '<section><h2>Journal de bord</h2><ul>' + c.journal.map(function (j) { return '<li>' + (j.nouveau ? '<span class="cr-m cr-nouveau">●</span> ' : '') + '<b>' + esc(jour(j.le)) + '</b> — ' + esc(j.texte) + ' <span class="cr-gris">(' + esc(j.par) + ')</span></li>'; }).join('') + '</ul></section>' : '') +
      (c.rdv.length ? '<section><h2>Réunions et rendez-vous</h2><ul>' + c.rdv.map(function (r) { return '<li><b>' + esc(r.journee ? jour(r.debut) : jourHeure(r.debut)) + '</b> — ' + esc(r.titre) + (r.lieu ? ' · ' + esc(r.lieu) : '') + (r.avenir ? ' <span class="cr-gris">(à venir)</span>' : '') + '</li>'; }).join('') + '</ul></section>' : '') +
      '<footer class="cr-pied">' + esc(m.affaire + ' · ' + m.projet) + ' — Compte rendu n°' + c.numero + (m.emis ? '' : m.controle ? ' — contrôle, non émis' : ' — aperçu') + '</footer></article>';
  };

  var STYLE_CR = '.cr-doc{font:12px/1.45 Arial,Helvetica,sans-serif;color:#111;max-width:780px;margin:0 auto}' +
    '.cr-doc h1{font-size:19px;margin:2px 0}.cr-doc h2{font-size:13px;margin:16px 0 6px;padding-bottom:3px;border-bottom:1.5px solid #111;text-transform:uppercase;letter-spacing:.03em}' +
    '.cr-tete{display:flex;justify-content:space-between;gap:16px;border-bottom:3px solid #111;padding-bottom:8px}.cr-affaire{font-weight:700}.cr-projet{color:#444}.cr-meta{text-align:right;color:#444;font-size:11px}' +
    '.cr-doc table{width:100%;border-collapse:collapse}.cr-doc th{text-align:left;font-size:11px;font-weight:700;color:#111;background:#eee;padding:4px 6px;border:1px solid #bbb;height:auto}.cr-doc td{padding:4px 6px;border:1px solid #bbb;vertical-align:top;height:auto;color:#111}.cr-doc tr:hover td{background:none}' +
    '.cr-m{font-size:11px;font-weight:700;white-space:nowrap}.cr-nouveau{color:#8b0000}.cr-clos{color:#14632e}.cr-gris{color:#666;font-size:11px}.cr-retard{color:#b00020}.cr-encours{color:#8a5a00}' +
    '.cr-ligne-nouvelle td{background:#fff1f1}.cr-controle{border:3px solid #b00020;color:#b00020;font-weight:700;text-align:center;padding:6px;margin-bottom:10px;letter-spacing:.08em}' +
    '.cr-alerte{color:#b00020;font-weight:700}.cr-pied{margin-top:20px;border-top:1px solid #999;padding-top:4px;color:#666;font-size:10px}.cr-doc ul{margin:0;padding-left:18px}' +
    '@page{size:A4;margin:14mm}';
  C.STYLE_CR = STYLE_CR;

  /** Document HTML complet (impression et PDF). */
  C.documentCR = function (c, m) {
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>CR n°' + c.numero + ' — ' + esc(m.affaire) + '</title><style>' + STYLE_CR + 'body{margin:0;padding:12px}</style></head><body>' + C.corpsCR(c, m) + '</body></html>';
  };

  /** Imprime un document HTML (cadre caché). Renvoie false si le navigateur refuse. */
  C.imprimer = function (html) {
    try {
      var f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(f);
      f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
      setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { ui.toast('Impression refusée par le navigateur : utilisez le PDF déposé sur Drive.', 'nok'); } setTimeout(function () { f.remove(); }, 4000); }, 150);
      return true;
    } catch (e) { ui.toast('Impression indisponible ici : utilisez le PDF déposé sur Drive.', 'nok'); return false; }
  };
})();
