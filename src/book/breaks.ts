// Breaking a paragraph into lines. For a printed book all the lines of a paragraph are weighed
// together, so that the spaces come out even from the first line to the last: every way of breaking it
// is scored, and the best one taken (the method of Knuth and Plass, 1981). A typed manuscript is
// broken as a typewriter would, line by line, and never divides a word. Pure.
import type { Letters, Look } from './type';

export interface Piece { t: string; look: Look; /** Underlined. */ u?: true }
/** Between two boxes: a space, a place where the word may be divided, or a place after a dash where the line may end. */
type Gap = 'space' | 'hyphen' | 'dash';
interface Box { pieces: Piece[]; w: number; /** What comes after it. */ gap: Gap | null }
export interface Broken {
  /** Words and the spaces between them, in order. */
  pieces: Piece[];
  /** What the line measures with ordinary spaces, and how many spaces it has. */
  w: number; spaces: number;
  /** The last line of its paragraph, or one that ends where the writer broke it. */
  last: boolean;
}
export interface BreakOptions {
  size: number;
  /** The width of the first line and of the others, in the same measure as `size`. */
  first: number; width: number;
  /** Where a word may be divided: how many letters each part has. Left out, no word is divided. */
  divide?: (word: string) => number[];
  /** False: line by line, ragged at the right. */
  even: boolean;
}

