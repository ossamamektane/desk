// Routine, part 1: storage, actions, reminders and time pickers.
// Classic scripts share their bindings; load app.js, screens.js, editor.js, then actions.js.
// See README.md for the design and data rules.
"use strict";
// A cached older page may not have loaded the popup helper yet: keep the full-page editors.
if (!window.DeskModal) window.DeskModal = { supported: false, get: function () { return null; }, listen: function (t, f) { document.addEventListener(t, f); }, open: function () { return false; }, close: function () {}, isOpen: function () { return false; } };
// Every name Routine saves under comes from its folder (ID, from keys.js): ID-data, ID-sleep, ID-prefs, apps/ID/data.json.
const ID = Keys.app.id, KEY = ID + "-data", SLEEP_KEY = ID + "-sleep", PREF_KEY = ID + "-prefs";
const $ = (id) => (DeskModal.isOpen() && DeskModal.get(id)) || document.getElementById(id) || DeskModal.get(id);
// True inside the Routine apps (the Desk apps: native/ at the top of the desk repo; Routine runs in a frame there): the same page in a native window.
// Reminders, the badge, notification permission and saving files then go through the app (toNative),
// so they work offline and even when the app is closed. The apps download this site by themselves,
// so changes here reach them without rebuilding. APP = { platform: "mac" | "ios" | "android", shell, site } (bridge.js, or the Android app).
// The app's name: the page's title as it loaded.
const PAGE_TITLE = document.title;
const NATIVE = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.routine);
const APP = NATIVE ? window.ROUTINE_APP || null : null;
const toNative = (m) => { try { window.webkit.messageHandlers.routine.postMessage(m); } catch (e) {} };
// The newest app build is read from the site itself (let SHELL = N in native/Shared/Core.swift), so it's never
// written twice. Older apps show "Update Available".
// Where the apps (Mac, iPhone, Android) are downloaded: the releases of the repository (keys.js).
const appDownload = () => Keys.download();
let nativePermission = "default", nativeSent = "", reloadWhenIdle = false;
// Called by the apps.
window.routineNative = {
  // Notifications: "granted", "denied" or "default".
  permission(p) {
    nativePermission = p;
    if (window.parent !== window) window.parent.postMessage({ shell: "native-permission", permission: p }, "*");
    if (p === "default" && db.settings.reminders && !prefs.askedNative) { prefs.askedNative = true; savePrefs(); toNative({ type: "askPermission" }); }
    renderNotify(); planReminders();
  },
  // The app came back to the front.
  resume() { lastInput = Date.now(); tick(); scheduleSync(0); checkForUpdate(false); },
  // Called by the app every few seconds, even in the background: looks for changes from other devices.
  poll() { pollSync(); },
  // The app downloaded a newer site: reload now, or as soon as nothing is being edited.
  updateReady() { reloadWhenIdle = true; reloadIfIdle(); }
};
// Reloads for a site update only when no panel is open and the last touch was 10+ seconds ago (or Routine is hidden).
function reloadIfIdle() {
  if (!reloadWhenIdle || panelOpen()) return;
  // Hidden (app in the background, tab switched): reload right away. On screen: after 10 seconds without a touch.
  if (document.visibilityState === "visible" && Date.now() - lastInput < 10e3) return;
  reloadWhenIdle = false;
  location.reload();
}
// Escapes text for safe use inside HTML. ALWAYS use it for anything the user typed.
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Deep copy of plain data (items, schedules).
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- Storage ----------
// See keys.js (the currency your Desk uses, else where you are).
function defaultCurrency() { return window.Keys && Keys.defaultCurrency ? Keys.defaultCurrency() : "USD"; }
// True if this device shows 24-hour time. Default for the 24-Hour Time setting.
const deviceUses24 = (() => { try { const hc = new Intl.DateTimeFormat(LOC, { hour: "numeric" }).resolvedOptions().hourCycle; return hc === "h23" || hc === "h24"; } catch (e) { return false; } })();
// Empty saved data for a first launch. settings sync to every device (each setting by itself, the newest change of it wins: actions.js mergeSettings).
function blankData() { return { items: [], wakes: {}, wakeStamps: {}, wakesModifiedAt: 0, settings: { currency: defaultCurrency(), reminders: true, badge: true, hideText: false, hour24: deviceUses24, modifiedAt: 0 } }; }
// Every task has a day and a time. One without (saved by an older version, imported, or written by the AI):
// - a task's "any day" (3 times a week) becomes set days spread over the week or month, at its reminder time if it had one;
// - no time: "when you wake up".
// True if it changed. A bill that needs nothing from you (any day, Count as Paid, pays itself) needs no time.
function giveTime(it) {
  const s = it.schedule;
  if (it.cost != null && I.isAutomatic(it)) return false;
  let changed = false;
  if (s.kind === "goal") {
    const spread = (n, length) => [...new Set(Array.from({ length: Math.min(n, length) }, (_, k) => Math.round(k * length / Math.min(n, length))))];
    s.kind = "repeating"; s.every = 1; s.fromDone = false; s.nth = null; s.weekdays = []; s.monthDays = []; s.months = [];
    if (s.goalPeriod === "week") { s.unit = "week"; s.weekdays = spread(s.goalCount, 7).map((k) => ((FIRST_WEEKDAY - 1 + k) % 7) + 1).sort((a, b) => a - b); }
    else if (s.goalPeriod === "month") { s.unit = "month"; s.monthDays = spread(s.goalCount, 28).map((k) => k + 1); }
    else { s.unit = "day"; if (s.goalCount > 1) s.times = spread(s.goalCount, 12).map((k) => 9 * 60 + k * 60); }
    if (it.reminder === "whenBehind") it.reminder = "onTime";
    changed = true;
  }
  if (S.supportsWake(s) && !S.isHourly(s) && s.afterWaking == null && !s.times.length) { s.afterWaking = 0; changed = true; }
  return changed;
}
// Repairs one saved/imported item: fills missing fields and drops broken log entries, so old or hand-edited files still load.
function fixItem(o) {
  const now = Date.now();
  const it = Object.assign(newItem(now), o || {});
  it.schedule = S.normalized(Object.assign(newSchedule(it.trackFrom || dayOf(now)), (o && o.schedule) || {}));
  it.cost = it.cost != null && +it.cost > 0 ? +it.cost : null;
  it.log = (it.log || []).filter((e) => e && validDay(e.day)).map((e) => ({ id: e.id || uid(), kind: e.kind === "skipped" ? "skipped" : "done",
    at: typeof e.at === "number" ? e.at : Date.parse(e.at) || dNoon(e.day), day: e.day, slot: e.slot == null ? null : e.slot,
    previousDue: e.previousDue || null, previousDueTime: e.previousDueTime == null ? null : e.previousDueTime, amount: e.amount == null ? null : +e.amount, ...(e.ahead === true ? { ahead: true } : {}) }));
  it.snoozes = []; // no more Later: a task is done, or paused
  // Check-offs that were undone ({ id, at }), so syncing doesn't bring them back.
  it.logGone = (it.logGone || []).filter((g) => g && g.id);
  it.pauses = (it.pauses || []).filter((p) => p && p.start);
  it.steps = (Array.isArray(it.steps) ? it.steps : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
  it.stepLog = (it.stepLog || []).filter((e) => e && e.id && validDay(e.day) && Number.isInteger(e.step)).map((e) => ({ id: e.id, at: +e.at || dNoon(e.day), day: e.day, slot: e.slot == null ? null : e.slot, step: e.step }));
  if (!validDay(it.trackFrom)) it.trackFrom = it.schedule.start;
  // Older tasks: the same change, and stamp, on every device.
  if (giveTime(it)) it.modifiedAt = (it.modifiedAt || 0) + 1;
  return it;
}
// Reads saved data from localStorage (or starts empty).
function loadData() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.items)) { const b = blankData(); return { items: d.items.map(fixItem), wakes: d.wakes || {}, wakeStamps: d.wakeStamps || {}, wakesModifiedAt: d.wakesModifiedAt || 0, settings: Object.assign(b.settings, d.settings || {}) }; }
  } catch (e) {}
  return blankData();
}
let db = loadData();
// Wake-up times as last saved, to see which days changed (each day syncs on its own).
let wakesSaved = clone(db.wakes);
// What Routine remembers to decide when to ask "Did you sleep?". The learning stays on this device; when you
// used Routine (sleepLog.spans, the last 4 days) syncs, so using it on one device counts on all of them.
let sleepLog = (() => { try { return Object.assign(Sleep.newLog(), JSON.parse(localStorage.getItem(SLEEP_KEY)) || {}); } catch (e) { return Sleep.newLog(); } })();
// What this device remembers for itself (not synced, not exported): the open tab, the last sync, reminders already shown.
// Reminders, Badges and 24-Hour Time are settings now (they sync); older versions kept them here: moved over once.
let prefs = (() => { try { return Object.assign({ lastSeen: 0, fired: {} }, JSON.parse(localStorage.getItem(PREF_KEY)) || {}); } catch (e) { return { lastSeen: 0, fired: {} }; } })();
for (const k of ["reminders", "badge", "hour24"]) if (k in prefs) { if (prefs[k] != null) db.settings[k] = !!prefs[k]; delete prefs[k]; prefs.moved = true; }
HOUR24 = !!db.settings.hour24;
let now = Date.now();
// Saves tasks and bills.
const persist = () => localStorage.setItem(KEY, JSON.stringify(db));
// Saves the sleep log.
// The question ("Did you sleep?", "What time did you wake up?") and its answers ("Not Yet", "Not Now") are one for
// every device: asked on one, it shows on all; answered on one, it goes from all (sharedSleep, synced, newest wins:
// actions.js). Any change to them here is stamped (sharedAt) and sent at once, and Desk's live signal brings it to
// the others in a second or two. The first question on a new device stays its own.
const sharedSleep = () => { const q = sleepLog.question; return { question: q && !q.first ? { from: q.from, auto: !!q.auto, to: q.to || null } : null, stillUpAt: sleepLog.stillUpAt || null, dismissedAt: sleepLog.dismissedAt || null, quietUntil: sleepLog.quietUntil || null }; };
let sleepShared = JSON.stringify(sharedSleep());
const saveSleep = () => {
  const text = JSON.stringify(sharedSleep());
  if (text !== sleepShared) { sleepShared = text; sleepLog.sharedAt = Math.max(Date.now(), (sleepLog.sharedAt || 0) + 1); if (typeof scheduleSync === "function" && typeof syncOn === "function" && syncOn()) setTimeout(() => scheduleSync(0), 0); }
  localStorage.setItem(SLEEP_KEY, JSON.stringify(sleepLog));
};
// Saves this device's settings.
const savePrefs = () => localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
// Item by ID (including deleted ones).
const findItem = (id) => db.items.find((i) => i.id === id);
// Items that aren't deleted (deleted ones are kept so imports know they were deleted).
const visible = () => db.items.filter((i) => i.deletedAt == null);

