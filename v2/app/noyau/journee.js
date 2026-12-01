/* « 🖨 Ma journée » côté navigateur (v19 AT-F43, AT-F44) : mémoire « Lignes » commune au Cockpit et à la boîte, et
   projets de la feuille lus dans le magasin (copie de l'appareil). Les règles (modèle, page A4) sont dans
   partage/journee.js (JOURNEE_), les mêmes que celles du PDF du matin.
   La mémoire « Lignes » (v19 MJ_CLE_QUI « ap_journee_qui ») : un nom, gardé sur l'appareil ; un nom qui n'a plus de
   lignes vaut « tout le monde » sans que la clé soit réécrite (JOURNEE_.quiRetenu, v19 ckQui_). */
(function () {
  var AP2 = window.AP2 = window.AP2 || {};
  var CLE_QUI = 'ap2:journee:qui';
  /* Copie en mémoire (comme apparence.js) : stockage plein (le magasin y range tous les documents) ou refusé (bac à
     sable), le choix vaut pour la session au lieu de retomber sur l'ancienne valeur de la clé à la repeinture suivante. */
  var memoire = '', refuse = false;

  AP2.journee = {
    CLE_QUI: CLE_QUI,
    /** Le responsable retenu ('' = tout le monde) : la clé de l'appareil ; écriture ou lecture refusée : la copie de la session. */
    qui: function () {
      if (refuse) return memoire;
      try { return localStorage.getItem(CLE_QUI) || ''; } catch (e) { return memoire; }
    },
    /** Retient le responsable choisi ; un stockage refusé ne bloque rien : le choix vaut pour la session (v19 Suivi:2330). */
    retenirQui: function (v) {
      memoire = String(v || '');
      try { localStorage.setItem(CLE_QUI, memoire); refuse = false; }
      catch (e) { refuse = true; console.warn('[cockpit] filtre non retenu sur cet appareil (gardé pour la session) :', e); }
    },
    /**
     * Projets de la feuille (entrée `projets` de JOURNEE_.modele) : affaires en cours de l'appareil, filtrées par
     * « 🗂 Affaire » (ctx.affaire(), v19 synVus_), projets actifs. Une affaire dont le document n'est pas sur l'appareil
     * (au-delà du préchargement) donne une entrée `affaireNonLue` ; un document de projet absent vaut null (illisible,
     * jamais vide : le préchargement range un document vide pour un projet sans suivi).
     */
    projets: function (ctx) {
      var M = AP2.magasin, aff = ctx && typeof ctx.affaire === 'function' ? ctx.affaire() : '', r = [];
      M.liste().filter(function (a) { return a.statut === 'en-cours' && (!aff || a.code === aff); }).forEach(function (a) {
        var doc = M.affaire(a.code);
        if (!doc) { r.push({ cle: a.code, code: a.code, projet: '', libelle: a.code + (a.nom ? ' · ' + a.nom : ''), affaireNonLue: true, chantier: null, interventions: null }); return; }
        AFFAIRES_.projetsActifs(doc).forEach(function (p) {
          r.push({ cle: a.code + '/' + p.id, code: a.code, projet: p.id, libelle: a.code + ' · ' + p.nom,
            chantier: M.chantier(a.code, p.id) || null, interventions: M.document('interventions', a.code, p.id) || null });
        });
      });
      return r;
    }
  };
})();
