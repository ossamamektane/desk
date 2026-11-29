// Password test: node tests/password.cjs (needs playwright). The token saved locked in data.json (data branch),
// unlocked on a new device with the password alone, kept up to date between devices, and every way it can fail.
// GitHub is played here (files, the data branch, the tokens it accepts); the apps' pages are left out (blank).
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/vercel/sandbox/node_modules/playwright'); } const { chromium } = pw;
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = process.env.RH || path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/', REPO = 'ossamamektane/desk';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const type = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html';
const gh = { branch: false, files: {}, good: new Set(['tokA']), down: false, n: 0, log: [] };
const fileOf = () => gh.files['data.json'] ? JSON.parse(Buffer.from(gh.files['data.json'].content, 'base64').toString('utf8')) : null;
// The same lock, written again here with Node's own crypto: proves the page's SHA-256/PBKDF2 and the format.
function openBox(box, password) {
  const key = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), Buffer.from(box.salt, 'base64'), box.iterations, 32, 'sha256');
  const hm = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  const iv = Buffer.from(box.iv, 'base64'), data = Buffer.from(box.data, 'base64');
  if (hm(hm(key, 'mac'), Buffer.concat([iv, data])).toString('base64') !== box.mac) return null;
  const enc = hm(key, 'enc'), out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 32) { const n = Buffer.alloc(4); n.writeUInt32BE(i / 32); const b = hm(enc, Buffer.concat([iv, n])); for (let j = 0; j < 32 && i + j < data.length; j++) out[i + j] = data[i + j] ^ b[j]; }
  return out.toString('utf8');
}
async function device(b, init) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method(), auth = (q.headers().authorization || '').replace(/^Bearer /, ''), base = '/repos/' + REPO, p = u.pathname;
    const send = (s, body) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (m === 'OPTIONS') return send(204, {});
    gh.log.push(m + ' ' + p + (auth ? ' (' + auth + ')' : ''));
    if (gh.fail) return r.abort('failed');
    if (gh.down) return send(500, {});
    if (auth && !gh.good.has(auth)) return send(401, { message: 'Bad credentials' });
    if (p.startsWith(base + '/contents/')) {
      const name = decodeURIComponent(p.slice(base.length + 10)), f = gh.files[name];
      if (m === 'GET') return !gh.branch || !f ? send(404, {}) : send(200, { content: f.content, sha: f.sha });
      if (m === 'PUT') {
        if (!auth) return send(401, {});
        const body = JSON.parse(q.postData()); if (!gh.branch) return send(404, {}); if (f && body.sha !== f.sha) return send(409, {});
        gh.files[name] = { content: body.content, sha: 'sha' + (++gh.n) }; return send(f ? 200 : 201, { content: { sha: gh.files[name].sha } });
      }
    }
    if (p === base + '/branches/data') return send(gh.branch ? 200 : 404, {});
    if (p === base) return send(200, { default_branch: 'main' });
    if (p === base + '/git/ref/heads/main') return send(200, { object: { sha: 'main1' } });
    if (p === base + '/git/refs' && m === 'POST') { if (!auth) return send(401, {}); gh.branch = true; return send(201, {}); }
    send(404, {});
  });
  await ctx.route('https://ossamamektane.github.io/**', (r) => {
    const u = new URL(r.request().url()); let f = u.pathname.replace(/^\/desk\//, '');
    if (/^apps\//.test(f)) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
    if (!f || f.endsWith('/')) f += 'index.html';
    const fp = path.join(ROOT, f); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' });
    r.fulfill({ status: 200, contentType: type(f), body: fs.readFileSync(fp) });
  });
  if (init) await ctx.addInitScript((kv) => { if (!localStorage.getItem('pw-test')) { localStorage.setItem('pw-test', '1'); for (const k in kv) localStorage.setItem(k, kv[k]); } }, init);
  const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(SITE + '#apps'); await p.waitForTimeout(700);
  return { ctx, p };
}
const row = (p) => p.evaluate(() => ({ button: document.getElementById('passButton').textContent, disabled: document.getElementById('passButton').disabled, note: document.getElementById('passNote').textContent, type: document.getElementById('passInput').type, value: document.getElementById('passInput').value, token: Keys.token(), tokenBox: document.getElementById('tokenInput').value, key: Keys.lockState().key }));
async function enter(p, text) { await p.fill('#passInput', text); }
// Keys.check() looks again only when the last look was 30+ seconds ago: the page's clock moves on instead of waiting.
const later = (p, ms) => p.evaluate((ms) => { const now = Date.now; Date.now = () => now() + ms; }, ms);
async function press(p, wait = 4000) { await p.click('#passButton'); await p.waitForFunction(() => !Keys.lockState().busy, null, { timeout: wait }); await p.waitForTimeout(150); }
(async () => {
  const b = await chromium.launch(fs.existsSync('/usr/local/bin/chromium') ? { executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] } : {});
  // Device A: has the token, no password saved anywhere yet.
  const A = await device(b, { 'consigliere-github-token': 'tokA' });
  let s = await row(A.p);
  ok(s.button === 'Save' && s.disabled && s.type === 'password', 'with a token: Save (off until typed), hidden letters');
  ok(s.note === 'Optional. With one, a new device needs only the password.', 'says what it is for: ' + s.note);
  await enter(A.p, 'short'); s = await row(A.p);
  ok(s.disabled && s.note === 'At least 8 characters.', 'too short: Save off, says why');
  await enter(A.p, 'correct horse'); s = await row(A.p);
  ok(!s.disabled, 'long enough: Save on');
  await A.p.click('#passButton'); s = await row(A.p);
  ok(s.disabled && s.note === 'Saving...', 'while saving: Saving..., button off');
  await A.p.waitForFunction(() => !Keys.lockState().busy, null, { timeout: 4000 }); await A.p.waitForTimeout(150); s = await row(A.p);
  ok(s.note === 'Saved. A new device needs only this password.' && s.value === '' && s.key, 'saved: says so, box emptied, this device keeps it up to date');
  ok(gh.branch && gh.log.some((l) => l.startsWith('POST /repos/' + REPO + '/git/refs')), 'no data branch yet: made it');
  let file = fileOf(), box = file && file.token;
  ok(file && file.app === 'Desk' && box && box.kdf === 'PBKDF2-SHA256' && box.iterations === 600000 && box.cipher === 'HMAC-SHA256-CTR' && box.salt && box.iv && box.mac && box.at > 0, 'data.json: app name and the locked token (format, 600,000 rounds, when)');
  ok(!gh.files['data.json'].content.includes(Buffer.from('tokA').toString('base64').slice(0, 4)) && !JSON.stringify(file).includes('tokA'), 'the token itself is nowhere in the file');
  ok(openBox(box, 'correct horse') === 'tokA', 'Node\'s own PBKDF2 and HMAC open it with the password');
  ok(openBox(box, 'correct horsf') === null, 'and not with a wrong one');
  await A.p.reload(); await A.p.waitForTimeout(600); s = await row(A.p);
  ok(s.note === 'Saved. A new device needs only this password.' && s.button === 'Save', 'after reload: still says saved');

  // Device B: new, nothing on it.
  const B = await device(b, null);
  s = await row(B.p);
  ok(s.button === 'Unlock' && s.disabled && s.token === '', 'no token: Unlock (off until typed)');
  ok(s.note === 'Saved one on another device? Enter it here instead of the token.', 'says what to do: ' + s.note);
  await enter(B.p, 'wrong password'); await press(B.p); s = await row(B.p);
  ok(s.note === 'Wrong password.' && s.token === '' && s.value === 'wrong password', 'wrong password: says so, keeps what was typed, no token');
  await enter(B.p, 'correct horse'); s = await row(B.p); ok(s.note.indexOf('Wrong') < 0, 'typing again clears the message');
  await B.p.press('#passInput', 'Enter'); await B.p.waitForFunction(() => !Keys.lockState().busy, null, { timeout: 4000 }); await B.p.waitForTimeout(150); s = await row(B.p);
  ok(s.note === 'Unlocked. The token is on this device now.' && s.token === 'tokA' && s.tokenBox === 'tokA' && s.value === '' && s.key, 'right password (Enter): unlocked, the token is here and shown above');
  ok(s.button === 'Save', 'now Save (a token is here)');
  await B.p.reload(); await B.p.waitForTimeout(600); s = await row(B.p);
  ok(s.token === 'tokA' && s.note === 'Saved. A new device needs only this password.', 'after reload: token kept');

  // A new token entered on A reaches B by itself.
  gh.good.add('tokA2');
  await A.p.fill('#tokenInput', 'tokA2'); await A.p.click('#tokenSave'); await A.p.waitForTimeout(900);
  ok(openBox(fileOf().token, 'correct horse') === 'tokA2', 'new token on A: locked and saved by itself');
  await B.p.evaluate(() => Keys.check()); await B.p.waitForTimeout(500); s = await row(B.p);
  ok(s.token === 'tokA', 'Keys.check() right after the last look: waits (' + s.token + ')');
  await later(B.p, 31000); await B.p.evaluate(() => Keys.check()); await B.p.waitForTimeout(900); s = await row(B.p);
  ok(s.token === 'tokA2' && s.tokenBox === 'tokA2', 'B takes the newer token by itself');
  gh.good.delete('tokA');

  // Wrong token on a device with no key yet: Save says to check the token.
  const C = await device(b, { 'consigliere-github-token': 'tokBad' });
  s = await row(C.p);
  ok(s.note === 'Saved on another device. Enter it to use it here too.', 'a token typed by hand, password saved elsewhere: says to enter it here too');
  await enter(C.p, 'a new password'); await press(C.p); s = await row(C.p);
  ok(s.note === 'GitHub didn\'t accept the token. Check it above.' && openBox(fileOf().token, 'correct horse') === 'tokA2', 'bad token, new password: GitHub refuses, the file stays as it was');

  // An older token typed on D with the same password: the newer one from the file is used.
  const D = await device(b, { 'consigliere-github-token': 'tokOld', 'consigliere-token-at': '1000' });
  await enter(D.p, 'correct horse'); await press(D.p); s = await row(D.p);
  ok(s.note === 'Another device had a newer token. It\'s used here now.' && s.token === 'tokA2', 'older token here, same password: takes the newer one, says so');

  // B changes the password: A keeps its token but stops updating it until it gets the new password.
  await enter(B.p, 'another password'); await press(B.p); s = await row(B.p);
  ok(s.note === 'Saved. A new device needs only this password.' && openBox(fileOf().token, 'another password') === 'tokA2' && openBox(fileOf().token, 'correct horse') === null, 'new password from B: the file has it, the old one no longer opens it');
  await later(A.p, 31000); await A.p.evaluate(() => Keys.check()); await A.p.waitForTimeout(800); s = await row(A.p);
  ok(!s.key && s.token === 'tokA2' && s.note === 'Saved on another device. Enter it to use it here too.', 'A: keeps its token, lets go of the old key, says to enter the new one');
  await enter(A.p, 'another password'); await press(A.p); s = await row(A.p);
  ok(s.key && s.note === 'Saved. A new device needs only this password.', 'A enters it: up to date again');

  // Escape empties the box. Removing the token takes this device out (its key goes too).
  await enter(A.p, 'something'); await A.p.press('#passInput', 'Escape'); s = await row(A.p);
  ok(s.value === '' && s.note === 'Saved. A new device needs only this password.', 'Escape: box emptied, back to the note');
  await A.p.evaluate(() => Keys.save('token', '')); await A.p.waitForTimeout(200); s = await row(A.p);
  ok(s.button === 'Unlock' && !s.key && await A.p.evaluate(() => !localStorage.getItem('consigliere-token-lock')), 'token removed: Unlock again, the key is gone too');

  // Offline, GitHub down, nothing saved.
  await A.ctx.setOffline(true); await enter(A.p, 'another password'); await press(A.p); s = await row(A.p);
  ok(s.note === 'Offline. Try again when you\'re back online.' && s.token === '', 'offline: says so ' + JSON.stringify(s));
  await A.ctx.setOffline(false); gh.fail = true; await press(A.p); s = await row(A.p);
  ok(s.note === 'Couldn\'t reach GitHub. Try again later.', 'no answer from GitHub: says so');
  gh.fail = false; gh.down = true; await press(A.p); s = await row(A.p);
  ok(s.note === 'Couldn\'t reach GitHub. Try again later.', 'GitHub down: says so');
  gh.down = false; const saved = gh.files['data.json']; delete gh.files['data.json'];
  await press(A.p); s = await row(A.p);
  ok(s.note === 'None saved yet. Enter the token above.' && s.token === '', 'no password saved: says to enter the token');
  gh.files['data.json'] = saved;
  await press(A.p); s = await row(A.p);
  ok(s.note === 'Unlocked. The token is on this device now.' && s.token === 'tokA2', 'back: unlocks');
  // The plain-JavaScript PBKDF2 (no crypto.subtle: the Mac and iPhone apps' own pages) gives the same key.
  const same = await A.p.evaluate(async () => { const s = crypto.subtle; Object.defineProperty(window.crypto, 'subtle', { value: undefined, configurable: true }); localStorage.removeItem('consigliere-github-token'); Keys.save('token', ''); const t0 = Date.now(); const r = await Keys.unlock('another password'); Object.defineProperty(window.crypto, 'subtle', { value: s, configurable: true }); return { r, token: Keys.token(), ms: Date.now() - t0 }; });
  ok(same.r === 'ok' && same.token === 'tokA2', 'without crypto.subtle: the built-in PBKDF2 unlocks it too (' + same.ms + ' ms)');
  for (const d of [A, B, C, D]) ok(d.p.errors.length === 0, 'no JS errors ' + d.p.errors.join('; '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