// ---------- AppStore ----------
function fixedTimes(day) {
  const out = [];
  for (const item of db.items) {
    if (!I.isActive(item) || I.hasCost(item)) continue;
    const s = item.schedule;
    if (S.isHourly(s) || S.usesWake(s) || !S.occurs(s, day)) continue;
    if (s.kind === "repeating" && day < item.trackFrom) continue;
    for (const sl of S.slots(s, day, null)) if (sl.minute != null && !I.entry(item, day, sl.key)) out.push(sl.minute);
  }
  return out;
}
// The day rules at a moment: wake-up times (synced) and usual day length. Feeds makeClock().
function rulesAt(date) { return { wakes: db.wakes, usualDay: Sleep.usualDay(sleepLog), upSince: null }; }
// The day you're living, as of the last tick (stable while rendering).
const clockNow = () => makeClock(now, rulesAt(now));
// The day you're living, right this moment.
const liveClock = () => { const d = Date.now(); return makeClock(d, rulesAt(d)); };
// When you last woke up (from saved wake-up times), or null.
function lastWakeDate() {
  const today = dayOf(now);
  for (let b = 0; b <= 2; b++) {
    const d = addDays(today, -b), w = db.wakes[d];
    if (w == null) continue;
    const date = dDate(d, w);
    if (date <= now + 600e3 && now - date <= 48 * 3600e3) return date;
  }
  return null;
}
// A new modifiedAt time, always later than the previous one (newest change wins on import).
// Also always later than any change seen from another device (stampFloor), so a device whose clock is
// a bit behind still wins with a change made after it synced (like a hybrid logical clock).
let stampFloor = 0;
const stamp = (prev) => { const d = Math.max(Date.now(), stampFloor + 1, prev == null ? 0 : prev + 1); stampFloor = Math.max(stampFloor, d); return d; };
// The newest change time anywhere in some data.
const newestStamp = (d) => Math.max(0, d.wakesModifiedAt || 0, (d.settings && d.settings.modifiedAt) || 0, ...Object.values(d.wakeStamps || {}), ...(d.items || []).map((i) => i.modifiedAt || 0));
// Call after every change: saves, re-renders, re-plans reminders.
function commit() { persist(); now = Date.now(); render(); planReminders(); if (!syncMerging) { if (!prefs.syncDirty) { prefs.syncDirty = true; savePrefs(); } scheduleSync(); } }
// Adds or replaces an item, then commits.
function saveItem(item) {
  const copy = clone(item);
  copy.schedule = S.normalized(copy.schedule);
  copy.title = (copy.title || "").trim();
  copy.steps = (copy.steps || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
  giveTime(copy);
  // Never save an item without its start: Today's any-day rules count from these.
  if (!(copy.createdAt > 0)) copy.createdAt = Date.now();
  if (!validDay(copy.trackFrom)) copy.trackFrom = dayOf(copy.createdAt);
  const idx = db.items.findIndex((i) => i.id === copy.id);
  copy.modifiedAt = stamp(idx >= 0 ? db.items[idx].modifiedAt : null);
  if (idx >= 0) { copy.log = db.items[idx].log; copy.stepLog = db.items[idx].stepLog; db.items[idx] = copy; } else db.items.push(copy);
  noteActivity();
  commit();
}
// Changes one item in place with a function, stamps it, then commits.
function mutate(id, change) {
  const idx = db.items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const copy = clone(db.items[idx]);
  change(copy);
  giveTime(copy);
  copy.modifiedAt = stamp(db.items[idx].modifiedAt);
  db.items[idx] = copy;
  noteActivity();
  commit();
}
// Marks an item deleted (kept as a tombstone so imports don't bring it back).
function deleteItem(id) { mutate(id, (i) => { i.deletedAt = Date.now(); i.snoozes = []; }); }
// Pauses or resumes an item from the More buttons.
function setPausedItem(id, paused) {
  const today = liveClock().day;
  mutate(id, (i) => I.setPaused(i, paused, today));
}
// at: optional time it was really done (for "Done at a Different Time").
function complete(itemID, day, slot, skipped, at) {
  const date = at != null ? Math.min(at, Date.now()) : Date.now();
  const current = liveClock();
  const living = at != null ? makeClock(date, rulesAt(date)).day : current.day;
  mutate(itemID, (item) => {
    if (P.isLogged(item, day, slot, current)) return;
    const e = { id: uid(), kind: skipped ? "skipped" : "done", at: date, day, slot: slot == null ? null : slot, previousDue: null, previousDueTime: null, amount: null };
    // Done ahead (a Coming Up row): it counts for its own day, never for today's (P.checkDay).
    if (day > living) e.ahead = true;
    if (!skipped) e.amount = item.cost;
    if (item.schedule.kind === "afterDone") {
      e.previousDue = item.schedule.nextDue;
      e.previousDueTime = item.schedule.nextDueTime;
      S.advanceAfterDone(item.schedule, date, living);
    }
    item.log.push(e);
    item.snoozes = item.snoozes.filter((z) => !(z.day === day && sameSlot(z.slot, slot)));
    I.trimHistory(item, date);
  });
}
// Checks or unchecks one step of a task with steps; checking the last one completes the task.
function checkStep(itemID, day, slot, step, on) {
  let finish = false;
  mutate(itemID, (item) => {
    item.stepLog = item.stepLog || []; item.logGone = item.logGone || [];
    const mine = item.stepLog.filter((e) => e.step === step && e.day === day && sameSlot(e.slot, slot));
    if (on && !mine.length) item.stepLog.push({ id: uid(), at: Date.now(), day, slot: slot == null ? null : slot, step });
    if (!on) for (const e of mine) { item.stepLog.splice(item.stepLog.indexOf(e), 1); item.logGone.push({ id: e.id, at: Date.now() }); }
    finish = on && I.steps(item).every((_, k) => I.stepDone(item, day, slot, k));
  });
  if (finish) complete(itemID, day, slot, false);
}
// Removes a done/skipped log entry and puts the item back the way it was.
function undo(itemID, logID) {
  const today = dayOf(Date.now()), current = liveClock();
  mutate(itemID, (item) => {
    let i = -1;
    for (let k = item.log.length - 1; k >= 0; k--) {
      const e = item.log[k];
      if (logID != null ? e.id === logID : (C.includes(current, e) || dayOf(e.at) === today || e.day === today)) { i = k; break; }
    }
    if (i < 0) return;
    const e = item.log[i];
    if (item.schedule.kind === "afterDone" && i === item.log.length - 1 && e.previousDue) {
      item.schedule.nextDue = e.previousDue;
      item.schedule.nextDueTime = e.previousDueTime;
    }
    item.log.splice(i, 1);
    (item.logGone = item.logGone || []).push({ id: e.id, at: Date.now() });
    // Its steps come back unchecked too.
    const steps = (item.stepLog || []).filter((x) => x.day === e.day && sameSlot(x.slot, e.slot));
    item.stepLog = (item.stepLog || []).filter((x) => !steps.includes(x));
    for (const x of steps) item.logGone.push({ id: x.id, at: Date.now() });
  });
}
// The check-off a row's checkbox takes back when unchecked.
const undoRow = (e) => undo(e.itemID, e.logID);
// Unchecking one step of a done task (all its boxes show checked) opens the task again with just that step left:
// the reverse of checking its last step.
function uncheckDoneStep(e, step) {
  undoRow(e); const item = findItem(e.itemID); if (!item) return;
  I.steps(item).forEach((_, k) => { if (k !== step) checkStep(e.itemID, e.day, e.slot, k, true); });
}
// Change the time of something already checked off.
function changeLogTime(itemID, logID, at) {
  const date = Math.min(at, Date.now());
  mutate(itemID, (item) => {
    const i = item.log.findIndex((e) => e.id === logID);
    if (i < 0) return;
    const e = item.log[i];
    e.at = date;
    if (item.schedule.kind === "afterDone" && i === item.log.length - 1 && e.previousDue) {
      item.schedule.nextDue = e.previousDue;
      item.schedule.nextDueTime = e.previousDueTime;
      S.advanceAfterDone(item.schedule, date, makeClock(date, rulesAt(date)).day);
    }
  });
}
// Records that you're using Routine right now.
function noteActivity() { if (Sleep.note(sleepLog, Date.now())) saveSleep(); }
// How many timed reminders went by since you last used the app (a clue you were asleep).
function missedCount(lastUse) {
  return P.agenda(db.items, clockNow()).tasks.filter((e) => e.deadlineKind === "time" && e.deadline != null && e.deadline > lastUse && e.deadline <= now).length;
}
// When your day started: the wake-up time of today's day, else the last one you gave.
function upTime() { const current = clockNow(); return C.upDate(current) != null ? C.upDate(current) : lastWakeDate(); }
// First use requires a wake-up, even if the app opens hidden, with no tasks, or at night.
function ensureFirstWake() {
  if (lastWakeDate() != null) {
    if (!sleepLog.wakeConfirmed || (sleepLog.question && sleepLog.question.first)) { sleepLog.wakeConfirmed = true; if (sleepLog.question && sleepLog.question.first) sleepLog.question = null; saveSleep(); }
    return false;
  }
  if (sleepLog.wakeConfirmed || (sleepLog.wakeMinutes || []).length) return false;
  if (!sleepLog.question || !sleepLog.question.first) { sleepLog.question = { from: now, auto: false, to: null, first: true }; saveSleep(); }
  return true;
}
// Decides whether to show "Did you sleep?" or "What time did you wake up?".
function checkSleep(lastUse) {
  if (ensureFirstWake() || sleepLog.question) return;
  const relevant = sleepLog.used || db.items.some((i) => I.isActive(i) && !I.hasCost(i) && (S.usesWake(i.schedule) || S.isHourly(i.schedule)));
  if (!relevant) return;
  const current = clockNow();
  if (current.wake == null && sleepLog.dismissedAt != null && sleepLog.dismissedAt >= current.began) return;
  const lastWake = lastWakeDate();
  // Check-offs from any device (synced) also count as using Routine, so a sleep isn't guessed while you were busy elsewhere.
  const up = upTime(), extra = [];
  for (const i of db.items) for (const e of i.log) if (e.at > (up || 0) && e.at <= now) extra.push(e.at);
  const used = Math.max(lastUse || 0, ...extra);
  if (used > 0 && !(lastWake != null && lastWake > used) && !(sleepLog.quietUntil > now)) {
    const found = SleepAI.find(sleepLog, now, up, missedCount(used), extra);
    if (found) { ask(found.from, true, found.to); return; }
  }
  if (current.wake != null) return;
  const earliest = dStart(dayOf(now)) + (Sleep.usualWake(sleepLog) - 240) * 60e3;
  if (now >= earliest) ask(now, false);
}
// Shows the question on Today.
function ask(from, auto, to) { sleepLog.question = { from, auto, to: to || null }; saveSleep(); }
// "Not Yet": you haven't slept, so the current day keeps going.
function answerStillUp() {
  now = Date.now();
  const q = sleepLog.question;
  // In the middle of your usual sleep hours this is a look at the phone: nothing changes, Routine waits 90 minutes.
  if (q && q.auto && SleepAI.notYet(sleepLog, SleepAI.profile(sleepLog), q.from, q.to || now, now)) { sleepLog.question = null; sleepLog.used = true; saveSleep(); render(); return; }
  // Not asleep: the current day simply keeps going (it only changes when a wake-up time is set).
  sleepLog.stillUpAt = now; sleepLog.question = null; sleepLog.used = true;
  saveSleep(); commit();
}
// Saves today's wake-up time.
function setWake(moment) {
  const day = dayOf(moment), kept = {};
  for (const [k, v] of Object.entries(db.wakes)) if (k !== day && validDay(k) && dDate(k, v) < moment) kept[k] = v;
  kept[day] = minOfDay(moment);
  db.wakes = kept;
}
// Answer to the wake-up question: starts a new day from that time and learns from it.
function answerWoke(date) {
  now = Date.now();
  const moment = Math.min(date, now), current = clockNow(), question = sleepLog.question;
  // A new day, unless this only corrects the wake-up time of the day you're in.
  const startsNewDay = current.wake == null || question != null || dayOf(moment) !== current.day;
  // Teaches the estimator: the sleep ran from your last use before it to this wake-up time.
  // Set by hand (no question) = Routine missed it, so it asks a little sooner next time.
  const slept = question ? question.from : Sleep.lastUse(sleepLog, moment - 60e3);
  if (slept != null && startsNewDay) SleepAI.learnSleep(sleepLog, slept, moment, !question);
  const previousUp = C.wakeDate(current) != null ? C.wakeDate(current) : lastWakeDate();
  // The chosen time (today or yesterday) is the start of the day you're living; later ones are removed.
  setWake(moment);
  sleepLog.upSince = null; sleepLog.stillUpAt = null;
  if (startsNewDay) Sleep.learnWake(sleepLog, moment);
  if (question && question.auto && previousUp != null && question.from > previousUp) Sleep.learnDay(sleepLog, Math.floor((question.from - previousUp) / 60e3));
  sleepLog.question = null; sleepLog.used = true;
  saveSleep(); commitWakes();
}
// "Not Now": hides the question until the next day.
function dismissQuestion() { sleepLog.question = null; sleepLog.dismissedAt = Date.now(); saveSleep(); commit(); }
// "I'm Not Up Yet": removes today's wake-up time.
function clearWake() {
  const current = liveClock();
  if (current.wake != null) delete db.wakes[current.day];
  sleepLog.upSince = null; sleepLog.stillUpAt = null; sleepLog.question = null; sleepLog.dismissedAt = Date.now();
  saveSleep(); commitWakes();
}
// Saves wake-up time changes.
function commitWakes() {
  const oldest = addDays(dayOf(Date.now()), -30);
  for (const k of Object.keys(db.wakes)) if (k < oldest) delete db.wakes[k];
  db.wakesModifiedAt = stamp(db.wakesModifiedAt);
  // Stamp each day that changed, so two devices setting different days both keep theirs.
  for (const k of new Set([...Object.keys(db.wakes), ...Object.keys(wakesSaved)])) if (k >= oldest && db.wakes[k] !== wakesSaved[k]) db.wakeStamps[k] = stamp(db.wakeStamps[k]);
  for (const k of Object.keys(db.wakeStamps)) if (k < oldest) delete db.wakeStamps[k];
  wakesSaved = clone(db.wakes);
  noteActivity();
  commit();
}
// If the device clock jumped backwards, removes things dated in the future.
function repairClockIfNeeded(date) {
  const seen = prefs.lastSeen;
  prefs.lastSeen = date; savePrefs();
  if (!(seen > 0 && date < seen - 600e3)) return;
  let changed = false;
  for (const item of db.items) if (I.forgetFuture(item, date)) { item.modifiedAt = stamp(item.modifiedAt); changed = true; }
  const limit = date + 600e3;
  for (const [k, v] of Object.entries(db.wakes)) if (dDate(k, v) > limit) { delete db.wakes[k]; changed = true; }
  sleepLog.spans = sleepLog.spans.filter((s) => s.start <= limit).map((s) => ({ start: s.start, end: s.end > date ? Math.max(s.start, date) : s.end }));
  for (const k of ["stillUpAt", "upSince", "dismissedAt", "quietUntil"]) if (sleepLog[k] != null && sleepLog[k] > limit) sleepLog[k] = null;
  if (sleepLog.sleeps) sleepLog.sleeps = sleepLog.sleeps.filter((z) => z.end <= limit);
  if (sleepLog.question && sleepLog.question.from > limit) sleepLog.question = null;
  saveSleep();
  if (changed) persist();
}
// Once a day: trims old history and Laters, and slims down items deleted over 60 days ago.
function cleanUp() {
  const date = Date.now();
  for (const item of db.items) I.trimHistory(item, date);
  // Deleted items are kept (without their history) for 2 years, so a device that was offline for a long time
  // can't bring them back when it syncs.
  const cutoff = date - 730 * 864e5, slim = date - 60 * 864e5;
  db.items = db.items.filter((i) => !(i.deletedAt != null && i.deletedAt < cutoff));
  for (const i of db.items) {
    if (i.deletedAt != null && i.deletedAt < slim) { i.log = []; i.snoozes = []; i.pauses = []; i.notes = ""; i.logGone = []; i.steps = []; i.stepLog = []; }
    i.logGone = (i.logGone || []).filter((g) => g.at >= slim);
  }
  const oldest = addDays(dayOf(date), -30);
  for (const k of Object.keys(db.wakes)) if (k < oldest) delete db.wakes[k];
  persist();
}
const IDLE_MS = 5 * 60e3;
let lastInput = Date.now();
// Called on any tap, key or scroll. After 5+ quiet minutes it runs tick() right away (maybe ask "Did you sleep?").
function userHere() {
  const was = lastInput;
  lastInput = Date.now();
  if (lastInput - was >= IDLE_MS) tick(); // back after a quiet stretch: maybe ask "Did you sleep?"
}
for (const ev of ["pointerdown", "keydown", "touchstart", "wheel", "scroll", "focus"]) window.addEventListener(ev, userHere, { passive: true, capture: true });
// The last touch, key or wheel anywhere in Desk (lock.js DeskHere: any app counts, and none while it's locked or
// away), or in Routine itself when it's open on its own.
function lastHere() { try { const h = window.top.DeskHere; if (h) return h.isAway() ? 0 : Math.max(h.last(), window.top === window ? lastInput : 0); } catch (e) {} return lastInput; }
// Back after away (Desk's { shell: "back" }: the first touch after 5 quiet minutes, or the passcode typed): surely
// you, holding the device. Routine looks again now: a "Did you sleep?" this brings shows Routine (whatever app was
// open), and what's late is said once, in a notification, while you're there to see it.
function welcomeBack() {
  lastInput = Date.now();
  const had = sleepLog.question;
  tick();
  if (!had && sleepLog.question && window.parent !== window) try { window.parent.postMessage({ shell: "open-app" }, "*"); } catch (e) {}
  tellLate();
}
// Each late task (or turn) is said once: when you're back and it's late. Not with Reminders off; with Hide Details
// on, only "Reminder" (notice).
// ---------- What a notification says (one place, for every case) ----------
// The thing to do comes first, so a long name is never cut before it: one task or bill is its own name as the title,
// what's left to know below (when, the amount, its steps or notes). Late says so before the name, with what it is
// ("Late Task: Organize Your Laptop", never "Organize Your Laptop Is Late", which reads as the laptop being late),
// then when it was due, today or days ago. Several at once: how many and what (2 Late Tasks, 3 Bills for Today),
// their names below (the first 3 and "2 more" when there are over 4). Hide Details: only "Reminder" or "3 Reminders".
const Say = {
  // "Task", "Bill", or "Tasks and Bills" when both, made plural for n.
  what(items, n) { const bills = items.filter((i) => I.hasCost(i)).length, w = (x) => x + (n === 1 ? "" : "s"); return !bills ? w("Task") : bills === items.length ? w("Bill") : "Tasks and Bills"; },
  names(items) { const t = items.map((i) => I.title(i)); return Format.list(t.length > 4 ? t.slice(0, 3).concat([(t.length - 3) + " more"]) : t); },
  // When it's (or was) due, seen on the day the notification shows (on; today when left out): "at 10:00 AM",
  // "tomorrow at 9:00 AM", "yesterday at 10:00 AM", "Friday", "Thu, Nov 26 at 9:00 AM".
  when(day, minute, on) {
    const rel = Format.relative(day, on || clockNow().day), word = /^(Today|Tomorrow|Yesterday)$/.test(rel) ? rel.toLowerCase() : rel;
    if (minute == null) return word;
    return (word === "today" ? "" : word + " ") + "at " + Format.time(minute);
  },
  // What else there is to know about one: its amount, else its steps, else its notes' first line.
  details(item) {
    if (I.hasCost(item)) return Format.money(item.cost, db.settings.currency);
    if (I.steps(item).length) return Format.list(I.steps(item));
    return (item.notes || "").split("\n")[0].slice(0, 90);
  },
  line(parts) { return parts.filter(Boolean).join(" · "); },
  // At its time (or, for a bill, the day before: dayBefore).
  due(item, day, minute, dayBefore) { return { title: I.title(item), body: Say.line([dayBefore ? "Due " + Say.when(day, minute, addDays(day, -1)) : "", Say.details(item)]), count: 1 }; },
  // Due today, no time: one, or several together.
  today(items) { return items.length === 1 ? { title: I.title(items[0]), body: Say.line(["Due today", Say.details(items[0])]), count: 1 } : { title: items.length + " " + Say.what(items, items.length) + " for Today", body: Say.names(items), count: items.length }; },
  // Late: [{ item, day, minute, on }] (on: the day it shows, today when left out).
  late(list) {
    if (list.length === 1) { const x = list[0]; return { title: "Late " + Say.what([x.item], 1) + ": " + I.title(x.item), body: Say.line(["Due " + Say.when(x.day, x.minute, x.on), Say.details(x.item)]), count: 1 }; }
    const items = list.map((x) => x.item); return { title: list.length + " Late " + Say.what(items, list.length), body: Say.names(items), count: list.length };
  },
};
function tellLate() {
  if (!db.settings.reminders) return;
  const date = Date.now(), told = prefs.lateTold || (prefs.lateTold = {});
  const late = P.agenda(db.items, clockNow()).tasks.filter((e) => e.state === "late" && !told[e.id]);
  for (const k of Object.keys(told)) if (told[k] < date - 3 * 864e5) delete told[k];
  if (!late.length) { savePrefs(); return; }
  for (const e of late) told[e.id] = date;
  savePrefs();
  const list = late.map((e) => ({ item: findItem(e.itemID), day: e.day, minute: e.minute })).filter((x) => x.item);
  if (list.length) sayNow(Object.assign({ id: "late|" + date }, Say.late(list)));
}
// A notification now, by the same way as reminders (the Mac, iPhone and Windows apps' own, or the browser's).
let nowNotices = [];
function sayNow(p) { nowNotices = nowNotices.filter((n) => n.date > Date.now() - 120e3).concat([Object.assign({ date: Date.now() + 1000 }, p)]); planReminders(); }
// Runs at the start of every minute and when the page comes back: updates the time, checks sleep, re-renders, plans reminders.
function tick() {
  const date = Date.now();
  repairClockIfNeeded(date);
  const newDay = dayOf(date) !== dayOf(now);
  const lastUse = Sleep.lastUse(sleepLog, date);
  now = date;
  if (newDay) cleanUp();
  // Like the app being open on iPhone: you count as here only if Routine is on screen and you
  // touched, typed, or scrolled in the last few minutes (a tab left open overnight doesn't count).
  if (document.visibilityState === "visible" && date - lastHere() < IDLE_MS) { checkSleep(lastUse); noteActivity(); }
  render();
  planReminders();
  if (reloadWhenIdle) reloadIfIdle();
}

// ---------- Reminders (while the page is open) and badge ----------
function planReminders() {
  updateBadge();
  clearTimeout(planReminders.timer);
  if (NATIVE) {
    // The Mac app schedules the next 60 reminders itself, so they ring even when the window is closed.
    const date = Date.now(), items = db.settings.reminders && nativePermission === "granted" ? remindersPlan(date).concat(nowNotices).filter((p) => p.date > date).map((p) => Object.assign({ id: p.id, date: deviceTime(p.date) }, notice(p))) : [];
    const text = JSON.stringify(items);
    if (text !== nativeSent) { nativeSent = text; toNative({ type: "reminders", items }); }
    return;
  }
  // The Windows app keeps the plan in its own timer, so a hidden WebView cannot delay every reminder.
  // An older .exe has no bridge and continues to use the browser path below.
  if (window.DeskWindows && typeof window.DeskWindows.schedule === "function") {
    const date = Date.now(), items = db.settings.reminders ? remindersPlan(date - 90e3).concat(nowNotices).filter((p) => !prefs.fired[p.id]).map((p) => Object.assign({ id: p.id, date: deviceTime(p.date) }, notice(p))) : [];
    window.DeskWindows.schedule(items); return;
  }
  if (!db.settings.reminders || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const date = Date.now(), planned = remindersPlan(date - 90e3).concat(nowNotices).sort((a, b) => a.date - b.date);
  for (const p of planned) if (p.date <= date && !prefs.fired[p.id]) { prefs.fired[p.id] = p.date; show(p); }
  for (const k of Object.keys(prefs.fired)) if (prefs.fired[k] < date - 3 * 864e5) delete prefs.fired[k];
  savePrefs();
  const next = planned.find((p) => p.date > date);
  if (next) planReminders.timer = setTimeout(planReminders, Math.min(next.date - date + 500, 30 * 60e3));
}
// A moment as the device's own clock shows it (the apps' timers run by it; time.js: Desk's own is the real time).
function deviceTime(t) { return t + (Date.deskOffset ? Date.deskOffset() : 0); }
// What a reminder says: with Hide Details on, only "Reminder", so nobody near the screen sees what it's about.
function notice(p) { return db.settings.hideText ? { title: (p.count || 1) > 1 ? p.count + " Reminders" : "Reminder", body: "" } : { title: p.title, body: p.body || "" }; }
// Shows one notification (through the service worker when possible, so tapping it opens the app).
function show(p) {
  const say = notice(p), opts = { body: say.body, tag: p.id, icon: Keys.icon };
  try { new Notification(say.title, opts); } catch (e) {}
}
// Every reminder from now on: [{ key, at, title, body }]. Same rules as the app's reminders.
// A late task's reminder comes again until you check it off, as often as you're rarely late on it: of its last 20
// times (before today), the share skipped, done over an hour after its time, or never checked off. Rarely late
// (under 1 in 5): every 30 minutes, 6 more times, since being late means you missed it. Sometimes (up to 3 in 5):
// every 2 hours, 3 more times. Usually late: no more, its time is only a rough plan and repeating would be noise.
// Too new to tell (under 3 times): as sometimes.
function followUps(item, today) {
  const s = item.schedule; let n = 0, late = 0;
  if (S.isHourly(s) || s.kind === "goal") return { times: 0, every: 0 };
  for (let o = 1; o <= 60 && n < 20; o++) {
    const d = addDays(today, -o);
    if (!S.occurs(s, d) || (s.kind === "repeating" && d < item.trackFrom) || I.wasPaused(item, d) || (item.createdAt && dDate(d, LONGEST_DAY) < item.createdAt)) continue;
    for (const slot of S.slots(s, d, db.wakes[d], LONGEST_DAY)) {
      if (slot.minute == null) continue;
      const e = I.entry(item, d, slot.key); n++;
      if (!e || e.kind !== "done" || e.at > dDate(d, slot.minute) + 3600e3) late++;
    }
  }
  const share = n < 3 ? 0.4 : late / n;
  return share < 0.2 ? { times: 6, every: 30 } : share <= 0.6 ? { times: 3, every: 120 } : { times: 0, every: 0 };
}
function remindersPlan(from) {
  // `from` only sets which reminders to list (the page looks back 90 s); the day itself is worked out for right now.
  const date = from, now = Math.max(from, Date.now()), today = dayOf(now), clock = makeClock(now, rulesAt(now));
  const dayEnds = dDate(clock.day, C.reminderEnd(clock)), out = [], anytime = {};
  // What each says: Say (above).
  for (const item of db.items) {
    // Every task at its time; a bill when its Remind Me asks, at its time or the day before (I.reminder).
    const reminder = I.reminder(item);
    if (!I.isActive(item) || reminder === "off") continue;
    const s = item.schedule;
    const days = S.isHourly(s) ? 3 : 9;
    for (let o = 0; o < days; o++) {
      const d = addDays(clock.day, o);
      if (!S.occurs(s, d)) continue;
      if (s.kind === "repeating" && d < item.trackFrom) continue;
      const isCurrent = d === clock.day, wake = isCurrent ? clock.wake : null;
      if (S.usesWake(s) && wake == null && reminder !== "dayBefore") continue;
      const end = isCurrent ? C.reminderEnd(clock) : LONGEST_DAY;
      const logged = S.isHourly(s) ? P.loggedSlots(item, d, clock) : new Set();
      let slots = S.slots(s, d, wake, end);
      // Hourly and minutely: one reminder for the turn that's next (a late one already had its reminder; the turns
      // after it wait for its check-off: P.currentTurn); on later days, the first turn.
      if (S.isHourly(s)) {
        if (isCurrent) { const n = s.fromDone ? P.fromDoneNext(item, clock) : P.currentTurn(item, clock); slots = n && (n.minute || 0) < end ? [n] : []; }
        else slots = slots.slice(0, 1);
      }
      for (const slot of slots) {
        if (S.isHourly(s)) { if (slot.key != null && logged.has(slot.key)) continue; }
        else if (P.entryAt(item, d, slot.key, clock)) continue;
        if (!isCurrent && S.isHourly(s) && C.isUp(clock) && slot.minute != null && dDate(d, slot.minute) <= dayEnds) continue;
        const occ = occurrenceID(item.id, d, slot.key);
        if (reminder === "dayBefore" && !S.isHourly(s)) {
          const fire = dDate(addDays(d, -1), slot.minute != null ? slot.minute : 540);
          if (fire > date) out.push(Object.assign({ id: "b|" + occ, date: fire }, Say.due(item, d, slot.minute, true)));
          continue;
        }
        if (slot.minute == null) { (anytime[d] = anytime[d] || []).push(item); continue; }
        const fire = dDate(d, slot.minute);
        if (fire > date) out.push(Object.assign({ id: "o|" + occ, date: fire }, Say.due(item, d, slot.minute, false)));
        // Again until it's checked off, as often as you're rarely late on it (followUps).
        const again = followUps(item, clock.day), late = Say.late([{ item, day: d, minute: slot.minute, on: d }]);
        for (let k = 1; k <= again.times && slot.minute + k * again.every < end; k++) {
          const at = fire + k * again.every * 60e3;
          if (at > date) out.push(Object.assign({ id: "f" + k + "|" + occ, date: at }, late));
        }
      }
    }
  }
  for (const [d, list] of Object.entries(anytime)) {
    const fire = dDate(d, 540);
    if (fire <= date) continue;
    out.push(Object.assign({ id: list.length === 1 ? "o|" + occurrenceID(list[0].id, d, null) : "a|" + d, date: fire }, Say.today(list)));
  }
  return out.sort((a, b) => a.date - b.date).slice(0, 60);
}
// Number on the app icon = items due now or late (where the browser supports badges).
let badgeSent = -1, wokeSent;
function updateBadge() {
  const c = clockNow();
  // Desk also learns when you woke up (it times Aims's and Belongings's daily reminders from it).
  if (window.parent !== window) { const w = lastWakeDate(); if (w !== wokeSent) { wokeSent = w; try { window.parent.postMessage({ shell: "woke", at: w }, "*"); } catch (e) {} } }
  const n = db.settings.badge ? P.agenda(db.items, c).tasks.filter((e) => P.needsAttention(e, c.now, c.day)).length : 0;
  // Inside Desk: the count goes to it (its Apps button and its icon, with every app's counts added).
  if (window.parent !== window) { if (n !== badgeSent) { badgeSent = n; try { window.parent.postMessage({ shell: "badge", count: n }, "*"); } catch (e) {} } return; }
  if (!NATIVE && !navigator.setAppBadge) return;
  if (NATIVE) { toNative({ type: "badge", count: n }); return; }
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- Time pickers: hour, minute, AM/PM ----------
// required: the hour carries `required`, so a label around the picker gets its " *" (look.js).
function timePicker(name, minute, required) {
  const h24 = Math.floor(minute / 60), m = minute % 60, pm = h24 >= 12, h12 = h24 % 12 || 12;
  let html = '<span data-tp="' + esc(name) + '"><select data-part="h" aria-label="Hour"' + (required ? " required" : "") + '>';
  if (HOUR24) for (let h = 0; h < 24; h++) html += '<option value="' + h + '"' + (h === h24 ? " selected" : "") + ">" + pad(h) + "</option>";
  else for (let h = 1; h <= 12; h++) html += "<option" + (h === h12 ? " selected" : "") + ">" + h + "</option>";
  html += '</select> : <select data-part="m" aria-label="Minute">';
  for (let k = 0; k < 60; k++) html += '<option value="' + k + '"' + (k === m ? " selected" : "") + ">" + pad(k) + "</option>";
  html += "</select>";
  if (!HOUR24) html += ' <select data-part="ap" aria-label="AM or PM"><option' + (pm ? "" : " selected") + ">AM</option><option" + (pm ? " selected" : "") + ">PM</option></select>";
  return html + "</span>";
}
// Reads a timePicker() back into minutes after midnight.
function readPicker(span) {
  const h = +span.querySelector('[data-part="h"]').value, m = +span.querySelector('[data-part="m"]').value, ap = span.querySelector('[data-part="ap"]');
  return ap ? ((h % 12) + (ap.value === "PM" ? 12 : 0)) * 60 + m : h * 60 + m;
}
// Select a duration without a giant list; retain the existing 18-hour limit.
// One menu, in words: "Right after waking", "5 min after waking" ... "18 hr after waking"
// (5-minute steps in the first hour, then 15). A time saved off these steps stays in the menu.
function wakeOffsetMenu(minutes, required) {
  const word = (v) => !v ? "Right after waking" : (v >= 60 ? Math.floor(v / 60) + " hr" + (v % 60 ? " " : "") : "") + (v % 60 ? v % 60 + " min" : "") + " after waking";
  const steps = [];
  for (let v = 0; v < 60; v += 5) steps.push(v);
  for (let v = 60; v <= 1080; v += 15) steps.push(v);
  if (!steps.includes(minutes)) { steps.push(minutes); steps.sort((a, b) => a - b); }
  return '<select data-f="offset" aria-label="Time after waking"' + (required ? " required" : "") + ">" + steps.map((v) => '<option value="' + v + '"' + (v === minutes ? " selected" : "") + ">" + word(v) + "</option>").join("") + "</select>";
}

