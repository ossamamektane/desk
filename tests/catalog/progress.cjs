const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..'); let fails=0,remote={},n=0;
function ok(x,m){console.log((x?'PASS ':'FAIL ')+m);if(!x)fails++;}
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']}), contexts=[],errors=[];
 async function page(app,seed,asNative=false){const c=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'});contexts.push(c);
 await c.addInitScript(()=>{window.__notifications=[];window.Notification=class {static permission='granted';static requestPermission(){return Promise.resolve('granted')}constructor(title,opts){window.__notifications.push({title,body:opts.body})}};window.__opened=[];window.open=(url)=>{window.__opened.push(url);return {opener:null}};});
 if(asNative) await c.addInitScript(()=>{window.__native=[];window.webkit={messageHandlers:{routine:{postMessage:m=>window.__native.push(m)}}};window.ROUTINE_APP={platform:'ios'};});
 if(seed) await c.addInitScript(([app,data])=>localStorage.setItem('desk-catalog-'+app,JSON.stringify(data)),[app === 'shops' ? 'bookmarks' : app,seed]);
 await c.route('https://site.test/**',r=>{let p=path.join(root,new URL(r.request().url()).pathname);if(p.endsWith('/keys.js'))return r.fulfill({contentType:'text/javascript',body:'const Keys={api:()=>"https://worker.test/github",repo:()=>"user/desk",onChange:()=>{}};'});if(!fs.existsSync(p)||!fs.statSync(p).isFile())return r.fulfill({status:404,body:''});return r.fulfill({status:200,contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.html')?'text/html':'image/png',body:fs.readFileSync(p)});});
 await c.route('https://worker.test/**',r=>{let req=r.request(),u=new URL(req.url()), f=u.pathname.split('/contents/')[1];if(u.pathname.endsWith('/branches/data'))return r.fulfill({status:200,json:{name:'data'}});if(f&&req.method()==='GET')return remote[f]?r.fulfill({status:200,json:remote[f]}):r.fulfill({status:404,json:{message:'Not Found'}});if(f&&req.method()==='PUT'){let v=req.postDataJSON();if((remote[f]?.sha||null)!==(v.sha||null))return r.fulfill({status:409,json:{}});remote[f]={sha:'s'+(++n),content:v.content};return r.fulfill({status:200,json:{}})}return r.fulfill({status:200,json:{}})});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept(d.type()==='prompt' ? d.defaultValue() : undefined));await p.goto(`https://site.test/apps/${app}/index.html`);await p.waitForTimeout(500);return p;}
 const wait=async pred=>{for(let i=0;i<80;i++){if(await pred())return true;await new Promise(r=>setTimeout(r,100))}return false};
 const record=(id,name,extra={})=>({id,name,notes:'',modifiedAt:1,deletedAt:0,...extra});

 const b1=record('w','Backpack',{kind:'any',brand:'',owned:false,costMin:100,costMax:300}), b2=record('o','Phone',{kind:'exact',brand:'Apple',owned:true,costMin:1000,costMax:1200});
 remote['apps/belongings/data.json']={sha:'b0',content:Buffer.from(JSON.stringify({app:'Belongings',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[b1,b2]})).toString('base64')};
 const b=await page('belongings'); await wait(async()=>await b.locator('[data-pause="w"]').count());
 await b.locator('[data-edit="w"]').click(); await b.fill('#quantity','4'); await b.click('#save');
 ok((await b.locator('#list').innerText()).includes('400–1,200 MAD'),'quantity multiplies estimated range');
 await b.locator('[data-pause="w"]').click();  { const h=await b.locator('#list').innerText(); ok(h.includes('PAUSED') && /PAUSED.*Estimated · 400–1,200/s.test(h) && !/TO GET[^]*Estimated · 400–1,200[^]*PAUSED/.test(h),'paused estimate is separate from To Get'); }
 await b.locator('[data-pause="w"]').click(); ok((await b.locator('#list').innerText()).includes('400–1,200'),'resume restores estimate');
 await b.locator('[data-edit="o"]').click(); await b.fill('#paid','900'); await b.click('#save');
 ok(!(await b.locator('#list').innerText()).includes('Estimated · 1,000–1,200 MAD') && (await b.locator('#list').innerText()).includes('Paid 900 MAD'),'one owned item does not repeat its estimate');
 await b.locator('[data-check="w"]').check(); ok((await b.locator('#list').innerText()).includes('Estimated · 1,400–2,400 MAD') && !(await b.locator('#list').innerText()).includes('without an amount'),'owned estimates include quantity without implying actual spend');
 ok((await b.locator('#list tr').filter({has: b.locator('[data-check]:checked')}).last().innerText()).includes('Backpack'),'newly owned goes to the bottom of Owned, whatever the sort');
 await b.selectOption('#sort','high'); await wait(()=>Promise.resolve(remote['apps/belongings/data.json'] && JSON.parse(Buffer.from(remote['apps/belongings/data.json'].content,'base64')).settings.sort==='high'));
 const bOther=await page('belongings'); ok(await wait(async()=>await bOther.locator('#sort').inputValue()==='high'),'belongings sort syncs to second device');
 const shopRecord=(id,name,category)=>record(id,name,{category,url:'https://'+name,notes:''});
 remote['apps/bookmarks/data.json']={sha:'s0',content:Buffer.from(JSON.stringify({app:'Bookmarks',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1},items:[shopRecord('s1','a.example','Clothes'),shopRecord('s2','b.example','Clothes'),shopRecord('s3','c.example','Other')]})).toString('base64')};
 const sh=await page('shops'); await wait(async()=>await sh.locator('[data-category="Clothes"][role=link]').count());
 ok(await sh.locator('#sort:visible').count()===0,'Shops has no sorting');
 await sh.click('[data-category="Clothes"][role=link]'); ok((await sh.locator('#listTitle').innerText())==='Clothes' && await sh.locator('#openNext:visible').count()===0 && !(await sh.locator('#list').innerText()).includes('Opened'),'folder shows sites without opening progress');
 await sh.click('[data-shop-more="site:s1"]'); await sh.click('[data-favorite="s1"]'); await sh.click('#listBack'); ok(await sh.locator('[data-category="Other"][role=link]').isVisible() && await sh.locator('[data-favorites][role=link]').isVisible(),'favorites row and folders on home');
  await sh.context().close();
 const localCopy={app:'Bookmarks',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1,browseSessions:{Merged:{generation:'0',opened:['https://a.example']}}},items:[{...shopRecord('con','same.example','Merged'),openCounts:{first:2},openedAt:50}]};
 remote['apps/bookmarks/data.json']={sha:'merge0',content:Buffer.from(JSON.stringify({app:'Bookmarks',version:2,settings:{currency:'MAD',reminders:false,modifiedAt:1,browseSessions:{Merged:{generation:'0',opened:['https://b.example']}}},items:[{...shopRecord('con','same.example','Merged'),name:'edited.example',url:'https://edited.example',modifiedAt:5,openCounts:{second:3},openedAt:80}]})).toString('base64')};
 const mergePage=await page('shops',localCopy); await wait(()=>Promise.resolve(remote['apps/bookmarks/data.json']?.sha!=='merge0'));
 const merged=JSON.parse(Buffer.from(remote['apps/bookmarks/data.json'].content,'base64')).items.find(r=>r.id==='con');
 ok(merged?.openCounts?.first===2 && merged?.openCounts?.second===3 && merged?.openedAt===80 && merged?.name==='edited.example','concurrent opens merge without undoing edits');
 const session=JSON.parse(Buffer.from(remote['apps/bookmarks/data.json'].content,'base64')).settings.browseSessions.Merged; ok(session.opened.join(',')==='https://a.example,https://b.example','concurrent browsing progress merges');
 ok(!errors.length,'no JavaScript errors: '+errors.join('; ')); for(const c of contexts)await c.close(); await browser.close(); if(fails)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
