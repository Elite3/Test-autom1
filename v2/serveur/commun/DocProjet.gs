/**
 * Documents « un par projet » : Suivi chantier (chantier-<prj-id>.json), Interventions (interventions-<prj-id>.json) et
 * Essais (essais-<prj-id>.json).
 * Mécanique commune : dossier de l'affaire et projet vérifiés, lecture (document vide s'il n'existe pas encore),
 * écriture d'une opération des règles partagées (verrou, révision, op idempotente, journal de l'affaire), photos
 * (image déposée dans Drive avec son op, relue pour un autre appareil, renommée par sa légende, mise à la corbeille).
 *
 * Chaque domaine fournit un descripteur (créé à l'appel : Apps Script ne garantit pas l'ordre de chargement) :
 *   nom            préfixe du journal (« Chantier », « Interventions », « Essais »)
 *   ou             « du suivi », « de la fiche », « du point » (messages sur les fichiers de photos)
 *   regles         règles partagées : vide, appliquer, decrire(x, doc), trouverPhoto, fusionnable (facultatif),
 *                  sansEffet(doc, x) (facultatif : op valide qui ne changerait rien, servie sans rien écrire)
 *   fichier(prj)   nom du document
 *   dossierPhotos  sous-dossier de l'affaire qui contient Photos/ (« Suivi chantier », « Interventions », « Essais »)
 *   elementDe(doc, id)     élément qui porte les photos (pour la photo qui vient d'être ajoutée)
 *   fichiersPhotos(doc)    photos des éléments vivants qui ont un fichier : [{ photo, fichier, legende }]
 *   garde(doc, idPhoto)    une photo sortie des éléments vivants mais encore citée ailleurs : son fichier reste (texte à
 *                          afficher, '' pour rien), ou null : il part à la corbeille
 *   contexte(c, x)         facultatif : champs ajoutés au contexte des règles pour cette opération, lus sous le verrou
 *                          (Chantier : les fiches du document Interventions pour validerParInterventions)
 *
 * Fusion par champ (Interventions, comme la v19) : si les règles disent l'opération `fusionnable` sur la version actuelle,
 * elle s'applique même si la révision a bougé ; sinon, refus CONFLIT (rien n'est écrasé).
 * Fichiers des photos retirées : par différence entre avant et après l'opération, fichier par fichier (une suppression de
 * fiche en retire plusieurs ; un fichier encore cité par une autre photo, copie d'un point des Essais, reste) ; seul leur
 * propriétaire peut les mettre à la corbeille, sinon une trace attend sa prochaine saisie.
 */