/** Words and gaps. A mark of emphasis may begin inside a word, so a box can hold several pieces. */
function boxes(pieces: readonly Piece[], type: Letters, o: BreakOptions): Box[] {
  const out: Box[] = [];
  let cur: Piece[] = [];
  const close = (gap: Gap | null) => {
    if (cur.length) out.push({ pieces: cur, w: cur.reduce((n, p) => n + type.shape(p.t, p.look).w, 0) * o.size, gap });
    else if (gap === 'space' && out.length) out[out.length - 1].gap = 'space';
    cur = [];
  };
  for (const p of pieces) {
    for (const word of p.t.split(/( +)/)) {
      if (!word) continue;
      if (word[0] === ' ') { close('space'); continue; }
      // After a hyphen or a dash inside a word the line may end.
      for (const bit of word.split(/(?<=[\p{L}\p{N}’”"'.,!?…)][-–—/]+)(?=[\p{L}\p{N}“"'‘(])/u)) {
        const cuts = o.divide && /^[^\p{L}]*[\p{L}\u00ad’]{5,}[^\p{L}]*$/u.test(bit) ? o.divide(bit) : [];
        let at = 0;
        for (const n of cuts) { cur.push({ ...p, t: bit.slice(at, at + n) }); at += n; if (at < bit.length) close('hyphen'); }
        if (at < bit.length) cur.push({ ...p, t: bit.slice(at) });
        if (/[-–—/]$/.test(bit) && bit.length > 1) close('dash');
      }
    }
  }
  close(null);
  if (out.length) out[out.length - 1].gap = null;
  return out;
}

/** The pieces of the boxes from a to z (not z) as one line, with neighbours of the same look joined. */
function line(list: readonly Box[], a: number, z: number, type: Letters, o: BreakOptions): Broken {
  const pieces: Piece[] = [];
  let spaces = 0;
  const put = (p: Piece, joined: boolean) => { const l = pieces[pieces.length - 1]; if (l && joined && l.look === p.look && !!l.u === !!p.u) l.t += p.t; else pieces.push({ ...p }); };
  for (let k = a; k < z; k++) {
    list[k].pieces.forEach((p) => put(p, true));
    const last = list[k].pieces[list[k].pieces.length - 1];
    if (k < z - 1) { if (list[k].gap === 'space') { put({ ...last, t: ' ' }, true); spaces++; } } else if (list[k].gap === 'hyphen' && z < list.length) put({ ...last, t: '-' }, true);
  }
  return { pieces, w: pieces.reduce((n, p) => n + type.width(p.t, p.look), 0) * o.size, spaces, last: z >= list.length };
}

/** A box wider than the line (a web address, a row of letters) is cut where it must be. */
function cutWide(list: Box[], type: Letters, o: BreakOptions): Box[] {
  const room = Math.min(o.first, o.width);
  if (!list.some((b) => b.w > room)) return list;
  return list.flatMap((b) => {
    if (b.w <= room) return [b];
    const out: Box[] = [];
    let cur: Piece[] = [], w = 0;
    for (const p of b.pieces) for (const c of p.t) {
      const cw = type.shape(c, p.look).w * o.size;
      if (w + cw > room && cur.length) { out.push({ pieces: cur, w, gap: 'dash' }); cur = []; w = 0; }
      const l = cur[cur.length - 1];
      if (l && l.look === p.look && !!l.u === !!p.u) l.t += c; else cur.push({ ...p, t: c });
      w += cw;
    }
    if (cur.length) out.push({ pieces: cur, w, gap: b.gap });
    return out;
  });
}

function ragged(list: Box[], type: Letters, o: BreakOptions): number[] {
  const sp = type.shape(' ', 'r').w * o.size, at: number[] = [];
  let w = 0, from = 0;
  list.forEach((b, k) => {
    const add = k > from && list[k - 1].gap === 'space' ? sp : 0, room = at.length ? o.width : o.first;
    if (k > from && w + add + b.w > room + 0.01) { at.push(k); from = k; w = b.w; } else w += add + b.w;
  });
  return [...at, list.length];
}

interface Node { at: number; line: number; fit: number; cost: number; total: number; spaces: number; hyphen: boolean; prev: Node | null }
/** The breaks with the lowest cost, or null when no way keeps every line under `most`: how far a space may be stretched. */
function even(list: Box[], type: Letters, o: BreakOptions, most: number, divide: boolean): number[] | null {
  const sp = type.shape(' ', 'r').w * o.size, stretch = sp * 0.5, shrink = sp * 0.3, hy = type.shape('-', 'r').w * o.size;
  let live: Node[] = [{ at: 0, line: 0, fit: 1, cost: 0, total: 0, spaces: 0, hyphen: false, prev: null }], w = 0, n = 0;
  for (let k = 1; k <= list.length; k++) {
    const b = list[k - 1], end = k === list.length;
    w += b.w;
    const may = end || (b.gap === 'hyphen' ? divide : true);
    const keep: Node[] = [];
    const best: (Node | null)[] = [null, null, null, null];
    for (const a of live) {
      const room = a.line ? o.width : o.first, natural = w - a.total + (n - a.spaces) * sp + (b.gap === 'hyphen' && !end ? hy : 0), gaps = n - a.spaces;
      const over = natural - room;
      let r: number;
      if (over > 0) r = gaps ? -over / (gaps * shrink) : -Infinity; else r = end ? 0 : gaps ? -over / (gaps * stretch) : over > -0.5 ? 0 : Infinity;
      // Once a line is too full to shrink, no later break can start from there.
      if (r >= -1 || natural - (b.gap === 'hyphen' ? hy : 0) - gaps * shrink <= room) keep.push(a);
      if (!may || r < -1 || r > most) continue;
      const bad = 100 * Math.min(1000, Math.abs(r) ** 3), pen = !end && b.gap === 'hyphen' ? 60 : !end && b.gap === 'dash' ? 15 : 0, fit = r < -0.5 ? 0 : r <= 0.5 ? 1 : r <= 1 ? 2 : 3;
      let cost = a.cost + (10 + bad + pen) ** 2;
      if (Math.abs(fit - a.fit) > 1) cost += 10000;
      if (a.hyphen && b.gap === 'hyphen' && !end) cost += a.prev?.hyphen ? 1e7 : 12000;
      if (end) {
        // A last line that is only the end of a divided word, or a scrap shorter than the indent, looks like a slip.
        if (a.hyphen) cost += 15000;
        if (a.line && natural < o.size * 2.2) cost += 20000;
      }
      if (!best[fit] || cost < best[fit]!.cost) best[fit] = { at: k, line: a.line + 1, fit, cost, total: w, spaces: n + (b.gap === 'space' ? 1 : 0), hyphen: b.gap === 'hyphen' && !end, prev: a };
    }
    live = [...keep, ...best.filter((x): x is Node => !!x)];
    if (end) { const done = best.filter((x): x is Node => !!x).sort((x, y) => x.cost - y.cost)[0]; if (!done) return null; const out: number[] = []; for (let x: Node | null = done; x && x.prev; x = x.prev) out.unshift(x.at); return out; }
    if (!live.length) return null;
    if (b.gap === 'space') n++;
  }
  return null;
}

export function breakLines(pieces: readonly Piece[], type: Letters, o: BreakOptions): Broken[] {
  const list = cutWide(boxes(pieces, type, o), type, o);
  if (!list.length) return [];
  let at: number[] | null = null;
  if (o.even) at = even(list, type, o, 1.6, false) ?? (o.divide ? even(list, type, o, 2.2, true) ?? even(list, type, o, 5, true) : null) ?? even(list, type, o, 1000, true);
  at ??= ragged(list, type, o);
  return at.map((z, k) => line(list, k ? at![k - 1] : 0, z, type, o));
}
