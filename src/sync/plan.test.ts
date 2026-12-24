// The page planner's plan when two devices meet, each way round.
import { describe, expect, it } from 'vitest';
import type { Block, Script } from '../model/ast';
import { newScript } from '../model/ast';
import type { ComicPlan, PanelPlan } from '../model/planner';
import { tidyScript } from '../model/tidy';
import { mergeScript } from './merge';

const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z', NOW = '2026-01-05T08:30:00.000Z';
const ctx = { at: NOW, mine: 'Phone', theirs: 'PC' }, flip = { at: NOW, mine: 'PC', theirs: 'Phone' };
const blk = (id: string, type: Block['type'], text: string, at = T0, dev = 'base'): Block => ({ id, type, text, rev: 1, updatedAt: at, deviceId: dev });
const words = () => [blk('p1', 'scene', ''), blk('a', 'shot', ''), blk('a1', 'action', 'Rain.'), blk('b', 'shot', ''), blk('b1', 'action', 'More rain.'), blk('b2', 'character', 'Mina'), blk('b3', 'dialogue', 'Oh.')];
const row = (m: Omit<PanelPlan, 'rev' | 'updatedAt'>, at = T0, rev = 1): PanelPlan => ({ ...m, rev, updatedAt: at });
const make = (comic: ComicPlan | undefined, at = T0, blocks = words()): Script => ({ ...newScript('Rain', blocks), id: 'S', format: 'comic', createdAt: T0, updatedAt: at, rev: at === T0 ? 1 : 2, ...(comic ? { comic } : {}) });
/** Merges both ways round and says that the script comes out the same. */
const both = (z: Script | null, a: Script, b: Script) => {
  const one = mergeScript(z, a, b, ctx), two = mergeScript(z, b, a, flip);
  expect(two.script.comic).toEqual(one.script.comic);
  return { ...one, back: two };
};
const cells = { s: 1, d: 'row' as const, k: [{ s: 1 }, { s: 2 }] };

