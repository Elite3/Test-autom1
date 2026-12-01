/* Kit d'interface : petites fonctions que TOUS les domaines utilisent. Aucun domaine ne fabrique sa propre
   modale, son propre toast ou son propre tableau. Tout texte venant des données passe par esc(). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var ui = AP2.ui = {};

  ui.esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var esc = ui.esc;

  ui.el = function (html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  /** Pastille d'état métier : type ∈ ok | nok | res | cours | bloq. */
  ui.etat = function (type, libelle) { return '<span class="etat e-' + esc(type) + '">' + esc(libelle) + '</span>'; };

  ui.date = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  ui.jour = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

  /** 'AAAA-MM-JJ' → « mer. 02/12 » */
  ui.jourCourt = function (j) {
    if (!j) return '';
    var d = new Date(j + 'T12:00:00');
    return isNaN(d) ? j : d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  };
  ui.heure = function (iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };

  ui.chargement = function (zone, texte) { zone.innerHTML = '<div class="chargement" role="status">' + esc(texte || 'Chargement…') + '</div>'; };

  ui.vide = function (texte, actionHtml) { return '<div class="vide"><p>' + esc(texte) + '</p>' + (actionHtml || '') + '</div>'; };

  /** Affiche une erreur dans la zone, avec un bouton Réessayer. */
  ui.panne = function (zone, err, reessayer) {
    zone.innerHTML = '<div class="panne" role="alert"><p>' + esc(err && err.message ? err.message : err) + '</p>' + (reessayer ? '<button class="btn" type="button">Réessayer</button>' : '') + '</div>';
    if (reessayer) zone.querySelector('button').addEventListener('click', reessayer);
  };

  ui.toast = function (texte, type) {
    var pile = document.querySelector('.toasts') || document.body.appendChild(ui.el('<div class="toasts" aria-live="polite"></div>'));
    var t = ui.el('<div class="toast ' + (type || 'ok') + '" role="status">' + esc(texte) + '</div>');
    pile.appendChild(t);
    while (pile.children.length > 3) pile.firstElementChild.remove();
    setTimeout(function () { t.remove(); }, type === 'nok' ? 7000 : 3500);
  };

  /**
   * Toast avec une action (v19 pcToast_ des Essais : « Essai ajouté · P002 ✓ » et « Annuler ») : un seul à la fois (le
   * suivant remplace le précédent, son action n'est plus possible), role=status, au-dessus de la barre du bas (les toasts
   * ordinaires montent au-dessus de lui tant qu'il est là), fermé au bout de opts.ms (7 s par défaut, v19). Le bouton (44 px
   * au moins) ferme le toast puis appelle fn, une seule fois. opts.surFermeture est appelé à chaque fermeture (délai, action,
   * remplacement par le suivant, fermer()) : v19 « toast fermé → pcAnnuler = null ». Rend { fermer }.
   */
  ui.toastAction = function (texte, libelle, fn, opts) {
    opts = opts || {};
    var ancien = document.querySelector('.toast-action');
    if (ancien && ancien._fermer) ancien._fermer();
    var t = ui.el('<div class="toast-action" role="status"><span class="ta-texte">' + esc(texte) + '</span><button type="button" class="btn ta-action">' + esc(libelle) + '</button></div>');
    var minuterie = 0, fait = false;
    function fermer() {
      clearTimeout(minuterie);
      if (!t.parentNode) return;
      var bas = document.activeElement && t.contains(document.activeElement);
      t.remove();
      if (!document.querySelector('.toast-action')) document.documentElement.classList.remove('avec-toast-action');
      if (bas) { var z = document.getElementById('zone'); if (z && z.focus) z.focus({ preventScroll: true }); }
      if (opts.surFermeture) opts.surFermeture();
    }
    t._fermer = fermer;
    t.querySelector('.ta-action').addEventListener('click', function (e) {
      e.stopPropagation();
      if (fait) return;
      fait = true; fermer();
      if (fn) fn();
    });
    document.body.appendChild(t);
    document.documentElement.classList.add('avec-toast-action');
    minuterie = setTimeout(fermer, opts.ms || 7000);
    return { fermer: fermer };
  };

  /**
   * Modale. opts = { titre, corps (HTML), actions: [{ libelle, prim, danger, fn }], garder, classe (ajoutée à .modale),
   * surFermeture (le voile et Échap ferment sans protéger la saisie, puis l'appellent) }.
   * fn(modale) peut renvoyer une Promise : la modale reste ouverte et affiche l'erreur si elle échoue,
   * et se ferme si elle réussit (sauf si fn renvoie false).
   * Saisie protégée (v19 AT-F19, « Modification non enregistrée ») : si un champ a été modifié, le clic sur le voile,
   * Échap ou un changement de page demandent d'abord Enregistrer (l'action principale) / Abandonner / Rester.
   */
  ui.modale = function (opts) {
    var avant = document.activeElement;
    var v = ui.el('<div class="voile"><div class="modale' + (opts.classe ? ' ' + esc(opts.classe) : '') + '" role="dialog" aria-modal="true" aria-labelledby="modale-titre">' +
      '<header id="modale-titre">' + esc(opts.titre) + '</header><div class="corps">' + (opts.corps || '') + '<div class="message-erreur" hidden></div></div>' +
      '<footer></footer></div></div>');
    var pied = v.querySelector('footer'), msg = v.querySelector('.message-erreur');
    var touchee = false, principale = null, question = null;
    var m = {
      racine: v,
      /** Compte rendu d'un geste déjà fait (opts.garder) : reste à l'écran quand la page change sous lui. */
      garder: !!opts.garder,
      fermer: function () {
        if (!v.parentNode) return;
        v.remove(); document.removeEventListener('keydown', clavier);
        // l'élément d'origine a pu être repeint entre-temps : on revient alors sur la page
        var cible = avant && document.body.contains(avant) ? avant : document.getElementById('zone');
        if (cible && cible.focus) cible.focus({ preventScroll: true });
      },
      erreur: function (t) { msg.textContent = t; msg.hidden = !t; },
      /** Un champ a été changé par l'utilisateur (et diffère de sa valeur d'ouverture). */
      modifiee: function () {
        return touchee && [].some.call(v.querySelectorAll('input,textarea,select'), function (c) {
          if (c.type === 'checkbox' || c.type === 'radio') return c.checked !== c.defaultChecked;
          if (c.tagName === 'SELECT') return [].some.call(c.options, function (o) { return o.selected !== o.defaultSelected; });
          if (/^(file|hidden|button|submit)$/.test(c.type)) return false;
          return c.value !== c.defaultValue;
        });
      },
      /**
       * Fermer en protégeant la saisie : sans modification, ferme tout de suite. Sinon, fenêtre « Modification non
       * enregistrée » (avant = « de fermer cette fenêtre », « d'ouvrir une autre page »…). Rend une promesse :
       * vrai = fermée (enregistrée ou abandonnée), faux = on reste.
       */
      quitter: function (avantDe) {
        if (!v.parentNode) return Promise.resolve(true);
        if (!m.modifiee()) { m.fermer(); return Promise.resolve(true); }
        if (question) return question;
        question = new Promise(function (fin) {
          var acts = [];
          if (principale) acts.push({ libelle: 'Enregistrer', prim: true, fn: function () { executer(principale).then(function (ferme) { fin(ferme); }); } });
          acts.push({ libelle: 'Abandonner', fn: function () { m.fermer(); fin(true); } });
          acts.push({ libelle: 'Rester', fn: function () { fin(false); } });
          ui.modale({ titre: 'Modification non enregistrée', corps: '<p>« ' + esc(opts.titre) + ' » a des changements non enregistrés. Avant ' + esc(avantDe || 'de fermer cette fenêtre') + ' :</p>', actions: acts, surFermeture: function () { fin(false); } });
        });
        question.then(function () { question = null; });
        return question;
      }
    };
    v._modale = m;
    /** Lance une action ; rend une promesse : vrai si la modale s'est fermée. */
    function executer(a) {
      if (!a.fn) { m.fermer(); return Promise.resolve(true); }
      m.erreur('');
      var r;
      try { r = a.fn(m); } catch (e) { m.erreur(e.message); return Promise.resolve(false); }
      if (r && typeof r.then === 'function') {
        pied.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
        return r.then(function (ok) { if (ok !== false) { m.fermer(); return true; } return false; }, function (e) { m.erreur(e.message); return false; })
          .then(function (ferme) { pied.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return ferme; });
      }
      if (r !== false) { m.fermer(); return Promise.resolve(true); }
      return Promise.resolve(false);
    }
    (opts.actions || [{ libelle: 'Fermer' }]).forEach(function (a) {
      var b = ui.el('<button type="button" class="btn' + (a.prim ? ' prim' : '') + (a.danger ? ' danger' : '') + '">' + esc(a.libelle) + '</button>');
      if (a.prim && a.fn && !principale) principale = a;
      b.addEventListener('click', function () { executer(a); });
      pied.appendChild(b);
    });
    // fenêtre de question (Enregistrer / Abandonner / Rester) : Échap ou le voile valent « Rester »
    var fermerSimple = opts.surFermeture ? function () { m.fermer(); opts.surFermeture(); } : null;
    function clavier(e) {
      if (ui.modaleOuverte() !== m) return;   // seule la modale du dessus répond au clavier
      if (e.key === 'Escape') { if (fermerSimple) fermerSimple(); else m.quitter(); }
      if (e.key === 'Tab') {
        // liens compris (lignes de l'aperçu « Ma journée », F9) ; un élément masqué (hidden, display:none) n'est pas un bord
        var f = [].filter.call(v.querySelectorAll('button:not([disabled]),a[href],input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'), function (x) {
          return !x.getClientRects || x.getClientRects().length > 0;
        });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener('keydown', clavier);
    v.addEventListener('input', function () { touchee = true; });
    v.addEventListener('change', function () { touchee = true; });
    v.addEventListener('mousedown', function (e) { if (e.target === v) { if (fermerSimple) fermerSimple(); else m.quitter(); } });
    document.body.appendChild(v);
    var premier = v.querySelector('input,select,textarea') || pied.querySelector('.prim') || pied.querySelector('button');
    if (premier) premier.focus();
    return m;
  };
  /** La modale du dessus (ou null). */
  ui.modaleOuverte = function () {
    var t = document.querySelectorAll('.voile');
    return t.length ? t[t.length - 1]._modale || null : null;
  };

  /**
   * Télécharge un fichier produit sur l'appareil (v19 telecharger : Blob + lien « download ») ; sans « download »
   * (vieux navigateur), le fichier s'ouvre dans un nouvel onglet, d'où l'enregistrer.
   */
  ui.telecharger = function (nom, contenu, type) {
    var b = new Blob([contenu], { type: type || 'text/plain;charset=utf-8' }), u = URL.createObjectURL(b);
    var a = document.createElement('a');
    a.href = u; a.download = nom; a.rel = 'noopener'; a.hidden = true;
    document.body.appendChild(a);
    if ('download' in a) a.click(); else window.open(u, '_blank');
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  };

  /** Valeurs d'un formulaire (champs avec name). */
  ui.valeurs = function (racine) {
    var o = {};
    racine.querySelectorAll('[name]').forEach(function (c) { o[c.name] = c.type === 'checkbox' ? c.checked : c.value; });
    return o;
  };

  ui.champ = function (nom, libelle, valeur, opts) {
    opts = opts || {};
    var attrs = ' id="ch-' + esc(nom) + '" name="' + esc(nom) + '"' + (opts.requis ? ' required' : '') + (opts.max ? ' maxlength="' + opts.max + '"' : '') + (opts.indice ? ' placeholder="' + esc(opts.indice) + '"' : '');
    var saisie = opts.long ? '<textarea' + attrs + '>' + esc(valeur) + '</textarea>'
      : opts.choix ? '<select' + attrs + '>' + opts.choix.map(function (c) { return '<option value="' + esc(c[0]) + '"' + (c[0] === valeur ? ' selected' : '') + '>' + esc(c[1]) + '</option>'; }).join('') + '</select>'
      : '<input type="' + (opts.type || 'text') + '"' + attrs + ' value="' + esc(valeur) + '">';
    return '<label class="champ" for="ch-' + esc(nom) + '">' + esc(libelle) + (opts.requis ? ' <span class="requis" aria-hidden="true">*</span>' : '') + saisie + '</label>';
  };

  /**
   * Tableau triable et filtrable.
   * opts = { colonnes: [{ cle, titre, mono, rendu(ligne) → HTML }], lignes, surClic(ligne), vide }
   * Renvoie { racine, filtrer(texte) }.
   */
  ui.tableau = function (opts) {
    var tri = { cle: null, sens: 1 }, filtre = '';
    var racine = ui.el('<div class="defile"><table class="empilable"><thead></thead><tbody></tbody></table></div>');
    var texteDe = function (l, c) { return String(c.texte ? c.texte(l) : (l[c.cle] === undefined || l[c.cle] === null ? '' : l[c.cle])); };
    function peindre() {
      racine.querySelector('thead').innerHTML = '<tr>' + opts.colonnes.map(function (c) {
        var s = tri.cle === c.cle ? (tri.sens > 0 ? ' ▲' : ' ▼') : '';
        return '<th scope="col" aria-sort="' + (tri.cle === c.cle ? (tri.sens > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-cle="' + esc(c.cle) + '">' + esc(c.titre) + s + '</button></th>';
      }).join('') + '</tr>';
      var f = filtre.toLowerCase();
      var lignes = opts.lignes.filter(function (l) { return !f || opts.colonnes.some(function (c) { return texteDe(l, c).toLowerCase().indexOf(f) >= 0; }); });
      if (tri.cle) {
        var c = opts.colonnes.filter(function (x) { return x.cle === tri.cle; })[0];
        lignes.sort(function (a, b) { return texteDe(a, c).localeCompare(texteDe(b, c), 'fr', { numeric: true }) * tri.sens; });
      }
      var corps = racine.querySelector('tbody');
      corps.innerHTML = lignes.length ? lignes.map(function (l, i) {
        return '<tr' + (opts.surClic ? ' class="cliquable" tabindex="0"' : '') + ' data-i="' + opts.lignes.indexOf(l) + '">' + opts.colonnes.map(function (c) {
          return '<td data-l="' + esc(c.titre) + '"' + (c.mono ? ' class="mono"' : '') + '>' + (c.rendu ? c.rendu(l) : esc(texteDe(l, c))) + '</td>';
        }).join('') + '</tr>';
      }).join('') : '<tr><td colspan="' + opts.colonnes.length + '">' + ui.vide(opts.vide || 'Aucune ligne.') + '</td></tr>';
    }
    racine.addEventListener('click', function (e) {
      var b = e.target.closest('th button');
      if (b) { tri.sens = tri.cle === b.dataset.cle ? -tri.sens : 1; tri.cle = b.dataset.cle; peindre(); return; }
      var tr = e.target.closest('tr[data-i]');
      if (tr && opts.surClic) opts.surClic(opts.lignes[+tr.dataset.i]);
    });
    racine.addEventListener('keydown', function (e) {
      var tr = e.target.closest('tr[data-i]');
      if (tr && opts.surClic && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); opts.surClic(opts.lignes[+tr.dataset.i]); }
    });
    peindre();
    return { racine: racine, filtrer: function (t) { filtre = t || ''; peindre(); } };
  };
  /** En-tête de page : surtitre à tiret, titre (+ partie atténuée), sous-titre, actions à droite. */
  ui.entete = function (o) {
    return '<section class="entete-page"><div>' + (o.surtitre ? '<div class="surtitre">' + esc(o.surtitre) + '</div>' : '') +
      '<h1>' + esc(o.titre) + (o.accent ? ' <span>' + esc(o.accent) + '</span>' : '') + '</h1>' +
      (o.sousTitre ? '<p>' + esc(o.sousTitre) + '</p>' : '') + '</div>' + (o.actions ? '<div class="rang">' + o.actions + '</div>' : '') + '</section>';
  };

  /** Champ de recherche avec rappel du raccourci « / ». */
  ui.recherche = function (id, indice) {
    return '<label class="boite-recherche">' + AP2.icone('recherche') + '<input type="search" id="' + esc(id) + '" data-raccourci="/" placeholder="' + esc(indice) + '" aria-label="' + esc(indice) + '"><span class="touche" aria-hidden="true">/</span></label>';
  };

  /**
   * Liste groupée. g = { titre, icone, compteur, lignes: [{ code, libelle, detail, valeur (HTML), href, deplier (HTML) }] }.
   * Une ligne avec href est un lien ; avec deplier, elle s'ouvre sur place.
   */
  ui.groupe = function (g) {
    var lignes = g.lignes.map(function (l) {
      var contenu = (l.code ? '<span class="code">' + esc(l.code) + '</span>' : '') +
        '<span class="libelle">' + esc(l.libelle) + (l.detail ? '<small>' + esc(l.detail) + '</small>' : '') + '</span>' +
        (l.valeur ? '<span class="valeur">' + l.valeur + '</span>' : '');
      if (l.href) return '<div class="rangee"><a class="rangee-ligne" href="#' + esc(l.href) + '">' + contenu + '</a></div>';
      if (l.deplier) return '<div class="rangee"><button class="rangee-ligne" type="button" aria-expanded="false" data-deplier>' + contenu + '<span class="deplier">' + AP2.icone('chevron') + '</span></button><div class="rangee-detail">' + l.deplier + '</div></div>';
      return '<div class="rangee"><div class="rangee-ligne">' + contenu + '</div></div>';
    }).join('');
    var el = ui.el('<section class="groupe"><header><span class="pastille-ico">' + AP2.icone(g.icone || 'dossier') + '</span><h3>' + esc(g.titre) + '</h3><span class="compteur">' + esc(g.compteur === undefined ? g.lignes.length : g.compteur) + '</span></header>' +
      (lignes || ui.vide(g.vide || 'Rien pour l\'instant.')) + '</section>');
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-deplier]'); if (!b) return;
      var r = b.parentNode, o = !r.classList.contains('ouverte');
      r.classList.toggle('ouverte', o); b.setAttribute('aria-expanded', o);
    });
    return el;
  };

  /** Cartes de sélection : options = [{ id, titre, detail }], choisi = id ; surChoix(id). */
  ui.choix = function (options, choisi, surChoix) {
    var el = ui.el('<div class="cartes-choix" role="group">' + options.map(function (o) {
      return '<button class="choix" type="button" data-id="' + esc(o.id) + '" aria-pressed="' + (o.id === choisi) + '"><span><strong>' + esc(o.titre) + '</strong>' + (o.detail ? '<small>' + esc(o.detail) + '</small>' : '') + '</span><span class="radio"></span></button>';
    }).join('') + '</div>');
    el.addEventListener('click', function (e) {
      var b = e.target.closest('.choix'); if (!b) return;
      el.querySelectorAll('.choix').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      surChoix(b.dataset.id);
    });
    return el;
  };
})();
