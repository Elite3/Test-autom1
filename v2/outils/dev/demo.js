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
  // Démo : le Drive est en mémoire, une copie locale d'une session précédente n'aurait plus de sens.
  try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ap2:') === 0) localStorage.removeItem(k); }); } catch (e) { /* stockage indisponible */ }
  window.AP2_FAUX_SERVEUR = function (requete) {
    if (FAUX_GAS.horsLigne) throw new Error('réseau coupé (simulation)');
    return rpc(requete);
  };
  /** Outils de démonstration (menu du compte) : couper le réseau, faire modifier une affaire par un collègue. */
  window.AP2_DEMO = {
    reseau: function (coupe) { FAUX_GAS.horsLigne = !!coupe; if (coupe) AP2.magasin.passerHorsLigne(); else AP2.magasin.sonder(); },
    collegue: function (code) {
      var avant = FAUX_GAS.email; FAUX_GAS.email = 'collegue@exemple.fr';
      try {
        PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
        var d = Affaires_.lire({ code: code });
        Affaires_.modifier({ code: code, rev: d.rev, champs: { description: 'Modifié par un collègue à ' + new Date().toLocaleTimeString('fr-FR') } }, { email: 'collegue@exemple.fr' });
      } finally { FAUX_GAS.email = avant; }
    }
  };
})();
