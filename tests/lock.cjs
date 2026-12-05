// Passcode (lock.js): set in Desk's Settings (tap Desk); Desk then opens on the lock only, a wrong passcode says
// so, the right one shows Desk; Turn Off removes it. Without one, Desk shows at once.
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');let fails=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)fails++};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});const c=await b.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
const p=await c.newPage();await p.goto('https://desk.test/');await p.waitForTimeout(600);
ok(await p.isVisible('#deskPage')&&await p.isHidden('#lockView'),'no passcode: Desk shows at once');
await p.click('#deskHome');await p.waitForTimeout(300);ok(await p.isVisible('#passcodeInput')&&(await p.locator('#barTitle').innerText())==='Sync'&&await p.isVisible('#syncLink'),'Sync is always in the bar; tapping Desk opens it too, with Passcode');
await p.fill('#passcodeInput','1234');await p.fill('#passcodeAgain','1235');ok(await p.isDisabled('#passcodeSave')&&/match/.test(await p.locator('#passcodeHint').innerText()),'typed again differently: Save waits, says so (no dialogs)');await p.fill('#workerInput','typed.example');await p.click('#appLinks a[data-app]');await p.waitForTimeout(300);ok(!(await p.isVisible('#passcodeInput'))&&(await p.locator('#barTitle').innerText())!=='Sync','left Sync for an app');
await p.click('#syncLink');await p.waitForTimeout(300);ok(!(await p.inputValue('#passcodeInput'))&&!(await p.inputValue('#passcodeAgain'))&&(await p.inputValue('#workerInput'))!=='typed.example','leaving Sync puts it back as saved: typed boxes reset');
await p.fill('#passcodeInput','1234');await p.fill('#passcodeAgain','1234');await p.click('#passcodeSave');await p.waitForTimeout(200);
const kept=await p.evaluate(()=>localStorage.getItem('shell-passcode'));ok(kept&&!kept.includes('1234')&&/On/.test(await p.locator('#passcodeNote').innerText()),'saved as a hash only, says On');
await p.reload();await p.waitForTimeout(600);ok(await p.isHidden('#deskPage')&&await p.isVisible('#lockView'),'with a passcode: only the lock shows');
await p.fill('#lockInput','9999');await p.click('#lockForm button');ok(await p.isVisible('#lockNote')&&await p.isHidden('#deskPage'),'a wrong passcode says so');
await p.fill('#lockInput','1234');await p.click('#lockForm button');await p.waitForTimeout(200);ok(await p.isVisible('#deskPage')&&await p.isHidden('#lockView'),'the right one shows Desk');
await p.click('#deskHome');await p.waitForTimeout(300);await p.click('#passcodeOff');await p.waitForTimeout(200);await p.reload();await p.waitForTimeout(500);ok(await p.isVisible('#deskPage')&&await p.isHidden('#lockView'),'Turn Off: Desk opens without it');
await p.evaluate(()=>localStorage.setItem('shell-passcode',JSON.stringify({salt:'s',hash:DeskLock.sha256('s1234')})));await p.reload();await p.waitForTimeout(500);await p.fill('#lockInput','1234');await p.click('#lockForm button');await p.waitForTimeout(300);
{const s=JSON.parse(await p.evaluate(()=>localStorage.getItem('shell-passcode')));ok(await p.isVisible('#deskPage')&&s.rounds===20000&&s.at>0,'a passcode saved the old way opens, and is saved again the new way (then it syncs)');}
await b.close();process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
