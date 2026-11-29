# Reader

Reads your texts aloud for free with natural AI voices, selecting each word as it's read. Same rules as Routine: plain HTML only (no CSS, classes, colors, icons or emojis), short Apple-style words, symmetric layout, the user in control.

## Files
- `index.html`: the page. Tabs Library and Settings; panels (New Text, reading) replace the tabs and the tab bar.
- `app.js`: everything else. The build sets `?v=` in index.html whenever a file changes (tools/versions.py at the top of the repo); `VERSION` is read from it.
- `manifest.json`, `icon.png`: Home Screen app.
- `sw.js`: opens instantly and offline (page from the network if it answers within 2 seconds, else the saved copy).
- `worker.js`: your free Cloudflare Worker: AI voices (`POST /tts`), the Notion bridge, and sync for every Desk app (it keeps the GitHub token).
- `tests/reader.cjs`: checks with a fake AI voice, fake GitHub and fake Notion. `tests/sync.mjs`: the worker's sync part. `tests/worker.mjs`: its voices.

## How it works
- Voices: Microsoft's neural voices through the worker (no device voices). Free, sound like a person, the same on every device, keep playing with the screen locked (lock screen and headphone buttons work). Three ways in, tried in order: Edge's Read Aloud, the Translator app's (both give each word's time), then the Translator app's plain one (no word times, so the worker speaks each sentence separately, 4 at a time, and joins them: every sentence starts at its exact time, and only words inside a sentence are spread by length). `/tts?text=Hello&debug` on the worker shows what each answered. Unofficial: if Microsoft blocks all three, Reader stops and says why (Play tries again). The next line is fetched while one plays. Speed changes the playback rate (instant, no reload).
- iPhone only lets sound start from a tap, and the AI voice arrives a moment after. So Play first plays a tiny silent clip (inside the tap), which unlocks the audio; the voice then starts when it arrives.
- Text is split into paragraphs (lines) and sentences (`Intl.Segmenter`). A whole line is spoken at once (no gaps between sentences; up to 900 characters); word events select the word with the browser's own selection (no styling). Voices without word events go one sentence at a time and select the sentence.
- Quick: the voice starts with the first sentence alone (about a second), then longer stretches, each fetched while the one before plays. Everything heard is kept on the device (newest 300 stretches), so reading again starts at once, even offline. Notion pages open at once and fill in; nested blocks load 3 at a time; the page list is remembered.
- Player on top, one line, in music-app order: Previous · Play · Next (one sentence back or forward), then Speed and Sleep Timer. Under it and a position bar (by sentence) with time read and time left. The text scrolls in a frame under it (an `<iframe>` sized with its height attribute), so the player always stays in view without CSS.
- The controls are drawn once per text and only their words change, so an open Speed menu never closes while reading moves on. Nothing scrolls or selects while a menu or field is in use.
- Over the player: the text's title and one line ("Notion · 1,200 words · 6 min"; short messages such as "Updated from Notion." take its place for 3 seconds). While the voice loads, Play says "Loading...".
- Library (or Escape) goes back without stopping: the text keeps playing, like a music app. The Library then shows it first under Now Reading (title goes back to it, Play/Pause, "Reading · 45%"), and its row in the list says "Now Reading". Opening another text stops the first one.
- At the end: "Finished"; Play starts over from the top (as in Speechify and Apple Books).
- Pause stops and remembers the word; Play starts from that word (works the same in every browser). Speed changes apply at once from the current word.
- Previous and Next move one sentence (list marks skipped) and are instant while playing: inside the stretch playing now, or the next one already loaded, the voice just moves there (no new fetch). Position is saved every 10 seconds while playing (less work), and at once on pause or leaving.
- Previous: start of the sentence, or the one before if already there (like a music player's previous). Next: the next one (like Speechify). Tap a word to read from there (dragging to select text is left alone).
 Position is saved every 2 seconds and on leaving.
- Library: your texts (most recently opened first), then Notion pages; right column New, a progress bar and percentage, or Finished.
- Library: one list. Now Reading (when a text is open), then Texts with Add on its name row (Add belongs to your texts, not to what's playing), then Notion. Counts are in the group names ("TEXTS (3)"), as in Routine.
- Add: Paste, Open File (.txt, .md, .html, .srt, .vtt) or type. Title defaults to the first line.
- Two players: the next stretch is loaded into the second one while the first plays, and starts the moment the first ends (no gap). Time read and time left move steadily: by characters, at the speed this voice was measured to read (`prefs.cps`), and by the audio's own clock while playing.
- Notion lists keep their marks (`• `, `1. `, `[ ] `, `[x] `) and nested blocks are indented. Marks are shown but not spoken (`mute` pieces).
- Settings: Skip Links (web addresses aren't read), Skip Citations ([1], [citation needed]), both on and synced; Play With Other Audio (synced: music or a video keeps playing; full effect in the iPhone app, where Reader tells the app).
- Sleep timer in the player: No Timer, End of Paragraph, 5, 15, 30 or 60 minutes; then "Timer ended."
- Settings shows the version (the `?v=` number): if it's older, the new files aren't on GitHub yet.

## Publish (free)
Reader is one of the apps in Desk (`apps/reader/` in the `desk` repo): open `https://ossamamektane.github.io/desk/#reader`. Alone it also works at `.../consigliere/apps/reader/`. As its own repo: upload these files to a new repo, Settings › Pages › Deploy from branch main.

## Worker (set up once, free)
AI voices, Notion and every Desk app's sync go through your own Cloudflare Worker (Notion doesn't let web pages call it; the worker holds the keys). Its address is Desk's: entered once in Desk › Apps › Sync, every device finds it there. Reader's Settings › Worker shows it, with Test (Notion).
1. notion.so/profile/integrations › New integration (Internal), capabilities: Read content only. Copy the key.
2. Notion › Developer connections › Reader › Content access: add the pages (or one parent page).
3. **Every time worker.js changes:** open `worker.js` on GitHub › the "Copy raw file" button (top right of the file) › dash.cloudflare.com › Workers & Pages › `reader` › Edit code › select all, paste › Deploy. Once: Settings › Variables and Secrets › Add › Type: Secret, name `NOTION_KEY`, value = the key; and `GITHUB_TOKEN`, value = a GitHub token for the Desk repository (Contents: Read and write; see Desk's README, Keys and sync).
4. Desk › Apps › Sync › Worker › Save (once: every device finds it), then Reader › Settings › Worker › Test.
AI voices only need steps 3 and 4.
Your Notion pages appear in the Library by themselves, in their own section (Notion's order, refreshed by itself: opening the Library, coming back to the app, and every minute). Tap one to read it: it opens at once and fills in. It stays in the Notion section (with how far you are), separate from your own texts. Opening a Notion text always loads the latest version; you keep your place if that sentence is still there. Headings, paragraphs, lists, to-dos, quotes, callouts, toggles, columns and tables are read; code blocks are skipped.
Anyone who has the worker address can read the pages you connected (read only), so connect only what you want read. It's in Desk's file in the repository, which anyone can read.

## Sync
Library and every setting (speed, voice, follow along, skips, play with other audio) sync through GitHub like Routine: `apps/reader/data.json` on the `data` branch of the Desk repository, through the worker (`Keys.api()`, from `keys.js`), which adds the GitHub token: no key is on a device or in the code. The worker's address used to be one of Reader's settings: Desk takes it from there once, and it's dropped from them. The status shows on Reader's box in Desk › Apps ("Synced just now", "Offline", "Sync Off", "Not Syncing"); after a problem, Apps › Sync says what's wrong, with Try Again.

## Not yet
- PDF and EPUB files (copy the text in for now).
- If Microsoft blocks the free voices: OpenAI TTS (paid, about $0.015 a minute) can replace them in the worker.

## Navigation and looks (the same in every Desk app)
- Going somewhere = a link: Apps, the tabs, Library (back from a text), a text's title. Doing something = a button: Add, Play, Save, Edit, Delete.
- Sizes, biggest first: the app's name (Desk's bar) > the page heading (Library, Settings) > section headers (small uppercase names on the gray: Texts, Notion, Worker, Voice, Reading) > rows.
- Tabs: the open one is bold and not a link (you're on it).
- Library: two groups, Texts and Notion. Each row: the title, one small line (words · minutes · New / 30% / Finished), a bar once started. No buttons in rows: Edit is in the text (top right), Delete is inside Edit. Start over = drag the position bar to the start, or Play at the end.
- The Desk bar (Apps · Reader) stays on top in a text too: the bar says the app, the heading under it says the text.
- Worker (Settings › Worker): shows Desk's address (Desk › Apps › Sync), with Test for Notion. A new address there reaches Reader at once.
- Speed: one setting. Changing it in the player changes it in Settings too (and syncs). "Play With Other Audio" syncs too.
- Notion pages keep their looks: headings, bold, italic, underline, strikethrough, code, links, quotes, callouts (gray box), dividers, done to-dos struck through. Colors aren't kept (no colors). Code blocks aren't shown or read.
