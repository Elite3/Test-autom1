/** Cible de construction : ce projet Apps Script est AutoPilot Terrain. */
var CIBLE_ = {
  id: 'terrain',
  nom: 'AutoPilot Terrain',
  apparenceDefaut: { c: 'cockpit', s: 'moderne', p: 'inter', d: 'tactile', n: 'haut' },
  /** Domaines serveur propres au Terrain (s'ajoutent aux domaines communs). */
  domaines: function () { return {}; }
};
