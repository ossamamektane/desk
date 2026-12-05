// Stress test: random tasks and bills of every kind, random real actions (check, uncheck, Undo, Skip, Later, pause,
// edit, delete, duplicate, wake-up, another device's check-offs, reload) and the clock jumping around.
// After every step the screen must agree with the data. Run: node tests/fuzz.cjs [seeds] [steps]
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/apps/routine/';
const KEYS = [path.join(WEB, '../../keys.js'), path.join(WEB, 'keys.js')].find((f) => fs.existsSync(f));
const SEEDS = +(process.argv[2] || 6), STEPS = +(process.argv[3] || 250);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const problems = new Map();
  for (let seed = 1; seed <= SEEDS; seed++) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: ['UTC', 'Africa/Casablanca', 'America/New_York', 'Asia/Tokyo'][seed % 4], locale: ['en-US', 'en-GB', 'fr-FR'][seed % 3], permissions: ['notifications'] });
    await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; let fp = path.join(WEB, f); if (f === 'keys.js' || u.pathname.endsWith('/desk/keys.js')) fp = KEYS; if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
    await ctx.route(/api\.github\.com|raw\.githubusercontent|workers\.dev/, (r) => r.abort());
    await ctx.addInitScript(() => { window.DESK_INSTANT = true; }); // each tap lands at once (look.js holds a box's change otherwise)
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (x) => x.accept());
    await p.clock.install({ time: new Date('2026-11-' + String(20 + (seed % 9)).padStart(2, '0') + 'T0' + (seed % 10) + ':17:00Z').getTime() });
    await p.goto(SITE + '#today'); await p.waitForTimeout(300);
    await p.clock.pauseAt((await p.evaluate(() => Date.now())) + 1000);
    const add = (msg, detail) => { const k = msg; if (!problems.has(k)) problems.set(k, { n: 0, ex: detail + ' (seed ' + seed + ')' }); problems.get(k).n++; };
    // Random items of every kind.
    const helpers = (seed) => p.evaluate((seed) => {
      let x = seed * 9301 + 49297 + Math.floor(Math.random() * 1000); window.rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280); const pick = (a) => a[Math.floor(rnd() * a.length)];
      window.pick = pick; window.makeRandom = (k) => {
        const it = newItem(Date.now()); it.id = 'F' + k + '-' + Math.floor(rnd() * 1e6); it.title = 'T' + k; const s = it.schedule; const today = dayOf(Date.now());
        const kind = pick(['daily', 'dailyTime', 'wake', 'weekly', 'monthDays', 'nth', 'hourly', 'hourlyDone', 'afterDone', 'afterDoneHour', 'once', 'onceTime', 'goalDay', 'goalWeek', 'goalMonth', 'every3']);
        s.start = addDays(today, Math.floor(rnd() * 9) - 6);
        if (kind === 'daily') { s.kind = 'repeating'; s.unit = 'day'; }
        if (kind === 'every3') { s.kind = 'repeating'; s.unit = 'day'; s.every = 3; }
        if (kind === 'dailyTime') { s.kind = 'repeating'; s.unit = 'day'; s.times = [Math.floor(rnd() * 1440), Math.floor(rnd() * 1440)]; }
        if (kind === 'wake') { s.kind = 'repeating'; s.unit = 'day'; s.afterWaking = Math.floor(rnd() * 600); }
        if (kind === 'weekly') { s.kind = 'repeating'; s.unit = 'week'; s.weekdays = [1 + Math.floor(rnd() * 7), 1 + Math.floor(rnd() * 7)]; }
        if (kind === 'monthDays') { s.kind = 'repeating'; s.unit = 'month'; s.monthDays = [1 + Math.floor(rnd() * 31)]; }
        if (kind === 'nth') { s.kind = 'repeating'; s.unit = 'month'; s.nth = { n: pick([1, 2, 3, 4, 5, -1]), wd: 1 + Math.floor(rnd() * 7) }; }
        if (kind === 'hourly') { s.kind = 'repeating'; s.unit = 'hour'; s.every = 1 + Math.floor(rnd() * 6); if (rnd() < 0.5) s.afterWaking = Math.floor(rnd() * 120); }
        if (kind === 'hourlyDone') { s.kind = 'repeating'; s.unit = 'hour'; s.every = 1 + Math.floor(rnd() * 8); s.fromDone = true; if (rnd() < 0.5) s.afterWaking = Math.floor(rnd() * 120); }
        if (kind === 'afterDone') { s.kind = 'afterDone'; s.unit = pick(['day', 'week', 'month']); s.every = 1 + Math.floor(rnd() * 3); s.nextDue = s.start; if (rnd() < 0.4) s.times = [Math.floor(rnd() * 1440)]; }
        if (kind === 'afterDoneHour') { s.kind = 'afterDone'; s.unit = 'hour'; s.every = 1 + Math.floor(rnd() * 12); s.nextDue = s.start; }
        if (kind === 'once') { s.kind = 'once'; }
        if (kind === 'onceTime') { s.kind = 'once'; s.times = [Math.floor(rnd() * 1440)]; }
        if (kind.startsWith('goal')) { s.kind = 'goal'; s.goalPeriod = kind.slice(4).toLowerCase(); s.goalCount = 1 + Math.floor(rnd() * 6); if (rnd() < 0.3) s.times = [Math.floor(rnd() * 1440)]; it.reminder = pick(['onTime', 'whenBehind']); }
        if (rnd() < 0.25 && !kind.startsWith('hourly')) { it.cost = 1 + Math.floor(rnd() * 500); it.payment = pick(['cash', 'card', 'autoRenew', 'directDebit', 'transfer']); it.reminder = pick(['off', 'dayBefore', 'onTime']); }
        return it;
      };
    }, seed);
    await helpers(seed);
    await p.evaluate(() => { for (let k = 0; k < 18; k++) saveItem(makeRandom(k)); setWake(Date.now() - Math.floor(rnd() * 8) * 3600e3); commitWakes(); });
    for (let step = 0; step < STEPS; step++) {
      const r = await p.evaluate(() => {
        const out = { act: '', bad: [] };
        try {
          const rows = Object.values(rowMap), act = pick(['check', 'check', 'check', 'uncheck', 'uncheck', 'more', 'more', 'pause', 'edit', 'delete', 'dup', 'wake', 'device', 'add', 'roundtrip', 'roundtrip', 'none']);
          out.act = act;
          const boxes = [...document.querySelectorAll('#todayBody input[type=checkbox]')];
          if (act === 'check') { const c = boxes.filter((x) => !x.checked && !x.disabled); if (c.length) { const bx = pick(c); out.act += ' ' + bx.dataset.check; bx.click(); } }
          if (act === 'uncheck') { const c = boxes.filter((x) => x.checked); if (c.length) { const bx = pick(c), id = bx.dataset.check; out.act += ' ' + id; bx.click(); if ([...document.querySelectorAll('#todayBody input[type=checkbox]')].some((y) => y.dataset.check === id && y.checked)) out.bad.push('unchecked box came back checked: ' + id); } }
          if (act === 'more' && rows.length) { const e = pick(rows); const btns = [...document.querySelectorAll('[data-act="' + CSS.escape(e.id) + '"]')]; const bt = btns.filter((x) => ['done', 'skip', 'undo'].includes(x.value) || x.value.startsWith('later:')); if (bt.length) { const bb = pick(bt); out.act += ' ' + bb.value + ' ' + e.id; onAction(bb); } else { const lo = P.laterOptions(e, findItem(e.itemID), liveClock()); if (lo.length) { out.act += ' later ' + e.id; snooze(e.itemID, e.day, e.slot, pick(lo).date); } } }
          const live = db.items.filter((i) => i.deletedAt == null);
          if (act === 'pause' && live.length) { const i = pick(live); out.act += ' ' + i.id; setPausedItem(i.id, !i.paused); }
          if (act === 'edit' && live.length) { const i = clone(pick(live)); out.act += ' ' + i.id; if (i.schedule.kind === 'goal') i.schedule.goalCount = 1 + Math.floor(rnd() * 6); else i.title += '!'; saveItem(i); }
          if (act === 'delete' && live.length > 8) { const i = pick(live); out.act += ' ' + i.id; deleteItem(i.id); }
          if (act === 'dup' && live.length) { const c = clone(pick(live)); Object.assign(c, { id: uid(), log: [], logGone: [], snoozes: [], paused: false, pauses: [], deletedAt: null, createdAt: Date.now(), trackFrom: clockNow().day }); saveItem(c); }
          if (act === 'add') saveItem(makeRandom(100 + Math.floor(rnd() * 900)));
          // Check a row, then uncheck it: Today must be exactly as before (any-day rows already checked today
          // are left out: unchecking takes back all of today's, by design).
          if (act === 'roundtrip') {
            const snap = () => [...document.querySelectorAll('#todayBody tr')].filter((r) => !r.hidden).map((r) => r.innerText.replace(/\s+/g, ' ').trim() + (r.querySelector('input') ? (r.querySelector('input').checked ? ' [x]' : ' [ ]') + (r.querySelector('input').disabled ? ' (grey)' : '') : '')).join('\n');
            const cand = boxes.filter((x) => { if (x.checked || x.disabled) return false; const e = rowMap[x.dataset.check], it = e && findItem(e.itemID); return it && !(e.goal && P.goalState(it, dayOf(Date.now())).todayChecks.length); });
            if (cand.length) {
              const bx = pick(cand), e = rowMap[bx.dataset.check], before = snap(), had = new Set(boxes.filter((x) => x.checked).map((x) => x.dataset.check));
              out.act += ' ' + e.id; bx.click();
              const now = [...document.querySelectorAll('#todayBody input[type=checkbox]')].filter((x) => x.checked && !had.has(x.dataset.check) && rowMap[x.dataset.check] && rowMap[x.dataset.check].itemID === e.itemID);
              if (now.length === 1) now[0].click();
              else if (!now.length && e.goal) { const g = Object.values(rowMap).find((x) => x.itemID === e.itemID && x.logID); if (g) onAction({ value: 'undo', dataset: { act: g.id } }); else out.bad.push('checked any-day row has nothing to undo'); }
              else out.bad.push('checking made ' + now.length + ' new checked rows');
              const back = snap();
              if (back !== before) { const bl = before.split('\n'), al = back.split('\n'); const k = bl.findIndex((l, i) => l !== al[i]); out.bad.push('check then uncheck changed Today: ' + bl[k] + ' -> ' + al[k]); }
            }
          }
          if (act === 'wake') { setWake(Date.now() - Math.floor(rnd() * 6) * 3600e3); commitWakes(); }
          // Another device: checks something off, takes a check-off back, renames, or deletes (sometimes while this one changed it too).
          if (act === 'device' && live.length) {
            const d = clone(db), i = pick(d.items.filter((x) => x.deletedAt == null)), how = pick(['check', 'check', 'undo', 'edit', 'delete']);
            out.act += ' ' + how + ' ' + i.id;
            if (how === 'check') i.log.push({ id: uid(), kind: 'done', at: Date.now() - Math.floor(rnd() * 3) * 3600e3, day: dayOf(Date.now()), slot: null });
            if (how === 'undo' && i.log.length) { const g = i.log.splice(Math.floor(rnd() * i.log.length), 1)[0]; (i.logGone ||= []).push({ id: g.id, at: Date.now() }); }
            if (how === 'edit') i.title += '?';
            if (how === 'delete' && live.length > 8) i.deletedAt = Date.now();
            i.modifiedAt = Date.now() + (rnd() < 0.3 ? -60e3 : 1);
            if (rnd() < 0.3) mutate(i.id, (x) => { x.title += '+'; });
            // Both orders of merging give the same result (every device ends up identical).
            const mine = db.items.find((x) => x.id === i.id);
            if (mine && sameText({ items: [mergeItem(fixItem(clone(mine)), fixItem(clone(i)))] }) !== sameText({ items: [mergeItem(fixItem(clone(i)), fixItem(clone(mine)))] })) out.bad.push('merging in the other order gives different data (' + how + ')');
            mergeData(d); persist(); render();
          }
        } catch (e) { out.bad.push('THROW in ' + out.act + ': ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
        // Invariants.
        try {
          render();
          const c = clockNow(), ag = P.agenda(db.items, c), ids = [...ag.tasks, ...ag.done].map((e) => e.id);
          const dup = ids.filter((x, k) => ids.indexOf(x) !== k); if (dup.length) out.bad.push('same row twice: ' + dup[0]);
          let sec = '', n = 0, head = null, bolds = 0;
          const check = () => { if (head && head.n !== n) out.bad.push('heading count ' + head.text + ' but ' + n + ' rows'); };
          for (const tr of document.querySelectorAll('#todayBody tr')) {
            if (tr.hidden) continue;
            const box = tr.querySelector('input[type=checkbox]');
            if (!box) { if (!tr.querySelector('button') && !/Nothing left/.test(tr.innerText)) { check(); const t = tr.innerText.trim(); const m = /\((\d+)\)$/.exec(t); head = m && !/^UP NEXT/.test(t) ? { text: t, n: +m[1] } : null; sec = t.replace(/ \(\d+\)$/, ''); n = 0; } continue; }
            n++;
            const td = tr.querySelectorAll('td'), titleHTML = td[1].innerHTML.split('<br>')[0], small = td[1].querySelector('small');
            if (/<b>/.test(td[2].innerHTML)) { bolds++; if (sec === 'COMPLETED' || sec === 'COMING UP') out.bad.push('bold in ' + sec + ': ' + tr.innerText.split('\n')[0]); }
            if (/^<s>/.test(titleHTML) !== box.checked) out.bad.push((box.checked ? 'checked row not struck through: ' : 'struck through but not checked: ') + tr.innerText.split('\n')[0]);
            const entry = box.dataset.check && rowMap[box.dataset.check];
            if (entry && !!(small && small.querySelector('i')) !== !!(entry.overdue && !isFinishedEntry(entry) && entry.state !== 'snoozed')) out.bad.push('incorrect overdue italics: ' + tr.innerText.split('\n')[0]);
            if (sec === 'COMPLETED' && !box.checked) out.bad.push('Completed row not checked: ' + tr.innerText.split('\n')[0]);
            if (sec !== 'COMPLETED' && box.checked) out.bad.push(sec + ' row checked: ' + tr.innerText.split('\n')[0]);
            if (box.dataset.check && !rowMap[box.dataset.check]) out.bad.push('box without a row: ' + box.dataset.check);
            if (entry && entry.state === 'future' && entry.goal && !box.disabled) out.bad.push('future any-day row can be checked');
          }
          check();
          // Bold = needs you now = the number on the app icon.
          const badge = ag.tasks.filter((e) => P.needsAttention(e, c.now, c.day)).length;
          if (bolds !== badge) out.bad.push(bolds + ' bold rows but the badge says ' + badge);
          for (const e of [...ag.tasks, ...ag.done]) { const it = findItem(e.itemID); if (!it || it.deletedAt != null || it.paused) out.bad.push('row for a deleted or paused item: ' + e.id); }
          const text = document.body.innerText;
          for (const w of ['undefined', 'NaN', 'Invalid Date', 'null', '[object']) if (text.includes(w)) out.bad.push('page shows "' + w + '": ' + text.split('\n').find((l) => l.includes(w)));
          remindersPlan(Date.now()).forEach((x) => { if (!(x.date > 0) || !x.title) out.bad.push('bad reminder ' + JSON.stringify(x)); });
          // Another device sending the same data changes nothing.
          const before = sameText(db); mergeData(clone(db)); if (sameText(db) !== before) out.bad.push('merging the same data changed it');
          // Goals: what Today shows matches the rules.
          for (const it of db.items) {
            if (it.deletedAt != null || it.paused || it.schedule.kind !== 'goal' || I.hasCost(it)) continue;
            const g = P.goalState(it, dayOf(Date.now())), row = [...ag.tasks, ...ag.done].find((e) => e.itemID === it.id);
            if (!row) { out.bad.push('any-day task missing from Today: ' + it.title); continue; }
            if (row.total !== it.schedule.goalCount) out.bad.push('shows "of ' + row.total + '" for ' + it.schedule.goalCount);
            if (row.progress > row.total) out.bad.push('shows ' + row.progress + ' of ' + row.total);
          }
        } catch (e) { out.bad.push('THROW in checks: ' + e.message + ' ' + (e.stack || '').split('\n')[1]); }
        return out;
      });
      for (const m of r.bad) add(m.replace(/F\d+-\d+|[0-9a-f-]{20,}|\d{4}-\d\d-\d\d|T\d+|\d+/g, '#'), m + ' after ' + r.act);
      // Time moves: a few minutes, hours, or across days; sometimes a reload.
      const jump = [0, 1, 5, 30, 60, 180, 600, 1500, 2900][Math.floor(Math.random() * 9)];
      if (jump) { await p.clock.fastForward(jump * 60e3); await p.evaluate(() => { try { tick(); } catch (e) {} }); }
      if (step % 40 === 39) {
        // Reload (the clock is stopped): Today must look exactly the same.
        const rowsText = () => p.evaluate(() => [...document.querySelectorAll('#todayBody tr')].filter((r) => !r.hidden).map((r) => r.innerText.replace(/\s+/g, ' ').trim()).join('\n'));
        await p.evaluate(() => { try { tick(); } catch (e) {} });
        const a = await rowsText(); await p.reload(); await p.waitForTimeout(250); await helpers(seed); const bb = await rowsText();
        if (a !== bb) { const al = a.split('\n'), bl = bb.split('\n'); const k = al.findIndex((l, i) => l !== bl[i]); add('reload changed Today', 'before: ' + al[k] + ' | after: ' + bl[k]); if (process.env.DEBUG) console.log('BEFORE\n' + a + '\nAFTER\n' + bb); }
      }
    }
    for (const e of errs) add('page error: ' + e, '');
    await ctx.close();
  }
  console.log(problems.size ? [...problems.entries()].map(([k, v]) => v.n + 'x ' + k + '\n     e.g. ' + v.ex).join('\n') : 'NO PROBLEMS');
  await b.close(); process.exit(problems.size ? 1 : 0);
})();
