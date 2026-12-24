// Local-first storage: everything lives in IndexedDB on the device (database scriptwright_v1).
// A save writes the new version and keeps the last three older ones, so a bad save can be undone.
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase, IDBPTransaction } from 'idb';
import type { Script } from '../model/ast';
import { artIds, sketchIds } from '../model/planner';
import { bookWords, chapters, isBreak } from '../model/book';
import { isSpread } from '../model/formats';
import { isBarks } from '../model/game';
import { tidyScript } from '../model/tidy';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';
import type { Picture } from '../features/research';
import type { SyncState } from '../sync/engine';
import { stable } from '../sync/merge';
import { markLate } from '../sync/marks';
import type { Kept, Library } from '../sync/merge';
import { revived } from '../features/bin';
import type { Binned } from '../features/bin';

export interface ScriptMeta { id: string; title: string; updatedAt: string; createdAt: string; words: number; scenes: number; /** For the word it counts by: scenes or pages. */ format?: string; /** A game's row counted without its barks, a comic's with both pages of a spread. */ v?: 2 }
/** A named copy of a whole script, made on purpose. They stay on the device they were made on. */
export interface Snapshot {
  id: string; scriptId: string; name: string; at: string; script: Script;
  /** The drawings the script named then: each one's id, and the row that keeps it as it was. Left out in a snapshot from an older build. */
  ink?: Record<string, string>;
}
interface VersionRow { key: string; id: string; rev: number; savedAt: string; script: Script }

interface Schema extends DBSchema {
  scripts: { key: string; value: Script };
  meta: { key: string; value: ScriptMeta };
  versions: { key: string; value: VersionRow; indexes: { byScript: string } };
  settings: { key: string; value: { key: string; value: unknown } };
  // Made now so the layout of the database never has to change for the later phases.
  shows: { key: string; value: Show };
  snapshots: { key: string; value: Snapshot };
  scratch: { key: string; value: ScratchNote };
  sketches: { key: string; value: Sketch };
  syncState: { key: string; value: { id: string; state: SyncState } };
  conflicts: { key: string; value: Kept };
  outbox: { key: string; value: { id: string; at: string } };
  // Research pictures (version 2 of the database). On this device and in backup files only: never in sync.
  pictures: { key: string; value: Picture };
}

export const DB_NAME = 'scriptwright_v1';
const KEEP_VERSIONS = 3;
let dbp: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbp ??= openDB<Schema>(DB_NAME, 2, {
    upgrade(d, old) {
      if (old < 1) {
        d.createObjectStore('scripts', { keyPath: 'id' });
        d.createObjectStore('meta', { keyPath: 'id' });
        d.createObjectStore('versions', { keyPath: 'key' }).createIndex('byScript', 'id');
        d.createObjectStore('settings', { keyPath: 'key' });
        for (const s of ['shows', 'snapshots', 'scratch', 'sketches', 'syncState', 'conflicts', 'outbox'] as const) d.createObjectStore(s, { keyPath: 'id' });
      }
      // Version 2 only adds a store: everything that was there stays as it was.
      if (old < 2) d.createObjectStore('pictures', { keyPath: 'id' });
    },
  });
  return dbp;
}
// ---------- writes in flight ----------
// "Saved" on screen must mean "on the device": every write is counted from the moment it starts
// until its transaction has finished, and the screen says "saving…" while the count is above zero.
let writes = 0;
let writesChanged: (n: number) => void = () => {};
/** Tells the screen how many writes are still on their way to storage. */
export function onWrites(f: (n: number) => void): void { writesChanged = f; f(writes); }
export const writesPending = (): number => writes;
const idle: (() => void)[] = [];
function w<T>(p: Promise<T>): Promise<T> {
  writes++; writesChanged(writes);
  const done = () => { writes--; writesChanged(writes); if (!writes) for (const f of idle.splice(0)) f(); };
  p.then(done, done);
  return p;
}
/** Ends when every write that has started is on the device. */
export function settled(): Promise<void> {
  if (!writes) return Promise.resolve();
  return new Promise((r) => idle.push(r));
}

/** Tests start from an empty database. */
export async function closeDb(): Promise<void> { if (dbp) { (await dbp).close(); dbp = null; } }

