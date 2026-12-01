/* Règles du Suivi chantier : UN SEUL code, exécuté à l'identique par le serveur (copié en .gs à la construction)
   et par le navigateur (saisie hors ligne, Cockpit). Aucune dépendance : ni Apps Script, ni DOM.
   Les dates sont des textes 'AAAA-MM-JJ' ; « aujourd'hui » est toujours passé en paramètre (fuseau de l'appelant).
   Les identifiants des éléments créés dérivent de l'identifiant de la modification (op) : le navigateur hors ligne
   et le serveur obtiennent le même id, donc un geste fait sur une action saisie hors ligne reste valable. */
var CHANTIER_ = (function () {
  var STATUTS = ['a-faire', 'planifie', 'en-cours', 'a-valider', 'termine'];
  var LIBELLES = { 'a-faire': 'À faire', planifie: 'Planifié', 'en-cours': 'En cours', 'a-valider': 'À valider', termine: 'Terminé' };
  // Types de forçage, dans l'ordre et avec les libellés de la v19 (CK_TYPES_SHUNT).
  var TYPES_FORCAGE = ['forcage', 'shunt', 'pontage', 'simulation', 'inhibition', 'autre'];
  var LIBELLES_FORCAGE = { forcage: 'Forçage', shunt: 'Shunt', pontage: 'Pontage', simulation: 'Simulation', inhibition: 'Défaut inhibé', autre: 'Autre' };
  /** Au-delà de ce nombre de jours sans écriture, un projet qui a des actions ouvertes « dort » (v19 OUBLI_JOURS_DORMANT). */
  var JOURS_DORMANT = 30;
  var MAX = { texte: 2000, responsable: 40, posePar: 80, note: 2000, champ: 200, photos: 100, supprimees: 30, import: 500, notesImport: 50, instantane: 1000000 };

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
  /** Photo d'une action ou d'une info : { el, photo }. Cherche aussi dans les CR émis (réimpression d'un ancien CR). */
  function trouverPhoto(doc, id) {
    for (var i = 0; i < doc.actions.length; i++) {
      var ph = doc.actions[i].photos || [];
      for (var k = 0; k < ph.length; k++) if (ph[k].id === id) return { el: doc.actions[i], photo: ph[k] };
    }
    var emis = (doc.cr && doc.cr.emis) || [];
    for (var e = emis.length - 1; e >= 0; e--) {
      var c = emis[e].instantane || {}, lignes = [].concat(c.requises || [], c.terminees || [], c.journal || []);
      for (var l = 0; l < lignes.length; l++) {
        var pl = lignes[l].photos || [];
        for (var m = 0; m < pl.length; m++) if (pl[m].id === id) return { el: null, photo: pl[m] };
      }
    }
    return null;
  }

  /** Clé d'un responsable : espaces réduits, accents retirés, majuscules (« Éric », « eric  » → « ERIC »), comme en v19. */
  function cleResp(nom) { return String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase(); }
  var ecriture = function (nom) { return String(nom || '').replace(/\s+/g, ' ').trim(); };
  /** Libellé d'un responsable : l'écriture la plus fréquente ; à égalité, celle en capitales (sigles), puis l'ordre alphabétique. */
  function libelleResp(compte, cle) {
    var e = Object.keys(compte);
    if (!e.length) return cle;
    e.sort(function (p, q) { return compte[q] - compte[p] || ((q === q.toUpperCase()) - (p === p.toUpperCase())) || p.localeCompare(q, 'fr'); });
    return e[0];
  }
  /** Notes dans l'ordre du fil : chaque note suivie de ses réponses (une réponse orpheline reste à sa place). */
  function filNotes(notes) {
    notes = notes || [];
    var ids = {}, r = [];
    notes.forEach(function (n) { ids[n.id] = true; });
    notes.forEach(function (n) {
      if (n.reponseA && ids[n.reponseA]) return;
      r.push(n);
      notes.forEach(function (z) { if (z.reponseA === n.id) r.push(z); });
    });
    return r;
  }
  /** Photos d'un élément pour un CR : légende seule, sans marque de nouveauté (v19 imgCR). */
  var photosDe = function (el) { return (el.photos || []).map(function (p) { return { id: p.id, legende: p.legende || '', fichier: p.fichier || null }; }); };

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

  var HORO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
  function plusMinutes(iso, n) { var t = Date.parse(iso); return isNaN(t) ? iso : new Date(t + n * 60000).toISOString(); }
  /**
   * Instantané d'un CR calculé par l'appareil (ce qui a été imprimé), relu avant d'être gardé : taille bornée, listes
   * attendues, n° et heure de l'émission, comptes recalculés. Les fichiers Drive des photos viennent du document, jamais
   * de la copie envoyée (une photo ne peut citer que les fichiers du projet). null si absent.
   */
  function instantaneRecu(v, doc, numero, le) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    var brut = JSON.stringify(v);
    if (brut.length > MAX.instantane) throw Refus('Compte rendu trop volumineux pour être enregistré.');
    var c = JSON.parse(brut);
    ['requises', 'terminees', 'journal', 'rdv', 'forcages'].forEach(function (k) { c[k] = Array.isArray(c[k]) ? c[k].filter(function (o) { return o && typeof o === 'object' && !Array.isArray(o); }) : []; });
    c.numero = numero; c.edite = le;
    [].concat(c.requises, c.terminees, c.journal).forEach(function (l) {
      l.photos = (Array.isArray(l.photos) ? l.photos : []).filter(function (p) { return p && typeof p.id === 'string'; }).slice(0, MAX.photos).map(function (p) {
        var t = trouverPhoto(doc, p.id);
        return { id: p.id.slice(0, 200), legende: String(p.legende || '').slice(0, MAX.champ), fichier: (t && t.photo.fichier) || null };
      });
    });
    c.compte = compteCR(c.requises, c.terminees, c.journal);
    return c;
  }
  /**
   * État imprimé d'un CR (v19 crEmettre_ etat) : { id: [statut, échéance] } pour chaque action, info ('info') et note
   * ('note') du contenu imprimé. Lu par depuisCR : ce qui était imprimé n'est plus « nouveau », quelle que soit l'heure
   * que le serveur a posée en recevant la saisie (hors ligne, horloge de l'appareil décalée).
   * Avec doc (serveur, à l'émission), les actions archivées et les éléments supprimés y sont aussi notés ('archive') :
   * v19 remet isNew à zéro sur TOUT le projet à l'émission ; remis par ↩ après le CR, ils ne redeviennent pas nouveaux.
   * notesSures : toutes les notes imprimées portent leur id (un instantané d'un client plus ancien n'en a pas).
   */
  function vusDe(c, doc) {
    var vus = {}, n = 0, notesSures = true;
    var noter = function (id, v) { if (typeof id === 'string' && id && n < 20000 && !a(vus, id.slice(0, 200))) { vus[id.slice(0, 200)] = v; n++; } };
    var lignes = function (l, info) {
      (Array.isArray(l) ? l : []).forEach(function (z) {
        if (!z || typeof z !== 'object') return;
        noter(z.id, info ? ['info', ''] : [String(z.statut || '').slice(0, 20), /^\d{4}-\d{2}-\d{2}$/.test(String(z.echeance || '')) ? String(z.echeance) : '']);
        (Array.isArray(z.notes) ? z.notes : []).forEach(function (nt) {
          if (!nt || typeof nt !== 'object') return;
          if (typeof nt.id !== 'string' || !nt.id) notesSures = false;
          noter(nt.id, ['note', '']);
        });
      });
    };
    lignes(c.requises); lignes(c.terminees); lignes(c.journal, true);
    if (doc) (doc.actions || []).filter(function (z) { return z.archive; }).concat(doc.supprimees || []).forEach(function (z) { if (z) noter(z.id, ['archive', '']); });
    return { vus: vus, notesSures: notesSures };
  }
  function compteCR(requises, terminees, journal) {
    return { requises: requises.length, terminees: terminees.length, notes: journal.length, clotures: terminees.filter(function (z) { return z.cloturee; }).length,
      reports: requises.filter(function (z) { return z.etait; }).length, nouvelles: requises.filter(function (z) { return z.nouveau; }).length,
      photos: [].concat(requises, terminees, journal).reduce(function (n, z) { return n + (z.photos || []).length; }, 0) };
  }
  /** Trace { par, le } relue d'une copie venue du navigateur ; illisible : celle du geste en cours. */
  function trace(t, ctx) {
    return t && typeof t === 'object' && HORO.test(String(t.le || '')) ? { par: String(t.par || '').slice(0, 200), le: String(t.le) } : { par: ctx.par, le: ctx.le };
  }
  /**
   * Remet un élément d'après sa copie d'avant (↩). Seuls les champs qu'un geste peut changer sont repris de la copie ;
   * le type, la création, les photos et le lien au rendez-vous viennent du document (élément actuel ou copie supprimée).
   */
  function remettreAction(doc, o, ctx) {
    var id = String(o.id || ''), i = -1;
    for (var k = 0; k < doc.actions.length; k++) if (doc.actions[k].id === id) i = k;
    var tombe = i < 0 ? (doc.supprimees || []).filter(function (z) { return z.id === id; })[0] : null;
    var base = i >= 0 ? doc.actions[i] : tombe;
    if (!base) throw Refus('Élément introuvable (supprimé depuis trop longtemps ?) : rien n\'a été remis.');
    var info = base.type === 'info';
    var r = { id: base.id, type: base.type, texte: txt(o.texte, 'texte', MAX.texte, true), responsable: txt(o.responsable, 'responsable', MAX.responsable).replace(/^@/, ''),
      echeance: info ? null : date(o.echeance, 'échéance'), statut: info ? 'termine' : STATUTS.indexOf(o.statut) >= 0 ? o.statut : 'a-faire', notes: [], cree: base.cree };
    if (!info && o.echeanceInitiale) r.echeanceInitiale = date(o.echeanceInitiale, 'échéance initiale');
    if (!info && Array.isArray(o.reports) && o.reports.length) r.reports = o.reports.slice(0, 500).map(function (p) { return { de: date(p.de, 'report'), a: date(p.a, 'report'), le: trace(p, ctx).le, par: trace(p, ctx).par }; });
    if (!info && r.statut === 'termine') r.termine = trace(o.termine, ctx);
    if (o.archive && !info) r.archive = trace(o.archive, ctx);
    if (o.attribue) r.attribue = trace(o.attribue, ctx);
    if (base.origine) r.origine = base.origine;
    if (base.importDe) r.importDe = base.importDe;
    if (base.photos) r.photos = base.photos;
    // Fiches d'intervention déjà validées (règle « À valider ») : une action remise par ↩ n'est pas reforcée pour autant.
    if (Array.isArray(base.intervValidees)) r.intervValidees = base.intervValidees;
    // Notes : celles encore là gardent leur texte et leur auteur ; une note supprimée par le geste est reprise de la copie.
    var connues = {}, ids = {};
    (base.notes || []).forEach(function (n) { connues[n.id] = n; });
    (Array.isArray(o.notes) ? o.notes : []).slice(0, 500).forEach(function (n) {
      var nid = String(n && n.id || '');
      if (!/^com-[A-Za-z0-9_-]{1,120}$/.test(nid) || ids[nid]) return;
      var c = connues[nid], note = c ? { id: nid, texte: c.texte, par: c.par, le: c.le } : { id: nid, texte: txt(n.texte, 'note', MAX.note, true), par: trace(n, ctx).par, le: trace(n, ctx).le };
      if (n.reponseA) note.reponseA = String(n.reponseA);
      ids[nid] = true; r.notes.push(note);
    });
    r.notes = r.notes.filter(function (n) { return !n.reponseA || ids[n.reponseA]; });
    r.modifie = { par: ctx.par, le: ctx.le };
    if (i >= 0) doc.actions[i] = r;
    else { doc.actions.push(r); doc.supprimees = doc.supprimees.filter(function (z) { return z.id !== id; }); }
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
      if (a(c, 'responsable')) {
        var nouveauResp = txt(c.responsable, 'responsable', MAX.responsable).replace(/^@/, '');
        // Attribuée à quelqu'un d'autre : elle redevient « nouvelle » pour ce responsable (CR par responsable).
        // Comme v19 (saveEditAction : isNewResp:true à chaque changement) : elle n'est plus « vue » par personne, même par
        // quelqu'un qui l'avait déjà reçue imprimée et à qui elle revient (Éric → Paul → Éric).
        if (nouveauResp && cleResp(nouveauResp) !== cleResp(act.responsable)) {
          act.attribue = { par: ctx.par, le: ctx.le };
          Object.keys(doc.crResp || {}).forEach(function (k) {
            var e = doc.crResp[k];
            if (e && Array.isArray(e.vus)) e.vus = e.vus.filter(function (v) { return v !== act.id; });
          });
        }
        act.responsable = nouveauResp;
      }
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
    /** Note datée sur une action ou une info ; x.reponseA = note à laquelle on répond (fil sur 2 niveaux, comme en v19). */
    commenterAction: function (doc, x, ctx) {
      var act = action(doc, x.id), parent = null;
      act.notes = act.notes || [];
      if (x.reponseA) {
        parent = trouver(act.notes, x.reponseA, 'Note');
        if (parent.reponseA) parent = trouver(act.notes, parent.reponseA, 'Note');   // on répond à la note, jamais à une réponse
      }
      var n = { id: ctx.id('com'), texte: txt(x.texte, 'note', MAX.note, true), par: ctx.par, le: ctx.le };
      if (parent) n.reponseA = parent.id;
      act.notes.push(n);
    },
    /** Supprime une note (et ses réponses) ou une réponse. */
    supprimerNote: function (doc, x) {
      var act = action(doc, x.id);
      trouver(act.notes || [], x.note, 'Note');
      act.notes = act.notes.filter(function (n) { return n.id !== x.note && n.reponseA !== x.note; });
    },
    /** Supprime un élément ; sa copie est gardée (30 dernières) pour que ↩ Annuler le remette avec ses photos. */
    supprimerAction: function (doc, x) {
      var act = action(doc, x.id);
      doc.actions = doc.actions.filter(function (z) { return z.id !== x.id; });
      doc.supprimees = (doc.supprimees || []).filter(function (z) { return z.id !== act.id; }).concat([act]).slice(-MAX.supprimees);
    },
    /**
     * ↩ Annuler (v19 : pile de 30, Ctrl+Z) : remet des éléments tels qu'ils étaient avant un geste.
     * x.actions = copies d'avant (elles remplacent l'élément de même id, ou le remettent s'il a été supprimé) ;
     * x.retirer = éléments créés par le geste ; x.rdv = rendez-vous détachés. Le navigateur ne fournit jamais les
     * photos, la date de création ni le lien au rendez-vous : ils sont repris de l'élément actuel ou de sa copie
     * supprimée. Rien d'autre n'est touché (numéro de CR, forçages, notes du journal).
     */
    remettre: function (doc, x, ctx) {
      var n = 0;
      (Array.isArray(x.retirer) ? x.retirer : []).slice(0, 500).forEach(function (id) {
        var z = doc.actions.filter(function (y) { return y.id === String(id); })[0];
        if (!z) return;   // déjà supprimé
        OPS.supprimerAction(doc, { id: z.id }); n++;
      });
      (Array.isArray(x.actions) ? x.actions : []).slice(0, 500).forEach(function (o) { remettreAction(doc, o || {}, ctx); n++; });
      (Array.isArray(x.rdv) ? x.rdv : []).slice(0, 100).forEach(function (o) {
        o = o || {};
        var id = String(o.id || '');
        if (!/^rdv-[A-Za-z0-9_-]{1,120}$/.test(id)) throw Refus('Rendez-vous invalide : rien n\'a été remis.');
        if (doc.rdv.some(function (r) { return r.id === id || (r.eventId === String(o.eventId || '') && r.debut === String(o.debut || '')); })) return;
        doc.rdv.push({ id: id, eventId: txt(o.eventId, 'identifiant du rendez-vous', 300, true), titre: txt(o.titre, 'titre', MAX.champ, true), debut: String(o.debut || '').slice(0, 40),
          fin: String(o.fin || '').slice(0, 40), journee: !!o.journee, lieu: txt(o.lieu, 'lieu', MAX.champ), rattache: trace(o.rattache, ctx) });
        n++;
      });
      if (!n) throw Refus('Rien à annuler.');
    },
    /**
     * Import (sauvegarde .json ou JSON de l'IA) : crée les éléments décrits, comme une saisie. x.actions = [{ type,
     * texte, responsable, echeance, statut, notes: [{ texte, reponses: [textes] }], archive, source }]. `source` (id
     * d'origine d'une sauvegarde) : un élément déjà présent n'est pas importé une deuxième fois (fusion, pas d'écrasement).
     */
    importerActions: function (doc, x, ctx) {
      var liste = Array.isArray(x.actions) ? x.actions : [];
      if (!liste.length) throw Refus('Rien à importer.');
      if (liste.length > MAX.import) throw Refus(MAX.import + ' éléments au plus par import.');
      liste.forEach(function (o) {
        o = o || {};
        var src = o.source ? String(o.source).slice(0, 120) : '';
        if (src && doc.actions.concat(doc.supprimees || []).some(function (z) { return z.id === src || z.importDe === src; })) return;
        var type = o.type === 'info' ? 'info' : 'action', statut = type === 'info' ? 'termine' : STATUTS.indexOf(o.statut) >= 0 ? o.statut : 'a-faire';
        var act = { id: ctx.id('act'), type: type, texte: txt(o.texte, 'texte', MAX.texte, true), responsable: txt(o.responsable, 'responsable', MAX.responsable).replace(/^@/, ''),
          echeance: type === 'info' ? null : date(o.echeance, 'échéance'), statut: statut, notes: [], cree: { par: ctx.par, le: ctx.le } };
        if (type !== 'info' && statut === 'termine') act.termine = { par: ctx.par, le: ctx.le };
        (Array.isArray(o.notes) ? o.notes : []).slice(0, MAX.notesImport).forEach(function (nt) {
          var t = txt(nt && nt.texte, 'note', MAX.note);
          if (!t) return;
          var note = { id: ctx.id('com'), texte: t, par: ctx.par, le: ctx.le };
          act.notes.push(note);
          (Array.isArray(nt.reponses) ? nt.reponses : []).slice(0, MAX.notesImport).forEach(function (r) {
            var tr = txt(r, 'réponse', MAX.note);
            if (tr) act.notes.push({ id: ctx.id('com'), texte: tr, par: ctx.par, le: ctx.le, reponseA: note.id });
          });
        });
        if (o.archive && type !== 'info') act.archive = { par: ctx.par, le: ctx.le };
        if (src) act.importDe = src;
        doc.actions.push(act);
      });
    },
    archiverTermines: function (doc, x, ctx) {
      var n = 0;
      // Les infos du journal de bord ne s'archivent pas (comme en v19) : seules les actions terminées sont rangées.
      doc.actions.forEach(function (z) { if (z.type !== 'info' && z.statut === 'termine' && !z.archive) { z.archive = { par: ctx.par, le: ctx.le }; n++; } });
      if (!n) throw Refus('Aucune action terminée à archiver.');
    },
    poserForcage: function (doc, x, ctx) {
      var type = TYPES_FORCAGE.indexOf(x.type) >= 0 ? x.type : 'forcage';
      // Comme en v19 (AT_Suivi ckPoser) : seule l'adresse / mnémonique est obligatoire ; « Posé par » (80 caractères) reste
      // vide s'il n'est pas saisi (la trace pose.par garde qui a fait le geste).
      doc.forcages.push({
        id: ctx.id('frc'), type: type, adresse: txt(x.adresse, 'adresse / mnémonique', MAX.champ, true), automate: txt(x.automate, 'automate', MAX.champ),
        zone: txt(x.zone, 'zone / équipement', MAX.champ), valeur: txt(x.valeur, 'valeur forcée', MAX.champ), motif: txt(x.motif, 'motif / risque', MAX.note),
        posePar: txt(x.posePar, 'posé par', MAX.posePar), pose: { par: ctx.par, le: ctx.le }, leve: null
      });
    },
    leverForcage: function (doc, x, ctx) {
      var f = trouver(doc.forcages, x.id, 'Forçage');
      if (f.leve) throw Refus('Ce forçage est déjà levé.');
      f.leve = { par: ctx.par, le: ctx.le, commentaire: txt(x.commentaire, 'commentaire', MAX.note) };
    },
    /** Note du journal du Cockpit ; x.origine.rdv = rendez-vous rattaché à ce projet dont elle parle (« ✎ Noter » de l'agenda). */
    noter: function (doc, x, ctx) {
      if (x.origine && x.origine.rdv && !doc.rdv.some(function (r) { return r.id === x.origine.rdv; })) throw Refus('Rendez-vous introuvable dans ce projet (détaché ?) : rien n\'a été noté.');
      doc.notes.push({ id: ctx.id('not'), texte: txt(x.texte, 'note', MAX.texte, true), details: txt(x.details, 'détails', MAX.note), par: ctx.par, le: ctx.le,
        origine: x.origine && (x.origine.rdv || x.origine.mail) ? { rdv: x.origine.rdv ? String(x.origine.rdv).slice(0, 200) : undefined, mail: x.origine.mail ? String(x.origine.mail).slice(0, 200) : undefined } : undefined });
    },
    promouvoirNote: function (doc, x, ctx) {
      var n = trouver(doc.notes, x.id, 'Note');
      if (n.promu) throw Refus('Cette note est déjà devenue une action.');
      // Comme en v19 : le titre devient le texte de l'action, les détails sa première note, et le lien au rendez-vous suit.
      OPS.ajouterAction(doc, { texte: n.texte, responsable: x.responsable, echeance: x.echeance }, ctx);
      var act = doc.actions[doc.actions.length - 1];
      if (n.details) act.notes.push({ id: ctx.id('com'), texte: n.details, par: ctx.par, le: ctx.le });
      if (n.origine && n.origine.rdv) act.origine = { rdv: n.origine.rdv };
      n.promu = act.id;
    },
    rattacherRdv: function (doc, x, ctx) {
      var e = x.evenement || {};
      var id = txt(e.id, 'identifiant du rendez-vous', 300, true);
      if (doc.rdv.some(function (r) { return r.eventId === id && r.debut === e.debut; })) throw Refus('Rendez-vous déjà rattaché à ce projet.');
      doc.rdv.push({ id: ctx.id('rdv'), eventId: id, titre: txt(e.titre, 'titre', MAX.champ, true), debut: String(e.debut || ''), fin: String(e.fin || ''),
        journee: !!e.journee, lieu: txt(e.lieu, 'lieu', MAX.champ), rattache: { par: ctx.par, le: ctx.le } });
    },
    /** « ↻ Mettre à jour la copie » : le rendez-vous a été déplacé dans l'agenda ; la copie du projet reprend l'événement (sur clic seulement). */
    majRdv: function (doc, x, ctx) {
      var r = trouver(doc.rdv, x.id, 'Rendez-vous'), e = x.evenement || {};
      if (String(e.id || '') !== r.eventId) throw Refus('Ce n\'est pas le même rendez-vous : rien n\'a été modifié.');
      r.titre = txt(e.titre, 'titre', MAX.champ, true); r.debut = String(e.debut || ''); r.fin = String(e.fin || '');
      r.journee = !!e.journee; r.lieu = txt(e.lieu, 'lieu', MAX.champ);
      r.maj = { par: ctx.par, le: ctx.le };
    },
    detacherRdv: function (doc, x) { trouver(doc.rdv, x.id, 'Rendez-vous'); doc.rdv = doc.rdv.filter(function (r) { return r.id !== x.id; }); },
    rattacherMail: function (doc, x, ctx) {
      var m = x.mail || {};
      var id = txt(m.threadId, 'identifiant du fil', 200, true);
      if (doc.mails.some(function (r) { return r.threadId === id; })) throw Refus('Mail déjà rattaché à ce projet.');
      doc.mails.push({ id: ctx.id('mel'), threadId: id, sujet: txt(m.sujet, 'sujet', MAX.champ), de: txt(m.de, 'expéditeur', MAX.champ), date: String(m.date || ''),
        extrait: txt(String(m.extrait || '').slice(0, 300), 'extrait', 300), lien: /^https:\/\/mail\.google\.com\//.test(String(m.lien || '')) ? String(m.lien) : '', rattache: { par: ctx.par, le: ctx.le } });
    },
    /**
     * Préparation de la réunion : présents (gardés d'un CR à l'autre), prochaine réunion, libellé du CR (☰ Gestion des
     * projets), et la case « Déposer chaque CR émis dans le Drive du projet » (v19 archiverAuto, cochée par défaut).
     */
    majReunion: function (doc, x) {
      var cr = blocCR(doc);
      if (a(x, 'presents')) cr.presents = txt(x.presents, 'présents', MAX.note);
      if (a(x, 'prochaine')) cr.prochaine = txt(x.prochaine, 'prochaine réunion', MAX.champ);
      if (a(x, 'libelle')) cr.libelle = txt(x.libelle, 'libellé du CR', MAX.champ);
      if (a(x, 'depotAuto')) cr.depotAuto = x.depotAuto !== false;
    },
    /** ✎ n° : fixe le numéro du prochain CR (un numéro déjà émis est accepté mais signalé dans le contenu du CR). */
    fixerNumeroCR: function (doc, x) {
      var n = parseInt(x.numero, 10);
      if (!(n >= 1 && n <= 9999)) throw Refus('Numéro de CR invalide (1 à 9999).');
      blocCR(doc).prochainNumero = n;
    },
    /**
     * Émet le CR n°N et garde ce qui a été imprimé (v19 crEmettre_ : le n° et l'heure sont fixés au clic, sur l'appareil).
     * x.numero, x.le (heure de l'appareil), x.aujourdhui et x.instantane (contenu calculé par l'appareil) sont enregistrés
     * tels quels, même si l'op part plus tard (hors ligne) ou est rejouée après un CONFLIT : le PDF déposé et la
     * réimpression restent le document remis en réunion. Sans instantané (ancien appel), le contenu est calculé ici.
     * Un numéro pris entre-temps est gardé (jamais renuméroté) ; « Derniers CR émis » signale le doublon. Ce qui était
     * « nouveau depuis le dernier CR » ne l'est plus après l'émission ; « prochaine réunion » est vidée.
     */
    emettreCR: function (doc, x, ctx) {
      var cr = blocCR(doc);
      var le = HORO.test(String(x.le || '')) && String(x.le) <= plusMinutes(ctx.le, 10) ? String(x.le) : ctx.le;
      var jour = /^\d{4}-\d{2}-\d{2}$/.test(String(x.aujourdhui || '')) ? x.aujourdhui : le.slice(0, 10);
      var n = parseInt(x.numero, 10), numero = n >= 1 && n <= 9999 ? n : cr.prochainNumero;
      var deja = cr.emis.some(function (e) { return e.numero === numero; });
      var contenu = instantaneRecu(x.instantane, doc, numero, le) || contenuCR(doc, jour, le);
      // le = heure imprimée (affichage, nom du PDF) ; ref = heure du serveur à l'émission ; vus = état imprimé de chaque
      // élément et note (v19 crEmettre_ etat) : le rouge du CR suivant se juge sur eux, jamais sur l'heure de l'appareil.
      // vusArchives : archivés et supprimés notés ; vusNotes : chaque note imprimée identifiée (sinon, notes jugées à l'heure).
      var v = vusDe(contenu, doc);
      var e = { id: ctx.id('cr'), numero: numero, le: le, ref: ctx.le, vus: v.vus, vusArchives: true, vusNotes: v.notesSures, par: ctx.par, libelle: String(contenu.libelle || ''), presents: String(contenu.presents || ''), prochaine: String(contenu.prochaine || ''),
        compte: contenu.compte, instantane: contenu, pdf: null };
      // v19 « (n° repris volontairement) » : numéro déjà émis, repris par « ✎ n° » avant d'imprimer
      if (deja && x.reprise === true) e.reprise = true;
      if (cr.depotAuto === false) e.depot = false;   // case « Déposer chaque CR émis » décochée : pas de dépôt automatique
      cr.emis.push(e);
      cr.prochainNumero = Math.max(cr.prochainNumero, numero + 1);
      cr.prochaine = '';
    },
    /**
     * Le serveur note le fichier déposé sur Drive pour un CR émis : voie 'direct' (PDF) ou 'html' (conversion refusée
     * par Google, document déposé en HTML ; « Réessayer » le remplace par un PDF).
     */
    noterPdfCR: function (doc, x) {
      var e = trouver(blocCR(doc).emis, x.id, 'CR');
      e.pdf = { fichier: txt(x.fichier, 'fichier', 200, true), nom: txt(x.nom, 'nom', MAX.champ), lien: /^https:\/\/(drive|docs)\.google\.com\//.test(String(x.lien || '')) ? String(x.lien) : '',
        voie: x.voie === 'html' ? 'html' : 'direct' };
    },
    detacherMail: function (doc, x) { trouver(doc.mails, x.id, 'Mail'); doc.mails = doc.mails.filter(function (r) { return r.id !== x.id; }); },
    /**
     * CR par responsable généré : ce qui était « nouveau » pour cette personne dans ce projet ne l'est plus
     * (v19 printCRResponsable : isNewResp remis à zéro sur ce qui a été imprimé pour elle).
     * x.le = heure de l'impression (affichage) ; x.vus = ids des lignes et des notes imprimées pour cette personne dans ce
     * projet. Gardés : ref = heure du SERVEUR à la réception, vus = ces ids (réunis à ceux des impressions précédentes,
     * bornés aux éléments du projet). Le rouge suivant se juge sur vus, jamais sur une heure : une saisie hors ligne
     * imprimée avant d'arriver au serveur n'est pas « nouvelle ». Sans x.vus (ancien appel), règle d'avant : heure gardée.
     */
    noterCRResponsable: function (doc, x, ctx) {
      var cle = cleResp(x.responsable);
      if (!cle) throw Refus('Responsable manquant.');
      var le = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(String(x.le || '')) && x.le <= ctx.le ? x.le : ctx.le;
      var libelle = txt(x.libelle, 'responsable', MAX.responsable) || cle;
      doc.crResp = doc.crResp || {};
      // Une impression plus ancienne (op rejouée après un conflit, envoi hors ligne tardif) ne recule jamais la date :
      // sinon ce qui a déjà été remis à la personne redeviendrait « nouveau ».
      var anc = doc.crResp[cle], plusRecente = !anc || !anc.le || le > anc.le;
      if (!Array.isArray(x.vus)) {
        if (plusRecente) doc.crResp[cle] = { le: le, par: ctx.par, libelle: libelle };
        return;
      }
      // Ids encore connus du projet (actions, archivées comprises, supprimées gardées pour ↩, et leurs notes).
      var connus = {};
      (doc.actions || []).concat(doc.supprimees || []).forEach(function (z) {
        if (!z) return;
        connus[z.id] = true;
        (z.notes || []).forEach(function (n) { if (n && n.id) connus[n.id] = true; });
      });
      var vus = [], deja = {};
      (anc && Array.isArray(anc.vus) ? anc.vus : []).concat(x.vus).forEach(function (id) {
        if (typeof id === 'string' && connus[id] && !deja[id] && vus.length < 20000) { deja[id] = true; vus.push(id); }
      });
      doc.crResp[cle] = { le: plusRecente ? le : anc.le, ref: ctx.le, vus: vus, par: plusRecente ? ctx.par : anc.par, libelle: plusRecente ? libelle : anc.libelle };
    },
    /**
     * Photo sur une action ou une info. L'identifiant de la photo dérive de l'op ('pho-<op>') : le navigateur range
     * l'image sous cet identifiant avant l'envoi. Le serveur dépose l'image dans Drive et note `fichier` ; cette
     * opération n'arrive au serveur qu'avec l'image (route envoyerPhoto), jamais seule.
     */
    ajouterPhoto: function (doc, x, ctx) {
      var el = action(doc, x.id);
      el.photos = el.photos || [];
      if (el.photos.length >= MAX.photos) throw Refus(MAX.photos + ' photos au plus par élément.');
      el.photos.push({ id: ctx.id('pho'), legende: txt(x.legende, 'légende', MAX.champ), fichier: null, par: ctx.par, le: ctx.le });
      el.modifie = { par: ctx.par, le: ctx.le };
    },
    legenderPhoto: function (doc, x, ctx) {
      var el = action(doc, x.id), p = trouver(el.photos || [], x.photo, 'Photo');
      p.legende = txt(x.legende, 'légende', MAX.champ);
      el.modifie = { par: ctx.par, le: ctx.le };
    },
    retirerPhoto: function (doc, x, ctx) {
      var el = action(doc, x.id);
      trouver(el.photos || [], x.photo, 'Photo');
      el.photos = el.photos.filter(function (p) { return p.id !== x.photo; });
      el.modifie = { par: ctx.par, le: ctx.le };
    },
    /**
     * Règle « toutes les interventions liées sont terminées → À valider » (v19 intAppliquer_), écrite par l'appareil qui
     * la constate (op automatique, hors ↩). x = { id, fiches: [ids des fiches liées] }. Sans effet, jamais de refus, si
     * l'action n'est plus ouverte ou si cet ensemble de fiches est déjà validé : une action remise « À faire » n'est pas
     * reforcée tant que l'ensemble ne change pas.
     * Au serveur, ctx.fichesInterventions = fiches du document Interventions du projet, lues au moment de l'écriture (v19 :
     * le Suivi relisait les fiches au serveur avant d'appliquer la règle, intRelire_) : la règle n'est posée que si les
     * fiches liées à l'action y sont toutes « Terminée » et forment l'ensemble transmis. Sinon (copie de l'appareil
     * périmée, passage « Terminée » refusé ou en conflit), rien ne change, sans refus. Sans ctx.fichesInterventions
     * (projection sur l'appareil), la copie de l'appareil fait foi.
     */
    validerParInterventions: function (doc, x, ctx) {
      var fiches = (Array.isArray(x.fiches) ? x.fiches : []).map(String).filter(function (id) { return /^int-[A-Za-z0-9_-]{1,120}$/.test(id); }).slice(0, MAX.photos).sort();
      if (!fiches.length) throw Refus('Aucune fiche d\'intervention à prendre en compte.');
      var act = doc.actions.filter(function (z) { return z.id === x.id; })[0];
      if (!act || act.archive || act.type === 'info' || act.statut === 'termine') return;
      if (Array.isArray(ctx.fichesInterventions)) {
        var liees = ctx.fichesInterventions.filter(function (f) { return f && f.actionSuivi && typeof f.actionSuivi === 'object' && f.actionSuivi.id === act.id; });
        var ids = liees.map(function (f) { return String(f.id); }).sort();
        if (!liees.length || !liees.every(function (f) { return f.statut === 'terminee'; })) return;
        if (ids.length !== fiches.length || !ids.every(function (v, i) { return v === fiches[i]; })) return;
      }
      var deja = act.intervValidees;
      if (Array.isArray(deja) && deja.length === fiches.length && deja.every(function (v, i) { return v === fiches[i]; })) return;
      act.statut = 'a-valider';
      act.intervValidees = fiches;
      delete act.termine;
      act.modifie = { par: ctx.par, le: ctx.le };
    }
  };

  var DESCRIPTIONS = {
    ajouterAction: function (x) { return (x.type === 'info' ? 'Info : ' : 'Action : ') + String(x.texte || '').slice(0, 80); },
    modifierAction: function (x) { return 'Modification d\'une action (' + Object.keys(x.champs || {}).join(', ') + ')'; },
    reporterAction: function () { return 'Report d\'une échéance'; },
    terminerAction: function (x) { return x.fait === false ? 'Action rouverte' : 'Action terminée'; },
    commenterAction: function (x) { return x.reponseA ? 'Réponse à une note' : 'Note sur un élément'; },
    supprimerNote: function () { return 'Note supprimée'; },
    supprimerAction: function () { return 'Action supprimée'; },
    remettre: function () { return 'Annulation (↩)'; },
    importerActions: function (x) { return 'Import de ' + ((x.actions || []).length) + ' élément(s)'; },
    archiverTermines: function () { return 'Archivage des actions terminées'; },
    poserForcage: function (x) { return 'Forçage posé : ' + String(x.adresse || ''); },
    leverForcage: function () { return 'Forçage levé'; },
    noter: function (x) { return 'Note : ' + String(x.texte || '').slice(0, 80); },
    promouvoirNote: function () { return 'Note transformée en action'; },
    rattacherRdv: function (x) { return 'Rendez-vous rattaché : ' + String((x.evenement || {}).titre || '').slice(0, 80); },
    majRdv: function (x) { return 'Copie du rendez-vous mise à jour : ' + String((x.evenement || {}).titre || '').slice(0, 80); },
    detacherRdv: function () { return 'Rendez-vous détaché'; },
    rattacherMail: function (x) { return 'Mail rattaché : ' + String((x.mail || {}).sujet || '').slice(0, 80); },
    detacherMail: function () { return 'Mail détaché'; },
    majReunion: function () { return 'Préparation du compte rendu'; },
    fixerNumeroCR: function (x) { return 'Prochain CR numéroté ' + x.numero; },
    emettreCR: function () { return 'Compte rendu émis'; },
    noterPdfCR: function () { return 'PDF du compte rendu déposé'; },
    noterCRResponsable: function (x) { return 'Compte rendu de ' + String(x.libelle || x.responsable || '').slice(0, 40) + ' généré'; },
    ajouterPhoto: function (x) { return 'Photo ajoutée' + (x.legende ? ' : ' + String(x.legende).slice(0, 80) : ''); },
    legenderPhoto: function (x) { return 'Légende de photo : ' + String(x.legende || '').slice(0, 80); },
    retirerPhoto: function () { return 'Photo supprimée'; },
    validerParInterventions: function () { return 'Action à valider : interventions terminées'; }
  };


  /* ---------- Compte rendu ---------- */
  function dernierCR(doc) { var e = (doc.cr && doc.cr.emis) || []; return e.length ? e[e.length - 1] : null; }
  /**
   * Marquages par rapport au dernier CR émis. Sans CR émis, tout est « nouveau » dans le suivi, mais rien n'est marqué au CR n°1.
   * Comme en v19 (crChangements_, isNew remis à zéro à l'émission sur tout le projet), on compare à ce qui a été imprimé
   * (e.vus) : nouveau = absent du CR imprimé (ni imprimé, ni archivé ou supprimé à l'émission) ; clôturée = terminée, et pas
   * terminée au CR ; « était le » = échéance imprimée, changée depuis. Une action absente du CR imprimé (créée après, ou
   * archivée alors et remise par ↩) n'est ni « clôturée » ni « était le » (v19 : `if (!e) return;`).
   * Une note absente du CR est nouvelle si son élément était imprimé ; sinon (élément archivé alors, ou instantané d'un
   * client plus ancien, sans id de note) elle l'est si elle est postérieure à l'heure du SERVEUR à l'émission (e.ref),
   * jamais à l'heure de l'appareil (e.le), qui peut être celle d'une impression hors ligne ou d'une horloge décalée.
   * Un CR sans e.vus (ancien) se juge sur e.le.
   */
  function depuisCR(doc) {
    var d = dernierCR(doc), depuis = d ? d.le : '';
    var vus = d && d.vus && typeof d.vus === 'object' ? d.vus : null, ref = d ? String(d.ref || d.le) : '';
    var vu = function (id) { return vus && typeof id === 'string' && a(vus, id) && Array.isArray(vus[id]) ? vus[id] : null; };
    /** État imprimé d'une ligne du CR (pas une marque « archivé / supprimé à l'émission »). */
    var imprime = function (id) { var s = vu(id); return s && s[0] !== 'archive' ? s : null; };
    return {
      dernier: d,
      nouveau: function (el) {
        if (!d) return true;
        var t = String(el.cree && el.cree.le || el.le || '');
        if (!vus) return t > depuis;
        if (vu(el.id)) return false;
        // absent du CR : créé après, ou pas encore connu de l'appareil (v19 : isNew gardé). CR émis avant que les archivés
        // et supprimés soient notés (sans vusArchives) : un élément archivé n'est nouveau que créé après l'émission.
        return d.vusArchives === true || !el.archive || t > ref;
      },
      noteNouvelle: function (n, el) {
        if (!d) return true;
        if (!vus) return String(n.le || '') > depuis;
        if (vu(n.id)) return false;
        return d.vusNotes === true && el && imprime(el.id) ? true : String(n.le || '') > ref;
      },
      cloturee: function (act) {
        if (!d || !act.termine) return false;
        if (vus) { var s = imprime(act.id); return !!s && s[0] !== 'termine'; }
        return String(act.termine.le) > depuis;
      },
      /** Échéance d'avant les reports faits depuis le dernier CR (« était le … »), ou null. */
      etait: function (act) {
        if (!d) return null;
        if (vus) { var s = imprime(act.id); return s && s[1] && act.echeance && s[1] !== act.echeance ? s[1] : null; }
        var r = (act.reports || []).filter(function (x) { return x.le > depuis; });
        return r.length && r[0].de !== act.echeance ? r[0].de : null;
      }
    };
  }
  /** Instant (ms) d'un début de rendez-vous ; une date seule ('AAAA-MM-JJ', journée entière) = minuit à l'heure locale. */
  function instantRdv(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : Date.parse(String(s || ''));
  }
  /**
   * Contenu du CR à cet instant : ce que montrent l'aperçu, le document imprimé et l'instantané figé à l'émission
   * (v19 renderExport). Actions requises dans l'ordre v19 : en retard, en cours, à valider, à faire, planifié, puis
   * échéance ; terminées puis journal de bord (toutes les infos non archivées), des plus récentes aux plus anciennes ;
   * rendez-vous passés depuis le CR précédent (début entre son émission et maintenant) puis à venir.
   */
  function contenuCR(doc, aujourdhui, maintenant) {
    var cr = doc.cr || { presents: '', prochaine: '', libelle: '', prochainNumero: 1, emis: [] }, m = depuisCR(doc), premier = !m.dernier;
    var depuis = m.dernier ? m.dernier.le : '';
    // Notes (fil de commentaires) et photos de chaque élément, reprises sous la ligne dans le CR.
    var notesDe = function (el) { return filNotes(el.notes).map(function (n) { return { id: n.id, texte: n.texte, par: n.par, le: n.le, reponseA: n.reponseA || null, nouveau: !premier && m.noteNouvelle(n, el) }; }); };
    var ligne = function (act) {
      return { id: act.id, texte: act.texte, responsable: act.responsable || '', echeance: act.echeance || null, statut: act.statut, etat: etat(act, aujourdhui),
        reports: (act.reports || []).filter(function (r) { return r.a > r.de; }).length, echeanceInitiale: act.echeanceInitiale || null,
        nouveau: !premier && m.nouveau(act), etait: premier ? null : m.etait(act), cloturee: premier ? false : m.cloturee(act), termine: act.termine ? act.termine.le : null,
        notes: notesDe(act), photos: photosDe(act) };
    };
    var tri = trierSuivi(doc.actions, aujourdhui);
    var requises = tri.ouvertes.map(ligne), terminees = tri.terminees.map(ligne);
    // Journal de bord = les infos seulement, comme en v19 : les notes du journal du Cockpit n'entrent jamais dans le CR.
    var journal = doc.actions.filter(function (z) { return z.type === 'info' && !z.archive; })
      .map(function (z) { return { id: z.id, le: z.cree.le, texte: z.texte, responsable: z.responsable || '', par: z.cree.par, nouveau: !premier && m.nouveau(z), notes: notesDe(z), photos: photosDe(z) }; })
      .sort(function (p, q) { return String(q.le).localeCompare(String(p.le)); });
    var t = Date.parse(maintenant || ''), tDepuis = depuis ? Date.parse(depuis) : -Infinity;
    if (isNaN(t)) t = Date.parse(aujourdhui + 'T12:00:00Z');
    var rdv = doc.rdv.filter(function (r) { var d = instantRdv(r.debut); return !isNaN(d) && (d > t || (d > tDepuis && d <= t)); })
      .map(function (r) { return { titre: r.titre, debut: r.debut, journee: r.journee, lieu: r.lieu, avenir: instantRdv(r.debut) > t }; })
      .sort(function (p, q) { return String(p.debut).localeCompare(String(q.debut)); });
    // « Prochaine réunion » : la saisie l'emporte ; sinon le prochain rendez-vous rattaché (mis en forme par l'affichage, à l'heure locale).
    var prochaine = cr.prochaine || '', r1 = rdv.filter(function (r) { return r.avenir; })[0];
    return {
      numero: cr.prochainNumero, numeroDejaEmis: (cr.emis || []).some(function (e) { return e.numero === cr.prochainNumero; }),
      precedent: m.dernier ? { numero: m.dernier.numero, le: m.dernier.le } : null, edite: maintenant || '', libelle: cr.libelle, presents: cr.presents, prochaine: prochaine,
      prochaineRdv: !prochaine && r1 ? { titre: r1.titre, debut: r1.debut, journee: r1.journee, lieu: r1.lieu } : null,
      requises: requises, terminees: terminees, journal: journal, rdv: rdv,
      forcages: doc.forcages.filter(function (f) { return !f.leve; }).map(function (f) { return { adresse: f.adresse, automate: f.automate, zone: f.zone, motif: f.motif, pose: f.pose.le }; }),
      compte: compteCR(requises, terminees, journal)
    };
  }

  /* ---------- CR par responsable (tous projets confondus, non numéroté) ---------- */
  /** Responsables des actions non archivées : [{ cle, libelle }] triés. chantiers = [{ code, projet, nom, doc }]. */
  function responsables(chantiers) {
    var ecr = {};
    chantiers.forEach(function (c) {
      (c.doc.actions || []).forEach(function (z) {
        var k = cleResp(z.responsable);
        if (z.type === 'info' || z.archive || !k) return;
        ecr[k] = ecr[k] || {};
        ecr[k][ecriture(z.responsable)] = (ecr[k][ecriture(z.responsable)] || 0) + 1;
      });
    });
    return Object.keys(ecr).map(function (k) { return { cle: k, libelle: libelleResp(ecr[k], k) }; })
      .sort(function (p, q) { return p.libelle.localeCompare(q.libelle, 'fr', { sensitivity: 'base' }); });
  }
  /**
   * Contenu du CR d'une personne : par projet où elle a des actions, ses actions à faire et terminées (non archivées),
   * le journal du projet sur 30 jours (infos à elle ou à personne, 8 au plus) et la référence au dernier CR du projet.
   * « Nouveau » (rouge) = absent de ce qui lui a été imprimé dans ce projet (crResp.vus) : créé, attribué ou noté depuis
   * son dernier CR, quelle que soit l'heure posée par le serveur ; tout l'est la première fois. Une entrée sans vus
   * (impression d'un ancien client) se juge comme avant : créé, attribué ou noté après l'heure de l'impression.
   */
  function contenuCRResponsable(chantiers, cle, aujourdhui, maintenant) {
    var ecr = {}, projets = [], rouge = false, premier = true;
    var limite = new Date(new Date(maintenant).getTime() - 30 * 864e5).toISOString();
    chantiers.forEach(function (c) {
      var doc = c.doc, e = doc.crResp && doc.crResp[cle] ? doc.crResp[cle] : null, ref = e ? String(e.le || '') : '';
      var vus = null;
      if (e && Array.isArray(e.vus)) { vus = {}; e.vus.forEach(function (id) { vus[id] = true; }); }
      var miennes = (doc.actions || []).filter(function (z) { return z.type !== 'info' && !z.archive && cleResp(z.responsable) === cle; });
      if (!miennes.length) return;
      if (e) premier = false;
      var nouveau = function (z) {
        if (!e) return true;
        if (vus) return !vus[z.id];
        return String(z.cree && z.cree.le || '') > ref || !!(z.attribue && String(z.attribue.le) > ref);
      };
      var noteNouvelle = function (n) {
        if (!e) return true;
        if (vus && n.id) return !vus[n.id];
        return String(n.le) > (vus ? String(e.ref || ref) : ref);
      };
      var ligne = function (z, marquer) {
        var l = { id: z.id, code: c.code, projet: c.projet, texte: z.texte, echeance: z.echeance || null, statut: z.statut, etat: etat(z, aujourdhui),
          reports: (z.reports || []).filter(function (r) { return r.a > r.de; }).length, echeanceInitiale: z.echeanceInitiale || null, termine: z.termine ? z.termine.le : null,
          nouveau: marquer && nouveau(z), photos: photosDe(z),
          notes: filNotes(z.notes).map(function (n) { return { id: n.id, texte: n.texte, par: n.par, le: n.le, reponseA: n.reponseA || null, nouveau: noteNouvelle(n) }; }) };
        if (l.nouveau || l.notes.some(function (n) { return n.nouveau; })) rouge = true;
        return l;
      };
      miennes.forEach(function (z) { ecr[ecriture(z.responsable)] = (ecr[ecriture(z.responsable)] || 0) + 1; });
      var tri = trier(miennes, aujourdhui), d = dernierCR(doc);
      projets.push({ code: c.code, projet: c.projet, nom: c.nom, reference: d ? { numero: d.numero, le: d.le } : null,
        requises: tri.filter(function (z) { return z.statut !== 'termine'; }).map(function (z) { return ligne(z, true); }),
        terminees: tri.filter(function (z) { return z.statut === 'termine'; }).map(function (z) { return ligne(z, false); }),
        journal: (doc.actions || []).filter(function (z) { var k = cleResp(z.responsable); return z.type === 'info' && !z.archive && (!k || k === cle) && String(z.cree && z.cree.le || '') >= limite; })
          .sort(function (p, q) { return String(q.cree.le).localeCompare(String(p.cree.le)); }).slice(0, 8)
          .map(function (z) { return { id: z.id, le: z.cree.le, texte: z.texte, responsable: z.responsable || '' }; }) });
    });
    projets.sort(function (p, q) { return String(p.nom).localeCompare(String(q.nom), 'fr', { sensitivity: 'base' }); });
    var somme = function (k) { return projets.reduce(function (n, p) { return n + p[k].length; }, 0); };
    return { cle: cle, responsable: libelleResp(ecr, cle), edite: maintenant || '', premier: premier, rouge: rouge, projets: projets,
      compte: { projets: projets.length, requises: somme('requises'), terminees: somme('terminees'),
        nouvelles: projets.reduce(function (n, p) { return n + p.requises.filter(function (l) { return l.nouveau; }).length; }, 0),
        photos: projets.reduce(function (n, p) { return n + p.requises.concat(p.terminees).reduce(function (m, l) { return m + l.photos.length; }, 0); }, 0) } };
  }

  /**
   * Applique une opération sur le document (modifié en place). ctx = { par, le (ISO), op } ; au serveur, pour
   * validerParInterventions, aussi fichesInterventions (fiches du document Interventions du projet).
   */
  function appliquer(doc, x, ctx) {
    if (!x || !a(OPS, x.operation)) throw Refus('Opération inconnue : ' + (x && x.operation));
    var base = String(ctx.op || '').replace(/^op-/, ''), n = 0;
    if (!base) throw Refus('Identifiant de modification manquant.');
    var c = { par: ctx.par, le: ctx.le, id: function (prefixe) { n++; return prefixe + '-' + base + (n > 1 ? '-' + n : ''); } };
    if (Array.isArray(ctx.fichesInterventions)) c.fichesInterventions = ctx.fichesInterventions;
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

  /**
   * Rubrique du Cockpit : l'état, sauf qu'après-demain est toujours dans « Cette semaine », même quand la semaine finit
   * avant (v19 : proche = aujourd'hui, demain, après-demain). Le Suivi garde etat().
   * Une action EN COURS datée d'aujourd'hui ou plus tard est rangée par son échéance, comme les autres (v19
   * synMesurerChantier_ : proche / plus, donc Aujourd'hui, Demain, Cette semaine, semaine prochaine, et dues dans
   * l'agenda) ; jamais « en retard » (v19 classerAction_). La rubrique « En cours » (ajout v2) garde les autres : sans
   * échéance, échéance passée, ou au-delà de la semaine prochaine.
   */
  function etatCockpit(act, aujourdhui) {
    var e = etat(act, aujourdhui);
    if (e === 'encours') {
      if (!act.echeance || act.echeance < aujourdhui) return e;
      var d = etatCockpit({ type: act.type, statut: 'a-faire', echeance: act.echeance }, aujourdhui);
      return d !== 'plustard' || act.echeance <= plusJours(finSemaine(aujourdhui), 7) ? d : e;
    }
    return e === 'plustard' && act.echeance === plusJours(aujourdhui, 2) ? 'semaine' : e;
  }
  /** Action de la semaine prochaine (« ⚠ À surveiller » du Cockpit) : échéance après cette semaine et au plus tard dimanche prochain. */
  function semaineProchaine(act, aujourdhui) {
    return etatCockpit(act, aujourdhui) === 'plustard' && act.echeance <= plusJours(finSemaine(aujourdhui), 7);
  }
  /** Dernière écriture connue dans le document du chantier (ISO), ou ''. */
  function derniereActivite(doc) {
    var max = doc.modifie && doc.modifie.le ? String(doc.modifie.le) : '';
    var voir = function (v) { v = String(v || ''); if (v > max) max = v; };
    (doc.actions || []).forEach(function (z) {
      voir(z.cree && z.cree.le); voir(z.modifie && z.modifie.le); voir(z.termine && z.termine.le);
      (z.notes || []).forEach(function (n) { voir(n.le); }); (z.photos || []).forEach(function (p) { voir(p.le); });
    });
    (doc.forcages || []).forEach(function (f) { voir(f.pose && f.pose.le); voir(f.leve && f.leve.le); });
    (doc.notes || []).forEach(function (n) { voir(n.le); });
    [].concat(doc.rdv || [], doc.mails || []).forEach(function (r) { voir(r.rattache && r.rattache.le); });
    ((doc.cr && doc.cr.emis) || []).forEach(function (e) { voir(e.le); });
    return max;
  }
  /**
   * Projet qui dort (v19 apDormant_) : des actions ouvertes, et rien écrit depuis plus de 30 jours → { ouvertes, jours } ou null.
   * La dernière activité est la plus récente du chantier et de `autreActivite` (ISO, facultatif : dernière écriture des
   * autres modules du projet, par exemple INTERVENTIONS_.derniereActivite), comme la v19 (« tous modules », Suivi:552).
   */
  function dormant(doc, maintenantMs, autreActivite) {
    var ouvertes = (doc.actions || []).filter(function (z) { return z.type !== 'info' && !z.archive && z.statut !== 'termine'; }).length;
    var t = Date.parse(derniereActivite(doc)), t2 = Date.parse(autreActivite || '');
    if (!isNaN(t2) && (isNaN(t) || t2 > t)) t = t2;
    if (!ouvertes || isNaN(t)) return null;
    var jours = Math.floor((maintenantMs - t) / 864e5);
    return jours > JOURS_DORMANT ? { ouvertes: ouvertes, jours: jours } : null;
  }

  var ORDRE = { retard: 0, encours: 1, debloquer: 2, aujourdhui: 3, demain: 4, semaine: 5, plustard: 6, sans: 7, termine: 8 };
  /** Actions actives triées : retard, en cours, à valider, aujourd'hui… puis échéance. */
  function trier(actions, aujourdhui) {
    return actions.filter(function (z) { return !z.archive; }).slice().sort(function (p, q) {
      var d = ORDRE[etat(p, aujourdhui)] - ORDRE[etat(q, aujourdhui)];
      return d || String(p.echeance || '9999').localeCompare(String(q.echeance || '9999')) || String(p.cree && p.cree.le).localeCompare(String(q.cree && q.cree.le));
    });
  }

  /* ---------- Import (menu ☰ du Suivi, v19 « Import JSON IA » et « Importer un fichier .json ») ---------- */
  var IA_STATUTS = { done: 'termine', in_progress: 'en-cours', ongoing: 'en-cours', avalider: 'a-valider', a_valider: 'a-valider', to_validate: 'a-valider', validate: 'a-valider', planifie: 'planifie', planned: 'planifie' };
  var iaTexte = function (v) { return typeof v === 'string' ? v.trim() : typeof v === 'number' && isFinite(v) ? String(v) : ''; };
  var iaListe = function (v) { return v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]; };
  var iaTexteNote = function (v, cles) { if (!v || typeof v !== 'object') return iaTexte(v); for (var i = 0; i < cles.length; i++) { var t = iaTexte(v[cles[i]]); if (t) return t; } return ''; };
  /** Une date lisible → 'AAAA-MM-JJ', sinon null (AAAA-MM-JJ[…], JJ/MM/AAAA, J/M/AA, JJ-MM-AAAA, JJ.MM.AAAA ; le jour doit exister). */
  function iaJour(v) {
    if (typeof v !== 'string') return null;
    var s = v.trim(), r, a, m, j;
    if ((r = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s))) { a = +r[1]; m = +r[2]; j = +r[3]; }
    else if ((r = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s))) { j = +r[1]; m = +r[2]; a = +r[3] + (r[3].length === 2 ? 2000 : 0); }
    else return null;
    var iso = ('000' + a).slice(-4) + '-' + ('0' + m).slice(-2) + '-' + ('0' + j).slice(-2);
    var d = new Date(iso + 'T12:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
  }
  /**
   * JSON produit par l'IA (v19 iaValider, applyGemImport) : validé EN ENTIER avant toute écriture.
   * Rend { ok: false, message } ou { ok: true, type, projet, actions (pour importerActions), message(nomProjet) }.
   */
  function lireImportIA(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.type !== 'string' || !data.type) return { ok: false, message: 'JSON invalide — il doit être un objet contenant un champ "type".' };
    if (data.project !== null && data.project !== undefined && typeof data.project !== 'string') return { ok: false, message: 'Champ "project" invalide — il doit être un texte (le nom du projet).' };
    var plan = { ok: true, type: data.type, projet: String(data.project || '').trim(), actions: [] };
    if (data.type === 'quick_intervention') {
      if (data.fiche_id !== null && data.fiche_id !== undefined && (typeof data.fiche_id !== 'string' || data.fiche_id.trim() !== '')) return { ok: false, message: 'Ce JSON porte un « fiche_id » : c\'est une fiche à compléter. Importe-le dans le module Interventions (ouvre le projet de la fiche), il ne crée rien ici.' };
      var c = {};
      ['site', 'subject', 'state', 'objective', 'case_desc', 'programming', 'alert', 'rex', 'duration_min'].forEach(function (k) { c[k] = iaTexte(data[k]); });
      if (!(c.subject || c.state || c.objective || c.case_desc || c.programming || c.alert)) return { ok: false, message: 'Intervention sans contenu : au moins un champ parmi "subject", "state", "objective", "case_desc", "programming", "alert" doit être rempli.' };
      var lignes = ['**Site :** ' + c.site, '**Sujet :** ' + c.subject, '', '**État observé :** ' + c.state, '**Objectif :** ' + c.objective, '**Cas technique :** ' + c.case_desc,
        c.programming ? '**Programmation :** ' + c.programming : '', c.alert ? '⚠ **Alerte :** ' + c.alert : '', c.rex ? '💡 **REX :** ' + c.rex : '', c.duration_min ? '⏱ Durée : ' + c.duration_min + ' min' : ''].filter(Boolean).join('\n');
      plan.actions.push({ type: 'info', texte: lignes.slice(0, MAX.texte) });
      if (c.alert) plan.actions.push({ type: 'action', texte: ('[Suivi] ' + c.alert).slice(0, MAX.texte), statut: 'a-faire' });
      plan.message = function (nom) { return plan.actions.length + ' élément(s) importé(s) dans ' + nom + ' ✓'; };
      return plan;
    }
    if (data.type === 'chantier_actions') {
      if (!Array.isArray(data.actions) || !data.actions.length) return { ok: false, message: 'Aucune action dans le JSON (champ "actions" vide ou absent).' };
      var ignorees = 0, echeances = 0, notes = 0, reponses = 0, trop = 0;
      data.actions.forEach(function (a) {
        var texte = a && typeof a === 'object' ? iaTexte(a.description) : '';
        if (!texte) { ignorees++; return; }
        var brut = a.deadline, vide = brut === null || brut === undefined || (typeof brut === 'string' && !brut.trim()), jour = vide ? null : iaJour(brut);
        if (!vide && jour === null) echeances++;
        var ns = [];
        iaListe(a.notes).forEach(function (n) {
          var t = iaTexteNote(n, ['text', 'texte', 'note']);
          if (!t) return;
          if (ns.length >= MAX.notesImport) { trop++; return; }
          var rs = [];
          if (n && typeof n === 'object') [].concat(iaListe(n.replies), iaListe(n.reponses), iaListe(n.reply)).forEach(function (r) {
            var tr = iaTexteNote(r, ['text', 'texte']);
            if (!tr) return;
            if (rs.length >= MAX.notesImport) { trop++; return; }
            rs.push(tr.slice(0, MAX.note));
          });
          ns.push({ texte: t.slice(0, MAX.note), reponses: rs }); notes++; reponses += rs.length;
        });
        plan.actions.push({ type: 'action', texte: texte.slice(0, MAX.texte), responsable: iaTexte(a.responsible).slice(0, MAX.responsable), echeance: jour,
          statut: IA_STATUTS[typeof a.status === 'string' ? a.status : ''] || 'a-faire', notes: ns });
      });
      if (!plan.actions.length) return { ok: false, message: 'Aucune action valide (chaque action doit avoir une "description").' };
      if (plan.actions.length > MAX.import) return { ok: false, message: MAX.import + ' actions au plus par import.' };
      plan.message = function (nom) {
        var m = plan.actions.length + ' action(s) importée(s) dans ' + nom + ' ✓';
        if (notes) m += ' — ' + notes + ' note(s) et ' + reponses + ' réponse(s) importée(s)';
        if (trop) m += ' — ' + trop + ' note(s) ou réponse(s) au-delà de ' + MAX.notesImport + ' ignorée(s)';
        if (ignorees) m += ' — ' + ignorees + ' ignorée(s) sans description';
        if (echeances) m += ' — ' + echeances + ' échéance(s) illisible(s) ignorée(s) (format attendu JJ/MM/AAAA)';
        return m;
      };
      return plan;
    }
    return { ok: false, message: 'Type "' + data.type + '" non pris en charge sur tablette — importe ce JSON depuis le PC (Assistant IA → 📥 Import IA).' };
  }
  /* ⬇ Export JSON du plan d'actions des Essais (v19 exportActionPlan, refait par ESSAIS_.exportPlan au format exact) : en
     v19 il entrait par « 📂 Importer une sauvegarde » du Suivi (fileImport : items et projects, A14). Seul CE format est lu
     (un projet, des items « action » de ce projet, aucune autre clé que celles de l'export) : une sauvegarde complète du
     Chantier v19 (journal, forçages, plusieurs projets…) reste refusée (aucune migration). */
  var CLES_PLAN_ESSAIS = { items: 1, projects: 1, crCounters: 1, crLabels: 1, activeProject: 1 };
  var STATUTS_V19 = { todo: 'a-faire', planifie: 'planifie', ongoing: 'en-cours', avalider: 'a-valider', done: 'termine' };
  function planEssaisV19(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.items) || !Array.isArray(d.projects) || d.projects.length !== 1) return false;
    if (Object.keys(d).some(function (k) { return !a(CLES_PLAN_ESSAIS, k); })) return false;
    var p = d.projects[0];
    return typeof p === 'string' && d.items.every(function (x) { return x && typeof x === 'object' && x.type === 'action' && x.project === p; });
  }
  /** Les actions du plan (description, responsable, échéance, statut, notes ; id d'origine : un 2e import ne double rien). */
  function lirePlanEssais(d) {
    var actions = d.items.filter(function (x) { return typeof x.description === 'string' && x.description.trim(); }).map(function (x) {
      return { type: 'action', texte: x.description.slice(0, MAX.texte), responsable: String(x.responsible || '').slice(0, MAX.responsable),
        echeance: /^\d{4}-\d{2}-\d{2}$/.test(String(x.deadline || '')) ? x.deadline : null, statut: STATUTS_V19[x.status] || 'a-faire',
        source: String(x.id || '').slice(0, 120),
        notes: (Array.isArray(x.notes) ? x.notes : []).filter(function (n) { return n && typeof n.text === 'string' && n.text.trim(); })
          .map(function (n) { return { texte: n.text.slice(0, MAX.note), reponses: [] }; }) };
    });
    if (!actions.length) return { ok: false, message: 'Aucun élément dans ce fichier.' };
    if (actions.length > MAX.import) return { ok: false, message: MAX.import + ' éléments au plus par import.' };
    return { ok: true, actions: actions, planEssais: true, projet: d.projects[0] };
  }
  /**
   * Sauvegarde .json d'un projet (menu ☰ « Télécharger la sauvegarde ») relue pour « Importer un fichier .json » :
   * { ok: false, message } ou { ok: true, actions (pour importerActions) }. Les photos restent dans Drive : la
   * sauvegarde n'en porte que la référence, l'import ne les reprend pas.
   */
  function lireSauvegarde(data) {
    if (planEssaisV19(data)) return lirePlanEssais(data);
    if (!data || typeof data !== 'object' || data.format !== 'autopilot2-chantier' || !Array.isArray(data.actions)) return { ok: false, message: 'Fichier invalide' };
    var actions = data.actions.filter(function (z) { return z && typeof z === 'object' && typeof z.texte === 'string' && z.texte.trim(); }).map(function (z) {
      var fil = filNotes(Array.isArray(z.notes) ? z.notes : []), racines = [];
      fil.forEach(function (n) {
        if (!n || typeof n.texte !== 'string') return;
        var parent = n.reponseA && racines.filter(function (r) { return r.id === n.reponseA; })[0];
        if (parent) parent.reponses.push(n.texte); else racines.push({ id: n.id, texte: n.texte, reponses: [] });
      });
      return { type: z.type === 'info' ? 'info' : 'action', texte: z.texte.slice(0, MAX.texte), responsable: String(z.responsable || '').slice(0, MAX.responsable),
        echeance: /^\d{4}-\d{2}-\d{2}$/.test(String(z.echeance || '')) ? z.echeance : null, statut: z.statut, archive: !!z.archive, source: String(z.id || '').slice(0, 120),
        notes: racines.map(function (r) { return { texte: r.texte, reponses: r.reponses }; }) };
    });
    if (!actions.length) return { ok: false, message: 'Aucun élément dans ce fichier.' };
    if (actions.length > MAX.import) return { ok: false, message: MAX.import + ' éléments au plus par import.' };
    return { ok: true, actions: actions, affaire: data.affaire, projet: data.projet };
  }

  /**
   * Ordre des cartes du Suivi (v19 renderDashboard) : en retard, en cours, à valider, à faire, planifié ; puis par
   * échéance (celles qui en ont d'abord) ; à égalité, la plus récente d'abord. Les terminées suivent, les plus récentes
   * d'abord. Le Cockpit et le CR gardent trier().
   */
  var ORDRE_SUIVI = { retard: 0, encours: 1, debloquer: 2, 'a-faire': 3, planifie: 4 };
  function trierSuivi(actions, aujourdhui) {
    var cle = function (z) { var e = etat(z, aujourdhui); return e === 'retard' || e === 'encours' || e === 'debloquer' ? ORDRE_SUIVI[e] : ORDRE_SUIVI[z.statut] === undefined ? 2 : ORDRE_SUIVI[z.statut]; };
    var recent = function (p, q) { return String(q.cree && q.cree.le || '').localeCompare(String(p.cree && p.cree.le || '')); };
    var vivantes = actions.filter(function (z) { return !z.archive && z.type !== 'info'; });
    var ouvertes = vivantes.filter(function (z) { return z.statut !== 'termine'; }).sort(function (p, q) {
      var d = cle(p) - cle(q);
      if (d) return d;
      if (p.echeance && q.echeance && p.echeance !== q.echeance) return p.echeance < q.echeance ? -1 : 1;
      if (!!p.echeance !== !!q.echeance) return p.echeance ? -1 : 1;
      return recent(p, q);
    });
    return { ouvertes: ouvertes, terminees: vivantes.filter(function (z) { return z.statut === 'termine'; }).sort(recent) };
  }

  /**
   * Saisie rapide (v19 parseAndAdd) : « /action » ou « /a », « /info » ou « /i » en tête ; « @Nom » = responsable (tout
   * jusqu'à l'espace : « @O'Neil ») ; « #JJ/MM[/AAAA] » = échéance. r.prefixe : le type a été dit par un préfixe.
   */
  function analyserSaisie(texte, aujourdhui) {
    var t = String(texte || '').trim(), r = { type: 'action', responsable: '', echeance: null };
    var m = /^\/(action|a|info|i)\s+/i.exec(t);
    if (m) { r.type = m[1].charAt(0).toLowerCase() === 'i' ? 'info' : 'action'; r.prefixe = true; t = t.slice(m[0].length); }
    // un espace avant « @ » : une adresse mail n'est pas un responsable
    m = /(^|\s)@(\S+)/.exec(t);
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
    STATUTS: STATUTS, LIBELLES: LIBELLES, TYPES_FORCAGE: TYPES_FORCAGE, LIBELLES_FORCAGE: LIBELLES_FORCAGE, OPERATIONS: Object.keys(OPS),
    etatCockpit: etatCockpit, semaineProchaine: semaineProchaine, derniereActivite: derniereActivite, dormant: dormant,
    vide: vide, appliquer: appliquer, decrire: function (x) { return a(DESCRIPTIONS, x && x.operation) ? DESCRIPTIONS[x.operation](x) : 'Modification'; },
    etat: etat, trier: trier, trierSuivi: trierSuivi, lireImportIA: lireImportIA, lireSauvegarde: lireSauvegarde, analyserSaisie: analyserSaisie, plusJours: plusJours, finSemaine: finSemaine,
    dernierCR: dernierCR, depuisCR: depuisCR, contenuCR: contenuCR, trouverPhoto: trouverPhoto, MAX: MAX,
    cleResp: cleResp, responsables: responsables, contenuCRResponsable: contenuCRResponsable, filNotes: filNotes
  };
})();
