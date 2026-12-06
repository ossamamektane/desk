// Regression: Today shows ordinary task check-offs since waking, without erasing history.
// Run: node tests/waking-completed.cjs
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const WEB = path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/apps/routine/';
(async () => {
  const browser = await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
  const ctx = await browser.newContext({timezoneId:'UTC'});
  await ctx.route('https://ossamamektane.github.io/**', r => { const u = new URL(r.request().url()); const f = u.pathname.endsWith('/desk/keys.js') ? path.join(WEB,'../../keys.js') : path.join(WEB,u.pathname.replace(/^.*\/routine\//,'') || 'index.html'); return r.fulfill(fs.existsSync(f) ? {status:200,contentType:f.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(f)} : {status:404,body:''}); });
  await ctx.route(/api\.github\.com|raw\.githubusercontent|workers\.dev/, r => r.abort());
  const p = await ctx.newPage(); const errors=[]; p.on('pageerror', e=>errors.push(e.message)); await p.goto(SITE);
  const result = await p.evaluate(() => {
    const t = s => Date.parse(s + 'Z'), now=t('2026-12-02T13:11:00');
    const mk = (id, time, bill=false) => { const i=newItem(t('2026-12-01T00:00:00')); i.id=id;i.title=id;i.schedule.kind='repeating';i.schedule.unit='day';i.cost=bill?100:null;i.log=[{id:'log-'+id,kind:'done',at:t(time),day:'2026-12-02',slot:null}];return i; };
    const old=mk('old','2026-12-02T03:32:00'), current=mk('current','2026-12-02T13:07:00'), bill=mk('bill','2026-12-02T03:32:00',true);
    const rules = {usualDay:960,wakes:{'2026-12-02':767}};
    const ids=clock=>P.agenda([old,current,bill],clock).done.map(e=>e.itemID).sort();
    const waking=ids(makeClock(now,rules)), noWake=ids(makeClock(now,{usualDay:960,wakes:{}}));
    const night=makeClock(t('2026-12-03T03:00:00'),rules);
    return {waking,noWake,night:ids(night), history:old.log.length};
  });
  assert.deepStrictEqual(result.waking,['current']); // bills are planned like tasks: paid before waking is yesterday's
  assert.deepStrictEqual(result.noWake,['bill','current','old']);
  assert(result.night.includes('current')); assert(!result.night.includes('old')); assert.strictEqual(result.history,1);
  assert.deepStrictEqual(errors,[]); console.log('PASS wake, midnight fallback, overnight, bill like a task, history');
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
