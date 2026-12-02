# Notes

A plain-HTML library for notes, with reading and AI voices. Existing data keeps its historical storage identity for compatibility.

## Notes

Choose Add under Notes. Enter a title separately from the note; both save automatically. Read opens the note in the player; Edit returns to writing. There are no formatting controls for new edits. Existing supported formatting remains visible. Pasted text is plain text. Images and tables are not supported.

## Reading

Open a note to read or listen. Previously added texts remain in the same library and keep their existing reading and editing behavior. Tap a word to jump to it. Library keeps playback going and shows Now Reading. Reading position and settings are saved. Voices use Desk's worker.

## Storage and sync

Notes and texts are stored on the device and sync through Desk's worker to `apps/reader/data.json` on the GitHub repository's `data` branch. Offline changes sync when the connection returns; Desk > Apps > Sync shows problems. Independent edits to the same note are preserved as separate versions. Invalid remote data is not overwritten. Settings > Export downloads the complete library and shared settings as JSON.

## Files and checks

- `index.html`, `app.js`, `library.js`: app, editor, reading and sync.
- `worker.js`: voices and GitHub sync. Updating the deployed Cloudflare worker requires a separate worker deployment; uploading site files to GitHub alone does not change it.
- `sw.js`: offline asset caching.
- `tests/playback.cjs`, `tests/notes.cjs`, `tests/lists.cjs`, `tests/sync.mjs`, `tests/worker.mjs`: playback and sync checks.
- Run `python3 tools/names.py .` when renaming an app and `python3 tools/versions.py .` before uploading changed site files to GitHub.
