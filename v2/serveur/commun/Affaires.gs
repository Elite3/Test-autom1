/**
 * Domaine « affaires » : création, lecture, correction des affaires et de leurs projets ; archivage.
 *
 * Comme en v19, une affaire est soit EN COURS (dossier dans Affaires/), soit ARCHIVÉE (dossier déplacé dans Archives/,
 * même identifiant Drive, rien n'est copié ni réécrit). Une affaire archivée ne se modifie plus : « la rouvrir d'abord ».
 * Un index (Affaires/index.json) résume les affaires en cours pour lister sans ouvrir chaque dossier. Il est réécrit
 * sous le même verrou que l'affaire : il ne peut pas diverger d'elle. Les archivées se lisent dans la liste d'Archives/.
 *
 * Règles partagées avec le navigateur (code d'affaire, nom de projet) : AFFAIRES_ (partage/affaires.js).
 */
var Affaires_ = {
  FORMAT: 'autopilot2-affaire',
  CHAMPS: { nom: 120, client: 120, site: 120 },
  /** Une confirmation d'archivage suit un rapport de moins de 30 min (v19 ARCHIVAGE_RAPPORT_MS). */
  ARCHIVAGE_MS: 30 * 60 * 1000,
  CACHE_ARCHIVAGE: 'ap2:archivage:',

  routes: function () {
    return {
      liste: { droit: 'lecture', fn: Affaires_.liste },
      tout: { droit: 'lecture', fn: Affaires_.tout },
      archives: { droit: 'lecture', fn: Affaires_.archives },
      lire: { droit: 'lecture', fn: Affaires_.lire },
      creer: { droit: 'ecriture', fn: Affaires_.creer },
      modifier: { droit: 'ecriture', fn: Affaires_.modifier },
      ajouterProjet: { droit: 'ecriture', fn: Affaires_.ajouterProjet },
      archiverProjet: { droit: 'ecriture', fn: Affaires_.archiverProjet },
      journal: { droit: 'lecture', fn: Affaires_.journal },
      // propriétaire seul en v19 : ici le rôle admin (le propriétaire enregistré est toujours admin)
      archivageRapport: { droit: 'admin', fn: Affaires_.archivageRapport },
      archiverConfirmer: { droit: 'admin', fn: Affaires_.archiverConfirmer }
    };
  },

  dossierAffaires_: function () { return Stockage_.dossier(Stockage_.racine(), 'Affaires', true); },
  dossierArchives_: function () { return Stockage_.dossier(Stockage_.racine(), 'Archives', true); },

  /** Code normalisé comme en v19 (AFFAIRES_.code) ; codes réservés refusés. */
  code_: function (x) {
    var c = AFFAIRES_.code(x), r = AFFAIRES_.refusCode(c);
    if (r) throw erreur_('SAISIE', 'Code d\'affaire refusé : ' + r + '.');
    return c;
  },

  texte_: function (v, nom) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (t.length > Affaires_.CHAMPS[nom]) throw erreur_('SAISIE', 'Le champ « ' + nom + ' » dépasse ' + Affaires_.CHAMPS[nom] + ' caractères.');
    return t;
  },

  resume_: function (doc) {
    return { code: doc.code, nom: doc.nom, client: doc.client, site: doc.site, statut: 'en-cours', projets: AFFAIRES_.projetsActifs(doc).length,
      rev: doc.rev, modifie: doc.modifie, corrigee: doc.corrigee || null };
  },

  majIndex_: function (dossierAffaires, doc, retirer) {
    var lu = Stockage_.lireJson(dossierAffaires, 'index.json');
    var idx = lu.existe ? lu.doc : { format: 'autopilot2-index', affaires: {} };
    if (retirer) delete idx.affaires[doc.code]; else idx.affaires[doc.code] = Affaires_.resume_(doc);
    Stockage_.ecrireJson(dossierAffaires, 'index.json', idx, lu.fichier);
  },

  /** Affaires en cours, par code croissant (v19 : _codes.sort()). */
  liste: function () {
    var lu = Stockage_.lireJson(Affaires_.dossierAffaires_(), 'index.json');
    var t = lu.existe ? lu.doc.affaires : {};
    return Object.keys(t).sort().map(function (k) { return t[k]; });
  },

  /** Codes des affaires archivées (dossiers vivants d'Archives/), par ordre croissant. */
  archives: function () {
    var it = Affaires_.dossierArchives_().getFolders(), vus = {};
    while (it.hasNext()) { var d = it.next(); if (!d.isTrashed()) vus[d.getName()] = true; }
    return Object.keys(vus).sort();
  },

  PRECHARGE_MAX: 60,

  /**
   * Préchargement à la connexion : la liste complète et, pour les affaires en cours les plus récentes (PRECHARGE_MAX),
   * le document de l'affaire, le Suivi chantier, les Interventions et les Essais de chaque projet en cours, pour que la
   * navigation et la saisie continuent si le réseau tombe ensuite (Essais : Cockpit, Ma journée et saisie hors ligne au
   * FAT). Les fichiers d'une affaire sont listés en un seul appel à Drive (au lieu d'une recherche par nom et par
   * document) ; seuls ceux qui existent sont lus.
   */
  tout: function () {
    var liste = Affaires_.liste();
    var parent = Affaires_.dossierAffaires_(), docs = {}, chantiers = {}, interventions = {}, essais = {};
    var recentes = liste.slice().sort(function (a, b) { return String(b.modifie && b.modifie.le || '').localeCompare(String(a.modifie && a.modifie.le || '')); });
    recentes.slice(0, Affaires_.PRECHARGE_MAX).forEach(function (a) {
      var r = Affaires_.lireAffaire_(parent, a.code);
      if (!r) return;
      docs[a.code] = r.doc;
      r.projets.forEach(function (x) {
        chantiers[Chantier_.cle(a.code, x.projet.id)] = x.chantier;
        interventions[Interventions_.cle(a.code, x.projet.id)] = x.interventions;
        essais[Essais_.cle(a.code, x.projet.id)] = x.essais;
      });
    });
    return { liste: liste, docs: docs, chantiers: chantiers, interventions: interventions, essais: essais, tronque: recentes.length > Affaires_.PRECHARGE_MAX, le: new Date().toISOString() };
  },

  /**
   * Une affaire en cours et les documents de ses projets actifs (Suivi chantier, Interventions, Essais), lus en UN listage Drive
   * du dossier ; seuls les fichiers qui existent sont lus. Un projet sans aucune saisie n'a pas encore de fichier : il
   * reçoit un document vide (l'appareil le sait chargé ; la feuille de route ne le dit pas illisible).
   * Commun au préchargement (tout) et à la feuille de route du matin (Journee_.donnees_).
   * @param garde facultatif, function (lireDoc, module, projet) → document ou null : enveloppe la lecture de chaque
   *        document (budget de temps, erreur notée au lieu de remonter) ; sans garde, une erreur remonte (tout).
   * @return null si le dossier ou affaire.json manque ; sinon { doc, projets: [{ projet, chantier, interventions, essais }] }.
   */
  lireAffaire_: function (parent, code, garde) {
    var d = Stockage_.dossier(parent, code, false);
    var fichiers = d ? Stockage_.vivantsParNom(d) : {};
    var lire = function (nom) { return Stockage_.lireJsonFichier(Object.prototype.hasOwnProperty.call(fichiers, nom) ? fichiers[nom] : null, nom); };
    var lu = lire('affaire.json');
    if (!lu.existe) return null;
    var g = garde || function (f) { return f(); };
    return { doc: lu.doc, projets: AFFAIRES_.projetsActifs(lu.doc).map(function (p) {
      var c = g(function () { var x = lire(Chantier_.fichier(p.id)); return x.existe ? x.doc : CHANTIER_.vide(code, p.id); }, 'chantier', p);
      var i = g(function () { var x = lire(Interventions_.fichier(p.id)); return x.existe ? x.doc : INTERVENTIONS_.vide(code, p.id); }, 'interventions', p);
      var e = g(function () { var x = lire(Essais_.fichier(p.id)); return x.existe ? x.doc : ESSAIS_.vide(code, p.id); }, 'essais', p);
      return { projet: p, chantier: c, interventions: i, essais: e };
    }) };
  },

  /** Dossier d'une affaire en cours ; une affaire archivée est refusée comme en v19 (« la rouvrir d'abord »). */
  dossierDe_: function (code) {
    var d = Stockage_.dossier(Affaires_.dossierAffaires_(), code, false);
    if (d) return d;
    if (Stockage_.dossier(Affaires_.dossierArchives_(), code, false)) throw erreur_('ARCHIVEE', 'Affaire ' + code + ' archivée : la rouvrir d’abord.');
    throw erreur_('ABSENT', 'Affaire introuvable : ' + code);
  },

  /** Adresse du dossier Drive, pour le propriétaire (admin) seulement (v19 : « 📂 Ouvrir dans Drive » réservé au propriétaire). */
  avecUrl_: function (doc, dossier, u) {
    if (u && u.role === 'admin' && dossier && dossier.getUrl) { try { doc.url = dossier.getUrl(); } catch (e) { /* lien facultatif */ } }
    return doc;
  },

  lire: function (x, u) {
    var code = Affaires_.code_(x.code), d = Affaires_.dossierDe_(code);
    var lu = Stockage_.lireJson(d, 'affaire.json');
    if (!lu.existe) throw erreur_('ABSENT', 'Affaire ' + code + ' : fichier affaire.json absent.');
    return Affaires_.avecUrl_(lu.doc, d, u);
  },

  /**
   * Comme en v19 : le code est normalisé ; le nom est facultatif ; une affaire qui existe déjà est rendue telle quelle
   * (existait: true), rien n'est écrit. Une affaire archivée est refusée.
   */
  creer: function (x, u) {
    var code = Affaires_.code_(x.code), op = Stockage_.op(x.op);
    var doc = {
      format: Affaires_.FORMAT, version: 1, rev: 1, code: code,
      nom: Affaires_.texte_(x.nom, 'nom'), client: Affaires_.texte_(x.client, 'client'), site: Affaires_.texte_(x.site, 'site'),
      statut: 'en-cours', projets: [],
      cree: { par: u.email, le: new Date().toISOString() }
    };
    doc.modifie = doc.cree;
    return Stockage_.sousVerrou(function () {
      var parent = Affaires_.dossierAffaires_();
      var existant = Stockage_.dossier(parent, code, false);
      if (existant) {
        var actuel = Stockage_.lireJson(existant, 'affaire.json').doc;
        if (!(op && Stockage_.dejaFaite(existant, op))) actuel.existait = true;
        return Affaires_.avecUrl_(actuel, existant, u);
      }
      if (Stockage_.dossier(Affaires_.dossierArchives_(), code, false)) throw erreur_('ARCHIVEE', 'Affaire ' + code + ' archivée : la rouvrir d’abord.');
      var d = parent.createFolder(code);
      Stockage_.ecrireJson(d, 'affaire.json', doc);
      var entree = { rev: 1, par: u.email, le: doc.cree.le, quoi: 'Création de l\'affaire' };
      if (op) entree.op = op;
      Stockage_.noter(d, entree);
      Affaires_.majIndex_(parent, doc);
      return Affaires_.avecUrl_(doc, d, u);
    });
  },

  /**
   * « ✎ Corriger » (v19) : x = { code, rev, champs: { nom?, client?, site? } }. Le code ne se corrige jamais.
   * La correction est tracée (corrigee = { par, le }). Refuse INCHANGE si rien ne change.
   */
  modifier: function (x, u) {
    var code = Affaires_.code_(x.code), champs = x.champs || {}, changes = [], op = Stockage_.op(x.op);
    var parent = Affaires_.dossierAffaires_(), dossier = Affaires_.dossierDe_(code);
    var doc = Stockage_.modifier(dossier, 'affaire.json', x.rev, function (d, le) {
      Object.keys(champs).forEach(function (k) {
        if (!a_(Affaires_.CHAMPS, k)) throw erreur_('SAISIE', 'Champ non modifiable : ' + k);
        var v = Affaires_.texte_(champs[k], k);
        if (d[k] !== v) { changes.push(k); d[k] = v; }
      });
      if (!changes.length) throw erreur_('INCHANGE', 'Aucune modification à enregistrer.');
      d.corrigee = { par: u.email, le: le };
    }, function () { return 'Correction : ' + changes.join(', '); }, u, op);
    Stockage_.sousVerrou(function () { Affaires_.majIndex_(parent, doc); });
    return Affaires_.avecUrl_(doc, dossier, u);
  },

  /** x = { code, rev, nom } : nom selon la règle v19 (capitales, 80 caractères, interdits, doublon à la casse/accents/espaces près). */
  ajouterProjet: function (x, u) {
    var code = Affaires_.code_(x.code), op = Stockage_.op(x.op), nom = '';
    var parent = Affaires_.dossierAffaires_(), dossier = Affaires_.dossierDe_(code);
    var doc = Stockage_.modifier(dossier, 'affaire.json', x.rev, function (d) {
      try { nom = AFFAIRES_.verifierNomProjet(d, x.nom); }
      catch (e) { if (e.saisie) throw erreur_(e.doublon ? 'EXISTE' : 'SAISIE', e.message); throw e; }
      // id dérivé de l'op quand il y en a un : un projet créé hors ligne garde le même id une fois synchronisé.
      var id = op ? 'prj-' + op.replace(/^op-/, '') : 'prj-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
      d.projets.push({ id: id, nom: nom });
    }, function () { return 'Ajout du projet ' + nom; }, u, op);
    Stockage_.sousVerrou(function () { Affaires_.majIndex_(parent, doc); });
    return Affaires_.avecUrl_(doc, dossier, u);
  },

  /**
   * « 🗑 » (v19 AT-F12) : x = { code, rev, projet }. Le projet sort des listes (statut 'archive') ; son Suivi chantier
   * reste dans le dossier de l'affaire (rien n'est supprimé). L'appareil refuse d'abord s'il a des saisies non parties.
   */
  archiverProjet: function (x, u) {
    var code = Affaires_.code_(x.code), op = Stockage_.op(x.op), nom = '';
    var parent = Affaires_.dossierAffaires_(), dossier = Affaires_.dossierDe_(code);
    var doc = Stockage_.modifier(dossier, 'affaire.json', x.rev, function (d, le) {
      var p = d.projets.filter(function (q) { return q.id === x.projet; })[0];
      if (!p) throw erreur_('ABSENT', 'Projet introuvable dans l\'affaire ' + code + '.');
      if (p.statut === 'archive') throw erreur_('INCHANGE', 'Le projet « ' + p.nom + ' » est déjà archivé.');
      nom = p.nom;
      p.statut = 'archive';
      p.archive = { par: u.email, le: le };
    }, function () { return 'Archivage du projet ' + nom; }, u, op);
    Stockage_.sousVerrou(function () { Affaires_.majIndex_(parent, doc); });
    return Affaires_.avecUrl_(doc, dossier, u);
  },

  /** Jour de Paris 'AAAA-MM-JJ' d'une date. */
  jourParis_: function (d) {
    d = d instanceof Date ? d : new Date(d);
    if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') return Utilities.formatDate(d, 'Europe/Paris', 'yyyy-MM-dd');
    return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  },

  /**
   * Journal de l'affaire depuis un jour (v19 SOC-F27) : x = { code, depuis: 'AAAA-MM-JJ' } ; hier par défaut, jamais dans le
   * futur. Plus récent en haut.
   */
  journal: function (x) {
    var aujourdhui = Affaires_.jourParis_(new Date());
    var depuis = x && x.depuis ? String(x.depuis) : '';
    if (!depuis) { var h = new Date(aujourdhui + 'T12:00:00Z'); h.setUTCDate(h.getUTCDate() - 1); depuis = h.toISOString().slice(0, 10); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(depuis) || isNaN(new Date(depuis + 'T12:00:00Z'))) throw erreur_('SAISIE', 'Date « depuis » invalide (attendu AAAA-MM-JJ).');
    if (depuis > aujourdhui) throw erreur_('SAISIE', 'La date « depuis » ne peut pas être dans le futur.');
    var lu = Stockage_.lireJson(Affaires_.dossierDe_(Affaires_.code_(x.code)), 'journal.json');
    var entrees = lu.existe ? lu.doc.entrees : [];
    return entrees.filter(function (e) { return Affaires_.jourParis_(e.le) >= depuis; }).reverse();
  },

  /* ---------- Archiver / désarchiver une affaire (v19 L1-AT-62 : rapport, puis confirmation) ---------- */

  /** { c, sens } ou refus. */
  entreeArchivage_: function (x) {
    var c = Affaires_.code_(x && x.code);
    var sens = x && x.sens === 'desarchiver' ? 'desarchiver' : (x && x.sens === 'archiver' ? 'archiver' : '');
    if (!sens) throw erreur_('SAISIE', 'Geste inconnu : archiver ou désarchiver.');
    return { c: c, sens: sens };
  },

  /** Dossiers vivants du code dans Affaires/ et Archives/. */
  zones_: function (c) {
    var vivants = function (parent) { var t = [], it = parent.getFoldersByName(c); while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) t.push(f); } return t; };
    return { viv: vivants(Affaires_.dossierAffaires_()), arc: vivants(Affaires_.dossierArchives_()) };
  },

  /** Refus motivé selon les dossiers du code (v19 archivageRefus_), ou ''. */
  refusArchivage_: function (sens, z, c) {
    if (sens === 'archiver') {
      if (z.viv.length > 1) return 'L’affaire ' + c + ' est en double dans Affaires (' + z.viv.length + ' dossiers) : ranger d’abord les doublons. Rien n’est archivé.';
      if (z.arc.length) return 'L’affaire ' + c + ' est déjà présente dans Archives' + (z.viv.length ? ' (et aussi en cours)' : '') + ' : rien n’est archivé. Le propriétaire range à la main.';
      if (!z.viv.length) return 'L’affaire ' + c + ' n’est pas en cours (introuvable dans Affaires) : rien n’est archivé.';
    } else {
      if (z.viv.length) return 'Un dossier vivant de l’affaire ' + c + ' existe dans Affaires : rien n’est désarchivé (deux affaires du même code). Le propriétaire range à la main.';
      if (z.arc.length > 1) return 'L’affaire ' + c + ' est en double dans Archives (' + z.arc.length + ' dossiers) : ranger d’abord les doublons. Rien n’est désarchivé.';
      if (!z.arc.length) return 'L’affaire ' + c + ' n’est pas dans Archives : rien n’est désarchivé.';
    }
    return '';
  },

  /** Projets de l'affaire avec leurs actions ouvertes et leurs forçages actifs (lecture seule). */
  projetsDe_: function (dossier, doc) {
    return (doc.projets || []).map(function (p) {
      var r = { nom: p.nom, statut: p.statut === 'archive' ? 'archive' : 'actif', ouvertes: 0, forcages: [] };
      var c = Stockage_.lireJson(dossier, Chantier_.fichier(p.id));
      if (c.existe) {
        r.ouvertes = c.doc.actions.filter(function (a) { return !a.archive && a.type !== 'info' && a.statut !== 'termine'; }).length;
        r.forcages = c.doc.forcages.filter(function (f) { return !f.leve; }).map(function (f) { return { adresse: f.adresse, motif: f.motif }; });
      }
      return r;
    });
  },

  /**
   * RAPPORT avant d'archiver (affaire en cours) ou de désarchiver (affaire archivée) : LECTURE SEULE. L'heure du rapport est
   * gardée par le serveur (cache, 30 min) : la confirmation l'exige à l'identique.
   * → { code, sens, le, nom, projets: [{ nom, statut, ouvertes, forcages }] }
   */
  archivageRapport: function (x) {
    var e = Affaires_.entreeArchivage_(x), z = Affaires_.zones_(e.c), refus = Affaires_.refusArchivage_(e.sens, z, e.c);
    if (refus) throw erreur_('REFUS', refus);
    var dossier = e.sens === 'archiver' ? z.viv[0] : z.arc[0];
    var lu = Stockage_.lireJson(dossier, 'affaire.json'), doc = lu.existe ? lu.doc : { projets: [] };
    var le = new Date().toISOString();
    CacheService.getScriptCache().put(Affaires_.CACHE_ARCHIVAGE + e.sens + ':' + e.c, le, Affaires_.ARCHIVAGE_MS / 1000);
    return { code: e.c, sens: e.sens, le: le, nom: String(doc.nom || ''), projets: Affaires_.projetsDe_(dossier, doc) };
  },

  /**
   * CONFIRMATION après le rapport (x.le = son heure) : sous le verrou, relecture des refus, déplacement du dossier
   * (moveTo, jamais de copie : les identifiants ne changent pas), index et journal mis à jour.
   * → { code, sens, signalements: [texte], projetsOuverts: [nom] }
   */
  archiverConfirmer: function (x, u) {
    var e = Affaires_.entreeArchivage_(x), c = e.c, le = x && typeof x.le === 'string' ? x.le : '', t = Date.parse(le), maintenant = Date.now();
    var garde = CacheService.getScriptCache().get(Affaires_.CACHE_ARCHIVAGE + e.sens + ':' + c);
    if (!le || garde !== le || isNaN(t) || t > maintenant || maintenant - t > Affaires_.ARCHIVAGE_MS) {
      throw erreur_('REFUS', 'Refais le rapport (plus de 30 min, ou rapport absent) : ' + (e.sens === 'archiver' ? '🗄 Archiver…' : '📤 Désarchiver…') + ', puis confirme. Rien n’a bougé.');
    }
    return Stockage_.sousVerrou(function () {
      var z = Affaires_.zones_(c), refus = Affaires_.refusArchivage_(e.sens, z, c), sig = [];
      if (refus) throw erreur_('REFUS', refus);
      var aff = Affaires_.dossierAffaires_(), arc = Affaires_.dossierArchives_();
      var dossier = e.sens === 'archiver' ? z.viv[0] : z.arc[0];
      dossier.moveTo(e.sens === 'archiver' ? arc : aff);
      var lu = Stockage_.lireJson(dossier, 'affaire.json'), doc = lu.existe ? lu.doc : { code: c, projets: [] };
      // Après le déplacement, plus aucune exception ne remonte : chaque suite qui échoue devient un signalement.
      try { Affaires_.majIndex_(aff, doc, e.sens === 'archiver'); } catch (err) { sig.push('Déplacement fait, mais l’index des affaires n’a pas été mis à jour (' + err.message + ').'); }
      try { Stockage_.noter(dossier, { rev: doc.rev, par: u.email, le: new Date().toISOString(), quoi: e.sens === 'archiver' ? 'Archivage de l’affaire' : 'Désarchivage de l’affaire' }); }
      catch (err2) { sig.push('Déplacement fait, mais le journal de l’affaire n’a pas été complété (' + err2.message + ').'); }
      var ouverts = e.sens === 'archiver' ? AFFAIRES_.projetsActifs(doc).map(function (p) { return p.nom; }) : [];
      return { code: c, sens: e.sens, signalements: sig, projetsOuverts: ouverts };
    });
  }
};
