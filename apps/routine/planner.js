// Routine - planner.js
// Builds Today and Bills from the rules in model.js.
"use strict";

// ---------- Planner ----------
// NOW_MINUTES: a timed task says "Now" only during its own minute, then "1m late", "1h 5m late"...
const LATE_AFTER = 60, NOW_MINUTES = 1;
// Unique ID for one occurrence: item ID | day | slot.
const occurrenceID = (id, day, slot) => id + "|" + day + "|" + (slot == null ? "-" : String(slot));
// One row on Today or Bills (an "agenda entry") with all fields defaulted.
function entry(o) {
  return Object.assign({ id: "", itemID: "", title: "", day: "", slot: null, minute: null, state: "due", overdue: false, progress: 0, total: 0,
    snoozedUntil: null, logID: null, at: null, hourly: false, goal: false, deadline: null, deadlineKind: "time", windowStart: null,
    sortDate: Infinity, doneToday: false, isBill: false, goalPeriod: null, afterWake: false, today: null }, o);
}
// Done or skipped.
const isFinishedEntry = (e) => e.state === "done" || e.state === "skipped";
const P = {
  // "upcoming", "due" or "late" (late = LATE_AFTER minutes past due).
  timeState(due, now) { if (due > now) return "upcoming"; return now - due >= LATE_AFTER * 60e3 ? "late" : "due"; },
  // Everything for Today: { tasks: [...rows to do], done: [...rows done today] }, sorted like the app.
  agenda(items, clock) {
    const ag = { tasks: [], done: [], hasWakeItems: false };
    const cal = calendarClock(clock.now);
    for (const item of items) {
      if (item.deletedAt != null || item.paused) continue;
      const first = ag.tasks.length;
      if (I.hasCost(item)) { P.addBill(item, clock, cal, ag); for (let k = first; k < ag.tasks.length; k++) ag.tasks[k].today = cal.day; continue; }
      const s = item.schedule;
      if (S.usesWake(s) && !I.isFinished(item)) ag.hasWakeItems = true;
      // A day is a calendar day: after midnight it's the new date. Only items timed from waking up follow
      // your wake-up (the day of your latest wake-up time), so staying up late doesn't redo or lose them.
      const ck = S.usesWake(s) ? clock : Object.assign({}, cal, { usualDay: clock.usualDay });
      // Collect completions for the calendar and waking day; filter task rows below.
      if (s.kind !== "goal") for (const e of item.log) if (C.includes(clock, e) || C.includes(cal, e)) ag.done.push(P.doneRow(e, item));
      if (I.isFinished(item)) continue;
      if (s.kind === "goal") { P.addGoal(item, ck, ag); for (let k = first; k < ag.tasks.length; k++) ag.tasks[k].today = ck.day; continue; }
      const before = ag.tasks.length;
      if (S.isHourly(s)) P.addHourly(item, ck, ag);
      else { P.addOverdue(item, ck, ag); P.addToday(item, ck, ag); }
      if (ag.tasks.length === before) { const next = P.nextRow(item, ck, ck.day); if (next) ag.tasks.push(next); }
      // Countdowns ("Tomorrow", "2 days late") count from the row's own day: the calendar, or your wake-up day.
      for (let k = first; k < ag.tasks.length; k++) ag.tasks[k].today = ck.day;
    }
    // Ordinary task completions are for this waking day. Bills and goals keep their period behavior.
    // This only changes the display; history and scheduling remain unchanged.
    ag.done = ag.done.filter(e => e.isBill || e.goal || (Number.isFinite(e.at) && e.at >= clock.began && e.at <= clock.now + 60e3));
    ag.tasks.sort(P.listOrder);
    ag.done.sort((a, b) => (a.at || 0) - (b.at || 0));
    return ag;
  },
  // Rows for the Bills list: each bill's current or next payment.
  bills(items, now) {
    const clock = calendarClock(now), rows = [];
    for (const item of items) {
      if (!I.isActive(item) || !I.hasCost(item)) continue;
      if (I.isAnyDayBill(item)) { rows.push(entry({ id: item.id + "|info", itemID: item.id, title: I.title(item), day: clock.day, state: "info", isBill: true })); continue; }
      if (I.isAutopay(item)) {
        const row = P.nextRow(item, clock, addDays(clock.day, -1));
        if (row) { row.state = "info"; row.isBill = true; rows.push(row); }
        continue;
      }
      const ag = { tasks: [], done: [] };
      P.addOverdue(item, clock, ag);
      P.addToday(item, clock, ag);
      let pick = null;
      if (ag.tasks.length) pick = [...ag.tasks].sort(P.billOrder)[0];
      else if (ag.done.length) pick = ag.done[0];
      else pick = P.nextRow(item, clock, clock.day);
      if (pick) { pick.isBill = true; rows.push(pick); }
    }
    for (const r of rows) r.today = clock.day;
    return rows.sort(P.billOrder);
  },
  // Turns a log entry into a "Completed" row.
  doneRow(e, item) {
    return entry({ id: "log|" + e.id, itemID: item.id, title: I.title(item), day: e.day, slot: e.slot, state: e.kind === "done" ? "done" : "skipped",
      logID: e.id, at: e.at, hourly: S.isHourly(item.schedule) });
  },
  // From when a check-off counts for this occurrence.
  windowStart(previous, due, clock) { if (previous != null && previous < due) return previous; return clock.began < due ? clock.began : dStart(clock.day); },
  // Adds a bill's rows to the agenda.
  addBill(item, clock, cal, ag) {
    if (I.isAutopay(item) || I.isAnyDayBill(item)) return;
    for (const e of item.log) if (C.includes(clock, e) || C.includes(cal, e)) { const r = P.doneRow(e, item); r.isBill = true; ag.done.push(r); }
    if (I.isFinished(item)) return;
    const due = { tasks: [], done: [] };
    P.addOverdue(item, cal, due);
    P.addToday(item, cal, due);
    if (!due.tasks.length) { const n = P.nextRow(item, cal, cal.day); if (n) due.tasks.push(n); }
    for (const r of due.tasks) { r.isBill = true; ag.tasks.push(r); }
  },
  // Adds today's occurrences of a task.
  addToday(item, clock, ag) {
    const s = item.schedule, today = clock.day;
    if (!S.occurs(s, today)) return;
    if (s.kind === "repeating" && today < item.trackFrom) return;
    const waiting = S.usesWake(s) && clock.wake == null;
    let previous = null;
    for (const slot of S.slots(s, today, clock.wake, C.end(clock))) {
      const due = slot.minute != null ? dDate(today, slot.minute) : null;
      const before = previous;
      if (due != null) previous = due;
      if (P.entryAt(item, today, slot.key, clock)) continue;
      const e = entry({ id: occurrenceID(item.id, today, slot.key), itemID: item.id, title: I.title(item), day: today, slot: slot.key, minute: slot.minute });
      if (waiting) { e.state = "waiting"; e.sortDate = dEnd(today); ag.tasks.push(e); continue; }
      if (due != null) { e.state = P.timeState(due, clock.now); e.deadline = due; e.deadlineKind = "time"; e.windowStart = P.windowStart(before, due, clock); }
      else { e.deadline = dEnd(today); e.deadlineKind = "endOfDay"; e.windowStart = clock.began; }
      P.applySnooze(item, e, clock);
      e.sortDate = e.deadline != null ? e.deadline : dEnd(today);
      ag.tasks.push(e);
    }
  },
  // Adds missed occurrences from earlier days (only for items that carry over).
  addOverdue(item, clock, ag) {
    const s = item.schedule;
    if (!S.carriesOver(s)) return;
    const today = clock.day, yesterday = addDays(today, -1);
    let missed = null;
    if (s.kind === "once" || s.kind === "afterDone") missed = S.previousOccurrence(s, yesterday);
    else if (s.kind === "repeating") {
      const p = S.previousOccurrence(s, yesterday);
      if (p && p >= item.trackFrom) {
        const next = S.nextOccurrence(s, addDays(p, 1));
        if (next == null || next > today) missed = p;
      }
    }
    if (!missed) return;
    for (const slot of S.slots(s, missed, null)) {
      if (P.entryAt(item, missed, slot.key, clock)) continue;
      const e = entry({ id: occurrenceID(item.id, missed, slot.key), itemID: item.id, title: I.title(item), day: missed, slot: slot.key, minute: slot.minute, state: "late", overdue: true });
      e.deadline = slot.minute != null ? dDate(missed, slot.minute) : dEnd(missed);
      e.deadlineKind = "missed";
      P.applySnooze(item, e, clock);
      e.sortDate = e.deadline != null ? e.deadline : dEnd(missed);
      ag.tasks.push(e);
    }
  },
  // If "Later" was chosen for this row, moves it to that time.
  applySnooze(item, e, clock) {
    const z = I.snooze(item, e.day, e.slot);
    if (!z) return;
    if (z.until > clock.now) {
      e.state = "snoozed"; e.snoozedUntil = z.until; e.minute = minOfDay(z.until); e.deadline = z.until; e.deadlineKind = "time"; e.windowStart = null;
    } else if (!e.overdue) {
      e.minute = minOfDay(z.until); e.state = P.timeState(z.until, clock.now); e.deadline = z.until; e.deadlineKind = "time"; e.windowStart = null;
    }
  },
  // Adds the current turn of an hourly task.
  addHourly(item, clock, ag) {
    const s = item.schedule, today = clock.day;
    if (today < s.start || today < item.trackFrom) return;
    const rowID = item.id + "|hourly";
    if (S.usesWake(s) && clock.wake == null) {
      ag.tasks.push(entry({ id: rowID, itemID: item.id, title: I.title(item), day: today, slot: 0, state: "waiting", hourly: true, sortDate: dEnd(today) }));
      return;
    }
    if (s.fromDone) {
      const next = P.fromDoneNext(item, clock);
      if (!next || next.minute == null) return;
      const due = dDate(today, next.minute);
      const e = entry({ id: rowID, itemID: item.id, title: I.title(item), day: today, slot: next.key, minute: next.minute, state: P.timeState(due, clock.now), hourly: true });
      e.deadline = due; e.deadlineKind = "time";
      const checks = P.hourlyChecks(item, today, clock);
      const last = checks.length ? checks.reduce((a, b) => (b.at > a.at ? b : a)) : null;
      e.windowStart = P.windowStart(last ? last.at : C.wakeDate(clock), due, clock);
      P.applySnooze(item, e, clock);
      e.sortDate = e.deadline;
      ag.tasks.push(e);
      return;
    }
    const slots = S.slots(s, today, clock.wake, C.end(clock));
    const logged = P.loggedSlots(item, today, clock);
    let index = -1;
    let li = -1;
    for (let k = slots.length - 1; k >= 0; k--) if ((slots[k].minute || 0) <= clock.minute) { li = k; break; }
    if (li >= 0 && !logged.has(slots[li].key == null ? -1 : slots[li].key)) index = li;
    else index = slots.findIndex((x) => (x.minute || 0) > clock.minute && !logged.has(x.key == null ? -1 : x.key));
    if (index < 0 || slots[index].minute == null) return;
    const m = slots[index].minute, due = dDate(today, m);
    const e = entry({ id: rowID, itemID: item.id, title: I.title(item), day: today, slot: slots[index].key, minute: m, state: P.timeState(due, clock.now), hourly: true });
    e.deadline = due; e.deadlineKind = "time";
    let previous = C.wakeDate(clock);
    if (index > 0 && slots[index - 1].minute != null) previous = dDate(today, slots[index - 1].minute);
    e.windowStart = P.windowStart(previous, due, clock);
    P.applySnooze(item, e, clock);
    e.sortDate = e.deadline;
    ag.tasks.push(e);
  },
  // True if this occurrence was already done or skipped.
  // Which day a check-off counts for. Wake-based items: anything checked since you woke up counts for today,
  // and anything before it doesn't, whatever day it was saved under (e.g. a device that briefly thought a new day had started).
  checkDay(item, e, clock) {
    if (!clock || clock.wake == null || !S.usesWake(item.schedule)) return e.day;
    if (e.at >= clock.began && e.at <= clock.now + 60e3) return clock.day;
    // Saved under today (or later) but done before you woke up: it was for the day before, not this one.
    if (e.at < clock.began && e.day >= clock.day) return addDays(clock.day, -1);
    return e.day;
  },
  // The check-off for one occurrence (see checkDay), or null.
  entryAt(item, day, slot, clock) {
    if (!clock || clock.wake == null || !S.usesWake(item.schedule)) return I.entry(item, day, slot);
    for (let k = item.log.length - 1; k >= 0; k--) { const e = item.log[k]; if (P.checkDay(item, e, clock) === day && sameSlot(e.slot, slot)) return e; }
    return null;
  },
  isLogged(item, day, slot, clock) {
    if (S.isHourly(item.schedule) && slot != null) return P.hourlyChecks(item, day, clock).some((e) => e.slot === slot);
    return P.entryAt(item, day, slot, clock) != null;
  },
  // Set of slot keys already done today for an hourly item.
  loggedSlots(item, day, clock) { return new Set(P.hourlyChecks(item, day, clock).map((e) => e.slot).filter((x) => x != null)); },
  // Today's check-offs of an hourly item.
  hourlyChecks(item, day, clock) {
    const since = S.usesWake(item.schedule) && day === clock.day ? clock.began : null;
    return item.log.filter((e) => P.checkDay(item, e, clock) === day && e.slot != null && !(since != null && e.at < since));
  },
  // Next turn of a "repeat after completion" hourly item.
  fromDoneNext(item, clock) {
    const s = item.schedule, today = clock.day;
    const first = S.slots(s, today, clock.wake, C.end(clock))[0];
    if (!first || first.minute == null) return null;
    const checks = P.hourlyChecks(item, today, clock);
    const key = (checks.length ? Math.max(...checks.map((e) => e.slot)) : -1) + 1;
    let minute = first.minute;
    if (checks.length) { const last = checks.reduce((a, b) => (b.at > a.at ? b : a)); minute = minutesUntil(today, last.at) + Math.max(1, s.every) * 60; }
    if (minute >= C.end(clock)) return null;
    return { key, minute };
  },
  // Everything about an "any day" task (3 times a week, 4 times a month) on one day, in one place:
  // Today, the badge, reminders and checking off all read it, so they always agree. Days are calendar days.
  // - Always the number you set ("0 of 4"). A week or month it was added partway through is a free start:
  //   it never asks for every day that's left and is never behind (added on the 30th: "0 of 4", no rush).
  // - doneToday: checked off today. Once a day is enough, unless it couldn't be finished that way (mustToday).
  // - mustToday: what's left needs every day that's left, today included (2 to go, 2 days left).
  // - behind: fewer done than there should be by now. Only changes the order.
  goalState(item, today) {
    const s = item.schedule, [lo, hi] = S.goalRange(s, today), target = s.goalCount;
    // Counted from the day it was added (or started counting, if that's earlier).
    const first = [item.createdAt ? dayOf(item.createdAt) : null, item.trackFrom].filter(Boolean).sort()[0] || lo;
    // A week or month it didn't fully have (added partway, or paused for part of it) never rushes you.
    let partial = s.goalPeriod !== "day" && first > lo;
    if (s.goalPeriod !== "day" && !partial && item.pauses.length) for (let d = lo; d < today && !partial; d = addDays(d, 1)) partial = I.wasPaused(item, d);
    const checks = item.log.filter((e) => e.kind === "done" && e.day >= lo && e.day <= hi);
    const todayChecks = checks.filter((e) => e.day === today);
    const count = checks.length, left = Math.max(0, target - count), daysLeft = dIndex(hi) - dIndex(today) + 1;
    const length = dIndex(hi) - dIndex(lo) + 1, elapsed = dIndex(today) - dIndex(lo) + 1;
    const met = count >= target, pace = Math.floor(target * elapsed / length);
    const latest = checks.length ? checks.reduce((a, b) => (b.at > a.at ? b : a)) : null;
    return {
      lo, hi, count, target, left, daysLeft, met, partial, checks, todayChecks, latest,
      doneToday: s.goalPeriod !== "day" && todayChecks.length > 0,
      mustToday: !met && !partial && s.goalPeriod !== "day" && left >= daysLeft,
      behind: !met && !partial && count < pace
    };
  },
  // True if checking off an "any day" task on this day would count (not done enough, not done today already).
  goalOpen(item, day) {
    const g = P.goalState(item, day);
    if (g.met) return false;
    return item.schedule.goalPeriod === "day" || !g.doneToday || g.mustToday;
  },
  // Adds an "any day" row: Any Time while it's open today, Completed once it's done for today,
  // Coming Up once the week or month is done (back when the next one starts).
  addGoal(item, clock, ag) {
    const s = item.schedule, today = clock.day, g = P.goalState(item, today);
    const e = entry({ id: item.id + "|goal", itemID: item.id, title: I.title(item), day: today, minute: s.times.length ? s.times[0] : null,
      progress: Math.min(g.count, g.target), total: g.target, goal: true, goalPeriod: s.goalPeriod });
    // Must be done today: counts down to midnight like any task for today. Otherwise to the end of the week or month.
    e.deadline = g.mustToday ? dEnd(today) : dEnd(g.hi); e.deadlineKind = "period";
    e.windowStart = dStart(g.lo); e.sortDate = e.deadline;
    e.behind = g.behind; e.mustToday = g.mustToday;
    e.logID = g.latest ? g.latest.id : null; e.logDay = g.latest ? g.latest.day : null;
    e.todayLogIDs = [];
    if (g.met && !g.todayChecks.length) {
      // Done for this week or month: comes back when the next one starts.
      const next = addDays(g.hi, 1);
      Object.assign(e, { id: item.id + "|goal|" + next, day: next, state: "future", deadline: dStart(next), deadlineKind: "later", sortDate: dStart(next), progress: 0 });
      ag.tasks.push(e);
      return;
    }
    if (g.met || (g.doneToday && !g.mustToday)) {
      // Unchecking it takes back today's check-offs (even two from different devices), so it always leaves Completed.
      // Times a day are each their own: unchecking takes back the last one.
      e.state = "done"; e.at = g.latest ? g.latest.at : null; e.doneToday = !g.met;
      e.todayLogIDs = s.goalPeriod === "day" ? [] : g.todayChecks.map((x) => x.id);
      ag.done.push(e);
    } else ag.tasks.push(e);
  },
  // The next future occurrence, for "Coming Up".
  nextRow(item, clock, day) {
    const s = item.schedule;
    let from = addDays(day, 1);
    if (s.kind === "repeating") from = maxDay(from, item.trackFrom);
    let found = null;
    for (let k = 0; k < 60; k++) {
      const d = S.nextOccurrence(s, from);
      if (!d) return null;
      const slots = S.slots(s, d, null);
      if (S.isHourly(s) || !slots.length) { found = [d, slots[0] || { key: S.isHourly(s) ? 0 : null, minute: null }]; break; }
      const open = slots.find((x) => !P.entryAt(item, d, x.key, clock));
      if (open) { found = [d, open]; break; }
      from = addDays(d, 1);
    }
    if (!found) return null;
    const [d, slot] = found;
    const e = entry({ id: occurrenceID(item.id, d, slot.key), itemID: item.id, title: I.title(item), day: d, slot: slot.key, minute: slot.minute, state: "future", hourly: S.isHourly(s) });
    const due = slot.minute != null ? dDate(d, slot.minute) : dEnd(d);
    e.deadline = due; e.deadlineKind = "later"; e.windowStart = P.previousTime(item, d); e.sortDate = due;
    // Timed from waking up: the next one comes after your next wake-up, which may be later today (not "Tomorrow").
    e.afterWake = S.usesWake(s);
    // Comes at the next wake-up, so before anything dated: order these by how long after waking.
    if (e.afterWake) e.sortDate = dDate(d, s.afterWaking || 0);
    return e;
  },
  // When the previous occurrence was due.
  previousTime(item, d) {
    const s = item.schedule;
    if (s.kind === "repeating") {
      const p = S.previousOccurrence(s, addDays(d, -1));
      if (p) { const sl = S.slots(s, p, null); const last = sl[sl.length - 1]; return last && last.minute != null ? dDate(p, last.minute) : dEnd(p); }
      return dStart(item.trackFrom);
    }
    if (s.kind === "afterDone") { const l = I.lastDone(item); return l ? l.at : item.createdAt; }
    return item.createdAt;
  },
  // No set time: today's tasks without a time and "any day" tasks (3 times a month...), not done yet.
  // They have their own group on Today, Any Time, above Up Next.
  // From an earlier day and still not done: its own group on Today, Overdue, at the top.
  isOverdue(e) { return !!e.overdue && !isFinishedEntry(e) && e.state !== "snoozed" && e.state !== "future" && e.state !== "waiting"; },
  isAnyTime(e) { return !isFinishedEntry(e) && !e.isBill && (e.state === "due" || e.state === "upcoming") && (e.goal || e.deadlineKind === "endOfDay"); },
  // Sort group: no set time first, then due now, then waiting for wake-up, then future.
  rank(e) { if (e.state === "waiting") return 1; if (e.state === "future") return 3; return 0; },
  // Order of rows on Today: by rank, then anytime items first, then by due time.
  // Any Time: today's first (with "any day" ones that must be done today), then "any day" ones that are behind,
  // then the ones with the closest end (this week before this month).
  listOrder(a, b) {
    const l = P.rank(a), r = P.rank(b);
    if (l !== r) return l - r;
    const aa = P.isAnyTime(a) ? 0 : 1, ba = P.isAnyTime(b) ? 0 : 1;
    if (l === 0 && aa !== ba) return aa - ba;
    if (l === 0 && aa === 0) {
      const ag = a.goal && !a.mustToday ? (a.behind ? 1 : 2) : 0, bg = b.goal && !b.mustToday ? (b.behind ? 1 : 2) : 0;
      if (ag !== bg) return ag - bg;
    }
    // Coming Up: by day, and on the same day things at wake-up come before set times.
    if (l === 3 && a.day !== b.day) return a.day < b.day ? -1 : 1;
    if (l === 3 && !!a.afterWake !== !!b.afterWake) return a.afterWake ? -1 : 1;
    if (a.sortDate !== b.sortDate) return a.sortDate < b.sortDate ? -1 : 1;
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  },
  // Sort order for bills: late first, then by due date, then by name.
  billOrder(a, b) {
    if (a.sortDate !== b.sortDate) return a.sortDate < b.sortDate ? -1 : 1;
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  },
  // The latest a "Later" can go: before the next one comes (and by midnight if it doesn't carry over).
  laterLimit(e, item, clock) {
    const s = item.schedule;
    let limit = Infinity;
    if (s.kind === "repeating") {
      const same = S.slots(s, e.day, e.day === clock.day ? clock.wake : null, C.end(clock));
      const next = e.slot != null ? same.find((x) => (x.key == null ? -1 : x.key) > e.slot) : null;
      if (next && next.minute != null) limit = dDate(e.day, next.minute);
      else {
        const nd = S.nextOccurrence(s, addDays(e.day, 1));
        if (nd) { const f = S.slots(s, nd, null)[0]; limit = dDate(nd, f && f.minute != null ? f.minute : 0); }
      }
      if (!S.carriesOver(s)) limit = Math.min(limit, dEnd(e.day));
    }
    return limit;
  },
  // The quick "Later" choices (In 1 Hour, In 3 Hours, This Evening, Tomorrow Morning) that still fit before the next turn.
  laterOptions(e, item, clock) {
    if (e.goal || isFinishedEntry(e)) return [];
    if (e.state === "info" || e.state === "future" || e.state === "waiting") return [];
    const now = clock.now, limit = P.laterLimit(e, item, clock);
    let c;
    // Bills are about days, not hours.
    if (e.isBill) { const t = dayOf(now); c = [["Tomorrow", dDate(addDays(t, 1), 9 * 60)], ["In 3 Days", dDate(addDays(t, 3), 9 * 60)], ["Next Week", dDate(addDays(t, 7), 9 * 60)]]; }
    else {
      c = [["In 1 Hour", now + 3600e3], ["In 3 Hours", now + 3 * 3600e3]];
      if (clock.minute < 18 * 60) c.push(["This Evening", dDate(clock.day, 19 * 60)]);
      c.push(["Tomorrow Morning", dDate(addDays(clock.day, 1), 9 * 60)]);
    }
    // Only times after it's due (putting off a 6 PM task "In 1 Hour" at 4 PM would make it earlier).
    const floor = e.deadlineKind === "time" && e.deadline != null && e.state !== "late" ? Math.max(now, e.deadline) : now;
    return c.filter((x) => x[1] > floor && x[1] < limit).map((x) => ({ label: x[0], date: x[1] }));
  },
  // The countdown text for a row, like "in 20m" or "2 days late", with a tone (now/late/normal).
  label(e, now, today) { if (e.today) today = e.today; return e.isBill ? P.billCountdown(e, now, today) : P.countdown(e, now, today); },
  // Due now or late. These are bold and counted on the Today tab.
  needsAttention(e, now, today) { const l = P.label(e, now, today); return !!l && (l.tone === "now" || l.tone === "late"); },
  // Countdown for bills, in days ("Today", "Tomorrow", "3 days late").
  billCountdown(e, now, today) {
    if (["info", "done", "skipped", "waiting"].includes(e.state)) return null;
    if (e.state === "snoozed") return P.countdown(e, now, today);
    if (e.goal) return null;
    const away = dIndex(e.day) - dIndex(today);
    if (away < 0) return { text: Format.days(-away) + " late", tone: "late" };
    if (away === 0) return { text: "Today", tone: "now" };
    if (away === 1) return { text: "Tomorrow", tone: "normal" };
    return { text: "In " + Format.days(away), tone: "normal" };
  },
  // Countdown for tasks, in minutes/hours/days.
  countdown(e, now, today) {
    if (e.deadline == null) return null;
    if (e.state === "skipped" || e.state === "waiting") return null;
    if (e.state === "done") return null;
    const calm = e.state === "info" || e.state === "done";
    const seconds = (e.deadline - now) / 1000;
    const left = Math.ceil(seconds / 60), lateBy = Math.floor(-seconds / 60);
    if (seconds <= 0 && e.deadlineKind !== "later") {
      if (e.deadlineKind === "time" && lateBy < NOW_MINUTES) return { text: "Now", tone: calm ? "calm" : "now" };
      return { text: Format.span(Math.max(lateBy, 1)) + " late", tone: calm ? "calm" : "late" };
    }
    const tone = calm ? "calm" : "normal";
    switch (e.deadlineKind) {
      case "time": return { text: "In " + Format.span(left), tone };
      case "endOfDay": return null;
      case "period": {
        const lastDay = dayOf(e.deadline - 1000);
        const days = dIndex(lastDay) - dIndex(dayOf(now)) + 1;
        if (days > 1) return { text: Format.days(days) + " left", tone };
        return { text: Format.span(left) + " left", tone };
      }
      case "missed": return { text: Format.span(Math.max(lateBy, 1)) + " late", tone: calm ? "calm" : "late" };
      case "later": {
        const days = dIndex(e.day) - dIndex(today);
        // Timed from waking up: the next wake-up may be later today, so not "Tomorrow".
        if (e.afterWake && days <= 1) return { text: "After waking", tone };
        if (e.minute != null && seconds > 0 && seconds < 86400) return { text: "In " + Format.span(left), tone };
        if (days <= 0) return { text: "Today", tone };
        if (days === 1) return { text: "Tomorrow", tone };
        return { text: "In " + Format.days(days), tone };
      }
    }
    return null;
  }
};

