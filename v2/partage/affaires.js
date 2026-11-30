/* Règles des affaires : UN SEUL code, exécuté à l'identique par le serveur (copié en .gs à la construction) et par le
   navigateur (projection hors ligne, formulaires). Aucune dépendance : ni Apps Script, ni DOM.
   Reprises de la v19 :
   - code d'affaire : AFFAIRE.code et refus() (M_AT.gs, bloc § 2.1 / § 2.2) ;
   - nom d'un nouveau projet : prjNomRefus, prjCleNom, prjNomNouveau, prjDoublonTexte (AT_Charpente.html) ;
   - nom proposé pour le projet d'un nouveau chantier : chNomPropose_ (AT_Affaires.html). */
var AFFAIRES_ = (function () {
  function Refus(message) { var e = new Error(message); e.saisie = true; return e; }

  /** Code d'affaire normalisé (v19 AFFAIRE.code) : sans accents, majuscules, [A-Z0-9.-], tirets fusionnés, 40 caractères. */
  function code(s) {
    return String(s === undefined || s === null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9.-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[.-]+|[.-]+$/g, '')
      .slice(0, 40)
      .replace(/[.-]+$/g, '');
  }
  /** '' si le code (déjà normalisé) est accepté, sinon le motif (v19 refus()). */
  function refusCode(c) {
    var s = String(c === undefined || c === null ? '' : c);
    if (s === '') return 'code d\'affaire vide';
    if (s !== code(s)) return 'code d\'affaire non normalisé (code retenu : ' + (code(s) || 'vide') + ')';
    if (s === 'SANS-AFFAIRE' || s === 'DEFAUT') return 'code ' + s + ' réservé';
    if (s.indexOf('ZZ-') === 0) return 'code commençant par ZZ- réservé (archivage d\'AutoTerrain)';
    return '';
  }

  var NOM_MAX = 80, INTERDITS = '/\\:*?"<>|';
  /** '' si `nom` peut nommer un NOUVEAU projet ; sinon la raison, qui cite le caractère refusé (v19 prjNomRefus). */
  function refusNomProjet(nom) {
    var s = String(nom === undefined || nom === null ? '' : nom).trim();
    if (!s) return 'Nom de projet vide.';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (INTERDITS.indexOf(c) >= 0)
        return 'Nom de projet refusé : le caractère « ' + c + ' » n’est pas permis (le nom sert de nom de dossier dans le Drive). ' +
          'Caractères refusés : / \\ : * ? " < > |.';
      if (c < ' ' || c === '\u007f') return 'Nom de projet refusé : il contient un caractère de contrôle (saut de ligne, tabulation…).';
    }
    if (s.length > NOM_MAX) return 'Nom de projet refusé : ' + s.length + ' caractères, ' + NOM_MAX + ' au plus.';
    if (/^zz-/i.test(s)) return 'Nom de projet refusé : « zz- » en tête est réservé aux projets archivés.';
    if (s.charAt(0) === '_') return 'Nom de projet refusé : « _ » en tête est réservé aux noms techniques (_TOUS, _META, _NON-CLASSE).';
    if (s.toUpperCase() === 'DEFAUT') return 'Nom de projet refusé : « DEFAUT » est réservé (projet de secours de l’application).';
    return '';
  }
  /** Clé de doublon (v19 prjCleNom) : casse, accents et espaces ignorés — « Poste  élec » = « POSTE ELEC ». */
  function cleNom(nom) {
    return String(nom || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s ]+/g, '');
  }
  /** Nom d'un projet à créer : espaces réduits, en capitales (v19 prjNomNouveau). */
  function nomProjet(saisie) { return String(saisie === undefined || saisie === null ? '' : saisie).trim().replace(/[\s ]+/g, ' ').toUpperCase(); }

  function etListe(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1]; }
  /** Refus d'un doublon qui dit ce qui coïncide (v19 prjDoublonTexte). */
  function doublonTexte(saisie, existant) {
    var a = String(saisie || ''), b = String(existant || '');
    var sansAcc = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var sansEsp = function (s) { return s.replace(/[\s ]+/g, ''); };
    var en = [];
    if (sansEsp(sansAcc(a)) !== sansEsp(sansAcc(b))) en.push('la casse (majuscules)');
    if (sansEsp(a.toLowerCase()) !== sansEsp(b.toLowerCase())) en.push('les accents');
    if (sansAcc(a.toLowerCase()).replace(/[\s ]+/g, ' ') !== sansAcc(b.toLowerCase()).replace(/[\s ]+/g, ' ') ||
        a.replace(/[\s ]+/g, ' ') !== a) en.push('les espaces');
    return 'Le projet « ' + b + ' » existe déjà' +
      (en.length ? ' : « ' + a + ' » ne s’en distingue que par ' + etListe(en) : ' sous ce nom') +
      '. Deux projets ne peuvent pas différer seulement par la casse, les accents ou les espaces : choisis « ' + b + ' » dans la liste.';
  }

  /** Projets en cours d'une affaire (les projets archivés sont gardés dans le document, mais ne s'affichent plus). */
  function projetsActifs(doc) { return ((doc && doc.projets) || []).filter(function (p) { return p.statut !== 'archive'; }); }
  /** Projet en cours au même nom à la casse, aux accents ou aux espaces près, ou null. */
  function projetExistant(doc, nom) {
    var k = cleNom(nom);
    return projetsActifs(doc).filter(function (p) { return cleNom(p.nom) === k; })[0] || null;
  }
  /**
   * Nom d'un nouveau projet dans l'affaire `doc` : rend le nom retenu (capitales), ou lève un refus (nom interdit, doublon).
   */
  function verifierNomProjet(doc, saisie) {
    var nom = nomProjet(saisie);
    var ex = projetExistant(doc, nom);
    if (ex) { var e = Refus(doublonTexte(String(saisie || '').trim(), ex.nom)); e.doublon = true; e.existant = ex.nom; throw e; }
    var r = refusNomProjet(nom);
    if (r) throw Refus(r);
    return nom;
  }

  /** Nom proposé pour le projet d'un nouveau chantier : « CODE NOM », caractères interdits remplacés par « - », 80 caractères. */
  function nomPropose(c, nom) {
    return (String(c || '') + (nom ? ' ' + nom : '')).replace(/[\u0000-\u001f\/\\:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, NOM_MAX).trim();
  }

  return { code: code, refusCode: refusCode, refusNomProjet: refusNomProjet, cleNom: cleNom, nomProjet: nomProjet, doublonTexte: doublonTexte,
    projetsActifs: projetsActifs, projetExistant: projetExistant, verifierNomProjet: verifierNomProjet, nomPropose: nomPropose, NOM_MAX: NOM_MAX };
})();
