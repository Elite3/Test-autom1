/* Démonstration : installe le vrai serveur sur le faux Drive, lui fait servir les fichiers embarqués,
   et crée quelques affaires d'exemple. Le navigateur parle ensuite au serveur par AP2_FAUX_SERVEUR. */
(function () {
  // En démo, les fichiers d'interface sont embarqués dans la page (pas de Drive réel) : même contenu, pas d'empreinte à vérifier.
  Pages_.fichier = function (nom) {
    if (!Object.prototype.hasOwnProperty.call(window.AP2_FICHIERS_DEV, nom)) throw erreur_('ABSENT', 'Fichier inconnu : ' + nom);
    return window.AP2_FICHIERS_DEV[nom];
  };
  INSTALLER();
  var u = { email: FAUX_GAS.email };
  [['24-117', 'Station d\'épuration Lyon-Sud', 'Métropole de Lyon', 'Saint-Fons', ['Prétraitement', 'Traitement eaux', 'Boues']],
   ['25-031', 'Usine d\'eau potable', 'Syndicat des eaux', 'Givors', ['Filtration']],
   ['25-044', 'Poste de relevage Les Saules', 'Commune de Vénissieux', 'Vénissieux', []]].forEach(function (a) {
    var doc = Affaires_.creer({ code: a[0], nom: a[1], client: a[2], site: a[3] }, u);
    a[4].forEach(function (p, i) { doc = Affaires_.ajouterProjet({ code: a[0], rev: doc.rev, nom: p }, u); });
  });
  // Suivi chantier d'exemple sur 24-117 (dates relatives à aujourd'hui).
  var jour = function (n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var aff = Affaires_.lire({ code: '24-117' }), n = 0;
  var chantier = function (prj, operations) {
    var rev = 0;
    operations.forEach(function (x) { x.code = '24-117'; x.projet = prj; x.rev = rev; x.op = 'op-demo-' + (++n) + '-' + prj.slice(-6); rev = Chantier_.appliquer(x, u).rev; });
    return rev;
  };
  var p2 = aff.projets[1].id, p1 = aff.projets[0].id, p3 = aff.projets[2].id;
  chantier(p2, [
    { operation: 'ajouterAction', texte: 'Reprendre le câblage P-301.DF (inversé au bornier)', responsable: 'Thomas', echeance: jour(-3) },
    { operation: 'ajouterAction', texte: 'Essais boucle FT-201 à FT-208 avec le client', responsable: 'Damien', echeance: jour(0) },
    { operation: 'ajouterAction', texte: 'Régler la fin de course ouverte de V-410', responsable: 'Thomas', echeance: jour(1) },
    { operation: 'ajouterAction', texte: 'Valider l\'échelle LT-101 avec l\'exploitant', responsable: 'Damien', echeance: jour(-1) },
    { operation: 'ajouterAction', texte: 'Remise du dossier d\'essais rév. B', echeance: jour(4) },
    { operation: 'ajouterAction', type: 'info', texte: 'Carte AI de remplacement commandée (livraison annoncée jeudi)' },
    { operation: 'poserForcage', adresse: '%I0.4', automate: 'API-02', zone: 'Pompe relevage P-301', type: 'shunt', valeur: '1', motif: 'Défaut pompe inversé au bornier : défaut shunté en attendant le recâblage. Pompe surveillée localement.', posePar: 'Thomas' },
    { operation: 'noter', texte: 'Le client souhaite décaler la réunion de chantier', details: 'Appel de M. Martin' }
  ]);
  // Interventions d'exemple sur 24-117 · Traitement eaux (5 fiches) : deux portent le même n° (doublon annoncé), une
  // « À suivre » avec point d'attention et REX, une liée à l'action « Valider l'échelle LT-101 », une sans site ni date de suite.
  var irev = 0, ni = 0;
  var fiche = function (date, numero, champs, lien) {
    var base = 'op-demo-int-' + (++ni);
    var d = Interventions_.appliquer({ code: '24-117', projet: p2, rev: irev, op: base, operation: 'creerFiche', date: date, numero: 'INT-' + date.slice(0, 4) + '-' + numero, creeLe: date + 'T0' + ni + ':00:00.000Z', titre: champs.titre, actionSuivi: lien || null }, u);
    var id = d.fiches[0].id;
    delete champs.titre;
    irev = Interventions_.appliquer({ code: '24-117', projet: p2, rev: d.rev, op: base + '-m', operation: 'modifierFiche', id: id, champs: champs }, u).rev;
    return id;
  };
  fiche(jour(-12), '001', { titre: 'Mise en service pompes de relevage P-301 / P-302', site: 'Poste de relevage', intervenant: 'Damien', heureArrivee: '08:30', heureFin: '12:00', duree: 210, statut: 'terminee',
    equipement: 'Pompes P-301, P-302 — armoire AR-03', objectif: 'Mettre en service les deux pompes de relevage.', technique: 'Contrôle du sens de rotation, réglage des relais thermiques, essais en manuel puis en automatique.', etatFinal: 'service' });
  fiche(jour(-8), '002', { titre: 'Défaut capteur de niveau LT-101', site: 'Bassin d\'aération', intervenant: 'Thomas', heureAppel: '07:45', heureArrivee: '09:10', heureFin: '11:40', duree: 150, statut: 'a-suivre',
    equipement: 'Sonde radar LT-101', etat: 'Mesure figée à 2,35 m, alarme niveau haut intempestive.', objectif: 'Rétablir une mesure fiable.', technique: 'Nettoyage de la sonde, recalage de l\'échelle 0–4 m.',
    alerte: 'Échelle à faire valider par l\'exploitant avant la remise en automatique.', etatFinal: 'provisoire', suiteQuoi: 'Valider l\'échelle avec l\'exploitant', suiteQui: 'Damien', suiteQuand: jour(2),
    rex: 'Prévoir un capot pare-soleil : le rayonnement direct perturbe la mesure en été.' });
  fiche(jour(-5), '002', { titre: 'Reprise programmation séquence dégrillage', site: 'Prétraitement', intervenant: 'Thomas', duree: 90, statut: 'terminee',
    programmation: 'Temporisation de relance du dégrilleur portée à 30 s ; bloc FB12 modifié, sauvegarde API-02 du jour.', etatFinal: 'service' });
  var c2b = Chantier_.lire({ code: '24-117', projet: p2 }), lt101 = c2b.actions[3];
  var f003 = fiche(jour(-2), '003', { titre: 'Contrôle échelle LT-101 avec l\'exploitant', site: 'Bassin d\'aération', intervenant: 'Damien', duree: 45, statut: 'terminee',
    objectif: 'Valider l\'échelle 0–4 m relevée sur site.', etatFinal: 'service' }, { id: lt101.id, description: lt101.texte });
  // l'action « Valider l'échelle LT-101 » passée « À valider » par sa fiche terminée (règle du Suivi, v19 intAppliquer_)
  Chantier_.appliquer({ code: '24-117', projet: p2, rev: Chantier_.lire({ code: '24-117', projet: p2 }).rev, op: 'op-demo-valider', operation: 'validerParInterventions', id: lt101.id, fiches: [f003] }, u);
  fiche(jour(-1), '004', { titre: 'Visite de contrôle armoire AR-01', intervenant: 'Thomas', statut: 'en-cours', objectif: 'Relever les repères et vérifier les serrages.', suiteQuoi: 'Compléter le relevé des repères' });
  // Essais d'exemple sur 24-117 · Traitement eaux : campagne « FAT armoire TE-01 » (méta, références, conclusion en fin,
  // visas), 8 points couvrant tous les statuts (validé, sous réserve, rejeté, en cours avec un essai préparé, observation
  // forcée, à faire, brouillon forcé), critères des quatre formes (égal ± tolérance, min, max, plage), un attendu libre
  // « ≤ 2 s », une mesure non numérique, un plan d'actions de 3 actions ; une 2ᵉ campagne vide.
  var erev = 0, ne = 0;
  var ess = function (x) {
    x.code = '24-117'; x.projet = p2; x.rev = erev; x.op = 'op-demo-ess-' + (++ne);
    erev = Essais_.appliquer(x, u).rev;
    return x.op.replace(/^op-/, '');
  };
  var mod = function (id, champs) { ess({ operation: 'modifier', id: id, champs: champs }); };
  var cmp = 'cmp-' + ess({ operation: 'creerCampagne', nom: 'FAT armoire TE-01', creeLe: jour(-6) + 'T07:30:00.000Z' });
  mod(cmp, { client: 'Métropole de Lyon', machine: 'Armoire de commande TE-01 (traitement eaux)', site: 'Atelier intégrateur, Vénissieux', auteur: 'Damien',
    introduction: 'Essais de réception en usine de l\'armoire TE-01 avant livraison sur la STEP Lyon-Sud : sécurité des personnes, puissance, automatisme et remontées en supervision.',
    references: 'Schémas électriques TE-01 ind. C\nAnalyse fonctionnelle AF-24117 rév. 4\nCCTP lot 3 — automatisme',
    conclusion: 'Armoire acceptée sous réserve de la levée des points du plan d\'actions avant expédition.', positionConclusion: 'fin',
    visaObjet: 'Réception usine de l\'armoire TE-01', visaClient: 'Métropole de Lyon', visaIntegrateur: 'Damien' });
  var point = function (titre, categorie, champs) {
    var p = 'pt-' + ess({ operation: 'creerPoint', campagne: cmp, titre: titre });
    champs = champs || {}; champs.categorie = categorie; mod(p, champs);
    return p;
  };
  var essai = function (p, date, champs) { var v = 'ess-' + ess({ operation: 'creerEssai', point: p, date: date }); if (champs) mod(v, champs); return v; };
  var critere = function (v, champs) { var k = 'cri-' + ess({ operation: 'creerCritere', essai: v }); mod(k, champs); return k; };
  // P001 validé : coupure effective (binaire) et temps de coupure (max)
  var e1 = essai(point('Arrêt d\'urgence — coupure générale', 'Sécurité', { contexte: 'Coup de poing en façade et sur le pupitre.', 'etude.objectif': 'Vérifier que chaque arrêt d\'urgence coupe la puissance.' }),
    jour(-3), { objectif: 'Appui sur chaque coup de poing, armoire sous tension.', operateur: 'Thomas', observations: 'Coupure franche, réarmement obligatoire.' });
  critere(e1, { description: 'Coupure de la puissance', type: 'binaire', mesure: 'ok' });
  critere(e1, { description: 'Temps de coupure', forme: 'max', cible: '0,5', unite: 's', mesure: '0,3' });
  // P002 sous réserve
  essai(point('Sectionneur de porte', 'Sécurité'), jour(-3), { operateur: 'Thomas', avis: 'reserve', motif: 'Étiquette de repérage du sectionneur absente.' });
  // P003 rejeté : isolement (min)
  var e3 = essai(point('Isolement des départs moteurs', 'Puissance', { 'etude.materiel': 'Mégohmmètre 500 V' }), jour(-2), { operateur: 'Damien', observations: 'Départ M-12 faible.' });
  critere(e3, { description: 'Résistance d\'isolement M-12', forme: 'min', cible: '1', unite: 'MΩ', mesure: '0,6' });
  // P004 en cours : un essai fait (plage), un essai préparé (attendu libre « ≤ 2 s », pas encore mesuré)
  var p4 = point('Séquence de démarrage des pompes', 'Automatisme', { 'etude.protocole': '1. Passer en automatique.\n2. Simuler le niveau haut.\n3. Relever le courant et le temps de basculement.' });
  var e4 = essai(p4, jour(-1), { operateur: 'Damien' });
  critere(e4, { description: 'Courant de démarrage P-301', forme: 'plage', cible: '4,5', cible2: '5,5', unite: 'A', mesure: '4,9' });
  var e4b = essai(p4, jour(0), { objectif: 'Basculement sur la pompe de secours.' });
  critere(e4b, { description: 'Temps de basculement P-301 → P-302', forme: 'egal', cible: '≤ 2 s' });
  // P005 observation (statut forcé) malgré un essai validé
  var p5 = point('Remontée des alarmes en supervision', 'Supervision', { contexte: 'Liste des alarmes à compléter côté supervision.' });
  ess({ operation: 'creerEssai', point: p5, date: jour(-1), verdict: 'ok' });
  mod(p5, { statut: 'observation' });
  // P006 à faire : mesure non numérique (égal ± tolérance)
  var e6 = essai(point('Mesure de débit FT-201', 'Automatisme'), jour(0), { operateur: 'Thomas' });
  critere(e6, { description: 'Débit affiché', forme: 'egal', cible: '12', tolerance: '0,5', unite: 'm³/h', mesure: 'environ 12' });
  // P007 brouillon (statut forcé), P008 à faire sans essai
  mod(point('Documentation constructeur', 'Documentation'), { statut: 'draft' });
  point('Ventilation et filtres de l\'armoire', 'Puissance');
  // plan d'actions (3 actions, une faite)
  var act = function (description, champs) { var a = 'act-' + ess({ operation: 'creerAction', campagne: cmp, description: description }); if (champs) mod(a, champs); };
  act('Poser l\'étiquette de repérage du sectionneur de porte', { responsable: 'Thomas', echeance: jour(2) });
  act('Reprendre l\'isolement du départ M-12 et refaire la mesure', { responsable: 'Damien', echeance: jour(1) });
  act('Envoyer la liste des alarmes à l\'exploitant', { responsable: 'Damien', statut: 'fait' });
  ess({ operation: 'creerCampagne', nom: 'SAT poste de relevage', creeLe: jour(-1) + 'T08:00:00.000Z' });
  chantier(p1, [
    { operation: 'ajouterAction', texte: 'Relevé des repères de l\'armoire AR-01', responsable: 'Thomas', echeance: jour(-6) },
    { operation: 'ajouterAction', texte: 'Mise en service du dégrilleur', responsable: 'Damien', echeance: jour(2) }
  ]);
  chantier(p3, [{ operation: 'ajouterAction', texte: 'Consignation électrique de l\'agitateur M-502', responsable: 'Électricien', echeance: jour(0) }]);
  var h = function (nj, hh, mm) { var d = new Date(); d.setDate(d.getDate() + nj); d.setHours(hh, mm, 0, 0); return d; };
  FAUX_GAS.evenements = [
    { id: 'evt-consignation', titre: 'Consignation TGBT local surpresseurs', debut: h(0, 8, 0), fin: h(0, 9, 0), lieu: 'Saint-Fons' },
    { id: 'evt-essais', titre: 'Essais boucle 24-117 Traitement eaux avec le client', debut: h(0, 9, 30), fin: h(0, 12, 0), lieu: 'STEP Lyon-Sud' },
    { id: 'evt-point', titre: 'Point d\'avancement chantier', debut: h(1, 16, 0), fin: h(1, 17, 0), lieu: 'Visio' },
    { id: 'evt-reunion', titre: 'Réunion de chantier 24-117', debut: h(3, 10, 0), fin: h(3, 11, 30), lieu: 'Saint-Fons' }
  ];
  FAUX_GAS.fils = [
    { id: 'fil-planning', sujet: '24-117 · Planning des essais de la semaine', de: 'M. Martin <exploitation@exemple.fr>', date: h(0, 7, 12), corps: 'Bonjour, pour la 24-117 je vous confirme notre présence aux essais de boucle ce matin à 9 h 30.' },
    { id: 'fil-carte', sujet: 'Livraison carte AI — commande 24-117', de: 'Fournisseur <ventes@exemple.fr>', date: h(-1, 15, 40), corps: 'La carte AI de remplacement sera livrée jeudi sur le site de Saint-Fons (affaire 24-117).' },
    { id: 'fil-givors', sujet: 'Filtration 25-031 : compte rendu de visite', de: 'Syndicat des eaux <contact@exemple.fr>', date: h(-2, 10, 5), corps: 'Veuillez trouver le compte rendu de la visite du 25-031.' }
  ];
  // Démo : le Drive est en mémoire, une copie locale d'une session précédente n'aurait plus de sens.
  try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ap2:') === 0) localStorage.removeItem(k); }); } catch (e) { /* stockage indisponible */ }
  window.AP2_FAUX_SERVEUR = function (requete) {
    if (FAUX_GAS.horsLigne) throw new Error('réseau coupé (simulation)');
    return rpc(requete);
  };
  /** Outils de démonstration (menu du compte) : couper le réseau, faire modifier une affaire par un collègue, préparer la
   *  feuille de route du matin. */
  window.AP2_DEMO = {
    reseau: function (coupe) { FAUX_GAS.horsLigne = !!coupe; if (coupe) AP2.magasin.passerHorsLigne(); else AP2.magasin.sonder(); },
    collegue: function (code) {
      var avant = FAUX_GAS.email; FAUX_GAS.email = 'collegue@exemple.fr';
      try {
        PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
        var d = Affaires_.lire({ code: code });
        Affaires_.modifier({ code: code, rev: d.rev, champs: { client: 'Modifié par un collègue à ' + new Date().toLocaleTimeString('fr-FR') + (d.client && d.client.indexOf(new Date().toLocaleTimeString('fr-FR')) >= 0 ? ' (bis ' + Date.now() + ')' : '') } }, { email: 'collegue@exemple.fr' });
      } finally { FAUX_GAS.email = avant; }
    },
    /** Le PDF du matin, préparé tout de suite par le vrai serveur (PREPARER_JOURNEE, celui de l'éditeur) : rend le texte du journal. */
    journee: function () { return PREPARER_JOURNEE(); },
    /**
     * Jeu complet du parcours guidé « 🖨 Ma journée » (J4) : en plus des lignes de la démo (en retard, aujourd'hui, demain,
     * après-demain, à valider, intervention à suivre ; Thomas et Damien), une action de la semaine prochaine, un projet qui
     * dort (24-117 · DÉSODORISATION, rien d'écrit depuis 45 jours), l'affaire 24-117 choisie dans « 🗂 Affaire » et la
     * feuille du matin préparée (vrai PREPARER_JOURNEE). Une seule fois par page ; rend une promesse (projets relus).
     */
    parcoursJournee: function () {
      if (!this._parcours) {
        var a = Affaires_.lire({ code: '24-117' });
        if (!a.projets.some(function (x) { return x.nom === 'DÉSODORISATION'; })) a = Affaires_.ajouterProjet({ code: '24-117', rev: a.rev, nom: 'Désodorisation' }, u);
        var pd = a.projets.filter(function (x) { return x.nom === 'DÉSODORISATION'; })[0].id;
        chantier(pd, [
          { operation: 'ajouterAction', texte: 'Remplacer le charbon actif de la tour de désodorisation', responsable: 'Damien' },
          { operation: 'ajouterAction', texte: 'Mesures H2S en sortie de tour' }
        ]);
        var dossier = Affaires_.dossierDe_('24-117'), nom = Chantier_.fichier(pd), lu = Stockage_.lireJson(dossier, nom);
        var vieux = new Date(Date.now() - 45 * 864e5).toISOString();
        lu.doc.actions.forEach(function (x) { x.cree = { par: u.email, le: vieux }; if (x.modifie) x.modifie.le = vieux; });
        lu.doc.modifie = { par: u.email, le: vieux }; lu.doc.rev++;
        Stockage_.ecrireJson(dossier, nom, lu.doc, lu.fichier);
        var dow = new Date().getDay(), lundi = ((8 - dow) % 7) || 7;   // lundi prochain, puis son mercredi
        Chantier_.appliquer({ code: '24-117', projet: p1, rev: Chantier_.lire({ code: '24-117', projet: p1 }).rev, op: 'op-demo-parcours-p1', operation: 'ajouterAction',
          texte: 'Réception des grilles du dégrilleur fin', responsable: 'Thomas', echeance: jour(lundi + 2) }, u);
        PREPARER_JOURNEE();
        this._parcours = true;
      }
      AP2.ctx.choisirAffaire('24-117');
      return AP2.magasin.rafraichir();
    },
    /** Un collègue crée, sur un autre appareil, une fiche qui reprend le n° de la plus récente de 24-117 · Traitement eaux (n° en double). */
    collegueIntervention: function () {
      var avant = FAUX_GAS.email; FAUX_GAS.email = 'collegue@exemple.fr';
      try {
        PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
        var d = Interventions_.lire({ code: '24-117', projet: p2 }), numero = d.fiches.length ? d.fiches[0].numero : 'INT-' + jour(0).slice(0, 4) + '-001';
        Interventions_.appliquer({ code: '24-117', projet: p2, rev: d.rev, op: 'op-demo-collegue-' + Date.now().toString(36), operation: 'creerFiche', date: jour(0), numero: numero,
          creeLe: new Date().toISOString(), titre: 'Dépannage variateur M12 (saisi par un collègue)' }, { email: 'collegue@exemple.fr' });
      } finally { FAUX_GAS.email = avant; }
    },
    /** Un collègue pose ✓ sur le 1er point « À tester » de « FAT armoire TE-01 » (sinon le dernier point) ; rend sa réf. */
    collegueEssai: function () {
      var avant = FAUX_GAS.email; FAUX_GAS.email = 'collegue@exemple.fr';
      try {
        PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
        var d = Essais_.lire({ code: '24-117', projet: p2 }), c = d.campagnes.filter(function (x) { return x.nom === 'FAT armoire TE-01'; })[0];
        if (!c || !c.points.length) return '';
        var p = c.points.filter(function (x) { return ESSAIS_.statutEffectif(x) === 'todo'; })[0] || c.points[c.points.length - 1];
        Essais_.appliquer({ code: '24-117', projet: p2, rev: d.rev, op: 'op-demo-collegue-' + Date.now().toString(36), operation: 'creerEssai', point: p.id, date: jour(0), verdict: 'ok' },
          { email: 'collegue@exemple.fr' });
        return p.ref;
      } finally { FAUX_GAS.email = avant; }
    },
    /**
     * Un collègue mesure un critère (E3) : le 1er critère mesurable sans mesure de « FAT armoire TE-01 », mesuré dans sa
     * plage acceptée. Un autre critère du même essai en cours de saisie ici n'est pas gêné (fusion par champ : pas de
     * fenêtre). Rend « P004 · Essai 2 · « critère » : 1,6 », ou '' s'il n'y a rien à mesurer.
     */
    collegueMesure: function () {
      var avant = FAUX_GAS.email; FAUX_GAS.email = 'collegue@exemple.fr';
      try {
        PropertiesService.getScriptProperties().setProperty('AP2_ROLES', JSON.stringify({ 'collegue@exemple.fr': 'ecriture' }));
        var d = Essais_.lire({ code: '24-117', projet: p2 }), c = d.campagnes.filter(function (x) { return x.nom === 'FAT armoire TE-01'; })[0], t = null;
        (c ? c.points : []).forEach(function (p) {
          (p.essais || []).forEach(function (v) {
            (v.criteres || []).forEach(function (k) { if (!t && k.type !== 'binaire' && !String(k.mesure || '').trim()) t = { p: p, v: v, k: k }; });
          });
        });
        if (!t) return '';
        var f = ESSAIS_.forme(t.k), x = f.k === 'max' ? f.b * 0.8 : f.k === 'min' ? f.a * 1.2 : (f.a + f.b) / 2;
        var mesure = ESSAIS_.fmtNum(isFinite(x) ? Math.round(x * 100) / 100 : 1);
        Essais_.appliquer({ code: '24-117', projet: p2, rev: d.rev, op: 'op-demo-mesure-' + Date.now().toString(36), operation: 'modifier', id: t.k.id, champs: { mesure: mesure } },
          { email: 'collegue@exemple.fr' });
        return t.p.ref + ' · ' + t.v.nom + ' · « ' + (t.k.description || 'critère') + ' » : ' + mesure;
      } finally { FAUX_GAS.email = avant; }
    }
  };
})();
