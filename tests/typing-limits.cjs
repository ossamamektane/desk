// Shared controls (look.js), in every app: a number box never shows more than its max, even while typing ("Every
// 31 Hours" can't be), and goes up to its min once left; a second tap on an open menu (its arrow too) closes it,
// and a resize (the keyboard going away as it's tapped) moves it along instead of closing it.
// Run: node tests/typing-limits.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{for(const touch of [false,true]){const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC',hasTouch:touch,isMobile:touch});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
 const r=p.frame({name:'routine'});await r.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(1500);
 const f=p.frameLocator('iframe[name=routine]').frameLocator('dialog iframe'),tag=touch?' (touch)':' (mouse)';
 const rep=f.locator('[data-f=taskRepeat]'),listOpen=()=>p.frame({name:'routine'}).evaluate(()=>!!document.getElementById('deskList'));
 const tap=async()=>{const bx=await rep.boundingBox(),at={position:{x:bx.width-8,y:bx.height/2}};if(touch)await rep.tap(at);else await rep.click(at);await p.waitForTimeout(250);};
 await tap();ok(await listOpen(),'a tap on Repeat\'s arrow opens its menu'+tag);
 await tap();ok(!await listOpen(),'another tap on it closes the menu, nothing picked'+tag);
 await tap();ok(await listOpen(),'and a third opens it again'+tag);
 await p.setViewportSize({width:390,height:700});await p.waitForTimeout(250);ok(await listOpen(),'it stays open when the window resizes (the keyboard going away)'+tag);
 await p.keyboard.press('Escape');await p.waitForTimeout(200);
 await rep.evaluate(s=>{s.value='hour';s.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(400);
 const every=f.locator('[data-f=every]');await every.click();await every.press('Control+a');await every.pressSequentially('31');
 ok(await every.inputValue()==='12','typing 31 in Every (up to 12 Hours) shows 12 at once'+tag);
 await f.locator('[data-f=title]').click();await p.waitForTimeout(300);
 const st=await r.evaluate(()=>({every:editor.draft.schedule.every,sum:document.querySelector('dialog iframe').contentDocument.getElementById('sumLine').textContent}));
 ok(st.every===12&&/12 hours/.test(st.sum),'and the task is every 12 hours: '+JSON.stringify(st));
 await every.click();await every.press('Control+a');await every.pressSequentially('0');ok(await every.inputValue()==='0','under the min is left alone while typing'+tag);
 await f.locator('[data-f=title]').click();await p.waitForTimeout(300);
 ok(await every.inputValue()==='1'&&await r.evaluate(()=>editor.draft.schedule.every)===1,'and goes up to 1 once left'+tag);
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();}
 process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
