// tests/ui-idcheck.js : IDs référencés par ktron-ui vs id= présents dans le HTML
const fs=require('fs');const h=fs.readFileSync(__dirname+'/../src/index.html','utf8');
const ui=h.slice(h.indexOf('<script id="ktron-ui">'));
const present=new Set([...h.matchAll(/\sid="([^"$]+)"/g)].map(m=>m[1]));
const refs=new Set([...ui.matchAll(/\$\('([^'$]+)'\)/g),...ui.matchAll(/getElementById\('([^']+)'\)/g)].map(m=>m[1]));
const dyn=[...ui.matchAll(/\$\('([a-z-]+)' \+/g)].map(m=>m[1]);
console.log('missing:',[...refs].filter(r=>!present.has(r)));
console.log('dynamic prefixes:',dyn);
// Pupitre : les 5 états sont rendus en pastilles dans #pupitre-etats (plus d'identifiants slot-/lbl-/strip-)
if(!present.has('pupitre-etats'))console.log('missing dyn','pupitre-etats');
for(const t of ['fleet','diag','oscillo','depesage','events','screens'])for(const p of ['view-','mtab-'])if(!present.has(p+t))console.log('missing',p+t);
// onclick handlers referencing functions
const fnDefs=new Set([...h.matchAll(/function\s+([A-Za-z0-9_]+)\s*\(/g)].map(m=>m[1]));
const calls=new Set([...h.matchAll(/on(?:click|change|input)="([^"]+)"/g)].flatMap(m=>[...m[1].matchAll(/([A-Za-z_][A-Za-z0-9_.]*)\(/g)].map(x=>x[1])));
console.log('handler calls not defined:',[...calls].filter(c=>!fnDefs.has(c)&&!c.includes('.')));
console.log('handler member calls:',[...calls].filter(c=>c.includes('.')));
