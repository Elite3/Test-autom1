/* Suivi chantier, sur le déroulé de la v19 : Saisie → Suivi → CR n°N.
   - Pas de page intermédiaire : « Suivi chantier » ouvre le dernier chantier ; on change de projet par le
     sélecteur de l'en-tête (recherche, récents d'abord) ou « ＋ Nouveau chantier » (affaire + projet en un formulaire).
   - Saisie : noter vite pendant la visite ou la réunion (« ajouté cette session »).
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
  var libelle = function (p) { return p.code + ' · ' + (p.lot ? p.lot + ' · ' : '') + p.nom; };

  /** Liste compacte des chantiers (recherche + lignes), utilisée par le sélecteur et au tout premier usage. */
  function listeChantiers(surChoix, ctx) {
    var el = ui.el('<div class="choix-chantier"><div class="barre-outils">' + ui.recherche('cherche-chantier', 'Chercher un chantier (code, affaire, projet, site)') +
      (ctx.peut('ecriture') ? '<button class="btn prim" type="button" data-nouveau>' + AP2.icone('plus') + ' Nouveau chantier</button>' : '') + '</div><div class="liste-chantiers" role="list"></div></div>');
    var tous = projets(), zone = el.querySelector('.liste-chantiers');
    var sans = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    function peindre() {
      var f = sans(el.querySelector('#cherche-chantier').value);
      var vus = tous.filter(function (p) { return !f || sans([p.code, p.nomAffaire, p.nom, p.lot, p.site].join(' ')).indexOf(f) >= 0; });
      zone.innerHTML = vus.length ? vus.map(function (p) {
        var c = M.chantier(p.code, p.projet) || CHANTIER_.vide(p.code, p.projet), j = M.aujourdhui();
        var ouvertes = c.actions.filter(function (a) { return !a.archive && a.type !== 'info' && a.statut !== 'termine'; });
        var retard = ouvertes.filter(function (a) { return CHANTIER_.etat(a, j) === 'retard'; }).length;
        return '<button class="ligne-chantier" type="button" role="listitem" data-cle="' + esc(p.cle) + '"><span class="code">' + esc(p.code) + '</span><span class="libelle">' + esc((p.lot ? p.lot + ' · ' : '') + p.nom) +
          '<small>' + esc(p.nomAffaire) + (p.rang >= 0 ? ' · récent' : '') + '</small></span><span class="valeur">' + (retard ? ui.etat('nok', retard + ' en retard') : '<span class="attenue nowrap">' + ouvertes.length + ' ouverte' + (ouvertes.length > 1 ? 's' : '') + '</span>') + '</span></button>';
      }).join('') : ui.vide(tous.length ? 'Aucun chantier ne correspond.' : 'Aucun chantier en cours : créez le premier avec « Nouveau chantier ».');
    }
    el.querySelector('#cherche-chantier').addEventListener('input', peindre);
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cle]'); if (b) { var k = b.dataset.cle.split('/'); surChoix(k[0], k[1]); return; }
      if (e.target.closest('[data-nouveau]')) nouveauChantier(ctx, surChoix);
    });
    peindre();
    return el;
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

  /* ---------- « Suivi chantier » du menu : le dernier chantier, sans page intermédiaire ---------- */
  function vueEntree(zone, params, ctx) {
    var d = lireLocal(DERNIER, ''), tous = projets();
    var ok = d && tous.some(function (p) { return p.cle === d; });
    var cible = ok ? d : (tous.length === 1 ? tous[0].cle : '');
    if (cible) { ctx.aller('chantier/' + cible); return; }
    ctx.fil([['Suivi chantier']]); ctx.contexte(null);
    zone.innerHTML = ui.entete({ surtitre: 'Suivi chantier', titre: 'Quel chantier ?', sousTitre: 'Choisissez-le une fois : la prochaine fois, Suivi chantier l\'ouvrira directement.' });
    zone.appendChild(listeChantiers(function (code, prj) { ctx.aller('chantier/' + code + '/' + prj); }, ctx));
  }

  /* ---------- Le chantier d'un projet ---------- */
  function vueChantier(zone, params, ctx) {
    var code = params[0] || '', projet = params[1] || '', onglet = ['saisie', 'suivi', 'cr'].indexOf(params[2]) >= 0 ? params[2] : 'suivi';
    var aff = M.affaire(code), p = aff && aff.projets.filter(function (x) { return x.id === projet; })[0];
    if (!p) { ecrireLocal(DERNIER, ''); ctx.fil([['Suivi chantier', 'chantiers']]); zone.innerHTML = ui.vide('Chantier introuvable sur cet appareil.', '<a class="btn" href="#chantiers">Choisir un chantier</a>'); return; }
    memoriser(code, projet);
    var nomProjet = (p.lot ? p.lot + ' · ' : '') + p.nom;
    ctx.fil([['Suivi chantier', 'chantiers'], [code + ' · ' + nomProjet]]);
    ctx.contexte({ titre: 'Chantier en cours', libelle: code + ' · ' + nomProjet, hash: 'chantier/' + code + '/' + projet });
    var doc = M.chantier(code, projet) || CHANTIER_.vide(code, projet);
    var session = [];   // « ajouté cette session » (onglet Saisie)

    zone.innerHTML = '<section class="tete-chantier"><div class="surtitre">Suivi chantier · ' + esc(aff.nom) + '</div>' +
      '<div class="rang tete-ligne"><button class="selecteur-chantier" type="button" id="changer" aria-haspopup="dialog"><span class="code">' + esc(code) + '</span><b>' + esc(nomProjet) + '</b>' + AP2.icone('chevron') + '</button>' +
      '<span class="pastille-cr" id="pastille-cr"></span></div>' +
      '<div class="onglets onglets-etapes" role="tablist">' +
      '<button role="tab" type="button" data-onglet="saisie">' + AP2.icone('plus') + ' Saisie</button>' +
      '<button role="tab" type="button" data-onglet="suivi">' + AP2.icone('chantier') + ' Suivi <span class="badge-urgent" id="badge-urgent" hidden></span></button>' +
      '<button role="tab" type="button" data-onglet="cr">' + AP2.icone('documents') + ' CR</button></div></section><div id="contenu" class="contenu-chantier"></div>';

    zone.querySelector('#changer').addEventListener('click', function () {
      var m = ui.modale({ titre: 'Changer de chantier', corps: '', actions: [{ libelle: 'Fermer' }] });
      m.racine.querySelector('.corps').prepend(listeChantiers(function (c, prj) { m.fermer(); ctx.aller('chantier/' + c + '/' + prj + '/' + onglet); }, ctx));
      var r = m.racine.querySelector('#cherche-chantier'); if (r) r.focus();
    });
    zone.querySelector('.onglets-etapes').addEventListener('click', function (e) {
      var b = e.target.closest('[data-onglet]'); if (!b) return;
      onglet = b.dataset.onglet;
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
      var der = (a.notes || []).slice(-1)[0];
      return '<li class="carte-action' + (nouveau ? ' nouveau' : '') + (termine ? ' terminee' : '') + (e === 'retard' ? ' retard' : '') + '">' +
        '<label class="case-fait" title="Terminée"><input type="checkbox" data-fait="' + esc(a.id) + '"' + (termine ? ' checked' : '') + (ctx.peut('ecriture') ? '' : ' disabled') + '><span class="sr">Terminée</span></label>' +
        '<div class="corps-action"><div class="texte-action">' + esc(a.texte) + (nouveau ? ' <span class="marque-nouveau">nouveau</span>' : '') + (a._local ? ' <span class="attenue">· en attente de synchronisation</span>' : '') + '</div>' +
        '<div class="meta-action">' + (e === 'retard' ? '<b class="txt-retard">⚠ En retard</b> · ' : '') + esc(meta) + '</div>' +
        (der ? '<div class="note-action">💬 ' + esc(der.texte) + ' <span class="attenue">— ' + esc(der.par.split('@')[0]) + ', ' + esc(ui.jour(der.le)) + '</span></div>' : '') + '</div>' +
        '<div class="gestes-action gestes" data-code="' + esc(code) + '" data-projet="' + esc(projet) + '" data-id="' + esc(a.id) + '">' +
        (termine ? '' : '<button class="etat e-' + CU.ETATS[e][0] + '" type="button" data-cycle="' + esc(a.id) + '" title="Changer le statut"' + (ctx.peut('ecriture') ? '' : ' disabled') + '>' + esc(CHANTIER_.LIBELLES[a.statut]) + '</button>') +
        (ctx.peut('ecriture') ? '<button class="icone-btn petit" type="button" data-geste="modifier" aria-label="Modifier" title="Modifier">' + AP2.icone('note') + '</button><button class="icone-btn petit" type="button" data-geste="commenter" aria-label="Notes" title="Notes">' + AP2.icone('commentaire') + '</button><button class="icone-btn petit" type="button" data-geste="supprimer" aria-label="Supprimer" title="Supprimer">' + AP2.icone('corbeille') + '</button>' : '') +
        '</div></li>';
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
      var gj = ui.groupe({ titre: 'Journal de bord', icone: 'journal', compteur: journal.length, vide: 'Aucune info. Dans Saisie, choisissez « Info » ou commencez par /i.', lignes: journal.map(function (a) {
        return { code: ui.jourCourt(a.cree.le.slice(0, 10)), libelle: a.texte, detail: a.cree.par + (m.nouveau(a) && m.dernier ? ' · nouveau depuis le CR n°' + m.dernier.numero : '') };
      }) });
      var det = ui.el('<details class="archives"><summary>Archives (' + archives.length + ')</summary></details>');
      det.appendChild(ui.groupe({ titre: 'Actions archivées', icone: 'documents', vide: 'Aucune action archivée.', lignes: archives.map(function (a) {
        return { code: a.termine ? ui.jour(a.termine.le) : '', libelle: a.texte, detail: [a.responsable ? '@' + a.responsable : '', 'archivée le ' + ui.jour(a.archive.le)].filter(Boolean).join(' · ') };
      }) }));

      var grille = ui.el('<div class="suivi-grille"><div class="suivi-principal"></div><div class="suivi-cote"></div></div>');
      grille.firstChild.appendChild(gf); grille.firstChild.appendChild(ga); grille.firstChild.appendChild(gj); grille.firstChild.appendChild(det);
      grille.lastChild.appendChild(gr); grille.lastChild.appendChild(gn); if (gm) grille.lastChild.appendChild(gm);
      z.appendChild(grille);
    }

    /* ---- CR ---- */
    function meta(controle, emis) { return { affaire: code, nomAffaire: aff.nom, projet: nomProjet, client: aff.client, site: aff.site, controle: controle, emis: emis }; }
    function deposer(e) {
      var html = CU.documentCR(e.instantane, meta(false, true));
      return M.deposerCR(code, projet, e.id, html).then(function (d) { doc = d; ui.toast('PDF du CR n°' + e.numero + ' déposé dans Drive (Suivi chantier / CR)'); peindre(); },
        function (err) { ui.toast(err.code === 'RESEAU' ? 'PDF du CR n°' + e.numero + ' à déposer au retour du réseau' : err.message, err.code === 'RESEAU' ? 'info' : 'nok'); });
    }
    function peindreCR(z, j) {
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
          if (e.target.closest('[data-controle]')) CU.imprimer(CU.documentCR(CHANTIER_.contenuCR(doc, j, new Date().toISOString()), meta(true, false)));
          if (e.target.closest('[data-numero]')) ui.modale({ titre: 'Numéro du prochain CR', corps: '<div class="formulaire">' + ui.champ('numero', 'Prochain numéro', String(cr.prochainNumero), { type: 'number' }) + '</div><p class="attenue">Un numéro déjà émis est accepté et signalé sur le CR (« numéro repris volontairement »).</p>',
            actions: [{ libelle: 'Annuler' }, { libelle: 'Fixer', prim: true, fn: function (mo) { return ecrire({ operation: 'fixerNumeroCR', numero: mo.racine.querySelector('#ch-numero').value }, 'Numéro fixé'); } }] });
          if (e.target.closest('[data-generer]')) ui.modale({ titre: 'Générer le CR n°' + contenu.numero + ' ?', corps: '<p>Le compte rendu fige l\'état du projet à cette minute : il est numéroté, imprimé et déposé en PDF dans Drive.</p><p>Ce qui est « nouveau depuis le dernier CR » ne le sera plus, et la prochaine réunion est vidée.</p>',
            actions: [{ libelle: 'Annuler' }, { libelle: 'Générer le CR n°' + contenu.numero, prim: true, fn: function () {
              return ecrire({ operation: 'emettreCR' }).then(function () {
                var e2 = CHANTIER_.dernierCR(doc);
                CU.imprimer(CU.documentCR(e2.instantane, meta(false, true)));
                if (doc._local) { ui.toast('CR n°' + e2.numero + ' émis sur cet appareil : PDF déposé au retour du réseau', 'info'); return; }
                return deposer(e2);
              });
            } }] });
        });
      }
      z.appendChild(form);
      var apercu = ui.el('<section class="carte apercu-cr"><header>Aperçu du CR n°' + contenu.numero + ' <span class="attenue">' + contenu.compte.requises + ' à faire · ' + contenu.compte.terminees + ' terminées · ' + contenu.compte.nouvelles + ' nouvelles</span></header><div class="feuille"><style>' + CU.STYLE_CR.replace(/@page\{[^}]*\}/, '') + '</style>' + CU.corpsCR(contenu, meta(false, false)) + '</div></section>');
      z.appendChild(apercu);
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
        if (r) CU.imprimer(CU.documentCR(cible(r.dataset.reimprimer).instantane, meta(false, true)));
        if (d) { d.disabled = true; deposer(cible(d.dataset.deposer)); }
      });
      z.appendChild(ge);
    }

    var vuLe = M.etat().le;
    var arreter = M.sur(function (r) {
      if (!document.body.contains(zone.querySelector('#contenu'))) { arreter(); return; }
      if (r.le !== vuLe) { vuLe = r.le; if (!zone.querySelector('#saisie-texte') || !zone.querySelector('#saisie-texte').value) recharger(); }
    });
    peindre();
    M.lireChantier(code, projet).then(function (d) { if (d.rev !== doc.rev || !!d._local !== !!doc._local) { doc = d; peindre(); } }).catch(function () { /* copie locale affichée */ });
  }

  AP2.domaine({ id: 'chantier', vues: { chantiers: vueEntree, chantier: vueChantier } });
})();
