/* Dépôt Drive des impressions, avec leur file sur l'appareil (v19 apDeposerImpression_, Charpente « archivecr »).
   Un document imprimé (fiche d'intervention 🖨, dossier complet des Essais 📚 pour diffusion) ou déposé (rapport complet
   des Interventions, dossier des Essais : 📤) part d'abord dans une file gardée sur
   l'appareil (IndexedDB : le document embarque ses photos), puis au serveur. Hors ligne, serveur occupé ou page
   rechargée pendant l'envoi, il y reste et repart tout seul : au démarrage (une fois le magasin chargé), au retour du
   réseau. Une réimpression remplace l'entrée en attente du même document (même clé : la série d'une fiche, le nom d'un
   rapport) ; le serveur remplace le fichier du même nom, donc un renvoi ne fait jamais de doublon.
   Bandeaux fixes en haut de page, empilés, ✕ pour fermer (v19 apImprBandeau_) :
     ✓ PDF déposé dans <dossier> (<nom>)                                  vert, 8 s
     ⚠ « nom » pas encore déposé dans <dossier> : <cause>. Gardé sur…     rouge, reste
     ⚠ « nom » pas déposé dans <dossier> : <cause>          [Réessayer]   rouge, reste
     ℹ Pas de dépôt de « nom » : le projet « … » est archivé : rien n’est déposé dans le Drive.   info
     ℹ Copie de relecture : non déposée dans le Drive (…)                info, 8 s (annoncer : rien n'est déposé)
   Une entrée = { cle, domaine, code, projet, genre, numero?, params?, jour, html, nom (sans extension), ou (dossier
   affiché) } ; params = champs propres au domaine, ajoutés à l'appel deposer (Essais : campagne, campagneNom, revision). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var A = window.AP2_AMORCE || {};
  var NOM = 'ap2-depots:' + (A.cible || 'app') + ':' + ((A.moi && A.moi.email) || 'anonyme');
  var DELAI_MS = 300000;   // conversion en PDF d'un document lourd (v19 : 300 s)
  var VERT_MS = 8000;
  var memoire = {};        // repli si IndexedDB est refusé (navigation privée) : rien ne survit au rechargement
  var enCours = {};        // clé → jeton de l'entrée en vol (une reprise ne la renvoie pas)
  var base = null, numero = 0;
  var affiches = [];       // bandeaux à l'écran : { id, cle, texte, genre, refaire }

  /* ---------- File sur l'appareil (même mécanique que les photos : connexion rouverte si le navigateur l'a perdue) ---------- */
  function ouvrir() {
    if (!base) base = new Promise(function (ok) {
      try {
        var r = indexedDB.open(NOM, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('depots', { keyPath: 'id' }); };
        r.onsuccess = function () {
          var db = r.result;
          db.onclose = function () { base = null; };
          db.onversionchange = function () { try { db.close(); } catch (e) { /* déjà fermée */ } base = null; };
          ok(db);
        };
        r.onerror = function () { ok(null); };
        r.onblocked = function () { ok(null); };
      } catch (e) { ok(null); }
    });
    return base;
  }
  function transaction(mode, fn, repli) {
    return ouvrir().then(function (db) {
      if (!db) return repli();
      return new Promise(function (ok, ko) {
        var t, r;
        try { t = db.transaction('depots', mode); r = fn(t.objectStore('depots')); } catch (e) { base = null; ko(e); return; }
        t.oncomplete = function () { ok(r ? r.result : undefined); };
        var echec = function () { base = null; ko(new Error('File des dépôts non écrite sur cet appareil.')); };
        t.onerror = echec;
        t.onabort = echec;
      });
    });
  }
  var poser = function (d) { return transaction('readwrite', function (s) { return s.put(d); }, function () { memoire[d.id] = d; }); };
  var lire = function (cle) { return transaction('readonly', function (s) { return s.get(cle); }, function () { return memoire[cle]; }); };
  var tous = function () { return transaction('readonly', function (s) { return s.getAll(); }, function () { return Object.keys(memoire).map(function (k) { return memoire[k]; }); }); };
  /** Retire l'entrée si c'est encore celle-là (une réimpression a pu la remplacer pendant l'envoi). */
  function retirer(d) {
    return lire(d.cle).then(function (x) {
      if (!x || x.jeton !== d.jeton) return;
      return transaction('readwrite', function (s) { return s.delete(d.id); }, function () { delete memoire[d.id]; });
    }).catch(function () { /* au pire, renvoyée une fois de plus : le serveur remplace le fichier */ });
  }

  /* ---------- Bandeaux ---------- */
  var esc = function (s) { return AP2.ui ? AP2.ui.esc(s) : String(s); };
  function peindre() {
    if (typeof document === 'undefined' || !document.body) return;
    var z = document.getElementById('depots');
    if (!z) { z = document.createElement('div'); z.id = 'depots'; z.className = 'depots'; document.body.appendChild(z); }
    z.innerHTML = affiches.map(function (b) {
      return '<div class="depot-bandeau ' + b.genre + '" role="' + (b.genre === 'ko' ? 'alert' : 'status') + '" data-bandeau="' + b.id + '">' +
        '<span>' + esc(b.texte) + '</span>' +
        (b.refaire ? '<button type="button" class="btn petit" data-reessayer>Réessayer</button>' : '') +
        '<button type="button" class="depot-fermer" data-fermer aria-label="Fermer">✕</button></div>';
    }).join('');
  }
  if (typeof document !== 'undefined') document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-bandeau]');
    if (!b) return;
    var x = affiches.filter(function (a) { return String(a.id) === b.dataset.bandeau; })[0];
    if (!x) return;
    if (e.target.closest('[data-fermer]')) { enlever(x.id); return; }
    if (e.target.closest('[data-reessayer]')) { enlever(x.id); x.refaire(); }
  });
  function enlever(id) { affiches = affiches.filter(function (a) { return a.id !== id; }); peindre(); }
  /** Un bandeau par document : le nouveau remplace celui du même document (le rouge « pas encore déposé » part au dépôt). */
  function bandeau(cle, texte, genre, refaire, ms) {
    var id = ++numero;
    affiches = affiches.filter(function (a) { return a.cle !== cle; }).concat([{ id: id, cle: cle, texte: texte, genre: genre, refaire: refaire || null }]);
    peindre();
    if (genre === 'ok' || ms) setTimeout(function () { enlever(id); }, ms || VERT_MS);
  }

  /* ---------- Envoi ---------- */
  var passagere = function (e) { return e.code === 'RESEAU' || e.code === 'OCCUPE'; };
  function attente(d, cause) {
    bandeau(d.cle, '⚠ « ' + d.nom + ' » pas encore déposé dans ' + d.ou + ' : ' + cause + '. Gardé sur cet appareil, renvoyé tout seul au retour du réseau.', 'ko');
    return { etat: 'attente', cause: cause };
  }
  /** Envoie une entrée (gardée ou non sur l'appareil) → { etat: 'ok' | 'attente' | 'echec' | 'refus', … }. */
  function envoyer(d, garde) {
    var M = AP2.magasin;
    if (!M.etat().enLigne) {
      if (enCours[d.cle] === d.jeton) delete enCours[d.cle];
      if (garde) return Promise.resolve(attente(d, 'hors ligne'));
      return Promise.resolve(echec(d, 'hors ligne, et l’appareil n’a pas pu le garder'));
    }
    enCours[d.cle] = d.jeton;
    var x = { code: d.code, projet: d.projet, genre: d.genre, jour: d.jour, html: d.html };
    if (d.genre === 'fiche') x.numero = d.numero;
    if (d.params) Object.keys(d.params).forEach(function (k) { if (!(k in x)) x[k] = d.params[k]; });
    return M.appel(d.domaine, 'deposer', x, DELAI_MS).then(function (r) {
      if (enCours[d.cle] === d.jeton) delete enCours[d.cle];
      retirer(d);
      bandeau(d.cle, '✓ PDF déposé dans ' + d.ou + ' (' + r.nom + ')' + (r.avertissement ? ' — ' + r.avertissement : ''), 'ok');
      return { etat: 'ok', nom: r.nom, avertissement: r.avertissement || '' };
    }, function (e) {
      if (enCours[d.cle] === d.jeton) delete enCours[d.cle];
      // v19 apDeposerImpression_ : « ℹ Pas de dépôt de « nom » : le projet « … » est archivé : rien n’est déposé dans le Drive. »
      if (e.code === 'ARCHIVE') { retirer(d); bandeau(d.cle, 'ℹ Pas de dépôt de « ' + d.nom + ' » : ' + e.message + '.', 'info'); return { etat: 'refus', cause: e.message }; }
      if (passagere(e) && garde) return attente(d, e.code === 'OCCUPE' ? 'serveur occupé' : 'pas de réponse du serveur');
      retirer(d);
      return echec(d, e.message);
    });
  }
  /** Échec définitif : l'entrée quitte la file ; « Réessayer » la renvoie (v19 : refaire). */
  function echec(d, cause) {
    bandeau(d.cle, '⚠ « ' + d.nom + ' » pas déposé dans ' + d.ou + ' : ' + cause, 'ko', function () { D.deposer(d); });
    return { etat: 'echec', cause: cause };
  }

  var D = AP2.depots = {
    /**
     * Dépose un document : rangé dans la file (remplace l'entrée de même clé), puis envoyé. Rend le résultat
     * { etat, nom?, avertissement?, cause? } ; jamais rejetée (le bandeau dit ce qu'il en est).
     */
    deposer: function (d) {
      d = JSON.parse(JSON.stringify(d));
      d.id = d.cle;   // clé de la file : une réimpression du même document remplace l'entrée en attente
      d.jeton = Date.now().toString(36) + '-' + (++numero);
      enCours[d.cle] = d.jeton;   // une reprise qui tomberait pendant la mise en file ne l'envoie pas une 2e fois
      return poser(d).then(function () { return true; }, function () { return false; }).then(function (garde) { return envoyer(d, garde); });
    },
    /** Renvoie ce qui attend dans la file (démarrage, retour du réseau, après chaque synchronisation). */
    reprendre: function () {
      var M = AP2.magasin;
      if (!M || !M.etat().enLigne) return Promise.resolve([]);
      return tous().then(function (l) {
        return Promise.all((l || []).filter(function (d) { return d && d.html && !enCours[d.cle]; }).map(function (d) { return envoyer(d, true); }));
      }, function () { return []; });
    },
    /** Entrées en attente sur l'appareil (sans le document) : [{ cle, nom, genre, code, projet }]. */
    enAttente: function () {
      return tous().then(function (l) { return (l || []).map(function (d) { return { cle: d.cle, nom: d.nom, genre: d.genre, code: d.code, projet: d.projet }; }); });
    },
    /**
     * Bandeau sans dépôt (v19 apImprBandeau_ : la copie de relecture du dossier des Essais). Remplace celui du même
     * document ; part seul après ms (sinon ✕). genre : 'ok' | 'ko' | 'info'.
     */
    annoncer: function (cle, texte, genre, ms) { bandeau(cle, texte, genre || 'info', null, ms); },
    /** Bandeaux affichés (texte et genre), du plus ancien au plus récent. */
    bandeaux: function () { return affiches.map(function (b) { return { texte: b.texte, genre: b.genre, reessayer: !!b.refaire }; }); }
  };
  if (AP2.magasin && AP2.magasin.apresSynchro) AP2.magasin.apresSynchro(function () { D.reprendre(); });
})();
