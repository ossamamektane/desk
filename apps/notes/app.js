// Notes: reads your texts aloud with AI voices (through your worker), selecting each word as it's read.
// Plain HTML only (see README.md). Texts are kept in this device's database (IndexedDB) and synced through GitHub.
"use strict";
// A cached older page may not have loaded the popup helper yet: keep the full-page editors.
if (!window.DeskModal) window.DeskModal = { supported: false, get: function () { return null; }, listen: function (t, f) { document.addEventListener(t, f); }, open: function () { return false; }, close: function () {}, isOpen: function () { return false; } };
// The version is the ?v= number on app.js in index.html, set by the build whenever the file changes (tools/versions.py).
const VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
// The app's name: the page's title.
const PAGE_TITLE = document.title;
const $ = (id) => (DeskModal.isOpen() && DeskModal.get(id)) || document.getElementById(id) || DeskModal.get(id);
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// ---------- Storage ----------
// docs: the library (synced). shared: every setting (speed, follow along, skips, play with other audio, voice):
// they sync. The worker's address is Desk's (Keys.worker(), Desk > Sync). prefs: what this device remembers for itself (open tab, last sync). The voice syncs too:
// AI voices are the same on every device.
// Each text: { id, title, text, updatedAt (title/text/deleted), pos {s, c}, posAt, openedAt, deletedAt }.
// Every name Notes saves under comes from its folder (NOTES.id, from keys.js): ID-docs, ID-prefs and ID-shared on this device, the ID
// database (the library), the ID-voice cache, and apps/ID/data.json on GitHub (marked with NOTES.name).
const NOTES = { id: Keys.app.id, name: Keys.app.name };
const DOCS = NOTES.id + "-docs", PREFS = NOTES.id + "-prefs", SHARED = NOTES.id + "-shared";
let docs = [], prefs = { tab: "library" }, shared = { rate: 1, follow: true, mix: false, voice: "ai:en-US-AvaMultilingualNeural", modifiedAt: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch (e) {}
try { Object.assign(shared, JSON.parse(localStorage.getItem(SHARED)) || {}); } catch (e) {}
// Notes kept the worker's address in its settings before. Desk keeps it now (Desk > Sync): it's dropped here.
function fixShared() { delete shared.worker; }
fixShared();
// Play With Other Audio was this device's only (prefs.mix) before: moved into shared once, so it syncs.
if ("mix" in prefs) { shared.mix = !!prefs.mix; delete prefs.mix; try { localStorage.setItem(SHARED, JSON.stringify(shared)); localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {} }
// sync: true when the change should go to GitHub (reading position alone waits for a pause, see savePos).
// Texts and notes live in IndexedDB, not localStorage: localStorage is shared by every app on
// OWNER.github.io (Routine too) and holds only 5 MB, so long texts here must never fill it up.
const DB = (() => {
  let open = null;
  const db = () => open || (open = new Promise((ok, no) => { const r = indexedDB.open(NOTES.id, 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = (mode, f) => db().then((d) => new Promise((ok, no) => { const t = d.transaction("kv", mode), q = f(t.objectStore("kv")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }));
  return { get: (k) => run("readonly", (st) => st.get(k)), set: (k, v) => run("readwrite", (st) => st.put(v, k)), del: (k) => run("readwrite", (st) => st.delete(k)) };
})();
let booted = false;
const saveDocs = (sync) => { if (!booted) return; DB.set("docs", docs).catch(() => DeskLook.alert("Couldn't save. The device may be out of space.")); if (sync !== false) scheduleSync(); };
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {} };
const saveShared = () => { shared.modifiedAt = Date.now(); try { localStorage.setItem(SHARED, JSON.stringify(shared)); } catch (e) {} scheduleSync(); };
// Keep unsupported older records in sync without showing or deleting them.
const findDoc = (id) => docs.find((d) => d.id === id && !d.deletedAt);
const live = () => docs.filter((d) => !d.deletedAt);
// Pages imported by an old version from another service are dropped (they can't be read here).
const usable = (d) => d && d.id && typeof d.text === "string" && !d.notion;

// ---------- Text ----------
const wordCount = (t) => (t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
// Minutes to read a text aloud: its characters at this voice's speed (learned, below), the same guess the player's
// time left starts from, so the note's line and the player agree.
const minutes = (chars, rate) => Math.max(1, Math.round(chars / (voiceCps() * (rate || 1)) / 60));
const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + " hr " + (m % 60 ? (m % 60) + " min" : "") : m + " min").trim();
// Splits text into paragraphs, and paragraphs into sentences (each keeps its trailing spaces, so they join back exactly).
function sentences(text) {
  const out = [], seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;
  text.replace(/\r\n?/g, "\n").split(/\n+/).forEach((para, p) => {
    if (!para.trim()) return;
    // A list mark or indent at the start of a line ("• ", "- ", "1. ", "[ ] ", spaces): shown, never spoken.
    const m = para.match(/^(\s*)((?:[•▪◦*\-–]|\d{1,3}[.)]|\[[ xX]\])\s+)?/); // emoji-ok: input (bullets pasted in, never drawn)
    if (m && m[0] && m[0].length < para.length && (m[1] || m[2])) { out.push({ p, text: m[0], mute: true }); para = para.slice(m[0].length); }
    const parts = seg ? [...seg.segment(para)].map((x) => x.segment) : para.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*\s*|$)/g) || [para];
    for (const s of parts) if (s) out.push({ p, text: s });
  });
  return out;
}
// Notes are stored as Markdown. Turn the supported writing formats into text and display marks,
// so the voice and word selection use the same visible characters, not Markdown punctuation.
function noteView(source) {
  const lines = [], fmt = []; let codeBlock = false;
  for (let line of source.replace(/\r\n?/g, "\n").split(/\n+/)) {
    if (/^\s*```/.test(line)) { codeBlock = !codeBlock; continue; }
    let kind = "", prefix = "", marks = [];
    if (!codeBlock) {
      let m = /^(#{1,3})\s+/.exec(line);
      if (m) { kind = "h" + m[1].length; line = line.slice(m[0].length); }
      else if ((m = /^>\s?/.exec(line))) { kind = "quote"; line = line.slice(m[0].length); }
      else if ((m = /^(\s*)(?:[-*+]\s+\[([ xX])\]\s+|\[([ xX])\]\s+)/.exec(line))) { prefix = m[1] + "[" + ((m[2] || m[3]).toLowerCase() === "x" ? "x" : " ") + "] "; line = line.slice(m[0].length); }
      else if ((m = /^(\s*)[-*+]\s+/.exec(line))) { prefix = m[1] + "• "; line = line.slice(m[0].length); }
      else if ((m = /^(\s*\d+[.)]\s+)/.exec(line))) { prefix = m[1]; line = line.slice(m[0].length); }
    }
    let text = prefix;
    // The renderer never inserts raw HTML. Only http(s)/mailto links are clickable.
    const re = /\[([^\]\n]+)\]\(([^\s)]+)\)|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*|`([^`\n]+)`/g;
    let at = 0, m;
    while (!codeBlock && (m = re.exec(line))) {
      text += line.slice(at, m.index); const start = text.length;
      const body = m[1] || m[3] || m[4] || m[5] || m[6]; text += body;
      if (m[1]) { if (/^(https?:\/\/|mailto:)/i.test(m[2])) marks.push([start, text.length, [], m[2]]); }
      else marks.push([start, text.length, m[3] ? "b" : m[4] ? "s" : m[5] ? "i" : "c"]);
      at = re.lastIndex;
    }
    text += line.slice(at); if (codeBlock && text) marks.push([0, text.length, "c"]);
    lines.push(text); fmt.push({ k: kind, m: marks });
  }
  return { text: lines.join("\n"), fmt };
}
// Whitelist note markup both on save and when loading older data. Never execute pasted HTML.
function cleanNoteHTML(source) {
  const root = new DOMParser().parseFromString(String(source || ""), "text/html").body;
  const allowed = new Set(["P", "DIV", "BR", "H1", "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "CODE", "A"]);
  function clean(n) {
    if (n.nodeType === 3) return esc(n.nodeValue);
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|IMG|SVG|MATH)$/.test(n.tagName)) return "";
    const inner = [...n.childNodes].map(clean).join("");
    if (!allowed.has(n.tagName)) return inner;
    const tag = n.tagName.toLowerCase(); if (tag === "br") return "<br>";
    const href = n.tagName === "A" ? n.getAttribute("href") || "" : "";
    return "<" + tag + (href && /^(https?:\/\/|mailto:)/i.test(href) ? ' href="' + esc(href) + '"' : "") + ">" + inner + "</" + tag + ">";
  }
  // One block per line, side by side: editing in a browser leaves the first line as bare text and can nest lines
  // inside lines (<div>a<br><div>b</div></div>), so they'd lose the space every other line has (EDIT_SPACING).
  const out = []; let line = "";
  const end = () => { if (line) out.push("<div>" + line + "</div>"); line = ""; };
  function walk(parent) {
    for (const n of parent.childNodes) {
      if (n.nodeType === 1 && /^(DIV|P)$/.test(n.tagName)) { end(); walk(n); end(); }
      else if (n.nodeType === 1 && /^(H1|H2|H3|BLOCKQUOTE|UL|OL)$/.test(n.tagName)) { end(); out.push(clean(n)); }
      else if (n.nodeType === 1 && n.tagName === "BR") { if (line) end(); else out.push("<div><br></div>"); }
      else if (n.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|OBJECT|IMG|SVG|MATH)$/.test(n.tagName) && !allowed.has(n.tagName)) walk(n); // a wrapper (font, span): its lines
      else line += clean(n);
    }
  }
  walk(root); end();
  return out.join("");
}
// One set of visible words and marks for reading aloud and highlighting.
function richView(source) {
  const root = new DOMParser().parseFromString(cleanNoteHTML(source), "text/html").body;
  const lines = [], fmt = []; let text = "", marks = [], kind = "";
  function flush() { if (text) { lines.push(text); fmt.push({ k: kind, m: marks }); } text = ""; marks = []; kind = ""; }
  function add(t, flags, href) {
    const chunks = t.replace(/\r\n?/g, "\n").split("\n");
    chunks.forEach((part, i) => { if (i) flush(); const a = text.length; text += part; if (part && (flags || href)) marks.push([a, text.length, flags, href]); });
  }
  function visit(n, flags = "", href = "", depth = 0) {
    if (n.nodeType === 3) { add(n.nodeValue, flags, href); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName; if (tag === "BR") { flush(); return; }
    if (tag === "UL" || tag === "OL") { flush(); let num = 0; for (const child of n.children) { if (child.tagName === "LI") { flush(); add("    ".repeat(depth) + (tag === "OL" ? (++num) + ". " : "• "), "", ""); for (const x of child.childNodes) visit(x, flags, href, depth + 1); flush(); } else visit(child, flags, href, depth); } return; }
    const block = /^(P|DIV|H1|H2|H3|BLOCKQUOTE|LI)$/.test(tag);
    if (block) { flush(); kind = /^H[123]$/.test(tag) ? tag.toLowerCase() : tag === "BLOCKQUOTE" ? "quote" : ""; }
    const f = tag === "B" || tag === "STRONG" ? "b" : tag === "I" || tag === "EM" ? "i" : tag === "U" ? "u" : tag === "S" || tag === "STRIKE" ? "s" : tag === "CODE" ? "c" : "";
    if (tag === "A") href = n.getAttribute("href") || "";
    for (const child of n.childNodes) visit(child, flags + f, href, depth);
    if (block) flush();
  }
  for (const n of root.childNodes) visit(n); flush();
  return { text: lines.join("\n"), fmt };
}
function editableHTML(d) {
  if (d && typeof d.html === "string") return cleanNoteHTML(d.html);
  if (!d) return "";
  const v = noteView(d.text), lines = v.text.split("\n");
  return lines.map((line, i) => { const f = v.fmt[i] || {}, tags = LOOK_HTML[f.k || ""]; return tags[0] + styled(line, 0, f.m) + tags[1]; }).join("");
}
const readingText = (d) => d.isNote ? (typeof d.html === "string" ? richView(d.html).text : noteView(d.text).text) : d.text;
// Start of the word at (or before) offset c.
function wordStart(t, c) { while (c > 0 && !/\s/.test(t[c - 1])) c--; return c; }
// Length of the word starting at c.
function wordLength(t, c) { const m = t.slice(c).match(/^\S+/); return m ? m[0].length : 0; }

// ---------- Voices ----------
// Microsoft's neural voices through your worker: free, sound like a person, the same on every device,
// selected word by word, and they keep playing with the screen locked.
const NO_WORKER = "Voices need the worker (Desk > Sync).";
const AI_VOICES = [["en-US-AvaMultilingualNeural", "Ava"], ["en-US-AndrewMultilingualNeural", "Andrew"], ["en-US-EmmaMultilingualNeural", "Emma"], ["en-US-BrianMultilingualNeural", "Brian"],
  ["en-GB-SoniaNeural", "Sonia (British)"], ["en-GB-RyanNeural", "Ryan (British)"], ["fr-FR-VivienneMultilingualNeural", "Vivienne (French)"], ["fr-FR-RemyMultilingualNeural", "Rémy (French)"],
  ["it-IT-IsabellaMultilingualNeural", "Isabella (Italian)"], ["it-IT-GiuseppeMultilingualNeural", "Giuseppe (Italian)"]];
// The chosen voice (older versions saved "ai:NAME", a device voice or a voice since removed: those become Ava).
const aiVoice = () => { const v = String(shared.voice || "").replace(/^ai:/, ""); return AI_VOICES.some(([id]) => id === v) ? v : AI_VOICES[0][0]; };
function renderVoices() {
  const cur = aiVoice();
  $("voice").innerHTML = AI_VOICES.map(([id, name]) => '<option value="' + id + '"' + (id === cur ? " selected" : "") + ">" + esc(name) + "</option>").join("");
  if (!Keys.worker()) $("voiceHint").textContent = NO_WORKER;
  else if ($("voiceHint").textContent === NO_WORKER) $("voiceHint").textContent = "";
}

// ---------- Text frame ----------
// The text scrolls inside a frame under the player, so the player stays at the top (no CSS needed).
let fdoc = null, fwin = null;
// Frames use Desk's look (../../look.js).
const FONT = () => (window.DeskLook ? DeskLook.style : "");
function frameReady(html, after) {
  const f = $("textFrame");
  f.onload = () => {
    fdoc = f.contentDocument; fwin = f.contentWindow;
    fdoc.addEventListener("click", onTextClick); want = null; painted = ""; fdoc.addEventListener("selectionchange", markShown);
    fdoc.addEventListener("keydown", onKey); if (window.DeskLook) DeskLook.wire(fdoc);
    fitFrame(); if (after) after();
  };
  f.srcdoc = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">' + FONT() + '</head><body data-text marginwidth="8" marginheight="8" leftmargin="8" topmargin="8"><font size="4">' + html + "</font><br><br><br></body></html>";
}
// Frame height = the rest of the screen (an HTML attribute, set when the screen size changes).
function fitFrame() {
  const f = $("textFrame"); if ($("readPanel").hidden) return;
  // The page or the popup it's in, whichever holds the text.
  const view = f.ownerDocument.defaultView, tall = view === window && window.visualViewport ? visualViewport.height : view.innerHeight;
  const h = Math.max(160, Math.floor(tall - f.getBoundingClientRect().top - (view === window ? 6 : 0)));
  if (f.height !== String(h)) f.height = String(h);
}
addEventListener("resize", fitFrame);
if (window.visualViewport) visualViewport.addEventListener("resize", fitFrame);
const spanOf = (s) => (fdoc ? fdoc.getElementById("s" + s) : null);

// ---------- Reading ----------
// Stretch sizes for the voice: the first is one sentence (starts in about a second), then longer ones,
// each fetched while the one before plays.
const AI_CHUNK = 900, sizeFor = (n) => (n === 0 ? 1 : n === 1 ? 400 : AI_CHUNK);
let doc = null, sents = [], cur = { s: 0, c: 0 }, playing = false, token = 0, lastSave = 0;
// Opens a text at its saved place (also after an edit).
function openDoc(id) {
  stop(true); statusText = "";
  doc = findDoc(id); if (!doc) return;
  doc.openedAt = Date.now(); saveDocs(false); // opening isn't a new reading place: posAt stays (else a device opening an old place undid reading done elsewhere)
  openPanel("readPanel");
  showText();
}
// A short, wrapping title keeps context visible while the editor or the text being read scrolls.
function screenTitle(id, text) {
  const el = $(id), chars = Array.from(text || "Untitled");
  const short = chars.slice(0, 24); el.textContent = ""; el.title = text || "Untitled";
  for (let i = 0; i < short.length; i += 12) { if (i) el.appendChild(document.createElement("wbr")); el.appendChild(document.createTextNode(short.slice(i, i + 12).join(""))); }
  if (chars.length > 24) el.appendChild(document.createTextNode("…"));
}
// What the reader shows of a text (a change in it means showing it again), and its saved place in what's shown.
let shownText = "";
const textKey = (d) => JSON.stringify([d.title, d.isNote, typeof d.html === "string" ? d.html : null, d.text]);
function placeOf(d) { return d.pos && d.pos.s < sents.length ? { s: d.pos.s, c: Math.min(d.pos.c || 0, sents[d.pos.s].text.length) } : d.pos && d.pos.s >= sents.length && sents.length ? { s: sents.length, c: 0 } : { s: 0, c: 0 }; }
function showText() {
  const parsed = doc.isNote ? (typeof doc.html === "string" ? richView(doc.html) : noteView(doc.text)) : null;
  sents = sentences(parsed ? parsed.text : doc.text);
  cur = placeOf(doc); shownText = textKey(doc);
  // Notes can have formatting; ordinary texts remain plain.
  const fmt = parsed ? parsed.fmt : [];
  let html = "", para = -1, at = 0, close = "";
  sents.forEach((x, i) => {
    const f = fmt[x.p] || {};
    if (x.p !== para) { html += close + (f.hr ? "<hr>" : "") + LOOK_HTML[f.k || ""][0]; close = LOOK_HTML[f.k || ""][1]; para = x.p; at = 0; }
    html += '<span id="s' + i + '" data-s="' + i + '">' + (x.mute ? esc(x.text).replace(/ /g, "&nbsp;") : styled(x.text, at, f.m)) + "</span>";
    at += x.text.length;
  });
  html += close;
  $("readTitle").textContent = doc.title; screenTitle("readScreenTitle", doc.title); setStatus(statusText);
  // Notes and texts can be edited here.
  $("editBtn").textContent = "Edit"; $("editBtn").hidden = false;
  $("seek").max = String(Math.max(0, sents.length - 1));
  updateControls();
  frameReady(html || '<p align="center">' + "No text." + "</p>", () => { if (cur.s < sents.length) { highlight(cur.s, cur.c, false); scrollTo(cur.s, true); } });
}
// Opening and closing HTML for each look of a line.
const LOOK_HTML = { "": ["<p>", "</p>"], h1: ["<h1>", "</h1>"], h2: ["<h2>", "</h2>"], h3: ["<h3>", "</h3>"], quote: ["<blockquote>", "</blockquote>"],
  callout: ['<table width="100%" bgcolor="#f2f2f7" cellpadding="12" cellspacing="0"><tr><td>', "</td></tr></table><br>"] };
const TAGS = { b: "b", i: "i", u: "u", s: "s", c: "code" };
// Part of a line (starting at character `at`) with its marks as HTML tags; links open in the browser.
function styled(text, at, marks) {
  if (!marks || !marks.length) return esc(text);
  const end = at + text.length, cuts = new Set([at, end]);
  for (const [a, b] of marks) { if (a > at && a < end) cuts.add(a); if (b > at && b < end) cuts.add(b); }
  const pts = [...cuts].sort((a, b) => a - b); let out = "";
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], on = marks.filter((m) => m[0] <= a && m[1] >= b);
    let h = esc(text.slice(a - at, b - at));
    for (const m of on) for (const g of m[2]) h = "<" + TAGS[g] + ">" + h + "</" + TAGS[g] + ">";
    const link = on.find((m) => m[3]); if (link) h = '<a href="' + esc(link[3]) + '" target="_blank" rel="noopener">' + h + "</a>";
    out += h;
  }
  return out;
}
// A character in a sentence's <span> -> the text node and offset there (the span can hold <b>, <i>...).
function point(span, c) {
  const w = fdoc.createTreeWalker(span, NodeFilter.SHOW_TEXT); let n, last = null;
  while ((n = w.nextNode())) { if (c <= n.length) return [n, c]; c -= n.length; last = n; }
  return [last, last ? last.length : 0];
}
const clock = (min) => { const t = Math.max(0, Math.round(min * 60)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
let seeking = false, voiceLoading = false;
// The player's words change; the controls themselves are never redrawn (an open Speed menu stays open).
function updateControls() {
  const n = sents.length, end = n && cur.s >= n;
  const label = playing ? (voiceLoading ? "Loading..." : "Pause") : "Play"; // at the end, Play starts over
  if ($("playBtn").textContent !== label) $("playBtn").textContent = label;
  $("playBtn").disabled = !n;
  $("prevBtn").disabled = !n; $("nextBtn").disabled = !n || cur.s + 1 >= n;
  updateTimes();
  if (!seeking) $("seek").value = String(Math.min(cur.s, Math.max(0, n - 1)));
  $("seek").disabled = n < 2;
  if (document.activeElement !== $("speed") && $("speed").value !== String(shared.rate)) $("speed").value = String(shared.rate);
  mediaState();
}
const renderControls = updateControls;
// Time read and time left, like a music player: from the characters, at this voice's real speed (cps: characters
// per second at 1×, learned from every stretch played), and while playing from the audio itself, so the
// seconds run steadily and don't jump when the next line starts.
// Each voice has its own speed (prefs.voiceCps, by voice); 15 until it has read a while.
const voiceCps = () => (prefs.voiceCps && +prefs.voiceCps[shared.voice]) || 15;
delete prefs.cps; // the old single speed, learned from short lines too (often far too slow)
let cps = voiceCps(), startsFor = null, starts = [];
// How far into a text (0 to 1), by characters like the times, so the Library's % matches the player.
function shareOf(list, s, c) {
  let done = 0, all = 0;
  list.forEach((x, i) => { all += x.text.length; if (i < s) done += x.text.length; else if (i === s) done += Math.min(c || 0, x.text.length); });
  return all ? done / all : 0;
}
const percent = (f) => Math.min(99, Math.max(1, Math.round(f * 100))) + "%"; // never 0% once started, 100% only as Finished
function charIndex(s, c) {
  if (startsFor !== sents) { startsFor = sents; starts = [0]; for (const x of sents) starts.push(starts[starts.length - 1] + x.text.length); }
  return s >= sents.length ? starts[sents.length] : starts[s] + Math.min(c || 0, sents[s].text.length);
}
// Seconds of speech (at 1×) done and left. The stretch being read counts by its own audio (a real second is a
// second, so the time left never stalls or climbs back); the rest by this voice's speed (cps), learned from
// everything it has read so far, so the guess for what's left only gets closer.
function times() {
  const n = sents.length; if (!n) return [0, 0];
  const all = charIndex(n, 0);
  if (aiChunk && audio.src === aiChunk.data.url && isFinite(audio.duration) && audio.duration > 0) {
    // Done: where this stretch started (carried on from the one before while reading straight on) plus its audio.
    // Left: the rest of it, the next one by its own audio once it's loaded, then the guess.
    const ch = aiChunk.ch, t = Math.min(audio.currentTime, audio.duration), nx = aiNext, d = nx && nx.player.duration;
    const after = nx && isFinite(d) && d > 0 ? d + (all - charIndex(nx.ch.last + 1, 0)) / cps : (all - charIndex(ch.last + 1, 0)) / cps;
    return [(aiChunk.base != null ? aiChunk.base : charIndex(ch.s, ch.c) / cps) + t, audio.duration - t + after];
  }
  if (cur.s >= n && endAt != null) return [endAt, 0];
  const d = charIndex(cur.s, cur.c); return [d / cps, (all - d) / cps];
}
let keepLeft = null;
function updateTimes() {
  if (playing && !aiChunk) return; // the next stretch is on its way: the times wait for it instead of guessing
  const n = sents.length, [done, raw] = times();
  // Reading straight on, the time left only goes down: if the next stretch turns out longer than guessed (it
  // wasn't loaded yet), it waits for the real time to catch up instead of climbing back. Pause, a jump or a new
  // speed start over (keepLeft = null).
  const left = playing && keepLeft != null ? Math.min(keepLeft, raw) : raw; keepLeft = playing ? left : null;
  const r = shared.rate || 1, e = n ? clock(done / r / 60) : "0:00", l = n ? "-" + clock(Math.max(0, left) / r / 60) : "0:00";
  if ($("elapsed").textContent !== e) $("elapsed").textContent = e;
  if ($("remaining").textContent !== l) $("remaining").textContent = l;
}
const busy = () => { const a = document.activeElement; return !!a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName) && a.id !== "seek"; };
// Marks the word being read (white on black, like selected text: look.js), and keeps it in view.
function highlight(s, c, wholeRest, len) {
  const span = spanOf(s); if (!span || !span.firstChild) return;
  const t = sents[s].text, a = Math.min(c, t.length), b = wholeRest ? t.replace(/\s+$/, "").length : Math.min(t.length, a + (len || wordLength(t, a)));
  want = { s, a, b: Math.max(a, b) };
  if (shared.follow && playing) { const r = rangeOf(want); if (r) keepInView(r.getBoundingClientRect()); }
  paint();
}
// The mark is one <mark data-read> around the word, put in the text and taken out again: never the browser's selection
// (on an iPhone one made by the page isn't shown, Safari scrolls every page to it, and it took the place of the
// reader's own), and no CSS highlight (Safari didn't always repaint where one had been, so words read before stayed
// black, like several selections). One black thing at a time: while words are selected the mark is hidden
// (data-selecting, look.js) and the text is left untouched (changing it would undo the selection); the word to mark
// is kept (want) and marked as soon as nothing is selected.
let want = null, painted = "";
const selecting = () => { const s = fdoc && fdoc.getSelection(); return !!s && !s.isCollapsed; };
function rangeOf(w) { try { const span = spanOf(w.s); if (!span) return null; const r = fdoc.createRange(); r.setStart(...point(span, w.a)); r.setEnd(...point(span, w.b)); return r; } catch (e) { return null; } }
function markShown() {
  if (!fdoc) return;
  if (selecting()) fdoc.documentElement.setAttribute("data-selecting", ""); else fdoc.documentElement.removeAttribute("data-selecting");
  paint();
}
function paint() {
  if (!fdoc || selecting()) return;
  const key = want ? want.s + ":" + want.a + ":" + want.b : "", old = fdoc.querySelectorAll("mark[data-read]");
  if (key === painted && (want ? old.length : !old.length)) return;
  [].slice.call(old).forEach((m) => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); });
  painted = key; const r = want && rangeOf(want); if (!r) return;
  const root = r.commonAncestorContainer, list = [];
  if (root.nodeType === 3) list.push(root);
  else { const w = fdoc.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (r.intersectsNode(n)) list.push(n); }
  const s = r.startContainer, so = r.startOffset, e = r.endContainer, eo = r.endOffset;
  list.forEach((n) => {
    const a = n === s ? so : 0, b = n === e ? eo : n.length; if (a >= b) return;
    if (b < n.length) n.splitText(b);
    if (a > 0) n = n.splitText(a);
    const m = fdoc.createElement("mark"); m.setAttribute("data-read", ""); n.parentNode.insertBefore(m, n); m.appendChild(n);
  });
}
// Scrolls the text to y, kept within the text (never past its top or its end: Safari went past the top, a blank over
// the text, before reading), and only when that moves it.
function scrollText(y, smooth) {
  if (!fwin || !fdoc) return;
  const el = fdoc.scrollingElement || fdoc.documentElement, max = Math.max(0, el.scrollHeight - fwin.innerHeight), to = Math.round(Math.max(0, Math.min(max, y)));
  if (Math.abs(to - fwin.scrollY) < 2) return;
  fwin.scrollTo(smooth ? { top: to, behavior: "smooth" } : { top: to });
}
function keepInView(box) { if (!fwin) return; const h = fwin.innerHeight; if (box.top < 30 || box.bottom > h - 30) scrollText(fwin.scrollY + box.top - h / 3, true); }
function scrollTo(s, center) { const span = spanOf(s); if (span && fwin) { const b = span.getBoundingClientRect(); if (center || b.top < 0 || b.bottom > fwin.innerHeight) scrollText(fwin.scrollY + b.top - fwin.innerHeight / 3, false); } }
function savePos(force) {
  if (!doc) return;
  const now = Date.now(); if (!force && now - lastSave < (playing ? 10000 : 2000)) return;
  lastSave = now; doc.pos = { s: cur.s, c: cur.c }; doc.posAt = now; saveDocs(!!force);
}
// endAt: the time read when it got to the end by reading straight on (so the times don't change at the end).
let endAt = null;
function finish(at) { endAt = at != null ? at : null; playing = false; cur = { s: sents.length, c: 0 }; aiChunk = null; savePos(true); want = null; try { paint(); } catch (e) {} updateControls(); }
// A stretch to speak in one go: from (s, c) to the end of the line, up to max characters (0 = one sentence).
function chunkAt(s, c, max) {
  const starts = [], ids = []; let text = "", k = s;
  do { const piece = k === s ? sents[k].text.slice(c) : sents[k].text; starts.push(text.length); ids.push(k); text += piece; k++; }
  while (max && k < sents.length && sents[k].p === sents[s].p && text.length + sents[k].text.length <= max);
  return { s, c, last: k - 1, text, starts, ids };
}
// Character i of a stretch -> sentence and offset.
function locate(ch, i) { let j = ch.starts.length - 1; while (j > 0 && ch.starts[j] > i) j--; return { s: ch.ids[j], c: (j === 0 ? ch.c : 0) + i - ch.starts[j] }; }
const speak = (s, c) => aiSpeak(s, c);

function scrollIfNeeded(s) { if (!shared.follow || busy()) return; const span = spanOf(s); if (span) keepInView(span.getBoundingClientRect()); }

// AI voice: the worker turns a line into MP3 plus word times; the next line is fetched while this one plays.
// Two players: while one speaks, the other already holds the next stretch, so the next line starts with no gap.
// In the page (hidden), so Desk can see that something is playing and never reloads in the middle of it.
// Closing the text puts new ones in their place (see mediaOff), so the Mac/lock screen forgets the old note.
function makePlayer() { const p = new Audio(); p.preload = "auto"; p.hidden = true; document.body.appendChild(p); wire(p); return p; }
const players = [makePlayer(), makePlayer()];
let audio = players[0], aiNext = null;
// sample: the player saying Settings' Play Sample (not a note, so not "playing"), allowed to sound too.
let sample = null;
const otherPlayer = () => (audio === players[0] ? players[1] : players[0]);
// A delayed play() belongs to the player and request that started it, not the current global player.
// Invalidate pending starts before reusing a player so two stretches cannot speak at once.
const playEpoch = new WeakMap();
// ours: players Notes paused itself, so their pause isn't taken for someone else's (see "pause" below).
const ours = new WeakSet();
function quiet(p) { playEpoch.set(p, (playEpoch.get(p) || 0) + 1); if (!p.paused) ours.add(p); p.pause(); }
async function startPlayer(p, my) {
  for (const other of players) if (other !== p) quiet(other);
  const epoch = (playEpoch.get(p) || 0) + 1; playEpoch.set(p, epoch);
  ours.delete(p); // a pause Notes made earlier may never have arrived (a new src drops it): from now on a pause is someone else's
  await p.play();
  if (my !== token || p !== audio || !playing || playEpoch.get(p) !== epoch) {
    if (playEpoch.get(p) === epoch) quiet(p);
    return false;
  }
  return true;
}

const SILENT = "data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjEuMTAwAAAAAAAAAAAAAAD/84TAAAAAAAAAAAAASW5mbwAAAA8AAAAFAAACoABtbW1tbW1tbW1tbW1tbW1tbW1tkpKSkpKSkpKSkpKSkpKSkpKSkpK2tra2tra2tra2tra2tra2tra2ttvb29vb29vb29vb29vb29vb29vb//////////////////////////8AAAAATGF2YzYxLjMuAAAAAAAAAAAAAAAAJARQAAAAAAAAAqC9P6ElAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/80TEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy7/80TEUwAAA0gAAAAAMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy7/80TEpgAAA0gAAAAAMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=";
let aiChunk = null, unlocked = false, raf = 0, lastWord = -1;
const aiCache = new Map();
function aiGet(ch) {
  const text = spoken(ch.text), key = aiVoice() + "|" + text;
  if (!aiCache.has(key)) {
    aiCache.set(key, fetchTTS(text, aiVoice()).catch((e) => { aiCache.delete(key); throw e; }));
    while (aiCache.size > 8) { const [k, p] = aiCache.entries().next().value; aiCache.delete(k); p.then((d) => URL.revokeObjectURL(d.url)).catch(() => {}); }
  }
  return aiCache.get(key);
}
// Spoken stretches are kept on this device (Cache Storage, newest 300), so reading again starts at once, even offline.
const TTS_CACHE = NOTES.id + "-voice";
async function ttsKey(text, voice) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(voice + "|" + text)));
  return "https://" + NOTES.id + ".cache/tts/" + [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function fetchTTS(text, voice) {
  let r, box = null, key = null;
  try { box = await caches.open(TTS_CACHE); key = await ttsKey(text, voice); r = await box.match(key); } catch (e) { box = null; }
  if (!r) {
    if (!Keys.worker()) throw new Error(NO_WORKER);
    try { r = await fetch(Keys.worker() + "/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice }) }); }
    catch (e) { throw new Error(navigator.onLine === false ? "You're offline." : "Can't reach the AI voice."); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(r.status === 404 ? "The worker is out of date (Desk > Sync)." : (j.message || "AI voice failed (" + r.status + ").")); }
    if (box) { const copy = new Response(await r.clone().blob(), { headers: { "Content-Type": "audio/mpeg", "X-Words": r.headers.get("X-Words") || "%5B%5D" } }); box.put(key, copy).then(trimTTS).catch(() => {}); }
  }
  let raw = []; try { raw = JSON.parse(decodeURIComponent(r.headers.get("X-Words") || "%5B%5D")); } catch (e) {}
  const url = URL.createObjectURL(await r.blob()), words = []; let pos = 0;
  for (const [ms, w] of raw) { const i = text.indexOf(w, pos); if (i < 0) continue; words.push({ ms, i, len: w.length }); pos = i + w.length; }
  return { url, words };
}
async function trimTTS() { try { const box = await caches.open(TTS_CACHE), keys = await box.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - 300))) await box.delete(k); } catch (e) {} }
// The first sentence at or after s that is spoken (list marks aren't).
function speakable(s) { while (s < sents.length && sents[s].mute) s++; return s; }
// What the voice gets: the same text, with links and citations blanked out when those settings are on
// (same length, so every word keeps its place for the selection).
function spoken(t) {
  if (shared.skipLinks !== false) t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, (x) => " ".repeat(x.length));
  if (shared.skipCitations !== false) t = t.replace(/\[(?:\d{1,3}(?:\s*[,–-]\s*\d{1,3})*|citation needed)\]/gi, (x) => " ".repeat(x.length));
  return t;
}
async function aiSpeak(s, c, n, base) {
  n = n || 0;
  const my = ++token;
  aiChunk = null; aiNext = null; for (const p of players) quiet(p);
  if (s < sents.length && sents[s].mute) { s = speakable(s); c = 0; }
  if (s >= sents.length) { finish(base); return; }
  const ch = chunkAt(s, c, sizeFor(n));
  cur = { s, c }; lastWord = -1;
  if (!/[\p{L}\p{N}]/u.test(spoken(ch.text))) { aiSpeak(ch.last + 1, 0, n, base); return; }
  highlight(s, c, false); scrollIfNeeded(s); updateControls();
  let data;
  // The voice is on its way: the Play button says so (like a music app), nothing else on screen moves.
  const slow = setTimeout(() => { if (my === token) { voiceLoading = true; updateControls(); } }, 400);
  try { data = await aiGet(ch); }
  catch (e) {
    clearTimeout(slow); voiceLoading = false; if (my !== token) return;
    // No voice right now: stop where we are, and say why.
    playing = false; updateControls(); setStatus(e.message + " Tap Play to try again."); return;
  }
  clearTimeout(slow); if (voiceLoading) { voiceLoading = false; updateControls(); } if (my !== token) return;
  aiChunk = { ch, data, n, base };
  if (audio.src !== data.url) audio.src = data.url;
  audio.playbackRate = shared.rate; audio.preservesPitch = true;
  const player = audio;
  try { if (!await startPlayer(player, my)) return; } catch (e) { if (my === token && player === audio) { playing = false; updateControls(); } return; }
  tick(); prepareNext(my);
}
// Fetches the next stretch while this one plays and loads it into the other player.
function prepareNext(my) {
  aiNext = null;
  const now = aiChunk, start = now ? speakable(now.ch.last + 1) : 0; if (!now || start >= sents.length) return;
  const ch = chunkAt(start, 0, sizeFor(now.n + 1));
  if (!/[\p{L}\p{N}]/u.test(spoken(ch.text))) return;
  aiGet(ch).then((data) => {
    if (my !== token || aiChunk !== now) return;
    const p = otherPlayer(); quiet(p); p.src = data.url; p.playbackRate = shared.rate; p.preservesPitch = true; p.load();
    aiNext = { ch, data, n: now.n + 1, player: p };
  }).catch(() => {});
}
// The stretch ended: the next one starts at once from the other player (or is fetched now if it isn't ready).
function nextStretch() {
  if (!playing || !aiChunk) return;
  if (timerPara && sents[speakable(aiChunk.ch.last + 1)] && sents[speakable(aiChunk.ch.last + 1)].p !== sents[aiChunk.ch.s].p) { timerPara = false; $("timer").value = "0"; cur = { s: speakable(aiChunk.ch.last + 1), c: 0 }; stop(); setStatus("Timer ended."); return; }
  const nx = aiNext, my = token, done = audio.duration, base = (aiChunk.base != null ? aiChunk.base : charIndex(aiChunk.ch.s, aiChunk.ch.c) / cps) + (isFinite(done) ? done : 0);
  if (nx && nx.ch.s === speakable(aiChunk.ch.last + 1) && nx.player.src === nx.data.url) {
    aiNext = null; audio = nx.player; aiChunk = { ch: nx.ch, data: nx.data, n: nx.n, base };
    cur = { s: nx.ch.s, c: 0 }; lastWord = -1;
    audio.playbackRate = shared.rate;
    const player = audio; startPlayer(player, my).then((started) => { if (!started) return; highlight(cur.s, 0, false); scrollIfNeeded(cur.s); updateControls(); tick(); prepareNext(my); })
      .catch(() => { if (my === token && player === audio) aiSpeak(nx.ch.s, 0, nx.n, base); });
    return;
  }
  aiSpeak(aiChunk.ch.last + 1, 0, aiChunk.n + 1, base);
}
// Follows the audio: selects the word being said.
function follow() {
  if (!aiChunk || !playing) return;
  const d = aiChunk.data;
  // No word times came back (the second way in): spread the words over the audio by their length.
  // Learns this voice's speed (characters per second at 1×) for the time shown.
  if (!d.words.length && !d.est && isFinite(audio.duration) && audio.duration > 0) {
    d.est = true; const t = aiChunk.ch.text, re = /\S+/g, ws = []; let m, total = 0;
    while ((m = re.exec(t))) { const w = m[0].replace(/[^\p{L}\p{N}]/gu, "").length + 1 + (/[.!?…]["'”’)\]]*$/.test(m[0]) ? 6 : /[,;:]$/.test(m[0]) ? 3 : 0); ws.push({ at: total, i: m.index, len: m[0].length }); total += w; }
    for (const x of ws) d.words.push({ ms: (x.at / total) * audio.duration * 1000, i: x.i, len: x.len });
  }
  const t = audio.currentTime * 1000 + 60, w = d.words;
  let lo = 0, hi = w.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (w[m].ms <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  if (k >= 0 && k !== lastWord) {
    lastWord = k; const at = locate(aiChunk.ch, w[k].i), moved = at.s !== cur.s; cur = at;
    highlight(at.s, at.c, false, w[k].len); savePos(false); if (moved) updateControls();
  }
}
function tick() { cancelAnimationFrame(raf); follow(); updateTimes(); if (playing && aiChunk && !audio.paused) raf = requestAnimationFrame(tick); }
function wire(p) {
  p.addEventListener("timeupdate", () => { if (p === audio) { follow(); updateTimes(); } });
  // Each stretch is its own sound, and the iPhone shows each new one as a short track of its own: Notes says again
  // what's playing (the note, its picture, how far into the whole note) every time one starts.
  p.addEventListener("playing", () => { if (p === audio && playing) { media(); mediaState(); } });
  // Only the stretch being read may sound: one the device starts again by itself (coming back to the browser) stops.
  p.addEventListener("play", () => { if (p.src !== SILENT && p !== sample && (p !== audio || !playing)) quiet(p); });
  p.addEventListener("ended", () => { if (p === audio && p.ended && aiChunk && p.src === aiChunk.data.url) { learn(aiChunk.ch.text.length, p.duration); nextStretch(); } });
  // Something else stopped the sound (the Mac/lock screen pause, a call, headphones out): Notes pauses too,
  // so its button and the device's player never disagree. ("Play With Other Audio" only lets the iPhone app's
  // sound play alongside other sound; it never starts it again.)
  p.addEventListener("pause", () => {
    if (ours.delete(p)) return;
    if (p !== audio || !playing || p.ended || p.src === SILENT || !aiChunk || p.src !== aiChunk.data.url) return;
    stop();
  });
}

// The voice's speed: characters per second of everything it has read (whole stretches only), so one fast or slow
// line barely moves it. Only long stretches count: a short line (one word, a list item) is mostly the pause around
// it, and learning from those made a long text look twice as long.
const heard = { chars: 0, secs: 0, voice: "" }; let cpsStart = cps;
function learn(chars, secs) {
  if (!(secs > 0.8) || chars < 300) return;
  if (heard.voice !== shared.voice) { heard.voice = shared.voice; heard.chars = 0; heard.secs = 0; cpsStart = voiceCps(); }
  heard.chars += chars; heard.secs += secs;
  const w = Math.min(1, heard.secs / 60); // a minute heard: trust it fully
  // Saved now, used from the next Play: while it reads straight on, the guess stays the same, so the time left
  // only goes down.
  prefs.voiceCps = Object.assign({}, prefs.voiceCps, { [shared.voice]: Math.min(40, Math.max(6, cpsStart * (1 - w) + (heard.chars / heard.secs) * w)) }); savePrefs();
}
function play() {
  if (!sents.length || !doc) return;
  if (cur.s >= sents.length) cur = { s: 0, c: 0 };
  // iPhone only lets sound start from a tap: play a silent moment now, so the voice can start when it arrives.
  if (!unlocked) { unlocked = true; for (const p of players) { p.src = SILENT; p.play().catch(() => {}); } }
  if (/Tap Play to try again/.test(statusText)) setStatus("");
  cps = voiceCps(); playing = true; sample = null; media();
  // Paused mid-line with the AI voice: just carry on.
  if (aiChunk && audio.src === aiChunk.data.url && audio.currentTime > 0 && !audio.ended) { audio.playbackRate = shared.rate; const p = audio, my = token; startPlayer(p, my).then(ok => { if (ok) tick(); }).catch(() => {}); updateControls(); return; }
  speak(cur.s, wordStart(sents[cur.s].text, cur.c));
}
// Sleep timer (player): stops reading after 5 to 60 minutes, or at the end of the current paragraph.
let timerAt = 0, timerId = 0, timerPara = false;
function setTimer(v) {
  clearTimeout(timerId); timerAt = 0; timerPara = v === "para";
  if (+v > 0) { timerAt = Date.now() + +v * 60e3; timerId = setTimeout(() => { if (playing) { stop(); setStatus("Timer ended."); } $("timer").value = "0"; timerAt = 0; }, +v * 60e3); }
}
function tellApp() { try { window.webkit.messageHandlers.routine.postMessage({ type: "audioMix", on: !!shared.mix }); } catch (e) {} }
// Pause keeps the place. closing = leaving the text (forget the loaded line).
function stop(closing) {
  token++; voiceLoading = false; const wasPlaying = playing; playing = false; for (const p of players) quiet(p); cancelAnimationFrame(raf); aiNext = null;
  if (closing) { aiChunk = null; mediaOff(); } // Library or Edit: the Mac/lock screen player goes too
  if (wasPlaying) savePos(true);
  if (sents.length) updateControls();
}
// Moves to a sentence while playing without waiting: inside the stretch playing now (or the next one, already
// loaded in the other player) the voice just moves to that sentence's first word. Returns false if it isn't there.
function seekVoice(s) {
  const at = (entry) => { const w = entry.data.words; if (!w.length || !entry.ch.ids.includes(s)) return -1; return w.findIndex((x) => locate(entry.ch, x.i).s >= s); };
  if (aiChunk && audio.src === aiChunk.data.url) {
    const k = at(aiChunk);
    if (k >= 0) { const w = aiChunk.data.words[k]; audio.currentTime = Math.max(0, w.ms / 1000 - 0.05); lastWord = -1; cur = locate(aiChunk.ch, w.i); highlight(cur.s, cur.c, false, w.len); scrollIfNeeded(cur.s); if (audio.paused) { const p = audio, my = token; startPlayer(p, my).catch(() => {}); } updateControls(); tick(); return true; }
  }
  const nx = aiNext;
  if (nx && nx.player.src === nx.data.url && nx.ch.ids.includes(s)) {
    const k = nx.data.words.length ? at(nx) : (nx.ch.s === s ? 0 : -1); if (k < 0) return false;
    const my = token; quiet(audio); aiNext = null; audio = nx.player; aiChunk = { ch: nx.ch, data: nx.data, n: nx.n }; lastWord = -1;
    const w = nx.data.words[k]; audio.currentTime = w ? Math.max(0, w.ms / 1000 - 0.05) : 0; cur = w ? locate(nx.ch, w.i) : { s, c: 0 };
    audio.playbackRate = shared.rate;
    const player = audio; startPlayer(player, my).then((started) => { if (!started) return; highlight(cur.s, cur.c, false); scrollIfNeeded(cur.s); updateControls(); tick(); prepareNext(my); }).catch(() => { if (my === token && player === audio) aiSpeak(s, 0, nx.n); });
    return true;
  }
  return false;
}
function jump(s, c) {
  keepLeft = null;
  s = Math.max(0, Math.min(s, sents.length - 1));
  if (playing && !c && seekVoice(speakable(s))) return;
  cur = { s, c: c || 0 }; aiChunk = null; aiNext = null;
  if (playing) speak(s, cur.c); else { audio.pause(); highlight(s, cur.c, false); scrollTo(s, false); savePos(true); updateControls(); }
}
// Back: to the start of this sentence, or the one before if already there. Forward: the next sentence.
// (A heading or list item without a full stop counts as one sentence.)
function prev() {
  if (cur.s >= sents.length) { jump(sents.length - 1, 0); return; }
  if (cur.c > 0 && !sents[cur.s].mute) { jump(cur.s, 0); return; }
  let s = cur.s - 1; while (s > 0 && sents[s].mute) s--; jump(Math.max(0, s), 0);
}
function next() { const s = speakable(cur.s + 1); if (s < sents.length) jump(s, 0); }
function setRate(r) {
  shared.rate = r; saveShared();
  keepLeft = null;
  for (const p of players) p.playbackRate = r;
  updateControls(); renderLibraryIfShown();
}
const renderLibraryIfShown = () => { if (!$("tab-library").hidden) renderLibrary(); };
// Lock screen and headphone buttons. The Mac shows "artist – album" under the title, so the app and Desk go there
// ("Notes – Desk"), never the whole page title, which would leave a dangling dash.
// The picture: the note's own, its title in Desk's pixel letters, black on white, nothing else. Drawn on a small
// grid at the letters' own size (13px, or twice it) and blown up without smoothing, so each pixel stays square.
// A long title takes the smaller letters (rather than breaking a word); a word too long for any line breaks; what still doesn't fit ends in "…"
// (the lock screen shows the whole title beside it). Desk's icon when it can't be drawn. Only drawn once Desk's
// letters have loaded, so it's never drawn in another font.
const artCache = {}, ART = { grid: 128, pad: 8, scale: 4, sizes: [26, 13] };
function artLines(g, words, room, most) {
  const lines = []; let broke = false;
  for (let w of words) {
    while (g.measureText(w).width > room) { broke = true; let k = w.length - 1; while (k > 1 && g.measureText(w.slice(0, k)).width > room) k--; lines.push(w.slice(0, k)); w = w.slice(k); }
    const last = lines[lines.length - 1], t = last != null && last !== "" ? last + " " + w : w;
    if (lines.length && g.measureText(t).width <= room) lines[lines.length - 1] = t; else lines.push(w);
  }
  if (lines.length <= most) return { lines, fits: !broke };
  const cut = lines.slice(0, most); let l = cut[most - 1] + "…";
  while (l.length > 1 && g.measureText(l).width > room) l = l.slice(0, -2) + "…";
  cut[most - 1] = l; return { lines: cut, fits: false };
}
function artwork(title) {
  const icon = [{ src: Keys.icon, sizes: "1024x1024", type: "image/png" }], text = String(title || "").trim() || "Untitled";
  if (artCache[text]) return artCache[text];
  try {
    const ready = document.fonts && document.fonts.check("bold 13px 'Desk 2005'");
    if (!ready) { if (document.fonts) document.fonts.load("bold 13px 'Desk 2005'").then(() => { if (doc && playing) media(); }).catch(() => {}); return icon; }
    const n = ART.grid, room = n - 2 * ART.pad, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d");
    const words = text.split(/\s+/).filter(Boolean); let size = ART.sizes[0], laid = null;
    for (size of ART.sizes) { g.font = "bold " + size + "px 'Desk 2005'"; laid = artLines(g, words, room, Math.floor(room / Math.round(size * 1.25))); if (laid.fits) break; }
    const h = Math.round(size * 1.25), top = Math.round((n - laid.lines.length * h) / 2);
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, n, n); g.fillStyle = "#000000"; g.textBaseline = "alphabetic";
    // On whole pixels (a half pixel would thicken some lines and thin others).
    const base = Math.round(size * 0.8 + (h - size) / 2);
    laid.lines.forEach((l, i) => g.fillText(l, Math.round((n - g.measureText(l).width) / 2), top + i * h + base));
    // Pure black or white, no gray edges: a pixel is ink when it's more than half dark.
    const px = g.getImageData(0, 0, n, n), d = px.data;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] < 128 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(px, 0, 0);
    const big = document.createElement("canvas"), N = n * ART.scale; big.width = big.height = N; const G = big.getContext("2d");
    G.imageSmoothingEnabled = false; G.drawImage(c, 0, 0, N, N);
    return (artCache[text] = [{ src: big.toDataURL("image/png"), sizes: N + "x" + N, type: "image/png" }].concat(icon));
  } catch (e) { return icon; }
}
function media() {
  if (!("mediaSession" in navigator) || !doc) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: doc.title, artist: Keys.app ? Keys.app.name : PAGE_TITLE, album: Keys.app ? Keys.app.desk : "", artwork: artwork(doc.title) });
    const on = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {} };
    // Play while already reading (the Mac's player can lag a moment) just says so again, instead of restarting.
    on("play", () => { if (!doc) return; if (playing) mediaState(); else play(); }); on("pause", () => { if (playing) stop(); }); on("previoustrack", prev); on("nexttrack", next); on("seekbackward", prev); on("seekforward", next);
  } catch (e) {}
}
// What the Mac and lock screen show: reading or paused (also through the short wait for the next stretch,
// when no sound is playing), and how far, so their bar and times match Notes'.
function mediaState() {
  if (!("mediaSession" in navigator) || !doc) return;
  try {
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    const [done, left] = times(), total = done + Math.max(0, left);
    if (total > 0) navigator.mediaSession.setPositionState({ duration: total, playbackRate: shared.rate || 1, position: Math.min(total, done) });
  } catch (e) {}
}
// Closing the text: no player is left behind for the Mac or lock screen (its buttons, a Mac waking up or
// headphones connecting can't start it), and the audio players let go of their sound.
function mediaOff() {
  // New players in place of the old ones: the device forgets the note as if the page had been opened again.
  players.forEach((p, i) => { quiet(p); ours.add(p); p.removeAttribute("src"); p.load(); p.remove(); players[i] = makePlayer(); });
  audio = players[0]; unlocked = false; aiChunk = null; aiNext = null;
  if (!("mediaSession" in navigator)) return;
  try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; navigator.mediaSession.setPositionState(); } catch (e) {}
  for (const a of ["play", "pause", "previoustrack", "nexttrack", "seekbackward", "seekforward"]) try { navigator.mediaSession.setActionHandler(a, null); } catch (e) {}
}
// The player's small status line.
let statusText = "";
const describe = () => (doc ? (doc.isNote ? "Note · " : "") + wordsLine(readingText(doc)) : "");
function setStatus(t) {
  statusText = t; $("readLine").textContent = t || describe(); fitFrame();
  if (t === "Timer ended.") setTimeout(() => { if (statusText === t) setStatus(""); }, 3000);
}

