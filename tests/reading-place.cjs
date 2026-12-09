// Reading a note: tapping words leaves one black mark (never several), Play reads from the tapped word without
// scrolling past the text's top, opening a note doesn't claim a new place, and a sync while reading doesn't redraw
// the text (only a changed text is); a newer place from another device just moves the mark. Run: node tests/reading-place.cjs
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(process.env.DESK_ROOT||path.join(__dirname,'..'));let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
if(!fs.existsSync('/tmp/tone3.mp3'))require('child_process').execSync('ffmpeg -v error -y -f lavfi -i sine=frequency=300:duration=3 -b:a 32k /tmp/tone3.mp3');
const MP3=fs.readFileSync('/tmp/tone3.mp3');
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const c=await b.newContext({viewport:{width:390,height:700},serviceWorkers:'block'});
 await c.route('https://desk.test/tone.mp3*',r=>r.fulfill({body:MP3,contentType:'audio/mpeg'}));
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto('https://desk.test/#notes');await p.waitForTimeout(1500);const N=p.frame({name:'notes'});
 const posAt=await N.evaluate(async()=>{const text=Array.from({length:150},(_,i)=>'- What happened: paragraph '+i+' tells something else, and three people saw trouble. Next time: I do it right.').join('\n\n');
  docs.push({id:'n1',isNote:true,title:'Long',text,pos:{s:0,c:0},createdAt:1,openedAt:1,updatedAt:1,posAt:5});renderLibrary();
  // A fake voice: the tone, with a time for every word.
  window.aiGet=async(ch)=>{const t=spoken(ch.text),re=/\S+/g,words=[];let m,k=0;while((m=re.exec(t)))words.push({i:m.index,len:m[0].length,ms:(k++)*120});return {url:'https://desk.test/tone.mp3?'+Math.random(),words};};
  openDoc('n1');await new Promise(r=>setTimeout(r,800));return findDoc('n1').posAt;});
 ok(posAt===5,'opening a note keeps its place stamp (opening is not a new place): '+posAt);
 const F=()=>N.evaluate(()=>({y:Math.round($('textFrame').contentWindow.scrollY),cur:cur.s,marks:[].map.call($('textFrame').contentDocument.querySelectorAll('mark[data-read]'),m=>m.textContent).join('|')}));
 await N.evaluate(()=>$('textFrame').contentWindow.scrollTo(0,6000));await p.waitForTimeout(300);
 const tap=async(k)=>{const a=await N.evaluate((k)=>{const fr=$('textFrame'),d=fr.contentDocument,sp=[...d.querySelectorAll('[data-s]')].filter(e=>e.getBoundingClientRect().top>60&&e.textContent.trim().length>3)[k];const t=d.createTreeWalker(sp,NodeFilter.SHOW_TEXT),n=(()=>{let z;while((z=t.nextNode()))if(z.textContent.trim().length>3)return z;})(),q=d.createRange(),i=n.textContent.search(/\S/);q.setStart(n,i);q.setEnd(n,i+3);const r=q.getBoundingClientRect(),f=fr.getBoundingClientRect();let x=f.left+r.left+r.width/2,y=f.top+r.top+r.height/2,w=fr.ownerDocument.defaultView;while(w.frameElement){const o=w.frameElement.getBoundingClientRect();x+=o.left;y+=o.top;w=w.parent;}return {x,y,s:+sp.dataset.s};},k);await p.mouse.click(a.x,a.y);await p.waitForTimeout(300);return a.s;};
 await tap(0);await tap(3);const s=await tap(6);let f=await F();
 ok(f.cur===s&&f.marks&&!f.marks.includes('|'),'tapping three words leaves one black mark, on the last: '+JSON.stringify(f)+' s'+s);
 const y0=f.y,ys=[];const poll=setInterval(async()=>{try{ys.push((await F()).y)}catch(e){}},40);
 await N.evaluate(()=>$('playBtn').click());await p.waitForTimeout(1500);clearInterval(poll);f=await F();
 ok(f.cur>=s&&f.cur<=s+2&&Math.min(...ys)>=y0-400,'Play reads from the tapped word, the text staying there: '+JSON.stringify(f)+' lowest '+Math.min(...ys)+' from '+y0);
 await N.evaluate(()=>stop());await p.waitForTimeout(200);
 // A sync while reading: nothing new in the text, a newer place elsewhere.
 const before=await N.evaluate(()=>{window.__frame=$('textFrame').contentDocument;return 0;});
 const r=await N.evaluate(async()=>{const d=findDoc('n1');merge({docs:[Object.assign({},pick(d),{pos:{s:20,c:0},posAt:Date.now()+1000})]});await new Promise(r=>setTimeout(r,400));return {same:$('textFrame').contentDocument===window.__frame,cur:cur.s,marks:$('textFrame').contentDocument.querySelectorAll('mark[data-read]').length};});
 ok(r.same&&r.cur===20&&r.marks===1,'a sync with a newer place moves the mark without redrawing the text: '+JSON.stringify(r));
 const r2=await N.evaluate(async()=>{const d=findDoc('n1');merge({docs:[Object.assign({},pick(d),{text:d.text+'\n\nOne more line.',updatedAt:Date.now()+2000})]});await new Promise(r=>setTimeout(r,600));return $('textFrame').contentDocument!==window.__frame;});
 ok(r2,'a changed text is drawn again');
 ok(!errs.length,'no JS errors: '+errs.join(' | '));
 console.log(failures?failures+' FAILED':'ALL PASSED');await b.close();process.exit(failures?1:0);})().catch(e=>{console.log('CRASH',e.stack);process.exit(1)});
