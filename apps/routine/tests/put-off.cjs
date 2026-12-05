// Settings › Skip and Later: on, a due task's More has Skip and Later...; off (synced, db.settings.putOff), neither.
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
    await ctx.addInitScript((dd) => { if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', dd); }, JSON.stringify(data));
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('dialog', (x) => x.accept());
    await p.clock.install({ time }); await p.goto(SITE + '#today'); await p.waitForTimeout(300);
    p.ctx = ctx; return p;
  }
  const task = goal('t1', 'Stretch', 1, 'week', { schedule: { kind: 'once', every: 1, unit: 'day', start: '2026-03-02', times: ['09:00'], weekdays: [], afterWaking: null, nextDue: '2026-03-02', nextDueTime: '09:00', fromDone: false, goalCount: null, goalPeriod: null, monthDays: [], months: [], nth: null } });
  const p = await page(T('2026-03-02T09:30:00'), [task]);
  const menu = () => p.evaluate(() => [...document.querySelectorAll('#todayBody tr[data-menu] button')].map((x) => x.textContent));
  const before = await menu(); ok(before.includes('Skip') && before.includes('Later...'), 'on: Skip and Later... ' + before.join(', '));
  await p.click('[data-tab=settings]'); ok(await p.isChecked('#prefPutOff'), 'on by default');
  await p.uncheck('#prefPutOff'); await p.waitForTimeout(600);
  const after = await menu(); ok(!after.includes('Skip') && !after.includes('Later...') && after.includes('Edit...'), 'off: neither ' + after.join(', '));
  ok(await p.evaluate(() => db.settings.putOff === false && syncPayload().settings.putOff === false), 'off is a synced setting');
  ok(!p.errs.length, 'no JS errors ' + p.errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
