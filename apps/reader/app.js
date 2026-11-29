// Reader: reads your texts aloud with AI voices (through your worker), selecting each word as it's read.
// Plain HTML only (see README.md). Texts are kept in this device's database (IndexedDB) and synced through GitHub.
"use strict";
// The version is the ?v= number on app.js in index.html, set by the build whenever the file changes (tools/versions.py).
const VERSION = +((/[?&]v=(\d+)/.exec((document.currentScript || {}).src || "") || [])[1] || 0);
// The app's name: the page's title (tools/names.py writes it there from manifest.json).
const PAGE_TITLE = document.title;
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
// Words per minute at speed 1x (for "min left"). Most voices read about this fast.
const WPM = 170;

// ---------- Storage ----------
// docs: the library (synced). shared: every setting (speed, follow along, skips, play with other audio, voice):
// they sync. The worker's address is Desk's (Keys.worker(), Desk > Apps > Sync). prefs: what this device remembers for itself (open tab, last sync). The voice syncs too:
// AI voices are the same on every device.
// Each text: { id, title, text, notion?, updatedAt (title/text/deleted), pos {s, c}, posAt, openedAt, deletedAt }.
const DOCS = "reader-docs", PREFS = "reader-prefs", SHARED = "reader-shared";
let docs = [], prefs = { tab: "library" }, shared = { rate: 1, follow: true, mix: false, voice: "ai:en-US-AvaMultilingualNeural", modifiedAt: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch (e) {}
try { Object.assign(shared, JSON.parse(localStorage.getItem(SHARED)) || {}); } catch (e) {}
// Reader kept the worker's address in its settings before (version 3 called it notionProxy). Desk keeps it now:
// keys.js takes it from here once, then it's dropped here.
function fixShared() { if (shared.notionProxy) shared.worker = shared.notionProxy; delete shared.notionProxy; if (Keys.worker()) delete shared.worker; }
fixShared();
// Play With Other Audio was this device's only (prefs.mix) before: moved into shared once, so it syncs.
if ("mix" in prefs) { shared.mix = !!prefs.mix; delete prefs.mix; try { localStorage.setItem(SHARED, JSON.stringify(shared)); localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {} }
// sync: true when the change should go to GitHub (reading position alone waits for a pause, see savePos).
// Texts and Notion copies live in IndexedDB, not localStorage: localStorage is shared by every app on
// OWNER.github.io (Routine too) and holds only 5 MB, so long texts here must never fill it up.
const DB = (() => {
  let open = null;
  const db = () => open || (open = new Promise((ok, no) => { const r = indexedDB.open("reader", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = (mode, f) => db().then((d) => new Promise((ok, no) => { const t = d.transaction("kv", mode), q = f(t.objectStore("kv")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }));
  return { get: (k) => run("readonly", (st) => st.get(k)), set: (k, v) => run("readwrite", (st) => st.put(v, k)), del: (k) => run("readwrite", (st) => st.delete(k)) };
})();
let booted = false;
const saveDocs = (sync) => { if (!booted) return; DB.set("docs", docs).catch(() => alert("Couldn't save. The device may be out of space.")); if (sync !== false) scheduleSync(); };
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {} };
const saveShared = () => { shared.modifiedAt = Date.now(); try { localStorage.setItem(SHARED, JSON.stringify(shared)); } catch (e) {} scheduleSync(); };
const findDoc = (id) => docs.find((d) => d.id === id && !d.deletedAt);
const live = () => docs.filter((d) => !d.deletedAt);

// ---------- Text ----------
const wordCount = (t) => (t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
const minutes = (words, rate) => Math.max(1, Math.round(words / (WPM * rate)));
const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + " hr " + (m % 60 ? (m % 60) + " min" : "") : m + " min").trim();
// Splits text into paragraphs, and paragraphs into sentences (each keeps its trailing spaces, so they join back exactly).
function sentences(text) {
  const out = [], seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;
  text.replace(/\r\n?/g, "\n").split(/\n+/).forEach((para, p) => {
    if (!para.trim()) return;
    // A list mark or indent at the start of a line ("• ", "- ", "1. ", "[ ] ", spaces): shown, never spoken.
    const m = para.match(/^(\s*)((?:[•▪◦*\-–]|\d{1,3}[.)]|\[[ xX]\])\s+)?/);
    if (m && m[0] && m[0].length < para.length && (m[1] || m[2])) { out.push({ p, text: m[0], mute: true }); para = para.slice(m[0].length); }
    const parts = seg ? [...seg.segment(para)].map((x) => x.segment) : para.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*\s*|$)/g) || [para];
    for (const s of parts) if (s) out.push({ p, text: s });
  });
  return out;
}
// Start of the word at (or before) offset c.
function wordStart(t, c) { while (c > 0 && !/\s/.test(t[c - 1])) c--; return c; }
// Length of the word starting at c.
function wordLength(t, c) { const m = t.slice(c).match(/^\S+/); return m ? m[0].length : 0; }

// ---------- Voices ----------
// Microsoft's neural voices through your worker: free, sound like a person, the same on every device,
// selected word by word, and they keep playing with the screen locked.
const NO_WORKER = "Voices need the worker (Desk > Apps > Sync).";
const AI_VOICES = [["en-US-AvaMultilingualNeural", "Ava"], ["en-US-AndrewMultilingualNeural", "Andrew"], ["en-US-EmmaMultilingualNeural", "Emma"], ["en-US-BrianMultilingualNeural", "Brian"],
  ["en-GB-SoniaNeural", "Sonia (British)"], ["en-GB-RyanNeural", "Ryan (British)"], ["fr-FR-VivienneMultilingualNeural", "Vivienne (French)"], ["fr-FR-RemyMultilingualNeural", "Rémy (French)"],
  ["ar-MA-MounaNeural", "Mouna (Moroccan Arabic)"], ["ar-MA-JamalNeural", "Jamal (Moroccan Arabic)"]];
// The chosen voice (older versions saved "ai:NAME" or a device voice: those become Ava).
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
function frameReady(html, after) {
  const f = $("textFrame");
  f.onload = () => {
    fdoc = f.contentDocument; fwin = f.contentWindow;
    fdoc.addEventListener("click", onTextClick);
    fdoc.addEventListener("keydown", onKey);
    fitFrame(); if (after) after();
  };
  f.srcdoc = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body marginwidth="8" marginheight="8" leftmargin="8" topmargin="8"><font size="4">' + html + "</font><br><br><br></body></html>";
}
// Frame height = the rest of the screen (an HTML attribute, set when the screen size changes).
function fitFrame() {
  const f = $("textFrame"); if ($("readPanel").hidden) return;
  const h = Math.max(160, Math.floor((window.visualViewport ? visualViewport.height : innerHeight) - f.getBoundingClientRect().top - 6));
  if (f.height !== String(h)) f.height = String(h);
}
addEventListener("resize", fitFrame);
if (window.visualViewport) visualViewport.addEventListener("resize", fitFrame);
const spanOf = (s) => (fdoc ? fdoc.getElementById("s" + s) : null);

// ---------- Reading ----------
// Stretch sizes for the voice: the first is one sentence (starts in about a second), then longer ones,
// each fetched while the one before plays.
const AI_CHUNK = 900, sizeFor = (n) => (n === 0 ? 1 : n === 1 ? 400 : AI_CHUNK);
let doc = null, sents = [], cur = { s: 0, c: 0 }, playing = false, token = 0, lastSave = 0, ourSelection = "";
// fresh: open it again at its saved place (after an edit). Otherwise the text that's already open
// (left playing or paused from the Library) just comes back, still playing.
function openDoc(id, fresh) {
  if (!fresh && doc && doc.id === id && fdoc && findDoc(id)) { resume(); if (doc.notion) refreshNotion(doc); return; } // still the latest from Notion
  stop(true); statusText = "";
  doc = findDoc(id); if (!doc) return;
  doc.openedAt = Date.now(); doc.posAt = Date.now(); saveDocs(false);
  openPanel("readPanel");
  showText();
  if (doc.notion) refreshNotion(doc);
}
function showText() {
  sents = sentences(doc.text);
  cur = doc.pos && doc.pos.s < sents.length ? { s: doc.pos.s, c: Math.min(doc.pos.c || 0, sents[doc.pos.s].text.length) } : doc.pos && doc.pos.s >= sents.length && sents.length ? { s: sents.length, c: 0 } : { s: 0, c: 0 };
  // Notion pages keep their looks (headings, bold, quotes...): the copy's fmt, one entry per line.
  const c = doc.notion && notionCopy[doc.notion], fmt = c && c.text === doc.text && c.fmt ? c.fmt : [];
  let html = "", para = -1, at = 0, close = "";
  sents.forEach((x, i) => {
    const f = fmt[x.p] || {};
    if (x.p !== para) { html += close + (f.hr ? "<hr>" : "") + LOOK_HTML[f.k || ""][0]; close = LOOK_HTML[f.k || ""][1]; para = x.p; at = 0; }
    html += '<span id="s' + i + '" data-s="' + i + '">' + (x.mute ? esc(x.text).replace(/ /g, "&nbsp;") : styled(x.text, at, f.m)) + "</span>";
    at += x.text.length;
  });
  html += close;
  $("readTitle").textContent = doc.title; setStatus(statusText);
  // Notion pages are edited in Notion: a link to it under the title (where it comes from), no Edit button.
  $("editBtn").textContent = "Edit"; $("editBtn").hidden = !!doc.notion;
  $("seek").max = String(Math.max(0, sents.length - 1));
  updateControls();
  frameReady(html || '<p align="center">' + (doc.notion && !doc.edited ? "Loading..." : doc.notion ? "Nothing to read on this Notion page. Reader gets text, headings, lists, toggles and tables; it can't get AI meeting notes, and sub-pages are listed in the Library on their own." : "No text.") + "</p>", () => { if (cur.s < sents.length) { highlight(cur.s, cur.c, false); scrollTo(cur.s, true); } });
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
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  showNow();
}
const renderControls = updateControls;
// Time read and time left, like a music player: from the characters, at this voice's real speed (cps: characters
// per second at 1×, learned from every stretch played), and while playing from the audio itself, so the
// seconds run steadily and don't jump when the next line starts.
let cps = +prefs.cps || 15, startsFor = null, starts = [];
function charIndex(s, c) {
  if (startsFor !== sents) { startsFor = sents; starts = [0]; for (const x of sents) starts.push(starts[starts.length - 1] + x.text.length); }
  return s >= sents.length ? starts[sents.length] : starts[s] + Math.min(c || 0, sents[s].text.length);
}
function updateTimes() {
  const n = sents.length, total = n ? charIndex(n, 0) / cps : 0;
  let done = n ? charIndex(cur.s, cur.c) / cps : 0;
  if (playing && aiChunk && audio.src === aiChunk.data.url && isFinite(audio.duration) && audio.duration > 0) {
    const ch = aiChunk.ch, a = charIndex(ch.s, ch.c) / cps, b = charIndex(ch.last + 1, 0) / cps;
    done = a + (b - a) * Math.min(1, audio.currentTime / audio.duration); // this stretch: by the audio's own clock
  }
  const r = shared.rate || 1, e = n ? clock(done / r / 60) : "0:00", l = n ? "-" + clock(Math.max(0, total - done) / r / 60) : "0:00";
  if ($("elapsed").textContent !== e) $("elapsed").textContent = e;
  if ($("remaining").textContent !== l) $("remaining").textContent = l;
}
const busy = () => { const a = document.activeElement; return !!a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName) && a.id !== "seek"; };
// Selects the word being read (the browser's own selection: no styling), and keeps it in view.
function highlight(s, c, wholeRest, len) {
  const span = spanOf(s); if (!span || !span.firstChild || busy()) return;
  const t = sents[s].text, a = Math.min(c, t.length), b = wholeRest ? t.replace(/\s+$/, "").length : Math.min(t.length, a + (len || wordLength(t, a)));
  try {
    const sel = fdoc.getSelection(), r = fdoc.createRange();
    r.setStart(...point(span, a)); r.setEnd(...point(span, Math.max(a, b)));
    sel.removeAllRanges(); sel.addRange(r); ourSelection = sel.toString();
    if (shared.follow && playing) keepInView(r.getBoundingClientRect());
  } catch (e) {}
}
function keepInView(box) { if (!fwin) return; const h = fwin.innerHeight; if (box.top < 30 || box.bottom > h - 30) fwin.scrollTo({ top: fwin.scrollY + box.top - h / 3, behavior: "smooth" }); }
function scrollTo(s, center) { const span = spanOf(s); if (span && fwin) { const b = span.getBoundingClientRect(); if (center || b.top < 0 || b.bottom > fwin.innerHeight) fwin.scrollTo({ top: fwin.scrollY + b.top - fwin.innerHeight / 3 }); } }
function savePos(force) {
  if (!doc) return;
  const now = Date.now(); if (!force && now - lastSave < (playing ? 10000 : 2000)) return;
  lastSave = now; doc.pos = { s: cur.s, c: cur.c }; doc.posAt = now; saveDocs(!!force);
}
function finish() { playing = false; cur = { s: sents.length, c: 0 }; aiChunk = null; savePos(true); try { fdoc.getSelection().removeAllRanges(); } catch (e) {} updateControls(); }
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
const players = [new Audio(), new Audio()];
for (const p of players) { p.preload = "auto"; p.hidden = true; document.body.appendChild(p); }
let audio = players[0], aiNext = null;
const otherPlayer = () => (audio === players[0] ? players[1] : players[0]);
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
const TTS_CACHE = "reader-voice";
async function ttsKey(text, voice) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(voice + "|" + text)));
  return "https://reader.cache/tts/" + [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function fetchTTS(text, voice) {
  let r, box = null, key = null;
  try { box = await caches.open(TTS_CACHE); key = await ttsKey(text, voice); r = await box.match(key); } catch (e) { box = null; }
  if (!r) {
    if (!Keys.worker()) throw new Error(NO_WORKER);
    try { r = await fetch(Keys.worker() + "/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice }) }); }
    catch (e) { throw new Error(navigator.onLine === false ? "You're offline." : "Can't reach the AI voice."); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(r.status === 404 ? "The worker needs the new worker.js." : (j.message || "AI voice failed (" + r.status + ").")); }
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
async function aiSpeak(s, c, n) {
  n = n || 0;
  const my = ++token;
  if (s < sents.length && sents[s].mute) { s = speakable(s); c = 0; }
  if (s >= sents.length) { finish(); return; }
  const ch = chunkAt(s, c, sizeFor(n));
  cur = { s, c }; lastWord = -1;
  if (!/[\p{L}\p{N}]/u.test(spoken(ch.text))) { aiSpeak(ch.last + 1, 0, n); return; }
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
  aiChunk = { ch, data, n };
  if (audio.src !== data.url) audio.src = data.url;
  audio.playbackRate = shared.rate; audio.preservesPitch = true;
  try { await audio.play(); } catch (e) { if (my === token) { playing = false; updateControls(); } return; }
  if (my !== token) { audio.pause(); return; }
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
    const p = otherPlayer(); p.src = data.url; p.playbackRate = shared.rate; p.preservesPitch = true; p.load();
    aiNext = { ch, data, n: now.n + 1, player: p };
  }).catch(() => {});
}
// The stretch ended: the next one starts at once from the other player (or is fetched now if it isn't ready).
function nextStretch() {
  if (!playing || !aiChunk) return;
  if (timerPara && sents[speakable(aiChunk.ch.last + 1)] && sents[speakable(aiChunk.ch.last + 1)].p !== sents[aiChunk.ch.s].p) { timerPara = false; $("timer").value = "0"; cur = { s: speakable(aiChunk.ch.last + 1), c: 0 }; stop(); setStatus("Timer ended."); return; }
  const nx = aiNext, my = token;
  if (nx && nx.ch.s === speakable(aiChunk.ch.last + 1) && nx.player.src === nx.data.url) {
    aiNext = null; audio = nx.player; aiChunk = { ch: nx.ch, data: nx.data, n: nx.n };
    cur = { s: nx.ch.s, c: 0 }; lastWord = -1;
    audio.playbackRate = shared.rate;
    audio.play().then(() => { if (my !== token) { audio.pause(); return; } highlight(cur.s, 0, false); scrollIfNeeded(cur.s); updateControls(); tick(); prepareNext(my); })
      .catch(() => { if (my === token) aiSpeak(nx.ch.s, 0, nx.n); });
    return;
  }
  aiSpeak(aiChunk.ch.last + 1, 0, aiChunk.n + 1);
}
// Follows the audio: selects the word being said.
function follow() {
  if (!aiChunk || !playing) return;
  const d = aiChunk.data;
  // No word times came back (the second way in): spread the words over the audio by their length.
  // Learns this voice's speed (characters per second at 1×) for the time shown.
  if (!aiChunk.learned && isFinite(audio.duration) && audio.duration > 0.8) { aiChunk.learned = true; cps = Math.min(40, Math.max(6, cps * 0.7 + (aiChunk.ch.text.length / audio.duration) * 0.3)); prefs.cps = cps; savePrefs(); }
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
for (const p of players) {
  p.addEventListener("timeupdate", () => { if (p === audio) { follow(); updateTimes(); } });
  p.addEventListener("ended", () => { if (p === audio) nextStretch(); });
}

function play() {
  if (!sents.length) return;
  if (cur.s >= sents.length) cur = { s: 0, c: 0 };
  // iPhone only lets sound start from a tap: play a silent moment now, so the voice can start when it arrives.
  if (!unlocked) { unlocked = true; for (const p of players) { p.src = SILENT; p.play().catch(() => {}); } }
  if (/Tap Play to try again/.test(statusText)) setStatus("");
  playing = true; media();
  // Paused mid-line with the AI voice: just carry on.
  if (aiChunk && audio.src === aiChunk.data.url && audio.currentTime > 0 && !audio.ended) { audio.playbackRate = shared.rate; audio.play().then(tick).catch(() => {}); updateControls(); return; }
  speak(cur.s, wordStart(sents[cur.s].text, cur.c));
}
// Sleep timer (player): stops reading after 5 to 60 minutes, or at the end of the current paragraph.
let timerAt = 0, timerId = 0, timerPara = false;
function setTimer(v) {
  clearTimeout(timerId); timerAt = 0; timerPara = v === "para";
  if (+v > 0) { timerAt = Date.now() + +v * 60e3; timerId = setTimeout(() => { if (playing) { stop(); setStatus("Timer ended."); } $("timer").value = "0"; timerAt = 0; }, +v * 60e3); }
}
// Something else took the sound (a video, music, a call): with "Play With Other Audio", Reader carries on.
// In the iPhone app the sound itself is shared (the app is told); in a browser Reader tries again.
for (const p of players) p.addEventListener("pause", () => {
  if (p !== audio || !playing || p.ended || p.src === SILENT || !shared.mix) return;
  let tries = 0; const again = () => { if (!playing || p !== audio || !p.paused || tries++ > 10) return; p.play().catch(() => setTimeout(again, 1500)); };
  setTimeout(again, 400);
});
function tellApp() { try { window.webkit.messageHandlers.routine.postMessage({ type: "audioMix", on: !!shared.mix }); } catch (e) {} }
// Pause keeps the place. closing = leaving the text (forget the loaded line).
function stop(closing) {
  token++; voiceLoading = false; for (const p of players) p.pause(); cancelAnimationFrame(raf); aiNext = null;
  if (closing) aiChunk = null;
  if (playing) { playing = false; savePos(true); }
  if (sents.length) updateControls();
}
// Moves to a sentence while playing without waiting: inside the stretch playing now (or the next one, already
// loaded in the other player) the voice just moves to that sentence's first word. Returns false if it isn't there.
function seekVoice(s) {
  const at = (entry) => { const w = entry.data.words; if (!w.length || !entry.ch.ids.includes(s)) return -1; return w.findIndex((x) => locate(entry.ch, x.i).s >= s); };
  if (aiChunk && audio.src === aiChunk.data.url) {
    const k = at(aiChunk);
    if (k >= 0) { const w = aiChunk.data.words[k]; audio.currentTime = Math.max(0, w.ms / 1000 - 0.05); lastWord = -1; cur = locate(aiChunk.ch, w.i); highlight(cur.s, cur.c, false, w.len); scrollIfNeeded(cur.s); if (audio.paused) audio.play().catch(() => {}); updateControls(); tick(); return true; }
  }
  const nx = aiNext;
  if (nx && nx.player.src === nx.data.url && nx.ch.ids.includes(s)) {
    const k = nx.data.words.length ? at(nx) : (nx.ch.s === s ? 0 : -1); if (k < 0) return false;
    const my = token; audio.pause(); aiNext = null; audio = nx.player; aiChunk = { ch: nx.ch, data: nx.data, n: nx.n }; lastWord = -1;
    const w = nx.data.words[k]; audio.currentTime = w ? Math.max(0, w.ms / 1000 - 0.05) : 0; cur = w ? locate(nx.ch, w.i) : { s, c: 0 };
    audio.playbackRate = shared.rate;
    audio.play().then(() => { if (my !== token) { audio.pause(); return; } highlight(cur.s, cur.c, false); scrollIfNeeded(cur.s); updateControls(); tick(); prepareNext(my); }).catch(() => { if (my === token) aiSpeak(s, 0, nx.n); });
    return true;
  }
  return false;
}
function jump(s, c) {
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
  for (const p of players) p.playbackRate = r;
  updateControls(); renderLibraryIfShown();
}
const renderLibraryIfShown = () => { if (!$("tab-library").hidden) renderLibrary(); };
// Lock screen and headphone buttons.
function media() {
  if (!("mediaSession" in navigator) || !doc) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: doc.title, artist: PAGE_TITLE, artwork: [{ src: "icon.png", sizes: "512x512", type: "image/png" }] });
    const on = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {} };
    on("play", () => play()); on("pause", () => stop()); on("previoustrack", prev); on("nexttrack", next); on("seekbackward", prev); on("seekforward", next);
  } catch (e) {}
}
// ---------- Notion ----------
// Notion doesn't let web pages call it directly, so requests go through your own free Cloudflare Worker (worker.js).
// The Notion key is kept in the worker (a secret), so it's never on a device or in the synced file.
const NOTION_VERSION = "2022-06-28";
const notionReady = () => !!Keys.worker();
let notionCalls = 0;
async function notion(path, body, tries) {
  tries = tries || 0;
  const base = Keys.worker();
  let r;
  const ctl = new AbortController(), limit = setTimeout(() => ctl.abort(), 20000);
  try { r = await fetch(base + "/v1/" + path, { method: body ? "POST" : "GET", headers: { "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal }); }
  catch (e) { throw new Error(navigator.onLine === false ? "You're offline." : ctl.signal.aborted ? "Notion is taking too long. Try again." : "Can't reach the worker. Paste the new worker.js in Cloudflare and Deploy."); }
  finally { clearTimeout(limit); }
  notionCalls++;
  if (r.status === 429 && tries < 5) { await new Promise((ok) => setTimeout(ok, 1000 * (+r.headers.get("Retry-After") || tries + 1))); return notion(path, body, tries + 1); }
  if (r.status === 429) throw new Error("Notion is busy. Try again in a minute.");
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? "The Notion key in the worker isn't right." : r.status === 404 ? (j.message === "Not allowed" ? "The worker needs the new worker.js." : "Notion can't find this page. In Notion, give your connection access to it (Content access).") : j.message || "Notion said no (" + r.status + ").");
  return j;
}
// The page ID from a Notion link (or the ID itself).
function notionID(link) { const m = String(link).replace(/-/g, "").match(/([0-9a-f]{32})(?:[?#].*)?$/i) || String(link).replace(/-/g, "").match(/([0-9a-f]{32})/i); return m ? m[1] : null; }
const plain = (rt) => (rt || []).map((t) => t.plain_text || "").join("");
// Notion text with its looks: { t: the words on one line, m: [[from, to, "biusc", link?]] } (bold, italic,
// underline, strikethrough, code). Colors aren't kept (plain HTML: no colors).
function rich(rt) {
  let t = ""; const m = [];
  for (const x of rt || []) {
    const w = (x.plain_text || "").replace(/\s*\n\s*/g, " "), a = x.annotations || {};
    const g = (a.bold ? "b" : "") + (a.italic ? "i" : "") + (a.underline ? "u" : "") + (a.strikethrough ? "s" : "") + (a.code ? "c" : "");
    const href = x.href ? (x.href.startsWith("/") ? "https://www.notion.so" + x.href : x.href) : "";
    if (w && (g || /^https?:/.test(href))) m.push([t.length, t.length + w.length, g, /^https?:/.test(href) ? href : undefined]);
    t += w;
  }
  const lead = t.length - t.trimStart().length; t = t.trim();
  return { t, m: m.map(([a, b, g, h]) => [Math.max(0, a - lead), Math.min(t.length, b - lead), g, h]).filter((x) => x[1] > x[0]) };
}
// How a block looks: headings, quotes and callouts (a gray box), as in Notion.
const BLOCK_LOOK = { heading_1: "h1", heading_2: "h2", heading_3: "h3", quote: "quote", callout: "callout" };
function pageTitle(pg) { const p = Object.values(pg.properties || {}).find((x) => x.type === "title"); return p ? plain(p.title).trim() || "Untitled" : "Untitled"; }
// All the text of a page, one line per block, in reading order (toggles, columns and synced blocks included).
// Nested blocks are fetched 3 at a time (Notion's limit is about 3 a second on average), order kept.
// Bumped when the way pages are turned into text changes: every page is then loaded again once.
const NOTION_FORMAT = "3|";
async function notionText(id, depth) {
  const blocks = []; let cursor;
  do {
    const j = await notion("blocks/" + id + "/children?page_size=100" + (cursor ? "&start_cursor=" + cursor : ""));
    blocks.push(...(j.results || []));
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  const kids = new Array(blocks.length).fill(null), todo = blocks.map((b, i) => i).filter((i) => blocks[i].has_children && blocks[i].type !== "child_page" && blocks[i].type !== "child_database" && depth < 6);
  const worker = async () => { while (todo.length) { const i = todo.shift(); kids[i] = await notionText(blocks[i].id, depth + 1); } };
  await Promise.all([worker(), worker(), worker()].slice(0, depth ? 1 : 3));
  // Written as in Notion: bullets "•", numbers "1.", to-dos "[ ]" / "[x]" (done ones struck through), and what's
  // inside a list item or toggle indented under it. Reader shows these marks but doesn't say them (see sentences()).
  // Each line: { t, f: { k: look, m: marks, hr: a divider above } } (f only when it has a look).
  const lines = []; let number = 0, hr = false;
  const add = (t, f) => { if (hr) { f = Object.assign({}, f, { hr: 1 }); hr = false; } lines.push(f && (f.k || f.hr || (f.m && f.m.length)) ? { t, f } : { t }); };
  blocks.forEach((b, i) => {
    const v = b[b.type] || {};
    let r = v.rich_text ? rich(v.rich_text) : { t: "", m: [] };
    if (b.type === "child_page") r = { t: (v.title || "").trim(), m: [] };
    if (b.type === "table_row") r = { t: (v.cells || []).map(plain).filter(Boolean).join(", ").replace(/\s*\n\s*/g, " ").trim(), m: [] };
    if (b.type === "equation") r = { t: (v.expression || "").trim(), m: [] };
    if (b.type === "code") r = { t: "", m: [] };
    if (b.type === "divider") hr = true;
    number = b.type === "numbered_list_item" ? number + 1 : 0;
    const mark = b.type === "bulleted_list_item" ? "• " : b.type === "numbered_list_item" ? number + ". " : b.type === "to_do" ? (v.checked ? "[x] " : "[ ] ") : "";
    const m = r.m.map(([a, z, g, h]) => [a + mark.length, z + mark.length, g, h]);
    if (b.type === "to_do" && v.checked && r.t) m.push([mark.length, mark.length + r.t.length, "s"]);
    if (r.t) add(mark + r.t, { k: BLOCK_LOOK[b.type], m });
    const indent = /list_item|to_do|toggle/.test(b.type) && r.t;
    if (kids[i]) for (const x of kids[i]) add(indent ? "    " + x.t : x.t, x.f && Object.assign({}, x.f, { m: (x.f.m || []).map(([a, z, g, h]) => indent ? [a + 4, z + 4, g, h] : [a, z, g, h]) }));
  });
  return lines;
}
async function fetchNotion(id) {
  const pg = await notion("pages/" + id);
  const lines = await notionText(id, 0);
  // Database pages: their text properties too (before the page content).
  const props = Object.values(pg.properties || {}).filter((x) => x.type === "rich_text").map((x) => plain(x.rich_text).trim()).filter(Boolean);
  lines.unshift(...props.map((t) => ({ t: t.replace(/\s*\n\s*/g, " ") })));
  return { title: pageTitle(pg), text: lines.map((l) => l.t).join("\n"), fmt: lines.map((l) => l.f || 0), edited: NOTION_FORMAT + (pg.last_edited_time || "") };
}
// Opening a Notion text loads the latest version; you keep your place if that sentence is still there.
async function refreshNotion(d) {
  if (!notionReady()) return;
  const first = !d.edited;
  setStatus(first ? "" : "Updating from Notion...");
  notionCalls = 0;
  const tick = first ? setInterval(() => { if (doc === d && notionCalls > 1) setStatus("Loading from Notion... (" + notionCalls + " parts)"); }, 700) : 0;
  try {
    let f;
    if (!first) { const pg = await notion("pages/" + d.notion); if (NOTION_FORMAT + (pg.last_edited_time || "") === d.edited) { clearInterval(tick); setStatus(""); return; } }
    f = await fetchNotion(d.notion).finally(() => clearInterval(tick));
    keepCopy(d.notion, f);
    if (doc !== d) return;
    if (first || f.text !== d.text || f.title !== d.title) {
      const old = sentences(d.text), here = d.pos && old[d.pos.s] ? old[d.pos.s].text.trim() : null, fresh = sentences(f.text);
      let s = here ? fresh.findIndex((x) => x.text.trim() === here) : -1;
      d.pos = s >= 0 ? { s, c: d.pos.c } : { s: Math.min(d.pos ? d.pos.s : 0, Math.max(0, fresh.length - 1)), c: 0 };
      d.text = f.text; d.title = f.title; d.edited = f.edited; d.updatedAt = Date.now(); d.posAt = Date.now(); saveDocs();
      if (!playing) showText(); else { stop(true); showText(); }
      setStatus(first ? "" : "Updated from Notion.");
    } else setStatus("");
  } catch (e) {
    if (doc !== d) return;
    // Never loaded: take it out again (it's still listed under Notion), and say why.
    if (first) { docs = docs.filter((x) => x !== d); saveDocs(false); sents = []; updateControls(); frameReady('<p align="center">Couldn\'t load this page.</p>'); setStatus(e.message); }
    else setStatus(e.message + " Showing the last saved copy.");
  }
}
// The small line under the title: what the text is (Notion · words · minutes), or for a moment what's happening.
let statusText = "";
const describe = () => (doc ? (doc.notion ? "Notion · " : "") + wordsLine(wordCount(doc.text)) : "");
function setStatus(t) {
  statusText = t; $("readLine").textContent = t || describe(); fitFrame();
  if (t === "Updated from Notion." || t === "Timer ended.") setTimeout(() => { if (statusText === t) setStatus(""); }, 3000);
}
// Opens a Notion page: its saved copy if read before (refreshed on opening), else fetched now.
let notionBusy = null;
async function addFromNotion(id) {
  const have = docs.find((d) => d.notion === id && !d.deletedAt); if (have) { openDoc(have.id); return; }
  const pg = (notionPages || []).find((x) => x.id === id), old = docs.find((d) => d.notion === id), n = Date.now();
  // Opens at once with the title; the text fills in when Notion answers (openDoc fetches it).
  const c = notionCopy[id];
  const d = { id: old ? old.id : uid(), title: c ? c.title : pg ? pg.title : "Notion Page", text: c ? c.text : "", notion: id, edited: c ? c.edited : "", pos: { s: 0, c: 0 }, createdAt: n, openedAt: n, updatedAt: n, posAt: n };
  if (old) { Object.assign(old, d); delete old.deletedAt; } else docs.push(d);
  saveDocs(!!c); openDoc(d.id);
}
// Notion pages your connection can see, newest first: listed in the Library by themselves (no links to paste).
let notionPages = null, notionAt = 0, notionError = "", notionLoading = false;
// notionList: { at, pages }: synced, so every device shows the titles at once. notionCopy: page text kept on this device.
let notionListAt = 0;
const notionCopy = {};
async function loadNotionPages(force) {
  if (!notionReady() || notionLoading || (!force && Date.now() - notionAt < 60000)) return;
  notionLoading = true; notionAt = Date.now();
  try {
    const all = []; let cursor;
    do {
      const j = await notion("search", Object.assign({ filter: { property: "object", value: "page" }, sort: { direction: "descending", timestamp: "last_edited_time" }, page_size: 100 }, cursor ? { start_cursor: cursor } : {}));
      for (const pg of j.results || []) if (!pg.archived && !pg.in_trash) all.push({ id: pg.id.replace(/-/g, ""), title: pageTitle(pg), edited: pg.last_edited_time || "" });
      cursor = j.has_more && all.length < 300 ? j.next_cursor : null;
      // First time (nothing saved yet): show the first titles at once instead of waiting for all of them.
      if (cursor && !(notionPages && notionPages.length)) { notionPages = all.slice(); renderLibraryIfShown(); }
    } while (cursor);
    notionError = "";
    if (!same(all, notionPages)) { notionPages = all; notionListAt = Date.now(); DB.set("notionList", { at: notionListAt, pages: all }).catch(() => {}); scheduleSync(); }
  } catch (e) { notionError = e.message; }
  notionLoading = false; renderLibraryIfShown(); copyNotion();
}
// In the background, one page at a time: a copy of every page whose copy is missing or older, so pages open at once.
let copying = false;
async function copyNotion() {
  if (copying || !notionPages || !notionReady()) return;
  copying = true;
  try {
    for (const pg of notionPages.slice()) {
      const c = notionCopy[pg.id];
      if (c && c.edited === NOTION_FORMAT + pg.edited) continue;
      if (!navigator.onLine || document.visibilityState !== "visible") break;
      try { const f = await fetchNotion(pg.id); keepCopy(pg.id, f); renderLibraryIfShown(); } catch (e) { break; }
      await new Promise((ok) => setTimeout(ok, 350));
    }
  } finally { copying = false; }
}
function keepCopy(id, f) { notionCopy[id] = { title: f.title, text: f.text, fmt: f.fmt, edited: f.edited }; DB.set("notion:" + id, notionCopy[id]).catch(() => {}); }

// ---------- Sync (GitHub) ----------
// Same as Routine: the library and the settings are saved as data.json (DATA_FILE) on the "data" branch of the
// Desk repository. The way to GitHub and the repository come from keys.js: Keys.api() is GitHub's API through the
// worker, which adds the GitHub token (never on a device or in the code). No Notion key is ever in the file. Newest change wins, per text:
// title/text/deleted (updatedAt) and reading position (posAt) separately, so reading on the phone never undoes an edit on the Mac.
const DATA_BRANCH = "data", DATA_FILE = "apps/reader/data.json"; // each app keeps its data in its own folder
let SYNC_API = "", SYNC_REPO = "", fileURL = "", pollTag = "", workerNow = Keys.worker();
const syncOn = () => !!(SYNC_API && SYNC_REPO);
// Reads the keys; again when they change in Desk (sync then starts over with them, voices and Notion use the new worker).
function useKeys() { SYNC_API = Keys.api(); SYNC_REPO = Keys.repo(); fileURL = "/repos/" + SYNC_REPO + "/contents/" + DATA_FILE; pollTag = ""; }
useKeys();
Keys.onChange(() => {
  const was = SYNC_API + " " + SYNC_REPO; useKeys();
  if (SYNC_API + " " + SYNC_REPO !== was) { setSync(""); scheduleSync(0); }
  if (Keys.worker() === workerNow) return;
  workerNow = Keys.worker(); if (shared.worker && workerNow) { fixShared(); saveShared(); }
  aiCache.clear(); showWorker(); renderVoices(); notionPages = null; notionError = ""; loadNotionPages(true); renderLibraryIfShown();
});
const textB64 = (text) => { const u8 = new TextEncoder().encode(text); let t = ""; for (let i = 0; i < u8.length; i += 32768) t += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(t); };
const b64Text = (t) => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const DOC_KEYS = ["id", "title", "text", "notion", "edited", "pos", "posAt", "openedAt", "createdAt", "updatedAt", "deletedAt"];
const pick = (d) => DOC_KEYS.reduce((o, k) => (d[k] !== undefined && (o[k] = d[k]), o), {});
const payload = () => ({ app: "Reader", version: 1, docs: docs.map(pick).sort((a, b) => (a.id < b.id ? -1 : 1)), shared, notionList: { at: notionListAt, pages: notionPages || [] } });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function gh(method, path, body) {
  try {
    const r = await fetch(SYNC_API + path, { method, cache: "no-store", headers: Object.assign({ Accept: "application/vnd.github+json" }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    let b = null; try { b = await r.json(); } catch (e) {}
    return { status: r.status, body: b, etag: r.headers.get("etag") || "" };
  } catch (e) { return { status: 0, body: null }; }
}
// What a failed answer means. The worker answers some itself: 401 { token: "missing" } (no GitHub token in it),
// 403 { token: "private" }, and a worker older than sync says 404 "Not allowed".
function ghProblem(r) {
  const b = r.body || {};
  if (r.status === 0) return navigator.onLine === false ? "Offline. Changes will sync when you're back online." : "Couldn't reach the worker. Trying again later.";
  if (r.status === 401) return b.token === "missing" ? "The worker has no GitHub token." : "The worker's GitHub token is wrong or has expired.";
  if (r.status === 404 && b.message === "Not allowed") return "The worker needs the new worker.js.";
  if (r.status === 403 && b.token === "private") return SYNC_REPO + " is private. The worker syncs public repositories only.";
  if (r.status === 403 || r.status === 404) return "The worker's GitHub token can't save to " + SYNC_REPO + ".";
  return "GitHub said no (" + r.status + ").";
}
// Makes the "data" branch the first time (from the repository's main branch). Returns the answer that failed, if one did.
async function ensureBranch() {
  if ((await gh("GET", "/repos/" + SYNC_REPO + "/branches/" + DATA_BRANCH)).status === 200) return null;
  const info = await gh("GET", "/repos/" + SYNC_REPO);
  if (info.status !== 200 || !info.body) return info;
  const main = await gh("GET", "/repos/" + SYNC_REPO + "/git/ref/heads/" + info.body.default_branch);
  if (main.status === 200 && main.body) await gh("POST", "/repos/" + SYNC_REPO + "/git/refs", { ref: "refs/heads/" + DATA_BRANCH, sha: main.body.object.sha });
  return null;
}
// Brings in what another device changed. Returns true if anything here changed.
function merge(remote) {
  let changed = false;
  for (const r of remote.docs || []) {
    if (!r || !r.id) continue;
    const l = docs.find((d) => d.id === r.id);
    if (!l) { docs.push(pick(r)); changed = true; continue; }
    if ((r.updatedAt || 0) > (l.updatedAt || 0)) { for (const k of ["title", "text", "notion", "edited", "updatedAt", "deletedAt"]) l[k] = r[k]; changed = true; }
    if ((r.posAt || 0) > (l.posAt || 0)) { l.pos = r.pos; l.posAt = r.posAt; l.openedAt = Math.max(l.openedAt || 0, r.openedAt || 0); changed = true; }
  }
  if (remote.notionList && (remote.notionList.at || 0) > notionListAt && Array.isArray(remote.notionList.pages)) { notionListAt = remote.notionList.at; notionPages = remote.notionList.pages; DB.set("notionList", remote.notionList).catch(() => {}); changed = true; copyNotion(); }
  if (remote.shared && (remote.shared.modifiedAt || 0) > (shared.modifiedAt || 0)) { shared = Object.assign({}, shared, remote.shared); fixShared(); changed = true; }
  if (changed) {
    DB.set("docs", docs).catch(() => {}); try { localStorage.setItem(SHARED, JSON.stringify(shared)); } catch (e) {}
    applyRemote();
  }
  return changed;
}
// Shows what came in, without moving anything while you're reading.
function applyRemote() {
  $("rate").value = String(shared.rate); $("follow").checked = !!shared.follow; $("skipLinks").checked = shared.skipLinks !== false; $("skipCitations").checked = shared.skipCitations !== false; renderVoices();
  if ($("mix").checked !== !!shared.mix) { $("mix").checked = !!shared.mix; tellApp(); }
  if (doc) {
    const d = docs.find((x) => x.id === doc.id);
    if (!d || d.deletedAt) { const open = !$("readPanel").hidden; forget(); if (open) closePanel(); else renderLibraryIfShown(); return; }
    doc = d;
    if (!playing && !busy()) showText(); else updateControls();
  }
  if ($("readPanel").hidden) renderLibraryIfShown();
}
let syncBusy = false, syncAgain = false, syncTimer = 0;
function scheduleSync(ms) { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms == null ? 1500 : ms); }
async function syncNow() {
  if (!syncOn()) { setSync(""); return; }
  if (!booted) return;
  if (syncBusy) { syncAgain = true; return; }
  if (!navigator.onLine) { setSync("Offline. Changes will sync when you're back online."); return; }
  syncBusy = true; setSync("Syncing...");
  try {
    let saved = false;
    for (let tries = 0; tries < 5 && !saved; tries++) {
      const got = await gh("GET", fileURL + "?ref=" + DATA_BRANCH);
      let sha = null;
      if (got.status === 404 && (got.body || {}).message === "Not allowed") throw new Error(ghProblem(got));
      const no = got.status === 404 ? await ensureBranch() : null;
      if (no) throw new Error(ghProblem(no));
      if (got.status === 200 && got.body) {
        sha = got.body.sha; pollTag = got.etag || pollTag;
        let remote; try { remote = JSON.parse(b64Text(got.body.content || "")); } catch (e) { remote = null; }
        if (remote && Array.isArray(remote.docs)) { merge(remote); if (same(payload(), { app: "Reader", version: 1, docs: (remote.docs || []).map(pick).sort((a, b) => (a.id < b.id ? -1 : 1)), shared: remote.shared, notionList: remote.notionList })) { saved = true; break; } }
      } else if (got.status !== 404) throw new Error(ghProblem(got));
      const put = await gh("PUT", fileURL, Object.assign({ message: "Update " + DATA_FILE, branch: DATA_BRANCH, content: textB64(JSON.stringify(payload(), null, 1) + "\n") }, sha ? { sha } : {}));
      if (put.status === 200 || put.status === 201) { saved = true; break; }
      if (put.status === 409 || put.status === 422) { await new Promise((ok) => setTimeout(ok, 300 + Math.random() * 1200)); continue; }
      throw new Error(ghProblem(put));
    }
    prefs.syncAt = Date.now(); savePrefs();
    setSync(saved ? "" : "Couldn't save. Will try again.");
  } catch (e) { setSync(e.message); }
  finally { syncBusy = false; if (syncAgain) { syncAgain = false; scheduleSync(500); } }
}
// Every 10 seconds while open: a cheap check (unchanged = 304) whether another device saved.
async function pollSync() {
  if (!syncOn() || syncBusy || !navigator.onLine || document.visibilityState !== "visible") return;
  try {
    const r = await fetch(SYNC_API + fileURL + "?ref=" + DATA_BRANCH, { cache: "no-store", headers: Object.assign({ Accept: "application/vnd.github+json" }, pollTag ? { "If-None-Match": pollTag } : {}) });
    if (r.status === 200) { const tag = r.headers.get("etag") || ""; if (!tag || tag !== pollTag) { pollTag = tag; syncNow(); } }
  } catch (e) {}
}
// Sync is automatic: this only says how it went, in Desk (Apps > Sync), which shows Try Again after a problem
// (it also retries by itself after 30 seconds). Try Again there sends { consigliere: "sync-now" } back.
// State: ok, syncing, off, offline or bad (a problem the user may need to fix).
let syncRetry = 0, syncShown = { text: "", bad: false, state: "" }, syncProblem = "";
function agoText(t) {
  const m = Math.floor((Date.now() - t) / 60e3), day = (x) => new Date(x).toDateString();
  return m < 1 ? "just now" : m < 60 ? m + " min ago" : day(t) === day(Date.now()) ? "at " + new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "on " + new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
}
function setSync(problem) {
  if (problem != null) syncProblem = problem;
  problem = syncProblem;
  const offline = /^Offline/.test(problem), syncing = problem === "Syncing...";
  const state = !syncOn() ? "off" : syncing ? "syncing" : offline ? "offline" : problem ? "bad" : "ok";
  const text = !SYNC_API ? "Off: no worker." : !SYNC_REPO ? "Waiting for the repository." : problem || (prefs.syncAt ? "Synced " + agoText(prefs.syncAt) + "." : "Not synced yet.");
  syncShown = { text, bad: state === "bad", state };
  if (window.parent !== window) try { window.parent.postMessage({ consigliere: "sync", state, text }, "*"); } catch (e) {}
  clearTimeout(syncRetry); if (state === "bad") syncRetry = setTimeout(() => scheduleSync(0), 30000);
}
setInterval(() => setSync(), 60e3); // "Synced 2 min ago" stays true
addEventListener("message", (e) => { if (e.source === window.parent && e.source !== window && e.data && e.data.consigliere === "sync-now") syncNow(); });

// ---------- Library ----------
// Like Apple Books: each row is the title (a link: it opens the text) and one small line: words, minutes and
// New, how far you are, or Finished. A bar only once you've started. Nothing else in the row: what you do with a
// text is in the text (Edit, and Delete inside Edit).
function progressOf(d) {
  const ss = sentences(d.text).length, at = d.pos ? d.pos.s : 0;
  return { state: !at || !ss ? "New" : at >= ss ? "Finished" : Math.max(1, Math.round((at / ss) * 100)) + "%", bar: at && at < ss ? '<br><progress value="' + at + '" max="' + ss + '"></progress>' : "", at };
}
// One row: title link (data-open or data-notion), the small line, the bar.
// The text that's open (Now Reading) is bold in its list too, so you always see where you are.
const libraryRow = (key, link, title, small, bar, now) => '<tr><td colspan="2"><a href="#" ' + link + '="' + esc(key) + '">' + (now ? "<b>" + esc(title) + "</b>" : esc(title)) + "</a>" + (small ? "<br><small>" + (now ? "Now Reading · " : "") + esc(small) + "</small>" : "") + bar + "</td></tr>";
// Now Reading (top of the Library): the open text, with Play/Pause, like the player bar in Apple Music.
const nowDoc = () => (doc && fdoc && findDoc(doc.id) && $("readPanel").hidden ? doc : null);
function nowSection() {
  const d = nowDoc(); if (!d) return "";
  return heading("Now Reading") + '<tr><td width="100%"><a href="#" data-resume="1"><b>' + esc(d.title) + '</b></a><br><small id="nowLine"></small></td><td align="right" nowrap><button type="button" id="nowPlay">Play</button></td></tr>';
}
// Keeps Now Reading's button and line up to date (called with the player's own updates).
function showNow() {
  const b = $("nowPlay"); if (!b) return;
  const label = $("playBtn").textContent; if (b.textContent !== label) b.textContent = label;
  // From the open text's own sentences (no recounting while it plays).
  const n = sents.length, at = Math.min(cur.s, n), state = !n || !at ? "" : at >= n ? "Finished" : Math.round((at / n) * 100) + "%";
  const t = doc ? [playing ? "Reading" : at >= n ? "" : "Paused", doc.notion ? "Notion" : "", state].filter(Boolean).join(" · ") : "";
  if ($("nowLine").textContent !== t) $("nowLine").textContent = t;
}
const wordsLine = (words) => words.toLocaleString() + (words === 1 ? " word · " : " words · ") + fmtMin(minutes(words, shared.rate));
// One look (like iOS, the same in Desk and every app): a group is a white table on the gray page, its name
// small on the gray above it (heading), lines between rows; listClose ends it with its line. Padding 8 everywhere.
// The Library is one list: groups one under the other, each with its name above it (and on the right what you
// can do there, like Add above Texts). Two columns: the row, and a button on the right where there is one.
// frame="below" draws the last row's line, so no filler rows; every gap between groups is the name's row (40).
const listOpen = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="below" rules="rows" bordercolor="#c6c6c8">';
const heading = (name, right) => '<tr><td width="100%" bgcolor="#f2f2f7" valign="bottom" height="40"><small>' + esc(name.toUpperCase()) + '</small></td><td bgcolor="#f2f2f7" valign="bottom" align="right" nowrap>' + (right || "") + "</td></tr>";
const listClose = "</table>";
const emptyRow = (text) => text ? '<tr><td colspan="2"><small>' + esc(text) + "</small></td></tr>" : "";
const counted = (name, n) => (n ? name + " (" + n.toLocaleString() + ")" : name);
function renderLibrary() {
  // Your own texts, most recently opened first.
  const list = live().filter((d) => !d.notion).sort((a, b) => (b.openedAt || b.createdAt || 0) - (a.openedAt || a.createdAt || 0));
  let h = listOpen + nowSection() + heading(counted("Texts", list.length), '<button type="button" id="addBtn">Add</button>');
  if (!list.length) h += emptyRow("No texts yet. Tap Add to paste, type or open one.");
  for (const d of list) { const pr = progressOf(d); h += libraryRow(d.id, "data-open", d.title, wordsLine(wordCount(d.text)) + " · " + pr.state, pr.bar, nowDoc() === d); }
  h += notionSection() + listClose;
  $("libraryBody").innerHTML = h;
  showNow();
}
// Notion pages, in Notion's order (last edited first). Read ones show how far you are; they stay here, not in your texts.
// The list refreshes by itself: opening the Library, coming back to the app, and every minute while it's open.
const notionDoc = (id) => live().find((d) => d.notion && d.notion.replace(/-/g, "") === id);
const shortDate = (iso) => { const t = Date.parse(iso || ""); return t ? new Date(t).toLocaleDateString([], { month: "short", day: "numeric" }) : ""; };
function notionSection() {
  if (!notionReady()) return "";
  const rows = notionPages ? notionPages.map((pg) => ({ id: pg.id, title: pg.title, edited: pg.edited, d: notionDoc(pg.id) }))
    : live().filter((d) => d.notion).map((d) => ({ id: d.notion.replace(/-/g, ""), title: d.title, edited: d.edited, d }));
  let h = heading(counted("Notion", rows.length)) + emptyRow(notionError);
  if (!rows.length) h += emptyRow(notionPages ? "No pages yet. In Notion, give your Reader connection access to pages (Content access)." : notionError ? "" : "Loading...");
  else {
    for (const r of rows) {
      const d = r.d, pr = d && d.edited ? progressOf(d) : null, c = d && d.edited ? d : notionCopy[r.id], words = c ? wordCount(c.text) : 0;
      const small = c ? (words ? wordsLine(words) + " · " + (pr ? pr.state : "New") : "Nothing to read") : r.edited ? "Edited " + shortDate(r.edited) + " · New" : "New";
      h += libraryRow(r.id, "data-notion", d && d.title ? d.title : r.title, small, pr ? pr.bar : "", !!d && nowDoc() === d);
    }
  }
  return h;
}
setInterval(() => { if (!$("tab-library").hidden && document.visibilityState === "visible") loadNotionPages(); }, 60000);
$("libraryBody").addEventListener("click", (ev) => {
  const o = ev.target.closest("[data-open]"), np = ev.target.closest("[data-notion]");
  if (ev.target.id === "addBtn") { openAdd(null); return; }
  if (ev.target.closest("[data-resume]")) { ev.preventDefault(); resume(); return; }
  if (ev.target.id === "nowPlay") { $("playBtn").click(); return; }
  if (np) { ev.preventDefault(); addFromNotion(np.dataset.notion); }
  else if (o) { ev.preventDefault(); openDoc(o.dataset.open); }
});

// ---------- Add / Edit ----------
let editing = null;
function openAdd(d) {
  editing = d || null;
  $("addTitle").textContent = d ? "Edit Text" : "New Text";
  $("addSave").textContent = d ? "Save" : "Add";
  $("docTitle").value = d ? d.title : ""; $("docText").value = d ? d.text : "";
  $("deleteRow").hidden = !d;
  updateCount(); openPanel("addPanel");
}
function updateCount() {
  const t = $("docText").value, w = wordCount(t);
  $("addCount").textContent = w ? w.toLocaleString() + " words · about " + fmtMin(minutes(w, shared.rate)) : "Plain text, Markdown, web pages and subtitles.";
  $("addSave").disabled = !t.trim();
}
const firstLine = (t) => { const l = t.trim().split("\n")[0].trim(); return l.length > 60 ? l.slice(0, 57).replace(/\s+\S*$/, "") + "..." : l; };
$("docText").addEventListener("input", updateCount);
$("addForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const text = $("docText").value.replace(/\r\n?/g, "\n").trim(); if (!text) return;
  const title = $("docTitle").value.trim() || firstLine(text);
  const n = Date.now();
  if (editing) { const changed = editing.text !== text; editing.title = title; editing.text = text; editing.updatedAt = n; if (changed) { editing.pos = { s: 0, c: 0 }; editing.posAt = n; } editing.openedAt = n; }
  else docs.push({ id: uid(), title, text, pos: { s: 0, c: 0 }, createdAt: n, openedAt: n, updatedAt: n, posAt: n });
  const back = editing && doc && doc.id === editing.id ? editing.id : null;
  saveDocs(); editing = null; closePanel();
  if (back) openDoc(back, true);
});
$("addCancel").addEventListener("click", () => { const back = editing && doc && doc.id === editing.id ? editing.id : null; editing = null; closePanel(); if (back) openDoc(back); });
// Delete (in Edit): leaves a marker (no text), so other devices delete it too instead of bringing it back.
$("deleteBtn").addEventListener("click", () => {
  const d = editing; if (!d || !confirm("Delete “" + d.title + "”?")) return;
  stop(true); Object.assign(d, { deletedAt: Date.now(), updatedAt: Date.now(), text: "", title: "" }); saveDocs();
  editing = null; forget(); closePanel();
});
$("pasteBtn").addEventListener("click", async () => {
  try { const t = await navigator.clipboard.readText(); if (t) { $("docText").value = t; updateCount(); } else alert("Nothing to paste."); }
  catch (e) { alert("Paste with the keyboard or the menu instead (touch and hold in the text box)."); $("docText").focus(); }
});
$("fileBtn").addEventListener("click", () => $("fileInput").click());
$("fileInput").addEventListener("change", async () => {
  const f = $("fileInput").files[0]; $("fileInput").value = ""; if (!f) return;
  let t = await f.text();
  if (/\.html?$/i.test(f.name) || /html/.test(f.type)) t = htmlToText(t);
  else if (/\.(srt|vtt)$/i.test(f.name)) t = t.replace(/^WEBVTT.*$/m, "").replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+ --> [\d:.,]+.*$/gm, "").replace(/\n{2,}/g, "\n");
  $("docText").value = t.trim(); if (!$("docTitle").value.trim()) $("docTitle").value = f.name.replace(/\.[^.]+$/, "");
  updateCount();
});
// Text from an HTML file: one line per block (headings, paragraphs, list items), no scripts or menus.
function htmlToText(html) {
  const d = new DOMParser().parseFromString(html, "text/html");
  d.querySelectorAll("script,style,noscript,nav,header,footer,aside,form").forEach((n) => n.remove());
  d.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,br,tr,blockquote,section,article").forEach((n) => n.after(d.createTextNode("\n")));
  return (d.body ? d.body.textContent : "").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// ---------- Panels and tabs ----------
const TABS = ["library", "settings"], PANELS = ["addPanel", "readPanel"];
const panelOpen = () => PANELS.some((p) => !$(p).hidden);
function openPanel(id) {
  document.querySelector("header").hidden = true;
  for (const t of TABS) $("tab-" + t).hidden = true;
  for (const p of PANELS) $(p).hidden = p !== id;
  window.scrollTo(0, 0);
}
// Back to the Library (keep): the text stays open behind it, still playing, like Apple Books and Podcasts;
// the Library shows it on top (Now Reading). forget() closes it for good.
function forget() { stop(true); doc = null; fdoc = null; statusText = ""; $("textFrame").srcdoc = ""; }
function resume() { openPanel("readPanel"); fitFrame(); if (cur.s < sents.length) scrollTo(cur.s, true); }
function closePanel(keep) {
  if (!$("readPanel").hidden && !keep) forget();
  for (const p of PANELS) $(p).hidden = true;
  document.querySelector("header").hidden = false;
  showTab(prefs.tab);
}
function showTab(name) {
  if (!TABS.includes(name)) name = "library";
  prefs.tab = name; savePrefs();
  for (const t of TABS) $("tab-" + t).hidden = t !== name;
  // Tabs are links; the open one is bold and not a link (you're on it). Words: the tab's own text (data-label).
  for (const a of document.querySelectorAll("[data-tab]")) { if (!a.dataset.label) a.dataset.label = a.textContent; markTab(a, a.dataset.tab === name, a.dataset.label); }
  if (name === "library") { renderLibrary(); loadNotionPages(); } else renderVoices();
}
function markTab(a, on, label) {
  if (on) { const b = document.createElement("b"); b.textContent = label; a.replaceChildren(b); a.removeAttribute("href"); a.setAttribute("aria-current", "page"); }
  else { a.textContent = label; a.href = "#" + a.dataset.tab; a.removeAttribute("aria-current"); }
}
for (const a of document.querySelectorAll("[data-tab]")) a.addEventListener("click", (e) => { e.preventDefault(); showTab(a.dataset.tab); });
$("backBtn").addEventListener("click", (e) => { e.preventDefault(); closePanel(true); });
$("editBtn").addEventListener("click", () => { stop(true); openAdd(doc); });

// The player.
$("playBtn").addEventListener("click", () => { if (playing) stop(); else play(); });
$("prevBtn").addEventListener("click", prev);
$("nextBtn").addEventListener("click", next);
$("speed").innerHTML = RATES.map((r) => '<option value="' + r + '">' + r + "×</option>").join("");
$("speed").addEventListener("change", () => { setRate(+$("speed").value); $("speed").blur(); });
// Seek: drag through the text by sentence; it reads from where you let go.
$("seek").addEventListener("input", () => { seeking = true; const s = +$("seek").value; highlight(s, 0, true); scrollTo(s, true); });
$("seek").addEventListener("change", () => { seeking = false; jump(+$("seek").value, 0); });
// Tap a word to read from there (a drag to select text is left alone).
function onTextClick(ev) {
  if (ev.target.closest && ev.target.closest("a")) return; // a link in a Notion page: opens it
  const sel = fdoc.getSelection();
  if (sel && !sel.isCollapsed && sel.toString() !== ourSelection) return;
  let node = null, off = 0;
  if (fdoc.caretRangeFromPoint) { const r = fdoc.caretRangeFromPoint(ev.clientX, ev.clientY); if (r) { node = r.startContainer; off = r.startOffset; } }
  else if (fdoc.caretPositionFromPoint) { const p = fdoc.caretPositionFromPoint(ev.clientX, ev.clientY); if (p) { node = p.offsetNode; off = p.offset; } }
  const span = node && (node.nodeType === 3 ? node.parentElement : node).closest("[data-s]"); if (!span) return;
  const before = fdoc.createRange(); before.setStart(span, 0); before.setEnd(node, off);
  const s = +span.dataset.s; jump(s, wordStart(sents[s].text, before.toString().length));
}

// ---------- Worker ----------
// Its address is Desk's, entered once for every device in Desk > Apps > Sync (it also syncs): shown here, with
// Test for Notion.
function showWorker() {
  const w = Keys.worker();
  $("notionState").textContent = w ? w.replace(/^https:\/\//, "") + ", from Desk > Apps > Sync. AI voices and Notion use it." : "Not set. Enter it in Desk > Apps > Sync: AI voices and Notion need it.";
}
showWorker();
$("notionTest").addEventListener("click", async () => {
  if (!notionReady()) { alert("Enter the worker's address in Desk > Apps > Sync first."); return; }
  $("notionTest").disabled = true;
  try { const j = await notion("search", { page_size: 1 }); alert("Connected." + ((j.results || []).length ? "" : "\nNo pages yet: in Notion, give your Reader connection access to pages (Content access).")); }
  catch (e) { alert(e.message); }
  $("notionTest").disabled = false;
});
// Settings.
$("rate").innerHTML = RATES.map((r) => '<option value="' + r + '">' + r + "×</option>").join(""); $("rate").value = String(shared.rate);
$("rate").addEventListener("change", () => setRate(+$("rate").value));
$("follow").checked = !!shared.follow; $("follow").addEventListener("change", () => { shared.follow = $("follow").checked; saveShared(); });
// Skip Links, Skip Citations (on unless turned off) and Play With Other Audio: all synced.
for (const k of ["skipLinks", "skipCitations"]) { $(k).checked = shared[k] !== false; $(k).addEventListener("change", () => { shared[k] = $(k).checked; saveShared(); }); }
$("mix").checked = !!shared.mix; $("mix").addEventListener("change", () => { shared.mix = $("mix").checked; saveShared(); tellApp(); });
tellApp();
$("timer").addEventListener("change", () => setTimer($("timer").value));
$("voice").addEventListener("change", () => { shared.voice = $("voice").value; aiCache.clear(); saveShared(); renderVoices(); });
$("testVoice").addEventListener("click", async () => {
  const line = "Hi. This is how your texts will sound.";
  if (!Keys.worker()) { $("voiceHint").textContent = NO_WORKER; return; }
  stop(); audio.src = SILENT; audio.play().catch(() => {}); $("testVoice").disabled = true; $("voiceHint").textContent = "Loading voice...";
  try { const d = await fetchTTS(line, aiVoice()); audio.src = d.url; audio.playbackRate = shared.rate; await audio.play(); $("voiceHint").textContent = ""; }
  catch (e) { $("voiceHint").textContent = e.message; }
  $("testVoice").disabled = false;
});
$("versionText").textContent = PAGE_TITLE + " " + VERSION;
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
$("keysRow").hidden = !matchMedia("(pointer: fine)").matches;

// Keyboard: Space plays/pauses, arrows move by sentence, Esc goes back.
function onKey(ev) {
  const tag = (ev.target.tagName || "").toLowerCase();
  if (ev.ctrlKey || ev.metaKey || ev.altKey || tag === "input" || tag === "textarea" || tag === "select") return;
  if (ev.key === "Escape" && panelOpen()) { ev.preventDefault(); if (!$("addPanel").hidden) $("addCancel").click(); else closePanel(true); return; }
  // In the Library, Space plays or pauses what's under Now Reading (as in a music app).
  if ($("readPanel").hidden) { if (ev.key === " " && !panelOpen() && $("nowPlay") && !/^(button|a)$/.test(tag)) { ev.preventDefault(); $("nowPlay").click(); } return; }
  if (ev.key === " ") { ev.preventDefault(); if (playing) stop(); else play(); }
  else if (ev.key === "ArrowLeft") { ev.preventDefault(); prev(); }
  else if (ev.key === "ArrowRight") { ev.preventDefault(); next(); }
}
document.addEventListener("keydown", onKey);
// Coming back to the page: carry on if the device stopped the voice meanwhile.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") savePos(true);
  else if (playing) tick();
});
addEventListener("pagehide", () => savePos(true));

addEventListener("online", () => scheduleSync(0));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { scheduleSync(0); if (!$("tab-library").hidden) loadNotionPages(); } });
setInterval(pollSync, 10000);
setSync("");
async function boot() {
  try {
    let d = await DB.get("docs");
    if (!Array.isArray(d)) { try { d = JSON.parse(localStorage.getItem(DOCS)) || []; } catch (e) { d = []; } }
    docs = d.filter((x) => x && x.id && typeof x.text === "string").concat(docs.filter((x) => !d.some((y) => y.id === x.id)));
    const nl = await DB.get("notionList"); if (nl && Array.isArray(nl.pages)) { notionPages = nl.pages; notionListAt = nl.at || 0; }
    booted = true; DB.set("docs", docs).catch(() => {}); localStorage.removeItem(DOCS); localStorage.removeItem("reader-notion");
    // The Library shows now; the saved Notion page texts load together right after (they're only needed to open a page).
    Promise.all((notionPages || []).map((pg) => DB.get("notion:" + pg.id).then((c) => { if (c && !notionCopy[pg.id]) notionCopy[pg.id] = c; }).catch(() => {}))).then(() => renderLibraryIfShown());
  } catch (e) {
    // No IndexedDB (rare, private mode on old browsers): keep using localStorage.
    try { docs = JSON.parse(localStorage.getItem(DOCS)) || []; } catch (x) { docs = []; }
    booted = true; DB.set = (k, v) => { if (k === "docs") localStorage.setItem(DOCS, JSON.stringify(v)); return Promise.resolve(); };
  }
  showTab(prefs.tab);
  scheduleSync(0);
}
boot();
