"use strict";
// Routine: sync, events and startup. See app.js for the required script order.
// ---------- Import and sync ----------
// Merges a backup file into this browser. Same item in both: the newer modifiedAt wins. Returns a short result text.
// Merges another copy of the data (the synced copy) into this one. Doesn't save.
// - Tasks and bills: the most recently changed version wins (modifiedAt). Check-offs are combined, so
//   marking something done on one device and editing it on another (both offline) keeps both;
//   undone check-offs (logGone) stay undone. Deleted stays deleted.
// - Wake-up times: each day on its own, the most recently changed wins.
// - Settings: the most recently changed wins.
// Returns how many were added and updated, and whether anything here changed.
function mergeData(d) {
  let added = 0, updated = 0, changed = false;
  for (const raw of d.items) {
    const it = fixItem(raw), i = db.items.findIndex((x) => x.id === it.id);
    if (i < 0) { db.items.push(it); added++; continue; }
    const mine = db.items[i], merged = mergeItem(mine, it);
    if (sameText({ items: [merged] }) !== sameText({ items: [mine] })) { db.items[i] = merged; updated++; }
  }
  const oldest = addDays(dayOf(Date.now()), -30);
  if (d.wakeStamps) {
    for (const [k, t] of Object.entries(d.wakeStamps)) {
      const mineT = db.wakeStamps[k] || 0, v0 = d.wakes ? d.wakes[k] : undefined;
      // Newer wins; with the same time, a time that's set wins over one that's missing (so all devices agree).
      if (k < oldest || !(t > mineT || (t === mineT && db.wakes[k] == null && v0 != null))) continue;
      db.wakeStamps[k] = t;
      const v = d.wakes ? d.wakes[k] : undefined;
      if (db.wakes[k] !== v) { if (v == null) delete db.wakes[k]; else db.wakes[k] = v; changed = true; }
    }
    if ((d.wakesModifiedAt || 0) > db.wakesModifiedAt) db.wakesModifiedAt = d.wakesModifiedAt;
  } else if (d.wakes && (d.wakesModifiedAt || 0) > db.wakesModifiedAt) {
    // Files from before per-day stamps: the whole set, newest wins.
    db.wakes = d.wakes; db.wakesModifiedAt = d.wakesModifiedAt; changed = true;
  }
  wakesSaved = clone(db.wakes);
  if (d.settings && typeof d.settings === "object") { const m = mergeSettings(db.settings, d.settings); if (JSON.stringify(m) !== JSON.stringify(db.settings)) { db.settings = m; changed = true; } }
  if (d.activity && mergeActivity(d.activity)) changed = true;
  // The sleep question and its answers from another device, when newer (app.js sharedSleep).
  const z = d.sleep;
  if (z && typeof z === "object" && +z.at > (sleepLog.sharedAt || 0)) {
    const q = z.question, num = (v) => (Number.isFinite(+v) && v != null ? +v : null);
    if (!(sleepLog.question && sleepLog.question.first)) sleepLog.question = q && Number.isFinite(+q.from) ? { from: +q.from, auto: !!q.auto, to: num(q.to) } : null;
    sleepLog.stillUpAt = num(z.stillUpAt); sleepLog.dismissedAt = num(z.dismissedAt); sleepLog.quietUntil = num(z.quietUntil);
    sleepLog.sharedAt = +z.at; sleepShared = JSON.stringify(sharedSleep()); saveSleep(); changed = true;
  }
  // A wake-up synced from another device answers the first question; later questions need a newer wake-up.
  if (sleepLog.question && lastWakeDate() != null && (sleepLog.question.first || lastWakeDate() > sleepLog.question.from)) { if (sleepLog.question.first) sleepLog.wakeConfirmed = true; sleepLog.question = null; saveSleep(); changed = true; }
  stampFloor = Math.max(stampFloor, newestStamp(d));
  return { added, updated, changed: changed || added + updated > 0 };
}
// Settings merge one by one: each has its own time (settings.stamps), the newer of each wins. A device that hasn't
// synced yet changing one never turns the others back to their defaults everywhere (a whole settings object, newest
// wins, did). A default nobody set has no time; a file from before stamps gives each setting its modifiedAt.
function settingStamps(s) { return !s ? {} : s.stamps && typeof s.stamps === "object" ? Object.assign({}, s.stamps) : Object.fromEntries(Object.keys(s).filter((k) => k !== "modifiedAt" && k !== "stamps").map((k) => [k, +s.modifiedAt || 0])); }
function mergeSettings(mine, theirs) {
  const sm = settingStamps(mine), st = settingStamps(theirs), out = {}, stamps = {};
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    if (k === "modifiedAt" || k === "stamps") continue;
    const a = sm[k] || 0, b = st[k] || 0, useTheirs = k in theirs && (!(k in mine) || b > a || (b === a && JSON.stringify(theirs[k]) > JSON.stringify(mine[k])));
    out[k] = useTheirs ? theirs[k] : mine[k]; const t = Math.max(a, b); if (t) stamps[k] = t;
  }
  out.modifiedAt = Math.max(+mine.modifiedAt || 0, +theirs.modifiedAt || 0); if (mine.stamps || theirs.stamps) out.stamps = stamps;
  return out;
}
// One task or bill from two devices: the newer version, plus check-offs only the other one has.
function mergeItem(mine, theirs) {
  // Same change time but different contents (for example history trimmed on one device): every device
  // picks the same one, so they all end up identical.
  const tie = theirs.modifiedAt === mine.modifiedAt && sameText({ items: [theirs] }) > sameText({ items: [mine] });
  const newer = theirs.modifiedAt > mine.modifiedAt || tie ? theirs : mine, older = newer === mine ? theirs : mine;
  const out = clone(newer);
  const gone = new Map();
  // The newer copy's order first, then what only the older one has: merging A into B and B into A give
  // exactly the same data, and merging the same data changes nothing.
  for (const g of [...(newer.logGone || []), ...(older.logGone || [])]) if (!gone.has(g.id) || gone.get(g.id).at < g.at) gone.set(g.id, g);
  out.logGone = [...gone.values()];
  const byID = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const have = new Set(out.log.map((e) => e.id));
  const extra = older.log.filter((e) => !have.has(e.id) && !gone.has(e.id) && out.deletedAt == null);
  const kept = out.log.filter((e) => !gone.has(e.id));
  if (extra.length || kept.length < out.log.length) out.log = kept.concat(extra).sort((a, b) => a.at - b.at || byID(a, b));
  // Steps checked on either device: the same way (undone ones stay undone).
  const haveSteps = new Set((out.stepLog || []).map((e) => e.id));
  const extraSteps = (older.stepLog || []).filter((e) => !haveSteps.has(e.id) && !gone.has(e.id) && out.deletedAt == null);
  const keptSteps = (out.stepLog || []).filter((e) => !gone.has(e.id));
  if (extraSteps.length || keptSteps.length < (out.stepLog || []).length) out.stepLog = keptSteps.concat(extraSteps).sort((a, b) => a.at - b.at || byID(a, b));
  // "After completion" tasks move their next date when checked off; keep the later one.
  const ns = out.schedule, os = older.schedule;
  if (extra.length && ns.kind === "afterDone" && os.kind === "afterDone" && os.nextDue && (!ns.nextDue || os.nextDue > ns.nextDue)) { ns.nextDue = os.nextDue; ns.nextDueTime = os.nextDueTime; }
  return out;
}

