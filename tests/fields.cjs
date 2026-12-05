// Every field shows its name as text, never placeholder text (AGENTS.md): no placeholder anywhere, and every
// text box in an app's page or Desk's has a visible label (a <label> around it or for it, or aria-labelledby).
const fs = require('fs'), path = require('path'); const root = path.join(__dirname, '..'); let fails = 0;
const files = ['index.html', ...fs.readdirSync(path.join(root, 'apps')).map((id) => 'apps/' + id + '/index.html')].filter((f) => fs.existsSync(path.join(root, f)));
const code = fs.readdirSync(root).filter((f) => f.endsWith('.js')).concat(...fs.readdirSync(path.join(root, 'apps')).map((id) => fs.readdirSync(path.join(root, 'apps', id)).filter((f) => f.endsWith('.js')).map((f) => 'apps/' + id + '/' + f)));
for (const f of [...files, ...code]) if (/placeholder/i.test(fs.readFileSync(path.join(root, f), 'utf8'))) { fails++; console.log('FAIL ' + f + ' uses a placeholder'); }
for (const f of files) {
  const html = fs.readFileSync(path.join(root, f), 'utf8'), fors = new Set([...html.matchAll(/<label[^>]*for="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/<(input|textarea)\b([^>]*)>/g)) {
    const a = m[2], type = (a.match(/type="([^"]+)"/) || [, 'text'])[1], id = (a.match(/id="([^"]+)"/) || [])[1];
    if (!['text', 'search', 'number', 'url', 'email'].includes(type) && m[1] !== 'textarea') continue;
    const before = html.slice(0, m.index), open = before.lastIndexOf('<label'), close = before.lastIndexOf('</label>');
    if (!(open > close && !/for=/.test(html.slice(open, open + 40))) && !(id && fors.has(id)) && !/aria-labelledby=/.test(a)) { fails++; console.log('FAIL ' + f + ': #' + id + ' has no visible name'); }
  }
}
console.log(fails ? fails + ' failed' : 'PASS every field shows its name; no placeholders'); process.exit(fails ? 1 : 0);
