// No Skip or Later. Bills have a day and a time like tasks (after waking or set times), required in the editor; on Up Next they sit among tasks by time.
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
const WEB = path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/apps/routine/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const T = (s) => new Date(s + 'Z').getTime();
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'UTC', locale: 'en-US' });
  await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; let fp = path.join(WEB, f); if (u.pathname.endsWith('/desk/keys.js')) fp = path.join(WEB, '../../keys.js'); else if (u.pathname === '/desk/look.js') fp = path.join(WEB, '../../look.js'); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
  await ctx.route(/api\.github\.com|raw\.githubusercontent|workers\.dev/, (r) => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (x) => x.accept());
  await p.clock.install({ time: T('2026-03-02T08:00:00') }); await p.goto(SITE + '#today'); await p.waitForTimeout(300);
  // An old bill without a time gets "when you wake up", like tasks.
  const old = await p.evaluate(() => { const it = fixItem({ id: 'b0', title: 'Old', cost: 5, schedule: { kind: 'repeating', unit: 'month', monthDays: [1], start: '2026-01-01' }, modifiedAt: 1 }); return { w: it.schedule.afterWaking, m: it.modifiedAt }; });
  ok(old.w === 0 && old.m === 2, 'a bill without a time gets when you wake up (same stamp on every device)');
  // The editor: a Time section, required.
  await p.evaluate(() => { const it = newItem(Date.now()); it.cost = 1; openEditor(it, true, true); });
  await p.waitForTimeout(100);
  ok(await p.locator('[data-f=wake]').count() === 1 && await p.locator('[data-f=wake]').isChecked(), 'a new bill has Time: After I Wake Up, checked');
  await p.fill('[data-f=title]', 'Rent'); await p.fill('[data-f=amount]', '100'); await p.uncheck('[data-f=wake]'); await p.waitForTimeout(700);
  ok(await p.locator('#saveBtn').isDisabled(), 'with no time, a bill can\'t be saved (Time is required)');
  await p.click('[data-e=addTime]'); await p.waitForTimeout(100);
  ok(!(await p.locator('#saveBtn').isDisabled()), 'with a time it can');
  await p.evaluate(() => { editor.times = [10 * 60]; saveEditor(); }); await p.waitForTimeout(200);
  const saved = await p.evaluate(() => db.items.find((i) => i.title === 'Rent').schedule.times);
  ok(saved.join() === '600', 'the bill keeps its time (' + saved + ')');
  // Up Next: a 9 AM task, the 10 AM bill, an 11 AM task, in that order; the bill says "In 2h".
  await p.evaluate(() => { for (const [t, m] of [['Nine', 540], ['Eleven', 660]]) { const it = newItem(Date.now()); it.title = t; it.schedule.afterWaking = null; it.schedule.times = [m]; saveItem(it); } render(); });
  await p.waitForTimeout(200);
  const order = await p.evaluate(() => P.agenda(db.items, liveClock()).tasks.map((e) => e.title + (e.isBill ? '$' : '')).join());
  ok(order === 'Nine,Rent$,Eleven', 'Up Next is by time, bills among tasks (' + order + ')');
  const label = await p.evaluate(() => { const e = P.agenda(db.items, liveClock()).tasks.find((x) => x.isBill); return P.label(e, Date.now()).text; });
  ok(label === 'In 2h', 'the bill counts down to its time (' + label + ')');
  const menu = await p.evaluate(() => [...document.querySelectorAll('#todayBody [data-act]')].map((x) => x.value || x.textContent).join() + (document.getElementById('prefPutOff') ? ',setting' : ''));
  ok(menu && !/skip|later|setting/i.test(menu), 'no Skip or Later anywhere: done, or paused (' + menu + ')');
  ok(!errs.length, 'no JS errors ' + errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
