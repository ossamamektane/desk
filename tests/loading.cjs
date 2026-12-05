// Loading (index.html, shell.js reveal): until Desk's parts are in (its font, the open app's page and tabs), only
// "Loading…" shows; then the whole page at once. A slow app page: Loading… stays, never a half-drawn page.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
let hold=true;
await c.route('https://desk.test/**',async r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(f.endsWith('/'))f+='index.html';
  if(u.pathname.startsWith('/apps/routine/')&&f.endsWith('index.html'))while(hold)await new Promise(x=>setTimeout(x,50));
  return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#routine',{waitUntil:'domcontentloaded'});await p.waitForTimeout(1500);
const seen=()=>p.evaluate(()=>({loading:document.documentElement.classList.contains('deskLoading'),bar:getComputedStyle(document.getElementById('bar')).visibility,text:getComputedStyle(document.getElementById('deskLoading')).display}));
let s=await seen();ok(s.loading&&s.bar==='hidden'&&s.text==='block','the app page not in yet: only Loading…');
hold=false;await p.waitForTimeout(2500);s=await seen();
ok(!s.loading&&s.bar==='visible'&&s.text==='none','all in: the page, all at once');
ok(await p.frame({name:'routine'}).evaluate(()=>!!document.querySelector('[data-tab]')),'with its tabs');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