export function metaOf(s: Script): ScriptMeta {
  let words = 0, scenes = 0;
  for (const b of s.blocks) {
    // A game's lists of barks are not places in the story: the map does not count them, and neither does this.
    if (b.type === 'scene' && !(s.format === 'game' && isBarks(b.text))) scenes += s.format === 'comic' && isSpread(b.text) ? 2 : 1;
    if (b.type !== 'note' && b.text.trim() && !(b.type === 'transition' && isBreak(b.text))) words += b.text.trim().split(/\s+/).length;
  }
  // A book is counted as everywhere else in it: the words of the text, and the chapters of the story (not a dedication).
  if (s.format === 'book') { words = bookWords(s.blocks); scenes = chapters(s.blocks).filter((c) => c.no > 0 || c.role.role === 'prologue' || c.role.role === 'epilogue').length; }
  return { id: s.id, title: s.title, updatedAt: s.updatedAt, createdAt: s.createdAt, words, scenes, ...(s.format ? { format: s.format } : {}), ...(s.format === 'game' || s.format === 'comic' ? { v: 2 as const } : {}) };
}

/**
 * Saves a script. The version it replaces is kept (the newest three). All in one transaction: all or
 * nothing. Answers the script as stored: with its marks (src/sync/marks.ts) brought up to date.
 */
export function saveScript(s: Script): Promise<Script> { return w(saveScriptNow(s)); }
/** `asIs`: a merged script, whose marks were settled by the merge. */
async function saveScriptNow(next: Script, asIs = false): Promise<Script> {
  const d = await db();
  const tx = d.transaction(['scripts', 'meta', 'versions'], 'readwrite');
  const old = await tx.objectStore('scripts').get(next.id), s = asIs ? next : markLate(old, next);
  if (old && old.rev !== s.rev) {
    const vs = tx.objectStore('versions');
    await vs.put({ key: `${old.id}:${String(old.rev).padStart(9, '0')}`, id: old.id, rev: old.rev, savedAt: old.updatedAt, script: old });
    const keys = await vs.index('byScript').getAllKeys(s.id);
    keys.sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_VERSIONS))) await vs.delete(k);
  }
  await tx.objectStore('scripts').put(s);
  await tx.objectStore('meta').put(metaOf(s));
  await tx.done;
  return s;
}

export async function loadScript(id: string): Promise<Script | null> {
  const raw = await (await db()).get('scripts', id);
  return raw ? tidyScript(raw) : null;
}

/** Scripts, the one written in most recently first. */
export async function listScripts(): Promise<ScriptMeta[]> {
  const all = await (await db()).getAll('meta');
  // A game script's row from an earlier build counted its barks as scenes, a comic's a spread as one page: it is counted once more.
  for (const [k, m] of all.entries()) if ((m.format === 'game' || m.format === 'comic') && m.v !== 2) {
    const s = await loadScript(m.id);
    if (s) { all[k] = metaOf(s); await w((async () => { await (await db()).put('meta', all[k]); })()); }
  }
  return all.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/** Older saved versions of a script, newest first. */
export async function listVersions(id: string): Promise<{ rev: number; savedAt: string; script: Script }[]> {
  const rows = await (await db()).getAllFromIndex('versions', 'byScript', id);
  return rows.sort((a, b) => b.rev - a.rev).map((r) => ({ rev: r.rev, savedAt: r.savedAt, script: tidyScript(r.script) }));
}

export async function deleteScript(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['scripts', 'meta', 'versions', 'snapshots', 'pictures', 'settings'], 'readwrite');
  for (const row of await tx.objectStore('snapshots').getAll()) if (row.scriptId === id) await tx.objectStore('snapshots').delete(row.id);
  await sweepInk(tx);
  // Its research pictures go with it (keys first: the pictures themselves are big).
  const pics = tx.objectStore('pictures');
  for (const key of await pics.getAllKeys()) if ((await pics.get(key))?.scriptId === id) await pics.delete(key);
  await tx.objectStore('scripts').delete(id);
  await tx.objectStore('meta').delete(id);
  for (const k of await tx.objectStore('versions').index('byScript').getAllKeys(id)) await tx.objectStore('versions').delete(k);
  await tx.done;
}