var DocProjet_ = {
  PHOTO_MAX: 8 * 1024 * 1024,   // longueur base64 (≈ 6 Mo d'image) ; le navigateur réduit à 1400 px avant l'envoi
  TYPES_PHOTO: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },

  /** Dossier de l'affaire et vérification que le projet en fait partie. */
  cible_: function (x) {
    var code = Affaires_.code_(x.code), projet = String(x.projet || '');
    if (!/^prj-[A-Za-z0-9_-]{4,70}$/.test(projet)) throw erreur_('SAISIE', 'Projet invalide.');
    var dossier = Affaires_.dossierDe_(code);
    var aff = Stockage_.lireJson(dossier, 'affaire.json');
    if (!aff.existe || !aff.doc.projets.some(function (p) { return p.id === projet; })) throw erreur_('ABSENT', 'Projet ' + projet + ' introuvable dans l\'affaire ' + code + '.');
    return { code: code, projet: projet, dossier: dossier, affaire: aff.doc };
  },

  lire: function (d, x) {
    var c = DocProjet_.cible_(x);
    var lu = Stockage_.lireJson(c.dossier, d.fichier(c.projet));
    return lu.existe ? lu.doc : d.regles.vide(c.code, c.projet);
  },

  /** Contrôle de révision délégué aux règles (fusion par champ), ou null (révision exacte exigée). */
  fusion_: function (d, x) { return d.regles.fusionnable ? function (doc) { return d.regles.fusionnable(doc, x); } : null; },

  /** { fichier: { photo, legende } } des photos vivantes qui ont un fichier Drive. */
  photos_: function (d, doc) {
    var t = {};
    d.fichiersPhotos(doc).forEach(function (p) { if (p.fichier) t[p.fichier] = { photo: p.photo, legende: p.legende || '' }; });
    return t;
  },

  /**
   * x = { code, projet, rev, op, operation, …champs de l'opération }
   * Réponse : le document enregistré. Il peut porter `avertissement` (texte à afficher, jamais enregistré), par exemple
   * quand le fichier Drive d'une photo retirée ne peut pas partir à la corbeille, et `inchange` (vrai, jamais
   * enregistré) quand l'op valide était sans effet et n'a rien écrit (sansEffet).
   */
  appliquer: function (d, x, u) {
    var c = DocProjet_.cible_(x);
    // Une photo n'est ajoutée qu'avec son image (envoyerPhoto) : le serveur seul écrit `fichier`.
    if (x.operation === 'ajouterPhoto') throw erreur_('REQUETE', 'Une photo s\'envoie avec son image.');
    var op = Stockage_.op(x.op) || 'op-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    var moi = String(u.email).toLowerCase(), le = '', quoi = '', aJeter = [], aRenommer = [], gardes = [], proprios = [], inchange = false, copies = 0;
    var doc = Stockage_.modifier(c.dossier, d.fichier(c.projet), x.rev, function (doc, maintenant) {
      le = maintenant;   // heure prise sous le verrou (= doc.modifie.le)
      // op sans effet (restauration de fiches toutes déjà là) : ni révision, ni ligne au journal de l'affaire
      if (d.regles.sansEffet && d.regles.sansEffet(doc, x)) { inchange = true; return Stockage_.INCHANGE; }
      quoi = d.nom + ' ' + c.projet + ' · ' + d.regles.decrire(x, doc);
      var avant = DocProjet_.photos_(d, doc), avantL = d.texteCopie ? d.fichiersPhotos(doc) : null;
      var ctx = { par: u.email, le: le, op: op }, sup = d.contexte ? d.contexte(c, x) : null;
      if (sup) Object.keys(sup).forEach(function (k) { ctx[k] = sup[k]; });
      try { d.regles.appliquer(doc, x, ctx); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      DocProjet_.retirerEnAttente_(d, doc, u);
      var apres = DocProjet_.photos_(d, doc);
      // photos retirées dont le fichier reste parce qu'une autre photo le cite (Essais : copie d'un point, ⎘) : dit
      if (avantL) {
        var vivantes = {};
        d.fichiersPhotos(doc).forEach(function (p) { vivantes[p.photo] = true; });
        avantL.forEach(function (p) { if (p.fichier && !vivantes[p.photo] && apres[p.fichier]) copies++; });
      }
      Object.keys(avant).forEach(function (f) {
        var p = avant[f], q = apres[f];
        if (q) { if (q.legende !== p.legende) aRenommer.push({ fichier: f, photo: q.photo, legende: q.legende }); return; }
        // Sortie des éléments vivants : un CR émis (ou une copie gardée pour ↩) qui la cite encore garde son fichier.
        var g = d.garde(doc, p.photo);
        if (g !== null && g !== undefined) { if (g && gardes.indexOf(g) < 0) gardes.push(g); return; }
        // Seul le propriétaire du fichier (celui qui a envoyé la photo) peut le mettre à la corbeille (Mon Drive).
        var proprio = DocProjet_.proprietaire_(f);
        if (proprio && proprio !== moi) {
          DocProjet_.noterARetirer_(doc, f, p.photo, proprio, u, le);
          if (proprios.indexOf(proprio) < 0) proprios.push(proprio);
          proprios.n = (proprios.n || 0) + 1;
          return;
        }
        aJeter.push({ fichier: f, photo: p.photo });
      });
    }, function () { return quoi; }, u, op, d.regles.vide(c.code, c.projet), DocProjet_.fusion_(d, x));
    var avert = gardes.slice();
    if (copies) avert.push(d.texteCopie(copies));
    if (proprios.length) avert.push(DocProjet_.texteARetirer_(d, proprios, proprios.n));
    // Rangement Drive après coup, sans bloquer la saisie : corbeille (30 jours) des fichiers retirés.
    var refuses = aJeter.filter(function (p) { return !DocProjet_.corbeille_(p.fichier); });
    if (refuses.length) {
      // Refus imprévu (Drive partagé sans droit de suppression…) : trace dans le document, au mieux.
      avert.push(DocProjet_.texteARetirer_(d, [], refuses.length));
      try {
        doc = Stockage_.modifier(c.dossier, d.fichier(c.projet), doc.rev, function (dd) {
          refuses.forEach(function (p) { DocProjet_.noterARetirer_(dd, p.fichier, p.photo, '', u, le); });
        }, d.nom + ' ' + c.projet + ' · Fichier de photo laissé dans Drive', u, (op + '-drv').slice(-64));
      } catch (e) { /* la saisie est enregistrée ; seule la trace manque */ }
    }
    // Légende = nom du fichier : « <id> - <légende> ».
    aRenommer.forEach(function (p) {
      try { var f = DriveApp.getFileById(p.fichier); f.setName(DocProjet_.nomPhoto_(p.photo, p.legende, f.getMimeType())); }
      catch (e) { /* fichier déjà déplacé ou supprimé à la main : le document fait foi */ }
    });
    if (avert.length) doc.avertissement = avert.join(' ');
    // Servie sans écrire : la révision rendue n'est pas produite par cette op (peut-être celle d'un collègue, rendue
    // après une fusion acceptée). Le magasin n'y cale donc pas les saisies en attente (sinon elles sauteraient le
    // contrôle de fusion et pourraient écraser en silence un champ changé par ce collègue).
    if (inchange) doc.inchange = true;
    return doc;
  },

  /** Adresse (en minuscules) du propriétaire d'un fichier Drive, ou '' si inconnue (Drive partagé, fichier disparu). */
  proprietaire_: function (id) {
    try { var o = DriveApp.getFileById(id).getOwner(); return o ? String(o.getEmail() || '').toLowerCase() : ''; }
    catch (e) { return ''; }
  },

  /** Met un fichier à la corbeille ; vrai si c'est fait (ou s'il n'existe plus), faux si Drive refuse. */
  corbeille_: function (id) {
    var f;
    try { f = DriveApp.getFileById(id); } catch (e) { return true; }
    try { f.setTrashed(true); return true; } catch (e) { return false; }
  },

  /** Message d'un (ou de n) fichier(s) de photo laissé(s) dans Drive ; proprios vide : Drive a refusé la corbeille. */
  texteARetirer_: function (d, proprios, n) {
    var p = proprios || [];
    if (!(n > 1)) {
      return 'Photo retirée ' + d.ou + ', mais son fichier reste dans Drive : ' + (p.length ? 'seul ' + p[0] + ' (qui l\'a envoyée) peut le mettre à la corbeille. Ce sera fait à sa prochaine saisie sur ce projet.' : 'Drive a refusé de le mettre à la corbeille. Supprimez-le à la main dans le dossier Photos.');
    }
    return n + ' photos retirées ' + d.ou + ', mais leurs fichiers restent dans Drive : ' + (p.length > 1 ? 'seuls ' + p.join(', ') + ' (qui les ont envoyées) peuvent les mettre à la corbeille. Ce sera fait à leur prochaine saisie sur ce projet.'
      : p.length ? 'seul ' + p[0] + ' (qui les a envoyées) peut les mettre à la corbeille. Ce sera fait à sa prochaine saisie sur ce projet.' : 'Drive a refusé de les mettre à la corbeille. Supprimez-les à la main dans le dossier Photos.');
  },

  /** Trace d'un fichier de photo retirée qui reste dans Drive : doc.photosARetirer = [{ fichier, photo, proprietaire, par, le }]. */
  noterARetirer_: function (doc, fichier, photo, proprio, u, le) {
    doc.photosARetirer = (doc.photosARetirer || []).filter(function (p) { return p.fichier !== fichier; });
    doc.photosARetirer.push({ fichier: fichier, photo: photo, proprietaire: proprio, par: u.email, le: le });
  },

  /**
   * À chaque écriture de son propriétaire : met à la corbeille les fichiers de photos retirées par d'autres. Un fichier de
   * nouveau cité (la photo revenue, ou une autre photo qui cite le même fichier : copie d'un point des Essais) reste.
   */
  retirerEnAttente_: function (d, doc, u) {
    if (!doc.photosARetirer || !doc.photosARetirer.length) return;
    var moi = String(u.email).toLowerCase(), vivants = DocProjet_.photos_(d, doc);
    doc.photosARetirer = doc.photosARetirer.filter(function (p) {
      if (p.proprietaire !== moi) return true;
      if (d.regles.trouverPhoto(doc, p.photo) || vivants[p.fichier]) return false;   // de nouveau cité : on garde le fichier, la trace n'a plus lieu d'être
      return !DocProjet_.corbeille_(p.fichier);
    });
  },

  /** Nom Drive d'une photo : « <id> - <légende> » (80 caractères, caractères interdits retirés) + extension. */
  nomPhoto_: function (id, legende, type) {
    var l = String(legende || '').replace(/[\\/:*?"<>|#\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
    var base = (id + (l ? ' - ' + l : '')).slice(0, 80).trim();
    return base + '.' + (DocProjet_.TYPES_PHOTO[type] || 'jpg');
  },

  /**
   * Ajoute une photo à un élément, avec son image : dépôt dans Affaires/<code>/<dossierPhotos>/Photos/ puis note du
   * fichier dans le document. x = { code, projet, rev, op, id (élément), legende, donnees ('data:image/jpeg;base64,…'),
   * origine (photo reprise d'une sauvegarde : son identifiant d'origine, Interventions) }.
   * Rejouable : une op déjà appliquée ne crée pas de second fichier.
   * Le décodage et l'envoi Drive de l'image se font HORS verrou (le verrou n'est pas partagé avec l'autre projet
   * Apps Script : moins il dure, moins une écriture concurrente risque de passer). Si l'écriture échoue ensuite,
   * le fichier créé est remis à la corbeille ; un fichier laissé par une exécution interrompue est réutilisé.
   */
  envoyerPhoto: function (d, x, u) {
    var c = DocProjet_.cible_(x);
    var op = Stockage_.op(x.op);
    if (!op) throw erreur_('REQUETE', 'Identifiant de modification manquant.');
    var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(x.donnees || ''));
    if (!m) throw erreur_('SAISIE', 'Photo illisible : JPEG, PNG ou WebP attendu.');
    if (m[2].length > DocProjet_.PHOTO_MAX) throw erreur_('SAISIE', 'Photo trop lourde (6 Mo au plus).');
    var x2 = { operation: 'ajouterPhoto', id: x.id, legende: x.legende, origine: x.origine }, fusion = DocProjet_.fusion_(d, x2);
    // ctx.le est reposé sous le verrou (heure de l'écriture) ; celle-ci ne sert qu'aux contrôles de l'étape 1.
    var ctx = { par: u.email, le: new Date().toISOString(), op: op }, nomDoc = d.fichier(c.projet), quoi = '';
    // La photo ajoutée, ou null si les règles n'en ajoutent pas (Interventions : photo reprise d'une sauvegarde dont la
    // fiche porte déjà l'origine, reprise entre-temps par un autre appareil).
    var ajouter = function (doc) {
      var avant = ((d.elementDe(doc, x.id) || {}).photos || []).length;
      try { d.regles.appliquer(doc, x2, ctx); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      var el = d.elementDe(doc, x.id);
      return el.photos.length > avant ? el.photos[el.photos.length - 1] : null;
    };
    // 1. Contrôles avant tout envoi : renvoi d'une op déjà appliquée, révision, saisie (sur une copie du document).
    var lu = Stockage_.lireJson(c.dossier, nomDoc), doc0 = lu.existe ? lu.doc : d.regles.vide(c.code, c.projet);
    if (Stockage_.dejaFaite(c.dossier, op)) return doc0;
    if (doc0.rev !== x.rev && !(fusion && fusion(doc0))) throw Stockage_.conflit(doc0);
    var p0 = ajouter(JSON.parse(JSON.stringify(doc0)));
    if (!p0) return doc0;   // déjà là : rien à déposer, l'op est servie (l'appareil marque son image envoyée)
    // 2. Fichier Drive, hors verrou : celui d'un envoi interrompu de la même op, sinon un nouveau.
    var dossier = Stockage_.dossier(Stockage_.dossier(c.dossier, d.dossierPhotos, true), 'Photos', true);
    var f = DocProjet_.photoExistante_(dossier, p0.id);
    if (!f) f = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], DocProjet_.nomPhoto_(p0.id, p0.legende, m[1])));
    // 3. Note du fichier dans le document, sous verrou (révision revérifiée).
    // Le document fait foi : f n'est mis à la corbeille que s'il n'y est pas cité (ni le journal ni l'issue de l'appel
    // ne suffisent : document écrit puis journal en échec, ou renvoi concurrent qui a noté un autre fichier).
    var citee = function (doc) { var t = doc && d.regles.trouverPhoto(doc, p0.id); return !!(t && t.photo.fichier === f.getId()); };
    var doc;
    try {
      doc = Stockage_.modifier(c.dossier, nomDoc, x.rev, function (dd, maintenant) {
        ctx.le = maintenant;
        quoi = d.nom + ' ' + c.projet + ' · ' + d.regles.decrire(x2, dd);
        var p = ajouter(dd);
        if (p) p.fichier = f.getId();   // reprise par un autre appareil entre-temps : f n'est pas cité, il part à la corbeille
      }, function () { return quoi; }, u, op, d.regles.vide(c.code, c.projet), fusion);
    } catch (e) {
      var relu = null;
      try { relu = Stockage_.lireJson(c.dossier, nomDoc); } catch (e2) { /* dans le doute, on garde le fichier */ throw e; }
      if (relu.existe && citee(relu.doc)) return relu.doc;   // la photo est enregistrée : seul le journal manque
      DocProjet_.corbeille_(f.getId());
      throw e;
    }
    // Op déjà appliquée par une exécution concurrente qui a noté un autre fichier : celui-ci est en trop.
    if (!citee(doc)) DocProjet_.corbeille_(f.getId());
    return doc;
  },

  /** Fichier vivant d'une photo déjà déposé dans Photos/ (nom « <id> - … » ou « <id>.ext »), ou null. */
  photoExistante_: function (dossier, id) {
    try {
      var it = dossier.searchFiles('title contains "' + id + '" and trashed = false');
      while (it.hasNext()) {
        var f = it.next(), n = f.getName();
        if (n.indexOf(id + ' ') === 0 || n.indexOf(id + '.') === 0) return f;
      }
    } catch (e) { /* recherche indisponible : on crée un nouveau fichier */ }
    return null;
  },

  /** Image d'une photo du projet (data URL), pour l'afficher sur un autre appareil ou l'imprimer. */
  lirePhoto: function (d, x) {
    var c = DocProjet_.cible_(x);
    var lu = Stockage_.lireJson(c.dossier, d.fichier(c.projet));
    var t = lu.existe ? d.regles.trouverPhoto(lu.doc, String(x.photo || '')) : null;
    if (!t) throw erreur_('ABSENT', 'Photo introuvable dans ce projet.');
    if (!t.photo.fichier) throw erreur_('ABSENT', 'Photo pas encore envoyée par l\'appareil qui l\'a prise.');
    var f;
    try { f = DriveApp.getFileById(t.photo.fichier); } catch (e) { throw erreur_('ABSENT', 'Fichier de la photo introuvable dans Drive.'); }
    if (f.isTrashed()) throw erreur_('ABSENT', 'Photo supprimée (corbeille Drive).');
    var b = f.getBlob(), type = b.getContentType();
    if (!DocProjet_.TYPES_PHOTO[type]) throw erreur_('DONNEES', 'Le fichier de la photo n\'est pas une image.');
    return { id: t.photo.id, donnees: 'data:' + type + ';base64,' + Utilities.base64Encode(b.getBytes()) };
  }
};
