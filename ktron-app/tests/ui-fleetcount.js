// tests/ui-fleetcount.js — nombre de machines exposées par l'UI (spec : 24, E01–E16 + E21–E28)
const path=require('path');const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1500,height:1000}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.join(__dirname,'..','src','index.html'));
await p.waitForFunction(()=>typeof app!=='undefined'&&app.meta,null,{timeout:30000});
console.log(JSON.stringify(await p.evaluate(()=>({badge:document.getElementById('fleet-loaded-badge').textContent,
 headerOptions:document.querySelectorAll('#header-machine-select option').length,
 pills:document.querySelectorAll('#sidebar-fleet-pills button').length,
 extra:[...document.querySelectorAll('#header-machine-select option')].map(o=>o.value).filter(v=>+v.slice(1)>28),
 modalAll:[...document.querySelectorAll('#upload-modal select option')].map(o=>o.value).filter(v=>+v.slice(1)>28),
 path30:KCM.extractMachineIdFromPath('Parc/Tube 30/Trace_x.txt',null)}))));
// Export audit local
const [dl]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>exportAuditReport())]);
console.log('download',dl.suggestedFilename(),'errors',errs);await b.close();})();