// ---------- Sync (GitHub, through the worker) ----------
// Open Routine on any device and your tasks, bills and settings are there. They're saved as data.json in the
// Desk repository (DATA_FILE), on the "data" branch, so saving never rebuilds the site.
// The way to GitHub and the repository come from keys.js: Keys.api() is GitHub's API through Desk's worker,
// which adds the GitHub token (it's never on a device or in the code; Desk > Sync). Without a worker, sync is off.
// Each sync: download data.json, merge (newest change wins, see mergeData), upload if this device has
// anything newer. Uploads send the file's last version (sha); if another device saved first, GitHub
// refuses (409) and we merge again. Every save is a commit, so the branch keeps the full history.
const DATA_BRANCH = "data", DATA_FILE = "apps/" + ID + "/data.json"; // each app keeps its data in its own folder
let SYNC_API = "", SYNC_REPO = "", fileURL = "", pollTag = "", syncState = "";
const syncOn = () => !!(SYNC_API && SYNC_REPO);
// Reads the keys; again when they change in Desk (sync then starts over with them).
function useKeys() { SYNC_API = Keys.api(); SYNC_REPO = Keys.repo(); fileURL = "/repos/" + SYNC_REPO + "/contents/" + DATA_FILE; pollTag = ""; syncState = ""; }
useKeys();
Keys.onChange(() => { useKeys(); renderSync(); scheduleSync(0); });
// UTF-8 text <-> base64 (GitHub sends file contents as base64).
const textB64 = (text) => { const u8 = new TextEncoder().encode(text); let t = ""; for (let i = 0; i < u8.length; i += 32768) t += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(t); };
const b64Text = (t) => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g, "")), (c) => c.charCodeAt(0)));
// The part of the data that syncs: the same shape as an export.
const syncPayload = () => ({ app: Keys.app.name, version: 5, items: db.items, wakes: db.wakes, wakeStamps: db.wakeStamps, wakesModifiedAt: db.wakesModifiedAt, settings: db.settings, activity: activityToSync(), sleep: Object.assign({ at: sleepLog.sharedAt || 0 }, sharedSleep()) });
// When you used Routine on any device (last 4 days, to the minute): spans of use { start, end }.
let activitySent = "";
// Sends when you used Routine if that changed since the last save (on leaving Routine and every 15 minutes).
function syncActivity() { if (syncOn() && JSON.stringify(activityToSync()) !== activitySent) scheduleSync(0); }
setInterval(syncActivity, 15 * 60e3);
function activityToSync() {
  const from = Date.now() - 4 * 864e5, min = (t) => Math.floor(t / 60e3) * 60e3;
  return sleepLog.spans.filter((x) => x.end >= from).map((x) => ({ start: min(x.start), end: min(x.end) }));
}
// Joins another device's spans of use with this one's. Returns true if anything was added.
function mergeActivity(list) {
  if (!Array.isArray(list) || !list.length) return false;
  const before = JSON.stringify(activityToSync()), from = Date.now() - 4 * 864e5, limit = Date.now() + 600e3;
  const all = sleepLog.spans.concat(list.filter((x) => x && x.start <= x.end && x.end >= from && x.start <= limit).map((x) => ({ start: +x.start, end: +x.end })))
    .sort((a, b) => a.start - b.start), out = [];
  for (const x of all) { const last = out[out.length - 1]; if (last && x.start <= last.end + 60e3) last.end = Math.max(last.end, x.end); else out.push({ start: x.start, end: x.end }); }
  sleepLog.spans = out.slice(-300);
  if (JSON.stringify(activityToSync()) === before) return false;
  // A "Did you sleep?" guessed from a quiet stretch you weren't quiet in (you used another device): asked again only if still right.
  const q = sleepLog.question;
  if (q && q.auto && list.some((x) => x && x.end > q.from + 60e3 && x.start < (q.to || Date.now()))) {
    // Looked at again with every device's use: a shorter quiet stretch that is still a sleep stays asked, else none.
    const f = SleepAI.find(sleepLog, q.to || Date.now(), upTime(), 0, []);
    sleepLog.question = f ? { from: f.from, auto: true, to: f.to } : null;
  }
  saveSleep();
  return true;
}
// JSON with keys in a fixed order and items sorted by ID, so two equal copies compare equal.
function sameText(o) {
  const norm = (v) => Array.isArray(v) ? v.map(norm) : v && typeof v === "object" ? Object.keys(v).sort().reduce((a, k) => (a[k] = norm(v[k]), a), {}) : v;
  // Wake-up times older than 30 days are dropped on each device anyway, so they're left out of the comparison.
  const oldest = addDays(dayOf(Date.now()), -30), recent = (m) => Object.fromEntries(Object.entries(m || {}).filter(([k]) => k >= oldest));
  const c = norm({ items: o.items || [], wakes: recent(o.wakes), wakeStamps: recent(o.wakeStamps), settings: o.settings || {}, activity: o.activity || [], sleep: o.sleep || null });
  c.items = [...c.items].sort((a, b) => (a.id < b.id ? -1 : 1));
  return JSON.stringify(c);
}
// Calls the GitHub API (through the worker). Returns { status, body, limited }.
async function gh(method, path, body) {
  let r;
  try {
    r = await fetch(SYNC_API + path, { method, cache: "no-store", headers: Object.assign({ Accept: "application/vnd.github+json" }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
  } catch (e) { return { status: 0, body: null }; }
  let b = null; try { b = await r.json(); } catch (e) {}
  return { status: r.status, body: b, limited: r.headers.get("x-ratelimit-remaining") === "0" };
}
// Turns an answer into a reason for the status line. The worker answers some itself: 401 { token: "missing" } (no
// GitHub token in it), 403 { token: "private" }, and a worker older than sync says 404 "Not allowed".
function ghReason(r) {
  const b = r.body || {};
  if (r.status === 0) return navigator.onLine ? "worker" : "offline";
  if (r.status === 401) return b.token === "missing" ? "notoken" : "token";
  if (r.status === 404 && b.message === "Not allowed") return "old";
  if (r.status === 403 && b.token === "private") return "private";
  return r.limited ? "busy" : r.status === 403 || r.status === 404 ? "access" : "server";
}
// Makes the "data" branch the first time (from the repository's main branch).
async function ensureBranch() {
  if ((await gh("GET", "/repos/" + SYNC_REPO + "/branches/" + DATA_BRANCH)).status === 200) return;
  const info = await gh("GET", "/repos/" + SYNC_REPO);
  if (info.status !== 200 || !info.body) throw new Error(ghReason(info));
  const main = await gh("GET", "/repos/" + SYNC_REPO + "/git/ref/heads/" + info.body.default_branch);
  if (main.status !== 200 || !main.body) throw new Error(ghReason(main));
  const made = await gh("POST", "/repos/" + SYNC_REPO + "/git/refs", { ref: "refs/heads/" + DATA_BRANCH, sha: main.body.object.sha });
  if (made.status !== 201 && made.status !== 422) throw new Error(ghReason(made));
}
// syncDirty: there are changes here that GitHub doesn't have yet (saved with the data, so it survives closing).
let syncBusy = false, syncAgain = false, syncTimer = 0, syncMerging = false;
// Syncs a few seconds after a change, so quick changes are saved together in one commit.
function scheduleSync(ms) { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms == null ? 300 : ms); }
// Every 5 seconds while showing: asks GitHub whether data.json changed. Unchanged answers (304) are tiny and don't
// use up the GitHub limit; a change starts a full sync, so check-offs from another device show up within seconds.
// Hidden (the Mac, iPhone and Android apps keep Routine running for its reminders): once a minute, which keeps
// every device together well inside the worker's free 100,000 requests a day.
let pollBusy = false, lastPoll = 0;
async function pollSync() {
  if (reloadWhenIdle) reloadIfIdle();
  if (!syncOn() || pollBusy || syncBusy || !navigator.onLine) return;
  if (document.visibilityState !== "visible" && Date.now() - lastPoll < 60e3) return;
  pollBusy = true; lastPoll = Date.now();
  try {
    const r = await fetch(SYNC_API + fileURL + "?ref=" + DATA_BRANCH, { cache: "no-store", headers: Object.assign({ Accept: "application/vnd.github+json" }, pollTag ? { "If-None-Match": pollTag } : {}) });
    if (r.status === 200) { const tag = r.headers.get("etag") || ""; if (!tag || tag !== pollTag) { pollTag = tag; syncNow(); } }
  } catch (e) {} finally { pollBusy = false; }
}
// One sync with GitHub.
async function syncNow() {
  if (!syncOn()) { renderSync(); return; }
  if (syncBusy) { syncAgain = true; return; }
  if (!navigator.onLine) { setSyncState("offline"); return; }
  syncBusy = true;
  setSyncState("syncing");
  try {
    let saved = false;
    for (let tries = 0; tries < 5 && !saved; tries++) {
      const got = await gh("GET", fileURL + "?ref=" + DATA_BRANCH);
      let sha = null;
      if (got.status === 200 && got.body) {
        sha = got.body.sha;
        let remote;
        try { remote = JSON.parse(b64Text(got.body.content || "")); } catch (e) { throw new Error("file"); }
        if (!remote || !Array.isArray(remote.items)) throw new Error("file");
        if (mergeData(remote).changed) { syncMerging = true; commit(); syncMerging = false; }
        if (sameText(remote) === sameText(syncPayload())) { saved = true; break; }
      } else if (got.status === 404) await ensureBranch();
      else throw new Error(ghReason(got));
      const put = await gh("PUT", fileURL, Object.assign({ message: "Update " + DATA_FILE, branch: DATA_BRANCH, content: textB64(JSON.stringify(syncPayload(), null, 1) + "\n") }, sha ? { sha } : {}));
      if (put.status === 200 || put.status === 201) { saved = true; break; }
      if (put.status === 409 || put.status === 422) { await new Promise((ok) => setTimeout(ok, 300 + Math.random() * 1200)); continue; } // someone saved first: merge again
      throw new Error(ghReason(put));
    }
    if (!saved) throw new Error("server");
    prefs.syncAt = Date.now(); prefs.syncDirty = false; activitySent = JSON.stringify(activityToSync());
    setSyncState("ok");
  } catch (e) {
    setSyncState(SYNC_PROBLEMS[e.message] ? e.message : "server");
  } finally {
    syncBusy = false;
    if (syncAgain) { syncAgain = false; scheduleSync(500); }
  }
}
// What each problem says (in Desk > Sync).
const SYNC_PROBLEMS = {
  offline: () => "Offline. Changes will sync when you're back online.",
  worker: () => "Couldn't reach the worker. Trying again later.",
  old: () => "The worker is out of date (Desk > Sync).",
  notoken: () => "The worker has no GitHub token.",
  token: () => "The worker's GitHub token is wrong or has expired.",
  access: () => "The worker's GitHub token can't save to " + SYNC_REPO + ".",
  private: () => SYNC_REPO + " is private. The worker syncs public repositories only.",
  busy: () => "GitHub is busy. Trying again later.",
  file: () => DATA_FILE + " on GitHub couldn't be read.",
  server: () => "Couldn't reach GitHub. Trying again later."
};
// Remembers and shows the sync status.
function setSyncState(state) { syncState = state; if (state === "ok") savePrefs(); renderSync(); }
// "Synced 5 min ago" and the like.
function syncStatusText() {
  if (!SYNC_API) return "Off: no worker.";
  if (!SYNC_REPO) return "Waiting for the repository.";
  const ago = (t) => { const m = Math.floor((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? m + " min ago" : dayOf(t) === dayOf(Date.now()) ? "at " + Format.timeMs(t) : Format.day(dayOf(t)); };
  if (syncState === "syncing") return "Syncing...";
  if (SYNC_PROBLEMS[syncState]) return SYNC_PROBLEMS[syncState]();
  return prefs.syncAt ? "Synced " + ago(prefs.syncAt) + "." : "Not synced yet.";
}
// ok, syncing, off, offline or bad (a problem the user may need to fix).
function syncStateName() { return !syncOn() ? "off" : syncState === "syncing" || syncState === "offline" ? syncState : SYNC_PROBLEMS[syncState] ? "bad" : "ok"; }
// The status goes to Desk (Sync), which shows it with Try Again after a problem.
// Try Again there sends { shell: "sync-now" } back.
function renderSync() {
  if (window.parent === window) return;
  try { window.parent.postMessage({ shell: "sync", state: syncStateName(), text: syncStatusText() }, "*"); } catch (e) {}
}
setInterval(renderSync, 60e3); // "Synced 2 min ago" stays true
addEventListener("message", (e) => { if (e.source === window.parent && e.source !== window && e.data && e.data.shell === "sync-now") syncNow(); });
addEventListener("message", (e) => { if (e.source === window.parent && e.source !== window && e.data && e.data.shell === "back") welcomeBack(); });

// ---------- Events ----------
function onAction(sel) {
  const v = sel.value;
  const e = rowMap[sel.dataset.act];
  if (!e || !v) return;
  const item = findItem(e.itemID);
  if (!item) return;
  if (v === "edit") openEditor(item, false, I.hasCost(item));
  else if (v === "doneAt") openAt({ kind: "done", e }, (e.isBill ? "Paid" : "Done") + " At", supposedAt(e));
  else if (v === "changeAt") openAt({ kind: "change", e }, "Change Time", e.at);
  else if (v === "pause") setPausedItem(e.itemID, true);
}
// Done At starts at when it was supposed to be done, date and time: its time on its day (days ago, for one that's
// days late), or the last minute of its day for one with no time (now, if that's today). Never later than now; you change it.
function supposedAt(e) {
  const n = Date.now(), at = e.minute != null ? dDate(e.day, e.minute) : e.day === clockNow().day ? n : dEnd(e.day) - 60e3;
  return Math.min(at, n);
}
// Runs a More button from a Tasks or Bills row.
function onItemMenu(sel) {
  const v = sel.value;
  const item = findItem(sel.dataset.item);
  if (!item || !v) return;
  if (v === "edit") openEditor(item, false, I.hasCost(item));
  else if (v === "duplicate") {
    const c = clone(item);
    Object.assign(c, { id: uid(), log: [], logGone: [], snoozes: [], paused: false, pauses: [], deletedAt: null, createdAt: Date.now(), trackFrom: clockNow().day });
    openEditor(c, true, I.hasCost(c));
  } else if (v === "pause") setPausedItem(item.id, !item.paused);
  else if (v === "undoPay") { const l = I.lastDone(item); if (l) undo(item.id, l.id); }
  else if (v === "delete") DeskLook.confirm("Delete “" + I.title(item) + "”?\n" + (I.hasCost(item) ? "This bill" : "This task") + " and its history will be deleted.", () => deleteItem(item.id));
}
DeskModal.listen("change", (ev) => {
  const t = ev.target;
  if ($("editor").contains(t)) { if (t.dataset.f !== "title" && t.dataset.f !== "notes" && t.dataset.f !== "step" && t.dataset.f !== "amount") editorChange(t); return; }
  if (t.dataset.step != null) { const e = rowMap[t.dataset.step]; if (!e || !findItem(e.itemID)) render(); else if (e.state === "done") { if (!t.checked) uncheckDoneStep(e, +t.value); else render(); } else checkStep(e.itemID, e.day, e.slot, +t.value, t.checked); return; }
  if (t.dataset.check != null) {
    const e = rowMap[t.dataset.check];
    // Every tap ends with the list drawn again, so a box never stays checked or unchecked by itself.
    if (!e || !findItem(e.itemID)) { render(); return; }
    // The box has already shown its new state for a moment (look.js holds every box's change), so the row moving
    // (to Done, or back) doesn't hide it.
    if (isFinishedEntry(e)) undoRow(e);
    else if (canComplete(e)) { complete(e.itemID, e.day, e.slot, false); if (window.parent !== window) try { window.parent.postMessage({ shell: "active" }, "*"); } catch (x) {} } // you're up and on your phone
    else render();
  }
});
// Enter in a step goes to the next one, or adds one after the last (it never saves the task half typed).
DeskModal.listen("keydown", (ev) => {
  const t = ev.target;
  if (ev.key !== "Enter" || !t.dataset || t.dataset.f !== "step") return;
  ev.preventDefault();
  const next = $("editorBody").querySelector('[data-f="step"][data-k="' + (+t.dataset.k + 1) + '"]');
  if (next) next.focus(); else if (t.value.trim()) $("editorBody").querySelector('[data-e="addStep"]')?.click();
});
DeskModal.listen("input", (ev) => {
  const t = ev.target, f = t.dataset && t.dataset.f;
  if (!$("editor").contains(t)) return;
  if (f === "title") editor.draft.title = t.value;
  else if (f === "notes") editor.draft.notes = t.value;
  else if (f === "step") { editor.draft.steps = (editor.draft.steps || []).slice(); editor.draft.steps[+t.dataset.k] = t.value; }
  else if (f === "amount") { editor.amountText = t.value; t.setCustomValidity(amountProblem()); }
  else if (f === "every" || f === "goalCount") {
    const v = Math.round(+t.value), s = editor.draft.schedule;
    if (!(v >= 1)) return;
    if (f === "every") { s.every = Math.min(v, +t.max || 999); $("everyUnit").textContent = unitName(s); }
    else { s.goalCount = Math.min(v, 99); $("goalUnit").textContent = goalWord(s); }
    $("sumLine").innerHTML = sumHTML();
    const save = $("saveBtn"); if (save) save.disabled = !canSave();
    return;
  }
  else return;
  const b = $("saveBtn"); if (b) b.disabled = !canSave();
});
DeskModal.listen("click", (ev) => {
  const t = ev.target.closest("button");
  if (!t) return;
  const act = t.dataset.do, e = t.dataset.e;
  if (t.dataset.more != null) { showMenu(t.getAttribute("aria-expanded") === "true" ? null : t.dataset.more); return; }
  if (t.dataset.act != null || t.dataset.item != null) { showMenu(null); t.dataset.act != null ? onAction(t) : onItemMenu(t); return; }
  if (act === "wake") openWake(false);
  else if (act === "sleepYes") openWake(true);
  else if (act === "sleepNo") answerStillUp();
  else if (act === "notNow") dismissQuestion();
  else if (act === "goTasks") showTab("tasks");
  else if (act === "addTask") openEditor(newItem(Date.now()), true, false);
  else if (act === "addBill") openEditor(billTemplate(), true, true);
  else if (e === "cancel") closeEditor();
  else if (e === "addTime") { const last = editor.times.length ? Math.max(...editor.times) : null; editor.times.push(last == null ? 540 : Math.min(last + 240, 1320)); timesChanged(); renderEditor(); }
  else if (e === "addStep") { const d = editor.draft; d.steps = (d.steps || []).concat(""); renderEditor(); const f = $("editorBody").querySelector('[data-f="step"][data-k="' + (d.steps.length - 1) + '"]'); if (f) f.focus(); }
  else if (e === "upStep") { const d = editor.draft, k = +t.value; d.steps = (d.steps || []).slice(); [d.steps[k - 1], d.steps[k]] = [d.steps[k], d.steps[k - 1]]; renderEditor(); $("editorBody").querySelector('[data-e="upStep"][value="' + (k - 1) + '"]')?.focus(); }
  else if (e === "removeStep") { const d = editor.draft; d.steps = (d.steps || []).filter((_, k) => k !== +t.value); renderEditor(); }
  else if (e === "removeTime") { editor.times.splice(+t.value, 1); timesChanged(); renderEditor(); }
  else if (e === "delete") { const id = editor.draft.id; DeskLook.confirm("Delete “" + I.title(editor.draft) + "”?\n" + (editor.isBill ? "This bill" : "This task") + " and its history will be deleted.", () => { if (editor.open && editor.draft && editor.draft.id === id) closeEditor(); deleteItem(id); }); }
});
$("form").addEventListener("submit", (ev) => { ev.preventDefault(); saveEditor(); });
DeskModal.listen("keydown", (ev) => {
  if (ev.key === "Escape" && !panelOpen() && openMenu) { ev.preventDefault(); showMenu(null); return; }
  if (ev.key !== "Escape" || !panelOpen()) return;
  ev.preventDefault();
  if (!$("editor").hidden) closeEditor();
  if (!$("wakeDialog").hidden) closePanel("wakeDialog");
  if (!$("atDialog").hidden) { closePanel("atDialog"); atTarget = null; }
});
$("wakeForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const b = ev.submitter && ev.submitter.value;
  closePanel("wakeDialog");
  if (b === "save") answerWoke(readWake());
});
$("notUp").addEventListener("click", () => { closePanel("wakeDialog"); clearWake(); });
$("atForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const b = ev.submitter && ev.submitter.value, f = $("atForm");
  if (b !== "save" || !atTarget) { closePanel("atDialog"); atTarget = null; return; }
  // A problem shows the browser's own bubble on the field; it goes once the field changes.
  const say = (el, t) => { el.setCustomValidity(t); el.reportValidity(); const off = () => { el.setCustomValidity(""); f.removeEventListener("input", off); f.removeEventListener("change", off); }; f.addEventListener("input", off); f.addEventListener("change", off); };
  const timeField = () => $("atTime").querySelector("select,input") || f.date;
  if (!validDay(f.date.value)) { say(f.date, "Choose a date."); return; }
  const n = Date.now(), at = dDate(f.date.value, readPicker($("atTime").querySelector("[data-tp]"))), e = atTarget.e;
  if (atTarget.kind === "done") complete(e.itemID, e.day, e.slot, false, Math.min(at, n));
  else changeLogTime(e.itemID, e.logID, Math.min(at, n));
  closePanel("atDialog");
  atTarget = null;
});
$("addTask2").addEventListener("click", () => openEditor(newItem(Date.now()), true, false));
// Tabs: one section at a time, like the app. The open tab is remembered (and in the link, e.g. #bills).
const TABS = ["today", "tasks", "bills", "settings"];
// Switches tab, remembers it (prefs + #hash in the address), closes any open panel.
function showTab(name) {
  if (sleepLog.question) { if (!prefs.tab) prefs.tab = TABS.includes(name) ? name : "today"; render(); return; }
  if (!TABS.includes(name)) name = "today";
  prefs.tab = name; savePrefs();
  if (editor.open) { editor.open = false; render(); }
  atTarget = null;
  DeskModal.close();
  showMenu(null); // a new tab (or another app: deskReset comes here) starts with every More closed
  for (const p of PANELS) $(p).hidden = true;
  document.querySelector("header").hidden = false;
  for (const t of TABS) $("tab-" + t).hidden = t !== name;
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  renderTabs();
  window.scrollTo(0, 0);
}
// Tabs are links (they go to a part of the app); the open one is bold and not a link (you're on it).
// Each tab's words are its own text in index.html (kept in data-label), plus the Today count.
function renderTabs() {
  showEnd();
  const c = clockNow(), n = P.agenda(db.items, c).tasks.filter((e) => P.needsAttention(e, c.now, c.day)).length;
  // Page title: the app's name, with the count of things that need you: "(5) Routine".
  document.title = (n ? "(" + n + ") " : "") + PAGE_TITLE;
  for (const a of document.querySelectorAll("[data-tab]")) {
    const t = a.dataset.tab; if (!a.dataset.label) a.dataset.label = a.textContent;
    markTab(a, t === prefs.tab, a.dataset.label + (t === "today" && n ? " (" + n + ")" : ""));
  }
}
// Without ../../look.js (a page opened alone): the current tab just bold.
const plainTab = (a, on, label, href) => { if (on) { const b = document.createElement("b"); b.textContent = label; a.replaceChildren(b); a.removeAttribute("href"); a.setAttribute("aria-current", "page"); } else { a.textContent = label; a.href = href; a.removeAttribute("aria-current"); } };
function markTab(a, on, label) {
  (window.DeskTab || plainTab)(a, on, label, "#" + a.dataset.tab);
}
for (const a of document.querySelectorAll("[data-tab]")) a.addEventListener("click", (e) => { e.preventDefault(); showTab(a.dataset.tab); });
// Keyboard: 1-4 switch tabs, n adds a task (a bill on the Bills tab), / searches.
document.addEventListener("keydown", (ev) => {
  const tag = (ev.target.tagName || "").toLowerCase();
  if (ev.ctrlKey || ev.metaKey || ev.altKey || tag === "input" || tag === "textarea" || tag === "select" || panelOpen() || sleepLog.question) return;
  if (ev.key >= "1" && ev.key <= "4") { showTab(TABS[+ev.key - 1]); ev.preventDefault(); }
  else if (ev.key === "n" && prefs.tab === "tasks") { ev.preventDefault(); openEditor(newItem(Date.now()), true, false); }
  else if (ev.key === "n" && prefs.tab === "bills") { ev.preventDefault(); openEditor(billTemplate(), true, true); }
  else if (ev.key === "/") { const f = prefs.tab === "bills" ? $("billSearch") : prefs.tab === "tasks" ? $("taskSearch") : null; if (f) { ev.preventDefault(); f.focus(); } }
});
window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));
$("addBill").addEventListener("click", () => openEditor(billTemplate(), true, true));
$("taskSearch").addEventListener("input", () => renderTasks(clockNow()));
$("billSearch").addEventListener("input", () => renderBills(clockNow()));
// Asks for notifications from Desk's own page (the top one): browsers don't show the question for a page inside a frame,
// and older Safari answers by callback instead of a promise. No question shown (blocked or dismissed): says where to allow it.
function askNotify(done, told) {
  let N = Notification, once = false; try { if (window.top !== window && window.top.Notification) N = window.top.Notification; } catch (e) {}
  const after = () => { if (once) return; once = true; if (told && N.permission === "default") notifyHint = "Your browser didn't ask. Allow notifications for this site in the address bar or the browser's settings."; done(); };
  try { const p = N.requestPermission(after); if (p && p.then) p.then(after, after); } catch (e) { after(); }
}
$("allow").addEventListener("click", () => NATIVE ? toNative({ type: "askPermission" }) : askNotify(() => { renderNotify(); planReminders(); }, true));
addEventListener("online", () => scheduleSync(0));
addEventListener("offline", () => setSyncState("offline"));
$("updateBtn").addEventListener("click", () => toNative({ type: "open", url: appDownload() }));
// Settings change: stamped and saved like any change, so they sync (commit redraws, plans reminders, updates the badge).
// Each setting keeps its own time (settings.stamps): see mergeSettings.
function stampSetting(k) { const at = stamp(db.settings.modifiedAt), st = settingStamps(db.settings); st[k] = at; db.settings.stamps = st; db.settings.modifiedAt = at; }
const changeSetting = (k, v) => { db.settings[k] = v; stampSetting(k); commit(); };
$("prefReminders").addEventListener("change", (ev) => { changeSetting("reminders", ev.target.checked); if (db.settings.reminders && NATIVE && nativePermission === "default") toNative({ type: "askPermission" }); else if (db.settings.reminders && typeof Notification !== "undefined" && Notification.permission === "default") askNotify(() => { renderNotify(); planReminders(); }); else planReminders(); renderNotify(); });
$("pref24").addEventListener("change", (ev) => changeSetting("hour24", ev.target.checked));
$("prefBadge").addEventListener("change", (ev) => changeSetting("badge", ev.target.checked));
$("prefHide").addEventListener("change", (ev) => changeSetting("hideText", ev.target.checked));
// The currency is one for every app (Keys.shared): picked here, Belongings, Shops and Aims use it too, and the
// other way round; Routine keeps its own copy in its settings, so its file says it too.
function setCurrency(code) { if (!/^[A-Z]{3}$/.test(code || "") || code === db.settings.currency) return; db.settings.currency = code; stampSetting("currency"); commit(); }
function useSharedCurrency() { const c = Keys.shared.get("currency"); if (c) setCurrency(c); else Keys.shared.set("currency", db.settings.currency, 1); }
$("currency").addEventListener("change", (ev) => { setCurrency(ev.target.value); Keys.shared.set("currency", ev.target.value); });
Keys.onChange(useSharedCurrency);
// Phones pause pages in the background; catch up as soon as the page is back.
addEventListener("pageshow", () => tick());
addEventListener("focus", () => tick());
document.addEventListener("visibilitychange", () => { if (reloadWhenIdle && document.visibilityState !== "visible") reloadIfIdle(); if (document.visibilityState === "visible") { lastInput = Date.now(); tick(); scheduleSync(0); checkForUpdate(false); return; } if (Date.now() - lastInput < IDLE_MS) noteActivity(); if (prefs.syncDirty) syncNow(); else syncActivity(); });

