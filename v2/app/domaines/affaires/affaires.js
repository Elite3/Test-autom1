/* Domaine « affaires », sur le déroulé de la v19 (AT_Affaires.html) :
   - liste des affaires EN COURS par code croissant (client, site, projets, retards), puis le résumé replié
     « N affaires en cours · M archivées ▸ » ; barre « ＋ Nouveau chantier », « 🔄 Relire », « ＋ Nouvelle affaire » ;
   - création : code normalisé (« Code retenu : … »), nom facultatif ; une affaire qui existe déjà est rendue telle quelle ;
   - fiche : « ✎ Corriger » (nom, client, site ; le code ne se corrige jamais), projets, « 🗑 Archiver le projet »,
     « 🗄 Archiver… » (rapport puis confirmation, propriétaire), « 📂 Ouvrir dans Drive » (propriétaire), journal par jour.
   Règles partagées avec le serveur : AFFAIRES_ (partage/affaires.js). Vues = fonctions (zone, params, ctx), kit AP2.ui. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, A = AFFAIRES_;
  var sansAccents = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var pluriel = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };

  /* Projections locales (saisie hors ligne) : mêmes règles que le serveur, qui reste seul juge à la synchronisation.
     La révision n'est jamais modifiée ici : c'est celle que l'utilisateur avait sous les yeux. */
  var maintenant = function (moi) { return { par: moi, le: new Date().toISOString() }; };
  var texte = function (v, nom, max) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (t.length > max) throw new Error('Le champ « ' + nom + ' » dépasse ' + max + ' caractères.');
    return t;
  };
  M.projeter('creer', function (doc, x, moi) {
    var r = A.refusCode(x.code);
    if (r) throw new Error('Code d\'affaire refusé : ' + r + '.');
    if (doc) { doc.existait = true; return doc; }   // comme le serveur : rendue telle quelle
    var m = maintenant(moi);
    return { format: 'autopilot2-affaire', version: 1, rev: 0, code: x.code, nom: texte(x.nom, 'nom', 120), client: texte(x.client, 'client', 120),
      site: texte(x.site, 'site', 120), statut: 'en-cours', projets: [], cree: m, modifie: m, _local: true };
  }, function () { return 'Création de l\'affaire'; });
  M.projeter('modifier', function (doc, x, moi) {
    if (!doc) throw new Error('Affaire non chargée sur cet appareil.');
    Object.keys(x.champs || {}).forEach(function (k) {
      if (['nom', 'client', 'site'].indexOf(k) < 0) throw new Error('Champ non modifiable : ' + k);
      doc[k] = texte(x.champs[k], k, 120);
    });
    doc.modifie = doc.corrigee = maintenant(moi); doc._local = true;
    return doc;
  }, function (x) { return 'Correction : ' + Object.keys(x.champs || {}).join(', '); });
  M.projeter('ajouterProjet', function (doc, x, moi) {
    if (!doc) throw new Error('Affaire non chargée sur cet appareil.');
    var nom = A.verifierNomProjet(doc, x.nom);
    doc.projets.push({ id: 'prj-' + x.op.replace(/^op-/, ''), nom: nom });   // même id que le serveur
    doc.modifie = maintenant(moi); doc._local = true;
    return doc;
  }, function (x) { return 'Ajout du projet ' + A.nomProjet(x.nom); });
  M.projeter('archiverProjet', function (doc, x, moi) {
    if (!doc) throw new Error('Affaire non chargée sur cet appareil.');
    var p = doc.projets.filter(function (q) { return q.id === x.projet; })[0];
    if (!p) throw new Error('Projet introuvable dans l\'affaire ' + doc.code + '.');
    if (p.statut === 'archive') throw new Error('Le projet « ' + p.nom + ' » est déjà archivé.');
    p.statut = 'archive'; p.archive = maintenant(moi);
    doc.modifie = maintenant(moi); doc._local = true;
    return doc;
  }, function (x) { return 'Archivage du projet ' + (x.nom || ''); });

  var attente = function (d) { return d && (d._local || d.local) ? ui.etat('res', 'En attente de synchronisation') : ''; };
  var annonce = function (d, texteOk) { ui.toast(d && d._local ? texteOk + ' sur cet appareil : ' + M.quandEnvoi() : texteOk, d && d._local ? 'info' : 'ok'); };
  var deux = function (n) { return ('0' + n).slice(-2); };
  /** « Lu à HH:MM » (aujourd'hui) ou « Lu le JJ/MM à HH:MM » (v19 luTexte_). */
  function luTexte(iso) {
    var d = new Date(iso || ''), j = new Date();
    if (isNaN(d)) return '';
    var meme = d.getFullYear() === j.getFullYear() && d.getMonth() === j.getMonth() && d.getDate() === j.getDate();
    return (meme ? 'Lu à ' : 'Lu le ' + deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + ' à ') + deux(d.getHours()) + ':' + deux(d.getMinutes());
  }
  /** Actions en retard d'un projet (hors ligne : d'après le suivi gardé sur l'appareil). */
  function retards(code, prj, jour) {
    var c = M.chantier(code, prj);
    return c ? c.actions.filter(function (x) { return !x.archive && x.type !== 'info' && x.statut !== 'termine' && CHANTIER_.etat(x, jour) === 'retard'; }).length : 0;
  }
  var corrigeeTexte = function (c) { return c && c.par ? 'corrigée par ' + c.par + (c.le ? ' le ' + ui.jour(c.le) : '') : ''; };

  /* ---------- Formulaire de code d'affaire : « Code retenu : … » en direct ---------- */
  function champCode(nom, indice) {
    return ui.champ(nom, 'Code de l’affaire', '', { max: 120, indice: indice }) + '<p class="attenue" data-code-retenu="' + esc(nom) + '"></p>';
  }
  function suivreCode(racine, nom, apres) {
    var i = racine.querySelector('#ch-' + nom), sortie = racine.querySelector('[data-code-retenu="' + nom + '"]');
    var maj = function () {
      var c = A.code(i.value), r = c ? A.refusCode(c) : '';
      sortie.textContent = i.value.trim() ? 'Code retenu : ' + (c || '—') + (r ? ' — ⚠ ' + r : '') : '';
      if (apres) apres();
    };
    i.addEventListener('input', maj); maj();
  }
  /** Code saisi → code retenu, ou lève le refus v19. */
  function codeSaisi(v) {
    if (!String(v || '').trim()) throw new Error('Saisis le code de l’affaire.');
    var c = A.code(v), r = A.refusCode(c);
    if (r) throw new Error('Code d\'affaire refusé : ' + r + '.');
    return c;
  }

  /* ---------- ＋ Nouveau chantier (v19 L1-AT-71) : l'affaire (nouvelle ou en cours) et le projet, en un formulaire ----------
     opts.ouvrir(code, projet) : appelé à la fin (Suivi chantier : ouvre le chantier) ; sans lui, un rapport des étapes.
     opts.titre, opts.bouton : titre de la fenêtre et libellé du bouton (Interventions « + Projet » : « Créer le projet »). */
  function nouveauChantier(ctx, opts) {
    opts = opts || {};
    var aff = M.liste().slice().sort(function (a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; });
    var nomTouche = false;
    // affaire choisie sous la barre : le projet lui est lié d'office, depuis le Suivi seulement (v19 AT_Chantier
    // prjCreerProjet_(…, lier), L1-AT-74) ; l'écran Affaires ouvre le formulaire neuf, sur « ＋ Nouvelle affaire » (v19 AT_Affaires)
    var choisie = opts.ouvrir && ctx && ctx.affaire ? ctx.affaire() : '';
    if (!aff.some(function (a) { return a.code === choisie; })) choisie = '';
    var m = ui.modale({ titre: opts.titre || '＋ Nouveau chantier', corps: '<div class="formulaire">' +
      '<p class="attenue">L’affaire et le projet, déjà liés.</p>' +
      ui.champ('affaire', 'Affaire', choisie, { choix: [['', '＋ Nouvelle affaire']].concat(aff.map(function (a) { return [a.code, a.code + (a.nom ? ' — ' + a.nom : '')]; })) }) +
      '<div class="nouvelle-affaire formulaire">' + champCode('code', 'ex. A2099-042') + ui.champ('nomAffaire', 'Nom', '', { max: 120 }) +
      '<div class="deux-col">' + ui.champ('client', 'Client', '', { max: 120 }) + ui.champ('site', 'Site', '', { max: 120 }) + '</div></div>' +
      ui.champ('projet', 'Nom du projet', '', { max: A.NOM_MAX }) +
      '<p class="attenue">Proposé depuis l’affaire, modifiable. Un projet en cours du même nom est repris, jamais recréé.</p></div>',
      actions: [{ libelle: 'Fermer' }, { libelle: opts.bouton || 'Créer le chantier', prim: true, fn: envoyer }] });
    var r = m.racine, sel = r.querySelector('#ch-affaire'), bloc = r.querySelector('.nouvelle-affaire'), champP = r.querySelector('#ch-projet');
    function proposer() {
      if (nomTouche) return;
      var a = sel.value && M.liste().filter(function (x) { return x.code === sel.value; })[0];
      champP.value = a ? A.nomPropose(a.code, a.nom) : A.nomPropose(A.code(r.querySelector('#ch-code').value), r.querySelector('#ch-nomAffaire').value.trim());
    }
    var maj = function () { bloc.hidden = !!sel.value; proposer(); };
    sel.addEventListener('change', maj);
    r.querySelector('#ch-nomAffaire').addEventListener('input', proposer);
    champP.addEventListener('input', function () { nomTouche = true; });
    suivreCode(r, 'code', proposer);
    maj();

    function envoyer(mo) {
      var v = ui.valeurs(mo.racine), neuve = !v.affaire, etapes = [];
      var code = neuve ? codeSaisi(v.code) : v.affaire;
      if (!String(v.projet || '').trim()) throw new Error('Saisis le nom du projet.');
      nomTouche = true;   // le nom du projet est figé au lancement : une relance vise le même projet
      var dejaLa = M.liste().some(function (a) { return a.code === code; });
      var p1 = neuve && !dejaLa ? M.ecrire('creer', { code: code, nom: v.nomAffaire, client: v.client, site: v.site }) : M.lireAffaire(code).catch(function () { return M.affaire(code); });
      return p1.then(function (a) {
        if (!a) throw new Error('Affaire ' + code + ' non chargée sur cet appareil : 🔄 Relire, puis relance.');
        var titre = 'Affaire ' + code + (a.nom ? ' « ' + a.nom + ' »' : '');
        etapes.push('✓ ' + titre + (!neuve ? ' : en cours, reprise telle quelle.' : (dejaLa || a.existait ? ' : elle existait déjà, reprise telle quelle (rien n’a été changé).' : ' créée.')));
        var nom = A.nomProjet(v.projet), ex = A.projetExistant(a, nom);
        if (ex && ex.nom === nom) { etapes.push('✓ Projet « ' + ex.nom + ' » : déjà en cours, repris (rien en double).'); return { a: a, p: ex }; }
        if (ex) {   // même nom à la casse ou aux accents près : mis à la place dans le formulaire (v19)
          champP.value = ex.nom;
          throw new Error(etapes.join(' ') + ' Projet : ⚠ ' + A.doublonTexte(String(v.projet).trim(), ex.nom) + ' « ' + ex.nom + ' » est mis à la place dans le formulaire : relance pour le reprendre.');
        }
        return M.ecrire('ajouterProjet', { code: code, rev: a.rev, nom: v.projet }).then(function (a2) {
          var p = A.projetExistant(a2, nom);
          etapes.push('✓ Projet « ' + p.nom + ' » créé.');
          return { a: a2, p: p };
        }, function (e) { throw new Error((etapes.length ? etapes.join(' ') + ' ' : '') + 'Projet « ' + nom + ' » : ⚠ ' + e.message + ' L’affaire ' + code + ' est gardée et reprise, rien en double.'); });
      }).then(function (res) {
        var local = res.a._local;
        if (opts.ouvrir) {
          ui.toast(etapes.join(' ') + (local ? ' Sur cet appareil : ' + M.quandEnvoi() + '.' : ''), local ? 'info' : 'ok');
          opts.ouvrir(code, res.p.id);
          return true;
        }
        ui.modale({ titre: 'Nouveau chantier', corps: '<ol class="rapport-etapes">' + etapes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
          (local ? '<p class="attenue">Gardé sur cet appareil : ' + esc(M.quandEnvoi()) + '.</p>' : ''),
          actions: [{ libelle: 'Fermer' }, { libelle: 'Ouvrir le chantier', prim: true, fn: function () { ctx.aller('chantier/' + code + '/' + res.p.id + '/saisie'); return true; } }] });
        return true;
      });
    }
  }

  /*
   * 🗑 Archiver le projet (v19 AT-F12), depuis le Suivi chantier, les Affaires, les Interventions ou les Essais (opts.outil :
   * 'interventions', opts.n fiches ; 'essais', opts.n campagnes ; v19 archiverProjetActif, confirmArchiveProject). D'abord la question ; puis, comme la v19
   * (prjEnvoyerAvantArchive, E-107), ce qui n'est pas encore parti, dans n'importe quel module (Suivi chantier,
   * Interventions), est envoyé et attendu ; s'il en reste (hors ligne, refus, conflit), rien ne bouge. Archiver, c'est
   * archiver partout : le projet sort de tous les sélecteurs (statut dans l'affaire), ses documents restent dans le
   * dossier de l'affaire.
   */
  function archiverProjet(code, projet, apres, opts) {
    opts = opts || {};
    var aff = M.affaire(code), p = aff && aff.projets.filter(function (x) { return x.id === projet; })[0];
    if (!p) { ui.toast('Projet introuvable sur cet appareil.', 'nok'); return; }
    var c = M.chantier(code, projet), n = c ? c.actions.length : 0;
    // Interventions et Essais : le texte de la v19 (« et ses N intervention(s) », « et ses N campagne(s) », E:1526), avec ce
    // que l'archivage fait en v2
    var MOTS = { interventions: 'intervention(s)', essais: 'campagne(s)' };
    var texte = MOTS[opts.outil]
      ? 'Archiver le projet "' + p.nom + '"' + (opts.n > 0 ? ' et ses ' + opts.n + ' ' + MOTS[opts.outil] : '') + ' ? Les données ne sont jamais supprimées : le projet sort des sélecteurs ; ses documents restent dans Affaires/' + code + '/ sur Drive.'
      : 'Archiver le projet « ' + p.nom + ' »' + (n > 0 ? ' et ses ' + n + ' élément(s)' : '') + ' ? Les données sont gardées (jamais supprimées), dans le dossier de l’affaire ' + code + ' sur Drive.';
    ui.modale({ titre: 'Archiver le projet', corps: '<p>' + esc(texte) + '</p>',
      actions: [{ libelle: 'Annuler' }, { libelle: '🗑 Archiver le projet', danger: true, fn: function () {
        return M.envoyerProjet(code, projet).then(function (reste) {
          if (reste.length) {
            // la question se ferme d'abord, puis le refus s'affiche (le focus revient ensuite sur la page)
            setTimeout(function () {
              ui.modale({ titre: 'Archivage annulé', corps: '<p>' + esc('Archivage annulé : ' + pluriel(reste.length, 'saisie') + ' de « ' + p.nom + ' » ' + (reste.length > 1 ? 'ne sont' : 'n’est') +
                ' pas encore parti' + (reste.length > 1 ? 'es' : 'e') + ' vers le serveur. Rien n’a bougé : réessaie quand le badge affiche « ✓ sauvé ».') + '</p>' });
            }, 0);
            return true;
          }
          var a = M.affaire(code) || aff;
          return M.ecrire('archiverProjet', { code: code, rev: a.rev, projet: projet, nom: p.nom }).then(function (d) {
            annonce(d, 'Projet « ' + p.nom + ' » archivé');
            if (apres) apres(d);
          });
        });
      } }] });
  }

  /* ---------- 🗄 Archiver… / 📤 Désarchiver… (v19 L1-AT-62) : le RAPPORT d'abord (rien ne bouge), puis « Confirmer » ---------- */
  function archivage(ctx, code, sens, apres) {
    var ar = sens === 'archiver', rapport = null;
    var m = ui.modale({ titre: (ar ? '🗄 Archiver ' : '📤 Désarchiver ') + code, corps: '<div data-rapport role="status">⏳ Rapport…</div>',
      actions: [{ libelle: 'Annuler' }, { libelle: ar ? 'Confirmer l’archivage' : 'Confirmer le désarchivage', prim: true, fn: function () {
        if (!rapport) return false;
        return ctx.rpc('affaires', 'archiverConfirmer', { code: code, sens: sens, le: rapport.le }).then(function (res) {
          ui.modale({ titre: (ar ? '🗄 Archiver ' : '📤 Désarchiver ') + code, garder: true, corps:
            '<p role="status">' + esc('✓ ' + code + (ar ? ' archivée (Drive › AutoPilot v2 › Archives).' : ' de nouveau en cours (Drive › AutoPilot v2 › Affaires).')) + '</p>' +
            (res.signalements.length ? '<ul>' + res.signalements.map(function (s) { return '<li>' + esc('⚠ ' + s) + '</li>'; }).join('') + '</ul>' : '') +
            (res.projetsOuverts.length ? '<p class="attenue">' + esc('Encore ouverts : ' + res.projetsOuverts.join(', ') + ' — 🗑 dans chaque projet pour les archiver.') + '</p>' : '') });
          return M.rafraichir().catch(function () { /* la liste se relira au prochain « 🔄 Relire » */ }).then(function () { if (apres) apres(); return true; });
        }, function (e) { M.rafraichir().catch(function () {}); throw e; });   // v19 : relire aussi après un échec
      } }] });
    var bouton = m.racine.querySelector('footer .prim'), z = m.racine.querySelector('[data-rapport]');
    bouton.disabled = true;
    ctx.rpc('affaires', 'archivageRapport', { code: code, sens: sens }).then(function (r) {
      rapport = r; bouton.disabled = false;
      var forc = [];
      r.projets.forEach(function (p) { p.forcages.forEach(function (f) { forc.push(p.nom + ' · ' + f.adresse + (f.motif ? ' — ' + f.motif : '')); }); });
      z.innerHTML = '<p class="attenue">Rapport de ' + esc(ui.heure(r.le)) + ' : rien n’a bougé. Lis-le, puis confirme.</p>' +
        (r.nom ? '<p><strong>' + esc(code + ' — ' + r.nom) + '</strong></p>' : '') +
        '<b>Projets liés</b><ul>' + (r.projets.length ? r.projets.map(function (p) {
          return '<li>' + esc(p.nom + ' — ' + (p.statut === 'actif' ? 'en cours · ' + pluriel(p.ouvertes, 'action') + ' ouverte' + (p.ouvertes > 1 ? 's' : '') : 'archivé')) + '</li>';
        }).join('') : '<li>aucun</li>') + '</ul>' +
        '<b>Forçages actifs</b><ul>' + (forc.length ? forc.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') : '<li>aucun</li>') + '</ul>' +
        (ar ? '<p class="attenue">Les projets liés ne sont pas archivés d’office : archive chacun par 🗑 (Archiver le projet). Le dossier garde son identifiant : les liens restent valables.</p>' : '');
    }, function (e) { z.textContent = '⚠ ' + e.message; });
  }

  function vueListe(zone, params, ctx) {
    ctx.fil([['Affaires']]);
    ctx.contexte(null);
    var ecr = ctx.peut('ecriture'), admin = ctx.peut('admin');
    zone.innerHTML = ui.entete({
      surtitre: 'Bureau d\'études et chantier', titre: 'Les affaires,', accent: 'au même endroit.',
      sousTitre: 'Retrouvez chaque affaire, ses projets et son historique. Une seule source, partagée par le Bureau et le Terrain.',
      actions: (ecr ? '<button class="btn prim" type="button" id="nouveau-chantier">＋ Nouveau chantier</button>' : '') +
        '<button class="btn" type="button" id="relire" title="Relire toutes les affaires">🔄 Relire</button>' +
        (ecr ? '<button class="btn" type="button" id="nouvelle">＋ Nouvelle affaire</button>' : '')
    }) + '<p class="attenue" id="etat-lecture" role="status"></p><div id="message-affaires" role="status"></div>' +
      '<div class="barre-outils">' + ui.recherche('filtre-affaires', 'Rechercher un code, un nom, un client, un site…') + '</div>' +
      '<div id="liste" style="display:grid;gap:14px"></div><div id="resume"></div>';
    var liste = zone.querySelector('#liste'), toutes = [], archives = [], lecture = '', ouvert = false;
    var message = function (t, ok) { zone.querySelector('#message-affaires').innerHTML = t ? ui.etat(ok ? 'ok' : 'nok', t) : ''; };

    function peindreEtat() {
      var e = M.etat(), el = zone.querySelector('#etat-lecture');
      el.textContent = lecture || (e.le ? luTexte(e.le) + (e.enLigne ? '' : ' (copie de cet appareil)') : '');
    }
    function chargerArchives() {
      return M.copieLue('affaires:archives', 'affaires', 'archives', {}).then(function (r) {
        if (r && Array.isArray(r.valeur)) archives = r.valeur;
        if (document.body.contains(liste)) peindreResume();
      }, function () { /* la liste des archivées reste celle d'avant */ });
    }
    function peindreResume() {
      var z = zone.querySelector('#resume'), n = toutes.length, k = archives.length;
      z.innerHTML = '<details class="carte resume-affaires" style="padding:12px 16px"' + (ouvert ? ' open' : '') + '><summary>' +
        esc(pluriel(n, 'affaire') + ' en cours · ' + k + ' archivée' + (k > 1 ? 's' : '') + (k ? ' ▸' : '')) + '</summary>' +
        (k ? '<p class="attenue">' + esc('Archivées (dans Drive › AutoPilot v2 › Archives) : ' + archives.join(', ')) + '</p>' : '') +
        (k && admin ? archives.map(function (c) {
          return '<div class="rang"><span class="mono">' + esc(c) + '</span><button class="btn petit" type="button" data-desarchiver="' + esc(c) + '">📤 Désarchiver…</button></div>';
        }).join('') : '') + '</details>';
      z.querySelector('details').addEventListener('toggle', function (e) { ouvert = e.target.open; });
    }
    zone.querySelector('#resume').addEventListener('click', function (e) {
      var b = e.target.closest('[data-desarchiver]');
      if (b) archivage(ctx, b.dataset.desarchiver, 'desarchiver', chargerArchives);
    });

    var bNouv = zone.querySelector('#nouvelle');
    if (bNouv) bNouv.addEventListener('click', function () {
      var m = ui.modale({
        titre: '＋ Nouvelle affaire', corps: '<div class="formulaire">' + champCode('code', 'ex. A2099-041') + ui.champ('nom', 'Nom', '', { max: 120 }) +
          '<div class="deux-col">' + ui.champ('client', 'Client', '', { max: 120 }) + ui.champ('site', 'Site', '', { max: 120 }) + '</div>' +
          '<p class="attenue">Le code est normalisé (majuscules, chiffres, « - » et « . ») ; une affaire qui existe déjà est rendue telle quelle. Aucun projet n’est créé : « ＋ Projet » sur la fiche de l’affaire ensuite.</p></div>',
        actions: [{ libelle: 'Annuler' }, { libelle: 'Créer l’affaire', prim: true, fn: function (mo) {
          var v = ui.valeurs(mo.racine), code = codeSaisi(v.code);
          if (M.liste().some(function (a) { return a.code === code; })) { message('Affaire ' + code + ' : elle existait déjà, rien n’a été changé.', true); return true; }
          return M.ecrire('creer', { code: code, nom: v.nom, client: v.client, site: v.site }).then(function (a) {
            if (a.existait) message('Affaire ' + a.code + ' : elle existait déjà, rien n’a été changé.', true);
            else message('✓ Affaire ' + a.code + ' créée.' + (a._local ? ' Sur cet appareil : ' + M.quandEnvoi() + '.' : ''), true);
          });
        } }]
      });
      suivreCode(m.racine, 'code');
    });
    var bCh = zone.querySelector('#nouveau-chantier');
    if (bCh) bCh.addEventListener('click', function () { nouveauChantier(ctx); });
    zone.querySelector('#relire').addEventListener('click', function () {
      var avant = M.etat().le;
      lecture = (avant ? luTexte(avant) + (M.etat().enLigne ? '' : ' (copie de cet appareil)') + ' · ' : '') + 'mise à jour…'; peindreEtat();
      M.rafraichir().then(function () { lecture = ''; peindreEtat(); return chargerArchives(); }, function (e) {
        lecture = '⚠ Non à jour : ' + e.message + (avant ? ' (affiché : ' + luTexte(avant) + ')' : '') + '. 🔄 Relire pour réessayer.';
        peindreEtat();
      });
    });

    function ligne(a, jour) {
      var doc = M.affaire(a.code), actifs = doc ? A.projetsActifs(doc) : null;
      var meta = [];
      if (a.client) meta.push('Client : ' + a.client);
      if (a.site) meta.push('Site : ' + a.site);
      var corr = corrigeeTexte(doc ? doc.corrigee : a.corrigee);
      if (corr) meta.push(corr);
      meta.push('Projets : ' + (actifs ? (actifs.length ? actifs.map(function (p) { return p.nom; }).join(', ') : 'aucun') : pluriel(a.projets, 'projet')));
      var n = actifs ? actifs.reduce(function (s, p) { return s + retards(a.code, p.id, jour); }, 0) : 0;
      var r = actifs && actifs.length ? (n ? ui.etat('nok', '⏰ ' + n + ' en retard') : '<span class="attenue nowrap">rien en retard</span>') : '';
      return { code: a.code, libelle: a.nom || '(sans nom)', detail: meta.join(' · '), href: 'affaire/' + a.code, valeur: attente(a) + (attente(a) && r ? '<br>' : '') + r };
    }
    function peindre() {
      var f = sansAccents(zone.querySelector('#filtre-affaires').value), jour = M.aujourdhui();
      var vues = toutes.filter(function (a) { return !f || sansAccents([a.code, a.nom, a.client, a.site].join(' ')).indexOf(f) >= 0; });
      liste.innerHTML = '';
      peindreEtat(); peindreResume();
      if (!toutes.length) { liste.innerHTML = ui.vide('Aucune affaire en cours.', ecr ? '<p class="attenue">Créez la première avec « ＋ Nouveau chantier » ou « ＋ Nouvelle affaire ».</p>' : ''); return; }
      if (!vues.length) { liste.innerHTML = ui.vide('Aucune affaire ne correspond à la recherche.'); return; }
      liste.appendChild(ui.groupe({ titre: 'En cours', icone: 'chantier', lignes: vues.map(function (a) { return ligne(a, jour); }) }));
    }
    zone.querySelector('#filtre-affaires').addEventListener('input', peindre);
    // La liste vient du magasin (préchargée) et se repeint à chaque changement tant que la vue est affichée.
    function maj() {
      if (!document.body.contains(liste)) { arreter(); return; }
      toutes = M.liste().sort(function (a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; });
      if (M.estCharge() || toutes.length) peindre();
    }
    var arreter = M.sur(maj);
    if (M.estCharge()) maj(); else ui.chargement(liste, 'Chargement des affaires…');
    chargerArchives();
  }

  function vueFiche(zone, params, ctx) {
    var code = params[0] || '';
    if (params[1] === 'journal') { vueJournal(zone, code, ctx); return; }
    ctx.fil([['Affaires', 'affaires'], [code]]);
    var a = null, projetChoisi = null;
    function charger() {
      var copieLocale = M.affaire(code);
      if (copieLocale) { a = copieLocale; peindre(); } else ui.chargement(zone);
      M.lireAffaire(code).then(function (doc) { if (!a || doc.rev !== a.rev || doc._local !== a._local || doc.url !== a.url) { a = doc; peindre(); } })
        .catch(function (e) { if (!a) ui.panne(zone, e, charger); });
    }
    /** Écriture avec contrôle de révision (en ligne) ou mise en file (hors ligne). */
    function ecrire(action, x) {
      x.code = a.code; x.rev = a.rev;
      return M.ecrire(action, x).then(function (doc) { if (!doc.url && a.url) doc.url = a.url; a = doc; peindre(); return doc; }, function (e) {
        if (e.code === 'CONFLIT') { ui.toast(e.message, 'nok'); charger(); return false; }
        throw e;
      });
    }
    function peindre() {
      if (!zone.isConnected) return;
      ctx.fil([['Affaires', 'affaires'], [a.code]]);
      ctx.contexte({ titre: 'Affaire en cours', libelle: a.code + (a.nom ? ' · ' + a.nom : ''), hash: 'affaire/' + a.code });
      var ecr = ctx.peut('ecriture'), admin = ctx.peut('admin'), actifs = A.projetsActifs(a);
      var archives = a.projets.filter(function (p) { return p.statut === 'archive'; });
      if (!actifs.some(function (p) { return p.id === projetChoisi; })) projetChoisi = actifs[0] ? actifs[0].id : null;
      var meta = [];
      if (a.client) meta.push('Client : ' + a.client);
      if (a.site) meta.push('Site : ' + a.site);
      zone.innerHTML = ui.entete({ surtitre: 'Affaire ' + a.code, titre: a.nom || '(sans nom)', accent: a.site ? '· ' + a.site : '',
        actions: (ecr ? '<button class="btn" type="button" id="corriger">✎ Corriger</button><button class="btn prim" type="button" id="ajout-projet">＋ Projet</button>' : '') +
          '<a class="btn" id="voir-journal" href="#affaire/' + esc(a.code) + '/journal">' + AP2.icone('journal') + ' Journal</a>' +
          (admin ? '<button class="btn" type="button" id="archiver">🗄 Archiver…</button>' : '') +
          (admin && /^https:\/\//.test(a.url || '') ? '<a class="btn" id="drive" href="' + esc(a.url) + '" target="_blank" rel="noopener">📂 Ouvrir dans Drive</a>' : '') }) +
        '<section class="bandeau"><div class="pastilles">' + attente(a) + '</div>' +
        '<h2>' + esc(actifs.length ? pluriel(actifs.length, 'projet') + ' en cours' : 'Aucun projet en cours') + '</h2>' +
        (meta.length ? '<p>' + esc(meta.join(' · ')) + '</p>' : '') +
        (a.corrigee ? '<p class="attenue" id="corrigee">' + esc(corrigeeTexte(a.corrigee)) + '</p>' : '') +
        '<div class="meta"><span>' + AP2.icone('journal') + 'Créée le ' + esc(ui.jour(a.cree.le)) + ' par ' + esc(a.cree.par) + '</span>' +
        '<span class="mono attenue" title="Révision du document (information technique)">r' + a.rev + '</span></div></section>' +
        '<div id="projets" style="display:grid;gap:14px"></div>' +
        (archives.length ? '<p class="attenue">' + esc('Projets archivés : ' + archives.map(function (p) { return p.nom; }).join(', ')) + '</p>' : '');
      var zp = zone.querySelector('#projets');
      if (actifs.length) {
        zp.appendChild(ui.choix(actifs.map(function (p) { return { id: p.id, titre: p.nom, detail: 'Projet' }; }), projetChoisi, function (id) { projetChoisi = id; peindreProjet(); }));
        zp.appendChild(ui.el('<div id="projet-detail"></div>'));
        peindreProjet();
      } else {
        zp.innerHTML = ui.vide('Aucun projet en cours dans cette affaire.', ecr ? '<p class="attenue">Un projet regroupe le suivi de chantier, les automates, E/S et essais.</p>' : '');
      }
      var bc = zone.querySelector('#corriger');
      if (bc) bc.addEventListener('click', function () {
        ui.modale({ titre: 'Corriger l’affaire ' + a.code, corps: '<div class="formulaire">' + ui.champ('nom', 'Nom', a.nom, { max: 120 }) +
          '<div class="deux-col">' + ui.champ('client', 'Client', a.client, { max: 120 }) + ui.champ('site', 'Site', a.site, { max: 120 }) + '</div>' +
          '<p class="attenue">Le code ne se corrige jamais.</p></div>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Enregistrer la correction', prim: true, fn: function (m) {
            // N'envoyer que les champs réellement changés : un renvoi après conflit ne touche pas aux autres.
            var v = ui.valeurs(m.racine), champs = {};
            Object.keys(v).forEach(function (k) { if (String(v[k]).trim() !== String(a[k] === undefined || a[k] === null ? '' : a[k])) champs[k] = v[k]; });
            if (!Object.keys(champs).length) { ui.toast('Aucune correction', 'info'); return true; }
            return ecrire('modifier', { champs: champs }).then(function (r) { if (r) annonce(r, '✓ Correction enregistrée'); return r; });
          } }] });
      });
      var bp = zone.querySelector('#ajout-projet');
      if (bp) bp.addEventListener('click', function () {
        ui.modale({ titre: 'Nouveau projet', corps: '<div class="formulaire">' + ui.champ('nom', 'Nom du projet', '', { max: A.NOM_MAX, indice: 'ex. TRAITEMENT EAUX' }) +
          '<p class="attenue">En capitales, 80 caractères au plus ; les caractères / \\ : * ? " &lt; &gt; | sont refusés.</p></div>',
          actions: [{ libelle: 'Annuler' }, { libelle: 'Ajouter', prim: true, fn: function (m) {
            return ecrire('ajouterProjet', ui.valeurs(m.racine)).then(function (r) { if (r) annonce(r, 'Projet ajouté'); return r; });
          } }] });
      });
      var ba = zone.querySelector('#archiver');
      if (ba) ba.addEventListener('click', function () { archivage(ctx, a.code, 'archiver', function () { ctx.aller('affaires'); }); });
    }
    function peindreProjet() {
      var p = a.projets.filter(function (x) { return x.id === projetChoisi; })[0], el = zone.querySelector('#projet-detail');
      if (!p || !el) return;
      el.innerHTML = '';
      var c = M.chantier(a.code, p.id), jour = M.aujourdhui();
      var ouvertes = c ? c.actions.filter(function (x) { return !x.archive && x.type !== 'info' && x.statut !== 'termine'; }) : [];
      var retard = ouvertes.filter(function (x) { return CHANTIER_.etat(x, jour) === 'retard'; }).length;
      var lignes = [
        { code: 'Chantier', libelle: 'Suivi chantier', href: 'chantier/' + a.code + '/' + p.id, detail: pluriel(ouvertes.length, 'action') + ' ouverte' + (ouvertes.length > 1 ? 's' : '') + (c && c.forcages.some(function (f) { return !f.leve; }) ? ' · forçage actif' : ''), valeur: retard ? ui.etat('nok', '⏰ ' + retard + ' en retard') : '' },
        { code: 'Bientôt', libelle: 'Automates, entrées/sorties, essais, réseau…', detail: 'Ces vues du projet arrivent avec les domaines métier.' }
      ];
      if (ctx.peut('ecriture')) lignes.push({ code: '🗑', libelle: 'Archiver le projet', detail: 'Il sort des listes ; ses données restent dans le dossier de l’affaire.', valeur: '<button class="btn petit danger" type="button" id="archiver-projet">🗑 Archiver le projet</button>' });
      var g = ui.groupe({ titre: p.nom, icone: 'automate', compteur: p.id, lignes: lignes });
      el.appendChild(g);
      var b = g.querySelector('#archiver-projet');
      if (b) b.addEventListener('click', function () { archiverProjet(a.code, p.id, function (d) { if (!d.url && a.url) d.url = a.url; a = d; peindre(); }); });
    }
    charger();
  }

  /* ---------- Journal de l'affaire (v19 SOC-F27) : depuis un jour, par jour de Paris, plus récent en haut ---------- */
  var PARIS = 'Europe/Paris';
  var jourParis = function (iso) { return new Date(iso).toLocaleDateString('sv-SE', { timeZone: PARIS }); };
  var heureParis = function (iso) { return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: PARIS }); };
  function ilYa(n) { var d = new Date(jourParis(new Date().toISOString()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }
  /** Objet et détail d'une entrée du journal (libellés v19 : créé, modifié, retiré). */
  function decrire(e, doc) {
    var q = String(e.quoi || ''), m;
    var nomPrj = function (id) { var p = doc && doc.projets.filter(function (x) { return x.id === id; })[0]; return p ? p.nom : id; };
    if (q === 'Création de l\'affaire') return { objet: 'Affaire ' + (doc ? doc.code : ''), detail: 'créé' };
    if ((m = /^(?:Correction|Modification) : (.*)$/.exec(q))) return { objet: 'Affaire ' + (doc ? doc.code : ''), detail: 'modifié (' + m[1] + ')' };
    if ((m = /^Ajout du projet (.*)$/.exec(q))) return { objet: 'Projet ' + m[1], detail: 'créé' };
    if ((m = /^Archivage du projet (.*)$/.exec(q))) return { objet: 'Projet ' + m[1], detail: 'retiré' };
    if (q === 'Archivage de l’affaire') return { objet: 'Affaire ' + (doc ? doc.code : ''), detail: 'archivée' };
    if (q === 'Désarchivage de l’affaire') return { objet: 'Affaire ' + (doc ? doc.code : ''), detail: 'remise en cours' };
    if ((m = /^Chantier (prj-[^ ]+) · (.*)$/.exec(q))) return { objet: 'Suivi chantier ' + nomPrj(m[1]), detail: m[2] };
    return { objet: q, detail: '' };
  }
  function vueJournal(zone, code, ctx) {
    ctx.fil([['Affaires', 'affaires'], [code, 'affaire/' + code], ['Journal']]);
    var depuis = ilYa(1), doc = M.affaire(code), entrees = [];
    zone.innerHTML = ui.entete({ surtitre: 'Affaire ' + code, titre: 'Journal', accent: doc && doc.nom ? '· ' + doc.nom : '',
      actions: '<button class="btn" type="button" id="imprimer-journal">Imprimer (A4)</button><a class="btn" href="#affaire/' + esc(code) + '">Retour à l’affaire</a>' }) +
      '<div class="barre-outils rang"><label class="champ" style="min-width:180px">Depuis<input type="date" id="journal-depuis" value="' + depuis + '" max="' + ilYa(0) + '"></label>' +
      '<button class="btn petit" type="button" data-raccourci="1">Hier</button><button class="btn petit" type="button" data-raccourci="7">7 jours</button><button class="btn petit" type="button" data-raccourci="30">30 jours</button></div>' +
      '<div id="journal" style="display:grid;gap:14px"></div>';
    var z = zone.querySelector('#journal'), champ = zone.querySelector('#journal-depuis');
    function parJour() {
      var jours = [], groupes = {};
      entrees.forEach(function (e) { var j = jourParis(e.le); if (!groupes[j]) { groupes[j] = []; jours.push(j); } groupes[j].push(e); });
      return jours.map(function (j) { return { jour: j, entrees: groupes[j] }; });
    }
    var titreJour = function (j) { return new Date(j + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }); };
    function charger() {
      if (!M.etat().enLigne) { z.innerHTML = ui.vide('Le journal se consulte avec le réseau.'); return; }
      ui.chargement(z, 'Chargement du journal…');
      ctx.rpc('affaires', 'journal', { code: code, depuis: depuis }).then(function (l) {
        if (!z.isConnected) return;
        entrees = l; z.innerHTML = '';
        if (!l.length) { z.innerHTML = ui.vide('Rien depuis le ' + ui.jour(depuis + 'T12:00:00') + '.'); return; }
        parJour().forEach(function (g) {
          z.appendChild(ui.groupe({ titre: titreJour(g.jour), icone: 'journal', lignes: g.entrees.map(function (e) {
            var d = decrire(e, doc);
            return { code: heureParis(e.le), libelle: d.objet, detail: [d.detail, e.par].filter(Boolean).join(' · ') };
          }) }));
        });
      }).catch(function (err) { ui.panne(z, err, charger); });
    }
    champ.addEventListener('change', function () {
      if (!champ.value) return;
      if (champ.value > ilYa(0)) { champ.value = ilYa(0); ui.toast('La date « depuis » ne peut pas être dans le futur.', 'nok'); }
      depuis = champ.value; charger();
    });
    zone.querySelector('.barre-outils').addEventListener('click', function (e) {
      var b = e.target.closest('[data-raccourci]'); if (!b) return;
      depuis = champ.value = ilYa(+b.dataset.raccourci); charger();
    });
    zone.querySelector('#imprimer-journal').addEventListener('click', function () {
      var corps = parJour().map(function (g) {
        return '<h2>' + esc(titreJour(g.jour)) + '</h2><table><thead><tr><th style="width:12%">Heure</th><th>Objet</th><th>Détail</th><th style="width:24%">Par</th></tr></thead><tbody>' +
          g.entrees.map(function (e) { var d = decrire(e, doc); return '<tr><td>' + esc(heureParis(e.le)) + '</td><td>' + esc(d.objet) + '</td><td>' + esc(d.detail) + '</td><td>' + esc(e.par) + '</td></tr>'; }).join('') + '</tbody></table>';
      }).join('') || '<p>Rien sur la période.</p>';
      AP2.chantierUI.imprimerPuis('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Journal ' + esc(code) + '</title><style>' +
        'body{font:12px/1.45 Arial,Helvetica,sans-serif;margin:0;padding:12px}h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px;border-bottom:1.5px solid;text-transform:capitalize}' +
        'table{width:100%;border-collapse:collapse}th,td{border:1px solid;padding:4px 6px;text-align:left;vertical-align:top}@page{size:A4;margin:14mm 12mm 16mm}</style></head><body>' +
        '<h1>' + esc('Journal de l’affaire ' + code + (doc && doc.nom ? ' — ' + doc.nom : '')) + '</h1><p>' + esc('Depuis le ' + ui.jour(depuis + 'T12:00:00') + ' · imprimé le ' + ui.date(new Date().toISOString())) + '</p>' +
        corps + '</body></html>').catch(function (e) { ui.toast(e.message, 'nok'); });
    });
    charger();
  }

  /** Partagé avec le Suivi chantier : « ＋ Nouveau chantier… » du menu des chantiers, « 🗑 » de l'en-tête. */
  AP2.affaires = { nouveauChantier: nouveauChantier, archiverProjet: archiverProjet };
  AP2.domaine({ id: 'affaires', vues: { affaires: vueListe, affaire: vueFiche } });
})();
