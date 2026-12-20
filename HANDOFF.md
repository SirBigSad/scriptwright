# Handoff

## Done

- **Phase 0**: plan approved by the owner (`PLAN.md`).
- **Phase 1 — core studio**. Gate green: `tsc`, `eslint`, 48 unit tests in 6 files, `vite build`. Browser test `tests/ui.mjs` passes at 412x915, 360x640 and 1440x900 (32 checks each).
  - Unit tests: rules 7, dual 6, page counting 16, Final Draft 13, Fountain 3, storage 3.
  - Built: typed block model; Enter/Tab rules; suggestions for names, places, times; auto (CONT'D); dual dialogue (side by side while writing, on the page view); the pill; three themes; focus fade; typewriter mode; page counting with (MORE)/(CONT'D), orphan protection, locked pages and A-pages; page view; Final Draft and Fountain in and out; IndexedDB with three kept versions; scripts list, scenes list, title page; platform adapters; Capacitor Android project; Tauri shell; build workflow.

## Next: Phase 2 — planning and production

Beat board, corkboard, outline, story map and templates, all tied to the script both ways; scene locking UI and A-pages; revision sets with margin asterisks; takes for a line and for a whole scene (compare, switch, merge); the PDF (pdf-lib, Courier Prime embedded, watermark, title page).

## Key files

`src/model/ast.ts`, `src/model/rules.ts`, `src/pagination/paginate.ts`, `src/formats/fdx.ts`, `src/editor/core.ts`, `src/ui/actions.ts`, `src/store/db.ts`, `.github/workflows/build.yml`.

## Open points

- Nothing has been run on a phone or a Windows PC. The APK and .exe are only built by GitHub Actions.
- Differences from the plan as written: emphasis is kept as Fountain marks in the text (`*italic*`), not as a `runs` list; Courier Prime Bold Italic is not bundled yet (needed for the PDF); the workflow is `build.yml`, not `release-cross-platform.yml`; Android needs Java 21 and Node 24 for Capacitor 9; the Android target is SDK 37.
- Final Draft has no place for sections, and a synopsis only as a scene's Summary: sections go out as "Outline 1", a loose synopsis as "General". Fountain has no shot: it goes out as forced action.
- Page locking and scene-number locking work in the engine and in files, but have no buttons yet (Phase 2).
- Tauri's content security policy is off (`null`) until it can be tried on Windows; the Windows icon is an upscaled 432 px image.
- On Android, saving a file goes through the share sheet; "Open with" cannot see the file's name, so the type is read from its contents.
- Old scripts from the old app are not yet copied in (Phase 4, plan D2). Do not merge to `main` before that.
