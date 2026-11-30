/* Domaine « affaires » : liste, création, fiche d'affaire et projets. Premier domaine de bout en bout :
   il sert de modèle aux suivants (vues = fonctions (zone, params, ctx), kit AP2.ui seulement, rpc seulement). */
(function () {
  var ui = AP2.ui, esc = ui.esc;
  var STATUTS = { 'en-cours': ['cours', 'En cours', 'chantier'], terminee: ['ok', 'Terminées', 'essais'], archivee: ['bloq', 'Archivées', 'documents'] };
  var LIBELLE = { 'en-cours': 'En cours', terminee: 'Terminée', archivee: 'Archivée' };
  var statut = function (s) { var x = STATUTS[s] || ['cours']; return ui.etat(x[0], LIBELLE[s] || s); };
  var sansAccents = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  /* Projections locales (saisie hors ligne) : même règles de base que le serveur, qui reste seul juge à la
     synchronisation. La révision n'est jamais modifiée ici : c'est celle que l'utilisateur avait sous les yeux. */
  var M = AP2.magasin;
  var maintenant = function (moi) { return { par: moi, le: new Date().toISOString() }; };
  var texte = function (v, nom, max, obligatoire) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (obligatoire && !t) throw new Error('Le champ « ' + nom + ' » est obligatoire.');
    if (t.length > max) throw new Error('Le champ « ' + nom + ' » dépasse ' + max + ' caractères.');
    return t;
  };
  M.projeter('creer', function (doc, x, moi) {
    if (doc) throw new Error('Une affaire ' + x.code + ' existe déjà.');
    if (!/^[A-Z0-9][A-Z0-9._-]{1,30}$/.test(x.code)) throw new Error('Code d\'affaire invalide : 2 à 31 caractères, lettres, chiffres, point, tiret ou souligné (ex. 24-117).');
    var m = maintenant(moi);
    return { format: 'autopilot2-affaire', version: 1, rev: 0, code: x.code, nom: texte(x.nom, 'nom', 120, true), client: texte(x.client, 'client', 120), site: texte(x.site, 'site', 120),
      description: texte(x.description, 'description', 2000), statut: 'en-cours', projets: [], cree: m, modifie: m, _local: true };
  }, function (x) { return 'Création de l\'affaire'; });
  M.projeter('modifier', function (doc, x, moi) {
    if (!doc) throw new Error('Affaire non chargée sur cet appareil.');
    var max = { nom: 120, client: 120, site: 120, description: 2000 };
    Object.keys(x.champs || {}).forEach(function (k) {
      if (k === 'statut') { if (!LIBELLE[x.champs.statut]) throw new Error('Statut invalide.'); doc.statut = x.champs.statut; }
      else if (max[k]) doc[k] = texte(x.champs[k], k, max[k], k === 'nom');
    });
    doc.modifie = maintenant(moi); doc._local = true;
    return doc;
  }, function (x) { return 'Modification : ' + Object.keys(x.champs || {}).join(', '); });
  M.projeter('ajouterProjet', function (doc, x, moi) {
    if (!doc) throw new Error('Affaire non chargée sur cet appareil.');
    var nom = texte(x.nom, 'nom du projet', 120, true);
    if (doc.projets.some(function (p) { return p.nom.toLowerCase() === nom.toLowerCase(); })) throw new Error('Un projet « ' + nom + ' » existe déjà dans cette affaire.');
    doc.projets.push({ id: 'prj-' + x.op.replace(/^op-/, ''), nom: nom, lot: texte(x.lot, 'lot', 40) });   // même id que le serveur
    doc.modifie = maintenant(moi); doc._local = true;
    return doc;
  }, function (x) { return 'Ajout du projet ' + x.nom; });

  var attente = function (d) { return d && (d._local || d.local) ? ui.etat('res', 'En attente de synchronisation') : ''; };
  var annonce = function (d, texteOk) { ui.toast(d && d._local ? texteOk + ' sur cet appareil : envoi au retour du réseau' : texteOk, d && d._local ? 'info' : 'ok'); };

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
          return M.ecrire('creer', ui.valeurs(m.racine)).then(function (a) { annonce(a, 'Affaire ' + a.code + ' créée'); ctx.aller('affaire/' + a.code); });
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
              valeur: attente(a) + (a.local ? '<br>' : '') + '<span class="nowrap">' + a.projets + ' projet' + (a.projets > 1 ? 's' : '') + '</span><br><span class="attenue nowrap">modifiée le ' + esc(ui.jour(a.modifie && a.modifie.le)) + '</span>' };
          })
        }));
      });
    }
    zone.querySelector('#filtre-affaires').addEventListener('input', peindre);
    zone.querySelector('#ch-filtre-statut').addEventListener('change', peindre);
    // La liste vient du magasin (préchargée) et se repeint à chaque changement tant que la vue est affichée.
    function maj() { if (!document.body.contains(liste)) { arreter(); return; } toutes = M.liste(); if (M.estCharge() || toutes.length) peindre(); }
    var arreter = M.sur(maj);
    if (M.estCharge()) maj(); else ui.chargement(liste, 'Chargement des affaires…');
  }

  function vueFiche(zone, params, ctx) {
    var code = params[0] || '';
    ctx.fil([['Affaires', 'affaires'], [code]]);
    var a = null, projetChoisi = null;
    function charger() {
      var copieLocale = M.affaire(code);
      if (copieLocale) { a = copieLocale; peindre(); } else ui.chargement(zone);
      M.lireAffaire(code).then(function (doc) { if (!a || doc.rev !== a.rev || doc._local !== a._local) { a = doc; peindre(); } })
        .catch(function (e) { if (!a) ui.panne(zone, e, charger); });
    }
    /** Écriture avec contrôle de révision (en ligne) ou mise en file (hors ligne). */
    function ecrire(action, x) {
      x.code = a.code; x.rev = a.rev;
      return M.ecrire(action, x).then(function (doc) { a = doc; peindre(); return doc; }, function (e) {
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
        '<section class="bandeau"><div class="pastilles">' + statut(a.statut) + attente(a) + (a.client ? '<span class="etat e-cours" style="border-color:transparent">' + esc(a.client) + '</span>' : '') + '</div>' +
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
          // N'envoyer que les champs réellement changés : un renvoi après conflit ne touche pas aux autres.
          var v = ui.valeurs(m.racine), champs = {};
          Object.keys(v).forEach(function (k) { if (String(v[k]).trim() !== String(a[k] === undefined || a[k] === null ? '' : a[k])) champs[k] = v[k]; });
          if (!Object.keys(champs).length) { ui.toast('Aucune modification', 'info'); return true; }
          return ecrire('modifier', { champs: champs }).then(function (r) { if (r) annonce(r, 'Affaire enregistrée'); return r; });
        } }] });
      });
      var bp = zone.querySelector('#ajout-projet');
      if (bp) bp.addEventListener('click', function () {
        ui.modale({ titre: 'Nouveau projet', corps: '<div class="formulaire">' + ui.champ('nom', 'Nom du projet', '', { requis: true, max: 120, indice: 'ex. Traitement eaux' }) + ui.champ('lot', 'Lot', '', { max: 40, indice: 'ex. Lot 2' }) + '</div>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Ajouter', prim: true, fn: function (m) {
            return ecrire('ajouterProjet', ui.valeurs(m.racine)).then(function (r) { if (r) annonce(r, 'Projet ajouté'); return r; });
          } }] });
      });
      chargerJournal();
    }
    function peindreProjet() {
      var p = a.projets.filter(function (x) { return x.id === projetChoisi; })[0], el = zone.querySelector('#projet-detail');
      if (!p || !el) return;
      el.innerHTML = '';
      var c = M.chantier(a.code, p.id), jour = M.aujourdhui();
      var ouvertes = c ? c.actions.filter(function (x) { return !x.archive && x.type !== 'info' && x.statut !== 'termine'; }) : [];
      var retard = ouvertes.filter(function (x) { return CHANTIER_.etat(x, jour) === 'retard'; }).length;
      el.appendChild(ui.groupe({ titre: (p.lot ? p.lot + ' · ' : '') + p.nom, icone: 'automate', compteur: p.id, lignes: [
        { code: 'Chantier', libelle: 'Suivi chantier', href: 'chantier/' + a.code + '/' + p.id, detail: ouvertes.length + ' action' + (ouvertes.length > 1 ? 's' : '') + ' ouverte' + (ouvertes.length > 1 ? 's' : '') + (c && c.forcages.some(function (f) { return !f.leve; }) ? ' · forçage actif' : ''), valeur: retard ? ui.etat('nok', retard + ' en retard') : '' },
        { code: 'Bientôt', libelle: 'Automates, entrées/sorties, essais, réseau…', detail: 'Ces vues du projet arrivent avec les domaines métier.' }
      ] }));
    }
    function chargerJournal() {
      var j = zone.querySelector('#journal');
      if (!M.etat().enLigne) { j.innerHTML = ''; j.appendChild(ui.groupe({ titre: 'Journal', icone: 'journal', lignes: [], vide: 'Le journal se consulte avec le réseau.' })); return; }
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
