/* Sauvegarde et restauration des Interventions (v19 AT_Interventions : exporterSauvegarde_, fusionnerPerProjet_,
   texteRestauration_ ; socle apBilanExport_).
   - Sauvegarde (☰ › ⬇ Télécharger (.json)) : TOUS les projets, sans filtre, photos comprises (en base64). Projets : ceux
     des affaires en cours et tout document Interventions gardé sur l'appareil ; en ligne, chacun est relu au serveur
     (v19 apLireProjetExport_ : une fiche écrite par un autre appareil depuis le chargement n'est pas oubliée). Images : l'appareil, sinon Drive. Ce qui n'a pas pu être lu est dit
     dans la marque _export (sauvegarde « INCOMPLÈTE », v19).
   - Restauration (☰ › ⬆ Restaurer un .json) : les fiches absentes vont dans le projet OUVERT (jamais selon l'étiquette
     « Projet / ligne ») ; une fiche déjà présente, ici ou dans un autre projet (même identifiant), n'est pas recopiée ;
     les photos que la sauvegarde contient pour une fiche déjà présente sont reprises dans le projet de SA fiche, seulement
     celles qu'elle n'a pas (v2 : une photo n'existe qu'avec son fichier ; reprendre les autres les doublerait).
   Format v2 seulement : la v2 ne reprend pas les données v19 (aucune migration, PLAN-SUITE § 2).
   Les textes des questions et messages sont ceux de la v19 ; ici, les règles pures (testées en Node) et la collecte. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var R = INTERVENTIONS_;
  var FORMAT = 'autopilot2-interventions', VERSION = 1;
  var s = function (k) { return k > 1 ? 's' : ''; };
  var IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  var guill = function (p) { return '« ' + p + ' »'; };

  /* ---------- Textes v19 (I:3804-3830) ---------- */

  function texteDejaPresentes(cible, dejaIci, dejaAilleurs) {
    var t = '';
    if (dejaIci) t += '\n\n• ' + dejaIci + ' fiche' + s(dejaIci) + ' déjà présente' + s(dejaIci) + ' dans « ' + cible + ' » (même identifiant) : non recopiée' + s(dejaIci) + '.';
    var autres = Object.keys(dejaAilleurs || {});
    if (autres.length) {
      var k = autres.reduce(function (a, p) { return a + dejaAilleurs[p]; }, 0);
      t += (dejaIci ? '\n' : '\n\n') + '• ' + k + ' fiche' + s(k) + ' déjà rangée' + s(k) + ' dans un autre projet (' + autres.map(function (p) { return guill(p) + ' : ' + dejaAilleurs[p]; }).join(', ') + ') : laissée' + s(k) + ' où ' + (k > 1 ? 'elles sont' : 'elle est') + '.';
    }
    return t;
  }
  function textePhotosReprises(photosDeja) {
    var projets = Object.keys(photosDeja || {});
    var k = projets.reduce(function (a, p) { return a + photosDeja[p]; }, 0);
    if (!k) return '';
    return '\n\n• ' + k + ' photo' + s(k) + ' de fiches déjà présentes, contenue' + s(k) + ' dans la sauvegarde, ' + (k > 1 ? 'seront reprises' : 'sera reprise') +
      ' : gardée' + s(k) + ' sur cet appareil puis envoyée' + s(k) + ' dans le dossier du projet de leur fiche (' + projets.map(function (p) { return guill(p) + ' : ' + photosDeja[p]; }).join(', ') + ') (une photo restée en ⏳ revient). Ces fiches ne sont pas modifiées.';
  }
  var texteNonLus = function (nonLus, cible) {
    return nonLus && nonLus.length ? '\n\n⚠ Projet' + s(nonLus.length) + ' non vérifié' + s(nonLus.length) + ' (document illisible) : ' + nonLus.map(guill).join(', ') + '. Une fiche déjà rangée là serait doublée dans « ' + cible + ' ».' : '';
  };
  /** La question posée avant toute restauration (v19 texteRestauration_) ; n peut valoir 0 (photos seulement). */
  function texteRestauration(n, cible, dejaIci, dejaAilleurs, nonLus, photosDeja) {
    var t = n ? (n > 1 ? n + ' fiches vont être restaurées ' : '1 fiche va être restaurée ') + 'dans le projet « ' + cible + ' ».'
      : 'Aucune fiche à ajouter dans le projet « ' + cible + ' » : celles de la sauvegarde sont déjà là (même identifiant).';
    if (n) t += '\n\nToutes vont dans le projet OUVERT, quelle que soit leur étiquette « Projet / ligne » (elle reste affichée telle quelle : elle ne range rien). Leurs photos vont dans le dossier de « ' + cible + ' ».';
    t += texteDejaPresentes(cible, dejaIci, dejaAilleurs);
    t += textePhotosReprises(photosDeja);
    t += texteNonLus(nonLus, cible);
    if (n) t += '\n\nPour ranger ces fiches ailleurs : Annuler, ouvrir le bon projet, puis restaurer de nouveau.';
    return t;
  }
  /** Rien de neuf ni de photo à reprendre (v19 fusionnerPerProjet_ : alert « Rien à restaurer … Rien n'a changé. »). */
  function texteRien(cible, vus, dejaIci, dejaAilleurs, nonLus) {
    return 'Rien à restaurer dans « ' + cible + ' » : ' + (vus > 1 ? 'les ' + vus + ' fiches' : 'la fiche') + ' de la sauvegarde ' + (vus > 1 ? 'sont' : 'est') + ' déjà là (même identifiant), sans photo à reprendre.' +
      texteDejaPresentes(cible, dejaIci, dejaAilleurs) +
      (nonLus && nonLus.length ? '\n\n⚠ Non vérifié' + s(nonLus.length) + ' (document illisible) : ' + nonLus.map(guill).join(', ') + '.' : '') + '\n\nRien n\'a changé.';
  }

  /* ---------- Lecture d'un fichier de sauvegarde ---------- */

  /**
   * Objet lu dans le fichier → { fiches } (toutes les fiches, projets mis bout à bout), ou { refus, message } :
   * 'v19' (sauvegarde de l'AutoPilot v19, sans marque v2), 'autre' (autre module, ou version plus récente : « Import
   * refusé »), 'invalide' (« Fichier invalide »). Une sauvegarde (projets[]) ou un document d'un projet (fiches[]).
   */
  function lire(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { refus: 'invalide' };
    if (o.format === undefined && Array.isArray(o.interventions)) return { refus: 'v19', message: 'Sauvegarde d\'AutoPilot v19 : la v2 ne reprend pas les données v19. Rien n\'a été écrit.' };
    if (typeof o.format === 'string' && o.format !== FORMAT) return { refus: 'autre', message: 'Ce fichier n\'est pas une sauvegarde des Interventions (« ' + o.format.slice(0, 60) + ' ») : rien n\'a été écrit.' };
    if (o.format !== FORMAT) return { refus: 'invalide' };
    if (Number(o.sauvegarde) > VERSION) return { refus: 'autre', message: 'Sauvegarde faite par une version plus récente d\'AutoPilot : mets l\'application à jour. Rien n\'a été écrit.' };
    var fiches = Array.isArray(o.projets) ? [].concat.apply([], o.projets.map(function (p) { return p && Array.isArray(p.fiches) ? p.fiches : []; }))
      : Array.isArray(o.fiches) ? o.fiches : null;
    if (!fiches) return { refus: 'invalide' };
    return { fiches: fiches.filter(function (f) { return f && typeof f === 'object' && f.id; }) };
  }

  /**
   * Ce que la restauration ferait (v19 fusionnerPerProjet_), sans rien écrire. fiches : celles du fichier ; cible =
   * { cle, nom, doc } (projet ouvert) ; autres = [{ cle, nom, doc }] (les autres projets lus). → { nouvelles (fiches à
   * ajouter, sans leurs images), vus, dejaIci, dejaAilleurs { nom: n }, photos [{ cle, fiche, id, legende, donnees,
   * deja }] (à reprendre, dans le projet de leur fiche), photosDeja { nom: n } (celles de fiches déjà présentes) }.
   * Un identifiant répété dans le fichier n'est pris qu'une fois.
   */
  function analyser(fiches, cible, autres) {
    var ici = {}, ailleurs = {};
    ((cible.doc && cible.doc.fiches) || []).forEach(function (f) { ici[f.id] = f; });
    (autres || []).forEach(function (p) {
      ((p.doc && p.doc.fiches) || []).forEach(function (f) { if (f && f.id && !ailleurs[f.id]) ailleurs[f.id] = { p: p, f: f }; });
    });
    var vus = {}, r = { nouvelles: [], vus: 0, dejaIci: 0, dejaAilleurs: {}, photos: [], photosDeja: {} }, prises = {};
    (fiches || []).forEach(function (f) {
      if (!f || !f.id || vus[f.id]) return;
      vus[f.id] = true; r.vus++;
      var la = ici[f.id] ? { p: cible, f: ici[f.id] } : ailleurs[f.id] || null;   // le projet de SA fiche, jamais l'étiquette
      var ou = la ? la.p : cible;
      if (!la) {
        var copie = JSON.parse(JSON.stringify(f));
        delete copie.photos;
        r.nouvelles.push(copie);
      } else if (la.p === cible) r.dejaIci++;
      else r.dejaAilleurs[la.p.nom] = (r.dejaAilleurs[la.p.nom] || 0) + 1;
      (f.photos || []).forEach(function (q) {
        if (!q || !q.id || !IMAGE.test(String(q.donnees || '')) || prises[ou.cle + '|' + q.id]) return;
        if (la && R.photoPresente(la.f, q.id)) return;   // déjà là (ou déjà reprise) : pas doublée
        prises[ou.cle + '|' + q.id] = true;
        r.photos.push({ cle: ou.cle, fiche: f.id, id: q.id, legende: String(q.legende || '').slice(0, R.MAX.legende), donnees: q.donnees, deja: !!la });
        if (la) r.photosDeja[ou.nom] = (r.photosDeja[ou.nom] || 0) + 1;
      });
    });
    return r;
  }

  /* ---------- Sauvegarde ---------- */

  /**
   * Ce qui n'a pas pu être lu (v19 apBilanExport_) → { complet, texte, marque }. manquants : projets non lus ;
   * nonVerifies : lus sur cet appareil seulement (hors ligne) ; photos : nombre d'images introuvables.
   */
  function bilan(manquants, nonVerifies, photos) {
    var m = [];
    if (manquants.length) m.push(manquants.length + ' projet' + s(manquants.length) + ' non lu' + s(manquants.length) + ' (' + manquants.join(', ') + ')');
    if (nonVerifies.length) m.push(nonVerifies.length + ' projet' + s(nonVerifies.length) + ' lu' + s(nonVerifies.length) + ' sur cet appareil seulement, non vérifié' + s(nonVerifies.length) + ' auprès du serveur (' + nonVerifies.join(', ') + ')');
    if (photos) m.push(photos + ' photo' + s(photos) + ' absente' + s(photos) + ' de cet appareil et du Drive (ou Drive injoignable)');
    var complet = !manquants.length && !nonVerifies.length && !photos;
    return { complet: complet, texte: m.join(' ; '), marque: { complete: complet, manquantes: photos, projetsNonLus: manquants, nonVerifies: nonVerifies } };
  }
  /** Copie d'une fiche pour la sauvegarde : sans les marques de l'appareil (_local), images jointes quand elles sont là. */
  function ficheSauvee(f, images) {
    var c = JSON.parse(JSON.stringify(f));
    Object.keys(c).forEach(function (k) { if (k.charAt(0) === '_') delete c[k]; });
    (c.photos || []).forEach(function (q) { delete q._local; if (images[q.id]) q.donnees = images[q.id]; });
    return c;
  }
  /** Le fichier : { format, sauvegarde, le, _export, projets: [{ code, projet, nom, fiches }] }. */
  function contenu(docs, images, b, le) {
    return { format: FORMAT, sauvegarde: VERSION, le: le, _export: b.marque,
      projets: docs.map(function (d) { return { code: d.code, projet: d.projet, nom: d.nom, fiches: ((d.doc && d.doc.fiches) || []).map(function (f) { return ficheSauvee(f, images); }) }; }) };
  }

  /* ---------- Collecte (navigateur : magasin et photos) ---------- */

  var M = function () { return AP2.magasin; };
  /** « 24-117 · TRAITEMENT EAUX » : nom d'un projet dans les messages. */
  function nomDe(code, projet) {
    var a = M().affaire(code), p = a && (a.projets || []).filter(function (x) { return x.id === projet; })[0];
    return code + ' · ' + (p ? (p.lot ? p.lot + ' ' : '') + p.nom : projet);
  }
  /**
   * Tous les projets Interventions connus (domaine : 'interventions' par défaut, 'essais' pour la sauvegarde des Essais) :
   * ceux des affaires en cours (affaire au-delà du préchargement lue en ligne) et tout document gardé sur l'appareil.
   * → Promise<{ projets: [{ cle, code, projet, nom, enCours }], manquants: [noms] }> (enCours : projet actif d'une affaire en cours).
   */
  function projets(domaine) {
    var vus = {}, l = [], manquants = [];
    var ajouter = function (code, projet, enCours) { var cle = code + '/' + projet; if (vus[cle]) return; vus[cle] = true; l.push({ cle: cle, code: code, projet: projet, nom: nomDe(code, projet), enCours: !!enCours }); };
    var lectures = M().liste().filter(function (a) { return a.statut === 'en-cours'; }).map(function (a) {
      var doc = M().affaire(a.code);
      if (doc) { AFFAIRES_.projetsActifs(doc).forEach(function (p) { ajouter(a.code, p.id, true); }); return null; }
      return M().lireAffaire(a.code).then(function (d) { AFFAIRES_.projetsActifs(d).forEach(function (p) { ajouter(a.code, p.id, true); }); },
        function () { manquants.push('affaire ' + a.code); });
    }).filter(Boolean);
    return Promise.all(lectures).then(function () {
      M().documents(domaine || 'interventions').forEach(function (d) { ajouter(d.code, d.projet); });
      return { projets: l, manquants: manquants };
    });
  }
  /**
   * Documents de ces projets (v19 apLireProjetExport_ : chaque projet relu au serveur). En ligne, chaque document est
   * relu (la copie de l'appareil est mise à jour au passage, saisies non envoyées comprises) : « lu » si le serveur a
   * répondu ; sinon la copie de l'appareil, « non vérifiée » (v19 « copie ») ; sans copie, « non lu » (v19 « manquant »).
   * Un document qui a des saisies en cours d'envoi n'est pas relu : on attend la fin de l'envoi, puis un second essai
   * (v19 : « échange en cours », second essai). Hors ligne, la copie de l'appareil est prise telle quelle, non vérifiée.
   * ouvert (clé 'code/prj' du projet affiché) : comme la v19 (collecterToutesLesDonnees : le projet actif est « lu »,
   * c'est celui qu'on a sous les yeux), sa copie n'est jamais dite « non vérifiée », hors ligne compris.
   * → Promise<{ docs: [{ cle, code, projet, nom, doc }], manquants, nonVerifies }> (noms).
   */
  function documents(liste, ouvert, domaine) {
    var docs = [], manquants = [], nonVerifies = [], dom = domaine || 'interventions';
    var lire = function (p) {
      var avant = M().relectures(dom, p.code, p.projet);
      return M().lireDocument(dom, p.code, p.projet, true).then(function (doc) {
        return { doc: doc, lu: M().relectures(dom, p.code, p.projet) > avant };
      }, function () { return { doc: M().document(dom, p.code, p.projet), lu: false }; });
    };
    return Promise.all(liste.map(function (p) {
      var range = function (r) {
        if (!r.doc) { manquants.push(p.nom); return; }
        if (!r.lu && p.cle !== ouvert) nonVerifies.push(p.nom);
        docs.push({ cle: p.cle, code: p.code, projet: p.projet, nom: p.nom, doc: r.doc });
      };
      if (!M().etat().enLigne) {
        var copie = M().document(dom, p.code, p.projet);
        return copie ? range({ doc: copie, lu: false }) : lire(p).then(range);   // sans copie : lecture stricte (rejette hors ligne)
      }
      return lire(p).then(function (r) {
        if (r.lu || !M().etat().enLigne) return r;
        return M().synchroniser().then(null, function () {}).then(function () { return lire(p); });
      }).then(range);
    })).then(function () {
      var ordre = function (x, y) { return x.cle < y.cle ? -1 : x.cle > y.cle ? 1 : 0; };
      docs.sort(ordre);
      return { docs: docs, manquants: manquants.sort(), nonVerifies: nonVerifies.sort() };
    });
  }
  /**
   * Tous les documents Interventions (projets d'abord, puis leurs documents) ; ouvert : voir documents. domaine : voir
   * projets. r.projets : la liste des projets connus (la restauration des Essais y cherche le projet d'un bloc).
   */
  function tous(ouvert, domaine) {
    return projets(domaine).then(function (p) {
      return documents(p.projets, ouvert, domaine).then(function (r) { r.manquants = p.manquants.concat(r.manquants); r.projets = p.projets; return r; });
    });
  }
  /**
   * ⬇ La sauvegarde complète (v19 exporterSauvegarde_) → Promise<{ nom, texte, photos (images jointes), bilan }>.
   * aujourdhui : 'AAAA-MM-JJ' (jour de l'appareil) ; ouvert : clé 'code/prj' du projet affiché (compté « lu », v19).
   * Pas de suffixe de site dans le nom (E7).
   */
  function sauvegarder(aujourdhui, ouvert) {
    return tous(ouvert).then(function (r) {
      var images = {}, absentes = 0;
      return Promise.all([].concat.apply([], r.docs.map(function (d) {
        return [].concat.apply([], ((d.doc && d.doc.fiches) || []).map(function (f) {
          return (f.photos || []).map(function (q) {
            return AP2.photos.lire(d.code, d.projet, q.id, 'interventions').then(function (x) { if (x) images[q.id] = x; else absentes++; }, function () { absentes++; });
          });
        }));
      }))).then(function () {
        var b = bilan(r.manquants, r.nonVerifies, absentes);
        return { nom: 'sauvegarde-interventions-' + aujourdhui + '.json', texte: JSON.stringify(contenu(r.docs, images, b, new Date().toISOString()), null, 2), photos: Object.keys(images).length, bilan: b };
      });
    });
  }
  /**
   * Les autres projets, pour reconnaître une fiche déjà rangée ailleurs (v19 : relus un par un) →
   * Promise<{ autres: [{ cle, nom, doc }], nonLus: [noms] }>.
   */
  function autresProjets(cleCible) {
    return tous().then(function (r) {
      return { autres: r.docs.filter(function (d) { return d.cle !== cleCible; }), nonLus: r.manquants };
    });
  }

  AP2.interventionsSauvegarde = {
    FORMAT: FORMAT,
    texteRestauration: texteRestauration, texteRien: texteRien, lire: lire, analyser: analyser, bilan: bilan, contenu: contenu,
    sauvegarder: sauvegarder, autresProjets: autresProjets, nomDe: nomDe,
    /** Communs à la sauvegarde des Essais (noyau/essais-sauvegarde.js) : tous(ouvert, domaine), projets(domaine). */
    tous: tous, projets: projets
  };
})();
