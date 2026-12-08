// Date fields open Desk's own calendar (not the device's), in popups too. Run: node tests/date-picker.cjs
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
    const form = a.frameLocator('dialog iframe'); await form.locator('[data-f=title]').fill('Dentist');
    const field = form.locator('input[type=date]:visible').first(); ok(await field.count() === 1, width + ' the task has a date field');
    await field.evaluate((d) => { d.value = '2026-12-04'; window.__changes = 0; d.addEventListener('change', () => window.__changes++); });
    await field.click(); const list = a.locator('#deskList');
    ok(await list.isVisible() && await list.locator('[data-day]').count() === 31 && /December 2026/.test(await list.innerText()), width + ' a tap opens Desk\'s calendar (December 2026, 31 days)');
    ok(await list.locator('[data-day="2026-12-04"]').getAttribute('aria-selected') === 'true', width + ' the date set is marked');
    ok(await field.evaluate((d) => d.ownerDocument.activeElement !== d), width + ' the tap doesn\'t focus the field (Safari would open its own calendar)');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + width + '.png' });
    await list.locator('[data-step="1"]').click(); ok(/January 2027/.test(await list.innerText()), width + ' › goes to the next month');
    await list.locator('[data-day="2027-01-15"]').click();
    ok(await list.count() === 0 && await field.inputValue() === '2027-01-15' && await field.evaluate(() => window.__changes) === 1, width + ' tapping a day sets it (one change event) and closes');
    await field.focus(); await field.press('Enter'); ok(await list.isVisible(), width + ' Enter opens it from the keyboard');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
    ok(await field.inputValue() === '2027-01-23' && await list.count() === 0, width + ' arrows move the day (+1, +7), Enter picks: ' + await field.inputValue());
    await field.click(); await p.keyboard.press('Escape'); ok(await list.count() === 0 && await field.inputValue() === '2027-01-23' && await a.locator('dialog').isVisible(), width + ' Escape closes the calendar only (the popup stays)');
    ok(err.length === 0, width + ' no JS errors: ' + err.join(' | '));
    await c.close();
  }
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED'); await browser.close(); process.exit(failures ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
