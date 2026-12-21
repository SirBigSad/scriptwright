# Handoff

## Done

- **Phase 0**: plan approved by the owner (`PLAN.md`).
- **Phase 1 — core studio**. Gate green: `tsc`, `eslint`, 48 unit tests in 6 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (32 checks each).
  - Unit tests: rules 7, dual 6, page counting 16, Final Draft 13, Fountain 3, storage 3.
  - Built: typed block model; Enter/Tab rules; suggestions for names, places, times; auto (CONT'D); dual dialogue (side by side while writing, on the page view); the pill; three themes; focus fade; typewriter mode; page counting with (MORE)/(CONT'D), orphan protection, locked pages and A-pages; page view; Final Draft and Fountain in and out; IndexedDB with three kept versions; scripts list, scenes list, title page; platform adapters; Capacitor Android project; Tauri shell; build workflow.

- **Phase 2 — planning and production**. Gate green: `tsc`, `eslint`, 70 unit tests in 9 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (63 checks each).
  - New unit tests: structure and templates 7, takes, compare and production 7, PDF 6, Final Draft revisions +2, locked pages over a page break +1.
  - Built: the board (Cards with drag to reorder, Beats with four story templates, Outline with acts, Map); scene cards (what happens, colour, how far along, beat, omitted); takes for a line (word-by-word compare) and for a scene (compare, switch, merge place by place; what you leave is always kept); Revisions and locks (lock scene numbers, lock pages, eight revision colours, * marks while writing, on the page view, in the PDF and in Final Draft files); PDF export (title page, scene numbers, watermark across or at the foot, revised pages only).

