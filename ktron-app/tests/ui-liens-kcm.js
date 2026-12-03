/**
 * tests/ui-liens-kcm.js - Liens vers l'interface web des KCM et favori de récupération des fichiers.
 *   NODE_PATH=$(npm root -g) node tests/ui-liens-kcm.js
 * Le favori est essayé contre une fausse page KCM (dir.cgi + texte « About ») servie en http local :
 * le format réel de dir.cgi n'est pas connu, ce test vérifie la logique, pas la compatibilité.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createGasEnv } = require('./gas-mock');
const { openSession } = require('./gas-e2e');
let ko = 0;
function check(name, cond, detail) {
  if (!cond) ko++;
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (!cond && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''));
}
const HTML = 'file://' + path.join(__dirname, '..', 'src', 'index.html');

// Fausse page « List Directory » d'un KCM-III, reprise des captures réelles : arborescence en listes imbriquées,
// liens href="#" sans adresse, fichiers servis depuis la racine de la carte SD (dossiers CSS, JS… à la racine),
// Trace/AAAAMMJJ/HHMMSS_LWF sans extension, fichier en cours d'écriture en gras, un dossier chargé au clic.
const TRACE_TXT = fs.readFileSync(path.join(__dirname, '..', 'samples', 'Trace_20250314T091500_LWF.txt'), 'latin1');
const HIST_TXT = fs.readFileSync(path.join(__dirname, '..', 'samples', 'History_20250310T061200.txt'), 'latin1');
function fauxKcm(opts) {
  opts = opts || {};
  const fichiers = {
    '/Log/History_20261016T131045.txt': HIST_TXT,
    '/Log/History_20250124T192909.txt': HIST_TXT.split('\n').slice(0, 20).join('\n'),
    '/Log/KGR_BuiltIn.txt': 'KCM Modbus/TCP protocl\nPLC_CHAN 9600 RTU 8 NO_PARITY 1STOPBIT MSBYTE_FIRST\nMBTCP 192.168.0.80 255.255.255.0 192.168.0.1\nHREG\n40001 0 2 7 0 0 F:0 Massflow\n',
    '/Log/LWF_Settings.json': JSON.stringify({ FeederName: { Value: ['TEST_FDR'] }, ScaleSpan: { Value: ['1.0002'] }, TareWeight: { Value: ['5.25'] }, IP: { Value: ['3232235600'] }, RefillLevelMin: { Value: ['2.5'] }, RefillLevelMax: { Value: ['8.5'] } }, null, 4),
    '/Log/Trace/20250318/071914_LWF': TRACE_TXT.replace(/2025-03-14/g, '2025-03-18'),
    '/Log/Trace/20261013/073056_LWF': TRACE_TXT.replace(/2025-03-14/g, '2026-10-13'),
    '/Log/Trace/20261117/101010_LWF': TRACE_TXT.replace(/2025-03-14/g, '2026-11-17'),
  };
  const gras = new Set(['History_20250124T192909.txt', '071914_LWF']);
  const li = (t) => `<li><a href="#"><img src="/Pictures/file.png" alt="">${gras.has(t) ? `<b>${t}</b>` : t}</a></li>`;
  const pageDe = () => `<!doctype html><html><head><link rel="stylesheet" href="/CSS/style.css"><script src="/JS/tree.js"></script></head><body>
    <nav>KCM-III <a href="index.cgi">Home</a> <a href="dir.cgi">List Directory</a> <a href="about.cgi">About</a></nav>
    <h1>SD Card File Directory</h1>
    <ul class="arbre">
      <li><a href="#" class="dossier">CSS</a></li>
      <li><a href="#" class="dossier" onclick="this.nextElementSibling.style.display='block';return false">Log</a>
        <ul style="display:none">
          ${li('History_20261016T131045.txt')}${li('History_20250124T192909.txt')}${li('KGR_BuiltIn.txt')}${li('LWF_Settings.json')}
          <li><a href="#" class="dossier" onclick="this.nextElementSibling.style.display='block';return false">Trace</a>
            <ul style="display:none">
              <li><a href="#" class="dossier">20250318</a><ul>${li('071914_LWF')}</ul></li>
              <li><a href="#" class="dossier">20261013</a><ul style="display:none">${li('073056_LWF')}</ul></li>
              <li><a href="#" class="dossier" id="paresseux" onclick="charger(this);return false">20261117</a></li>
            </ul></li>
        </ul></li>
      <li><a href="#" class="dossier">Settings</a></li>
    </ul>
    <script>function charger(a){fetch('dir.cgi?path=Log/Trace/20261117').then(r=>r.text()).then(t=>{var u=document.createElement('ul');u.innerHTML=t;a.parentNode.appendChild(u);});}</script>
    </body></html>`;
  const log = [];
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    log.push(req.url);
    if (u === '/dir.cgi' && /path=/.test(req.url)) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(li('101010_LWF')); }
    if (u === '/dir.cgi') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(opts.page || pageDe()); }
    if (/^\/(CSS|JS|Pictures)\//.test(u)) { res.writeHead(200); return res.end(''); }
    if (!opts.sansFichiers && fichiers[u] != null) { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(fichiers[u]); }
    res.writeHead(404, { 'content-type': 'text/html' }); res.end('<html>404</html>');
  });
  srv.fichiers = fichiers; srv.log = log; srv.gras = gras;
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}
const attendre = async (page, f, ms) => { for (let i = 0; i < (ms || 15000) / 150; i++) { if (await f()) return true; await page.waitForTimeout(150); } return false; };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const srv = await fauxKcm();
  const host = '127.0.0.1:' + srv.address().port;
  try {
    // [A] Apps Script : enregistrement commun, validation, bouton
    const env = createGasEnv({ userEmail: 'chef@exemple.fr' });
    env.call('getAppConfig'); env.call('initFleetFolders');
    const A = await openSession(browser, env, 'admin');
    const p = A.page;
    let e = await p.evaluate(() => ({ href: document.getElementById('btn-kcm').getAttribute('href'), sans: document.getElementById('btn-kcm').classList.contains('sans-lien') }));
    check('Sans adresse : bouton grisé, href #', e.href === '#' && e.sans, e);
    await p.click('#btn-kcm');
    check('Clic sans adresse : ouvre la saisie sur la machine active', await p.evaluate(() => !document.getElementById('kcm-modal').hidden && document.activeElement.dataset.id === app.activeMachineId));
    await p.fill('#kcm-tbody input[data-id="E01"]', '192.168.1.20');
    await p.fill('#kcm-tbody input[data-id="E05"]', 'javascript:alert(1)');
    await p.click('#btn-kcm-save'); await p.waitForTimeout(300);
    check('Adresse invalide : rien enregistré', !env.props.KCM_LINKS);
    await p.fill('#kcm-tbody input[data-id="E05"]', `http://${host}/dir.cgi#`);
    await p.click('#btn-kcm-save'); await p.waitForTimeout(300);
    const stored = JSON.parse(env.props.KCM_LINKS || '{}');
    check('Adresses enregistrées côté serveur (normalisées)', stored.E01 === 'http://192.168.1.20/dir.cgi' && stored.E05 === `http://${host}/dir.cgi#`, stored);
    e = await p.evaluate(() => ({ href: document.getElementById('btn-kcm').href, target: document.getElementById('btn-kcm').target, rel: document.getElementById('btn-kcm').rel, ctx: document.getElementById('ctx-kcm').textContent }));
    check('Bouton : lien E01 en nouvel onglet, noopener', e.href === 'http://192.168.1.20/dir.cgi' && e.target === '_blank' && /noopener/.test(e.rel), e);
    check('Menu latéral : lien affiché', /Interface web du KCM/.test(e.ctx), e.ctx);
    await p.evaluate(() => selectMachine('E02'));
    check('Changement de machine : bouton suit (E02 sans adresse)', await p.evaluate(() => document.getElementById('btn-kcm').getAttribute('href') === '#'));
    const code = await p.evaluate(() => { app.snMap['212XXXXXX505'] = 'E05'; return codeFavoriKcm(); });
    check('Favori : code javascript: généré', code.startsWith('javascript:') && code.length < 60000, code.length);
    errors.push(...A.logs.pageerror);
    await A.context.close();

    // [B] Lecteur : saisie désactivée
    env.setUser('lecteur@exemple.fr'); env.drive.access.set('lecteur@exemple.fr', 'VIEW');
    const L = await openSession(browser, env, 'lecteur');
    await L.page.evaluate(() => ouvrirLiensKcm());
    e = await L.page.evaluate(() => ({ dis: [...document.querySelectorAll('#kcm-tbody input')].every(i => i.disabled), btn: document.getElementById('btn-kcm-save').disabled, lien: document.getElementById('btn-kcm').href }));
    check('Lecteur : voit les liens, ne peut pas les modifier', e.dis && e.btn && e.lien === 'http://192.168.1.20/dir.cgi', e);
    check('Lecteur : setKcmLinks refusé côté serveur', (() => { try { env.call('setKcmLinks', [{ E02: '1.2.3.4' }]); return false; } catch (x) { return /Lecture seule/.test(x.message); } })());
    errors.push(...L.logs.pageerror);
    await L.context.close();

    // [C] Collecte depuis l'app : « Collecter » ouvre la page du KCM, le favori y est lancé, les fichiers arrivent dans Drive
    {
      env.setUser('chef@exemple.fr');
      const C = await openSession(browser, env, 'collecte');
      const q = C.page;
      const code2 = await q.evaluate(() => codeFavoriKcm());
      const dlg = [];
      const pop = q.waitForEvent('popup');
      await q.evaluate(() => collecterDepuisKcm('E05'));
      const k = await pop;
      k.on('dialog', d => { dlg.push({ type: d.type(), msg: d.message() }); d.accept(); });
      k.on('pageerror', x => errors.push('[kcm] ' + x.message));
      await k.waitForLoadState('load');
      const avant = srv.log.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      const arrive = await attendre(q, () => q.evaluate(() => app.fleet.E05.traces.length === 3 && app.fleet.E05.histories.length === 2 && !busy.depth));
      const noms = await q.evaluate(() => [...app.fleet.E05.traces, ...app.fleet.E05.histories].map(f => f.name).sort());
      check('Collecte : 3 traces et 2 History reçus par l\'app pour E05', arrive, noms);
      check('Collecte : traces nommées comme un téléchargement manuel (Trace_AAAAMMJJTHHMMSS_LWF.txt)', JSON.stringify(noms) === JSON.stringify(['History_20250124T192909.txt', 'History_20261016T131045.txt', 'Trace_20250318T071914_LWF.txt', 'Trace_20261013T073056_LWF.txt', 'Trace_20261117T101010_LWF.txt']), noms);
      const reqs = srv.log.slice(avant);
      check('Collecte : dossier chargé au clic ouvert par le favori', reqs.some(r => /dir\.cgi\?path=Log\/Trace\/20261117/.test(r)), reqs);
      check('Collecte : KGR_BuiltIn.txt récupéré', reqs.includes('/Log/KGR_BuiltIn.txt'), reqs);
      check('Collecte : LWF_Settings.json récupéré', reqs.includes('/Log/LWF_Settings.json'), reqs);
      await attendre(q, () => q.evaluate(() => app.fleet.E05.reglages.length === 1 && !!app.fleet.E05.reglages[0].parsed));
      const rg = await q.evaluate(() => { const c = app.fleet.E05.reglages[0]; return c && c.parsed ? { nom: c.parsed.valeurs.FeederName, ip: c.parsed.valeurs.IP } : null; });
      check('Collecte : réglages du doseur intégrés à E05 (IP convertie)', rg && rg.nom === 'TEST_FDR' && rg.ip === '192.168.0.80', rg);
      await attendre(q, () => q.evaluate(() => app.fleet.E05.configs.length === 1 && !!app.fleet.E05.configs[0].parsed));
      const cfg = await q.evaluate(() => { const c = app.fleet.E05.configs[0]; return c && c.parsed ? { n: c.parsed.registres.length, ip: c.parsed.mbtcp.ip, drive: !!c.driveId } : null; });
      check('Collecte : configuration Modbus intégrée à E05', cfg && cfg.n === 1 && cfg.ip === '192.168.0.80', cfg);
      check('Collecte : aucune question posée (machine donnée par l\'app)', dlg.length === 0, dlg);
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').length >= 7));
      const e05 = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E05']);
      const vivants = () => { const all = []; const walk = id => env.drive.listChildren(id).forEach(r => { if (r.trashed) return; if (r.type === 'folder') walk(r.id); else all.push(r.name); }); walk(e05.id); return all.sort(); };
      check('Collecte : 7 fichiers rangés dans le dossier Drive de E05 (dont Config/KGR_BuiltIn.txt et Config/LWF_Settings.json)', vivants().length === 7 && vivants().includes('KGR_BuiltIn.txt') && vivants().includes('LWF_Settings.json'), vivants());
      const bandeau = await k.evaluate(() => [...document.querySelectorAll('div')].map(d => d.textContent).find(t => /^K-Tron Diag/.test(t)) || '');
      check('Collecte : bilan Drive affiché dans la page du KCM', /Drive \(E05\) : 7 enregistré/.test(bandeau), bandeau);

      // Deuxième passage : seuls les fichiers en gras et les plus récents sont repris ; rien de nouveau dans Drive
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      const avant2 = srv.log.length, appels2 = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appels2 && c.fn === 'uploadFileToTube').length >= 6));
      const reqs2 = srv.log.slice(avant2).filter(r => /^\/Log\//.test(r)).sort();
      check('2e passage : seulement les fichiers en cours d\'écriture et les plus récents', JSON.stringify(reqs2) === JSON.stringify(['/Log/History_20250124T192909.txt', '/Log/History_20261016T131045.txt', '/Log/KGR_BuiltIn.txt', '/Log/LWF_Settings.json', '/Log/Trace/20250318/071914_LWF', '/Log/Trace/20261117/101010_LWF']), reqs2);
      const st2 = C.logs.serverCalls.slice(appels2).filter(c => c.fn === 'uploadFileToTube').map(c => c.status);
      check('2e passage : doublons écartés par le serveur', st2.length === 6 && st2.every(x => x === 'duplicate'), st2);
      check('2e passage : toujours 7 fichiers dans Drive', vivants().length === 7, vivants());

      // Troisième passage : le History en cours d'écriture a grossi -> remplacé sous le même nom
      srv.fichiers['/Log/History_20250124T192909.txt'] += '\n' + HIST_TXT.split('\n').slice(20, 40).join('\n');
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      const appels3 = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appels3 && c.fn === 'uploadFileToTube').length >= 6));
      const st3 = C.logs.serverCalls.slice(appels3).filter(c => c.fn === 'uploadFileToTube').map(c => c.status).sort();
      check('3e passage : fichier qui a grossi mis à jour, sans copie', st3.join() === 'duplicate,duplicate,duplicate,duplicate,duplicate,updated' && vivants().length === 7, { st3, vivants: vivants() });

      // Quatrième passage : le History et la trace ne sont plus en gras (terminés) ; le History a encore grossi
      // entre-temps : repris une dernière fois (liste « à revoir » de l'app), puis plus jamais
      srv.gras.clear();
      srv.fichiers['/Log/History_20250124T192909.txt'] += '\n' + HIST_TXT.split('\n').slice(40, 60).join('\n');
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      await k.reload(); await k.waitForLoadState('load');
      let avantN = srv.log.length, appelsN = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appelsN && c.fn === 'uploadFileToTube').length >= 6));
      const reqs4 = srv.log.slice(avantN).filter(r => /^\/Log\//.test(r)).sort();
      const st4 = C.logs.serverCalls.slice(appelsN).filter(c => c.fn === 'uploadFileToTube').map(c => c.status).sort();
      check('4e passage : fichiers terminés depuis la collecte précédente repris (fin d\'écriture récupérée)', reqs4.includes('/Log/History_20250124T192909.txt') && reqs4.includes('/Log/Trace/20250318/071914_LWF') && st4.includes('updated'), { reqs4, st4 });
      // Bilan Drive reçu : l'app a fini d'enregistrer et mis à jour sa liste « à revoir »
      await attendre(k, () => k.evaluate(() => /Drive \(E05\) : 0 enregistré\(s\), 1 mis à jour/.test([...document.querySelectorAll('div')].map(d => d.textContent).filter(t => /^K-Tron Diag/.test(t)).pop() || '')));
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      avantN = srv.log.length; appelsN = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appelsN && c.fn === 'uploadFileToTube').length >= 4));
      const reqs5 = srv.log.slice(avantN).filter(r => /^\/Log\//.test(r)).sort();
      check('5e passage : plus que les fichiers les plus récents', JSON.stringify(reqs5) === JSON.stringify(['/Log/History_20261016T131045.txt', '/Log/KGR_BuiltIn.txt', '/Log/LWF_Settings.json', '/Log/Trace/20261117/101010_LWF']), reqs5);
      check('Drive : toujours 7 fichiers après 5 collectes', vivants().length === 7, vivants());

      // « Collecter » à nouveau pour une machine dont la page est déjà ouverte : pas de rechargement, onglet remis devant
      let popups = 0; const surPop = () => popups++; q.on('popup', surPop);
      await q.evaluate(() => { window.__toasts = []; const o = showToast; window.showToast = (m, e) => { window.__toasts.push(m); o(m, e); }; collecterDepuisKcm('E05'); });
      await q.waitForTimeout(400);
      q.off('popup', surPop);
      const toast = await q.evaluate(() => window.__toasts.join(' | '));
      check('Collecter de nouveau : page du KCM déjà ouverte réutilisée', popups === 0 && /déjà ouverte/.test(toast), { popups, toast });

      // Enregistrement Drive en échec côté app : le favori reçoit quand même un bilan et télécharge un ZIP de secours
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      await q.evaluate(() => { window.importerCollecte = async () => { throw new Error('panne simulée'); }; });
      const dlPanne = k.waitForEvent('download', { timeout: 20000 }).catch(() => null);
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      const zPanne = await dlPanne;
      await attendre(k, () => k.evaluate(() => /enregistrement impossible/.test([...document.querySelectorAll('div')].map(d => d.textContent).filter(t => /^K-Tron Diag/.test(t)).pop() || '')));
      const bPanne = await k.evaluate(() => [...document.querySelectorAll('div')].map(d => d.textContent).filter(t => /^K-Tron Diag/.test(t)).pop() || '');
      check('Échec d\'enregistrement dans l\'app : bilan affiché et ZIP de secours', !!zPanne && /\.zip$/.test(zPanne.suggestedFilename()) && /panne simulée/.test(bPanne), { zip: zPanne && zPanne.suggestedFilename(), bPanne });

      // Adresse du KCM corrigée alors que l'onglet est encore ouvert sur l'ancienne : l'onglet est redirigé
      const nouvelle = `http://localhost:${srv.address().port}/dir.cgi`;
      await q.evaluate(u => { app.config.kcmLinks = Object.assign({}, app.config.kcmLinks, { E05: u }); collecterDepuisKcm('E05'); }, nouvelle);
      await attendre(q, async () => k.url().startsWith('http://localhost:'));
      check('Adresse corrigée : l\'onglet KCM déjà ouvert va à la nouvelle adresse', k.url() === nouvelle, k.url());

      // Favori lancé dans l'app elle-même : message clair, rien d'autre
      const dlgApp = [];
      q.on('dialog', d => { dlgApp.push(d.message()); d.accept(); });
      await q.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await q.waitForTimeout(200);
      check('Favori lancé dans l\'app : explique de passer par Collecter', dlgApp.length === 1 && /pas dans K-Tron Diag/.test(dlgApp[0]) && /Collecter/.test(dlgApp[0]), dlgApp);
      errors.push(...C.logs.pageerror);
      await C.context.close();
    }

    // [E] Page appelante qui n'est pas l'app (pas le bon jeton) : rien ne lui est envoyé, l'utilisateur est prévenu
    {
      const ctx = await browser.newContext({ acceptDownloads: true });
      const pirate = await ctx.newPage();
      await pirate.goto(`http://localhost:${srv.address().port}/autre`);
      await pirate.evaluate(() => { window.recus = []; window.addEventListener('message', ev => { window.recus.push(ev.data && ev.data.type); if (ev.data && ev.data.type === 'ktron-kcm-bonjour') ev.source.postMessage({ type: 'ktron-kcm-contexte', machine: 'E05', connus: {}, jeton: 'faux' }, '*'); }); });
      const popP = pirate.waitForEvent('popup');
      await pirate.evaluate(u => { window.fen = window.open(u); }, `http://${host}/dir.cgi`);
      const kp = await popP; await kp.waitForLoadState('load');
      const dp = []; kp.on('dialog', x => { dp.push(x.message()); x.accept(); });
      const dlp = kp.waitForEvent('download');
      await kp.evaluate(decodeURIComponent(code.slice('javascript:'.length)));
      const zz = await dlp;
      const recus = await pirate.evaluate(() => window.recus);
      check('Fausse page appelante : aucun fichier ne lui est envoyé', !recus.includes('ktron-kcm-fichiers'), recus);
      check('Fausse page appelante : favori périmé signalé, ZIP à la place', dp.some(m => /périmé/.test(m)) && /\.zip$/.test(zz.suggestedFilename()), { dp, zip: zz.suggestedFilename() });
      await ctx.close();
    }

    // [F] Compte lecteur : les fichiers sont affichés mais pas enregistrés ; le favori le dit et télécharge un ZIP
    {
      env.setUser('lecteur@exemple.fr');
      const R = await openSession(browser, env, 'lecteur-collecte');
      const code3 = await R.page.evaluate(() => codeFavoriKcm());
      const popR = R.page.waitForEvent('popup');
      await R.page.evaluate(() => collecterDepuisKcm('E05'));
      const kr = await popR; await kr.waitForLoadState('load');
      kr.on('dialog', x => x.accept());
      const dlr = kr.waitForEvent('download');
      await kr.evaluate(decodeURIComponent(code3.slice('javascript:'.length)));
      const zr = await dlr;
      await attendre(kr, () => kr.evaluate(() => !window.__ktronCollecte));
      const bandeauR = await kr.evaluate(() => [...document.querySelectorAll('div')].map(d => d.textContent).find(t => /^K-Tron Diag/.test(t)) || '');
      check('Lecteur : favori annonce « NON enregistrés » et fournit un ZIP', /NON enregistrés/.test(bandeauR) && /\.zip$/.test(zr.suggestedFilename()), bandeauR);
      check('Lecteur : aucun envoi vers Drive', !R.logs.serverCalls.some(c => c.fn === 'uploadFileToTube'));
      await R.page.waitForTimeout(800);
      const ar = await R.page.evaluate(h => fichiersARevoir('http://' + h), host);
      check('Lecteur : fichiers en cours d\'écriture notés à revoir (repris une fois terminés)', Object.keys(ar).length >= 2, ar);
      // Lecteur : un fichier noté « à revoir » (version tronquée dans Drive) reste à revoir même reçu terminé, faute d'enregistrement
      await R.page.evaluate(h => noterARevoir(['http://' + h, 'E05'], [{ nom: 'Trace_20250318T071914_LWF.txt', ouvert: true }]), host);
      await attendre(kr, () => kr.evaluate(() => !window.__ktronCollecte));
      await kr.reload(); await kr.waitForLoadState('load');
      const dlr2 = kr.waitForEvent('download');
      await kr.evaluate(decodeURIComponent(code3.slice('javascript:'.length)));
      await dlr2;
      await R.page.waitForTimeout(800);
      const ar2 = await R.page.evaluate(h => ({ o: fichiersARevoir('http://' + h), m: fichiersARevoir('E05') }), host);
      check('Lecteur : « à revoir » jamais vidé sans enregistrement Drive', !!ar2.o['Trace_20250318T071914_LWF.txt'] && !!ar2.m['Trace_20250318T071914_LWF.txt'], ar2);
      errors.push(...R.logs.pageerror);
      await R.context.close();
      env.setUser('chef@exemple.fr');
    }

    // [D] Page du KCM ouverte à la main : un seul ZIP, importable tel quel
    {
      const ctx = await browser.newContext({ acceptDownloads: true });
      const k = await ctx.newPage();
      const d = [];
      k.on('dialog', x => { d.push({ type: x.type(), msg: x.message() }); x.accept(); });
      k.on('pageerror', x => errors.push('[kcm2] ' + x.message));
      await k.goto(`http://${host}/dir.cgi#`);
      const dl = k.waitForEvent('download');
      await k.evaluate(decodeURIComponent(code.slice('javascript:'.length)));
      const z = await dl;
      check('Sans l\'app : un ZIP au nom de la machine (adresse connue)', /^E05_KCM_\d{8}-\d{4}\.zip$/.test(z.suggestedFilename()), z.suggestedFilename());
      check('Sans l\'app : aucune question (machine trouvée par l\'adresse)', !d.some(x => x.type === 'prompt'), d);
      const zp = path.join(__dirname, 'ui-tmp', z.suggestedFilename());
      fs.mkdirSync(path.dirname(zp), { recursive: true });
      await z.saveAs(zp);
      const env2 = createGasEnv({ userEmail: 'chef@exemple.fr' });
      env2.call('getAppConfig'); env2.call('initFleetFolders');
      const I = await openSession(browser, env2, 'zip');
      await I.page.setInputFiles('#input-files', [zp]);
      await attendre(I.page, () => I.page.evaluate(() => app.fleet.E05.traces.length + app.fleet.E05.histories.length === 5 || !document.getElementById('upload-modal').hidden));
      const zinfo = await I.page.evaluate(() => ({ pend: (app.pending || []).map(c => c.tube + '/' + c.name), n: app.fleet.E05.traces.length + app.fleet.E05.histories.length }));
      check('ZIP importé : 7 fichiers reconnus (dont KGR_BuiltIn et LWF_Settings) et rangés dans E05 (dossier E05/ du ZIP)', zinfo.n === 5 || (zinfo.pend.length === 7 && zinfo.pend.every(x => x.startsWith('E05/'))), zinfo);
      errors.push(...I.logs.pageerror);
      await I.context.close();

      // Page où les fichiers ne se téléchargent pas : fichier de diagnostic
      const srv2 = await fauxKcm({ sansFichiers: true });
      const k2 = await ctx.newPage();
      const d2 = [];
      k2.on('dialog', x => { d2.push({ type: x.type(), msg: x.message() }); x.accept(x.type() === 'prompt' ? 'E07' : undefined); });
      await k2.goto(`http://127.0.0.1:${srv2.address().port}/dir.cgi`);
      const dl2 = k2.waitForEvent('download');
      await k2.evaluate(decodeURIComponent(code.slice('javascript:'.length)));
      const diag = await dl2;
      const dp = path.join(__dirname, 'ui-tmp', 'kcm-diagnostic.txt'); await diag.saveAs(dp);
      const txt = fs.readFileSync(dp, 'utf8');
      check('Échec de téléchargement : kcm-diagnostic.txt avec les essais et le code de la page', diag.suggestedFilename() === 'kcm-diagnostic.txt' && /--- Essais ---/.test(txt) && /404 http/.test(txt) && /SD Card File Directory/.test(txt), txt.slice(0, 300));
      check('Échec de téléchargement : l\'utilisateur est prévenu', d2.some(x => x.type === 'alert' && /kcm-diagnostic\.txt/.test(x.msg)), d2);
      srv2.close();
      await ctx.close();
    }
  } finally { await browser.close(); srv.close(); }
  check('Aucune erreur JavaScript', errors.length === 0, errors);
  console.log(ko ? `\n${ko} échec(s)` : '\nLiens KCM OK.');
  process.exit(ko ? 1 : 0);
})();
