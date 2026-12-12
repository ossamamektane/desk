// What notifications say (Say in app.js): the name first; Late Task / Late Bill before it, then when it was due;
// several at once say how many and what, with their names; Hide Details says only Reminder(s).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'../../..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({timezoneId:'UTC',locale:'en-US',serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});
const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-08T10:00:00Z')});await p.goto('https://desk.test/#routine');await p.clock.runFor(2000);const r=p.frame({name:'routine'});
const got=await r.evaluate(()=>{db.settings.hour24=false;const t=(title,cost)=>{const it=newItem(Date.now());it.title=title;if(cost!=null)it.cost=cost;return it};const today=clockNow().day;
  const laptop=t('Organize Your Laptop'),net=t('Internet',300),mom=t('Call Mom'),a=t('A'),bb=t('B'),cc=t('C'),dd=t('D'),ee=t('E');
  return {one:Say.due(laptop,today,600,false),bill:Say.due(net,addDays(today,1),540,true),late:Say.late([{item:laptop,day:today,minute:600}]),lateBill:Say.late([{item:net,day:addDays(today,-1),minute:540}]),
    lateDays:Say.late([{item:laptop,day:addDays(today,-5),minute:null}]),two:Say.late([{item:laptop,day:today,minute:600},{item:mom,day:today,minute:620}]),mixed:Say.late([{item:laptop,day:today},{item:net,day:today}]),
    many:Say.today([a,bb,cc,dd,ee]),oneToday:Say.today([mom]),hidden:(db.settings.hideText=true,[notice(Say.late([{item:a,day:today},{item:bb,day:today}])),notice(Say.due(a,today,600))])}});
ok(got.one.title==='Organize Your Laptop','at its time: its name: '+JSON.stringify(got.one));
ok(got.bill.title==='Internet'&&/^Due tomorrow at 9:00\sAM · 300 /.test(got.bill.body),'a bill the day before: Due tomorrow at 9:00 AM, the amount: '+JSON.stringify(got.bill));
ok(got.late.title==='Late Task: Organize Your Laptop'&&/^Due at 10:00\sAM$/.test(got.late.body),'late: "Late Task: Organize Your Laptop", Due at 10:00 AM: '+JSON.stringify(got.late));
ok(got.lateBill.title==='Late Bill: Internet'&&/^Due yesterday at 9:00\sAM · 300 /.test(got.lateBill.body),'a late bill: Late Bill, due yesterday: '+JSON.stringify(got.lateBill));
ok(/^Due [A-Z][a-z]{2}, Dec 3$/.test(got.lateDays.body),'days late: the day it was due: '+JSON.stringify(got.lateDays));
ok(got.two.title==='2 Late Tasks'&&got.two.body==='Organize Your Laptop and Call Mom','two late: 2 Late Tasks, both names: '+JSON.stringify(got.two));
ok(got.mixed.title==='2 Late Tasks and Bills','a task and a bill: Tasks and Bills: '+JSON.stringify(got.mixed));
ok(got.many.title==='5 Tasks for Today'&&got.many.body==='A, B, C, and 2 more','many: the first 3 and how many more: '+JSON.stringify(got.many));
ok(got.oneToday.title==='Call Mom'&&got.oneToday.body==='Due today','one for today: its name, Due today: '+JSON.stringify(got.oneToday));
ok(got.hidden[0].title==='2 Reminders'&&got.hidden[0].body===''&&got.hidden[1].title==='Reminder','Hide Details: only "2 Reminders" or "Reminder": '+JSON.stringify(got.hidden));
const plan=await r.evaluate(()=>{db.settings.hideText=false;db.items=[];const it=newItem(Date.now());it.title='Organize Your Laptop';it.reminder='onTime';it.schedule.afterWaking=null;it.schedule.times=[minOfDay(Date.now())+20];it.schedule.start=dayOf(Date.now());saveItem(it);
  return remindersPlan(Date.now()).filter(x=>x.date<Date.now()+6*3600e3).map(x=>x.id[0]+' '+x.title+' / '+x.body)});
ok(plan[0]==='o Organize Your Laptop / '&&/^f Late Task: Organize Your Laptop \/ Due at /.test(plan[1]||''),'the plan: at its time, then Late Task reminders: '+JSON.stringify(plan.slice(0,2)));
ok(!errors.length,'no page errors: '+errors.join('; '));await b.close();process.exit(failures?1:0)})().catch(e=>{console.log('CRASH '+e.message);process.exit(1)});
