/**
 * Stockage : documents JSON sur Drive, avec révision, verrou et journal.
 *
 * Arborescence (racine = propriété du script AP2_RACINE_ID, créée par Admin_.installer) :
 *   <racine>/Affaires/<code>/affaire.json   document de l'affaire (seule source de vérité)
 *   <racine>/Affaires/<code>/journal.json   qui a fait quoi, quand (1000 dernières entrées)
 *   <racine>/Archives/                      affaires archivées
 *   <racine>/_app/                          versions de l'interface (Pages.gs)
 *
 * Règle d'écriture : on écrit toujours sous le verrou du script, en relisant le document et en
 * vérifiant que sa révision est celle que l'utilisateur avait sous les yeux. Sinon : refus CONFLIT,
 * jamais d'écrasement silencieux.
 *
 * Limite connue : LockService.getScriptLock() est propre à UN projet Apps Script. Les projets Bureau et Terrain
 * écrivent dans le même dossier Drive sans s'exclure mutuellement. Mesure provisoire : la révision est relue
 * juste avant l'écriture (CONFLIT si l'autre projet a écrit entre-temps) et les envois Drive longs (photos, PDF)
 * sont faits hors verrou. La fenêtre restante (entre cette relecture et setContent) est réduite, pas supprimée.
 */
