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
  // A new bill starts with Cash, counted when you check it off: a reminder to pay, at a time (After I Wake Up).
  // Count as Paid sits right under the Amount, saying what it does.
  await p.evaluate(() => { const it = newItem(Date.now()); it.cost = 1; openEditor(it, true, true); });
  await p.waitForTimeout(100);
  const start = await p.evaluate(() => { const c = document.querySelector('[data-f=counted]'), rows = [...document.querySelectorAll('#editorBody [data-f]')].map((x) => x.dataset.f); return { pay: document.querySelector('[data-f=payment]').value, counted: c.value, line: c.closest('td').querySelector('small').textContent, next: rows[rows.indexOf('amount') + 1], time: !!document.querySelector('[data-f=wake]') && document.querySelector('[data-f=wake]').checked }; });
  ok(start.pay === 'cash' && start.counted === 'off' && start.time && start.next === 'payment' && /On Today/.test(start.line), 'a new bill: Cash, Count as Paid When I Check It Off (a reminder), right under the Amount, at a time (' + JSON.stringify(start) + ')');
  await p.fill('[data-f=title]', 'Rent'); await p.fill('[data-f=amount]', '100');
  await p.selectOption('[data-f=counted]', 'on'); await p.waitForTimeout(700);
  const by = await p.evaluate(() => ({ time: !!document.querySelector('[data-f=wake]'), line: document.querySelector('[data-f=counted]').closest('td').querySelector('small').textContent, remind: document.querySelector('[data-f=reminder]') && [...document.querySelector('[data-f=reminder]').options].map((o) => o.value + ':' + o.text).join(), now: document.querySelector('[data-f=reminder]') && document.querySelector('[data-f=reminder]').value }));
  ok(!by.time && /totals/.test(by.line) && !(await p.locator('#saveBtn').isDisabled()), 'By Itself: only counted, no Time, saves (' + JSON.stringify(by) + ')');
  ok(by.remind === 'off:None,onTime:In the morning' && by.now === 'off', 'a bill counted by itself can still remind you (in the morning; daily: no day before), none at first: ' + JSON.stringify(by));
  // Paid With from one hand method to another keeps Count as Paid as set (Cash to Mobile Payment, still By Itself).
  await p.selectOption('[data-f=payment]', 'mobile'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.querySelector('[data-f=counted]').value === 'on'), 'Cash to Mobile Payment keeps By Itself');
  // Counted with a reminder: the day before, at 9 in the morning; saved, it says both on the Bills tab.
  await p.selectOption('[data-f=billRepeat]', 'month'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => [...document.querySelector('[data-f=reminder]').options].map((o) => o.value).join() === 'off,onTime,dayBefore'), 'monthly, it can remind the day before too');
  await p.selectOption('[data-f=reminder]', 'dayBefore'); await p.waitForTimeout(300);
  await (async () => { await p.evaluate(() => { editor.draft.schedule.monthDays = [5]; renderEditor(); }); })(); await p.waitForTimeout(300);
  await p.evaluate(() => saveEditor()); await p.waitForTimeout(300);
  const plan = await p.evaluate(() => { const it = db.items.find((i) => i.title === 'Rent'); return { auto: it.autopay, r: it.reminder, fires: remindersPlan(Date.now()).filter((x) => x.title === 'Rent').map((x) => new Date(x.date).getHours() + ':' + x.body).slice(0, 1).join(), line: itemDetails(it).replace(/&nbsp;/g, ' ') }; });
  ok(plan.auto && plan.r === 'dayBefore' && /^9:Tomorrow/.test(plan.fires) && /Counted as paid · Reminder the day before/.test(plan.line), 'a counted bill with a reminder reminds the day before and says both: ' + JSON.stringify(plan));
  await p.evaluate(() => openEditor(db.items.find((i) => i.title === 'Rent'), false, true)); await p.waitForTimeout(200);
  await p.selectOption('[data-f=billRepeat]', 'day'); await p.waitForTimeout(300);
  await p.selectOption('[data-f=payment]', 'directDebit'); await p.waitForTimeout(400);
  const auto = await p.evaluate(() => { const c = document.querySelector('[data-f=counted]'); return { off: c.disabled, v: c.value, line: c.closest('td').querySelector('small').textContent }; });
  ok(auto.off && auto.v === 'on' && /Paid With/.test(auto.line), 'a bill that pays itself shows Count as Paid fixed, and why (' + JSON.stringify(auto) + ')');
  await p.selectOption('[data-f=payment]', 'card'); await p.waitForTimeout(400);
  await p.selectOption('[data-f=counted]', 'off').catch(() => {}); await p.waitForTimeout(700);
  ok(await p.locator('[data-f=wake]').isChecked(), 'When I Check It Off: Time shows, After I Wake Up');
  await p.uncheck('[data-f=wake]'); await p.waitForTimeout(700);
  ok(await p.locator('#saveBtn').isDisabled(), 'with no time, a bill you check off can\'t be saved (Time is required)');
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
  // Any Day comes back for bills: always counted, no time, not on Today.
  await p.evaluate(() => { const it = newItem(Date.now()); it.cost = 2; openEditor(it, true, true); }); await p.waitForTimeout(100);
  await p.fill('[data-f=title]', 'Coffee'); await p.fill('[data-f=amount]', '2');
  await p.selectOption('[data-f=billRepeat]', 'week'); await p.waitForTimeout(100);
  await p.selectOption('[data-f=anyDay]', 'yes'); await p.waitForTimeout(100);
  const any = await p.evaluate(() => ({ goal: !!document.querySelector('[data-f=goalCount]'), time: !!document.querySelector('[data-f=wake]'), counted: (() => { const c = document.querySelector('[data-f=counted]'); return c.disabled && c.value === 'on' && /Any Day/.test(c.closest('td').querySelector('small').textContent); })() }));
  ok(any.goal && !any.time && any.counted, 'Any Day: times a week, no Time, always counted (' + JSON.stringify(any) + ')');
  await p.evaluate(() => saveEditor()); await p.waitForTimeout(200);
  const coffee = await p.evaluate(() => { const i = db.items.find((x) => x.title === 'Coffee'); return { kind: i.schedule.kind, onToday: P.agenda(db.items, liveClock()).tasks.some((e) => e.itemID === i.id), reminder: i.reminder }; });
  ok(coffee.kind === 'goal' && !coffee.onToday && coffee.reminder === 'off', 'an any-day bill is saved, not on Today, no reminder (' + JSON.stringify(coffee) + ')');
  // Monthly "the fifth Monday": the editor lists the next 3 real dates (months without one are skipped).
  const fifth = await p.evaluate(() => { const it = newItem(Date.now()); openEditor(it, true, false); const s = editor.draft.schedule; s.kind = 'repeating'; s.unit = 'month'; s.nth = { n: 5, wd: 2 }; s.monthDays = []; const h = sumHTML(); closeEditor(); return h; });
  ok(/Next: Mar 30, Jun 29, Aug 31/.test(fifth), 'the fifth Monday: only months that have one (' + fifth + ')');
  const menu = await p.evaluate(() => [...document.querySelectorAll('#todayBody [data-act]')].map((x) => x.value || x.textContent).join() + (document.getElementById('prefPutOff') ? ',setting' : ''));
  ok(menu && !/skip|later|setting/i.test(menu), 'no Skip or Later anywhere: done, or paused (' + menu + ')');
  ok(!errs.length, 'no JS errors ' + errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
