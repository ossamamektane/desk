// Notes library and sync; loaded after app.js.
"use strict";
// ---------- Sync (GitHub) ----------
// Same as Routine: the library and the settings are saved as data.json (DATA_FILE) on the "data" branch of the
// Desk repository. The way to GitHub and the repository come from keys.js: Keys.api() is GitHub's API through the
// worker, which adds the GitHub token (never on a device or in the code). Newest change wins, per text:
// title/text/deleted (updatedAt) and reading position (posAt) separately, so reading on the phone never undoes an edit on the Mac.
const DATA_BRANCH = "data", DATA_FILE = "apps/" + NOTES.id + "/data.json";
let SYNC_API = "", SYNC_REPO = "", fileURL = "", pollTag = "", workerNow = Keys.worker(), formerDone = false, carried = {};
const syncOn = () => !!(SYNC_API && SYNC_REPO);
// Reads the keys; again when they change in Desk (sync then starts over with them, voices use the new worker).
function useKeys() { SYNC_API = Keys.api(); SYNC_REPO = Keys.repo(); fileURL = "/repos/" + SYNC_REPO + "/contents/" + DATA_FILE; pollTag = ""; formerDone = false; }
useKeys();
Keys.onChange(() => {
  const was = SYNC_API + " " + SYNC_REPO; useKeys();
  if (SYNC_API + " " + SYNC_REPO !== was) { setSync(""); scheduleSync(0); }
  if (Keys.worker() === workerNow) return;
  workerNow = Keys.worker();
  aiCache.clear(); renderVoices(); renderLibraryIfShown();
});
const textB64 = (text) => { const u8 = new TextEncoder().encode(text); let t = ""; for (let i = 0; i < u8.length; i += 32768) t += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(t); };
const b64Text = (t) => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const DOC_KEYS = ["id", "title", "text", "html", "isNote", "importedFrom", "edited", "pos", "posAt", "openedAt", "createdAt", "updatedAt", "deletedAt"];
const pick = (d) => DOC_KEYS.reduce((o, k) => (d[k] !== undefined && (o[k] = d[k]), o), {});
let extraData = {};
const payload = () => ({ ...extraData, app: NOTES.name, version: 1, docs: docs.map(pick).sort((a, b) => (a.id < b.id ? -1 : 1)), shared });
const canonical = (r) => ({ ...Object.fromEntries(Object.entries(r).filter(([k]) => !["app", "version", "docs", "shared"].includes(k))), app: NOTES.name, version: 1, docs: (r.docs || []).map(pick).sort((a, b) => (a.id < b.id ? -1 : 1)), shared: r.shared });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Per-repository last-synced fingerprints. Kept only on this device, never sent to GitHub.
// They let us tell an incoming update from two independent offline edits.
let noteBaselines = {};
const noteValue = (d) => JSON.stringify([d.title || "", d.text || "", d.html == null ? null : d.html, !!d.deletedAt]);
const bases = () => noteBaselines[SYNC_REPO] || (noteBaselines[SYNC_REPO] = {});
function rememberNotes(rows) {
  let changed = false; const base = bases();
  for (const d of rows || []) if (d && d.id && d.isNote && usable(d)) { const value = noteValue(d); if (base[d.id] !== value) { base[d.id] = value; changed = true; } }
  if (changed && booted) DB.set("noteBaselines", noteBaselines).catch(() => {});
}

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
  if (r.status === 404 && b.message === "Not allowed") return "The worker is out of date (Desk > Sync).";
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
  extraData = { ...carried, ...Object.fromEntries(Object.entries(remote).filter(([k]) => !["app", "version", "docs", "shared"].includes(k))) };
  for (const r of remote.docs || []) {
    if (!usable(r)) continue;
    const l = docs.find((d) => d.id === r.id);
    if (!l) { docs.push(pick(r)); changed = true; continue; }
    let takeRemote = (r.updatedAt || 0) > (l.updatedAt || 0);
    if (l.isNote || r.isNote) {
      const local = noteValue(l), incoming = noteValue(r), base = bases()[r.id];
      if (local === incoming) takeRemote = false;
      else if (base && local === base) takeRemote = true;
      else if (base && incoming === base) takeRemote = false;
      else {
        // Both differ from the last shared copy: retain the local work as a separate note.
        if (!l.deletedAt) {
          const n = Date.now(), copy = { ...pick(l), id: uid(), title: (l.title || "Untitled") + " (Copy)", createdAt: n, openedAt: n, updatedAt: n };
          docs.push(copy);
          if (noteEditing && noteEditing.id === l.id && !$("notePanel").hidden) { noteEditing = copy; noteAt = copy.updatedAt; setNoteTitle(copy.title); noteMessage("A separate copy keeps your changes."); }
        }
        takeRemote = true; changed = true;
      }
    }
    if (takeRemote) { for (const k of ["title", "text", "html", "isNote", "importedFrom", "edited", "updatedAt", "deletedAt"]) l[k] = r[k]; changed = true; }
    if ((r.posAt || 0) > (l.posAt || 0)) { l.pos = r.pos; l.posAt = r.posAt; l.openedAt = Math.max(l.openedAt || 0, r.openedAt || 0); changed = true; }
  }
  rememberNotes(remote.docs);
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
// ---------- Former names (NOTES.was) ----------
// GitHub: a file under a former name (an older copy of Notes on another device may still save there) joins the library
// at the first sync after opening, by its times only (joinDocs: it says nothing about this device's last sync, so it
// never undoes a newer edit). Once the library is saved, it's removed with the sha it was read with, so a newer save
// there is never lost (it's read again next time). null: GitHub couldn't be asked (again at the next sync).
const FORMER = NOTES.was.map((w) => ({ file: "apps/" + w.id + "/data.json", name: w.name }));
async function readFormer() {
  const found = [];
  for (const f of FORMER) {
    const got = await gh("GET", "/repos/" + SYNC_REPO + "/contents/" + f.file + "?ref=" + DATA_BRANCH);
    if (got.status === 404) continue;
    if (got.status !== 200 || !got.body || !got.body.sha) return null;
    let old = null; try { old = JSON.parse(b64Text(got.body.content || "")); } catch (e) {}
    if (!old || !Array.isArray(old.docs) || (old.app && old.app !== f.name)) continue; // can't be read: left as it is
    absorb(old); found.push({ file: f.file, sha: got.body.sha });
  }
  return found;
}
function absorb(old) {
  const before = JSON.stringify([docs, shared]);
  docs = joinDocs(docs, old.docs.filter(usable));
  // Any other field it has is kept, but notionList (the list from the old Notion feature): deleted, as the owner asked.
  for (const [k, v] of Object.entries(old)) if (!["app", "version", "docs", "shared", "notionList"].includes(k) && !(k in extraData)) carried[k] = extraData[k] = v;
  if (old.shared && (old.shared.modifiedAt || 0) > (shared.modifiedAt || 0)) { shared = Object.assign({}, shared, old.shared); fixShared(); }
  if (JSON.stringify([docs, shared]) !== before) { DB.set("docs", docs).catch(() => {}); try { localStorage.setItem(SHARED, JSON.stringify(shared)); } catch (e) {} applyRemote(); }
}
async function removeFormer(found) {
  for (const f of found) await gh("DELETE", "/repos/" + SYNC_REPO + "/contents/" + f.file, { message: "Remove " + f.file + " (now in " + DATA_FILE + ")", branch: DATA_BRANCH, sha: f.sha });
  formerDone = true;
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
    const found = formerDone ? [] : await readFormer();
    if (found && !found.length) formerDone = true;
    for (let tries = 0; tries < 5 && !saved; tries++) {
      const got = await gh("GET", fileURL + "?ref=" + DATA_BRANCH);
      let sha = null;
      if (got.status === 404 && (got.body || {}).message === "Not allowed") throw new Error(ghProblem(got));
      const no = got.status === 404 ? await ensureBranch() : null;
      if (no) throw new Error(ghProblem(no));
      if (got.status === 200 && got.body) {
        sha = got.body.sha; pollTag = got.etag || pollTag;
        let remote; try { remote = JSON.parse(b64Text(got.body.content || "")); } catch (e) { remote = null; }
        if (!remote || !Array.isArray(remote.docs)) throw new Error("Couldn't read the saved data. Nothing was overwritten.");
        merge(remote); if (same(payload(), canonical(remote))) { rememberNotes(remote.docs); saved = true; break; }
      } else if (got.status !== 404) throw new Error(ghProblem(got));
      const sent = payload();
      const put = await gh("PUT", fileURL, Object.assign({ message: "Update " + DATA_FILE, branch: DATA_BRANCH, content: textB64(JSON.stringify(sent, null, 1) + "\n") }, sha ? { sha } : {}));
      if (put.status === 200 || put.status === 201) { rememberNotes(sent.docs); saved = true; break; }
      if (put.status === 409 || put.status === 422) { await new Promise((ok) => setTimeout(ok, 300 + Math.random() * 1200)); continue; }
      throw new Error(ghProblem(put));
    }
    if (saved && found && found.length) await removeFormer(found);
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
// Sync is automatic: this only says how it went, in Desk (Sync), which shows Try Again after a problem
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
  const warning = state === "bad" || state === "offline" || state === "off" ? text : "";
  $("noteSync").textContent = warning; $("noteSyncRow").hidden = !warning; fitNote();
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
  const ss = sentences(readingText(d)).length, at = d.pos ? d.pos.s : 0;
  return { state: !at || !ss ? "New" : at >= ss ? "Finished" : Math.max(1, Math.round((at / ss) * 100)) + "%", bar: at && at < ss ? '<br><progress value="' + at + '" max="' + ss + '"></progress>' : "", at };
}
// One row: title link, the small line, the bar.
// The text that's open (Now Reading) is bold in its list too, so you always see where you are.
// A row: the title (black, like Shops' sites) reads it; Edit on the right opens it in the editor popup.
const libraryRow = (key, link, title, small, bar, now) => '<tr><td width="100%"><a href="#" ' + link + '="' + esc(key) + '">' + (now ? "<b>" + esc(title) + "</b>" : esc(title)) + "</a>" + (small ? "<br><small>" + (now ? "Now Reading · " : "") + esc(small) + "</small>" : "") + bar + '</td><td align="right" valign="top"><button type="button" data-edit-doc="' + esc(key) + '" aria-label="Edit ' + esc(title) + '">Edit</button></td></tr>';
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
  const t = doc ? [playing ? "Reading" : at >= n ? "" : "Paused", doc.isNote ? "Note" : "", state].filter(Boolean).join(" · ") : "";
  if ($("nowLine").textContent !== t) $("nowLine").textContent = t;
}
const wordsLine = (words) => words.toLocaleString() + (words === 1 ? " word · " : " words · ") + fmtMin(minutes(words, shared.rate));
// One look (like iOS, the same in Desk and every app): a group is a white table on the gray page, its name
// small on the gray above it (heading), lines between rows; listClose ends it with its line. Padding 8 everywhere.
// The Library is one list: groups one under the other, each with its name above it (and on the right what you
// can do there, like Add above Notes). Two columns: the row, and a button on the right where there is one.
// frame="below" draws the last row's line, so no filler rows; every gap between groups is the name's row (40).
const listOpen = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="below" rules="rows" bordercolor="#c6c6c8">';
const heading = (name, right) => '<tr><td width="100%" bgcolor="#f2f2f7" valign="bottom" height="40"><small>' + esc(name.toUpperCase()) + '</small></td><td bgcolor="#f2f2f7" valign="bottom" align="right" nowrap>' + (right || "") + "</td></tr>";
const listClose = "</table>";
const emptyRow = (text) => text ? '<tr><td colspan="2"><small>' + esc(text) + "</small></td></tr>" : "";
const counted = (name, n) => (n ? name + " (" + n.toLocaleString() + ")" : name);
function renderLibrary() {
  const q = $("librarySearch").value.trim().toLowerCase();
  const list = live().filter((d) => !q || (d.title + "\n" + d.text).toLowerCase().includes(q))
    .sort((a, b) => (b.openedAt || b.createdAt || 0) - (a.openedAt || a.createdAt || 0));
  const rows = (arr) => arr.map((d) => { const pr = progressOf(d); return libraryRow(d.id, "data-open", d.title, wordsLine(wordCount(readingText(d))) + " · " + pr.state, pr.bar, nowDoc() === d); }).join("");
  let h = listOpen + nowSection() + heading(counted(NOTES.name, list.length), '<button type="button" id="addNoteBtn">Add Note</button>');
  h += list.length ? rows(list) : emptyRow(q ? "No matching notes." : "No notes yet.");
  $("libraryBody").innerHTML = h + listClose; showNow();
}
$("librarySearch").addEventListener("input", renderLibrary);
$("libraryBody").addEventListener("click", (ev) => {
  const o = ev.target.closest("[data-open]");
  if (ev.target.id === "addNoteBtn") { openNote(null); return; }
  if (ev.target.closest("[data-resume]")) { ev.preventDefault(); resume(); return; }
  if (ev.target.id === "nowPlay") { $("playBtn").click(); return; }
  const ed = ev.target.closest("[data-edit-doc]");
  if (ed) { const d = findDoc(ed.dataset.editDoc); if (d && d.isNote) openNote(d); else if (d) openAdd(d); return; }
  // Reading is the tap; a note with nothing to read yet opens to write.
  if (o) { ev.preventDefault(); const d = findDoc(o.dataset.open); if (d && d.isNote && !readingText(d).trim()) openNote(d); else openDoc(o.dataset.open); }
});

