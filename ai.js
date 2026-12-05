// Read README.md and AGENTS.md before changing Desk's behavior or design.
// AI (Sync > AI): a link that lets Claude, ChatGPT and the like read and edit what's in every app: the worker's /ai
// (worker/worker.js, "AI (MCP)"). On or off is kept in Desk's file (shell-ai: { on, at }; keys.js syncs it), so it's
// the same on every device, and the worker answers only while it's on.
(function () {
  var KEY = "shell-ai", $ = function (id) { return document.getElementById(id); };
  try { localStorage.removeItem("shell-ai-key"); } catch (e) {} // the first version's key: the link has none now
  function on() { try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); return !!(s && s.on === true); } catch (e) { return false; } }
  function link() { return Keys.worker() ? Keys.worker() + "/ai" : ""; }
  function store(v) { try { localStorage.setItem(KEY, JSON.stringify({ on: v, at: Date.now() })); } catch (e) {} Keys.shareNow(); fill(); }
  function fill() {
    var yes = on(), l = link();
    $("aiNote").textContent = yes ? "· On" : "· Off";
    $("aiMake").hidden = yes; $("aiMake").disabled = !l; $("aiCopy").hidden = !yes || !l; $("aiOff").hidden = !yes;
    $("aiLinkRow").hidden = !yes || !l; $("aiLink").textContent = l;
    $("aiHint").textContent = !l ? "Needs the worker (above)."
      : !yes ? "Lets Claude, ChatGPT and the like read what's in your apps, add to it and change it (never delete)."
      : "Add it in Claude or ChatGPT as a custom connector (Settings > Connectors).";
  }
  // The buttons stay side by side; only when that would make Sync wider than the screen (a phone with bigger text)
  // do they go one under the other.
  function fit() {
    var cell = $("aiOff").parentNode, d = document.documentElement; cell.noWrap = true;
    if (d.scrollWidth > d.clientWidth) cell.noWrap = false;
  }
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe($("syncTable")); else addEventListener("resize", fit);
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
