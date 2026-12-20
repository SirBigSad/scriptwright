# Scriptwright 2 — the plan (approved by the owner, 20 Dec 2026)

This is the plan for rebuilding Scriptwright from scratch as one shared app for the phone
(Android APK) and the PC (Windows .exe), following the owner's "Cross-Platform Master Prompt".
Phase 1 is built; see `HANDOFF.md` for where things stand and for the few places the build differs from this plan.

## 0. In plain words

- Today's Scriptwright (stages 1 to 6, plain JavaScript in an Android shell) stays on `main`
  and keeps releasing as it is. Your phone is not touched while the rebuild is under way.
- The rebuild happens on the branch `claude/loving-hypatia-ah0lzj`. The old files move to
  `legacy/` there, so their rules and tests can be read while porting. They are deleted in Phase 4.
- The new app only replaces the old one when it does everything the old one does. That is the
  moment the branch is merged to `main`.
- Sync is through a private GitHub repo of yours (your choice), plus a backup file you can move
  by hand. The home Wi-Fi / QR sync from the prompt is left out.

## 1. Decisions that need your yes (the prompt and the current app disagree)

| # | Question | The prompt says | The app does today | Plan (recommended) |
| - | --- | --- | --- | --- |
| D1 | Signing key | Never commit a keystore; read it from GitHub Secrets | `android/release.p12` is committed on purpose so every build installs over the last | Keep signing with the same key, same app id `com.sirbigsad.scriptwright`, so the new app installs over the old one. CI reads the key from Secrets when they are set, and falls back to the committed file. A new key would mean uninstalling first and losing scripts. |
| D2 | Scripts already on the phone | Not mentioned | Saved as files in the app's private folder | On first start the new app reads the old files once and copies every script, series and snapshot into the new storage. The old files are left in place as a safety copy. |
| D3 | When a release happens | On a `v*` tag, or by hand | Every push to `main` | Keep "push to `main` is the release". One release holds both `Scriptwright.apk` and `Scriptwright-Setup.exe`. Tags also work. |
| D4 | Internet permission | Needed for sync | None on purpose | The Android app gets the internet permission. It is used only when you press Sync, and only to talk to `api.github.com`. Still no accounts, ads or tracking. |
| D5 | Sync kinds | Wi-Fi QR, GitHub, backup file | Backup file | GitHub repo and backup file. No Wi-Fi server, so the Windows side has no network server code. |
| D6 | Paper size | US Letter | Letter and A4 | Keep both; Letter is the default. |

Still not possible, as told before: writing on the screen while it is off, and S Pen Air Actions.

## 2. The tree

```
scriptwright/
  CLAUDE.md  PLAN.md  HANDOFF.md  README.md
  package.json  pnpm-lock.yaml  vite.config.ts  tsconfig.json  eslint.config.js  tailwind.config.ts
  index.html
  public/fonts/            Courier Prime (4 cuts), Inter — OFL, bundled, never fetched
  src/
    model/                 the script as typed blocks (ast.ts), ids, tidy/upgrade, undo history
    editor/                the page: one block per line, Enter/Tab rules, autocomplete, dual
                           dialogue, focus fade, typewriter mode, the thumb pill, revisions
    pagination/            pure: lines per block, page breaks, (MORE)/(CONT'D), locks, A-pages
    formats/               fdx.ts, fountain.ts, pdf.ts (+ fixtures/ and *.test.ts)
    planning/              beat board, corkboard, outline, story map, templates
    features/              takes, table read, dictation, showrunner, continuity radar,
                           shot lists, stopwatch, reference drawer, analytics
    spen/                  pointer canvas: margin ink, doodles, storyboard frames
    sync/                  merge.ts (pure), github.ts, snapshot.ts, queue.ts
    store/                 IndexedDB `scriptwright_v1`, legacy import
    platform/              one interface, three adapters: capacitor.ts, tauri.ts, browser.ts
    ui/                    themes, sheets, drawers, icons, help
  android/                 Capacitor project (+ a small plugin: legacy files, offline voices)
  src-tauri/               Tauri v2: window, file dialogs, save/print PDF
  legacy/                  today's app, read-only reference until Phase 4
  .github/workflows/release-cross-platform.yml
```

