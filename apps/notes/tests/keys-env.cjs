// Test helper: Desk's keys. Every new browser context gets keys.js (from Desk's root folder) and the worker's address,
// saved once like someone who entered it in Desk > Apps > Sync. The worker is played here, like the real one:
// its /github/... goes to the test's own api.github.com routes with the GitHub token added (the real one adds its
// secret GITHUB_TOKEN), /token says "ok", and the rest (AI voices, Notion) goes on to the test's own routes for it.
// Desk's file on raw.githubusercontent.com already has this worker. Off github.io (reader.test), the repository is
// saved too (there's no site address to read it from). No token: no worker anywhere (sync off).
// Use: require('./keys-env.cjs')(chromium, token).
const fs = require('fs'), path = require('path');
const WORKER = 'https://reader.ossamamektane.workers.dev';
const glob = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
module.exports = (chromium, token = 'test-token', repo = 'ossamamektane/desk') => {
  const KEYS = [path.join(__dirname, '../../../keys.js'), path.join(__dirname, '../keys.js'), '/data/outputs/righthand-shell/keys.js'].find((f) => fs.existsSync(f));
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const b = await launch(...a), newContext = b.newContext.bind(b);
    b.newContext = async (...o) => {
      const c = await newContext(...o), route = c.route.bind(c), unroute = c.unroute.bind(c), github = [];
      const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      const serve = (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(KEYS) });
      const worker = async (r) => {
        const u = new URL(r.request().url());
        if (u.pathname === '/token') return json(r, 200, { token: token ? 'ok' : 'missing' });
        if (!u.pathname.startsWith('/github/')) return r.fallback();
        if (!token) return json(r, 401, { message: 'The worker has no GitHub token (secret GITHUB_TOKEN).', token: 'missing' });
        const to = 'https://api.github.com' + u.pathname.slice('/github'.length) + u.search, h = github.find((x) => x.match.test(to));
        if (!h) return r.abort();
        const req = r.request(), headers = Object.assign({}, req.headers(), { authorization: 'Bearer ' + token });
        const fn = (t, k) => (typeof t[k] === 'function' ? t[k].bind(t) : t[k]);
        const asked = new Proxy(req, { get: (t, k) => k === 'url' ? () => to : k === 'headers' ? () => headers : k === 'allHeaders' ? async () => headers : k === 'headerValue' ? async (n) => headers[String(n).toLowerCase()] ?? null : fn(t, k) });
        const via = new Proxy(r, { get: (t, k) => (k === 'request' ? () => asked : fn(t, k)) });
        return h.handler(via, asked);
      };
      // Desk's file (data.json on the data branch) has the worker; nothing else is there.
      await route('https://raw.githubusercontent.com/**', (r) => (token && new URL(r.request().url()).pathname.endsWith('/data/data.json') ? json(r, 200, { app: 'Desk', worker: WORKER, workerAt: 1 }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '404: Not Found' })));
      // Routes added later win, so keys.js and the worker are added again after each of the test's own routes.
      const onTop = async () => { await unroute('**/keys.js*', serve); await route('**/keys.js*', serve); await unroute(WORKER + '/**', worker); await route(WORKER + '/**', worker); };
      await onTop();
      c.route = async (url, handler, opts) => {
        if (typeof url === 'string' && url.startsWith('https://api.github.com')) github.unshift({ url, handler, match: glob(url) });
        const x = await route(url, handler, opts); await onTop(); return x;
      };
      c.unroute = async (url, handler) => {
        for (let i = github.length - 1; i >= 0; i--) if (github[i].url === url && (!handler || github[i].handler === handler)) github.splice(i, 1);
        return unroute(url, handler);
      };
      if (token) await c.addInitScript(([w, r]) => { try { if (!localStorage.getItem('keys-test')) { localStorage.setItem('keys-test', '1'); localStorage.setItem('consigliere-worker', w); if (!/github\.io$/.test(location.hostname)) localStorage.setItem('consigliere-github-repo', r); } } catch (e) {} }, [WORKER, repo]);
      return c;
    };
    return b;
  };
};
module.exports.WORKER = WORKER;
