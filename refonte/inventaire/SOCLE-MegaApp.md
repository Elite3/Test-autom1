# Inventaire fonctionnel — SOCLE « méga-app » d'AutoPilot v19 (671712f)

Référence fonctionnelle pour la réécriture : tout ce qui est listé ici doit exister dans la v2. Les 8 modules métier (M_AP, M_PIO, M_AA, M_AC, M_RA, M_CA, M_AS, M_AT) sont inventoriés ailleurs ; ils ne sont cités ici que lorsque le socle s'en sert.

Sources lues (lecture seule) :
- serveur Bureau : `split/bureau/*.gs` sauf `M_*.gs` ; écarts Terrain : `split/terrain/Editeur.gs`, `PagesDrive.gs`, `Cible.gs` ;
- pages : `src/bureau/pages-drive/` (Coque, FX_*, Adaptateur*, EcransDifferes, QrLib, AP_AffaireNav, PIO_AffaireNav, PIO_AffaireFenetre) ;
- `src/A-FAIRE.txt`, `src/PREMIERE-FOIS.txt`, `src/bureau/a-coller/Confirmations.gs`, `inv/api-surface.json`.

Conventions : « propriétaire » = l'utilisateur dont l'adresse active est égale à l'adresse effective (la webapp tourne « en tant que moi ») ; « visiteur » = toute autre personne qui ouvre la webapp. Les fonctions serveur citées entre parenthèses sont les fonctions porteuses de la v19.

---

## 1. Rôle du socle et les deux projets

### 1.1 Rôle

Le socle transforme 8 applications Apps Script séparées en une seule application web (« méga-app ») qui :