// ---------- the bin ----------
// A script deleted on this device waits 30 days as a row "bin:<id>" among the settings (so the
// layout of the database does not change). Its snapshots and research pictures wait with it.
const BIN = 'bin:';
const binRange = () => IDBKeyRange.bound(BIN, `${BIN}\uffff`);

/** Moves a script to the bin. Its kept saves go; its snapshots and pictures stay until it is deleted for good. */
export function binScript(id: string, at: string): Promise<boolean> {
  return w((async () => {
    const d = await db();
    const tx = d.transaction(['scripts', 'meta', 'versions', 'settings'], 'readwrite');
    const s = await tx.objectStore('scripts').get(id);
    if (s) await tx.objectStore('settings').put({ key: BIN + id, value: { id, at, script: s } satisfies Binned });
    await tx.objectStore('scripts').delete(id);
    await tx.objectStore('meta').delete(id);
    for (const k of await tx.objectStore('versions').index('byScript').getAllKeys(id)) await tx.objectStore('versions').delete(k);
    await tx.done;
    return !!s;
  })());
}
/** What is in the bin, the most recently deleted first. */
export async function listBin(): Promise<Binned[]> {
  const rows = await (await db()).getAll('settings', binRange());
  return rows.map((r) => r.value as Binned).filter((b) => !!b && typeof b.id === 'string' && !!b.script && Array.isArray(b.script.blocks))
    .map((b) => ({ ...b, script: tidyScript(b.script) })).sort((a, b) => (a.at < b.at ? 1 : -1));
}
/**
 * Puts a binned script back among the scripts, marked as changed now, and takes away the note that
 * it was deleted, so the next sync brings it back on the other device instead of deleting it again.
 * If a script with its id is here again already (it came back through sync because the other device
 * had gone on writing it), nothing is written over: the bin's copy comes back as a script of its own.
 */
export async function restoreBin(id: string, at: string, newId: string): Promise<{ how: 'back' | 'copy'; script: Script } | null> {
  const d = await db();
  const row = (await d.get('settings', BIN + id))?.value as Binned | undefined;
  if (!row?.script) return null;
  const s = tidyScript(row.script);
  const live = await d.get('scripts', id);
  let out: { how: 'back' | 'copy'; script: Script };
  if (live) {
    const title = `${s.title} (from the bin)`;
    // The copy gets research pictures of its own: the rows it named belong to the script living
    // under the old id, and would go with that one if it were ever deleted for good.
    const scenes: Script['scenes'] = {};
    const copies: Picture[] = [];
    let n = 0;
    for (const [sceneId, m] of Object.entries(s.scenes)) {
      if (!m.pics?.length) { scenes[sceneId] = m; continue; }
      const pics: NonNullable<typeof m.pics> = [];
      for (const p of m.pics) {
        const row = await d.get('pictures', p.id);
        // A picture that is no longer on this device stays named as it was (it shows as missing, as before).
        if (!row) { pics.push(p); continue; }
        const id = `${newId}-pic${++n}`;
        copies.push({ ...row, id, scriptId: newId });
        pics.push({ ...p, id });
      }
      scenes[sceneId] = { ...m, pics };
    }
    // So do the panels of its page planner: drawing in one script must not show in the other.
    let comic = s.comic;
    if (comic) {
      const to = new Map<string, string>(), panels = { ...comic.panels };
      for (const id of sketchIds(comic)) {
        const row = await d.get('sketches', id);
        if (!row) continue;
        const next = `${newId}-ink${to.size + 1}`;
        await putSketch({ ...row, id: next });
        to.set(id, next);
      }
      for (const [k, p] of Object.entries(panels)) if (p.sketchId && to.has(p.sketchId)) panels[k] = { ...p, sketchId: to.get(p.sketchId) };
      // And the pictures of its drawn pages.
      const pages = { ...comic.pages };
      for (const [k, p] of Object.entries(pages)) {
        const row = p.art && await d.get('pictures', p.art.id);
        if (!row) continue;
        const id = `${newId}-pic${++n}`;
        copies.push({ ...row, id, scriptId: newId });
        pages[k] = { ...p, art: { ...p.art!, id } };
      }
      comic = { ...comic, pages, panels };
    }
    // And the cover of a book.
    let book = s.book;
    const front = book?.cover && await d.get('pictures', book.cover);
    if (front) { const id = `${newId}-pic${n + 1}`; copies.push({ ...front, id, scriptId: newId }); book = { ...book, cover: id }; }
    out = { how: 'copy', script: { ...s, id: newId, title, titlePage: { ...s.titlePage, title }, scenes, ...(comic ? { comic } : {}), ...(book ? { book } : {}), rev: 1, createdAt: at, updatedAt: at } };
    await w((async () => { const tx = d.transaction('pictures', 'readwrite'); for (const c of copies) await tx.store.put(c); await tx.done; })());
    await saveScript(out.script);
  } else {
    out = { how: 'back', script: revived(s, at) };
    await saveScript(out.script);
    await unmarkDeleted(id);
  }
  await w(d.delete('settings', BIN + id));
  return out;
}
/** Removes a script from the bin for good, with the snapshots and pictures that were waiting with it. */
export function purgeBin(id: string): Promise<void> {
  return w((async () => {
    const d = await db();
    const live = await d.get('scripts', id);
    const tx = d.transaction(['settings', 'snapshots', 'pictures'], 'readwrite');
    await tx.objectStore('settings').delete(BIN + id);
    // Not if a script with this id is living here again: then they are its own.
    if (!live) {
      for (const row of await tx.objectStore('snapshots').getAll()) if (row.scriptId === id) await tx.objectStore('snapshots').delete(row.id);
      await sweepInk(tx);
      const pics = tx.objectStore('pictures');
      for (const key of await pics.getAllKeys()) if ((await pics.get(key))?.scriptId === id) await pics.delete(key);
    }
    await tx.done;
  })());
}

