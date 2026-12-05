const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// Two marks, one meaning each: black with white text is what you picked (the current app and tab, the control whose popup is
// open: Add, Edit, or the item's More button); a dotted line is where you type (a focused field). No row is boxed.
(async()=>{let browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
let c=await browser.newContext({viewport:{width:1200,height:800},serviceWorkers:'block'});await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
let p=await c.newPage();p.setDefaultTimeout(7000);await p.goto('https://desk.test/#routine');await p.waitForTimeout(800);
const black=(l)=>l.evaluate(e=>{const box=e.matches('a')&&e.firstElementChild&&e.firstElementChild.tagName==='TABLE'?e.firstElementChild:e,s=getComputedStyle(box),t=getComputedStyle(e.querySelector('b')||e);return s.backgroundColor==='rgb(0, 0, 0)'&&t.color==='rgb(255, 255, 255)'});
const dotted=(l)=>l.evaluate(e=>{const box=e.matches('a')&&e.firstElementChild&&e.firstElementChild.tagName==='TABLE'?e.firstElementChild:e,s=getComputedStyle(box);return s.outlineStyle==='dotted'});
const tabs=async()=>p.evaluate(()=>[...document.querySelectorAll('#fixedTabs [data-tab]')].map(a=>{const t=a.querySelector('table');return a.dataset.tab+':'+t.getAttribute('bgcolor')+':'+t.getAttribute('border')+':'+Math.round(t.getBoundingClientRect().height)}).join(' '));
await p.locator('#fixedTabs [data-tab=tasks]').click();await p.waitForTimeout(300);const tab=p.locator('#fixedTabs [data-tab=tasks]');
ok(await black(tab),'the current tab: white on black');ok(!(await dotted(tab)),'a clicked tab has no dotted line');
const t=await tabs();ok(/tasks:#000000:null/.test(t)&&new Set(t.split(' ').map(x=>x.split(':')[3])).size===1,'no box, every tab the same height (nothing moves): '+t);
ok(await black(p.locator('#appLinks [data-app=routine]'))&&!(await black(p.locator('#appLinks [data-app=notes]'))),'the current app: white on black, the others not');
await p.locator('#appLinks [data-app=notes]').click();await p.waitForTimeout(600);const n=p.frameLocator('iframe[name=notes]');
const add=n.locator('#addNoteBtn');await add.click();await p.waitForTimeout(400);
ok(await black(add)&&await add.evaluate(b=>!document.querySelector('[data-picked]')),'Add Note stays black while its popup is open; no row is boxed');
await n.locator('dialog #noteBack').click();await p.waitForTimeout(300);ok(!(await black(add)),'closing the popup: Add Note is white again');
await p.locator('#appLinks [data-app=routine]').click();await p.waitForTimeout(500);await p.locator('#fixedTabs [data-tab=tasks]').click();const r=p.frameLocator('iframe[name=routine]');
let form;await r.locator('#addTask2').click();form=r.frameLocator('dialog iframe');await p.waitForTimeout(250);ok(await dotted(form.locator('[data-f=title]')),'a new task\'s title field is ready to type: the dotted line');await form.locator('[data-f=title]').fill('Read Notes');await form.locator('[data-f=wake]').check();await r.locator('dialog [data-modal-action="1"]').click();await p.waitForTimeout(400);
const more=r.locator('section:not([hidden]) [data-more]').first();await more.click();await r.locator('section:not([hidden]) tr[data-menu]:not([hidden]) button[value=edit]').click();await p.waitForTimeout(400);
ok(await black(more)&&await more.evaluate(b=>b.textContent==='More'&&!document.querySelector('tr[data-menu]:not([hidden])')),'Edit from More: the More row closes and More stays black');
await p.keyboard.press('Escape');await p.waitForTimeout(400);const more2=r.locator('section:not([hidden]) [data-more]').first();await more2.click();await p.waitForTimeout(200);
ok(await black(more2)&&(await more2.textContent())==='Close','an open More: black, reading Close');await more2.click();await p.waitForTimeout(200);ok(!(await black(more2)),'closed again: white');
// Pinching (a trackpad: a wheel with ctrl) never zooms Desk: not its page, its side with the QR code, nor a frame.
const pinch=async(f)=>f.evaluate(()=>{const e=new WheelEvent('wheel',{ctrlKey:true,deltaY:-10,bubbles:true,cancelable:true});document.body.dispatchEvent(e);return e.defaultPrevented});
ok(await pinch(p)&&await pinch(p.frame({name:'routine'})),'a pinch on Desk and inside an app is stopped');
await c.close();
c=await browser.newContext({viewport:{width:1200,height:800},serviceWorkers:'block'});await c.addInitScript(()=>localStorage.setItem('shops-data',JSON.stringify({app:'Shops',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[{id:'1',name:'aldoshoes.ma',notes:'',deletedAt:0,url:'https://aldoshoes.ma',category:'Clothing',favorite:true,modifiedAt:1},{id:'2',name:'bestbrandmaroc.com',notes:'',deletedAt:0,url:'https://bestbrandmaroc.com',category:'Clothing',modifiedAt:1}]})));
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
p=await c.newPage();p.setDefaultTimeout(7000);await p.goto('https://desk.test/#shops');await p.waitForTimeout(800);const s=p.frameLocator('iframe[name=shops]');
await s.locator('[data-category=Clothing]').first().click();await p.waitForTimeout(300);
const sm=s.locator('[data-shop-more="site:1"]');await sm.click();await p.waitForTimeout(200);ok(await black(sm),'Shops: an open More is black too');
await s.locator('tr[data-shop-menu]:not([hidden]) [data-favorite]').click();await p.waitForTimeout(300);
ok(await s.locator('tr[data-shop-menu]:not([hidden])').count()===0,'Shops: Unfavorite (a choice in More) closes More, as in Routine');
await c.close();await browser.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
