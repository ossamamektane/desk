// Desk's clock is Casablanca's on every device (time.js): a phone set to New York, Tokyo or Casablanca shows the
// same hours, days and written dates, and Date(y, m, d, h) means the same moment on all of them.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const seen=[];
for(const tz of ['America/New_York','Asia/Tokyo','Africa/Casablanca','UTC']){const c=await b.newContext({timezoneId:tz});
await c.route('https://desk.test/**',r=>{const u=new URL(r.request().url());if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<script src="/time.js"></script>'});const f=path.join(root,u.pathname);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
const p=await c.newPage();await p.goto('https://desk.test/');
const r=await p.evaluate(()=>{const out={},Z='Africa/Casablanca',f=new Intl.DateTimeFormat('en-US',{timeZone:Z,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',weekday:'short'});
 const want=t=>{const v={};for(const x of f.formatToParts(t))v[x.type]=x.value;return [+v.year,+v.month-1,+v.day,+v.hour,+v.minute,v.weekday].join();};
 const got=d=>[d.getFullYear(),d.getMonth(),d.getDate(),d.getHours(),d.getMinutes(),['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]].join();
 let bad=0,back=0;for(let i=0;i<3000;i++){const t=Date.UTC(2024,0,1)+Math.floor(Math.random()*4*365*864e5);if(got(new Date(t))!==want(t))bad++;const d=new Date(t),e=new Date(d.getFullYear(),d.getMonth(),d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds(),d.getMilliseconds());if(e.getTime()!==t&&new Date(t-72e5).getTimezoneOffset()===new Date(t+72e5).getTimezoneOffset())back++;}
 out.getters=bad;out.roundTrip=back;
 out.dec=new Date(2026,11,5,10,30).toISOString();out.parse=new Date('2026-12-05T10:30').toISOString();out.parseText=new Date('Dec 5, 2026 10:30').toISOString();
 out.bare=new Date('2026-12-05').toISOString();out.zoned=new Date('2026-12-05T10:30Z').toISOString();
 const s=new Date(Date.UTC(2026,11,5,23,30));s.setHours(0,0,0,0);out.midnight=s.toISOString();
 const n=new Date(Date.UTC(2026,11,31,12));n.setDate(n.getDate()+1);out.nextDay=n.toISOString();
 out.text=new Date(Date.UTC(2026,11,5,10,41,5)).toString();out.time=new Date(Date.UTC(2026,11,5,10,41)).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
 out.intl=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'}).format(Date.UTC(2026,11,5,10,41));out.other=new Date(Date.UTC(2026,11,5,10,41)).toLocaleTimeString('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'});
 out.isDate=new Date() instanceof Date&&Object.prototype.toString.call(new Date())==='[object Date]';out.call=typeof Date()==='string';out.now=Math.abs(new Date().getTime()-Date.now())<50;
 out.offset=new Date(Date.UTC(2026,11,5)).getTimezoneOffset();return out;});
seen.push(JSON.stringify(r));const at=' ('+tz+')';
ok(r.getters===0,'hours, days and dates are Casablanca\'s'+at);ok(r.roundTrip===0,'Date(y, m, d, h, min) gives back the same moment (but the hour Ramadan repeats)'+at);
ok(r.dec==='2026-12-05T09:30:00.000Z'&&r.parse===r.dec&&r.parseText===r.dec,'10:30 on Dec 5 means 10:30 in Casablanca'+at);
ok(r.bare==='2026-12-05T00:00:00.000Z'&&r.zoned==='2026-12-05T10:30:00.000Z','dates with a zone or none stay as written'+at);
ok(r.midnight==='2026-12-05T23:00:00.000Z','start of the day is Casablanca\'s midnight'+at);ok(r.nextDay==='2027-01-01T12:00:00.000Z','next day across a new year'+at);
ok(r.text==='Sat Dec 05 2026 11:41:05 GMT+0100 (Casablanca)','written date'+at);ok(r.time==='11:41'&&r.intl==='11:41'&&r.other==='10:41','formats in Casablanca unless asked otherwise'+at);
ok(r.isDate&&r.call&&r.now&&r.offset===-60,'still a normal Date'+at);await c.close();}
ok(new Set(seen.map(s=>s.replace(/"(getters|roundTrip)":\d+,?/g,''))).size===1,'every time zone shows the same');
await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);})();
