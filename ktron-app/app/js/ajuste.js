// =====================================================================
// AJUSTEMENT DES TABLEAUX À LA PLACE DISPONIBLE (pas de défilement latéral)
// ---------------------------------------------------------------------
// Pour chaque .tableau.empilable : s'il est plus large que son conteneur, on le resserre (.serre :
// marges réduites, en-têtes sur deux lignes) ; s'il déborde encore, on l'empile en fiches (.empile).
// Décision prise sur la largeur réelle, recalculée quand le conteneur change de taille ou que les
// lignes sont redessinées. Les règles @container / @media restent un filet de sécurité.
// =====================================================================
const Ajuste = (() => {
    const suivis = new WeakMap(); // table -> { largeur }
    // Zone utile du parent (padding déduit) : un tableau posé dans un tiroir à marges internes compte aussi.
    const utile = (p) => { const cs = getComputedStyle(p); return p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    const deborde = (t) => t.offsetWidth > utile(t.parentElement) + 1;

    function ajuster(t) {
        const parent = t.parentElement;
        const s0 = suivis.get(t);
        if (!parent || !parent.clientWidth) { if (s0) s0.largeur = -1; return; } // vue masquée : recalcul à l'affichage
        t.classList.remove('serre', 'empile');
        if (deborde(t)) {
            t.classList.add('serre');
            if (deborde(t)) t.classList.add('empile');
        }
        if (s0) s0.largeur = parent.clientWidth;
    }

    const ro = new ResizeObserver(entrees => {
        for (const e of entrees) {
            const t = e.target.querySelector(':scope > table.tableau.empilable');
            if (!t) continue;
            const s = suivis.get(t);
            if (s && s.largeur === e.target.clientWidth) continue; // seule la hauteur a changé
            ajuster(t);
        }
    });
    const mo = new MutationObserver(muts => {
        const vues = new Set();
        muts.forEach(m => { const t = m.target.closest && m.target.closest('table.tableau.empilable'); if (t) vues.add(t); });
        vues.forEach(ajuster);
    });

    function suivre(t) {
        if (suivis.has(t) || !t.parentElement) return;
        suivis.set(t, { largeur: -1 });
        ro.observe(t.parentElement);
        mo.observe(t, { childList: true, subtree: true, characterData: true });
        ajuster(t);
    }
    function tout() { document.querySelectorAll('table.tableau.empilable').forEach(suivre); }
    return { tout, ajuster, suivre };
})();
window.addEventListener('load', () => { Ajuste.tout(); document.fonts && document.fonts.ready.then(() => document.querySelectorAll('table.tableau.empilable').forEach(Ajuste.ajuster)); });
