/* Règles des Essais (campagnes d'essais industriels d'un projet : FAT, SAT, mise en service) : UN SEUL code, exécuté à
   l'identique par le serveur (copié en .gs à la construction : la feuille de route du matin lit le statut d'un point) et
   par le navigateur (saisie hors ligne, tableau de bord, documents). Aucune dépendance.
   Reprises de la v19 (AT_Essais, et le socle `regles` d'AT_Charpente R:5544-5850, « un seul corps de règles ») :
   modèle d'une campagne, réf. P001 (max + 1, jamais un trou repris), duplication d'un point, réordonnancement par ⠿,
   verdict rapide ✓ ✗ ⚠, lecture des nombres « à la française » (apNum_), quatre formes de critère et attendus libres,
   statut prudent d'un point (synPointExplique_), notes du verdict, progression et filtres, mesure pour Ma journée et
   le Cockpit. Les codes de statut v19 sont gardés tels quels (auto, draft, todo, wip, ok, nok, reserve, observation,
   pending) ; les noms de champs passent en français, comme les Interventions.
   Les identifiants créés dérivent de l'identifiant de la modification (op) : un point créé hors ligne garde son id.
   Le type d'un élément se lit au préfixe de son id : cmp- (campagne), pt- (point), ess- (essai), cri- (critère),
   act- (action du plan). Jours : « jour local » de l'appareil pour un essai (v19 jourLocalISO_), jour de Paris pour
   la révision et les noms de fichiers (v19 SUITE.jourLocal, R13). Ce qui reste à lever (E5) : modèle de la punch list et export du plan d’actions au format v19.
   E7 : campagne préparée avec une IA (lireIA, normaliserIA, apercuIA, op importerCampagnes) et restauration d'une sauvegarde
   (fusion v19 mergeEssaisState dans l'op restaurer, appliquée sur le document à jour du serveur, par lots ; textes v19).
   Pas ici : boucles (E8). */
