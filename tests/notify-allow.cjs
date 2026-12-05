// Routine's Allow (notifications): asked from Desk's own page (browsers don't show the question inside a frame);
// when the browser doesn't ask (blocked, dismissed), it says where to allow it instead of doing nothing.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#routine');await p.waitForTimeout(1200);
await p.evaluate(()=>{window.asked=0;window.Notification.requestPermission=function(cb){window.asked++;return Promise.resolve('default');};});
const f=p.frame({name:'routine'});const r=await f.evaluate(()=>{const a=document.getElementById('allow');return !!a;});
await f.evaluate(()=>document.getElementById('allow').click());await p.waitForTimeout(300);
ok(r&&await p.evaluate(()=>window.asked)===1,'Allow asks from Desk\'s own page');
ok(/didn't ask/.test(await f.evaluate(()=>document.getElementById('notifyText').textContent)),'not asked: says where to allow it');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
