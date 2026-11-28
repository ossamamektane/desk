# Consigliere

One site, one Home Screen app, several apps inside: Routine, Reader, and later more.
Open: `https://ossamamektane.github.io/consigliere/` · one app directly: `.../consigliere/#reader`.

## How it's built

```
index.html, shell.js   the shell: bar, the Apps page, one frame per app
apps.js                the list of apps, one line each
manifest.json, icon.png  "Consigliere" on the Home Screen and the Mac/iPhone app icon (Times "RH", black on white)
apps/routine/          Routine: everything it needs, in one folder (works alone at .../consigliere/apps/routine/)
apps/reader/           Reader: the same (worker.js is its Cloudflare worker)
native/                the Consigliere apps for Mac, iPhone, iPad (build.sh builds them; see "Mac and iPhone apps")
.github/workflows/apps.yml  only runs native/build.sh on GitHub and publishes the apps (GitHub needs it here)
tests/shell.cjs        shell test (node tests/shell.cjs, needs Playwright)
```

Data on GitHub (the `data` branch of this repo, never the site): the same folders, one per app:
`apps/routine/data.json`, `apps/reader/data.json`.

Rules (same for every app):
1. **Plain HTML only**: no CSS, no `<style>`, no classes, colors, icons or emojis. Old HTML attributes are fine.
2. **Symmetric**: bars are a table of 20% · 60% · 20%. Tabs centered, `<hr>` under them.
3. **Wording**: short and plain, like Apple's apps. Title Case for buttons ("Add a Time").
4. **Navigation = links, actions = buttons**: Apps, tabs and "back" (Library) are links; Add, Save, Play, More are buttons. Sizes, biggest first: app name (bar) > page heading (`<h3>`) > gray section header > rows. Tabs: the open one is bold and not a link. More (Routine, where a row has many actions): folds them out in a row under it and turns into Close (one at a time). Where a row has one action (Reader: open it), no More: the action is inside.
5. **One design**: a new app copies the layout of Routine and Reader (table#page, tabs as `<section id="tab-NAME">`, panels replace the tabs and hide the `<header>`).

## How it looks and works

- **Bar in an app:** `Apps` (left, a link: it goes somewhere) · the app's name (middle, the biggest words on screen) · nothing on the right. One way to switch (Apps), so you never lose track of where you are.
- **Apps page** (`Apps`, or the address `#apps`): every app in a gray box, two per row, its name big and a link (tapping the box opens it, the open app too). No descriptions, no Done: you leave Apps by tapping an app (or Escape).
- **At start:** always Apps. Only an address naming an app (`#reader`, or tapping a notification) opens that app.

## Apps stay separate

- Each app is its own page in its own frame: own code, own files, own storage keys (`routine-…`, `reader-…`), own sync, own service worker (if any). The shell never calls app code, so one app breaking never breaks the others (tested: a missing app and a broken app).
- The shell keeps every opened app alive in the background: Reader keeps reading while Routine is open, Routine's reminders keep running while Reader is open. Two seconds after opening, the other apps load quietly.
- The bar always stays on top, also in an editor or while reading: the bar says which app, the heading under it says where in the app (Details, a text's title). The shell only watches an app's `<header>` (hidden = an editor or text is open) to wait with updates.
- The bar is only Apps (left) and the open app's name (middle), so you always know where you are; switching is always through Apps.
- Counts: an app sends `parent.postMessage({ consigliere: "badge", count }, "*")` (Routine: what needs you on Today). While you're in another app, Apps shows the sum ("Apps (3)"), and the Apps page shows it on that app ("Routine (3)").
- The shell saves only the GitHub token and, if you set one, the repository (keys.js: `consigliere-github-token`, `consigliere-github-repo`). It removes the old `consigliere-app`, `-prev`, `-start` keys.
- Same address as before (ossamamektane.github.io), so data saved on this device by the old Routine and Reader sites is still there.
- Keys (`keys.js`, loaded by the shell and every app as `../../keys.js`): the GitHub token is entered once per device in Apps › Sync (shown as text, never in the code; it can't sync, it's what syncs). The repository comes from the site address (`OWNER.github.io/NAME/` = `OWNER/NAME`; the Mac/iPhone app passes `ROUTINE_APP.site`); one saved in Apps › Sync comes first. Changing either reaches every app at once (`Keys.onChange`). Apps › Sync also shows each app's status (`{ consigliere: "sync", text, bad }`) and Try Again after a problem (`{ consigliere: "sync-now" }`).
- Look (one for everything, like iOS): gray page (`bgcolor="#f2f2f7"`), white groups (white tables, lines between rows), small uppercase section names on the gray above them, padding 8 everywhere, one title row per page (left: back/Cancel · title · right: Add/Edit/Save), Delete at the bottom.
- Sync: each app saves its own file in its own folder (`apps/routine/data.json`, `apps/reader/data.json`) on the `data` branch of this repo (made by itself the first time, so saving never rebuilds the site). Moving from `ossamamektane/routine`: as long as that repo exists, its files are merged in too (read only), so nothing is lost, also from the older Mac and iPhone apps. If the GitHub token can't reach `righthand`, the apps keep syncing with `routine` and Settings says so. When the new Mac and iPhone apps are installed, the `routine` repo can be deleted.

## Always the newest (no old copies)

- The shell checks index.html (never from a cache) at start, every 2 minutes and when you come back. A newer `?v=` on shell.js or apps.js reloads Consigliere: at start right away, otherwise when idle (nothing touched for 10 seconds, no editor or text open, nothing playing). **After changing shell.js or apps.js, bump its `?v=` in index.html** (and `SHELL_VERSION` in shell.js for shell.js).
- Each app's page is opened fresh (`?open=`), and each app updates itself: Routine (`?v=`), Reader (`?v=`; its offline helper asks the network first).
- The Mac and iPhone apps keep their own copy (instant, works offline), download the site when opened, when you come back and every 5 minutes, and reload when idle.

## Mac and iPhone apps

One app, **Consigliere**, with every app inside (`native/`). It shows its own copy of the site (`consigliere://app/`): index.html and what it uses, then each app folder in apps.js. Routine's reminders are real notifications and its Today count is the badge. Reader keeps reading with the screen locked.
- Built by GitHub when `native/`, `icon.png` or the workflow change (or Actions › Apps › Run workflow). Download: Releases › "Consigliere apps": `consigliere-mac.zip`, `consigliere-ios.ipa`.
- Own data folder (`Consigliere`): the old Routine app's data is copied in once; its site copy never is. Only a copy whose index.html loads shell.js is shown, so an old Routine app (or Routine files at the top of the repo) can never turn Consigliere into Routine. Mac bundle ID `io.github.ossamamektane.consigliere` (separate from the old Routine app: delete that one). iPhone keeps `io.github.ossamamektane.routine`, so it replaces Routine there.
- Notifications, for every app (one design). An app in the Mac/iPhone app sends `{ type: "reminders", items: [{ id, date, title, body }] }` (date in ms; the whole list each time) and `{ type: "badge", count }` with `window.webkit.messageHandlers.routine.postMessage`. The app is known from its folder, so lists never mix; each is kept while that app is closed; the next 60 of all of them are scheduled. How one looks:
  - Title: the thing itself, in the app's own words ("Drink Coffee"). Never the app's name, never "Reminder:".
  - Body: one short detail or nothing ("Tomorrow at 9:00 AM · 120 MAD", "2 of 5 this week · 3 days left"). No full sentences, no emoji, no "!".
  - Subtitle: the app's name, added by Consigliere only when two or more apps have reminders coming.
  - Grouped by app; tapping opens that app. The icon's number is the sum of every app's badge.
- Versions are never written twice: shell.js, Routine and Reader read theirs from the `?v=` on their script tag; Routine reads the newest app build from `let SHELL` in native/Shared/Core.swift on the site; the Mac/iPhone app learns the apps (names, folders) from the shell. Gray bands (`bgcolor="#f2f2f7"`, an HTML attribute, no CSS): Consigliere's bar, and section headers in the apps.
- Site changes never need a new build. Swift changes: bump `SHELL` in native/Shared/Core.swift (Routine reads it from the site; nothing else to change).

## Add an app

1. Make `apps/NAME/` with its own `index.html` that works opened alone. Use keys starting with `NAME-` for storage.
2. Add one line to `apps.js`: `{ id: "NAME", name: "Name", path: "apps/NAME/" }`
3. Bump `?v=` on `apps.js` in index.html.

## Split an app back into its own repository

1. Make a new repository and upload the contents of `apps/NAME/` (not the folder itself) to it.
2. Nothing to change in the code: the repository comes from the new site address (or set it in Apps › Sync). Enter the GitHub token in Apps › Sync on each device. For the Mac/iPhone app, copy `native/` and `.github/` and set `SITE` in Core.swift to the new site.
3. Delete its line in `apps.js`.

## Publish

GitHub › repository `consigliere` › Settings › Pages › Branch: `main`, folder `/ (root)` › Save. Updates: upload changed files; the site shows them within a minute.

## Reader's worker (Cloudflare)

When `apps/reader/worker.js` changes: open it on GitHub › "Copy raw file" button (top right of the file) › Cloudflare › Workers › `reader` › Edit code › select all, paste › Deploy. Notion key: Settings › Variables and Secrets › Add › Secret, name `NOTION_KEY`.
