// A book when two devices meet, each way round; and in the files other apps read.
import { describe, expect, it } from 'vitest';
import { FORMAT_IDS } from '../model/formats';
import { parseFdx, writeFdx } from '../formats/fdx';
import { parseFountain, writeFountain } from '../formats/fountain';
import { sampleBook } from '../guide/booksample';
import type { Script } from '../model/ast';
import type { BookData } from '../model/book';
import { tidyScript } from '../model/tidy';
import { mergeScript } from './merge';

const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z', NOW = '2026-01-05T08:30:00.000Z';
const ctx = { at: NOW, mine: 'Phone', theirs: 'PC' }, flip = { at: NOW, mine: 'PC', theirs: 'Phone' };
const base = { ...sampleBook(), id: 'S', createdAt: T0, updatedAt: T0, rev: 1 };
const bare = (() => { const s: Script = { ...base }; delete s.book; return s; })();
const make = (book: BookData | undefined, at = T0): Script => { return { ...bare, updatedAt: at, rev: at === T0 ? 1 : 2, ...(book ? { book } : {}) }; };
const both = (z: Script | null, a: Script, b: Script) => { const one = mergeScript(z, a, b, ctx), two = mergeScript(z, b, a, flip); expect(two.script.book).toEqual(one.script.book); expect(two.script.scenes).toEqual(one.script.scenes); return { ...one, back: two }; };

describe('a book in a merge', () => {
  it('a target set on one device and a page size on the other are both there', () => {
    const r = both(make(undefined), make({ goal: 80000 }, T1), make({ trim: '6x9', courier: true }, T2));
    expect(r.script.book).toEqual({ goal: 80000, trim: '6x9', courier: true });
    expect([r.kept, r.back.kept]).toEqual([[], []]);
  });
  it('the same choice made two ways: the newer stands, the other is kept', () => {
    const r = both(make({ goal: 50000 }), make({ goal: 60000 }, T1), make({ goal: 90000 }, T2));
    expect(r.script.book).toEqual({ goal: 90000 });
    for (const k of [r.kept, r.back.kept]) { expect(k).toHaveLength(1); expect(JSON.stringify(k[0].value)).toContain('60000'); }
  });
  it('a choice taken back on one side stays taken back; nothing at all stays nothing', () => {
    expect(both(make({ goal: 50000, trim: '6x9' }), make({ trim: '6x9' }, T1), make({ goal: 50000, trim: '6x9' }, T0)).script.book).toEqual({ trim: '6x9' });
    expect('book' in both(make(undefined), make(undefined, T1), make(undefined, T2)).script).toBe(false);
    expect('book' in both(make({ goal: 5 }), make(undefined, T1), make({ goal: 5 })).script).toBe(false);
  });
  it('chapter targets on two chapters go together, and on one the newer stands', () => {
    const [a, b] = base.blocks.filter((x) => x.type === 'scene').slice(1).map((x) => x.id), meta = (goal: number, updatedAt: string) => ({ goal, rev: 2, updatedAt }) as Script['scenes'][string];
    const r = both(base, { ...base, scenes: { [a]: meta(3000, T1) }, updatedAt: T1, rev: 2 }, { ...base, scenes: { [b]: meta(4000, T2), [a]: meta(3500, T2) }, updatedAt: T2, rev: 2 });
    expect(r.script.scenes[a].goal).toBe(3500); expect(r.script.scenes[b].goal).toBe(4000);
  });
});

describe('a book elsewhere', () => {
  const words = (s: { blocks: Script['blocks'] }) => s.blocks.flatMap((b) => (b.type === 'note' || b.type === 'synopsis' ? [] : b.text.toLowerCase().match(/[\p{L}\p{N}’]+/gu) ?? []));
  const lost = (from: string[], to: string[]) => { const left = new Map<string, number>(); for (const w of to) left.set(w, (left.get(w) ?? 0) + 1); return from.filter((w) => { const n = left.get(w) ?? 0; left.set(w, n - 1); return n < 1; }); };
  it('a Final Draft file and a Fountain file hold every word', () => {
    const s = sampleBook();
    expect(lost(words(s), words(parseFdx(writeFdx(s))))).toEqual([]);
    expect(lost(words(s), words(parseFountain(writeFountain(s))))).toEqual([]);
  });
  it('made into any other format and back, not one letter changes', () => {
    const s = sampleBook();
    for (const format of FORMAT_IDS) expect(tidyScript(JSON.parse(JSON.stringify({ ...s, format }))).blocks.map((b) => b.text)).toEqual(s.blocks.map((b) => b.text));
  });
  it('opens with broken choices repaired, and without any where there were none', () => {
    expect(tidyScript({ ...sampleBook(), book: { goal: -4, trim: 'x', cover: 7 } } as never).book).toBeUndefined();
    expect('book' in tidyScript(bare)).toBe(false);
  });
});
