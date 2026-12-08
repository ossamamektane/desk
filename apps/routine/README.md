# Routine (web)

A plain HTML version of the Routine iPhone app: daily tasks, bills, and a day that starts when you wake up.
It runs in any browser, offline too. Data is saved in the browser (localStorage). There is no server yet.

## Rules for working on this app (read first)


1. **No CSS.** No `<style>`, no `style=""`, no classes for looks. Layout only uses HTML itself:
   `<table width="100%">`, `align="center"`, `cellpadding`, `frame`/`rules`, `<fieldset>`, `<hr>`, `<br>`, `<small>`, `<b>`, `<i>`, `<s>`.
2. **No colors, no icons, no emojis, no logo.**
3. **Bold means "needs you now"** and nothing else: countdowns that are due or late, and the "Did you sleep?" question.
   Table headings (`<th>`) are bold by browser default; that's fine.
4. **Italic** = overdue details and paused items. **Strikethrough** = done or finished. **Greyed out** (disabled checkbox) = can't be done right now.
5. **Only show what's possible.** The More buttons list only actions that work for that row. Never show disabled choices.
6. **Wording:** short and plain, like Apple's apps. Title Case for buttons and headings ("Add Another", "Other Time..."),
   "..." after a button that opens something else. No explaining sentences unless really needed. No suggestions or presets.
