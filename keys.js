// Desk's keys, in one place for Desk and every app (each app loads ../../keys.js first).
// - The worker: Notes's free Cloudflare worker (apps/notes/worker.js). It keeps the GitHub token (its secret
//   GITHUB_TOKEN: never on a device, never in the code) and every app syncs through it: Keys.api() is GitHub's API
//   with the token added. Its address is entered once, in Desk > Apps > Sync, and saved in Desk's own data file,
//   which anyone can read like the repository: a new device reads it there and needs nothing (see Desk's file below).
// - The repository the apps save their data in (owner/name): read from the site's address
//   (OWNER.github.io/NAME/ = OWNER/NAME; the Mac, iPhone and Android apps tell it in ROUTINE_APP.site). Where there's no
//   site address (older Mac and iPhone apps), it's found through the worker: the public repository the token can
//   save to (the one named like Desk if there are several). Nothing to type.
// Keys.onChange(fn) runs fn when a key changes, also when it was changed in another frame or tab.
(function () {
  "use strict";
  var NAMES = { repo: "consigliere-github-repo", worker: "consigliere-worker", at: "consigliere-worker-at" }, listeners = [];
  // keys.js sits at the site's root, so its folder is the site.
  var me = document.currentScript && document.currentScript.src, root = new URL("./", me || location.href);
  // The Android app gives every page DeskAndroid. Here it's made to look like the Mac and iPhone apps
  // (ROUTINE_APP, and messages to window.webkit.messageHandlers.routine), so no app needs anything of its own for it.
  if (window.DeskAndroid && !(window.webkit && window.webkit.messageHandlers)) android();
  // The top page (Desk, or an app opened alone) does the asking; the apps' frames get the answers from it.
  // Desk itself (the page at the site's root) is the one that saves Desk's file.
  var isTop = window.parent === window, isDesk = isTop && new URL("./", location.href).href === root.href;
  // Very old browsers have no fetch: nothing is asked there (the apps then say sync is off or can't reach the worker).
  var net = typeof fetch === "function" && typeof Promise === "function";
  // Before the worker kept it, the token was entered on each device (and could be locked with a password): it leaves the device.
  ["consigliere-github-token", "consigliere-token-lock", "consigliere-token-at"].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  function stored(name) { try { return (localStorage.getItem(NAMES[name]) || "").trim(); } catch (e) { return ""; } }
  // An address as typed or pasted: https:// added, only the site part (a pasted /tts or / is dropped).
  function clean(t) { t = String(t || "").trim(); if (!t) return ""; if (!/^https?:\/\//i.test(t)) t = "https://" + t; try { return new URL(t).origin; } catch (e) { return t.replace(/\/+$/, ""); } }
  function worker() { return clean(stored("worker")); }
  function api() { var w = worker(); return w ? w + "/github" : ""; }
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
  // Finding the repository through the worker (where the site's address doesn't say it).
  // problem: "" | "finding" | "token" (see tokenState) | "none" (no public repository the token can save to) | "offline" | "worker" (not reached).
  var problem = "", finding = false;
  function find() {
    if (fromSite || !isTop || finding || !net) return;
    if (!worker()) { problem = ""; return; }
    if (stored("repo")) return;
    if (navigator.onLine === false) { problem = "offline"; tokenIs("offline"); changed(); return; }
    finding = true; problem = "finding"; changed();
    // Named like the app (Desk), or its first name until the repository is renamed (README: Names).
    var names = [((document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || "").toLowerCase(), "consigliere"];
    fetch(api() + "/user/repos?per_page=100&sort=pushed", { cache: "no-store", headers: { Accept: "application/vnd.github+json" } })
      .then(function (r) {
        if (r.status === 401 || r.status === 403 || r.status === 404) return r.json().catch(function () { return {}; }).then(function (j) {
          tokenIs(r.status === 404 ? "old" : r.status === 403 ? "access" : (j || {}).token === "missing" ? "missing" : "wrong"); throw new Error("token");
        });
        if (!r.ok) { tokenIs("server"); throw new Error("server"); }
        return r.json();
      })
      .then(function (list) {
        tokenIs("ok");
        var can = (list || []).filter(function (x) { return x && x.permissions && x.permissions.push; });
        var named = function (n) { return can.filter(function (x) { return x.name.toLowerCase() === n; })[0]; };
        var pick = named(names[0]) || named(names[1]) || (can.length === 1 ? can[0] : can.filter(function (x) { return x.has_pages; })[0]);
        if (!pick) throw new Error("none");
        finding = false; problem = ""; save("repo", pick.full_name);
      })
      .catch(function (e) {
        finding = false;
        if (/^(token|none|server)$/.test(e.message)) problem = e.message;
        else { problem = navigator.onLine === false ? "offline" : "worker"; tokenIs(problem === "offline" ? "offline" : "unreached"); }
        changed();
      });
  }
  // The site's address for a repository: OWNER.github.io/NAME/, or OWNER.github.io/ for the repository named that.
  function site() {
    var r = repo().split("/"); if (r.length !== 2) return app.site || "";
    return r[1].toLowerCase() === r[0].toLowerCase() + ".github.io" ? "https://" + r[1].toLowerCase() + "/" : "https://" + r[0].toLowerCase() + ".github.io/" + r[1] + "/";
  }
  function changed() { for (var i = 0; i < listeners.length; i++) try { listeners[i](); } catch (e) {} }
  // Saves a key (empty = remove it). The Mac and iPhone apps keep one copy of the storage per frame, so the
  // apps' frames get the new value too, and a message tells them to use it.
  // found: the worker came from Desk's file (or Notes's settings), not typed here.
  function save(name, value, found) {
    if (!NAMES[name] || name === "at") return;
    value = name === "worker" ? clean(value) : String(value || "").trim();
    var put = function (ls) { if (value) ls.setItem(NAMES[name], value); else ls.removeItem(NAMES[name]); };
    if (name === "worker" && !found) {
      // Typed here: the newest. It can't be removed (every device uses it), only replaced.
      if (!value) return;
      keep("at", String(Date.now())); everywhere = false;
      // A new worker may have a token for another repository: found again.
      if (!fromSite && value !== worker()) { try { localStorage.removeItem(NAMES.repo); } catch (e) {} for (var j = 0; j < window.frames.length; j++) try { window.frames[j].localStorage.removeItem(NAMES.repo); } catch (e) {} }
    }
    try { put(localStorage); } catch (e) {}
    for (var i = 0; i < window.frames.length; i++) {
      try { if (window.frames[i].localStorage !== localStorage) put(window.frames[i].localStorage); } catch (e) {}
      try { window.frames[i].postMessage({ consigliere: "keys" }, "*"); } catch (e) {}
    }
    changed();
    if (name === "worker") find();
    checkToken(true);
    if (!found) share(true);
  }
  // Keys only this page uses (not copied into the apps' frames).
  function keep(name, value) { try { if (value) localStorage.setItem(NAMES[name], value); else localStorage.removeItem(NAMES[name]); } catch (e) {} }
  addEventListener("storage", function (e) { if (e.key === NAMES.worker || e.key === NAMES.repo || e.key === null) { changed(); checkToken(false); } });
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

  // ---------- The worker's GitHub token ----------
  // What the worker says about it (Desk > Apps > Sync shows it): "" (no worker) | "checking" | "ok" | "missing" |
  // "wrong" (or expired) | "access" (it can't open the repository) | "private" (the worker syncs public repositories only) |
  // "old" (the worker is older than this file: no sync in it) | "offline" | "unreached" (no worker at that address) | "server".
  // Asked at start, when Desk comes back (at most every 10 minutes) and when the worker or the repository changes.
  var tokenState = "", tokenChecked = 0, tokenFor = "", checking = false;
  function tokenIs(s) {
    if (tokenState === s) return;
    tokenState = s; changed();
    if (s === "ok" && everywhere === false) share(true); // the worker works now: it can be saved for every device
  }
  function checkToken(now) {
    if (!isTop || checking || !net) return;
    var w = worker(), r = repo(), asked = w + " " + r;
    if (!w) { tokenFor = ""; return tokenIs(""); }
    if (!r) { if (!tokenState || tokenState === "ok") tokenIs("checking"); return; } // find() tells it
    if (!now && asked === tokenFor && Date.now() - tokenChecked < 600000) return;
    if (navigator.onLine === false) return tokenIs("offline");
    checking = true; tokenChecked = Date.now();
    if (asked !== tokenFor) { tokenFor = asked; tokenIs("checking"); }
    fetch(w + "/token?repo=" + encodeURIComponent(r), { cache: "no-store" })
      .then(function (res) {
        if (res.status === 404) return "old";
        return res.json().then(function (j) { return /^(ok|missing|wrong|access|private|server)$/.test(j && j.token) ? j.token : res.status >= 500 ? "server" : "unreached"; }, function () { return "unreached"; });
      }, function () { return navigator.onLine === false ? "offline" : "unreached"; })
      .then(function (s) { checking = false; if (worker() + " " + repo() === asked) tokenIs(s); else checkToken(true); });
  }

  // ---------- Desk's file: the worker's address for every device ----------
  // data.json at the top of the "data" branch (the apps keep theirs in apps/ID/data.json there):
  //   { "app": "Desk", "worker": "https://worker.NAME.workers.dev", "workerAt": when it was entered }
  // Read straight from GitHub (raw.githubusercontent.com: public, no token needed), saved through the worker.
  // The newest address wins: one entered here is saved there; a newer one from another device is used here.
  // everywhere: the file has this device's worker (null: not known yet).
  var FILE = "data.json", BRANCH = "data", everywhere = null, sharing = false, again = false, shared = 0;
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function unb64(s) { return decodeURIComponent(escape(atob(String(s || "").replace(/\s/g, "")))); }
  function object(t) { try { var j = JSON.parse(t); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch (e) { return {}; } }
  // A file on the data branch, as anyone can read it. null: not there (no file or no data branch yet).
  function readRaw(file) {
    return fetch("https://raw.githubusercontent.com/" + repo() + "/" + BRANCH + "/" + file + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error("server"); return r.text().then(object); });
  }
  function dated(file) { var w = clean(file && file.worker); return { worker: w, at: w ? +file.workerAt || 1 : 0 }; }
  function take(w, at) { keep("at", at ? String(at) : ""); if (w !== worker()) save("worker", w, true); }
  function share(now) {
    if (!isTop || !net || !repo() || navigator.onLine === false) return;
    if (!now && Date.now() - shared < 600000) return;
    if (sharing) { again = true; return; }
    sharing = true; shared = Date.now();
    readRaw(FILE).then(function (file) {
      var theirs = dated(file), mine = worker(), myAt = +stored("at") || 0;
      if (theirs.worker && theirs.worker !== mine && theirs.at > myAt) { take(theirs.worker, theirs.at); return seen(true); }
      if (mine && mine === theirs.worker && !(file && "token" in file)) { if (myAt !== theirs.at) keep("at", String(theirs.at)); return seen(true); }
      if (mine) { seen(mine === theirs.worker); return isDesk ? write(mine, myAt || Date.now()) : null; }
      if (!theirs.worker) return fromReader();
    }).then(done, done);
    function done() { sharing = false; if (again) { again = false; share(true); } }
  }
  function seen(v) { if (everywhere !== v) { everywhere = v; changed(); } }
  function call(method, path, body) {
    var h = { Accept: "application/vnd.github+json" }; if (body) h["Content-Type"] = "application/json";
    return fetch(api() + path, { method: method, cache: "no-store", headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j || {} }; }, function () { return { status: r.status, body: {} }; }); },
        function () { return { status: 0, body: {} }; });
  }
  // Saves the address in Desk's file through the worker (and makes the data branch the first time, from the main one).
  // An older file kept the token locked there (the password): it goes.
  function write(address, at) {
    var r = repo(), path = "/repos/" + r + "/contents/" + FILE;
    return call("GET", path + "?ref=" + BRANCH).then(function (got) {
      if ((got.status !== 200 && got.status !== 404) || got.body.message === "Not allowed") return; // an older worker: nothing to save with
      var file = got.status === 200 ? object((function () { try { return unb64(got.body.content); } catch (e) { return ""; } })()) : {}, now = dated(file);
      // The file is newer than what was read a moment ago (raw.githubusercontent.com can be a little behind).
      if (now.worker && now.worker !== address && now.at > at) { take(now.worker, now.at); return seen(true); }
      if (now.worker === address && !("token" in file)) { keep("at", String(now.at)); return seen(true); }
      delete file.token;
      file.app = file.app || (document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || document.title;
      file.worker = address; file.workerAt = at;
      var body = { message: "Update " + FILE, branch: BRANCH, content: b64(JSON.stringify(file, null, 1) + "\n") };
      if (got.status === 200) body.sha = got.body.sha;
      return (got.status === 200 ? Promise.resolve(true) : branch(r)).then(function (ok) {
        if (ok) return call("PUT", path, body).then(function (p) { if ((p.status === 200 || p.status === 201) && worker() === address) { keep("at", String(at)); seen(true); } });
      });
    });
  }
  function branch(r) {
    return call("GET", "/repos/" + r + "/branches/" + BRANCH).then(function (b) {
      if (b.status === 200) return true;
      if (b.status !== 404) return false;
      return call("GET", "/repos/" + r).then(function (info) {
        if (info.status !== 200 || !info.body.default_branch) return false;
        return call("GET", "/repos/" + r + "/git/ref/heads/" + info.body.default_branch).then(function (ref) {
          if (ref.status !== 200 || !ref.body.object) return false;
          return call("POST", "/repos/" + r + "/git/refs", { ref: "refs/heads/" + BRANCH, sha: ref.body.object.sha }).then(function (m) { return m.status === 201 || m.status === 422; });
        });
      });
    });
  }
  // Before Desk's file had it, Notes kept the worker's address in its own settings (synced in apps/reader/data.json):
  // taken from there once, then saved in Desk's file.
  function legacyNotesWorker(s) { return s && typeof s === "object" ? clean(s.worker || s.notionProxy) : ""; }
  function fromLocal() {
    var all = []; try { all.push(localStorage); } catch (e) {}
    for (var i = 0; i < window.frames.length; i++) try { all.push(window.frames[i].localStorage); } catch (e) {}
    for (var j = 0; j < all.length; j++) try { var w = legacyNotesWorker(object(all[j].getItem("reader-shared"))); if (w) return w; } catch (e) {}
    return "";
  }
  function fromReader() {
    var w = fromLocal(), use = function (w) { if (!w) return; take(w, 0); seen(false); if (isDesk) return write(w, Date.now()); };
    return w ? use(w) : readRaw("apps/reader/data.json").then(function (f) { return use(legacyNotesWorker(f && f.shared)); });
  }
  function wake(now) { find(); checkToken(now); share(now); }
  addEventListener("online", function () { wake(true); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") wake(false); });

  // ---------- The Android app ----------
  // Pages say which app they are (apps/ID/, or "desk" for Desk itself): Android doesn't tell which frame spoke.
  // The Media Session (title, playing or paused, the play and pause actions) is passed on too, so Notes plays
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
    worker: worker, api: api, repo: repo, problem: function () { return problem; }, site: site, root: root.href, save: save, field: field,
    onChange: function (fn) { listeners.push(fn); },
    // tokenState(): see above. everywhere(): every device uses this worker (it's in Desk's file). check(): ask again now.
    tokenState: function () { return tokenState; }, everywhere: function () { return everywhere !== false; },
    check: function () { checkToken(Date.now() - tokenChecked > 30000); share(Date.now() - shared > 30000); },
    // Apps older than this file asked for the token: there's none on a device now.
    token: function () { return ""; }
  };
  if (isTop && !worker()) { var w = fromLocal(); if (w) take(w, 0); }
  wake(true);
})();
