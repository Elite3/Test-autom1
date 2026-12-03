'use strict';
/* =====================================================================
   Aide contextuelle (boutons « ? ») et visite guidée.
   Textes en langage simple : ce que l'on regarde, comment le lire, quoi faire.
   Balisage : <button class="aide" type="button" data-aide="cle">?</button>
   ===================================================================== */
const AIDE = {
    // ---------- Accès
    'liens-kcm': { titre: 'Interfaces web des KCM', texte: 'Chaque KCM-III a une page web sur le réseau de l\'usine (liste des fichiers dir.cgi, page About avec n° de série, version logicielle et options). Enregistrez son adresse une fois : le bouton de la barre du haut ouvre celle de la machine affichée, dans un nouvel onglet. Le lien ne fonctionne que depuis un poste branché sur le réseau des machines. L\'app elle-même ne peut pas lire ces pages : elle est servie en HTTPS par Google et le KCM en http local, ce que les navigateurs bloquent.' },
    'favori-kcm': { titre: 'Collecter les fichiers du KCM', texte: 'Un favori est un petit programme lancé sur la page affichée. « Collecter » ouvre la page des fichiers du KCM (List Directory) depuis l\'app ; le favori, cliqué dans cette page, lit les dossiers Log et Log/Trace/AAAAMMJJ (il ouvre lui-même les dossiers fermés), télécharge les fichiers que l\'app n\'a pas encore et ceux en cours d\'écriture (en gras dans la liste), et les envoie à l\'app qui les range dans Drive : un fichier identique est ignoré, un fichier qui a grossi remplace l\'ancien. Les traces sont nommées Trace_AAAAMMJJTHHMMSS_LWF.txt, comme un téléchargement manuel. La configuration Modbus KGR_BuiltIn.txt est reprise à chaque collecte et remplacée dans Drive si elle a changé. Un fichier reçu pendant son écriture est repris à la collecte suivante, jusqu\'à ce qu\'il soit terminé. Compte lecteur ou mode local : les fichiers sont affichés mais pas enregistrés, le favori télécharge aussi un ZIP. Page du KCM ouverte à la main : un seul ZIP à importer. Le favori contient une clé propre à cette app : recréez-le après une mise à jour. Il ne modifie rien sur le KCM et n\'envoie rien ailleurs qu\'à l\'app. S\'il ne trouve aucun fichier, il télécharge kcm-diagnostic.txt (adresses et code de la page) pour adapter le favori.' },
    'rapport': { titre: 'Rapport d\'audit', texte: 'Un rapport par machine, ou un par machine analysée du parc. Le rapport interactif (HTML) se télécharge et s\'ouvre dans n\'importe quel navigateur, même sans connexion : menu des sections, fiche de vie de l\'équipement et visite guidée qui explique chaque partie. Google Doc : un seul document par machine (Synthese_<machine>) dans le dossier « Synthèse machines » à la racine du parc ; chaque nouveau rapport s\'ajoute à la suite, avec une copie texte Synthese_<machine>.md et un LISEZ-MOI_IA.md : le dossier peut être confié tel quel à une IA pour analyse. Avec un compte Éditeur, les rapports HTML, PDF et Google Sheet sont rangés dans le dossier Drive de la machine, sous-dossier Rapports, avec un fichier de suivi Suivi_<machine> qui garde une ligne par rapport (date, auteur, état, score, constats, lien) : la vie de la machine d\'un audit à l\'autre. Les rapports sont aussi journalisés dans l\'onglet Audits de la Google Sheet de synthèse. En mode local, le PDF passe par la fenêtre d\'impression du navigateur (« Enregistrer au format PDF »). Les indicateurs sont ceux de la dernière analyse : lancez « Analyser le parc » avant si des fichiers ont été ajoutés. Synthèse du parc (premier choix de la liste, ou bouton « Synthèse du parc ») : tout le parc dans un document HTML + PDF, rangé dans « Synthèse machines » : priorités, métrologie, plan d\'intervention global, constats par occurrence, indicateurs par machine, dérives, perturbations, réglages différents du parc.' },
    'comparer': { titre: 'Comparer deux K-Tron', texte: 'Choisissez deux machines : leurs indicateurs de la dernière analyse (dosage, bruit, dérive, remplissages, alarmes, réglages du History) sont affichés côte à côte avec l\'écart. Un écart au-delà du seuil indiqué est marqué en ambre ; « Écarts seulement » masque le reste. En dessous, la configuration Modbus (fichier KGR_BuiltIn du KCM) est comparée : liaison série, adresse IP, masque, passerelle, n° de nœud, registres ajoutés, retirés ou modifiés. Le KGR_BuiltIn est récupéré à chaque collecte depuis le KCM et remplacé dans Drive (dossier Config) s\'il a changé. Le synoptique signale une même adresse IP sur deux machines et une table de registres différente de celle de la majorité du parc.' },
    'partage': { titre: 'Plusieurs utilisateurs', texte: 'L\'app s\'exécute avec le compte Google de chaque personne : chacun ne voit que ce que Drive lui autorise. Le dossier racine du parc décide des droits. Éditeur : déposer des fichiers, enregistrer des CatchTests et les synthèses. Lecteur : consulter le parc et analyser des fichiers sur son appareil, sans rien enregistrer. La Google Sheet de synthèse, rangée dans ce dossier, suit le même partage. Les administrateurs choisissent le dossier racine et gèrent la liste des administrateurs.' },
    // ---------- Parc
    'parc': { titre: 'Synoptique du parc', texte: 'Une tuile par doseur, regroupées par zone (zone 1 : E01 à E16, zone 2 : E21 à E32). La pastille donne l\'état de la machine : Conforme, À surveiller, Critique, ou À analyser si ses fichiers n\'ont pas encore été lus. Cliquer sur une tuile ouvre son diagnostic ; une tuile en pointillés n\'a encore aucun fichier.' },
    'analyser': { titre: 'Analyser le parc', texte: '« Analyser le parc » lit seulement les machines dont les fichiers ont changé depuis la dernière fois : c\'est rapide. « Tout recalculer » relit tous les fichiers de toutes les machines : à utiliser après une mise à jour de l\'app ou en cas de doute.' },
    'priorites': { titre: 'Priorités métrologie', texte: 'Le classement indique par quelles machines commencer les contrôles de balance. Plus le score est élevé, plus il y a de constats sérieux (frottement, dérive, surcharges, alarmes de balance). Survoler le score montre son détail.' },
    'comparatif': { titre: 'Comparatif des machines', texte: 'Les mesures clés de chaque machine côte à côte, toutes traces confondues. Une colonne vide (-) veut dire que l\'information n\'est pas disponible : pas de trace, pas de History ou pas encore de vidange ni de CatchTest.' },
    // ---------- Diagnostic
    'mesures': { titre: 'Mesures clés', texte: 'Six chiffres résument la trace affichée. Sous chaque chiffre, une pastille dit s\'il est conforme et à quoi il se compare. Le détail de chacun est dans son propre « ? ».' },
    'kpi-grav': { titre: 'Taux gravimétrique', texte: 'Part du temps de marche pendant laquelle le doseur régule au poids (mode gravimétrique). Le reste du temps il dose « à l\'aveugle » (volumétrique), par exemple pendant les recharges. Au-dessus de 94 % c\'est bien ; sous 80 % la précision du dosage en souffre.' },
    'kpi-bilan': { titre: 'Bilan masse / peson', texte: 'Compare ce que le KCM dit avoir dosé avec ce que la balance a réellement perdu, sur les périodes de dosage stables. Un écart de plus de 1,8 % signale une incohérence. Attention : si la balance elle-même est fausse, ce bilan reste bon ; seul un CatchTest le vérifie.' },
    'kpi-r2': { titre: 'Linéarité R²', texte: 'Pendant un dosage stable, le poids doit descendre régulièrement, en ligne droite. R² vaut 1 quand c\'est parfaitement régulier. Sous 0,990, le poids descend par à-coups : signe typique d\'un frottement ou d\'un point dur sur la balance.' },
    'kpi-vis': { titre: 'Vitesse de la vis', texte: 'Vitesse moyenne demandée au moteur de la vis, en % de sa vitesse maximale. L\'idéal est entre 20 et 80 %. Toujours très bas (sous 15 %) : la vis est trop grosse pour le débit demandé. Toujours très haut : elle est trop petite et n\'a plus de réserve.' },
    'kpi-arrets': { titre: 'Arrêts', texte: 'Nombre de fois où le doseur s\'est arrêté (signal DENA retiré). Les micro-arrêts durent moins de 5 minutes, souvent à cause de la ligne en aval. Une « chute FF » signifie que le doseur a perdu une partie de son réglage appris en redémarrant.' },
    'kpi-pert': { titre: 'Pics de perturbation et recharges', texte: 'Un pic de perturbation au-delà de 200 % est un choc fort sur la balance, souvent au moment de la recharge de la trémie. À la longue, ces chocs fatiguent le capteur. Le second chiffre est le nombre de recharges.' },
    'constats': { titre: 'Constats', texte: 'Ce que l\'app a repéré, du plus grave au moins grave, avec l\'action conseillée. Le code à gauche indique d\'où vient le constat : D1 à D5 pour la santé de la balance, P1 à P4 pour le fonctionnement du doseur, H pour une alarme du History, C1 pour ce qui a été écarté hors production. « Voir sur la courbe » montre le moment concerné.' },
    'apercu': { titre: 'Vue d\'ensemble de la trace', texte: 'Toute la trace en une courbe : consigne (pointillés), débit mesuré et poids de la trémie. Les zones colorées marquent les arrêts et les passages en volumétrique ; un trait gris marque un trou dans l\'enregistrement ; les hachures marquent les périodes hors production (machine arrêtée loin de toute marche : préventif, manutention, essais de vis), non prises en compte dans l\'analyse. Cliquer place le curseur ; l\'onglet Oscilloscope permet de zoomer.' },
    'fichiers': { titre: 'Fichiers de la machine', texte: 'Trace : enregistrement seconde par seconde du doseur (débit, poids, vitesse de vis…). History : journal des événements (démarrages, arrêts, alarmes, tarages, calibrations). Le plus récent est en tête ; cliquer sur une trace l\'affiche, cliquer sur un History ouvre le journal.' },
    'ecarts-reglages': { titre: 'Réglages KCM différents du parc', texte: 'Les réglages LWF_Settings des machines sont comparés entre eux. Pour chaque paramètre, la valeur portée par plus de la moitié des machines est la valeur du parc ; une machine qui s\'en écarte est peut-être déréglée. Les paramètres propres à chaque doseur (tare, span, IFF…) n\'ont pas de valeur commune et ne sont pas jugés. Un écart n\'est pas forcément une erreur (doseur ou produit différent) : à vérifier.' },
    'seuils': { titre: 'Seuils du site', texte: 'Les seuils fixent quand un constat passe À surveiller ou Critique : bruit de pesée au repos (σ), dérive, R² de la courbe moteur, précision, gravimétrie, consigne moteur, fenêtre des alarmes récentes, temps de marche minimal pour juger une machine (en dessous : Non représentatif, score 0) et écart toléré à la médiane du parc. En ligne, ils sont communs à tous et modifiables par les administrateurs ; en local, ils restent sur l\'appareil. Un changement recalcule états et scores de toutes les machines.' },
    'ratio': { titre: 'Débit ligne déduit', texte: 'Déduit du débit du doseur (arôme) et du taux d\'aromatisation. Taux recette = arôme ÷ (produit + arôme) : pour 6 %, 6 kg d\'arôme dans 100 kg de produit fini, donc 6 kg pour 94 kg de produit nu. Taux absolu = arôme ÷ produit : 6 kg pour 100 kg de produit nu. Quand le KCM reçoit en consigne analogique le poids de produit passant, un taux recette t correspond à un rapport t ÷ (1 − t) : 6 % recette = 6,38 % du poids produit. Envoyer 6 % du poids produit ne donne que 5,66 % en recette. Débit produit = débit doseur × (1 − t) ÷ t en recette, débit doseur ÷ t en absolu ; débit total = produit + arôme.' },
    // ---------- Oscilloscope
    'oscillo': { titre: 'Oscilloscope', texte: 'Quatre courbes alignées sur le même temps, comme sur un oscilloscope. Cliquer ou glisser sur une courbe déplace le curseur : le pupitre à droite affiche alors toutes les valeurs à cet instant. Les boutons du haut zooment sur la 1re perturbation, le 1er arrêt ou le débit maximal ; les curseurs Début et Fin règlent la fenêtre.' },
    'pupitre': { titre: 'Pupitre au curseur', texte: 'Les valeurs exactes du doseur à l\'instant choisi sur les courbes, comme sur l\'écran du KCM : état (marche, mode, recharge, perturbation), consigne, débit, poids, vitesse de vis, réglage appris (FeedFactor) et code d\'état du variateur.' },
    // ---------- Remplissages (recommandations Coperion)
    'plan': { titre: 'Plan d\'intervention', texte: 'Les actions conseillées par les constats, sans doublon, de la plus urgente à la moins urgente. « En premier » vient d\'un constat critique. Les codes à droite renvoient aux constats concernés.' },
    'remplissages': { titre: 'Remplissages et régulation', texte: 'Pendant un remplissage, le doseur ne peut pas peser ce qu\'il sort : il dose « à l\'aveugle » (volumétrique). Coperion conseille des remplissages courts (6 à 10 s), pas plus de 15 par heure, lancés quand il reste environ 20 % de produit, et complets. Cette page mesure tout cela sur la trace affichée, ainsi que la précision de régulation et la marge du moteur.' },
    'rk-perh': { titre: 'Remplissages par heure', texte: 'Nombre de remplissages par heure de marche. Au-delà de 15, le doseur passe trop de temps sans pesée : trémie trop petite pour le débit, ou seuils de remplissage trop rapprochés.' },
    'rk-dur': { titre: 'Durée d\'un remplissage', texte: 'Durée médiane pendant laquelle le doseur est en remplissage. Viser 6 à 10 s ; au-delà de 20 s, vérifier la vanne ou l\'écluse de remplissage, le débit d\'alimentation et l\'écoulement du produit.' },
    'rk-depart': { titre: 'Niveau au départ', texte: 'Poids de la trémie quand le remplissage commence, en % du plein observé dans la trace (la capacité réelle de la trémie n\'est pas dans le fichier). Environ 20 % est conseillé. Un remplissage est dit incomplet s\'il s\'arrête sous 85 % du plein habituel.' },
    'rk-retour': { titre: 'Retour à la consigne', texte: 'Temps médian, après la fin du remplissage, pour que le débit revienne à moins de 5 % de la consigne. Un retour lent montre que le produit arrive tassé ou aéré différemment, ou que le délai après remplissage est trop court.' },
    'rk-prec': { titre: 'Précision 2σ', texte: 'Méthode Coperion : le débit moyen est comparé à la consigne sur des fenêtres de 30 s en pesée stable (hors remplissage, perturbation et blocage). 95 % des écarts sont dans ± cette valeur. Il faut au moins 30 fenêtres pour conclure. Les seuils sont indicatifs : la fiche du doseur fait foi.' },
    'rk-p95': { titre: 'Marge moteur (P95)', texte: 'Commande du moteur de la vis que le doseur ne dépasse pas 95 % du temps. Au-delà de 90 %, il n\'a plus de réserve pour rattraper une baisse de densité : vis trop petite ou produit qui s\'écoule mal.' },
    'rempl-courbe': { titre: 'Durée et niveau de départ', texte: 'Chaque point est un remplissage : sa durée (axe gauche, couleur selon l\'état) et le niveau de la trémie au départ (axe droit). Les pointillés marquent 20 s de durée et 15 % de niveau.' },
    'rempl-cycles': { titre: 'Cycles de remplissage', texte: 'Un remplissage par ligne, le plus récent en haut : durée, poids avant et après, temps de retour à la consigne, écart de débit et saut de commande juste après, et poids qui remonte dans les 30 s suivantes (produit qui continue d\'entrer : vanne qui fuit). « Voir » ouvre l\'oscilloscope à cet instant.' },
    'rempl-pert': { titre: 'Perturbations', texte: 'Grille de lecture Coperion. Au remplissage : l\'arrivée du produit secoue la balance, c\'est normal. Juste après : évent, vanne ou dépoussiérage. Isolées : choc ponctuel. Rythme régulier : machine voisine (vibreur, presse). Doseur à l\'arrêt : comptées à part, hors de la grille.' },
    'rempl-parc': { titre: 'Remplissages et régulation du parc', texte: 'Les mesures de remplissage, de précision et de marge moteur de chaque machine, toutes traces confondues. La colonne Feed factor donne son évolution sur plusieurs jours : en baisse alors que la commande monte, la vis s\'encrasse probablement.' },
    'croise': { titre: 'Perturbations croisées', texte: 'L\'app cherche si le remplissage d\'un doseur est suivi, dans la minute, de perturbations sur un autre, bien plus souvent que le hasard ne le voudrait. C\'est le signe d\'un lien physique : dépoussiérage ou mise à l\'air commun, structure qui vibre, azote.' },
    // ---------- Métrologie
    'detecteurs': { titre: 'Les 5 détecteurs de santé balance', texte: 'D1 frottement (le poids descend-il régulièrement ?), D2 bruit et dérive à l\'arrêt (le poids reste-t-il stable vis arrêtée ?), D3 justesse (le doseur pèse-t-il juste ?), D4 zéro et tare (la balance revient-elle à zéro ?), D5 surcharges (subit-elle des chocs ?). Chaque ligne donne la mesure, le seuil et l\'état. La ligne C1 dit ce qui a été analysé et ce qui a été écarté : seules comptent les marches de production (vis en marche au moins 15 s, ou cycles courts répétés) et les 10 min avant et après chacune ; le reste (machine à l\'arrêt, préventif, chocs et manutention autour du doseur, essais de vis isolés) est mis de côté automatiquement. Exception : les arrêts calmes (balance stable) restent mesurés pour le bruit à l\'arrêt (D2). Les alarmes 53 et 54 du History apparues et retombées pendant un arrêt certain (entre un arrêt et le démarrage suivant) sont écartées aussi.' },
    'segments': { titre: 'Segments de dosage stable', texte: 'Périodes d\'au moins 45 s où le doseur dose au poids sans recharge ni perturbation. Sur chacune, l\'app compare le poids perdu à la masse annoncée par le KCM et vérifie que le poids descend régulièrement (R²).' },
    'arrets': { titre: 'Fenêtres d\'arrêt', texte: 'Moments où la vis est arrêtée sans recharge : le poids devrait rester fixe. σ mesure le tremblement (au-delà de 5 g : vibrations). La dérive mesure si le poids monte ou descend tout seul (au-delà de 20 g/min : fuite de produit ou capteur qui dérive).' },
    'redemarrages': { titre: 'Redémarrages', texte: 'À chaque reprise après un arrêt, l\'app regarde si le doseur a perdu une partie de son réglage appris (FeedFactor) pendant la première minute. Une chute de plus de 3 % se répète souvent sur les lignes avec beaucoup de micro-arrêts.' },
    'calibrations': { titre: 'Calibrations FF', texte: 'Chaque calibration du facteur d\'alimentation trouvée dans le History. Elle est réussie si la corrélation (CalibCorr) atteint 85 % et si le facteur trouvé n\'est pas nul. Une calibration ratée ou forcée à la main est à refaire après contrôle mécanique.' },
    'tare': { titre: 'Évolution de la tare', texte: 'Chaque tarage (poids de la trémie vide mis à zéro) relevé dans le History. Une tare qui grimpe petit à petit indique un encrassement de la trémie ; un saut brutal, un tarage fait trémie pas vide ou une intervention mécanique.' },
    'zero': { titre: 'Zéro après vidange', texte: 'Après chaque vidange (EMPTY FEEDER dans le History), la trémie est vide : la balance devrait lire presque 0. L\'app relève ce poids dans la trace. S\'il est négatif, le zéro est décalé ; s\'il change d\'une vidange à l\'autre, le zéro dérive ou la vidange est incomplète. Il faut que la trace couvre le moment de la vidange.' },
    'evolution': { titre: 'Évolution à l\'arrêt', texte: 'Le tremblement (σ) et la dérive de chaque arrêt, sur toutes les traces de la machine, dans le temps. Si la fin de période est deux fois pire que le début, l\'app le signale : quelque chose a changé (vibration voisine, fixation, capteur). Il faut au moins 7 jours de traces.' },
    'catchtest': { titre: 'CatchTest', texte: 'Le seul contrôle de la justesse : récupérer ce que le doseur sort pendant quelques minutes, le peser sur une balance de référence, et comparer au totalisateur du KCM sur la même durée. Jusqu\'à 0,5 % d\'écart : conforme ; de 0,5 à 1 % : à refaire ; au-delà : contrôle et recalibration. Chaque CatchTest enregistré est gardé pour suivre la justesse dans le temps.' },
    // ---------- Journal et captures
    'journal': { titre: 'Journal', texte: '« History KCM » : les événements enregistrés par le contrôleur (alarmes, commandes, arrêts, tarages), tous fichiers fusionnés sans doublon, le plus récent en haut. « Transitions de la trace » : les changements d\'état repérés dans la trace (arrêts, recharges, perturbations, trous d\'enregistrement). Les filtres et la recherche réduisent la liste.' },
    'captures': { titre: 'Captures', texte: 'Photos ou captures de l\'écran du KCM rattachées à la machine, par exemple un réglage ou une alarme. Elles sont rangées dans le dossier Drive de la machine.' },
    // ---------- Import
    'import': { titre: 'Affectation des fichiers', texte: 'L\'app propose une machine pour chaque fichier : d\'après le nom du dossier (E07, Tube 07…), sinon d\'après le n° de série du KCM déjà rencontré. Une machine encadrée en ambre n\'a pas pu être devinée : la vérifier. La case « Drive » décide si le fichier est enregistré dans Google Drive.' }
};

