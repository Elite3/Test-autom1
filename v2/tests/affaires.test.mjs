// Domaine « affaires » (serveur + règles partagées partage/affaires.js), aligné sur la v19 :
// code normalisé, création idempotente, ✎ Corriger, règle des noms de projet, archivage (projet et affaire), journal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { environnement, fichiersServeur } from './faux-gas.mjs';

function installe() { const env = environnement(fichiersServeur('bureau')); env.ctx.INSTALLER(); return env; }
const appel = (env, d, a, x) => JSON.parse(JSON.stringify(env.ctx.rpc({ d, a, x })));
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('../partage/affaires.js', import.meta.url), 'utf8'), ctx);
const A = vm.runInContext('AFFAIRES_', ctx);

test('règles partagées : code d\'affaire et refus identiques à la v19', () => {
  assert.equal(A.code(' a2099 041 '), 'A2099-041');
  assert.equal(A.code('Été_24'), 'ETE-24');
  assert.equal(A.code('--.a..b--'), 'A..B');
  assert.equal(A.code('A'.repeat(39) + '-B'), 'A'.repeat(39), 'retrait final des . et - après les 40 caractères');
  assert.equal(A.refusCode(''), 'code d\'affaire vide');
  assert.equal(A.refusCode('a'), 'code d\'affaire non normalisé (code retenu : A)');
  assert.equal(A.refusCode('SANS-AFFAIRE'), 'code SANS-AFFAIRE réservé');
  assert.equal(A.refusCode('DEFAUT'), 'code DEFAUT réservé');
  assert.match(A.refusCode('ZZ-1'), /ZZ- réservé/);
  assert.equal(A.refusCode('24-117'), '');
});

test('règles partagées : nom de projet et nom proposé « CODE NOM »', () => {
  assert.equal(A.nomProjet('  poste   élec '), 'POSTE ÉLEC');
  assert.equal(A.cleNom('Poste  élec'), A.cleNom('POSTE ELEC'));
  assert.notEqual(A.cleNom('POSTE 1-2'), A.cleNom('POSTE 12'));
  assert.equal(A.refusNomProjet('a:b'), 'Nom de projet refusé : le caractère « : » n’est pas permis (le nom sert de nom de dossier dans le Drive). Caractères refusés : / \\ : * ? " < > |.');
  assert.match(A.refusNomProjet('a\tb'), /caractère de contrôle/);
  assert.equal(A.nomPropose('24-117', 'Station : Lyon/Sud'), '24-117 Station - Lyon-Sud');
  assert.equal(A.nomPropose('24-117', ''), '24-117');
  assert.equal(A.nomPropose('X', 'y'.repeat(100)).length, 80);
  const doc = { projets: [{ id: 'p1', nom: 'BOUES' }, { id: 'p2', nom: 'VIEUX', statut: 'archive' }] };
  assert.throws(() => A.verifierNomProjet(doc, 'boues'), e => e.doublon && e.existant === 'BOUES');
  assert.equal(A.verifierNomProjet(doc, 'vieux'), 'VIEUX', 'un projet archivé ne bloque pas son nom');
  assert.deepEqual(JSON.parse(JSON.stringify(A.projetsActifs(doc).map(p => p.id))), ['p1']);
});

test('affaires : création (code normalisé v19, nom facultatif, affaire existante rendue telle quelle), index trié', () => {
  const env = installe();
  const c = appel(env, 'affaires', 'creer', { code: ' 24-117 ', nom: 'STEP Lyon-Sud', client: 'Métropole' });
  assert.equal(c.ok, true);
  assert.equal(c.r.code, '24-117');
  assert.equal(c.r.rev, 1);
  assert.equal(c.r.description, undefined, 'plus de champ Description à la création (v19 : code, nom, client, site)');
  const d = appel(env, 'affaires', 'creer', { code: '24-117', nom: 'Autre' });
  assert.equal(d.ok, true);
  assert.equal(d.r.existait, true);
  assert.equal(d.r.nom, 'STEP Lyon-Sud', 'rien n\'a été changé');
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117', depuis: '2000-01-01' }).r.length, 1);
  assert.equal(appel(env, 'affaires', 'creer', { code: 'a2099 041' }).r.code, 'A2099-041');
  assert.equal(appel(env, 'affaires', 'creer', { code: 'Été_24' }).r.code, 'ETE-24');
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-118', nom: '  ' }).r.nom, '', 'nom facultatif');
  assert.equal(appel(env, 'affaires', 'creer', { code: '  ' }).code, 'SAISIE');
  assert.match(appel(env, 'affaires', 'creer', { code: 'sans affaire' }).message, /SANS-AFFAIRE réservé/);
  assert.match(appel(env, 'affaires', 'creer', { code: 'defaut' }).message, /DEFAUT réservé/);
  assert.match(appel(env, 'affaires', 'creer', { code: 'zz-24' }).message, /ZZ- réservé/);
  assert.equal(appel(env, 'affaires', 'creer', { code: 'A'.repeat(45) }).r.code, 'A'.repeat(40));
  appel(env, 'affaires', 'creer', { code: '25-001', nom: 'Usine eau' });
  const l = appel(env, 'affaires', 'liste').r;
  assert.deepEqual(l.map(a => a.code), ['24-117', '24-118', '25-001', 'A2099-041', 'A'.repeat(40), 'ETE-24'], 'codes croissants (v19 _codes.sort())');
  assert.equal(l[0].client, 'Métropole');
});

