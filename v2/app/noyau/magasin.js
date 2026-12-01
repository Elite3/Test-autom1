/* Magasin local : tout est chargé à la connexion, la navigation continue si le réseau tombe, les saisies faites
   hors ligne attendent dans une file et partent dans l'ordre au retour du réseau.

   Les images des photos ne vont pas dans localStorage (trop petit) : AP2.photos les garde dans IndexedDB ; l'op
   « photo » de la file ne contient que la référence, l'image est jointe au moment de l'envoi.

   Documents gardés (localStorage, par projet et par compte) :
     clé '<code>'                         → document d'affaire               (rpc affaires.*)
     clé '<domaine>:<code>/<prj-id>'      → document « un par projet » d'un domaine déclaré (registre) :
         'chantier:…'       Suivi chantier  (rpc chantier.*, règles CHANTIER_)
         'interventions:…'  Interventions   (rpc interventions.*, règles INTERVENTIONS_)
         'essais:…'         Essais          (rpc essais.*, règles ESSAIS_)
   plus des « copies » de lecture seule (agenda, mails) affichées hors ligne avec leur date.
   La file d'attente est gardée dans sa propre clé, écrite en premier : si le navigateur n'a plus de place pour les
   documents, les saisies en attente survivent quand même à la fermeture de l'onglet (« ⚠ stockage plein »).
   Les documents d'un domaine déclaré « à part » (Essais : 300 points ≈ 1,6 Mo, Q12) ont leur propre clé
   ('<clé>:docs:essais'), écrite après celle des autres documents, et qui leur cède sa place si le navigateur est plein :
   un « stockage plein » des Essais ne prive jamais le Suivi chantier ni les Interventions de leur copie.

   - Les écritures d'un même document partent en série, chacune avec la révision rendue par la précédente (une
     écriture de l'utilisateur ne tombe jamais en conflit avec la sienne).
   - Écriture en ligne : inscrite dans la file (« envoi ») le temps de l'envoi, pour être retrouvée si l'onglet se
     ferme ; si le réseau tombe ou si l'erreur est passagère, elle reste dans la file pour un nouvel essai.
   - Écriture hors ligne : appliquée tout de suite sur la copie locale (projection), rangée dans la file avec un
     identifiant unique (op) ; le serveur ignore un op déjà appliqué (pas de doublon après une réponse perdue).
   - Synchronisation dans l'ordre ; révision contrôlée par le serveur. Conflit sur une op du Suivi chantier (un
     collègue a écrit sur le même projet) : comme la v19 (fusion, AT-F04/F06), le document est relu et l'op — une
     intention, avec son id idempotent — est rejouée une fois sur la version actuelle ; elle n'est refusée que si
     elle ne s'y applique plus (élément supprimé…) ; l'émission d'un CR repart avec ses propres valeurs (n°, heure,
     contenu imprimé), sans renumérotation. Interventions : la fusion par champ est faite par le serveur (une op qui ne
     touche rien de ce qui a changé passe d'elle-même) ; un CONFLIT y veut dire « même champ changé des deux côtés ».
     Essais : de même (fusion par champ du serveur, par élément : campagne, point, essai, critère, action).
     Sinon (affaires, conflit qui persiste) → l'utilisateur choisit (réappliquer sur la version actuelle, ou
     abandonner). Rien n'est écrasé en silence.
   - Op automatique (x.auto : règle « À valider » écrite par l'appareil qui la constate) : jamais de fenêtre ; sur
     CONFLIT ou refus, elle est abandonnée sans bruit et le document relu (la règle sera recalculée sur la version lue).
   - Saisie continue d'une fiche (modifierFiche ; Essais : modifier) : tant que la précédente attend dans la file sans
     avoir été tentée, la suivante s'y fond (même élément, même op) au lieu d'ajouter une entrée : une op par champ et par
     envoi, pas par frappe.
     Une saisie « retenue » (opts.retenir, en ms) est projetée et rangée dans la file tout de suite (rien n'est perdu si
     l'onglet se ferme), mais ne part qu'au bout du délai, à M.envoyer (sortie du champ, navigation) ou dès qu'une autre
     écriture du même document arrive (l'ordre des saisies est gardé) : au plus un envoi toutes les 10 s pendant une frappe.
   - Erreur passagère (serveur occupé, erreur inattendue, fichier momentanément illisible, délai dépassé pour une
     image, IndexedDB momentanément illisible) : l'op reste en attente et repart seule un peu plus tard.
     Après 3 essais en échec (hors serveur occupé et réseau), l'op passe « refusée » pour ne pas tourner sans fin.
     Refus définitif (saisie, droits, élément absent) : l'op est « refusée », l'utilisateur réessaie ou abandonne.
   - Une photo prise n'est jamais effacée de l'appareil sans l'accord de l'utilisateur : abandon confirmé, ou
     suppression de la photo (annulée sur place si son envoi n'a jamais été tenté, sinon acceptée par le serveur).
   - Une photo en cours de téléversement ne retient pas les gestes suivants du même document : ils sont projetés et
     rangés derrière elle aussitôt.
   Limite Apps Script : la page ne peut pas être rechargée sans réseau ; tant que l'onglet reste ouvert, tout marche. */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var A = window.AP2_AMORCE || {};
  var moi = (A.moi && A.moi.email) || '';
  var CLE = 'ap2:' + (A.cible || 'app') + ':' + (moi || 'anonyme'), CLE_FILE = CLE + ':file';
  var PING_MS = 15000;
  var REESSAI_MS = 30000;                       // nouvel essai après une erreur passagère
  var DELAI_MS = 45000, OCTETS_PAR_S = 4096;    // envoi d'une image : 45 s + 1 s par 4 Ko (liaison montante lente)
  var PASSAGERES = { OCCUPE: 1, ERREUR: 1, DONNEES: 1, PHOTO_ILLISIBLE: 1 };
  var ESSAIS_MAX = 3;                           // erreur passagère qui revient : « refusée » après 3 essais (sauf OCCUPE)
  var etat = { liste: [], docs: {}, file: [], copies: {}, le: null, aOublier: [] };
  var tour = Promise.resolve();   // le tour de synchronisation en cours (attendu par envoyerProjet)
  var enLigne = true, synchro = false, relancer = false, ping = null, reessai = null, ecouteurs = [], projections = {};
  var pause = {};        // clé → heure avant laquelle on ne retente pas (erreur passagère)
  var suiteRev = {};     // clé → { révision envoyée : révision rendue } par nos propres écritures acceptées
  var chaines = {};      // clé → promesse de la dernière écriture lancée (mise en série)
  var photosEnCours = {};
  var apres = [];        // rappels après une synchronisation réussie (dépôt des CR émis hors ligne)
  var plein = false;     // la dernière sauvegarde locale a échoué (stockage du navigateur plein)
  var rien = function () {};

  /*
   * Registre des documents « un par projet » : domaine → { regles() (règles partagées : vide, appliquer, decrire,
   * trouverPhoto, revenu facultatif : champ fondu revenu à la valeur vue, separees(xDer, x) facultatif : deux saisies
   * du même élément gardées à part), elements (collections marquées « en attente » par la projection), tout (clé de
   * affaires.tout), rejouable (op relue et rejouée une fois par le navigateur après un CONFLIT), coalescer (opération fondue dans la précédente encore en attente), completer(x) (champ ajouté
   * avant l'envoi), emporte(doc, x) (photos qu'une op retire avec son élément : leurs images sont effacées de
   * l'appareil une fois l'op acceptée, comme celle d'une photo supprimée), aPart (documents gardés dans leur propre clé
   * localStorage, qui cède sa place aux autres : domaine volumineux) }.
   * revenu(k, voulue, vue, x) reçoit l'op fondue en 4e argument (Essais : le type du champ vient de l'élément visé).
   */
  var registre = {};
  function declarer(domaine, def) { registre[domaine] = def; }
  declarer('chantier', { regles: function () { return CHANTIER_; }, elements: ['actions', 'forcages', 'notes', 'rdv', 'mails'], tout: 'chantiers', rejouable: true,
    completer: function (x) { if (x.operation === 'reporterAction' && !x.aujourdhui) x.aujourdhui = aujourdhui(); } });
  declarer('interventions', { regles: function () { return INTERVENTIONS_; }, elements: ['fiches'], tout: 'interventions', coalescer: 'modifierFiche',
    // une fiche supprimée emporte ses photos (v19 : images orphelines sur l'appareil, E2)
    emporte: function (doc, x) {
      var f = x.operation === 'supprimerFiche' && doc ? INTERVENTIONS_.trouverFiche(doc, x.id) : null;
      return f ? (f.photos || []).map(function (p) { return p.id; }) : [];
    } });
  declarer('essais', { regles: function () { return ESSAIS_; }, elements: ['campagnes'], tout: 'essais', coalescer: 'modifier', aPart: true,
    // une campagne, un point ou un essai supprimé emporte ses photos (étude et essais) : images effacées après acceptation.
    // Une copie (⎘) s'affiche avec l'image de sa photo d'origine, rangée sous l'id de l'origine : retirée (✕) ou emportée,
    // elle emporte aussi cette image, effacée seulement si plus rien ne s'en sert (imageCitee : l'origine, une autre copie)
    emporte: function (doc, x) {
      if (!doc) return [];
      var ids = /^supprimer(Campagne|Point|Essai)$/.test(x.operation) ? ESSAIS_.photosDe(doc, x.id) : x.operation === 'retirerPhoto' ? [x.photo] : [], plus = [];
      ids.forEach(function (id) {
        var t = ESSAIS_.trouverPhoto(doc, id), o = t && t.photo.origine;
        if (o && ids.indexOf(o) < 0 && plus.indexOf(o) < 0) plus.push(o);
      });
      return x.operation === 'retirerPhoto' ? plus : ids.concat(plus);
    } });
  var regles = function (d) { return registre[d].regles(); };
  var cleDoc = function (d, code, projet) { return d + ':' + code + '/' + projet; };

  var copie = function (o) { return o === undefined || o === null ? null : JSON.parse(JSON.stringify(o)); };
  /**
   * Sauvegarde locale : la file d'abord, dans sa propre clé (petite, vitale), puis les documents, puis ceux des domaines
   * « à part » (Essais), chacun dans sa clé. Si la file ou les documents ne trouvent plus de place, les clés à part la
   * leur cèdent (la file, le Suivi chantier et les Interventions passent avant les Essais, relus du serveur au retour du
   * réseau). Un échec (stockage plein ou interdit) n'arrête pas la session (elle continue en mémoire) : il est annoncé
   * (« ⚠ stockage plein »).
   */
  var cleAPart = function (d) { return CLE + ':docs:' + d; };
  var domainesAPart = function () { return Object.keys(registre).filter(function (d) { return registre[d].aPart; }); };
  function sauver() {
    var aPart = {}, docs = {}, ok;
    Object.keys(etat.docs).forEach(function (k) {
      var d = k.indexOf(':') > 0 ? k.slice(0, k.indexOf(':')) : '';
      if (registre[d] && registre[d].aPart) (aPart[d] = aPart[d] || {})[k] = etat.docs[k]; else docs[k] = etat.docs[k];
    });
    var ecrire = function (cle, v) { try { localStorage.setItem(cle, v); return true; } catch (e) { return false; } };
    var oter = function (cle) { try { localStorage.removeItem(cle); } catch (e) { /* refusé : rien à libérer */ } };
    // la file, puis les autres documents : s'ils ne trouvent plus de place, les clés à part la leur cèdent
    var avantLesAPart = function (cle, v) {
      if (ecrire(cle, v)) return true;
      domainesAPart().forEach(function (d) { oter(cleAPart(d)); });
      return ecrire(cle, v);
    };
    ok = avantLesAPart(CLE_FILE, JSON.stringify(etat.file));
    ok = avantLesAPart(CLE, JSON.stringify({ liste: etat.liste, docs: docs, copies: etat.copies, le: etat.le, aOublier: etat.aOublier })) && ok;
    domainesAPart().forEach(function (d) {
      if (!aPart[d]) oter(cleAPart(d));
      else if (!ecrire(cleAPart(d), JSON.stringify(aPart[d]))) { oter(cleAPart(d)); ok = false; }   // jamais une copie périmée à côté d'une neuve
    });
    plein = !ok;
  }
  function restaurer() {
    try {
      var s = JSON.parse(localStorage.getItem(CLE) || 'null'), f = null;
      try { f = JSON.parse(localStorage.getItem(CLE_FILE) || 'null'); } catch (e) { /* file illisible : celle de l'ancienne sauvegarde */ }
      // ancienne sauvegarde : file dans la clé des documents ; documents jamais enregistrés (stockage plein) : la file seule
      var file = Array.isArray(f) ? f : s && Array.isArray(s.file) ? s.file : null;
      if (s && s.docs) { etat = s; delete etat.file; etat.copies = etat.copies || {}; etat.aOublier = etat.aOublier || []; etat.liste = etat.liste || []; }
      if (file) etat.file = file;
      etat.file = etat.file || [];
      // documents des domaines « à part » (Essais) : leur propre clé ; illisible ou absente (stockage plein) → relus du serveur
      domainesAPart().forEach(function (d) {
        var p = null;
        try { p = JSON.parse(localStorage.getItem(cleAPart(d)) || 'null'); } catch (e) { /* illisible : relu du serveur */ }
        if (p && typeof p === 'object') Object.keys(p).forEach(function (k) { if (k.indexOf(d + ':') === 0) etat.docs[k] = p[k]; });
      });
      // envoi interrompu par la fermeture de l'onglet : on renverra (le serveur reconnaît un op déjà appliqué) ;
      // la marque « tente » (envoi peut-être reçu par le serveur) est sauvée avec l'op et donc conservée
      etat.file.forEach(function (o) { if (o.etat === 'envoi') { o.etat = 'attente'; delete o.direct; if (o.a === 'envoyerPhoto') o.expire = true; } });
      // saisie retenue d'une session précédente : son délai n'a plus de minuterie, elle part avec le reste
      etat.file.forEach(function (o) { delete o.retenu; });
    } catch (e) { /* copie illisible : on repart du serveur */ }
  }
  function resume() {
    var parEtat = function (x) { return etat.file.filter(function (o) { return o.etat === x; }); };
    // une écriture faite en ligne et en cours d'envoi (direct) n'est pas « en attente » pour l'utilisateur
    var enCours = function (o) { return o.etat === 'attente' || (o.etat === 'envoi' && !o.direct); };
    // ops en attente d'un nouvel essai automatique (erreur passagère alors que l'appli est en ligne)
    var reessai = etat.file.filter(function (o) { return o.etat === 'attente' && pause[o.cle] > Date.now(); }).length;
    return { enLigne: enLigne, synchro: synchro, attente: etat.file.filter(enCours).length, conflits: parEtat('conflit'), refusees: parEtat('refusee'), le: etat.le, reessai: reessai,
      photos: etat.file.filter(function (o) { return o.a === 'envoyerPhoto' && enCours(o); }).length, stockagePlein: plein };
  }
  function signaler() { var r = resume(); ecouteurs.slice().forEach(function (f) { try { f(r); } catch (e) { console.error(e); } }); }
  function idOp() { return 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  /** Identifiant de la photo créée par une op « photo » (même règle que CHANTIER_ : préfixe + base de l'op). */
  var idPhoto = function (op) { return 'pho-' + String(op).replace(/^op-/, ''); };
  /** Complète une requête avant envoi : une op « photo » emporte son image, relue sur l'appareil. */
  function preparer(op, x) {
    if (op.a !== 'envoyerPhoto') return Promise.resolve(x);
    // une lecture en échec (PHOTO_ILLISIBLE) est passagère ; seule une absence confirmée est un refus
    return AP2.photos.local(idPhoto(op.id)).then(function (enr) {
      if (!enr || !enr.donnees) { var e = new Error('Image introuvable sur cet appareil (stockage du navigateur effacé ?) : abandonnez cette photo et reprenez-la.'); e.code = 'PHOTO_ABSENTE'; throw e; }
      x.donnees = enr.donnees;
      return x;
    });
  }
  /** Délai d'attente d'un envoi : une image met d'autant plus de temps à partir qu'elle est lourde. */
  function delaiPour(a, x) { return a === 'envoyerPhoto' && x && x.donnees ? DELAI_MS + Math.ceil(x.donnees.length / OCTETS_PAR_S) * 1000 : undefined; }
  /** Efface une image de l'appareil ; si la base est illisible, l'effacement est noté pour plus tard. */
  function oublierImage(id) {
    return AP2.photos.oublier(id).then(function (fait) {
      var i = etat.aOublier.indexOf(id);
      if (fait && i >= 0) { etat.aOublier.splice(i, 1); sauver(); }
      if (!fait && i < 0) { etat.aOublier.push(id); sauver(); }
    });
  }
  /**
   * L'image de cette photo sert-elle encore au document rendu : la photo y est (CR émis : réimpression possible depuis
   * l'appareil), ou une copie la cite (Essais ⎘ : la copie s'affiche avec l'image de l'appareil de l'origine) ?
   */
  function imageCitee(d, doc, id) {
    var r = regles(d);
    return !!(doc && (r.trouverPhoto(doc, id) || (r.photoCopiee && r.photoCopiee(doc, id))));
  }
  /**
   * Après une écriture acceptée : l'image envoyée est marquée, celle d'une photo supprimée (ou emportée avec son
   * élément) est effacée, sauf si le document rendu s'en sert encore (imageCitee).
   */
  function envoye(op, doc) {
    if (op.a === 'envoyerPhoto') AP2.photos.marquerEnvoyee(idPhoto(op.id));
    else if (registre[op.d] && op.x.operation === 'retirerPhoto' && !imageCitee(op.d, doc, op.x.photo)) oublierImage(op.x.photo);
    (op.emporte || []).forEach(function (id) { if (!imageCitee(op.d, doc, id)) oublierImage(id); });
  }
  function aujourdhui() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  var cleChantier = function (code, projet) { return cleDoc('chantier', code, projet); };
  function resumeDe(d) { return { code: d.code, nom: d.nom, client: d.client, site: d.site, statut: d.statut, projets: d.projets.length, rev: d.rev, modifie: d.modifie, local: !!d._local }; }
  function poser(cle, d) {
    etat.docs[cle] = d;
    if (cle.indexOf(':') < 0) {
      var r = resumeDe(d), i = etat.liste.map(function (a) { return a.code; }).indexOf(d.code);
      if (i >= 0) etat.liste[i] = r; else etat.liste.unshift(r);
    }
  }
  /**
   * Relectures (v19 apExterneInterv) : nombre de fois où un document a été remplacé par une copie du serveur qui peut
   * porter des écritures venues d'ailleurs (relecture, fusion, conflit). Une saisie de l'appareil (projection locale,
   * ou écriture acceptée telle quelle : révision + 1) ne compte pas. Les vues s'en servent pour n'annoncer que ce qui
   * vient d'un autre appareil.
   */
  var relectures = {};
  function relu(cle) { relectures[cle] = (relectures[cle] || 0) + 1; }
  /** Le document a des écritures pas encore acceptées (en attente, en conflit ou en cours d'envoi). */
  function enAttente(cle) { return etat.file.some(function (o) { return o.cle === cle && (o.etat === 'attente' || o.etat === 'conflit' || o.etat === 'envoi'); }); }
  function retirerDeFile(op) { etat.file = etat.file.filter(function (o) { return o !== op; }); }

  /** Révision à envoyer : celle vue par l'utilisateur, avancée sur les révisions produites par ses propres écritures. */
  function revSuivie(cle, r) {
    var m = suiteRev[cle] || {};
    for (var n = 0; m[r] !== undefined && n < 1000; n++) r = m[r];
    return r;
  }
  /**
   * Une écriture envoyée avec la révision s a rendu la révision r = s + 1 : les suivantes du même document en partent.
   * Les ops en attente de ce document ont été saisies après elle (sur une vue qui l'incluait) : elles partiront
   * de r, y compris après un rechargement de l'onglet (la file est sauvée).
   * r > s + 1 : le serveur l'a fusionnée par-dessus l'écriture d'un collègue, que les ops en attente n'ont pas vue :
   * elles gardent leur révision, et le serveur les contrôle à leur tour (fusion par champ, ou CONFLIT) ; sinon la
   * mesure d'un collègue sur le même champ serait écrasée en silence.
   */
  function avancer(cle, s, r) {
    if (r !== s + 1) return;
    (suiteRev[cle] = suiteRev[cle] || {})[s] = r;
    etat.file.forEach(function (o) { if (o.cle === cle && o.etat === 'attente') o.x.rev = r; });
  }

  /** Projection locale d'une op : d'abord celle déclarée par le domaine, sinon les règles du document (registre). */
  function projeter(op, doc) {
    var p = projections[op.d + '.' + op.a], def = registre[op.d];
    if (p) return p(doc, op.x, moi);
    if (def && (op.a === 'appliquer' || op.a === 'envoyerPhoto')) {
      var R = def.regles(), d = doc || R.vide(op.x.code, op.x.projet);
      try { R.appliquer(d, op.x, { par: moi, le: op.le, op: op.id }); }
      catch (e) { throw new Error(e.message); }
      d._local = true;
      // Marquer les éléments touchés (créés par cette op, ou visés par son id) : « en attente de synchronisation ».
      var base = op.id.replace(/^op-/, '');
      def.elements.forEach(function (k) {
        (d[k] || []).forEach(function (el) { if (el.id === op.x.id || String(el.id).indexOf('-' + base) > 0) el._local = true; });
      });
      return d;
    }
    throw new Error('Cette action demande le réseau : réessayez quand la connexion sera revenue.');
  }
  /**
   * Rejoue les ops en attente sur des documents qui viennent du serveur. seulement = liste de clés : à ne faire que
   * sur les documents fraîchement relus (rejouer sur une copie déjà projetée doublerait les saisies).
   */
  function reprojeter(seulement) {
    etat.file.forEach(function (o) {
      if (o.etat !== 'attente' && o.etat !== 'conflit') return;
      if (seulement && seulement.indexOf(o.cle) < 0) return;
      try { poser(o.cle, projeter(o, copie(etat.docs[o.cle]))); } catch (e) { /* projection devenue impossible : le serveur tranchera */ }
    });
  }

  function passerHorsLigne() {
    if (!enLigne) return;
    enLigne = false;
    clearInterval(ping); ping = setInterval(sonder, PING_MS);
    signaler();
  }
  function passerEnLigne() {
    clearInterval(ping); ping = null;
    if (enLigne) return;
    enLigne = true; pause = {}; signaler(); synchroniser().then(apresSynchro);
  }
  function sonder() { AP2.rpcBrut('session', 'moi').then(passerEnLigne, function () { /* toujours hors ligne */ }); }

  /** Appel réseau surveillé : une panne réseau fait passer hors ligne, une réponse fait repasser en ligne. */
  function appel(d, a, x, delai) {
    return AP2.rpcBrut(d, a, x, delai).then(function (r) { if (!enLigne) passerEnLigne(); return r; }, function (e) {
      // un envoi d'image (ou la conversion d'une impression en PDF) trop long n'est pas une coupure : l'appli reste en ligne
      if (e.code === 'RESEAU' && !(e.delai && (a === 'envoyerPhoto' || a === 'deposer'))) passerHorsLigne();
      throw e;
    });
  }

  function rafraichir() {
    return appel('affaires', 'tout').then(function (t) {
      var anciens = etat.docs, connus = {}, relus = Object.keys(t.docs);
      t.liste.forEach(function (a) { connus[a.code] = true; });
      etat.liste = t.liste;
      etat.docs = {};
      Object.keys(t.docs).forEach(function (k) { etat.docs[k] = t.docs[k]; });
      Object.keys(registre).forEach(function (d) {
        var lus = t[registre[d].tout] || {};
        Object.keys(lus).forEach(function (k) { etat.docs[k] = lus[k]; relus.push(k); });
      });
      // documents déjà ouverts mais hors préchargement : gardés tant que l'affaire existe (déjà projetés : on n'y
      // rejoue pas la file, ce qui doublerait les saisies)
      Object.keys(anciens).forEach(function (k) { var code = k.replace(/^[a-z]+:/, '').split('/')[0]; if (!etat.docs[k] && connus[code]) etat.docs[k] = anciens[k]; });
      etat.le = t.le;
      relus.forEach(relu);
      reprojeter(relus); sauver(); signaler();
      return etat.liste;
    });
  }

  /** Classe une erreur d'envoi : 'coupure' (réseau perdu), 'passager' (nouvel essai plus tard), 'conflit' ou 'refusee'. */
  function classer(op, e) {
    if (e.code === 'RESEAU') return e.delai && op.a === 'envoyerPhoto' ? 'passager' : 'coupure';
    if (PASSAGERES[e.code]) return 'passager';
    return e.code === 'CONFLIT' ? 'conflit' : 'refusee';
  }
  function planifierReessai() {
    if (reessai) return;
    reessai = setTimeout(function () { reessai = null; synchroniser(); }, REESSAI_MS + 100);
  }
  /**
   * Erreur passagère : l'op reste en attente, son document attend un peu, puis un nouvel essai est fait.
   * Une erreur qui revient (bogue serveur, fichier illisible…) ne tourne pas sans fin : après ESSAIS_MAX essais,
   * l'op passe « refusée » (Réessayer ou Abandonner). Serveur occupé et délai dépassé ne sont pas comptés.
   * Renvoie faux si l'op a été refusée.
   */
  function mettreEnPause(op, e) {
    if (e.code === 'RESEAU') op.expire = true;   // délai dépassé : l'image est peut-être déjà arrivée
    if (e.code !== 'OCCUPE' && e.code !== 'RESEAU' && (op.essais = (op.essais || 0) + 1) >= ESSAIS_MAX) {
      op.etat = 'refusee'; delete op.direct;
      op.message = 'Échec après ' + op.essais + ' essais : ' + e.message + ' Réessayez plus tard, ou abandonnez cette modification.';
      return false;
    }
    op.message = 'Nouvel essai automatique dans 30 s : ' + e.message;
    pause[op.cle] = Date.now() + REESSAI_MS;
    planifierReessai();
    return true;
  }
  /**
   * Op refusée. Un refus du serveur prouve que la requête n'a pas été appliquée (il reconnaît un op déjà appliqué
   * avant tout contrôle) : la marque « tente » tombe. Pas pour un refus local (image absente de l'appareil).
   */
  function refuser(op, e) {
    op.etat = 'refusee'; delete op.direct; delete op.essais;
    if (e.code !== 'PHOTO_ABSENTE') { delete op.tente; delete op.expire; }
    op.message = e.message;
  }
  /**
   * Écriture acceptée par le serveur. L'avertissement éventuel du serveur (texte à afficher, jamais enregistré) est
   * retiré du document gardé et rendu, pour que seul l'appelant de cette écriture l'affiche.
   * doc.inchange (jamais gardé) : op sans effet, servie sans écrire. La révision rendue n'est pas la sienne (celle
   * d'un collègue si elle a bougé, même s + 1) : les ops en attente n'y sont pas calées, le serveur les contrôle.
   */
  function reussi(op, revEnvoyee, doc) {
    var avert = doc.avertissement, inchange = !!doc.inchange;
    delete doc.avertissement; delete doc.inchange;
    delete op.expire; delete op.message; delete op.essais;
    retirerDeFile(op);
    if (!inchange) avancer(op.cle, revEnvoyee, doc.rev);
    // un collègue a écrit entre-temps (fusion acceptée par le serveur)
    if (doc.rev !== revEnvoyee + (inchange ? 0 : 1)) relu(op.cle);
    poser(op.cle, doc); reprojeter([op.cle]);
    envoye(op, doc); sauver(); signaler();
    return avert;
  }
  /** La requête part : le serveur l'aura peut-être appliquée même sans réponse (marque sauvée avec la file). */
  function tenter(op) { if (!op.tente) { op.tente = true; sauver(); } }
  /** Image dont l'envoi a expiré : si le serveur l'a déjà, inutile de la renvoyer (renvoie le document, ou null). */
  function dejaRecue(op) {
    return AP2.rpcBrut(op.d, 'lire', { code: op.x.code, projet: op.x.projet }).then(function (doc) {
      var t = regles(op.d).trouverPhoto(doc, idPhoto(op.id));
      return t && t.photo.fichier ? doc : null;
    });
  }
  /** L'op peut partir maintenant : en attente, document ni en pause ni déjà en cours d'envoi. */
  function pret(o) {
    return o.etat === 'attente' && !(o.retenu > Date.now()) && !(pause[o.cle] > Date.now()) && !etat.file.some(function (v) { return v.cle === o.cle && v.etat === 'envoi'; });
  }
  /** « Synchroniser maintenant », ↻ : les saisies retenues partent aussi. */
  function libererTout() { etat.file.forEach(function (o) { delete o.retenu; }); }
  /** Les saisies retenues de ce document peuvent partir ; rend vrai s'il y en avait. */
  function liberer(cle) {
    var n = 0;
    etat.file.forEach(function (o) { if (o.cle === cle && o.retenu) { delete o.retenu; n++; } });
    return n > 0;
  }

  /**
   * Op rejouable sur la version actuelle après un CONFLIT (C3, v19 AT-F04/F06 : fusion plutôt que perte) : toute op du
   * Suivi chantier est une intention (cocher telle action, ajouter telle note…) que le serveur applique ou refuse sur
   * le document du moment. L'émission d'un CR aussi : elle porte ce qui a été imprimé (n°, heure, contenu), enregistré
   * tel quel (v19 : un CR remis n'est jamais renuméroté).
   */
  function rejouable(op) { return !!(registre[op.d] && registre[op.d].rejouable && !op.x.auto); }
  /** Après une synchronisation réussie (en ligne, rien en cours) : rappels du noyau (dépôt des CR émis hors ligne). */
  function apresSynchro() {
    if (!enLigne || synchro) return;
    apres.slice().forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
  }
  /**
   * Relit le document d'une op en conflit, le pose (la vue suit l'écriture du collègue) et cale sur sa révision l'op et
   * celles qui attendent derrière elle ; l'op reste visible (projetée) le temps de son nouvel envoi. Rend le document lu.
   */
  function relirePourRejouer(op, via) {
    return via(op.d, 'lire', { code: op.x.code, projet: op.x.projet }).then(function (lu) {
      poser(op.cle, lu); relu(op.cle);
      etat.file.forEach(function (o) { if (o.cle === op.cle && (o === op || o.etat === 'attente')) o.x.rev = lu.rev; });
      try { poser(op.cle, projeter(op, copie(etat.docs[op.cle]))); } catch (e) { /* ne s'applique plus : le serveur le dira */ }
      reprojeter([op.cle]); sauver(); signaler();
      return lu;
    });
  }

  function synchroniser() {
    if (!enLigne) return Promise.resolve();
    if (synchro) { relancer = true; return Promise.resolve(); }   // une op arrivée pendant le tour partira à sa fin
    var aFaire = etat.file.filter(pret);
    if (!aFaire.length) return Promise.resolve();
    synchro = true; relancer = false; signaler();
    var bloques = {}, coupure = false;
    etat.file.forEach(function (o) { if (o.etat === 'conflit') bloques[o.cle] = true; });
    var suite = aFaire.reduce(function (p, op) {
      return p.then(function () {
        if (coupure || bloques[op.cle] || etat.file.indexOf(op) < 0 || !pret(op)) return;
        var x = copie(op.x);
        x.rev = revSuivie(op.cle, x.rev);
        op.etat = 'envoi';
        var envoyer = function () {
          return (op.expire ? dejaRecue(op) : Promise.resolve(null)).then(function (doc) {
            return doc || preparer(op, x).then(function (x2) { tenter(op); return AP2.rpcBrut(op.d, op.a, x2, delaiPour(op.a, x2)); });
          });
        };
        return envoyer().then(null, function (e) {
          // un collègue a écrit sur le même projet : relu, puis l'op rejouée une fois sur la version actuelle
          if (e.code !== 'CONFLIT' || !rejouable(op)) throw e;
          return relirePourRejouer(op, AP2.rpcBrut).then(function (lu) { x = copie(op.x); x.rev = lu.rev; return envoyer(); });
        }).then(function (doc) {
          // écriture différée : son appelant n'attend plus, l'avertissement est annoncé ici
          var avert = reussi(op, x.rev, doc);
          if (avert && AP2.ui) AP2.ui.toast(avert, 'info');
        }, function (e) {
          op.etat = 'attente';
          var c = classer(op, e);
          if (c === 'coupure') { coupure = true; return; }
          if (op.x.auto && (c === 'conflit' || c === 'refusee')) return abandonnerAuto(op, AP2.rpcBrut);
          if (c === 'passager') {
            if (mettreEnPause(op, e)) bloques[op.cle] = true;   // refusée après trop d'essais : n'arrête pas les suivantes
            return;
          }
          if (c === 'refusee') { refuser(op, e); return; }
          op.etat = c;
          op.message = e.message.replace(/^Modifié entre-temps/, rejouable(op) ? 'Modifié encore sur le serveur pendant le nouvel essai' : op.horsLigne ? 'Modifié sur le serveur pendant que vous étiez hors ligne' : 'Modifié entre-temps').replace(/\. Rechargez.*$/, '.') + ' Réappliquer : votre saisie est rejouée sur la version actuelle, le reste de ses changements est conservé.';
          // un conflit arrête le document (les saisies suivantes en dépendent) ; un refus n'arrête pas les suivantes
          bloques[op.cle] = true;
        });
      });
    }, Promise.resolve());
    return (tour = suite.then(function () {
      synchro = false;
      var encore = relancer; relancer = false;
      if (coupure) { passerHorsLigne(); sauver(); signaler(); return; }
      sauver(); signaler();
      if (encore && etat.file.some(pret)) return synchroniser();
      return rafraichir().then(apresSynchro, function () { /* la prochaine connexion rafraîchira */ });
    }));
  }

  /**
   * Attend que les documents de cles n'aient plus rien en cours d'envoi ni de prêt à partir (tour de synchronisation,
   * écriture directe) ; ce qui reste dans la file y reste (hors ligne, en pause après une erreur passagère, refusé, en
   * conflit). Borné, par sécurité.
   */
  function finEnvois(cles, n) {
    var garde = function (o) { return cles[o.cle]; };
    var suite = function () { return finEnvois(cles, n + 1); };
    if (n > 600) return Promise.resolve();
    if (synchro) return tour.then(suite, suite);
    if (etat.file.some(function (o) { return garde(o) && o.etat === 'envoi'; })) return new Promise(function (r) { setTimeout(r, 50); }).then(suite);
    if (enLigne && etat.file.some(function (o) { return garde(o) && pret(o); })) return synchroniser().then(suite, suite);
    return Promise.resolve();
  }

  /** Range l'op dans la file (projection locale) ; si elle y est déjà (envoi interrompu), elle garde sa place. */
  function enFile(op) {
    var doc;
    try { doc = projeter(op, copie(etat.docs[op.cle])); } catch (e) { retirerDeFile(op); sauver(); signaler(); return Promise.reject(e); }
    op.etat = 'attente'; delete op.direct;
    if (!enLigne) op.horsLigne = true;   // pour le message d'un conflit : « pendant que vous étiez hors ligne » seulement si c'est vrai
    if (etat.file.indexOf(op) < 0) etat.file.push(op);
    poser(op.cle, doc); sauver(); signaler();
    if (enLigne) synchroniser();
    return Promise.resolve(copie(doc));
  }
  function relancerCle(cle) { if (etat.file.some(function (o) { return o.cle === cle && o.etat === 'attente'; })) synchroniser(); }

  /**
   * Suppression d'une photo dont l'envoi n'a jamais été tenté : son envoi est annulé sur place (avec ses légendes),
   * rien ne part au serveur, et l'image est effacée (c'est ce que l'utilisateur demande). Renvoie null si la photo
   * est déjà envoyée, en cours d'envoi, ou si un envoi est parti sans réponse (réponse perdue, délai dépassé, onglet
   * fermé) : le serveur l'a peut-être, la suppression suit alors le chemin normal, rangée derrière la photo.
   */
  function annulerEnvoiPhoto(op) {
    var cle = op.cle, idPh = op.x.photo;
    var envoi = etat.file.filter(function (o) { return o.cle === cle && o.a === 'envoyerPhoto' && idPhoto(o.id) === idPh; })[0];
    if (!envoi || envoi.etat === 'envoi' || envoi.tente || envoi.expire) return null;
    etat.file = etat.file.filter(function (o) { return o !== envoi && !(o.cle === cle && o.d === op.d && o.x.photo === idPh); });
    var doc = copie(etat.docs[cle]);
    if (doc) {
      try { regles(op.d).appliquer(doc, { operation: 'retirerPhoto', id: op.x.id, photo: idPh }, { par: moi, le: op.le, op: op.id }); } catch (e) { /* déjà absente de la vue */ }
      doc._local = enAttente(cle) || undefined;
      poser(cle, doc);
    }
    sauver(); signaler();
    return oublierImage(idPh).then(function () {
      if (enLigne && !enAttente(cle)) rafraichir().catch(rien);   // efface les marques « en attente » restées sur l'élément
      return copie(etat.docs[cle]);
    });
  }

  /** Dernière op de la file pour ce document, ou null. */
  function derniere(cle) { for (var i = etat.file.length - 1; i >= 0; i--) if (etat.file[i].cle === cle) return etat.file[i]; return null; }
  /** Une op de ce document attend que l'utilisateur choisisse (conflit ou refus). */
  function aResoudre(cle) { return etat.file.some(function (o) { return o.cle === cle && (o.etat === 'conflit' || o.etat === 'refusee'); }); }
  /**
   * Coalescence (saisie continue) : l'op peut se fondre dans la dernière du document si c'est la même opération sur le
   * même élément, encore en attente et jamais tentée (une op tentée a peut-être été appliquée : le serveur ignorerait
   * ce qu'on y ajouterait, puisqu'il reconnaît son id), et si les règles du domaine ne la gardent pas à part (separees).
   */
  function fondable(op) {
    var def = registre[op.d], der = def && def.coalescer === op.x.operation && !op.x.auto ? derniere(op.cle) : null;
    var R = der && regles(op.d);
    // les règles du domaine peuvent garder deux saisies à part (Essais : une mesure puis le Type du critère)
    if (der && R.separees && R.separees(der.x, op.x)) return null;
    return der && der.etat === 'attente' && !der.tente && !der.expire && der.a === op.a && der.x.operation === op.x.operation && der.x.id === op.x.id ? der : null;
  }
  /**
   * Fond op dans der : ses champs remplacent ceux de der ; la valeur vue avant (fusion par champ) reste la première.
   * Un champ revenu à cette valeur vue (selon les règles du domaine : frappe refusée remise au départ, « 1505 » puis
   * Retour arrière) n'a rien changé : il est retiré de l'op, et l'op de la file s'il ne lui reste rien. Rien ne part
   * alors, et le changement d'un collègue sur ce champ ne devient pas un faux conflit.
   */
  function fondre(der, op) {
    var doc;
    try { doc = projeter(op, copie(etat.docs[op.cle])); } catch (e) { return Promise.reject(e); }
    var c = op.x.champs || {}, av = op.x.avant || {}, a = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    var R = regles(der.d);
    der.x.champs = der.x.champs || {}; der.x.avant = der.x.avant || {};
    Object.keys(c).forEach(function (k) {
      if (!a(der.x.champs, k) && a(av, k)) der.x.avant[k] = av[k];
      der.x.champs[k] = c[k];
      if (R.revenu && a(der.x.avant, k) && R.revenu(k, c[k], der.x.avant[k], der.x)) { delete der.x.champs[k]; delete der.x.avant[k]; }
    });
    if (!Object.keys(der.x.champs).length) {
      retirerDeFile(der);
      // plus rien n'attend pour ce document : ses marques « en attente de synchronisation » tombent
      if (!enAttente(op.cle)) { delete doc._local; registre[der.d].elements.forEach(function (k) { (doc[k] || []).forEach(function (el) { delete el._local; }); }); }
      poser(op.cle, doc); sauver(); signaler();
      return Promise.resolve(copie(doc));
    }
    der.quoi = libelle(der.d, der.x);
    poser(op.cle, doc); sauver(); signaler();
    if (enLigne) synchroniser();
    return Promise.resolve(copie(doc));
  }
  /**
   * Op automatique refusée ou en conflit : abandonnée sans rien demander, le document relu (la règle sera recalculée
   * sur la version lue). Rend le document relu, ou null.
   */
  function abandonnerAuto(op, via) {
    retirerDeFile(op); sauver(); signaler();
    return via(op.d, 'lire', { code: op.x.code, projet: op.x.projet }).then(function (lu) {
      if (enAttente(op.cle)) return null;   // d'autres saisies attendent : la prochaine relecture les rejouera
      poser(op.cle, lu); relu(op.cle); sauver(); signaler();
      return null;
    }, function () { return null; });
  }

  /**
   * Op d'un document par projet en conflit pendant une écriture directe (Interventions : même champ changé des deux
   * côtés) : comme à la synchronisation, elle reste dans la file « conflit » (Réappliquer ou Abandonner), le document
   * est relu et la saisie reste projetée dessus. Rien n'est perdu ni écrasé en silence. Rend le document projeté.
   */
  function garderEnConflit(op, e, via) {
    op.etat = 'conflit'; delete op.direct;
    op.message = e.message.replace(/\. Rechargez.*$/, '.') + ' Réappliquer : votre saisie est rejouée sur la version actuelle, le reste de ses changements est conservé.';
    sauver(); signaler();
    return via(op.d, 'lire', { code: op.x.code, projet: op.x.projet }).then(function (lu) { poser(op.cle, lu); relu(op.cle); }, rien).then(function () {
      reprojeter([op.cle]); sauver(); signaler();
      return copie(etat.docs[op.cle]);
    });
  }

  /** Une écriture, à son tour dans la série de son document. */
  function ecrireMaintenant(op) {
    var cle = op.cle;
    // une autre écriture du document : les saisies retenues partent d'abord (l'ordre est gardé)
    if (!op.retenu && liberer(cle)) sauver();
    if (registre[op.d] && op.x.operation === 'retirerPhoto') { var annule = annulerEnvoiPhoto(op); if (annule) return annule; }
    // photos emportées par l'op, vues sur l'appareil à son tour (celles ajoutées juste avant comprises)
    var em = registre[op.d] && registre[op.d].emporte ? registre[op.d].emporte(etat.docs[cle], op.x) : [];
    if (em.length) op.emporte = em;
    var der = fondable(op);
    if (der) return fondre(der, op);   // une saisie retenue fondue garde le délai de la première (au plus un envoi par délai)
    op.x.rev = revSuivie(cle, op.x.rev);
    if (op.retenu) {
      // saisie continue : rangée tout de suite, envoyée au bout du délai (ou plus tôt : M.envoyer, autre écriture)
      setTimeout(function () { if (enLigne) synchroniser(); }, Math.max(0, op.retenu - Date.now()) + 20);
      return enFile(op);
    }
    if (!enLigne || enAttente(cle)) return enFile(op);
    op.etat = 'envoi'; op.direct = true; etat.file.push(op); sauver();
    var envoi = copie(op.x), rejouee = false;
    var envoyer = function () { return preparer(op, envoi).then(function (x2) { tenter(op); return appel(op.d, op.a, x2, delaiPour(op.a, x2)); }); };
    return envoyer().then(null, function (e) {
      // C3 : un collègue a écrit sur le même projet → relu, et le geste rejoué une fois sur la version actuelle
      if (e.code !== 'CONFLIT' || !rejouable(op)) throw e;
      rejouee = true;
      return relirePourRejouer(op, appel).then(function (lu) { envoi = copie(op.x); envoi.rev = lu.rev; return envoyer(); });
    }).then(function (doc) {
      var avert = reussi(op, envoi.rev, doc); relancerCle(cle);
      var rendu = copie(etat.docs[cle]);
      if (avert) rendu.avertissement = avert;
      return rendu;
    }, function (e) {
      var c = classer(op, e);
      if (c === 'coupure') return enFile(op);
      if (op.x.auto && (c === 'conflit' || c === 'refusee')) return abandonnerAuto(op, appel).then(function () { relancerCle(cle); return null; });
      if (c === 'passager') {
        mettreEnPause(op, e);   // premier essai : jamais refusée ici
        return enFile(op).catch(function () { delete pause[cle]; throw e; });
      }
      if (rejouee && c === 'conflit') {
        // encore modifié pendant le nouvel essai : rangé dans la file, la synchro le rejoue (ou propose de choisir)
        return enFile(op);
      }
      if (op.a === 'envoyerPhoto' && c === 'conflit') {
        // ajouter une photo ne contredit pas ce qu'un collègue a écrit : on relit et on la range pour un nouvel envoi
        // la file est rejouée sur la copie relue : les gestes rangés derrière la photo restent visibles
        return appel(op.d, 'lire', { code: op.x.code, projet: op.x.projet }).then(function (doc) { poser(cle, doc); relu(cle); op.x.rev = doc.rev; reprojeter([cle]); }, rien)
          .then(function () { return enFile(op); });
      }
      if (registre[op.d] && c === 'conflit') return garderEnConflit(op, e, appel);
      if (op.a === 'envoyerPhoto') {
        // refus définitif : la photo reste sur l'appareil, rangée « refusée » (Réessayer ou Abandonner)
        refuser(op, e); sauver(); signaler(); relancerCle(cle);   // les gestes rangés derrière elle partent
        e.message = e.message + ' La photo reste sur cet appareil (fenêtre Synchronisation).';
        throw e;
      }
      retirerDeFile(op); sauver(); signaler(); relancerCle(cle);
      // rejoué sur la version d'un collègue et refusé (élément supprimé entre-temps…) : on dit pourquoi
      if (rejouee) e.message = 'Un collègue a modifié ce projet entre-temps et votre geste ne s\'y applique plus : ' + e.message;
      throw e;
    });
  }

  /**
   * Écriture générique : cle du document, rpc d/a, x (avec rev = révision vue), quoi = libellé pour la file ; idOp imposé (photo).
   * Mise en série par document : chaque écriture attend la précédente. Une photo ne retient les suivantes que le
   * temps d'entrer dans la file (« envoi ») : pendant son téléversement, elles sont projetées et rangées derrière elle
   * (enAttente), et partiront avec la révision qu'elle rendra.
   */
  function ecrireDoc(cle, d, a, x, quoi, opImpose, retenir) {
    x = copie(x);
    x.op = opImpose || idOp();
    var op = { id: x.op, d: d, a: a, x: x, cle: cle, code: x.code, etat: 'attente', le: new Date().toISOString(), quoi: quoi };
    if (retenir > 0) op.retenu = Date.now() + retenir;
    var tour = function () { return ecrireMaintenant(op); };
    var prec = chaines[cle] || Promise.resolve();
    var p = prec.then(tour, tour);
    // ecrireMaintenant inscrit l'op dans la file avant sa première attente : ce rappel, enregistré après celui du
    // tour, passe juste après cette inscription
    var fin = chaines[cle] = (a === 'envoyerPhoto' ? prec : p).then(rien, rien);
    fin.then(function () { if (chaines[cle] === fin) delete chaines[cle]; });
    return p;
  }

  /** Absent de l'appareil et serveur injoignable : erreur HORS_LIGNE (un document illisible n'est pas un document vide). */
  function horsLigne() { var e = new Error('Non disponible hors ligne (pas chargé avant la coupure).'); e.code = 'HORS_LIGNE'; return e; }
  function lireDoc(cle, d, a, x, absent) {
    if (!enLigne || enAttente(cle)) {
      var c = etat.docs[cle];
      return c ? Promise.resolve(copie(c)) : (absent ? Promise.resolve(absent()) : Promise.reject(horsLigne()));
    }
    return appel(d, a, x).then(function (doc) { poser(cle, doc); relu(cle); reprojeter([cle]); sauver(); signaler(); return copie(etat.docs[cle]); }, function (e) {
      if (e.code === 'RESEAU' && etat.docs[cle]) return copie(etat.docs[cle]);
      if (e.code === 'RESEAU' && absent) return absent();
      throw e;   // RESEAU sans copie : comme hors ligne, illisible
    });
  }

  /**
   * Photos restées sur l'appareil sans op dans la file (onglet fermé avant leur mise en file) : renvoyées avec
   * l'op d'origine (le serveur reconnaît un op déjà appliqué). Celles déjà sur le serveur sont simplement marquées.
   */
  function reprendreOrphelines() {
    return AP2.photos.enAttente().then(function (liste) {
      liste.forEach(function (enr) {
        var dom = enr.domaine || 'chantier', el = enr.element || enr.action;   // ancienne forme : photo du chantier, « action »
        if (!el || !registre[dom] || !enr.code || !enr.projet || photosEnCours[enr.id] || etat.aOublier.indexOf(enr.id) >= 0) return;
        if (etat.file.some(function (o) { return o.a === 'envoyerPhoto' && idPhoto(o.id) === enr.id; })) return;
        var cle = cleDoc(dom, enr.code, enr.projet), doc = etat.docs[cle], t = doc && regles(dom).trouverPhoto(doc, enr.id);
        if (t && t.photo.fichier) { AP2.photos.marquerEnvoyee(enr.id); return; }
        if (t) return;   // déjà dans la vue locale : une op la porte
        var x = { operation: 'ajouterPhoto', code: enr.code, projet: enr.projet, rev: doc ? doc.rev : 0, id: el, legende: enr.legende || '' };
        if (enr.origine) x.origine = enr.origine;
        ecrireDoc(cle, dom, 'envoyerPhoto', x, regles(dom).decrire(x), 'op-' + enr.id.replace(/^pho-/, '')).catch(rien);
      });
    }).catch(rien);
  }

  /** Libellé d'une op dans la file : « <projet> · <description des règles> ». */
  function libelle(d, x) {
    var aff = etat.docs[x.code], prj = aff && aff.projets.filter(function (p) { return p.id === x.projet; })[0];
    return (prj ? prj.nom + ' · ' : '') + regles(d).decrire(x, etat.docs[cleDoc(d, x.code, x.projet)]);
  }
  /** Documents connus d'un domaine : [{ cle, code, projet, doc }]. */
  function documents(d) {
    var pre = d + ':';
    return Object.keys(etat.docs).filter(function (k) { return k.indexOf(pre) === 0; }).map(function (k) {
      var p = k.slice(pre.length).split('/'); return { cle: k, code: p[0], projet: p[1], doc: copie(etat.docs[k]) };
    });
  }
  /**
   * Op d'un document « un par projet » (x.operation ∈ règles du domaine) ; rev = celle du document affiché.
   * x.auto (règle écrite par l'appareil) : rien n'est écrit (résolu à null) si une saisie de ce document attend que
   * l'utilisateur choisisse ; refusée ou en conflit, elle est abandonnée sans bruit (résolu à null).
   * opts.retenir (ms, saisie continue d'une op qui se fond : modifierFiche) : projetée et rangée tout de suite, envoyée
   * au bout de ce délai, à M.envoyer, ou avant la prochaine autre écriture du document. Rend le document projeté.
   * opts.op (identifiant d'op imposé, M.nouvelOp) : l'appelant connaît d'avance les ids que l'op créera (Essais : l'essai
   * posé par ✓ ✗ ⚠, que « Annuler » retire par son id).
   * opts.rev (révision de la copie MONTRÉE, plus ancienne que celle de l'appareil) : un écran qui diffère sa repeinture
   * pendant une saisie n'a pas montré l'écriture reçue d'un collègue ; l'op part de la révision vue, et le serveur la
   * contrôle (fusion par champ, ou CONFLIT) au lieu d'écraser en silence ce que l'utilisateur n'a jamais vu.
   */
  function appliquerDoc(d, code, projet, x, opts) {
    var def = registre[d];
    if (!def) return Promise.reject(new Error('Domaine inconnu : ' + d));
    var cle = cleDoc(d, code, projet), doc = etat.docs[cle], vue = opts && typeof opts.rev === 'number' ? opts.rev : null;
    x = copie(x); x.code = code; x.projet = projet; x.rev = doc ? (vue !== null && vue < doc.rev ? vue : doc.rev) : 0;
    if (def.completer) def.completer(x);
    if (x.auto && aResoudre(cle)) return Promise.resolve(null);
    // retenir : seulement une op qui se fond (saisie continue) ; une autre part tout de suite
    var retenir = opts && opts.retenir > 0 && def.coalescer === x.operation && !x.auto ? opts.retenir : 0;
    return ecrireDoc(cle, d, 'appliquer', x, libelle(d, x), (opts && opts.op) || null, retenir);
  }
  /**
   * Ajoute une photo (data URL déjà réduite) à un élément (action, fiche…). L'image est d'abord rangée sur l'appareil,
   * puis envoyée avec l'op (ou plus tard). Renvoie le document (projeté si l'envoi est différé).
   * o = { origine (photo reprise d'une sauvegarde : son identifiant d'origine), op + gardee (image déjà rangée sous
   * idPhoto(op), voir M.nouvelOp) }.
   * L'image n'est effacée que si la photo n'a pas pu être enregistrée du tout ; une photo refusée par le serveur
   * reste dans la file (Réessayer, ou Abandonner avec confirmation).
   */
  function photoDoc(d, code, projet, idElement, donnees, legende, o) {
    if (!registre[d]) return Promise.reject(new Error('Domaine inconnu : ' + d));
    o = o || {};
    var cle = cleDoc(d, code, projet), op = o.op || idOp(), idPh = idPhoto(op);
    var x = { operation: 'ajouterPhoto', code: code, projet: projet, id: idElement, legende: legende || '' };
    if (o.origine) x.origine = o.origine;
    photosEnCours[idPh] = true;
    var fini = function () { delete photosEnCours[idPh]; };
    // o.gardee : l'image est déjà rangée sous idPhoto(o.op) (restauration : toutes les images d'abord, puis les fiches)
    var garde = o.gardee ? Promise.resolve() : AP2.photos.garder(idPh, code, projet, donnees, false, { domaine: d, element: idElement, legende: x.legende, origine: x.origine });
    return garde.then(function () {
      var doc = etat.docs[cle]; x.rev = doc ? doc.rev : 0;
      return ecrireDoc(cle, d, 'envoyerPhoto', x, libelle(d, x), op);
    }).then(function (r) { fini(); return r; }, function (e) {
      fini();
      if (!etat.file.some(function (o) { return o.id === op; })) oublierImage(idPh);
      throw e;
    });
  }

  AP2.magasin = {
    aujourdhui: aujourdhui,
    /** Déclare un document « un par projet » d'un nouveau domaine (voir registre). */
    declarer: declarer,
    /** Projection locale d'une action du domaine affaires : function (doc|null, x, email) → doc (lève si invalide). */
    projeter: function (action, fn, quoi) { projections['affaires.' + action] = fn; fn.quoi = quoi; },
    sur: function (fn) { ecouteurs.push(fn); return function () { ecouteurs = ecouteurs.filter(function (f) { return f !== fn; }); }; },
    etat: resume,
    /**
     * Où en est l'envoi d'une saisie gardée sur l'appareil (doc._local), pour les messages : hors ligne « envoi au
     * retour du réseau » ; en ligne, « nouvel essai dans 30 s » (erreur passagère) ou « envoi en cours » (rangée
     * derrière un envoi en cours).
     */
    quandEnvoi: function () { return !enLigne ? 'envoi au retour du réseau' : resume().reessai ? 'nouvel essai dans 30 s' : 'envoi en cours'; },
    file: function () { return copie(etat.file); },
    estCharge: function () { return !!etat.le; },
    liste: function () { return copie(etat.liste); },
    affaire: function (code) { return copie(etat.docs[String(code || '').toUpperCase()]); },
    /** Documents connus d'un domaine (« chantier », « interventions ») : [{ cle, code, projet, doc }]. */
    documents: documents,
    /** Document gardé d'un projet (copie), ou null. */
    document: function (d, code, projet) { return copie(etat.docs[cleDoc(d, code, projet)]); },
    /** Une saisie de ce document attend que l'utilisateur choisisse (conflit ou refus) : sa copie n'est pas celle du serveur. */
    aResoudre: function (d, code, projet) { return aResoudre(cleDoc(d, code, projet)); },
    /** Tous les chantiers connus : [{ cle, code, projet, doc }]. */
    chantiers: function () { return documents('chantier'); },
    chantier: function (code, projet) { return copie(etat.docs[cleChantier(code, projet)]); },
    rafraichir: rafraichir, passerHorsLigne: passerHorsLigne, sonder: sonder, appel: appel,
    /** « Synchroniser maintenant » : retente aussi tout de suite les documents en attente d'un nouvel essai. */
    synchroniser: function () { pause = {}; libererTout(); return synchroniser(); },
    /**
     * Bouton ↻ (v19 _syncForcer) : envoie tout de suite ce qui attend ; s'il n'y a rien à envoyer, relit le serveur.
     * Rend { horsLigne } (rien n'est parti), { enCours } (un envoi tourne déjà), ou { envoyees, reste } après la
     * réponse du serveur ; rejette si le serveur n'a pas répondu à la relecture.
     */
    forcer: function () {
      if (!enLigne) { sonder(); return Promise.resolve({ horsLigne: true }); }
      if (synchro) return Promise.resolve({ enCours: true });
      pause = {}; libererTout();
      var avant = etat.file.filter(pret).length;
      var suite = avant ? synchroniser() : rafraichir();
      return suite.then(function () {
        if (!enLigne) return { horsLigne: true };
        var r = resume();
        return { envoyees: avant - r.attente, reste: r.attente, photos: r.photos };
      });
    },

    lireAffaire: function (code) {
      code = String(code || '').toUpperCase();
      return lireDoc(code, 'affaires', 'lire', { code: code });
    },
    /**
     * Lit le document d'un projet : le serveur en ligne, sinon la copie gardée (ou un document vide). strict : sans
     * copie gardée ni serveur, rejette (code HORS_LIGNE, ou RESEAU si la coupure survient pendant la lecture) au lieu de rendre un document vide (Interventions, C30).
     */
    lireDocument: function (d, code, projet, strict) {
      return lireDoc(cleDoc(d, code, projet), d, 'lire', { code: code, projet: projet }, strict ? null : function () { return regles(d).vide(code, projet); });
    },
    /** Compteur des relectures d'un document (voir relectures) : change quand une copie du serveur a pu apporter des écritures d'ailleurs. */
    relectures: function (d, code, projet) { return relectures[cleDoc(d, code, projet)] || 0; },
    lireChantier: function (code, projet) { return AP2.magasin.lireDocument('chantier', code, projet); },

    /** Écrit une action du domaine affaires. */
    ecrire: function (action, x) {
      x = copie(x); x.code = String(x.code || '').trim().toUpperCase();
      var p = projections['affaires.' + action];
      return ecrireDoc(x.code, 'affaires', action, x, p && p.quoi ? p.quoi(x) : action);
    },
    /** Applique une opération d'un document « un par projet » (voir appliquerDoc). */
    appliquer: appliquerDoc,
    /** Envoie tout de suite les saisies retenues d'un document (sortie du champ, navigation, onglet masqué). */
    envoyer: function (d, code, projet) {
      if (liberer(cleDoc(d, code, projet))) { sauver(); signaler(); }
      return enLigne ? synchroniser() : Promise.resolve();
    },
    /**
     * Envoie tout de suite ce qui attend pour les documents d'un projet (tous domaines : Suivi chantier, Interventions…),
     * saisies retenues et nouveaux essais en pause compris, et attend la fin de l'envoi (v19 prjEnvoyerAvantArchive :
     * « avant tout, ce qui n'est pas encore parti »). Rend les saisies du projet restées dans la file (hors ligne,
     * refusées, en conflit, serveur occupé) : vide si tout est parti.
     */
    envoyerProjet: function (code, projet) {
      var suffixe = ':' + code + '/' + projet, cles = {};
      etat.file.forEach(function (o) { var i = o.cle.indexOf(':'); if (i > 0 && o.cle.slice(i) === suffixe) cles[o.cle] = true; });
      Object.keys(cles).forEach(function (c) { liberer(c); delete pause[c]; });
      sauver(); signaler();
      var reste = function () { return copie(etat.file.filter(function (o) { return cles[o.cle]; })); };
      return finEnvois(cles, 0).then(reste, reste);
    },
    /** Applique une opération du Suivi chantier (x.operation ∈ CHANTIER_.OPERATIONS) ; rev = celle du document affiché. */
    chantierAppliquer: function (code, projet, x) { return appliquerDoc('chantier', code, projet, x); },
    /** Ajoute une photo à un élément d'un document « un par projet » (voir photoDoc). */
    photo: photoDoc,
    /** Ajoute une photo à une action ou une info du Suivi chantier. */
    chantierPhoto: function (code, projet, idAction, donnees, legende) { return photoDoc('chantier', code, projet, idAction, donnees, legende); },
    idPhoto: idPhoto,
    /** Identifiant d'une nouvelle op : pour ranger une image sous idPhoto(op) avant son envoi (M.photo, o.op et o.gardee). */
    nouvelOp: idOp,

    /**
     * Dépose le document d'un CR émis (réseau requis) ; remplacer : « Réessayer » d'un dépôt fait en HTML. Comme pour
     * une écriture, l'avertissement du serveur (déposé en HTML) n'est pas gardé : il est rendu à l'appelant seulement.
     */
    deposerCR: function (code, projet, id, html, remplacer) {
      var cle = cleChantier(code, projet);
      return appel('chantier', 'deposerCR', { code: code, projet: projet, id: id, html: html, remplacer: !!remplacer }).then(function (doc) {
        var avert = doc.avertissement;
        delete doc.avertissement;
        poser(cle, doc); reprojeter([cle]); sauver(); signaler();
        var rendu = copie(etat.docs[cle]);
        if (avert) rendu.avertissement = avert;
        return rendu;
      });
    },
    /** Rappel après chaque synchronisation réussie (et au démarrage, une fois le serveur relu). */
    apresSynchro: function (fn) { apres.push(fn); },
    /** Révision du document gardé d'un projet (sans le copier), ou null. */
    rev: function (d, code, projet) { var x = etat.docs[cleDoc(d, code, projet)]; return x ? x.rev : null; },
    revChantier: function (code, projet) { var d = etat.docs[cleChantier(code, projet)]; return d ? d.rev : null; },

    /** Copie de lecture seule (agenda, mails) : en ligne on relit, hors ligne on rend la dernière copie avec sa date. */
    copieLue: function (nom, d, a, x) {
      if (!enLigne) { var c = etat.copies[nom]; return Promise.resolve(c ? { valeur: c.valeur, le: c.le, ancienne: true } : null); }
      return appel(d, a, x).then(function (v) { etat.copies[nom] = { valeur: v, le: new Date().toISOString() }; sauver(); return { valeur: v, le: etat.copies[nom].le }; }, function (e) {
        var c = etat.copies[nom];
        if (e.code === 'RESEAU') return c ? { valeur: c.valeur, le: c.le, ancienne: true } : null;
        throw e;
      });
    },

    /**
     * Choix de l'utilisateur sur une op de la file : 'reappliquer' (conflit), 'reessayer' (refusée), 'abandonner'.
     * Abandonner une photo efface son image et retire ses légendes et sa suppression en attente (l'interface
     * demande confirmation avant).
     */
    resoudre: function (id, choix) {
      var op = etat.file.filter(function (o) { return o.id === id; })[0];
      if (!op) return Promise.resolve();
      if (choix === 'abandonner') {
        var idPh = op.a === 'envoyerPhoto' ? idPhoto(op.id) : null;
        etat.file = etat.file.filter(function (o) { return o !== op && !(idPh && o.cle === op.cle && o.d === op.d && o.x.photo === idPh); });
        sauver(); signaler();
        return (idPh ? oublierImage(idPh) : Promise.resolve()).then(function () {
          if (!enLigne) return;
          return synchroniser().then(rafraichir).catch(rien);
        });
      }
      if (choix === 'reessayer') {
        op.etat = 'attente'; delete op.message; delete op.essais; delete pause[op.cle];
        try { poser(op.cle, projeter(op, copie(etat.docs[op.cle]))); } catch (e) { /* le serveur tranchera */ }
        sauver(); signaler();
        return synchroniser();
      }
      var relire = registre[op.d] ? appel(op.d, 'lire', { code: op.x.code, projet: op.x.projet }) : appel('affaires', 'lire', { code: op.x.code });
      return relire.then(function (d) {
        etat.docs[op.cle] = d; relu(op.cle);
        etat.file.filter(function (o) { return o.cle === op.cle && (o.etat === 'conflit' || o.id === id); }).forEach(function (o) { o.x.rev = d.rev; o.etat = 'attente'; delete o.message; });
        reprojeter([op.cle]); sauver(); signaler();
        return synchroniser();
      });
    },

    demarrer: function () {
      restaurer(); signaler();
      window.addEventListener('online', sonder);
      window.addEventListener('offline', passerHorsLigne);
      etat.aOublier.slice().forEach(function (idPh) { oublierImage(idPh); });
      return synchroniser().then(rafraichir).then(function () {
        apresSynchro();
        reprendreOrphelines();
        AP2.photos.nettoyer();
      }).catch(function (e) { if (e.code !== 'RESEAU') console.error(e); });
    }
  };
})();
