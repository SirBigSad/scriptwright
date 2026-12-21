// Page counting: lays the script out the way a printed screenplay is, one row per printed line.
// Pure and deterministic. The page view, the PDF and every page number read this one result.
//
// Courier Prime 12 pt: 10 letters to the inch, 6 lines to the inch.
import { toRuns } from '../formats/emphasis';
import type { Block, BlockType, Paper } from '../model/ast';
import { PRINTED, UPPER, contd as findContd, letters } from '../model/rules';

/** Lines of text on a page: 9 inches on US Letter (1 inch top and bottom), a little more on A4. */
export const LINES: Record<Paper, number> = { letter: 54, a4: 58 };
/** The paper in inches. */
export const PAPER: Record<Paper, { w: number; h: number }> = { letter: { w: 8.5, h: 11 }, a4: { w: 8.27, h: 11.69 } };

type Printed = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot';

/** How many letters fit on a line of each element. */
export const WIDTH: Record<Printed, number> = { scene: 60, action: 60, character: 38, paren: 25, dialogue: 35, transition: 20, shot: 60 };
/** Blank lines above each element (none at the top of a page). */
export const SPACE: Record<Printed, number> = { scene: 2, action: 1, character: 1, paren: 0, dialogue: 0, transition: 1, shot: 2 };
/** In a dual dialogue column. */
export const DUAL_WIDTH: Record<'character' | 'paren' | 'dialogue', number> = { character: 24, paren: 22, dialogue: 28 };

/** Where each element starts, in inches from the left edge of the paper. Transitions end at `right`. */
export const LAYOUT = {
  scene: 1.5, action: 1.5, shot: 1.5, character: 3.7, paren: 3.1, dialogue: 2.5, more: 3.7,
  /** The right edge of the text: one inch from the right edge of US Letter. */
  right: 7.5,
  dual: [
    { character: 2.5, paren: 2.0, dialogue: 1.5 },
    { character: 5.6, paren: 5.1, dialogue: 4.6 },
  ],
} as const;

export interface Cell { kind: 'character' | 'paren' | 'dialogue'; text: string; blockId: string }

export interface Row {
  kind: Printed | 'blank' | 'more' | 'dual';
  text: string;
  /** A centred line (written > LIKE THIS <). */
  center?: boolean;
  /** The block this line belongs to; null for blank lines and (MORE). */
  blockId: string | null;
  /** A dual row: the line in the left column and in the right (either may be missing). */
  l?: Cell | null;
  r?: Cell | null;
}

export interface Page {
  /** 1, 2, 3 in order. */
  n: number;
  /** What is printed: "12", or "12A" for a page added after the pages were locked. */
  label: string;
  rows: Row[];
}

export interface PageLayout {
  pages: Page[];
  /** Block id → the page (n) it starts on. */
  start: Map<string, number>;
  /** Block id → the page its second part starts on, when it was split. */
  split: Map<string, number>;
  /** Block id → lines it uses, with the space above it. */
  used: Map<string, number>;
  perPage: number;
  /** Cues that print with (CONT'D). */
  contd: Set<string>;
  locked: boolean;
}

export interface PaginateOptions {
  paper?: Paper;
  /** Locked page starts (see Script.lockedPages). */
  lock?: (string | null)[];
  /** False switches the automatic (CONT'D) off. */
  contd?: boolean;
}

