// Renaming an app is renaming its folder: everything it saves follows the folder's name, and data marked with
// another name (from before the rename) is still read, then saved with the new one. Run: node tests/names.cjs
// Here Aims is served as apps/targets/, Notes as apps/texts/ and Routine as apps/daily/ (apps.js says so too).
let pw; try { pw = require('playwright'); } catch (_) { pw = require('/vercel/sandbox/node_modules/playwright'); }
const { chromium } = pw, fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/', W = 'https://worker.test';
const RENAMED = { targets: 'aims', texts: 'notes', daily: 'routine' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => (f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html');
const item = (id, name, extra) => ({ id, name, notes: '', modifiedAt: 1, deletedAt: 0, ...extra });
const settings = (modifiedAt) => ({ currency: 'MAD', reminders: false, modifiedAt });
// GitHub's data branch, through the worker: { path: { sha, text } }. A removal needs the file's sha (like GitHub's).
let files = {}, n = 0, deletes = [], deleteFails = false, direct = 0;
const put = (f, o, sha) => { files[f] = { sha: sha || 's' + (++n), text: JSON.stringify(o) }; };
const read = (f) => files[f] && JSON.parse(files[f].text);
const H = { 'access-control-allow-origin': '*' };
const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: H, body: JSON.stringify(body) });
function worker(r) {
  const q = r.request(), u = new URL(q.url()), m = q.method(), R = '/github/repos/ossamamektane/desk';
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...H, 'access-control-allow-headers': 'Content-Type, Accept, If-None-Match', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' } });
  if (u.pathname === '/token') return json(r, 200, { token: 'ok' });
  if (u.pathname === R) return json(r, 200, { default_branch: 'main', private: false });
  if (u.pathname === R + '/branches/data') return json(r, 200, { name: 'data' });
  if (!u.pathname.startsWith(R + '/contents/')) return json(r, 404, { message: 'Not Found' });
  const f = u.pathname.slice((R + '/contents/').length), have = files[f], b = q.postData() ? JSON.parse(q.postData()) : {};
  if (m === 'GET') return have ? json(r, 200, { sha: have.sha, content: Buffer.from(have.text).toString('base64') }) : json(r, 404, { message: 'Not Found' });
  if (m === 'PUT') { if (b.branch !== 'data' || (have ? b.sha !== have.sha : !!b.sha)) return json(r, 409, {}); files[f] = { sha: 's' + (++n), text: Buffer.from(b.content, 'base64').toString() }; return json(r, 200, {}); }
  if (m === 'DELETE') { if (deleteFails) return json(r, 500, { message: 'Server Error' }); if (!have || b.sha !== have.sha || b.branch !== 'data') return json(r, 409, {}); deletes.push(f + '@' + b.sha); delete files[f]; return json(r, 200, {}); }
  json(r, 404, { message: 'Not Found' });
}
async function device(b, withWorker) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), errors = [];
  await c.route('https://ossamamektane.github.io/**', (r) => {
    let f = new URL(r.request().url()).pathname.replace(/^\/desk\//, '').replace(/^apps\/(targets|texts|daily)\//, (_, n) => 'apps/' + RENAMED[n] + '/'); if (f === 'blank') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' });
    if (!f || f.endsWith('/')) f += 'index.html'; const fp = path.join(ROOT, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' });
    let text = fs.readFileSync(fp); if (f === 'apps.js') text = String(text).replace(/apps\/(aims|notes|routine)\//g, (_, n) => 'apps/' + Object.keys(RENAMED).find((k) => RENAMED[k] === n) + '/');
    r.fulfill({ contentType: type(f), body: text });
  });
  await c.route('https://raw.githubusercontent.com/**', (r) => (withWorker && /\/data\/data\.json(\?|$)/.test(r.request().url()) ? r.fulfill({ headers: H, body: files['data.json'].text }) : r.fulfill({ status: 404, headers: H, body: '404: Not Found' })));
  await c.route(W + '/**', (r) => (withWorker ? worker(r) : r.abort()));
  await c.route('https://api.github.com/**', (r) => { direct++; r.abort(); });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(SITE + 'blank');
  return { c, p, errors };
}
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((ok) => setTimeout(ok, 200))) if (await f()) return true; return false; };
const local = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
const ids = (d) => (d && (d.items || d.docs) || []).map((x) => x.id).sort().join();
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  put('data.json', { app: 'Desk', worker: W, workerAt: 1 });
  // Saved before the rename: marked Aims, now in the renamed folder's file (moved there with the folder).
  put('apps/targets/data.json', { app: 'Aims', version: 2, settings: settings(1), extra: 'kept', items: [item('aim-1', 'Aim from before', { done: false })] });
  const A = await device(b, true);
  await A.p.goto(SITE);
  const frame = (id) => A.p.frame({ name: id });
  ok(await until(async () => (await A.p.$$eval('#appLinks a[data-app]', (as) => as.map((a) => a.dataset.app + ':' + a.textContent.replace(/\s*\(\d+\)/, '')).join())) === 'daily:Daily,texts:Texts,belongings:Belongings,shops:Shops,targets:Targets'),
    'Desk lists each app by its folder\'s name: ' + await A.p.$$eval('#appLinks a', (as) => as.map((a) => a.textContent).join()));
  ok(await until(() => read('apps/targets/data.json')?.app === 'Targets'), 'GitHub: saved in the folder\'s file, marked with its new name: ' + Object.keys(files).sort().join(' '));
  const t = read('apps/targets/data.json');
  ok(ids(t) === 'aim-1' && t.items[0].name === 'Aim from before' && t.extra === 'kept', 'the data from before the rename is all there (what else the file had too): ' + JSON.stringify(t));
  ok(!Object.keys(files).some((f) => /^apps\/(aims|notes|routine)\//.test(f)), 'nothing saved under the old names on GitHub');
  await A.p.click('#appLinks a[data-app="targets"]'); await A.p.waitForTimeout(400);
  const tt = [await frame('targets').title(), (await frame('targets').textContent('#list')).slice(0, 80)];
  ok(/Aim from before/.test(tt[1]) && tt[0] === 'Targets', 'the renamed app shows it, titled with its new name: ' + JSON.stringify(tt));
  await A.p.click('#appLinks a[data-app="texts"]'); await A.p.waitForTimeout(400);
  const nt = [await frame('texts').title(), (await frame('texts').textContent('#libraryBody')).slice(0, 80)];
  ok(nt[0] === 'Texts' && /texts/i.test(nt[1]), 'Notes, renamed Texts: its title and list say Texts: ' + JSON.stringify(nt));
  await A.p.waitForTimeout(800);
  const L = await local(A.p), keys = Object.keys(L);
  ok(keys.includes('targets-data') && keys.some((k) => k.startsWith('daily-')) && keys.some((k) => k.startsWith('texts-')) && !keys.some((k) => /^(aims|notes|routine)-/.test(k)), 'this device: saved under the new names only: ' + keys.join(' '));
  const dbs = await A.p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort().join());
  ok(dbs === 'texts', 'the renamed Notes\'s library database is named after its folder: ' + dbs);
  ok(await A.p.evaluate(() => [...document.querySelectorAll('[data-problem]')].every((r) => r.hidden)), 'every app synced (no problem in Sync)');
  ok(A.errors.length === 0, 'no JS errors: ' + A.errors.join(' | '));
  ok(direct === 0, 'nothing went to GitHub directly');
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
