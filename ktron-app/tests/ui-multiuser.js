/**
 * tests/ui-multiuser.js - Interface selon le rôle : administrateur, lecture seule, sans accès.
 *   NODE_PATH=$(npm root -g) node tests/ui-multiuser.js
 */
'use strict';
const { chromium } = require('playwright');
const { createGasEnv } = require('./gas-mock');
const { openSession } = require('./gas-e2e');
let ko = 0;
function check(name, cond, detail) {
  if (!cond) ko++;
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (!cond && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''));
}
const etat = (page) => page.evaluate(() => ({
  role: libelleRole(), ecriture: droitEcriture(),
  adminVisible: [...document.querySelectorAll('[data-admin-only]')].map(e => !e.hidden),
  bandeau: document.getElementById('bandeau-acces').hidden ? null : document.getElementById('bandeau-acces-texte').textContent,
  statut: document.getElementById('etat-systeme').textContent,
  catchDisabled: document.getElementById('btn-catch-save').disabled
}));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const env = createGasEnv({ userEmail: 'chef@exemple.fr' });
    env.call('getAppConfig'); env.call('initFleetFolders');

    const A = await openSession(browser, env, 'admin');
    let e = await etat(A.page);
    check('Admin : rôle administrateur', e.role === 'administrateur', e);
    check('Admin : actions admin visibles', e.adminVisible.every(Boolean), e.adminVisible);
    check('Admin : pas de bandeau d\'accès', e.bandeau === null, e.bandeau);
    check('Admin : compte affiché dans le statut', /chef@exemple\.fr, administrateur/.test(e.statut), e.statut);
    await A.page.evaluate(() => openSettings());
    check('Admin : lien de partage et liste des admins dans les réglages', await A.page.evaluate(() => document.getElementById('set-admins').textContent === 'chef@exemple.fr' && !document.getElementById('set-admins-input').closest('[data-admin-only]').hidden));
    errors.push(...A.logs.pageerror);
    await A.context.close();

    env.setUser('lecteur@exemple.fr');
    env.drive.access.set('lecteur@exemple.fr', 'VIEW');
    const L = await openSession(browser, env, 'lecteur');
    e = await etat(L.page);
    check('Lecteur : lecture seule', e.role === 'lecture seule' && e.ecriture === false, e);
    check('Lecteur : actions admin masquées', e.adminVisible.every(v => !v), e.adminVisible);
    check('Lecteur : bandeau lecture seule avec l\'admin à contacter', /Lecture seule/.test(e.bandeau || '') && /chef@exemple\.fr/.test(e.bandeau), e.bandeau);
    check('Lecteur : CatchTest désactivé', e.catchDisabled === true);
    const avant = env.callLog.filter(c => /^(uploadFileToTube|saveCatchTest|saveTubeSummary|saveFileSummaries)$/.test(c.fn)).length;
    await L.page.evaluate(() => { document.getElementById('catch-ref').value = '10'; document.getElementById('catch-kcm').value = '10.1'; return saveCatchTest(); });
    const apres = env.callLog.filter(c => /^(uploadFileToTube|saveCatchTest|saveTubeSummary|saveFileSummaries)$/.test(c.fn)).length;
    check('Lecteur : aucun appel d\'écriture au serveur', apres === avant, { avant, apres });
    errors.push(...L.logs.pageerror);
    await L.context.close();

    env.setUser('inconnu@exemple.fr');
    env.drive.denied.add(env.props.ROOT_FOLDER_ID);
    const N = await openSession(browser, env, 'inconnu');
    e = await etat(N.page);
    check('Sans accès : bandeau d\'erreur explicite', /pas accessible/.test(e.bandeau || ''), e.bandeau);
    check('Sans accès : statut « Accès refusé »', /^Accès refusé/.test(e.statut), e.statut);
    check('Sans accès : aucune action admin', e.adminVisible.every(v => !v));
    errors.push(...N.logs.pageerror);
    await N.context.close();
  } finally { await browser.close(); }
  check('Aucune erreur JavaScript', errors.length === 0, errors);
  console.log(ko ? `\n${ko} échec(s)` : '\nInterface multi-utilisateur OK.');
  process.exit(ko ? 1 : 0);
})();
