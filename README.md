# Desk

Desk brings a small set of personal apps together in one product: Routine for tasks and bills, notes with reading/listening, belongings to get and own, a directory of shops, and aims to accomplish. Each app serves a clear purpose, shares the same simple design language, and should work across devices.

## Before working on Desk

**Read [AGENTS.md](AGENTS.md).** It records the owner's product intent, working principles, design and wording rules, sync requirements, testing expectations, and delivery preferences. In particular: ask what each feature is for; make it easy to use; keep the apps consistent; use plain HTML without CSS or decorative UI; preserve user data; and test actual workflows rather than custom-fixing one screenshot.

App names and feature requests can evolve. Check the current source and live version before treating a proposal, screenshot, or unpublished package as shipped. Source folders and app IDs match the names. Historical storage identities remain stable for compatibility.

## Project structure

- `index.html`, `shell.js`: Desk's shell, app navigation, frames and integration. The shell keeps app identity and tabs visible above the scrolling frame; a separate bar underneath holds the current screen title and actions, including editor Save/Cancel. Switching tabs protects unsaved form edits and saves Notes normally. It mirrors live controls and forwards actions to the originals; standalone pages retain their own navigation. Leaving an app returns it to its main page, protects unsaved form edits, and preserves Notes playback. If a frame cannot be accessed, its original navigation remains available.
- `apps.js`: registered apps, their displayed names, stable IDs, paths and site versions.
- `keys.js`: shared worker and repository configuration.
- `apps/routine/`: Routine's UI and model for tasks, schedules, bills and reminders. Its classic scripts load in order: `model.js`, `planner.js`, `app.js` (storage and actions), `screens.js`, `editor.js`, then `actions.js` (sync, events and startup). They share global bindings; keep that order when editing.
- `apps/notes/`: notes, reading and the worker source.
- `apps/belongings/`, `apps/shops/`, `apps/aims/`: belongings, shops and aims.
- `apps/reader/`, `apps/bookmarks/`, `apps/goals/`: compatibility redirects for old links, not app source.
- `catalog.js`: shared catalog-app behavior, editing, saved settings and sync.
- `versions.json`: version information used by the update mechanism. Some source distributions also include `tools/`, `tests/`, `native/`, and app-specific documentation; inspect what is actually available.

## Data and updates

For compatibility with older devices, Notes, Shops and Aims still use the historical `apps/reader/data.json`, `apps/bookmarks/data.json`, and `apps/goals/data.json` on the data branch, plus their original local storage keys and data markers. Do not rename these without a coordinated, lossless migration. Old Desk hashes and app URLs redirect to the new names.

Persistent content and user settings are intended to sync through the existing worker to each app's JSON file on the repository's `data` branch. Local storage is also used for offline work and device-specific runtime state. Preserve old records, validate remote data, and never overwrite unreadable data or silently discard conflicts. OS notification permissions remain per device. See the code and [AGENTS.md](AGENTS.md) for the important limitations.

Do not confuse a local edit or a ZIP with a published GitHub commit. Website code, user data, the worker, and native app builds have different deployment paths. Preserve unrelated files and the data branch. If a versioning script is present, understand and run the appropriate project tooling after code changes; verify what is actually deployed. Do not expose tokens or claim a successful update without verification.

## Testing

Use available automated tests and add regression coverage for changed behavior. Verify the relevant add/edit/check/undo/delete flows, empty and long content, old data, reload, offline and sync scenarios, and narrow and wide layouts. For notifications or native behavior, distinguish browser simulation from testing on actual devices. Report limitations honestly.

## Cloudflare Worker and GitHub token

The current, single source for the Worker is [`apps/notes/worker.js`](apps/notes/worker.js). To copy the complete code, open its [raw file on GitHub](https://raw.githubusercontent.com/ossamamektane/desk/main/apps/notes/worker.js). Updating the repository does **not** deploy the Worker automatically.

1. In GitHub, create a fine-grained personal access token with access to the intended repository and **Contents: Read and write**. Keep the token private.
2. In Cloudflare, open **Workers & Pages**, select the existing Desk Worker (or create one), and use **Edit code** to replace its code with the complete current Worker source. Deploy it.
3. In the Worker's **Settings → Variables and Secrets**, add a **Secret** named `GITHUB_TOKEN`, paste the token into Cloudflare, and save/deploy the new version. Do not put the token in the repository, app data, or chat.
4. In Desk, open **Apps → Sync** and enter the deployed Worker's HTTPS address. Check that the repository and token status are shown correctly, and test a sync. A deployed secret may later expire or be revoked, requiring replacement.

**Security:** This Worker has no user authentication. Anyone who can reach its address can use its allowed GitHub data operations within the token's permissions. Limit the token to a dedicated repository, and add proper authentication before relying on it for protected data. See [Cloudflare's secrets documentation](https://developers.cloudflare.com/workers/configuration/secrets/).
