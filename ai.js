// Read README.md and AGENTS.md before changing Desk's behavior or design.
// AI (Sync > AI): a link that lets Claude, ChatGPT and the like read and edit your notes, through the worker's
// /mcp (worker/worker.js, "AI (MCP)"). Turn On makes a random key, the link's last part. Only its SHA-256 is kept in
// Desk's file (shell-ai: { hash, at }, or { at } once off; keys.js syncs it, so Turn Off works from any device);
// the key itself stays on the device that made it (shell-ai-key), so only there is the link shown.
(function () {
  var KEY = "shell-ai", MINE = "shell-ai-key", $ = function (id) { return document.getElementById(id); };
  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function saved() { try { var s = JSON.parse(get(KEY) || "null"); return s && s.hash ? s : null; } catch (e) { return null; } }
  function key() { var k = get(MINE), s = saved(); return s && k && DeskLock.sha256(k) === s.hash ? k : ""; }
  function link() { var k = key(); return k && Keys.worker() && Keys.repo() ? Keys.worker() + "/mcp/" + Keys.repo() + "/" + k : ""; }
  function random() {
    var b = new Uint8Array(16), t = "";
    try { crypto.getRandomValues(b); } catch (e) { for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < 16; j++) t += ("0" + b[j].toString(16)).slice(-2);
    return t;
  }
  function store(on) {
    var v = { at: Date.now() };
    try {
      if (on) { var k = random(); localStorage.setItem(MINE, k); v.hash = DeskLock.sha256(k); } else localStorage.removeItem(MINE);
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch (e) {}
    Keys.shareNow(); fill();
  }
  function fill() {
    var s = saved(), l = link(), ready = !!(Keys.worker() && Keys.repo());
    $("aiNote").textContent = s ? "· On" : "· Off";
    $("aiMake").hidden = !!(s && l); $("aiMake").textContent = s ? "New Link" : "Turn On"; $("aiMake").disabled = !ready;
    $("aiCopy").hidden = !l; $("aiOff").hidden = !s;
    // The link, breakable after each / (it's long for a phone).
    $("aiLinkRow").hidden = !l; $("aiLink").textContent = "";
    l.split("/").forEach(function (part, i, all) { $("aiLink").appendChild(document.createTextNode(part + (i < all.length - 1 ? "/" : ""))); if (i < all.length - 1) $("aiLink").appendChild(document.createElement("wbr")); });
    $("aiHint").textContent = !ready ? "Needs the worker and the repository (above)."
      : !s ? "Lets Claude, ChatGPT and the like read your notes, add to them and change them (never delete)."
      : l ? "Add it in Claude or ChatGPT as a custom connector (Settings > Connectors). Anyone with it can edit your notes."
      : "Its link was made on another device. New Link shows one here (the old one stops working).";
  }
  $("aiMake").addEventListener("click", function () { store(true); });
  $("aiOff").addEventListener("click", function () { store(false); });
  $("aiCopy").addEventListener("click", function () {
    var l = link(), b = $("aiCopy"), said = function (t) { b.textContent = t; setTimeout(function () { b.textContent = "Copy Link"; }, 1500); };
    // No clipboard (some app windows): the link is selected, to copy from the menu.
    var pick = function () { var r = document.createRange(), sel = getSelection(); r.selectNodeContents($("aiLink")); sel.removeAllRanges(); sel.addRange(r); };
    try { navigator.clipboard.writeText(l).then(function () { said("Copied"); }, pick); } catch (e) { pick(); }
  });
  Keys.onChange(fill);
  fill();
})();
