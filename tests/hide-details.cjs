// Hide Details (Routine's Settings, under Reminders; synced with Routine's settings): on, every reminder Routine
// sends (tasks and bills) says only "Reminder", nothing else. Only Routine has it. Run: node tests/hide-details.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 await c.addInitScript(()=>{const N=function(t,o){window.top.__said.push({title:t,body:(o&&o.body)||''});};N.permission='granted';N.requestPermission=()=>Promise.resolve('granted');window.Notification=N;});
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1800);
 const r=p.frame({name:'routine'});
 ok(await r.evaluate(()=>!document.getElementById('prefHide').checked&&db.settings.hideText===false),'off to start');
 ok(await r.evaluate(()=>/Hide Details[\s\S]*only “Reminder”, so nobody sees/.test(document.getElementById('tab-settings').innerText)),'it says what it does');
 const say=()=>r.evaluate(()=>{window.top.__said=[];show({id:'x',title:'Pay Rent',body:'500 MAD'});return window.top.__said;});
 const before=await say();ok(before.length===1&&before[0].title==='Pay Rent'&&before[0].body==='500 MAD','off: a reminder says what it is');
 await r.evaluate(()=>{const x=document.getElementById('prefHide');x.checked=true;x.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(500);
 ok(await r.evaluate(()=>db.settings.hideText===true&&db.settings.modifiedAt>0),'on: saved in Routine\'s settings (synced)');
 const after=await say();ok(after.length===1&&after[0].title==='Reminder'&&after[0].body==='','on: it says only "Reminder": '+JSON.stringify(after));
 for(const a of ['aims','belongings','shops'])ok(await p.frame({name:a}).evaluate(()=>!document.getElementById('hideText')&&!/Hide Details/.test(document.body.innerHTML)),'not in '+a);
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
