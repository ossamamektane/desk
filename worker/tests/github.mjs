// The worker's sync part (fake GitHub): node worker/tests/github.mjs. Only the apps' .json files on the "data" branch of a
// public repository, with the token added by the worker; nothing else gets through.
const m = await import('../worker.js');
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const calls = [];
const REPOS = { 'me/desk': { private: false, default_branch: 'main' }, 'me/secret': { private: true, default_branch: 'main' } };
// The apps on main (apps/ID/): "goals" was one, renamed to "aims".
const APPS = new Set(['routine', 'notes', 'aims', 'shops', 'belongings']); let down = false;
globalThis.fetch = async (u, o = {}) => {
  u = new URL(String(u)); const h = o.headers || {}; calls.push({ url: u.pathname + u.search, method: o.method, auth: h.Authorization, ua: h['User-Agent'], tag: h['If-None-Match'], body: o.body });
  if (h.Authorization !== 'Bearer good') return new Response('{"message":"Bad credentials"}', { status: 401 });
  const repo = (/^\/repos\/([^/]+\/[^/]+)/.exec(u.pathname) || [])[1];
  if (repo && !REPOS[repo]) return new Response('{"message":"Not Found"}', { status: 404 });
  if (u.pathname === '/user/repos') return new Response(JSON.stringify([{ full_name: 'me/desk', private: false }, { full_name: 'me/secret', private: true }]));
  const dir = /^\/repos\/[^/]+\/[^/]+\/contents\/apps\/([^/]+)$/.exec(u.pathname);
  if (dir && o.method === 'GET' && !u.search) return down ? new Response('{"message":"Server Error"}', { status: 502 }) : APPS.has(dir[1]) ? new Response('[{"name":"index.html","type":"file"}]') : new Response('{"message":"Not Found"}', { status: 404 });
  if (/\/contents\//.test(u.pathname) && o.method === 'GET') return h['If-None-Match'] === '"v1"' ? new Response(null, { status: 304, headers: { ETag: '"v1"' } }) : new Response('{"sha":"s1","content":"e30="}', { headers: { ETag: '"v1"', 'X-RateLimit-Remaining': '4999' } });
  if (repo && u.pathname === '/repos/' + repo) return new Response(JSON.stringify(REPOS[repo]));
  return new Response('{"ok":true}', { status: o.method === 'POST' ? 201 : 200 });
};
const call = (path, opt = {}, env = { GITHUB_TOKEN: 'good' }) => m.default.fetch(new Request('https://w.dev' + path, opt), env);
const put = (path, body) => call(path, { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const cors = (r) => r.headers.get('Access-Control-Allow-Origin') === '*';

// No token: says so, sends nothing to GitHub.
let r = await call('/github/repos/me/desk/contents/data.json?ref=data', {}, {});
ok(r.status === 401 && (await r.json()).token === 'missing' && cors(r) && calls.length === 0, 'no token: 401 "missing", nothing sent');
ok((await (await call('/token?repo=me/desk', {}, {})).json()).token === 'missing', '/token: missing');
ok(/GitHub token: missing \(Settings > Variables and Secrets > add Secret GITHUB_TOKEN\)/.test(await (await call('/', {}, {})).text()), 'its page says how to add it');
ok(/GitHub token: set\./.test(await (await call('/')).text()), 'with it: "set."');

// Reading and saving the apps' files on "data".
calls.length = 0; r = await call('/github/repos/me/desk/contents/apps/routine/data.json?ref=data', { headers: { Accept: 'application/vnd.github+json' } });
const last = calls[calls.length - 1];
ok(r.status === 200 && (await r.json()).sha === 's1' && r.headers.get('ETag') === '"v1"' && r.headers.get('X-RateLimit-Remaining') === '4999' && cors(r), 'read: passed on, with ETag');
ok(last.auth === 'Bearer good' && last.ua === 'desk-worker' && last.url === '/repos/me/desk/contents/apps/routine/data.json?ref=data', 'the token and a User-Agent are added (GitHub needs both)');
r = await call('/github/repos/me/desk/contents/data.json?ref=data', { headers: { 'If-None-Match': '"v1"' } });
ok(r.status === 304 && (await r.text()) === '' && calls[calls.length - 1].tag === '"v1"' && cors(r), 'unchanged: 304 (If-None-Match passed on)');
calls.length = 0; r = await put('/github/repos/me/desk/contents/apps/notes/data.json', { message: 'x', branch: 'data', content: 'e30=', sha: 's1' });
ok(r.status === 200 && calls[calls.length - 1].method === 'PUT' && JSON.parse(calls[calls.length - 1].body).branch === 'data', 'save on "data": passed on');
ok(calls.some((c) => c.method === 'GET' && c.url === '/repos/me/desk/contents/apps/notes'), '…after checking the app is on main (apps/notes/)');
// An app that isn't on main any more (renamed or taken out): an old copy of it can't bring its file back.
for (const p of ['apps/goals/data.json', 'apps/goals/more/x.json']) {
  calls.length = 0; r = await put('/github/repos/me/desk/contents/' + p, { message: 'x', branch: 'data', content: 'e30=', sha: 's1' });
  const j = await r.json();
  ok(r.status === 410 && j.gone === true && /no app goals/.test(j.message) && cors(r) && !calls.some((c) => c.method === 'PUT'), 'save for an app no longer on main (' + p + '): 410, nothing saved');
}
calls.length = 0; r = await call('/github/repos/me/desk/contents/apps/goals/data.json', { method: 'DELETE', body: JSON.stringify({ message: 'x', branch: 'data', sha: 's1' }) });
ok(r.status === 200 && calls.length === 1 && calls[0].method === 'DELETE', "…but its old file can still be removed (the new app moved it)");
calls.length = 0; down = true; r = await put('/github/repos/me/desk/contents/apps/aims/data.json', { message: 'x', branch: 'data', content: 'e30=' }); down = false;
ok(r.status === 200 && calls[calls.length - 1].method === 'PUT', "GitHub doesn't answer the check: the save goes ahead");
// Desk's file names the worker every device uses: only this one.
const desk = (w) => Buffer.from(JSON.stringify({ app: 'Desk', worker: w, workerAt: 1 })).toString('base64');
calls.length = 0; r = await put('/github/repos/me/desk/contents/data.json', { message: 'x', branch: 'data', content: desk('https://w.dev'), sha: 's1' });
ok(r.status === 200 && calls.length === 1, "Desk's file naming this worker: saved (no app check)");
calls.length = 0;
for (const c of [desk('https://evil.workers.dev'), Buffer.from('{"app":"Desk"}').toString('base64'), 'not base64 at all!']) {
  r = await put('/github/repos/me/desk/contents/data.json', { message: 'x', branch: 'data', content: c, sha: 's1' });
  ok(r.status === 403 && /only name this worker/.test((await r.json()).message) && cors(r), "Desk's file naming another worker (or none): refused");
}
ok(calls.length === 0, 'nothing sent for those');
// Removing an app's file (one it moved): on "data", with its sha.
calls.length = 0; r = await call('/github/repos/me/desk/contents/apps/old/data.json', { method: 'DELETE', body: JSON.stringify({ message: 'x', branch: 'data', sha: 's1' }), headers: { 'Content-Type': 'application/json' } });
ok(r.status === 200 && calls.length === 1 && calls[0].method === 'DELETE' && JSON.parse(calls[0].body).sha === 's1' && cors(r), 'remove an app\'s file on "data" (with its sha): passed on');
r = await call('/github/repos/me/desk/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/data', sha: 'abc' }) });
ok(r.status === 201, 'making the "data" branch: passed on');
for (const p of ['/github/repos/me/desk/branches/data', '/github/repos/me/desk', '/github/repos/me/desk/git/ref/heads/main']) ok((await call(p)).status === 200, 'GET ' + p.slice(7));

