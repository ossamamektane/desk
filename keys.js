// Desk's keys, in one place for Desk and every app (each app loads ../../keys.js first).
// - The GitHub token: entered once per device in Desk > Apps > Sync. It's never in the code. It can't sync like
//   the rest (it's what syncs), but with a password (same place) it's saved locked in Desk's own data file, so a
//   new device needs only the password (see Password below).
// - The repository the apps save their data in (owner/name): read from the site's address
//   (OWNER.github.io/NAME/ = OWNER/NAME; the Mac, iPhone and Android apps tell it in ROUTINE_APP.site). Where there's no
//   site address (older Mac and iPhone apps), it's found with the token: the repository the token can save to
//   (the one named like Desk if there are several). Nothing to type.
// Keys.onChange(fn) runs fn when a key changes, also when it was changed in another frame or tab.
(function () {
  "use strict";
  var NAMES = { token: "consigliere-github-token", repo: "consigliere-github-repo", lock: "consigliere-token-lock", at: "consigliere-token-at" }, listeners = [];
  // keys.js sits at the site's root, so its folder is the site.
  var me = document.currentScript && document.currentScript.src, root = new URL("./", me || location.href);
  // The Android app gives every page DeskAndroid. Here it's made to look like the Mac and iPhone apps
  // (ROUTINE_APP, and messages to window.webkit.messageHandlers.routine), so no app needs anything of its own for it.
  if (window.DeskAndroid && !(window.webkit && window.webkit.messageHandlers)) android();
  function stored(name) { try { return (localStorage.getItem(NAMES[name]) || "").trim(); } catch (e) { return ""; } }
  // https://OWNER.github.io/NAME/ -> OWNER/NAME; https://OWNER.github.io/ -> OWNER/OWNER.github.io.
  function repoOf(url) {
    try {
      var u = new URL(url), m = /^([^.]+)\.github\.io$/i.exec(u.hostname); if (!m) return "";
      var name = u.pathname.split("/").filter(Boolean)[0];
      return m[1] + "/" + (name || m[1] + ".github.io");
    } catch (e) { return ""; }
  }
  var app = window.ROUTINE_APP || {}, fromSite = repoOf(root.href) || (app.site ? repoOf(app.site) : "");
  function repo() { return fromSite || stored("repo"); }
  // Finding the repository with the token (only the top page does it; it tells the apps' frames).
  // problem: "" | "finding" | "token" (wrong or expired) | "none" (it can't save to any repository) | "offline" | "server".
  var problem = "", finding = false;
  function find() {
    if (fromSite || window.parent !== window || finding) return;
    var t = stored("token"); if (!t) { problem = ""; return; }
    if (stored("repo")) return;
    if (!navigator.onLine) { problem = "offline"; changed(); return; }
    finding = true; problem = "finding"; changed();
    // Named like the app (Desk), or its first name until the repository is renamed (README: Names).
    var names = [((document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || "").toLowerCase(), "consigliere"];
    fetch("https://api.github.com/user/repos?per_page=100&sort=pushed", { cache: "no-store", headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + t } })
      .then(function (r) { if (r.status === 401) throw new Error("token"); if (!r.ok) throw new Error("server"); return r.json(); })
      .then(function (list) {
        var can = (list || []).filter(function (x) { return x && x.permissions && x.permissions.push; });
        var named = function (n) { return can.filter(function (x) { return x.name.toLowerCase() === n; })[0]; };
        var pick = named(names[0]) || named(names[1]) || (can.length === 1 ? can[0] : can.filter(function (x) { return x.has_pages; })[0]);
        if (!pick) throw new Error("none");
        finding = false; problem = ""; save("repo", pick.full_name);
      })
      .catch(function (e) { finding = false; problem = /^(token|none)$/.test(e.message) ? e.message : navigator.onLine ? "server" : "offline"; changed(); });
  }
  addEventListener("online", find);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && problem && problem !== "finding") find(); });
  // The site's address for a repository: OWNER.github.io/NAME/, or OWNER.github.io/ for the repository named that.
  function site() {
    var r = repo().split("/"); if (r.length !== 2) return app.site || "";
    return r[1].toLowerCase() === r[0].toLowerCase() + ".github.io" ? "https://" + r[1].toLowerCase() + "/" : "https://" + r[0].toLowerCase() + ".github.io/" + r[1] + "/";
  }
  function changed() { for (var i = 0; i < listeners.length; i++) try { listeners[i](); } catch (e) {} }
  // Saves a key (empty = remove it). The Mac and iPhone apps keep one copy of the storage per frame, so the
  // apps' frames get the new value too, and a message tells them to use it.
  // fromLock: the token came from the password's file (it keeps the time it was entered there).
  function save(name, value, fromLock) {
    value = String(value || "").trim();
    var put = function (ls) { if (value) ls.setItem(NAMES[name], value); else ls.removeItem(NAMES[name]); };
    // A token entered here is the newest. Removing it takes this device out: its key to the password goes too.
    if (name === "token" && !fromLock) { keep("at", value ? String(Date.now()) : ""); if (!value) keep("lock", ""); }
    // A new token may reach another repository: found again.
    if (name === "token" && !fromSite) { try { localStorage.removeItem(NAMES.repo); } catch (e) {} for (var j = 0; j < window.frames.length; j++) try { window.frames[j].localStorage.removeItem(NAMES.repo); } catch (e) {} }
    try { put(localStorage); } catch (e) {}
    for (var i = 0; i < window.frames.length; i++) {
      try { if (window.frames[i].localStorage !== localStorage) put(window.frames[i].localStorage); } catch (e) {}
      try { window.frames[i].postMessage({ consigliere: "keys" }, "*"); } catch (e) {}
    }
    changed();
    if (name === "token") find();
    if (!fromLock && value) syncLock(true);
  }
  // Keys only this page uses (not copied into the apps' frames).
  function keep(name, value) { try { if (value) localStorage.setItem(NAMES[name], value); else localStorage.removeItem(NAMES[name]); } catch (e) {} }
  addEventListener("storage", function (e) { if (e.key === NAMES.token || e.key === NAMES.repo || e.key === NAMES.lock || e.key === null) changed(); });
  addEventListener("message", function (e) { if (e.source === window.parent && e.source !== window && e.data && e.data.consigliere === "keys") changed(); });
  // A key's box: shows what's saved. Typing changes nothing yet: Save lights up, and only Save uses the new
  // value (Enter saves, Escape puts the saved one back). The line under it says what's in use right now.
  // Returns fill(): call it when the saved value changed elsewhere.
  function field(input, button, note, saved, store, inUse) {
    var show = function () { var dirty = input.value.trim() !== saved(); button.disabled = !dirty; note.textContent = inUse() + (dirty ? " Not saved." : ""); };
    var fill = function () { if (document.activeElement !== input) input.value = saved(); show(); };
    input.addEventListener("input", show);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!button.disabled) button.click(); }
      else if (e.key === "Escape") { e.stopPropagation(); input.value = saved(); show(); input.blur(); }
    });
    button.addEventListener("click", function () { store(input.value.trim()); input.value = saved(); show(); });
    fill(); return fill;
  }

  // ---------- Password: the token, locked, in Desk's own data file ----------
  // data.json at the top of the "data" branch (the apps keep theirs in apps/ID/data.json there):
  //   { "app": "Desk", "token": { kdf, iterations, salt, cipher, iv, data, mac, at } }
  // The repository is public, so the token is only there locked: the password makes the key (PBKDF2-SHA256,
  // 600,000 rounds), the key locks it (HMAC-SHA256 as a stream, plus a check that says if the password was wrong).
  // Built from SHA-256 alone, so it also works where the browser has no crypto.subtle (the Mac and iPhone apps'
  // own address); the browser's PBKDF2 is used when it has one (faster, same result).
  // The key stays on this device (like the token itself), so after Unlock or Save it keeps the token up to date by
  // itself: a newer token in the file is taken, a newer one entered here is locked and saved. "at" = when it was entered.
  var FILE = "data.json", BRANCH = "data", ROUNDS = 600000, API = "https://api.github.com";
  var lockState = { saved: null, busy: false }, lockChecked = 0;
  function own(name) { try { return localStorage.getItem(NAMES[name]) || ""; } catch (e) { return ""; } }
  function myKey() { try { var k = JSON.parse(own("lock")); return k && k.salt && k.key ? k : null; } catch (e) { return null; } }
  function tokenAt() { return +own("at") || 0; }
  function setSaved(v) { if (lockState.saved !== v) { lockState.saved = v; changed(); } }

  function utf8(s) { var t = unescape(encodeURIComponent(s)), a = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; }
  function words(a) { var s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return s; }
  function b64(a) { return btoa(words(a)); }
  function unb64(s) { var t = atob(String(s || "").replace(/\s/g, "")), a = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; }
  function join(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
  function random(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }

  // SHA-256, HMAC-SHA256 and PBKDF2-SHA256 (checked against the standard ones by the tests).
  var K = new Int32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  var H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], W = new Int32Array(64);
  function compress(h, p) {
    var w = W, i, a, b, t1, t2;
    for (i = 0; i < 16; i++) w[i] = p[i];
    for (i = 16; i < 64; i++) { a = w[i - 15]; b = w[i - 2]; w[i] = (((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ (a >>> 3)) + w[i - 16] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ (b >>> 10)) + w[i - 7]) | 0; }
    var A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
    for (i = 0; i < 64; i++) {
      t1 = (H + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0;
      t2 = (((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
      H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
    }
    h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
    h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
  }
  function bytesOf(h) { var o = new Uint8Array(32); for (var i = 0; i < 8; i++) { o[4 * i] = h[i] >>> 24; o[4 * i + 1] = h[i] >>> 16 & 255; o[4 * i + 2] = h[i] >>> 8 & 255; o[4 * i + 3] = h[i] & 255; } return o; }
  function sha256(m) {
    var len = m.length, n = (len + 72) & ~63, b = new Uint8Array(n), h = new Int32Array(H0), p = new Int32Array(16), i, o, bits = len * 8;
    b.set(m); b[len] = 0x80;
    b[n - 1] = bits & 255; b[n - 2] = bits >>> 8 & 255; b[n - 3] = bits >>> 16 & 255; b[n - 4] = bits >>> 24 & 255; b[n - 5] = Math.floor(len / 0x20000000) & 255;
    for (o = 0; o < n; o += 64) { for (i = 0; i < 16; i++) p[i] = b[o + 4 * i] << 24 | b[o + 4 * i + 1] << 16 | b[o + 4 * i + 2] << 8 | b[o + 4 * i + 3]; compress(h, p); }
    return bytesOf(h);
  }
  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    var inner = new Uint8Array(64 + msg.length), outer = new Uint8Array(96), i;
    for (i = 0; i < 64; i++) { inner[i] = (key[i] || 0) ^ 0x36; outer[i] = (key[i] || 0) ^ 0x5c; }
    inner.set(msg, 64); outer.set(sha256(inner), 64);
    return sha256(outer);
  }
  // One 32-byte block; the HMAC's two pads are hashed once, so each round is two compressions.
  function pbkdf2(pass, salt, rounds) {
    if (pass.length > 64) pass = sha256(pass);
    var pad = function (x) { var h = new Int32Array(H0), p = new Int32Array(16); for (var i = 0; i < 16; i++) p[i] = ((pass[4 * i] || 0) ^ x) << 24 | ((pass[4 * i + 1] || 0) ^ x) << 16 | ((pass[4 * i + 2] || 0) ^ x) << 8 | ((pass[4 * i + 3] || 0) ^ x); compress(h, p); return h; };
    var ipad = pad(0x36), opad = pad(0x5c), s = new Uint8Array(salt.length + 4), u, U = new Int32Array(8), T = new Int32Array(8), h = new Int32Array(8), p = new Int32Array(16), i, r;
    s.set(salt); s[salt.length + 3] = 1; u = hmac(pass, s);
    for (i = 0; i < 8; i++) U[i] = T[i] = u[4 * i] << 24 | u[4 * i + 1] << 16 | u[4 * i + 2] << 8 | u[4 * i + 3];
    for (r = 1; r < rounds; r++) {
      for (i = 0; i < 8; i++) p[i] = U[i];
      p[8] = 0x80000000; p[9] = p[10] = p[11] = p[12] = p[13] = p[14] = 0; p[15] = 768;
      h.set(ipad); compress(h, p);
      for (i = 0; i < 8; i++) p[i] = h[i];
      h.set(opad); compress(h, p);
      for (i = 0; i < 8; i++) { U[i] = h[i]; T[i] ^= h[i]; }
    }
    return bytesOf(T);
  }
  // The key from the password. The page shows "Unlocking..." first (the plain-JavaScript one takes a moment).
  function keyFrom(password, salt, rounds) {
    var plain = function () { return new Promise(function (ok) { setTimeout(function () { ok(pbkdf2(utf8(password), salt, rounds)); }, 50); }); };
    var subtle = window.crypto && crypto.subtle;
    if (!subtle) return plain();
    return subtle.importKey("raw", utf8(password), { name: "PBKDF2" }, false, ["deriveBits"])
      .then(function (k) { return subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: rounds }, k, 256); })
      .then(function (bits) { return new Uint8Array(bits); }, plain);
  }
  function stream(key, iv, data) {
    var out = new Uint8Array(data.length), enc = hmac(key, utf8("enc")), n = new Uint8Array(4), block, i, j;
    for (i = 0; i < data.length; i += 32) {
      n[0] = i / 32 >>> 24; n[1] = i / 32 >>> 16 & 255; n[2] = i / 32 >>> 8 & 255; n[3] = i / 32 & 255;
      block = hmac(enc, join(iv, n));
      for (j = 0; j < 32 && i + j < data.length; j++) out[i + j] = data[i + j] ^ block[j];
    }
    return out;
  }
  function lockToken(token, key, salt, rounds, at) {
    var iv = random(16), data = stream(key, iv, utf8(token));
    return { kdf: "PBKDF2-SHA256", iterations: rounds, salt: salt, cipher: "HMAC-SHA256-CTR", iv: b64(iv), data: b64(data), mac: b64(hmac(hmac(key, utf8("mac")), join(iv, data))), at: at };
  }
  // The token, or null when this key doesn't open it (a wrong password).
  function openToken(box, key) {
    try {
      var iv = unb64(box.iv), data = unb64(box.data);
      if (b64(hmac(hmac(key, utf8("mac")), join(iv, data))) !== box.mac) return null;
      return decodeURIComponent(escape(words(stream(key, iv, data))));
    } catch (e) { return null; }
  }

  // GitHub. The file is public, so reading needs no token (a wrong one is no reason to fail: it reads without).
  function call(method, path, token, body) {
    var h = { Accept: "application/vnd.github+json" };
    if (token) h.Authorization = "Bearer " + token;
    if (body) h["Content-Type"] = "application/json";
    return fetch(API + path, { method: method, cache: "no-store", headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }, function () { return { status: r.status, body: null }; }); },
        function () { return { status: 0, body: null }; });
  }
  function failed(status) { return status === 0 ? (navigator.onLine === false ? "offline" : "server") : status === 401 ? "token" : "server"; }
  // { status: "ok" | "none" | "offline" | "server", file, sha }. "none": no file yet (or no data branch).
  function readFile() {
    var t = stored("token"), path = "/repos/" + repo() + "/contents/" + FILE + "?ref=" + BRANCH;
    return call("GET", path, t).then(function (r) { return r.status === 401 && t ? call("GET", path, "") : r; }).then(function (r) {
      if (r.status === 404) return { status: "none", file: {} };
      if (r.status !== 200 || !r.body || r.body.content == null) return { status: failed(r.status) === "token" ? "server" : failed(r.status) };
      var file = null; try { file = JSON.parse(decodeURIComponent(escape(words(unb64(r.body.content))))); } catch (e) {}
      return { status: "ok", file: file && typeof file === "object" ? file : {}, sha: r.body.sha };
    });
  }
  // Saves the file with this token box (and makes the data branch the first time, from the main branch).
  function writeFile(read, box) {
    var t = stored("token"), r = repo(), file = read.file || {};
    file.app = file.app || (document.querySelector('meta[name="apple-mobile-web-app-title"]') || document).content || document.title; file.token = box;
    var body = { message: "Update " + FILE, branch: BRANCH, content: b64(utf8(JSON.stringify(file, null, 1) + "\n")) };
    if (read.sha) body.sha = read.sha;
    var branch = read.status !== "none" ? Promise.resolve("ok") : call("GET", "/repos/" + r + "/branches/" + BRANCH, t).then(function (b) {
      if (b.status === 200) return "ok";
      if (b.status !== 404) return failed(b.status);
      return call("GET", "/repos/" + r, t).then(function (info) {
        if (info.status !== 200 || !info.body) return failed(info.status);
        return call("GET", "/repos/" + r + "/git/ref/heads/" + info.body.default_branch, t).then(function (ref) {
          if (ref.status !== 200 || !ref.body || !ref.body.object) return failed(ref.status);
          return call("POST", "/repos/" + r + "/git/refs", t, { ref: "refs/heads/" + BRANCH, sha: ref.body.object.sha }).then(function (m) { return m.status === 201 || m.status === 422 ? "ok" : failed(m.status); });
        });
      });
    });
    return branch.then(function (ok) {
      if (ok !== "ok") return ok;
      return call("PUT", "/repos/" + r + "/contents/" + FILE, t, body).then(function (p) { if (p.status === 200 || p.status === 201) { setSaved(true); return "ok"; } return failed(p.status); });
    });
  }
  function remember(box, key) { keep("lock", JSON.stringify({ salt: box.salt, iterations: box.iterations, key: b64(key) })); }
  function take(box, key) { keep("at", String(+box.at || Date.now())); save("token", openToken(box, key), true); }
  function busy(on) { lockState.busy = on; changed(); }
  function finish(result) { busy(false); return result; }

  // Unlock (no token on this device): the token from the file. "ok" | "wrong" | "none" | "offline" | "server" | "repo".
  function unlock(password) {
    if (!repo()) return Promise.resolve("repo");
    if (navigator.onLine === false) return Promise.resolve("offline");
    if (lockState.busy) return Promise.resolve("busy");
    busy(true);
    return readFile().then(function (read) {
      var box = read.file && read.file.token;
      if (read.status !== "ok") return read.status;
      if (!box || !box.salt) { setSaved(false); return "none"; }
      setSaved(true);
      return keyFrom(String(password), unb64(box.salt), +box.iterations || ROUNDS).then(function (key) {
        if (openToken(box, key) == null) return "wrong";
        remember(box, key); take(box, key); return "ok";
      });
    }).then(finish, function () { return finish("server"); });
  }
  // Save (a token here): locks it with the password. With the same password as the file's, the newer token of the
  // two wins (a newer one from another device is taken here instead: "taken"). "ok" | "taken" | "short" | "token" | "offline" | "server" | "repo".
  function lock(password) {
    password = String(password);
    if (password.length < 8) return Promise.resolve("short");
    if (!stored("token")) return Promise.resolve("token");
    if (!repo()) return Promise.resolve("repo");
    if (navigator.onLine === false) return Promise.resolve("offline");
    if (lockState.busy) return Promise.resolve("busy");
    busy(true);
    return readFile().then(function (read) {
      if (read.status !== "ok" && read.status !== "none") return read.status;
      var box = read.file && read.file.token;
      var same = box && box.salt ? keyFrom(password, unb64(box.salt), +box.iterations || ROUNDS).then(function (key) { return openToken(box, key) != null ? key : null; }) : Promise.resolve(null);
      return same.then(function (key) {
        if (key) {
          remember(box, key);
          var theirs = openToken(box, key);
          if (theirs === stored("token")) { setSaved(true); return "ok"; }
          if ((+box.at || 0) > tokenAt()) { take(box, key); setSaved(true); return "taken"; }
          return writeFile(read, lockToken(stored("token"), key, box.salt, +box.iterations || ROUNDS, tokenAt() || Date.now()));
        }
        var salt = random(16);
        return keyFrom(password, salt, ROUNDS).then(function (k) {
          var nb = lockToken(stored("token"), k, b64(salt), ROUNDS, tokenAt() || Date.now());
          return writeFile(read, nb).then(function (r) { if (r === "ok") remember(nb, k); return r; });
        });
      });
    }).then(finish, function () { return finish("server"); });
  }
  // Keeps the token up to date on a device with the key (only the top page: it tells the apps' frames).
  // At start, when Desk comes back (at most every 10 minutes), when a token is entered and when an app can't sync.
  function syncLock(now) {
    if (window.parent !== window || lockState.busy || !repo() || navigator.onLine === false) return;
    if (!now && Date.now() - lockChecked < 600000) return;
    lockChecked = Date.now();
    readFile().then(function (read) {
      if (read.status === "none") { setSaved(false); keep("lock", ""); return; }
      if (read.status !== "ok") return;
      var box = read.file.token, mine = myKey();
      setSaved(!!(box && box.salt));
      if (!mine) return;
      if (!box || box.salt !== mine.salt) { keep("lock", ""); changed(); return; } // a new password, from another device
      var key = unb64(mine.key), theirs = openToken(box, key), t = stored("token");
      if (theirs == null) { keep("lock", ""); changed(); return; }
      if (theirs === t) return;
      if ((+box.at || 0) > tokenAt()) take(box, key);
      else if (t) return writeFile(read, lockToken(t, key, box.salt, +box.iterations || ROUNDS, tokenAt()));
    }).catch(function () {});
  }
  addEventListener("online", function () { syncLock(false); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") syncLock(false); });

  // ---------- The Android app ----------
  // Pages say which app they are (apps/ID/, or "desk" for Desk itself): Android doesn't tell which frame spoke.
  // The Media Session (title, playing or paused, the play and pause actions) is passed on too, so Reader plays
  // on with the screen off, with its controls in the notification and on the lock screen.
  function android() {
    var path = new URL("./", location.href).href.slice(root.href.length), from = (/^apps\/([^/]+)\//.exec(path) || [])[1] || "desk";
    var send = function (m) { try { window.DeskAndroid.post(from, JSON.stringify(m)); } catch (e) {} };
    try { window.ROUTINE_APP = JSON.parse(window.DeskAndroid.app()); } catch (e) { window.ROUTINE_APP = { platform: "android" }; }
    window.webkit = { messageHandlers: { routine: { postMessage: send } } };
    var ms = navigator.mediaSession, state = "none", meta = null, actions = {};
    if (!ms) { ms = {}; try { Object.defineProperty(navigator, "mediaSession", { value: ms, configurable: true }); } catch (e) { return; } }
    if (!window.MediaMetadata) window.MediaMetadata = function (o) { o = o || {}; this.title = o.title || ""; this.artist = o.artist || ""; this.album = o.album || ""; this.artwork = o.artwork || []; };
    var proto = Object.getPrototypeOf(ms) || {}, desc = function (k) { return Object.getOwnPropertyDescriptor(proto, k) || {}; }, setState = desc("playbackState").set, setMeta = desc("metadata").set, setAction = ms.setActionHandler;
    var tell = function () { send({ type: "playing", on: state === "playing", title: meta && meta.title ? String(meta.title) : "" }); };
    try {
      Object.defineProperty(ms, "playbackState", { configurable: true, get: function () { return state; }, set: function (v) { var was = state; state = String(v); if (setState) try { setState.call(ms, v); } catch (e) {} if (state !== was) tell(); } });
      Object.defineProperty(ms, "metadata", { configurable: true, get: function () { return meta; }, set: function (v) { meta = v; if (setMeta) try { setMeta.call(ms, v); } catch (e) {} if (state === "playing") tell(); } });
    } catch (e) {}
    ms.setActionHandler = function (a, f) { actions[a] = f; if (setAction) try { setAction.call(ms, a, f); } catch (e) {} };
    // The notification's buttons call this (play, pause, previoustrack, nexttrack).
    window.deskMedia = function (a) { var f = actions[a]; if (f) try { f({ action: a }); } catch (e) {} };
  }

  window.Keys = {
    token: function () { return stored("token"); }, repo: repo, problem: function () { return problem; },
    site: site, root: root.href, save: save, field: field,
    onChange: function (fn) { listeners.push(fn); },
    // Password: lock(password) and unlock(password) give a result word (see above); lockState(): { saved: true |
    // false | null (not known yet), key: this device keeps the token up to date, busy }; check(): look at the file now.
    lock: lock, unlock: unlock, check: function () { syncLock(Date.now() - lockChecked > 30000); },
    lockState: function () { return { saved: lockState.saved === null && myKey() ? true : lockState.saved, key: !!myKey(), busy: lockState.busy }; }
  };
  find();
  syncLock(false);
})();
