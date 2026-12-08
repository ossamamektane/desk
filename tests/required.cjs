// Every required field says so (look.js adds " *" to the label of a `required` control, and takes it off), and
// Sync › AI says what it's for, naming the apps from apps.js (a renamed or new app shows up by itself).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');
let n=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)n++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('https://desk.test/#sync');await p.waitForTimeout(1500);
const ai=await p.evaluate(()=>({text:document.getElementById('aiPurpose').textContent,names:APPS.map(a=>a.name||a.path.split('/').filter(Boolean).pop().replace(/^./,x=>x.toUpperCase()))}));
ok(ai.names.length>1&&ai.names.every(x=>ai.text.includes(x)),'AI says what it is for, with every app by name ('+ai.text+')');
const star=await p.evaluate(async()=>{const d=document.createElement('div');d.innerHTML='<label for="rq">Name</label><input id="rq" required><label>Date<br><input type="date" id="rd"></label>';document.body.appendChild(d);await new Promise(r=>setTimeout(r,50));const a=d.textContent;document.getElementById('rq').required=false;document.getElementById('rd').required=true;await new Promise(r=>setTimeout(r,50));const b=[...d.querySelectorAll('label')].map(l=>l.innerText.split('\n')[0]);d.remove();return {a,b};});
ok(star.a.startsWith('Name *'),'a required field gets " *" ('+star.a+')');
ok(star.b[0]==='Name'&&star.b[1]==='Date *','and loses it when no longer required; a label holding its field gets it before the break ('+star.b.join(' | ')+')');
await p.goto('https://desk.test/#routine');await p.waitForTimeout(2500);const r=p.frame({name:'routine'});
await r.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(500);
const labels=await r.evaluate(()=>[...(DeskModal.document||document).querySelectorAll('label')].map(l=>l.innerText.split('\n')[0].trim()));
ok(labels.includes('Title *')&&labels.includes('Start Date')&&labels.includes('Time')&&!labels.some(l=>/^(Start Date|Time) \*/.test(l)),'Routine task: only what is still needed says * (Title; Start Date and Time are filled) ('+labels.join(' | ')+')');
// A tap on the greyed-out Add points at what it waits for: the field, focused, with Desk's bubble (never the browser's).
const tapAdd=async()=>{const bx=await r.locator('dialog [data-modal-action]',{hasText:/^Add$/}).last().boundingBox();await p.mouse.click(bx.x+bx.width/2,bx.y+bx.height/2);await p.waitForTimeout(300);return r.evaluate(()=>{const d=DeskModal.document||document,a=d.activeElement;const t=d.getElementById('deskTell');return (a.dataset.f||a.id||'')+'|'+(t?t.textContent:'');});};
let at=await tapAdd();ok(/^title\|./.test(at),'tapping the greyed-out Add: the Title, focused, saying it ('+at+')');
await r.evaluate(()=>{const d=DeskModal.document||document,t=d.querySelector('[data-f=title]');t.value='Walk';t.dispatchEvent(new Event('input',{bubbles:true}));});await p.waitForTimeout(200);
const now=await r.evaluate(()=>[...(DeskModal.document||document).querySelectorAll('label')].map(l=>l.innerText.split('\n')[0].trim()));
ok(now.includes('Title')&&!now.includes('Title *'),'typed: its * goes');
ok(!await r.evaluate(()=>!!(DeskModal.document||document).getElementById('deskTell')),'and typing takes the bubble away');
const own=await r.evaluate(()=>{const d=DeskModal.document||document,t=d.querySelector('[data-f=title]');let shown=null;t.addEventListener('invalid',e=>{shown=e.defaultPrevented},{once:true});t.value='';t.reportValidity();const b=d.getElementById('deskTell');return {prevented:shown,text:b&&b.textContent};});
ok(own.prevented===true&&own.text==='Fill this in.','a page\'s reportValidity shows Desk\'s bubble, not the browser\'s ('+JSON.stringify(own)+')');
await r.evaluate(()=>{const d=DeskModal.document||document,t=d.querySelector('[data-f=title]');t.value='Walk';t.dispatchEvent(new Event('input',{bubbles:true}));});await p.waitForTimeout(200);
// A choice with no one field (Time: After I Wake Up or set times) says * in its name while empty, and Add points at its box.
await r.frameLocator('dialog iframe').locator('[data-f=wake]').click();await p.waitForTimeout(900); // a box's change is held a moment (look.js)
ok(await r.evaluate(()=>/Time \*/.test((DeskModal.document||document).getElementById('editorBody').innerText)),'no time: Time *');
at=await tapAdd();ok(at==='wake|Check this, or add a time.','tapping Add: After I Wake Up, saying what to do ('+at+')');
ok(!errs.length,'no errors '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
