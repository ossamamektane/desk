"use strict";
// Routine: screens and panels. See app.js for the required script order.
// ---------- Screens ----------
let rowMap = {};
// Countdown text; bold only when due now or late (bold means "needs you now").
function countdownHTML(c) {
  if (!c) return "";
  return c.tone === "late" || c.tone === "now" ? "<b>" + esc(c.text) + "</b>" : esc(c.text);
}
// True if the row's checkbox can be checked right now.
function canComplete(e) {
  if (isFinishedEntry(e) || e.state === "info") return false;
  if (e.hourly && (e.state === "waiting" || e.state === "future")) return false;
  return true;
}
// The small line under a Today row: amount, time, schedule. Overdue = italic.
function agendaSubtitle(e, item, today) {
  const parts = [], cur = db.settings.currency;
  if (e.isBill && I.hasCost(item)) parts.push(Format.money(item.cost, cur));
  switch (e.state) {
    case "done":
      if (e.at != null) {
        parts.push((e.isBill ? "Paid at " : "Done at ") + Format.timeMs(e.at));
        if (e.day < today) parts.push("was due " + Format.day(e.day));
      }
      break;
    case "skipped": parts.push("Skipped"); break;
    case "waiting": { const o = item.schedule.afterWaking || 0; parts.push(o === 0 ? "When you wake up" : Format.duration(o) + " after waking"); break; }
    case "future": if (e.afterWake) {
      // "Next wake-up" only for the next one; one further away says its day (the right column says "In 3 days").
      const o = item.schedule.afterWaking || 0;
      if (dIndex(e.day) - dIndex(today) <= 1) parts.push(o === 0 ? "Next wake-up" : Format.duration(o) + " after next wake-up");
      else { parts.push(Format.day(e.day)); if (o) parts.push(Format.duration(o) + " after waking"); }
      break;
    } else { let w = Format.day(e.day); if (e.minute != null) w += " · " + Format.time(e.minute); parts.push(w); break; }
    case "info": break;
    default:
      if (e.overdue) parts.push(Format.day(e.day));
      if (e.minute != null) parts.push(Format.time(e.minute));
  }
  if (!isFinishedEntry(e) && e.state !== "waiting") { const o = S.shortSummary(item.schedule); if (o) parts.push(o); }
  let text = parts.join(" · ");
  if (e.overdue && !isFinishedEntry(e)) text = "<i>" + esc(text) + "</i>";
  else text = esc(text);
  return text;
}
// The row checkbox: enabled if it can be done, checked if done, greyed out otherwise.
function checkBox(e) {
  if (!e) return '<input type="checkbox" disabled aria-label="Not yet">';
  const checked = isFinishedEntry(e);
  rowMap[e.id] = e;
  return canComplete(e) || checked ? '<input type="checkbox" data-check="' + esc(e.id) + '"' + (checked ? " checked" : "") + ' aria-label="Done">' : '<input type="checkbox" disabled aria-label="Not yet">';
}
// Every list row has the same four columns: checkbox | name and details | countdown | More.
// More opens a row right under it with what you can do, in one line of buttons, lined up under More (right).
// Short right-column texts like "7 days late" never break across lines, even on small screens.
const keepTogether = (html) => html.replace(/<[^>]*>/g, "").length <= 12 ? html.replace(/ (?![^<]*>)/g, "&nbsp;") : html;
// box = null: no checkbox (Tasks and Bills are for managing items; checking off happens on Today).
// The name (with Today's step boxes), the fold-outs (Steps, Notes), then when and how as the last line: DeskLook.rowText,
// the order every app's rows share.
function listRow(box, title, folds, sub, cd, menu) {
  return "<tr>" + (box == null ? "" : "<td>" + box + "</td>") + '<td width="100%">' + DeskLook.rowText(title, folds, sub) + '</td><td align="right"' + (NARROW ? "" : " nowrap") + ">" + keepTogether(cd) + "</td><td nowrap>" +
  '<button type="button" data-more="' + menu.key + '" aria-expanded="false">More</button></td></tr><tr data-menu="' + menu.key + '" hidden><td colspan="4" align="right">' + menu.html + "</td></tr>";
}
const noteHTML = (place, item) => DeskLook.notes(place + ":" + item.id + ":notes", item.notes);
// One row on Today with its More buttons (only actions that are possible for it).
function agendaRow(e, item, clock) {
  const completable = canComplete(e);
  const checked = isFinishedEntry(e);
  // Order: corrections first, then managing the item. No Done or Undo here: the row's box does both (unchecking a
  // completed one takes it back); no Skip or Later: a task is done, or paused.
  const menu = moreMenu("act", e.id, [
    ["doneAt", (e.isBill ? "Paid" : "Done") + " At...", completable], ["changeAt", "Change Time...", e.state === "done" && e.logID],
    ["edit", "Edit...", true], ["pause", "Pause", true]]);
  // Steps: each its own box right under the title (the last one checks the task, and checking the task checks them
  // all; unchecking one opens it again); Notes, then when and how often as the last line (listRow), so the name and
  // its checklist read together. A skipped one shows none: nothing was done.
  const done = e.state === "done", showSteps = done || (!checked && completable);
  const steps = showSteps ? I.steps(item).map((x, k) => '<br><label><input type="checkbox" data-part-of="' + esc(e.id) + '" data-step="' + esc(e.id) + '" value="' + k + '"' + (done || I.stepDone(item, e.day, e.slot, k) ? " checked" : "") + "> <small>" + esc(x) + "</small></label>").join("") : "";
  const title = checked ? "<s>" + esc(I.title(item)) + "</s>" : esc(I.title(item));
  const right = (I.isAutopay(item) && !checked) ? stateText(item, e, clock) : e.state === "waiting" ? "After waking" : countdownHTML(P.label(e, clock.now, clock.day));
  // The task's box and its steps' boxes show each other at once (look.js data-parts), before the row moves.
  const box = steps ? checkBox(e).replace("data-check=", 'data-parts="' + esc(e.id) + '" data-check=') : checkBox(e);
  return listRow(box, title + steps, [noteHTML("today", item)], agendaSubtitle(e, item, e.today || dayOf(clock.now)), right, menu);
}
// Tasks and Bills rows look like Today's: paused and finished ones get a greyed-out checkbox,
// and the right column says what's going on (a countdown, Paused, Automatic, or "Any day this week").
function pausedSince(it) {
  const p = [...(it.pauses || [])].reverse().find((x) => x.end == null);
  return p && p.start ? "Since " + Format.day(p.start) : "";
}
// Right column on Tasks and Bills: always a countdown to the next one (like Today), or one word when
// there's nothing to count down to (Paused, Finished). What it is and how it's paid is in the lines under the title.
function stateText(it, e, clock) {
  if (it.paused) return "Paused";
  if (I.isFinished(it)) return "Completed";
  const s = it.schedule, today = dayOf(clock.now);
  // Automatic bills ask nothing, so never bold. Every day: "Daily", not a daily "Today". Any day: nothing to count
  // down to (the line under the title already says "3 times a week · any day").
  if (I.isAnyDayBill(it)) return "";
  if (I.isAutopay(it) && S.isEveryDay(s)) return "Daily";
  if (!e) return "";
  if (I.isAutopay(it) && (e.state === "info" || !isFinishedEntry(e))) { const c = P.billCountdown(Object.assign({}, e, { state: "due" }), clock.now, today); return c ? esc(c.text) : ""; }
  if (e.state === "waiting") return "After waking";
  return countdownHTML(P.label(e, clock.now, clock.day));
}
// Under every row on Tasks and Bills: what kind of item it is. Always 2 lines of 2 parts, in the same order:
//   Type · How it repeats
//   Timing (tasks) or Payment (bills) · Reminder
// group: the heading it's under; its repeat style isn't said again under a heading that says it (On a Schedule).
function itemDetails(it, group) {
  const s = it.schedule, bill = I.hasCost(it);
  const restarts = s.kind === "afterDone" || (s.kind === "repeating" && s.fromDone);
  // Same words as the group headings and the editor.
  const repeat = s.kind === "once" ? "One time" : s.kind === "goal" ? "Any day" : restarts ? (bill ? "After payment" : "After completion") : "On a schedule";
  let how;
  if (bill) how = I.PAYMENTS[I.payment(it)].short;
  else if (s.afterWaking != null) how = "After waking";
  else if (restarts && S.inDay(s.unit)) how = "From last done";
  else how = "At set times";
  // A bill counted by itself says so, then its reminder if it has one (it may: the day before, or on the day, at its
  // time). A task always reminds you at its time, so it says nothing about it.
  const counted = bill && I.isCounted(it) ? "Counted as paid" : bill && I.isAutopay(it) ? "Pays itself" : "";
  const r = I.reminder(it);
  const reminder = !bill ? "" : r === "off" ? (counted ? "" : "No reminder") : r === "dayBefore" && !S.isHourly(s) ? "Reminder the day before" : "Reminder on the day";
  // Each part stays on one line; a line only breaks after a "·".
  // One line, no "Bill" or "Task" (the tab says which): "On a schedule · Cash · Counted as paid".
  // The repeat style is left out when the schedule above already says it ("4 times a month · any day": not "Any day" again).
  const said = S.summary(s).toLowerCase().includes(repeat.toLowerCase()) || (group || "").toLowerCase() === repeat.toLowerCase();
  return [said ? "" : repeat, how, counted, reminder].filter(Boolean).map((t) => esc(t).replace(/ /g, "&nbsp;")).join("&nbsp;\u00b7 ");
}
// One row on the Tasks or Bills tab.
function itemRow(it, e, sub, clock, group) {
  sub = (sub ? sub + "<br>" : "") + itemDetails(it, group);
  const title = I.isFinished(it) ? "<s>" + esc(I.title(it)) + "</s>" : it.paused ? "<i>" + esc(I.title(it)) + "</i>" : esc(I.title(it));
  if (it.paused && pausedSince(it)) sub = "<i>" + esc(pausedSince(it)) + "</i> · " + sub;
  // Steps are checked on Today only (they're per day); here a fold-out says what the task or bill includes, like Notes.
  const place = I.hasCost(it) ? "bills" : "tasks"; // a bill has a cost
  const steps = I.steps(it).length ? DeskLook.fold(place + ":" + it.id + ":steps", "Steps (" + I.steps(it).length + ")", I.steps(it).map((x, k) => k + 1 + ". " + esc(x)).join("<br>")) : "";
  return listRow(null, title, [steps, noteHTML(place, it)], sub, stateText(it, e, clock), itemMenu(it));
}
// "Since 7:30 AM" / "Since yesterday, 11:00 PM" for the Up For line.
function sinceText(c) {
  const up = C.upDate(c);
  if (up == null) return "";
  const time = Format.timeMs(up), days = dIndex(dayOf(c.now)) - dIndex(dayOf(up));
  if (days <= 0) return "Since " + time;
  if (days === 1) return "Since yesterday, " + time;
  return "Since " + Format.day(dayOf(up)) + ", " + time;
}
// Every status line has the same shape: bold status · details · buttons.
// Bold only means "needs you now": late or due countdowns and the sleep question.
// Buttons get their own line, one paragraph space below the words they answer (never squeezed against them).
const statusLine = (head, text, buttons, urgent) => '<p align="center">' + (urgent ? "<b>" + esc(head) + "</b>" : esc(head)) + (text ? " · " + esc(text) : "") + "</p>" +
  (buttons.length ? '<p align="center">' + buttons.map(([act, label]) => '<button type="button" data-do="' + act + '">' + label + "</button>").join(" ") + "</p>" : "");
