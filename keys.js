// Desk's keys, in one place for Desk and every app (each app loads ../../keys.js first).
// - The worker: Desk's free Cloudflare worker (worker/, deployed by Cloudflare from GitHub). It keeps the GitHub token (its
//   secret GITHUB_TOKEN: never on a device, never in the code) and every app syncs through it: Keys.api() is GitHub's API
//   with the token added. Its address is entered once, in Desk > Sync, and saved in Desk's own data file,
//   which anyone can read like the repository: a new device reads it there and needs nothing (see Desk's file below).
// - The repository the apps save their data in (owner/name): read from the site's address
//   (OWNER.github.io/NAME/ = OWNER/NAME; the Mac, iPhone and Android apps tell it in ROUTINE_APP.site). Where there's no
//   site address (older Mac and iPhone apps), it's found through the worker: the public repository the token can
//   save to (the one named like Desk if there are several). Nothing to type.
// Keys.onChange(fn) runs fn when a key changes, also when it was changed in another frame or tab.
// Keys.app: the app this page is, from its folder: apps/notes/ = { id: "notes", name: "Notes" } (null for Desk itself).
//   Everything an app saves is named after its id, and its title is its name: rename the folder and it all follows.
(function () {
  "use strict";
  // Saved under "shell-" (Desk's own keys; each app's are named after its id).
  var NAMES = { repo: "shell-repo", worker: "shell-worker", at: "shell-worker-at" }, listeners = [];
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
    // Named like the app (its name in the page, from manifest.json: Desk), whatever that is.
    var name = ((document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || "").toLowerCase();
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
        var pick = named(name) || (can.length === 1 ? can[0] : can.filter(function (x) { return x.has_pages; })[0]);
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
  // found: the worker came from Desk's file, not typed here.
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
      try { window.frames[i].postMessage({ shell: "keys" }, "*"); } catch (e) {}
    }
    changed();
    if (name === "worker") find();
    checkToken(true);
    if (!found) share(true);
  }
  // Keys only this page uses (not copied into the apps' frames).
  function keep(name, value) { try { if (value) localStorage.setItem(NAMES[name], value); else localStorage.removeItem(NAMES[name]); } catch (e) {} }
  addEventListener("storage", function (e) { if (e.key === NAMES.worker || e.key === NAMES.repo || e.key === null) { changed(); checkToken(false); } else if (e.key === SYNCED.currency) changed(); });
  addEventListener("message", function (e) { if (e.source === window.parent && e.source !== window && e.data && e.data.shell === "keys") changed(); });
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
  // What the worker says about it (Desk > Sync shows it): "" (no worker) | "checking" | "ok" | "missing" |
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
  //   { "app": "Desk", "worker": "https://worker.NAME.workers.dev", "workerAt": when it was entered, "passcode": {...} }
  // Read through the worker when known; bootstrap from GitHub raw. Save through the worker.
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
  // Desk's settings that follow you to every device, in Desk's file too, each with when it was set ("at"): the
  // passcode (lock.js: { salt, hash, rounds, at }, or { at } once turned off), AI (ai.js: { on, at }) and the time
  // zone (zone.js: { zone, at }), and the settings every app shares (Keys.shared: the currency, { value, at }).
  // The newest wins, like the worker.
  var SYNCED = { passcode: "shell-passcode", ai: "shell-ai", zone: "shell-zone", currency: "shell-currency" };
  function local(k) { try { var v = JSON.parse(localStorage.getItem(SYNCED[k]) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } }
  function newer(a, b) { return !!a && typeof a === "object" && +a.at > 0 && (!b || typeof b !== "object" || +a.at > (+b.at || 0)); }
  // Takes the file's newer settings; true when this device has one the file doesn't have yet.
  function settle(file) {
    var give = false;
    for (var k in SYNCED) {
      var t = file && file[k], m = local(k);
      if (newer(t, m)) { spread(k, t); changed(); } else if (newer(m, t)) give = true;
    }
    return give;
  }
  // Puts a synced setting in this page and every app's frame (the Mac and iPhone apps keep a copy of the storage per
  // frame), and tells the frames to use it.
  function spread(k, v) {
    var put = function (ls) { try { ls.setItem(SYNCED[k], JSON.stringify(v)); } catch (e) {} };
    put(localStorage);
    for (var i = 0; i < window.frames.length; i++) {
      try { if (window.frames[i].localStorage !== localStorage) put(window.frames[i].localStorage); } catch (e) {}
      try { window.frames[i].postMessage({ shell: "keys" }, "*"); } catch (e) {}
    }
  }
  // A setting every app shares (the currency): one value for all of them, on every device. Set from any app, it
  // goes through Desk (the top page), to every app now and to Desk's file for the other devices.
  function sharedGet(k) { var v = SYNCED[k] && local(k); return v && v.value != null ? v.value : null; }
  function sharedSet(k, value, at) {
    if (!SYNCED[k]) return;
    try { if (window.top !== window && window.top.Keys && window.top.Keys.shared) return window.top.Keys.shared.set(k, value, at); } catch (e) {}
    var v = { value: value, at: at || Date.now() }; if (!newer(v, local(k))) return;
    spread(k, v); changed(); share(true);
  }
  function dated(file) { var w = clean(file && file.worker); return { worker: w, at: w ? +file.workerAt || 1 : 0 }; }
  function take(w, at) { keep("at", at ? String(at) : ""); if (w !== worker()) save("worker", w, true); }
  // GitHub's raw CDN can lag behind a save (including a live notification). Once we know the worker,
  // read the authoritative contents API; raw is only the bootstrap or the fallback if the worker is unavailable.
  function readShared() {
    if (!api()) return readRaw(FILE);
    return call("GET", "/repos/" + repo() + "/contents/" + FILE + "?ref=" + BRANCH).then(function (r) {
      if (r.status === 200) {
        var file = JSON.parse(unb64(r.body.content));
        if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error("Invalid Desk settings");
        return file;
      }
      if (r.status === 404 && r.body.message !== "Not allowed") return null;
      return readRaw(FILE);
    });
  }
  function share(now) {
    if (!isTop || !net || !repo() || navigator.onLine === false) return;
    if (!now && Date.now() - shared < 600000) return;
    if (sharing) { again = true; return; }
    sharing = true; shared = Date.now();
    readShared().then(function (file) {
      var give = settle(file) && isDesk, theirs = dated(file), mine = worker(), myAt = +stored("at") || 0;
      if (theirs.worker && theirs.worker !== mine && theirs.at > myAt) { take(theirs.worker, theirs.at); seen(true); return give ? write() : null; }
      if (mine && mine === theirs.worker) { if (myAt !== theirs.at) keep("at", String(theirs.at)); seen(true); return give ? write() : null; }
      if (mine) { seen(false); return isDesk ? write() : null; }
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
  // Saves this device's newer address and settings in Desk's file through the worker (and makes the data branch the
  // first time, from the main one).
  function write(tries) {
    tries = tries || 0;
    var r = repo(), path = "/repos/" + r + "/contents/" + FILE, address = worker(), at = +stored("at") || Date.now();
    return call("GET", path + "?ref=" + BRANCH).then(function (got) {
      if ((got.status !== 200 && got.status !== 404) || got.body.message === "Not allowed") return; // an older worker: nothing to save with
      var file = {};
      if (got.status === 200) { try { file = JSON.parse(unb64(got.body.content)); if (!file || typeof file !== "object" || Array.isArray(file)) return; } catch (e) { return; } }
      var now = dated(file);
      // The file can be newer than what was read a moment ago (raw.githubusercontent.com can be a little behind).
      var put = false;
      if (now.worker && now.worker !== address && now.at > at) { take(now.worker, now.at); seen(true); address = ""; }
      else if (now.worker === address) { keep("at", String(now.at)); seen(true); }
      else if (address) { file.worker = address; file.workerAt = at; put = true; }
      if (settle(file)) { for (var k in SYNCED) if (newer(local(k), file[k])) file[k] = local(k); put = true; }
      if (!put) return;
      file.app = file.app || (document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || document.title;
      var body = { message: "Update " + FILE, branch: BRANCH, content: b64(JSON.stringify(file, null, 1) + "\n") };
      if (got.status === 200) body.sha = got.body.sha;
      return (got.status === 200 ? Promise.resolve(true) : branch(r)).then(function (ok) {
        if (ok) return call("PUT", path, body).then(function (p) {
          if ((p.status === 200 || p.status === 201) && address && worker() === address) { keep("at", String(at)); seen(true); }
          else if ((p.status === 409 || p.status === 422) && tries < 3) return new Promise(function (resolve) { setTimeout(resolve, 250 + Math.random() * 250); }).then(function () { return write(tries + 1); });
        });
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
  // How often each app checks for other devices' changes on its own: Desk's live signal (shell.js /live) tells it
  // at once, so with that on, only every 10 minutes (in case one was missed); without it, every minute. Each check is
  // a request to the worker, and the worker's free plan has 100,000 a day for every device together: an open Desk
  // used to make about 50,000 (Routine every 5 s, Notes 10 s, three lists 15 s, Desk's file 15 s).
  var lastCheck = {};
  function liveOn() { try { var t = window.top; return !!(t.DeskLive && t.DeskLive.on()); } catch (e) { return false; } }
  function pollDue(name) { var t = Date.now(), every = liveOn() ? 600e3 : 60e3; if (t - (lastCheck[name] || 0) < every) return false; lastCheck[name] = t; return true; }
  function wake(now) { find(); checkToken(now); share(now); }
  addEventListener("online", function () { wake(true); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { find(); checkToken(false); share(true); } });
  addEventListener("focus", function () { if (Date.now() - shared > 5000) share(true); });
  // Live notifications are fastest; this bounded fallback also catches changes if a socket is unavailable.
  setInterval(function () { if (isTop && document.visibilityState === "visible" && worker() && pollDue("desk")) share(true); }, 15000);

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

  var folder = /\/apps\/([^/]+)(\/|$)/.exec(location.pathname), app = null;
  if (folder) {
    folder = decodeURIComponent(folder[1]); app = { id: folder, name: folder.charAt(0).toUpperCase() + folder.slice(1) };
    // "Notes - Desk", like Desk's own title (shell.js): the app, then Desk's name (its page's, when inside it).
    var desk = "Desk"; try { var top = window.top.document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (top && window.top !== window) desk = top.content || desk; } catch (e) {}
    app.desk = desk; app.title = app.name + " - " + desk;
    document.title = app.title; var meta = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (meta) meta.setAttribute("content", app.name);
  }
  // Desk's icon: the page's full one (apple-touch-icon), icon-HASH.png (tools/versions.py names it by its content), so a new one shows at once everywhere.
  var iconLink = document.querySelector('link[rel="apple-touch-icon"]'), icon = iconLink ? iconLink.href : root.href + "icon.png";
  // The currency a new list starts with: the one your Desk uses (shared by your devices), else where you are: the
  // country in the device's language (fr-MA), else Desk's time zone's (Africa/Casablanca), else the language's usual one.
  var EURO = "AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
  var MONEY = { MA: "MAD", DZ: "DZD", TN: "TND", EG: "EGP", SA: "SAR", AE: "AED", QA: "QAR", GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", CH: "CHF",
    JP: "JPY", CN: "CNY", IN: "INR", BR: "BRL", MX: "MXN", TR: "TRY", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", RU: "RUB", ZA: "ZAR", KR: "KRW", SG: "SGD", HK: "HKD" };
  var ZONES = { "Africa/Casablanca": "MA", "Africa/El_Aaiun": "MA", "Africa/Algiers": "DZ", "Africa/Tunis": "TN", "Africa/Cairo": "EG", "Asia/Riyadh": "SA", "Asia/Dubai": "AE", "Asia/Qatar": "QA",
    "Europe/London": "GB", "Europe/Paris": "FR", "Europe/Berlin": "DE", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Brussels": "BE", "Europe/Amsterdam": "NL", "Europe/Lisbon": "PT",
    "Europe/Zurich": "CH", "Europe/Istanbul": "TR", "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Toronto": "CA",
    "America/Vancouver": "CA", "America/Montreal": "CA", "America/Sao_Paulo": "BR", "America/Mexico_City": "MX", "Australia/Sydney": "AU", "Asia/Tokyo": "JP", "Asia/Shanghai": "CN", "Asia/Kolkata": "IN" };
  function money(region) { return region ? (EURO.indexOf(region) >= 0 ? "EUR" : MONEY[region] || "") : ""; }
  function defaultCurrency() {
    var c = sharedGet("currency"); if (/^[A-Z]{3}$/.test(c || "")) return c;
    var langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]), i, m, found;
    for (i = 0; i < langs.length; i++) { m = /-([A-Z]{2})\b/i.exec(String(langs[i])); if (m && (found = money(m[1].toUpperCase()))) return found; }
    var zone = Date.deskZone; if (!zone || zone === "device") try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    if ((found = money(ZONES[zone]))) return found;
    try { if ((found = money(new Intl.Locale(langs[0]).maximize().region))) return found; } catch (e) {}
    return "USD";
  }
  window.Keys = {
    app: app, icon: icon,
    // Where the Mac, iPhone, Android and Windows apps are downloaded: the repository's releases.
    download: function () { return repo() ? "https://github.com/" + repo() + "/releases/tag/apps" : ""; },
    worker: worker, api: api, repo: repo, problem: function () { return problem; }, site: site, root: root.href, save: save, field: field,
    onChange: function (fn) { listeners.push(fn); },
    // tokenState(): see above. everywhere(): every device uses this worker (it's in Desk's file). check(): ask again now.
    tokenState: function () { return tokenState; }, everywhere: function () { return everywhere !== false; },
    // shareNow(): a synced setting just changed here (lock.js): save it in Desk's file now.
    shareNow: function () { share(true); },
    // shared.get("currency"), shared.set("currency", "MAD"): see sharedSet.
    shared: { get: sharedGet, set: sharedSet }, pollDue: pollDue, defaultCurrency: defaultCurrency,
    check: function () { checkToken(Date.now() - tokenChecked > 30000); share(Date.now() - shared > 30000); }
  };
  wake(true);
})();
