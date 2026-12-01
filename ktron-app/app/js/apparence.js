/* Apparence : 5 réglages indépendants posés sur <html> (data-c couleurs, data-s skin, data-p police,
   data-d densité, data-n disposition), un panneau de choix accessible, l'enregistrement par utilisateur
   (localStorage avec repli en mémoire, + serveur facultatif) et deux réglages de l'appareil (plein soleil, taille Aa).

   Usage minimal (avec le script anti-flash de anti-flash.html en tête de <head>, et menu.js pour le menu du téléphone) :
     <script src="apparence.js"></script>
     <script>Apparence.demarrer({ cle: 'monapp:apparence' });</script>
     <button class="btn" data-apparence="panneau">Apparence</button>

   Mode sombre du système : si <html> porte data-sombre="cockpit" (palette sombre de l'app), qu'aucun choix n'est
   mémorisé et qu'aucun choix du compte n'est passé (initial), prefers-color-scheme: dark présélectionne cette palette.
   C'est un défaut seulement : rien n'est enregistré tant que l'utilisateur n'a rien choisi, et on n'écoute pas les
   changements du système.

   La liste AXES doit rester identique aux blocs CSS (couleurs.css, skins.css, polices.css) et à la liste blanche du
   serveur s'il y en a une : scripts/verifier-axes.mjs le contrôle. Ce fichier ne touche au DOM que dans ses fonctions :
   il peut être chargé sans navigateur (tests). */
