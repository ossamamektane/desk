// Read README.md and AGENTS.md before changing Desk's behavior or design.
// AI (Sync > AI): a link that lets Claude, ChatGPT and the like read and edit what's in every app: the worker's /ai
// (worker/worker.js, "AI (MCP)"). On or off is kept in Desk's file (shell-ai: { on, at }; keys.js syncs it), so it's
// the same on every device, and the worker answers only while it's on.
(function () {
  var KEY = "shell-ai", $ = function (id) { return document.getElementById(id); };
  try { localStorage.removeItem("shell-ai-key"); } catch (e) {} // the first version's key: the link has none now
  function on() { try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); return !!(s && s.on === true); } catch (e) { return false; } }
  function names() {
    var n = (window.APPS || []).map(function (a) { var id = a.path.split("/").filter(Boolean).pop(); return a.name || id.charAt(0).toUpperCase() + id.slice(1); });
    try { return new Intl.ListFormat("en", { type: "conjunction" }).format(n); } catch (e) { return n.join(", "); }
  }
  function link() { return Keys.worker() ? Keys.worker() + "/ai" : ""; }
  function store(v) { try { localStorage.setItem(KEY, JSON.stringify({ on: v, at: Date.now() })); } catch (e) {} Keys.shareNow(); fill(); }
  function fill() {
    var yes = on(), l = link();
    $("aiNote").textContent = yes ? "· On" : "· Off";
    $("aiMake").hidden = yes; $("aiMake").disabled = !l; $("aiCopy").hidden = !yes || !l; $("aiOff").hidden = !yes;
    $("aiLinkRow").hidden = !yes || !l; $("aiLink").textContent = l; fit();
    // What it's for, always: the apps it reaches come from Desk's own list (apps.js).
    $("aiPurpose").textContent = "Lets an AI chat read what's in " + names() + ", add to it and change it (never delete).";
    var hint = !l ? "Needs the worker (above)." : yes ? "Add the link there as a custom connector (Settings > Connectors)." : "";
    $("aiHint").textContent = hint; $("aiHintRow").hidden = !hint;
  }
  // The buttons stay side by side; only when Sync's own table would be wider than the screen (a narrow phone with bigger
  // text) do they go one under the other (with a gap, look.js).
  function fit() {
    var cell = $("aiOff").parentNode, t = $("syncTable"); cell.noWrap = true;
    if (t.offsetWidth && t.getBoundingClientRect().right > document.documentElement.clientWidth + 1) cell.noWrap = false;
  }
  addEventListener("resize", fit); if (typeof ResizeObserver !== "undefined") { var ro = new ResizeObserver(fit); ro.observe($("syncView")); ro.observe($("syncTable")); }
  $("aiMake").addEventListener("click", function () { store(true); });
  $("aiOff").addEventListener("click", function () { store(false); });
  $("aiCopy").addEventListener("click", function () {
    var b = $("aiCopy"), said = function (t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy Link"; }, 1500); };
    // No clipboard (some app windows): the link is selected, to copy from the menu.
    var pick = function () { var r = document.createRange(), sel = getSelection(); r.selectNodeContents($("aiLink")); sel.removeAllRanges(); sel.addRange(r); };
    try { navigator.clipboard.writeText(link()).then(function () { said("Copied"); }, pick); } catch (e) { pick(); }
  });
  Keys.onChange(fill);
  fill();
})();
