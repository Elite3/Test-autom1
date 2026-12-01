/** Cible de construction : ce projet Apps Script est AutoPilot Terrain. */
var CIBLE_ = {
  id: 'terrain',
  nom: 'AutoPilot Terrain',
  apparenceDefaut: { c: 'cockpit', s: 'moderne', p: 'inter', d: 'tactile', n: 'haut' },
  /** Feuille de route du matin (Ma journée) : le déclencheur se pose dans ce projet (INSTALLER_JOURNEE) ; la construction
   *  ajoute alors la portée script.scriptapp à son seul manifeste. Un seul déclencheur pour les deux projets : Terrain. */
  journee: true,
  /** Domaines serveur propres au Terrain (s'ajoutent aux domaines communs). */
  domaines: function () { return {}; }
};
