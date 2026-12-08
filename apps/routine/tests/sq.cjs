const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const data = fs.readFileSync('/data/outputs/routine-my-data.json', 'utf8'); let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => { const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Africa/Casablanca' });
  await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; const fp = path.join('/data/outputs/routine-web', f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
  await ctx.route('https://api.github.com/**', (r) => r.abort());
  // Yesterday: woke 8:00, used until 23:10. Now: 07:05.
  const now = new Date('2026-11-27T07:05:00+01:00').getTime(), y8 = now - (23 * 60 + 5) * 60e3, last = now - (7 * 60 + 55) * 60e3;
  const sleep = { spans: [{ start: y8, end: y8 + 600e3 }, { start: last - 600e3, end: last }], question: null, wakeMinutes: [480, 470, 490], dayLengths: [900, 930, 960], stillUpAt: null, upSince: null, used: true, dismissedAt: null };
  const d = JSON.parse(data); for (const i of d.items) i.log = []; const day = (ms) => new Date(ms + 3600e3).toISOString().slice(0, 10); d.wakes = { [day(y8)]: 480 }; d.wakeStamps = { [day(y8)]: 1 };
  await ctx.addInitScript(([dd, sl]) => { if (!localStorage.getItem('routine-data')) { localStorage.setItem('routine-data', dd); localStorage.setItem('routine-sleep', sl); } }, [JSON.stringify(d), JSON.stringify(sleep)]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; });
  await p.clock.install({ time: now }); await p.goto('https://ossamamektane.github.io/desk/apps/routine/#today'); await p.waitForTimeout(500);
  await p.mouse.click(5, 5); await p.evaluate(() => tick()); await p.waitForTimeout(200);
  const head = await p.textContent('#todayBody p'); ok(head.includes('Did you sleep?') && head.includes('Quiet since'), 'morning question: ' + head.trim().slice(0, 70));
  await p.click('button[data-do="sleepYes"]'); await p.waitForTimeout(200);
  ok(!(await p.isHidden('#wakeDialog')), 'wake panel opens');
  await p.click('#wakeForm button[value="save"]'); await p.waitForTimeout(300);
  const sl = await p.evaluate(() => JSON.parse(localStorage.getItem('routine-sleep')));
  ok(!sl.question && sl.sleeps && sl.sleeps.length === 1, 'answer saved and learned (' + (sl.sleeps || []).length + ' sleep)');
  ok((await p.textContent('#todayBody p')).includes('Up for'), 'day started: ' + (await p.textContent('#todayBody p')).trim().slice(0, 40));
  // 3 hours later, 4h... a short quiet afternoon must not ask.
  await p.clock.fastForward('03:30:00'); await p.mouse.click(5, 5); await p.evaluate(() => tick()); await p.waitForTimeout(200);
  ok(!(await p.textContent('#todayBody p')).includes('Did you sleep?'), 'no question after 3.5 quiet hours mid-day');
  // Force a question, answer Not Yet in the afternoon: learns an awake gap.
  await p.evaluate(() => { ask(Date.now() - 5 * 3600e3, true, Date.now()); render(); });
  await p.click('button[data-do="sleepNo"]'); await p.waitForTimeout(200);
  const s2 = await p.evaluate(() => JSON.parse(localStorage.getItem('routine-sleep')));
  ok(!s2.question && s2.awakeGaps.length === 1 && s2.bias < 0, 'Not Yet learned an awake stretch (bias ' + s2.bias + ')');
  ok(errs.length === 0, 'no JS errors ' + errs.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); })().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
