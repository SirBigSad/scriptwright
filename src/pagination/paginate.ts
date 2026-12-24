// Page counting: lays the script out the way a printed screenplay is, one row per printed line.
// Pure and deterministic. The page view, the PDF and every page number read this one result.
//
// Courier Prime 12 pt: 10 letters to the inch, 6 lines to the inch.
import { toRuns } from '../formats/emphasis';
import type { Block, BlockType, PageSet, Paper } from '../model/ast';
import { isBreak } from '../model/book';
import { depths, lineIds, lineNotes } from '../model/game';
import type { GameData, Note } from '../model/game';
import { SCREENPLAY, STEP_IN, STEP_LETTERS, autoHeads, entrances, headLine, isLyric, isPrinted, nameRoom, profileOf, speakers, whoLine } from '../model/formats';
import type { El, PrintedType, Profile } from '../model/formats';
import { UPPER, contd as findContd, letters } from '../model/rules';

/** Lines of text on a page: 9 inches on US Letter (1 inch top and bottom), a little more on A4. */
export const LINES: Record<Paper, number> = { letter: 54, a4: 58 };
/** The paper in inches. */
export const PAPER: Record<Paper, { w: number; h: number }> = { letter: { w: 8.5, h: 11 }, a4: { w: 8.27, h: 11.69 } };

type Printed = PrintedType;
type Seven = Exclude<PrintedType, 'section'>;

// The numbers below are the screenplay's. Every format, the screenplay included, is laid out from its
// profile in src/model/formats.ts; a test holds the two to the same figures.
/** How many letters fit on a line of each element. */
export const WIDTH: Record<Seven, number> = { scene: 60, action: 60, character: 38, paren: 25, dialogue: 35, transition: 20, shot: 60 };
/** Blank lines above each element (none at the top of a page). */
export const SPACE: Record<Seven, number> = { scene: 2, action: 1, character: 1, paren: 0, dialogue: 0, transition: 1, shot: 2 };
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
  /** A name printed at the left of this line, with the speech beside it (formats that set names beside). */
  tag?: string;
  /** The number of this cue, where the format numbers them. */
  no?: string;
  /** Not an ordinary line of its kind: who is in the scene (under a heading), or a sung line (in a speech). */
  as?: 'who' | 'lyric' | 'note';
  /** Game script: how many choices deep the line stands. */
  deep?: number;
  /** Game script: the line id printed in the left margin. */
  mark?: string;
  /** The first letters of this line that come from a bracket run into the speech, not from the block itself. */
  lead?: number;
  /** Stretches to underline: an entrance or an exit (first letter, one after the last). */
  under?: [number, number][];
}

export interface Page {
  /** 1, 2, 3 in order. */
  n: number;
  /** What is printed: "12", or "12A" for a page added after the pages were locked. */
  label: string;
  /** The number by act, scene and page ("I-2-16"), where the writer chose that. */
  no?: string;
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
  /** The format the pages were laid out in: the page view and the PDF place the lines by it. */
  profile: Profile;
}

export interface PaginateOptions {
  paper?: Paper;
  /** Locked page starts (see Script.lockedPages). */
  lock?: (string | null)[];
  /** False switches the automatic (CONT'D) off. */
  contd?: boolean;
  /** The script's format (Script.format). Left out, it is a screenplay. */
  format?: string;
  /** The writer's choices about the page (Script.pageSet). */
  set?: PageSet;
  /** What a game script holds beside its words (Script.game): where choices lead, and conditions. */
  game?: GameData;
}

