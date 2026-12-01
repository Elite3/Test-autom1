/* Aide (v19 : page « ?p=aide » ouverte par le « ? » de la barre, au chapitre de l'onglet affiché ; sommaire et
   recherche). Route #aide/<chapitre> ; le « ? » de la barre y mène avec le chapitre du module affiché.
   Seuls les écrans déjà refaits en v2 sont documentés ; le reste viendra avec ses modules. */
(function () {
  var AP2 = window.AP2, ui = AP2.ui, esc = ui.esc;
  var b = function (t) { return '<span class="touche-aide">' + esc(t) + '</span>'; };

  /* id : ancre (#aide/<id>) ; modules : ids de domaine dont le « ? » mène ici. */
  var CHAPITRES = [
    { id: 'demarrer', titre: 'Prise en main', html:
      '<h3>Les modules</h3><ul>' +
      '<li>Sur ordinateur, les modules sont dans le menu (sur le côté ou en haut, selon la disposition choisie dans l\'Apparence).</li>' +
      '<li>Sur téléphone, <b>tous les onglets tiennent dans la barre</b> : une icône au-dessus d\'un nom court (Cockpit · Chantier · Interv. · Affaires). Un seul appui pour changer de module. ' + b('☰') + ' ouvre le menu complet (élément en cours, état de la synchronisation, version).</li>' +
      '<li>Tout est chargé à l\'ouverture : changer d\'onglet est instantané, même sans réseau.</li></ul>' +
      '<h3>Les boutons de la barre du haut</h3><div class="defile"><table class="tableau-aide"><tr><th>Bouton</th><th>Rôle</th></tr>' +
      '<tr><td>' + b('?') + '</td><td>Ouvre cette aide, au chapitre de l\'onglet affiché.</td></tr>' +
      '<tr><td>' + b('Aa') + '</td><td>Taille d\'affichage (ordinateur et tablette ; masqué sur téléphone, où l\'on zoome aux doigts). Chaque appui passe à la suivante : 90 % → 100 % → 115 % → 130 % → 150 % → <b>Auto</b>. En Auto, l\'écran reste à 100 % jusqu\'à 1 500 px de large, puis grandit avec l\'écran (≈ 125 % sur un écran 1920) ; une tablette tactile reste à 100 %. L\'appareil retient le réglage.</td></tr>' +
      '<tr><td>' + b('☀') + '</td><td>Mode plein soleil : fonds clairs et contraste renforcé pour lire dehors. Fond jaune quand il est actif. Il vaut pour tous les onglets et l\'appareil s\'en souvient ; un nouvel appui rend les couleurs de votre apparence.</td></tr>' +
      '<tr><td>' + b('Apparence') + '</td><td>Couleurs, forme, police, densité et disposition, enregistrées pour votre compte sur tous vos appareils.</td></tr>' +
      '<tr><td>Initiales</td><td>Votre compte et votre rôle.</td></tr></table></div>' +
      '<h3>Une fenêtre avec des changements non enregistrés</h3><p>Si vous touchez le fond, appuyez sur Échap ou changez de page alors qu\'une fenêtre a des champs modifiés, la fenêtre « Modification non enregistrée » demande : <b>Enregistrer</b> (comme son bouton ; si l\'enregistrement est refusé, vous restez, avec un message), <b>Abandonner</b> (fermer sans enregistrer) ou <b>Rester</b> (rien ne change).</p>' },
    { id: 'sauvegarde', titre: 'Sauvegarde et synchronisation', html:
      '<p>Il n\'y a pas de bouton Enregistrer : chaque saisie est écrite sur le Drive tout de suite, ou gardée sur l\'appareil puis envoyée dès que possible.</p>' +
      '<h3 id="aide-multi">Plusieurs appareils, plusieurs personnes</h3><p>Si un collègue a écrit sur le même projet entre-temps, votre saisie n\'est pas perdue : le projet est relu et votre geste (case cochée, note, statut, report…) est <b>rejoué sur la version à jour</b>, qui garde aussi ce qu\'a fait le collègue. Il n\'est refusé que s\'il ne s\'applique plus (action supprimée entre-temps, par exemple), avec la raison.</p>' +
      '<h3>Le badge en bas à droite</h3><div class="defile"><table class="tableau-aide"><tr><th>Badge</th><th>Signification</th></tr>' +
      '<tr><td><b>✓ sauvé 14:32</b> (vert)</td><td>Le Drive a tout ; l\'heure est celle de la dernière relecture (la date s\'ajoute si ce n\'est pas aujourd\'hui).</td></tr>' +
      '<tr><td><b>● à envoyer</b> (gris)</td><td>Gardé sur l\'appareil, pas encore parti : l\'envoi suit.</td></tr>' +
      '<tr><td><b>↻ envoi</b> (orange)</td><td>Envoi en cours.</td></tr>' +
      '<tr><td><b>○ hors ligne</b> (gris)</td><td>Pas de réseau. Le nombre de saisies en attente suit ; elles partiront seules.</td></tr>' +
      '<tr><td><b>• N photo(s)</b></td><td>Photos encore à envoyer.</td></tr>' +
      '<tr><td><b>⚠ conflit — toucher</b> (rouge)</td><td>Une saisie n\'a pas pu être rejouée sur la version à jour : touchez le badge pour choisir (Réappliquer sur la version actuelle, ou Abandonner).</td></tr>' +
      '<tr><td><b>⚠ envoi en échec — toucher</b> (rouge)</td><td>Le serveur a refusé une saisie, ou trois essais de suite ont échoué. Elle reste sur l\'appareil ; un bandeau rouge en haut le dit aussi. Touchez pour Réessayer ou Abandonner.</td></tr></table></div>' +
      '<p>Le bouton rond ' + b('↻') + ' à côté envoie tout de suite ce qui attend — et, s\'il n\'y a rien à envoyer, <b>relit le serveur</b> (pour voir ce qui a été fait sur un autre appareil). Il répond « ✓ envoyé », « ✓ à jour », « hors ligne — en attente » ou « échec : … ». Toucher le badge ouvre la fenêtre <b>Synchronisation</b> : la liste de ce qui attend, et « ↻ Envoyer / relire maintenant ».</p>' +
      '<h3 id="aide-hors-ligne">Hors ligne</h3><p>Sans réseau, on continue de travailler : saisies et photos attendent dans une file et partent seules au retour du réseau. Le badge affiche « ○ hors ligne » et un bandeau sous la barre le rappelle.</p>' +
      '<div class="encadre-aide piege"><b>Ne rechargez pas l\'onglet hors ligne</b> C\'est Apps Script qui sert la page : un onglet rechargé, fermé puis rouvert sans réseau affiche une page d\'erreur du navigateur jusqu\'au retour du réseau. Vos saisies, elles, restent sur l\'appareil et repartiront.</div>' },
    { id: 'cockpit', modules: ['cockpit'], titre: 'Cockpit', html:
      '<p>L\'écran du matin : <b>quoi faire maintenant</b>, tous projets confondus (ceux de l\'affaire choisie dans ' + b('🗂 Affaire') + ' sous la barre, le même choix que dans le Suivi chantier ; « Toutes les affaires » pour tout voir).</p>' +
      '<h3 id="aide-cockpit-tete">En tête</h3><ul>' +
      '<li><b>Le bandeau</b>, à côté du titre : « ⏰ N en retard » (ou « ✓ Rien en retard ») et le prochain rendez-vous à heure de votre agenda.</li>' +
      '<li><b>⚠ Forçages actifs</b> (cadre rouge tant qu\'il en reste un) : chaque shunt, forçage, pontage posé et pas encore levé — adresse = valeur, projet, zone, automate, type, « Depuis le … · par … », motif. Aucun forçage : une seule ligne « Aucun forçage actif — ＋ Poser un shunt ».</li>' +
      '<li>' + b('＋ Poser un shunt') + ' : projet, zone / équipement, automate / CPU, adresse / mnémonique (obligatoire), type, valeur forcée, motif / risque, posé par → ' + b('Poser') + '. ' + b('Lever') + ' sur la ligne quand il est retiré : il quitte le Cockpit mais reste au registre du projet.</li>' +
      '<li><b>Les 7 indicateurs</b> : Projets, En retard, Sous 3 j, À valider, En cours, À traiter, Terminées. Toucher En retard, Sous 3 j ou À valider mène à la rubrique correspondante. Avec le filtre « Lignes de @… », ces trois-là comptent les lignes du filtre.</li></ul>' +
      '<h3 id="aide-cockpit-rubriques">Les rubriques</h3><ul>' +
      '<li><i>En retard</i>, <i>Aujourd\'hui</i>, <i>À débloquer</i> (à valider), <i>Demain</i>, <i>Cette semaine</i>, puis <i>En cours</i> (actions en cours sans échéance, en retard ou lointaines) : regroupées par projet, chaque rubrique porte son nombre. Le filtre <b>Lignes</b> garde « @Nom et sans responsable ».</li>' +
      '<li>' + b('Fait') + ' termine l\'action ; ' + b('Reporter') + ' déplie sous la ligne Demain, Dans 1 semaine, ou une date puis OK (le panneau reste ouvert si l\'écran se met à jour) ; ' + b('Ouvrir') + ' ouvre le Suivi chantier sur ce projet, à la carte de l\'action. ' + b('Fait') + ' et ' + b('Reporter') + ' agissent sans changer le projet ouvert dans le Suivi chantier.</li>' +
      '<li><b>⚠ À surveiller</b>, sous les rubriques : les projets qui dorment (actions ouvertes, rien d\'écrit depuis longtemps ; la ligne ouvre le Suivi) et « 📅 Semaine prochaine » (mêmes gestes). Au-delà de 5 lignes, « + N autres » les déplie.</li>' +
      '<li>Ajout v2 : la <b>saisie rapide</b> (projet, puis <code>@Nom</code> et <code>#JJ/MM</code>, <code>/i</code> pour une info) en tête de la colonne.</li></ul>' +
      '<h3 id="aide-cockpit-journal">Journal, agenda et mails</h3><ul>' +
      '<li><b>Journal</b> : choisissez le projet, écrivez une note courte, ' + b('✎ Noter') + ' ; ' + b('→ Action') + ' la passe en action « À faire » du projet et elle quitte la liste.</li>' +
      '<li><b>Agenda</b> (votre agenda Google, en lecture seule, 7 jours) : ' + b('＋ Projet') + ' rattache un rendez-vous à un projet (le Suivi en garde une copie) ; si le titre cite un projet, « ＋ projet ? » le fait en un clic. « 📌 Déjà rattaché à … » : ' + b('✎ Noter') + ' prend une note du journal liée au rendez-vous. Déplacé dans Google : « ⚠ Déplacé dans l\'agenda — copie du projet : … », la copie ne change que par ' + b('↻ Mettre à jour la copie') + '. Un rendez-vous rattaché absent de l\'agenda est listé sous « Rattachés, introuvables dans l\'agenda » : rien n\'est effacé.</li>' +
      '<li><b>Mails liés</b> (ajout v2) : les mails récents qui citent vos affaires, en lecture seule ; « Rattacher » en garde la trace dans un projet.</li>' +
      '<li>Sans réseau, le Cockpit montre la dernière copie, avec sa date ; les gestes partent au retour du réseau.</li></ul>' },
    { id: 'chantier', modules: ['chantier'], titre: 'Suivi chantier', html:
      '<p>Le carnet de chantier : on note les actions (qui fait quoi, pour quand) et les informations (décisions, constats), on les suit, et on sort un compte rendu numéroté. Trois onglets : <b>Saisie</b>, <b>Suivi</b> (avec un badge rouge qui compte les urgences) et <b>CR</b>. En haut : le projet (menu déroulant, limité à l\'affaire choisie dans ' + b('🗂 Affaire') + ', avec « ＋ Nouveau chantier… »), ' + b('🗑') + ' archiver le projet, la pastille « CR n°N », ' + b('↩') + ' annuler et ' + b('☰') + ' réglages.</p>' +
      '<ul><li>Une affaire choisie dans ' + b('🗂 Affaire') + ' : le projet ouvert qui n\'est pas dans l\'affaire reste ouvert ; il reste dans le menu, marqué <b>« hors affaire »</b>, tant que vous n\'en changez pas.</li>' +
      '<li>Un seul projet dans l\'affaire, et ce n\'est pas celui qui est ouvert : un bandeau propose de l\'ouvrir (' + b('Ouvrir') + ' / ' + b('Non') + ') ; si un « ✏ Modifier » n\'est pas enregistré, la fenêtre « Modification non enregistrée » demande d\'abord.</li>' +
      '<li><b>« ＋ Nouveau chantier… »</b> avec une affaire choisie : le projet est créé <b>lié d\'office</b> à cette affaire (elle est proposée dans le formulaire). Depuis l\'écran Affaires, le formulaire s\'ouvre sur « ＋ Nouvelle affaire ».</li></ul>' +
      '<h3 id="aide-saisie">Saisie rapide</h3><ol><li>Choisissez ' + b('Action') + ' (responsable et échéance) ou ' + b('Info') + ' (ni l\'un ni l\'autre).</li><li>Écrivez le texte. Raccourcis : <code>@Nom</code> le responsable, <code>#25/03</code> ou <code>#25/03/2027</code> l\'échéance, <code>/action</code> (<code>/a</code>) ou <code>/info</code> (<code>/i</code>) en début de texte : action ou info pour cette saisie seulement.</li>' +
      '<li>' + b('Ajouter ↵') + ' ou Entrée (Maj + Entrée pour aller à la ligne). L\'élément arrive « À faire », marqué nouveau ; « ajouté cette session » rappelle les dernières saisies.</li></ol>' +
      '<h3 id="aide-suivi">Suivi des actions</h3><ul><li>En tête : les compteurs, puis les forçages actifs et les « Notes du journal à traiter » du projet ; ensuite les « Actions actives », les 📅 rendez-vous rattachés, le « Journal de bord » (les infos) et « Archives (N) ».</li>' +
      '<li><b>Changer le statut</b> : touchez la pastille (À faire → Planifié → En cours → À valider → À faire). <b>Terminer, c\'est la case à cocher.</b> Après un appui, la liste ne bouge pas pendant 4 secondes.</li>' +
      '<li>Sur la carte : 📷 photo, 🖼️ galerie, ✏ Modifier (se déplie sous la carte), 🗑 supprimer (sans question : ' + b('↩') + ' rattrape), 💬 notes (« Ajouter une note… », puis « ↳ répondre »).</li>' +
      '<li><b>Rouge foncé</b> : ce qui est nouveau depuis le dernier compte rendu ; il s\'efface au CR suivant.</li>' +
      '<li>' + b('Archiver terminés') + ' range les actions terminées : elles sortent des compteurs et des CR.</li>' +
      '<li><b>Reports</b> : une échéance déjà posée qui change est notée ; la carte montre « 12/11 (prévue le 28/10, reportée 2×) ».</li>' +
      '<li>Un « ✏ Modifier » ouvert avec des changements est protégé : avant de changer de projet, de page ou d\'importer, la fenêtre « Modification non enregistrée sur « P » » propose Enregistrer, Abandonner ou Rester.</li></ul>' +
      '<h3 id="aide-cr">Compte rendu par projet</h3><p><b>Présents</b> (gardés d\'un CR à l\'autre) et <b>Prochaine réunion</b> (vidée à chaque CR), « Derniers CR émis » (📄 Réimprimer), la case « Déposer chaque CR émis dans le Drive du projet » (cochée d\'office), puis l\'aperçu exact du document. ' + b('🖨 Contrôle') + ' l\'imprime pour relecture sans l\'émettre ; ' + b('Générer CR n°N') + ' émet le CR (le numéro passe au suivant, le rouge « nouveau » s\'efface) et, si cette case est cochée, le dépose en PDF dans <code>Affaires/&lt;code&gt;/Suivi chantier/CR/</code> ; décochée, le CR est émis sans être déposé. ' + b('✎ n°') + ' fixe le numéro du prochain CR. Photos : Compact, Normal ou Grand.</p>' +
      '<h3 id="aide-cr-resp">Compte rendu par responsable</h3><p>' + b('Par responsable') + ' fait le CR d\'une personne ou d\'une entreprise <b>sur tous les projets à la fois</b>, regroupé par projet. Il n\'est pas numéroté ; générer efface le rouge « nouveau » de cette personne seulement.</p>' +
      '<h3 id="aide-menu">Menu ☰ et annulation</h3><ul><li><b>Sauvegarde / Restauration</b> : ' + b('⬇ Télécharger la sauvegarde (.json)') + ' exporte le projet ouvert (photos : référence seulement, l\'image reste dans Drive) ; ' + b('⬆ Importer un fichier .json') + ' ajoute ses éléments au projet ouvert sans écraser ceux qui y sont. ' + b('🕓 Historique des versions') + ' ouvre le journal de l\'affaire (revenir à une version précédente : plus tard).</li>' +
      '<li><b>Import JSON IA (Gemini)</b> : ' + b('📋 Copier le format pour l\'IA') + ', puis collez la réponse et ' + b('📥 Importer JSON IA') + '. Le JSON est vérifié en entier : refusé, rien n\'est créé. Le projet doit exister (sinon « ＋ Nouveau chantier » d\'abord).</li>' +
      '<li><b>Gestion des projets</b> : compteurs, libellé du CR (projet ouvert seulement), × pour archiver un projet.</li>' +
      '<li>' + b('↩') + ' (ou Ctrl+Z hors d\'un champ) annule les 30 derniers gestes du projet ouvert ; la liste repart à zéro au changement de projet. Elle ne revient ni sur les photos, ni sur le numéro de CR, ni sur les forçages et les notes du journal.</li></ul>' },
    { id: 'interventions', modules: ['interventions'], titre: 'Interventions', html:
      '<p>Le <b>Suivi d\'intervention</b> : les fiches d\'intervention d\'un projet (dépannage, mise en service, visite…), avec leur n° <code>INT-AAAA-NNN</code>. « Interventions » ouvre le dernier projet ouvert sur cet appareil ; on en change par le menu déroulant de la barre projet (limité à l\'affaire choisie dans ' + b('🗂 Affaire') + ', comme le Suivi chantier ; « hors affaire » et le bandeau « Un seul projet dans l\'affaire » y marchent de même). ' + b('+ Projet') + ' crée un projet (affaire et projet en un formulaire).</p>' +
      '<h3 id="aide-interv-liste">La liste</h3><ul>' +
      '<li>En tête : « Suivi d\'intervention · N » (N = toutes les fiches du projet, sans filtre ; masqué sur téléphone), puis ' + b('📤') + ' (déposer le rapport complet dans le Drive du projet), ' + b('☰') + ' (export et sauvegarde), ' + b('+ Intervention') + ' et ' + b('⋯') + ' (autres actions : 📊 Temps passé ; Échap le referme).</li>' +
      '<li><b>Filtres</b> : recherche (titre, site, textes, et aussi le n°, l\'intervenant, l\'équipement et la suite), site, statut (Terminée, En cours, À suivre), période (30 derniers jours, 3 ou 12 derniers mois : une fiche sans date en sort). Ils restent le temps de la session, d\'un projet à l\'autre, et ne sont jamais enregistrés.</li>' +
      '<li><b>Les quatre chiffres</b> portent sur la liste filtrée : Interventions, Temps cumulé, À suivre et Alertes (en rouge s\'il y en a).</li>' +
      '<li><b>Les cartes</b>, de la plus récente à la plus ancienne : liseré vert (Terminée), ambre (En cours) ou rouge (À suivre) ; date, site, objet, durée, statut ; l\'objectif (ou l\'état observé) sur une ligne ; les drapeaux « ⚠ N° en double », « ⚠ Alerte » (point d\'attention), « 💡 REX », « ⌨ Prog. » ; « · en attente de synchronisation » tant que la fiche n\'est pas partie.</li>' +
      '<li><b>N° en double</b> : deux appareils qui créent une fiche sans s\'être échangé leurs fiches peuvent donner le même n°. Un avis rouge le dit en tête de liste, et un message l\'annonce une fois quand il apparaît à la relecture. Rien n\'est renuméroté sans votre accord.</li>' +
      '<li>Rôle « lecture » : la liste se consulte, sans ' + b('+ Intervention') + ', ' + b('+ Projet') + ', ' + b('📤') + ' ni restauration.</li>' +
      '<li>' + b('🗑 Archiver le projet') + ' : le projet sort des sélecteurs, ici comme dans le Suivi chantier et le Cockpit ; ses fiches restent dans le dossier de l\'affaire. Après la question, ce qui n\'est pas encore parti est envoyé d\'abord ; si une saisie ne part pas (hors ligne, refus, conflit), l\'archivage est annulé et rien ne bouge.</li></ul>' +
      '<h3 id="aide-interv-fiche">La fiche</h3><ul>' +
      '<li>Toucher une carte ouvre sa fiche ; ' + b('+ Intervention') + ' en crée une, datée du jour, « En cours », avec le n° suivant. ' + b('← Retour à la liste') + ' (ou le retour du téléphone) ramène à la liste.</li>' +
      '<li>Dans l\'ordre : l\'objet, puis date, site / client, projet / ligne (une étiquette libre, qui ne range rien), durée et statut ; le n°, l\'intervenant, les heures d\'appel, d\'arrivée et de fin, l\'équipement ; les photos ; puis état observé, objectif, cas technique, programmation, point d\'attention, état final et suite (ce que le client doit savoir), retour d\'expérience.</li>' +
      '<li><b>Tout s\'enregistre en tapant</b>, sans bouton : chaque frappe est gardée sur l\'appareil, et part vers le Drive en quittant le champ (ou au plus tard 10 s après). Hors ligne, elle part au retour du réseau. Si un collègue modifie la même fiche pendant que vous tapez, sa modification s\'affiche quand vous quittez le champ ; seul le même champ changé des deux côtés demande de choisir (fenêtre Synchronisation).</li>' +
      '<li><b>N° en double</b> : l\'avis de la fiche dit qui porte aussi ce n° et laquelle renuméroter (la plus récente) ; ' + b('Renuméroter celle-ci en INT-…') + ' le fait après confirmation. Une fiche déjà imprimée ou remise au client garde son n°.</li>' +
      '<li>' + b('⎘ Dupliquer') + ' : une copie datée du jour, « (copie) », En cours, n° suivant, sans durée, heures, état final, suite, point d\'attention, REX ni photos. ' + b('🗑 Supprimer') + ' après confirmation (irréversible).</li>' +
      '<li>Une fiche faite pour une action du Suivi chantier le dit (« ↳ Action du Suivi Chantier : … ») ; ' + b('✂ Délier') + ' retire ce lien, la fiche reste.</li>' +
      '<li><b>Photos</b> : ' + b('📷 Photo') + ' (appareil photo), ' + b('🖼️ Galerie') + ' (plusieurs à la fois), toucher la zone en pointillés, y glisser une image, ou Ctrl + V pour coller une capture quand la fiche est ouverte. La photo est gardée sur l\'appareil, puis envoyée dans le Drive de l\'affaire (<code>Affaires/&lt;code&gt;/Interventions/Photos/</code>) ; hors ligne, elle part au retour du réseau (« à envoyer » sur la vignette). Toucher une vignette l\'agrandit ; la légende s\'enregistre en quittant le champ ; ✕ la supprime après confirmation.</li>' +
      '<li>Rôle « lecture » : la fiche se consulte, champs grisés, photos visibles sans ajout ni suppression ; ' + b('🖨 Imprimer') + ' reste (sans n° attribué ni dépôt).</li></ul>' +
      '<h3 id="aide-interv-documents">Documents</h3><ul>' +
      '<li>' + b('🖨 Imprimer') + ' (dans la fiche) : le <b>rapport d\'intervention</b> de cette fiche, pour le client (A4 : cartouche, état final, ce qui a été fait, point d\'attention, suite à donner, photos, cases de visa ; le retour d\'expérience n\'y est jamais). Avant l\'impression : une fiche sans n° en reçoit un ; un n° en double est signalé (la plus récente : OK la renumérote puis continue) ; ce qui manque pour que le client comprenne la fiche (site, intervenant, heures, état final, suite) et les photos pas encore chargées sont dits, « Imprimer quand même ? ». Dans la fenêtre du navigateur, choisir l\'imprimante ou « Enregistrer en PDF ».</li>' +
      '<li>Une fois l\'impression ouverte, le PDF est <b>déposé tout seul</b> dans <code>Affaires/&lt;code&gt;/Interventions/Rapports/</code> (bandeau vert « ✓ PDF déposé »). La fiche d\'un même n° réimprimée remplace la précédente, même un autre jour. Hors ligne, le document est gardé sur l\'appareil et déposé au retour du réseau (bandeau rouge jusque-là) ; un refus du serveur s\'affiche avec ' + b('Réessayer') + '. Si le navigateur refuse l\'impression, rien n\'est déposé.</li>' +
      '<li>' + b('📤') + ' (en tête) : dépose sans fenêtre le <b>rapport complet</b> de la liste filtrée (toutes les fiches affichées, photos et retours d\'expérience compris) dans le même dossier. ' + b('☰') + ' › ' + b('🖼 Rapport complet (photos)') + ' le télécharge en fichier HTML autoportant, qui s\'ouvre partout et s\'imprime en PDF (Ctrl + P). Les filtres actifs sont dits en tête du rapport.</li></ul>' +
      '<div class="encadre-aide"><b>En cours de reprise</b> « Faire en intervention » depuis le Suivi arrive avec la tranche suivante ; le temps passé, les exports texte et la sauvegarde ensuite : leurs boutons sont déjà en place, grisés (« Arrive avec la tranche T7 »).</div>' },
    { id: 'photos', titre: 'Photos', html:
      '<ul><li>Sur une carte du Suivi : <b>photo</b> (caméra), <b>galerie</b> (plusieurs à la fois) ; sur ordinateur, collez une capture (Ctrl + V) ou glissez une image dans « Modifier ».</li>' +
      '<li>La photo est d\'abord gardée sur l\'appareil, puis envoyée dans le Drive de l\'affaire (<code>Affaires/&lt;code&gt;/Suivi chantier/Photos/</code>). Hors ligne, elle part au retour du réseau.</li>' +
      '<li>Toucher une vignette l\'agrandit ; la <b>légende</b> sous la photo est reprise dans les comptes rendus.</li>' +
      '<li>Une photo pas encore envoyée n\'est jamais effacée sans votre accord : refusée, elle reste dans la fenêtre Synchronisation (Réessayer, ou Abandonner après confirmation).</li></ul>' },
    { id: 'affaires', modules: ['affaires'], titre: 'Affaires', html:
      '<p>La liste des affaires <b>en cours</b>, par code croissant : code, nom, client, site, projets et retards (« ⏰ N en retard » ou « rien en retard »), puis « N affaires en cours · M archivées ▸ ». En tête : ' + b('＋ Nouveau chantier') + ' (affaire et projet en un formulaire), ' + b('🔄 Relire') + ' et ' + b('＋ Nouvelle affaire') + ' (code normalisé ; une affaire qui existe déjà est rendue telle quelle).</p><ul>' +
      '<li>La fiche d\'une affaire : ' + b('✎ Corriger') + ' le nom, le client et le site (le code ne se corrige jamais), ses projets (' + b('＋ Projet') + ', ' + b('🗑 Archiver le projet') + ') et son journal par jour (' + b('Imprimer (A4)') + ').</li>' +
      '<li>' + b('🗄 Archiver…') + ' (propriétaire) : d\'abord un rapport (projets encore en cours, actions ouvertes), puis la confirmation ; ' + b('📤 Désarchiver…') + ' depuis la liste des archivées. Les projets liés ne sont pas archivés d\'office.</li>' +
      '<li>Le Suivi chantier, le Cockpit et les comptes rendus se rangent dans le dossier Drive de l\'affaire.</li></ul>' },
  ];

  function vue(zone, params, ctx) {
    var demande = String(params[0] || '');
    var chap = CHAPITRES.filter(function (c) { return c.id === demande || (c.modules || []).indexOf(demande) >= 0; })[0];
    ctx.fil([['Aide']].concat(chap ? [[chap.titre]] : []));
    zone.innerHTML = ui.entete({ surtitre: 'Documentation', titre: 'Aide', sousTitre: 'Le chapitre de l\'onglet que vous regardiez est ouvert ; cherchez un mot pour filtrer.' }) +
      '<div class="barre-outils">' + ui.recherche('recherche-aide', 'Chercher : conflit, CR, hors ligne…') + '</div>' +
      '<div class="aide-page"><nav class="aide-sommaire groupe" aria-label="Sommaire"><header><h3>Sommaire</h3></header><ul>' +
      CHAPITRES.map(function (c) { return '<li><a href="#aide/' + esc(c.id) + '"' + (chap === c ? ' aria-current="true"' : '') + '>' + esc(c.titre) + '</a></li>'; }).join('') +
      '</ul></nav><div class="aide-texte">' + CHAPITRES.map(function (c) {
        return '<section class="groupe aide-chapitre' + (chap === c ? ' cible' : '') + '" id="aide-' + esc(c.id) + '"><header><h3>' + esc(c.titre) + '</h3></header><div class="corps">' + c.html + '</div></section>';
      }).join('') + '<p class="vide-aide attenue" hidden></p></div></div>';
    var champ = zone.querySelector('#recherche-aide'), vide = zone.querySelector('.vide-aide');
    champ.addEventListener('input', function () {
      var q = champ.value.trim().toLowerCase(), n = 0;
      zone.querySelectorAll('.aide-chapitre').forEach(function (s) { var ok = !q || s.textContent.toLowerCase().indexOf(q) >= 0; s.hidden = !ok; if (ok) n++; });
      vide.hidden = n > 0; vide.textContent = 'Aucun passage ne contient « ' + champ.value.trim() + ' ».';
    });
    if (chap) setTimeout(function () { var s = zone.querySelector('#aide-' + chap.id); if (s && s.isConnected) s.scrollIntoView({ block: 'start' }); }, 0);
  }

  AP2.domaine({ id: 'aide', vues: { aide: vue } });
})();
