// Every app's rows share one order (DeskLook.rowText): the name; what it includes as fold-outs (Steps, Notes), stacked
// with no gap; then the details (when, how, cost) last. An open fold-out stays open when its list is drawn again.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
 await c.addInitScript(()=>{
  localStorage.setItem('aims-data',JSON.stringify({app:'Aims',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[{id:'a1',name:'Get a Passport',notes:'Bring ID.',deletedAt:0,costMin:500,costMax:600,timeMin:10,timeMax:15,timeUnit:'days',done:false,modifiedAt:1}]}));
  localStorage.setItem('routine-data',JSON.stringify({items:[{id:'t1',title:'Groceries',notes:'Fresh only.',steps:['Vegetables','Eggs'],modifiedAt:1,trackFrom:'2026-01-01',schedule:{kind:'repeating',every:1,unit:'week',weekdays:[6],start:'2026-01-01',times:[600]}}],wakes:{},settings:{modifiedAt:1}}));});
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 const lines=(f,sel)=>f.evaluate(s=>{const td=document.querySelector(s).closest('td');return td.innerText.split('\n').map(x=>x.replace(/\u00a0/g,' ').trim()).filter(Boolean);},sel);
 await p.goto('https://desk.test/#aims');await p.waitForTimeout(1500);let f=p.frame({name:'aims'});
 let l=await lines(f,'[data-fold$=":notes"]');ok(l[0]==='Get a Passport'&&l[1]==='Notes'&&/MAD · 10–15 days$/.test(l[2])&&l.length===3,'Aims: name, Notes, then cost and time last: '+JSON.stringify(l));
 await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);f=p.frame({name:'routine'});await f.evaluate(()=>showTab('tasks'));await p.waitForTimeout(300);
 l=await lines(f,'#tab-tasks [data-fold$=":steps"]');ok(l[0]==='Groceries'&&l[1]==='Steps (2)'&&l[2]==='Notes'&&/^Every /.test(l[3]),'Tasks: name, Steps, Notes, then when and how last: '+JSON.stringify(l));
 const gap=await f.evaluate(()=>{const s=document.querySelector('#tab-tasks [data-fold$=":steps"]'),n=document.querySelector('#tab-tasks [data-fold$=":notes"]');return n.getBoundingClientRect().top-s.getBoundingClientRect().bottom;});ok(gap<2,'Steps and Notes sit together, no blank line: '+gap);
 await f.evaluate(()=>{document.querySelector('#tab-tasks [data-fold$=":steps"]').open=true;});await p.waitForTimeout(100);await f.evaluate(()=>render());await p.waitForTimeout(100);
 ok(await f.evaluate(()=>document.querySelector('#tab-tasks [data-fold$=":steps"]').open&&!document.querySelector('#tab-tasks [data-fold$=":notes"]').open),'an open Steps stays open when the list is drawn again; Notes stays closed');
 ok(!errs.length,'no errors: '+errs.join(' | '));
 await b.close();console.log(failures?failures+' FAILED':'ALL PASS');process.exit(failures?1:0);})().catch(e=>{console.error(e);process.exit(1)});
