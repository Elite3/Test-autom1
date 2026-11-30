/* Appels au serveur : une seule porte, rpc(domaine, action, données) → Promise.
   En production : google.script.run.rpc. En développement (fichier ouvert hors Apps Script) : window.AP2_FAUX_SERVEUR. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};

  function ErreurServeur(code, message) { this.code = code; this.message = message; }
  ErreurServeur.prototype = Object.create(Error.prototype);
  AP2.ErreurServeur = ErreurServeur;

  AP2.rpc = function (d, a, x) {
    return new Promise(function (resoudre, rejeter) {
      var fin = function (rep) {
        if (rep && rep.ok) resoudre(rep.r);
        else rejeter(new ErreurServeur(rep && rep.code || 'ERREUR', rep && rep.message || 'Réponse du serveur illisible.'));
      };
      var panne = function (e) { rejeter(new ErreurServeur('RESEAU', 'Le serveur ne répond pas (' + (e && e.message ? e.message : e) + '). Vérifiez la connexion puis réessayez.')); };
      var requete = { d: d, a: a, x: x === undefined ? {} : x };
      if (window.google && google.script && google.script.run) {
        google.script.run.withSuccessHandler(fin).withFailureHandler(panne).rpc(requete);
      } else if (window.AP2_FAUX_SERVEUR) {
        setTimeout(function () { try { fin(window.AP2_FAUX_SERVEUR(JSON.parse(JSON.stringify(requete)))); } catch (e) { panne(e); } }, 60);
      } else {
        panne(new Error('aucun serveur'));
      }
    });
  };
})();
