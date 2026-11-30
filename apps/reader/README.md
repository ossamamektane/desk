# Reader

Reader is a plain-HTML library for writing notes and reading or listening to notes and texts.

## Notes

Choose Add under Notes and start typing. Changes save automatically on the device and sync to GitHub when available. The first line becomes the title. Format is optional: select text to use bold, italic, headings, lists, quotes or links. To-Do inserts a text marker. Pasted text is kept as plain text. Read opens the note in the player; Edit returns to writing. Download exports an HTML copy. This is a focused text editor, not a full document editor: images, tables and arbitrary embedded content are not supported.

## Reading

Add a text by pasting, typing or opening a file. Open any note or text to read or listen with AI voices. Tap a word to jump to it. Library keeps playback going and shows Now Reading. Reading position and settings are saved. The voice service uses Desk's existing Cloudflare worker.

## Storage and sync

Notes and texts are stored on the device in IndexedDB and sync through Desk's worker to `apps/reader/data.json` on the GitHub repository's `data` branch. Changes made offline sync when the connection returns; Desk > Apps > Sync shows failures. When two devices edit the same note independently, Reader keeps both versions as separate notes. Invalid remote data is not overwritten. A download can serve as an additional backup.

## Files and checks

- `index.html`, `app.js`: app, editor, reading and sync.
- `worker.js`: AI voices and GitHub sync. Updating the deployed Cloudflare worker requires a separate worker deployment; uploading site files to GitHub alone does not change it.
- `sw.js`: offline asset caching.
- `tests/reader.cjs`, `tests/notes.cjs`, `tests/sync.mjs`, `tests/worker.mjs`: reader and sync checks.
- Run `python3 tools/versions.py .` from the repository root before publishing changed site files, then upload to GitHub as usual.