var Stockage_ = {
  JOURNAL_MAX: 1000,

  racine: function () {
    var id = PropertiesService.getScriptProperties().getProperty('AP2_RACINE_ID');
    if (!id) throw erreur_('INSTALLATION', 'AutoPilot n\'est pas installé : lancez INSTALLER depuis l\'éditeur Apps Script.');
    var d;
    try { d = DriveApp.getFolderById(id); } catch (e) { throw erreur_('INSTALLATION', 'Dossier AutoPilot introuvable (AP2_RACINE_ID). Relancez INSTALLER.'); }
    if (d.isTrashed()) throw erreur_('INSTALLATION', 'Le dossier AutoPilot est dans la corbeille.');
    return d;
  },

  /** Sous-dossier vivant nommé `nom` ; créé si `creer`, sinon null s'il manque. */
  dossier: function (parent, nom, creer) {
    var it = parent.getFoldersByName(nom);
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) return f; }
    return creer ? parent.createFolder(nom) : null;
  },

  fichier_: function (dossier, nom) {
    var it = dossier.getFilesByName(nom);
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) return f; }
    return null;
  },

  /** Fichiers vivants d'un dossier, par nom (le premier de chaque nom) : la liste est lue en un seul appel à Drive. */
  vivantsParNom: function (dossier) {
    var t = {}, it = dossier.getFiles();
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && !Object.prototype.hasOwnProperty.call(t, f.getName())) t[f.getName()] = f; }
    return t;
  },

  /** { existe, doc, fichier } */
  lireJson: function (dossier, nom) { return Stockage_.lireJsonFichier(Stockage_.fichier_(dossier, nom), nom); },

  /** Comme lireJson, pour un fichier déjà trouvé (ou null). */
  lireJsonFichier: function (f, nom) {
    if (!f) return { existe: false, doc: null, fichier: null };
    var texte = f.getBlob().getDataAsString('UTF-8');
    try { return { existe: true, doc: JSON.parse(texte), fichier: f }; }
    catch (e) { throw erreur_('DONNEES', nom + ' est illisible (JSON invalide). Restaurez une version précédente depuis Drive (Gérer les versions).'); }
  },

  ecrireJson: function (dossier, nom, doc, fichier) {
    var texte = JSON.stringify(doc, null, 1);
    var f = fichier || Stockage_.fichier_(dossier, nom);
    if (f) f.setContent(texte); else dossier.createFile(nom, texte, 'application/json');
  },

  /** Rendu par un mutateur de `modifier` : l'op ne change rien, il n'y a rien à écrire. */
  INCHANGE: { inchange: true },

  sousVerrou: function (fn) {
    var v = LockService.getScriptLock();
    if (!v.tryLock(20000)) throw erreur_('OCCUPE', 'Le serveur est occupé par une autre écriture : réessayez dans quelques secondes.');
    try { return fn(); } finally { v.releaseLock(); }
  },

  /**
   * Modifie un document sous verrou.
   * @param mutateur function(doc, le) : modifie doc en place (ou lève une erreur_ pour refuser). `le` est l'heure de
   *        l'écriture, prise sous le verrou : c'est aussi doc.modifie.le. Les dates des éléments écrits doivent l'utiliser,
   *        pour qu'aucun élément ne soit daté d'avant une écriture précédente (marquage « nouveau » des CR).
   * @param quoi texte du journal, ou function() appelée après le mutateur (pour décrire ce qui a changé).
   * @param op identifiant unique de la modification, fourni par le navigateur (facultatif). Si une modification
   *        portant ce même identifiant est déjà au journal, elle a déjà été appliquée (réponse perdue lors d'une
   *        coupure réseau, puis renvoi par la file d'attente) : on renvoie le document sans rien réappliquer.
   * @param modele document de départ si le fichier n'existe pas encore (création à la première écriture, rev 0).
   * @param fusion facultatif, function(doc) → vrai si la modification peut s'appliquer sur la version actuelle même si sa
   *        révision a bougé (fusion par champ des Interventions : elle ne touche rien de ce qui a changé depuis). Le
   *        contrôle de révision est alors délégué ; la relecture juste avant l'écriture reste (autre projet Apps Script).
   * @return le document enregistré (rev incrémentée). Si le mutateur rend Stockage_.INCHANGE (op valide sans effet sur
   *         le document), rien n'est écrit, ni document ni journal : le document est rendu tel quel (même rev).
   */
  modifier: function (dossier, nom, revAttendue, mutateur, quoi, utilisateur, op, modele, fusion) {
    return Stockage_.sousVerrou(function () {
      var lu = Stockage_.lireJson(dossier, nom);
      if (!lu.existe && !modele) throw erreur_('ABSENT', 'Document introuvable : ' + nom);
      var doc = lu.existe ? lu.doc : modele;
      if (op && Stockage_.dejaFaite(dossier, op)) return doc;
      if (doc.rev !== revAttendue && !(fusion && fusion(doc))) throw Stockage_.conflit(doc);
      var revLue = doc.rev, le = new Date().toISOString();
      if (mutateur(doc, le) === Stockage_.INCHANGE) return doc;
      // Relecture juste avant l'écriture : l'autre projet Apps Script (Bureau / Terrain) ne partage pas ce verrou.
      var avant = Stockage_.lireJson(dossier, nom);
      if (avant.existe !== lu.existe || (avant.existe && avant.doc.rev !== revLue)) throw Stockage_.conflit(avant.existe ? avant.doc : {});
      doc.rev = revLue + 1;
      doc.modifie = { par: utilisateur.email, le: le };
      Stockage_.ecrireJson(dossier, nom, doc, avant.fichier || lu.fichier);
      var entree = { rev: doc.rev, par: utilisateur.email, le: doc.modifie.le, quoi: typeof quoi === 'function' ? quoi() : quoi };
      if (op) entree.op = op;
      Stockage_.noter(dossier, entree);
      return doc;
    });
  },

  /** Refus CONFLIT : le document `doc` (tel qu'il est sur Drive) a une autre révision que celle vue par l'utilisateur. */
  conflit: function (doc) {
    var m = (doc && doc.modifie) || {};
    return erreur_('CONFLIT', 'Modifié entre-temps' + (m.par ? ' par ' + m.par : '') + (m.le ? ' (' + m.le + ')' : '') + '. Rechargez avant de recommencer : vos changements n\'ont pas été enregistrés.');
  },

  /** Identifiant de modification valide (généré par le navigateur), ou '' s'il est absent. */
  op: function (x) {
    if (x === undefined || x === null || x === '') return '';
    if (typeof x !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(x)) throw erreur_('REQUETE', 'Identifiant de modification invalide.');
    return x;
  },

  /** Vrai si une modification portant cet identifiant figure déjà au journal du dossier. */
  dejaFaite: function (dossier, op) {
    var j = Stockage_.lireJson(dossier, 'journal.json');
    return j.existe && j.doc.entrees.some(function (e) { return e.op === op; });
  },

  /** Ajoute une entrée au journal du dossier (à appeler sous verrou). */
  noter: function (dossier, entree) {
    var lu = Stockage_.lireJson(dossier, 'journal.json');
    var j = lu.existe ? lu.doc : { format: 'autopilot2-journal', entrees: [] };
    j.entrees.push(entree);
    if (j.entrees.length > Stockage_.JOURNAL_MAX) j.entrees = j.entrees.slice(-Stockage_.JOURNAL_MAX);
    Stockage_.ecrireJson(dossier, 'journal.json', j, lu.fichier);
  }
};