- **Phase 3 — power tools and S Pen**. Gate green: `tsc`, `eslint`, 102 unit tests in 10 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (97 checks each).
  - New unit tests (`src/features/phase3.test.ts`, 31): ink 7, running time 3, continuity 6, table read 4, dictation 4, series 5, old saves 2; storage +1.
  - Built: the pen canvas (pressure, tilt, palm rejection, the pen's eraser, undo) used for margin ink pinned to a line, storyboard frames and handwritten scratchpad notes; the scratchpad; shot lists per scene; the table read (a voice, pitch and speed per character, the line being read marked, pause and stop); dictation (spoken commands sorted into script lines; listens through the device where it can, otherwise the keyboard's microphone); timing (estimate by scene and act, stopwatch per scene); the continuity radar (first appearances, story days, #tags from set-up to callback, possible slips); series (episodes on a status board, bible, who and where, search across episodes); the reference drawer beside the page.

- **Phase 4 — sync, backup, old scripts**. Gate green: `tsc`, `eslint`, 172 unit tests in 12 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (134 checks each).
  - New unit tests: the merge 42 (`src/sync/merge.test.ts`: every rule, both directions), sync against a stand-in GitHub, backup files and old scripts 22 (`src/sync/sync.test.ts`, `tests/fakehub.mjs`).
  - Built: the merge engine (`src/sync/merge.ts`); sync with a private GitHub repo (`github.ts`, `engine.ts`: pull, merge, keep here, push as one commit, three tries, waits when offline and runs on the next start); the token in the device's secure storage only (Android Keystore plugin, Windows Credential Manager through two Tauri commands); the backup file with an optional password, which also opens the first Scriptwright's backups; scripts, series and notes of the first Scriptwright copied in on the first start (`legacy.ts`) and by hand; Kept copies (every version that lost a merge, with Put back); the Sync and backup sheet; Help.
  - The browser test runs two devices (two browser profiles) against the stand-in GitHub: first sync, both directions, a clash, a delete, no connection, a locked backup, an old script, an old backup.

  - A fresh-eyes review of sync, page counting and Final Draft found ten faults; all are fixed, each with a test: a kept wording on a line lost in a clash; kept copies of two scripts sharing an id; a heading turned into action losing its card; typing during a sync; a repo deleted and made again read as "everything deleted"; a paragraph or speech longer than two pages running off the paper; stray asterisks (`f***`, `2 * 3`) eating words; an omitted scene printing again on locked pages; a heading ending a page before a three-line paragraph; a title page standing before the script not written back to Final Draft. Page counting +4 tests, Final Draft +2.
  - The old app's code (`legacy/`) is deleted; it is in the git history.

- **After the rebuild — seventeen additions the owner picked from a list of 21** (What's new id `more1`). Gate green: `tsc`, `eslint`, 197 unit tests in 13 files, `vite build`. Browser test passes at 412x915, 360x640 and 1440x900 (185 checks each) and now also runs on GitHub in the `check` job (phone size).
  - Built: snapshots (named, 40 a script, plus the three kept saves; going back keeps the present first and can be undone; `snapshots` store, on the device only); plotlines (`Script.plots`, `SceneMeta.plots`; chips on the scene card, tags on cards, rows on the map); character cards in a script (`Script.cast`, pinned ones under Cast in the reference drawer); relationships and facts as bible kinds; the What's new card (`src/ui/news.ts`: a new id and lines each release; shown once after an update, never on a first start); find and replace with whole words and capitals, and renaming a character in cues and mentions (`src/features/find.ts`; Ctrl+F); reports (`reports.ts`) as text or PDF; writing goals (`stats.ts`: words a day on this device, counted in `saveNow` through `hooks.wrote`, a goal, a streak); PDFs of the scene cards, beats and outline (`src/formats/planpdf.ts`); margin ink and shot lists in the script PDF; bold, italic, bold italic and underline in the PDF (Courier Prime Bold Italic bundled); Sync by itself (on opening, and on coming back after ten minutes; never over an open sheet or a table read); line-by-line merging inside a scene (`lineMerge` in `merge.ts`: different lines of one scene merge, the same line is still a clash with a kept copy); a backup reminder (two weeks with nothing leaving the device, said once a week and shown in the menu); the crash diary (`features/diary.ts`, `startDiary` in `ui/more.ts`: problems with the names of the last 15 buttons, 30 at most, never script text; the menu's Problems); a guard screen if a screen fails to draw; scene numbers 12A then 12B.
  - New unit tests (`src/features/more.test.ts`, 21, and 4 more in `merge.test.ts`): find and rename 6, goals and reminder 4, reports and plan PDFs 3, PDF emphasis, ink and shots 2, numbering 2, snapshots 1, old saves 1, diary 2.
  - Not built, and said so in the What's new card: handwriting to typed text and dictation by the app on Windows (both need a recognition engine this kind of app cannot reach; a made-up one would be a fake button), S Pen Air Actions and screen-off writing (Samsung keeps them to its own apps). Trying it on a real phone and PC is the owner's.

## Next

Nothing is planned. The owner asked what Final Draft has that this does not; the answer given (not started, ask first): real-time collaboration, track changes, comparing two drafts, production tagging and breakdown reports, a format checker, more templates and custom page layouts, collated revision sets, PDF import, RTF and HTML export, images in a script, a built-in thesaurus, bookmarks, typed script notes.

## Key files

`src/model/ast.ts`, `src/model/rules.ts`, `src/pagination/paginate.ts`, `src/formats/fdx.ts`, `src/editor/core.ts`, `src/ui/actions.ts`, `src/planning/Board.tsx`, `src/planning/PlanSheets.tsx`, `src/features/takes.ts`, `src/features/ToolSheets.tsx`, `src/features/Series.tsx`, `src/ui/tools.ts`, `src/spen/ink.ts`, `src/spen/InkCanvas.tsx`, `src/platform/speech.ts`, `src/formats/pdf.ts`, `src/store/db.ts`, `src/sync/merge.ts`, `src/sync/engine.ts`, `src/sync/github.ts`, `src/sync/backup.ts`, `src/sync/legacy.ts`, `src/ui/syncing.ts`, `src/ui/SyncSheets.tsx`, `.github/workflows/build.yml`.

## Open points

- Nothing has been run on a phone or a Windows PC. The APK and .exe are only built by GitHub Actions.
- Differences from the plan as written: emphasis is kept as Fountain marks in the text (`*italic*`), not as a `runs` list; the workflow is `build.yml`, not `release-cross-platform.yml`; Android needs Java 21 and Node 24 for Capacitor 9; the Android target is SDK 37.
- Final Draft has no place for sections, and a synopsis only as a scene's Summary: sections go out as "Outline 1", a loose synopsis as "General". Fountain has no shot: it goes out as forced action.
- With scene numbers locked, a new scene after 12A is 12B; only if 12B is already a locked number does it fall back to 12AA, so a number is never used twice.
- Cards are dragged by their dots; the outline moves with arrows. Dragging has only been tried with a mouse pointer in the test browser, not a finger or the S Pen.
- The PDF has been checked by test and by eye for one sample; it has not been opened in Final Draft's or a printer's software.
- The S Pen has never touched this: pressure, tilt, palm rejection and the eraser button are written to the web standard and unit-tested with made-up pen events, but only a mouse has drawn on the canvas.
- Speaking and listening on Android go through two plugins (`@capacitor-community/text-to-speech`, `speech-recognition`) that have only been compiled, never heard. Windows speaks with the web view's voices and cannot listen: Dictate then says to use the keyboard's microphone (Win+H). In the browser test the voice is a silent stand-in.
- "Write by hand" keeps handwriting as ink; it is not turned into typed text (the phone's own S Pen-to-text in the keyboard does that in any text box).
- Sketches are stored as strokes (numbers), not PNG files as the plan's sync layout says: smaller and sharp at any size. They sync as `sketches/<id>.json`.
- Margin ink and shot lists print in the PDF when asked (ink in the right margin beside its line, shots on pages after the script). They, plotlines and character cards are not written to Final Draft or Fountain files; they live in the app, in sync and in backups.
- Snapshots, the words-per-day count, the goal and the crash diary are per device: not in sync, not in a backup.
- The page view on screen still shows emphasis marks as plain text; only the PDF draws bold, italic and underline.
- The PDF reads emphasis back onto wrapped lines letter by letter (`Emphasis` in `pdf.ts`); if it ever loses its place, the letters print plain, never wrong.
- Find shows the first 60 places and goes to the line, not to the exact word.
- Sync by itself has only run against the stand-in GitHub. The backup reminder cannot make a file by itself on Android (the share sheet needs a person).
- Deleting a script leaves its episode slot in a series marked "This script was deleted" until taken out.
- Tauri's content security policy is off (`null`) until it can be tried on Windows; the Windows icon is an upscaled 432 px image.
- On Android, saving a file goes through the share sheet; "Open with" cannot see the file's name, so the type is read from its contents.
- Known and left, from the review: an untouched Final Draft dual dialogue that holds a paragraph which is not speech comes back un-paired (its words are kept); editing a scene heading drops Final Draft scene properties other than the summary; an underlined or italic run that itself contains `_` or `*` goes out with the marks as plain characters.
- Sync has only ever talked to a stand-in GitHub (`tests/fakehub.mjs`), never the real one: the requests follow GitHub's documented git data API, but a real token, a real repo and a real phone have not been tried. The first real sync is the test.
- The Android secure-storage plugin (`capacitor-secure-storage-plugin`) and the Windows credential commands (`src-tauri/src/lib.rs`, crate `keyring`) have only been compiled by GitHub Actions, never run.
- Reading the first Scriptwright's files on the phone (`files/data/p-*.json` through Capacitor's Filesystem) is written from the old code and tested with the same data in a browser's storage; it has not run on a phone that holds old scripts. Before installing over the old app, make a backup in the old app (Export, Back up everything): the new app opens that file.
- Carried over from the first Scriptwright since `more1`: plotlines, character cards (with their pins), facts and relationships (into the series bible). Not carried over: snapshots, beat positions on the old free-form board. A script brought in before `more1` keeps what it got then; bringing in again by hand adds the plotlines and cards.
- Settings (theme, focus fade) are per device and do not sync, unlike the plan's `settings.json`: a phone and a PC rarely want the same look.
- Sync merges scene by scene, then line by line inside a scene both devices changed: different lines merge; the same line, or a line one side deleted and the other changed, is a clash (newer live, the other scene kept as a take).
- The time in "Conflict backup — Phone 2026-01-05 08:30" is UTC.
- A sync covers the screen while it runs so nothing is typed into a script that is being merged.
- A kept copy of a script deleted on another device holds the whole script; deleting many big scripts fills the `conflicts` store until the copies are deleted under Kept copies.
