// The Mac, iPhone and iPad apps download the site's files from Desk's page and each app's page. Builds before
// SHELL 12 skip "../../" paths, so every shared file an app uses must also be listed on Desk's page (index.html).
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let fails=0;
const refs=f=>[...fs.readFileSync(f,'utf8').matchAll(/\b(?:src|href)\s*=\s*["']([^"'?#]+)/gi)].map(m=>m[1]);
const top=new Set(refs(path.join(root,'index.html')));
for(const app of fs.readdirSync(path.join(root,'apps'))){const f=path.join(root,'apps',app,'index.html');if(!fs.existsSync(f))continue;
  for(const r of refs(f).filter(r=>r.startsWith('../../'))){const name=r.slice(6);const ok=top.has(name)&&fs.existsSync(path.join(root,name));console.log((ok?'PASS ':'FAIL ')+app+' uses '+name+(ok?'':' but Desk\'s page does not list it'));if(!ok)fails++;}}
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
