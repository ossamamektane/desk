// Every Search starts over on another tab, and a search that finds nothing says so in one white row (no empty list
// line above it, no page count under it). Run: node tests/search-reset.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
 const r=p.frame({name:'routine'});await r.evaluate(()=>{const it=newItem(Date.now());it.title='Walk';db.items.push(it);render();});
 await p.locator('#fixedTabs [data-tab=tasks]').click();await p.waitForTimeout(300);
 await r.fill('#taskSearch','zzzz');await p.waitForTimeout(200);
 const st=await r.evaluate(()=>({tables:$('tasksBody').querySelectorAll('table').length,text:$('tasksBody').innerText.trim(),end:document.body.dataset.deskEnd||''}));
 ok(st.tables===1&&st.text==='No results.'&&!st.end,'nothing found: one white row "No results.", no empty list, no count: '+JSON.stringify(st));
 await r.fill('#taskSearch','walk');await p.waitForTimeout(200);ok(/Walk/.test(await r.evaluate(()=>$('tasksBody').innerText)),'a search that finds it lists it');
 await p.locator('#fixedTabs [data-tab=today]').click();await p.waitForTimeout(200);await p.locator('#fixedTabs [data-tab=tasks]').click();await p.waitForTimeout(300);
 ok(await r.evaluate(()=>$('taskSearch').value==='' && /Walk/.test($('tasksBody').innerText) && document.body.dataset.deskEnd==='1 Tasks'),'Routine: another tab empties Search and the full list (and its count) is back');
 await r.fill('#billSearch','x').catch(()=>{});await r.evaluate(()=>{$('billSearch').value='x';});await r.evaluate(()=>{const e=new KeyboardEvent('keydown',{key:'1',bubbles:true});document.dispatchEvent(e);});await p.waitForTimeout(300);
 ok(await r.evaluate(()=>$('billSearch').value===''),'a key that changes the tab empties Search too');
 await p.click('[data-app=notes]');await p.waitForTimeout(800);const nt=p.frame({name:'notes'});
 await nt.fill('#librarySearch','zzzz');await p.waitForTimeout(200);ok(/No results\./.test(await nt.evaluate(()=>$('libraryBody').innerText)),'Notes: "No results."');
 await p.locator('#fixedTabs [data-tab=settings]').click();await p.waitForTimeout(200);await p.locator('#fixedTabs [data-tab=library]').click();await p.waitForTimeout(300);
 ok(await nt.evaluate(()=>$('librarySearch').value===''&&!/No results/.test($('libraryBody').innerText)),'Notes: another tab empties Search');
 await p.click('[data-app=belongings]');await p.waitForTimeout(800);const sh=p.frame({name:'belongings'});
 await sh.fill('#search','zzzz');await p.waitForTimeout(200);ok(/No results\./.test(await sh.evaluate(()=>document.getElementById('tab-list').innerText)),'Belongings: "No results."');
 await p.locator('#fixedTabs [data-tab=settings]').click();await p.waitForTimeout(200);await p.locator('#fixedTabs [data-tab=list]').first().click();await p.waitForTimeout(300);
 ok(await sh.evaluate(()=>document.getElementById('search').value===''&&!/No results/.test(document.getElementById('tab-list').innerText)),'Belongings: another tab empties Search');
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
