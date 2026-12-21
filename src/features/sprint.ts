// A writing sprint: write against a clock for a set number of minutes, then see how many words
// came. Pure; src/ui/kit.ts keeps the clock and the history (on this device only).

export interface SprintRun { at: string; minutes: number; words: number; /** Stopped by hand before the time was up. */ early?: boolean; /** How long it really ran, in seconds, when stopped early. */ ran?: number }
export const SPRINT_MINUTES: readonly number[] = [5, 10, 15, 25, 45];
export const MAX_SPRINTS = 30;

/** Seconds still to go (never below zero). */
export function secondsLeft(startedAt: number, minutes: number, nowMs: number): number {
  return Math.max(0, Math.ceil((startedAt + minutes * 60000 - nowMs) / 1000));
}
/** 754 → "12:34". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** Minutes typed by hand: a whole number from 1 to 180. */
export function tidyMinutes(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(1, Math.min(180, n)) : 15;
}
/** Adds a finished sprint, the newest first; thirty are kept. */
export function addSprint(list: readonly SprintRun[], run: SprintRun): SprintRun[] {
  return [run, ...list].slice(0, MAX_SPRINTS);
}
export function tidySprints(raw: unknown): SprintRun[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is SprintRun => !!r && typeof r === 'object' && typeof (r as SprintRun).at === 'string' && Number.isFinite((r as SprintRun).minutes) && Number.isFinite((r as SprintRun).words)).slice(0, MAX_SPRINTS);
}
/** Words a minute over the time it really ran. */
export function pace(run: SprintRun): number {
  const min = run.early && run.ran ? run.ran / 60 : run.minutes;
  return min > 0 ? Math.round(run.words / min) : 0;
}
/** What is said when a sprint ends. */
export function sprintSaid(run: SprintRun): string {
  const w = `${run.words} ${run.words === 1 ? 'word' : 'words'}`;
  if (run.early) return `Sprint stopped: ${w}.`;
  return run.words > 0 ? `Sprint over: ${w} in ${run.minutes} ${run.minutes === 1 ? 'minute' : 'minutes'}.` : run.words < 0 ? `Sprint over. You cut more than you wrote: ${w}.` : 'Sprint over. No new words this time.';
}
