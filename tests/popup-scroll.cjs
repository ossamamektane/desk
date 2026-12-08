// A long menu inside a popup scrolls (the page under the popup stays still). Run: node tests/popup-scroll.cjs
const { chromium } = require('/vercel/sandbox/node_modules/playwright'), fs = require('fs'), path = require('path');
const root = path.resolve(process.env.DESK_ROOT || path.join(__dirname, '..')); let failures = 0; const ok = (v, m) => { console.log((v ? 'PASS ' : 'FAIL ') + m); if (!v) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  for (const width of [390, 1200]) {
    const c = await browser.newContext({ viewport: { width, height: 600 }, serviceWorkers: 'block' });
    // First-use wake setup is covered separately; start these editor tests with a wake time.
    await c.addInitScript(() => { const d = new Date(), day = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', JSON.stringify({items:[], wakes:{[day]:0}})); });
    await c.route('https://desk.test/**', (r) => { let f = path.join(root, new URL(r.request().url()).pathname); if (f.endsWith('/')) f += 'index.html'; return fs.existsSync(f) ? r.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
    await c.route(/^(?!https:\/\/desk\.test\/).*/, (r) => r.abort());
    const p = await c.newPage(), err = []; p.on('pageerror', (e) => err.push(e.message)); p.setDefaultTimeout(7000);
    await p.goto('https://desk.test/#routine'); await p.locator('#fixedTabs [data-tab=tasks]').click();
    const a = p.frameLocator('iframe[name=routine]'); await a.locator('#addTask2').click();
    const form = a.frameLocator('dialog iframe'); await form.locator('[data-f=title]').fill('Read Notes'); await form.locator('[data-f=wake]').check();
    await form.locator('[data-f=offset]').click();
    const list = a.locator('#deskList'); ok(await list.isVisible(), width + ' the "after waking" menu opens in the popup');
    const box = await list.boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const top = () => list.evaluate((l) => l.scrollTop), before = await top();
    await p.mouse.wheel(0, 300); await p.waitForTimeout(300);
    ok(await top() > before, width + ' it scrolls with the mouse wheel or trackpad: ' + before + ' -> ' + await top());
    const routine = p.frame({ name: 'routine' }), y = await routine.evaluate(() => scrollY);
    await p.mouse.move(5, 300); await p.mouse.wheel(0, 300); await p.waitForTimeout(200);
    ok(await routine.evaluate(() => scrollY) === y, width + ' the page under the popup still stays still');
    ok(err.length === 0, width + ' no JS errors: ' + err.join(' | '));
    await c.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED'); await browser.close(); process.exit(failures ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
