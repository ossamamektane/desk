# Desk

One site, one Home Screen app, several apps inside: Routine, Reader, and later more.
Open: `https://ossamamektane.github.io/desk/` · one app directly: `.../desk/#reader`.

## How it's built

```
index.html, shell.js   the shell: bar, the Apps page, one frame per app
keys.js                the worker (the way to GitHub) and the repository, for the shell and every app
apps.js                the list of apps, one line each
manifest.json, icon.png  the name ("Desk") and the icon (its first letter, black on white) of the site and the apps
apps/routine/          Routine: everything it needs, in one folder (works alone at .../desk/apps/routine/)
apps/reader/           Biblio: notes and reading (worker.js is the Cloudflare worker)
apps/belongings/       Belongings: exact-brand and any-brand items
apps/bookmarks/        Bookmarks: categorized shops
apps/goals/            Goals: things to accomplish
catalog.js             shared list, editing and sync for the catalog apps
native/                the apps: Mac, iPhone and iPad (build.sh), Android (android/), publishing (publish.sh). See "The apps"
.github/workflows/apps.yml  builds the apps on GitHub and puts them in Releases (GitHub needs it in this hidden folder)
tools/                 names.py, versions.py: set every name, icon and ?v= number (see "Always the newest")
versions.json          what versions.py remembers (each file's number)
tests/                 node tests/NAME.cjs: shell, keys, android, update (need Playwright), workflow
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
- Look (one for everything, like iOS): gray page (`bgcolor="#f2f2f7"`), white groups (white tables: `rules="rows"` for the lines between rows, `frame="below"` for the last one, `bordercolor="#c6c6c8"` for iOS's light gray lines; no filler rows, so every gap between groups is the same), small uppercase section names on the gray above them (an action for that group goes on the right of its name, like Add above Texts), app boxes with a thin gray line around them, padding 8 everywhere, one title row per page (left: back/Cancel · title · right: Add/Edit/Save), Delete at the bottom.
- Sync: each app saves its own file in its own folder (`apps/routine/data.json`, `apps/reader/data.json`) on the `data` branch of this repo (made by itself the first time, so saving never rebuilds the site).

## Keys and sync

- **The GitHub token is only in the worker** (Reader's Cloudflare worker, `apps/reader/worker.js`, secret `GITHUB_TOKEN`): never on a device, never in the code. Every app syncs through it: `Keys.api()` is GitHub's API through the worker, which adds the token. It lets through only what the apps need, and only in public repositories: the `.json` files on the `data` branch (read, save), making that branch the first time, and the list of public repositories.
- **The worker's address** is entered once, on any device, in Apps › Sync › Worker. keys.js saves it in Desk's own file, `data.json` at the top of the `data` branch (`{ "app": "Desk", "worker": "https://…", "workerAt": … }`), which anyone can read like the whole repository: a new device reads it there (raw.githubusercontent.com) and needs nothing. The newest address wins: one entered on a device is saved there, a newer one from another device is used. It can be replaced, not removed. Changing it reaches every app at once (`Keys.onChange`). The worker only saves that file naming itself, so nobody can point your devices to another worker through it.
- **GitHub Token** (Apps › Sync) says if the worker has it and it works (the worker's `GET /token?repo=OWNER/NAME`): In the worker, Missing, Wrong or expired, No access, Private repository, Worker is older, Not reached, each with what to do. Asked at start, when Desk comes back (at most every 10 minutes) and when the address changes.
- Making the token: GitHub › Settings › Developer settings › Fine-grained tokens › Generate new token › Repository access: Only select repositories › `desk` › Permissions › Contents: Read and write › Generate. Then Cloudflare › Workers & Pages › `reader` › Settings › Variables and Secrets › Add › Type: Secret, name `GITHUB_TOKEN`, value: the token › Deploy.
- The cost of nothing to enter: anyone who finds the worker's address can change the apps' data files (reading them is public anyway, like the repository). The site's code can't be changed through it. The worker's free plan allows 100,000 requests a day: the apps ask for changes every 5 seconds while showing (Routine once a minute while hidden in the apps), well inside it.
- The repository comes from the site address (`OWNER.github.io/NAME/` = `OWNER/NAME`; the apps pass `ROUTINE_APP.site`). Without one (older Mac/iPhone apps), keys.js finds it through the worker (`GET /user/repos`: the public one the token can save to, named like the app if there are several) and remembers it; a new worker finds it again. Nothing to type.
- Saved on each device (localStorage): `consigliere-worker`, `consigliere-worker-at` (when that address was entered) and `consigliere-github-repo` (only where it had to find it). Removed: the token and the password from before (`consigliere-github-token`, `consigliere-token-lock`, `consigliere-token-at`, and the locked token in Desk's file), and older keys (`consigliere-app`, `-prev`, `-start`). Same address as the old Routine and Reader sites, so what they saved on a device is still there.
- Before Desk's file had it, Reader kept the worker's address in its own settings: it's taken from there once (this device's, else `apps/reader/data.json`), saved in Desk's file and dropped from Reader's.
- Each app sends `{ consigliere: "sync", state, text }` (state: ok, syncing, off, offline, bad): the app's box on Apps shows it in a few words ("Synced 2 min ago", "Sync Off", "Offline", "Not Syncing"), and after a problem Apps › Sync shows a row with what's wrong and Try Again (`{ consigliere: "sync-now" }`).

## Always the newest (no old copies)

- **Nothing to bump by hand.** Before uploading, the build runs `python3 tools/names.py .` and `python3 tools/versions.py .` (run them yourself after changing files):
  - names.py: each name is typed once, in a manifest.json. It writes it into the page (title, Home Screen name, Desk's bar) and apps.js, and makes the icon (its first letter). Renaming one in its manifest renames it everywhere.
  - versions.py: every changed file gets a new `?v=` number where a page loads it (keys.js has one number everywhere), every changed app a new `v` in apps.js (so apps.js changes too), and a change in `native/` a new `SHELL`. It remembers numbers in versions.json (numbers only go up).
- The shell checks index.html (never from a cache) at start, every minute, when you come back and when the internet comes back. Any bigger `?v=` reloads Desk: at start right away, otherwise when idle (nothing touched for 10 seconds, no editor or text open, nothing playing). Each app's frame opens `apps/ID/?v=N`, so a changed app opens its newest page. Each app also updates itself when opened alone: Routine compares its scripts' numbers, Reader's offline helper asks the network first.
- The apps keep their own copy (instant, works offline). Mac and iPhone download the site when opened, when you come back and every 5 minutes, and reload when idle. Android shows the site itself and keeps a copy: files with a `?v=` come from the copy (a new number is a new file), the rest from the internet first (the copy when offline or slow).

## The apps: Mac, iPhone, iPad, Android

One app, **Desk**, with every app inside (`native/`). Routine's reminders are real notifications (they ring when the app is closed, and after a restart). Reader keeps reading with the screen off, with its controls on the lock screen. Site changes never need a new build.

- **Download:** Releases › "Desk" (tag `apps`), built by GitHub when `native/`, `icon.png`, `manifest.json` or the workflow change (or Actions › Apps › Run workflow):
  - Mac: `desk-mac.zip`. Open it, then drag Desk to Applications.
  - iPhone and iPad: `desk-ios.ipa`. In AltStore: My Apps › +.
  - Android (5.0 and newer): `desk.apk`. Open it on the phone, then Install (allow your browser to install apps if asked). A new one installs over it; nothing is lost.
- Nothing in `native/` is typed twice; it's all read from the repository: the name from manifest.json (file names are the name in lowercase), the site's address from the repository's name, the icons from icon.png, the version from the build's number. Mac bundle ID `io.github.OWNER.consigliere`, iPhone `io.github.OWNER.routine` (replaces the old Routine app there), Android `io.github.OWNER.desk`.
- Mac and iPhone show their own copy of the site (`consigliere://app/`): index.html and what it uses, then each app folder in apps.js. Own data folder (`Consigliere`, see Names): the old Routine app's data is copied in once; its site copy never is. Only a copy whose index.html loads shell.js is shown, so an old Routine app can never turn Desk into Routine. The badge is Routine's Today count.
- Android: the Back button does what Escape does in the app (closes an editor or a text), then Apps, then leaves. Notifications ask once (Android 13+). An Android System WebView older than version 80 shows a page saying to update it (Play Store), with Open Anyway. The signing key is `native/android/release.keystore`, made by the workflow the first time and kept (Android only installs an update signed with the same key). It's public like the repository, so install Desk only from your own Releases page.
- Notifications, for every app (one design). An app sends `{ type: "reminders", items: [{ id, date, title, body }] }` (date in ms; the whole list each time) and `{ type: "badge", count }` with `window.webkit.messageHandlers.routine.postMessage` (on Android, keys.js gives pages the same). The app is known from its folder, so lists never mix; each is kept while that app is closed; the next 60 of all of them are scheduled. How one looks:
  - Title: the thing itself, in the app's own words ("Drink Coffee"). Never the app's name, never "Reminder:".
  - Body: one short detail or nothing ("Tomorrow at 9:00 AM · 120 MAD", "2 of 5 this week · 3 days left"). No full sentences, no emoji, no "!".
  - Subtitle: the app's name, added by Desk only when two or more apps have reminders coming.
  - Grouped by app; tapping opens that app. The icon's number (Mac, iPhone) is the sum of every app's badge.
