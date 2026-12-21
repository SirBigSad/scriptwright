// Automatic backups: when one is due, what its file is called, and which old ones go. Pure.
// src/ui/kit.ts does the writing, into the folder the device gives the app (platform().backups).

/** How many automatic backup files are kept; the oldest goes when an eleventh is written. */
export const AUTO_KEEP = 10;
const HEAD = 'Scriptwright auto ';
const TAIL = '.scriptwright-backup.json';
const two = (n: number) => String(n).padStart(2, '0');

/** "Scriptwright auto 2026-12-21 0931.scriptwright-backup.json": the names sort by time. */
export function autoName(d: Date): string {
  return `${HEAD}${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}${TAIL}`;
}
/** Only files the app named itself are ever listed or removed: nothing else in the folder is touched. */
export const isAutoName = (name: string): boolean => /^Scriptwright auto \d{4}-\d\d-\d\d \d{4}\.scriptwright-backup\.json$/.test(name);
/** The day and time in a file's name, for showing ("2026-12-21 09:31"), or '' for another file. */
export function whenOf(name: string): string {
  const m = /^Scriptwright auto (\d{4}-\d\d-\d\d) (\d\d)(\d\d)\./.exec(name);
  return m ? `${m[1]} ${m[2]}:${m[3]}` : '';
}

/**
 * A short mark of everything a backup would hold: how many things there are and when the newest
 * changed. Two libraries with the same mark need no second backup.
 */
export function libraryMark(lib: { scripts: readonly { updatedAt: string }[]; shows: readonly { updatedAt: string }[]; scratch: readonly { updatedAt: string }[]; sketches: readonly { updatedAt: string }[]; deleted: Record<string, string> }): string {
  let newest = '', n = 0;
  for (const rows of [lib.scripts, lib.shows, lib.scratch, lib.sketches]) for (const r of rows) { n++; if (r.updatedAt > newest) newest = r.updatedAt; }
  return `${n}|${Object.keys(lib.deleted).length}|${newest}`;
}

const GAP = 20 * 3600 * 1000;
/** Due when it is switched on, something changed since the last one, and the last one is most of a day old. */
export function autoDue(o: { on: boolean; lastAt: string | null; lastMark: string | null; mark: string }, nowMs: number): boolean {
  if (!o.on || o.mark === o.lastMark) return false;
  const last = o.lastAt ? Date.parse(o.lastAt) || 0 : 0;
  return nowMs - last >= GAP;
}

/** The automatic backups in a folder, the newest first. */
export function autoFiles<T extends { name: string }>(files: readonly T[]): T[] {
  return files.filter((f) => isAutoName(f.name)).sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
}
/**
 * The names to remove so that only the newest `keep` stay. `spare` is the file just written: it is
 * never removed, even when its name sorts as the oldest (the device's clock was set back).
 */
export function toPrune(files: readonly { name: string }[], keep = AUTO_KEEP, spare?: string): string[] {
  const mine = autoFiles(files);
  // The spared file takes one of the places, wherever its name falls.
  const others = spare === undefined ? mine : mine.filter((f) => f.name !== spare);
  const room = Math.max(0, keep) - (others.length === mine.length ? 0 : 1);
  return others.slice(Math.max(0, room)).map((f) => f.name);
}

/**
 * The password an automatic backup is locked with. `noted` is the plain yes-or-no kept among the
 * settings when a password is set; `stored` is what the secure storage gave back (null when it gave
 * nothing, or could not be read). A password that was set but did not come back means no backup may
 * be written: a plain file in its place could be read by anybody.
 */
export function backupPassword(o: { noted: boolean; stored: string | null }): { write: true; password: string | undefined } | { write: false } {
  if (o.stored) return { write: true, password: o.stored };
  return o.noted ? { write: false } : { write: true, password: undefined };
}

/** The folder as this file needs it (the device's own is in src/platform). */
export interface AutoFolder {
  list(): Promise<{ name: string }[]>;
  write(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
}
/**
 * Writes one automatic backup and removes the oldest ones beyond the ten kept. The new file is
 * written first; old ones only go once it is there. A file that will not go away is left: it is
 * tried again next time.
 */
export async function writeAuto(folder: AutoFolder, text: string, at: Date, keep = AUTO_KEEP): Promise<{ name: string; removed: string[] }> {
  const name = autoName(at);
  await folder.write(name, text);
  const removed: string[] = [];
  const files = await folder.list();
  // Only if the new file is really there is anything removed.
  if (files.some((f) => f.name === name)) {
    for (const old of toPrune(files, keep, name)) {
      try { await folder.remove(old); removed.push(old); } catch { /* next time */ }
    }
  }
  return { name, removed };
}