// Everything else: refused before GitHub hears of it.
const refused = [
  ['read on main', '/github/repos/me/desk/contents/data.json?ref=main'],
  ['read without a branch', '/github/repos/me/desk/contents/data.json'],
  ['save on main', '/github/repos/me/desk/contents/data.json', { branch: 'main', content: 'e30=' }],
  ['save the site', '/github/repos/me/desk/contents/index.html', { branch: 'data', content: 'e30=' }],
  ['save a workflow', '/github/repos/me/desk/contents/.github/workflows/x.json', { branch: 'data', content: 'e30=' }],
  ['a branch other than data', '/github/repos/me/desk/git/refs', { ref: 'refs/heads/main', sha: 'abc' }, 'POST'],
  ['remove Desk\'s file', '/github/repos/me/desk/contents/data.json', { message: 'x', branch: 'data', sha: 's1' }, 'DELETE'],
  ['remove on main', '/github/repos/me/desk/contents/apps/old/data.json', { message: 'x', branch: 'main', sha: 's1' }, 'DELETE'],
  ['remove without its sha', '/github/repos/me/desk/contents/apps/old/data.json', { message: 'x', branch: 'data' }, 'DELETE'],
  ['remove the site', '/github/repos/me/desk/contents/index.html', { message: 'x', branch: 'data', sha: 's1' }, 'DELETE'],
  ['other API calls', '/github/user'],
  ['settings', '/github/repos/me/desk/hooks', { config: {} }, 'POST'],
];
for (const [name, p, body, method] of refused) {
  calls.length = 0;
  const res = await call(p, body || method ? { method: method || 'PUT', body: body ? JSON.stringify(body) : undefined } : {});
  ok(res.status === 403 && cors(res) && calls.length === 0, 'refused: ' + name + ' (' + res.status + ')');
}
ok((await call('/github/repos/me/desk/contents/data.json', { method: 'PUT', body: 'not json' })).status === 400, 'not JSON: 400');

