// Desk shell test: node tests/shell.cjs (needs playwright). Serves the repo folder as ossamamektane.github.io/desk/.
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw; const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/';
const configured = require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'apps.js'), 'utf8') + '; APPS').map((a) => { const id = a.path.split('/').filter(Boolean).pop(); return { ...a, id, name: a.name || id[0].toUpperCase() + id.slice(1) }; });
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
    other: document.getElementById('otherButton') ? 'there' : '', done: !!document.getElementById('doneButton'),
    frames: [...document.querySelectorAll('iframe')].map((f) => ({ n: f.name, hidden: f.hidden, h: +f.height })), scroll: document.documentElement.scrollHeight - innerHeight, sync: !document.getElementById('syncView').hidden }));
  const links = () => p.$$eval('#appLinks a', (as) => as.filter((a) => !a.hidden).map((a) => a.textContent.replace(/\u00a0/g, ' ')));
  await p.goto(SITE); await p.waitForTimeout(800);
  let s = await st();
  // The bar, laid out like thefacebook's from 2005, in black and white: Desk on the left, every app on the right, a
  // black line, then the page's name with the app's tabs on its right.
  ok(s.name === 'Routine' && s.hash === '#routine' && !s.sync && !s.done, 'opens on the first app, Routine (no page of apps): ' + s.name + ' ' + s.hash);
  ok(!(await p.$('#startMenu')) && !(await p.$('#aboutText')) && !(await p.$('#home')) && !(await p.$('#appsButton')), 'no Open at Start, no version line, no Apps page or button');
  ok(await p.$eval('#barTable', (t) => t.getAttribute('bgcolor') === '#ffffff' && t.getAttribute('frame') === 'below' && t.getAttribute('bordercolor') === '#000000' && t.rows[0].cells[0].textContent === 'Desk'
    && getComputedStyle(t.querySelector('font[size="5"] b')).color === 'rgb(0, 0, 0)' && getComputedStyle(t).borderBottomColor === 'rgb(0, 0, 0)' && t.querySelector('a[aria-current] table').getBoundingClientRect().bottom === t.getBoundingClientRect().bottom - 1), 'bar: white, Desk in big black letters on the left, the current app standing on a black line');
  const hrefs = await p.$$eval('#appLinks a[data-app]', (as) => as.map((a) => a.textContent + (a.getAttribute('href') === '#' + a.dataset.app ? '' : '?')));
  ok(hrefs.join() === configured.map(a => a.name).join(), 'a link per configured app, in order, to its address: ' + hrefs.join());
  ok(await p.$eval('#appLinks a', (a) => getComputedStyle(a).color === 'rgb(0, 0, 0)' && getComputedStyle(a).textDecorationLine === 'none'), 'links black, not underlined');
  ok(await p.$eval('#titleBar', (t) => t.contains(document.getElementById('barTitle')) && t.getAttribute('bgcolor') === '#ffffff' && getComputedStyle(t).borderBottomColor === 'rgb(0, 0, 0)' && t.rows[0].cells[1].contains(document.getElementById('fixedTabs'))
    && document.getElementById('fixedTabs').getBoundingClientRect().top < document.getElementById('barTitle').getBoundingClientRect().bottom), 'the page\'s name under it, the app\'s tabs on its right, in the same line, a black line under them');
  ok(await p.$eval('#titleBar', (t) => getComputedStyle(t).borderBottomWidth === '3px' && Math.round(t.querySelector('#fixedTabs a[aria-current] table').getBoundingClientRect().bottom) === Math.round(t.getBoundingClientRect().bottom) - 3), 'the current tab stands on the header\'s 3px black line, like thefacebook\'s tabs');
  await p.waitForTimeout(1500); s = await st();
  ok(s.frames.length === configured.length && s.frames.every((f) => f.hidden === (f.n !== 'routine')), 'the other apps preload hidden');
  ok(s.scroll <= 0, 'shell page itself never scrolls (' + s.scroll + ')');
  ok(s.frames.find((f) => f.n === 'routine').h > 700 && s.frames.find((f) => f.n === 'routine').h < 844, 'frame fills the rest of the screen: ' + s.frames.find((f) => f.n === 'routine').h);
  const routine = p.frame({ name: 'routine' }), notes = p.frame({ name: 'notes' });
  ok(!!(await routine.$('#tabs')), 'Routine runs inside');
  ok(!!(await p.frame({name:'belongings'}).$('#list')) && !!(await p.frame({name:'shops'}).$('#list')), 'new catalogs run inside Desk');
  ok(!!(await notes.$('header')), 'Notes runs inside');
  await p.click('#appLinks a[data-app="routine"]'); s = await st(); ok(!s.sync && s.name === 'Routine' && s.hash === '#routine', 'tapping the open app keeps it');
  await p.click('#appLinks a[data-app="notes"]'); s = await st();
  ok(s.name === 'Notes' && s.hash === '#notes' && !s.frames.find((f) => f.n === 'notes').hidden && s.frames.find((f) => f.n === 'routine').hidden, 'switch to Notes');
  ok(!s.other, 'bar: Desk, the apps and the page name (no other button)');
  ok((await p.title()) === 'Notes - Desk', 'title follows the app: App - Desk');
  await p.click('#appLinks a[data-app="routine"]'); s = await st(); ok(s.name === 'Routine', 'back to Routine');
  await p.click('#appLinks a[data-app="notes"]'); s = await st(); ok(s.name === 'Notes', 'and to Notes');
  // What needs you shows on its app's link, "Routine (3)", in that app too (like a mail app's Inbox (3)); name and count never part.
  await routine.evaluate(() => { badgeSent = -1; window.parent.postMessage({ consigliere: 'badge', count: 0 }, '*'); window.parent.postMessage({ consigliere: 'badge', count: 3 }, '*'); }); await p.waitForTimeout(150);
  let ls = await links(); ok(ls[0] === 'Routine (3)' && ls[1] === 'Notes', 'in Notes: Routine (3): ' + ls.join(' | '));
  ok(/^Routine\u00a0\(3\)$/.test(await p.textContent('#appLinks a[data-app="routine"]')), 'name and count stay together (no break between)');
  // (Shown again, Routine sends its own count first: none here.)
  await p.click('#appLinks a[data-app="routine"]'); await p.waitForTimeout(400); await routine.evaluate(() => { window.parent.postMessage({ consigliere: 'badge', count: 3 }, '*'); }); await p.waitForTimeout(150);
  ls = await links(); ok(ls[0] === 'Routine (3)', 'in Routine too: ' + ls[0]);
  await routine.evaluate(() => { window.parent.postMessage({ consigliere: 'badge', count: 0 }, '*'); }); await p.waitForTimeout(150);
  ls = await links(); ok(ls[0] === 'Routine', 'nothing waiting: just Routine');
  await p.click('#appLinks a[data-app="notes"]');
  // The bar always stays: in an editor or a text you still see which app you're in.
  await notes.locator('button:visible', { hasText: 'Add' }).first().click(); await p.waitForTimeout(200); s = await st();
  ok(!s.bar && s.name === 'Notes', 'bar stays (Notes) while the app shows a panel');
  await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(200); s = await st();
  ok(s.name === 'Routine' && !s.bar, 'bar follows the app that is open');
  await p.click('#fixedTabs [data-tab="tasks"]'); await p.waitForTimeout(200);
  await p.frameLocator('iframe[name=routine]').locator('#addTask2').click(); await p.waitForTimeout(200); s = await st(); ok(!s.bar && s.name === 'Routine', 'Routine editor: bar still says Routine');
  await p.evaluate(() => { location.hash = '#notes'; }); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(100);
  ok(!(await routine.evaluate(() => editor.open)) && await routine.locator('#tab-today').isVisible(), 'Routine returns to Today after switching apps');
  // Sync: a link in the bar while something needs fixing (here GitHub answers nothing, so every app's sync fails). Its page:
  // the worker's address (shown, saved for every device), whether its GitHub token works, the repository, each app's problem.
  ok((await links()).slice(-1)[0] === 'Sync', 'Sync link in the bar while something needs fixing: ' + (await links()).join(' | '));
  await p.click('#syncLink'); await p.waitForTimeout(300); s = await st();
  ok(s.sync && s.name === 'Settings' && s.hash === '#sync' && s.frames.every((f) => f.hidden), 'Sync link opens Desk\'s Settings: ' + s.name + ' ' + s.hash);
  const sy = await p.evaluate(() => ({ type: document.getElementById('workerInput').type, val: document.getElementById('workerInput').value, note: document.getElementById('workerNote').textContent,
    token: document.getElementById('tokenText').textContent, help: document.getElementById('tokenHelp').hidden, repo: document.getElementById('repoText').textContent,
    tiles: [...document.querySelectorAll('[data-tile]')].map((e) => e.dataset.tile + ': ' + e.textContent), rows: [...document.querySelectorAll('[data-problem]')].filter((e) => !e.hidden).map((e) => e.dataset.problem + ': ' + e.textContent) }));
  ok(sy.type === 'text' && sy.val === 'worker.ossamamektane.workers.dev' && sy.note === '', 'worker box: the saved address, every device uses it: ' + sy.type + ' ' + sy.val + ' / ' + sy.note);
  ok(sy.token === 'In the worker' && sy.help, 'token row: in the worker, nothing to do: ' + sy.token);
  ok(!(await p.$('input[type="password"]:not(#passcodeInput):not(#lockInput), #tokenInput, #passInput')), 'no token box (the only password boxes are Desk\'s own passcode)');
  ok(sy.repo === 'ossamamektane/desk', 'repository shown, from the site address: ' + sy.repo);
  ok(sy.tiles.length === 0, 'no sync status beside the apps');
  ok(await p.evaluate(() => !document.getElementById('syncTable').hidden && !document.getElementById('syncView').hidden), 'Sync shows what needs fixing');
  ok(sy.rows.length === configured.length && sy.rows.every((r) => /Try Again$/.test(r)), 'a problem row per app with Try Again: ' + sy.rows.join(' | '));
  await routine.evaluate(() => { window.__tries = 0; const real = syncNow; syncNow = () => { window.__tries++; return real(); }; });
  await p.click('[data-problem="routine"] button'); await p.waitForTimeout(300);
  ok(await routine.evaluate(() => window.__tries) === 1, 'Try Again makes that app sync now');
  const setWorker = (v) => p.evaluate((v) => { const i = document.getElementById('workerInput'); i.value = v; i.dispatchEvent(new Event('input')); document.getElementById('workerSave').click(); }, v);
  await p.route('https://worker2.example.workers.dev/**', (r) => r.abort());
  await setWorker(' worker2.example.workers.dev/tts '); await p.waitForTimeout(600);
  const both = [await routine.evaluate(() => SYNC_API), await notes.evaluate(() => SYNC_API)];
  ok(both.every((t) => t === 'https://worker2.example.workers.dev/github'), 'new worker (tidied) reaches every app at once: ' + both.join());
  const two = await p.evaluate(() => [document.getElementById('workerNote').textContent, document.getElementById('tokenText').textContent, document.getElementById('tokenNote').textContent, document.getElementById('tokenHelp').hidden]);
  ok(two[0] === 'Only this device, until the token works.' && two[1] === 'Not reached' && two[2] === "Check the worker's address above." && !two[3], 'a worker that isn\'t there: this device only, says to check the address: ' + two.join(' | '));
  const empty = await p.evaluate(() => { const i = document.getElementById('workerInput'); i.value = ' '; i.dispatchEvent(new Event('input')); const d = document.getElementById('workerSave').disabled; document.getElementById('workerSave').click(); return [d, Keys.worker()]; });
  ok(empty[0] && empty[1] === 'https://worker2.example.workers.dev', 'an empty box can\'t be saved (the worker is replaced, never removed): ' + empty.join());
  await setWorker('https://worker.ossamamektane.workers.dev'); await p.waitForTimeout(600);
  const back = await p.evaluate(() => [document.getElementById('workerNote').textContent, document.getElementById('tokenText').textContent, document.getElementById('repoText').textContent]);
  ok(back[0] === '' && back[1] === 'In the worker' && back[2] === 'ossamamektane/desk', 'the right worker again: every device, token in the worker: ' + back.join(' | '));
  await p.keyboard.press('Escape'); s = await st(); ok(!s.sync && s.name === 'Routine', 'Escape goes back to the app: ' + s.name);
  await p.click('#syncLink'); await p.click('#appLinks a[data-app="notes"]'); s = await st(); ok(!s.sync && s.name === 'Notes', 'and so does an app\'s link');
  // Start: the first app; an address naming an app opens it, #sync opens Sync; old #apps (the page of apps) the first app.
  await p.goto(SITE); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Routine' && s.hash === '#routine', 'start again: Routine');
  await p.goto(SITE + '#notes'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Notes' && !s.sync, 'address #notes opens Notes');
  await p.goto(SITE + '#sync'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.sync && s.name === 'Settings', 'address #sync opens Desk\'s Settings');
  await p.goto(SITE + '#apps'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Routine' && s.hash === '#routine', 'old address #apps: Routine');
  await p.goto(SITE + '#nothing'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Routine' && !s.sync, 'unknown address: Routine');
  await p.setViewportSize({ width: 1200, height: 700 }); await p.waitForTimeout(300); s = await st();
  ok(s.frames.every((f) => f.h < 700 && f.h > 500) && s.scroll <= 0, 'fits after resize: ' + s.frames.map((f) => f.h));
  // Wide: Desk in a 720-wide column as tall as the window between 1px black lines (a popup's border); right of the
  // middle with Desk's name, its apps and a code to open it on a phone on the left when there's room, else in the middle.
  const wide = () => p.evaluate(() => {
    const box = document.getElementById('deskBox').getBoundingClientRect(), side = document.getElementById('deskSide');
    const lines = [...document.getElementById('deskPage').rows[0].cells].filter((c) => c.getAttribute('bgcolor') === '#000000').map((c) => !c.hidden && Math.round(c.getBoundingClientRect().width) + ':' + Math.round(c.getBoundingClientRect().height));
    return { left: box.left, right: innerWidth - box.right, w: box.width, top: box.top, lines, bg: document.body.getAttribute('bgcolor'),
      side: !side.hidden && side.firstChild && !side.firstChild.hidden ? side.textContent : '', code: !!side.querySelector('img[src^="data:image/svg+xml"]') };
  });
  let lay = await wide();
  ok(Math.abs(lay.left - lay.right) <= 1 && lay.w === 720 && lay.top === 0 && lay.lines.join() === '1:700,1:700' && !lay.side && lay.bg === '#ffffff', '1200 wide: 720 column in the middle, the window\'s height, between 1px black lines: ' + JSON.stringify(lay));
  await p.setViewportSize({ width: 1400, height: 700 }); await p.waitForTimeout(300); lay = await wide(); s = await st();
  ok(lay.w === 720 && Math.abs(lay.left / (lay.left + lay.right) - 0.65) < 0.01 && lay.lines.join() === '1:700,1:700', '1400 wide: right of the middle, 65% of the room on its left: ' + Math.round(lay.left) + '/' + Math.round(lay.right));
  ok(lay.side.startsWith('Desk') && configured.every((a) => lay.side.includes(a.name)) && lay.code, 'and there: Desk\'s name, its apps, a code to open it on a phone: ' + lay.side);
  ok(s.frames.every((f) => f.h < 700 && f.h > 500) && s.scroll <= 0, '1400: fits, nothing scrolls');
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); lay = await wide();
  ok(lay.w === 390 && lay.lines.every((l) => l === false) && !lay.side && lay.bg === '#f2f2f7', 'phone: the whole width, no lines, no side');
  const keys = await p.evaluate(() => Object.keys(localStorage).sort());
  ok(keys.every((k) => new RegExp('^(shell|' + configured.map((a) => a.id).join('|') + ')-|^keys-test$').test(k)), 'keys: Desk\'s own (shell-) and each app\'s (named after its id), nothing under a former name: ' + keys.join(' '));
  ok((await p.$$eval('iframe[title]', (f) => f.length)) === 0, 'frames have no title (no Mac tooltip)');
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
  await p2.route(SITE + 'apps.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'apps.js'), 'utf8').replace('];', ', { path: "apps/gone/" }];') }));
  await p2.route(SITE + 'apps/notes/app.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'throw new Error("notes broken")' }));
  // The library depends on app.js; omit it when deliberately replacing that script.
  await p2.route(SITE + 'apps/notes/library.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await p2.goto(SITE + '#gone'); await p2.waitForTimeout(2200);
  const s2 = await p2.evaluate(() => ({ name: document.getElementById('barTitle').textContent, n: document.querySelectorAll('iframe').length }));
  ok(s2.name === 'Gone' && s2.n === configured.length + 1, 'missing app folder: shell still works');
  ok(/Gone Didn't Open/.test(await p2.frame({ name: 'gone' }).textContent('body')) && !!(await p2.frame({ name: 'gone' }).$('button')), 'missing app folder: says so, with Try Again');
  await p2.evaluate(() => { location.hash = '#routine'; }); await p2.waitForTimeout(300);
  ok(!!(await p2.frame({ name: 'routine' }).$('#tabs')), 'Routine works while Reader is broken');
  ok(e2.every((m) => m.includes('notes broken')), 'only the broken app errors: ' + e2.join(' | '));
  ok(errors.length === 0, 'no JS errors ' + errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