(function (racine) {
  'use strict';

  // [id, libellé, extra] : extra = intention (c), description (s, d), rien (p, n).
  var AXES = {
    c: { nom: 'Couleurs', v: [
      ['atelier', 'Atelier', 'Bureau, clair neutre'],
      ['signal', 'Signal', 'Clair, un accent rouge'],
      ['cockpit', 'Cockpit', 'Sombre : nuit, salle de contrôle'],
      ['controle', 'Salle de contrôle', 'Pupitre gris-bleu'],
      ['etudes', "Bureau d'études", 'Papier, encre, surligneur'],
      ['soleil', 'Plein soleil', 'Contraste maximal, extérieur'],
      ['foret', 'Forêt', 'Vert sauge, calme']] },
    s: { nom: 'Skin', v: [
      ['moderne', 'Moderne', 'Plat, arrondi léger'],
      ['classique', "À l'ancienne", 'Reliefs, dégradés, biseaux'],
      ['industriel', 'Industriel', 'Angles vifs, traits épais, majuscules'],
      ['epure', 'Épuré', 'Sans cadres, boutons texte'],
      ['arrondi', 'Arrondi', 'Pilules, ombres douces']] },
    p: { nom: 'Police', v: [
      ['inter', 'Inter'],
      ['dmsans', 'DM Sans + Manrope'],
      ['plex', 'IBM Plex Sans'],
      ['atkinson', 'Atkinson Hyperlegible'],
      ['source', 'Source Sans 3'],
      ['barlow', 'Barlow'],
      ['hanken', 'Hanken Grotesk'],
      ['systeme', 'Police du système']] },
    d: { nom: 'Densité', v: [
      ['compacte', 'Compacte', "Plus d'infos à l'écran"],
      ['confort', 'Confort', 'Équilibrée'],
      ['tactile', 'Tactile', 'Gros boutons, gants']] },
    n: { nom: 'Disposition', v: [
      ['cote', 'Menu sur le côté'],
      ['haut', 'Menu en haut']] }
  };

  // Préréglages nommés d'après des situations de travail, jamais d'après un style abstrait.
  var PRESETS = [
    ['Bureau', { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' }],
    ['Poste de nuit', { c: 'cockpit', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' }],
    ['Au pied du doseur', { c: 'atelier', s: 'moderne', p: 'atkinson', d: 'tactile', n: 'haut' }],
    ['Terrain plein soleil', { c: 'soleil', s: 'industriel', p: 'atkinson', d: 'tactile', n: 'haut' }],
    ["Pupitre à l'ancienne", { c: 'controle', s: 'classique', p: 'systeme', d: 'compacte', n: 'cote' }],
    ["Bureau d'études", { c: 'etudes', s: 'epure', p: 'plex', d: 'compacte', n: 'haut' }]
  ];

  var CLES = Object.keys(AXES);
  var TAILLES = ['auto', '0.9', '1', '1.15', '1.3', '1.5'];
  var opt = { cle: 'apparence', defaut: null, initial: null, serveur: null, echantillon: 'Aa Il1 0O 24,5', pied: '', barre: '.haut' };
  var courant = {}, defaut = {}, minuterie = null, panneau = null, ouvreur = null, placement = null;

  /* ---------- Stockage : localStorage peut être refusé (iframe sandbox, navigation privée, quota).
     On écrit toujours en mémoire d'abord : le réglage vaut alors au moins pour la session. ---------- */
  var memoire = {};
  function lire(cle) {
    try { var v = racine.localStorage.getItem(cle); return v === null ? (cle in memoire ? memoire[cle] : null) : v; }
    catch (e) { return cle in memoire ? memoire[cle] : null; }
  }
  function ecrire(cle, v) {
    memoire[cle] = v;
    try { racine.localStorage.setItem(cle, v); } catch (e) { /* refusé : gardé pour la session */ }
  }

  function valide(k, v) { return !!AXES[k] && AXES[k].v.some(function (x) { return x[0] === v; }); }
  function libelle(k, v) { var x = AXES[k].v.filter(function (e) { return e[0] === v; })[0]; return x ? x[1] : v; }
  function copie(o) { var r = {}; CLES.forEach(function (k) { if (o && o[k] !== undefined) r[k] = o[k]; }); return r; }
  function nettoyer(o, base) { var r = {}; CLES.forEach(function (k) { r[k] = o && valide(k, o[k]) ? o[k] : base[k]; }); return r; }
  function html() { return racine.document && racine.document.documentElement; }

  /* ---------- Application sur <html> ---------- */
  function poser() {
    var h = html(); if (!h) return;
    CLES.forEach(function (k) { if (courant[k]) h.dataset[k] = courant[k]; });
    if (soleilActif()) h.dataset.c = 'soleil';
  }
  function annoncerChangement(source) {
    if (!racine.document || typeof racine.CustomEvent !== 'function') return;
    racine.document.dispatchEvent(new racine.CustomEvent('apparence:change', { detail: { valeurs: copie(courant), soleil: soleilActif(), source: source } }));
  }

  /** Applique un choix, éventuellement partiel ; les valeurs inconnues sont ignorées. */
  function appliquer(partiel, options) {
    options = options || {};
    CLES.forEach(function (k) { if (partiel && valide(k, partiel[k])) courant[k] = partiel[k]; });
    if (options.retirerSoleil && soleilActif()) ecrire(opt.cle + ':soleil', '0');
    poser();
    majBoutons();
    if (panneau) peindre();
    if (options.enregistrer !== false) enregistrer();
    annoncerChangement(options.source || 'code');
    return copie(courant);
  }

  /** Enregistre localement tout de suite, et sur le serveur après 600 ms sans nouveau clic. */
  function enregistrer() {
    ecrire(opt.cle, JSON.stringify(courant));
    if (!opt.serveur || typeof opt.serveur.enregistrer !== 'function') return;
    clearTimeout(minuterie);
    minuterie = setTimeout(function () {
      Promise.resolve().then(function () { return opt.serveur.enregistrer(copie(courant)); })
        .catch(function (e) { toast('Apparence non enregistrée sur le serveur : ' + ((e && e.message) || e) + '. Elle reste active sur cet appareil.', 'nok'); });
    }, 600);
  }

  /* ---------- Plein soleil : réglage de l'APPAREIL, posé par-dessus la palette du compte sans l'écraser ---------- */
  function soleilActif() { return lire(opt.cle + ':soleil') === '1'; }
  function basculerSoleil(on) {
    on = on === undefined ? !soleilActif() : !!on;
    ecrire(opt.cle + ':soleil', on ? '1' : '0');
    var h = html(); if (h) h.dataset.c = on ? 'soleil' : (courant.c || defaut.c);
    majBoutons();
    if (panneau) peindre();
    annoncerChangement('soleil');
    return on;
  }

  /* ---------- Taille Aa : réglage de l'APPAREIL ; zoom de .page seulement ---------- */
  function lireTaille() { var v = lire(opt.cle + ':taille'); return TAILLES.indexOf(v) >= 0 ? v : 'auto'; }
  function echelleAuto() {
    var souris = racine.matchMedia && racine.matchMedia('(pointer:fine)').matches, w = racine.innerWidth || 0;
    return !souris || w < 1500 ? 1 : Math.min(1.5, Math.floor(w / 1500 * 20) / 20);
  }
  function appliquerTaille() {
    var h = html(); if (!h) return 1;
    var v = lireTaille(), e = v === 'auto' ? echelleAuto() : parseFloat(v);
    h.classList.toggle('ech', e !== 1);
    h.style.setProperty('--ech', String(e));
    return e;
  }
  function tailleSuivante() {
    var v = TAILLES[(TAILLES.indexOf(lireTaille()) + 1) % TAILLES.length];
    ecrire(opt.cle + ':taille', v);
    var e = appliquerTaille();
    toast("Taille d'affichage : " + (v === 'auto' ? 'auto, ' : '') + Math.round(e * 100) + ' %');
    return v;
  }

  /* ---------- Petits utilitaires DOM ---------- */
  function el(tag, attrs, enfants) {
    var n = racine.document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (a) {
      if (a === 'texte') n.textContent = attrs[a]; else if (attrs[a] !== null && attrs[a] !== undefined) n.setAttribute(a, attrs[a]);
    });
    (enfants || []).forEach(function (e) { if (e) n.appendChild(typeof e === 'string' ? racine.document.createTextNode(e) : e); });
    return n;
  }
  function toast(message, type) {
    if (!racine.document || !racine.document.body) return;
    var pile = racine.document.querySelector('.toasts');
    if (!pile) { pile = el('div', { 'class': 'toasts', role: 'status', 'aria-live': 'polite' }); racine.document.body.appendChild(pile); }
    var t = el('div', { 'class': 'toast' + (type ? ' ' + type : ''), texte: message });
    pile.appendChild(t);
    while (pile.children.length > 3) pile.removeChild(pile.firstChild);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, type === 'nok' ? 7000 : 3500);
  }
  function majBoutons() {
    if (!racine.document) return;
    var on = soleilActif();
    Array.prototype.forEach.call(racine.document.querySelectorAll('[data-apparence="soleil"]'), function (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.title = on ? 'Plein soleil actif : toucher pour revenir à la palette choisie' : 'Plein soleil';
    });
    Array.prototype.forEach.call(racine.document.querySelectorAll('[data-apparence="panneau"]'), function (b) {
      b.setAttribute('aria-expanded', panneau ? 'true' : 'false');
    });
  }

  /* ---------- Panneau « Apparence » ---------- */
  function texteChoix() {
    return CLES.map(function (k) { return AXES[k].nom + ' : ' + libelle(k, courant[k]); }).join(' · ') + (soleilActif() ? ' · Plein soleil (appareil)' : '');
  }
  function apercu(k, v) {
    if (k === 'c') return el('span', { 'class': 'nuancier', 'data-apercu-c': v[0], 'aria-hidden': 'true' },
      ['n-fond', 'n-carte', 'n-prim', 'n-ok', 'n-nok'].map(function (c) { return el('i', { 'class': c }); }));
    if (k === 'p') return el('span', { 'class': 'apercu-police', 'data-apercu-p': v[0], 'aria-hidden': 'true', texte: opt.echantillon });
    return v[2] ? el('small', { texte: v[2] }) : null;
  }
  function peindre() {
    var h = html();
    Array.prototype.forEach.call(panneau.querySelectorAll('.opt'), function (b) {
      var k = b.getAttribute('data-k'), actif = k === 'c' ? h.dataset.c : courant[k];
      b.setAttribute('aria-pressed', b.getAttribute('data-v') === actif ? 'true' : 'false');
    });
  }
  function construirePanneau() {
    var presets = el('fieldset', {}, [el('legend', { texte: 'Préréglages' }), el('div', { 'class': 'rang' },
      PRESETS.map(function (p, i) { return el('button', { type: 'button', 'class': 'btn petit', 'data-preset': String(i), texte: p[0] }); }))]);
    var axes = CLES.map(function (k) {
      return el('fieldset', {}, [el('legend', { texte: AXES[k].nom }), el('div', { 'class': 'opts' },
        AXES[k].v.map(function (v) {
          return el('button', { type: 'button', 'class': 'opt', 'data-k': k, 'data-v': v[0], 'aria-pressed': 'false' }, [el('span', { texte: v[1] }), apercu(k, v)]);
        }))]);
    });
    var actions = el('div', { 'class': 'rang' }, [
      el('button', { type: 'button', 'class': 'btn petit', 'data-action': 'copier', texte: 'Copier mon choix' }),
      el('button', { type: 'button', 'class': 'btn petit discret', 'data-action': 'reinitialiser', texte: 'Réinitialiser' })]);
    var pied = el('p', { 'class': 'pied', texte: (opt.serveur ? 'Enregistré pour votre compte, sur tous vos appareils.' : 'Enregistré sur cet appareil.') +
      ' Le plein soleil et la taille Aa valent pour cet appareil seulement.' + (opt.pied ? ' ' + opt.pied : '') });
    var p = el('aside', { 'class': 'tiroir', 'aria-label': 'Apparence', tabindex: '-1' },
      [el('header', {}, [el('h2', { texte: 'Apparence' }), el('button', { type: 'button', 'class': 'btn discret', 'data-action': 'fermer', texte: 'Fermer' })]),
        presets].concat(axes, [actions, pied]));
    p.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-preset')) appliquer(PRESETS[+b.getAttribute('data-preset')][1], { retirerSoleil: true, source: 'panneau' });
      else if (b.hasAttribute('data-k')) appliquer(o(b.getAttribute('data-k'), b.getAttribute('data-v')), { retirerSoleil: b.getAttribute('data-k') === 'c', source: 'panneau' });
      else if (b.getAttribute('data-action') === 'fermer') fermerPanneau();
      else if (b.getAttribute('data-action') === 'reinitialiser') reinitialiser();
      else if (b.getAttribute('data-action') === 'copier') copierChoix();
    });
    p.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') fermerPanneau(); });
    return p;
  }
  function o(k, v) { var r = {}; r[k] = v; return r; }
  /* Le tiroir commence sous la barre haute (opt.barre) : Aa, ☀, Apparence et l'avatar restent visibles et cliquables,
     ce qui fait du panneau un vrai tiroir non modal. Recalculé au défilement (la barre peut bouger en disposition haut). */
  function placerPanneau() {
    if (!panneau) return;
    var b = opt.barre && racine.document.querySelector(opt.barre);
    var bas = b ? Math.max(0, Math.round(b.getBoundingClientRect().bottom)) : 0;
    panneau.style.top = bas + 'px';
  }
  function placerBientot() {
    if (placement) return;
    var suite = function () { placement = null; placerPanneau(); };
    placement = racine.requestAnimationFrame ? racine.requestAnimationFrame(suite) : setTimeout(suite, 16);
  }
  function ouvrirPanneau() {
    if (panneau) return;
    ouvreur = racine.document.activeElement;
    panneau = construirePanneau();
    racine.document.body.appendChild(panneau);
    placerPanneau();
    racine.addEventListener('scroll', placerBientot, { passive: true });
    racine.addEventListener('resize', placerBientot);
    peindre(); majBoutons();
    panneau.querySelector('[data-action="fermer"]').focus();
  }
  function fermerPanneau() {
    if (!panneau) return;
    racine.removeEventListener('scroll', placerBientot);
    racine.removeEventListener('resize', placerBientot);
    panneau.parentNode.removeChild(panneau); panneau = null; majBoutons();
    if (ouvreur && ouvreur.focus) ouvreur.focus();
  }
  function basculerPanneau() { if (panneau) fermerPanneau(); else ouvrirPanneau(); }
  function reinitialiser() { appliquer(defaut, { retirerSoleil: true, source: 'reinitialiser' }); toast('Apparence par défaut rétablie', 'info'); }
  function copierChoix() {
    var t = texteChoix();
    var ok = function () { toast('Choix copié : ' + t, 'info'); };
    if (racine.navigator && racine.navigator.clipboard) racine.navigator.clipboard.writeText(t).then(ok, function () { toast(t, 'info'); });
    else toast(t, 'info');
  }

  /* ---------- Démarrage ---------- */
  /**
   * options : cle (préfixe localStorage), defaut (choix par défaut de l'application ; sinon les attributs déjà
   * posés sur <html>), initial (choix du compte rendu par le serveur dans la page : il l'emporte sur le cache local),
   * serveur.enregistrer(valeurs) → Promise (facultatif), echantillon (texte d'aperçu des polices), pied (texte libre),
   * barre (sélecteur de la barre haute sous laquelle s'ouvre le panneau, défaut '.haut').
   * Passer initial: null quand le compte n'a encore rien enregistré (sinon la préférence sombre du système est ignorée).
   */
  function demarrer(options) {
    Object.keys(options || {}).forEach(function (k) { opt[k] = options[k]; });
    // Défaut de l'application : options.defaut, sinon les attributs écrits dans le HTML statique. Si le script
    // anti-flash a déjà remplacé ces attributs par le choix mémorisé, il a gardé les originaux dans APPARENCE_HTML.
    var h = html(), attributs = racine.APPARENCE_HTML || {};
    if (!racine.APPARENCE_HTML) CLES.forEach(function (k) { if (h && h.dataset[k]) attributs[k] = h.dataset[k]; });
    var premiers = {}; CLES.forEach(function (k) { premiers[k] = AXES[k].v[0][0]; });
    defaut = nettoyer(opt.defaut || attributs, nettoyer(attributs, premiers));
    var local = null, brut = lire(opt.cle);
    try { local = JSON.parse(brut || 'null'); } catch (e) { local = null; }
    courant = nettoyer(opt.initial || local, defaut);
    // Aucun choix (ni compte, ni appareil) : la préférence sombre du système peut présélectionner la palette sombre.
    var sombre = h && h.getAttribute('data-sombre');
    var preselection = !opt.initial && brut === null && valide('c', sombre) &&
      !!racine.matchMedia && racine.matchMedia('(prefers-color-scheme: dark)').matches;
    if (preselection) courant.c = sombre;
    poser();
    // Le cache local suit le compte (sert au script anti-flash) ; une présélection n'est pas un choix : rien n'est écrit.
    if (!preselection) ecrire(opt.cle, JSON.stringify(courant));
    appliquerTaille();
    if (racine.addEventListener) racine.addEventListener('resize', appliquerTaille);
    if (racine.document) {
      racine.document.addEventListener('click', function (ev) {
        var b = ev.target.closest && ev.target.closest('[data-apparence]'); if (!b) return;
        var a = b.getAttribute('data-apparence');
        if (a === 'panneau') basculerPanneau(); else if (a === 'soleil') basculerSoleil(); else if (a === 'taille') tailleSuivante();
      });
    }
    majBoutons();
    annoncerChangement('demarrage');
    return copie(courant);
  }

  racine.Apparence = {
    AXES: AXES, PRESETS: PRESETS, TAILLES: TAILLES,
    demarrer: demarrer, appliquer: appliquer, nettoyer: nettoyer, valide: valide, libelle: libelle,
    courant: function () { return copie(courant); }, defaut: function () { return copie(defaut); },
    reinitialiser: reinitialiser, texteChoix: texteChoix, toast: toast,
    ouvrirPanneau: ouvrirPanneau, fermerPanneau: fermerPanneau, basculerPanneau: basculerPanneau,
    soleil: { actif: soleilActif, basculer: basculerSoleil },
    taille: { suivante: tailleSuivante, appliquer: appliquerTaille, lire: lireTaille },
    stockage: { lire: lire, ecrire: ecrire }
  };
})(typeof window !== 'undefined' ? window : globalThis);