// ---------- Notes: title and content save automatically ----------
let noteEditing = null, noteAt = 0, noteSeq = 0, noteReady = false;
let noteIsNew = true;
function setNoteTitle(value) { const el = $("noteTitle"); el.textContent = value || "Title"; el.dataset.placeholder = value ? "" : "yes"; noteHeading(value); }
// The popup's top says what it is, like the other apps: New Note, or Edit Note with the note's title under it.
function noteHeading(title) { $("noteHeading").textContent = noteIsNew ? "New Note" : "Edit Note"; $("noteScreenWrap").hidden = !title; screenTitle("noteScreenTitle", title); }
function noteTitleText() { const el = $("noteTitle"); return el.dataset.placeholder ? "" : el.textContent.trim(); }
function fitNote() {
  if ($("notePanel").hidden) return;
  // One sheet that scrolls as a whole (title with the text): the note's frame is as tall as its text, and at
  // least tall enough that the white sheet reaches the bottom (no gray under it).
  const f = $("noteFrame"), doc = f.ownerDocument, view = doc.defaultView, sheet = f.closest("table");
  let below = doc === document ? 8 : 0; // the page's own margin (a popup has none)
  for (let el = sheet.nextElementSibling; el; el = el.nextElementSibling) if (!el.hidden && el.offsetHeight) below += el.offsetHeight + 32;
  const above = sheet.getBoundingClientRect().bottom + view.scrollY - f.offsetHeight;
  const n = f.contentDocument, text = n && n.body ? n.body.scrollHeight + 16 : 0;
  const height = String(Math.max(160, Math.floor(view.innerHeight - above - below), Math.ceil(text)));
  if (f.height !== height) f.height = height;
}
// Typing at the end of a long note: keep the caret on screen (the sheet scrolls, not the note's frame).
function keepCaret(n) {
  const f = $("noteFrame"), view = f.ownerDocument.defaultView, sel = n.getSelection(); if (!sel || !sel.rangeCount) return;
  const node = sel.focusNode, r = sel.getRangeAt(0).getClientRects()[0] || (node && (node.nodeType === 1 ? node : node.parentElement).getBoundingClientRect()); if (!r) return;
  const top = f.getBoundingClientRect().top;
  if (top + r.bottom > view.innerHeight - 16) view.scrollBy(0, top + r.bottom - view.innerHeight + 32);
  else if (top + r.top < 0) view.scrollBy(0, top + r.top - 16);
}
addEventListener("resize", fitNote);
$("noteTitle").addEventListener("focus", () => { if ($("noteTitle").dataset.placeholder) { $("noteTitle").innerHTML = "<br>"; $("noteTitle").dataset.placeholder = ""; } });
$("noteTitle").addEventListener("blur", () => { if (!$("noteTitle").textContent.trim()) setNoteTitle(""); });
$("noteTitle").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); const field = $("noteFrame").contentDocument?.body; if (field) field.focus(); } });
$("noteTitle").addEventListener("paste", e => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain").replace(/[\r\n]+/g, " ")); });
function noteMessage(text) { const el = $("noteSaved"); el.textContent = text; $("noteSavedRow").hidden = !text; fitNote(); }
// Continue plain-text list markers without changing the user's formatting or document model.
// Native lists are left to the browser. An empty item ends the list.
// Keep the browser responsible for line breaks; insert one marker only after its input event.
const noteListCommands = new WeakSet(), noteListPending = new WeakMap();
function continueNoteList(e, n) {
  if (noteListCommands.has(n)) return;
  noteListPending.delete(n);
  const lineBreak = e.inputType === "insertParagraph" || e.inputType === "insertLineBreak" || (e.inputType === "insertText" && e.data === "\n");
  if (!lineBreak || e.isComposing) return;
  const sel = n.getSelection(); if (!sel || sel.rangeCount !== 1 || !sel.isCollapsed) return;
  const caret = sel.getRangeAt(0), start = caret.startContainer;
  let block = start.nodeType === 1 ? start : start.parentElement;
  if (!block || !n.body.contains(block) || block.closest("li")) return;
  block = block.closest("div,p,h1,h2,h3,blockquote") || n.body;
  function words(node) {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeType !== 1 && node.nodeType !== 11) return "";
    if (node.nodeName === "BR") return "\n";
    const content = [...node.childNodes].map(words).join("");
    return /^(DIV|P|H1|H2|H3|BLOCKQUOTE)$/.test(node.nodeName) ? "\n" + content + "\n" : content;
  }
  const pre = n.createRange(); pre.selectNodeContents(block); pre.setEnd(caret.startContainer, caret.startOffset);
  const post = n.createRange(); post.selectNodeContents(block); post.setStart(caret.startContainer, caret.startOffset);
  const before = words(pre.cloneContents()).split("\n").pop().replace(/\u00a0/g, " "), after = words(post.cloneContents()).split("\n")[0].replace(/\u00a0/g, " ");
  const m = before.match(/^([ \t]*)(?:(\d{1,9})([.)])([ \t]+)|([-+*•])([ \t]+))?(\[(?: |x|X)?\]([ \t]+))?(.*)$/);
  if (!m || !(m[2] || m[5] || m[7])) return;
  if (!m[9].trim() && !after.trim() && e.cancelable) {
    // Select just this line's marker, including its indentation, without touching other lines.
    let left = before.length; const texts = [], walker = n.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) { const t = walker.currentNode; if (pre.intersectsNode(t)) texts.push(t); }
    const del = caret.cloneRange();
    for (let i = texts.length - 1; i >= 0 && left; i--) {
      const t = texts[i], end = t === caret.startContainer ? caret.startOffset : t.length;
      const take = Math.min(left, end); if (take) { del.setStart(t, end - take); left -= take; }
    }
    if (left) return;
    e.preventDefault(); sel.removeAllRanges(); sel.addRange(del);
    noteListCommands.add(n);
    try { n.execCommand("delete", false); } finally { noteListCommands.delete(n); }
    saveNote(); return;
  }
  let prefix = m[1];
  if (m[2]) prefix += String(Number(m[2]) + 1).padStart(m[2].length, "0") + m[3] + m[4];
  else if (m[5]) prefix += m[5] + m[6];
  if (m[7]) prefix += "[ ]" + m[8];
  // Let Enter / Shift+Enter produce their own native line break. A command that
  // creates another paragraph from beforeinput can recurse in some WebViews.
  noteListPending.set(n, {type:e.inputType, prefix});
}
function finishNoteList(e, n) {
  if (noteListCommands.has(n)) return;
  const pending = noteListPending.get(n); noteListPending.delete(n);
  if (!pending || e.isComposing || (e.inputType && e.inputType !== pending.type)) return;
  const sel = n.getSelection(); if (!sel || sel.rangeCount !== 1 || !sel.isCollapsed || !n.body.contains(sel.anchorNode)) return;
  noteListCommands.add(n);
  try {
    if (!n.execCommand("insertText", false, pending.prefix)) {
      const r=sel.getRangeAt(0), t=n.createTextNode(pending.prefix); r.deleteContents(); r.insertNode(t); r.setStartAfter(t); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
    }
  } finally { noteListCommands.delete(n); }
  saveNote();
}
function openNote(d) {
  stop(true); noteIsNew = !d; noteEditing = d || null; noteAt = d ? d.updatedAt || 0 : 0; noteReady = false;
  setNoteTitle(d && d.title !== "Untitled" ? d.title : "");
  $("noteRead").disabled = !d || !readingText(d).trim(); $("noteDelete").disabled = !d;
  noteMessage("");
  const f = $("noteFrame"), html = editableHTML(d);
  f.onload = () => {
    const n = f.contentDocument, body = n.body; noteReady = true; fitNote(); body.addEventListener("beforeinput", e => continueNoteList(e, n));
    body.addEventListener("input", e => { finishNoteList(e, n); saveNote(); fitNote(); keepCaret(n); });
    body.addEventListener("paste", (e) => { e.preventDefault(); n.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain")); });
    n.addEventListener("click", (e) => { if (e.target === n.documentElement) { body.focus(); const sel = n.getSelection(), range = n.createRange(); range.selectNodeContents(body); range.collapse(false); sel.removeAllRanges(); sel.addRange(range); } });
    n.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); $("noteBack").click(); } });
    if (d) body.focus(); else $("noteTitle").focus();
    if (!d && noteTitleText()) saveNote();
  };
  f.srcdoc = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">' + FONT() + '</head><body bgcolor="#ffffff" marginwidth="0" leftmargin="0" contenteditable="true" role="textbox" aria-label="Note" aria-multiline="true"><font size="4">' + html + '</font></body></html>';
  openPanel("notePanel");
}
function saveNote() {
  const frame = $("noteFrame"), body = frame.contentDocument && frame.contentDocument.body; if ($("notePanel").hidden) return;
  // The title can be typed before the editor frame finishes loading. Never discard it on a quick exit.
  const html = noteReady && body ? cleanNoteHTML(body.innerHTML) : noteEditing ? editableHTML(noteEditing) : "";
  const text = noteReady && body ? richView(html).text : noteEditing ? noteEditing.text : "";
  const enteredTitle = noteTitleText(), title = enteredTitle || "Untitled";
  if (!noteEditing && !text.trim() && !enteredTitle) return;
  const now = Date.now(); let copied = false;
  if (noteEditing && (noteEditing.deletedAt || (noteEditing.updatedAt || 0) !== noteAt)) { noteEditing = null; copied = true; }
  if (!noteEditing) {
    noteEditing = { id: uid(), title: "Untitled", text: "", isNote: true, pos: { s: 0, c: 0 }, createdAt: now, openedAt: now, updatedAt: 0, posAt: now };
    docs.push(noteEditing);
  }
  const changed = noteEditing.title !== title || noteEditing.text !== text || noteEditing.html !== html;
  if (!changed) return;
  const stamp = Math.max(now, (noteEditing.updatedAt || 0) + 1), textChanged = noteEditing.text !== text || noteEditing.html !== html;
  Object.assign(noteEditing, { title, text, html, isNote: true, updatedAt: stamp, openedAt: now });
  if (textChanged) { noteEditing.pos = { s: 0, c: 0 }; noteEditing.posAt = stamp; } noteAt = stamp;
  $("noteRead").disabled = !text.trim(); $("noteDelete").disabled = false;
  const seq = ++noteSeq; if (copied) noteMessage("A separate copy keeps your changes.");
  DB.set("docs", docs).then(() => { if (seq === noteSeq && $("noteSaved").textContent.startsWith("Couldn't save")) noteMessage(""); }).catch(() => { if (seq === noteSeq) noteMessage("Couldn't save. Check device storage."); });
  scheduleSync();
}
$("noteTitle").addEventListener("input", () => { saveNote(); noteHeading(noteTitleText()); });
$("noteBack").addEventListener("click", () => { saveNote(); if (doc && noteEditing && doc.id === noteEditing.id) forget(); noteEditing = null; noteReady = false; closePanel(); });
$("noteRead").addEventListener("click", () => { saveNote(); if (!noteEditing || !readingText(noteEditing).trim()) return; const id = noteEditing.id; noteEditing = null; noteReady = false; openDoc(id, true); });
$("noteDelete").addEventListener("click", () => { if (!noteEditing || !confirm("Delete this note?")) return; const n = Date.now(); Object.assign(noteEditing, { deletedAt: n, updatedAt: Math.max(n, (noteEditing.updatedAt || 0) + 1), text: "", html: "", title: "" }); saveDocs(); noteEditing = null; noteReady = false; forget(); closePanel(); });

