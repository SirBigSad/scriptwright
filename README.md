# Scriptwright

A calm, private screenwriting app for your phone and your PC.

The same app on both, built from one code base. The plan it was built to is in `PLAN.md`, where things stand in `HANDOFF.md`.

What it does:

- Write in proper screenplay format in Courier Prime, with Enter and Tab moving between elements, and names, places and times offered as you type.
- Other formats too: stage play, sitcom, radio, graphic novel, game script, and books with their own manuscript, printed pages and e-book.
- On a PC: the script with its scenes at the left and the scene's card at the right, a command list (Ctrl+K), split view, a reference beside the page, zoom, printing, and only the page on F11. Double-press a script file in Windows and it opens in the running window.
- Graphic novels: a page planner with panels, balloons and rough drawings, the book page by page, and files for the artist and the letterer.
- Game scripts: choices and links, a branch map, playing the story, voice line lists, and files for Ink and Yarn Spinner.
- Books: chapters with targets, curly quotes, a Word manuscript, a printed book as PDF, and an e-book.
- A pill in the thumb zone to switch elements, dual dialogue side by side, undo and redo.
- Real page counting: page breaks, (MORE) and (CONT'D), no heading left alone at the foot of a page. A page view shows the script as it prints.
- Open Final Draft (.fdx), Fountain and typed PDF scripts; export Final Draft, Fountain, PDF, .rtf and .html. A Final Draft file keeps everything it came with.
- Plan the story: index cards you drag to reorder scenes, a beat board with four story templates, an outline, and a map of the whole script. They are the script itself seen another way, so a change in one shows in all.
- Takes: keep another wording of a line, or a whole scene as it stands, then compare, switch or merge place by place.
- Production: lock scene numbers and pages (new work becomes 12A), revision colours with a * beside every changed line.
- PDF export with a title page, scene numbers, a watermark, or only the revised pages.
- S Pen: hand-drawn notes pinned to a line, storyboard frames for shots, handwritten scratchpad notes. Pressure and tilt shape the line; a resting hand leaves no mark.
- Table read in a voice per character, dictation with spoken commands, running time and a stopwatch, a continuity check, shot lists.
- Series: episodes on a status board, a shared bible, who and where across episodes, one search over all of them. A reference drawer keeps notes and the bible beside the page.
- Soft Linen, Warm Sepia and True Black Ink; focus fade; typewriter mode.
- Sync between phone and PC through a private GitHub repo of your own, by a press or by itself when the app opens. Changes to different lines merge; if both changed the same line, the newer one is live and the other is kept as a take: nothing is overwritten without a copy, and a delete never beats an edit.
- Snapshots of a whole script, find and replace, renaming a character everywhere, plotlines, character cards, reports, writing goals, and PDFs of the cards, beats and outline.
- Compare drafts, a production breakdown, a format checker, bookmarks and go to, notes by kind, opening typed PDF scripts, and export to .rtf (Word, Google Docs) and .html.
- A backup reminder, and a list of problems you can send that never contains your writing.
- Backup: everything in one file, with a password if you want one.
- Scripts written with the first Scriptwright are copied in the first time this one starts, and its backup files open too.
- Scripts are saved on the device as you write. No accounts, no ads, no tracking. Nothing leaves the device unless you set up sync, and then only to your own repo.

## Releases

Each release holds `Scriptwright.apk` for the phone and `Scriptwright-Setup.exe` for Windows.

- **Phone:** tap `Scriptwright.apk`, then open it to install. It installs over the old version and copies your old scripts in. To be safe, make a backup in the old app first (Export, Back up everything); the new app can open that file.
- **PC:** run `Scriptwright-Setup.exe`. The first time, Windows shows "Windows protected your PC" because the installer is not paid-for signed: tap **More info**, then **Run anyway**.

## Setting up sync

1. On github.com make a new repository and choose **Private**.
2. In your GitHub Settings, Developer settings, Fine-grained tokens, generate a token. Repository access: only that repo. Repository permissions: **Contents: Read and write**.
3. In Scriptwright open the menu, **Sync and backup**, and enter the repo as `yourname/reponame` and the token. Do this once on each device, then press **Sync now**.

The token is kept in the device's secure storage (Android Keystore, Windows Credential Manager). It is never written to a backup or to any repo.

## Whose work is in it

The app lists every font, hyphenation list and package it carries, with the full terms: Help, **Credits and licences** (the data is in `public/licences/`).

## Signing

The Android build signs with the key in `android/release.p12` so every build installs over the last. To use a key of your own instead, add these repository secrets (Settings, Secrets and variables, Actions) and the workflow uses them: `ANDROID_KEYSTORE_BASE64` (the keystore file as base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. A different key cannot update an app installed with the old one. If signing fails, the workflow builds `Scriptwright-debug.apk` and says so.

## For developers

```
pnpm install
pnpm dev                                                             # in a browser
pnpm tsc --noEmit && pnpm eslint . && pnpm vitest run && pnpm build  # the gate
node tests/ui.mjs                                                    # drives the built app in Chromium
```
