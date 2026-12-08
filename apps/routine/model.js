// Routine - model.js
// The rules, with no access to the page: days, schedules, items, the "day you're living" clock,
// "Did you sleep?" detection. The planner and bill totals are in planner.js.
// It's a port of the iPhone app's Swift Model folder (Day, DayClock, Schedule, Item, Planner, SleepCheck, Money),
// so it behaves the same. Read README.md first; it explains the short names (S, I, C, P) and the data.
"use strict";

// ---------- Day (ISO "YYYY-MM-DD") ----------
const pad = (n, w = 2) => String(n).padStart(w, "0");
// True for leap years (Feb has 29 days).
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// How many days month m (1-12) has in year y.
function daysIn(y, m) { return m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31; }
// Modulo that never returns a negative number (mod(-1, 7) = 6).
function mod(a, b) { const r = a % b; return r < 0 ? r + b : r; }
// Builds an ISO day string from year, month, day. Out-of-range month/day are clamped, so Jan 31 + 1 month = Feb 28.
function mkDay(y, m, d) {
  m = Math.min(Math.max(m, 1), 12);
  d = Math.min(Math.max(d, 1), daysIn(y, m));
  return pad(y, 4) + "-" + pad(m) + "-" + pad(d);
}
// Splits "2026-11-26" into [2026, 11, 26].
function dParts(iso) { return [+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10)]; }
// True if the value is a real ISO day string (rejects "2026-02-30", null, etc.).
function validDay(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = dParts(iso);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}
// Day number since 1970-01-01. Lets us compare and subtract days without time zones getting in the way.
function dIndex(iso) { const [y, m, d] = dParts(iso); const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return Math.round(t.getTime() / 864e5); }
// The opposite of dIndex: day number -> ISO day string.
function dFromIndex(n) { const t = new Date(n * 864e5); return mkDay(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
// The local calendar day (ISO string) that a timestamp (ms) falls on.
function dayOf(ms) { const t = new Date(ms); return mkDay(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
// Moves an ISO day forward (or back, with a negative n) by n days.
function addDays(iso, n) { return dFromIndex(dIndex(iso) + n); }
function weekday(iso) { return mod(dIndex(iso) + 4, 7) + 1; } // 1 = Sunday ... 7 = Saturday
// The Monday of the week this day is in.
function monday(iso) { return addDays(iso, -((weekday(iso) + 5) % 7)); }
// Months since year 0 (year * 12 + month - 1). Used to step and compare months.
function monthIndex(iso) { const [y, m] = dParts(iso); return y * 12 + (m - 1); }
// Day `day` of month index `mi`, clamped to the month's length.
function inMonth(mi, day) { const y = Math.floor(mi / 12); return mkDay(y, mi - y * 12 + 1, day); }
// Same day of the month, n months later (clamped: Jan 31 + 1 = Feb 28).
function addMonths(iso, n) { return inMonth(monthIndex(iso) + n, dParts(iso)[2]); }
// The 1st of this day's month.
function firstOfMonth(iso) { const [y, m] = dParts(iso); return mkDay(y, m, 1); }
// The last day of this day's month.
function lastOfMonth(iso) { const [y, m] = dParts(iso); return mkDay(y, m, daysIn(y, m)); }
// A timestamp (ms) for a clock time on a day. minutes = minutes after midnight; 1500 means 1:00 AM the next day.
function dDate(iso, minutes = 0) {
  const m = Math.max(minutes, 0);
  const base = m >= 1440 ? addDays(iso, Math.floor(m / 1440)) : iso;
  const inDay = m % 1440;
  const [y, mo, d] = dParts(base);
  const t = new Date(2000, 0, 1, 0, 0, 0, 0);
  t.setFullYear(y, mo - 1, d);
  t.setHours(Math.floor(inDay / 60), inDay % 60, 0, 0);
  return t.getTime();
}
// Minutes after local midnight for a timestamp (0-1439).
function minOfDay(ms) { const t = new Date(ms); return t.getHours() * 60 + t.getMinutes(); }
// Minutes from the start of day `iso` until timestamp `ms` (can be over 1440 after midnight).
function minutesUntil(iso, ms) { return (dIndex(dayOf(ms)) - dIndex(iso)) * 1440 + minOfDay(ms); }
// Timestamp of local midnight at the start of a day.
const dStart = (iso) => dDate(iso, 0);
// Timestamp of noon on a day. Used when formatting a date, so DST changes can't shift it to another day.
const dNoon = (iso) => dDate(iso, 720);
// Timestamp of midnight at the end of a day (start of the next one).
const dEnd = (iso) => dStart(addDays(iso, 1));
// The later of two ISO days (ISO strings compare correctly as text).
const maxDay = (a, b) => (a > b ? a : b);
// The earlier of two ISO days.
const minDay = (a, b) => (a < b ? a : b);
// First day of the week for the user's locale: 1 = Sunday, 2 = Monday. Used for "this week".
const FIRST_WEEKDAY = (() => {
  try {
    const l = new Intl.Locale(typeof navigator !== "undefined" ? navigator.language : "en-US");
    const w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo;
    if (w && w.firstDay) return (w.firstDay % 7) + 1;
  } catch (e) {}
  return 1;
})();

// ---------- Format ----------
let HOUR24 = false; // set from Settings (24-Hour Time)
const LOC = typeof navigator !== "undefined" ? navigator.language : "en-US";
const Format = {
  // Minutes after midnight -> "9:00 AM" or "09:00" (follows the 24-Hour Time setting).
  time(minutes) { return new Date(dDate(dayOf(Date.now()), minutes)).toLocaleTimeString(LOC, { hour: "numeric", minute: "2-digit", hourCycle: HOUR24 ? "h23" : "h12" }); },
  // Timestamp -> clock time, like time().
  timeMs(ms) { return new Date(ms).toLocaleTimeString(LOC, { hour: "numeric", minute: "2-digit", hourCycle: HOUR24 ? "h23" : "h12" }); },
  // ISO day -> short date like "Thu, Nov 26".
  day(iso) { return new Date(dNoon(iso)).toLocaleDateString(LOC, { weekday: "short", month: "short", day: "numeric" }); },
  // "Nov 28" (for buttons like "Undo Nov 28").
  shortDay(iso) { return new Date(dNoon(iso)).toLocaleDateString(LOC, { month: "short", day: "numeric" }); },
  // "Today", "Tomorrow", "Yesterday" or a short date.
  relative(iso, today) {
    const n = dIndex(iso) - dIndex(today);
    if (n === 0) return "Today";
    if (n === 1) return "Tomorrow";
    if (n === -1) return "Yesterday";
    if (n >= 2 && n <= 6) return new Date(dNoon(iso)).toLocaleDateString(LOC, { weekday: "long" });
    return Format.day(iso);
  },
  // Amount -> money text, like the other apps' ("249 MAD", "12.50 MAD"): the number, then the currency's code.
  // Cents only when there are some.
  money(amount, code) {
    const cents = Math.round(amount * 100) % 100 !== 0;
    try { return new Intl.NumberFormat(LOC, { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 }).format(amount) + " " + code; }
    catch (e) { return amount.toFixed(cents ? 2 : 0) + " " + code; }
  },
  // Currency symbol only, like "$" or "MAD". Shown next to the Amount field.
  symbol(code) {
    try { return new Intl.NumberFormat(LOC, { style: "currency", currency: code }).formatToParts(0).find((p) => p.type === "currency").value; }
    catch (e) { return code; }
  },
  // How long you've been up, like "5h 20m".
  span(minutes) {
    const m = Math.max(0, minutes);
    if (m >= 1440) return Format.days(Math.floor(m / 1440));
    if (m < 60) return m + "m";
    const h = Math.floor(m / 60), r = m % 60;
    return r ? h + "h " + r + "m" : h + "h";
  },
  // "1 day" / "3 days".
  days(n) { return n + (n === 1 ? " day" : " days"); },
  // A length of time in words, like "15 min", "2 hr", "1 hr 30 min".
  duration(minutes) {
    const h = Math.floor(minutes / 60), r = minutes % 60;
    const parts = [];
    if (h) parts.push(h + " hr");
    if (r || !h) parts.push(r + " min");
    return parts.join(", ");
  },
  // Weekday numbers (1 = Sun) -> "Mon, Wed, Fri" in the user's language.
  weekdays(days) {
    const set = new Set(days);
    if (set.size === 5 && [2, 3, 4, 5, 6].every((d) => set.has(d))) return "weekdays";
    if (set.size === 2 && set.has(1) && set.has(7)) return "weekends";
    const sym = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return [...days].sort((a, b) => mod(a - FIRST_WEEKDAY, 7) - mod(b - FIRST_WEEKDAY, 7)).filter((d) => d >= 1 && d <= 7).map((d) => sym[d - 1]).join(", ");
  },
  // "first Sunday", "last Friday" (for monthly and yearly items).
  nth(x) {
    const ord = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth", "-1": "last" }[x.n];
    return ord + " " + new Date(2001, 0, 7 + x.wd - 1, 12).toLocaleDateString(LOC, { weekday: "long" });
  },
  // "Twice a week", "3 times a month", ... for "any day" bills.
  goal(count, period) {
    const t = count === 1 ? "Once" : count === 2 ? "Twice" : count + " times";
    return t + " a " + period;
  },
  // "Every day", "Every 2 weeks", ...
  every(n, unit) {
    const names = { minute: "minute", hour: "hour", day: "day", week: "week", month: "month", year: "year" };
    return n === 1 ? "Every " + names[unit] : "Every " + n + " " + names[unit] + "s";
  },
  // Joins words like a sentence: "a, b and c" (uses the locale's own list format).
  list(arr) {
    try { return new Intl.ListFormat(LOC, { type: "conjunction" }).format(arr); } catch (e) { return arr.join(", "); }
  }
};

// ---------- Schedule ----------
function newSchedule(today) {
  return { kind: "repeating", every: 1, unit: "day", start: today, times: [], weekdays: [], afterWaking: null,
    nextDue: null, nextDueTime: null, fromDone: false, goalCount: 3, goalPeriod: "week", monthDays: [], months: [], nth: null };
}
const S = {
  // Repeats within a day: every few hours, or every few minutes (unit "minute").
  inDay: (unit) => unit === "hour" || unit === "minute",
  isHourly: (s) => s.kind === "repeating" && S.inDay(s.unit),
  // Minutes from one turn to the next of one that repeats within a day.
  step: (s) => Math.max(1, s.every) * (s.unit === "minute" ? 1 : 60),
  // The most Every can be: each repeat stops where the next one takes over, so every choice means something of its
  // own: up to 59 minutes (60 is Hourly), 12 hours (more fits a waking day only once: Daily), 6 days (7 is Weekly),
  // 4 weeks, 11 months (12 is Yearly), 99 years.
  maxEvery: (unit) => ({ minute: 59, hour: 12, day: 6, week: 4, month: 11, year: 99 })[unit] || 999,
  // Can be timed from when you wake up: every task with a day (not "any day" ones, not after-completion hourly ones, which count from the last check-off).
  supportsWake: (s) => s.kind === "repeating" || s.kind === "once" || (s.kind === "afterDone" && !S.inDay(s.unit)),
  // Is actually timed from waking up ("After I Wake Up" is on).
  usesWake: (s) => S.supportsWake(s) && s.afterWaking != null,
  // Weekdays a weekly item happens on; if none were picked, the start day's weekday.
  effectiveWeekdays: (s) => (s.weekdays.length ? s.weekdays : [weekday(s.start)]),
  // Happens every single day.
  isEveryDay(s) {
    if (s.kind !== "repeating" || s.every !== 1) return false;
    return s.unit === "day" || (s.unit === "week" && S.effectiveWeekdays(s).length === 7);
  },
  // If missed, stays on Today as overdue (true) or just disappears at the end of the day (false).
  carriesOver(s) {
    if (s.kind === "once" || s.kind === "afterDone") return true;
    if (s.kind === "goal") return false;
    if (S.inDay(s.unit)) return false;
    if (s.unit === "day") return s.every > 1;
    return true;
  },
  // Cleans up a schedule: fills defaults, clamps numbers, sorts times, drops fields that don't apply to its kind. Run before saving.
  normalized(src) {
    const s = JSON.parse(JSON.stringify(src));
    s.every = Math.min(Math.max(Math.round(+s.every || 1), 1), 999);
    if (s.kind === "repeating" || s.kind === "afterDone") {
      // A whole hour of minutes is hourly, whole weeks of days weekly (from the AI or older data); then the limit.
      if (s.unit === "minute" && s.every % 60 === 0) { s.unit = "hour"; s.every /= 60; }
      if (s.unit === "day" && s.every % 7 === 0) { s.unit = "week"; s.every /= 7; }
      s.every = Math.min(s.every, S.maxEvery(s.unit));
    }
    s.times = [...new Set((s.times || []).filter((t) => t >= 0 && t < 1440))].sort((a, b) => a - b);
    s.weekdays = [...new Set((s.weekdays || []).filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b);
    s.goalCount = Math.min(Math.max(Math.round(+s.goalCount || 1), 1), 99);
    // Monthly: chosen days (1-31) or "On the first Sunday" (nth); yearly: chosen months (1-12).
    s.monthDays = [...new Set((s.monthDays || []).filter((d) => d >= 1 && d <= 31))].sort((a, b) => a - b);
    s.months = [...new Set((s.months || []).filter((m) => m >= 1 && m <= 12))].sort((a, b) => a - b);
    s.nth = s.nth && [1, 2, 3, 4, 5, -1].includes(s.nth.n) && s.nth.wd >= 1 && s.nth.wd <= 7 ? { n: s.nth.n, wd: s.nth.wd } : null;
    if (s.nextDueTime != null && !(s.nextDueTime >= 0 && s.nextDueTime < 1440)) s.nextDueTime = null;
    switch (s.kind) {
      case "repeating":
        if (S.inDay(s.unit)) s.times = s.times.slice(0, 1);
        if (s.unit === "week") { if (!s.weekdays.length) s.weekdays = [weekday(s.start)]; } else s.weekdays = [];
        if (s.unit !== "month") s.monthDays = [];
        if (s.unit !== "year") s.months = [];
        if (s.unit !== "month" && s.unit !== "year") s.nth = null;
        if (s.nth) s.monthDays = [];
        s.nextDue = null; s.nextDueTime = null;
        break;
      case "afterDone":
        s.times = s.times.slice(0, 1); s.weekdays = [];
        if (s.nextDue == null) s.nextDue = s.start;
        if (!S.inDay(s.unit) && !s.times.length) s.nextDueTime = null;
        break;
      default:
        s.times = s.times.slice(0, 1); s.weekdays = []; s.nextDue = null; s.nextDueTime = null;
    }
    if (s.kind !== "repeating") { s.monthDays = []; s.months = []; s.nth = null; }
    if (!S.isHourly(s)) s.fromDone = false;
    if (s.afterWaking != null) s.afterWaking = Math.min(Math.max(s.afterWaking, 0), 18 * 60);
    if (!S.supportsWake(s)) s.afterWaking = null;
    if (s.afterWaking != null && !S.inDay(s.unit)) s.times = [];
    return s;
  },
  // True if the item is due on day d.
  occurs(s, d) {
    switch (s.kind) {
      case "goal": return false;
      case "once": return d === s.start;
      case "afterDone": return d === (s.nextDue || s.start);
    }
    if (d < s.start) return false;
    const n = Math.max(1, s.every);
    switch (s.unit) {
      case "hour": case "minute": return true;
      case "day": return (dIndex(d) - dIndex(s.start)) % n === 0;
      case "week": {
        const weeks = Math.trunc((dIndex(monday(d)) - dIndex(monday(s.start))) / 7);
        return weeks % n === 0 && S.effectiveWeekdays(s).includes(weekday(d));
      }
      default: return S.monthHits(s, monthIndex(d)).includes(d);
    }
  },
  // The "n"th weekday wd (1 = Sun) of month mi (n = -1: the last one), or null if that month has none.
  nthWeekday(mi, n, wd) {
    const y = Math.floor(mi / 12), m = mi - y * 12 + 1, len = daysIn(y, m);
    let day;
    if (n > 0) day = 1 + mod(wd - weekday(mkDay(y, m, 1)), 7) + 7 * (n - 1);
    else day = len - mod(weekday(mkDay(y, m, len)) - wd, 7);
    return day >= 1 && day <= len ? mkDay(y, m, day) : null;
  },
  // Monthly and yearly items: the days due in month mi (sorted), counting "every n months/years" and the start date.
  monthHits(s, mi) {
    const n = Math.max(1, s.every), start = monthIndex(s.start), startDay = dParts(s.start)[2];
    if (mi < start) return [];
    let out;
    if (s.unit === "month") {
      if ((mi - start) % n !== 0) return [];
      if (s.nth) out = [S.nthWeekday(mi, s.nth.n, s.nth.wd)];
      else if (s.monthDays && s.monthDays.length) { const y = Math.floor(mi / 12), m = mi - y * 12 + 1; out = s.monthDays.filter((d) => d <= daysIn(y, m)).map((d) => mkDay(y, m, d)); }
      else out = [inMonth(mi, startDay)];
    } else {
      const y = Math.floor(mi / 12), m = mi - y * 12 + 1, sy = Math.floor(start / 12);
      if ((y - sy) % n !== 0) return [];
      const months = s.months && s.months.length ? s.months : [dParts(s.start)[1]];
      if (!months.includes(m)) return [];
      out = [s.nth ? S.nthWeekday(mi, s.nth.n, s.nth.wd) : inMonth(mi, startDay)];
    }
    return out.filter((d) => d && d >= s.start);
  },
  // The first day on or after d that the item is due, or null if never again.
  nextOccurrence(s, d) {
    switch (s.kind) {
      case "goal": return null;
      case "once": return s.start >= d ? s.start : null;
      case "afterDone": { const due = s.nextDue || s.start; return due >= d ? due : null; }
    }
    const from = maxDay(d, s.start);
    const n = Math.max(1, s.every);
    switch (s.unit) {
      case "hour": case "minute": return from;
      case "day": { const k = Math.trunc((dIndex(from) - dIndex(s.start) + n - 1) / n); return addDays(s.start, k * n); }
      case "week":
        for (let o = 0; o < 7 * n + 7; o++) { const c = addDays(from, o); if (S.occurs(s, c)) return c; }
        return null;
      default: {
        // Walks month by month (at most 400 years ahead).
        for (let mi = monthIndex(from), i = 0; i < 4800; i++, mi++) { const hit = S.monthHits(s, mi).find((c) => c >= from); if (hit) return hit; }
        return null;
      }
    }
  },
  // The last day on or before d that the item was due, or null.
  previousOccurrence(s, d) {
    switch (s.kind) {
      case "goal": return null;
      case "once": return s.start <= d ? s.start : null;
      case "afterDone": { const due = s.nextDue || s.start; return due <= d ? due : null; }
    }
    if (d < s.start) return null;
    const n = Math.max(1, s.every);
    switch (s.unit) {
      case "hour": case "minute": return d;
      case "day": { const k = Math.trunc((dIndex(d) - dIndex(s.start)) / n); return addDays(s.start, k * n); }
      case "week":
        for (let o = 0; o < 7 * n + 7; o++) {
          const c = addDays(d, -o);
          if (c < s.start) return null;
          if (S.occurs(s, c)) return c;
        }
        return null;
      default: {
        for (let mi = monthIndex(d), i = 0; i < 4800 && mi >= monthIndex(s.start); i++, mi--) { const hit = S.monthHits(s, mi).filter((c) => c <= d).pop(); if (hit) return hit; }
        return null;
      }
    }
  },
  // The times an item is due on a day. Each slot = { key, minute }; key tells several times on one day apart.
  slots(s, day, wake, end) {
    switch (s.kind) {
      case "goal": return [];
      case "once": case "afterDone":
        if (s.afterWaking != null) return [{ key: null, minute: wake != null ? wake + s.afterWaking : null }];
        return [{ key: null, minute: s.nextDueTime != null ? s.nextDueTime : (s.times.length ? s.times[0] : null) }];
    }
    if (S.inDay(s.unit)) {
      let first;
      if (s.afterWaking != null) { if (wake == null) return []; first = wake + s.afterWaking; }
      else first = s.times.length ? s.times[0] : 8 * 60;
      const limit = end != null ? end : (wake != null ? wake + 1440 : 1440);
      return S.hourlySlots(first, S.step(s), limit);
    }
    if (s.afterWaking != null) return [{ key: null, minute: wake != null ? wake + s.afterWaking : null }];
    if (!s.times.length) return [{ key: null, minute: null }];
    return s.times.map((t) => ({ key: t, minute: t }));
  },
  // Every `step` minutes from minute `first` until `end` (at most one a minute for a day and a half).
  hourlySlots(first, step, end) {
    step = Math.max(1, step); const out = [];
    let minute = first, k = 0;
    while (minute < end && k < 2160) { out.push({ key: k, minute }); minute += step; k++; }
    return out;
  },
  // For "any day" bills: [first day, last day] of the day/week/month that d is in.
  goalRange(s, d) {
    if (s.goalPeriod === "day") return [d, d];
    if (s.goalPeriod === "week") { const first = addDays(d, -mod(weekday(d) - FIRST_WEEKDAY, 7)); return [first, addDays(first, 6)]; }
    return [firstOfMonth(d), lastOfMonth(d)];
  },
  // For "after completion" items: moves the next due date forward from when it was done.
  advanceAfterDone(s, date, day) {
    const n = Math.max(1, s.every);
    const from = day || dayOf(date);
    switch (s.unit) {
      case "hour": case "minute": { const next = date + S.step(s) * 60e3; s.nextDue = dayOf(next); s.nextDueTime = minOfDay(next); return; }
      case "day": s.nextDue = addDays(from, n); break;
      case "week": s.nextDue = addDays(from, 7 * n); break;
      case "month": s.nextDue = addMonths(from, n); break;
      case "year": s.nextDue = addMonths(from, 12 * n); break;
    }
    if (!s.times.length) s.nextDueTime = null;
    else if (dayOf(date) === from) s.nextDueTime = minOfDay(date);
  },
  // "when you wake up" or "2h after waking".
  wakeWords: (s) => (s.afterWaking === 0 ? "when you wake up" : Format.duration(s.afterWaking) + " after waking"),
  // The full schedule in words, like "Every day at 9:00 AM". Shown under each task.
  summary(s) {
    switch (s.kind) {
      case "goal": return Format.goal(s.goalCount, s.goalPeriod) + " · " + (s.goalPeriod === "day" ? "any time" : "any day");
      case "once": { let t = "Once · " + Format.day(s.start); if (s.afterWaking != null) t += " · " + S.wakeWords(s); else if (s.times.length) t += " · " + Format.time(s.times[0]); return t; }
      case "afterDone": { let t = Format.every(s.every, s.unit); if (s.afterWaking != null) t += " · " + S.wakeWords(s); else if (!S.inDay(s.unit) && s.times.length) t += " · " + Format.time(s.times[0]); return t; }
    }
    const parts = [];
    const wd = S.effectiveWeekdays(s), set = new Set(wd);
    if (s.unit === "week") {
      if (s.every === 1 && wd.length === 7) parts.push("Every day");
      else if (s.every === 1 && set.size === 5 && [2, 3, 4, 5, 6].every((d) => set.has(d))) parts.push("Every weekday");
      else if (s.every === 1 && set.size === 2 && set.has(1) && set.has(7)) parts.push("Every weekend");
      else if (s.every === 1) parts.push("Every " + Format.weekdays(wd));
      else { parts.push(Format.every(s.every, s.unit)); parts.push(Format.weekdays(wd)); }
    } else if (s.unit === "month") {
      parts.push(Format.every(s.every, s.unit));
      if (s.nth) parts.push(Format.nth(s.nth));
      else { const days = s.monthDays && s.monthDays.length ? s.monthDays : [dParts(s.start)[2]]; parts.push((days.length > 1 ? "days " : "day ") + Format.list(days.map(String))); }
    } else if (s.unit === "year") {
      parts.push(Format.every(s.every, s.unit));
      const months = s.months && s.months.length ? s.months : [dParts(s.start)[1]], day = dParts(s.start)[2];
      const name = (m, opts) => new Date(2001, m - 1, s.nth ? 1 : Math.min(day, daysIn(2001, m)), 12).toLocaleDateString(LOC, opts);
      if (s.nth) parts.push(Format.nth(s.nth) + " of " + Format.list(months.map((m) => name(m, { month: "short" }))));
      else parts.push(Format.list(months.map((m) => name(m, { month: "short", day: "numeric" }))));
    }
    else parts.push(Format.every(s.every, s.unit));
    if (S.inDay(s.unit)) {
      if (s.afterWaking != null) parts.push(s.afterWaking === 0 ? "after waking" : Format.duration(s.afterWaking) + " after waking");
      else parts.push("from " + Format.time(s.times.length ? s.times[0] : 8 * 60));
    } else if (s.afterWaking != null) parts.push(S.wakeWords(s));
    else if (s.times.length) parts.push(Format.list(s.times.map(Format.time)));
    return parts.join(" · ");
  },
  // A shorter schedule in words, used after the due date on Today.
  shortSummary(s) {
    switch (s.kind) {
      case "once": return null;
      case "goal": return Format.goal(s.goalCount, s.goalPeriod);
      case "afterDone": return Format.every(s.every, s.unit);
    }
    if (s.fromDone) return Format.every(s.every, s.unit);
    if (s.unit === "week" && s.every === 1) {
      const wd = S.effectiveWeekdays(s), set = new Set(wd);
      if (set.size === 7) return "Every day";
      if (set.size === 5 && [2, 3, 4, 5, 6].every((d) => set.has(d))) return "Every weekday";
      if (set.size === 2 && set.has(1) && set.has(7)) return "Every weekend";
      return "Every " + Format.weekdays(wd);
    }
    return Format.every(s.every, s.unit);
  }
};

// ---------- Item ----------
const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().toUpperCase() : Date.now().toString(36) + Math.random().toString(36).slice(2));
// A blank task. Every saved item has exactly these fields (see README for what each means).
function newItem(now) {
  const today = dayOf(now);
  return { id: uid(), title: "", notes: "", schedule: newSchedule(today), cost: null, autopay: false, reminder: "onTime",
    paused: false, pauses: [], trackFrom: today, log: [], logGone: [], snoozes: [], steps: [], stepLog: [], createdAt: now, modifiedAt: now, deletedAt: null };
}
// True if two slot keys are the same (null and undefined count as the same).
const sameSlot = (a, b) => (a == null ? null : a) === (b == null ? null : b);
const I = {
  // Has an amount, which makes it a bill instead of a task.
  hasCost: (i) => (i.cost || 0) > 0,
  // A bill that pays itself on its due date ("Payment: Automatic").
  isAutopay: (i) => I.hasCost(i) && i.autopay && (i.schedule.kind === "repeating" || i.schedule.kind === "once"),
  // A bill paid any day in a period ("Every month, any day").
  // How the money leaves: the method's names (menu, details line) and whether it pays itself.
  PAYMENTS: {
    autoRenew: { name: "Auto-Renew", short: "Auto-renew", auto: true },
    directDebit: { name: "Direct Debit", short: "Direct debit", auto: true },
    standingOrder: { name: "Standing Order", short: "Standing order", auto: true },
    cash: { name: "Cash", short: "Cash", auto: false },
    card: { name: "Card", short: "Card", auto: false },
    transfer: { name: "Bank Transfer", short: "Bank transfer", auto: false },
    mobile: { name: "Mobile Payment", short: "Mobile payment", auto: false }
  },
  // The bill's payment method, or a sensible one for bills saved before methods existed.
  payment: (i) => (I.PAYMENTS[i.payment] ? i.payment : i.autopay ? "autoRenew" : "cash"),
  // Paid by hand but counted as paid on its date without a check-off (everyday spending like coffee).
  // Counted without a check-off, though you pay it by hand (a set date with Count as Paid, or any day: there's no date to pay it on).
  isCounted: (i) => (I.isAutopay(i) && !I.PAYMENTS[I.payment(i)].auto) || I.isAnyDayBill(i),
  // Any day (3 times a week, any day): bills only, always counted as paid (there's no date to pay it on), no time.
  isAnyDayBill: (i) => I.hasCost(i) && i.schedule.kind === "goal",
  // When it reminds you: a task always at its time (that's what its time is for; Settings › Reminders turns them all
  // off); a bill as its Remind Me says (off, onTime, dayBefore), never an any-day one (no date to remind about).
  reminder: (i) => (!I.hasCost(i) ? "onTime" : I.isAnyDayBill(i) ? "off" : i.reminder || "off"),
  // Bills that need nothing from you: they pay themselves or are counted. Never on Today; they remind you only if asked.
  isAutomatic: (i) => I.isAutopay(i) || I.isAnyDayBill(i),
  // A one-time item that's been done or skipped.
  isFinished: (i) => i.schedule.kind === "once" && i.log.some((e) => e.day === i.schedule.start),
  // Not deleted, not paused, not finished: shows up on Today.
  isActive: (i) => i.deletedAt == null && !i.paused && !I.isFinished(i),
  // The name to show ("Untitled" if empty).
  title: (i) => (i.title || "").trim() || "Untitled",
  // The log entry (done or skipped) for one occurrence, or null.
  // Steps (Shave, then Cold Shower; a bill's shopping list): checked one by one on Today; done (paid) with the last.
  steps: (i) => i.steps || [],
  // True if step k of one occurrence (day, slot) is checked.
  stepDone: (i, day, slot, k) => (i.stepLog || []).some((e) => e.step === k && e.day === day && sameSlot(e.slot, slot)),
  entry(i, day, slot) { for (let k = i.log.length - 1; k >= 0; k--) { const e = i.log[k]; if (e.day === day && sameSlot(e.slot, slot)) return e; } return null; },
  // The "Later" for one occurrence, or null.
  // How many times it was done between two days (inclusive).
  doneCount: (i, lo, hi) => i.log.filter((e) => e.kind === "done" && e.day >= lo && e.day <= hi).length,
  // The most recent "done" log entry, or null.
  lastDone(i) { let b = null; for (const e of i.log) if (e.kind === "done" && (!b || e.at > b.at)) b = e; return b; },
  // Pauses or resumes, remembering when, so paused days aren't counted as missed.
  setPaused(i, pause, day) {
    if (pause === i.paused) return;
    i.paused = pause;
    if (pause) {
      i.pauses.push({ start: day, end: null });
      if (i.pauses.length > 24) i.pauses.splice(0, i.pauses.length - 24);
    } else {
      i.trackFrom = day;
      let idx = -1;
      for (let k = i.pauses.length - 1; k >= 0; k--) if (i.pauses[k].end == null) { idx = k; break; }
      if (idx >= 0) i.pauses[idx].end = maxDay(day, i.pauses[idx].start);
      else i.pauses.push({ start: "0001-01-01", end: day });
    }
  },
  // True if the item was paused on day d.
  wasPaused(i, d) {
    for (const span of i.pauses) {
      let end = span.end;
      if (end == null && !i.paused) end = maxDay(i.trackFrom, span.start);
      if (d >= span.start && (end == null || d < end)) return true;
    }
    if (i.paused && !i.pauses.some((p) => p.end == null)) return true;
    return false;
  },
  // Keeps saved data small: log entries from the last 400 days (150 at most) and Laters from the last day.
  trimHistory(i, now) {
    const oldest = now - 400 * 864e5;
    i.log = i.log.filter((e) => e.at >= oldest);
    if (i.log.length > 150) { i.log.sort((a, b) => a.at - b.at); i.log.splice(0, i.log.length - 150); }
    i.snoozes = i.snoozes.filter((z) => z.until >= now - 864e5);
    i.stepLog = (i.stepLog || []).filter((e) => e.at >= now - 3 * 864e5); // steps only matter while their task is open
  },
  // Removes log entries and Laters dated in the future (e.g. after the clock was set back).
  forgetFuture(i, now) {
    const limit = now + 60e3;
    let changed = false;
    const future = i.log.filter((e) => e.at > limit);
    if (future.length) {
      if (i.schedule.kind === "afterDone") {
        const first = future.reduce((a, b) => (b.at < a.at ? b : a));
        if (first.previousDue) { i.schedule.nextDue = first.previousDue; i.schedule.nextDueTime = first.previousDueTime; }
      }
      i.log = i.log.filter((e) => e.at <= limit);
      changed = true;
    }
    const n = i.snoozes.length;
    i.snoozes = i.snoozes.filter((z) => z.until <= now + 400 * 864e5);
    if (n !== i.snoozes.length) changed = true;
    const today = dayOf(now);
    if (i.modifiedAt > limit && i.trackFrom > today) { i.trackFrom = today; changed = true; }
    if (i.createdAt > limit) { i.createdAt = now; changed = true; }
    return changed;
  }
};
// Accepts amounts typed with "." or "," (and Arabic digits), like the app.
function parseAmount(input) {
  let text = "";
  for (const ch of String(input)) {
    const c = ch.codePointAt(0);
    if (c >= 0x30 && c <= 0x39) text += ch;
    else if (c >= 0x660 && c <= 0x669) text += String(c - 0x660);
    else if (c >= 0x6f0 && c <= 0x6f9) text += String(c - 0x6f0);
    else if (ch === "." || ch === "," || ch === "٫") text += ".";
  }
  const last = text.lastIndexOf(".");
  if (last >= 0) {
    const whole = text.slice(0, last).replace(/\./g, "");
    let fraction = text.slice(last + 1);
    const count = (text.match(/\./g) || []).length;
    const dec = (1.1).toLocaleString(LOC).charAt(1);
    const typed = [...String(input)].reverse().find((c) => c === "." || c === "," || c === "٫") || ".";
    if (count === 1 && fraction.length === 3 && typed !== dec && typed !== "٫") return +(whole + fraction);
    if (!fraction) fraction = "0";
    return +((whole || "0") + "." + fraction);
  }
  return text ? +text : null;
}

// ---------- DayClock ----------
const DEFAULT_DAY = 16 * 60, LONGEST_DAY = 24 * 60;
// A day you're living lasts until you set a new wake-up time, or at most MAX_DAY minutes after waking.
const MAX_DAY = 36 * 60;
// The "day you're living": the day of your latest wake-up time. It never ends on its own after midnight;
// it changes only when a new wake-up time is set (or after MAX_DAY), so nothing resets by surprise.
function makeClock(now, rules) {
  const today = dayOf(now), nowMinute = minOfDay(now), usual = rules.usualDay;
  let best = null, lastEnd = 0;
  for (let b = 0; b <= 2; b++) {
    const d = addDays(today, -b), w = rules.wakes[d];
    if (w == null) continue;
    const began = dDate(d, w);
    if (began > now + 600e3) continue;
    if (now - began >= MAX_DAY * 60e3) { lastEnd = Math.max(lastEnd, began + MAX_DAY * 60e3); continue; }
    if (!best || began > best.began) best = { d, w, b, began };
  }
  if (best) return { day: best.d, minute: nowMinute + 1440 * best.b, wake: best.w, upSince: null, began: best.began, now, usualDay: usual };
  return { day: today, minute: nowMinute, wake: null, upSince: null, began: Math.min(Math.max(dStart(today), lastEnd), now), now, usualDay: usual };
}
// A plain clock that follows the calendar, for bills (bills don't care when you sleep).
function calendarClock(now) { const today = dayOf(now); return { day: today, minute: minOfDay(now), wake: null, upSince: null, began: dStart(today), now, usualDay: DEFAULT_DAY }; }
const C = {
  // A wake-up time is set for today.
  isUp: (c) => c.wake != null,
  // It's after midnight but still "today" because you haven't slept.
  isPastMidnight: (c) => c.minute >= 1440,
  // Timestamp of today's wake-up, or null.
  wakeDate: (c) => (c.wake != null ? dDate(c.day, c.wake) : null),
  // When you got up (stayed up overnight counts from the earlier time).
  upDate: (c) => (c.upSince != null ? c.upSince : C.wakeDate(c)),
  // Minutes since you got up.
  minutesUp(c) { const s = C.upDate(c); return s == null ? 0 : Math.max(0, Math.floor((c.now - s) / 60e3)); },
  // Last minute of the day you're living (a day never lasts more than LONGEST_DAY).
  end: (c) => (c.wake != null ? c.wake + LONGEST_DAY : 1440),
  // After this minute no more reminders today (around when your day usually ends).
  reminderEnd(c) { if (c.wake == null) return 1440; return Math.min(Math.max(c.wake + c.usualDay, c.minute + 120), c.wake + LONGEST_DAY); },
  // True if log entry e belongs to the day you're living.
  includes(c, e) { if (e.at > c.now + 60e3) return false; return e.at >= c.began || (e.day === c.day && e.at >= dStart(c.day) && c.began - e.at < 12 * 3600e3); }
};

// ---------- SleepCheck ----------
const Sleep = {
  quietGap: 3 * 3600e3, shortestDay: 10 * 3600e3, defaultWake: 8 * 60, shortestLearnedDay: 4 * 60, longestLearnedDay: 30 * 60, remembered: 9,
  // Empty sleep log. See SleepLog in the iPhone app's SleepCheck.swift.
  newLog: () => ({ spans: [], question: null, wakeMinutes: [], dayLengths: [], stillUpAt: null, upSince: null, used: false, dismissedAt: null, sleeps: [], awakeGaps: [], bias: 0, quietUntil: null }),
  // Records that you're using the app right now (best clue that you're awake). Returns true if it changed.
  note(log, now) {
    let changed = false;
    const before = log.spans.length;
    log.spans = log.spans.filter((s) => s.start <= now + 600e3);
    if (log.spans.length !== before) changed = true;
    const last = log.spans[log.spans.length - 1];
    if (last && now >= last.start && now - last.end < 15 * 60e3) {
      if (now - last.end >= 60e3) { last.end = now; changed = true; }
    } else {
      log.spans.push({ start: now, end: now });
      log.spans.sort((a, b) => a.start - b.start);
      changed = true;
    }
    const kept = log.spans.length;
    log.spans = log.spans.filter((s) => s.end >= now - 4 * 864e5);
    if (log.spans.length > 300) log.spans.splice(0, log.spans.length - 300);
    if (log.spans.length !== kept) changed = true;
    return changed;
  },
  // When you last used the app before now, or null.
  lastUse(log, now) {
    for (let k = log.spans.length - 1; k >= 0; k--) if (log.spans[k].start <= now) return Math.min(log.spans[k].end, now);
    return null;
  },
  // Remembers a wake-up time so Routine learns your usual one.
  learnWake(log, date) { log.wakeMinutes.push(minOfDay(date)); if (log.wakeMinutes.length > 9) log.wakeMinutes.splice(0, log.wakeMinutes.length - 9); },
  // Remembers how long a day lasted so Routine learns your usual day length.
  learnDay(log, minutes) {
    if (minutes < Sleep.shortestLearnedDay || minutes > Sleep.longestLearnedDay) return;
    log.dayLengths.push(minutes);
    if (log.dayLengths.length > 9) log.dayLengths.splice(0, log.dayLengths.length - 9);
  },
  // Your usual wake-up minute (median of recent answers), or the default.
  usualWake(log) { const m = Sleep.circularMedian(log.wakeMinutes); return m == null ? Sleep.defaultWake : m; },
  // Your usual day length in minutes.
  usualDay(log) {
    const l = [...log.dayLengths].sort((a, b) => a - b);
    if (!l.length) return DEFAULT_DAY;
    const middle = l[Math.floor(l.length / 2)];
    const v = l.length < 3 ? Math.trunc((middle + DEFAULT_DAY) / 2) : middle;
    return Math.min(Math.max(v, 480), 1440);
  },
  // Median of clock times that wraps around midnight (11 PM and 1 AM -> midnight).
  circularMedian(minutes) {
    const v = minutes.map((m) => mod(m, 1440)).sort((a, b) => a - b);
    if (!v.length) return null;
    let start = 0, biggest = -1;
    for (let i = 0; i < v.length; i++) {
      const next = i + 1 < v.length ? v[i + 1] : v[0] + 1440;
      if (next - v[i] > biggest) { biggest = next - v[i]; start = (i + 1) % v.length; }
    }
    const line = v.slice(start).concat(v.slice(0, start).map((x) => x + 1440));
    const n = line.length;
    const middle = n % 2 === 1 ? line[(n - 1) / 2] : Math.trunc((line[n / 2 - 1] + line[n / 2] + 1) / 2);
    return mod(middle, 1440);
  },
  // Stretches between from and to when the app wasn't used.
  gaps(log, from, to) {
    if (to <= from) return [];
    const out = [];
    let cursor = from;
    for (const s of log.spans) {
      if (s.end < from || s.start > to) continue;
      const st = Math.max(s.start, from);
      if (st - cursor >= Sleep.quietGap) out.push({ start: cursor, end: st });
      if (s.end > cursor) cursor = Math.min(s.end, to);
    }
    if (to - cursor >= Sleep.quietGap) out.push({ start: cursor, end: to });
    return out;
  },
  // True if a quiet stretch looks like a night (ends near your usual wake-up).
  isNightish(from, to, usualWake) {
    if (to <= from) return false;
    const first = addDays(dayOf(from), -1);
    for (let k = 0; k < 4; k++) {
      const midnight = dStart(addDays(first, k));
      const ns = midnight + (usualWake - 480) * 60e3, ne = midnight + (usualWake + 120) * 60e3;
      if (Math.min(to, ne) - Math.max(from, ns) >= 2 * 3600e3) return true;
    }
    return false;
  },
  // Earliest moment a sleep could have started.
  sleepFrom(log, up) { const earliest = up + Sleep.shortestDay; return log.stillUpAt != null && log.stillUpAt > earliest ? log.stillUpAt : earliest; },
  // True if you said "Not Yet" (still up) recently.
  isStillUp(log, up, now) {
    const from = Sleep.sleepFrom(log, up);
    if (from >= now) return true;
    const wake = Sleep.usualWake(log);
    return !Sleep.gaps(log, from, now).some((g) => Sleep.isNightish(g.start, g.end, wake));
  },
  // Decides whether to ask "Did you sleep?" (probability above a threshold).
  shouldAsk(log, lastUse, now, up, missed) { const p = Sleep.probability(log, lastUse, now, up, missed); return p != null && p >= 0.8; },
  // Scores the clues (quiet time, night overlap, time up, closeness to usual wake-up, missed reminders) into 0..1.
  probability(log, lastUse, now, up, missed) {
    const minute = minOfDay(now);
    if (minute >= 120 && minute < 240) return null;
    let quietFrom = lastUse;
    if (log.stillUpAt != null && log.stillUpAt > quietFrom) quietFrom = log.stillUpAt;
    const quiet = (now - quietFrom) / 60e3;
    if (quiet < 180) return null;
    const day = Sleep.usualDay(log), wake = Sleep.usualWake(log), spread = Sleep.wakeSpread(log);
    const sleep = Math.min(Math.max(1440 - day, 240), 720), minAwake = Math.min(Math.max(day - 240, 480), 720);
    if (up != null && (now - up) / 60e3 < minAwake) return null;
    const bed = Sleep.clockMinute(wake - sleep - spread), nightEnd = Sleep.clockMinute(wake - 240);
    if (Sleep.isBetween(minute, bed, nightEnd)) return null;
    let overlap = 0;
    const firstDay = dIndex(dayOf(quietFrom)) - 1;
    const lastDay = Math.max(firstDay, Math.min(dIndex(dayOf(now)) + 1, firstDay + 30));
    for (let idx = firstDay; idx <= lastDay; idx++) {
      const midnight = dStart(dFromIndex(idx));
      const ws = midnight + (wake - sleep - spread) * 60e3, we = midnight + (wake + spread) * 60e3;
      const f = Math.max(quietFrom, ws), t = Math.min(now, we);
      if (t > f) overlap += (t - f) / 60e3;
    }
    const night = Math.min(overlap / Math.min(sleep, 360), 1);
    const length = Math.min(quiet / sleep, 1.5);
    let awake = 1;
    if (up != null) awake = Math.min(Math.max((quietFrom - up) / 60e3 / day, 0), 2);
    const before = Sleep.clockMinute(wake - spread - minute + 720) - 720;
    const morning = before <= 0 ? 1 : Math.exp(-0.5 * (before / 90) * (before / 90));
    const ignored = Math.min(Math.max(missed, 0), 3);
    const z = -10 + 3 * night + 4 * length + 4 * awake + 3 * morning + 0.5 * ignored;
    return 1 / (1 + Math.exp(-z));
  },
  // How much your wake-up time varies, in minutes.
  wakeSpread(log) {
    const v = log.wakeMinutes;
    if (!v.length) return 75;
    const a = v.map((x) => (x / 1440) * 2 * Math.PI);
    const c = a.reduce((s, x) => s + Math.cos(x), 0) / a.length, s = a.reduce((t, x) => t + Math.sin(x), 0) / a.length;
    const r = Math.max(Math.sqrt(c * c + s * s), 1e-9);
    let spread = (Math.sqrt(Math.max(0, -2 * Math.log(r))) / (2 * Math.PI)) * 1440;
    if (v.length < 3) spread = Math.max(spread, 75);
    return Math.min(Math.max(spread, 20), 180);
  },
  // Wraps any minute count into 0..1439.
  clockMinute: (v) => v - 1440 * Math.floor(v / 1440),
  // True if clock minute t is between a and b, wrapping past midnight.
  isBetween: (t, a, b) => (a <= b ? t >= a && t < b : t >= a || t < b),
  // The minute when an unanswered day is considered over.
  cut(wakeMinute, stillUp, usualDay, fixedTimes = []) {
    let c = stillUp ? Math.max(60, Math.min(wakeMinute, 720)) : Math.max(60, Math.min(wakeMinute, 720, wakeMinute + usualDay + 240 - 1440));
    for (const t of fixedTimes) if (t >= 0 && t < c) c = t;
    return c;
  }
};

// ---------- Sleep estimator (learns your own pattern; no fixed night) ----------
// Decides when to ask "Did you sleep?". Works for any lifestyle: night shifts, split sleep, naps,
// 30-hour days, short sleepers, people who rarely open the app. It learns from your answers:
//   log.sleeps    [{ start, end }]  confirmed sleeps (start = last use before, end = your wake-up answer)
//   log.awakeGaps [minutes]         quiet stretches that were NOT sleep (you answered "Not Yet")
//   log.bias      number            calibration: goes down after "Not Yet", up after "Yes"
// Clues for a quiet stretch (no use of Routine on any device):
//   length compared with your usual sleep, how much of it falls in YOUR usual sleep hours
//   (learned; a generic night only until you've answered a few times), whether right now is still
//   inside your usual sleep hours (a short look at the phone mid-sleep), how long you'd been up
//   before it, whether it's longer than your usual quiet-but-awake stretches, closeness to your usual
//   wake-up, and reminders you didn't react to.
const SleepAI = {
  BIN: 15, BINS: 96, minQuiet: 120, briefLook: 3,
  // Weights fitted on 12 simulated lifestyles (tests/sleep/fit.cjs). z = sum(w * clue) + bias.
  // Clues, in order: length / usual sleep, log2(length / 3h), usual-sleep-hours coverage, still in sleep hours,
  // time up before, beyond usual awake quiet, morning, missed reminders, 16h+, brief looks.
  W: [-5.269, 0.164, 1.405, 4.346, -2.092, 2.417, 0.566, 0.922, 0, -0.142, -0.733],
  threshold: 0.35, lookBack: 0.97,
  // Your learned pattern.
  profile(log) {
    const sleeps = (log.sleeps || []).filter((s) => s.end > s.start).slice(-30);
    const n = sleeps.length;
    const durs = sleeps.map((s) => (s.end - s.start) / 60e3).sort((a, b) => a - b);
    const med = n ? durs[Math.floor(n / 2)] : 450;
    const L = Math.min(Math.max(n < 3 ? (med * n + 450 * (3 - n)) / 3 : med, 150), 960);
    // Sleep-hours map: 96 quarter hours, 0..1. Starts as a generic night that fades as you answer.
    const D = new Array(SleepAI.BINS).fill(0);
    const prior = 3 / (n + 3);
    for (let b = 0; b < SleepAI.BINS; b++) { const m = b * SleepAI.BIN; if (m >= 23 * 60 || m < 7 * 60) D[b] += prior; }
    let weight = 1, total = 0;
    for (let k = n - 1; k >= 0; k--) {
      const s = sleeps[k];
      const add = (1 - prior) * weight;
      SleepAI.forBins(s.start, s.end, (b) => { D[b] += add; });
      total += weight;
      weight *= 0.9;
    }
    // Normalize so a quarter hour you're nearly always asleep in is 1.
    const top = Math.max(...D, 1e-9);
    for (let b = 0; b < SleepAI.BINS; b++) D[b] = Math.min(D[b] / top, 1);
    const gaps = (log.awakeGaps || []).slice(-30).sort((a, b) => a - b);
    const awakeLong = gaps.length >= 2 ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.9))] : null;
    const day = Sleep.usualDay(log);
    return { n, L, D, awakeLong, day, wake: Sleep.usualWake(log), spread: Sleep.wakeSpread(log), wakes: (log.wakeMinutes || []).length, bias: log.bias || 0 };
  },
  // Calls fn(bin) for every quarter hour between two moments (at most 2 days).
  forBins(from, to, fn) {
    const step = SleepAI.BIN * 60e3;
    let t = from, guard = 0;
    while (t < to && guard++ < 200) { fn(Math.floor(minOfDay(t) / SleepAI.BIN) % SleepAI.BINS); t += step; }
  },
  at(prof, t) { return prof.D[Math.floor(minOfDay(t) / SleepAI.BIN) % SleepAI.BINS]; },
  // The clues for the quiet stretch from..to. up = when your day started (or null).
  clues(prof, from, to, up, missed, looks = 0) {
    const d = (to - from) / 60e3;
    let sum = 0;
    SleepAI.forBins(from, Math.min(to, from + 2 * 864e5), (b) => { sum += prof.D[b]; });
    const cover = Math.min(sum / (prof.L / SleepAI.BIN), 1);
    const still = (SleepAI.at(prof, to + 30 * 60e3) + SleepAI.at(prof, to + 90 * 60e3)) / 2;
    const awake = up != null ? Math.min(Math.max((from - up) / 60e3 / prof.day, 0), 2) : 1;
    const beyond = prof.awakeLong != null ? Math.min(Math.max((d - prof.awakeLong) / 120, -2), 2) : 0;
    let morning = 0.5;
    if (prof.wakes >= 2) { const off = mod(minOfDay(to) - prof.wake + 720, 1440) - 720; morning = off >= 0 && off < 240 ? 1 : Math.exp(-0.5 * (off / Math.max(prof.spread, 45)) ** 2); }
    return [Math.min(d / prof.L, 2), Math.log2(d / 180), cover, still, awake, beyond, morning, Math.min(Math.max(missed || 0, 0), 3), d >= 16 * 60 ? 1 : 0, Math.min(looks, 3)];
  },
  // 0..1: how sure it is that you slept during from..to and are up now.
  chance(prof, from, to, up, missed, looks = 0) {
    if (to - from < SleepAI.minQuiet * 60e3) return 0;
    const x = SleepAI.clues(prof, from, to, up, missed, looks), w = SleepAI.W;
    let z = w[0] + prof.bias;
    for (let k = 0; k < x.length; k++) z += w[k + 1] * x[k];
    return 1 / (1 + Math.exp(-z));
  },
  // Looks for a sleep you haven't told Routine about, using when you used Routine (log.spans, plus
  // `extra` moments of use from other devices, like check-offs). up = when your day started.
  // Returns { from, to } for the quiet stretch to ask about, or null.
  find(log, now, up, missed, extra) {
    const prof = SleepAI.profile(log), anchor = Math.max(up || 0, log.stillUpAt || 0), M = 60e3;
    const raw = log.spans.filter((s) => s.start < now).map((s) => ({ start: s.start, end: Math.min(s.end, now) }));
    for (const t of extra || []) if (t < now && t > anchor) raw.push({ start: t, end: t });
    raw.sort((a, b) => a.start - b.start);
    const uses = [];
    for (const u of raw) { const l = uses[uses.length - 1]; if (l && u.start <= l.end) l.end = Math.max(l.end, u.end); else uses.push({ ...u }); }
    if (!uses.length) return null;
    // Brief looks at the phone (a few minutes, between long quiet stretches) count as part of the same sleep.
    let from = uses[uses.length - 1].end, looks = 0;
    for (let k = uses.length - 1; k > 0; k--) {
      const u = uses[k], next = k + 1 < uses.length ? uses[k + 1].start : now;
      if (u.end - u.start > SleepAI.briefLook * M || u.start - uses[k - 1].end < 90 * M || next - u.end < 90 * M || uses[k - 1].end <= anchor || now - uses[k - 1].end > 20 * 3600e3) break;
      from = uses[k - 1].end; looks++;
    }
    if (log.stillUpAt != null && log.stillUpAt > from) from = log.stillUpAt;
    // Look back first: an earlier quiet stretch since your day started that is almost surely a sleep you
    // never told Routine about (it explains a very long "Up for"). The oldest one wins.
    for (let k = 1; k < uses.length; k++) {
      const gs = Math.max(uses[k - 1].end, anchor), ge = uses[k].start;
      if (uses[k].start <= anchor || ge > from) continue;
      if (ge - gs >= SleepAI.minQuiet * M && SleepAI.chance(prof, gs, ge, up, 0, 0) >= SleepAI.lookBack) return { from: gs, to: ge };
    }
    if (SleepAI.chance(prof, from, now, up, missed, looks) >= SleepAI.threshold) return { from, to: now };
    return null;
  },
  // Best guess of when you woke up during from..to (the wake-up panel starts there).
  guessWake(prof, from, to) {
    const longest = from + (prof.L + 120) * 60e3;
    if (to <= longest) return to;
    // You stayed away after waking: the end of your usual sleep hours after a plausible sleep, else your usual length.
    const step = SleepAI.BIN * 60e3;
    for (let t = from + 0.6 * prof.L * 60e3; t < to; t += step) if (SleepAI.at(prof, t) < 0.35 && SleepAI.at(prof, t - step) >= 0.35) return t;
    return Math.min(to, from + prof.L * 60e3);
  },
  // A confirmed sleep. byHand = you set the wake-up time yourself (Routine missed it): ask a bit sooner next time.
  learnSleep(log, start, end, byHand) {
    if (!(end - start >= 60 * 60e3) || end - start > 30 * 3600e3) return;
    log.sleeps = (log.sleeps || []).concat([{ start, end }]).slice(-30);
    log.bias = Math.min((log.bias || 0) + (byHand ? 0.3 : 0.1), 1.5);
  },
  // "Not Yet". Inside your usual sleep hours it's a look at the phone mid-sleep, so nothing is learned.
  // Returns true for a look mid-sleep: then the quiet stretch keeps counting and Routine waits 90 minutes.
  notYet(log, prof, from, to, now) {
    if (SleepAI.at(prof, now) >= 0.5 && SleepAI.at(prof, now + 60 * 60e3) >= 0.5) { log.quietUntil = now + 90 * 60e3; return true; }
    SleepAI.learnAwake(log, (to - from) / 60e3);
    return false;
  },
  learnAwake(log, minutes) {
    if (!(minutes > 0)) return;
    log.awakeGaps = (log.awakeGaps || []).concat([Math.round(minutes)]).slice(-30);
    log.bias = Math.max((log.bias || 0) - 0.4, -2);
  }
};

