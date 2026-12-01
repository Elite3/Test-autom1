/**
 * Agenda et mails : lecture seule, chacun les siens (l'application s'exécute avec le compte de l'utilisateur).
 * Rien n'est stocké côté serveur : un rendez-vous ou un mail n'entre dans un projet que si l'utilisateur le
 * rattache (copie dans le document chantier).
 */
var Agenda_ = {
  JOURS: 8,
  routes: function () {
    return { evenements: { droit: 'lecture', fn: function (x) { return Agenda_.evenements(x); } } };
  },
  /** Aujourd'hui + 7 jours de l'agenda principal de l'utilisateur. */
  evenements: function (x) {
    var jours = Math.min(Math.max(parseInt(x.jours, 10) || Agenda_.JOURS, 1), 31);
    var debut = new Date(); debut.setHours(0, 0, 0, 0);
    var fin = new Date(debut.getTime() + jours * 86400000);
    var cal;
    try { cal = CalendarApp.getDefaultCalendar(); }
    catch (e) { throw erreur_('AUTORISATION', 'Agenda Google inaccessible : autorisez l\'accès à l\'agenda (lecture seule) à l\'ouverture de l\'application. Détail : ' + e.message); }
    return cal.getEvents(debut, fin).slice(0, 200).map(function (ev) {
      return { id: ev.getId(), titre: ev.getTitle(), debut: ev.getStartTime().toISOString(), fin: ev.getEndTime().toISOString(),
        journee: ev.isAllDayEvent(), lieu: ev.getLocation() || '' };
    });
  }
};

var Mails_ = {
  routes: function () {
    return { lies: { droit: 'lecture', fn: function (x) { return Mails_.lies(x); } } };
  },
  /**
   * Fils de mails récents qui citent un des codes d'affaire demandés (sujet ou contenu).
   * x = { codes: ['24-117', …], jours: 14 } → [{ threadId, sujet, de, date, extrait, lien, codes: [...] }]
   */
  lies: function (x) {
    // Codes d'affaire valides selon la règle partagée (v19 AFFAIRE.code / refus : 1 à 40 caractères [A-Z0-9.-]) ;
    // un texte non normalisé est écarté (jamais de guillemet dans la requête Gmail).
    var codes = (Array.isArray(x.codes) ? x.codes : []).map(function (c) { return String(c).toUpperCase(); })
      .filter(function (c) { return AFFAIRES_.refusCode(c) === ''; }).slice(0, 40);
    if (!codes.length) return [];
    var jours = Math.min(Math.max(parseInt(x.jours, 10) || 14, 1), 90);
    var requete = 'newer_than:' + jours + 'd (' + codes.map(function (c) { return '"' + c + '"'; }).join(' OR ') + ')';
    var fils;
    try { fils = GmailApp.search(requete, 0, 40); }
    catch (e) { throw erreur_('AUTORISATION', 'Messagerie inaccessible : autorisez la lecture des mails à l\'ouverture de l\'application. Détail : ' + e.message); }
    return fils.map(function (f) {
      var m = f.getMessages()[0], sujet = f.getFirstMessageSubject() || '(sans objet)';
      var extrait = String(m.getPlainBody() || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      var texte = (sujet + ' ' + extrait).toUpperCase();
      return { threadId: f.getId(), sujet: sujet, de: m.getFrom(), date: f.getLastMessageDate().toISOString(), extrait: extrait,
        lien: 'https://mail.google.com/mail/u/0/#all/' + f.getId(), codes: codes.filter(function (c) { return texte.indexOf(c) >= 0; }) };
    });
  }
};
