// Delete in a popup asks once and one OK closes it; popup text (the title, the question) can't be selected, fields still can. Run: node tests/delete-once.cjs
const { chromium } = require('/vercel/sandbox/node_modules/playwright'), fs = require('fs'), path = require('path');
const root = path.resolve(process.env.DESK_ROOT || path.join(__dirname, '..')); let failures = 0; const ok = (v, m) => { console.log((v ? 'PASS ' : 'FAIL ') + m); if (!v) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const c = await browser.newContext({ viewport: { width: 1200, height: 700 }, serviceWorkers: 'block' });
  await c.addInitScript(() => { const d = new Date(), day = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', JSON.stringify({items:[], wakes:{[day]:0}})); });
  await c.route('https://desk.test/**', (r) => { let f = path.join(root, new URL(r.request().url()).pathname); if (f.endsWith('/')) f += 'index.html'; return fs.existsSync(f) ? r.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await c.route(/^(?!https:\/\/desk\.test\/).*/, (r) => r.abort());
  const p = await c.newPage(); p.on('pageerror', (e) => ok(false, 'JS error ' + e.message)); p.setDefaultTimeout(7000);
  await p.goto('https://desk.test/#routine'); await p.locator('#fixedTabs [data-tab=tasks]').click();
  const a = p.frameLocator('iframe[name=routine]'); await a.locator('#addTask2').click();
  await p.waitForTimeout(300);
  const form = a.frameLocator('dialog iframe'); await form.locator('[data-f=title]').fill('v'); await a.locator('dialog #saveBtn').click();
  await p.waitForTimeout(500);
  const fr = p.frame({ name: 'routine' });
  await fr.evaluate(() => onItemMenu({ value: 'edit', dataset: { item: JSON.parse(localStorage.getItem('routine-data')).items[0].id } })); await p.waitForTimeout(500);
  await fr.evaluate(() => { window.__asks = 0; const o = DeskLook.confirm; DeskLook.confirm = function () { window.__asks++; return o.apply(this, arguments); }; });
  await fr.locator('dialog [data-e=delete]').click(); await p.waitForTimeout(300);
  const a1 = await fr.evaluate(() => [window.__asks, document.querySelectorAll('#deskAsk').length, getComputedStyle(document.querySelector('#deskAsk td')).userSelect, getComputedStyle(document.querySelector('dialog:not(#deskAsk) td')).userSelect]);
  ok(a1[0] === 1 && a1[1] === 1, 'one tap on Delete asks once: ' + a1); ok(a1[2] === 'none' && a1[3] === 'none', 'popup text is not selectable: ' + a1);
  ok(await fr.evaluate(() => getComputedStyle(DeskModal.document.querySelector('[data-f=title]')).userSelect) === 'text', 'a field in the popup is still selectable');
  await fr.locator('#deskAsk button', { hasText: 'OK' }).last().click(); await p.waitForTimeout(500);
  const a2 = await fr.evaluate(() => [document.querySelectorAll('#deskAsk').length, JSON.parse(localStorage.getItem('routine-data')).items.filter(i => !i.deletedAt).length]);
  ok(a2[0] === 0 && a2[1] === 0, 'one OK deletes and closes the question: ' + a2);
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED'); await browser.close(); process.exit(failures ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
