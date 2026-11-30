/* Cockpit : l'écran du matin qui centralise tout (Bureau et Terrain). Actions de tous les projets classées par
   échéance, forçages actifs, agenda de l'utilisateur, mails liés aux affaires, journal de notes, saisie rapide.
   Les données viennent du magasin (préchargées) : le Cockpit reste consultable et utilisable hors ligne ; l'agenda
   et les mails affichent alors leur dernière copie. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI;
  var RUBRIQUES = [
    ['retard', 'En retard', 'reporter'], ['aujourdhui', 'Aujourd\'hui', 'agenda'], ['debloquer', 'À débloquer', 'essais'],
    ['demain', 'Demain', 'agenda'], ['semaine', 'Cette semaine', 'agenda'], ['encours', 'En cours', 'chantier']
  ];
  var FILTRES = 'ap2:cockpit:filtres';
  var lireFiltres = function () { try { return JSON.parse(localStorage.getItem(FILTRES) || '{}'); } catch (e) { return {}; } };
  var garderFiltres = function (f) { try { localStorage.setItem(FILTRES, JSON.stringify(f)); } catch (e) { /* facultatif */ } };

  /** Projets des affaires en cours, avec leur document chantier (vide s'il n'existe pas encore). */
  function projetsSuivis() {
    var r = [];
    M.liste().filter(function (a) { return a.statut === 'en-cours'; }).forEach(function (a) {
      var doc = M.affaire(a.code);
      (doc ? doc.projets : []).forEach(function (p) {
        r.push({ code: a.code, nomAffaire: a.nom, projet: p.id, nomProjet: a.code + ' · ' + (p.lot ? p.lot + ' ' : '') + p.nom, libelle: a.code + ' · ' + (p.lot ? p.lot + ' · ' : '') + p.nom, chantier: M.chantier(a.code, p.id) || CHANTIER_.vide(a.code, p.id) });
      });
    });
    return r;
  }

  function vue(zone, params, ctx) {
    ctx.fil([['Cockpit']]);
    ctx.contexte(null);
    var f = lireFiltres();
    var jour = M.aujourdhui();
    var titreJour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    zone.innerHTML = ui.entete({ surtitre: titreJour.charAt(0).toUpperCase() + titreJour.slice(1), titre: 'Le cockpit,', accent: 'tout au même endroit.',
      sousTitre: 'Actions de tous vos projets, forçages, agenda, mails liés et notes. Fonctionne aussi sans réseau.' }) +
      '<div class="pile chiffres" id="chiffres"></div><div class="barre-outils" id="filtres"></div><div id="saisie"></div><div id="forcages"></div>' +
      '<div class="cockpit-grille"><div class="cockpit-col" id="rubriques"></div><div class="cockpit-col" id="cote">' +
      '<div id="agenda"></div><div id="mails"></div><div id="journal"></div></div></div>';

    var projets = [];
    function filtrer(p) { return !f.affaire || p.code === f.affaire; }
    function responsableOk(a) { return !f.qui || !a.responsable || a.responsable.toLowerCase() === f.qui.toLowerCase(); }

    function peindreFiltres() {
      var codes = {}, qui = {};
      projets.forEach(function (p) { codes[p.code] = p.nomAffaire; p.chantier.actions.forEach(function (a) { if (a.responsable) qui[a.responsable] = true; }); });
      zone.querySelector('#filtres').innerHTML =
        ui.champ('f-affaire', 'Affaire', f.affaire || '', { choix: [['', 'Toutes les affaires en cours']].concat(Object.keys(codes).sort().map(function (c) { return [c, c + ' · ' + codes[c]]; })) }) +
        ui.champ('f-qui', 'Responsable', f.qui || '', { choix: [['', 'Tout le monde']].concat(Object.keys(qui).sort().map(function (q) { return [q, '@' + q + ' et sans responsable']; })) });
      zone.querySelector('#ch-f-affaire').addEventListener('change', function (e) { f.affaire = e.target.value; garderFiltres(f); peindre(); });
      zone.querySelector('#ch-f-qui').addEventListener('change', function (e) { f.qui = e.target.value; garderFiltres(f); peindre(); });
    }

    function peindre() {
      projets = projetsSuivis();
      // les projets les plus chargés d'abord (choix par défaut de la saisie rapide, ordre des listes)
      var ouvertes = function (p) { return p.chantier.actions.filter(function (a) { return !a.archive && a.statut !== 'termine'; }).length; };
      var vus = projets.filter(filtrer).sort(function (a, b) { return ouvertes(b) - ouvertes(a); });
      peindreFiltres();
      // Saisie rapide : tous les projets suivis (filtrés)
      var s = zone.querySelector('#saisie'), enCours = s.querySelector('#sr-texte'), texteEnCours = enCours ? enCours.value : '';
      s.innerHTML = '';
      if (vus.length && ctx.peut('ecriture')) s.appendChild(CU.saisieRapide(vus.map(function (p) { return { code: p.code, projet: p.projet, libelle: p.libelle }; }), function () { peindre(); }));
      else if (!vus.length) s.innerHTML = ui.vide('Aucun projet en cours.', '<a class="btn" href="#affaires">Ouvrir les affaires</a>');
      if (texteEnCours && s.querySelector('#sr-texte')) s.querySelector('#sr-texte').value = texteEnCours;

      // Forçages actifs : en tête, toujours visibles
      var actifs = [];
      vus.forEach(function (p) { p.chantier.forcages.forEach(function (x) { if (!x.leve) actifs.push({ p: p, f: x }); }); });
      var zf = zone.querySelector('#forcages'); zf.innerHTML = '';
      if (actifs.length) {
        var g = ui.groupe({ titre: 'Forçages actifs', icone: 'forcage', lignes: actifs.map(function (o) {
          return { code: o.f.adresse, libelle: o.f.motif, detail: [o.p.nomProjet, o.f.automate, o.f.zone, 'posé par ' + o.f.posePar + ' le ' + ui.jour(o.f.pose.le)].filter(Boolean).join(' · '),
            valeur: ctx.peut('ecriture') ? '<button class="btn petit danger" type="button" data-lever="' + esc(o.p.code) + '|' + esc(o.p.projet) + '|' + esc(o.f.id) + '">Lever</button>' : '' };
        }) });
        g.classList.add('groupe-alerte');
        g.addEventListener('click', function (e) {
          var b = e.target.closest('[data-lever]'); if (!b) return;
          var k = b.dataset.lever.split('|'), o = actifs.filter(function (z) { return z.f.id === k[2]; })[0];
          CU.leverForcage(k[0], k[1], o.f, peindre);
        });
        g.id = 'rub-forcages';
        zf.appendChild(g);
      }

      // Rubriques par échéance
      var parEtat = {};
      RUBRIQUES.forEach(function (r) { parEtat[r[0]] = []; });
      vus.forEach(function (p) {
        CHANTIER_.trier(p.chantier.actions, jour).forEach(function (a) {
          var e = CHANTIER_.etat(a, jour);
          if (parEtat[e] && responsableOk(a)) parEtat[e].push({ code: p.code, projet: p.projet, nomProjet: p.nomProjet, action: a });
        });
      });
      var zr = zone.querySelector('#rubriques'); zr.innerHTML = '';
      var rien = true;
      RUBRIQUES.forEach(function (r) {
        var items = parEtat[r[0]];
        if (!items.length) return;
        rien = false;
        var g = ui.groupe({ titre: r[1], icone: r[2], lignes: items.map(function (it) { return CU.ligne(it, { contexte: true, ouvrir: true }); }) });
        g.id = 'rub-' + r[0];
        g.classList.add('rub-' + r[0]);
        zr.appendChild(g);
      });
      if (rien) zr.innerHTML = ui.vide(vus.length ? 'Rien d\'urgent : aucune action en retard, du jour ou de la semaine.' : 'Les actions de vos projets apparaîtront ici.');

      // Chiffres (cliquables : vont à la rubrique)
      var nb = function (k) { return parEtat[k] ? parEtat[k].length : 0; };
      var chiffres = [['retard', 'en retard', 'r'], ['aujourdhui', 'aujourd\'hui', 'a'], ['debloquer', 'à débloquer', 'v'], ['demain', 'demain', ''], ['semaine', 'cette semaine', ''], ['forcages', 'forçage' + (actifs.length > 1 ? 's' : '') + ' actif' + (actifs.length > 1 ? 's' : ''), 'r']];
      zone.querySelector('#chiffres').innerHTML = chiffres.map(function (c) {
        var n = c[0] === 'forcages' ? actifs.length : nb(c[0]);
        return '<button class="puce ' + (n ? c[2] : '') + '" type="button" data-aller="rub-' + c[0] + '"' + (n ? '' : ' disabled') + '><b>' + n + '</b> ' + esc(c[1]) + '</button>';
      }).join('');
      peindreJournal(vus);
    }

    zone.querySelector('#chiffres').addEventListener('click', function (e) {
      var b = e.target.closest('[data-aller]'); if (!b) return;
      var cible = document.getElementById(b.dataset.aller);
      if (cible) cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    CU.brancher(zone.querySelector('#rubriques'), peindre);

    /* ---- Agenda (lecture seule, propre à l'utilisateur) ---- */
    function suggestion(titre) {
      var t = String(titre || '').toUpperCase();
      for (var i = 0; i < projets.length; i++) {
        var p = projets[i], nom = String(p.libelle.split(' · ').pop() || '').toUpperCase();
        if (t.indexOf(p.code) >= 0 && (projets.filter(function (q) { return q.code === p.code; }).length === 1 || (nom.length > 3 && t.indexOf(nom) >= 0))) return i;
      }
      for (var j = 0; j < projets.length; j++) if (t.indexOf(projets[j].code) >= 0) return j;
      return -1;
    }
    function rattacheA(ev) {
      for (var i = 0; i < projets.length; i++) if (projets[i].chantier.rdv.some(function (r) { return r.eventId === ev.id && r.debut === ev.debut; })) return projets[i];
      return null;
    }
    function peindreAgenda(res) {
      var za = zone.querySelector('#agenda'); if (!za) return;   // vue quittée entre-temps
      za.innerHTML = '';
      if (!res) { za.appendChild(ui.groupe({ titre: 'Agenda', icone: 'agenda', lignes: [], vide: 'Agenda indisponible hors ligne (pas encore lu sur cet appareil).' })); return; }
      var evs = res.valeur, dues = {};
      projets.forEach(function (p) { p.chantier.actions.forEach(function (a) { if (a.echeance && a.statut !== 'termine' && !a.archive) dues[a.echeance] = (dues[a.echeance] || 0) + 1; }); });
      var jourDe = function (iso) { var d = new Date(iso); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
      var g = ui.groupe({ titre: 'Agenda · 8 jours', icone: 'agenda', compteur: res.ancienne ? 'copie du ' + ui.date(res.le) : evs.length, vide: 'Aucun rendez-vous dans les 8 prochains jours.',
        lignes: evs.map(function (ev, i) {
          var j = jourDe(ev.debut), lie = rattacheA(ev), sug = lie ? -1 : suggestion(ev.titre);
          return { code: ev.journee ? ui.jourCourt(j) : ui.jourCourt(j) + ' ' + ui.heure(ev.debut), libelle: ev.titre,
            detail: [ev.lieu, lie ? 'rattaché à ' + lie.libelle : '', dues[j] ? dues[j] + ' action' + (dues[j] > 1 ? 's' : '') + ' due' + (dues[j] > 1 ? 's' : '') + ' ce jour' : ''].filter(Boolean).join(' · '),
            valeur: lie || !ctx.peut('ecriture') ? (lie ? ui.etat('ok', 'Rattaché') : '') : '<button class="btn petit" type="button" data-rdv="' + i + '" data-sug="' + sug + '">' + AP2.icone('lien') + '<span class="txt">' + (sug >= 0 ? esc(projets[sug].code) + ' ?' : 'Rattacher') + '</span></button>' };
        }) });
      g.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rdv]'); if (!b) return;
        var ev = evs[+b.dataset.rdv];
        CU.choisirProjet('Rattacher « ' + ev.titre + ' »', projets.map(function (p) { return { code: p.code, projet: p.projet, libelle: p.libelle }; }), +b.dataset.sug, function (p) {
          return CU.appliquer(p.code, p.projet, { operation: 'rattacherRdv', evenement: ev }, 'Rendez-vous rattaché à ' + p.libelle).then(function (r) { peindre(); peindreAgenda(res); return r; });
        });
      });
      za.appendChild(g);
    }

    /* ---- Mails liés aux affaires en cours (lecture seule) ---- */
    function peindreMails(res) {
      var zm = zone.querySelector('#mails'); if (!zm) return;   // vue quittée entre-temps
      zm.innerHTML = '';
      if (!res) { zm.appendChild(ui.groupe({ titre: 'Mails liés', icone: 'mail', lignes: [], vide: 'Mails indisponibles hors ligne (pas encore lus sur cet appareil).' })); return; }
      var deja = function (m) { return projets.some(function (p) { return p.chantier.mails.some(function (x) { return x.threadId === m.threadId; }); }); };
      var mails = res.valeur.filter(function (m) { return !f.affaire || m.codes.indexOf(f.affaire) >= 0; });
      var g = ui.groupe({ titre: 'Mails liés · 14 jours', icone: 'mail', compteur: res.ancienne ? 'copie du ' + ui.date(res.le) : mails.length, vide: 'Aucun mail récent ne cite vos affaires en cours.',
        lignes: mails.map(function (m, i) {
          var lie = deja(m);
          return { code: m.codes.join(' '), libelle: m.sujet, detail: [m.de, ui.date(m.date), m.extrait.slice(0, 120)].filter(Boolean).join(' · '),
            valeur: '<span class="rang">' + (m.lien ? '<a class="btn petit discret" href="' + esc(m.lien) + '" target="_blank" rel="noopener">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a>' : '') +
              (lie ? ui.etat('ok', 'Rattaché') : ctx.peut('ecriture') ? '<button class="btn petit" type="button" data-mail="' + i + '">' + AP2.icone('lien') + '<span class="txt">Rattacher</span></button>' : '') + '</span>' };
        }) });
      g.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mail]'); if (!b) return;
        var m = mails[+b.dataset.mail], candidats = projets.filter(function (p) { return m.codes.indexOf(p.code) >= 0; });
        CU.choisirProjet('Rattacher le mail « ' + m.sujet + ' »', (candidats.length ? candidats : projets).map(function (p) { return { code: p.code, projet: p.projet, libelle: p.libelle }; }), 0, function (p) {
          return CU.appliquer(p.code, p.projet, { operation: 'rattacherMail', mail: m }, 'Mail rattaché à ' + p.libelle).then(function (r) { peindre(); peindreMails(res); return r; });
        });
      });
      zm.appendChild(g);
    }

    /* ---- Journal de notes ---- */
    function peindreJournal(vus) {
      var zj = zone.querySelector('#journal'); zj.innerHTML = '';
      var notes = [];
      vus.forEach(function (p) { p.chantier.notes.forEach(function (n) { notes.push({ p: p, n: n }); }); });
      notes.sort(function (a, b) { return String(b.n.le).localeCompare(String(a.n.le)); });
      var g = ui.groupe({ titre: 'Journal', icone: 'note', compteur: notes.length, vide: 'Aucune note.', lignes: notes.slice(0, 12).map(function (o) {
        return { code: ui.jourCourt(String(o.n.le).slice(0, 10)), libelle: o.n.texte, detail: [o.p.libelle, o.n.details, o.n.par].filter(Boolean).join(' · ') + (o.n.promu ? ' · devenue une action' : ''),
          valeur: !o.n.promu && ctx.peut('ecriture') ? '<button class="btn petit" type="button" data-promu="' + esc(o.p.code) + '|' + esc(o.p.projet) + '|' + esc(o.n.id) + '">→ Action</button>' : '' };
      }) });
      if (vus.length && ctx.peut('ecriture')) {
        var form = ui.el('<form class="corps" style="border-top:1px solid var(--bord)"><div class="barre-outils">' +
          '<label class="champ" style="flex:1 1 200px">Note rapide<input type="text" id="note-texte" placeholder="Le client demande…"></label>' +
          '<label class="champ" style="flex:1 1 160px">Projet<select id="note-projet">' + vus.map(function (p, i) { return '<option value="' + i + '">' + esc(p.libelle) + '</option>'; }).join('') + '</select></label>' +
          '<button class="btn" type="submit">' + AP2.icone('note') + ' Noter</button></div></form>');
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var t = form.querySelector('#note-texte').value, p = vus[+form.querySelector('#note-projet').value];
          if (!t.trim()) return;
          CU.appliquer(p.code, p.projet, { operation: 'noter', texte: t }, 'Note ajoutée').then(peindre, function (err) {
            ui.toast(err.message, 'nok');
            var n = document.querySelector('#note-texte'); if (n && !n.value) n.value = t;   // non enregistrée (CONFLIT…) : texte rendu
          });
        });
        g.appendChild(form);
      }
      g.addEventListener('click', function (e) {
        var b = e.target.closest('[data-promu]'); if (!b) return;
        var k = b.dataset.promu.split('|');
        CU.appliquer(k[0], k[1], { operation: 'promouvoirNote', id: k[2] }, 'Note transformée en action').then(peindre, function (err) { ui.toast(err.message, 'nok'); });
      });
      zj.appendChild(g);
    }

    // Repeindre quand les données changent (synchronisation, retour du réseau…), tant que la vue est affichée.
    var vuLe = M.etat().le;
    var arreter = M.sur(function (r) {
      if (!document.body.contains(zone.querySelector('#rubriques'))) { arreter(); return; }
      if (r.le !== vuLe) { vuLe = r.le; peindre(); }   // nouvelle copie du serveur (synchronisation, retour du réseau)
    });
    peindre();
    var codes = projets.map(function (p) { return p.code; }).filter(function (c, i, t) { return t.indexOf(c) === i; });
    M.copieLue('agenda', 'agenda', 'evenements', {}).then(peindreAgenda, function (e) { if (!zone.querySelector('#agenda')) return; zone.querySelector('#agenda').innerHTML = ''; zone.querySelector('#agenda').appendChild(ui.groupe({ titre: 'Agenda', icone: 'agenda', lignes: [], vide: e.message })); });
    M.copieLue('mails', 'mails', 'lies', { codes: codes }).then(peindreMails, function (e) { if (!zone.querySelector('#mails')) return; zone.querySelector('#mails').innerHTML = ''; zone.querySelector('#mails').appendChild(ui.groupe({ titre: 'Mails liés', icone: 'mail', lignes: [], vide: e.message })); });
  }

  AP2.domaine({ id: 'cockpit', vues: { cockpit: vue } });
})();
