// Local-first storage: everything lives in IndexedDB on the device (database scriptwright_v1).
// A save writes the new version and keeps the last three older ones, so a bad save can be undone.
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { Script } from '../model/ast';
import { tidyScript } from '../model/tidy';

export interface ScriptMeta { id: string; title: string; updatedAt: string; createdAt: string; words: number; scenes: number }
interface VersionRow { key: string; id: string; rev: number; savedAt: string; script: Script }

interface Schema extends DBSchema {
  scripts: { key: string; value: Script };
  meta: { key: string; value: ScriptMeta };
  versions: { key: string; value: VersionRow; indexes: { byScript: string } };
  settings: { key: string; value: { key: string; value: unknown } };
  // Made now so the layout of the database never has to change for the later phases.
  shows: { key: string; value: { id: string } };
  snapshots: { key: string; value: { id: string } };
  scratch: { key: string; value: { id: string } };
  sketches: { key: string; value: { id: string } };
  syncState: { key: string; value: { id: string } };
  conflicts: { key: string; value: { id: string } };
  outbox: { key: string; value: { id: string } };
}

export const DB_NAME = 'scriptwright_v1';
const KEEP_VERSIONS = 3;
let dbp: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbp ??= openDB<Schema>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('scripts', { keyPath: 'id' });
      d.createObjectStore('meta', { keyPath: 'id' });
      d.createObjectStore('versions', { keyPath: 'key' }).createIndex('byScript', 'id');
      d.createObjectStore('settings', { keyPath: 'key' });
      for (const s of ['shows', 'snapshots', 'scratch', 'sketches', 'syncState', 'conflicts', 'outbox'] as const) d.createObjectStore(s, { keyPath: 'id' });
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
  const tx = d.transaction(['scripts', 'meta', 'versions'], 'readwrite');
  await tx.objectStore('scripts').delete(id);
  await tx.objectStore('meta').delete(id);
  for (const k of await tx.objectStore('versions').index('byScript').getAllKeys(id)) await tx.objectStore('versions').delete(k);
  await tx.done;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await (await db()).get('settings', key);
  return row ? (row.value as T) : fallback;
}
export async function putSetting(key: string, value: unknown): Promise<void> {
  await (await db()).put('settings', { key, value });
}
