// No doubled lines (AGENTS.md): no list shows an empty row, whose line would sit right against the next one.
// Every app's tabs, and Routine's New Task and New Bill popups (where modal.js hides a row until it says something).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++};
const empties=(doc)=>[...doc.querySelectorAll('table[rules=rows] tr')].filter(tr=>tr.offsetHeight&&!tr.textContent.trim()&&!tr.querySelector('input,select,textarea,button,img,iframe,canvas,progress,hr')).map(tr=>tr.outerHTML.slice(0,120));
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
const p=await c.newPage();
for(const id of fs.readdirSync(path.join(root,'apps'))){await p.goto('https://desk.test/apps/'+id+'/');await p.waitForTimeout(700);
  const tabs=await p.evaluate(()=>[...document.querySelectorAll('[data-tab]')].map(a=>a.dataset.tab));
  for(const t of tabs.length?tabs:['']){if(t)await p.evaluate(t=>document.querySelector('[data-tab="'+t+'"]').click(),t);await p.waitForTimeout(200);const e=await p.evaluate('('+empties+')(document)');ok(!e.length,id+(t?' '+t:'')+': no empty rows '+JSON.stringify(e));}
}
await p.goto('https://desk.test/apps/routine/');await p.waitForTimeout(700);
for(const [tab,btn] of [['tasks','addTask2'],['bills','addBill']]){await p.evaluate(([t,b])=>{showTab(t);document.getElementById(b).click();},[tab,btn]);await p.waitForTimeout(400);
  const e=await p.evaluate('(()=>{const f=document.querySelector("dialog iframe");return ('+empties+')(f?f.contentDocument:document)})()');ok(!e.length,'routine '+btn+' popup: no empty rows '+JSON.stringify(e));
  await p.evaluate(()=>document.querySelector('dialog [data-modal-action]').click());await p.waitForTimeout(200);}
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
