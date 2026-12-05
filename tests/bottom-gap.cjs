const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// An app's page ends 16px below its last part (the same as its first sits below the header): a list's last row
// never touches the bottom (a closing line, "17 Tasks", shares the space: margins collapse). Desk's own page gets none.
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:500},serviceWorkers:'block'});
await c.addInitScript(()=>localStorage.setItem('shops-data',JSON.stringify({app:'Shops',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[1,2,3,4,5,6,7,8,9,10,11,12,13,14].map(i=>({id:''+i,name:'shop'+i+'.ma',notes:'',deletedAt:0,url:'https://shop'+i+'.ma',category:'Folder '+i,modifiedAt:1}))})));
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
const p=await c.newPage();await p.goto('https://desk.test/#shops');await p.waitForTimeout(1200);
const gap=await p.frame({name:'shops'}).evaluate(()=>{const t=[...document.querySelectorAll('table')].filter(x=>x.offsetParent).pop();return document.documentElement.scrollHeight-Math.round(t.getBoundingClientRect().bottom+scrollY)});
ok(gap===16,'a list\'s last row: 16px above the page\'s end: '+gap);
ok(await p.evaluate(()=>getComputedStyle(document.body,'::after').content==='none'),'Desk\'s own page: no space added');
await c.close();await b.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