test('affaires : ✎ Corriger (nom, client, site), révision contrôlée, conflit refusé, journal tenu', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  assert.equal(appel(env, 'affaires', 'lire', { code: '24-117' }).r.corrigee, undefined);
  const m = appel(env, 'affaires', 'modifier', { code: '24-117', rev: 1, champs: { site: 'Lyon-Sud' } });
  assert.equal(m.ok, true);
  assert.equal(m.r.rev, 2);
  assert.equal(m.r.corrigee.par, 'damien@exemple.fr', 'la correction est tracée');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 1, champs: { site: 'Autre' } }).code, 'CONFLIT');
  assert.equal(appel(env, 'affaires', 'lire', { code: '24-117' }).r.site, 'Lyon-Sud');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { rev: 99 } }).code, 'SAISIE');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { statut: 'archivee' } }).code, 'SAISIE', 'plus de statut dans la correction');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { description: 'x' } }).code, 'SAISIE');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { nom: '' } }).ok, true, 'nom facultatif');
  const j = appel(env, 'affaires', 'journal', { code: '24-117' }).r;
  assert.deepEqual(j.map(e => e.rev), [3, 2, 1]);
  assert.equal(j[1].quoi, 'Correction : site');
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 3, champs: { site: 'Lyon-Sud' } }).code, 'INCHANGE');
});

test('affaires : nom de projet selon la règle v19 (capitales, interdits, préfixes, DEFAUT, 80 car., doublon)', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  let rev = 1;
  const ajout = (nom) => { const r = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev, nom }); if (r.ok) rev = r.r.rev; return r; };
  const p = ajout('Poste  élec');
  assert.equal(p.r.projets[0].nom, 'POSTE ÉLEC');
  assert.match(p.r.projets[0].id, /^prj-[0-9a-f]{10}$/);
  assert.equal(p.r.projets[0].lot, undefined, 'pas de champ Lot (absent de la v19)');
  const d = ajout('poste elec');
  assert.equal(d.code, 'EXISTE');
  assert.equal(d.message, 'Le projet « POSTE ÉLEC » existe déjà : « poste elec » ne s’en distingue que par la casse (majuscules) et les accents. Deux projets ne peuvent pas différer seulement par la casse, les accents ou les espaces : choisis « POSTE ÉLEC » dans la liste.');
  assert.match(ajout('A/B').message, /le caractère « \/ » n’est pas permis/);
  assert.match(ajout('zz-vieux').message, /« zz- » en tête est réservé/);
  assert.match(ajout('_meta').message, /« _ » en tête est réservé/);
  assert.match(ajout('defaut').message, /« DEFAUT » est réservé/);
  assert.match(ajout('x'.repeat(81)).message, /81 caractères, 80 au plus/);
  assert.equal(ajout('  ').code, 'SAISIE');
  assert.equal(ajout('POSTE ÉLEC 1-2').ok, true, 'la ponctuation compte (v19 R-Q2)');
  assert.equal(appel(env, 'affaires', 'liste').r[0].projets, 2);
});

test('affaires : archiver un projet (🗑) — il sort des listes, son suivi reste ; le nom redevient libre', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  const prj = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Boues', op: 'op-projet-boues' }).r.projets[0].id;
  appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-note-boues01', operation: 'noter', texte: 'Démarrage' });
  const a = appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: 2, projet: prj, op: 'op-archive-boues' });
  assert.equal(a.ok, true);
  assert.equal(a.r.projets[0].statut, 'archive');
  assert.equal(a.r.projets[0].archive.par, 'damien@exemple.fr');
  assert.equal(appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: 2, projet: prj, op: 'op-archive-boues' }).r.rev, 3, 'renvoi : appliqué une fois');
  assert.equal(appel(env, 'affaires', 'archiverProjet', { code: '24-117', rev: 3, projet: prj }).code, 'INCHANGE');
  assert.equal(appel(env, 'affaires', 'liste').r[0].projets, 0, 'compteur de la liste sans les projets archivés');
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117' }).r[0].quoi, 'Archivage du projet BOUES');
  assert.equal(appel(env, 'chantier', 'lire', { code: '24-117', projet: prj }).r.notes.length, 1, 'le suivi reste dans le dossier');
  assert.deepEqual(Object.keys(appel(env, 'affaires', 'tout').r.chantiers), [], 'projet archivé : pas préchargé');
  assert.equal(appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 3, nom: 'BOUES' }).ok, true);
});

