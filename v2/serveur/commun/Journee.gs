/**
 * Domaine « journee » : feuille de route « 🖨 Ma journée » (v19 AT-F43, AT-F44 ; apiJournee).
 *
 * Tranche J2 : lecture seule. La boîte « 🖨 Ma journée » du Cockpit (Bureau et Terrain) demande si le PDF de ce matin
 * existe ; la réponse vient du document Drive commun aux deux projets « AutoPilot v2/Feuilles de route/journee.json »
 * (écrit par la préparation du matin, tranche J3, toujours par Stockage_.modifier) :
 *   { format: 'autopilot2-journee', version: 1, rev,
 *     dernier: { id, url, auj, heure, cree, quand, projets, lignes, lecturesEnEchec?, avertissement? } | null,
 *     erreur: { auj, heure, message } | null,
 *     installation: { cible, par, le } | null }
 * Pourquoi un document et pas les propriétés du script ni ScriptApp (critique C1, C2) : Bureau et Terrain sont deux
 * projets (chacun ses propriétés), et ScriptApp.getProjectTriggers() ne voit que les déclencheurs de l'utilisateur
 * courant (exécution « en tant qu'utilisateur accédant ») ; il demanderait de plus une portée à tous les utilisateurs.
 * Aucune route n'appelle donc jamais ScriptApp.
 */
var Journee_ = {
  DOSSIER: 'Feuilles de route',
  FICHIER: 'journee.json',

  routes: function () {
    return {
      etat: { droit: 'lecture', fn: function () { return Journee_.etat(); } }
    };
  },

  /** Le document commun, ou null si le dossier « Feuilles de route » ou le fichier n'existe pas encore. */
  lireEtat_: function () {
    var d = Stockage_.dossier(Stockage_.racine(), Journee_.DOSSIER, false);
    if (!d) return null;
    var lu = Stockage_.lireJson(d, Journee_.FICHIER);
    return lu.existe && lu.doc && typeof lu.doc === 'object' ? lu.doc : null;
  },

  /**
   * État du PDF du matin, pour la boîte (v19 apiJournee) : « ce matin » se juge sur le jour de Paris du serveur (auj),
   * jamais sur la date de l'appareil (C14). Le PDF n'est proposé que s'il est d'aujourd'hui et que son adresse est en
   * https:// ; une erreur d'un autre jour n'est pas montrée.
   * → { auj, installee, cible, aujourdhui: { url, heure, incomplete } | null, erreur }
   */
  etat: function () {
    var auj = Affaires_.jourParis_(new Date());
    var doc = Journee_.lireEtat_() || {};
    var installation = doc.installation || null, dernier = doc.dernier || null, err = doc.erreur || null;
    var url = dernier ? String(dernier.url || '') : '';
    var aujourdhui = dernier && dernier.auj === auj && /^https:\/\//.test(url)
      ? { url: url, heure: String(dernier.heure || ''), incomplete: !!dernier.lecturesEnEchec } : null;
    return {
      auj: auj,
      installee: !!installation,
      cible: installation ? String(installation.cible || '') : '',
      aujourdhui: aujourdhui,
      erreur: err && err.auj === auj ? String(err.message || '') : ''
    };
  }
};
