// Which way a comic is read: the panels, the facing sides, the turns, and what happens to pages that
// were arranged by hand when the direction is changed.
import { describe, expect, it } from 'vitest';
import { layOut } from '../comic/laid';
import { onward, bookSays, bookShort, turnSays } from '../comic/say';
import { sampleComic } from '../guide/samples';
import { beforeTurn, comicPages, habits, panelIds, sideOf } from './comic';
import { EDGE, PAGE_H, PAGE_W, STEPS, STRIP, artIds, autoCells, inOrder, openings, pageWay, planPage, readyLayouts, setPage, setPanel, stepOf, tidyPlan, turnBook, turnPage, wayOf, workedOn } from './planner';
import type { ComicPlan, Way } from './planner';

const T = '2026-01-01T00:00:00.000Z', L = '2026-01-02T00:00:00.000Z';
const row = { s: 1, d: 'row' as const, k: [{ s: 1 }, { s: 2 }] };
const page = (n: number, spread = false) => ({ id: `p${n}`, n, spread });
const at = (c: ComicPlan | undefined, id: string, ids = ['a', 'b']) => planPage(ids, c, id, false).panels.map((p) => p.r);
const P = [{ id: 'p1', ids: ['a', 'b'] }, { id: 'p2', ids: ['c', 'd'] }];

