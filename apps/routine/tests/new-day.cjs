// A new day (Yes to "Did you sleep?", or a wake-up time set): what stays and what goes, and how rows say when.
// Missed ones whose next turn isn't today stay, late, with their day; daily and hourly ones start over; before
// sleeping (after midnight) it's still the wake-up day, so nothing done then says "was due"; only the next wake-up
// says "Next wake-up", later ones their day. Run: node apps/routine/tests/new-day.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'../../..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 // This test starts after the first-use wake-up screen.
 await c.addInitScript(() => { if (!localStorage.getItem('routine-sleep')) localStorage.setItem('routine-sleep', JSON.stringify({wakeConfirmed:true})); });
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/apps/routine/');await p.waitForTimeout(1200);
 const r=await p.evaluate(()=>{
  // Tue 2026-12-08: woke at 3 PM. Wed 2026-12-09: still up at 1:55 PM, then a new day from 2 PM.
  const mk=(title,o)=>{const it=newItem(dDate('2026-12-01',600));it.title=title;Object.assign(it.schedule,{kind:'repeating',unit:'day',every:1,start:'2026-12-01',times:[],weekdays:[],afterWaking:0},o);it.trackFrom='2026-12-08';return it;};
  const items=[mk('Daily'),mk('Hourly',{unit:'hour',every:2}),mk('Tuesdays',{unit:'week',weekdays:[3]}),mk('Mon Tue Wed',{unit:'week',weekdays:[2,3,4]}),mk('Every 3 Days',{every:3,start:'2026-12-02'}),mk('Mondays',{unit:'week',weekdays:[2]}),mk('Thursdays',{unit:'week',weekdays:[5]})];
  const once=mk('Once',{kind:'once',start:'2026-12-08'});items.push(once);
  const daily=items[0];daily.log.push({id:'d1',kind:'done',at:dDate('2026-12-09',60),day:'2026-12-08',slot:null}); // done at 1 AM, before sleeping
  db.items=items;
  const see=(T,wakes)=>{const ck=makeClock(T,{wakes,usualDay:null,upSince:null});renderToday(ck);const t=$('todayBody').innerText;const row=(name,last)=>{const m=t.split(/\n/);const k=last?m.map(x=>x.trim()).lastIndexOf(name):m.findIndex(x=>x.trim()===name);return k<0?null:m[k+1];};return {t,row};};
  const before=see(dDate('2026-12-09',835),{'2026-12-08':900});
  const after=see(dDate('2026-12-09',845),{'2026-12-08':900,'2026-12-09':840});
  return {b:{done:before.row('Daily',true),dailyNext:before.row('Daily'),mon:before.row('Mondays'),wedNext:before.row('Daily'),thu:before.row('Thursdays')},a:{daily:after.row('Daily'),hourly:after.row('Hourly'),tue:after.row('Tuesdays'),mtw:after.row('Mon Tue Wed'),three:after.row('Every 3 Days'),once:after.row('Once'),thu:after.row('Thursdays')},text:after.t};});
 ok(r.b.done&&/^Done at 1:00 AM\s*$/.test(r.b.done.split('\t')[0]),'still up after midnight: done at 1 AM, no "was due": '+r.b.done);
 ok(r.b.wedNext&&/^Next wake-up/.test(r.b.wedNext),'the next one at the next wake-up says "Next wake-up": '+r.b.wedNext);
 ok(r.b.thu&&/^Thu, Dec 10/.test(r.b.thu)&&!/Next wake-up/.test(r.b.thu),'one further away says its day, not "Next wake-up": '+r.b.thu);
 ok(r.b.mon&&/^Mon, Dec 14/.test(r.b.mon),'and so does next Monday: '+r.b.mon);
 ok(r.a.daily&&/^2:00 PM/.test(r.a.daily),'new day: Daily is today\'s, at the wake-up (yesterday\'s is gone): '+r.a.daily);
 ok((r.text.match(/^\s*Daily\s*$/mg)||[]).length===1,'one Daily row only');
 ok(r.a.hourly&&/2:00 PM/.test(r.a.hourly),'Hourly starts over from the wake-up: '+r.a.hourly);
 ok(r.a.tue&&/^Tue, Dec 8/.test(r.a.tue)&&/late/.test(r.a.tue),'Tuesdays missed (next is next week): stays, late, with its day: '+r.a.tue);
 ok(r.a.mtw&&/2:00 PM/.test(r.a.mtw)&&(r.text.match(/^\s*Mon Tue Wed\s*$/mg)||[]).length===1,'Mon Tue Wed missed Tuesday: Wednesday\'s takes its place, one row: '+r.a.mtw);
 ok(r.a.three&&/^Tue, Dec 8/.test(r.a.three)&&/late/.test(r.a.three),'Every 3 Days missed: stays late (next is Friday): '+r.a.three);
 ok(r.a.once&&/^Tue, Dec 8/.test(r.a.once)&&/late/.test(r.a.once),'Once missed: stays late until done: '+r.a.once);
 ok(r.a.thu&&/^Next wake-up/.test(r.a.thu),'Thursdays is now the next wake-up: '+r.a.thu);
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
