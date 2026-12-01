/* Panneau « Apparence » : 5 réglages indépendants, appliqués en direct sur <html> et enregistrés pour
   l'utilisateur (propriétés utilisateur côté serveur). La liste des valeurs DOIT être la même que
   AXES_APPARENCE_ dans Apparence.gs (un test le vérifie). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var esc = AP2.ui.esc;

  var AXES = AP2.AXES_APPARENCE = {
    c: { nom: 'Couleurs', v: [['atelier', 'Atelier', ['#FAFAF9', '#1F3A5F', '#1B7A40', '#8A4B08', '#9B1C1C']], ['signal', 'Signal', ['#F6F7F9', '#FFFFFF', '#C8091F', '#1F7A50', '#8F5606']], ['cockpit', 'Cockpit', ['#0F141C', '#1F2937', '#38BDF8', '#22C55E', '#F59E0B']], ['controle', 'Salle de contrôle', ['#D5DBE0', '#E8ECEF', '#2B3640', '#1D6B3A', '#B3140B']], ['etudes', 'Bureau d\'études', ['#FFFFFF', '#0E0E0E', '#FFE600', '#1F4FD8', '#B00020']], ['soleil', 'Plein soleil', ['#FFFFFF', '#000000', '#FFE600', '#005A1F', '#A00000']], ['foret', 'Forêt', ['#F3F5F1', '#2F5D46', '#D7E6DB', '#B45309', '#A3261E']]] },
    s: { nom: 'Skin', v: [['moderne', 'Moderne', 'Plat, arrondi léger'], ['classique', 'À l\'ancienne', 'Reliefs, dégradés, biseaux'], ['industriel', 'Industriel', 'Angles vifs, traits épais'], ['epure', 'Épuré', 'Sans cadres, boutons texte'], ['arrondi', 'Arrondi', 'Pilules, ombres douces']] },
    p: { nom: 'Police', v: [['inter', 'Inter', 'Inter'], ['dmsans', 'DM Sans + Manrope', '\'DM Sans\''], ['plex', 'IBM Plex Sans', '\'IBM Plex Sans\''], ['atkinson', 'Atkinson Hyperlegible', '\'Atkinson Hyperlegible\''], ['source', 'Source Sans 3', '\'Source Sans 3\''], ['barlow', 'Barlow', 'Barlow'], ['hanken', 'Hanken Grotesk', '\'Hanken Grotesk\''], ['systeme', 'Police du système', 'system-ui']] },
    d: { nom: 'Densité', v: [['compacte', 'Compacte', 'Plus d\'infos à l\'écran'], ['confort', 'Confort', 'Équilibrée'], ['tactile', 'Tactile', 'Gros boutons, gants']] },
    n: { nom: 'Disposition', v: [['cote', 'Menu sur le côté'], ['haut', 'Menu en haut']] }
  };
  var PRESETS = [
    ['Bureau', { c: 'atelier', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' }],
    ['Signal', { c: 'signal', s: 'moderne', p: 'dmsans', d: 'confort', n: 'cote' }],
    ['Cockpit', { c: 'cockpit', s: 'moderne', p: 'inter', d: 'confort', n: 'cote' }],
    ['Chantier plein soleil', { c: 'soleil', s: 'industriel', p: 'atkinson', d: 'tactile', n: 'haut' }],
    ['Pupitre à l\'ancienne', { c: 'controle', s: 'classique', p: 'systeme', d: 'compacte', n: 'cote' }],
    ['Bureau d\'études', { c: 'etudes', s: 'epure', p: 'hanken', d: 'compacte', n: 'haut' }]
  ];

  var courant = {};

  AP2.appliquerApparence = function (a) {
    Object.keys(AXES).forEach(function (k) {
      var ok = AXES[k].v.some(function (v) { return v[0] === a[k]; });
      if (ok) { courant[k] = a[k]; document.documentElement.dataset[k] = a[k]; }
    });
    if (soleilActif()) document.documentElement.dataset.c = 'soleil';
  };

  /* Réglages de l'APPAREIL (v19 AT-F03, coque AT_Charpente) : ils ne passent pas par le serveur et ne changent pas
     l'apparence du compte. localStorage peut être refusé (bac à sable) : le réglage vaut alors pour la session. */
  var memoire = {};
  function lire(cle) { try { var v = localStorage.getItem(cle); return v === null ? memoire[cle] || null : v; } catch (e) { return memoire[cle] || null; } }
  function ecrire(cle, v) { memoire[cle] = v; try { localStorage.setItem(cle, v); } catch (e) { /* refusé : gardé pour la session */ } }

  /* ☀ Mode plein soleil : une touche, posé par-dessus la palette du compte, retenu par appareil ; la touche suivante
     rend la palette du compte. */
  var CLE_SOLEIL = 'ap2:soleil';
  function soleilActif() { return lire(CLE_SOLEIL) === '1'; }
  AP2.soleil = {
    actif: soleilActif,
    /** Pose ou retire le plein soleil ; rend l'état. */
    basculer: function (on) {
      on = on === undefined ? !soleilActif() : !!on;
      ecrire(CLE_SOLEIL, on ? '1' : '0');
      document.documentElement.dataset.c = on ? 'soleil' : (courant.c || 'atelier');
      var b = document.getElementById('btn-soleil');
      if (b) {
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.title = on ? 'Plein soleil actif — toucher pour revenir au thème normal' : 'Mode plein soleil';
      }
      return on;
    }
  };

  /* Aa Taille d'affichage : Auto, 90, 100, 115, 130, 150 %, retenue par appareil. Auto : 100 % jusqu'à 1 500 px de
     large, puis proportionnel à la largeur, plafonné à 150 % — à la souris seulement (une tablette reste à 100 %). */
  var CLE_TAILLE = 'ap2:taille', TAILLES = ['auto', '0.9', '1', '1.15', '1.3', '1.5'];
  function lireTaille() { var v = lire(CLE_TAILLE); return TAILLES.indexOf(v) >= 0 ? v : 'auto'; }
  function echelleAuto() {
    var souris = window.matchMedia && window.matchMedia('(pointer:fine)').matches;
    var w = window.innerWidth;
    if (!souris || w < 1500) return 1;
    return Math.min(1.5, Math.floor(w / 1500 * 20) / 20);
  }
  AP2.taille = {
    /** Applique la taille retenue ; rend { v, s } (réglage, échelle). */
    appliquer: function () {
      var v = lireTaille(), s = v === 'auto' ? echelleAuto() : parseFloat(v), r = document.documentElement;
      if (Math.abs(s - 1) > 0.001) { r.classList.add('ech'); r.style.setProperty('--ech', String(s)); }
      else { r.classList.remove('ech'); r.style.removeProperty('--ech'); }
      // la barre suit quand on agrandit, pas en dessous de 100 % (elle doit rester lisible et touchable)
      r.classList.toggle('ech-barre', s > 1.001);
      var b = document.getElementById('btn-taille');
      if (b) b.title = 'Taille d\'affichage : ' + (v === 'auto' ? 'auto (' + Math.round(s * 100) + ' %)' : Math.round(s * 100) + ' %') + ' — toucher pour changer';
      return { v: v, s: s };
    },
    /** Passe à la taille suivante ; rend le texte du message (« Taille d'affichage : 115 % »). */
    suivante: function () {
      ecrire(CLE_TAILLE, TAILLES[(TAILLES.indexOf(lireTaille()) + 1) % TAILLES.length]);
      var r = AP2.taille.appliquer();
      return 'Taille d\'affichage : ' + (r.v === 'auto' ? 'auto — ' : '') + Math.round(r.s * 100) + ' %';
    }
  };

  var minuterie = null;
  function enregistrer() {
    clearTimeout(minuterie);
    minuterie = setTimeout(function () {
      AP2.rpc('apparence', 'enregistrer', courant).catch(function (e) { AP2.ui.toast('Apparence non enregistrée : ' + e.message, 'nok'); });
    }, 600);
  }

  AP2.ouvrirApparence = function () {
    var deja = document.querySelector('.tiroir');
    if (deja) { deja.remove(); return; }
    var t = AP2.ui.el('<aside class="tiroir" aria-label="Apparence"></aside>');
    function peindre() {
      t.innerHTML = '<h2>Apparence <button class="btn discret" type="button" data-fermer>Fermer</button></h2>' +
        '<fieldset><legend>Préréglages</legend><div class="rang">' + PRESETS.map(function (p, i) { return '<button class="btn" type="button" data-preset="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '</div></fieldset>' +
        Object.keys(AXES).map(function (k) {
          return '<fieldset><legend>' + esc(AXES[k].nom) + '</legend><div class="opts">' + AXES[k].v.map(function (v) {
            var extra = k === 'c' ? '<span class="nuancier">' + v[2].map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span>'
              : k === 'p' ? '<span style="font-family:' + v[2] + ',sans-serif;font-size:15px">Aa 0123 FT-201</span>'
              : v[2] ? '<span class="attenue">' + esc(v[2]) + '</span>' : '';
            return '<button class="opt" type="button" data-k="' + k + '" data-v="' + v[0] + '" aria-pressed="' + (courant[k] === v[0]) + '"><span>' + esc(v[1]) + '</span>' + extra + '</button>';
          }).join('') + '</div></fieldset>';
        }).join('') + '<p class="attenue">Enregistré pour votre compte, sur tous vos appareils. Le plein soleil ☀ et la taille Aa de la barre du haut valent pour cet appareil seulement.</p><p class="attenue">' + esc((window.AP2_AMORCE || {}).nomCible || 'AutoPilot') + ' · interface v' + esc(AP2.version || '?') + '</p>';
    }
    t.addEventListener('click', function (e) {
      if (e.target.closest('[data-fermer]')) { t.remove(); return; }
      var o = e.target.closest('.opt'), p = e.target.closest('[data-preset]');
      if (o) {
        var x = {}; x[o.dataset.k] = o.dataset.v;
        if (o.dataset.k === 'c' && soleilActif()) AP2.soleil.basculer(false);   // une palette choisie l'emporte sur ☀
        AP2.appliquerApparence(x);
      }
      else if (p) { if (soleilActif()) AP2.soleil.basculer(false); AP2.appliquerApparence(PRESETS[+p.dataset.preset][1]); }
      else return;
      peindre(); enregistrer();
    });
    peindre();
    document.body.appendChild(t);
    t.querySelector('[data-fermer]').focus();
  };
})();
