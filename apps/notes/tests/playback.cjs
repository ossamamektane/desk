// Playback checks: node tests/playback.cjs
// Fake GitHub and a fake worker (no device voices: the app doesn't use them; the fake one checks that): /tts returns a 3 s MP3 with word times.
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
require('./keys-env.cjs')(chromium, 'test-token'); // keys.js and the worker (with the GitHub token in it), as if entered in Desk > Sync
const WEB = path.join(__dirname, '..'); let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
if (!fs.existsSync('/tmp/tone3.mp3')) require('child_process').execSync('ffmpeg -v error -y -f lavfi -i sine=frequency=300:duration=3 -b:a 32k /tmp/tone3.mp3');
const MP3 = fs.readFileSync('/tmp/tone3.mp3');
const FAKE = () => {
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
const serve = (ctx) => ctx.route('https://notes.test/**', (r) => { const u = new URL(r.request().url()).pathname, top = u === '/look.js', f = (top ? u : u.replace(/^\/apps\/notes\//, '/')).slice(1) || 'index.html'; const fp = path.join(top ? path.join(WEB, '..', '..') : WEB, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, body: fs.readFileSync(fp), contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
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
  let ttsCalls = [], ttsFail = false, wordTimes = true;
  await ctx.route('https://worker.ossamamektane.workers.dev/**', async (r) => { const u = new URL(r.request().url()); const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'X-Words' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (u.pathname === '/tts') { const j = JSON.parse(r.request().postData()); ttsCalls.push(j);
      if (ttsFail) return r.fulfill({ status: 502, headers: H, contentType: 'application/json', body: '{"message":"AI voice is busy."}' });
      const ws = j.text.match(/[\p{L}\p{N}']+/gu) || [], step = Math.floor(2800 / Math.max(1, ws.length));
      return r.fulfill({ status: 200, headers: { ...H, 'X-Words': encodeURIComponent(JSON.stringify(wordTimes ? ws.map((w, i) => [i * step, w]) : [])) }, contentType: 'audio/mpeg', body: MP3 }); }
    r.fulfill({ status: 404, headers: H, body: '{}' }); });
  await ctx.addInitScript(FAKE);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; window.DESK_INSTANT = true; });
  const fsel = () => p.evaluate(() => { if (!fdoc) return ''; const h = fwin.CSS && fwin.CSS.highlights && fwin.CSS.highlights.get('desk-read'); if (h) { for (const r of h) return r.toString(); return ''; } return [].map.call(fdoc.querySelectorAll('mark[data-read]'), (m) => m.textContent).join(''); });
  const frameText = () => p.evaluate(() => fdoc ? fdoc.body.innerText : '');
  await p.goto('https://notes.test/apps/notes/'); await p.waitForTimeout(300);
  ok((await p.textContent('#libraryBody')).includes('No notes yet'), 'empty library');
  await p.evaluate(() => openAdd(null, false)); ok(await p.evaluate(() => document.querySelector('header').hidden), 'tab bar hidden while adding');
  ok(await p.evaluate(() => document.getElementById('addSave').disabled), 'Add disabled without text');
  const text = 'The quick brown fox jumps. It runs far away!\n\nA second paragraph starts here. And it ends here.';
  await p.fill('#docText', text); ok((await p.textContent('#addCount')).includes('18 words'), 'live word count: ' + await p.textContent('#addCount'));
  await p.click('#addSave'); await p.waitForTimeout(100);
  ok((await p.textContent('#libraryBody')).includes('The quick brown fox jumps.'), 'title from first line');
  await p.click('[data-open]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => fdoc && fdoc.querySelectorAll('p').length === 2 && fdoc.querySelectorAll('[data-s]').length === 4), 'text in the frame: 2 paragraphs, 4 sentences');
  const css = await p.evaluate(() => [document, fdoc].map((d) => [...d.querySelectorAll('link[rel=stylesheet],[style]:not(#seek):not(dialog),[class]')].map((e) => e.outerHTML.slice(0, 80)).concat([...d.querySelectorAll('style')].filter((s) => !s.textContent.includes('Desk 2005')).map((s) => s.textContent.slice(0, 80)))).flat());
  ok(!css.length, 'no CSS anywhere (page and frame), except the owner-asked slider width and the look (look.js): ' + JSON.stringify(css));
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
  ttsFail = true; await p.evaluate(async () => { aiCache.clear(); await caches.delete('notes-voice'); }); await p.click('#playBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !playing && __spoken.length === 0 && cur.s === 2 && /AI voice is busy\. Tap Play to try again\./.test(statusText) && $('playBtn').textContent === 'Play'), 'voice fails: stops, says why: ' + await p.textContent('#readLine'));
  ttsFail = false; await p.click('#playBtn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => playing && !statusText), 'Play again works and clears the message');
  await p.click('#playBtn');
  await p.screenshot({ path: '/data/notes-read.png' });
  await p.click('#backBtn'); await p.waitForTimeout(50);
  ok(await p.evaluate(() => /\d+%/.test($('libraryBody').innerText) && !document.querySelector('#libraryBody progress') && !document.querySelector('header').hidden), 'library shows how far (one %, no bar), tabs back');
  await p.screenshot({ path: '/data/notes-lib.png' });
  const callsBefore = ttsCalls.length; await p.evaluate(async () => { aiCache.clear(); const d = await fetchTTS('A second paragraph starts here. ', 'en-US-AvaMultilingualNeural'); window.__w = d.words.length; });
  ok(ttsCalls.length === callsBefore && await p.evaluate(() => __w === 5), 'heard before: comes from this device, word times kept, no request');
  // Settings: AI voices only; sync is automatic (Try Again only after a problem).
  await p.evaluate(() => showTab('settings')); await p.waitForTimeout(50); await p.screenshot({ path: '/data/notes-settings.png' });
  const names = await p.evaluate(() => [...document.querySelectorAll('#voice option')].map((o) => o.textContent).join('/'));
  ok(names.startsWith('Ava/Andrew/Emma/Brian') && !/Samantha|Premium/.test(names) && !(await p.$('#voice optgroup')), 'voice menu: AI voices only: ' + names);
  ok(await p.evaluate(() => !syncShown.bad && /^Synced just now\./.test(syncShown.text) && !$('syncText') && !$('tokenInput')), 'no Sync or token in Settings (they are in Desk); says it is up to date: ' + await p.evaluate(() => syncShown.text));
  await p.click('#testVoice'); await p.waitForTimeout(400);
  ok(ttsCalls[ttsCalls.length - 1].text === 'Hi. This is how your texts will sound.' && await p.evaluate(() => !audio.paused), 'Play Sample plays the AI voice');
  await p.selectOption('#voice', 'en-GB-SoniaNeural');
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => aiVoice() === 'en-GB-SoniaNeural' && shared.rate === 2), 'voice and speed kept after reload');
  // Speed menu element survives reading across lines.
  await p.evaluate(() => showTab('library')); await p.evaluate(() => openAdd(null, false)); await p.fill('#docText', 'One two three. Four five six.\nSeven eight nine. Ten eleven.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__sel = $('speed'); window.__play = $('playBtn'); });
  await p.click('#playBtn'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => $('speed') === window.__sel && $('playBtn') === window.__play) && ttsCalls[ttsCalls.length - 1].voice === 'en-GB-SoniaNeural', 'controls never redrawn; chosen AI voice used');
  await p.click('#playBtn'); await p.click('#backBtn');
  // Sync.
  await p.evaluate(() => showTab('settings')); await p.selectOption('#rate', '1.5'); await p.waitForTimeout(2500);
  const remote = ghFile ? JSON.parse(Buffer.from(ghFile.content, 'base64').toString()) : null;
  ok(remote && remote.docs.length >= 2 && remote.shared.rate === 1.5 && remote.shared.voice === 'en-GB-SoniaNeural' && !('worker' in remote.shared), 'library and settings synced to GitHub (the worker is Desk\'s, not in them)');
  // Another device (with older settings of its own): gets everything; Desk's worker is used.
  const c2 = await b.newContext({ viewport: { width: 390, height: 700 } }); await serve(c2);
  await c2.route('https://api.github.com/**', (r) => { const H = { 'access-control-allow-origin': '*' }; if (r.request().method() === 'GET') return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify({ sha: ghFile.sha, content: ghFile.content }) }); r.fulfill({ status: 200, headers: H, body: '{}' }); });
  await c2.addInitScript(() => { if (!localStorage.getItem('notes-shared')) localStorage.setItem('notes-shared', JSON.stringify({ rate: 1, follow: true, modifiedAt: 1 })); });
  await c2.addInitScript(FAKE); const q = await c2.newPage(); await q.goto('https://notes.test/apps/notes/'); await q.waitForTimeout(1500);
  ok((await q.textContent('#libraryBody')).includes('One two three.') && await q.evaluate(() => shared.rate === 1.5 && shared.voice === 'en-GB-SoniaNeural' && !shared.worker && Keys.worker() === 'https://worker.ossamamektane.workers.dev'), 'second device gets the library and settings');
  await c2.close();
  // A worker address kept in Notes's own settings (from before Desk had it) is dropped: the worker is Desk's only.
  const c3 = await b.newContext(); await serve(c3); await c3.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await c3.route('https://raw.githubusercontent.com/**', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '404: Not Found' }));
  await c3.addInitScript(() => { localStorage.removeItem('shell-worker'); localStorage.setItem('notes-shared', JSON.stringify({ rate: 1.25, worker: 'https://old.workers.dev', modifiedAt: 5 })); });
  const q3 = await c3.newPage(); await q3.goto('https://notes.test/apps/notes/'); await q3.waitForTimeout(300);
  ok(await q3.evaluate(() => Keys.worker() === '' && !shared.worker && shared.rate === 1.25 && !$('workerState') && aiVoice() === 'en-US-AvaMultilingualNeural'), "a worker in Notes's old settings: dropped, the settings kept");
  await c3.close();
  // A device with the old Play With Other Audio (this device's only, in prefs): moved into shared once, and it stays.
  const c4 = await b.newContext(); await serve(c4); await c4.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await c4.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('notes-prefs', JSON.stringify({ tab: 'library', mix: true })); } });
  const q4 = await c4.newPage(); await q4.goto('https://notes.test/apps/notes/'); await q4.waitForTimeout(300);
  const mixed = () => q4.evaluate(() => shared.mix === true && $('mix').checked && !('mix' in prefs) && !('mix' in JSON.parse(localStorage.getItem('notes-prefs'))) && JSON.parse(localStorage.getItem('notes-shared')).mix === true);
  const first = await mixed(); await q4.reload(); await q4.waitForTimeout(300);
  ok(first && await mixed(), 'old Play With Other Audio: moved into shared settings, still on after a reload');
  await c4.close();
  await p.evaluate(() => showTab('library'));
  // No word times from the worker (second way in): words still followed, spread over the audio.
  wordTimes = false; await p.evaluate(() => { aiCache.clear(); shared.voice = 'en-US-AvaMultilingualNeural'; });
  await p.evaluate(() => openAdd(null, false)); await p.fill('#docText', 'Alpha beta gamma delta epsilon zeta eta theta.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  await p.click('#playBtn'); await p.waitForTimeout(800); const e1 = await fsel(); await p.waitForTimeout(900); const e2 = await fsel();
  ok(e1 && e2 && e1 !== e2 && !e1.includes(' '), 'no word times: words still followed: ' + e1 + ' → ' + e2);
  await p.click('#playBtn'); await p.click('#backBtn'); wordTimes = true;
  await p.evaluate(() => showTab('settings'));
  // The worker is Desk's (keys.js): shown here, no box. A new one reaches Notes at once (sync and voices); none: sync is off.
  ok(await p.evaluate(() => !$('workerSave') && !$('workerState')), 'no redundant worker section in settings');
  const wk = await p.evaluate(() => { Keys.save('worker', 'https://other.workers.dev', true); const moved = SYNC_API === 'https://other.workers.dev/github';
    Keys.save('worker', '', true); const off = SYNC_API === '' && syncShown.text === 'Off: no worker.' && syncShown.state === 'off' && !syncShown.bad;
    Keys.save('worker', 'https://worker.ossamamektane.workers.dev', true); return { moved, off, on: SYNC_API === 'https://worker.ossamamektane.workers.dev/github' }; });
  ok(wk.moved && wk.off && wk.on, 'worker from Desk: a new one used at once, off without one, on again: ' + JSON.stringify(wk));
  ok(await p.evaluate(() => !('worker' in shared) && !$('versionText')), 'no redundant worker or version in Notes settings');
  await p.evaluate(() => showTab('library'));
  await p.evaluate(() => openAdd(null, false)); await p.fill('#docText', '- Buy milk at https://shop.example.com/milk now [3].\n2. Call mom.\n\nNext part here.'); await p.click('#addSave'); await p.click('[data-open]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => /^-\s/.test(fdoc.body.innerText.trim())), 'mark shown in the text');
  ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(700);
  const said = ttsCalls.map((c) => c.text).join(' | ');
  ok(ttsCalls.length >= 2 && !/https|\[3\]|^- |2\./.test(said) && /Buy milk/.test(said) && /Call mom/.test(said), 'marks, links and citations not spoken: ' + said.replace(/\s+/g, ' '));
  // Next line starts from the other player, already loaded (no gap); time keeps going forward.
  const times = []; for (let i = 0; i < 16; i++) { times.push(await p.evaluate(() => [players.indexOf(audio), $('elapsed').textContent, cur.s, $('remaining').textContent])); await p.waitForTimeout(400); }
  const secs = times.map((t) => { const [m, x] = t[1].split(':'); return +m * 60 + +x; });
  ok(new Set(times.map((t) => t[0])).size === 2, 'switches between the two players: ' + times.map((t) => t[0]).join(''));
  ok(secs.every((x, i) => i === 0 || x >= secs[i - 1]), 'time never jumps back: ' + secs.join(','));
  const left = times.map((t) => { const [m, x] = t[3].replace('-', '').split(':'); return +m * 60 + +x; });
  ok(left.every((x, i) => i === 0 || x <= left[i - 1]), 'time left never climbs back (a new line carries on): ' + left.join(','));
  // Forward while playing: the next sentence starts at once (already loaded), no new voice fetch for it.
  await p.evaluate(() => { if (playing) stop(); jump(0, 0); }); ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(900);
  const before = ttsCalls.length;
  const sk = await p.evaluate(async () => { next(); await new Promise((r) => setTimeout(r, 120)); return { s: sents[cur.s].text, playing, paused: audio.paused }; });
  sk.fetched = ttsCalls.slice(before).map((c) => c.text);
  ok(sk.s.startsWith('Call mom') && sk.playing && !sk.paused && !sk.fetched.some((t) => /Call mom/.test(t)), 'Forward: next sentence at once, nothing to wait for: ' + JSON.stringify(sk));
  const bk = await p.evaluate(async () => { prev(); await new Promise((r) => setTimeout(r, 120)); return { s: sents[cur.s].text, playing }; });
  ok(bk.s.startsWith('Buy milk') && bk.playing, 'Back: the sentence before (list marks skipped): ' + JSON.stringify(bk));
  await p.evaluate(() => { if (playing) stop(); });
  // A stale ended event must not start another stretch while this player is still speaking.
  await p.evaluate(() => { jump(0, 0); play(); }); await p.waitForTimeout(300);
  const stale = await p.evaluate(async () => { const before = audio, index = cur.s; audio.dispatchEvent(new Event('ended')); await new Promise(r => setTimeout(r, 120)); return {same:audio === before, index:cur.s === index, active:players.filter(p => !p.paused).length}; });
  ok(stale.same && stale.index && stale.active === 1, 'stale ended event cannot overlap speech: ' + JSON.stringify(stale));
  // A jump that needs a slow fetch silences the old stretch, including the mixed-audio retry.
  const race = await p.evaluate(async () => {
    const orig = aiGet, mix = shared.mix; shared.mix = true;
    aiGet = async ch => { await new Promise(r => setTimeout(r, 800)); return orig(ch); };
    jump(1, 1); await new Promise(r => setTimeout(r, 600));
    const during = players.filter(p => !p.paused).length;
    await new Promise(r => setTimeout(r, 500)); const after = players.filter(p => !p.paused).length;
    aiGet = orig; shared.mix = mix; stop(); return {during,after};
  });
  ok(race.during === 0 && race.after === 1, 'slow jump never replays or overlaps the old stretch: ' + JSON.stringify(race));
  // Sleep timer: End of Paragraph.
  await p.evaluate(() => jump(0, 0)); await p.selectOption('#timer', 'para'); await p.evaluate(() => { window.__st = []; const o = setStatus; setStatus = (t) => { __st.push(t); o(t); }; }); ttsCalls = []; await p.click('#playBtn'); await p.waitForTimeout(5000);
  ok(await p.evaluate(() => !playing && __st.includes('Timer ended.') && sents[cur.s].text.startsWith('Call mom')), 'timer: stops at the end of the paragraph: ' + await p.evaluate(() => JSON.stringify({ playing, s: cur.s, t: sents[cur.s] && sents[cur.s].text, timerPara, st: statusText, tv: $('timer').value })));
  ok(await p.evaluate(() => typeof $('mix').checked === 'boolean' && $('skipLinks').checked && $('skipCitations').checked), 'settings: Skip Links, Skip Citations on; Play With Other Audio there');
  ok(await p.evaluate(() => { const before = shared.modifiedAt; $('mix').click(); const r = shared.mix === true && shared.modifiedAt > before && !('mix' in prefs); $('mix').click(); return r; }), 'Play With Other Audio syncs (in shared settings)');
  await p.click('#backBtn');
  // Library: one list; Add sits in the Texts group's name row (not under the page title).
  ok(await p.evaluate(() => { closePanel(); showTab('library'); const add = $('addNoteBtn'), row = add && add.closest('tr'); return !!row && /^NOTES/.test(row.innerText.trim()) && !$('addBtn') && !/TEXTS/.test($('libraryBody').innerText) && $('libraryBody').querySelectorAll('table').length === 2 && /^FOLDERS/.test($('addFolderBtn').closest('tr').innerText.trim()) && !document.querySelector('#tab-library > table button:not([hidden])'); }), 'Library: folders, then one notes list and one Add');
  // Back to the Library stops reading and keeps the place (no Now Reading); the row's % is the player's;
  // opening it again carries on from there.
  const lib = await p.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); closePanel(); showTab('library'); const d = live().find((x) => sentences(readingText(x)).length > 3) || live()[0]; openDoc(d.id); await w(300);
    jump(Math.floor(sents.length / 2), 0); if (!playing) $('playBtn').click(); await w(300); const at = { ...cur }, time = Math.round((charIndex(cur.s, cur.c) / charIndex(sents.length, 0)) * 100); // what the times are made of
    const old = [...players]; $('backBtn').click(); await w(300); const released = players.every((x) => !old.includes(x) && x.isConnected) && old.every((x) => !x.isConnected) && players.every((x) => !x.getAttribute('src') && x.paused) && navigator.mediaSession.metadata === null; const row = [...$('libraryBody').querySelectorAll('[data-open]')].find((a) => a.dataset.open === d.id).closest('td').innerText;
    const r = { stopped: !playing && !doc, noNow: !/Now Reading/i.test($('libraryBody').innerText) && !$('nowPlay'), row: +(row.match(/(\d+)%/) || [])[1], time, media: navigator.mediaSession.playbackState, released };
    const s0 = findDoc(d.id).pos; r.saved = s0.s === at.s || s0.s === at.s + 1;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); await w(100); r.spaceIdle = !playing;
    openDoc(d.id); await w(300); r.back = !$('readPanel').hidden && cur.s === s0.s; $('backBtn').click(); await w(100); return r; });
  ok(lib.stopped && lib.noNow && lib.row && Math.abs(lib.row - lib.time) <= 1 && lib.saved && lib.spaceIdle && lib.back && lib.media === 'none' && lib.released, 'Back stops reading, lets go of the sound and the Mac/lock screen player (new players, nothing can start it after), keeps the place, one % (the player\'s), no Now Reading, opens where it was: ' + JSON.stringify(lib));
  // Mac / lock screen player: says Reading while it reads, Paused when paused,
  // and a pause from outside (the Mac's key, headphones out) pauses Notes too.
  const ms = await p.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const d = live().find((x) => sentences(readingText(x)).length > 3) || live()[0]; openDoc(d.id); await w(300);
    const mix = shared.mix; shared.mix = true; $('playBtn').click(); await w(600); const r = { playing: navigator.mediaSession.playbackState === 'playing' }; 
    audio.pause(); await w(200); r.outside = !playing && $('playBtn').textContent === 'Play' && navigator.mediaSession.playbackState === 'paused';
    $('playBtn').click(); await w(600); r.again = playing && navigator.mediaSession.playbackState === 'playing'; $('playBtn').click(); await w(100); r.paused = navigator.mediaSession.playbackState === 'paused';
    $('backBtn').click(); shared.mix = mix; await w(100); return r; });
  ok(ms.playing && ms.outside && ms.again && ms.paused, 'Mac/lock screen player follows Notes, a pause from outside pauses Notes (Play With Other Audio on too): ' + JSON.stringify(ms));
  // Leaving Notes for another Desk app while it reads keeps it reading and open; paused, it goes back to the Library.
  const lv = await p.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const d = live()[0]; openDoc(d.id); await w(300); $('playBtn').click(); await w(400);
    deskReset(); await w(100); const r = { keeps: playing && !$('readPanel').hidden }; $('playBtn').click(); await w(100); deskReset(); await w(100); r.closes = !playing && $('readPanel').hidden && !doc; return r; });
  ok(lv.keeps && lv.closes, 'leaving Notes: keeps reading if reading, else back to the Library: ' + JSON.stringify(lv));
  // Library rows: only the title link and one line (no buttons); Edit has Delete.
  await p.evaluate(() => { closePanel(); showTab('library'); });
  ok(await p.evaluate(() => [...$('libraryBody').querySelectorAll('button')].every((x) => x.id === 'addBtn' || x.id === 'addNoteBtn' || x.id === 'addFolderBtn' || x.hasAttribute('data-edit-doc') || x.hasAttribute('data-edit-folder')) && $('libraryBody').querySelectorAll('a[data-open]').length > 0 && $('libraryBody').querySelectorAll('a[data-open]').length === $('libraryBody').querySelectorAll('[data-edit-doc]').length), 'Library: each row reads from its title and has Edit on the right (no More, no Refresh)');
  const del = await p.evaluate(async () => { const id = live()[0].id; openDoc(id); const edit = !$('editBtn').hidden; $('editBtn').click();
    const shown = !$('deleteRow').hidden; $('deleteBtn').click(); await new Promise((r) => setTimeout(r, 100)); return { edit, shown, gone: !live().some((d) => d.id === id), back: !$('tab-library').hidden }; });
  ok(del.edit && del.shown && del.gone && del.back, 'own text: Edit, Delete inside Edit, back in the Library: ' + JSON.stringify(del));
  ok(await p.evaluate(() => { openAdd(null, false); const h = $('deleteRow').hidden; $('addCancel').click(); return h; }), 'new text: no Delete');
  // In Desk (with its popups, ../../modal.js): the read popup's Library button and Edit both stop the reading.
  const ROOT = path.join(WEB, '..', '..');
  await ctx.route('https://desk.test/**', (r) => { const f = new URL(r.request().url()).pathname.slice(1).replace(/(^|\/)$/, '$1index.html'), fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, body: fs.readFileSync(fp), contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
  const dp = await ctx.newPage(); dp.on('pageerror', (e) => errs.push('popup: ' + e.message)); await dp.goto('https://desk.test/apps/notes/'); await dp.waitForTimeout(500);
  const pop = await dp.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), n = Date.now();
    docs.push({ id: 'pop1', title: 'Pop', text: 'One sentence here. Another one follows. And a third one. Then a fourth. And the last.', pos: { s: 0, c: 0 }, createdAt: n, openedAt: n, updatedAt: n, posAt: n }); renderLibrary();
    const r = { popup: DeskModal.supported }; openDoc('pop1'); await w(300); $('playBtn').click(); await w(400); r.reading = playing && DeskModal.isOpen();
    const tap = [...document.querySelectorAll('[data-modal-action]')].find((x) => /^Done$/.test(x.textContent.trim())); r.bar = !!tap; if (tap) tap.click(); await w(200);
    r.libraryStops = !playing && !doc && !DeskModal.isOpen();
    openDoc('pop1'); await w(300); $('playBtn').click(); await w(400); $('editBtn').click(); await w(200); r.editStops = !playing; return r; });
  ok(pop.popup && pop.reading && pop.bar && pop.libraryStops && pop.editStops, 'in Desk\'s popup: Library and Edit stop the reading: ' + JSON.stringify(pop));
  await dp.close();
  ok(errs.length === 0, 'no JS errors ' + errs.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close(); if (fails) process.exitCode = 1;
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
