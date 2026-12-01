/* Règles des Interventions (fiches d'intervention d'un projet) : UN SEUL code, exécuté à l'identique par le serveur
   (copié en .gs à la construction) et par le navigateur (saisie hors ligne, listes, documents). Aucune dépendance.
   Reprises de la v19 (AT_Interventions) : modèle de fiche, n° INT-AAAA-NNN (compteur qui ne redescend jamais), n° en
   double signalés sans jamais renuméroter d'office, filtres, chiffres, temps passé, ce qui manque à la fiche client.
   Les dates sont des textes 'AAAA-MM-JJ' ; « aujourd'hui » est toujours passé par l'appelant (jour de l'appareil).
   Les identifiants créés dérivent de l'identifiant de la modification (op) : une fiche créée hors ligne garde son id. */
var INTERVENTIONS_ = (function () {
  /** Statuts, dans l'ordre de la liste de la fiche (v19 : Terminée / En cours / À suivre). */
  var STATUTS = ['terminee', 'en-cours', 'a-suivre'];
  var LIBELLES = { terminee: 'Terminée', 'en-cours': 'En cours', 'a-suivre': 'À suivre' };
  var ORDRE_ETATS_FINAUX = ['', 'service', 'provisoire', 'degrade', 'arret'];
  var ETATS_FINAUX = {
    '': '— à préciser —',
    service: 'Installation remise en service',
    provisoire: 'En service avec une solution provisoire',
    degrade: 'En service, fonctionnement dégradé',
    arret: 'Installation à l’arrêt — intervention à poursuivre'
  };
  var MAX = { titre: 200, court: 120, numero: 40, equipement: 200, suiteQuoi: 500, rubrique: 10000, description: 5000, legende: 200, photos: 100, restauration: 500, duree: 100000 };
  var RUBRIQUES = ['etat', 'objectif', 'technique', 'programmation', 'alerte', 'rex'];
  var HEURES = ['heureAppel', 'heureArrivee', 'heureFin'];
  var HORO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
  var INTERDITS = /[\\/:*?"<>|]+/g;

  function Refus(message) { var e = new Error(message); e.saisie = true; return e; }
  function a(o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); }
  function txt(v, nom, max) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (t.length > max) throw Refus('« ' + nom + ' » dépasse ' + max + ' caractères.');
    return t;
  }
  /** Rubrique (texte long) : gardée telle quelle (retours à la ligne, espaces de mise en forme). */
  function rubrique(v, nom) {
    var t = String(v === undefined || v === null ? '' : v);
    if (t.length > MAX.rubrique) throw Refus('« ' + nom + ' » dépasse ' + MAX.rubrique + ' caractères.');
    return t;
  }
  function jour(v, nom) {
    if (v === undefined || v === null || v === '') return '';
    var s = String(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + 'T12:00:00Z'))) throw Refus('Date invalide pour « ' + nom + ' » (attendu AAAA-MM-JJ).');
    return s;
  }
  function heure(v, nom) {
    if (v === undefined || v === null || v === '') return '';
    var m = /^(\d{2}):(\d{2})$/.exec(String(v));
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw Refus('Heure invalide pour « ' + nom + ' » (attendu HH:MM).');
    return m[0];
  }
  function duree(v) {
    if (v === undefined || v === null || v === '') return null;
    var n = Number(v);
    if (!isFinite(n) || n < 0 || n > MAX.duree) throw Refus('Durée invalide (minutes, de 0 à ' + MAX.duree + ').');
    return n;
  }
  function plusJours(j, n) { var d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  var vide_ = function (v) { return v === undefined || v === null ? '' : String(v); };

  /** Champs qu'une modification peut changer, avec leur contrôle (liste blanche). */
  var CHAMPS = {
    titre: function (v) { return txt(v, 'objet', MAX.titre); },
    date: function (v) { return jour(v, 'date'); },
    site: function (v) { return txt(v, 'site / client', MAX.court); },
    projetLigne: function (v) { return txt(v, 'projet / ligne', MAX.court); },
    duree: duree,
    statut: function (v) { if (STATUTS.indexOf(v) < 0) throw Refus('Statut invalide.'); return v; },
    numero: function (v) { return txt(v, 'n° d’intervention', MAX.numero); },
    intervenant: function (v) { return txt(v, 'intervenant', MAX.court); },
    heureAppel: function (v) { return heure(v, 'heure d’appel'); },
    heureArrivee: function (v) { return heure(v, 'arrivée'); },
    heureFin: function (v) { return heure(v, 'fin'); },
    equipement: function (v) { return txt(v, 'équipement / référence', MAX.equipement); },
    etat: function (v) { return rubrique(v, 'état observé'); },
    objectif: function (v) { return rubrique(v, 'objectif'); },
    technique: function (v) { return rubrique(v, 'cas technique'); },
    programmation: function (v) { return rubrique(v, 'programmation'); },
    alerte: function (v) { return rubrique(v, 'point d’attention'); },
    etatFinal: function (v) { var s = vide_(v); if (ORDRE_ETATS_FINAUX.indexOf(s) < 0) throw Refus('État final invalide.'); return s; },
    suiteQuoi: function (v) { return txt(v, 'suite : quoi', MAX.suiteQuoi); },
    suiteQui: function (v) { return txt(v, 'par qui', MAX.court); },
    suiteQuand: function (v) { return jour(v, 'pour quand'); },
    rex: function (v) { return rubrique(v, 'retour d’expérience'); }
  };
  var LISTE_CHAMPS = Object.keys(CHAMPS);

  function vide(code, projet) {
    return { format: 'autopilot2-interventions', version: 1, rev: 0, affaire: code, projet: projet, compteurs: {}, fiches: [] };
  }

  /** Lien de la fiche vers une action du Suivi chantier, ou null (un lien délié vaut null : il ne revient pas). */
  function lien(f) { return f && f.actionSuivi && typeof f.actionSuivi === 'object' && f.actionSuivi.id ? f.actionSuivi : null; }
  function actionLiee(v) {
    if (v === undefined || v === null) return null;
    var id = String(v && v.id || '');
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) throw Refus('Action du Suivi chantier invalide.');
    return { id: id, description: String(v.description === undefined || v.description === null ? '' : v.description).slice(0, MAX.description) };
  }
  function fiche(doc, id) {
    var l = doc.fiches || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    throw Refus('Fiche introuvable (supprimée ou pas encore synchronisée).');
  }
  function trouverFiche(doc, id) { var l = (doc && doc.fiches) || []; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  /** Photo d'une fiche : { el, photo }, ou null. */
  var ID_PHOTO = /^pho-[A-Za-z0-9_-]{1,120}$/;
  /** La fiche porte-t-elle cette photo d'une sauvegarde (même identifiant, ou reprise d'elle : origine) ? */
  function photoPresente(f, id) { return !!(f && id && (f.photos || []).some(function (q) { return q && (q.id === id || q.origine === id); })); }
  function trouverPhoto(doc, id) {
    var l = (doc && doc.fiches) || [];
    for (var i = 0; i < l.length; i++) {
      var ph = l[i].photos || [];
      for (var k = 0; k < ph.length; k++) if (ph[k].id === id) return { el: l[i], photo: ph[k] };
    }
    return null;
  }

  /* ---------- Numérotation (v19 L1-AT-14) ---------- */

  /** Année du n° : celle de la date (AAAA-MM-JJ), sinon celle d'aujourd'hui. */
  function anneeNumero(dateIso, aujourdhui) {
    var an = String(dateIso || aujourdhui || '').slice(0, 4);
    return /^\d{4}$/.test(an) ? an : String(aujourdhui || '').slice(0, 4);
  }
  var FORME = /^INT-(\d{4})-(\d+)$/;
  function entierSuivant(doc, an) {
    var max = Number((doc.compteurs || {})[an]) || 0;
    (doc.fiches || []).forEach(function (f) { var m = FORME.exec(String(f.numero || '').trim()); if (m && m[1] === an) max = Math.max(max, Number(m[2])); });
    return max + 1;
  }
  function numeroTexte(an, n) { var s = String(n); while (s.length < 3) s = '0' + s; return 'INT-' + an + '-' + s; }
  /** N° suivant de l'année de cette date : le plus grand du compteur gardé et des n° portés, plus un. */
  function numeroSuivant(doc, dateIso, aujourdhui) { var an = anneeNumero(dateIso, aujourdhui); return numeroTexte(an, entierSuivant(doc, an)); }
  /** Grave un n° de la forme INT-AAAA-N dans le compteur de son année : il ne sera jamais redonné. */
  function graver(doc, numero) {
    var m = FORME.exec(String(numero || '').trim());
    if (!m) return;
    if (!doc.compteurs || typeof doc.compteurs !== 'object' || Array.isArray(doc.compteurs)) doc.compteurs = {};
    doc.compteurs[m[1]] = Math.max(Number(doc.compteurs[m[1]]) || 0, Number(m[2]));
  }
  /** Année d'une fiche pour la renuméroter : celle de son n° actuel, sinon celle de sa date. */
  function anneeDeFiche(f, aujourdhui) {
    var m = /^INT-(\d{4})-/.exec(String((f && f.numero) || '').trim());
    return m ? m[1] : anneeNumero(f && f.date, aujourdhui);
  }
  /** N° proposé pour renuméroter une fiche (v19 renumeroter_) : suivant de l'année de son ancien n°. */
  function numeroRenumerotation(doc, f, aujourdhui) { return numeroSuivant(doc, anneeDeFiche(f, aujourdhui) + '-01-01', aujourdhui); }

  var cleNumero = function (n) { return String(n || '').trim().toUpperCase(); };
  /** Ancienneté : creeLe (heure de l'appareil), puis id — le même choix sur tous les appareils. */
  function anciennete(p, q) {
    var x = String(p.creeLe || ''), y = String(q.creeLe || '');
    if (x !== y) return x < y ? -1 : 1;
    return String(p.id) < String(q.id) ? -1 : (String(p.id) > String(q.id) ? 1 : 0);
  }
  /** { 'INT-2026-001': { numero, fiches: [de la plus ancienne à la plus récente] } } : n° portés par 2 fiches ou plus. */
  function numerosEnDouble(fiches) {
    var par = {}, out = {};
    (fiches || []).forEach(function (f) { if (!f || !f.id) return; var k = cleNumero(f.numero); if (k) (par[k] = par[k] || []).push(f); });
    Object.keys(par).forEach(function (k) { if (par[k].length > 1) out[k] = { numero: String(par[k][0].numero).trim(), fiches: par[k].slice().sort(anciennete) }; });
    return out;
  }
  /** Groupe des fiches qui partagent le n° de f : { numero, fiches, recente }, ou null. */
  function doublonDe(f, dbl) {
    var g = (dbl || {})[cleNumero(f && f.numero)];
    return g ? { numero: g.numero, fiches: g.fiches, recente: g.fiches[g.fiches.length - 1] } : null;
  }
  var cleGroupe = function (k, g) { return k + '|' + g.fiches.map(function (f) { return f.id; }).join(','); };
  /**
   * N° des groupes de doublons apparus entre deux versions d'un document (après une relecture : v19 annoncerDoublons_).
   * Un groupe réglé puis revenu est de nouveau « nouveau ».
   */
  function nouveauxDoublons(avant, apres) {
    var deja = {}, d1 = numerosEnDouble(avant && avant.fiches), d2 = numerosEnDouble(apres && apres.fiches), neufs = [];
    Object.keys(d1).forEach(function (k) { deja[cleGroupe(k, d1[k])] = true; });
    Object.keys(d2).forEach(function (k) { if (!deja[cleGroupe(k, d2[k])]) neufs.push(d2[k].numero); });
    return neufs;
  }
  /** Annonce des doublons apparus après la fusion avec un autre appareil (v19, mot pour mot). */
  function texteNouveauxDoublons(neufs) {
    if (!neufs || !neufs.length) return '';
    return '⚠ ' + (neufs.length > 1 ? 'Des n° d’intervention sont en double' : 'Le n° ' + neufs[0] + ' est en double') +
      ' après la fusion avec un autre appareil — ouvre la fiche marquée « N° en double » pour la renuméroter.';
  }

  /* ---------- Opérations ---------- */

  function nouvelleFiche(id, ctx) {
    var f = { id: id, numero: '', date: '', site: '', projetLigne: '', titre: '', duree: null, statut: 'en-cours',
      intervenant: '', heureAppel: '', heureArrivee: '', heureFin: '', equipement: '',
      etat: '', objectif: '', technique: '', programmation: '', alerte: '', etatFinal: '', suiteQuoi: '', suiteQui: '', suiteQuand: '', rex: '',
      photos: [], actionSuivi: null, creeLe: ctx.le, cree: { par: ctx.par, le: ctx.le }, modifie: { par: ctx.par, le: ctx.le } };
    return f;
  }
  /** Heure de création posée par l'appareil (v19 creeLe) ; à défaut, celle de l'écriture. */
  var creeLe = function (v, ctx) { return HORO.test(String(v || '')) ? String(v) : ctx.le; };
  /** N° porté par l'op (calculé sur l'appareil) ; à défaut seulement, le suivant de l'année (sûreté). */
  function numeroDe(doc, x, dateIso, ctx) {
    var n = a(x, 'numero') ? CHAMPS.numero(x.numero) : '';
    return n || numeroSuivant(doc, dateIso, String(ctx.le).slice(0, 10));
  }
  var trace = function (t, ctx) { return t && typeof t === 'object' && HORO.test(String(t.le || '')) ? { par: String(t.par || '').slice(0, 200), le: String(t.le) } : { par: ctx.par, le: ctx.le }; };

  var OPS = {
    /** x = { date, numero, creeLe, statut?, titre?, objectif?, site?, projetLigne?, actionSuivi? } ; fiche ajoutée en tête. */
    creerFiche: function (doc, x, ctx) {
      var f = nouvelleFiche(ctx.id('int'), ctx);
      f.date = CHAMPS.date(x.date);
      ['titre', 'objectif', 'site', 'projetLigne'].forEach(function (k) { if (a(x, k)) f[k] = CHAMPS[k](x[k]); });
      if (a(x, 'statut') && x.statut !== undefined && x.statut !== null && x.statut !== '') f.statut = CHAMPS.statut(x.statut);
      f.actionSuivi = actionLiee(x.actionSuivi);
      f.creeLe = creeLe(x.creeLe, ctx);
      f.numero = numeroDe(doc, x, f.date, ctx);
      graver(doc, f.numero);
      doc.fiches.unshift(f);
    },
    /** x = { id, champs: {…}, avant: {…} } : avant = valeurs vues sur l'appareil (fusion par champ). */
    modifierFiche: function (doc, x, ctx) {
      var f = fiche(doc, x.id), c = x.champs, cles = c && typeof c === 'object' && !Array.isArray(c) ? Object.keys(c) : [];
      if (!cles.length) throw Refus('Rien à modifier.');
      cles.forEach(function (k) { if (!a(CHAMPS, k)) throw Refus('Champ non modifiable : ' + k + '.'); });
      cles.forEach(function (k) { f[k] = CHAMPS[k](c[k]); });
      // un n° saisi à la main ne grave pas le compteur (v19 maj) : seule l'attribution le fait (création, copie,
      // renumérotation) ; tant qu'une fiche le porte, numeroSuivant le compte
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    /** x = { id, date, numero, creeLe } : copie datée du jour, nouveau n°, sans photos ni lien (v19 dupliquer). */
    dupliquerFiche: function (doc, x, ctx) {
      var o = fiche(doc, x.id), c = nouvelleFiche(ctx.id('int'), ctx);
      ['site', 'projetLigne', 'etat', 'objectif', 'technique', 'programmation', 'intervenant', 'equipement'].forEach(function (k) { c[k] = o[k] === undefined || o[k] === null ? '' : o[k]; });
      c.titre = ((o.titre ? o.titre + ' ' : '') + '(copie)').slice(0, MAX.titre);
      c.date = CHAMPS.date(x.date);
      c.statut = 'en-cours';
      c.creeLe = creeLe(x.creeLe, ctx);
      c.numero = numeroDe(doc, x, c.date, ctx);
      graver(doc, c.numero);
      doc.fiches.unshift(c);
    },
    /** Fiche déjà supprimée (par un autre appareil) : rien à faire, sans refus (v19 : absente des deux côtés, elle disparaît). */
    supprimerFiche: function (doc, x) {
      doc.fiches = doc.fiches.filter(function (f) { return f.id !== x.id; });
    },
    /** x = { id, numero } : le n° vient de l'appareil (celui qu'il a montré) ; à défaut, le suivant de l'année. */
    renumeroterFiche: function (doc, x, ctx) {
      var f = fiche(doc, x.id), n = a(x, 'numero') ? CHAMPS.numero(x.numero) : '';
      f.numero = n || numeroRenumerotation(doc, f, String(ctx.le).slice(0, 10));
      graver(doc, f.numero);
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    /** x = { id, action: { id, description } } : une fiche sert au plus une action. */
    lierAction: function (doc, x, ctx) {
      var f = fiche(doc, x.id), act = actionLiee(x.action), l = lien(f);
      if (!act) throw Refus('Action du Suivi chantier manquante.');
      if (l && l.id !== act.id) throw Refus('Cette fiche sert déjà une autre action.');
      f.actionSuivi = act;
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    /** Le lien est mis à null (pas retiré) : il ne revient pas. */
    delierAction: function (doc, x, ctx) {
      var f = fiche(doc, x.id);
      f.actionSuivi = null;
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    /**
     * Seulement avec l'image (route envoyerPhoto) : le serveur seul note le fichier Drive. origine (restauration d'une
     * sauvegarde) : l'identifiant de la photo dans la sauvegarde, gardé sur la photo reprise ; une restauration suivante
     * la reconnaît (photoPresente) et ne la double pas. Une photo dont la fiche porte déjà cette origine (même
     * sauvegarde restaurée par deux appareils avant qu'ils voient la reprise de l'autre) n'est pas ajoutée : la fiche
     * reste telle quelle (le serveur répond « déjà là », sans second fichier Drive).
     */
    ajouterPhoto: function (doc, x, ctx) {
      var f = fiche(doc, x.id);
      if (ID_PHOTO.test(String(x.origine || '')) && photoPresente(f, String(x.origine))) return;
      f.photos = f.photos || [];
      if (f.photos.length >= MAX.photos) throw Refus(MAX.photos + ' photos au plus par fiche.');
      var p = { id: ctx.id('pho'), legende: txt(x.legende, 'légende', MAX.legende), fichier: null, par: ctx.par, le: ctx.le };
      if (ID_PHOTO.test(String(x.origine || ''))) p.origine = String(x.origine);
      f.photos.push(p);
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    legenderPhoto: function (doc, x, ctx) {
      var f = fiche(doc, x.id), p = null;
      (f.photos || []).forEach(function (q) { if (q.id === x.photo) p = q; });
      if (!p) throw Refus('Photo introuvable (supprimée ou pas encore synchronisée).');
      p.legende = txt(x.legende, 'légende', MAX.legende);
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    retirerPhoto: function (doc, x, ctx) {
      var f = fiche(doc, x.id);
      if (!(f.photos || []).some(function (q) { return q.id === x.photo; })) throw Refus('Photo introuvable (supprimée ou pas encore synchronisée).');
      f.photos = f.photos.filter(function (q) { return q.id !== x.photo; });
      f.modifie = { par: ctx.par, le: ctx.le };
    },
    /**
     * Restauration d'une sauvegarde : seules les fiches dont l'id est inconnu sont ajoutées, avec leur id, leur n°, leur
     * creeLe et leur lien d'action (v19 : rien n'est écrasé). Les photos suivent par leurs propres envois.
     * Toutes déjà là (un autre appareil a restauré la même sauvegarde entre la question et l'envoi, ou pendant que
     * l'op attendait dans la file) : l'op ne change rien, sans refus (comme ajouterPhoto d'une origine déjà reprise) ;
     * les photos du même geste partent quand même. `sansEffet` le dit au serveur, qui n'écrit alors rien (ni révision,
     * ni ligne au journal). Une liste vide est refusée (l'écran n'en envoie jamais).
     * MAX.restauration borne une op (taille d'un appel) ; l'écran découpe une plus grosse sauvegarde en plusieurs ops.
     */
    restaurerFiches: function (doc, x, ctx) {
      var l = Array.isArray(x.fiches) ? x.fiches : [];
      if (!l.length) throw Refus('Aucune fiche à restaurer.');
      if (l.length > MAX.restauration) throw Refus(MAX.restauration + ' fiches au plus par restauration.');
      var connus = {}, ajout = [];
      doc.fiches.forEach(function (f) { connus[f.id] = true; });
      l.forEach(function (o) {
        o = o && typeof o === 'object' ? o : {};
        var id = String(o.id || '');
        if (!/^int-[A-Za-z0-9_-]{1,120}$/.test(id)) throw Refus('Fiche invalide dans la sauvegarde (identifiant).');
        if (connus[id]) return;
        var f = nouvelleFiche(id, ctx);
        try { LISTE_CHAMPS.forEach(function (k) { if (a(o, k)) f[k] = CHAMPS[k](o[k]); }); }
        catch (e) { throw Refus('Fiche ' + (String(o.numero || '').trim() || id) + ' : ' + e.message); }
        f.actionSuivi = actionLiee(o.actionSuivi);
        f.creeLe = creeLe(o.creeLe, ctx);
        f.cree = trace(o.cree, ctx);
        graver(doc, f.numero);
        connus[id] = true;
        ajout.push(f);
      });
      if (ajout.length) doc.fiches = ajout.concat(doc.fiches);
    }
  };

  /** Fiches de x (restaurerFiches) dont l'id n'est pas encore dans doc (doc absent : toutes). */
  function fichesNouvelles(doc, x) {
    var l = Array.isArray(x && x.fiches) ? x.fiches : [], connus = {};
    ((doc && doc.fiches) || []).forEach(function (f) { connus[f.id] = true; });
    return l.filter(function (o) { return !(o && typeof o === 'object' && connus[String(o.id || '')]); });
  }
  /**
   * Vrai si l'op, valide, ne changerait rien au document : le serveur la sert sans écrire (ni révision, ni journal).
   * Seulement restaurerFiches dont toutes les fiches sont déjà là. Rejouée (réponse perdue), elle est simplement
   * réévaluée : ses fiches seraient ajoutées si elles manquaient, comme à son premier passage.
   */
  function sansEffet(doc, x) {
    return !!(x && x.operation === 'restaurerFiches' && Array.isArray(x.fiches) && x.fiches.length &&
      x.fiches.length <= MAX.restauration && !fichesNouvelles(doc, x).length);
  }

  function appliquer(doc, x, ctx) {
    if (!x || !a(OPS, x.operation)) throw Refus('Opération inconnue : ' + (x && x.operation));
    var base = String(ctx.op || '').replace(/^op-/, ''), n = 0;
    if (!base) throw Refus('Identifiant de modification manquant.');
    if (!Array.isArray(doc.fiches)) doc.fiches = [];
    var c = { par: ctx.par, le: ctx.le, id: function (prefixe) { n++; return prefixe + '-' + base + (n > 1 ? '-' + n : ''); } };
    OPS[x.operation](doc, x, c);
    return doc;
  }

  /**
   * Fusion par champ (v19 : fusion fiche par fiche, champ par champ) : vrai si l'op peut s'appliquer sur la version
   * actuelle du serveur sans écraser ce qu'un autre appareil a écrit depuis la version vue. Sinon : CONFLIT.
   */
  function fusionnable(doc, x) {
    if (!x) return false;
    var op = x.operation;
    if (op === 'creerFiche' || op === 'dupliquerFiche' || op === 'restaurerFiches') return true;
    var f = trouverFiche(doc, x.id);
    if (op === 'supprimerFiche') return true;   // supprimée des deux côtés : elle disparaît simplement
    if (!f) return false;
    if (['ajouterPhoto', 'legenderPhoto', 'retirerPhoto', 'lierAction', 'delierAction'].indexOf(op) >= 0) return true;
    var champs = op === 'modifierFiche' ? (x.champs && typeof x.champs === 'object' ? x.champs : {}) : op === 'renumeroterFiche' ? { numero: x.numero } : null;
    var cles = champs ? Object.keys(champs) : [];
    if (!cles.length) return false;
    var avant = x.avant && typeof x.avant === 'object' ? x.avant : {};
    // chaque champ : inchangé sur le serveur depuis la valeur vue, ou déjà à la valeur voulue (v19 apFusion3_ : local
    // égal au serveur, rien ne diffère)
    return cles.every(function (k) { return (a(avant, k) && memeValeur(k, avant[k], f[k], true)) || memeValeur(k, champs[k], f[k]); });
  }
  /**
   * La valeur, contrôlée comme l'écriture le fera (texte court rogné, durée en nombre), est celle du serveur (valeur
   * absente : non). Sert à la valeur voulue, et à la valeur vue avant la frappe (vue = vrai) : l'écran envoie ce qui
   * était tapé (« Thomas », « 0120 »), le serveur a gardé « Thomas », 120 ; une valeur vue invalide est comparée telle quelle.
   */
  function memeValeur(k, v, actuelle, vue) {
    if (v === undefined || !a(CHAMPS, k)) return false;
    try { return vide_(CHAMPS[k](v)) === vide_(actuelle); } catch (e) { return vue ? vide_(v) === vide_(actuelle) : false; }
  }

  /**
   * Saisie continue revenue à son point de départ : la valeur voulue, contrôlée comme l'écriture le fera, est la valeur
   * vue avant la frappe (« 150 » ou 150, « Thomas » ou « Thomas  »). Une valeur voulue invalide n'est jamais revenue.
   */
  function revenu(k, voulue, vue) {
    if (!a(CHAMPS, k)) return false;
    var v;
    try { v = CHAMPS[k](voulue); } catch (e) { return false; }
    return memeValeur(k, vue, v, true);
  }

  var num = function (doc, id) { var f = trouverFiche(doc, id); return f ? (String(f.numero || '').trim() || 'sans n°') : ''; };
  var DESCRIPTIONS = {
    creerFiche: function (x) { return 'Fiche ' + (String(x.numero || '').trim() || 'sans n°') + ' créée' + (x.titre ? ' : ' + String(x.titre).slice(0, 80) : ''); },
    modifierFiche: function (x, doc) { return 'Fiche ' + (num(doc, x.id) || '?') + ' : ' + Object.keys(x.champs || {}).join(', '); },
    dupliquerFiche: function (x, doc) { return 'Fiche ' + (num(doc, x.id) || '?') + ' dupliquée en ' + (String(x.numero || '').trim() || 'sans n°'); },
    supprimerFiche: function (x, doc) { var n = num(doc, x.id); return doc && !n ? 'Fiche déjà supprimée' : 'Fiche ' + (n || '?') + ' supprimée'; },
    renumeroterFiche: function (x, doc) { return 'Fiche ' + (num(doc, x.id) || '?') + ' renumérotée ' + (String(x.numero || '').trim() || '(n° suivant)'); },
    lierAction: function (x, doc) { return 'Fiche ' + (num(doc, x.id) || '?') + ' liée à l’action « ' + String((x.action || {}).description || '').slice(0, 80) + ' »'; },
    delierAction: function (x, doc) { return 'Fiche ' + (num(doc, x.id) || '?') + ' déliée de l’action du Suivi chantier'; },
    ajouterPhoto: function (x, doc) { return 'Photo ajoutée' + (doc ? ' à la fiche ' + (num(doc, x.id) || '?') : '') + (x.legende ? ' : ' + String(x.legende).slice(0, 80) : ''); },
    legenderPhoto: function (x) { return 'Légende de photo : ' + String(x.legende || '').slice(0, 80); },
    retirerPhoto: function (x, doc) { return 'Photo supprimée' + (doc ? ' de la fiche ' + (num(doc, x.id) || '?') : ''); },
    // doc : les fiches déjà là ne comptent pas (seules les absentes sont ajoutées)
    restaurerFiches: function (x, doc) { var n = fichesNouvelles(doc, x).length; return n ? 'Restauration de ' + n + ' fiche' + (n > 1 ? 's' : '') : 'Restauration sans effet : fiches déjà là'; }
  };
  /** Texte du journal (doc : version d'avant l'opération, pour nommer la fiche par son n°). */
  function decrire(x, doc) { return a(DESCRIPTIONS, x && x.operation) ? DESCRIPTIONS[x.operation](x, doc || null) : 'Modification'; }

  /* ---------- Lecture : listes, filtres, chiffres ---------- */

  /** Sites renseignés, sans doublon, triés (v19 sites()). */
  function sites(fiches) {
    var s = {};
    (fiches || []).forEach(function (f) { if (f.site) s[f.site] = true; });
    return Object.keys(s).sort();
  }
  /** Site proposé à une fiche créée depuis une action : celui des fiches qui en ont un, s'il est unique. */
  function siteUnique(fiches) { var s = sites(fiches); return s.length === 1 ? s[0] : ''; }
  var texteRecherche = function (f) {
    return [f.titre, f.site, f.projetLigne, f.etat, f.objectif, f.technique, f.programmation, f.alerte, f.rex,
      f.numero, f.intervenant, f.equipement, f.suiteQuoi, f.suiteQui].map(vide_).join(' ').toLowerCase();
  };
  /** Ordre de la liste : date décroissante, puis la plus récemment créée, puis id (départage stable). */
  function trier(fiches) {
    return (fiches || []).slice().sort(function (p, q) {
      var d = String(q.date || '').localeCompare(String(p.date || ''));
      if (d) return d;
      var c = String(q.creeLe || ''), e = String(p.creeLe || '');
      if (c !== e) return c < e ? -1 : 1;
      return String(q.id) < String(p.id) ? -1 : (String(q.id) > String(p.id) ? 1 : 0);
    });
  }
  /**
   * Fiches filtrées et triées (v19 filtrees). filtres = { q, site, statut, periode (jours : 30, 90, 365) }. Une fiche sans
   * date est exclue dès qu'une période est choisie ; le site est une égalité stricte.
   */
  function filtrer(fiches, filtres, aujourdhui) {
    filtres = filtres || {};
    var q = String(filtres.q || '').trim().toLowerCase();
    var limite = Number(filtres.periode) > 0 ? plusJours(aujourdhui, -Number(filtres.periode)) : null;
    return trier((fiches || []).filter(function (f) {
      if (filtres.site && f.site !== filtres.site) return false;
      if (filtres.statut && f.statut !== filtres.statut) return false;
      if (limite && String(f.date || '') < limite) return false;
      if (q && texteRecherche(f).indexOf(q) < 0) return false;
      return true;
    }));
  }
  var minutes = function (f) { return Number(f.duree) || 0; };
  /** Les quatre chiffres de la liste filtrée. */
  function chiffres(fiches) {
    var l = fiches || [];
    return { n: l.length, minutes: l.reduce(function (s, f) { return s + minutes(f); }, 0),
      aSuivre: l.filter(function (f) { return f.statut === 'a-suivre'; }).length,
      alertes: l.filter(function (f) { return String(f.alerte || '').trim(); }).length };
  }
  function regrouper(fiches, cle) {
    var par = {}, ordre = [];
    (fiches || []).forEach(function (f) {
      var k = cle(f);
      if (!par[k]) { par[k] = { cle: k, n: 0, minutes: 0 }; ordre.push(k); }
      par[k].n++; par[k].minutes += minutes(f);
    });
    return ordre.map(function (k) { return par[k]; });
  }
  /** Temps passé par site, par durée décroissante (v19 renderStats). */
  function tempsParSite(fiches) {
    return regrouper(fiches, function (f) { return f.site || '(sans site)'; }).sort(function (p, q) { return q.minutes - p.minutes; });
  }
  /** Temps passé par mois (AAAA-MM), du plus récent au plus ancien (ordre lexical inverse). */
  function tempsParMois(fiches) {
    return regrouper(fiches, function (f) { return String(f.date || '').slice(0, 7) || '(sans date)'; }).sort(function (p, q) { return p.cle < q.cle ? 1 : (p.cle > q.cle ? -1 : 0); });
  }
  /** « 2 h 05 », « 2 h », « 45 min », « — » (v19 fmtDuree). */
  function fmtDuree(min) {
    var m = Number(min) || 0;
    if (!m) return '—';
    var h = Math.floor(m / 60), r = m % 60;
    return h ? (r ? h + ' h ' + (r < 10 ? '0' : '') + r : h + ' h') : m + ' min';
  }
  /** 'AAAA-MM-JJ' → 'JJ/MM/AAAA' ; vide → '' ; autre texte rendu tel quel (v19 fmtDate). */
  function fmtDate(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
  }
  /** Extrait de la carte : objectif, sinon état observé, sinon cas technique, sur une ligne (120 caractères). */
  function extrait(f) { return String(f.objectif || f.etat || f.technique || '').replace(/\s+/g, ' ').slice(0, 120); }

  /** Ce qui manque pour que le client comprenne la fiche (v19 ficheManques_, dans cet ordre). */
  function ficheManques(f) {
    var m = [], t = function (k) { return String(f[k] || '').trim(); };
    if (!t('site')) m.push('le client / site');
    if (!t('intervenant')) m.push('l’intervenant');
    if (!t('heureArrivee')) m.push('l’heure d’arrivée');
    if (!t('heureFin')) m.push('l’heure de fin');
    if (!f.etatFinal) m.push('l’état final');
    if ((f.etatFinal === 'provisoire' || f.etatFinal === 'degrade' || f.etatFinal === 'arret' || f.statut === 'a-suivre') && !t('suiteQuoi')) m.push('la suite à donner');
    return m;
  }

  /* ---------- Lien avec le Suivi chantier ---------- */

  /** Fiches libres (sans action) : celles qu'on peut lier à une action. */
  function fichesLibres(fiches) { return (fiches || []).filter(function (f) { return !lien(f); }); }
  function fichesDeAction(fiches, idAction) { return (fiches || []).filter(function (f) { var l = lien(f); return !!(l && l.id === idAction); }); }
  /**
   * Ligne d'une fiche liée, sous l'action du Suivi chantier (v19 intCarteHtml_) : « 📋 <n° | sans n°> · <jj/mm/aaaa> ·
   * <statut> » ; la date est omise si vide, rendue telle quelle si elle n'est pas au format AAAA-MM-JJ.
   */
  function ligneSuivi(f) {
    var d = String(f.date || ''), j = /^\d{4}-\d{2}-\d{2}$/.test(d) ? fmtDate(d) : d;
    return '📋 ' + (String(f.numero || '') || 'sans n°') + (j ? ' · ' + j : '') + ' · ' + (LIBELLES[f.statut] || String(f.statut || ''));
  }
  /** Fiches « À suivre » d'un projet, dans l'ordre du document (v19 synMesurerInterv_ : lignes « Intervention à suivre » du Cockpit). */
  /** Dernière écriture connue dans le document (ISO), ou '' (null : '') — pour « 💤 Projets qui dorment » (v19 : tous modules). */
  function derniereActivite(doc) {
    if (!doc) return '';
    var max = doc.modifie && doc.modifie.le ? String(doc.modifie.le) : '';
    var voir = function (v) { v = String(v || ''); if (v > max) max = v; };
    (doc.fiches || []).forEach(function (f) {
      if (!f) return;
      voir(f.cree && f.cree.le); voir(f.modifie && f.modifie.le);
      (f.photos || []).forEach(function (p) { voir(p && p.le); });
    });
    return max;
  }
  function fichesASuivre(fiches) { return (fiches || []).filter(function (f) { return f && f.statut === 'a-suivre'; }); }
  /**
   * Règle « toutes terminées → À valider » (v19 intAppliquer_) : actions ouvertes (non archivées, non terminées) dont
   * toutes les fiches liées sont « Terminée », sauf si cet ensemble de fiches a déjà été validé (intervValidees égal :
   * une action remise « À faire » n'est pas reforcée tant que l'ensemble ne change pas).
   * → [{ id, fiches: [ids triés], deja: déjà « À valider » }]
   */
  function aValider(docInterv, actions) {
    var fiches = (docInterv && docInterv.fiches) || [], r = [];
    (actions || []).forEach(function (act) {
      if (!act || act.archive || act.type === 'info' || act.statut === 'termine') return;
      var l = fichesDeAction(fiches, act.id);
      if (!l.length || !l.every(function (f) { return f.statut === 'terminee'; })) return;
      var ids = l.map(function (f) { return f.id; }).sort();
      var deja = Array.isArray(act.intervValidees) ? act.intervValidees : null;
      if (deja && deja.length === ids.length && deja.every(function (v, i) { return v === ids[i]; })) return;
      r.push({ id: act.id, fiches: ids, deja: act.statut === 'a-valider' });
    });
    return r;
  }

  /* ---------- Noms de fichiers ---------- */

  /** Projet dans un nom de fichier (v19 projetPourNom_, comme le CR) : espaces → « - », interdits retirés, 40 caractères. */
  function nomPourFichier(p) { return String(p === undefined || p === null ? '' : p).trim().replace(/\s+/g, '-').replace(INTERDITS, '').slice(0, 40); }
  /**
   * Nom d'un dépôt Drive (sans extension) et sa série. Fiche : « interventions-fiche-<projet>-<n°>-AAAA-MM-JJ », série
   * « interventions-fiche-<projet>-<n°>- » (la fiche d'un même n° réimprimée remplace la précédente, même un autre jour).
   * Rapport : « interventions-rapport-<projet>-AAAA-MM-JJ ».
   */
  function nomDepot(genre, projet, numero, jourDepot) {
    if (genre === 'rapport') return { nom: 'interventions-rapport-' + nomPourFichier(projet) + '-' + jourDepot, serie: '' };
    var n = String(numero === undefined || numero === null ? '' : numero).trim().replace(/\s+/g, '-').slice(0, 40) || 'sans-numero';
    var serie = 'interventions-fiche-' + nomPourFichier(projet) + '-' + n + '-';
    return { nom: serie + jourDepot, serie: serie };
  }
  /**
   * Filtres actifs dits dans le rapport complet (V4 : la v19 ne disait que le site, dans le titre ; le lecteur ne savait
   * pas que la liste était partielle) : « filtres : statut À suivre, 30 derniers jours, recherche « LT » », '' sinon.
   * Le site n'y est pas répété : il est déjà dans le titre, le pied et le nom du fichier (v19).
   */
  function texteFiltres(filtres) {
    filtres = filtres || {};
    var t = [], q = String(filtres.q || '').trim();
    if (filtres.statut) t.push('statut ' + (LIBELLES[filtres.statut] || filtres.statut));
    if (PERIODES[String(filtres.periode)]) t.push(PERIODES[String(filtres.periode)]);
    if (q) t.push('recherche « ' + q + ' »');
    return t.length ? 'filtres : ' + t.join(', ') : '';
  }
  var PERIODES = { 30: '30 derniers jours', 90: '3 derniers mois', 365: '12 derniers mois' };
  /** Fichier téléchargé : « base[-site]-AAAA-MM-JJ.ext » ; seuls les caractères interdits du site deviennent « _ ». */
  function nomExport(base, site, jourExport, ext) {
    var s = site ? '-' + String(site).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_') : '';
    return base + s + '-' + jourExport + '.' + ext;
  }

  return {
    STATUTS: STATUTS, LIBELLES: LIBELLES, ETATS_FINAUX: ETATS_FINAUX, ORDRE_ETATS_FINAUX: ORDRE_ETATS_FINAUX, RUBRIQUES: RUBRIQUES, HEURES: HEURES,
    CHAMPS: LISTE_CHAMPS, OPERATIONS: Object.keys(OPS), MAX: MAX,
    vide: vide, appliquer: appliquer, fusionnable: fusionnable, sansEffet: sansEffet, revenu: revenu, decrire: decrire,
    lien: lien, trouverFiche: trouverFiche, trouverPhoto: trouverPhoto, photoPresente: photoPresente,
    anneeNumero: anneeNumero, numeroSuivant: numeroSuivant, numeroRenumerotation: numeroRenumerotation, anneeDeFiche: anneeDeFiche,
    numerosEnDouble: numerosEnDouble, doublonDe: doublonDe, nouveauxDoublons: nouveauxDoublons, texteNouveauxDoublons: texteNouveauxDoublons,
    sites: sites, siteUnique: siteUnique, trier: trier, filtrer: filtrer, chiffres: chiffres, tempsParSite: tempsParSite, tempsParMois: tempsParMois,
    fmtDuree: fmtDuree, fmtDate: fmtDate, extrait: extrait, ficheManques: ficheManques,
    fichesLibres: fichesLibres, fichesDeAction: fichesDeAction, aValider: aValider, ligneSuivi: ligneSuivi, fichesASuivre: fichesASuivre, derniereActivite: derniereActivite,
    nomPourFichier: nomPourFichier, nomDepot: nomDepot, nomExport: nomExport, texteFiltres: texteFiltres, plusJours: plusJours
  };
})();
