/**
 * Domaine « chantier » : le Suivi chantier d'un projet (actions, forçages, notes, rendez-vous et mails rattachés).
 * Un document par projet : Affaires/<code>/chantier-<prj-id>.json, créé à la première écriture.
 * Les règles (opérations, validations, classement) sont dans CHANTIER_ (partage/chantier.js), le même code que
 * celui du navigateur : une saisie faite hors ligne est rejouée ici à l'identique.
 */
var Chantier_ = {
  routes: function () {
    return {
      lire: { droit: 'lecture', fn: Chantier_.lire },
      appliquer: { droit: 'ecriture', fn: Chantier_.appliquer },
      deposerCR: { droit: 'ecriture', fn: Chantier_.deposerCR },
      envoyerPhoto: { droit: 'ecriture', fn: Chantier_.envoyerPhoto },
      lirePhoto: { droit: 'lecture', fn: Chantier_.lirePhoto }
    };
  },

  fichier: function (projet) { return 'chantier-' + projet + '.json'; },
  cle: function (code, projet) { return 'chantier:' + code + '/' + projet; },

  /** Dossier de l'affaire et vérification que le projet en fait partie. */
  cible_: function (x) {
    var code = Affaires_.code_(x.code), projet = String(x.projet || '');
    if (!/^prj-[A-Za-z0-9_-]{4,70}$/.test(projet)) throw erreur_('SAISIE', 'Projet invalide.');
    var dossier = Affaires_.dossierDe_(code);
    var aff = Stockage_.lireJson(dossier, 'affaire.json');
    if (!aff.existe || !aff.doc.projets.some(function (p) { return p.id === projet; })) throw erreur_('ABSENT', 'Projet ' + projet + ' introuvable dans l\'affaire ' + code + '.');
    return { code: code, projet: projet, dossier: dossier };
  },

  lire: function (x) {
    var c = Chantier_.cible_(x);
    var lu = Stockage_.lireJson(c.dossier, Chantier_.fichier(c.projet));
    return lu.existe ? lu.doc : CHANTIER_.vide(c.code, c.projet);
  },

  /** x = { code, projet, rev, op, operation, …champs de l'opération } */
  appliquer: function (x, u) {
    var c = Chantier_.cible_(x);
    // Une photo n'est ajoutée qu'avec son image (envoyerPhoto) : le serveur seul écrit `fichier`.
    if (x.operation === 'ajouterPhoto') throw erreur_('REQUETE', 'Une photo s\'envoie avec son image.');
    var op = Stockage_.op(x.op) || 'op-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    var le = new Date().toISOString(), apres = null;
    var doc = Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), x.rev, function (d) {
      // Fichier Drive de la photo visée, lu avant la modification (retirerPhoto la sort du document).
      var vise = (x.operation === 'legenderPhoto' || x.operation === 'retirerPhoto') ? CHANTIER_.trouverPhoto(d, x.photo) : null;
      try { CHANTIER_.appliquer(d, x, { par: u.email, le: le, op: op }); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      if (vise && vise.photo.fichier) apres = { fichier: vise.photo.fichier, operation: x.operation, photo: x.photo, legende: x.legende };
    }, 'Chantier ' + c.projet + ' · ' + CHANTIER_.decrire(x), u, op, CHANTIER_.vide(c.code, c.projet));
    // Rangement Drive après coup, sans bloquer la saisie : nom « <id> - <légende> », corbeille (30 jours) si supprimée.
    if (apres) {
      try {
        var f = DriveApp.getFileById(apres.fichier);
        if (apres.operation === 'retirerPhoto') f.setTrashed(true);
        else f.setName(Chantier_.nomPhoto_(apres.photo, apres.legende, f.getMimeType()));
      } catch (e) { /* fichier déjà déplacé ou supprimé à la main : le document fait foi */ }
    }
    return doc;
  },

  PHOTO_MAX: 8 * 1024 * 1024,   // longueur base64 (≈ 6 Mo d'image) ; le navigateur réduit à 1400 px avant l'envoi
  TYPES_PHOTO: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },

  /** Nom Drive d'une photo : « <id> - <légende> » (80 caractères, caractères interdits retirés) + extension. */
  nomPhoto_: function (id, legende, type) {
    var l = String(legende || '').replace(/[\\/:*?"<>|#\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
    var base = (id + (l ? ' - ' + l : '')).slice(0, 80).trim();
    return base + '.' + (Chantier_.TYPES_PHOTO[type] || 'jpg');
  },

  /**
   * Ajoute une photo à une action ou une info, avec son image : dépôt dans Affaires/<code>/Suivi chantier/Photos/
   * et note du fichier dans le document, sous le même verrou. x = { code, projet, rev, op, id (action), legende,
   * donnees ('data:image/jpeg;base64,…') }. Rejouable : une op déjà appliquée ne crée pas de second fichier.
   */
  envoyerPhoto: function (x, u) {
    var c = Chantier_.cible_(x);
    var op = Stockage_.op(x.op);
    if (!op) throw erreur_('REQUETE', 'Identifiant de modification manquant.');
    var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(x.donnees || ''));
    if (!m) throw erreur_('SAISIE', 'Photo illisible : JPEG, PNG ou WebP attendu.');
    if (m[2].length > Chantier_.PHOTO_MAX) throw erreur_('SAISIE', 'Photo trop lourde (6 Mo au plus).');
    var le = new Date().toISOString(), x2 = { operation: 'ajouterPhoto', id: x.id, legende: x.legende };
    return Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), x.rev, function (doc) {
      try { CHANTIER_.appliquer(doc, x2, { par: u.email, le: le, op: op }); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      var el = doc.actions.filter(function (a) { return a.id === x.id; })[0], p = el.photos[el.photos.length - 1];
      var dossier = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Suivi chantier', true), 'Photos', true);
      var nom = Chantier_.nomPhoto_(p.id, p.legende, m[1]);
      var f = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nom));
      p.fichier = f.getId();
    }, 'Chantier ' + c.projet + ' · ' + CHANTIER_.decrire(x2), u, op, CHANTIER_.vide(c.code, c.projet));
  },

  /** Image d'une photo du projet (data URL), pour l'afficher sur un autre appareil ou l'imprimer dans un CR. */
  lirePhoto: function (x) {
    var c = Chantier_.cible_(x);
    var lu = Stockage_.lireJson(c.dossier, Chantier_.fichier(c.projet));
    var t = lu.existe ? CHANTIER_.trouverPhoto(lu.doc, String(x.photo || '')) : null;
    if (!t) throw erreur_('ABSENT', 'Photo introuvable dans ce projet.');
    if (!t.photo.fichier) throw erreur_('ABSENT', 'Photo pas encore envoyée par l\'appareil qui l\'a prise.');
    var f;
    try { f = DriveApp.getFileById(t.photo.fichier); } catch (e) { throw erreur_('ABSENT', 'Fichier de la photo introuvable dans Drive.'); }
    if (f.isTrashed()) throw erreur_('ABSENT', 'Photo supprimée (corbeille Drive).');
    var b = f.getBlob(), type = b.getContentType();
    if (!Chantier_.TYPES_PHOTO[type]) throw erreur_('DONNEES', 'Le fichier de la photo n\'est pas une image.');
    return { id: t.photo.id, donnees: 'data:' + type + ';base64,' + Utilities.base64Encode(b.getBytes()) };
  },

  HTML_MAX: 25 * 1024 * 1024,   // photos embarquées (comme en v19 : au-delà, retirer des photos)

  /**
   * Dépose le PDF d'un CR émis dans Affaires/<code>/Suivi chantier/CR/ et le note dans le document.
   * x = { code, projet, id (du CR émis), html (le document imprimable) }. Rejouable : un CR qui a déjà son PDF le garde.
   */
  deposerCR: function (x, u) {
    var c = Chantier_.cible_(x);
    var html = String(x.html || '');
    if (!html || html.length > Chantier_.HTML_MAX) throw erreur_('SAISIE', html ? 'Document du compte rendu trop lourd (plus de 25 Mo) : choisissez la taille de photos « Compact » ou retirez des photos.' : 'Document du compte rendu vide.');
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    var doc = Chantier_.lire(x);
    var cr = (doc.cr && doc.cr.emis || []).filter(function (e) { return e.id === x.id; })[0];
    if (!cr) throw erreur_('ABSENT', 'Compte rendu introuvable (pas encore synchronisé ?).');
    if (cr.pdf) return doc;
    var suivi = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Suivi chantier', true), 'CR', true);
    var jour = cr.le.slice(0, 10), nom = 'CR' + cr.numero + ' ' + c.code + ' ' + c.projet + ' ' + jour + '.pdf';
    var pdf = HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nom);
    var f = suivi.createFile(pdf);
    var op = 'op-pdf-' + String(x.id).replace(/[^A-Za-z0-9_-]/g, '').slice(-40);
    return Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), doc.rev, function (d) {
      CHANTIER_.appliquer(d, { operation: 'noterPdfCR', id: x.id, fichier: f.getId(), nom: nom, lien: f.getUrl() }, { par: u.email, le: new Date().toISOString(), op: op });
    }, 'Chantier ' + c.projet + ' · PDF du CR n°' + cr.numero + ' déposé', u, op);
  }
};
