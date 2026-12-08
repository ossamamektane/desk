// Repeat: Minutely. Every 30 minutes by default (up to 59), its turns that far apart on Today and in the
// reminders, and in words "Every 30 minutes". Run: node apps/routine/tests/minutes.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.join(__dirname,'../../..');let n=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)n++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',timezoneId:'UTC'});
 await c.route('https://desk.test/**',r=>{let f=new URL(r.request().url()).pathname;if(f.endsWith('/'))f+='index.html';f=path.join(root,f);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
 const r=p.frame({name:'routine'});await r.evaluate(()=>openEditor(newItem(Date.now()),true,false));await p.waitForTimeout(500);
 const f=p.frameLocator('iframe[name=routine]').frameLocator('dialog iframe');
 ok(await f.locator('[data-f=taskRepeat] option[value=minute]').count()===1,'Repeat offers Minutely');
 await f.locator('[data-f=taskRepeat]').evaluate(s=>{s.value='minute';s.dispatchEvent(new Event('change',{bubbles:true}));});await p.waitForTimeout(400);
 const ev=await f.locator('[data-f=every]').evaluate(e=>({v:e.value,max:e.max,unit:document.getElementById('everyUnit').textContent}));
 ok(ev.v==='30'&&ev.max==='59'&&ev.unit==='Minutes','Every starts at 30 Minutes, up to 59: '+JSON.stringify(ev));
 await f.locator('[data-f=title]').fill('Drink Water');await f.locator('[data-f=title]').dispatchEvent('input');await p.waitForTimeout(300);
 await p.frameLocator('iframe[name=routine]').locator('dialog [data-modal-action]',{hasText:/^Add$/}).click();await p.waitForTimeout(500);
 const st=await r.evaluate(()=>{const it=db.items.find(i=>i.title==='Drink Water');if(!it)return null;const s=it.schedule,sl=S.slots(s,dayOf(Date.now()),8*60,22*60);
  s.afterWaking=null;s.times=[0];const plan=remindersPlan(Date.now()).filter(x=>x.title==='Drink Water').map(x=>x.date),today=plan.filter(d=>dayOf(d)===dayOf(Date.now()));
  return {unit:s.unit,every:s.every,summary:S.summary(s),gaps:sl.slice(1,4).map((x,k)=>x.minute-sl[k].minute),count:sl.length,plan:{today:today.length,next:today.length?(today[0]-Date.now())/60e3:null,days:plan.length}};});
 ok(st&&st.unit==='minute'&&st.every===30,'saved as every 30 minutes: '+JSON.stringify(st));
 ok(st&&/^Every 30 minutes/.test(st.summary),'in words: '+(st&&st.summary));
 ok(st&&st.gaps.every(g=>g===30)&&st.count===28,'turns 30 minutes apart (8:00 to 22:00: 28): '+JSON.stringify(st&&[st.gaps,st.count]));
 ok(st&&st.plan.today<=1&&(st.plan.next==null||st.plan.next<=30)&&st.plan.days>=1,'one reminder at a time: the next turn (within 30 minutes), then each next day\'s first: '+JSON.stringify(st&&st.plan));
 const norm=await r.evaluate(()=>{const n=(unit,every)=>{const x=S.normalized(Object.assign(newSchedule('2026-01-01'),{unit,every}));return x.every+' '+x.unit;};return [n('minute',75),n('minute',120),n('hour',50),n('day',10),n('day',14),n('week',9),n('month',12),n('year',500)].join(', ');});
 ok(norm==='59 minute, 2 hour, 12 hour, 6 day, 2 week, 4 week, 11 month, 99 year','each repeat up to where the next takes over; whole hours and weeks become those: '+norm);
 ok(await r.evaluate(()=>/Drink Water/.test($('todayBody')?$('todayBody').innerText:document.body.innerText)),'it is on Today');
 // Late is late: missed turns of an hourly task stay one late row (since the first missed) until checked; checking
 // counts them all, so the next turn is the one after now.
 const late=await r.evaluate(()=>{const T=dDate('2026-12-08',690),clock=makeClock(T,{wakes:{},usualDay:null,upSince:null});
  const it=newItem(T-2*864e5);it.title='Hourly';Object.assign(it.schedule,{kind:'repeating',unit:'hour',every:1,start:'2026-12-01',times:[8*60],afterWaking:null});it.trackFrom='2026-12-01';it.createdAt=T-2*864e5;
  const row=()=>{const e=P.agenda([it],clock).tasks.find(x=>x.itemID===it.id);return e&&{state:e.state,minute:e.minute,slot:e.slot};};
  const before=row();it.log.push({id:'c1',kind:'done',at:T,day:clock.day,slot:before.slot});const after=row();
  const fresh=newItem(T-7*60e3);Object.assign(fresh.schedule,{kind:'repeating',unit:'hour',every:1,start:'2026-12-08',times:[8*60],afterWaking:null});fresh.trackFrom='2026-12-08';fresh.createdAt=T-7*60e3;
  const f=P.agenda([fresh],clock).tasks.find(x=>x.itemID===fresh.id);
  return {before,after,fresh:f&&{state:f.state,minute:f.minute}};});
 ok(late.before&&late.before.state==='late'&&late.before.minute===480&&late.before.slot===3,'missed since 8:00, now 11:30: one row, late since 8:00 (checking logs the 11:00 turn): '+JSON.stringify(late.before));
 ok(late.after&&late.after.state==='upcoming'&&late.after.minute===720,'checked: the next turn is 12:00, not the missed ones: '+JSON.stringify(late.after));
 ok(late.fresh&&late.fresh.minute===660,'a task made at 11:23 starts with the turn under way (11:00), not ones before it: '+JSON.stringify(late.fresh));
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
