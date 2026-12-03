// Test preload: browsers without <dialog> (modal.js then keeps each app's full-page editors).
// The older flow tests run this way, which also covers that fallback; tests/modal.cjs covers the popups.
// Use: node -r ./tests/full-page-editors.cjs tests/NAME.cjs
for (const id of ['playwright', '/vercel/sandbox/node_modules/playwright']) {
  let pw; try { pw = require(id); } catch (e) { continue; }
  const chromium = pw.chromium; if (chromium.__fullPage) continue; chromium.__fullPage = true;
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const b = await launch(...a), newContext = b.newContext.bind(b);
    b.newContext = async (...o) => { const c = await newContext(...o); await c.addInitScript(() => { delete HTMLDialogElement.prototype.showModal; }); return c; };
    b.newPage = async (...o) => (await b.newContext(...o)).newPage();
    return b;
  };
}
