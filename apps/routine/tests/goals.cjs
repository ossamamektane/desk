// "Any day" tasks (3 times a week, 4 times a month) and Today's groups: Overdue, Any Time, Up Next, Coming Up, Completed.
// Run: node tests/goals.cjs (Playwright + Chromium, paths at the top, like rare.cjs).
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
  // Today as { section: [row text...] } and one row's place.
  const today = (p) => p.evaluate(() => { const out = {}; let sec = ''; for (const r of document.querySelectorAll('#todayBody tr')) { if (r.hidden) continue; const t = r.innerText.replace(/\s+/g, ' ').trim(); if (!r.querySelector('input, button')) { sec = t.replace(/ \(\d+\)$/, ''); out[sec] = out[sec] || []; continue; } if (r.querySelector('input')) out[sec].push(t.replace(/ More$/, '') + (r.querySelector('input').checked ? ' [x]' : ' [ ]') + (r.querySelector('input').disabled ? ' (grey)' : '')); } return out; });
  const where = async (p, title) => { const t = await today(p); for (const [k, v] of Object.entries(t)) { const r = v.find((x) => x.startsWith(title + ' ')); if (r) return k + ': ' + r; } return 'nowhere'; };
  const box = async (p, title) => { await p.evaluate((t) => { document.querySelectorAll('[data-tap]').forEach((x) => x.removeAttribute('data-tap')); [...document.querySelectorAll('#todayBody tr')].find((r) => r.querySelector('input') && r.innerText.trim().startsWith(t)).querySelector('input').setAttribute('data-tap', ''); }, title); await p.click('[data-tap]'); await p.waitForTimeout(800); }; // the box shows checked for a moment (look.js HOLD_MS), then the row moves
  const more = (p, title) => p.evaluate((t) => { const r = [...document.querySelectorAll('#todayBody tr')].find((r) => r.querySelector('input') && r.innerText.trim().startsWith(t)); return [...r.nextElementSibling.querySelectorAll('button')].map((x) => x.textContent); }, title);
  const count = (p, id) => p.evaluate((id) => findItem(id).log.length, id);
  const close = async (p) => { allErrs.push(...p.errs); await p.ctx.close(); };

  // 1. Check, uncheck, check: Any Time <-> Completed; back in Any Time the next day.
  let p = await page(T('2026-12-01T10:00:00'), [goal('G', 'Call Mom', 4, 'month')]);
  let w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4 this month 31 days left \[ \]$/.test(w), '1a new: Any Time, 0 of 4, 31 days left (' + w + ')');
  { await p.evaluate(() => [...document.querySelectorAll('#todayBody tr')].find((r) => r.querySelector('input') && r.innerText.trim().startsWith('Call Mom')).querySelector('input').setAttribute('data-tap', '')); await p.click('[data-tap]'); await p.waitForTimeout(150);
    const mid = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom/.test(mid) && /\[x\]/.test(mid), 'a tapped box shows checked for a moment, still in its place (' + mid + ')'); await p.waitForTimeout(650); }
  w = await where(p, 'Call Mom'); ok(/^COMPLETED: Call Mom 1 of 4 this month \[x\]$/.test(w), '1b checked: Completed, 1 of 4 (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4/.test(w) && (await count(p, 'G')) === 0, '1c unchecked: back in Any Time, 0 of 4 (' + w + ')');
  await box(p, 'Call Mom'); await p.evaluate(() => complete('G', dayOf(Date.now()), null, false)); ok((await count(p, 'G')) === 1, '1d a second check-off the same day does not count');
  await p.clock.fastForward('24:00:00'); await p.evaluate(() => tick()); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 1 of 4 this month 30 days left/.test(w), '1e next day: Any Time, 1 of 4 (' + w + ')');
  await close(p);

  // 2. Must do today: what's left needs every day that's left. Counts down to midnight; stays open after a check-off when it must.
  p = await page(T('2026-12-30T10:00:00'), [goal('G', 'Call Mom', 4, 'month', { log: [done('2026-12-05'), done('2026-12-12')] })]);
  w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 2 of 4 this month 14h left/.test(w), '2a 2 to go, 2 days left: due today (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^COMPLETED: Call Mom 3 of 4/.test(w), '2b after one: done for today (1 to go, 2 days) (' + w + ')');
  await close(p);
  p = await page(T('2026-12-31T09:00:00'), [goal('G', 'Call Mom', 4, 'month', { log: [done('2026-12-05')] })]);
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 2 of 4 .*\[ \]$/.test(w), '2c last day, 3 to go: stays in Any Time after a check-off (' + w + ')');
  await box(p, 'Call Mom'); await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^COMPLETED: Call Mom 4 of 4 .*\[x\]$/.test(w), '2d caught up: 4 of 4 in Completed (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 1 of 4/.test(w) && (await count(p, 'G')) === 1, '2e uncheck takes back all of today\'s (' + w + ')');
  await p.clock.fastForward('16:00:00'); await p.evaluate(() => tick()); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4 this month 31 days left/.test(w), '2f new month: fresh start, nothing carried over (' + w + ')');
  await close(p);

  // 3. Done early: Coming Up until the next month, greyed out; Undo says which day.
  p = await page(T('2026-12-11T10:00:00'), [goal('G', 'Call Mom', 2, 'month', { log: [done('2026-12-03'), done('2026-12-10')] })]);
  w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom Fri, Jan 1 · .* In 21 days \[ \] \(grey\)$/.test(w), '3a done for the month: Coming Up Jan 1, greyed out (' + w + ')');
  let m = await more(p, 'Call Mom'); ok(m.includes('Undo Dec 10') && !m.includes('Done'), '3b More: "Undo Dec 10", no Done (' + m.join(', ') + ')');
  await p.evaluate(() => { const e = Object.values(rowMap).find((x) => x.itemID === 'G'); onAction({ value: 'undo', dataset: { act: e.id } }); });
  w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 1 of 2/.test(w), '3c undo: open again (' + w + ')');
  await close(p);

  // 4. Added partway through the month: always the number you set, no rush that month. Lowered goal: never "3 of 2".
  p = await page(T('2026-11-30T10:00:00'), [goal('G', 'New', 4, 'month', { createdAt: T('2026-11-30T09:00:00'), trackFrom: '2026-11-30' }),
    goal('L', 'Lowered', 2, 'month', { log: [done('2026-11-02'), done('2026-11-09'), done('2026-11-30', 8)] })]);
  w = await where(p, 'New'); ok(/^UP NEXT: New 0 of 4 this month 14h left \[ \]$/.test(w), '4a added on the 30th, 4 a month: 0 of 4 (' + w + ')');
  await box(p, 'New'); w = await where(p, 'New'); ok(/^COMPLETED: New 1 of 4/.test(w), '4b its first month asks for no catching up: done for today (' + w + ')');
  await p.clock.fastForward('24:00:00'); await p.evaluate(() => tick()); w = await where(p, 'New'); ok(/^UP NEXT: New 0 of 4 this month 31 days left/.test(w), '4c December: 0 of 4, full month (' + w + ')');
  w = await where(p, 'Lowered'); ok(/^UP NEXT: Lowered 0 of 2/.test(w), '4d new month for the lowered one too (' + w + ')');
  await close(p);
  p = await page(T('2026-11-30T10:00:00'), [goal('L', 'Lowered', 2, 'month', { log: [done('2026-11-02'), done('2026-11-09'), done('2026-11-30', 8)] })]);
  w = await where(p, 'Lowered'); ok(/^COMPLETED: Lowered 2 of 2/.test(w), '4e 3 done, goal lowered to 2: 2 of 2 (' + w + ')');
  await close(p);

  // 5. Times a day: stays in Any Time until all are done. Weeks: the locale's first day.
  p = await page(T('2026-12-02T10:00:00'), [goal('D', 'Water', 3, 'day'), goal('W', 'Gym', 3, 'week')]);
  await box(p, 'Water'); await box(p, 'Water'); w = await where(p, 'Water'); ok(/^UP NEXT: Water 2 of 3 today/.test(w), '5a 2 of 3 today: still Any Time (' + w + ')');
  await box(p, 'Water'); w = await where(p, 'Water'); ok(/^COMPLETED: Water 3 of 3 today .*\[x\]$/.test(w), '5b 3 of 3: Completed (' + w + ')');
  await box(p, 'Water'); w = await where(p, 'Water'); ok(/^UP NEXT: Water 2 of 3/.test(w), '5c uncheck: one taken back (' + w + ')');
  w = await where(p, 'Gym'); ok(/Gym 0 of 3 this week 4 days left/.test(w), '5d week (Sun-Sat in en-US): Wed has 4 days left (' + w + ')');
  await close(p);

  // 6. Two devices checked it off today: unchecking takes back both. A brand-new task can be unchecked (no crash).
  p = await page(T('2026-12-02T18:00:00'), [goal('G', 'Call Mom', 4, 'month', { log: [done('2026-12-02', 9), done('2026-12-02', 10)] })]);
  w = await where(p, 'Call Mom'); ok(/^COMPLETED: Call Mom 2 of 4/.test(w), '6a two check-offs today (two devices): Completed (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4/.test(w), '6b uncheck: both taken back (' + w + ')');
  await p.evaluate(() => { const it = newItem(); it.id = 'N'; it.title = 'Fresh'; it.schedule.kind = 'goal'; it.schedule.goalCount = 4; it.schedule.goalPeriod = 'month'; db.items.push(it); commit(); });
  await box(p, 'Fresh'); await box(p, 'Fresh'); w = await where(p, 'Fresh'); ok(/^UP NEXT: Fresh 0 of 4 /.test(w) && !p.errs.length, '6c new task: check and uncheck work (' + w + ' ' + p.errs.join(';') + ')');
  await close(p);

  // 7. Done At...: a forgotten check-off yesterday counts for yesterday (then today is still open).
  p = await page(T('2026-12-10T10:00:00'), [goal('G', 'Call Mom', 4, 'month')]);
  m = await more(p, 'Call Mom'); ok(m.includes('Done At...'), '7a Done At... offered (' + m.join(', ') + ')');
  await p.evaluate(() => complete('G', dayOf(Date.now()), null, false, Date.now() - 864e5));
  w = await where(p, 'Call Mom'); const lg = await p.evaluate(() => findItem('G').log.map((e) => e.day).join());
  ok(/^UP NEXT: Call Mom 1 of 4/.test(w) && lg === '2026-12-09', '7b counted on Dec 9, today still open (' + w + ', ' + lg + ')');
  await close(p);

  // 8. Reminders follow the same rules: none once done today; "when behind" only when behind or due today.
  p = await page(T('2026-12-20T10:00:00'), [goal('R', 'Behind', 4, 'month', { reminder: 'whenBehind', schedule: Object.assign(goal().schedule, { goalCount: 4, goalPeriod: 'month', times: [1260] }) }),
    goal('S', 'OnTrack', 4, 'month', { reminder: 'whenBehind', log: [done('2026-12-02'), done('2026-12-08'), done('2026-12-14')], schedule: Object.assign(goal().schedule, { goalCount: 4, goalPeriod: 'month', times: [1260] }) }),
    goal('U', 'DoneToday', 4, 'month', { reminder: 'onTime', log: [done('2026-12-20', 9)], schedule: Object.assign(goal().schedule, { goalCount: 4, goalPeriod: 'month', times: [1260] }) })]);
  const plan = await p.evaluate(() => remindersPlan(Date.now()).map((x) => x.title + '@' + dayOf(x.date)));
  ok(plan.includes('Behind@2026-12-20') && !plan.includes('OnTrack@2026-12-20') && !plan.includes('DoneToday@2026-12-20') && plan.includes('DoneToday@2026-12-21'),
    '8 reminders: behind yes, on track no, done today no (tomorrow yes) (' + plan.slice(0, 8).join(', ') + ')');
  await close(p);

  // 9. Today's groups: Overdue (earlier days) first, any-day tasks, Up Next (today's times, a little late included). Snoozed overdue goes to Up Next.
  const once = (id, title, day, times) => Object.assign(goal(id, title, 1, 'month'), { schedule: Object.assign(goal().schedule, { kind: 'once', start: day, times: times || [] }) });
  p = await page(T('2026-12-10T12:00:00'), [once('O', 'Door', '2026-12-08'), once('A', 'Read', '2026-12-10'), once('U', 'Call', '2026-12-10', [11 * 60]), goal('G', 'Mom', 4, 'month'),
    Object.assign(once('Z', 'Snoozed', '2026-12-09'), { snoozes: [{ day: '2026-12-09', slot: null, until: T('2026-12-10T15:00:00') }] })]);
  const t9 = await today(p), keys9 = Object.keys(t9).join(' / ');
  const next9 = t9['UP NEXT'] || [];
  ok(keys9.startsWith('UP NEXT / COMPLETED'), '9a two sections (' + keys9 + ')');
  ok(next9.length === 5 && /^Door /.test(next9[0]), '9b earlier overdue first (' + next9.join(' | ') + ')');
  ok(/^Mom /.test(next9[1] || '') && /^Read .*After waking/.test(next9[4] || ''), '9c any-day tasks follow; a task saved without a time waits for the wake-up (' + next9.join(' | ') + ')');
  ok(next9.some(x => /^Call .*1h late/.test(x)) && next9.some(x => /^Snoozed /.test(x)), '9d scheduled and snoozed tasks retained (' + next9.join(' | ') + ')');
  await close(p);

  // 10. Paused for part of the month: still your number, but no rush and never "behind" that month.
  p = await page(T('2026-12-30T10:00:00'), [goal('P', 'Paused', 4, 'month', { reminder: 'whenBehind', pauses: [{ start: '2026-12-05', end: '2026-12-20' }], trackFrom: '2026-12-20' }),
    goal('N', 'Never', 4, 'month', { reminder: 'whenBehind' }),
    goal('P2', 'PausedAt9', 4, 'month', { reminder: 'whenBehind', pauses: [{ start: '2026-12-05', end: '2026-12-20' }], trackFrom: '2026-12-20', schedule: Object.assign(goal().schedule, { goalCount: 4, goalPeriod: 'month', times: [1260] }) }),
    goal('N2', 'NeverAt9', 4, 'month', { reminder: 'whenBehind', schedule: Object.assign(goal().schedule, { goalCount: 4, goalPeriod: 'month', times: [1260] }) })]);
  w = await where(p, 'Paused'); ok(/^UP NEXT: Paused 0 of 4 this month 2 days left/.test(w), '10a paused Dec 5-20: 0 of 4, 2 days left, no rush (' + w + ')');
  w = await where(p, 'Never'); ok(/^UP NEXT: Never 0 of 4 this month 14h left/.test(w), '10b never paused: due today (' + w + ')');
  const plan10 = await p.evaluate(() => remindersPlan(Date.now()).map((x) => x.title));
  ok(!plan10.includes('PausedAt9') && plan10.includes('NeverAt9'), '10c "when behind" reminder: none after a pause, yes when never paused (' + plan10.join(', ') + ')');
  await p.clock.fastForward('48:00:00'); await p.evaluate(() => tick()); w = await where(p, 'Paused'); ok(/^UP NEXT: Paused 0 of 4 this month 31 days left/.test(w), '10d January: a normal month again (' + w + ')');
  await close(p);

  // 11. Made in the editor, the way you would: Monthly, Any Day, 4 times (on the 30th); Weekly, Any Day, 3 times.
  const field = (p, f, v) => p.evaluate(([f, v]) => { const t = document.querySelector('#editorBody [data-f="' + f + '"]'); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }, [f, v]);
  const addInEditor = async (p, title, repeat, count) => {
    await p.evaluate(() => document.getElementById('addTask2').click()); await p.waitForTimeout(100);
    await field(p, 'title', title); await field(p, 'taskRepeat', repeat); await field(p, 'anyDay', 'yes'); await field(p, 'goalCount', String(count));
    await p.evaluate(() => document.getElementById('saveBtn').click()); await p.evaluate(() => { location.hash = '#today'; }); await p.waitForTimeout(150);
  };
  p = await page(T('2026-11-30T10:00:00'), []);
  await addInEditor(p, 'Call Mom', 'month', 4); await addInEditor(p, 'Gym', 'week', 3);
  w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4 this month 14h left \[ \]$/.test(w), '11a editor, 4 times a month, added on the 30th: 0 of 4 (' + w + ')');
  w = await where(p, 'Gym'); ok(/^UP NEXT: Gym 0 of 3 this week 6 days left \[ \]$/.test(w), '11b editor, 3 times a week, added on a Monday (Sun-Sat week): 0 of 3, 6 days left (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^COMPLETED: Call Mom 1 of 4 .*\[x\]$/.test(w), '11c check: Completed (' + w + ')');
  await box(p, 'Call Mom'); w = await where(p, 'Call Mom'); ok(/^UP NEXT: Call Mom 0 of 4 /.test(w) && !p.errs.length, '11d uncheck: back, no errors (' + w + ' ' + p.errs.join(';') + ')');
  await close(p);

  // 12. Partial first month: deliberately record another completion, but never exceed the target.
  p = await page(T('2026-11-30T22:00:00'), [goal('G', 'Monthly', 3, 'month', { createdAt: T('2026-11-30T08:00:00'), trackFrom: '2026-11-30' })]);
  await box(p, 'Monthly');
  ok((await more(p, 'Monthly')).includes('Done Again'), '12a completed partial goal offers Done Again');
  await p.evaluate(() => { const e = Object.values(rowMap).find(x => x.itemID === 'G'); onAction({ value: 'again', dataset: { act: e.id } }); });
  w = await where(p, 'Monthly'); ok(/^COMPLETED: Monthly 2 of 3 this month \[x\]$/.test(w), '12b second completion, no countdown (' + w + ')');
  await p.evaluate(() => { const e = Object.values(rowMap).find(x => x.itemID === 'G'); onAction({ value: 'again', dataset: { act: e.id } }); });
  ok((await count(p, 'G')) === 3 && !(await more(p, 'Monthly')).includes('Done Again'), '12c disappears when goal is met');
  await box(p, 'Monthly'); ok((await count(p, 'G')) === 0, '12d uncheck reverses today’s completions'); await close(p);

  // 13. Two main sections and a fold-out note that survives a clock refresh.
  p = await page(T('2026-12-01T10:00:00'), [goal('N', 'Notes Task', 3, 'month', { notes: 'First line\nSecond line' })]);
  let shape = await p.evaluate(() => [...document.querySelectorAll('#todayBody tr')].filter(r => r.querySelector('td[bgcolor]')).map(r => r.innerText.trim().replace(/ \([0-9]+\)$/, '')));
  ok(shape.join('/') === 'UP NEXT/COMPLETED', '13a two main headings: ' + shape);
  ok(await p.evaluate(() => !document.querySelector('#todayBody [data-subsection]')), '13a no subsection labels');
  await p.click('#todayBody details[data-note] summary'); await p.evaluate(() => render());
  ok(await p.evaluate(() => { const d = document.querySelector('#todayBody details[data-note]'); return d.open && d.innerText.includes('Second line'); }), '13b notes stay open through refresh');
  await box(p, 'Notes Task'); shape = await p.evaluate(() => [...document.querySelectorAll('#todayBody tr')].filter(r => r.querySelector('td[bgcolor]')).map(r => r.innerText.trim().replace(/ \([0-9]+\)$/, '')));
  ok(shape.join('/') === 'UP NEXT/COMPLETED', '13c exactly two main sections: ' + shape); await close(p);

  // Finished one-time tasks stay in Today and history, but not the task-management list.
  const onceTask = goal('O', 'Fix Once', 1, 'month'); onceTask.schedule.kind = 'once'; onceTask.schedule.start = '2026-12-01';
  p = await page(T('2026-12-01T10:00:00'), [onceTask, goal('G', 'Active', 2, 'month')]);
  await box(p, 'Fix Once');
  ok(await p.evaluate(() => { render(); return !document.querySelector('#tasksBody').innerText.includes('Fix Once') && document.querySelector('#tasksBody').innerText.includes('1 Tasks') && document.querySelector('#todayBody').innerText.includes('Fix Once') && findItem('O').log.length === 1 && document.querySelector('#taskSummary').innerText.includes('1 tasks completed today'); }), '14a finished once hidden from Tasks, retained in Today and totals');
  await box(p, 'Fix Once');
  ok(await p.evaluate(() => { render(); return document.querySelector('#tasksBody').innerText.includes('Fix Once') && findItem('O').log.length === 0; }), '14b undo restores the one-time task'); await close(p);

  console.log(allErrs.length ? 'PAGE ERRORS: ' + allErrs.join(' | ') : 'no page errors');
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close(); process.exit(fails || allErrs.length ? 1 : 0);
})();
