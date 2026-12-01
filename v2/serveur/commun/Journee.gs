/**
 * Domaine « journee » : feuille de route « 🖨 Ma journée » (v19 AT-F43, AT-F44 ; apiJournee, preparerJournee,
 * journeeDuMatin, installerJournee, etatJournee, desinstallerJournee).
 *
 * La boîte « 🖨 Ma journée » du Cockpit (Bureau et Terrain) demande si le PDF de ce matin existe (route journee.etat,
 * lecture seule). La réponse vient du document Drive commun aux deux projets
 * « AutoPilot v2/Feuilles de route/journee.json », écrit par la préparation du matin, toujours par Stockage_.modifier :
 *   { format: 'autopilot2-journee', version: 1, rev,
 *     dernier: { id, url, auj, heure, cree, quand, projets, lignes, lecturesEnEchec?, avertissement? } | null,
 *     erreur: { auj, heure, message } | null,
 *     installation: { cible, par, le } | null,
 *     modifie: { par, le } }
 * (dernier.cree = date de création du PDF dans Drive ; dernier.quand = heure de la préparation, v19 info.quand.)
 * Pourquoi un document et pas les propriétés du script ni ScriptApp (critique C1, C2) : Bureau et Terrain sont deux
 * projets (chacun ses propriétés), et ScriptApp.getProjectTriggers() ne voit que les déclencheurs de l'utilisateur
 * courant (exécution « en tant qu'utilisateur accédant ») ; il demanderait de plus une portée à tous les utilisateurs.
 * Aucune route n'appelle donc jamais ScriptApp ; seules les fonctions d'éditeur de la cible qui porte la feuille
 * (CIBLE_.journee : AutoPilot Terrain, dont le seul manifeste a la portée script.scriptapp) le font.
 *
 * PDF du matin (tranche J3) : du lundi au vendredi, entre 6 h et 7 h (heure de Paris), JOURNEE_DU_MATIN lit toutes les
 * affaires en cours — avec les MÊMES règles que le navigateur (JOURNEE_, partage/journee.js : « le PDF ne peut pas dire
 * autre chose que l'écran ») — et range « Feuille de route AAAA-MM-JJ.pdf » dans « AutoPilot v2/Feuilles de route/ ».
 * Deux projets, deux verrous, un seul dossier (critique C3) : chaque passage écrit avec sa propre op ; « le plus récent
 * gagne » (cree, puis id) ; le ménage ne jette jamais le fichier cité par le document relu, ni un fichier du jour plus
 * récent que lui (un autre passage en vol le revendiquera).
 */