// ---------------------------------------------------------------------
// Bulle d'aide
// ---------------------------------------------------------------------
const Aide = (function () {
    let bulle = null, source = null;
    function fermer(rendreFocus) {
        if (!bulle) return;
        bulle.remove(); bulle = null;
        if (source) { source.setAttribute('aria-expanded', 'false'); if (rendreFocus) source.focus(); }
        source = null;
    }
    function placer() {
        if (!bulle || !source) return;
        const r = source.getBoundingClientRect(), b = bulle.getBoundingClientRect();
        const marge = 8, W = document.documentElement.clientWidth, H = window.innerHeight;
        let left = Math.min(Math.max(marge, r.left + r.width / 2 - b.width / 2), W - b.width - marge);
        let top = r.bottom + 6;
        if (top + b.height > H - marge && r.top - b.height - 6 > marge) top = r.top - b.height - 6;
        bulle.style.left = Math.round(left) + 'px';
        bulle.style.top = Math.round(Math.max(marge, top)) + 'px';
    }
    function ouvrir(btn) {
        const cle = btn.getAttribute('data-aide'), a = AIDE[cle];
        if (!a) return;
        if (source === btn) { fermer(true); return; }
        fermer(false);
        source = btn;
        bulle = document.createElement('div');
        bulle.className = 'bulle-aide';
        bulle.id = 'bulle-aide';
        bulle.setAttribute('role', 'dialog');
        bulle.setAttribute('aria-labelledby', 'bulle-aide-titre');
        bulle.tabIndex = -1;
        bulle.innerHTML = `<div class="tete"><h3 id="bulle-aide-titre"></h3><button class="btn petit discret" type="button" aria-label="Fermer l'aide">✕</button></div><p></p>`;
        bulle.querySelector('h3').textContent = a.titre;
        bulle.querySelector('p').textContent = a.texte;
        bulle.querySelector('button').addEventListener('click', () => fermer(true));
        document.body.appendChild(bulle);
        btn.setAttribute('aria-expanded', 'true');
        btn.setAttribute('aria-controls', 'bulle-aide');
        placer();
        bulle.focus({ preventScroll: true });
    }
    function demarrer() {
        document.querySelectorAll('.aide[data-aide]').forEach(b => {
            const a = AIDE[b.getAttribute('data-aide')];
            if (!a) return;
            b.setAttribute('aria-label', 'Aide : ' + a.titre);
            b.setAttribute('aria-expanded', 'false');
            b.title = 'Aide : ' + a.titre;
        });
        document.addEventListener('click', (e) => {
            const b = e.target.closest && e.target.closest('.aide[data-aide]');
            if (b) { e.preventDefault(); e.stopPropagation(); ouvrir(b); return; }
            if (bulle && !bulle.contains(e.target)) fermer(false);
        }, true);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bulle) { e.stopPropagation(); fermer(true); } }, true);
        window.addEventListener('resize', () => fermer(false));
        window.addEventListener('scroll', placer, { passive: true, capture: true });
    }
    return { demarrer, ouvrir, fermer, ouverte: () => !!bulle };
})();

