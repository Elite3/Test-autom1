#!/usr/bin/env node
// Construit AutoPilot v2 pour les deux projets (bureau, terrain) à partir d'une seule base de code.
//
//   node v2/outils/construire.mjs
//
// Produit, pour chaque cible :
//   dist/<cible>/serveur/          à pousser dans le projet Apps Script (clasp push)
//   dist/<cible>/app/v<version>/   à déposer tel quel dans Drive : AutoPilot v2/_app/<cible>/
//   dist/dev/<cible>.html          démonstration autonome (vrai code serveur sur un faux Drive en mémoire)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(RACINE, 'app');
const DIST = path.resolve(RACINE, '..', 'dist');
const CIBLES = ['bureau', 'terrain'];
const lire = f => readFileSync(f, 'utf8');
const sha256 = t => createHash('sha256').update(t, 'utf8').digest('hex');
const plat = chemin => chemin.replace(/^\.\.\//, '').split('/').join('__');
const VERSION = JSON.parse(lire(path.join(RACINE, 'version.json')));
/** Portée des déclencheurs (ScriptApp), ajoutée au seul manifeste de la cible qui porte la feuille de route du matin. */
export const PORTEE_DECLENCHEURS = 'https://www.googleapis.com/auth/script.scriptapp';

/**
 * Ordre de chargement du noyau : fixe et explicite. Règles partagées d'abord ; ESSAIS_ juste après INTERVENTIONS_ (place
 * réservée, tranche E8 : '../partage/csv.js' avant essais.js et '../partage/boucles.js' après, lus à l'appel seulement),
 * puis JOURNEE_ qui lit les règles des domaines.
 */
const NOYAU = { css: ['ui/jetons.css', 'ui/couleurs.css', 'ui/skins.css', 'ui/polices.css', 'ui/composants.css', 'ui/coque.css'], js: ['../partage/chantier.js', '../partage/interventions.js', '../partage/essais.js', '../partage/journee.js', '../partage/affaires.js', 'noyau/rpc.js', 'noyau/ui.js', 'noyau/icones.js', 'noyau/photos.js', 'noyau/magasin.js', 'noyau/chantier-ui.js', 'noyau/depots.js', 'noyau/interventions-docs.js', 'noyau/interventions-sauvegarde.js', 'noyau/essais-docs.js', 'noyau/essais-sauvegarde.js', 'noyau/apparence.js', 'noyau/journee.js', 'noyau/app.js'] };

function erreur(m) { console.error('✗ ' + m); process.exit(1); }

function domainesDe(cible) {
  const base = path.join(APP, 'domaines');
  return readdirSync(base).sort().map(id => {
    const d = JSON.parse(lire(path.join(base, id, 'domaine.json')));
    if (d.id !== id) erreur(`domaines/${id}/domaine.json : id « ${d.id} » différent du dossier`);
    return d;
  }).filter(d => d.cibles.includes(cible));
}

/** Contrôle qu'un fichier peut être inliné sans casser la page. */
function verifierInlinable(nom, t) {
  if (/\.js$/.test(nom) && /<\/script/i.test(t)) erreur(`${nom} contient « </script » : écrivez « <\\/script »`);
  if (/\.css$/.test(nom) && /<\/style/i.test(t)) erreur(`${nom} contient « </style »`);
}

/**
 * Manifeste et fichiers d'interface d'une cible, sans rien écrire : les tests qui ne lisent que le manifeste s'en servent
 * (node --test lance les fichiers en parallèle : deux construireCible simultanés se disputaient dist/<cible>).
 */
export function assemblerCible(cible) {
  const v = VERSION.version;
  const fichiers = {};
  const ajouter = rel => { const t = lire(path.join(APP, rel)); verifierInlinable(rel, t); fichiers[plat(rel)] = t; return plat(rel); };
  const manifeste = {
    format: 'autopilot2-manifeste', version: v, cible, serveurMin: VERSION.serveurMin,
    construit: new Date().toISOString(), coquille: ajouter('coquille.html'),
    noyau: { css: NOYAU.css.map(ajouter), js: NOYAU.js.map(ajouter) },
    domaines: domainesDe(cible).map(d => ({
      id: d.id, titre: d.titre, icone: d.icone || 'dossier', ordre: d.ordre, routes: d.routes, menu: d.menu !== false,
      fichiers: { js: (d.fichiers.js || []).map(f => ajouter(`domaines/${d.id}/${f}`)), css: (d.fichiers.css || []).map(f => ajouter(`domaines/${d.id}/${f}`)) }
    })),
    fichiers: {}
  };
  for (const [n, t] of Object.entries(fichiers)) manifeste.fichiers[n] = sha256(t);
  return { manifeste, fichiers };
}

export function construireCible(cible) {
  const { manifeste, fichiers } = assemblerCible(cible);
  const dApp = path.join(DIST, cible, 'app', 'v' + manifeste.version);
  rmSync(path.join(DIST, cible), { recursive: true, force: true });
  mkdirSync(dApp, { recursive: true });
  for (const [n, t] of Object.entries(fichiers)) writeFileSync(path.join(dApp, n), t);
  writeFileSync(path.join(dApp, 'manifest.json'), JSON.stringify(manifeste, null, 1));

  const dSrv = path.join(DIST, cible, 'serveur');
  mkdirSync(dSrv, { recursive: true });
  const srv = path.join(RACINE, 'serveur');
  for (const d of ['commun', cible]) for (const f of readdirSync(path.join(srv, d))) writeFileSync(path.join(dSrv, f), lire(path.join(srv, d, f)));
  // Feuille de route du matin : la cible qui la porte (Cible.gs « journee: true », Terrain) pose le déclencheur par ScriptApp
  // (INSTALLER_JOURNEE) ; seul son manifeste reçoit la portée des déclencheurs. Les autres ne la demandent jamais à leurs
  // utilisateurs (critique C2 b, D2).
  if (/^\s*journee:\s*true\s*,?\s*$/m.test(lire(path.join(srv, cible, 'Cible.gs')))) {
    const man = JSON.parse(lire(path.join(dSrv, 'appsscript.json')));
    if (!man.oauthScopes.includes(PORTEE_DECLENCHEURS)) man.oauthScopes.push(PORTEE_DECLENCHEURS);
    writeFileSync(path.join(dSrv, 'appsscript.json'), JSON.stringify(man, null, 2) + '\n');
  }
  // Règles partagées : le même fichier que celui du navigateur, copié en .gs.
  for (const f of readdirSync(path.join(RACINE, 'partage'))) writeFileSync(path.join(dSrv, 'Partage_' + f.replace(/\.js$/, '.gs')), lire(path.join(RACINE, 'partage', f)));
  const verSrv = /SERVEUR_VERSION_ = '([^']+)'/.exec(lire(path.join(srv, 'commun', 'Entree.gs')))[1];
  if (verSrv !== VERSION.serveur) erreur(`Entree.gs annonce le serveur ${verSrv}, version.json ${VERSION.serveur}`);
  return { manifeste, fichiers, dossierApp: dApp, dossierServeur: dSrv };
}

