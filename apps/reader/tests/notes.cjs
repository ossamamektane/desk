// Auto-saving visual notes, sync, formatting and conflicts. Run: node tests/notes.cjs
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path'); require('./keys-env.cjs')(chromium);
const WEB = path.join(__dirname, '..'); let fails = 0, file = null, puts = 0, oldCalls = 0;
const ok = (x, m) => { console.log((x ? 'PASS ' : 'FAIL ') + m); if (!x) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  async function setup() {
    const c = await b.newContext({ viewport: { width: 390, height: 800 } });
    await c.route('https://reader.test/**', r => { const f = new URL(r.request().url()).pathname.slice(1) || 'index.html', fp = path.join(WEB, f); return fs.existsSync(fp) ? r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }) : r.fulfill({ status: 404 }); });
    await c.route('https://api.github.com/**', r => { const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag', etag: '"' + (file ? file.sha : 'x') + '"' }, req = r.request(), u = req.url();
      if (req.method() === 'GET' && u.includes('/contents/')) return file ? r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify(file) }) : r.fulfill({ status: 404, headers: H, body: '{}' });
      if (req.method() === 'PUT') { const j = JSON.parse(req.postData()); puts++; file = { sha: 's' + puts, content: j.content }; return r.fulfill({ status: 200, headers: H, body: '{}' }); }
      return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ default_branch: 'main', object: { sha: 'm1' } }) }); });
    await c.route('https://reader.ossamamektane.workers.dev/**', r => { if (new URL(r.request().url()).pathname.startsWith('/v1/')) oldCalls++; return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    const p = await c.newPage(); p.errs=[]; p.on('pageerror',e=>p.errs.push(e.message)); p.on('dialog',d=>d.accept()); await p.goto('https://reader.test/'); await p.waitForTimeout(450); return {c,p};
  }
  const a=await setup(),p=a.p; await p.click('#addNoteBtn');
  ok(await p.isVisible('#notePanel') && !(await p.isVisible('#addPanel')) && await p.isDisabled('#noteRead'), 'simple empty note, no Save button');
  const body=p.frameLocator('#noteFrame').locator('body'); await body.fill('Ideas for tomorrow'); await p.waitForTimeout(250);
  ok(await p.evaluate(()=>live().some(d=>d.isNote && d.title==='Ideas for tomorrow' && d.text==='Ideas for tomorrow')) && /Saved/.test(await p.textContent('#noteSaved')), 'typing saves locally and chooses the first line as title');
  await p.waitForTimeout(2300); const r=file && JSON.parse(Buffer.from(file.content,'base64').toString());
  ok(r && r.docs.some(d=>d.isNote && d.text==='Ideas for tomorrow' && typeof d.html==='string'), 'typing syncs to GitHub without Save');
  await p.locator('#notePanel summary').click();
  await body.evaluate(el => { const s=el.ownerDocument.getSelection(),range=el.ownerDocument.createRange(); let n=el.querySelector('font')?.firstChild || el.firstChild; range.setStart(n,0); range.setEnd(n,5); s.removeAllRanges(); s.addRange(range); });
  await p.click('[data-note-format="bold"]'); await p.waitForTimeout(200);
  ok(await body.evaluate(el=>!!el.querySelector('b,strong')) && await p.evaluate(()=>/Ideas/.test(noteEditing.text) && /<(b|strong)>/.test(noteEditing.html)), 'formatting is visual and saved');
  await p.click('#noteRead'); await p.waitForTimeout(300);
  ok(await p.evaluate(()=>!!fdoc.querySelector('b,strong') && fdoc.body.innerText.includes('Ideas for tomorrow') && !sents.some(s=>s.text.includes('**'))), 'formatted note reads without markup');
  await p.click('#editBtn'); await body.waitFor(); await p.waitForTimeout(150);
  ok(await body.evaluate(el=>!!el.querySelector('b,strong') && el.innerText.includes('Ideas for tomorrow')), 'editing restores formatting');
  await p.click('#noteBack'); await p.reload(); await p.waitForTimeout(500);
  await p.fill('#librarySearch','tomorrow'); ok((await p.textContent('#libraryBody')).includes('Ideas for tomorrow'), 'search and local reload retain note'); await p.fill('#librarySearch','');
  const y=await setup(); await y.p.waitForTimeout(2300);
  ok(await y.p.evaluate(()=>live().some(d=>d.isNote && d.text==='Ideas for tomorrow' && /<(b|strong)>/.test(d.html))), 'second device receives formatted note');
  await p.click('[data-open]'); await y.p.click('[data-open]'); const ybody=y.p.frameLocator('#noteFrame').locator('body'); await ybody.waitFor();
  await a.c.setOffline(true); await y.c.setOffline(true);
  await body.fill('Device A offline'); await ybody.fill('Device B offline'); await p.waitForTimeout(250);
  await a.c.setOffline(false); await p.evaluate(() => syncNow()); await p.waitForTimeout(400);
  await y.c.setOffline(false); await y.p.evaluate(() => syncNow()); await y.p.waitForTimeout(400);
  const concurrent = await y.p.evaluate(() => live().filter(d => d.isNote).map(d => d.text));
  ok(concurrent.includes('Device A offline') && concurrent.includes('Device B offline'), 'offline edits on two devices preserve both versions: ' + concurrent.join(' / '));
  await y.p.evaluate(()=>{const d=noteEditing; merge({docs:[{id:d.id,title:'Other version',text:'Other version',html:'<p>Other version</p>',isNote:true,updatedAt:d.updatedAt+10000}]});});
  await ybody.fill('My version'); await y.p.waitForTimeout(300);
  ok(await y.p.evaluate(()=>live().some(d=>d.text==='Other version') && live().some(d=>d.text==='My version') && live().filter(d=>d.isNote).length>=2), 'simultaneous remote edit preserves both versions');
  const safe=await p.evaluate(()=>{const h=cleanNoteHTML('<p>Okay<script>alert(1)</script><a href="javascript:alert(1)">link</a><img src=x onerror=alert(1)></p>'); return !/script|javascript|img|onerror/i.test(h) && /Okay/.test(richView(h).text);});
  ok(safe, 'unsafe pasted HTML is stripped');
  ok(await p.evaluate(()=>{docs.push({id:'legacy',title:'Hidden legacy page',text:'old',notion:'old-id',updatedAt:1});renderLibrary();return !document.getElementById('libraryBody').innerText.includes('Hidden legacy page') && payload().docs.some(d=>d.id==='legacy');}), 'legacy records are hidden without erasing existing data');
  await p.waitForTimeout(2000); const previousFile=file, previousPuts=puts; file={sha:'bad',content:Buffer.from('{bad json').toString('base64')};
  await p.evaluate(()=>syncNow()); await p.waitForTimeout(300);
  ok(puts===previousPuts && /Nothing was overwritten/.test(await p.evaluate(()=>syncShown.text)), 'invalid remote data is never overwritten'); file=previousFile;
  ok(oldCalls===0,'no old service requests'); ok(!p.errs.length && !y.p.errs.length,'no JavaScript errors: '+[...p.errs,...y.p.errs].join('; '));
  await b.close(); console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
