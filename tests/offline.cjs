// No internet: apps that can't load say so (not a blank page), the offline notice shows, and they
// open by themselves when the connection is back. Links to other sites explain why they don't open.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;function ok(v,m){console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;}
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
for(const width of [320,1200]){
 const c=await b.newContext({viewport:{width,height:800},serviceWorkers:'block'});let net=true;
 await c.route('https://desk.test/**',r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(f.endsWith('/'))f+='index.html';
  if(!net&&u.pathname.startsWith('/apps/'))return r.abort('internetdisconnected');
  return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('https://desk.test/#apps');net=false;await c.setOffline(true);
 await p.evaluate(()=>{location.hash='#shops'});await p.waitForTimeout(1200);
 const state=await p.locator('#appState').innerText().catch(()=>'');
 ok(await p.locator('#appState').isVisible() && /No Internet Connection/.test(state) && /Shops will open/.test(state),width+' offline app says so: '+JSON.stringify(state));
 ok(await p.locator('#deskOffline').isHidden(),width+' offline notice not repeated over the app message');
 ok(await p.locator('iframe[name=shops]').isHidden(),width+' no blank frame');
 ok(await p.locator('#appState button').innerText().then(t=>/Try Again/.test(t)),width+' Try Again offered');
 ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' no overflow');
 if(width===320)await p.screenshot({path:'/tmp/offline-app.png'});
 net=true;await c.setOffline(false);await p.waitForTimeout(1500);
 ok(await p.locator('#appState').isHidden() && await p.locator('iframe[name=shops]').isVisible(),width+' opens by itself when back online');
 ok(await p.locator('#deskOffline').isHidden(),width+' notice gone when online');
 // A loaded app keeps working offline; external links explain instead of failing.
 await c.setOffline(true);await p.waitForTimeout(300);ok(await p.locator('#deskOffline').isVisible(),width+' offline notice shown in a loaded app');
 const fr=p.frameLocator('iframe[name=shops]');
 await fr.locator('[data-add-site]').click();await p.waitForTimeout(200);
 ok(await p.locator('iframe[name=shops]').isVisible(),width+' loaded app still usable offline');
 await p.keyboard.press('Escape');
 await p.evaluate(()=>{const d=document.querySelector('iframe[name=shops]').contentDocument;const a=d.createElement('a');a.href='https://example.com';a.textContent='x';a.id='ext';d.body.appendChild(a);});
 await fr.locator('#ext').click();await p.waitForTimeout(200);
 const msg=await (async()=>{for(const f of [p.mainFrame(),p.frame({name:'shops'})]){const d=f.locator('#deskAsk');if(await d.count()){const t=await d.innerText();await d.locator('button',{hasText:'OK'}).click();return t;}}return '';})();
 ok(/No Internet Connection/.test(msg),width+' external link explains offline, in Desk\'s own box: '+JSON.stringify(msg));
 ok(!errors.length,width+' no JS errors '+errors.join(';'));await c.close();}
await b.close();if(failures)process.exit(1)})().catch(e=>{console.error(e);process.exit(1)});
