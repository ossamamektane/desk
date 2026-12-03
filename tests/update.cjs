// Update test: node tests/update.cjs (needs playwright). A newer index.html on the site (any bigger ?v=) reloads Desk
// when idle: never while an editor is open, never in a loop. Each app's frame opens apps/ID/?v=N.
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw; const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html';
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), N = +/shell\.js\?v=(\d+)/.exec(INDEX)[1];
let bump = 0, loads = 0;
(async () => {
  const b = await chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {}); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  await ctx.route('https://ossamamektane.github.io/**', (r) => {
    const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/desk\//, '');
    if (!f || f.endsWith('/')) f += 'index.html';
    if (f === 'index.html') {
      if (!u.searchParams.has('check')) loads++;
      return r.fulfill({ status: 200, contentType: 'text/html', body: INDEX.replace('shell.js?v=' + N, 'shell.js?v=' + (N + bump)) });
    }
    const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
    r.fulfill({ status: 200, contentType: type(f), body: fs.readFileSync(fp) });
  });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  // The shell looks at most every 15 seconds and reloads after 10 idle ones: the page's clock moves on instead of waiting.
  const later = (ms) => p.evaluate((ms) => { const now = Date.now; Date.now = () => now() + ms; }, ms);
  const look = async () => { await later(16000); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(1200); };
  await p.goto(SITE); await p.waitForTimeout(1500);
  ok(loads === 1, 'opens once');
  await look(); ok(loads === 1, 'same site: no reload');
  bump = 1; await look();
  ok(loads === 2 && await p.evaluate((n) => document.querySelector('script[src^="shell.js"]').getAttribute('src') === 'shell.js?v=' + n, N + 1), 'newer site, idle: reloads once, with the newer page');
  await look(); await look(); ok(loads === 2, 'then stays (no loop)');
  await p.waitForTimeout(2000);
  await p.click('#appLinks a[data-app="routine"]'); const routine = p.frame({ name: 'routine' });
  await routine.evaluate(() => { location.hash = '#tasks'; }); await p.waitForTimeout(200); await routine.click('#addTask2'); await p.waitForTimeout(300);
  bump = 2; await look(); await look();
  ok(loads === 2 && await routine.evaluate(() => (window.DeskModal && DeskModal.isOpen() || !(document.getElementById('editor')||{hidden:true}).hidden)), 'editor open: waits (nothing lost)');
  await routine.evaluate(() => closeEditor()); await look();
  ok(loads === 3, 'editor closed, idle: reloads');
  // Reload at start: a page opened from an old copy gets the newer one right away, once.
  bump = 3; await p.evaluate(() => sessionStorage.clear());
  await p.route('**/desk/', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: INDEX.replace('shell.js?v=' + N, 'shell.js?v=' + (N + 2)) }), { times: 1 });
  await p.goto('about:blank'); loads = 0; await p.goto(SITE + '#apps'); await p.waitForTimeout(2500);
  ok(await p.evaluate((n) => document.querySelector('script[src^="shell.js"]').getAttribute('src') === 'shell.js?v=' + n, N + 3), 'opened from an old copy: the newer page right away');
  ok(loads === 1, 'once (' + loads + ')');
  const srcs = await p.evaluate(() => CONSIGLIERE_APPS.map((a) => [a.v, (document.querySelector('iframe[name="' + a.id + '"]') || {}).getAttribute ? document.querySelector('iframe[name="' + a.id + '"]').getAttribute('src') : '']));
  ok(srcs.every(([v, s]) => v > 0 && s === 'apps/' + s.split('/')[1] + '/?v=' + v), 'frames: apps/ID/?v=N ' + srcs.map((x) => x[1]).join(' '));
  ok(errors.length === 0, 'no JS errors ' + errors.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