test('affaires : archiver une affaire — rapport (lecture seule) puis confirmation ; archivée = refusée ; désarchiver', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  const prj = appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 1, nom: 'Traitement', op: 'op-projet-traitement' }).r.projets[0].id;
  const c = appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 0, op: 'op-arch-action1', operation: 'ajouterAction', texte: 'Câblage' }).r;
  appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: c.rev, op: 'op-arch-forcage', operation: 'poserForcage', adresse: '%I0.4', motif: 'Défaut shunté', type: 'shunt', posePar: 'Thomas' });
  const racine = env.ctx.DriveApp.getFolderById(env.script.getProperty('AP2_RACINE_ID'));
  const idDossier = racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').next().getId();
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  assert.equal(appel(env, 'affaires', 'archivageRapport', { code: '24-117', sens: 'archiver' }).code, 'ACCES', 'propriétaire (admin) seul');
  env.etat.email = 'damien@exemple.fr';
  assert.match(appel(env, 'affaires', 'archiverConfirmer', { code: '24-117', sens: 'archiver', le: new Date().toISOString() }).message, /Refais le rapport/);
  const r = appel(env, 'affaires', 'archivageRapport', { code: '24-117', sens: 'archiver' }).r;
  assert.equal(r.nom, 'STEP');
  assert.deepEqual(r.projets, [{ nom: 'TRAITEMENT', statut: 'actif', ouvertes: 1, forcages: [{ adresse: '%I0.4', motif: 'Défaut shunté' }] }]);
  assert.equal(appel(env, 'affaires', 'liste').r.length, 1, 'le rapport ne bouge rien');
  const f = appel(env, 'affaires', 'archiverConfirmer', { code: '24-117', sens: 'archiver', le: r.le });
  assert.equal(f.ok, true);
  assert.deepEqual(f.r.projetsOuverts, ['TRAITEMENT']);
  assert.deepEqual(f.r.signalements, []);
  assert.equal(appel(env, 'affaires', 'liste').r.length, 0);
  assert.deepEqual(appel(env, 'affaires', 'archives').r, ['24-117']);
  assert.equal(racine.getFoldersByName('Archives').next().getFoldersByName('24-117').next().getId(), idDossier, 'déplacé (même identifiant), jamais copié');
  assert.equal(racine.getFoldersByName('Affaires').next().getFoldersByName('24-117').hasNext(), false);
  const refus = 'Affaire 24-117 archivée : la rouvrir d’abord.';
  assert.equal(appel(env, 'affaires', 'modifier', { code: '24-117', rev: 2, champs: { site: 'x' } }).message, refus);
  assert.equal(appel(env, 'affaires', 'ajouterProjet', { code: '24-117', rev: 2, nom: 'Autre' }).message, refus);
  assert.equal(appel(env, 'affaires', 'creer', { code: '24-117' }).message, refus);
  assert.equal(appel(env, 'chantier', 'appliquer', { code: '24-117', projet: prj, rev: 2, operation: 'noter', texte: 'x' }).message, refus);
  assert.match(appel(env, 'affaires', 'archiverConfirmer', { code: '24-117', sens: 'archiver', le: r.le }).message, /déjà présente dans Archives/, 'renvoi : rien ne bouge');
  const r2 = appel(env, 'affaires', 'archivageRapport', { code: '24-117', sens: 'desarchiver' }).r;
  assert.equal(appel(env, 'affaires', 'archiverConfirmer', { code: '24-117', sens: 'desarchiver', le: r2.le }).ok, true);
  assert.deepEqual(appel(env, 'affaires', 'liste').r.map(a => a.code), ['24-117']);
  assert.deepEqual(appel(env, 'affaires', 'archives').r, []);
  assert.deepEqual(appel(env, 'affaires', 'journal', { code: '24-117' }).r.slice(0, 2).map(e => e.quoi), ['Désarchivage de l’affaire', 'Archivage de l’affaire']);
});

test('affaires : journal depuis un jour (hier par défaut, jamais dans le futur) ; lien Drive pour le propriétaire seul', () => {
  const env = installe();
  appel(env, 'affaires', 'creer', { code: '24-117', nom: 'STEP' });
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117' }).r.length, 1);
  const demain = new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10);
  assert.match(appel(env, 'affaires', 'journal', { code: '24-117', depuis: demain }).message, /futur/);
  assert.equal(appel(env, 'affaires', 'journal', { code: '24-117', depuis: '12/11/2026' }).code, 'SAISIE');
  assert.match(appel(env, 'affaires', 'lire', { code: '24-117' }).r.url, /^https:\/\/drive\.google\.com\/drive\/folders\//);
  env.script.setProperty('AP2_ROLES', JSON.stringify({ 'tech@exemple.fr': 'ecriture' }));
  env.etat.email = 'tech@exemple.fr';
  assert.equal(appel(env, 'affaires', 'lire', { code: '24-117' }).r.url, undefined);
});
