/* Magasin local : tout est chargé à la connexion, la navigation continue si le réseau tombe, les saisies faites
   hors ligne attendent dans une file et partent dans l'ordre au retour du réseau.

   - Lecture : les affaires sont préchargées (affaires.tout) et gardées dans le navigateur (localStorage, par
     projet et par compte). Un rechargement de page en ligne affiche donc tout de suite la dernière copie.
   - Écriture en ligne : envoyée au serveur ; si le réseau tombe pendant l'envoi, elle bascule dans la file.
   - Écriture hors ligne : appliquée tout de suite sur la copie locale (« projection » fournie par le domaine),
     puis rangée dans la file avec un identifiant unique (op). Le serveur ignore un op déjà appliqué : un renvoi
     après une réponse perdue ne crée jamais de doublon.
   - Synchronisation : dans l'ordre de saisie. La révision vue par l'utilisateur est contrôlée par le serveur :
     si quelqu'un a modifié l'affaire entre-temps, l'op passe « en conflit » et l'utilisateur choisit
     (réappliquer sur la version actuelle, ou abandonner). Rien n'est écrasé en silence.
   Limite Apps Script : la page elle-même ne peut pas être rechargée sans réseau ; tant que l'onglet reste
   ouvert, tout fonctionne. Pour l'instant seules les affaires passent par le magasin ; les domaines suivants
   s'y brancheront de la même façon. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var A = window.AP2_AMORCE || {};
  var moi = (A.moi && A.moi.email) || '';
  var CLE = 'ap2:' + (A.cible || 'app') + ':' + (moi || 'anonyme');
  var PING_MS = 15000;
  var etat = { liste: [], docs: {}, file: [], le: null };
  var enLigne = true, synchro = false, ping = null, ecouteurs = [], projections = {};

  var copie = function (o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); };
  function sauver() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) { /* stockage plein ou interdit : la session continue en mémoire */ } }
  function restaurer() {
    try { var s = JSON.parse(localStorage.getItem(CLE) || 'null'); if (s && s.docs && Array.isArray(s.file)) etat = s; } catch (e) { /* copie illisible : on repart du serveur */ }
  }

  function resume() {
    var parEtat = function (x) { return etat.file.filter(function (o) { return o.etat === x; }); };
    return { enLigne: enLigne, synchro: synchro, attente: parEtat('attente').length, conflits: parEtat('conflit'), refusees: parEtat('refusee'), le: etat.le };
  }
  function signaler() { var r = resume(); ecouteurs.slice().forEach(function (f) { try { f(r); } catch (e) { console.error(e); } }); }

  function idOp() { return 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  function resumeDe(d) { return { code: d.code, nom: d.nom, client: d.client, site: d.site, statut: d.statut, projets: d.projets.length, rev: d.rev, modifie: d.modifie, local: !!d._local }; }
  function majListe(d) {
    var r = resumeDe(d), i = etat.liste.map(function (a) { return a.code; }).indexOf(d.code);
    if (i >= 0) etat.liste[i] = r; else etat.liste.unshift(r);
  }
  function enAttente(code) { return etat.file.some(function (o) { return o.code === code && (o.etat === 'attente' || o.etat === 'conflit'); }); }

  /** Réapplique les ops non encore acceptées sur la dernière copie du serveur. */
  function reprojeter() {
    etat.file.forEach(function (o) {
      if (o.etat !== 'attente' && o.etat !== 'conflit') return;
      var p = projections[o.a]; if (!p) return;
      try { var d = p(copie(etat.docs[o.code]) || null, o.x, moi); etat.docs[o.code] = d; majListe(d); } catch (e) { /* projection devenue impossible : le serveur tranchera */ }
    });
  }

  function passerHorsLigne() {
    if (!enLigne) return;
    enLigne = false;
    clearInterval(ping);
    ping = setInterval(sonder, PING_MS);
    signaler();
  }
  function passerEnLigne() {
    clearInterval(ping); ping = null;
    if (enLigne) return;
    enLigne = true;
    signaler();
    synchroniser();
  }
  function sonder() { AP2.rpcBrut('session', 'moi').then(passerEnLigne, function () { /* toujours hors ligne */ }); }

  /** Appel réseau surveillé : une panne réseau fait passer hors ligne, une réponse fait repasser en ligne. */
  function appel(d, a, x) {
    return AP2.rpcBrut(d, a, x).then(function (r) { if (!enLigne) passerEnLigne(); return r; }, function (e) {
      if (e.code === 'RESEAU') passerHorsLigne();
      throw e;
    });
  }

  function rafraichir() {
    return appel('affaires', 'tout').then(function (t) {
      var anciens = etat.docs;
      etat.liste = t.liste;
      etat.docs = t.docs;
      // les affaires non préchargées mais déjà ouvertes restent consultables
      Object.keys(anciens).forEach(function (k) { if (!etat.docs[k] && t.liste.some(function (a) { return a.code === k; })) etat.docs[k] = anciens[k]; });
      etat.le = t.le;
      reprojeter(); sauver(); signaler();
      return etat.liste;
    });
  }

  function synchroniser() {
    if (synchro || !enLigne) return Promise.resolve();
    var aFaire = etat.file.filter(function (o) { return o.etat === 'attente'; });
    if (!aFaire.length) return Promise.resolve();
    synchro = true; signaler();
    var revServeur = {}, bloques = {};
    etat.file.forEach(function (o) { if (o.etat === 'conflit') bloques[o.code] = true; });
    var coupure = false;
    var suite = aFaire.reduce(function (p, op) {
      return p.then(function () {
        if (coupure || bloques[op.code]) return;
        var x = copie(op.x);
        if (revServeur[op.code] !== undefined) x.rev = revServeur[op.code];
        return AP2.rpcBrut('affaires', op.a, x).then(function (doc) {
          etat.file = etat.file.filter(function (o) { return o.id !== op.id; });
          etat.docs[op.code] = doc; majListe(doc);
          revServeur[op.code] = doc.rev;
        }, function (e) {
          if (e.code === 'RESEAU') { coupure = true; return; }
          op.etat = e.code === 'CONFLIT' ? 'conflit' : 'refusee';
          op.message = e.code === 'CONFLIT'
            ? e.message.replace(/^Modifié entre-temps/, 'Modifiée sur le serveur pendant que vous étiez hors ligne').replace(/\. Rechargez.*$/, '.') + ' Réappliquer : vos champs remplacent les siens, le reste de ses changements est conservé.'
            : e.message;
          bloques[op.code] = true;
        });
      });
    }, Promise.resolve());
    return suite.then(function () {
      synchro = false;
      if (coupure) { passerHorsLigne(); reprojeter(); sauver(); signaler(); return; }
      sauver(); signaler();
      return rafraichir().catch(function () { /* la prochaine connexion rafraîchira */ });
    });
  }

  function mettreEnFile(action, x) {
    var p = projections[action];
    if (!p) return Promise.reject(new Error('Cette action demande le réseau : réessayez quand la connexion sera revenue.'));
    var base = etat.docs[x.code] || null;
    var d;
    try { d = p(copie(base), x, moi); } catch (e) { return Promise.reject(e); }
    etat.file.push({ id: x.op, a: action, x: x, code: x.code, etat: 'attente', le: new Date().toISOString(), quoi: projections[action].quoi ? projections[action].quoi(x) : action });
    etat.docs[x.code] = d; majListe(d);
    sauver(); signaler();
    if (enLigne) synchroniser();
    return Promise.resolve(d);
  }

  AP2.magasin = {
    /** Enregistre la projection locale d'une action : function (doc|null, x, email) → doc (lève si invalide). */
    projeter: function (action, fn, quoi) { projections[action] = fn; fn.quoi = quoi; },
    sur: function (fn) { ecouteurs.push(fn); return function () { ecouteurs = ecouteurs.filter(function (f) { return f !== fn; }); }; },
    etat: resume,
    file: function () { return copie(etat.file); },
    estCharge: function () { return !!etat.le; },
    liste: function () { return copie(etat.liste); },
    affaire: function (code) { return copie(etat.docs[String(code || '').toUpperCase()]) || null; },
    rafraichir: rafraichir,
    synchroniser: synchroniser,
    passerHorsLigne: passerHorsLigne,
    sonder: sonder,
    appel: appel,

    /** Version fraîche d'une affaire si le réseau est là, sinon la copie locale. */
    lireAffaire: function (code) {
      code = String(code || '').toUpperCase();
      if (!enLigne || enAttente(code)) {
        var c = etat.docs[code];
        return c ? Promise.resolve(copie(c)) : Promise.reject(new Error('Affaire ' + code + ' non disponible hors ligne (elle n\'était pas chargée avant la coupure).'));
      }
      return appel('affaires', 'lire', { code: code }).then(function (d) {
        etat.docs[code] = d; majListe(d); reprojeter(); sauver(); signaler();
        return copie(etat.docs[code]);
      }, function (e) {
        if (e.code === 'RESEAU' && etat.docs[code]) return copie(etat.docs[code]);
        throw e;
      });
    },

    /** Écrit (action du domaine affaires). Résout avec le document (marqué _local s'il attend la synchronisation). */
    ecrire: function (action, x) {
      x = copie(x);
      x.code = String(x.code || '').trim().toUpperCase();
      x.op = idOp();
      if (!enLigne || enAttente(x.code)) return mettreEnFile(action, x);
      return appel('affaires', action, x).then(function (doc) {
        etat.docs[doc.code] = doc; majListe(doc); sauver(); signaler();
        return copie(doc);
      }, function (e) {
        if (e.code === 'RESEAU') return mettreEnFile(action, x);
        throw e;
      });
    },

    /** Conflit ou refus : 'reappliquer' (sur la version actuelle du serveur) ou 'abandonner'. */
    resoudre: function (id, choix) {
      var op = etat.file.filter(function (o) { return o.id === id; })[0];
      if (!op) return Promise.resolve();
      if (choix === 'abandonner') {
        etat.file = etat.file.filter(function (o) { return o.id !== id; });
        sauver(); signaler();
        return enLigne ? rafraichir().then(function () { return AP2.magasin.lireAffaire(op.code).catch(function () {}); }) : Promise.resolve();
      }
      return appel('affaires', 'lire', { code: op.code }).then(function (d) {
        etat.docs[op.code] = d;
        op.x.rev = d.rev; op.etat = 'attente'; delete op.message;
        etat.file.filter(function (o) { return o.code === op.code && o.etat === 'conflit'; }).forEach(function (o) { o.x.rev = d.rev; o.etat = 'attente'; delete o.message; });
        reprojeter(); sauver(); signaler();
        return synchroniser();
      });
    },

    demarrer: function () {
      restaurer();
      signaler();
      window.addEventListener('online', sonder);
      window.addEventListener('offline', passerHorsLigne);
      return synchroniser().then(rafraichir).catch(function (e) { if (e.code !== 'RESEAU') console.error(e); });
    }
  };
})();