- Changes to `native/` (Android's too) raise `SHELL` in native/Shared/Core.swift by themselves (tools/versions.py). Routine reads it from the site and shows Update Available in Settings on older apps.

### If the workflow fails

- **"Pattern 'consigliere-mac.zip' does not match any files"** (or any old file name): GitHub is still running the old workflow, because the hidden `.github` folder wasn't uploaded. It has nothing to do with the repository's name. Upload `.github` too (in Finder, Cmd+Shift+. shows hidden folders), or on github.com open `.github/workflows/apps.yml` › Edit, paste the new one, Commit. Then Actions › Apps › Run workflow.
- **"native/name.sh is missing: native/ is older than this workflow"** (an older workflow said "No files were found with the provided path: release/" or "native/name.sh: No such file or directory"): the repository still has the old `native/` folder. On github.com: Add file › Upload files, drag the whole `native` folder from desk.zip, Commit. The workflow starts again by itself.
- Each side publishes its own files as soon as they're built. If one side fails (Apple or Android), the other is still published, and the release's files for the failed side stay.

## Add an app

1. Make `apps/NAME/` with its own `index.html` (that works opened alone) and `manifest.json` (its name). Use keys starting with `NAME-` for storage.
2. Add one line to `apps.js`: `{ id: "NAME", name: "Name", path: "apps/NAME/" }`
3. Run `python3 tools/names.py .` and `python3 tools/versions.py .` (its icon, its name everywhere, its version).

## Split an app back into its own repository

1. Make a new repository and upload the contents of `apps/NAME/` (not the folder itself) to it.
2. Nothing to change in the code: the repository comes from the new site address. Enter the worker's address in Apps › Sync once (the other devices find it). For the apps, copy `native/`, `tools/` and `.github/` too: the site's address comes from the repository's name.
3. Delete its line in `apps.js`.

## Publish

GitHub › repository `desk` › Settings › Pages › Branch: `main`, folder `/ (root)` › Save. Updates: upload changed files; the site shows them within a minute.

## Names

Desk was first called Consigliere (and before that RightHand). Everything you see says Desk (from manifest.json). Names nobody
sees keep the first name, so nothing saved is lost and installed apps update in place: the storage keys
(`consigliere-worker`, ...), the messages between the frames (`{ consigliere: ... }`, `window.consigliere`), and
in the Mac/iPhone app its address scheme (`consigliere://`), bundle IDs, data folder and window position. Also only
inside: the Xcode project's names (Desk, Desk-Mac, Desk-iOS), Android's code package (`app.desk`) and signing key
name (`desk`), and the release's tag (`apps`).

Moving the repository from `consigliere` to `desk`: GitHub › repository › Settings › Repository name: `desk` › Rename.
The site moves to `https://ossamamektane.github.io/desk/` (GitHub doesn't forward the old address), and the code
reads the new name from there: nothing to change. Your data moves with the repository (the `data` branch); the token
stays in the worker. Then: add the new address to the Home Screen or Dock once, and install the new Mac/iPhone
app (Releases › "Desk"), which opens the new address.

## Reader's worker (Cloudflare)

It supplies AI voices and sync for every app (see Keys and sync). Reader's notes and texts are stored in GitHub. When `apps/reader/worker.js` changes: open it on GitHub › "Copy raw file" button (top right of the file) › Cloudflare › Workers & Pages › `reader` › Edit code › select all, paste › Deploy. Its sync secret is `GITHUB_TOKEN`.
