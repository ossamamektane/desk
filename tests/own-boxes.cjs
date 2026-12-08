// Desk's own boxes, never the browser's alert() or confirm() (look.js DeskLook.confirm / DeskLook.alert): a popup
// with the text, a line, then Cancel and OK (or only OK). Cancel and Escape keep things as they were; OK goes on,
// inside the tap. No browser dialog ever opens. Run: node tests/own-boxes.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block',timezoneId:'UTC'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage();const errs=[],native=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{native.push(d.type()+': '+d.message());d.dismiss();});
 await p.goto('https://desk.test/#notes');await p.waitForTimeout(1500);
 const nt=p.frameLocator('iframe[name=notes]');await nt.locator('#addNoteBtn').click();await p.waitForTimeout(400);
 await nt.frameLocator('dialog iframe').frameLocator('#noteFrame').locator('body').fill('Half a thought');await p.waitForTimeout(200);
 // Leaving the app with unsaved writing: Desk's box over Desk, in its words.
 await p.locator('[data-app=notes]').dispatchEvent('click');await p.waitForTimeout(200);
 const box=p.locator('#deskAsk');
 const seen=await box.evaluate(d=>({open:d.open,modal:d.matches(':modal'),text:d.querySelector('td').innerText,buttons:[...d.querySelectorAll('button')].map(x=>x.textContent)})).catch(()=>null);
 ok(seen&&seen.open&&seen.modal&&seen.text==='Discard unsaved changes?'&&seen.buttons.join()==='Cancel,OK','leaving with unsaved writing: Desk\'s box, "Discard unsaved changes?", Cancel and OK: '+JSON.stringify(seen));
 await p.screenshot({path:'/tmp/own-box.png'});
 await box.locator('button',{hasText:'Cancel'}).click();await p.waitForTimeout(200);
 ok(!await box.count()&&await nt.locator('dialog').isVisible(),'Cancel: the box goes, the note stays open');
 await p.locator('[data-app=notes]').dispatchEvent('click');await p.waitForTimeout(200);await p.keyboard.press('Escape');await p.waitForTimeout(200);
 ok(!await box.count()&&await nt.locator('dialog').isVisible(),'Escape is Cancel');
 await p.locator('[data-app=notes]').dispatchEvent('click');await p.waitForTimeout(200);await box.locator('button',{hasText:'OK'}).click();await p.waitForTimeout(400);
 ok(!await box.count()&&!await nt.locator('dialog').isVisible()&&!(await nt.locator('#tab-library').innerText()).includes('Half a thought'),'OK: the note goes, back to the Library');
 // A message with only OK, lines kept (a frame's own box, over its app).
 const r=p.frame({name:'notes'});await r.evaluate(()=>DeskLook.alert('One\nTwo'));await p.waitForTimeout(100);
 const al=await r.evaluate(()=>{const d=document.getElementById('deskAsk');return d&&{lines:d.querySelector('td').innerText,buttons:[...d.querySelectorAll('button')].map(x=>x.textContent).join()}});
 ok(al&&al.lines==='One\nTwo'&&al.buttons==='OK','a message: its lines, then only OK: '+JSON.stringify(al));
 await r.locator('#deskAsk button').click();await p.waitForTimeout(100);ok(!await r.locator('#deskAsk').count(),'OK closes it');
 ok(!native.length,'no browser dialog ever: '+native.join('; '));
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
