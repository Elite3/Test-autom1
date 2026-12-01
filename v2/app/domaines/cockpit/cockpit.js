/* Cockpit : l'écran « quoi faire maintenant » (Bureau et Terrain), déroulé de la v19 (AT_Suivi ckPoser_) :
   « 🖨 Ma journée » (feuille de route du jour, noyau/journee.js), bandeau (date, retards, prochain rendez-vous), forçages actifs et « ＋ Poser un shunt », 7 indicateurs, puis deux
   colonnes : filtre « Lignes », rubriques par échéance regroupées par projet, « ⚠ À surveiller » ; Journal, Agenda.
   L'affaire choisie sous la barre (« 🗂 Affaire », commune avec le Suivi chantier : ctx.affaire) ne garde que ses projets,
   comme en v19 (synVus_). Ajouts v2 (ARCHITECTURE § 11) : saisie rapide, rubrique « En cours » (actions en cours non datées,
   en retard ou lointaines : les autres sont rangées par échéance, comme en v19), mails liés.
   Les données viennent du magasin (préchargées) : le Cockpit reste consultable et utilisable hors ligne ; l'agenda
   et les mails affichent alors leur dernière copie. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, CU = AP2.chantierUI;
  var RUBRIQUES = [
    ['retard', 'En retard', 'reporter'], ['aujourdhui', 'Aujourd\'hui', 'agenda'], ['debloquer', 'À débloquer', 'essais'],
    ['demain', 'Demain', 'agenda'], ['semaine', 'Cette semaine', 'agenda'], ['encours', 'En cours', 'chantier']
  ];
  var SURV_MAX = 5;   // « À surveiller » : au-delà, la liste est repliée (v19 CK_SURV_MAX)
  // Filtre « Lignes » : mémoire commune avec « 🖨 Ma journée » (AP2.journee.qui, clé ap2:journee:qui ; v19 MJ_CLE_QUI)

  /** « lundi 30 novembre 2026 » (v19 apJourLong_). */
  var jourLong = function (j) { return JOURNEE_.jourLong(j); };
  var jjmm = function (j) { return j ? String(j).slice(8, 10) + '/' + String(j).slice(5, 7) : ''; };
  /** Jour local 'AAAA-MM-JJ' d'une date ISO. */
  function jourDe(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  /** « le 28/10 08:15 (2 j) » : jour et heure locaux, ancienneté en jours (v19 ckQuand_). */
  function quandDepuis(iso, jour) {
    var j = jourDe(iso); if (!j) return '';
    var n = Math.round((Date.parse(jour + 'T12:00:00Z') - Date.parse(j + 'T12:00:00Z')) / 864e5);
    return 'le ' + jjmm(j) + ' ' + ui.heure(iso) + (n > 0 ? ' (' + n + ' j)' : n === 0 ? ' (aujourd\'hui)' : '');
  }

  /** Projets des affaires en cours, avec leur document chantier (vide s'il n'existe pas encore). */
  function projetsSuivis() {
    var r = [];
    M.liste().filter(function (a) { return a.statut === 'en-cours'; }).forEach(function (a) {
      var doc = M.affaire(a.code);
      AFFAIRES_.projetsActifs(doc).forEach(function (p) {   // projets archivés (🗑) exclus
        r.push({ code: a.code, nomAffaire: a.nom, projet: p.id, cle: a.code + '/' + p.id, nom: p.nom, nomProjet: a.code + ' · ' + p.nom, libelle: a.code + ' · ' + p.nom, chantier: M.chantier(a.code, p.id) || CHANTIER_.vide(a.code, p.id),
          interventions: M.document('interventions', a.code, p.id), essais: M.document('essais', a.code, p.id) });   // copies de l'appareil (lecture seule) ; null si pas chargées
      });
    });
    return r;
  }

  function vue(zone, params, ctx) {
    ctx.fil([['Cockpit']]);
    ctx.contexte(null);
    var jour = M.aujourdhui(), ecr = ctx.peut('ecriture');
    var saisie = {}, etats = {};                // formulaires : texte tapé (gardé d'une repeinture à l'autre), messages
    var formShunt = false, origine = null, rdvOuvert = '', survDeplie = false;
    var reporter = { cle: '' };                  // panneau « Reporter » ouvert, gardé d'une repeinture à l'autre (v19 _ckReport)
    var agenda = null, agendaErreur = '', mails = null, mailsErreur = '';
    var projets = [], vus = [], parEtat = {}, gestesRdv = [];
    zone.innerHTML = '<div class="cockpit">' + ui.entete({ surtitre: jourLong(jour), titre: 'Cockpit', accent: '— quoi faire maintenant', actions: '<button class="btn" type="button" data-journee title="La feuille de route du jour, à imprimer">🖨 Ma journée</button><span class="pile" id="bandeau"></span>' }) +
      '<div id="forcages"></div><div class="pile chiffres" id="chiffres" role="group" aria-label="Indicateurs des projets"></div>' +
      '<div class="cockpit-grille"><div class="cockpit-col" id="gauche"><div class="barre-outils" id="filtres"></div><div id="saisie"></div><div id="rubriques"></div><div id="surveiller"></div></div>' +
      '<div class="cockpit-col" id="cote"><div id="journal"></div><div id="agenda"></div><div id="mails"></div></div></div></div>';
    var racine = zone.querySelector('.cockpit');
    var $ = function (s) { return racine.querySelector(s); };
    var projetDe = function (cle) { return projets.filter(function (p) { return p.cle === cle; })[0] || null; };
    var valeur = function (nom) { var el = racine.querySelector('[data-ckc="' + nom + '"]'); return el ? String(el.value || '').trim() : ''; };
    var etatHtml = function (cle) { return etats[cle] ? '<div class="erreur-ligne" role="status">' + esc(etats[cle]) + '</div>' : ''; };
    var groupeVide = function (g) { var v = g.querySelector(':scope > .vide'); if (v) v.remove(); return g; };

    /* ---- Champs des formulaires (v19 ckChamp_ / ckChoix_) ---- */
    function champ(nom, libelle, o) {
      o = o || {};
      var v = esc(saisie[nom] || ''), a = ' data-ckc="' + nom + '" maxlength="' + (o.max || 120) + '"' + (o.req ? ' required' : '');
      return '<label class="champ' + (o.large ? ' large' : '') + '">' + esc(libelle) + (o.zone ? '<textarea rows="2"' + a + '>' + v + '</textarea>' : '<input type="text"' + a + ' value="' + v + '">') + '</label>';
    }
    function choix(nom, libelle, valeurs, defaut) {
      var v = saisie[nom] !== undefined ? saisie[nom] : defaut;
      return '<label class="champ">' + esc(libelle) + '<select data-ckc="' + nom + '">' + (defaut === '' ? '<option value="">— choisir —</option>' : '') +
        valeurs.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
    }
    /** Projet : « — choisir — » sauf s'il n'y a qu'un projet (v19 ckProjetChoix_). */
    function choixProjet(nom, libelle) {
      var ps = projets.map(function (p) { return [p.cle, p.libelle]; });
      return choix(nom, libelle || 'Projet', ps, ps.length === 1 ? ps[0][0] : '');
    }

    var affaire = ctx.affaire();   // « 🗂 Affaire » sous la barre (v19 PRJ_AFFAIRE) : '' = toutes
    function filtrer(p) { return !affaire || p.code === affaire; }

    function peindreFiltres(resp, qui) {
      $('#filtres').innerHTML =
        (resp.length ? ui.champ('f-qui', 'Lignes', qui, { choix: [['', 'Tout le monde']].concat(resp.map(function (r) { return [r.qui, '@' + r.qui + ' (' + r.n + ') et sans responsable']; })) }) : '');
      var q = $('#ch-f-qui');
      if (q) q.addEventListener('change', function (e) { AP2.journee.retenirQui(e.target.value); peindre(); });   // v19 Suivi:2330
    }

    /** Une rubrique : un intertitre par projet, puis ses lignes (v19 ckRubriqueHtml_). */
    function rubrique(titre, icone, items, id) {
      var g = ui.groupe({ titre: titre, icone: icone, compteur: items.length, lignes: items.map(function (it) { return it.fiche ? ligneIntervention(it) : it.essai ? ligneEssai(it) : CU.ligne(it, { cockpit: true, ouvrir: true }); }) });
      var rangees = g.querySelectorAll(':scope > .rangee'), prec = '';
      items.forEach(function (it, i) {
        var k = it.code + '/' + it.projet;
        if (k !== prec) rangees[i].parentNode.insertBefore(ui.el('<div class="intertitre">' + esc(it.nomProjet) + '</div>'), rangees[i]);
        prec = k;
      });
      if (id) { g.id = 'rub-' + id; g.classList.add('rub-' + id); }
      return g;
    }

    /**
     * Ligne « Intervention à suivre » d'À débloquer (v19 apJourneeModele : rang 6, après les « À valider » du projet, sans
     * responsable) : l'objet (« Sans titre »), puis « Intervention à suivre · <point d'attention> » (E17 : l'alerte en
     * détail, pas dans la date). Lecture seule : seul ↗ Ouvrir, qui mène à la fiche (E17 ; v19 : au projet).
     */
    function ligneIntervention(it) {
      var f = it.fiche, alerte = String(f.alerte || '').replace(/\s+/g, ' ').trim();
      return { code: '', libelle: f.titre || 'Sans titre', detail: 'Intervention à suivre' + (alerte ? ' · ' + alerte : ''),
        valeur: '<span class="rang"><a class="btn petit discret" data-ouvrir-interv="' + esc(it.code + '/' + it.projet) + '" aria-label="Ouvrir la fiche dans les Interventions" title="' + esc('Ouvrir « ' + it.nomProjet + ' » dans les Interventions') + '" href="#intervention/' + esc(it.code) + '/' + esc(it.projet) + '/' + esc(f.id) + '">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a></span>' };
    }
    /**
     * Ligne « Sous réserve » d'À débloquer (v19 apJourneeModele : rang 5, entre les « À valider » et les « Intervention à
     * suivre » du projet, sans responsable) : « P002 titre », puis « Sous réserve · <campagne> ». Lecture seule : seul
     * ↗ Ouvrir, qui mène au point (ajout X3 ; v19 : au module, sur le projet) et annonce « Projet X ouvert ».
     */
    function ligneEssai(it) {
      var l = it.essai;
      return { code: '', libelle: l.quoi, detail: 'Sous réserve' + (l.quand ? ' · ' + l.quand : ''),
        valeur: '<span class="rang"><a class="btn petit discret" data-ouvrir-essai="' + esc(it.code + '/' + it.projet) + '" aria-label="Ouvrir le point dans les Essais" title="' + esc('Ouvrir « ' + it.nomProjet + ' » dans les Essais') + '" href="#essais/' + esc(it.code) + '/' + esc(it.projet) + '/' + esc(l.campagne) + '/' + esc(l.point) + '">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a></span>' };
    }
    /** Points « Sous réserve » d'un projet, si Essais est dans cette cible (sinon rien, comme les Interventions). */
    function sousReserve(p) { return ctx.domaine && ctx.domaine('essais') && p.essais ? ESSAIS_.lignesJournee(p.essais) : []; }
    /** Fiches « À suivre » d'un projet, si Interventions est dans cette cible (C10). */
    function aSuivre(p) { return ctx.domaine && ctx.domaine('interventions') && p.interventions ? INTERVENTIONS_.fichesASuivre(p.interventions.fiches) : []; }

    function peindre() {
      if (!racine.isConnected) return;
      var actif = document.activeElement, fc = actif && racine.contains(actif) && actif.getAttribute('data-ckc'), sel = null;
      var dateRep = !!actif && racine.contains(actif) && actif.classList.contains('ck-date');
      try { if (fc) sel = [actif.selectionStart, actif.selectionEnd]; } catch (e) { /* pas de sélection pour ce champ */ }
      projets = projetsSuivis();
      affaire = ctx.affaire();   // relue : une affaire archivée entre-temps vaut « Toutes »
      vus = projets.filter(filtrer);
      // « Lignes » : les responsables et les (n) de la feuille de route (v19 mjResponsables_ : retard, proche, à valider,
      // aperçu ; les actions sans échéance ou lointaines ne comptent pas), le nom retenu par Ma journée s'il a encore des
      // lignes (v19 ckQui_ : sinon tout le monde, sans réécrire la mémoire) ; filtre sans casse ni espaces autour
      var resp = JOURNEE_.responsables(vus, jour), qui = JOURNEE_.quiRetenu(AP2.journee.qui(), resp);
      var gardeQui = JOURNEE_.garde(qui), garde = function (a) { return gardeQui(a.responsable); };
      peindreFiltres(resp, qui);

      // Saisie rapide (ajout v2) : les projets les plus chargés d'abord
      var ouvertes = function (p) { return p.chantier.actions.filter(function (a) { return !a.archive && a.statut !== 'termine'; }).length; };
      var s = $('#saisie'), enCours = s.querySelector('#sr-texte'), texteEnCours = enCours ? enCours.value : '';
      s.innerHTML = '';
      if (vus.length && ecr) s.appendChild(CU.saisieRapide(vus.slice().sort(function (a, b) { return ouvertes(b) - ouvertes(a); }).map(function (p) { return { code: p.code, projet: p.projet, libelle: p.libelle }; }), function () { peindre(); }));
      else if (!vus.length) s.innerHTML = ui.vide('Aucun projet en cours.', '<a class="btn" href="#affaires">Ouvrir les affaires</a>');
      if (texteEnCours && s.querySelector('#sr-texte')) s.querySelector('#sr-texte').value = texteEnCours;

      // Rubriques : projets classés par retards, actions du jour, nombre de lignes, puis nom (v19 apJourneeModele)
      var stats = {};
      vus.forEach(function (p) {
        var st = stats[p.cle] = { retard: 0, jour: 0, n: 0 };
        p.chantier.actions.forEach(function (a) {
          if (a.archive || !garde(a)) return;
          var e = CHANTIER_.etatCockpit(a, jour);
          if (e === 'retard') st.retard++;
          if (e === 'aujourdhui') st.jour++;
          if (RUBRIQUES.some(function (r) { return r[0] === e; })) st.n++;
        });
        st.n += sousReserve(p).length + aSuivre(p).length;   // v19 : le nombre de lignes du projet compte ses essais sous réserve et ses interventions à suivre
      });
      var classes = vus.slice().sort(function (a, b) {
        var x = stats[a.cle], y = stats[b.cle];
        return (y.retard - x.retard) || (y.jour - x.jour) || (y.n - x.n) || a.libelle.localeCompare(b.libelle, 'fr', { sensitivity: 'base' });
      });
      parEtat = {};
      RUBRIQUES.forEach(function (r) { parEtat[r[0]] = []; });
      var prochaine = [];
      classes.forEach(function (p) {
        CHANTIER_.trier(p.chantier.actions, jour).forEach(function (a) {
          if (!garde(a)) return;
          var e = CHANTIER_.etatCockpit(a, jour), it = { code: p.code, projet: p.projet, nomProjet: p.libelle, action: a };
          if (parEtat[e]) parEtat[e].push(it);
          else if (CHANTIER_.semaineProchaine(a, jour)) prochaine.push(it);
        });
        // « Sous réserve » (v19 rang 5) puis « Intervention à suivre » (rang 6) : dans À débloquer, après les « À valider » du
        // projet ; sans responsable, donc gardées par le filtre « Lignes » (v19 garde : essais et interventions compris)
        sousReserve(p).forEach(function (l) { parEtat.debloquer.push({ code: p.code, projet: p.projet, nomProjet: p.libelle, essai: l }); });
        aSuivre(p).forEach(function (f) { parEtat.debloquer.push({ code: p.code, projet: p.projet, nomProjet: p.libelle, fiche: f }); });
      });
      var zr = $('#rubriques'); zr.innerHTML = '';
      var rien = true;
      RUBRIQUES.forEach(function (r) {
        if (!parEtat[r[0]].length) return;
        rien = false;
        zr.appendChild(rubrique(r[1], r[2], parEtat[r[0]], r[0]));
      });
      if (rien) zr.innerHTML = vus.length ? '<p class="vide-ok">✓ Rien en retard, rien pour aujourd\'hui ni cette semaine' + (qui ? ' (lignes de @' + esc(qui) + ')' : '') + '.</p>' : ui.vide('Les actions de vos projets apparaîtront ici.');
      peindreSurveiller(prochaine);
      peindreForcages();
      peindreChiffres(garde, qui);
      peindreJournal();
      peindreAgenda();
      peindreMails();
      CU.redeplierReporter($('#gauche'), reporter, peindre);
      if (dateRep && $('.ck-rep .ck-date')) $('.ck-rep .ck-date').focus({ preventScroll: true });
      var n = fc ? racine.querySelector('[data-ckc="' + fc + '"]') : null;
      if (n) { n.focus({ preventScroll: true }); try { if (sel) n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* idem */ } }
    }

    /* ---- ⚠ À surveiller : projets qui dorment, semaine prochaine (v19 ckSurveillerHtml_) ---- */
    function peindreSurveiller(prochaine) {
      var zs = $('#surveiller'); zs.innerHTML = '';
      var maintenant = Date.now(), D = [];
      // dernière activité : chantier, Interventions et Essais du projet (v19 synDerniereActivite_ : tous modules ; L1-AT-65, A18)
      vus.forEach(function (p) { var d = CHANTIER_.dormant(p.chantier, maintenant, JOURNEE_.autreActivite(p)); if (d) D.push({ p: p, ouvertes: d.ouvertes, jours: d.jours }); });
      D.sort(function (a, b) { return (b.jours - a.jours) || a.p.libelle.localeCompare(b.p.libelle, 'fr', { sensitivity: 'base' }); });
      var N = prochaine.slice().sort(function (a, b) { return String(a.action.echeance).localeCompare(String(b.action.echeance)) || a.nomProjet.localeCompare(b.nomProjet, 'fr', { sensitivity: 'base' }); });
      if (!D.length && !N.length) return;
      var coupe = function (L) { return L.length > SURV_MAX && !survDeplie ? L.slice(0, SURV_MAX) : L; };
      var reste = Math.max(0, D.length - SURV_MAX) + Math.max(0, N.length - SURV_MAX);
      var g = groupeVide(ui.groupe({ titre: '⚠ À surveiller', icone: 'reporter', compteur: D.length + N.length, lignes: [] }));
      g.id = 'rub-surveiller'; g.classList.add('rub-surveiller');
      if (D.length) {
        g.appendChild(ui.el('<div class="sous-rubrique">💤 Projets qui dorment</div>'));
        var gd = ui.groupe({ titre: '', lignes: coupe(D).map(function (x) {
          return { href: 'chantier/' + x.p.code + '/' + x.p.projet + '/suivi', libelle: x.p.libelle, detail: x.ouvertes + ' action' + (x.ouvertes > 1 ? 's' : '') + ' ouverte' + (x.ouvertes > 1 ? 's' : '') + ' · rien depuis ' + x.jours + ' j' };
        }) });
        Array.prototype.slice.call(gd.querySelectorAll(':scope > .rangee')).forEach(function (r) { g.appendChild(r); });
      }
      if (N.length) {
        g.appendChild(ui.el('<div class="sous-rubrique">📅 Semaine prochaine</div>'));
        var groupes = [], rang = {};
        coupe(N).forEach(function (it) { var k = it.code + '/' + it.projet; if (!(k in rang)) { rang[k] = groupes.length; groupes.push([]); } groupes[rang[k]].push(it); });
        var gn = rubrique('', '', [].concat.apply([], groupes));
        Array.prototype.slice.call(gn.querySelectorAll(':scope > .rangee, :scope > .intertitre')).forEach(function (r) { g.appendChild(r); });
      }
      if (reste || (survDeplie && (D.length > SURV_MAX || N.length > SURV_MAX))) g.appendChild(ui.el('<div class="corps"><button class="btn petit" type="button" data-cksurv aria-expanded="' + survDeplie + '">' + (survDeplie ? 'Replier' : '+ ' + reste + ' autre' + (reste > 1 ? 's' : '')) + '</button></div>'));
      zs.appendChild(g);
    }

    /* ---- Forçages actifs, toujours en tête, et « ＋ Poser un shunt » (v19 ckForcagesHtml_) ---- */
    function peindreForcages() {
      var actifs = [];
      projets.forEach(function (p) { p.chantier.forcages.forEach(function (x) { if (!x.leve) actifs.push({ p: p, f: x }); }); });
      actifs.sort(function (a, b) { return String(a.f.pose.le).localeCompare(String(b.f.pose.le)); });
      var titre = actifs.length ? '⚠ Forçages actifs' : formShunt ? '✓ Aucun forçage actif' : 'Aucun forçage actif —';
      var g = groupeVide(ui.groupe({ titre: titre, icone: 'forcage', compteur: actifs.length || '', lignes: [] }));
      g.id = 'rub-forcages';
      if (actifs.length) g.classList.add('groupe-alerte'); else g.classList.add('forcages-calme');
      if (ecr) {
        var b = ui.el('<button class="btn petit" type="button" data-ck="poser-ouvrir" aria-expanded="' + formShunt + '">＋ Poser un shunt</button>');
        var h = g.querySelector('header'), cpt = h.querySelector('.compteur');
        if (actifs.length) h.appendChild(b); else h.insertBefore(b, cpt);
      }
      if (formShunt) g.appendChild(ui.el('<div class="corps form-ck">' + choixProjet('sh-projet') + champ('sh-zone', 'Zone / équipement') + champ('sh-automate', 'Automate / CPU') +
        champ('sh-adresse', 'Adresse / mnémonique *', { req: true, max: 160 }) + choix('sh-type', 'Type', CU.choixTypesForcage(), 'forcage') +
        champ('sh-valeur', 'Valeur forcée') + champ('sh-motif', 'Motif / risque', { large: true, zone: true, max: 500 }) + champ('sh-auteur', 'Posé par', { max: 80 }) +
        '<div class="rang large"><button class="btn petit prim" type="button" data-ck="poser">Poser</button><button class="btn petit" type="button" data-ck="fermer">Annuler</button></div></div>'));
      if (etats['form|shunt']) g.appendChild(ui.el('<div class="corps">' + etatHtml('form|shunt') + '</div>'));
      actifs.forEach(function (o, i) {
        var x = o.f;
        g.appendChild(ui.el('<div class="rangee"><div class="rangee-ligne"><span class="code">' + esc(x.adresse + (x.valeur ? ' = ' + x.valeur : '')) + '</span>' +
          '<span class="libelle">' + esc([o.p.libelle, x.zone, x.automate, CHANTIER_.LIBELLES_FORCAGE[x.type] || x.type].filter(Boolean).join(' · ')) +
          '<small>' + esc('Depuis ' + quandDepuis(x.pose.le, jour) + (x.posePar ? ' · par ' + x.posePar : '')) + '</small>' +
          (x.motif ? '<small>' + esc('Motif : ' + x.motif) + '</small>' : '') + '</span>' +
          (ecr ? '<span class="valeur"><button class="btn petit danger" type="button" data-ck="lever" data-i="' + i + '">Lever</button></span>' : '') + '</div></div>'));
      });
      g._actifs = actifs;
      var zf = $('#forcages'); zf.innerHTML = ''; zf.appendChild(g);
    }

    /* ---- Les 7 indicateurs de la v19 (ckIndicateursHtml_) ---- */
    function peindreChiffres(garde, qui) {
      var compter = function (g) {
        var c = { retard: 0, proche: 0, avalider: 0, encours: 0, atraiter: 0, termine: 0 }, j2 = CHANTIER_.plusJours(jour, 2);
        vus.forEach(function (p) {
          p.chantier.actions.forEach(function (a) {
            if (a.type === 'info' || a.archive || !g(a)) return;
            if (a.statut === 'termine') { c.termine++; return; }
            if (a.statut === 'en-cours') c.encours++;
            else if (a.statut === 'a-valider') { c.avalider++; return; }
            else if (a.echeance && a.echeance < jour) { c.retard++; return; }
            else c.atraiter++;
            if (a.echeance && a.echeance >= jour && a.echeance <= j2) c.proche++;   // sous 3 j : aujourd'hui, demain, après-demain
          });
        });
        return c;
      };
      var tous = compter(function () { return true; }), filtre = qui ? compter(garde) : tous;
      var cible = function (ids) { for (var i = 0; i < ids.length; i++) if (parEtat[ids[i]] && parEtat[ids[i]].length) return 'rub-' + ids[i]; return null; };
      var puce = function (cls, n, titre, ids, info) {
        var c = n > 0 && ids ? cible(ids) : null, h = '<b>' + n + '</b> ' + esc(titre), t = (c ? 'Aller à la rubrique « ' + titre + ' »' : '') + (info ? (c ? ' — ' : '') + info : '');
        return c ? '<button class="puce ' + cls + '" type="button" data-aller="' + c + '" title="' + esc(t) + '">' + h + '</button>' : '<span class="puce ' + cls + '"' + (info ? ' title="' + esc(info) + '"' : '') + '>' + h + '</span>';
      };
      var info = qui ? 'Lignes de @' + qui + ' seulement' : '', suffixe = qui ? ' @' + qui : '';
      $('#chiffres').innerHTML = puce('', vus.length, 'Projets') +
        puce(filtre.retard ? 'r' : '', filtre.retard, 'En retard' + suffixe, ['retard'], info) +
        puce(filtre.proche ? 'a' : '', filtre.proche, 'Sous 3 j' + suffixe, ['aujourdhui', 'demain', 'semaine'], info) +
        puce(filtre.avalider ? 'v' : '', filtre.avalider, 'À valider' + suffixe, ['debloquer'], info) +
        puce('', tous.encours, 'En cours') + puce('', tous.atraiter, 'À traiter') + puce('', tous.termine, 'Terminées');
      peindreBandeau(filtre.retard);
    }

    /* ---- Bandeau : retards et prochain rendez-vous à heure (v19 ckBandeauHtml_, ckProchainHtml_) ---- */
    var retardsBandeau = 0;
    function peindreBandeau(n) {
      if (n !== undefined) retardsBandeau = n;
      var h = '<span class="puce ' + (retardsBandeau ? 'r">⏰ <b>' + retardsBandeau + '</b> en retard' : 'ok">✓ Rien en retard') + '</span>';
      if (agendaErreur) h += '<span class="puce a">📅 Agenda : ⚠ voir plus bas</span>';
      else if (agenda) {
        var mtn = Date.now(), e = agenda.valeur.filter(function (x) { return !x.journee && Date.parse(x.fin) > mtn; })
          .sort(function (a, b) { return Date.parse(a.debut) - Date.parse(b.debut); })[0];
        if (!e) h += '<span class="puce">📅 Aucun rendez-vous à heure d\'ici 7 jours</span>';
        else {
          var j = jourDe(e.debut), quand = Date.parse(e.debut) <= mtn ? 'En cours (jusqu\'à ' + ui.heure(e.fin) + ')' : (j === jour ? 'Aujourd\'hui ' : ui.jourCourt(j) + ' ') + ui.heure(e.debut);
          h += '<span class="puce b" title="' + esc(e.titre || '') + '">📅 ' + esc(quand + ' · ' + (e.titre || '(sans titre)')) + '</span>';
        }
      }
      $('#bandeau').innerHTML = h;
    }

    /* ---- 📝 Journal : formulaire en tête, notes pas encore passées en action (v19 ckJournalHtml_) ---- */
    function peindreJournal() {
      var zj = $('#journal'); zj.innerHTML = '';
      var notes = [];
      projets.forEach(function (p) { p.chantier.notes.forEach(function (n) { if (!n.promu) notes.push({ p: p, n: n }); }); });
      notes.sort(function (a, b) { return String(b.n.le).localeCompare(String(a.n.le)); });
      notes = notes.slice(0, 15);
      var g = groupeVide(ui.groupe({ titre: 'Journal', icone: 'note', compteur: '', lignes: [] }));
      g.id = 'rub-journal';
      if (ecr && projets.length) g.appendChild(ui.el('<div class="corps form-ck">' + choixProjet('jn-projet') +
        (origine ? '<div class="attenue large">' + esc('À propos du rendez-vous ' + origine.texte + ' (' + origine.libelle + ')') + ' <button class="btn petit discret" type="button" data-ck="origine-x" title="Noter sans lien avec ce rendez-vous" aria-label="Retirer le lien avec le rendez-vous">✕</button></div>' : '') +
        champ('jn-titre', 'Note (titre court) *', { req: true, max: 140, large: true }) + champ('jn-details', 'Détails (facultatif)', { zone: true, max: 2000, large: true }) +
        '<div class="rang large"><button class="btn petit prim" type="button" data-ck="noter">✎ Noter</button></div>' + etatHtml('form|note') + '</div>'));
      var origineDe = function (p, id) { var r = p.chantier.rdv.filter(function (x) { return x.id === id; })[0]; return '📅 ' + (r ? rdvQuand(r) + ' · ' + (r.titre || '(sans titre)') : 'rendez-vous détaché'); };
      notes.forEach(function (o) {
        var n = o.n;
        g.appendChild(ui.el('<div class="rangee"><div class="rangee-ligne"><span class="libelle">' + esc(n.texte) +
          '<small>' + esc(o.p.libelle + ' · ' + quandDepuis(n.le, jour)) + '</small>' + (n.details ? '<small>' + esc(n.details) + '</small>' : '') +
          (n.origine && n.origine.rdv ? '<small>' + esc(origineDe(o.p, n.origine.rdv)) + '</small>' : '') + '</span>' +
          (ecr ? '<span class="valeur"><button class="btn petit" type="button" data-promu="' + esc(o.p.cle) + '|' + esc(n.id) + '">→ Action</button></span>' : '') + '</div></div>'));
      });
      if (!notes.length) g.appendChild(ui.el(ui.vide('Aucune note à passer en action.')));
      zj.appendChild(g);
    }

    /* ---- 📅 Agenda (lecture seule, propre à l'utilisateur) : Aujourd'hui, puis 7 jours par jour (v19 ckAgendaHtml_) ---- */
    function rdvQuand(r) { return jjmm(jourDe(r.debut)) + (r.journee ? ' (journée)' : ' ' + ui.heure(r.debut) + '–' + ui.heure(r.fin)); }
    var copieEv = function (e) { return { id: e.id, titre: e.titre, debut: e.debut, fin: e.fin, journee: !!e.journee, lieu: e.lieu || '' }; };
    function ecart(r, e) { return ['titre', 'debut', 'fin', 'lieu'].some(function (k) { return String(r[k] || '') !== String(e[k] || ''); }) || !!r.journee !== !!e.journee; }
    /** L'événement a lieu ce jour-là (journée entière : fin exclue ; à heure : jusqu'au jour de fin, sauf fin à minuit). */
    function evLe(e, j) {
      var dj = jourDe(e.debut), fj = jourDe(e.fin) || dj;
      if (e.journee) return dj <= j && j < (fj > dj ? fj : CHANTIER_.plusJours(dj, 1));
      return j >= dj && (j < fj || (j === fj && (fj === dj || ui.heure(e.fin) !== '00:00')));
    }
    /** Projets cités par le titre : le code de l'affaire, et le nom du projet si l'affaire en a plusieurs. */
    function cites(titre) {
      var t = String(titre || '').toUpperCase();
      var parCode = projets.filter(function (p) { return t.indexOf(p.code.toUpperCase()) >= 0; });
      var nets = parCode.filter(function (p) { var nom = p.nom.toUpperCase(); return parCode.filter(function (q) { return q.code === p.code; }).length === 1 || (nom.length >= 3 && t.indexOf(nom) >= 0); });
      return nets;   // affaire à plusieurs projets sans nom de projet dans le titre : « ＋ Projet » seulement (v19 : projet cité par son nom)
    }
    function rdvHtml(e, j, prj) {
      var lies = [];
      projets.forEach(function (p) { p.chantier.rdv.forEach(function (r) { if (r.eventId === e.id) lies.push({ p: p, r: r }); }); });
      var bouton = function (geste, texte, g, prim) { return ecr ? '<button class="btn petit' + (prim ? ' prim' : '') + '" type="button" data-ck="' + geste + '" data-i="' + (gestesRdv.push(g) - 1) + '">' + esc(texte) + '</button>' : ''; };
      if (lies.length) return lies.map(function (x) {
        var g = { e: e, p: x.p, r: x.r };
        return '<span class="ag-r">📌 Déjà rattaché à ' + esc(x.p.libelle) + '</span>' +
          (ecart(x.r, e) ? '<span class="ag-x">' + esc('⚠ Déplacé dans l\'agenda — copie du projet : ' + rdvQuand(x.r) + ' · ' + (x.r.titre || '(sans titre)') + (x.r.lieu ? ' · 📍 ' + x.r.lieu : '')) + '</span>' +
            '<div class="rang">' + bouton('rdv-maj', '↻ Mettre à jour la copie', g) + '</div>' : '') +
          '<div class="rang">' + bouton('rdv-noter', '✎ Noter', g) + '</div>';
      }).join('') + etatHtml('rdv|' + e.id);
      var o = e.id + '|' + j;
      var h = '<div class="rang">' + prj.map(function (p) { return bouton('rdv-lier', '＋ ' + p.libelle + ' ?', { e: e, p: p }, true); }).join('') + bouton('rdv-ouvrir', '＋ Projet', { e: e, ouvre: o }) + '</div>';
      if (rdvOuvert === o && ecr) h += '<div class="form-ck">' + choixProjet('rdv-projet', 'Rattacher au projet') + '<div class="rang">' + bouton('rdv-lier', 'Rattacher', { e: e }, true) + '</div></div>';
      return h + etatHtml('rdv|' + e.id);
    }
    function evHtml(e, j, n) {
      var h = e.journee ? 'Journée' : (jourDe(e.debut) < j ? '…' : ui.heure(e.debut)) + (jourDe(e.fin) === j ? '–' + ui.heure(e.fin) : '…');
      var prj = cites(e.titre), x = [];
      if (n) x.push('⚠ ' + n + (n > 1 ? ' actions dues ' : ' action due ') + (j === jour ? 'aujourd\'hui' : 'ce jour-là'));
      if (prj.length) x.push('projet ' + prj.map(function (p) { return p.libelle; }).join(', '));
      return '<div class="ag-ev' + (n ? ' chev' : '') + '"><span class="ag-h">' + esc(h) + '</span><div class="ag-c"><span class="ag-t">' + esc(e.titre || '(sans titre)') + '</span>' +
        (e.lieu ? '<span class="ag-l">📍 ' + esc(e.lieu) + '</span>' : '') + (x.length ? '<span class="ag-x">' + esc(x.join(' · ')) + '</span>' : '') + rdvHtml(e, j, prj) + '</div></div>';
    }
    function peindreAgenda() {
      var za = $('#agenda'); za.innerHTML = ''; gestesRdv = [];
      var g = groupeVide(ui.groupe({ titre: 'Agenda', icone: 'agenda', compteur: agenda && agenda.ancienne ? 'copie du ' + ui.date(agenda.le) : '', lignes: [] }));
      g.id = 'rub-agenda';
      var corps = '';
      if (agendaErreur) corps = '<p class="erreur-ligne" role="status">⚠ ' + esc(agendaErreur) + '</p>';
      else if (!agenda) corps = '<p class="attenue">Lecture de l\'agenda…</p>';
      else {
        var evs = agenda.valeur, jours = [], dues = {};
        for (var i = 0; i < 8; i++) jours.push(CHANTIER_.plusJours(jour, i));
        // Actions dues chaque jour, lues dans les rubriques du Cockpit : le retard compte aujourd'hui (v19 ckDues_)
        ['retard', 'aujourdhui', 'demain', 'semaine'].forEach(function (k) {
          (parEtat[k] || []).forEach(function (it) { var d = k === 'retard' ? jour : it.action.echeance; if (d) dues[d] = (dues[d] || 0) + 1; });
        });
        var du = function (j) { return evs.filter(function (e) { return evLe(e, j); }).map(function (e) { return evHtml(e, j, dues[j] || 0); }).join(''); };
        corps = '<h4 class="ag-jour">Aujourd\'hui</h4>' + (du(jour) || '<p class="attenue">Aucun rendez-vous.</p>') + '<h4 class="ag-jour">7 jours</h4>';
        var n7 = 0;
        jours.slice(1).forEach(function (j) { var h = du(j); if (!h) return; n7++; corps += '<div class="ag-date">' + esc(ui.jourCourt(j)) + '</div>' + h; });
        if (!n7) corps += '<p class="attenue">Aucun rendez-vous.</p>';
        if (evs.length >= 200) corps += '<p class="attenue">' + evs.length + ' événements : les ' + evs.length + ' premiers sont montrés.</p>';
        else {
          // Rattachés à un projet mais absents de l'agenda lu : dit, rien d'effacé (v19 ckRdvPerdusHtml_)
          var vusIds = {}, perdus = [];
          evs.forEach(function (e) { vusIds[e.id] = true; });
          projets.forEach(function (p) { p.chantier.rdv.forEach(function (r) { if (!vusIds[r.eventId] && jourDe(r.debut) <= jours[7] && jourDe(r.fin || r.debut) >= jour) perdus.push({ p: p, r: r }); }); });
          if (perdus.length) corps += '<h4 class="ag-jour">Rattachés, introuvables dans l\'agenda</h4>' + perdus.map(function (x) {
            return '<div class="ag-ev chev"><span class="ag-h">' + esc(rdvQuand(x.r)) + '</span><div class="ag-c"><span class="ag-t">' + esc(x.r.titre || '(sans titre)') + '</span>' +
              (x.r.lieu ? '<span class="ag-l">📍 ' + esc(x.r.lieu) + '</span>' : '') +
              '<span class="ag-x">' + esc('⚠ Rattaché à ' + x.p.libelle + ' mais introuvable dans ton agenda (supprimé, ou déplacé au-delà de 8 jours) : rien n\'est effacé — ✕ dans son Suivi Chantier pour le détacher.') + '</span></div></div>';
          }).join('');
        }
      }
      g.appendChild(ui.el('<div class="corps agenda-corps">' + corps + '</div>'));
      za.appendChild(g);
      peindreBandeau();
    }

    /* ---- Mails liés aux affaires en cours (lecture seule, ajout v2), sous l'agenda ---- */
    function peindreMails() {
      var zm = $('#mails'); zm.innerHTML = '';
      if (!mails) { zm.appendChild(ui.groupe({ titre: 'Mails liés', icone: 'mail', lignes: [], vide: mailsErreur || 'Mails indisponibles hors ligne (pas encore lus sur cet appareil).' })); return; }
      var deja = function (m) { return projets.some(function (p) { return p.chantier.mails.some(function (x) { return x.threadId === m.threadId; }); }); };
      var liste = mails.valeur.filter(function (m) { return !affaire || m.codes.indexOf(affaire) >= 0; });
      var g = ui.groupe({ titre: 'Mails liés · 14 jours', icone: 'mail', compteur: mails.ancienne ? 'copie du ' + ui.date(mails.le) : liste.length, vide: 'Aucun mail récent ne cite vos affaires en cours.',
        lignes: liste.map(function (m, i) {
          var lie = deja(m);
          return { code: m.codes.join(' '), libelle: m.sujet, detail: [m.de, ui.date(m.date), m.extrait.slice(0, 120)].filter(Boolean).join(' · '),
            valeur: '<span class="rang">' + (m.lien ? '<a class="btn petit discret" href="' + esc(m.lien) + '" target="_blank" rel="noopener">' + AP2.icone('fleche') + '<span class="txt">Ouvrir</span></a>' : '') +
              (lie ? ui.etat('ok', 'Rattaché') : ecr ? '<button class="btn petit" type="button" data-mail="' + i + '">' + AP2.icone('lien') + '<span class="txt">Rattacher</span></button>' : '') + '</span>' };
        }) });
      g.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mail]'); if (!b) return;
        var m = liste[+b.dataset.mail], candidats = projets.filter(function (p) { return m.codes.indexOf(p.code) >= 0; });
        CU.choisirProjet('Rattacher le mail « ' + m.sujet + ' »', (candidats.length ? candidats : projets).map(function (p) { return { code: p.code, projet: p.projet, libelle: p.libelle }; }), 0, function (p) {
          return CU.appliquer(p.code, p.projet, { operation: 'rattacherMail', mail: m }, 'Mail rattaché à ' + p.libelle).then(function (r) { peindre(); return r; });
        });
      });
      zm.appendChild(g);
    }

    /* ---- Gestes (un seul écouteur, sur le Cockpit) ---- */
    /** Écrit, puis repeint ; sur un refus, le message reste sous le formulaire ou le rendez-vous (cle). */
    function ecrire(p, x, succes, cle, apres) {
      if (cle) delete etats[cle];
      return CU.appliquer(p.code, p.projet, x, succes).then(function (r) { if (apres) apres(); peindre(); return r; }, function (err) {
        if (cle) etats[cle] = '⚠ ' + err.message; else ui.toast(err.message, 'nok');
        peindre();
      });
    }
    function noter() {
      var p = projetDe(valeur('jn-projet')), x = { operation: 'noter', texte: valeur('jn-titre'), details: valeur('jn-details') };
      if (!p || !x.texte) { etats['form|note'] = '⚠ Choisis le projet et écris la note.'; peindre(); return; }
      if (origine && origine.cle === p.cle) x.origine = { rdv: origine.rdv };   // lien ignoré si le projet a changé
      ecrire(p, x, 'Noté au journal de « ' + p.libelle + ' »', 'form|note', function () { delete saisie['jn-titre']; delete saisie['jn-details']; origine = null; });
    }
    function poser() {
      var p = projetDe(valeur('sh-projet')), x = { operation: 'poserForcage', zone: valeur('sh-zone'), automate: valeur('sh-automate'), adresse: valeur('sh-adresse'),
        type: valeur('sh-type'), valeur: valeur('sh-valeur'), motif: valeur('sh-motif'), posePar: valeur('sh-auteur') };
      if (!p || !x.adresse) { etats['form|shunt'] = '⚠ Choisis le projet et remplis l\'adresse / mnémonique.'; peindre(); return; }
      ecrire(p, x, 'Shunt posé dans « ' + p.libelle + ' »', 'form|shunt', function () {
        Object.keys(saisie).forEach(function (k) { if (k.indexOf('sh-') === 0 && k !== 'sh-projet' && k !== 'sh-type') delete saisie[k]; });
        formShunt = false;
      });
    }
    function gesteRdv(quoi, x) {
      if (!x) return;
      var e = x.e;
      if (quoi === 'rdv-ouvrir') { rdvOuvert = rdvOuvert === x.ouvre ? '' : x.ouvre; peindreAgenda(); return; }
      if (quoi === 'rdv-noter') {   // le formulaire du Journal, lié à ce rendez-vous (l'envoi reste « ✎ Noter »)
        origine = { cle: x.p.cle, rdv: x.r.id, libelle: x.p.libelle, texte: rdvQuand(x.r) + ' · ' + (x.r.titre || '(sans titre)') };
        saisie['jn-projet'] = x.p.cle; peindre();
        var t = racine.querySelector('[data-ckc="jn-titre"]'); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); }
        return;
      }
      if (quoi === 'rdv-maj') { ecrire(x.p, { operation: 'majRdv', id: x.r.id, evenement: copieEv(e) }, 'Copie du rendez-vous mise à jour dans « ' + x.p.libelle + ' »', 'rdv|' + e.id); return; }
      var p = x.p || projetDe(valeur('rdv-projet'));
      if (!p) { etats['rdv|' + e.id] = '⚠ Choisis le projet.'; peindreAgenda(); return; }
      rdvOuvert = '';
      ecrire(p, { operation: 'rattacherRdv', evenement: copieEv(e) }, 'Rendez-vous rattaché à « ' + p.libelle + ' »', 'rdv|' + e.id);
    }
    racine.addEventListener('input', function (e) { var c = e.target.getAttribute && e.target.getAttribute('data-ckc'); if (c) saisie[c] = e.target.value; });
    racine.addEventListener('change', function (e) { var c = e.target.getAttribute && e.target.getAttribute('data-ckc'); if (c) saisie[c] = e.target.value; });
    racine.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.getAttribute && e.target.getAttribute('data-ckc') === 'jn-titre') { e.preventDefault(); noter(); }
    });
    racine.addEventListener('click', function (e) {
      // « 🖨 Ma journée » (v19 #btnJournee de la Synthèse) : la boîte de la feuille de route ; le Cockpit se repeint si « Lignes » y a changé (F4)
      if (e.target.closest('[data-journee]')) { AP2.journee.ouvrir(ctx, { apres: peindre }); return; }
      var oi = e.target.closest('[data-ouvrir-interv]');
      if (oi) { CU.annoncerOuverture(oi.dataset.ouvrirInterv); return; }   // le lien ouvre la fiche ; « Projet X ouvert » (v19)
      var oe = e.target.closest('[data-ouvrir-essai]');
      if (oe) { CU.annoncerOuverture(oe.dataset.ouvrirEssai); return; }    // le lien ouvre le point ; « Projet X ouvert » (v19 ouvrirDepuisSynthese_, A19)
      var a = e.target.closest('[data-aller]');
      if (a) { var c = document.getElementById(a.dataset.aller); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (e.target.closest('[data-cksurv]')) { survDeplie = !survDeplie; peindre(); return; }
      var pr = e.target.closest('[data-promu]');
      if (pr) {
        var k = pr.dataset.promu.split('|'), pp = projetDe(k[0]);
        if (pp) { pr.disabled = true; ecrire(pp, { operation: 'promouvoirNote', id: k[1] }, 'Action créée dans « ' + pp.libelle + ' »'); }
        return;
      }
      var b = e.target.closest('[data-ck]'); if (!b || b.disabled) return;
      var quoi = b.dataset.ck;
      if (quoi === 'poser-ouvrir') { formShunt = !formShunt; peindreForcages(); return; }
      if (quoi === 'fermer') { formShunt = false; delete etats['form|shunt']; peindreForcages(); return; }
      if (quoi === 'poser') { poser(); return; }
      if (quoi === 'noter') { noter(); return; }
      if (quoi === 'origine-x') { origine = null; peindreJournal(); return; }
      if (quoi === 'lever') {
        var o = ($('#rub-forcages')._actifs || [])[+b.dataset.i]; if (!o) return;
        b.disabled = true;   // comme la v19 : levé tout de suite, gardé au registre
        ecrire(o.p, { operation: 'leverForcage', id: o.f.id }, 'Shunt levé (gardé au registre)');
        return;
      }
      if (/^rdv-/.test(quoi)) gesteRdv(quoi, gestesRdv[+b.dataset.i]);
    });
    CU.brancher($('#gauche'), peindre, reporter);

    // Repeindre quand les données changent (synchronisation, retour du réseau…), tant que la vue est affichée.
    var vuLe = M.etat().le;
    var arreter = M.sur(function (r) {
      if (!racine.isConnected) { arreter(); return; }
      if (r.le !== vuLe) { vuLe = r.le; peindre(); }   // nouvelle copie du serveur (synchronisation, retour du réseau)
    });
    // Une autre affaire choisie sous la barre : le Cockpit ne montre plus que ses projets (v19 prjEcouterAffaire → synPoserEcran_)
    document.addEventListener('ap2:affaire', function changer() {
      if (!racine.isConnected) { document.removeEventListener('ap2:affaire', changer); return; }
      peindre();
    });
    peindre();
    var codes = projets.map(function (p) { return p.code; }).filter(function (c, i, t) { return t.indexOf(c) === i; });
    M.copieLue('agenda', 'agenda', 'evenements', {}).then(function (res) {
      agenda = res; agendaErreur = res ? '' : 'Agenda indisponible hors ligne (pas encore lu sur cet appareil).';
      if (racine.isConnected) peindreAgenda();
    }, function (e) { agendaErreur = e.message; if (racine.isConnected) peindreAgenda(); });
    M.copieLue('mails', 'mails', 'lies', { codes: codes }).then(function (res) { mails = res; if (racine.isConnected) peindreMails(); },
      function (e) { mailsErreur = e.message; if (racine.isConnected) peindreMails(); });
  }

  AP2.domaine({ id: 'cockpit', vues: { cockpit: vue } });
})();