var Journee_ = {
  DOSSIER: 'Feuilles de route',
  FICHIER: 'journee.json',
  /** Fonction appelée par le déclencheur du matin (globale, sans « _ » final : Apps Script l'exige). */
  FONCTION: 'JOURNEE_DU_MATIN',
  HEURE: 6,
  FUSEAU: 'Europe/Paris',
  GARDER_JOURS: 30,
  /** Budget de lecture du matin (v19 JOURNEE.BUDGET_MS) : au-delà, « pas lu à temps » → illisible. Réglable par les tests. */
  BUDGET_MS: 240000,
  /** Seuls ces noms sont rangés par le ménage ; les autres fichiers du dossier ne sont jamais touchés (v19 JOURNEE.NOM). */
  NOM: /^Feuille de route (\d{4}-\d{2}-\d{2})\.pdf$/,

  routes: function () {
    return {
      etat: { droit: 'lecture', fn: function () { return Journee_.etat(); } }
    };
  },

  /** L'heure du serveur ; remplacée par les tests. */
  maintenant_: function () { return new Date(); },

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
    var auj = Affaires_.jourParis_(Journee_.maintenant_());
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
  },

  /* ---------- PDF du matin (tranche J3) ---------- */

  /** Document de départ (fichier absent). */
  modeleDoc_: function () { return { format: 'autopilot2-journee', version: 1, rev: 0, dernier: null, erreur: null, installation: null }; },

  /**
   * Écrit le document commun par Stockage_.modifier (verrou, relecture avant écriture, journal du dossier), avec une op
   * propre à CE passage : un second PREPARER_JOURNEE le même jour doit pouvoir remplacer la feuille (C1). Une écriture de
   * l'autre projet entre la lecture et le verrou (CONFLIT) : on relit et on réessaie, deux fois au plus.
   */
  ecrire_: function (mutateur, quoi, u) {
    var d = Stockage_.dossier(Stockage_.racine(), Journee_.DOSSIER, true);
    var op = 'jrn-' + Utilities.getUuid().replace(/-/g, '');
    for (var essai = 0; ; essai++) {
      var lu = Stockage_.lireJson(d, Journee_.FICHIER);
      try { return Stockage_.modifier(d, Journee_.FICHIER, lu.existe ? lu.doc.rev : 0, mutateur, quoi, u, op, Journee_.modeleDoc_()); }
      catch (e) { if (e.code !== 'CONFLIT' || essai >= 2) throw e; }
    }
  },

  /** Vrai si le fichier a (ou sa note) est plus ancien que b : date de création, puis id (règle commune aux deux projets). */
  plusAncien_: function (a, b) {
    var ca = String(a && a.cree || ''), cb = String(b && b.cree || '');
    return ca < cb || (ca === cb && String(a && a.id || '') < String(b && b.id || ''));
  },

  /** 'AAAA-MM-JJ' décalé de n jours. */
  decaler_: function (auj, n) { var d = new Date(auj + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); },

  /**
   * Ce que le navigateur lit, lu ici (v19 donneesJournee_) : TOUTES les affaires en cours (Affaires_.liste, sans le
   * plafond PRECHARGE_MAX du préchargement), leurs projets actifs (projet archivé absent ; affaire archivée absente : elle
   * n'est pas dans la liste), le Suivi chantier, les Interventions et les Essais de chacun, en une liste Drive par affaire
   * (Affaires_.lireAffaire_, la boucle du préchargement). Lecture directe par Stockage_, sans Droits_.exiger (il lève
   * IDENTITE sans adresse dans un déclencheur).
   * Illisible, jamais vide (L1-AT-13) : un document en échec (JSON invalide, exception) ou pas lu dans le budget
   * (« pas lu à temps ») vaut null avec son message dans `illisible` ; un dossier ou un affaire.json introuvable ou
   * illisible donne une entrée `affaireNonLue`. Un document jamais créé est vide (pas une panne).
   * → projets au format de AP2.journee.projets (entrée `projets` de JOURNEE_.modele), plus `illisible` sur une entrée
   *   en échec : [{ cle, code, projet, libelle, chantier, interventions, essais, illisible? } | { …, affaireNonLue: true }]
   */
  donnees_: function (budgetMs) {
    var budget = typeof budgetMs === 'number' ? budgetMs : Journee_.BUDGET_MS, debut = Date.now();
    var horsBudget = function () { return Date.now() - debut > budget; };
    var msg = function (e) { return String((e && e.message) || e || 'erreur inconnue'); };
    var parent = Affaires_.dossierAffaires_(), projets = [];
    Affaires_.liste().forEach(function (a) {
      var nonLue = function (m) {
        projets.push({ cle: a.code, code: a.code, projet: '', libelle: a.code + (a.nom ? ' · ' + a.nom : ''), affaireNonLue: true,
          chantier: null, interventions: null, essais: null, illisible: { chantier: m, interventions: m, essais: m } });
      };
      if (horsBudget()) { nonLue('pas lu à temps'); return; }
      var erreurs = {}, r;
      var garde = function (lireDoc, module, p) {
        if (horsBudget()) { erreurs[p.id + '/' + module] = 'pas lu à temps'; return null; }
        try { return lireDoc(); } catch (e) { erreurs[p.id + '/' + module] = msg(e); return null; }
      };
      try { r = Affaires_.lireAffaire_(parent, a.code, garde); } catch (e) { nonLue(msg(e)); return; }
      if (!r) { nonLue('dossier ou affaire.json introuvable'); return; }
      r.projets.forEach(function (x) {
        var p = x.projet, e = { cle: a.code + '/' + p.id, code: a.code, projet: p.id, libelle: a.code + ' · ' + p.nom, chantier: x.chantier, interventions: x.interventions, essais: x.essais };
        var ill = {}, ko = false;
        ['chantier', 'interventions', 'essais'].forEach(function (m) { if (erreurs[p.id + '/' + m]) { ill[m] = erreurs[p.id + '/' + m]; ko = true; } });
        if (ko) e.illisible = ill;
        projets.push(e);
      });
    });
    return projets;
  },

  /**
   * Prépare la feuille de route du jour et la range dans le Drive (v19 preparerJournee) ; à la main depuis l'éditeur
   * (PREPARER_JOURNEE, un week-end aussi) ou par le déclencheur du matin. Sans filtre de responsable ni d'affaire : toutes
   * les lignes de tous les projets. Le PDF est créé hors verrou, puis noté dans le document commun (« le plus récent
   * gagne »), puis le ménage. En échec : erreur { auj, heure, message } notée, puis l'erreur d'origine remonte (mail
   * d'échec des déclencheurs au propriétaire).
   * → { info: la feuille rangée (dernier du document : la nôtre, ou une plus récente de l'autre projet), texte }
   */
  preparer_: function () {
    var proprio = String(PropertiesService.getScriptProperties().getProperty('AP2_PROPRIETAIRE') || '').toLowerCase();
    if (!proprio) throw new Error('Feuille de route : lancez d\'abord INSTALLER.');
    var racine = Stockage_.racine();   // installation exigée avant toute écriture (v19 exigerReglages_)
    var u = { email: proprio };
    var maintenant = Journee_.maintenant_();
    var auj = Affaires_.jourParis_(maintenant), heure = Utilities.formatDate(maintenant, Journee_.FUSEAU, 'HH:mm');
    var info, doc, dossier, modele;
    try {
      modele = JOURNEE_.modele({ auj: auj, maintenant: maintenant.getTime(), quand: JOURNEE_.texteQuand({ auto: true, heure: heure }), qui: '', affaire: '',
        suivis: { interventions: true, essais: true }, projets: Journee_.donnees_() });
      var html = JOURNEE_.html(modele, { pourPdf: true }), nom = 'Feuille de route ' + auj + '.pdf', pdf;
      // une seule voie : la feuille est un PDF (Journee_.NOM), jamais de repli HTML (v19 S2:2342)
      try { pdf = HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nom); }
      catch (e) { throw erreur_('CONVERSION', 'La conversion en PDF a échoué (' + ((e && e.message) || e) + ').'); }
      dossier = Stockage_.dossier(racine, Journee_.DOSSIER, true);
      var f = dossier.createFile(pdf);   // hors verrou, comme les photos et les dépôts
      var nLignes = modele.projets.reduce(function (s, p) { return s + p.lignes.length; }, 0);
      info = { id: f.getId(), url: f.getUrl(), auj: auj, heure: heure, cree: new Date(f.getDateCreated()).toISOString(), quand: maintenant.toISOString(),
        projets: modele.projets.length, lignes: nLignes };
      // L1-AT-13 : des lectures en échec rendent la feuille incomplète ; elle le dit en bas de page, et ici.
      var ko = modele.illisiblesModules || [], nKo = ko.reduce(function (s, x) { return s + x.modules.length; }, 0);
      if (nKo) {
        info.lecturesEnEchec = nKo;
        info.avertissement = nKo + ' lecture(s) en échec — la feuille est incomplète : ' + ko.map(function (x) { return x.projet + ' (' + x.modules.join(', ') + ')'; }).join(' ; ');
      }
      doc = Journee_.ecrire_(function (d) {
        var x = d.dernier;
        // une feuille du jour plus récente (préparée par l'autre projet pendant la nôtre) reste : la nôtre partira au ménage
        if (x && x.auj === auj && !Journee_.plusAncien_(x, info)) return Stockage_.INCHANGE;
        d.dernier = info;
        d.erreur = null;
      }, 'Feuille de route ' + auj + ' rangée : ' + nLignes + ' ligne(s) sur ' + modele.projets.length + ' projet(s)', u);
    } catch (e) {
      var message = (e && e.message) || String(e);
      try { Journee_.ecrire_(function (d) { d.erreur = { auj: auj, heure: heure, message: message }; }, 'Feuille de route ' + auj + ' : échec', u); }
      catch (e2) { console.error('Feuille de route : échec non noté dans ' + Journee_.FICHIER + ' (' + ((e2 && e2.message) || e2) + ')'); }
      throw e;
    }
    Journee_.menage_(dossier, auj);
    var gagne = doc.dernier && doc.dernier.id === info.id, retenu = gagne ? info : doc.dernier;
    var texte = gagne
      ? 'Feuille de route ' + auj + ' : ' + info.lignes + ' ligne(s) sur ' + info.projets + ' projet(s) — ' + info.url
      : 'Feuille de route ' + auj + ' : une feuille plus récente (préparée à ' + retenu.heure + ') est déjà rangée — ' + retenu.url;
    if (info.avertissement && gagne) texte += '\n⚠ ' + info.avertissement;
    Logger.log(texte);
    return { info: retenu, texte: texte };
  },

  /**
   * Ménage sûr du dossier (v19 : la nouvelle d'abord, puis le ménage ; critique C3). Le document est relu : le fichier
   * qu'il cite n'est jamais jeté ; un fichier du même jour part à la corbeille seulement s'il est plus ancien que le cité
   * (un plus récent appartient à un passage en vol) ; tout fichier de plus de 30 jours part aussi. Seuls les noms reconnus
   * (Journee_.NOM) sont touchés. Ne lève jamais (la feuille est déjà rangée). → nombre de fichiers jetés.
   */
  menage_: function (dossier, auj) {
    var n = 0;
    try {
      var lu = Stockage_.lireJson(dossier, Journee_.FICHIER), cite = lu.existe && lu.doc && lu.doc.dernier ? lu.doc.dernier : null;
      var limite = Journee_.decaler_(auj, -Journee_.GARDER_JOURS), it = dossier.getFiles();
      while (it.hasNext()) {
        var f = it.next(), m = Journee_.NOM.exec(f.getName());
        if (!m) continue;
        try {
          if (f.isTrashed() || (cite && f.getId() === cite.id)) continue;
          var jeter = m[1] < limite || (m[1] === auj && !!cite && cite.auj === auj
            && Journee_.plusAncien_({ cree: new Date(f.getDateCreated()).toISOString(), id: f.getId() }, cite));
          if (jeter && DocProjet_.corbeille_(f.getId())) n++;
        } catch (e) { console.warn('Feuille de route : ' + f.getName() + ' laissé dans le dossier (' + ((e && e.message) || e) + ')'); }
      }
    } catch (e) { console.warn('Feuille de route : ménage interrompu (' + ((e && e.message) || e) + ')'); }
    return n;
  },

  /** Retire les déclencheurs du matin de l'utilisateur (cible journee seulement). → nombre retiré. */
  retirerDeclencheurs_: function () {
    var n = 0;
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === Journee_.FONCTION) { ScriptApp.deleteTrigger(t); n++; }
    });
    return n;
  },

  /**
   * Pour le déclencheur du matin (v19 minuterieSansReglage_, L1-AT-18) : si AutoPilot n'est pas installé (propriétaire ou
   * dossier racine non enregistrés), le note au journal et rend ce texte ; sinon ''. Rien n'est lu ni écrit : sans
   * propriétaire enregistré, il n'y a ni déclencheur légitime à servir ni garde possible (C10), donc rien à protéger.
   */
  sansInstallation_: function () {
    var p = PropertiesService.getScriptProperties(), m = [];
    if (!p.getProperty('AP2_PROPRIETAIRE')) m.push('propriétaire');
    if (!p.getProperty('AP2_RACINE_ID')) m.push('dossier AutoPilot');
    if (!m.length) return '';
    var texte = Journee_.FONCTION + ' : AutoPilot n\'est pas installé (' + m.join(', ') + ' non enregistré' + (m.length > 1 ? 's' : '') + ') — rien fait (aucune lecture, aucune écriture).'
      + ' Le propriétaire lance INSTALLER depuis l\'éditeur Apps Script, puis INSTALLER_JOURNEE dans AutoPilot Terrain.';
    Logger.log(texte);
    return texte;
  },

  /** Garde du déclencheur (C10) : l'utilisateur effectif doit être le propriétaire enregistré. */
  garderDeclencheur_: function () {
    var effectif = '';
    try { effectif = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { effectif = ''; }
    var proprio = String(PropertiesService.getScriptProperties().getProperty('AP2_PROPRIETAIRE') || '').toLowerCase();
    if (!proprio || !effectif || effectif !== proprio) throw new Error(Journee_.FONCTION + ' : réservé au déclencheur du matin posé par le propriétaire enregistré.');
  }
};