/** Démo autonome : la coquille réellement assemblée par le serveur + faux Drive + vrai code serveur. */
export async function construireDemo(cible, sortie) {
  const { environnement, fichiersServeur } = await import(path.join(RACINE, 'tests', 'faux-gas.mjs'));
  const { manifeste, fichiers } = construireCible(cible);
  const env = environnement(fichiersServeur(cible));
  env.etat.email = 'demo@exemple.fr';
  env.ctx.INSTALLER();
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const dv = racine.getFoldersByName('_app').next().getFoldersByName(cible).next().createFolder('v' + manifeste.version);
  for (const [n, t] of Object.entries(fichiers)) dv.createFile(n, t);
  dv.createFile('manifest.json', JSON.stringify(manifeste));
  env.ctx.ACTIVER_DERNIERE_VERSION();
  let html = env.ctx.doGet().contenu;
  if (!/window\.AP2_AMORCE=/.test(html)) erreur('démo : la coquille ne s\'est pas assemblée :\n' + html.slice(0, 400));
  const code = [lire(path.join(RACINE, 'outils', 'dev', 'faux-gas-navigateur.js')), ...fichiersServeur(cible).map(lire), lire(path.join(RACINE, 'outils', 'dev', 'demo.js'))]
    .join('\n;\n').replace(/<\/script/gi, '<\\/script');
  const fichiersDev = JSON.stringify(fichiers).replace(/</g, '\\u003c');
  const bloc = `<script>window.AP2_FICHIERS_DEV=${fichiersDev};\n${code}</script>\n`;
  // remplacement par une fonction (comme Pages.gs) : un « $' » ou « $& » du code (une expression régulière…) reste tel quel
  html = html.replace('<script>window.AP2_AMORCE=', () => bloc + '<script>window.AP2_AMORCE=');
  mkdirSync(path.dirname(sortie), { recursive: true });
  writeFileSync(sortie, html);
  return sortie;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  for (const c of CIBLES) {
    const r = construireCible(c);
    const demo = await construireDemo(c, path.join(DIST, 'dev', c + '.html'));
    console.log(`✓ ${c} v${r.manifeste.version} : ${Object.keys(r.fichiers).length} fichiers d'interface, ${r.manifeste.domaines.length} domaine(s) → ${path.relative(process.cwd(), r.dossierApp)} · démo ${path.relative(process.cwd(), demo)}`);
  }
}
