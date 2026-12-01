# AutoPilot v2 — Bureau et Terrain

Logiciel **neuf**, sans migration depuis la v19. Il y a **une seule base de code** et **deux projets Apps Script** (Bureau, Terrain). Les deux partagent le même dossier Drive « AutoPilot v2 ».

```
v2/
  serveur/commun/   code serveur partagé (identique dans les deux projets)
  serveur/bureau/   Cible.gs du projet Bureau (+ domaines serveur propres au Bureau)
  serveur/terrain/  Cible.gs du projet Terrain
  app/              interface : coquille, kit d'interface (ui/), noyau/, domaines/<id>/
  outils/           construction des deux cibles, démo autonome
  tests/            tests serveur (faux Apps Script) et parcours d'interface (navigateur)
  version.json      version de l'interface et du serveur
```

## Commandes

| Commande | Effet |
|---|---|
| `npm test` | Tests serveur et construction (Node 20+, sans dépendance) |
| `npm run construire` | Produit `dist/bureau`, `dist/terrain` et les démos `dist/dev/*.html` |
| `npm run test:interface` | Construit, puis parcourt la démo dans Chromium (Playwright) |

La démo `dist/dev/bureau.html` s'ouvre directement dans un navigateur. Elle exécute **le vrai code serveur** sur un faux Drive en mémoire, avec des affaires d'exemple, et tout est perdu au rechargement.

## Installer (une fois par projet)

1. Créer le projet Apps Script (« AutoPilot Bureau » ou « AutoPilot Terrain »). Y pousser `dist/<cible>/serveur/`, avec `clasp push` ou en collant les fichiers.
2. Dans l'éditeur, lancer **INSTALLER**. Cela crée (ou retrouve) le dossier Drive « AutoPilot v2 » et vous enregistre comme propriétaire administrateur.
3. Déposer le dossier `dist/<cible>/app/v2.x.y/` dans `AutoPilot v2/_app/<cible>/` sur Drive, puis lancer **ACTIVER_DERNIERE_VERSION**.
4. **Déployer** l'application web : exécuter en tant que l'utilisateur qui accède, accès aux utilisateurs connectés à un compte Google.
5. Partager le dossier « AutoPilot v2 » avec l'équipe (l'application agit avec les droits Drive de chacun). Donner ensuite un rôle à chaque personne (`lecture`, `ecriture`, `admin`) dans la propriété du script `AP2_ROLES`, et bientôt depuis l'écran Administration. **Sans rôle, aucun accès.**
6. **DIAGNOSTIC** vérifie le tout.

## Mettre à jour

- **Interface (cas courant)** : déposer le nouveau dossier `v2.x.y/` sur Drive, puis l'activer. Il n'y a rien à recoller ni à redéployer. Pour revenir en arrière, il suffit de réactiver l'ancienne version. Un fichier retouché ou incomplet est refusé à l'activation comme au service.
- **Serveur (rare)** : `clasp push` sur les deux projets, puis Déployer > Gérer les déploiements > Nouvelle version. Le manifeste d'une interface indique la version minimale du serveur qu'elle exige.

## Domaines en place

