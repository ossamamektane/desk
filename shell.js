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
  // Desk's name: the page's title .
  var NAME = document.title;
  // The version is the ?v= number on shell.js in index.html. The build sets every ?v= by itself (tools/versions.py).
  var SHELL_VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
  var APPS = window.CONSIGLIERE_APPS || [], PRELOAD_MS = 1500;
  // Desk always opens on Apps now (no "Open at Start", no last app): the old saved choices are removed.
  ["righthand-app", "righthand-prev", "righthand-start", "consigliere-app", "consigliere-prev", "consigliere-start"].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  var $ = function (id) { return document.getElementById(id); };
  var bar = $("bar"), home = $("home"), frames = $("frames");
  var current = null, onHome = false, made = {}, headerHidden = {}, tabSources = {}, pageDocs = {}, pageSources = {}, dirtySection = {};

  function find(id) { for (var i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i]; return null; }

  // One compact, keyboard-accessible list, using the same rows as the apps.
  function buildHome() {
    var grid = $("appsGrid"); grid.textContent = "";
    grid.cellSpacing = "0"; grid.cellPadding = "8"; grid.bgColor = "#ffffff";
    grid.frame = "below"; grid.rules = "rows"; grid.setAttribute("bordercolor", "#c6c6c8");
    // Match the Sync section: a neutral heading with a divider above the first row.
    var heading = grid.insertRow().insertCell(); heading.colSpan = 2; heading.bgColor = "#f2f2f7"; heading.vAlign = "bottom"; heading.height = "40";
    var headingLabel = document.createElement("small"); headingLabel.textContent = "APPS"; heading.appendChild(headingLabel);
    APPS.forEach(function (a) {
      var row = grid.insertRow(), name = row.insertCell(), status = row.insertCell();
      name.width = "100%"; status.align = "right"; status.noWrap = true;
      var link = document.createElement("a"); link.href = "#" + a.id; link.dataset.app = a.id;
      link.appendChild(document.createElement("b")); name.appendChild(link);
      var line = document.createElement("small"); line.dataset.tile = a.id; status.appendChild(line);
      link.addEventListener("click", function (e) { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); show(a.id); } });
    });
    if (!APPS.length) grid.insertRow().insertCell().textContent = "No apps.";
    $("appsCount").textContent = APPS.length + (APPS.length === 1 ? " App" : " Apps");
    buildSync();
  }

  // ---------- Sync (Apps page) ----------
  // The worker's address is entered here once, for every device (keys.js saves it in Desk's file). The GitHub token
  // is in the worker, never on a device: its row says if it works, and what to do if not. The repository is found by
  // itself (keys.js). Each app sends how its sync is going: { consigliere: "sync", state, text }, state = ok | syncing |
  // off | offline | bad. Its box says it in a few words; a problem also gets a row here with the whole sentence and
  // Try Again, which asks that app to sync now ({ consigliere: "sync-now" }).
  var syncInfo = {};
  var SHORT = { syncing: "Syncing...", off: "Sync Off", offline: "Offline", bad: "Not Syncing" };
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
    old: ["Worker is older", "Paste the new apps/notes/worker.js " + CLOUDFLARE + "Edit code, then Deploy."],
    offline: ["Offline"], unreached: ["Not reached", "Check the worker's address above."], server: ["Couldn't reach GitHub"]
  };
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
    var input = $("workerInput"), button = $("workerSave");
    var workerAddress = function () { return Keys.worker().replace(/^https?:\/\//i, ""); };
    var fillWorker = Keys.field(input, button, $("workerNote"), workerAddress, function (v) { Keys.save("worker", v.replace(/^https?:\/\//i, "")); },
      function () { return !Keys.worker() ? "Not set. Sync and AI voices need it." : Keys.everywhere() ? "" : "Only this device, until the token works."; });
    // It can be replaced, not removed (every device uses it): an empty box can't be saved.
    input.addEventListener("input", function () { if (!input.value.trim()) button.disabled = true; });
    Keys.onChange(function () { fillWorker(); showSync(); });
    showSync();
  }
  function showSync() {
    var w = Keys.worker(), t = TOKEN[Keys.tokenState()] || TOKEN.server, name = w.replace(/^https?:\/\//, "").split(".")[0];
    var fill = function (x) { return x.replace(/NAME/g, name).replace(/REPO/g, Keys.repo()); };
    $("tokenText").textContent = fill(t[0]); $("tokenNote").textContent = t[1] ? fill(t[1]) : ""; $("tokenHelp").hidden = !t[1];
    $("repoText").textContent = !w ? "Needs the worker" : Keys.repo() || REPO_PROBLEM[Keys.problem()] || "Looking...";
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
    if (state === "bad" && before.state !== "bad") Keys.check(); // the worker may have changed (another device), or its token
    showSync();
  }

  // One frame per app, made the first time it's needed and kept (Notes keeps playing, Routine keeps its reminders).
  function frameFor(a) {
    if (made[a.id]) return made[a.id];
    var f = document.createElement("iframe");
    // ?v= is the app's version (apps.js, set by the build): a changed app has a new address, so its newest page
    // comes at once, and an unchanged one may come from the browser's cache (faster). Its files have ?v= numbers too.
    f.src = address(a); f.setAttribute("aria-label", a.name); f.name = a.id; f.width = "100%"; f.setAttribute("frameborder", "0");
    f.setAttribute("allow", "autoplay; clipboard-read; clipboard-write");
    f.hidden = true; made[a.id] = f; loading(a);
    f.addEventListener("load", function () { delete tabSources[a.id]; delete pageDocs[a.id]; delete pageSources[a.id]; if (!arrived(a, f)) return; if (!missing(a, f)) { watch(a.id, f); listen(f); if (permissionState) f.contentWindow.postMessage({ consigliere: "native-permission", permission: permissionState }, "*"); } fit(); });
    frames.appendChild(f);
    return f;
  }

  // ---------- Opening an app ----------
  // Until its page arrives, the app's place says what's happening instead of staying blank:
  // "Opening..." after a moment, a note when there's no internet (it opens by itself once there is),
  // or Try Again when it takes too long or fails. Apps that already opened keep working offline.
  var loadState = {}, loadTimers = {}, LOAD_TEXT = {
    loading: function (a) { return ["Opening " + a.name + "...", ""]; },
    slow: function (a) { return [a.name + " Is Taking a While", "Check your internet connection, or try again."]; },
    offline: function (a) { return [(window.DeskNet && DeskNet.title) || "No Internet Connection", a.name + " will open by itself when you're back online."]; },
    failed: function (a) { return [a.name + " Couldn't Open", "Something went wrong while loading it."]; }
  };
  function setLoad(id, state) { if (loadState[id] === state) return; loadState[id] = state; if (id === current) render(); }
  function loading(a) {
    clearTimeout(loadTimers[a.id]); loadState[a.id] = "starting";
    loadTimers[a.id] = setTimeout(function () {
      if (loadState[a.id] !== "starting") return; setLoad(a.id, navigator.onLine === false ? "offline" : "loading");
      loadTimers[a.id] = setTimeout(function () { if (loadState[a.id] === "loading") setLoad(a.id, "slow"); }, 15000);
    }, 400);
  }
  function retry(a) { var f = made[a.id]; if (!f) return; loading(a); f.src = address(a, true); render(); }
  // A browser's own error page (no internet, server down) can't be read from here: that counts as not arrived.
  // A readable but empty page is a missing folder, which missing() explains.
  function arrived(a, f) {
    clearTimeout(loadTimers[a.id]);
    var d = null, readable = true; try { d = f.contentDocument; } catch (e) { readable = false; }
    var web = /^https?:$/.test(location.protocol);
    if (web && (!readable || !d)) {
      setLoad(a.id, navigator.onLine === false ? "offline" : "failed"); return false;
    }
    setLoad(a.id, "ready"); return true;
  }
  function showLoad(a) {
    var box = $("appState"), state = a && !onHome ? loadState[a.id] : "ready", text = LOAD_TEXT[state];
    if (!text) { if (!box.hidden) box.hidden = true; return false; }
    var t = text(a), key = state + a.id;
    if (box.getAttribute("data-state") !== key) {
      box.setAttribute("data-state", key);
      box.innerHTML = '<p>&nbsp;</p><p align="center"><b><font size="4"></font></b><br><small></small></p><p align="center"></p>';
      box.querySelector("font").textContent = t[0]; box.querySelector("small").textContent = t[1];
      if (state !== "loading") {
        var again = document.createElement("button"); again.type = "button"; again.textContent = "Try Again";
        again.addEventListener("click", function () { retry(a); }); box.lastChild.appendChild(again);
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
    d.querySelector("button").addEventListener("click", function () { retry(a); });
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
          new MutationObserver(function () { if (current === id && !onHome) syncTabs(); }).observe(source, { attributes: true, childList: true, characterData: true, subtree: true });
        } else delete tabSources[id];
        var check = function () { headerHidden[id] = !!h.hidden; render(); };
        new MutationObserver(check).observe(h, { attributes: true, attributeFilter: ["hidden"] });
        headerHidden[id] = !!h.hidden;
      } else delete tabSources[id];
      var main = doc && doc.querySelector("main");
      if (main) {
        pageDocs[id] = doc;
        // Track user edits in forms so leaving cannot silently discard a draft. Notes
        // write directly and do not use a form, so their editor saves normally.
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
        new MutationObserver(function () { if (current === id && !onHome) syncPage(); }).observe(main, { attributes: true, childList: true, characterData: true, subtree: true });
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
    if (!/^https?:$/.test(location.protocol) || !navigator.onLine || typeof fetch !== "function") return;
    fetch("index.html?check=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      var n = numbers(html), tag = JSON.stringify(n);
      if (!newer(n)) return;
      if (atStart) try { if (sessionStorage.getItem("consigliere-reloaded") !== tag) { sessionStorage.setItem("consigliere-reloaded", tag); location.reload(); return; } } catch (e) {}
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
  var counts = {}, permissionState = "";
  window.addEventListener("message", function (e) {
    var m = e.data; if (!m || (m.consigliere !== "badge" && m.consigliere !== "sync" && m.consigliere !== "open-app" && m.consigliere !== "native-permission")) return;
    for (var id in made) if (made[id].contentWindow === e.source) {
      if (m.consigliere === "native-permission") { if (id === "routine" && ["default", "granted", "denied"].includes(m.permission)) { permissionState = m.permission; for (var app in made) if (app !== id) made[app].contentWindow.postMessage({ consigliere: "native-permission", permission: permissionState }, "*"); } return; }
      if (m.consigliere === "sync") { syncMessage(id, m); return; }
      if (m.consigliere === "open-app") { show(id); return; }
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
  // Keep the copy in step with the app's selected tab and badge, without replacing
  // focused links on unrelated redraws. Tabs stay visible while a separate page bar
  // provides the editor title and actions.
  var fixedTabs = $("fixedTabs"), fixedTabsContent = $("fixedTabsContent"), shownTabs = "";
  function syncTabs() {
    var source = !onHome && tabSources[current];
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
    // One divider below the complete header: below tabs when present, otherwise below the app bar.
    $("barTable").setAttribute("frame", visible ? "void" : "below");
  }
  fixedTabs.addEventListener("click", function (event) {
    var a = event.target.closest("[data-tab]"), source = tabSources[current];
    if (!a || !source) return;
    event.preventDefault();
    // Leave an open editor safely before switching tabs. Notes saves on return;
    // form drafts require confirmation, just as when leaving an app.
    if (headerHidden[current] && !leaveCurrent()) return;
    var links = source.querySelectorAll("[data-tab]");
    for (var i = 0; i < links.length; i++) {
      if (links[i].dataset.tab === a.dataset.tab && links[i].dataset.view === a.dataset.view) { links[i].click(); break; }
    }
  });
  // Each app identifies its screen heading. Keep the original controls in the app
  // (including form submitters), and forward clicks to them from the fixed copy.
  var fixedPage = $("fixedPage"), fixedPageContent = $("fixedPageContent"), shownPage = "";
  function syncPage() {
    var popup = null; try { popup = !onHome && made[current] && made[current].contentWindow.DeskModal; } catch (e) {} // an error page can't be read
    if (popup && popup.isOpen && popup.isOpen()) { pageSources[current] = null; if (!fixedPage.hidden) { fixedPage.hidden = true; fit(); } return; }
    var doc = !onHome && pageDocs[current], main = doc && doc.querySelector("main"), source = null;
    if (main) {
      var sections = main.children;
      for (var i = 0; i < sections.length; i++) if (sections[i].tagName === "SECTION" && !sections[i].hidden) {
        var candidate = sections[i].querySelector("[data-desk-heading]");
        if (candidate && (!candidate.hidden || candidate.hasAttribute("data-desk-pinned"))) source = candidate;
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
      if (source && tabSources[current] && !source.querySelector("button:not([hidden]),a:not([hidden])")) source.hidden = true;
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
  // Shows the bar for what's open.
  function render() {
    var a = find(current), others = 0;
    for (var k2 in counts) if (k2 !== current) others += counts[k2];
    $("appsButton").textContent = label("Apps", others);
    for (var j = 0; j < APPS.length; j++) { var bt = document.querySelector('#appsGrid a[data-app="' + APPS[j].id + '"] b'); if (bt) bt.textContent = label(APPS[j].name, counts[APPS[j].id] || 0); }
    home.hidden = !onHome; frames.hidden = onHome;
    var waiting = showLoad(a); showNet(a && !onHome ? loadState[a.id] : "");
    for (var k in made) made[k].hidden = onHome || k !== current || waiting;
    $("appsButton").hidden = onHome;
    $("barTitle").textContent = onHome || !a ? NAME : a.name;
    document.title = onHome || !a ? NAME : a.name;
    showSync();
    syncTabs();
    syncPage();
    fit();
  }

  // Frame height = what's left of the screen under the bar (the whole screen without the bar).
  // Wide screens: Desk in a box in the middle (see boxIn); phones and tablets upright: full width.
  var deskBox = $("deskBox");
  // Old versions' service workers and saved copies (Notes and Routine had them): removed, so pages always come fresh.
  if (navigator.serviceWorker) navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
  if (window.caches) caches.keys().then(function (ks) { ks.forEach(function (k) { caches.delete(k); }); }).catch(function () {});
  // Wide: a white page with space above and below, and Desk in a 720-wide box with a line all around, as tall as the window.
  var GAP = 24, boxTd = deskBox.rows[0].cells[0];
  function boxIn() {
    var wide = window.innerWidth > 820, b = document.body, set = function (el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
    set(deskBox, "width", wide ? "720" : "100%"); set(deskBox, "frame", wide ? "box" : "void");
    set(deskBox, "height", wide ? String(window.innerHeight - 2 * GAP - 2) : "0");
    set(b, "bgcolor", wide ? "#ffffff" : "#f2f2f7"); set(boxTd, "bgcolor", "#f2f2f7");
    var m = wide ? String(GAP) : "0"; set(b, "topmargin", m); set(b, "marginheight", m);
  }
  boxIn();
  function fit() {
    boxIn();
    var top = frames.getBoundingClientRect().top + window.scrollY;
    var h = Math.max(100, window.innerHeight - top - 4 - (window.innerWidth > 820 ? GAP + 3 : 0));
    for (var id in made) made[id].height = String(h);
  }

  function leaveCurrent() {
    if (!current || onHome || !made[current]) return true;
    var dirty = dirtySection[current];
    if (dirty && !dirty.hidden && !window.confirm("Discard unsaved changes?")) {
      history.replaceState(null, "", "#" + current); return false;
    }
    delete dirtySection[current];
    try { var reset = made[current].contentWindow.deskReset; if (typeof reset === "function") reset(); } catch (e) { return false; }
    return true;
  }
  function show(id) {
    var a = find(id); if (!a) return;
    if (current !== a.id && !leaveCurrent()) return;
    current = a.id; onHome = false;
    if (location.hash !== "#" + a.id) history.replaceState(null, "", "#" + a.id);
    var f = frameFor(a);
    render();
    try { f.contentWindow.focus(); } catch (e) {}
  }
  function openHome() {
    if (!leaveCurrent()) return;
    onHome = true; Keys.check(); // Sync shows what's true now
    if (location.hash !== "#apps") history.replaceState(null, "", "#apps");
    render();
  }
  function closeHome() { if (current) show(current); }

  $("appsButton").addEventListener("click", function (e) { e.preventDefault(); openHome(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && onHome && current) closeHome(); });
  window.addEventListener("hashchange", function () { var id = location.hash.slice(1); if (id === "apps") { if (!onHome) openHome(); } else if (find(id) && (id !== current || onHome)) show(id); });
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 300); });

  // Start: Apps, always (you pick where to go). Only an address naming an app (#notes, or a notification's tap) opens that app.
  buildHome();
  lastCheck = Date.now(); checkForUpdate(true);
  if (find(location.hash.slice(1))) show(location.hash.slice(1)); else openHome();
  // The other apps open quietly in the background, so their reminders and syncing run too.
  setTimeout(function () { APPS.forEach(frameFor); render(); }, PRELOAD_MS);
})();
