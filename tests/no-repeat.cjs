// No word twice on screen (AGENTS.md): no button in an app's page is named like the app or one of its tabs.
const fs = require('fs'), path = require('path'); const root = path.join(__dirname, '..'); let fails = 0;
for (const id of fs.readdirSync(path.join(root, 'apps'))) {
  const f = path.join(root, 'apps', id, 'index.html'); if (!fs.existsSync(f)) continue;
  const html = fs.readFileSync(f, 'utf8'), names = new Set([id[0].toUpperCase() + id.slice(1)]);
  for (const m of html.matchAll(/data-tab="[^"]*"[^>]*>([^<]+)</g)) names.add(m[1].trim());
  for (const m of html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)) if (names.has(m[1].trim())) { fails++; console.log('FAIL ' + id + ': button "' + m[1].trim() + '" repeats a name on screen'); }
}
const cat = fs.readFileSync(path.join(root, 'catalog.js'), 'utf8');
if (/listBack'\)\.textContent\s*=/.test(cat)) { fails++; console.log('FAIL catalog.js renames Back'); }
console.log(fails ? fails + ' failed' : 'PASS no button repeats the app or a tab'); process.exit(fails ? 1 : 0);