// ---------------------------------------------------------------------
// Visite guidée
// ---------------------------------------------------------------------
/** Étapes : cible (sélecteurs, le premier visible gagne), écran à afficher, texte. Sans cible : bulle centrée. */
const ETAPES_VISITE = [
    { titre: 'Bienvenue', texte: 'Cette app aide à surveiller les 28 doseurs K-Tron : elle lit les fichiers exportés des KCM (Trace et History), repère les problèmes de balance et de dosage, et indique par quelles machines commencer. La visite dure deux minutes ; on peut la quitter à tout moment avec Échap.' },
    { cible: ['.lateral .nav', '.menu-mobile'], vue: 'diag', titre: 'Le menu', texte: 'En haut, le Synoptique montre tout le parc. En dessous, les écrans de la machine choisie : Diagnostic, Oscilloscope, Métrologie balance, Journal et Captures.' },
    { cible: ['.choix-machine'], titre: 'Choisir la machine', texte: 'Ce menu change de machine. Chaque machine affiche son état (Conforme, À surveiller, Critique) pour repérer d\'un coup d\'œil celles qui posent problème.' },
    { cible: ['#btn-importer'], titre: 'Importer des fichiers', texte: 'Pour ajouter les exports Trace_….txt et History_….txt récupérés sur un KCM. On peut aussi les glisser-déposer n\'importe où dans la page. Avec Google Drive, ils sont rangés automatiquement dans le dossier de la machine.' },
    { cible: ['#fleet-24-grid'], vue: 'fleet', titre: 'Le synoptique', texte: 'Une tuile par doseur, par zone. La pastille donne l\'état ; une tuile en pointillés n\'a encore aucun fichier. Cliquer sur une tuile ouvre le diagnostic de la machine.' },
    { cible: ['#btn-analyze-fleet'], vue: 'fleet', titre: 'Analyser le parc', texte: 'Après un import, ce bouton met à jour les machines dont les fichiers ont changé. Les résultats sont gardés : la prochaine ouverture est immédiate.' },
    { cible: ['#t-prio'], vue: 'fleet', titre: 'Par où commencer', texte: 'Le classement des priorités métrologie liste les machines à contrôler en premier, avec leurs principaux constats.' },
    { cible: ['#kpis'], vue: 'diag', titre: 'Le diagnostic d\'une machine', texte: 'Six mesures résument la trace : chacune est comparée à son seuil et porte une pastille d\'état.' },
    { cible: ['#t-constats'], vue: 'diag', titre: 'Les constats', texte: 'Ce que l\'app a repéré, du plus grave au moins grave, avec l\'action conseillée. « Voir sur la courbe » montre le moment concerné.' },
    { cible: ['#osc-1'], vue: 'oscillo', titre: 'L\'oscilloscope', texte: 'Les courbes détaillées, alignées sur le même temps. Cliquer sur une courbe place le curseur ; le pupitre affiche alors les valeurs exactes à cet instant.' },
    { cible: ['#t-detect'], vue: 'depesage', titre: 'La santé de la balance', texte: 'Les 5 détecteurs de la balance (frottement, stabilité, justesse, zéro, surcharges), puis le suivi dans le temps : zéro après vidange, évolution à l\'arrêt et CatchTests.' },
    { cible: ['.entete-page .aide', '.aide'], vue: 'diag', titre: 'Besoin d\'explications ?', texte: 'Partout, le petit bouton « ? » explique en quelques lignes ce que l\'on regarde et comment le lire.' },
    { cible: ['#btn-visite'], titre: 'Revoir la visite', texte: 'Ce bouton relance la visite. Le bouton Apparence, juste à côté, règle les couleurs, la taille du texte et la disposition ; ☀ passe en contraste maximal pour un écran en plein soleil.' }
];