const insets = new WeakMap<Profile, Profile[]>();
/** The same format with every line set in by some choices. One object for each depth, for the wrapped lines are remembered by it. */
export function inset(P: Profile, deep: number): Profile {
  if (!deep) return P;
  let all = insets.get(P);
  if (!all) { all = []; insets.set(P, all); }
  return (all[deep] ??= { ...P, el: Object.fromEntries(Object.entries(P.el).map(([k, el]) => [k, { ...el, left: el.left + STEP_IN * deep, width: el.width - STEP_LETTERS * deep }])) as Profile['el'] });
}
const noteEl = new WeakMap<Profile, El>();
/** How conditions and links are printed: in slanted letters, a little in from the line they are about. */
export function noteStyle(P: Profile): El {
  let e = noteEl.get(P);
  if (!e) { e = { ...P.el.action, left: P.el.action.left + STEP_IN, width: P.el.action.width - STEP_LETTERS, italic: true, before: 0 }; noteEl.set(P, e); }
  return e;
}
const whoEl = new WeakMap<Profile, El>();
/** Where a printed line stands and how it looks. The page view and the PDF both ask here. */
export function rowEl(P: Profile, r: Row): El {
  if (r.deep) P = inset(P, r.deep);
  if (r.as === 'note') return noteStyle(P);
  if (r.kind === 'more') return P.beside ? P.el.dialogue : P.el.character;
  if (r.as === 'lyric' && P.lyric) return P.lyric;
  const el = P.el[r.kind as PrintedType];
  if (r.as !== 'who') return el;
  let w = whoEl.get(P);
  if (!w) { w = { ...el, bold: false, underline: false }; whoEl.set(P, w); }
  return w;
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

export function printed(b: Block, cont = false, P: Profile = SCREENPLAY, auto?: string): string {
  let x = b.type === 'action' ? b.text.replace(CENTERED, '$1') : b.text;
  if (b.type === 'section') x = x.replace(/^#+\s*/, '');
  const el = isPrinted(P, b.type) ? P.el[b.type] : undefined;
  x = x.replace(/\[\[[\s\S]*?\]\]/g, '');
  const sung = isLyric(P, b);
  if (sung) x = x.replace(/^\s*~\s*/, '');
  // The same reading of *emphasis* as everywhere else, so a stray asterisk never eats words.
  x = toRuns(x).map((r) => r.text).join('').replace(/\s+$/, '');
  if (P.prose) return auto !== undefined ? headLine(auto, x) : b.type === 'transition' && isBreak(x) ? '#' : x;
  if (b.type === 'character') { x = x.replace(/\^\s*$/, '').trimEnd().toUpperCase(); if (cont) x += " (CONT'D)"; }
  else if (sung || (P.id === 'screenplay' ? UPPER[b.type] : el?.caps)) x = x.toUpperCase();
  if (auto !== undefined) x = headLine(auto, x);
  if (b.type === 'paren' || el?.parens) {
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

interface Part {
  id: string; type: Printed; lines: string[]; cue?: string; center?: boolean;
  /** How many of the last lines are the list of who is in the scene. */
  who?: number;
  /** How many lines of a game's own words (a condition, a link) stand before the block's words, and after them. */
  over?: number;
  tail?: number;
  lyric?: boolean;
  /** Letters at the start that belong to a bracket run into this speech. */
  lead?: number;
  /** The speech before it was cut into lines, for a bracket to run into. */
  raw?: () => string;
  /** Per line: what is underlined in it. */
  under?: (([number, number][]) | undefined)[];
}
/** `tag`: the name goes beside the first line instead of above it. `num`: the unit is a numbered cue. */
interface Mark { tag?: string; num?: boolean; /** Game script: how many choices deep. */ deep?: number }
type Unit =
  | ({ kind: Printed; parts: Part[] } & Mark)
  | ({ kind: 'talk'; parts: Part[] } & Mark)
  | ({ kind: 'dual'; parts: Part[]; cols: [Cell[], Cell[]] } & Mark)
  | ({ kind: 'break'; parts: Part[] } & Mark);
const isHead = (k: string) => k === 'scene' || k === 'shot' || k === 'section';

// Wrapped lines per block object. Blocks are never changed in place, so the object is a safe key and
// only edited blocks are wrapped again while typing.
const wrapCaches = new Map<Profile, WeakMap<Block, string[]>>();
/** A blank line between the lines, where the format spaces an element double. */
const spaced = (lines: string[], P: Profile, t: Printed): string[] => (P.el[t].double && lines.length > 1 ? lines.flatMap((s, k) => (k ? ['', s] : [s])) : lines);
/** What a game script says about a line is the same few sentences over and over: each is broken into lines once. */
const said = new Map<string, string[]>();
function noteLines(x: string, w: number): string[] {
  const key = `${w}|${x}`;
  let l = said.get(key);
  if (!l) { if (said.size > 5000) said.clear(); l = wrap(x, w); said.set(key, l); }
  return l;
}
function linesOf(b: Block, P: Profile, auto?: string): string[] {
  const t = b.type as Printed;
  // A counted heading depends on where the block stands, so it is not remembered with the block.
  if (auto !== undefined) return wrap(printed(b, false, P, auto), P.el[t].width);
  let cache = wrapCaches.get(P);
  if (!cache) { cache = new WeakMap(); wrapCaches.set(P, cache); }
  let l = cache.get(b);
  if (!l) { l = isLyric(P, b) ? wrap(printed(b, false, P), P.lyric!.width) : spaced(wrap(printed(b, false, P), P.el[t]?.width ?? 60), P, t); cache.set(b, l); }
  return l;
}

/** (HOW) and the speech after it as one: the bracket gives its words to the speech and prints no line of its own. */
function inline(parts: Part[], P: Profile): void {
  for (let k = parts.length - 2; k > 0; k--) {
    const a = parts[k], b = parts[k + 1];
    if (a.type !== 'paren' || b.type !== 'dialogue' || b.lyric) continue;
    const lead = a.lines.filter(Boolean).join(' ');
    if (!lead) continue;
    b.lines = spaced(wrap(`${lead} ${b.raw?.() ?? ''}`, P.el.dialogue.width), P, 'dialogue');
    b.lead = lead.length + (b.lead ? b.lead + 1 : 0);
    a.lines = [];
  }
}
/** The underlined stretches of a line of action, line by line. */
function underOf(lines: string[], names: readonly string[]): Part['under'] {
  const found = entrances(lines.join(' '), names);
  if (!found.length) return undefined;
  let at = 0;
  return lines.map((s) => {
    const from = at, to = at + s.length;
    at = to + 1;
    const mine = found.filter(([a, z]) => a < to && z > from).map(([a, z]): [number, number] => [Math.max(a, from) - from, Math.min(z, to) - from]);
    return mine.length ? mine : undefined;
  });
}

const isSpeech = (t: BlockType) => t === 'paren' || t === 'dialogue';

/** (HOW) goes up beside the name: "MAYA (WHISPER)". Only a bracket right under the name, and only where both fit on the line. */
function beside(parts: Part[], P: Profile): void {
  const [cue, how] = parts;
  if (!how || how.type !== 'paren' || cue.lines.length !== 1 || how.lines.length !== 1 || !how.lines[0]) return;
  const line = `${cue.lines[0]} ${how.lines[0]}`;
  if (line.length > P.el.character.width) return;
  cue.lines = [line];
  how.lines = [];
}

function buildUnits(blocks: readonly Block[], cont: Set<string>, P: Profile, heads: Map<string, string>, names: readonly string[], insideOmitted = false, story?: StoryPage): Unit[] {
  const base = P, units: Unit[] = [];
  let i = 0;
  // An omitted scene keeps its number and prints the one word OMITTED; nothing in it is printed.
  let omitted = insideOmitted;
  /** Puts a condition over a line, and what it leads to and changes under it. */
  const note = (p: Part, last: Part) => {
    const n = story?.notes.get(p.id);
    if (!n) return;
    const w = noteStyle(P).width, over = n.over ? noteLines(n.over, w) : [], under = [n.goes ? `→ ${n.goes}` : '', n.under ?? ''].filter(Boolean).flatMap((x) => noteLines(x, w));
    if (over.length) { p.lines = [...over, ...p.lines]; p.over = over.length; }
    if (under.length) { last.lines = [...last.lines, ...under]; last.tail = under.length; }
  };
  while (i < blocks.length) {
    const b = blocks[i], deep = story?.deep.get(b.id) ?? 0;
    // A choice stands at the edge of what is inside it.
    const inside = b.type === 'shot' && deep ? deep - 1 : deep;
    if (story) P = inset(base, inside);
    if (b.type === 'scene') {
      omitted = !!b.omitted;
      if (omitted) { units.push({ kind: 'scene', parts: [{ id: b.id, type: 'scene', lines: ['OMITTED'] }] }); i++; continue; }
    } else if (omitted) { i++; continue; }
    if (b.type === 'pageBreak') { units.push({ kind: 'break', parts: [] }); i++; continue; }
    if (!isPrinted(P, b.type) || b.omitted) { i++; continue; }
    if (b.type === 'character') {
      const dual = P.dual && b.dualGroup && b.dualSide === 'L' ? b.dualGroup : null;
      const cue = printed(b, false, P);
      const parts: Part[] = [{ id: b.id, type: 'character', lines: cont.has(b.id) ? wrap(printed(b, true, P), P.el.character.width) : linesOf(b, P), cue }];
      i++;
      while (i < blocks.length && (isSpeech(blocks[i].type) || blocks[i].type === 'note') && (!dual || blocks[i].type === 'note' || blocks[i].dualGroup === dual)) {
        // Notes inside a speech are not printed and do not end it.
        if (blocks[i].type !== 'note') {
          if (dual && blocks[i].dualSide !== 'L') break;
          const q = blocks[i];
          parts.push({ id: q.id, type: q.type as Printed, lines: linesOf(q, P), ...(P.inlineParen ? { raw: () => printed(q, false, P) } : {}), ...(isLyric(P, q) ? { lyric: true } : {}) });
        }
        i++;
      }
      if (P.inlineParen) inline(parts, P);
      if (P.cueParen) beside(parts, P);
      if (story) note(parts[0], parts[parts.length - 1]);
      if (dual && blocks[i] && blocks[i].type === 'character' && blocks[i].dualGroup === dual && blocks[i].dualSide === 'R') {
        const rb = blocks[i];
        const right: Part[] = [{ id: rb.id, type: 'character', lines: linesOf(rb, P), cue: printed(rb, false, P) }];
        i++;
        while (i < blocks.length && (isSpeech(blocks[i].type) || blocks[i].type === 'note') && (blocks[i].type === 'note' || blocks[i].dualGroup === dual)) {
          if (blocks[i].type !== 'note') right.push({ id: blocks[i].id, type: blocks[i].type as Printed, lines: linesOf(blocks[i], P) });
          i++;
        }
        const col = (ps: Part[]): Cell[] => ps.flatMap((p) => {
          const kind = p.type as Cell['kind'];
          const src = kind === 'character' ? p.cue! : p.lines.join(' ');
          return wrap(src, DUAL_WIDTH[kind]).map((text) => ({ kind, text, blockId: p.id }));
        });
        units.push({ kind: 'dual', parts: [...parts, ...right], cols: [col(parts), col(right)] });
      } else if (P.beside) {
        // The name stands at the left of the first line of the speech; a long name keeps a line to itself.
        const tag = cue + ':';
        const beside = !!cue && parts.length > 1 && tag.length <= nameRoom(P);
        parts[0].lines = beside ? [] : wrap(cue ? tag : '', P.el.character.width);
        units.push({ kind: 'talk', parts, tag: beside ? tag : undefined, num: !!P.number && (!!cue || parts.slice(1).some((p) => p.lines.some((l) => l.trim()))) });
      } else units.push({ kind: 'talk', parts, num: !!P.number && !!cue, ...(inside ? { deep: inside } : {}) });
    } else {
      const part: Part = { id: b.id, type: b.type as Printed, lines: linesOf(b, P, heads.get(b.id)) };
      if (b.type === 'action' && CENTERED.test(b.text)) part.center = true;
      if (b.type === 'action' && P.entrances) part.under = underOf(part.lines, names);
      if (isLyric(P, b)) part.lyric = true;
      if (b.type === 'scene' && P.who) {
        const w = whoLine(P, blocks, i);
        if (w) { const l = wrap(w, P.el.scene.width); part.lines = [...part.lines, ...l]; part.who = l.length; }
      }
      if (story) note(part, part);
      units.push({ kind: b.type as Printed, parts: [part], num: !!P.number && !!P.numberShots && b.type === 'shot' && !!b.text.trim(), ...(inside ? { deep: inside } : {}) });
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

/** What a game script adds to its pages. */
interface StoryPage { notes: Map<string, Note>; deep: Map<string, number>; ids?: Map<string, string> }
interface Core { pages: { rows: Row[] }[]; start: Map<string, number>; split: Map<string, number> }

/** One run of pages with no locks. */
function layoutRun(blocks: readonly Block[], H: number, cont: Set<string>, P: Profile, heads: Map<string, string>, names: readonly string[], insideOmitted = false, opened: string | null = null, story?: StoryPage): Core {
  const pages: { rows: Row[] }[] = [{ rows: [] }];
  let pg = pages[0];
  const start = new Map<string, number>();
  const split = new Map<string, number>();
  const room = () => H - pg.rows.length;
  // The heading of the scene that is running, where the format prints it again over the page, and how
  // many lines of this page that takes: a page with only those on it is still a fresh one.
  let running = P.goesOn ? opened : null, base = 0;
  const again = () => { base = 0; if (running) { pg.rows.push({ kind: 'scene', text: `${running} (CONTINUED)`, blockId: null }, { kind: 'blank', text: '', blockId: null }); base = 2; } };
  again();
  const filled = () => pg.rows.length > base;
  const newPage = (fresh = false) => { pg = { rows: [] }; pages.push(pg); base = 0; if (fresh) running = null; again(); };
  const gap = (t: Printed) => {
    if (!filled()) return 0;
    const under = pg.rows[pg.rows.length - 1].kind;
    if (t === 'action' && under !== 'blank' && under !== 'more' && under !== 'dual' && P.el[under].hug) return 0;
    const last = pg.rows[pg.rows.length - 1].kind;
    return Math.max(P.el[t].before, last === 'blank' || last === 'more' || last === 'dual' ? 0 : P.el[last].after ?? 0);
  };
  // A name to print beside the next line, and whether that line opens a numbered cue.
  let pending: { tag?: string; no: boolean } | null = null;
  let deepNow = 0;
  const put = (kind: Row['kind'], text: string, blockId: string | null) => {
    const row: Row = { kind, text, blockId };
    if (deepNow && kind !== 'blank') row.deep = deepNow;
    if (pending && kind !== 'blank' && kind !== 'more') {
      if (pending.tag !== undefined) row.tag = pending.tag;
      if (pending.no) row.no = '';
      pending = null;
    }
    pg.rows.push(row);
  };
  const space = (n: number) => { for (let k = 0; k < n; k++) put('blank', '', null); };
  const mark = (u: Unit) => { pending = u.tag !== undefined || u.num ? { tag: u.tag, no: !!u.num } : null; };
  const units = buildUnits(blocks, cont, P, heads, names, insideOmitted, story);
  /** What is particular about line `li` of a part, put on the row just printed. */
  const dress = (p: Part, li: number) => {
    const row = pg.rows[pg.rows.length - 1];
    if (p.center) row.center = true;
    if (p.lyric) row.as = 'lyric';
    if (p.who && li >= p.lines.length - p.who) row.as = 'who';
    if (p.over && li < p.over) row.as = 'note';
    if (p.tail && li >= p.lines.length - p.tail) row.as = 'note';
    if (story?.ids && li === (p.over ?? 0)) { const m = story.ids.get(p.id); if (m) row.mark = m; }
    if (p.under?.[li]) row.under = p.under[li];
    if (p.lead) {
      let left = p.lead;
      for (let k = 0; k < li; k++) if (p.lines[k]) left -= p.lines[k].length + 1;
      if (left > 0 && p.lines[li]) row.lead = Math.min(left, p.lines[li].length);
    }
  };

  function placeWhole(u: Unit): void {
    if (u.kind === 'break') return;
    const was = deepNow;
    deepNow = u.deep ?? 0;
    space(gap(u.parts[0].type));
    if (u.kind !== 'dual') mark(u);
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
      p.lines.forEach((s, li) => { put(p.type, s, p.id); dress(p, li); });
    }
    deepNow = was;
  }

  // Where the unit before this one began on the current page, so a transition can take it along.
  let prevAt = -1;
  let prevUnit: Unit | null = null;

  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui];
    if (u.kind === 'break') { if (filled()) newPage(!units[ui + 1] || units[ui + 1].kind === 'scene'); prevAt = -1; prevUnit = null; continue; }
    const first = u.parts[0];
    const total = need(u);
    deepNow = u.deep ?? 0;
    // Where the format starts this heading on a new page (an act; a scene, unless it opens its act).
    if (isHead(u.kind) && P.el[u.kind as Printed].newPage && pg.rows.some((r) => r.kind !== 'blank' && (u.kind === 'section' || r.kind !== 'section'))) { newPage(true); prevAt = -1; prevUnit = null; }
    const g = gap(first.type);
    const place = (x: Unit) => { prevAt = pg.rows.length; placeWhole(x); prevUnit = x; if (P.goesOn && x.kind === 'scene') running = heads.get(`${x.parts[0].id} short`) ?? null; };
    const done = () => { prevAt = -1; prevUnit = null; };
    // Over the page. A heading left as the last thing on this page comes along: it never ends a page.
    const turn = () => {
      const last = prevUnit as Unit | null;
      const head = last && isHead(last.kind) && prevAt > base ? last : null;
      if (head) pg.rows.length = prevAt;
      newPage(head?.kind === 'scene');
      if (head) place(head);
    };

    if (isHead(u.kind)) {
      // A heading never ends a page: it keeps at least two lines of what follows.
      const nx = units[ui + 1];
      let follow = 0;
      if (nx && nx.kind !== 'break') follow = P.el[nx.parts[0].type].before + Math.min(2, need(nx));
      if (g + total + follow > room() && filled()) newPage(u.kind === 'scene');
      place(u);
      continue;
    }
    if (g + total <= room()) { place(u); continue; }
    if (!filled() && u.kind !== 'action' && u.kind !== 'talk') { place(u); continue; } // taller than a page and cannot be split: let it run

    if (u.kind === 'action') {
      // Split as often as it takes: at least two lines stay and two go over, at a sentence end where there is one.
      let L = first.lines, began = false;
      // Where L begins in the whole block.
      let from = 0;
      for (let guard = 0; guard < 10_000; guard++) {
        const gg = began ? 0 : gap(first.type);
        if (gg + L.length <= room()) { if (began) L.forEach((s, k) => { put('action', s, first.id); dress(first, from + k); }); else place(u); break; }
        const avail = room() - gg;
        let k = -1;
        if (L.length >= 4 && avail >= 2) { k = bestSplit(L, 2, Math.min(avail, L.length - 2)); if (k < 2 || L.length - k < 2) k = -1; }
        if (k < 0) {
          if (filled()) { turn(); continue; }
          k = Math.max(1, Math.min(avail, L.length - 1)); // a fresh page and still no good place: cut where the page ends
        }
        if (!began) { space(gg); start.set(first.id, pages.length); }
        L.slice(0, k).forEach((s, j) => { put('action', s, first.id); dress(first, from + j); });
        newPage();
        if (!began) split.set(first.id, pages.length);
        began = true; L = L.slice(k); from += k;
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
          for (const f of rest) { if (!start.has(f.p.id)) start.set(f.p.id, pages.length); else if (!split.has(f.p.id) && f.li > 0) split.set(f.p.id, pages.length); put(f.p.type, f.s, f.p.id); dress(f.p, f.li); }
          break;
        }
        const avail = room() - gg - 1; // one line for (MORE)
        const min = began || u.tag !== undefined ? 2 : 3; // the cue counts on the first page; later pages have it already
        const double = !!P.el.dialogue.double;
        let best = -1;
        if (avail >= min) {
          for (let cut = Math.min(avail, rest.length - 2); cut >= min; cut--) {
            const before = rest[cut - 1], after = rest[cut];
            if (before.p.type !== 'dialogue') continue;
            if (!(after.p.type === 'paren' && after.li === 0) && after.p.type !== 'dialogue') continue;
            // Double-spaced: never between a line and the blank line under it.
            if (double && !after.s && after.p.type === 'dialogue') continue;
            if (best < 0) best = cut;
            if (ENDS_SENTENCE.test(double && !before.s && cut > 1 ? rest[cut - 2].s : before.s)) { best = cut; break; }
          }
        }
        if (best < 0) {
          if (!began && filled()) { turn(); continue; }
          best = Math.max(1, Math.min(avail, rest.length - 1)); // a full page of it and no good place: cut where the page ends
        }
        if (!began) { space(gg); mark(u); }
        for (const f of rest.slice(0, best)) {
          if (!start.has(f.p.id)) start.set(f.p.id, pages.length);
          else if (began && !split.has(f.p.id) && f.li > 0) split.set(f.p.id, pages.length);
          put(f.p.type, f.s, f.p.id);
          dress(f.p, f.li);
        }
        put('more', '(MORE)', null);
        newPage();
        if (u.tag !== undefined && cue.length < nameRoom(P)) pending = { tag: cue + ':', no: false };
        else put('character', P.beside ? cue + ':' : cue, first.id);
        began = true; rest = rest.slice(best);
      }
      // A name beside its speech, or a bracket run into it, has no line of its own: it starts where the next one does.
      for (let k = u.parts.length - 2; k >= 0; k--) if (!start.has(u.parts[k].id)) { const at = start.get(u.parts[k + 1].id); if (at) start.set(u.parts[k].id, at); }
      if (began) done();
      continue;
    }

    const before = prevUnit as Unit | null; // set inside place(), which the type checker cannot follow
    if (u.kind === 'transition' && before && prevAt > base && !isHead(before.kind)) {
      // A transition never starts a page: what came before it goes over the page with it.
      let k = prevAt - 1;
      while (k >= 0 && pg.rows[k].kind === 'blank') k--;
      const afterHeading = k >= 0 && isHead(pg.rows[k].kind);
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
  const P = profileOf(opts.format, opts.set);
  const names = P.entrances ? speakers(blocks) : [];
  const cont = opts.contd === false || !P.contd ? new Set<string>() : findContd(blocks);
  // Counted headings (PAGE ONE, PANEL 2) are counted through the whole script, not per run of locked pages.
  const heads = autoHeads(blocks, P, true, opts.game);
  const story: StoryPage | undefined = P.id === 'game' ? { notes: lineNotes(blocks, opts.game), deep: depths(blocks, opts.game), ...(P.ids ? { ids: lineIds(blocks, opts.game) } : {}) } : undefined;
  // What a page that runs on is headed with: its number without the count of its panels.
  if (P.goesOn) {
    const plain = autoHeads(blocks, P);
    for (const b of blocks) if (b.type === 'scene' && !b.omitted) heads.set(`${b.id} short`, plain.get(b.id) ?? printed(b, false, P).replace(/\s*[:(].*$/, ''));
  }
  const out: PageLayout = { pages: [], start: new Map(), split: new Map(), used: new Map(), perPage: H, contd: cont, locked: false, profile: P };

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
    let opened: string | null = null;
    for (let i = run.from - 1; i >= 0; i--) if (blocks[i].type === 'scene') { inside = !!blocks[i].omitted; if (blocks[run.from].type !== 'scene') opened = heads.get(`${blocks[i].id} short`) ?? null; break; }
    const core = layoutRun(run.from === 0 && run.to === blocks.length ? blocks : blocks.slice(run.from, run.to), H, cont, P, heads, names, inside, opened, story);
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
  // Cue numbers: down each printed page, or down each scene (a comic page), as the format has it.
  if (P.number) {
    let n = 0;
    for (const p of out.pages) {
      if (P.number === 'sheet') n = 0;
      for (const r of p.rows) {
        if (P.number === 'scene' && r.kind === 'scene' && r.blockId) n = 0;
        if (r.no === '') r.no = String(++n);
      }
    }
  }
  // Numbers by act, scene and page: the act and the scene the page opens in, and the page counted right through.
  if (P.actPages) {
    let act = 0, scene = 0;
    for (const p of out.pages) {
      const step = (r: Row, was: Row | undefined) => {
        if (r.blockId === was?.blockId) return;
        if (r.kind === 'section') { act++; scene = 0; } else if (r.kind === 'scene') scene++;
      };
      // A page that opens with its headings is numbered by them.
      let k = 0;
      for (; k < p.rows.length && (p.rows[k].kind === 'blank' || p.rows[k].kind === 'section' || p.rows[k].kind === 'scene'); k++) step(p.rows[k], p.rows[k - 1]);
      p.no = [act ? roman(act) : '', scene ? String(scene) : '', p.label].filter(Boolean).join('-');
      for (; k < p.rows.length; k++) step(p.rows[k], p.rows[k - 1]);
    }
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

/** 1 I, 4 IV, 9 IX: act numbers. */
export function roman(n: number): string {
  let out = '';
  for (const [v, s] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (n >= v) { out += s; n -= v; }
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