// ---------- Updates ----------
// Desk saves a complete browser copy for offline use; update checks always request the newest files.
// Each script in index.html has a ?v= number, raised by the build whenever that file changes (tools/versions.py).
// A bigger number in the site's index.html = a newer Routine. VERSION: app.js's number.
const scriptNumbers = (html) => { const n = {}, re = /src="([^"?]+)\?v=(\d+)"/g; let m; while ((m = re.exec(html))) n[m[1]] = +m[2]; return n; };
const MY_NUMBERS = scriptNumbers(document.documentElement.innerHTML), VERSION = MY_NUMBERS["app.js"] || 0;
// If the browser showed an older copy of the page, reloads once to get the new one.
// Runs at start, every 2 minutes and whenever Routine comes back: a newer version reloads by itself
// (right away at start, otherwise as soon as nothing is being edited). The apps download the new copy first.
// The Mac and iPhone apps run from their own copy, so they ask the site (keys.js: from the repository) for this folder.
const APP_PATH = new URL("./", location.href).href.slice(Keys.root.length), siteURL = () => (Keys.site() ? Keys.site() + APP_PATH : "");
let updateAsked = 0;
function checkForUpdate(atStart) {
  if (NATIVE && !siteURL()) return;
  if (NATIVE) {
    // Only a new app build needs a download.
    fetch(new URL("../../native/Shared/Core.swift?check=" + Date.now(), siteURL()), { cache: "no-store" }).then((r) => r.ok ? r.text() : "").then((t) => {
      const m = /let SHELL = (\d+)/.exec(t); if (m) $("updateRow").hidden = !!(APP && APP.shell >= +m[1]);
    }).catch(() => {});
  }
  if (location.protocol === "file:" || !navigator.onLine) return;
  fetch((NATIVE ? siteURL() : "") + "index.html?check=" + Date.now(), { cache: "no-store" }).then((r) => r.text()).then((html) => {
    const n = scriptNumbers(html), latest = JSON.stringify(n);
    if (!Object.keys(n).some((k) => n[k] > (MY_NUMBERS[k] || 0))) return;
    if (NATIVE) { if (Date.now() - updateAsked > 60e3) { updateAsked = Date.now(); toNative({ type: "checkSite" }); } return; }
    if (atStart && sessionStorage.getItem(ID + "-reloaded") !== String(latest)) { sessionStorage.setItem(ID + "-reloaded", String(latest)); location.reload(); return; }
    reloadWhenIdle = true; reloadIfIdle();
  }).catch(() => {});
}

