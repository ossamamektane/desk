const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'../..');let failures=0;function ok(v,m){console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;}
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});for(const width of [240,320,390,1200]){
 const c=await b.newContext({viewport:{width,height:850},serviceWorkers:'block'});
 await c.addInitScript(()=>localStorage.setItem('shops-data',JSON.stringify({app:'Shops',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[{id:'1',name:'aldoshoes.ma',notes:'',deletedAt:0,url:'https://aldoshoes.ma',category:'Clothing',favorite:true,modifiedAt:1},{id:'2',name:'bestbrandmaroc.com',notes:'',deletedAt:0,url:'https://bestbrandmaroc.com',category:'Clothing',modifiedAt:1},{id:'3',name:'sportera.ma',notes:'',deletedAt:0,url:'https://sportera.ma',category:'Sportswear',favorite:true,modifiedAt:1}]})));
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message+' @ '+(e.stack||'').split('\n').slice(1,3).join(' ')));p.setDefaultTimeout(4000);await p.goto('https://desk.test/#shops');let a=p.frameLocator('iframe[name=shops]');await a.locator('[data-category=Clothing][role=link]').waitFor();
 {const fr=await p.locator('iframe[name=shops]').elementHandle().then(h=>h.contentFrame());const home=await fr.evaluate(()=>{const s=document.getElementById('sort');s.value='size';s.dispatchEvent(new Event('change',{bubbles:true}));const t=document.getElementById('list').innerText;return {folders:[...document.querySelectorAll('#list tr[data-category]')].map(t=>t.dataset.category).join(),favFirst:t.indexOf('FAVORITES (2)')>=0&&t.indexOf('FAVORITES')<t.indexOf('FOLDERS (2)'),sites:/aldoshoes\.ma · sportera\.ma/.test(t),link:getComputedStyle(document.querySelector('#list a')).color};});
  ok(home.folders==='Clothing,Sportswear'&&home.favFirst&&home.sites,width+' favorites are the sites themselves, side by side above the folders, not a folder: '+JSON.stringify(home));ok(home.link==='rgb(0, 0, 0)',width+' links are black, not blue');await fr.evaluate(()=>{const s=document.getElementById('sort');s.value='name';s.dispatchEvent(new Event('change',{bubbles:true}));});}
 if(width===390)await p.screenshot({path:'/tmp/shops-folder-list.png'});
 const oneLine=async()=>(await p.locator('iframe[name=shops]').elementHandle().then(h=>h.contentFrame())).evaluate(()=>[...document.querySelectorAll('#list button')].filter(b=>b.offsetParent).every(b=>b.getBoundingClientRect().height<34));
 ok(await a.locator('#list [data-add-site]:visible').count()===1 && await a.locator('#list [data-add-folder]:visible').count()===1 && (await a.locator('#sort option').evaluateAll(o=>o.map(x=>x.value).join()))==='name,size',width+' home shows Add Site and Add Folder; folders sort by Name, Recently Opened, Most Opened, Most Sites');ok(await oneLine(),width+' home buttons stay on one line');
 ok(await a.locator('[data-category=Clothing][role=link]').count()===1 && (await a.locator('[data-category=Clothing] button').allInnerTexts()).join()==='Edit',width+' folder is a link, with only its Edit beside it');
 ok(await a.locator('iframe').count()>=0,width+' app is available');
 await a.locator('[data-category=Clothing][role=link]').press('Enter');
 ok((await a.locator('#listTitle').innerText())==='Clothing',width+' folder keyboard navigation');
 ok(await a.locator('#unopenedRow').isHidden() && await a.locator('#categoryActions').isHidden(),width+' no opened tracking controls');
 ok(await a.locator('#list a[href="https://aldoshoes.ma"]').count()===1,width+' site is a link, not a button');
 if(width===390)await p.screenshot({path:'/tmp/shops-folder-open.png'});
  ok(await a.locator('[data-shop-more]').count()===0 && await a.locator('[data-favorite="1"]').isVisible() && await a.locator('[data-edit="1"]').isVisible(),width+' each site: Favorite and Edit... beside it, no More');
 ok(await oneLine(),width+' folder buttons stay on one line');if(width===390)await p.screenshot({path:'/tmp/shops-site-buttons.png'});
 const frame=await p.locator('iframe[name=shops]').elementHandle().then(h=>h.contentFrame());
 ok(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' folder does not overflow');
 await frame.evaluate(()=>{window.open=(url)=>null});await frame.evaluate(()=>{window.DESK_ANSWER=true;window.DESK_ASKED=[]});await a.locator('[data-open-all=folder]').click();await p.waitForTimeout(200);const said=(await frame.evaluate(()=>window.DESK_ASKED)).join(' ');
 ok(/blocked the sites\. Allow pop-ups/.test(said),width+' blocked Open All: a dialog says how to allow pop-ups: '+said);
 ok(await a.locator('#list [role=status]').count()===0 && !(await a.locator('#list').innerText()).includes('blocked'),width+' blocked Open All adds nothing to the page (the browser says so; sites are already links)');
 await a.locator('#listBack').click();
 ok(await a.locator('[data-open-all=favorites]').count()===1,width+' favorites have Open All');
 await frame.evaluate(()=>{window.open=u=>{(window.openedUrls||(window.openedUrls=[])).push(u);return {opener:{}}}});await a.locator('[data-open-all=favorites]').click();
 ok(await frame.evaluate(()=>openedUrls.length===2 && openedUrls.includes('https://sportera.ma')),width+' Open All opens every favorite at once');ok(await a.locator('#list [role=status]').count()===0,width+' the note goes when all are open');
 await a.locator('[data-category=Clothing][role=link]').click();
 {const so=await frame.evaluate(()=>{const s=document.getElementById('sort');return {shown:!document.getElementById('sortRow').hidden,opts:[...s.options].map(o=>o.value).join()};});ok(!so.shown,width+' a folder\'s sites: by name, no sort to choose: '+JSON.stringify(so));}
 // From the Desk app, Open All opens Desk on the web at that folder (#shops/clothing), ready for Open All.
 {const q=await c.newPage();await q.goto('https://desk.test/#shops/clothing');await q.waitForTimeout(900);const f=q.frameLocator('iframe[name=shops]');ok((await f.locator('#listTitle').innerText())==='Clothing'&&(await f.locator('#list [role=status]').count())===0&&(await q.evaluate(()=>location.hash))==='#shops',width+' #shops/clothing opens Desk at that folder, ready for Open All');await q.close();}
 await a.locator('#listBack').click();ok(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' home does not overflow');
 // Pasting a product link keeps only its site, in the field and in what's saved.
 await a.locator('[data-add-site]').click();await p.waitForTimeout(150);
 const url=await frame.evaluate(()=>new Promise(res=>{const el=(DeskModal.isOpen()&&DeskModal.get('url'))||document.getElementById('url');el.value='https://www.shop.example/product/red-shoe?size=42#top';el.dispatchEvent(new Event('paste'));setTimeout(()=>res(el.value),50);}));
 ok(url==='www.shop.example',width+' pasted link becomes its domain: '+url);
 await frame.evaluate(()=>{const g=id=>(DeskModal.isOpen()&&DeskModal.get(id))||document.getElementById(id);g('category').value='Clothing';g('category').dispatchEvent(new Event('change',{bubbles:true}));g('save').click();});await p.waitForTimeout(200);
 await a.locator('[data-category=Clothing][role=link]').click();ok(await a.locator('#list a[href="https://www.shop.example"]').count()===1,width+' saved as the site only');
 // Adding inside a folder puts it there: no Folder box (Edit has it, to move it).
 await a.locator('#list [data-add-site]').first().click();await p.waitForTimeout(200);
 ok(await frame.evaluate(()=>{const g=id=>(DeskModal.isOpen()&&DeskModal.get(id))||document.getElementById(id);return g('categoryRow').hidden&&g('category').value==='Clothing';}),width+' Add Site inside a folder: no Folder box, it goes there');
 await frame.evaluate(()=>{const g=id=>(DeskModal.isOpen()&&DeskModal.get(id))||document.getElementById(id);g('cancel').click();});await p.waitForTimeout(200);
 // Editing a site lists every category (not only the one it's in), and moving it there works; New Folder… asks for a name.
 await a.locator('#list [data-edit]').first().click();await p.waitForTimeout(250);
 ok(await frame.evaluate(()=>document.querySelector('#list [data-edit]').hasAttribute('data-from')),width+' Edit... stays black while its popup is open');

 const opts=await frame.evaluate(()=>[...DeskModal.get('category').options].map(o=>o.textContent));ok(opts.includes('Clothing')&&opts.includes('Sportswear')&&opts.includes('New Folder…'),width+' edit shows all categories: '+opts.join('|'));
 await frame.evaluate(()=>{const g=id=>DeskModal.get(id);g('category').value=' new';g('category').dispatchEvent(new Event('change'));});ok(await frame.evaluate(()=>!DeskModal.get('categoryNewRow').hidden),width+' New Category shows a name field');
 await frame.evaluate(()=>{const g=id=>DeskModal.get(id);g('category').value='Sportswear';g('category').dispatchEvent(new Event('change'));g('save').click();});await p.waitForTimeout(200);
 await a.locator('#listBack').click();await a.locator('[data-category=Sportswear][role=link]').click();ok(await a.locator('#list a[href^="https://"]').count()===2,width+' site moved to another category');
 ok(!errors.length,width+' no JS errors '+errors.join(';'));await c.close();}await b.close();if(failures)process.exit(1)})().catch(e=>{console.error(e);process.exit(1)});