// Private repositories: never.
calls.length = 0; r = await call('/github/repos/me/secret/contents/data.json?ref=data');
ok(r.status === 403 && (await r.json()).token === 'private' && !calls.some((c) => /contents/.test(c.url)), 'private repository: refused, its file never read');
calls.length = 0; await call('/github/repos/me/desk/contents/data.json?ref=data'); await call('/github/repos/me/desk/contents/data.json?ref=data');
ok(calls.filter((c) => c.url === '/repos/me/desk').length === 0, 'public check kept (no extra call each time)');
r = await call('/github/user/repos?per_page=100');
ok(JSON.stringify((await r.json()).map((x) => x.full_name)) === '["me/desk"]', 'repository list: public ones only');

// /token: what Desk shows in Sync.
const state = async (repo, env) => (await (await call('/token?repo=' + repo, {}, env)).json()).token;
ok(await state('me/desk') === 'ok', '/token: ok');
ok(await state('me/desk', { GITHUB_TOKEN: 'old' }) === 'wrong', '/token: wrong (GitHub says 401)');
ok(await state('me/nothing') === 'access', '/token: access (the token can\'t see it)');
ok(await state('me/secret') === 'private', '/token: private');
ok(await state('bad name') === 'access', '/token: a bad name is no repository');

// CORS: the preflight lets the apps send what they send.
r = await call('/github/repos/me/desk/contents/data.json', { method: 'OPTIONS' });
ok(/PUT/.test(r.headers.get('Access-Control-Allow-Methods')) && /DELETE/.test(r.headers.get('Access-Control-Allow-Methods')) && /If-None-Match/.test(r.headers.get('Access-Control-Allow-Headers')) && /ETag/.test(r.headers.get('Access-Control-Expose-Headers')), 'CORS: PUT, DELETE, If-None-Match, ETag');
ok(/Desk's worker is running/.test(await (await call('/')).text()), "its page: Desk's worker");
// Retired bridge endpoints are never forwarded.
for (const path of ['/v1/users', '/v1/search', '/v1/pages/' + 'a'.repeat(32)]) ok((await call(path)).status === 404, 'retired endpoint blocked: ' + path);
// Live: after a save, the repository's open Desks hear which file changed (only its name); a refused save tells nobody.
{ const told = [], LIVE = { idFromName: (n) => n, get: (id) => ({ fetch: async (u, o) => { told.push([id, new URL(u).pathname, o && o.body]); return new Response('ok'); } }) }, waits = [];
  const env = { GITHUB_TOKEN: 'good', LIVE }, ctx = { waitUntil: (p) => waits.push(p) };
  await m.default.fetch(new Request('https://w.dev/github/repos/me/desk/contents/apps/routine/data.json', { method: 'PUT', body: JSON.stringify({ branch: 'data', content: 'e30=', message: 'x' }) }), env, ctx); await Promise.all(waits);
  ok(told.length === 1 && told[0][0] === 'me/desk' && told[0][1] === '/changed' && JSON.parse(told[0][2]).file === 'apps/routine/data.json', 'a save tells the open Desks which file changed: ' + JSON.stringify(told));
  await m.default.fetch(new Request('https://w.dev/github/repos/me/desk/contents/apps/routine/data.json', { method: 'PUT', body: JSON.stringify({ branch: 'main', content: 'e30=' }) }), env, ctx); await Promise.all(waits);
  ok(told.length === 1, 'a refused save tells nobody');
  let r = await m.default.fetch(new Request('https://w.dev/live?repo=me/desk'), env, ctx); ok(r.status === 426, '/live is a WebSocket');
  r = await m.default.fetch(new Request('https://w.dev/live?repo=me/secret', { headers: { Upgrade: 'websocket' } }), env, ctx); ok(r.status === 403, 'not for a private repository');
  r = await m.default.fetch(new Request('https://w.dev/live?repo=me/desk', { headers: { Upgrade: 'websocket' } }), { GITHUB_TOKEN: 'good' }, ctx); ok(r.status === 501, 'without its binding: says so (everything else works as before)'); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
