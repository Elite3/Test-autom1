# AutoPilot v2 — Plan de reprise (avant compaction)

> But : reprendre le travail sans perte de contexte. À lire en premier après une compaction.
> Mis à jour le 30/11/2026, après le commit « Suivi chantier : menu déroulant, arrivée sur la Saisie ».

## 0. ÉTAT EN COURS (à lire en premier après une compaction)

_Mis à jour le 2026-11-30 vers 22 h 30. Dernier commit poussé : voir `git log -1`. CI verte sur f1c53c0._

**Consignes de l'utilisateur à respecter en continu**
- On enchaîne sans attendre de validation (travail de nuit) ; ne s'arrêter que sur une vraie décision.
- RÈGLE N°1 : ne pas s'éloigner du prototype v19 (voir § 6) ; boucle d'audit de conformité à chaque module. Précision du 01/12 : suivre le prototype au plus près, jusque dans ses petites fonctionnalités et petites manières de faire (c'est ce qui plaît à l'utilisateur) ; mais ne pas se brider : là où la v19 n'a rien ou ne suffit pas, faire preuve d'imagination et de créativité.
- Régler l'`effort` et le modèle de chaque agent selon la tâche (voir § 6).
- Tableau de suivi à mettre à jour à chaque étape (§ 5), démo à republier.
- Autocompaction à 500 k : tenir ce § 0 à jour à chaque étape.
- Démos : l'utilisateur veut des artefacts démo pour juger la refonte. Republier la démo (§ 5) à chaque lot livré, et pour chaque module neuf (Interventions…) publier aussi une page « parcours guidé » : captures commentées v2 à côté du déroulé v19 attendu, pour qu'il valide d'un coup d'œil. Il peut commenter les artefacts : un commentaire réveille la session (read_comments, reply_comment).
- Limite d'usage : si elle approche, mettre en pause proprement (fusionner et pousser ce qui est fini, noter l'état ici) et reprogrammer une reprise (send_later).

**Workflows lancés (résultats dans le journal du workflow, `.../subagents/workflows/<run>/journal.jsonl`)**
1. `wf_5f505934-d4a` « audit-conformite-v19 » : 5 zones (navigation, affaires, suivi, documents, cockpit), écarts contre-vérifiés, puis critique. → À FAIRE ENSUITE : corriger les écarts confirmés (workflow de correction, puis nouvel audit jusqu'à « aucun écart non justifié »).
2. `wf_90d9caaa-d4c` « interventions-conception » : plan d'implémentation du module Interventions + relecture critique (plan corrigé complet dans le résultat de l'agent « relire »). → À FAIRE ENSUITE : coder Interventions tranche par tranche (T1 données/règles/serveur, T2 liste, T3 fiche, T4 photos, T5 documents, T6 « Faire en intervention », T7 temps/export), tests, audit de conformité, revue adversariale.

**Audit de conformité terminé (wf_5f505934-d4a)** : 69 écarts confirmés + 7 du critique, répartis en lots dans `…/sauvegarde/audit/lot-{affaires,navigation,suivi,documents,cockpit}.md` (liste complète : `ecarts.md`). Correction lancée : workflow « corrections-conformite » (run wf_236fefcf-381, reprise possible avec resumeFromRunId) (vague A en parallèle : affaires, navigation + C3, cockpit + C2 ; intégration ; vague B en série : suivi, documents ; puis nouvel audit). Si interrompu : relancer les lots non commités (voir `git log`).

**Reprise faite (00 h 16)** : workflow « conformite-suite » (run `wf_1ba313b7-747`) : lots cockpit, suivi, documents en série dans la branche (chaque lot commite et pousse), puis nouvel audit. Lots affaires et navigation déjà fusionnés. Si interrompu : `git log` dit quels lots sont commités ; relancer les autres avec `resumeFromRunId`.

**État 01/12 00 h 12** : lots cockpit (e46c323), suivi (e74c727), documents (a31529e) commités, CI verte, 100 tests verts. Démo republiée (version 1796083741-6940), tableau de suivi à jour. Nouvel audit de conformité en cours (dernier agent du workflow). Audit 2 rendu (`…/sauvegarde/audit/audit2.md`) : 69/76 fermés, 6 reportés acceptables, E20 ouvert, 9 nouveaux écarts N1–N9 (N1 haut). **Passe 3 lancée** (workflow `conformite-passe3`, run `wf_46aa41f4-ba8`) : lots règles (N1, N4, N7, N9), navigation (N2, E20), finitions (N3, N5, N6, N8) en série, 2 vérificateurs par lot, réparation, puis audit 3. Si interrompu : `git log` + `resumeFromRunId`. Passe 3 livrée (16a3cca, bbf2e10, 996a8c9, 39b071a, 63ef5a1, cc04564). Audit 3 (`…/sauvegarde/audit/audit3.md`) : N1–N9 et E20 fermés ; reste A1 (moyen, CR par responsable), A2–A5. **Workflow `passe4-et-interventions` (run `wf_f4284761-676`) lancé** : passe 4 puis Interventions T1→T7 (vérif ×2 + réparation par lot, audits après T3 et T7). Si interrompu : `git log` + `resumeFromRunId`. À valider par l'utilisateur : retrait du filtre « Affaire » propre au Cockpit (E20, §7).

