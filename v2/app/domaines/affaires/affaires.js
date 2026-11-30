/* Domaine « affaires » : liste, création, fiche d'affaire et projets. Premier domaine de bout en bout :
   il sert de modèle aux suivants (vues = fonctions (zone, params, ctx), kit AP2.ui seulement, rpc seulement). */
(function () {
  var ui = AP2.ui, esc = ui.esc;
  var STATUTS = { 'en-cours': ['cours', 'En cours', 'chantier'], terminee: ['ok', 'Terminées', 'essais'], archivee: ['bloq', 'Archivées', 'documents'] };
  var LIBELLE = { 'en-cours': 'En cours', terminee: 'Terminée', archivee: 'Archivée' };
  var statut = function (s) { var x = STATUTS[s] || ['cours']; return ui.etat(x[0], LIBELLE[s] || s); };
  var sansAccents = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  function formAffaire(a, creation) {
    return '<div class="formulaire">' +
      (creation ? ui.champ('code', 'Code de l\'affaire', '', { requis: true, max: 31, indice: 'ex. 24-117' }) : '') +
      ui.champ('nom', 'Nom', a.nom, { requis: true, max: 120, indice: 'ex. Station d\'épuration Lyon-Sud' }) +
      '<div class="deux-col">' + ui.champ('client', 'Client', a.client, { max: 120 }) + ui.champ('site', 'Site', a.site, { max: 120 }) + '</div>' +
      ui.champ('description', 'Description', a.description, { long: true, max: 2000 }) +
      (creation ? '' : ui.champ('statut', 'Statut', a.statut, { choix: Object.keys(LIBELLE).map(function (k) { return [k, LIBELLE[k]]; }) })) +
      '</div>';
  }

  function vueListe(zone, params, ctx) {
    ctx.fil([['Affaires']]);
    ctx.contexte(null);
    zone.innerHTML = ui.entete({
      surtitre: 'Bureau d\'études et chantier', titre: 'Les affaires,', accent: 'au même endroit.',
      sousTitre: 'Retrouvez chaque affaire, ses projets et son historique. Une seule source, partagée par le Bureau et le Terrain.',
      actions: ctx.peut('ecriture') ? '<button class="btn prim" type="button" id="nouvelle">' + AP2.icone('plus') + ' Nouvelle affaire</button>' : ''
    }) + '<div class="barre-outils">' + ui.recherche('filtre-affaires', 'Rechercher un code, un nom, un client, un site…') +
      ui.champ('filtre-statut', 'Statut', '', { choix: [['', 'Tous les statuts']].concat(Object.keys(LIBELLE).map(function (k) { return [k, LIBELLE[k]]; })) }).replace('class="champ"', 'class="champ" style="min-width:180px"') +
      '</div><div id="liste" style="display:grid;gap:14px"></div>';
    var liste = zone.querySelector('#liste'), toutes = [];
    var nouvelle = zone.querySelector('#nouvelle');
    if (nouvelle) nouvelle.addEventListener('click', function () {
      ui.modale({
        titre: 'Nouvelle affaire', corps: formAffaire({}, true),
        actions: [{ libelle: 'Annuler' }, { libelle: 'Créer', prim: true, fn: function (m) {
          return ctx.rpc('affaires', 'creer', ui.valeurs(m.racine)).then(function (a) { ui.toast('Affaire ' + a.code + ' créée'); ctx.aller('affaire/' + a.code); });
        } }]
      });
    });
    function peindre() {
      var f = sansAccents(zone.querySelector('#filtre-affaires').value), s = zone.querySelector('#ch-filtre-statut').value;
      var vues = toutes.filter(function (a) {
        return (!s || a.statut === s) && (!f || sansAccents([a.code, a.nom, a.client, a.site].join(' ')).indexOf(f) >= 0);
      });
      liste.innerHTML = '';
      if (!toutes.length) { liste.innerHTML = ui.vide('Aucune affaire pour l\'instant.', ctx.peut('ecriture') ? '<p class="attenue">Créez la première avec « Nouvelle affaire ».</p>' : ''); return; }
      if (!vues.length) { liste.innerHTML = ui.vide('Aucune affaire ne correspond à la recherche.'); return; }
      Object.keys(STATUTS).forEach(function (k) {
        var lot = vues.filter(function (a) { return a.statut === k; });
        if (!lot.length) return;
        liste.appendChild(ui.groupe({
          titre: STATUTS[k][1], icone: STATUTS[k][2],
          lignes: lot.map(function (a) {
            return { code: a.code, libelle: a.nom, detail: [a.client, a.site].filter(Boolean).join(' · '), href: 'affaire/' + a.code,
              valeur: '<span class="nowrap">' + a.projets + ' projet' + (a.projets > 1 ? 's' : '') + '</span><br><span class="attenue nowrap">modifiée le ' + esc(ui.jour(a.modifie && a.modifie.le)) + '</span>' };
          })
        }));
      });
    }
    zone.querySelector('#filtre-affaires').addEventListener('input', peindre);
    zone.querySelector('#ch-filtre-statut').addEventListener('change', peindre);
    function charger() {
      ui.chargement(liste);
      ctx.rpc('affaires', 'liste').then(function (aff) { toutes = aff; peindre(); }).catch(function (e) { ui.panne(liste, e, charger); });
    }
    charger();
  }

  function vueFiche(zone, params, ctx) {
    var code = params[0] || '';
    ctx.fil([['Affaires', 'affaires'], [code]]);
    var a = null, projetChoisi = null;
    function charger() {
      ui.chargement(zone);
      ctx.rpc('affaires', 'lire', { code: code }).then(function (doc) { a = doc; peindre(); }).catch(function (e) { ui.panne(zone, e, charger); });
    }
    /** Écriture avec contrôle de révision : en cas de conflit, on recharge et on prévient. */
    function ecrire(action, x) {
      x.code = a.code; x.rev = a.rev;
      return ctx.rpc('affaires', action, x).then(function (doc) { a = doc; peindre(); return doc; }, function (e) {
        if (e.code === 'CONFLIT') { ui.toast(e.message, 'nok'); charger(); return false; }
        throw e;
      });
    }
    function peindre() {
      ctx.fil([['Affaires', 'affaires'], [a.code]]);
      ctx.contexte({ titre: 'Affaire en cours', libelle: a.code + ' · ' + a.nom, hash: 'affaire/' + a.code });
      var ecr = ctx.peut('ecriture');
      if (!a.projets.some(function (p) { return p.id === projetChoisi; })) projetChoisi = a.projets[0] ? a.projets[0].id : null;
      zone.innerHTML = ui.entete({ surtitre: 'Affaire ' + a.code, titre: a.nom, accent: a.site ? '· ' + a.site : '',
        actions: ecr ? '<button class="btn" type="button" id="modifier">Modifier</button><button class="btn prim" type="button" id="ajout-projet">' + AP2.icone('plus') + ' Projet</button>' : '' }) +
        '<section class="bandeau"><div class="pastilles">' + statut(a.statut) + (a.client ? '<span class="etat e-cours" style="border-color:transparent">' + esc(a.client) + '</span>' : '') + '</div>' +
        '<h2>' + esc(a.projets.length ? a.projets.length + ' projet' + (a.projets.length > 1 ? 's' : '') : 'Aucun projet') + '</h2>' +
        (a.description ? '<p style="white-space:pre-wrap">' + esc(a.description) + '</p>' : '<p>Ajoutez une description pour situer l\'affaire (périmètre, interlocuteurs, contraintes).</p>') +
        '<div class="meta"><span>' + AP2.icone('journal') + 'Créée le ' + esc(ui.date(a.cree.le)) + '</span><span>Modifiée le ' + esc(ui.date(a.modifie.le)) + ' par ' + esc(a.modifie.par) + '</span><span class="mono">Révision ' + a.rev + '</span></div></section>' +
        '<div id="projets" style="display:grid;gap:14px"></div><div id="journal"></div>';
      var zp = zone.querySelector('#projets');
      if (a.projets.length) {
        zp.appendChild(ui.choix(a.projets.map(function (p) { return { id: p.id, titre: p.nom, detail: p.lot || 'Projet' }; }), projetChoisi, function (id) { projetChoisi = id; peindreProjet(); }));
        zp.appendChild(ui.el('<div id="projet-detail"></div>'));
        peindreProjet();
      } else {
        zp.innerHTML = ui.vide('Aucun projet dans cette affaire.', ecr ? '<p class="attenue">Un projet regroupe les automates, E/S et essais d\'un lot.</p>' : '');
      }
      var bm = zone.querySelector('#modifier');
      if (bm) bm.addEventListener('click', function () {
        ui.modale({ titre: 'Modifier l\'affaire ' + a.code, corps: formAffaire(a, false), actions: [{ libelle: 'Annuler' }, { libelle: 'Enregistrer', prim: true, fn: function (m) {
          return ecrire('modifier', { champs: ui.valeurs(m.racine) }).then(function (r) { if (r) ui.toast('Affaire enregistrée'); return r; });
        } }] });
      });
      var bp = zone.querySelector('#ajout-projet');
      if (bp) bp.addEventListener('click', function () {
        ui.modale({ titre: 'Nouveau projet', corps: '<div class="formulaire">' + ui.champ('nom', 'Nom du projet', '', { requis: true, max: 120, indice: 'ex. Traitement eaux' }) + ui.champ('lot', 'Lot', '', { max: 40, indice: 'ex. Lot 2' }) + '</div>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Ajouter', prim: true, fn: function (m) {
            return ecrire('ajouterProjet', ui.valeurs(m.racine)).then(function (r) { if (r) ui.toast('Projet ajouté'); return r; });
          } }] });
      });
      chargerJournal();
    }
    function peindreProjet() {
      var p = a.projets.filter(function (x) { return x.id === projetChoisi; })[0], el = zone.querySelector('#projet-detail');
      if (!p || !el) return;
      el.innerHTML = '';
      el.appendChild(ui.groupe({ titre: (p.lot ? p.lot + ' · ' : '') + p.nom, icone: 'automate', compteur: p.id, vide: 'Les vues du projet (automates, entrées/sorties, essais, réseau…) arrivent avec les domaines métier.', lignes: [] }));
    }
    function chargerJournal() {
      var j = zone.querySelector('#journal');
      ctx.rpc('affaires', 'journal', { code: a.code }).then(function (l) {
        j.innerHTML = '';
        j.appendChild(ui.groupe({ titre: 'Journal', icone: 'journal', lignes: l.map(function (e) {
          return { code: 'r' + e.rev, libelle: e.quoi, detail: e.par + ' · ' + ui.date(e.le) };
        }), vide: 'Journal vide.' }));
      }).catch(function (err) { ui.panne(j, err, chargerJournal); });
    }
    charger();
  }

  AP2.domaine({ id: 'affaires', vues: { affaires: vueListe, affaire: vueFiche } });
})();
