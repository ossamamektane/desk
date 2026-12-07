// One currency for every app, on every device (Keys.shared, in Desk's file): picked in Routine, Aims and Belongings
// use it at once (and the other way round), each keeping its own copy in its settings.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('https://desk.test/#aims');await p.waitForTimeout(1200);await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
 const R=p.frame({name:'routine'}),A=p.frame({name:'aims'});
 const start=await p.evaluate(()=>Keys.shared.get('currency'));ok(/^[A-Z]{3}$/.test(start||''),'a first currency is shared: '+start);
 await R.evaluate(()=>{const s=document.getElementById('currency');s.value='EUR';s.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(400);
 const a=await A.evaluate(()=>({sel:document.getElementById('currency').value,saved:(JSON.parse(localStorage.getItem('aims-data')||'null')||{settings:{}}).settings.currency,keys:Object.keys(localStorage).join(),shared:Keys.shared.get('currency')}));
 ok(a.sel==='EUR'&&a.saved==='EUR','picked in Routine, Aims uses it at once (and saves it): '+JSON.stringify(a));
 ok(await p.evaluate(()=>Keys.shared.get('currency'))==='EUR','Desk keeps it for the other devices (Desk\'s file)');
 await A.evaluate(()=>{const s=document.getElementById('currency');s.value='USD';s.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(400);
 ok(await R.evaluate(()=>db.settings.currency+'/'+document.getElementById('currency').value)==='USD/USD','picked in Aims, Routine follows');
 const later=await c.newPage();await later.goto('https://desk.test/#belongings');await later.waitForTimeout(1500);
 ok(await later.frame({name:'belongings'}).evaluate(()=>document.getElementById('currency').value)==='USD','an app opened later starts with it');
 ok(!errs.length,'no errors: '+errs.join(' | '));
 await b.close();console.log(failures?failures+' FAILED':'ALL PASS');process.exit(failures?1:0);})().catch(e=>{console.error(e);process.exit(1)});
