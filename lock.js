// Read README.md and AGENTS.md before changing Desk's behavior or design.
// Passcode: Desk asks for it when it opens, and when you come back after 5 minutes away (DeskHere, below: no touch,
// key or scroll anywhere in Desk, Desk hidden, or the device asleep; the same in a browser, the apps, a Desk window
// left open on a computer or over Remote Desktop), so someone holding your
// phone or computer can't look inside. Set in Sync (in the bar, or tap Desk). The same on every device: it's kept
// (shell-passcode) as a salted hash, 20,000 rounds of SHA-256, and keys.js puts that in Desk's file on the data
// branch, which is public; a short passcode could still be guessed from it by someone determined (the owner chose this).
// One saved before (one round, no date) is saved again the new way at the next unlock, and then syncs. Desk's page starts hidden (index.html), so nothing shows before
// this decides: no passcode, the page shows at once; else only the lock. The apps keep running behind it (reminders, reading aloud).
(function () {
  var KEY = "shell-passcode", AWAY_MS = 5 * 60e3, $ = function (id) { return (window.DeskModal && DeskModal.isOpen() && DeskModal.get(id)) || document.getElementById(id) || (window.DeskModal && DeskModal.get(id)); }; // the popup's own first (its top row has copies)
  // SHA-256 (plain JS: the Mac and phone apps' pages can't always use crypto.subtle).
  // Its constants (from the first primes) are worked out once, not for every hash: the passcode takes 20,000 of them.
  var K = [], H0 = [];
  (function () { for (var p = 2, n = 0, j; n < 64; p++) { for (j = 2; j * j <= p && p % j; j++); if (j * j > p) { if (n < 8) H0[n] = (Math.pow(p, 1 / 2) % 1) * 4294967296 | 0; K[n++] = (Math.pow(p, 1 / 3) % 1) * 4294967296 | 0; } } })();
  var w = new Int32Array(64);
  function r(v, k) { return (v >>> k) | (v << (32 - k)); }
  function sha256(text) {
    var m = unescape(encodeURIComponent(text)), H = H0.slice(), i, j;
    var l = m.length, total = ((l + 8) >> 6) + 1 << 4, x = []; for (i = 0; i < total; i++) x[i] = 0;
    for (i = 0; i < l; i++) x[i >> 2] |= m.charCodeAt(i) << (24 - (i % 4) * 8);
    x[l >> 2] |= 0x80 << (24 - (l % 4) * 8); x[total - 1] = l * 8;
    for (i = 0; i < total; i += 16) {
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (j = 0; j < 64; j++) {
        w[j] = j < 16 ? x[i + j] : (w[j - 16] + (r(w[j - 15], 7) ^ r(w[j - 15], 18) ^ (w[j - 15] >>> 3)) + w[j - 7] + (r(w[j - 2], 17) ^ r(w[j - 2], 19) ^ (w[j - 2] >>> 10))) | 0;
        var t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[j] + w[j]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (v) { return ("00000000" + (v >>> 0).toString(16)).slice(-8); }).join("");
  }
  function saved() { try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); return s && s.salt && s.hash ? s : null; } catch (e) { return null; } }
  var ROUNDS = 20000; // slows each guess down (well under a second on a phone)
  function digest(salt, code, rounds) { var h = sha256(salt + code); for (var i = 1; i < rounds; i++) h = sha256(salt + h); return h; }
  function matches(code) { var s = saved(); return !!s && digest(s.salt, code, +s.rounds || 1) === s.hash; }
  // Turned off is kept too ({ at }), so it turns off on every device.
  function store(code) {
    var salt = ""; for (var i = 0; i < 4; i++) salt += Math.random().toString(36).slice(2);
    var v = code ? { salt: salt, hash: digest(salt, code, ROUNDS), rounds: ROUNDS, at: Date.now() } : { at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { return false; }
    mark();
    if (window.Keys && Keys.shareNow) Keys.shareNow();
    return true;
  }
  // The lock: only the passcode box shows; Desk's page waits behind it.
  // Unlocked stays unlocked through a reload (Desk reloads itself for an update, when idle): this window remembers
  // it (sessionStorage, gone when Desk closes) for this passcode (its hash) and when it was last seen, so only 5
  // minutes away, or a passcode set or changed since (here or on another device), locks again.
  var locked = false, awayAt = 0, SEEN = "shell-unlocked";
  // mark(): unlocked here, with this passcode (at unlock, or when it's set here). seen(): still here, now; only
  // for the passcode it was marked with, so one changed since on another device locks at the next reload.
  function mark() { try { var s = saved(); if (!locked && s) sessionStorage.setItem(SEEN, s.hash + " " + Date.now()); } catch (e) {} }
  function seen() { try { var s = saved(), v = (sessionStorage.getItem(SEEN) || "").split(" "); if (!locked && s && v[0] === s.hash) mark(); } catch (e) {} }
  function stillOpen() {
    try { var s = saved(), v = (sessionStorage.getItem(SEEN) || "").split(" "); return !!s && v[0] === s.hash && Date.now() - (+v[1] || 0) < AWAY_MS; } catch (e) { return false; }
  }
  // While locked, html has deskLocked: the lock shows even while Desk is still loading behind it (index.html), and
  // unlocking before it's in shows "Loading…", never a half-drawn page.
  var html = document.documentElement, setLocked = function (on) { locked = on; html.className = html.className.replace(/\s*\bdeskLocked\b/g, "") + (on ? " deskLocked" : ""); };
  function focusLock() { if (locked && !document.hidden) try { $("lockInput").focus(); } catch (e) {} }
  function lock(atStart) {
    if (!saved()) { if (!locked) $("deskPage").hidden = false; return; }
    if (locked) return;
    if (atStart && stillOpen()) { $("deskPage").hidden = false; seen(); return; }
    try { sessionStorage.removeItem(SEEN); } catch (e) {}
    setLocked(true); $("deskPage").hidden = true; $("lockView").hidden = false;
    $("lockInput").value = ""; $("lockNote").textContent = ""; $("lockNote").hidden = true;
    setTimeout(focusLock, 0);
  }
  // The right passcode opens Desk as soon as it's typed (a moment after the last key): no Unlock or Enter needed.
  // Enter (or Unlock) with a wrong one says so.
  function unlock(quiet) {
    if (!locked) return;
    if (!matches($("lockInput").value)) { if (quiet) return; $("lockNote").textContent = "Wrong passcode."; $("lockNote").hidden = false; $("lockInput").value = ""; $("lockInput").focus(); return; }
    var s = saved(); if (+s.rounds !== ROUNDS || !s.at) store($("lockInput").value); // saved before: the new way, then it syncs
    setLocked(false); $("lockView").hidden = true; $("deskPage").hidden = false; $("lockInput").value = ""; $("lockNote").hidden = true; mark();
    try { $("lockInput").blur(); } catch (e) {}
    window.dispatchEvent(new Event("resize")); // the page lays itself out again now that it shows
    back(); // typing the passcode: surely you, holding the device
  }
  var tryTimer = 0, enteredAt = 0;
  $("lockForm").addEventListener("submit", function (e) { enter(e); });
  $("lockInput").addEventListener("input", function () { enteredAt = 0; clearTimeout(tryTimer); $("lockNote").hidden = true; if ($("lockInput").value.length >= 4) tryTimer = setTimeout(function () { unlock(true); }, 250); });
  // Enter (Go) on any keyboard: some Android ones send no form submit, only the key, and some only on its release
  // (keyup) or as a line break typed (beforeinput); the first of them that comes unlocks, once per press (a new
  // character typed or a tap on Unlock starts a new one).
  $("lockForm").addEventListener("mousedown", function () { enteredAt = 0; });
  $("lockForm").addEventListener("touchstart", function () { enteredAt = 0; });
  function enter(e) { if (e.preventDefault) e.preventDefault(); if (Date.now() - enteredAt < 600) return; enteredAt = Date.now(); clearTimeout(tryTimer); unlock(false); }
  function isEnter(e) { return e.key === "Enter" || e.keyCode === 13 || e.which === 13; }
  $("lockInput").addEventListener("keydown", function (e) { if (isEnter(e)) enter(e); });
  $("lockInput").addEventListener("keypress", function (e) { if (isEnter(e)) enter(e); });
  $("lockInput").addEventListener("keyup", function (e) { if (isEnter(e)) enter(e); });
  $("lockInput").addEventListener("beforeinput", function (e) { if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") enter(e); });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { awayAt = clock(); seen(); } else { if (awayAt && clock() - awayAt >= AWAY_MS) away(awayAt); focusLock(); }
  });

  // ---------- Here or away (DeskHere) ----------
  // One answer, for all of Desk, to "is someone holding this device now?". Here: a touch, key or wheel in Desk
  // or any app (look.js tells it from every page and popup). Away: none for 5 minutes, Desk hidden 5 minutes, or the
  // device asleep (Desk's timers stopped: a beat came over a minute late). With a passcode, away locks Desk.
  // Back (the first touch after away; with a passcode, unlocking): every app hears { shell: "back", from } (shell.js),
  // so Routine asks "Did you sleep?" and says what's late, and Aims and Belongings give their daily reminder, while
  // you're surely there to see them. The device's own clock times it (a corrected one, time.js, can jump).
  var clock = Date.now.raw || Date.now, lastHere = clock(), beat = clock(), awayFrom = 0, backs = [];
  function away(from) { if (!awayFrom) awayFrom = from || lastHere; if (saved()) lock(); }
  function back() {
    var from = awayFrom; awayFrom = 0; lastHere = clock();
    if (!from) return;
    var at = Date.now() - (clock() - from); // in Desk's time
    for (var i = 0; i < backs.length; i++) try { backs[i](at); } catch (e) {}
  }
  function touch() {
    if (locked) return;
    var t = clock(); if (!awayFrom && t - lastHere >= AWAY_MS) awayFrom = lastHere;
    if (awayFrom) back(); else lastHere = t;
  }
  setInterval(function () {
    var t = clock(), was = beat; beat = t;
    if (t - was > 60e3) away(was); else if (!awayFrom && t - lastHere >= AWAY_MS) away(lastHere);
  }, 15e3);
  window.DeskHere = { touch: touch, last: function () { return awayFrom || locked ? 0 : Date.now() - (clock() - lastHere); }, isAway: function () { return !!awayFrom || locked; }, onBack: function (fn) { backs.push(fn); } };
  // Sync's Passcode row: On or Off, with Turn On (Change once on) and Turn Off. Turn On and Change open a popup like
  // Shops's New Folder (modal.js): type it, then again (no browser dialogs: the Mac and phone apps don't show them);
  // Save once both match. Cancel, Escape or leaving Sync closes it, typed boxes emptied.
  function fill() {
    var on = !!saved(), code = $("passcodeInput").value, again = $("passcodeAgain").value;
    $("passcodeNote").textContent = on ? "· On" : "· Off";
    $("passcodeSet").textContent = on ? "Change" : "Turn On"; $("passcodeOff").hidden = !on;
    $("passcodeTitle").textContent = on ? "Change Passcode" : "New Passcode";
    $("passcodeAgainRow").hidden = !code;
    $("passcodeHint").textContent = code.length < 4 ? "At least 4 characters." : again && again !== code ? "They don't match yet." : "";
    $("passcodeSave").disabled = code.length < 4 || again !== code;
  }
  function closeEditor() {
    $("passcodeInput").value = ""; $("passcodeAgain").value = ""; fill();
    if (window.DeskModal) DeskModal.close(); $("passcodeEditor").hidden = true;
  }
  $("passcodeSet").addEventListener("click", function () {
    $("passcodeInput").value = ""; $("passcodeAgain").value = ""; fill();
    $("passcodeEditor").hidden = false; if (window.DeskModal) DeskModal.open($("passcodeEditor")); $("passcodeInput").focus();
  });
  $("passcodeInput").addEventListener("input", fill); $("passcodeAgain").addEventListener("input", fill);
  $("passcodeCancel").addEventListener("click", closeEditor);
  $("passcodeForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var code = $("passcodeInput").value; if (code.length < 4 || $("passcodeAgain").value !== code) return;
    store(code); closeEditor();
  });
  $("passcodeOff").addEventListener("click", function () { store(""); fill(); });
  addEventListener("pagehide", seen); // a reload: when it left
  fill(); lock(true);
  // From another device (keys.js): a new passcode locks this one too; turned off there, this one opens.
  var wasOn = !!saved();
  if (window.Keys) Keys.onChange(function () {
    var on = !!saved();
    if (on && !wasOn) lock(); else if (!on && locked) { setLocked(false); $("lockView").hidden = true; $("deskPage").hidden = false; }
    wasOn = on; fill();
  });
  function reset() { closeEditor(); }
  window.DeskLock = { lock: lock, reset: reset, isLocked: function () { return locked; }, focus: focusLock, sha256: sha256 };
})();