// ---------- Start ----------
// Fit the full-width page on every resize or rotation, size search boxes to the space,
// and move the currency menu next to its name only when there is room.
// True on very small screens: the right column of list rows may then wrap onto two lines.
let NARROW = false, fitReady = false;
function fitPage() {
  const w = document.documentElement.clientWidth || innerWidth;
  const page = w;
  $("page").setAttribute("width", "100%");
  const size = String(Math.max(12, Math.min(40, Math.floor((page - 60) / 9))));
  $("taskSearch").size = $("billSearch").size = size;
  const wide = page >= 600, sel = $("currency");
  if (wide && sel.parentNode !== $("curRight")) $("curRight").append(sel);
  if (!wide && sel.parentNode !== $("curLeft")) $("curLeft").append(sel);
  $("curBreak").hidden = wide;
  if (NARROW !== (page < 360)) { NARROW = page < 360; if (fitReady) render(); }
  // On narrow screens the menu goes under its name and uses the whole row.
  $("curLeft").colSpan = wide ? 1 : 2;
  $("curRight").hidden = !wide;
  // Long currency names are shortened so the menu never makes the page wider than the screen.
  const max = Math.max(10, Math.floor((wide ? page / 2 : page - 60) / 8) - 6);
  for (const o of sel.options) { const n = o.dataset.name || ""; o.textContent = (n.length > max ? n.slice(0, max - 1).trimEnd() + "…" : n) + " · " + o.value; }
}
let fitTimer = 0;
addEventListener("resize", () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitPage, 100); });
addEventListener("orientationchange", fitPage);

