// Done At starts at when it was supposed to be done: its date and time (days ago for one days late), then you change it.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'../../..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({timezoneId:'UTC',serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});
const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-08T10:00:00Z')});await p.goto('https://desk.test/#routine');await p.clock.runFor(2000);const r=p.frame({name:'routine'});
const open=(setup)=>r.evaluate(setup=>{db.items=[];const now=Date.now(),it=newItem(now);it.title='Done At Test';it.schedule.afterWaking=null;new Function('it','now',setup)(it,now);saveItem(it);render();
  const e=Object.values(rowMap).find(x=>x.itemID===it.id);onAction({value:'doneAt',dataset:{act:Object.keys(rowMap).find(k=>rowMap[k]===e)}});
  const f=$('atForm');return {nowMin:minOfDay(Date.now()),date:f.date.value,time:readPicker($('atTime').querySelector('[data-tp]')),title:$('atTitle').textContent,open:!$('atDialog').hidden}},setup);
let got=await open("it.schedule.times=[7*60];it.schedule.start=dayOf(now);");
ok(got.open&&got.date==='2026-12-08'&&got.time===420,'late today: its date and time (7:00 AM): '+JSON.stringify(got));
got=await open("it.schedule.kind='once';it.schedule.start='2026-12-05';it.schedule.times=[9*60];it.trackFrom='2026-12-05';");
ok(got.open&&got.date==='2026-12-05'&&got.time===540,'late by days: the day it was for, at its time: '+JSON.stringify(got));
got=await open("it.schedule.times=[13*60];it.schedule.start=dayOf(now);");
ok(got.open&&got.date==='2026-12-08'&&got.time===got.nowMin,'not due yet: now, never a time to come: '+JSON.stringify(got));
await r.evaluate(()=>{$('atForm').date.value='2026-12-07';$('atTime').querySelector('[data-part="h"]').value='11';});
await r.evaluate(()=>{const b=$('atForm').querySelector('button[value=save]');b.click();});await p.clock.runFor(300);
const at=await r.evaluate(()=>{const l=db.items[0].log.at(-1);return l&&dayOf(l.at)+' '+minOfDay(l.at)});ok(at==='2026-12-07 660','changed to another day and hour: saved so: '+at);
ok(!errors.length,'no page errors: '+errors.join('; '));await b.close();process.exit(failures?1:0)})().catch(e=>{console.log('CRASH '+e.message);process.exit(1)});
