// One tint for every popup (modal.js): a popup in an app's frame also tints and blocks Desk's header, apps and tabs,
// like a popup on Desk's own page; Desk's popups sit under the header like the apps'; bad cases let go by themselves.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:521,height:790},serviceWorkers:'block'});
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 const state=()=>p.evaluate(()=>{const v0=[...document.body.children].find(x=>x.style.zIndex==='2147483646'),v=v0&&v0.firstElementChild,f=document.querySelector('iframe[name=routine]').getBoundingClientRect(),at=(x,y)=>{const e=document.elementFromPoint(x,y);return v0&&v0.contains(e)?'tint':e&&e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.name?'['+e.name+']':'');};
  return {tint:!!v,color:v&&v.style.background,header:at(5,10),inside:at(f.left+f.width/2,f.top+f.height/2),inert:document.getElementById('deskPage').inert||document.getElementById('bar').inert||[...document.getElementById('bar').querySelectorAll('*')].some(x=>x.inert)||!!document.getElementById('bar').closest('[inert]')};});
 await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);let R=p.frame({name:'routine'});
 ok(!(await state()).tint,'no tint without a popup');
 await R.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(400);let s=await state();
 const backdrop=await R.evaluate(()=>getComputedStyle(document.querySelector('dialog'),'::backdrop').backgroundColor);
 ok(s.tint&&s.header==='tint'&&s.inert&&s.color===backdrop,'an app\'s popup tints and blocks Desk\'s header too, in the popup\'s own tint: '+JSON.stringify(s)+' '+backdrop);
 ok(/^iframe/.test(s.inside),'the app itself (its popup) stays reachable: '+s.inside);
 await R.evaluate(()=>DeskModal.close());await p.waitForTimeout(300);s=await state();
 ok(!s.tint&&!s.inert&&s.header!=='tint','closing the popup lets go of the header: '+JSON.stringify(s));
 // Bad cases: the app reloads with its popup open; Desk hides the app (the lock).
 await R.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(300);
 await R.evaluate(()=>location.reload());await p.waitForTimeout(1500);s=await state();
 ok(!s.tint&&!s.inert,'an app reloading with a popup open lets go of the header: '+JSON.stringify(s));
 R=p.frame({name:'routine'});await R.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(300);
 await p.evaluate(()=>{document.getElementById('deskPage').hidden=true;});await p.waitForTimeout(300);s=await state();
 const locked={tint:s.tint,inert:await p.evaluate(()=>[...document.querySelectorAll('[inert]')].map(x=>x.id||x.tagName))};
 ok(!locked.tint&&!locked.inert.length,'an app hidden (the lock) with a popup open leaves nothing tinted or blocked: '+JSON.stringify(locked));
 await p.evaluate(()=>{document.getElementById('deskPage').hidden=false;});await p.waitForTimeout(300);
 ok((await state()).tint,'shown again, its popup tints the header again');
 await R.evaluate(()=>DeskModal.close());
 // Desk's own popups (Sync) sit under the header, where an app's do.
 await p.goto('https://desk.test/#sync');await p.waitForTimeout(1200);await p.getByRole('button',{name:'Change'}).first().click();await p.waitForTimeout(500);
 const sy=await p.evaluate(()=>({top:document.querySelector('dialog[open]').getBoundingClientRect().top,bar:document.getElementById('bar').getBoundingClientRect().bottom,tip:document.querySelector('dialog[open] iframe').hasAttribute('title')}));
 ok(sy.top>=sy.bar,'Sync\'s popup sits under Desk\'s header: '+JSON.stringify(sy));
 ok(!sy.tip,'no tooltip on the popup');
 ok(!errs.length,'no errors: '+errs.join(' | '));
 await b.close();console.log(failures?failures+' FAILED':'ALL PASS');process.exit(failures?1:0);})().catch(e=>{console.error(e);process.exit(1)});
