/**
 * tests/gas-multiuser.js - Plusieurs utilisateurs : administrateurs, droits, dossier non partagé.
 *   node tests/gas-multiuser.js
 */
'use strict';
const { createGasEnv } = require('./gas-mock');
let ko = 0;
function check(name, cond, detail) {
  if (!cond) ko++;
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (!cond && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''));
}
function throws(fn) { try { fn(); return null; } catch (e) { return e.message || String(e); } }

// [A] Le premier utilisateur identifié devient administrateur et crée le dossier
{
  const env = createGasEnv({ userEmail: 'chef@exemple.fr' });
  const cfg = env.call('getAppConfig');
  check('Premier utilisateur = administrateur', cfg.admin === true && cfg.admins.join() === 'chef@exemple.fr', cfg);
  check('Dossier racine créé et accessible', !!cfg.rootId && !cfg.erreurAcces, cfg);
  check('Droit d\'écriture du propriétaire', cfg.ecriture === true);
  env.call('initFleetFolders');

  // [B] Un collègue (dossier partagé) n'est pas administrateur
  env.setUser('collegue@exemple.fr');
  const c2 = env.call('getAppConfig');
  check('Collègue : pas administrateur', c2.admin === false && c2.user === 'collegue@exemple.fr', c2);
  check('Collègue : même dossier racine', c2.rootId === cfg.rootId);
  check('Collègue : setRootFolder refusé', /réservée aux administrateurs/.test(throws(() => env.call('setRootFolder', [cfg.rootId])) || ''));
  check('Collègue : initFleetFolders refusé', /réservée aux administrateurs/.test(throws(() => env.call('initFleetFolders')) || ''));
  check('Collègue : setAdmins refusé', /réservée aux administrateurs/.test(throws(() => env.call('setAdmins', ['collegue@exemple.fr'])) || ''));
  check('Collègue : saveSeuils refusé', /réservée aux administrateurs/.test(throws(() => env.call('saveSeuils', [{ NOISE_G: 1 }])) || ''));
  check('Collègue : resetRootFolder refusé', /réservée aux administrateurs/.test(throws(() => env.call('resetRootFolder')) || ''));
  const idx = env.call('getFleetIndexFromDrive');
  check('Collègue : index du parc lisible (28 machines)', Object.keys(idx).filter(k => /^E\d\d$/.test(k)).length === 28);

  // [C] Dossier non partagé : erreur explicite, aucun dossier recréé
  env.setUser('chef@exemple.fr');
  const sv = env.call('saveSeuils', [{ NOISE_G: 150, R2_MIN: '0.85', bad: 2, 'X Y': 1, MIN_PROD_H: 'abc' }]);
  check('Administrateur : saveSeuils garde les nombres aux clés valides', JSON.stringify(sv) === '{"NOISE_G":150,"R2_MIN":0.85}', sv);
  env.setUser('collegue@exemple.fr');
  check('Seuils du site lus par tous via getAppConfig', env.call('getAppConfig').seuils.NOISE_G === 150);
  env.setUser('chef@exemple.fr');
  env.call('saveSeuils', [{}]);
  check('Seuils remis par défaut', JSON.stringify(env.call('getAppConfig').seuils) === '{}');
  env.call('setKcmLinks', [{ E05: '192.168.1.20' }]);
  env.call('setSnMapping', ['212XXX505', 'E05']);
  check('Éditeur : setSnMapping et setKcmLinks acceptés', env.call('getAppConfig').snMap['212XXX505'] === 'E05' && env.call('getAppConfig').kcmLinks.E05 === 'http://192.168.1.20/dir.cgi');
  const nbDossiers = [...env.drive.items.values()].filter(r => r.type === 'folder').length;
  env.drive.denied.add(cfg.rootId);
  env.setUser('inconnu@exemple.fr');
  const c3 = env.call('getAppConfig');
  check('Non partagé : erreurAcces renseignée', /pas accessible/.test(c3.erreurAcces || '') && /chef@exemple\.fr/.test(c3.erreurAcces), c3.erreurAcces);
  const idx3 = env.call('getFleetIndexFromDrive');
  check('Non partagé : index renvoie la config sans planter', idx3._config && idx3._config.erreurAcces && !idx3.E01);
  check('Non partagé : aucun nouveau dossier créé', [...env.drive.items.values()].filter(r => r.type === 'folder').length === nbDossiers);
  check('Non partagé : ROOT_FOLDER_ID inchangé', env.props.ROOT_FOLDER_ID === cfg.rootId);
  check('Non partagé : dépôt refusé avec message', /pas accessible/.test(throws(() => env.call('uploadFileToTube', ['E01', 'History_20260101.txt', { enc: 'b64', data: '' }, {}])) || ''));
  check('Non partagé : ni liens KCM ni n° de série transmis', JSON.stringify(c3.kcmLinks) === '{}' && JSON.stringify(c3.snMap) === '{}', { k: c3.kcmLinks, s: c3.snMap });
  env.drive.denied.delete(cfg.rootId);

  // [C2] Lecteur : n° de série non modifiables
  env.setUser('lecteur@exemple.fr'); env.drive.access.set('lecteur@exemple.fr', 'VIEW');
  check('Lecteur : setSnMapping refusé', /Lecture seule/.test(throws(() => env.call('setSnMapping', ['212XXX505', 'E12'])) || ''));
  env.drive.access.delete('lecteur@exemple.fr');

  // [D] L'administrateur gère la liste
  env.setUser('chef@exemple.fr');
  const c4 = env.call('setAdmins', ['adjoint@exemple.fr, pas-un-mail, ADJOINT@exemple.fr']);
  check('setAdmins : garde l\'admin courant, filtre et dédoublonne', c4.admins.join() === 'chef@exemple.fr,adjoint@exemple.fr', c4.admins);
  env.setUser('adjoint@exemple.fr');
  check('Nouvel administrateur reconnu', env.call('getAppConfig').admin === true);
}

// [E] « Exécuter en tant que moi » hors Workspace : e-mail non communiqué -> personne n'est admin par défaut
{
  const env = createGasEnv({ userEmail: '' });
  const cfg = env.call('getAppConfig');
  check('E-mail inconnu : pas d\'administrateur implicite', cfg.admin === false && cfg.admins.length === 0, cfg);
  check('E-mail inconnu : dossier non créé, message clair', /pas encore configuré/.test(cfg.erreurAcces || ''), cfg.erreurAcces);
}

console.log(ko ? `\n${ko} échec(s)` : '\nTous les tests multi-utilisateur passent.');
process.exit(ko ? 1 : 0);
