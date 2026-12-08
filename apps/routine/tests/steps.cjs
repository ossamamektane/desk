// Steps: one task with steps (Shave, then Cold Shower) is checked step by step on Today; the last completes it; checking the task checks them all; unchecking a step opens it again; unchecking the task unchecks them.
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
  ok(st.done === 1 && (await boxes()).join() === 'Shave [x],Cold Shower [x]', 'the last step completes the task (its steps show checked): ' + (await boxes()).join());
  await p.uncheck('#todayBody [data-step][value="0"]'); await p.waitForTimeout(900);
  st = await p.evaluate(() => ({ steps: db.items[0].stepLog.map((x) => x.step).join(), done: db.items[0].log.length }));
  ok(st.done === 0 && st.steps === '1' && (await boxes()).join() === 'Shave [ ],Cold Shower [x]', 'unchecking a step of a done task opens it again, only that step unchecked: ' + JSON.stringify(st) + ' ' + (await boxes()).join());
  await p.uncheck('#todayBody [data-step][value="1"]'); await p.waitForTimeout(900);
  await p.check('#todayBody [data-check]'); await p.waitForTimeout(900);
  st = await p.evaluate(() => ({ steps: db.items[0].stepLog.length, done: db.items[0].log.length }));
  ok(st.done === 1 && (await boxes()).join() === 'Shave [x],Cold Shower [x]', 'checking the task shows all its steps checked: ' + (await boxes()).join());
  await p.uncheck('#todayBody [data-check]'); await p.waitForTimeout(900);
  st = await p.evaluate(() => ({ steps: db.items[0].stepLog.length, done: db.items[0].log.length }));
  ok(st.done === 0 && st.steps === 0 && (await boxes()).join() === 'Shave [ ],Cold Shower [ ]', 'unchecking the task unchecks its steps');
  // The boxes show each other at once, while the tap is held (look.js), before the row moves.
  const soon = async (sel) => { await p.click(sel); return p.evaluate(() => ({ done: db.items[0].log.length, main: document.querySelector('#todayBody [data-check]').checked, steps: [...document.querySelectorAll('#todayBody [data-step]')].map((b) => b.checked).join() })); };
  let now = await soon('#todayBody [data-check]');
  ok(now.done === 0 && now.steps === 'true,true', 'checking the task ticks its steps at once, before the row moves: ' + JSON.stringify(now)); await p.waitForTimeout(900);
  now = await soon('#todayBody [data-step][value="0"]');
  ok(!now.main && now.steps === 'false,true', 'unchecking a step unticks the task at once: ' + JSON.stringify(now)); await p.waitForTimeout(900);
  now = await soon('#todayBody [data-step][value="0"]');
  ok(now.main && now.steps === 'true,true', 'checking the last step ticks the task at once: ' + JSON.stringify(now)); await p.waitForTimeout(900);
  now = await soon('#todayBody [data-check]');
  ok(!now.main && now.steps === 'false,false', 'unchecking the task unticks its steps at once: ' + JSON.stringify(now)); await p.waitForTimeout(900);
  ok(await p.evaluate(() => db.items[0].log.length === 0 && db.items[0].stepLog.length === 0), 'and the saved task agrees');
  const merged = await p.evaluate(() => { const a = clone(db.items[0]), b = clone(a); b.stepLog.push({ id: 'x', at: Date.now(), day: '2026-03-02', slot: 540, step: 0 }); b.modifiedAt = a.modifiedAt - 1; const m = mergeItem(a, b); const back = mergeItem(b, a); return m.stepLog.length === 1 && sameText({ items: [m] }) === sameText({ items: [back] }); });
  ok(merged, 'a step checked on another device merges in, the same both ways');
  ok(await p.evaluate(() => remindersPlan(Date.parse('2026-03-02T08:00:00Z')).some((r) => /Shave and Cold Shower/.test(r.body))), 'the reminder names the steps');
  await p.evaluate(() => openEditor(db.items[0], false, false)); await p.waitForTimeout(100);
  ok((await p.evaluate(() => [...document.querySelectorAll('[data-f=step]')].map((x) => x.value).join('|'))) === 'Shave|Cold Shower', 'the editor shows a field for each step');
  await p.click('[data-e=addStep]'); await p.keyboard.type(' Brush Teeth '); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok((await p.locator('[data-f=step]').count()) === 4 && await p.evaluate(() => document.activeElement.dataset.k === '3'), 'Enter adds the next step');
  ok(!(await p.locator('[data-e=upStep][value="0"]').count()), 'the first step has no Move Up');
  await p.click('[data-e=upStep][value="1"]'); await p.waitForTimeout(100);
  ok((await p.evaluate(() => [...document.querySelectorAll('[data-f=step]')].map((x) => x.value.trim()).join('|'))) === 'Cold Shower|Shave|Brush Teeth|', 'Move Up swaps a step with the one above');
  await p.click('[data-e=removeStep][value="1"]'); await p.evaluate(() => saveEditor()); await p.waitForTimeout(200);
  ok((await p.evaluate(() => db.items[0].steps.join('|'))) === 'Cold Shower|Brush Teeth', 'Remove takes one out; blanks are dropped when saved');
  // Done ahead: a wake-timed task's next one (Coming Up), checked today after waking, counts for its own day.
  const ahead = await p.evaluate(() => { const it = newItem(Date.now()); it.title = 'Ahead'; it.steps = ['A', 'B']; it.schedule.unit = 'week'; it.schedule.weekdays = [weekday(addDays(liveClock().day, 1))]; it.schedule.afterWaking = 0; saveItem(it);
    setWake(Date.now() - 3600e3); commitWakes(); const row = () => P.agenda(db.items, liveClock()).tasks.find((e) => e.itemID === it.id); const r = row(); checkStep(it.id, r.day, r.slot, 0, true); checkStep(it.id, r.day, r.slot, 1, true); const after = row(); return { before: r.day, after: after && after.day, ahead: findItem(it.id).log.every((e) => e.ahead) }; });
  ok(ahead.ahead && ahead.after > ahead.before, 'a Coming Up row done ahead counts for its day (' + JSON.stringify(ahead) + ')');
  // A bill's steps are its list (Groceries: what to buy); the last one marks it paid.
  const bill = await p.evaluate(() => { const it = newItem(Date.now()); it.title = 'Groceries'; it.cost = 100; it.steps = ['Milk', 'Bread']; it.schedule.start = liveClock().day; saveItem(it); render();
    const row = P.agenda(db.items, liveClock()).tasks.concat(P.agenda(db.items, liveClock()).bills || []).find((e) => e.itemID === it.id); const shown = document.querySelectorAll('#todayBody [data-step="' + row.id + '"]').length;
    checkStep(it.id, row.day, row.slot, 0, true); checkStep(it.id, row.day, row.slot, 1, true); return { shown, paid: findItem(it.id).log.filter((e) => e.kind === 'done').length }; });
  ok(bill.shown === 2 && bill.paid === 1, 'a bill shows its list as boxes; the last one marks it paid (' + JSON.stringify(bill) + ')');
  const tab = await p.evaluate(() => { location.hash = '#bills'; render(); return [...document.querySelectorAll('#billsBody details summary')].map((x) => x.innerText + ':' + x.parentNode.innerText.replace(/\s+/g, ' ')).join(); });
  ok(/Steps \(2\).*1\. Milk.*2\. Bread/.test(tab), 'the Bills tab lists a bill\'s steps in a fold-out (' + tab + ')');
  ok(!p.errs.length, 'no JS errors ' + p.errs.join('; '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
