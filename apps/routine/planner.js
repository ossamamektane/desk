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
    logID: null, at: null, hourly: false, deadline: null, deadlineKind: "time", windowStart: null,
    sortDate: Infinity, isBill: false, afterWake: false, today: null }, o);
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
      // Bills are planned like tasks (a day and a time, or after waking); one that pays itself isn't on Today.
      const bill = I.hasCost(item);
      if (bill && I.isAutomatic(item)) continue;
      const s = item.schedule;
      if (S.usesWake(s) && !I.isFinished(item)) ag.hasWakeItems = true;
      // A day is a calendar day: after midnight it's the new date. Only items timed from waking up follow
      // your wake-up (the day of your latest wake-up time), so staying up late doesn't redo or lose them.
      const ck = S.usesWake(s) ? clock : Object.assign({}, cal, { usualDay: clock.usualDay });
      // Collect completions for the calendar and waking day; filter task rows below.
      // Each knows its own day ("was due Tue" only when done on a later one: after midnight, before sleeping, it's still the wake-up day).
      for (const e of item.log) if (C.includes(clock, e) || C.includes(cal, e)) ag.done.push(Object.assign(P.doneRow(e, item), { isBill: bill, today: ck.day }));
      if (I.isFinished(item)) continue;
      const before = ag.tasks.length;
      if (S.isHourly(s)) P.addHourly(item, ck, ag);
      else { P.addOverdue(item, ck, ag); P.addToday(item, ck, ag); }
      if (ag.tasks.length === before) { const next = P.nextRow(item, ck, ck.day); if (next) ag.tasks.push(next); }
      // Countdowns ("Tomorrow", "2 days late") count from the row's own day: the calendar, or your wake-up day.
      for (let k = first; k < ag.tasks.length; k++) { ag.tasks[k].today = ck.day; ag.tasks[k].isBill = bill; }
    }
    // Completions are for this waking day. This only changes the display; history and scheduling remain unchanged.
    ag.done = ag.done.filter(e => (Number.isFinite(e.at) && e.at >= clock.began && e.at <= clock.now + 60e3));
    ag.tasks.sort(P.listOrder);
    ag.done.sort((a, b) => (a.at || 0) - (b.at || 0));
    return ag;
  },
  // Rows for the Bills list: each bill's current or next payment.
  bills(items, live) {
    const cal = calendarClock(live.now), rows = [];
    for (const item of items) {
      if (!I.isActive(item) || !I.hasCost(item)) continue;
      // Same day as on Today: your wake-up day for a bill timed from waking, else the calendar.
      const clock = S.usesWake(item.schedule) ? live : Object.assign({}, cal, { usualDay: live.usualDay });
      let pick = null;
      if (I.isAnyDayBill(item)) pick = entry({ id: item.id + "|info", itemID: item.id, title: I.title(item), day: clock.day, state: "info" });
      else if (I.isAutopay(item)) { pick = P.nextRow(item, clock, addDays(clock.day, -1)); if (pick) pick.state = "info"; }
      else {
        const ag = { tasks: [], done: [] };
        P.addOverdue(item, clock, ag);
        P.addToday(item, clock, ag);
        pick = ag.tasks.length ? [...ag.tasks].sort(P.billOrder)[0] : P.nextRow(item, clock, clock.day);
      }
      if (pick) { pick.isBill = true; pick.today = clock.day; rows.push(pick); }
    }
    return rows.sort(P.billOrder);
  },
  // Turns a log entry into a "Completed" row.
  doneRow(e, item) {
    return entry({ id: "log|" + e.id, itemID: item.id, title: I.title(item), day: e.day, slot: e.slot, state: e.kind === "done" ? "done" : "skipped",
      logID: e.id, at: e.at, hourly: S.isHourly(item.schedule) });
  },
  // From when a check-off counts for this occurrence.
  windowStart(previous, due, clock) { if (previous != null && previous < due) return previous; return clock.began < due ? clock.began : dStart(clock.day); },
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
      e.sortDate = e.deadline != null ? e.deadline : dEnd(missed);
      ag.tasks.push(e);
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
      e.sortDate = e.deadline;
      ag.tasks.push(e);
      return;
    }
    const turn = P.currentTurn(item, clock);
    if (!turn) return;
    const due = dDate(today, turn.minute);
    const e = entry({ id: rowID, itemID: item.id, title: I.title(item), day: today, slot: turn.key, minute: turn.minute, state: P.timeState(due, clock.now), hourly: true });
    e.deadline = due; e.deadlineKind = "time";
    e.windowStart = P.windowStart(turn.previous != null ? dDate(today, turn.previous) : C.wakeDate(clock), due, clock);
    e.sortDate = e.deadline;
    ag.tasks.push(e);
  },
  // The turn of an hourly or minutely task (not Repeat After Completion) on Today. Late is late: the first turn
  // since the last check-off that's due stays, late, until it's checked; the turns after it don't replace it or
  // remind again. Checking it counts for every turn missed meanwhile (the latest due one is logged: key), so the
  // next is the one after now. A turn that ended before the task was made doesn't count. Nothing due: the next turn.
  // { key, minute (due since), previous (the turn before it, for the countdown's start) }, or null (none left today).
  currentTurn(item, clock) {
    const s = item.schedule, today = clock.day, slots = S.slots(s, today, clock.wake, C.end(clock)).filter((x) => x.minute != null);
    const logged = P.loggedSlots(item, today, clock), made = item.createdAt ? minutesUntil(today, item.createdAt) : -Infinity, step = S.step(s);
    let last = -1; slots.forEach((x, k) => { if (logged.has(x.key == null ? -1 : x.key)) last = k; });
    const open = slots.map((x, k) => ({ x, k })).filter((o) => o.k > last && o.x.minute + step > made);
    const due = open.filter((o) => o.x.minute <= clock.minute);
    const first = due.length ? due[0] : open[0];
    if (!first) return null;
    const key = due.length ? due[due.length - 1].x.key : first.x.key;
    return { key, minute: first.x.minute, previous: first.k > 0 ? slots[first.k - 1].minute : null };
  },
  // True if this occurrence was already done or skipped.
  // Which day a check-off counts for. Wake-based items: anything checked since you woke up counts for today,
  // and anything before it doesn't, whatever day it was saved under (e.g. a device that briefly thought a new day had started).
  checkDay(item, e, clock) {
    if (!clock || clock.wake == null || !S.usesWake(item.schedule) || e.ahead) return e.day;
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
    if (checks.length) { const last = checks.reduce((a, b) => (b.at > a.at ? b : a)); minute = minutesUntil(today, last.at) + S.step(s); }
    if (minute >= C.end(clock)) return null;
    return { key, minute };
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
  // From an earlier day and still not done: its own group on Today, Overdue, at the top.
  isOverdue(e) { return !!e.overdue && !isFinishedEntry(e) && e.state !== "future" && e.state !== "waiting"; },
  // Sort group: due now, then waiting for wake-up, then future.
  rank(e) { if (e.state === "waiting") return 1; if (e.state === "future") return 3; return 0; },
  // Order of rows on Today: by rank, then by due time.
  listOrder(a, b) {
    const l = P.rank(a), r = P.rank(b);
    if (l !== r) return l - r;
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
  // The countdown text for a row, like "in 20m" or "2 days late", with a tone (now/late/normal).
  label(e, now, today) { if (e.today) today = e.today; return P.countdown(e, now, today); },
  // Due now or late. These are bold and counted on the Today tab.
  needsAttention(e, now, today) { const l = P.label(e, now, today); return !!l && (l.tone === "now" || l.tone === "late"); },
  // Countdown in days ("Today", "Tomorrow", "3 days late"), for bills that pay themselves (nothing to do at a time).
  billCountdown(e, now, today) {
    if (["info", "done", "skipped", "waiting"].includes(e.state)) return null;
    const away = dIndex(e.day) - dIndex(today);
    if (away < 0) return { text: Format.days(-away) + " late", tone: "late" };
    if (away === 0) return { text: "Today", tone: "now" };
    if (away === 1) return { text: "Tomorrow", tone: "normal" };
    return { text: "In " + Format.days(away), tone: "normal" };
  },
  // Countdown for tasks and bills, in minutes/hours/days.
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
      case "hour": case "minute": return true;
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
      case "goal": {
        if (s.goalPeriod === "day") return s.goalCount * month.length;
        if (s.goalPeriod === "week") return s.goalCount * month.filter((d) => S.goalRange(s, d)[0] === d).length;
        return s.goalCount;
      }
      case "afterDone": {
        if (S.inDay(s.unit)) return month.length * Math.max(1, Math.floor(1440 / S.step(s)));
        return month.filter((d) => Money.onRepeat(d, s, s.nextDue || s.start)).length;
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
