// Older browsers (Android 8's Via and other WebViews, Chrome 80 and newer): Desk works there, and older ones get one
// notice (Browser Too Old), never a half-drawn page. Checked here without them: Desk's own files (read first, by every
// browser) use only old JavaScript; the apps nothing newer than Chrome 80 reads; no newer browser feature unless
// look.js adds it for older ones; and an app that stops on something missing shows the notice (index.html, shell.js).
// Checked by hand in real Chrome 60, 80 and 90 (chromium-browser-snapshots).
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); }
let acorn; try { acorn = require('acorn'); } catch (e) { acorn = require('/vercel/sandbox/node_modules/acorn'); }
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '..'); let fails = 0; const ok = (v, m) => { console.log((v ? 'PASS ' : 'FAIL ') + m); if (!v) fails++; };
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), scripts = (f) => f.endsWith('.html') ? [...read(f).matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]) : [read(f)];
const parses = (f, v) => { try { for (const c of scripts(f)) acorn.parse(c, { ecmaVersion: v, sourceType: 'script', allowReturnOutsideFunction: true }); return ''; } catch (e) { return f + ': ' + e.message; } };
const apps = fs.readdirSync(path.join(root, 'apps')).filter((a) => fs.existsSync(path.join(root, 'apps', a, 'index.html')));
const own = ['index.html', 'time.js', 'look.js', 'lock.js', 'zone.js', 'shell.js', 'apps.js', 'modal.js', 'connection.js', 'keys.js', 'offline-worker.js'];
const appFiles = ['catalog.js'].concat(...apps.map((a) => fs.readdirSync(path.join(root, 'apps', a)).filter((f) => /\.(js|html)$/.test(f)).map((f) => 'apps/' + a + '/' + f)));
let bad = own.map((f) => parses(f, 5)).filter(Boolean); ok(!bad.length, "Desk's own files: old JavaScript (ES5), so any browser gets as far as the notice: " + bad.join(' | '));
bad = appFiles.map((f) => parses(f, 2020)).filter(Boolean); ok(!bad.length, 'apps: nothing newer than Chrome 80 reads (ES2020): ' + bad.join(' | '));
// Newer than Chrome 80, with no stand-in in look.js: [pattern, what, from Chrome]
const NEW = [[/\.replaceAll\(/, 'replaceAll', 85], [/\.at\(-/, 'at()', 92], [/structuredClone\(/, 'structuredClone', 98], [/Object\.hasOwn\(/, 'Object.hasOwn', 93], [/\.findLast(Index)?\(/, 'findLast', 97],
  [/\.to(Sorted|Reversed|Spliced)\(/, 'toSorted', 110], [/Promise\.any\(/, 'Promise.any', 85], [/AbortSignal\.timeout/, 'AbortSignal.timeout', 103], [/[:,\s]:(is|where|has)\(/, 'CSS :is/:where/:has', 88], [/[;{"']inset:/, 'CSS inset', 87], [/aspect-ratio:/, 'CSS aspect-ratio', 88], [/\d(dvh|svh|lvh)\b/, 'CSS dvh', 108]];
bad = []; for (const f of own.concat(appFiles)) { const s = read(f); for (const [re, what, v] of NEW) if (re.test(s)) bad.push(f + ': ' + what + ' (Chrome ' + v + ')'); }
ok(!bad.length, 'no browser feature newer than Chrome 80 without a stand-in: ' + bad.join(' | '));
const look = read('look.js'); ok(/if \(E && !E\.replaceChildren\)/.test(look), 'look.js adds replaceChildren (Chrome 86) for older browsers');
(async () => {
  const b = await pw.chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {});
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  // A browser without replaceChildren (Chrome 85 and older): look.js's stand-in, so Desk draws.
  await c.addInitScript(() => { delete Element.prototype.replaceChildren; });
  await c.route('https://desk.test/**', (r) => { const u = new URL(r.request().url()); let f = path.join(root, u.pathname); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); let body = fs.readFileSync(f, 'utf8');
    if (u.pathname === '/catalog.js' && global.breakAims && /\/apps\/aims\//.test(r.request().frame().url())) body = 'missingFeature();\n' + body; // stops Aims's code, as a missing feature would
    if (u.pathname === '/' && global.oldEngine) body = body.replace('return ({...a}).b ?? a?.b;', 'return a?.;'); // reads like Chrome 79 would
    return r.fulfill({ body, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html' }); });
  const p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('https://desk.test/#routine'); await p.waitForTimeout(3500);
  ok(await p.frame({ name: 'routine' }).evaluate(() => document.querySelectorAll('[data-tab]').length > 0 && !document.documentElement.classList.contains('deskWait')) && !/deskOld|deskLoading/.test(await p.evaluate(() => document.documentElement.className)), 'without replaceChildren: Desk and Routine draw, tabs and all');
  ok(!errors.length, 'no errors: ' + errors.join('; '));
  global.breakAims = true; const q = await c.newPage(); await q.goto('https://desk.test/#aims'); await q.waitForTimeout(3500);
  const st = await q.evaluate(() => ({ cls: document.documentElement.className, why: document.getElementById('deskOldWhy').textContent, seen: getComputedStyle(document.getElementById('deskOld')).visibility, header: getComputedStyle(document.getElementById('deskPage') || document.body.firstElementChild).visibility }));
  ok(/deskOld/.test(st.cls) && st.seen === 'visible' && /missingFeature/.test(st.why), 'an app that stops on something missing: Browser Too Old, saying what: ' + JSON.stringify(st));
  await q.evaluate(() => { location.hash = '#notes'; }); await q.waitForTimeout(1500);
  ok(!/deskOld/.test(await q.evaluate(() => document.documentElement.className)), 'another app that works: the notice goes');
  global.breakAims = false; global.oldEngine = true; const old = await c.newPage();
  await old.goto('https://desk.test/#notes'); await old.waitForTimeout(3000);
  ok(/deskOld/.test(await old.evaluate(() => document.documentElement.className)), "a browser that can't read the apps (before Chrome 80): only Browser Too Old");
  await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
