# Desk

One site, one Home Screen app, several apps inside: Routine, Reader, and later more.
Open: `https://ossamamektane.github.io/desk/` · one app directly: `.../desk/#reader`.

## How it's built

```
index.html, shell.js   the shell: bar, the Apps page, one frame per app
apps.js                the list of apps, one line each
manifest.json, icon.png  "Desk" on the Home Screen and the Mac/iPhone app icon (Times "RH", black on white)
apps/routine/          Routine: everything it needs, in one folder (works alone at .../desk/apps/routine/)
apps/reader/           Reader: the same (worker.js is its Cloudflare worker)
native/                the Desk apps for Mac, iPhone, iPad (build.sh builds them; see "Mac and iPhone apps")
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
- The shell saves only the GitHub token and, where it had to find it, the repository (keys.js: `consigliere-github-token`, `consigliere-github-repo`). It removes the old `consigliere-app`, `-prev`, `-start` keys.
- Same address as before (ossamamektane.github.io), so data saved on this device by the old Routine and Reader sites is still there.
- Keys (`keys.js`, loaded by the shell and every app as `../../keys.js`): the GitHub token is entered once per device in Apps › Sync (shown as text, never in the code; it can't sync, it's what syncs). The repository comes from the site address (`OWNER.github.io/NAME/` = `OWNER/NAME`; newer Mac/iPhone apps pass `ROUTINE_APP.site`). Without one (older Mac/iPhone apps), keys.js finds it with the token (`GET /user/repos`: the one it can save to, named like the app if there are several) and remembers it; a new token finds it again. Nothing to type. Changing the token reaches every app at once (`Keys.onChange`). Each app sends `{ consigliere: "sync", state, text }` (state: ok, syncing, off, offline, bad): the app's box on Apps shows it in a few words ("Synced 2 min ago", "Sync Off", "Offline", "Not Syncing"), and after a problem Apps › Sync shows a row with what's wrong and Try Again (`{ consigliere: "sync-now" }`).
- Look (one for everything, like iOS): gray page (`bgcolor="#f2f2f7"`), white groups (white tables: `rules="rows"` for the lines between rows, `frame="below"` for the last one, `bordercolor="#c6c6c8"` for iOS's light gray lines; no filler rows, so every gap between groups is the same), small uppercase section names on the gray above them (an action for that group goes on the right of its name, like Add above Texts), app boxes with a thin gray line around them, padding 8 everywhere, one title row per page (left: back/Cancel · title · right: Add/Edit/Save), Delete at the bottom.
- Sync: each app saves its own file in its own folder (`apps/routine/data.json`, `apps/reader/data.json`) on the `data` branch of this repo (made by itself the first time, so saving never rebuilds the site).

## Always the newest (no old copies)

- The shell checks index.html (never from a cache) at start, every 2 minutes and when you come back. A newer `?v=` on shell.js or apps.js reloads Desk: at start right away, otherwise when idle (nothing touched for 10 seconds, no editor or text open, nothing playing). **After changing shell.js or apps.js, bump its `?v=` in index.html** (and `SHELL_VERSION` in shell.js for shell.js).
- Each app's page is opened fresh (`?open=`), and each app updates itself: Routine (`?v=`), Reader (`?v=`; its offline helper asks the network first).
- The Mac and iPhone apps keep their own copy (instant, works offline), download the site when opened, when you come back and every 5 minutes, and reload when idle.

## Mac and iPhone apps

One app, **Desk**, with every app inside (`native/`). It shows its own copy of the site (`consigliere://app/`): index.html and what it uses, then each app folder in apps.js. Routine's reminders are real notifications and its Today count is the badge. Reader keeps reading with the screen locked.
- Built by GitHub when `native/`, `icon.png` or the workflow change (or Actions › Apps › Run workflow). Download: Releases › "Desk": `desk-mac.zip`, `desk-ios.ipa`.
- Own data folder (`Consigliere`, see Names below): the old Routine app's data is copied in once; its site copy never is. Only a copy whose index.html loads shell.js is shown, so an old Routine app (or Routine files at the top of the repo) can never turn Desk into Routine. Mac bundle ID `io.github.ossamamektane.consigliere` (separate from the old Routine app: delete that one). iPhone keeps `io.github.ossamamektane.routine`, so it replaces Routine there.
- Notifications, for every app (one design). An app in the Mac/iPhone app sends `{ type: "reminders", items: [{ id, date, title, body }] }` (date in ms; the whole list each time) and `{ type: "badge", count }` with `window.webkit.messageHandlers.routine.postMessage`. The app is known from its folder, so lists never mix; each is kept while that app is closed; the next 60 of all of them are scheduled. How one looks:
  - Title: the thing itself, in the app's own words ("Drink Coffee"). Never the app's name, never "Reminder:".
  - Body: one short detail or nothing ("Tomorrow at 9:00 AM · 120 MAD", "2 of 5 this week · 3 days left"). No full sentences, no emoji, no "!".
  - Subtitle: the app's name, added by Desk only when two or more apps have reminders coming.
  - Grouped by app; tapping opens that app. The icon's number is the sum of every app's badge.
- Versions are never written twice: shell.js, Routine and Reader read theirs from the `?v=` on their script tag; Routine reads the newest app build from `let SHELL` in native/Shared/Core.swift on the site; the Mac/iPhone app learns the apps (names, folders) from the shell. Gray bands (`bgcolor="#f2f2f7"`, an HTML attribute, no CSS): Desk's bar, and section headers in the apps.
- Site changes never need a new build. Swift changes: bump `SHELL` in native/Shared/Core.swift (Routine reads it from the site; nothing else to change).

## Add an app

1. Make `apps/NAME/` with its own `index.html` that works opened alone. Use keys starting with `NAME-` for storage.
2. Add one line to `apps.js`: `{ id: "NAME", name: "Name", path: "apps/NAME/" }`
3. Bump `?v=` on `apps.js` in index.html.

## Split an app back into its own repository

1. Make a new repository and upload the contents of `apps/NAME/` (not the folder itself) to it.
2. Nothing to change in the code: the repository comes from the new site address. Enter the GitHub token in Apps › Sync on each device. For the Mac/iPhone app, copy `native/` and `.github/` and set `SITE` in Core.swift to the new site.
3. Delete its line in `apps.js`.

## Publish

GitHub › repository `desk` › Settings › Pages › Branch: `main`, folder `/ (root)` › Save. Updates: upload changed files; the site shows them within a minute.

## Names

Desk was first called Consigliere (and before that RightHand). Everything you see says Desk. Names nobody sees keep
the first name, so nothing saved is lost and installed apps update in place: the storage keys
(`consigliere-github-token`, `consigliere-github-repo`), the messages between the frames (`{ consigliere: ... }`,
`window.consigliere`), and in the Mac/iPhone app its address scheme (`consigliere://`), bundle IDs, data folder and
window position.

Moving the repository from `consigliere` to `desk`: GitHub › repository › Settings › Repository name: `desk` › Rename.
The site moves to `https://ossamamektane.github.io/desk/` (GitHub doesn't forward the old address), and the code
reads the new name from there: nothing to change. Your data moves with the repository (the `data` branch); the token
stays on each device. Then: add the new address to the Home Screen or Dock once, and install the new Mac/iPhone
app (Releases › "Desk"), which opens the new address.

## Reader's worker (Cloudflare)

When `apps/reader/worker.js` changes: open it on GitHub › "Copy raw file" button (top right of the file) › Cloudflare › Workers › `reader` › Edit code › select all, paste › Deploy. Notion key: Settings › Variables and Secrets › Add › Secret, name `NOTION_KEY`.
