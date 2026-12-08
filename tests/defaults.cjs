const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// What a popup starts with, the same in every app: a new item's first field is ready to type (dotted); editing an item
// focuses nothing. Add/Save is available only once the required fields (*) are filled in. A note's writing area has
// no dotted line, and every line of a note gets the same space, however the browser nested them.
(async()=>{let browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
let c=await browser.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
let p=await c.newPage();p.setDefaultTimeout(7000);await p.goto('https://desk.test/#belongings');await p.waitForTimeout(900);
const save=(a)=>a.locator('dialog [data-modal-action]').last();
for(const app of ['belongings','aims','shops']){
  await p.locator('[data-app='+app+']').click();await p.waitForTimeout(600);const a=p.frameLocator('iframe[name='+app+']'),fr=p.frames().find(f=>f.name()===app);
  await (app==='shops'?a.locator('#list button:visible',{hasText:'Add Site'}):a.locator('#add')).click();await p.waitForTimeout(300);const form=a.frameLocator('dialog iframe');
  const add=a.locator('dialog button',{hasText:/^Add$/});
  ok(await add.isDisabled(),app+': Add is unavailable before anything is written');
  const first=app==='shops'?'#url':'#name';ok(await form.locator(first).evaluate(e=>e===document.activeElement),app+': the new item\'s first field is ready to type');
  if(app==='shops'){await form.locator('#url').fill('shop.example');const cat=await form.locator('#category').evaluate(s=>s.value);if(await form.locator('#categoryNew').isVisible())await form.locator('#categoryNew').fill('Clothing');}
  else await form.locator('#name').fill('Thing');
  if(app!=='shops'){ok(await add.isDisabled(),app+': still unavailable without the estimated cost (*)');await form.locator('#costMin').fill('10');}
  if(app==='aims'){await p.waitForTimeout(150);ok(await add.isDisabled(),'aims: still unavailable without the estimated time (*)');await form.locator('#timeMin').fill('2');}
  await p.waitForTimeout(150);ok(await add.isEnabled(),app+': Add is available once the required fields are filled');
  await add.click();await p.waitForTimeout(400);
  if(app==='shops'){const folder=a.locator('[data-category=Clothing][role=link]');if(await folder.count())await folder.first().click();await p.waitForTimeout(300);}
  const edit=a.locator('#list [data-edit]').first();
  await a.locator('#list [data-edit]:visible').first().click();await p.waitForTimeout(300);
  ok(await fr.evaluate(()=>{const d=document.querySelector('dialog iframe');return !d||d.contentDocument.activeElement===d.contentDocument.body}),app+': editing an item focuses nothing');
  await a.locator('dialog button',{hasText:/^Cancel$/}).click();await p.waitForTimeout(200);
}
// Shops: a new folder can't be added without a name.
await p.locator('[data-app=shops]').click();await p.waitForTimeout(400);{const a=p.frameLocator('iframe[name=shops]');await a.locator('#list button:visible',{hasText:'Add Folder'}).click();await p.waitForTimeout(300);const add=a.locator('dialog button',{hasText:/^Add$/});ok(await add.isDisabled(),'shops: Add Folder\'s Add is unavailable without a name');await a.frameLocator('dialog iframe').locator('#categoryName').fill('Shoes');await p.waitForTimeout(100);ok(await add.isEnabled(),'shops: available once named');await a.locator('dialog button',{hasText:/^Cancel$/}).click();}
// Routine: Add Task goes straight to the task's name; no button (Cancel) is focused on the way.
await p.locator('[data-app=routine]').click();await p.waitForTimeout(600);{const r=p.frames().find(f=>f.name()==='routine');await r.evaluate(()=>{showTab('tasks');window.__seen=[];document.addEventListener('focusin',e=>__seen.push(e.target.tagName+':'+(e.target.textContent||'').trim().slice(0,10)),true);});
await r.evaluate(()=>document.getElementById('addTask2').click());await p.waitForTimeout(300);
const seen=await r.evaluate(()=>({seen:__seen.filter(t=>!t.startsWith('DIALOG')),title:(()=>{const d=document.querySelector('dialog iframe'),a=d&&d.contentDocument.activeElement;return !!a&&a.dataset.f==='title';})()}));
ok(seen.title&&!seen.seen.some(t=>t.startsWith('BUTTON')),'routine: Add Task focuses the name, never Cancel first: '+JSON.stringify(seen));await r.evaluate(()=>document.querySelector('dialog [data-modal-action]').click());await p.waitForTimeout(200);}
// Notes: saved lines nested the way browsers leave them come back one line each, the same space apart.
await p.locator('[data-app=notes]').click();await p.waitForTimeout(600);const n=p.frames().find(f=>f.name()==='notes'),na=p.frameLocator('iframe[name=notes]');
const tops=await n.evaluate(async()=>{const d={id:'nested',title:'Words',isNote:true,html:'• one<div>• two<br><div><div>• three</div><div>• four</div></div></div>',createdAt:Date.now(),updatedAt:Date.now()};docs.push(d);openNote(d);await new Promise(r=>setTimeout(r,700));
  const b=DeskModal.get('noteFrame').contentDocument.body;return {gaps:[...b.querySelectorAll('div')].map(x=>Math.round(x.getBoundingClientRect().top)).map((t,i,a)=>i?t-a[i-1]:0).slice(1),outline:getComputedStyle(b).outlineStyle,focused:b.ownerDocument.activeElement===b}});
ok(tops.gaps.length===3&&new Set(tops.gaps).size===1,'every line of a note the same space apart: '+tops.gaps);
ok(tops.outline==='none','the writing area has no dotted line (its caret shows where you type)');
await c.close();await browser.close();process.exit(failures?1:0)})().catch(e=>{console.error(String(e).slice(0,400));process.exit(1)});
