// Sync > TIME: hours as Routine's synced 24-Hour Time says, and a device whose own clock is off says so (checked
// against the worker's Date); Desk's name never turns black when tapped. Run: node tests/time-row.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(process.env.DESK_ROOT||path.join(__dirname,'..'));let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 for(const [h24,skewMin] of [[false,60],[true,0]]){
  const c=await b.newContext({viewport:{width:390,height:700},serviceWorkers:'block'});
  await c.addInitScript(([h24])=>{localStorage.setItem('shell-worker','https://w.test');localStorage.setItem('routine-data',JSON.stringify({items:[],wakes:{},settings:{hour24:h24}}));},[h24]);
  await c.route('https://w.test/**',r=>r.fulfill({body:'ok',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Date',Date:new Date(Date.now()-skewMin*6e4).toUTCString()}}));
  await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
  await c.route(/^(?!https:\/\/(desk|w)\.test\/).*/,r=>r.abort());
  const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#sync');await p.waitForTimeout(1500);
  const t=await p.locator('#zoneNote').textContent();
  ok(h24?!/AM|PM/.test(t):/AM|PM/.test(t),(h24?'24-Hour Time on':'off')+': the time row follows it: '+t);
  ok(skewMin?/clock is 1 h ahead/.test(t):!/clock/.test(t),(skewMin?'a clock an hour ahead is named':'a right clock says nothing')+': '+t);
  const home=p.locator('#deskHome'),bx=await home.boundingBox();await p.mouse.move(bx.x+bx.width/2,bx.y+bx.height/2);await p.mouse.down();
  ok(!(await home.getAttribute('data-hit')),'Desk\'s name is not painted black when pressed');await p.mouse.up();
  ok(!errs.length,'no JS errors: '+errs.join(' | '));await c.close();}
 console.log(failures?failures+' FAILED':'ALL PASSED');await b.close();process.exit(failures?1:0);})().catch(e=>{console.log('CRASH',e.stack);process.exit(1)});
