// The crash diary: what went wrong, when, and the last buttons pressed before it. It never holds
// anything written in a script. Pure; src/ui/more.ts does the listening and the storing.

export interface Problem {
  /** The same problem again only counts up. */
  key: string;
  what: string;
  stack: string;
  first: string;
  at: string;
  n: number;
  build: string;
  /** The last buttons pressed before it, oldest first, by their names in the code. */
  taps: string[];
}
export const MAX_PROBLEMS = 30;
export const MAX_TAPS = 15;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);
/** A stack with the addresses shortened to file names, at most eight lines. */
export function tidyStack(stack: string): string {
  return stack.split('\n').slice(0, 8).map((l) => clip(l.trim().replace(/(?:https?|tauri|capacitor|file):\/\/[^\s)]*\//g, ''), 160)).join('\n');
}

/** Adds a problem to the diary: the newest first, the same one counted, thirty at most. */
export function note(list: readonly Problem[], p: { what: string; stack?: string; at: string; build: string; taps: readonly string[] }): Problem[] {
  const what = clip(p.what.replace(/\s+/g, ' ').trim() || 'Unknown problem', 300);
  const stack = tidyStack(p.stack ?? '');
  const key = what + '|' + (stack.split('\n')[1] ?? '');
  const old = list.find((x) => x.key === key);
  const next: Problem = old ? { ...old, at: p.at, n: old.n + 1, build: p.build, taps: p.taps.slice(-MAX_TAPS) } : { key, what, stack, first: p.at, at: p.at, n: 1, build: p.build, taps: p.taps.slice(-MAX_TAPS) };
  return [next, ...list.filter((x) => x.key !== key)].slice(0, MAX_PROBLEMS);
}

/** The diary as text to send. */
export function diaryText(list: readonly Problem[], about: { build: string; device: string; agent: string }): string {
  const out = [`Scriptwright problems · build ${about.build} · ${about.device}`, about.agent, ''];
  if (!list.length) out.push('No problems recorded.');
  for (const p of list) {
    out.push(`${p.at} · build ${p.build}${p.n > 1 ? ` · ${p.n} times since ${p.first}` : ''}`, p.what);
    if (p.stack) out.push(p.stack);
    if (p.taps.length) out.push('Before it: ' + p.taps.join(' > '));
    out.push('');
  }
  return out.join('\n');
}
