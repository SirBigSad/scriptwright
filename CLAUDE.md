# Scriptwright — project rules

Scriptwright as one shared app for Android (APK, Galaxy S26 Ultra, S Pen) and Windows (.exe). Owner: SirBigSad. The plan and its decisions are in `PLAN.md`; where things stand is in `HANDOFF.md`. Read both before starting a phase.

## How the owner works

- They use a phone, not a computer. Explain things in plain words. No jargon without a one-line explanation.
- Pushing to `main` is the release: GitHub Actions builds `Scriptwright.apk` and the Windows installer and posts both under Releases. Work on a branch does not reach the phone until it is merged to `main`. Ask before merging.
- The first Scriptwright (plain JavaScript, stages 1 to 6) is gone from the tree; it is in the git history before the rebuild. What the new app needs to know about its files is in `src/sync/legacy.ts`.
- After a push, say plainly what was and was not tested. Nothing has been tried on a real phone, S Pen or Windows PC.
- They like depth. When asked for ideas, give a list they can pick from, then build everything they pick.

## Stack

- React + TypeScript + Vite + Tailwind in `src/`, packaged by Capacitor 9 (`android/`) and Tauri v2 (`src-tauri/`).
- Courier Prime 12 pt, 10 letters and 6 lines to the inch; US Letter (54 lines) by default, A4 (58) kept. Margins 1.5" left, 1" right, top and bottom.
- Local-first IndexedDB `scriptwright_v1`. No accounts, ads or tracking. Internet only for GitHub sync, only when the owner presses Sync (or a sync was left waiting).

## Checks

```
pnpm tsc --noEmit && pnpm eslint . && pnpm vitest run && pnpm build     # the gate, after every phase
pnpm vitest run src/formats/fdx.test.ts                                 # Final Draft round trip
node tests/ui.mjs                                                       # the built app in a browser, 412x915
W=360 H=640 SHOTS_DIR=tests/shots-small node tests/ui.mjs
W=1440 H=900 SHOTS_DIR=tests/shots-wide node tests/ui.mjs               # then look at the pictures
```

TypeScript stays on 6.x until typescript-eslint supports 7. `npx cap …` needs Node 24 (`PATH=/opt/node24/bin:$PATH` here); everything else runs on Node 22. Android builds with Java 21.

## Where things are

