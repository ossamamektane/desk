// Nothing is wider than a phone's screen (look.js: long addresses and words break, fields narrow; the bar's links
// wrap): Sync with AI on (its long link) and every app's add popup, on a small phone and with bigger text (130%).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
const wide=f=>f.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
for(const [w,Z] of [[320,1],[390,1],[360,1.3]]){const c=await b.newContext({viewport:{width:w,height:640},isMobile:true,hasTouch:true,serviceWorkers:'block'});
await c.addInitScript(()=>{localStorage.setItem('shell-worker','https://desk.ossamamektane.workers.dev');localStorage.setItem('shell-repo','ossamamektane/desk');});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';
  if(f.endsWith('look.js'))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8').replace(/font-size:(\d+)px/g,(m,n)=>'font-size:'+Math.round(n*Z)+'px')});
  return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage(),at=w+'px'+(Z>1?', bigger text':'');await p.goto('https://desk.test/#sync');await p.waitForTimeout(2500);
await p.evaluate(()=>{const $=i=>document.getElementById(i);$('aiLinkRow').hidden=false;$('aiLink').textContent='https://desk.ossamamektane.workers.dev/ai';$('aiCopy').hidden=false;$('aiOff').hidden=false;$('aiMake').hidden=true;dispatchEvent(new Event('resize'));});
ok(await wide(p.mainFrame())<=0,'Sync with AI on fits ('+at+')');
ok(await p.evaluate(()=>{const b=[...document.querySelectorAll('#appLinks a>table')].map(x=>x.getBoundingClientRect());return b.every((r,i)=>b.every((q,j)=>i===j||Math.abs(r.top-q.top)<1||r.bottom<=q.top-2||q.bottom<=r.top-2));}),'the bar\'s rows never touch ('+at+')');
ok(await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent).map(x=>x.getBoundingClientRect());return b.every((r,i)=>b.every((q,j)=>i===j||r.bottom<=q.top-2||q.bottom<=r.top-2||r.right<=q.left||q.right<=r.left));}),'no two buttons touch ('+at+')');
if(Z===1&&w>=360)ok(await p.evaluate(()=>{const a=document.getElementById('aiCopy').getBoundingClientRect(),b=document.getElementById('aiOff').getBoundingClientRect();return a.top===b.top;}),'its buttons side by side when there is room');
for(const a of ['notes','aims','belongings','shops']){await p.goto('https://desk.test/#'+a);await p.waitForTimeout(1500);const f=p.frame({name:a});
  await f.click('button:visible >> nth=0');await p.waitForTimeout(600);let m=0;for(const fr of p.frames())m=Math.max(m,await wide(fr));ok(m<=0,a+"'s popup fits ("+at+')');}
await c.close();}
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