// ---------- Add / Edit ----------
let editing = null, editingNote = false, editAt = 0, initialTitle = "", initialText = "";
function openAdd(d, asNote) {
  editing = d || null; editingNote = d ? !!d.isNote : !!asNote; editAt = d ? d.updatedAt || 0 : 0;
  initialTitle = d ? d.title : ""; initialText = d ? d.text : "";
  $("addTitle").textContent = (d ? "Edit " : "New ") + (editingNote ? "Note" : "Text");
  $("addSave").textContent = d ? "Save" : "Add";
  $("docTitle").value = d ? d.title : ""; $("docText").value = d ? d.text : "";
  $("deleteRow").hidden = !d;
  updateCount(); openPanel("addPanel");
}
function updateCount() {
  const t = $("docText").value, w = wordCount(editingNote ? noteView(t).text : t);
  $("addCount").textContent = w ? w.toLocaleString() + " words · about " + fmtMin(minutes(w, shared.rate)) : editingNote ? "Use the buttons or type Markdown." : "Plain text, Markdown, web pages and subtitles.";
  $("addSave").disabled = !t.trim();
}
const firstLine = (t) => { const l = t.trim().split("\n")[0].trim(); return l.length > 60 ? l.slice(0, 57).replace(/\s+\S*$/, "") + "..." : l; };
addEventListener("beforeunload", (e) => { if (!$("addPanel").hidden && ($("docTitle").value !== initialTitle || $("docText").value !== initialText)) { e.preventDefault(); e.returnValue = ""; } });
$("docText").addEventListener("input", updateCount);
$("addForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const text = $("docText").value.replace(/\r\n?/g, "\n").trim(); if (!text) return;
  const title = $("docTitle").value.trim() || firstLine(editingNote ? noteView(text).text : text);
  const n = Date.now();
  if (editing && (editing.deletedAt || (editing.updatedAt || 0) !== editAt)) { alert("This item changed on another device while you were editing. Copy your changes before closing, then reopen it."); return; }
  if (editing) { const changed = editing.text !== text; editing.title = title; editing.text = text; editing.updatedAt = n; if (changed) { editing.pos = { s: 0, c: 0 }; editing.posAt = n; } editing.openedAt = n; }
  else docs.push({ id: uid(), title, text, isNote: editingNote, pos: { s: 0, c: 0 }, createdAt: n, openedAt: n, updatedAt: n, posAt: n });
  const back = editing && doc && doc.id === editing.id ? editing.id : null;
  saveDocs(); editing = null; closePanel();
  if (back) openDoc(back, true);
});
$("addCancel").addEventListener("click", () => { if (($("docTitle").value !== initialTitle || $("docText").value !== initialText) && !confirm("Discard your unsaved changes?")) return; const back = editing && doc && doc.id === editing.id ? editing.id : null; editing = null; closePanel(); if (back) openDoc(back); });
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
const TABS = ["library", "settings"], PANELS = ["addPanel", "readPanel", "notePanel"];
const panelOpen = () => PANELS.some((p) => !$(p).hidden);
function openPanel(id) {
  // Adding, writing and reading are all popups, like every app's editors; going from one to another (Read,
  // Edit) stays in the same popup. Without popups, each takes the whole screen.
  const popup = DeskModal.supported;
  if (!popup) { DeskModal.close(); document.querySelector("header").hidden = true; for (const t of TABS) $("tab-" + t).hidden = true; }
  for (const p of PANELS) $(p).hidden = p !== id;
  if (popup) DeskModal.open($(id)); else window.scrollTo(0, 0);
}
// Back to the Library (keep): the text stays open behind it, still playing, like Apple Books and Podcasts;
// the Library shows it on top (Now Reading). forget() closes it for good.
function forget() { stop(true); doc = null; fdoc = null; statusText = ""; $("textFrame").srcdoc = ""; }
function resume() { openPanel("readPanel"); fitFrame(); if (cur.s < sents.length) scrollTo(cur.s, true); }
function closePanel(keep) {
  DeskModal.close();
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
  if (name === "library") { renderLibrary(); } else renderVoices();
}
// Without ../../look.js (a page opened alone): the current tab just bold.
const plainTab = (a, on, label, href) => { if (on) { const b = document.createElement("b"); b.textContent = label; a.replaceChildren(b); a.removeAttribute("href"); a.setAttribute("aria-current", "page"); } else { a.textContent = label; a.href = href; a.removeAttribute("aria-current"); } };
function markTab(a, on, label) {
  (window.DeskTab || plainTab)(a, on, label, "#" + a.dataset.tab);
}
for (const a of document.querySelectorAll("[data-tab]")) a.addEventListener("click", (e) => { e.preventDefault(); showTab(a.dataset.tab); });
$("backBtn").addEventListener("click", (e) => { e.preventDefault(); closePanel(true); });
$("editBtn").addEventListener("click", () => { stop(true); if (doc && doc.isNote) openNote(doc); else openAdd(doc); });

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
  if (ev.target.closest && ev.target.closest("a")) return; // links open normally
  const sel = fdoc.getSelection();
  if (sel && !sel.isCollapsed && sel.toString() !== ourSelection) return;
  let node = null, off = 0;
  if (fdoc.caretRangeFromPoint) { const r = fdoc.caretRangeFromPoint(ev.clientX, ev.clientY); if (r) { node = r.startContainer; off = r.startOffset; } }
  else if (fdoc.caretPositionFromPoint) { const p = fdoc.caretPositionFromPoint(ev.clientX, ev.clientY); if (p) { node = p.offsetNode; off = p.offset; } }
  const span = node && (node.nodeType === 3 ? node.parentElement : node).closest("[data-s]"); if (!span) return;
  const before = fdoc.createRange(); before.setStart(span, 0); before.setEnd(node, off);
  const s = +span.dataset.s; jump(s, wordStart(sents[s].text, before.toString().length));
}

