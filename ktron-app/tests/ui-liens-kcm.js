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
    '/Log/Trace/20250318/071914_LWF': TRACE_TXT.replace(/2025-03-14/g, '2025-03-18'),
    '/Log/Trace/20261013/073056_LWF': TRACE_TXT.replace(/2025-03-14/g, '2026-10-13'),
    '/Log/Trace/20261117/101010_LWF': TRACE_TXT.replace(/2025-03-14/g, '2026-11-17'),
  };
  const li = (t, b) => `<li><a href="#"><img src="/Pictures/file.png" alt="">${b ? `<b>${t}</b>` : t}</a></li>`;
  const page = `<!doctype html><html><head><link rel="stylesheet" href="/CSS/style.css"><script src="/JS/tree.js"></script></head><body>
    <nav>KCM-III <a href="index.cgi">Home</a> <a href="dir.cgi">List Directory</a> <a href="about.cgi">About</a></nav>
    <h1>SD Card File Directory</h1>
    <ul class="arbre">
      <li><a href="#" class="dossier">CSS</a></li>
      <li><a href="#" class="dossier" onclick="this.nextElementSibling.style.display='block';return false">Log</a>
        <ul style="display:none">
          ${li('History_20261016T131045.txt')}${li('History_20250124T192909.txt', true)}${li('KGR_BuiltIn.txt')}
          <li><a href="#" class="dossier" onclick="this.nextElementSibling.style.display='block';return false">Trace</a>
            <ul style="display:none">
              <li><a href="#" class="dossier">20250318</a><ul>${li('071914_LWF', true)}</ul></li>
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
    if (u === '/dir.cgi') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(opts.page || page); }
    if (/^\/(CSS|JS|Pictures)\//.test(u)) { res.writeHead(200); return res.end(''); }
    if (!opts.sansFichiers && fichiers[u] != null) { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(fichiers[u]); }
    res.writeHead(404, { 'content-type': 'text/html' }); res.end('<html>404</html>');
  });
  srv.fichiers = fichiers; srv.log = log;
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
      check('Collecte : KGR_BuiltIn.txt ignoré', !reqs.some(r => /KGR/.test(r)), reqs);
      check('Collecte : aucune question posée (machine donnée par l\'app)', dlg.length === 0, dlg);
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter(c => c.fn === 'uploadFileToTube').length >= 5));
      const e05 = env.drive.findFolderByPath(['KTRON_KCM_III_Parc', 'E05']);
      const vivants = () => { const all = []; const walk = id => env.drive.listChildren(id).forEach(r => { if (r.trashed) return; if (r.type === 'folder') walk(r.id); else all.push(r.name); }); walk(e05.id); return all.sort(); };
      check('Collecte : 5 fichiers rangés dans le dossier Drive de E05', vivants().length === 5, vivants());
      const bandeau = await k.evaluate(() => [...document.querySelectorAll('div')].map(d => d.textContent).find(t => /^K-Tron Diag/.test(t)) || '');
      check('Collecte : bilan affiché dans la page du KCM', /5 fichier\(s\) envoyé\(s\).*E05/.test(bandeau), bandeau);

      // Deuxième passage : seuls les fichiers en gras et les plus récents sont repris ; rien de nouveau dans Drive
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      const avant2 = srv.log.length, appels2 = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appels2 && c.fn === 'uploadFileToTube').length >= 4));
      const reqs2 = srv.log.slice(avant2).filter(r => /^\/Log\//.test(r)).sort();
      check('2e passage : seulement les fichiers en cours d\'écriture et les plus récents', JSON.stringify(reqs2) === JSON.stringify(['/Log/History_20250124T192909.txt', '/Log/History_20261016T131045.txt', '/Log/Trace/20250318/071914_LWF', '/Log/Trace/20261117/101010_LWF']), reqs2);
      const st2 = C.logs.serverCalls.slice(appels2).filter(c => c.fn === 'uploadFileToTube').map(c => c.status);
      check('2e passage : doublons écartés par le serveur', st2.length === 4 && st2.every(x => x === 'duplicate'), st2);
      check('2e passage : toujours 5 fichiers dans Drive', vivants().length === 5, vivants());

      // Troisième passage : le History en cours d'écriture a grossi -> remplacé sous le même nom
      srv.fichiers['/Log/History_20250124T192909.txt'] += '\n' + HIST_TXT.split('\n').slice(20, 40).join('\n');
      await attendre(k, () => k.evaluate(() => !window.__ktronCollecte));
      const appels3 = C.logs.serverCalls.length;
      await k.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await attendre(q, () => Promise.resolve(C.logs.serverCalls.filter((c, i) => i >= appels3 && c.fn === 'uploadFileToTube').length >= 4));
      const st3 = C.logs.serverCalls.slice(appels3).filter(c => c.fn === 'uploadFileToTube').map(c => c.status).sort();
      check('3e passage : fichier qui a grossi mis à jour, sans copie', st3.join() === 'duplicate,duplicate,duplicate,updated' && vivants().length === 5, { st3, vivants: vivants() });

      // Favori lancé dans l'app elle-même : message clair, rien d'autre
      const dlgApp = [];
      q.on('dialog', d => { dlgApp.push(d.message()); d.accept(); });
      await q.evaluate(decodeURIComponent(code2.slice('javascript:'.length)));
      await q.waitForTimeout(200);
      check('Favori lancé dans l\'app : explique de passer par Collecter', dlgApp.length === 1 && /pas dans K-Tron Diag/.test(dlgApp[0]) && /Collecter/.test(dlgApp[0]), dlgApp);
      errors.push(...C.logs.pageerror);
      await C.context.close();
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
      check('ZIP importé : 5 fichiers reconnus et rangés dans E05 (dossier E05/ du ZIP)', zinfo.n === 5 || (zinfo.pend.length === 5 && zinfo.pend.every(x => x.startsWith('E05/'))), zinfo);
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