7. **Made for anyone**, not one person: currency, language and 24-hour time come from the user's own browser.
8. **Symmetric layout:** page titles centered with equal side columns (Cancel left, Add/Save right), centered single items, full-width lists.
9. The rules (what's due when, when to ask "Did you sleep?") match the iPhone app's Swift code. Change them only on purpose.

## Files

- `tests/sleep/`: lifestyle simulator that fits the sleep question's weights.
- `tests/fuzz.cjs`: stress test: random tasks and bills of every kind, random real actions (check, uncheck, pause, edit, delete, duplicate, wake-up, another device, reload) while the clock jumps; after every step the screen must agree with the data. `node tests/fuzz.cjs [seeds] [steps]`.
- `tests/every-task-timed.cjs`: every task has a day and a time (old "any day" and untimed tasks fixed; bills keep "any day").
- `tests/rare.cjs`: rare-case checks (day and wake-up, reminders, Coming Up order, tab bar, payments, repeat editor, updates, 5-second sync), run with Playwright + Chromium (paths at the top).
- The Mac and iPhone/iPad apps are Desk's (see Apps).

| File | What's in it |
| --- | --- |
| `index.html` | The page: tab links (the open one bold, not a link), one `<section>` per tab, the panels (editor, wake-up time, done at), Settings. |
| `model.js` | Pure rules, no page access. Days, schedules, items, the "day you're living" clock, sleep detection, the planner (what shows on Today), bill totals. Port of the Swift `Model/` folder. |
| `app.js` | Everything else: saving/loading, actions (done, undo, later, pause...), reminders, drawing the tabs as HTML, the editor, events, start-up. Port of `AppStore` + the SwiftUI views. |

`model.js` loads first and only defines things. `app.js` uses them.

## Short names used in the code

| Name | Meaning |
| --- | --- |
| `S` | Schedule functions (`S.occurs`, `S.summary`, ...) |
| `I` | Item functions (`I.title`, `I.hasCost`, ...) |
| `C` | Clock functions (`C.isUp`, `C.end`, ...) |
| `P` | Planner: builds the rows for Today and Bills (`P.agenda`, `P.bills`, `P.label`) |
| `Sleep` | "Did you sleep?" logic |
| `Money` | Bill totals per month |
| `Format` | Text for times, dates, money, durations |
| `$` | `document.getElementById` |
| `esc` | Escapes text for HTML. Use it on anything the user typed. |
| day / `iso` | A calendar day as text: `"2026-11-26"` |
| minute | Minutes after midnight (`540` = 9:00 AM). Over 1440 = after midnight of the next day. |
| ms / `at` | A timestamp in milliseconds |
| entry / `e` | One row on Today/Bills (one occurrence of an item), made by `entry()` in model.js |
| slot | Which time of the day an occurrence is, for items due several times a day |

## Saved data

localStorage keys:

- `routine-data`: `{ items: [...], wakes: { "2026-11-26": 450, ... }, wakesModifiedAt, settings: { currency, reminders, badge, hour24, modifiedAt } }`. This is what Import and sync use.
- Days are calendar days: after midnight it's the new date for tasks and bills. Only tasks timed from waking up follow your wake-up: they belong to the day of your latest wake-up time in `wakes` (synced to GitHub), so staying up past midnight doesn't redo or lose them, and the next one says "After waking", never "Tomorrow". The wake-up time never resets by itself (not at midnight, not after a quiet stretch, not on reload): only a new wake-up time changes it, or 36 hours after waking (`MAX_DAY`). `makeClock` gives the wake-up day; `P.agenda` uses the calendar for everything else. Setting a wake-up time (today or yesterday) removes any later one. Completed on Today lists check-offs since midnight and since you woke up. **A new day** (Yes to "Did you sleep?", or a wake-up time set) starts the day over; anything missed stays only if its next turn isn't today: once and Repeat After Completion tasks, every 2+ days, weekly, monthly and yearly ones stay on Today, late, with their day, until checked or their next turn comes; daily, hourly and minutely ones start over (a new turn is today); goals don't carry. What you check off before sleeping (after midnight too) counts for the day you woke up, so it never says "was due". Coming up: only the next wake-up says "Next wake-up"; later ones say their day ("Thu, Dec 10 · In 2 days"). Test: `tests/new-day.cjs`.
- `routine-sleep`: the sleep log (when the app was used, learned wake-up times). This device only.
- `routine-prefs`: what this device remembers for itself: open tab, reminders already shown, sync state. Every setting (currency, reminders, badges, 24-hour time) is in `db.settings` and syncs (older copies kept reminders/badges/24-hour here; moved over once). The GitHub token and repository are Desk's (`keys.js`, entered in Apps › Sync).

One item (task or bill), see `newItem()` in model.js:

```
id, title, notes
schedule: { kind, every, unit, start, times, weekdays, afterWaking, nextDue, nextDueTime, fromDone, goalCount, goalPeriod, monthDays, months, nth }
cost      null for tasks; a number makes it a bill
payment   how the money leaves: autoRenew | directDebit | standingOrder (pay themselves) | cash | card | transfer | mobile (by hand)
autopay   marked paid on its due date without a check-off (methods that pay themselves, or by hand + "Count as Paid")
reminder  "off" | "onTime" | "dayBefore"   (a bill's Remind Me; a task always reminds at its time: I.reminder)
paused, pauses: [{ start, end }]
trackFrom first day that counts (missed days before it are ignored)
log:      [{ id, kind: "done"|"skipped", at, day, slot, ... }]   history
snoozes:  []                                                   always empty (Later was removed)
createdAt, modifiedAt, deletedAt (deleted items are kept a while so imports don't bring them back)
```

`schedule.kind`:

- `repeating`: every N minutes/hours/days/weeks/months/years (`every`: typed like Apple's Reminders, up to where the next repeat takes over, so each choice means something of its own: 59 minutes, 12 hours (more fits a waking day once), 6 days, 4 weeks, 11 months, 99 years (`S.maxEvery`; whole hours of minutes and whole weeks of days become those). Minutely and Hourly (tasks only) repeat within the day; Minutely starts at every 30 minutes (`S.inDay`, `S.step`); late is late: a missed turn stays on Today, late since its time, until it's checked (the turns after it don't replace it or remind again); checking counts every turn missed meanwhile, so the next is the one after now (`P.currentTurn`); like any daily task, it's gone when the day ends; `unit`, `weekdays`, `times`, `afterWaking` = minutes after waking up). Monthly: `monthDays` (days 1-31; a day a month doesn't have is skipped) or `nth` = `{ n: 1-5 or -1 (last), wd: 1 (Sun)-7 }` ("On the last Friday"). Yearly: `months` (1-12) and optional `nth`. Empty = the start date's day and month.
- `once`: one time, on `start`.
- `afterDone`: next due N units after it was last done (`nextDue`, `nextDueTime`).
- `goal`: "any day", bills only (everyday spending): `goalCount` times per `goalPeriod` (day/week/month); always counted as paid, no time, no reminder. A task's old "any day" becomes specific days on load (`giveTime`: weekly spread weekdays, monthly days 1, 8, 15, 22).

**Bills have a time, like tasks.** The route comes first: Title, Amount, then **Repeat** and, weekly or monthly, **Day** (Specific Days, Any Day, or After Payment: repeating from when you pay), since they decide what's left. Then **Remind Me**, **Paid With** and **Count as Paid**, always shown, each saying what it does (`paymentRows`); what the route turns off is greyed out with the reason under it. Count as Paid is When I Check It Off (on Today at its time, to tick) or By Itself on Each Date (counted in the totals on its dates, nothing to tick). A new bill starts with Cash and When I Check It Off: forgetting a real bill costs more than one reminder too many. When the bill can't choose, the menu is fixed and says why (Paid With pays it, Any Day has no date, one repeating after payment starts from the tick). Changing Paid With from one hand method to another (Cash to Mobile Payment) keeps Count as Paid as set. An automatic payment method switches to Cash on a route with no automatic date; leaving that route restores it unless another method was chosen. **Remind Me is its own choice, for every bill with a date**, so every mix works: counted with Cash and no reminder (Cigarettes), counted with Mobile Payment and a reminder, one that pays itself with a reminder the day before (to have the money ready), one you tick with or without a reminder. Remind Me sits with them: **a bill has a Time whenever something happens at one** (`billTimed`): you tick it, or it reminds you. So a bill counted by itself with no reminder has no Time ("No reminder, so no Time."); give it a reminder and its Time comes back, "when you wake up" to start ("Reminds you at its Time below."), and the reminder fires at that time, on the day or the day before. Switching Count as Paid or Paid With never changes the reminder; older counted bills with a reminder and no time get "when you wake up" when opened. Only Any Day bills never remind (no date). The Bills tab says both: "Counted as paid · Reminder the day before". A bill you check off (Count as Paid off) is planned exactly like a task (`P.agenda`, `P.bills`): a day and a time (after waking or set times, required in the editor's Time section), so on Up Next bills sit among tasks by time and count down the same way ("In 2h", "5m late"); paid before waking counts for yesterday, like a task. Unticking Count as Paid, and old bills you check off with no time, get "when you wake up" (`setCounted`, `giveTime`). Only bills that pay themselves keep a day countdown (`P.billCountdown`). Test: `tests/bill-time.cjs`.

**The editor's order:** what Add waits for first (Title; a bill's Amount; Repeat and its days; a bill's Remind Me, Paid With and Count as Paid; Time), then the schedule's summary, then what's optional: Steps, then Notes. A missing day or time says * in its name while nothing is picked, and its first box carries `data-needed` ("Pick a day.", "Check this, or add a time."), so a tap on the greyed-out Add points there (look.js `needs`); a typed Amount that isn't above 0 says so the same way (`amountProblem`).

**Next dates.** Under a monthly or yearly schedule, the editor's summary lists the next 3 real dates ("Next: Mar 30, Jun 29, Aug 31", `sumHTML` in editor.js): months without that day (a fifth Monday, the 31st) are skipped, and this shows it. Test: `tests/bill-time.cjs`.

**Steps.** Things done together (Shave, then Cold Shower) are one task with `steps` (the editor's Steps: a field each, Add / Add Another, Move Up (every step but the first), Remove; Enter goes to the next or adds one), not a title with "&". A bill can have steps too: its list (Groceries: what to buy; Car Repair: what to fix); the last one marks it paid. On Today each step is its own box under the title; checking the last one completes the task (`checkStep`), and it works the other way too: a done task shows all its steps checked, unchecking one of them opens the task again with just that step left (`uncheckDoneStep`), and unchecking the task unchecks its steps. A skipped one shows no steps. The boxes tick each other at once, before the row moves to Completed (look.js `data-parts`). A Coming Up row can be done ahead (steps too): its check-off says `ahead` and counts for its own day, even for tasks timed from waking (which otherwise count anything since you woke up for today). Checked steps are `stepLog` entries ({ id, at, day, slot, step }), synced and merged like check-offs (undone ones in `logGone`), kept 3 days. Reminders name the steps. Where they show: boxes on Today only (checking is per day); on the Tasks and Bills tabs a Steps (N) fold-out lists them, like Notes, so you see what each includes without opening Edit. Test: `tests/steps.cjs`.

Every task has a day and a time ("any day" just meant not doing it): set `times`, or `afterWaking` (minutes after waking up on its day; never bills, not after-completion hourly ones). New tasks start at "When I wake up". Older tasks are fixed when loaded or saved (`giveTime`, the same change and stamp on every device): no time becomes "When I wake up"; an "any day" task becomes set days spread over its week or month (4 a week: Mon, Wed, Fri, Sat), at its reminder time if it had one.

## Updates and caching

No caching: there is no service worker, and every visit loads the newest files. The build sets the `?v=` numbers on the `<script>` tags in index.html (tools/versions.py at the top of the repo: a new number whenever a file changes; `VERSION` in app.js is app.js's). `checkForUpdate()` runs at start, every 2 minutes and whenever Routine comes back: a bigger number on any script reloads the page by itself (at start right away, otherwise when no panel is open and nothing was touched for 10 seconds, or when Routine is hidden). In the apps it asks the app to download the new copy first. Data is never cached: GitHub requests use `cache: "no-store"`. The app needs the internet to open (no offline mode).

## How it runs

- Layout: everything is inside `table#page`. `fitPage()` sets its width when the page opens and on every resize or rotation: full width on phones, a centered 720-pixel column on wider screens. It also sizes the search boxes and puts the currency menu next to its name when there is room. Under 360 pixels (`NARROW`) list rows use tighter padding, the right column may wrap, short labels like "7 days late" stay on one line (`keepTogether`), and any-day bills say "This month" instead of "Any day this month". Checked with no sideways scrolling at 280, 320, 390, 768 and 1280 pixels. These are HTML attributes, not CSS.

1. `start()` (bottom of app.js) fills Settings, opens the saved tab, then calls `tick()` at the start of every minute and whenever the page comes back (visibilitychange, focus, pageshow). A timed task shows "Now" only during its own minute (`NOW_MINUTES`), then how late it is ("1m late").
2. `tick()` updates the time, checks whether to ask "Did you sleep?", then `render()` and `planReminders()`.
3. `render()` rebuilds Today, Tasks and Bills as HTML strings from the data (`renderToday`, `renderTasks`, `renderBills`).
4. Clicks are handled by a few listeners at the bottom of app.js (`data-do`, `data-act`, `data-item`, `data-more`, `data-check`, `data-e`, `data-f` attributes say what a control does).
5. Every change goes through an action (`complete`, `undo`, `saveItem`, `mutate`...), which ends with `commit()`: save, render, re-plan reminders.

## Adding something

- A new action on a row: add it to the list in `agendaRow()` (Today) or `itemMenu()` (Tasks/Bills) with when it's possible, then handle its value in `onAction()` / `onItemMenu()`.
- A new editor field: draw it in `renderEditor()` with a `data-f="name"` attribute, handle it in `editorChange()`.
- A new setting: add a row to the Settings table in `index.html` (name + `<small>` note on the left, control on the right, like list rows), store it in `db.settings` (synced; `prefs` only for what is about this device), wire it in the events part of app.js.

## Testing

Automated checks are in `tests/`.

## Sync (GitHub)

Like wordpad.cc: open `ossamamektane.github.io/desk` (Routine is one of its apps; alone: `ossamamektane.github.io/desk/apps/routine/`) on any device and your tasks and bills are there. Nothing to set up.

- Saved as `apps/routine/data.json` (same format accepted by Import) in the Desk repository (`keys.js`), on the **`data`** branch, so saving never rebuilds the site. The branch is made automatically the first time. To see the file on GitHub: open the repository, switch the branch menu from `main` to `data`.
- No key is on a device or in the code: Routine syncs through Desk's worker (`worker/`; `Keys.api()`, from `keys.js`), which adds the GitHub token (its secret `GITHUB_TOKEN`). The worker's address is entered once in Desk › Sync, and every device finds it there. No worker: sync is off.
- New token (when it expires): replace `GITHUB_TOKEN` in Cloudflare (Workers & Pages › `worker` › Settings › Variables and Secrets). Nothing to do on the devices.
- When it syncs: on opening, 1 second after a change, when the internet comes back, and whenever `data.json` changed: `pollSync()` asks GitHub every 5 seconds with the file's ETag (an unchanged answer is a tiny 304 that doesn't count against GitHub's limit). Changes from another device show up within about 5 seconds. The Mac app keeps this running with its window hidden (a 5-second timer calls `routineNative.poll`), once a minute while hidden, so every device together stays well inside the worker's free 100,000 requests a day; on iPhone and iPad it runs while Routine is open. Hidden in the apps, the every-minute sync runs only when something here isn't saved yet.
- Each sync downloads `data.json`, merges with `mergeData` (the same merge Import uses), and saves only if this device has something newer. Saves include the file's last version (`sha`); if another device saved first, GitHub refuses (409/422) and the device waits a random moment, merges again and retries (4 tries). Every save is a commit, so the `data` branch keeps the history.
- Merge rules: the most recently changed version of each task or bill wins (`stamp()` never goes backwards, even if a device's clock is wrong). Equal times pick the same winner on every device. Check-offs from all devices are kept, except ones that were undone (`logGone`). Deleted items stay deleted for 2 years (slimmed after 60 days). Wake-up times merge per day (`db.wakeStamps`), newest wins.
- If `data.json` can't be read, it is never overwritten; Desk › Sync says so.
- Routine tells Desk how its sync is going ("Synced just now", "Syncing...", "Offline", "Sync Off" or "Not Syncing"); after a problem, Desk's bar shows Sync, which says what went wrong, with Try Again. The text is refreshed every minute, so "2 min ago" stays true.
- The sleep log stays on each device.

## "Did you sleep?" (SleepAI in model.js)

No fixed night: it learns your own pattern, so night shifts, split sleep, naps, 30-hour days, 4-hour sleeps and rarely opening the app all work.

On first use, before any tasks or bills, Routine asks for a wake-up time and cannot be used until one is saved. The question fills Routine instead of the tabs, even after reload or Cancel; a wake-up synced from another device answers it. Later sleep questions also replace the content, with Yes and Not Yet. An editor already open is kept until closed, then the question appears. Test: `tests/wake-required.cjs`.

- Clues for a quiet stretch (no use of Routine on this device, and no check-offs on any device): its length compared with your usual sleep, how much of it falls in your usual sleep hours (a 96 quarter-hour map learned from your answers; a generic night only until you've answered a few times), whether right now is still inside your sleep hours (a look at the phone mid-sleep), how long you'd been up, whether it's longer than your usual quiet-but-awake stretches, closeness to your usual wake-up, missed reminders, and brief looks at the phone (2-3 minutes between long quiet stretches count as part of the same sleep).
- Look back: if you slept without touching Routine and then used it later (a very long "Up for"), an earlier quiet stretch that is almost surely a sleep is asked about first ("Quiet since 8:00 PM").
- Learns from: Yes plus a wake-up time (`log.sleeps`), Not Yet (`log.awakeGaps`, asks less eagerly), and setting the wake-up time by hand after a missed sleep (asks a little sooner). Not Yet inside your usual sleep hours counts as a look mid-sleep: nothing changes, it waits 90 minutes.
- The wake-up panel starts at the current time, rounded down to five minutes; change it if you woke earlier.
- Weights (`SleepAI.W`) were fitted on 12 simulated lifestyles (office, night shift, rotating shifts, rapper, binges with 18-44 hours up, delivery with split sleep, busy businessman, two sleeps a day, new parent, student, insomniac, early sleeper with naps): `node tests/sleep/fit.cjs` (then copy weights.json into `SleepAI.W` and thresholds.json into `threshold` / `lookBack`), results `node tests/sleep/show.cjs`, checks `node tests/sleep/cases.cjs`. Caught at the first open after waking: 93% (old fixed rules: 69%); wrong questions: about 1 a week, answered with one tap.
- The sleep log stays on each device, but when you used Routine syncs (`activity`: the last 4 days, to the minute; sent every 15 minutes, when the app is hidden, and with every save). So time spent on another device counts as awake: `mergeActivity` joins it in, and a question asked about a quiet stretch you weren't quiet in is looked at again (`SleepAI.find` with every device's use): it moves to the stretch that is still a sleep, or goes away. A wake-up time given on another device also removes it. Wake-up times sync. Test: `tests/act.cjs`.

**The day you're living.** A day starts when you wake up, not at midnight: an edit after midnight, before sleeping, counts from that day (`livingDay` in editor.js is `liveClock().day`). Older versions used the calendar day, which made a task start tomorrow and wait for "after waking"; `start` in actions.js puts any such start back. Test: `tests/after-midnight.cjs`.

## Same pattern everywhere

- **Row order**: the name (with Today's step boxes), then the fold-outs (Steps, Notes), then when and how as the last line (`listRow`, using `DeskLook.rowText`, the order every app shares), on Today, Tasks and Bills.
- **Page end**: each tab's count ("12 tasks") is the page end every Desk app shares (`body::after` in look.js, from `data-desk-end`; `showEnd` in screens.js), so every page ends with the same space.
- **Today** (doing): two main sections: Up Next and Completed (today's check-offs). Up Next lists pending tasks in order, without subgroup headings. Notes fold out under their task. Completed rows do not count down. Unchecking takes back the check-off (so there's no Undo button: the box does it). Done At... can log a forgotten day. Each row: title; under it when (time or date, never "Tomorrow") and the short repeat; right column: a countdown ("In 37m", "11m late", "Today", "In 2 days", "After waking"). Checkboxes only here.
- **Tasks and Bills** (managing): no checkboxes. Title; line 1: [amount ·] full schedule (`S.summary`); amounts like the other apps', "249 MAD", cents only when there are some (`Format.money`); bills: line 2, its year (see Bills below); then one line (`itemDetails`, breaking only after a ·, no Task or Bill: the tab says which): Repeat style (On a schedule, After completion/payment, One time — the same words as the group headings) · Timing (After waking, At set times, From last done) or Payment method · bills only: Pays itself or Counted as paid, then the reminder (Reminder on the day, Reminder the day before, No reminder). Tasks say nothing about reminders: **every task reminds you at its time** (`I.reminder`; Settings › Reminders turns them all off), so the task editor has no Remind Me. Right column: the countdown to the next one, or one word when there is none (Paused, Completed).
- Group headings: Every Day, On a Schedule, After Completion/Payment, One Time and Paused. Finished one-time tasks no longer appear on Tasks; their records remain, and today’s completion can be undone on Today. Bills retain their Completed group.

## More buttons

One line, only what makes sense right now, most used first and the one you can't take back last. Today: Done At... (Paid At... for bills), Change Time..., Edit..., Pause (the box checks and unchecks). Tasks and Bills: Edit..., Undo Payment, Pause/Resume, Duplicate..., Delete... Panels end with "...".

No Skip or Later: a task or bill is done, or paused (old snoozes are dropped on load; `snoozes` stays [] in the data for older devices).

Wake-based items: a check-off made since you woke up counts for today, whatever day it was saved under (`P.checkDay`, `P.entryAt`), so a device that briefly thought a new day had started can't shift the next reminder or tick off tomorrow. `remindersPlan` works out the day for right now (its 90 s look-back only picks which reminders to show).

**Bills: what each costs in a year.** Under a bill's amount and schedule: its cost for this year (all 12 months, like the year total; `Money.yearOf`) and its share of all bills' ("3,650 MAD a year · 19% of all"); a paused one says what pausing it saves ("a year saved"), and the totals' fold-out adds them up under its table ("Excludes 4 paused bills: 21,185 MAD a year saved."), seen only when opened. One-time bills have no yearly cost. Monthly bills count every day of the month they're due (1, 10 and 20) and yearly ones every month picked.

**Bills: To Pay or Automatic.** Every bill either needs you or doesn't (`I.isAutomatic`):
- To Pay: paid by hand on a set date. Shows on Today, has Paid and reminders, can be late.
- Automatic: pays itself (Auto-Renew, Direct Debit, Standing Order), counted by itself, or on any day (no date to pay it on, so always counted: the editor shows Count as Paid fixed, saying why). Never on Today, still in the totals; reminds you only if you ask (Remind Me, at its Time; never Any Day).
The Bills tab groups by this (To Pay, Automatic, Paused, Completed). Automatic rows are never bold; the right column says when the money counts: "Daily" for every day (not a daily "Today"), else the date countdown (In 17 days).

Coming Up: by day; on the same day, things at wake-up ("After waking") come before set times.

Panels (Edit, Done At, Wake-Up Time) replace the whole page, tab bar included, like a sheet: Cancel or Save brings the tabs back. Number keys don't switch tabs while one is open.

Wake-up wording is the same everywhere: "After waking", "When I wake up", "15 min after waking".

## Apps (Mac, iPhone, iPad, Android)

Routine runs inside the **Desk** apps (`native/` at the top of the desk repo, see its README): one app with all the apps in it. Routine talks to it with `toNative(...)` (handler "routine": reminders, badge, export, ready, checkSite; on Android keys.js gives pages the same handler) and gets calls back on `window.routineNative`. `NATIVE` in app.js is true there. The newest app build is read from the site (`let SHELL` in native/Shared/Core.swift): an older app shows Update Available in Settings. The site's address comes from keys.js (`Keys.site()`).
