const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// Every app page ends the same: a closing line 16px below its last part, then 16px more, with or without words
// ("12 Tasks", body data-desk-end), so every page and tab ends alike. Desk's own page gets none.
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:500},serviceWorkers:'block'});
await c.addInitScript(()=>localStorage.setItem('shops-data',JSON.stringify({app:'Shops',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[1,2,3,4,5,6,7,8,9,10,11,12,13,14].map(i=>({id:''+i,name:'shop'+i+'.ma',notes:'',deletedAt:0,url:'https://shop'+i+'.ma',category:'Folder '+i,modifiedAt:1}))})));
await c.addInitScript(()=>{if(!localStorage.getItem('routine-data'))localStorage.setItem('routine-data',JSON.stringify({items:Array.from({length:12},(_,i)=>({id:'t'+i,title:'Task '+i,modifiedAt:1,trackFrom:'2026-01-01',schedule:{kind:'repeating',every:1,unit:'day',start:'2026-01-01',times:[60+i*60]}})),wakes:{},settings:{modifiedAt:1}}))});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#shops');await p.waitForTimeout(1200);
const gap=await p.frame({name:'shops'}).evaluate(()=>{const t=[...document.querySelectorAll('table')].filter(x=>x.offsetParent).pop();return document.documentElement.scrollHeight-Math.round(t.getBoundingClientRect().bottom+scrollY)});
ok(gap>=40&&gap<=60,'a list\'s last row: a closing line\'s space above the page\'s end: '+gap);
await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);const r=p.frame({name:'routine'});const gaps={};
for(const t of ['today','tasks']){await r.evaluate(t=>{location.hash='#'+t},t);await r.waitForTimeout(500);gaps[t]=await r.evaluate(()=>{const t=[...document.querySelectorAll('table')].filter(x=>x.offsetParent).pop();return {gap:document.documentElement.scrollHeight-Math.round(t.getBoundingClientRect().bottom+scrollY),end:document.body.dataset.deskEnd}})}
ok(gaps.today.gap===gap&&gaps.tasks.gap===gap&&!gaps.today.end&&/Tasks$/.test(gaps.tasks.end),'the same end with or without a closing line (Shops, Today, Tasks): '+JSON.stringify(gaps));
ok(await p.evaluate(()=>getComputedStyle(document.body,'::after').content==='none'),'Desk\'s own page: no space added');
await c.close();await b.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