var ESSAIS_ = (function () {
  /** Codes de statut v19 (statusLabel E:1417). */
  var STATUTS = ['auto', 'draft', 'todo', 'wip', 'ok', 'nok', 'reserve', 'observation', 'pending'];
  var LIBELLES = { draft: 'Brouillon', todo: 'À tester', wip: 'En cours', ok: 'Validé', nok: 'Rejeté', reserve: 'Sous réserve', observation: 'Observation', pending: 'En attente' };
  /** Le select « Statut » du point, dans l'ordre v19 (E:5527-5535). */
  var OPTIONS_STATUT = [
    { v: 'draft', t: 'Brouillon (manuel)' }, { v: 'todo', t: 'À tester (manuel)' }, { v: 'auto', t: 'Auto (selon essais)' },
    { v: 'ok', t: '✓ Validé (manuel)' }, { v: 'nok', t: '✗ Rejeté (manuel)' }, { v: 'observation', t: 'Observation (manuel)' },
    { v: 'reserve', t: 'Sous réserve (manuel)' }
  ];
  /** Statuts « forcés » d'un point : ils priment sur les essais (synPointExplique_). */
  var FORCES = ['draft', 'reserve', 'observation', 'todo', 'ok', 'nok'];
  /** Puces de filtre du tableau de bord, dans l'ordre v19 (E:5215). */
  var FILTRES = [
    { cle: 'all', libelle: 'Tous' }, { cle: 'draft', libelle: 'Brouillons' }, { cle: 'todo', libelle: 'À tester' },
    { cle: 'wip', libelle: 'En cours' }, { cle: 'ok', libelle: 'Validés' }, { cle: 'nok', libelle: 'Rejetés' },
    { cle: 'observation', libelle: 'Observations' }, { cle: 'reserve', libelle: 'Sous réserve' }
  ];
  var MAX = { nom: 200, court: 120, texte: 20000, contexte: 10000, motif: 500, critere: 500, valeur: 60, unite: 40, action: 2000,
    note: 2000, legende: 200, photos: 100, releve: 2000, repere: 80, adresse: 40 };
  var HORO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
  var PREFIXES = { cmp: 'campagne', pt: 'point', ess: 'essai', cri: 'critere', act: 'action' };
  var ID_PHOTO = /^pho-[A-Za-z0-9_-]{1,120}$/;

  function Refus(message) { var e = new Error(message); e.saisie = true; return e; }
  function a(o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); }
  var objet = function (o) { return o !== null && typeof o === 'object' && !Array.isArray(o); };
  var vide_ = function (v) { return v === undefined || v === null ? '' : String(v); };
  var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
  /** Texte court : rogné (espaces de début et de fin), longueur bornée. */
  function txt(v, nom, max) {
    var t = vide_(v).trim();
    if (t.length > max) throw Refus('« ' + nom + ' » dépasse ' + max + ' caractères.');
    return t;
  }
  /* ---------- Contrôles des champs (liste blanche de « modifier », § 2.3 du plan) ---------- */
  var court = function (max, nom) { return function (v) { return txt(v, nom, max); }; };
  /** Texte long (zone de saisie) : gardé tel quel (retours à la ligne, espaces de mise en forme). */
  var long = function (max, nom) {
    return function (v) {
      var t = vide_(v);
      if (t.length > max) throw Refus('« ' + nom + ' » dépasse ' + max + ' caractères.');
      return t;
    };
  };
  var parmi = function (liste, message) { return function (v) { var s = vide_(v); if (liste.indexOf(s) < 0) throw Refus(message); return s; }; };
  var booleen = function (nom) { return function (v) { if (v !== true && v !== false) throw Refus('« ' + nom + ' » : oui ou non attendu.'); return v; }; };
  function jour(v, nom) {
    if (v === undefined || v === null || v === '') return '';
    var s = String(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + 'T12:00:00Z'))) throw Refus('Date invalide pour « ' + nom + ' » (attendu AAAA-MM-JJ).');
    return s;
  }
  var date = function (nom) { return function (v) { return jour(v, nom); }; };
  /** Entier (ou null si vide), au moins min. */
  function entier(v, nom, min) {
    if (v === undefined || v === null || v === '') return null;
    var n = Number(v);
    if (!isFinite(n) || Math.floor(n) !== n || (min !== undefined && n < min)) throw Refus(nom + ' invalide.');
    return n;
  }
  /**
   * Brouillon du relevé de boucles à la main (v19 ebDraft E:3917, ligne ebsNouvelle_) : null, ou { lignes, maj }.
   * Vide ≠ 0 : un t_ON non mesuré reste null (v19). Chaque ligne est recopiée champ par champ (rien d'autre n'entre).
   */
  function releve(v) {
    if (v === undefined || v === null) return null;
    if (!objet(v) || !Array.isArray(v.lignes)) throw Refus('Relevé invalide.');
    if (v.lignes.length > MAX.releve) throw Refus('Relevé : ' + MAX.releve + ' repères au plus.');
    return { lignes: v.lignes.map(function (l, i) {
      var o = objet(l) ? l : {}, ici = 'Relevé, repère ' + (i + 1) + ' : ';
      var t = function (k, nom, max) { try { return txt(o[k], nom, max); } catch (e) { throw Refus(ici + e.message); } };
      var n = function (k, nom, min) { try { return entier(o[k], nom, min); } catch (e) { throw Refus(ici + e.message); } };
      var profil = vide_(o.profil || 'P1');
      if (!/^P[0-4]$/.test(profil)) throw Refus(ici + 'profil invalide (P0 à P4).');
      return { idx: n('idx', 'n°', 1) || i + 1, repere: t('repere', 'repère', MAX.repere), sortie: t('sortie', 'sortie', MAX.adresse),
        am: t('am', 'adresse AM', MAX.adresse), ad: t('ad', 'adresse AD', MAX.adresse), profil: profil, code: n('code', 'code', 0),
        libelle: t('libelle', 'libellé', MAX.nom), gravite: t('gravite', 'gravité', MAX.adresse), detail: n('detail', 'repère croisé', 1),
        ton: n('ton', 't_ON', 0), toff: n('toff', 't_OFF', 0), flags: n('flags', 'drapeaux', 0) || 0,
        cause: t('cause', 'cause', MAX.motif), action: t('action', 'action', MAX.motif), alertes: t('alertes', 'alertes', MAX.motif) };
    }), maj: HORO.test(vide_(v.maj)) ? String(v.maj) : '' };
  }

  /** Champs modifiables par type d'élément (`type:champ`), avec leur contrôle. Les ids, collections, révisions, imports, réf. et ebRef n'y sont pas. */
  var CHAMPS = {
    campagne: {
      nom: court(MAX.nom, 'campagne'), client: court(MAX.court, 'client'), machine: court(MAX.court, 'machine / installation'),
      site: court(MAX.court, 'site'), auteur: court(MAX.court, 'auteur / responsable'),
      introduction: long(MAX.texte, 'contexte & objectif général'), references: long(MAX.texte, 'documents de référence'),
      conclusion: long(MAX.texte, 'conclusion générale'),
      positionConclusion: parmi(['debut', 'fin'], 'Position de la conclusion invalide (début ou fin).'),
      libelleProtocole: parmi(['Protocole', 'Procédure'], 'Libellé invalide (Protocole ou Procédure).'),
      visas: booleen('imprimer le bloc de visas'), intercalaires: booleen('pages intercalaires'),
      visaObjet: court(MAX.nom, 'objet du procès-verbal'), visaClient: court(MAX.court, 'pour le client'),
      visaIntegrateur: court(MAX.court, 'pour l’intégrateur'), releve: releve
    },
    point: {
      titre: court(MAX.nom, 'titre du point'), categorie: court(MAX.court, 'catégorie'),
      statut: parmi(['auto', 'draft', 'todo', 'ok', 'nok', 'observation', 'reserve'], 'Statut du point invalide.'),
      contexte: long(MAX.contexte, 'contexte'), conclusion: long(MAX.texte, 'conclusion des essais'),
      'etude.objectif': long(MAX.texte, 'objectif'), 'etude.hypotheses': long(MAX.texte, 'hypothèses'),
      'etude.protocole': long(MAX.texte, 'protocole'), 'etude.materiel': long(MAX.texte, 'matériel'),
      'etude.conclusion': long(MAX.texte, 'conclusion des observations préliminaires')
    },
    essai: {
      nom: court(MAX.nom, 'nom de l’essai'), objectif: long(MAX.texte, 'objectif de l’essai'), conditions: long(MAX.texte, 'conditions d’essai'),
      observations: long(MAX.texte, 'résultats bruts / observations'), operateur: court(MAX.court, 'opérateur'), date: date('date de l’essai'),
      avis: parmi(['', 'reserve'], 'Avis invalide.'), motif: court(MAX.motif, 'motif de la réserve')
    },
    critere: {
      description: court(MAX.critere, 'critère'), type: parmi(['mesurable', 'binaire'], 'Type de critère invalide.'),
      forme: parmi(['egal', 'min', 'max', 'plage'], 'Forme de critère invalide.'),
      // attendus libres (« ≤ 2 », « 2 à 4 », « [2 ; 4] ») : du texte, lu par la règle (R:5637)
      cible: court(MAX.valeur, 'attendu'), cible2: court(MAX.valeur, 'attendu (à)'), tolerance: court(MAX.valeur, 'tolérance'),
      modeTolerance: parmi(['abs', 'rel'], 'Mode de tolérance invalide.'), unite: court(MAX.unite, 'unité'), mesure: court(MAX.valeur, 'mesure')
    },
    action: {
      description: long(MAX.action, 'description de l’action'), responsable: court(MAX.court, 'responsable'),
      echeance: date('échéance'), statut: parmi(['a-faire', 'fait'], 'Statut d’action invalide.')
    }
  };

  /* ---------- Modèle (v19 createCampaign E:1424, createPoint E:1713, createValidation E:1868, createCriterion E:1890) ---------- */

  function vide(code, projet) {
    return { format: 'autopilot2-essais', version: 1, rev: 0, affaire: code, projet: projet, campagnes: [] };
  }
  var marque = function (ctx) { return { par: ctx.par, le: ctx.le }; };
  /** Heure de création posée par l'appareil ; à défaut, celle de l'écriture. */
  var creeLe = function (v, ctx) { return HORO.test(vide_(v)) ? String(v) : ctx.le; };
  function nouvelleCampagne(id, ctx) {
    return { id: id, nom: 'Nouvelle campagne', client: '', machine: '', site: '', auteur: '', introduction: '', references: '', conclusion: '',
      positionConclusion: 'fin', libelleProtocole: 'Protocole', revision: '', revisionDate: '', revisions: [],
      visas: true, visaObjet: '', visaClient: '', visaIntegrateur: '', intercalaires: true,
      points: [], actions: [], releve: null, imports: {}, creeLe: ctx.le, cree: marque(ctx), modifie: marque(ctx) };
  }
  function nouveauPoint(id, ref, ctx) {
    return { id: id, ref: ref, titre: 'Nouveau point', categorie: '', statut: 'auto', contexte: '', conclusion: '',
      etude: { objectif: '', hypotheses: '', protocole: '', materiel: '', conclusion: '', photos: [] },
      essais: [], creeLe: ctx.le, cree: marque(ctx), modifie: marque(ctx) };
  }
  function nouvelEssai(id, nom, ctx) {
    return { id: id, nom: nom, objectif: '', conditions: '', criteres: [], observations: '', photos: [], operateur: '', date: '',
      avis: '', motif: '', cree: marque(ctx), modifie: marque(ctx) };
  }
  function nouveauCritere(id) {
    return { id: id, type: 'mesurable', description: '', forme: 'egal', cible: '', cible2: '', tolerance: '', modeTolerance: 'abs',
      unite: '', mesure: '', statutManuel: 'auto' };
  }

  /* ---------- Où est un élément ---------- */

  /** Type d'un élément d'après le préfixe de son id ('campagne', 'point', 'essai', 'critere', 'action'), ou ''. */
  function typeDe(id) { var m = /^(cmp|pt|ess|cri|act)-/.exec(vide_(id)); return m ? PREFIXES[m[1]] : ''; }
  /** { type, el, campagne, point, essai } de l'élément, ou null. */
  function localiser(doc, id) {
    var type = typeDe(id), cs = (doc && doc.campagnes) || [];
    if (!type) return null;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (!c) continue;
      if (type === 'campagne') { if (c.id === id) return { type: type, el: c, campagne: c }; continue; }
      if (type === 'action') {
        var l = c.actions || [];
        for (var k = 0; k < l.length; k++) if (l[k].id === id) return { type: type, el: l[k], campagne: c };
        continue;
      }
      var ps = c.points || [];
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j];
        if (type === 'point') { if (p.id === id) return { type: type, el: p, campagne: c, point: p }; continue; }
        var vs = p.essais || [];
        for (var n = 0; n < vs.length; n++) {
          var v = vs[n];
          if (type === 'essai') { if (v.id === id) return { type: type, el: v, campagne: c, point: p, essai: v }; continue; }
          var cr = v.criteres || [];
          for (var q = 0; q < cr.length; q++) if (cr[q].id === id) return { type: type, el: cr[q], campagne: c, point: p, essai: v };
        }
      }
    }
    return null;
  }
  var trouverDe = function (type) { return function (doc, id) { var t = localiser(doc, id); return t && t.type === type ? t.el : null; }; };
  var trouverCampagne = trouverDe('campagne'), trouverPoint = trouverDe('point'), trouverEssai = trouverDe('essai');
  var trouverCritere = trouverDe('critere'), trouverAction = trouverDe('action');
  var est = function (doc, type, id) { return !!(type === typeDe(id) && localiser(doc, id)); };
  /** Élément localisé d'un type donné, sinon refus (« supprimé ou pas encore synchronisé »). */
  function exiger(doc, type, id, nom) {
    var t = type === typeDe(id) ? localiser(doc, id) : null;
    if (!t) throw Refus(nom + ' introuvable (supprimé ou pas encore synchronisé).');
    return t;
  }
  /** L'objet qui porte les photos d'un élément : l'étude d'un point (id de point), l'essai (id d'essai) ; sinon null. */
  function elementPhotos(doc, id) {
    var t = localiser(doc, id);
    if (!t) return null;
    if (t.type === 'point') { t.el.etude = t.el.etude || {}; t.el.etude.photos = t.el.etude.photos || []; return t.el.etude; }
    if (t.type === 'essai') { t.el.photos = t.el.photos || []; return t.el; }
    return null;
  }
  /** Photo du document : { el (étude ou essai), photo, campagne, point, essai? }, ou null. */
  function trouverPhoto(doc, id) {
    var cs = (doc && doc.campagnes) || [];
    for (var i = 0; i < cs.length; i++) {
      var ps = (cs[i] && cs[i].points) || [];
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j], et = p.etude || {}, l = et.photos || [];
        for (var k = 0; k < l.length; k++) if (l[k].id === id) return { el: et, photo: l[k], campagne: cs[i], point: p };
        var vs = p.essais || [];
        for (var n = 0; n < vs.length; n++) {
          var lv = vs[n].photos || [];
          for (var q = 0; q < lv.length; q++) if (lv[q].id === id) return { el: vs[n], photo: lv[q], campagne: cs[i], point: p, essai: vs[n] };
        }
      }
    }
    return null;
  }
  /**
   * Une photo du document est-elle la copie (⎘, origine) de celle-ci ? Elle s'affiche alors avec l'image de l'appareil
   * de la photo d'origine (hors ligne compris) : cette image reste sur l'appareil tant qu'une copie la cite, même
   * l'origine supprimée (✕, ou son point, son essai, sa campagne).
   */
  function photoCopiee(doc, id) {
    var oui = false, voir = function (l) { (l || []).forEach(function (q) { if (q && q.origine === id) oui = true; }); };
    if (!id) return false;
    ((doc && doc.campagnes) || []).forEach(function (c) {
      ((c && c.points) || []).forEach(function (p) { voir((p.etude || {}).photos); (p.essais || []).forEach(function (v) { voir(v && v.photos); }); });
    });
    return oui;
  }
  /** Toutes les photos d'un point (étude puis essais), ou d'une campagne : pour ce qu'une suppression emporte. */
  function photosDe(doc, id) {
    var t = localiser(doc, id), ids = [];
    if (!t) return ids;
    var duPoint = function (p) {
      ((p.etude || {}).photos || []).forEach(function (ph) { ids.push(ph.id); });
      (p.essais || []).forEach(function (v) { (v.photos || []).forEach(function (ph) { ids.push(ph.id); }); });
    };
    if (t.type === 'campagne') (t.el.points || []).forEach(duPoint);
    else if (t.type === 'point') duPoint(t.el);
    else if (t.type === 'essai') (t.el.photos || []).forEach(function (ph) { ids.push(ph.id); });
    return ids;
  }

  /* ---------- Réf. et révisions ---------- */

  /** Réf. du prochain point (v19 nextPointRef E:1393) : P + (plus grand n° de la campagne + 1) sur 3 chiffres ; un trou n'est jamais repris. */
  function refSuivante(campagne) {
    var nums = ((campagne && campagne.points) || []).map(function (p) { var m = vide_(p.ref).match(/P(\d+)/); return m ? parseInt(m[1], 10) : 0; });
    var n = nums.length ? Math.max.apply(null, nums) + 1 : 1, s = String(n);
    while (s.length < 3) s = '0' + s;
    return 'P' + s;
  }
  /** Révision suivante (v19 nextRev E:1451) : '' → A → … → Z → AA → AB… */
  function revSuivante(actuelle) {
    if (!actuelle) return 'A';
    var t = String(actuelle).toUpperCase().split(''), i = t.length - 1;
    while (i >= 0) {
      if (t[i] === 'Z') { t[i] = 'A'; i--; }
      else { t[i] = String.fromCharCode(t[i].charCodeAt(0) + 1); return t.join(''); }
    }
    return 'A' + t.join('');
  }
  /** Ordre des révisions (celui de revSuivante) : '' < A < … < Z < AA < AB… → négatif, 0 ou positif. */
  function comparerRev(x, y) {
    x = vide_(x); y = vide_(y);
    if (x.length !== y.length) return x.length - y.length;
    return x < y ? -1 : (x > y ? 1 : 0);
  }
  /**
   * Révisions diffusées plus d'une fois (deux diffusions concurrentes, hors ligne : l'op n'est jamais renumérotée, la
   * seconde trace est marquée doublon) → [{ a, traces: [{ date, par }] }], dans l'ordre des révisions (ajout X9 : la boîte
   * 📚 le dit).
   */
  function revisionsEnDouble(c) {
    var par = {}, ordre = [];
    ((c && c.revisions) || []).forEach(function (r) {
      if (!r || !r.a) return;
      if (!a(par, r.a)) { par[r.a] = []; ordre.push(r.a); }
      par[r.a].push({ date: vide_(r.date), par: vide_(r.par) });
    });
    return ordre.filter(function (k) { return par[k].length > 1; }).sort(comparerRev).map(function (k) { return { a: k, traces: par[k] }; });
  }
  function revision(v, nom, videPermis) {
    var s = vide_(v).trim().toUpperCase();
    if (!s && videPermis) return '';
    if (!/^[A-Z]{1,3}$/.test(s)) throw Refus('Révision ' + nom + ' invalide (lettres A à Z).');
    return s;
  }

  /* ---------- Opérations ---------- */

  /** modifie { par, le } sur l'élément touché et sur ce qui le porte (R14 : un critère touche son essai, un essai son point). */
  function toucher(t, ctx) {
    var m = marque(ctx);
    if (t.type === 'campagne' || t.type === 'action') t.campagne.modifie = m;
    if (t.point) t.point.modifie = marque(ctx);
    if (t.essai) t.essai.modifie = marque(ctx);
  }
  /** Lit / écrit un champ, « etude.objectif » compris. */
  function lire(el, k) { var p = k.split('.'), o = el; for (var i = 0; i < p.length; i++) { if (!o) return undefined; o = o[p[i]]; } return o; }
  function ecrire(el, k, v) {
    var p = k.split('.'), o = el;
    for (var i = 0; i < p.length - 1; i++) { if (!objet(o[p[i]])) o[p[i]] = {}; o = o[p[i]]; }
    o[p[p.length - 1]] = v;
  }
  /**
   * Une fiche importée (ebRef) supprimée à la main n'est pas recréée au réimport (v19 ebOublier_ E:4732) : sa trace est
   * notée dans les imports de la campagne, au nom du lot.
   */
  function oublierImport(c, genre, e) {
    var r = e && e.ebRef;
    if (!c || !objet(r) || !r.s) return;
    if (!objet(c.imports)) c.imports = {};
    var imp = c.imports[r.s] || (c.imports[r.s] = { exporte: '', fichier: '' });
    if (!objet(imp.sup)) imp.sup = {};
    imp.sup[genre + ':' + (r.r || '')] = [r.i || '', (genre === 'p' ? (r.h || {})['p.title'] : r.h) || ''];
  }
  /** Photo d'un élément (étude ou essai) : { el, photo }, sinon refus. */
  function photoDe(doc, x) {
    var el = elementPhotos(doc, x.id), p = null;
    if (!el) throw Refus('Point ou essai introuvable (supprimé ou pas encore synchronisé).');
    (el.photos || []).forEach(function (q) { if (q.id === x.photo) p = q; });
    if (!p) throw Refus('Photo introuvable (supprimée ou pas encore synchronisée).');
    return { el: el, photo: p };
  }
  /** La photo est-elle déjà sur cet élément (même id, ou reprise / copie d'elle : origine) ? */
  function photoPresente(el, id) { return !!(el && id && (el.photos || []).some(function (q) { return q && (q.id === id || q.origine === id); })); }

  /* ---------- Reprise d'éléments venus d'un fichier : campagne préparée avec une IA, sauvegarde (E7) ---------- */

  /** Bornes d'une op d'import ou de restauration (taille d'un appel au serveur) ; l'écran découpe une plus grosse sauvegarde (lots). */
  var LOT = { campagnes: 20, points: 500 };
  var reId = function (prefixe) { return new RegExp('^' + prefixe + '-[A-Za-z0-9_-]{1,160}$'); };
  var RE_ID = { cmp: reId('cmp'), pt: reId('pt'), ess: reId('ess'), cri: reId('cri'), act: reId('act'), nte: reId('nte') };
  /** Une op d'import ou de restauration : 20 campagnes et 500 points au plus (sinon refus, l'écran découpe en lots). */
  function controlerLot(l) {
    if (l.length > LOT.campagnes) throw Refus(LOT.campagnes + ' campagnes au plus par envoi.');
    var n = 0;
    l.forEach(function (c) { n += objet(c) && Array.isArray(c.points) ? c.points.length : 0; });
    if (n > LOT.points) throw Refus(LOT.points + ' points au plus par envoi.');
  }
  /**
   * Campagnes d'une sauvegarde → envois (lots) d'au plus LOT.campagnes campagnes et LOT.points points : une grosse campagne est
   * coupée en morceaux de même id (le premier l'ajoute, les suivants ajoutent leurs points à la suite : la fusion le permet).
   */
  function lots(campagnes) {
    var res = [], cur = [], n = 0;
    var fermer = function () { if (cur.length) res.push(cur); cur = []; n = 0; };
    (campagnes || []).forEach(function (c) {
      var ps = objet(c) && Array.isArray(c.points) ? c.points : [], i = 0;
      do {
        if (cur.length >= LOT.campagnes || n >= LOT.points) fermer();
        var part = ps.slice(i, i + LOT.points - n), m = {};
        Object.keys(objet(c) ? c : {}).forEach(function (k) { m[k] = c[k]; });
        m.points = part;
        cur.push(m); n += part.length; i += part.length;
      } while (i < ps.length);
    });
    fermer();
    return res;
  }
  /** Trace { par, le } reprise d'un fichier ; illisible : celle de l'écriture. */
  function traceReprise(o, ctx) {
    return objet(o) && HORO.test(vide_(o.le)) ? { par: vide_(o.par).slice(0, MAX.court), le: String(o.le) } : marque(ctx);
  }
  /** Champs modifiables d'un élément, repris d'un objet du fichier : chacun passe par son contrôle (ici : où, pour le message). */
  function reprendreChamps(type, o, el, ici) {
    Object.keys(CHAMPS[type]).forEach(function (k) {
      var v = lire(o, k);
      if (v === undefined) return;
      try { ecrire(el, k, CHAMPS[type][k](v)); } catch (e) { throw Refus(ici + ' : ' + e.message); }
    });
  }
  /**
   * Identifiants des éléments repris : ceux du fichier quand ils sont valides et libres (sauvegarde), sinon neufs, dérivés
   * de l'op. ids(prefixe, voulu, permis) ; ids.pris(id) : déjà dans le document (ou déjà repris par cette op).
   */
  function fabrique(doc, ctx, garder) {
    var pris = {};
    var noter = function (o) { if (objet(o) && o.id) pris[o.id] = true; };
    ((doc && doc.campagnes) || []).forEach(function (c) {
      noter(c);
      ((c && c.actions) || []).forEach(function (x) { noter(x); ((x && x.notes) || []).forEach(noter); });
      ((c && c.points) || []).forEach(function (p) {
        noter(p);
        ((p && p.essais) || []).forEach(function (v) { noter(v); ((v && v.criteres) || []).forEach(noter); });
      });
    });
    var ids = function (prefixe, voulu, permis) {
      var v = vide_(voulu);
      if (garder && RE_ID[prefixe].test(v) && (!pris[v] || (permis && permis[v]))) { pris[v] = true; return v; }
      var n;
      do { n = ctx.id(prefixe); } while (pris[n]);
      pris[n] = true;
      return n;
    };
    ids.pris = function (id) { return !!pris[id]; };
    return ids;
  }
  function critereRepris(o, id, ici) {
    var cr = nouveauCritere(id);
    reprendreChamps('critere', o, cr, ici);
    if (cr.type === 'binaire' && ['', 'ok', 'nok'].indexOf(cr.mesure) < 0) throw Refus(ici + ' : critère OK/NOK : mesure « ok », « nok » ou vide.');
    if (['ok', 'nok', 'pending'].indexOf(vide_(o.statutManuel)) >= 0) cr.statutManuel = o.statutManuel;
    return cr;
  }
  /** Un essai du fichier (photos jamais reprises ici : elles partent ensuite, avec leur image). permis : ids de critères réutilisables. */
  function essaiRepris(o, id, ctx, ids, ici, permis) {
    var v = nouvelEssai(id, 'Essai', ctx);
    reprendreChamps('essai', o, v, ici);
    v.criteres = (Array.isArray(o.criteres) ? o.criteres : []).filter(objet).map(function (c, k) {
      return critereRepris(c, ids('cri', c.id, permis), ici + ', critère ' + (k + 1));
    });
    v.cree = traceReprise(o.cree, ctx); v.modifie = traceReprise(o.modifie, ctx);
    return v;
  }
  /** Un point du fichier, avec ses essais (essais déjà dans le document ailleurs : laissés). */
  function pointRepris(o, id, ref, ctx, ids, ici, repris) {
    var p = nouveauPoint(id, ref, ctx);
    reprendreChamps('point', o, p, ici);
    p.etude.photos = [];
    p.essais = [];
    (Array.isArray(o.essais) ? o.essais : []).filter(objet).forEach(function (v, k) {
      if (ids.pris(vide_(v.id))) return;
      var e = essaiRepris(v, ids('ess', v.id), ctx, ids, ici + ', essai ' + (k + 1));
      p.essais.push(e);
      if (repris) repris.push(e.id);
    });
    p.creeLe = creeLe(o.creeLe, ctx);
    p.cree = traceReprise(o.cree, ctx); p.modifie = traceReprise(o.modifie, ctx);
    if (objet(o.ebRef)) p.ebRef = copie(o.ebRef);
    if (repris) repris.push(p.id);
    return p;
  }
  /** En-tête d'une campagne du fichier (points ajoutés par l'appelant) ; toutes : révisions, plan d'actions, imports (sauvegarde). */
  function campagneReprise(o, id, ctx, ids, toutes) {
    var c = nouvelleCampagne(id, ctx), ici = 'Campagne ' + cite(o.nom || 'sans nom');
    reprendreChamps('campagne', o, c, ici);
    c.creeLe = creeLe(o.creeLe, ctx);
    if (!toutes) return c;
    try { c.revision = revision(o.revision, '', true); } catch (e) { c.revision = ''; }
    try { c.revisionDate = jour(o.revisionDate, 'révision'); } catch (e) { c.revisionDate = ''; }
    c.revisions = (Array.isArray(o.revisions) ? o.revisions : []).filter(objet).map(function (r) {
      var t = { de: vide_(r.de).slice(0, 3), a: vide_(r.a).slice(0, 3), date: vide_(r.date).slice(0, 10), par: vide_(r.par).slice(0, MAX.court), le: vide_(r.le).slice(0, 40), op: vide_(r.op).slice(0, 200) };
      if (r.doublon === true) t.doublon = true;
      return t;
    });
    c.actions = (Array.isArray(o.actions) ? o.actions : []).filter(objet).map(function (x, k) {
      var act = { id: ids('act', x.id), description: '', responsable: '', echeance: '', statut: 'a-faire', notes: [], creeLe: creeLe(x.creeLe, ctx), termineLe: null };
      reprendreChamps('action', x, act, ici + ', action ' + (k + 1));
      act.notes = (Array.isArray(x.notes) ? x.notes : []).filter(function (n) { return objet(n) && vide_(n.texte).trim(); }).map(function (n) {
        return { id: ids('nte', n.id), texte: txt(n.texte, 'note', MAX.note), creeLe: creeLe(n.creeLe, ctx) };
      });
      if (act.statut === 'fait') act.termineLe = HORO.test(vide_(x.termineLe)) ? String(x.termineLe) : ctx.le;
      if (objet(x.ebRef)) act.ebRef = copie(x.ebRef);
      return act;
    });
    if (objet(o.imports)) c.imports = copie(o.imports);
    c.cree = traceReprise(o.cree, ctx); c.modifie = traceReprise(o.modifie, ctx);
    return c;
  }

  /* Fusion d'une sauvegarde (v19 mergeEssaisState E:2246-2306, avec `modifie.le` au lieu de `_ap`, R14) */

  /** Rang d'un statut (v19 POINT_STATUS_RANK) : le plus avancé gagne, sauf entre deux terminaux (3). */
  var RANG = { auto: 0, draft: 0, todo: 1, wip: 2, ok: 3, nok: 3, reserve: 3, observation: 3 };
  /** Forme canonique (clés triées, sans traces d'écriture ni photos : v19 apCanon_ sans _ap) : l'égalité de contenu. */
  function canon(v) {
    if (v === null || typeof v !== 'object') return v === undefined ? 'u' : JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter(function (k) { return k !== 'modifie' && k !== 'cree' && k !== 'photos' && k !== '_local'; }).sort()
      .map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  /** Dernière écriture connue d'un essai (modifie, posé par toute op qui touche l'essai ou ses critères ; sinon cree) ; 0 si inconnue. */
  function dateEcriture(o) {
    var t = Date.parse(vide_(o && o.modifie && o.modifie.le));
    if (!isFinite(t)) t = Date.parse(vide_(o && o.cree && o.cree.le));
    return isFinite(t) ? t : 0;
  }
  /** « Campagne › P001 Titre du point » : où se trouve un essai (v19 lieuPointImport_). */
  function lieuPoint(c, p) { return vide_(c.nom || c.id || 'campagne') + ' › ' + [p.ref, p.titre].filter(Boolean).join(' '); }
  /** Un point déjà là (v19 mergeEssaisPoint) : statut le plus avancé, essais comparés par id, contexte et conclusion complétés. */
  function fusionnerPoint(cur, imp, rapport, ou, ids, ctx) {
    var cr = a(RANG, cur.statut) ? RANG[cur.statut] : 0, ir = a(RANG, imp.statut) ? RANG[imp.statut] : 0;
    if (!(cr === 3 && ir === 3) && ir > cr) { try { cur.statut = CHAMPS.point.statut(imp.statut); } catch (e) { /* statut inconnu : gardé */ } }
    ['contexte', 'conclusion'].forEach(function (k) {
      if (vide_(cur[k]) || !vide_(imp[k])) return;
      try { cur[k] = CHAMPS.point[k](imp[k]); } catch (e) { /* trop long : gardé vide */ }
    });
    var importes = {}, ordre = [];
    (Array.isArray(imp.essais) ? imp.essais : []).forEach(function (v) {
      if (objet(v) && v.id && !a(importes, v.id)) { importes[v.id] = v; ordre.push(v.id); }   // un id répété n'est pris qu'une fois
    });
    var ici = 'Point ' + nomPoint(cur);
    cur.essais = (cur.essais || []).map(function (v) {
      var iv = v && a(importes, v.id) ? importes[v.id] : null;
      if (!iv) return v;
      var permis = {};
      (v.criteres || []).forEach(function (c) { permis[c.id] = true; });
      var r = essaiRepris(iv, v.id, ctx, ids, ici + ', ' + vide_(v.nom || 'essai'), permis);
      if (canon(r) === canon(v)) return v;
      var essai = vide_(iv.nom || v.nom || 'essai sans nom');
      if (dateEcriture(iv) > dateEcriture(v)) {   // la date du fichier telle quelle : sans date, jamais plus récent
        var dansFichier = {};
        (Array.isArray(iv.photos) ? iv.photos : []).forEach(function (q) { if (objet(q)) { if (q.id) dansFichier[q.id] = true; if (q.origine) dansFichier[q.origine] = true; } });
        var propres = (v.photos || []).filter(function (q) { return q && q.id && !dansFichier[q.id] && !(q.origine && dansFichier[q.origine]); });
        rapport.remplacees.push({ ou: ou, essai: essai, photosGardees: propres.length, criteresRemplaces: canon(v.criteres || []) !== canon(r.criteres) });
        r.photos = v.photos || [];   // aucune photo perdue : celles de l'appareil restent, celles du fichier partent ensuite
        rapport.repris.push(v.id);
        return r;
      }
      rapport.nonReprises.push({ ou: ou, essai: essai });
      return v;
    });
    ordre.forEach(function (id) {
      if (ids.pris(id)) return;   // déjà là (ici, ou sur un autre point : laissé)
      var e = essaiRepris(importes[id], ids('ess', id), ctx, ids, ici + ', ' + vide_(importes[id].nom || 'essai'));
      cur.essais.push(e);
      rapport.repris.push(e.id);
    });
  }
  /**
   * Fusion d'une sauvegarde dans le document (v19 mergeEssaisState) : jamais de remplacement total. Campagne inconnue :
   * ajoutée ; campagne connue : son en-tête et son plan d'actions gardés, ses points comparés par id (nouveaux à la fin,
   * déjà là : fusionnerPoint). Photos jamais ici : leurs images partent ensuite (ajouterPhoto, origine), vers les éléments
   * repris du fichier (rapport.repris : points neufs pour leur étude, essais neufs ou remplacés). Élément dont l'id est
   * déjà pris ailleurs dans le document : laissé (rejouer la même sauvegarde ne double rien).
   * → rapport { remplacees: [{ ou, essai, photosGardees, criteresRemplaces }], nonReprises: [{ ou, essai }], repris: [ids] }.
   * ctx facultatif (aperçu de l'appareil) : { par, le, id(prefixe) }.
   */
  function fusionner(doc, campagnes, rapport, ctx) {
    var n = 0;
    ctx = ctx || { par: '', le: new Date().toISOString(), id: function (p) { n++; return p + '-apercu-' + n; } };
    rapport = rapport || {};
    ['remplacees', 'nonReprises', 'repris'].forEach(function (k) { if (!Array.isArray(rapport[k])) rapport[k] = []; });
    if (!Array.isArray(doc.campagnes)) doc.campagnes = [];
    var ids = fabrique(doc, ctx, true);
    (campagnes || []).forEach(function (o) {
      if (!objet(o) || !RE_ID.cmp.test(vide_(o.id))) throw Refus('Campagne invalide dans la sauvegarde (identifiant).');
      var cur = trouverCampagne(doc, o.id), neuve = !cur;
      if (neuve) { cur = campagneReprise(o, ids('cmp', o.id), ctx, ids, true); cur.points = []; }
      (Array.isArray(o.points) ? o.points : []).forEach(function (sp) {
        if (!objet(sp) || !RE_ID.pt.test(vide_(sp.id))) throw Refus('Point invalide dans la sauvegarde (identifiant), campagne ' + cite(o.nom) + '.');
        var p = (cur.points || []).filter(function (x) { return x && x.id === sp.id; })[0];
        if (p) { fusionnerPoint(p, sp, rapport, lieuPoint(cur, p), ids, ctx); return; }
        if (ids.pris(sp.id)) return;   // point d'une autre campagne : laissé
        var ref = /^P\d{1,6}$/.test(vide_(sp.ref)) ? String(sp.ref) : refSuivante(cur);
        cur.points.push(pointRepris(sp, ids('pt', sp.id), ref, ctx, ids, 'Point ' + (sp.ref || sp.titre || ''), rapport.repris));
      });
      if (neuve) doc.campagnes.push(cur);
    });
    return rapport;
  }

  var OPS = {
    /** x = { nom?, creeLe } : défauts v19, ajoutée à la fin (ordre de création, A15). Nom vide : « Nouvelle campagne ». */
    creerCampagne: function (doc, x, ctx) {
      var c = nouvelleCampagne(ctx.id('cmp'), ctx), nom = a(x, 'nom') ? CHAMPS.campagne.nom(x.nom) : '';
      if (nom) c.nom = nom;
      c.creeLe = creeLe(x.creeLe, ctx);
      doc.campagnes.push(c);
    },
    /**
     * x = { id (tout élément), champs: {…}, avant: {…} } : avant = valeurs vues sur l'appareil (fusion par champ). Seule op
     * de saisie, coalescée par le magasin. Statut d'action « fait » pose termineLe, « a-faire » l'efface (v19 completedAt).
     */
    modifier: function (doc, x, ctx) {
      var t = localiser(doc, x.id);
      if (!t) throw Refus('Élément introuvable (supprimé ou pas encore synchronisé).');
      var c = x.champs, cles = objet(c) ? Object.keys(c) : [], C = CHAMPS[t.type], v = {};
      if (!cles.length) throw Refus('Rien à modifier.');
      cles.forEach(function (k) { if (!a(C, k)) throw Refus('Champ non modifiable : ' + k + '.'); });
      cles.forEach(function (k) { v[k] = C[k](c[k]); });
      if (t.type === 'critere' && a(v, 'mesure') && (a(v, 'type') ? v.type : t.el.type) === 'binaire' && ['', 'ok', 'nok'].indexOf(v.mesure) < 0) {
        throw Refus('Critère OK/NOK : mesure « ok », « nok » ou vide.');
      }
      cles.forEach(function (k) { ecrire(t.el, k, v[k]); });
      if (t.type === 'action' && a(v, 'statut')) t.el.termineLe = v.statut === 'fait' ? ctx.le : null;
      toucher(t, ctx);
    },
    /** Déjà supprimée (par un autre appareil) : rien à faire, sans refus. Ses photos partent par différence (serveur). */
    supprimerCampagne: function (doc, x) { doc.campagnes = doc.campagnes.filter(function (c) { return !c || c.id !== x.id; }); },
    /** x = { campagne, titre?, creeLe } : réf. calculée ici, sur le document où l'op s'applique (jamais deux P004) ; statut auto, ajouté en fin. */
    creerPoint: function (doc, x, ctx) {
      var t = exiger(doc, 'campagne', x.campagne, 'Campagne');
      var p = nouveauPoint(ctx.id('pt'), refSuivante(t.el), ctx), titre = a(x, 'titre') ? CHAMPS.point.titre(x.titre) : '';
      if (titre) p.titre = titre;
      p.creeLe = creeLe(x.creeLe, ctx);
      t.el.points = t.el.points || [];
      t.el.points.push(p);
      t.campagne.modifie = marque(ctx);
    },
    /**
     * x = { id, photos? } (v19 duplicatePoint E:1834 + A2) : copie JSON du point, ajoutée EN FIN, nouvelle réf., titre
     * « (copie) », statut Brouillon, ebRef retiré ; gardés : catégorie, contexte, conclusion, textes de l'étude, creeLe
     * d'origine, et pour chaque essai nom, objectif, conditions, avis et motif. Ids neufs pour les essais et critères ;
     * mesures vidées, statut manuel « auto » ; opérateur, date, observations et photos des essais remis à vide.
     * Photos de l'étude : celles qui ont un fichier Drive deviennent de nouvelles photos qui citent le MÊME fichier
     * (origine = la photo copiée) ; une photo pas encore envoyée n'est pas copiée (l'écran le dit). x.photos (facultatif) :
     * les seules photos à partager, celles que l'appareil a vues envoyées (le toast reste vrai si l'envoi arrive entre-temps).
     */
    dupliquerPoint: function (doc, x, ctx) {
      var t = exiger(doc, 'point', x.id, 'Point'), o = t.el, c = t.campagne;
      var voulues = Array.isArray(x.photos) ? x.photos.map(String) : null;
      var p = copie(o);
      delete p._local; delete p.ebRef;
      p.id = ctx.id('pt');
      p.ref = refSuivante(c);
      p.titre = txt(vide_(o.titre) + ' (copie)', 'titre du point', 1e9).slice(0, MAX.nom);
      p.statut = 'draft';
      p.cree = marque(ctx); p.modifie = marque(ctx);
      p.etude = objet(p.etude) ? p.etude : {};
      p.etude.photos = (((o.etude || {}).photos) || []).filter(function (ph) { return ph && ph.fichier && (!voulues || voulues.indexOf(ph.id) >= 0); })
        .map(function (ph) { return { id: ctx.id('pho'), legende: vide_(ph.legende), fichier: ph.fichier, origine: ph.id, par: ctx.par, le: ctx.le }; });
      p.essais = (p.essais || []).map(function (v) {
        delete v._local;
        v.id = ctx.id('ess');
        v.criteres = (v.criteres || []).map(function (cr) { cr.id = ctx.id('cri'); cr.mesure = ''; cr.statutManuel = 'auto'; return cr; });
        v.operateur = ''; v.date = ''; v.observations = ''; v.photos = [];
        v.cree = marque(ctx); v.modifie = marque(ctx);
        return v;
      });
      c.points.push(p);
      c.modifie = marque(ctx);
    },
    /** Déjà supprimé : rien. Une fiche importée supprimée à la main n'est pas recréée au réimport (ebOublier_). */
    supprimerPoint: function (doc, x, ctx) {
      var t = est(doc, 'point', x.id) ? localiser(doc, x.id) : null;
      if (!t) return;
      oublierImport(t.campagne, 'p', t.el);
      t.campagne.points = t.campagne.points.filter(function (p) { return p.id !== x.id; });
      t.campagne.modifie = marque(ctx);
    },
    /**
     * x = { id, avant (id du point cible) } (v19 reorderPoints E:2765) : le point est posé JUSTE AVANT la cible (un glisser
     * ne le pose donc jamais en dernier : petite manière gardée). Point ou cible absent, ou dans deux campagnes : rien.
     */
    deplacerPoint: function (doc, x, ctx) {
      var t = est(doc, 'point', x.id) ? localiser(doc, x.id) : null;
      if (!t || x.id === x.avant) return;
      var ps = t.campagne.points, src = -1, cib = -1;
      ps.forEach(function (p, i) { if (p.id === x.id) src = i; if (p.id === x.avant) cib = i; });
      if (src < 0 || cib < 0) return;
      var bouge = ps.splice(src, 1)[0];
      ps.splice(src < cib ? cib - 1 : cib, 0, bouge);
      t.campagne.modifie = marque(ctx);
    },
    /**
     * x = { point, date? (jour local de l'appareil), verdict? ('ok' | 'nok' | 'reserve'), motif? } : « Essai N » (N = essais + 1).
     * Verdict rapide (v19 pcPoser_ E:5374) : ok / nok → un critère binaire « Verdict rapide » mesuré ok / nok ; reserve →
     * avis « sous réserve » et son motif, obligatoire.
     */
    creerEssai: function (doc, x, ctx) {
      var t = exiger(doc, 'point', x.point, 'Point'), p = t.el;
      p.essais = p.essais || [];
      var v = nouvelEssai(ctx.id('ess'), 'Essai ' + (p.essais.length + 1), ctx), verdict = vide_(x.verdict);
      v.date = jour(x.date, 'date de l’essai');
      if (verdict === 'ok' || verdict === 'nok') {
        var cr = nouveauCritere(ctx.id('cri'));
        cr.type = 'binaire'; cr.description = 'Verdict rapide'; cr.mesure = verdict;
        v.criteres.push(cr);
      } else if (verdict === 'reserve') {
        var m = txt(x.motif, 'motif de la réserve', MAX.motif);
        if (!m) throw Refus('Le motif est obligatoire.');
        v.avis = 'reserve'; v.motif = m;
      } else if (verdict) throw Refus('Verdict invalide.');
      p.essais.push(v);
      p.modifie = marque(ctx);
    },
    /** Déjà supprimé : rien. Sert aussi à « Annuler » du verdict rapide (id dérivé de l'op de pose). */
    supprimerEssai: function (doc, x, ctx) {
      var t = est(doc, 'essai', x.id) ? localiser(doc, x.id) : null;
      if (!t) return;
      t.point.essais = t.point.essais.filter(function (v) { return v.id !== x.id; });
      t.point.modifie = marque(ctx);
    },
    /** x = { essai } : critère par défaut v19 (mesurable, égal ± tolérance absolue). */
    creerCritere: function (doc, x, ctx) {
      var t = exiger(doc, 'essai', x.essai, 'Essai');
      t.el.criteres = t.el.criteres || [];
      t.el.criteres.push(nouveauCritere(ctx.id('cri')));
      toucher(t, ctx);
    },
    supprimerCritere: function (doc, x, ctx) {
      var t = est(doc, 'critere', x.id) ? localiser(doc, x.id) : null;
      if (!t) return;
      t.essai.criteres = t.essai.criteres.filter(function (c) { return c.id !== x.id; });
      toucher(t, ctx);
    },
    /** x = { campagne, description, creeLe? } : jamais vide (l'écran n'envoie rien, A9). */
    creerAction: function (doc, x, ctx) {
      var t = exiger(doc, 'campagne', x.campagne, 'Campagne'), d = CHAMPS.action.description(x.description);
      if (!d.trim()) throw Refus('Description de l’action manquante.');
      t.el.actions = t.el.actions || [];
      t.el.actions.push({ id: ctx.id('act'), description: d, responsable: '', echeance: '', statut: 'a-faire', notes: [], creeLe: creeLe(x.creeLe, ctx), termineLe: null });
      t.el.modifie = marque(ctx);
    },
    supprimerAction: function (doc, x, ctx) {
      var t = est(doc, 'action', x.id) ? localiser(doc, x.id) : null;
      if (!t) return;
      oublierImport(t.campagne, 'a', t.el);
      t.campagne.actions = t.campagne.actions.filter(function (q) { return q.id !== x.id; });
      t.campagne.modifie = marque(ctx);
    },
    /** x = { action, texte, creeLe? } (v19 addActionNote : texte rogné, jamais vide). */
    ajouterNote: function (doc, x, ctx) {
      var t = exiger(doc, 'action', x.action, 'Action'), texte = txt(x.texte, 'note', MAX.note);
      if (!texte) throw Refus('Note vide.');
      t.el.notes = t.el.notes || [];
      t.el.notes.push({ id: ctx.id('nte'), texte: texte, creeLe: creeLe(x.creeLe, ctx) });
      t.campagne.modifie = marque(ctx);
    },
    /** x = { action, note } : sans question (v19) ; déjà retirée : rien. */
    supprimerNote: function (doc, x, ctx) {
      var t = est(doc, 'action', x.action) ? localiser(doc, x.action) : null;
      if (!t || !(t.el.notes || []).some(function (n) { return n.id === x.note; })) return;
      t.el.notes = t.el.notes.filter(function (n) { return n.id !== x.note; });
      t.campagne.modifie = marque(ctx);
    },
    /**
     * x = { id (point → son étude, ou essai), legende, origine? } : seulement avec l'image (route envoyerPhoto, le serveur seul
     * note le fichier Drive). Une photo dont l'élément porte déjà cette origine n'est pas ajoutée (restauration rejouée).
     */
    ajouterPhoto: function (doc, x, ctx) {
      var el = elementPhotos(doc, x.id);
      if (!el) throw Refus('Point ou essai introuvable (supprimé ou pas encore synchronisé) : la photo n’a pas été ajoutée.');
      var origine = ID_PHOTO.test(vide_(x.origine)) ? String(x.origine) : '';
      if (origine && photoPresente(el, origine)) return;
      if (el.photos.length >= MAX.photos) throw Refus(MAX.photos + ' photos au plus par point ou par essai.');
      var p = { id: ctx.id('pho'), legende: txt(x.legende, 'légende', MAX.legende), fichier: null, par: ctx.par, le: ctx.le };
      if (origine) p.origine = origine;
      el.photos.push(p);
      toucher(localiser(doc, x.id), ctx);
    },
    legenderPhoto: function (doc, x, ctx) {
      var t = photoDe(doc, x);
      t.photo.legende = txt(x.legende, 'légende', MAX.legende);
      toucher(localiser(doc, x.id), ctx);
    },
    retirerPhoto: function (doc, x, ctx) {
      var t = photoDe(doc, x);
      t.el.photos = t.el.photos.filter(function (q) { return q.id !== x.photo; });
      toucher(localiser(doc, x.id), ctx);
    },
    /**
     * x = { campagne, de, a, date (jour de Paris) } : une diffusion du dossier, écrite une fois l'impression partie. Jamais
     * renumérotée : la révision du document devient la plus avancée de la sienne et de `a` ; chaque diffusion laisse sa
     * trace ; une trace qui porte déjà ce `a` (deux diffusions concurrentes) est marquée doublon (X9 : dit dans la boîte 📚).
     */
    reviser: function (doc, x, ctx) {
      var t = exiger(doc, 'campagne', x.campagne, 'Campagne'), c = t.el;
      var de = revision(x.de, 'd’origine', true), vers = revision(x.a, 'diffusée'), j = jour(x.date, 'date de la révision');
      if (!j) throw Refus('Date de la révision manquante.');
      c.revisions = Array.isArray(c.revisions) ? c.revisions : [];
      var trace = { de: de, a: vers, date: j, par: ctx.par, le: ctx.le, op: ctx.op };
      if (c.revisions.some(function (r) { return r && r.a === vers; })) trace.doublon = true;
      if (comparerRev(vers, c.revision) >= 0) { c.revision = vers; c.revisionDate = j; }
      c.revisions.push(trace);
      c.modifie = marque(ctx);
    },
    /**
     * x = { campagnes: [normaliserIA(…)…], creeLe } (v19 iaImporter_) : chaque campagne ajoutée à la fin, avec ses points (réf.
     * P001…, statut auto), essais et critères revalidés ; identifiants dérivés de l'op et du rang ; mesures, statuts et photos
     * restent à faire sur le terrain. 20 campagnes et 500 points au plus.
     */
    importerCampagnes: function (doc, x, ctx) {
      var l = Array.isArray(x.campagnes) ? x.campagnes : [];
      if (!l.length) throw Refus('Aucune campagne dans ce JSON.');
      controlerLot(l);
      var ids = fabrique(doc, ctx, false), quand = creeLe(x.creeLe, ctx);
      l.forEach(function (o) {
        if (!objet(o)) throw Refus('Campagne illisible.');
        var c = campagneReprise(o, ids('cmp'), ctx, ids, false);
        c.creeLe = quand;
        (Array.isArray(o.points) ? o.points : []).filter(objet).forEach(function (sp, k) {
          var p = pointRepris({ titre: sp.titre, categorie: sp.categorie, contexte: sp.contexte, etude: sp.etude, essais: (Array.isArray(sp.essais) ? sp.essais : []).map(function (v) {
            return objet(v) ? { nom: v.nom, objectif: v.objectif, conditions: v.conditions, criteres: v.criteres } : v;
          }) }, ids('pt'), refSuivante(c), ctx, ids, 'Campagne ' + cite(c.nom) + ', point ' + (k + 1));
          p.creeLe = quand;
          c.points.push(p);
        });
        doc.campagnes.push(c);
      });
    },
    /**
     * x = { campagnes: [campagnes d'une sauvegarde, sans images] } : fusion v19 (fusionner) sur le document à jour du
     * serveur ; une grosse sauvegarde part en plusieurs envois (lots), chacun de 20 campagnes et 500 points au plus.
     */
    restaurer: function (doc, x, ctx) {
      var l = Array.isArray(x.campagnes) ? x.campagnes : [];
      if (!l.length) throw Refus('Aucune campagne à restaurer.');
      controlerLot(l);
      fusionner(doc, l, null, ctx);
    }
  };

  function appliquer(doc, x, ctx) {
    if (!x || !a(OPS, x.operation)) throw Refus('Opération inconnue : ' + (x && x.operation));
    var base = String(ctx.op || '').replace(/^op-/, ''), n = 0;
    if (!base) throw Refus('Identifiant de modification manquant.');
    if (!Array.isArray(doc.campagnes)) doc.campagnes = [];
    var c = { par: ctx.par, le: ctx.le, op: ctx.op, id: function (prefixe) { n++; return prefixe + '-' + base + (n > 1 ? '-' + n : ''); } };
    OPS[x.operation](doc, x, c);
    return doc;
  }

  var SUPPRESSIONS = { supprimerCampagne: 'campagne', supprimerPoint: 'point', supprimerEssai: 'essai', supprimerCritere: 'critere', supprimerAction: 'action' };
  /** Parent qu'une création exige : [type, champ de l'op]. */
  var PARENTS = { creerPoint: ['campagne', 'campagne'], dupliquerPoint: ['point', 'id'], creerEssai: ['point', 'point'], creerCritere: ['essai', 'essai'],
    creerAction: ['campagne', 'campagne'], ajouterNote: ['action', 'action'], reviser: ['campagne', 'campagne'] };
  var cle = function (v) { return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); };
  /**
   * La valeur, contrôlée comme l'écriture le fera (texte court rogné, relevé recopié), est la valeur actuelle (absente :
   * non). Sert à la valeur voulue, et à la valeur vue avant la frappe (vue = vrai ; une valeur vue invalide est comparée
   * telle quelle). Un champ objet (relevé) se compare par son JSON.
   */
  function memeValeur(type, k, v, actuelle, vue) {
    var C = CHAMPS[type];
    if (v === undefined || !C || !a(C, k)) return false;
    try { return cle(C[k](v)) === cle(actuelle); } catch (e) { return vue ? cle(v) === cle(actuelle) : false; }
  }
  /**
   * Fusion par champ (v19 apFusionEssais E:1219, trois voies, élément par élément) : vrai si l'op peut s'appliquer sur la
   * version actuelle du serveur sans écraser ce qu'un autre appareil a écrit depuis la version vue. Deux techniciens sur
   * deux points, deux essais ou deux critères ne se gênent jamais ; CONFLIT seulement sur un même champ d'un même élément.
   */
  function fusionnable(doc, x) {
    if (!x) return false;
    var op = x.operation;
    if (op === 'creerCampagne' || op === 'importerCampagnes' || op === 'restaurer') return true;   // rien d'écrasé : ajouts, fusion v19
    if (a(SUPPRESSIONS, op) || op === 'supprimerNote') return true;   // supprimé des deux côtés : il disparaît simplement
    if (a(PARENTS, op)) return est(doc, PARENTS[op][0], x[PARENTS[op][1]]);
    if (op === 'deplacerPoint') return est(doc, 'point', x.id);
    if (op === 'ajouterPhoto' || op === 'legenderPhoto' || op === 'retirerPhoto') return !!elementPhotos(doc, x.id);
    if (op !== 'modifier') return false;
    var t = localiser(doc, x.id), champs = objet(x.champs) ? x.champs : {}, cles = Object.keys(champs);
    if (!t || !cles.length) return false;
    var avant = objet(x.avant) ? x.avant : {};
    // chaque champ : inchangé sur le serveur depuis la valeur vue, ou déjà à la valeur voulue (rien ne diffère)
    return cles.every(function (k) {
      var actuelle = lire(t.el, k);
      return (a(avant, k) && memeValeur(t.type, k, avant[k], actuelle, true)) || memeValeur(t.type, k, champs[k], actuelle);
    });
  }
  /**
   * Saisie continue revenue à son point de départ (magasin, fondre) : la valeur voulue, contrôlée comme l'écriture le fera,
   * est la valeur vue avant la frappe. x = l'op (son id dit le type d'élément : un même nom de champ n'a pas le même contrôle
   * selon l'élément, statut d'un point ou d'une action). Une valeur voulue invalide n'est jamais revenue.
   */
  function revenu(k, voulue, vue, x) {
    var type = typeDe(x && x.id), C = CHAMPS[type];
    if (!C || !a(C, k)) return false;
    var v;
    try { v = C[k](voulue); } catch (e) { return false; }
    return memeValeur(type, k, vue, v, true);
  }
  /**
   * Coalescence (magasin, fondre) : deux saisies du même élément qui restent deux ops. Une mesure tapée puis le Type du
   * critère changé : fondues, la mesure serait contrôlée avec le nouveau type (« 1,6 » refusé pour un OK/NOK) et les
   * deux seraient perdues ; à part, chacune passe, et la mesure est gardée comme en v19 (updateCriterion E:5788).
   */
  function separees(xDer, x) {
    var c1 = xDer && objet(xDer.champs) ? xDer.champs : {}, c2 = x && objet(x.champs) ? x.champs : {};
    return typeDe(x && x.id) === 'critere' && a(c1, 'mesure') && a(c2, 'type');
  }
  /**
   * Op valide qui ne changerait rien au document : le serveur la sert sans écrire (ni révision, ni journal). Élément
   * déjà supprimé (par un autre appareil), note déjà retirée, point déjà à sa place (ou point / cible disparus).
   */
  function sansEffet(doc, x) {
    var op = x && x.operation;
    if (a(SUPPRESSIONS, op)) return !est(doc, SUPPRESSIONS[op], x.id);
    if (op === 'supprimerNote') { var act = trouverAction(doc, x.action); return !(act && (act.notes || []).some(function (n) { return n.id === x.note; })); }
    if (op === 'restaurer') {
      // rien de neuf (sauvegarde déjà restaurée, rejouée) : la fusion sur une copie ne change rien
      try {
        var avant = JSON.stringify(doc.campagnes || []), d = { campagnes: copie(doc.campagnes || []) };
        if (!Array.isArray(x.campagnes) || !x.campagnes.length) return false;
        controlerLot(x.campagnes);
        fusionner(d, x.campagnes, null, { par: '', le: '2000-01-01T00:00:00Z', id: function (p) { return p + '-sans-effet'; } });
        return JSON.stringify(d.campagnes) === avant;
      } catch (e) { return false; }
    }
    if (op === 'deplacerPoint') {
      var t = est(doc, 'point', x.id) ? localiser(doc, x.id) : null;
      if (!t || x.id === x.avant) return true;
      var ids = t.campagne.points.map(function (p) { return p.id; }), i = ids.indexOf(x.id), j = ids.indexOf(x.avant);
      return j < 0 || i === j - 1;
    }
    return false;
  }

  /* ---------- Journal ---------- */

  var cite = function (t, n) { return '« ' + vide_(t).replace(/\s+/g, ' ').trim().slice(0, n || 60) + ' »'; };
  var nomPoint = function (p) { return vide_(p && (p.ref || p.titre)) || '?'; };
  /** Un élément nommé pour le journal : « Campagne « FAT » », « Point P003 », « Essai 2 de P003 »… ('' si inconnu). */
  function nommer(doc, id) {
    var t = localiser(doc, id);
    if (!t) return '';
    if (t.type === 'campagne') return 'Campagne ' + cite(t.el.nom);
    if (t.type === 'point') return 'Point ' + nomPoint(t.el);
    if (t.type === 'essai') return vide_(t.el.nom || 'Essai') + ' de ' + nomPoint(t.point);
    if (t.type === 'critere') return 'Critère ' + (t.el.description ? cite(t.el.description, 40) + ' ' : '') + '(' + vide_(t.essai.nom || 'Essai') + ' de ' + nomPoint(t.point) + ')';
    return 'Action ' + cite(t.el.description, 60);
  }
  var VERDICTS = { ok: ' : ✓', nok: ' : ✗', reserve: ' : ⚠ sous réserve' };
  var DESCRIPTIONS = {
    creerCampagne: function (x) { return 'Campagne ' + cite(txt(x.nom, 'nom', 1e9) || 'Nouvelle campagne') + ' créée'; },
    modifier: function (x, doc) { return (nommer(doc, x.id) || 'Élément') + ' : ' + Object.keys(objet(x.champs) ? x.champs : {}).join(', '); },
    supprimerCampagne: function (x, doc) { var n = nommer(doc, x.id); return doc && !n ? 'Campagne déjà supprimée' : (n || 'Campagne') + ' supprimée'; },
    creerPoint: function (x, doc) { var n = nommer(doc, x.campagne); return 'Point ajouté' + (n ? ' à la c' + n.slice(1) : '') + (x.titre ? ' : ' + vide_(x.titre).slice(0, 80) : ''); },
    dupliquerPoint: function (x, doc) { return (nommer(doc, x.id) || 'Point') + ' dupliqué'; },
    supprimerPoint: function (x, doc) { var n = nommer(doc, x.id); return doc && !n ? 'Point déjà supprimé' : (n || 'Point') + ' supprimé'; },
    deplacerPoint: function (x, doc) { var c = nommer(doc, x.avant); return (nommer(doc, x.id) || 'Point') + ' déplacé' + (c ? ' avant le p' + c.slice(1) : ''); },
    creerEssai: function (x, doc) { return 'Essai ajouté' + (doc ? ' au p' + (nommer(doc, x.point) || 'Point ?').slice(1) : '') + (VERDICTS[x.verdict] || ''); },
    supprimerEssai: function (x, doc) { var n = nommer(doc, x.id); return doc && !n ? 'Essai déjà supprimé' : (n || 'Essai') + ' supprimé'; },
    creerCritere: function (x, doc) { return 'Critère ajouté' + (doc ? ' à ' + (nommer(doc, x.essai) || 'l’essai ?') : ''); },
    supprimerCritere: function (x, doc) { var n = nommer(doc, x.id); return doc && !n ? 'Critère déjà supprimé' : (n || 'Critère') + ' supprimé'; },
    creerAction: function (x) { return 'Action ajoutée au plan : ' + vide_(x.description).replace(/\s+/g, ' ').trim().slice(0, 80); },
    supprimerAction: function (x, doc) { var n = nommer(doc, x.id); return doc && !n ? 'Action déjà supprimée' : (n || 'Action') + ' supprimée'; },
    ajouterNote: function (x, doc) { return 'Note' + (doc ? ' sur l’a' + (nommer(doc, x.action) || 'Action ?').slice(1) : '') + ' : ' + vide_(x.texte).slice(0, 80); },
    supprimerNote: function (x, doc) { return 'Note supprimée' + (doc && nommer(doc, x.action) ? ' (' + nommer(doc, x.action).replace(/^A/, 'a') + ')' : ''); },
    ajouterPhoto: function (x, doc) {
      var t = doc ? localiser(doc, x.id) : null;
      return 'Photo ajoutée' + (t ? (t.type === 'point' ? ' à l’étude du point ' + nomPoint(t.el) : ' à ' + nommer(doc, x.id)) : '') + (x.legende ? ' : ' + vide_(x.legende).slice(0, 80) : '');
    },
    legenderPhoto: function (x) { return 'Légende de photo : ' + vide_(x.legende).slice(0, 80); },
    retirerPhoto: function (x, doc) { var n = doc ? nommer(doc, x.id) : ''; return 'Photo supprimée' + (n ? ' (' + n + ')' : ''); },
    importerCampagnes: function (x) {
      var l = Array.isArray(x.campagnes) ? x.campagnes : [], n = l.length;
      return n === 1 ? 'Campagne préparée avec une IA importée : ' + cite(objet(l[0]) ? l[0].nom : '') : n + ' campagnes préparées avec une IA importées';
    },
    restaurer: function (x) {
      var l = Array.isArray(x.campagnes) ? x.campagnes : [], n = l.length, p = 0;
      l.forEach(function (c) { p += objet(c) && Array.isArray(c.points) ? c.points.length : 0; });
      return 'Sauvegarde restaurée : ' + n + ' campagne' + (n > 1 ? 's' : '') + ', ' + p + ' point' + (p > 1 ? 's' : '');
    },
    reviser: function (x, doc) {
      var c = doc ? trouverCampagne(doc, x.campagne) : null, dbl = c && (c.revisions || []).some(function (r) { return r && r.a === vide_(x.a).toUpperCase(); });
      return 'Dossier diffusé en révision ' + vide_(x.a) + (x.de ? ' (après ' + vide_(x.de) + ')' : '') + (c ? ' : ' + cite(c.nom) : '') + (dbl ? ' — révision déjà diffusée' : '');
    }
  };
  /** Texte du journal (doc : version d'avant l'opération, pour nommer l'élément). */
  function decrire(x, doc) { return a(DESCRIPTIONS, x && x.operation) ? DESCRIPTIONS[x.operation](x, doc || null) : 'Modification'; }

  /* ---------- Critères (socle `regles` R:5614-5704, un seul corps de règles) ---------- */

  /**
   * Un nombre tel qu'on le tape sur une tablette française (apNum_ R:5614) : « 47,9 », « 1 250,5 », « 0.5 », éventuellement
   * suivi de son unité (« 230 V », « 12,5 m3/h »). Tout le reste est illisible plutôt que lu à moitié : « 2 à 3 », « 1/2 »,
   * « < 2 », « env. 50 » donnent NaN (« non numérique »).
   */
  function num(v) {
    if (v === null || v === undefined) return NaN;
    var s = String(v).replace(/[\s  ]+/g, '');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var m = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:[A-Za-zµμ°%ΩΩ‰][A-Za-z0-9µμ°%ΩΩ‰\/²³.]*)?$/.exec(s);
    return m ? parseFloat(m[1]) : NaN;
  }
  /** Une valeur saisie qui n'est pas un nombre (v19 nonNumerique_) : signalée au lieu d'un « En attente » muet. */
  function nonNumerique(v) { return vide_(v).trim() !== '' && isNaN(num(v)); }
  /**
   * Quatre formes (apCritForme_ R:5637) : égal ± tolérance (forme absente ou 'egal'), minimum, maximum, plage (min et max
   * des deux bornes). Un attendu écrit à la main dans la forme « égal » (« ≤ 2 », « < 2 », « >= 50 », « 2 à 4 », « [2 ; 4] »,
   * « 2..4 ») est lu sous cette forme ; bornes incluses, sauf « < » et « > ». « ± » retiré de la tolérance ; « rel » = % de
   * |cible| ; tolérance vide ou 0 : égalité stricte.
   */
  function forme(c) {
    var k = c.forme || 'egal';
    if (k === 'min') return { k: 'min', a: num(c.cible), b: NaN, e: 0, sa: false, sb: false };
    if (k === 'max') return { k: 'max', a: NaN, b: num(c.cible), e: 0, sa: false, sb: false };
    if (k === 'plage') {
      var x = num(c.cible), y = num(c.cible2);
      return { k: 'plage', a: Math.min(x, y), b: Math.max(x, y), e: 0, sa: false, sb: false };
    }
    var s = vide_(c.cible).trim();
    var m = /^(<=|>=|=<|=>|≤|≥|<|>)\s*(.*)$/.exec(s);
    if (m) {
      var v = num(m[2]), op = m[1];
      if (op === '<' || op === '<=' || op === '=<' || op === '≤') return { k: 'max', a: NaN, b: v, e: 0, sa: false, sb: op === '<' };
      return { k: 'min', a: v, b: NaN, e: 0, sa: op === '>', sb: false };
    }
    m = /^\[?\s*(.+?)(?:\s*;\s*|\s+à\s+|\s*\.\.\s*)(.+?)\s*\]?$/.exec(s);
    if (m) {
      var p = num(m[1]), q = num(m[2]);
      if (!isNaN(p) && !isNaN(q)) return { k: 'plage', a: Math.min(p, q), b: Math.max(p, q), e: 0, sa: false, sb: false };
    }
    var t = num(s), tol = num(vide_(c.tolerance).replace(/^\s*±/, ''));
    if (isNaN(tol) || tol === 0) return { k: 'egal', a: t, b: t, t: t, e: 0, sa: false, sb: false };
    var e = c.modeTolerance === 'rel' ? (Math.abs(tol) / 100) * Math.abs(t) : Math.abs(tol);
    return { k: 'egal', a: t - e, b: t + e, t: t, e: e, sa: false, sb: false };
  }
  /** Verdict automatique d'un critère mesurable (apCritVerdict_ R:5664) : 'ok', 'nok' ou 'pending' (mesure ou attendu illisible). */
  function verdict(c) {
    var f = forme(c), m = num(c.mesure), eps = 1e-9;
    if (isNaN(m)) return 'pending';
    if (f.k === 'min') { if (isNaN(f.a)) return 'pending'; return (f.sa ? m > f.a + eps : m >= f.a - eps) ? 'ok' : 'nok'; }
    if (f.k === 'max') { if (isNaN(f.b)) return 'pending'; return (f.sb ? m < f.b - eps : m <= f.b + eps) ? 'ok' : 'nok'; }
    if (isNaN(f.a) || isNaN(f.b)) return 'pending';
    return (m >= f.a - eps && m <= f.b + eps) ? 'ok' : 'nok';
  }
  /** Un nombre écrit à la française, sans zéros inutiles (apFmtNum_ R:5673) : 47,5 · 1250 · -3,2 ; 6 décimales au plus. */
  function fmtNum(x) {
    if (typeof x !== 'number' || !isFinite(x)) return '?';
    var r = Math.round(x * 1e6) / 1e6;
    return String(r).replace('.', ',');
  }
  /** La plage acceptée, lisible (apCritBornes_ R:5680) : « [47,5 ; 52,5] m³/h », « ≥ 50 m³/h », « ≤ 2 s », « = 50 V » ; vide si illisible ou binaire. */
  function bornes(c) {
    if (!c || c.type === 'binaire') return '';
    var f = forme(c), u = vide_(c.unite).trim(), su = u ? ' ' + u : '';
    if (f.k === 'min') return isNaN(f.a) ? '' : (f.sa ? '> ' : '≥ ') + fmtNum(f.a) + su;
    if (f.k === 'max') return isNaN(f.b) ? '' : (f.sb ? '< ' : '≤ ') + fmtNum(f.b) + su;
    if (isNaN(f.a) || isNaN(f.b)) return '';
    if (f.k === 'egal' && !f.e) return '= ' + fmtNum(f.a) + su;
    return '[' + fmtNum(f.a) + ' ; ' + fmtNum(f.b) + ']' + su;
  }
  /** L'attendu est saisi mais illisible (apCritAttenduIllisible_ R:5690) ; vide ou plage pas finie : en attente, pas « illisible ». */
  function attenduIllisible(c) {
    if (!c || c.type === 'binaire') return false;
    var rien = function (x) { return vide_(x).trim() === ''; };
    if (rien(c.cible) || (c.forme === 'plage' && rien(c.cible2))) return false;
    var f = forme(c);
    if (f.k === 'min') return isNaN(f.a);
    if (f.k === 'max') return isNaN(f.b);
    return isNaN(f.a) || isNaN(f.b);
  }
  /** Statut d'un critère (synCritStatut_ R:5704) : statut manuel s'il en a un, binaire ok / nok / pending, sinon le verdict. */
  function statutCritere(cr) {
    if (cr.statutManuel && cr.statutManuel !== 'auto') return cr.statutManuel;
    if (cr.type === 'binaire') return cr.mesure === 'ok' ? 'ok' : cr.mesure === 'nok' ? 'nok' : 'pending';
    return verdict(cr);
  }
  /** Statut d'un essai (synValidStatut_ R:5709) : sous réserve ; sans critère en attente ; un nok → nok ; tous ok → ok ; sinon en attente. */
  function statutEssai(v) {
    if (v.avis === 'reserve') return 'reserve';
    if (!v.criteres || !v.criteres.length) return 'pending';
    var s = v.criteres.map(statutCritere);
    if (s.some(function (x) { return x === 'nok'; })) return 'nok';
    if (s.every(function (x) { return x === 'ok'; })) return 'ok';
    return 'pending';
  }
  /** Libellé d'un statut (v19 statusLabel : un code inconnu est rendu tel quel). */
  function libelle(s) { return a(LIBELLES, s) ? LIBELLES[s] : vide_(s); }
  /** Libellé du statut d'un critère (libelleCritere_ E:5813) : l'attendu ou la mesure illisible est dit au lieu d'« En attente ». */
  function libelleCritere(c, s) {
    if (c.type !== 'binaire' && (!c.statutManuel || c.statutManuel === 'auto')) {
      if (attenduIllisible(c)) return '⚠ attendu non numérique';
      if (nonNumerique(c.mesure)) return '⚠ mesure non numérique';
    }
    return libelle(s === undefined ? statutCritere(c) : s);
  }
  /** Résumé d'un essai (resumeValidation_ E:5820) : { ok, nok, attente, texte : « N OK · N NOK[ · N en attente] » }. */
  function resumeEssai(v) {
    var s = (v.criteres || []).map(statutCritere), n = function (k) { return s.filter(function (x) { return x === k; }).length; };
    var r = { ok: n('ok'), nok: n('nok'), attente: n('pending') };
    r.texte = r.ok + ' OK · ' + r.nok + ' NOK' + (r.attente ? ' · ' + r.attente + ' en attente' : '');
    return r;
  }
  /** Ce qui était attendu, en clair (attenduTexte_ E:6907) : « OK », « minimum 50 m³/h », « de 2 à 4 s », « 50 V ± 2 % »… */
  function attenduTexte(c) {
    if (c.type === 'binaire') return 'OK';
    var u = vide_(c.unite).trim(), su = u ? ' ' + u : '', k = c.forme || 'egal';
    if (k === 'min') return 'minimum ' + (c.cible || '?') + su;
    if (k === 'max') return 'maximum ' + (c.cible || '?') + su;
    if (k === 'plage') return 'de ' + (c.cible || '?') + ' à ' + (c.cible2 || '?') + su;
    var t = vide_(c.cible).trim();
    if (!t) return '—';
    var tol = vide_(c.tolerance).trim().replace(/^±\s*/, '');
    if (!tol || num(tol) === 0) return t + su;
    return c.modeTolerance === 'rel' ? t + su + ' ± ' + tol + ' %' : t + ' ± ' + tol + su;
  }

  /* ---------- Statut d'un point : règle « prudente » (synPointExplique_ R:5736, synDateEssai_ R:5730) ---------- */

  /** Date d'essai lisible 'AAAA-MM-JJ' (comparée en texte : ni jour courant, ni fuseau), sinon ''. */
  function dateEssai(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(vide_(d).trim());
    return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? m[0] : '';
  }
  /**
   * Statut d'un point et pourquoi : { statut, motif ('' | 'force' | 'dernier' | 'rejet-apres' | 'rejet-sans-date' | 'prepares'),
   * n (essais préparés non faits, avec 'prepares'), compte (indices des essais qui comptent : la punch list) }.
   * Statut forcé : prime toujours. Aucun essai : À tester. Aucun essai daté non vide : la règle d'avant (un seul rejet
   * suffit). Sinon i = l'essai daté non vide le plus récent (à date égale, le dernier du tableau : cas connu, non traité,
   * gardé tel quel), D son verdict, « après » = les essais non datés non vides placés après i, plus tout essai non daté non
   * vide rejeté : D rejeté → rejeté ; un « après » rejeté → rejeté ; D en attente ou un autre essai préparé → En cours (À
   * tester si aucun essai n'a de verdict) ; sinon sous réserve si D ou un « après » l'est, sinon validé.
   */
  function statutPoint(p) {
    var vs = (p && p.essais) || [], tous = vs.map(function (v, i) { return i; });
    if (FORCES.indexOf(p && p.statut) >= 0) return { statut: p.statut, motif: 'force', compte: tous };
    if (!vs.length) return { statut: 'todo', motif: '', compte: tous };
    var vd = vs.map(statutEssai);
    var rien = vs.map(function (v) { return !(v.avis === 'reserve' || (v.criteres && v.criteres.length)); });
    var datee = vs.map(function (v) { return dateEssai(v && v.date) !== ''; });
    var i = -1, bd = '';
    vs.forEach(function (v, k) { if (datee[k] && !rien[k] && dateEssai(v.date) >= bd) { bd = dateEssai(v.date); i = k; } });
    if (i < 0) {   // aucun essai daté non vide : la règle d'avant
      var r = { compte: tous, motif: '' };
      if (vd.some(function (x) { return x === 'nok'; })) r.statut = 'nok';
      else if (vd.every(function (x) { return x === 'ok' || x === 'reserve'; })) r.statut = vd.indexOf('reserve') >= 0 ? 'reserve' : 'ok';
      else r.statut = vd.some(function (x) { return x !== 'pending'; }) ? 'wip' : 'todo';
      return r;
    }
    var apres = [], prepares = [], compte = [i];
    vs.forEach(function (v, k) {
      if (!datee[k] && !rien[k] && (k > i || vd[k] === 'nok')) apres.push(k);
      if (vd[k] === 'pending' && !rien[k]) prepares.push(k);
    });
    tous.forEach(function (k) { if (k === i || apres.indexOf(k) >= 0 || prepares.indexOf(k) >= 0) { if (compte.indexOf(k) < 0) compte.push(k); } });
    compte.sort(function (x, y) { return x - y; });
    var D = vd[i];
    if (D === 'nok') return { statut: 'nok', motif: 'dernier', compte: compte };
    if (apres.some(function (k) { return vd[k] === 'nok'; })) return { statut: 'nok', motif: apres.some(function (k) { return k > i && vd[k] === 'nok'; }) ? 'rejet-apres' : 'rejet-sans-date', compte: compte };
    if (D === 'pending' || prepares.length) return { statut: vd.every(function (x) { return x === 'pending'; }) ? 'todo' : 'wip', motif: 'prepares', n: prepares.length, compte: compte };
    return { statut: D === 'reserve' || apres.some(function (k) { return vd[k] === 'reserve'; }) ? 'reserve' : 'ok', motif: 'dernier', compte: compte };
  }
  /** Statut effectif d'un point (synPointStatut_). */
  function statutEffectif(p) { return statutPoint(p).statut; }
  /** Pourquoi le statut du point n'est pas le verdict qu'on vient de poser (pcNoteTexte_ E:5348) ; '' si rien à dire. */
  function noteVerdict(p, verdictPose) {
    var ex = statutPoint(p);
    if (ex.statut === verdictPose) return '';
    if (ex.motif === 'force') return 'Statut forcé : passe le Statut du point sur Auto pour que l’essai compte';
    if (ex.motif === 'rejet-apres') return 'Rejeté : un essai saisi après est rejeté';
    if (ex.motif === 'rejet-sans-date') return 'Rejeté : un essai rejeté n’a pas de date (date cet essai rejeté ou supprime-le : le dernier essai daté décide alors)';
    if (ex.motif === 'prepares' && ex.statut === 'wip') return 'En cours · il reste ' + ex.n + (ex.n > 1 ? ' essais préparés' : ' essai préparé') + ' à faire';
    return '';
  }

  /* ---------- Tableau de bord ---------- */

  /**
   * Compte des points par statut effectif (v19 renderDashboard E:5196) : { ok, nok, wip, todo, draft, reserve, observation,
   * total, enCours (wip + todo + draft : « N en cours » de la progression) }. Sert aussi aux puces de filtre.
   */
  function progression(campagne) {
    var s = { ok: 0, nok: 0, wip: 0, todo: 0, draft: 0, reserve: 0, observation: 0 };
    var ps = (campagne && campagne.points) || [];
    ps.forEach(function (p) { var k = statutEffectif(p); s[k] = (s[k] || 0) + 1; });
    s.total = ps.length;
    s.enCours = s.wip + s.todo + s.draft;
    return s;
  }
  /** Nombre affiché sur chaque puce (« · N » si N > 0, jamais sur « Tous ») : { cle: n }. */
  function compteFiltres(campagne) {
    var s = progression(campagne), r = {};
    FILTRES.forEach(function (f) { r[f.cle] = f.cle === 'all' ? s.total : (s[f.cle] || 0); });
    return r;
  }
  /** Points d'un filtre de statut (« all » : tous), dans l'ordre de la campagne. */
  function filtrer(points, filtre) {
    var l = points || [];
    return !filtre || filtre === 'all' ? l.slice() : l.filter(function (p) { return statutEffectif(p) === filtre; });
  }
  /** Catégories de toutes les campagnes, sans doublon, triées (v19 collectCategories E:5554 : la liste des suggestions). */
  function categories(doc) {
    var s = {};
    ((doc && doc.campagnes) || []).forEach(function (c) { ((c && c.points) || []).forEach(function (p) { if (p.categorie) s[p.categorie] = true; }); });
    return Object.keys(s).sort();
  }

  /* ---------- Hors du module : Ma journée, Cockpit, projets qui dorment ---------- */

  /**
   * Mesure du document (synMesurerEssais_ R:5831) : { campagnes, points, ok, nok, reserve, atester (todo + draft),
   * encours (wip), reprendre: [{ campagne (nom), ref, titre, statut nok | reserve, cmp, point }] } ; observation non
   * comptée. Document illisible (null) : { erreur } seul, jamais une mesure à zéro (L1-AT-13).
   */
  function mesurer(doc, erreur) {
    if (!doc) return { erreur: erreur ? String(erreur) : 'lecture impossible' };
    var m = { campagnes: 0, points: 0, ok: 0, nok: 0, reserve: 0, atester: 0, encours: 0, reprendre: [] };
    (doc.campagnes || []).forEach(function (c) {
      if (!objet(c)) return;
      m.campagnes++;
      (c.points || []).forEach(function (p) {
        m.points++;
        var s = statutEffectif(p);
        var r = function () { m.reprendre.push({ campagne: vide_(c.nom), ref: vide_(p.ref), titre: vide_(p.titre), statut: s, cmp: c.id, point: p.id }); };
        if (s === 'ok') m.ok++;
        else if (s === 'nok') { m.nok++; r(); }
        else if (s === 'reserve') { m.reserve++; r(); }
        else if (s === 'wip') m.encours++;
        else if (s === 'todo' || s === 'draft') m.atester++;
      });
    });
    return m;
  }
  /**
   * Lignes « Sous réserve » de Ma journée et du Cockpit (apJourneeModele R:5886) : un point dont le statut EFFECTIF est
   * « sous réserve » ; un rejeté n'y est jamais (L1-AT-96). quand = nom de la campagne, rang 5 ; campagne et point (ids)
   * pour mener au point.
   */
  function lignesJournee(doc) {
    var m = mesurer(doc);
    if (m.erreur) return [];
    return m.reprendre.filter(function (x) { return x.statut === 'reserve'; }).map(function (x) {
      return { type: 'essai', etiquette: 'Sous réserve', quoi: (x.ref ? x.ref + ' ' : '') + x.titre, qui: '', quand: x.campagne, rang: 5, ordre: 0, campagne: x.cmp, point: x.point };
    });
  }
  /** Dernière écriture connue dans le document (ISO), ou '' : pour « 💤 Projets qui dorment » (v19 : tous modules, A18). */
  function derniereActivite(doc) {
    if (!doc) return '';
    var max = doc.modifie && doc.modifie.le ? String(doc.modifie.le) : '';
    var voir = function (v) { v = vide_(v); if (v > max) max = v; };
    var traces = function (o) { if (o) { voir(o.cree && o.cree.le); voir(o.modifie && o.modifie.le); } };
    var photos = function (l) { (l || []).forEach(function (ph) { voir(ph && ph.le); }); };
    (doc.campagnes || []).forEach(function (c) {
      if (!objet(c)) return;
      traces(c);
      (c.points || []).forEach(function (p) {
        traces(p);
        photos((p.etude || {}).photos);
        (p.essais || []).forEach(function (v) { traces(v); photos(v.photos); });
      });
    });
    return max;
  }

  /* ---------- Ce qui reste à lever : punch list, export du plan d'actions (E5) ---------- */

  /**
   * Ce qui reste à lever sur un point (v19 punchDetails_ E:5931) : seuls les essais qui COMPTENT pour son statut (un rejet
   * dépassé n'est plus « à lever », L1-AT-94). → [{ genre: 'reserve' | 'critere' | 'conclusion', essai, texte }] ; le
   * document met « <b>essai</b> — texte » (ou « <i>Conclusion :</i> texte ») ; liste vide : « — ».
   *   reserve : « accepté sous réserve : <motif | motif non précisé> » ;
   *   critere : « <description | critère> : NOK » (binaire) ou « … : mesuré 2,6 s, accepté ≤ 2 s » (unité ajoutée si la
   *             mesure n'en porte pas ; attendu : les bornes, sinon l'attendu en clair).
   */
  function punchDetails(p) {
    var l = [], compte = statutPoint(p).compte || [];
    ((p && p.essais) || []).forEach(function (v, k) {
      if (compte.indexOf(k) < 0) return;
      var nom = vide_(v.nom) || 'Essai';
      if (statutEssai(v) === 'reserve') l.push({ genre: 'reserve', essai: nom, texte: 'accepté sous réserve : ' + (vide_(v.motif).trim() ? vide_(v.motif) : 'motif non précisé') });
      (v.criteres || []).forEach(function (c) {
        if (statutCritere(c) !== 'nok') return;
        var bin = c.type === 'binaire', u = bin ? '' : vide_(c.unite).trim(), m = vide_(c.mesure);
        l.push({ genre: 'critere', essai: nom, texte: (vide_(c.description) || 'critère') + ' : ' +
          (bin ? 'NOK' : 'mesuré ' + (m || '?') + (u && !/[a-zA-Zµ°%Ω]/.test(m) ? ' ' + u : '') + ', accepté ' + (bornes(c) || attenduTexte(c))) });
      });
    });
    if (p && vide_(p.conclusion).trim()) l.push({ genre: 'conclusion', essai: '', texte: vide_(p.conclusion).trim() });
    return l;
  }
  /**
   * Modèle de la punch list d'une campagne (v19 punchListHtml_ E:5947), par statut EFFECTIF : { nom, client, machine, site,
   * revision, total, nok, reserve, observation (points : { ref, titre, categorie, details }), ouverts (réf. des points
   * à tester, en cours ou brouillons : « pas encore tranchés »), actions (actions non faites : { description, responsable,
   * echeance, notes: [textes] }) }.
   */
  function punchModele(c) {
    var pts = (c && c.points) || [], r = { nom: vide_(c && c.nom), client: vide_(c && c.client), machine: vide_(c && c.machine), site: vide_(c && c.site),
      revision: vide_(c && c.revision), total: pts.length, nok: [], reserve: [], observation: [], ouverts: [], actions: [] };
    pts.forEach(function (p) {
      var s = statutEffectif(p), o = { ref: vide_(p.ref), titre: vide_(p.titre), categorie: vide_(p.categorie), details: punchDetails(p) };
      if (s === 'nok' || s === 'reserve' || s === 'observation') r[s].push(o);
      else if (s === 'todo' || s === 'wip' || s === 'draft') r.ouverts.push(o.ref);
    });
    r.actions = ((c && c.actions) || []).filter(function (x) { return x && x.statut !== 'fait'; }).map(function (x) {
      return { description: vide_(x.description), responsable: vide_(x.responsable), echeance: vide_(x.echeance), notes: (x.notes || []).map(function (n) { return vide_(n && n.texte); }) };
    });
    return r;
  }
  /**
   * Nom du projet porté par l'export (v19 exportActionPlan E:2716) : le nom du projet v2, sauf un nom technique « _… » ;
   * sinon le nom de la campagne normalisé pour le Suivi chantier (sans accents, MAJUSCULES, sans apostrophes ni
   * guillemets, autre signe → espace) ; « ESSAIS » sans nom.
   */
  function projetExport(c, nomProjet) {
    var p = vide_(nomProjet).trim();
    if (p && p.charAt(0) !== '_') return { nom: p, existe: true };
    var n = (vide_(c && c.nom) || 'ESSAIS').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      .replace(/['"`]/g, '').replace(/[^A-Z0-9 \-_]/g, ' ').replace(/\s+/g, ' ').trim();
    return { nom: n, existe: false };
  }
  /**
   * ⬇ Export JSON du plan d'actions, au format v19 EXACT (exportActionPlan E:2708 : l'état du Suivi Chantier v19, lu par sa
   * « 📂 Importer une sauvegarde », A14) : { items, projects: [p], crCounters: { p: 0 }, crLabels, activeProject: p }.
   * Statut v2 « fait » → done, sinon todo (v19 : statut du Chantier gardé, autre valeur → todo). null si le plan est vide.
   */
  function exportPlan(c, nomProjet) {
    var acts = (c && c.actions) || [];
    if (!acts.length) return null;
    var pr = projetExport(c, nomProjet), p = pr.nom, cr = {}, lab = {};
    cr[p] = 0;
    if (!pr.existe) lab[p] = p;
    return {
      items: acts.map(function (x) {
        return { id: x.id, project: p, type: 'action', description: vide_(x.description), responsible: vide_(x.responsable), deadline: vide_(x.echeance),
          status: x.statut === 'fait' ? 'done' : 'todo',
          notes: (x.notes || []).map(function (n) { return { id: n.id, text: vide_(n.texte), createdAt: n.creeLe, isNew: false, reply: null }; }),
          createdAt: x.creeLe, isNew: false, completedAt: x.termineLe || null };
      }),
      projects: [p], crCounters: cr, crLabels: lab, activeProject: p
    };
  }

  /* ---------- Jours (R13 : la v19 telle quelle) ---------- */

  /** Jour local de l'appareil 'AAAA-MM-JJ' (v19 jourLocalISO_ : un essai, le verdict rapide). */
  function jourLocal(d) {
    var x = d ? new Date(d) : new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate());
  }
  /**
   * Jour de Paris 'AAAA-MM-JJ' d'un instant (Date, ms ou ISO ; rien : maintenant) (v19 todayISO = SUITE.jourLocal : la
   * révision du dossier, les noms de fichiers). Calcul pur, sans Intl : heure d'été de l'Union européenne, du dernier
   * dimanche de mars au dernier dimanche d'octobre, 1 h UTC.
   */
  function jourParis(d) {
    var t = d instanceof Date ? d.getTime() : typeof d === 'number' ? d : d ? Date.parse(d) : Date.now();
    if (isNaN(t)) return '';
    var an = new Date(t).getUTCFullYear();
    var dernierDimanche = function (mois) { var x = new Date(Date.UTC(an, mois + 1, 0, 1)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x.getTime(); };
    var ete = t >= dernierDimanche(2) && t < dernierDimanche(9);
    return new Date(t + (ete ? 2 : 1) * 3600000).toISOString().slice(0, 10);
  }

  /* ---------- Noms de fichiers (v19 tels quels) ---------- */

  /**
   * Dossier complet déposé (v19 nomDossierDepot_ E:6000) : « essais-<nom, blancs → -, 40 car.>-rev<X>-<jour> », jour de
   * l'appareil (v19 ArchiveCR.jour) ; même révision et même jour → même nom, le dépôt remplace (A11). Le serveur remplace
   * les caractères interdits par Drive.
   */
  function nomDossier(c, jour) { return nomDepot(c && c.nom, c && c.revision, jour); }
  /**
   * Le même nom, à partir du nom de campagne et de la révision IMPRIMÉS (R3 : jamais ceux du document au moment de
   * l'envoi) : le serveur le recalcule ainsi au dépôt. Sans révision diffusée : « revA » (A12, v19 tel quel).
   */
  function nomDepot(nomCampagne, revision, jour) {
    return 'essais-' + String(nomCampagne || 'campagne').trim().replace(/\s+/g, '-').slice(0, 40) + '-rev' + (revision || 'A') + '-' + (jour || jourLocal());
  }

  /* ---------- Récapitulatif du matériel du dossier (v19 decouperMateriel_ / materielCampagne_ E:6081-6125) ---------- */

  /**
   * Le champ « Matériel / instrumentation » d'un point, découpé : aux retours à la ligne, aux « ; », aux « • » et aux
   * virgules — pas celles d'un nombre (0,5 bar) ni celles entre parenthèses ou crochets (réf. 12, étalonné 2025) ; puces,
   * numéros (« 1. », « 2) »), points finaux et « etc » retirés.
   */
  function decouperMateriel(texte) {
    var s = vide_(texte), morceaux = [], cur = '', prof = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '(' || ch === '[') prof++;
      else if ((ch === ')' || ch === ']') && prof > 0) prof--;
      var virgule = ch === ',' && prof === 0 && !(/\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || ''));
      if (ch === '\n' || ch === '\r' || ch === ';' || ch === '•' || virgule) { morceaux.push(cur); cur = ''; }
      else cur += ch;
    }
    morceaux.push(cur);
    return morceaux
      .map(function (m) { return m.replace(/^\s*(?:[-–—*·+]+\s*|\d+[.)]\s+)/, '').replace(/\s+/g, ' ').replace(/[\s.…]+$/, '').trim(); })
      .filter(function (m) { return m && !/^(etc|et cetera)$/i.test(m); });
  }
  /**
   * Le matériel d'une campagne → [{ nom, points: ['P001', …] }], par ordre alphabétique (français, sans casse ni accents) ;
   * deux écritures du même matériel (accents, casse, ponctuation) ne font qu'une ligne, au nom de la première, 1re lettre
   * en majuscule.
   */
  function materiel(c) {
    var parCle = {}, ordre = [];
    ((c && c.points) || []).forEach(function (p) {
      decouperMateriel((p.etude || {}).materiel).forEach(function (nom) {
        var cle = nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        if (!cle) return;
        if (!a(parCle, cle)) { parCle[cle] = { nom: nom.charAt(0).toUpperCase() + nom.slice(1), points: [] }; ordre.push(cle); }
        var e = parCle[cle], ref = p.ref || p.titre || '?';
        if (e.points.indexOf(ref) < 0) e.points.push(ref);
      });
    });
    return ordre.map(function (k) { return parCle[k]; }).sort(function (x, y) { return x.nom.localeCompare(y.nom, 'fr', { sensitivity: 'base' }); });
  }
  /** ⬇ Export JSON du plan d'actions (v19 E:2758) : « plan-actions-<nom, hors [a-zA-Z0-9] → -> -<jour de Paris>.json ». */
  function nomPlanActions(c, jour) {
    return 'plan-actions-' + String((c && c.nom) || '').replace(/[^a-zA-Z0-9]/g, '-') + '-' + (jour || jourParis()) + '.json';
  }

  /* ---------- Campagne préparée avec une IA (v19 iaLireCampagnes_ E:2536, iaNormaliserCampagne_ E:2491, iaApercu_ E:2578) ---------- */

  /** « sens » facultatif d'un critère mesurable (v19 IA_SENS) → forme de critère ; « <= » et « >= » lus comme « ≤ » et « ≥ ». */
  var IA_SENS = { '=': 'egal', '≤': 'max', '<=': 'max', '≥': 'min', '>=': 'min', 'entre': 'plage' };
  var iaTexte = function (v) { return v === undefined || v === null ? '' : String(v); };
  var iaNombre = function (v) { return iaTexte(v).replace(',', '.').trim(); };
  /** Texte de l'IA borné à la longueur que la règle accepte (la v19 n'avait pas de borne : rien n'est refusé, le surplus est coupé). */
  var borne = function (v, max) { var t = iaTexte(v); return t.length > max ? t.slice(0, max) : t; };
  /**
   * Une campagne telle que l'IA l'écrit (noms anglais du prompt ; nom, titre, categorie, contexte, auteur tolérés ; champs de
   * l'étude aussi au niveau du point, A16) → une campagne telle que le module la crée (champs v2, sans identifiants : l'op
   * importerCampagnes les dérive). Défauts v19 : « Campagne préparée », « Point N », « Essai N » ; réf. P00N ; cible et
   * tolérance « 0,5 » → « 0.5 » ; sens inconnu lu « = » et compté (sensInconnus, non énumérable : il n'entre pas dans l'op).
   */
  function normaliserIA(src) {
    if (!objet(src)) throw new Error('Campagne illisible.');
    var c = { nom: borne(iaTexte(src.name || src.nom).trim(), MAX.nom) || 'Campagne préparée', client: borne(src.client, MAX.court),
      machine: borne(src.machine, MAX.court), site: borne(src.site, MAX.court), auteur: borne(src.author || src.auteur, MAX.court),
      introduction: borne(src.introduction, MAX.texte), references: borne(src.references, MAX.texte), points: [] };
    var sensInconnus = 0;
    (Array.isArray(src.points) ? src.points : []).forEach(function (sp, i) {
      if (!objet(sp)) return;
      var pre = objet(sp.preliminary) ? sp.preliminary : {}, n = String(c.points.length + 1);
      while (n.length < 3) n = '0' + n;
      var p = { ref: 'P' + n, titre: borne(iaTexte(sp.title || sp.titre).trim(), MAX.nom) || ('Point ' + (i + 1)),
        categorie: borne(sp.category || sp.categorie, MAX.court), contexte: borne(sp.context || sp.contexte, MAX.contexte),
        etude: { objectif: borne(pre.objective || sp.objective, MAX.texte), protocole: borne(pre.protocol || sp.protocol, MAX.texte),
          materiel: borne(pre.equipment || sp.equipment, MAX.texte), hypotheses: borne(pre.hypothesis || sp.hypothesis, MAX.texte) },
        essais: [] };
      (Array.isArray(sp.validations) ? sp.validations : []).forEach(function (sv, j) {
        if (!objet(sv)) return;
        var v = { nom: borne(iaTexte(sv.name || sv.nom).trim(), MAX.nom) || ('Essai ' + (j + 1)), objectif: borne(sv.objective, MAX.texte),
          conditions: borne(sv.conditions, MAX.texte), criteres: [] };
        (Array.isArray(sv.criteria) ? sv.criteria : []).forEach(function (sc) {
          if (!objet(sc)) return;
          var bin = sc.type === 'binary';
          var cr = { type: bin ? 'binaire' : 'mesurable', description: borne(sc.description, MAX.critere), forme: 'egal',
            cible: bin ? '' : borne(iaNombre(sc.target), MAX.valeur), tolerance: bin ? '' : borne(iaNombre(sc.tolerance), MAX.valeur),
            modeTolerance: sc.toleranceMode === 'rel' ? 'rel' : 'abs', unite: bin ? '' : borne(sc.unit, MAX.unite) };
          var sens = bin ? '' : iaTexte(sc.sens).trim().toLowerCase();
          var kind = !sens ? 'egal' : (a(IA_SENS, sens) ? IA_SENS[sens] : null);
          if (kind === null) sensInconnus++;
          else if (kind !== 'egal') { cr.forme = kind; if (kind === 'plage') cr.cible2 = borne(iaNombre(sc.target2), MAX.valeur); }
          v.criteres.push(cr);
        });
        p.essais.push(v);
      });
      c.points.push(p);
    });
    Object.defineProperty(c, 'sensInconnus', { value: sensInconnus });
    return c;
  }
  /** Le texte collé → les campagnes qu'il contient (balises ```json tolérées), textes d'erreur v19 mot pour mot. */
  function lireIA(texte) {
    var t = String(texte || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    if (!t) throw new Error('Rien à importer : colle la réponse de l’IA.');
    var d;
    try { d = JSON.parse(t); } catch (e) { throw new Error('JSON invalide : ' + (e && e.message ? e.message : e) + '. Colle la réponse telle quelle, sans texte autour.'); }
    var liste = [];
    if (Array.isArray(d)) liste = d;
    else if (d && d.campaign) liste = [d.campaign];
    else if (d && d.campaigns) liste = Array.isArray(d.campaigns) ? d.campaigns : Object.keys(d.campaigns).map(function (k) { return d.campaigns[k]; });
    else if (d && Array.isArray(d.points)) liste = [d];
    else throw new Error('Format non reconnu : il faut { "campaign": {...} } ou { "campaigns": [...] }.');
    if (!liste.length) throw new Error('Aucune campagne dans ce JSON.');
    return liste.map(normaliserIA);
  }
  /**
   * Aperçu (v19 iaApercu_) : par campagne { nom, points, essais, criteres, sans (points sans essai, ou dont UN essai n'a pas
   * de critère : A16), sensInconnus }.
   */
  function apercuIA(liste) {
    return (liste || []).map(function (c) {
      var ps = c.points || [];
      return { nom: c.nom, points: ps.length,
        essais: ps.reduce(function (n, p) { return n + p.essais.length; }, 0),
        criteres: ps.reduce(function (n, p) { return n + p.essais.reduce(function (m, v) { return m + v.criteres.length; }, 0); }, 0),
        sans: ps.filter(function (p) { return !p.essais.length || p.essais.some(function (v) { return !v.criteres.length; }); }).length,
        sensInconnus: c.sensInconnus || 0 };
    });
  }

  /* ---------- Textes de la restauration (v19 E:2361, texteValidations_ E:2309) ---------- */

  var s_ = function (n) { return n > 1 ? 's' : ''; };
  /**
   * La question posée avant d'importer une sauvegarde (v19 E:2361 mot pour mot, avec la phrase « par projet ») ; absents :
   * noms des projets de la sauvegarde introuvables ici (archivés, affaire close), dont les campagnes vont dans le projet
   * ouvert (Q18 : la v19 les rangeait dans « _NON-CLASSE ») ; ouvert : nom du projet ouvert.
   */
  function texteRestauration(nCampagnes, nPoints, nImages, absents, ouvert) {
    var t = 'Importer cette sauvegarde ?\n\n• ' + nCampagnes + ' campagne' + s_(nCampagnes) + '\n• ' + nPoints + ' point' + s_(nPoints) + ' d\'essai\n• ' +
      nImages + ' image' + s_(nImages) + ' intégrée' + s_(nImages) + '\n\nL\'import fusionne avec les données actuelles (le statut le plus avancé gagne, jamais d\'écrasement d\'un point déjà validé/rejeté). Un essai de validation déjà présent garde sa version la plus récente (ses photos prises ici sont gardées dans tous les cas) ; ceux remplacés et ceux de la sauvegarde non repris seront listés.' +
      '\n\nChaque campagne, et ses photos, retourne dans le projet de la campagne (pas forcément le projet ouvert).';
    var n = (absents || []).length;
    if (n) t += '\n\n' + (n > 1 ? 'Projets introuvables' : 'Projet introuvable') + ' ici (archivé' + s_(n) + ', ou affaire close) : ' + absents.map(function (p) { return '« ' + p + ' »'; }).join(', ') +
      '. ' + (n > 1 ? 'Leurs' : 'Ses') + ' campagnes vont dans le projet ouvert, « ' + ouvert + ' ».';
    return t;
  }
  /**
   * Ce que la fusion a fait des essais déjà présents (v19 texteValidations_ mot pour mot, 25 lignes au plus par liste) ; '' s'il
   * n'y a rien à dire. La phrase v19 sur « 🕓 Historique des versions » n'est pas dite tant que ce geste est reporté (elle dirait faux).
   */
  function texteValidations(r) {
    var MAXL = 25;
    var lister = function (l) { return l.slice(0, MAXL).map(function (x) { return '  – ' + (x.ou ? x.ou + ' › ' : '') + x.essai; }).join('\n') + (l.length > MAXL ? '\n  … et ' + (l.length - MAXL) + ' autre' + s_(l.length - MAXL) : ''); };
    var rem = (r && r.remplacees) || [], non = (r && r.nonReprises) || [], t = '';
    var garde = function (x) {
      return (x.photosGardees ? ' — gardé de cet appareil : ' + x.photosGardees + ' photo' + s_(x.photosGardees) + ' absente' + s_(x.photosGardees) + ' de la sauvegarde, ajoutée' + s_(x.photosGardees) + ' à la suite'
        : ' — aucune photo propre à cet appareil') + ' ; ' + (x.criteresRemplaces ? 'ses critères et mesures propres sont REMPLACÉS par ceux de la sauvegarde (ses autres champs aussi)' : 'critères identiques, ses autres champs remplacés par ceux de la sauvegarde');
    };
    var listerRem = function (l) { return l.slice(0, MAXL).map(function (x) { return '  – ' + (x.ou ? x.ou + ' › ' : '') + x.essai + garde(x); }).join('\n') + (l.length > MAXL ? '\n  … et ' + (l.length - MAXL) + ' autre' + s_(l.length - MAXL) : ''); };
    if (rem.length) t += rem.length + ' essai' + s_(rem.length) + ' de validation remplacé' + s_(rem.length) + ' par la version PLUS RÉCENTE de la sauvegarde (aucune photo perdue) :\n' + listerRem(rem) + '\n\n';
    if (non.length) t += non.length + ' essai' + s_(non.length) + ' de validation de la sauvegarde NON repris — la version de cet appareil est plus récente, de même date ou sans date : elle est gardée :\n' + lister(non) + '\n\n';
    return t ? 'Restauration — essais de validation déjà présents, comparés un par un :\n\n' + t + 'Le fichier de sauvegarde n\'est pas modifié : les versions non reprises s\'y relisent.' : '';
  }

  return {
    STATUTS: STATUTS, LIBELLES: LIBELLES, OPTIONS_STATUT: OPTIONS_STATUT, FILTRES: FILTRES, MAX: MAX,
    CHAMPS: (function () { var r = {}; Object.keys(CHAMPS).forEach(function (t) { r[t] = Object.keys(CHAMPS[t]); }); return r; })(),
    OPERATIONS: Object.keys(OPS),
    vide: vide, appliquer: appliquer, fusionnable: fusionnable, revenu: revenu, separees: separees, sansEffet: sansEffet, decrire: decrire,
    typeDe: typeDe, localiser: localiser, trouverCampagne: trouverCampagne, trouverPoint: trouverPoint, trouverEssai: trouverEssai,
    trouverCritere: trouverCritere, trouverAction: trouverAction, trouverPhoto: trouverPhoto, elementPhotos: elementPhotos,
    photosDe: photosDe, photoPresente: photoPresente, photoCopiee: photoCopiee,
    refSuivante: refSuivante, revSuivante: revSuivante, comparerRev: comparerRev, revisionsEnDouble: revisionsEnDouble, jourLocal: jourLocal, jourParis: jourParis,
    nomDossier: nomDossier, nomDepot: nomDepot, nomPlanActions: nomPlanActions, decouperMateriel: decouperMateriel, materiel: materiel,
    num: num, nonNumerique: nonNumerique, forme: forme, verdict: verdict, fmtNum: fmtNum, bornes: bornes, attenduIllisible: attenduIllisible,
    statutCritere: statutCritere, statutEssai: statutEssai, libelle: libelle, libelleCritere: libelleCritere, resumeEssai: resumeEssai,
    attenduTexte: attenduTexte, dateEssai: dateEssai, statutPoint: statutPoint, statutEffectif: statutEffectif, noteVerdict: noteVerdict,
    progression: progression, compteFiltres: compteFiltres, filtrer: filtrer, categories: categories,
    mesurer: mesurer, lignesJournee: lignesJournee, derniereActivite: derniereActivite,
    punchDetails: punchDetails, punchModele: punchModele, projetExport: projetExport, exportPlan: exportPlan,
    LOT: LOT, IA_SENS: IA_SENS, lireIA: lireIA, normaliserIA: normaliserIA, apercuIA: apercuIA, controlerLot: controlerLot, lots: lots,
    fusionner: fusionner, texteRestauration: texteRestauration, texteValidations: texteValidations
  };
})();
