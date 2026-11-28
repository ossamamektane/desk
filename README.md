# Right Hand

One site, one Home Screen app, several apps inside: Routine, Reader, and later more.
Open: `https://ossamamektane.github.io/righthand/` · one app directly: `.../righthand/#reader`.

## How it's built

```
index.html, shell.js   the shell: bar (Apps · app name), the Apps list, one frame per app
apps.js                the list of apps, one line each
manifest.json, icon.png  "Right Hand" on the Home Screen (Times "RH", black on white)
apps/routine/          Routine: a complete site on its own (also works at .../righthand/apps/routine/)
apps/reader/           Reader: the same (worker.js is its Cloudflare worker)
.github/workflows/routine-apps.yml   builds Routine's Mac and iPhone apps (apps/routine/native/)
tests/shell.cjs        shell test (node tests/shell.cjs, needs Playwright)
```

Rules (same for every app):
1. **Plain HTML only**: no CSS, no `<style>`, no classes, colors, icons or emojis. Old HTML attributes are fine.
2. **Symmetric**: bars are a table of 20% · 60% · 20%. Tabs centered, `<hr>` under them.
3. **Wording**: short and plain, like Apple's apps. Title Case for buttons ("Add a Time").
4. **One design**: a new app copies the layout of Routine and Reader (table#page, tabs as `<section id="tab-NAME">`, panels replace the tabs and hide the `<header>`).

## How it looks and works

- **Bar in an app:** `Apps` (left) · the app's name (middle) · the app you used before (right). Tap it to go back and forth, like the "back to app" link on iPhone.
- **Apps page** (`Apps`, or the address `#apps`): every app as a button with one line under it, two per row. The open one is greyed, like the open tab in each app. `Done` (right) goes back. Below: **Open at Start**: Last Used (default), Apps, or one app.
- **At start:** an address like `#reader` wins, then Open at Start, then the last app used. The very first time: the first app in apps.js.
- The bar hides while an app has a panel open (it hides its own tab bar), so editors and reading get the whole screen.

## Apps stay separate

- Each app is its own page in its own frame: own code, own files, own storage keys (`routine-…`, `reader-…`), own sync, own service worker (if any). The shell never calls app code, so one app breaking never breaks the others (tested: a missing app and a broken app).
- The shell keeps every opened app alive in the background: Reader keeps reading while Routine is open, Routine's reminders keep running while Reader is open. Two seconds after opening, the other apps load quietly.
- The only link: while an app hides its `<header>` (an editor, a text being read), the shell hides its bar too. An app without a `<header>` simply keeps the bar.
- The shell remembers the last app, the one before and Open at Start (`righthand-app`, `righthand-prev`, `righthand-start` in localStorage).
- Same address as before (ossamamektane.github.io), so data saved on this device by the old Routine and Reader sites is still there.
- Sync: each app saves its own file (`data.json`, `reader.json`) on the `data` branch of this repo (made by itself the first time, so saving never rebuilds the site). Moving from `ossamamektane/routine`: as long as that repo exists, its files are merged in too (read only), so nothing is lost, also from the older Mac and iPhone apps. If the GitHub token can't reach `righthand`, the apps keep syncing with `routine` and Settings says so. When the new Mac and iPhone apps are installed, the `routine` repo can be deleted.

## Add an app

1. Make `apps/NAME/` with its own `index.html` that works opened alone. Use keys starting with `NAME-` for storage.
2. Add one line to `apps.js`: `{ id: "NAME", name: "Name", path: "apps/NAME/", about: "One short line." }`
3. Bump `?v=` on `apps.js` in index.html.

## Split an app back into its own repository

1. Make a new repository and upload the contents of `apps/NAME/` (not the folder itself) to it.
2. Routine only: move `.github/workflows/routine-apps.yml` to the new repo's `.github/workflows/`, set `APP: "."` and change `"apps/routine/icon.png"` to `"icon.png"` in it. Change `SITE` in `native/Shared/Core.swift` and `SITE_URL` in app.js to the new address and `APP_DOWNLOAD` to the new repo's release.
3. Delete its line in `apps.js`.

## Publish

GitHub › repository `righthand` › Settings › Pages › Branch: `main`, folder `/ (root)` › Save. Updates: upload changed files; the site shows them within a minute.

## Reader's worker (Cloudflare)

When `apps/reader/worker.js` changes: open it on GitHub › "Copy raw file" button (top right of the file) › Cloudflare › Workers › `reader` › Edit code › select all, paste › Deploy. Notion key: Settings › Variables and Secrets › Add › Secret, name `NOTION_KEY`.
