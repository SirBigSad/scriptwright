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

## Next: Phase 4 — sync, packaging, release

The merge engine (`sync/merge.ts`), private GitHub repo sync, backup files, the import of the old app's scripts (plan D2), the release workflow, a fresh-eyes review of sync, page counting and FDX, then delete `legacy/`, tidy `CLAUDE.md` and merge to `main`. See `PLAN.md` section 6. Things sync must carry besides scripts: `shows`, `scratch` and `sketches` (each row has `rev`, `updatedAt`, and `deleted: true` as a gravestone).

## Key files

`src/model/ast.ts`, `src/model/rules.ts`, `src/pagination/paginate.ts`, `src/formats/fdx.ts`, `src/editor/core.ts`, `src/ui/actions.ts`, `src/planning/Board.tsx`, `src/planning/PlanSheets.tsx`, `src/features/takes.ts`, `src/features/ToolSheets.tsx`, `src/features/Series.tsx`, `src/ui/tools.ts`, `src/spen/ink.ts`, `src/spen/InkCanvas.tsx`, `src/platform/speech.ts`, `src/formats/pdf.ts`, `src/store/db.ts`, `.github/workflows/build.yml`.

## Open points

- Nothing has been run on a phone or a Windows PC. The APK and .exe are only built by GitHub Actions.
- Differences from the plan as written: emphasis is kept as Fountain marks in the text (`*italic*`), not as a `runs` list; Courier Prime Bold Italic is not bundled, so bold italic prints as bold in the PDF; the workflow is `build.yml`, not `release-cross-platform.yml`; Android needs Java 21 and Node 24 for Capacitor 9; the Android target is SDK 37.
- Final Draft has no place for sections, and a synopsis only as a scene's Summary: sections go out as "Outline 1", a loose synopsis as "General". Fountain has no shot: it goes out as forced action.
- With scene numbers locked, a new scene after 12A is numbered 12AA (always unique), where some productions would write 12B.
- Cards are dragged by their dots; the outline moves with arrows. Dragging has only been tried with a mouse pointer in the test browser, not a finger or the S Pen.
- The PDF has been checked by test and by eye for one sample; it has not been opened in Final Draft's or a printer's software.
- The S Pen has never touched this: pressure, tilt, palm rejection and the eraser button are written to the web standard and unit-tested with made-up pen events, but only a mouse has drawn on the canvas.
- Speaking and listening on Android go through two plugins (`@capacitor-community/text-to-speech`, `speech-recognition`) that have only been compiled, never heard. Windows speaks with the web view's voices and cannot listen: Dictate then says to use the keyboard's microphone (Win+H). In the browser test the voice is a silent stand-in.
- "Write by hand" keeps handwriting as ink; it is not turned into typed text (the phone's own S Pen-to-text in the keyboard does that in any text box).
- Sketches are stored as strokes (numbers), not PNG files as the plan's sync layout says: smaller and sharp at any size. Phase 4 can sync them as JSON.
- Margin ink and shot lists do not print in the PDF and are not written to Final Draft or Fountain files; they live in the app (and later in sync and backups).
- Deleting a script leaves its episode slot in a series marked "This script was deleted" until taken out.
- A take from another device (`from: 'conflict'`) is shown, but nothing makes one until sync (Phase 4).
- Tauri's content security policy is off (`null`) until it can be tried on Windows; the Windows icon is an upscaled 432 px image.
- On Android, saving a file goes through the share sheet; "Open with" cannot see the file's name, so the type is read from its contents.
- Old scripts from the old app are not yet copied in (Phase 4, plan D2). Do not merge to `main` before that.
