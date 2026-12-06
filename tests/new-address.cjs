// The Mac/iPhone app renamed (a new address, APP_SCHEME): its one-time move (Core.swift MOVE_OUT/MOVE_IN). Notes's
// saved notes (IndexedDB) read out at the old address and written in at the new one, never over something already there.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs');
const sw=fs.readFileSync('/data/desk/native/Shared/Core.swift','utf8');
const grab=n=>{const m=sw.match(new RegExp('static let '+n+' = """\\n([\\s\\S]*?)\\n    """'));return m[1].split('\n').map(l=>l.replace(/^    /,'')).join('\n');};
const fail=m=>{console.log('FAIL '+m);process.exit(1)};
const OUT=grab('MOVE_OUT'),IN=grab('MOVE_IN');
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext();
let got=null;
await c.route('https://old.test/**',r=>r.fulfill({contentType:'text/html',body:r.request().url().endsWith('out')?OUT:'<!doctype html>x'}));
await c.route('https://new.test/**',r=>r.fulfill({contentType:'text/html',body:r.request().url().endsWith('in')?IN:'<!doctype html>x'}));
await c.exposeBinding('__send',(s,m)=>{got=m;});
await c.addInitScript(()=>{window.webkit={messageHandlers:{routine:{postMessage:m=>window.__send(m)}}};window.prompt=()=>window.__moved||'{}';});
const p=await c.newPage();await p.goto('https://old.test/');
await p.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('notes',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite');t.objectStore('kv').put([{id:'a',title:'Hi',text:'x'}],'docs');t.objectStore('kv').put({a:1},'noteBaselines');t.oncomplete=()=>{r.result.close();ok()};};}));
await p.goto('https://old.test/out');await p.waitForTimeout(800);if(!got||!got.data)fail('nothing read out '+JSON.stringify(got));
const data=got.data;got=null;
const q=await c.newPage();await q.goto('https://new.test/');
await q.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('notes',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite');t.objectStore('kv').put({mine:1},'noteBaselines');t.oncomplete=()=>{r.result.close();ok()};};}));
await q.addInitScript(d=>{window.__moved=d;},data);await q.goto('https://new.test/in');await q.waitForTimeout(800);if(!got||got.type!=='moveIn'||got.error)fail('not written in '+JSON.stringify(got));
const r=(await q.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('notes',1);r.onsuccess=()=>{const os=r.result.transaction('kv').objectStore('kv');const a=os.get('docs'),b=os.get('noteBaselines');b.onsuccess=()=>ok(JSON.stringify([a.result,b.result]));};})));if(r!=='[[{"id":"a","title":"Hi","text":"x"}],{"mine":1}]')fail('wrong result '+r);console.log('PASS notes moved, nothing overwritten');
await b.close();process.exit(0)})();
