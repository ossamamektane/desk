const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path');
const SITE = 'https://ossamamektane.github.io/consigliere/apps/routine/';
const TOKEN = 'Bearer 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';
require('./keys-env.cjs')(chromium, TOKEN.slice(7));
const data = fs.readFileSync('/data/outputs/routine-my-data.json', 'utf8');
let errors = [], fails = 0, file = null, branch = false, commits = 0, down = false;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const site = async (route) => { const u = new URL(route.request().url()); let f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; const fp = path.join('/data/outputs/routine-web', f); if (!fs.existsSync(fp)) return route.fulfill({ status: 404, body: '' }); route.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html', body: fs.readFileSync(fp) }); };
const api = async (route) => {
  const req = route.request(), u = new URL(req.url()), m = req.method(), P = u.pathname.replace('/repos/ossamamektane/consigliere', '/repos/ossamamektane/routine').replace('/contents/apps/routine/data.json', '/contents/data.json');
  const send = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (down) return route.abort();
  if (req.headers()['authorization'] !== TOKEN) return send(401, {});
  const R = '/repos/ossamamektane/routine';
  if (P === R) return send(200, { default_branch: 'main' });
  if (P === R + '/branches/data') return send(branch ? 200 : 404, {});
  if (P === R + '/git/ref/heads/main') return send(200, { object: { sha: 'm1' } });
  if (P === R + '/git/refs' && m === 'POST') { branch = true; return send(201, {}); }
  if (P === R + '/contents/data.json' && m === 'GET') return branch && file && u.searchParams.get('ref') === 'data' ? send(200, { sha: file.sha, content: file.content }) : send(404, {});
  if (P === R + '/contents/data.json' && m === 'PUT') { const b = JSON.parse(req.postData()); if (!branch || b.branch !== 'data') return send(404, {}); if ((file && b.sha !== file.sha) || (!file && b.sha)) return send(409, {}); file = { sha: 's' + (++commits), content: b.content }; return send(200, {}); }
  send(404, {});
};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const dev = async (name, seed) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Africa/Casablanca', serviceWorkers: 'block' });
    await ctx.route('https://ossamamektane.github.io/**', site); await ctx.route('https://api.github.com/**', api);
    if (seed) await ctx.addInitScript((d) => { if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', d); }, data);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(name + ': ' + e.message)); p.on('dialog', (d) => d.accept());
    return { ctx, p };
  };
  const payload = (p) => p.evaluate(() => sameText(Object.assign(syncPayload(), { activity: [] })));
  const text = (p) => p.evaluate(() => syncStatusText());
  const settle = (p) => p.evaluate(async () => { await new Promise((r) => setTimeout(r, 4500)); for (let i = 0; syncBusy && i < 200; i++) await new Promise((r) => setTimeout(r, 50)); });
  const A = await dev('A', true); await A.p.goto(SITE + '#settings'); await A.p.waitForTimeout(1500);
  ok(branch && file, 'first device: branch made and data.json saved by itself');
  const saved = JSON.parse(Buffer.from(file.content, 'base64').toString());
  ok(saved.items.length === JSON.parse(data).items.length && saved.app === 'Routine', 'data.json is a readable backup (' + saved.items.length + ' items)');
  ok((await text(A.p)) === 'Synced just now.', 'status: ' + await text(A.p));
  const B = await dev('B', false); await B.p.goto(SITE); await B.p.waitForTimeout(1500);
  ok(await payload(A.p) === await payload(B.p), 'new device: everything there on opening, no password');
  ok(!(await B.p.textContent('#todayBody')).includes('Nothing Today'), 'Today shows tasks and bills');
  const ids = await A.p.evaluate(() => visible().slice(0, 3).map((i) => i.id));
  await B.p.evaluate((id) => mutate(id, (i) => { i.title = 'From B'; }), ids[0]); await settle(B.p);
  await A.p.evaluate(() => syncNow()); await A.p.waitForTimeout(300);
  ok(await A.p.evaluate((id) => findItem(id).title, ids[0]) === 'From B', 'change on B shows on A');
  // Settings sync too (no "this device only"): 24-Hour Time and Badges changed on B show on A.
  await B.p.evaluate(() => { for (const id of ['pref24', 'prefBadge']) { const c = document.getElementById(id); c.checked = !c.checked; c.dispatchEvent(new Event('change')); } }); await settle(B.p);
  await A.p.evaluate(() => syncNow()); await A.p.waitForTimeout(300);
  const sb = await B.p.evaluate(() => [db.settings.hour24, db.settings.badge]), sa = await A.p.evaluate(() => [db.settings.hour24, HOUR24, document.getElementById('pref24').checked, db.settings.badge, document.getElementById('prefBadge').checked]);
  ok(sa[0] === sb[0] && sa[1] === sb[0] && sa[2] === sb[0] && sa[3] === sb[1] && sa[4] === sb[1], 'settings changed on B show on A: ' + JSON.stringify([sb, sa]));
  // An older copy kept Reminders, Badges and 24-Hour Time on the device: moved into the synced settings once.
  { const C = await dev('C', true); await C.ctx.addInitScript(() => { if (!localStorage.getItem('moved-test')) { localStorage.setItem('moved-test', '1'); localStorage.setItem('routine-prefs', JSON.stringify({ reminders: false, badge: false, hour24: true, tab: 'today' })); } });
    down = true; await C.p.goto(SITE); await C.p.waitForTimeout(800); down = false; // offline, so the synced copy doesn't replace them
    const m = await C.p.evaluate(() => [db.settings.reminders, db.settings.badge, db.settings.hour24, 'reminders' in JSON.parse(localStorage.getItem('routine-prefs')), 'reminders' in JSON.parse(localStorage.getItem('routine-data')).settings]);
    ok(m.join() === 'false,false,true,false,true', 'old device-only settings moved into synced settings: ' + m.join()); await C.ctx.close(); }
  down = true;
  await A.p.evaluate((id) => deleteItem(id), ids[1]); await B.p.evaluate((id) => mutate(id, (i) => { i.title = 'B newest'; }), ids[2]);
  await settle(A.p); ok((await text(A.p)).includes("Couldn't reach"), 'outage status');
  down = false;
  await A.p.evaluate(() => syncNow()); await B.p.evaluate(() => syncNow()); await A.p.evaluate(() => syncNow());
  ok(await payload(A.p) === await payload(B.p), 'merged after outage');
  for (let r = 0; r < 4; r++) { await Promise.all([A.p.evaluate((id) => mutate(id, (i) => { i.note = 'A' + Math.random(); }), ids[0]), B.p.evaluate((id) => mutate(id, (i) => { i.note = 'B' + Math.random(); }), ids[2])]); await Promise.all([A.p.evaluate(() => syncNow()), B.p.evaluate(() => syncNow())]); }
  await settle(A.p); await settle(B.p); await A.p.evaluate(() => syncNow()); await B.p.evaluate(() => syncNow()); await A.p.evaluate(() => syncNow());
  ok(await payload(A.p) === await payload(B.p), 'converged after racing');
  const c = commits; await A.p.evaluate(() => syncNow()); await B.p.evaluate(() => syncNow()); ok(commits === c, 'no commit when nothing changed');
  await A.ctx.setOffline(true); await A.p.evaluate(() => mutate(visible()[0].id, (i) => { i.note = 'offline'; })); await settle(A.p);
  ok((await text(A.p)).includes('Offline'), 'offline status');
  await A.ctx.setOffline(false); await A.p.waitForTimeout(700); await settle(A.p); await B.p.evaluate(() => syncNow());
  ok(await payload(A.p) === await payload(B.p), 'offline change saved when back');
  ok(errors.length === 0, 'no JS errors ' + errors.join(' ; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', '· commits:', commits);
  await b.close();
})().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
