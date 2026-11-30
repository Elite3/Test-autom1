/* Domaine « affaires » : liste, création, fiche d'affaire et projets. Premier domaine de bout en bout :
   il sert de modèle aux suivants (vues = fonctions (zone, params, ctx), kit AP2.ui seulement, rpc seulement). */
(function () {
  var ui = AP2.ui, esc = ui.esc;
  var STATUTS = { 'en-cours': ['cours', 'En cours'], terminee: ['ok', 'Terminée'], archivee: ['bloq', 'Archivée'] };
  var statut = function (s) { var x = STATUTS[s] || ['cours', s]; return ui.etat(x[0], x[1]); };

  function formAffaire(a, creation) {
    return '<div class="formulaire">' +
      (creation ? ui.champ('code', 'Code de l\'affaire', '', { requis: true, max: 31, indice: 'ex. 24-117' }) : '') +
      ui.champ('nom', 'Nom', a.nom, { requis: true, max: 120, indice: 'ex. Station d\'épuration Lyon-Sud' }) +
      '<div class="deux-col">' + ui.champ('client', 'Client', a.client, { max: 120 }) + ui.champ('site', 'Site', a.site, { max: 120 }) + '</div>' +
      ui.champ('description', 'Description', a.description, { long: true, max: 2000 }) +
      (creation ? '' : ui.champ('statut', 'Statut', a.statut, { choix: Object.keys(STATUTS).map(function (k) { return [k, STATUTS[k][1]]; }) })) +
      '</div>';
  }

  function vueListe(zone, params, ctx) {
    ctx.fil([['Affaires']]);
    zone.innerHTML = '<div class="vue zone" style="padding:0"><div class="titre-vue"><h1>Affaires</h1><div class="rang">' +
      '<input class="filtre" type="search" id="filtre-affaires" placeholder="Filtrer (code, nom, client, site)" aria-label="Filtrer les affaires">' +
      (ctx.peut('ecriture') ? '<button class="btn prim" type="button" id="nouvelle">Nouvelle affaire</button>' : '') +
      '</div></div><div id="liste"></div></div>';
    var liste = zone.querySelector('#liste');
    var nouvelle = zone.querySelector('#nouvelle');
    if (nouvelle) nouvelle.addEventListener('click', function () {
      ui.modale({
        titre: 'Nouvelle affaire', corps: formAffaire({}, true),
        actions: [{ libelle: 'Annuler' }, { libelle: 'Créer', prim: true, fn: function (m) {
          var v = ui.valeurs(m.racine);
          return ctx.rpc('affaires', 'creer', v).then(function (a) { ui.toast('Affaire ' + a.code + ' créée'); ctx.aller('affaire/' + a.code); });
        } }]
      });
    });
    function charger() {
      ui.chargement(liste);
      ctx.rpc('affaires', 'liste').then(function (aff) {
        if (!aff.length) {
          liste.innerHTML = ui.vide('Aucune affaire pour l\'instant.', ctx.peut('ecriture') ? '<p class="attenue">Créez la première avec « Nouvelle affaire ».</p>' : '');
          return;
        }
        var t = ui.tableau({
          colonnes: [
            { cle: 'code', titre: 'Code', rendu: function (a) { return '<span class="mono" style="color:var(--lien);font-weight:600">' + esc(a.code) + '</span>'; } },
            { cle: 'nom', titre: 'Nom' },
            { cle: 'client', titre: 'Client' },
            { cle: 'site', titre: 'Site' },
            { cle: 'projets', titre: 'Projets', mono: true },
            { cle: 'statut', titre: 'Statut', texte: function (a) { return (STATUTS[a.statut] || [0, a.statut])[1]; }, rendu: function (a) { return statut(a.statut); } },
            { cle: 'modifie', titre: 'Modifiée', texte: function (a) { return a.modifie && a.modifie.le || ''; }, rendu: function (a) { return '<span class="attenue">' + esc(ui.date(a.modifie && a.modifie.le)) + '</span>'; } }
          ],
          lignes: aff, vide: 'Aucune affaire ne correspond au filtre.',
          surClic: function (a) { ctx.aller('affaire/' + a.code); }
        });
        liste.innerHTML = '';
        var carte = ui.el('<section class="carte"><header>' + aff.length + ' affaire' + (aff.length > 1 ? 's' : '') + '</header></section>');
        carte.appendChild(t.racine);
        liste.appendChild(carte);
        zone.querySelector('#filtre-affaires').addEventListener('input', function (e) { t.filtrer(e.target.value); });
      }).catch(function (e) { ui.panne(liste, e, charger); });
    }
    charger();
  }

  function vueFiche(zone, params, ctx) {
    var code = params[0] || '';
    ctx.fil([['Affaires', 'affaires'], [code]]);
    var a = null;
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
      ctx.fil([['Affaires', 'affaires'], [a.code + ' ' + a.nom]]);
      var ecr = ctx.peut('ecriture');
      zone.innerHTML = '<div class="vue zone" style="padding:0">' +
        '<div class="titre-vue"><h1><span class="mono">' + esc(a.code) + '</span> ' + esc(a.nom) + '</h1><div class="rang">' + statut(a.statut) +
        (ecr ? '<button class="btn" type="button" id="modifier">Modifier</button>' : '') + '</div></div>' +
        '<div class="deux-col" style="align-items:start">' +
        '<section class="carte"><header>Fiche</header><dl class="fiche-def">' +
        '<dt>Client</dt><dd>' + (esc(a.client) || '—') + '</dd><dt>Site</dt><dd>' + (esc(a.site) || '—') + '</dd>' +
        '<dt>Créée</dt><dd>' + esc(ui.date(a.cree.le)) + ' · ' + esc(a.cree.par) + '</dd>' +
        '<dt>Modifiée</dt><dd>' + esc(ui.date(a.modifie.le)) + ' · ' + esc(a.modifie.par) + '</dd>' +
        '<dt>Révision</dt><dd class="mono">' + a.rev + '</dd></dl>' +
        (a.description ? '<p style="padding:0 12px 12px;margin:0;white-space:pre-wrap">' + esc(a.description) + '</p>' : '') + '</section>' +
        '<section class="carte"><header>Projets ' + (ecr ? '<button class="btn" type="button" id="ajout-projet">Ajouter un projet</button>' : '') + '</header>' +
        (a.projets.length ? '<div class="liste" style="display:grid;gap:8px;padding:10px 12px">' + a.projets.map(function (p) {
          return '<div class="ligne"><span class="prj">' + esc(p.lot || 'Projet') + '</span><b>' + esc(p.nom) + '</b><span class="attenue mono">' + esc(p.id) + '</span></div>';
        }).join('') + '</div>' : ui.vide('Aucun projet dans cette affaire.')) + '</section>' +
        '</div>' +
        '<section class="carte"><header>Journal <button class="btn discret" type="button" id="voir-journal">Afficher</button></header><div id="journal"></div></section>' +
        '</div>';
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
      zone.querySelector('#voir-journal').addEventListener('click', function (e) {
        var j = zone.querySelector('#journal');
        e.target.hidden = true;
        ui.chargement(j);
        ctx.rpc('affaires', 'journal', { code: a.code }).then(function (l) {
          j.innerHTML = '';
          j.appendChild(ui.tableau({ colonnes: [{ cle: 'rev', titre: 'Rév.', mono: true }, { cle: 'le', titre: 'Quand', rendu: function (x) { return esc(ui.date(x.le)); } }, { cle: 'par', titre: 'Qui' }, { cle: 'quoi', titre: 'Quoi' }], lignes: l, vide: 'Journal vide.' }).racine);
        }).catch(function (err) { ui.panne(j, err); });
      });
    }
    charger();
  }

  AP2.domaine({ id: 'affaires', vues: { affaires: vueListe, affaire: vueFiche } });
})();
