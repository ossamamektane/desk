// Android test: node tests/android.cjs (needs playwright). The Android app gives every page DeskAndroid (app() and
// post(from, json)); keys.js makes it look like the Mac and iPhone apps. Played here by a stand-in DeskAndroid.
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw; const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : f.endsWith('.swift') ? 'text/plain' : 'text/html';
const SHELL = +/let SHELL = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'native/Shared/Core.swift'), 'utf8'))[1];
(async () => {
  const b = await chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {}); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  await ctx.route('https://ossamamektane.github.io/**', (r) => {
    const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/desk\//, '');
    if (!f || f.endsWith('/')) f += 'index.html';
    const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
    r.fulfill({ status: 200, contentType: type(f), body: fs.readFileSync(fp) });
  });
  const posts = [];
  await ctx.exposeBinding('__post', ({ frame }, from, json) => { posts.push({ from, m: JSON.parse(json), frame: frame.name() || 'top' }); });
  // An app one build older than the site: Routine offers the new one.
  await ctx.addInitScript((shell) => { window.DeskAndroid = { app: () => JSON.stringify({ platform: 'android', shell: shell - 1, site: 'https://ossamamektane.github.io/desk/' }), post: (f, j) => window.__post(f, j) }; }, SHELL);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(SITE); await p.waitForTimeout(2500);
  const routine = p.frame({ name: 'routine' }), reader = p.frame({ name: 'notes' });
  const app = await routine.evaluate(() => ({ platform: window.ROUTINE_APP && ROUTINE_APP.platform, native: NATIVE, site: Keys.site() }));
  ok(app.platform === 'android' && app.native && app.site === SITE, 'Routine sees an app (android) and the site: ' + JSON.stringify(app));
  const from = (id, t) => posts.filter((x) => x.from === id && x.m.type === t);
  ok(from('routine', 'ready').length >= 1 && from('routine', 'ready').every((x) => x.frame === 'routine'), 'Routine says ready, as "routine"');
  ok(from('routine', 'reminders').length === 1 && Array.isArray(from('routine', 'reminders')[0].m.items), 'Routine sends its reminders once');
  ok(posts.every((x) => x.from === (x.frame === 'top' ? 'desk' : x.frame)), 'every page says which it is: ' + [...new Set(posts.map((x) => x.frame + '=' + x.from))].join(' '));
  await routine.evaluate(() => routineNative.permission('denied'));
  ok(await routine.textContent('#notifyText') === 'Turned off in Settings \u203a Notifications.', 'notifications off: Android wording (' + await routine.textContent('#notifyText') + ')');
  await routine.evaluate(() => routineNative.permission('granted'));
  await p.click('#appLinks a[data-app="routine"]'); await routine.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(400);
  ok(await routine.evaluate(() => !document.getElementById('updateRow').hidden), 'app a build older than the site: Update Available');
  posts.length = 0; await routine.click('#updateBtn'); await p.waitForTimeout(200);
  ok(from('routine', 'open').length === 1 && from('routine', 'open')[0].m.url === 'https://github.com/ossamamektane/desk/releases/tag/apps', 'Download opens the releases page');

  // Reader's Media Session reaches the app (notification, lock screen); its buttons come back through deskMedia.
  posts.length = 0;
  await reader.evaluate(() => { navigator.mediaSession.metadata = new MediaMetadata({ title: 'Chapter One' }); navigator.mediaSession.playbackState = 'playing'; });
  let pl = from('notes', 'playing'); ok(pl.length === 1 && pl[0].m.on === true && pl[0].m.title === 'Chapter One', 'playing: told once, with the title');
  await reader.evaluate(() => { navigator.mediaSession.playbackState = 'playing'; });
  ok(from('notes', 'playing').length === 1, 'same state again: not told again');
  await reader.evaluate(() => { navigator.mediaSession.playbackState = 'paused'; });
  pl = from('notes', 'playing'); ok(pl.length === 2 && pl[1].m.on === false, 'paused: told');
  ok(await reader.evaluate(() => navigator.mediaSession.playbackState) === 'paused', 'the page still reads its own state');
  const act = await reader.evaluate(() => { const got = []; navigator.mediaSession.setActionHandler('pause', () => got.push('pause')); navigator.mediaSession.setActionHandler('nexttrack', () => got.push('next')); deskMedia('pause'); deskMedia('nexttrack'); deskMedia('seekto'); return got.join(); });
  ok(act === 'pause,next', 'notification buttons call the page\'s own handlers (unknown ones do nothing): ' + act);

  // Back button: what Escape does in the app, then the first app (Routine), then (there) the app goes to the background.
  await routine.evaluate(() => { location.hash = '#tasks'; }); await p.waitForTimeout(200);
  await routine.click('#addTask2'); await p.waitForTimeout(200);
  ok(await routine.evaluate(() => (window.DeskModal && DeskModal.isOpen() || !(document.getElementById('editor')||{hidden:true}).hidden)), 'editor open');
  let back = await p.evaluate(() => consigliere.back());
  ok(back === true && await routine.evaluate(() => !(window.DeskModal && DeskModal.isOpen()) && (document.getElementById('editor')||{hidden:true}).hidden) && await p.evaluate(() => location.hash) === '#routine', 'Back: closes the editor, stays in Routine');
  back = await p.evaluate(() => consigliere.back());
  ok(back === false && await p.evaluate(() => location.hash) === '#routine', 'Back again, in Routine (the first app): false (the app goes to the background)');
  await p.evaluate(() => { location.hash = '#notes'; }); await p.waitForTimeout(300);
  back = await p.evaluate(() => consigliere.back());
  ok(back === true && await p.evaluate(() => location.hash) === '#routine', 'Back in another app: Routine');
  await p.evaluate(() => { location.hash = '#sync'; }); await p.waitForTimeout(300);
  back = await p.evaluate(() => consigliere.back());
  ok(back === true && await p.evaluate(() => location.hash) === '#routine', 'Back on Sync: the app');

  // Each app's frame has its version in the address, so a changed app loads its newest page.
  const srcs = await p.evaluate(() => CONSIGLIERE_APPS.map((a) => [a.v, document.querySelector('iframe[name="' + a.id + '"]').getAttribute('src')]));
  ok(srcs.every(([v, s]) => v > 0 && s.endsWith('?v=' + v)), 'frames load apps/ID/?v=N: ' + srcs.map((x) => x[1]).join(' '));
  ok(errors.length === 0, 'no JS errors ' + errors.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
