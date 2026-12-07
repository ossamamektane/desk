// Notes list editing: real Chromium keyboard input and simulated nested WebView beforeinput.
const { chromium } = require('/vercel/sandbox/node_modules/playwright');
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../../..');
let failures = 0; const ok = (v, label) => { console.log((v ? 'PASS ' : 'FAIL ') + label); if (!v) failures++; };
(async () => {
 const browser = await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 for (const mobile of [false,true]) {
  const ctx = await browser.newContext({viewport:{width:mobile ? 390 : 1200,height:850},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('https://site.test/**', r => { let f=new URL(r.request().url()).pathname, p=path.join(root,f); if(p.endsWith('/'))p+='index.html'; if(!fs.existsSync(p))return r.fulfill({status:404,body:''}); return r.fulfill({status:200,contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.html')?'text/html':'application/json',body:fs.readFileSync(p)}); });
  await ctx.route(/^(?!https:\/\/site\.test\/).*/,r=>r.abort());
  const page=await ctx.newPage(), errors=[]; page.on('pageerror',e=>errors.push(e.message)); await page.goto('https://site.test/apps/notes/'); await page.waitForTimeout(500); await page.click('#addNoteBtn'); const ui=page.frameLocator('dialog iframe'); await ui.locator('#noteTitle').fill('List test');
  const body=ui.frameLocator('#noteFrame').locator('body'); await body.waitFor(); let frame=null; for (const f of page.frames()) if (!frame && f.url()==='about:srcdoc' && await f.evaluate(()=>!!document.body&&document.body.isContentEditable).catch(()=>false)) frame=f;
  const visible = () => body.evaluate(el=>el.innerText.replace(/\u00a0/g,' '));
  for (const [source, expected] of [['- first','- first\n- '],['• first','• first\n• '],['09. first','09. first\n10. '],['2) first','2) first\n3) '],['[x] first','[x] first\n[ ] '],['- [x] first','- [x] first\n- [ ] '],['  * first','  * first\n  * ']]) {
   await body.fill(source); await body.press('End'); await body.press('Enter'); ok(await visible()===expected,`${mobile?'mobile':'desktop'} ${JSON.stringify(source)} continues once: ${JSON.stringify(await visible())}`);
  }
  for (const [source,expected] of [['- first','- first\n- second'],['1. first','1. first\n2. second'],['[x] first','[x] first\n[ ] second']]) {
   await body.fill(source); await body.press('End'); await body.press('Shift+Enter'); await page.keyboard.type('second'); ok(await visible()===expected,'Shift+Enter continues exactly once: '+JSON.stringify(await visible()));
  }
  await body.fill('- first'); await body.press('End'); for(let i=0;i<12;i++){await body.press(i%2 ? 'Enter' : 'Shift+Enter'); await page.keyboard.type('item'+i);} const stress=(await visible()).split('\n'); ok(stress.length===13 && stress.every((line,i)=>line===(i?'- item'+(i-1):'- first')),'repeated mixed Enter keys never multiply markers');
  await body.fill('- first'); await body.press('End'); await body.press('Enter'); await page.keyboard.type('second'); await body.press('Enter'); await page.keyboard.type('third'); ok(await visible()==='- first\n- second\n- third', 'multiple bullet lines stay separate');
  await body.press('Enter'); await body.press('Enter'); await page.keyboard.type('plain'); ok(await visible()==='- first\n- second\n- third\nplain','empty item ends the list');
  await body.fill('1. first'); await body.press('End'); await body.press('Enter'); await page.keyboard.type('second'); await body.press('Enter'); await page.keyboard.type('third'); ok(await visible()==='1. first\n2. second\n3. third','numbered list advances exactly once');
  await body.fill('Ordinary text'); await body.press('End'); await body.press('Enter'); await page.keyboard.type('new line'); ok(await visible()==='Ordinary text\nnew line','ordinary paragraphs are unchanged');
  await body.fill('- split here'); await body.evaluate(el=>{const r=el.ownerDocument.createRange(), s=el.ownerDocument.getSelection(); r.setStart(el.ownerDocument.createTreeWalker(el,4).nextNode(),7); r.collapse(true); s.removeAllRanges(); s.addRange(r);}); await body.press('Enter'); ok((await visible()).replace(/  +/g,' ')==='- split\n- here','enter in the middle preserves the rest of the text: '+JSON.stringify(await visible()));
  await body.fill('3. first'); await body.press('End'); await body.press('Enter'); await page.keyboard.type('second'); await page.keyboard.press('Control+z'); const oneUndo = await visible(); await page.keyboard.press('Control+Shift+z'); const redo = await visible(); ok(oneUndo === '3. first' && redo === '3. first\n4. second','undo and redo preserve the list');
  // Simulate WebViews that fire beforeinput from execCommand. This must not recurse.
  await frame.evaluate(()=>{const real=document.execCommand.bind(document);window.paragraphCommands=0;document.execCommand=(name,ui,value)=>{if(name==='insertParagraph')window.paragraphCommands++;if(name==='insertText')document.body.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertParagraph',bubbles:true,cancelable:true}));return real(name,ui,value)};});
  await body.fill('- nested'); await body.press('End'); await body.press('Enter'); await page.keyboard.type('next'); ok(await visible()==='- nested\n- next' && await frame.evaluate(()=>window.paragraphCommands)===0,'nested beforeinput cannot duplicate markers or insert another paragraph');
  await page.waitForTimeout(200); await page.click('dialog [data-modal-action="1"]'); await page.click('[data-edit-doc]'); await body.waitFor(); ok((await visible()).includes('- nested\n- next'),'continued list survives save and reopen');
  ok(errors.length===0,'no editor errors: '+errors.join('; ')); await ctx.close();
 }
 await browser.close(); console.log(failures ? `${failures} FAILED` : 'ALL PASSED'); if(failures)process.exitCode=1;
})().catch(e=>{console.error('CRASH',e);process.exit(1)});
