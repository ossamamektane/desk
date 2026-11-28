// Activity sync: use on another device counts; "Did you sleep?" follows all devices.
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const data = fs.readFileSync('/data/outputs/routine-my-data.json', 'utf8'); let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => { const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const now = new Date('2026-11-27T07:05:00+01:00').getTime(), y8 = now - (23 * 60 + 5) * 60e3, last = now - (7 * 60 + 55) * 60e3, H = 3600e3;
  const run = async (name, other, check) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'Africa/Casablanca' });
    await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; const fp = path.join('/data/outputs/routine-web', f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
    await ctx.route('https://api.github.com/**', (r) => r.abort());
    const sleep = { spans: [{ start: y8, end: y8 + 600e3 }, { start: last - 600e3, end: last }], question: null, wakeMinutes: [480, 470, 490], dayLengths: [900, 930, 960], stillUpAt: null, upSince: null, used: true, dismissedAt: null };
    const d = JSON.parse(data); for (const i of d.items) i.log = []; const day = (ms) => new Date(ms + 3600e3).toISOString().slice(0, 10); d.wakes = { [day(y8)]: 480 }; d.wakeStamps = { [day(y8)]: 1 };
    await ctx.addInitScript(([dd, sl]) => { if (!localStorage.getItem('routine-data')) { localStorage.setItem('routine-data', dd); localStorage.setItem('routine-sleep', sl); } }, [JSON.stringify(d), JSON.stringify(sleep)]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.install({ time: now }); await p.goto('https://ossamamektane.github.io/consigliere/apps/routine/#today'); await p.waitForTimeout(500);
    await p.mouse.click(5, 5); await p.evaluate(() => tick()); await p.waitForTimeout(200);
    const before = await p.evaluate(() => sleepLog.question);
    ok(before && before.auto, name + ': asked first: ' + JSON.stringify(before));
    const sent = await p.evaluate(() => syncPayload().activity);
    ok(Array.isArray(sent) && sent.length >= 2 && sent.every((x) => x.start % 60e3 === 0), name + ': own use is in the synced data (' + sent.length + ' spans)');
    await p.evaluate((o) => { const remote = Object.assign(syncPayload(), { activity: o }); mergeData(remote); render(); }, other);
    const q = await p.evaluate(() => sleepLog.question), head = await p.textContent('#todayBody p');
    check(q, head, await p.evaluate(() => sleepLog.spans));
    ok(!errs.length, name + ': no JS errors ' + errs.join('; '));
    await ctx.close();
  };
  // Used the laptop all night, every hour: no sleep.
  const allNight = []; for (let t = last + 0.5 * H; t < now - 600e3; t += H) allNight.push({ start: t, end: t + 20 * 60e3 });
  await run('busy all night elsewhere', allNight, (q, head) => ok(!q && !/Did you sleep/.test(head), 'question gone: ' + head.trim().slice(0, 50)));
  // Up on the phone at 6:30 for a while: still a sleep, but it ends at 6:30.
  const s630 = now - 35 * 60e3;
  await run('phone at 6:30', [{ start: s630, end: s630 + 15 * 60e3 }], (q, head) => ok(q && q.from === last && q.to === s630 && /Did you sleep/.test(head), 'still asked, ends at 6:30: ' + JSON.stringify(q)));
  // Other device's use before the quiet stretch: question unchanged; spans joined.
  await run('earlier use elsewhere', [{ start: last - 2 * H, end: last - H }], (q, head, spans) => ok(q && q.from === last && spans.length === 4, 'unchanged, spans joined: ' + spans.length));
  // Bad data from the other side is ignored.
  await run('bad data', [null, { start: 5, end: 1 }, { start: now + 5 * H, end: now + 6 * H }], (q, head, spans) => ok(q && spans.length === 3, 'ignored: ' + spans.length));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
