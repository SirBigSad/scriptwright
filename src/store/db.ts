// Local-first storage: everything lives in IndexedDB on the device (database scriptwright_v1).
// A save writes the new version and keeps the last three older ones, so a bad save can be undone.
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { Script } from '../model/ast';
import { tidyScript } from '../model/tidy';
import type { ScratchNote, Show } from '../features/shows';
import type { Sketch } from '../spen/ink';
import type { Picture } from '../features/research';
import type { SyncState } from '../sync/engine';
import { stable } from '../sync/merge';
import type { Kept, Library } from '../sync/merge';

export interface ScriptMeta { id: string; title: string; updatedAt: string; createdAt: string; words: number; scenes: number }
/** A named copy of a whole script, made on purpose. They stay on the device they were made on. */
export interface Snapshot { id: string; scriptId: string; name: string; at: string; script: Script }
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
/** Tests start from an empty database. */
export async function closeDb(): Promise<void> { if (dbp) { (await dbp).close(); dbp = null; } }

export function metaOf(s: Script): ScriptMeta {
  let words = 0, scenes = 0;
  for (const b of s.blocks) {
    if (b.type === 'scene') scenes++;
    if (b.type !== 'note' && b.text.trim()) words += b.text.trim().split(/\s+/).length;
  }
  return { id: s.id, title: s.title, updatedAt: s.updatedAt, createdAt: s.createdAt, words, scenes };
}

/** Saves a script. The version it replaces is kept (the newest three). All in one transaction: all or nothing. */
export async function saveScript(s: Script): Promise<void> {
  const d = await db();
  const tx = d.transaction(['scripts', 'meta', 'versions'], 'readwrite');
  const old = await tx.objectStore('scripts').get(s.id);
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
}

export async function loadScript(id: string): Promise<Script | null> {
  const raw = await (await db()).get('scripts', id);
  return raw ? tidyScript(raw) : null;
}

/** Scripts, the one written in most recently first. */
export async function listScripts(): Promise<ScriptMeta[]> {
  const all = await (await db()).getAll('meta');
  return all.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/** Older saved versions of a script, newest first. */
export async function listVersions(id: string): Promise<{ rev: number; savedAt: string; script: Script }[]> {
  const rows = await (await db()).getAllFromIndex('versions', 'byScript', id);
  return rows.sort((a, b) => b.rev - a.rev).map((r) => ({ rev: r.rev, savedAt: r.savedAt, script: tidyScript(r.script) }));
}

export async function deleteScript(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['scripts', 'meta', 'versions', 'snapshots', 'pictures'], 'readwrite');
  for (const row of await tx.objectStore('snapshots').getAll()) if (row.scriptId === id) await tx.objectStore('snapshots').delete(row.id);
  // Its research pictures go with it (keys first: the pictures themselves are big).
  const pics = tx.objectStore('pictures');
  for (const key of await pics.getAllKeys()) if ((await pics.get(key))?.scriptId === id) await pics.delete(key);
  await tx.objectStore('scripts').delete(id);
  await tx.objectStore('meta').delete(id);
  for (const k of await tx.objectStore('versions').index('byScript').getAllKeys(id)) await tx.objectStore('versions').delete(k);
  await tx.done;
}

// ---------- snapshots ----------
export const MAX_SNAPSHOTS = 40;
/** A script's snapshots, the newest first. */
export async function listSnapshots(scriptId: string): Promise<Snapshot[]> {
  const all = await (await db()).getAll('snapshots');
  return all.filter((r) => r.scriptId === scriptId).map((r) => ({ ...r, script: tidyScript(r.script) })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));
}
/** Keeps a snapshot. A script holds 40 at most: the oldest goes when a 41st is made. */
export async function putSnapshot(s: Snapshot): Promise<void> {
  const d = await db();
  await d.put('snapshots', s);
  for (const old of (await listSnapshots(s.scriptId)).slice(MAX_SNAPSHOTS)) await d.delete('snapshots', old.id);
}
export async function deleteSnapshot(id: string): Promise<void> { await (await db()).delete('snapshots', id); }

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
    if (!was || stable(was) !== stable(s)) await saveScript(s);
    old.delete(s.id);
  }
  for (const id of old.keys()) await deleteScript(id);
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
export async function putSetting(key: string, value: unknown): Promise<void> {
  await (await db()).put('settings', { key, value });
}

// ---------- series, scratchpad, sketches ----------
// A deleted one stays as a small gravestone (deleted: true) so the delete can sync later; lists leave them out.
const alive = <T extends { deleted?: boolean }>(rows: T[]): T[] => rows.filter((r) => !r.deleted);

export async function listShows(): Promise<Show[]> {
  return alive(await (await db()).getAll('shows')).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}
export async function putShow(s: Show): Promise<void> { await (await db()).put('shows', s); }

/** Scratchpad notes, the newest first. */
export async function listScratch(): Promise<ScratchNote[]> {
  return alive(await (await db()).getAll('scratch')).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
export async function putScratch(n: ScratchNote): Promise<void> { await (await db()).put('scratch', n); }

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
export async function putSketch(s: Sketch): Promise<void> { await (await db()).put('sketches', s); }

// ---------- research pictures ----------
// Kept on this device and in backup files; a script holds only their ids. Deleted outright: there is no sync to tell.
export async function putPicture(p: Picture): Promise<void> { await (await db()).put('pictures', p); }
export async function getPictures(ids: readonly string[]): Promise<Map<string, Picture>> {
  const d = await db();
  const out = new Map<string, Picture>();
  for (const id of new Set(ids)) { const p = await d.get('pictures', id); if (p) out.set(id, p); }
  return out;
}
export async function deletePicture(id: string): Promise<void> { await (await db()).delete('pictures', id); }
/** Every picture on this device, for a backup file. */
export async function listPictures(): Promise<Picture[]> { return (await db()).getAll('pictures'); }
