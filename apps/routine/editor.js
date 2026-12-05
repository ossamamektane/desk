"use strict";
// Routine: task and bill editor. See app.js for the required script order.
// ---------- Editor (same choices as the app's editor) ----------
const editor = { open: false, isNew: true, isBill: false, draft: null, baseline: null, amountText: "", times: [] };
// Today for the editor: the day you're living for tasks, the calendar day for bills.
const livingDay = () => dayOf(Date.now()); // a day is the calendar day
// Default reminder time for "any day" tasks: your evening (5-10 PM).
const eveningMinute = () => Math.min(Math.max(Sleep.usualWake(sleepLog) + Sleep.usualDay(sleepLog) - 240, 1020), 1320);
// Now, rounded up to 5 minutes.
const roundedNow = () => Math.min(Math.floor((minOfDay(Date.now()) + 4) / 5) * 5, 23 * 60 + 55);
// A blank bill (monthly, reminds the day before).
function billTemplate() { const it = newItem(Date.now()); it.schedule.unit = "month"; it.reminder = "dayBefore"; return it; }
// Opens the editor for an item. isNew = adding; isBill = bill editor (amount, payment).
function openEditor(item, isNew, isBill) {
  const it = clone(item);
  const s = it.schedule;
  if (!isBill && s.kind === "afterDone" && s.unit === "hour") { s.kind = "repeating"; s.fromDone = true; if (s.nextDueTime != null) s.times = [s.nextDueTime]; s.nextDue = null; s.nextDueTime = null; }
  if (isBill) { if (isNew) it.reminder = "dayBefore"; s.afterWaking = null; if (s.kind === "repeating" && s.unit === "hour") s.unit = "day"; s.times = []; }
  // An item saved with no days picked repeats on its start date's day: show that day checked.
  if (!isNew && s.kind === "repeating") {
    if (s.unit === "week" && !s.weekdays.length) s.weekdays = [weekday(s.start)];
    if (s.unit === "month" && !s.nth && !s.monthDays.length) s.monthDays = [dParts(s.start)[2]];
    if (s.unit === "year" && !s.nth && !s.months.length) s.months = [dParts(s.start)[1]];
  }
  Object.assign(editor, { open: true, isNew, isBill, draft: it, baseline: clone(it), amountText: it.cost != null ? String(+it.cost) : "", times: [...s.times], confirmDelete: false });
  if (isNew && !isBill) { const day = clockNow().day; if (it.schedule.start === dayOf(Date.now()) && day < it.schedule.start) { it.schedule.start = day; editor.baseline.schedule.start = day; } }
  renderEditor();
  openPanel("editor");
  if (isNew && !it.title) setTimeout(() => { const t = $("editorBody").querySelector('[data-f="title"]'); if (t) t.focus(); }, 50);
}
// What the Repeat menu shows (day/week/month...; "any day" items use their period).
function frequency() {
  const s = editor.draft.schedule;
  if (s.kind !== "goal") return s.unit;
  return s.goalPeriod;
}
// The schedule as it would be saved, for the summary line and saving.
function previewSchedule() {
  const d = editor.draft, s = clone(d.schedule);
  s.times = [...editor.times];
  if (editor.isBill) { s.afterWaking = null; if (s.kind !== "goal" && s.unit === "hour") s.unit = "day"; s.times = []; }
  if (s.kind === "repeating" && s.unit === "hour" && s.afterWaking == null && !s.times.length) s.times = [Sleep.usualWake(sleepLog)];
  if (s.kind === "afterDone" && s.unit === "hour" && s.nextDueTime == null) s.nextDueTime = roundedNow();
  if (!editor.isBill && s.kind === "goal" && d.reminder !== "off" && !s.times.length) s.times = [eveningMinute()];
  return S.normalized(s);
}
// True if "The day before" makes sense as a reminder.
function dayBeforeAllowed() {
  const s = editor.draft.schedule;
  if (s.kind === "goal") return false;
  if (s.kind === "once") return true;
  return s.unit !== "hour" && !(s.unit === "day" && s.every === 1);
}
// Automatic payment only for repeating and one-time bills.
const allowsAutopay = () => editor.draft.schedule.kind === "repeating" || editor.draft.schedule.kind === "once";
// The bill being edited is set to pay itself.
const paidAutomatically = () => editor.isBill && editor.draft.autopay && allowsAutopay();
// True if the item has a time of day (decides "At the time" vs "In the morning").
function hasTime() {
  const s = editor.draft.schedule, t = editor.times.length > 0;
  if (s.kind === "repeating") return s.unit === "hour" || s.afterWaking != null || t;
  if (s.kind === "afterDone") return s.unit === "hour" || t;
  return t;
}
// The Amount field as a number, or null if empty/invalid.
function parsedAmount() { const v = parseAmount(editor.amountText); return v != null && v > 0 ? v : null; }
// Calendar-daily and daily-after-completion tasks require a time.
function requiresDailyTime() { const s = editor.draft.schedule; return !editor.isBill && (s.kind === "repeating" || s.kind === "afterDone") && s.unit === "day" && s.every === 1; }
function canSave() {
  if (!editor.draft.title.trim()) return false;
  if (requiresDailyTime() && editor.draft.schedule.afterWaking == null && !editor.times.length) return false;
  if (missingDays()) return false;
  return !editor.isBill || parsedAmount() != null;
}
// Weekly, monthly and yearly items start with no day picked: "day", "month" or null when one is still needed.
// Any number can be picked (the 3rd and the 24th: twice a month).
function missingDays() {
  const s = editor.draft.schedule;
  if (s.kind !== "repeating") return null;
  if (s.unit === "week" && !s.weekdays.length) return "day";
  if (s.unit === "month" && !s.nth && !s.monthDays.length) return "day";
  if (s.unit === "year" && !s.nth && !s.months.length) return "month";
  return null;
}
// After any editor change: fixes combinations that don't make sense (like the app's editor).
function keepConsistent() {
  const d = editor.draft, s = d.schedule;
  if (s.kind === "repeating" && s.unit === "hour" && s.every > 12) s.every = 12;
  if (s.kind === "afterDone") { if (s.nextDue == null) s.nextDue = livingDay(); if (s.unit === "hour" && s.nextDueTime == null) s.nextDueTime = roundedNow(); }
  if (!S.supportsWake(s) && s.afterWaking != null) s.afterWaking = null;
  if (d.reminder === "dayBefore" && !dayBeforeAllowed()) d.reminder = "onTime";
  if (d.reminder === "whenBehind" && s.kind !== "goal") d.reminder = "onTime";
}
// Puts back a sensible reminder when the old one no longer applies.
function restoreReminder() {
  const d = editor.draft;
  if (d.reminder !== "off" && d.reminder !== "whenBehind") return;
  const o = editor.baseline;
  if (o.schedule.kind === "goal" || o.reminder === "whenBehind") d.reminder = editor.isBill ? "dayBefore" : "onTime";
  else d.reminder = o.reminder;
}
// Switches schedule kind (repeating, once, after completion, any day).
function setKind(kind) {
  const s = editor.draft.schedule, wasAnyDay = s.kind === "goal";
  if (kind === "repeating" && wasAnyDay) return;
  s.kind = kind;
  if (kind === "repeating") s.fromDone = false;
  if (wasAnyDay) restoreReminder();
}
// Changes the Repeat unit (hour/day/week/month/year).
function setFrequency(unit) {
  const s = editor.draft.schedule;
  if (unit === frequency()) return;
  if (s.kind === "goal") {
    if (unit === "week" || unit === "month") { s.goalPeriod = unit; return; }
    s.kind = "repeating"; restoreReminder();
  }
  if (s.kind === "afterDone" && unit === "hour") { s.kind = "repeating"; s.fromDone = true; }
  else if (s.kind === "repeating" && s.fromDone && unit !== "hour") { s.kind = "afterDone"; s.fromDone = false; if (s.nextDue == null) s.nextDue = livingDay(); }
  s.unit = unit; s.weekdays = []; s.monthDays = []; s.months = []; s.nth = null;
  if (unit === "hour" && s.afterWaking == null && !editor.isBill) s.afterWaking = 0;
}
// Repeat menu for tasks (Never, Hourly, Daily, ...).
function setTaskRepeat(choice) {
  const s = editor.draft.schedule;
  const current = s.kind === "once" ? "never" : frequency();
  if (choice === current) return;
  if (choice === "never") { setKind("once"); return; }
  if (s.kind === "once") setKind("repeating");
  setFrequency(choice);
}
// "Repeat After Completion" checkbox.
function setRepeatAfter(on) {
  const s = editor.draft.schedule;
  if (s.unit === "hour") { s.kind = "repeating"; s.fromDone = on; }
  else if (on) { const next = S.nextOccurrence(previewSchedule(), livingDay()) || livingDay(); s.kind = "afterDone"; s.nextDue = next; }
  else { s.kind = "repeating"; s.fromDone = false; s.start = s.nextDue || livingDay(); }
}
// "Any Day" vs "Specific Day" for weekly/monthly items.
function setAnyDay(anyDay) {
  const d = editor.draft, s = d.schedule;
  if (anyDay === (s.kind === "goal")) return;
  const unit = frequency();
  if (anyDay) {
    const o = editor.baseline, period = unit === "month" ? "month" : "week";
    const wasEvery = s.every, wd = S.effectiveWeekdays(s).length;
    s.kind = "goal"; s.goalPeriod = period;
    s.goalCount = o.schedule.kind === "goal" && o.schedule.goalPeriod === period ? o.schedule.goalCount : unit === "week" && wasEvery === 1 ? wd : 1;
    d.reminder = o.schedule.kind === "goal" ? o.reminder : editor.isBill ? "off" : "whenBehind";
    if (!editor.isBill && d.reminder !== "off" && !editor.times.length) editor.times = [eveningMinute()];
  } else { s.kind = "repeating"; s.unit = unit; restoreReminder(); }
}
// Repeat menu for bills.
function setBillRepeat(choice) {
  const s = editor.draft.schedule;
  if (choice === "once") { s.kind = "once"; return; }
  if (s.kind === "goal" && (choice === "week" || choice === "month")) { s.goalPeriod = choice; return; }
  if (s.unit !== choice) { s.weekdays = []; s.monthDays = []; s.months = []; s.nth = null; }
  if (s.kind === "afterDone") s.unit = choice; else { s.kind = "repeating"; s.unit = choice; }
  // Everyday spending (coffee, cigarettes) doesn't need a reminder; it can still be turned on.
  if (choice === "day" && editor.isNew) editor.draft.reminder = "off";
}
// Current value for the bill Repeat menu.
function billRepeat() { const s = editor.draft.schedule; if (s.kind === "once") return "once"; const f = frequency(); return f === "hour" ? "day" : f; }
// Changes the start date (and the next due date that depends on it).
function setStart(day) {
  editor.draft.schedule.start = day;
}
// Keeps "after completion" items in step when times are added/removed.
const timesChanged = () => { if (editor.draft.schedule.kind === "afterDone") editor.draft.schedule.nextDueTime = null; };
// Builds a <select> for the editor. options = [[value, label], ...].
function sel(f, options, value, extra = "") {
  return '<select data-f="' + f + '"' + extra + ">" + options.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(value) ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
}
// "Every [n] days": type any number, like Apple's Reminders (hourly up to 12).
const UNIT_NAMES = { hour: ["Hour", "Hours"], day: ["Day", "Days"], week: ["Week", "Weeks"], month: ["Month", "Months"], year: ["Year", "Years"] };
const unitName = (s) => UNIT_NAMES[s.unit][s.every === 1 ? 0 : 1];
function everyRow() {
  const s = editor.draft.schedule, max = s.kind === "repeating" && s.unit === "hour" ? 12 : 999;
  return '<p><label>Every <input type="number" data-f="every" min="1" max="' + max + '" size="3" inputmode="numeric" value="' + s.every + '"> <span id="everyUnit">' + unitName(s) + "</span></label></p>";
}
// "[3] times a week" for any-day items.
const goalWord = (s) => (s.goalCount === 1 ? "time a " : "times a ") + s.goalPeriod;
function goalRow() {
  const s = editor.draft.schedule;
  return '<p><label><input type="number" data-f="goalCount" min="1" max="99" size="3" inputmode="numeric" value="' + s.goalCount + '"> <span id="goalUnit">' + goalWord(s) + "</span></label></p>";
}
// The picked days of the month and months (none until picked).
const monthDaysOf = (s) => s.monthDays || [];
const monthsOf = (s) => s.months || [];
// The start date as "the Nth weekday" (the 5th becomes "last").
function nthOfStart(s) { const d = dParts(s.start)[2], n = Math.ceil(d / 7); return { n: n > 4 ? -1 : n, wd: weekday(s.start) }; }
// "first" + "Sunday" menus.
function nthMenus(s) {
  const wds = [];
  for (let k = 0; k < 7; k++) { const d = ((FIRST_WEEKDAY - 1 + k) % 7) + 1; wds.push([d, new Date(2001, 0, 7 + d - 1, 12).toLocaleDateString(LOC, { weekday: "long" })]); }
  return sel("nthN", [[1, "first"], [2, "second"], [3, "third"], [4, "fourth"], [5, "fifth"], [-1, "last"]], s.nth.n) + " " + sel("nthWd", wds, s.nth.wd);
}
// Under "Every": weekdays (weekly), days of the month or "On the first Sunday" (monthly), months (yearly).
// Picking one is required, so its label ends with " *" like every required field (no sentence about it: Save waits).
function repeatDetails() { return repeatPicker(editor.draft.schedule); }
function repeatPicker(s) {
  if (s.unit === "week") return weekdayRow();
  if (s.unit === "month") {
    const each = !s.nth, on = monthDaysOf(s);
    let h = '<p><label><input type="radio" name="monthMode" data-f="monthMode" value="each"' + (each ? " checked" : "") + "> Each" + (each ? " *" : "") + "</label></p>";
    if (each) {
      h += '<table align="center" cellpadding="2" cellspacing="0" border="1">';
      for (let r = 0; r < 5; r++) {
        h += "<tr>";
        for (let c = 0; c < 7; c++) { const d = r * 7 + c + 1; h += d <= 31 ? '<td align="center"><label>' + d + '<br><input type="checkbox" data-f="md" value="' + d + '"' + (on.includes(d) ? " checked" : "") + ' aria-label="Day ' + d + '"></label></td>' : "<td></td>"; }
        h += "</tr>";
      }
      h += "</table>";
    }
    h += '<p><label><input type="radio" name="monthMode" data-f="monthMode" value="nth"' + (each ? "" : " checked") + "> On the</label>" + (each ? "" : "<br>" + nthMenus(s)) + "</p>";
    return h;
  }
  if (s.unit === "year") {
    const on = monthsOf(s);
    let h = "<p>In" + (s.nth ? "" : " *") + "</p>" + '<table align="center" cellpadding="4" cellspacing="0" border="1">';
    for (let r = 0; r < 3; r++) {
      h += "<tr>";
      for (let c = 0; c < 4; c++) { const m = r * 4 + c + 1, name = new Date(2001, m - 1, 1, 12).toLocaleDateString(LOC, { month: "short" }); h += '<td align="center"><label>' + esc(name) + '<br><input type="checkbox" data-f="mo" value="' + m + '"' + (on.includes(m) ? " checked" : "") + ' aria-label="' + esc(name) + '"></label></td>'; }
      h += "</tr>";
    }
    h += "</table>";
    h += '<p><label><input type="checkbox" data-f="yearNth"' + (s.nth ? " checked" : "") + "> On the</label>" + (s.nth ? "<br>" + nthMenus(s) : "") + "</p>";
    return h;
  }
  return "";
}
// Weekday checkboxes for weekly items.
function weekdayRow() {
  const s = editor.draft.schedule, on = s.weekdays, names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let h = "<p>On *<br>";
  for (let k = 0; k < 7; k++) { const d = ((FIRST_WEEKDAY - 1 + k) % 7) + 1; h += '<label><input type="checkbox" data-f="wd" value="' + d + '"' + (on.includes(d) ? " checked" : "") + "> " + names[d - 1].slice(0, 3) + "</label> "; }
  return h + "</p>";
}
// A labelled date field.
const dateRow = (label, f, value) => "<p><label>" + label + '<br><input type="date" data-f="' + f + '" value="' + esc(value) + '" required></label></p>';
// Time pickers with Add a Time / Remove (up to `limit` times).
function timeRows(limit) {
  let h = "";
  editor.times.forEach((t, k) => { h += "<p>Time " + (editor.times.length > 1 ? k + 1 : "") + "<br>" + timePicker("time" + k, t) + ' <button type="button" data-e="removeTime" value="' + k + '">Remove</button></p>'; });
  if (!editor.times.length) h += requiresDailyTime() ? "<p>Choose a time</p>" : "<p>Time: Any time</p>";
  if (editor.times.length < limit) h += '<p><button type="button" data-e="addTime">Add a Time</button></p>';
  return h;
}
// Draws the editor. Called again after every change so only relevant fields show.
function renderEditor() {
  const d = editor.draft, s = d.schedule, code = db.settings.currency;
  // Like the app's editor: Cancel on the left, the title in the middle, Add or Save on the right.
  const itemName = Array.from(d.title || "").slice(0,45).join("");
  const headingName = itemName.match(/.{1,14}/gu)?.map(esc).join("<wbr>") || "";
  const editorHeading = (editor.isNew ? "New " : "Edit ") + (editor.isBill ? "Bill" : "Task") + (!editor.isNew && itemName ? '<br><small>' + headingName + (Array.from(d.title).length > 45 ? "…" : "") + '</small>' : '');
  // One white list, a field per row with lines between (like Aims, Belongings and Shops): no group names,
  // no gray between groups. Each group's paragraphs become their own rows (rowsOf, below).
  const fields = () => '<tr><td data-rows>', fieldsEnd = "</td></tr>";
  let h = navRow('<button type="button" data-e="cancel">Cancel</button>', editorHeading,
    '<button type="submit" id="saveBtn"' + (canSave() ? "" : " disabled") + ">" + (editor.isNew ? "Add" : "Save") + "</button>");
  h += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000">';
  h += fields("Name") + "<p><label>Title *<br><input data-f=\"title\" value=\"" + esc(d.title) + "\" autocomplete=\"off\" size=\"30\"></label></p>";
  if (editor.isBill) h += "<p><label>Amount (" + esc(Format.symbol(code)) + ") *<br><input data-f=\"amount\" inputmode=\"decimal\" value=\"" + esc(editor.amountText) + "\" size=\"12\"></label></p>";
  h += "<p><label>Notes<br><textarea data-f=\"notes\" rows=\"2\" cols=\"30\">" + esc(d.notes) + "</textarea></label></p>" + fieldsEnd;
  const repeatTask = sel("taskRepeat", [["never", "Never"], ["hour", "Hourly"], ["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]], s.kind === "once" ? "never" : frequency());
  const f = frequency();
  // Specific Day / Any Day menu.
  const anyDayPicker = () => "<p><label>Day<br>" + sel("anyDay", [["no", f === "week" ? "Specific Days" : "Specific Day"], ["yes", "Any Day"]], s.kind === "goal" ? "yes" : "no") + "</label></p>";
  // "Repeat After Completion" checkbox.
  const afterToggle = (label) => '<p><label><input type="checkbox" data-f="repeatAfter"' + (s.kind === "afterDone" || s.fromDone ? " checked" : "") + "> " + label + "</label></p>";
  if (editor.isBill) {
    h += fields("Due") + "<p><label>Repeat<br>" + sel("billRepeat", [["once", "Never"], ["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]], billRepeat()) + "</label></p>";
    if (s.kind === "once") h += dateRow("Date", "start", s.start);
    else if (s.kind === "afterDone") h += everyRow() + afterToggle("Repeat After Payment") + dateRow("Next Date", "nextDue", s.nextDue || s.start);
    else {
      if (f === "week" || f === "month") h += anyDayPicker();
      if (s.kind === "goal") h += goalRow();
      else { h += everyRow(); if (!d.autopay) h += afterToggle("Repeat After Payment"); h += repeatDetails(); h += dateRow("Start Date", "start", s.start); }
    }
    h += fieldsEnd;
    // How the money leaves: methods that pay themselves, and ones you pay by hand.
    const method = I.payment(d), group = (auto) => Object.entries(I.PAYMENTS).filter(([, m]) => m.auto === auto && (!auto || allowsAutopay()))
      .map(([k, m]) => '<option value="' + k + '"' + (k === method ? " selected" : "") + ">" + m.name + "</option>").join("");
    h += fields("Payment") + "<p><label>Paid With<br><select data-f=\"payment\">" + (allowsAutopay() ? '<optgroup label="Pays Itself">' + group(true) + "</optgroup>" : "") + '<optgroup label="By Hand">' + group(false) + "</optgroup></select></label></p>";
    if (!I.PAYMENTS[method].auto && allowsAutopay()) h += '<p><label><input type="checkbox" data-f="counted"' + (d.autopay ? " checked" : "") + "> Count as Paid</label><br><small>Marked paid on each date without a check-off.</small></p>";
    // Any day: there's no date to pay it on, so it's always counted (same box, already ticked).
    else if (s.kind === "goal") h += '<p><label><input type="checkbox" checked disabled> Count as Paid</label><br><small>Always counted: there\'s no date to pay it on.</small></p>';
    if (s.kind !== "goal" && !paidAutomatically()) {
      const o = [["off", "None"]]; if (dayBeforeAllowed()) o.push(["dayBefore", "The day before"]); o.push(["onTime", "On the day"]);
      h += "<p><label>Remind Me<br>" + sel("reminder", o, d.reminder) + "</label></p>";
    }
    h += fieldsEnd;
  } else {
    h += fields("Repeat") + "<p><label>Repeat<br>" + repeatTask + "</label></p>";
    if (s.kind === "afterDone") h += everyRow() + afterToggle("Repeat After Completion") + dateRow("Next Date", "nextDue", s.nextDue || s.start);
    else if (s.kind === "once") h += dateRow("Date", "start", s.start);
    else {
      if (f === "week" || f === "month") h += anyDayPicker();
      if (s.kind === "goal") h += goalRow();
      else {
        h += everyRow() + afterToggle("Repeat After Completion");
        h += repeatDetails();
        if (s.unit !== "hour" || s.start > livingDay()) h += dateRow("Start Date", "start", s.start);
      }
    }
    h += fieldsEnd;
    if (s.kind !== "goal") {
      h += fields(requiresDailyTime() ? "Time *" : "Time");
      if (s.kind === "afterDone" || s.kind === "once") h += timeRows(1);
      else {
        if (S.supportsWake(s)) {
          h += '<p><label><input type="checkbox" data-f="wake"' + (s.afterWaking != null ? " checked" : "") + "> After I Wake Up</label></p>";
          if (s.afterWaking != null) h += "<p>" + (s.unit === "hour" ? "Starts" : "Time") + "<br>" + wakeOffsetMenu(s.afterWaking) + "</p>";
        }
        if (s.unit === "hour") { if (s.afterWaking == null) h += "<p>Starts<br>" + timePicker("single", editor.times.length ? editor.times[0] : Sleep.usualWake(sleepLog)) + "</p>"; }
        else if (s.afterWaking == null) h += timeRows(12);
      }
      h += fieldsEnd;
    }
    const o = [["off", "None"]];
    if (s.kind === "goal") o.push(["whenBehind", "When I'm behind"], ["onTime", "Every day"]);
    else { o.push(["onTime", hasTime() ? "At the time" : "In the morning"]); if (dayBeforeAllowed()) o.push(["dayBefore", "The day before"]); }
    h += fields("Reminder") + "<p><label>Remind Me<br>" + sel("reminder", o, d.reminder) + "</label></p>";
    if (s.kind === "goal" && d.reminder !== "off") h += "<p>Time<br>" + timePicker("single", editor.times.length ? editor.times[0] : eveningMinute()) + "</p>";
    h += fieldsEnd;
  }
  h += "<tr><td align=\"center\"><small id=\"sumLine\">" + (missingDays() ? "" : esc(S.summary(previewSchedule()))) + "</small></td></tr>";
  if (!editor.isNew) {
    h += fields("Pause") + '<p><label><input type="checkbox" data-f="paused"' + (d.paused ? " checked" : "") + "> Paused</label></p>" + fieldsEnd;
    const recent = [...d.log].sort((a, b) => b.at - a.at).slice(0, 5);
    let history = "";
    if (recent.length) {
      history = '<table cellpadding="4" cellspacing="0" frame="void" rules="rows" bordercolor="#000000">';
      for (const e of recent) history += "<tr><td>" + (e.kind === "done" ? (editor.isBill ? "Paid" : "Done") : "Skipped") + "</td><td>" + esc(new Date(e.at).toLocaleString(LOC, { dateStyle: "medium", timeStyle: "short" })) + "</td><td align=\"right\">" + (editor.isBill && e.amount != null ? esc(Format.money(e.amount, code)) : "") + "</td></tr>";
      history = disclosure("History", history + "</table>");
    }
    // History, a paragraph space apart from the groups above. Delete (data-desk-delete) stays fixed at the bottom of a popup.
    if (history) h += "<tr><td>" + history + "</td></tr>";
  }
  h += "</table>";
  if (!editor.isNew) {
    h += '<p align="center" data-desk-delete><button type="button" data-e="delete">' + (editor.isBill ? "Delete Bill" : "Delete Task") + "</button></p>";
  }
  $("editorBody").innerHTML = h;
  rowsOf($("editorBody"));
  editor.shape = editorShape();
}
// Splits each group cell (data-rows) into rows: a paragraph's contents or a table, each its own row.
function rowsOf(root) {
  for (const td of root.querySelectorAll("td[data-rows]")) {
    const tr = td.parentNode;
    for (const el of [...td.children]) {
      const row = tr.ownerDocument.createElement("tr"), cell = row.insertCell();
      if (el.tagName === "P") { if (el.getAttribute("align")) cell.setAttribute("align", el.getAttribute("align")); while (el.firstChild) cell.appendChild(el.firstChild); }
      else { cell.setAttribute("align", "center"); cell.appendChild(el); }
      tr.parentNode.insertBefore(row, tr);
    }
    tr.remove();
  }
}
// What decides which editor fields show (changing a number redraws only if this changes).
function editorShape() { const s = editor.draft.schedule, d = editor.draft; return JSON.stringify([S.supportsWake(s), dayBeforeAllowed(), d.reminder, s.afterWaking != null, requiresDailyTime()]); }
// Handles a change to any editor field (data-f tells which), then redraws.
function editorChange(t) {
  const d = editor.draft, s = d.schedule, f = t.dataset.f;
  const tp = t.closest("[data-tp]");
  if (tp) {
    // Currency name in the user's language, like "Moroccan Dirham".
    const name = tp.dataset.tp, m = readPicker(tp);
    if (name === "single") { if (s.kind === "afterDone") s.nextDueTime = null; editor.times = editor.times.length ? [m, ...editor.times.slice(1)] : [m]; }
    else { editor.times[+name.slice(4)] = m; timesChanged(); }
  }
  else switch (f) {
    case "taskRepeat": setTaskRepeat(t.value); keepConsistent(); break;
    case "billRepeat": setBillRepeat(t.value); keepConsistent(); break;
    case "anyDay": setAnyDay(t.value === "yes"); keepConsistent(); break;
    case "every": case "goalCount": {
      if (f === "every") { s.every = Math.min(Math.max(Math.round(+t.value) || 1, 1), +t.max || 999); keepConsistent(); }
      else s.goalCount = Math.min(Math.max(Math.round(+t.value) || 1, 1), 99);
      // Redraw only if other fields depend on it (so a click on Save right after typing still works).
      if (editorShape() === editor.shape) {
        t.value = f === "every" ? s.every : s.goalCount;
        if (f === "every") $("everyUnit").textContent = unitName(s); else $("goalUnit").textContent = goalWord(s);
        $("sumLine").textContent = missingDays() ? "" : S.summary(previewSchedule());
        return;
      }
      break;
    }
    case "md": {
      const v = +t.value, cur = monthDaysOf(s).slice();
      if (t.checked) { if (!cur.includes(v)) cur.push(v); } else if (cur.includes(v)) cur.splice(cur.indexOf(v), 1);
      s.monthDays = cur.sort((a, b) => a - b); break;
    }
    case "monthMode": s.nth = t.value === "nth" ? nthOfStart(s) : null; break;
    case "yearNth": s.nth = t.checked ? nthOfStart(s) : null; break;
    case "nthN": s.nth = Object.assign({}, s.nth, { n: +t.value }); break;
    case "nthWd": s.nth = Object.assign({}, s.nth, { wd: +t.value }); break;
    case "mo": {
      const v = +t.value, cur = monthsOf(s).slice();
      if (t.checked) { if (!cur.includes(v)) cur.push(v); } else if (cur.includes(v)) cur.splice(cur.indexOf(v), 1);
      s.months = cur.sort((a, b) => a - b); break;
    }
    case "repeatAfter": setRepeatAfter(t.checked); keepConsistent(); break;
    case "wd": {
      const v = +t.value, cur = s.weekdays.slice();
      if (t.checked) { if (!cur.includes(v)) cur.push(v); } else if (cur.includes(v)) cur.splice(cur.indexOf(v), 1);
      s.weekdays = cur.sort((a, b) => a - b); break;
    }
    case "start": if (validDay(t.value)) setStart(t.value); break;
    case "nextDue": if (validDay(t.value)) { s.nextDue = t.value; s.nextDueTime = s.unit === "hour" ? (s.nextDueTime != null ? s.nextDueTime : roundedNow()) : null; } break;
    case "wake": s.afterWaking = t.checked ? (s.afterWaking != null ? s.afterWaking : 0) : null; break;
    case "reminder":
      d.reminder = t.value;
      if (!editor.isBill && s.kind === "goal" && d.reminder !== "off" && !editor.times.length) editor.times = [eveningMinute()];
      break;
    case "payment": d.payment = t.value; d.autopay = I.PAYMENTS[t.value].auto; break;
    case "counted": d.autopay = t.checked; break;
    case "paused": d.paused = t.checked; break;
    case "offset": s.afterWaking = Math.min(1080, Math.max(0, +t.value)); break;
    default: return;
  }
  renderEditor();
}
// Validates and saves the editor's item.
function saveEditor() {
  if (!canSave()) return;
  const item = clone(editor.draft), base = editor.baseline;
  item.title = item.title.trim(); item.notes = (item.notes || "").trim();
  item.schedule = previewSchedule();
  item.cost = editor.isBill ? parsedAmount() : null;
  if (editor.isBill) item.payment = I.payment(item);
  if (item.cost == null || !allowsAutopay()) item.autopay = false;
  if (I.isAutopay(item) || I.isAnyDayBill(item)) item.reminder = "off";
  if (item.reminder === "dayBefore" && !dayBeforeAllowed()) item.reminder = "onTime";
  const today = livingDay();
  if (item.paused !== base.paused) { const p = item.paused; item.paused = base.paused; I.setPaused(item, p, today); }
  if (editor.isNew) { item.createdAt = Date.now(); item.trackFrom = today; }
  else if (JSON.stringify(item.schedule) !== JSON.stringify(S.normalized(base.schedule))) { item.trackFrom = today; item.snoozes = []; }
  closeEditor();
  saveItem(item);
  if (item.reminder !== "off" && typeof Notification !== "undefined" && Notification.permission === "default" && db.settings.reminders) Notification.requestPermission().then(() => { renderNotify(); planReminders(); });
}
// Closes the editor without saving.
function closeEditor() { editor.open = false; closePanel("editor"); render(); }

