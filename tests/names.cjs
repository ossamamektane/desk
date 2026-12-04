// Renamed apps and Desk's former keys: what a device saved under the former names (on it and on GitHub) moves to the
// current ones once, without losing anything, and the former copies go. Run: node tests/names.cjs
// Former names: Goals (now Aims), Bookmarks (Shops), Reader (Notes); Belongings kept its id but not its key
// (desk-catalog-ID, now ID-data); Desk's own keys were consigliere- (now shell-).
let pw; try { pw = require('playwright'); } catch (_) { pw = require('/vercel/sandbox/node_modules/playwright'); }
const { chromium } = pw, fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/', W = 'https://worker.test';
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
    let f = new URL(r.request().url()).pathname.replace(/^\/desk\//, ''); if (f === 'blank') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' });
    if (!f || f.endsWith('/')) f += 'index.html'; const fp = path.join(ROOT, f);
    if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ contentType: type(f), body: fs.readFileSync(fp) });
  });
  await c.route('https://raw.githubusercontent.com/**', (r) => (withWorker && /\/data\/data\.json$/.test(r.request().url()) ? r.fulfill({ headers: H, body: files['data.json'].text }) : r.fulfill({ status: 404, headers: H, body: '404: Not Found' })));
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
  // A device that last opened Desk before the renames, and its data on GitHub (also changed on another device).
  put('data.json', { app: 'Desk', worker: W, workerAt: 1 });
  put('apps/bookmarks/data.json', { app: 'Bookmarks', version: 2, settings: settings(1), items: [item('shop-2', 'food.example', { category: 'Food', url: 'https://food.example' }), item('shop-1', 'Older name', { category: 'Clothing', url: 'https://example.com', modifiedAt: 0 })] }, 'old-b');
  put('apps/goals/data.json', { app: 'Goals', version: 2, settings: settings(1), items: [item('aim-2', 'Aim from the phone', { done: true, modifiedAt: 2 })] }, 'old-g');
  put('apps/reader/data.json', { app: 'Reader', version: 1, notionList: { at: 1, pages: [] }, kept: ['x'], docs: [{ id: 'note-2', title: 'Phone note', text: 'From the phone', isNote: true, updatedAt: 5 }, { id: 'note-1', title: 'Old title', text: 'Older text', isNote: true, updatedAt: 0 }], shared: { rate: 1.25, modifiedAt: 2 } }, 'old-r');
  const A = await device(b, true);
  await A.p.evaluate((o) => {
    for (const k in o) localStorage.setItem(k, typeof o[k] === 'string' ? o[k] : JSON.stringify(o[k]));
    return new Promise((ok, no) => { const q = indexedDB.open('reader', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => no(q.error);
      q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'); s.put([{ id: 'note-1', title: 'Old note', text: 'Still here', isNote: true, updatedAt: 1 }], 'docs'); s.put({ 'ossamamektane/desk': { 'note-1': 'x' } }, 'noteBaselines'); t.oncomplete = () => { q.result.close(); ok(); }; }; });
  }, {
    'consigliere-worker': W, 'consigliere-worker-at': '1', 'consigliere-github-token': 'ghp_old', 'consigliere-app': 'notes',
    'desk-catalog-bookmarks': { app: 'Bookmarks', version: 2, settings: settings(1), items: [item('shop-1', 'Old shop', { category: 'Clothing', url: 'https://example.com' })] },
    'desk-catalog-goals': { app: 'Goals', version: 2, settings: settings(1), items: [item('aim-1', 'Old aim', { done: false })] }, 'desk-catalog-goals-reminder': '{"day":"2026-12-1","sent":true}',
    'desk-catalog-belongings': { app: 'Belongings', version: 2, settings: settings(1), items: [item('thing-1', 'Old thing', { kind: 'exact', brand: '' })] },
    'reader-shared': { rate: 1.5, follow: true, voice: 'ai:en-GB-SoniaNeural', modifiedAt: 3, worker: 'https://old.workers.dev' }, 'reader-prefs': { tab: 'library' }
  });
  await A.p.goto(SITE);
  ok(await until(() => !files['apps/bookmarks/data.json'] && !files['apps/goals/data.json'] && !files['apps/reader/data.json'] && files['apps/shops/data.json'] && files['apps/aims/data.json'] && files['apps/notes/data.json'] && files['apps/belongings/data.json']),
    'GitHub: each app saved under its current name, the former files removed: ' + Object.keys(files).sort().join(' '));
  ok(deletes.sort().join() === 'apps/bookmarks/data.json@old-b,apps/goals/data.json@old-g,apps/reader/data.json@old-r', '…each with the sha it was read with: ' + deletes.join());
  const shops = read('apps/shops/data.json'), aims = read('apps/aims/data.json'), notes = read('apps/notes/data.json'), things = read('apps/belongings/data.json');
  ok(shops && shops.app === 'Shops' && ids(shops) === 'shop-1,shop-2' && shops.items.find((x) => x.id === 'shop-1').name === 'Old shop', 'Shops: this device\'s sites and the other device\'s, marked Shops; an older copy of a site doesn\'t win: ' + JSON.stringify(shops && shops.items.map((x) => x.name)));
  ok(aims && aims.app === 'Aims' && ids(aims) === 'aim-1,aim-2' && aims.items.find((x) => x.id === 'aim-2').done === true, 'Aims: both aims, marked Aims');
  ok(things && things.app === 'Belongings' && ids(things) === 'thing-1', 'Belongings: its things, from its former key');
  const n1 = notes && notes.docs.find((d) => d.id === 'note-1');
  ok(notes && notes.app === 'Notes' && ids(notes) === 'note-1,note-2' && n1.text === 'Still here' && notes.shared.rate === 1.5 && !('worker' in notes.shared) && JSON.stringify(notes.kept) === '["x"]' && !('notionList' in notes),
    'Notes: both notes (the newer edit kept), its settings and what else the file had (but the old Notion list), marked Notes: ' + JSON.stringify(notes));
  let L = await local(A.p);
  const left = Object.keys(L).filter((k) => /^(desk-catalog-|reader-|consigliere-)/.test(k));
  ok(left.length === 0, 'this device: nothing left under a former key: ' + Object.keys(L).join(' '));
  ok(JSON.parse(L['shops-data'] || '{}').app === 'Shops' && ids(JSON.parse(L['shops-data'])) === 'shop-1,shop-2' && ids(JSON.parse(L['aims-data'] || '{}')) === 'aim-1,aim-2' && JSON.parse(L['belongings-data'] || '{}').app === 'Belongings'
    && L['aims-data-reminder'] === '{"day":"2026-12-1","sent":true}', 'this device: each app\'s data under ID-data (the reminder state moved too)');
  ok(L['shell-worker'] === W && JSON.parse(L['notes-shared'] || '{}').rate === 1.5 && JSON.parse(L['notes-shared']).voice === 'ai:en-GB-SoniaNeural' && 'notes-prefs' in L, 'Desk\'s worker under shell-worker; Notes\'s settings under notes-');
  const db = await A.p.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name).sort().join();
    const docs = await new Promise((ok) => { const q = indexedDB.open('notes'); q.onsuccess = () => { const t = q.result.transaction('kv'), s = t.objectStore('kv'), a = s.get('docs'), c = s.get('noteBaselines'); t.oncomplete = () => { q.result.close(); ok({ docs: a.result.map((d) => d.id + ':' + d.text).sort().join(), bases: JSON.stringify(c.result) }); }; }; });
    return { names, ...docs };
  });
  ok(db.names === 'notes' && db.docs === 'note-1:Still here,note-2:From the phone' && /note-1/.test(db.bases), 'Notes\'s library: in the notes database (the reader one gone), its sync baselines too: ' + JSON.stringify(db));
  const frame = (id) => A.p.frame({ name: id });
  await A.p.click('#appLinks a[data-app="notes"]'); await A.p.waitForTimeout(300);
  ok(/Old note/.test(await frame('notes').textContent('#libraryBody')) && /Phone note/.test(await frame('notes').textContent('#libraryBody')), 'Notes shows both notes');
  await A.p.click('#appLinks a[data-app="aims"]'); await A.p.waitForTimeout(300);
  ok(/Old aim/.test(await frame('aims').textContent('body')), 'Aims shows them');
  ok(await A.p.evaluate(() => [...document.querySelectorAll('[data-problem]')].every((r) => r.hidden)), 'every app synced (no problem in Sync)');
  // Later, an older copy on another device saved under a former name again, and the worker can't remove files.
  put('apps/goals/data.json', { app: 'Goals', version: 2, settings: settings(1), items: [item('aim-3', 'Late aim', { done: false, modifiedAt: 9 })] }, 'late-g'); deleteFails = true;
  await A.p.reload();
  ok(await until(() => ids(read('apps/aims/data.json')) === 'aim-1,aim-2,aim-3'), 'a later save under a former name joins too');
  await A.p.waitForTimeout(800);
  ok(files['apps/goals/data.json'] && await A.p.evaluate(() => [...document.querySelectorAll('[data-problem]')].every((r) => r.hidden)), 'it can\'t be removed: kept (read again next time), and the app still synced');
  deleteFails = false; await A.p.reload();
  ok(await until(() => !files['apps/goals/data.json']), 'removed once it can be');
  await A.p.waitForTimeout(500); L = await local(A.p);
  ok(ids(JSON.parse(L['aims-data'])) === 'aim-1,aim-2,aim-3' && ids(read('apps/aims/data.json')) === 'aim-1,aim-2,aim-3', 'nothing doubled');
  ok(A.errors.length === 0, 'no JS errors: ' + A.errors.join(' | '));
  // Another device, sync off: a copy under the former key joins the current one; one that can't be read stays as it is.
  const B = await device(b, false);
  await B.p.evaluate(() => {
    localStorage.setItem('belongings-data', JSON.stringify({ app: 'Belongings', version: 2, settings: { currency: '', reminders: false, modifiedAt: 1 }, items: [{ id: 'a', name: 'Kept', notes: '', modifiedAt: 5, deletedAt: 0, kind: 'exact', brand: '' }] }));
    localStorage.setItem('desk-catalog-belongings', JSON.stringify({ app: 'Belongings', version: 2, items: [{ id: 'b', name: 'Joined', notes: '', modifiedAt: 2, deletedAt: 0, kind: 'any', brand: '' }, { id: 'a', name: 'Older', notes: '', modifiedAt: 1, deletedAt: 0, kind: 'exact', brand: '' }] }));
    localStorage.setItem('desk-catalog-goals', 'not json{');
  });
  await B.p.goto(SITE + 'apps/belongings/'); await B.p.waitForTimeout(800);
  L = await local(B.p); const joined = JSON.parse(L['belongings-data'] || '{}');
  ok(!('desk-catalog-belongings' in L) && joined.items.map((x) => x.id + ':' + x.name).sort().join() === 'a:Kept,b:Joined', 'both copies joined (newest edit per thing), the former key gone: ' + JSON.stringify(joined.items));
  await B.p.goto(SITE + 'apps/aims/'); await B.p.waitForTimeout(800); L = await local(B.p);
  ok(L['desk-catalog-goals'] === 'not json{' && B.errors.length === 0, 'an unreadable former copy: left as it is, Aims still opens: ' + B.errors.join(' | '));
  ok(direct === 0, 'nothing went to GitHub directly');
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
