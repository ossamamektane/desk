# Desk's worker

A free Cloudflare Worker: GitHub sync for every app (it adds the GitHub token, so no device ever has it) and Notes's AI voices. Its code is here and nowhere else: Cloudflare deploys this folder by itself whenever it changes on GitHub (Workers Builds). Nothing is pasted into Cloudflare.

- `worker.js`: the worker. It never names its own address (it uses the one it's called at), so a new name or account needs no code change.
- `wrangler.jsonc`: what Cloudflare deploys: `name` (the worker's name, `desk`, and the first part of its address: `https://desk.ACCOUNT.workers.dev`), `main` the compatibility date and `LIVE` (below).
- `tests/github.mjs`, `tests/voices.mjs`: run with `node worker/tests/github.mjs` (what it lets through to GitHub) and `node worker/tests/voices.mjs` (the voices, with a fake Microsoft).

The one secret, `GITHUB_TOKEN`, is kept only in Cloudflare, never in the repository, on a device or in a chat. The worker's address is kept only in Desk's `data.json` on the `data` branch (entered once in Desk › Sync): every device reads it from there.

## AI (MCP)

`/ai` (the worker's address, then `/ai`) lets an AI (a custom connector in Claude or ChatGPT) use every app: list, read, add to, change part of, rename and make notes in `apps/notes/data.json`, in Notes's own format; and in every other app with an `apps/ID/ai.json` (what its things are, which fields may be set and to what, what a new one starts as), read its things, add new ones and change their fields (`list_apps`, `read_items`, `add_items`, `change_items`), stamped newer so every device merges them like its own edits. Nothing is deleted. A new app is open to the AI once it has an `ai.json`; no change here. It works only while Desk › Sync › AI is on (`"ai": { "on": true }` in Desk's `data.json`, checked again every minute), in the public repository the token can save to named `desk` (else one with a site). Like the rest of the worker it has no sign-in (see Security): while it's on, anyone who knows the worker's address can use it (the owner's choice, for a short link). No setup here: it uses the same token. `tests/mcp.mjs` checks it.

## Live

`/live?repo=OWNER/NAME` is a WebSocket every open Desk keeps while it's showing. After each save through the worker (an app's file, Desk's `data.json`, the AI's notes) it tells them `{"file": "apps/ID/data.json"}`, and that app syncs at once, so a change on one device shows on the others within a second or two. It's a Durable Object (`Live` in `worker.js`, one per repository, bound as `LIVE` in `wrangler.jsonc`), free on the Workers free plan; it sleeps between messages. Nothing to set up: Workers Builds creates it. Only for public repositories, like the rest.

## Setting it up (once)

1. **GitHub token.** GitHub › Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate: only this repository, Repository permissions › **Contents: Read and write**. When it expires, sync stops until a new one replaces it (below).
2. **Cloudflare.** Workers & Pages › Create application › **GitHub** (connect GitHub the first time) › this repository. Project name: `desk` (the same as `name` in `wrangler.jsonc`). Branch: `main`. Build command: empty. Deploy command: `npx wrangler deploy -c worker/wrangler.jsonc`. Path (Advanced settings): leave it as it is. Untick **Enable Preview builds**: the apps save on the `data` branch all day, and each save would start a build. Save and Deploy. (A worker that already exists: Settings › Build › Git repository › **Connect**, the same answers.)
3. In the worker, **Settings › Build › Build watch paths** › Include: replace `*` with `worker/*`, so only a change to the worker starts a build.
4. **Settings › Variables and Secrets** › Add › type **Secret**, name `GITHUB_TOKEN`, value: the token. Deploy.
5. Open the worker's address: it says whether the token is set. Then, in Desk › Sync, enter the address once; every device follows by itself.

After that, a change to `worker/` on GitHub is deployed within a minute or two (Workers & Pages › desk › Deployments shows each build). A new token: replace `GITHUB_TOKEN` in Cloudflare; nothing else changes. A new name: rename the worker in Cloudflare (Settings › General) and `name` in `wrangler.jsonc` together, then enter the new address in Desk › Sync. The free plan includes 3,000 build minutes a month; a build of this worker takes well under one.

Why not a worker that downloads its code from GitHub as it runs? Cloudflare doesn't let a Worker run code it fetched (no `eval`); Dynamic Workers can, but only on the paid plan. Workers Builds gives the same result for free: the code lives only in GitHub.

An app's file (`apps/ID/…`) is saved only while that app's folder is on the repository's main branch: a device still running an older copy of a renamed or removed app gets "There's no app ID in the repository any more" (410) instead of bringing its old file back.

**Security:** the worker has no sign-in. Anyone who knows its address can use what it allows: read and save the apps' `.json` files on the `data` branch of a public repository the token can write to, remove one with its current `sha`, and speak text. Keep the token limited to this repository.
