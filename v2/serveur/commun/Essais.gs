/**
 * Domaine « essais » : les campagnes d'essais d'un projet (v19 AT_Essais : FAT, SAT, mise en service), dans Bureau comme
 * dans Terrain (comme les Interventions, choix provisoire Q1). Un document par projet : Affaires/<code>/essais-<prj-id>.json,
 * créé à la première écriture ; photos (étude d'un point et essais) dans Affaires/<code>/Essais/Photos/ ; le dossier
 * complet déposé (tranche E6) ira dans …/Essais/Dossier complet/.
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
      lirePhoto: { droit: 'lecture', fn: Essais_.lirePhoto }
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
  lirePhoto: function (x) { return DocProjet_.lirePhoto(Essais_.desc_(), x); }
};
