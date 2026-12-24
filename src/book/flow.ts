// Filling pages with lines. The two pages of an opening end at the same height wherever that can be done, no page starts
// with the last line of a paragraph or ends with the first line of one, and a heading or a break never
// stands alone at the foot. Every way of cutting a chapter into pages is weighed and the best one
// taken. Pure: it knows rows and heights, nothing of letters.

export interface Row {
  /** Lines of the page it takes. */
  h: number;
  /** Air: left out where it would stand first or last on a page. */
  air?: true;
  /** What it costs to end a page after this row: 0 anywhere fair, more where it looks poor, Infinity never. */
  end: number;
  /** A page starts here, whatever room is left. */
  fresh?: true;
}
/** Marks of a paragraph's rows, for `end`: never after its first line or before its last. */
export function paragraphEnds(lines: number): number[] {
  // A paragraph of three has no fair place inside it; one of four or more has every place but the first and the last.
  return Array.from({ length: lines }, (_, k) => (k === lines - 1 ? 0 : k === 0 || k === lines - 2 ? Infinity : 4));
}
export interface Cut { from: number; to: number; /** Lines used. */ depth: number }
interface State { row: number; pages: number; cost: number; /** What the page on the left of this opening was filled to, while the right one is still open. */ left: number | null; prev: State | null; cut: Cut | null }

/**
 * Cuts rows into pages of `room` lines. `right` tells whether the first page is a right-hand one.
 * A page may be a line short where that saves a stray line, but then so is the one it faces.
 */
export function cutPages(rows: readonly Row[], room: number, right: boolean): Cut[] {
  if (!rows.length) return [];
  const n = rows.length, at = new Map<number, Map<string, State>>();
  const put = (s: State) => { const m = at.get(s.row) ?? new Map<string, State>(), k = `${s.pages % 2}|${s.left ?? ''}`, old = m.get(k); if (!old || s.cost < old.cost) m.set(k, s); at.set(s.row, m); };
  put({ row: 0, pages: 0, cost: 0, left: null, prev: null, cut: null });
  let end: State | null = null;
  for (let r = 0; r < n; r++) {
    const states = at.get(r);
    if (!states) continue;
    at.delete(r);
    // The page that starts here: past the air, then every place it could end.
    let a = r;
    while (a < n && rows[a].air) a++;
    if (a >= n) { for (const s of states.values()) if (!end || s.cost < end.cost) end = s; continue; }
    const stops: { to: number; next: number; depth: number; cost: number }[] = [];
    let used = 0;
    for (let k = a; k < n; k++) {
      if (k > a && rows[k].fresh) { stops.push({ to: k, next: k, depth: -1, cost: 0 }); break; }
      if (used + rows[k].h > room && !rows[k].air && used) break;
      used += rows[k].h;
      if (rows[k].air) continue;
      const solid = used;
      let next = k + 1;
      while (next < n && rows[next].air) next++;
      if (next >= n) { stops.push({ to: k + 1, next: n, depth: -1, cost: solid < 4 && a > 0 ? 400 : 0 }); break; }
      // Air at the foot is part of the page: a page that ends just before it is not a short one.
      const foot = Math.min(room, solid + rows.slice(k + 1, next).reduce((m, x) => m + x.h, 0)), short = room - foot;
      const bad = Number.isFinite(rows[k].end) ? rows[k].end : 1e6;
      stops.push({ to: k + 1, next, depth: foot, cost: bad + (short === 0 ? 0 : short === 1 ? 30 : short === 2 ? 220 : 1500 * short * short) });
    }
    const most = Math.max(...stops.map((s) => (s.depth < 0 ? room : s.depth)));
    for (const s of states.values()) {
      const isRight = (s.pages % 2 === 0) === right;
      for (const p of stops) {
        if (p.depth >= 0 && p.depth < most - 6) continue;
        // A chapter's last page, or one the writer ended, may stop where it likes.
        const uneven = isRight && s.left !== null && p.depth >= 0 && p.depth !== s.left ? 400 * Math.abs(p.depth - s.left) : 0;
        const next: State = { row: p.next, pages: s.pages + 1, cost: s.cost + p.cost + uneven, left: isRight ? null : p.depth >= 0 ? p.depth : null, prev: s, cut: { from: a, to: p.to, depth: p.depth < 0 ? solidOf(rows, a, p.to) : p.depth } };
        if (p.next >= n) { if (!end || next.cost < end.cost) end = next; } else put(next);
      }
    }
  }
  const out: Cut[] = [];
  for (let s = end; s?.cut; s = s.prev) out.unshift(s.cut);
  return out;
}
const solidOf = (rows: readonly Row[], a: number, z: number): number => { let n = 0; for (let k = a; k < z; k++) n += rows[k].h; return n; };

/** The same for a typed manuscript: every page is filled, and only a heading or a break is kept from the foot. */
export function fillPages(rows: readonly Row[], room: number): Cut[] {
  const out: Cut[] = [];
  let a = 0;
  while (a < rows.length) {
    while (a < rows.length && rows[a].air) a++;
    if (a >= rows.length) break;
    let k = a, used = 0;
    while (k < rows.length && (k === a || (!rows[k].fresh && used + rows[k].h <= room))) used += rows[k++].h;
    let z = k;
    if (k < rows.length && !rows[k].fresh) while (z > a + 1 && rows[z - 1].end === Infinity) z--;
    if (z === a + 1 && rows[a].end === Infinity) z = k;
    out.push({ from: a, to: z, depth: used });
    a = z;
  }
  return out;
}