- `src/model/` — the script as typed blocks (`ast.ts`), repairs for old saves (`tidy.ts`), writing rules (`rules.ts`: Enter/Tab, names, headings, scene numbers, suggestions, auto CONT'D), dual dialogue (`dual.ts`).
- `src/model/formats.ts` — script formats (screenplay, stage play, sitcom, radio show, graphic novel) as profiles: what each kind of block is called, where it prints, what Enter makes next, suggestions, counted headings (PAGE ONE, PANEL 2: `autoHeads`, never stored), starters. Pure. `Script.format` names the profile (left out = screenplay). A new format is a new profile here plus its `.script[data-fmt]` rules in `style.css`; never a new block type. `src/model/formats.test.ts` tests every format.
- `src/pagination/` — pure page counting: breaks, (MORE)/(CONT'D), headings and cues never ending a page, dual pairs kept whole, locked pages and A-pages. The page view and the PDF read its result.
- `src/formats/` — `fdx.ts` (lossless Final Draft), `fountain.ts`, `xml.ts` (a small reader that remembers source positions), `emphasis.ts`, `fixtures/`.
- `src/editor/` — `core.ts` (one contenteditable, a div per block, read back into blocks), `Editor.tsx` (marks beside the text), `Pill.tsx`.
- `src/store/` — IndexedDB. `src/platform/` — the only place that imports Capacitor or Tauri. `src/ui/` — state, actions, screens, styles, help.
- `src/formats/pdf.ts` — the PDF (pdf-lib, Courier Prime embedded). Fetched only when a PDF is asked for, so the app starts small; keep it out of static imports.
- `src/planning/` — `structure.ts` (scenes and acts as units: move, add, remove, omit; pure), `templates.ts` (story templates, own words), `Board.tsx` (Cards, Beats, Outline, Map), `PlanSheets.tsx` (scene card, beat, templates, takes, merge, revisions and locks), `useDragSort.ts`.
- `src/features/` — `diff.ts` (lines and scenes compared, merge by place), `takes.ts`, `production.ts` (locks, revision colours). All pure.
- `src/features/` also: `timing.ts`, `continuity.ts`, `tableread.ts`, `dictation.ts`, `shows.ts` (all pure), `ToolSheets.tsx` (ink, shots, table read, dictate, timing, continuity, scratchpad), `Series.tsx`, `RefDrawer.tsx`.
- `src/spen/` — `ink.ts` (strokes, pressure, palm rejection, eraser, outlines; pure), `InkCanvas.tsx`.
- `src/ui/tools.ts` — the actions for all of the above; it builds on `actions.ts` (never the other way round).
- `src/sync/` — `merge.ts` (the three-way merge, pure), `engine.ts` (one press of Sync), `github.ts` (the git data API, one commit a sync), `backup.ts` (the backup file, AES-GCM), `legacy.ts` (the first Scriptwright's scripts and backups). `src/ui/syncing.ts` holds the actions, `src/ui/SyncSheets.tsx` the screens. `tests/fakehub.mjs` is the stand-in GitHub for the unit tests and the browser test.
- `src/features/` also: `find.ts` (find, replace, rename a character), `reports.ts` (reports, and the cards and outline laid out for printing), `stats.ts` (words a day, streak, backup reminder), `diary.ts` (the crash diary) — all pure — and `MoreSheets.tsx` (snapshots, find, reports, goals, characters, plotlines, What's new, problems). `src/ui/more.ts` holds their actions (it builds on `actions.ts`), `src/ui/news.ts` the What's new card, `src/formats/planpdf.ts` the card and list PDFs (fetched only when asked for, like `pdf.ts`).
- The Final Draft list: `src/features/compare.ts`, `check.ts`, `breakdown.ts`, `notes.ts` (notes, go to, groups), `src/formats/rich.ts` (RTF, HTML) and `src/formats/pdfin.ts` (a PDF's words into blocks) are pure; their screens are `src/features/StudioSheets.tsx` and their actions `src/ui/studio.ts`, which also registers `hooks.pdfFile`. `pdfjs-dist` must stay a dynamic import (it is over a megabyte). A file picked on any platform carries `bytes` only when it is a PDF or a zip (a Word file; `isZip` in `src/platform/types.ts`).
- Pitch and production: `src/features/pitch.ts`, `readers.ts` (the reader's copy page and the notes file that comes back), `sides.ts`, `stripboard.ts` (strips, shooting days, day out of days, call sheets), `places.ts` (location cards), `print.ts` (header, footer, CONTINUED in the margins; never changes the page count) and `research.ts` are pure; their screens are `src/features/DeskSheets.tsx` (the `desk` sheet is the way in) and their actions `src/ui/desk.ts`, which also registers `hooks.notesFile`. `Script.schedule`, `places`, `print` and `pitch` are optional and left out when empty. Research pictures live in the `pictures` store (per device and in backups, never in sync); links open through `platform().openLink`.
- Settings (`settings` sheet, the one way in from the menu): `src/features/autobackup.ts` (names, when one is due, keep the newest 10 and never remove the file just written), `bin.ts`, `lock.ts` (PIN as a salted PBKDF2 hash; it does not encrypt), `sprint.ts`, `shortcuts.ts` (`expand`, used by `core.ts`), `update.ts` (the one public GitHub address), `tryout.ts` (the tester's checklist; this build's steps are `NEWS.try` in `src/ui/news.ts`) are pure, tested in `src/features/kit.test.ts`. Screens: `src/features/KitSheets.tsx` (and `LockScreen`, drawn over an `inert` app). Actions: `src/ui/kit.ts` (builds on `actions.ts`; registers `hooks.bootKit`, `lockAtStart`, `docxFile`, `words`, `binChanged`).
- `src/formats/docx.ts` — Word files out and in (fflate; a dynamic import like `pdf.ts`; never a static import). Styles `SWScene`, `SWAction`… name each kind of line; capitals are a style, so the words go out as typed. Reading refuses, in plain words, a file whose inner XML is over 30 MB once unpacked (read from the zip's list, before unpacking) or that has more than 60,000 paragraphs. `src/formats/docx.test.ts` also tests what a PDF gives back (dual pairs, bold and italic from the font's name; `joinRuns` in `emphasis.ts` is for files read in, never for Final Draft).
- `platform().backups` (a folder the app may write to by itself: Documents/Scriptwright on Android and Windows, `null` in a browser) and `platform().fingerprint` (Android only, `@capgo/capacitor-native-biometric`). The Tauri fs scope for that one folder is in `src-tauri/capabilities/default.json`.
- The phone itself: `src/features/today.ts` (pure: what the widget is told, `shownOn` for a later day, the reminder's time; tested in `today.test.ts`, which also reads the Android files through, because they cannot be built here). Native, in `android/app/src/main/java/com/sirbigsad/scriptwright/`: `Today.java` (the numbers kept with their date in SharedPreferences `today`, the two alarms, the notification), `TodayPlugin.java` (the app's own Capacitor plugin `Today`, registered in `MainActivity` before `super.onCreate`), `TodayWidget.java` (layout `res/layout/widget_today.xml`, `res/xml/today_widget_info.xml`), `ReminderReceiver.java`. The web part reaches it only as `platform().phone` (`today`, `notifyAllowed`, `askNotify`, `remind`, `secure`; null on Windows and in a browser). `pushToday()` in `src/ui/more.ts` sends the numbers (words counted, the goal changed, start, coming back into view); `setReminder` and `bootReminder` are in `src/ui/kit.ts`.
- `tests/longscript.mjs` makes a 120-page screenplay and a 200-page graphic novel; `src/pagination/long.test.ts` times the pure parts, `node tests/long.mjs` (by hand, after `pnpm build`) times the app in a browser and fails when a letter typed in the middle takes over 100 ms with the processor slowed four times.
- `.github/workflows/build.yml` — check (the gate, then the browser test at phone size), Android, Windows, one release (main and `v*` tags only). It keeps the old file's name so a build can be started by hand on the branch.

## Rules that must hold

1. **The blocks are the truth.** Never store a script as HTML or one string. Every block has a stable id, `rev`, `updatedAt`, `deviceId`. Blocks are never changed in place: use `editBlock`.
2. **Never lose writing.** Saves keep the three versions before the newest. A new field gets its default in `tidyScript`, so old saves keep opening.
3. **Final Draft is lossless.** Any change to `fdx.ts` needs a passing round-trip test: no lost elements, dual dialogue, locked scene numbers, notes or revision marks, and untouched paragraphs written back exactly.
4. **Page counting is pure and the same everywhere.** A scene heading never ends a page; a dual pair is measured as one and never split. Every format is laid out from its profile by the one `paginate`; the page view, the PDF and the page count read that result, and the screenplay must come out exactly as it always did.
5. **Sync never overwrites silently.** The losing version is kept as a scene take (`from: 'conflict'`) and in the `conflicts` store (`{iso}_{id}`, shown as Kept copies). A delete never beats an edit. Any change to `merge.ts` needs its rule tested in both directions.
6. **No fake buttons.** Every control does real work. Something not built yet is not shown, or says plainly that it is coming.
7. **No secrets in the repo.** The one exception is `android/release.p12`, the owner's shared key, committed on purpose so updates install over the old app. Never replace it. The sync token lives only in `platform().secret` (Android Keystore, Windows Credential Manager): never in settings, IndexedDB, a backup, the sync repo or a log.
8. **Every release gets a What's new card**: a new `id` and lines in `src/ui/news.ts`, in plain words, and it must say what was left out.
9. **The crash diary never holds writing**: only messages, shortened stacks and the code names of buttons (`data-act`), never a button's words.
10. **Keep the help true** (`Help` in `src/ui/Sheets.tsx`). Wording: plain, short, concrete. Never "click".
11. **Original only.** No Final Draft names in the look, no copied assets, templates or sample text.

## Gotchas

- Sync compares with the library as it stood after the last sync (`syncState`, with the git ids of the files then). Changing the repo, or a repo with no `manifest.json`, forgets it: then nothing is treated as deleted.
- After anything changes stored data from outside the editor (sync, backup, put back), call `refreshFromStore()`; it reloads the open script only if it changed.
- A deleted script leaves a note in the `deletedScripts` setting so the delete can sync; series, notes and sketches use `deleted: true` rows. The script itself waits 30 days in the bin: a row `bin:<id>` in the `settings` store (per device, never in sync or a backup), with its snapshots and pictures left in place until it is deleted for good. A script that sync removes goes to the bin too (`applyLibrary`). Putting back raises `rev`, sets `updatedAt` to now and takes the delete note away, which is what makes the next sync bring it back instead of deleting it again; if the id is live again, the bin's copy comes back under a new id. That copy gets research pictures of its own (new rows under new ids), so deleting the other script for good cannot take them. Deleting the open script saves it first, so the bin holds the last words typed.
- "saved" in the top bar means on the device: `saveScript` and `putSetting` are counted while they are on their way (`onWrites` in `db.ts`, `writing` in the state), settings are written one after another (`writeSettings`), and `flushAll` runs on `visibilitychange` and `pagehide`. A new kind of write that must survive closing the app goes through `w()` in `db.ts`.
- Text size is the CSS variable `--ts` on `<html>`: every font size in `style.css` is `calc(Npx * var(--ts, 1))` except the page view (`.sheet-page`), the map and the big numbers. A new rule with a font size follows that. High contrast is the theme class `theme-contrast`.
- A sheet is a dialog (`Sheet` in `Sheets.tsx`): focus moves in, Escape closes, focus goes back to the button (never into the page). Every button and field needs a name a screen reader can say; `tests/ui.mjs` checks the main screens (`nameless`).
- The editor reads only the line the caret is in when a letter is typed or rubbed out there (`syncOne` in `core.ts`); anything it is not sure about reads the whole page (`sync`), as does every save.
- Per device, never in sync or a backup: the bin, sprints, text shortcuts, tester results, text size, the lock, the update notice, the automatic-backup switch, the daily reminder and its time. The PIN hash (`lock-pin`) and the automatic-backup password (`auto-backup-password`) live only in `platform().secret`.
- The lock and the automatic-backup password fail shut. Beside each secret a plain yes-or-no is kept among the settings (`lockOn`, `autoLockOn`; per device, set when the secret is set, cleared before it is removed, written at start for a secret from an older build). Read those two secrets with `platform().secretRead` (null only when the device says there is none; it throws when it could not say), never with `secret`, which turns an error into "none". Noted but not readable: the app starts locked on a screen with no PIN field (`lockBroken`, `lockFound` in `lock.ts`), and no backup is written (`backupPassword` in `autobackup.ts`). The one exception is Windows, where an entry Windows itself says is gone takes the lock off: removing it in Credential Manager is the way back for a forgotten PIN that the app describes.
- The cover: with a PIN set, `visibilitychange` to hidden puts the class `covered` on `<html>` and makes `.app` inert straight on the page (not through React, so it is there before the device takes its picture); `watchAway` in `kit.ts` is set up from `lockAtStart`, before any other listener. It lifts on coming back within five minutes and stays under the lock screen otherwise (`unlocked()` takes both away). A clock that went backwards locks. On Android `platform().phone.secure(on)` sets `FLAG_SECURE` (`TodayPlugin.secure`, remembered in the `today` preferences so `MainActivity` sets it before the first frame).
- An id or a colour read from storage, a file or sync is never markup: `html()` in `core.ts` and the marks in `Editor.tsx` escape every attribute, `toSvg` takes only a hex colour and numbers, and `tidyScript` swaps a block id or dual group that is not `[\w.:-]{1,64}` for one worked out from it (`safeId`: the same odd id always gives the same safe one, so scene cards, pins, bookmarks, strips, locked pages and takes still find their block). Anything new that builds HTML as a string must escape what it puts in.
- `encode` in `xml.ts` leaves out the characters no XML file may hold (control characters other than tab and line ends, U+FFFE, U+FFFF, half a surrogate pair); Word and Final Draft refuse a file with one. Text without them is written exactly as before.
- A shortcut is filled in only for a space or mark that was really just typed (`fillShortcut(typed)` in `core.ts`): a composition that ends with nothing typed fills nothing, and the same place is never filled twice.
- New ids for things brought in from the first Scriptwright are made from the old ids (`legacy-<id>`), so bringing in twice never doubles.

- A change made away from the page (cards, sheets) goes through `apply()` in `actions.ts` → `editor.setAll`: one step of undo, and every view follows. Scene records (`script.scenes`, keyed by the heading block's id), beats and revisions go through `updateScript`.
- A scene's heading block id is the scene's name everywhere (cards, beats, takes): switching or merging a take keeps that block and replaces the rest.
- A line changed while a revision runs is marked in `editBlock` (`setRevision`); new and pasted blocks are marked in `core.ts`.
- Speaking and listening go through `platform()` (`voices`, `speak`, `stopSpeaking`, `canListen`, `listen`): Web Speech in a browser and on Windows, Capacitor plugins on Android. Never call `speechSynthesis` from a screen.
- A sketch is strokes (`x, y, pressure` numbers) in the `sketches` store; a script only holds sketch ids (`pins`, `shots[].sketchId`). Series and scratchpad rows are deleted by a gravestone (`deleted: true`) so the delete can sync.
- Plotlines (`script.plots`), character cards (`script.cast`, keyed by the name in capitals) go through `updateScript`, like scenes and beats; a scene's plotlines are ids in `SceneMeta.plots`. Renaming a character moves the card and the table-read voice with it (`renameCharacter` in `more.ts`).
- Snapshots, the words-per-day count (`wordDays`), the goal and the diary are per device: never in sync or a backup. Words are counted only in `saveNow` (`hooks.wrote`); going back to a snapshot is not counted.
- The PDF draws emphasis by reading a block's runs back onto its wrapped lines (`Emphasis` in `pdf.ts`); a letter it cannot place prints plain. The slanted fonts are embedded only when the script has `*` or `_`.
- `console.error` is wrapped by the diary: anything logged there is kept as a problem, so do not log writing.
- `useLineTake` is not a React hook: import it under another name in components.

- The Android shell draws under the system bars: use the `--safe-*` variables. Touch targets at least 44 px. True Black Ink is `#000000`.
- Pill and suggestion buttons call `preventDefault` on pointer down so the keyboard stays up.
- On Android the browser sometimes splits a line itself on Enter; `core.ts` puts it right in `onInput`.
- In the writing view the right-hand dual speech is lifted beside the left by a margin set in `Editor.tsx`.
- Tauri can only read or write a path the writer picked in a dialog, and forgets it on restart.
- The widget and the reminder work while the app is closed, so the Java decides from the stored date, never from numbers alone: a day that is not today shows no words; a streak counts only while its last day (`streakEnd`) is today or yesterday; the reminder is quiet when `wrote` is for today. Change a rule in `today.ts` and `Today.java` together; `today.test.ts` holds them to each other.
- The reminder uses `setAndAllowWhileIdle` (inexact, set again each time it goes off, after a restart, an update and a clock change). Never an exact alarm: that needs a permission the writer would have to grant by hand. Every `PendingIntent` is `FLAG_IMMUTABLE`; every receiver says `android:exported`; a widget layout may hold only LinearLayout, TextView, ProgressBar and the few other views Android allows.
- The Java can be type-checked here without the Android SDK: `javac` against Robolectric's `android-all` jar from Maven Central, with small stand-ins for the Capacitor classes and `R`. It is not a build: resources and the manifest are only proved by the GitHub build.
- An empty line is `<div class="b"><br></div>` and the caret must sit before the `<br>` (`setCaretIn`): after it, Chromium starts a composed word (a phone keyboard, handwriting) twice and doubles its first letter. `tests/ui.mjs` writes a composition onto a new line to hold this.
- The Windows app does not listen (`canListen` is false in `tauri.ts`): its web view has the class but no speech service. The Dictate sheet points to Windows' own dictation (Windows key and H).
- A pen's side button is button 2 to a browser (`isEraser` in `ink.ts` takes it and the eraser end); the canvas stops the menu that button would open. In the script page the button is left to the phone (it selects text).
- The top bar's status is two parts (`.pg`, `.sv`) so "saved" is never cut; "Page " is dropped by a container query when the title area is narrow. Its `textContent` is still "Page 1 of 4 · saved".
- The PDF message comes from `pdfSaid` (script pages by the top bar's count, the title page and shot-list pages named apart).
- The reader's copy keeps notes in localStorage and sessionStorage: a just-reloaded page opened from a file is sometimes handed an empty localStorage by Chrome.
- `tests/ui.mjs` starts its preview server with `--bypass-lock` on the next free port: Vite 8 refuses a second preview of one project while the last run's server is still stopping, which was "The preview server did not start".
