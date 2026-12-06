// No old names (tools/retired-names.txt): every file in the repository, every line. A line that must keep one (it moves
// data or settings away from it) says "old name" on that line. Renaming Desk or an app: add its old name to the list.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.resolve(__dirname, '..'); let fails = 0;
const names = fs.readFileSync(path.join(root, 'tools/retired-names.txt'), 'utf8').split('\n').map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#'));
const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).filter((f) => !['tools/retired-names.txt', 'tests/retired-names.cjs'].includes(f));
for (const f of files) {
  let text; try { const b = fs.readFileSync(path.join(root, f)); if (b.includes(0)) continue; text = b.toString('utf8'); } catch (e) { continue; }
  text.split('\n').forEach((line, i) => {
    const low = line.toLowerCase(), hit = names.find((n) => low.includes(n));
    if (hit && !/old name/i.test(line)) { console.log('FAIL ' + f + ':' + (i + 1) + ' uses "' + hit + '": ' + line.trim().slice(0, 120)); fails++; }
  });
}
// Names come from one place: the site's name in manifest.json, the same in index.html's title and the apps' pages.
const name = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).name;
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (!home.includes('<title>' + name + '</title>') && !home.includes('content="' + name + '"')) { console.log('FAIL index.html does not use manifest.json\'s name ' + name); fails++; }
console.log((fails ? 'FAIL ' : 'PASS ') + 'no old names (' + names.join(', ') + ') in ' + files.length + ' files');
process.exit(fails ? 1 : 0);
