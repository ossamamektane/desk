# Desk's worker

A free Cloudflare Worker: GitHub sync for every app (it adds the GitHub token, so no device ever has it) and Notes's AI voices. Its code is here and nowhere else: Cloudflare deploys this folder by itself whenever it changes on GitHub (Workers Builds). Nothing is pasted into Cloudflare.

- `worker.js`: the worker. It never names its own address (it uses the one it's called at), so a new name or account needs no code change.
- `wrangler.jsonc`: what Cloudflare deploys: `name` (the worker's name, and the first part of its address: `https://worker.ACCOUNT.workers.dev`), `main` and the compatibility date.
- `tests/github.mjs`, `tests/voices.mjs`: run with `node worker/tests/github.mjs` (what it lets through to GitHub) and `node worker/tests/voices.mjs` (the voices, with a fake Microsoft).

The one secret, `GITHUB_TOKEN`, is kept only in Cloudflare, never in the repository, on a device or in a chat. The worker's address is kept only in Desk's `data.json` on the `data` branch (entered once in Desk › Sync): every device reads it from there.

## Setting it up (once)

1. **GitHub token.** GitHub › Settings › Developer settings › Fine-grained tokens › Generate: only this repository, Repository permissions › **Contents: Read and write**.
2. **Cloudflare.** Workers & Pages › Create › **Import a repository** (connect GitHub the first time) › this repository. Project name: `worker` (the same as `name` in `wrangler.jsonc`). Build command: empty. Deploy command: `npx wrangler deploy`. Advanced settings › **Root directory: `worker`**. Create and deploy.
3. In the new worker, **Settings › Build**:
   - **Build watch paths** › Include: `worker/*`. The apps save on the `data` branch all day; this way only a change to the worker starts a build.
   - **Branch control**: production branch `main`; turn **Preview builds** off.
4. **Settings › Variables and Secrets** › Add › type **Secret**, name `GITHUB_TOKEN`, value: the token. Deploy.
5. Open the worker's address: it says whether the token is set. Then, in Desk › Sync, enter the address once; every device follows by itself.

After that, a change to `worker/` on GitHub is deployed within a minute or two (Workers & Pages › worker › Deployments shows each build). A new token: replace `GITHUB_TOKEN` in Cloudflare; nothing else changes. The free plan includes 3,000 build minutes a month; a build of this worker takes well under one.

Why not a worker that downloads its code from GitHub as it runs? Cloudflare doesn't let a Worker run code it fetched (no `eval`); Dynamic Workers can, but only on the paid plan. Workers Builds gives the same result for free: the code lives only in GitHub.

An app's file (`apps/ID/…`) is saved only while that app's folder is on the repository's main branch: a device still running an older copy of a renamed or removed app gets "There's no app ID in the repository any more" (410) instead of bringing its old file back.

**Security:** the worker has no sign-in. Anyone who knows its address can use what it allows: read and save the apps' `.json` files on the `data` branch of a public repository the token can write to, remove one with its current `sha`, and speak text. Keep the token limited to this repository.
