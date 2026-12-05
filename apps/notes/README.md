# Notes

A plain-HTML library for notes, with reading and AI voices.

## Notes

Choose Add under Notes. Enter a title separately from the note; both save automatically. Read opens the note in the player; Edit returns to writing. There are no formatting controls for new edits. Existing supported formatting remains visible. Pasted text is plain text. Images and tables are not supported.

## Reading

Open a note to read or listen. Previously added texts remain in the same library and keep their existing reading and editing behavior. Sort the Library by Recently Opened, Recently Added, Name or Least Read (synced). Tap a word to jump to it. Done stops reading and keeps your place; opening the text carries on from there. Leaving Notes for another app while it reads keeps it reading (pause it from the lock screen or Mac controls). Reading position and settings are saved. Voices use Desk's worker.

## Storage and sync

Notes and texts are stored on the device and sync through Desk's worker to `apps/notes/data.json` on the GitHub repository's `data` branch. Offline changes sync when the connection returns; Desk > Sync shows problems. Independent edits to the same note are preserved as separate versions. Invalid remote data is not overwritten.

## Files and checks

- `index.html`, `app.js`, `library.js`: app, editor, reading and sync.
- Voices: Ava, Andrew, Emma and Brian read any language in the text (Russian, Arabic, Spanish...) in the same realistic voice; Sonia and Ryan are British; Vivienne and Rémy French; Isabella and Giuseppe Italian.
- The voices and GitHub sync go through Desk's worker (`worker/` at the top; Cloudflare deploys it from GitHub).
- `tests/playback.cjs`, `tests/notes.cjs`, `tests/lists.cjs`: playback and sync checks.
- Run `python3 tools/versions.py .` before uploading changed site files to GitHub.