Rule for `platform/`: nothing outside it imports Capacitor or Tauri. Each adapter gives
`files` (open, save, share), `speech` (voices, speak, listen), `haptics`, `secrets` (the GitHub
token), `bars` (status bar colours). The browser adapter is what tests and `pnpm dev` use.

## 3. The script model

```ts
type BlockType = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot'
               | 'note' | 'section' | 'synopsis' | 'pageBreak';

interface Block {
  id: string;                 // UUID, never reused
  type: BlockType;
  text: string;
  runs?: Run[];               // bold / italic / underline spans; absent = plain
  dualGroup?: string;         // same id on both speeches of a dual dialogue; side: 'L' | 'R'
  dualSide?: 'L' | 'R';
  sceneNumber?: string;       // locked number, e.g. "12A"
  omitted?: boolean;
  revisionSetId?: string;     // which revision colour last touched it
  color?: string;             // terracotta | sage | slate | ...
  takes?: Take[];             // line-level takes
  fdx?: { attrs?: Record<string, string>; raw?: string; rawKey?: string };  // lossless FDX
  rev: number;                // counts up on every edit (for sync)
  updatedAt: string;          // UTC ISO time
  deviceId: string;           // who made the last edit
}

interface Script  { id; title; titlePage; blocks: Block[]; scenes: Record<sceneId, SceneMeta>;
                    revisions; locks; plots; beats; cast; ink; facts; callbacks; log;
                    episode?: { showId, season, number }; fdxKeep?; rev; updatedAt }
interface SceneMeta { synopsis; plotlines; status; beatId; color; shots: Shot[]; sketches: Sketch[];
                      takes: SceneTake[]; timings; rev; updatedAt }
interface SceneTake { id; label; blocks: Block[]; createdAt; from: 'writer' | 'conflict'; device? }
```

- A scene is a `scene` block and everything up to the next one. Its id is the heading's id.
- The page never holds the truth. The editor reads the page back into blocks after each change.
- `model/tidy.ts` repairs any script and fills in new fields, so older saves always open.
- Undo keeps whole block lists and never changes a block in place.

## 4. Page counting (pure, the same code for the screen, the PDF and the tests)

Courier Prime 12 pt is 10 letters to the inch and 6 lines to the inch.

| | US Letter | A4 |
| --- | --- | --- |
| Lines of text per page | 54 (1" top and bottom) | 58 |
| Left edge of text | 1.5" | 1.5" |
| Right edge | 7.5" (1.0" margin) | 7.27" |

| Element | Starts at (inches from the left edge) | Width in letters | Blank lines before |
| --- | --- | --- | --- |
| Scene heading, Shot | 1.5 | 60 | 2 (1 at the top of a page: none) |
| Action | 1.5 | 60 | 1 |
| Character | 3.7 | 38 | 1 |
| Parenthetical | 3.1 | 25 | 0 |
| Dialogue | 2.5 | 35 | 0 |
| Transition | ends at 7.5 (right aligned) | 20 | 1 |
| Dual, left column | cue 2.5, paren 2.0, speech 1.5 | 28 | 1 |
| Dual, right column | cue 5.6, paren 5.1, speech 4.6 | 28 | (same row) |

Steps:
1. Wrap each block into lines at its width (break at spaces; a word longer than the width is cut).
2. Group into units that must be weighed together: a heading; an action; a speech (cue + parens
   + dialogue); a dual pair (both columns, height = the taller one); a transition.
3. Walk the units, filling a page of 54 lines:
   - A unit that fits goes on the page.
   - **A scene heading never ends a page.** It needs itself plus at least 2 lines of what follows,
     or it moves to the next page with it. A Shot follows the same rule.
   - **A cue never ends a page**, and never sits alone with only a parenthetical.
   - **A speech that does not fit is split** only if at least 2 lines stay and 2 lines go, at the
     last sentence end that fits. The page ends with `(MORE)` under the cue column; the next page
     starts with `NAME (CONT'D)`. Otherwise the whole speech moves.
   - **An action that does not fit is split** at a sentence end, at least 2 lines each side.
   - **A dual pair never splits.** It moves whole.
   - A transition never starts a page: it takes the last 2 lines of what came before with it.
   - A `pageBreak` block ends the page.
