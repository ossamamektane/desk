const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..'); let fails=0,remote={},n=0;
function ok(x,m){console.log((x?'PASS ':'FAIL ')+m);if(!x)fails++;}
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']}), contexts=[],errors=[];
 async function page(app,seed,asNative=false){const c=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'});contexts.push(c);
 await c.addInitScript(()=>{window.__notifications=[];window.Notification=class {static permission='granted';static requestPermission(){return Promise.resolve('granted')}constructor(title,opts){window.__notifications.push({title,body:opts.body})}};window.__opened=[];window.open=(url)=>{window.__opened.push(url);return {opener:null}};});
 if(asNative) await c.addInitScript(()=>{window.__native=[];window.webkit={messageHandlers:{routine:{postMessage:m=>window.__native.push(m)}}};window.ROUTINE_APP={platform:'ios'};});
 if(seed) await c.addInitScript(([app,data])=>localStorage.setItem('desk-catalog-'+app,JSON.stringify(data)),[app,seed]);
 await c.route('https://site.test/**',r=>{let p=path.join(root,new URL(r.request().url()).pathname);if(p.endsWith('/keys.js'))return r.fulfill({contentType:'text/javascript',body:'const Keys={api:()=>"https://worker.test/github",repo:()=>"user/desk",onChange:()=>{}};'});if(!fs.existsSync(p)||!fs.statSync(p).isFile())return r.fulfill({status:404,body:''});return r.fulfill({status:200,contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.html')?'text/html':'image/png',body:fs.readFileSync(p)});});
 await c.route('https://worker.test/**',r=>{let req=r.request(),u=new URL(req.url()), f=u.pathname.split('/contents/')[1];if(u.pathname.endsWith('/branches/data'))return r.fulfill({status:200,json:{name:'data'}});if(f&&req.method()==='GET')return remote[f]?r.fulfill({status:200,json:remote[f]}):r.fulfill({status:404,json:{message:'Not Found'}});if(f&&req.method()==='PUT'){let v=req.postDataJSON();if((remote[f]?.sha||null)!==(v.sha||null))return r.fulfill({status:409,json:{}});remote[f]={sha:'s'+(++n),content:v.content};return r.fulfill({status:200,json:{}})}return r.fulfill({status:200,json:{}})});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept(d.type()==='prompt' ? d.defaultValue() : undefined));await p.goto(`https://site.test/apps/${app}/index.html`);await p.waitForTimeout(500);return p;}
 const wait=async pred=>{for(let i=0;i<80;i++){if(await pred())return true;await new Promise(r=>setTimeout(r,100))}return false};
 const record=(id,name,extra={})=>({id,name,notes:'',modifiedAt:1,deletedAt:0,...extra});
 remote['apps/belongings/data.json']={sha:'old',content:Buffer.from(JSON.stringify({app:'Belongings',version:1,items:[record('a','Bike',{kind:'exact',brand:'',owned:false}),record('b','Bag',{kind:'any',brand:'',owned:true})]})).toString('base64')};
 let b=await page('belongings');await wait(async()=>await b.locator('#list tr').filter({hasText:'Bike'}).count()===1);
 ok((await b.locator('#list').innerText()).includes('TO GET')&&(await b.locator('#list').innerText()).includes('OWNED')&&await b.locator('[data-view]').count()===0,'one checklist with wanted and owned');
 await b.locator('#list tr').filter({hasText:'Bike'}).locator('input').check();ok(await b.locator('#list tr').filter({hasText:'Bike'}).locator('input').isChecked(),'checkbox marks owned');
 await b.locator('#list tr').filter({hasText:'Bike'}).getByRole('button',{name:'Edit'}).click();await b.fill('#costMin','100');await b.fill('#costMax','300');await b.click('#save');
 await b.locator('#list tr').filter({hasText:'Bag'}).getByRole('button',{name:'Edit'}).click();await b.fill('#costMin','300000');await b.click('#save');
 await b.click('[data-tab="settings"]');await b.selectOption('#currency','MAD');await b.click('[data-tab="list"]');
 ok((await b.locator('#list').innerText()).includes('100–300 MAD')&&(await b.locator('#list').innerText()).includes('300,000 MAD'),'range and large amount render');
 ok((await b.locator('#list tr').filter({hasText:'Bike'}).innerText()).includes('Brand Not Set · 100–300 MAD'),'missing exact brand is identified before cost');
 ok((await b.locator('#list tr').filter({hasText:'Bag'}).innerText()).includes('Any Brand · 300,000 MAD'),'any brand is identified before cost');

 await b.locator('#list tr').filter({hasText:'Bike'}).getByRole('button',{name:'Edit'}).click(); await b.fill('#brand','KTM'); await b.click('#save');
 ok((await b.locator('#list tr').filter({hasText:'Bike'}).innerText()).includes('KTM · 100–300 MAD'),'specific brand precedes price');
 ok(!errors.length,'no page errors');for(const c of contexts)await c.close();await browser.close();if(fails)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
