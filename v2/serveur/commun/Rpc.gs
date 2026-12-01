/**
 * Point d'entrée unique du navigateur vers le serveur.
 *
 * Pourquoi : en v19, toute fonction exportée d'un module devenait appelable (liste noire).
 * Ici, seules les actions déclarées dans `routes()` d'un domaine existent ; tout le reste est refusé.
 * Convention Apps Script : une fonction globale dont le nom finit par « _ » n'est pas appelable
 * par google.script.run. Les seules fonctions publiques du projet sont `rpc` et `doGet`.
 *
 * Apps Script ne garantit pas l'ordre de chargement des fichiers : aucun fichier ne lit un autre
 * fichier au chargement. Les routes sont donc assemblées au premier appel.
 */

var NIVEAUX_ = ['lecture', 'ecriture', 'admin'];

/** Domaines du projet : les communs + ceux de la cible (Cible.gs). */
function domaines_() {
  var d = { session: Session_, pages: Pages_, apparence: Apparence_, affaires: Affaires_, chantier: Chantier_, interventions: Interventions_, essais: Essais_, agenda: Agenda_, mails: Mails_, journee: Journee_, admin: Admin_ };
  var propres = CIBLE_.domaines();
  Object.keys(propres).forEach(function (k) {
    if (d[k]) throw new Error('Domaine déclaré deux fois : ' + k);
    d[k] = propres[k];
  });
  return d;
}

var routesCache_ = null;

function routes_() {
  if (routesCache_) return routesCache_;
  var r = {}, doms = domaines_();
  Object.keys(doms).forEach(function (nom) {
    var actions = doms[nom].routes();
    Object.keys(actions).forEach(function (a) {
      var x = actions[a];
      if (!x || typeof x.fn !== 'function' || NIVEAUX_.indexOf(x.droit) < 0) throw new Error('Action mal déclarée : ' + nom + '.' + a);
    });
    r[nom] = actions;
  });
  routesCache_ = r;
  return r;
}

/** Erreur métier : son message est montré tel quel à l'utilisateur. */
function erreur_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

function a_(o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); }

/**
 * Appelée par le navigateur : google.script.run.rpc({ d, a, x }).
 * Ne lève jamais : renvoie { ok: true, r } ou { ok: false, code, message }.
 */
function rpc(requete) {
  try {
    if (!requete || typeof requete.d !== 'string' || typeof requete.a !== 'string') throw erreur_('REQUETE', 'Requête invalide.');
    var r = routes_();
    var action = a_(r, requete.d) && a_(r[requete.d], requete.a) ? r[requete.d][requete.a] : null;
    if (!action) throw erreur_('INCONNUE', 'Action inconnue : ' + requete.d + '.' + requete.a);
    var utilisateur = Droits_.exiger(action.droit);
    var x = requete.x === undefined || requete.x === null ? {} : requete.x;
    if (typeof x !== 'object' || Array.isArray(x)) throw erreur_('REQUETE', 'Données invalides (objet attendu).');
    return { ok: true, r: action.fn(x, utilisateur) };
  } catch (e) {
    if (e && e.code) return { ok: false, code: e.code, message: e.message };
    console.error(e && e.stack ? e.stack : e);
    return { ok: false, code: 'ERREUR', message: 'Erreur inattendue du serveur : ' + (e && e.message ? e.message : String(e)) };
  }
}