describe('the page planner in a merge', () => {
  it('a layout on one device and a drawing on the other are both there', () => {
    const z = make(undefined), a = make({ pages: { p1: { ids: ['a', 'b'], cells, rev: 1, updatedAt: T1 } }, panels: {} }, T1), b = make({ pages: {}, panels: { b: row({ sketchId: 'sk' }, T2) } }, T2);
    const r = both(z, a, b);
    expect(r.script.comic?.pages.p1.cells).toEqual(cells);
    expect(r.script.comic?.panels.b.sketchId).toBe('sk');
    expect(r.kept).toEqual([]);
  });
  it('different parts of one panel are put together, balloon by balloon', () => {
    const z = make({ pages: {}, panels: { b: row({ sketchId: 'sk' }) } });
    const a = make({ pages: {}, panels: { b: row({ sketchId: 'sk', bleed: true, says: { b2: { x: 0.2, y: 0.2 } } }, T1, 2) } }, T1), b = make({ pages: {}, panels: { b: row({ sketchId: 'sk', says: { b9: { x: 0.6, y: 0.1 } } }, T2, 2) } }, T2);
    const p = both(z, a, b).script.comic!.panels.b;
    expect(p).toMatchObject({ sketchId: 'sk', bleed: true, says: { b2: { x: 0.2, y: 0.2 }, b9: { x: 0.6, y: 0.1 } } });
  });
  it('two drawings for one panel: the newer stands, the other is among the kept copies', () => {
    const z = make(undefined), a = make({ pages: {}, panels: { a: row({ sketchId: 'old' }, T1) } }, T1), b = make({ pages: {}, panels: { a: row({ sketchId: 'new' }, T2) } }, T2);
    const r = both(z, a, b);
    expect(r.script.comic?.panels.a.sketchId).toBe('new');
    for (const k of [r.kept, r.back.kept]) { expect(k).toHaveLength(1); expect(k[0].label).toMatch(/^Page planner/); expect((k[0] as { value: { comic: ComicPlan } }).value.comic.panels.a.sketchId).toBe('old'); }
  });
  it('taken off on one device and untouched on the other: it stays off', () => {
    const was: ComicPlan = { pages: { p1: { ids: ['a', 'b'], cells, rev: 1, updatedAt: T0 } }, panels: { a: row({ sketchId: 'sk' }) } };
    expect(both(make(was), make(undefined, T1), make(was)).script.comic).toBeUndefined();
  });
  it('with no copy from a last sync nothing counts as taken off', () => {
    const was: ComicPlan = { pages: {}, panels: { a: row({ sketchId: 'sk' }) } };
    expect(both(null, make(undefined, T1), make(was)).script.comic).toEqual(was);
  });
  it('a page written over on both devices: the version kept as a take keeps its drawing too', () => {
    const z = make(undefined), other = (t: string, at: string, dev: string) => words().map((b) => (b.id === 'a1' ? { ...b, text: t, rev: 2, updatedAt: at, deviceId: dev } : b));
    const a = make({ pages: {}, panels: { a: row({ sketchId: 'mine' }, T1) } }, T1, other('Snow.', T1, 'phone')), b = make(undefined, T2, other('Sun.', T2, 'pc'));
    for (const r of [mergeScript(z, a, b, ctx), mergeScript(z, b, a, flip)]) {
      const take = r.script.scenes.p1.takes![0], shot = take.blocks.find((x) => x.type === 'shot')!;
      expect(shot.id).not.toBe('a');
      expect(r.script.comic?.panels[shot.id].sketchId).toBe('mine');
      expect(r.script.comic?.panels.a.sketchId).toBe('mine');
    }
  });
  it('a merged plan opens again as it was saved', () => {
    const a = make({ pages: { p1: { ids: ['a', 'b'], cells, rev: 1, updatedAt: T1 } }, panels: {} }, T1), b = make({ pages: {}, panels: { b: row({ sketchId: 'sk', says: { b2: { x: 0.5, y: 0.2, tx: 0.4, ty: 0.6 } } }, T2) } }, T2);
    const s = both(make(undefined), a, b).script;
    expect(tidyScript(JSON.parse(JSON.stringify(s))).comic).toEqual(s.comic);
  });
  it('one device marks a page as inked, the other changes its layout and adds the picture: all of it is there', () => {
    const z = make({ pages: { p1: { ids: ['a', 'b'], cells, rev: 1, updatedAt: T0 } }, panels: {} }), other = { s: 1, d: 'col' as const, k: [{ s: 1 }, { s: 1 }] };
    const a = make({ pages: { p1: { ids: ['a', 'b'], cells, step: 'inks', rev: 2, updatedAt: T1 } }, panels: {} }, T1), b = make({ pages: { p1: { ids: ['a', 'b'], cells: other, art: { id: 'pic', name: 'P' }, rev: 2, updatedAt: T2 } }, panels: {} }, T2);
    const r = both(z, a, b);
    expect(r.script.comic?.pages.p1).toMatchObject({ cells: other, step: 'inks', art: { id: 'pic', name: 'P' } });
    expect(r.kept).toEqual([]);
  });
  it('two different steps for one page: the newer stands and the other is kept', () => {
    const z = make(undefined), a = make({ pages: { p1: { ids: [], step: 'pencils', rev: 1, updatedAt: T1 } }, panels: {} }, T1), b = make({ pages: { p1: { ids: [], step: 'inks', rev: 1, updatedAt: T2 } }, panels: {} }, T2);
    const r = both(z, a, b);
    expect(r.script.comic?.pages.p1.step).toBe('inks');
    for (const k of [r.kept, r.back.kept]) { expect(k).toHaveLength(1); expect(JSON.stringify(k[0])).toContain('How far a page has come'); }
  });
  it('a step taken back on one device stays off; two pictures: the newer', () => {
    const was: ComicPlan = { pages: { p1: { ids: [], step: 'inks', rev: 1, updatedAt: T0 } }, panels: {} };
    expect(both(make(was), make(undefined, T1), make(was)).script.comic).toBeUndefined();
    const art = (id: string, at: string): ComicPlan => ({ pages: { p1: { ids: [], art: { id, name: id }, rev: 1, updatedAt: at } }, panels: {} });
    expect(both(make(undefined), make(art('old', T1), T1), make(art('new', T2), T2)).script.comic?.pages.p1.art?.id).toBe('new');
  });
  it('the reading direction: changed on one side only, on both, and with no copy from a last sync', () => {
    const d = (dir?: 'rtl' | 'down'): ComicPlan | undefined => (dir ? { pages: {}, panels: {}, dir } : undefined);
    expect(both(make(undefined), make(d('rtl'), T1), make(undefined, T2)).script.comic?.dir).toBe('rtl');
    expect(both(make(d('rtl')), make(undefined, T1), make(d('rtl'), T2)).script.comic).toBeUndefined();
    expect(both(make(undefined), make(d('rtl'), T1), make(d('down'), T2)).script.comic?.dir).toBe('down');
    expect(both(null, make(d('rtl'), T1), make(undefined, T2)).script.comic?.dir).toBe('rtl');
  });
  it('a page kept in its own direction keeps it through a merge', () => {
    const z = make({ pages: { p1: { ids: ['a', 'b'], cells, rev: 1, updatedAt: T0 } }, panels: {} });
    const a = make({ dir: 'rtl', pages: { p1: { ids: ['a', 'b'], cells, dir: 'ltr', rev: 2, updatedAt: T1 } }, panels: {} }, T1), b = make({ pages: { p1: { ids: ['a', 'b'], cells, step: 'rough', rev: 2, updatedAt: T2 } }, panels: {} }, T2);
    expect(both(z, a, b).script.comic).toMatchObject({ dir: 'rtl', pages: { p1: { dir: 'ltr', step: 'rough', cells } } });
  });
});
