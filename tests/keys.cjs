// The repository is found with the token where the site address doesn't say it (older Mac and iPhone apps).
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path');
const RH = process.env.RH || '/data/outputs/consigliere';
let fails = 0, errs = [], status = 200, asked = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://consigliere.test/**', (r) => { let f = new URL(r.request().url()).pathname; if (f.endsWith('/')) f += 'index.html'; const fp = path.join(RH, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html', body: fs.readFileSync(fp) }); });
  await ctx.route('https://api.github.com/**', (r) => { const u = new URL(r.request().url()); const send = (s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (u.pathname === '/user/repos') { asked++; return status !== 200 ? send(status, {}) : send(200, [{ name: 'notes', full_name: 'ossamamektane/notes', permissions: { push: true } }, { name: 'old', full_name: 'someone/old', permissions: { push: false } }, { name: 'consigliere', full_name: 'ossamamektane/consigliere', permissions: { push: true }, has_pages: true }]); }
    send(404, {}); });
  await ctx.addInitScript(() => { if (!localStorage.getItem('k-test')) { localStorage.setItem('k-test', '1'); localStorage.setItem('consigliere-github-token', 'tok1'); } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://consigliere.test/'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => Keys.repo()) === 'ossamamektane/consigliere' && asked === 1, 'no site address: repository found with the token (named like the app, of the ones it can save to)');
  ok(await p.textContent('#repoText') === 'ossamamektane/consigliere', 'Sync shows it: ' + await p.textContent('#repoText'));
  await p.click('#appsGrid a[data-app="routine"]'); await p.waitForTimeout(1200);
  const fr = p.frame({ name: 'routine' });
  ok(await fr.evaluate(() => SYNC_REPO) === 'ossamamektane/consigliere', 'apps use the found repository');
  await p.reload(); await p.waitForTimeout(600); ok(asked === 1, 'found once, remembered (not asked again on start)');
  status = 401; await p.evaluate(() => Keys.save('token', 'bad')); await p.waitForTimeout(500);
  ok(await p.evaluate(() => Keys.repo() === '' && Keys.problem() === 'token') && await p.textContent('#repoText') === 'Check the token', 'new wrong token: repository forgotten, says to check the token');
  status = 200; await p.evaluate(() => Keys.save('token', 'tok2')); await p.waitForTimeout(500);
  ok(await p.evaluate(() => Keys.repo()) === 'ossamamektane/consigliere', 'right token: found again');
  await p.evaluate(() => Keys.save('token', '')); await p.waitForTimeout(300);
  ok(await p.textContent('#repoText') === 'Needs the token', 'no token: ' + await p.textContent('#repoText'));
  ok(errs.length === 0, 'no JS errors ' + errs.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
