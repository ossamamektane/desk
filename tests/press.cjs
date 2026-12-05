// Every tap shows where it landed (look.js press): a button turns black as it's pressed and stays so a moment, while
// its action runs at once (a pop-up still opens); a checkbox shows its new state before the page hears of it, a
// second tap meanwhile does nothing, a tap elsewhere delivers it first, and data-now acts at once. A button that moves
// its row (data-moves) is held the same way.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
const page='<!doctype html><html><head><script src="/look.js"></script></head><body><button id="b">Go</button> <button id="pop">Pop</button> <label><input type="checkbox" id="c"> Box</label> <input type="checkbox" id="n" data-now> <button id="m" data-moves>Pause</button><script>window.log=[];document.getElementById("b").addEventListener("click",()=>log.push("b"));document.getElementById("m").addEventListener("click",()=>log.push("m"));document.getElementById("pop").addEventListener("click",()=>{log.push(window.open("about:blank")?"opened":"blocked");});document.addEventListener("change",e=>log.push(e.target.id+":"+e.target.checked));</script></body></html>';
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:600,height:400}});
await c.route('https://desk.test/**',r=>{const u=new URL(r.request().url()).pathname;return u==='/press.html'?r.fulfill({body:page,contentType:'text/html'}):r.fulfill({path:path.join(root,u)});});
const p=await c.newPage();await p.goto('https://desk.test/press.html');
const log=()=>p.evaluate(()=>log.join(' '));const hit=(id)=>p.evaluate((id)=>document.getElementById(id).hasAttribute('data-hit'),id);
const bg=()=>p.evaluate(()=>getComputedStyle(document.getElementById('b')).backgroundColor);
const r=await p.locator('#b').boundingBox();await p.mouse.move(r.x+5,r.y+5);await p.mouse.down();
ok(await hit('b')&&await bg()==='rgb(0, 0, 0)','a button turns black as it is pressed');await p.mouse.up();
ok(await log()==='b','its action runs at once, not held back');ok(await hit('b'),'it stays black a moment after a quick tap');
await p.waitForTimeout(250);ok(!await hit('b')&&await bg()==='rgb(255, 255, 255)','then turns back');
const pop=c.waitForEvent('page',{timeout:2000}).then(async(w)=>{await w.close();return true;},()=>false);await p.click('#pop');ok(await pop&&/opened/.test(await log()),'a pop-up still opens from the tap');
await p.evaluate(()=>{log.length=0;});await p.click('#c');await p.waitForTimeout(100);
ok(await p.isChecked('#c')&&await log()==='','a tapped box shows its new state before the page hears of it');
await p.click('#c');await p.waitForTimeout(100);ok(await p.isChecked('#c'),'a second tap meanwhile does nothing');
await p.waitForTimeout(400);ok(await log()==='c:true','then the page hears of it, once');
await p.evaluate(()=>{log.length=0;});await p.click('#c');await p.click('#b');ok(await log()==='c:false b','a tap elsewhere delivers the box first');
await p.evaluate(()=>{log.length=0;});await p.click('#n');ok(await log()==='n:true','data-now: acts at once');
await p.evaluate(()=>{log.length=0;});await p.click('#m');await p.waitForTimeout(100);
ok(await log()===''&&await hit('m'),'a button that moves its row (data-moves) stays black a moment before it acts');
await p.click('#m');await p.waitForTimeout(450);ok(await log()==='m'&&!await hit('m'),'then acts, once (a second tap meanwhile does nothing)');
await p.evaluate(()=>{log.length=0;});await p.click('#m');await p.click('#b');ok(await log()==='m b','a tap elsewhere lets it act first');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
