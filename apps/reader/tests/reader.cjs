// Reader checks: node tests/reader.cjs
// Fake GitHub, fake Notion and a fake worker (no device voices: the app doesn't use them; the fake one checks that): /tts returns a 3 s MP3 with word times.
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token'); // keys.js and a GitHub token, as if entered in Desk > Apps > Sync
const WEB = path.join(__dirname, '..'); let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
if (!fs.existsSync('/tmp/tone3.mp3')) require('child_process').execSync('ffmpeg -v error -y -f lavfi -i sine=frequency=300:duration=3 -b:a 32k /tmp/tone3.mp3');
const MP3 = fs.readFileSync('/tmp/tone3.mp3');
const FAKE = () => {
  // The worker address isn't in the code: a device that has none yet gets it here (as if typed in Settings once).
  try { if (!localStorage.getItem('reader-shared')) localStorage.setItem('reader-shared', JSON.stringify({ worker: 'https://reader.ossamamektane.workers.dev' })); } catch (e) {}
  const voices = [{ name: 'Samantha', lang: 'en-US', voiceURI: 'sam', localService: true }, { name: 'Ava (Premium)', lang: 'en-US', voiceURI: 'ava', localService: true }, { name: 'Zarvox', lang: 'en-US', voiceURI: 'z', localService: true }];
  window.__spoken = []; let cur = null, timers = [];
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  window.SpeechSynthesisUtterance = function (t) { this.text = t; this.rate = 1; };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: false, pending: false, getVoices: () => voices, addEventListener() {},
    cancel() { if (cur) { const u = cur; cur = null; clear(); this.speaking = false; u.onerror && u.onerror({ error: 'interrupted' }); } },
    speak(u) { cur = u; this.speaking = true; window.__spoken.push({ text: u.text, rate: u.rate, voice: u.voice && u.voice.name }); const step = 40 / u.rate; let t = 0;
      timers.push(setTimeout(() => u.onstart && u.onstart(), 1));
      const re = /\S+/g; let m; while ((m = re.exec(u.text))) { const i = m.index, l = m[0].length; t += step; timers.push(setTimeout(() => u.onboundary && u.onboundary({ name: 'word', charIndex: i, charLength: l }), t)); }
      timers.push(setTimeout(() => { if (cur === u) { cur = null; this.speaking = false; u.onend && u.onend({}); } }, t + step)); } } });
};
const serve = (ctx) => ctx.route('https://reader.test/**', (r) => { const f = new URL(r.request().url()).pathname.slice(1) || 'index.html'; const fp = path.join(WEB, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, body: fs.readFileSync(fp), contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 700 } }); await serve(ctx);
  let ghFile = null, puts = 0;
  await ctx.route('https://api.github.com/**', async (r) => { const m = r.request().method(); const H = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag', etag: '"' + (ghFile ? ghFile.sha : 'x') + '"' };
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (m === 'GET' && !r.request().url().includes('/contents/')) return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ default_branch: 'main', object: { sha: 'm1' } }) }); // the repository and its branches
    if (m === 'GET') return ghFile ? r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ sha: ghFile.sha, content: ghFile.content }) }) : r.fulfill({ status: 404, headers: H, body: '{}' });
    if (m === 'PUT') { const j = JSON.parse(r.request().postData()); puts++; ghFile = { sha: 's' + puts, content: j.content }; return r.fulfill({ status: 200, headers: H, body: '{}' }); }
    r.fulfill({ status: 200, headers: H, body: '{}' }); });
  const NPAGE = '0123456789abcdef0123456789abcdef'; let ntext = 'Notion line one. Still line one.', ttsCalls = [], ttsFail = false, wordTimes = true, notionDelay = 0, notionFail = false;
  await ctx.route('https://reader.ossamamektane.workers.dev/**', async (r) => { if (notionDelay && r.request().url().includes('/blocks/')) await new Promise((ok) => setTimeout(ok, notionDelay)); const u = new URL(r.request().url()); const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'X-Words' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (u.pathname === '/tts') { const j = JSON.parse(r.request().postData()); ttsCalls.push(j);
      if (ttsFail) return r.fulfill({ status: 502, headers: H, contentType: 'application/json', body: '{"message":"AI voice is busy."}' });
      const ws = j.text.match(/[\p{L}\p{N}']+/gu) || [], step = Math.floor(2800 / Math.max(1, ws.length));
      return r.fulfill({ status: 200, headers: { ...H, 'X-Words': encodeURIComponent(JSON.stringify(wordTimes ? ws.map((w, i) => [i * step, w]) : [])) }, contentType: 'audio/mpeg', body: MP3 }); }
    if (u.pathname === '/v1/search') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ results: [{ id: NPAGE, last_edited_time: 'e' + ntext.length, properties: { title: { type: 'title', title: [{ plain_text: 'My Notes' }] } } }] }) });
    if (u.pathname === '/v1/pages/' + 'a'.repeat(32)) return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ id: 'a'.repeat(32), last_edited_time: 'y', properties: { title: { type: 'title', title: [{ plain_text: 'Slow Page' }] } } }) });
    if (u.pathname === '/v1/blocks/' + 'a'.repeat(32) + '/children') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ results: [{ id: 'c1', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Slow page text.' }] }, has_children: false }], has_more: false }) });
    if (notionFail && u.pathname.startsWith('/v1/pages/')) return r.fulfill({ status: 502, headers: H, contentType: 'application/json', body: '{"message":"Notion is down."}' });
    if (u.pathname === '/v1/pages/' + NPAGE) return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ id: NPAGE, last_edited_time: 'e' + ntext.length, properties: { title: { type: 'title', title: [{ plain_text: 'My Notes' }] } } }) });
    if (u.pathname === '/v1/blocks/' + NPAGE + '/children') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ results: [{ id: 'b1', type: 'heading_1', heading_1: { rich_text: [{ plain_text: 'Title Here' }] }, has_children: false }, { id: 'b2', type: 'paragraph', paragraph: { rich_text: [{ plain_text: ntext }] }, has_children: true }], has_more: false }) });
    if (u.pathname === '/v1/blocks/b2/children') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ results: [{ id: 'b3', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'Nested bullet' }] }, has_children: false }], has_more: false }) });
    r.fulfill({ status: 404, headers: H, body: '{}' }); });
  await ctx.addInitScript(FAKE);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  const fsel = () => p.evaluate(() => fdoc ? fdoc.getSelection().toString() : '');
  const frameText = () => p.evaluate(() => fdoc ? fdoc.body.innerText : '');
  await p.goto('https://reader.test/'); await p.waitForTimeout(300);
  ok((await p.textContent('#libraryBody')).includes('No texts yet'), 'empty library');
  await p.click('#addBtn'); ok(await p.evaluate(() => document.querySelector('header').hidden), 'tab bar hidden while adding');
  ok(await p.evaluate(() => document.getElementById('addSave').disabled), 'Add disabled without text');
  const text = 'The quick brown fox jumps. It runs far away!\n\nA second paragraph starts here. And it ends here.';
  await p.fill('#docText', text); ok((await p.textContent('#addCount')).includes('18 words'), 'live word count: ' + await p.textContent('#addCount'));
  await p.click('#addSave'); await p.waitForTimeout(100);
  ok((await p.textContent('#libraryBody')).includes('The quick brown fox jumps.'), 'title from first line');
  await p.click('[data-open]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => fdoc && fdoc.querySelectorAll('p').length === 2 && fdoc.querySelectorAll('[data-s]').length === 4), 'text in the frame: 2 paragraphs, 4 sentences');
  ok(await p.evaluate(() => [document, fdoc].every((d) => !d.querySelector('style,link[rel=stylesheet],[style],[class]'))), 'no CSS anywhere (page and frame)');
  ok(await p.evaluate(() => { const f = $('textFrame'); return +f.height >= 160 && Math.abs(f.getBoundingClientRect().bottom - innerHeight) < 12; }), 'frame fills the rest of the screen: ' + await p.evaluate(() => $('textFrame').height));
  ok(await p.evaluate(() => $('elapsed').textContent === '0:00' && /^-0:0\d$/.test($('remaining').textContent) && $('seek').max === '3'), 'time and position bar: ' + await p.evaluate(() => $('elapsed').textContent + ' ' + $('remaining').textContent));
  // AI voice (default): asks the worker, follows word by word.
  await p.click('#playBtn'); await p.waitForTimeout(700);
  const a1 = await fsel(); await p.waitForTimeout(900); const a2 = await fsel();
  ok(ttsCalls.length >= 1 && ttsCalls[0].voice === 'en-US-AvaMultilingualNeural' && ttsCalls[0].text === 'The quick brown fox jumps. ' && ttsCalls[1].text === 'It runs far away!', 'AI voice: first sentence alone (quick start), the rest of the line next, with Ava');
  ok(a1 && a2 && a1 !== a2 && !a1.includes(' '), 'AI voice: word selected and moving: ' + a1 + ' → ' + a2);
  ok((await p.textContent('#playBtn')) === 'Pause' && await p.evaluate(() => __spoken.length === 0), 'Pause shown, device voice never used');
  ok(ttsCalls.length >= 2 && ttsCalls[1].text.startsWith('It runs'), 'next stretch fetched ahead');
  await p.click('#playBtn'); await p.waitForTimeout(50);
  const at = await p.evaluate(() => ({ ...cur, t: audio.currentTime })); await p.waitForTimeout(300);
  ok(await p.evaluate((a) => cur.s === a.s && cur.c === a.c && !playing && audio.paused, at), 'pause holds the word');
  const calls = ttsCalls.length; await p.click('#playBtn'); await p.waitForTimeout(150);
  ok(await p.evaluate((a) => !audio.paused && audio.currentTime >= a.t, at) && ttsCalls.length === calls, 'resume carries on mid-line (no new request)');
  await p.selectOption('#speed', '2'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => audio.playbackRate === 2 && shared.rate === 2 && playing) && ttsCalls.length === calls, 'speed applies at once, no reload');
  await p.waitForFunction(() => cur.s === 4 && $('playBtn').textContent === 'Play', null, { timeout: 15000 }).catch(() => {});
  ok((await p.textContent('#playBtn')) === 'Play' && await p.evaluate(() => cur.s === 4), 'reads both lines, then Play (starts over)');
  // Seek bar and tapping a word.
  await p.evaluate(() => { const s = $('seek'); s.value = '2'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); });
  ok(await p.evaluate(() => cur.s === 2 && cur.c === 0 && !playing), 'position bar jumps to a sentence');
  const box = await p.evaluate(() => { const sp = fdoc.getElementById('s1'), r = fdoc.createRange(); r.setStart(sp.firstChild, 3); r.setEnd(sp.firstChild, 4); const b = r.getBoundingClientRect(), f = $('textFrame').getBoundingClientRect(); return { x: f.x + b.x + 2, y: f.y + b.y + b.height / 2 }; });
  await p.mouse.click(box.x, box.y); await p.waitForTimeout(50);
  ok(await p.evaluate(() => cur.s === 1 && cur.c === 3), 'tap a word in the text: jumps there (' + await p.evaluate(() => cur.s + ':' + cur.c) + ')');
  await p.evaluate(() => { cur = { s: 1, c: 5 }; });
  await p.click('#prevBtn'); const p1 = await p.evaluate(() => cur.s + ':' + cur.c);
  await p.click('#prevBtn'); const p2 = await p.evaluate(() => cur.s + ':' + cur.c);
  await p.click('#nextBtn'); await p.click('#nextBtn'); const p3 = await p.evaluate(() => cur.s);
  ok(p1 === '1:0' && p2 === '0:0' && p3 === 2, 'Back: start of sentence, then the one before; Forward: next (' + [p1, p2, p3] + ')');
  // Voice fails: stops at the place and says why; Play tries again.
  ttsFail = true; await p.evaluate(async () => { aiCache.clear(); await caches.delete('reader-voice'); }); await p.click('#playBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !playing && __spoken.length === 0 && cur.s === 2 && /AI voice is busy\. Tap Play to try again\./.test(statusText) && $('playBtn').textContent === 'Play'), 'voice fails: stops, says why: ' + await p.textContent('#readLine'));
  ttsFail = false; await p.click('#playBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => playing && !statusText), 'Play again works and clears the message');
  await p.click('#playBtn');
  await p.screenshot({ path: '/data/reader-read.png' });
  await p.click('#backBtn'); await p.waitForTimeout(50);
  ok(await p.evaluate(() => !!document.querySelector('#libraryBody progress')) && !(await p.evaluate(() => document.querySelector('header').hidden)), 'library shows progress, tabs back');
  await p.screenshot({ path: '/data/reader-lib.png' });
  const callsBefore = ttsCalls.length; await p.evaluate(async () => { aiCache.clear(); const d = await fetchTTS('A second paragraph starts here. ', 'en-US-AvaMultilingualNeural'); window.__w = d.words.length; });
  ok(ttsCalls.length === callsBefore && await p.evaluate(() => __w === 5), 'heard before: comes from this device, word times kept, no request');
  // Settings: AI voices only; sync is automatic (Try Again only after a problem).
  await p.evaluate(() => showTab('settings')); await p.waitForTimeout(50); await p.screenshot({ path: '/data/reader-settings.png' });
  const names = await p.evaluate(() => [...document.querySelectorAll('#voice option')].map((o) => o.textContent).join('/'));
  ok(names.startsWith('Ava/Andrew/Emma/Brian') && !/Samantha|Premium/.test(names) && !(await p.$('#voice optgroup')), 'voice menu: AI voices only: ' + names);
  ok(await p.evaluate(() => !syncShown.bad && /^Synced just now\./.test(syncShown.text) && !$('syncText') && !$('tokenInput')), 'no Sync or token in Settings (they are in Desk); says it is up to date: ' + await p.evaluate(() => syncShown.text));
  await p.click('#testVoice'); await p.waitForTimeout(400);
  ok(ttsCalls[ttsCalls.length - 1].text === 'Hi. This is how your texts will sound.' && await p.evaluate(() => !audio.paused), 'Play Sample plays the AI voice');
  await p.selectOption('#voice', 'en-GB-SoniaNeural');
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => aiVoice() === 'en-GB-SoniaNeural' && shared.rate === 2), 'voice and speed kept after reload');
  // Speed menu element survives reading across lines.
  await p.evaluate(() => showTab('library')); await p.click('#addBtn'); await p.fill('#docText', 'One two three. Four five six.\nSeven eight nine. Ten eleven.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__sel = $('speed'); window.__play = $('playBtn'); });
  await p.click('#playBtn'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => $('speed') === window.__sel && $('playBtn') === window.__play) && ttsCalls[ttsCalls.length - 1].voice === 'en-GB-SoniaNeural', 'controls never redrawn; chosen AI voice used');
  await p.click('#playBtn'); await p.click('#backBtn');
  // Sync.
  await p.evaluate(() => showTab('settings')); await p.selectOption('#rate', '1.5'); await p.waitForTimeout(2500);
  const remote = ghFile ? JSON.parse(Buffer.from(ghFile.content, 'base64').toString()) : null;
  ok(remote && remote.docs.length >= 2 && remote.shared.rate === 1.5 && remote.shared.voice === 'en-GB-SoniaNeural' && remote.shared.worker === 'https://reader.ossamamektane.workers.dev' && !('notionProxy' in remote.shared), 'library and settings synced to GitHub');
  // Another device (with old version 3 settings): gets everything.
  const c2 = await b.newContext({ viewport: { width: 390, height: 700 } }); await serve(c2);
  await c2.route('https://api.github.com/**', (r) => { const H = { 'access-control-allow-origin': '*' }; if (r.request().method() === 'GET') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ sha: ghFile.sha, content: ghFile.content }) }); r.fulfill({ status: 200, headers: H, body: '{}' }); });
  await c2.addInitScript(() => { if (!localStorage.getItem('reader-shared')) localStorage.setItem('reader-shared', JSON.stringify({ rate: 1, follow: true, notionProxy: 'https://old.workers.dev', modifiedAt: 1 })); });
  await c2.addInitScript(FAKE); const q = await c2.newPage(); await q.goto('https://reader.test/'); await q.waitForTimeout(1500);
  ok((await q.textContent('#libraryBody')).includes('One two three.') && await q.evaluate(() => shared.rate === 1.5 && shared.voice === 'en-GB-SoniaNeural' && shared.worker === 'https://reader.ossamamektane.workers.dev' && !shared.notionProxy), 'second device gets the library and settings');
  await c2.close();
  const c3 = await b.newContext(); await serve(c3); await c3.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await c3.addInitScript(() => localStorage.setItem('reader-shared', JSON.stringify({ rate: 1.25, notionProxy: 'https://old.workers.dev', modifiedAt: 5 })));
  const q3 = await c3.newPage(); await q3.goto('https://reader.test/'); await q3.waitForTimeout(300);
  ok(await q3.evaluate(() => shared.worker === 'https://old.workers.dev' && $('notionProxy').value === 'https://old.workers.dev' && aiVoice() === 'en-US-AvaMultilingualNeural'), 'version 3 worker address carried over');
  await c3.close();
  // A device with the old Play With Other Audio (this device's only, in prefs): moved into shared once, and it stays.
  const c4 = await b.newContext(); await serve(c4); await c4.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await c4.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('reader-prefs', JSON.stringify({ tab: 'library', mix: true })); } });
  const q4 = await c4.newPage(); await q4.goto('https://reader.test/'); await q4.waitForTimeout(300);
  const mixed = () => q4.evaluate(() => shared.mix === true && $('mix').checked && !('mix' in prefs) && !('mix' in JSON.parse(localStorage.getItem('reader-prefs'))) && JSON.parse(localStorage.getItem('reader-shared')).mix === true);
  const first = await mixed(); await q4.reload(); await q4.waitForTimeout(300);
  ok(first && await mixed(), 'old Play With Other Audio: moved into shared settings, still on after a reload');
  await c4.close();
  // Notion: pages show in the Library by themselves; tap one to read it.
  await p.evaluate(() => showTab('library')); await p.waitForTimeout(300);
  ok(await p.evaluate(() => /NOTION[\s\S]*My Notes/.test($('libraryBody').innerText)), 'Notion pages listed in the Library, no link needed');
  await p.click('[data-notion]'); await p.waitForTimeout(700);
  ok(/Title Here[\s\S]*Notion line one[\s\S]*Nested bullet/.test(await frameText()), 'Notion page text in reading order');
  await p.click('#backBtn'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => { const t = $('libraryBody').innerText, n = t.indexOf('NOTION'); return n > 0 && [...document.querySelectorAll('#libraryBody [data-open]')].every((a) => !/My Notes/.test(a.textContent)) && /My Notes[\s\S]*words/.test(t.slice(n)) && /NOTION \(1\)/.test(t); }), 'read Notion page stays in the Notion section (not with your texts), with its words');
  ntext = 'Changed in Notion.'; await p.click('[data-notion]'); await p.waitForTimeout(800);
  ok(/Changed in Notion\./.test(await frameText()), 'opening again loads the updated Notion page');
  await p.click('#backBtn');
  // Slow Notion: a page opens at once with Loading..., then fills in. Failing first load: says why, nothing left behind.
  const SLOW = 'a'.repeat(32), BAD = 'b'.repeat(32);
  await p.evaluate(([a, b]) => { notionPages.push({ id: a, title: 'Slow Page', edited: '' }, { id: b, title: 'Broken Page', edited: '' }); renderLibrary(); }, [SLOW, BAD]);
  notionDelay = 1500; await p.click('[data-notion="' + SLOW + '"]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !$('readPanel').hidden && /Loading/.test(fdoc.body.innerText) && $('readTitle').textContent === 'Slow Page'), 'opens at once: title and Loading...');
  await p.waitForTimeout(2500); ok(/Slow page text\./.test(await frameText()), 'then the text fills in');
  await p.click('#backBtn'); notionDelay = 0; notionFail = true;
  await p.click('[data-notion="' + BAD + '"]'); await p.waitForTimeout(800);
  ok(await p.evaluate((b) => /Couldn't load this page/.test(fdoc.body.innerText) && statusText === 'Notion is down.' && !docs.some((d) => d.notion === b), BAD), "failed first load: says why, nothing added: " + await p.textContent('#readLine') + ' / ' + await frameText());
  notionFail = false; await p.click('#backBtn');
  // No word times from the worker (second way in): words still followed, spread over the audio.
  wordTimes = false; await p.evaluate(() => { aiCache.clear(); shared.voice = 'en-US-AvaMultilingualNeural'; });
  await p.click('#addBtn'); await p.fill('#docText', 'Alpha beta gamma delta epsilon zeta eta theta.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  await p.click('#playBtn'); await p.waitForTimeout(800); const e1 = await fsel(); await p.waitForTimeout(900); const e2 = await fsel();
  ok(e1 && e2 && e1 !== e2 && !e1.includes(' '), 'no word times: words still followed: ' + e1 + ' → ' + e2);
  await p.click('#playBtn'); await p.click('#backBtn'); wordTimes = true;
  // Worker unreachable: says so in plain words.
  await p.route('https://reader.ossamamektane.workers.dev/v1/**', (r) => r.abort());
  await p.evaluate(() => loadNotionPages(true)); await p.waitForTimeout(400);
  ok(/Can't reach the worker/.test(await p.textContent('#libraryBody')), 'worker unreachable: clear message');
  await p.unroute('https://reader.ossamamektane.workers.dev/v1/**');
  await p.evaluate(() => showTab('settings'));
  // Keys: typing changes nothing until Save; Escape puts the saved one back.
  const was = await p.evaluate(() => shared.worker);
  await p.fill('#notionProxy', 'typo.workers.dev');
  ok(await p.evaluate((w) => shared.worker === w && !$('workerSave').disabled && /Not saved/.test($('notionState').textContent), was), 'worker: typing changes nothing, Save lights up: ' + await p.textContent('#notionState'));
  await p.press('#notionProxy', 'Escape');
  ok(await p.evaluate((w) => $('notionProxy').value === w && $('workerSave').disabled, was), 'worker: Escape puts the saved one back');
  await p.fill('#notionProxy', 'reader.ossamamektane.workers.dev/'); await p.click('#workerSave');
  ok(await p.evaluate(() => $('workerSave').disabled && /^Using reader\.ossamamektane\.workers\.dev\./.test($('notionState').textContent)), 'worker: Save uses it and says so: ' + await p.textContent('#notionState'));
  // The GitHub token is Desk's (keys.js): removed there, sync is off here at once; back, it's on again.
  const tk = await p.evaluate(() => { Keys.save('token', ''); const off = SYNC_TOKEN === '' && syncShown.text === 'Off: no GitHub token.' && syncShown.state === 'off' && !syncShown.bad;
    Keys.save('token', 'test-token'); return { off, on: SYNC_TOKEN === 'test-token' }; });
  ok(tk.off && tk.on, 'GitHub token from Desk: off without it, on with it: ' + JSON.stringify(tk));
  ok(await p.evaluate(() => shared.worker === 'https://reader.ossamamektane.workers.dev' && $('versionText').textContent === 'Reader ' + /app\.js\?v=(\d+)/.exec(document.documentElement.innerHTML)[1]), 'address tidied; version shown');
  // Notion lists keep their marks (shown, not spoken); links and citations aren't read.
  const nt = await p.evaluate(async () => { const real = window.notion; window.notion = async (path) => path.startsWith('blocks/P/') ? { results: [
      { id: 'a', type: 'bulleted_list_item', bulleted_list_item: { rich_text: [{ plain_text: 'Milk' }] }, has_children: true },
      { id: 'b', type: 'numbered_list_item', numbered_list_item: { rich_text: [{ plain_text: 'First' }] } },
      { id: 'c', type: 'numbered_list_item', numbered_list_item: { rich_text: [{ plain_text: 'Second' }] } },
      { id: 'd', type: 'to_do', to_do: { rich_text: [{ plain_text: 'Pay' }], checked: true } }] } : path.startsWith('blocks/a/') ? { results: [{ id: 'e', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Oat' }] } }] } : { results: [] };
    const lines = await notionText('P', 0); window.notion = real; return lines.map((l) => l.t).join('|'); });
  ok(nt === '• Milk|    Oat|1. First|2. Second|[x] Pay', 'Notion lists keep their marks and indents: ' + nt);
  // Notion looks: heading, bold + link, divider, callout; drawn with tags, highlight and taps still find the words.
  const lk = await p.evaluate(async () => { const real = window.notion; window.notion = async (path) => path.startsWith('blocks/Q/') ? { results: [
      { id: 'h', type: 'heading_1', heading_1: { rich_text: [{ plain_text: 'Big Title' }] } },
      { id: 'p', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Say ' }, { plain_text: 'this', annotations: { bold: true } }, { plain_text: ' and ' }, { plain_text: 'that', href: 'https://a.b/', annotations: { italic: true } }, { plain_text: '. Next one.' }] } },
      { id: 'x', type: 'divider', divider: {} },
      { id: 'c', type: 'callout', callout: { rich_text: [{ plain_text: 'Note here.' }] } }] } : { results: [] };
    const lines = await notionText('Q', 0); window.notion = real;
    const text = lines.map((l) => l.t).join('\n'), fmt = lines.map((l) => l.f || 0);
    notionCopy.Q = { title: 'Looks', text, fmt, edited: 'x' };
    const d = { id: 'look', title: 'Looks', text, notion: 'Q', edited: 'x', pos: { s: 1, c: 4 }, createdAt: 1, openedAt: 1, updatedAt: 1, posAt: 1 }; docs.push(d);
    document.activeElement.blur(); doc = d; openPanel('readPanel'); showText(); await new Promise((ok) => setTimeout(ok, 400));
    const b = fdoc.body; highlight(1, 4, false);
    return { h1: !!b.querySelector('h1') && b.querySelector('h1').textContent, bold: b.querySelector('b') && b.querySelector('b').textContent, link: b.querySelector('a i') ? b.querySelector('a').getAttribute('href') : '', hr: !!b.querySelector('hr'), box: !!b.querySelector('table[bgcolor] td span'), sel: fdoc.getSelection().toString(), nlink: !$('notionLink') && $('editBtn').hidden, spoken: sents.filter((x) => !x.mute).map((x) => x.text.trim()).join('|') };
  });
  ok(lk.h1 === 'Big Title' && lk.bold === 'this' && lk.link === 'https://a.b/' && lk.hr && lk.box && lk.sel === 'this' && lk.nlink && lk.spoken === 'Big Title|Say this and that.|Next one.|Note here.', 'Notion looks kept (heading, bold, link, divider, callout), highlight finds the word: ' + JSON.stringify(lk));
  await p.evaluate(() => { docs = docs.filter((d) => d.id !== 'look'); doc = null; closePanel(); });
  await p.evaluate(() => showTab('library'));
  await p.click('#addBtn'); await p.fill('#docText', '- Buy milk at https://shop.example.com/milk now [3].\n2. Call mom.\n\nNext part here.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => /^-\s/.test(fdoc.body.innerText.trim())), 'mark shown in the text');
  ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(700);
  const said = ttsCalls.map((c) => c.text).join(' | ');
  ok(ttsCalls.length >= 2 && !/https|\[3\]|^- |2\./.test(said) && /Buy milk/.test(said) && /Call mom/.test(said), 'marks, links and citations not spoken: ' + said.replace(/\s+/g, ' '));
  // Next line starts from the other player, already loaded (no gap); time keeps going forward.
  const times = []; for (let i = 0; i < 16; i++) { times.push(await p.evaluate(() => [players.indexOf(audio), $('elapsed').textContent, cur.s])); await p.waitForTimeout(400); }
  const secs = times.map((t) => { const [m, x] = t[1].split(':'); return +m * 60 + +x; });
  ok(new Set(times.map((t) => t[0])).size === 2, 'switches between the two players: ' + times.map((t) => t[0]).join(''));
  ok(secs.every((x, i) => i === 0 || x >= secs[i - 1]), 'time never jumps back: ' + secs.join(','));
  // Forward while playing: the next sentence starts at once (already loaded), no new voice fetch for it.
  await p.evaluate(() => { if (playing) stop(); jump(0, 0); }); ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(900);
  const before = ttsCalls.length;
  const sk = await p.evaluate(async () => { next(); await new Promise((r) => setTimeout(r, 120)); return { s: sents[cur.s].text, playing, paused: audio.paused }; });
  sk.fetched = ttsCalls.slice(before).map((c) => c.text);
  ok(sk.s.startsWith('Call mom') && sk.playing && !sk.paused && !sk.fetched.some((t) => /Call mom/.test(t)), 'Forward: next sentence at once, nothing to wait for: ' + JSON.stringify(sk));
  const bk = await p.evaluate(async () => { prev(); await new Promise((r) => setTimeout(r, 120)); return { s: sents[cur.s].text, playing }; });
  ok(bk.s.startsWith('Buy milk') && bk.playing, 'Back: the sentence before (list marks skipped): ' + JSON.stringify(bk));
  await p.evaluate(() => { if (playing) stop(); });
  // Sleep timer: End of Paragraph.
  await p.evaluate(() => jump(0, 0)); await p.selectOption('#timer', 'para'); await p.evaluate(() => { window.__st = []; const o = setStatus; setStatus = (t) => { __st.push(t); o(t); }; }); ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(5000);
  ok(await p.evaluate(() => !playing && __st.includes('Timer ended.') && sents[cur.s].text.startsWith('Call mom')), 'timer: stops at the end of the paragraph: ' + await p.evaluate(() => JSON.stringify({ playing, s: cur.s, t: sents[cur.s] && sents[cur.s].text, timerPara, st: statusText, tv: $('timer').value })));
  ok(await p.evaluate(() => typeof $('mix').checked === 'boolean' && $('skipLinks').checked && $('skipCitations').checked), 'settings: Skip Links, Skip Citations on; Play With Other Audio there');
  ok(await p.evaluate(() => { const before = shared.modifiedAt; $('mix').click(); const r = shared.mix === true && shared.modifiedAt > before && !('mix' in prefs); $('mix').click(); return r; }), 'Play With Other Audio syncs (in shared settings)');
  await p.click('#backBtn');
  // Library: one list; Add sits in the Texts group's name row (not under the page title, where it read as Now Reading's).
  ok(await p.evaluate(() => { closePanel(); showTab('library'); const add = $('addBtn'), row = add && add.closest('tr'); return !!row && /^TEXTS/.test(row.innerText.trim()) && $('libraryBody').querySelectorAll('table').length === 1 && !document.querySelector('#tab-library > table button'); }), 'Library: one list, Add on the Texts row');
  // Now Reading: Back keeps the text playing; the Library shows it on top; its title goes back to it.
  const nr = await p.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); closePanel(); showTab('library'); const d = live().find((x) => !x.notion); openDoc(d.id); await w(300); jump(0, 0); if (!playing) $('playBtn').click(); await w(300); $('backBtn').click(); await w(300);
    const link = document.querySelector('[data-resume]'), r = { playing, label: $('nowPlay') && $('nowPlay').textContent, line: $('nowLine') && $('nowLine').textContent, title: !!link && link.textContent === d.title, bold: /Now Reading · /.test($('libraryBody').innerText) };
    $('nowPlay').click(); await w(100); r.paused = !playing && $('nowPlay').textContent === 'Play' && /^Paused/.test($('nowLine').textContent);
    document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); await w(100); r.space = playing; document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); await w(100); r.space = r.space && !playing;
    link.click(); await w(300); r.back = !$('readPanel').hidden && doc.id === d.id; $('backBtn').click(); await w(100); return r; });
  ok(nr.playing && nr.label === 'Pause' && /^Reading/.test(nr.line) && nr.title && nr.bold && nr.paused && nr.space && nr.back, 'Now Reading: Back keeps playing, shown on top of the Library, Play/Pause there, title goes back: ' + JSON.stringify(nr));
  // Library rows: only the title link and one line (no buttons); Edit has Delete; Notion pages link to Notion under the title.
  await p.evaluate(() => { closePanel(); showTab('library'); });
  ok(await p.evaluate(() => [...$('libraryBody').querySelectorAll('button')].every((x) => x.id === 'nowPlay' || x.id === 'addBtn') && $('libraryBody').querySelectorAll('a[data-open]').length > 0), 'Library: rows without buttons (no More, no Refresh)');
  const del = await p.evaluate(async () => { const id = live().find((d) => !d.notion).id; openDoc(id); const edit = !$('editBtn').hidden; $('editBtn').click();
    const shown = !$('deleteRow').hidden; $('deleteBtn').click(); await new Promise((r) => setTimeout(r, 100)); return { edit, shown, gone: !live().some((d) => d.id === id), back: !$('tab-library').hidden }; });
  ok(del.edit && del.shown && del.gone && del.back, 'own text: Edit, Delete inside Edit, back in the Library: ' + JSON.stringify(del));
  ok(await p.evaluate(() => { $('addBtn').click(); const h = $('deleteRow').hidden; $('addCancel').click(); return h; }), 'new text: no Delete');
  ok(errs.length === 0, 'no JS errors ' + errs.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