$("rate").innerHTML = RATES.map((r) => '<option value="' + r + '">' + r + "×</option>").join("");
$("rate").value = String(shared.rate);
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

$("keysRow").hidden = !matchMedia("(pointer: fine)").matches;

// Keyboard: Space plays/pauses, arrows move by sentence, Esc goes back.
function onKey(ev) {
  const tag = (ev.target.tagName || "").toLowerCase();
  if (ev.ctrlKey || ev.metaKey || ev.altKey || tag === "input" || tag === "textarea" || tag === "select") return;
  if (ev.key === "Escape" && panelOpen()) { ev.preventDefault(); if (!$("addPanel").hidden) $("addCancel").click(); else if (!$("notePanel").hidden) $("noteBack").click(); else closePanel(true); return; }
  // In the Library, Space plays or pauses what's under Now Reading (as in a music app).
  if ($("readPanel").hidden) { if (ev.key === " " && !panelOpen() && $("nowPlay") && !/^(button|a)$/.test(tag)) { ev.preventDefault(); $("nowPlay").click(); } return; }
  if (ev.key === " ") { ev.preventDefault(); if (playing) stop(); else play(); }
  else if (ev.key === "ArrowLeft") { ev.preventDefault(); prev(); }
  else if (ev.key === "ArrowRight") { ev.preventDefault(); next(); }
}
DeskModal.listen("keydown", onKey);
// Coming back to the page: carry on if the device stopped the voice meanwhile.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") savePos(true);
  else if (playing) tick();
});
addEventListener("pagehide", () => savePos(true));

