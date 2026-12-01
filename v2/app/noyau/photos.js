/* Photos du Suivi chantier côté navigateur.
   - Réduction avant tout : 1400 px au plus grand côté, JPEG (comme en v19) ; l'orientation de l'appareil photo est respectée.
   - Garde sur l'appareil dans IndexedDB (localStorage est bien trop petit pour des images) : une photo prise hors
     ligne attend là son envoi, et une photo déjà vue reste affichable sans réseau (cache). Une image en attente
     n'est jamais effacée par le cache : seules les images déjà envoyées sont libérées (plafond, stockage plein).
   - Lecture : d'abord l'appareil, sinon le serveur (chantier.lirePhoto) quand le réseau est là.
   Une image est toujours manipulée sous forme de data URL ('data:image/jpeg;base64,…') : c'est ce qu'on envoie au
   serveur et ce qu'on embarque dans un CR imprimé ou déposé en PDF. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var A = window.AP2_AMORCE || {};
  var NOM = 'ap2-photos:' + (A.cible || 'app') + ':' + ((A.moi && A.moi.email) || 'anonyme');
  var MAX_PX = 1400, QUALITE = 0.82;   // valeurs de la v19
  var CACHE_MAX = 60;        // images déjà envoyées gardées pour l'affichage hors ligne (≈ 0,3 à 0,6 Mo chacune)
  var memoire = {};          // repli si IndexedDB est refusé (navigation privée) : la session marche, rien ne survit
  var enCours = {};          // lectures serveur en cours, par id (pas de double téléchargement)
  var base = null;

  /* Connexion à la base, rouverte si le navigateur l'a fermée ou perdue (WebKit : « Connection to Indexed Database
     server lost » au retour d'arrière-plan) : sans cela, tout échouerait jusqu'au rechargement, impossible hors ligne. */
  function ouvrir() {
    if (!base) base = new Promise(function (ok) {
      try {
        var r = indexedDB.open(NOM, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('photos', { keyPath: 'id' }); };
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
  var estPlein = function (t) { return !!(t && t.error && /Quota/i.test(t.error.name || '')); };
  function erreurStockage(t) {
    var e = new Error(estPlein(t) ? 'Stockage de l\'appareil plein : photo non enregistrée. Libérez de la place sur l\'appareil (photos, applications) puis réessayez.' : 'Photo non enregistrée sur cet appareil.');
    e.plein = estPlein(t);
    return e;
  }
  /** Transaction sur le magasin 'photos' ; fn(store) renvoie une requête IDB (ou rien). */
  function transaction(mode, fn, repli) {
    return ouvrir().then(function (db) {
      if (!db) return repli();
      return new Promise(function (ok, ko) {
        var t, r;
        try { t = db.transaction('photos', mode); r = fn(t.objectStore('photos')); } catch (e) { base = null; ko(erreurStockage(null)); return; }   // connexion perdue : rouverte au prochain appel
        t.oncomplete = function () { ok(r ? r.result : undefined); };
        // échec signalé sans exception (UnknownError, InvalidStateError : connexion perdue) : la base sera rouverte au
        // prochain appel ; un stockage plein ne demande pas de rouvrir
        var echec = function () { if (!estPlein(t)) base = null; ko(erreurStockage(t)); };
        t.onerror = echec;
        t.onabort = echec;
      });
    });
  }
  /** Parcourt les enregistrements sans garder les images en mémoire : [{ id, code, projet, envoyee, le, domaine, element, action, legende, origine }]. */
  function inventaire() {
    var resume = function (e) { return { id: e.id, code: e.code, projet: e.projet, envoyee: !!e.envoyee, le: e.le, domaine: e.domaine, element: e.element, action: e.action, legende: e.legende, origine: e.origine }; };
    return transaction('readonly', function (s) {
      var liste = [], c = s.openCursor();
      c.onsuccess = function (ev) { var k = ev.target.result; if (!k) return; liste.push(resume(k.value)); k.continue(); };
      return { result: liste };
    }, function () { return Object.keys(memoire).map(function (k) { return resume(memoire[k]); }); });
  }

  function charger(fichier) {
    // createImageBitmap applique l'orientation EXIF ; repli sur <img> (les navigateurs récents l'appliquent aussi).
    if (window.createImageBitmap) {
      return createImageBitmap(fichier, { imageOrientation: 'from-image' }).catch(function () { return chargerImg(URL.createObjectURL(fichier), true); });
    }
    return chargerImg(URL.createObjectURL(fichier), true);
  }
  function chargerImg(src, liberer) {
    return new Promise(function (ok, ko) {
      var i = new Image();
      i.onload = function () { if (liberer) URL.revokeObjectURL(src); ok(i); };
      i.onerror = function () { if (liberer) URL.revokeObjectURL(src); ko(new Error('Image illisible (format non pris en charge par ce navigateur).')); };
      i.src = src;
    });
  }
  function versJpeg(img, maxPx, qualite) {
    var l = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
    if (!l || !h) throw new Error('Image vide.');
    var k = Math.min(1, maxPx / Math.max(l, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(l * k)); c.height = Math.max(1, Math.round(h * k));
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // fond blanc : une capture PNG transparente reste lisible
    g.drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    return { donnees: c.toDataURL('image/jpeg', qualite), largeur: c.width, hauteur: c.height };
  }

  var P = AP2.photos = {
    MAX_PX: MAX_PX,
    /** Fichier (caméra, galerie, collage, glisser-déposer) → { donnees, largeur, hauteur } réduit à 1400 px. */
    preparer: function (fichier) {
      if (!fichier || !/^image\//.test(fichier.type || '')) return Promise.reject(new Error('Ce fichier n\'est pas une image.'));
      return charger(fichier).then(function (img) { return versJpeg(img, MAX_PX, QUALITE); });
    },
    /** Réduit une image déjà en data URL (CR : taille d'impression, pour un PDF léger). */
    reduire: function (donnees, maxPx, qualite) {
      return chargerImg(donnees, false).then(function (img) {
        if (Math.max(img.naturalWidth, img.naturalHeight) <= maxPx) return donnees;
        return versJpeg(img, maxPx, qualite || 0.75).donnees;
      });
    },
    /**
     * Range une image sur l'appareil. envoyee = false tant que le serveur ne l'a pas. extra = { domaine, element, legende, origine }
     * (domaine « chantier », « interventions »… ; element = action, fiche…) : de quoi la renvoyer si son op venait à
     * manquer (ancienne forme : { action }, photo du chantier). Stockage plein : les images déjà envoyées sont libérées,
     * puis un second essai est fait.
     */
    garder: function (id, code, projet, donnees, envoyee, extra) {
      var enr = { id: id, code: code, projet: projet, donnees: donnees, envoyee: !!envoyee, le: new Date().toISOString() };
      var el = extra && (extra.element || extra.action);
      if (el) {
        enr.domaine = extra.domaine || 'chantier'; enr.element = el; enr.legende = extra.legende || '';
        if (extra.origine) enr.origine = extra.origine;
        if (enr.domaine === 'chantier') enr.action = el;   // lue par une version précédente de l'application
      }
      var ranger = function () { return transaction('readwrite', function (s) { return s.put(enr); }, function () { memoire[id] = enr; }); };
      return ranger().catch(function (e) {
        if (!e.plein) throw e;
        return P.nettoyer(0).then(ranger);
      });
    },
    marquerEnvoyee: function (id) {
      return P.local(id).then(function (enr) {
        if (!enr || enr.envoyee) return;
        enr.envoyee = true;
        return transaction('readwrite', function (s) { return s.put(enr); }, function () { memoire[id] = enr; });
      }).catch(function () { /* simple marque : sans conséquence */ });
    },
    /**
     * Enregistrement local { id, code, projet, donnees, envoyee } ou null s'il n'existe pas.
     * Rejette (code PHOTO_ILLISIBLE) si la base est momentanément illisible : ce n'est pas une absence.
     */
    local: function (id) {
      return transaction('readonly', function (s) { return s.get(id); }, function () { return memoire[id]; }).then(function (r) { return r || memoire[id] || null; }, function () {
        if (memoire[id]) return memoire[id];
        var e = new Error('Image momentanément illisible sur cet appareil : nouvel essai automatique.'); e.code = 'PHOTO_ILLISIBLE'; throw e;
      });
    },
    /** Efface une image de l'appareil ; renvoie true si c'est fait (false : base illisible, à refaire plus tard). */
    oublier: function (id) {
      delete memoire[id];
      return transaction('readwrite', function (s) { return s.delete(id); }, function () {}).then(function () { return true; }, function () { return false; });
    },
    /** Photos prises sur cet appareil et pas encore envoyées (sans les images). */
    enAttente: function () {
      return inventaire().then(function (t) { return t.filter(function (e) { return !e.envoyee; }); });
    },
    /**
     * Ne garde que les max images déjà envoyées les plus récentes (CACHE_MAX par défaut) ; celles en attente ne sont
     * jamais touchées. Renvoie le nombre d'images effacées.
     */
    nettoyer: function (max) {
      max = max === undefined ? CACHE_MAX : max;
      return inventaire().then(function (t) {
        var trop = t.filter(function (e) { return e.envoyee; }).sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); }).slice(max);
        if (!trop.length) return 0;
        return transaction('readwrite', function (s) { trop.forEach(function (e) { s.delete(e.id); }); }, function () { trop.forEach(function (e) { delete memoire[e.id]; }); })
          .then(function () { return trop.length; });
      }).catch(function () { return 0; });
    },
    /**
     * Image d'une photo : l'appareil d'abord, sinon le serveur (si en ligne), mise en cache. domaine = document qui la
     * porte (« chantier » par défaut, « interventions »…). origine (facultatif) : photo dont celle-ci est la copie (⎘ d'un
     * point des Essais : même fichier Drive) ; son image sur l'appareil sert, avant le serveur (hors ligne compris).
     * Renvoie la data URL, ou null si elle n'est pas disponible maintenant (hors ligne, pas encore envoyée…).
     */
    lire: function (code, projet, id, domaine, origine) {
      var deLAppareil = function (k) { return k ? P.local(k).catch(function () { return null; }) : Promise.resolve(null); };
      return deLAppareil(id).then(function (enr) { return enr && enr.donnees ? enr : deLAppareil(origine); }).then(function (enr) {
        if (enr && enr.donnees) return enr.donnees;
        var M = AP2.magasin;
        if (!M || !M.etat().enLigne) return null;
        if (!enCours[id]) {
          enCours[id] = M.appel(domaine || 'chantier', 'lirePhoto', { code: code, projet: projet, photo: id }).then(function (r) {
            delete enCours[id];
            return P.garder(id, code, projet, r.donnees, true).catch(function () { /* cache plein : on affiche quand même */ }).then(function () { return r.donnees; });
          }, function () { delete enCours[id]; return null; });
        }
        return enCours[id];
      });
    }
  };
})();
