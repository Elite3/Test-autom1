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

  /**
   * x = { code, projet, rev, op, operation, …champs de l'opération }
   * Réponse : le document enregistré. Il peut porter `avertissement` (texte à afficher, jamais enregistré), par exemple
   * quand le fichier Drive d'une photo retirée ne peut pas partir à la corbeille.
   */
  appliquer: function (x, u) {
    var c = Chantier_.cible_(x);
    // Une photo n'est ajoutée qu'avec son image (envoyerPhoto) : le serveur seul écrit `fichier`.
    if (x.operation === 'ajouterPhoto') throw erreur_('REQUETE', 'Une photo s\'envoie avec son image.');
    var op = Stockage_.op(x.op) || 'op-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    var le = '', apres = null, avertissement = '';
    var doc = Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), x.rev, function (d, maintenant) {
      le = maintenant;   // heure prise sous le verrou (= doc.modifie.le)
      // Fichier Drive de la photo visée, lu avant la modification (retirerPhoto la sort du document).
      var vise = (x.operation === 'legenderPhoto' || x.operation === 'retirerPhoto') ? CHANTIER_.trouverPhoto(d, x.photo) : null;
      try { CHANTIER_.appliquer(d, x, { par: u.email, le: le, op: op }); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      Chantier_.retirerEnAttente_(d, u);
      if (!vise || !vise.photo.fichier) return;
      if (x.operation === 'legenderPhoto') { apres = { fichier: vise.photo.fichier, photo: x.photo, legende: x.legende }; return; }
      // retirerPhoto : un CR émis qui cite encore la photo garde son fichier (réimpression, dépôt du PDF différé).
      if (CHANTIER_.trouverPhoto(d, x.photo)) {
        avertissement = 'Photo retirée du suivi. Son fichier reste dans Drive : un compte rendu émis la cite encore.';
        return;
      }
      // Seul le propriétaire du fichier (celui qui a envoyé la photo) peut le mettre à la corbeille (Mon Drive).
      var proprio = Chantier_.proprietaire_(vise.photo.fichier);
      if (proprio && proprio !== String(u.email).toLowerCase()) {
        Chantier_.noterARetirer_(d, vise.photo.fichier, x.photo, proprio, u, le);
        avertissement = Chantier_.texteARetirer_(proprio);
        return;
      }
      apres = { fichier: vise.photo.fichier, photo: x.photo, corbeille: true };
    }, 'Chantier ' + c.projet + ' · ' + CHANTIER_.decrire(x), u, op, CHANTIER_.vide(c.code, c.projet));
    // Rangement Drive après coup, sans bloquer la saisie : nom « <id> - <légende> », corbeille (30 jours) si supprimée.
    if (apres && apres.corbeille) {
      if (!Chantier_.corbeille_(apres.fichier)) {
        // Refus imprévu (Drive partagé sans droit de suppression…) : trace dans le document, au mieux.
        avertissement = Chantier_.texteARetirer_('');
        try {
          doc = Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), doc.rev, function (d, maintenant) {
            Chantier_.noterARetirer_(d, apres.fichier, apres.photo, '', u, le);
          }, 'Chantier ' + c.projet + ' · Fichier de photo laissé dans Drive', u, (op + '-drv').slice(-64));
        } catch (e) { /* la saisie est enregistrée ; seule la trace manque */ }
      }
    } else if (apres) {
      try { var f = DriveApp.getFileById(apres.fichier); f.setName(Chantier_.nomPhoto_(apres.photo, apres.legende, f.getMimeType())); }
      catch (e) { /* fichier déjà déplacé ou supprimé à la main : le document fait foi */ }
    }
    if (avertissement) doc.avertissement = avertissement;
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

  texteARetirer_: function (proprio) {
    return 'Photo retirée du suivi, mais son fichier reste dans Drive : ' + (proprio ? 'seul ' + proprio + ' (qui l\'a envoyée) peut le mettre à la corbeille. Ce sera fait à sa prochaine saisie sur ce projet.' : 'Drive a refusé de le mettre à la corbeille. Supprimez-le à la main dans le dossier Photos.');
  },

  /** Trace d'un fichier de photo retirée qui reste dans Drive : doc.photosARetirer = [{ fichier, photo, proprietaire, par, le }]. */
  noterARetirer_: function (d, fichier, photo, proprio, u, le) {
    d.photosARetirer = (d.photosARetirer || []).filter(function (p) { return p.fichier !== fichier; });
    d.photosARetirer.push({ fichier: fichier, photo: photo, proprietaire: proprio, par: u.email, le: le });
  },

  /** À chaque écriture de son propriétaire : met à la corbeille les fichiers de photos retirées par d'autres. */
  retirerEnAttente_: function (d, u) {
    if (!d.photosARetirer || !d.photosARetirer.length) return;
    var moi = String(u.email).toLowerCase();
    d.photosARetirer = d.photosARetirer.filter(function (p) {
      if (p.proprietaire !== moi) return true;
      if (CHANTIER_.trouverPhoto(d, p.photo)) return false;   // de nouveau citée : on garde le fichier, la trace n'a plus lieu d'être
      return !Chantier_.corbeille_(p.fichier);
    });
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
   * puis note du fichier dans le document. x = { code, projet, rev, op, id (action), legende,
   * donnees ('data:image/jpeg;base64,…') }. Rejouable : une op déjà appliquée ne crée pas de second fichier.
   * Le décodage et l'envoi Drive de l'image se font HORS verrou (le verrou n'est pas partagé avec l'autre projet
   * Apps Script : moins il dure, moins une écriture concurrente risque de passer). Si l'écriture échoue ensuite,
   * le fichier créé est remis à la corbeille ; un fichier laissé par une exécution interrompue est réutilisé.
   */
  envoyerPhoto: function (x, u) {
    var c = Chantier_.cible_(x);
    var op = Stockage_.op(x.op);
    if (!op) throw erreur_('REQUETE', 'Identifiant de modification manquant.');
    var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(x.donnees || ''));
    if (!m) throw erreur_('SAISIE', 'Photo illisible : JPEG, PNG ou WebP attendu.');
    if (m[2].length > Chantier_.PHOTO_MAX) throw erreur_('SAISIE', 'Photo trop lourde (6 Mo au plus).');
    var x2 = { operation: 'ajouterPhoto', id: x.id, legende: x.legende };
    // ctx.le est reposé sous le verrou (heure de l'écriture) ; celle-ci ne sert qu'aux contrôles de l'étape 1.
    var ctx = { par: u.email, le: new Date().toISOString(), op: op }, nomDoc = Chantier_.fichier(c.projet);
    var ajouter = function (doc) {
      try { CHANTIER_.appliquer(doc, x2, ctx); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
      var el = doc.actions.filter(function (a) { return a.id === x.id; })[0];
      return el.photos[el.photos.length - 1];
    };
    // 1. Contrôles avant tout envoi : renvoi d'une op déjà appliquée, révision, saisie (sur une copie du document).
    var lu = Stockage_.lireJson(c.dossier, nomDoc), doc0 = lu.existe ? lu.doc : CHANTIER_.vide(c.code, c.projet);
    if (Stockage_.dejaFaite(c.dossier, op)) return doc0;
    if (doc0.rev !== x.rev) throw Stockage_.conflit(doc0);
    var p0 = ajouter(JSON.parse(JSON.stringify(doc0)));
    // 2. Fichier Drive, hors verrou : celui d'un envoi interrompu de la même op, sinon un nouveau.
    var dossier = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Suivi chantier', true), 'Photos', true);
    var f = Chantier_.photoExistante_(dossier, p0.id);
    if (!f) f = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], Chantier_.nomPhoto_(p0.id, p0.legende, m[1])));
    // 3. Note du fichier dans le document, sous verrou (révision revérifiée).
    // Le document fait foi : f n'est mis à la corbeille que s'il n'y est pas cité (ni le journal ni l'issue de l'appel
    // ne suffisent : document écrit puis journal en échec, ou renvoi concurrent qui a noté un autre fichier).
    var citee = function (doc) { var t = doc && CHANTIER_.trouverPhoto(doc, p0.id); return !!(t && t.photo.fichier === f.getId()); };
    var doc;
    try {
      doc = Stockage_.modifier(c.dossier, nomDoc, x.rev, function (d, maintenant) {
        ctx.le = maintenant;
        ajouter(d).fichier = f.getId();
      }, 'Chantier ' + c.projet + ' · ' + CHANTIER_.decrire(x2), u, op, CHANTIER_.vide(c.code, c.projet));
    } catch (e) {
      var relu = null;
      try { relu = Stockage_.lireJson(c.dossier, nomDoc); } catch (e2) { /* dans le doute, on garde le fichier */ throw e; }
      if (relu.existe && citee(relu.doc)) return relu.doc;   // la photo est enregistrée : seul le journal manque
      Chantier_.corbeille_(f.getId());
      throw e;
    }
    // Op déjà appliquée par une exécution concurrente qui a noté un autre fichier : celui-ci est en trop.
    if (!citee(doc)) Chantier_.corbeille_(f.getId());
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
   * Nom du fichier déposé, comme en v19 (crEmettre_) : « chantier-CR<n>-<Projet-avec-tirets>-AAAA-MM-JJ-HHhMM », à l'heure
   * locale du script (heure de l'émission).
   */
  nomCR_: function (cr, nomProjet) {
    var p = String(nomProjet || '').trim().replace(/\s+/g, '-').replace(/[\\/:*?"<>|]+/g, '').slice(0, 40);
    var d = new Date(cr.le);
    return 'chantier-CR' + cr.numero + '-' + p + '-' + Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd-HH'h'mm");
  },

  /**
   * Conversion du document (v19 convertirCr_) : PDF par Google ; s'il refuse, le document est déposé en HTML (il s'ouvre
   * dans un navigateur et s'imprime de là) et la voie est notée (« ⚠ déposé en HTML, pas en PDF », « Réessayer »).
   */
  convertirCR_: function (html, nom) {
    try {
      return { blob: HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nom + '.pdf'), voie: 'direct', nom: nom + '.pdf' };
    } catch (e) {
      return { blob: Utilities.newBlob(html, 'text/html', nom + '.html'), voie: 'html', nom: nom + '.html',
        avertissement: 'La conversion en PDF a échoué (' + (e && e.message || e) + '). Le compte rendu est déposé en HTML : il s\'ouvre dans un navigateur et s\'imprime de là. Réessayer plus tard pour obtenir le PDF.' };
    }
  },

  /**
   * Dépose le document d'un CR émis dans Affaires/<code>/Suivi chantier/CR/ et le note dans le document.
   * x = { code, projet, id (du CR émis), html (le document imprimé), remplacer (« Réessayer » d'un dépôt fait en HTML) }.
   * Rejouable : un CR qui a déjà son PDF le garde. Un dépôt en HTML n'est remplacé que sur « Réessayer », et seulement
   * par un PDF (le fichier HTML part alors à la corbeille).
   */
  deposerCR: function (x, u) {
    var c = Chantier_.cible_(x);
    var html = String(x.html || '');
    if (!html || html.length > Chantier_.HTML_MAX) throw erreur_('SAISIE', html ? 'Document du compte rendu trop lourd (plus de 25 Mo) : choisissez la taille de photos « Compact » ou retirez des photos.' : 'Document du compte rendu vide.');
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    var doc = Chantier_.lire(x);
    var cr = (doc.cr && doc.cr.emis || []).filter(function (e) { return e.id === x.id; })[0];
    if (!cr) throw erreur_('ABSENT', 'Compte rendu introuvable (pas encore synchronisé ?).');
    var ancien = cr.pdf && cr.pdf.voie === 'html' && x.remplacer ? cr.pdf.fichier : '';
    if (cr.pdf && !ancien) return doc;
    var aff = Stockage_.lireJson(c.dossier, 'affaire.json').doc, prj = aff.projets.filter(function (p) { return p.id === c.projet; })[0];
    var conv = Chantier_.convertirCR_(html, Chantier_.nomCR_(cr, prj ? prj.nom : c.projet));
    if (ancien && conv.voie === 'html') { doc.avertissement = conv.avertissement; return doc; }   // toujours refusé : l'ancien dépôt reste
    var suivi = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Suivi chantier', true), 'CR', true);
    var f = suivi.createFile(conv.blob);
    var op = 'op-pdf-' + String(x.id).replace(/[^A-Za-z0-9_-]/g, '').slice(-40) + (ancien ? '-' + String(ancien).replace(/[^A-Za-z0-9_-]/g, '').slice(-12) : '');
    var DEJA = {};
    var dejaNote = function (e) { return e && e.pdf && !(ancien && e.pdf.fichier === ancien); };
    // La conversion est longue et ne dépend pas de la révision : une saisie faite pendant ce temps (présents, collègue)
    // ne doit ni refuser le dépôt ni laisser un PDF en double. Après un CONFLIT, on relit et on réessaie.
    for (var essai = 0; ; essai++) {
      try {
        doc = Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), doc.rev, function (d, maintenant) {
          var e = (d.cr && d.cr.emis || []).filter(function (z) { return z.id === x.id; })[0];
          if (dejaNote(e)) throw DEJA;   // déposé entre-temps par un autre appel : rien à écrire
          CHANTIER_.appliquer(d, { operation: 'noterPdfCR', id: x.id, fichier: f.getId(), nom: conv.nom, lien: f.getUrl(), voie: conv.voie }, { par: u.email, le: maintenant, op: op });
        }, 'Chantier ' + c.projet + ' · ' + (conv.voie === 'html' ? 'CR n°' + cr.numero + ' déposé en HTML' : 'PDF du CR n°' + cr.numero + ' déposé'), u, op);
        break;
      } catch (e) {
        if (e === DEJA) { doc = Chantier_.lire(x); break; }
        if (e.code !== 'CONFLIT' || essai >= 2) {
          // Le document fait foi : document écrit puis journal en échec → le PDF est noté, on le garde.
          var relu;
          try { relu = Chantier_.lire(x); } catch (e2) { throw e; }   // dans le doute, on garde le fichier
          var n = (relu.cr && relu.cr.emis || []).filter(function (z) { return z.id === x.id; })[0];
          if (n && n.pdf && n.pdf.fichier === f.getId()) return relu;
          Chantier_.corbeille_(f.getId());
          throw e;
        }
        doc = Chantier_.lire(x);
      }
    }
    // Op déjà au journal ou dépôt concurrent : le CR garde le PDF déjà noté, celui-ci part à la corbeille.
    var note = (doc.cr && doc.cr.emis || []).filter(function (z) { return z.id === x.id; })[0];
    if (!note || !note.pdf || note.pdf.fichier !== f.getId()) Chantier_.corbeille_(f.getId());
    else if (ancien) Chantier_.corbeille_(ancien);   // remplacé par le PDF : l'ancien dépôt HTML part à la corbeille
    if (conv.avertissement && note && note.pdf && note.pdf.fichier === f.getId()) doc.avertissement = conv.avertissement;
    return doc;
  }
};
