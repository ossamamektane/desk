// Every task has a day and a time: old "any day" tasks become set days (spread, at their reminder time), untimed ones "when you wake up"; bills keep "any day".
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/apps/routine/';
const KEYS = [path.join(WEB, '../../keys.js'), path.join(WEB, 'keys.js')].find((f) => fs.existsSync(f));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const T = (s) => new Date(s + 'Z').getTime();
const goal = (id, title, count, period, extra) => Object.assign({ id, title, notes: '', schedule: { kind: 'goal', every: 1, unit: 'day', start: '2026-01-01', times: [], weekdays: [], afterWaking: null, nextDue: null, nextDueTime: null, fromDone: false, goalCount: count, goalPeriod: period, monthDays: [], months: [], nth: null },
  cost: null, reminder: 'off', paused: false, pauses: [], trackFrom: '2026-01-01', log: [], logGone: [], snoozes: [], createdAt: T('2026-01-01T08:00:00'), modifiedAt: 1, deletedAt: null }, extra || {});
const done = (day, h) => ({ id: 'L' + day + (h || 12) + Math.random(), kind: 'done', at: T(day + 'T' + String(h || 12).padStart(2, '0') + ':00:00'), day, slot: null });
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const allErrs = [];
  async function page(time, items, opts = {}) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'UTC', locale: 'en-US', permissions: ['notifications'] });
    await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; let fp = path.join(WEB, f); if (f === 'keys.js' || u.pathname.endsWith('/desk/keys.js')) fp = KEYS; else if (u.pathname === '/desk/look.js') fp = path.join(__dirname, '../../../look.js'); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
    await ctx.route(/api\.github\.com|raw\.githubusercontent|workers\.dev/, (r) => r.abort());
    const data = { items, wakes: opts.wakes || {}, wakeStamps: Object.fromEntries(Object.keys(opts.wakes || {}).map((k) => [k, 1])), wakesModifiedAt: 1, settings: { reminders: true, modifiedAt: 1 } };
    // These tests start after first-use setup; the wake flow has its own test.
    await ctx.addInitScript((dd) => { if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', dd); if (!localStorage.getItem('routine-sleep')) localStorage.setItem('routine-sleep', JSON.stringify({ wakeConfirmed: true })); }, JSON.stringify(data));
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; });
    await p.clock.install({ time }); await p.goto(SITE + '#today'); await p.waitForTimeout(300);
    await p.evaluate(() => { if (sleepLog.question) dismissQuestion(); });
    p.ctx = ctx; return p;
  }
  const sched = (o) => Object.assign({ kind: 'repeating', every: 1, unit: 'day', start: '2026-03-02', times: [], weekdays: [], afterWaking: null, nextDue: null, nextDueTime: null, fromDone: false, goalCount: 3, goalPeriod: 'week', monthDays: [], months: [], nth: null }, o);
  const p = await page(T('2026-03-04T12:00:00'), [
    goal('w', 'Push-Ups', 4, 'week', { times: [], reminder: 'whenBehind', schedule: sched({ kind: 'goal', goalCount: 4, goalPeriod: 'week', times: [1320] }) }),
    goal('m', 'Call', 4, 'month', { schedule: sched({ kind: 'goal', goalCount: 4, goalPeriod: 'month' }) }),
    goal('o', 'Door', 1, 'week', { schedule: sched({ kind: 'once', start: '2026-03-10' }) }),
    goal('r', 'Razors', 4, 'month', { cost: 10, schedule: sched({ kind: 'goal', goalCount: 4, goalPeriod: 'month' }) })]);
  const items = await p.evaluate(() => Object.fromEntries(db.items.map((i) => [i.id, { s: i.schedule, reminder: i.reminder, modifiedAt: i.modifiedAt, summary: S.summary(i.schedule) }])));
  const w = items.w, m = items.m, o = items.o, r = items.r;
  ok(w.s.kind === 'repeating' && w.s.unit === 'week' && w.s.weekdays.length === 4 && w.s.times[0] === 1320 && w.reminder === 'onTime', '4 a week: 4 set days at its reminder time (' + w.summary + ')');
  ok(m.s.kind === 'repeating' && m.s.unit === 'month' && m.s.monthDays.join() === '1,8,15,22' && m.s.afterWaking === 0, '4 a month: days 1, 8, 15, 22 when you wake up (' + m.summary + ')');
  ok(o.s.afterWaking === 0 && /when you wake up/.test(o.summary), 'one-time task without a time: when you wake up (' + o.summary + ')');
  ok(r.s.kind === 'goal' && r.s.afterWaking == null && !r.s.times.length, 'an any-day bill stays any day, with no time (it\'s counted as paid) (' + r.summary + ')');
  ok(w.modifiedAt === 2 && r.modifiedAt === 1, 'changed tasks get the same stamp on every device');
  const text = await p.evaluate(() => document.body.innerText);
  ok(!/of 4 this|Any Day/.test(text), 'no any-day rows or group left');
  await p.click('[data-tab=tasks]'); await p.evaluate(() => openEditor(newItem(Date.now()), true, false)); await p.waitForTimeout(100);
  await p.selectOption('[data-f=taskRepeat]', 'week');
  ok(!(await p.locator('[data-f=anyDay]').count()), 'the task editor has no Any Day');
  // Every task reminds you at its time, even one saved with reminder "off": no Remind Me in the task editor.
  ok(!(await p.locator('[data-f=reminder]').count()), 'the task editor has no Remind Me');
  const asked = await p.evaluate(() => ['m', 'o'].map((id) => I.reminder(db.items.find((i) => i.id === id))).join() + '|' + I.reminder(db.items.find((i) => i.id === 'r')));
  ok(asked === 'onTime,onTime|off', 'tasks always remind at their time, an any-day bill never (' + asked + ')');
  ok(!/left/.test(await p.evaluate(() => document.body.innerText)), 'nothing says time left');
  ok(!p.errs.length, 'no JS errors ' + p.errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
