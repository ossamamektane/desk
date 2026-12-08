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
  s.afterWaking=null;s.times=[0];const plan=remindersPlan(Date.now()).filter(x=>x.title==='Drink Water').slice(0,3).map(x=>x.date);
  return {unit:s.unit,every:s.every,summary:S.summary(s),gaps:sl.slice(1,4).map((x,k)=>x.minute-sl[k].minute),count:sl.length,plan:plan.slice(1).map((d,k)=>(d-plan[k])/60e3)};});
 ok(st&&st.unit==='minute'&&st.every===30,'saved as every 30 minutes: '+JSON.stringify(st));
 ok(st&&/^Every 30 minutes/.test(st.summary),'in words: '+(st&&st.summary));
 ok(st&&st.gaps.every(g=>g===30)&&st.count===28,'turns 30 minutes apart (8:00 to 22:00: 28): '+JSON.stringify(st&&[st.gaps,st.count]));
 ok(st&&st.plan.length>=1&&st.plan.every(g=>g===30),'reminders 30 minutes apart: '+JSON.stringify(st&&st.plan));
 const norm=await r.evaluate(()=>{const n=(unit,every)=>{const x=S.normalized(Object.assign(newSchedule('2026-01-01'),{unit,every}));return x.every+' '+x.unit;};return [n('minute',75),n('minute',120),n('hour',50),n('day',10),n('day',14),n('week',9),n('month',12),n('year',500)].join(', ');});
 ok(norm==='59 minute, 2 hour, 12 hour, 6 day, 2 week, 4 week, 11 month, 99 year','each repeat up to where the next takes over; whole hours and weeks become those: '+norm);
 ok(await r.evaluate(()=>/Drink Water/.test($('todayBody')?$('todayBody').innerText:document.body.innerText)),'it is on Today');
 ok(!errs.length,'no errors: '+errs.join('; '));await b.close();process.exit(n?1:0)})().catch(e=>{console.error(e);process.exit(1)});
