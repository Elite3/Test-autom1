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
        }).join('') + '<p class="attenue">Enregistré pour votre compte, sur tous vos appareils.</p><p class="attenue">' + esc((window.AP2_AMORCE || {}).nomCible || 'AutoPilot') + ' · interface v' + esc(AP2.version || '?') + '</p>';
    }
    t.addEventListener('click', function (e) {
      if (e.target.closest('[data-fermer]')) { t.remove(); return; }
      var o = e.target.closest('.opt'), p = e.target.closest('[data-preset]');
      if (o) { var x = {}; x[o.dataset.k] = o.dataset.v; AP2.appliquerApparence(x); }
      else if (p) AP2.appliquerApparence(PRESETS[+p.dataset.preset][1]);
      else return;
      peindre(); enregistrer();
    });
    peindre();
    document.body.appendChild(t);
    t.querySelector('[data-fermer]').focus();
  };
})();
