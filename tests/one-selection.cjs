// One selection in all of Desk (look.js wire): selecting in a note's text clears the title's, and back; reading a note
// and selecting in Search clears the note's; while reading, the black reading mark hides while words are selected; typing still works. Run: node tests/one-selection.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(process.env.DESK_ROOT||path.join(__dirname,'..'));let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:390,height:700},serviceWorkers:'block'});
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('https://desk.test/#notes');await p.waitForTimeout(1500);const N=p.frame({name:'notes'});
 // Every highlighted piece of text in every Desk document (selections and text boxes).
 const sels=()=>p.evaluate(()=>{const out=[];const walk=w=>{let d;try{d=w.document}catch(e){return}const s=d.getSelection();if(s&&!s.isCollapsed&&String(s))out.push(String(s));d.querySelectorAll('input,textarea').forEach(f=>{try{if(f.selectionEnd>f.selectionStart)out.push('['+f.value.slice(f.selectionStart,f.selectionEnd)+']')}catch(e){}});for(let i=0;i<w.frames.length;i++)walk(w.frames[i]);};walk(window);return out;});
 const spot=(id,dx,dy)=>N.evaluate(([id,dx,dy])=>{let r=$(id).getBoundingClientRect(),x=r.left+dx,y=r.top+dy,w=$(id).ownerDocument.defaultView;while(w.frameElement){const f=w.frameElement.getBoundingClientRect();x+=f.left;y+=f.top;w=w.parent;}return {x,y};},[id,dx,dy]);
 const drag=async(id)=>{const a=await spot(id,10,20);await p.mouse.move(a.x,a.y);await p.mouse.down();await p.mouse.move(a.x+80,a.y,{steps:5});await p.mouse.up();await p.waitForTimeout(200);};
 await N.evaluate(async()=>{const n=Date.now();docs.push({id:'n1',isNote:true,title:'Shopping List',text:'Milk and bread\nEggs and cheese',pos:{s:0,c:0},createdAt:n,openedAt:n,updatedAt:n,posAt:n});renderLibrary();openNote(docs[docs.length-1]);await new Promise(r=>setTimeout(r,700));});
 await N.evaluate(()=>{const t=$('noteTitle');t.focus();t.setSelectionRange(0,8);});await p.waitForTimeout(200);
 ok(JSON.stringify(await sels())==='["[Shopping]"]','editing: the title is selected: '+JSON.stringify(await sels()));
 await drag('noteFrame');let s=await sels();
 ok(s.length===1&&!s[0].startsWith('['),'selecting the note text clears the title: '+JSON.stringify(s));
 await N.evaluate(()=>{const t=$('noteTitle');t.focus();t.setSelectionRange(0,5);});await p.waitForTimeout(200);s=await sels();
 ok(JSON.stringify(s)==='["[Shopp]"]','selecting the title clears the note text: '+JSON.stringify(s));
 const a=await spot('noteFrame',10,20);await p.mouse.click(a.x,a.y);await p.keyboard.type('Z');await p.waitForTimeout(200);
 ok(/Z/.test(await N.evaluate(()=>$('noteFrame').contentDocument.body.textContent)),'typing in the note still works');
 await N.evaluate(async()=>{window.DESK_ANSWER=true;$('noteCancel').click();await new Promise(r=>setTimeout(r,400));openDoc('n1');await new Promise(r=>setTimeout(r,700));});
 const R=()=>N.evaluate(()=>{const w=$('textFrame').contentWindow;const k=w.document.querySelector('mark[data-read]');return {mark:!!k&&w.getComputedStyle(k).backgroundColor==='rgb(0, 0, 0)',plain:w.document.documentElement.hasAttribute('data-selecting')};});
 ok((await R()).mark,'reading: the word it reads from is marked black');
 await drag('textFrame');s=await sels();let m=await R();
 ok(!m.mark&&m.plain,'selecting words hides that mark, so only the selection is black: '+JSON.stringify(m));
s=await sels();ok(s.length===1&&!s[0].startsWith('['),'reading: the text is selected (and nothing else): '+JSON.stringify(s));
 await N.evaluate(()=>$('textFrame').contentDocument.getSelection().removeAllRanges());await p.waitForTimeout(200);m=await R();
 ok(m.mark&&!m.plain,'nothing selected: the mark is back: '+JSON.stringify(m));
 await drag('textFrame');
 await N.evaluate(()=>showTab('library'));await p.waitForTimeout(300);await N.evaluate(()=>{const q=$('librarySearch');q.value='hello';q.focus();q.setSelectionRange(0,5);});await p.waitForTimeout(200);s=await sels();
 ok(JSON.stringify(s)==='["[hello]"]','selecting in Search clears the note that was read: '+JSON.stringify(s));
 ok(!errs.length,'no JS errors: '+errs.join(' | '));
 console.log(failures?failures+' FAILED':'ALL PASSED');await b.close();process.exit(failures?1:0);})().catch(e=>{console.log('CRASH',e.stack);process.exit(1)});