/* ---------- Fonctions de l'éditeur (MAJUSCULES ; v19 S2:2387-2440) ----------
   Apps Script les rend appelables par google.script.run par n'importe quel visiteur : chacune vérifie le propriétaire
   (garderProprietaire_, adresse active). JOURNEE_DU_MATIN, appelée par le déclencheur où l'adresse active peut être vide,
   exige l'utilisateur EFFECTIF = propriétaire : un visiteur qui l'appelle s'exécute en son nom (« utilisateur accédant »)
   et il est refusé ; e.triggerUid seul ne suffirait pas (il se falsifie). */

/** Prépare tout de suite la feuille du jour et remplace celle du jour (même un week-end). Rend le texte du journal. */
function PREPARER_JOURNEE() {
  garderProprietaire_('PREPARER_JOURNEE');
  return Journee_.preparer_().texte;
}

/**
 * À LANCER UNE FOIS depuis l'éditeur d'AutoPilot Terrain : pose le déclencheur du matin (chaque jour entre 6 h et 7 h,
 * heure de Paris ; rien le week-end), en remplaçant un éventuel précédent, note l'installation dans le document commun
 * (lu par Bureau et Terrain), puis prépare tout de suite la feuille du jour.
 */
function INSTALLER_JOURNEE() {
  var moi = garderProprietaire_('INSTALLER_JOURNEE');
  if (!CIBLE_.journee) throw new Error('INSTALLER_JOURNEE : la feuille de route du matin se pose dans AutoPilot Terrain (déclencheur unique pour les deux projets).');
  Stockage_.racine();   // rien n'est posé sur une installation incomplète
  Journee_.retirerDeclencheurs_();
  ScriptApp.newTrigger(Journee_.FONCTION).timeBased().everyDays(1).atHour(Journee_.HEURE).inTimezone(Journee_.FUSEAU).create();
  Journee_.ecrire_(function (d, le) { d.installation = { cible: CIBLE_.id, par: moi, le: le }; }, 'Feuille de route du matin posée dans ' + CIBLE_.nom, { email: moi });
  var texte = '✓ feuille de route posée : du lundi au vendredi, entre ' + Journee_.HEURE + ' h et ' + (Journee_.HEURE + 1) + ' h, dans le dossier « ' + Journee_.DOSSIER + ' »';
  try {
    var info = Journee_.preparer_().info;
    texte += '\n✓ feuille du jour prête : ' + info.lignes + ' ligne(s) sur ' + info.projets + ' projet(s)\n  ' + info.url;
  } catch (e) {
    texte += '\n✗ feuille du jour : ' + ((e && e.message) || e) + ' — le déclencheur est posé, il réessaiera demain matin';
  }
  Logger.log(texte);
  return texte;
}