const Visite = (function () {
    let i = 0, actif = false, bulle = null, cadre = null, ouvreur = null;
    const CLE = 'ktron:visite-vue';
    function visible(el) {
        if (!el) return false;
        const r = el.getBoundingClientRect(), st = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
    }
    function cible(etape) {
        for (const sel of etape.cible || []) {
            const el = Array.from(document.querySelectorAll(sel)).find(visible);
            if (el) return el.closest('section, .carte, .groupe, dl, button, label, .nav, canvas, .synoptique, #fleet-24-grid') || el;
        }
        return null;
    }
    function terminer() {
        actif = false;
        if (bulle) bulle.remove(); if (cadre) cadre.remove();
        bulle = cadre = null;
        stock.ecrire(CLE, '1');
        const b = $('bandeau-visite'); if (b) b.hidden = true;
        if (ouvreur && ouvreur.focus) ouvreur.focus();
    }
    function placer(el) {
        const marge = 10, W = document.documentElement.clientWidth, H = window.innerHeight;
        const b = bulle.getBoundingClientRect();
        if (!el) {
            cadre.hidden = true;
            bulle.style.left = Math.round((W - b.width) / 2) + 'px';
            bulle.style.top = Math.round(Math.max(marge, (H - b.height) / 3)) + 'px';
            return;
        }
        const r0 = el.getBoundingClientRect();
        // Grande zone : on n'encadre que sa partie haute visible (sous la barre), la bulle se place dessous
        const barre = document.querySelector('.haut');
        const haut = barre && !barre.contains(el) && !el.closest('.lateral') ? Math.max(0, barre.getBoundingClientRect().bottom) : 0;
        const r = { left: r0.left, right: r0.right, width: r0.width, top: Math.max(r0.top, haut + 6), bottom: r0.bottom };
        if (r0.height > H * 0.45) r.bottom = Math.min(r0.bottom, r.top + H * 0.38);
        r.height = r.bottom - r.top;
        cadre.hidden = false;
        cadre.style.left = Math.round(r.left - 4) + 'px'; cadre.style.top = Math.round(r.top - 4) + 'px';
        cadre.style.width = Math.round(r.width + 8) + 'px'; cadre.style.height = Math.round(r.height + 8) + 'px';
        let top = r.bottom + 12;
        if (top + b.height > H - marge) top = r.top - b.height - 12;
        if (top < marge) top = Math.min(H - b.height - marge, Math.max(marge, r.top + 12));
        const left = Math.min(Math.max(marge, r.left), W - b.width - marge);
        bulle.style.left = Math.round(left) + 'px';
        bulle.style.top = Math.round(top) + 'px';
    }
    function afficher(n) {
        i = Math.max(0, Math.min(ETAPES_VISITE.length - 1, n));
        const e = ETAPES_VISITE[i];
        if (e.vue && app.activeTab !== e.vue) switchMainTab(e.vue);
        const el = cible(e);
        if (el) {
            const grand = el.getBoundingClientRect().height > window.innerHeight * 0.45;
            el.scrollIntoView({ block: grand ? 'start' : 'center', behavior: 'auto' });
            const barre = document.querySelector('.haut');
            if (grand && barre) window.scrollBy(0, -(barre.getBoundingClientRect().height + 16));
        }
        bulle.querySelector('h2').textContent = e.titre;
        bulle.querySelector('p').textContent = e.texte;
        bulle.querySelector('.compteur').textContent = `Étape ${i + 1} sur ${ETAPES_VISITE.length}`;
        bulle.querySelector('[data-v=prec]').disabled = i === 0;
        const suiv = bulle.querySelector('[data-v=suiv]');
        suiv.textContent = i === ETAPES_VISITE.length - 1 ? 'Terminer' : 'Suivant';
        requestAnimationFrame(() => { placer(el); suiv.focus({ preventScroll: true }); });
    }
    function lancer() {
        if (actif) return;
        Aide.fermer(false);
        ouvreur = document.activeElement;
        actif = true;
        cadre = document.createElement('div');
        cadre.className = 'visite-cadre';
        cadre.setAttribute('aria-hidden', 'true');
        bulle = document.createElement('div');
        bulle.className = 'visite-bulle';
        bulle.setAttribute('role', 'dialog');
        bulle.setAttribute('aria-labelledby', 'visite-titre');
        bulle.setAttribute('aria-describedby', 'visite-texte');
        bulle.innerHTML = `<div class="tete"><span class="compteur" aria-live="polite"></span><button class="btn petit discret" type="button" data-v="fin">Quitter la visite</button></div>
            <h2 id="visite-titre"></h2><p id="visite-texte"></p>
            <div class="rang"><button class="btn petit" type="button" data-v="prec">Précédent</button><button class="btn petit prim" type="button" data-v="suiv">Suivant</button></div>`;
        bulle.addEventListener('click', (ev) => {
            const v = ev.target.closest('[data-v]'); if (!v) return;
            const a = v.getAttribute('data-v');
            if (a === 'fin') terminer();
            else if (a === 'prec') afficher(i - 1);
            else if (i >= ETAPES_VISITE.length - 1) terminer(); else afficher(i + 1);
        });
        document.body.appendChild(cadre);
        document.body.appendChild(bulle);
        afficher(0);
    }
    function demarrer() {
        document.addEventListener('keydown', (e) => {
            if (!actif) return;
            if (e.key === 'Escape') { e.stopPropagation(); terminer(); }
            else if (e.key === 'ArrowRight' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) afficher(i + 1);
            else if (e.key === 'ArrowLeft' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) afficher(i - 1);
        }, true);
        const replacer = () => { if (actif) placer(cible(ETAPES_VISITE[i])); };
        window.addEventListener('resize', replacer);
        window.addEventListener('scroll', replacer, { passive: true, capture: true });
        // Première utilisation : proposer la visite (sans l'imposer)
        const b = $('bandeau-visite');
        if (b && stock.lire(CLE) !== '1') b.hidden = false;
    }
    function plusTard() { stock.ecrire(CLE, '1'); const b = $('bandeau-visite'); if (b) b.hidden = true; }
    return { demarrer, lancer, terminer, plusTard, active: () => actif, etape: () => i };
})();

window.addEventListener('load', () => { Aide.demarrer(); Visite.demarrer(); });