**Interventions T1 livrée (01/12)** : données, règles, serveur, magasin, sans écran. **T2 livrée** : écran Liste. **T3 livrée** : écran Fiche (détail, écarts et reports au § 7, « Interventions »), réparée après vérification (saisie croisée avec un collègue, faux conflits, double création, archivage qui envoie d'abord). **T4 livrée** : photos de la fiche (📷, 🖼️, zone de dépôt, Ctrl+V, légende, ✕, visionneuse, hors ligne ; images d'une fiche supprimée effacées de l'appareil, E2). **T5 livrée** : documents (🖨 Imprimer avec dépôt PDF, file des dépôts hors ligne, 📤 rapport complet déposé, ☰ › 🖼 Rapport complet téléchargé ; mise en page v19). **T6 livrée** : « 📋 Faire en intervention » (bouton du Suivi, Bureau et Terrain), bandeau « Demande du Suivi Chantier » (Créer / Lier / Ignorer), lignes 📋 sous l'action, règle « À valider » et son toast, lignes « Intervention à suivre » du Cockpit. Suite : T7 (temps passé, exports texte, sauvegarde).

**Interventions : conception terminée (wf_90d9caaa-d4c)**, plan corrigé dans `…/sauvegarde/interventions/plan-relu.md` (partie 2 = plan à suivre ; partie 1 = corrections déjà intégrées). Tranches T1 à T7. **Choix provisoires (réversibles, à confirmer par l'utilisateur)** :
1. Interventions dans Bureau ET Terrain, comme le Suivi chantier (le bouton « 📋 Faire en intervention » existe donc des deux côtés).
2. « 🗑 Archiver le projet » : réutiliser l'archivage de projet ajouté par la correction de conformité Affaires (E4).
3. Rapport complet déposé (📤) : contenu identique à la v19, REX compris (fidélité) ; à revoir si l'utilisateur veut le retirer des documents client.
4. Pas de retour automatique d'une action « À valider » vers « En cours » (comme la v19).
Démarrage du codage (T1) **après** le workflow de correction de conformité (il touche chantier, magasin et serveur, que T1 généralise).

**Fichiers de travail (scratchpad, éphémère, jamais dans le dépôt)** : `/tmp/claude-0/-home-user-Test-autom1/c115eb18-5172-5f4a-9518-a025cac380c6/scratchpad/`
- `interventions/spec-a.md` (documents), `spec-b.md` (écrans et gestes), `spec-c.md` (lien Suivi ↔ Interventions), `critique.md` (corrections, prioritaires).
- `revue/` : constats et rapports de la revue photos/notes/CR (terminée).
- `suivi/*.json` : brouillons des jeux de données du tableau de suivi.
- Copie de secours (specs, suivi, revue) : `/root/.claude/projects/-home-user-Test-autom1/c115eb18-5172-5f4a-9518-a025cac380c6/sauvegarde/`.
- Sources v19 : `src/`, `split/` (si le scratchpad a été vidé : redézipper le zip v19 des uploads, voir plus bas).

**Décision attendue de l'utilisateur** : verrou Bureau/Terrain (déploiement unique recommandé, ou bibliothèque) ; Interventions puis Essais (ordre par défaut retenu).

## 1. Le projet en une minute

- **AutoPilot** est une suite Google Apps Script pour automaticiens. La v19 (zip fourni par l'utilisateur) agrège 8 apps (AP, PIO, AA, AC, RA, CA, AS, AT) dans une « méga-app ». L'audit (`audit/AUDIT-DETTE-TECHNIQUE-v19.md`) a conclu que la fusion était un emballage, avec une double écriture et une bibliothèque copiée 5 fois.
- **Décision : refonte complète, de zéro, en gardant TOUTES les fonctionnalités.** La v19 sert de prototype et de référence fonctionnelle. L'inventaire de 776 fonctionnalités est dans `refonte/inventaire/*.md`. C'est le cahier de recette.
- **Code v2** dans `v2/` : environ 4 400 lignes, contre 234 000 en v19. La PR GitHub n°1 (`Elite3/Test-autom1`, branche `ccr-ee6ff60d-6oyl5u`) est en brouillon, la CI est verte.

## 2. Décisions prises avec l'utilisateur (ne pas remettre en cause)

| Sujet | Décision |
|---|---|
| Refonte | Code entièrement neuf, toutes les fonctionnalités gardées |
| Migration | **Aucune** : Bureau et Terrain v2 démarrent vides |
| Projets Apps Script | **Deux projets** (limite de taille), **une seule base de code** |
| Mises à jour | Interface hébergée **sur Drive** par version (`_app/<cible>/v2.x.y/` + manifeste + activation) ; serveur fin poussé par clasp |
| Apparence | 5 axes au choix de chaque utilisateur : couleurs, skin, police, densité, disposition. Les **valeurs à garder** restent à décider |
| Navigation et affichage | Inspirés de la mini-app « Atelier variateurs » : menu latéral à icônes, barre haute, en-têtes, listes groupées |
| Hors ligne | Tout chargé à la connexion ; saisie hors ligne en file d'attente ; synchronisation au retour ; conflits à résoudre |
| Cockpit | Accueil de Bureau **et** de Terrain ; il convient à l'utilisateur tel qu'il est |
| Agenda / mails | Chacun son Google Agenda ; mails liés en **lecture seule** |
| Suivi chantier | **Déroulé v19 Saisie → Suivi → CR n°N.** Projet choisi par un **menu déroulant** dans l'en-tête, comme en v19. **Pas de page intermédiaire.** On arrive sur la **Saisie**, curseur dans le champ. Le Cockpit « Ouvrir » mène au **Suivi** |
| HTML local autonome | Piste notée, non bloquante, pour plus tard |

**Leçon** : la première version du Suivi chantier, en gestionnaire de tâches avec des onglets par type d'objet et une page de liste, a été refusée. **Toujours retrouver le déroulé v19** (lire `AT-AutoTerrain.md` et le HTML v19) avant de redessiner un écran. Le nouveau design concerne la *forme*, pas la *logique de travail*.

## 3. Où est quoi

```
audit/                       audit v19 + audit/outils/mesures.py
refonte/ARCHITECTURE-v2.md   architecture et décisions (§ 10 hors ligne, § 11 Cockpit / Suivi chantier)
refonte/inventaire/*.md      inventaire v19 (AT, AP, PIO, AA, AC, RA-CA-AS, SOCLE) = cahier de recette
refonte/design/essais-themes.html   planche Apparence (5 axes)
v2/serveur/commun/*.gs       serveur partagé : Rpc (liste blanche), Droits, Stockage (verrou, révision, journal, op idempotente),
                             Affaires, Chantier (lire, appliquer, deposerCR), Agenda (+Mails), Pages (Drive), Apparence, Admin, Entree
v2/serveur/{bureau,terrain}/Cible.gs   cible de construction (id, nom, apparence par défaut, domaines propres)
v2/partage/chantier.js       RÈGLES PARTAGÉES serveur + navigateur (opérations, classement, saisie rapide, CR)
v2/app/coquille.html         coquille (marqueurs /*@NOYAU_CSS@*/ /*@AMORCE@*/ /*@NOYAU_JS@*/)
v2/app/ui/*.css              jetons, couleurs, skins, polices, composants, coque
v2/app/noyau/*.js            rpc, ui (kit), icones, magasin (hors ligne), chantier-ui (gestes, document CR), apparence, app (routeur)
v2/app/domaines/<id>/        domaine.json + js : affaires, cockpit, chantier
v2/outils/construire.mjs     construction bureau + terrain + démos dist/dev/*.html
v2/outils/dev/               faux Apps Script dans le navigateur + données de démo
v2/tests/                    faux-gas.mjs, serveur/construction/chantier-regles .test.mjs, interface.spec.mjs (Playwright)
```

## 4. Commandes

```
npm test                       # 28 tests Node (serveur, règles, construction)
npm run construire             # dist/bureau, dist/terrain, dist/dev/{bureau,terrain}.html
node v2/tests/interface.spec.mjs [dossierCaptures]   # parcours navigateur complet (après construire)
```

Playwright est préinstallé. En ESM, l'importer par `createRequire(import.meta.url)('playwright')`.

## 5. Artefacts publiés (claude.ai)

| Artefact | slug | Rôle |
|---|---|---|
| Démo AutoPilot v2 | `3ba4be31-54dc-49cf-b99b-169589295049` | `index.html` = dist/dev/bureau.html, `terrain.html` = dist/dev/terrain.html. Republier avec `publish_files` + `base_version` (lire `get_artifact`) |
| Planche Apparence | `31c4a51f-d931-4060-8212-7cdc8b05de43` | refonte/design/essais-themes.html |
| **Tableau de suivi du projet** | `fc0d413d-4da1-4dc8-851a-4632b08360b4` | Type « Data ». Données = fichiers JSON attachés (phases, modules, etapes, decisions, prochaines, indicateurs) ; brouillons dans le scratchpad `suivi/`. **À mettre à jour à chaque étape livrée** : `upload_asset`, puis `db_write` `update` sur `datasets/<id>` (`source.url` + `updated`) avec `ifVersion` (relire par `db_get`). Page dans `files/index.html` (règle « one writer ») |

## 6. Conventions et pièges appris

- **RÈGLE N°1 (consigne de l'utilisateur) : ne pas s'éloigner du prototype v19.** Le prototype montre le fonctionnement, les mécanismes, la navigation et la génération des documents : c'est la référence. La refonte change le code (propre, testé, hors ligne), pas le déroulé vu par l'utilisateur. Avant de coder un module, extraire le déroulé v19 exact (écrans, boutons et libellés, ordre des gestes, documents produits et leur mise en page). Après, faire une **boucle d'audit de conformité** (Workflow : comparaison v19 ↔ v2 écran par écran, document par document, vérification adversariale, corrections, nouvel audit jusqu'à « aucun écart non justifié »). Tout écart volontaire (correction d'un défaut v19) est listé et justifié dans ce plan.
  - **Précision de l'utilisateur (01/12)** : « fais vraiment suivre au plus près le prototype, car c'est lui qui m'a permis de repérer telle petite fonctionnalité ou petite manière de faire qui est très bien ». Donc : reprendre aussi les petits gestes, raccourcis, textes d'aide, toasts, détails de mise en page. **Mais ne pas se brider** : pour ce que la v19 n'a pas (modules à venir, cas non prévus, ergonomie à 390 px, hors ligne), faire preuve d'imagination et de créativité. Une idée nouvelle s'ajoute **sans retirer ni changer** un geste v19 ; elle est notée en §7 « Ajouts v2 » pour que l'utilisateur la voie dans la démo.

- **Apps Script ne garantit pas l'ordre de chargement des fichiers** : aucun code n'est exécuté au chargement, sauf des déclarations. Les routes sont assemblées au premier `rpc`.
- **Seules `rpc` et `doGet` sont publiques** ; chaque domaine déclare `routes()` avec un niveau de droit. Les fonctions éditeur en MAJUSCULES (INSTALLER, ACTIVER_DERNIERE_VERSION, DIAGNOSTIC) vérifient `AP2_PROPRIETAIRE`.
- **Exécution en tant qu'utilisateur accédant** : le propriétaire est enregistré par INSTALLER, et **jamais déduit de `getEffectiveUser`** (sinon tout le monde serait admin).
- **Toute écriture** passe par `Stockage_.modifier` : verrou, révision attendue (sinon CONFLIT), journal, et **op idempotente** (un renvoi après une réponse perdue n'est jamais appliqué deux fois). Les ids créés dérivent de l'op, donc sont identiques hors ligne et en ligne.
- **Verrou Bureau / Terrain (risque connu, décision attendue)** : les deux projets Apps Script ont chacun leur `LockService`, donc deux verrous. Mesure provisoire en place : `Stockage_.modifier` relit la révision du fichier juste avant d'écrire et lève CONFLIT si elle a bougé ; fichiers Drive (photos, PDF) créés hors verrou ; corbeille seulement si le document relu ne cite plus le fichier. Fenêtre résiduelle : quelques millisecondes entre relecture et écriture, et `journal.json`. Correction définitive à faire choisir : un déploiement unique servant les deux interfaces (recommandé) ou une bibliothèque commune (vérifier d'abord que son verrou est partagé).
- **Côté navigateur, toute écriture** passe par `AP2.magasin.ecrire` ou `chantierAppliquer` (projection locale, puis file d'attente).
- **`AP2.chantierUI.appliquer` rejette après un CONFLIT** (vue relue, rien d'écrit) : l'appelant garde sa fenêtre ouverte ou rend le texte saisi dans son champ. Pour annoncer une saisie gardée sur l'appareil (`doc._local`), utiliser `M.quandEnvoi()` (« envoi au retour du réseau », « nouvel essai dans 30 s » ou « envoi en cours »), jamais « retour du réseau » en dur quand l'appli est en ligne.
- **`avertissement` d'une réponse serveur** (ex. fichier de photo laissé dans Drive) : le magasin le retire du document gardé et ne le rend qu'à l'appelant de l'écriture directe (`C.appliquer` l'affiche) ; pour une écriture différée, la synchro l'annonce par un toast. Ne jamais le lire dans une copie locale.
- **Aucune couleur en dur dans les domaines** (un test le vérifie). Listes d'apparence identiques entre `Apparence.gs` et `noyau/apparence.js` (un test le vérifie).
- **Pas de `</script` dans un JS inliné** : la construction refuse.
- **Tests** : objets du contexte `vm` → `JSON.parse(JSON.stringify())` avant `deepStrictEqual`. Playwright : `text=` est ambigu dans les modales, utiliser `.modale button:text-is("…")`. Attendre les transitions (`waitForFunction`). Les captures pleine page déforment les éléments fixes.
- **Repeints tardifs** : un rappel asynchrone doit vérifier que sa vue est encore affichée (`if (!zone.querySelector('#contenu')) return`).
- **Ne jamais commiter les sources v19** (code privé) : le push a été refusé. Le zip est dans `/root/.claude/uploads/c115eb18-…/17720812-AutoPilot-v19.zip`. Il est dézippé dans le scratchpad (`src/`, `split/`), qui est éphémère : redézipper si besoin.
- **Commits** : messages en français, avec en fin `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` et `Claude-Session: https://claude.ai/code/session_013Gg7VzqEAHGwZuk8W8VeDZ`. Pousser sur `ccr-ee6ff60d-6oyl5u`. Un hook exige que tout soit commité et poussé en fin de tour.
- **Agents et workflows (consigne de l'utilisateur)** : régler pour chaque agent le niveau de réflexion (`effort`) et le modèle selon le besoin. Tâches mécaniques (recherche, extraction, captures) : `effort: 'low'`, modèle léger (`haiku` ou `sonnet`). Relecture courante : `sonnet`, `effort: 'medium'`. Vérification adversariale, sécurité, conception : modèle de la session, `effort: 'high'` ou plus.
- **Utilisateur** : il écrit en français, veut des réponses directes et structurées. Les questions se posent « en dynamique » (AskUserQuestion). Il teste sur téléphone (Android) dans l'app Claude.

## 7. État du Terrain (inventaire AT)

| Fait | Fonctionnalités AT |
|---|---|
| Cockpit (rubriques, forçages, chiffres, agenda + rattachement, mails liés, journal, saisie rapide, filtres) | F38–F42 |
| Saisie rapide, tableau de bord, statuts, archivage, reports tracés | F58–F60, F62, F63 |
| Carte d'action et d'info : notes en fil (réponse, suppression), photos | F61 |
| **Photos** : 📷 caméra, 🖼️ galerie (plusieurs), coller (Ctrl+V) et déposer dans « Modifier », glisser sur la carte, légende, visionneuse, suppression. Hors ligne : IndexedDB + file, envoi au retour du réseau. Drive : `Affaires/<code>/Suivi chantier/Photos/` | F23, F24, F28 |
| CR par projet, Contrôle / Générer + PDF Drive, numérotation, **photos au CR** (Compact / Normal / Grand) | F65–F67 |
| **CR par responsable** : tous projets, non numéroté, rouge propre à chaque personne, journal 30 jours | F68 |
| Apparence (taille, plein soleil), sauvegarde auto, badge d'état, conflit | F03–F05, F08 |
| Partiel | F06 (multi-appareils → file + conflits) |

**Reporté, à reprendre plus tard (photos et CR)** :
- annotation d'une photo (F25 : flèches, cercles, texte, « garder l'original ») ;
- import depuis Google Drive ☁ (F27) ;
- visuel HTML / SVG 🧩 (F26) ;
- export Google Docs des CR (F72) ;
- « 📤 Archiver » le CR, et 📎 pièces jointes venues des outils.
- CR : la voie de secours « PDF par un Google Doc » de la v19 (convertirCr_, service avancé Drive) n'est pas reprise ; si la conversion directe échoue, le CR est déposé en HTML (comme la 3e voie v19), avec « Réessayer ».
- CR émis : le document imprimé est gardé en mémoire pour la session (v19 _crHtmlSession) ; après un rechargement, le dépôt différé et la réimpression le refont depuis l'instantané, où la taille des photos et l'en-tête sont figés à l'émission (v19 : file localStorage, ou « à réimprimer depuis l'aperçu »).
- Suivi chantier, menu ☰ : « 🕓 Historique des versions » ouvre le journal de l'affaire ; revenir à une version précédente attend que le serveur garde des versions (écran Administration). « 📎 » (pièces envoyées par la boîte à outils) attend le module Outils. L'import JSON IA ne crée pas un projet inconnu (en v19 : question puis création) : il faut passer par « ＋ Nouveau chantier ». La sauvegarde .json est celle du projet ouvert ; elle ne porte que la référence des photos (l'image reste dans Drive) et l'import n'en reprend pas ; une sauvegarde v19 est refusée (aucune migration).
- Affaires : « 📇 Mettre à jour l'index IA » (AT-F53, avec l'Administration) ; dans le rapport d'archivage d'une affaire, les publications par application et les retours AutoProcess / PLC IO Lite non repris (avec ces modules) ; usine et zones du « ＋ Nouveau chantier » (avec l'Organisation).

**Choix v2 qui corrigent la v19 (photos et CR par responsable)** :
- le rouge par personne repose sur ce qui lui a été imprimé (`crResp[CLE].vus`, ids des lignes et notes ; `ref` = heure serveur), pas sur un booléen remis à zéro ni sur une heure (passe 4, A1) : un changement de casse d'un nom ne rend plus rouge, la légende n'apparaît que s'il y a du rouge, et l'aperçu est relu après « Générer » ;
- une photo n'entre dans le document qu'avec son image (op `envoyerPhoto`) ; le serveur seul écrit l'id du fichier Drive ;
- une suppression ou une légende hors ligne part dans la file comme toute saisie (en v19, la suppression Drive n'était jamais rejouée) ;
- la transparence d'une capture PNG devient blanche (noire en v19) ;
- Suivi chantier : ↩ Annuler ne revient pas sur une photo (ajout, légende, suppression : fichiers Drive) ; une action supprimée garde ses photos et ↩ la remet avec elles (copie des 30 dernières suppressions dans le document) ;
- Suivi chantier : une note de l'agenda liée à un rendez-vous apparaît sous ce rendez-vous et dans « Notes du journal à traiter » (comme en v19).
- CR du projet, rouge « nouveau / ● clôturée / ● était le » (N1) : jugé, comme en v19 (`etat` de crEmettre_), sur ce qui a été imprimé (`e.vus` : statut et échéance de chaque élément, notes), et pour ce qui n'y était pas sur l'heure du serveur à l'émission (`e.ref`) ; `e.le` (heure de l'appareil) ne sert qu'à l'affichage, au nom du PDF et à « édité le ». Un CR imprimé hors ligne ou à une horloge décalée ne laisse donc rien en rouge à tort ; ce qu'un collègue a écrit et que l'appareil n'avait pas encore reste « nouveau » au CR suivant (v19 : isNew gardé). Les actions archivées et les éléments supprimés au moment de l'émission y sont aussi notés (v19 : isNew remis à zéro sur tout le projet) : remis par ↩ après le CR, ils ne redeviennent pas « nouveaux ». Une action absente du CR imprimé (créée après) n'est jamais « ● clôturée » ni « ● était le » (v19 crChangements_ : `if (!e) return;`). Un instantané sans id de note (client plus ancien, file hors ligne rejouée) : ses notes se jugent sur `e.ref`.
- Cockpit, rubrique « En cours » (ajout v2, N9) : une action en cours datée d'aujourd'hui ou plus tard est rangée par son échéance (Aujourd'hui, Demain, Cette semaine, « 📅 Semaine prochaine » d'À surveiller) et compte dans les « ⚠ N actions dues » de l'agenda, comme en v19 (synMesurerChantier_) ; « Sous 3 j » mène donc à toutes ses lignes. « En cours » ne garde que les autres actions en cours : sans échéance, échéance passée (jamais « en retard », comme en v19) ou au-delà de la semaine prochaine (absentes du Cockpit v19).
- Pose d'un shunt : « Posé par » (80 caractères) reste vide s'il n'est pas saisi, comme en v19 ; la trace `pose.par` garde l'auteur du geste.
- « 🗂 Affaire » (E20, v19 #apAffSel) : un seul sélecteur sous la barre, commun au Cockpit et au Suivi chantier (`ctx.affaire` / `ctx.choisirAffaire`, clé `ap2:affaire` gardée sur l'appareil, filtre d'affichage). Il remplace le filtre « Affaire » propre au Cockpit (ajout v2 retiré : deux réglages pour la même chose). Le sélecteur de projet ne montre que les projets de l'affaire, le projet ouvert hors de l'affaire reste marqué « — hors affaire », et le bandeau « Un seul projet dans l'affaire X : « P ». L'ouvrir ? » (Ouvrir / Non, « Non » retenu jusqu'au prochain choix d'affaire) s'affiche dans l'en-tête du Suivi (en v19 : en bas de l'écran).
- « Modification non enregistrée sur « P » » (N2, v19 ckAvantChangement_) : en v2 un changement d'onglet du menu remplace la vue (en v19, chaque module restait ouvert dans son cadre). La garde (`ctx.avantDeQuitter`, appelée par la coquille avant tout changement de page) protège donc aussi le passage à un autre module (« Avant d'ouvrir une autre page »), en plus du changement de projet (sélecteur, bandeau, « ＋ Nouveau chantier », Ouvrir du Cockpit) et des deux imports. « Rester » remet le sélecteur et l'adresse.

### Interventions (v19 AT_Interventions) — tranches T1 (données, règles, serveur, magasin), T2 (écran Liste), T3 (écran Fiche), T4 (photos), T5 (documents) et T6 (« 📋 Faire en intervention ») livrées

| Fait (T1) | Où |
|---|---|
| Règles partagées `INTERVENTIONS_` : document par projet, 13 opérations (créer, modifier par champ, dupliquer, supprimer, renuméroter, lier / délier une action, photos, restaurer), n° INT-AAAA-NNN calculé sur l'appareil et porté par l'op (compteur gravé à l'attribution seulement, pas par un n° saisi à la main comme la v19 ; jamais renuméroté sans geste, doublons annoncés), `fusionnable` (fusion par champ, v19 trois voies ; même valeur des deux côtés ou fiche supprimée des deux côtés : pas de conflit), recherche et filtres, chiffres, temps par site et par mois, noms de fichiers v19, `aValider` (lien Suivi) | `partage/interventions.js` |
| `DocProjet.gs` : mécanique commune des documents « un par projet », extraite de `Chantier.gs` sans changer le chantier (ses tests passent tels quels) ; fichiers photo retirés par différence, garde d'un fichier encore cité, trace pour le propriétaire | `serveur/commun/DocProjet.gs`, `Chantier.gs` |
| `Interventions.gs` : `lire`, `appliquer`, `envoyerPhoto`, `lirePhoto`, `deposer` (PDF dans `Interventions/Rapports`, série d'une fiche, projet homonyme et fichier d'un collègue non touchés, refus ARCHIVE / CONVERSION) ; Bureau et Terrain | `serveur/commun/Interventions.gs`, `Rpc.gs` |
| `Stockage_.modifier` : révision dépassée acceptée quand la fusion le permet (relecture finale sous verrou gardée) | `Stockage.gs` |
| Préchargement : `affaires.tout` rend les interventions de chaque projet en cours (vides sans fichier), un seul listage Drive par affaire | `Affaires.gs` |
| Op chantier `validerParInterventions` (`auto: true`) : action « À valider » quand ses fiches liées sont toutes terminées ; sans effet si déjà fait, terminée, archivée ou info ; ↩ garde la liste. Au serveur, vérifiée sur les fiches du document Interventions lues sous le verrou (`ctx.fichesInterventions`, descripteur `contexte` de DocProjet_) : posée seulement si les fiches liées à l'action y sont toutes « Terminée » et forment l'ensemble transmis, sinon rien (sans refus) | `partage/chantier.js`, `serveur/commun/Chantier.gs`, `DocProjet.gs` |
| Magasin : registre par domaine (`declarer`, `document(s)`, `lireDocument`, `appliquer`, `photo`, `rev` ; alias `chantier*` gardés), file dans sa propre clé et « ⚠ stockage plein », coalescence de `modifierFiche`, conflit d'une écriture directe gardé dans la file (« Réappliquer », comme hors ligne), ops `auto` abandonnées sans bruit, photos d'une fiche (IndexedDB avec domaine et élément, orphelines reprises dans le bon domaine) | `app/noyau/magasin.js`, `photos.js`, `app.js` |
| `imprimerPuis` attend les polices et le décodage des images (3 s au plus) : profite aussi au CR | `app/noyau/chantier-ui.js` |
| Démo : 5 fiches sur 24-117 · Traitement eaux (doublon INT-2026-002, « À suivre » avec point d'attention et REX, fiche liée à « Valider l'échelle LT-101 », fiche sans site ni date de suite) | `outils/dev/demo.js` |

| Fait (T2 : écran Liste) | Où |
|---|---|
| Domaine `interventions` (Bureau et Terrain, menu place 8, icône, onglet court « Interv. »), routes `#interventions` (dernier projet de l'appareil, `ap2:interventions:dernier`, sinon le premier de l'affaire choisie, sinon « + Projet ») et `#intervention/<code>/<prj>` | `app/domaines/interventions/*` |
| En-tête v19 : « Suivi d'intervention · N » (fiches du projet sans filtre, infobulle, masqué sous 560 px) et « ? » (chapitre d'aide), 📤 · ☰ · + Intervention · ⋯ ; menu ⋯ (Échap rend le focus, clic ou focus ailleurs, 2ᵉ clic, focus sur la 1ʳᵉ action) ; panneau ☰ avec les notes v19 mot pour mot | idem |
| Barre projet : sélecteur commun avec le Suivi (`chantierUI.projets / optionsProjets / seulAOuvrir`, sans « ＋ Nouveau chantier »), « — hors affaire », bandeau « Un seul projet dans l'affaire » ; « + Projet » = formulaire commun, bouton « Créer le projet » (C26) | `noyau/chantier-ui.js`, `domaines/affaires/affaires.js` |
| Liste : filtres de session (recherche E1, site, statut, période ; fiche sans date exclue), quatre chiffres (rouge si > 0), liste vide v19 (sans « 📥 IA », E-T2), avis des n° en double (singulier / pluriel), cartes (liseré du statut, date, site, objet ou « Sans titre », durée ou « — », statut en majuscules, extrait, drapeaux ⚠ N° en double · ⚠ Alerte · 💡 REX · ⌨ Prog., « · en attente de synchronisation ») | `interventions.js`, `interventions.css` (jetons seulement) |
| Annonce après relecture (C18) : nouveau groupe de n° en double → un seul toast v19 ; un groupe réglé puis revenu est annoncé de nouveau | idem |
| Rôle lecture (C8) : + Intervention, + Projet, 📤, 🗑, Restaurer masqués ; filtres, ☰ et ⋯ restent | idem |
| Gestes des tranches suivantes présents et grisés (`aria-disabled`, infobulle et toast « Arrive avec la tranche Tn ») : carte → fiche et + Intervention, 🗑 Archiver le projet (T3) ; 📤 et 🖼 Rapport complet (T5) ; 📊 Temps passé, Markdown, REX, CSV, Télécharger, Restaurer (T7) | idem |
| Démo : « Un collègue ajoute une intervention (n° en double) » dans le menu du compte | `outils/dev/demo.js`, `noyau/app.js` |
| Correction en passant : le compte rendu « ✓ … archivée » de 🗄 Archiver… se fermait tout seul au retour sur la liste (modale `garder`) | `noyau/ui.js`, `noyau/app.js`, `domaines/affaires/affaires.js` |
| Réparation T2 : en-tête collant (v19 `.header` sticky) sous les barres collées de la coque (`--haut-colle`, calculée par la coque, zoom « Aa » compris) ; menu ⋯ fermé aussi par un clic sur une de ses actions (v19) ; Retour après l'entrée par le menu ramène à la page d'avant (`ctx.remplacer`, aussi pour le Suivi chantier) ; C30 : document absent de l'appareil et serveur injoignable → « Interventions non lues (hors ligne : pas chargées avant la coupure). », sans chiffres, relu au retour du réseau (`lireDocument(…, strict)`) ; C18 : annonce des n° en double seulement après une relecture venue d'ailleurs (`M.relectures` : une saisie de l'appareil acceptée telle quelle ne compte pas, v19 apExterneInterv) | `interventions.*`, `noyau/app.js`, `noyau/magasin.js`, `chantier.js` |

| Fait (T3 : écran Fiche) | Où |
|---|---|
| Route `#intervention/<code>/<prj>/<id>` (même en-tête et barre projet que la liste) : toucher une carte (ou Entrée) ouvre la fiche en haut de page ; « ← Retour à la liste » et le Retour du navigateur / d'Android ramènent à la liste (fiche ouverte depuis la liste : par l'historique ; ouverte par son adresse : la liste remplace la fiche) ; fiche absente (supprimée ici ou ailleurs) → la liste (v19 render) | `domaines/interventions/interventions.js` |
| Fiche dans l'ordre v19 (I:1270-1324) : objet (« Objet de l'intervention »), 📷 Photo · 🖼️ Galerie (T4) · 🖨 Imprimer (T5) grisés avec l'infobulle v19 en aria-label, ⎘ Dupliquer, 🗑 Supprimer ; Date, Site / client (suggestions des sites), Projet / ligne, Durée (min) (min 0, pas 15), Statut ; avis du n° en double (C15, deux variantes, « Renuméroter celle-ci en INT-… ») ; « ↳ Action du Suivi Chantier : « … » » (texte actuel de l'action, « (supprimée du Suivi) » si elle manque, E16) et ✂ Délier ; N°, Intervenant, Heure d'appel, Arrivée, Fin, Équipement / référence ; 📷 Photos aucune / N (zone de dépôt grisée, T4) ; six rubriques avec aide et placeholders v19 mot pour mot, bloc « État final et suite » (cinq états finaux) ; fonds rosé / vert du point d'attention et du REX par jetons | idem, `interventions.css` |
| Enregistrement continu (C2, C32) : chaque frappe est projetée et rangée dans la file aussitôt (saisie « retenue » du magasin, fondue en une op `modifierFiche` portant la valeur vue avant la frappe), sans repeindre la fiche ; envoi à la sortie du champ, en quittant la page (`ctx.avantDeQuitter`), onglet masqué ou fermé, au plus tard 10 s après la première frappe ; une autre écriture du document la fait partir d'abord. Statut et état final : un geste envoyé tout de suite ; le statut repeint la fiche (v19). N° saisi : l'avis seul est redessiné. Relecture venue d'ailleurs pendant une saisie : repeinte dès la sortie du champ, même vers un autre champ de la fiche (v19 apExterneInterv : render au blur ; curseur gardé dans le champ touché) ; fusion par champ, rien de perdu ; la valeur vue avant la frappe est comparée telle que les règles la gardent (texte rogné, durée en nombre : `fusionnable`) | `interventions.js`, `noyau/magasin.js` (`retenir`, `M.envoyer`, ↻ et « Synchroniser maintenant » libèrent aussi) |
| + Intervention (v19 btnNew) : datée du jour de l'appareil, « En cours », n° `numeroSuivant` et `creeLe` portés par l'op (C7), toast « Intervention créée », la fiche s'ouvre ; ⎘ Dupliquer : toast « Dupliquée », la copie s'ouvre (règles T1) ; 🗑 Supprimer : « Supprimer cette intervention ? Action irréversible. », toast « Supprimée », retour à la liste ; Renuméroter : question v19 mot pour mot, toast « Renumérotée : … » ; ✂ Délier : question v19 (« La fiche reste ; l'action n'en tiendra plus compte. »), lien mis à null | idem |
| 🗑 Archiver le projet (choix 2) : l'archivage commun (Affaires E4, `AP2.affaires.archiverProjet(…, { outil: 'interventions', n })`), question v19 « Archiver le projet "X" et ses N intervention(s) ? » suivie de ce que fait la v2 (« le projet sort des sélecteurs ; ses documents restent dans Affaires/<code>/ ») ; puis, comme la v19 (prjEnvoyerAvantArchive, E-107), ce qui attend l'envoi **dans n'importe quel module** (Suivi chantier comme Interventions, aussi depuis le Suivi et les Affaires) est envoyé et attendu (`M.envoyerProjet`) ; refus « Archivage annulé : … Rien n'a bougé » seulement si une saisie reste (hors ligne, refus, conflit) ; le projet sort de tous les sélecteurs ; Interventions rouvre le premier projet restant (v19) | `domaines/affaires/affaires.js`, `interventions.js` |
| Réparation T3 : Tab ou toucher vers un autre champ repeint la fiche quand une relecture attend (la valeur du collègue n'est plus écrasée sans conflit) ; « Thomas␣ » ou « 0120 » vus avant la frappe ne font plus de faux conflit ; créations de fiches l'une après l'autre (n° calculé sur le document qui contient la précédente : double clic sur ⎘, ⎘ puis +, jamais le même n°) et ⎘ désactivé pendant l'écriture ; 🗑 Archiver le projet envoie d'abord ce qui attend (v19) ; un conflit d'une saisie faite en ligne ne dit plus « pendant que vous étiez hors ligne » ; les tests de l'écran qui cherchaient du texte dans le source sont remplacés par des essais du parcours (op de création, envoi au bout de 10 s, onglet masqué, pagehide) | `interventions.js`, `partage/interventions.js`, `noyau/magasin.js`, `domaines/affaires/affaires.js` |
| Rôle lecture (C8) : champs désactivés ; ⎘, 🗑, 📷, 🖼️, zone de dépôt, Renuméroter, ✂ Délier masqués ; 🖨 reste | `interventions.js` |
| Téléphone 390 px : rien ne déborde, cibles de 44 px, grilles sur une colonne (heures par deux) | `interventions.css` |
| Aide : chapitre Interventions, « La fiche » | `domaines/aide/aide.js` |

| Fait (T4 : photos de la fiche, v19 renderGalerie / ajouterImages) | Où |
|---|---|
| 📷 Photo (caméra arrière, `capture=environment`, une photo) et 🖼️ Galerie (plusieurs) actifs, infobulles v19 (« Prendre une photo », « Choisir une photo du telephone ») ; zone de dépôt : toucher (ou Entrée) ouvre la galerie, glisser-déposer (zone en surbrillance) ; Ctrl+V sur l'écran fiche seulement (écouteur du document, comme la v19 ; rien sur la liste) | `domaines/interventions/interventions.js` |
| Réduction 1400 px JPEG 0,82, rangée sur l'appareil (IndexedDB, domaine `interventions` et fiche), puis envoyée par la file (`interventions.envoyerPhoto`) dans `Affaires/<code>/Interventions/Photos/` ; hors ligne : « à envoyer » sur la vignette, image affichée depuis l'appareil, envoi au retour du réseau ; toasts v19 « 1 photo ajoutée » / « N photos ajoutées » (sans ✓, suivis de « (sur cet appareil, …) » si différée) ; un fichier qui n'est pas une image (déposé ou choisi) est ignoré sans message, comme la v19 (au Suivi, la v2 le signale) | `noyau/chantier-ui.js` (gestes communs, paramètre `domaine`), `noyau/magasin.js`, `noyau/photos.js` |
| Vignettes v19 (grille de 130 px, image recadrée de 94 px, « ⏳ chargement… », légende « Légende… », ✕ en haut à droite) ; image de l'appareil, sinon lue au serveur (`interventions.lirePhoto`) ; « 📷 Photos N » ; visionneuse (image seule, sans légende, comme la v19 ouvrirImage ; toucher ou Échap ferme) ; la fiche est repeinte quand une photo arrive sur Drive | `interventions.js`, `interventions.css` (jetons seulement) |
| Légende enregistrée en quittant le champ, et aussi en changeant de page, onglet masqué ou fermé (le champ est quitté avant) ; ✕ : « Supprimer cette photo ? » (v19), fichier à la corbeille de Drive (sauf fichier d'un collègue : il reste, un message le dit) ; une photo jamais envoyée supprimée hors ligne : envoi annulé sur place (mécanique du chantier) | `interventions.js`, `chantier-ui.js` |
| E2 : une fiche supprimée emporte ses photos : fichiers à la corbeille (serveur, T1) et images effacées de l'appareil une fois la suppression acceptée (`emporte` du registre du magasin, noté avec l'op dans la file : survit à un rechargement) ; rien n'est effacé tant que le serveur n'a pas accepté | `noyau/magasin.js` |
| Rôle lecture : vignettes, légendes (texte) et visionneuse ; ni 📷, 🖼️, zone, légende modifiable ni ✕. Téléphone 390 px : deux vignettes par ligne, ✕ et légende de 44 px | `interventions.js`, `interventions.css` |
| Aide : chapitre Interventions, « Photos » de la fiche | `domaines/aide/aide.js` |
| Réparation T4 : une légende quittée pendant que son envoi est en vol (deux légendes de suite, puis un autre champ ; ou relecture d'un collègue pendant la frappe) reste affichée : la fiche la garde jusqu'à la réponse (refusée, elle revient à la valeur enregistrée) ; plus de toast pour un fichier qui n'est pas une image ; visionneuse sans légende | `interventions.js`, `noyau/chantier-ui.js` |

| Fait (T5 : documents, v19 imprimerFiche_, ficheDocumentHtml_, crDocumentHtml, btnArchiveCR, exportHtml, apDeposerImpression_) | Où |
|---|---|
| D1 « Rapport d'intervention » (fiche client), mise en page v19 mot pour mot : A4, marges 14 / 14 / 16 mm, 10,5 pt ; onglet « Rapport d'intervention <n°> — <objet> » ; filet 4 px #cfd4da, h1 « Rapport d'intervention n° <n° \| (sans n°)> », objet ou « Sans objet » ; cartouche de 8 lignes (« — » gris italique si vide) ; cadre d'état final vert / rouge / ambre / tirets « État final non précisé » ; blocs remplis seulement (État observé à l'arrivée, Objectif, Ce qui a été fait, Modifications logicielles, ⚠ Point d'attention) ; « Suite à donner : … — par … \| qui ? — pour le … \| quand ? », « aucune. », « non précisée » ; photos 56 mm, légende 8,5 pt ; visas « Pour le client » \| « Pour l'intervenant » (nom prérempli) ; pied « Rapport d'intervention n° X du … — édité le … à HH:MM · page n / N » dans la marge et `div.pied` de secours ; REX jamais imprimé | `app/noyau/interventions-docs.js` (couleurs du papier hors des domaines ; `<\/script>`) |
| 🖨 Imprimer (fiche) : n° attribué s'il manque (année de la date, enregistré même si l'on s'arrête ensuite, v19 save d'abord) ; n° en double, enchaînement exact C16 (moins récente : une question ; la plus récente : « OK = la renuméroter en … puis continuer. Annuler = autre choix. » → renumérotée sans autre question, toast « Renumérotée : … » ; Annuler → « Imprimer quand même … qui est en double ? ») ; « Pour que le client comprenne la fiche, il manque : … Imprimer quand même ? » (ordre v19) ; « N photo(s) … manqueront à la fiche » ; impression (polices et images attendues) ; refusée → toast, **pas de dépôt** ; sinon dépôt après l'ouverture de l'impression ; fiche repeinte | `domaines/interventions/interventions.js` |
| File des dépôts : IndexedDB `ap2-depots:<cible>:<email>`, clé `interventions\|<code>/<prj>\|<série ou nom>` (réimpression = entrée remplacée), rejeu après chaque synchronisation (démarrage, retour du réseau) même après rechargement (une reprise ne renvoie pas un document en cours d'envoi) ; bandeaux v19 empilés en haut (✓ vert 8 s, ⚠ rouge persistant « Gardé sur cet appareil, renvoyé tout seul au retour du réseau », ⚠ « pas déposé … : cause » + Réessayer, ℹ projet archivé), ✕ de 44 px, jetons de couleur seulement ; avertissement du serveur (ancien PDF d'un collègue laissé, C5) ajouté au bandeau vert ; délai de 300 s pour la conversion (un dépassement n'est pas une coupure) | `app/noyau/depots.js`, `ui/coque.css`, `noyau/magasin.js` |
| D2 / D3 « Rapport complet » de la liste filtrée, mise en page v19 (titre « Interventions[ — site] », « N intervention(s) · … cumulées · export du … », filet 2 px, 820 px, 14 px, une section par fiche par date décroissante, « Sans date » / « Sans titre », méta, blocs dont ⚠ et 💡 REX (choix 3), photos 250 px, pied @page 15 / 15 / 17 mm) ; 📤 : sans fenêtre, « Rien à déposer », `interventions-rapport-<projet nettoyé>-AAAA-MM-JJ.pdf` ; ☰ › 🖼 : « Rien à exporter », « … manqueront au rapport. Continuer quand même ? », `interventions[-site]-AAAA-MM-JJ.html`, toast « Rapport complet exporté » | `interventions-docs.js`, `interventions.js`, `ui.telecharger` (`noyau/ui.js`) |
| Corrections v19 (V4, V12, V13) : le rapport complet dit ses filtres (« · filtres : statut …, 30 derniers jours, recherche « … » », règle `texteFiltres`), porte une 2ᵉ ligne (N°, Intervenant, Heures, Équipement, État final, Suite) et un pied de secours | `partage/interventions.js`, `interventions-docs.js` |
| Rôle lecture : 🖨 imprime sans attribuer de n°, sans proposer de renuméroter, sans déposer ; 📤 absent ; 🖼 reste | `interventions.js` |
| Aide : chapitre Interventions, « Documents » | `domaines/aide/aide.js` |
| Tests : mise en page D1 / D2 (vm), `texteFiltres`, images ; file des dépôts sur le vrai serveur (en ligne, hors ligne puis retour, réimpression, rechargement, réponse perdue, refus, projet archivé) ; parcours navigateur complet (questions dans l'ordre, refus d'impression, hors ligne, 📤, téléchargement, photos, lecture) | `tests/interventions-documents.test.mjs`, `tests/navigateur.mjs` (une base IndexedDB par nom), `tests/interface.spec.mjs` |

| Fait (T6 : « 📋 Faire en intervention », v19 L1-AT-77, CH:2403-2484, IV:802-888) | Où |
|---|---|
| Bouton « 📋 Faire en intervention » (contour et texte « à valider », 44 px) dans les gestes de la carte, après la pastille et 💬, sur toute action non terminée (« À valider » compris), avec le droit d'écriture et seulement si Interventions est dans la cible (`ctx.domaine`, C10). Clic : l'action est relue (existe, action, non archivée, non terminée), la demande posée en mémoire (une seule ; une nouvelle remplace l'ancienne), Interventions s'ouvre sur le projet, toast « Projet X ouvert » (v19 ouvrirDepuisSynthese_) ; rien n'est écrit | `noyau/chantier-ui.js` (`demanderIntervention`), `domaines/chantier/chantier.js`, `ui/coque.css` |
| Bandeau « Demande du Suivi Chantier : action « … » » (200 caractères + « … »), en liste comme dans une fiche, sur le projet de la demande seulement, recalculé à chaque repeinture ; masqué en lecture. Créer la fiche (demande effacée d'abord : un double clic n'en crée qu'une) : objet = 120 premiers caractères, objectif = la description, En cours, site s'il est unique parmi les fiches du projet, « Projet / ligne » = le projet, n° suivant et heure de l'appareil portés par l'op, lien ; toast « Fiche créée pour l'action du Suivi Chantier », la fiche s'ouvre. Lier une fiche existante ▾ (`aria-expanded`) : fiches libres « n° · date · titre » (« sans n° », « sans date »), sinon « Aucune fiche libre dans ce projet (toutes servent déjà une action). » ; toast « Fiche liée à l'action du Suivi Chantier », la vue est repeinte sans ouvrir la fiche. Ignorer : rien n'est écrit | `domaines/interventions/interventions.js`, `interventions.css` |
| Lignes sous l'action « 📋 <n° \| sans n°> · <jj/mm/aaaa> · <statut> » (date omise si vide, brute si pas ISO), lues dans la copie de l'appareil (E20) ; aussi sur une action terminée et en lecture | `partage/interventions.js` (`ligneSuivi`), `chantier-ui.js` (`lignesInterventions`) |
| Règle « toutes les fiches liées terminées → À valider » (`C.verifierInterventions`, règle partagée `aValider`, op chantier automatique `validerParInterventions` de T1) : au geste fait dans Interventions (statut, Créer, Lier, ✂ Délier, suppression d'une fiche liée) et à chaque affichage du Suivi chantier de ce projet (tout onglet), jamais par le Cockpit (C3) ; droit d'écriture et domaine présent ; rien pour une action dont le « ✏ Modifier » est ouvert avec un champ modifié (v19 ckEditionModifiee_) ; une seule op en vol par action et ensemble de fiches ; remise « À faire » : pas reforcée tant que le même ensemble reste terminé (intervValidees) ; toast « N action(s) à valider : interventions terminées » qui ne compte que les actions qui n'étaient pas « À valider ». Pas de retour arrière automatique (choix 4, v19) | `chantier-ui.js`, `chantier.js`, `interventions.js` |
| « 📋 interventions non relues » : une seule mention en tête des actions (E15), seulement si les fiches du projet sont absentes de l'appareil et illisibles au serveur (C30) ; relues au retour du réseau | `chantier.js` |
| Cockpit (lecture seule) : dans « À débloquer », après les « À valider » de chaque projet (v19 rang 6), une ligne « Intervention à suivre » par fiche « À suivre » : objet ou « Sans titre », détail « Intervention à suivre · <point d'attention> » (E17), seul ↗ Ouvrir, qui mène à la fiche (E17) avec « Projet X ouvert » ; gardées par le filtre « Lignes » (sans responsable, v19) ; le compteur de la rubrique les compte (v19 ck-n), la puce « À valider » non (v19) ; absentes sans le domaine | `domaines/cockpit/cockpit.js`, `partage/interventions.js` (`fichesASuivre`) |
| Démo : l'action « Valider l'échelle LT-101 » est passée « À valider » par sa fiche terminée (op `validerParInterventions`, plus de statut posé à la main) | `outils/dev/demo.js` |
| Aide : Suivi chantier (📋 Faire en intervention, lignes, « À valider »), Interventions (Demande du Suivi Chantier), Cockpit (Intervention à suivre) | `domaines/aide/aide.js` |
| Tests : `ligneSuivi`, `fichesASuivre` ; demande sans écriture, règle sur le vrai magasin et le vrai serveur (une op par action, deux appels rapprochés, toast, déjà fait, remise « À faire », ensemble qui change, pas de retour arrière, lecture, domaine absent, ✏ modifié, hors ligne) ; parcours navigateur (Cockpit : ligne, ↗ Ouvrir, aucune écriture ; Suivi : règle à l'affichage, lignes, pastille ; bouton, bandeau, Créer, statut Terminée, Ignorer, Lier ; lecture ; domaine absent ; non relues hors ligne puis relues ; 390 px) | `tests/interventions-regles.test.mjs`, `tests/interventions-lien.test.mjs`, `tests/interface.spec.mjs` |

**Écarts T6 (volontaires)** :
- Déclencheurs de la règle : la v19 relisait les fiches au serveur (ouverture du projet, retour sur l'onglet, focus, `visibilitychange`, signal `intervLiee`, au plus une fois par 3 s) avant de l'appliquer. La v2 aussi, en ligne : le Suivi relit le document Interventions à l'ouverture du projet, au `focus` et à `visibilitychange`, et n'applique la règle qu'une fois la relecture faite ; hors ligne, la copie de l'appareil sert (projetée, puis envoyée). Au geste Interventions, la copie de l'appareil sert, sauf si une saisie des fiches du projet est en conflit ou refusée (rien n'est envoyé). Dans tous les cas, le serveur revérifie sur ses propres fiches : une copie périmée ou un passage « Terminée » refusé ne pose jamais « À valider » (réparation T6). Le Cockpit n'écrit jamais (C3, comme la v19). L'op est automatique : jamais de fenêtre, abandonnée sans bruit sur conflit ou refus, rien tant qu'une saisie du chantier attend un choix (v19 : rien si la synchro est en conflit).
- Toast « N action(s) à valider… » affiché aussi quand la règle part d'un geste fait dans Interventions (v19 : affiché dans le cadre du Suivi, alors masqué).
- Défaut liens n°3 corrigé : la suppression d'une fiche liée relance la règle (v19 : le Suivi n'était pas prévenu). Défauts n°2 (pas de retour arrière, choix 4), n°4 (lien orphelin : ✂ Délier reste le geste ; une fiche liée à une action supprimée n'est pas « libre »), n°6 (délier peut reforcer « À valider ») et n°10 (site déduit des fiches qui ont un site) conservés.
- E15 : une mention « 📋 interventions non relues » en tête, seulement si les fiches sont illisibles (v19 : sur chaque carte ouverte dès qu'une lecture ratait). E18 : pas de « — » final au bandeau. E20 : lignes lues sur l'appareil (v19 : visibles seulement après l'envoi). E17 : le Cockpit mène à la fiche et met l'alerte en détail.
- C25 : pas de puce de plus au Cockpit (v19 : 7 indicateurs) ; la puce « À valider » ne compte pas les interventions (v19 cpt.avalider), le compteur de la rubrique « À débloquer » les compte (v19). Le compteur séparé v19 `cpt.interv` (« Interv. à suivre ») est celui de la feuille Ma journée, reporté avec elle.
- Rôle lecture (absent en v19) : ni bouton ni bandeau ; les lignes 📋 restent.
- Le bouton n'existe que si Interventions est dans la cible (C10 ; v19 intActif_ : synchro active et un document par projet).
- Un « ✏ Modifier » modifié au moment du clic : la fenêtre « Modification non enregistrée » vient avant d'ouvrir Interventions (v2, N2) ; « Rester » : on reste, la demande reste en mémoire et le bandeau s'affichera à la prochaine ouverture du projet dans Interventions (v19 : l'onglet basculait sans question, la demande restait aussi en attente).

**Écarts T5 (volontaires)** :
- Impression dans un cadre caché de la page (`imprimerPuis`, comme le CR) au lieu d'une fenêtre : le message v19 « Fenêtre d'impression bloquée : autorise les fenêtres… » devient « Impression refusée par le navigateur. » ; dans les deux cas rien n'est déposé.
- Les `confirm()` v19 deviennent des fenêtres au même texte et aux mêmes boutons (OK / Annuler), avec un titre court (« N° en double », « Fiche incomplète », « Photos manquantes »).
- Photos embarquées réduites à 680 px (taille d'impression, comme le CR) au lieu de l'image de 1400 px du cache v19 : même rendu, document plus léger (25 Mo au plus). « Pas encore chargée » = absente de l'appareil et illisible au serveur (hors ligne) ; v19 : absente du cache mémoire.
- Dépôt : une seule voie de conversion (PDF par HtmlService, C31) ; plus de bandeau orange « déposé en HTML » ni de « via Google Doc, mise en page sommaire ». Un bandeau par document (le vert remplace le rouge du même document ; v19 : empilés). Pas de bandeau « n'est pas dans la liste des projets » (projet v2 toujours connu par son id) ; projet archivé : le refus du serveur (ℹ).
- File : IndexedDB au lieu de localStorage (le document embarque ses photos) ; un échec définitif quitte la file (v19 aussi) ; « Réessayer » le renvoie.
- Rôle lecture (absent en v19) : impression sans n° attribué ni dépôt.
- Nom du fichier téléchargé : accents du site gardés (E13, règle T1) ; le Chromium des tests remplace un nom non ASCII par « download » : **à vérifier sur un vrai déploiement** (repli : la règle v19, `[^a-zA-Z0-9_-]` → `_`).
- Pas de charte d'entreprise (commune, à venir, E-T3) : couleurs neutres v19, ni logos ni nom d'émetteur.

**Écarts T4 (volontaires)** :
- Légende : enregistrée en quittant le champ (comme les cartes du Suivi), en changeant de page, onglet masqué ou fermé ; v19 : à chaque frappe (document entier envoyé).
- ✕ : le `confirm()` v19 devient une fenêtre « Supprimer la photo » au même texte, suivie de ce que fait la v2 du fichier Drive. Pas de toast « Photo supprimée » (v19 : aucun).
- Photo indécodable refusée (« Image illisible… », C36, comme le chantier) ; v19 : gardée sans réduction.
- Photo ajoutée à une fiche déjà absente de la copie de l'appareil : refus « Photo non enregistrée : … » et image effacée (v19 : « Photo non rattachée… ») ; supprimée ailleurs pendant l'envoi : refus du serveur, la photo reste sur l'appareil (fenêtre Synchronisation : Réessayer ou Abandonner), jamais effacée sans accord.
- Ctrl+V : du texte collé dans un champ reste au champ même si le presse-papiers porte aussi une image (copie Office) ; v19 : l'image était prise.
- Une photo ajoutée pendant qu'on tape dans un champ de la fiche apparaît en quittant le champ (C32 : une frappe ne repeint jamais la fiche) ; v19 : repeinte tout de suite, curseur perdu.
- Visionneuse : bouton Fermer (✕, en haut à droite : le focus y est posé pour le clavier et le lecteur d'écran) ; v19 : fermeture au toucher seulement. Toucher ou Échap ferme aussi.
- Vignette : image de l'appareil, sinon lue par `interventions.lirePhoto` (pas d'URL directe Drive, comme le chantier).
- Images de la fiche supprimée : une photo encore en cours de téléversement direct au moment de la suppression n'est pas dans la liste notée ; son image, marquée envoyée, quitte l'appareil avec le plafond du cache (60 images), pas tout de suite.

**Écarts T3 (volontaires)** :
- Enregistrement : v19 envoie le document entier après chaque frappe (socle) ; v2 range une op par champ, envoyée à la sortie du champ ou au plus toutes les 10 s (C2, journal de l'affaire non noyé). La copie de l'appareil, elle, suit chaque frappe, comme en v19.
- Un même champ changé des deux côtés donne la fenêtre « Synchronisation » commune (Réappliquer / Abandonner) au lieu de la fusion du socle v19 ; jamais de perte.
- Les `confirm()` v19 deviennent des fenêtres `ui.modale` au même texte (titre court ajouté : « Renuméroter », « Supprimer l'intervention », « Délier la fiche », « Archiver le projet »).
- 🗑 Archiver le projet : le refus « dernier projet du module » (v19 prjArchivageSeul_ : archiver le dernier projet faisait apparaître « DEFAUT ») est sans objet en v2 (pas de projet inventé : « Aucun projet en cours » + « + Projet »), comme pour le Suivi chantier ; les documents ne sont pas déplacés sous `zz-<nom>` mais restent dans le dossier de l'affaire (archivage de projet v2, E4).
- Infobulles v19 des boutons grisés (📷, 🖼️, 🖨) portées par `aria-label` tant que leur tranche n'est pas livrée (l'infobulle visible dit « Arrive avec la tranche Tn », règle C35).
- Valeur refusée par les règles (durée hors de 0–100000 min ; la v19 enregistrait tout sans contrôle) : rien de la frappe ne reste, ni un début accepté en chemin (200000 ne laisse pas 20000) — l'appareil revient à la valeur d'entrée dans le champ ; le champ garde la frappe signalée (`aria-invalid`) tant qu'on y est, puis est remis à la valeur enregistrée en sortant ; un seul toast par champ (correction de l'audit après T3, n° 1). Corrigée avant de sortir, la valeur valide est gardée. `max` porté par le champ Durée. Une saisie continue revenue à sa valeur d'entrée (frappe refusée remise au départ, « 1505 » puis Retour arrière) ne laisse aucune op : le champ est retiré de l'op fondue, et l'op de la file s'il ne lui reste rien — rien ne part, et la valeur d'un collègue sur ce champ ne devient pas un faux conflit (audit T3, exactitude).
- Refus d'archivage : la fin de phrase v19 « réessaie quand le badge affiche « ✓ sauvé » » est reprise mot pour mot (Suivi, Interventions, Affaires : le badge v2 affiche le même « ✓ sauvé HH:MM »).

**Écarts T2 (volontaires, mineurs)** : l'annonce des n° en double compare à la dernière version vue par le module pendant la session (le premier affichage n'annonce pas les doublons déjà là ; v19 : mémoire vide au chargement) ; un site filtré absent du projet ouvert reste dans la liste « site » (v19 : « Tous les sites » affiché alors que le filtre restait actif) ; le bandeau « Un seul projet dans l'affaire » est dans l'en-tête (v19 : en bas de l'écran), comme pour le Suivi.

**Reporté (tranches suivantes du plan)** :
- photos de la fiche : ✎ Annoter (F25), ☁ Drive (F27) et 🧩 Visuel (F26), avec les reports communs ci-dessus (boutons absents) ;
- écrans : temps passés, exports texte et sauvegarde / restauration (T7) ;
- T6, avec les modules à venir : le compteur « Interv. à suivre » et les fiches « En cours » / « À suivre » de la feuille Ma journée et de la Passation (v19 apJourneeModele, feuille de passation) ;
- T5, non fait ici : la vérification **sur un vrai déploiement Apps Script** que l'iframe laisse passer les téléchargements (🖼, et les exports T7) et le nom accentué ; que la conversion PDF de HtmlService rend la mise en page (le pied dans la marge n'y est pas géré : le pied de secours `div.pied` est alors imprimé) ;

## 8. Prochaines étapes, dans l'ordre proposé

1. **Module Interventions**, puis **Faire en intervention** (AT-F64) : le lien Suivi → Interventions → retour « À valider ». **Relire d'abord l'inventaire et le déroulé v19.**
2. **Ma journée** (AT-F43/F44) : feuille de route imprimable, puis un PDF à 6 h par déclencheur temporel (installé par l'admin ; règles partagées déjà côté serveur).
3. **Module Essais** (AT Essais + AC) : campagnes, essais de boucle, punch list, PV.
4. **Passation**, **Dossier de projet** (AT-F45/F46).
5. **Écran Administration** : rôles, versions de l'interface, diagnostic.
6. Les reports photos et CR listés au § 7 (annotation en tête).
7. Puis le Bureau : E/S et automates (PIO), Process (AP), Réseau (AA, RA), Contrôle (AC), Carte (CA).

**Procédure à chaque étape** : relire l'inventaire et le déroulé v19 → coder (règles partagées si la logique est commune) → tests Node + parcours navigateur → revue adversariale (Workflow) → captures (ordinateur et téléphone 390 px) → commit et push → republier la démo → **mettre à jour le tableau de suivi**.

## 9. Questions ouvertes à l'utilisateur

- Valeurs d'apparence à garder, et préréglage par défaut de Bureau et de Terrain.
- Suite du Terrain : **Interventions** (avec « Faire en intervention »), ou **module Essais** d'abord ?
- Forçages actifs dans le CR : ajoutés en v2 (absents en v19). À confirmer.
