// Aims: Title, cost and time required (one * each, only while missing); Cheapest / Most Expensive weigh money and
// time. Shops: Search finds sites by their own words, never their folder's name. Run: node tests/catalog/estimates-search.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'../..');let failures=0;function ok(v,m){console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;}
const aim=(id,name,c,t,u)=>({id,name,notes:'',deletedAt:0,costMin:c,costMax:null,timeMin:t,timeMax:null,timeUnit:u||'days',done:false,modifiedAt:1});
const site=(id,url,category,notes)=>({id,name:url,notes:notes||'',deletedAt:0,url:'https://'+url,category,modifiedAt:1});
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:850},serviceWorkers:'block'});
 await c.addInitScript(([aims,sites])=>{if(sessionStorage.seeded)return;sessionStorage.seeded=1;localStorage.setItem('aims-data',JSON.stringify({app:'Aims',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:aims}));localStorage.setItem('shops-data',JSON.stringify({app:'Shops',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:sites}));},
  [[aim('d','Pricey long',5000,1,'years'),aim('b','Cheap long',10,6,'months'),aim('e','Unknown',null,null),aim('c','Pricey quick',5000,1),aim('a','Cheap quick',10,1)],
   [site('1','xbox.com','Games'),site('2','aldo.ma','Xtra'),site('3','nike.com','Sport','x factor'),site('4','zara.com','Sport')]]);
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('https://desk.test/#aims');await p.waitForTimeout(1500);const a=p.frame({name:'aims'});
 const order=async v=>{await a.evaluate(v=>{const s=document.getElementById('sort');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));},v);await p.waitForTimeout(300);return a.evaluate(()=>[...document.querySelectorAll('#list [data-edit]')].map(b=>b.closest('tr').querySelector('td[width]').innerText.split('\n')[0]).join(', '));};
 const low=await order('low'),high=await order('high');
 ok(low==='Cheap quick, Cheap long, Pricey quick, Pricey long, Unknown','Cheapest: money and time together, not estimated last: '+low);
 ok(high==='Pricey long, Pricey quick, Cheap long, Cheap quick, Unknown','Most Expensive: the other way, not estimated last: '+high);
 // Ranges count by their middle, and one cheaper and quicker than another always comes first (the owner's list).
 await a.evaluate(()=>{const d=JSON.parse(localStorage.getItem('aims-data'));d.items=[['w','Words',0,null,1,2,'days'],['h','Chess',0,null,1,2,'weeks'],['l','Bleach',100,200,1,2,'days'],['t','Tooth',300,3000,1,10,'days'],['m','Moles',400,600,1,3,'days']].map(([id,name,costMin,costMax,timeMin,timeMax,timeUnit])=>({id,name,costMin,costMax,timeMin,timeMax,timeUnit,notes:'',deletedAt:0,done:false,modifiedAt:1}));localStorage.setItem('aims-data',JSON.stringify(d));});
 await p.reload();await p.waitForTimeout(1500);const a2=p.frame({name:'aims'});
 const order2=async v=>{await a2.evaluate(v=>{const s=document.getElementById('sort');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));},v);await p.waitForTimeout(300);return a2.evaluate(()=>[...document.querySelectorAll('#list [data-edit]')].map(b=>b.closest('tr').querySelector('td[width]').innerText.split('\n')[0]));};
 const low2=await order2('low'),high2=await order2('high'),mid={Words:[0,1.5],Chess:[0,10.5],Bleach:[150,1.5],Tooth:[1650,5.5],Moles:[500,2]};
 const dominated=low2.every((x,i)=>low2.slice(i+1).every(y=>!(mid[y][0]<=mid[x][0]&&mid[y][1]<=mid[x][1]&&(mid[y][0]<mid[x][0]||mid[y][1]<mid[x][1]))));
 ok(low2.indexOf('Moles')<low2.indexOf('Tooth')&&low2[0]==='Words'&&dominated,'Cheapest: 400–600 MAD in 1–3 days before 300–3,000 MAD in 1–10 days; nothing after one dearer and slower: '+low2.join(', '));
 ok(high2.join()===low2.slice().reverse().join(),'Most Expensive is Cheapest the other way: '+high2.join(', '));
 ok(await a2.evaluate(()=>[...document.getElementById('sort').options].map(o=>o.text).join()==='Name,Cheapest,Most Expensive'),'Sort: Name, Cheapest, Most Expensive');
 await a2.click('#add');await p.waitForTimeout(600);const f=p.frameLocator('iframe[name=aims]').frameLocator('dialog iframe');
 const marks=()=>f.locator('body').evaluate(()=>[document.querySelector('label[for=name]').textContent,document.getElementById('costLabel').textContent,document.getElementById('timeLabel').textContent,document.getElementById('save').disabled].join(' | '));
 ok(await marks()==='Title * | Estimated Cost · MAD * | Estimated Time * | true','new aim: Title, cost and time each one * , Add greyed out: '+await marks());
 await f.locator('#name').fill('Trip');await f.locator('#costMin').fill('0');await p.waitForTimeout(200);
 ok(await marks()==='Title | Estimated Cost · MAD | Estimated Time * | true','a cost of 0 counts; the time still needed: '+await marks());
 await f.locator('#timeMax').fill('3');await p.waitForTimeout(200);ok(await marks()==='Title | Estimated Cost · MAD | Estimated Time | false','with a time (To alone is enough), Add can be tapped');
 await p.evaluate(() => { window.DESK_ANSWER = true; });await p.goto('https://desk.test/#shops');await p.waitForTimeout(1500);const s=p.frame({name:'shops'});
 await s.fill('#search','x');await p.waitForTimeout(300);
 const st=await s.evaluate(()=>({text:document.getElementById('list').innerText,folders:[...document.querySelectorAll('#list a[data-category]')].map(a=>a.textContent).join(',')}));
 ok(/SITES \(2\)/.test(st.text)&&/xbox\.com/.test(st.text)&&/nike\.com/.test(st.text)&&!/aldo\.ma/.test(st.text)&&!/zara/.test(st.text),'searching x: the sites with x (address or notes), not one only in folder Xtra: '+JSON.stringify(st.text));
 ok(st.folders==='Xtra','only the folder whose own name has x: '+st.folders);
 ok(await s.evaluate(()=>{const r=[...document.querySelectorAll('#list tr')].find(t=>/xbox\.com/.test(t.innerText));return r&&/Games/.test(r.innerText);}),'each site found says its folder under it');
 await s.fill('#search','');await p.waitForTimeout(200);await s.click('a[data-category="Xtra"]');await p.waitForTimeout(300);ok(await s.evaluate(()=>!/\bXtra\b/.test(document.getElementById('list').innerText.replace(/^.*?SITES/s,''))),'inside a folder, no site repeats the folder name under it');
 await s.click('#listBack');await p.waitForTimeout(300);await s.click('a[data-category="Sport"]');await p.waitForTimeout(300);
 ok(await s.evaluate(()=>!/Sport\s*\t?\s*Favorite/.test(document.getElementById('list').innerText)&&!/\nSport\n/.test(document.getElementById('list').innerText)),'not even the first or the later sites: '+JSON.stringify(await s.evaluate(()=>document.getElementById('list').innerText)));
 await s.click('#listBack');await p.waitForTimeout(300);await s.click('a[data-category="Xtra"]');await p.waitForTimeout(300);
 await s.fill('#search','x');await p.waitForTimeout(300);
 ok(/No results\./.test(await s.evaluate(()=>document.getElementById('list').innerText)),'inside folder Xtra, x finds nothing: the folder name is not the site');
 ok(!errors.length,'no errors: '+errors.join('; '));await b.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
