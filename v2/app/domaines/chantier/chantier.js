/* Suivi chantier, sur le déroulé de la v19 : Saisie → Suivi → CR n°N.
   - Comme en v19 : pas de page intermédiaire, le projet se choisit dans un menu déroulant de l'en-tête (regroupé par
     affaire, avec « ＋ Nouveau chantier… » pour créer affaire + projet en un formulaire). « Suivi chantier » ouvre le
     dernier chantier, directement sur la Saisie, curseur dans le champ.
   - Saisie (écran par défaut) : noter vite pendant la visite ou la réunion (« ajouté cette session »).
   - Suivi : le tableau de bord du projet (compteurs, forçages, notes, rendez-vous, actions actives, journal, archives).
     Ce qui est nouveau depuis le dernier CR est marqué en rouge.
   - CR : présents, prochaine réunion, aperçu ; « Contrôle » imprime sans émettre ; « Générer le CR n°N » fige l'état,
     efface le rouge, imprime et dépose le PDF sur Drive.
   Toutes les écritures passent par le magasin (hors ligne compris) et les règles partagées CHANTIER_. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI;
  var DERNIER = 'ap2:chantier:dernier', RECENTS = 'ap2:chantier:recents';
  var lireLocal = function (k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } };
  var ecrireLocal = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* facultatif */ } };
  var CYCLE = { 'a-faire': 'planifie', planifie: 'en-cours', 'en-cours': 'a-valider', 'a-valider': 'a-faire' };

  /** Tous les projets des affaires en cours, les récents d'abord. */
  function projets() {
    var recents = lireLocal(RECENTS, []), r = [];
    M.liste().filter(function (a) { return a.statut === 'en-cours'; }).forEach(function (a) {
      var doc = M.affaire(a.code);
      (doc ? doc.projets : []).forEach(function (p) {
        var cle = a.code + '/' + p.id;
        r.push({ cle: cle, code: a.code, projet: p.id, nom: p.nom, lot: p.lot, nomAffaire: a.nom, site: a.site, rang: recents.indexOf(cle) });
      });
    });
    return r.sort(function (x, y) {
      var rx = x.rang < 0 ? 999 : x.rang, ry = y.rang < 0 ? 999 : y.rang;
      return rx - ry || x.code.localeCompare(y.code) || x.nom.localeCompare(y.nom);
    });
  }
  function memoriser(code, projet) {
    var cle = code + '/' + projet, rec = lireLocal(RECENTS, []).filter(function (k) { return k !== cle; });
    rec.unshift(cle); ecrireLocal(RECENTS, rec.slice(0, 12)); ecrireLocal(DERNIER, cle);
  }

  /** Options du menu déroulant : un groupe par affaire en cours, puis « ＋ Nouveau chantier… ». */
  function optionsChantiers(actif, ctx) {
    var groupes = {}, ordre = [];
    projets().sort(function (x, y) { return x.code.localeCompare(y.code) || String(x.lot).localeCompare(String(y.lot)) || x.nom.localeCompare(y.nom); }).forEach(function (p) {
      if (!groupes[p.code]) { groupes[p.code] = { titre: p.code + ' · ' + p.nomAffaire, items: [] }; ordre.push(p.code); }
      groupes[p.code].items.push(p);
    });
    return ordre.map(function (c) {
      return '<optgroup label="' + esc(groupes[c].titre) + '">' + groupes[c].items.map(function (p) {
        return '<option value="' + esc(p.cle) + '"' + (p.cle === actif ? ' selected' : '') + '>' + esc(p.code + ' · ' + (p.lot ? p.lot + ' · ' : '') + p.nom) + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + (ctx.peut('ecriture') ? '<optgroup label="—"><option value="__nouveau">＋ Nouveau chantier…</option></optgroup>' : '');
  }

  /** « ＋ Nouveau chantier » : affaire existante ou nouvelle, puis le projet, en un seul formulaire (marche hors ligne). */
  function nouveauChantier(ctx, surChoix) {
    var aff = M.liste().filter(function (a) { return a.statut === 'en-cours'; });
    var m = ui.modale({ titre: 'Nouveau chantier', corps: '<div class="formulaire">' +
      ui.champ('affaire', 'Affaire', aff.length ? aff[0].code : '__nouvelle', { choix: aff.map(function (a) { return [a.code, a.code + ' · ' + a.nom]; }).concat([['__nouvelle', '＋ Nouvelle affaire…']]) }) +
      '<div class="deux-col nouvelle-affaire">' + ui.champ('code', 'Code de la nouvelle affaire', '', { max: 31, indice: 'ex. 25-120' }) + ui.champ('nomAffaire', 'Nom de l\'affaire', '', { max: 120, indice: 'ex. Station de pompage Nord' }) + '</div>' +
      '<div class="deux-col">' + ui.champ('nom', 'Nom du chantier (projet)', '', { requis: true, max: 120, indice: 'ex. Automatisme' }) + ui.champ('lot', 'Lot', '', { max: 40, indice: 'ex. Lot 1' }) + '</div></div>',
      actions: [{ libelle: 'Annuler' }, { libelle: 'Créer le chantier', prim: true, fn: function (mo) {
        var v = ui.valeurs(mo.racine), nouvelle = v.affaire === '__nouvelle';
        var code = nouvelle ? String(v.code || '').trim().toUpperCase() : v.affaire;
        var etape = nouvelle ? M.ecrire('creer', { code: code, nom: v.nomAffaire }) : Promise.resolve(M.affaire(code));
        return etape.then(function (a) {
          return M.ecrire('ajouterProjet', { code: code, rev: a.rev, nom: v.nom, lot: v.lot });
        }).then(function (a) {
          var p = a.projets[a.projets.length - 1];
          ui.toast(a._local ? 'Chantier créé sur cet appareil : envoi au retour du réseau' : 'Chantier créé', a._local ? 'info' : 'ok');
          surChoix(code, p.id);
        });
      } }] });
    var sel = m.racine.querySelector('#ch-affaire'), bloc = m.racine.querySelector('.nouvelle-affaire');
    var maj = function () { bloc.hidden = sel.value !== '__nouvelle'; };
    sel.addEventListener('change', maj); maj();
  }

  /* ---------- « Suivi chantier » du menu : le dernier chantier (ou le premier), sans page intermédiaire ---------- */
  function vueEntree(zone, params, ctx) {
    var d = lireLocal(DERNIER, ''), tous = projets();
    var cible = d && tous.some(function (p) { return p.cle === d; }) ? d : (tous[0] && tous[0].cle);
    if (cible) { ctx.aller('chantier/' + cible + '/saisie'); return; }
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
    if (!p) { ecrireLocal(DERNIER, ''); ctx.fil([['Suivi chantier', 'chantiers']]); zone.innerHTML = ui.vide('Chantier introuvable sur cet appareil.', '<a class="btn" href="#chantiers">Choisir un chantier</a>'); return; }
    memoriser(code, projet);
    var nomProjet = (p.lot ? p.lot + ' · ' : '') + p.nom;
    ctx.fil([['Suivi chantier', 'chantiers'], [code + ' · ' + nomProjet]]);
    ctx.contexte({ titre: 'Chantier en cours', libelle: code + ' · ' + nomProjet, hash: 'chantier/' + code + '/' + projet });
    var doc = M.chantier(code, projet) || CHANTIER_.vide(code, projet);
    var session = [];   // « ajouté cette session » (onglet Saisie)
    var notesOuvertes = {}, reponsesOuvertes = {}, focusNote = null;   // panneaux 💬 ouverts (gardés d'une repeinture à l'autre)
    var vueCR = 'projet', respChoisi = '';                              // onglet CR : « Par projet » / « Par responsable »

    zone.innerHTML = '<section class="tete-chantier"><div class="surtitre">Suivi chantier · ' + esc(aff.nom) + '</div>' +
      '<div class="rang tete-ligne"><label class="selecteur-chantier"><span class="sr">Chantier</span><select id="choix-chantier">' + optionsChantiers(code + '/' + projet, ctx) + '</select></label>' +
      '<span class="pastille-cr" id="pastille-cr"></span></div>' +
      '<div class="onglets onglets-etapes" role="tablist">' +
      '<button role="tab" type="button" data-onglet="saisie">' + AP2.icone('plus') + ' Saisie</button>' +
      '<button role="tab" type="button" data-onglet="suivi">' + AP2.icone('chantier') + ' Suivi <span class="badge-urgent" id="badge-urgent" hidden></span></button>' +
      '<button role="tab" type="button" data-onglet="cr">' + AP2.icone('documents') + ' CR</button></div></section><div id="contenu" class="contenu-chantier"></div>';

    zone.querySelector('#choix-chantier').addEventListener('change', function (e) {
      var v = e.target.value;
      if (v === '__nouveau') { e.target.value = code + '/' + projet; nouveauChantier(ctx, function (c, prj) { ctx.aller('chantier/' + c + '/' + prj + '/saisie'); }); return; }
      ctx.aller('chantier/' + v + '/' + onglet);
    });
    zone.querySelector('.onglets-etapes').addEventListener('click', function (e) {
      var b = e.target.closest('[data-onglet]'); if (!b) return;
      onglet = b.dataset.onglet;
      if (onglet === 'cr') vueCR = 'projet';   // comme en v19 : l'onglet CR s'ouvre toujours « Par projet »
      history.replaceState(null, '', '#chantier/' + code + '/' + projet + '/' + onglet);
      peindre();
    });

    function recharger() { doc = M.chantier(code, projet) || doc; peindre(); }
    function ecrire(x, succes) { return CU.appliquer(code, projet, x, succes).then(function (r) { recharger(); return r; }); }

    function peindre() {
      if (!zone.querySelector('#contenu')) return;   // vue quittée entre-temps (réponse tardive du serveur)
      var j = M.aujourdhui(), dernier = CHANTIER_.dernierCR(doc), n = (doc.cr && doc.cr.prochainNumero) || 1;
      zone.querySelector('#pastille-cr').innerHTML = '<span class="etat e-cours">CR n°' + n + '</span>' + (dernier ? '<span class="attenue">dernier : n°' + dernier.numero + ' du ' + esc(ui.jour(dernier.le)) + '</span>' : '<span class="attenue">aucun CR émis</span>') +
        (doc._local ? ui.etat('res', 'En attente de synchronisation') : '');
      var urgent = doc.actions.filter(function (a) { return !a.archive && CHANTIER_.etat(a, j) === 'retard'; }).length;
      var badge = zone.querySelector('#badge-urgent'); badge.hidden = !urgent; badge.textContent = urgent;
      zone.querySelectorAll('[data-onglet]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.onglet === onglet); });
      var z = zone.querySelector('#contenu'); z.innerHTML = '';
      ({ saisie: peindreSaisie, suivi: peindreSuivi, cr: peindreCR })[onglet](z, j);
    }

    /* ---- Saisie ---- */
    function peindreSaisie(z, j) {
      if (!ctx.peut('ecriture')) { z.innerHTML = ui.vide('Votre rôle ne permet pas la saisie.'); return; }
      var type = 'action';
      var f = ui.el('<form class="carte saisie-terrain"><div class="corps">' +
        '<div class="segments" role="radiogroup" aria-label="Type"><button type="button" role="radio" aria-checked="true" data-type="action">Action</button><button type="button" role="radio" aria-checked="false" data-type="info">Info</button></div>' +
        '<label class="champ">Ce qu\'il faut noter<textarea id="saisie-texte" rows="3" placeholder="Reprendre le câblage P-301 @Thomas #02/12"></textarea></label>' +
        '<div class="rang" style="justify-content:space-between"><span class="attenue" id="saisie-apercu">/a action · /i info · @Nom responsable · #jj/mm échéance · Entrée = ajouter, Maj+Entrée = retour à la ligne</span>' +
        '<button class="btn prim" type="submit">Ajouter ↵</button></div></div></form>');
      var t = f.querySelector('#saisie-texte'), ap = f.querySelector('#saisie-apercu');
      f.querySelector('.segments').addEventListener('click', function (e) {
        var b = e.target.closest('[data-type]'); if (!b) return;
        type = b.dataset.type;
        f.querySelectorAll('[data-type]').forEach(function (x) { x.setAttribute('aria-checked', x === b); });
        t.focus();
      });
      t.addEventListener('input', function () {
        var r = CHANTIER_.analyserSaisie(t.value, j), ty = /^\/[ai]\s/i.test(t.value.trim()) ? r.type : type;
        ap.textContent = t.value.trim() ? (ty === 'info' ? 'Info' : 'Action') + (r.responsable ? ' · @' + r.responsable : '') + (r.echeance ? ' · échéance ' + ui.jourCourt(r.echeance) : '') + ' · « ' + r.texte + ' »' : '/a action · /i info · @Nom responsable · #jj/mm échéance · Entrée = ajouter, Maj+Entrée = retour à la ligne';
      });
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var r = CHANTIER_.analyserSaisie(t.value, j), ty = /^\/[ai]\s/i.test(t.value.trim()) ? r.type : type;
        if (!r.texte) { t.focus(); return; }
        ecrire({ operation: 'ajouterAction', type: ty, texte: r.texte, responsable: r.responsable, echeance: r.echeance }).then(function () {
          session.unshift({ type: ty, texte: r.texte, responsable: r.responsable, echeance: r.echeance });
          t.value = ''; peindre(); var t2 = zone.querySelector('#saisie-texte'); if (t2) t2.focus();
        }, function (err) { ui.toast(err.message, 'nok'); });
      });
      z.appendChild(f);
      z.appendChild(ui.groupe({ titre: 'Ajouté cette session', icone: 'note', compteur: session.length, vide: 'Ce que vous ajoutez ici s\'affiche dans cette liste ; tout est enregistré au fur et à mesure.',
        lignes: session.map(function (s) { return { code: s.type === 'info' ? 'Info' : 'Action', libelle: s.texte, detail: [s.responsable ? '@' + s.responsable : '', s.echeance ? 'échéance ' + ui.jourCourt(s.echeance) : ''].filter(Boolean).join(' · ') }; }) }));
      setTimeout(function () { t.focus(); }, 0);
    }

    /* ---- Suivi : tableau de bord du projet ---- */
    function carteAction(a, j, m) {
      var e = CHANTIER_.etat(a, j), nouveau = m.nouveau(a) && a.statut !== 'termine', termine = a.statut === 'termine';
      var meta = [a.responsable ? '@' + a.responsable : 'sans responsable', CU.echeance(a), m.etait(a) ? 'était le ' + ui.jourCourt(m.etait(a)) : '', (a.notes || []).length ? a.notes.length + ' note' + (a.notes.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
      var der = (a.notes || []).slice(-1)[0], ecr = ctx.peut('ecriture');
      return '<li class="carte-action' + (nouveau ? ' nouveau' : '') + (termine ? ' terminee' : '') + (e === 'retard' ? ' retard' : '') + '" data-carte-el="' + esc(a.id) + '">' +
        '<label class="case-fait" title="Terminée"><input type="checkbox" data-fait="' + esc(a.id) + '"' + (termine ? ' checked' : '') + (ctx.peut('ecriture') ? '' : ' disabled') + '><span class="sr">Terminée</span></label>' +
        '<div class="corps-action"><div class="texte-action">' + esc(a.texte) + (nouveau ? ' <span class="marque-nouveau">nouveau</span>' : '') + (a._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</div>' +
        '<div class="meta-action">' + (e === 'retard' ? '<b class="txt-retard">⚠ En retard</b> · ' : '') + esc(meta) + '</div>' +
        (der && !notesOuvertes[a.id] ? '<div class="note-action">💬 ' + esc(der.texte) + ' <span class="attenue">— ' + esc(der.par.split('@')[0]) + ', ' + esc(ui.jour(der.le)) + '</span></div>' : '') +
        CU.bandePhotos(a, ecr) + panneauNotes(a, m) + '</div>' +
        '<div class="gestes-action gestes" data-code="' + esc(code) + '" data-projet="' + esc(projet) + '" data-id="' + esc(a.id) + '">' +
        (termine ? '' : '<button class="etat e-' + CU.ETATS[e][0] + '" type="button" data-cycle="' + esc(a.id) + '" title="Changer le statut"' + (ecr ? '' : ' disabled') + '>' + esc(CHANTIER_.LIBELLES[a.statut]) + '</button>') +
        boutonNotes(a) + (ecr ? CU.boutonsPhoto() + gestesEdition() : '') +
        '</div></li>';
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
      var ecr = ctx.peut('ecriture'), depuis = m.dernier ? m.dernier.le : '';
      var fil = CHANTIER_.filNotes(a.notes), html = '';
      var date = function (n) { var d = new Date(n.le); return isNaN(d) ? '' : CU.jourMois(n.le) + (n.reponseA ? '' : ' ' + ui.heure(n.le)); };
      var ligneReponse = function (id) {
        return (ecr ? '<button class="lien-repondre" type="button" data-repondre="' + esc(id) + '" title="Répondre">↳ répondre</button>' : '') +
          (ecr && reponsesOuvertes[id] ? '<form class="saisie-note" data-reponse-a="' + esc(id) + '" data-pour="' + esc(a.id) + '"><input type="text" maxlength="2000" placeholder="Réponse…" aria-label="Réponse"><button class="btn petit" type="submit" aria-label="Ajouter la réponse">+</button></form>' : '');
      };
      fil.forEach(function (n, i) {
        var nouvelle = !depuis || String(n.le) > depuis;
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
        if (x) ecrire({ operation: 'supprimerNote', id: x.dataset.pour, note: x.dataset.supprNote }).catch(function (err) { ui.toast(err.message, 'nok'); });
      });
      racine.addEventListener('submit', function (e) {
        var f = e.target.closest('.saisie-note'); if (!f) return;
        e.preventDefault();
        var t = f.querySelector('input').value.trim(); if (!t) return;
        var x = { operation: 'commenterAction', id: f.dataset.pour, texte: t };
        if (f.dataset.reponseA) x.reponseA = f.dataset.reponseA;
        focusNote = f.dataset.reponseA ? { reponse: f.dataset.reponseA } : { id: f.dataset.pour };   // on enchaîne sans recliquer
        ecrire(x).catch(function (err) { ui.toast(err.message, 'nok'); });
      });
    }
    function rendreFocusNote(z) {
      if (!focusNote) return;
      var sel = focusNote.reponse ? '.saisie-note[data-reponse-a="' + focusNote.reponse + '"] input' : '.saisie-note[data-pour="' + focusNote.id + '"]:not([data-reponse-a]) input';
      focusNote = null;
      var i = z.querySelector(sel); if (i) i.focus();
    }
    /** Carte d'info du journal de bord (décisions, constats) : photos et notes comme une action, sans case ni statut. */
    function carteInfo(a, m) {
      var nouveau = m.nouveau(a) && !!m.dernier, ecr = ctx.peut('ecriture'), der = (a.notes || []).slice(-1)[0];
      return '<li class="carte-action carte-info' + (nouveau ? ' nouveau' : '') + '" data-carte-el="' + esc(a.id) + '"><span class="date-info">' + esc(ui.jourCourt(a.cree.le.slice(0, 10))) + '</span>' +
        '<div class="corps-action"><div class="texte-action">' + esc(a.texte) + (nouveau ? ' <span class="marque-nouveau">nouveau</span>' : '') + (a._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</div>' +
        '<div class="meta-action">' + esc([a.responsable ? '@' + a.responsable : '', String(a.cree.par || '').split('@')[0], (a.notes || []).length ? a.notes.length + ' note' + (a.notes.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ')) + '</div>' +
        (der && !notesOuvertes[a.id] ? '<div class="note-action">💬 ' + esc(der.texte) + ' <span class="attenue">— ' + esc(der.par.split('@')[0]) + ', ' + esc(ui.jour(der.le)) + '</span></div>' : '') +
        CU.bandePhotos(a, ecr) + panneauNotes(a, m) + '</div>' +
        '<div class="gestes-action gestes" data-code="' + esc(code) + '" data-projet="' + esc(projet) + '" data-id="' + esc(a.id) + '">' + boutonNotes(a) + (ecr ? CU.boutonsPhoto() + gestesEdition() : '') + '</div></li>';
    }

    function peindreSuivi(z, j) {
      var m = CHANTIER_.depuisCR(doc);
      var actives = CHANTIER_.trier(doc.actions, j).filter(function (a) { return a.type !== 'info'; });
      var ouvertes = actives.filter(function (a) { return a.statut !== 'termine'; }), terminees = actives.filter(function (a) { return a.statut === 'termine'; });
      var retard = ouvertes.filter(function (a) { return CHANTIER_.etat(a, j) === 'retard'; }).length;
      var forc = doc.forcages.filter(function (f) { return !f.leve; });
      var aVenir = doc.rdv.filter(function (r) { return r.debut.slice(0, 10) >= j; }).sort(function (a, b) { return a.debut.localeCompare(b.debut); });
      var notes = doc.notes.slice().sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); });
      var journal = doc.actions.filter(function (a) { return a.type === 'info' && !a.archive; }).sort(function (a, b) { return String(b.cree.le).localeCompare(String(a.cree.le)); });
      var archives = doc.actions.filter(function (a) { return a.archive; });

      z.innerHTML = '<div class="pile chiffres"><span class="puce"><b>' + ouvertes.length + '</b> ouvertes</span><span class="puce ' + (retard ? 'r' : '') + '"><b>' + retard + '</b> en retard</span><span class="puce"><b>' + terminees.length + '</b> terminées</span>' +
        (m.dernier ? '<span class="puce r"><b>' + ouvertes.filter(function (a) { return m.nouveau(a); }).length + '</b> nouvelles depuis le CR n°' + m.dernier.numero + '</span>' : '') + '</div>';

      // Forçages (en tête, comme en v19) et pose d'un forçage
      var gf = ui.groupe({ titre: 'Forçages actifs', icone: 'forcage', compteur: forc.length, vide: 'Aucun forçage actif.', lignes: forc.map(function (f) {
        return { code: f.adresse, libelle: f.motif, detail: [f.automate, f.zone, 'posé par ' + f.posePar + ' le ' + ui.jour(f.pose.le)].filter(Boolean).join(' · '),
          valeur: ctx.peut('ecriture') ? '<button class="btn petit danger" type="button" data-lever="' + esc(f.id) + '">Lever</button>' : '' };
      }) });
      if (forc.length) gf.classList.add('groupe-alerte');
      if (ctx.peut('ecriture')) { var bp = ui.el('<div class="corps"><button class="btn petit" type="button" data-poser>' + AP2.icone('forcage') + ' Poser un forçage</button></div>'); gf.appendChild(bp); }
      gf.addEventListener('click', function (e) {
        var b = e.target.closest('[data-lever]'); if (b) CU.leverForcage(code, projet, forc.filter(function (f) { return f.id === b.dataset.lever; })[0], recharger);
        if (e.target.closest('[data-poser]')) CU.poserForcage(code, projet, recharger);
      });

      // Actions actives
      var ga = ui.el('<section class="groupe"><header><span class="pastille-ico">' + AP2.icone('chantier') + '</span><h3>Actions actives</h3><span class="compteur">' + ouvertes.length + '</span>' +
        (ctx.peut('ecriture') && terminees.length ? '<button class="btn petit discret" type="button" data-archiver>Archiver terminés</button>' : '') + '</header>' +
        (actives.length ? '<ul class="liste-actions">' + ouvertes.concat(terminees).map(function (a) { return carteAction(a, j, m); }).join('') + '</ul>' : ui.vide('Aucune action. Notez-les dans l\'onglet Saisie.')) + '</section>');
      ga.addEventListener('change', function (e) {
        var c = e.target.closest('[data-fait]'); if (!c) return;
        ecrire({ operation: 'terminerAction', id: c.dataset.fait, fait: c.checked }, c.checked ? 'Action terminée' : 'Action rouverte').catch(function (err) { ui.toast(err.message, 'nok'); recharger(); });
      });
      ga.addEventListener('click', function (e) {
        var b = e.target.closest('[data-cycle]');
        if (b) { var a = doc.actions.filter(function (x) { return x.id === b.dataset.cycle; })[0]; ecrire({ operation: 'modifierAction', id: a.id, champs: { statut: CYCLE[a.statut] || 'a-faire' } }).catch(function (err) { ui.toast(err.message, 'nok'); }); return; }
        if (e.target.closest('[data-archiver]')) ecrire({ operation: 'archiverTermines' }, 'Actions terminées archivées').catch(function (err) { ui.toast(err.message, 'nok'); });
      });
      CU.brancher(ga, recharger);
      var optsPhotos = { code: code, projet: projet, ecr: ctx.peut('ecriture'), apres: recharger, discret: function () { doc = M.chantier(code, projet) || doc; } };
      CU.brancherPhotos(ga, optsPhotos);

      // Notes du projet et rendez-vous
      var gn = ui.groupe({ titre: 'Notes du projet', icone: 'note', compteur: notes.length, vide: 'Aucune note.', lignes: notes.slice(0, 8).map(function (n) {
        return { code: ui.jourCourt(String(n.le).slice(0, 10)), libelle: n.texte, detail: [n.details, n.par].filter(Boolean).join(' · ') + (n.promu ? ' · devenue une action' : ''),
          valeur: !n.promu && ctx.peut('ecriture') ? '<button class="btn petit" type="button" data-promu="' + esc(n.id) + '">→ Action</button>' : '' };
      }) });
      gn.addEventListener('click', function (e) { var b = e.target.closest('[data-promu]'); if (b) ecrire({ operation: 'promouvoirNote', id: b.dataset.promu }, 'Note transformée en action').catch(function (err) { ui.toast(err.message, 'nok'); }); });
      var gr = ui.groupe({ titre: 'Rendez-vous', icone: 'agenda', compteur: aVenir.length, vide: 'Aucun rendez-vous à venir rattaché (depuis l\'agenda du Cockpit).', lignes: aVenir.map(function (r) {
        return { code: ui.jourCourt(r.debut.slice(0, 10)) + (r.journee ? '' : ' ' + ui.heure(r.debut)), libelle: r.titre, detail: r.lieu };
      }) });
      var gm = doc.mails.length ? ui.groupe({ titre: 'Mails rattachés', icone: 'mail', lignes: doc.mails.map(function (x) {
        return { code: ui.jour(x.date), libelle: x.sujet, detail: x.de, valeur: x.lien ? '<a class="btn petit discret" href="' + esc(x.lien) + '" target="_blank" rel="noopener">Ouvrir</a>' : '' };
      }) }) : null;

      // Journal de bord (infos) et archives
      var gj = ui.el('<section class="groupe"><header><span class="pastille-ico">' + AP2.icone('journal') + '</span><h3>Journal de bord</h3><span class="compteur">' + journal.length + '</span></header>' +
        (journal.length ? '<ul class="liste-actions">' + journal.map(function (a) { return carteInfo(a, m); }).join('') + '</ul>' : ui.vide('Aucune info. Dans Saisie, choisissez « Info » ou commencez par /i.')) + '</section>');
      CU.brancher(gj, recharger);
      CU.brancherPhotos(gj, optsPhotos);
      var det = ui.el('<details class="archives"><summary>Archives (' + archives.length + ')</summary></details>');
      det.appendChild(ui.groupe({ titre: 'Actions archivées', icone: 'documents', vide: 'Aucune action archivée.', lignes: archives.map(function (a) {
        return { code: a.termine ? ui.jour(a.termine.le) : '', libelle: a.texte, detail: [a.responsable ? '@' + a.responsable : '', 'archivée le ' + ui.jour(a.archive.le)].filter(Boolean).join(' · ') };
      }) }));

      var grille = ui.el('<div class="suivi-grille"><div class="suivi-principal"></div><div class="suivi-cote"></div></div>');
      grille.firstChild.appendChild(gf); grille.firstChild.appendChild(ga); grille.firstChild.appendChild(gj); grille.firstChild.appendChild(det);
      grille.lastChild.appendChild(gr); grille.lastChild.appendChild(gn); if (gm) grille.lastChild.appendChild(gm);
      brancherNotes(grille);
      z.appendChild(grille);
      CU.remplirVignettes(z, code, projet);
      rendreFocusNote(z);
    }

    /* ---- CR ---- */
    function meta(controle, emis, images) { return { affaire: code, nomAffaire: aff.nom, projet: nomProjet, client: aff.client, site: aff.site, controle: controle, emis: emis, images: images || {}, taille: CU.tailleCR() }; }
    /** Document complet d'un contenu de CR, photos chargées (celles qui manquent sont omises, comme en v19). */
    function documentAvecPhotos(c, controle, emis) {
      return CU.imagesCR(CU.photosDuCR(c, code, projet), CU.tailleCR()).then(function (r) { return CU.documentCR(c, meta(controle, emis, r.images)); });
    }
    function deposer(e) {
      return documentAvecPhotos(e.instantane, false, true).then(function (html) { return M.deposerCR(code, projet, e.id, html); })
        .then(function (d) { doc = d; ui.toast('PDF du CR n°' + e.numero + ' déposé dans Drive (Suivi chantier / CR)'); peindre(); },
          function (err) { ui.toast(err.code === 'RESEAU' ? 'PDF du CR n°' + e.numero + ' à déposer au retour du réseau' : err.message, err.code === 'RESEAU' ? 'info' : 'nok'); });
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
        return d ? { code: p.code, projet: p.projet, nom: p.code + ' · ' + (p.lot ? p.lot + ' · ' : '') + p.nom, doc: d } : null;
      }).filter(Boolean);
    }

    /* ---- CR par responsable (v19 AT-F68) : tous projets confondus, non numéroté ---- */
    function peindreCRResp(z, j) {
      var tous = chantiersConnus(), liste = CHANTIER_.responsables(tous), ecr = ctx.peut('ecriture');
      if (respChoisi && !liste.some(function (r) { return r.cle === respChoisi; })) respChoisi = '';
      var tete = ui.el('<section class="carte"><header>Compte rendu par responsable</header><div class="corps"><div class="rang" style="align-items:flex-end">' +
        '<label class="champ" style="min-width:240px">Responsable<select id="cr-resp"><option value="">— choisir —</option>' +
        liste.map(function (r) { return '<option value="' + esc(r.cle) + '"' + (r.cle === respChoisi ? ' selected' : '') + '>' + esc(r.libelle) + '</option>'; }).join('') + '</select></label>' +
        '<span class="attenue">toutes ses actions, tous projets confondus</span>' +
        (ecr ? '<button class="btn prim" type="button" data-generer-resp' + (respChoisi ? '' : ' disabled') + '>Générer</button>' : '') + '</div>' +
        '<p class="attenue">Non numéroté. « Générer » imprime le compte rendu, puis le rouge de cette personne est effacé dans chacun de ses projets ; le CR par projet n\'est pas touché.</p></div></section>');
      tete.querySelector('#cr-resp').addEventListener('change', function (e) { respChoisi = e.target.value; peindre(); });
      z.appendChild(tete);
      if (!respChoisi) { z.appendChild(ui.el('<div>' + ui.vide(liste.length ? 'Choisissez un responsable ci-dessus.' : 'Aucun responsable pour le moment (aucune action ne porte de responsable).') + '</div>')); return; }
      var c = CHANTIER_.contenuCRResponsable(tous, respChoisi, j, new Date().toISOString());
      var refs = CU.photosDuCRResp(c), taille = CU.tailleCR();
      var avert = ui.el('<div class="avert-photos" role="status" hidden><span></span> <button class="btn petit" type="button">Recharger les photos</button></div>');
      var apercu = ui.el('<section class="carte apercu-cr"><header>Aperçu — ' + esc(c.responsable) + ' <span class="attenue">' + c.compte.projets + ' projet' + (c.compte.projets > 1 ? 's' : '') + ' · ' + c.compte.requises + ' à faire · ' + c.compte.terminees + ' terminées · ' + c.compte.nouvelles + ' nouvelles</span></header><div class="feuille"></div></section>');
      var feuille = apercu.querySelector('.feuille'), style = '<style>' + CU.STYLE_CR.replace(/@page\{[^}]*\}/, '') + '</style>';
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
      if (c.compte.photos) z.appendChild(reglagePhotos());
      z.appendChild(avert);
      z.appendChild(apercu);
      peindreApercu({}); chargerPhotos();
      var bg = tete.querySelector('[data-generer-resp]');
      if (bg) bg.addEventListener('click', function () {
        if (!c.projets.length) return;
        ui.modale({ titre: 'Générer le compte rendu de ' + c.responsable + ' ?', corps: '<p>Le compte rendu est imprimé (' + c.compte.projets + ' projet' + (c.compte.projets > 1 ? 's' : '') + '). Ensuite, ce qui était en rouge pour ' + esc(c.responsable) + ' ne le sera plus au prochain compte rendu par responsable.</p><p class="attenue">Le CR par projet et son rouge ne changent pas.</p>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Générer', prim: true, fn: function () {
            var c2 = CHANTIER_.contenuCRResponsable(chantiersConnus(), respChoisi, M.aujourdhui(), new Date().toISOString());
            return CU.imagesCR(CU.photosDuCRResp(c2), CU.tailleCR()).then(function (r) {
              if (!CU.imprimer(CU.documentCRResponsable(c2, { images: r.images, taille: CU.tailleCR() }))) throw new Error('Impression impossible ici : le rouge n\'a pas été effacé.');
              var x = { operation: 'noterCRResponsable', responsable: c2.cle, libelle: c2.responsable, le: c2.edite };
              var une = function (pr, encore) {
                return M.chantierAppliquer(pr.code, pr.projet, x).catch(function (e) {
                  if (e.code === 'CONFLIT' && encore) return M.rafraichir().then(function () { return une(pr, false); });
                  throw e;
                });
              };
              return c2.projets.reduce(function (p, pr) { return p.then(function () { return une(pr, true); }); }, Promise.resolve()).then(function () {
                var local = M.etat().attente > 0;
                ui.toast('Compte rendu de ' + c2.responsable + ' généré : rouge effacé dans ' + c2.projets.length + ' projet' + (c2.projets.length > 1 ? 's' : '') + (local ? ' (envoi au retour du réseau)' : ''), local ? 'info' : 'ok');
                doc = M.chantier(code, projet) || doc; peindre();
              });
            });
          } }] });
      });
    }

    function peindreCR(z, j) {
      z.appendChild(basculeCR());
      if (vueCR === 'resp') { peindreCRResp(z, j); return; }
      var cr = doc.cr || CHANTIER_.vide(code, projet).cr;
      var contenu = CHANTIER_.contenuCR(doc, j, new Date().toISOString());
      var ecr = ctx.peut('ecriture');
      var form = ui.el('<section class="carte"><header>Réunion</header><div class="corps formulaire">' +
        ui.champ('presents', 'Présents (gardés d\'un CR à l\'autre)', cr.presents, { long: true, max: 2000, indice: 'Damien (AutoPilot), Thomas (électricien), M. Martin (exploitant)' }) +
        '<div class="deux-col">' + ui.champ('prochaine', 'Prochaine réunion (vidée à chaque CR)', cr.prochaine, { max: 200, indice: CU.prochaine(contenu) || 'ex. jeudi 15/10 à 9 h, sur site' }) +
        ui.champ('libelle', 'Libellé du CR', cr.libelle, { max: 200, indice: 'ex. Réunion de chantier' }) + '</div>' +
        (ecr ? '<div class="rang"><button class="btn" type="button" data-controle>' + AP2.icone('documents') + ' Contrôle</button><button class="btn prim" type="button" data-generer>Générer le CR n°' + contenu.numero + '</button>' +
          '<button class="btn discret" type="button" data-numero>✎ n°</button><span class="attenue">Contrôle imprime le même document marqué « non émis », sans consommer de numéro.</span></div>' : '') + '</div></section>');
      if (ecr) {
        form.addEventListener('change', function (e) {
          var c = e.target.closest('#ch-presents,#ch-prochaine,#ch-libelle'); if (!c) return;
          var x = { operation: 'majReunion' }; x[c.name] = c.value;
          ecrire(x).catch(function (err) { ui.toast(err.message, 'nok'); });
        });
        form.addEventListener('click', function (e) {
          if (e.target.closest('[data-controle]')) documentAvecPhotos(CHANTIER_.contenuCR(doc, j, new Date().toISOString()), true, false).then(CU.imprimer);
          if (e.target.closest('[data-numero]')) ui.modale({ titre: 'Numéro du prochain CR', corps: '<div class="formulaire">' + ui.champ('numero', 'Prochain numéro', String(cr.prochainNumero), { type: 'number' }) + '</div><p class="attenue">Un numéro déjà émis est accepté et signalé sur le CR (« numéro repris volontairement »).</p>',
            actions: [{ libelle: 'Annuler' }, { libelle: 'Fixer', prim: true, fn: function (mo) { return ecrire({ operation: 'fixerNumeroCR', numero: mo.racine.querySelector('#ch-numero').value }, 'Numéro fixé'); } }] });
          if (e.target.closest('[data-generer]')) ui.modale({ titre: 'Générer le CR n°' + contenu.numero + ' ?', corps: '<p>Le compte rendu fige l\'état du projet à cette minute : il est numéroté, imprimé et déposé en PDF dans Drive.</p><p>Ce qui est « nouveau depuis le dernier CR » ne le sera plus, et la prochaine réunion est vidée.</p>',
            actions: [{ libelle: 'Annuler' }, { libelle: 'Générer le CR n°' + contenu.numero, prim: true, fn: function () {
              return ecrire({ operation: 'emettreCR' }).then(function () {
                var e2 = CHANTIER_.dernierCR(doc);
                documentAvecPhotos(e2.instantane, false, true).then(CU.imprimer);
                if (doc._local) { ui.toast('CR n°' + e2.numero + ' émis sur cet appareil : PDF déposé au retour du réseau', 'info'); return; }
                return deposer(e2);
              });
            } }] });
        });
      }
      z.appendChild(form);
      // Taille des photos (réglage de l'appareil, comme en v19) et avertissement « photo(s) pas encore chargée(s) »
      var taille = CU.tailleCR(), reglage = reglagePhotos();
      var avert = ui.el('<div class="avert-photos" role="status" hidden><span></span> <button class="btn petit" type="button">Recharger les photos</button></div>');
      var apercu = ui.el('<section class="carte apercu-cr"><header>Aperçu du CR n°' + contenu.numero + ' <span class="attenue">' + contenu.compte.requises + ' à faire · ' + contenu.compte.terminees + ' terminées · ' + contenu.compte.nouvelles + ' nouvelles' + (contenu.compte.photos ? ' · ' + contenu.compte.photos + ' photo' + (contenu.compte.photos > 1 ? 's' : '') : '') + '</span></header><div class="feuille"></div></section>');
      var feuille = apercu.querySelector('.feuille'), styleApercu = '<style>' + CU.STYLE_CR.replace(/@page\{[^}]*\}/, '') + '</style>';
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
      if (contenu.compte.photos) z.appendChild(reglage);
      z.appendChild(avert);
      z.appendChild(apercu);
      chargerPhotos();
      var emis = (cr.emis || []).slice().reverse();
      var ge = ui.groupe({ titre: 'Derniers CR émis', icone: 'documents', compteur: emis.length, vide: 'Aucun CR émis pour ce projet.', lignes: emis.map(function (e) {
        var c = e.compte || {};
        return { code: 'n°' + e.numero, libelle: (e.libelle || 'Compte rendu') + ' — ' + ui.date(e.le), detail: [c.requises + ' requises', c.terminees + ' terminées', c.clotures + ' clôtures', c.reports + ' reports', e.par].join(' · '),
          valeur: '<span class="rang">' + (e.pdf && e.pdf.lien ? '<a class="btn petit discret" href="' + esc(e.pdf.lien) + '" target="_blank" rel="noopener">PDF ✓</a>' : (ecr && !doc._local ? '<button class="btn petit" type="button" data-deposer="' + esc(e.id) + '">Déposer le PDF</button>' : '<span class="attenue">PDF à déposer</span>')) +
            '<button class="btn petit" type="button" data-reimprimer="' + esc(e.id) + '">Réimprimer</button></span>' };
      }) });
      ge.addEventListener('click', function (e) {
        var r = e.target.closest('[data-reimprimer]'), d = e.target.closest('[data-deposer]');
        var cible = function (id) { return (cr.emis || []).filter(function (x) { return x.id === id; })[0]; };
        if (r) documentAvecPhotos(cible(r.dataset.reimprimer).instantane, false, true).then(CU.imprimer);
        if (d) { d.disabled = true; deposer(cible(d.dataset.deposer)); }
      });
      z.appendChild(ge);
    }

    var vuLe = M.etat().le;
    var arreter = M.sur(function (r) {
      if (!document.body.contains(zone.querySelector('#contenu'))) { arreter(); return; }
      if (r.le !== vuLe) {
        vuLe = r.le;
        var actif = document.activeElement, enSaisie = actif && zone.contains(actif) && /^(INPUT|TEXTAREA)$/.test(actif.tagName) && actif.value;
        if (!enSaisie) recharger();
      }
    });
    peindre();
    M.lireChantier(code, projet).then(function (d) { if (d.rev !== doc.rev || !!d._local !== !!doc._local) { doc = d; peindre(); } }).catch(function () { /* copie locale affichée */ });
  }

  AP2.domaine({ id: 'chantier', vues: { chantiers: vueEntree, chantier: vueChantier } });
})();
