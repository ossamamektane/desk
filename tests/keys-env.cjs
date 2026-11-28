// Test helper: Consigliere's keys. Every new browser context gets keys.js (from Consigliere's root folder) and a
// GitHub token saved once, like someone who entered it in Consigliere > Apps > Sync. Off github.io (reader.test),
// the repository is saved too (there's no site address to read it from). Use: require('./keys-env.cjs')(chromium, token).
const fs = require('fs'), path = require('path');
module.exports = (chromium, token = 'test-token', repo = 'ossamamektane/consigliere') => {
  const KEYS = [path.join(__dirname, '../../../keys.js'), path.join(__dirname, '../keys.js'), '/data/outputs/righthand-shell/keys.js'].find((f) => fs.existsSync(f));
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const b = await launch(...a), newContext = b.newContext.bind(b);
    b.newContext = async (...o) => {
      const c = await newContext(...o), route = c.route.bind(c), unroute = c.unroute.bind(c);
      const serve = (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(KEYS) });
      await route('**/keys.js*', serve);
      // Routes added later win, so keys.js is added again after each of the test's own routes.
      c.route = async (...r) => { const x = await route(...r); await unroute('**/keys.js*', serve); await route('**/keys.js*', serve); return x; };
      if (token) await c.addInitScript(([t, r]) => { try { if (!localStorage.getItem('keys-test')) { localStorage.setItem('keys-test', '1'); localStorage.setItem('consigliere-github-token', t); if (!/github\.io$/.test(location.hostname)) localStorage.setItem('consigliere-github-repo', r); } } catch (e) {} }, [token, repo]);
      return c;
    };
    return b;
  };
};
