# Handoff

## Done

- **Phase 0**: plan approved by the owner (`PLAN.md`).
- **Phase 1 — core studio**. Gate green: `tsc`, `eslint`, 48 unit tests in 6 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (32 checks each).
  - Unit tests: rules 7, dual 6, page counting 16, Final Draft 13, Fountain 3, storage 3.
  - Built: typed block model; Enter/Tab rules; suggestions for names, places, times; auto (CONT'D); dual dialogue (side by side while writing, on the page view); the pill; three themes; focus fade; typewriter mode; page counting with (MORE)/(CONT'D), orphan protection, locked pages and A-pages; page view; Final Draft and Fountain in and out; IndexedDB with three kept versions; scripts list, scenes list, title page; platform adapters; Capacitor Android project; Tauri shell; build workflow.

- **Phase 2 — planning and production**. Gate green: `tsc`, `eslint`, 70 unit tests in 9 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (63 checks each).
  - New unit tests: structure and templates 7, takes, compare and production 7, PDF 6, Final Draft revisions +2, locked pages over a page break +1.
  - Built: the board (Cards with drag to reorder, Beats with four story templates, Outline with acts, Map); scene cards (what happens, colour, how far along, beat, omitted); takes for a line (word-by-word compare) and for a scene (compare, switch, merge place by place; what you leave is always kept); Revisions and locks (lock scene numbers, lock pages, eight revision colours, * marks while writing, on the page view, in the PDF and in Final Draft files); PDF export (title page, scene numbers, watermark across or at the foot, revised pages only).

## Next: Phase 3 — S Pen and room tools

S Pen (handwriting into the page, margin notes, sketches), table read, dictation, showrunner tools, continuity, stopwatch, shot lists, reference drawer, scratchpad. See `PLAN.md`.

## Key files

`src/model/ast.ts`, `src/model/rules.ts`, `src/pagination/paginate.ts`, `src/formats/fdx.ts`, `src/editor/core.ts`, `src/ui/actions.ts`, `src/planning/Board.tsx`, `src/planning/PlanSheets.tsx`, `src/features/takes.ts`, `src/formats/pdf.ts`, `src/store/db.ts`, `.github/workflows/build.yml`.

## Open points

- Nothing has been run on a phone or a Windows PC. The APK and .exe are only built by GitHub Actions.
- Differences from the plan as written: emphasis is kept as Fountain marks in the text (`*italic*`), not as a `runs` list; Courier Prime Bold Italic is not bundled, so bold italic prints as bold in the PDF; the workflow is `build.yml`, not `release-cross-platform.yml`; Android needs Java 21 and Node 24 for Capacitor 9; the Android target is SDK 37.
- Final Draft has no place for sections, and a synopsis only as a scene's Summary: sections go out as "Outline 1", a loose synopsis as "General". Fountain has no shot: it goes out as forced action.
- With scene numbers locked, a new scene after 12A is numbered 12AA (always unique), where some productions would write 12B.
- Cards are dragged by their dots; the outline moves with arrows. Dragging has only been tried with a mouse pointer in the test browser, not a finger or the S Pen.
- The PDF has been checked by test and by eye for one sample; it has not been opened in Final Draft's or a printer's software.
- A take from another device (`from: 'conflict'`) is shown, but nothing makes one until sync (Phase 4).
- Tauri's content security policy is off (`null`) until it can be tried on Windows; the Windows icon is an upscaled 432 px image.
- On Android, saving a file goes through the share sheet; "Open with" cannot see the file's name, so the type is read from its contents.
- Old scripts from the old app are not yet copied in (Phase 4, plan D2). Do not merge to `main` before that.
