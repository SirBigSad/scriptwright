// Two devices each take a different choice off, until nothing is left of that part of the script:
// it must stay gone, on both, at the next sync too.
import { expect, it } from 'vitest';
import type { Script } from '../model/ast';
import { newScript } from '../model/ast';
import { markLate } from './marks';
import { emptyLibrary, mergeLibrary } from './merge';
import type { Library } from './merge';

const T = (n: number) => `2026-01-0${n}T00:00:00.000Z`, stamp = { rev: 1, updatedAt: T(1) };
const blocks = [{ id: 's1', type: 'scene' as const, text: 'One', rev: 1, updatedAt: T(1), deviceId: 'd' }, { id: 'c1', type: 'shot' as const, text: 'Knock', rev: 1, updatedAt: T(1), deviceId: 'd' }];
const base = { ...newScript('x', blocks), id: 'x', rev: 1, createdAt: T(1), updatedAt: T(1) };
const front = { cast: [], place: 'Here', time: '', notes: '', ...stamp };
/** The part as it was, as one device left it, and as the other did. Page choices and the front page are one thing each: there both took all of it off. */
const parts: Record<string, [Partial<Script>, Partial<Script>, Partial<Script>]> = {
  book: [{ book: { goal: 100, trim: '6x9' } }, { book: { trim: '6x9' } }, { book: { goal: 100 } }],
  game: [{ game: { vars: [], lines: { c1: { to: 'end', ...stamp }, s1: { once: true, ...stamp } } } }, { game: { vars: [], lines: { c1: { to: 'end', ...stamp } } } }, { game: { vars: [], lines: { s1: { once: true, ...stamp } } } }],
  comic: [{ comic: { dir: 'rtl', pages: { s1: { ids: [], step: 'inks', ...stamp } }, panels: {} } }, { comic: { dir: 'rtl', pages: {}, panels: {} } }, { comic: { pages: { s1: { ids: [], step: 'inks', ...stamp } }, panels: {} } }],
  pageSet: [{ pageSet: { plainHeads: true } }, {}, {}],
  front: [{ front }, {}, {}],
};
const lib = (s: Script): Library => ({ ...emptyLibrary(), scripts: [s] });
const ctx = (n: number) => ({ at: T(n), mine: 'A', theirs: 'B' });

for (const marked of [true, false]) for (const [k, [z, a, b]] of Object.entries(parts)) it(`${k}${marked ? '' : ', in a script from before the marks'}`, () => {
  const part = k as 'book', raw: Script = { ...base, ...z }, start = marked ? markLate(undefined, raw) : raw;
  const edit = (c: Partial<Script>, n: number) => { const next: Script = { ...start, ...c, rev: 2, updatedAt: T(n) }; if (!(k in c)) delete next[part]; return markLate(start, next); };
  const A = edit(a, 2), B = edit(b, 3);
  for (const [mine, theirs] of [[A, B], [B, A]]) {
    const hub = mergeLibrary(lib(start), lib(mine), lib(theirs), ctx(4)).library.scripts[0];
    expect(hub[part]).toBeUndefined();
    expect(hub.marks?.[part]).toMatch(/^-/);
    // The device that had not merged yet does its part, from either side.
    expect(mergeLibrary(lib(start), lib(theirs), lib(hub), ctx(5)).library.scripts[0][part]).toBeUndefined();
    expect(mergeLibrary(lib(start), lib(hub), lib(theirs), ctx(5)).library.scripts[0][part]).toBeUndefined();
  }
});
