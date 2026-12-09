# Desk

Desk brings a small set of personal apps together in one product: Routine for tasks and bills, notes with reading/listening, belongings to get and own, a directory of shops, and aims to accomplish. Each app serves a clear purpose, shares the same simple design language, and should work across devices.

## Before working on Desk

**Read [AGENTS.md](AGENTS.md).** Its first rule: **everything is dynamic and systemic** — a request or screenshot from one app is an example of a shared rule, fixed once in the shared code so it applies to every app, now and later, never a one-off fix for that screen. It records the owner's product intent, working principles, design and wording rules, sync requirements, testing expectations, and delivery preferences. In particular: ask what each feature is for; make it easy to use; keep the apps consistent; use plain HTML without CSS or decorative UI; preserve user data; show the same number from the same calculation everywhere; write the user's things well (Title Case, no ALL CAPS but acronyms); show a notice instead of a broken page on screens under 240 wide; and test actual workflows rather than custom-fixing one screenshot.

**Answer fast, one job at a time.** When a message asks for several things, split them into jobs, say the list at once, easiest first, and deliver each job as soon as it's done (pushed), instead of working on everything before answering. Why: the owner's AI credits can run out while an AI is still working, and a long run that ends with no answer and no commit wastes them all; small jobs mean every bit of work is answered and saved.

**Anything outdated is removed, never used.** When an icon, image, screen, control or piece of code is replaced, the old one is deleted (from the code and every copy Desk makes), not kept as a fallback or leftover. Desk's only icon is the pixel one in `native/icon.txt`. This never touches the user's data (moved or kept, never lost) or the internal names installed apps still rely on (see AGENTS.md).

App names and feature requests can evolve. Check the current source and live version before treating a proposal, screenshot, or unpublished package as shipped. Source folders, app IDs, data files and local storage all use the apps' current names.

## Project structure

- `index.html`, `shell.js`: Desk's shell, app navigation, frames and integration. The shell keeps app identity and tabs visible above the scrolling frame. List actions stay in their sections; editor actions are currently in a separate fixed bar. Switching tabs protects unsaved form edits and saves Notes normally. It mirrors live controls and forwards actions to the originals; standalone pages retain their own navigation. Leaving an app returns it to its main page, protects unsaved form edits, and preserves Notes playback. If a frame cannot be accessed, its original navigation remains available.
- `apps.js`: the apps, one line each (kept in step with the folders in `apps/` by `tools/versions.py`): its folder (whose name is the app's ID and, capitalized, its name) and its site version.
- `look.js`: Desk's one look for every app (built from `tools/look.src.js`). Pages don't bounce or pull past their top or bottom.
- `modal.js`: every popup, the same everywhere: under Desk's header, with one tint over the whole screen (the header too) that blocks what's behind it.
- `keys.js`: shared worker and repository configuration, and settings every app shares (currency: one for all apps, on every device).
- `apps/routine/`: Routine's UI and model for tasks, schedules, bills and reminders. Its classic scripts load in order: `model.js`, `planner.js`, `app.js` (storage and actions), `screens.js`, `editor.js`, then `actions.js` (sync, events and startup). They share global bindings; keep that order when editing.
- `apps/notes/`: notes and reading aloud.
- `worker/`: Desk's Cloudflare Worker (GitHub sync for every app, and Notes's voices). Cloudflare deploys it from GitHub: [worker/README.md](worker/README.md).
- `apps/belongings/`, `apps/shops/`, `apps/aims/`: belongings, shops and aims.
- `catalog.js`: shared catalog-app behavior, editing, saved settings and sync.
- `versions.json`: version information used by the update mechanism. Some source distributions also include `tools/`, `tests/`, `native/`, and app-specific documentation; inspect what is actually available.

## Data and updates

Every name something is saved under comes from an app's ID, or from Desk's own `shell`: `apps/ID/data.json` on the data branch (marked with the app's name), local storage named after it (`ID-data` and `ID-data-reminder` for Belongings, Shops and Aims; `routine-…`; `notes-…` and the `notes` database for Notes; `shell-…` for Desk's keys), and saved copies (Cache Storage, like `notes-voice`). Desk keeps a complete browser offline copy under `shell-offline-` and removes obsolete app copies. The offline copy installs only after all required site files are downloaded; sync data is never served from it. The worker saves an app's file only while its folder (`apps/ID/`) is on the main branch, so a device still running an older copy of a renamed or removed app can't bring its file back.

