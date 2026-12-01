/**
 * Domaine « essais » : les campagnes d'essais d'un projet (v19 AT_Essais : FAT, SAT, mise en service), dans Bureau comme
 * dans Terrain (comme les Interventions, choix provisoire Q1). Un document par projet : Affaires/<code>/essais-<prj-id>.json,
 * créé à la première écriture ; photos (étude d'un point et essais) dans Affaires/<code>/Essais/Photos/ ; le dossier
 * complet déposé (📚 pour diffusion, 📤 Archiver : tranche E6) dans …/Essais/Dossier complet/.
 * Les règles (opérations, validations, réf. P001, fusion par champ, statut prudent) sont dans ESSAIS_ (partage/essais.js),
 * le même code que celui du navigateur. Deux techniciens sur deux points, deux essais ou deux critères ne se gênent pas
 * (fusion, comme la v19) ; seul un même champ d'un même élément changé des deux côtés est refusé (CONFLIT).
 * Routes réservées, non codées (R16, avec AutoControl) : publies, lirePublie, noterPublie (fichiers AutoControl publiés
 * pour l'affaire, mémoire Affaires/<code>/imports.json).
 */
var Essais_ = {
  routes: function () {
    return {
      lire: { droit: 'lecture', fn: Essais_.lire },
      appliquer: { droit: 'ecriture', fn: Essais_.appliquer },
      envoyerPhoto: { droit: 'ecriture', fn: Essais_.envoyerPhoto },
      lirePhoto: { droit: 'lecture', fn: Essais_.lirePhoto },
      deposer: { droit: 'ecriture', fn: Essais_.deposer }
    };
  },

  fichier: function (projet) { return 'essais-' + projet + '.json'; },
  cle: function (code, projet) { return 'essais:' + code + '/' + projet; },

  /**
   * Descripteur du document pour DocProjet_ (créé à l'appel : ESSAIS_ vient d'un autre fichier). Les photos sont à deux
   * niveaux : l'étude d'un point (x.id = id du point) et chaque essai (x.id = id de l'essai). Les fichiers retirés se
   * calculent par fichier : un fichier partagé par la copie d'un point (⎘, même fichier Drive, nouvelle photo) reste tant
   * qu'une photo le cite. Le nom du fichier suit la dernière légende changée de l'une des photos qui le citent (cosmétique).
   */
  desc_: function () {
    return {
      nom: 'Essais', ou: 'du point', regles: ESSAIS_, fichier: Essais_.fichier, dossierPhotos: 'Essais',
      elementDe: function (doc, id) { return ESSAIS_.elementPhotos(doc, id); },
      fichiersPhotos: function (doc) {
        var t = [], voir = function (l) { (l || []).forEach(function (p) { t.push({ photo: p.id, fichier: p.fichier, legende: p.legende }); }); };
        (doc.campagnes || []).forEach(function (c) {
          ((c && c.points) || []).forEach(function (p) { voir((p.etude || {}).photos); (p.essais || []).forEach(function (v) { voir(v.photos); }); });
        });
        return t;
      },
      // une campagne, un point ou un essai supprimé emporte ses photos ; seule une photo encore citée garde son fichier
      garde: function (doc, id) { return ESSAIS_.trouverPhoto(doc, id) ? '' : null; },
      // photo retirée (✕, ou avec son point, son essai, sa campagne) dont le fichier sert encore à une copie (⎘) : dit
      // (fenêtre ✕ : « il reste alors dans Drive, et un message le précise »)
      texteCopie: function (n) {
        return n > 1 ? n + ' photos retirées du point, mais leurs fichiers restent dans Drive : ils servent encore à la copie d\'un point (⎘).'
          : 'Photo retirée du point, mais son fichier reste dans Drive : il sert encore à la copie d\'un point (⎘).';
      }
    };
  },

  lire: function (x) { return DocProjet_.lire(Essais_.desc_(), x); },
  /** x = { code, projet, rev, op, operation, …champs } (opérations de partage/essais.js ; ajouterPhoto refusée : elle vient avec son image). */
  appliquer: function (x, u) { return DocProjet_.appliquer(Essais_.desc_(), x, u); },
  /** x = { code, projet, rev, op, id (point → son étude, ou essai), legende, donnees, origine? }. */
  envoyerPhoto: function (x, u) { return DocProjet_.envoyerPhoto(Essais_.desc_(), x, u); },
  lirePhoto: function (x) { return DocProjet_.lirePhoto(Essais_.desc_(), x); },

  HTML_MAX: 25 * 1024 * 1024,   // photos embarquées (comme les Interventions : au-delà, « retirer des photos »)
  DESCRIPTION: 'autopilot2:essais:',

  /** Nom Drive : caractères interdits remplacés par « - », 150 caractères au plus (comme les Interventions). */
  nettoyer_: function (n) { return String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 150); },

  /**
   * Dépose le dossier complet d'une campagne dans Affaires/<code>/Essais/Dossier complet/ (v19 essaisDeposer_ E:6003 par
   * apDeposerImpression_, module essais). x = { code, projet, genre: 'dossier', campagne (id, facultatif), campagneNom,
   * revision, jour ('AAAA-MM-JJ' de l'appareil, v19 ArchiveCR.jour), html }.
   * Nom « essais-<nom de campagne, blancs → -, 40 car.>-rev<X>-<jour>.pdf » (ESSAIS_.nomDepot, sur le nom et la révision
   * IMPRIMÉS, R3 ; sans révision diffusée « revA », A12). Même nom (même révision, même jour : A11) et même campagne du même
   * projet (description) → l'ancien est remplacé, si le déposant en est le propriétaire ; sinon il reste, et la réponse le
   * dit (avertissement). Rien n'est écrit dans le document des campagnes ; fichier créé hors verrou ; scripts retirés.
   * → { nom, fichier, lien, avertissement? }
   */
  deposer: function (x, u) {
    var c = DocProjet_.cible_(x);
    if (x.genre !== 'dossier') throw erreur_('SAISIE', 'Document inconnu (dossier attendu).');
    var jour = String(x.jour || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || isNaN(new Date(jour + 'T12:00:00Z'))) throw erreur_('SAISIE', 'Jour du dépôt invalide (attendu AAAA-MM-JJ).');
    var revision = String(x.revision || '').trim().toUpperCase();
    if (revision && !/^[A-Z]{1,3}$/.test(revision)) throw erreur_('SAISIE', 'Révision invalide (lettres A à Z).');
    var campagne = String(x.campagne || '');
    if (campagne && !/^cmp-[A-Za-z0-9_-]{1,90}$/.test(campagne)) throw erreur_('SAISIE', 'Campagne invalide.');
    var html = String(x.html || '');
    if (!html) throw erreur_('SAISIE', 'Document vide.');
    if (html.length > Essais_.HTML_MAX) throw erreur_('SAISIE', 'document trop lourd (plus de 25 Mo) : retirer des photos');
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    var prj = c.affaire.projets.filter(function (p) { return p.id === c.projet; })[0];
    var nom = Essais_.nettoyer_(ESSAIS_.nomDepot(String(x.campagneNom || '').slice(0, 200), revision, jour)) + '.pdf';
    // la cause seule (v19 apImprRefus_) : le client dit « ℹ Pas de dépôt de « <nom sans extension> » : <cause>. »
    if (prj.statut === 'archive') throw erreur_('ARCHIVE', 'le projet « ' + prj.nom + ' » est archivé : rien n’est déposé dans le Drive');
    var blob;
    try { blob = HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nom); }
    catch (e) { throw erreur_('CONVERSION', 'la conversion en PDF a échoué (' + (e && e.message || e) + ')'); }
    var dossier = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Essais', true), 'Dossier complet', true);
    var desc = Essais_.DESCRIPTION + c.projet + (campagne ? ':' + campagne : '');
    var f = dossier.createFile(blob);
    try { f.setDescription(desc); } catch (e) { /* description facultative : la campagne n'est alors pas reconnue au prochain dépôt */ }
    // ancien dépôt du même nom (même révision, même jour) de la même campagne : remplacé (A11 : une autre date fait un autre fichier)
    var moi = String(u.email).toLowerCase(), laisses = [], it = dossier.getFiles();
    while (it.hasNext()) {
      var g = it.next();
      if (g.getId() === f.getId() || g.isTrashed() || g.getName() !== nom) continue;
      var dg = '';
      try { dg = String(g.getDescription() || ''); } catch (e) { /* illisible : pas de la même campagne */ }
      if (dg !== desc) continue;   // autre projet ou autre campagne au même nom : on n'y touche pas
      var proprio = DocProjet_.proprietaire_(g.getId());
      if ((proprio && proprio !== moi) || !DocProjet_.corbeille_(g.getId())) laisses.push(proprio);
    }
    var r = { nom: nom, fichier: f.getId(), lien: f.getUrl() };
    if (laisses.length) {
      var qui = laisses.filter(function (p, i) { return p && laisses.indexOf(p) === i; });
      r.avertissement = (laisses.length > 1 ? laisses.length + ' anciens PDF laissés' : 'Ancien PDF laissé') + ' dans Dossier complet : ' +
        (qui.length ? 'seul ' + qui.join(', ') + ' peut le' + (laisses.length > 1 ? 's' : '') + ' retirer.' : 'Drive a refusé de le' + (laisses.length > 1 ? 's' : '') + ' mettre à la corbeille.');
    }
    return r;
  }
};