/** Où en est la feuille de route : déclencheur, dernière feuille, erreur. */
function ETAT_JOURNEE() {
  garderProprietaire_('ETAT_JOURNEE');
  var doc = null, illisible = '';
  try { doc = Journee_.lireEtat_(); } catch (x) { illisible = (x && x.message) || String(x); }
  var decl;
  if (CIBLE_.journee) {
    var n = 0;
    try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === Journee_.FONCTION) n++; }); } catch (x) { /* compté 0 */ }
    decl = n ? 'en place' + (n > 1 ? ' (' + n + ' — relancer INSTALLER_JOURNEE)' : '') : 'ABSENT — lancer INSTALLER_JOURNEE';
  } else {
    // Bureau n'a pas la portée des déclencheurs : il lit l'installation notée dans le document commun
    decl = doc && doc.installation ? 'posé dans AutoPilot Terrain' : 'ABSENT — lancer INSTALLER_JOURNEE dans AutoPilot Terrain';
  }
  var d = doc && doc.dernier, e = doc && doc.erreur;
  var texte = 'Déclencheur du matin : ' + decl
    + '\nDernière feuille : ' + (d ? d.auj + ' à ' + d.heure + ' — ' + d.url : 'aucune')
    + (d && d.avertissement ? '\nAvertissement : ' + d.avertissement : '')
    + (e ? '\nDernière erreur : ' + e.auj + ' à ' + e.heure + ' — ' + e.message : '')
    + (illisible ? '\n' + Journee_.FICHIER + ' illisible : ' + illisible : '');
  Logger.log(texte);
  return texte;
}

