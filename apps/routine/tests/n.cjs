const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path');
const SITE = 'https://ossamamektane.github.io/consigliere/apps/routine/';
const TOKEN = 'Bearer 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';
require('./keys-env.cjs')(chromium, TOKEN.slice(7));
const data = fs.readFileSync('/data/outputs/routine-my-data.json', 'utf8');
let errors = [], fails = 0, file = null, branch = false, commits = 0, down = false;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const site = async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes('/native/')) { const np = path.join('/data/outputs/righthand-shell', u.pathname.slice(u.pathname.indexOf('/native/'))); return route.fulfill(fs.existsSync(np) ? { status: 200, contentType: 'text/plain', body: fs.readFileSync(np) } : { status: 404, body: '' }); } let f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; const fp = path.join('/data/outputs/routine-web', f); if (!fs.existsSync(fp)) return route.fulfill({ status: 404, body: '' }); route.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html', body: fs.readFileSync(fp) }); };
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
  const bridge = fs.readFileSync('/data/outputs/righthand-shell/native/Shared/bridge.js', 'utf8');
  const NEWEST = +/let SHELL = (\d+)/.exec(fs.readFileSync('/data/outputs/righthand-shell/native/Shared/Core.swift', 'utf8'))[1]; // the app build on the site
  const nativeDev = async (name, nat, shell = NEWEST) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Africa/Casablanca', serviceWorkers: 'block' });
    await ctx.route('https://ossamamektane.github.io/**', site); await ctx.route('https://api.github.com/**', api);
    await ctx.exposeBinding('__native', (src, m) => { nat.msgs.push(m); if (m.type === 'store') nat.store[m.key] = m.value; if (m.type === 'unstore') delete nat.store[m.key]; });
    // ROUTINE_SAVED is deliberately empty: the page must get the data from prompt (the app's live copy).
    await ctx.addInitScript({ content: 'window.webkit={messageHandlers:{routine:{postMessage:function(m){window.__native(m)}}}};var ROUTINE_SAVED={};var ROUTINE_APP={"platform":"ios","shell":' + shell + ',"site":"https://ossamamektane.github.io/consigliere/"};\n' + bridge });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    p.on('dialog', (d) => d.type() === 'prompt' && d.message() === 'routine:storage' ? d.accept(JSON.stringify(nat.store)) : d.accept());
    return { ctx, p };
  };
  const payload = (p) => p.evaluate(() => sameText(Object.assign(syncPayload(), { activity: [] })));
  const settle = (p) => p.evaluate(async () => { await new Promise((r) => setTimeout(r, 4500)); for (let i = 0; syncBusy && i < 200; i++) await new Promise((r) => setTimeout(r, 50)); });
  const nat = { store: { 'routine-data': data, 'consigliere-github-token': TOKEN.slice(7) }, msgs: [] };
  let A = await nativeDev('A', nat); await A.p.goto(SITE); await A.p.waitForTimeout(1500);
  ok(await A.p.evaluate(() => visible().length) === 29, 'app: 29 items from the app copy');
  ok(nat.msgs.some((m) => m.type === 'ready'), 'app: page says ready');
  ok(await A.p.evaluate(() => document.getElementById('updateRow').hidden), 'app: no update row when app is current');
  ok(await A.p.evaluate(() => localStorage.getItem('routine-data') !== null && !Object.prototype.hasOwnProperty.call(Storage.prototype, 'zz')), 'app: localStorage is the app copy');
  ok(branch && file, 'app: first sync saved data.json');
  const ids = await A.p.evaluate(() => visible().slice(0, 3).map((i) => i.id));
  await A.p.evaluate((id) => mutate(id, (i) => { i.title = 'Edited in app'; }), ids[0]); await A.p.waitForTimeout(200);
  ok(JSON.parse(nat.store['routine-data']).items.find((i) => i.id === ids[0]).title === 'Edited in app', 'app: edit reaches the app copy at once');
  await A.p.evaluate(() => { window.__marker = 1; }); await A.p.reload(); await A.p.waitForTimeout(1200);
  ok(await A.p.evaluate((id) => findItem(id).title, ids[0]) === 'Edited in app', 'app: edit kept after reload (fresh data via prompt)');
  await A.ctx.close(); A = await nativeDev('A', nat); await A.p.goto(SITE); await A.p.waitForTimeout(1500);
  ok(await A.p.evaluate((id) => findItem(id).title, ids[0]) === 'Edited in app', 'app: edit kept after quitting and opening again');
  const B = await dev('B', false); await B.p.goto(SITE); await B.p.waitForTimeout(1500);
  ok(await payload(A.p) === await payload(B.p), 'browser B gets the app\'s data');
  await B.p.evaluate((id) => mutate(id, (i) => { i.title = 'From browser'; }), ids[1]); await settle(B.p);
  await A.p.evaluate(() => syncNow()); await A.p.waitForTimeout(300);
  ok(await A.p.evaluate((id) => findItem(id).title, ids[1]) === 'From browser', 'browser edit shows in app');
  ok(JSON.parse(nat.store['routine-data']).items.find((i) => i.id === ids[1]).title === 'From browser', 'browser edit saved in the app copy');
  // Update while editing: waits; reloads once idle, data intact.
  await A.p.evaluate((id) => { window.__marker = 2; openEditor(clone(findItem(id)), false); routineNative.updateReady(); }, ids[2]);
  await A.p.waitForTimeout(800);
  ok(await A.p.evaluate(() => window.__marker === 2), 'update waits while the editor is open');
  await A.p.evaluate(() => { closePanel('editor'); if (document.activeElement) document.activeElement.blur(); lastInput = Date.now() - 60e3; reloadIfIdle(); }).catch(() => {});
  await A.p.waitForTimeout(1500);
  ok(await A.p.evaluate(() => window.__marker === undefined && visible().length === 29), 'reloads when idle, data intact');
  // Reminders and badge go to the app.
  nat.msgs.length = 0; await A.p.evaluate(() => routineNative.permission('granted')); await A.p.waitForTimeout(300);
  ok(nat.msgs.some((m) => m.type === 'badge'), 'badge sent to app');
  const rem = nat.msgs.find((m) => m.type === 'reminders'); ok(rem && rem.items.length > 0 && rem.items.length <= 60, 'reminders sent to app (' + (rem ? rem.items.length : 0) + ')');
  await A.p.evaluate(() => routineNative.permission('denied')); ok((await A.p.textContent('#notifyText')).includes('Settings'), 'iPhone text when turned off');
  // Offline in the app, then back.
  await A.ctx.setOffline(true); await A.p.evaluate((id) => mutate(id, (i) => { i.note = 'offline app'; }), ids[0]); await settle(A.p);
  console.log('  status offline:', await A.p.evaluate(() => syncStatusText()));
  await A.ctx.setOffline(false); await A.p.waitForTimeout(700); await settle(A.p); console.log('  status after:', await A.p.evaluate(() => syncStatusText()), await A.p.evaluate(() => [syncBusy, navigator.onLine, prefs.syncDirty])); await B.p.evaluate(() => syncNow());
  ok(await payload(A.p) === await payload(B.p), 'offline app edit synced when back');
  // App quit while offline with unsaved change: next launch still has it and syncs it.
  await A.ctx.setOffline(true); await A.p.evaluate((id) => mutate(id, (i) => { i.note = 'quit offline'; }), ids[0]); await A.p.waitForTimeout(200);
  await A.ctx.close(); A = await nativeDev('A', nat); await A.p.goto(SITE); await A.p.waitForTimeout(1500); await settle(A.p); await B.p.evaluate(() => syncNow());
  ok(await B.p.evaluate((id) => findItem(id).note, ids[0]) === 'quit offline', 'change made offline before quitting reaches browser');
  const old = await nativeDev('Old', { store: { 'consigliere-github-token': TOKEN.slice(7) }, msgs: [] }, 1); await old.p.goto(SITE + '#settings'); await old.p.waitForTimeout(1200);
  ok(!(await old.p.evaluate(() => document.getElementById('updateRow').hidden)), 'older app build shows Update Available');
  ok(await payload(old.p) === await payload(B.p), 'brand new app install gets everything');
  ok(errors.length === 0, 'no JS errors ' + errors.join(' ; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', '· commits:', commits);
  await b.close();
})().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
