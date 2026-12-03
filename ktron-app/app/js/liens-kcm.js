// =====================================================================
// LIENS VERS L'INTERFACE WEB DE CHAQUE KCM (réseau local de l'usine)
// ---------------------------------------------------------------------
// - un lien par machine (ex. http://192.168.1.20/dir.cgi), commun à tous les utilisateurs
//   sous Apps Script (propriété KCM_LINKS), sur l'appareil en mode local ;
// - bouton « Interface KCM » dans la barre du haut et le menu latéral ;
// - collecte : « Collecter » ouvre la page du KCM depuis l'app ; le favori « Récupérer les fichiers KCM »,
//   lancé dans cette page (même origine que le KCM), lit l'arborescence Log/ et Log/Trace/AAAAMMJJ/,
//   ne télécharge que les fichiers nouveaux ou en cours d'écriture et les envoie à l'app (postMessage),
//   qui les range dans Drive (doublons écartés). Page du KCM ouverte à la main : un ZIP E05_KCM_….zip.
//   Une page HTTPS (Apps Script) ne peut pas lire elle-même une adresse http du réseau local
//   (contenu mixte, accès au réseau privé) : le favori contourne cela proprement, côté KCM.
// =====================================================================

/** Même règle que normalizeKcmUrl_ côté serveur. '' si vide, null si invalide. */
function normaliserUrlKcm(v) {
    let s = String(v == null ? '' : v).trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^:/]+:\d+/.test(s)) return null;
        s = 'http://' + s;
    }
    const m = s.match(/^(https?):\/\/([A-Za-z0-9.\-]+|\[[0-9A-Fa-f:]+\])(:\d{1,5})?(\/[^\s"'<>\\]*)?$/i);
    if (!m) return null;
    let chemin = m[4] || '';
    if (chemin === '' || chemin === '/') chemin = '/dir.cgi';
    return m[1].toLowerCase() + '://' + m[2] + (m[3] || '') + chemin;
}

function liensKcm() {
    if (GASBridge.isGasEnv()) return (app.config && app.config.kcmLinks) || {};
    return lireJson('ktron:kcmLinks', {});
}
function lienKcm(id) { return liensKcm()[id] || ''; }
function peutModifierLiens() { return droitEcriture(); }

/** Met à jour le bouton de la barre du haut et le lien du menu latéral pour la machine active. */
function majBoutonKcm() {
    const id = app.activeMachineId, u = lienKcm(id);
    const b = $('btn-kcm'), c = $('ctx-kcm');
    if (b) {
        b.href = u || '#';
        b.title = u ? `Ouvrir l'interface web du KCM de ${id} (${u})` : `Aucune adresse pour ${id} : cliquer pour la renseigner`;
        b.setAttribute('aria-label', u ? `Interface web du KCM de ${id}` : `Renseigner l'adresse du KCM de ${id}`);
        b.classList.toggle('sans-lien', !u);
    }
    if (c) {
        c.href = u || '#';
        c.textContent = u ? 'Interface web du KCM ↗' : 'Ajouter l\'adresse du KCM';
        c.title = u || '';
    }
    const k = $('ctx-collecte');
    if (k) k.hidden = !u;
}

/** Lien présent : ouverture normale dans un nouvel onglet. Sinon : ouvre la saisie. */
function clicInterfaceKcm(e) {
    if (lienKcm(app.activeMachineId)) return true;
    if (e) e.preventDefault();
    ouvrirLiensKcm(app.activeMachineId);
    return false;
}

function ouvrirLiensKcm(focusId) {
    renderLiensKcm();
    ouvrirTiroir('kcm-modal');
    if (focusId) {
        const inp = document.querySelector(`#kcm-tbody input[data-id="${focusId}"]`);
        if (inp) { inp.focus(); inp.select(); }
    }
}
function fermerLiensKcm() { fermerTiroir('kcm-modal'); }

function renderLiensKcm() {
    const L = liensKcm(), modif = peutModifierLiens();
    $('kcm-tbody').innerHTML = MACHINE_IDS.map(id => {
        const u = L[id] || '';
        return `<tr${id === app.activeMachineId ? ' class="actif"' : ''}>
            <td data-l="Machine" class="mono">${id}</td>
            <td data-l="Adresse"><input type="text" class="mono" data-id="${id}" value="${esc(u)}" placeholder="192.168.x.x" aria-label="Adresse de l'interface web du KCM de ${id}" ${modif ? '' : 'disabled'} oninput="this.classList.toggle('a-verifier', normaliserUrlKcm(this.value) === null)"></td>
            <td data-l="Ouvrir">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Ouvrir ↗</a>` : '<span class="attenue">-</span>'}</td>
            <td data-l="Fichiers">${u ? `<button class="btn petit" type="button" onclick="collecterDepuisKcm('${id}')" aria-label="Collecter les fichiers du KCM de ${id}">Collecter</button>` : '<span class="attenue">-</span>'}</td>
        </tr>`;
    }).join('');
    $('btn-kcm-save').disabled = !modif;
    $('kcm-droits').textContent = !GASBridge.isGasEnv() ? 'Adresses enregistrées sur cet appareil.'
        : modif ? 'Adresses communes à tous les utilisateurs de l\'app.' : 'Lecture seule : seuls les comptes Éditeur du dossier du parc peuvent modifier les adresses.';
    majFavoriKcm();
    const dest = $('kcm-destination');
    if (dest) dest.textContent = droitDriveKcm() ? 'ils sont rangés dans Drive, sans doublon.'
        : GASBridge.isGasEnv() ? 'ils sont affichés ici, mais votre compte (lecteur) ne peut pas les enregistrer dans Drive : le favori télécharge aussi un ZIP.'
        : 'ils sont affichés ici (mode local, rien n\'est enregistré dans Drive) ; le favori télécharge aussi un ZIP.';
}

async function enregistrerLiensKcm() {
    const saisies = {}, erreurs = [];
    document.querySelectorAll('#kcm-tbody input[data-id]').forEach(inp => {
        const id = inp.dataset.id, v = normaliserUrlKcm(inp.value);
        if (v === null) { erreurs.push(id); inp.classList.add('a-verifier'); return; }
        if ((liensKcm()[id] || '') !== v) saisies[id] = v;
    });
    if (erreurs.length) { showToast(`Adresse invalide pour ${erreurs.join(', ')}. Format attendu : 192.168.1.20 ou http://192.168.1.20/dir.cgi`, true); return; }
    if (!Object.keys(saisies).length) { showToast('Aucune modification.'); return; }
    const btn = $('btn-kcm-save');
    btn.disabled = true;
    try {
        if (GASBridge.isGasEnv()) {
            const res = await GASBridge.call('setKcmLinks', saisies);
            app.config = Object.assign({}, app.config, { kcmLinks: res });
        } else {
            const L = Object.assign({}, liensKcm());
            Object.keys(saisies).forEach(id => { if (saisies[id]) L[id] = saisies[id]; else delete L[id]; });
            stock.ecrire('ktron:kcmLinks', JSON.stringify(L));
        }
        renderLiensKcm();
        majBoutonKcm();
        // Boutons « Collecter » du parc et des états vides : dépendent des adresses
        try { renderFleetUI(); renderVirtualTree(); renderExpertFindings(); } catch (e) { /* vue pas encore construite */ }
        showToast(`${nb(Object.keys(saisies).length, 'adresse enregistrée', 'adresses enregistrées')}.`);
    } catch (e) { showToast(e.message, true); }
    finally { btn.disabled = !peutModifierLiens(); }
}

// ---------------------------------------------------------------------
// Favori (bookmarklet) exécuté sur la page du KCM
// ---------------------------------------------------------------------
// Pas de commentaire // dans cette fonction : son texte devient le code du favori.
// Arborescence réelle d'un KCM-III (List Directory, dir.cgi) : Log/History_AAAAMMJJTHHMMSS.txt et
// Log/Trace/AAAAMMJJ/HHMMSS_LWF, téléchargé sous le nom Trace_AAAAMMJJTHHMMSS_LWF.txt ; le serveur web
// sert la carte SD (dossiers CSS, JS, bootstrap… à la racine). Fichier en gras : en cours d'écriture.
function favoriKcmSource(M, SN, CFG) {
    if (/(^|\.)(google|googleusercontent)\.com$/i.test(location.hostname) || !/^https?:$/.test(location.protocol)) {
        alert('Ce favori s\'utilise dans la page du KCM, pas dans K-Tron Diag.\n\nDans K-Tron Diag, cliquez sur « Collecter » pour la machine voulue : la page du KCM s\'ouvre dans un nouvel onglet. Cliquez alors sur ce favori dans cet onglet.');
        return;
    }
    if (window.__ktronCollecte) { alert('Une collecte est déjà en cours dans cette page.'); return; }
    window.__ktronCollecte = 1;
    CFG = CFG || {};
    var own = function (o, k) { return o && k && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : ''; };
    var dormir = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var bandeau = document.createElement('div');
    bandeau.setAttribute('style', 'position:fixed;z-index:2147483647;left:12px;right:12px;bottom:12px;padding:12px 16px;background:#1f2937;color:#fff;font:14px/1.45 system-ui,sans-serif;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:pre-line;cursor:pointer');
    bandeau.title = 'Cliquer pour fermer';
    bandeau.onclick = function () { if (!window.__ktronCollecte) bandeau.remove(); };
    document.body.appendChild(bandeau);
    var dire = function (t) { bandeau.textContent = 'K-Tron Diag : ' + t; };
    var journal = [];
    var texteDirect = function (el) { var s = ''; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) s += n.nodeValue; return s.replace(/\s+/g, ' ').trim(); };
    var lienReel = function (a) { var h = a && a.getAttribute('href'); return h && !/^\s*(#|javascript:)/i.test(h) ? a.href : ''; };

    function estGras(el) {
        try { if (el.ownerDocument === document) { var w = getComputedStyle(el).fontWeight; if ((parseInt(w, 10) || (w === 'bold' ? 700 : 400)) >= 600) return true; } } catch (x) { }
        for (var e = el, k = 0; e && k < 6; e = e.parentElement, k++) {
            if (/^(B|STRONG)$/.test(e.tagName)) return true;
            var st = e.getAttribute && (e.getAttribute('style') || '');
            if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) return true;
            if (/(^|[\s_-])(bold|gras|actif|active|writing|open(ed)?|current)([\s_-]|$)/i.test(e.getAttribute && e.getAttribute('class') || '')) return true;
            if (/^(LI|TR)$/.test(e.tagName)) break;
        }
        return false;
    }
    function lister(doc, dateInit) {
        var res = { fichiers: [], dates: [], log: null, trace: null }, date = dateInit || null;
        var els = doc.body ? doc.body.getElementsByTagName('*') : [];
        for (var i = 0; i < els.length; i++) {
            var el = els[i], t = texteDirect(el), m, f = null;
            if (!t || /^(SCRIPT|STYLE|TITLE|OPTION)$/.test(el.tagName) || el === bandeau || bandeau.contains(el)) continue;
            if ((m = t.match(/^(\d{8})\/?$/))) { date = m[1]; res.dates.push({ date: date, el: el }); continue; }
            if (/^Log\/?$/i.test(t)) { res.log = el; continue; }
            if (/^Trace\/?$/i.test(t)) { res.trace = el; continue; }
            if (/^KGR[A-Za-z0-9_\-]*\.txt$/i.test(t)) f = { type: 'kgr', nom: t, chemins: [t, 'Log/' + t, 'Config/' + t] };
            else if (/^[A-Za-z0-9_\-]*Settings\.json$/i.test(t)) f = { type: 'reglages', nom: t, chemins: [t, 'Config/' + t, 'Log/' + t, 'Settings/' + t] };
            else if ((m = t.match(/^History_\d{8}T\d{6}[A-Za-z0-9_\-]*\.txt$/i))) f = { type: 'history', nom: t, chemins: ['Log/' + t] };
            else if ((m = t.match(/^Trace_(\d{8})T(\d{6})_LWF\.txt$/i))) f = { type: 'trace', nom: t, date: m[1], chemins: ['Log/Trace/' + m[1] + '/' + m[2] + '_LWF', 'Log/Trace/' + m[1] + '/' + m[2] + '_LWF.txt', 'Log/Trace/' + t] };
            else if (date && (m = t.match(/^(\d{6})_LWF(\.txt)?$/i))) f = { type: 'trace', nom: 'Trace_' + date + 'T' + m[1] + '_LWF.txt', date: date, chemins: ['Log/Trace/' + date + '/' + t, 'Log/Trace/' + date + '/' + m[1] + '_LWF' + (m[2] ? '' : '.txt')] };
            if (!f) continue;
            f.texte = t;
            f.lien = lienReel(el.closest ? el.closest('a') : null);
            f.attrs = [];
            for (var e = el, k = 0; e && k < 4; e = e.parentElement, k++) {
                for (var j = 0; j < e.attributes.length; j++) {
                    var at = e.attributes[j];
                    if (at.name !== 'class' && at.name !== 'style' && at.value.indexOf(t) >= 0) f.attrs.push(at.value);
                }
            }
            f.actif = estGras(el);
            res.fichiers.push(f);
        }
        return res;
    }
    function fusionner(listes) {
        var R = { fichiers: [], dates: [], log: null, trace: null }, vus = {};
        listes.forEach(function (L) {
            R.log = R.log || L.log; R.trace = R.trace || L.trace;
            R.dates = R.dates.concat(L.dates);
            L.fichiers.forEach(function (f) { if (!vus[f.nom]) { vus[f.nom] = f; R.fichiers.push(f); } else if (f.actif) vus[f.nom].actif = true; });
        });
        return R;
    }
    var cliques = [];
    // Page « stable » : ni éléments ni texte ajoutés pendant `calme` ms (le KCM charge ses dossiers en plusieurs fois)
    function empreinteDom() {
        if (!document.body) return 0;
        var b = bandeau && document.body.contains(bandeau) ? bandeau : null; // le bandeau d'état change à chaque message : exclu
        return (document.body.getElementsByTagName('*').length - (b ? b.getElementsByTagName('*').length + 1 : 0)) * 100003 + (document.body.textContent || '').length - (b ? (b.textContent || '').length : 0);
    }
    async function attendreStable(calme, max) {
        var t0 = Date.now(), der = empreinteDom(), tDer = Date.now();
        while (Date.now() - t0 < max) {
            await dormir(150);
            var e = empreinteDom();
            if (e !== der) { der = e; tDer = Date.now(); } else if (Date.now() - tDer >= calme) return true;
        }
        return false;
    }
    var dernierClic = 0;
    async function deplier(el) {
        if (cliques.indexOf(el) >= 0) return '';
        cliques.push(el);
        var h = lienReel(el.closest ? el.closest('a') : null);
        if (h) return h;
        if (!document.body.contains(el)) return '';
        var avant = empreinteDom();
        el.click();
        dernierClic = Date.now();
        // Attendre le début de l'ouverture (3 s maxi), puis la fin du chargement (page stable 1,5 s, 12 s maxi)
        for (var i = 0; i < 20; i++) { await dormir(150); if (empreinteDom() !== avant) break; }
        await attendreStable(1500, 12000);
        return '';
    }
    async function ouvrirDossiers(L, pages) {
        for (var passe = 0; passe < 4; passe++) {
            var aOuvrir = [];
            if (L.log && !L.trace && !L.fichiers.length) aOuvrir.push({ el: L.log });
            else if (L.trace && !L.dates.length && !L.fichiers.some(function (f) { return f.type === 'trace'; })) aOuvrir.push({ el: L.trace });
            else L.dates.forEach(function (d) { if (!L.fichiers.some(function (f) { return f.date === d.date; })) aOuvrir.push(d); });
            aOuvrir = aOuvrir.filter(function (x) { return cliques.indexOf(x.el) < 0; });
            if (!aOuvrir.length) break;
            for (var i = 0; i < aOuvrir.length; i++) {
                dire('ouverture des dossiers du KCM (' + (i + 1) + ' sur ' + aOuvrir.length + ')…');
                var u = await deplier(aOuvrir[i].el);
                if (u) {
                    try {
                        var r = await fetch(u, { credentials: 'include', cache: 'no-store' });
                        journal.push(r.status + ' (dossier) ' + u);
                        if (r.ok) pages.push({ doc: new DOMParser().parseFromString(await r.text(), 'text/html'), date: aOuvrir[i].date });
                    } catch (x) { journal.push('ERR (dossier) ' + u + ' ' + x.message); }
                }
            }
            L = fusionner([lister(document)].concat(pages.map(function (p) { return lister(p.doc, p.date); })));
        }
        return L;
    }
    var GARDE_MS = 5000;
    async function inventaire() {
        // Page encore en chargement (favori cliqué tout de suite) : attendre la fin avant de lire la liste
        if (document.readyState !== 'complete') { dire('attente du chargement de la page du KCM…'); await new Promise(function (ok) { window.addEventListener('load', ok, { once: true }); setTimeout(ok, 15000); }); }
        dire('attente de l\'affichage des dossiers du KCM…');
        await attendreStable(1500, 8000);
        var pages = [];
        var L = await ouvrirDossiers(lister(document), pages);
        if (dernierClic) {
            // Garde : au moins 5 s après la dernière ouverture de dossier, puis relecture (dossiers lents à se remplir)
            var reste = GARDE_MS - (Date.now() - dernierClic);
            if (reste > 0) { dire('vérification de la liste des fichiers…'); await dormir(reste); }
            await attendreStable(1500, 8000);
            var avant = L.fichiers.length;
            L = await ouvrirDossiers(fusionner([lister(document)].concat(pages.map(function (p) { return lister(p.doc, p.date); }))), pages);
            if (L.fichiers.length > avant) journal.push('garde : ' + (L.fichiers.length - avant) + ' fichier(s) apparu(s) après le chargement des dossiers');
        }
        return L;
    }
    function racines() {
        var R = [], vu = {}, RX = /^(https?:\/\/[^\/?#]+(?:\/[^?#]*?)?\/)(?:css|js|bootstrap|bokeh|pictures|resources|log)\//i;
        var add = function (u) { if (u && !vu[u]) { vu[u] = 1; R.push(u); } };
        var urls = [];
        try { performance.getEntriesByType('resource').forEach(function (e) { urls.push(e.name); }); } catch (x) { }
        Array.prototype.forEach.call(document.querySelectorAll('link[href],script[src],img[src]'), function (e) { urls.push(e.href || e.src); });
        urls.forEach(function (u) { var m = String(u).match(RX); if (m && m[1].indexOf(location.origin) === 0) add(m[1]); });
        add(location.origin + '/');
        return R;
    }
    var RACINES = racines(), recettes = {};
    function candidats(f) {
        var C = [], vu = {};
        var add = function (u) { try { u = new URL(u, location.href).href; } catch (x) { return; } if (u.indexOf(location.origin + '/') === 0 && !vu[u]) { vu[u] = 1; C.push(u); } };
        var rc = recettes[f.type];
        if (rc && f.chemins[rc.i]) add(rc.racine + f.chemins[rc.i]);
        if (f.lien) add(f.lien);
        f.attrs.forEach(function (v) { v.split(/['"\s(),;=]+/).forEach(function (tok) { if (tok.indexOf(f.texte) >= 0 && !/^javascript:/i.test(tok)) add(tok); }); });
        RACINES.forEach(function (r) { f.chemins.forEach(function (c) { add(r + c); add(r + c.split('/').map(encodeURIComponent).join('/')); }); });
        return C;
    }
    function valide(f, txt) {
        var debut = txt.slice(0, 600);
        if (/^\s*</.test(debut)) return false;
        if (f.type === 'trace') return /massflow|netweight|setpoint/i.test(debut);
        if (f.type === 'kgr') return /HREG|MBTCP|PLC_CHAN|Modbus/i.test(debut);
        if (f.type === 'reglages') return /^\s*\{/.test(debut) && /"Value"\s*:/.test(debut);
        return /\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(txt);
    }
    async function telecharger(f) {
        var C = candidats(f);
        for (var i = 0; i < C.length; i++) {
            try {
                var r = await fetch(C[i], { credentials: 'include', cache: 'no-store' });
                journal.push(r.status + ' ' + C[i]);
                if (!r.ok) continue;
                var buf = await r.arrayBuffer(), txt = new TextDecoder('iso-8859-1').decode(buf.slice(0, 6000));
                if (!valide(f, txt)) { journal.push('   contenu refusé : ' + JSON.stringify(txt.slice(0, 100))); continue; }
                f.octets = buf; f.taille = buf.byteLength;
                // Horloge : en-têtes HTTP du KCM (Date = heure du KCM, Last-Modified = dernière écriture) et heure du PC
                f.http = { date: r.headers.get('Date') || '', modif: r.headers.get('Last-Modified') || '', t: Date.now() };
                f.sn = (txt.match(/\bSN\s*:\s*([A-Za-z0-9\-]{4,})/) || [])[1] || '';
                if (!recettes[f.type]) for (var k = 0; k < RACINES.length; k++) for (var c = 0; c < f.chemins.length; c++) if (C[i] === new URL(RACINES[k] + f.chemins[c], location.href).href) recettes[f.type] = { racine: RACINES[k], i: c };
                return true;
            } catch (x) { journal.push('ERR ' + C[i] + ' ' + x.message); }
        }
        return false;
    }
    function telechargerBlob(blob, nom) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nom;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 15000);
    }
    function diagnostic(raison) {
        var perf = [];
        try { perf = performance.getEntriesByType('resource').map(function (e) { return e.name; }); } catch (x) { }
        var d = ['K-Tron Diag : diagnostic du favori « Récupérer les fichiers KCM »', 'Raison : ' + raison, 'Page : ' + location.href, 'Navigateur : ' + navigator.userAgent, 'Racines essayées : ' + RACINES.join(' , '),
            '', '--- Adresses chargées par la page ---'].concat(perf, ['', '--- Essais ---'], journal, ['', '--- Code HTML de la page (début) ---', document.documentElement.outerHTML.slice(0, 80000)]).join('\n');
        telechargerBlob(new Blob([d], { type: 'text/plain' }), 'kcm-diagnostic.txt');
        dire(raison + '\nLe fichier kcm-diagnostic.txt vient d\'être téléchargé : envoyez-le pour adapter le favori à cette page.');
        alert(raison + '\n\nUn fichier kcm-diagnostic.txt vient d\'être téléchargé : envoyez-le pour adapter le favori à cette page du KCM.');
    }
    function crc32(u) {
        var t = crc32.t, c;
        if (!t) { t = crc32.t = []; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } }
        c = 0xFFFFFFFF;
        for (var i = 0; i < u.length; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function zip(fichiers) {
        var parts = [], central = [], off = 0, enc = new TextEncoder(), d = new Date();
        var heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
        fichiers.forEach(function (f) {
            var nm = enc.encode(f.nom), o = new Uint8Array(f.octets), crc = crc32(o);
            var h = new DataView(new ArrayBuffer(30));
            h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
            h.setUint16(10, heure, true); h.setUint16(12, jour, true); h.setUint32(14, crc, true);
            h.setUint32(18, o.length, true); h.setUint32(22, o.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
            parts.push(h, nm, o);
            var c = new DataView(new ArrayBuffer(46));
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
            c.setUint16(12, heure, true); c.setUint16(14, jour, true); c.setUint32(16, crc, true);
            c.setUint32(20, o.length, true); c.setUint32(24, o.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
            central.push(c, nm);
            off += 30 + nm.length + o.length;
        });
        var taille = central.reduce(function (a, x) { return a + x.byteLength; }, 0);
        var e = new DataView(new ArrayBuffer(22));
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
        e.setUint32(12, taille, true); e.setUint32(16, off, true);
        return new Blob(parts.concat(central, [e]), { type: 'application/zip' });
    }
    var origineApp = function (o, d) {
        if (!o || !d) return false;
        if (o !== 'null') return o === CFG.origine;
        return /^(null|file:\/\/)$/.test(CFG.origine || '') && !!CFG.jeton && d.jeton === CFG.jeton;
    };
    var CID = String(Math.random()).slice(2) + Date.now();
    function relierApp() {
        return new Promise(function (ok) {
            var op = window.opener, fini = false;
            if (!op) return ok(null);
            var ecoute = function (ev) {
                var d = ev.data;
                if (ev.source !== op || !d || d.type !== 'ktron-kcm-contexte' || !origineApp(ev.origin, d)) return;
                fini = true; window.removeEventListener('message', ecoute);
                ok({ origine: ev.origin, machine: d.machine, connus: d.connus || {}, aRevoir: d.aRevoir || {}, drive: !!d.drive });
            };
            window.addEventListener('message', ecoute);
            try { op.postMessage({ type: 'ktron-kcm-bonjour', v: 3 }, CFG.origine && !/^(null|file:\/\/)$/.test(CFG.origine) ? CFG.origine : '*'); } catch (x) { window.removeEventListener('message', ecoute); return ok(null); }
            setTimeout(function () { if (!fini) { window.removeEventListener('message', ecoute); ok(false); } }, 2500);
        });
    }
    async function envoyerApp(lien, machine, liste) {
        var cible = lien.origine;
        if (cible === 'null') {
            var re = await relierApp();
            if (!re || re.origine !== 'null') throw new Error('l\'app n\'a pas confirmé son identité avant l\'envoi');
            cible = '*';
        }
        return new Promise(function (ok, ko) {
            var op = window.opener, fini = false;
            var ecoute = function (ev) {
                var d = ev.data;
                if (ev.source !== op || ev.origin !== lien.origine || !d || d.cid !== CID || !origineApp(ev.origin, d)) return;
                if (d.type === 'ktron-kcm-recu') { fini = true; ok(d); }
                else if (d.type === 'ktron-kcm-bilan') { window.removeEventListener('message', ecoute); if (lien.surBilan) lien.surBilan(d); }
            };
            window.addEventListener('message', ecoute);
            try { op.postMessage({ type: 'ktron-kcm-fichiers', v: 3, jeton: CFG.jeton, cid: CID, machine: machine, fichiers: liste.map(function (f) { return { nom: f.nom, octets: f.octets, ouvert: !!f.ouvert, http: f.http || null }; }) }, cible); }
            catch (x) { window.removeEventListener('message', ecoute); return ko(x); }
            setTimeout(function () { if (!fini) { window.removeEventListener('message', ecoute); ko(new Error('l\'app n\'a pas répondu')); } }, 20000);
            setTimeout(function () { window.removeEventListener('message', ecoute); }, 600000);
        });
    }
    var CLE = 'ktronDiag.fichiersRecus';
    var memoire = function () { try { return JSON.parse(localStorage.getItem(CLE) || '{}') || {}; } catch (x) { return {}; } };
    var CLE_O = CLE + '.ouverts';
    var ouvertsZip = function () { try { return JSON.parse(localStorage.getItem(CLE_O) || '{}') || {}; } catch (x) { return {}; } };
    var retenir = function (liste) {
        try {
            var m = memoire(), o = ouvertsZip();
            liste.forEach(function (f) { m[f.nom] = f.taille; if (f.ouvert) o[f.nom] = 1; else delete o[f.nom]; });
            localStorage.setItem(CLE, JSON.stringify(m)); localStorage.setItem(CLE_O, JSON.stringify(o));
        } catch (x) { }
    };
    function machineValide(v) {
        var n0 = String(v || '').trim().toUpperCase().replace(/^E/, ''), num = parseInt(n0, 10);
        if (!/^\d{1,2}$/.test(n0) || !((num >= 1 && num <= 16) || (num >= 21 && num <= 32))) return '';
        return 'E' + (num < 10 ? '0' : '') + num;
    }
    var nomZipDe = function (machine) { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; }; return machine + '_KCM_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.zip'; };
    var cleDate = function (f) { var m = f.nom.match(/(\d{8})T(\d{6})/); return m ? m[1] + m[2] : ''; };

    async function collecter() {
        dire('recherche de K-Tron Diag…');
        var lien = await relierApp();
        if (lien === false) {
            if (!confirm('Cet onglet a été ouvert depuis une page qui ne répond pas comme K-Tron Diag.\n\nSi vous avez cliqué sur « Collecter » dans K-Tron Diag, ce favori est périmé : recréez-le depuis le tiroir « Interfaces KCM » de l\'app (il change à chaque mise à jour).\n\nOK : continuer et télécharger un ZIP.\nAnnuler : arrêter.')) { dire('collecte annulée.'); return; }
            lien = null;
        }
        dire('lecture de la liste des fichiers du KCM…');
        var L = await inventaire();
        if (!L.fichiers.length) { diagnostic('Aucun fichier Trace ou History trouvé dans cette page. Ouvrez « List Directory » du KCM, puis relancez le favori.'); return; }
        var connus = lien ? lien.connus : memoire(), aRevoir = lien ? lien.aRevoir : ouvertsZip();
        var recents = {};
        ['trace', 'history'].forEach(function (ty) {
            var l = L.fichiers.filter(function (f) { return f.type === ty; }).sort(function (a, b) { return cleDate(b).localeCompare(cleDate(a)); });
            if (l.length) recents[l[0].nom] = 1;
        });
        // Configuration Modbus (KGR_BuiltIn) : reprise à CHAQUE collecte (petit fichier, mis à jour dans Drive s'il a changé).
        // Absente de la liste : essayée quand même aux emplacements habituels, sans compter d'échec si elle n'existe pas.
        if (!L.fichiers.some(function (f) { return f.type === 'kgr'; })) L.fichiers.push({ type: 'kgr', nom: 'KGR_BuiltIn.txt', texte: 'KGR_BuiltIn.txt', lien: '', attrs: [], optionnel: true, chemins: ['KGR_BuiltIn.txt', 'Log/KGR_BuiltIn.txt', 'Config/KGR_BuiltIn.txt'] });
        if (!L.fichiers.some(function (f) { return f.type === 'reglages'; })) L.fichiers.push({ type: 'reglages', nom: 'LWF_Settings.json', texte: 'LWF_Settings.json', lien: '', attrs: [], optionnel: true, chemins: ['LWF_Settings.json', 'Config/LWF_Settings.json', 'Log/LWF_Settings.json', 'Settings/LWF_Settings.json'] });
        L.fichiers.forEach(function (f) { f.ouvert = !!(f.actif || recents[f.nom] || f.type === 'kgr' || f.type === 'reglages'); });
        var liste = L.fichiers.filter(function (f) { return !own(connus, f.nom) || f.ouvert || own(aRevoir, f.nom); });
        var nNouveaux = L.fichiers.filter(function (f) { return f.type !== 'kgr' && f.type !== 'reglages' && !own(connus, f.nom); }).length;
        if (!nNouveaux && !confirm(L.fichiers.length + ' fichiers sur ce KCM, tous déjà récupérés.\n\nOK : reprendre seulement les ' + liste.length + ' fichiers en cours d\'écriture ou récemment modifiés.\nAnnuler : tout reprendre.')) liste = L.fichiers.slice();
        var ok = [], echecs = [];
        for (var i = 0; i < liste.length; i++) {
            dire('téléchargement ' + (i + 1) + ' sur ' + liste.length + ' : ' + liste[i].nom);
            if (await telecharger(liste[i])) ok.push(liste[i]); else if (!liste[i].optionnel) echecs.push(liste[i].nom);
        }
        if (!ok.length) { diagnostic('Aucun des ' + liste.length + ' fichiers n\'a pu être téléchargé depuis cette page.'); return; }
        var sn = (ok.filter(function (f) { return f.sn; })[0] || {}).sn || '';
        var parSn = machineValide(own(SN, sn)), machine = machineValide(lien && lien.machine);
        if (machine && parSn && parSn !== machine && confirm('Le n° de série ' + sn + ' de ce KCM est celui de ' + parSn + ' dans K-Tron Diag, mais la collecte a été lancée pour ' + machine + '.\n\nOK : ranger les fichiers dans ' + parSn + '.\nAnnuler : les ranger dans ' + machine + '.')) machine = parSn;
        machine = machine || parSn || machineValide(own(M, location.host));
        if (!machine) {
            machine = machineValide(prompt('Machine de ce KCM (E01 à E16, E21 à E32)' + (sn ? ' : n° de série ' + sn : ''), ''));
            if (!machine) { dire('collecte annulée : machine inconnue.'); return; }
        }
        var bilanEchecs = echecs.length ? '\nÉchec pour ' + echecs.length + ' fichier(s) : ' + echecs.slice(0, 5).join(', ') + (echecs.length > 5 ? '…' : '') : '';
        if (lien) {
            dire('envoi de ' + ok.length + ' fichier(s) à K-Tron Diag pour ' + machine + '…');
            try {
                lien.surBilan = function (b) {
                    if (b.erreur || b.echecs) {
                        var nz = nomZipDe(machine);
                        telechargerBlob(zip(ok.map(function (f) { return { nom: machine + '/' + f.nom, octets: f.octets }; })), nz);
                        dire('Drive (' + machine + ') : ' + (b.erreur ? 'enregistrement impossible (' + b.erreur + ')' : (b.envoyes || 0) + ' enregistré(s), ' + (b.maj || 0) + ' mis à jour, ' + (b.doublons || 0) + ' déjà présent(s), ' + b.echecs + ' échec(s)') + '.\nPar sécurité, les fichiers sont aussi dans ' + nz + ' (Téléchargements) : à importer dans K-Tron Diag, ou relancez la collecte plus tard.' + bilanEchecs);
                        return;
                    }
                    var cfgs = Array.isArray(b.configs) ? b.configs : [], cfgTxt = '';
                    cfgs.forEach(function (c) { var q = c.quoi || 'Configuration Modbus (KGR_BuiltIn)'; cfgTxt += '\n' + q + ' : ' + (c.nouvelle ? 'enregistrée pour la première fois.' : 'MODIFIÉE, ' + c.n + ' différence(s) (' + (c.libelles || []).join(', ') + (c.n > (c.libelles || []).length ? '…' : '') + '). Ancienne version archivée, détail dans K-Tron Diag.'); });
                    if (b.horloge && b.horloge.texte) cfgTxt += '\nHorloge du KCM : ' + b.horloge.texte;
                    dire('Drive (' + machine + ') : ' + (b.envoyes || 0) + ' enregistré(s), ' + (b.maj || 0) + ' mis à jour, ' + (b.doublons || 0) + ' déjà présent(s). Vous pouvez fermer cet onglet.' + cfgTxt + bilanEchecs);
                    if (cfgs.some(function (c) { return c.n > 0; })) alert('Configuration de ' + machine + ' modifiée depuis la dernière collecte :\n' + cfgs.filter(function (c) { return c.n > 0; }).map(function (c) { return (c.quoi || 'Configuration Modbus') + ', ' + c.n + ' différence(s) : ' + (c.libelles || []).join(', '); }).join('\n'));
                };
                var rep = await envoyerApp(lien, machine, ok);
                if (rep.drive) {
                    dire(rep.n + ' fichier(s) reçu(s) par K-Tron Diag pour ' + machine + ' : enregistrement dans Drive en cours (doublons ignorés)…' + bilanEchecs);
                    return;
                }
                lien.surBilan = null;
                journal.push('App sans droit d\'écriture sur Drive : ZIP en plus');
                lien.nonEnregistres = rep.n;
            } catch (x) { journal.push('Envoi à l\'app impossible : ' + x.message); }
        }
        var nomZip = nomZipDe(machine);
        telechargerBlob(zip(ok.map(function (f) { return { nom: machine + '/' + f.nom, octets: f.octets }; })), nomZip);
        retenir(ok);
        dire((lien && lien.nonEnregistres != null ? lien.nonEnregistres + ' fichier(s) affiché(s) dans K-Tron Diag mais NON enregistrés dans Drive (compte sans droit d\'écriture, ou app hors Apps Script).\n' : '') + ok.length + ' fichier(s) dans ' + nomZip + ' (Téléchargements).' + bilanEchecs + '\nDans K-Tron Diag (compte Éditeur) : Importer des fichiers, puis choisir ce ZIP. Les fichiers déjà présents sont ignorés.');
    }
    collecter().catch(function (x) { diagnostic('Erreur inattendue : ' + (x && x.message)); }).then(function () { window.__ktronCollecte = 0; });
}

/** Secret propre à cette installation de l'app (ce navigateur) : le favori n'envoie les fichiers qu'à une page qui le connaît. */
function jetonKcm() {
    let j = stock.lire('ktron:kcmJeton');
    if (!j || !/^[0-9a-f]{32}$/.test(j)) {
        const a = new Uint8Array(16); crypto.getRandomValues(a);
        j = Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
        stock.ecrire('ktron:kcmJeton', j);
    }
    return j;
}

/** Code du favori, avec la correspondance adresse -> machine et n° de série -> machine connue de l'app. */
function codeFavoriKcm() {
    const M = {}, L = liensKcm();
    Object.keys(L).forEach(id => { try { M[new URL(L[id]).host] = id; } catch (e) { /* adresse invalide ignorée */ } });
    const SN = Object.assign({}, app.snMap || {});
    const CFG = { origine: location.origin, v: 3, jeton: jetonKcm() };
    return 'javascript:' + encodeURIComponent('(' + favoriKcmSource.toString() + ')(' + JSON.stringify(M) + ',' + JSON.stringify(SN) + ',' + JSON.stringify(CFG) + ');void 0');
}
function majFavoriKcm() {
    const a = $('kcm-favori');
    if (a) a.href = codeFavoriKcm();
}
async function copierFavoriKcm() {
    const code = codeFavoriKcm();
    try { await navigator.clipboard.writeText(code); showToast('Code du favori copié : créez un favori et collez-le comme adresse (URL).'); }
    catch (e) { showToast('Copie bloquée par le navigateur : glissez plutôt le bouton « Récupérer les fichiers KCM » dans la barre de favoris.', true); }
}

// ---------------------------------------------------------------------
// Collecte depuis l'app : ouvre la page du KCM et reçoit les fichiers du favori
// ---------------------------------------------------------------------
const collectesKcm = new Map(); // fenêtre du KCM -> { origine, machine }

/** Ouvre la page du KCM de la machine dans un nouvel onglet, en gardant le lien avec l'app (pas de noopener). */
function collecterDepuisKcm(id) {
    id = id || app.activeMachineId;
    const u = lienKcm(id);
    if (!u) { ouvrirLiensKcm(id); showToast(`Renseignez d'abord l'adresse du KCM de ${id}.`, true); return; }
    let origine;
    try { origine = new URL(u).origin; } catch (e) { showToast(`Adresse du KCM de ${id} invalide.`, true); return; }
    for (const [fen, c] of collectesKcm) {
        if (fen.closed) { collectesKcm.delete(fen); continue; }
        if (c.machine === id) {
            if (c.origine !== origine) { try { fen.location.href = u; c.origine = origine; } catch (e) { collectesKcm.delete(fen); break; } }
            try { fen.focus(); } catch (e) { /* onglet inaccessible */ }
            showToast(`La page du KCM de ${id} est déjà ouverte dans un autre onglet : cliquez sur le favori « Récupérer les fichiers KCM » dans cet onglet.`);
            return;
        }
    }
    const fen = window.open(u, 'ktron-kcm-' + id);
    if (!fen) { showToast('Le navigateur a bloqué l\'ouverture de la page du KCM : autorisez les fenêtres pop-up pour cette app, puis recommencez.', true); return; }
    collectesKcm.set(fen, { origine, machine: id });
    showToast(`Page du KCM de ${id} ouverte dans un nouvel onglet : cliquez sur le favori « Récupérer les fichiers KCM » dans cet onglet.`);
}

/** Fichiers de la machine déjà présents dans l'app (nom sans le suffixe __k de Drive -> taille). */
function fichiersConnus(id) {
    const s = app.fleet[id], o = {};
    if (!s) return o;
    [...s.traces, ...s.histories].filter(f => !f.demo).forEach(f => { o[String(f.name).replace(/__\d+(?=\.[^.]+$)/, '')] = f.size || 1; });
    return o;
}

/** Fichiers reçus alors qu'ils étaient en cours d'écriture (ou les plus récents) : à reprendre à la prochaine collecte. */
const CLE_A_REVOIR = 'ktron:kcmARevoir'; // par adresse du KCM (origine) : les fichiers appartiennent à l'appareil
function fichiersARevoir(id) { const t = lireJson(CLE_A_REVOIR, {}); return (t && Object.prototype.hasOwnProperty.call(t, id) && typeof t[id] === 'object' && t[id]) || {}; }
/** Noté sous l'adresse du KCM ET sous la machine (adresse corrigée ou fichiers rangés ailleurs : rien n'est perdu).
 *  ajoutSeul : sans enregistrement Drive, un fichier terminé n'est pas retiré (Drive garde peut-être une version tronquée). */
function noterARevoir(cles, recus, ajoutSeul) {
    const t = lireJson(CLE_A_REVOIR, {});
    cles.filter(Boolean).forEach(id => {
        const m = Object.assign({}, fichiersARevoir(id));
        recus.forEach(f => { if (f.ouvert) m[f.nom] = 1; else if (!ajoutSeul) delete m[f.nom]; });
        t[id] = m;
    });
    stock.ecrire(CLE_A_REVOIR, JSON.stringify(t));
}
const droitDriveKcm = () => GASBridge.isGasEnv() && droitEcriture();

const NOM_FICHIER_KCM = /^(?:(Trace_\d{8}T\d{6}_LWF|History_\d{8}T\d{6}[A-Za-z0-9_-]*|KGR[A-Za-z0-9_-]*)\.txt|[A-Za-z0-9_-]*Settings\.json)$/i;
function recevoirMessageKcm(ev) {
    const d = ev.data;
    if (!d || typeof d !== 'object' || typeof d.type !== 'string' || d.type.indexOf('ktron-kcm-') !== 0) return;
    const c = ev.source && collectesKcm.get(ev.source);
    if (!c || ev.origin !== c.origine) return;
    // Message accepté seulement de l'onglet ouvert par « Collecter », à l'adresse du KCM (ev.source + ev.origin)
    const jeton = jetonKcm();
    if (d.type === 'ktron-kcm-bonjour') {
        ev.source.postMessage({ type: 'ktron-kcm-contexte', v: 3, jeton, machine: c.machine, connus: fichiersConnus(c.machine), aRevoir: Object.assign({}, fichiersARevoir(c.machine), fichiersARevoir(c.origine)), drive: droitDriveKcm() }, ev.origin);
        return;
    }
    if (d.type !== 'ktron-kcm-fichiers' || !Array.isArray(d.fichiers)) return;
    const cid = typeof d.cid === 'string' ? d.cid.slice(0, 40) : '';
    const machine = MACHINE_IDS.includes(d.machine) ? d.machine : c.machine;
    const files = [], recus = [];
    for (const f of d.fichiers.slice(0, 500)) {
        if (!f || typeof f.nom !== 'string' || !NOM_FICHIER_KCM.test(f.nom) || !(f.octets instanceof ArrayBuffer) || f.octets.byteLength > 60e6) continue;
        const file = new File([f.octets], f.nom, { type: 'text/plain' });
        file._customRelPath = machine + '/' + f.nom;
        if (f.http && typeof f.http === 'object') file._http = { date: String(f.http.date || '').slice(0, 64), modif: String(f.http.modif || '').slice(0, 64), t: Number(f.http.t) || 0 };
        files.push(file);
        recus.push({ nom: f.nom, ouvert: !!f.ouvert });
    }
    const drive = droitDriveKcm();
    const source = ev.source, origine = ev.origin;
    source.postMessage({ type: 'ktron-kcm-recu', v: 3, jeton, cid, n: files.length, drive }, origine);
    const bilan = (b) => { try { source.postMessage(Object.assign({ type: 'ktron-kcm-bilan', v: 3, jeton, cid }, b), origine); } catch (e) { /* onglet fermé */ } };
    importerCollecte(files, machine).then(b => {
        // Reçus pendant leur écriture : repris à la prochaine collecte (aussi en lecture seule : l'app les affiche) ;
        // en cas d'échec d'enregistrement, tout est repris.
        const ok = b && !b.echecs;
        noterARevoir([c.origine, c.machine, machine], ok ? recus : recus.map(r => ({ nom: r.nom, ouvert: true })), !drive);
        bilan(b || { envoyes: 0, maj: 0, doublons: 0, echecs: 0, erreur: 'aucun fichier Trace ou History reconnu par l\'app' });
    }).catch(e => {
        noterARevoir([c.origine, c.machine, machine], recus.map(r => ({ nom: r.nom, ouvert: true })));
        bilan({ envoyes: 0, maj: 0, doublons: 0, echecs: 0, erreur: (e && e.message) || 'erreur inattendue' });
        showToast(`Collecte ${machine} : ${(e && e.message) || 'erreur inattendue'}`, true);
    });
}
window.addEventListener('message', recevoirMessageKcm);

/**
 * Horloge du KCM à la collecte : dernière ligne de la trace la plus récente comparée à l'heure du PC au téléchargement.
 * Mesure gardée par machine (ktron:horloges) ; aucune heure n'est modifiée dans les fichiers.
 */
const CLE_HORLOGES = 'ktron:horloges';
function horlogesKcm() { try { return JSON.parse(stock.lire(CLE_HORLOGES) || '{}') || {}; } catch (e) { return {}; } }
function mesurerHorloge(files, cands, machine) {
    const http = new Map(files.map(f => [f.name, f._http || null]));
    const traces = cands.filter(c => c.kind === 'trace' && c.parsed && c.parsed.rows && c.parsed.rows.length && http.get(c.name) && http.get(c.name).t > 0);
    if (!traces.length) return null;
    const der = (c) => c.parsed.rows[c.parsed.rows.length - 1].ts;
    const c = traces.sort((a, b) => der(b) - der(a))[0], h = http.get(c.name);
    const m = KCM.decalageHorloge({ dernierTs: der(c), tPc: h.t, tzMin: new Date(h.t).getTimezoneOffset(), httpDate: h.date, httpModif: h.modif });
    if (!m || m.verdict === 'inconnu') return m;
    const t = horlogesKcm();
    t[machine] = { ts: h.t, minutes: m.minutes, verdict: m.verdict, texte: m.texte, trace: c.name };
    stock.ecrire(CLE_HORLOGES, JSON.stringify(t));
    if (m.verdict !== 'ok') showToast(`${machine} : horloge du KCM ${m.texte}`, true);
    return m;
}

/** Intègre les fichiers collectés : rangés dans Drive (doublons écartés par le serveur) quand le compte peut écrire. */
async function importerCollecte(files, machine) {
    if (!files.length) { showToast(`Collecte ${machine} : aucun fichier exploitable reçu.`, true); return null; }
    let cands;
    busy.start(`Collecte ${machine} : lecture de ${nb(files.length, 'fichier')}…`);
    try { cands = await collectCandidates(files, 'kcm'); } finally { busy.end(); }
    const usable = cands.filter(c => c.kind !== 'other');
    if (!usable.length) { showToast(`Collecte ${machine} : aucun fichier Trace ou History reconnu.`, true); return null; }
    usable.forEach(c => { c.tube = machine; c.tubeFrom = 'collecte'; c.upload = true; });
    const drive = droitDriveKcm();
    const horloge = mesurerHorloge(files, usable, machine);
    const b = await commitCandidates(usable, drive);
    if (b && horloge) b.horloge = { minutes: horloge.minutes, verdict: horloge.verdict, texte: horloge.texte };
    if (GASBridge.isGasEnv() && !drive) showToast('Lecture seule : les fichiers collectés sont affichés mais pas enregistrés dans Drive.', true);
    return b;
}
