/* Règles du Suivi chantier : UN SEUL code, exécuté à l'identique par le serveur (copié en .gs à la construction)
   et par le navigateur (saisie hors ligne, Cockpit). Aucune dépendance : ni Apps Script, ni DOM.
   Les dates sont des textes 'AAAA-MM-JJ' ; « aujourd'hui » est toujours passé en paramètre (fuseau de l'appelant).
   Les identifiants des éléments créés dérivent de l'identifiant de la modification (op) : le navigateur hors ligne
   et le serveur obtiennent le même id, donc un geste fait sur une action saisie hors ligne reste valable. */
var CHANTIER_ = (function () {
  var STATUTS = ['a-faire', 'planifie', 'en-cours', 'a-valider', 'termine'];
  var LIBELLES = { 'a-faire': 'À faire', planifie: 'Planifié', 'en-cours': 'En cours', 'a-valider': 'À valider', termine: 'Terminé' };
  var TYPES_FORCAGE = ['forcage', 'shunt', 'pontage', 'inhibition', 'simulation'];
  var MAX = { texte: 2000, responsable: 40, note: 2000, champ: 200 };

  function Refus(message) { var e = new Error(message); e.saisie = true; return e; }
  function a(o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); }
  function txt(v, nom, max, obligatoire) {
    var t = String(v === undefined || v === null ? '' : v).trim();
    if (obligatoire && !t) throw Refus('« ' + nom + ' » est obligatoire.');
    if (t.length > max) throw Refus('« ' + nom + ' » dépasse ' + max + ' caractères.');
    return t;
  }
  function date(v, nom) {
    if (v === undefined || v === null || v === '') return null;
    var s = String(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + 'T12:00:00Z'))) throw Refus('Date invalide pour « ' + nom + ' » (attendu AAAA-MM-JJ).');
    return s;
  }
  function plusJours(jour, n) {
    var d = new Date(jour + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  /** Fin de la semaine (dimanche) contenant ce jour. */
  function finSemaine(jour) { var d = new Date(jour + 'T12:00:00Z'); return plusJours(jour, (7 - d.getUTCDay()) % 7); }
  function trouver(liste, id, quoi) {
    for (var i = 0; i < liste.length; i++) if (liste[i].id === id) return liste[i];
    throw Refus(quoi + ' introuvable (supprimé ou pas encore synchronisé).');
  }
  function action(doc, id) { return trouver(doc.actions, id, 'Action'); }

  function vide(code, projet) {
    return { format: 'autopilot2-chantier', version: 1, rev: 0, affaire: code, projet: projet, actions: [], forcages: [], notes: [], rdv: [], mails: [],
      cr: { presents: '', prochaine: '', libelle: '', prochainNumero: 1, emis: [] } };
  }
  function blocCR(doc) {
    if (!doc.cr) doc.cr = { presents: '', prochaine: '', libelle: '', prochainNumero: 1, emis: [] };
    return doc.cr;
  }

  /** Change l'échéance d'une action en traçant le report (seuls les reports vers plus tard sont comptés). */
  function changerEcheance(act, nouvelle, ctx) {
    if (act.echeance === nouvelle) return;
    if (act.echeance && nouvelle) {
      if (!act.echeanceInitiale) act.echeanceInitiale = act.echeance;
      act.reports = act.reports || [];
      act.reports.push({ de: act.echeance, a: nouvelle, le: ctx.le, par: ctx.par });
    }
    act.echeance = nouvelle;
  }

  var OPS = {
    ajouterAction: function (doc, x, ctx) {
      var type = x.type === 'info' ? 'info' : 'action';
      doc.actions.push({
        id: ctx.id('act'), type: type, texte: txt(x.texte, 'texte', MAX.texte, true),
        responsable: txt(x.responsable, 'responsable', MAX.responsable).replace(/^@/, ''),
        echeance: type === 'info' ? null : date(x.echeance, 'échéance'),
        statut: type === 'info' ? 'termine' : 'a-faire', notes: [], cree: { par: ctx.par, le: ctx.le }
      });
    },
    modifierAction: function (doc, x, ctx) {
      var act = action(doc, x.id), c = x.champs || {};
      if (a(c, 'texte')) act.texte = txt(c.texte, 'texte', MAX.texte, true);
      if (a(c, 'responsable')) act.responsable = txt(c.responsable, 'responsable', MAX.responsable).replace(/^@/, '');
      if (a(c, 'echeance')) changerEcheance(act, date(c.echeance, 'échéance'), ctx);
      if (a(c, 'statut')) {
        if (STATUTS.indexOf(c.statut) < 0 || c.statut === 'termine') throw Refus('Statut invalide (« Terminé » se pose avec la case).');
        act.statut = c.statut; delete act.termine;
      }
      act.modifie = { par: ctx.par, le: ctx.le };
    },
    /** Report rapide depuis le Cockpit : x.vers = 'demain' | 'semaine' | date. */
    reporterAction: function (doc, x, ctx) {
      var act = action(doc, x.id), base = x.aujourdhui && /^\d{4}-\d{2}-\d{2}$/.test(x.aujourdhui) ? x.aujourdhui : ctx.le.slice(0, 10);
      var vers = x.vers === 'demain' ? plusJours(base, 1) : x.vers === 'semaine' ? plusJours(base, 7) : date(x.vers, 'nouvelle échéance');
      if (!vers) throw Refus('Nouvelle échéance manquante.');
      changerEcheance(act, vers, ctx);
      act.modifie = { par: ctx.par, le: ctx.le };
    },
    terminerAction: function (doc, x, ctx) {
      var act = action(doc, x.id);
      if (x.fait === false) { act.statut = 'a-faire'; delete act.termine; }
      else { act.statut = 'termine'; act.termine = { par: ctx.par, le: ctx.le }; }
      act.modifie = { par: ctx.par, le: ctx.le };
    },
    commenterAction: function (doc, x, ctx) {
      var act = action(doc, x.id);
      act.notes = act.notes || [];
      act.notes.push({ id: ctx.id('com'), texte: txt(x.texte, 'commentaire', MAX.note, true), par: ctx.par, le: ctx.le });
    },
    supprimerAction: function (doc, x) {
      action(doc, x.id);
      doc.actions = doc.actions.filter(function (z) { return z.id !== x.id; });
    },
    archiverTermines: function (doc, x, ctx) {
      var n = 0;
      doc.actions.forEach(function (z) { if (z.statut === 'termine' && !z.archive) { z.archive = { par: ctx.par, le: ctx.le }; n++; } });
      if (!n) throw Refus('Aucune action terminée à archiver.');
    },
    poserForcage: function (doc, x, ctx) {
      var type = TYPES_FORCAGE.indexOf(x.type) >= 0 ? x.type : 'forcage';
      doc.forcages.push({
        id: ctx.id('frc'), type: type, adresse: txt(x.adresse, 'adresse', MAX.champ, true), automate: txt(x.automate, 'automate', MAX.champ),
        zone: txt(x.zone, 'zone / équipement', MAX.champ), valeur: txt(x.valeur, 'valeur forcée', MAX.champ), motif: txt(x.motif, 'motif / risque', MAX.note, true),
        posePar: txt(x.posePar, 'posé par', MAX.responsable) || ctx.par, pose: { par: ctx.par, le: ctx.le }, leve: null
      });
    },
    leverForcage: function (doc, x, ctx) {
      var f = trouver(doc.forcages, x.id, 'Forçage');
      if (f.leve) throw Refus('Ce forçage est déjà levé.');
      f.leve = { par: ctx.par, le: ctx.le, commentaire: txt(x.commentaire, 'commentaire', MAX.note) };
    },
    noter: function (doc, x, ctx) {
      doc.notes.push({ id: ctx.id('not'), texte: txt(x.texte, 'note', MAX.texte, true), details: txt(x.details, 'détails', MAX.note), par: ctx.par, le: ctx.le,
        origine: x.origine && (x.origine.rdv || x.origine.mail) ? { rdv: x.origine.rdv ? String(x.origine.rdv).slice(0, 200) : undefined, mail: x.origine.mail ? String(x.origine.mail).slice(0, 200) : undefined } : undefined });
    },
    promouvoirNote: function (doc, x, ctx) {
      var n = trouver(doc.notes, x.id, 'Note');
      if (n.promu) throw Refus('Cette note est déjà devenue une action.');
      OPS.ajouterAction(doc, { texte: n.texte + (n.details ? ' — ' + n.details : ''), responsable: x.responsable, echeance: x.echeance }, ctx);
      n.promu = doc.actions[doc.actions.length - 1].id;
    },
    rattacherRdv: function (doc, x, ctx) {
      var e = x.evenement || {};
      var id = txt(e.id, 'identifiant du rendez-vous', 300, true);
      if (doc.rdv.some(function (r) { return r.eventId === id && r.debut === e.debut; })) throw Refus('Rendez-vous déjà rattaché à ce projet.');
      doc.rdv.push({ id: ctx.id('rdv'), eventId: id, titre: txt(e.titre, 'titre', MAX.champ, true), debut: String(e.debut || ''), fin: String(e.fin || ''),
        journee: !!e.journee, lieu: txt(e.lieu, 'lieu', MAX.champ), rattache: { par: ctx.par, le: ctx.le } });
    },
    detacherRdv: function (doc, x) { trouver(doc.rdv, x.id, 'Rendez-vous'); doc.rdv = doc.rdv.filter(function (r) { return r.id !== x.id; }); },
    rattacherMail: function (doc, x, ctx) {
      var m = x.mail || {};
      var id = txt(m.threadId, 'identifiant du fil', 200, true);
      if (doc.mails.some(function (r) { return r.threadId === id; })) throw Refus('Mail déjà rattaché à ce projet.');
      doc.mails.push({ id: ctx.id('mel'), threadId: id, sujet: txt(m.sujet, 'sujet', MAX.champ), de: txt(m.de, 'expéditeur', MAX.champ), date: String(m.date || ''),
        extrait: txt(String(m.extrait || '').slice(0, 300), 'extrait', 300), lien: /^https:\/\/mail\.google\.com\//.test(String(m.lien || '')) ? String(m.lien) : '', rattache: { par: ctx.par, le: ctx.le } });
    },
    /** Préparation de la réunion : présents (gardés d'un CR à l'autre), prochaine réunion, libellé du CR. */
    majReunion: function (doc, x) {
      var cr = blocCR(doc);
      if (a(x, 'presents')) cr.presents = txt(x.presents, 'présents', MAX.note);
      if (a(x, 'prochaine')) cr.prochaine = txt(x.prochaine, 'prochaine réunion', MAX.champ);
      if (a(x, 'libelle')) cr.libelle = txt(x.libelle, 'libellé du CR', MAX.champ);
    },
    /** ✎ n° : fixe le numéro du prochain CR (un numéro déjà émis est accepté mais signalé dans le contenu du CR). */
    fixerNumeroCR: function (doc, x) {
      var n = parseInt(x.numero, 10);
      if (!(n >= 1 && n <= 9999)) throw Refus('Numéro de CR invalide (1 à 9999).');
      blocCR(doc).prochainNumero = n;
    },
    /**
     * Émet le CR n°N : fige un instantané (contenu du CR à cet instant), consomme le numéro, vide « prochaine réunion ».
     * Ce qui était « nouveau depuis le dernier CR » ne l'est plus après l'émission.
     */
    emettreCR: function (doc, x, ctx) {
      var cr = blocCR(doc), jour = /^\d{4}-\d{2}-\d{2}$/.test(String(x.aujourdhui || '')) ? x.aujourdhui : ctx.le.slice(0, 10);
      var contenu = contenuCR(doc, jour, ctx.le);
      cr.emis.push({ id: ctx.id('cr'), numero: cr.prochainNumero, le: ctx.le, par: ctx.par, libelle: cr.libelle, presents: cr.presents, prochaine: cr.prochaine,
        compte: contenu.compte, instantane: contenu, pdf: null });
      cr.prochainNumero = cr.prochainNumero + 1;
      cr.prochaine = '';
    },
    /** Le serveur note le PDF déposé sur Drive pour un CR émis. */
    noterPdfCR: function (doc, x) {
      var e = trouver(blocCR(doc).emis, x.id, 'CR');
      e.pdf = { fichier: txt(x.fichier, 'fichier', 200, true), nom: txt(x.nom, 'nom', MAX.champ), lien: /^https:\/\/(drive|docs)\.google\.com\//.test(String(x.lien || '')) ? String(x.lien) : '' };
    },
    detacherMail: function (doc, x) { trouver(doc.mails, x.id, 'Mail'); doc.mails = doc.mails.filter(function (r) { return r.id !== x.id; }); }
  };

  var DESCRIPTIONS = {
    ajouterAction: function (x) { return (x.type === 'info' ? 'Info : ' : 'Action : ') + String(x.texte || '').slice(0, 80); },
    modifierAction: function (x) { return 'Modification d\'une action (' + Object.keys(x.champs || {}).join(', ') + ')'; },
    reporterAction: function () { return 'Report d\'une échéance'; },
    terminerAction: function (x) { return x.fait === false ? 'Action rouverte' : 'Action terminée'; },
    commenterAction: function () { return 'Commentaire sur une action'; },
    supprimerAction: function () { return 'Action supprimée'; },
    archiverTermines: function () { return 'Archivage des actions terminées'; },
    poserForcage: function (x) { return 'Forçage posé : ' + String(x.adresse || ''); },
    leverForcage: function () { return 'Forçage levé'; },
    noter: function (x) { return 'Note : ' + String(x.texte || '').slice(0, 80); },
    promouvoirNote: function () { return 'Note transformée en action'; },
    rattacherRdv: function (x) { return 'Rendez-vous rattaché : ' + String((x.evenement || {}).titre || '').slice(0, 80); },
    detacherRdv: function () { return 'Rendez-vous détaché'; },
    rattacherMail: function (x) { return 'Mail rattaché : ' + String((x.mail || {}).sujet || '').slice(0, 80); },
    detacherMail: function () { return 'Mail détaché'; },
    majReunion: function () { return 'Préparation du compte rendu'; },
    fixerNumeroCR: function (x) { return 'Prochain CR numéroté ' + x.numero; },
    emettreCR: function () { return 'Compte rendu émis'; },
    noterPdfCR: function () { return 'PDF du compte rendu déposé'; }
  };


  /* ---------- Compte rendu ---------- */
  function dernierCR(doc) { var e = (doc.cr && doc.cr.emis) || []; return e.length ? e[e.length - 1] : null; }
  /** Marquages par rapport au dernier CR émis. Sans CR émis, tout est « nouveau » dans le suivi, mais rien n'est marqué au CR n°1. */
  function depuisCR(doc) {
    var d = dernierCR(doc), depuis = d ? d.le : '';
    return {
      dernier: d,
      nouveau: function (el) { return !d || String(el.cree && el.cree.le || el.le || '') > depuis; },
      cloturee: function (act) { return !!(d && act.termine && act.termine.le > depuis); },
      /** Échéance d'avant les reports faits depuis le dernier CR (« était le … »), ou null. */
      etait: function (act) {
        if (!d) return null;
        var r = (act.reports || []).filter(function (x) { return x.le > depuis; });
        return r.length && r[0].de !== act.echeance ? r[0].de : null;
      }
    };
  }
  /** Contenu du CR à cet instant : ce que montrent l'aperçu, le document imprimé et l'instantané figé à l'émission. */
  function contenuCR(doc, aujourdhui, maintenant) {
    var cr = doc.cr || { presents: '', prochaine: '', libelle: '', prochainNumero: 1, emis: [] }, m = depuisCR(doc), premier = !m.dernier;
    var marque = function (act) { return premier ? '' : m.nouveau(act) ? 'nouveau' : ''; };
    var ligne = function (act) {
      var e = etat(act, aujourdhui);
      return { id: act.id, texte: act.texte, responsable: act.responsable || '', echeance: act.echeance || null, statut: act.statut, etat: e,
        reports: (act.reports || []).filter(function (r) { return r.a > r.de; }).length, echeanceInitiale: act.echeanceInitiale || null,
        nouveau: marque(act) === 'nouveau', etait: premier ? null : m.etait(act), cloturee: premier ? false : m.cloturee(act), termine: act.termine ? act.termine.le : null };
    };
    var actives = trier(doc.actions, aujourdhui).filter(function (z) { return z.type !== 'info'; });
    var requises = actives.filter(function (z) { return z.statut !== 'termine'; }).map(ligne);
    var terminees = actives.filter(function (z) { return z.statut === 'termine'; }).map(ligne);
    var depuis = m.dernier ? m.dernier.le : '';
    var journal = doc.actions.filter(function (z) { return z.type === 'info' && !z.archive; }).map(function (z) { return { le: z.cree.le, texte: z.texte, par: z.cree.par, nouveau: !premier && m.nouveau(z) }; })
      .concat(doc.notes.map(function (n) { return { le: n.le, texte: n.texte + (n.details ? ' — ' + n.details : ''), par: n.par, nouveau: !premier && m.nouveau(n) }; }))
      .filter(function (j) { return !depuis || j.le > depuis; })
      .sort(function (p, q) { return String(q.le).localeCompare(String(p.le)); });
    var rdv = doc.rdv.filter(function (r) { return !depuis || r.debut > depuis || r.debut.slice(0, 10) >= aujourdhui; })
      .map(function (r) { return { titre: r.titre, debut: r.debut, journee: r.journee, lieu: r.lieu, avenir: r.debut.slice(0, 10) >= aujourdhui }; })
      .sort(function (p, q) { return p.debut.localeCompare(q.debut); });
    // « Prochaine réunion » : la saisie l'emporte ; sinon le prochain rendez-vous rattaché (mis en forme par l'affichage, à l'heure locale).
    var prochaine = cr.prochaine || '', r1 = rdv.filter(function (r) { return r.avenir; })[0];
    return {
      numero: cr.prochainNumero, numeroDejaEmis: (cr.emis || []).some(function (e) { return e.numero === cr.prochainNumero; }),
      precedent: m.dernier ? { numero: m.dernier.numero, le: m.dernier.le } : null, edite: maintenant || '', libelle: cr.libelle, presents: cr.presents, prochaine: prochaine,
      prochaineRdv: !prochaine && r1 ? { titre: r1.titre, debut: r1.debut, journee: r1.journee } : null,
      requises: requises, terminees: terminees, journal: journal, rdv: rdv,
      forcages: doc.forcages.filter(function (f) { return !f.leve; }).map(function (f) { return { adresse: f.adresse, automate: f.automate, zone: f.zone, motif: f.motif, pose: f.pose.le }; }),
      compte: { requises: requises.length, terminees: terminees.length, notes: journal.length, clotures: terminees.filter(function (z) { return z.cloturee; }).length,
        reports: requises.filter(function (z) { return z.etait; }).length, nouvelles: requises.filter(function (z) { return z.nouveau; }).length }
    };
  }

  /** Applique une opération sur le document (modifié en place). ctx = { par, le (ISO), op }. */
  function appliquer(doc, x, ctx) {
    if (!x || !a(OPS, x.operation)) throw Refus('Opération inconnue : ' + (x && x.operation));
    var base = String(ctx.op || '').replace(/^op-/, ''), n = 0;
    if (!base) throw Refus('Identifiant de modification manquant.');
    var c = { par: ctx.par, le: ctx.le, id: function (prefixe) { n++; return prefixe + '-' + base + (n > 1 ? '-' + n : ''); } };
    OPS[x.operation](doc, x, c);
    return doc;
  }

  /** État d'une action à une date : 'retard' | 'aujourdhui' | 'demain' | 'semaine' | 'plustard' | 'sans' | 'debloquer' | 'encours' | 'termine'. */
  function etat(act, aujourdhui) {
    if (act.type === 'info' || act.statut === 'termine') return 'termine';
    if (act.statut === 'a-valider') return 'debloquer';
    if (act.statut === 'en-cours') return 'encours';
    if (!act.echeance) return 'sans';
    if (act.echeance < aujourdhui) return 'retard';
    if (act.echeance === aujourdhui) return 'aujourdhui';
    if (act.echeance === plusJours(aujourdhui, 1)) return 'demain';
    if (act.echeance <= finSemaine(aujourdhui)) return 'semaine';
    return 'plustard';
  }

  var ORDRE = { retard: 0, encours: 1, debloquer: 2, aujourdhui: 3, demain: 4, semaine: 5, plustard: 6, sans: 7, termine: 8 };
  /** Actions actives triées : retard, en cours, à valider, aujourd'hui… puis échéance. */
  function trier(actions, aujourdhui) {
    return actions.filter(function (z) { return !z.archive; }).slice().sort(function (p, q) {
      var d = ORDRE[etat(p, aujourdhui)] - ORDRE[etat(q, aujourdhui)];
      return d || String(p.echeance || '9999').localeCompare(String(q.echeance || '9999')) || String(p.cree && p.cree.le).localeCompare(String(q.cree && q.cree.le));
    });
  }

  /** Saisie rapide : « @Nom » = responsable, « #JJ/MM[/AAAA] » = échéance, « /i » ou « /a » en tête = info ou action. */
  function analyserSaisie(texte, aujourdhui) {
    var t = String(texte || '').trim(), r = { type: 'action', responsable: '', echeance: null };
    var m = /^\/(a|i)\s+/i.exec(t);
    if (m) { r.type = m[1].toLowerCase() === 'i' ? 'info' : 'action'; t = t.slice(m[0].length); }
    m = /(^|\s)@([A-Za-zÀ-ÿ0-9_.-]+)/.exec(t);
    if (m) { r.responsable = m[2]; t = (t.slice(0, m.index) + m[1] + t.slice(m.index + m[0].length)).trim(); }
    m = /(^|\s)#(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/.exec(t);
    if (m) {
      var an = m[4] ? (m[4].length === 2 ? '20' + m[4] : m[4]) : aujourdhui.slice(0, 4);
      var j = an + '-' + ('0' + m[3]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
      if (!isNaN(new Date(j + 'T12:00:00Z')) && new Date(j + 'T12:00:00Z').toISOString().slice(0, 10) === j) {
        r.echeance = j; t = (t.slice(0, m.index) + m[1] + t.slice(m.index + m[0].length)).trim();
      }
    }
    r.texte = t.replace(/\s{2,}/g, ' ');
    return r;
  }

  return {
    STATUTS: STATUTS, LIBELLES: LIBELLES, TYPES_FORCAGE: TYPES_FORCAGE, OPERATIONS: Object.keys(OPS),
    vide: vide, appliquer: appliquer, decrire: function (x) { return a(DESCRIPTIONS, x && x.operation) ? DESCRIPTIONS[x.operation](x) : 'Modification'; },
    etat: etat, trier: trier, analyserSaisie: analyserSaisie, plusJours: plusJours, finSemaine: finSemaine,
    dernierCR: dernierCR, depuisCR: depuisCR, contenuCR: contenuCR
  };
})();
