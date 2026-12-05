const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++};
// Only what's written can be selected: dragging over the bar, tabs or a list selects nothing; fields, the note being edited and the note being read still select.
(async()=>{let browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
let c=await browser.newContext({viewport:{width:1200,height:800},serviceWorkers:'block'});await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
let p=await c.newPage();p.setDefaultTimeout(7000);await p.goto('https://desk.test/#routine');await p.waitForTimeout(800);
const drag=async(loc)=>{const b=await loc.boundingBox();await p.mouse.move(b.x+1,b.y+b.height/2);await p.mouse.down();await p.mouse.move(b.x+b.width-1,b.y+b.height/2,{steps:8});await p.mouse.up();};
const picked=(fr)=>fr.evaluate(()=>getSelection().toString());
await drag(p.locator('#appLinks'));ok(await picked(p.mainFrame())==='','the bar selects nothing');
await drag(p.locator('#fixedTabs'));ok(await picked(p.mainFrame())==='','the tabs select nothing');
const r=p.frames().find(f=>f.name()==='routine');await drag(p.frameLocator('iframe[name=routine]').locator('main section:not([hidden])').first());ok(await picked(r)==='','a Routine page selects nothing');
for(const app of ['belongings','notes']){await p.locator('[data-app='+app+']').click();await p.waitForTimeout(700);const fr=p.frames().find(f=>f.name()===app);await drag(p.frameLocator('iframe[name='+app+']').locator('main').first());ok(await picked(fr)==='',app+' selects nothing');}
// A field still selects.
await p.locator('[data-app=belongings]').click();await p.waitForTimeout(500);const bel=p.frames().find(f=>f.name()==='belongings');
ok(await bel.evaluate(()=>{const i=document.querySelector('input[type=search],input[type=text]');return !!i&&getComputedStyle(i).userSelect==='text'}),'a field selects text');
// Notes: the editor and the reader keep their text selectable (the reader shows the word being read as a selection).
await p.locator('[data-app=notes]').click();await p.waitForTimeout(500);const n=p.frames().find(f=>f.name()==='notes');
const st=await n.evaluate(async()=>{const css=window.DeskLook.css;const t=(h)=>{const d=document.implementation.createHTMLDocument('');d.head.innerHTML='<style>'+css+'</style>';d.body.outerHTML;return d};
const f=document.createElement('iframe');document.body.appendChild(f);const out=[];for(const body of ['<body data-text><p>Read me</p></body>','<body contenteditable="true"><p>Edit me</p></body>','<body><p>Plain</p></body>']){f.srcdoc='<!doctype html><html><head><style>'+css+'</style></head>'+body+'</html>';await new Promise(r=>f.onload=r);out.push(getComputedStyle(f.contentDocument.querySelector('p')).userSelect)}f.remove();return out});
ok(st[0]!=='none'&&st[1]!=='none'&&st[2]==='none','reader and editor select, other text does not: '+st);
await c.close();await browser.close();process.exit(failures?1:0)})().catch(e=>{console.error(e);process.exit(1)});
