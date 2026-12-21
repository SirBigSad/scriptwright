// One press of Sync: read the repo, merge it with this device's library, keep the merged library
// here, and write what changed there as one commit. If the other device committed in between, do
// it again (three tries). Storage is handed in, so this runs the same in the app and in tests.
import { tidyLibrary } from './backup';
import { blobSha, HubError } from './github';
import type { Hub } from './github';
import { emptyLibrary, mergeLibrary, stable } from './merge';
import type { Kept, Library } from './merge';

/** What this device remembers of the last sync with one repo. */
export interface SyncState {
  /** `owner/repo`: a memory of another repo is no use. */
  repo: string;
  head: string;
  /** Every file of ours in the repo at that commit: path → git id. */
  shas: Record<string, string>;
  /** The library both sides had then. */
  base: Library;
  at: string;
}

export interface SyncDeps {
  hub: Hub;
  repo: string;
  /** This device's name in labels and commit messages. */
  device: string;
  now: () => string;
  local: () => Promise<Library>;
  /** Makes the merged library this device's own and stores the kept copies. */
  apply: (merged: Library, kept: Kept[], before: Library) => Promise<void>;
  state: () => Promise<SyncState | null>;
  setState: (s: SyncState) => Promise<void>;
}
export interface SyncResult { pulled: number; pushed: number; kept: number; tries: number }

const MANIFEST = 'manifest.json';
const ours = (path: string): boolean => path === MANIFEST || path === 'scratch.json' || /^(scripts|shows|sketches)\/[^/]+\.json$/.test(path);
const text = (v: unknown): string => `${stable(v)}\n`;

/** The library as files of the sync repo. */
export function toFiles(lib: Library): Record<string, string> {
  const out: Record<string, string> = { [MANIFEST]: text({ app: 'scriptwright', v: 1, deleted: lib.deleted }) };
  for (const x of lib.scripts) out[`scripts/${x.id}.json`] = text(x);
  for (const x of lib.shows) out[`shows/${x.id}.json`] = text(x);
  for (const x of lib.sketches) out[`sketches/${x.id}.json`] = text(x);
  out['scratch.json'] = text([...lib.scratch].sort((a, b) => (a.id < b.id ? -1 : 1)));
  return out;
}
/** Files of the sync repo as a library. A file that cannot be read is left out, never guessed at. */
export function fromFiles(files: Record<string, string>): Library {
  const raw: Record<string, unknown> = { scripts: [], shows: [], sketches: [], scratch: [], deleted: {} };
  for (const [path, body] of Object.entries(files)) {
    let j: unknown;
    try { j = JSON.parse(body); } catch { continue; }
    if (path === MANIFEST) raw.deleted = (j as { deleted?: unknown })?.deleted ?? {};
    else if (path === 'scratch.json') raw.scratch = j;
    else (raw[path.split('/')[0]] as unknown[]).push(j);
  }
  return tidyLibrary(raw);
}

export async function syncOnce(d: SyncDeps): Promise<SyncResult> {
  await d.hub.open();
  let pulled = 0, keptCount = 0;
  for (let tries = 1; ; tries++) {
    const snap = await d.hub.snapshot();
    const remembered = await d.state();
    // What was remembered only counts for this repo, while it still holds our files and still has
    // the commit of the last sync. Otherwise (a repo emptied, or deleted and made again) nothing
    // may be read as "deleted over there": everything on both sides is kept.
    const known = !!remembered && remembered.repo === d.repo && !!snap.files[MANIFEST]
      && (remembered.head === snap.head || (!!remembered.head && await d.hub.has(remembered.head)));
    const state = known ? remembered : null;
    const baseFiles = state ? toFiles(state.base) : {};
    const remoteFiles: Record<string, string> = {};
    for (const [path, sha] of Object.entries(snap.files)) {
      if (!ours(path)) continue;
      if (state && state.shas[path] === sha && baseFiles[path] !== undefined) remoteFiles[path] = baseFiles[path];
      else {
        remoteFiles[path] = await d.hub.read(sha); pulled++;
        // A file that cannot be read is never taken to mean "deleted": the sync stops instead.
        try { JSON.parse(remoteFiles[path]); } catch { throw new HubError('damaged'); }
      }
    }
    const remote = snap.files[MANIFEST] ? fromFiles(remoteFiles) : emptyLibrary();
    const before = await d.local();
    const { library: merged, kept } = mergeLibrary(state ? state.base : null, before, remote, { at: d.now(), mine: d.device, theirs: snap.device && snap.device !== d.device ? snap.device : 'the other device' });
    // Here first: whatever happens to the upload, this device has everything, and nothing is lost.
    await d.apply(merged, kept, before);
    keptCount += kept.length;

    const want = toFiles(merged);
    const write: Record<string, string> = {};
    const shas: Record<string, string> = {};
    for (const [path, body] of Object.entries(want)) {
      shas[path] = await blobSha(body);
      if (snap.files[path] !== shas[path]) write[path] = body;
    }
    const remove = Object.keys(snap.files).filter((p) => ours(p) && !(p in want));
    let head = snap.head ?? '';
    if (Object.keys(write).length || remove.length || !snap.head) {
      try { head = await d.hub.commit(snap, write, remove, `Scriptwright sync from ${d.device}`); }
      catch (e) {
        if (e instanceof HubError && e.problem === 'moved' && tries < 3) continue;
        throw e;
      }
    }
    await d.setState({ repo: d.repo, head, shas, base: merged, at: d.now() });
    return { pulled, pushed: Object.keys(write).length + remove.length, kept: keptCount, tries };
  }
}
