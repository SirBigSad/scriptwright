import { describe, expect, it } from 'vitest';
import { PAGE_H, PAGE_W, EDGE, LEAST, atMargin, autoCells, carryPlan, cellsFor, countCells, dragEdge, dropLeaf, edges, fitIn, joinDrawings, joinLeaf, neighbours, openings, place, planPage, readyLayouts, rebase, sameCells, setPage, setPanel, splitLeaf, tidyPlan, usersOf } from './planner';
import type { Cell, Rect } from './planner';

const box = (spread = false): Rect => ({ x: EDGE, y: EDGE, w: (spread ? 2 : 1) * PAGE_W - 2 * EDGE, h: PAGE_H - 2 * EDGE });
const area = (r: Rect) => r.w * r.h;
const over = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01;
/** No two overlap, together they fill the page, and each can be read after the one before it. */
function sound(c: Cell, spread = false) {
  const rs = place(c, box(spread), 0);
  rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => expect(over(a, b)).toBe(false)));
  expect(rs.reduce((n, r) => n + area(r), 0)).toBeCloseTo(area(box(spread)), 0);
  // The next panel is never wholly above, nor wholly to the left in the same row.
  for (let i = 1; i < rs.length; i++) for (let j = 0; j < i; j++) {
    const a = rs[j], b = rs[i];
    expect(b.y + b.h <= a.y + 0.01 && !(b.x >= a.x + a.w - 0.01)).toBe(false);
    if (Math.abs(a.y - b.y) < 0.01 && Math.abs(a.h - b.h) < 0.01) expect(b.x).toBeGreaterThan(a.x);
  }
  return rs;
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const T = '2026-01-01T00:00:00.000Z';

describe('layouts', () => {
  it('gives any number of panels a whole page, in reading order', () => {
    for (const spread of [false, true]) for (let n = 1; n <= 24; n++) {
      const rs = sound(autoCells(n, spread), spread);
      expect(rs.length).toBe(n);
      if (n <= 12) for (const r of rs) expect(Math.min(r.w, r.h)).toBeGreaterThan(LEAST);
    }
    expect(countCells(autoCells(0))).toBe(1);
  });
  it('has ready-made ones for one to nine panels, each sound and each its own', () => {
    for (const spread of [false, true]) for (let n = 1; n <= 9; n++) {
      const list = readyLayouts(n, spread);
      if (!spread && n > 1) expect(list.length).toBeGreaterThanOrEqual(4);
      expect(new Set(list.map((r) => r.name)).size).toBe(list.length);
      list.forEach((r, i) => { expect(countCells(r.cells)).toBe(n); sound(r.cells, spread); list.slice(i + 1).forEach((q) => expect(sameCells(r.cells, q.cells)).toBe(false)); });
      if (!spread) expect(sameCells(list[0].cells, autoCells(n))).toBe(true);
    }
  });
  it('drags an edge without ever closing a panel, and splits and joins', () => {
    const c = autoCells(5), es = edges(c, box(), 24);
    expect(es.length).toBe(4);
    for (const e of es) for (const by of [-5000, -40, 40, 5000]) {
      const rs = place(dragEdge(c, e, by), box(), 24);
      for (const r of rs) { expect(r.w).toBeGreaterThanOrEqual(LEAST - 1); expect(r.h).toBeGreaterThanOrEqual(LEAST - 1); }
      sound(dragEdge(c, e, by));
    }
    const first = es.find((e) => e.path.length === 0)!, before = place(c, box(), 24)[0].h;
    expect(place(dragEdge(c, first, 60), box(), 24)[0].h).toBeCloseTo(before + 60, 0);
    const s = splitLeaf(c, 1, 'row');
    expect(place(s, box(), 0).filter((r) => Math.abs(r.y - place(s, box(), 0)[1].y) < 1).length).toBe(3);
    sound(s);
    expect(neighbours(c, 1)).toBe(true); expect(neighbours(c, 0)).toBe(false);
    expect(countCells(joinLeaf(c, 1))).toBe(4);
    sound(joinLeaf(c, 1)); sound(joinLeaf(c, 0));
    expect(dropLeaf(autoCells(1), 0)).toBeNull();
  });
});

