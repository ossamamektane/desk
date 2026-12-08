// Desk's keys (keys.js): the worker's address is entered once and every device finds it by itself; the GitHub token
// is only in the worker. Plays the worker (its /token and /github/..., like worker/worker.js), GitHub behind it,
// and raw.githubusercontent.com showing the same files (or a copy that's a little behind).
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path');
const RH = process.env.RH || path.join(__dirname, '..');
const SITE = 'https://ossamamektane.github.io/desk/', W = 'https://worker.ossamamektane.workers.dev', W2 = 'https://worker2.ossamamektane.workers.dev', W3 = 'https://worker3.ossamamektane.workers.dev';
let fails = 0, errs = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// GitHub: the data branch's files ({ path: { sha, text } }), null before there's a data branch.
let branch = null, sha = 0, deskPuts = 0, made = 0, stale = null, direct = 0, conflicts = 0;
// Each worker's GitHub token: ok | missing | wrong, or old (a worker from before sync). Not listed: nothing at that address.
const workers = { [W]: 'ok', [W2]: 'ok', [W3]: 'missing' }, asked = { repos: 0 };
const H = { 'access-control-allow-origin': '*' };
const json = (r, s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: H, body: JSON.stringify(body) });
const deskFile = () => JSON.parse(branch['data.json'].text);
function worker(r) {
  const u = new URL(r.request().url()), st = workers[u.origin], m = r.request().method();
  if (st === undefined) return r.abort();
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...H, 'access-control-allow-headers': 'Content-Type, Accept, If-None-Match', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' } });
  if (st === 'old') return json(r, 404, { message: 'Not allowed' });
  if (u.pathname === '/token') return json(r, 200, { token: st });
  if (u.pathname.startsWith('/v1/')) return json(r, 200, { results: [] });
  if (!u.pathname.startsWith('/github/')) return json(r, 404, { message: 'Not allowed' });
  if (st === 'missing') return json(r, 401, { message: 'The worker has no GitHub token (secret GITHUB_TOKEN).', token: 'missing' });
  if (st !== 'ok') return json(r, 401, { message: 'Bad credentials' });
  const p = u.pathname.slice('/github'.length), R = '/repos/ossamamektane/desk';
  if (p === '/user/repos') { asked.repos++; return json(r, 200, [{ name: 'notes', full_name: 'ossamamektane/notes', permissions: { push: true } }, { name: 'desk', full_name: 'ossamamektane/desk', permissions: { push: true }, has_pages: true }]); }
  if (p === R) return json(r, 200, { default_branch: 'main', private: false });
  if (p === R + '/branches/data') return json(r, branch ? 200 : 404, {});
  if (p === R + '/git/ref/heads/main') return json(r, 200, { object: { sha: 'm1' } });
  if (p === R + '/git/refs' && m === 'POST') { made++; branch = branch || {}; return json(r, 201, {}); }
  if (p.startsWith(R + '/contents/')) {
    const f = p.slice((R + '/contents/').length), have = branch && branch[f];
    if (m === 'GET') return have ? json(r, 200, { sha: have.sha, content: Buffer.from(have.text).toString('base64') }) : json(r, 404, { message: 'Not Found' });
    if (m === 'PUT') {
      const b = JSON.parse(r.request().postData()); if (!branch || b.branch !== 'data') return json(r, 404, { message: 'Not Found' });
      if (f === 'data.json' && conflicts > 0) { conflicts--; return json(r, 409, {}); }
      if ((have && b.sha !== have.sha) || (!have && b.sha)) return json(r, 409, {});
      branch[f] = { sha: 's' + (++sha), text: Buffer.from(b.content, 'base64').toString() }; if (f === 'data.json') deskPuts++;
      return json(r, 200, {});
    }
    if (m === 'DELETE') { const b = JSON.parse(r.request().postData()); if (!have || b.branch !== 'data' || b.sha !== have.sha || f === 'data.json') return json(r, 409, {}); delete branch[f]; return json(r, 200, {}); }
  }
  json(r, 404, { message: 'Not Found' });
}
function raw(r) {
  const f = new URL(r.request().url()).pathname.replace('/ossamamektane/desk/data/', '');
  if (stale && f === 'data.json') return r.fulfill({ status: 200, headers: H, body: stale });
  return branch && branch[f] ? r.fulfill({ status: 200, headers: H, body: branch[f].text }) : r.fulfill({ status: 404, headers: H, body: '404: Not Found' });
}
const type = (f) => (f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html');
const files = (strip) => (r) => { let f = new URL(r.request().url()).pathname.replace(strip, ''); if (!f || f.endsWith('/')) f += 'index.html'; const fp = path.join(RH, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: type(f), body: fs.readFileSync(fp) }); };
let b;
async function device(name, seed) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://ossamamektane.github.io/**', files(/^\/desk\//)); await ctx.route('https://desk.test/**', files(/^\//));
  await ctx.route('https://*.workers.dev/**', worker); await ctx.route('https://raw.githubusercontent.com/**', raw);
  await ctx.route('https://api.github.com/**', (r) => { direct++; r.abort(); });
  await ctx.addInitScript((s) => { if (!localStorage.getItem('k-test')) { localStorage.setItem('k-test', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, seed || {});
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message + ' @ ' + (((e.stack || '').match(/\/apps\/([a-z]+)\//) || [])[1] || 'desk')));
  return { ctx, p };
}
const sync = (p) => p.evaluate(() => ({ worker: document.getElementById('workerInput').value, note: document.getElementById('workerNote').textContent, token: document.getElementById('tokenText').textContent,
  help: document.getElementById('tokenHelp').hidden ? '' : document.getElementById('tokenNote').textContent, repo: document.getElementById('repoText').textContent }));
const setWorker = (p, v) => p.evaluate((v) => { const i = document.getElementById('workerInput'); i.value = v; i.dispatchEvent(new Event('input')); document.getElementById('workerSave').click(); }, v);
const app = (p, id) => p.frame({ name: id });
(async () => {
  b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  // The first device: its worker was entered here, and Desk's file doesn't have it yet.
  branch = { 'data.json': { sha: 's0', text: JSON.stringify({ app: 'Desk' }) } };
  const A = await device('A', { 'shell-worker': W });
  await A.p.goto(SITE); await A.p.waitForTimeout(2500);
  let file = deskFile();
  ok(await A.p.evaluate(() => Keys.worker()) === W && file.worker === W && file.workerAt > 0 && file.app === 'Desk', 'first device: its worker, saved in Desk\'s file: ' + JSON.stringify(file));
  const keysA = await A.p.evaluate(() => Object.keys(localStorage).filter((k) => /^shell-/.test(k)).sort().join() + ' ' + localStorage.getItem('shell-worker'));
  ok(/(?:^|,)shell-worker,shell-worker-at /.test(keysA) && keysA.endsWith(' ' + W), 'its keys: the worker and when it was set: ' + keysA);
  let s = await sync(A.p);
  ok(s.worker === W.replace(/^https:\/\//, '') && s.note === '' && s.token === 'In the worker' && !s.help && s.repo === 'ossamamektane/desk', 'Sync: ' + JSON.stringify(s));
  ok(await app(A.p, 'routine').evaluate(() => SYNC_API + ' ' + syncStatusText()) === W + '/github Synced just now.', 'the apps sync through the worker: ' + await app(A.p, 'routine').evaluate(() => SYNC_API + ' ' + syncStatusText()));
  // A new device: nothing entered, nothing saved.
  const B = await device('B');
  await B.p.goto(SITE); await B.p.waitForTimeout(2500);
  s = await sync(B.p);
  ok(s.worker === W.replace(/^https:\/\//, '') && s.note === '' && s.token === 'In the worker', 'new device, nothing entered: finds the worker in Desk\'s file: ' + JSON.stringify(s));
  ok(await app(B.p, 'routine').evaluate(() => SYNC_API + ' ' + syncStatusText()) === W + '/github Synced just now.', 'and its apps sync');
  // A new worker typed on one device: its apps use it at once; it's saved for every device; another one takes it.
  await setWorker(A.p, 'worker2.ossamamektane.workers.dev/'); await A.p.waitForTimeout(800);
  file = deskFile(); const t2 = file.workerAt;
  ok(file.worker === W2 && t2 > Date.now() - 10000 && (await sync(A.p)).note === '', 'new worker typed: saved in Desk\'s file');
  ok(await app(A.p, 'routine').evaluate(() => SYNC_API) === W2 + '/github' && await app(A.p, 'notes').evaluate(() => SYNC_API + ' ' + Keys.worker()) === W2 + '/github ' + W2, 'that device\'s apps use it at once');
  await B.p.reload(); await B.p.waitForTimeout(800);
  ok(await B.p.evaluate(() => Keys.worker()) === W2, 'another device takes the newer one');
  // The passcode: set on one device, it's in Desk's file (a slowed hash only) and another device locks with it; turned off there, it opens.
  const passcode = (p, code) => p.evaluate((code) => { if (code) { document.getElementById('passcodeSet').click(); const $ = (id) => DeskModal.get(id) || document.getElementById(id), i = $('passcodeInput'), j = $('passcodeAgain'); i.value = code; i.dispatchEvent(new Event('input')); j.value = code; j.dispatchEvent(new Event('input')); $('passcodeSave').click(); } else document.getElementById('passcodeOff').click(); }, code);
  await passcode(A.p, '2468'); await A.p.waitForTimeout(1200);
  const pc = deskFile().passcode || {};
  ok(pc.hash && pc.rounds === 20000 && pc.at > 0 && !JSON.stringify(deskFile()).includes('2468') && deskFile().worker === W2, 'passcode set: in Desk\'s file as a slowed hash only: ' + JSON.stringify(pc).slice(0, 80));
  await B.p.reload(); await B.p.waitForTimeout(1200);
  ok(await B.p.isVisible('#lockView') && await B.p.isHidden('#deskPage'), 'another device locks with it');
  await B.p.fill('#lockInput', '2468'); await B.p.click('#lockForm button'); await B.p.waitForTimeout(300);
  ok(await B.p.isVisible('#deskPage'), 'and opens with the same passcode');
  await passcode(A.p, ''); await A.p.waitForTimeout(1200); await B.p.reload(); await B.p.waitForTimeout(1200);
  ok(!deskFile().passcode.hash && await B.p.isVisible('#deskPage') && await B.p.isHidden('#lockView'), 'turned off on one device: off on the other');
  // Live / returning from the background must read GitHub, not an older raw CDN copy; a collision retries.
  stale = branch['data.json'].text; conflicts = 1;
  await passcode(A.p, '1357');
  for (let n = 0; n < 50 && (!deskFile().passcode.hash || conflicts); n++) await A.p.waitForTimeout(100);
  ok(!conflicts && !!deskFile().passcode.hash, 'passcode save retries a conflicting write');
  await B.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await B.p.waitForFunction(() => !document.getElementById('lockView').hidden, null, { timeout: 5000 }).catch(() => {});
  ok(await B.p.isVisible('#lockView'), 'on return, a new passcode arrives without reload even while raw is stale');
  await passcode(A.p, '');
  for (let n = 0; n < 50 && deskFile().passcode.hash; n++) await A.p.waitForTimeout(100);
  await B.p.evaluate(() => Keys.shareNow());
  await B.p.waitForFunction(() => document.getElementById('lockView').hidden, null, { timeout: 5000 }).catch(() => {});
  ok(await B.p.isVisible('#deskPage'), 'turning the passcode off arrives without reload even while raw is stale');
  stale = null;
  // raw.githubusercontent.com a little behind (the old address): the newer one stays, nothing saved again.
  stale = JSON.stringify({ app: 'Desk', worker: W, workerAt: 1 }); const before = deskPuts;
  await A.p.reload(); await A.p.waitForTimeout(1000);
  ok(await A.p.evaluate(() => Keys.worker()) === W2 && deskPuts === before && deskFile().worker === W2, 'an older copy of the file doesn\'t bring the old worker back');
  stale = null;
  // The worker's token: what Sync says, and what the apps say.
  const states = [['missing', 'Missing', 'Add it in Cloudflare: Workers & Pages > worker2 > Settings > Variables and Secrets > Add, type Secret, named GITHUB_TOKEN.', 'The worker has no GitHub token.'],
    ['wrong', 'Wrong or expired', 'Make a new one on GitHub, then replace GITHUB_TOKEN in Cloudflare: Workers & Pages > worker2 > Settings > Variables and Secrets.', "The worker's GitHub token is wrong or has expired."],
    ['old', 'Worker is older', 'Cloudflare deploys it from GitHub (worker/): check Workers & Pages > worker2 > Deployments.', 'The worker is out of date (Desk > Sync).']];
  for (const [st, text, help, says] of states) {
    workers[W2] = st; await A.p.reload(); await A.p.waitForTimeout(2600); s = await sync(A.p);
    const r = await app(A.p, 'routine').evaluate(() => syncStatusText()), rd = await app(A.p, 'notes').evaluate(() => syncShown.text);
    ok(s.token === text && s.help === help && r === says && rd === says, 'token ' + st + ': ' + s.token + ' / ' + s.help + ' / Routine: ' + r + ' / Notes: ' + rd);
  }
  workers[W2] = 'ok';
  // A worker typed while its token isn't there yet: only this device uses it. A newer one from another device wins.
  const C = await device('C'); await C.p.goto(SITE); await C.p.waitForTimeout(1500);
  await setWorker(C.p, W3); await C.p.waitForTimeout(800); s = await sync(C.p);
  ok(s.note === 'Only this device, until the token works.' && s.token === 'Missing' && deskFile().worker === W2, 'typed, its token missing: this device only, file unchanged: ' + JSON.stringify(s));
  await A.p.reload(); await A.p.waitForTimeout(800); await setWorker(A.p, W); await A.p.waitForTimeout(800);
  ok(deskFile().worker === W, 'meanwhile another device saved a newer one');
  await C.p.reload(); await C.p.waitForTimeout(1000);
  ok(await C.p.evaluate(() => Keys.worker()) === W && deskFile().worker === W, 'the newer one wins over the one that was never saved');
  // No site address (older Mac and iPhone apps): the repository is found through the worker, once.
  const D = await device('D', { 'shell-worker': W }); await D.p.goto('https://desk.test/'); await D.p.waitForTimeout(1500);
  ok(await D.p.evaluate(() => Keys.repo()) === 'ossamamektane/desk' && asked.repos === 1 && (await sync(D.p)).repo === 'ossamamektane/desk', 'no site address: repository found through the worker (named like the app)');
  await D.p.reload(); await D.p.waitForTimeout(600); ok(asked.repos === 1, 'found once, remembered');
  await D.p.route('https://nothing.workers.dev/**', (r) => r.abort());
  await setWorker(D.p, 'nothing.workers.dev'); await D.p.waitForTimeout(800); s = await sync(D.p);
  ok(s.repo === "Can't reach the worker" && s.token === 'Not reached' && s.help === "Check the worker's address above.", 'a worker that isn\'t there: says so: ' + JSON.stringify(s));
  await setWorker(D.p, W); await D.p.waitForTimeout(800);
  ok(await D.p.evaluate(() => Keys.repo()) === 'ossamamektane/desk' && asked.repos === 2 && (await sync(D.p)).token === 'In the worker', 'the right one again: found again');
  // Rare: storage that throws (blocked by the browser), and a browser without fetch. Keys still works, nothing breaks.
  for (const [name, script] of [['blocked storage', () => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } })], ['no fetch', () => { delete window.fetch; window.fetch = undefined; }]]) {
    const R = await device(name); const before = errs.length; await R.ctx.addInitScript(script);
    await R.p.goto(SITE); await R.p.waitForTimeout(800);
    const k = await R.p.evaluate(() => typeof Keys === 'object' && [Keys.worker(), Keys.repo(), Keys.tokenState(), document.getElementById('repoText').textContent].join('|'));
    const mine = errs.slice(before).filter((e) => !/^[^:]+: .*(routine|notes)/i.test(e)); errs.length = before;
    ok(k && mine.length === 0, name + ': Keys works, the page shows: ' + k + (mine.length ? ' / ' + mine.join('; ') : ''));
    await R.ctx.close();
  }
  ok(direct === 0, 'nothing calls GitHub directly (no token on any device): ' + direct);
  ok(errs.length === 0, 'no JS errors ' + errs.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
