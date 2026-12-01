/** Cible de construction : ce projet Apps Script est AutoPilot Bureau. */
var CIBLE_ = {
  id: 'bureau',
  nom: 'AutoPilot Bureau',
  apparenceDefaut: { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' },
  /** Feuille de route du matin (Ma journée) : le déclencheur se pose dans ce projet (INSTALLER_JOURNEE) ; la construction
   *  ajoute alors la portée script.scriptapp à son seul manifeste. Un seul déclencheur pour les deux projets : Terrain. */
  journee: false,
  /** Domaines serveur propres au Bureau (s'ajoutent aux domaines communs). */
  domaines: function () { return {}; }
};