describe('the reading direction', () => {
  it('panels run from the right in a right-to-left book, for every layout there is', () => {
    for (let n = 2; n <= 9; n++) for (const spread of [false, true]) {
      const ltr = readyLayouts(n, spread, 'ltr'), rtl = readyLayouts(n, spread, 'rtl'), ids = Array.from({ length: n }, (_, i) => `x${i}`), W = spread ? 2 * PAGE_W : PAGE_W;
      expect(rtl.length).toBe(ltr.length);
      rtl.forEach((r, i) => {
        const b = planPage(ids, { pages: { p: { ids, cells: r.cells, rev: 1, updatedAt: T } }, panels: {}, dir: 'rtl' }, 'p', spread), a = planPage(ids, { pages: { p: { ids, cells: ltr[i].cells, rev: 1, updatedAt: T } }, panels: {} }, 'p', spread);
        // The exact mirror image, in the same order.
        b.panels.forEach((p, k) => { expect(p.r.x + p.r.w).toBeCloseTo(W - a.panels[k].r.x, 3); expect(p.r.y).toBeCloseTo(a.panels[k].r.y, 3); });
        if (/left|right/i.test(ltr[i].name)) expect(r.name).not.toBe(ltr[i].name);
      });
    }
  });
  it('facing pages change sides, and the turn is still after the odd page', () => {
    const list = [page(1), page(2), page(3), page(4, true), page(6)];
    const l = openings(list), r = openings(list, 'rtl'), d = openings(list, 'down');
    expect(l.map((o) => [o.left?.n, o.right?.n, o.spread?.n])).toEqual([[undefined, 1, undefined], [2, 3, undefined], [undefined, undefined, 4], [6, undefined, undefined]]);
    expect(r.map((o) => [o.left?.n, o.right?.n, o.spread?.n])).toEqual([[1, undefined, undefined], [3, 2, undefined], [undefined, undefined, 4], [undefined, 6, undefined]]);
    expect(d.map((o) => o.one?.n)).toEqual([1, 2, 3, 4, 6]);
    for (const [o, w] of [[l, 'ltr'], [r, 'rtl'], [d, 'down']] as const) expect(o.flatMap((x) => inOrder(x, w)).map((x) => x.n)).toEqual([1, 2, 3, 4, 6]);
    expect([sideOf(page(1)), sideOf(page(2)), sideOf(page(1), 'rtl'), sideOf(page(2), 'rtl')]).toEqual(['right', 'left', 'left', 'right']);
    expect([beforeTurn(page(3)), beforeTurn(page(2)), beforeTurn(page(3), 'rtl'), beforeTurn(page(2), 'rtl'), beforeTurn(page(3), 'down'), beforeTurn(page(4, true))]).toEqual([true, false, true, false, false, false]);
    expect([onward('ltr'), onward('rtl')]).toEqual([1, -1]);
  });
  it('a scroll has no spreads and no turns: panels one under another, each page as tall as it needs', () => {
    const ids = ['a', 'b', 'c'], p = planPage(ids, { pages: {}, panels: {}, dir: 'down' }, 'p', true);
    expect(p.w).toBe(PAGE_W);
    expect(p.h).toBeGreaterThan(3 * STRIP);
    p.panels.forEach((x, i) => { expect(x.r.x).toBe(EDGE); if (i) expect(x.r.y).toBeGreaterThan(p.panels[i - 1].r.y + p.panels[i - 1].r.h); });
    const spread = { ...comicPages(sampleComic().blocks)[1] }, odd = { ...spread, n: 3 };
    expect(habits(odd, 'ltr').some((h) => h.kind === 'spread')).toBe(true);
    expect(habits(odd, 'down').some((h) => h.kind === 'spread')).toBe(false);
    expect(turnSays(spread, 'down')).toMatch(/no facing pages/);
    expect(bookSays(comicPages(sampleComic().blocks), 'ltr')).toBe('5 pages, 2 and 3 as a spread');
    expect([bookShort(comicPages(sampleComic().blocks), 'ltr'), bookShort(comicPages(sampleComic().blocks), 'down')]).toEqual(['5 pages, 1 spread', '4 pages']);
    expect(bookSays(comicPages(sampleComic().blocks), 'down')).toBe('4 pages');
  });
  it('balloons begin at the top right, and their tails follow', () => {
    const pages = comicPages(sampleComic().blocks);
    for (const p of pages) {
      const none: ComicPlan = { pages: {}, panels: {} }, a = layOut(p, planPage(panelIds(p), none, p.id, p.spread), none), rtl: ComicPlan = { ...none, dir: 'rtl' }, b = layOut(p, planPage(panelIds(p), rtl, p.id, p.spread), rtl);
      for (const [id, l] of a.said) l.balloons.forEach((x, i) => {
        const y = b.said.get(id)!.balloons[i], w = a.plan.panels.find((q) => q.id === id)!.r.w;
        expect(y.no).toBe(x.no); expect(y.x).toBeCloseTo(w - x.x, 3); expect(y.y).toBeCloseTo(x.y, 3);
      });
    }
  });
  it('a balloon placed by hand stays where it was put', () => {
    const p = comicPages(sampleComic().blocks)[0], x = p.panels.find((q) => q.said.length)!, plan: ComicPlan = { pages: {}, panels: { [x.id!]: { says: { [x.said[0].id]: { x: 0.25, y: 0.5 } }, rev: 1, updatedAt: T } }, dir: 'rtl' };
    const l = layOut(p, planPage(panelIds(p), plan, p.id, p.spread), plan), w = l.plan.panels.find((q) => q.id === x.id)!.r.w;
    expect(l.said.get(x.id!)!.balloons[0].x).toBeCloseTo(0.25 * w, 3);
  });
  it('balloons that nobody placed keep clear of a small panel set over theirs', () => {
    const p = comicPages(sampleComic().blocks)[0], over = p.panels[2].id!;
    for (const dir of [undefined, 'rtl'] as const) for (const inset of [{ x: 0.52, y: 0.38, w: 0.3, h: 0.2 }, { x: 0.05, y: 0.6, w: 0.35, h: 0.18 }]) {
      const plan: ComicPlan = { pages: {}, panels: { [over]: { inset, rev: 1, updatedAt: T } }, ...(dir ? { dir } : {}) }, l = layOut(p, planPage(panelIds(p), plan, p.id, p.spread), plan), small = l.plan.panels.find((q) => q.id === over)!.r;
      for (const q of l.plan.panels) if (q.id !== over) for (const b of l.said.get(q.id)!.balloons) {
        const w = Math.min(q.r.x + b.x + b.w / 2, small.x + small.w) - Math.max(q.r.x + b.x - b.w / 2, small.x), h = Math.min(q.r.y + b.y + b.h / 2, small.y + small.h) - Math.max(q.r.y + b.y - b.h / 2, small.y);
        expect(w > 2 && h > 2, `${dir} balloon ${b.no}`).toBe(false);
      }
    }
  });
  it('tails that nobody placed are short', () => {
    for (const dir of [undefined, 'rtl'] as const) for (const p of comicPages(sampleComic().blocks)) {
      const plan: ComicPlan = { pages: {}, panels: {}, ...(dir ? { dir } : {}) }, l = layOut(p, planPage(panelIds(p), plan, p.id, p.spread), plan);
      for (const q of l.said.values()) for (const b of q.balloons) if (b.tail) expect(Math.max(Math.abs(b.tail.x - b.x) - b.w / 2, Math.abs(b.tail.y - b.y) - b.h / 2)).toBeLessThan(41);
    }
  });
});