/** Breaks text into lines of at most w letters, at spaces where it can. Keeps line breaks the writer typed. */
export function wrap(text: string, w: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (let wd of para.split(/ +/)) {
      if (!wd) continue;
      while (wd.length > w) {
        if (line) { out.push(line); line = ''; }
        out.push(wd.slice(0, w));
        wd = wd.slice(w);
      }
      if (!wd) continue;
      if (!line) line = wd;
      else if (line.length + 1 + wd.length <= w) line += ' ' + wd;
      else { out.push(line); line = wd; }
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

/** The printed text of a block: upper case where the page wants it, brackets round a parenthetical. */
const CENTERED = /^>\s*([\s\S]*?)\s*<$/;

export function printed(b: Block, cont = false): string {
  let x = b.type === 'action' ? b.text.replace(CENTERED, '$1') : b.text;
  x = x.replace(/\[\[[\s\S]*?\]\]/g, '');
  // The same reading of *emphasis* as everywhere else, so a stray asterisk never eats words.
  x = toRuns(x).map((r) => r.text).join('').replace(/\s+$/, '');
  if (b.type === 'character') { x = x.replace(/\^\s*$/, '').trimEnd().toUpperCase(); if (cont) x += " (CONT'D)"; }
  else if (UPPER[b.type]) x = x.toUpperCase();
  if (b.type === 'paren') {
    x = x.trim();
    if (x && x[0] !== '(') x = '(' + x;
    if (x && x[x.length - 1] !== ')') x += ')';
  }
  return x;
}

const ENDS_SENTENCE = /[.?!]["')\]]?$/;

/** Where lines may be split: the largest k in [min, max] whose line k-1 ends a sentence, or max. */
function bestSplit(lines: string[], min: number, max: number): number {
  for (let k = max; k >= min; k--) if (ENDS_SENTENCE.test(lines[k - 1])) return k;
  return max;
}

interface Part { id: string; type: Printed; lines: string[]; cue?: string; center?: boolean }
type Unit =
  | { kind: Printed; parts: Part[] }
  | { kind: 'talk'; parts: Part[] }
  | { kind: 'dual'; parts: Part[]; cols: [Cell[], Cell[]] }
  | { kind: 'break'; parts: Part[] };

// Wrapped lines per block object. Blocks are never changed in place, so the object is a safe key and
// only edited blocks are wrapped again while typing.
const wrapCache = new WeakMap<Block, string[]>();
function linesOf(b: Block): string[] {
  let l = wrapCache.get(b);
  if (!l) { l = wrap(printed(b), WIDTH[b.type as Printed] ?? 60); wrapCache.set(b, l); }
  return l;
}

const isSpeech = (t: BlockType) => t === 'paren' || t === 'dialogue';

function buildUnits(blocks: readonly Block[], cont: Set<string>, insideOmitted = false): Unit[] {
  const units: Unit[] = [];
  let i = 0;
  // An omitted scene keeps its number and prints the one word OMITTED; nothing in it is printed.
  let omitted = insideOmitted;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.type === 'scene') {
      omitted = !!b.omitted;
      if (omitted) { units.push({ kind: 'scene', parts: [{ id: b.id, type: 'scene', lines: ['OMITTED'] }] }); i++; continue; }
    } else if (omitted) { i++; continue; }
    if (b.type === 'pageBreak') { units.push({ kind: 'break', parts: [] }); i++; continue; }
    if (!PRINTED[b.type] || b.omitted) { i++; continue; }
    if (b.type === 'character') {
      const dual = b.dualGroup && b.dualSide === 'L' ? b.dualGroup : null;
      const cue = printed(b);
      const parts: Part[] = [{ id: b.id, type: 'character', lines: cont.has(b.id) ? wrap(printed(b, true), WIDTH.character) : linesOf(b), cue }];
      i++;
      while (i < blocks.length && (isSpeech(blocks[i].type) || blocks[i].type === 'note') && (!dual || blocks[i].type === 'note' || blocks[i].dualGroup === dual)) {
        // Notes inside a speech are not printed and do not end it.
        if (blocks[i].type !== 'note') {
          if (dual && blocks[i].dualSide !== 'L') break;
          parts.push({ id: blocks[i].id, type: blocks[i].type as Printed, lines: linesOf(blocks[i]) });
        }
        i++;
      }
      if (dual && blocks[i] && blocks[i].type === 'character' && blocks[i].dualGroup === dual && blocks[i].dualSide === 'R') {
        const rb = blocks[i];
        const right: Part[] = [{ id: rb.id, type: 'character', lines: linesOf(rb), cue: printed(rb) }];
        i++;
        while (i < blocks.length && (isSpeech(blocks[i].type) || blocks[i].type === 'note') && (blocks[i].type === 'note' || blocks[i].dualGroup === dual)) {
          if (blocks[i].type !== 'note') right.push({ id: blocks[i].id, type: blocks[i].type as Printed, lines: linesOf(blocks[i]) });
          i++;
        }
        const col = (ps: Part[]): Cell[] => ps.flatMap((p) => {
          const kind = p.type as Cell['kind'];
          const src = kind === 'character' ? p.cue! : p.lines.join(' ');
          return wrap(src, DUAL_WIDTH[kind]).map((text) => ({ kind, text, blockId: p.id }));
        });
        units.push({ kind: 'dual', parts: [...parts, ...right], cols: [col(parts), col(right)] });
      } else units.push({ kind: 'talk', parts });
    } else {
      const part: Part = { id: b.id, type: b.type as Printed, lines: linesOf(b) };
      if (b.type === 'action' && CENTERED.test(b.text)) part.center = true;
      units.push({ kind: b.type as Printed, parts: [part] });
      i++;
    }
  }
  return units;
}

function need(u: Unit): number {
  if (u.kind === 'dual') return Math.max(u.cols[0].length, u.cols[1].length);
  let n = 0;
  for (const p of u.parts) n += p.lines.length;
  return n;
}

interface Core { pages: { rows: Row[] }[]; start: Map<string, number>; split: Map<string, number> }

/** One run of pages with no locks. */
function layoutRun(blocks: readonly Block[], H: number, cont: Set<string>, insideOmitted = false): Core {
  const pages: { rows: Row[] }[] = [{ rows: [] }];
  let pg = pages[0];
  const start = new Map<string, number>();
  const split = new Map<string, number>();
  const room = () => H - pg.rows.length;
  const newPage = () => { pg = { rows: [] }; pages.push(pg); };
  const gap = (t: Printed) => (pg.rows.length ? SPACE[t] : 0);
  const put = (kind: Row['kind'], text: string, blockId: string | null) => { pg.rows.push({ kind, text, blockId }); };
  const space = (n: number) => { for (let k = 0; k < n; k++) put('blank', '', null); };
  const units = buildUnits(blocks, cont, insideOmitted);

  function placeWhole(u: Unit): void {
    if (u.kind === 'break') return;
    space(gap(u.parts[0].type));
    if (u.kind === 'dual') {
      for (const p of u.parts) start.set(p.id, pages.length);
      const h = need(u);
      for (let r = 0; r < h; r++) {
        const l = u.cols[0][r] ?? null, rr = u.cols[1][r] ?? null;
        pg.rows.push({ kind: 'dual', text: '', blockId: (l ?? rr)!.blockId, l, r: rr });
      }
      return;
    }
    for (const p of u.parts) {
      start.set(p.id, pages.length);
      for (const s of p.lines) { put(p.type, s, p.id); if (p.center) pg.rows[pg.rows.length - 1].center = true; }
    }
  }

  // Where the unit before this one began on the current page, so a transition can take it along.
  let prevAt = -1;
  let prevUnit: Unit | null = null;

  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui];
    if (u.kind === 'break') { if (pg.rows.length) newPage(); prevAt = -1; prevUnit = null; continue; }
    const first = u.parts[0];
    const total = need(u);
    const g = gap(first.type);
    const place = (x: Unit) => { prevAt = pg.rows.length; placeWhole(x); prevUnit = x; };
    const done = () => { prevAt = -1; prevUnit = null; };
    // Over the page. A heading left as the last thing on this page comes along: it never ends a page.
    const turn = () => {
      const last = prevUnit as Unit | null;
      const head = last && (last.kind === 'scene' || last.kind === 'shot') && prevAt > 0 ? last : null;
      if (head) pg.rows.length = prevAt;
      newPage();
      if (head) place(head);
    };

    if (u.kind === 'scene' || u.kind === 'shot') {
      // A heading never ends a page: it keeps at least two lines of what follows.
      const nx = units[ui + 1];
      let follow = 0;
      if (nx && nx.kind !== 'break') follow = SPACE[nx.parts[0].type] + Math.min(2, need(nx));
      if (g + total + follow > room() && pg.rows.length) newPage();
      place(u);
      continue;
    }
    if (g + total <= room()) { place(u); continue; }
    if (!pg.rows.length && u.kind !== 'action' && u.kind !== 'talk') { place(u); continue; } // taller than a page and cannot be split: let it run

    if (u.kind === 'action') {
      // Split as often as it takes: at least two lines stay and two go over, at a sentence end where there is one.
      let L = first.lines, began = false;
      for (let guard = 0; guard < 10_000; guard++) {
        const gg = began ? 0 : gap(first.type);
        if (gg + L.length <= room()) { if (began) for (const s of L) put('action', s, first.id); else place(u); break; }
        const avail = room() - gg;
        let k = -1;
        if (L.length >= 4 && avail >= 2) { k = bestSplit(L, 2, Math.min(avail, L.length - 2)); if (k < 2 || L.length - k < 2) k = -1; }
        if (k < 0) {
          if (pg.rows.length) { turn(); continue; }
          k = Math.max(1, Math.min(avail, L.length - 1)); // a fresh page and still no good place: cut where the page ends
        }
        if (!began) { space(gg); start.set(first.id, pages.length); }
        for (const s of L.slice(0, k)) put('action', s, first.id);
        newPage();
        if (!began) split.set(first.id, pages.length);
        began = true; L = L.slice(k);
      }
      if (began) done();
      continue;
    }

    if (u.kind === 'talk') {
      // Break inside the speech: the cue and at least two lines stay, (MORE) under them, at least two
      // lines go over the page under NAME (CONT'D). Only between lines of dialogue. As often as it takes.
      let rest: { p: Part; s: string; li: number }[] = [];
      for (const p of u.parts) p.lines.forEach((s, li) => rest.push({ p, s, li }));
      const cue = first.cue!.replace(/\s*\(CONT'D\)\s*$/i, '') + " (CONT'D)";
      let began = false;
      for (let guard = 0; guard < 10_000; guard++) {
        const gg = began ? 0 : gap(first.type);
        if (!began && gg + total <= room()) { place(u); break; }
        if (began && rest.length <= room()) {
          for (const f of rest) { if (!start.has(f.p.id)) start.set(f.p.id, pages.length); else if (!split.has(f.p.id) && f.li > 0) split.set(f.p.id, pages.length); put(f.p.type, f.s, f.p.id); }
          break;
        }
        const avail = room() - gg - 1; // one line for (MORE)
        const min = began ? 2 : 3;     // the cue counts on the first page; later pages have it already
        let best = -1;
        if (avail >= min) {
          for (let cut = Math.min(avail, rest.length - 2); cut >= min; cut--) {
            const before = rest[cut - 1], after = rest[cut];
            if (before.p.type !== 'dialogue') continue;
            if (!(after.p.type === 'paren' && after.li === 0) && after.p.type !== 'dialogue') continue;
            if (best < 0) best = cut;
            if (ENDS_SENTENCE.test(before.s)) { best = cut; break; }
          }
        }
        if (best < 0) {
          if (!began && pg.rows.length) { turn(); continue; }
          best = Math.max(1, Math.min(avail, rest.length - 1)); // a full page of it and no good place: cut where the page ends
        }
        if (!began) space(gg);
        for (const f of rest.slice(0, best)) {
          if (!start.has(f.p.id)) start.set(f.p.id, pages.length);
          else if (began && !split.has(f.p.id) && f.li > 0) split.set(f.p.id, pages.length);
          put(f.p.type, f.s, f.p.id);
        }
        put('more', '(MORE)', null);
        newPage();
        put('character', cue, first.id);
        began = true; rest = rest.slice(best);
      }
      if (began) done();
      continue;
    }

    const before = prevUnit as Unit | null; // set inside place(), which the type checker cannot follow
    if (u.kind === 'transition' && before && prevAt > 0 && before.kind !== 'scene' && before.kind !== 'shot') {
      // A transition never starts a page: what came before it goes over the page with it.
      let k = prevAt - 1;
      while (k >= 0 && pg.rows[k].kind === 'blank') k--;
      const afterHeading = k >= 0 && (pg.rows[k].kind === 'scene' || pg.rows[k].kind === 'shot');
      if (!afterHeading) {
        pg.rows.length = prevAt;
        const moved: Unit = before;
        newPage();
        place(moved);
        place(u);
        continue;
      }
    }
    // Dual dialogue and anything else: over the page whole.
    turn(); place(u);
  }
  return { pages, start, split };
}

