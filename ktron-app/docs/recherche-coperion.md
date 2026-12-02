> Recherche du 2 décembre 2026 sur des sources publiques (Coperion/K-Tron, presse spécialisée, MDN, Chrome, Google). Chaque affirmation a été contre-vérifiée par un second agent : « confirmé » = source lue qui le dit ; « plausible » = source indirecte. Rien ici ne vient d'un manuel KCM-III complet : à confronter au manuel et au support Coperion.

# Synthèse : interface web KCM-III, conseils d'analyse et fichiers à ajouter

## 1) L'interface web du KCM et comment l'exploiter depuis l'app

**Ce qu'elle offre (confirmé)**
- Deux prises Ethernet RJ45 et Wi-Fi en option. Avec un simple navigateur, on obtient une interface opérateur complète dans la langue choisie. On accède aussi aux « security setup files, event and history log files, trace files, etc. » (https://download.coperion.com/MDB-Download/11952/).
- Les fichiers sont enregistrés en mémoire flash et sur une carte micro-SD. Ils sont lisibles sur PC et accessibles par le Web, le Wi-Fi, FTP, une clé USB ou hors ligne via la micro-SD (https://www.powderbulksolids.com/feeders/coperion-k-tron-introduces-new-feeder-controller).
- 7 jours de traçabilité en standard. Une traçabilité plus longue existe dans un pack logiciel optionnel (https://www.process-worldwide.com/new-control-technology-brings-greater-process-efficiency-a-953399/).
- L'accès est protégé par une sécurité multi-facteurs. L'interface web permet aussi de **piloter** le doseur (débit, état), pas seulement de lire des fichiers (https://www.ktron.com/en/feeding-solutions/feeder-controls).
- Les protocoles Modbus TCP, EtherNet/IP, Profinet, etc. passent par une carte Anybus M40 en option. Ils servent au dialogue avec l'automate et ne sont pas utilisables depuis l'app (https://download.coperion.com/MDB-Download/11952/).

**Options, classées de la plus faisable à la moins faisable**

| # | Option | Faisabilité | Limites |
|---|---|---|---|
| 1 | **Bouton « Ouvrir l'interface web » par machine** : lien `<a href="http://IP/dir.cgi#" target="_blank" rel="noopener">` | Confirmé. Une navigation vers un nouvel onglet n'est pas du contenu mixte, et HtmlService impose `target="_blank"` ou `"_top"` (https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content, https://developers.google.com/apps-script/guides/html/restrictions) | Ne fonctionne que depuis un poste sur le réseau usine ou en VPN. Il faut enregistrer l'**URL complète**, saisie librement par machine, et jamais d'identifiant KCM. Le champ doit rester facultatif (une ancienne génération de KCM peut ne pas avoir d'interface web). Depuis Chrome 142, Chrome peut demander une autorisation d'accès au réseau local (plausible). Un lien `ftp://IP/` en option est possible. |
| 2 | **Bookmarklet « Récupérer Trace + History du jour »** lancé sur la page dir.cgi elle-même (même origine, donc fetch puis blob puis `<a download>`) | Plausible | La structure de dir.cgi n'est pas documentée : il faut la relever sur place (F12). Il faut aussi qu'aucune CSP ne bloque côté KCM et que la politique de l'entreprise autorise les bookmarklets. Il faut un clic par machine, et les fichiers doivent encore être déposés dans l'app. Une mise à jour du firmware peut le casser. |
| 3 | **Agent local** : script PowerShell ou Python planifié sur un PC du réseau KCM, qui récupère les fichiers chaque nuit en HTTP ou FTP sur les 28 IP, les met dans un dossier synchronisé par Drive Desktop, puis l'app les lit avec DriveApp | Plausible. La synchro Drive Desktop est confirmée (https://support.google.com/drive/answer/10838124) | C'est la seule vraie automatisation. Il faut un PC allumé en permanence, la validation de l'IT (passerelle entre réseau usine et cloud), le stockage des identifiants dans le Gestionnaire d'identification Windows et un fonctionnement strictement en lecture. L'activation de FTP et les identifiants restent inconnus. |
| 4 | Lecture directe par fetch ou iframe depuis l'app | À écarter (plausible) | Contenu mixte, CORS sans doute absent côté KCM, iframe Apps Script contrôlé par Google (pas de délégation `local-network`) (https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) |
| 5 | UrlFetchApp côté serveur | À écarter (confirmé) | Les requêtes partent des serveurs Google, et une IP 192.168.x.x n'y est pas joignable (https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app) |
| 6 | Liens de téléchargement directs `http://IP/fichier.txt` dans l'app | À écarter (confirmé) | Téléchargement mixte bloqué, et l'attribut `download` est ignoré pour une autre origine (https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a) |

**À ajouter aussi dans l'app** : la date du dernier fichier importé pour chaque machine, avec une alerte au-delà de 7 jours. Le risque que les traces soient perdues au-delà de 7 jours est *plausible* : aucune source ne décrit comment les anciens fichiers sont effacés.

## 2) Conseils d'analyse Coperion/K-Tron et détecteurs à ajouter

**Conseils confirmés**
- Pendant le refill, le doseur passe en volumétrique. Des refills incomplets ou trop fréquents augmentent donc le temps passé en volumétrique, moins précis. Coperion juge un refill incomplet « sérieux » (https://coperion-live.azurewebsites.net/media/6559/0520-jj-tips-feeding.pdf).
- Durée de refill recommandée : environ 6 à 10 s. Une trémie pesée la plus grande possible est préférable (https://www.processingmagazine.com/material-handling-dry-wet/powder-bulk-solids/article/15587690/feeder-refill-design).
- Règle de dimensionnement Brabender : environ 20 % de produit restant au départ du refill, 20 % de marge en haut, environ 60 % du volume remis à chaque refill, au plus environ 15 refills/h au débit max (https://www.powderbulksolids.com/feeders/optimizing-performance-during-refill).
- Smart Refill : jusqu'à 100 feed factors mémorisés selon le poids de trémie. Sans cette correction, l'erreur pendant le refill va d'environ ±1 % à ±10–15 %, avec un changement de vitesse brutal en fin de refill (https://coperion-live.azurewebsites.net/media/3236/2016_pbe_liw_feeding_accuracy_ck_snowak_12-16_en.pdf).
- Feed factor = densité apparente moyenne à un poids de trémie donné. S'il baisse pendant que la commande moteur monte, la vis s'encrasse. Un saut après un refill signale un changement de densité (humidité, nouveau lot) (mêmes PDF).
- Grille Coperion qui relie l'allure des tendances à une cause (https://coperion-live.azurewebsites.net/media/5296/1810_tc.pdf) :
  - pic isolé : choc ;
  - perturbation périodique : vibrations d'un équipement voisin ;
  - perturbation aléatoire : courants d'air, voûtes, raccords ;
  - perturbation après refill : fuite au refill, filtre d'évent, aspiration ;
  - perturbation constante : montage ou raccords rigides ;
  - débit 0 avec poids plat et vitesse au max : blocage ;
  - saut de vitesse avec débit correct : changement de densité ou de fournisseur.
  Le poids mesuré est le paramètre le plus utile pour trouver les causes externes au doseur.
- Pression : un refill qui met la trémie en pression fait surdoser. Une impulsion en sortie fait sous-doser. Des doseurs qui partagent le dépoussiérage ou l'azote se perturbent entre eux. Cas réel : délai après refill de 5 s, mais la pression a mis 20 s à redescendre (https://www.processingmagazine.com/material-handling-dry-wet/powder-bulk-solids/article/21287229/understanding-and-counteracting-external-influences-on-feeding-accuracy).
- Fuite au refill : du produit entre encore après le refill, le contrôleur accélère et surdose (https://coperion-live.azurewebsites.net/media/6864/200806_feeder-troubleshooting-article_cp_bsic-joural.pdf).
- La consigne doit rester sous le débit max estimé. Le contrôleur compense l'encrassement en accélérant jusqu'à l'alarme (PDF PT 2020, BSIC 2020).
- Résolution et débit minimum : il faut une perte de poids d'environ 5 fois la résolution par seconde. Exemple : cellule 32 kg à 1:65 000, donc environ 9 kg/h minimum (PDF PT 2020).
- Méthode de mesure de précision : au moins 30 échantillons de 15 à 60 s, exprimée en 2σ, sans refill pendant le test (https://www.powderbulksolids.com/feeders/checking-loss-weight-feeder-accuracy-online-without-interrupting-production).
- Après une maintenance, vérifier d'abord les raccords souples. Si le problème coïncide avec une nouvelle machine voisine, penser aux vibrations. Le filtrage ne remplace pas un bon montage (BSIC 2020).
- Selon Coperion, la donnée la plus importante du contrôleur est le **débit**. Le feed factor mesure la capacité volumétrique et sa tendance permet de détecter tôt les problèmes (PDF PT 2020).

**Détecteurs à ajouter, par priorité** (liste déduite des sources, *plausible*. Le code existant de l'app n'a pas été vérifié.)
1. **P1 – Refill** : durée de chaque refill (alerte au-delà d'environ 10–15 s), niveau de départ et d'arrivée (alerte sous environ 15–20 % ou au-dessus d'environ 80–85 % ; ces seuils sont déduits et demandent la capacité de trémie par machine), fréquence (plus de 15/h), refill incomplet (comparaison avec la médiane des fins de refill), % du temps en volumétrique par jour.
2. **P1 – Après refill** : écart Massflow/Setpoint dans les 5 à 60 s après le refill, plus long que le délai post-refill (piste évent ou filtre), et saut de DriveCommand à la reprise. Un saut systématique peut signaler une correction de refill désactivée (hypothèse).
3. **P1 – Fuite au refill** : DriveCommand anormalement haut après la fin du refill, ou poids qui monte lentement doseur arrêté.
4. **P2 – Précision 2σ standard** sur des fenêtres de 30 à 60 s hors refill (au moins 30 fenêtres). C'est l'indicateur comparable aux fiches constructeur. Côté catch test : exiger qu'aucun refill n'ait lieu pendant la pesée.
5. **P2 – Tendance du feed factor** sur plusieurs fichiers : baisse lente avec DriveCommand en hausse (encrassement), saut après refill (densité).
6. **P2 – Marge DriveCommand** : moyenne et P95 en % du max, alerte vers 85–90 % (seuil déduit).
7. **P2 – Voûte ou blocage** : Massflow ≈ 0, NetWeight plat, DriveCommand au max.
8. **P3 – Classement des perturbations** selon la grille Coperion (isolée, périodique, aléatoire, après refill, constante). Limite : avec une trace à 1 Hz, on ne peut pas identifier la fréquence d'une vibration de machine (déduction).
9. **P3 – Rapport débit / résolution et bruit** : consigne trop basse pour le bruit mesuré à l'arrêt.
10. **P3 – Analyse entre doseurs** : le refill d'un doseur coïncide-t-il avec des perturbations sur les autres (dépoussiérage ou azote communs) ?
11. **P3 – Comparaison avant/après maintenance** à partir d'événements saisis, et **checklist générée** à partir des détecteurs déclenchés (nettoyer la vis, contrôler les soufflets, le filtre d'évent, l'étalonnage), avec la date du dernier étalonnage.

## 3) Fichiers supplémentaires recommandés

| Fichier | Comment l'obtenir | Apport |
|---|---|---|
| **Journal d'événements** (« event log », cité à part du « history log » sur la fiche, confirmé ; un fichier séparé reste *plausible*) | Parcourir dir.cgi sur un KCM | Actions opérateur, changements de paramètres, alarmes |
| **Sauvegarde des paramètres** de chaque doseur | Ancien KCM : ParamStore, SmartConfig ou Loader par USB ou RS-232 (confirmé, https://www.manualslib.com/manual/2081563/K-Tron-Kcm.html?page=75). K-Vision-III : backup/restore intégré (confirmé, https://www.ktron.com/en/news-media/newsroom/2026/k-vision-iii). Équivalent KCM-III : non confirmé | Référence pour les limites d'alarme, les filtres, le feed factor nominal et le refill. Comparaison entre les 28 doseurs et détection d'un paramètre modifié |
| **Traces sur plusieurs jours consécutifs** (au moins 7) | Collecte hebdomadaire, ou agent local | Tendances longues (feed factor, dérive) |
| **Couple moteur dans la trace** (le KCM-III mesure le couple, confirmé ; l'ajouter à la trace n'est pas vérifié) | Configuration de la trace, à demander à Coperion | Mesure directe de l'encrassement ou du frottement |
| **Recettes K-Vision** (si le site en a un) | K-Vision-III | Consigne attendue par produit |
| **Relevés de catch test et d'étalonnage** | Saisie ou export | À croiser avec le détecteur CatchTest |

Ne pas écrire de parser avant d'avoir des exemples réels de ces fichiers.

## 4) Points non vérifiés
- **dir.cgi** : aucune documentation publique (pages, format des liens, en-têtes CORS ou CSP, authentification). Le « # » peut être une simple ancre vide.
- **FTP** : activation par défaut, port, identifiants, arborescence.
- Nom et formats des fichiers autres que Trace et History. Existence d'un export de paramètres sur le KCM-III.
- Mode de rotation des fichiers sans le pack optionnel, et nom de ce pack.
- Possibilité de régler la période ou les variables de la trace.
- Liste officielle des alarmes KCM-III et seuils officiels (2σ, tolérance du feed factor, niveaux de trémie). Seul l'exemple K-Commander est connu (±10 % du feed factor initial, *plausible*, pas sur KCM-III, https://manualshive.com/en/manual/k-tron/k-commander/648672).
- Paramètres NW HI LIMIT et FF DEV LIM du KSU-II/KCM : *plausibles*, lus seulement dans des extraits de recherche.
- Fourchette Brabender de refill de 5 à 15 s : introuvable (l'exemple de l'article dit environ 10 s).
- Envoi des logs par e-mail : vérifié seulement pour l'ancien K-Vision (https://chemanager-online.com/de/themen/software-erweitert-die-steuerungsmoeglichkeiten-bei-dosierern), pas pour le K-Vision-III ni pour le KCM-III seul.
- Comportement réel de l'accès au réseau local de Chrome (LNA) dans l'iframe Apps Script, et effet des politiques d'entreprise (GPO LocalNetworkAccessAllowedForUrls, *plausible*).
- Pas de serveur OPC UA, pas de « Coperion Connect » pour les doseurs, et fréquences de maintenance non chiffrées.
- Fonctions « Industrie 4.0 » et « diagnostic à distance » de SmartConnex : annoncées sans détail technique.

## 5) Relevé terrain (page About d'un KCM du parc)

- Champs affichés : Feedername, ID (LWF0x), Serialnumber, SW-Version (V1.3), SSID, options « Data Logging / Traceability Bundle » (**Deactivated**) et « Gravimetric Functionality » (Activated).
- Conséquence : sans le pack de traçabilité, environ 7 jours de traces seulement sont conservés. L'app signale les machines dont le dernier fichier importé a plus de 7 jours (bandeau « À collecter » du parc).
- Le Serialnumber est celui des en-têtes Trace / History : le favori « Récupérer les fichiers KCM » s'en sert pour reconnaître la machine.
