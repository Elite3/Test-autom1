/* Essais, tranche E7 : ⋯ › 🤖 IA (v19 iaOuvrir E:2607, iaCopier_ E:2567, iaApercu_ E:2578, iaImporter_ E:2597) et ⋯ › ↑ Exporter /
   ↓ Importer (v19 exportBackup E:2170, gestionnaire de restauration E:2324-2419), sur le déroulé et les textes de la v19.
   - 🤖 Préparer une campagne avec une IA : boîte 760 px, trois étapes numérotées (textes v19) ; « 📋 Copier le prompt »
     (« Copié ✓ » 1,6 s ; secours execCommand avec le prompt affiché ; échec : texte v19), « Voir le prompt » / « Masquer le
     prompt » (8 lignes, lecture seule) ; la réponse collée (7 lignes) est lue à la frappe (ESSAIS_.lireIA) et l'aperçu v19
     s'affiche (« Prêt à importer dans « projet » », points sans critère et sens non reconnus en ambre) ; « Importer » reste
     désactivé tant que l'aperçu n'est pas bon ; « Fermer », le voile et Échap ferment sans rien écrire. Import = UNE op
     importerCampagnes ; la DERNIÈRE campagne importée s'ouvre, aucun point ouvert. Le prompt IA_PROMPT est celui de la v19,
     mot pour mot (il nomme encore « AutoTerrain » et les champs anglais que l'IA écrit : normaliserIA les traduit).
   - ↑ Exporter (aussi au rôle lecture) : noyau/essais-sauvegarde.js ; états du bouton v19 (« ⏳ Export… », « ⏳ Préparation… »,
     « ✓ Exporté (N images) » 2,5 s, « ⚠ Export INCOMPLET » 6 s et son alerte), « Erreur lors de l'export : … ».
   - ↓ Importer (écriture) : erreurs v19 (« Erreur lors de la restauration : … »), question v19, puis restauration (chaque
     bloc vers son projet), alertes v19 (INCOMPLET, pas encore envoyé) et compte rendu des essais remplacés / non repris. */
