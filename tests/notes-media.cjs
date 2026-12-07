// Notes on the lock screen: each note gets its own picture, drawn from its title; only the stretch being read can
// sound (a player the device starts again by itself, coming back to the browser, stops at once).
const {chromium}=require('/vercel/sandbox/node_modules/playwright'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');let failures=0;const ok=(v,m)=>{console.log((v?'PASS ':'FAIL ')+m);if(!v)failures++;};
(async()=>{const b=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const c=await b.newContext({viewport:{width:390,height:800},serviceWorkers:'block'});
 await c.route('https://desk.test/**',r=>{let f=path.join(root,new URL(r.request().url()).pathname);if(f.endsWith('/'))f+='index.html';return fs.existsSync(f)?r.fulfill({contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'text/html',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''})});
 await c.route(/^(?!https:\/\/desk\.test\/).*/,r=>r.abort());
 const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('https://desk.test/#notes');await p.waitForTimeout(1500);const N=p.frame({name:'notes'});
 const art=await N.evaluate(async()=>{await document.fonts.load("bold 13px 'Desk 2005'");
  const look=async(t)=>{const a=artwork(t),img=new Image();img.src=a[0].src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let gray=0,ink=0,lowInk=0;for(let i=0;i<d.length;i+=4){if(d[i]!==0&&d[i]!==255)gray++;if(d[i]===0){ink++;if(i/4/c.width>c.height*0.85)lowInk++;}}return {src:a[0].src,size:a[0].sizes,icon:a[a.length-1].src===Keys.icon,gray,ink,lowInk};};
  const a=await look('Signals'),b=await look('What I’d Do Differently Next Time'),long=await look('A Very Long Title '.repeat(12)+'Supercalifragilisticexpialidociousness');
  return {differ:a.src!==b.src,size:a.size,icon:a.icon,gray:a.gray+b.gray+long.gray,ink:[a.ink,b.ink,long.ink],strip:a.lowInk+b.lowInk,longSrc:long.src.slice(0,22),png:[a.src,b.src,long.src]};});
 require('fs').mkdirSync('/data/tmp',{recursive:true});art.png.forEach((u,i)=>require('fs').writeFileSync('/data/tmp/art'+i+'.png',Buffer.from(u.split(',')[1],'base64')));delete art.png;
 ok(art.differ&&art.size==='512x512'&&art.icon,'each note has its own picture from its title, Desk\'s icon after it: '+JSON.stringify(art));
 ok(art.gray===0&&art.strip===0&&art.ink.every(x=>x>0),'only black pixel letters on white, no strip: '+JSON.stringify(art));
 ok(art.longSrc==='data:image/png;base64,','a title too long for the picture still gets one');
 // A short sound (a WAV of silence) the device starts on the player that isn't reading.
 const stopped=await N.evaluate(async()=>{const n=8000,buf=new ArrayBuffer(44+n),v=new DataView(buf),w=(o,s)=>[...s].forEach((ch,i)=>v.setUint8(o+i,ch.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);w(36,'data');v.setUint32(40,n,true);for(let i=0;i<n;i++)v.setUint8(44+i,128);
  const url=URL.createObjectURL(new Blob([buf],{type:'audio/wav'})),other=otherPlayer();other.src=url;try{await other.play();}catch(e){if(!/interrupted/.test(e.message))return 'play failed: '+e.message;}await new Promise(r=>setTimeout(r,150));return other.paused;});
 ok(stopped===true,'a player that isn\'t reading, started by the device, stops at once: '+stopped);
 ok(!errs.length,'no errors: '+errs.join(' | '));
 await b.close();console.log(failures?failures+' FAILED':'ALL PASS');process.exit(failures?1:0);})().catch(e=>{console.error(e);process.exit(1)});
