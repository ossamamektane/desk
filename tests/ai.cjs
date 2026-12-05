// AI (ai.js): Sync > AI > Notes. Turn On shows a link to the worker's /mcp with a random key; only its SHA-256 is
// kept in Desk's settings (synced); Turn Off removes it. Without a worker it can't be turned on.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path'),crypto=require('crypto');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
const open=async(seed)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent/,r=>r.abort());await c.addInitScript(s=>{if(!sessionStorage.k){sessionStorage.k=1;for(const k in s)localStorage.setItem(k,s[k]);}},seed);
const p=await c.newPage();await p.goto('https://desk.test/#sync');await p.waitForTimeout(600);return p;};
let p=await open({});
ok(await p.isDisabled('#aiMake')&&/Needs the worker/.test(await p.locator('#aiHint').innerText()),'no worker: Turn On waits, says why');
p=await open({'shell-worker':'https://w.ossamamektane.workers.dev','shell-repo':'me/desk'});
ok(await p.isVisible('#aiHead')&&/Off/.test(await p.locator('#aiNote').innerText())&&await p.isHidden('#aiCopy'),'AI section: Notes · Off');
await p.click('#aiMake');await p.waitForTimeout(200);
const link=(await p.locator('#aiLink').innerText()).replace(/\s/g,''),saved=JSON.parse(await p.evaluate(()=>localStorage.getItem('shell-ai'))),k=(link.match(/\/mcp\/me\/desk\/([0-9a-f]{32})$/)||[])[1];
ok(link.startsWith('https://w.ossamamektane.workers.dev/mcp/me/desk/')&&k&&saved.hash===crypto.createHash('sha256').update(k).digest('hex')&&!JSON.stringify(saved).includes(k),'Turn On: the link, its key kept only as a hash: '+link);
ok(await p.isVisible('#aiCopy')&&await p.isVisible('#aiOff')&&await p.isHidden('#aiMake')&&/On/.test(await p.locator('#aiNote').innerText()),'Copy Link and Turn Off');
await p.evaluate(()=>localStorage.removeItem('shell-ai-key'));await p.reload();await p.waitForTimeout(500);
ok(await p.isHidden('#aiLinkRow')&&(await p.locator('#aiMake').innerText())==='New Link'&&/another device/.test(await p.locator('#aiHint').innerText()),'on another device: no link shown, New Link');
await p.click('#aiOff');await p.waitForTimeout(200);
ok(!JSON.parse(await p.evaluate(()=>localStorage.getItem('shell-ai'))).hash&&(await p.locator('#aiMake').innerText())==='Turn On','Turn Off: the hash is gone');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
