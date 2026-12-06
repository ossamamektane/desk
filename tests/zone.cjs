// Sync > TIME (zone.js): Casablanca, Morocco to start, on a phone set to New York; it fits a small phone; Change opens
// a list like the iPhone's (city, country, the time there), searched by city or country; tapping one
// reloads Desk and every app uses it, and it's kept to follow you (shell-zone, synced by keys.js).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:320,height:700},isMobile:true,timezoneId:'America/New_York',serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('https://desk.test/#sync');await p.waitForTimeout(2500);
const a=await p.evaluate(()=>({zone:Date.deskZone,name:document.getElementById('zoneName').textContent,wide:document.documentElement.scrollWidth-document.documentElement.clientWidth}));
ok(a.zone==='Africa/Casablanca'&&a.name==='· Casablanca, Morocco','Casablanca, Morocco to start');ok(a.wide<=0,'fits a small phone');
await p.click('#zoneChange');await p.waitForTimeout(300);
const l=await p.evaluate(()=>{const g=DeskModal.get,rows=[...g('zoneList').querySelectorAll('[data-zone]')];const s=g('zoneSearch');s.value='japan';s.dispatchEvent(new Event('input',{bubbles:true}));const found=[...g('zoneList').querySelectorAll('[data-zone]')].map(x=>x.textContent);return {many:rows.length>300,cas:rows.some(x=>x.textContent==='Casablanca, Morocco'&&x.querySelector('b')),found,time:/\d\d:\d\d/.test(g('zoneList').textContent),wide:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
ok(l.many&&l.cas,'every zone as city, country; the one in use in bold');ok(l.found.join()==='Tokyo, Japan'&&l.time,'search by country, each with its time');ok(l.wide<=0,'the list fits a small phone');
await p.evaluate(()=>DeskModal.get('zoneList').querySelector('[data-zone="Asia/Tokyo"]').click());await p.waitForTimeout(3000);
const t=await p.evaluate(()=>[Date.deskZone,document.getElementById('zoneName').textContent,JSON.parse(localStorage.getItem('shell-zone')).zone,new Date(Date.UTC(2026,0,1)).getHours()]);
ok(t.join()==='Asia/Tokyo,· Tokyo, Japan,Asia/Tokyo,9','picked zone is used after the reload, and kept');
const f=p.frames().find(x=>x.name()==='routine');ok(!!f&&(await f.evaluate(()=>Date.deskZone))==='Asia/Tokyo','the apps use it too');
ok(!errors.length,'no JS errors '+errors.join());await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);})();