addEventListener("online", () => scheduleSync(0));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") scheduleSync(0); });
setInterval(pollSync, 10000);
setSync("");
// This device's library under a former id (its database) becomes the library, or joins it, then it goes. One that
// can't be read is left as it is (tried again next time). Its saved voices (ID-voice) only save time: Desk removes them.
function openFormer(name) {
  return new Promise((ok) => {
    let r; try { r = indexedDB.open(name); } catch (e) { ok(null); return; }
    r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) {} }; // not there: none is made
    r.onsuccess = () => ok(r.result); r.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); ok(null); }; r.onblocked = () => ok(null);
  });
}
async function moveFormer() {
  for (const w of NOTES.was) {
    const old = await openFormer(w.id);
    if (old) try {
      const read = (k) => new Promise((ok, no) => { const t = old.transaction("kv", "readonly"), q = t.objectStore("kv").get(k); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
      const has = old.objectStoreNames.contains("kv"), was = has ? await read("docs") : null, bases = has ? await read("noteBaselines") : null;
      if (Array.isArray(was)) { const now = await DB.get("docs"); await DB.set("docs", Array.isArray(now) ? joinDocs(now, was) : was); }
      if (bases && typeof bases === "object") await DB.set("noteBaselines", Object.assign({}, bases, await DB.get("noteBaselines") || {}));
      old.close(); indexedDB.deleteDatabase(w.id);
    } catch (e) { try { old.close(); } catch (x) {} }
  }
}
async function boot() {
  try {
    await moveFormer();
    let d = await DB.get("docs");
    if (!Array.isArray(d)) { try { d = JSON.parse(localStorage.getItem(DOCS)) || []; } catch (e) { d = []; } }
    docs = d.filter(usable).concat(docs.filter((x) => !d.some((y) => y.id === x.id)));
    noteBaselines = await DB.get("noteBaselines") || {};
    booted = true; DB.set("docs", docs).catch(() => {}); localStorage.removeItem(DOCS);
  } catch (e) {
    // No IndexedDB (rare, private mode on old browsers): keep using localStorage.
    try { docs = (JSON.parse(localStorage.getItem(DOCS)) || []).filter(usable); } catch (x) { docs = []; }
    booted = true; DB.set = (k, v) => { if (k === "docs") localStorage.setItem(DOCS, JSON.stringify(v)); return Promise.resolve(); };
  }
  showTab(prefs.tab);
  scheduleSync(0);
}
boot();

// Return to Library on leaving. A text being read keeps playing; a note saves on return.
window.deskReset = () => {
  if (!$("notePanel").hidden) $("noteBack").click();
  else if (!$("addPanel").hidden) $("addCancel").click();
  else if (!$("readPanel").hidden) closePanel(true);
  $("librarySearch").value = "";
  showTab("library"); window.scrollTo(0, 0);
};
