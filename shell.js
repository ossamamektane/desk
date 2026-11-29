// Desk's shell: the bar, the Apps page, and one frame per app.
// Apps stay separate: each runs in its own frame from its own folder, with its own storage and sync.
// The shell never calls app code. The bar always stays on top (also in an editor or while reading), so you
// always see which app you're in: bar = the app, the heading under it = where you are in the app.
// The shell only watches an app's <header>: hidden there = an editor or a text is open, so no update reload then.
//
// Bar in an app: Apps (left) · the app's name (big: the biggest words on screen). On Apps: Desk.
// Apps lists every app; tapping one opens it (the open one too). Desk always opens on Apps.
// The frame has no title (Mac shows titles as a floating tip); aria-label names it for VoiceOver.
(function () {
  "use strict";
  // Desk's name: the page's title (tools/names.py writes it there from manifest.json).
  var NAME = document.title;
  // The version is the ?v= number on shell.js in index.html. The build sets every ?v= by itself (tools/versions.py).
  var SHELL_VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
  var APPS = window.CONSIGLIERE_APPS || [], PRELOAD_MS = 1500;
  // Desk always opens on Apps now (no "Open at Start", no last app): the old saved choices are removed.
  ["righthand-app", "righthand-prev", "righthand-start", "consigliere-app", "consigliere-prev", "consigliere-start"].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  var $ = function (id) { return document.getElementById(id); };
  var bar = $("bar"), home = $("home"), frames = $("frames");
  var current = null, onHome = false, made = {}, headerHidden = {};

  function find(id) { for (var i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i]; return null; }

  // Apps page: two per row, each app a white box with a thin gray line around it (its own small table: border and
  // bordercolor, no CSS), its name as a link (it goes somewhere). The whole box opens the app. An odd last app keeps
  // its half (an empty half next to it). Leaving Apps = tapping an app (Escape too), so there's no Done button.
  function buildHome() {
    var grid = $("appsGrid"), row = null;
    grid.textContent = "";
    APPS.forEach(function (a, i) {
      if (i % 2 === 0) row = grid.insertRow();
      var cell = row.insertCell(); cell.width = "50%";
      var box = document.createElement("table"); box.width = "100%"; box.border = "1"; box.setAttribute("bordercolor", "#c6c6c8"); box.frame = "box"; box.rules = "none";
      box.cellPadding = "8"; box.cellSpacing = "0"; box.bgColor = "#ffffff"; cell.appendChild(box);
      var inside = box.insertRow().insertCell(); inside.align = "center"; inside.height = "90";
      var link = document.createElement("a"); link.href = "#" + a.id; link.dataset.app = a.id;
      var big = document.createElement("font"); big.size = "5"; big.appendChild(document.createElement("b")); link.appendChild(big);
      // Under the name: how its sync is going, in a few words (like the line under a widget's title).
      var line = document.createElement("small"); line.dataset.tile = a.id; line.textContent = "\u00a0";
      inside.appendChild(link); inside.appendChild(document.createElement("br")); inside.appendChild(line);
      cell.addEventListener("click", function (e) { e.preventDefault(); show(a.id); });
    });
    if (APPS.length % 2 === 1 && row) row.insertCell().width = "50%";
    if (!APPS.length) grid.insertRow().insertCell().textContent = "No apps.";
    buildSync();
  }

  // ---------- Sync (Apps page) ----------
  // The GitHub token is entered here once per device (keys.js keeps it; never in the code). The repository is found by
  // itself (keys.js). Each app sends how its sync is going: { consigliere: "sync", state, text }, state = ok | syncing |
  // off | offline | bad. Its box says it in a few words; a problem also gets a row here with the whole sentence and
  // Try Again, which asks that app to sync now ({ consigliere: "sync-now" }).
  var syncInfo = {};
  var SHORT = { syncing: "Syncing...", off: "Sync Off", offline: "Offline", bad: "Not Syncing" };
  var REPO_PROBLEM = { finding: "Looking...", token: "Check the token", none: "None this token can save to", offline: "Offline", server: "Couldn't reach GitHub" };
  function buildSync() {
    var end = $("syncEnd");
    APPS.forEach(function (a) {
      var row = document.createElement("tr"), left = row.insertCell(), right = row.insertCell();
      row.hidden = true; row.dataset.problem = a.id;
      left.width = "100%"; left.appendChild(document.createTextNode(a.name)); left.appendChild(document.createElement("br"));
      left.appendChild(document.createElement("small"));
      right.align = "right"; right.noWrap = true;
      var again = document.createElement("button"); again.type = "button"; again.textContent = "Try Again";
      again.addEventListener("click", function () { var f = made[a.id]; if (f) try { f.contentWindow.postMessage({ consigliere: "sync-now" }, "*"); } catch (e) {} });
      right.appendChild(again);
      end.parentNode.insertBefore(row, end);
    });
    var fillToken = Keys.field($("tokenInput"), $("tokenSave"), $("tokenNote"), Keys.token, function (v) { Keys.save("token", v); },
      function () { return Keys.token() ? "Saved on this device. Every app uses it." : "Not set: sync is off on this device."; });
    Keys.onChange(function () { fillToken(); showSync(); });
    buildPassword();
    showSync();
  }
  // Password (keys.js): the token saved locked with it, so a new device needs only the password.
  // No token here: Unlock gets it. A token here: Save sets the password (or changes it). A result stays until you type.
  var OFF = { offline: "Offline. Try again when you're back online.", server: "Couldn't reach GitHub. Try again later.", repo: "The repository isn't known yet. Enter the token above." };
  var PASS = {
    unlock: { ok: "Unlocked. The token is on this device now.", wrong: "Wrong password.", none: "None saved yet. Enter the token above." },
    save: { ok: "Saved. A new device needs only this password.", taken: "Another device had a newer token. It's used here now.", token: "GitHub didn't accept the token. Check it above." }
  };
  function buildPassword() {
    var input = $("passInput"), button = $("passButton"), note = $("passNote"), result = "";
    var mode = function () { return Keys.token() ? "save" : "unlock"; };
    function show() {
      var m = mode(), st = Keys.lockState(), v = input.value;
      button.textContent = m === "save" ? "Save" : "Unlock";
      input.setAttribute("autocomplete", m === "save" ? "new-password" : "current-password");
      button.disabled = st.busy || (m === "save" ? v.length < 8 : !v);
      note.textContent = st.busy ? (m === "save" ? "Saving..." : "Unlocking...") : result ||
        (m === "unlock" ? (st.saved === false ? PASS.unlock.none : "Saved one on another device? Enter it here instead of the token.") :
        v && v.length < 8 ? "At least 8 characters." : st.saved ? (st.key ? PASS.save.ok : "Saved on another device. Enter it to use it here too.") : "Optional. With one, a new device needs only the password.");
    }
    input.addEventListener("input", function () { result = ""; show(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!button.disabled) button.click(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); input.value = ""; result = ""; show(); input.blur(); }
    });
    button.addEventListener("click", function () {
      var m = mode(), work = m === "save" ? Keys.lock(input.value) : Keys.unlock(input.value);
      result = ""; show();
      work.then(function (r) { result = PASS[m][r] || OFF[r] || ""; if (r === "ok" || r === "taken") input.value = ""; show(); });
    });
    Keys.onChange(show); show();
  }
  function showSync() {
    $("repoText").textContent = !Keys.token() ? "Needs the token" : Keys.repo() || REPO_PROBLEM[Keys.problem()] || "Looking...";
    APPS.forEach(function (a) {
      var i = syncInfo[a.id] || {}, tile = document.querySelector('[data-tile="' + a.id + '"]'), row = document.querySelector('[data-problem="' + a.id + '"]');
      if (tile) tile.textContent = i.short || "\u00a0";
      if (row) { row.hidden = i.state !== "bad"; row.querySelector("small").textContent = i.text || ""; }
    });
  }
  // A message from an app's frame about its sync. "Syncing..." doesn't replace "Synced just now" (no flicker every minute).
  function syncMessage(id, m) {
    var before = syncInfo[id] || {}, state = String(m.state || ""), text = String(m.text || "");
    var short = state === "ok" ? text.replace(/\.$/, "") : state === "syncing" && before.state === "ok" ? before.short : SHORT[state] || "";
    syncInfo[id] = { state: state === "syncing" && before.state === "ok" ? "ok" : state, text: text, short: short };
    if (state === "bad" && before.state !== "bad") Keys.check(); // another device may have saved a newer token
    showSync();
  }

  // One frame per app, made the first time it's needed and kept (Reader keeps playing, Routine keeps its reminders).
  function frameFor(a) {
    if (made[a.id]) return made[a.id];
    var f = document.createElement("iframe");
    // ?v= is the app's version (apps.js, set by the build): a changed app has a new address, so its newest page
    // comes at once, and an unchanged one may come from the browser's cache (faster). Its files have ?v= numbers too.
    f.src = address(a); f.setAttribute("aria-label", a.name); f.name = a.id; f.width = "100%"; f.setAttribute("frameborder", "0");
    f.setAttribute("allow", "autoplay; clipboard-read; clipboard-write");
    f.hidden = true; made[a.id] = f;
    f.addEventListener("load", function () { if (!missing(a, f)) { watch(a.id, f); listen(f); } fit(); });
    frames.appendChild(f);
    return f;
  }

  function address(a, fresh) { return a.path + (/^https?:$/.test(location.protocol) ? "?v=" + (fresh || !a.v ? Date.now() : a.v) : ""); }
  // The app's page didn't come (its folder isn't on the site, or "Page not found"): says so in its place.
  function missing(a, f) {
    var d; try { d = f.contentDocument; } catch (e) { return false; }
    if (d && d.body && d.body.children.length && !/not found/i.test(d.title || "")) return false;
    if (!d || !d.body) return true;
    d.title = a.name;
    d.body.innerHTML = '<p align="center"><b></b><br><small></small></p><p align="center"><button type="button">Try Again</button></p>';
    d.querySelector("b").textContent = a.name + " Didn't Open";
    d.querySelector("small").textContent = "Its folder (" + a.path + ") isn't on the site yet. Upload it to GitHub, then tap Try Again.";
    d.querySelector("button").addEventListener("click", function () { f.src = address(a, true); });
    headerHidden[a.id] = false; render();
    return true;
  }

  // Watches the app's <header>: hidden = an editor or a text is open (Desk waits to update). Fails quietly.
  function watch(id, f) {
    headerHidden[id] = false;
    try {
      var doc = f.contentDocument, h = doc && doc.querySelector("header");
      if (h) {
        var check = function () { headerHidden[id] = !!h.hidden; render(); };
        new MutationObserver(check).observe(h, { attributes: true, attributeFilter: ["hidden"] });
        headerHidden[id] = !!h.hidden;
      }
    } catch (e) {}
    render();
  }

  // ---------- Updates (no old copies) ----------
  // At start, every minute, when Desk comes back and when the internet comes back, the shell asks for index.html (never
  // from a cache). A newer script number (keys.js, apps.js, shell.js) reloads Desk: right away at start, otherwise as
  // soon as it's idle: nothing touched for 10 seconds, no editor or text open (bar showing) and nothing playing.
  // Any change to an app gives it a new version in apps.js (the build does it), so apps.js's number changes too: one
  // check covers Desk and every app. Each app also updates itself (Routine: checkForUpdate; Reader: its offline helper).
  // The Mac and iPhone apps call consigliere.updateReady() when they have downloaded a new copy.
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
    return Date.now() - lastInput > IDLE_MS && !(current && headerHidden[current] && !onHome);
  }
  function reloadIfIdle() { if (reloadWhenIdle && idle()) location.reload(); }
  // The ?v= number of each script in index.html (keys.js, apps.js, shell.js): a bigger one = a newer Desk.
  function numbers(html) { var n = {}, re = /src="([^"?]+)\?v=(\d+)"/g, m; while ((m = re.exec(html))) n[m[1]] = +m[2]; return n; }
  var mine = numbers(document.documentElement.innerHTML);
  function newer(n) { for (var k in n) if (n[k] > (mine[k] || 0)) return true; return false; }
  function checkForUpdate(atStart) {
    if (!/^https?:$/.test(location.protocol) || !navigator.onLine) return;
    fetch("index.html?check=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      var n = numbers(html), tag = JSON.stringify(n);
      if (!newer(n)) return;
      if (atStart && sessionStorage.getItem("consigliere-reloaded") !== tag) { sessionStorage.setItem("consigliere-reloaded", tag); location.reload(); return; }
      reloadWhenIdle = true; reloadIfIdle();
    }).catch(function () {});
  }
  // Android's Back button (the Android app calls back()): what Escape does in the app (closes an editor or a text;
  // the app says it did by preventDefault), else Apps. False on Apps: then the app goes to the background.
  function back() {
    if (onHome || !current) return false;
    var f = made[current];
    try {
      var d = f.contentDocument, w = f.contentWindow, target = d.activeElement || d.body;
      if (!target.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))) return true;
    } catch (e) {}
    openHome(); return true;
  }
  window.consigliere = { updateReady: function () { reloadWhenIdle = true; reloadIfIdle(); }, version: SHELL_VERSION, back: back };
  setInterval(reloadIfIdle, 5000);
  var lastCheck = 0;
  function checkSoon() { if (Date.now() - lastCheck > 15000) { lastCheck = Date.now(); checkForUpdate(false); } }
  setInterval(checkSoon, 60000);
  window.addEventListener("online", checkSoon);
  window.addEventListener("focus", checkSoon);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") checkSoon(); else reloadIfIdle(); });

  // What needs you in each app (an app sends { consigliere: "badge", count } to this page; "sync": see Sync above). Shown as
  // "Apps (3)" for the apps you're not in, and "Routine (3)" on the Apps page, so nothing waits unseen.
  var counts = {};
  window.addEventListener("message", function (e) {
    var m = e.data; if (!m || (m.consigliere !== "badge" && m.consigliere !== "sync")) return;
    for (var id in made) if (made[id].contentWindow === e.source) {
      if (m.consigliere === "sync") { syncMessage(id, m); return; }
      counts[id] = Math.max(0, Math.floor(+m.count) || 0); render(); iconBadge(); return;
    }
  });
  // The total goes on Desk's own icon: the Dock or Home Screen (Mac/iPhone app), or the installed web app.
  var badgeShown = -1;
  function iconBadge() {
    var total = 0; for (var id in counts) total += counts[id];
    if (total === badgeShown) return; badgeShown = total;
    if (native()) { tell({ type: "badge", count: total }); return; }
    try { if (navigator.setAppBadge) (total ? navigator.setAppBadge(total) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {}
  }
  // The Mac/iPhone app: messages go to it; it learns the apps (names and folders) from here, not from its own list.
  function native() { return !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.routine); }
  function tell(m) { try { window.webkit.messageHandlers.routine.postMessage(m); } catch (e) {} }
  if (native()) tell({ type: "apps", apps: APPS.map(function (a) { return { id: a.id, name: a.name, path: a.path }; }) });
  function label(name, n) { return n > 0 ? name + " (" + n + ")" : name; }
  // Shows the bar for what's open.
  function render() {
    var a = find(current), others = 0;
    for (var k2 in counts) if (k2 !== current) others += counts[k2];
    $("appsButton").textContent = label("Apps", others);
    for (var j = 0; j < APPS.length; j++) { var bt = document.querySelector('#appsGrid a[data-app="' + APPS[j].id + '"] b'); if (bt) bt.textContent = label(APPS[j].name, counts[APPS[j].id] || 0); }
    home.hidden = !onHome; frames.hidden = onHome;
    for (var k in made) made[k].hidden = onHome || k !== current;
    $("appsButton").hidden = onHome;
    $("barTitle").textContent = onHome || !a ? NAME : a.name;
    document.title = onHome || !a ? NAME : a.name;
    showSync();
    fit();
  }

  // Frame height = what's left of the screen under the bar (the whole screen without the bar).
  function fit() {
    var top = frames.getBoundingClientRect().top + window.scrollY;
    var h = Math.max(100, window.innerHeight - top - 4);
    for (var id in made) made[id].height = String(h);
  }

  function show(id) {
    var a = find(id); if (!a) return;
    current = a.id; onHome = false;
    if (location.hash !== "#" + a.id) history.replaceState(null, "", "#" + a.id);
    var f = frameFor(a);
    render();
    try { f.contentWindow.focus(); } catch (e) {}
  }
  function openHome() {
    onHome = true;
    if (location.hash !== "#apps") history.replaceState(null, "", "#apps");
    render();
  }
  function closeHome() { if (current) show(current); }

  $("appsButton").addEventListener("click", function (e) { e.preventDefault(); openHome(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && onHome && current) closeHome(); });
  window.addEventListener("hashchange", function () { var id = location.hash.slice(1); if (id === "apps") { if (!onHome) openHome(); } else if (find(id) && (id !== current || onHome)) show(id); });
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 300); });

  // Start: Apps, always (you pick where to go). Only an address naming an app (#reader, or a notification's tap) opens that app.
  buildHome();
  lastCheck = Date.now(); checkForUpdate(true);
  if (find(location.hash.slice(1))) show(location.hash.slice(1)); else openHome();
  // The other apps open quietly in the background, so their reminders and syncing run too.
  setTimeout(function () { APPS.forEach(frameFor); render(); }, PRELOAD_MS);
})();
