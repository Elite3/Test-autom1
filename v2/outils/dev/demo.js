/* Démonstration : installe le vrai serveur sur le faux Drive, lui fait servir les fichiers embarqués,
   et crée quelques affaires d'exemple. Le navigateur parle ensuite au serveur par AP2_FAUX_SERVEUR. */
(function () {
  // En démo, les fichiers d'interface sont embarqués dans la page (pas de Drive réel) : même contenu, pas d'empreinte à vérifier.
  Pages_.fichier = function (nom) {
    if (!Object.prototype.hasOwnProperty.call(window.AP2_FICHIERS_DEV, nom)) throw erreur_('ABSENT', 'Fichier inconnu : ' + nom);
    return window.AP2_FICHIERS_DEV[nom];
  };
  INSTALLER();
  var u = { email: FAUX_GAS.email };
  [['24-117', 'Station d\'épuration Lyon-Sud', 'Métropole de Lyon', 'Saint-Fons', ['Lot 1 Prétraitement', 'Lot 2 Traitement eaux', 'Lot 3 Boues']],
   ['25-031', 'Usine d\'eau potable', 'Syndicat des eaux', 'Givors', ['Filtration']],
   ['25-044', 'Poste de relevage Les Saules', 'Commune de Vénissieux', 'Vénissieux', []]].forEach(function (a) {
    var doc = Affaires_.creer({ code: a[0], nom: a[1], client: a[2], site: a[3] }, u);
    a[4].forEach(function (p, i) { doc = Affaires_.ajouterProjet({ code: a[0], rev: doc.rev, nom: p.replace(/^Lot \d /, ''), lot: /^Lot/.test(p) ? p.slice(0, 5) : '' }, u); });
  });
  window.AP2_FAUX_SERVEUR = rpc;
})();
