"use strict";
// Routine: task and bill editor. See app.js for the required script order.
// ---------- Editor (same choices as the app's editor) ----------
const editor = { open: false, isNew: true, isBill: false, draft: null, baseline: null, amountText: "", times: [] };
// The day you are living: it starts when you wake up, so an edit after midnight, before sleeping, still counts for
// today (the calendar day made it start tomorrow, and the task waited for "after waking").
const livingDay = () => liveClock().day;
// Default reminder time for "any day" tasks: your evening (5-10 PM).
// Now, rounded up to 5 minutes.
const roundedNow = () => Math.min(Math.floor((minOfDay(Date.now()) + 4) / 5) * 5, 23 * 60 + 55);
// A blank bill (monthly, reminds the day before).
function billTemplate() { const it = newItem(Date.now()); it.schedule.unit = "month"; it.reminder = "dayBefore"; return it; }
// Opens the editor for an item. isNew = adding; isBill = bill editor (amount, payment).
function openEditor(item, isNew, isBill) {
  const it = clone(item);
  const s = it.schedule;
  if (!isBill && s.kind === "afterDone" && S.inDay(s.unit)) { s.kind = "repeating"; s.fromDone = true; if (s.nextDueTime != null) s.times = [s.nextDueTime]; s.nextDue = null; s.nextDueTime = null; }
  // A new bill starts with Cash, counted as paid when you check it off: a reminder to pay, on Today at a time. Forgetting
  // a bill costs more than one reminder too many; Count as Paid "By Itself" makes it only counted (no reminder).
  if (isBill) { if (isNew) { it.payment = "cash"; it.autopay = false; it.reminder = "onTime"; } if (s.kind === "repeating" && S.inDay(s.unit)) s.unit = "day"; }
  // An item saved with no days picked repeats on its start date's day: show that day checked.
  if (!isNew && s.kind === "repeating") {
    if (s.unit === "week" && !s.weekdays.length) s.weekdays = [weekday(s.start)];
    if (s.unit === "month" && !s.nth && !s.monthDays.length) s.monthDays = [dParts(s.start)[2]];
    if (s.unit === "year" && !s.nth && !s.months.length) s.months = [dParts(s.start)[1]];
  }
  Object.assign(editor, { open: true, isNew, isBill, draft: it, baseline: clone(it), amountText: it.cost != null ? String(+it.cost) : "", times: [...s.times], confirmDelete: false, paidBefore: null });
  // New tasks, and bills that need a Time (you tick them, or they remind you, also saved before it was needed), start
  // at "when you wake up".
  if ((isBill ? billTimed() : isNew) && S.supportsWake(s) && !S.isHourly(s) && s.afterWaking == null && !s.times.length) { s.afterWaking = 0; editor.baseline.schedule.afterWaking = 0; }
  if (isNew) { const day = clockNow().day; if (it.schedule.start === dayOf(Date.now()) && day < it.schedule.start) { it.schedule.start = day; editor.baseline.schedule.start = day; } }
  renderEditor();
  openPanel("editor");
  if (isNew && !it.title) { const t = $("editorBody").querySelector('[data-f="title"]'); if (t) t.focus(); }
}
// What the Repeat menu shows (day/week/month...; "any day" bills use their period).
function frequency() {
  const s = editor.draft.schedule;
  return s.kind === "goal" ? s.goalPeriod : s.unit;
}
// A bill that needs nothing from you (any day, Count as Paid, pays itself): nothing to tick, so no Time unless it reminds you.
const billAutomatic = () => editor.isBill && (editor.draft.schedule.kind === "goal" || paidAutomatically());
// A bill has a Time when something happens at one: you tick it, or it reminds you. One counted by itself with no
// reminder has none (nothing happens at a time); give it a reminder and its Time comes back, as the reminder's time.
const billReminds = () => editor.isBill && editor.draft.schedule.kind !== "goal" && editor.draft.reminder !== "off";
const billTimed = () => !billAutomatic() || billReminds();
// The schedule as it would be saved, for the summary line and saving.
function previewSchedule() {
  const d = editor.draft, s = clone(d.schedule);
  s.times = [...editor.times];
  if (editor.isBill && s.kind !== "goal" && S.inDay(s.unit)) s.unit = "day";
  if (!billTimed()) { s.times = []; s.afterWaking = null; }
  if (s.kind === "repeating" && S.inDay(s.unit) && s.afterWaking == null && !s.times.length) s.times = [Sleep.usualWake(sleepLog)];
  if (s.kind === "afterDone" && S.inDay(s.unit) && s.nextDueTime == null) s.nextDueTime = roundedNow();
  return S.normalized(s);
}
// True if "The day before" makes sense as a reminder.
function dayBeforeAllowed() {
  const s = editor.draft.schedule;
  if (s.kind === "goal") return false;
  if (s.kind === "once") return true;
  return !S.inDay(s.unit) && !(s.unit === "day" && s.every === 1);
}
// Automatic payment only for repeating and one-time bills.
const allowsAutopay = () => editor.draft.schedule.kind === "repeating" || editor.draft.schedule.kind === "once";
// The bill being edited is set to pay itself.
const paidAutomatically = () => editor.isBill && editor.draft.autopay && allowsAutopay();
// What's wrong with a typed Amount (empty is just still needed: its *), said when Add is tapped.
const amountProblem = () => (editor.amountText.trim() && parsedAmount() == null ? "Enter an amount above 0." : "");
// The Amount field as a number, or null if empty/invalid.
function parsedAmount() { const v = parseAmount(editor.amountText); return v != null && v > 0 ? v : null; }
// Every task and bill you do needs a time: set times or "After I Wake Up" (hourly ones always have one).
function requiresTime() { return !S.isHourly(editor.draft.schedule) && billTimed(); }
function canSave() {
  if (!editor.draft.title.trim()) return false;
  if (requiresTime() && editor.draft.schedule.afterWaking == null && !editor.times.length) return false;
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
  if (s.kind !== "goal" && s.every > S.maxEvery(s.unit)) s.every = S.maxEvery(s.unit); // see S.maxEvery
  if (s.kind === "afterDone") { if (s.nextDue == null) s.nextDue = livingDay(); if (S.inDay(s.unit) && s.nextDueTime == null) s.nextDueTime = roundedNow(); }
  if (!S.supportsWake(s) && s.afterWaking != null) s.afterWaking = null;
  if (d.reminder === "dayBefore" && !dayBeforeAllowed()) d.reminder = "onTime";
}
// Switches schedule kind (repeating, once, after completion).
function setKind(kind) {
  const s = editor.draft.schedule;
  s.kind = kind;
  if (kind === "repeating") s.fromDone = false;
}
// Changes the Repeat unit (minute/hour/day/week/month/year).
function setFrequency(unit) {
  const s = editor.draft.schedule;
  if (unit === frequency()) return;
  if (s.kind === "goal") { if (unit === "week" || unit === "month") { s.goalPeriod = unit; return; } s.kind = "repeating"; }
  if (s.kind === "afterDone" && S.inDay(unit)) { s.kind = "repeating"; s.fromDone = true; }
  else if (s.kind === "repeating" && s.fromDone && !S.inDay(unit)) { s.kind = "afterDone"; s.fromDone = false; if (s.nextDue == null) s.nextDue = livingDay(); }
  // Minutes count in tens, not ones: switching to or from them starts Every at 30 minutes, or at 1.
  if ((unit === "minute") !== (s.unit === "minute")) s.every = unit === "minute" ? 30 : 1;
  s.unit = unit; s.every = Math.min(s.every, S.maxEvery(unit)); s.weekdays = []; s.monthDays = []; s.months = []; s.nth = null;
  if (S.inDay(unit) && s.afterWaking == null && !editor.isBill) s.afterWaking = 0;
}
// Repeat menu for tasks (Never, Minutely, Hourly, Daily, ...).
function setTaskRepeat(choice) {
  const s = editor.draft.schedule;
  const current = s.kind === "once" ? "never" : frequency();
  if (choice === current) return;
  if (choice === "never") { setKind("once"); return; }
  if (s.kind === "once") setKind("repeating");
  setFrequency(choice);
}
// Restore a self-paying method only if it wasn't replaced while the route required payment by hand.
function restorePaidBefore() {
  if (editor.isBill && editor.paidBefore) { editor.draft.payment = editor.paidBefore; editor.draft.autopay = true; editor.paidBefore = null; }
}
// "Repeat After Completion" checkbox.
function setRepeatAfter(on) {
  const s = editor.draft.schedule;
  if (S.inDay(s.unit)) { s.kind = "repeating"; s.fromDone = on; }
  else if (on) {
    const next = S.nextOccurrence(previewSchedule(), livingDay()) || livingDay(); s.kind = "afterDone"; s.nextDue = next;
    // A bill that repeats after payment starts from your tick: paid by hand, counted when checked off.
    const d = editor.draft;
    if (editor.isBill) { if (I.PAYMENTS[I.payment(d)].auto) { editor.paidBefore = I.payment(d); d.payment = "cash"; } setCounted(false); }
  }
  else {
    s.kind = "repeating"; s.fromDone = false; s.start = s.nextDue || livingDay();
    restorePaidBefore();
  }
}
// "Any Day" vs "Specific Day" for weekly/monthly bills (everyday spending): any day is always counted as paid.
function setAnyDay(anyDay) {
  const d = editor.draft, s = d.schedule;
  if (anyDay === (s.kind === "goal")) return;
  const unit = frequency();
  if (anyDay) {
    const o = editor.baseline, period = unit === "month" ? "month" : "week", wd = S.effectiveWeekdays(s).length;
    s.goalCount = o.schedule.kind === "goal" && o.schedule.goalPeriod === period ? o.schedule.goalCount : unit === "week" && s.every === 1 ? wd : 1;
    // Any Day has no automatic payment date: show the hand method actually saved, not a hidden auto method.
    if (I.PAYMENTS[I.payment(d)].auto) { editor.paidBefore = I.payment(d); d.payment = "cash"; }
    s.kind = "goal"; s.goalPeriod = period; d.reminder = "off";
  } else { s.kind = "repeating"; s.unit = unit; d.autopay = true; d.reminder = "onTime"; restorePaidBefore(); }
}
// Count as Paid off: the bill goes on Today, so it gets a time ("when you wake up") if it had none.
function setCounted(on) {
  const d = editor.draft, s = d.schedule;
  d.autopay = on;
  if (!on && S.supportsWake(s) && s.afterWaking == null && !editor.times.length) s.afterWaking = 0;
}
// What a bill asks of you and how it's paid, right after its Repeat and Day (which decide them: Any Day has no date
// to remind about or tick, After Payment needs the tick). Each field comes before the ones it turns on or off:
// - Remind Me: for either kind. Its time is the bill's Time, which shows whenever something happens at one (you tick
//   it, or it reminds you): a bill counted by itself has a Time only with a reminder. Any Day: never (no date).
// - Paid With: how the money leaves (methods that pay themselves, and ones you pay by hand).
// - Count as Paid: When I Check It Off (on Today at its Time, to tick) or By Itself (marked paid on its dates, only
//   counted). Fixed when the bill can't choose, saying why: Paid With pays it, Any Day has no date, one
//   repeating after payment starts from the tick.
// Each says what it does now, from the others.
function paymentRows() {
  const d = editor.draft, s = d.schedule, method = I.payment(d), auto = I.PAYMENTS[method].auto && allowsAutopay();
  const fixed = s.kind === "goal" || auto ? "on" : !allowsAutopay() ? "off" : null, value = fixed || (d.autopay ? "on" : "off");
  let h;
  const remind = value === "on" ? (d.reminder === "off" ? "No reminder, so no Time." : "Reminds you at its Time below.") : null;
  if (s.kind === "goal") h = '<p><label>Remind Me<br><select data-f="reminder" disabled><option>None</option></select></label><br><small>Any Day has no date to remind about.</small></p>';
  else h = "<p><label>Remind Me<br>" + sel("reminder", reminderOptions(), d.reminder) + "</label>" + (remind ? "<br><small>" + remind + "</small>" : "") + "</p>";
  const group = (a) => Object.entries(I.PAYMENTS).filter(([, m]) => m.auto === a && (!a || allowsAutopay()))
    .map(([k, m]) => '<option value="' + k + '"' + (k === method ? " selected" : "") + ">" + m.name + "</option>").join("");
  h += "<p><label>Paid With<br><select data-f=\"payment\">" + (allowsAutopay() ? '<optgroup label="Pays Itself">' + group(true) + "</optgroup>" : "") + '<optgroup label="By Hand">' + group(false) + "</optgroup></select></label></p>";
  const by = s.kind === "once" ? "By Itself on the Date" : s.kind === "goal" ? "By Itself" : "By Itself on Each Date";
  const why = s.kind === "goal" ? "Any Day has no date: it's counted in your totals."
    : auto ? "Paid With pays it automatically on its dates."
    : fixed === "off" ? "It repeats from when you tick it."
    : value === "on" ? "Counted in your totals on its dates, with nothing to tick."
    : "On Today at its Time, until you tick it.";
  h += '<p><label>Count as Paid<br><select data-f="counted"' + (fixed ? " disabled" : "") + '><option value="off"' + (value === "off" ? " selected" : "") + '>When I Check It Off</option><option value="on"' + (value === "on" ? " selected" : "") + ">" + by + "</option></select></label><br><small>" + why + "</small></p>";
  return h;
}
// A bill's Remind Me choices: at its Time (a bill with a reminder always has one), and the day before where that makes
// sense. Tasks have none: a task always reminds you at its Time.
function reminderOptions() {
  const o = [["off", "None"], ["onTime", "At the time"]];
  if (dayBeforeAllowed()) o.push(["dayBefore", "The day before"]);
  return o;
}
// Repeat menu for bills.
function setBillRepeat(choice) {
  const s = editor.draft.schedule;
  if (choice === "once") { if (s.kind === "afterDone" || s.kind === "goal") restorePaidBefore(); s.kind = "once"; return; }
  if (s.kind === "goal" && (choice === "week" || choice === "month")) { s.goalPeriod = choice; return; }
  if (s.kind === "goal") restorePaidBefore();
  if (s.unit !== choice) { s.weekdays = []; s.monthDays = []; s.months = []; s.nth = null; }
  if (s.kind === "afterDone") s.unit = choice; else { s.kind = "repeating"; s.unit = choice; }
  // Everyday spending (coffee, cigarettes) doesn't need a reminder; it can still be turned on.
  if (choice === "day" && editor.isNew) editor.draft.reminder = "off";
}
// Current value for the bill Repeat menu.
function billRepeat() { const s = editor.draft.schedule; if (s.kind === "once") return "once"; const f = frequency(); return S.inDay(f) ? "day" : f; }
// Changes the start date (and the next due date that depends on it).
function setStart(day) {
  editor.draft.schedule.start = day;
}
// Keeps "after completion" items in step when times are added/removed.
const timesChanged = () => { if (editor.draft.schedule.kind === "afterDone") editor.draft.schedule.nextDueTime = null; };
// "[3] times a week" for any-day bills.
const goalWord = (s) => (s.goalCount === 1 ? "time a " : "times a ") + s.goalPeriod;
function goalRow() {
  const s = editor.draft.schedule;
  return '<p><label><input type="number" data-f="goalCount" min="1" max="99" size="3" inputmode="numeric" value="' + s.goalCount + '" required> <span id="goalUnit">' + goalWord(s) + "</span></label></p>";
}
// The line at the end of the editor: the schedule in words, and for monthly and yearly ones the next 3 dates,
// worked out from the real calendar (a fifth Monday or the 31st only in months that have one, so those are skipped).
function sumHTML() {
  if (missingDays()) return "";
  const s = previewSchedule();
  let h = esc(S.summary(s));
  if (s.kind === "repeating" && (s.unit === "month" || s.unit === "year")) {
    const next = []; let d = livingDay();
    while (next.length < 3) { const n = S.nextOccurrence(s, d); if (!n) break; next.push(Format.shortDay(n)); d = addDays(n, 1); }
    if (next.length) h += "<br>Next: " + esc(next.join(", "));
  }
  return h;
}
// Builds a <select> for the editor. options = [[value, label], ...].
function sel(f, options, value, extra = "") {
  return '<select data-f="' + f + '"' + extra + ">" + options.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(value) ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
}
// "Every [n] days": type the number, like Apple's Reminders, up to where the next repeat takes over (S.maxEvery).
const UNIT_NAMES = { minute: ["Minute", "Minutes"], hour: ["Hour", "Hours"], day: ["Day", "Days"], week: ["Week", "Weeks"], month: ["Month", "Months"], year: ["Year", "Years"] };
const unitName = (s) => UNIT_NAMES[s.unit][s.every === 1 ? 0 : 1];
function everyRow() {
  const s = editor.draft.schedule, max = S.maxEvery(s.unit);
  return '<p><label>Every <input type="number" data-f="every" min="1" max="' + max + '" size="3" inputmode="numeric" value="' + s.every + '"> <span id="everyUnit">' + unitName(s) + "</span></label></p>";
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
// Picking one is required, so its label ends with " *" while none is, like every required field (no sentence about it:
// Add waits, and a tap on it points at the first box: data-needed, look.js).
const needed = (missing, say) => (missing ? ' data-needed="' + esc(say) + '"' : "");
function repeatDetails() { return repeatPicker(editor.draft.schedule); }
function repeatPicker(s) {
  if (s.unit === "week") return weekdayRow();
  if (s.unit === "month") {
    const each = !s.nth, on = monthDaysOf(s);
    let h = '<p><label><input type="radio" name="monthMode" data-f="monthMode" value="each"' + (each ? " checked" : "") + "> Each" + (each && !on.length ? " *" : "") + "</label></p>";
    if (each) {
      h += '<table align="center" cellpadding="2" cellspacing="0" border="1">';
      for (let r = 0; r < 5; r++) {
        h += "<tr>";
        for (let c = 0; c < 7; c++) { const d = r * 7 + c + 1; h += d <= 31 ? '<td align="center"><label>' + d + '<br><input type="checkbox" data-f="md" value="' + d + '"' + (on.includes(d) ? " checked" : "") + (d === 1 ? needed(!on.length, "Pick a day.") : "") + ' aria-label="Day ' + d + '"></label></td>' : "<td></td>"; }
        h += "</tr>";
      }
      h += "</table>";
    }
    h += '<p><label><input type="radio" name="monthMode" data-f="monthMode" value="nth"' + (each ? "" : " checked") + "> On the</label>" + (each ? "" : "<br>" + nthMenus(s)) + "</p>";
    return h;
  }
  if (s.unit === "year") {
    const on = monthsOf(s);
    let h = "<p>In" + (s.nth || on.length ? "" : " *") + "</p>" + '<table align="center" cellpadding="4" cellspacing="0" border="1">';
    for (let r = 0; r < 3; r++) {
      h += "<tr>";
      for (let c = 0; c < 4; c++) { const m = r * 4 + c + 1, name = new Date(2001, m - 1, 1, 12).toLocaleDateString(LOC, { month: "short" }); h += '<td align="center"><label>' + esc(name) + '<br><input type="checkbox" data-f="mo" value="' + m + '"' + (on.includes(m) ? " checked" : "") + (m === 1 ? needed(!s.nth && !on.length, "Pick a month.") : "") + ' aria-label="' + esc(name) + '"></label></td>'; }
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
  let h = "<p>On" + (on.length ? "" : " *") + "<br>";
  for (let k = 0; k < 7; k++) { const d = ((FIRST_WEEKDAY - 1 + k) % 7) + 1; h += '<label><input type="checkbox" data-f="wd" value="' + d + '"' + (on.includes(d) ? " checked" : "") + (!k ? needed(!on.length, "Pick a day.") : "") + "> " + names[d - 1].slice(0, 3) + "</label> "; }
  return h + "</p>";
}
// A labelled date field.
const dateRow = (label, f, value) => "<p><label>" + label + '<br><input type="date" data-f="' + f + '" value="' + esc(value) + '" required></label></p>';
// Time pickers with Add / Add Another / Remove (up to `limit` times).
function timeRows(limit) {
  let h = "";
  editor.times.forEach((t, k) => { h += "<p><label>Time" + (editor.times.length > 1 ? " " + (k + 1) : "") + "<br>" + timePicker("time" + k, t, requiresTime()) + '</label> <button type="button" data-e="removeTime" value="' + k + '">Remove</button></p>'; });
  // None yet: the button is where the time goes, so it carries the field's name (and its * when one is needed).
  if (editor.times.length < limit) h += "<p>" + (editor.times.length ? "" : "Time" + (requiresTime() ? " *" : "") + "<br>") + '<button type="button" data-e="addTime">' + (editor.times.length ? "Add Another" : "Add") + "</button></p>";
  return h;
}
// Steps, like times: one field each with Remove, then Add / Add Another. What they do is said once, under them.
function stepRows() {
  const steps = editor.draft.steps || [];
  let h = "";
  // Order: Move Up on every step but the first (any order is a few taps; no dragging in Desk).
  steps.forEach((x, k) => { h += "<p><label>Step " + (k + 1) + '<br><input data-f="step" data-k="' + k + '" value="' + esc(x) + '" autocomplete="off" size="24"></label> ' + (k ? '<button type="button" data-e="upStep" value="' + k + '">Move Up</button> ' : "") + '<button type="button" data-e="removeStep" value="' + k + '">Remove</button></p>'; });
  // A bill counted by itself isn't on Today, so its steps are only its list (what it covers), shown under its name.
  const say = "<small>" + (billAutomatic() ? "Its list, shown under its name on Bills." : "Checked one by one on Today; the last one " + (editor.isBill ? "marks it paid" : "checks the task") + ".") + "</small>";
  if (steps.length < 20) return h + "<p>" + (steps.length ? "" : "Steps<br>") + '<button type="button" data-e="addStep">' + (steps.length ? "Add Another" : "Add") + "</button><br>" + say + "</p>";
  return h + "<p>" + say + "</p>";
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
  // Time, for tasks and bills alike: after waking or set times (hourly: when it starts). Every one has a time.
  const timeFields = () => {
    let h = fields("Time");
    if (S.supportsWake(s)) {
      // With no time yet, a tap on the greyed-out Add points here (look.js data-needed).
      const none = requiresTime() && s.afterWaking == null && !editor.times.length;
      h += '<p><label><input type="checkbox" data-f="wake"' + (s.afterWaking != null ? " checked" : "") + needed(none, "Check this, or add a time.") + "> After I Wake Up</label></p>";
      if (s.afterWaking != null) h += "<p><label>" + (S.inDay(s.unit) ? "Starts" : "Time") + "<br>" + wakeOffsetMenu(s.afterWaking, true) + "</label></p>";
    }
    if (S.isHourly(s)) { if (s.afterWaking == null) h += "<p><label>Starts<br>" + timePicker("single", editor.times.length ? editor.times[0] : Sleep.usualWake(sleepLog), true) + "</label></p>"; }
    else if (s.afterWaking == null) h += timeRows(s.kind === "repeating" ? 12 : 1);
    return h + fieldsEnd;
  };
  let h = navRow('<button type="button" data-e="cancel">Cancel</button>', editorHeading,
    '<button type="submit" id="saveBtn"' + (canSave() ? "" : " disabled") + ">" + (editor.isNew ? "Add" : "Save") + "</button>");
  h += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000">';
  h += fields("Name") + "<p><label>Title<br><input data-f=\"title\" required value=\"" + esc(d.title) + "\" autocomplete=\"off\" size=\"30\"></label></p>";
  if (editor.isBill) h += "<p><label>Amount (" + esc(Format.symbol(code)) + ")<br><input data-f=\"amount\" required inputmode=\"decimal\" value=\"" + esc(editor.amountText) + "\" size=\"12\"></label></p>";
  h += fieldsEnd;
  const repeatTask = sel("taskRepeat", [["never", "Never"], ["minute", "Minutely"], ["hour", "Hourly"], ["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]], s.kind === "once" ? "never" : frequency());
  const f = frequency();
  // "Repeat After Completion" checkbox.
  const afterToggle = (label) => '<p><label><input type="checkbox" data-f="repeatAfter"' + (s.kind === "afterDone" || s.fromDone ? " checked" : "") + "> " + label + "</label></p>";
  if (editor.isBill) {
    h += fields("Due") + "<p><label>Repeat<br>" + sel("billRepeat", [["once", "Never"], ["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["year", "Yearly"]], billRepeat()) + "</label></p>";
    // Weekly and monthly: Day picks the route first (Specific Days, Any Day, or After Payment: from when you pay),
    // before what each one leaves. Daily and yearly ones have no Day: Repeat After Payment is its own checkbox.
    const day = f === "week" || f === "month";
    if (s.kind !== "once" && day) h += "<p><label>Day<br>" + sel("anyDay", [["no", f === "week" ? "Specific Days" : "Specific Day"], ["yes", "Any Day"], ["after", "After Payment"]], s.kind === "goal" ? "yes" : s.kind === "afterDone" ? "after" : "no") + "</label></p>";
    if (s.kind === "once") h += dateRow("Date", "start", s.start);
    else if (s.kind === "afterDone") h += everyRow() + (day ? "" : afterToggle("Repeat After Payment")) + dateRow("Next Date", "nextDue", s.nextDue || s.start);
    else if (s.kind === "goal") h += goalRow();
    else h += everyRow() + (day ? "" : afterToggle("Repeat After Payment")) + repeatDetails() + dateRow("Start Date", "start", s.start);
    h += fieldsEnd + fields() + paymentRows() + fieldsEnd;
    if (billTimed()) h += timeFields();
  } else {
    h += fields("Repeat") + "<p><label>Repeat<br>" + repeatTask + "</label></p>";
    if (s.kind === "afterDone") h += everyRow() + afterToggle("Repeat After Completion") + dateRow("Next Date", "nextDue", s.nextDue || s.start);
    else if (s.kind === "once") h += dateRow("Date", "start", s.start);
    else {
      h += everyRow() + afterToggle("Repeat After Completion");
      h += repeatDetails();
      if (!S.inDay(s.unit) || s.start > livingDay()) h += dateRow("Start Date", "start", s.start);
    }
    h += fieldsEnd;
    h += timeFields(); // a task reminds you at its Time: no Remind Me to ask
  }
  // What's optional comes last, after everything Add waits for: Steps (two things done together, Shave then Cold
  // Shower, are one task with steps, not a title with "&"; a bill's steps are its list: what to buy, what to fix), then Notes.
  h += "<tr><td align=\"center\"><small id=\"sumLine\">" + sumHTML() + "</small></td></tr>";
  h += fields() + stepRows() + "<p><label>Notes<br><textarea data-f=\"notes\" rows=\"2\" cols=\"30\">" + esc(d.notes) + "</textarea></label></p>" + fieldsEnd;
  if (!editor.isNew) {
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
  const amount = $("editorBody").querySelector('[data-f="amount"]'); if (amount) amount.setCustomValidity(amountProblem());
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
function editorShape() { const s = editor.draft.schedule, d = editor.draft; return JSON.stringify([S.supportsWake(s), dayBeforeAllowed(), d.reminder, s.afterWaking != null, requiresTime()]); }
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
    case "anyDay":
      if (t.value === "after") { setAnyDay(false); setRepeatAfter(true); }
      else { if (s.kind === "afterDone") setRepeatAfter(false); setAnyDay(t.value === "yes"); }
      keepConsistent(); break;
    case "every": case "goalCount": {
      if (f === "every") { s.every = Math.min(Math.max(Math.round(+t.value) || 1, 1), +t.max || 999); keepConsistent(); }
      else s.goalCount = Math.min(Math.max(Math.round(+t.value) || 1, 1), 99);
      // Redraw only if other fields depend on it (so a click on Save right after typing still works).
      if (editorShape() === editor.shape) {
        t.value = f === "every" ? s.every : s.goalCount;
        if (f === "every") $("everyUnit").textContent = unitName(s); else $("goalUnit").textContent = goalWord(s);
        $("sumLine").innerHTML = sumHTML();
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
    case "nextDue": if (validDay(t.value)) { s.nextDue = t.value; s.nextDueTime = S.inDay(s.unit) ? (s.nextDueTime != null ? s.nextDueTime : roundedNow()) : null; } break;
    case "wake": s.afterWaking = t.checked ? (s.afterWaking != null ? s.afterWaking : 0) : null; break;
    case "reminder":
      d.reminder = t.value;
      // A reminder on a bill counted by itself brings its Time back: "when you wake up" to start, like a new task.
      if (editor.isBill && d.reminder !== "off" && S.supportsWake(s) && !S.isHourly(s) && s.afterWaking == null && !editor.times.length) s.afterWaking = 0;
      break;
    // A method that pays itself counts it by itself; from one back to paying by hand, you tick it; from one hand
    // method to another (Cash to Mobile Payment), Count as Paid stays as you set it.
    case "payment": { editor.paidBefore = null; const was = I.PAYMENTS[I.payment(d)].auto, now = I.PAYMENTS[t.value].auto; d.payment = t.value; if (now !== was || now) setCounted(now); break; }
    case "counted": setCounted(t.value === "on"); break;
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
  if (!editor.isBill) item.reminder = "onTime"; // a task always reminds you at its time
  if (I.isAnyDayBill(item)) item.reminder = "off"; // no date to remind about
  if (item.reminder === "dayBefore" && !dayBeforeAllowed()) item.reminder = "onTime";
  const today = livingDay();
  if (editor.isNew) { item.createdAt = Date.now(); item.trackFrom = today; }
  else if (JSON.stringify(item.schedule) !== JSON.stringify(S.normalized(base.schedule))) { item.trackFrom = today; item.snoozes = []; }
  closeEditor();
  saveItem(item);
  if (item.reminder !== "off" && typeof Notification !== "undefined" && Notification.permission === "default" && db.settings.reminders) askNotify(() => { renderNotify(); planReminders(); });
}
// Closes the editor without saving.
function closeEditor() { editor.open = false; closePanel("editor"); render(); }

