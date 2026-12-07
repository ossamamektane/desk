// Narrower than 240, Desk says the screen is too small (like Loading…) instead of breaking text a letter a line; from 240
// up it shows. A row's right column (countdown) never breaks inside a word, and a More closes on another tab.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 for(const width of [230,240,345]){const c=await b.newContext({viewport:{width,height:800},serviceWorkers:'block'});
  await c.addInitScript(()=>{if(!localStorage.getItem('routine-data'))localStorage.setItem('routine-data',JSON.stringify({items:Array.from({length:4},(_,i)=>({id:'t'+i,title:'Task '+i,modifiedAt:1,trackFrom:'2026-01-01',steps:['One','Two'],reminder:true,schedule:{kind:'repeating',every:1,unit:'week',days:[0,1,3,5],start:'2026-01-01',afterWaking:300}})),wakes:{},settings:{modifiedAt:1}}))});
  await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
  await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
  const p=await c.newPage();await p.goto('https://desk.test/#routine');await p.waitForTimeout(1500);
  const small=await p.evaluate(()=>{const s=document.getElementById('deskSmall');return getComputedStyle(s).display!=='none'&&getComputedStyle(s).visibility==='visible'&&s.innerText;});
  const app=await p.evaluate(()=>getComputedStyle(document.querySelector('iframe[name=routine]')).visibility);
  if(width<240) ok(small==='Screen Too Small\nMake the window wider to use Desk.'&&app==='hidden',width+' too small: only the notice shows: '+JSON.stringify([small,app]));
  else{ok(!small&&app==='visible',width+' Desk shows, no notice');
   const f=p.frame({name:'routine'});await f.evaluate(()=>showTab('tasks'));await p.waitForTimeout(300);
   // Each word of the right column sits on one line (a range over it has one box), even beside a long row.
   const cells=await f.evaluate(()=>[...document.querySelectorAll('#tab-tasks button[data-more]')].map(b=>{const t=b.closest('td').previousElementSibling,w=document.createTreeWalker(t,NodeFilter.SHOW_TEXT);let n,whole=true;while((n=w.nextNode())){const re=/\S+/g;let m;while((m=re.exec(n.data))){const r=document.createRange();r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);if(r.getClientRects().length>1)whole=false;}}return {text:t.innerText,whole};}));
   ok(cells.length&&cells.every(x=>x.whole),width+' the right column breaks only between words: '+JSON.stringify(cells.slice(0,2)));
   await f.locator('#tab-tasks button[data-more]').first().click();ok(await f.locator('tr[data-menu]:visible').count()===1,width+' More opens');
   await f.evaluate(()=>showTab('bills'));await f.evaluate(()=>showTab('tasks'));
   ok(await f.locator('tr[data-menu]:visible').count()===0&&(await f.locator('#tab-tasks button[data-more]').first().innerText())==='More',width+' another tab closes it');}
  await c.close();}
 await b.close();console.log(failures?failures+' FAILED':'ALL PASS');process.exit(failures?1:0);})().catch(e=>{console.error(e);process.exit(1)});