4. Locked pages: page starts are remembered by block id. New text that overflows a locked page
   makes page 12A, then 12B; it never pushes page 13.
5. Locked scene numbers: existing numbers stay; a new scene between 12 and 13 is 12A; before 1 is A1.

Output: pages of rows `{ blockId, kind, text, x, lineOnPage }`. The page view, the PDF and the
"page 12 of 97" counter all read this one result. Speed target: 120 pages in under 30 ms, and only
re-wrapping the blocks that changed while typing.

## 5. Final Draft (.fdx) map

| In the .fdx file | In Scriptwright | Notes |
| --- | --- | --- |
| `<Paragraph Type="Scene Heading">` | `scene` | `Number="12A"` ↔ `sceneNumber` |
| `Type="Action"` / `"General"` | `action` | "General" kept in `fdx.attrs` and written back |
| `Type="Character"` | `character` | |
| `Type="Parenthetical"` | `paren` | |
| `Type="Dialogue"` | `dialogue` | |
| `Type="Transition"` | `transition` | |
| `Type="Shot"` | `shot` | |
| `<DualDialogue>` inside a Paragraph | two speeches sharing `dualGroup`, sides L and R | measured together |
| `<Text Style="Bold+Italic+Underline">` | `runs` | `AdornmentStyle`, `RevisionID` kept per run |
| `<Text RevisionID="2">`, `<Revisions>` | `revisionSetId`, `script.revisions` | colours and marks ("*") kept |
| `<ScriptNote>` | a `note` block after its paragraph | colour and author kept in `fdx.attrs` |
| `<SceneProperties Color=… Title=… >` + `<Summary>` | `SceneMeta.color`, synopsis | |
| `<TitlePage>` | `titlePage` (lines with alignment) | |
| `StartsNewPage="Yes"` | a `pageBreak` block before it | |
| `<LockedPages>`, `<SceneNumberOptions>` | `locks` | |
| Everything else at the top level (`ElementSettings`, `SmartType`, `HeaderAndFooter`, `Macros`, …) | `script.fdxKeep`, untouched | written back in the same order |
| Any other attribute on a Paragraph | `block.fdx.attrs` | written back unchanged |
| An untouched Paragraph | its exact source in `block.fdx.raw` | written back byte for byte while text and type are unchanged |

Tests (`src/formats/fdx.test.ts`), each on our own hand-made fixture files, never Final Draft's samples:
import → export → import gives equal blocks; an untouched file exports byte-identical paragraphs;
separate fixtures for dual dialogue, locked numbers with A-scenes, three revision sets, notes with
colours, scene colours and summaries, a title page, and unknown top-level parts.

Fountain: title page, scene numbers `#12A#`, forced elements, dual carets, sections, synopses,
notes, boneyard (kept as notes), centered text, page breaks `===`, emphasis as `runs`.

