/**
 * Apparence choisie par chaque utilisateur (couleurs, skin, police, densité, disposition).
 * Rangée dans les propriétés de l'utilisateur : elle le suit sur tous ses appareils.
 * Les valeurs admises sont la liste blanche AXES_APPARENCE_ ; l'interface doit proposer les mêmes.
 */
var AXES_APPARENCE_ = {
  c: ['atelier', 'signal', 'cockpit', 'controle', 'etudes', 'soleil', 'foret'],
  s: ['moderne', 'classique', 'industriel', 'epure', 'arrondi'],
  p: ['inter', 'dmsans', 'plex', 'atkinson', 'source', 'barlow', 'hanken', 'systeme'],
  d: ['compacte', 'confort', 'tactile'],
  n: ['cote', 'haut']
};

var Apparence_ = {
  CLE: 'ap2.apparence',

  routes: function () {
    return {
      lire: { droit: 'lecture', fn: function () { return Apparence_.lire(); } },
      enregistrer: { droit: 'lecture', fn: function (x) { return Apparence_.enregistrer(x); } }
    };
  },

  nettoyer_: function (o, base) {
    var r = {};
    Object.keys(AXES_APPARENCE_).forEach(function (k) {
      r[k] = o && AXES_APPARENCE_[k].indexOf(o[k]) >= 0 ? o[k] : base[k];
    });
    return r;
  },

  lire: function () {
    var t = PropertiesService.getUserProperties().getProperty(Apparence_.CLE);
    var o = null;
    try { o = t ? JSON.parse(t) : null; } catch (e) { o = null; }
    return Apparence_.nettoyer_(o, CIBLE_.apparenceDefaut);
  },

  enregistrer: function (x) {
    var r = Apparence_.nettoyer_(x, Apparence_.lire());
    PropertiesService.getUserProperties().setProperty(Apparence_.CLE, JSON.stringify(r));
    return r;
  }
};

/** Domaine « session » : qui suis-je, dans quel projet. */
var Session_ = {
  routes: function () {
    return {
      moi: { droit: 'lecture', fn: function (x, u) { return { email: u.email, role: u.role, cible: CIBLE_.id, nomCible: CIBLE_.nom, serveur: SERVEUR_VERSION_ }; } }
    };
  }
};