describe('a layout follows the script', () => {
  const plan = setPage(undefined, 'pg', { ids: ids(4), cells: readyLayouts(4)[2].cells }, T).pages.pg;
  it('keeps the shape when panels swap, and gives room when one is added or gone', () => {
    expect(cellsFor(plan, ['p2', 'p1', 'p3', 'p4'])).toBe(plan.cells);
    const less = cellsFor(plan, ['p1', 'p2', 'p4']);
    expect(countCells(less)).toBe(3); sound(less);
    expect(place(less, box(), 0)[0].h).toBeCloseTo(place(plan.cells!, box(), 0)[0].h, 3);
    const more = cellsFor(plan, ['p1', 'p2', 'new', 'p3', 'p4']);
    expect(countCells(more)).toBe(5); sound(more);
    expect(countCells(cellsFor(plan, ['new', 'p1', 'p2', 'p3', 'p4']))).toBe(5);
    // Nothing was stored: with the first panels back, the first layout is back.
    expect(cellsFor(plan, ids(4))).toBe(plan.cells);
    // All new panels, or none of the old ones: the usual layout.
    expect(sameCells(cellsFor(plan, ['a', 'b']), autoCells(2))).toBe(true);
  });
  it('places every panel, whatever it is told', () => {
    let c = setPanel(undefined, 'p1', { bleed: true }, T);
    c = setPanel(c, 'p3', { inset: { x: 0.6, y: 0.6, w: 0.3, h: 0.2 } }, T);
    const p = planPage(ids(3), c, 'pg', false);
    expect(p.panels.map((x) => x.id)).toEqual(ids(3));
    expect(p.panels[0].r).toMatchObject({ x: 0, y: 0, w: PAGE_W });
    expect(p.panels[2]).toMatchObject({ inset: true, r: { x: 600, w: 300 } });
    expect(p.inCells).toEqual(['p1', 'p2']);
    expect(atMargin(p, 'p1')).toBe(true); expect(atMargin(p, 'p3')).toBe(false);
    // One full panel that bleeds is the whole sheet; a panel over nothing stands on the page.
    expect(planPage(['p1'], c, 'pg', false).panels[0].r).toEqual({ x: 0, y: 0, w: PAGE_W, h: PAGE_H });
    expect(planPage(['p3'], c, 'pg', false).panels[0].inset).toBe(false);
    expect(planPage([], c, 'pg', true).panels).toEqual([]);
    expect(planPage(ids(1), undefined, 'pg', true).w).toBe(2 * PAGE_W);
  });
  it('shows the book as it lies open', () => {
    const o = openings([{ n: 1, spread: false }, { n: 2, spread: true }, { n: 4, spread: false }, { n: 5, spread: false }, { n: 6, spread: false }, { n: 7, spread: true }]);
    expect(o.map((x) => [x.left?.n, x.right?.n, x.spread?.n])).toEqual([[undefined, 1, undefined], [undefined, undefined, 2], [4, 5, undefined], [6, undefined, undefined], [undefined, undefined, 7]]);
  });
});

describe('drawings', () => {
  const stroke = { color: 'ink', size: 4, pts: [0, 0, 0.5, 100, 50, 0.5] };
  it('scale with their panel and are never stretched', () => {
    expect(fitIn(100, 50, { w: 200, h: 200 })).toEqual({ k: 2, x: 0, y: 50 });
    const d = rebase({ w: 100, h: 50, strokes: [stroke] }, { w: 200, h: 200 });
    expect(d.strokes[0]).toEqual({ color: 'ink', size: 8, pts: [0, 50, 0.5, 200, 150, 0.5] });
    expect(rebase(d, { w: 200, h: 200 })).toBe(d);
  });
  it('go together when two panels are joined', () => {
    const d = joinDrawings({ w: 100, h: 50, strokes: [stroke] }, { x: 0, y: 0, w: 100, h: 50 }, { w: 100, h: 50, strokes: [stroke] }, { x: 100, y: 0, w: 100, h: 50 }, { x: 0, y: 0, w: 200, h: 50 });
    expect(d.strokes.length).toBe(2); expect(d.strokes[1].pts[0]).toBe(100);
  });
  it('are shared by a copy until one of the two is drawn on', () => {
    let c = setPage(undefined, 'pg', { ids: ['a', 'b'], cells: autoCells(2) }, T);
    c = setPanel(c, 'a', { sketchId: 's', says: { who: { x: 0.2, y: 0.2 } } }, T);
    const d = carryPlan(c, new Map([['a', 'a2'], ['b', 'b2'], ['who', 'who2']]), { from: 'pg', to: 'pg2' })!;
    expect(d.pages.pg2.ids).toEqual(['a2', 'b2']);
    expect(d.panels.a2).toMatchObject({ sketchId: 's', says: { who2: { x: 0.2 } } });
    expect(usersOf(d, 's')).toBe(2);
    expect(carryPlan(c, new Map([['x', 'y']]))).toBe(c);
  });
});

describe('repair', () => {
  const same = (x: string) => x;
  it('keeps what is sound, drops what is not, and is safe to run twice', () => {
    const raw = {
      pages: { pg: { ids: ['a', 'b'], cells: autoCells(2), gutter: 'thin', rev: 3, updatedAt: T }, bad: { ids: ['a'], cells: autoCells(2) }, odd: { ids: ['a'], cells: { s: 1, d: 'x', k: [1, 2] }, gutter: 'none' }, no: 4 },
      panels: { a: { sketchId: 's', bleed: 'yes', inset: { x: 5, y: -1, w: 0.5, h: 0.5 }, says: { z: { x: NaN, y: 1 }, w: { x: 0.5, y: 0.5, tx: 9 } }, rev: 1, updatedAt: T }, empty: { rev: 1 } },
    };
    const t = tidyPlan(raw, same, T)!;
    expect(Object.keys(t.pages)).toEqual(['pg', 'odd']);
    expect(t.pages.pg.cells).toBeTruthy(); expect(t.pages.odd.cells).toBeUndefined();
    expect(t.panels).toEqual({ a: { sketchId: 's', inset: { x: 0.5, y: 0, w: 0.5, h: 0.5 }, says: { w: { x: 0.5, y: 0.5 } }, rev: 1, updatedAt: T } });
    expect(tidyPlan(t, same, 'later')).toEqual(t);
    for (const x of [null, 3, [], {}, { pages: [], panels: 'x' }]) expect(tidyPlan(x, same, T)).toBeUndefined();
  });
  it('leaves nothing behind when everything is taken back', () => {
    const c = setPanel(undefined, 'a', { bleed: true }, T);
    expect(setPanel(c, 'a', { bleed: undefined }, T).panels).toEqual({});
    expect(setPage(setPage(undefined, 'p', { gutter: 'wide' }, T), 'p', { gutter: undefined }, T).pages).toEqual({});
  });
});