// ---------- snapshots ----------
export const MAX_SNAPSHOTS = 40;
/** A script's snapshots, the newest first. */
export async function listSnapshots(scriptId: string): Promise<Snapshot[]> {
  const all = await (await db()).getAll('snapshots');
  return all.filter((r) => r.scriptId === scriptId).map((r) => ({ ...r, script: tidyScript(r.script) })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));
}
// Drawings are kept apart from the script and changed in place, so a snapshot needs them as they
// were. Each state of a drawing is held once, as a row "snapink:<drawing>:<rev>:<when>" among the
// settings (like the bin, so the layout of the database does not change), however many snapshots
// name it: a snapshot costs only what was drawn since the one before. A row goes with the last
// snapshot that names it.
const INK = 'snapink:';
const inkRange = () => IDBKeyRange.bound(INK, `${INK}\uffff`);
const inkKey = (s: Sketch) => `${INK}${s.id}:${s.rev}:${s.updatedAt}`;
type InkTx = IDBPTransaction<Schema, ('snapshots' | 'settings' | 'scripts' | 'meta' | 'versions' | 'pictures')[], 'readwrite'>;
async function sweepInk(tx: InkTx): Promise<void> {
  const keys = await tx.objectStore('settings').getAllKeys(inkRange());
  if (!keys.length) return;
  const used = new Set((await tx.objectStore('snapshots').getAll()).flatMap((r) => Object.values(r.ink ?? {})));
  for (const k of keys) if (!used.has(k)) await tx.objectStore('settings').delete(k);
}
/** Keeps a snapshot with its drawings, all or nothing. A script holds 40 at most: the oldest goes when a 41st is made. */
export function putSnapshot(s: Snapshot, drawings?: Iterable<Sketch>): Promise<void> {
  return w((async () => {
    const tx = (await db()).transaction(['snapshots', 'settings'], 'readwrite'), snaps = tx.objectStore('snapshots'), rows = tx.objectStore('settings');
    const ink: Record<string, string> = {};
    for (const k of drawings ?? []) {
      const key = ink[k.id] = inkKey(k);
      if ((await rows.getKey(key)) === undefined) await rows.put({ key, value: k });
    }
    await snaps.put(drawings ? { ...s, ink } : s);
    const mine = (await snaps.getAll()).filter((r) => r.scriptId === s.scriptId).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));
    for (const old of mine.slice(MAX_SNAPSHOTS)) await snaps.delete(old.id);
    if (mine.length > MAX_SNAPSHOTS) await sweepInk(tx as unknown as InkTx);
    await tx.done;
  })());
}
/** The drawings of a snapshot, as they were when it was made. */
export async function snapshotInk(ink: Readonly<Record<string, string>>): Promise<Map<string, Sketch>> {
  const d = await db(), out = new Map<string, Sketch>();
  for (const [id, key] of Object.entries(ink)) { const row = await d.get('settings', key); if (row) out.set(id, row.value as Sketch); }
  return out;
}
export async function deleteSnapshot(id: string): Promise<void> {
  const tx = (await db()).transaction(['snapshots', 'settings'], 'readwrite');
  await tx.objectStore('snapshots').delete(id);
  await sweepInk(tx as unknown as InkTx);
  await tx.done;
}

