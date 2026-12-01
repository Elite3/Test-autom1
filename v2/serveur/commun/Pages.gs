/**
 * Pages : l'interface est servie depuis Drive, pas depuis le projet Apps Script.
 *
 * <racine>/_app/<cible>/courante.json   { "version": "2.0.0" }      ← la version active
 * <racine>/_app/<cible>/v2.0.0/          fichiers de la version + manifest.json
 *
 * Mettre à jour = déposer un dossier v2.x.y/ puis activer la version (écran Admin ou courante.json).
 * Revenir en arrière = réactiver l'ancienne version. Les fichiers sont à plat (le chemin « ui/x.css »
 * devient « ui__x.css ») pour qu'un simple glisser-déposer suffise.
 * Chaque fichier servi est contrôlé contre son empreinte SHA-256 du manifeste : un fichier retouché
 * à la main ou tronqué est refusé, jamais servi en silence.
 */
var Pages_ = {
  CACHE_MAX: 90 * 1024,

  routes: function () {
    return {
      fichier: { droit: 'lecture', fn: function (x) { return Pages_.fichier(String(x.nom || '')); } }
    };
  },

  dossierCible_: function () {
    var app = Stockage_.dossier(Stockage_.racine(), '_app', true);
    return Stockage_.dossier(app, CIBLE_.id, true);
  },

  /** { version, dossier, manifeste } de la version active (mémorisé pour la durée de l'exécution). */
  active: function () {
    if (Pages_.active_) return Pages_.active_;
    var base = Pages_.dossierCible_();
    var c = Stockage_.lireJson(base, 'courante.json');
    if (!c.existe || !c.doc.version) throw erreur_('INSTALLATION', 'Aucune version de l\'interface n\'est active : déposez le dossier v2.x.y dans _app/' + CIBLE_.id + ' puis lancez ACTIVER_DERNIERE_VERSION.');
    var dossier = Stockage_.dossier(base, 'v' + c.doc.version, false);
    if (!dossier) throw erreur_('INSTALLATION', 'Dossier _app/' + CIBLE_.id + '/v' + c.doc.version + ' introuvable.');
    var m = Stockage_.lireJson(dossier, 'manifest.json');
    if (!m.existe) throw erreur_('INSTALLATION', 'manifest.json absent de la version ' + c.doc.version + '.');
    Pages_.verifierManifeste_(m.doc, c.doc.version);
    Pages_.active_ = { version: c.doc.version, dossier: dossier, manifeste: m.doc };
    return Pages_.active_;
  },

  verifierManifeste_: function (m, version) {
    if (m.format !== 'autopilot2-manifeste') throw erreur_('INSTALLATION', 'manifest.json : format inconnu.');
    if (m.version !== version) throw erreur_('INSTALLATION', 'manifest.json annonce la version ' + m.version + ' au lieu de ' + version + '.');
    if (m.cible !== CIBLE_.id) throw erreur_('INSTALLATION', 'Cette version est construite pour « ' + m.cible + ' », pas pour « ' + CIBLE_.id + ' ».');
    if (Pages_.comparer_(m.serveurMin, SERVEUR_VERSION_) > 0) throw erreur_('INSTALLATION', 'Cette interface demande le serveur ' + m.serveurMin + ' ou plus (installé : ' + SERVEUR_VERSION_ + '). Mettez d\'abord le serveur à jour.');
  },

  comparer_: function (a, b) {
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1; }
    return 0;
  },

  sha256_: function (texte) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texte, Utilities.Charset.UTF_8)
      .map(function (o) { return ('0' + (o & 0xff).toString(16)).slice(-2); }).join('');
  },

  /** Contenu d'un fichier de la version active, contrôlé. */
  fichier: function (nom) {
    var act = Pages_.active();
    if (!a_(act.manifeste.fichiers, nom)) throw erreur_('ABSENT', 'Fichier inconnu de la version ' + act.version + ' : ' + nom);
    var cle = 'ap2:' + CIBLE_.id + ':' + act.version + ':' + nom;
    var cache = CacheService.getScriptCache();
    var t = cache.get(cle);
    if (t !== null) return t;
    var lu = Stockage_.fichier_(act.dossier, nom);
    if (!lu) throw erreur_('INSTALLATION', 'Fichier manquant dans _app/' + CIBLE_.id + '/v' + act.version + ' : ' + nom + '. Redéposez la version complète.');
    t = lu.getBlob().getDataAsString('UTF-8');
    if (Pages_.sha256_(t) !== act.manifeste.fichiers[nom]) throw erreur_('INSTALLATION', 'Fichier modifié ou incomplet : ' + nom + ' (empreinte différente du manifeste). Redéposez la version complète.');
    if (t.length <= Pages_.CACHE_MAX) { try { cache.put(cle, t, 21600); } catch (e) { /* cache plein : on relira Drive, sans gêner l'utilisateur */ } }
    return t;
  },

  /** La coquille complète : HTML + CSS et JS du noyau inlinés + données d'amorçage. */
  coquille: function (amorce) {
    var m = Pages_.active().manifeste;
    var css = m.noyau.css.map(Pages_.fichier).join('\n');
    var js = m.noyau.js.map(Pages_.fichier).join('\n;\n');
    var donnees = JSON.stringify(Object.assign({ version: m.version, cible: CIBLE_.id, nomCible: CIBLE_.nom, domaines: m.domaines }, amorce))
      .replace(/</g, '\\u003c');
    return Pages_.fichier(m.coquille)
      .replace('/*@NOYAU_CSS@*/', function () { return css; })
      .replace('/*@AMORCE@*/', function () { return 'window.AP2_AMORCE=' + donnees + ';'; })
      .replace('/*@NOYAU_JS@*/', function () { return js; });
  }
};
