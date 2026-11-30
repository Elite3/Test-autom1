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
      appliquer: { droit: 'ecriture', fn: Chantier_.appliquer }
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
    var op = Stockage_.op(x.op) || 'op-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    var le = new Date().toISOString();
    return Stockage_.modifier(c.dossier, Chantier_.fichier(c.projet), x.rev, function (doc) {
      try { CHANTIER_.appliquer(doc, x, { par: u.email, le: le, op: op }); }
      catch (e) { if (e.saisie) throw erreur_('SAISIE', e.message); throw e; }
    }, 'Chantier ' + c.projet + ' · ' + CHANTIER_.decrire(x), u, op, CHANTIER_.vide(c.code, c.projet));
  }
};
