// Hide Details (Settings, under Reminders): one setting for every app, on every device (Keys.shared). On, every
// notification (Routine's tasks and bills, Aims's and Belongings's daily one) says only "Reminder", nothing else.
// Run: node tests/hide-details.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 await c.grantPermissions(['notifications'],{origin:'https://desk.test'});
 await c.addInitScript(()=>{window.__said=[];const N=function(t,o){(window.top.__said||window.__said).push({title:t,body:(o&&o.body)||''});};N.permission='granted';N.requestPermission=()=>Promise.resolve('granted');window.Notification=N;});
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1800);
 const r=p.frame({name:'routine'}),aims=p.frame({name:'aims'}),bel=p.frame({name:'belongings'});
 ok(await r.evaluate(()=>!document.getElementById('prefHide').checked),'off to start');
 ok(await r.evaluate(()=>/Hide Details[\s\S]*only “Reminder”/.test(document.getElementById('tab-settings').innerText)),'Routine says what it does');
 await r.evaluate(()=>{const x=document.getElementById('prefHide');x.checked=true;x.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(500);
 ok(await r.evaluate(()=>Keys.shared.get('hideText')===true),'on: saved as one setting for every app');
 ok(await aims.evaluate(()=>document.getElementById('hideText').checked)&&await bel.evaluate(()=>document.getElementById('hideText').checked),'Aims and Belongings show it on too');
 const said=await r.evaluate(()=>{window.top.__said=[];show({id:'x',title:'Pay Rent',body:'500 MAD'});return window.top.__said;});
 ok(said.length===1&&said[0].title==='Reminder'&&said[0].body==='','a Routine reminder says only "Reminder": '+JSON.stringify(said));
 ok(await aims.evaluate(()=>JSON.stringify(Keys.notice('Aims','Take a moment to check your aims.')))==='{"title":"Reminder","body":""}','and so does Aims\'s daily one');
 await aims.evaluate(()=>{const x=document.getElementById('hideText');x.checked=false;x.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(500);
 ok(await r.evaluate(()=>!document.getElementById('prefHide').checked),'off from Aims: off in Routine too');
 const back=await r.evaluate(()=>{window.top.__said=[];show({id:'y',title:'Pay Rent',body:'500 MAD'});return window.top.__said;});
 ok(back.length===1&&back[0].title==='Pay Rent'&&back[0].body==='500 MAD','off: the reminder says what it is again');
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
