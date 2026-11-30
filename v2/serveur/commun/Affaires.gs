/**
 * Domaine « affaires » : création, lecture, modification des affaires et de leurs projets.
 *
 * Un index (Affaires/index.json) résume toutes les affaires pour lister sans ouvrir chaque dossier.
 * Il est réécrit sous le même verrou que l'affaire : il ne peut pas diverger d'elle.
 */
var Affaires_ = {
  FORMAT: 'autopilot2-affaire',
  STATUTS: ['en-cours', 'terminee', 'archivee'],
  CHAMPS: { nom: 120, client: 120, site: 120, description: 2000 },

  routes: function () {
    return {
      liste: { droit: 'lecture', fn: Affaires_.liste },
      tout: { droit: 'lecture', fn: Affaires_.tout },
      lire: { droit: 'lecture', fn: Affaires_.lire },
      creer: { droit: 'ecriture', fn: Affaires_.creer },
      modifier: { droit: 'ecriture', fn: Affaires_.modifier },
      ajouterProjet: { droit: 'ecriture', fn: Affaires_.ajouterProjet },
      journal: { droit: 'lecture', fn: Affaires_.journal }
    };
  },

  dossierAffaires_: function () { return Stockage_.dossier(Stockage_.racine(), 'Affaires', true); },

  code_: function (x) {
    var c = String(x === undefined || x === null ? '' : x).trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._-]{1,30}$/.test(c)) throw erreur_('SAISIE', 'Code d\'affaire invalide : 2 à 31 caractères, lettres, chiffres, point, tiret ou souligné (ex. 24-117).');
    return c;
  },

  texte_: function (v, nom, obligatoire) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (obligatoire && !t) throw erreur_('SAISIE', 'Le champ « ' + nom + ' » est obligatoire.');
    if (t.length > Affaires_.CHAMPS[nom]) throw erreur_('SAISIE', 'Le champ « ' + nom + ' » dépasse ' + Affaires_.CHAMPS[nom] + ' caractères.');
    return t;
  },

  resume_: function (doc) {
    return { code: doc.code, nom: doc.nom, client: doc.client, site: doc.site, statut: doc.statut, projets: doc.projets.length, rev: doc.rev, modifie: doc.modifie };
  },

  majIndex_: function (dossierAffaires, doc) {
    var lu = Stockage_.lireJson(dossierAffaires, 'index.json');
    var idx = lu.existe ? lu.doc : { format: 'autopilot2-index', affaires: {} };
    idx.affaires[doc.code] = Affaires_.resume_(doc);
    Stockage_.ecrireJson(dossierAffaires, 'index.json', idx, lu.fichier);
  },

  liste: function () {
    var lu = Stockage_.lireJson(Affaires_.dossierAffaires_(), 'index.json');
    var t = lu.existe ? lu.doc.affaires : {};
    return Object.keys(t).map(function (k) { return t[k]; }).sort(function (a, b) { return a.code < b.code ? 1 : a.code > b.code ? -1 : 0; });
  },

  PRECHARGE_MAX: 60,

  /**
   * Préchargement à la connexion : la liste complète et le document des affaires en cours les plus récentes,
   * pour que la navigation continue si le réseau tombe ensuite.
   */
  tout: function () {
    var liste = Affaires_.liste();
    var parent = Affaires_.dossierAffaires_(), docs = {}, chantiers = {};
    var enCours = liste.filter(function (a) { return a.statut === 'en-cours'; })
      .sort(function (a, b) { return String(b.modifie && b.modifie.le || '').localeCompare(String(a.modifie && a.modifie.le || '')); });
    enCours.slice(0, Affaires_.PRECHARGE_MAX).forEach(function (a) {
      var d = Stockage_.dossier(parent, a.code, false);
      var lu = d ? Stockage_.lireJson(d, 'affaire.json') : { existe: false };
      if (lu.existe) {
        docs[a.code] = lu.doc;
        lu.doc.projets.forEach(function (p) {
          var c = Stockage_.lireJson(d, Chantier_.fichier(p.id));
          // un projet sans aucune saisie n'a pas encore de fichier : on renvoie son suivi vide, pour que l'appareil le sache chargé
          chantiers[Chantier_.cle(a.code, p.id)] = c.existe ? c.doc : CHANTIER_.vide(a.code, p.id);
        });
      }
    });
    return { liste: liste, docs: docs, chantiers: chantiers, tronque: enCours.length > Affaires_.PRECHARGE_MAX, le: new Date().toISOString() };
  },

  dossierDe_: function (code) {
    var d = Stockage_.dossier(Affaires_.dossierAffaires_(), code, false);
    if (!d) throw erreur_('ABSENT', 'Affaire introuvable : ' + code);
    return d;
  },

  lire: function (x) {
    var code = Affaires_.code_(x.code);
    var lu = Stockage_.lireJson(Affaires_.dossierDe_(code), 'affaire.json');
    if (!lu.existe) throw erreur_('ABSENT', 'Affaire ' + code + ' : fichier affaire.json absent.');
    return lu.doc;
  },

  creer: function (x, u) {
    var code = Affaires_.code_(x.code), op = Stockage_.op(x.op);
    var doc = {
      format: Affaires_.FORMAT, version: 1, rev: 1, code: code,
      nom: Affaires_.texte_(x.nom, 'nom', true), client: Affaires_.texte_(x.client, 'client', false),
      site: Affaires_.texte_(x.site, 'site', false), description: Affaires_.texte_(x.description, 'description', false),
      statut: 'en-cours', projets: [],
      cree: { par: u.email, le: new Date().toISOString() }
    };
    doc.modifie = doc.cree;
    return Stockage_.sousVerrou(function () {
      var parent = Affaires_.dossierAffaires_();
      var existant = Stockage_.dossier(parent, code, false);
      if (existant) {
        if (op && Stockage_.dejaFaite(existant, op)) return Stockage_.lireJson(existant, 'affaire.json').doc;
        throw erreur_('EXISTE', 'Une affaire ' + code + ' existe déjà.');
      }
      var d = parent.createFolder(code);
      Stockage_.ecrireJson(d, 'affaire.json', doc);
      var entree = { rev: 1, par: u.email, le: doc.cree.le, quoi: 'Création de l\'affaire' };
      if (op) entree.op = op;
      Stockage_.noter(d, entree);
      Affaires_.majIndex_(parent, doc);
      return doc;
    });
  },

  /** x = { code, rev, champs: { nom?, client?, site?, description?, statut? } }. Refuse INCHANGE si rien ne change. */
  modifier: function (x, u) {
    var code = Affaires_.code_(x.code), champs = x.champs || {}, changes = [], op = Stockage_.op(x.op);
    var parent = Affaires_.dossierAffaires_();
    var doc = Stockage_.modifier(Affaires_.dossierDe_(code), 'affaire.json', x.rev, function (d) {
      Object.keys(champs).forEach(function (k) {
        var v;
        if (k === 'statut') {
          if (Affaires_.STATUTS.indexOf(champs.statut) < 0) throw erreur_('SAISIE', 'Statut invalide : ' + champs.statut);
          v = champs.statut;
        } else if (a_(Affaires_.CHAMPS, k)) {
          v = Affaires_.texte_(champs[k], k, k === 'nom');
        } else {
          throw erreur_('SAISIE', 'Champ non modifiable : ' + k);
        }
        if (d[k] !== v) { changes.push(k); d[k] = v; }
      });
      if (!changes.length) throw erreur_('INCHANGE', 'Aucune modification à enregistrer.');
    }, function () { return 'Modification : ' + changes.join(', '); }, u, op);
    Stockage_.sousVerrou(function () { Affaires_.majIndex_(parent, doc); });
    return doc;
  },

  /** x = { code, rev, nom, lot? } */
  ajouterProjet: function (x, u) {
    var code = Affaires_.code_(x.code), op = Stockage_.op(x.op);
    var nom = String(x.nom || '').trim();
    if (!nom || nom.length > 120) throw erreur_('SAISIE', 'Nom de projet obligatoire (120 caractères au plus).');
    var parent = Affaires_.dossierAffaires_();
    var doc = Stockage_.modifier(Affaires_.dossierDe_(code), 'affaire.json', x.rev, function (d) {
      if (d.projets.some(function (p) { return p.nom.toLowerCase() === nom.toLowerCase(); })) throw erreur_('EXISTE', 'Un projet « ' + nom + ' » existe déjà dans cette affaire.');
      // id dérivé de l'op quand il y en a un : un projet créé hors ligne garde le même id une fois synchronisé.
      var id = op ? 'prj-' + op.replace(/^op-/, '') : 'prj-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
      d.projets.push({ id: id, nom: nom, lot: String(x.lot || '').trim().slice(0, 40) });
    }, 'Ajout du projet ' + nom, u, op);
    Stockage_.sousVerrou(function () { Affaires_.majIndex_(parent, doc); });
    return doc;
  },

  journal: function (x) {
    var lu = Stockage_.lireJson(Affaires_.dossierDe_(Affaires_.code_(x.code)), 'journal.json');
    return lu.existe ? lu.doc.entrees.slice(-200).reverse() : [];
  }
};
