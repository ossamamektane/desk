// Live (shell.js, worker.js /live): while Desk is open and showing it keeps one connection to the worker; when a file
// is saved on another device, the app it belongs to syncs at once. Hidden, the connection closes; back, every app syncs.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
await c.addInitScript(()=>{localStorage.setItem('shell-worker','https://w.ossamamektane.workers.dev');localStorage.setItem('shell-repo','ossamamektane/desk');
  if(window===window.top){window.__socks=[];window.WebSocket=class{constructor(u){this.url=u;this.sent=[];this.closed=false;__socks.push(this);setTimeout(()=>this.onopen&&this.onopen(),10);}send(m){this.sent.push(m);}close(){this.closed=true;}};}
  else addEventListener('message',e=>{if(e.data&&e.data.shell==='sync-now')window.top.__heard=(window.top.__heard||[]).concat(window.name);});});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#routine');await p.waitForTimeout(2500);
const socks=await p.evaluate(()=>__socks.map(s=>s.url));ok(socks.length===1&&socks[0]==='wss://w.ossamamektane.workers.dev/live?repo=ossamamektane%2Fdesk','one connection to the worker, for this repository');
await p.evaluate(()=>{window.__heard=[];__socks[0].onmessage({data:JSON.stringify({file:'apps/routine/data.json'})});});await p.waitForTimeout(200);
ok(JSON.stringify(await p.evaluate(()=>__heard))==='["routine"]','a Routine save elsewhere: Routine syncs now, only it');
await p.evaluate(()=>{window.__heard=[];Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
ok(await p.evaluate(()=>__socks[0].closed),'hidden: the connection closes');
await p.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'));});await p.waitForTimeout(200);
ok(await p.evaluate(()=>__socks.length===2&&!__socks[1].closed),'back: connected again');
ok((await p.evaluate(()=>__heard)).includes('routine'),'back: the apps sync at once');
await p.evaluate(()=>{window.__heard=[];__socks[1].onclose();});await p.waitForTimeout(1300);ok(await p.evaluate(()=>__socks.length===3),'dropped: connects again by itself');
ok((await p.evaluate(()=>__heard)).includes('routine'),'reconnected: loaded apps catch up on missed changes');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