| Domaine | Écrans | Serveur |
|---|---|---|
| Cockpit (accueil) | déroulé v19 : bandeau (retards, prochain rendez-vous), forçages actifs et « ＋ Poser un shunt », 7 indicateurs, rubriques par échéance regroupées par projet, « ⚠ À surveiller », journal (→ Action), agenda par jour (rattacher, déplacé, ✎ Noter) ; ne montre que les projets de l'affaire choisie (« 🗂 Affaire » sous la barre, commun avec le Suivi) ; ajouts : saisie rapide, mails liés | `agenda.evenements`, `mails.lies` (lecture seule, compte de l'utilisateur) |
| Suivi chantier | déroulé v19 Saisie → Suivi → CR : saisie rapide (responsable, échéance), ↩ / Ctrl+Z, menu ☰ (sauvegarde .json, import JSON IA, projets), Suivi en une colonne (forçages et notes à traiter, actions, rendez-vous, journal, archives), Modifier sous la carte (protégé : « Modification non enregistrée » avant de changer de projet, de page ou d'importer) ; sélecteur de projet filtré par l'affaire choisie (« — hors affaire », « Un seul projet dans l'affaire ») ; ajout : mails liés | `chantier.lire`, `chantier.appliquer` (opérations de `partage/chantier.js`) |
| Affaires | liste, fiche, projets, journal | `affaires.*` |
| Interventions (tranches T2 : écran Liste, T3 : écran Fiche, T4 : photos ; documents à venir) | déroulé v19 « Suivi d'intervention » : menu (place 8, « Interv. » sur téléphone) → dernier projet de l'appareil ; en-tête « · N » (masqué sous 560 px), 📤, ☰ (Export / sauvegarde), + Intervention, ⋯ (📊 Temps passé ; Échap, clic ailleurs) ; barre projet (sélecteur commun avec le Suivi, filtré par l'affaire choisie, + Projet, 🗑 Archiver le projet) ; filtres de session (recherche, site, statut, période), quatre chiffres, avis et annonce des n° en double, cartes (liseré, drapeaux, « en attente de synchronisation ») ; rôle lecture consultatif. Fiche (`#intervention/<code>/<prj>/<id>`) : « ← Retour à la liste », objet, 📷 · 🖼️ · 🖨 · ⎘ Dupliquer · 🗑 Supprimer, champs dans l'ordre v19, avis du n° en double et « Renuméroter celle-ci », lien d'action du Suivi et ✂ Délier, 📷 Photos, rubriques ; enregistrement continu sans repeinture à la frappe ; photos (T4) : 📷 (caméra arrière), 🖼️ (plusieurs), zone de dépôt (toucher, glisser-déposer), Ctrl+V sur la fiche, vignettes (« ⏳ chargement… », « à envoyer » tant qu'elle n'est pas sur Drive), légende « Légende… » enregistrée en quittant le champ (ou la page), ✕ avec confirmation, visionneuse ; mêmes gestes que les cartes du Suivi (`AP2.chantierUI`, paramètre `domaine`), photos dans `Affaires/<code>/Interventions/Photos/` ; + Intervention (n° suivant), 🗑 Archiver le projet (archivage commun : après la question, ce qui attend l'envoi part d'abord, comme la v19 ; le projet sort de tous les sélecteurs). Gestes des tranches suivantes présents mais grisés (« Arrive avec la tranche Tn ») ; démo : 5 fiches sur 24-117 · Traitement eaux, « Un collègue ajoute une intervention (n° en double) » dans le menu du compte | `interventions.lire`, `interventions.appliquer`, `interventions.envoyerPhoto`, `interventions.lirePhoto`, `interventions.deposer` (opérations de `partage/interventions.js`) ; préchargées par `affaires.tout` |

Les documents « un par projet » (Suivi chantier, Interventions) partagent leur mécanique serveur dans `DocProjet.gs` (lecture, écriture sous verrou, photos dans Drive, corbeille par différence, trace pour le propriétaire d'un fichier) ; chaque domaine n'y décrit que son document (`desc_()` : règles, fichier, dossier des photos, ce qui garde un fichier). Interventions : `Affaires/<code>/interventions-<prj-id>.json`, photos dans `…/Interventions/Photos/`, PDF déposés dans `…/Interventions/Rapports/` (une fiche réimprimée remplace la précédente du même n° ; un ancien PDF n'est retiré que s'il est du même projet et appartient au déposant, sinon un message le dit).

Autorisations demandées à l'ouverture : Drive, adresse e-mail, **Agenda (lecture)**, **Gmail (lecture)**. Sur un compte Google personnel, l'écran « application non validée » de Google apparaît une fois ; c'est normal pour une application interne.

## Hors ligne

Tout est chargé à la connexion : sans réseau, la navigation continue, les saisies partent dans une file d'attente, puis sont synchronisées dans l'ordre au retour du réseau. L'état est affiché par le badge en bas à droite (« ✓ sauvé 14:32 », « ○ hors ligne », « ⚠ conflit — toucher »…) et en bas du menu ; un bandeau rappelle hors ligne de ne pas recharger l'onglet. Les conflits sont signalés dans la fenêtre « Synchronisation » (clic sur le badge ou sur l'état en bas du menu). Le code est dans `app/noyau/magasin.js`. Dans la démo, le menu du compte (avatar) permet de **simuler une coupure réseau** et la **modification d'une affaire par un collègue**.

- **Nouveaux essais automatiques** : si le serveur est occupé ou répond par une erreur passagère, la saisie reste en attente et repart toute seule (nouvel essai dans 30 s ; l'état l'annonce, au lieu de « envoi au retour du réseau » quand l'appli est en ligne). Après 3 échecs (hors serveur occupé et coupure réseau), elle passe « refusée » avec le message du serveur ; elle ne bloque plus les saisies suivantes du même document.
- **Un collègue a écrit sur le même projet** (Suivi chantier) : comme la v19 (fusion), le projet est relu et la saisie — une intention, avec son id d'op — est rejouée une fois sur la version actuelle, en ligne comme à la synchronisation. Elle n'est refusée que si elle ne s'y applique plus (élément supprimé…). L'émission d'un CR repart avec ce qui a été imprimé (n°, heure de l'appareil, contenu) : jamais renumérotée, un doublon est signalé dans « Derniers CR émis ». Les écritures d'affaire ne sont pas rejouées d'office.
- **Interventions, plusieurs appareils** : comme la v19 (fusion trois voies, fiche par fiche, champ par champ), deux appareils qui écrivent sur deux fiches, ou sur deux champs d'une même fiche, ne se gênent pas : le serveur accepte une révision dépassée quand l'op ne touche rien de ce qui a changé (`INTERVENTIONS_.fusionnable` ; `modifierFiche` porte les valeurs vues sur l'appareil). Seul un même champ changé des deux côtés, à des valeurs différentes, donne un conflit (« Réappliquer » ou « Abandonner »), en ligne comme hors ligne : la saisie reste dans la file, jamais perdue. Deux appareils arrivés au même résultat (même valeur, fiche supprimée des deux côtés) ne sont pas en conflit (v19 : local égal au serveur). Le n° INT-AAAA-NNN est calculé sur l'appareil et porté par l'op : un doublon est signalé, jamais renuméroté sans geste ; seule l'attribution (création, copie, renumérotation) grave le compteur, pas un n° saisi à la main (v19).
- **Saisie continue** : tant qu'une modification de fiche attend dans la file sans avoir été tentée, la suivante sur la même fiche s'y fond (une seule entrée, champs regroupés, première valeur vue gardée). La fiche écrit chaque frappe en « retenue » (`AP2.magasin.appliquer(…, { retenir: 10000 })`) : projetée et rangée dans la file tout de suite (rien n'est perdu si l'onglet se ferme), envoyée à la sortie du champ ou en quittant la page (`AP2.magasin.envoyer`), onglet masqué, au plus tard 10 s après la première frappe, ou dès qu'une autre écriture du même document arrive (l'ordre est gardé). « ↻ » et « Synchroniser maintenant » l'envoient aussi. Une relecture venue d'un autre appareil pendant une saisie ne repeint la fiche qu'à la sortie du champ (même vers un autre champ de la fiche : celui-ci montre alors la valeur reçue).
- **Op automatique** (« À valider » posé par l'appareil qui constate que toutes les fiches liées à une action sont terminées : op chantier `validerParInterventions`, `auto: true`) : jamais de fenêtre ; sur conflit ou refus, elle est abandonnée sans bruit et le document relu ; rien n'est écrit tant qu'une saisie du même document attend un choix.
- **Stockage plein** : la file d'attente est gardée dans sa propre clé, écrite en premier ; si le navigateur n'a plus de place pour la copie des projets, les saisies en attente survivent quand même à la fermeture de l'onglet, et l'état l'annonce (« ⚠ stockage plein », explication dans la fenêtre « Synchronisation »).
- **CR émis hors ligne** : le document est déposé dans le Drive tout seul au retour du réseau (case « Déposer chaque CR émis dans le Drive du projet », cochée par défaut). Si Google refuse la conversion en PDF, le CR est déposé en HTML (« ⚠ déposé en HTML, pas en PDF », Réessayer).
- **Fenêtre « Synchronisation »** : une saisie refusée propose **Réessayer** (renvoyée, compteur d'essais remis à zéro) ou **Abandonner** ; une saisie restée en conflit propose **Réappliquer** (rejouée sur la version actuelle) ou Abandonner. « ↻ Envoyer / relire maintenant » est toujours proposé (bouton ↻ du badge en bas à droite).
- **Photos** : l'image est d'abord rangée sur l'appareil (IndexedDB), puis envoyée. Elle n'est **jamais effacée sans l'accord de l'utilisateur** : une photo refusée reste sur l'appareil (Réessayer, ou Abandonner après confirmation « Effacer cette photo ? ») ; une photo supprimée n'est effacée de l'appareil qu'une fois la suppression acceptée par le serveur (ou sur place si son envoi n'a jamais été tenté), et pas du tout si un compte rendu émis la cite encore. Une fiche d'intervention supprimée emporte ses photos : leurs images quittent l'appareil une fois la suppression acceptée (`emporte` du registre du magasin). Côté Drive, le fichier part à la corbeille, sauf s'il est cité par un CR émis ou appartient à un collègue : il reste alors dans Drive et un message le dit.

## Règles du code

- **Serveur** : seules `rpc` et `doGet` sont publiques. Chaque domaine déclare ses actions dans `routes()` avec un niveau de droit, et rien d'autre n'est appelable. Toute écriture passe par `Stockage_.modifier` : verrou, contrôle de révision (refus `CONFLIT`, jamais d'écrasement) et journal.
- **Apps Script ne garantit pas l'ordre de chargement des fichiers** : aucun code ne s'exécute au chargement d'un fichier, sauf des déclarations.
- **Écritures depuis l'interface** : toujours par `AP2.magasin.ecrire`. Le domaine déclare la projection locale de chaque action (`AP2.magasin.projeter`) pour que la saisie hors ligne soit possible. Un document « un par projet » est déclaré une fois (`AP2.magasin.declarer(domaine, { regles, elements, tout, … })`) ; on l'écrit par `AP2.magasin.appliquer(domaine, code, projet, x)` et `AP2.magasin.photo(…)`, on le lit par `document`, `documents`, `lireDocument` (les anciens noms `chantier*` restent).
- **Interface** : un domaine = `app/domaines/<id>/domaine.json` + ses fichiers. Il n'utilise que `AP2.ui` (modale, toast, tableau, champ…) et `ctx.rpc`. Aucune couleur en dur, tout passe par les jetons (un test le vérifie).
- **Apparence** : 5 axes indépendants (couleurs, skin, police, densité, disposition), choisis par chaque utilisateur. Une palette ne fixe que des couleurs, un skin que des formes. Les valeurs doivent être identiques dans `Apparence.gs` et `noyau/apparence.js` (un test le vérifie).