(function () {
  var ui = AP2.ui, esc = ui.esc, M = AP2.magasin, R = ESSAIS_;
  var E = AP2.essais = AP2.essais || {};
  var COPIE_MS = 1600, EXPORTE_MS = 2500, INCOMPLET_MS = 6000;

  /** Le prompt de la v19 (IA_PROMPT_ESSAIS E:2432-2481), mot pour mot. */
  var IA_PROMPT = [
    "Tu aides un automaticien à préparer une CAMPAGNE D'ESSAIS (recette, mise en service, FAT/SAT) pour l'outil AutoTerrain.",
    "Discute d'abord avec moi : pose les questions utiles (installation, périmètre, normes ou cahier des charges, grandeurs à mesurer, valeurs cibles et tolérances) si quelque chose manque. Quand je te dis « génère », réponds UNIQUEMENT par le JSON au format ci-dessous : sans texte autour, sans balise de code.",
    "",
    "FORMAT",
    "{",
    "  \"campaign\": {",
    "    \"name\": \"Nom de la campagne\",",
    "    \"client\": \"\", \"machine\": \"\", \"site\": \"\", \"author\": \"\",",
    "    \"introduction\": \"Contexte, périmètre, objectif, livrables attendus\",",
    "    \"references\": \"Une référence par ligne : normes, cahier des charges, plans\",",
    "    \"points\": [",
    "      {",
    "        \"title\": \"Intitulé court du point d'essai\",",
    "        \"category\": \"ex. Sécurité, Électrique, Process, Communication\",",
    "        \"context\": \"Pourquoi ce point est testé, enjeu\",",
    "        \"preliminary\": {",
    "          \"objective\": \"Résultat mesurable attendu\",",
    "          \"protocol\": \"Mode opératoire, étape par étape\",",
    "          \"equipment\": \"Matériel et instruments nécessaires\",",
    "          \"hypothesis\": \"Ce qu'on s'attend à observer si tout va bien\"",
    "        },",
    "        \"validations\": [",
    "          {",
    "            \"name\": \"Essai 1\",",
    "            \"objective\": \"Ce que cet essai vérifie\",",
    "            \"conditions\": \"Conditions d'essai : état machine, charge, température…\",",
    "            \"criteria\": [",
    "              { \"type\": \"measurable\", \"description\": \"Grandeur contrôlée\", \"target\": \"24\", \"tolerance\": \"0.5\", \"toleranceMode\": \"abs\", \"unit\": \"V\" },",
    "              { \"type\": \"measurable\", \"description\": \"Délai de détection\", \"target\": \"500\", \"unit\": \"ms\", \"sens\": \"≤\" },",
    "              { \"type\": \"binary\", \"description\": \"Constat vrai / faux\" }",
    "            ]",
    "          }",
    "        ]",
    "      }",
    "    ]",
    "  }",
    "}",
    "",
    "RÈGLES",
    "- type \"measurable\" : target et tolerance sont des nombres écrits en texte (point décimal) ; toleranceMode \"abs\" (± valeur, même unité) ou \"rel\" (± pourcentage). type \"binary\" : ni target ni tolerance.",
    "- sens (facultatif, type \"measurable\" seulement) dit comment juger la mesure : \"=\" (par défaut : target ± tolerance), \"≤\" (au plus target), \"≥\" (au moins target) ou \"entre\" (de target, borne basse, à target2, borne haute). Pour \"≤\", \"≥\" et \"entre\", pas de tolerance. Écris sens dès que la source dit « max », « au plus », « min », « au moins » ou donne une plage : sans lui, la valeur est jugée « égale à target à la tolérance près » et une mesure meilleure que la cible serait refusée.",
    "- Ne remplis JAMAIS measured, status, date, operator, observations ni conclusion : c'est le terrain qui les remplit.",
    "- Un point = un sujet testable. 1 à 3 essais (validations) par point, chacun avec au moins un critère.",
    "- Aucune valeur inventée : si une cible n'est pas connue, laisse \"\" et dis-le dans description.",
    "- Plusieurs campagnes : { \"campaigns\": [ {...}, {...} ] }.",
    "",
    "Voici le contexte :",
    "<<< décris ici l'installation et ce que tu veux tester, ou colle tes notes >>>"
  ].join('\n');
  E.IA_PROMPT = IA_PROMPT;

  var paragraphes = function (t) { return String(t).split('\n\n').map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); };
  /** Alerte v19 (alert : un texte, OK) → Promise résolue à la fermeture. */
  function alerte(titre, texte) {
    return new Promise(function (ok) {
      ui.modale({ titre: titre, corps: paragraphes(texte), surFermeture: ok, actions: [{ libelle: 'OK', prim: true, fn: function () { ok(); } }] });
    });
  }
  var pluriel = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };

  /**
   * Branche l'IA et les fichiers sur la vue d'un projet (essais.js) : V = { code, projet, nomProjet, ecr, vivante, doc,
   * ecrire, question, ouvrirCampagne, cleP }. → { ia (🤖), exporter (↑, bouton), importer (↓, fichier choisi) }.
   */
  E.brancherFichiers = function (V) {
    /* ======================= 🤖 Préparer une campagne avec une IA ======================= */
    function ia() {
      if (!V.ecr) return;
      var liste = null;
      var corps = '<div class="ess-ia-etape"><b class="ess-ia-n" aria-hidden="true">1</b><div class="ess-ia-c">Copie le prompt et colle-le dans ton IA (Gemini, ChatGPT, Claude…). Discute avec elle de l’installation et de ce que tu veux tester, puis dis-lui « génère ».' +
        '<div class="ess-ia-boutons"><button type="button" class="btn" id="ess-ia-copier">📋 Copier le prompt</button> <button type="button" class="btn" id="ess-ia-voir" aria-controls="ess-ia-prompt" aria-expanded="false">Voir le prompt</button></div>' +
        '<textarea class="ess-ia-ta" id="ess-ia-prompt" rows="8" readonly hidden aria-label="Prompt à copier"></textarea></div></div>' +
        '<div class="ess-ia-etape"><b class="ess-ia-n" aria-hidden="true">2</b><div class="ess-ia-c"><label for="ess-ia-coller">Colle ici sa réponse (le JSON).</label>' +
        '<textarea class="ess-ia-ta" id="ess-ia-coller" rows="7" spellcheck="false" placeholder=\'{ "campaign": { "name": "…", "points": [ … ] } }\'></textarea>' +
        '<div id="ess-ia-apercu" aria-live="polite"></div></div></div>' +
        '<div class="ess-ia-etape"><b class="ess-ia-n" aria-hidden="true">3</b><div class="ess-ia-c">Importer : la campagne arrive dans le projet actif, en brouillon, avec ses points, essais et critères. Mesures, statuts et photos restent à faire sur le terrain. Tu peux ensuite tout modifier comme une campagne saisie à la main.</div></div>';
      var m = ui.modale({ titre: '🤖 Préparer une campagne avec une IA', corps: corps, classe: 'ess-ia-boite', surFermeture: function () {},
        actions: [{ libelle: 'Fermer' }, { libelle: 'Importer', prim: true, fn: importer }] });
      var rac = m.racine, $ = function (s) { return rac.querySelector(s); };
      $('header').insertAdjacentHTML('beforeend', '<a class="ess-aide" href="#aide/essais/essais-ia" title="Aide" aria-label="Aide : campagne préparée avec une IA">?</a>');
      var oui = rac.querySelector('footer .prim'), ta = $('#ess-ia-prompt');
      oui.id = 'ess-ia-oui'; oui.disabled = true;
      ta.value = IA_PROMPT;
      $('#ess-ia-copier').focus();
      // v19 iaCopier_ : presse-papiers, sinon le prompt affiché, sélectionné, copié par execCommand ; sinon on le dit
      $('#ess-ia-copier').addEventListener('click', function () {
        var b = this, libelle = b.textContent;
        var fini = function () { b.textContent = 'Copié ✓'; setTimeout(function () { b.textContent = libelle; }, COPIE_MS); };
        var secours = function () {
          ta.hidden = false; ta.focus(); ta.select();
          var ok = false;
          try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
          if (ok) fini(); else alerte('Copier le prompt', 'Copie automatique impossible : le prompt est affiché, sélectionne-le et copie-le à la main.');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(IA_PROMPT).then(fini, secours);
        else secours();
      });
      $('#ess-ia-voir').addEventListener('click', function () {
        ta.hidden = !ta.hidden;
        this.textContent = ta.hidden ? 'Voir le prompt' : 'Masquer le prompt';
        this.setAttribute('aria-expanded', String(!ta.hidden));
      });
      // v19 iaApercu_ : à chaque frappe ; Importer seulement quand l'aperçu est bon
      $('#ess-ia-coller').addEventListener('input', function () {
        var zone = $('#ess-ia-apercu'), txt = this.value;
        liste = null; oui.disabled = true;
        if (!txt.trim()) { zone.innerHTML = ''; return; }
        try {
          var l = R.lireIA(txt);
          R.controlerLot(l);
          zone.innerHTML = '<div class="ess-ia-apercu"><b>Prêt à importer dans « ' + esc(V.nomProjet) + ' »</b><ul>' + R.apercuIA(l).map(function (c) {
            return '<li><b>' + esc(c.nom) + '</b> — ' + pluriel(c.points, 'point') + ', ' + pluriel(c.essais, 'essai') + ', ' + pluriel(c.criteres, 'critère') +
              (c.sans ? ' <span class="ess-ia-ambre">· ' + pluriel(c.sans, 'point') + ' sans critère (à compléter)</span>' : '') +
              (c.sensInconnus ? ' <span class="ess-ia-ambre">· ' + pluriel(c.sensInconnus, 'critère') + ' au sens non reconnu, lu' + (c.sensInconnus > 1 ? 's' : '') + ' « = » (à corriger)</span>' : '') + '</li>';
          }).join('') + '</ul></div>';
          liste = l; oui.disabled = false;
        } catch (e) { zone.innerHTML = '<div class="ess-ia-err" role="alert">' + esc(e.message || String(e)) + '</div>'; }
      });
      /** v19 iaImporter_ : une op ; la dernière campagne importée s'ouvre, aucun point ouvert ; la boîte se ferme. */
      function importer() {
        if (!liste || !liste.length) return false;
        var op = M.nouvelOp(), base = 'cmp-' + op.replace(/^op-/, '');
        var x = { operation: 'importerCampagnes', campagnes: JSON.parse(JSON.stringify(liste)), creeLe: new Date().toISOString() };
        return V.ecrire(x, { op: op }).then(function (d) {
          var miennes = ((d && d.campagnes) || []).filter(function (c) { return c.id === base || c.id.indexOf(base + '-') === 0; });
          var derniere = miennes[miennes.length - 1];
          if (derniere && V.vivante()) V.ouvrirCampagne(derniere.id);
        });
      }
      return m;
    }

    /* ======================= ↑ Exporter (v19 exportBackup) ======================= */
    var exportEnCours = false;
    function exporter(b) {
      if (exportEnCours) return;
      exportEnCours = true;
      var libelle = b ? b.textContent : '';
      var poser = function (t) { if (b) b.textContent = t; };
      poser('⏳ Export…');
      var S = AP2.essaisSauvegarde;
      // v19 : « ⏳ Préparation… » pendant la lecture des projets
      setTimeout(function () { if (exportEnCours) poser('⏳ Préparation…'); }, 0);
      S.sauvegarder(M.aujourdhui(), V.doc() ? V.cleP : '').then(function (r) {
        exportEnCours = false;
        ui.telecharger(r.nom, r.texte, 'application/json');
        var t = r.bilan.complet ? '✓ Exporté (' + r.photos + ' image' + (r.photos !== 1 ? 's' : '') + ')' : '⚠ Export INCOMPLET';
        poser(t);
        ui.toast(t, r.bilan.complet ? 'ok' : 'nok');
        setTimeout(function () { poser(libelle); }, r.bilan.complet ? EXPORTE_MS : INCOMPLET_MS);
        if (!r.bilan.complet) alerte('Export incomplet', '⚠ Le fichier est téléchargé, mais il est INCOMPLET : ' + r.bilan.texte + '.\n\nReviens en ligne puis recommence avant de t\'en servir comme sauvegarde.');
      }, function (e) {
        exportEnCours = false;
        poser(libelle);
        alerte('Exporter', 'Erreur lors de l\'export : ' + (e && e.message ? e.message : String(e)));
      });
    }

    /* ======================= ↓ Importer (v19 fileInputRestore) ======================= */
    var importEnCours = false;
    function lireFichier(f) {
      return new Promise(function (ok, ko) {
        var rd = new FileReader();
        rd.onload = function () { ok(String(rd.result || '')); };
        rd.onerror = function () { ko(rd.error || new Error('lecture impossible')); };
        rd.readAsText(f);
      });
    }
    var erreur = function (m) { return alerte('Importer une sauvegarde', 'Erreur lors de la restauration :\n\n' + m); };
    function importerFichier(f) {
      if (!V.ecr || importEnCours || !f) return Promise.resolve();
      importEnCours = true;
      var S = AP2.essaisSauvegarde;
      return lireFichier(f).then(function (texte) {
        var o;
        try { o = JSON.parse(texte); } catch (e) { return erreur('Fichier JSON invalide ou corrompu.'); }
        var l = S.lire(o);
        if (l.refus) return erreur(l.message);
        var n = S.compter(l.blocs);
        return S.preparer(l.blocs, { code: V.code, projet: V.projet }).then(function (p) {
          return S.verifier(p.cibles).then(function (cause) {
            if (cause) return erreur('Sauvegarde invalide : ' + cause + '\n\nRien n\'a été écrit.');
            return V.question('Importer une sauvegarde', R.texteRestauration(n.campagnes, n.points, n.images, p.absents, V.nomProjet)).then(function (ok) {
              if (!ok) return;
              return S.restaurer(p.cibles).then(function (r) { return compteRendu(r); });
            });
          });
        });
      }).then(null, function (e) { return erreur(e && e.message ? e.message : String(e)); }).then(function () { importEnCours = false; });
    }
    /** Ce que la restauration a fait (v19 : jamais de silence sur ce qui n'est pas enregistré ni parti), puis les essais comparés. */
    function compteRendu(r) {
      if (r.annule) { ui.toast('Import annulé : photos non enregistrées', 'nok'); return; }
      var suite = Promise.resolve();
      var puis = function (t, x) { suite = suite.then(function () { return alerte(t, x); }); };
      if (r.echecs.length) puis('Import incomplet', '⚠ Import INCOMPLET : non enregistré sur cet appareil (stockage plein) pour : ' + r.echecs.join(', ') + '.\n\nLibère de la place (exporte une sauvegarde, archive un projet) puis recommence : l\'import fusionne, rien ne sera doublé.');
      else if (r.enAttente.length) puis('Envoi en attente', 'Restauré sur cet appareil, mais pas encore envoyé au serveur pour : ' + r.enAttente.join(', ') + '.\n\nL\'envoi repartira seul au retour du réseau ; ne vide pas les données du navigateur d\'ici là.');
      if (r.refus.length) puis('Import incomplet', '⚠ Import INCOMPLET : ' + r.refus.length + ' photo' + (r.refus.length > 1 ? 's' : '') + ' refusée' + (r.refus.length > 1 ? 's' : '') + ' (' + r.refus[0] + ').\n\nElles restent sur cet appareil (fenêtre Synchronisation : Réessayer ou Abandonner) ; recommencer l\'import ne double rien.');
      var bilan = R.texteValidations(r.rapport);
      if (bilan) puis('Restauration', bilan);
      return suite;
    }

    return { ia: ia, exporter: exporter, importer: importerFichier };
  };
})();
