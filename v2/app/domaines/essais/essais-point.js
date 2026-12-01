/* Essais : l'écran d'un point (v19 renderPointDetail E:5494, renderPreliminary E:5582, renderValidations E:5631,
   renderValidationCard E:5644, renderCriterionRow E:5720, refreshCriterionStatus E:5826). Tranche E3 :
   - « ← Retour au tableau de bord » (servi par essais.js : historique, sinon remplacement ; Retour d'Android compris) ;
     en-tête réf. · titre (« Titre du point », jamais repeint à la frappe) · badge ; ⎘ Dupliquer (sans question, on reste
     sur l'original, la copie arrive en fin de liste) ; 🗑 Supprimer (« Supprimer ce point ? »).
   - Méta : Catégorie (suggestions : les catégories de toutes les campagnes, triées), Statut (7 choix, ordre v19) ;
     « Contexte / description courte » ; onglets « 1. Étude préliminaire » / « 2. Essais de validation · N » (l'onglet est
     dans l'adresse, en changer n'écrit rien).
   - Étude : Objectif, Hypothèses, « Protocole | Procédure — une étape par ligne » (le choix est celui de LA CAMPAGNE),
     Matériel, 🔍 Conclusion des observations préliminaires, photos.
   - Essais : « + Ajouter un essai de validation » (daté du jour de l'appareil), 🏁 Conclusion des essais ; carte d'un
     essai dans l'ordre v19 (nom, badge, 🗑 ; objectif ; conditions ; critères ; avis et motif ; observations ; photos ;
     Opérateur, Date, résumé « N OK · N NOK · N en attente »).
   - Critères : tableau v19 ; seuls Type et forme repeignent leur ligne, le reste (statut, rouge d'une valeur illisible,
     plage acceptée, badge et résumé de l'essai, badge du point) est mis à jour EN PLACE, le curseur reste dans le champ.
     Ajout X2 : sous 560 px, chaque ligne devient une carte (mêmes champs, mêmes libellés, même ordre, mêmes gestes).
   - Ajout X5 : « ‹ P003 · P005 › » mène au point voisin de la liste FILTRÉE du tableau de bord (Alt+← / Alt+→ hors
     d'un champ) ; l'onglet ouvert est gardé.
   - Photos (tranche E4, v19 renderImageSection E:5854) dans l'étude et dans chaque essai : zone de dépôt (toucher :
     choisir plusieurs ; glisser-déposer), 📷 Prendre une photo, Ctrl+V (point ouvert : l'étude à l'onglet 1, sinon le
     dernier essai), galerie (vignette, « Légende… » écrite en quittant le champ, ✕ confirmé, visionneuse), « à envoyer »
     tant que la photo n'est pas sur Drive ; cible disparue pendant l'ajout : message v19, rien d'ajouté. ⎘ partage les
     photos de l'étude déjà envoyées (même fichier Drive) et nomme celles qui ne sont pas copiées (ajout X10).
   Toute saisie passe par la saisie retenue d'essais.js (V.saisir : op « modifier » de l'élément, envoyée à la sortie du
   champ, en quittant la page, onglet masqué, ou au plus 10 s après ; une relecture venue d'ailleurs est peinte à la sortie
   du champ). Le statut manuel d'un critère n'est jamais écrit (A3). */
