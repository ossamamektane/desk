// A calendar opened in a short popup (Routine's Wake-Up Time) shows whole: the popup grows to make room, then shrinks
// back when it closes; its month arrows are drawn (the menu's arrow on its side), never text or emoji-style symbols. Run: node tests/calendar-room.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(process.env.DESK_ROOT||path.join(__dirname,'..'));let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 for(const [width,height] of [[390,700],[390,560],[1200,800]]){
  const c=await b.newContext({viewport:{width,height},serviceWorkers:'block'});
  await c.addInitScript(()=>{const d=new Date(),day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');if(!localStorage.getItem('routine-data'))localStorage.setItem('routine-data',JSON.stringify({items:[],wakes:{[day]:0}}));});
  await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
  await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
  const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#routine');await p.waitForTimeout(1200);
  const R=p.frame({name:'routine'});await R.evaluate(()=>openWake(false));await p.waitForTimeout(500);
  const dlg=()=>R.evaluate(()=>+DeskModal.dialog.querySelector('iframe').height); // the popup's content area
  const h0=await dlg();
  const date=R.frameLocator('dialog iframe').locator('input[type=date]').first();await date.click();await p.waitForTimeout(400);
  const m=await R.evaluate(()=>{const l=document.getElementById('deskList'),d=DeskModal.dialog.getBoundingClientRect(),r=l.getBoundingClientRect();return {whole:l.scrollHeight<=l.clientHeight+1,inside:r.top>=d.top&&r.bottom<=d.bottom+1&&r.left>=d.left&&r.right<=d.right+1,drawn:[...l.querySelectorAll('[data-step]')].every(x=>x.querySelector('svg')&&!x.textContent.trim()),buttons:[...l.querySelectorAll('[data-step]')].map(x=>x.tagName+':'+x.getAttribute('aria-label')).join(','),h:Math.round(d.height)};});
  ok(m.whole&&m.inside,width+'x'+height+' the calendar shows whole, inside the popup: '+JSON.stringify(m)+' popup was '+h0);
  ok(m.buttons==='BUTTON:Previous month,BUTTON:Next month'&&m.drawn,width+'x'+height+' month arrows are drawn buttons: '+m.buttons);
  await R.evaluate(()=>document.querySelector('#deskList [data-step="1"]').click());await p.waitForTimeout(100);
  ok(await R.evaluate(()=>!!document.getElementById('deskList')),width+'x'+height+' > shows the next month, calendar still open');
  await p.keyboard.press('Escape');await p.waitForTimeout(300);
  const after=await R.evaluate(()=>[+DeskModal.dialog.querySelector('iframe').height,DeskModal.document.documentElement.scrollHeight]);
  ok(after[0]<=h0&&after[1]<=after[0],width+'x'+height+' the popup is its own size again when the calendar closes (fits its content, no scrolling): '+after+' was '+h0);
  ok(!errs.length,'no JS errors: '+errs.join(' | '));await c.close();}
 console.log(failures?failures+' FAILED':'ALL PASSED');await b.close();process.exit(failures?1:0);})().catch(e=>{console.log('CRASH',e.stack);process.exit(1)});
