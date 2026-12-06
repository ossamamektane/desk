// Steps: one task with steps (Shave, then Cold Shower) is checked step by step on Today; the last completes it; unchecking unchecks them.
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
  const task = goal('t1', 'Wash Up', 1, 'week', { steps: ['Shave', 'Cold Shower'], reminder: 'onTime', schedule: { kind: 'once', every: 1, unit: 'day', start: '2026-03-02', times: [540], weekdays: [], afterWaking: null, nextDue: null, nextDueTime: null, fromDone: false, goalCount: 1, goalPeriod: 'week', monthDays: [], months: [], nth: null } });
  const p = await page(T('2026-03-02T09:30:00'), [task]);
  const boxes = () => p.evaluate(() => [...document.querySelectorAll('#todayBody [data-step]')].map((b) => b.closest('label').innerText.trim() + (b.checked ? ' [x]' : ' [ ]')));
  ok((await boxes()).join() === 'Shave [ ],Cold Shower [ ]', 'each step is a box under the task (' + (await boxes()).join() + ')');
  await p.check('#todayBody [data-step][value="0"]'); await p.waitForTimeout(700);
  let st = await p.evaluate(() => ({ steps: db.items[0].stepLog.length, done: db.items[0].log.length }));
  ok(st.steps === 1 && st.done === 0 && (await boxes()).join() === 'Shave [x],Cold Shower [ ]', 'one step checked, the task still open');
  await p.reload(); await p.waitForTimeout(400);
  ok((await boxes()).join() === 'Shave [x],Cold Shower [ ]', 'a checked step stays after reload');
  await p.check('#todayBody [data-step][value="1"]'); await p.waitForTimeout(900);
  st = await p.evaluate(() => ({ steps: db.items[0].stepLog.length, done: db.items[0].log.length }));
  ok(st.done === 1 && !(await boxes()).length, 'the last step completes the task (steps no longer shown)');
  await p.uncheck('#todayBody [data-check]'); await p.waitForTimeout(900);
  st = await p.evaluate(() => ({ steps: db.items[0].stepLog.length, done: db.items[0].log.length }));
  ok(st.done === 0 && st.steps === 0 && (await boxes()).join() === 'Shave [ ],Cold Shower [ ]', 'unchecking the task unchecks its steps');
  const merged = await p.evaluate(() => { const a = clone(db.items[0]), b = clone(a); b.stepLog.push({ id: 'x', at: Date.now(), day: '2026-03-02', slot: 540, step: 0 }); b.modifiedAt = a.modifiedAt - 1; const m = mergeItem(a, b); const back = mergeItem(b, a); return m.stepLog.length === 1 && sameText({ items: [m] }) === sameText({ items: [back] }); });
  ok(merged, 'a step checked on another device merges in, the same both ways');
  ok(await p.evaluate(() => remindersPlan(Date.parse('2026-03-02T08:00:00Z')).some((r) => /Shave and Cold Shower/.test(r.body))), 'the reminder names the steps');
  await p.evaluate(() => openEditor(db.items[0], false, false)); await p.waitForTimeout(100);
  await p.fill('[data-f=steps]', ' Shave \n\nCold Shower\nBrush Teeth '); await p.evaluate(() => saveEditor()); await p.waitForTimeout(200);
  ok((await p.evaluate(() => db.items[0].steps.join('|'))) === 'Shave|Cold Shower|Brush Teeth', 'the editor saves the steps, one a line, blanks dropped');
  ok(!p.errs.length, 'no JS errors ' + p.errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
