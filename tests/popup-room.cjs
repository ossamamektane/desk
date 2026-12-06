// Every popup stays inside Desk's column and centered on it: on a wide screen (the column right of the middle),
// a laptop and a phone; Sync's popups (Passcode, Time Zone) and an app's (Shops's New Folder). Escape closes a
// popup on Sync without leaving Sync.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
const inside=(d,b)=>d[0]>=b[0]-0.5&&d[1]<=b[1]+0.5&&Math.abs((d[0]+d[1])/2-(b[0]+b[1])/2)<2;
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
for(const [W,H] of [[2000,1030],[1100,800],[390,800]]){const c=await b.newContext({viewport:{width:W,height:H},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#sync');await p.waitForTimeout(2500);
const box=await p.evaluate(()=>{const r=document.getElementById('deskBox').getBoundingClientRect();return [r.left,r.right];});
for(const id of ['passcodeSet','zoneChange']){await p.click('#'+id);await p.waitForTimeout(400);
 const d=await p.evaluate(()=>{const r=document.querySelector('dialog[open]').getBoundingClientRect();return [r.left,r.right];});
 ok(inside(d,box),W+'px: '+id+' popup inside the column, centered');
 await p.keyboard.press('Escape');await p.waitForTimeout(300);ok(await p.evaluate(()=>!document.querySelector('dialog[open]')&&!document.getElementById('syncView').hidden),W+'px: Escape closes it, Sync stays');}
await p.click('#appLinks a[data-app=shops]');await p.waitForTimeout(1500);const f=p.frames().find(x=>x.name()==='shops');await f.click('[data-add-folder]');await p.waitForTimeout(400);
const fr=await p.evaluate(()=>{const r=document.querySelector('iframe[name=shops]').getBoundingClientRect();return r.left;});
const d=await f.evaluate(()=>{const r=document.querySelector('dialog[open]').getBoundingClientRect();return [r.left,r.right];});
ok(inside(d.map(x=>x+fr),box),W+'px: an app\'s popup inside the column, centered');await c.close();}
await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);})();