// A fold-out (History, a summary's breakdown): what it opens starts a line below its label.
const disclosure = (label, body, open) => "<details" + (open ? " open" : "") + "><summary>" + label + "</summary><br>" + body + "</details>";
// Blocks one paragraph space apart (13px, a line of the 13px font), above, between and below, like paragraphs.
const spaced = (blocks) => '<table width="100%" cellpadding="0" cellspacing="13">' + blocks.filter(Boolean).map((b) => "<tr><td align=\"center\">" + b + "</td></tr>").join("") + "</table>";
// Top of Today: the sleep question, or how long you've been up.
function dayHeaderHTML(c) {
  if (sleepLog.question) {
    const q = sleepLog.question, quiet = q.auto && q.from ? "Quiet since " + (dayOf(q.from) === dayOf(c.now) ? "" : dayOf(q.from) === addDays(dayOf(c.now), -1) ? "yesterday, " : Format.day(dayOf(q.from)) + ", ") + Format.timeMs(q.from) + "." : "Tap Yes to start a new day.";
    if (lastWakeDate() != null) return statusLine("Did you sleep?", quiet, [["sleepYes", "Yes"], ["sleepNo", "Not Yet"]], true);
    return statusLine("What time did you wake up?", "Your day starts from then.", sleepLog.question.first ? [["sleepYes", "Set Wake-Up Time"]] : [["sleepYes", "Set Wake-Up Time"], ["notNow", "Not Now"]], true);
  }
  if (C.isUp(c)) return statusLine("Up for " + Format.span(C.minutesUp(c)), sinceText(c), [["wake", "Change"]]);
  return statusLine("Not up yet", "Set the time you woke up.", [["wake", "Start My Day"]]);
}
// Draws Today as two sections: Up Next and Completed.
function renderToday(c) {
  const ag = P.agenda(db.items, c), byID = {};
  db.items.forEach((i) => (byID[i.id] = i));
  const hasTasks = visible().some((i) => !I.hasCost(i));
  let html = "";
  if (hasTasks || ag.tasks.length || ag.done.length) {
    if (hasTasks && !sleepLog.question) html += dayHeaderHTML(c);
    const list = ag.tasks.filter((e) => byID[e.itemID]), later = list.filter((e) => e.state === "future");
    // Overdue (from earlier days) first, then today's by time (a little late today included).
    const now = list.filter((e) => e.state !== "future"), overdue = now.filter(P.isOverdue), soon = now.filter((e) => !P.isOverdue(e));
    // One table for the whole list so every column lines up.
    const rows = (list) => list.map((e) => agendaRow(e, byID[e.itemID], c)).join("");
    const done = ag.done.filter((e) => byID[e.itemID]);
    html += listOpen();
    const pending = overdue.length + soon.length + later.length;
    html += heading(pending ? "Up Next (" + pending + ")" : "Up Next");
    html += rows(overdue) + rows(soon) + rows(later);
    if (!pending) html += '<tr><td colspan="4">Nothing left to do.</td></tr>';
    html += heading(done.length ? "Completed (" + done.length + ")" : "Completed");
    if (done.length) html += rows(done);
    else html += '<tr><td colspan="4">Nothing completed yet.</td></tr>';
    html += listClose();
  } else {
    html += statusLine("Nothing Today", "Tasks and bills you add will appear here.", []);
  }
  // Redraw only when something changed: replacing the buttons mid-tap would swallow the tap.
  const stale = [...$("todayBody").querySelectorAll("input[type=checkbox]")].some((b) => b.checked !== b.defaultChecked); // a tick the data didn't take
  if (html !== lastToday || stale || !$("todayBody").firstChild) { lastToday = html; $("todayBody").innerHTML = html; }
}
let lastToday = "";
// ---------- One look (like iOS, the same in Desk and every app) ----------
// A list is one white table on the gray page (so every column lines up); each group starts with its name, small,
// on the gray (heading). Lines between rows; listClose ends the last group with its line.
// The padding is the same everywhere (8), so everything starts at the same left edge; tighter on very small screens.
const PAD = () => (NARROW ? 4 : 8);
const listOpen = () => '<table width="100%" bgcolor="#ffffff" cellpadding="' + PAD() + '" cellspacing="0" frame="below" rules="rows" bordercolor="#000000">';
const heading = (text, cols) => '<tr><td colspan="' + (cols || 4) + '" bgcolor="#f2f2f7" valign="bottom" height="40"><small>' + esc(text.toUpperCase()) + "</small></td></tr>";
const listClose = () => "</table>"; // frame="below" draws the last row's line
// A list with nothing in it (none yet, or none found): its words in one white row.
const emptyList = (text) => '<table width="100%" bgcolor="#ffffff" cellpadding="' + PAD() + '" cellspacing="0" frame="hsides" bordercolor="#000000"><tr><td><small>' + esc(text) + "</small></td></tr></table>";
// A page's summary line shares one spaced table with Search, so the first line sits as far below the header
// as on every other page; an empty summary hides its row and Search moves up.
const setSummary = (kind, html) => { $(kind + "Summary").innerHTML = html; $(kind + "SummaryRow").hidden = !html; };
// A page's title row: left (Cancel or back) · the title · right (Add, Edit or Save).
const navRow = (left, title, right) => '<table data-desk-heading width="100%" cellpadding="8" cellspacing="0"><tr><td width="20%" align="left">' + left + '</td><td width="60%" align="center"><b><font size="4">' + title + '</font></b></td><td width="20%" align="right">' + right + "</td></tr></table>";
// A group of fields (editor): its name, then a white box. fieldsEnd closes it.
const fields = (name) => listOpen() + heading(name, 1) + "<tr><td>";
const fieldsEnd = "</td></tr>" + listClose(1);
// Splits items into the groups shown on Tasks and Bills (Every Day, On a Schedule, ...).
function itemGroups(items, afterDoneTitle) {
  const g = { daily: [], repeating: [], afterDone: [], once: [], paused: [] };
  for (const it of items) {
    const s = it.schedule;
    if (I.isFinished(it)) continue;
    if (it.paused) { g.paused.push(it); continue; }
    if (s.kind === "repeating") { if (s.fromDone) g.afterDone.push(it); else if (S.isEveryDay(s) || S.isHourly(s)) g.daily.push(it); else g.repeating.push(it); }
    else if (s.kind === "afterDone") g.afterDone.push(it);
    else g.once.push(it);
  }
  const titles = [["daily", "Every Day"], ["repeating", "On a Schedule"], ["afterDone", afterDoneTitle], ["once", "One Time"], ["paused", "Paused"]];
  return titles.filter(([k]) => g[k].length).map(([k, t]) => ({ title: t, items: g[k] }));
}
// Bills split by what they ask of you: To Pay (on Today, Paid, reminders) or Automatic (pay themselves or are counted).
function billGroups(items) {
  const g = { pay: [], auto: [], paused: [], finished: [] };
  for (const it of items) {
    if (I.isFinished(it)) g.finished.push(it);
    else if (it.paused) g.paused.push(it);
    else if (I.isAutomatic(it)) g.auto.push(it);
    else g.pay.push(it);
  }
  const titles = [["pay", "To Pay"], ["auto", "Automatic"], ["paused", "Paused"], ["finished", "Completed"]];
  return titles.filter(([k]) => g[k].length).map(([k, t]) => ({ title: t, items: g[k] }));
}
// Only what's possible for this row, in one line. Panels (Done At, Later, Edit) end with "...".
const MOVES = ["pause", "undoPay"];
function moreMenu(kind, id, choices) {
  // One button inside a More row.
  // A button that moves its row (to Done, Paused, back...) is held a moment first (data-moves, look.js), so you see it.
  const btn = (v, t) => '<button type="button" data-' + kind + '="' + esc(id) + '" value="' + v + '"' + (MOVES.includes(v) ? " data-moves" : "") + ">" + t + "</button>";
  const html = choices.filter((c) => c[2]).map(([v, t]) => btn(v, t)).join(" ");
  return { key: esc(kind + ":" + id), html };
}
// More buttons for a Tasks or Bills row.
function itemMenu(item) {
  const l = I.hasCost(item) ? I.lastDone(item) : null, undoPay = !!l && Date.now() - l.at < 30 * 864e5;
  // Order: most used first, the one you can't take back last.
  return moreMenu("item", item.id, [["edit", "Edit...", true], ["undoPay", "Undo Payment", undoPay], ["pause", item.paused ? "Resume" : "Pause", !I.isFinished(item)],
    ["duplicate", "Duplicate...", true], ["delete", "Delete...", true]]);
}
// The 7 days of this week, starting on the locale's first weekday.
function weekDays(today) { const first = addDays(today, -mod(weekday(today) - FIRST_WEEKDAY, 7)); return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(first, n)); }
// Draws the Tasks tab: weekly count, then every task grouped.
function renderTasks(c) {
  const today = dayOf(c.now), allTasks = visible().filter((i) => !I.hasCost(i)), tasks = allTasks.filter((i) => !I.isFinished(i));
  const q = $("taskSearch").value.trim().toLowerCase();
  const found = tasks.filter((i) => !q || i.title.toLowerCase().includes(q) || (i.notes || "").toLowerCase().includes(q)).sort((a, b) => I.title(a).localeCompare(I.title(b), undefined, { numeric: true }));
  let html = "";
  if (!tasks.length) { html = emptyList("No tasks yet."); setSummary("task", ""); }
  else {
    // The summary sits under the title, above Search: it describes the whole page, the list starts after Search.
    const wasOpen = !!$("taskSummary").querySelector("details[open]");
    let sum = "";
      const days = weekDays(today), start = dStart(days[0]), end = dStart(addDays(days[6], 1)), counts = [0, 0, 0, 0, 0, 0, 0];
      for (const it of allTasks) for (const e of it.log) if (e.kind === "done" && e.at >= start && e.at < end) { const k = dIndex(dayOf(e.at)) - dIndex(days[0]); if (k >= 0 && k < 7) counts[k]++; }
      const week = counts.reduce((a, b) => a + b, 0), todayCount = counts[days.indexOf(today)] || 0;
      sum += '<details' + (wasOpen ? ' open' : '') + '><summary>' + todayCount + " tasks completed today · " + week + " this week</summary><br><table cellpadding=\"4\" cellspacing=\"0\" frame=\"hsides\" rules=\"groups\" bordercolor=\"#000000\"><thead><tr><th align=\"left\">Day</th><th align=\"right\">Completed</th></tr></thead><tbody>";
      days.forEach((d, k) => { let n = new Date(dNoon(d)).toLocaleDateString(LOC, { weekday: "long" }); let v = String(counts[k]); if (d === today) n += " (Today)"; else if (d > today) { n = "<i>" + n + "</i>"; v = "<i>" + v + "</i>"; } sum += "<tr><td>" + n + '</td><td align="right">' + v + "</td></tr>"; });
      sum += "</tbody><tfoot><tr><th align=\"left\">Total this week</th><th align=\"right\">" + week + "</th></tr></tfoot></table><br></details>";
    setSummary("task", sum);
    const ag = P.agenda(db.items, c), byItem = {};
    for (const e of [...ag.tasks, ...ag.done]) if (!byItem[e.itemID]) byItem[e.itemID] = e;
    html += listOpen();
    for (const g of itemGroups(found, "After Completion")) {
      html += heading(g.title + " (" + g.items.length + ")");
      for (const it of g.items) html += itemRow(it, byItem[it.id], esc(S.summary(it.schedule)), c, g.title);
    }
    html += listClose();
    if (!found.length) html = emptyList("No results."); // the search finds nothing: one white row, like an empty list
    pageEnd.tasks = q ? "" : tasks.length + " Tasks"; showEnd(); // the count is of them all: none while searching
  }
  $("tasksBody").innerHTML = html;
}
// Draws the Bills tab: monthly/yearly totals, then every bill grouped.
function renderBills(c) {
  const code = db.settings.currency, today = dayOf(c.now), all = visible().filter(I.hasCost);
  const q = $("billSearch").value.trim().toLowerCase();
  const due = P.bills(db.items, c), byItem = {}, rank = {};
  due.forEach((e, k) => { if (!byItem[e.itemID]) { byItem[e.itemID] = e; rank[e.itemID] = k; } });
  const found = all.filter((i) => !q || i.title.toLowerCase().includes(q) || (i.notes || "").toLowerCase().includes(q)).sort((a, b) => {
    const l = rank[a.id] != null ? rank[a.id] : 1e9, r = rank[b.id] != null ? rank[b.id] : 1e9;
    return l !== r ? l - r : I.title(a).localeCompare(I.title(b), undefined, { numeric: true });
  });
  let html = "";
  if (!all.length) { html = emptyList("No bills yet."); setSummary("bill", ""); }
  else {
    // The summary sits under the title, above Search: it describes the whole page, the list starts after Search.
    const wasOpen = !!$("billSummary").querySelector("details[open]");
    let sum = "";
      // What pausing saves, inside the fold-out: every paused bill's yearly cost, added up ("Excludes 4 paused bills: 21,185 MAD a year saved.").
      const paused = all.filter((i) => i.paused && !I.isFinished(i) && Money.yearOf(i, c.now) > 0), saved = paused.reduce((a, i) => a + Money.yearOf(i, c.now), 0);
      const months = Money.yearMonths(db.items, c.now), cm = months.find((m) => m.month === monthIndex(today)), year = months.reduce((a, m) => a + m.amount, 0);
      sum += '<details' + (wasOpen ? ' open' : '') + '><summary>' + esc(Format.money(cm ? cm.amount : 0, code)) + " this month · " + esc(Format.money(year, code)) + " this year</summary>" +
        "<br><table cellpadding=\"4\" cellspacing=\"0\" frame=\"hsides\" rules=\"groups\" bordercolor=\"#000000\"><thead><tr><th align=\"left\">Month</th><th align=\"right\">Amount</th></tr></thead><tbody>";
      for (const m of months) {
        let n = new Date(dNoon(m.first)).toLocaleDateString(LOC, { month: "long" }), v = Format.money(m.amount, code);
        n = esc(n) + (m.month === monthIndex(today) ? " (This Month)" : ""); v = esc(v);
        sum += "<tr><td>" + n + '</td><td align="right">' + v + "</td></tr>";
      }
      sum += "</tbody><tfoot><tr><th align=\"left\">Total for " + dParts(today)[0] + "</th><th align=\"right\">" + esc(Format.money(year, code)) + "</th></tr></tfoot></table>" + (saved > 0 ? "<p><small>Excludes " + paused.length + (paused.length === 1 ? " paused bill" : " paused bills") + ": " + esc(Format.money(saved, code)) + " a year saved.</small></p>" : "") + "</details>";
    setSummary("bill", sum);
    html += listOpen();
    for (const g of billGroups(found)) {
      html += heading(g.title + " (" + g.items.length + ")");
      for (const it of g.items) {
        const e = byItem[it.id];
        // Same pattern as Tasks: amount and the full schedule; the countdown is only on the right.
        // Under it, what it costs in a year and its share of all bills' ("3,650 MAD a year · 19% of all");
        // a paused one, what pausing it saves.
        const y = Money.yearOf(it, c.now), pct = year > 0 ? (y / year) * 100 : 0;
        const yearly = !y || I.isFinished(it) ? "" : "<br>" + esc(Format.money(y, code)) + (it.paused ? " a year saved" : " a year · " + (pct < 1 ? "under 1%" : Math.round(pct) + "%") + " of all");
        html += itemRow(it, e, esc(Format.money(it.cost, code)) + " · " + esc(S.summary(it.schedule)) + yearly, c, g.title);
      }
    }
    html += listClose();
    if (!found.length) html = emptyList("No results."); // the search finds nothing: one white row, like an empty list
    pageEnd.bills = q ? "" : all.length + " Bills"; showEnd(); // the count is of them all: none while searching
  }
  $("billsBody").innerHTML = html;
}
// Notification status in Settings > Reminders. Only shown when there's a problem or a button to press.
let notifyHint = ''; // set by askNotify when the browser didn't ask
function renderNotify() {
  if (NATIVE) {
    $("allow").hidden = nativePermission !== "default";
    $("notifyText").textContent = nativePermission === "denied" ? (APP && APP.platform === "mac" ? "Turned off in System Settings \u203a Notifications." : "Turned off in Settings \u203a Notifications.") : nativePermission === "default" ? "Not allowed yet." : "";
    $("notifyLine").hidden = nativePermission === "granted";
    return;
  }
  const has = typeof Notification !== "undefined";
  const p = has ? Notification.permission : "unsupported";
  $("allow").hidden = !(has && p === "default");
  $("notifyText").textContent = !has ? "Not available. On iPhone, add " + Keys.app.name + " to the Home Screen first." :
    p === "denied" ? "Turned off in browser settings." : p === "default" ? notifyHint || "Not allowed yet." : "";
  $("notifyLine").hidden = !$("notifyText").textContent && $("allow").hidden;
}
// One More open at a time; it stays open when the page refreshes, and closes on another tab or app (showTab).
let openMenu = null;
// Opens the More row with this key (null closes all). Also flips the button between More and Close.
function showMenu(key) {
  openMenu = key;
  for (const r of document.querySelectorAll("tr[data-menu]")) r.hidden = r.dataset.menu !== key;
  for (const b of document.querySelectorAll("[data-more]")) { const on = b.dataset.more === key; b.setAttribute("aria-expanded", on ? "true" : "false"); b.textContent = on ? "Close" : "More"; }
}
// Redraws all tabs from the data. Safe to call any time; skipped while the editor is open.
// The closing line under each tab ("12 Tasks"; none on Today): look.js draws it at the page's end, the same height
// with or without words (body data-desk-end), so every tab ends alike.
const pageEnd = { today: "", tasks: "", bills: "" };
const showEnd = () => { document.body.dataset.deskEnd = panelOpen() || sleepLog.question ? "" : pageEnd[prefs.tab] || ""; };
function render() {
  if (editor.open) return; // don't rebuild the page while editing
  rowMap = {};
  // Synced settings: shown here, so a change from another device shows at once.
  HOUR24 = !!db.settings.hour24;
  $("prefReminders").checked = !!db.settings.reminders; $("prefBadge").checked = !!db.settings.badge; $("prefHide").checked = !!db.settings.hideText; $("pref24").checked = HOUR24;
  if (document.activeElement !== $("currency") && $("currency").value !== db.settings.currency) $("currency").value = db.settings.currency;
  const c = clockNow();
  // A sleep question takes the whole Routine content, including when a different tab was open.
  // An editor already open is never discarded; the question appears when it closes.
  const asking = !!sleepLog.question;
  if (!panelOpen()) {
    $("sleepQuestion").hidden = !asking;
    document.querySelector("header").hidden = asking;
    for (const t of TABS) $("tab-" + t).hidden = asking || t !== prefs.tab;
    if (asking) { const html = dayHeaderHTML(c); if ($("sleepQuestion").innerHTML !== html) $("sleepQuestion").innerHTML = html; }
  }
  pageEnd.tasks = pageEnd.bills = "";
  renderToday(c); renderTasks(c); renderBills(c);
  if (openMenu) showMenu(openMenu); renderNotify(); if (typeof renderTabs === "function" && prefs.tab) renderTabs();
  showEnd();
}

