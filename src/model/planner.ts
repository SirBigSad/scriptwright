// The page planner's model: how the panels of a comic page share the page, where a panel's balloons
// stand, and which rough drawing is its own. Pure, and only ids and numbers: the words stay in the
// script. Everything is filed under the id of a heading line (a page's or a panel's), never under a
// number, so moving, renumbering or undoing can never part a panel from its drawing.
//
// A page's layout is a tree: a cell is one panel, or a row or a column of cells with their shares.
// Read in the book's direction it gives the panels in the order of the script, whatever was dragged:
// a row runs from the left, or from the right in a book read from right to left.
import type { Stroke } from '../spen/ink';

/** One panel (no `k`), or cells side by side ('row') or one above the other ('col'). `s` is its share beside its neighbours. */
export interface Cell { s: number; d?: 'row' | 'col'; k?: Cell[] }
/** How the book is read: from left to right, from right to left (as Japanese comics are), or as one long scroll. */
export type Way = 'ltr' | 'rtl' | 'down';
/** How far a page has come, from the script to the finished page. */
export const STEPS = ['script', 'rough', 'pencils', 'inks', 'colours', 'letters', 'done'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_NAMES: Record<Step, string> = { script: 'Script', rough: 'Rough', pencils: 'Pencils', inks: 'Inks', colours: 'Colours', letters: 'Letters', done: 'Done' };
/** A picture of the drawn page. The picture itself is on the device it was added on (the `pictures` store), never in sync. */
export interface ArtRef { id: string; name: string }
export type Gutter = 'none' | 'thin' | 'wide';
export interface Rect { x: number; y: number; w: number; h: number }
/** How a page is shared out, for the panels named in `ids`. Without one, a page has the usual layout for its panels. */
export interface PagePlan {
  ids: string[]; cells?: Cell; gutter?: Gutter;
  /** Laid out in its own direction: a page that was left as it was when the book's changed. */
  dir?: 'ltr' | 'rtl';
  /** Left out while there is only the script. */
  step?: Exclude<Step, 'script'>;
  art?: ArtRef;
  rev: number; updatedAt: string;
}
/** Where a balloon's middle is, and the tip of its tail when that was moved: shares of the panel. */
export interface Spot { x: number; y: number; tx?: number; ty?: number }
export interface PanelPlan {
  sketchId?: string;
  /** The art runs to the edge of the paper. */
  bleed?: true;
  /** A small panel over the others: its place in shares of the page. */
  inset?: Rect;
  /** Balloons moved by hand, by the id of their speaker line. */
  says?: Record<string, Spot>;
  rev: number; updatedAt: string;
}
export interface ComicPlan {
  pages: Record<string, PagePlan>; panels: Record<string, PanelPlan>;
  /** The book's direction. Left out for left to right. */
  dir?: 'rtl' | 'down';
}
export const wayOf = (plan: ComicPlan | undefined): Way => plan?.dir ?? 'ltr';
/** The direction one page is laid out in. */
export const pageWay = (plan: ComicPlan | undefined, pageId: string): Way => plan?.pages[pageId]?.dir ?? wayOf(plan);
export const stepOf = (plan: ComicPlan | undefined, pageId: string): Step => plan?.pages[pageId]?.step ?? 'script';

/** A printed comic page, 1000 units wide, in the usual shape (6.625 by 10.25 inches). A spread is two of them. */
export const PAGE_W = 1000, PAGE_H = 1547, EDGE = 52, LEAST = 90;
export const GUTTERS: Record<Gutter | 'usual', number> = { none: 0, thin: 12, usual: 24, wide: 44 };
/** In a scroll there is no paper: a page is as tall as its rows of panels need, each about this high. */
export const STRIP = 740;
export const pageWidth = (spread: boolean): number => (spread ? 2 * PAGE_W : PAGE_W);
const pageHeight = (cells: Cell, way: Way, gap: number): number => {
  if (way !== 'down') return PAGE_H;
  const rows = cells.d === 'col' ? cells.k!.length : 1;
  return 2 * EDGE + rows * STRIP + (rows - 1) * gap;
};

// ---------- cells ----------
const leaf = (s = 1): Cell => ({ s });
const split = (d: 'row' | 'col', k: Cell[], s = 1): Cell => (k.length === 1 ? { ...k[0], s } : { s, d, k });
export const countCells = (c: Cell): number => (c.k ? c.k.reduce((n, x) => n + countCells(x), 0) : 1);
/** Rows of panels from the top: [1, 2, 2] is a wide one over two pairs. */
const tiers = (counts: readonly number[], heights: readonly number[] = []): Cell =>
  split('col', counts.map((n, i) => split('row', Array.from({ length: n }, () => leaf()), heights[i] ?? 1)));
const beside = (left: Cell, right: Cell, share: number): Cell => split('row', [{ ...left, s: share }, { ...right, s: 1 - share }]);

/** The usual layout for this many panels: rows of one to three, wide where the page opens. */
export function autoCells(n: number, spread = false, way: Way = 'ltr'): Cell {
  if (way === 'down') return n > 1 ? tiers(Array.from({ length: n }, () => 1)) : leaf();
  if (spread) {
    // A spread is read across both pages: a big picture first, the rest in a row under it.
    if (n <= 1) return leaf();
    if (n <= 5) return tiers([1, n - 1], [2, 1]);
    if (n <= 7) return tiers([2, n - 2], [1.35, 1]);
    const rows = Math.max(2, Math.ceil(n / 4)), base = Math.floor(n / rows), more = n % rows;
    return tiers(Array.from({ length: rows }, (_, i) => base + (i >= rows - more ? 1 : 0)));
  }
  const usual: Record<number, Cell> = {
    1: leaf(), 2: tiers([1, 1]), 3: tiers([1, 2], [1.15, 1]), 4: tiers([1, 2, 1], [1, 1, 1]), 5: tiers([1, 2, 2], [1.1, 1, 1]), 6: tiers([2, 2, 2]), 7: tiers([2, 3, 2]), 8: tiers([2, 2, 2, 2]), 9: tiers([3, 3, 3]),
  };
  if (usual[n]) return usual[n];
  if (n < 1) return leaf();
  const rows = Math.ceil(n / 3), base = Math.floor(n / rows), more = n % rows;
  return tiers(Array.from({ length: rows }, (_, i) => base + (i >= rows - more ? 1 : 0)));
}

export interface Ready { id: string; name: string; cells: Cell }
const R = (id: string, name: string, cells: Cell): Ready => ({ id, name, cells });
const READY: Record<number, Ready[]> = {
  1: [R('1', 'One full page', leaf())],
  2: [R('1-1', 'Two halves', tiers([1, 1])), R('big-1', 'Tall top, short bottom', tiers([1, 1], [2, 1])), R('1-big', 'Short top, tall bottom', tiers([1, 1], [1, 2])), R('2', 'Side by side', tiers([2]))],
  3: [R('1-2', 'Wide top, two below', tiers([1, 2], [1.15, 1])), R('2-1', 'Two above, wide bottom', tiers([2, 1], [1, 1.15])), R('1-1-1', 'Three wide strips', tiers([1, 1, 1])), R('t2', 'Tall left, two on the right', beside(leaf(), tiers([1, 1]), 0.5)), R('2t', 'Two on the left, tall right', beside(tiers([1, 1]), leaf(), 0.5)), R('big-2', 'Big picture, two small below', tiers([1, 2], [2.2, 1]))],
  4: [R('1-2-1', 'Wide, two, wide', tiers([1, 2, 1])), R('2-2', 'Four even', tiers([2, 2])), R('1-3', 'Big picture, three small below', tiers([1, 3], [1.9, 1])), R('3-1', 'Three small above, big picture', tiers([3, 1], [1, 1.9])), R('1x4', 'Four wide strips', tiers([1, 1, 1, 1])), R('t3', 'Tall left, three on the right', beside(leaf(), tiers([1, 1, 1]), 0.52))],
  5: [R('1-2-2', 'Wide top, two pairs', tiers([1, 2, 2], [1.1, 1, 1])), R('2-1-2', 'Pair, wide, pair', tiers([2, 1, 2])), R('2-2-1', 'Two pairs, wide bottom', tiers([2, 2, 1], [1, 1, 1.1])), R('2-3', 'Two above, three below', tiers([2, 3], [1.25, 1])), R('1-1-3', 'Two strips, three below', tiers([1, 1, 3])), R('1-4', 'Big picture, four small below', tiers([1, 4], [2.4, 1]))],
  6: [R('2-2-2', 'Six even', tiers([2, 2, 2])), R('1-2-3', 'One, two, three', tiers([1, 2, 3], [1.15, 1, 1])), R('3-3', 'Two rows of three', tiers([3, 3])), R('1-3-2', 'Wide top, three, two', tiers([1, 3, 2])), R('2-3-1', 'Two, three, wide bottom', tiers([2, 3, 1])), R('1-2-2-1', 'Wide at both ends', tiers([1, 2, 2, 1]))],
  7: [R('2-3-2', 'Two, three, two', tiers([2, 3, 2])), R('1-3-3', 'Wide top, two rows of three', tiers([1, 3, 3], [1.2, 1, 1])), R('1-2-2-2', 'Wide top, three pairs', tiers([1, 2, 2, 2])), R('3-1-3', 'Three, wide, three', tiers([3, 1, 3], [1, 1.2, 1])), R('2-2-3', 'Two pairs, three below', tiers([2, 2, 3])), R('3-3-1', 'Two rows of three, wide bottom', tiers([3, 3, 1], [1, 1, 1.2]))],
  8: [R('2x4', 'Eight even', tiers([2, 2, 2, 2])), R('2-3-3', 'Two, then rows of three', tiers([2, 3, 3], [1.15, 1, 1])), R('3-2-3', 'Three, two, three', tiers([3, 2, 3])), R('3-3-2', 'Rows of three, then two', tiers([3, 3, 2], [1, 1, 1.15])), R('1-2-3-2', 'Wide top, two, three, two', tiers([1, 2, 3, 2]))],
  9: [R('3x3', 'Nine even', tiers([3, 3, 3])), R('1-2-3-3', 'Wide top, two, two rows of three', tiers([1, 2, 3, 3])), R('2-2-2-3', 'Three pairs, three below', tiers([2, 2, 2, 3])), R('3-1-2-3', 'Three, wide, two, three', tiers([3, 1, 2, 3])), R('2-3-2-2', 'Two, three, two pairs', tiers([2, 3, 2, 2]))],
};
const WIDE: Record<number, Ready[]> = {
  1: READY[1].map((r) => ({ ...r, name: 'One picture over both pages' })),
  2: [R('s1-1', 'Big picture, strip below', tiers([1, 1], [2, 1])), R('s2', 'A page each', tiers([2])), R('s1s', 'Strip above, big picture', tiers([1, 1], [1, 2]))],
  3: [R('s1-2', 'Big picture, two below', tiers([1, 2], [2, 1])), R('s2-1', 'Two above, big picture', tiers([2, 1], [1, 2])), R('s3', 'Three tall ones', tiers([3]))],
  4: [R('s1-3', 'Big picture, three below', tiers([1, 3], [2, 1])), R('s2-2', 'Four even', tiers([2, 2])), R('s3-1', 'Three above, big picture', tiers([3, 1], [1, 2]))],
  5: [R('s1-4', 'Big picture, four below', tiers([1, 4], [2, 1])), R('s2-3', 'Two above, three below', tiers([2, 3], [1.35, 1])), R('s4-1', 'Four above, big picture', tiers([4, 1], [1, 2]))],
  6: [R('s2-4', 'Two above, four below', tiers([2, 4], [1.35, 1])), R('s1-5', 'Big picture, five below', tiers([1, 5], [2.2, 1])), R('s3-3', 'Six even', tiers([3, 3]))],
};
/** Rows of two for a scroll, with a wide one where `alone` says. */
const pairs = (n: number, alone: 'first' | 'last'): Cell => {
  const rest = alone === 'first' ? n - 1 : n, two = Array.from({ length: Math.floor(rest / 2) }, () => 2), odd = rest % 2 ? [1] : [];
  return tiers(alone === 'first' ? [1, ...two, ...odd] : [...two, ...odd]);
};
const turned = (name: string): string => name.replace(/\b(left|right)\b/g, (x) => (x === 'left' ? 'right' : 'left'));
/** The ready-made layouts for this many panels, the usual one first. */
export function readyLayouts(n: number, spread = false, way: Way = 'ltr'): Ready[] {
  if (way === 'down') return [R('d1', 'One under another', autoCells(n, false, way)), ...(n > 1 ? [R('d2', 'Side by side in pairs', pairs(n, 'last'))] : []), ...(n > 3 ? [R('d1-2', 'A wide one, then pairs', pairs(n, 'first'))] : [])];
  const list = (spread ? WIDE[n] : READY[n]) ?? [R('auto', 'Even rows', autoCells(n, spread))];
  // In a book read from right to left the first panel is the one on the right.
  return way === 'rtl' ? list.map((x) => ({ ...x, name: turned(x.name) })) : list;
}
export const sameCells = (a: Cell | undefined, b: Cell | undefined): boolean => {
  if (!a || !b) return a === b;
  if (!a.k || !b.k) return !a.k && !b.k;
  const sa = a.k.reduce((n, c) => n + c.s, 0), sb = b.k.reduce((n, c) => n + c.s, 0);
  return a.d === b.d && a.k.length === b.k.length && a.k.every((c, i) => Math.abs(c.s / sa - b.k![i].s / sb) < 0.004 && sameCells(c, b.k![i]));
};

// ---------- changing the shape ----------
/** Takes out the panel at place `at` in reading order; its neighbours take its room. Null when it was the only one. */
export function dropLeaf(c: Cell, at: number): Cell | null {
  if (!c.k) return at === 0 ? null : c;
  const k: Cell[] = [];
  let i = at;
  for (const x of c.k) {
    const n = countCells(x);
    if (i >= 0 && i < n) { const y = dropLeaf(x, i); if (y) k.push(y); } else k.push(x);
    i -= n;
  }
  if (!k.length) return null;
  return k.length === 1 ? { ...k[0], s: c.s } : { ...c, k };
}
/** Puts `make(cell)` in place of the panel at `at`, joining a row into a row so shares stay simple. */
function atLeaf(c: Cell, at: number, make: (leaf: Cell) => Cell): Cell {
  if (!c.k) return at === 0 ? make(c) : c;
  const k: Cell[] = [];
  let i = at;
  for (const x of c.k) {
    const n = countCells(x);
    if (i >= 0 && i < n) {
      const y = atLeaf(x, i, make);
      if (y.d === c.d && y.k && !x.k) { const sum = y.k.reduce((t, z) => t + z.s, 0); k.push(...y.k.map((z) => ({ ...z, s: (z.s / sum) * x.s }))); } else k.push(y);
    } else k.push(x);
    i -= n;
  }
  return { ...c, k };
}
/** Makes two panels of the one at `at`. */
export const splitLeaf = (c: Cell, at: number, d: 'row' | 'col'): Cell => atLeaf(c, at, (x) => ({ s: x.s, d, k: [leaf(), leaf()] }));

/** Whether the panels at `at` and the next one stand in the same row or column, with nothing else in it. */
export function neighbours(c: Cell, at: number): boolean {
  if (!c.k) return false;
  let i = at;
  for (let j = 0; j < c.k.length; j++) {
    const n = countCells(c.k[j]);
    if (i < n) return i === n - 1 ? !c.k[j].k && !!c.k[j + 1] && !c.k[j + 1].k : neighbours(c.k[j], i);
    i -= n;
  }
  return false;
}
/** One panel where `at` and the next one stood. Side by side ones add their shares; others leave the second's room to its neighbours. */
export function joinLeaf(c: Cell, at: number): Cell {
  if (!c.k) return c;
  if (!neighbours(c, at)) return dropLeaf(c, at + 1) ?? c;
  let i = at;
  const k: Cell[] = [];
  for (let j = 0; j < c.k.length; j++) {
    const x = c.k[j], n = countCells(x);
    if (i >= 0 && i < n) {
      if (i === n - 1 && !x.k && c.k[j + 1] && !c.k[j + 1].k) { k.push(leaf(x.s + c.k[j + 1].s)); j++; } else k.push(joinLeaf(x, i));
      i = -1;
    } else { k.push(x); i -= n; }
  }
  return k.length === 1 ? { ...k[0], s: c.s } : { ...c, k };
}

// ---------- the layout a page has now ----------
/**
 * The cells for the panels a page has now. The stored layout was made for `plan.ids`: panels that
 * have gone give their room to their neighbours, new ones share their neighbour's, and an order
 * that changed keeps the shape. Nothing is stored here, so undoing in the script finds it as it was.
 */
export function cellsFor(plan: PagePlan | undefined, now: readonly string[], spread = false, way: Way = 'ltr'): Cell {
  const auto = () => autoCells(now.length, spread, way);
  if (!plan?.cells || !now.length || countCells(plan.cells) !== plan.ids.length) return auto();
  const live = new Set(now), kept = plan.ids.filter((id) => live.has(id));
  if (!kept.length || now.length - kept.length > Math.max(1, kept.length)) return auto();
  let c: Cell | null = plan.cells;
  for (let i = plan.ids.length - 1; i >= 0; i--) if (!live.has(plan.ids[i]) && c) c = dropLeaf(c, i);
  if (!c) return auto();
  const had = new Set(kept);
  now.forEach((id, i) => {
    if (had.has(id)) return;
    const near = Math.max(0, i - 1), r = place(c!, whole(pageWidth(spread), pageHeight(c!, way, 0)), 0)[near];
    c = splitLeaf(c!, near, r.w >= r.h * 1.15 ? 'row' : 'col');
  });
  return c;
}
const whole = (w: number, h: number): Rect => ({ x: EDGE, y: EDGE, w: w - 2 * EDGE, h: h - 2 * EDGE });
/** Where the cells of a row or a column stand, in order. With `rtl` a row begins at its right end. */
function slots(c: Cell, r: Rect, gap: number, rtl: boolean): Rect[] {
  const row = c.d === 'row', long = (row ? r.w : r.h) - gap * (c.k!.length - 1), sum = c.k!.reduce((n, x) => n + x.s, 0) || 1;
  let at = 0;
  return c.k!.map((x) => {
    const n = (long * x.s) / sum, box = row ? { ...r, x: rtl ? r.x + r.w - at - n : r.x + at, w: n } : { ...r, y: r.y + at, h: n };
    at += n + gap;
    return box;
  });
}
/** The panels' places in reading order, inside `r`, with `gap` between them. */
export function place(c: Cell, r: Rect, gap: number, rtl = false): Rect[] {
  if (!c.k) return [r];
  const at = slots(c, r, gap, rtl);
  return c.k.flatMap((x, i) => place(x, at[i], gap, rtl));
}
/** An edge between two cells that can be dragged: where it is, and which cells it parts. */
export interface Edge { path: number[]; i: number; d: 'row' | 'col'; r: Rect }
export function edges(c: Cell, r: Rect, gap: number, rtl = false, path: number[] = []): Edge[] {
  if (!c.k) return [];
  const row = c.d === 'row', at = slots(c, r, gap, rtl);
  return c.k.flatMap((x, i) => {
    const b = at[i], own = edges(x, b, gap, rtl, [...path, i]);
    return i === c.k!.length - 1 ? own : [...own, { path, i, d: c.d!, r: row ? { x: rtl ? b.x - gap : b.x + b.w, y: r.y, w: gap, h: r.h } : { x: r.x, y: b.y + b.h, w: r.w, h: gap } }];
  });
}
const least = (c: Cell, d: 'row' | 'col', gap: number): number => (!c.k ? LEAST : c.d === d ? c.k.reduce((n, x) => n + least(x, d, gap), gap * (c.k.length - 1)) : Math.max(...c.k.map((x) => least(x, d, gap))));
/** Moves an edge by `by` units to the right or down; nothing is ever made too small to draw in. */
export function dragEdge(c: Cell, e: Pick<Edge, 'path' | 'i'>, by: number, spread = false, gap = GUTTERS.usual, way: Way = 'ltr'): Cell {
  const rtl = way === 'rtl';
  const go = (x: Cell, r: Rect, path: number[]): Cell => {
    if (!x.k) return x;
    const row = x.d === 'row', long = (row ? r.w : r.h) - gap * (x.k.length - 1), sum = x.k.reduce((n, y) => n + y.s, 0) || 1, size = x.k.map((y) => (long * y.s) / sum);
    if (path.length) {
      const box = slots(x, r, gap, rtl)[path[0]];
      return { ...x, k: x.k.map((y, i) => (i === path[0] ? go(y, box, path.slice(1)) : y)) };
    }
    const { i } = e, lo = least(x.k[i], x.d!, gap) - size[i], hi = size[i + 1] - least(x.k[i + 1], x.d!, gap);
    if (lo > hi) return x;
    const d = Math.min(hi, Math.max(lo, row && rtl ? -by : by));
    size[i] += d; size[i + 1] -= d;
    return { ...x, k: x.k.map((y, k) => ({ ...y, s: Math.round((size[k] / long) * 10000) / 10000 })) };
  };
  return go(c, whole(pageWidth(spread), pageHeight(c, way, gap)), e.path);
}

export interface PlacedPanel { id: string; r: Rect; inset: boolean; bleed: boolean }
export interface Plan { w: number; h: number; way: Way; panels: PlacedPanel[]; cells: Cell; /** The panels in the cells, in order (those over the page are not). */ inCells: string[]; gap: number; edges: Edge[] }
/** Everything a page's picture needs: each panel's place, whatever the script and the stored plan say. */
export function planPage(ids: readonly string[], plan: ComicPlan | undefined, pageId: string, spread: boolean): Plan {
  const mine = plan?.pages[pageId], way = pageWay(plan, pageId), rtl = way === 'rtl';
  // A scroll has no facing pages, so nothing in it goes over two.
  if (way === 'down') spread = false;
  const w = pageWidth(spread), gap = GUTTERS[mine?.gutter ?? 'usual'];
  const over = (id: string) => !!plan?.panels[id]?.inset;
  // The first panel always stands on the page itself: something has to be under the others.
  const inCells = ids.filter((id, i) => !(over(id) && i > 0));
  const cells = cellsFor(mine, inCells, spread, way), h = pageHeight(cells, way, gap), box = whole(w, h), rects = inCells.length ? place(cells, box, gap, rtl) : [];
  const at = new Map(inCells.map((id, i) => [id, rects[i]]));
  const panels = ids.map((id): PlacedPanel => {
    const p = plan?.panels[id], r = at.get(id);
    if (!r) { const q = p!.inset!; return { id, inset: true, bleed: false, r: { x: q.x * w, y: q.y * h, w: q.w * w, h: q.h * h } }; }
    if (!p?.bleed) return { id, inset: false, bleed: false, r };
    const near = (a: number, b: number) => Math.abs(a - b) < 2;
    const x0 = near(r.x, box.x) ? 0 : r.x, y0 = near(r.y, box.y) ? 0 : r.y, x1 = near(r.x + r.w, box.x + box.w) ? w : r.x + r.w, y1 = near(r.y + r.h, box.y + box.h) ? h : r.y + r.h;
    return { id, inset: false, bleed: true, r: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  });
  return { w, h, way, panels, cells, inCells, gap, edges: inCells.length ? edges(cells, box, gap, rtl) : [] };
}
/** Whether the panel's edge touches the margin anywhere, so it could run to the edge of the paper. */
export function atMargin(p: Plan, id: string): boolean {
  const i = p.inCells.indexOf(id);
  if (i < 0) return false;
  const box = whole(p.w, p.h), r = place(p.cells, box, p.gap, p.way === 'rtl')[i], near = (a: number, b: number) => Math.abs(a - b) < 2;
  return near(r.x, box.x) || near(r.y, box.y) || near(r.x + r.w, box.x + box.w) || near(r.y + r.h, box.y + box.h);
}

// ---------- drawings ----------
export interface Drawing { w: number; h: number; strokes: Stroke[] }
/** How a drawing made in one shape stands in another: as large as it fits, in the middle, never stretched. */
export function fitIn(w: number, h: number, r: { w: number; h: number }): { k: number; x: number; y: number } {
  const k = Math.min(r.w / (w || 1), r.h / (h || 1));
  return { k, x: (r.w - w * k) / 2, y: (r.h - h * k) / 2 };
}
const near1 = (v: number) => Math.round(v * 10) / 10;
export const moveStrokes = (strokes: readonly Stroke[], k: number, x: number, y: number): Stroke[] =>
  strokes.map((s) => ({ ...s, size: Math.round(s.size * k * 100) / 100, pts: s.pts.map((v, i) => (i % 3 === 0 ? near1(v * k + x) : i % 3 === 1 ? near1(v * k + y) : v)) }));
/** The drawing in the measure of the panel it stands in now, ready to be drawn on. */
export function rebase(d: Drawing, r: { w: number; h: number }): Drawing {
  if (Math.abs(d.w - r.w) < 1 && Math.abs(d.h - r.h) < 1) return d;
  const { k, x, y } = fitIn(d.w, d.h, r);
  return { w: r.w, h: r.h, strokes: moveStrokes(d.strokes, k, x, y) };
}
/** Two panels' drawings in the one panel that took both their places. */
export function joinDrawings(a: Drawing | undefined, ra: Rect, b: Drawing | undefined, rb: Rect, into: Rect): Drawing {
  const part = (d: Drawing | undefined, r: Rect): Stroke[] => (d ? moveStrokes(rebase(d, r).strokes, 1, r.x - into.x, r.y - into.y) : []);
  return { w: into.w, h: into.h, strokes: [...part(a, ra), ...part(b, rb)] };
}

// ---------- changing and carrying the plan ----------
export const emptyPlan = (): ComicPlan => ({ pages: {}, panels: {} });
/** Nothing in it: the script leaves it out. */
export const orNone = (p: ComicPlan): ComicPlan | undefined => (p.dir || Object.keys(p.pages).length || Object.keys(p.panels).length ? p : undefined);
const without = <T,>(o: Record<string, T>, id: string): Record<string, T> => { const c = { ...o }; delete c[id]; return c; };
/** Whether there is anything to keep about a page. */
export const pageHolds = (p: Partial<PagePlan>): boolean => !!(p.cells || p.gutter || p.dir || p.step || p.art);
export function setPage(p: ComicPlan | undefined, id: string, change: Partial<Omit<PagePlan, 'rev' | 'updatedAt'>>, at: string): ComicPlan {
  const plan = p ?? emptyPlan(), old = plan.pages[id], next: PagePlan = { ...(old ?? { ids: [] }), ...change, rev: (old?.rev ?? 0) + 1, updatedAt: at };
  if (!next.cells) { delete next.cells; next.ids = []; }
  for (const k of ['gutter', 'dir', 'step', 'art'] as const) if (!next[k]) delete next[k];
  return { ...plan, pages: pageHolds(next) ? { ...plan.pages, [id]: next } : without(plan.pages, id) };
}
export function setPanel(p: ComicPlan | undefined, id: string, change: Partial<Omit<PanelPlan, 'rev' | 'updatedAt'>>, at: string): ComicPlan {
  const plan = p ?? emptyPlan(), old = plan.panels[id], next: PanelPlan = { ...old, ...change, rev: (old?.rev ?? 0) + 1, updatedAt: at };
  if (next.says && !Object.keys(next.says).length) next.says = undefined;
  for (const k of ['sketchId', 'bleed', 'inset', 'says'] as const) if (!next[k]) delete next[k];
  return { ...plan, panels: next.sketchId || next.bleed || next.inset || next.says ? { ...plan.panels, [id]: next } : without(plan.panels, id) };
}
/**
 * The same plan for a copy of some lines (a take, a duplicated page): `ids` says which line each
 * new one is a copy of. A drawing is shared by both until one of them is drawn on.
 */
export function carryPlan(p: ComicPlan | undefined, ids: ReadonlyMap<string, string>, page?: { from: string; to: string }): ComicPlan | undefined {
  if (!p) return p;
  const pages = { ...p.pages }, panels = { ...p.panels }, to = (id: string) => ids.get(id) ?? id;
  let any = false;
  if (page && p.pages[page.from]) { const q = p.pages[page.from]; pages[page.to] = { ...q, ids: q.ids.map(to) }; any = true; }
  for (const [old, id] of ids) {
    const q = p.panels[old];
    if (!q || old === id) continue;
    panels[id] = { ...q, ...(q.says ? { says: Object.fromEntries(Object.entries(q.says).map(([k, v]) => [to(k), v])) } : {}) };
    any = true;
  }
  return any ? { ...p, pages, panels } : p;
}
export const artIds = (p: ComicPlan | undefined): string[] => [...new Set(Object.values(p?.pages ?? {}).map((x) => x.art?.id).filter((x): x is string => !!x))];
/** How many panels use this drawing: one shared by a copy is copied before it is drawn on. */
export const usersOf = (p: ComicPlan | undefined, sketchId: string): number => Object.values(p?.panels ?? {}).filter((x) => x.sketchId === sketchId).length;
export const sketchIds = (p: ComicPlan | undefined): string[] => [...new Set(Object.values(p?.panels ?? {}).map((x) => x.sketchId).filter((x): x is string => !!x))];

// ---------- the direction of the book ----------
/** Whether the writer has shaped a page or drawn on it, so that changing the direction must not touch it without asking. */
export const workedOn = (plan: ComicPlan | undefined, p: { id: string; ids: readonly string[] }): boolean =>
  !!plan?.pages[p.id]?.cells || p.ids.some((id) => { const x = plan?.panels[id]; return !!x && !!(x.inset || x.says || x.sketchId); });
/** One page laid out in another direction. Its rows run the other way by themselves; a small panel over the page changes sides with them. */
function turnOne(plan: ComicPlan, p: { id: string; ids: readonly string[] }, dir: 'ltr' | 'rtl' | undefined, to: Way, at: string): ComicPlan {
  const from = pageWay(plan, p.id), old = plan.pages[p.id];
  let out = plan;
  if (old && (old.dir !== dir || (to === 'down' && from !== 'down' && old.cells))) out = setPage(out, p.id, { dir, ...(to === 'down' && from !== 'down' ? { cells: undefined } : {}) }, at);
  else if (!old && dir) out = setPage(out, p.id, { dir }, at);
  if (from === to) return out;
  for (const id of p.ids) {
    const q = plan.panels[id]?.inset;
    // In a scroll every panel has a place of its own.
    if (q) out = setPanel(out, id, { inset: to === 'down' ? undefined : from === 'down' ? q : { ...q, x: Math.round((1 - q.x - q.w) * 10000) / 10000 } }, at);
  }
  return out;
}
/**
 * The plan with the whole book read another way. Pages in the usual layout follow by themselves.
 * With `all` the pages that were shaped or drawn on follow too; without it each of them keeps the
 * direction it was made in, and looks just as it did. A page made for a scroll has no paper to keep
 * its shape on, so on the way back to a book it always follows.
 */
export function turnBook(plan: ComicPlan | undefined, pages: readonly { id: string; ids: readonly string[] }[], to: Way, all: boolean, at: string): ComicPlan {
  const was = plan ?? emptyPlan();
  let out = was;
  for (const p of pages) {
    const from = pageWay(was, p.id), stay = !all && from !== to && from !== 'down' && workedOn(was, p);
    out = turnOne(out, p, stay ? from : undefined, stay ? from : to, at);
  }
  const next: ComicPlan = { ...out };
  if (to === 'ltr') delete next.dir; else next.dir = to;
  return next;
}
/** One page made to follow the book's direction, or kept in its own. */
export function turnPage(plan: ComicPlan | undefined, p: { id: string; ids: readonly string[] }, at: string): ComicPlan {
  const was = plan ?? emptyPlan();
  return turnOne(was, p, undefined, wayOf(was), at);
}

// ---------- the book ----------
/** What lies open before the reader: a left page and a right one, or a spread over both. In a scroll, one stretch of it. */
export interface Opening<T> { left?: T; right?: T; spread?: T; one?: T }
/** What is open, in the order it is read. */
export const inOrder = <T,>(o: Opening<T>, way: Way): T[] => [o.one, o.spread, ...(way === 'rtl' ? [o.right, o.left] : [o.left, o.right])].filter((x): x is T => x !== undefined);
/**
 * The pages as the bound book shows them: page one alone on the side the book opens to, then an even
 * page beside the odd one after it. From left to right the even one is on the left.
 */
export function openings<T extends { n: number; spread: boolean }>(pages: readonly T[], way: Way = 'ltr'): Opening<T>[] {
  if (way === 'down') return pages.map((one) => ({ one }));
  if (way === 'rtl') return openings(pages).map(({ left, right, spread }) => ({ ...(right ? { left: right } : {}), ...(left ? { right: left } : {}), ...(spread ? { spread } : {}) }));
  const out: Opening<T>[] = [];
  for (const p of pages) {
    const last = out[out.length - 1];
    if (p.spread) out.push({ spread: p });
    else if (p.n % 2 === 0) out.push({ left: p });
    else if (last?.left && !last.right && last.left.n === p.n - 1) last.right = p;
    else out.push({ right: p });
  }
  return out;
}

// ---------- repair ----------
type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const share = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10000) / 10000)) : null);
function tidyCell(raw: unknown, depth = 0): Cell | null {
  if (!isObj(raw)) return null;
  const s = share(raw.s, 0.0001, 10000) ?? 1;
  if (!Array.isArray(raw.k)) return { s };
  if (depth > 8 || (raw.d !== 'row' && raw.d !== 'col')) return null;
  const k = raw.k.map((x) => tidyCell(x, depth + 1));
  if (k.length < 2 || k.length > 60 || k.some((x) => !x)) return null;
  return { s, d: raw.d, k: k as Cell[] };
}
/** A plan read from a save, a backup or sync, with anything odd left out. What belongs to a panel that is not in the script is kept: a take or an undo may bring it back. */
export function tidyPlan(raw: unknown, safeId: (id: string) => string, at: string): ComicPlan | undefined {
  if (!isObj(raw)) return undefined;
  const out = emptyPlan();
  if (raw.dir === 'rtl' || raw.dir === 'down') out.dir = raw.dir;
  const stamp = (o: Loose) => ({ rev: typeof o.rev === 'number' && o.rev > 0 ? Math.floor(o.rev) : 1, updatedAt: typeof o.updatedAt === 'string' && o.updatedAt ? o.updatedAt : at });
  if (isObj(raw.pages)) for (const [id, p] of Object.entries(raw.pages)) {
    if (!isObj(p) || !id) continue;
    const ids = (Array.isArray(p.ids) ? p.ids : []).filter((x): x is string => typeof x === 'string' && !!x).map(safeId), cells = tidyCell(p.cells), next: PagePlan = { ids: [], ...stamp(p) };
    if (cells && ids.length && new Set(ids).size === ids.length && countCells(cells) === ids.length) { next.cells = cells; next.ids = ids; }
    if (p.gutter === 'none' || p.gutter === 'thin' || p.gutter === 'wide') next.gutter = p.gutter;
    if (p.dir === 'ltr' || p.dir === 'rtl') next.dir = p.dir;
    if (p.step !== 'script' && (STEPS as readonly unknown[]).includes(p.step)) next.step = p.step as PagePlan['step'];
    if (isObj(p.art) && typeof p.art.id === 'string' && p.art.id) next.art = { id: p.art.id, name: typeof p.art.name === 'string' ? p.art.name.slice(0, 80) : '' };
    if (pageHolds(next)) out.pages[safeId(id)] = next;
  }
  if (isObj(raw.panels)) for (const [id, p] of Object.entries(raw.panels)) {
    if (!isObj(p) || !id) continue;
    const next: PanelPlan = stamp(p);
    if (typeof p.sketchId === 'string' && p.sketchId) next.sketchId = p.sketchId;
    if (p.bleed === true) next.bleed = true;
    if (isObj(p.inset)) {
      const w = share(p.inset.w, 0.08, 1), h = share(p.inset.h, 0.05, 1), x = share(p.inset.x, 0, 1 - (w ?? 0)), y = share(p.inset.y, 0, 1 - (h ?? 0));
      if (w !== null && h !== null && x !== null && y !== null) next.inset = { x, y, w, h };
    }
    if (isObj(p.says)) {
      const says: Record<string, Spot> = {};
      for (const [k, v] of Object.entries(p.says)) {
        if (!isObj(v) || !k) continue;
        const x = share(v.x, -1, 2), y = share(v.y, -1, 2), tx = share(v.tx, -1, 2), ty = share(v.ty, -1, 2);
        if (x !== null && y !== null) says[safeId(k)] = { x, y, ...(tx !== null && ty !== null ? { tx, ty } : {}) };
      }
      if (Object.keys(says).length) next.says = says;
    }
    if (next.sketchId || next.bleed || next.inset || next.says) out.panels[safeId(id)] = next;
  }
  return orNone(out);
}
