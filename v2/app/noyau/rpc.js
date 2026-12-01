/* Appels au serveur : une seule porte, rpc(domaine, action, données) → Promise.
   En production : google.script.run.rpc. En développement (fichier ouvert hors Apps Script) : window.AP2_FAUX_SERVEUR. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};

  function ErreurServeur(code, message) { this.code = code; this.message = message; }
  ErreurServeur.prototype = Object.create(Error.prototype);
  AP2.ErreurServeur = ErreurServeur;

  var DELAI_MS = 45000;   // au-delà, on considère le réseau perdu (l'op éventuellement appliquée sera reconnue au renvoi)

  /**
   * Appel brut au serveur. La coquille le surveille (magasin.appel) pour savoir si l'on est hors ligne.
   * delai (ms, facultatif) : attente maximale de cet appel (envoi d'une image : proportionnelle à sa taille).
   * Un délai dépassé rejette en RESEAU avec e.delai = true : la requête a pu partir, voire être appliquée.
   */
  AP2.rpcBrut = AP2.rpc = function (d, a, x, delai) {
    var ms = delai > 0 ? delai : DELAI_MS;
    return new Promise(function (resoudre, rejeter) {
      var fini = false;
      var minuterie = setTimeout(function () { panne(new Error('pas de réponse après ' + Math.round(ms / 1000) + ' s'), true); }, ms);
      var fin = function (rep) {
        if (fini) return; fini = true; clearTimeout(minuterie);
        if (rep && rep.ok) resoudre(rep.r);
        else rejeter(new ErreurServeur(rep && rep.code || 'ERREUR', rep && rep.message || 'Réponse du serveur illisible.'));
      };
      var panne = function (e, expire) {
        if (fini) return; fini = true; clearTimeout(minuterie);
        var err = new ErreurServeur('RESEAU', 'Le serveur ne répond pas (' + (e && e.message ? e.message : e) + '). Vérifiez la connexion puis réessayez.');
        if (expire) err.delai = true;
        rejeter(err);
      };
      var requete = { d: d, a: a, x: x === undefined ? {} : x };
      if (window.google && google.script && google.script.run) {
        google.script.run.withSuccessHandler(fin).withFailureHandler(function (e) { panne(e); }).rpc(requete);
      } else if (window.AP2_FAUX_SERVEUR) {
        setTimeout(function () { try { fin(window.AP2_FAUX_SERVEUR(JSON.parse(JSON.stringify(requete)))); } catch (e) { panne(e); } }, 60);
      } else {
        panne(new Error('aucun serveur'));
      }
    });
  };
})();