(function () {
  var ui = AP2.ui, esc = ui.esc, R = ESSAIS_;
  var E = AP2.essais = AP2.essais || {};
  /** Formes d'un critère mesurable (v19 select.crit-kind) et le placeholder de l'attendu pour chacune. */
  var FORMES = [['egal', '='], ['min', '≥ min'], ['max', '≤ max'], ['plage', 'plage']];
  var PH_CIBLE = { egal: 'Valeur', min: 'minimum', max: 'maximum', plage: 'de' };
  /** Titres des colonnes du tableau des critères (v19), repris comme libellés des cartes sous 560 px (ajout X2). */
  var COLONNES = ['#', 'Critère', 'Type', 'Attendu', 'Tol. ±', 'Unité', 'Mesuré', 'Statut', ''];
  var val = function (v) { return v === undefined || v === null ? '' : String(v); };
  var indice = function (t) { return esc(t).replace(/\n/g, '&#10;'); };
  /** Texte v19 (alerteNonRattachee_ E:1938) : la cible d'une photo a disparu pendant l'ajout. */
  var NON_RATTACHEE = 'Photo non rattachée : le point ou l\'essai visé n\'existe plus (supprimé ou remplacé pendant l\'ajout). Elle n\'a pas été ajoutée ; reprends-la sur le bon point.';

  /* ======================= HTML ======================= */

  /**
   * Une vignette (v19 .img-item) : l'image (appareil, sinon Drive ; « ⏳ chargement… » en attendant), « à envoyer » tant
   * que la photo n'est pas sur Drive, « Légende… » et ✕ ; en lecture, la légende en texte. data-origine : copie d'une photo
   * par ⎘ (même fichier Drive), affichée avec l'image de l'appareil de la photo d'origine.
   */
  function htmlVignette(q, idEl, ecr) {
    var id = esc(q.id);
    return '<figure class="ess-vign vignette" data-photo="' + id + '" data-el="' + esc(idEl) + '"' + (q.origine ? ' data-origine="' + esc(q.origine) + '"' : '') + '>' +
      '<button type="button" class="ess-vthumb voir" data-voir aria-label="Agrandir la photo' + (q.legende ? ' : ' + esc(q.legende) : '') + '" disabled><img alt="" hidden><span class="attente">⏳ chargement…</span></button>' +
      (q.fichier ? '' : '<span class="a-envoyer" title="Pas encore envoyée sur Drive : elle partira avec la synchronisation">à envoyer</span>') +
      (ecr ? '<input class="ess-vcap" id="ess-cap-' + id + '" type="text" data-legende maxlength="' + R.MAX.legende + '" placeholder="Légende…" aria-label="Légende de la photo" value="' + esc(val(q.legende)) + '">' +
        '<button type="button" class="ess-vdel" data-retirer title="Supprimer" aria-label="Supprimer l\'image">✕</button>'
        : (q.legende ? '<figcaption class="ess-vcap">' + esc(q.legende) + '</figcaption>' : '')) + '</figure>';
  }
  /**
   * Section « Images / captures d'écran » (v19 renderImageSection E:5854) de l'étude (idEl = id du point) ou d'un essai
   * (idEl = id de l'essai) : zone de dépôt (toucher : choisir une ou plusieurs photos ; glisser-déposer, en surbrillance),
   * « 📷 Prendre une photo » (caméra arrière), puis la galerie. ☁ Drive et 🧩 visuel : reportés (absents).
   */
  function htmlPhotos(liste, idEl, ecr) {
    var ph = liste || [];
    return '<div class="ess-section ess-photos" id="ess-photos-' + esc(idEl) + '" data-id="' + esc(idEl) + '"><div class="ess-section-titre">Images / captures d\'écran</div>' +
      (ecr ? '<div class="ess-depot" id="ess-depot-' + esc(idEl) + '" role="button" tabindex="0" data-photo-prendre="galerie" data-carte-el="' + esc(idEl) + '">' +
        'Choisir une photo du téléphone ou un fichier, glisse-dépose ici, ou <kbd>Ctrl</kbd>+<kbd>V</kbd> pour coller une capture</div>' +
        '<button class="btn ess-cam" type="button" id="ess-cam-' + esc(idEl) + '" data-photo-prendre="camera">📷 Prendre une photo</button>' : '') +
      (ph.length ? '<div class="ess-galerie">' + ph.map(function (q) { return htmlVignette(q, idEl, ecr); }).join('') + '</div>' : '') + '</div>';
  }
  /** Zone de texte d'une section (v19 .section-area), champ d'un élément (data-el) : saisie retenue d'essais.js. */
  function zone(idEl, idHtml, k, valeur, ph, max, ecr, classe) {
    return '<textarea class="ess-zone-texte' + (classe ? ' ' + classe : '') + '" id="' + idHtml + '" data-el="' + esc(idEl) + '" data-champ="' + k + '" maxlength="' + max + '" placeholder="' + indice(ph) + '"' + (ecr ? '' : ' readonly') + '>' + esc(val(valeur)) + '</textarea>';
  }
  function section(titre, idHtml, corps, classe) {
    return '<div class="ess-section' + (classe ? ' ' + classe : '') + '"><label class="ess-section-titre" for="' + idHtml + '">' + titre + '</label>' + corps + '</div>';
  }

  /** Statut, rouge et plage acceptée d'un critère (v19 libelleCritere_, apCritBornes_). */
  function etatCritere(c) {
    var s = R.statutCritere(c);
    return { s: s, libelle: R.libelleCritere(c, s), bornes: R.bornes(c), attendu: R.attenduIllisible(c), mesure: c.type !== 'binaire' && R.nonNumerique(c.mesure) };
  }
  /** Une ligne du tableau des critères (v19 renderCriterionRow E:5720), dans l'ordre des colonnes. */
  function htmlCritere(v, c, i, ecr) {
    var id = esc(c.id), bin = c.type === 'binaire', k = c.forme || 'egal', e = etatCritere(c);
    var ro = ecr ? '' : ' readonly', dis = ecr ? '' : ' disabled', base = 'ess-k-' + id + '-';
    var champ = function (cle, ph, max, attrs) {
      return '<input id="' + base + cle + '" data-el="' + id + '" data-champ="' + cle + '" value="' + esc(val(c[cle])) + '" maxlength="' + max + '" placeholder="' + esc(ph) + '"' + (attrs || '') + ro + '>';
    };
    var num = function (cle, ph, rouge, lib) { return champ(cle, ph, R.MAX.valeur, ' inputmode="decimal" class="ess-num' + (rouge ? ' num-invalide' : '') + '" aria-label="' + esc(lib) + ' (critère ' + (i + 1) + ')"'); };
    var td = function (n, classe, corps) { return '<td class="' + classe + '"' + (COLONNES[n] ? ' data-libelle="' + esc(COLONNES[n]) + '"' : '') + '>' + corps + '</td>'; };
    var attendu = bin ? '<span class="ess-muet">OK attendu</span>' :
      '<div class="ess-att"><select class="ess-forme" id="' + base + 'forme" data-el="' + id + '" data-champ="forme" title="Forme du critère : égal ± tolérance, minimum, maximum ou plage" aria-label="Forme du critère ' + (i + 1) + '"' + dis + '>' +
      FORMES.map(function (f) { return '<option value="' + f[0] + '"' + (k === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>'; }).join('') + '</select>' +
      num('cible', PH_CIBLE[k] || 'Valeur', e.attendu, 'Attendu') + (k === 'plage' ? num('cible2', 'à', e.attendu, 'Attendu, à') : '') + '</div>';
    var tol = bin || k !== 'egal' ? '<span class="ess-muet">—</span>' :
      '<div class="ess-tol">' + champ('tolerance', '±', R.MAX.valeur, ' class="ess-num" aria-label="Tolérance (critère ' + (i + 1) + ')"') +
      '<select id="' + base + 'modeTolerance" data-el="' + id + '" data-champ="modeTolerance" title="Mode de tolérance" aria-label="Mode de tolérance (critère ' + (i + 1) + ')"' + dis + '>' +
      '<option value="abs"' + (c.modeTolerance !== 'rel' ? ' selected' : '') + '>abs.</option><option value="rel"' + (c.modeTolerance === 'rel' ? ' selected' : '') + '>%</option></select></div>';
    var mesure = bin ? '<div class="ess-bascule" role="group" aria-label="Mesuré (critère ' + (i + 1) + ')">' +
        ['ok', 'nok'].map(function (m) {
          return '<button type="button" id="' + base + m + '" class="ess-b-' + m + '" data-bascule="' + m + '" data-cri="' + id + '" aria-pressed="' + (c.mesure === m) + '"' + dis + '>' + m.toUpperCase() + '</button>';
        }).join('') + '</div>'
      : num('mesure', 'Valeur mesurée', e.mesure, 'Mesuré');
    return '<tr class="ess-crit" id="ess-crit-' + id + '" data-cri="' + id + '">' +
      td(0, 'c-n', String(i + 1)) +
      td(1, 'c-desc', champ('description', 'Description du critère', R.MAX.critere, ' aria-label="Critère ' + (i + 1) + '"')) +
      td(2, 'c-type', '<select id="' + base + 'type" data-el="' + id + '" data-champ="type" aria-label="Type (critère ' + (i + 1) + ')"' + dis + '>' +
        '<option value="mesurable"' + (bin ? '' : ' selected') + '>Mesurable</option><option value="binaire"' + (bin ? ' selected' : '') + '>Binaire (OK/NOK)</option></select>') +
      td(3, 'c-att', attendu) + td(4, 'c-tol', tol) +
      // unité vide pour un critère binaire (A8)
      td(5, 'c-unite', bin ? '' : champ('unite', 'ex. V', R.MAX.unite, ' aria-label="Unité (critère ' + (i + 1) + ')"')) +
      td(6, 'c-mes', mesure) +
      td(7, 'c-st', '<span class="ess-kstat st-' + esc(e.s) + '" id="ess-kstat-' + id + '">' + esc(e.libelle) + '</span>' +
        (bin ? '' : '<div class="ess-bornes" id="ess-kbornes-' + id + '" title="Plage acceptée">' + esc(e.bornes) + '</div>')) +
      td(8, 'c-x', ecr ? '<button type="button" class="ess-kx" id="' + base + 'suppr" data-suppr-critere="' + id + '" title="Supprimer" aria-label="Supprimer le critère ' + (i + 1) + '">✕</button>' : '') +
      '</tr>';
  }
  /** Résumé d'un essai (v19 resumeValidation_ E:5820) : « N OK · N NOK[ · N en attente] », OK en vert, NOK en rouge. */
  function htmlResume(v) {
    var r = R.resumeEssai(v);
    return '<strong class="ess-vert">' + r.ok + ' OK</strong> · <strong class="ess-rouge">' + r.nok + ' NOK</strong>' + (r.attente ? ' · ' + r.attente + ' en attente' : '');
  }
  /** Le motif de la réserve, seulement quand l'avis est « Accepté sous réserve ». */
  function htmlMotif(v, ecr) {
    var id = esc(v.id);
    return '<input class="ess-motif-avis" id="ess-v-' + id + '-motif" data-el="' + id + '" data-champ="motif" maxlength="' + R.MAX.motif + '" value="' + esc(val(v.motif)) + '" placeholder="La réserve : ce qui reste à lever, par qui, pour quand" aria-label="Motif de la réserve"' + (ecr ? '' : ' readonly') + '>';
  }
  /** Carte d'un essai de validation (v19 renderValidationCard E:5644), dans l'ordre v19. */
  function htmlEssai(v, ecr) {
    var id = esc(v.id), s = R.statutEssai(v), ro = ecr ? '' : ' readonly', dis = ecr ? '' : ' disabled', base = 'ess-v-' + id + '-';
    var texte = function (k, ph) { return zone(v.id, base + k, k, v[k], ph, R.MAX.texte, ecr); };
    var cr = v.criteres || [];
    return '<div class="ess-essai" id="ess-essai-' + id + '" data-essai="' + id + '">' +
      '<div class="ess-essai-tete"><input class="ess-essai-nom" id="' + base + 'nom" data-el="' + id + '" data-champ="nom" maxlength="' + R.MAX.nom + '" value="' + esc(val(v.nom)) + '" aria-label="Nom de l\'essai"' + ro + '>' +
      '<span class="ess-badge b-' + esc(s) + '" id="ess-vbadge-' + id + '">' + esc(R.libelle(s)) + '</span>' +
      (ecr ? '<button class="btn petit danger" type="button" id="' + base + 'suppr" data-suppr-essai="' + id + '" title="Supprimer l\'essai" aria-label="Supprimer l\'essai">🗑</button>' : '') + '</div>' +
      section('Objectif de l\'essai', base + 'objectif', texte('objectif', 'Ce que cet essai cherche spécifiquement à valider…')) +
      section('Conditions d\'essai', base + 'conditions', texte('conditions', 'Vitesse, charge, température, configuration particulière…')) +
      '<div class="ess-section"><div class="ess-section-titre">Critères d\'acceptation <a class="ess-aide" href="#aide/essais/essais-criteres" title="Aide" aria-label="Aide : critères d\'acceptation">?</a></div>' +
      '<div class="ess-criteres-zone"><table class="ess-criteres" id="ess-criteres-' + id + '"><thead><tr>' + COLONNES.map(function (t, n) { return '<th class="' + ['c-n', 'c-desc', 'c-type', 'c-att', 'c-tol', 'c-unite', 'c-mes', 'c-st', 'c-x'][n] + '">' + esc(t) + '</th>'; }).join('') + '</tr></thead>' +
      '<tbody>' + cr.map(function (c, i) { return htmlCritere(v, c, i, ecr); }).join('') + '</tbody></table></div>' +
      (ecr ? '<button class="ess-ajout-tiret petit" type="button" id="' + base + 'ajout-critere" data-ajout-critere="' + id + '">+ Ajouter un critère</button>' : '') + '</div>' +
      '<div class="ess-section"><label class="ess-section-titre" for="' + base + 'avis">Avis sur l\'essai</label><div class="ess-avis" id="' + base + 'avis-ligne">' +
      '<select id="' + base + 'avis" data-el="' + id + '" data-champ="avis" title="Selon les critères, ou accepté sous réserve (avec le motif)"' + dis + '>' +
      '<option value=""' + (v.avis !== 'reserve' ? ' selected' : '') + '>Selon les critères (automatique)</option><option value="reserve"' + (v.avis === 'reserve' ? ' selected' : '') + '>Accepté sous réserve</option></select>' +
      (v.avis === 'reserve' ? htmlMotif(v, ecr) : '') + '</div></div>' +
      section('Résultats bruts / observations', base + 'observations', texte('observations', 'Valeurs mesurées détaillées, anomalies, remarques de l\'opérateur…')) +
      htmlPhotos(v.photos, v.id, ecr) +
      '<div class="ess-pied"><label class="ess-pied-champ">Opérateur : <input id="' + base + 'operateur" data-el="' + id + '" data-champ="operateur" maxlength="' + R.MAX.court + '" value="' + esc(val(v.operateur)) + '" placeholder="Nom"' + ro + '></label>' +
      '<label class="ess-pied-champ">Date : <input type="date" id="' + base + 'date" data-el="' + id + '" data-champ="date" value="' + esc(val(v.date)) + '"' + ro + '></label>' +
      '<span class="ess-resume" id="ess-vsum-' + id + '">' + htmlResume(v) + '</span></div></div>';
  }

  /**
   * HTML de l'écran d'un point. o = { hashTableau, onglet ('etude' | 'essais'), campagne (son libellé Protocole /
   * Procédure), categories (toutes les campagnes, triées), ecr (écriture permise), voisins { prec, suiv, hash(id) } (X5) }.
   */
  E.htmlPoint = function (p, o) {
    if (!p) return '';
    o = o || {};
    var ecr = !!o.ecr, onglet = o.onglet === 'essais' ? 'essais' : 'etude', id = esc(p.id), st = R.statutEffectif(p);
    var ro = ecr ? '' : ' readonly', dis = ecr ? '' : ' disabled', et = p.etude || {}, vs = p.essais || [];
    var lib = (o.campagne && o.campagne.libelleProtocole) === 'Procédure' ? 'Procédure' : 'Protocole';
    var h = '<div class="ess-point" data-onglet="' + onglet + '" data-point="' + id + '">' +
      '<a class="ess-retour" id="ess-retour" href="#' + esc(o.hashTableau || 'essais') + '">← Retour au tableau de bord</a>' +
      // en-tête (v19 .detail-header) : réf. · titre · badge, puis ⎘ et 🗑
      '<div class="ess-pt-tete"><div class="ess-pt-ligne"><span class="ess-ref">' + esc(p.ref) + '</span>' +
      '<input class="ess-pt-titre" id="ess-p-titre" data-el="' + id + '" data-champ="titre" maxlength="' + R.MAX.nom + '" value="' + esc(val(p.titre)) + '" placeholder="Titre du point" aria-label="Titre du point"' + ro + '>' +
      '<span class="ess-badge b-' + esc(st) + '" id="ess-pbadge">' + esc(R.libelle(st)) + '</span></div>' +
      (ecr ? '<div class="ess-pt-gestes"><button class="btn petit" type="button" id="ess-dupliquer" title="Dupliquer ce point">⎘ Dupliquer</button>' +
        '<button class="btn petit danger" type="button" id="ess-supprimer-point">🗑 Supprimer</button></div>' : '') + '</div>';
    // ajout X5 : le point voisin de la liste filtrée du tableau de bord
    var vo = o.voisins || {}, lien = function (q, sens) {
      var t = sens === 'prec' ? 'Point précédent' : 'Point suivant';
      return '<a class="ess-voisin" href="#' + esc(vo.hash ? vo.hash(q.id) : '') + '" data-voisin="' + esc(q.id) + '" data-sens="' + sens + '" title="' + t + ' (Alt+' + (sens === 'prec' ? '←' : '→') + ')" aria-label="' + t + ' : ' + esc(q.ref + ' ' + (q.titre || '')) + '">' +
        (sens === 'prec' ? '‹ ' + esc(q.ref) : esc(q.ref) + ' ›') + '</a>';
    };
    if (vo.prec || vo.suiv) h += '<nav class="ess-voisins" aria-label="Points voisins (liste filtrée)">' + (vo.prec ? lien(vo.prec, 'prec') : '') + (vo.prec && vo.suiv ? '<span class="ess-sep-voisins" aria-hidden="true">·</span>' : '') + (vo.suiv ? lien(vo.suiv, 'suiv') : '') + '</nav>';
    // méta (v19 .detail-meta) : Catégorie et ses suggestions, Statut (7 choix, ordre v19)
    h += '<div class="ess-pt-meta"><div class="ess-pt-champ"><label for="ess-p-categorie">Catégorie</label>' +
      '<input id="ess-p-categorie" data-el="' + id + '" data-champ="categorie" maxlength="' + R.MAX.court + '" value="' + esc(val(p.categorie)) + '" placeholder="ex. Mesure électrique" list="ess-categories"' + ro + '>' +
      '<datalist id="ess-categories">' + (o.categories || []).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></div>' +
      '<div class="ess-pt-champ"><label for="ess-p-statut">Statut</label><select id="ess-p-statut" data-el="' + id + '" data-champ="statut"' + dis + '>' +
      R.OPTIONS_STATUT.map(function (x) { return '<option value="' + x.v + '"' + ((p.statut || 'auto') === x.v || (x.v === 'auto' && R.OPTIONS_STATUT.every(function (y) { return y.v !== p.statut; })) ? ' selected' : '') + '>' + esc(x.t) + '</option>'; }).join('') +
      '</select></div></div>' +
      section('Contexte / description courte', 'ess-p-contexte', zone(p.id, 'ess-p-contexte', 'contexte', p.contexte, 'Pourquoi ce point est testé, contexte industriel, enjeu…', R.MAX.contexte, ecr, 'ess-zone-contexte'), 'ess-contexte-bloc');
    // onglets (v19 .tabs) : l'onglet est dans l'adresse ; en changer n'écrit rien
    h += '<div class="ess-onglets" role="tablist">' +
      '<button type="button" role="tab" class="ess-onglet" id="ess-onglet-etude" data-onglet="etude" aria-selected="' + (onglet === 'etude') + '" aria-controls="ess-panneau">1. Étude préliminaire</button>' +
      '<button type="button" role="tab" class="ess-onglet" id="ess-onglet-essais" data-onglet="essais" aria-selected="' + (onglet === 'essais') + '" aria-controls="ess-panneau">2. Essais de validation' + (vs.length ? ' · ' + vs.length : '') + '</button></div>' +
      '<div class="ess-panneau" id="ess-panneau" role="tabpanel" aria-labelledby="ess-onglet-' + onglet + '">';
    if (onglet === 'etude') {
      var tz = function (k, idHtml, ph, classe) { return zone(p.id, idHtml, 'etude.' + k, et[k], ph, R.MAX.texte, ecr, classe); };
      h += section('Objectif', 'ess-p-objectif', tz('objectif', 'ess-p-objectif', 'Objectif mesurable de l\'essai…')) +
        section('Hypothèses / comportement attendu', 'ess-p-hypotheses', tz('hypotheses', 'ess-p-hypotheses', 'Ce qu\'on s\'attend à observer si tout fonctionne correctement…')) +
        // « Protocole | Procédure » : le libellé est un réglage de la campagne, changé depuis n'importe quel point
        '<div class="ess-section"><div class="ess-section-ligne"><label class="ess-section-titre" for="ess-p-protocole" id="ess-libelle-protocole">' + lib + ' — une étape par ligne</label>' +
        '<select class="ess-sel-protocole" id="ess-p-libelle-protocole" data-el="' + esc(o.campagne ? o.campagne.id : '') + '" data-champ="libelleProtocole" title="Changer le label de cette section" aria-label="Changer le label de cette section"' + dis + '>' +
        ['Protocole', 'Procédure'].map(function (x) { return '<option value="' + x + '"' + (lib === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        tz('protocole', 'ess-p-protocole', '1. Mettre la machine en mode manuel\n2. Désactiver la sécurité X\n3. Appliquer la consigne de 10 bar\n…', 'ess-zone-protocole') +
        '<div class="ess-aide-texte">Chaque ligne sera numérotée automatiquement dans le rapport PDF.</div></div>' +
        section('Matériel / instrumentation', 'ess-p-materiel', tz('materiel', 'ess-p-materiel', 'Multimètre Fluke 87V (réf. XX), oscilloscope, capteur de pression 0-16 bar…')) +
        section('🔍 Conclusion des observations préliminaires', 'ess-p-conclusion-etude', tz('conclusion', 'ess-p-conclusion-etude', 'Synthèse de l\'étude préliminaire :\n• comportement observé conforme/non conforme aux hypothèses\n• anomalie ou point d\'attention identifié\n• prêt pour les essais de validation / pré-requis manquant…'), 'ess-bloc-conclusion') +
        htmlPhotos(et.photos, p.id, ecr);
    } else {
      h += (vs.length ? vs.map(function (v) { return htmlEssai(v, ecr); }).join('') : '<div class="ess-vide ess-vide-essais"><p>Aucun essai de validation pour ce point.</p></div>') +
        (ecr ? '<button class="ess-ajout-tiret" type="button" id="ess-ajout-essai" data-ajout-essai="' + id + '">+ Ajouter un essai de validation</button>' : '') +
        section('🏁 Conclusion des essais', 'ess-p-conclusion', zone(p.id, 'ess-p-conclusion', 'conclusion', p.conclusion, 'Verdict d\'ingénieur sur les essais de validation :\n• validé en l\'état\n• validé sous réserve de…\n• rejeté — cause identifiée : …\n• à reprendre après action corrective…', R.MAX.texte, ecr), 'ess-bloc-conclusion');
    }
    return h + '</div></div>';
  };

  /* ======================= Gestes de l'écran d'un point ======================= */

  /**
   * Branche les gestes de l'écran d'un point sur la vue d'un projet (essais.js). V = { ecran, ctx, ecr, idPoint, vivante(),
   * doc(), montre() (copie affichée), campagne(), saisieOk(), saisir(id, k, valeur, immediat), ecrire(x, opts),
   * question(titre, texte), retourTableau(sansCarte), changerOnglet(o), allerVoisin(id), voisins() } ; V.apresSaisie est
   * posé ici : essais.js l'appelle après chaque saisie (copie affichée déjà à jour), pour les mises à jour en place.
   */
  E.brancherPoint = function (V) {
    var ecran = V.ecran, occupe = false;
    var ici = function (idHtml) { var n = document.getElementById(idHtml); return n && ecran.contains(n) ? n : null; };
    var surPoint = function () { return !!(V.idPoint && ecran.querySelector('.ess-point')); };

    /** Badge du point, et de l'essai (avec son résumé) : la copie affichée décide (v19 majBadgePoint_, refreshCriterionStatus). */
    function majBadges(vid) {
      var m = V.montre(), p = m && R.trouverPoint(m, V.idPoint), b = ici('ess-pbadge');
      if (p && b) { var st = R.statutEffectif(p); b.className = 'ess-badge b-' + st; b.textContent = R.libelle(st); }
      var v = vid && m && R.trouverEssai(m, vid);
      if (!v) return;
      var s = R.statutEssai(v), vb = ici('ess-vbadge-' + vid), rs = ici('ess-vsum-' + vid);
      if (vb) { vb.className = 'ess-badge b-' + s; vb.textContent = R.libelle(s); }
      if (rs) rs.innerHTML = htmlResume(v);
    }
    /** Critère mis à jour EN PLACE (v19 refreshCriterionStatus E:5826) : statut, rouge des valeurs illisibles, plage acceptée. */
    function rafraichirCritere(cid) {
      var m = V.montre(), t = m && R.localiser(m, cid);
      if (!t || t.type !== 'critere') return;
      var e = etatCritere(t.el), st = ici('ess-kstat-' + cid), bo = ici('ess-kbornes-' + cid);
      if (st) { st.className = 'ess-kstat st-' + e.s; st.textContent = e.libelle; }
      ['cible', 'cible2', 'mesure'].forEach(function (k) {
        var i = ici('ess-k-' + cid + '-' + k);
        if (i) i.classList.toggle('num-invalide', k === 'mesure' ? e.mesure : e.attendu);
      });
      if (bo) bo.textContent = e.bornes;
      majBadges(t.essai.id);
    }
    /** Ligne d'un critère repeinte (Type, forme, bascule OK / NOK) depuis la copie affichée ; le focus reste sur son contrôle. */
    function repeindreCritere(cid) {
      var m = V.montre(), t = m && R.localiser(m, cid), tr = ici('ess-crit-' + cid);
      if (!t || t.type !== 'critere' || !tr) return;
      var actif = document.activeElement && tr.contains(document.activeElement) ? document.activeElement.id : '';
      tr.outerHTML = htmlCritere(t.essai, t.el, t.essai.criteres.indexOf(t.el), V.ecr);
      var el = actif && ici(actif);
      if (el) el.focus({ preventScroll: true });
      majBadges(t.essai.id);
    }
    /** Avis de l'essai : le motif paraît sous « Accepté sous réserve » (v19 : render), sans toucher au choix qui a le focus. */
    function majAvis(vid) {
      var m = V.montre(), v = m && R.trouverEssai(m, vid), l = ici('ess-v-' + vid + '-avis-ligne');
      if (!v || !l) return;
      var mo = ici('ess-v-' + vid + '-motif');
      if (v.avis === 'reserve' && !mo) l.insertAdjacentHTML('beforeend', htmlMotif(v, V.ecr));
      else if (v.avis !== 'reserve' && mo) mo.remove();
    }
    V.apresSaisie = function (id, k) {
      if (!surPoint()) return;
      var type = R.typeDe(id);
      if (type === 'critere') { if (k === 'type' || k === 'forme') repeindreCritere(id); else rafraichirCritere(id); return; }
      if (type === 'essai') { if (k === 'avis') majAvis(id); majBadges(id); return; }
      if (type === 'campagne' && k === 'libelleProtocole') {
        var c = V.montre() && R.trouverCampagne(V.montre(), id), l = ici('ess-libelle-protocole');
        if (c && l) l.textContent = (c.libelleProtocole === 'Procédure' ? 'Procédure' : 'Protocole') + ' — une étape par ligne';
        return;
      }
      if (type === 'point') majBadges('');
    };

    /** Un geste qui crée ou supprime (un à la fois : un double appui n'en fait pas deux) ; refus : le message. */
    function geste(x, opts) {
      if (occupe || !V.saisieOk()) return Promise.resolve(null);
      occupe = true;
      return V.ecrire(x, opts).then(function (d) { occupe = false; return d; }, function (err) { occupe = false; ui.toast(err.message, 'nok'); return null; });
    }
    /**
     * ⎘ Dupliquer (v19 duplicatePoint E:1834 + A2) : sans question, on reste sur l'original ; la copie arrive en fin de liste.
     * Photos de l'étude (Q7) : celles que l'appareil voit déjà dans le document (envoyées) sont partagées par leur fichier
     * Drive ; celles pas encore envoyées ne sont pas copiées, et un message le dit (ajout X10 : la v19 les perdait sans un mot).
     */
    function dupliquer() {
      var d = AP2.magasin.document('essais', V.code, V.projet), o = d && R.trouverPoint(d, V.idPoint);
      var ph = (o && o.etude && o.etude.photos) || [], envoyees = ph.filter(function (q) { return q.fichier; }).map(function (q) { return q.id; });
      var reste = ph.length - envoyees.length;
      var op = AP2.magasin.nouvelOp(), nid = 'pt-' + op.replace(/^op-/, '');
      geste({ operation: 'dupliquerPoint', id: V.idPoint, photos: envoyees }, { op: op }).then(function (r) {
        var q = r && R.trouverPoint(r, nid);
        if (!q) return;
        // la v19 ne disait rien ; la copie n'est pas à l'écran : un message la nomme (ajout v2)
        if (V.vivante()) ui.toast('Copie ajoutée en fin de liste : ' + q.ref + ' ' + q.titre, 'ok');
        if (reste) ui.toast(reste + ' photo(s) pas encore envoyée(s) n’ont pas été copiée(s) : reprends-les sur la copie après l’envoi.', 'nok');
      });
    }
    function supprimerPoint() {
      V.question('Supprimer le point', 'Supprimer ce point ?').then(function (oui) {
        if (!oui || !V.saisieOk()) return;
        var id = V.idPoint;
        V.retourTableau(true);   // v19 deletePoint puis render : le tableau de bord
        AP2.magasin.appliquer('essais', V.code, V.projet, { operation: 'supprimerPoint', id: id }).then(null, function (err) { ui.toast(err.message, 'nok'); });
      });
    }

    ecran.addEventListener('click', function (e) {
      if (!surPoint()) return;
      var t = e.target, b;
      if ((b = t.closest('.ess-onglet[data-onglet]'))) { V.changerOnglet(b.getAttribute('data-onglet')); return; }
      if ((b = t.closest('[data-voisin]'))) { e.preventDefault(); V.allerVoisin(b.getAttribute('data-voisin')); return; }
      if (!V.ecr) return;
      if (t.closest('#ess-dupliquer')) { dupliquer(); return; }
      if (t.closest('#ess-supprimer-point')) { supprimerPoint(); return; }
      if (t.closest('[data-ajout-essai]')) {
        // v19 ajouterEssai_ (L1-AT-94) : daté du jour de l'appareil
        geste({ operation: 'creerEssai', point: V.idPoint, date: R.jourLocal() });
        return;
      }
      if ((b = t.closest('[data-suppr-essai]'))) {
        var vid = b.getAttribute('data-suppr-essai');
        V.question('Supprimer l\'essai', 'Supprimer cet essai ?').then(function (oui) { if (oui) geste({ operation: 'supprimerEssai', id: vid }); });
        return;
      }
      if ((b = t.closest('[data-ajout-critere]'))) { geste({ operation: 'creerCritere', essai: b.getAttribute('data-ajout-critere') }); return; }
      if ((b = t.closest('[data-suppr-critere]'))) {
        var cid = b.getAttribute('data-suppr-critere');
        V.question('Supprimer le critère', 'Supprimer ce critère ?').then(function (oui) { if (oui) geste({ operation: 'supprimerCritere', id: cid }); });
        return;
      }
      if ((b = t.closest('[data-bascule]')) && !b.disabled) {
        // v19 toggleBinaryMeasured : OK / NOK ; re-toucher le choix actif le vide
        var k = b.getAttribute('data-cri'), m = V.montre(), c = m && R.trouverCritere(m, k), voulu = b.getAttribute('data-bascule');
        if (!c) return;
        V.saisir(k, 'mesure', c.mesure === voulu ? '' : voulu, true).catch(function () {});
        repeindreCritere(k);
      }
    });
    if (V.idPoint) brancherPhotos();
    /* ---- Photos de l'étude et des essais (v19 renderImageSection, addImageToTarget, collage global) ----
       Mêmes gestes que la fiche d'intervention (AP2.chantierUI) sur le document Essais : l'image, réduite (1400 px, JPEG
       0,82), est rangée sur l'appareil (IndexedDB, domaine « essais », élément = point pour l'étude, essai), puis part par
       la file (essais.envoyerPhoto → Affaires/<code>/Essais/Photos/) ; hors ligne, au retour du réseau. Les champs de choix
       de fichier sont posés hors de l'écran (il est repeint pendant que le sélecteur est ouvert). */
    function brancherPhotos() {
      var M = AP2.magasin, CU = AP2.chantierUI, cache = {};   // images déjà lues : une repeinture ne fait pas clignoter
      var alerte = function (titre, texte) { ui.modale({ titre: titre, corps: '<p>' + esc(texte) + '</p>', actions: [{ libelle: 'OK', prim: true }] }); };
      var opts = { code: V.code, projet: V.projet, ecr: V.ecr, domaine: 'essais',
        // v19 confirm('Supprimer cette image ?') ; puis ce que fait la v2 du fichier Drive (message commun)
        suppression: { titre: 'Supprimer l\'image', corps: '<p>Supprimer cette image ?</p><p>Son fichier part à la corbeille de Drive (récupérable 30 jours), sauf s\'il sert encore à la copie d\'un point (⎘), ou s\'il appartient à un collègue : il reste alors dans Drive, et un message le précise.</p>' },
        // adresse résolue au geste, cherchée dans le document COURANT après la réduction (v19 L1-AT-07)
        rattachee: function (id) {
          var d = M.document('essais', V.code, V.projet), t = d && R.localiser(d, id);
          return !!(t && (t.type === 'point' || t.type === 'essai'));
        },
        nonRattachee: function () { alerte('Photo non rattachée', NON_RATTACHEE); },
        // légende quittée (Q11) : écrite tout de suite, portée par la copie montrée (son retour ne repeint pas)
        legender: function (idEl, idPh, legende) {
          var x = { operation: 'legenderPhoto', id: idEl, photo: idPh, legende: legende };
          V.montrerOp(x);
          return V.ecrire(x);
        },
        // après un ajout de cet appareil (collage, dépôt, sélecteur) : la vignette paraît tout de suite (v19 render()),
        // même si un champ a le focus (sa repeinture complète attend la sortie du champ)
        apres: ajouterVignettes };
      // visionneuse aussi en lecture (ni ajout, ni légende, ni ✕)
      CU.brancherPhotos(V.racine, opts);
      /* Vignettes des photos du document courant absentes des galeries affichées, insérées à leur place, sans rien
         repeindre d'autre : le champ en cours de frappe (Objectif, Légende…) garde son focus, son curseur et sa valeur.
         La repeinture complète (relecture d'un collègue, copie montrée) reste à la sortie du champ (repeindreSiLibre_). */
      function ajouterVignettes() {
        var d = V.vivante() && M.document('essais', V.code, V.projet);
        if (!d) return;
        [].forEach.call(ecran.querySelectorAll('.ess-photos[data-id]'), function (sec) {
          var idEl = sec.getAttribute('data-id'), t = R.localiser(d, idEl);
          var liste = (t && (t.type === 'point' ? (t.el.etude || {}).photos : t.type === 'essai' ? t.el.photos : null)) || [];
          if (!liste.length) return;
          var gal = sec.querySelector('.ess-galerie');
          if (!gal) { gal = ui.el('<div class="ess-galerie"></div>'); sec.appendChild(gal); }
          var vues = {}, prec = null;
          [].forEach.call(gal.children, function (f) { if (f.dataset && f.dataset.photo) vues[f.dataset.photo] = f; });
          liste.forEach(function (q) {
            var f = vues[q.id];
            if (!f) { f = ui.el(htmlVignette(q, idEl, V.ecr)); gal.insertBefore(f, prec ? prec.nextSibling : gal.firstChild); }
            prec = f;
          });
        });
        CU.remplirVignettes(ecran, V.code, V.projet, 'essais', cache);
      }
      V.apresPeinture = function () { CU.remplirVignettes(ecran, V.code, V.projet, 'essais', cache); };
      if (!V.ecr) return;
      // la zone de dépôt est un bouton : Entrée ou Espace choisit des photos, comme le toucher
      ecran.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('ess-depot') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
      });
      /* Ctrl+V (v19 collage global E:2038, A7) : seulement un point ouvert ; UNE image par collage ; onglet 1 → l'étude,
         sinon le DERNIER essai, sans essai → message v19. Du texte collé dans un champ reste au champ. */
      document.addEventListener('paste', function coller(e) {
        if (!V.vivante()) { document.removeEventListener('paste', coller); return; }
        if (!surPoint() || !V.saisieOk()) return;
        var im = CU.imagesCollees(e);
        if (!im.length) return;
        e.preventDefault();
        var d = M.document('essais', V.code, V.projet), p = d && R.trouverPoint(d, V.idPoint), cible;
        if (!p) return;
        if (ecran.querySelector('.ess-point').getAttribute('data-onglet') === 'etude') cible = p.id;
        else {
          var vs = p.essais || [];
          if (!vs.length) { alerte('Coller une image', 'Crée d\'abord un essai de validation avant de coller une image.'); return; }
          cible = vs[vs.length - 1].id;
        }
        CU.ajouterPhotos(V.code, V.projet, cible, im.slice(0, 1), opts.apres, 'essais', opts);
      });
    }

    /* Ajout X5 : Alt+← / Alt+→ hors d'un champ, vers le point voisin de la liste filtrée (Alt+← ne fait pas « page précédente ») */
    function clavier(e) {
      if (!V.vivante()) { document.removeEventListener('keydown', clavier); return; }
      if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !surPoint()) return;
      var a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      var vo = V.voisins(), q = e.key === 'ArrowLeft' ? vo.prec : vo.suiv;
      e.preventDefault();
      if (q) V.allerVoisin(q.id);
    }
    document.addEventListener('keydown', clavier);
  };
})();
