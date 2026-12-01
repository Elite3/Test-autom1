/* Sauvegarde et restauration des Essais (v19 AT_Essais : exportBackup E:2170, collecterToutesLesDonnees E:1594, gestionnaire
   de fileInputRestore E:2324-2419, restaurerPerProjet_ E:1676, envoiPhotosRestaurees_ E:1658 ; socle apBilanExport_).
   - ↑ Exporter : TOUS les projets (A17) : ceux des affaires en cours (affaire au-delà du préchargement lue en ligne) et tout
     document Essais gardé sur l'appareil ; en ligne, chacun est relu au serveur (v19 apLireProjetExport_). Photos de l'étude
     et des essais jointes en base64 (appareil, sinon Drive). Ce qui n'a pas pu être lu est dit (marque _export, « INCOMPLET »).
     Fichier « essais-backup-AAAA-MM-JJ.json » (v19, sans nom de projet), format autopilot2-essais-sauvegarde : un bloc par
     projet { code, projet, nom, campagnes }.
   - ↓ Importer : chaque bloc retourne dans SON projet (v19 projetDeCampagne_) ; un projet introuvable ici (archivé, affaire
     close) → le projet ouvert, dit dans la question (Q18, v19 « _NON-CLASSE »). Photos rangées sur l'appareil d'abord
     (refusées : rien n'est écrit), puis une op `restaurer` par lot (fusion v19 mergeEssaisState appliquée par les règles sur
     le document à jour du serveur), puis les images des éléments repris du fichier, chacune avec son identifiant d'origine
     (jamais doublée : ni par une 2e restauration, ni par deux appareils).
   Format v2 seulement : une sauvegarde v19 est refusée (aucune migration, PLAN-SUITE § 2, Q4) ; un export de plan
   d'actions garde son message v19. Les textes des questions et comptes rendus sont dans ESSAIS_ (règles partagées). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var R = ESSAIS_;
  var FORMAT = 'autopilot2-essais-sauvegarde', VERSION = 1;
  var IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  var objet = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
  var M = function () { return AP2.magasin; };
  var I = function () { return AP2.interventionsSauvegarde; };

  /** Photos d'un point du fichier : [{ el (id du point → étude, ou id de l'essai), q }]. */
  function photosDuPoint(p) {
    var l = [];
    if (!objet(p)) return l;
    ((objet(p.etude) && Array.isArray(p.etude.photos)) ? p.etude.photos : []).forEach(function (q) { if (objet(q)) l.push({ el: p.id, q: q }); });
    (Array.isArray(p.essais) ? p.essais : []).forEach(function (v) {
      if (objet(v)) (Array.isArray(v.photos) ? v.photos : []).forEach(function (q) { if (objet(q)) l.push({ el: v.id, q: q }); });
    });
    return l;
  }
  function chaquePoint(campagnes, fn) { (campagnes || []).forEach(function (c) { (objet(c) && Array.isArray(c.points) ? c.points : []).forEach(fn); }); }

  /* ---------- Lecture d'un fichier ---------- */

  /**
   * Objet lu dans le fichier → { blocs: [{ code, projet, nom, campagnes }] }, ou { refus, message } (textes v19, sauf ceux
   * propres à la v2) : 'invalide' (« Le fichier ne contient pas de données valides. »), 'plan' (export de plan d'actions),
   * 'v19' (sauvegarde d'AutoPilot v19), 'autre' (autre module ou version plus récente). Aussi le document d'un projet
   * (format autopilot2-essais).
   */
  function lire(o) {
    if (!o || typeof o !== 'object') return { refus: 'invalide', message: 'Le fichier ne contient pas de données valides.' };
    if (o.items && !o.campaigns && !o.format) return { refus: 'plan', message: 'Ce fichier est un export de plan d\'actions, pas une sauvegarde complète. Utilisez le fichier généré par "↑ Exporter".' };
    if (o.campaigns !== undefined && o.format === undefined) return { refus: 'v19', message: 'Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.' };
    if (o.format === 'autopilot2-essais' && Array.isArray(o.campagnes)) return { blocs: [{ code: String(o.affaire || ''), projet: String(o.projet || ''), nom: '', campagnes: o.campagnes.filter(objet) }] };
    if (typeof o.format === 'string' && o.format !== FORMAT) return { refus: 'autre', message: 'Ce fichier n\'est pas une sauvegarde des Essais (« ' + o.format.slice(0, 60) + ' ») : rien n\'a été écrit.' };
    if (o.format !== FORMAT) return { refus: 'invalide', message: 'Sauvegarde invalide : propriété "campaigns" manquante ou incorrecte.' };
    if (Number(o.sauvegarde) > VERSION) return { refus: 'autre', message: 'Sauvegarde faite par une version plus récente d\'AutoPilot : mets l\'application à jour. Rien n\'a été écrit.' };
    if (!Array.isArray(o.projets)) return { refus: 'invalide', message: 'Sauvegarde invalide : propriété "projets" manquante ou incorrecte.' };
    return { blocs: o.projets.filter(objet).map(function (b) {
      return { code: String(b.code || ''), projet: String(b.projet || ''), nom: String(b.nom || ''), campagnes: (Array.isArray(b.campagnes) ? b.campagnes : []).filter(objet) };
    }) };
  }
  /** Ce que dit la question v19 : campagnes, points, images intégrées. */
  function compter(blocs) {
    var r = { campagnes: 0, points: 0, images: 0 };
    (blocs || []).forEach(function (b) {
      r.campagnes += b.campagnes.length;
      chaquePoint(b.campagnes, function (p) {
        r.points++;
        photosDuPoint(p).forEach(function (x) { if (x.q.donnees) r.images++; });
      });
    });
    return r;
  }

  /* ---------- ↑ Exporter ---------- */

  /** Copie d'un document pour le fichier : sans les marques de l'appareil (_local…), images jointes quand elles sont là. */
  function campagnesSauvees(doc, images) {
    var cs = JSON.parse(JSON.stringify((doc && doc.campagnes) || [], function (k, v) { return k.charAt(0) === '_' ? undefined : v; }));
    chaquePoint(cs, function (p) { photosDuPoint(p).forEach(function (x) { if (images[x.q.id]) x.q.donnees = images[x.q.id]; }); });
    return cs;
  }
  /**
   * La sauvegarde complète (v19 exportBackup) → Promise<{ nom, texte, photos (images jointes), bilan }>. aujourdhui : jour de
   * l'appareil ; ouvert : clé 'code/prj' du projet affiché (compté « lu », comme la v19).
   */
  function sauvegarder(aujourdhui, ouvert) {
    return I().tous(ouvert, 'essais').then(function (r) {
      var images = {}, absentes = 0, vues = {};
      var lectures = [];
      r.docs.forEach(function (d) {
        chaquePoint((d.doc && d.doc.campagnes) || [], function (p) {
          photosDuPoint(p).forEach(function (x) {
            var q = x.q;
            if (!q.id || vues[q.id]) return;
            vues[q.id] = true;
            lectures.push(AP2.photos.lire(d.code, d.projet, q.id, 'essais', q.origine).then(function (img) { if (img) images[q.id] = img; else absentes++; }, function () { absentes++; }));
          });
        });
      });
      return Promise.all(lectures).then(function () {
        var b = I().bilan(r.manquants, r.nonVerifies, absentes);
        var f = { format: FORMAT, sauvegarde: VERSION, le: new Date().toISOString(), _export: b.marque,
          projets: r.docs.map(function (d) { return { code: d.code, projet: d.projet, nom: d.nom, campagnes: campagnesSauvees(d.doc, images) }; }) };
        return { nom: 'essais-backup-' + aujourdhui + '.json', texte: JSON.stringify(f, null, 2), photos: Object.keys(images).length, bilan: b };
      });
    });
  }

  /* ---------- ↓ Importer ---------- */

  /**
   * Où va chaque bloc (v19 projetDeCampagne_) : dans SON projet s'il est connu ici (projet actif d'une affaire en cours),
   * sinon dans le projet ouvert (Q18). ouvert = { code, projet }. Deux blocs vers le même projet : mis bout à bout.
   * → Promise<{ cibles: [{ cle, code, projet, nom, campagnes }], absents: [noms] }>.
   */
  function preparer(blocs, ouvert) {
    return I().projets('essais').then(function (p) {
      var connus = {}, cibles = {}, ordre = [], absents = [];
      p.projets.forEach(function (x) { if (x.enCours) connus[x.cle] = x; });
      (blocs || []).forEach(function (b) {
        if (!b.campagnes.length) return;
        var cle = b.code + '/' + b.projet, ici = connus[cle];
        if (!ici) {
          var nom = b.nom || (b.code || b.projet ? I().nomDe(b.code, b.projet) : 'sans projet');
          if (absents.indexOf(nom) < 0) absents.push(nom);
          cle = ouvert.code + '/' + ouvert.projet;
        }
        if (!cibles[cle]) { var k = cle.split('/'); cibles[cle] = { cle: cle, code: k[0], projet: k[1], nom: I().nomDe(k[0], k[1]), campagnes: [] }; ordre.push(cle); }
        cibles[cle].campagnes = cibles[cle].campagnes.concat(b.campagnes);
      });
      return { cibles: ordre.map(function (k) { return cibles[k]; }), absents: absents };
    });
  }
  /** Les campagnes d'un envoi : sans images (jamais dans une op) ; une photo garde son id et son origine (la fusion les compare). */
  function sansImages(campagnes) {
    var cs = JSON.parse(JSON.stringify(campagnes));
    chaquePoint(cs, function (p) {
      var nettoyer = function (l) { return (Array.isArray(l) ? l : []).filter(objet).map(function (q) { var o = { id: q.id }; if (q.origine) o.origine = q.origine; return o; }); };
      if (objet(p.etude)) p.etude.photos = nettoyer(p.etude.photos);
      (Array.isArray(p.essais) ? p.essais : []).forEach(function (v) { if (objet(v)) v.photos = nettoyer(v.photos); });
    });
    return cs;
  }
  /** Le document d'un projet tel qu'il est maintenant : relu au serveur en ligne, sinon la copie de l'appareil, sinon vide. */
  function docActuel(c) {
    var copie = function () { return M().document('essais', c.code, c.projet); };
    var p = M().etat().enLigne ? M().lireDocument('essais', c.code, c.projet, true).then(null, copie) : Promise.resolve(copie());
    return p.then(function (d) { return JSON.parse(JSON.stringify(d || R.vide(c.code, c.projet))); });
  }
  /**
   * Ce que la restauration fera dans ce projet, sans rien écrire : la fusion des règles, lot par lot, sur une copie du
   * document actuel → { lots, rapport, photos: [{ c, element, id, legende, donnees }] } (photos à envoyer : celles des
   * éléments repris du fichier qui ne les ont pas déjà, même id ou même origine). Lève si une campagne est refusée.
   */
  function apercu(c, doc) {
    var lots = R.lots(sansImages(c.campagnes)), rapport = { remplacees: [], nonReprises: [], repris: [] };
    lots.forEach(function (lot) { R.fusionner(doc, JSON.parse(JSON.stringify(lot)), rapport); });
    var repris = {}, prises = {}, photos = [];
    rapport.repris.forEach(function (id) { repris[id] = true; });
    chaquePoint(c.campagnes, function (p) {
      photosDuPoint(p).forEach(function (x) {
        var q = x.q;
        if (!repris[x.el] || !q.id || !IMAGE.test(String(q.donnees || '')) || prises[x.el + '|' + q.id]) return;
        var el = R.elementPhotos(doc, x.el);
        if (!el) return;
        var deja = (el.photos || []).some(function (h) { return h && (h.id === q.id || h.origine === q.id || (q.origine && (h.id === q.origine || h.origine === q.origine))); });
        if (deja) return;
        prises[x.el + '|' + q.id] = true;
        photos.push({ c: c, element: x.el, id: q.id, legende: String(q.legende || '').slice(0, R.MAX.legende), donnees: q.donnees });
      });
    });
    return { lots: lots, rapport: rapport, photos: photos };
  }
  /**
   * Vérifie le fichier avant la question : chaque cible lue, la fusion essayée sur une copie (règles du serveur) → Promise<''>
   * si tout passe, sinon Promise<cause> (« Campagne « X », point 3 : « titre du point » dépasse 200 caractères. »).
   */
  function verifier(cibles) {
    return Promise.all(cibles.map(function (c) {
      return docActuel(c).then(function (doc) {
        try { apercu(c, doc); return ''; } catch (e) { if (e && e.saisie) return e.message; throw e; }
      });
    })).then(function (l) { return l.filter(Boolean)[0] || ''; });
  }
  /**
   * Restaure (après la question) : 1. le document de chaque cible relu, la fusion calculée (compte rendu, photos à
   * reprendre) ; 2. toutes les images rangées sur l'appareil d'abord (refusées : rien n'est écrit, { annule: true }) ;
   * 3. une op `restaurer` par lot ; 4. chaque image envoyée vers son élément, avec son origine (une refusée n'arrête pas les
   * autres). → Promise<{ rapport, echecs (stockage plein), enAttente (pas encore envoyé), refus (photos), photos }>.
   */
  function restaurer(cibles) {
    var plans = [], gardees = [], rapport = { remplacees: [], nonReprises: [], repris: [] };
    var oublier = function () { gardees.forEach(function (g) { AP2.photos.oublier(M().idPhoto(g.op)); }); };
    return cibles.reduce(function (suite, c) {
      return suite.then(function () { return docActuel(c); }).then(function (doc) { plans.push(apercu(c, doc)); });
    }, Promise.resolve()).then(function () {
      var toutes = [].concat.apply([], plans.map(function (p) { return p.photos; }));
      return toutes.reduce(function (suite, q) {
        return suite.then(function () {
          var op = M().nouvelOp();
          return AP2.photos.garder(M().idPhoto(op), q.c.code, q.c.projet, q.donnees, false, { domaine: 'essais', element: q.element, legende: q.legende, origine: q.id })
            .then(function () { gardees.push({ q: q, op: op }); });
        });
      }, Promise.resolve()).then(function () { return true; }, function () { oublier(); return false; });
    }).then(function (ok) {
      if (!ok) return { annule: true };
      return plans.reduce(function (suite, p, i) {
        return p.lots.reduce(function (s2, lot) {
          return s2.then(function () { return M().appliquer('essais', cibles[i].code, cibles[i].projet, { operation: 'restaurer', campagnes: lot }); });
        }, suite);
      }, Promise.resolve()).then(null, function (e) { oublier(); throw e; }).then(function () {
        var refus = [];
        return gardees.reduce(function (suite, g) {
          return suite.then(function () {
            return M().photo('essais', g.q.c.code, g.q.c.projet, g.q.element, g.q.donnees, g.q.legende, { op: g.op, gardee: true, origine: g.q.id }).then(null, function (e) { refus.push(e.message); });
          });
        }, Promise.resolve()).then(function () {
          plans.forEach(function (p) { ['remplacees', 'nonReprises', 'repris'].forEach(function (k) { rapport[k] = rapport[k].concat(p.rapport[k]); }); });
          var noms = cibles.map(function (c) { return c.nom; });
          return {
            rapport: rapport, refus: refus, photos: gardees.length,
            echecs: M().etat().stockagePlein ? noms : [],
            enAttente: cibles.filter(function (c) { return M().file().some(function (o) { return o.cle === 'essais:' + c.cle; }); }).map(function (c) { return c.nom; })
          };
        });
      });
    });
  }

  AP2.essaisSauvegarde = {
    FORMAT: FORMAT, lire: lire, compter: compter, sauvegarder: sauvegarder, preparer: preparer, verifier: verifier, restaurer: restaurer,
    apercu: apercu, sansImages: sansImages
  };
})();
