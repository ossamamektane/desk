// Desk shell test: node tests/shell.cjs (needs playwright). Serves the repo folder as ossamamektane.github.io/desk/.
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw; const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/';
const configured = require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'apps.js'), 'utf8') + '; CONSIGLIERE_APPS');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html';
(async () => {
  const b = await chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {}); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  await ctx.route('https://ossamamektane.github.io/**', (r) => {
    const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/desk\//, '');
    if (!f || f.endsWith('/')) f += 'index.html';
    const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
    r.fulfill({ status: 200, contentType: type(f), body: fs.readFileSync(fp) });
  });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  p.on('frameattached', (fr) => {}); ctx.on('page', () => {});
  const st = () => p.evaluate(() => ({ name: document.getElementById('barTitle').textContent, bar: document.getElementById('bar').hidden, hash: location.hash,
    other: document.getElementById('otherButton') ? 'there' : '', done: !!document.getElementById('doneButton'), apps: !document.getElementById('appsButton').hidden,
    frames: [...document.querySelectorAll('iframe')].map((f) => ({ n: f.name, hidden: f.hidden, h: +f.height })), scroll: document.documentElement.scrollHeight - innerHeight, home: !document.getElementById('home').hidden }));
  await p.goto(SITE); await p.waitForTimeout(800);
  let s = await st();
  ok(s.home && s.name === 'Desk' && s.hash === '#apps' && !s.apps && !s.done, 'opens on Apps (no Done, no Apps button): ' + s.name);
  ok(!(await p.$('#startMenu')) && !(await p.$('#aboutText')) && !(await p.$('#home hr')), 'no Open at Start, no version line, no line');
  ok((await p.locator('#appsGrid tr').first().innerText()) === 'APPS' && (await p.locator('#appsGrid').getAttribute('rules')) === 'rows', 'Apps heading and divider match Sync');
  ok(await p.locator('#appsGrid a[data-app]').count() === configured.length && !(await p.$('#appsCount')), 'Apps list follows configured apps, with no count');
  const btns = await p.$$eval('#appsGrid a', (bs) => bs.map((b) => b.textContent + (b.getAttribute('href') === '#' + b.dataset.app ? '' : '?')));
  ok(btns.join() === configured.map(a => a.name).join(), 'list of links, no descriptions: ' + btns.join() + ' / ' + await p.textContent('#appsGrid'));
  await p.waitForTimeout(1500); s = await st();
  ok(s.frames.length === configured.length && s.frames.every((f) => f.hidden), 'apps preload hidden behind Apps');
  await p.click('#appsGrid a[data-app="routine"]'); s = await st();
  ok(s.name === 'Routine' && s.hash === '#routine' && !s.home && s.apps, 'tap Routine: Routine, with Apps');
  ok(s.scroll <= 0, 'shell page itself never scrolls (' + s.scroll + ')');
  ok(s.frames.find((f) => f.n === 'routine').h > 700 && s.frames.find((f) => f.n === 'routine').h < 844, 'frame fills the rest of the screen: ' + s.frames.find((f) => f.n === 'routine').h);
  const routine = p.frame({ name: 'routine' }), reader = p.frame({ name: 'notes' });
  ok(!!(await routine.$('#tabs')), 'Routine runs inside');
  ok(!!(await p.frame({name:'belongings'}).$('#list')) && !!(await p.frame({name:'shops'}).$('#list')), 'new catalogs run inside Desk');
  ok(!!(await reader.$('header')), 'Notes runs inside');
  await p.click('#appsButton'); s = await st(); ok(s.home && s.hash === '#apps', 'Apps link opens Apps');
  await p.click('#appsGrid a[data-app="routine"]'); s = await st(); ok(!s.home && s.name === 'Routine', 'tapping the open app returns to it');
  await p.click('#appsButton'); await p.keyboard.press('Escape'); s = await st(); ok(!s.home, 'Escape returns too');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="notes"]'); s = await st();
  ok(s.name === 'Notes' && s.hash === '#notes' && !s.frames.find((f) => f.n === 'notes').hidden && s.frames.find((f) => f.n === 'routine').hidden, 'switch to Notes');
  ok(!s.other, 'bar: only Apps and the app name (no other app button)');
  ok((await p.title()) === 'Notes', 'title follows the app');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="routine"]'); s = await st(); ok(s.name === 'Routine', 'back to Routine through Apps');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="notes"]'); s = await st(); ok(s.name === 'Notes', 'and to Notes');
  // Another app needs you: its count shows on Apps (and on its button in Apps), not on its own screen.
  await routine.evaluate(() => { badgeSent = -1; window.parent.postMessage({ consigliere: 'badge', count: 0 }, '*'); window.parent.postMessage({ consigliere: 'badge', count: 3 }, '*'); }); await p.waitForTimeout(150);
  ok((await p.textContent('#appsButton')) === 'Apps (3)', 'in Notes: Apps (3) for Routine: ' + await p.textContent('#appsButton'));
  await p.click('#appsButton'); ok((await p.textContent('#appsGrid a[data-app="routine"]')) === 'Routine (3)' && (await p.textContent('#appsGrid a[data-app="notes"]')) === 'Notes', 'Apps page: Routine (3), Reader');
  await p.click('#appsGrid a[data-app="routine"]'); ok((await p.textContent('#appsButton')) === 'Apps', 'in Routine: just Apps');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="notes"]');
  // The bar always stays: in an editor or a text you still see which app you're in.
  await reader.locator('button:visible', { hasText: 'Add' }).first().click(); await p.waitForTimeout(200); s = await st();
  ok(!s.bar && s.name === 'Notes', 'bar stays (Notes) while the app shows a panel');
  await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(200); s = await st();
  ok(s.name === 'Routine' && !s.bar, 'bar follows the app that is open');
  await p.click('#fixedTabs [data-tab="tasks"]'); await p.waitForTimeout(200);
  await p.frameLocator('iframe[name=routine]').locator('#addTask2').click(); await p.waitForTimeout(200); s = await st(); ok(!s.bar && s.name === 'Routine', 'Routine editor: bar still says Routine');
  await p.evaluate(() => { location.hash = '#notes'; }); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(100);
  ok(!(await routine.evaluate(() => editor.open)) && await routine.locator('#tab-today').isVisible(), 'Routine returns to Today after switching apps');
  // Sync on the Apps page: the worker's address (shown, saved for every device), whether its GitHub token works, the
  // repository, and each app's status.
  await p.click('#appsButton'); await p.waitForTimeout(300);
  const sy = await p.evaluate(() => ({ type: document.getElementById('workerInput').type, val: document.getElementById('workerInput').value, note: document.getElementById('workerNote').textContent,
    token: document.getElementById('tokenText').textContent, help: document.getElementById('tokenHelp').hidden, repo: document.getElementById('repoText').textContent,
    tiles: [...document.querySelectorAll('[data-tile]')].map((e) => e.dataset.tile + ': ' + e.textContent), rows: [...document.querySelectorAll('[data-problem]')].filter((e) => !e.hidden).map((e) => e.dataset.problem + ': ' + e.textContent) }));
  ok(sy.type === 'text' && sy.val === 'reader.ossamamektane.workers.dev' && sy.note === '', 'worker box: the saved address, every device uses it: ' + sy.type + ' ' + sy.val + ' / ' + sy.note);
  ok(sy.token === 'In the worker' && sy.help, 'token row: in the worker, nothing to do: ' + sy.token);
  ok(!(await p.$('input[type="password"], #tokenInput, #passInput')), 'no token or password box');
  ok(sy.repo === 'ossamamektane/desk', 'repository shown, from the site address: ' + sy.repo);
  ok(sy.tiles.length === 0, 'no sync status beside the apps');
  ok(await p.evaluate(() => !document.getElementById('syncTable').hidden), 'Sync shows while something needs fixing');
  ok(sy.rows.length === configured.length && sy.rows.every((r) => /Try Again$/.test(r)), 'a problem row per app with Try Again: ' + sy.rows.join(' | '));
  await routine.evaluate(() => { window.__tries = 0; const real = syncNow; syncNow = () => { window.__tries++; return real(); }; });
  await p.click('[data-problem="routine"] button'); await p.waitForTimeout(300);
  ok(await routine.evaluate(() => window.__tries) === 1, 'Try Again makes that app sync now');
  const setWorker = (v) => p.evaluate((v) => { const i = document.getElementById('workerInput'); i.value = v; i.dispatchEvent(new Event('input')); document.getElementById('workerSave').click(); }, v);
  await p.route('https://reader2.example.workers.dev/**', (r) => r.abort());
  await setWorker(' reader2.example.workers.dev/tts '); await p.waitForTimeout(600);
  const both = [await routine.evaluate(() => SYNC_API), await reader.evaluate(() => SYNC_API)];
  ok(both.every((t) => t === 'https://reader2.example.workers.dev/github'), 'new worker (tidied) reaches every app at once: ' + both.join());
  const two = await p.evaluate(() => [document.getElementById('workerNote').textContent, document.getElementById('tokenText').textContent, document.getElementById('tokenNote').textContent, document.getElementById('tokenHelp').hidden]);
  ok(two[0] === 'Only this device, until the token works.' && two[1] === 'Not reached' && two[2] === "Check the worker's address above." && !two[3], 'a worker that isn\'t there: this device only, says to check the address: ' + two.join(' | '));
  const empty = await p.evaluate(() => { const i = document.getElementById('workerInput'); i.value = ' '; i.dispatchEvent(new Event('input')); const d = document.getElementById('workerSave').disabled; document.getElementById('workerSave').click(); return [d, Keys.worker()]; });
  ok(empty[0] && empty[1] === 'https://reader2.example.workers.dev', 'an empty box can\'t be saved (the worker is replaced, never removed): ' + empty.join());
  await setWorker('https://reader.ossamamektane.workers.dev'); await p.waitForTimeout(600);
  const back = await p.evaluate(() => [document.getElementById('workerNote').textContent, document.getElementById('tokenText').textContent, document.getElementById('repoText').textContent]);
  ok(back[0] === '' && back[1] === 'In the worker' && back[2] === 'ossamamektane/desk', 'the right worker again: every device, token in the worker: ' + back.join(' | '));
  await p.click('#appsGrid a[data-app="routine"]');
  // Start: always Apps; only an address naming an app opens it.
  await p.goto(SITE); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.home, 'start again: Apps');
  await p.goto(SITE + '#routine'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Routine' && !s.home, 'address #routine opens Routine');
  await p.goto(SITE + '#nothing'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.home, 'unknown address: Apps');
  await p.click('#appsGrid a[data-app="routine"]');
  await p.setViewportSize({ width: 1200, height: 700 }); await p.waitForTimeout(300); s = await st();
  ok(s.frames.every((f) => f.h < 700 && f.h > 500) && s.scroll <= 0, 'fits after resize: ' + s.frames.map((f) => f.h));
  const keys = await p.evaluate(() => Object.keys(localStorage).sort());
  ok(!keys.includes('consigliere-app') && keys.every((k) => /^(consigliere|routine|reader)-|^keys-test$/.test(k)), 'keys (the shell saves none): ' + keys.join(' '));
  ok((await p.$$eval('#appsGrid[bgcolor="#ffffff"] > tbody > tr', (f) => f.length)) === configured.length + 1 && (await p.$$eval('iframe[title]', (f) => f.length)) === 0, 'apps use shared white list rows and a section heading; frames have no title (no Mac tooltip)');
  // Updates: a newer shell reloads once at start; when idle later; never while something plays
  { const c = await b.newContext({ serviceWorkers: 'block' }); let loads = 0, bump = 0;
    await c.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
    await c.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/desk\//, ''); if (!f || f.endsWith('/')) f += 'index.html';
      const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); let body = fs.readFileSync(fp, 'utf8');
      if (f === 'index.html') { if (!u.search) loads++; if (bump && u.search.includes('check')) body = body.replace(/shell\.js\?v=(\d+)/, (m, n) => 'shell.js?v=' + (+n + bump)); }
      r.fulfill({ status: 200, contentType: type(f), body }); });
    const q = await c.newPage(); bump = 1; await q.goto(SITE); await q.waitForTimeout(1500);
    ok(loads === 2, 'newer shell at start: reloads once (' + loads + ')');
    await q.waitForTimeout(500); ok(loads === 2, 'no reload loop');
    bump = 2; await q.evaluate(() => { const r = p => p; }); 
    await q.frame({ name: 'notes' }) && await q.frame({ name: 'notes' }).evaluate(() => { navigator.mediaSession.playbackState = 'playing'; });
    await q.evaluate(() => consigliere.updateReady()); await q.waitForTimeout(6000);
    ok(loads === 2, 'no reload while something plays');
    await q.frame({ name: 'notes' }).evaluate(() => { navigator.mediaSession.playbackState = 'paused'; });
    await q.waitForTimeout(11000); ok(loads >= 3, 'reloads when idle (' + loads + ')');
    await c.close(); }
  // A broken app doesn't break the others
  const p2 = await ctx.newPage(); const e2 = []; p2.on('pageerror', (e) => e2.push(e.message));
  await p2.route(SITE + 'apps.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'apps.js'), 'utf8').replace('];', ', { id: "gone", name: "Gone", path: "apps/gone/", about: "Missing." }];') }));
  await p2.route(SITE + 'apps/notes/app.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'throw new Error("reader broken")' }));
  // The library depends on app.js; omit it when deliberately replacing that script.
  await p2.route(SITE + 'apps/notes/library.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await p2.goto(SITE + '#gone'); await p2.waitForTimeout(2200);
  const s2 = await p2.evaluate(() => ({ name: document.getElementById('barTitle').textContent, n: document.querySelectorAll('iframe').length }));
  ok(s2.name === 'Gone' && s2.n === configured.length + 1, 'missing app folder: shell still works');
  ok(/Gone Didn't Open/.test(await p2.frame({ name: 'gone' }).textContent('body')) && !!(await p2.frame({ name: 'gone' }).$('button')), 'missing app folder: says so, with Try Again');
  await p2.evaluate(() => { location.hash = '#routine'; }); await p2.waitForTimeout(300);
  ok(!!(await p2.frame({ name: 'routine' }).$('#tabs')), 'Routine works while Reader is broken');
  ok(e2.every((m) => m.includes('reader broken')), 'only the broken app errors: ' + e2.join(' | '));
  ok(errors.length === 0, 'no JS errors ' + errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
