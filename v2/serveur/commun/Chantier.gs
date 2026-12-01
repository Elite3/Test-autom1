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

  /**
   * Descripteur du document pour DocProjet_ (créé à l'appel : CHANTIER_ vient d'un autre fichier). Photos vivantes : celles
   * des actions et infos (archivées comprises). Une photo qui en sort reste dans Drive si une copie supprimée la garde
   * (↩ Annuler la remet avec elle) ou si un CR émis la cite (réimpression, dépôt du PDF différé).
   */
  desc_: function () {
    return {
      nom: 'Chantier', ou: 'du suivi', regles: CHANTIER_, fichier: Chantier_.fichier, dossierPhotos: 'Suivi chantier',
      elementDe: function (doc, id) { return doc.actions.filter(function (a) { return a.id === id; })[0]; },
      fichiersPhotos: function (doc) {
        var t = [];
        doc.actions.forEach(function (a) { (a.photos || []).forEach(function (p) { t.push({ photo: p.id, fichier: p.fichier, legende: p.legende }); }); });
        return t;
      },
      garde: function (doc, id) {
        if ((doc.supprimees || []).some(function (z) { return (z.photos || []).some(function (p) { return p.id === id; }); })) return '';
        return CHANTIER_.trouverPhoto(doc, id) ? 'Photo retirée du suivi. Son fichier reste dans Drive : un compte rendu émis la cite encore.' : null;
      },
      // règle « toutes les fiches liées terminées → À valider » : vérifiée sur les fiches du serveur, jamais sur la
      // copie de l'appareil qui l'envoie (périmée, ou portant un passage « Terminée » refusé ou en conflit)
      contexte: function (c, x) {
        if (x.operation !== 'validerParInterventions') return null;
        var lu = Stockage_.lireJson(c.dossier, Interventions_.fichier(c.projet));
        return { fichesInterventions: lu.existe && Array.isArray(lu.doc.fiches) ? lu.doc.fiches : [] };
      }
    };
  },

  cible_: function (x) { return DocProjet_.cible_(x); },
  lire: function (x) { return DocProjet_.lire(Chantier_.desc_(), x); },
  /** x = { code, projet, rev, op, operation, …champs de l'opération } (opérations de partage/chantier.js). */
  appliquer: function (x, u) { return DocProjet_.appliquer(Chantier_.desc_(), x, u); },
  /** Photo d'une action ou d'une info, avec son image : Affaires/<code>/Suivi chantier/Photos/. */
  envoyerPhoto: function (x, u) { return DocProjet_.envoyerPhoto(Chantier_.desc_(), x, u); },
  lirePhoto: function (x) { return DocProjet_.lirePhoto(Chantier_.desc_(), x); },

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
          DocProjet_.corbeille_(f.getId());
          throw e;
        }
        doc = Chantier_.lire(x);
      }
    }
    // Op déjà au journal ou dépôt concurrent : le CR garde le PDF déjà noté, celui-ci part à la corbeille.
    var note = (doc.cr && doc.cr.emis || []).filter(function (z) { return z.id === x.id; })[0];
    if (!note || !note.pdf || note.pdf.fichier !== f.getId()) DocProjet_.corbeille_(f.getId());
    else if (ancien) DocProjet_.corbeille_(ancien);   // remplacé par le PDF : l'ancien dépôt HTML part à la corbeille
    if (conv.avertissement && note && note.pdf && note.pdf.fichier === f.getId()) doc.avertissement = conv.avertissement;
    return doc;
  }
};
