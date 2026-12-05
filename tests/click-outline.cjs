const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// Where you clicked: the tab, app link, button or field gets the dotted line a focused field has (data-hit) until you click elsewhere.
// A popup opened from a button outside a list's rows (Add Note, Add, Add Task) keeps the dotted line on it, not a black box on its heading.
(async()=>{let browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
let c=await browser.newContext({viewport:{width:1200,height:800},serviceWorkers:'block'});await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
let p=await c.newPage();p.setDefaultTimeout(7000);await p.goto('https://desk.test/#routine');await p.waitForTimeout(800);
const dotted=(l)=>l.evaluate(e=>{const s=getComputedStyle(e.matches('a')&&e.firstElementChild&&e.firstElementChild.tagName==='TABLE'?e.firstElementChild:e);return s.outlineStyle==='dotted'&&s.outlineWidth==='1px'&&s.outlineColor==='rgb(0, 0, 0)'});
const tab=p.locator('#fixedTabs [data-tab=tasks]');await tab.click();ok(await dotted(tab),'a clicked tab gets the dotted line');
const app=p.locator('#appLinks [data-app=notes]');await app.click();await p.waitForTimeout(600);ok(await dotted(app)&&await p.locator('[data-hit]').count()===1,'a clicked app link gets it, and the tab before loses it');
const n=p.frameLocator('iframe[name=notes]');{const fb=await p.locator('iframe[name=notes]').boundingBox();await p.mouse.click(fb.x+fb.width/2,fb.y+fb.height-20);}await p.waitForTimeout(200);ok(!(await dotted(app)),'a click in the app clears it from the bar');
const add=n.locator('#addNoteBtn');await add.click();await p.waitForTimeout(400);
ok(await add.evaluate(b=>b.hasAttribute('data-from')&&!b.closest('tr').hasAttribute('data-picked')),'Add Note: its heading is not boxed, the button keeps the dotted line');
ok(await dotted(add),'Add Note looks dotted while its popup is open');
await n.frameLocator('dialog iframe').locator('#noteTitle').click();ok(await dotted(add),'typing in the popup keeps Add Note dotted');
await n.locator('dialog #noteBack').click();await p.waitForTimeout(300);ok(await add.evaluate(b=>!b.hasAttribute('data-from')),'closing the popup clears it');
await p.locator('#appLinks [data-app=routine]').click();await p.waitForTimeout(500);await p.locator('#fixedTabs [data-tab=tasks]').click();const r=p.frameLocator('iframe[name=routine]');const at=r.locator('#addTask2');await at.click();await p.waitForTimeout(400);
ok(await at.evaluate(b=>b.hasAttribute('data-from')),'Add Task keeps the dotted line while its popup is open');
let form=r.frameLocator('dialog iframe');await form.locator('[data-f=title]').fill('Read Notes');await form.locator('[data-f=wake]').check();await r.locator('dialog [data-modal-action="1"]').click();await p.waitForTimeout(400);
ok(await at.evaluate(b=>!b.hasAttribute('data-from')),'saving closes the popup and clears it');
const more=r.locator('section:not([hidden]) [data-more]').first();await more.click();await r.locator('section:not([hidden]) tr[data-menu]:not([hidden]) button[value=edit]').click();await p.waitForTimeout(400);
ok(await more.evaluate(b=>b.hasAttribute('data-from')&&b.textContent==='More'&&!document.querySelector('[data-picked]')&&!document.querySelector('tr[data-menu]:not([hidden])')),'Edit from More: the More row closes, More keeps the dotted line, no row is boxed');
await r.locator('dialog [data-modal-action]').first().click().catch(()=>{});
await p.locator('#appLinks [data-app=belongings]').click();await p.waitForTimeout(600);const b=p.frameLocator('iframe[name=belongings]').locator('#add');if(await b.count()){await b.click();await p.waitForTimeout(400);ok(await b.evaluate(x=>x.hasAttribute('data-from')&&!(x.closest('tr')||document.body).hasAttribute('data-picked')),'Add (Belongings): dotted, no boxed heading');}
await c.close();await browser.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
