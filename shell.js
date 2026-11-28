// Consigliere's shell: the bar, the Apps page, and one frame per app.
// Apps stay separate: each runs in its own frame from its own folder, with its own storage and sync.
// The shell never calls app code. One convention only: while an app hides its <header>
// (an editor, a text being read), the shell hides its bar too, so the app has the whole screen.
//
// Bar in an app: Apps (left) · the app's name · the app used before it (right: one tap back, like iPhone's
// "back to app"). On Apps: Consigliere · Done (back to the open app). Apps lists every app; the open one is
// greyed, like the open tab in Routine and Reader. "Open at Start": Last Used (default), Apps, or one app.
(function () {
  "use strict";
  // The version is the ?v= number on shell.js in index.html: bump it there on every change, nothing else.
  var SHELL_VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
  var APPS = window.CONSIGLIERE_APPS || [], LAST = "consigliere-app", PREV = "consigliere-prev", START = "consigliere-start", PRELOAD_MS = 1500;
  // Before, these were "righthand-...": moved once.
  ["app", "prev", "start"].forEach(function (k) { try { var v = localStorage.getItem("righthand-" + k); if (v != null) { if (localStorage.getItem("consigliere-" + k) == null) localStorage.setItem("consigliere-" + k, v); localStorage.removeItem("righthand-" + k); } } catch (e) {} });
  var $ = function (id) { return document.getElementById(id); };
  var bar = $("bar"), home = $("home"), frames = $("frames");
  var current = null, previous = null, onHome = false, made = {}, headerHidden = {};

  function find(id) { for (var i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i]; return null; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  // Apps page: two per row, each a button with one line under it.
  function buildHome() {
    var grid = $("appsGrid"), row = null;
    grid.textContent = "";
    APPS.forEach(function (a, i) {
      if (i % 2 === 0) row = grid.insertRow();
      var cell = row.insertCell(); cell.align = "center"; cell.vAlign = "top"; cell.width = "50%";
      // Each app in its own box (a plain <fieldset>), so the apps are clearly apart, like Google's app list.
      var box = document.createElement("fieldset");
      var b = document.createElement("button"); b.type = "button"; b.dataset.app = a.id; b.dataset.name = a.name;
      b.addEventListener("click", function () { show(a.id); });
      var p = document.createElement("p"); var s = document.createElement("small"); s.textContent = a.about || ""; p.appendChild(s);
      box.appendChild(document.createElement("br")); box.appendChild(b); box.appendChild(p);
      cell.appendChild(box);
    });
    if (APPS.length % 2 === 1 && row) { var empty = row.insertCell(); empty.width = "50%"; }
    if (!APPS.length) grid.insertRow().insertCell().textContent = "No apps.";
    var menu = $("startMenu"), opts = [["last", "Last Used"], ["apps", "Apps"]].concat(APPS.map(function (a) { return [a.id, a.name]; }));
    menu.textContent = "";
    opts.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; menu.appendChild(op); });
    menu.value = startChoice();
    $("aboutText").textContent = "Consigliere " + SHELL_VERSION + " \u00b7 " + APPS.length + (APPS.length === 1 ? " app" : " apps");
  }
  function startChoice() { var v = get(START); return v === "apps" || find(v) ? v : "last"; }

  // One frame per app, made the first time it's needed and kept (Reader keeps playing, Routine keeps its reminders).
  function frameFor(a) {
    if (made[a.id]) return made[a.id];
    var f = document.createElement("iframe");
    // ?open= makes the browser fetch the app's page fresh (never an old saved copy); its files have ?v= numbers.
    f.src = a.path + (location.protocol === "https:" || location.protocol === "http:" ? "?open=" + Date.now() : ""); f.title = a.name; f.name = a.id; f.width = "100%"; f.setAttribute("frameborder", "0");
    f.setAttribute("allow", "autoplay; clipboard-read; clipboard-write");
    f.hidden = true; made[a.id] = f;
    f.addEventListener("load", function () { if (!missing(a, f)) { watch(a.id, f); listen(f); } fit(); });
    frames.appendChild(f);
    return f;
  }

  // The app's page didn't come (its folder isn't on the site, or "Page not found"): says so in its place.
  function missing(a, f) {
    var d; try { d = f.contentDocument; } catch (e) { return false; }
    if (d && d.body && d.body.children.length && !/not found/i.test(d.title || "")) return false;
    if (!d || !d.body) return true;
    d.title = a.name;
    d.body.innerHTML = '<p align="center"><b></b><br><small></small></p><p align="center"><button type="button">Try Again</button></p>';
    d.querySelector("b").textContent = a.name + " Didn't Open";
    d.querySelector("small").textContent = "Its folder (" + a.path + ") isn't on the site yet. Upload it to GitHub, then tap Try Again.";
    d.querySelector("button").addEventListener("click", function () { f.src = a.path + (/^https?:$/.test(location.protocol) ? "?open=" + Date.now() : ""); });
    headerHidden[a.id] = false; render();
    return true;
  }

  // Follows the app's <header>: hidden there means hidden bar here. Fails quietly (the bar then simply stays).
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
  // At start, every 2 minutes and when Consigliere comes back, the shell asks for index.html (never from a
  // cache). A newer shell.js or apps.js number reloads Consigliere: right away at start, otherwise as soon as
  // it's idle: nothing touched for 10 seconds, no editor or text open (bar showing) and nothing playing.
  // Each app also updates itself (Routine: checkForUpdate; Reader: its offline helper asks the network first).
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
  function numbers(html) { var a = html.match(/shell\.js\?v=(\d+)/), b = html.match(/apps\.js\?v=(\d+)/); return [a ? +a[1] : 0, b ? +b[1] : 0]; }
  var mine = numbers(document.documentElement.innerHTML);
  function checkForUpdate(atStart) {
    if (!/^https?:$/.test(location.protocol) || !navigator.onLine) return;
    fetch("index.html?check=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      var n = numbers(html);
      if (!n[0] || (n[0] <= mine[0] && n[1] <= mine[1])) return;
      if (atStart && sessionStorage.getItem("consigliere-reloaded") !== n.join(".")) { sessionStorage.setItem("consigliere-reloaded", n.join(".")); location.reload(); return; }
      reloadWhenIdle = true; reloadIfIdle();
    }).catch(function () {});
  }
  window.consigliere = { updateReady: function () { reloadWhenIdle = true; reloadIfIdle(); }, version: SHELL_VERSION };
  setInterval(reloadIfIdle, 5000);
  setInterval(function () { checkForUpdate(false); }, 120000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") checkForUpdate(false); else reloadIfIdle(); });

  // What needs you in each app (an app sends { consigliere: "badge", count } to this page). Shown as
  // "Apps (3)" for the apps you're not in, and "Routine (3)" on the Apps page, so nothing waits unseen.
  var counts = {};
  window.addEventListener("message", function (e) {
    var m = e.data; if (!m || m.consigliere !== "badge") return;
    for (var id in made) if (made[id].contentWindow === e.source) { counts[id] = Math.max(0, Math.floor(+m.count) || 0); render(); iconBadge(); return; }
  });
  // The total goes on Consigliere's own icon: the Dock or Home Screen (Mac/iPhone app), or the installed web app.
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
    for (var j = 0; j < APPS.length; j++) { var bt = document.querySelector('#appsGrid button[data-app="' + APPS[j].id + '"]'); if (bt) bt.textContent = label(APPS[j].name, counts[APPS[j].id] || 0); }
    home.hidden = !onHome; frames.hidden = onHome;
    for (var k in made) made[k].hidden = onHome || k !== current;
    $("appsButton").hidden = onHome;
    $("barTitle").textContent = onHome || !a ? "Consigliere" : a.name;
    $("doneButton").hidden = !(onHome && a);
    document.title = onHome || !a ? "Consigliere" : a.name;
    bar.hidden = !onHome && !!(current && headerHidden[current]);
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
    if (current && current !== a.id) { previous = current; set(PREV, previous); }
    current = a.id; set(LAST, a.id); onHome = false;
    if (location.hash !== "#" + a.id) history.replaceState(null, "", "#" + a.id);
    var f = frameFor(a);
    render();
    try { f.contentWindow.focus(); } catch (e) {}
  }
  function openHome() {
    onHome = true;
    for (var i = 0; i < APPS.length; i++) { var b = document.querySelector('#appsGrid button[data-app="' + APPS[i].id + '"]'); if (b) b.disabled = APPS[i].id === current; }
    if (location.hash !== "#apps") history.replaceState(null, "", "#apps");
    render();
  }
  function closeHome() { if (current) show(current); }

  $("appsButton").addEventListener("click", openHome);
  $("doneButton").addEventListener("click", closeHome);
  $("startMenu").addEventListener("change", function () { set(START, this.value === "last" ? null : this.value); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && onHome && current) closeHome(); });
  window.addEventListener("hashchange", function () { var id = location.hash.slice(1); if (id === "apps") { if (!onHome) openHome(); } else if (find(id) && (id !== current || onHome)) show(id); });
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 300); });

  // Start: the address (#reader, #apps) wins, then "Open at Start", then the last app used; the very first time, the first app.
  buildHome();
  checkForUpdate(true);
  previous = find(get(PREV)) ? get(PREV) : null;
  var asked = location.hash.slice(1), start = startChoice(), last = find(get(LAST)) ? get(LAST) : (APPS[0] && APPS[0].id);
  if (find(asked)) show(asked);
  else if (asked === "apps" || (start === "apps" && !find(asked))) { current = last; openHome(); }
  else show(start !== "last" ? start : last);
  if (previous === current) previous = null;
  render();
  // The other apps open quietly in the background, so their reminders and syncing run too.
  setTimeout(function () { APPS.forEach(frameFor); render(); }, PRELOAD_MS);
})();
