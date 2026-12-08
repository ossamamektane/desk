// Bills: each bill's cost for the year and its share of all bills' ("3,650 MAD a year · 72% of all"; one-time bills count in all), a paused
// one's "a year saved", and the line for all paused ones; a bill due on several days a month counts each of them.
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
    const data = { items, wakes: opts.wakes || {}, wakeStamps: Object.fromEntries(Object.keys(opts.wakes || {}).map((k) => [k, 1])), wakesModifiedAt: 1, settings: { reminders: true, modifiedAt: 1, currency: 'MAD' } };
    // These tests start after first-use setup; the wake flow has its own test.
    await ctx.addInitScript((dd) => { if (!localStorage.getItem('routine-data')) localStorage.setItem('routine-data', dd); if (!localStorage.getItem('routine-sleep')) localStorage.setItem('routine-sleep', JSON.stringify({ wakeConfirmed: true })); }, JSON.stringify(data));
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; });
    await p.clock.install({ time }); await p.goto(SITE + '#today'); await p.waitForTimeout(300);
    p.ctx = ctx; return p;
  }
  const rep = (unit, extra) => Object.assign({ kind: 'repeating', every: 1, unit, start: '2026-01-01', times: [], weekdays: [], afterWaking: null, nextDue: null, nextDueTime: null, fromDone: false, goalCount: null, goalPeriod: null, monthDays: [], months: [], nth: null }, extra || {});
  const bill = (id, title, cost, schedule, extra) => goal(id, title, 1, 'day', Object.assign({ cost, schedule }, extra || {}));
  const p = await page(T('2026-03-02T09:30:00'), [bill('h', 'Haircut', 25, rep('month', { monthDays: [1, 10, 20] })), bill('c', 'Cigarettes', 10, rep('day')), bill('v', 'Vape', 5, rep('day'), { paused: true, pauses: [{ from: T('2026-02-01T08:00:00'), to: null }] }), bill('o', 'Passport', 500, rep('day', { kind: 'once', start: '2026-05-01', nextDue: '2026-05-01' }))]);
  await p.click('[data-tab=bills]'); await p.waitForTimeout(200);
  const row = (t) => p.evaluate((t) => { const r = [...document.querySelectorAll('#billsBody tr')].find((x) => x.textContent.includes(t)); return r ? r.innerText : ''; }, t);
  const h = await row('Haircut'), c = await row('Cigarettes'), v = await row('Vape'), o = await row('Passport');
  ok(/900 MAD a year · 18% of all/.test(h), 'three days a month: 36 haircuts a year, its share ' + JSON.stringify(h));
  ok(/3,650 MAD a year · 72% of all/.test(c), 'every day: its year and share ' + JSON.stringify(c));
  ok(/1,825 MAD a year saved/.test(v) && !/of all/.test(v), 'paused: what pausing saves, no share ' + JSON.stringify(v));
  ok(!!o && !/a year/.test(o), 'one-time: no yearly cost ' + JSON.stringify(o));
  const sum = await p.evaluate(() => document.getElementById('billSummary').innerText);
  const inside = await p.evaluate(() => document.getElementById('billSummary').querySelector('details').textContent);
  ok(/5,050 MAD this year/.test(sum) && !/saved/.test(sum), 'summary: the year; what pausing saves stays folded ' + JSON.stringify(sum));
  ok(/Excludes 1 paused bill: 1,825 MAD a year saved\./.test(inside), 'in the fold-out: what pausing saves ' + JSON.stringify(inside.slice(-80)));
  ok(!p.errs.length, 'no JS errors ' + p.errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
