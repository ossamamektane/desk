// Delete never leaves the page (look.js wire): Delete (Backspace) outside a text box is stopped in Desk, every app,
// Read Note's text with words selected (it went blank on the Mac) and a popup's frame; inside a text box it still deletes.
// And loading (look.js ready, shell.js "drawing"): an app slow to draw its saved things shows only "Loading…" until it has.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
let slow=false;
await c.route('https://desk.test/**',async r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(f.endsWith('/'))f+='index.html';
  if(!fs.existsSync(f))return r.fulfill({status:404,body:''});
  if(slow&&u.pathname==='/apps/notes/library.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8').replace(/\nboot\(\);/,'\nsetTimeout(boot,3000);')});
  return r.fulfill({path:f});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();
// Records, at the end of each Delete, whether it was stopped.
const spy=d=>{d.defaultView.__stopped=[];d.defaultView.addEventListener('keydown',e=>{if(e.key==='Backspace'||e.key==='Delete')d.defaultView.__stopped.push(e.defaultPrevented);});};
await p.goto('https://desk.test/#notes');await p.waitForFunction(()=>!document.documentElement.classList.contains('deskLoading'),null,{timeout:15000});
const notes=p.frame({name:'notes'});await notes.waitForFunction(()=>window.deskReady===true);
ok(await notes.evaluate(()=>!document.documentElement.classList.contains('deskWait')),'Notes drawn: its Loading… gone');
await p.evaluate(`(${spy})(document)`);await p.keyboard.press('Backspace');
ok((await p.evaluate(()=>window.__stopped))[0]===true,'Desk: Delete stopped');
await notes.evaluate(()=>{docs.push({id:'n1',title:'Hello',text:'One two three. Four five six.',addedAt:1,updatedAt:1});openDoc('n1');});await notes.waitForFunction(()=>{const d=$('textFrame').contentDocument;return d&&d.body&&d.body.textContent.includes('Four')},null,{timeout:10000});
// Read Note's text frame: words selected, then Delete and Backspace.
const tf=await notes.evaluate(()=>!!$('textFrame').contentDocument.body);ok(tf,'Read Note open');
await notes.evaluate(`(()=>{const d=$('textFrame').contentDocument;(${spy})(d);const r=d.createRange();r.selectNodeContents(d.body);d.getSelection().removeAllRanges();d.getSelection().addRange(r);d.body.focus();})()`);
await notes.evaluate(()=>{const d=$('textFrame').contentDocument;for(const k of ['Backspace','Delete'])d.body.dispatchEvent(new d.defaultView.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));});
const st=await notes.evaluate(()=>$('textFrame').contentWindow.__stopped);
ok(st.length===2&&st.every(Boolean),'Read Note with text selected: Delete and Backspace stopped');
ok(await notes.evaluate(()=>!!$('textFrame').contentDocument.body.textContent.includes('Four')),'the text is still there');
// A text box still deletes.
await notes.evaluate(()=>closePanel());await p.waitForTimeout(300);
await notes.evaluate(`(${spy})(document)`);await notes.focus('#librarySearch');await p.keyboard.type('ab');await p.keyboard.press('Backspace');
ok(await notes.evaluate(()=>document.getElementById('librarySearch').value==='a'&&window.__stopped[0]===false),'Search: Backspace still deletes');
// Every app page stops it too.
for(const id of ['routine','belongings','shops','aims']){await p.evaluate(i=>{location.hash='#'+i;},id);const f=p.frame({name:id});await p.waitForTimeout(300);
  const fr=p.frame({name:id});await fr.waitForFunction(()=>window.deskReady===true,null,{timeout:10000});
  await fr.evaluate(`(${spy})(document)`);await fr.evaluate(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true,cancelable:true})));
  ok((await fr.evaluate(()=>window.__stopped))[0]===true,id+': Delete stopped');}
// A popup's frame (Routine's Add Task).
const rt=p.frame({name:'routine'});await p.evaluate(()=>{location.hash='#routine';});await p.waitForTimeout(300);
const pop=await rt.evaluate(()=>{const f=[...document.querySelectorAll('iframe')].find(x=>x.contentDocument&&x.contentDocument.deskWired);if(!f)return null;const d=f.contentDocument;let s=null;d.defaultView.addEventListener('keydown',e=>{s=e.defaultPrevented;});d.body.dispatchEvent(new d.defaultView.KeyboardEvent('keydown',{key:'Backspace',bubbles:true,cancelable:true}));return s;});
ok(pop===true,'a popup frame: Delete stopped');
// Slow to draw: only Loading… until the app has drawn its saved things.
slow=true;const q=await c.newPage();await q.goto('https://desk.test/#notes');await q.waitForTimeout(1800);
const s1=await q.evaluate(()=>{const f=document.querySelector('iframe[name=notes]');return{hidden:f.hidden,box:document.getElementById('appState').textContent.trim(),page:!document.documentElement.classList.contains('deskLoading')||getComputedStyle(document.getElementById('deskLoading')).display};});
ok(s1.hidden&&(s1.page==='block'||s1.box==='Loading\u2026'),'Notes not drawn yet: hidden, only Loading…');
await q.waitForTimeout(3500);
const s2=await q.evaluate(()=>({hidden:document.querySelector('iframe[name=notes]').hidden,loading:document.documentElement.classList.contains('deskLoading')}));
ok(!s2.hidden&&!s2.loading,'drawn: shown, all at once');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
