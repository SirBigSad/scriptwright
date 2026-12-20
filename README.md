# Scriptwright

A calm, private screenwriting app for your phone and your PC.

**This branch is the rebuild (Scriptwright 2).** The app you can install today is still the one on `main`; the rebuild replaces it when it can do everything the old one does. The plan is in `PLAN.md`, progress in `HANDOFF.md`.

What the rebuild does so far (Phases 1 to 3 of 4):

- Write in proper screenplay format in Courier Prime, with Enter and Tab moving between elements, and names, places and times offered as you type.
- A pill in the thumb zone to switch elements, dual dialogue side by side, undo and redo.
- Real page counting: page breaks, (MORE) and (CONT'D), no heading left alone at the foot of a page. A page view shows the script as it prints.
- Open and export Final Draft (.fdx) and Fountain files. A Final Draft file keeps everything it came with.
- Plan the story: index cards you drag to reorder scenes, a beat board with four story templates, an outline, and a map of the whole script. They are the script itself seen another way, so a change in one shows in all.
- Takes: keep another wording of a line, or a whole scene as it stands, then compare, switch or merge place by place.
- Production: lock scene numbers and pages (new work becomes 12A), revision colours with a * beside every changed line.
- PDF export with a title page, scene numbers, a watermark, or only the revised pages.
- S Pen: hand-drawn notes pinned to a line, storyboard frames for shots, handwritten scratchpad notes. Pressure and tilt shape the line; a resting hand leaves no mark.
- Table read in a voice per character, dictation with spoken commands, running time and a stopwatch, a continuity check, shot lists.
- Series: episodes on a status board, a shared bible, who and where across episodes, one search over all of them. A reference drawer keeps notes and the bible beside the page.
- Soft Linen, Warm Sepia and True Black Ink; focus fade; typewriter mode.
- Scripts are saved on the device as you write. No accounts, no ads, no tracking.

## Releases (once merged to `main`)

Each release holds `Scriptwright.apk` for the phone and `Scriptwright-Setup.exe` for Windows.

- **Phone:** tap `Scriptwright.apk`, then open it to install. It installs over the old version.
- **PC:** run `Scriptwright-Setup.exe`. The first time, Windows shows "Windows protected your PC" because the installer is not paid-for signed: tap **More info**, then **Run anyway**.

## Signing

The Android build signs with the key in `android/release.p12` so every build installs over the last. To use a key of your own instead, add these repository secrets (Settings, Secrets and variables, Actions) and the workflow uses them: `ANDROID_KEYSTORE_BASE64` (the keystore file as base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. A different key cannot update an app installed with the old one. If signing fails, the workflow builds `Scriptwright-debug.apk` and says so.

## For developers

```
pnpm install
pnpm dev                                                             # in a browser
pnpm tsc --noEmit && pnpm eslint . && pnpm vitest run && pnpm build  # the gate
node tests/ui.mjs                                                    # drives the built app in Chromium
```
