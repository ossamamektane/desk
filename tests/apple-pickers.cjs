// iPhone and iPad (look.js, APPLE): a menu that gets focus opens Apple's own picker there, so Desk's menu never
// focuses one, and one focused anyway (its label, the keyboard's arrows, the page) lets go at once. Elsewhere a
// tapped menu takes focus (the keyboard goes on from it). Run: node tests/apple-pickers.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{for(const apple of [true,false]){const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC',hasTouch:true,isMobile:true});
 if(apple)await c.addInitScript(()=>{Object.defineProperty(Navigator.prototype,'platform',{get:()=>'iPhone'});Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:()=>5});});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
 const r=p.frame({name:'routine'});await r.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(1500);
 const tag=apple?' (iPhone)':' (Android)',f=p.frameLocator('iframe[name=routine]').frameLocator('dialog iframe'),rep=f.locator('[data-f=taskRepeat]');
 const inner=()=>r.evaluate(()=>document.querySelector('dialog iframe').contentDocument),focused=()=>r.evaluate(()=>{const d=document.querySelector('dialog iframe').contentDocument;return d.activeElement&&d.activeElement.getAttribute('data-f')});
 const listOpen=()=>r.evaluate(()=>!!document.getElementById('deskList'));
 await rep.tap();await p.waitForTimeout(250);ok(await listOpen(),'a tap on Repeat opens Desk\'s menu'+tag);
 ok(apple?await focused()!=='taskRepeat':await focused()==='taskRepeat',apple?'and Repeat isn\'t focused (no Apple picker)'+tag:'and Repeat is focused (the keyboard goes on from it)'+tag);
 const want=await r.evaluate(()=>{const o=[...document.querySelectorAll('#deskList [role=option]')].find(x=>x.getAttribute('aria-selected')!=='true'&&x.getAttribute('aria-disabled')!=='true');return o&&o.textContent});
 await p.frame({name:'routine'}).locator('#deskList [role=option]',{hasText:want}).first().tap();await p.waitForTimeout(300);
 const st=await r.evaluate(()=>{const s=document.querySelector('dialog iframe').contentDocument.querySelector('[data-f=taskRepeat]');return {text:s.options[s.selectedIndex].text}});
 ok(st.text===want&&!await listOpen(),'picking '+want+' sets it and closes the menu'+tag);
 if(apple)ok(await focused()!=='taskRepeat','still not focused after picking'+tag);
 await r.evaluate(()=>document.querySelector('dialog iframe').contentDocument.querySelector('[data-f=taskRepeat]').focus());await p.waitForTimeout(100);
 ok(apple?await focused()!=='taskRepeat':await focused()==='taskRepeat',apple?'focused by the page, it lets go at once'+tag:'the page can focus it'+tag);
 ok(!await listOpen(),'and no menu opens by itself'+tag);
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();}
 process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