Every app takes its ID and name from its folder (`Keys.app`, in `keys.js`: `apps/notes/` is `notes`, named Notes; a catalog's `config.js` only says which kind of list it is), so renaming the folder renames everything, and a JSON marker with another name is still read and is rewritten with the current one. To rename an app, let every device sync first, then rename its folder and its line in `apps.js` on main and move `apps/OLD/data.json` to `apps/NEW/data.json` on the data branch at the same time. Each device then reads it under the new name (what a device had saved only for itself, like the open tab, starts fresh). Native reminders follow Desk's app list (`apps.js`): an app no longer listed loses its scheduled reminders.

Persistent content and user settings are intended to sync through the existing worker to each app's JSON file on the repository's `data` branch. Local storage is also used for offline work and device-specific runtime state. Preserve old records, validate remote data, and never overwrite unreadable data or silently discard conflicts. OS notification permissions remain per device. See the code and [AGENTS.md](AGENTS.md) for the important limitations.

Do not confuse a local edit or a ZIP with a published GitHub commit. Website code, user data, the worker, and native app builds have different deployment paths. Preserve unrelated files and the data branch. If a versioning script is present, understand and run the appropriate project tooling after code changes; verify what is actually deployed. Do not expose tokens or claim a successful update without verification.

## Adding, renaming or removing an app

An app is its folder: its name in `apps/` is its ID (where it saves, its address `#ID`) and, with a capital first letter, its name and title. Nothing else names it.

- **Add one:** copy the closest app's folder under the new name (for a list like Shops, Aims or Belongings, set its kind in `config.js`: `sites`, `tasks` or `things`, and `item`, what one is called: "Add Aim"), run `python3 tools/versions.py .` (it adds the line to `apps.js`) and push to main. It syncs to `apps/NAME/data.json` on the data branch by itself.
- **Rename one:** let every device sync, then `tools/rename.sh OLD NEW --push` (on main): it moves the folder, its `apps.js` line and its data file on the data branch together, and lists anything else that still says the old name (tests, native apps).
- **Remove one:** delete its folder (`tools/versions.py` drops its line in `apps.js`). Its data file stays on the data branch until you delete it; the worker won't let an old copy save there again.

## Testing

Use available automated tests and add regression coverage for changed behavior. Verify the relevant add/edit/check/undo/delete flows, empty and long content, old data, reload, offline and sync scenarios, and narrow and wide layouts. For notifications or native behavior, distinguish browser simulation from testing on actual devices. Report limitations honestly.

## Cloudflare Worker and GitHub token

The Worker's code lives only in [`worker/`](worker/). Cloudflare deploys it from GitHub by itself whenever that folder changes (Workers Builds), so a change on GitHub is the only change to make. Its one secret, `GITHUB_TOKEN`, is kept only in Cloudflare, and its address only in Desk's `data.json` on the data branch (entered once in Desk › Sync; every device reads it there). The one-time setup is in [worker/README.md](worker/README.md).

**Security:** This Worker has no user authentication. Anyone who can reach its address can use its allowed GitHub data operations within the token's permissions. Limit the token to a dedicated repository, and add proper authentication before relying on it for protected data. See [Cloudflare's secrets documentation](https://developers.cloudflare.com/workers/configuration/secrets/).

## Desk for someone else

Someone else (a brother, a friend) gets their own Desk: the same apps, every change made here reaching theirs by itself, with their own data. Their copy is a fork of this repository; its data branch is theirs alone, and `.github/workflows/update.yml` brings this repository's main branch into theirs every 5 minutes (GitHub's shortest wait; busy times can add a few minutes); then their site rebuilds, and their phone and computer apps too when `native/` changed. In this repository it does nothing. Once, on their GitHub account:

1. Open this repository on github.com › **Fork**. Keep the name `desk` and **Copy the main branch only** ticked (so none of this Desk's data goes with it) › Create fork.
2. In the fork: **Settings › Pages** › Deploy from a branch › `main`, `/ (root)` › Save. Their Desk is `https://THEIR-NAME.github.io/desk/`.
3. In the fork: **Actions** › *I understand my workflows, go ahead and enable them* (GitHub turns a fork's workflows off until then). Updates start within minutes; Actions › Update › Run workflow takes them at once.
4. Sync: their own worker and token, for the fork, as in [worker/README.md](worker/README.md); then their Desk › Sync › the worker's address. Until then their Desk keeps its data on that device only.

Never change files on the fork's main branch: they'd stop the updates. If Update says it couldn't take the changes (that, or a change here to a workflow, which GitHub won't let a workflow copy), open the fork on github.com › **Sync fork › Update branch** once.

## Passcode

Sync (always in the bar; tapping Desk opens it too) has Passcode, Worker and the rest. With a passcode set, Desk opens on a lock that asks for it, and again when you come back after 5 minutes away (`lock.js`). It's the same on every device: set, changed or turned off on one, the others follow (one set before this syncs after its next unlock). Only a salted, slowed hash of it is kept, in Desk's file on the public data branch, so a short passcode could still be guessed by someone determined. The apps keep running behind the lock. A forgotten passcode: clear this site's data in the browser (or reinstall the app), then sign in to sync again.

## AI

Sync › AI › Use in Claude or ChatGPT always says what it is for (the apps named from apps.js); Turn On shows the link (`ai.js`), the worker's address then `/ai`, for Claude, ChatGPT and the like: add it as a custom connector (Settings › Connectors) and the AI can read, add to and change what's in every app (notes; Routine's tasks and bills; aims, belongings and sites with their estimates), never delete. Each app says what the AI may set in its `ai.json` (see `worker/README.md`). It's an MCP server in the worker (see `worker/README.md`); changes reach every device at the next sync. On or off is synced: the same on every device. Turn Off stops it within a minute. Like the worker itself it has no sign-in: while it's on, anyone who knows the worker's address can use it.

## License

All rights reserved (see `LICENSE`): the code is public to view only; it may not be copied, changed or reused without the owner's written permission.