// ---------- sync ----------
const GONE = 'deletedScripts';
/** Scripts deleted on purpose (id → when), so a sync deletes them on the other device too instead of bringing them back. */
export async function markDeleted(id: string, at: string): Promise<void> {
  await putSetting(GONE, { ...(await getSetting<Record<string, string>>(GONE, {})), [id]: at });
}

export async function unmarkDeleted(id: string): Promise<void> {
  const gone = { ...(await getSetting<Record<string, string>>(GONE, {})) };
  delete gone[id];
  await putSetting(GONE, gone);
}
export async function putKept(k: Kept): Promise<void> { await (await db()).put('conflicts', k); }

/** Everything on this device, as the sync and the backup see it (gravestones included). */
export async function readLibrary(): Promise<Library> {
  const d = await db();
  const [scripts, shows, scratch, sketches] = await Promise.all([d.getAll('scripts'), d.getAll('shows'), d.getAll('scratch'), d.getAll('sketches')]);
  return { scripts: scripts.map(tidyScript), shows, scratch, sketches, deleted: await getSetting<Record<string, string>>(GONE, {}) };
}

/**
 * Makes a merged library this device's own: writes what differs from `before`, removes scripts the
 * merge removed, and stores the kept copies. A script that changes goes through saveScript, so the
 * version it replaces stays among the last three.
 */
export async function applyLibrary(merged: Library, kept: readonly Kept[], before: Library): Promise<void> {
  const d = await db();
  for (const k of kept) await d.put('conflicts', k);
  const old = new Map(before.scripts.map((s) => [s.id, s]));
  for (const s of merged.scripts) {
    const was = old.get(s.id);
    if (!was || stable(was) !== stable(s)) await w(saveScriptNow(s, true));
    old.delete(s.id);
  }
  // A script the merge removed (it was deleted on the other device) waits in this device's bin too.
  const at = new Date().toISOString();
  for (const id of old.keys()) await binScript(id, at);
  const rows = async <T extends { id: string }>(store: 'shows' | 'scratch' | 'sketches', now: readonly T[], then: readonly T[]) => {
    const had = new Map(then.map((r) => [r.id, r]));
    for (const r of now) if (!had.has(r.id) || stable(had.get(r.id)) !== stable(r)) await d.put(store, r as never);
  };
  await rows('shows', merged.shows, before.shows);
  await rows('scratch', merged.scratch, before.scratch);
  await rows('sketches', merged.sketches, before.sketches);
  await putSetting(GONE, merged.deleted);
}

/** Versions that lost a merge, the newest first. */
export async function listKept(): Promise<Kept[]> {
  return (await (await db()).getAll('conflicts')).sort((a, b) => (a.id < b.id ? 1 : -1));
}
export async function deleteKept(id: string): Promise<void> { await (await db()).delete('conflicts', id); }

export async function getSyncState(): Promise<SyncState | null> {
  const state = (await (await db()).get('syncState', 'github'))?.state ?? null;
  // The library as it stood after the last sync may have been stored by an older build: give it today's fields.
  return state ? { ...state, base: { ...state.base, scripts: state.base.scripts.map(tidyScript) } } : null;
}
export async function putSyncState(state: SyncState | null): Promise<void> {
  const d = await db();
  if (state) await d.put('syncState', { id: 'github', state }); else await d.delete('syncState', 'github');
}
/** A sync that could not reach GitHub waits here until the app is next opened with a connection. */
export async function syncWaiting(): Promise<boolean> { return !!(await (await db()).get('outbox', 'sync')); }
export async function setSyncWaiting(at: string | null): Promise<void> {
  const d = await db();
  if (at) await d.put('outbox', { id: 'sync', at }); else await d.delete('outbox', 'sync');
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await (await db()).get('settings', key);
  return row ? (row.value as T) : fallback;
}
export function putSetting(key: string, value: unknown): Promise<void> {
  return w((async () => { await (await db()).put('settings', { key, value }); })());
}

