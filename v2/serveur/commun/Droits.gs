/**
 * Droits : qui peut lire, écrire, administrer.
 *
 * Rôles, du plus faible au plus fort : 'lecture' < 'ecriture' < 'admin'.
 * - Le propriétaire (AP2_PROPRIETAIRE, posé par INSTALLER) est toujours admin.
 *   On ne le déduit PAS de Session.getEffectiveUser() : l'application s'exécute en tant que l'utilisateur
 *   qui l'ouvre, donc l'adresse effective est celle de chaque visiteur.
 * - Les rôles nominatifs sont dans la propriété du script AP2_ROLES : {"adresse@x.fr": "ecriture", ...}.
 * - AP2_ROLE_DEFAUT donne le rôle des autres comptes qui ouvrent l'application ('' = aucun accès).
 *   Par défaut : aucun accès. La v19 laissait toute personne ayant le lien lire toutes les affaires.
 */
var Droits_ = {
  /** Utilisateur courant : { email, role }. Lève si l'adresse est illisible. */
  courant: function () {
    var email = '';
    try { email = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { email = ''; }
    var proprio = String(PropertiesService.getScriptProperties().getProperty('AP2_PROPRIETAIRE') || '').toLowerCase();
    if (!email) {
      throw erreur_('IDENTITE', 'Votre adresse n\'est pas transmise à l\'application. Déployez l\'application en « Exécuter en tant que : utilisateur accédant » ou dans le même domaine Google Workspace.');
    }
    return { email: email, role: proprio && email === proprio ? 'admin' : Droits_.roleDe_(email) };
  },

  roleDe_: function (email) {
    var p = PropertiesService.getScriptProperties();
    var roles = Droits_.lireRoles_(p.getProperty('AP2_ROLES'));
    if (a_(roles, email)) return roles[email];
    var defaut = p.getProperty('AP2_ROLE_DEFAUT') || '';
    return NIVEAUX_.indexOf(defaut) >= 0 ? defaut : '';
  },

  lireRoles_: function (texte) {
    if (!texte) return {};
    var o;
    try { o = JSON.parse(texte); } catch (e) { throw erreur_('CONFIG', 'Propriété AP2_ROLES illisible (JSON attendu).'); }
    var r = {};
    Object.keys(o || {}).forEach(function (k) { if (NIVEAUX_.indexOf(o[k]) >= 0) r[String(k).toLowerCase()] = o[k]; });
    return r;
  },

  /** Vérifie que l'utilisateur courant a au moins le niveau demandé ; renvoie l'utilisateur. */
  exiger: function (niveau) {
    var u = Droits_.courant();
    if (!u.role) throw erreur_('ACCES', 'Accès refusé : votre compte (' + u.email + ') n\'a pas de rôle dans AutoPilot. Demandez-le à l\'administrateur.');
    if (NIVEAUX_.indexOf(u.role) < NIVEAUX_.indexOf(niveau)) {
      throw erreur_('ACCES', 'Action réservée au rôle « ' + niveau + ' » (votre rôle : « ' + u.role + ' »).');
    }
    return u;
  },

  /** Admin : remplace la table des rôles. */
  ecrireRoles_: function (roles) {
    var propres = {};
    Object.keys(roles || {}).forEach(function (k) {
      var email = String(k).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw erreur_('SAISIE', 'Adresse invalide : ' + k);
      if (NIVEAUX_.indexOf(roles[k]) < 0) throw erreur_('SAISIE', 'Rôle invalide pour ' + email + ' : ' + roles[k]);
      propres[email] = roles[k];
    });
    PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify(propres));
    return propres;
  }
};
