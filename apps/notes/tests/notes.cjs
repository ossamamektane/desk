// Notes like the other editors (Cancel, New/Edit Note, Add/Save), sync, formatting and conflicts. Run: node tests/notes.cjs
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path'); require('./keys-env.cjs')(chromium);
const WEB = path.join(__dirname, '..'); let fails = 0, file = null, puts = 0, oldCalls = 0;
const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  async function setup() {
    const c = await b.newContext({ viewport: { width: 390, height: 800 } });
    await c.route('https://notes.test/**', r => { const u = new URL(r.request().url()).pathname, top = u === '/look.js', f = (top ? u : u.replace(/^\/apps\/notes\//, '/')).slice(1) || 'index.html', fp = path.join(top ? path.join(WEB, '..', '..') : WEB, f); return fs.existsSync(fp) ? r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }) : r.fulfill({ status: 404 }); });
    await c.route('https://api.github.com/**', r => { const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag', etag: '"' + (file ? file.sha : 'x') + '"' }, req = r.request(), u = req.url();
      if (req.method() === 'GET' && u.includes('/contents/')) return file ? r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify(file) }) : r.fulfill({ status: 404, headers: H, body: '{}' });
      if (req.method() === 'PUT') { const j = JSON.parse(req.postData()); puts++; file = { sha: 's' + puts, content: j.content }; return r.fulfill({ status: 200, headers: H, body: '{}' }); }
      return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ default_branch: 'main', object: { sha: 'm1' } }) }); });
    await c.route('https://worker.ossamamektane.workers.dev/**', r => { if (new URL(r.request().url()).pathname.startsWith('/v1/')) oldCalls++; return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    const p = await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; }); await p.goto('https://notes.test/apps/notes/'); await p.waitForTimeout(450); return {c,p};
  }
  const a=await setup(),p=a.p; await p.click('#addNoteBtn');
  ok(await p.isVisible('#notePanel') && !(await p.isVisible('#addPanel')) && await p.isDisabled('#noteSave') && (await p.textContent('#noteCancel'))==='Cancel' && (await p.textContent('#noteHeading'))==='New Note' && (await p.textContent('#noteSave'))==='Add' && !(await p.isVisible('#noteDelete')) && await p.locator('#noteRead').count()===0, 'a new note: Cancel, New Note, Add (greyed out until there is text), no Read or Delete');
  const body=p.frameLocator('#noteFrame').locator('body'); await p.fill('#noteTitle','Ideas'); await body.fill('For tomorrow'); await p.waitForTimeout(250);
  ok(!(await p.isDisabled('#noteSave')) && !(await p.evaluate(()=>live().some(d=>d.title==='Ideas'))), 'with text, Add can be tapped; nothing is saved before it');
  const srt=await p.evaluate(()=>{const n=Date.now();docs.push({id:'sa',title:'Zebra',text:'One. Two.',pos:{s:1,c:0},createdAt:n-9e5,openedAt:n,updatedAt:n},{id:'sb',title:'Apple',text:'One. Two.',pos:{s:0,c:0},createdAt:n,openedAt:n-9e5,updatedAt:n});const order=v=>{const s=document.getElementById('librarySort');s.value=v;s.dispatchEvent(new Event('change'));return [...document.querySelectorAll('#libraryBody [data-open]')].map(a=>a.dataset.open).filter(id=>id==='sa'||id==='sb').join();};const r={opened:order('opened'),added:order('added'),name:order('name'),left:order('left'),saved:shared.sort};docs.splice(docs.findIndex(d=>d.id==='sa'),1);docs.splice(docs.findIndex(d=>d.id==='sb'),1);order('opened');return r;});
  ok(srt.opened==='sa,sb'&&srt.added==='sb,sa'&&srt.name==='sb,sa'&&srt.left==='sb,sa'&&srt.saved==='left','Library Sort: Recently Opened, Recently Added, Name, Least Read (saved): '+JSON.stringify(srt));
  await p.click('#noteTextLabel'); const inText=await p.evaluate(()=>document.activeElement===document.getElementById('noteFrame')); await p.click('#noteTitleLabel'); const inTitle=await p.evaluate(()=>document.activeElement.id==='noteTitle');
  ok(inText && inTitle, 'tapping Text or Title puts the caret in that field');
  await p.click('#noteSave'); await p.waitForTimeout(300);
  ok(await p.evaluate(()=>live().some(d=>d.isNote && d.title==='Ideas' && d.text==='For tomorrow')) && !(await p.isVisible('#notePanel')), 'Add saves the title and text and closes');
  { await p.evaluate(()=>{const d=live().find(x=>x.isNote&&x.title==='Ideas');openNote(d);}); await p.waitForTimeout(300);
    ok((await p.textContent('#noteHeading'))==='Edit Note' && (await p.textContent('#noteSave'))==='Save' && await p.isVisible('#noteDelete'), 'editing: Cancel, Edit Note, Save, and Delete under it'); const typing=await p.evaluate(()=>document.activeElement===$('noteFrame')||document.activeElement===$('noteTitle')); await p.keyboard.type('!'); await p.waitForTimeout(200);
    ok(!typing && await p.evaluate(()=>live().some(d=>d.title==='Ideas'&&d.text==='For tomorrow')), 'editing a note opens at its top without typing anywhere until tapped: '+JSON.stringify(await p.evaluate(()=>live().find(d=>d.title==='Ideas')?.text)));
    await p.keyboard.press('Backspace'); await p.waitForTimeout(200); }
  const rect=await p.locator('#noteFrame').boundingBox(); await p.mouse.click(rect.x + 30, rect.y + rect.height * 0.8); await p.keyboard.type(' more'); await p.waitForTimeout(200);
  ok((await body.innerText()).includes('For tomorrow more') && rect.height > 400, 'clicking the blank writing area edits the note at full height');
  await p.evaluate(()=>{window.DESK_ASKED=[]}); await p.click('#noteCancel'); await p.waitForTimeout(300); p.asked=await p.evaluate(()=>window.DESK_ASKED);
  ok(p.asked.length===1 && !(await p.isVisible('#notePanel')) && await p.evaluate(()=>live().some(d=>d.title==='Ideas'&&d.text==='For tomorrow')), 'Cancel asks before discarding what was typed, and keeps the saved note: '+p.asked.join());
  await p.waitForTimeout(2300); const r=file && JSON.parse(Buffer.from(file.content,'base64').toString());
  ok(r && r.docs.some(d=>d.isNote && d.title==='Ideas' && d.text==='For tomorrow'), 'an added note syncs to GitHub');
  ok(await p.locator('[data-note-format], #noteDownload').count()===0, 'no format or download controls in editor');
  await p.evaluate(()=>openDoc(live().find(d=>d.title==='Ideas').id)); await p.waitForTimeout(300);
  ok(await p.evaluate(()=>fdoc.body.innerText.includes('For tomorrow')), 'note can be read');
  await p.click('#editBtn'); await body.waitFor(); await p.waitForTimeout(150);
  ok((await p.locator('#noteTitle').inputValue())==='Ideas' && await body.evaluate(el=>el.innerText.includes('For tomorrow')), 'editing restores title and body');
  await p.evaluate(()=>{window.DESK_ASKED=[]}); await p.click('#noteCancel'); await p.waitForTimeout(300); p.asked=await p.evaluate(()=>window.DESK_ASKED); ok(!p.asked.length && await p.isVisible('#readPanel'), 'Cancel with nothing changed closes without asking, back to reading it');
  await p.evaluate(()=>closePanel()); await p.reload(); await p.waitForTimeout(500);
  await p.fill('#librarySearch','tomorrow'); ok((await p.textContent('#libraryBody')).includes('Ideas'), 'search and local reload retain note'); await p.fill('#librarySearch','');
  await p.click('[data-tab="settings"]'); ok(await p.locator("#exportAll").count()===0, "no export control");
  await p.click('[data-tab="library"]');
  const y=await setup(); await y.p.waitForTimeout(2300);
  ok(await y.p.evaluate(()=>live().some(d=>d.isNote && d.title==='Ideas' && d.text==='For tomorrow')), 'second device receives note');
  await p.click('[data-edit-doc]'); await y.p.click('[data-edit-doc]'); const ybody=y.p.frameLocator('#noteFrame').locator('body'); await ybody.waitFor();
  await a.c.setOffline(true); await y.c.setOffline(true);
  await p.evaluate(()=>syncNow()); ok(await p.isVisible('#noteSync') && /Offline/.test(await p.textContent('#noteSync')), 'sync problems are visible while writing');
  await body.fill('Device A offline'); await ybody.fill('Device B offline'); await p.waitForTimeout(250); await p.click('#noteSave'); await y.p.click('#noteSave'); await p.waitForTimeout(250);
  await a.c.setOffline(false); await p.evaluate(() => syncNow()); await p.waitForTimeout(400);
  await y.c.setOffline(false); await y.p.evaluate(() => syncNow()); await y.p.waitForTimeout(400);
  const concurrent = await y.p.evaluate(() => live().filter(d => d.isNote).map(d => d.text));
  ok(concurrent.includes('Device A offline') && concurrent.includes('Device B offline'), 'offline edits on two devices preserve both versions: ' + concurrent.join(' / '));
  // A newer version from elsewhere (another device, the AI) while the note is open and nothing's typed: the editor shows
  // it, and closing never leaves a copy of the old one (300 quick AI edits once did).
  { await y.p.evaluate(()=>openNote(live().find(d=>d.title==='Ideas'))); await ybody.waitFor(); await y.p.waitForTimeout(150); const before=await y.p.evaluate(()=>live().filter(d=>d.isNote).length);
    await y.p.evaluate(()=>syncNow()); await y.p.waitForTimeout(600); const id=await y.p.evaluate(()=>noteEditing.id);
    for (const v of ['Other version','Newer version']) { const j=JSON.parse(Buffer.from(file.content,'base64').toString()), d=j.docs.find(x=>x.id===id); Object.assign(d,{title:'Ideas',text:v,html:'<p>'+v+'</p>',updatedAt:d.updatedAt+10000}); puts++; file={sha:'s'+puts,content:Buffer.from(JSON.stringify(j)).toString('base64')}; await y.p.evaluate(()=>syncNow()); await y.p.waitForTimeout(600); }
    ok((await ybody.innerText()).trim()==='Newer version', 'an open, untouched note shows the newer version: '+await ybody.innerText());
    await y.p.click('#noteCancel'); await y.p.waitForTimeout(200);
    {const st=await y.p.evaluate(()=>live().filter(d=>d.isNote).map(d=>d.title+':'+d.text).join(' / '));ok(await y.p.evaluate((n)=>live().filter(d=>d.isNote).length===n && live().some(d=>d.text==='Newer version') && !live().some(d=>d.text==='Other version'), before), 'closing it saves nothing and makes no copy: '+before+' '+st);}
    await y.p.evaluate(()=>openNote(live().find(d=>d.text==='Newer version'))); await ybody.waitFor(); await y.p.waitForTimeout(150); }
  await ybody.fill('My version'); await y.p.evaluate(()=>{const d=noteEditing; merge({docs:[{id:d.id,title:'Other version',text:'Other version',html:'<p>Other version</p>',isNote:true,updatedAt:d.updatedAt+10000}]});}); await y.p.waitForTimeout(300); await y.p.click('#noteSave'); await y.p.waitForTimeout(300);
  ok(await y.p.evaluate(()=>live().some(d=>d.text==='Other version') && live().some(d=>d.text==='My version')), 'typed here and changed elsewhere at once: both versions kept');
  const safe=await p.evaluate(()=>{const h=cleanNoteHTML('<p>Okay<script>alert(1)</script><a href="javascript:alert(1)">link</a><img src=x onerror=alert(1)></p>'); return !/script|javascript|img|onerror/i.test(h) && /Okay/.test(richView(h).text);});
  ok(safe, 'unsafe pasted HTML is stripped');
  ok(await p.evaluate(()=>!usable({id:'legacy',title:'Old page',text:'old',notion:'old-id'}) && usable({id:'n',title:'A',text:'a'})), 'pages from an old import are dropped');
  await p.waitForTimeout(2000); const previousFile=file, previousPuts=puts; file={sha:'bad',content:Buffer.from('{bad json').toString('base64')};
  await p.evaluate(()=>syncNow()); await p.waitForTimeout(300);
  ok(puts===previousPuts && /Nothing was overwritten/.test(await p.evaluate(()=>syncShown.text)), 'invalid remote data is never overwritten'); file=previousFile;
  ok(oldCalls===0,'no old service requests'); ok(!p.errs.length && !y.p.errs.length,'no JavaScript errors: '+[...p.errs,...y.p.errs].join('; '));
  await b.close(); console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