/**
 * The printed pages. With `lock`, every locked page starts where it did; what no longer fits goes on
 * A-pages (12A, 12B), and a locked page whose first block is gone is left out of the numbering.
 */
export function paginate(blocks: readonly Block[], opts: PaginateOptions = {}): PageLayout {
  const H = LINES[opts.paper ?? 'letter'];
  const cont = opts.contd === false ? new Set<string>() : findContd(blocks);
  const out: PageLayout = { pages: [], start: new Map(), split: new Map(), used: new Map(), perPage: H, contd: cont, locked: false };

  const runs: { from: number; to: number; label: number }[] = [];
  if (opts.lock && opts.lock.length >= 2) {
    const at = new Map(blocks.map((b, i) => [b.id, i]));
    const starts = [0], labels = [1];
    opts.lock.forEach((id, k) => {
      if (!k || !id) return;
      const i = at.get(id);
      if (i !== undefined && i > starts[starts.length - 1]) { starts.push(i); labels.push(k + 1); }
    });
    starts.forEach((a, s) => runs.push({ from: a, to: s + 1 < starts.length ? starts[s + 1] : blocks.length, label: labels[s] }));
    out.locked = true;
  } else runs.push({ from: 0, to: blocks.length, label: 1 });

  for (const run of runs) {
    // A locked page that starts inside an omitted scene is still inside it.
    let inside = false;
    for (let i = run.from - 1; i >= 0; i--) if (blocks[i].type === 'scene') { inside = !!blocks[i].omitted; break; }
    const core = layoutRun(run.from === 0 && run.to === blocks.length ? blocks : blocks.slice(run.from, run.to), H, cont, inside);
    // A run that ends on a forced page break leaves an empty page behind; the next locked page is that break.
    if (run.to < blocks.length) while (core.pages.length > 1 && !core.pages[core.pages.length - 1].rows.length) core.pages.pop();
    const base = out.pages.length;
    core.pages.forEach((p, k) => out.pages.push({
      n: base + k + 1,
      label: out.locked ? run.label + (k ? letters(k) : '') : String(base + k + 1),
      rows: p.rows,
    }));
    for (const [id, n] of core.start) out.start.set(id, n + base);
    for (const [id, n] of core.split) out.split.set(id, n + base);
  }
  // Lines each block uses: its own, and the blank lines above it.
  for (const p of out.pages) {
    let pending = 0;
    for (const r of p.rows) {
      if (r.kind === 'blank') { pending++; continue; }
      const ids = r.kind === 'dual' ? [r.l?.blockId ?? r.r!.blockId] : r.blockId ? [r.blockId] : [];
      if (!ids.length) { pending = 0; continue; }
      out.used.set(ids[0], (out.used.get(ids[0]) ?? 0) + 1 + pending);
      pending = 0;
    }
  }
  return out;
}

/** Where each page begins, to lock the pages: a block id per page (null where a page begins inside a block). */
export function pageStarts(layout: PageLayout): (string | null)[] {
  return layout.pages.map((pg) => {
    for (const r of pg.rows) {
      const id = r.kind === 'dual' ? (r.l?.blockId ?? r.r?.blockId ?? null) : r.blockId;
      if (!id) continue;
      return layout.start.get(id) === pg.n ? id : null;
    }
    return null;
  });
}

/** A length in eighths of a page, the way schedules write it: "1 3/8", "4/8", "2". At least 1/8. */
export function eighths(lines: number, perPage = 54): string {
  const e = Math.max(1, Math.round((lines / perPage) * 8));
  const whole = Math.floor(e / 8), rest = e % 8;
  if (!rest) return String(whole);
  return (whole ? whole + ' ' : '') + rest + '/8';
}
