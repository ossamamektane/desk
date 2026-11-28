// Consigliere shell test: node tests/shell.cjs (needs playwright). Serves the repo folder as ossamamektane.github.io/consigliere/.
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw; const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/consigliere/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html';
(async () => {
  const b = await chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {}); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  await ctx.route('https://ossamamektane.github.io/**', (r) => {
    const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/consigliere\//, '');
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
  ok(s.home && s.name === 'Consigliere' && s.hash === '#apps' && !s.apps && !s.done, 'opens on Apps (no Done, no Apps button): ' + s.name);
  ok(!(await p.$('#startMenu')) && !(await p.$('#aboutText')) && !(await p.$('#home hr')), 'no Open at Start, no version line, no line');
  const btns = await p.$$eval('#appsGrid a', (bs) => bs.map((b) => b.textContent + (b.getAttribute('href') === '#' + b.dataset.app ? '' : '?')));
  ok(btns.join() === 'Routine,Reader', 'list of links, no descriptions: ' + btns.join() + ' / ' + await p.textContent('#appsGrid'));
  await p.waitForTimeout(1500); s = await st();
  ok(s.frames.length === 2 && s.frames.every((f) => f.hidden), 'apps preload hidden behind Apps');
  await p.click('#appsGrid a[data-app="routine"]'); s = await st();
  ok(s.name === 'Routine' && s.hash === '#routine' && !s.home && s.apps, 'tap Routine: Routine, with Apps');
  ok(s.scroll <= 0, 'shell page itself never scrolls (' + s.scroll + ')');
  ok(s.frames.find((f) => f.n === 'routine').h > 700 && s.frames.find((f) => f.n === 'routine').h < 844, 'frame fills the rest of the screen: ' + s.frames.find((f) => f.n === 'routine').h);
  const routine = p.frame({ name: 'routine' }), reader = p.frame({ name: 'reader' });
  ok(!!(await routine.$('#tabs')), 'Routine runs inside');
  ok(!!(await reader.$('header')), 'Reader runs inside');
  await p.click('#appsButton'); s = await st(); ok(s.home && s.hash === '#apps', 'Apps link opens Apps');
  await p.click('#appsGrid a[data-app="routine"]'); s = await st(); ok(!s.home && s.name === 'Routine', 'tapping the open app returns to it');
  await p.click('#appsButton'); await p.keyboard.press('Escape'); s = await st(); ok(!s.home, 'Escape returns too');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="reader"]'); s = await st();
  ok(s.name === 'Reader' && s.hash === '#reader' && !s.frames.find((f) => f.n === 'reader').hidden && s.frames.find((f) => f.n === 'routine').hidden, 'switch to Reader');
  ok(!s.other, 'bar: only Apps and the app name (no other app button)');
  ok((await p.title()) === 'Reader', 'title follows the app');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="routine"]'); s = await st(); ok(s.name === 'Routine', 'back to Routine through Apps');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="reader"]'); s = await st(); ok(s.name === 'Reader', 'and to Reader');
  // Another app needs you: its count shows on Apps (and on its button in Apps), not on its own screen.
  await routine.evaluate(() => { badgeSent = -1; window.parent.postMessage({ consigliere: 'badge', count: 0 }, '*'); window.parent.postMessage({ consigliere: 'badge', count: 3 }, '*'); }); await p.waitForTimeout(150);
  ok((await p.textContent('#appsButton')) === 'Apps (3)', 'in Reader: Apps (3) for Routine: ' + await p.textContent('#appsButton'));
  await p.click('#appsButton'); ok((await p.textContent('#appsGrid a[data-app="routine"]')) === 'Routine (3)' && (await p.textContent('#appsGrid a[data-app="reader"]')) === 'Reader', 'Apps page: Routine (3), Reader');
  await p.click('#appsGrid a[data-app="routine"]'); ok((await p.textContent('#appsButton')) === 'Apps', 'in Routine: just Apps');
  await p.click('#appsButton'); await p.click('#appsGrid a[data-app="reader"]');
  // The bar always stays: in an editor or a text you still see which app you're in.
  await reader.locator('button:visible', { hasText: 'Add' }).first().click(); await p.waitForTimeout(200); s = await st();
  ok(!s.bar && s.name === 'Reader', 'bar stays (Reader) while the app shows a panel');
  await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(200); s = await st();
  ok(s.name === 'Routine' && !s.bar, 'bar follows the app that is open');
  await routine.click('#tabs [data-tab="tasks"]'); await p.waitForTimeout(200);
  await routine.locator('button:visible', { hasText: 'Add' }).first().click(); await p.waitForTimeout(200); s = await st(); ok(!s.bar && s.name === 'Routine', 'Routine editor: bar still says Routine');
  await p.evaluate(() => { location.hash = '#reader'; }); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#routine'; }); await p.waitForTimeout(100);
  ok(await routine.evaluate(() => editor.open), 'Routine still in its editor after switching back (kept alive)');
  // Sync on the Apps page: the token is entered once (shown, not hidden), every app uses it at once; each app's status shows here.
  await p.click('#appsButton'); await p.waitForTimeout(300);
  const sy = await p.evaluate(() => ({ type: document.getElementById('tokenInput').type, val: document.getElementById('tokenInput').value, repo: document.getElementById('repoText').textContent,
    tiles: [...document.querySelectorAll('[data-tile]')].map((e) => e.dataset.tile + ': ' + e.textContent), rows: [...document.querySelectorAll('[data-problem]')].filter((e) => !e.hidden).map((e) => e.dataset.problem + ': ' + e.textContent) }));
  ok(sy.type === 'text' && sy.val === 'test-token', 'token box: plain text with the saved token: ' + sy.type + ' ' + sy.val);
  ok(sy.repo === 'ossamamektane/consigliere', 'repository shown, from the site address: ' + sy.repo);
  ok(sy.tiles.length === 2 && sy.tiles.every((t) => /: Not Syncing$/.test(t)), 'each app box says how its sync is: ' + sy.tiles.join(' | '));
  ok(sy.rows.length === 2 && sy.rows.every((r) => /can't save to ossamamektane\/consigliere.*Try Again$/.test(r)), 'a problem row per app with Try Again: ' + sy.rows.join(' | '));
  await routine.evaluate(() => { window.__tries = 0; const real = syncNow; syncNow = () => { window.__tries++; return real(); }; });
  await p.click('[data-problem="routine"] button'); await p.waitForTimeout(300);
  ok(await routine.evaluate(() => window.__tries) === 1, 'Try Again makes that app sync now');
  const setTok = (v) => p.evaluate((v) => { const i = document.getElementById('tokenInput'); i.value = v; i.dispatchEvent(new Event('input')); document.getElementById('tokenSave').click(); }, v);
  await setTok('ghp_shared9876'); await p.waitForTimeout(300);
  const both = [await routine.evaluate(() => SYNC_TOKEN), await reader.evaluate(() => SYNC_TOKEN)];
  ok(both.every((t) => t === 'ghp_shared9876'), 'new token reaches every app at once: ' + both.join());
  await setTok(''); await p.waitForTimeout(400);
  const off = await p.evaluate(() => [document.getElementById('tokenNote').textContent, document.getElementById('repoText').textContent, ...[...document.querySelectorAll('[data-tile]')].map((e) => e.textContent), [...document.querySelectorAll('[data-problem]')].every((e) => e.hidden)]);
  ok(/^Not set/.test(off[0]) && off[1] === 'Needs the token' && off[2] === 'Sync Off' && off[3] === 'Sync Off' && off[4], 'no token: Sync Off on every app box, no problem rows: ' + off.join(' | '));
  await setTok('test-token'); await p.waitForTimeout(300);
  await p.click('#appsGrid a[data-app="routine"]');
  // Start: always Apps; only an address naming an app opens it.
  await p.goto(SITE); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.home, 'start again: Apps');
  await p.goto(SITE + '#routine'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.name === 'Routine' && !s.home, 'address #routine opens Routine');
  await p.goto(SITE + '#nothing'); await p.reload(); await p.waitForTimeout(600); s = await st(); ok(s.home, 'unknown address: Apps');
  await p.click('#appsGrid a[data-app="routine"]');
  await p.setViewportSize({ width: 1200, height: 700 }); await p.waitForTimeout(300); s = await st();
  ok(s.frames.every((f) => f.h < 700 && f.h > 550) && s.scroll <= 0, 'fits after resize: ' + s.frames.map((f) => f.h));
  const keys = await p.evaluate(() => Object.keys(localStorage).sort());
  ok(!keys.includes('consigliere-app') && keys.every((k) => /^(consigliere|routine|reader)-|^keys-test$/.test(k)), 'keys (the shell saves none): ' + keys.join(' '));
  ok((await p.$$eval('#appsGrid td[bgcolor]', (f) => f.length)) === 2 && (await p.$$eval('iframe[title]', (f) => f.length)) === 0, 'each app in its own white box; frames have no title (no Mac tooltip)');
  // Updates: a newer shell reloads once at start; when idle later; never while something plays
  { const c = await b.newContext({ serviceWorkers: 'block' }); let loads = 0, bump = 0;
    await c.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
    await c.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/consigliere\//, ''); if (!f || f.endsWith('/')) f += 'index.html';
      const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); let body = fs.readFileSync(fp, 'utf8');
      if (f === 'index.html') { if (!u.search) loads++; if (bump && u.search.includes('check')) body = body.replace(/shell\.js\?v=(\d+)/, (m, n) => 'shell.js?v=' + (+n + bump)); }
      r.fulfill({ status: 200, contentType: type(f), body }); });
    const q = await c.newPage(); bump = 1; await q.goto(SITE); await q.waitForTimeout(1500);
    ok(loads === 2, 'newer shell at start: reloads once (' + loads + ')');
    await q.waitForTimeout(500); ok(loads === 2, 'no reload loop');
    bump = 2; await q.evaluate(() => { const r = p => p; }); 
    await q.frame({ name: 'reader' }) && await q.frame({ name: 'reader' }).evaluate(() => { navigator.mediaSession.playbackState = 'playing'; });
    await q.evaluate(() => consigliere.updateReady()); await q.waitForTimeout(6000);
    ok(loads === 2, 'no reload while something plays');
    await q.frame({ name: 'reader' }).evaluate(() => { navigator.mediaSession.playbackState = 'paused'; });
    await q.waitForTimeout(11000); ok(loads >= 3, 'reloads when idle (' + loads + ')');
    await c.close(); }
  // A broken app doesn't break the others
  const p2 = await ctx.newPage(); const e2 = []; p2.on('pageerror', (e) => e2.push(e.message));
  await p2.route(SITE + 'apps.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'apps.js'), 'utf8').replace('];', ', { id: "gone", name: "Gone", path: "apps/gone/", about: "Missing." }];') }));
  await p2.route(SITE + 'apps/reader/app.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'throw new Error("reader broken")' }));
  await p2.goto(SITE + '#gone'); await p2.waitForTimeout(2200);
  const s2 = await p2.evaluate(() => ({ name: document.getElementById('barTitle').textContent, n: document.querySelectorAll('iframe').length }));
  ok(s2.name === 'Gone' && s2.n === 3, 'missing app folder: shell still works');
  ok(/Gone Didn't Open/.test(await p2.frame({ name: 'gone' }).textContent('body')) && !!(await p2.frame({ name: 'gone' }).$('button')), 'missing app folder: says so, with Try Again');
  await p2.evaluate(() => { location.hash = '#routine'; }); await p2.waitForTimeout(300);
  ok(!!(await p2.frame({ name: 'routine' }).$('#tabs')), 'Routine works while Reader is broken');
  ok(e2.every((m) => m.includes('reader broken')), 'only the broken app errors: ' + e2.join(' | '));
  ok(errors.length === 0, 'no JS errors ' + errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