PDF: `pdf-lib` with Courier Prime embedded (regular, bold, italic, bold italic), drawn from the
page-counting output; title page, page numbers "2.", scene numbers both sides, revision asterisks
and the colour and date in the header, (MORE)/(CONT'D), dual columns, watermark across or at the
foot, "revised pages only".

## 6. Storage and sync

IndexedDB database `scriptwright_v1`, stores: `scripts`, `shows`, `snapshots`, `scratch`,
`sketches`, `settings`, `syncState`, `conflicts`, `outbox`. Every save writes the new version
before the old one is dropped; the last 3 versions of each script are kept.

**What counts as one thing to merge:** a scene (its blocks and its SceneMeta), a beat card, a
series bible entry, a character card, a scratchpad note, a sketch, the settings (themes).
Each carries `rev` (counts up on every edit), `updatedAt` (UTC) and `deviceId`. Deleting leaves a
small gravestone so a delete also syncs.

**The merge (`sync/merge.ts`, pure, heavily tested):** for each thing, compare the two sides with
the copy from the last sync (`syncState` keeps each thing's rev at that time).
- Only one side changed → take that side.
- Both changed the same thing → the newer `updatedAt` wins (ties: higher `rev`, then device id)
  and becomes the live text. **The other version is always kept**: a scene becomes a scene take
  labelled "Conflict backup — [device] [time]" and is also written to `conflicts/{iso}_{sceneId}`;
  a card or note is kept the same way in `conflicts`. One tap restores it or shows the difference.
- One side deleted, the other edited → the edit wins and the thing stays.
- Scene order: the order from the side that reordered last; scenes only the other side has are
  placed after the scene they followed there.
Nothing is ever overwritten without a kept copy. Tests cover every row above, in both directions.

**Private GitHub repo sync:** you make a private repo and a fine-grained token that can only
read and write that one repo. The token is stored on the device only (Android Keystore; Windows
Credential Manager), never in a backup, never in the app's own repo. Layout in the sync repo:
`scripts/<id>.json`, `shows/<id>.json`, `sketches/<id>.png`, `scratch.json`, `settings.json`,
`manifest.json`. Pressing Sync: pull the manifest and what changed, merge, push everything as
**one commit** (GitHub's git data API). If the other device pushed in between, pull and merge
again (3 tries). With no signal the sync waits in `outbox` and runs when you next press Sync or
open the app online.

**Backup file:** `name.scriptwright-backup.json`, everything in one file, optional password
(AES-GCM, as today). Importing merges by the same rules, so it is also a sync by hand.

## 7. Look and feel

Soft Linen (#FAF7F0 / #1E1B18), Warm Sepia (#F4ECD8 / #2C2218), True Black Ink (#000000 /
#E4DFD7). Terracotta, sage and slate ribbons. Courier Prime for the script, Inter for the rest.
Phone: the floating pill in the thumb zone, safe-area insets, 44 px targets, focus fade. Wide
(DeX, Windows): scenes on the left, the page in the middle, the reference drawer on the right,
full keyboard shortcuts and a menu bar. Power tools live in drawers and sheets, never on the page.

## 8. The release workflow (`release-cross-platform.yml`)

- `check` (Ubuntu): `pnpm tsc --noEmit && pnpm eslint . && pnpm vitest run && pnpm build`.
- `build-android` (Ubuntu, Java 17): `npx cap sync android`, sign (D1), produce
  `app-release.apk`, attached as `Scriptwright.apk`. If no key can be found it builds a debug APK
  and says so in the release notes.
- `build-windows` (Windows, Rust stable): `pnpm tauri build`, attaches the installer
  `Scriptwright-Setup.exe` and a portable `Scriptwright.exe`. The .exe is not code-signed (that
  costs money every year), so Windows shows a "Windows protected your PC" notice the first time;
  the README says how to get past it.
- Both go to the same release. No secret is ever written into a file.

## 9. Phases

Each phase ends with the full gate and its exact output, a check that no key or token is in the
tracked files, an updated `HANDOFF.md`, and screenshots at 412x915, 360x640 and 1440x900.

1. **Core studio.** Scaffold (React, TypeScript, Vite, Tailwind, Vitest, Capacitor, Tauri),
   storage, the three themes, the editor with Enter/Tab rules, autocomplete, dual dialogue, the
   pill, page counting, the page view, FDX and Fountain with fixtures.
2. **Planning and production.** Beat board, corkboard, outline, story map, templates, all tied to
   the script both ways; locks and A-pages; revision sets; takes for a line and for a whole scene
   with compare, switch and merge; the PDF.
3. **Power tools and S Pen.** Margin ink, doodles and storyboard frames, write by hand,
   scratchpad, table read, voice typing, the showrunner hub with cross-episode search and a status
   board, the continuity radar, timing and the stopwatch, shot lists, the reference drawer.
4. **Sync, packaging, release.** The merge engine, GitHub sync, backup files, the import of old
   scripts (D2), the Windows shell, the release workflow, a fresh-eyes review of sync, page
   counting and FDX, then delete `legacy/`, rewrite `CLAUDE.md` and merge to `main`.

## 10. What can and cannot be checked here

- Checked on the computer every phase: types, lint, unit tests, the web build, and the app
  driven in a browser at phone, small-phone and desktop sizes.
- The APK and the .exe are built only by GitHub Actions. A test build of both runs on the branch
  (by hand, no release) at the end of Phase 1, so packaging problems show early.
- Nothing can be tried on a real phone, a real S Pen or a real Windows PC from here. Those need you.
