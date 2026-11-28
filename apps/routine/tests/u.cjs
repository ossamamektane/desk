const { chromium } = require('/vercel/sandbox/node_modules/playwright');
require('./keys-env.cjs')(chromium, 'test-token');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext(); let loads = 0, bump = false;
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}', headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route('https://ossamamektane.github.io/**', (route) => { const u = new URL(route.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; let body = fs.readFileSync(path.join('/data/outputs/routine-web', f), 'utf8'); if (f === 'index.html') { if (!u.search) loads++; if (bump && u.search) body = body.replace(/\?v=(\d+)/g, (m, n) => '?v=' + (+n + 1)); } route.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://ossamamektane.github.io/consigliere/apps/routine/'); await p.waitForTimeout(800);
  console.log('same version: loads', loads, '(expect 1)');
  bump = true; await p.reload(); await p.waitForTimeout(1500);
  console.log('newer on server: loads', loads, '(expect 3 = reload + one auto reload, not a loop)');
  console.log('service workers:', await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 'errors:', errs);
  await b.close();
})();
