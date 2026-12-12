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
  var R = "data:font/woff;base64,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";
  var B = "data:font/woff;base64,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";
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
