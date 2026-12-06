// Sync > TIME (zone.js): Casablanca to start, on a phone set to New York; it fits a small phone; picking another zone
// reloads Desk and every app uses it, and it's kept to follow you (shell-zone, synced by keys.js).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:320,height:700},isMobile:true,timezoneId:'America/New_York',serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('https://desk.test/#sync');await p.waitForTimeout(2500);
const a=await p.evaluate(()=>({zone:Date.deskZone,value:document.getElementById('zone').value,text:document.getElementById('zone').selectedOptions[0].textContent,many:document.getElementById('zone').options.length>100,wide:document.documentElement.scrollWidth-document.documentElement.clientWidth}));
ok(a.zone==='Africa/Casablanca'&&a.value===a.zone&&a.text==='Casablanca'&&a.many,'Casablanca to start, every zone to pick');ok(a.wide<=0,'fits a small phone');
await p.evaluate(()=>{const z=document.getElementById('zone');z.value='Asia/Tokyo';z.dispatchEvent(new Event('change'));});await p.waitForTimeout(3000);
const t=await p.evaluate(()=>[Date.deskZone,document.getElementById('zone').value,JSON.parse(localStorage.getItem('shell-zone')).zone,new Date(Date.UTC(2026,0,1)).getHours()]);
ok(t.join()==='Asia/Tokyo,Asia/Tokyo,Asia/Tokyo,9','picked zone is used after the reload, and kept');
const f=p.frames().find(x=>x.name()==='routine');ok(!!f&&(await f.evaluate(()=>Date.deskZone))==='Asia/Tokyo','the apps use it too');
ok(!errors.length,'no JS errors '+errors.join());await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);})();
