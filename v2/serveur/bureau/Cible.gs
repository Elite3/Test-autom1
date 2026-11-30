/** Cible de construction : ce projet Apps Script est AutoPilot Bureau. */
var CIBLE_ = {
  id: 'bureau',
  nom: 'AutoPilot Bureau',
  apparenceDefaut: { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' },
  /** Domaines serveur propres au Bureau (s'ajoutent aux domaines communs). */
  domaines: function () { return {}; }
};
