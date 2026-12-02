# Desk

Desk brings a small set of personal apps together in one product: Routine for tasks and bills, notes with reading/listening, belongings to get and own, a directory of shops, and aims to accomplish. Each app serves a clear purpose, shares the same simple design language, and should work across devices.

## Before working on Desk

**Read [AGENTS.md](AGENTS.md).** It records the owner's product intent, working principles, design and wording rules, sync requirements, testing expectations, and delivery preferences. In particular: ask what each feature is for; make it easy to use; keep the apps consistent; use plain HTML without CSS or decorative UI; preserve user data; and test actual workflows rather than custom-fixing one screenshot.

App names and feature requests can evolve. Check the current source and live version before treating a proposal, screenshot, or unpublished package as shipped. Internal paths and data identities may intentionally retain older names for compatibility.

## Project structure

- `index.html`, `shell.js`: Desk's shell, app navigation, frames and integration.
- `apps.js`: registered apps, their displayed names, stable IDs, paths and site versions.
- `keys.js`: shared worker and repository configuration.
- `apps/routine/`: Routine's UI and model for tasks, schedules, bills and reminders.
- `apps/reader/`: notes and reading; the internal `reader` path is retained when the visible name changes.
- `apps/belongings/`, `apps/bookmarks/`, `apps/goals/`: belongings, shops and aims; their internal paths are data identities, not necessarily displayed names.
- `catalog.js`: shared catalog-app behavior, editing, saved settings and sync.
- `versions.json`: version information used by the update mechanism. Some source distributions also include `tools/`, `tests/`, `native/`, and app-specific documentation; inspect what is actually available.

## Data and updates

Persistent content and user settings are intended to sync through the existing worker to each app's JSON file on the repository's `data` branch. Local storage is also used for offline work and device-specific runtime state. Preserve old records, validate remote data, and never overwrite unreadable data or silently discard conflicts. OS notification permissions remain per device. See the code and [AGENTS.md](AGENTS.md) for the important limitations.

Do not confuse a local edit or a ZIP with a published GitHub commit. Website code, user data, the worker, and native app builds have different deployment paths. Preserve unrelated files and the data branch. If a versioning script is present, understand and run the appropriate project tooling after code changes; verify what is actually deployed. Do not expose tokens or claim a successful update without verification.

## Testing

Use available automated tests and add regression coverage for changed behavior. Verify the relevant add/edit/check/undo/delete flows, empty and long content, old data, reload, offline and sync scenarios, and narrow and wide layouts. For notifications or native behavior, distinguish browser simulation from testing on actual devices. Report limitations honestly.
