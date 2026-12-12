// Aims's and Belongings's daily reminders come when you're surely up and using your phone: on a moment Desk sees you
// active (a task checked off in Routine, Desk opened) once each app's own wait since you woke up has passed; never
// right after waking, never twice a day, and never both at once (one waits 20 minutes after the other).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++;};
const goal=(app,id,extra)=>({app,version:2,settings:{currency:'',reminders:true,modifiedAt:1},items:[{id,name:'Learn to Swim',notes:'',modifiedAt:1,deletedAt:0,...extra}]});
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
await c.addInitScript(()=>{window.__notes=[];window.Notification=class{static permission='granted';static requestPermission(){return Promise.resolve('granted')}constructor(t,o){window.__notes.push(t)}};});
await c.addInitScript(([a,bl])=>{if(!localStorage.getItem('aims-data')){localStorage.setItem('aims-data',a);localStorage.setItem('belongings-data',bl);}},[JSON.stringify(goal('Aims','g1',{done:false})),JSON.stringify(goal('Belongings','b1',{kind:'any',brand:'',owned:false}))]);
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
await c.route(/workers\.dev|githubusercontent|api\.github/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#routine');await p.waitForTimeout(2500);
const fr=n=>p.frame({name:n}),count=async()=>(await fr('aims').evaluate(()=>__notes.length))+(await fr('belongings').evaluate(()=>__notes.length));
const say=async(m)=>{await fr('routine').evaluate(m=>{for(const x of m)window.parent.postMessage(x,'*');},m);await p.waitForTimeout(300);};
await say([{shell:'woke',at:Date.now()-10*60000},{shell:'active'}]);ok(await count()===0,'just woke up: no reminder yet');
await say([{shell:'woke',at:Date.now()-5*3600e3},{shell:'active'}]);ok(await count()===1,'a few hours after waking, a task checked off: one reminder, at once');
await say([{shell:'active'}]);ok(await count()===1,'the other app waits 20 minutes after it, so they never come together');
await p.evaluate(()=>localStorage.setItem('desk-nudged-at',String(Date.now()-21*60000)));await say([{shell:'active'}]);
ok(await fr('aims').evaluate(()=>__notes.length)===1&&await fr('belongings').evaluate(()=>__notes.length)===1,'20 minutes later, the other one');
await p.evaluate(()=>localStorage.setItem('desk-nudged-at','0'));await say([{shell:'active'}]);ok(await count()===2,'never twice a day');
ok(await fr('aims').evaluate(()=>JSON.parse(localStorage.getItem('aims-data')).seen.nudged>0),'the reminder is saved, so your other devices skip it today');
const put=async(app,seen)=>{await p.evaluate(([k,seen])=>{const d=JSON.parse(localStorage.getItem(k));d.seen=seen;localStorage.setItem(k,JSON.stringify(d));},[app+'-data',seen]);await fr(app).evaluate(()=>location.reload());};
const again=async(seen)=>{await p.evaluate(()=>{localStorage.removeItem('aims-data-reminder');localStorage.removeItem('belongings-data-reminder');localStorage.setItem('desk-nudged-at','0');});await put('aims',seen);await put('belongings',{nudged:Date.now()});await p.waitForTimeout(2500);await say([{shell:'active'}]);return await fr('aims').evaluate(()=>__notes.length);};
ok(await again({reviewed:Date.now()-1000})===0,'looked at the list since waking (on any device): no reminder');
ok(await again({})===1,'not looked at: the reminder comes');
await put('aims',{});await p.waitForTimeout(2500);await p.evaluate(()=>{location.hash='#aims'});await p.waitForTimeout(500);
for(let k=0;k<6;k++){await p.mouse.move(300+k*10,400);await p.mouse.down();await p.mouse.up();await p.waitForTimeout(1600);}
ok(await p.evaluate(()=>(JSON.parse(localStorage.getItem('aims-data')).seen||{}).reviewed>0),'the list on screen, touched, for 8 seconds: you looked');
ok(/when you check off a task in Routine/.test(await fr('aims').evaluate(()=>{document.querySelector('[data-tab=settings]').click();return document.getElementById('reminderStatus').textContent;})),'Settings says when it comes');
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
