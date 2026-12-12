// A late task's reminder comes again until it's checked off, as often as you're rarely late on it (Routine followUps).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({timezoneId:'UTC',serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});
const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-08T08:00:00Z')});await p.goto('https://desk.test/#routine');await p.clock.runFor(2000);const r=p.frame({name:'routine'});
// lateBy: minutes after its time each of the last 10 days was checked off (null: never)
const plan=lateBy=>r.evaluate(lateBy=>{db.items=[];const now=Date.now(),t=minOfDay(now)+20,it=newItem(now);it.title='Late Test';it.reminder='onTime';it.schedule.afterWaking=null;it.schedule.times=[t];it.schedule.start=addDays(dayOf(now),-10);
  it.trackFrom=addDays(dayOf(now),-10);it.createdAt=now-10.5*864e5;it.log=[];
  for(let o=10;o>=1;o--){const d=addDays(dayOf(now),-o);if(lateBy!=null)it.log.push({kind:'done',day:d,slot:t,at:dDate(d,t)+lateBy*60e3})}
  saveItem(it);return remindersPlan(now).filter(x=>/Late Test$/.test(x.title)&&x.date<now+16*3600e3).map(x=>[x.id.split('|')[0],Math.round((x.date-now)/60e3)])},lateBy);
let got=await plan(5);ok(got.length===7&&got[1][1]===50&&got[6][1]===200,'rarely late: again every 30 minutes, 6 more times: '+JSON.stringify(got));
got=await plan(120);ok(got.length===1,'usually late: no more after its time: '+JSON.stringify(got));
got=await plan(null);ok(got.length===1,'never checked off: no more: '+JSON.stringify(got));
got=await r.evaluate(()=>{const it=db.items[0];it.log=[];it.schedule.start=it.trackFrom=dayOf(Date.now());saveItem(it);return remindersPlan(Date.now()).filter(x=>/Late Test$/.test(x.title)&&x.date<Date.now()+16*3600e3).map(x=>Math.round((x.date-Date.now())/60e3))});
ok(got.length>=2&&got[1]===140,'too new to tell: every 2 hours: '+JSON.stringify(got));
got=await r.evaluate(()=>{const it=db.items[0],d=dayOf(Date.now());it.log=[{kind:'done',day:d,slot:it.schedule.times[0],at:Date.now()}];saveItem(it);return remindersPlan(Date.now()).filter(x=>/Late Test$/.test(x.title)&&x.date<Date.now()+16*3600e3).length});
ok(got===0,'checked off: no more reminders for it');
ok(!errors.length,'no page errors: '+errors.join('; '));await b.close();process.exit(failures?1:0)})().catch(e=>{console.log('CRASH '+e.message);process.exit(1)});
