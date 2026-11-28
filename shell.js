// Right Hand's shell: the bar, the Apps page, and one frame per app.
// Apps stay separate: each runs in its own frame from its own folder, with its own storage and sync.
// The shell never calls app code. One convention only: while an app hides its <header>
// (an editor, a text being read), the shell hides its bar too, so the app has the whole screen.
//
// Bar in an app: Apps (left) · the app's name · the app used before it (right: one tap back, like iPhone's
// "back to app"). On Apps: Right Hand · Done (back to the open app). Apps lists every app; the open one is
// greyed, like the open tab in Routine and Reader. "Open at Start": Last Used (default), Apps, or one app.
(function () {
  "use strict";
  var SHELL_VERSION = 2;
  var APPS = window.RIGHT_HAND_APPS || [], LAST = "righthand-app", PREV = "righthand-prev", START = "righthand-start", PRELOAD_MS = 1500;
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
      var b = document.createElement("button"); b.type = "button"; b.textContent = a.name; b.dataset.app = a.id;
      b.addEventListener("click", function () { show(a.id); });
      var p = document.createElement("p"); var s = document.createElement("small"); s.textContent = a.about || ""; p.appendChild(s);
      cell.appendChild(b); cell.appendChild(p);
    });
    if (APPS.length % 2 === 1 && row) { var empty = row.insertCell(); empty.width = "50%"; }
    if (!APPS.length) grid.insertRow().insertCell().textContent = "No apps.";
    var menu = $("startMenu"), opts = [["last", "Last Used"], ["apps", "Apps"]].concat(APPS.map(function (a) { return [a.id, a.name]; }));
    menu.textContent = "";
    opts.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; menu.appendChild(op); });
    menu.value = startChoice();
    $("aboutText").textContent = "Right Hand " + SHELL_VERSION + " \u00b7 " + APPS.length + (APPS.length === 1 ? " app" : " apps");
  }
  function startChoice() { var v = get(START); return v === "apps" || find(v) ? v : "last"; }

  // One frame per app, made the first time it's needed and kept (Reader keeps playing, Routine keeps its reminders).
  function frameFor(a) {
    if (made[a.id]) return made[a.id];
    var f = document.createElement("iframe");
    f.src = a.path; f.title = a.name; f.name = a.id; f.width = "100%"; f.setAttribute("frameborder", "0");
    f.setAttribute("allow", "autoplay; clipboard-read; clipboard-write");
    f.hidden = true; made[a.id] = f;
    f.addEventListener("load", function () { watch(a.id, f); fit(); });
    frames.appendChild(f);
    return f;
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

  // Shows the bar for what's open.
  function render() {
    var a = find(current), other = find(previous);
    home.hidden = !onHome; frames.hidden = onHome;
    for (var k in made) made[k].hidden = onHome || k !== current;
    $("appsButton").hidden = onHome;
    $("barTitle").textContent = onHome || !a ? "Right Hand" : a.name;
    $("doneButton").hidden = !(onHome && a);
    $("otherButton").hidden = onHome || !other || other.id === current;
    if (other) $("otherButton").textContent = other.name;
    document.title = onHome || !a ? "Right Hand" : a.name;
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
  $("otherButton").addEventListener("click", function () { if (previous) show(previous); });
  $("startMenu").addEventListener("change", function () { set(START, this.value === "last" ? null : this.value); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && onHome && current) closeHome(); });
  window.addEventListener("hashchange", function () { var id = location.hash.slice(1); if (id === "apps") { if (!onHome) openHome(); } else if (find(id) && (id !== current || onHome)) show(id); });
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", function () { setTimeout(fit, 300); });

  // Start: the address (#reader, #apps) wins, then "Open at Start", then the last app used; the very first time, the first app.
  buildHome();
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