// ---------- series, scratchpad, sketches ----------
// A deleted one stays as a small gravestone (deleted: true) so the delete can sync later; lists leave them out.
const alive = <T extends { deleted?: boolean }>(rows: T[]): T[] => rows.filter((r) => !r.deleted);

export async function listShows(): Promise<Show[]> {
  return alive(await (await db()).getAll('shows')).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}
export function putShow(s: Show): Promise<void> { return w((async () => { await (await db()).put('shows', s); })()); }

/** Scratchpad notes, the newest first. */
export async function listScratch(): Promise<ScratchNote[]> {
  return alive(await (await db()).getAll('scratch')).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
export function putScratch(n: ScratchNote): Promise<void> { return w((async () => { await (await db()).put('scratch', n); })()); }

export async function getSketch(id: string): Promise<Sketch | null> {
  const s = await (await db()).get('sketches', id);
  return s && !s.deleted ? s : null;
}
export async function getSketches(ids: readonly string[]): Promise<Map<string, Sketch>> {
  const d = await db();
  const out = new Map<string, Sketch>();
  for (const id of new Set(ids)) { const s = await d.get('sketches', id); if (s && !s.deleted) out.set(id, s); }
  return out;
}
/** The rows as they are stored, gravestones too. */
export async function getSketchRows(ids: readonly string[]): Promise<Map<string, Sketch>> {
  const d = await db(), out = new Map<string, Sketch>();
  for (const id of new Set(ids)) { const s = await d.get('sketches', id); if (s) out.set(id, s); }
  return out;
}
/** A writer's drawing goes through `keepSketch` in src/ui/actions.ts, which tries again when this fails. */
export function putSketch(s: Sketch): Promise<void> { return w((async () => { await (await db()).put('sketches', s); })()); }

// ---------- research pictures ----------
// Kept on this device and in backup files; a script holds only their ids. Deleted outright: there is no sync to tell.
export async function putPicture(p: Picture): Promise<void> { await w(db().then((d) => d.put('pictures', p))); }
export async function getPictures(ids: readonly string[]): Promise<Map<string, Picture>> {
  const d = await db();
  const out = new Map<string, Picture>();
  for (const id of new Set(ids)) { const p = await d.get('pictures', id); if (p) out.set(id, p); }
  return out;
}
export async function deletePicture(id: string): Promise<void> { await (await db()).delete('pictures', id); }
/** The pictures of comic pages, and the covers of books, that were taken off or replaced: kept until the app is next opened, so that Undo can bring them back. */
const DROPPED = 'artDropped';
export async function dropArt(ids: readonly string[]): Promise<void> {
  if (ids.length) await putSetting(DROPPED, [...new Set([...await getSetting<string[]>(DROPPED, []), ...ids])]);
}
/** At the start, before there is anything to undo: throws away the ones no script names any more. */
export async function sweepArt(): Promise<void> {
  const ids = await getSetting<string[]>(DROPPED, []);
  if (!ids.length) return;
  // Named by a script, by a snapshot of one, or by one that waits in the bin.
  const d = await db(), named = (x: unknown): string[] => { const s = x as Pick<Script, 'comic' | 'book'> & { script?: Pick<Script, 'comic' | 'book'> }; return [...artIds(s.comic), ...artIds(s.script?.comic), ...[s.book?.cover, s.script?.book?.cover].filter((c): c is string => !!c)]; };
  const used = new Set([...await d.getAll('scripts'), ...await d.getAll('snapshots'), ...(await listBin())].flatMap(named));
  // The last saves and the kept copies go by themselves in time: what only they name is looked at again at the next start.
  const older = JSON.stringify([await d.getAll('versions'), await d.getAll('conflicts')]), wait = ids.filter((id) => !used.has(id) && older.includes(id));
  for (const id of ids) if (!used.has(id) && !wait.includes(id)) await d.delete('pictures', id);
  await putSetting(DROPPED, wait);
}
/** Every picture on this device, for a backup file. */
export async function listPictures(): Promise<Picture[]> { return (await db()).getAll('pictures'); }
