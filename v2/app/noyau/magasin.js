/* Magasin local : tout est chargé à la connexion, la navigation continue si le réseau tombe, les saisies faites
   hors ligne attendent dans une file et partent dans l'ordre au retour du réseau.

   Les images des photos ne vont pas dans localStorage (trop petit) : AP2.photos les garde dans IndexedDB ; l'op
   « photo » de la file ne contient que la référence, l'image est jointe au moment de l'envoi.

   Documents gardés (localStorage, par projet et par compte) :
     clé '<code>'                    → document d'affaire          (rpc affaires.*)
     clé 'chantier:<code>/<prj-id>'  → document du Suivi chantier  (rpc chantier.*)
   plus des « copies » de lecture seule (agenda, mails) affichées hors ligne avec leur date.

   - Écriture en ligne : envoyée au serveur ; si le réseau tombe pendant l'envoi, elle bascule dans la file.
   - Écriture hors ligne : appliquée tout de suite sur la copie locale (projection), rangée dans la file avec un
     identifiant unique (op) ; le serveur ignore un op déjà appliqué (pas de doublon après une réponse perdue).
   - Synchronisation dans l'ordre ; révision contrôlée par le serveur ; conflit → l'utilisateur choisit
     (réappliquer sur la version actuelle, ou abandonner). Rien n'est écrasé en silence.
   Limite Apps Script : la page ne peut pas être rechargée sans réseau ; tant que l'onglet reste ouvert, tout marche. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var A = window.AP2_AMORCE || {};
  var moi = (A.moi && A.moi.email) || '';
  var CLE = 'ap2:' + (A.cible || 'app') + ':' + (moi || 'anonyme');
  var PING_MS = 15000;
  var etat = { liste: [], docs: {}, file: [], copies: {}, le: null };
  var enLigne = true, synchro = false, ping = null, ecouteurs = [], projections = {};

  var copie = function (o) { return o === undefined || o === null ? null : JSON.parse(JSON.stringify(o)); };
  function sauver() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) { /* stockage plein ou interdit : la session continue en mémoire */ } }
  function restaurer() {
    try { var s = JSON.parse(localStorage.getItem(CLE) || 'null'); if (s && s.docs && Array.isArray(s.file)) { etat = s; etat.copies = etat.copies || {}; } } catch (e) { /* copie illisible : on repart du serveur */ }
  }
  function resume() {
    var parEtat = function (x) { return etat.file.filter(function (o) { return o.etat === x; }); };
    return { enLigne: enLigne, synchro: synchro, attente: parEtat('attente').length, conflits: parEtat('conflit'), refusees: parEtat('refusee'), le: etat.le,
      photos: etat.file.filter(function (o) { return o.a === 'envoyerPhoto' && o.etat === 'attente'; }).length };
  }
  function signaler() { var r = resume(); ecouteurs.slice().forEach(function (f) { try { f(r); } catch (e) { console.error(e); } }); }
  function idOp() { return 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  /** Identifiant de la photo créée par une op « photo » (même règle que CHANTIER_ : préfixe + base de l'op). */
  var idPhoto = function (op) { return 'pho-' + String(op).replace(/^op-/, ''); };
  /** Complète une requête avant envoi : une op « photo » emporte son image, relue sur l'appareil. */
  function preparer(op, x) {
    if (op.a !== 'envoyerPhoto') return Promise.resolve(x);
    return AP2.photos.local(idPhoto(op.id)).then(function (enr) {
      if (!enr || !enr.donnees) { var e = new Error('Image introuvable sur cet appareil (stockage du navigateur effacé ?) : abandonnez cette photo et reprenez-la.'); e.code = 'PHOTO_ABSENTE'; throw e; }
      x.donnees = enr.donnees;
      return x;
    });
  }
  function envoye(op) { if (op.a === 'envoyerPhoto') AP2.photos.marquerEnvoyee(idPhoto(op.id)); }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  var cleChantier = function (code, projet) { return 'chantier:' + code + '/' + projet; };
  function resumeDe(d) { return { code: d.code, nom: d.nom, client: d.client, site: d.site, statut: d.statut, projets: d.projets.length, rev: d.rev, modifie: d.modifie, local: !!d._local }; }
  function poser(cle, d) {
    etat.docs[cle] = d;
    if (cle.indexOf(':') < 0) {
      var r = resumeDe(d), i = etat.liste.map(function (a) { return a.code; }).indexOf(d.code);
      if (i >= 0) etat.liste[i] = r; else etat.liste.unshift(r);
    }
  }
  function enAttente(cle) { return etat.file.some(function (o) { return o.cle === cle && (o.etat === 'attente' || o.etat === 'conflit'); }); }

  /** Projection locale d'une op : d'abord celle déclarée par le domaine, sinon CHANTIER_ pour le chantier. */
  function projeter(op, doc) {
    var p = projections[op.d + '.' + op.a];
    if (p) return p(doc, op.x, moi);
    if (op.d === 'chantier' && (op.a === 'appliquer' || op.a === 'envoyerPhoto')) {
      var d = doc || CHANTIER_.vide(op.x.code, op.x.projet);
      try { CHANTIER_.appliquer(d, op.x, { par: moi, le: op.le, op: op.id }); }
      catch (e) { throw new Error(e.message); }
      d._local = true;
      // Marquer les éléments touchés (créés par cette op, ou visés par son id) : « en attente de synchronisation ».
      var base = op.id.replace(/^op-/, '');
      ['actions', 'forcages', 'notes', 'rdv', 'mails'].forEach(function (k) {
        (d[k] || []).forEach(function (el) { if (el.id === op.x.id || String(el.id).indexOf('-' + base) > 0) el._local = true; });
      });
      return d;
    }
    throw new Error('Cette action demande le réseau : réessayez quand la connexion sera revenue.');
  }
  function reprojeter() {
    etat.file.forEach(function (o) {
      if (o.etat !== 'attente' && o.etat !== 'conflit') return;
      try { poser(o.cle, projeter(o, copie(etat.docs[o.cle]))); } catch (e) { /* projection devenue impossible : le serveur tranchera */ }
    });
  }

  function passerHorsLigne() {
    if (!enLigne) return;
    enLigne = false;
    clearInterval(ping); ping = setInterval(sonder, PING_MS);
    signaler();
  }
  function passerEnLigne() {
    clearInterval(ping); ping = null;
    if (enLigne) return;
    enLigne = true; signaler(); synchroniser();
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
      var anciens = etat.docs, connus = {};
      t.liste.forEach(function (a) { connus[a.code] = true; });
      etat.liste = t.liste;
      etat.docs = {};
      Object.keys(t.docs).forEach(function (k) { etat.docs[k] = t.docs[k]; });
      Object.keys(t.chantiers || {}).forEach(function (k) { etat.docs[k] = t.chantiers[k]; });
      // documents déjà ouverts mais hors préchargement : gardés tant que l'affaire existe
      Object.keys(anciens).forEach(function (k) { var code = k.replace(/^chantier:/, '').split('/')[0]; if (!etat.docs[k] && connus[code]) etat.docs[k] = anciens[k]; });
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
    var revServeur = {}, bloques = {}, coupure = false;
    etat.file.forEach(function (o) { if (o.etat === 'conflit') bloques[o.cle] = true; });
    var suite = aFaire.reduce(function (p, op) {
      return p.then(function () {
        if (coupure || bloques[op.cle]) return;
        var x = copie(op.x);
        if (revServeur[op.cle] !== undefined) x.rev = revServeur[op.cle];
        return preparer(op, x).then(function (x2) { return AP2.rpcBrut(op.d, op.a, x2); }).then(function (doc) {
          etat.file = etat.file.filter(function (o) { return o.id !== op.id; });
          poser(op.cle, doc);
          revServeur[op.cle] = doc.rev;
          envoye(op);
        }, function (e) {
          if (e.code === 'RESEAU') { coupure = true; return; }
          op.etat = e.code === 'CONFLIT' ? 'conflit' : 'refusee';
          op.message = e.code === 'CONFLIT'
            ? e.message.replace(/^Modifié entre-temps/, 'Modifié sur le serveur pendant que vous étiez hors ligne').replace(/\. Rechargez.*$/, '.') + ' Réappliquer : votre saisie est rejouée sur la version actuelle, le reste de ses changements est conservé.'
            : e.message;
          bloques[op.cle] = true;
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

  /** Écriture générique : cle du document, rpc d/a, x (avec rev = révision vue), quoi = libellé pour la file ; idOp imposé (photo). */
  function ecrireDoc(cle, d, a, x, quoi, opImpose) {
    x = copie(x);
    x.op = opImpose || idOp();
    var op = { id: x.op, d: d, a: a, x: x, cle: cle, code: x.code, etat: 'attente', le: new Date().toISOString(), quoi: quoi };
    function enFile() {
      var doc;
      try { doc = projeter(op, copie(etat.docs[cle])); } catch (e) { return Promise.reject(e); }
      etat.file.push(op); poser(cle, doc); sauver(); signaler();
      if (enLigne) synchroniser();
      return Promise.resolve(copie(doc));
    }
    if (!enLigne || enAttente(cle)) return enFile();
    return preparer(op, copie(x)).then(function (x2) { return appel(d, a, x2); }).then(function (doc) { poser(cle, doc); sauver(); signaler(); envoye(op); return copie(doc); }, function (e) {
      if (e.code === 'RESEAU') return enFile();
      throw e;
    });
  }

  function lireDoc(cle, d, a, x, absent) {
    if (!enLigne || enAttente(cle)) {
      var c = etat.docs[cle];
      return c ? Promise.resolve(copie(c)) : (absent ? Promise.resolve(absent()) : Promise.reject(new Error('Non disponible hors ligne (pas chargé avant la coupure).')));
    }
    return appel(d, a, x).then(function (doc) { poser(cle, doc); reprojeter(); sauver(); signaler(); return copie(etat.docs[cle]); }, function (e) {
      if (e.code === 'RESEAU' && etat.docs[cle]) return copie(etat.docs[cle]);
      if (e.code === 'RESEAU' && absent) return absent();
      throw e;
    });
  }

  AP2.magasin = {
    aujourdhui: aujourdhui,
    /** Projection locale d'une action du domaine affaires : function (doc|null, x, email) → doc (lève si invalide). */
    projeter: function (action, fn, quoi) { projections['affaires.' + action] = fn; fn.quoi = quoi; },
    sur: function (fn) { ecouteurs.push(fn); return function () { ecouteurs = ecouteurs.filter(function (f) { return f !== fn; }); }; },
    etat: resume,
    file: function () { return copie(etat.file); },
    estCharge: function () { return !!etat.le; },
    liste: function () { return copie(etat.liste); },
    affaire: function (code) { return copie(etat.docs[String(code || '').toUpperCase()]); },
    /** Tous les chantiers connus : [{ cle, code, projet, doc }]. */
    chantiers: function () {
      return Object.keys(etat.docs).filter(function (k) { return k.indexOf('chantier:') === 0; }).map(function (k) {
        var p = k.slice(9).split('/'); return { cle: k, code: p[0], projet: p[1], doc: copie(etat.docs[k]) };
      });
    },
    chantier: function (code, projet) { return copie(etat.docs[cleChantier(code, projet)]); },
    rafraichir: rafraichir, synchroniser: synchroniser, passerHorsLigne: passerHorsLigne, sonder: sonder, appel: appel,

    lireAffaire: function (code) {
      code = String(code || '').toUpperCase();
      return lireDoc(code, 'affaires', 'lire', { code: code });
    },
    lireChantier: function (code, projet) {
      return lireDoc(cleChantier(code, projet), 'chantier', 'lire', { code: code, projet: projet }, function () { return CHANTIER_.vide(code, projet); });
    },

    /** Écrit une action du domaine affaires. */
    ecrire: function (action, x) {
      x = copie(x); x.code = String(x.code || '').trim().toUpperCase();
      var p = projections['affaires.' + action];
      return ecrireDoc(x.code, 'affaires', action, x, p && p.quoi ? p.quoi(x) : action);
    },
    /** Applique une opération du Suivi chantier (x.operation ∈ CHANTIER_.OPERATIONS) ; rev = celle du document affiché. */
    chantierAppliquer: function (code, projet, x) {
      var cle = cleChantier(code, projet), doc = etat.docs[cle];
      x = copie(x); x.code = code; x.projet = projet; x.rev = doc ? doc.rev : 0;
      if (x.operation === 'reporterAction' && !x.aujourdhui) x.aujourdhui = aujourdhui();
      var aff = etat.docs[code], prj = aff && aff.projets.filter(function (p) { return p.id === projet; })[0];
      return ecrireDoc(cle, 'chantier', 'appliquer', x, (prj ? prj.nom + ' · ' : '') + CHANTIER_.decrire(x));
    },

    /**
     * Ajoute une photo (data URL déjà réduite) à une action ou une info. L'image est d'abord rangée sur l'appareil,
     * puis envoyée avec l'op (ou plus tard, au retour du réseau). Renvoie le document projeté.
     */
    chantierPhoto: function (code, projet, idAction, donnees, legende) {
      var cle = cleChantier(code, projet), doc = etat.docs[cle], op = idOp();
      var x = { operation: 'ajouterPhoto', code: code, projet: projet, rev: doc ? doc.rev : 0, id: idAction, legende: legende || '' };
      var aff = etat.docs[code], prj = aff && aff.projets.filter(function (p) { return p.id === projet; })[0];
      return AP2.photos.garder(idPhoto(op), code, projet, donnees, false).then(function () {
        return ecrireDoc(cle, 'chantier', 'envoyerPhoto', x, (prj ? prj.nom + ' · ' : '') + CHANTIER_.decrire(x), op);
      }).then(function (d) { return d; }, function (e) { AP2.photos.oublier(idPhoto(op)); throw e; });
    },
    idPhoto: idPhoto,

    /** Dépose le PDF d'un CR émis (réseau requis). */
    deposerCR: function (code, projet, id, html) {
      var cle = cleChantier(code, projet);
      return appel('chantier', 'deposerCR', { code: code, projet: projet, id: id, html: html }).then(function (doc) { poser(cle, doc); reprojeter(); sauver(); signaler(); return copie(etat.docs[cle]); });
    },

    /** Copie de lecture seule (agenda, mails) : en ligne on relit, hors ligne on rend la dernière copie avec sa date. */
    copieLue: function (nom, d, a, x) {
      if (!enLigne) { var c = etat.copies[nom]; return Promise.resolve(c ? { valeur: c.valeur, le: c.le, ancienne: true } : null); }
      return appel(d, a, x).then(function (v) { etat.copies[nom] = { valeur: v, le: new Date().toISOString() }; sauver(); return { valeur: v, le: etat.copies[nom].le }; }, function (e) {
        var c = etat.copies[nom];
        if (e.code === 'RESEAU') return c ? { valeur: c.valeur, le: c.le, ancienne: true } : null;
        throw e;
      });
    },

    resoudre: function (id, choix) {
      var op = etat.file.filter(function (o) { return o.id === id; })[0];
      if (!op) return Promise.resolve();
      if (choix === 'abandonner') {
        etat.file = etat.file.filter(function (o) { return o.id !== id; });
        if (op.a === 'envoyerPhoto') AP2.photos.oublier(idPhoto(op.id));
        sauver(); signaler();
        return enLigne ? rafraichir().catch(function () {}) : Promise.resolve();
      }
      var relire = op.d === 'chantier' ? appel('chantier', 'lire', { code: op.x.code, projet: op.x.projet }) : appel('affaires', 'lire', { code: op.x.code });
      return relire.then(function (d) {
        etat.docs[op.cle] = d;
        etat.file.filter(function (o) { return o.cle === op.cle && (o.etat === 'conflit' || o.id === id); }).forEach(function (o) { o.x.rev = d.rev; o.etat = 'attente'; delete o.message; });
        reprojeter(); sauver(); signaler();
        return synchroniser();
      });
    },

    demarrer: function () {
      restaurer(); signaler();
      window.addEventListener('online', sonder);
      window.addEventListener('offline', passerHorsLigne);
      return synchroniser().then(rafraichir).catch(function (e) { if (e.code !== 'RESEAU') console.error(e); });
    }
  };
})();