describe('turning a book round', () => {
  const made = setPage(undefined, 'p1', { ids: ['a', 'b'], cells: row }, T);
  it('pages arranged by hand can stay exactly as they look', () => {
    const now = turnBook(made, P, 'rtl', false, L);
    expect(wayOf(now)).toBe('rtl'); expect(pageWay(now, 'p1')).toBe('ltr'); expect(pageWay(now, 'p2')).toBe('rtl');
    expect(at(now, 'p1')).toEqual(at(made, 'p1'));
    // The others follow.
    expect(at(now, 'p2', ['c', 'd', 'e', 'f', 'g'])).not.toEqual(at(made, 'p2', ['c', 'd', 'e', 'f', 'g']));
    // One page can be made to follow later, and the book can go back.
    const one = turnPage(now, P[0], L);
    expect(pageWay(one, 'p1')).toBe('rtl');
    expect(at(one, 'p1')[0].x).toBeGreaterThan(at(one, 'p1')[1].x);
    const back = turnBook(now, P, 'ltr', false, L);
    expect(back.dir).toBeUndefined(); expect(at(back, 'p1')).toEqual(at(made, 'p1')); expect(pageWay(back, 'p1')).toBe('ltr');
  });
  it('or follow, with the first panel on the right and the same shares', () => {
    const now = turnBook(setPanel(made, 'b', { inset: { x: 0.1, y: 0.2, w: 0.3, h: 0.2 } }, T), P, 'rtl', true, L);
    expect(pageWay(now, 'p1')).toBe('rtl');
    expect(now.panels.b.inset!.x).toBeCloseTo(0.6);
    const both = turnBook(made, P, 'rtl', true, L);
    expect(at(both, 'p1')[0].x).toBeGreaterThan(at(both, 'p1')[1].x);
    expect(at(both, 'p1')[0].w).toBeCloseTo(at(made, 'p1')[0].w, 3);
  });
  it('to a scroll and back: the book has the shape of paper again', () => {
    for (const all of [true, false]) {
      const down = turnBook(made, P, 'down', all, L), back = turnBook(down, P, 'ltr', all, L);
      if (all) expect(planPage(['a', 'b'], down, 'p1', false).h).toBeGreaterThan(PAGE_H - 100);
      else expect(at(down, 'p1')).toEqual(at(made, 'p1'));
      expect(planPage(['a', 'b'], back, 'p1', false).h).toBe(PAGE_H);
      expect(planPage(['c', 'd'], back, 'p2', false).h).toBe(PAGE_H);
    }
    expect(workedOn(made, P[0])).toBe(true); expect(workedOn(made, P[1])).toBe(false);
  });
});

describe('how far a page has come, and its picture', () => {
  it('is kept with the page, and leaves nothing behind when it is taken off', () => {
    let c = setPage(undefined, 'p1', { step: 'inks', art: { id: 'pic', name: 'Page 1' } }, T);
    expect(stepOf(c, 'p1')).toBe('inks'); expect(stepOf(c, 'p2')).toBe('script'); expect(artIds(c)).toEqual(['pic']);
    c = setPage(c, 'p1', { ids: ['a', 'b'], cells: row }, T);
    expect(c.pages.p1).toMatchObject({ step: 'inks', art: { id: 'pic' }, cells: row });
    expect(setPage(setPage(undefined, 'p1', { step: 'done' }, T), 'p1', { step: undefined }, T).pages).toEqual({});
    expect(STEPS).toHaveLength(7);
  });
  it('a broken file is repaired: only known steps, directions and picture names', () => {
    const t = tidyPlan({ dir: 'sideways', pages: { p1: { step: 'finished', art: { id: 7 }, dir: 'up' }, p2: { step: 'inks', art: { id: 'x', name: 'y'.repeat(500) }, dir: 'rtl' } }, panels: {} }, (x) => x, T);
    expect(t?.dir).toBeUndefined(); expect(t?.pages.p1).toBeUndefined();
    expect(t?.pages.p2).toMatchObject({ step: 'inks', dir: 'rtl', art: { id: 'x' } });
    expect(t!.pages.p2.art!.name.length).toBeLessThanOrEqual(100);
    expect(tidyPlan({ dir: 'down', pages: {}, panels: {} }, (x) => x, T)).toEqual({ dir: 'down', pages: {}, panels: {} });
    expect(tidyPlan({ pages: {}, panels: {} }, (x) => x, T)).toBeUndefined();
  });
  it('the usual layout of a left-to-right book is what it always was', () => { for (let n = 1; n <= 12; n++) for (const w of ['ltr', 'rtl'] as Way[]) expect(autoCells(n, false, w)).toEqual(autoCells(n)); });
});
