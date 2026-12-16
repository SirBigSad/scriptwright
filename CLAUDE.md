# Scriptwright

A personal screenwriting app for Android (built for the Galaxy S26 Ultra), from the owner's design spec "Scriptwright — Galaxy S26 Ultra Screenwriting Studio Design Specification". Calm editorial look, no accounts, no tracking, no internet. Owner: SirBigSad.

## How the owner works

- They use a phone, not a computer. Explain things in plain words. No jargon without a one-line explanation.
- Pushing to `main` is the release. GitHub Actions builds the APK and posts it under Releases as `Scriptwright.apk` ("Scriptwright build N"). If you work on a branch, the app does not update until it is merged to `main`.
- After a push, confirm the Actions run finished and say so. Say plainly what was and was not tested. Nothing has been tried on a real phone yet.
- They like depth. When asked for ideas, give a list they can pick from, then build everything they pick.

## The plan (stages agreed with the owner)

1. **Writing** (done, What's new id `stage1`): the page, every element, Enter/Tab rules, the pill and the ribbon with swipe-to-cycle, suggestions, auto (CONT'D), page-break markers, three themes plus time of day, focus fade, typewriter mode, scenes, characters and the reference tray, scratchpad (and the "Quick capture" icon shortcut), title page, Fountain in and out, backups.
2. **Pages and export** (done, What's new id `stage2`): page view (`S.view = 'pages'`, the page button at the top; tap a line to write there; Zoom on the pill), dual dialogue side by side, PDF export (save or share; title page, scene numbers, bold headings, watermark across or at the foot), Final Draft .fdx in and out, Fountain shared as a file, "Open with" for .fdx and .fountain.
3. **Structure** (done, What's new id `stage3`): the Structure screen (`#struct`, Menu, Structure) with Cards (drag by the grip to move a scene; filter by plotline), Beats (free cards, hold then drag on touch), Outline (acts are `section` blocks) and Map (SVG, scenes by page length in a row per plotline, beats on top); a scene's card sheet (synopsis as a `synopsis` block under the heading, plotlines, status, beat, move, delete); templates (Save the Cat, Story Circle, 3-Act, Half-Hour; on an empty script `ST.scaffold` writes acts and scenes); plotlines; per-scene shot lists, shared as text.
4. **S Pen** (done, What's new id `stage4`): ink mode (`html.inkOn`, the pen at the top; pen and mouse write, a finger scrolls by hand with a fling, or draws with `S.inkFinger` and two fingers scroll; the pen button (`buttons & 2`) or the eraser end (`buttons & 32`) erases), strokes in `p.ink` tied to a block id (they move with their line; a deleted line hands them to the line at their old index), marker and redline, ink undo of its own; the doodle strip (`#strip`, the scene a third of the way down) and doodle pad (per scene `p.sm[id].sk = [{ id, cap, s: [strokes in a 1000 x 750 frame] }]`, first one on the Structure card); Write by hand (`INK.fromHand`; the phone's own S Pen to text does the recognising, no download, no internet); hover previews (`#hover`, pen or mouse hovering, 380 ms); the pen button on the page (`S.penBtn`: ink, cycle, off); the Ink and doodles list. Not in PDF, FDX or Fountain.
5. **Production** (done, What's new id `stage5`): revisions (`p.rev = { lv, on, base, at, hist }`; `PR.start` stores the script as it was, `PR.marks` compares it with now and gives each changed, added or cut-after line the current level, `b.rv` keeps a finished revision's mark; 13 colours in `PR.COLORS`, the studio order), asterisks in the margin, on the page and in the PDF (with the colour and date at the top; `pdfOnlyRev` prints only revised pages), revision paper in page view (`S.revPaper`); locks (`p.lock.sc`: scenes keep `b.n`, new ones get 4A or A1, `C.letters`; `p.lock.pages`: page-start block ids from `C.pageStarts`, `C.paginate(..., { lock })` labels overflow pages 12A, `pg.lb`); Omit on the scene card; snapshots (store key `snap-<id>`, 40 at most; compare with `PR.diff`, put back, open as a new script); takes (`p.takes[blockId] = [{ x, at }]`, shown as `data-tk`); voice typing (`Native.listen`, `PR.spoken` turns spoken commands into the Write by hand form); the table read (`Native.speak` with on-device voices only, else the browser's voices, else a timer; `p.cast[name] = { v, pitch }`, `''` the narrator; `S.readFast` speeds the timer in tests); the scene stopwatch (`sm.tm = [{ ms, at, how: 'watch' | 'read' }]`); Analytics (`PR.report`, words per day in `p.log`).
6. **Showrunner** (done, What's new id `stage6`): series (store `show-<id>`, the list in `shows`; `p.show = { id, s, e }`, `p.logline`, both copied into the index entry); opening an episode runs `SH.pull` (arcs taken out elsewhere go, its own arcs and cards join the series, then it uses the series' arcs and cards), saving runs `SH.push` (the series takes its plotlines); character cards saved in an episode go to the series (`SERIES.charSaved`); the Series sheet (Episodes, Season map from `SH.seasonMap`, Series bible); the character web (`SH.web`, laid out by `SH.layout`, the same every time; labels in `rel` of the series or the script); Continuity: checks (`SH.checks`: ages, first appearance in capitals, names a letter apart, places written two ways), facts (`facts` of the series or the script, shown on tray cards), setups and payoffs (`p.cb`, the payoff can be in another episode; marks drawn in `#marks` as `.cbm`), echoes (`SH.echoes`); backups carry `shows` and `snaps`, restore gives new ids and repoints episodes, payoffs and facts; password-locked backups (`SW.VAULT`: PBKDF2-SHA256 310,000 rounds, AES-GCM 256; `{"scriptwright":"sealed"...}`).

Told to the owner as not possible as written: writing on the screen while it is off (only Samsung's own app can; we have the Quick capture shortcut), S Pen Air Actions (Samsung closed it to other apps; map the pen button instead), and "everything Final Draft 13 has".

## Layout

Plain JavaScript in an Android WebView. No npm, no build step for the web part. Every file attaches to one global, `SW`:

```js
(function (SW) { ... })(typeof window !== 'undefined' ? (window.SW = window.SW || {}) : (global.SW = global.SW || {}));
```

| File | What it holds |
| --- | --- |
| `src/core.js` | `SW.C`, pure (runs in node): element types and rules (`ENTER`, `EMPTY_ENTER`, `tab`, `cycle`), names (`name`, `exts`), headings, `scenes`, suggestions, auto (CONT'D) `contd`, the page layout `paginate` (54 lines on Letter, 58 on A4; heading and cue never end a page; speeches split at sentence ends with (MORE) and NAME (CONT'D)), `eighths`, `stats`, `fromJot`, `tidy` (repairs any project; keeps `n`, `fx`, `fr`/`fo`, `fdxKeep`, `fdxAttrs`), `LAYOUT` (inches from the left edge for each element and the two dual columns, shared by the page view and the PDF). Dual speeches are one `dual` unit: rows `{ t: 'dual', l, r }` |
| `src/fountain.js` | `SW.F.parse` / `SW.F.write`: Fountain with title page, sections, synopses, notes, boneyard (kept as notes), forced elements, dual carets |
| `src/fdx.js` | `SW.FDX.parse` / `write`, with its own small XML reader (`parseXML`, works in node). Paragraphs map to blocks; `DualDialogue` sets `d` on the second cue; `ScriptNote` becomes note blocks; `Number` goes to `b.n`. Lossless: other top-level parts of the file are kept in `p.fdxKeep` (and the root attributes in `p.fdxAttrs`); a paragraph's extra attributes in `b.fx`; an untouched paragraph's exact source in `b.fr` with `b.fo = t + '|' + x`, written back as it was while the text and kind are unchanged |
| `src/pdf.js` | `SW.PDF.make(project, opts, fonts)`: a hand-written PDF 1.4 with Courier Prime embedded (TrueType, WinAnsi), laid out from `C.paginate` and `C.LAYOUT`, title page, page numbers "2.", scene numbers, watermark (`/GS1` at 12%). `SW.PDF.b64` for the bridge |
| `src/structure.js` | `SW.ST`, pure (runs in node): a script as units (`pre`, `section`, `scene`) and moving, adding and removing them; synopses; the project's structure data `p.sm[sceneId] = { pl, st, beat, shots }`, `p.plots`, `p.beats`, `p.beatTpl` (filled in by `ST.tidy`, run when a script opens); `TEMPLATES`, `beatsFrom`, `scaffold`, `scenes` (rows for the cards, outline and map) |
| `src/ink.js` | `SW.INK`, pure (runs in node): page strokes (`make`, `points`, `path`, `near`, `simplify`), doodle strokes (`sketchStroke`, `sketchSVG`), `tidy`, `place` (where each stroke's line is now), `byScene`, and `fromHand` (handwritten lines to blocks) |
| `src/prod.js` | `SW.PR`, pure (runs in node): revision colours and marks, locks and Omit, snapshot compare (`diff`, `diffSummary`), spoken commands (`spoken`), times (`clock`, `estimate`), the writing log (`logWords`, `daily`), the analytics numbers (`report`), and `tidy` for all of it |
| `src/show.js` | `SW.SH`, pure (runs in node): series and episodes (`tidyShow`, `tidy`, `episodes`, `nextEp`, `label`, `pull`, `push`, `seasonMap`, `outline`), the character web (`web`, `layout`), continuity `checks`, setups (`plant`, `setups`, `cbMarks`) and `echoes` |
| `src/vault.js` | `SW.VAULT`: `seal(text, password)` and `open(text, password)` (promises; Web Crypto, works in node), `isSealed` |
| `src/series.js` | `SW.SERIES`: series on disk (`get`, `put`, `list`), the hooks app.js calls (`opened`, `saving`, `remark`, `charSaved`, `markFor`, `factsFor`), the Series, Character web and Continuity sheets, and `SERIES.ACT` (merged into the app's `ACT`) |
| `src/studio.js` | `SW.STUDIO`: the production sheets (revisions, locks, snapshots and compare, takes, voice typing, table read and its pill controls, stopwatch, analytics), `SW.VOICE` and `SW.READ` (called by the phone app as it hears and reads), and `STUDIO.ACT` (merged into the app's `ACT`) |
| `src/pen.js` | `SW.PEN`: the `#ink` SVG over `#paper`, ink mode and its tools (`PEN.bar()` in the pill), the doodle strip and pad, Write by hand, the Ink and doodles sheet, hover previews, the pen button; `PEN.ACT` merged into the app's `ACT` |
| `src/board.js` | `SW.BOARD`: the Structure screen and its sheets (scene card, beat, templates, plotlines, act, shot list), dragging, and `BOARD.ACT` (merged into the app's `ACT`). Every script change goes through `ED.setAll(list, kind)`, one undo step |
| `src/sample.js` | The sample script opened the first time |
| `src/store.js` | `SW.store`: `Native.get/put/del/list` (files/data/*.json with a .bak each) or localStorage `scriptwright.*` in a browser. Names: `settings`, `index`, `errors`, `p-<id>`, `snap-<id>`, `shows`, `show-<id>` |
| `src/editor.js` | `SW.ED`: one contenteditable `#script` with a `<div class="b" data-t data-id>` per block. Block objects are never changed in place (undo keeps references); `mk(old, ...)` makes the replacement and carries `n`, `fx`, `fr`, `fo` over. Enter, Tab, Backspace/Delete at an edge, paste and undo are handled here; the browser handles typing inside a block and `sync()` reads the page back (and repairs it) |
| `src/ui.js` | `SW.UI`: icons, toast, the sheet and drawer, every sheet's HTML (scenes, scripts, characters, tray cards, scratchpad, title page, export (`files`), look, settings, what's new, help), and `UI.pages` (the page view: 96 px an inch, 16 px lines, scaled with CSS `zoom`) |
| `src/app.js` | `SW.APP`: settings `S`, scripts on disk (`index`, autosave 700 ms after a change and on leaving), decorating the page (scene numbers, (CONT'D), page-break pills drawn in `#marks` beside the text, never inside it), the caret (indicators, ribbon, suggestions, focus fade, typewriter), the `ACT` map of every `data-act` button, swipes, back, files (text through `saveFile`, bytes through `saveBytes` / `shareBytes`), the page view (`drawPages`, `setView`, `A.pz` zoom), PDF fonts fetched once from `fonts/` |
| `src/news.js` | `SW.NEWS`: "What's new" card and the Releases text (`node src/news.js`). New `id` and items every release; end with what was tried on a phone |
| `src/style.css` | Themes `theme-linen` (#FAF7F0 / #1E1B18), `theme-sepia` (#F4ECD8 / #2C2218), `theme-black` (#000 / #E4DFD7, dividers #1F1F1F); terracotta, sage, slate accents; Courier Prime for the script, Inter for the rest (both in `src/fonts/`, OFL) |
| `android/` | `MainActivity.java` (WebView at `https://scriptwright.local`, the `Native` bridge: `get`, `put`, `del`, `list`, `saveFile(name, mime, text)`, `saveFileB64(name, mime, b64)`, `shareFile(name, mime, b64)` (through `ShareProvider`, cache/share/), `openFile`, `takeFile`, `takeFileName`, `takeOpen`, `share`, `haptic`, `bars(hex, light)`; from stage 5 the table read `voices()` (on-device voices only, as JSON), `speak(text, voice, pitch, rate, id)` (calls `SW.READ.done(id)`), `hush()`, and voice typing `micAllowed()`, `askMic()`, `listen(lang)` (prefers offline; calls `SW.VOICE.partial/final/end/err/perm`), `stopListen()`), manifest (no internet permission; RECORD_AUDIO for voice typing only; "Open with" for text files; the Quick capture shortcut in `res/xml/shortcuts.xml`), icons |
| `.github/workflows/build.yml` | Checks, builds and releases on every push to `main`; the browser test runs beside it as a warning only |

Buttons: every tappable thing has `data-act="name"` and goes through `ACT[name](data)` in app.js. Buttons with `data-keep` never take focus from the page, so the keyboard stays up.

## Rules that must hold

1. **Never lose writing.** Saves go through a temporary file and keep the previous version as `.bak`. A new project field goes through `C.tidy` with a default, so old saves keep opening.
2. **Nothing leaves the phone** unless the writer exports or shares. No internet permission, no analytics.
3. **Keep the help true.** If a screen, label or feature changes, update `UI.help` in ui.js.
4. **Wording:** plain, short, concrete. Never "click"; it is a phone.

## Checks before every push

```
for f in src/*.js; do node --check "$f"; done
node tests/core.js                  # page rules, dual, Fountain and Final Draft round trips, the PDF's structure (writes tests/sample.pdf), repairs
NODE_PATH=$(npm root -g) node tests/ui.js                       # Playwright at 412x915: typing, Enter/Tab, ribbon, undo, saving, sheets, pictures in tests/shots/
NODE_PATH=$(npm root -g) W=360 H=640 SHOTS_DIR=tests/shots-small node tests/ui.js
NODE_PATH=$(npm root -g) W=915 H=412 SHOTS_DIR=tests/shots-wide node tests/ui.js    # landscape / DeX: the scenes pane
```

Look at the pictures after a change. The keystore `android/release.p12` is the owner's shared Orbit key, committed on purpose so every build installs over the last; never replace it.
