// After midnight, before sleeping, it is still the day you woke up: an edit then counts from that day (livingDay), and a task
// saved by an older version with the calendar day (trackFrom tomorrow) is put back, so it counts down instead of "After waking".
// On Today, a task's steps sit right under its name, then Notes; when it is is the last line (on Tasks too).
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
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; });
    await p.clock.install({ time }); await p.goto(SITE + '#today'); await p.waitForTimeout(300);
    p.ctx = ctx; return p;
  }
  const sched = { kind: 'repeating', every: 5, unit: 'hour', start: '2026-02-01', times: [], weekdays: [], afterWaking: 15, nextDue: null, nextDueTime: null, fromDone: true, goalCount: 3, goalPeriod: 'week', monthDays: [], months: [], nth: null };
  const eat = goal('eat', 'Eat', 1, 'week', { schedule: sched, reminder: 'onTime', trackFrom: '2026-03-03', steps: ['Vegetables', 'Eggs'], notes: 'Slowly',
    log: [{ id: 'a', kind: 'done', at: T('2026-03-02T23:15:00'), day: '2026-03-02', slot: 0 }] });
  const p = await page(T('2026-03-03T04:12:00'), [eat], { wakes: { '2026-03-02': 800 } });
  const st = await p.evaluate(() => ({ living: livingDay(), day: liveClock().day, track: db.items[0].trackFrom, row: document.querySelector('#todayBody').innerText }));
  ok(st.living === '2026-03-02' && st.day === '2026-03-02', 'at 4:12 am, up since 1:20 pm, the day being lived is still yesterday: ' + JSON.stringify([st.living, st.day]));
  ok(st.track === '2026-03-02', 'a start saved as tomorrow (the calendar day) is put back to the day being lived: ' + st.track);
  ok(/Eat/.test(st.row) && !/After waking/.test(st.row) && /In\s3m/.test(st.row), 'Eat, 5 hours after 11:15 pm, says In 3m, not After waking: ' + JSON.stringify(st.row));
  const order = await p.evaluate(() => { const td = document.querySelector('#todayBody [data-step]').closest('td'); return td.innerText.split('\n').map((x) => x.trim()).filter(Boolean); });
  ok(order.join('|').replace(/\u00a0/g, ' ') === 'Eat|Vegetables|Eggs|Notes|4:15 AM · Every 5 hours', 'the steps sit right under the name, then Notes; when it is is the last line: ' + JSON.stringify(order));
  await p.evaluate(() => showTab('tasks')); await p.waitForTimeout(200);
  const t = await p.evaluate(() => { const td = document.querySelector('#tab-tasks [data-fold$=":notes"]').closest('td'); return { text: td.innerText, h: td.querySelector('details').getBoundingClientRect(), n: td.querySelector('[data-fold$=":notes"]').getBoundingClientRect() }; });
  ok(/^Eat\n+Steps \(2\)\nNotes\nEvery 5 hours/.test(t.text) && t.n.top - t.h.bottom < 2, 'Tasks: Steps and Notes fold-outs sit together (no blank line), when and how last: ' + JSON.stringify(t.text) + ' gap ' + (t.n.top - t.h.bottom));
  ok(!p.errs.length, 'no errors: ' + p.errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
