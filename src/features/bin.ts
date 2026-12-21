// The bin: a deleted script waits here for 30 days, on this device, and can be put back. Pure.
// The rows are kept by src/store/db.ts; src/ui/kit.ts holds the actions.
//
// How it sits with sync. Deleting leaves a note (`deletedScripts`) so the delete reaches the other
// device, exactly as before. Putting back gives the script a new `rev` and time and takes the note
// away. The merge only reads a missing script as "deleted" when the copy it still sees is exactly
// the one both devices had after their last sync; a script that was put back is never that (it is
// either unknown to the last sync, or newer), so it comes back on the other device instead of
// being deleted again. A delete never beats an edit, and putting back counts as an edit.
import type { Script } from '../model/ast';
import type { Library } from '../sync/merge';

export const BIN_DAYS = 30;
const DAY = 86400000;

export interface Binned { id: string; at: string; script: Script }

/** Whole days until a binned script is removed for good (0 on its last day). */
export function daysLeft(at: string, nowMs: number): number {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, BIN_DAYS - Math.floor((nowMs - t) / DAY));
}
/** The ids whose 30 days are over. A row with a date that cannot be read is kept, not removed. */
export function expired(rows: readonly { id: string; at: string }[], nowMs: number): string[] {
  return rows.filter((r) => { const t = Date.parse(r.at); return Number.isFinite(t) && nowMs - t >= BIN_DAYS * DAY; }).map((r) => r.id);
}
/** The script as it goes back into the library: the same lines, marked as changed now. */
export function revived(s: Script, at: string): Script {
  return { ...s, rev: s.rev + 1, updatedAt: at };
}
/** A library with a binned script put back (what the store does, as one pure step for the tests). */
export function putBack(lib: Library, s: Script, at: string): Library {
  const deleted = { ...lib.deleted };
  delete deleted[s.id];
  return { ...lib, scripts: [...lib.scripts.filter((x) => x.id !== s.id), revived(s, at)], deleted };
}
/** A library with a script deleted on purpose. */
export function binned(lib: Library, id: string, at: string): Library {
  return { ...lib, scripts: lib.scripts.filter((x) => x.id !== id), deleted: { ...lib.deleted, [id]: at } };
}
