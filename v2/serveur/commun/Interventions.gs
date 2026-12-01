/**
 * Domaine « interventions » : les fiches d'intervention d'un projet (v19 AT_Interventions), dans Bureau comme dans
 * Terrain (comme le Suivi chantier). Un document par projet : Affaires/<code>/interventions-<prj-id>.json, créé à la
 * première écriture ; photos dans Affaires/<code>/Interventions/Photos/, PDF déposés dans …/Interventions/Rapports/.
 * Les règles (opérations, validations, n°, fusion par champ) sont dans INTERVENTIONS_ (partage/interventions.js), le
 * même code que celui du navigateur. Deux appareils qui écrivent sur deux fiches (ou deux champs) différents ne se
 * gênent pas (fusion, comme la v19) ; seul un même champ changé des deux côtés est refusé (CONFLIT).
 */
var Interventions_ = {
  routes: function () {
    return {
      lire: { droit: 'lecture', fn: Interventions_.lire },
      appliquer: { droit: 'ecriture', fn: Interventions_.appliquer },
      envoyerPhoto: { droit: 'ecriture', fn: Interventions_.envoyerPhoto },
      lirePhoto: { droit: 'lecture', fn: Interventions_.lirePhoto },
      deposer: { droit: 'ecriture', fn: Interventions_.deposer }
    };
  },

  fichier: function (projet) { return 'interventions-' + projet + '.json'; },
  cle: function (code, projet) { return 'interventions:' + code + '/' + projet; },

  /** Descripteur du document pour DocProjet_ (créé à l'appel : INTERVENTIONS_ vient d'un autre fichier). */
  desc_: function () {
    return {
      nom: 'Interventions', ou: 'de la fiche', regles: INTERVENTIONS_, fichier: Interventions_.fichier, dossierPhotos: 'Interventions',
      elementDe: function (doc, id) { return INTERVENTIONS_.trouverFiche(doc, id); },
      fichiersPhotos: function (doc) {
        var t = [];
        (doc.fiches || []).forEach(function (f) { (f.photos || []).forEach(function (p) { t.push({ photo: p.id, fichier: p.fichier, legende: p.legende }); }); });
        return t;
      },
      // une fiche supprimée emporte ses photos (v19 : orphelines, E2) ; seule une photo encore citée garde son fichier
      garde: function (doc, id) { return INTERVENTIONS_.trouverPhoto(doc, id) ? '' : null; }
    };
  },

  lire: function (x) { return DocProjet_.lire(Interventions_.desc_(), x); },
  /** x = { code, projet, rev, op, operation, …champs } (opérations de partage/interventions.js). */
  appliquer: function (x, u) { return DocProjet_.appliquer(Interventions_.desc_(), x, u); },
  envoyerPhoto: function (x, u) { return DocProjet_.envoyerPhoto(Interventions_.desc_(), x, u); },
  lirePhoto: function (x) { return DocProjet_.lirePhoto(Interventions_.desc_(), x); },

  HTML_MAX: 25 * 1024 * 1024,   // photos embarquées (v19 : au-delà, « retirer des photos »)
  DESCRIPTION: 'autopilot2:interventions:',

  /** Nom Drive : caractères interdits remplacés par « - », 150 caractères au plus (v19, côté serveur). */
  nettoyer_: function (n) { return String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 150); },

  /**
   * Dépose une impression dans Affaires/<code>/Interventions/Rapports/ (v19 apDeposerImpression_, module interventions).
   * x = { code, projet, genre: 'fiche' | 'rapport', numero (fiche), jour ('AAAA-MM-JJ' de l'appareil), html }.
   * Fiche : « interventions-fiche-<projet>-<n°>-<jour>.pdf » ; la fiche d'un même n° réimprimée remplace la précédente,
   * même un autre jour (série). Rapport : « interventions-rapport-<projet>-<jour>.pdf », remplacé le même jour.
   * Un ancien fichier n'est retiré que s'il est du même projet (description) et si le déposant en est le propriétaire ;
   * sinon il reste, et la réponse le dit (avertissement). Rien n'est écrit dans le document des fiches ; aucun verrou.
   * → { nom, fichier, lien, avertissement? }
   */
  deposer: function (x, u) {
    var c = DocProjet_.cible_(x);
    var genre = x.genre === 'fiche' || x.genre === 'rapport' ? x.genre : '';
    if (!genre) throw erreur_('SAISIE', 'Document inconnu (fiche ou rapport attendu).');
    var jour = String(x.jour || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || isNaN(new Date(jour + 'T12:00:00Z'))) throw erreur_('SAISIE', 'Jour du dépôt invalide (attendu AAAA-MM-JJ).');
    var html = String(x.html || '');
    if (!html) throw erreur_('SAISIE', 'Document vide.');
    if (html.length > Interventions_.HTML_MAX) throw erreur_('SAISIE', 'document trop lourd (plus de 25 Mo) : retirer des photos');
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    var prj = c.affaire.projets.filter(function (p) { return p.id === c.projet; })[0];
    var nomProjet = (prj.lot ? prj.lot + ' ' : '') + prj.nom;
    var n = INTERVENTIONS_.nomDepot(genre, nomProjet, x.numero, jour);
    var nom = Interventions_.nettoyer_(n.nom) + '.pdf', serie = n.serie ? Interventions_.nettoyer_(n.serie) : '';
    // la cause seule (v19 apImprRefus_) : le client dit « ℹ Pas de dépôt de « <nom sans extension> » : <cause>. »
    if (prj.statut === 'archive') throw erreur_('ARCHIVE', 'le projet « ' + prj.nom + ' » est archivé : rien n’est déposé dans le Drive');
    var blob;
    try { blob = HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nom); }
    catch (e) { throw erreur_('CONVERSION', 'la conversion en PDF a échoué (' + (e && e.message || e) + ')'); }
    var rapports = Stockage_.dossier(Stockage_.dossier(c.dossier, 'Interventions', true), 'Rapports', true);
    var desc = Interventions_.DESCRIPTION + c.projet;
    var f = rapports.createFile(blob);
    try { f.setDescription(desc); } catch (e) { /* description facultative : le projet n'est alors pas reconnu au prochain dépôt */ }
    // Anciens dépôts remplacés : même nom (même jour), ou même série (autre jour) pour une fiche.
    var memeSerie = function (nm) { return serie && nm.indexOf(serie) === 0 && /^\d{4}-\d{2}-\d{2}\.(pdf|html)$/.test(nm.slice(serie.length)); };
    var moi = String(u.email).toLowerCase(), laisses = [], it = rapports.getFiles();
    while (it.hasNext()) {
      var g = it.next();
      if (g.getId() === f.getId() || g.isTrashed()) continue;
      var nm = g.getName();
      if (nm !== nom && !memeSerie(nm)) continue;
      var dg = '';
      try { dg = String(g.getDescription() || ''); } catch (e) { /* illisible : pas du même projet */ }
      if (dg !== desc) continue;   // projet homonyme (même nom nettoyé) : on n'y touche pas
      var proprio = DocProjet_.proprietaire_(g.getId());
      if ((proprio && proprio !== moi) || !DocProjet_.corbeille_(g.getId())) laisses.push(proprio);
    }
    var r = { nom: nom, fichier: f.getId(), lien: f.getUrl() };
    if (laisses.length) {
      var qui = laisses.filter(function (p, i) { return p && laisses.indexOf(p) === i; });
      r.avertissement = (laisses.length > 1 ? laisses.length + ' anciens PDF laissés' : 'Ancien PDF laissé') + ' dans Rapports : ' +
        (qui.length ? 'seul ' + qui.join(', ') + ' peut le' + (laisses.length > 1 ? 's' : '') + ' retirer.' : 'Drive a refusé de le' + (laisses.length > 1 ? 's' : '') + ' mettre à la corbeille.');
    }
    return r;
  }
};
