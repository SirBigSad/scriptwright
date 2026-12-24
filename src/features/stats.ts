// Writing goals: how many words were written each day, a daily target, and the streak. Pure.
import type { Block } from '../model/ast';
import { isBreak } from '../model/book';

/** Words written per day (the writer's own calendar day, YYYY-MM-DD). Cutting can take a day below zero. */
export type Days = Record<string, number>;

export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Words a reader would see: notes to self are not counted. */
export function wordCount(blocks: readonly Block[]): number {
  let n = 0;
  for (const b of blocks) if (b.type !== 'note' && b.type !== 'pageBreak' && b.text.trim() && !(b.type === 'transition' && isBreak(b.text))) n += b.text.trim().split(/\s+/).length;
  return n;
}
/** Adds a change in the word count to a day. Only the last 400 days are kept. */
export function addWords(days: Days, day: string, delta: number): Days {
  if (!delta) return days;
  const out: Days = { ...days, [day]: (days[day] ?? 0) + delta };
  const keys = Object.keys(out).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete out[k];
  return out;
}
const back = (day: string, n: number): string => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y, m - 1, d - n)); };

/**
 * Days in a row that met the goal (with no goal: days with any words), ending today, or
 * yesterday when today's writing has not got there yet.
 */
export function streak(days: Days, today: string, goal: number): number {
  const met = (day: string) => (days[day] ?? 0) >= Math.max(1, goal);
  let n = 0;
  for (let k = met(today) ? 0 : 1; met(back(today, k)); k++) n++;
  return n;
}
/** The last n days, oldest first, for the little chart. */
export function lastDays(days: Days, today: string, n: number): { day: string; words: number }[] {
  return Array.from({ length: n }, (_, k) => { const day = back(today, n - 1 - k); return { day, words: Math.max(0, days[day] ?? 0) }; });
}

/**
 * Whether to say "it has been a while since a backup": nothing has left this device (no backup
 * file, no sync) for 14 days, and the reminder has not spoken in the last 7.
 */
export function backupDue(s: { lastBackup: string | null; lastSync: string | null; since: string | null; backupAsked: string | null }, nowMs: number): number | null {
  const DAY = 86400000;
  const t = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);
  const safeAt = Math.max(t(s.lastBackup), t(s.lastSync), t(s.since));
  if (!safeAt) return null;
  const days = Math.floor((nowMs - safeAt) / DAY);
  return days >= 14 && nowMs - t(s.backupAsked) >= 7 * DAY ? days : null;
}
