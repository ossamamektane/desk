// Folders (library.js): Add Folder, a folder's own page with Back, a new note made there goes in it, the note's
// Folder box moves it, search finds notes in folders, rename moves the notes, delete keeps them in the Library.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'../../..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{const u=new URL(r.request().url());let f=path.join(root,u.pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();p.on('dialog',d=>d.accept());const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('https://desk.test/apps/notes/');await p.waitForFunction(()=>window.deskReady===true);
await p.evaluate(()=>{const n=Date.now();docs.push({id:'a',title:'Alpha',text:'Alpha text.',isNote:true,createdAt:n,openedAt:n,updatedAt:n},{id:'b',title:'Beta',text:'Beta text.',isNote:true,createdAt:n,openedAt:n,updatedAt:n});renderLibrary();});
const body=()=>p.evaluate(()=>document.getElementById('libraryBody').innerText);
ok(/FOLDERS/.test(await body())&&/No folders yet/.test(await body()),'the Library: Folders first, none yet');
await p.click('#addFolderBtn');const g=(id)=>`DeskModal.get?DeskModal.get('${id}'):document.getElementById('${id}')`;
await p.evaluate(`(${g('folderName')}).value='Work';(${g('folderName')}).dispatchEvent(new Event('input'));(${g('folderForm')}).requestSubmit()`);await p.waitForTimeout(300);
ok(/WORK|Work \(0\)/.test(await body()),'Add Folder: Work listed, empty '+JSON.stringify((await body()).slice(0,80)));
await p.click('[data-folder="Work"]');await p.waitForTimeout(200);
ok(await p.evaluate(()=>!document.getElementById('libraryBack').hidden&&document.getElementById('libraryTitle').textContent==='Work'),'the folder: its name on top, Back');
ok(/Nothing here yet/.test(await body())&&!/FOLDERS/.test(await body()),'the folder: its notes only');
// The note's Folder box moves it.
await p.evaluate(()=>{openNote(findDoc('a'));});await p.waitForTimeout(500);
await p.evaluate(`(()=>{const s=${g('noteFolder')};s.value='Work';s.dispatchEvent(new Event('change'));})()`);
await p.evaluate(()=>document.querySelector('#noteBack')?document.querySelector('#noteBack').click():0);await p.evaluate(()=>{if(!$('notePanel').hidden)$('noteBack').click();});await p.waitForTimeout(300);
ok(await p.evaluate(()=>findDoc('a').folder==='Work'&&findDoc('a').folderAt>0),'Folder box: Alpha moved to Work');
ok(/Alpha/.test(await body())&&!/Beta/.test(await body()),'the folder lists Alpha, not Beta');
await p.click('#libraryBack');await p.waitForTimeout(200);
ok(/Work \(1\)/.test(await body())&&/Beta/.test(await body())&&!/Alpha/.test(await body()),'the Library: Work (1), Beta; Alpha only in Work');
await p.fill('#librarySearch','alpha');await p.waitForTimeout(200);
ok(/Alpha/.test(await body())&&/· Work/.test(await body()),'search finds Alpha in Work, says where');
await p.fill('#librarySearch','');await p.evaluate(()=>renderLibrary());
// Rename moves the notes; delete keeps them.
await p.click('[data-edit-folder="Work"]');await p.waitForTimeout(200);
await p.evaluate(`(${g('folderName')}).value='Jobs';(${g('folderForm')}).requestSubmit()`);await p.waitForTimeout(300);
ok(await p.evaluate(()=>findDoc('a').folder==='Jobs'&&folderNames().join()==='Jobs'),'rename: Alpha now in Jobs');
await p.click('[data-edit-folder="Jobs"]');await p.waitForTimeout(200);await p.evaluate(`(${g('folderDelete')}).click()`);await p.waitForTimeout(300);
ok(await p.evaluate(()=>findDoc('a').folder===''&&!findDoc('a').deletedAt&&!folderNames().length),'delete: the folder gone, Alpha kept');
ok(/Alpha/.test(await body()),'Alpha back in the Library');
// Sync: a folder move from another device wins by its own stamp, without touching the text.
await p.evaluate(()=>{const a=findDoc('a');merge({docs:[{...pick(a),folder:'Home',folderAt:a.folderAt+5,updatedAt:a.updatedAt}],shared});});
ok(await p.evaluate(()=>findDoc('a').folder==='Home'&&findDoc('a').text==='Alpha text.'),'sync: the move comes in on its own');
// A new note made in a folder goes in it.
await p.click('[data-folder="Home"]');await p.waitForTimeout(200);await p.click('#addNoteBtn');await p.waitForTimeout(400);
ok(await p.evaluate(`(${g('noteFolder')}).value==='Home'`),'a new note in Home starts in Home');
// The Folder box only shows when there's a choice: not when adding inside a folder, yes when editing; none with no folders.
ok(await p.evaluate(`(${g('noteFolder')}).closest('tr').hidden`),'adding inside a folder: no Folder box');
await p.evaluate(()=>{openNote(findDoc('a'));});await p.waitForTimeout(400);
ok(await p.evaluate(`!(${g('noteFolder')}).closest('tr').hidden`),'editing: the Folder box, to move it');
await p.evaluate(()=>{const n=Date.now();shared.folders=[];for(const d of docs)d.folder='';openNote(null);});await p.waitForTimeout(400);
ok(await p.evaluate(`(${g('noteFolder')}).closest('tr').hidden`),'no folders: no Folder box (no lone None)');
ok(!errs.length,'no errors '+errs.join(' | '));
ok(await p.evaluate(()=>!document.querySelector('#libraryBody a[href]')),'rows have no address (no link bubble on a long press)');
ok(await p.evaluate(()=>{const a=document.querySelector('#libraryBody [data-open]');const e=new DragEvent('dragstart',{bubbles:true,cancelable:true});a.dispatchEvent(e);return e.defaultPrevented;}),'a row can\'t be dragged out (its title and address in a bubble)');
// In Desk: the folder's Back shows in the fixed header (the Library's heading, hidden while it has no controls).
const q=await c.newPage();await q.goto('https://desk.test/#notes');await q.waitForFunction(()=>!document.documentElement.classList.contains('deskLoading'),null,{timeout:15000});
const n=q.frame({name:'notes'});await n.evaluate(()=>{shared.folders=['Home'];renderLibrary();});await q.waitForTimeout(300);
await n.click('[data-folder="Home"]');await q.waitForTimeout(800);
const back=await n.evaluate(()=>{const b=document.getElementById('libraryBack');return !b.hidden&&b.getBoundingClientRect().height>0&&!b.closest('[hidden]');});
ok(back,'in Desk: Back shows in a folder');
await n.click('#libraryBack');await q.waitForTimeout(500);
ok(await n.evaluate(()=>folder===null),'Back: the Library again');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