/** Retire le déclencheur du matin. Les feuilles déjà faites restent dans le Drive. */
function RETIRER_JOURNEE() {
  var moi = garderProprietaire_('RETIRER_JOURNEE');
  if (!CIBLE_.journee) throw new Error('RETIRER_JOURNEE : la feuille de route du matin se retire dans AutoPilot Terrain (déclencheur unique pour les deux projets).');
  var n = Journee_.retirerDeclencheurs_();
  var doc = Journee_.lireEtat_();
  if (doc && doc.installation) Journee_.ecrire_(function (d) { if (!d.installation) return Stockage_.INCHANGE; d.installation = null; }, 'Feuille de route du matin retirée de ' + CIBLE_.nom, { email: moi });
  var texte = n + ' déclencheur(s) retiré(s)';
  Logger.log(texte);
  return texte;
}

/** Le déclencheur du matin : visiteur refusé dès qu'un propriétaire est enregistré ; rien sur une installation incomplète (le journal le dit) ; rien le samedi ni le dimanche (jour de Paris). */
function JOURNEE_DU_MATIN(e) {
  // v19 : la garde d'abord (gardeEditeur_), puis les réglages (minuterieSansReglage_). Sans propriétaire enregistré, aucune
  // garde n'est possible (C10) : seul le contrôle d'installation joue (rien, sans erreur, donc sans mail d'échec).
  if (PropertiesService.getScriptProperties().getProperty('AP2_PROPRIETAIRE')) Journee_.garderDeclencheur_();
  if (Journee_.sansInstallation_()) return null;   // v19 minuterieSansReglage_ (L1-AT-18) : ni lecture, ni écriture, ni mail d'échec
  var auj = Affaires_.jourParis_(Journee_.maintenant_()), js = new Date(auj + 'T12:00:00Z').getUTCDay();
  if (js === 0 || js === 6) { Logger.log('Feuille de route : week-end, rien à préparer'); return null; }
  return Journee_.preparer_().info;
}