// ---------- Panels (wake time, done at, editor) ----------
// Shown in the page in place of the open tab and the tab bar, then both come back.
const PANELS = ["wakeDialog", "atDialog", "editor"];
// True if a panel (editor, wake-up time, done at) is showing.
const panelOpen = () => PANELS.some((id) => !$(id).hidden);
// Shows a panel in place of the tabs.
// The tab bar hides too (like a sheet): finish or cancel first, then the tabs come back.
function openPanel(id) {
  DeskModal.close();
  document.querySelector("header").hidden = true;
  $("sleepQuestion").hidden = true;
  if (!DeskModal.supported) for (const t of TABS) $("tab-" + t).hidden = true;
  for (const p of PANELS) $(p).hidden = p !== id;
  DeskModal.open($(id)); showEnd();
  if (!DeskModal.supported) window.scrollTo(0, 0);
}
// Hides a panel and brings the open tab back.
function closePanel(id) {
  DeskModal.close();
  $(id).hidden = true;
  if (!panelOpen()) { document.querySelector("header").hidden = false; for (const t of TABS) $("tab-" + t).hidden = t !== prefs.tab; }
  if (!panelOpen()) render();
  showEnd();
  if (reloadWhenIdle) setTimeout(reloadIfIdle, 11e3);
}
// ---------- Wake and "done at" ----------
let wakeAnswering = false, atTarget = null;
// Earliest and latest allowed wake-up time, for today or yesterday.
function wakeRange(yesterday, n) {
  const today = dayOf(n);
  if (yesterday) { const lower = Math.max(dStart(addDays(today, -1)), n - (MAX_DAY - 30) * 60e3); return [lower, Math.max(lower, dStart(today) - 60e3)]; }
  return [dStart(today), Math.max(dStart(today), n)];
}
// Opens the Wake-Up Time panel. answering = true when answering the sleep question.
function openWake(answering) {
  wakeAnswering = answering;
  const n = Date.now(), c = liveClock(), f = $("wakeForm"), today = dayOf(n);
  let time;
  const up = C.upDate(c);
  if (!answering && up != null) { const r = wakeRange(dayOf(up) < today, n); time = Math.min(Math.max(up, r[0]), r[1]); }
  else {
    // Answering: starts at the time you tap Yes (to the 5 minutes), never a guess hours before: just up, you only
    // tap Save. A later wake-up time is a change of these two boxes.
    time = Math.min(dStart(today) + Math.floor(minOfDay(n) / 5) * 5 * 60e3, n);
  }
  f.date.value = dayOf(time);
  f.date.min = addDays(today, -1);
  f.date.max = today;
  $("wakeTime").innerHTML = timePicker("wake", minOfDay(time));
  $("notUp").hidden = !(!answering && c.wake != null);
  openPanel("wakeDialog");
}
// Reads the chosen wake-up time, kept within the allowed range.
function readWake() {
  const n = Date.now(), today = dayOf(n), f = $("wakeForm");
  const day = f.date.value === addDays(today, -1) ? f.date.value : today, r = wakeRange(day < today, n);
  const t = dDate(day, readPicker($("wakeTime").querySelector("[data-tp]")));
  return Math.min(Math.max(t, r[0]), r[1]);
}

// Opens the Done At / Change Time / Later panel for one row.
function openAt(target, title, initial) {
  atTarget = target;
  const f = $("atForm");
  $("atTitle").textContent = title;
  f.date.value = dayOf(initial);
  f.date.min = "";
  f.date.max = dayOf(Date.now());
  $("atTime").innerHTML = timePicker("at", minOfDay(initial));
  openPanel("atDialog");
}