1. **héberge les modules** : chaque app d'origine tourne dans sa propre iframe, sans modification de son code, grâce à une coquille et des adaptateurs qui simulent `google.script.run`, `PropertiesService`, `CacheService`, `LockService`, `HtmlService`, `ScriptApp`, `DriveApp` (Routeur.gs) ;
2. **tient un référentiel commun par affaire** (Referentiel.gs) : un seul modèle de données (affaire, projets, automates, stations, E/S, équipements, échanges, appareils réseau, baies, armoires, brassages, VLAN, boucles d'essai, points de chantier, interventions, organisation) avec, pour chaque champ, **un seul module écrivain** (table des écrivains), historique, révisions, retraits sans effacement ;
3. **offre une navigation inversée** Affaires → affaire → projet → vues (Navigation.gs + Coque.html) : on choisit d'abord l'affaire, puis on ouvre l'outil métier déjà placé sur cette affaire et ce projet ;
4. **ajoute des écrans transverses** construits sur le référentiel (recherche, fiche d'automate, écarts, journal, remise, point de chantier, étiquettes QR, réseau, prêt pour la MES, atelier de contrôles, versions, propositions…) et des **écrans fusionnés** `FX_*` qui remplacent des onglets dupliqués dans plusieurs apps (affaire, réglages, liste des équipements, liste des E/S, essais) ;
5. **assure l'exploitation** : installation neuve, mise en route, pages servies depuis Drive, mise à jour automatique des deux projets, diagnostics d'éditeur, veilleur de nuit ;
6. **assure la migration** depuis les apps séparées (import, conversion, reprise complément, miroir / double écriture, bascule B5) — voir § 6.

### 1.2 Les deux projets Apps Script

Deux projets Apps Script distincts, déployés chacun en webapp, partagent **le même dossier Drive `AutoPilot-MEGA`** (même référentiel) :

| | AutoPilot **Bureau** | AutoPilot **Terrain** |
|---|---|---|
| Modules hébergés (`MEGA_CIBLE_.modules`) | ap, pio, aa, ac, ra, ca, as | at |
| Autre projet (`autre`, `autreModules`) | Terrain : at | Bureau : ap, pio, aa, ac, ra, ca, as |
| Fichiers de code collés | `Confirmations` + `Serveur_1` … `Serveur_5` | `Confirmations` + `Serveur_1` … `Serveur_4` |
| Pages sur Drive | dossier « MegaApp-pages » (58 fichiers : pages des 7 modules, Coque, FX_*, Adaptateurs, EcransDifferes, QrLib) | dossier « MegaApp-pages-terrain » (23 fichiers : AT_*, Coque, Adaptateurs sauf Fusion, EcransDifferes, QrLib) |
| Écrans fusionnés FX_* | oui (Fusions.gs, 9 écrans) | **non** (pas de Fusions.gs, pas d'AdaptateurFusion) ; l'atelier et les autres modules s'ouvrent par lien vers le Bureau |
| Bouchons d'éditeur (Editeur.gs) | DIAG_/APPLIQUER_ des modules AP, PIO, AA, AC, RA, CA, AS | DIAG_/APPLIQUER_ d'AT + 3 cibles de déclencheurs `MEGA_AT__sauvegardeNocturne`, `MEGA_AT__journeeDuMatin`, `MEGA_AT__pivotMinuterie` |
| Installation | crée la racine `AutoPilot-MEGA` si absente | ne crée jamais la racine : n'accepte que le dossier marqué unique créé par le Bureau |
| Catalogue commun | publication permise | publication refusée (Bureau seul) |
| Mise à jour automatique | lance la MAJ des deux projets | se laisse mettre à jour par le Bureau (DIAG_MEGA_MAJ y range seulement son identifiant de script) |

Tout le reste du code socle est **identique** entre les deux paquets (seule la répartition dans les fichiers `Serveur_N` change).

Liens entre les deux : chaque projet range son adresse `/exec` (et son identifiant de script) dans `<racine>/_mega/adresses.json` ; la coquille d'un projet affiche un lien « ↗ AutoPilot <autre> » dans la barre et transforme les tuiles des modules qu'elle n'héberge pas en liens vers l'autre projet, **sur la même affaire et le même projet** (même adresse `#/a/<code>/p/<prj>/v/<mod>`). L'adresse peut aussi être forcée par `MEGA_ADRESSE_AUTRE_APP` (Confirmations). Deux projets écrivant le même référentiel → verrou commun sur Drive (§ 5.1).

---

## 2. Écrans

### 2.1 Arbre des écrans de la coquille (Coque.html + EcransDifferes.html)

Adresse = `location.hash` ; le bouton retour du navigateur parcourt les écrans sans recharger les modules (iframes gardées).

```
Coquille (en-tête : titre, barre des modules groupée, bouton « Reprise des données » [propriétaire], zone « Affaire : … », fil d'Ariane, bandeau d'avis, bandeau « Recharger »)
│
├─ #/                                  Affaires (liste)
│   ├─ boutons : Convertir vers le référentiel*, Mise en route*, Importer un paquet*, À rattacher (n)*, Nouvelle affaire [propriétaire]
│   ├─ formulaire « Nouvelle affaire » (code + aperçu du code retenu, nom, client, site)
│   └─ cartes d'affaire (filtre code/nom/client)
│
├─ #/a/<code>                          Affaire
│   ├─ boutons : Rechercher, Écarts, Dossier de remise, Point de chantier, Réseau, Atelier architecture, Journal, Étiquettes, Exporter l'affaire (JSON) [propriétaire]
│   ├─ « Commencer le référentiel » (affaire sans référentiel, fiche lisible, propriétaire)
│   ├─ bloc Projets (+ « Nouveau projet ») → cartes de projet (badge « incomplet »)
│   ├─ bloc Automates de la ligne (+ « Avancement », « Ajouter un automate ») → ligne par automate + bouton « Fiche »
│   └─ bloc Chantier (résumé points / ouverts / interventions, « Ouvrir le terrain »)
│
├─ #/a/<code>/p/<prj>                  Projet
│   ├─ « Projet incomplet » → « Terminer le projet »
│   └─ tuiles par groupe : Affaire (l'affaire, Affaires) ; Étude (Étude process=ap, E/S=pio, Atelier architecture) ;
│      Réseau & usine (Architecture=aa, Baies=ra, Carte=ca, Bilan du site, Vues de l'usine) ; Essais (ac) ; Chantier (at) ;
│      Outils (Ateliers=as en accès direct, Reprise des données)
│
├─ #/a/<code>[/p/<prj>]/v/<module>     Vue : le module ouvert dans son iframe avec aff (et prj)
├─ #/m/<module>                        Accès direct à un module (barre), sans contexte ; aussi #/m/fx-<écran> pour un écran fusionné
│
├─ #/recherche/<code>                  Recherche dans l'affaire
├─ #/fiche/<code>/<aut>                Fiche d'automate (impression A4)
├─ #/ecarts/<code>                     File des écarts (impression A4)            [différé]
├─ #/remise/<code>                     Dossier de remise (impression A4)          [différé]
├─ #/point/<code>                      Point de chantier (impression A4)
├─ #/etiquettes/<code>                 Étiquettes QR (sélection, impression A4)   [différé]
├─ #/journal/<code>[/<AAAA-MM-JJ>]     Journal de l'affaire (impression A4)       [différé]
├─ #/reseau/<code>[/logique]           Réseau : onglet Physique (site) / Logique (AutoArchi)
├─ #/vues/<code>[/<prj>]               Vues de l'usine : Carte (AutoCarte), Vue 3D (RackArchitect), Schéma (AutoArchi) + fraîcheur de la carte
├─ #/objet/<code>/<collection>/<id>    Fiche commune d'un objet (lecture seule)
│
├─ #/rattacher                         À rattacher (propriétaire)                 [migration]
├─ #/conversion                        Conversion vers le référentiel (propriétaire) [migration]
├─ #/mise-en-route                     Mise en route (6 gestes, propriétaire)
├─ #/paquet-import                     Importer un paquet d'affaire (propriétaire)
└─ section « Reprise des données »     Import + reprise complément (propriétaire) [migration]
```
`*` : boutons visibles selon l'état (propriétaire, import terminé, éléments à rattacher). `[différé]` : code de l'écran chargé à la demande par `apiCoque('ecrans')` (EcransDifferes.html).

**Barre des modules** (rendreBarre) : groupes Affaire (un bouton : projet courant, sinon affaire, sinon « Affaires »), Étude, Réseau & usine (+ bouton « Bilan du site » à côté d'AutoCarte), Essais, Chantier, Outils (+ « Reprise des données »), Autres (module collé non classé), lien vers l'autre projet. Chaque bouton montre nom + version ; grisé (« panne ») si le contrôle de collage échoue ou si le chargement a échoué (titre = cause). Défilement horizontal (molette), module actif gardé visible.

**Barre « Fiche commune »** : quand on sélectionne un objet dans la carte d'AutoCarte, le schéma d'AutoArchi ou la vue 3D de RackArchitect, une barre affiche « <nom> (<module>) » + bouton « Fiche commune » → `#/objet/…` (une cible), liste de cibles (plusieurs) ou texte (aucune).

**Bandeau « Recharger »** : un module déjà ouvert sur une autre affaire/projet n'est jamais rechargé sans geste (travail non enregistré) ; un module signalé « à recharger » (enregistrement fait depuis un écran fusionné) l'est au prochain geste.

### 2.2 Écrans fusionnés FX_* (Bureau seulement)

Un écran fusionné est une page autonome servie comme un module (`fx-<nom>`), qui **masque** l'onglet équivalent dans les apps concernées (sélecteurs CSS de `remplace`) et y insère un bouton « ⇄ <titre> » ; depuis l'écran, « ⇄ ancien écran » rouvre l'onglet d'origine. Allumés par défaut à la première installation si leurs fichiers sont présents ; interrupteur `MEGA:FUSION`.

| Écran | Remplace | Ce qu'on y voit | Actions |
|---|---|---|---|
| **fx-affaire** « Affaire (écran commun) » | bandeau/onglet affaire d'AP, fenêtre affaire de PIO, carte affaire d'AA, d'AC, sélecteur affaire d'AT | affaire de la tuile vs affaire affichée par l'app (texte lu) ; liste des affaires ; fiche ; « Versions du référentiel » (un fichier par carte : version en cours, versions gardées, heure de Paris, taille, auteur) | Lier à <code> (rouvre l'écran affaire de l'app : c'est l'app qui lie), Créer une affaire, Corriger la fiche (nom, client, site), Comparer et restaurer, Annuler la restauration, Marquer « à garder », Voir les propositions, Voir « Prêt pour la mise en service » |
| **fx-reglages** « Réglages (écran commun) » | boutons ⚙ d'AP, PIO, AA, AC, RA | dossier AutoPilot commun (une fois) ; réglages de chaque app collée ; « Charte de l'entreprise » : verdict par fichier (état, cause, nom, logos, clés, photo, police, valeurs écartées, mises en page propres à AC/AP/PIO) ; « Restent dans les applications » | Tester, Enregistrer (par les fonctions de chaque app, avec révision attendue), Régler le dossier de travail (RA) |
| **fx-equipements** « Liste des équipements » | onglet « 🧾 Liste » (matrice) d'AP | équipements de l'affaire : repère, libellé, modèle, intégration, ouvrage, provenance, automate, E/S liées, écrivain de chaque champ ; retirés | Modifier (champs dont AP est l'écrivain, via apiChargerEtude/apiEnregistrerEtude d'AP), ⬇ CSV et 🖨 Imprimer/PDF (produits par la page d'AP sur l'étude ouverte) |
| **fx-es** « Liste des E/S » | onglet « 📋 7. Table d'I/O » de PIO | E/S : tag, repère exporté, nature, type, signal, libellé, intégration, provenance, adresse, carte, voie, chemin, borne, station, équipement, réseau, 🔒 si « en place », écrivain par champ ; retirées ; comptes | Modifier libellé/type (E/S d'étude non en place, via AP), 📤 Publier la liste (F4) (page d'AP), exports/copie/publication (page de PIO), gestes PIO (⚡, 🧹, import PME, carnet électricien, Tout vider) en rouvrant l'ancien écran |
| **fx-essais** « Essais (écran commun) » | rien de masqué (ancre) ; lien posé en tête d'AC | par E/S (sinon équipement, sinon boucle seule) : boucle de contrôle AC et point d'essai AT côte à côte, écart si désaccord conforme / non-conforme-réserve ; lots ; retirées | Consultation seule ; ouvrir AC / AT |
| **fx-pret** « Prêt pour la mise en service » | rien (tuile depuis fx-affaire) | manques par règle (§ F30) | « Corriger dans <app> » (ouvre l'écrivain du champ) |
| **fx-propositions** « Propositions » | rien (lien depuis fx-affaire) | propositions de l'affaire : avant/après champ par champ, état, pièces, lignes illisibles, sources | Accepter (propriétaire : applique par la façade de l'écrivain puis note), Refuser (motif), À faire dans <app> |
| **fx-recherche** « Recherche » | rien (ancre ; bouton ⇄ dans AP) | résultats groupés par affaire | Chercher, Ouvrir dans <app> |
| **fx-atelier** « Atelier architecture » | rien (tuile/bouton) | bandeau (automate choisi, badge Contrôles), panneau Contrôles, Nomenclature, vues PIO/AA/RA du contexte | choisir périmètre (automate/projet/affaire), ↻ Relire, Localiser (bascule sur la vue et désigne l'objet), Copier pour Excel |

### 2.3 Pages des modules touchant au socle

- **AP_AffaireNav / PIO_AffaireNav** : bloc commun navigateur « dossier d'affaire » (version 2026-10-18.2) : normalisation du code, refus, lecture d'un nom de fichier publié, aperçu avant création, affichage de fiche. Collé dans chaque app (AA, AC, AT : seulement la section entre marqueurs).
- **PIO_AffaireFenetre** : fenêtre « 🔗 Affaire » de PIO (créer, ouvrir, lier, corriger, noter, publier l'automate, organisation du site, rattacher au site). Fonction de module, mais ses appels sont interceptés par le miroir (§ 6).
- **QrLib.html** : bibliothèque qrcode-generator 2.0.4 copiée (MIT), servie par le serveur, jamais d'un CDN.

---

## 3. Fonctionnalités (SOC-F)

Format : **Action** → **Résultat** · *Règles* · `fonctions`.

### A. Coquille, hébergement, navigation

**SOC-F01 — Ouvrir l'application.** Adresse nue, `?m=<module>` ou `?p=…` (seul = AutoTerrain) → coquille ; module inconnu → page « Module inconnu ». À chaque ouverture, l'adresse `/exec` du projet est rangée dans `_mega/adresses.json` (au plus toutes les 6 h). Le dernier module ouvert dans ce navigateur est mémorisé (localStorage) et rouvert par l'adresse nue (sauf s'il est en panne). · `doGet`, `INSTALLATION_.auDoGet`.

**SOC-F02 — Barre des modules et contrôle de collage.** → liste des modules collés avec nom, version, verdict de collage (fichiers attendus présents et à la bonne version) ; module en échec grisé avec la liste des problèmes (20 max). *Verdict vert gardé 5 min en cache, rouge refait à chaque ouverture.* Indique aussi `proprietaire`, les écrans fusionnés allumés, l'autre projet. · `apiCoque`, `MODULES_`, `FUSION_().pourCoque`, `AUTRE_APP_`.

**SOC-F03 — Charger un module dans la coquille.** Clic sur un module/tuile → page du module (sortie de SON doGet, à l'octet) + adaptateur injecté dans `<head>`, découpée en morceaux ≤ 500 Ko, empreinte SHA-256 ; morceaux 1..n gardés 5 min en cache serveur et demandés en parallèle ; page gardée en IndexedDB (`mega-coque`) sous son empreinte → réouverture instantanée si inchangée. Paramètres transmis au module en liste blanche (`aff`, `prj` pour tous ; `vue`, `usine`, `o` pour ca ; `p`, `s`, `premiere`, `plusTard`, `piece` pour at ; 200 car. max). *Page changée pendant le chargement → erreur « rouvrez le module ».* · `apiPage`, Adaptateur.html.

**SOC-F04 — Relais des appels serveur d'un module.** L'iframe appelle `google.script.run.fn(...)` (recréé par l'adaptateur) → postMessage → coquille → `api(module, fn, args, {aff, prj})`. *Le module est déterminé par l'iframe émettrice, jamais par le message ; fonction exportée seulement ; refus des noms finissant par `_`, `DIAG_`, `APPLIQUER_`, `CONFIRMER_`, et des fonctions d'éditeur ; erreur du serveur transmise à l'identique ; contexte aff/prj posé pendant l'appel seulement.* `google.script.url.getLocation` rend les paramètres de la coquille ; `host.close`/`history` sans effet. · `api`, `VISION_.avecContexte`, Adaptateur.html, AdaptateurFusion.html (`MEGA.api(module, fn, args)` pour les écrans fusionnés, limité aux modules déclarés par l'écran ou à `coque` + liste FXNAV).

**SOC-F05 — Liste des affaires.** → cartes : code, nom, client, nb projets · nb automates, date de dernière modification, badges (pas encore dans le référentiel, conversion en cours/refusée, en double, fiche illisible) ; nombre de dossiers dont le nom n'est pas un code (ignorés) ; filtre texte. *Tri par date décroissante (max de la date du dossier et de la date du référentiel) puis code. Dossier en double = carte inerte. Racine non réglée → message.* · `apiNavAffaires` (`NAV_.liste`).

**SOC-F06 — Créer une affaire.** Saisie code, nom (obligatoire si fiche absente), client, site (120 car. max chacun) → aperçu du code retenu côté page ; serveur : code normalisé (majuscules sans accents, `[A-Z0-9.-]`, 40 car.), refus des codes vides, non normalisés, `SANS-AFFAIRE`, `DEFAUT`, `ZZ-*` ; création de la fiche `Affaires/<code>/affaire.json` par le bloc affaire du premier module collé (ordre ap, pio, aa, ac, at) — **une fiche existante est relue, jamais réécrite** — puis création de `referentiel.json` reprenant la fiche (id `aff-…` de la fiche, code, nom, client, siteLibelle, creePar) s'il n'existe pas. *Propriétaire seul. Fiche illisible → refus « compléter la fiche dans une app ».* → `{ code, ficheCreee, dejaReferentiel, signalements, affaire }`. · `apiNavCreerAffaire`.

**SOC-F07 — Commencer le référentiel d'une affaire existante.** Affaire dont seule la fiche existe → bouton « Commencer le référentiel » (même fonction, champs vides). · `apiNavCreerAffaire(code, {})`.

**SOC-F08 — Ouvrir une affaire.** → fiche (état ok/absente/illisible), résumé du référentiel (rev, affaire, automates vivants triés par nom avec intégration, repère, projet créateur ; projets vivants triés par création avec type, statut, description, automates cités, étapes manquantes), état de conversion, résumé du chantier (points, ouverts = statut ≠ termine, interventions). *Dossier en double → refus « à régler dans Drive ». Affaire introuvable → message (renommée, déplacée, archivée ?).* · `apiNavAffaire` (`NAV_.affaire`).

**SOC-F09 — Corriger la fiche d'affaire.** fx-affaire → nom, client, site corrigés par la façade AFFAIRE_ du premier module (ap, pio, aa, ac, at) collé **et basculé** : référentiel puis fichier dérivé `affaire.json`. *Propriétaire seul ; aucun module basculé = refus (la fiche se corrige dans l'app).* · `apiNavCorrigerAffaire`.

**SOC-F10 — Créer un projet.** Nom (obligatoire), type `automate-neuf` (nom d'UN automate neuf) ou `travaux-existant` (≥ 1 automate existant coché, + automates neufs facultatifs), description → 4 écritures rejouables : (1) `projets.<prj>` {nom, type, automates cités, statut `en-cours`, description} ; (2) automates neufs `automates.<aut>` {nom, integration `neuf`} avec origine = prj ; (3) le projet cite ses automates ; (4) `Projets/<prj> <nom>/projet-lot.json` (documents vides) + sous-dossiers Documents/, Exports/, Livrables/. *Propriétaire ; rev lue obligatoire (conflit sinon) ; affaire en conversion = refus ; panne après (1) → réponse `partiel`, projet marqué incomplet.* · `apiNavCreerProjet`.

**SOC-F11 — Terminer un projet incomplet.** → rejoue seulement les étapes manquantes (`lot`, `automate`, `cite`), sans doublon (automates retrouvés par origine + nom). · `apiNavCreerProjet(code, rev, { terminer: prj, nouveaux })`.

**SOC-F12 — Ajouter un automate à la ligne.** Nom + « déjà en place » (`existant`) ou « neuf » → `automates.<aut>`. *Propriétaire, rev, pas en conversion.* · `apiNavAjouterAutomate`.

**SOC-F13 — Avancement des E/S.** Bouton « Avancement » → tableau par automate : nb d'E/S vivantes par valeur `prevue / affectee / cablee / essayee / validee` ; discordances listées (jamais corrigées). *Avancement calculé, jamais enregistré : validee si une boucle non retirée la cite avec résultat conforme…, essayee si une boucle la cite avec un résultat, affectee si adresse renseignée (≠ '', '-', 'non assigné') et voie non vide, sinon prevue ; `cablee` jamais (pas de source).* Discordances : E/S rattachée à un équipement d'intégration différente ; automate « neuf » portant des E/S existantes (existant, a-reprendre, reprise, a-deposer). · `apiNavAvancement`, `REFERENTIEL_.avancement`, `NAV_.discordances`.

**SOC-F14 — Écran projet et tuiles.** → tuiles par groupe métier ; tuile désactivée si module non collé / collage en échec (raison affichée) ; module hébergé par l'autre projet → lien ↗ vers l'autre projet sur la même affaire/projet. Tuiles spéciales : Atelier architecture, Bilan du site, Vues de l'usine, Reprise des données (propriétaire). · Coque `vueProjet`, `tuileHtml`.

**SOC-F15 — Ouvrir une vue placée sur l'affaire/projet.** Tuile → module chargé avec `aff`, `prj` ; le contexte joint à chaque appel est **validé côté serveur** (référentiel existe, code identique, affaire pas en conversion, projet vivant de cette affaire) ; jamais deviné. · `ouvrirVue`, `VISION_.contexte`.

**SOC-F16 — Fil d'Ariane et historique.** Chemin Affaires › affaire › projet › vue ; retour navigateur = écran précédent. · `ariane`.

**SOC-F17 — Vues de l'usine.** → boutons Carte (AutoCarte), Vue 3D (RackArchitect), Schéma (AutoArchi) ouverts dans leurs modules ; fraîcheur de la carte : usine de l'affaire, date de la vue du site `Bibliotheques/site-<usi>.json`, « en retard » si le référentiel a été écrit après. · `apiNavVues`.

**SOC-F18 — Fiche commune d'un objet.** (a) depuis un clic dans un rendu (ca/aa/ra, AdaptateurClic : sélection lue après l'app, passif) → objet du référentiel retrouvé (règles par module : préfixes RA-DEV-/RA-PAT-/RA-RACK-/RA-VLAN- pour ra, alias aa pour aa, id ou alias de l'app propriétaire pour ca ; portée : affaire du contexte, sinon affaires de la même usine, sinon réseau du site) ; (b) `#/objet/<code>/<col>/<id>` → champs avec leur écrivain, alias, liens (fiche d'automate, baie, VLAN, brassages, objets liés du site). *Collections : automates, stations, appareils, vlans, baies, brassages, equipements. Objet retiré jamais montré.* · `apiNavObjetRetrouver`, `apiNavObjet`.

**SOC-F19 — Bilan du site.** Bouton/tuile → coquille rouverte sur `<adresse>?m=ca&vue=bilan` (adresse préchargée pour garder le geste utilisateur). · `apiCoqueAdresse`.

### B. Lectures transverses sur le référentiel (toutes en lecture seule)

**SOC-F20 — Rechercher dans l'affaire.** Texte ≥ 2 car. (≤ 200), insensible casse/accents, tous les mots doivent être trouvés dans un champ → résultats groupés par type (automate, station, équipement, E/S, appareil, baie, VLAN, boucle, point de chantier, intervention) : titre, chemin lisible, champs trouvés, apps qui décrivent l'objet (alias), boutons « Ouvrir dans … » (apps de l'alias, sinon app par défaut du type : automate/station/es→pio, equipement→ap, appareil/vlan→aa, baie→ra, boucle→ac, point/intervention→at), projet ; retirés rendus marqués (la page filtre). *200 vivants + 200 retirés max ; arrêt à 4 min (`interrompue`). id et alias toujours cherchés ; réseau du site inclus.* · `apiNavRecherche`.

**SOC-F21 — Rechercher dans toutes les affaires.** (fx-recherche) Texte ≥ 2 car. → par affaire ouvrable (référentiel, sans erreur ni doublon) : champs automate (nom, repère, IP d'interface), station (nom, IP), équipement (repère, libellé), E/S (tag, libellé), appareil (nom, IP), baie (nom), VLAN (nom, sous-réseau) ; bouton ouvrir l'app. *200 résultats, 4 min, retirés ignorés.* · `apiNavRechercheToutes`.

**SOC-F22 — Fiche d'automate terrain.** → affaire, automate (nom, repère, intégration, CPU, châssis, zone, apps, projet), projets, stations (nom, n°, IP, tête), E/S groupées par station puis carte (tag, libellé, nature, signal, adresse, voie, avancement, équipement), compteurs (E/S par avancement ; boucles : total, conformes, à reprendre = reserve/non-conforme/a-verifier, autres), boucles qui citent ses E/S, interventions de l'automate, réseau (interfaces VLAN/IP/port, brassages, appareils liés), discordances ; jour de Paris ; impression A4. · `apiNavFicheAutomate`, `FICHE_calculer_`.

**SOC-F23 — Étiquettes QR.** → une étiquette par automate vivant (repère, nom, QR de `<adresse webapp>#/fiche/<code>/<aut>`), tri repère puis nom ; sélection (tout cocher/décocher), planche A4. *QR dessiné dans la page (bibliothèque servie une fois).* · `apiNavEtiquettes(code, avecBibliotheque)`, QrLib.html.

**SOC-F24 — File des écarts.** → toujours 6 familles, dans l'ordre : `discordance` (statuts), `regle-e` (valeur d'une app différente du référentiel, journal du miroir), `rapprochement` (rapprochements du référentiel à trancher), `retrait` (candidats au retrait, jamais appliqués), `es-retard` (E/S en retard), `a-rattacher` (objets de la conversion non rangés + objets du réseau du site liés à aucune affaire ; propriétaire seul) ; chaque ligne : quoi, objet, app qui doit trancher, lien (tuile, fiche, rattacher, affaire), date. *4 min max.* · `apiNavEcarts`, `ECARTS_calculer_`.

**SOC-F25 — Dossier de remise.** Document client de fin d'affaire, un seul appel : projets (nb automates), fiche de chaque automate vivant (même rendu que F22), tableau des adresses réseau (interface/station, automate, objet, IP, réseau, port), écarts famille « discordance » seulement ; impression A4. *4 min ; chapitres déjà faits rendus.* · `apiNavRemise`.

**SOC-F26 — Point de chantier.** Page imprimable pour réunion : totaux (automates, E/S vérifiées/total, boucles essayées/total, interventions ouvertes, écarts, bloquants) et par automate (E/S vérifiées, boucles essayées / à reprendre, interventions ouvertes, écarts, liste « ce qui bloque » = boucles à reprendre + interventions ouvertes + discordances). *E/S vérifiée = essayee ou validee ; boucle essayée = conforme, réserve, non conforme, à vérifier (sans-objet exclue) ; intervention ouverte = statut ≠ terminée. HTML construit et échappé côté serveur.* · `apiPoint`.

**SOC-F27 — Journal de l'affaire.** Depuis une date (AAAA-MM-JJ, défaut hier, raccourcis hier / 7 j / 30 j, jamais dans le futur) → événements par jour de Paris (plus récent en haut) : créé (cree), modifié (maj ≠ cree, dernière écriture seule), retiré (retireLe), essai fait (boucles.essaiLe), écart apparu (journal miroir, candidats retrait, E/S en retard) ; chaque événement : famille, objet, détail, app, heure, lien. *300 événements max ; objets sans date comptés « non suivis » ; aucune date inventée.* · `apiNavJournal`.

**SOC-F28 — Réseau du site (onglet Physique).** → objets du réseau du site liés à l'affaire (appareils, VLAN via `liens` ou `reprisDe`, baies qui les portent), leurs voisins (autre bout des brassages, autres appareils des VLAN) et les affaires qui portent chaque voisin : bouton « Réseau de <autre affaire> » (navigation d'affaire en affaire), « Fiche » pour un automate ; lien périmé signalé ; rapprochements du site signalés ; objets retirés ou supprimés dans RA masqués et comptés. *reseau.json absent ou illisible → vue de l'affaire seule, dit. Plafond d'affaires citées lues.* · `apiNavReseau`.

**SOC-F29 — Réseau logique (onglet Logique, AutoArchi).** → automates (interfaces VLAN/IP/port), stations (IP), appareils d'AA, sous-réseaux, liaisons AA (comm, io) entre objets de l'affaire, **écarts d'IP** : copie RA ≠ IP AA (`copie-ra`), site (`site`), appareil RA même nom (`meme-nom`), IP interne NAT inconnue d'AA (`nat`) ; jamais corrigés. *L'IP de référence est toujours celle écrite par AA.* · `apiNavReseauLogique`.

**SOC-F30 — Prêt pour la mise en service.** (fx-pret) → règles et lignes (200/règle) : `eq-sans-es` (équipement d'un automate tenu par PIO qu'aucune E/S ne cite), `eq-etude-sans-es` (équipement d'étude dont PIO n'a pas repris les E/S → ouvrir AP), `es-sans-essai` (avancement ni essayée ni validée), `aut-sans-ip`, `aut-sans-vlan` (aucune interface sur un VLAN vivant), `app-sans-baie` ; chaque ligne ouvre l'écrivain du champ (mod, prj). *Règle dont le champ n'a pas d'écrivain dans la table → retirée et dite. Appareils/VLAN du site comptés seulement s'ils sont liés à l'affaire.* · `apiNavPret`.

**SOC-F31 — Liste commune des équipements.** (fx-equipements) lecture + modification des seuls champs dont AP est l'écrivain via les fonctions d'AP (conflit de date, garde B5) ; CSV / impression produits par la page d'AP sur l'étude ouverte et enregistrée. · `apiNavEquipements`, relais `pageAp`.

**SOC-F32 — Liste commune des E/S.** (fx-es) lecture ; E/S « en place » (adresse portée ≠ '-'/non affecté, ou statut Existant/À reprendre ; jamais un point d'échange réseau) verrouillées ; modification libellé/type d'une E/S d'étude par AP ; publication F4 par AP ; gestes PIO par sa page. *L'écran ne pose jamais d'adresse.* · `apiNavEs`, `NAV_.esEnPlace`, relais `pagePio`/`pageAp`.

**SOC-F33 — Essais communs.** (fx-essais) consultation : groupes par E/S/équipement, boucles AC (`type=controle`) et AT (autres) côte à côte, jamais fusionnées ; écart = désaccord ; lots avec rev/maj ; retirées. *Ne lit jamais la file locale hors ligne d'AT.* · `apiNavEssais`.

**SOC-F34 — Écran commun de l'affaire.** (fx-affaire) voir § 2.2. *La coquille ne lie jamais elle-même une app à une affaire : « Lier à <code> » ouvre le geste de l'app.* · `apiNavAffaires`, `apiNavAffaire`, `apiNavCreerAffaire`, `apiNavCorrigerAffaire`, relais `contexte`.

**SOC-F35 — Versions du référentiel.** (fx-affaire) (a) Liste par fichier (referentiel, chantier, es:<aut> de chaque automate, projet-lot:<prj> de chaque projet, retirés compris) : version courante (rev, maj, heure de Paris, taille, auteur) et versions gardées (nom, rev, maj, taille, à garder), triées par horodatage puis rev ; restaurable / marquable. (b) Comparer une version (avant/après, par collection : apparaissent / disparaissent / changent ; par champ) puis Restaurer (case de confirmation, rev de la comparaison exigée) → la version courante part à l'historique ; « Annuler » restaure celle-ci. (c) Marquer / démarquer « à garder » (20 max par fichier, jamais purgée). *Propriétaire. Refus : parties origine:* et reseau ; projet-lot et chantier si AC/AT basculé ; fichier dont un écrivain n'est pas basculé ; MEGA:B5 illisible ; affaire en conversion ou version antérieure à la fin de conversion. Contrôles refaits sous verrou. Aucune cascade.* · `apiNavVersions`, `apiNavRestaurerVersion`, `apiNavMarquerVersion`, `REFERENTIEL_.historique/version/restaurer/marquer/demarquer`.

### C. Réglages, charte, thème

**SOC-F36 — Réglages communs.** (fx-reglages) dossier AutoPilot commun enregistré par le premier module qui le règle (contrôle « dossier nommé AutoPilot-MEGA… ») ; réglages de chaque app par ses propres fonctions (`apiReglages`, `apiTesterReglages`, `apiEnregistrerReglages` avec `attendu.rev`, RA : `apiEnregistrerRacine`, `configureDriveFolder`) ; la page de l'app est rechargée à sa prochaine ouverture. *La coquille n'écrit aucune propriété elle-même ; `AUTOPILOT_RACINE_ID` réglable par le propriétaire seul.*

**SOC-F37 — Charte de l'entreprise (lecteur unique).** Fichier `Charte` (commun) ou `<MOD>_Charte` → verdict `absente / ok / illisible` + écarts : 500 Ko max, section « charte » fermée, pas de fermeture de script, exécutée en `new Function('window', …)` posant `window.AP_CHARTE` avec `logos` ; images PNG/JPEG/WebP base64 (pas SVG), couleurs `#rrggbb`, police WOFF2, nom ≤ 80 car. sur une ligne. Servie aux modules **jugée** : ok → fichier à l'octet ; illisible → fichier qui lève la cause. · `CHARTE_.lire/servir`, `apiNavCharte`, `HTML_`.

**SOC-F38 — Thème visuel commun (SuiteStyle / SuiteUI).** Variables `--su-*` : clair / sombre automatique (`prefers-color-scheme`), contraste WCAG ≥ 4,5:1, cible tactile 44 px, couleurs d'état réservées (ok vert, attention ambre, erreur rouge, info bleu), aucune ressource externe ; composants `SUITE.ui` (bouton, carte, pastille, vide, toast, modale, tableau filtrable) ; modes d'impression A4 (fiche, écarts, remise, point, étiquettes, journal) en couleurs système. Données affichées par `textContent` (jamais innerHTML de données).

### D. Atelier, catalogue

**SOC-F39 — Atelier architecture : contrôles, bilan, nomenclature.** Périmètre automate / projet / affaire → modèle neutre (automates, châssis, stations, cartes, points, adresses, VLAN, appareils, baies, armoires) tiré du référentiel + catalogue matériel commun ; **28 règles** :
structure (emplacement-double, emplacement-hors-capacite, emplacement-occupe, carte-incompatible, integrite, livraison — erreurs) ; réseau (profinet-sans-controleur, ip-invalide, ip-double, numero-station-double, ip-double-affaire, ip-hors-vlan, vlan-double — erreurs ; appareil-sans-catalogue — info) ; capacité (budget-depasse — erreur ; marge-faible, consommation-inconnue, emplacements-libres — info ; nature-sans-voie — avertissement) ; politique (repere-double, adresse-double — erreurs ; carte-sans-adresse — avertissement ; alimentation-seule, station-vide, sans-armoire — info) ; baie (hauteur-depassee — erreur ; appareil-hors-baie — info) ; controles/regle-en-panne.
Chaque constat : message, remède, cible (vue/type/id) ; résumé (erreurs, avertissements, infos, non vérifiables) ; bilan d'alimentation par châssis puis station ; nomenclature (vue globale, par emplacement, par armoire « Sans armoire » en dernier, adresses, réseau, totaux), copiable vers Excel. *Ce que le référentiel ne porte pas = « non vérifiable », jamais inventé. Réseau toujours sur toute l'affaire.* · `apiAtelierModele`, `ATELIER_NOYAU_.evaluer/bilan/nomenclature`.

**SOC-F40 — Vues de l'atelier et « Localiser ».** L'atelier ouvre les pages existantes de PIO (face avant), AA (schéma), RA (3D) avec son contexte ; « Localiser » bascule sur la vue et désigne l'objet (PIO `controlesLocaliser`, AA `goHit`), encart « Objet à voir ». · relais `atelierVue`.

**SOC-F41 — Catalogue matériel commun : lire (PIO).** Bouton « ⤵ Catalogue commun » de la fenêtre catalogue de PIO → catalogue commun en vigueur (dernier fichier lisible de `Bibliotheques/PLC-IO-Lite/<AAAA-MM-JJ>_SANS-AFFAIRE_catalogue-materiel_<HHmmss>[-n].json`) converti au format PIO ; liste nouvelles / identiques / même référence mais différente (signalée, jamais remplacée) ; ajout des seules nouvelles sur confirmation (dans le catalogue du navigateur). · `apiCatalogueCommunLire` (couloir `api('pio',…)`), AdaptateurCatalogue.html.

**SOC-F42 — Catalogue matériel commun : publier (PIO écrivain unique).** « 📤 Publier le catalogue commun » → aperçu (fusion avec le commun : ajoutées / modifiées / gardées ; **zéro perte** : une référence absente du poste est gardée ; même référence différente = le poste l'emporte, alias.ra et _origine.ra repris) → « Publier » avec l'empreinte de l'aperçu → fichier **neuf** (jamais d'écrasement, rang -n), rien si identique. *Bureau seul ; catalogue d'usine provisoire refusé ; sous verrou croisé ; empreinte recontrôlée.* · `apiCataloguePublierApercu`, `apiCataloguePublier`.

**SOC-F43 — Catalogue commun dans RackArchitect.** « ⤵ Catalogue matériel commun » (onglet Catalogue de RA) → modèles réseau absents proposés ; « Ajouter les N nouvelles » écrit par les fonctions de RA (garde de révision), exige « Synchronisé ». · `apiCatalogueCommunRaApercu`, `apiCatalogueCommunRaAjouter`, AdaptateurCatalogueRa.html.

**SOC-F44 — Catalogue commun dans AutoArchi.** Choix du modèle d'un switch / passerelle : catalogue commun d'abord, repli sur le catalogue rack d'AA. · `api('aa','apiCatalogueRack')` → `CATALOGUE_COMMUN_.catalogueAa`.

### E. Propositions, boîte de dépôt, connaissance, veilleur (automatismes « IA » sans IA)

**SOC-F45 — Lire les propositions.** Sources : feuille Google « Propositions » (propriété `MEGA:PROPOSITIONS:FEUILLE`, onglet « Propositions » sinon le premier ; ligne 1 = 8 colonnes exactes `id | source | affaire | cible | champs | justification | pieces | creeLe` ; 2 000 lignes) et fichiers `_mega/propositions/*.json` (`{format:'proposition', version:1, propositions:[…]}`, 1 Mo, sauf etat.json et journal-*) → propositions validées strictement (illisibles listées avec cause ; id = empreinte du contenu, calculé si vide, refusé si différent ; doublons : le premier lu gardé ; code d'affaire valide exigé). Par affaire : objet ciblé retrouvé (type + id ou repère), champs proposé / actuel / égal / écrivain / basculé / possible, acceptable, applicable, état de traitement. *Aucune API d'IA appelée.* · `PROPOSITIONS_lire_`, `apiNavPropositions`, `DIAG_PROPOSITIONS`.

**SOC-F46 — Traiter une proposition.** `verifier` (avant d'écrire, refus si déjà traitée), `accepter` (après application par la façade de l'écrivain — seul cas automatique : libellé d'équipement par AP ; sinon « à faire dans <app> » — le serveur relit le référentiel sous verrou et refuse si un champ n'a pas la valeur proposée ; note la rev relue = version restaurable), `refuser` (motif 3 à 1 000 car.) → état dans `_mega/propositions/etat.json` + entrée `journal-<jour>.json`. *Propriétaire ; rejeu idempotent ; jamais d'écriture dans la feuille ni les fichiers du producteur ; jamais d'écriture directe du référentiel.* · `apiNavTraiterProposition`.

**SOC-F47 — Boîte de dépôt (inbox).** Dossier Mon Drive non partagé (`MEGA:INBOX`) → inventaire (3 niveaux, 2 000 fichiers) : nom, type, taille, jour de dépôt, chemin, affaire déduite (sous-dossier dont le nom est un code `^[A-Z][0-9]{4}-[0-9]{3}$`, sinon code dans le nom de fichier, sinon « à rattacher ») ; avertit si partagé. Passage : chaque pièce nouvelle devient une proposition `source:'inbox'`, `cible:{type:'affaire'}`, `champs:{piece:<id>}` dans `_mega/propositions/inbox-<jour>.json` (ou notée `aRattacher`) ; idempotent par pièce ; ne déplace/renomme/supprime rien. · `INBOX_inventaire_`, `INBOX_passer_`, `DIAG_INBOX`, `APPLIQUER_INBOX`.

**SOC-F48 — Export « connaissance ».** Par affaire, texte structuré (titres #, ##, ###, listes) dérivé du référentiel (équipements, E/S, réseau logique, essais, écarts, réseau physique), stable à l'octet hors la ligne de date → Google Doc « AutoPilot · <code> (connaissance) » dans `<racine>/_connaissance/`, réécrit au même ID seulement si le texte a changé ; ID gardé dans `MEGA:CONNAISSANCE:<code>` ; curseur `MEGA:CONNAISSANCE` ; doublons signalés, jamais effacés. · `CONNAISSANCE_texte_`, `CONNAISSANCE_passer_`, `DIAG_/APPLIQUER_CONNAISSANCE`.

**SOC-F49 — Veilleur de nuit.** Déclencheur quotidien 3 h (Paris), posé/retiré depuis l'éditeur → constats : écarts par famille et par affaire (sauf à-rattacher), collage rouge d'un module, affaire en double/illisible, avertissements de lecture, dossier non réglé ; rapport `_mega/veilleur/rapport-<jour>.json`, repère `MEGA:VEILLEUR` (reprise d'un tour partiel par curseur, budget 4 min), **un mail au propriétaire seul** s'il y a au moins un constat (quota contrôlé) ; puis export connaissance et passage inbox. *Le handler se garde : déclencheur du projet visant ce handler, posé par la même adresse (`MEGA:VEILLEUR_INSTALLE`), événement d'horloge.* · `VEILLEUR_calculer_`, `VEILLEUR_passer_`, `MEGA_VEILLEUR__nuit`, `DIAG_/APPLIQUER_VEILLEUR`.

### F. Paquet, exemple

**SOC-F50 — Exporter une affaire (paquet).** Propriétaire → fichier `affaire-<code>-<jour>.json` (contrat affaire-paquet v1) : enveloppes telles quelles de referentiel.json, chantier.json, chaque es.json et projet-lot.json, noms des dossiers de projet, fichiers de renvoi (sauvegardes AC, documents AT), comptes, empreinte ; illisibles listés ; 20 Mo max. · `apiNavPaquetExport`.

**SOC-F51 — Importer un paquet.** Aperçu (format, version 1, empreinte, code, enveloppes, renvois, présence sur Drive) puis import avec l'empreinte de l'aperçu : renvois recréés dans `Affaires/<code>/Referentiel/_renvois/<app>/`, fileId des renvois AC réécrits, parties posées à l'octet (rev gardée) dans l'ordre referentiel → es → projet-lot → chantier ; **jamais d'écrasement** (Referentiel/ ou dossier de projet déjà présent = refus). · `apiNavPaquetApercu`, `apiNavPaquetImport`, `REFERENTIEL_.poserPaquet`.

**SOC-F52 — Affaire d'exemple.** Crée `A2099-EXEMPLE` complète (usine, zones, VLAN, baies, appareils, brassages, équipements des 3 provenances, stations, E/S, CPU, échanges, projet AutoArchi converti, boucles AC et AT, chantier) en passant par l'écrivain de chaque champ ; refus si elle existe ; retrait = corbeille du dossier. · `DIAG_/APPLIQUER_MEGA_AFFAIRE_EXEMPLE`.

### G. Installation, mise en route, exploitation

**SOC-F53 — Installation neuve.** Éditeur, dry-run sauf confirmation, idempotente : (1) racine `AutoPilot-MEGA` (Bureau : retrouvée par marqueur `_mega/installation.json` ou créée à la racine de Mon Drive avec Affaires/, Archives/, Bibliotheques/ ; Terrain : jamais créée) et `AUTOPILOT_RACINE_ID` ; (2) dossier des pages ; (3) dossiers de travail des modules (= installation à vide) et classeur RackArchitect ; (4) « un seul référentiel » (B5) allumé d'office pour chaque module sans données ; (5) adresse /exec et ID de script dans `_mega/adresses.json`. *Un réglage déjà posé n'est jamais remplacé.* · `APPLIQUER_MEGA_INSTALLATION`, `DIAG_MEGA_INSTALLATION`.

**SOC-F54 — Mise en route sans éditeur.** Écran `#/mise-en-route` (propriétaire, racine contrôlée), chaque geste avec aperçu puis exécution : 0. installation à vide (dossier de travail neuf ou repris sous la racine + propriété du module, préparation par les fonctions du module) ; 1. INDEX d'AutoTerrain neuf ; 2. régler les modules sur les copies de l'import ; 3. index d'AutoArchi ; 4. déclencheurs d'AutoTerrain (nuit, matin, pivot : état / installer / retirer, seulement si AT réglé sous la racine) ; 5. vues du site AutoCarte (`Bibliotheques/site-<usi>.json`, une par usine vivante, budgeté, relançable). *Aucun ID rendu à la page.* · `apiMiseEnRouteVide`, `apiMiseEnRouteIndexAT`, `apiMiseEnRouteReglages`, `apiMiseEnRouteIndexAA`, `apiMiseEnRouteDeclencheursAT`, `apiMiseEnRouteVuesSite`.

**SOC-F55 — Pages servies depuis Drive.** Les pages HTML (~9,3 Mo) ne sont plus collées (limite ~8 Mo d'un projet) : servies depuis le dossier des pages si leur SHA-256 = manifeste `PAGES_DRIVE_` ; page collée prioritaire ; index nom → ID dans `MEGA:PAGES:INDEX` ; texte vérifié gardé 6 h en cache. · `PAGES_`, `APPLIQUER_MEGA_PAGES`.

**SOC-F56 — Mise à jour automatique des deux projets.** Déposer `AutoPilot-maj-<version>.zip` dans `_mega/mises-a-jour/` → contrôle (manifeste `maj.json`, SHA-256), sauvegarde JSON du contenu des deux projets, envoi du nouveau contenu par l'API Apps Script (manifeste et Confirmations actuels gardés, nouvelles `var` de Confirmations ajoutées, fichiers hors paquet gardés), pages remplacées (anciennes copiées), nouvelle version + mise à jour du déploiement existant (l'adresse /exec ne change pas). Retour : remettre la dernière sauvegarde. *Un seul ✗ = rien écrit.* · `APPLIQUER_MEGA_MAJ`, `DIAG_MEGA_MAJ`, `APPLIQUER_MEGA_MAJ_RETOUR`.

**SOC-F57 — Mise à jour manuelle et contrôle des versions.** Mode d'emploi A-FAIRE/PREMIERE-FOIS : coller Serveur_1..N, déposer les pages, nouvelle version de déploiement, lancer `DIAG_MEGA` (aucun ✗) ; contrôle : chaque fichier collé à l'empreinte du paquet (`MEGA_VERSIONS_`, `MEGA_REGROUPE_`, `MEGA_CIBLE_.fichiers`), ancien fichier oublié, HTML encore collé, variable manquante de Confirmations. · `PAGES_.versions`, `DIAG_MEGA`.

**SOC-F58 — Diagnostics d'éditeur.** `DIAG_MEGA` (collage complet, propriétés mal préfixées, tailles), `DIAG_PROPRIETES` (taille des propriétés par module, alerte 250 Ko ; magasin lourd), `DIAG_STOCKAGE` (par affaire : tailles, historique, photos ; alertes 2 Mo ; affaires sans écriture depuis 180 j = candidates à l'archivage). Tous propriétaires, lecture seule.

**SOC-F59 — Écrans fusionnés : interrupteur.** `DIAG_/APPLIQUER_MEGA_FUSION` avec `MEGA_FUSION = {'fx-…': 'allume'|'eteint'}` ; valeur stockée = empreinte de l'écran allumé (une autre version ne se rallume pas seule).

**SOC-F60 — Bouchons d'éditeur des modules.** Editeur.gs expose sous des noms préfixés (`DIAG_AP_REGLAGES`…) toutes les fonctions d'éditeur des modules et les cibles de déclencheurs ; les `APPLIQUER_*` lisent leurs `CONFIRMER_*` dans Confirmations.gs (fichier jamais recollé). *À reprendre au niveau de chaque module dans la v2.*

**SOC-F61 — Publications « depuis la vérité ».** Les fichiers publiés lus par les autres apps sont générables depuis le référentiel : `liste-equipements` (AP→AA), `liste-automates` (PIO→AA, AP), `autoarchi-installation` (référence d'usine d'AA, `Bibliotheques/AutoArchi/`) ; repli sur le dernier fichier publié lisible. · `SOURCE_.donnees`, `SOURCES_CONTRATS`.

### H. Migration (détail au § 6)

**SOC-F62** Import des dossiers des apps séparées vers `AutoPilot-MEGA` · **SOC-F63** Conversion vers le référentiel · **SOC-F64** À rattacher · **SOC-F65** Reprise complément · **SOC-F66** Miroir / double écriture · **SOC-F67** Bascule « un seul référentiel » (B5) et ancres · **SOC-F68** Export au format d'origine · **SOC-F69** Retraits détectés · **SOC-F70** Source des lectures · **SOC-F71** Resynchronisation, doublons RA, copies internes.

---

## 4. Modèle de données du référentiel commun

### 4.1 Arborescence Drive

Racine = dossier dont l'ID est dans la propriété du script `AUTOPILOT_RACINE_ID` (commune à tous les modules) ; **nom obligatoirement préfixé « AutoPilot-MEGA »** (sinon toute écriture est refusée). Unicité stricte : deux dossiers/fichiers vivants de même nom = erreur, jamais de choix silencieux (sauf `NAV_` qui prend le plus ancien pour la lecture des dossiers d'affaire).

```
AutoPilot-MEGA/                                   (racine)
├─ Affaires/
│   └─ <CODE>/                                    (un dossier par affaire ; nom = code normalisé)
│       ├─ affaire.json                           fiche d'affaire (contrat autopilot-affaire, dossier-affaire-v1 § 3)
│       ├─ projet.json                            vue de synthèse dérivée (refaite à la publication)
│       ├─ Exports/                               exports (dont export au format d'origine)
│       ├─ Chantier/Photos/…                      photos (AT)
│       ├─ Referentiel/
│       │   ├─ referentiel.json                   partie 'referentiel'
│       │   ├─ chantier.json                      partie 'chantier'
│       │   ├─ Automates/<aut-…>/es.json          partie 'es:<aut-…>' (un fichier par automate)
│       │   ├─ Origine/<app>/<cle>.json           partie 'origine:<app>:<cle>' (app ∈ ac, at)
│       │   ├─ _renvois/<app>/<nom>               fichiers de renvoi posés par un import de paquet (ac, at)
│       │   └─ _historique/<partie>/<AAAA-MM-JJTHH-MM-SS>-r<rev>.json
│       │        (<partie> sans « : » ; projet-lot:<prj> → 'lot<prj>')
│       └─ Projets/
│           └─ <prj-…> <nom>/                     (retrouvé par « <prj-…> » ou « <prj-…> <nom> » ; nom nettoyé ≤ 80 car.)
│               ├─ projet-lot.json                partie 'projet-lot:<prj-…>'
│               ├─ Documents/  Exports/  Livrables/
├─ Archives/                                      (affaires archivées ; codes ZZ-* réservés à l'archivage AT)
├─ Bibliotheques/
│   ├─ <App>/<AAAA-MM-JJ>_<CODE>_<module>[_<precision>]_<HHmmss>[-n].<json|csv>   fichiers publiés (nom § 4.2 du dossier d'affaire)
│   ├─ PLC-IO-Lite/<jour>_SANS-AFFAIRE_catalogue-materiel_<HHmmss>[-n].json        catalogue matériel commun
│   ├─ AutoArchi/…autoarchi-installation…                                          référence d'usine
│   └─ site-<usi-…>.json                                                           vue du site (AutoCarte)
├─ Reseau/Referentiel/reseau.json                 partie 'reseau' (réseau du site, hors affaires)
│   └─ _historique/reseau/…
├─ _connaissance/AutoPilot · <code> (connaissance)  Google Docs
├─ _mega/                                         fichiers internes de la méga-app
│   ├─ installation.json  adresses.json
│   ├─ etat-<mod>.json                            magasin des propriétés lourdes d'un module
│   ├─ verrous/verrou-<ms13>-<uuid>              verrou commun Bureau/Terrain
│   ├─ propositions/ (producteurs *.json, inbox-<jour>.json, etat.json, journal-<jour>.json)
│   ├─ veilleur/rapport-<jour>.json
│   ├─ mises-a-jour/ (AutoPilot-maj-*.zip, sauvegardes/<jour>_<HHmmss>_<cible>.json, …_pages/)
│   ├─ b5-ancres.json                             [migration]
│   ├─ import-<jour>.json, plan-<jour>.json        [migration]
│   ├─ ref-plan-<jour>.json, ref-journal-<jour>[-n].json   [migration]
│   └─ reprise-<jour>[-n].json, reprise-plan-…, reprise-conflits-<jour>/<app>/…   [migration]
└─ dossiers de travail des modules (Étude process, PLC IO Lite, AutoArchi, AutoControl, RackArchitect, AutoTerrain…)
```

Hors racine : dossier des pages « MegaApp-pages » / « MegaApp-pages-terrain » (racine de Mon Drive) ; boîte de dépôt (Mon Drive, non partagée) ; feuille « Propositions » du producteur.

### 4.2 Fichiers « affaire » hors référentiel

- **affaire.json** (fiche) : enveloppe `automatisme/v1` : `{ fmt:'automatisme/v1', module:'autopilot-affaire', schema:1, id:'aff-…', affaire:{ code, nom, client, site }, data:{ creePar: 'AutoProcess'|'PLC-IO-Lite'|'AutoArchi'|'AutoControl'|'AutoTerrain' }, … }` ; lisible seulement si `affaire.code` = nom du dossier. Créée par le bloc affaire d'un module (jamais réécrite si elle existe) ; corrigée par la façade.
- **Enveloppe d'échange `automatisme/v1`** (fichiers publiés) : `{ fmt, module, moduleVersion, schema:1, id ('leq-'|'lau-'|'ins-'+…), createdAt, updatedAt, auteur, affaire:{code,nom,client,site}|null, app, data }`.
- **Nom publié** : regex `^(\d{4}-\d{2}-\d{2})_([A-Z0-9.-]{1,40})_([a-z0-9]+(-[a-z0-9]+)*)(_([a-z0-9]+(-[a-z0-9]+)*))?_(\d{6})(-(\d+))?\.(json|csv)$` → jour, code, module, précision, heure, rang, ext.
- **Code d'affaire** : `NFD`, sans diacritiques, majuscules, tout hors `[A-Z0-9.-]` → `-`, tirets multiples réduits, `.`/`-` retirés aux bords, 40 car. ; refusés : vide, non normalisé, `/`, `SANS-AFFAIRE`, `DEFAUT`, `ZZ-*`. (L'inbox utilise en plus le motif strict `^[A-Z][0-9]{4}-[0-9]{3}$` pour reconnaître un code dans un nom.)

### 4.3 Enveloppe d'une partie du référentiel

```json
{ "format": "referentiel", "version": 1, "partie": "referentiel|es|chantier|projet-lot|origine|reseau",
  "app": "<ac|at>", "cle": "<cle>",                 // partie origine seulement
  "affaire": "aff-…",                               // null pour reseau
  "rev": 12, "maj": "2026-11-30T10:00:00.000Z",
  "par": { "module": "coquille|ap|pio|aa|ac|ra|ca|at|as", "utilisateur": "<email ou ''>", "import": true },
  "donnees": { … } }
```
Règles : `rev` +1 à chaque écriture ; contrôle optimiste (`versionLue` = rev lu ; 0 = lu absent ; différent → « a changé depuis ta lecture », rien écrit) ; version > 1 lue mais jamais réécrite ; ancien format `mega-referentiel-v1` lu puis réécrit au format du contrat. Plafond referentiel.json et reseau.json : **5 Mo** (refus), alerte à 2 Mo.

### 4.4 Identifiants

Générateur unique : `<prefixe>-<horodatage base 36><12 car. hexa d'Utilities.getUuid>` ; forme contrôlée `^<prefixe>-[a-z0-9]{6,40}$`, sauf `usi-`/`zon-` : `^(usi|zon)-[A-Za-z0-9]{1,60}$` (ids de l'arbre d'organisation d'AT). Posé une fois, jamais recalculé.

| Préfixe | Objet | Préfixe | Objet |
|---|---|---|---|
| aff- | affaire (singleton) | app- | appareil réseau |
| usi- | usine | rk- | baie |
| zon- | zone | arm- | armoire d'automatisme |
| prj- | projet | br- | brassage |
| aut- | automate | vl- | VLAN |
| sta- | station d'E/S | es- | E/S |
| eq- | équipement | bcl- | boucle d'essai |
| ech- | échange | chp- | point de chantier |
| int- | intervention | orga- | organisation (singleton du chantier) |

Identifiants hors modèle rencontrés : `lig-` (ligne de l'arbre d'organisation d'AT, portée en `alias.at` des automates/zones ; `^lig-[A-Za-z0-9]{1,60}$`), `camp-` (campagne AC), `rep-` (repère d'essai AC = alias ac d'une boucle), `leq-` / `lau-` / `ins-` (enveloppes publiées), `rcat-` (catalogue rack), préfixes RA `RA-DEV-`, `RA-PAT-`, `RA-RACK-`, `RA-VLAN-` (UID de lignes du classeur RA).

### 4.5 Champs système communs (posés par le référentiel, refusés à tout module)

`id`, `cree` (ISO), `maj` (ISO, dernière écriture de l'objet), `origine` (prj- du lot qui a créé l'objet, figé), `lots` (prj- des lots qui l'ont créé/modifié, ajout seul), `retireLe` (retrait, jamais d'effacement ; posé par `retirer`), `automate` (en tête d'es.json), `projet` (en tête de projet-lot.json), `affaire.importe` (marqueur de conversion `{ etat: en-cours|valide|refuse, journal, le, causes }`, posé par `ecrireImport` seul). Champ calculé jamais enregistré : `es.*.avancement`. Champs « par app » de tout objet : `alias.<app>` (liste d'ids locaux de l'app ; écrivain = l'app) et `_origine.<app>` (données locales sans place dans le modèle, gardées pour l'aller-retour exact ; écrivain = l'app).

### 4.6 Entités, partie, champs et écrivain unique

Écrivains : `coquille` (la méga-app elle-même), `ap` AutoProcess, `pio` PLC IO Lite, `aa` AutoArchi, `ac` AutoControl, `ra` RackArchitect, `ca` AutoCarte, `at` AutoTerrain, `as` AutoStudio. « si » = l'écrivain dépend d'un champ de l'objet (provenance/type), lu avant ET après l'écriture ; « figé » = posé seulement à la création.

**Partie `referentiel` (referentiel.json)**

| Collection | Créé par / retiré par | Champs (écrivain) | Rattachements |
|---|---|---|---|
| `affaire` (singleton, aff-) | coquille / coquille | code, nom, client, siteLibelle, creePar, _origine.fiche (coquille) ; usine, zones, statut (at) | usine→usines, zones→zones |
| `usines` (usi-) | at / at | nom (at) | — |
| `zones` (zon-) | at / at | usine, nom, locale (at) | usine→usines |
| `projets` (prj-) | coquille / coquille | nom, precision, type (`automate-neuf`/`travaux-existant`), automates [aut-], statut (`en-cours`…), description (coquille) | automates→automates |
| `automates` (aut-) | coquille / coquille | nom, integration (`neuf`/`existant`) (coquille) ; zone (at) ; repere, interfaces [{reseau: vl-, ip, port}] (aa) ; cpu, chassis (pio, châssis avec modules REF-1) | zone→zones |
| `stations` (sta-) | pio / pio | automate, nom, numero, tete, modules, armoire (pio) ; ip (aa) | automate→automates, armoire→armoires |
| `equipements` (eq-) | ap, pio, aa / selon provenance | automate (coquille) ; provenance (figé, si : pio→pio, aa→aa, sinon ap) ; repere, modele (si provenance) ; libelle (si pio→pio, aa→aa, sinon intégration ∈ existant/a-reprendre/a-deposer → pio, sinon ap) ; integration (si aa→aa, sinon ap) ; ouvrage, caracteristiques (ap) | automate→automates |
| `echanges` (ech-) | ap / ap | emetteur, recepteur, repere, libelle, type, valeurs (ap) ; liaison, adresses, statut (aa) | emetteur, recepteur→automates |
| `appareils` (app-) | aa, ra / si provenance=ra→ra sinon aa | provenance (figé), nom, type, modele, catalogue (si ra→ra sinon aa) ; interfaces (aa) ; baie, positionU, ports, portsFibre, habillage2d, habillage3d (ra) | baie→baies |
| `baies` (rk-) | ra / ra | nom, habillage3d (ra) | — |
| `armoires` (arm-) | pio / pio | nom, repere, emplacement, baie, notes (pio) | baie→baies |
| `brassages` (br-) | ra / ra | panneau, portPanneau, cible, portCible, libelle, vlan, couleur, support, fibre, interBaies (ra) | panneau→appareils ; cible→appareils\|automates\|stations ; vlan→vlans |
| `vlans` (vl-) | ra / ra | numero, nom, passerelle, routeurPort, habillage3d (ra) ; sousReseau (aa) | — |
| `rapprochements` (clé hors objet) | — | coquille | — |

**Partie `es` (Referentiel/Automates/<aut->/es.json)** : `automate` (système) + collection `es` (es-) créée par ap ou pio, retirée par pio :
provenance (figé ; si `etude`→ap sinon pio), tag, nature, typeDonnee, signal, libelle, integration (si provenance) ; mesure (ap) ; equipement, station, adresse, carte, voie, chemin, borne (pio) ; rattachements station→stations, equipement→equipements. Intégration E/S : etude, neuf, existant, a-reprendre, reprise, a-deposer.

**Partie `projet-lot` (Projets/<prj> <nom>/projet-lot.json)** : `projet` (système), `notes`, `documents` (coquille) + collection `boucles` (bcl-) créée par ac ou at, écrivain si `type`=controle→ac sinon at : type (figé), nom, libelle, equipement, es [es-], resultat (`non-teste`, `a-verifier`, `conforme`, `reserve`, `non-conforme`, `sans-objet`, `brouillon`, `en-cours`), gravite, essaiLe, operateur ; rattachements equipement, es (tous les es.json de l'affaire).

**Partie `chantier` (Referentiel/chantier.json)** :
- `points` (chp-, at) : genre (action/info/rdv), description, responsable, echeance, echeanceInitiale, statut (`a-faire`, `planifie`, `en-cours`, `a-valider`, `termine`), notes, termineLe, interventions [int-] ;
- `interventions` (int-, at) : numero, date, titre, duree, intervenant, statut (`en-cours`, `a-suivre`, `terminee`), etatFinal, suite, heures, contenu, lieuLibelle, projetLibelle, equipementLibelle, automate, action (→points) ;
- `organisation` (singleton orga-, at) : lignes (→ alias.at des automates et zones), noms, perimetreLe.

**Partie `origine:<app>:<cle>`** (app ∈ ac, at ; clé `^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$`) : données libres hors modèle (contenu d'une sauvegarde AC ou d'un document AT), écrivain unique = l'app, referentiel.json de l'affaire exigé ; ni restaurable ni retirable.

**Partie `reseau` (Reseau/Referentiel/reseau.json, hors affaires)** : écrivain unique ra ; clés `appareils`, `baies`, `brassages`, `vlans`, `rapprochements`, `_origine` ; chaque objet porte `liens: [{ affaire, collection ∈ appareils|automates|stations|vlans|baies, id, par ∈ refSuite|ip|nom }]` (et `_origine.ra.reprisDe: [{affaire, id}]`). Un objet du site compte pour une affaire s'il est lié (liens ou reprisDe).

Règles d'écriture (contrôlées sur l'état après fusion ; une erreur liste tout et rien n'est écrit) : motif le plus long régit le chemin ; aucun motif = refus (champ inconnu, suppression d'objet ou de collection) ; motif d'une autre partie = refus ; création réservée à `existence.creer` ; forme d'id ; rattachements vers des objets existants (même partie ou referentiel.json ; es→ tous les es.json) ; es.json exige son automate ; projet-lot.json exige son projet ; `affaire.code` = code. Changements = `[{ chemin: 'equipements.eq-….repere', valeur }]` (valeur undefined = suppression du champ ; objet déplié champ par champ). Retrait : `retirer(code, partie, chemin)` pose `retireLe` sur l'objet, par l'écrivain du retrait, refuse objet absent/déjà retiré.

Rattachements communs : `origine`, `lots` → projets.

### 4.7 Historique, révisions, verrous (référentiel)

- À chaque écriture : l'ancienne version est copiée **à l'octet** dans `_historique/<partie>/<maj-UTC>-r<rev>.json`, puis purge : garder les 20 dernières + la dernière de chaque jour (Paris) sur 60 jours + celles marquées « a-garder » (mot dans la description Drive du fichier, 20 max par fichier).
- Restauration = réécriture historisée du contenu d'une version (module coquille, sans contrôle d'écrivain) ; lecture d'une version pour comparaison.
- Registre des rev : propriété `MEGA:REF_REVS = { g, r: { <code>: rev } }` (≤ 8 Ko ; `g` change à la remise à zéro) — sert aux lecteurs qui ne relisent que les affaires changées.
- Lecteur groupé : dossiers Automates/ et Projets/ énumérés une fois par appel.
- Verrou : verrou du script (30 s, réentrant via `VERROU_`) ; avec deux projets, en plus verrou commun Drive (§ 5.1) et relecture de la rev sur Drive avant écriture.

### 4.8 Contrats et formats (dossier `_suite/contrats/` de la v19, et formats internes)

| Contrat / format | Objet |
|---|---|
| `referentiel-v1.md` + `referentiel-v1.ecrivains.json` | modèle, parties, écrivains (copie gelée dans Referentiel.gs, contrôlée au build) ; § 6 statuts (statuts.json : ap.integration, pio.integration, ac.code, at.chantier, at.intervention, at.point), § 7 règles de rapprochement |
| `dossier-affaire-v1.md` (`_suite/regles/`) | code d'affaire, fiche affaire.json, noms publiés, unicité du dossier (le plus ancien) |
| `reglages-v1.md` § 10.2 | format de la charte `AP_CHARTE` |
| `affaire-paquet-v1.md` | `{ format:'affaire-paquet', version:1, cree, code, parties:[{partie, env, dossier}], dossiers, renvois:[{app, chemin, nom, texte}], comptes, empreinte (SHA-256 canon de parties+renvois) }`, 20 Mo |
| `proposition-v1.md` | proposition `{ id (empreinte), source, affaire, cible:{type, id\|repere}, champs:{…}, justification, pieces:[id Drive], creeLe }` ; états `proposition-etat`, journal `proposition-journal` |
| `catalogue-materiel-v1.md` | `automatisme/v1`, module `catalogue-materiel` 1.x, `data.modeles[]` : id, alias, ref, ref2, marque, famille, categorie (chassis, alimentation, cpu, tete, carte, coupleur, switch, routeur, bandeau, pare-feu, media, baie, armoire, accessoire), designation, description, voies, emplacements, largeurEmplacement, maxModules, octetsES, consommation (5V_mA, 3V3_mA, 24V_mA), alimentation, dissipationW, ports, hauteurU, dimensions, reseau, micrologicielMin, electrique, notes, _origine, `x-*` ; interdits : prix, fournisseur, numeroSerie, serie, ip. Lit aussi l'ancien catalogue PIO et `rack-catalogue` 1.x de RA ; convertisseurs versCommun / versPio / versRack / depuisRack |
| `LISEZMOI.md` | formats internes `mega-installation`, `mega-adresses` v1 `{ format, version, bureau, terrain, scripts:{bureau, terrain} }`, `mega-maj` v1 |
| internes | `mega-etat` (magasin des propriétés lourdes `{format, version:1, module, maj, racine, cles}`), `mega-veilleur-rapport`, `mega-maj-sauvegarde`, `mega-ancre`, `mega-import`, `mega-conversion(-plan, -archive)`, `mega-reprise(-plan)`, `mega-source` |

### 4.9 Propriétés du script et caches

Propriétés : `AUTOPILOT_RACINE_ID` (commune) ; clés des modules préfixées `<MOD>:` ; `MEGA:FUSION`, `MEGA:PAGES`, `MEGA:PAGES:INDEX`, `MEGA:REF_REVS`, `MEGA:MAGASIN:<mod>`, `MEGA:PROPOSITIONS:FEUILLE`, `MEGA:INBOX`, `MEGA:VEILLEUR`, `MEGA:VEILLEUR_INSTALLE`, `MEGA:CONNAISSANCE[:<code>]` ; migration : `MEGA:B5`, `MEGA:B5_MARQUE`, `MEGA:SOURCE`, `MEGA:COPIES`, `MEGA:MIROIR`, `MEGA:RETRAITS:<code>`, `MEGA:ES_RETARD`, `MEGA_RESYNC`, `MEGA:RA_*`, `MEGA:AT_*`, `MEGA:AA_INCHANGE:`, `MEGA:AC_AFFAIRE:`, `MEGA:COPIEDE:`, `MEGA:SCRIPT:`, `MEGA:ADRESSE[_AUTRE]:`.
Cache du script : `MEGA:collage:<mod>:<version>` (5 min), `MEGA:page:<mod>:<empreinte>[:i:j]` (5 min), `MEGA:etat:<mod>:<racine>` (60 s), `MEGA:pg:` (pages vérifiées, 6 h), clés des modules préfixées `<MOD>:`.
Navigateur : IndexedDB `mega-coque/pages` (page par module + empreinte), localStorage (dernier module).

---

## 5. Mécanismes transverses

### 5.1 Verrous
- **Verrou du script** partagé par tous les modules ; `VERROU_` compte la profondeur des prises dans l'exécution → **réentrance** : une écriture du référentiel ou d'une propriété lourde sous un verrou déjà tenu n'en reprend pas un second ; sinon `waitLock(30 s)`.
- **Verrou commun Bureau/Terrain** (fichiers `_mega/verrous/verrou-<ms13>-<uuid>`) : le plus ancien de moins de 420 s passe ; attente bornée à 30 s par pas de 400 ms (comptée en pas, pas en temps réel) ; périmés mis à la corbeille ; fichier retiré à la fin. `sousVerrouCroise` = verrou script + verrou commun (catalogue, adresses, propositions…).
- **Contrôle optimiste** : rev lue transmise par la page (`revLu`) ; conflit = message « Quelqu'un a modifié l'affaire depuis son affichage : recharge-la ».

### 5.2 Cache
Contrôle de collage vert 5 min ; morceaux de page 5 min (clé = empreinte → jamais périmé) ; pages Drive vérifiées 6 h ; magasin lourd 60 s (posé seulement sous verrou) ; aperçus d'import/reprise 30 min ; IndexedDB côté navigateur ; adresse /exec rangée toutes les 6 h. Tout échec de cache est non bloquant (cause en avertissement/console).

### 5.3 Révisions et historique
Voir § 4.7. Toute écriture : rev+1, `maj`, `par {module, utilisateur}` ; historique à l'octet ; restauration réversible.

### 5.4 Droits
- La webapp s'exécute **en tant que propriétaire** : tout accès Drive se fait avec ses droits ; toute personne autorisée à ouvrir la webapp peut **lire** toutes les affaires.
- **Écritures réservées au propriétaire** (adresse active = effective, non vide) : créer/corriger une affaire, projets, automates, versions, paquets, propositions, mise en route, import/conversion/reprise, réglage de `AUTOPILOT_RACINE_ID`. Les écritures faites **par les modules** (dans leurs pages) suivent leurs propres gardes (souvent « utilisateur du domaine »).
- Les fonctions d'éditeur (`DIAG_*`, `APPLIQUER_*`) sont gardées (propriétaire) et jamais servies par `api` ; les `APPLIQUER_*` sont en **dry-run** sauf `CONFIRMER_* = 'OUI'` dans Confirmations.gs (à remettre à '' ensuite).
- La coquille ne montre les boutons propriétaire qu'au propriétaire ; **la garde serveur fait foi**.
- Isolation des modules : un module ne peut pas appeler un autre module ; écrans fusionnés limités à leurs modules déclarés + liste `FXNAV` de la coquille ; couloirs spéciaux hors module seulement pour le catalogue commun.
- Données affichées par `textContent` ; HTML serveur entièrement échappé (`& < > " '`) ; aucun ID Drive complet rendu à la page (mise en route, installation).

### 5.5 Simulation des services pour les modules (Routeur.gs)
- `PROPS_('<MOD>')` : clés préfixées `<MOD>:`, `AUTOPILOT_RACINE_ID` commune (nettoyée, réservée au propriétaire, contrôlée « AutoPilot-MEGA ») ; `deleteAllProperties` et `setProperties(…, true)` refusés ; clés **lourdes** (qui grossissent avec les objets : `AP_RAC_*`, `PIO_RACC_*`, `AA_JOUR_*`, `AC_RACC_*`…) rangées dans `_mega/etat-<mod>.json` (5 Mo max, alerte 2 Mo) ; règle prudente si la racine change (`MEGA:MAGASIN:<mod>`).
- `CACHE_`, `VERROU_`, `HTML_` (préfixe `<MOD>_` des fichiers ; charte commune ; pages Drive), `SCRIPT_` (getUrl `?m=<mod>`, vide pour CA, nue pour AT ; déclencheurs filtrés par module via `MEGA_<MOD>__<nom>`), `DRIVE_` (enveloppe ancres B5). Toute méthode non listée : erreur « non simulée par la méga-app ».

### 5.6 Pages hébergées sur Drive et mise à jour
Voir SOC-F55 à F57 : manifeste SHA-256 généré au build (`PAGES_DRIVE_`), page collée prioritaire, dossier par projet, contrôle des versions de chaque fichier de code (`MEGA_VERSIONS_`, `MEGA_REGROUPE_`, `MEGA_CIBLE_.fichiers`), mise à jour automatique par l'API Apps Script (déploiement existant conservé), sauvegarde et retour.

---

## 6. Cohabitation et migration (à traiter à part)

| Mécanisme | Ce qu'il fait en v19 | Équivalent v2 ? |
|---|---|---|
| **Hébergement des apps telles quelles** : iframes srcdoc, Adaptateur (google.script.run simulé), AdaptateurFusion/Clic/Catalogue/CatalogueRa, simulation PROPS_/CACHE_/VERROU_/HTML_/SCRIPT_/DRIVE_, préfixes `<MOD>:`, magasin `etat-<mod>.json`, contrôle de collage, bouchons Editeur.gs | permet de faire tourner 8 apps inchangées dans une webapp | **Non** (v2 native). Garder les besoins : isolation, contrôle de version des fichiers, fonctions d'éditeur des modules |
| **Écrans fusionnés** (masquage d'onglets par sélecteurs CSS, bouton ⇄, relais pageAp/pagePio, MEGA:FUSION) | dédoublonne des écrans des apps | **Non comme mécanisme** ; **oui comme écrans** (affaire, réglages, équipements, E/S, essais deviennent les écrans uniques) |
| **Miroir / double écriture** (R5–R12) : crochets `VISION_.brancher` sur `apiAffaireCorriger`, `apiAffaireLier`, `apiSaveProject`, `apiSave`/`apiCreate` AA, `apiEnregistrerEtude`, `saveProjectToServer` RA, `sauvegarderCampagneDrive` AC, `apiSave`/`apiArchiver`/`apiAffaireLier/Delier`/`apiOrganisationGeste`/`apiAffairePerimetre` AT ; vérification de lecture (`verifierLecture`) ; journal `MEGA:MIROIR` ; règle E (valeur locale différente gardée dans `_origine.<app>`, écart noté) ; `MEGA:ES_RETARD` ; `MEGA:RETRAITS:<code>` | chaque enregistrement d'une app est reflété dans le référentiel | **Non** : en v2 les écrans écrivent directement le référentiel. Garder la notion d'**écart** (règle E, rapprochements) seulement pour l'import |
| **Visions** (`VISION_.<app>.depuisApp / versApp / compter / compterModele`) | conversion pure format d'app ↔ référentiel, aller-retour exact | **Oui pour l'import unique** (depuisApp + règles d'adoption PIO→AP→AA→AC→RA→AT) ; versApp seulement si un export au format d'origine est voulu |
| **B5 « un seul référentiel »** : interrupteur `MEGA:B5`, marque `MEGA:B5_MARQUE`, ancres `mega-ancre` (petit JSON remplaçant le fichier d'app : module, affaire, partie, cible, n, multi-affaires PIO), `_mega/b5-ancres.json`, façade AFFAIRE_, coutures RA (classeur en mémoire), lecture seule AT, `DIAG_/APPLIQUER_MEGA_B5` | fin de la double écriture module par module | **Non** (v2 = référentiel seul dès le départ) |
| **Import** (Import.gs, section « Reprise des données ») : copie des dossiers des apps (racine AutoPilot, Étude process, PLC IO Lite, AutoArchi, AutoControl, RackArchitect, AutoTerrain) vers une destination neuve, par lots de 240 s, plan + journal, marque `mega-import:<ancien ID>`, réécriture des IDs dans les copies, raccourcis recréés, liste « à faire » | jamais d'écriture sur la source | **Oui, sous forme d'import unique** des données existantes (une fois), idéalement sans étape « copie » intermédiaire |
| **Conversion** (Conversion.gs, écran `#/conversion`) : tâches (affaire, app, fichier), ordre PIO→AP→AA→AC→RA→AT, validation par aller-retour, marqueur `affaire.importe`, refus > 1,5 Mo d'_origine, doublons (le plus récent à la date d'origine), complément, INDEX AT reconstruit | remplit le référentiel depuis les copies | **Oui (import unique)** : à fusionner avec l'import ; garder rapprochement par alias puis nom (signalé), jamais de fusion douteuse |
| **À rattacher** (`apiConversionARattacher`, `apiConversionRattacher`, écran `#/rattacher`) | objets non rangés : choix manuel d'affaire (et projet pour une campagne) | **Oui pendant l'import** |
| **Reprise complément** (Reprise.gs) : diff source ↔ copie (nouveaux, modifiés, supprimés, renommés, déplacés, conflits, à voir), rejeu par les fonctions d'app | rattrapage des changements faits dans les anciennes apps pendant la transition | **Non** si bascule franche ; sinon import relançable idempotent |
| **Export au format d'origine** (`APPLIQUER_MEGA_EXPORT_ORIGINE`, vers Exports/) | point de retour vers les apps séparées | Optionnel (garde-fou de transition) |
| **Retraits détectés** (`APPLIQUER_MEGA_RETRAITS`), **Source des lectures** (`MEGA:SOURCE`), **Resync** (`MEGA_RESYNC`), **Doublons RA** (`APPLIQUER_MEGA_RA_DOUBLONS`), **Copies internes** (`MEGA:COPIES` lite.adresses), `DIAG_MEGA_RESEAU` (réseau du site bâti à blanc), `DIAG_MEGA_MIROIR` | outils de transition | **Non** |
| **Lecture directe entre modules** (`SOURCE_`, jetons de fraîcheur `_origine.<app>.jeton`) | publications régénérées depuis le référentiel, repli fichier | **Oui** sous forme simple : les exports/publications sont calculés depuis le référentiel |
| **Racine « AutoPilot-MEGA » obligatoire** | protège le vrai dossier AutoPilot pendant l'essai | À revoir : garder une protection équivalente pendant l'import (ne jamais écrire dans les dossiers sources) |
| **Champs `alias.<app>` et `_origine.<app>`** | traçabilité vers les ids/fichiers des apps et aller-retour exact | Garder `alias` comme trace d'import (recherche par ancien id, QR existants) ; `_origine` seulement pour les données non modélisées qu'on ne veut pas perdre |

---

## 7. Points de vigilance pour la réécriture

1. **Un champ = un écrivain** : la table des écrivains est le cœur fonctionnel (qui a le droit de modifier quoi, y compris les règles conditionnelles par provenance/type et les champs figés). En v2, même sans modules séparés, elle doit survivre comme règles de droits/édition par écran (sinon les écrans communs perdent le « qui écrit quoi » et le verrou des E/S en place).
2. **Retrait, jamais effacement** : `retireLe` partout ; les retirés restent lisibles (recherche, versions, journal) et sont exclus des calculs.
3. **Historique à l'octet + purge 20 / 1 par jour sur 60 j / à garder** et restauration réversible : à reproduire (c'est la seule sauvegarde métier).
4. **Contrôle optimiste par rev** à chaque écriture depuis un écran, et verrou serveur ; prévoir le cas de deux déploiements écrivant les mêmes données (Bureau/Terrain).
5. **Avancement calculé, jamais stocké** (prévue → affectée → câblée → essayée → validée ; câblée sans source aujourd'hui) ; discordances listées, jamais corrigées.
6. **Ids** : générateur unique, préfixes et formes stricts ; `usi-`/`zon-`/`lig-` viennent de l'arbre d'organisation d'AT (forme différente) ; les QR collés sur les armoires pointent `#/fiche/<code>/<aut-…>` → **conserver les aut- et le format d'URL** (ou une redirection).
7. **Code d'affaire** : normalisation et codes réservés identiques partout (navigateur et serveur) ; `ZZ-*` = archivage AT ; un dossier d'affaire en double bloque l'affaire.
8. **Réseau du site hors affaire** (reseau.json) avec liens vers les affaires : un objet réseau peut concerner plusieurs affaires ; les lecteurs (recherche, fiche, prêt, connaissance) filtrent « les siens ».
9. **Limites Apps Script** omniprésentes : 6 min d'exécution (budgets 4 min, lots 240 s, `interrompue`/curseurs), 500 Ko par retour (pages en morceaux), 9 Ko par propriété (journaux plafonnés), ~8 Mo par projet (pages sur Drive), 5 Mo referentiel.json. La v2 doit garder la reprise par curseur des traitements longs (veilleur, connaissance, import).
10. **Lecture seule par défaut** : tous les écrans transverses sont en lecture seule et renvoient vers l'outil écrivain ; garder cette séparation (ou la remplacer explicitement par de l'édition directe contrôlée par la table des écrivains).
11. **Propriétaire vs visiteur** : en v19, tout visiteur lit tout (exécution « en tant que moi ») ; décider explicitement du modèle de droits v2.
12. **Pas d'IA appelée** : propositions/inbox/connaissance n'appellent aucune API ; la validation humaine passe toujours par l'écrivain du champ, et l'acceptation est vérifiée par relecture.
13. **Jour de Paris** pour toutes les dates affichées et les noms de fichiers datés (jamais le jour UTC) ; ISO UTC dans les données.
14. **Fichiers publiés** (noms `<jour>_<code>_<module>…`, enveloppe `automatisme/v1`, vues `site-<usi>.json`, `projet.json`) : lus par AutoCarte et par les anciennes apps ; à garder si des lecteurs externes subsistent.
15. **Catalogue matériel commun** : écrivain unique, fichiers neufs datés jamais écrasés, fusion « zéro perte », compatibilité des anciens formats PIO et RA.
16. **Import unique** : reprendre l'ordre d'adoption PIO → AP → AA → AC → RA → AT, rapprochement par alias puis nom **signalé**, cas douteux listés (« à rattacher »), jamais fusionnés ; ne jamais écrire dans les dossiers sources ; valider par comptes avant/après.
17. **Accessibilité / impression** : cible 44 px, contrastes, clair/sombre, impression A4 de six écrans ; textes d'aide et messages d'erreur « cause brute + rien n'a été écrit » sont une constante d'UX à conserver.
18. **Ce qui n'est PAS dans le socle** : le module MES d'AutoTerrain (gelé), les sauvegardes/journées/pivot d'AT, les impressions propres aux apps — inventoriés avec les modules.

---

### Annexe A — Fonctions globales appelables du socle (google.script.run)

Coquille : `apiCoque`, `apiCoqueAdresse`, `api`, `apiPage`.
Navigation/affaire : `apiNavAffaires`, `apiNavAffaire`, `apiNavCreerAffaire`, `apiNavCorrigerAffaire`, `apiNavCreerProjet`, `apiNavAjouterAutomate`, `apiNavAvancement`.
Lectures : `apiNavRecherche`, `apiNavRechercheToutes`, `apiNavFicheAutomate`, `apiNavEtiquettes`, `apiNavEcarts`, `apiNavRemise`, `apiPoint`, `apiNavJournal`, `apiNavReseau`, `apiNavReseauLogique`, `apiNavVues`, `apiNavObjet`, `apiNavObjetRetrouver`, `apiNavEquipements`, `apiNavEs`, `apiNavEssais`, `apiNavPret`, `apiNavCharte`, `apiAtelierModele`.
Versions : `apiNavVersions`, `apiNavRestaurerVersion`, `apiNavMarquerVersion`.
Propositions : `apiNavPropositions`, `apiNavTraiterProposition`.
Paquet : `apiNavPaquetExport`, `apiNavPaquetApercu`, `apiNavPaquetImport`.
Mise en route : `apiMiseEnRouteVide`, `apiMiseEnRouteIndexAT`, `apiMiseEnRouteReglages`, `apiMiseEnRouteIndexAA`, `apiMiseEnRouteDeclencheursAT`, `apiMiseEnRouteVuesSite`.
Migration : `apiImportApercu`, `apiImportLot`, `apiConversionApercu`, `apiConversionLot`, `apiConversionARattacher`, `apiConversionRattacher`, `apiRepriseApercu`, `apiRepriseLot`.
Couloirs via `api('pio'|'ra'|'aa', …)` : `apiCatalogueCommunLire`, `apiCataloguePublierApercu`, `apiCataloguePublier`, `apiCatalogueCommunRaApercu`, `apiCatalogueCommunRaAjouter`, `apiCatalogueRack`.
Déclencheur : `MEGA_VEILLEUR__nuit` (+ Terrain : `MEGA_AT__*`).

### Annexe B — Fonctions d'éditeur du socle (propriétaire ; APPLIQUER_ = dry-run sauf CONFIRMER_ = 'OUI')

`DIAG_MEGA`, `DIAG_PROPRIETES`, `DIAG_STOCKAGE`, `DIAG_/APPLIQUER_MEGA_FUSION`, `APPLIQUER_MEGA_PAGES`, `DIAG_/APPLIQUER_MEGA_INSTALLATION`, `DIAG_/APPLIQUER_MEGA_MAJ`, `APPLIQUER_MEGA_MAJ_RETOUR`, `DIAG_/APPLIQUER_MEGA_AFFAIRE_EXEMPLE`, `DIAG_/APPLIQUER_VEILLEUR` (CONFIRMER_VEILLEUR = 'OUI' | 'RETIRER'), `DIAG_/APPLIQUER_CONNAISSANCE`, `DIAG_/APPLIQUER_INBOX`, `DIAG_PROPOSITIONS` ; migration : `DIAG_/APPLIQUER_MEGA_IMPORT` (IMPORT_SOURCES), `DIAG_/APPLIQUER_MEGA_CONVERSION`, `DIAG_/APPLIQUER_MEGA_INDEX_AT`, `DIAG_/APPLIQUER_MEGA_REPRISE`, `DIAG_MEGA_MIROIR`, `DIAG_MEGA_RESEAU`, `DIAG_/APPLIQUER_MEGA_EXPORT_ORIGINE`, `DIAG_/APPLIQUER_MEGA_RETRAITS`, `DIAG_/APPLIQUER_MEGA_SOURCE`, `DIAG_/APPLIQUER_MEGA_B5`, `DIAG_/APPLIQUER_MEGA_RESYNC`, `DIAG_/APPLIQUER_MEGA_RA_DOUBLONS`, `DIAG_MEGA_COPIES` ; plus tous les bouchons `DIAG_<MOD>_*` / `APPLIQUER_<MOD>_*` / `<MOD>_*` des modules (Editeur.gs).
