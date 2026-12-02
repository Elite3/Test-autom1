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

function fauxKcm() {
  const page = `<!doctype html><html><body><h1>Directory</h1>
    <table><tr><td>Feedername</td><td>2124XXX05</td></tr><tr><td>Serialnumber</td><td>212XXXXXX505</td></tr><tr><td>SW-Version</td><td>V1.3</td></tr></table>
    <a href="/files/Trace_20260110_LWF.txt">Trace_20260110_LWF.txt</a>
    <a href="/files/Trace_20260112_LWF.txt">Trace_20260112_LWF.txt</a>
    <a href="/dl.cgi?file=History_20260112.txt">History_20260112.txt</a>
    <a href="/files/config.par">config.par</a></body></html>`;
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith('/dir.cgi')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page); }
    if (/Trace_|History_/.test(req.url)) { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('contenu ' + req.url); }
    res.writeHead(404); res.end();
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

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
    check('Favori : code javascript: généré', code.startsWith('javascript:') && code.length < 20000, code.length);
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

    // [C] Favori exécuté sur la fausse page KCM
    const ctx = await browser.newContext({ acceptDownloads: true });
    const k = await ctx.newPage();
    const dialogs = [];
    k.on('dialog', d => { dialogs.push({ type: d.type(), msg: d.message(), def: d.defaultValue() }); d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined); });
    const dls = [];
    k.on('download', d => dls.push(d.suggestedFilename()));
    k.on('pageerror', x => errors.push('[kcm] ' + x.message));
    await k.goto(`http://${host}/dir.cgi#`);
    await k.evaluate(decodeURIComponent(code.slice('javascript:'.length)));
    for (let i = 0; i < 60 && !dialogs.some(d => d.type === 'alert' && /lancé/.test(d.msg)); i++) await k.waitForTimeout(150);
    check('Favori : machine proposée E05 (adresse connue)', dialogs[0] && dialogs[0].def === 'E05' && /212XXXXXX505/.test(dialogs[0].msg), dialogs[0]);
    check('Favori : 3 fichiers Trace/History trouvés (config.par ignoré)', dialogs[1] && /^3 fichiers/.test(dialogs[1].msg), dialogs[1]);
    check('Favori : prévient de l\'autorisation des téléchargements multiples', dialogs[2] && /plusieurs fichiers/.test(dialogs[2].msg), dialogs[2]);
    check('Favori : téléchargés avec le préfixe machine, plus récents d\'abord', JSON.stringify(dls) === JSON.stringify(['E05__History_20260112.txt', 'E05__Trace_20260112_LWF.txt', 'E05__Trace_20260110_LWF.txt']), dls);
    check('Favori : bilan affiché', dialogs.some(d => d.type === 'alert' && /^3 téléchargements lancés/.test(d.msg)), dialogs.map(d => d.msg));

    // [D] Adresse inconnue : reconnaissance par le n° de série de la page
    const k2 = await ctx.newPage();
    const d2 = [];
    k2.on('dialog', d => { d2.push({ type: d.type(), def: d.defaultValue() }); d.dismiss(); });
    await k2.goto(`http://localhost:${srv.address().port}/dir.cgi`);
    await k2.evaluate(decodeURIComponent(code.slice('javascript:'.length)));
    await k2.waitForTimeout(300);
    check('Favori : machine retrouvée par n° de série quand l\'adresse diffère', d2[0] && d2[0].def === 'E05', d2);
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
  check('Aucune erreur JavaScript', errors.length === 0, errors);
  console.log(ko ? `\n${ko} échec(s)` : '\nLiens KCM OK.');
  process.exit(ko ? 1 : 0);
})();
