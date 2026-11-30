/* Suivi chantier : la liste des chantiers en cours, puis l'écran d'un projet (actions, journal de bord,
   forçages, rendez-vous et mails rattachés, archives). Même règles que le Cockpit (CHANTIER_), écriture par
   le magasin : tout marche hors ligne. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI;

  function vueListe(zone, params, ctx) {
    ctx.fil([['Suivi chantier']]);
    ctx.contexte(null);
    var jour = M.aujourdhui();
    zone.innerHTML = ui.entete({ surtitre: 'Terrain', titre: 'Suivi chantier,', accent: 'projet par projet.', sousTitre: 'Choisissez un projet pour voir ses actions, son journal, ses forçages, ses rendez-vous et ses mails.' }) + '<div id="liste" style="display:grid;gap:14px"></div>';
    var liste = zone.querySelector('#liste');
    function peindre() {
      var aff = M.liste().filter(function (a) { return a.statut === 'en-cours'; });
      liste.innerHTML = '';
      if (!aff.length) { liste.innerHTML = ui.vide('Aucune affaire en cours.', '<a class="btn" href="#affaires">Ouvrir les affaires</a>'); return; }
      aff.forEach(function (a) {
        var doc = M.affaire(a.code), projets = doc ? doc.projets : [];
        liste.appendChild(ui.groupe({ titre: a.code + ' · ' + a.nom, icone: 'chantier', compteur: projets.length + ' projet' + (projets.length > 1 ? 's' : ''),
          vide: doc ? 'Aucun projet : ajoutez-en un depuis la fiche de l\'affaire.' : 'Affaire non chargée sur cet appareil.',
          lignes: projets.map(function (p) {
            var c = M.chantier(a.code, p.id) || CHANTIER_.vide(a.code, p.id);
            var actives = CHANTIER_.trier(c.actions, jour).filter(function (x) { return x.statut !== 'termine'; });
            var retard = actives.filter(function (x) { return CHANTIER_.etat(x, jour) === 'retard'; }).length;
            var forc = c.forcages.filter(function (x) { return !x.leve; }).length;
            return { code: p.lot || 'Projet', libelle: p.nom, href: 'chantier/' + a.code + '/' + p.id,
              detail: actives.length + ' action' + (actives.length > 1 ? 's' : '') + ' ouverte' + (actives.length > 1 ? 's' : '') + (c.notes.length ? ' · ' + c.notes.length + ' note' + (c.notes.length > 1 ? 's' : '') : ''),
              valeur: (retard ? ui.etat('nok', retard + ' en retard') + ' ' : '') + (forc ? ui.etat('nok', forc + ' forçage' + (forc > 1 ? 's' : '')) : '') };
          }) }));
      });
    }
    peindre();
  }

  function vueProjet(zone, params, ctx) {
    var code = params[0] || '', projet = params[1] || '', onglet = 'actions';
    var aff = M.affaire(code), p = aff && aff.projets.filter(function (x) { return x.id === projet; })[0];
    if (!p) { ctx.fil([['Suivi chantier', 'chantiers'], [code]]); zone.innerHTML = ui.vide('Projet introuvable sur cet appareil.', '<a class="btn" href="#chantiers">Suivi chantier</a>'); return; }
    var libelle = (p.lot ? p.lot + ' · ' : '') + p.nom;
    ctx.fil([['Suivi chantier', 'chantiers'], [code, 'affaire/' + code], [p.nom]]);
    ctx.contexte({ titre: 'Chantier en cours', libelle: code + ' · ' + libelle, hash: 'chantier/' + code + '/' + projet });
    var doc = M.chantier(code, projet) || CHANTIER_.vide(code, projet);

    zone.innerHTML = ui.entete({ surtitre: 'Suivi chantier · ' + code + ' ' + aff.nom, titre: p.nom, accent: p.lot ? '· ' + p.lot : '' ,
      actions: ctx.peut('ecriture') ? '<button class="btn" type="button" id="poser-forcage">' + AP2.icone('forcage') + ' Poser un forçage</button>' : '' }) +
      '<div class="pile chiffres" id="chiffres"></div><div id="saisie"></div><div class="onglets" role="tablist" id="onglets"></div><div id="contenu" style="display:grid;gap:14px"></div>';
    if (ctx.peut('ecriture')) zone.querySelector('#saisie').appendChild(CU.saisieRapide([{ code: code, projet: projet, libelle: libelle }], function () { recharger(); }));
    var bf = zone.querySelector('#poser-forcage');
    if (bf) bf.addEventListener('click', function () { CU.poserForcage(code, projet, function () { onglet = 'forcages'; recharger(); }); });

    function recharger() { doc = M.chantier(code, projet) || doc; peindre(); }

    function peindre() {
      var jour = M.aujourdhui(), actives = doc.actions.filter(function (a) { return !a.archive; });
      var ouvertes = actives.filter(function (a) { return a.type !== 'info' && a.statut !== 'termine'; });
      var n = function (e) { return ouvertes.filter(function (a) { return CHANTIER_.etat(a, jour) === e; }).length; };
      var forc = doc.forcages.filter(function (f) { return !f.leve; }).length;
      zone.querySelector('#chiffres').innerHTML = [[ouvertes.length, 'ouvertes', ''], [n('retard'), 'en retard', 'r'], [n('debloquer'), 'à valider', 'v'],
        [actives.filter(function (a) { return a.type !== 'info' && a.statut === 'termine'; }).length, 'terminées', ''], [forc, 'forçage' + (forc > 1 ? 's' : '') + ' actif' + (forc > 1 ? 's' : ''), 'r']]
        .map(function (c) { return '<span class="puce ' + (c[0] ? c[2] : '') + '"><b>' + c[0] + '</b> ' + esc(c[1]) + '</span>'; }).join('') + (doc._local ? ui.etat('res', 'En attente de synchronisation') : '');
      var ONGLETS = [['actions', 'Actions'], ['journal', 'Journal de bord'], ['forcages', 'Forçages'], ['liens', 'Rendez-vous et mails'], ['archives', 'Archives']];
      zone.querySelector('#onglets').innerHTML = ONGLETS.map(function (o) { return '<button role="tab" type="button" data-onglet="' + o[0] + '" aria-selected="' + (o[0] === onglet) + '">' + esc(o[1]) + '</button>'; }).join('');
      var z = zone.querySelector('#contenu'); z.innerHTML = '';
      ({ actions: peindreActions, journal: peindreJournal, forcages: peindreForcages, liens: peindreLiens, archives: peindreArchives })[onglet](z, jour);
    }

    function peindreActions(z, jour) {
      var triees = CHANTIER_.trier(doc.actions, jour).filter(function (a) { return a.type !== 'info'; });
      var GROUPES = [['retard', 'En retard', 'reporter'], ['encours', 'En cours', 'chantier'], ['debloquer', 'À valider', 'essais'], ['aujourdhui', 'Aujourd\'hui', 'agenda'], ['demain', 'Demain', 'agenda'],
        ['semaine', 'Cette semaine', 'agenda'], ['plustard', 'Plus tard', 'agenda'], ['sans', 'Sans échéance', 'dossier'], ['termine', 'Terminées', 'fait']];
      var opts = { statut: true, complet: ctx.peut('ecriture') };
      var rien = true;
      GROUPES.forEach(function (g) {
        var items = triees.filter(function (a) { return CHANTIER_.etat(a, jour) === g[0]; });
        if (!items.length) return;
        rien = false;
        var el = ui.groupe({ titre: g[1], icone: g[2], lignes: items.map(function (a) { return CU.ligne({ code: code, projet: projet, nomProjet: libelle, action: a }, opts); }) });
        el.classList.add('rub-' + g[0]);
        z.appendChild(el);
      });
      if (rien) z.innerHTML = ui.vide('Aucune action. Utilisez la saisie rapide ci-dessus.');
      if (ctx.peut('ecriture') && triees.some(function (a) { return a.statut === 'termine'; })) {
        var b = ui.el('<div class="rang"><button class="btn" type="button">Archiver les actions terminées</button><span class="attenue">Elles sortent du suivi et restent consultables dans Archives.</span></div>');
        b.querySelector('button').addEventListener('click', function () { CU.appliquer(code, projet, { operation: 'archiverTermines' }, 'Actions terminées archivées').then(recharger, function (e) { ui.toast(e.message, 'nok'); }); });
        z.appendChild(b);
      }
    }

    function peindreJournal(z) {
      var entrees = doc.actions.filter(function (a) { return a.type === 'info'; }).map(function (a) { return { le: a.cree.le, texte: a.texte, par: a.cree.par, genre: 'Info' }; })
        .concat(doc.notes.map(function (n) { return { le: n.le, texte: n.texte, details: n.details, par: n.par, genre: 'Note', note: n }; }))
        .sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); });
      var g = ui.groupe({ titre: 'Journal de bord', icone: 'note', vide: 'Aucune info ni note. Saisissez « /i … » pour une info.', lignes: entrees.map(function (e) {
        return { code: e.genre, libelle: e.texte, detail: [e.details, e.par, ui.date(e.le)].filter(Boolean).join(' · ') + (e.note && e.note.promu ? ' · devenue une action' : ''),
          valeur: e.note && !e.note.promu && ctx.peut('ecriture') ? '<button class="btn petit" type="button" data-promu="' + esc(e.note.id) + '">→ Action</button>' : '' };
      }) });
      g.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-promu]'); if (!b) return;
        CU.appliquer(code, projet, { operation: 'promouvoirNote', id: b.dataset.promu }, 'Note transformée en action').then(recharger, function (e) { ui.toast(e.message, 'nok'); });
      });
      if (ctx.peut('ecriture')) {
        var form = ui.el('<form class="corps" style="border-top:1px solid var(--bord)"><div class="barre-outils"><label class="champ" style="flex:1 1 220px">Note<input type="text" id="jn-texte"></label><label class="champ" style="flex:1 1 220px">Détails<input type="text" id="jn-details"></label><button class="btn" type="submit">' + AP2.icone('note') + ' Noter</button></div></form>');
        form.addEventListener('submit', function (ev) {
          ev.preventDefault();
          CU.appliquer(code, projet, { operation: 'noter', texte: form.querySelector('#jn-texte').value, details: form.querySelector('#jn-details').value }, 'Note ajoutée').then(recharger, function (e) { ui.toast(e.message, 'nok'); });
        });
        g.appendChild(form);
      }
      z.appendChild(g);
    }

    function peindreForcages(z) {
      var actifs = doc.forcages.filter(function (f) { return !f.leve; }), leves = doc.forcages.filter(function (f) { return f.leve; });
      var ligne = function (f) {
        return { code: f.adresse, libelle: f.motif, detail: [f.type, f.automate, f.zone, f.valeur ? 'valeur ' + f.valeur : '', 'posé par ' + f.posePar + ' le ' + ui.date(f.pose.le), f.leve ? 'levé par ' + f.leve.par + ' le ' + ui.date(f.leve.le) + (f.leve.commentaire ? ' (' + f.leve.commentaire + ')' : '') : ''].filter(Boolean).join(' · '),
          valeur: !f.leve && ctx.peut('ecriture') ? '<button class="btn petit danger" type="button" data-lever="' + esc(f.id) + '">Lever</button>' : (f.leve ? ui.etat('ok', 'Levé') : '') };
      };
      var g = ui.groupe({ titre: 'Forçages actifs', icone: 'forcage', vide: 'Aucun forçage actif.', lignes: actifs.map(ligne) });
      if (actifs.length) g.classList.add('groupe-alerte');
      g.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-lever]'); if (!b) return;
        CU.leverForcage(code, projet, doc.forcages.filter(function (f) { return f.id === b.dataset.lever; })[0], recharger);
      });
      z.appendChild(g);
      if (leves.length) z.appendChild(ui.groupe({ titre: 'Registre (levés)', icone: 'documents', lignes: leves.map(ligne) }));
    }

    function peindreLiens(z) {
      var detacher = function (op, id, quoi) { return CU.appliquer(code, projet, { operation: op, id: id }, quoi).then(recharger, function (e) { ui.toast(e.message, 'nok'); }); };
      var gr = ui.groupe({ titre: 'Rendez-vous rattachés', icone: 'agenda', vide: 'Aucun rendez-vous. Rattachez-les depuis l\'agenda du Cockpit.', lignes: doc.rdv.slice().sort(function (a, b) { return a.debut.localeCompare(b.debut); }).map(function (r) {
        return { code: ui.jourCourt(r.debut.slice(0, 10)) + (r.journee ? '' : ' ' + ui.heure(r.debut)), libelle: r.titre, detail: [r.lieu, 'rattaché par ' + r.rattache.par].filter(Boolean).join(' · '),
          valeur: ctx.peut('ecriture') ? '<button class="btn petit discret" type="button" data-detacher-rdv="' + esc(r.id) + '">Détacher</button>' : '' };
      }) });
      var gm = ui.groupe({ titre: 'Mails rattachés', icone: 'mail', vide: 'Aucun mail. Rattachez-les depuis les mails liés du Cockpit.', lignes: doc.mails.map(function (m) {
        return { code: ui.jour(m.date), libelle: m.sujet, detail: [m.de, m.extrait.slice(0, 140)].filter(Boolean).join(' · '),
          valeur: '<span class="rang">' + (m.lien ? '<a class="btn petit discret" href="' + esc(m.lien) + '" target="_blank" rel="noopener">Ouvrir</a>' : '') + (ctx.peut('ecriture') ? '<button class="btn petit discret" type="button" data-detacher-mail="' + esc(m.id) + '">Détacher</button>' : '') + '</span>' };
      }) });
      gr.addEventListener('click', function (ev) { var r = ev.target.closest('[data-detacher-rdv]'); if (r) detacher('detacherRdv', r.dataset.detacherRdv, 'Rendez-vous détaché'); });
      gm.addEventListener('click', function (ev) { var m = ev.target.closest('[data-detacher-mail]'); if (m) detacher('detacherMail', m.dataset.detacherMail, 'Mail détaché'); });
      z.appendChild(gr); z.appendChild(gm);
    }

    function peindreArchives(z) {
      var arch = doc.actions.filter(function (a) { return a.archive; });
      z.appendChild(ui.groupe({ titre: 'Actions archivées', icone: 'documents', vide: 'Aucune action archivée.', lignes: arch.map(function (a) {
        return { code: a.termine ? ui.jour(a.termine.le) : '', libelle: a.texte, detail: [a.responsable ? '@' + a.responsable : '', a.termine ? 'terminée par ' + a.termine.par : '', 'archivée le ' + ui.jour(a.archive.le)].filter(Boolean).join(' · ') };
      }) }));
    }

    zone.querySelector('#onglets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-onglet]'); if (!b) return;
      onglet = b.dataset.onglet; peindre();
    });
    CU.brancher(zone.querySelector('#contenu'), recharger);
    var vuLe = M.etat().le;
    var arreter = M.sur(function (r) {
      if (!document.body.contains(zone.querySelector('#contenu'))) { arreter(); return; }
      if (r.le !== vuLe) { vuLe = r.le; recharger(); }
    });
    peindre();
    M.lireChantier(code, projet).then(function (d) { if (d.rev !== doc.rev || !!d._local !== !!doc._local) { doc = d; peindre(); } }).catch(function () { /* copie locale affichée */ });
  }

  AP2.domaine({ id: 'chantier', vues: { chantiers: vueListe, chantier: vueProjet } });
})();
