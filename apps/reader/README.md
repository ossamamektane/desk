# Reader

Reads your texts aloud for free with natural AI voices, selecting each word as it's read. Same rules as Routine: plain HTML only (no CSS, classes, colors, icons or emojis), short Apple-style words, symmetric layout, the user in control.

## Files
- `index.html`: the page. Tabs Library and Settings; panels (New Text, reading) replace the tabs and the tab bar.
- `app.js`: everything else. Bump `?v=` in index.html on every change (`VERSION` is read from it).
- `manifest.json`, `icon.png`: Home Screen app.
- `sw.js`: opens instantly and offline (page from the network if it answers within 2 seconds, else the saved copy).
- `worker.js`: your free Cloudflare Worker: AI voices (`POST /tts`) and the Notion bridge.
- `tests/reader.cjs`: checks with a fake AI voice, fake GitHub and fake Notion.

## How it works
- Voices: Microsoft's neural voices through the worker (no device voices). Free, sound like a person, the same on every device, keep playing with the screen locked (lock screen and headphone buttons work). Three ways in, tried in order: Edge's Read Aloud, the Translator app's (both give each word's time), then the Translator app's plain one (no word times, so the worker speaks each sentence separately, 4 at a time, and joins them: every sentence starts at its exact time, and only words inside a sentence are spread by length). `/tts?text=Hello&debug` on the worker shows what each answered. Unofficial: if Microsoft blocks all three, Reader stops and says why (Play tries again). The next line is fetched while one plays. Speed changes the playback rate (instant, no reload).
- iPhone only lets sound start from a tap, and the AI voice arrives a moment after. So Play first plays a tiny silent clip (inside the tap), which unlocks the audio; the voice then starts when it arrives.
- Text is split into paragraphs (lines) and sentences (`Intl.Segmenter`). A whole line is spoken at once (no gaps between sentences; up to 900 characters); word events select the word with the browser's own selection (no styling). Voices without word events go one sentence at a time and select the sentence.
- Quick: the voice starts with the first sentence alone (about a second), then longer stretches, each fetched while the one before plays. Everything heard is kept on the device (newest 300 stretches), so reading again starts at once, even offline. Notion pages open at once and fill in; nested blocks load 3 at a time; the page list is remembered.
- Player on top: Previous Sentence, Play, Next Sentence (words that can't be mistaken for going back to the Library), then Speed and Sleep Timer, and a position bar (by sentence) with time read and time left. The text scrolls in a frame under it (an `<iframe>` sized with its height attribute), so the player always stays in view without CSS.
- The controls are drawn once per text and only their words change, so an open Speed menu never closes while reading moves on. Nothing scrolls or selects while a menu or field is in use.
- Pause stops and remembers the word; Play starts from that word (works the same in every browser). Speed changes apply at once from the current word.
- Previous Sentence and Next Sentence move one sentence (list marks skipped) and are instant while playing: inside the stretch playing now, or the next one already loaded, the voice just moves there (no new fetch). Position is saved every 10 seconds while playing (less work), and at once on pause or leaving.
- Previous Sentence: start of the sentence, or the one before if already there (like a music player's previous). Next Sentence: the next one (like Speechify). Tap a word to read from there (dragging to select text is left alone).
 Position is saved every 2 seconds and on leaving.
- Library: your texts (most recently opened first), then Notion pages; right column New, a progress bar and percentage, or Finished.
- Add: Paste, Open File (.txt, .md, .html, .srt, .vtt) or type. Title defaults to the first line.
- Two players: the next stretch is loaded into the second one while the first plays, and starts the moment the first ends (no gap). Time read and time left move steadily: by characters, at the speed this voice was measured to read (`prefs.cps`), and by the audio's own clock while playing.
- Notion lists keep their marks (`• `, `1. `, `[ ] `, `[x] `) and nested blocks are indented. Marks are shown but not spoken (`mute` pieces).
- Settings: Skip Links (web addresses aren't read), Skip Citations ([1], [citation needed]), both on and synced; Play With Other Audio (this device: music or a video keeps playing; full effect in the iPhone app, where Reader tells the app).
- Sleep timer in the player: No Timer, End of Paragraph, 5, 15, 30 or 60 minutes; then "Timer ended."
- Settings shows the version (the `?v=` number): if it's older, the new files aren't on GitHub yet.

## Publish (free)
Reader is one of the apps in Consigliere (`apps/reader/` in the `consigliere` repo): open `https://ossamamektane.github.io/consigliere/#reader`. Alone it also works at `.../consigliere/apps/reader/`. As its own repo: upload these files to a new repo, Settings › Pages › Deploy from branch main.

## Worker (set up once, free)
AI voices and Notion go through your own Cloudflare Worker (Notion doesn't let web pages call it; the worker holds the key). The address https://reader.ossamamektane.workers.dev is already filled in.
1. notion.so/profile/integrations › New integration (Internal), capabilities: Read content only. Copy the key.
2. Notion › Developer connections › Reader › Content access: add the pages (or one parent page).
3. **Every time worker.js changes:** open `worker.js` on GitHub › the "Copy raw file" button (top right of the file) › dash.cloudflare.com › Workers › `reader` › Edit code › select all, paste › Deploy. Once: Settings › Variables and Secrets › Add › Secret, name `NOTION_KEY`, value = the key.
4. Reader › Settings › Worker › Test.
AI voices only need step 3.
Your Notion pages appear in the Library by themselves, in their own section (Notion's order, refreshed every minute or with Refresh). Tap one to read it: it opens at once and fills in. It stays in the Notion section (with how far you are), separate from your own texts. Opening a Notion text always loads the latest version; you keep your place if that sentence is still there. Headings, paragraphs, lists, to-dos, quotes, callouts, toggles, columns and tables are read; code blocks are skipped.
Anyone who has the worker address can read the pages you connected (read only), so connect only what you want read.

## Sync
Library and shared settings (speed, voice, follow along, worker address) sync through GitHub like Routine: `apps/reader/data.json` on the `data` branch of ossamamektane/consigliere, with Routine's token (the old copy in ossamamektane/routine is merged in while that repo exists; if the token can't reach righthand, Reader keeps syncing there and Settings says so). Newest change wins per text, with the reading position separate from the text, so reading on one device never undoes an edit on another. Deleted texts leave a marker so they don't come back. Position syncs when you pause or leave (not every word). Checks for changes every 10 seconds while open (unchanged = free). There's no Sync button: Settings says when it last synced, and Try Again appears only after a problem (it also retries by itself every 30 seconds).

## Not yet
- PDF and EPUB files (copy the text in for now).
- If Microsoft blocks the free voices: OpenAI TTS (paid, about $0.015 a minute) can replace them in the worker.

## Navigation and looks (the same in every Consigliere app)
- Going somewhere = a link: Apps, the tabs, Library (back from a text), a text's title. Doing something = a button: Add, Play, Save, More, Refresh.
- Sizes, biggest first: the app's name (Consigliere's bar) > the page heading (Library, Settings) > section headers (gray rows: Texts, Notion, Sync) > rows.
- Tabs: the open one is bold and not a link (you're on it).
- Library: two gray sections, Texts and Notion. Each row: the title, one small line (words · minutes · New / 30% / Finished), a bar once started, and More.
- More (in Reader and Routine): not a dropdown or a popup. It folds out one row of that item's actions right under it and turns into Close; one item open at a time. Plain HTML has no popups without CSS, and a menu (`<select>`) is for picking a value, not doing something.
- Notion pages keep their looks: headings, bold, italic, underline, strikethrough, code, links, quotes, callouts (gray box), dividers, done to-dos struck through. Colors aren't kept (no colors). Code blocks aren't shown or read.
