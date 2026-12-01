/**
 * Entrée web : sert la coquille de la version active de l'interface.
 * Le serveur ne contient pas l'interface : elle est sur Drive (Pages.gs).
 */
var SERVEUR_VERSION_ = '2.0.0';

function doGet() {
  var u;
  try {
    u = Droits_.exiger('lecture');
  } catch (e) {
    return pageMessage_('Accès à ' + CIBLE_.nom, e.code ? e.message : 'Erreur : ' + e.message);
  }
  try {
    var html = Pages_.coquille({ moi: { email: u.email, role: u.role }, apparence: Apparence_.lire(), serveur: SERVEUR_VERSION_ });
    return HtmlService.createHtmlOutput(html)
      .setTitle(CIBLE_.nom)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (e) {
    console.error(e && e.stack ? e.stack : e);
    return pageMessage_(CIBLE_.nom + ' n\'a pas pu démarrer', e.code ? e.message : 'Erreur inattendue : ' + e.message);
  }
}

/** Page de secours, sans dépendance à Drive (installation incomplète, accès refusé). */
function pageMessage_(titre, message) {
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<div style="font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px">' +
    '<h1 style="font-size:24px">' + esc(titre) + '</h1><p>' + esc(message) + '</p>' +
    '<p style="color:#555">Serveur ' + esc(SERVEUR_VERSION_) + ' · ' + esc(CIBLE_.nom) + '</p></div>'
  ).setTitle(titre);
}
