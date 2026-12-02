// =====================================================================
// LIENS VERS L'INTERFACE WEB DE CHAQUE KCM (réseau local de l'usine)
// ---------------------------------------------------------------------
// - un lien par machine (ex. http://192.168.1.20/dir.cgi), commun à tous les utilisateurs
//   sous Apps Script (propriété KCM_LINKS), sur l'appareil en mode local ;
// - bouton « Interface KCM » dans la barre du haut et le menu latéral ;
// - favori « Récupérer les fichiers KCM » : exécuté sur la page du KCM (même origine), il télécharge
//   les derniers Trace / History en les préfixant par la machine (E05__Trace_…), que l'import reconnaît.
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
        </tr>`;
    }).join('');
    $('btn-kcm-save').disabled = !modif;
    $('kcm-droits').textContent = !GASBridge.isGasEnv() ? 'Adresses enregistrées sur cet appareil.'
        : modif ? 'Adresses communes à tous les utilisateurs de l\'app.' : 'Lecture seule : seuls les comptes Éditeur du dossier du parc peuvent modifier les adresses.';
    majFavoriKcm();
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
        showToast(`${nb(Object.keys(saisies).length, 'adresse enregistrée', 'adresses enregistrées')}.`);
    } catch (e) { showToast(e.message, true); }
    finally { btn.disabled = !peutModifierLiens(); }
}

// ---------------------------------------------------------------------
// Favori (bookmarklet) exécuté sur la page du KCM
// ---------------------------------------------------------------------
// Pas de commentaire // dans cette fonction : son texte devient le code du favori.
function favoriKcmSource(M, SN) {
    var own = function (o, k) { return k && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : ''; };
    var docs = [document];
    for (var i = 0; i < window.frames.length; i++) { try { if (window.frames[i].document) docs.push(window.frames[i].document); } catch (e) { } }
    var texte = docs.map(function (d) { return d.body ? d.body.innerText : ''; }).join('\n');
    var sn = (texte.match(/Serial\s*-?\s*number\s*[:\t ]\s*([A-Za-z0-9\-]{4,})/i) || [])[1] || '';
    var id = prompt('Machine de ce KCM (E01 à E16, E21 à E32)' + (sn ? ' - n° de série ' + sn : ''), own(M, location.host) || own(SN, sn) || '');
    if (!id) return;
    var n0 = String(id).trim().toUpperCase().replace(/^E/, '');
    var num = parseInt(n0, 10);
    if (!/^\d{1,2}$/.test(n0) || !((num >= 1 && num <= 16) || (num >= 21 && num <= 32))) { alert('Machine inconnue : ' + id); return; }
    id = 'E' + (num < 10 ? '0' : '') + num;
    var RX = /((?:trace|history)[^\/\\?#&=<>"]*?\.(?:txt|csv))/i, vus = {}, fichiers = [];
    docs.forEach(function (d) {
        Array.prototype.forEach.call(d.querySelectorAll('a[href]'), function (a) {
            var h = a.href; try { h = decodeURIComponent(h); } catch (e) { }
            var m = h.match(RX) || String(a.textContent || '').match(RX);
            if (m && !vus[a.href]) { vus[a.href] = 1; fichiers.push({ url: a.href, nom: m[1].split('/').pop() }); }
        });
    });
    if (!fichiers.length) { alert('Aucun lien vers un fichier Trace ou History sur cette page. Ouvrez la liste des fichiers du KCM (dir.cgi) puis relancez le favori.'); return; }
    var cle = function (f) { var m = f.nom.match(/(\d{8})[T_-]?(\d{6})?/); return m ? m[1] + 'T' + (m[2] || '000000') : ''; };
    fichiers.sort(function (a, b) { return cle(b).localeCompare(cle(a)) || a.nom.localeCompare(b.nom); });
    var n = parseInt(prompt(fichiers.length + ' fichiers Trace / History trouvés pour ' + id + '. Combien des plus récents télécharger ?', Math.min(fichiers.length, 10)), 10);
    if (!(n > 0)) return;
    var liste = fichiers.slice(0, n), ok = 0, ko = [];
    if (liste.length > 1) alert('Si le navigateur demande l\'autorisation de télécharger plusieurs fichiers, cliquez sur Autoriser.');
    var suivant = function (i) {
        if (i >= liste.length) {
            alert((ok === 0 ? 'Aucun téléchargement lancé' : ok === 1 ? '1 téléchargement lancé' : ok + ' téléchargements lancés') + (ko.length ? ', échec : ' + ko.join(', ') : '') + '.\nVérifiez qu\'ils sont bien dans Téléchargements, puis dans K-Tron Diag : Importer des fichiers, puis choisir dans Téléchargements les fichiers qui commencent par ' + id + '__');
            return;
        }
        var f = liste[i];
        fetch(f.url, { credentials: 'include' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (b) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(b); a.download = id + '__' + f.nom;
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
            ok++;
        }).catch(function () { ko.push(f.nom); }).then(function () { setTimeout(function () { suivant(i + 1); }, 400); });
    };
    suivant(0);
}

/** Code du favori, avec la correspondance adresse -> machine et n° de série -> machine connue de l'app. */
function codeFavoriKcm() {
    const M = {}, L = liensKcm();
    Object.keys(L).forEach(id => { try { M[new URL(L[id]).host] = id; } catch (e) { /* adresse invalide ignorée */ } });
    const SN = Object.assign({}, app.snMap || {});
    return 'javascript:' + encodeURIComponent('(' + favoriKcmSource.toString() + ')(' + JSON.stringify(M) + ',' + JSON.stringify(SN) + ');void 0');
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
