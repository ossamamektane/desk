// Desk's shell: the bar, Sync, and one frame per app.
// Apps stay separate: each runs in its own frame from its own folder, with its own storage and sync.
// The shell never calls app code. The bar always stays on top (also in an editor or while reading), so you
// always see which app you're in: the bar's second line = the app, and its tabs on the right = where you are in it.
// The shell only watches an app's <header>: hidden there = an editor or a text is open, so no update reload then.
//
// The bar, laid out like thefacebook's in 2005, in Desk's black and white: Desk on the left, a link to every app on the
// right ("Routine (3)": what needs you there), Sync after them only while it needs you; a black line, then the page's
// name with the app's tabs on its right. Every app is one tap away, so there's no page of apps: Desk opens on the
// first app (Routine), or on the one its address names (#notes, a notification).
// The frame has no title (Mac shows titles as a floating tip); aria-label names it for VoiceOver.
(function () {
  "use strict";
  // Desk's name: the page's title .
  var NAME = document.title;
  // The version is the ?v= number on shell.js in index.html. The build sets every ?v= by itself (tools/versions.py).
  var SHELL_VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
  // Each app is a folder (apps.js): its ID is the folder's name, its name the same with a capital first letter.
  var APPS = (window.APPS || []).map(function (a) { a.id = a.path.split("/").filter(Boolean).pop(); a.name = a.name || a.id.charAt(0).toUpperCase() + a.id.slice(1); return a; }), PRELOAD_MS = 1500;
  var $ = function (id) { return document.getElementById(id); };
  var bar = $("bar"), syncView = $("syncView"), frames = $("frames");
  // place: where an address asks an app to open (#shops/clothing: Shops, at #clothing), until its frame is made.
  var place = {};
  var current = null, onSync = false, made = {}, headerHidden = {}, tabSources = {}, pageDocs = {}, pageSources = {}, dirtySection = {};

  function find(id) { for (var i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i]; return null; }

  // The bar's links: one per app (black, like the tabs), then Sync (hidden until it needs you, see showSync).
  // Spaces between them can wrap on a narrow phone; a name and its count stay together.
  function buildBar() {
    var nav = $("appLinks"); nav.textContent = "";
    var add = function (href, text, open) {
      // Side by side with no gap, like the tabs and thefacebook's: each has its own room (DeskTab's padding).
      if (nav.firstChild) nav.appendChild(document.createElement("wbr")); // a place to wrap, with no gap
      var link = document.createElement("a"); link.href = href; link.textContent = text; nav.appendChild(link);
      link.addEventListener("click", function (e) { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); open(); } });
      return link;
    };
    // The app you're in: back to its start, as when you leave it (asking first about unsaved changes).
    APPS.forEach(function (a) { add("#" + a.id, a.name, function () { if (a.id !== current || onSync) show(a.id); else leaveCurrent(render); }).dataset.app = a.id; });
    var sync = add("#sync", "Sync", openSync); sync.id = "syncLink"; // always there: Sync and Passcode
    buildSync();
  }

  // ---------- Sync (a link in the bar: only while it needs setting up or fixing) ----------
  // The worker's address is entered here once, for every device (keys.js saves it in Desk's file). The GitHub token
  // is in the worker, never on a device: its row says if it works, and what to do if not. The repository is found by
  // itself (keys.js). Each app sends how its sync is going: { shell: "sync", state, text }, state = ok | syncing |
  // off | offline | bad. A problem gets a row here with the whole sentence and
  // Try Again, which retries the whole Desk without reloading apps already in use.
  var syncInfo = {};
  var REPO_PROBLEM = { finding: "Looking...", token: "Check the worker's token", none: "None the token can save to", offline: "Offline", worker: "Can't reach the worker", server: "Couldn't reach GitHub" };
  // The token's row (keys.js: Keys.tokenState()): [right side, what to do]. NAME: the worker's name in Cloudflare
  // (its address's first part), REPO: the repository.
  var CLOUDFLARE = "in Cloudflare: Workers & Pages > NAME > ";
  var TOKEN = {
    "": ["Needs the worker"], checking: ["Checking..."], ok: ["In the worker"],
    missing: ["Missing", "Add it " + CLOUDFLARE + "Settings > Variables and Secrets > Add, type Secret, named GITHUB_TOKEN."],
    wrong: ["Wrong or expired", "Make a new one on GitHub, then replace GITHUB_TOKEN " + CLOUDFLARE + "Settings > Variables and Secrets."],
    access: ["No access", "Give the token access to REPO, with Contents: Read and write."],
    "private": ["Private repository", "The worker syncs public repositories only."],
    old: ["Worker is older", "Cloudflare deploys it from GitHub (worker/): check Workers & Pages > NAME > Deployments."],
    offline: ["Offline"], unreached: ["Not reached", "Check the worker's address above."], server: ["Couldn't reach GitHub"]
  };
  function buildSync() {
    APPS.forEach(function (a) {
      var row = document.createElement("tr"), left = row.insertCell(), right = row.insertCell();
      row.hidden = true; row.dataset.problem = a.id;
      left.width = "100%"; left.appendChild(document.createTextNode(a.name)); left.appendChild(document.createElement("br"));
      left.appendChild(document.createElement("small"));
      right.align = "right"; right.noWrap = true;
      var again = document.createElement("button"); again.type = "button"; again.textContent = "Try Again";
      again.addEventListener("click", retryAll);
      right.appendChild(again);
      $("syncTable").tBodies[0].insertBefore(row, $("aiHead")); // under Connection, above AI
    });
    var input = $("workerInput"), button = $("workerSave");
    var workerAddress = function () { return Keys.worker().replace(/^https?:\/\//i, ""); };
    var fillWorker = Keys.field(input, button, $("workerNote"), workerAddress, function (v) { Keys.save("worker", v.replace(/^https?:\/\//i, "")); },
      function () { return !Keys.worker() ? "Not set (like worker.NAME.workers.dev). Sync and AI voices need it." : Keys.everywhere() ? "" : "Only this device, until the token works."; });
    // It can be replaced, not removed (every device uses it): an empty box can't be saved.
    input.addEventListener("input", function () { if (!input.value.trim()) button.disabled = true; });
    Keys.onChange(function () { fillWorker(); showSync(); });
    // Leaving Sync puts it back as saved: typed but unsaved boxes return to what's saved (the passcode's empty).
    resetSync = function () { input.value = workerAddress(); fillWorker(); if (window.DeskLock) DeskLock.reset(); };
    showSync();
  }
  function showSync() {
    var w = Keys.worker(), t = TOKEN[Keys.tokenState()] || TOKEN.server, name = w.replace(/^https?:\/\//, "").split(".")[0];
    var fill = function (x) { return x.replace(/NAME/g, name).replace(/REPO/g, Keys.repo()); };
    $("tokenText").textContent = fill(t[0]); $("tokenNote").textContent = t[1] ? fill(t[1]) : ""; $("tokenHelp").hidden = !t[1];
    $("repoText").textContent = !w ? "Needs the worker" : Keys.repo() || REPO_PROBLEM[Keys.problem()] || "Looking...";
    APPS.forEach(function (a) {
      var i = syncInfo[a.id] || {}, row = document.querySelector('[data-problem="' + a.id + '"]');
      if (row) { row.hidden = i.state !== "bad"; row.querySelector("small").textContent = i.text || ""; }
    });
    var state = Keys.tokenState(), problem = Keys.problem(), tokenOk = state === "ok";
    $("tokenText").closest("tr").hidden = !w || tokenOk || state === "checking";
    $("repoText").closest("tr").hidden = !w || !tokenOk || !!Keys.repo() || problem === "finding" || !problem;
  }
  // A message from an app's frame about its sync. "Syncing..." doesn't replace "Synced just now" (no flicker every minute).
  function syncMessage(id, m) {
    var before = syncInfo[id] || {}, state = String(m.state || ""), text = String(m.text || "");
    syncInfo[id] = { state: state === "syncing" && before.state === "ok" ? "ok" : state, text: text };
    if (state === "bad" && before.state !== "bad") Keys.check(); // the worker may have changed (another device), or its token
    showSync();
  }

  // One frame per app, made the first time it's needed and kept (Notes keeps playing, Routine keeps its reminders).
  function frameFor(a) {
    if (made[a.id]) return made[a.id];
    var f = document.createElement("iframe");
    // ?v= is the app's version (apps.js, set by the build): a changed app has a new address, so its newest page
    // comes at once, and an unchanged one may come from the browser's cache (faster). Its files have ?v= numbers too.
    f.src = address(a); delete place[a.id]; f.setAttribute("aria-label", a.name); f.name = a.id; f.width = "100%"; f.setAttribute("frameborder", "0");
    f.setAttribute("allow", "autoplay; clipboard-read; clipboard-write");
    f.hidden = true; made[a.id] = f; loading(a);
    f.addEventListener("load", function () { delete tabSources[a.id]; delete pageDocs[a.id]; delete pageSources[a.id]; if (!arrived(a, f)) return; if (!missing(a, f)) { watch(a.id, f); listen(f); if (permissionState) f.contentWindow.postMessage({ shell: "native-permission", permission: permissionState }, "*"); } fit(); });
    frames.appendChild(f);
    return f;
  }

  // ---------- Opening an app ----------
  // Until its page arrives, the app's place says what's happening instead of staying blank:
  // "Loading…" after a moment (and until the app says it's drawn), a note when there's no internet (it opens by itself once there is),
  // or Try Again when it takes too long or fails. Apps that already opened keep working offline.
  var loadState = {}, loadTimers = {}, missingApp = {}, LOAD_TEXT = {
    loading: function () { return ["Loading\u2026", ""]; },
    drawing: function () { return ["Loading\u2026", ""]; },
    slow: function (a) { return [a.name + " Is Taking a While", "Check your internet connection, or try again."]; },
    offline: function (a) { return [(window.DeskNet && DeskNet.title) || "No Internet Connection", a.name + " will open by itself when you're back online."]; },
    failed: function (a) { return [a.name + " Couldn't Open", "Something went wrong while loading it."]; }
  };
  function setLoad(id, state) { if (loadState[id] === state) return; loadState[id] = state; if (id === current) render(); }
  // Loading (index.html): Desk shows only "Loading…" until its parts are in: its font, and the page you're on (the
  // open app's page with its tabs, its font and its saved things, or Sync), laid out. Then all of it at once, never a
  // half-drawn page (tabs in the wrong font, out of place, names on top of each other), on any phone however slow:
  // it never shows early because of time. An app that can't open says so in Desk's own page ("Is Taking a While",
  // "Couldn't Open", no internet, each with Try Again), which is a whole page too. With a passcode the lock shows
  // meanwhile (lock.js, deskLocked) and everything loads behind it; unlocked before it's in, "Loading…" again.
  var revealTimer = setInterval(reveal, 50);
  function reveal() {
    var html = document.documentElement; if (!/\bdeskLoading\b/.test(html.className)) { clearInterval(revealTimer); return; }
    var a = find(current), st = a && loadState[a.id];
    var shown = onSync || (a && st && st !== "starting" && st !== "loading" && st !== "drawing");
    if (!shown) return;
    clearInterval(revealTimer);
    var docs = [document]; if (a && st === "ready" && !onSync) try { docs.push(made[a.id].contentDocument); } catch (e) {}
    var waits = docs.map(function (d) { return d && d.fonts && d.fonts.ready ? d.fonts.ready.catch(function () {}) : null; });
    var done = function () { fit(); html.className = html.className.replace(/\s*\bdeskLoading\b/g, ""); if (window.DeskLock) DeskLock.focus(); };
    Promise.race([Promise.all(waits), new Promise(function (r) { setTimeout(r, 8000); })]).then(function () { requestAnimationFrame(function () { fit(); requestAnimationFrame(done); }); });
  }
  function loading(a) {
    clearTimeout(loadTimers[a.id]); delete missingApp[a.id]; loadState[a.id] = "starting";
    loadTimers[a.id] = setTimeout(function () {
      if (loadState[a.id] !== "starting") return; setLoad(a.id, navigator.onLine === false ? "offline" : "loading");
      loadTimers[a.id] = setTimeout(function () { if (loadState[a.id] === "loading") setLoad(a.id, "slow"); }, 15000);
    }, 400);
  }
  function retry(a) { var f = made[a.id]; if (!f) return; loading(a); f.src = address(a, true); render(); }
  // One retry covers every failed or still-opening app and asks working apps to sync. Never reload an
  // already-open app: it may have an unsaved editor or be playing something.
  function retryAll() {
    APPS.forEach(function (a) {
      var state = loadState[a.id];
      if (!made[a.id]) frameFor(a);
      else if (missingApp[a.id] || state === "starting" || state === "loading" || state === "slow" || state === "offline" || state === "failed") retry(a);
      else syncApp(a.id);
    });
    Keys.check(); Keys.shareNow(); connect();
  }
  // A browser's own error page (no internet, server down) can't be read from here: that counts as not arrived.
  // A readable but empty page is a missing folder, which missing() explains.
  function arrived(a, f) {
    clearTimeout(loadTimers[a.id]);
    var d = null, readable = true; try { d = f.contentDocument; } catch (e) { readable = false; }
    var web = /^https?:$/.test(location.protocol);
    if (web && (!readable || !d)) {
      setLoad(a.id, navigator.onLine === false ? "offline" : "failed"); return false;
    }
    // The page is in; it shows once it says it's drawn with its saved things (look.js, DeskLook.ready), or
    // after DRAW_MAX at most. A page without Desk's look (a missing folder's) shows at once.
    var drawn = true; try { drawn = !!f.contentWindow.deskReady || !f.contentWindow.DeskLook; } catch (e) {}
    setLoad(a.id, drawn ? "ready" : "drawing");
    if (!drawn) loadTimers[a.id] = setTimeout(function () { if (loadState[a.id] === "drawing") setLoad(a.id, "slow"); }, DRAW_MAX);
    return true;
  }
  var DRAW_MAX = 9000;
  function showLoad(a) {
    var box = $("appState"), state = a && !onSync ? loadState[a.id] : "ready", text = LOAD_TEXT[state];
    if (!text) { if (!box.hidden) box.hidden = true; return false; }
    var t = text(a), key = state + a.id;
    if (box.getAttribute("data-state") !== key) {
      box.setAttribute("data-state", key);
      box.innerHTML = '<p>&nbsp;</p><p align="center"><b><font size="4"></font></b><br><small></small></p><p align="center"></p>';
      box.querySelector("font").textContent = t[0]; box.querySelector("small").textContent = t[1];
      if (state !== "loading" && state !== "drawing") {
        var again = document.createElement("button"); again.type = "button"; again.textContent = "Try Again";
        again.addEventListener("click", retryAll); box.lastChild.appendChild(again);
      }
    }
    box.hidden = false; return true;
  }
  // The offline notice would repeat what an app that couldn't open already says.
  function showNet(state) { var slot = $("deskNetStatus"); if (slot) slot.hidden = state === "offline"; }
  // Back online: apps that couldn't open try again by themselves.
  window.addEventListener("online", function () { APPS.forEach(function (a) { var st = loadState[a.id]; if (st === "offline" || st === "failed" || st === "slow") retry(a); }); });
  window.addEventListener("offline", function () { APPS.forEach(function (a) { var st = loadState[a.id]; if (st === "loading" || st === "slow") setLoad(a.id, "offline"); }); });
  window.addEventListener("desknet", fit);

  function address(a, fresh) { return a.path + (/^https?:$/.test(location.protocol) ? "?v=" + (fresh || !a.v ? Date.now() : a.v) : "") + (place[a.id] ? "#" + place[a.id] : ""); }
  // An address: #app, or #app/place (the app opens at its own #place, then the address is #app again).
  function route(h) {
    var k = h.indexOf("/"), id = k < 0 ? h : h.slice(0, k), at = k < 0 ? "" : h.slice(k + 1), a = find(id);
    if (!a) return false;
    if (at) { if (made[a.id]) { try { made[a.id].contentWindow.location.hash = at; } catch (e) {} } else place[a.id] = at; }
    if (a.id !== current || onSync) show(a.id); else if (location.hash !== "#" + a.id) history.replaceState(null, "", "#" + a.id);
    return true;
  }
  // The app's page didn't come (its folder isn't on the site, or "Page not found"): says so in its place.
  function missing(a, f) {
    var d; try { d = f.contentDocument; } catch (e) { return false; }
    if (d && d.body && d.body.children.length && !/not found/i.test(d.title || "")) return false;
    if (!d || !d.body) return true;
    missingApp[a.id] = true; d.title = a.name;
    d.body.innerHTML = '<p align="center"><b></b><br><small></small></p><p align="center"><button type="button">Try Again</button></p>';
    d.querySelector("b").textContent = a.name + " Didn't Open";
    d.querySelector("small").textContent = "Its folder (" + a.path + ") isn't on the site yet. Upload it to GitHub, then tap Try Again.";
    d.querySelector("button").addEventListener("click", retryAll);
    headerHidden[a.id] = false; render();
    return true;
  }

  // Watches the app's <header>: hidden = an editor or a text is open (Desk waits to update). Fails quietly.
  function watch(id, f) {
    headerHidden[id] = false;
    try {
      var doc = f.contentDocument, h = doc && doc.querySelector("header");
      if (h) {
        var source = h.querySelector("nav");
        if (source && source.querySelector("[data-tab]")) {
          // The app retains its real tabs and their handlers; the shell mirrors them outside
          // the scrolling frame. Standalone apps and inaccessible frames remain unchanged.
          tabSources[id] = source; source.hidden = true;
          new MutationObserver(function () { if (current === id && !onSync) syncTabs(); }).observe(source, { attributes: true, childList: true, characterData: true, subtree: true });
        } else delete tabSources[id];
        var check = function () { headerHidden[id] = !!h.hidden; render(); };
        new MutationObserver(check).observe(h, { attributes: true, attributeFilter: ["hidden"] });
        headerHidden[id] = !!h.hidden;
      } else delete tabSources[id];
      var main = doc && doc.querySelector("main");
      if (main) {
        pageDocs[id] = doc;
        // Track user edits in forms so leaving cannot silently discard a draft. Typing the
        // shell can't see (a note's text is in its own frame) is told by the app: deskUnsaved().
        var modalDoc = f.contentWindow.DeskModal && f.contentWindow.DeskModal.document;
        ["input", "change"].forEach(function (type) { var track = function (e) {
          var section = e.target.closest && e.target.closest("main > section");
          if (e.isTrusted && section && !section.hidden && section.querySelector("form") && h && h.hidden) dirtySection[id] = section;
        }; doc.addEventListener(type, track, true); if (modalDoc) modalDoc.addEventListener(type, track, true); });
        var trackClick = function (e) {
          var action = e.target.closest && e.target.closest('[data-e="addTime"], [data-e="removeTime"], [data-quick]' );
          var section = action && action.closest("main > section"); if (e.isTrusted && section) dirtySection[id] = section;
        }; doc.addEventListener("click", trackClick, true); if (modalDoc) modalDoc.addEventListener("click", trackClick, true);
        // Editors can rebuild their heading; observe both screen changes and control states.
        new MutationObserver(function () { if (current === id && !onSync) syncPage(); }).observe(main, { attributes: true, childList: true, characterData: true, subtree: true });
      }
    } catch (e) {}
    render();
  }

  // ---------- Updates (no old copies) ----------
  // At start, every minute, when Desk comes back and when the internet comes back, the shell asks for index.html (never
  // from a cache). A newer script number (keys.js, apps.js, shell.js) reloads Desk: right away at start, otherwise as
  // soon as it's idle: nothing touched for 10 seconds, no editor or text open (bar showing) and nothing playing.
  // Any change to an app gives it a new version in apps.js (the build does it), so apps.js's number changes too: one
  // check covers Desk and every app. Each app also updates itself (Routine: checkForUpdate; Notes: its offline helper).
  // The Mac and iPhone apps call shell.updateReady() when they have downloaded a new copy.
  var lastInput = Date.now(), reloadWhenIdle = false, IDLE_MS = 10000;
  function touched() { lastInput = Date.now(); }
  function listen(f) { try { ["pointerdown", "keydown", "input"].forEach(function (t) { f.contentDocument.addEventListener(t, touched, true); }); } catch (e) {} }
  ["pointerdown", "keydown"].forEach(function (t) { document.addEventListener(t, touched, true); });
  function playing() {
    for (var id in made) {
      try {
        var w = made[id].contentWindow, ms = made[id].contentDocument.querySelectorAll("audio, video");
        if (w.navigator.mediaSession && w.navigator.mediaSession.playbackState === "playing") return true;
        for (var i = 0; i < ms.length; i++) if (!ms[i].paused) return true;
      } catch (e) {}
    }
    return false;
  }
  function idle() {
    if (playing()) return false;
    if (document.visibilityState !== "visible") return true;
    return Date.now() - lastInput > IDLE_MS && !(current && headerHidden[current] && !onSync);
  }
  function reloadIfIdle() { if (reloadWhenIdle && idle()) location.reload(); }
  // The ?v= number of each script in index.html (keys.js, apps.js, shell.js): a bigger one = a newer Desk.
  function numbers(html) { var n = {}, re = /src="([^"?]+)\?v=(\d+)"/g, m; while ((m = re.exec(html))) n[m[1]] = +m[2]; return n; }
  var mine = numbers(document.documentElement.innerHTML);
  function newer(n) { for (var k in n) if (n[k] > (mine[k] || 0)) return true; return false; }
  function checkForUpdate(atStart) {
    if (!/^https?:$/.test(location.protocol) || !navigator.onLine || typeof fetch !== "function") return;
    fetch("index.html?check=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      var n = numbers(html), tag = JSON.stringify(n);
      if (!newer(n)) return;
      if (atStart) try { if (sessionStorage.getItem("shell-reloaded") !== tag) { sessionStorage.setItem("shell-reloaded", tag); location.reload(); return; } } catch (e) {}
      reloadWhenIdle = true; reloadIfIdle();
    }).catch(function () {});
  }
  // Android's Back button (the Android app calls back()): Sync goes back to the app; in an app, what Escape does there
  // (closes an editor or a text; the app says it did by preventDefault), else the first app, where Desk opens.
  // False there: then the app goes to the background.
  function back() {
    if (onSync) { closeSync(); return true; }
    if (!current) return false;
    var f = made[current];
    try {
      var d = f.contentDocument, w = f.contentWindow, target = d.activeElement || d.body;
      if (!target.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))) return true;
    } catch (e) {}
    if (current === APPS[0].id) return false;
    show(APPS[0].id); return true;
  }
  window.shell = { updateReady: function () { reloadWhenIdle = true; reloadIfIdle(); }, version: SHELL_VERSION, back: back };
  setInterval(reloadIfIdle, 5000);
  var lastCheck = 0;
  function checkSoon() { if (Date.now() - lastCheck > 15000) { lastCheck = Date.now(); checkForUpdate(false); } }
  setInterval(checkSoon, 60000);
  window.addEventListener("online", checkSoon);
  window.addEventListener("focus", checkSoon);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") checkSoon(); else reloadIfIdle(); });

  // What needs you in each app (an app sends { shell: "badge", count } to this page; "sync": see Sync above). Shown
  // on its link in the bar, "Routine (3)" (in it too, like a mail app's Inbox (3)), so nothing waits unseen.
  var counts = {}, permissionState = "";
  // Moments you're surely up and using your phone: a task checked off ({ shell: "active" }) or Desk opened. Each
  // tells every app { shell: "nudge", woke } (woke: when you woke up, from { shell: "woke", at }), so a
  // daily reminder (Aims, Belongings) comes then, on top, not buried under notifications that came while you weren't looking.
  // Live: Desk keeps one connection to the worker (/live, worker.js) while it's open and showing. After a save from
  // any device (or the AI) it hears which file changed, and that app syncs now: a box checked, a setting changed or
  // something paused on one device shows on the others within a second or two. Coming back to Desk, every app syncs
  // at once (the connection sleeps while Desk is hidden). Without it (offline, an older worker) the apps' own checks
  // every few seconds still bring changes in.
  var sock = null, sockWait = 1000, sockTimer = 0, sockPing = 0;
  function liveURL() { var w = Keys.worker(), r = Keys.repo(); return w && r ? w.replace(/^http/, "ws") + "/live?repo=" + encodeURIComponent(r) : ""; }
  function hangUp() { clearTimeout(sockTimer); clearInterval(sockPing); if (sock) { var s = sock; sock = null; s.onclose = null; try { s.close(); } catch (e) {} } }
  function connect() {
    var u = liveURL();
    if (sock && sock.deskURL === u) return;
    hangUp();
    if (!u || document.visibilityState === "hidden" || navigator.onLine === false || typeof WebSocket === "undefined") return;
    var s; try { s = new WebSocket(u); } catch (e) { return; }
    sock = s; s.deskURL = u;
    s.onopen = function () { sockWait = 1000; clearInterval(sockPing); sockPing = setInterval(function () { try { s.send("ping"); } catch (e) {} }, 30000); Keys.shareNow(); for (var id in made) syncApp(id); };
    s.onmessage = function (e) { var m = null; try { m = JSON.parse(e.data); } catch (x) {} if (m && typeof m.file === "string") heard(m.file); };
    s.onclose = function () { if (sock !== s) return; sock = null; clearInterval(sockPing); sockTimer = setTimeout(connect, sockWait); sockWait = Math.min(sockWait * 2, 60000); };
  }
  // Whether the live signal is on now: the apps then check for changes themselves only rarely (keys.js pollDue).
  window.DeskLive = { on: function () { return !!(sock && sock.readyState === 1); } };
  function syncApp(id) { if (made[id]) try { made[id].contentWindow.postMessage({ shell: "sync-now" }, "*"); } catch (e) {} }
  function heard(file) {
    if (file === "data.json") { Keys.shareNow(); return; } // Desk's own file: the worker, the passcode, AI on or off
    var id = (/^apps\/([^/]+)\//.exec(file) || [])[1]; if (id) syncApp(id);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { connect(); for (var id in made) syncApp(id); } else hangUp(); });
  window.addEventListener("online", connect);
  Keys.onChange(connect);
  var woke = null, nudgeTimer = 0;
  // Which app is on screen, for an app that needs to know you see it (Aims and Belongings: you looked at the list).
  window.DeskShown = function () { return onSync ? null : current; };
  function nudge() { clearTimeout(nudgeTimer); for (var app in made) try { made[app].contentWindow.postMessage({ shell: "nudge", woke: woke }, "*"); } catch (e) {} }
  // Back after away (lock.js DeskHere: the first touch after 5 quiet minutes, or unlocking): every app hears it, with
  // when you left, and the daily reminders get their moment (nudge).
  if (window.DeskHere) DeskHere.onBack(function (from) { for (var app in made) try { made[app].contentWindow.postMessage({ shell: "back", from: from }, "*"); } catch (e) {} nudge(); });
  function nudgeSoon() { clearTimeout(nudgeTimer); nudgeTimer = setTimeout(nudge, 5000); } // the apps have opened and Routine has said when you woke
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") nudgeSoon(); });
  window.addEventListener("message", function (e) {
    var m = e.data; if (!m || (m.shell !== "badge" && m.shell !== "sync" && m.shell !== "open-app" && m.shell !== "native-permission" && m.shell !== "woke" && m.shell !== "active" && m.shell !== "ready" && m.shell !== "broken")) return;
    for (var id in made) if (made[id].contentWindow === e.source) {
      if (m.shell === "woke") { woke = isFinite(m.at) && m.at > 0 ? +m.at : null; return; }
      if (m.shell === "active") { nudge(); return; }
      // An app this browser can't run (look.js "broken"): Desk says Browser Too Old while it's the one open.
      if (m.shell === "broken") { if (!broken.hasOwnProperty(id)) broken[id] = String(m.error || ""); checkBroken(); return; } // the first error says what's missing
      if (m.shell === "ready") { if (!m.late) { delete broken[id]; checkBroken(); } if (loadState[id] === "drawing" || loadState[id] === "slow") { clearTimeout(loadTimers[id]); setLoad(id, "ready"); } return; }
      if (m.shell === "native-permission") { if (id === "routine" && ["default", "granted", "denied"].includes(m.permission)) { permissionState = m.permission; for (var app in made) if (app !== id) made[app].contentWindow.postMessage({ shell: "native-permission", permission: permissionState }, "*"); } return; }
      if (m.shell === "sync") { syncMessage(id, m); return; }
      if (m.shell === "open-app") { show(id); return; }
      counts[id] = Math.max(0, Math.floor(+m.count) || 0); render(); iconBadge(); return;
    }
  });
  // The total goes on Desk's own icon: the Dock or Home Screen (Mac/iPhone app), or the installed web app.
  var badgeShown = -1;
  function iconBadge() {
    var total = 0; for (var id in counts) total += counts[id];
    if (total === badgeShown) return; badgeShown = total;
    if (native()) { tell({ type: "badge", count: total }); return; }
    if (window.DeskWindows && typeof DeskWindows.badge === "function") { DeskWindows.badge(total); return; }
    try { if (navigator.setAppBadge) (total ? navigator.setAppBadge(total) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {}
  }
  // The Mac/iPhone app: messages go to it; it learns the apps (names and folders) from here, not from its own list.
  function native() { return !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.routine); }
  function tell(m) { try { window.webkit.messageHandlers.routine.postMessage(m); } catch (e) {} }
  if (native()) tell({ type: "apps", apps: APPS.map(function (a) { return { id: a.id, name: a.name, path: a.path }; }) });
  function label(name, n) { return n > 0 ? name + "\u00a0(" + n + ")" : name; }
  // Keep the copy in step with the app's selected tab and badge, without replacing
  // focused links on unrelated redraws. Tabs stay visible while a separate page bar
  // provides the editor title and actions.
  var fixedTabs = $("fixedTabs"), fixedTabsContent = $("fixedTabsContent"), shownTabs = "";
  function syncTabs() {
    var source = !onSync && tabSources[current];
    var visible = !!source;
    if (visible && shownTabs !== source.innerHTML) {
      var active = fixedTabs.contains(document.activeElement) ? document.activeElement.closest("[data-tab]") : null;
      var focusedTab = active && active.dataset.tab, focusedView = active && active.dataset.view;
      shownTabs = source.innerHTML; fixedTabsContent.innerHTML = shownTabs;
      if (focusedTab) {
        var tabs = fixedTabs.querySelectorAll("[data-tab]");
        for (var i = 0; i < tabs.length; i++) if (tabs[i].dataset.tab === focusedTab && tabs[i].dataset.view === focusedView) {
          if (!tabs[i].hasAttribute("href")) tabs[i].setAttribute("tabindex", "-1");
          tabs[i].focus(); break;
        }
      }
    }
    if (fixedTabs.hidden === visible) { fixedTabs.hidden = !visible; fit(); }
  }
  // The tabs go on the right of the page's name; on a phone too narrow for both, on a line of their own under it.
  // The name's line is as tall as the tabs, so the bar is as tall in every app, with tabs or without (index.html).
  var tabsBeside = $("tabsBeside"), tabsUnder = $("tabsUnder"), nameCell = $("barTitle").closest("table").parentNode;
  function placeTabs() {
    var tabs = fixedTabsContent.firstElementChild;
    var under = !fixedTabs.hidden && $("barTitle").offsetWidth + (tabs ? tabs.offsetWidth : 0) + 24 > bar.clientWidth;
    var where = under ? tabsUnder.cells[0] : tabsBeside;
    if (fixedTabs.parentNode !== where) {
      var focused = fixedTabs.contains(document.activeElement) ? document.activeElement : null;
      where.appendChild(fixedTabs); // the cell it goes in sets the side: right of the title, or the middle under it
      if (focused) focused.focus();
    }
    tabsUnder.hidden = !under; nameCell.height = under ? "" : "31";
  }
  fixedTabs.addEventListener("click", function (event) {
    var a = event.target.closest("[data-tab]"), source = tabSources[current];
    if (!a || !source) return;
    event.preventDefault();
    // Leave an open editor safely before switching tabs. Notes saves on return;
    // form drafts require confirmation, just as when leaving an app.
    var go = function () {
      var links = source.querySelectorAll("[data-tab]");
      for (var i = 0; i < links.length; i++) {
        if (links[i].dataset.tab === a.dataset.tab && links[i].dataset.view === a.dataset.view) { links[i].click(); break; }
      }
    };
    if (headerHidden[current]) leaveCurrent(go); else go();
  });
  // Each app identifies its screen heading. Keep the original controls in the app
  // (including form submitters), and forward clicks to them from the fixed copy.
  var fixedPage = $("fixedPage"), fixedPageContent = $("fixedPageContent"), shownPage = "";
  function syncPage() {
    var popup = null; try { popup = !onSync && made[current] && made[current].contentWindow.DeskModal; } catch (e) {} // an error page can't be read
    if (popup && popup.isOpen && popup.isOpen()) { pageSources[current] = null; if (!fixedPage.hidden) { fixedPage.hidden = true; fit(); } return; }
    var doc = !onSync && pageDocs[current], main = doc && doc.querySelector("main"), source = null;
    if (main) {
      var sections = main.children;
      for (var i = 0; i < sections.length; i++) if (sections[i].tagName === "SECTION" && !sections[i].hidden) {
        var candidate = sections[i].querySelector("[data-desk-heading]");
        if (candidate && (!candidate.hidden || candidate.hasAttribute("data-desk-pinned") || candidate.hasAttribute("data-desk-bare"))) source = candidate;
        break;
      }
    }
    if (dirtySection[current] && dirtySection[current].hidden) delete dirtySection[current];
    // Page/list controls belong in the scrolling content, not the fixed app header.
    // A currently selected tab already labels a page with no controls.
    if (!headerHidden[current]) {
      if (source && source.hasAttribute("data-desk-pinned")) {
        source.removeAttribute("data-desk-pinned"); source.hidden = false;
      }
      // The selected tab already says it: a heading with no controls is hidden (data-desk-bare), and shows again as
      // soon as it has one (Notes's folder: Back), never stuck hidden.
      var bare = !source || !source.querySelector("button:not([hidden]),a:not([hidden])");
      if (source && tabSources[current] && bare && !source.hidden) { source.hidden = true; source.setAttribute("data-desk-bare", ""); }
      else if (source && !bare && source.hasAttribute("data-desk-bare")) { source.hidden = false; source.removeAttribute("data-desk-bare"); }
      pageSources[current] = null;
      if (!fixedPage.hidden) { fixedPage.hidden = true; fit(); }
      return;
    }
    pageSources[current] = source;
    var clone, markup = "", visible = false;
    if (source) {
      if (!source.hasAttribute("data-desk-pinned")) { source.setAttribute("data-desk-pinned", ""); source.hidden = true; }
      clone = source.cloneNode(true); clone.hidden = false; clone.removeAttribute("data-desk-pinned");
      var controls = clone.querySelectorAll("button,a");
      for (var j = 0; j < controls.length; j++) controls[j].setAttribute("data-desk-action", j);
      // An already-visible selected tab is enough when a page header has no actions.
      var actions = Array.prototype.some.call(controls, function (c) { return !c.hidden && !c.closest("[hidden]"); });
      visible = actions || !(tabSources[current] && !headerHidden[current]);
      if (visible) markup = clone.outerHTML;
    }
    if (visible && shownPage !== markup) {
      var focused = fixedPage.contains(document.activeElement) ? document.activeElement.closest("[data-desk-action]") : null;
      var focusedAction = focused && focused.getAttribute("data-desk-action");
      shownPage = markup; fixedPageContent.innerHTML = markup;
      if (focusedAction != null) { var next = fixedPageContent.querySelector('[data-desk-action="' + focusedAction + '"]'); if (next && !next.disabled && !next.hidden) next.focus(); }
    }
    if (fixedPage.hidden === visible) { fixedPage.hidden = !visible; fit(); }
  }
  fixedPage.addEventListener("click", function (event) {
    var action = event.target.closest("[data-desk-action]"), source = pageSources[current];
    if (!action || !source) return;
    event.preventDefault();
    var original = source.querySelectorAll("button,a")[Number(action.getAttribute("data-desk-action"))];
    if (original && !original.disabled && !original.hidden) original.click();
  });
  function mark(link, text, on, href) {
    if (!link || (link.dataset.label === text && link.dataset.on === String(on))) return;
    link.dataset.label = text; link.dataset.on = String(on);
    if (window.DeskTab) DeskTab(link, on, text, href); else link.textContent = text;
    link.href = href; // still a link: the app you're in goes back to its start
  }
  // Shows the bar for what's open.
  function render() {
    checkBroken();
    var a = find(current);
    // The app you're in (or Sync) is marked like the current tab: bold, in a box (look.js, DeskTab).
    for (var j = 0; j < APPS.length; j++) mark(document.querySelector('#appLinks a[data-app="' + APPS[j].id + '"]'), label(APPS[j].name, counts[APPS[j].id] || 0), !onSync && APPS[j].id === current, "#" + APPS[j].id);
    mark($("syncLink"), "Sync", onSync, "#sync");
    syncView.hidden = !onSync; frames.hidden = onSync;
    var waiting = showLoad(a); showNet(a && !onSync ? loadState[a.id] : "");
    for (var k in made) made[k].hidden = onSync || k !== current || waiting;
    $("barTitle").textContent = onSync ? "Sync" : a ? a.name : NAME;
    document.title = onSync || !a ? NAME : a.name + " - " + NAME;
    showSync();
    syncTabs();
    syncPage();
    fit();
  }

  // Frame height = what's left of the screen under the bar (the whole screen without the bar).
  // Wide screens: Desk in a column right of the middle (see boxIn); phones and tablets upright: full width.
  var deskBox = $("deskBox");
  // Save a complete, versioned copy for first-refresh offline use. Remove only old workers under Desk,
  // not registrations belonging to other sites on this origin. The native apps keep their own copy.
  if (!native() && !window.DeskWindows && navigator.serviceWorker && /^https?:$/.test(location.protocol)) {
    var scope = new URL("./", location.href).href;
    navigator.serviceWorker.getRegistrations().then(function (rs) {
      return Promise.all(rs.filter(function (r) { return r.scope.indexOf(scope) === 0 && r.scope !== scope; }).map(function (r) { return r.unregister(); }));
    }).then(function () { return navigator.serviceWorker.register("offline-worker.js", {scope: "./", updateViaCache: "none"}); }).catch(function () {});
  }
  if (window.caches) caches.keys().then(function (ks) { ks.forEach(function (k) { if (k.indexOf("shell-offline-") !== 0 && !APPS.some(function (a) { return k.indexOf(a.id + "-") === 0; })) caches.delete(k); }); }).catch(function () {});
  // Wide screens (over 820): a white page and Desk in a 720-wide column as tall as the window, between two black lines
  // (3px, a popup's border), right of the middle like SodaGift's site: of the room left over, 65% goes on its left and
  // 35% on its right. On the left, when that's 320 or more: Desk's name, its apps and a code to open it on a phone
  // (sideFill); with less, the column sits in the middle. Phones and tablets upright: the whole screen.
  var BOX = 720, LINE = 1, SIDE = 320, page = $("deskPage"), cells = page.rows[0].cells, side = $("deskSide"), end = $("deskEnd");
  function boxIn() {
    var w = document.documentElement.clientWidth || window.innerWidth, wide = w > 820, room = wide ? w - BOX - 2 * LINE : 0, left = Math.round(room * 0.65);
    var set = function (el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
    if (left < SIDE) left = Math.floor(room / 2);
    for (var i = 0; i < cells.length; i++) if (cells[i] !== deskBox) cells[i].hidden = !wide;
    set(side, "width", String(left)); set(end, "width", String(room - left)); set(deskBox, "width", wide ? String(BOX) : "100%");
    set(page, "height", wide ? String(window.innerHeight) : "0");
    sideFill(wide && left >= SIDE);
    set(document.body, "bgcolor", wide ? "#ffffff" : "#f2f2f7");
  }
  // Desk's name (52px), its apps, and a code (qr.js) for the apps' download page (Keys.download()).
  function sideFill(show) {
    if (show && !side.firstChild) {
      var names = APPS.map(function (a) { return a.name; }), last = names.pop();
      var t = document.createElement("table"), td = t.insertRow().insertCell(), line = function () { td.appendChild(document.createElement("br")); };
      t.cellPadding = "16"; t.cellSpacing = "0"; td.align = "center";
      var big = document.createElement("font"); big.size = "7"; big.appendChild(document.createElement("b")).textContent = NAME; td.appendChild(big);
      if (last) { line(); line(); td.appendChild(document.createTextNode((names.length ? names.join(", ") + " and " + last : last) + ",")); line(); td.appendChild(document.createTextNode("in one place.")); }
      var url = Keys.download(), src = url && window.DeskQR ? DeskQR(url) : "";
      if (src) {
        var img = document.createElement("img"), n = String(DeskQR.modules(url) * 4);
        img.src = src; img.width = n; img.height = n; img.alt = "Code to get the " + NAME + " app";
        line(); line(); td.appendChild(img); line(); td.appendChild(document.createTextNode("Get the " + NAME + " app: point your phone's camera here."));
      }
      side.appendChild(t);
    }
    if (side.firstChild) side.firstChild.hidden = !show;
  }
  boxIn();
  function fit() {
    boxIn(); placeTabs();
    var top = frames.getBoundingClientRect().top + window.scrollY;
    var h = Math.max(100, window.innerHeight - top - 4);
    for (var id in made) made[id].height = String(h);
  }

  // Leaving the app you're in (then() goes on): its open editor closes, asking first when it has unsaved changes
  // (Cancel keeps you there, at its address).
  function leaveCurrent(then) {
    if (!current || onSync || !made[current]) { then(); return; }
    var id = current, dirty = dirtySection[id], unsaved = !!(dirty && !dirty.hidden);
    try { var told = made[id].contentWindow.deskUnsaved; if (!unsaved && typeof told === "function") unsaved = !!told(); } catch (e) {}
    var leave = function () {
      if (current !== id || onSync) return; // moved on meanwhile
      delete dirtySection[id];
      try { var reset = made[id].contentWindow.deskReset; if (typeof reset === "function") reset(); } catch (e) { return; }
      then();
    };
    if (unsaved) DeskLook.confirm("Discard unsaved changes?", leave, function () { if (current === id && !onSync) history.replaceState(null, "", "#" + id); });
    else leave();
  }
  var resetSync = function () {};
  var broken = {};
  function checkBroken() { if (!window.deskBroken) return; var why = !onSync && current && broken.hasOwnProperty(current) ? broken[current] : null; if (why != null) deskBroken(why); else deskFixed(); }
  function show(id) {
    var a = find(id); if (!a) return;
    if (current !== a.id) leaveCurrent(function () { enter(a); }); else enter(a);
  }
  function enter(a) {
    if (onSync) resetSync();
    current = a.id; onSync = false;
    if (location.hash !== "#" + a.id) history.replaceState(null, "", "#" + a.id);
    var f = frameFor(a);
    render();
    try { f.contentWindow.focus(); } catch (e) {}
  }
  function openSync() {
    leaveCurrent(function () {
      onSync = true; Keys.check(); // Sync shows what's true now
      if (location.hash !== "#sync") history.replaceState(null, "", "#sync");
      render();
    });
  }
  function closeSync() { if (current || APPS.length) show(current || APPS[0].id); }
  // The first app: where Desk opens, and where an old address (#apps, the page of apps there used to be) goes.
  function first() { if (APPS.length) show(current || APPS[0].id); else openSync(); }

  // Escape leaves Sync, unless it closed a popup on Sync (modal.js takes it first).
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && onSync && !e.defaultPrevented && !(window.DeskModal && DeskModal.isOpen())) closeSync(); });
  window.addEventListener("hashchange", function () {
    var id = location.hash.slice(1);
    if (id === "sync") { if (!onSync) openSync(); } else if (!route(id) && id === "apps") first();
  });
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 300); });

  // Start: the app the address names (#notes, or a notification's tap), Sync (#sync), else the first app.
  buildBar();
  lastCheck = Date.now(); checkForUpdate(true);
  var start = location.hash.slice(1);
  if (!route(start)) { if (start === "sync") openSync(); else first(); }
  nudgeSoon(); connect();
  // The other apps open quietly in the background, so their reminders and syncing run too.
  setTimeout(function () { APPS.forEach(frameFor); render(); }, PRELOAD_MS);
})();
