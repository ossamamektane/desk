# Notes

A plain-HTML library for notes, with reading and AI voices.

## Notes

Choose Add under Notes: Cancel, New Note and Add on top, like every editor. The title is separate from the text; Add waits for some text (Text says * until then). Edit (in the Library or while reading) shows Cancel, Edit Note and Save, at the note's top with its title, however long it is (tap where you want to write); Delete is under it. Cancel asks before throwing away what you typed, and so does leaving Notes or closing the page. If the note changed on another device meanwhile, Save keeps yours too, as a separate "(Copy)". There are no formatting controls for new edits. Existing supported formatting remains visible. Pasted text is plain text. Images and tables are not supported.

## Folders

The Library lists Folders first (Add Folder; Edit renames or deletes one), then the notes in no folder. Tap a folder to see its notes, with Back to return. A note's Folder box moves it at once; a new note starts in the folder that's open. The box shows only when there's a choice (`fillFolders`): never with no folders, and not when adding inside a folder (it goes there; Edit can move it). Shops does the same with a site's Folder, and Belongings with Status when adding from To Get or Owned. Search looks through every note and says which folder a found one is in. Deleting a folder keeps its notes in the Library. Folders sync: the list with the settings, and each note's folder with its own stamp (`folderAt`), so moving a note never undoes an edit on another device. `tests/folders.cjs` checks it.

## Reading

Open a note to read or listen. Previously added texts remain in the same library and keep their existing reading and editing behavior. Sort the Library by Recently Opened, Recently Added, Name or Least Read (synced). Tap a word to jump to it. Done stops reading and keeps your place; opening the text carries on from there. Leaving Notes for another app while it reads keeps it reading (pause it from the lock screen or Mac controls). The lock screen shows the note as one track with its own picture: its title in Desk's pixel letters, black on white (`artwork`; a long title takes smaller letters, and what still doesn't fit ends in "…"), and only one line ever plays at once: any other player that starts by itself, for example coming back to the browser, stops at once (Play Sample is allowed). Reading position and settings are saved. Voices use Desk's worker.

## Storage and sync

Notes and texts are stored on the device and sync through Desk's worker to `apps/notes/data.json` on the GitHub repository's `data` branch. Offline changes sync when the connection returns; Desk > Sync shows problems. Independent edits to the same note are preserved as separate versions. Invalid remote data is not overwritten.

## Files and checks

- `index.html`, `app.js`, `library.js`: app, editor, reading and sync.
- Voices: Ava, Andrew, Emma and Brian read any language in the text (Russian, Arabic, Spanish...) in the same realistic voice; Sonia and Ryan are British; Vivienne and Rémy French; Isabella and Giuseppe Italian.
- The voices and GitHub sync go through Desk's worker (`worker/` at the top; Cloudflare deploys it from GitHub).
- `tests/playback.cjs`, `tests/notes.cjs`, `tests/lists.cjs`, `tests/folders.cjs`: playback, sync and folder checks.
- Run `python3 tools/versions.py .` before uploading changed site files to GitHub.

**Reading time.** A note's line ("14,349 words · 1 hr 28 min") and the player's time left are the same guess: the characters at the voice's speed (`minutes`, `voiceCps` in app.js). Each voice learns its own speed from what it reads, from long stretches only (a short line is mostly the pause around it, which made long notes look twice as long); 15 characters a second until then.
