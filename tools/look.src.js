// Desk's look, at the owner's request (the 2005 web: thefacebook, Windows XP): every page, popup and frame
// loads it (pages first, in <head>; popups and Notes's frames put DeskLook.style in their own <head>).
// - One font: modern browsers smooth fonts, so the pixels themselves are the font: each letter is drawn from
//   the 13px bitmaps of Wine's free Tahoma (LGPL), one square per pixel (tools/font.py makes R and B). It stays
//   sharp only at 13px (or exactly twice or four times as big), so every text is 13px, the biggest titles
//   (<font size="5">) 26px and Desk's name beside it on a wide screen (<font size="7">) 52px. Characters it lacks
//   come from Tahoma, Verdana or the system font.
// - Desk's own controls, the same on every browser and device: square, white, a thin black line, the pixel
//   font; checkboxes, radio buttons and menu arrows drawn in pixels; a pressed button turns black.
// - Menus (<select>) open Desk's own list (a white box with a popup's black border), not the device's.
// - Tabs: DeskTab() (below).
// Older browsers (Android 8's, older iPhones'): what Desk's pages use that they lack, added here, once, for all.
(function (E) {
  if (E && !E.replaceChildren) E.replaceChildren = function () { while (this.lastChild) this.removeChild(this.lastChild); for (var i = 0; i < arguments.length; i++) this.appendChild(typeof arguments[i] === "string" ? document.createTextNode(arguments[i]) : arguments[i]); };
})(window.Element && Element.prototype);
(function () {
  var R = "data:font/woff;base64,@@R@@";
  var B = "data:font/woff;base64,@@B@@";
  // The check: the classic 7 by 7 one, in the middle of the 11 by 11 inside of a checkbox (two pixels free all around).
  var CHECK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' shape-rendering='crispEdges' fill='%23000'%3E%3Crect x='8' y='2' width='1' height='1'/%3E%3Crect x='7' y='3' width='2' height='1'/%3E%3Crect x='2' y='4' width='1' height='1'/%3E%3Crect x='6' y='4' width='3' height='1'/%3E%3Crect x='2' y='5' width='2' height='1'/%3E%3Crect x='5' y='5' width='3' height='1'/%3E%3Crect x='2' y='6' width='5' height='1'/%3E%3Crect x='3' y='7' width='3' height='1'/%3E%3Crect x='4' y='8' width='1' height='1'/%3E%3C/svg%3E", RADIO = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='13' shape-rendering='crispEdges' fill='%23000'%3E%3Crect x='4' y='0' width='5' height='1'/%3E%3Crect x='2' y='1' width='2' height='1'/%3E%3Crect x='9' y='1' width='2' height='1'/%3E%3Crect x='1' y='2' width='1' height='1'/%3E%3Crect x='11' y='2' width='1' height='1'/%3E%3Crect x='1' y='3' width='1' height='1'/%3E%3Crect x='11' y='3' width='1' height='1'/%3E%3Crect x='0' y='4' width='1' height='1'/%3E%3Crect x='12' y='4' width='1' height='1'/%3E%3Crect x='0' y='5' width='1' height='1'/%3E%3Crect x='12' y='5' width='1' height='1'/%3E%3Crect x='0' y='6' width='1' height='1'/%3E%3Crect x='12' y='6' width='1' height='1'/%3E%3Crect x='0' y='7' width='1' height='1'/%3E%3Crect x='12' y='7' width='1' height='1'/%3E%3Crect x='0' y='8' width='1' height='1'/%3E%3Crect x='12' y='8' width='1' height='1'/%3E%3Crect x='1' y='9' width='1' height='1'/%3E%3Crect x='11' y='9' width='1' height='1'/%3E%3Crect x='1' y='10' width='1' height='1'/%3E%3Crect x='11' y='10' width='1' height='1'/%3E%3Crect x='2' y='11' width='2' height='1'/%3E%3Crect x='9' y='11' width='2' height='1'/%3E%3Crect x='4' y='12' width='5' height='1'/%3E%3C/svg%3E", RADIO_ON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='13' shape-rendering='crispEdges' fill='%23000'%3E%3Crect x='4' y='0' width='5' height='1'/%3E%3Crect x='2' y='1' width='2' height='1'/%3E%3Crect x='9' y='1' width='2' height='1'/%3E%3Crect x='1' y='2' width='1' height='1'/%3E%3Crect x='11' y='2' width='1' height='1'/%3E%3Crect x='1' y='3' width='1' height='1'/%3E%3Crect x='5' y='3' width='3' height='1'/%3E%3Crect x='11' y='3' width='1' height='1'/%3E%3Crect x='0' y='4' width='1' height='1'/%3E%3Crect x='4' y='4' width='5' height='1'/%3E%3Crect x='12' y='4' width='1' height='1'/%3E%3Crect x='0' y='5' width='1' height='1'/%3E%3Crect x='3' y='5' width='7' height='1'/%3E%3Crect x='12' y='5' width='1' height='1'/%3E%3Crect x='0' y='6' width='1' height='1'/%3E%3Crect x='3' y='6' width='7' height='1'/%3E%3Crect x='12' y='6' width='1' height='1'/%3E%3Crect x='0' y='7' width='1' height='1'/%3E%3Crect x='3' y='7' width='7' height='1'/%3E%3Crect x='12' y='7' width='1' height='1'/%3E%3Crect x='0' y='8' width='1' height='1'/%3E%3Crect x='4' y='8' width='5' height='1'/%3E%3Crect x='12' y='8' width='1' height='1'/%3E%3Crect x='1' y='9' width='1' height='1'/%3E%3Crect x='5' y='9' width='3' height='1'/%3E%3Crect x='11' y='9' width='1' height='1'/%3E%3Crect x='1' y='10' width='1' height='1'/%3E%3Crect x='11' y='10' width='1' height='1'/%3E%3Crect x='2' y='11' width='2' height='1'/%3E%3Crect x='9' y='11' width='2' height='1'/%3E%3Crect x='4' y='12' width='5' height='1'/%3E%3C/svg%3E", ARROW = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='7' height='4' shape-rendering='crispEdges' fill='%23000'%3E%3Crect x='0' y='0' width='7' height='1'/%3E%3Crect x='1' y='1' width='5' height='1'/%3E%3Crect x='2' y='2' width='3' height='1'/%3E%3Crect x='3' y='3' width='1' height='1'/%3E%3C/svg%3E", ARROW_OFF = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='7' height='4' shape-rendering='crispEdges' fill='%238e8e93'%3E%3Crect x='0' y='0' width='7' height='1'/%3E%3Crect x='1' y='1' width='5' height='1'/%3E%3Crect x='2' y='2' width='3' height='1'/%3E%3Crect x='3' y='3' width='1' height='1'/%3E%3C/svg%3E";
  var LINE = "#000000", OFF = "#8e8e93", SOFT = "#000000";
  var css =
    "@font-face{font-family:'Desk 2005';src:url(" + R + ") format('woff')}" +
    "@font-face{font-family:'Desk 2005';font-weight:bold;src:url(" + B + ") format('woff')}" +
    "html{-webkit-text-size-adjust:100%;text-size-adjust:100%}" +
    "*{font-family:'Desk 2005',Tahoma,Verdana,sans-serif;font-size:13px}font[size='5'],font[size='5'] *{font-size:26px}font[size='7'],font[size='7'] *{font-size:52px}" +
    "::selection{background:#000000;color:#ffffff}" +
    // The word being read aloud in Notes: the same (<mark data-read>); hidden
    // while words are selected in the text (data-selecting), so only one thing is ever black.
    "mark[data-read]{background:#000000;color:#ffffff}[data-selecting] mark[data-read]{background:transparent;color:inherit}" +
    // A tap never flashes a grey box (iPhone and iPad: wide, over a whole row); a pressed button turns black (below).
    "html{-webkit-tap-highlight-color:transparent}" +
    // Nothing is ever wider than the screen (no sideways scrolling, also with bigger text on a phone): a long address
    // or word breaks to fit, and a field (sized by size= or cols=) narrows to its place. Buttons that wrap onto lines
    // of their own (a narrow phone, bigger text) keep a gap between them, never touching. A right-hand column (a
    // countdown, a price) breaks only between words: breaking anywhere let a long row squeeze it to one letter a line.
    "body{word-wrap:break-word;overflow-wrap:anywhere}td[align=right]{word-wrap:normal;overflow-wrap:normal}button{word-wrap:normal;overflow-wrap:normal;margin-top:2px;margin-bottom:2px}input,textarea,select{max-width:100%;max-width:calc(100vw - 32px);box-sizing:border-box}" +
    // No emoji (the owner's rule): a symbol a browser could draw as a colored picture is drawn as plain text in Desk's
    // own parts (font-variant-emoji); what someone writes (fields, notes) shows as written. tests/no-emoji.cjs keeps
    // them out of the code.
    // Only what's written can be selected (fields, the note being edited or read): the bar, tabs, lists and popups can't
    // (Chromium, so also Windows and Android, makes a popup's text selectable by default; dialog turns that off).
    "html{font-variant-emoji:text}input,textarea,[contenteditable=true],[data-text]{font-variant-emoji:normal}" +
    "html,dialog{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea,[contenteditable=true],[data-text]{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}" +
    // Links are black, never blue. In a list (a row's name: a site, a folder, a note) it's the row's own name, not underlined;
    // in running text (a note being read) it's underlined, so it stands out from the words around it.
    "a:link,a:visited{color:#000000}table[rules=rows] a{text-decoration:none}" +
    "a[role=link]:not([href]){color:#000000;text-decoration:underline;cursor:pointer}table[rules=rows] a[role=link]:not([href]){text-decoration:none}a[data-tab]{color:#000000;text-decoration:none}" +
    // Desk's bar (index.html): its links are black, not blue or underlined, like the tabs; when they wrap onto two rows the rows keep a gap (above each, so the bottom row still stands on the line).
    "#appLinks a,#deskHome{color:#000000;text-decoration:none}#appLinks a>table{display:inline-table;vertical-align:middle;margin-top:4px}" +
    // Controls.
    "button,input,select,textarea{-webkit-appearance:none;appearance:none;border-radius:0;box-shadow:none;color:#000000;background:#ffffff;border:1px solid " + LINE + "}" +
    "button,::file-selector-button{padding:2px 8px;cursor:pointer;-webkit-appearance:none;appearance:none;border-radius:0;color:#000000;background:#ffffff;border:1px solid " + LINE + "}" +
    "button:active:not(:disabled),::file-selector-button:active{background:#000000;color:#ffffff}" +
    // A tapped button or link stays black a moment (data-hit, press below), so a quick tap shows where it landed.
    "button[data-hit]:not(:disabled),a[data-hit],a[data-hit]>table,a[data-hit]>table *{background:#000000;color:#ffffff;-webkit-text-fill-color:#ffffff}" +
    "button:disabled,input:disabled,select:disabled,textarea:disabled{color:" + OFF + ";border-color:" + SOFT + ";cursor:default;opacity:1;-webkit-text-fill-color:" + OFF + "}" +
    // A greyed-out Add or Save lets a tap through to what's under it, so it can say what it waits for (needs, below).
    "button[type=submit]:disabled{pointer-events:none}" +
    "input,textarea{padding:2px 3px}input[type=file]{border:none;padding:0}" +
    // A field that fills its row (Notes' title and text); a frame you type in looks like a text box.
    "[data-desk-field]{width:100%;max-width:100%;box-sizing:border-box}iframe[data-desk-field]{border:1px solid " + LINE + "}" +
    "input::-webkit-search-decoration,input::-webkit-search-cancel-button,input::-webkit-inner-spin-button,input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}input[type=number]{-moz-appearance:textfield}" +
    // A date field opens a list like a menu does, so it wears the menu's arrow, never the browser's calendar icon.
    "input[type=date]{min-height:1.5em;padding-right:21px;background:#ffffff url(\"" + ARROW + "\") no-repeat right 6px center;cursor:pointer}input[type=date]:disabled{background-image:url(\"" + ARROW_OFF + "\")}" +
    "input::-webkit-date-and-time-value{text-align:left}input::-webkit-calendar-picker-indicator{display:none}" +
    "select{padding:2px 21px 2px 4px;background:#ffffff url(\"" + ARROW + "\") no-repeat right 6px center;cursor:pointer}" +
    "select:disabled{background-image:url(\"" + ARROW_OFF + "\")}" +
    "input[type=checkbox]{width:13px;height:13px;padding:0;margin:0 3px 0 0;vertical-align:-2px;background:#ffffff no-repeat center;cursor:pointer}" +
    "input[type=checkbox]:checked{background-image:url(\"" + CHECK + "\")}" +
    "input[type=radio]{width:13px;height:13px;padding:0;margin:0 3px 0 0;vertical-align:-2px;border:none;background:url(\"" + RADIO + "\") no-repeat;cursor:pointer}" +
    "input[type=radio]:checked{background-image:url(\"" + RADIO_ON + "\")}" +
    "input[type=checkbox]:disabled,input[type=radio]:disabled{opacity:.4}" +
    "input[type=range]{height:17px;padding:0;border:none;background:transparent;cursor:pointer}" +
    "input[type=range]::-webkit-slider-runnable-track{height:3px;background:#000000}" +
    "input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:15px;margin-top:-6px;border:1px solid #000000;border-radius:0;background:#ffffff}" +
    "input[type=range]::-moz-range-track{height:3px;background:#000000}input[type=range]::-moz-range-thumb{width:7px;height:13px;border:1px solid #000000;border-radius:0;background:#ffffff}" +
    "progress{-webkit-appearance:none;appearance:none;height:11px;border:1px solid #000000;background:#ffffff}progress::-webkit-progress-bar{background:#ffffff}" +
    "progress::-webkit-progress-value{background:#000000}progress::-moz-progress-bar{background:#000000}" +
    // Two marks, one meaning each. Black with white text: what you picked (the current app and tab, a button while
    // pressed, a menu's option, and the control whose popup is open: data-from, modal.js). A dotted line just outside
    // a control: where you're typing (a field) or the keyboard is (Tab), the Windows way.
    ":focus{outline:none}:focus-visible,a:focus-visible>table{outline:1px dotted #000000;outline-offset:1px}a:focus-visible:has(>table){outline:none}" +
    // A note's writing area is the page itself, not a box: its caret shows where you type, no dotted line.
    "[contenteditable]:focus,[contenteditable]:focus-visible{outline:none}" +
    // rules="rows" draws lines only between rows (Safari also drew one under the last, doubling the line below it).
    "table[frame=void][rules=rows]>tbody>tr:last-child,table[frame=void][rules=rows]>tbody>tr:last-child>td{border-bottom:none}table[frame=void][rules=rows]>tbody>tr:first-child,table[frame=void][rules=rows]>tbody>tr:first-child>td{border-top:none}" +
    "[data-from],button[aria-expanded=true]{background:#000000;color:#ffffff;-webkit-text-fill-color:#ffffff;border-color:#000000;outline:none}a[aria-current]>table,a[aria-current]>table *{color:#ffffff}" +
    // Desk's menu list.
    "#deskAsk{padding:0;width:300px;max-width:calc(100vw - 32px);outline:none}" +
    "#deskTell{position:fixed;z-index:2147483647;margin:0;padding:4px 10px;background:#ffffff;color:#000000;border:3px solid #000000;max-width:calc(100vw - 16px);box-sizing:border-box}" +
    "#deskList{position:fixed;z-index:2147483647;margin:0;padding:0;background:#ffffff;border:3px solid #000000;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}" +
    "#deskList [role=option]{padding:4px 10px;white-space:nowrap;cursor:pointer}" +
    "#deskList [data-hot]{background:#000000;color:#ffffff}#deskList [aria-disabled=true]{color:" + OFF + "}" +
    "#deskList [role=presentation]{padding:4px 6px 2px;font-weight:bold}" +
    // The calendar (a date field's list): a month a page, the day picked black like a menu's.
    "#deskList table{border-collapse:collapse;margin:0 4px 4px}#deskList th{padding:2px 6px;font-weight:normal;color:" + OFF + "}" +
    "#deskList td{padding:4px 6px;text-align:right;cursor:pointer}#deskList td:empty{cursor:default}" +
    "#deskList [data-head]{margin:0}#deskList [data-head] td{padding:6px 4px;cursor:default;text-align:center}#deskList [data-head] td[align=left]{text-align:left}#deskList [data-head] td[align=right]{text-align:right}" +
    // The month's arrows: the menu's arrow turned sideways, bare like it (no box); pressed, black with the arrow white.
    "#deskList [data-step]{border:none;background:none;padding:6px 8px;line-height:0;vertical-align:middle}#deskList [data-step] svg{display:block}";
  // A required field with nothing in it (spaces count as nothing).
  function empty(c) { return !!((c.validity && c.validity.valueMissing) || (typeof c.value === "string" && !c.value.trim())); }
  // Desk's own bubble, never the browser's (each draws its own, off the design): a white box with a popup's black
  // border under the field (over it when there's no room below), saying what it needs, until the next tap or key.
  // Every "invalid" (a page's reportValidity, a form sent with a field missing) shows this one instead (wire).
  var told = null, toldAt = 0;
  function message(el) {
    var v = el.validity || {}, t = el.type;
    if (v.customError) return el.validationMessage;
    if (v.valueMissing) return el.tagName === "SELECT" || t === "radio" ? "Pick one." : t === "checkbox" ? "Check this." : "Fill this in.";
    if (v.rangeUnderflow) return "At least " + el.min + ".";
    if (v.rangeOverflow) return "At most " + el.max + ".";
    if (v.badInput) return "Enter a number.";
    if (v.stepMismatch && (+el.step || 1) === 1) return "Enter a whole number.";
    if (v.typeMismatch && (t === "email" || t === "url")) return t === "email" ? "Enter an email address." : "Enter a website address.";
    return el.validationMessage || "Fill this in.";
  }
  function tell(el, text) {
    untell();
    var doc = el.ownerDocument, b = doc.createElement("div");
    b.id = "deskTell"; b.setAttribute("role", "alert"); b.textContent = text;
    ((el.closest && el.closest("dialog[open]")) || doc.body).appendChild(b);
    told = { b: b, el: el }; toldAt = Date.now(); retell();
  }
  function retell() {
    if (!told) return;
    var b = told.b, el = told.el, de = el.ownerDocument.documentElement;
    if (!el.isConnected) { untell(); return; }
    var r = el.getBoundingClientRect(), h = b.offsetHeight, below = r.bottom + 2 + h <= de.clientHeight - 4 || r.top - h - 2 < 4;
    b.style.left = Math.round(Math.max(4, Math.min(r.left, de.clientWidth - b.offsetWidth - 4))) + "px";
    b.style.top = Math.round(below ? r.bottom + 2 : r.top - h - 2) + "px";
  }
  function untell() { if (told) { told.b.remove(); told = null; } }
  // What a greyed-out Add or Save still waits for, in its form: the first one, in the order they appear, is brought
  // into view and focused, and Desk's bubble says what it needs. That's a required field left empty, one the page
  // marked wrong (setCustomValidity: "Enter an amount above 0."), or a choice with no one field, marked by the page
  // with data-needed="what to do" on the box to show (Routine: "Pick a day."). Returns true if it found one.
  function needs(form) {
    if (!form || !form.querySelectorAll) return false;
    var doc = form.ownerDocument, win = doc.defaultView, all = form.querySelectorAll("input,select,textarea,[data-needed]"), el = null, say = "";
    for (var i = 0; i < all.length && !el; i++) {
      var c = all[i];
      if (c.disabled || c.type === "hidden" || !c.getClientRects().length) continue;
      if (c.hasAttribute("data-needed")) { el = c; say = c.getAttribute("data-needed"); }
      else if (c.willValidate && c.validity && !c.validity.valid) el = c;
      else if (c.required && empty(c)) { el = c; say = "Fill this in."; }
    }
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > win.innerHeight) win.scrollTo(win.pageXOffset, win.pageYOffset + r.top - win.innerHeight / 3);
    // A frame you write in (a note's text): the caret goes in it.
    var inner = null; try { inner = el.tagName === "IFRAME" && el.contentDocument.body; } catch (_) {}
    if (inner && inner.isContentEditable) { inner.focus(); return true; }
    try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    tell(el, say || message(el));
    return true;
  }
  // Desk's own box, never the browser's alert() or confirm() (each browser draws its own, off the design): a popup
  // with the text over a line, then Cancel and OK (DeskLook.confirm), or only OK (DeskLook.alert). done() runs
  // inside the tap on OK (so it can still open sites: Open All), no() on Cancel or Escape. Lines in the text ("\n")
  // stay lines. A browser with no <dialog> shows its own box instead. Tests answer by themselves: window.DESK_ANSWER
  // true (OK) or false (Cancel), each text kept in window.DESK_ASKED.
  function ask(text, yes, done, no) {
    var doc = document, d = doc.createElement("dialog"), over = false, auto = window.DESK_ANSWER;
    if (auto === true || auto === false) { (window.DESK_ASKED = window.DESK_ASKED || []).push(String(text)); if (auto || !yes) { if (done) done(); } else if (no) no(); return; }
    if (typeof d.showModal !== "function") { if (yes ? window.confirm(text) : (window.alert(text), true)) { if (done) done(); } else if (no) no(); return; }
    var end = function (then) { if (over) return; over = true; if (d.open) d.close(); d.remove(); if (then) then(); };
    var t = doc.createElement("table"), say = t.insertRow().insertCell(), row = t.insertRow(), left = row.insertCell(), right = row.insertCell();
    d.id = "deskAsk"; d.tabIndex = -1; d.setAttribute("aria-label", yes ? "Question" : "Message");
    t.width = "100%"; t.cellPadding = "12"; t.cellSpacing = "0"; t.setAttribute("rules", "rows"); say.colSpan = 2; right.align = "right";
    String(text).split("\n").forEach(function (line, i) { if (i) say.appendChild(doc.createElement("br")); say.appendChild(doc.createTextNode(line)); });
    var button = function (cell, label, then) { var b = doc.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", function () { end(then); }); cell.appendChild(b); };
    if (yes) button(left, "Cancel", no); button(right, "OK", done);
    d.addEventListener("cancel", function (e) { e.preventDefault(); end(yes ? no : done); });
    d.appendChild(t); doc.body.appendChild(d); d.showModal(); d.focus({ preventScroll: true });
  }
  window.DeskLook = { css: css, style: "<style>" + css + "</style>", wire: wire, needs: needs,
    confirm: function (text, done, no) { ask(text, true, done, no); }, alert: function (text, then) { ask(text, false, then); } };
  // A list row's text, in the same order in every app: the name; then what it includes, as fold-outs (Steps, Notes),
  // stacked with no gap; then its details (when, how, cost, brand) as the last line(s). A fold-out ends its own line,
  // so nothing adds a break after it (that left a blank line).
  // fold(key, label, html): key, unique on the page (place, item and label), keeps it open when the list redraws.
  var esc = function (t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  window.DeskLook.fold = function (key, label, html) { return '<details data-fold="' + esc(key) + '"><summary><small>' + label + "</small></summary><small>" + html + "</small></details>"; };
  window.DeskLook.notes = function (key, text) { return text ? window.DeskLook.fold(key, "Notes", esc(text).replace(/\n/g, "<br>")) : ""; };
  window.DeskLook.rowText = function (name, folds, details) {
    var h = name, ended = function () { return /<\/details>$/.test(h); };
    (folds || []).filter(Boolean).forEach(function (f) { h += (ended() ? "" : "<br>") + f; });
    if (details) h += (ended() ? "" : "<br>") + "<small>" + details + "</small>";
    return h;
  };
  // Open fold-outs stay open when their list is drawn again (by data-fold), in every app.
  var openFolds = {};
  document.addEventListener("toggle", function (e) { var d = e.target; if (d && d.tagName === "DETAILS" && d.getAttribute("data-fold")) { if (d.open) openFolds[d.getAttribute("data-fold")] = 1; else delete openFolds[d.getAttribute("data-fold")]; } }, true);
  new MutationObserver(function (list) {
    list.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) {
      if (n.nodeType !== 1) return;
      var all = n.matches && n.matches("details[data-fold]") ? [n] : [];
      all = all.concat(Array.prototype.slice.call(n.querySelectorAll ? n.querySelectorAll("details[data-fold]") : []));
      all.forEach(function (d) { if (openFolds[d.getAttribute("data-fold")] && !d.open) d.open = true; });
    }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  // The Mac, iPhone and Android apps call window.shell (updateReady, back; shell.js, catalog.js). Builds made before
  // SHELL 20 call it by Desk's first name: the same thing.
  try { Object.defineProperty(window, "consigliere", { configurable: true, get: function () { return window.shell; } }); } catch (e) {} // old name

  // Tabs, the 2005 way: each tab in its own cell (a one-cell table); the current one is bold, not a link, white on
  // black (picked, like a pressed button); the others get the same room, so nothing moves. Tabs are black, not blue or underlined (a[data-tab], above).
  // Going to another tab (a tap, a key, Desk's copy of the tabs) starts every search over: each Search box empties
  // and its list redraws (its input event), so no tab is left showing a few rows.
  function clearSearches(doc) {
    var boxes = doc.querySelectorAll("input[type=search]");
    for (var i = 0; i < boxes.length; i++) {
      if (!boxes[i].value) continue; boxes[i].value = "";
      var e; try { e = new Event("input", { bubbles: true }); } catch (_) { e = doc.createEvent("Event"); e.initEvent("input", true, false); }
      boxes[i].dispatchEvent(e);
    }
  }
  window.DeskTab = function (a, on, label, href) {
    if (on) { var doc = a.ownerDocument, was = doc.deskTab; doc.deskTab = a; if (was && was !== a) clearSearches(doc); }
    var t = document.createElement("table"), td; t.setAttribute("cellspacing", "0"); t.setAttribute("cellpadding", "5");
    if (on) t.setAttribute("bgcolor", "#000000");
    td = t.insertRow().insertCell();
    if (on) { var b = document.createElement("b"); b.textContent = label; td.appendChild(b); a.removeAttribute("href"); a.setAttribute("aria-current", "page"); }
    else { td.textContent = label; a.href = href; a.removeAttribute("aria-current"); }
    a.replaceChildren(t);
  };

  // Menus: a click, tap or key on a <select> (or a date field: a calendar) opens Desk's list instead of the device's. The <select> stays the
  // real control (its value, change events, labels and forms work as before); the list only picks an option.
  // wire(doc, box): listens in doc (a page, or a popup's frame); the list is drawn in box (the popup itself,
  // so it can leave the frame but stays inside the popup) or else in the page, over everything.
  var list = null, owner = null, hot = -1, rows = [], typed = "", typedAt = 0;
  // iPhone and iPad (every browser there is Safari inside): a menu or date field that gets focus opens Apple's own
  // picker, whatever gave it focus (a tap on its label, the keyboard's arrows to the next field, the page). So there,
  // Desk never focuses one, and one that gets focus anyway lets it go at once (a tap on it opens Desk's menu).
  var APPLE = /^iP(hone|ad|od)/.test(navigator.platform || "") || (/^Mac/.test(navigator.platform || "") && navigator.maxTouchPoints > 1);
  var pickable = function (s) { return s && !s.disabled && !s.readOnly && (s.tagName === "SELECT" ? !(s.multiple || s.size > 1) : s.tagName === "INPUT" && s.type === "date") ? s : null; };
  var focusOn = function (s) { if (s.type !== "date" && !APPLE) s.focus({ preventScroll: true }); };
  function wire(doc, box) {
    if (!doc || doc.deskWired) return; doc.deskWired = true;
    // Someone's here: every touch, key or wheel in any Desk page or popup tells Desk (lock.js DeskHere). Not scroll:
    // a page scrolls by itself too (Notes follows what it reads aloud).
    var here = function () { try { var t = (doc.defaultView || window).top; if (t.DeskHere) t.DeskHere.touch(); } catch (_) {} };
    ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (t) { doc.addEventListener(t, here, { capture: true, passive: true }); });
    // One selection in all of Desk, ever: each page, popup and note text is its own document, and a browser keeps one
    // selection per document, so the title and the note's text (or two notes) could both stay highlighted. Selecting
    // anything here clears what's selected in every other Desk document (frames of the same site) and in every other
    // text box (one that's not being typed in can still show its old highlight, Safari), and a second
    // range in this one (Firefox's Ctrl+drag) is dropped, keeping the newest. A caret (nothing selected) is left alone.
    var picked = function (el) { try { return !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.selectionEnd > el.selectionStart; } catch (_) { return false; } };
    var clear = function (w, keep) {
      var d; try { d = w.document; } catch (_) { return; }
      if (!d) return;
      var s = d.getSelection && d.getSelection(), f = d.querySelectorAll ? d.querySelectorAll("input,textarea") : [];
      if (d !== doc && s && !s.isCollapsed) s.removeAllRanges();
      for (var k = 0; k < f.length; k++) if (f[k] !== keep && picked(f[k])) try { f[k].setSelectionRange(f[k].selectionEnd, f[k].selectionEnd); } catch (_) {}
      for (var i = 0; i < w.frames.length; i++) clear(w.frames[i], keep);
    };
    var only = function (e) {
      var s = doc.getSelection && doc.getSelection(); if (!s) return;
      if (s.rangeCount > 1) { var r = s.getRangeAt(s.rangeCount - 1); s.removeAllRanges(); s.addRange(r); }
      var keep = picked(e && e.target) ? e.target : picked(doc.activeElement) ? doc.activeElement : null; // the box being selected in
      if (s.isCollapsed && !keep) return;
      var w = doc.defaultView, top = w; try { while (top.parent !== top && top.parent.document) top = top.parent; } catch (_) {}
      clear(top, keep);
    };
    doc.addEventListener("selectionchange", only); doc.addEventListener("select", only, true);
    // What's still needed says so, everywhere: the label of every control marked `required` ends with " *" while it's
    // empty, added and taken off here as fields are filled, emptied, or become required or not (pages only set
    // `required`). So the stars left are what Add waits for; with everything filled there are none. A required choice
    // with no one control (Routine's days and Time) puts the * in its own name while nothing is picked.
    var marking = false, mark = function () {
      if (marking) return; marking = true;
      var labels = doc.getElementsByTagName("label");
      for (var i = 0; i < labels.length; i++) {
        var l = labels[i], c = l.control, star = l.querySelector("[data-desk-star]");
        var want = !!(c && c.required && !c.disabled && c.type !== "checkbox" && c.type !== "radio" && empty(c));
        if (want && !star) {
          star = doc.createElement("span"); star.setAttribute("data-desk-star", ""); star.textContent = " *";
          var at = null; // before the field's line break (or the field) when the label holds it, else at the end
          if (l.contains(c)) for (var n = l.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (n.tagName === "BR" || n === c || n.contains(c))) { at = n; break; }
          l.insertBefore(star, at);
        } else if (!want && star) star.parentNode.removeChild(star);
      }
      marking = false;
    };
    if (typeof MutationObserver !== "undefined") new MutationObserver(mark).observe(doc, { subtree: true, childList: true, attributes: true, attributeFilter: ["required", "disabled", "for"] });
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mark); else mark();
    var remark = function (e) { if (e.target && e.target.required) mark(); };
    doc.addEventListener("input", remark, true); doc.addEventListener("change", remark, true);
    // A tap on a greyed-out Add or Save (it lets taps through), or Enter in its form, shows what it still waits for.
    doc.addEventListener("click", function (e) {
      if (e.defaultPrevented) return;
      var off = doc.querySelectorAll("button:disabled");
      for (var i = 0; i < off.length; i++) {
        var b = off[i], r = b.getBoundingClientRect();
        if (b.type === "submit" && b.form && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { needs(b.form); return; }
      }
    });
    doc.addEventListener("keydown", function (e) {
      var t = e.target, form = t && t.form;
      if (e.key !== "Enter" || e.isComposing || !form || t.tagName !== "INPUT" || /^(checkbox|radio|button|submit|file)$/.test(t.type)) return;
      var subs = form.querySelectorAll("button[type=submit],button:not([type]),input[type=submit]"), on = false;
      for (var i = 0; i < subs.length; i++) if (!subs[i].disabled) on = true;
      if (subs.length && !on) setTimeout(function () { if (!e.defaultPrevented) needs(form); }); // unless the page uses Enter itself
    });
    // Desk doesn't zoom by pinching, anywhere (the page, its side with the QR code, every frame and popup): the
    // viewport stops it on phones; this stops a trackpad pinch (a wheel with ctrl, or Safari's gestures) on computers.
    // Cmd/Ctrl with + and - still zoom, for anyone who needs bigger text.
    doc.addEventListener("wheel", function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false, capture: true });
    ["gesturestart", "gesturechange", "gestureend"].forEach(function (t) { doc.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false, capture: true }); });
    // A row's link opens something in the app, not an address: it has none (role=link, no href), so a long press or
    // a firm click never shows a link bubble ("desk://...", the app's own address). Enter and Space open it.
    doc.addEventListener("keydown", function (e) {
      var t = e.target; if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !t || !t.matches || !t.matches("a[role=link]:not([href])")) return;
      e.preventDefault(); t.click();
    });
    // Nothing is dragged out of Desk: pressing on a row and moving drags its title and address (the bubble with
    // "desk://app/..." on the Mac). Text boxes still drag their own text.
    doc.addEventListener("dragstart", function (e) {
      var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      if (t && t.closest && t.closest("input,textarea,[contenteditable=true]")) return;
      e.preventDefault();
    }, true);
    // Delete (Backspace) outside a text field does nothing: some browsers and the Mac app's web view take it as
    // Back, and the page, or a frame in it (a note being read), goes blank.
    doc.addEventListener("keydown", function (e) {
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      var t = e.target, tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable) || (doc.designMode === "on")) return;
      e.preventDefault();
    }, true);
    var start = null;
    var pick = function (e) { return pickable(e.target && e.target.closest && e.target.closest("select,input[type=date]")); };
    doc.addEventListener("mousedown", function (e) {
      var was = owner;
      if (list && !list.contains(e.target)) close();
      var s = pick(e); if (!s || e.button) return;
      // A second tap on the open menu (its arrow too) closes it, like the device's own.
      e.preventDefault(); if (was === s) return; focusOn(s); open(s, box);
    }, true);
    // A date field isn't focused by a tap (Safari opens its own calendar on focus); a click on it does nothing else.
    doc.addEventListener("click", function (e) { var s = pick(e); if (s && s.type === "date") e.preventDefault(); }, true);
    doc.addEventListener("touchstart", function (e) {
      var was = owner;
      if (list && !list.contains(e.target)) close();
      var s = pick(e); if (!s) return;
      e.preventDefault(); start = { s: s, was: was === s, x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { capture: true, passive: false });
    doc.addEventListener("touchend", function (e) {
      var t = start; start = null; if (!t || pick(e) !== t.s) return;
      if (t.was) { e.preventDefault(); return; }
      var c = e.changedTouches[0]; if (Math.abs(c.clientX - t.x) > 10 || Math.abs(c.clientY - t.y) > 10) return;
      e.preventDefault(); focusOn(t.s); open(t.s, box);
    }, { capture: true, passive: false });
    // The browser's bubble never shows: Desk's says it (tell), for the first field a form found wanting.
    doc.addEventListener("invalid", function (e) { e.preventDefault(); if (!told || Date.now() - toldAt > 300) tell(e.target, message(e.target)); }, true);
    ["mousedown", "touchstart", "keydown", "input", "change"].forEach(function (t) { doc.addEventListener(t, untell, true); });
    doc.addEventListener("scroll", retell, true); (doc.defaultView || window).addEventListener("resize", retell);
    if (APPLE) doc.addEventListener("focusin", function (e) { var s = pickable(e.target); if (s) s.blur(); }, true);
    doc.addEventListener("keydown", function (e) {
      if (cal || (APPLE && list)) { key(e); return; } // the calendar has the keys while open (its field isn't focused), and so does a menu on an iPad
      var s = e.target; if (!s || !(s.tagName === "SELECT" || s.type === "date") || s.disabled || s.multiple) return;
      if (owner === s) { key(e); return; }
      // A date field keeps its own arrows (they change the day, month or year typed in it).
      var opens = s.type === "date" ? e.key === " " || e.key === "Enter" || e.key === "F4" || (e.altKey && e.key === "ArrowDown") : e.key === " " || e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "F4";
      if (opens) { e.preventDefault(); open(s, box); }
    }, true);
    // A number never shows more than its max, even while typing (31 in a box up to 12 becomes 12); under its min,
    // it's raised once you leave it (typing 15 into a box from 10 goes through 1).
    var fit = function (t, done) {
      if (!t || t.tagName !== "INPUT" || t.type !== "number" || t.value === "") return;
      var v = +t.value;
      if (t.max !== "" && v > +t.max) t.value = t.max; else if (done && t.min !== "" && v < +t.min) t.value = t.min;
    };
    doc.addEventListener("input", function (e) { fit(e.target, false); }, true);
    doc.addEventListener("change", function (e) { fit(e.target, true); }, true);
    press(doc);
    var away = function (e) { if (list && !(e.target && list.contains && list.contains(e.target))) close(); };
    doc.addEventListener("scroll", away, true);
    // A resize (a turned phone, the keyboard going away as a menu is tapped, a popup fitting its content) moves the
    // open menu along; it closes only if its field is gone from view.
    (doc.defaultView || window).addEventListener("resize", function () {
      if (!list) return;
      var r = owner.isConnected && owner.getBoundingClientRect();
      if (!r || !r.width) close(); else place(owner);
    });
    (doc.defaultView || window).addEventListener("blur", function () { setTimeout(function () { if (list && !list.ownerDocument.hasFocus() && !owner.ownerDocument.hasFocus()) close(); }, 0); });
  }
  // Every tap shows where it landed, then acts. A button or link turns black as the finger or mouse goes down and
  // stays so for HIT_MS at least; its action runs as usual (never held back or replayed: pop-ups, Open All, the
  // keyboard, the clipboard and notification asks only work inside the tap itself). A checkbox or radio shows its new
  // state for HOLD_MS before the page hears of it (its input and change events wait), so a row that moves or a form
  // that redraws doesn't hide the tick. Meanwhile another tap on it does nothing; a tap anywhere else, a key, or
  // leaving delivers it first. data-now on a box: it acts at once (it asks for something that needs the tap, like
  // notifications: Routine's Reminders). A button whose action moves its row (Pause, Undo Payment: data-moves) is held
  // the same way, black, so you see what you tapped before the row goes; only such buttons, since they need nothing
  // from the tap itself. window.DESK_INSTANT (tests that tap hundreds of times): every box and button acts at once.
  // The boxes waiting are shared by a page and its popups' frames: a tap on the popup's Save delivers the popup's box.
  var HIT_MS = 150, HOLD_MS = 450, held = [], replaying = false;
  // A box made of parts (a task and its steps): the main box has data-parts="KEY", each part data-part-of="KEY". A
  // tap shows the other boxes at once, while the tap is still held: the main box checks or unchecks all its parts,
  // and the parts check the main box when they're all checked (unchecking one unchecks it). Only what's shown; the
  // page does the rest when the tap arrives. Any page, any list: nothing to set up beyond the two attributes.
  function parts(t) {
    var doc = t.ownerDocument, key = t.getAttribute("data-parts"), of = t.getAttribute("data-part-of"), q = function (s) { return [].slice.call(doc.querySelectorAll(s)); };
    var esc = function (v) { return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, "\\$&"); };
    if (key != null) q('input[data-part-of="' + esc(key) + '"]').forEach(function (b) { if (!b.disabled) b.checked = t.checked; });
    else if (of != null) { var all = q('input[data-part-of="' + esc(of) + '"]'); q('input[data-parts="' + esc(of) + '"]').forEach(function (m) { m.checked = all.every(function (b) { return b.checked; }); }); }
  }
  function press(doc) {
    var win = doc.defaultView || window, hitEl = null, hitAt = 0, hitT = 0;
    // Navigation already has a black current choice. Never paint another one black on pointer-down:
    // the selection moves on the click, so there is always only one black tab or app. Desk's name (#deskHome, to Sync)
    // is navigation too: never painted black (big text in a tight black box, cut off).
    var pressable = function (t) { var c = t && t.closest && t.closest("button,a[href],a[role=link]"); return c && !c.disabled && !c.matches("a[data-tab],#appLinks a,#deskHome") ? c : null; };
    var unhit = function () { clearTimeout(hitT); if (hitEl) hitEl.removeAttribute("data-hit"); hitEl = null; };
    var hit = function (c) { if (hitEl !== c) unhit(); clearTimeout(hitT); hitEl = c; c.setAttribute("data-hit", ""); hitAt = Date.now(); };
    var letGo = function () { var el = hitEl; if (!el || heldFor(el)) return; clearTimeout(hitT); hitT = setTimeout(function () { if (hitEl === el) unhit(); }, Math.max(0, HIT_MS - (Date.now() - hitAt))); };
    var deliver = function (h) {
      clearTimeout(h.t); if (h.el === hitEl) unhit(); replaying = true;
      try { h.types.forEach(function (type) { if (type === "click") h.el.click(); else h.el.dispatchEvent(new Event(type, { bubbles: true })); }); } finally { replaying = false; }
    };
    var instant = function () { return win.DESK_INSTANT || window.DESK_INSTANT; };
    var flush = function () { var all = held; held = []; all.forEach(deliver); };
    var heldFor = function (el) { for (var i = 0; i < held.length; i++) if (held[i].el === el) return held[i]; return null; };
    var box = function (t) { return t && t.tagName === "INPUT" && (t.type === "checkbox" || t.type === "radio") ? t : null; };
    doc.addEventListener("pointerdown", function (e) { if (e.button) return; var c = pressable(e.target); if (c) hit(c); }, true);
    doc.addEventListener("pointerup", letGo, true);
    doc.addEventListener("pointercancel", unhit, true); // a scroll, not a tap
    doc.addEventListener("click", function (e) {
      if (replaying) return; // a held tap acting now: already shown
      var t = e.target, label = t && t.closest && t.closest("label"), own = box(t) || (label && label.control);
      if (own && heldFor(own)) { e.preventDefault(); return; } // still showing its last tap
      if (box(t)) parts(t);
      var mover = t && t.closest && t.closest("button[data-moves]");
      if (mover && heldFor(mover)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (held.length) flush();
      if (mover && !mover.disabled && !instant()) {
        e.preventDefault(); e.stopImmediatePropagation(); hit(mover);
        var h = { el: mover, types: ["click"] }; held.push(h);
        h.t = setTimeout(function () { var i = held.indexOf(h); if (i >= 0) { held.splice(i, 1); deliver(h); } }, HOLD_MS);
        return;
      }
      var c = pressable(t); if (c && c !== hitEl) hit(c); // a key's click (Enter, space) marks it too
      letGo();
    }, true);
    doc.addEventListener("keydown", function () { if (held.length) flush(); }, true);
    ["input", "change"].forEach(function (type) {
      win.addEventListener(type, function (e) {
        var t = box(e.target);
        if (replaying || !t || !e.isTrusted || t.hasAttribute("data-now") || instant()) return;
        e.stopImmediatePropagation();
        var h = heldFor(t);
        if (!h) { h = { el: t, types: [] }; held.push(h); h.t = setTimeout(function () { var i = held.indexOf(h); if (i >= 0) { held.splice(i, 1); deliver(h); } }, HOLD_MS); }
        if (h.types.indexOf(type) < 0) h.types.push(type);
      }, true);
    });
    win.addEventListener("pagehide", function () { if (held.length) flush(); });
    doc.addEventListener("visibilitychange", function () { if (doc.hidden && held.length) flush(); });
  }

  function open(s, box) {
    close();
    var doc = document, host = box || (s.ownerDocument === doc && s.closest("dialog[open]")) || doc.body;
    owner = s; rows = [];
    list = doc.createElement("div"); list.id = "deskList"; list.setAttribute("role", "listbox");
    if (s.type === "date") { calendar(s, host); return; }
    if (s.getAttribute("aria-label")) list.setAttribute("aria-label", s.getAttribute("aria-label"));
    var add = function (o) {
      if (o.hidden) return;
      var r = doc.createElement("div"); r.setAttribute("role", "option"); r.textContent = o.label || o.text || "\u00a0";
      if (o.disabled || (o.parentNode && o.parentNode.disabled)) r.setAttribute("aria-disabled", "true");
      r.setAttribute("aria-selected", o.selected ? "true" : "false");
      r.deskIndex = o.index; rows.push(r); list.appendChild(r);
    };
    for (var i = 0; i < s.children.length; i++) {
      var c = s.children[i];
      if (c.tagName === "OPTGROUP") { var g = doc.createElement("div"); g.setAttribute("role", "presentation"); g.textContent = c.label; list.appendChild(g); for (var j = 0; j < c.children.length; j++) add(c.children[j]); }
      else if (c.tagName === "OPTION") add(c);
    }
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("mousemove", function (e) { var r = e.target.closest("[role=option]"); if (r) light(rows.indexOf(r), false); });
    list.addEventListener("click", function (e) { var r = e.target.closest("[role=option]"); if (r && r.getAttribute("aria-disabled") !== "true") choose(r.deskIndex); });
    list.addEventListener("touchmove", function (e) { e.stopPropagation(); }, { passive: true });
    host.appendChild(list);
    place(s);
    var cur = -1; for (var k = 0; k < rows.length; k++) if (rows[k].deskIndex === s.selectedIndex) cur = k;
    light(cur, true);
    s.setAttribute("aria-expanded", "true");
  }
  // Within the popup's inner border (or the window on a page), with a scrolling list when it cannot fit.
  var grown = 0, grew = false; // how much Desk's popup grew for the open list (DeskModal.grow)
  function place(s) {
    var r = s.getBoundingClientRect(), x = r.left, y = r.top, win = s.ownerDocument.defaultView;
    while (win && win !== window && win.frameElement) { var f = win.frameElement.getBoundingClientRect(); x += f.left; y += f.top; win = win.parent; }
    var W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    var left = 4, top = 4, right = W - 4, bottom = H - 4, host = list.parentElement;
    if (host && host.tagName === "DIALOG") {
      var b = host.getBoundingClientRect();
      left = Math.max(left, b.left + host.clientLeft + 1); top = Math.max(top, b.top + host.clientTop + 1);
      right = Math.min(right, b.left + host.clientLeft + host.clientWidth - 1);
      bottom = Math.min(bottom, b.top + host.clientTop + host.clientHeight - 1);
    }
    var width = Math.max(1, right - left), height = Math.max(1, bottom - top);
    list.style.boxSizing = "border-box"; list.style.minWidth = Math.min(width, r.width) + "px"; list.style.maxWidth = width + "px";
    list.style.maxHeight = "none";
    var h = list.scrollHeight + 6, below = Math.max(0, bottom - (y + r.height + 1)), above = Math.max(0, y - top - 1);
    // Not room for all of it in Desk's popup: the popup grows to make room (as far as the screen lets it), then the
    // list is placed again; it shrinks back when the list closes. Only past that does the list scroll.
    var M = window.DeskModal;
    if (!grew && host && M && M.grow && M.dialog === host && Math.max(below, above) < h) { grown += h - Math.max(below, above); grew = true; M.grow(grown); try { place(s); } finally { grew = false; } return; }
    var down = below >= Math.min(h, 160) || below >= above, room = down ? below : above;
    // In a very short popup use its full inside, even over the field, instead of overflowing its border.
    if (room < Math.min(h, 80)) room = height;
    room = Math.min(height, Math.max(1, room)); list.style.maxHeight = room + "px";
    var lh = list.offsetHeight, lw = list.offsetWidth;
    list.style.left = Math.round(Math.max(left, Math.min(x, right - lw))) + "px";
    list.style.top = Math.round(Math.max(top, Math.min(down ? y + r.height + 1 : y - lh - 1, bottom - lh))) + "px";
  }
  function light(k, scroll) {
    if (hot >= 0 && rows[hot]) rows[hot].removeAttribute("data-hot");
    hot = k; if (k < 0 || !rows[k]) return;
    rows[k].setAttribute("data-hot", ""); if (scroll) rows[k].scrollIntoView({ block: "nearest" });
  }
  function move(step) {
    var k = hot;
    for (var n = 0; n < rows.length; n++) { k += step; if (k < 0 || k >= rows.length) return; if (rows[k].getAttribute("aria-disabled") !== "true") { light(k, true); return; } }
  }
  function key(e) {
    var k = e.key;
    if (cal) { calKey(e); return; }
    if (k === "ArrowDown") move(1); else if (k === "ArrowUp") move(-1);
    else if (k === "Home") { hot = -1; move(1); } else if (k === "End") { hot = rows.length; move(-1); }
    else if (k === "PageDown") { for (var i = 0; i < 8; i++) move(1); } else if (k === "PageUp") { for (var j = 0; j < 8; j++) move(-1); }
    else if (k === "Enter" || k === " ") { if (hot >= 0) choose(rows[hot].deskIndex); else close(); }
    else if (k === "Escape") close();
    else if (k === "Tab") { if (hot >= 0) choose(rows[hot].deskIndex); return; }
    else if (k.length === 1) {
      var now = Date.now(); typed = (now - typedAt < 800 ? typed : "") + k.toLowerCase(); typedAt = now;
      for (var m = 0; m < rows.length; m++) if (rows[m].textContent.toLowerCase().indexOf(typed) === 0 && rows[m].getAttribute("aria-disabled") !== "true") { light(m, true); break; }
    } else return;
    e.preventDefault(); e.stopPropagation();
  }
  function choose(index) {
    var s = owner; close(); if (!s || !s.isConnected) return;
    focusOn(s);
    if (s.selectedIndex === index) return;
    s.selectedIndex = index;
    s.dispatchEvent(new Event("input", { bubbles: true }));
    s.dispatchEvent(new Event("change", { bubbles: true }));
  }
  // The calendar: the input stays the real field (its value, min and max, change events); this only picks a day.
  // Weeks start as the device's region does; always six rows, so the box keeps its size from month to month.
  var cal = null;
  var ymd = function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
  var day = function (v) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  function calendar(s, host) {
    var first = 0; try { var wi = new Intl.Locale(navigator.language); wi = wi.getWeekInfo ? wi.getWeekInfo() : wi.weekInfo; if (wi) first = wi.firstDay % 7; } catch (e) {}
    var now = day(s.value) || new Date();
    cal = { s: s, host: host, first: first, at: new Date(now.getFullYear(), now.getMonth(), now.getDate()) };
    list.setAttribute("role", "dialog"); list.setAttribute("aria-label", "Choose a date");
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("mousemove", function (e) {
      var c = e.target.closest("[data-day]"); if (!c || c.getAttribute("aria-disabled") === "true" || c.hasAttribute("data-hot")) return;
      var was = list.querySelector("[data-hot]"); if (was) was.removeAttribute("data-hot"); c.setAttribute("data-hot", ""); cal.at = day(c.getAttribute("data-day"));
    });
    list.addEventListener("click", function (e) {
      var st = e.target.closest("[data-step]"), c = e.target.closest("[data-day]");
      if (st) { cal.at = new Date(cal.at.getFullYear(), cal.at.getMonth() + +st.getAttribute("data-step"), 1); draw(); }
      else if (c && c.getAttribute("aria-disabled") !== "true") pickDay(c.getAttribute("data-day"));
    });
    list.addEventListener("touchmove", function (e) { e.stopPropagation(); }, { passive: true });
    host.appendChild(list); draw(); s.setAttribute("aria-expanded", "true");
  }
  function draw() {
    var doc = list.ownerDocument, s = cal.s, y = cal.at.getFullYear(), m = cal.at.getMonth(), today = ymd(new Date());
    var lo = s.min || "", hi = s.max || "", el = function (t, text) { var x = doc.createElement(t); if (text != null) x.textContent = text; return x; };
    list.textContent = "";
    // The month between its two arrows, like a popup's title between its buttons.
    var t = el("table"), r = t.insertRow(), head = r.insertCell(); head.colSpan = 7; head.setAttribute("role", "presentation");
    var row = head.appendChild(el("table")); row.width = "100%"; row.setAttribute("data-head", "");
    // Drawn arrows, the menu's arrow on its side: never arrow symbols (an iPhone draws those as colored emoji; tests/no-emoji.cjs).
    var arrow = function (left) {
      var b = el("button"), g = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), i;
      g.setAttribute("width", "4"); g.setAttribute("height", "7"); g.setAttribute("shape-rendering", "crispEdges"); g.setAttribute("fill", "currentColor");
      for (i = 0; i < 4; i++) { var p = doc.createElementNS("http://www.w3.org/2000/svg", "rect"); p.setAttribute("x", left ? 3 - i : i); p.setAttribute("y", i); p.setAttribute("width", "1"); p.setAttribute("height", 7 - 2 * i); g.appendChild(p); }
      b.appendChild(g); return b;
    };
    var hr = row.insertRow(), bc = hr.insertCell(), mid = hr.insertCell(), nc = hr.insertCell(), back = bc.appendChild(arrow(true)), next = nc.appendChild(arrow(false));
    back.type = next.type = "button"; back.tabIndex = next.tabIndex = -1; back.setAttribute("data-step", "-1"); next.setAttribute("data-step", "1");
    back.setAttribute("aria-label", "Previous month"); next.setAttribute("aria-label", "Next month"); bc.align = "left"; nc.align = "right";
    mid.align = "center"; mid.appendChild(el("b", cal.at.toLocaleDateString(undefined, { month: "long", year: "numeric" })));
    r = t.insertRow();
    for (var i = 0; i < 7; i++) r.appendChild(el("th", new Date(2023, 0, 1 + ((cal.first + i) % 7)).toLocaleDateString(undefined, { weekday: "narrow" })));
    var start = (new Date(y, m, 1).getDay() - cal.first + 7) % 7, days = new Date(y, m + 1, 0).getDate();
    for (var k = 0; k < 42; k++) {
      if (k % 7 === 0) r = t.insertRow();
      var c = r.insertCell(), n = k - start + 1; if (n < 1 || n > days) continue;
      var v = ymd(new Date(y, m, n)); c.textContent = n; c.setAttribute("data-day", v);
      if ((lo && v < lo) || (hi && v > hi)) c.setAttribute("aria-disabled", "true");
      if (v === ymd(cal.at)) c.setAttribute("data-hot", "");
      if (v === s.value) c.setAttribute("aria-selected", "true");
      if (v === today) c.style.fontWeight = "bold";
    }
    list.appendChild(t); place(s);
  }
  function calKey(e) {
    var k = e.key, a = cal.at, d = a.getDate(), m = a.getMonth(), y = a.getFullYear(), go = null;
    if (k === "ArrowLeft") go = new Date(y, m, d - 1); else if (k === "ArrowRight") go = new Date(y, m, d + 1);
    else if (k === "ArrowUp") go = new Date(y, m, d - 7); else if (k === "ArrowDown") go = new Date(y, m, d + 7);
    else if (k === "PageUp") go = new Date(y, m - 1, Math.min(d, new Date(y, m, 0).getDate()));
    else if (k === "PageDown") go = new Date(y, m + 1, Math.min(d, new Date(y, m + 2, 0).getDate()));
    else if (k === "Enter" || k === " ") { pickDay(ymd(a)); }
    else if (k === "Escape" || k === "Tab") { close(); if (k === "Tab") return; }
    else return;
    if (go) { cal.at = go; draw(); }
    e.preventDefault(); e.stopPropagation();
  }
  function pickDay(v) {
    var s = cal.s; if ((s.min && v < s.min) || (s.max && v > s.max)) return;
    close(); if (!s.isConnected || s.value === v) return;
    s.value = v; s.dispatchEvent(new Event("input", { bubbles: true })); s.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function close() {
    cal = null;
    if (grown) { grown = 0; if (window.DeskModal && DeskModal.grow) DeskModal.grow(0); }
    if (owner) owner.removeAttribute("aria-expanded");
    if (list) list.remove();
    list = null; owner = null; hot = -1; rows = [];
  }

  // Every app page ends the same way: a closing line one paragraph space (16px) below its last part, then 16px more,
  // whether or not it says something. The app sets what it says (<body data-desk-end="17 Tasks">, small and centered);
  // empty, the same height stays (the zero-width space keeps the line), so every page and tab ends alike however many
  // rows it has. Only an app's own page, not Desk's or a popup.
  var app = /\/apps\/[^/]+\//.test(location.pathname);
  // Scrolling stops at a page's ends: no white space pulled in past the top or bottom (the bounce). Only pages (Desk
  // and its apps): a frame inside a popup (Notes's text) would then keep a scroll over it from reaching the popup.
  var still = "html,body{overscroll-behavior:none}";
  var page = app ? "body::after{content:attr(data-desk-end) \"\\200b\";display:block;text-align:center;font-size:smaller;margin-top:16px;padding-bottom:16px}" : "";
  // Loading: an app's page shows only "Loading…" until it says it's drawn with its saved things in
  // (DeskLook.ready(), once, after its first screen), then all of it at once: never an empty list that fills a
  // moment later. Desk keeps the app hidden until then too (shell.js, "ready"). An app that never says it still
  // shows after READY_MAX, never stuck on Loading….
  if (app) {
    page += "html.deskWait body>*{visibility:hidden!important}html.deskWait body::before{content:\"Loading\2026\";position:fixed;left:0;right:0;top:45%;text-align:center;visibility:visible}";
    document.documentElement.className += " deskWait";
    var READY_MAX = 8000, readyTimer = setTimeout(function () { DeskLook.ready(true); }, READY_MAX);
    // A browser missing something the app needs stops it before it's drawn: Desk says so (shell.js "broken"),
    // never a half-drawn or blank page.
    window.addEventListener("error", function (e) {
      var m = String((e && e.message) || "").replace(/^Uncaught /, "");
      if (!window.deskReady && /^(SyntaxError|TypeError|ReferenceError)\b/.test(m)) try { window.parent.postMessage({ shell: "broken", error: m.slice(0, 160) }, "*"); } catch (x) {}
    });
    window.DeskLook.ready = function (late) {
      if (window.deskReady) return; window.deskReady = true; clearTimeout(readyTimer);
      var html = document.documentElement; html.className = html.className.replace(/\s*\bdeskWait\b/g, ""); if (!html.className) html.removeAttribute("class"); // nothing left behind
      try { if (window.parent !== window) window.parent.postMessage({ shell: "ready", late: late === true }, "*"); } catch (e) {}
    };
  } else window.DeskLook.ready = function () {};
  var s = document.createElement("style"); s.textContent = css + page + still; (document.head || document.documentElement).appendChild(s);
  wire(document);
})();