// ---------- Money ----------
// Year total: every bill counted for all 12 months of this year (January to December),
// not only from the month it was added. Paused and deleted bills are left out.
const Money = {
  // All ISO days from a to b, inclusive.
  daysBetween(a, b) { const out = []; for (let k = dIndex(a); k <= dIndex(b); k++) out.push(dFromIndex(k)); return out; },
  // True if a repeating bill is due on day d.
  onRepeat(d, s, anchor) {
    const n = Math.max(1, s.every);
    switch (s.unit) {
      case "hour": return true;
      case "day": return mod(dIndex(d) - dIndex(anchor), n) === 0;
      case "week": {
        const wd = s.kind === "repeating" ? S.effectiveWeekdays(s) : [weekday(anchor)];
        const weeks = Math.trunc((dIndex(monday(d)) - dIndex(monday(anchor))) / 7);
        return mod(weeks, n) === 0 && wd.includes(weekday(d));
      }
      default: {
        // Monthly and yearly, like S.monthHits: its days of the month (1, 10 and 20), or a weekday (the 2nd Monday),
        // its months for yearly ones; else the start's day.
        const mi = monthIndex(d), [y, m] = dParts(d), at = (s.kind === "repeating" && s.nth) ? S.nthWeekday(mi, s.nth.n, s.nth.wd) : null;
        if (s.unit === "month") {
          if (mod(mi - monthIndex(anchor), n) !== 0) return false;
          if (at) return d === at;
          if (s.kind === "repeating" && s.monthDays && s.monthDays.length) return s.monthDays.includes(dParts(d)[2]);
          return d === inMonth(mi, dParts(anchor)[2]);
        }
        if (mod(y - dParts(anchor)[0], n) !== 0) return false;
        const months = s.kind === "repeating" && s.months && s.months.length ? s.months : [dParts(anchor)[1]];
        return months.includes(m) && d === (at || inMonth(mi, dParts(anchor)[2]));
      }
    }
  },
  // Payments of one bill in the month starting at `first`.
  payments(item, first) {
    const s = item.schedule, last = lastOfMonth(first), month = Money.daysBetween(first, last);
    switch (s.kind) {
      case "once": return s.start >= first && s.start <= last ? 1 : 0;
      case "repeating": return month.filter((d) => Money.onRepeat(d, s, s.start)).length;
      case "afterDone": {
        if (s.unit === "hour") return month.length * Math.max(1, Math.floor(24 / Math.max(1, s.every)));
        return month.filter((d) => Money.onRepeat(d, s, s.nextDue || s.start)).length;
      }
      case "goal": {
        if (s.goalPeriod === "day") return s.goalCount * month.length;
        if (s.goalPeriod === "week") return s.goalCount * month.filter((d) => S.goalRange(s, d)[0] === d).length;
        return s.goalCount;
      }
    }
    return 0;
  },
  // One bill's cost for all 12 months of this year (January to December, like the year total), paused or not; 0
  // for a one-time bill, which has no yearly cost.
  yearOf(item, now) {
    if (!I.hasCost(item) || item.schedule.kind === "once") return 0;
    const year = dParts(dayOf(now))[0]; let n = 0;
    for (let m = 1; m <= 12; m++) n += Money.payments(item, mkDay(year, m, 1));
    return Math.round(n * item.cost * 100) / 100;
  },
  // Bill totals for every month of this year (paused and finished bills left out).
  yearMonths(items, now) {
    const today = dayOf(now), year = dParts(today)[0];
    const bills = items.filter((i) => i.deletedAt == null && I.hasCost(i) && !i.paused && !I.isFinished(i));
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const first = mkDay(year, m, 1);
      let amount = 0, payments = 0;
      for (const b of bills) { const n = Money.payments(b, first); amount += n * b.cost; payments += n; }
      out.push({ month: monthIndex(first), first, amount: Math.round(amount * 100) / 100, payments });
    }
    return out;
  }
};

if (typeof module !== "undefined") module.exports = { mkDay, dayOf, addDays, dDate, weekday, addMonths, S, I, P, C, Sleep, Money, Format, makeClock, calendarClock, newItem, newSchedule, parseAmount, minOfDay, dIndex, uid };