(function start() {
  // Wake-up times saved before each day had its own stamp get one now.
  for (const k of Object.keys(db.wakes)) if (!db.wakeStamps[k]) db.wakeStamps[k] = db.wakesModifiedAt || 1;
  stampFloor = newestStamp(db);
  const name = (c) => { try { return new Intl.DisplayNames([LOC], { type: "currency" }).of(c); } catch (e) { return c; } };
  let codes = Intl.supportedValuesOf ? Intl.supportedValuesOf("currency") : ["MAD", "USD", "EUR", "GBP"];
  if (!codes.includes(db.settings.currency)) codes = [db.settings.currency, ...codes];
  codes = [...codes].sort((a, b) => name(a).localeCompare(name(b)));
  const top = [...new Set([db.settings.currency, "USD", "EUR", "GBP", "MAD", "CAD", "CHF", "AED", "SAR", "DZD", "TND", "EGP", "QAR", "KWD", "TRY", "AUD", "JPY", "INR"])].filter((c) => codes.includes(c));
  // One currency <option>.
  const opt = (c) => '<option value="' + c + '" data-name="' + esc(name(c)) + '">' + esc(name(c)) + " · " + c + "</option>";
  $("currency").innerHTML = '<optgroup label="Suggested">' + top.map(opt).join("") + '</optgroup><optgroup label="All Currencies">' + codes.map(opt).join("") + "</optgroup>";
  try { const n = new Intl.DisplayNames([LOC], { type: "language" }).of(LOC); $("language").textContent = n.charAt(0).toLocaleUpperCase(LOC) + n.slice(1); } catch (e) { $("language").textContent = LOC; }
  fitPage();
  useSharedCurrency();
  $("currency").value = db.settings.currency;
  // Keyboard shortcuts only matter with a keyboard and mouse, so phones don't show them.
  $("keysRow").hidden = !matchMedia("(pointer: fine)").matches;
  if (prefs.moved) { delete prefs.moved; savePrefs(); persist(); }
  // A task counts from the day you're living, never later: older versions used the calendar day, so a task edited
  // after midnight before sleeping waited for "after waking". Put back on every device (stamped, so it syncs).
  { const living = liveClock().day; for (const i of db.items) if (i.deletedAt == null && i.trackFrom > living) mutate(i.id, (x) => { x.trackFrom = living; }); }
  const seen = Date.now();
  now = seen;
  ensureFirstWake();
  showTab(location.hash.slice(1) || prefs.tab || "today");
  tick();
  fitReady = true;
  if (window.DeskLook) DeskLook.ready(); // drawn with its saved things: Desk shows it (look.js)
  // Every minute, right after the minute changes, so "Now" turns into "1m late" on time.
  (function everyMinute() { setTimeout(() => { tick(); everyMinute(); }, 60e3 - (Date.now() % 60e3) + 250); })();


  renderSync();
  scheduleSync(0);
  // Saves what isn't saved yet; other devices' changes come by Desk's live signal, else by the check (Keys.pollDue).
  setInterval(() => { if (prefs.syncDirty && (document.visibilityState === "visible" || NATIVE)) syncNow(); }, 60e3);
  setInterval(() => { if ((document.visibilityState === "visible" || NATIVE) && Keys.pollDue("routine")) pollSync(); }, 5e3);
  checkForUpdate(true);
  setInterval(() => checkForUpdate(false), 120e3);
  // Tells the app this copy of the site started fine (otherwise it goes back to the previous copy).
  if (NATIVE) toNative({ type: "ready", version: VERSION });
})();

// Return to Today when leaving Desk; never erase saved tasks or settings.
window.deskReset = () => { $("taskSearch").value = ""; $("billSearch").value = ""; showTab("today"); render(); window.scrollTo(0, 0); };
