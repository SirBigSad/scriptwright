// The pages of a book, printed or typed: every line with its place, worked out once and used by the
// PDF and by the page view, so the two can never differ. Long books are laid out chapter by chapter
// with a breath in between, and can be called off.
import type { Block, Script } from '../model/ast';
import { ORNAMENTS, TRIMS, langOf, roundWords, usualSize, bookWords } from '../model/book';
import type { BookData } from '../model/book';
import type { Run } from '../formats/emphasis';
import { PAPER } from '../pagination/paginate';
import { breakLines } from './breaks';
import type { Broken, Piece } from './breaks';
import { cutPages, fillPages, paragraphEnds } from './flow';
import type { Row } from './flow';
import type { Divide } from './hyphens';
import { bookOrder, bookUnits, runsText, titleWords, unitName } from './text';
import type { BookLine, TitleWords, Unit } from './text';
import type { Letters, Look } from './type';

/** A line of letters with its place on the page, in points from the top left corner. `y` is the line the letters stand on. */
export interface Ink { x: number; y: number; size: number; pieces: Piece[]; /** Added to every space. */ gap: number; /** Added after every letter. */ track?: number; w: number; id?: string }
export interface Sheet {
  ink: Ink[];
  /** The number printed on it, or what it would be: "12", "iv". Empty for a page that is not counted. */
  no: string;
  /** What it is, for the page view and its spoken name. */
  is: 'text' | 'opening' | 'part' | 'front' | 'blank';
  right: boolean;
}
export interface Pages {
  w: number; h: number; sheets: Sheet[];
  /** Pages with the story on them, which is what the last printed number says. */
  story: number;
  /** Where a page starts, for finding one's way: chapter id → index into `sheets`. */
  starts: Map<string, number>;
  /** The inside margin, in inches (a printed book). */
  inside?: number;
  /** Letters the face has no shape for. */
  odd: number;
  kind: 'print' | 'typed';
}
export class Stopped extends Error { constructor() { super('stopped'); } }
export interface Needs { type: Letters; divide?: Divide; tell?: (n: number, of: number) => void; signal?: AbortSignal }

const IN = 72;
// ---------- the printed page ----------
/** The inside margin in inches: a thick book opens less flat, so it needs more. Always kinder than what printers ask for at least. */
export const insideFor = (pages: number): number => (pages <= 150 ? 0.7 : pages <= 300 ? 0.75 : pages <= 500 ? 0.8 : pages <= 700 ? 0.9 : 1);
/** What printers ask for at least, by page count. Named in the guide and checked by the tests. */
export const insideLeast = (pages: number): number => (pages <= 150 ? 0.375 : pages <= 300 ? 0.5 : pages <= 500 ? 0.625 : pages <= 700 ? 0.75 : 0.875);
export interface Spec {
  kind: 'print' | 'typed'; w: number; h: number; inside: number; outside: number;
  /** Where the first line of text stands, its lines to a page, and from one line to the next. */
  top: number; room: number; lead: number; size: number; indent: number; even: boolean; divide?: Divide; ornament: string;
  /** Underline what is slanted, as typewriters did. */
  under: boolean;
}
export function printSpec(book: BookData | undefined, pages: number, divide?: Divide): Spec {
  const trim = TRIMS[book?.trim ?? '5.5x8.5'], w = trim.w * IN, h = trim.h * IN, size = book?.size ?? usualSize(book?.face);
  const lead = Math.round(size * (book?.face === 'literata' ? 1.46 : 1.29) * 4) / 4, head = h < 8.2 * IN ? 0.72 : 0.8, foot = h < 8.2 * IN ? 0.78 : 0.86;
  const room = Math.floor((h - (head + foot) * IN) / lead);
  return { kind: 'print', w, h, inside: insideFor(pages) * IN, outside: (trim.w < 5.3 ? 0.55 : 0.62) * IN, top: head * IN + size * 0.8, room, lead, size, indent: size * 1.5, even: true, divide: book?.noHyphens ? undefined : divide, ornament: ORNAMENTS[book?.orn ?? 'stars'].text, under: false };
}
export function typedSpec(paper: Script['paper'], book: BookData | undefined): Spec {
  const p = PAPER[paper], h = p.h * IN;
  return { kind: 'typed', w: p.w * IN, h, inside: IN, outside: IN, top: IN + 14, room: Math.floor((h - 2 * IN) / 24), lead: 24, size: 12, indent: 36, even: false, ornament: '#', under: !!book?.under };
}

/** One line in a row: where it stands from the left of the text, and how. */
interface Put { line: Broken; x: number; width: number; at: 'even' | 'left' | 'centre' | 'right'; size: number; dy: number; track?: number; id?: string }
interface Made extends Row { put: Put[] }

const pieces = (runs: readonly Run[], type: Letters, under: boolean, base?: Look): Piece[] => runs.map((r) => {
  const look: Look = r.bold ? (r.italic !== (base === 'i') && !under ? 'bi' : 'b') : (!!r.italic !== (base === 'i')) && !under ? 'i' : base === 'b' ? 'b' : 'r';
  return { t: type.fit(r.text, look).replace(/\s*\n\s*/g, ' '), look, ...(r.underline || (under && !!r.italic !== (base === 'i')) ? { u: true as const } : {}) };
}).filter((p) => p.t);
const single = (t: string, type: Letters, size: number, look: Look = 'r'): Broken => ({ pieces: [{ t, look }], w: type.width(t, look) * size, spaces: 0, last: true });
const tracked = (t: string, w: number, track: number) => w + track * Math.max(0, [...t].length - 1);

interface Kept { key: string; lines: Broken[]; odd: number }
let measured = new WeakMap<Block, Kept>();
/** What is remembered of measured paragraphs belongs to one set of letters. */
export const forget = (): void => { measured = new WeakMap(); };

class Setter {
  readonly width: number;
  constructor(readonly spec: Spec, readonly type: Letters, private readonly tag: string) { this.width = spec.w - spec.inside - spec.outside; }

  /** A paragraph's lines; what was measured before for the same words, letters and width is used again. */
  private lines(l: BookLine, first: number, width: number, even: boolean, size = this.spec.size, base?: Look): Broken[] {
    const { spec, type } = this, key = `${this.tag}|${first.toFixed(2)}|${width.toFixed(2)}|${size}|${even ? 1 : 0}|${base ?? ''}`, old = l.of && measured.get(l.of);
    if (old?.key === key) { type.odd += old.odd; return old.lines; }
    const was = type.odd, lines = breakLines(pieces(l.runs, type, spec.under, base), type, { size, first, width, even, divide: even ? spec.divide : undefined });
    if (l.of) measured.set(l.of, { key, lines, odd: type.odd - was });
    return lines;
  }
  private centred(runs: readonly Run[], size: number, width: number, base?: Look): Broken[] {
    return breakLines(pieces(runs, this.type, this.spec.under, base), this.type, { size, first: width, width, even: false });
  }

  /** The text of a chapter as rows. */
  rows(lines: readonly BookLine[]): Made[] {
    const { spec, width } = this, { indent, size } = spec, out: Made[] = [], print = spec.kind === 'print';
    const row = (put: Put[], end: number, h = 1): Made => { const r: Made = { h, end, put }; out.push(r); return r; };
    const air = (h = 1) => { if (out.length && !out[out.length - 1].air) out.push({ h, end: 0, air: true, put: [] }); };
    const set = (kind: BookLine['kind']) => kind === 'quote' || kind === 'verse' || kind === 'gap';
    let fresh = false, before: BookLine['kind'] | null = null;
    for (const l of lines) {
      const at = out.length;
      if (l.kind === 'page') { fresh = true; continue; }
      // What is set in stands apart from the text around it.
      const lone = (k: BookLine['kind']) => (set(k) ? 1 : k === 'centre' ? 2 : 0);
      if (print && before && lone(l.kind) !== lone(before) && l.kind !== 'break' && before !== 'break') air();
      if (l.kind === 'gap') air();
      else if (l.kind === 'break') {
        if (!spec.ornament) {
          // With nothing printed the reader sees a break only by the air, so a page seldom ends there.
          if (out.length && out[out.length - 1].end !== Infinity) out[out.length - 1].end = 700;
          air();
        } else {
          if (print) air();
          row([{ line: single(this.type.fit(spec.ornament), this.type, size), x: 0, width, at: 'centre', size, dy: 0, id: l.id }], print ? 60 : Infinity);
          if (print) air();
        }
      } else if (l.kind === 'centre') this.centred(l.runs, size, width * 0.86).forEach((line, k, all) => row([{ line, x: 0, width, at: 'centre', size, dy: 0, id: l.id }], k < all.length - 1 ? Infinity : 0));
      else if (l.kind === 'sub') {
        if (before !== 'sub') air();
        this.centred(l.runs.map((r) => ({ ...r, bold: true })), size, width).forEach((line) => row([{ line, x: 0, width, at: 'left', size, dy: 0, id: l.id }], Infinity));
      } else if (l.kind === 'verse') {
        // A line of verse too long for the page goes on under itself, set further in.
        const x = print ? indent * 1.4 : 36, w = width - x - (print ? 0 : 36);
        this.lines(l, w, w - indent, false).forEach((line, k, all) => row([{ line, x: x + (k ? indent : 0), width: w, at: 'left', size, dy: 0, id: l.id }], k < all.length - 1 ? Infinity : 8));
      } else {
        const quote = l.kind === 'quote', x = quote ? (print ? indent * 0.95 : 36) : 0, w = width - 2 * x;
        // In a letter or a quotation only the paragraphs after the first are set in.
        const first = quote ? (before === 'quote' && print) : !(print && l.flush), ind = first && !(quote && !print) ? (quote ? indent * 0.8 : indent) : 0;
        const list = this.lines(l, w - ind, w, spec.even), ends = print ? paragraphEnds(list.length) : list.map(() => 0);
        list.forEach((line, k) => row([{ line, x: x + (k ? 0 : ind), width: w - (k ? 0 : ind), at: spec.even && !line.last ? 'even' : 'left', size, dy: 0, id: l.id }], ends[k] + (!line.last && line.pieces[line.pieces.length - 1]?.t.endsWith('-') ? 60 : 0)));
      }
      if (fresh && out.length > at) { const k = out.findIndex((r, i) => i >= at && !r.air); if (k > 0) out[k].fresh = true; fresh = false; }
      before = l.kind;
    }
    // A heading inside the chapter keeps two lines of what follows it.
    for (let k = 0; k < out.length - 1; k++) if (out[k].end === Infinity && out[k + 1].end === 0 && out[k].put[0]?.at === 'left' && out[k].put[0].line.pieces[0]?.look === 'b') out[k + 1].end = 200;
    while (out.length && out[out.length - 1].air) out.pop();
    return out;
  }

  /** The head of a chapter as one tall row: the number small above, the title large. */
  heading(label: string, title: readonly Run[], id: string, depth: number): Made {
    const { spec, type, width } = this, { size, lead } = spec, put: Put[] = [];
    if (spec.kind === 'typed') {
      // About a third down the page, in the same letters as everything else.
      let k = depth;
      for (const runs of [label ? [{ text: label }] : [], title]) for (const line of this.centred(runs, size, width * 0.8)) put.push({ line, x: 0, width, at: 'centre', size, dy: k++ * lead, id });
      return { h: k + 1, end: Infinity, put };
    }
    const text = runsText(title).trim(), big = size * (text.length > 40 ? 1.5 : 1.8), step = big * 1.18;
    let y = lead * 3;
    if (label && text) { const t = type.fit(label).toUpperCase(), s = size * 0.78, tr = s * 0.16; put.push({ line: { ...single(t, type, s), w: tracked(t, type.width(t, 'r') * s, tr) }, x: 0, width, at: 'centre', size: s, dy: y, track: tr, id }); y += lead * 2.1; }
    for (const line of this.centred(text ? title : [{ text: label }], big, width * 0.92)) { put.push({ line, x: 0, width, at: 'centre', size: big, dy: y, id }); y += step; }
    if (!put.length) return { h: depth, end: Infinity, put };
    return { h: Math.max(depth, Math.ceil((y - step) / lead + 3)), end: Infinity, put };
  }

  /** Puts a row on a page; `y` is the line its first letters stand on. */
  ink(r: Made, left: number, y: number): Ink[] {
    return r.put.map((p) => {
      const free = p.width - p.line.w, gap = p.line.spaces && ((p.at === 'even' && free / p.line.spaces < p.size * 0.95) || free < 0) ? free / p.line.spaces : 0;
      const x = left + p.x + (p.at === 'centre' ? free / 2 : p.at === 'right' ? free : 0);
      return { x, y: y + p.dy, size: p.size, pieces: p.line.pieces, gap, w: p.line.w + gap * p.line.spaces, ...(p.track ? { track: p.track } : {}), ...(p.id ? { id: p.id } : {}) };
    });
  }
}

const ROMAN: [number, string][] = [[100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
export function roman(n: number): string { let out = ''; for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; } return out; }
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** The whole book as it is printed. */
export async function printPages(script: Script, need: Needs): Promise<Pages> {
  const words = bookWords(script.blocks), one = printSpec(script.book, 0);
  // A first guess at the length, so that the inside margin is right the first time for nearly every book.
  const perPage = (one.room * (one.w - 1.4 * IN)) / (one.size * 0.43) / 6.1;
  let guess = Math.max(24, Math.round(words / perPage) + 12);
  for (let round = 0; ; round++) {
    const p = await setBook(script, printSpec(script.book, guess, need.divide), need), n = p.sheets.length;
    if (insideFor(n) === insideFor(guess) || round >= 2 || insideFor(guess) > insideFor(n) && round) return { ...p, inside: insideFor(guess) };
    guess = n;
  }
}

async function setBook(script: Script, spec: Spec, need: Needs): Promise<Pages> {
  const { type } = need, book = script.book, units = bookUnits(script), order = bookOrder(units), t = titleWords(script), sheets: Sheet[] = [], starts = new Map<string, number>();
  type.odd = 0;
  const set = new Setter(spec, type, `${book?.face ?? 'g'}|${spec.divide ? langOf(book).id : ''}|${spec.w}`), { lead, size, room } = spec, width = set.width;
  const left = (right: boolean) => (right ? spec.inside : spec.outside);
  const isRight = () => sheets.length % 2 === 0;
  const blank = () => sheets.push({ ink: [], no: '', is: 'blank', right: isRight() });
  const recto = () => { if (!isRight()) blank(); };
  const centre = (text: string, y: number, s: number, right: boolean, look: Look = 'r', track = 0): Ink[] => {
    const lines = breakLines([{ t: type.fit(text, look), look }], type, { size: s, first: width, width, even: false });
    return lines.map((l, k) => { const w = tracked(l.pieces.map((p) => p.t).join(''), l.w, track); return { x: left(right) + (width - w) / 2, y: y + k * s * 1.25, size: s, pieces: l.pieces, gap: 0, w, ...(track ? { track } : {}) }; });
  };
  const of = units.length + 2;
  let done = 0;
  const step = async () => { need.tell?.(Math.min(++done, of), of); await breathe(); if (need.signal?.aborted) throw new Stopped(); };

  /** Rows onto pages of their own. The first page may already hold something above. */
  const flow = (rows: Made[], is: Sheet['is'], extra: (s: Sheet, k: number) => void) => {
    cutPages(rows, room, isRight()).forEach((c, k) => {
      const right = isRight(), s: Sheet = { ink: [], no: '', is: k ? 'text' : is, right };
      let y = spec.top;
      for (let i = c.from; i < c.to; i++) { s.ink.push(...set.ink(rows[i], left(right), y)); y += rows[i].h * lead; }
      extra(s, k);
      sheets.push(s);
    });
  };
  const foot = (s: Sheet) => { const f = size * 0.92, w = type.width(s.no, 'r') * f; s.ink.push({ x: left(s.right) + (width - w) / 2, y: spec.h - 0.47 * IN, size: f, pieces: [{ t: s.no, look: 'r' }], gap: 0, w }); };
  const headSize = size * 0.7, headTrack = headSize * 0.14, headFit = (text: string) => {
    let x = type.fit(text).toUpperCase();
    while (x.length > 8 && tracked(x, type.width(x, 'r') * headSize, headTrack) > width) x = `${x.slice(0, -3).trimEnd()}…`;
    return x;
  };
  const verso = headFit(t.author || t.title), rectoHead = headFit(t.title);
  const running = (s: Sheet) => { const h = s.right ? rectoHead : verso; if (h) s.ink.push(...centre(h, spec.top - lead * 1.05 - size * 0.55, headSize, s.right, 'r', headTrack)); };

  // ---------- before the story ----------
  const third = spec.h * 0.3, big = Math.min(size * 2.6, (width * 0.98) / Math.max(1, Math.max(...t.title.split(' ').map((w) => type.width(type.fit(w), 'r')))));
  sheets.push({ ink: centre(t.title, third, size * 1.35, true), no: 'i', is: 'front', right: true });
  if (order.also.length) for (const u of order.also) flow([set.heading('', u.title, u.id, 6), ...set.rows(u.lines)], 'front', (_, k) => { if (!k) starts.set(u.id, sheets.length); }); else blank();
  recto();
  {
    const ink = centre(t.title, third, big, true), after = third + (ink.length - 1) * big * 1.25;
    if (t.subtitle) ink.push(...centre(t.subtitle, after + size * 2.4, size * 1.2, true, 'i'));
    if (t.author) ink.push(...centre(t.author, Math.max(after + size * 7, spec.h * 0.52), size * 1.4, true));
    if (book?.publisher) ink.push(...centre(book.publisher, spec.h - 0.95 * IN, size * 0.95, true));
    sheets.push({ ink, no: '', is: 'front', right: true });
  }
  if (order.copyright.length) for (const u of order.copyright) {
    // Small, at the foot of the back of the title page.
    const s = Math.max(7.5, size * 0.76), ld = s * 1.36, right = isRight(), ink: Ink[] = [];
    let y = 0;
    for (const l of u.lines) { for (const b of breakLines(pieces(l.runs, type, false), type, { size: s, first: width, width, even: false })) { ink.push({ x: left(right), y, size: s, pieces: b.pieces, gap: 0, w: b.w, id: l.id }); y += ld; } y += ld * 0.55; }
    const off = Math.max(spec.top, spec.h - 0.9 * IN - y);
    starts.set(u.id, sheets.length);
    sheets.push({ ink: ink.map((i) => ({ ...i, y: i.y + off })), no: '', is: 'front', right });
  }
  for (const u of order.quiet) {
    recto();
    starts.set(u.id, sheets.length);
    const rows = set.rows(u.role === 'dedication' ? u.lines.map((l) => (l.kind === 'p' || l.kind === 'centre' ? { ...l, of: undefined, kind: 'centre', runs: l.runs.map((r) => ({ ...r, italic: !r.italic })) } : l)) : u.lines.map((l) => (l.kind === 'p' ? { ...l, of: undefined, kind: 'quote' } : l)));
    flow([{ h: 7, end: Infinity, put: [] }, ...rows], 'front', () => undefined);
  }
  await step();
  const heads = order.body.filter((u) => u.role !== 'loose' && unitName(u)), listed = heads.length > 1 && !book?.noContents, contentsAt = { at: 0, pages: 0 };
  if (listed) {
    recto();
    // How many pages the contents take is known before what they say: every chapter is one line, or two where its name is long.
    const probe = contents(set, [...order.front, ...heads].map((u) => ({ u, no: '888' })), room);
    contentsAt.at = sheets.length; contentsAt.pages = probe.length;
    probe.forEach(() => sheets.push({ ink: [], no: '', is: 'front', right: isRight() }));
  }
  for (const u of order.front) {
    recto();
    starts.set(u.id, sheets.length);
    flow([set.heading(u.label, u.title, u.id, 10), ...set.rows(u.lines)], 'opening', () => undefined);
  }
  recto();
  const story = sheets.length;
  sheets.forEach((s, i) => { s.no = roman(i + 1); });

  // ---------- the story, and what comes after it ----------
  for (const u of order.body) {
    if (u.kind === 'part' || !book?.anySide || sheets.length === story) recto();
    if (u.kind === 'part') {
      starts.set(u.id, sheets.length);
      const name = runsText(u.title).trim() || 'Part', m = /^(.{2,30}?)\s*[:–—]\s+(.+)$/.exec(name);
      const top: Made = { h: 8, end: Infinity, put: [] }, head = m ? set.heading(m[1], [{ text: m[2] }], u.id, 8) : set.heading('', u.title, u.id, 8);
      flow([{ ...top, h: 6 }, head, ...set.rows(u.lines)], 'part', () => undefined);
      recto();
      continue;
    }
    if (u.id) starts.set(u.id, sheets.length);
    const rows = set.rows(u.lines), head = u.silent ? null : set.heading(u.label, u.title, u.id, 10);
    flow(head ? [head, ...rows] : rows, 'opening', () => undefined);
    await step();
  }
  const last = sheets.length;
  const by = book?.multiple ?? 2;
  while (sheets.length % by) blank();
  sheets.forEach((s, i) => { if (i >= story) s.no = String(i - story + 1); });

  if (listed) {
    const no = (u: Unit) => sheets[starts.get(u.id) ?? 0]?.no ?? '';
    const pages = contents(set, [...order.front, ...heads].map((u) => ({ u, no: no(u) })), room);
    pages.slice(0, contentsAt.pages).forEach((rows, k) => { const s = sheets[contentsAt.at + k]; let y = spec.top; for (const r of rows) { s.ink.push(...set.ink(r, left(s.right), y)); y += r.h * lead; } });
  }
  sheets.forEach((s, i) => {
    if (s.is === 'blank' || s.is === 'part' || (s.is === 'front' && !(listed && i >= contentsAt.at && i < contentsAt.at + contentsAt.pages))) return;
    foot(s);
    if (s.is === 'text') running(s);
  });
  return { w: spec.w, h: spec.h, sheets, story: last - story, starts, odd: type.odd, kind: 'print' };
}

/** The contents, page by page. A long title turns over; its number stands beside its last line. */
function contents(set: Setter, list: { u: Unit; no: string }[], room: number): Made[][] {
  const { spec, type, width } = set, { size } = spec, col = width * 0.84, rows: Made[] = [set.heading('', [{ text: 'Contents' }], '', 8)];
  list.forEach(({ u, no }, i) => {
    const part = u.kind === 'part';
    if (part && i) rows.push({ h: 1, end: 0, air: true, put: [] });
    const name = unitName(u), lines = breakLines([{ t: type.fit(name, part ? 'i' : 'r'), look: part ? 'i' : 'r' }], type, { size, first: col, width: col - size * 1.5, even: false });
    lines.forEach((line, k) => rows.push({ h: 1, end: part || k < lines.length - 1 ? Infinity : 0, put: [{ line, x: k ? size * 1.5 : 0, width, at: 'left', size, dy: 0, id: u.id }, ...(k === lines.length - 1 ? [{ line: single(no, type, size), x: 0, width, at: 'right' as const, size, dy: 0 }] : [])] }));
  });
  return fillPages(rows, room).map((c) => rows.slice(c.from, c.to));
}

// ---------- the typed manuscript ----------
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
/** What the first page or the title page says at the top right. */
export const aboutWords = (blocks: readonly Block[]): string => `about ${thousands(roundWords(bookWords(blocks)))} words`;
/** Surname / KEYWORD / page. */
export const slug = (t: TitleWords): string => [t.surname, t.key].filter(Boolean).join(' / ');

export async function typedPages(script: Script, need: Needs): Promise<Pages> {
  const { type } = need, book = script.book, spec = typedSpec(script.paper, book), t = titleWords(script), sheets: Sheet[] = [], starts = new Map<string, number>();
  type.odd = 0;
  // The copyright page is the publisher's: a manuscript goes without one.
  const units = bookUnits(script).filter((u) => u.role !== 'copyright');
  const set = new Setter(spec, type, `${book?.courier ? 'c' : 't'}|${spec.under ? 'u' : ''}`), { size, lead, room } = spec, width = set.width, X = spec.inside;
  const put = (text: string, y: number, at: 'left' | 'centre' | 'right'): Ink => { const line = single(type.fit(text), type, size), x = at === 'left' ? 0 : at === 'right' ? width - line.w : (width - line.w) / 2; return { x: X + x, y, size, pieces: line.pieces, gap: 0, w: line.w }; };
  const contact = [t.author, ...t.contact].filter((l, i, a) => l && a.indexOf(l) === i);
  const top = (): Ink[] => [...contact.map((l, k) => put(l, IN + 11 + k * 14, 'left')), put(aboutWords(script.blocks), IN + 11, 'right')];
  const named = (y: number): { ink: Ink[]; end: number } => {
    const ink: Ink[] = [];
    for (const [text, gap] of [[t.title, 0], [t.subtitle, 0], [t.author ? `by ${t.author}` : '', 0]] as const) if (text) for (const l of breakLines([{ t: type.fit(text), look: 'r' }], type, { size, first: width * 0.8, width: width * 0.8, even: false })) { ink.push({ x: X + (width - l.w) / 2, y: y + gap, size, pieces: l.pieces, gap: 0, w: l.w }); y += lead; }
    return { ink, end: y };
  };
  const together = !!book?.together;
  if (!together) sheets.push({ ink: [...top(), ...named(spec.h * 0.42).ink], no: '', is: 'front', right: true });
  let n = 0;
  const head = slug(t);
  if (!units.length && together) sheets.push({ ink: [...top(), ...named(spec.h * 0.42).ink], no: '1', is: 'opening', right: true });
  for (const [i, u] of units.entries()) {
    const rows = u.silent && u.role !== 'loose' ? [{ h: 8, end: Infinity, put: [] }, ...set.rows(u.lines.map((l) => (l.kind === 'p' && u.role === 'dedication' ? { ...l, of: undefined, kind: 'centre' as const } : l)))] : set.rows(u.lines);
    // A dedication or an epigraph stands on a page that is not counted: page 1 is the first page of the text.
    const quiet = u.role === 'dedication' || u.role === 'epigraph';
    const lead1 = !quiet && together && !units.slice(0, i).some((x) => x.role !== 'dedication' && x.role !== 'epigraph');
    // The first page of all holds the details and the title, so the chapter starts below them.
    const first: Made[] = lead1 ? [{ h: Math.max(8, Math.ceil((contact.length * 14 + 24) / lead) + 5) + 4, end: Infinity, put: [] }] : [];
    if (!u.silent) first.push(set.heading(u.label, u.title, u.id, lead1 ? 0 : 7));
    if (u.id) starts.set(u.id, sheets.length);
    const all = [...first, ...rows];
    fillPages(all, room).forEach((c, k) => {
      const s: Sheet = { ink: [], no: quiet ? '' : String(++n), is: quiet ? 'front' : u.kind === 'part' ? 'part' : k ? 'text' : 'opening', right: true };
      let y = spec.top;
      for (let r = c.from; r < c.to; r++) { s.ink.push(...set.ink(all[r] as Made, X, y)); y += all[r].h * lead; }
      if (lead1 && !k) s.ink.push(...top(), ...named(spec.top + (first[0].h - 5) * lead).ink);
      else if (!quiet) s.ink.push(put([head, s.no].filter(Boolean).join(' / '), 0.5 * IN + 10, 'right'));
      sheets.push(s);
    });
    need.tell?.(i + 1, units.length);
    if (i % 4 === 3) { await breathe(); if (need.signal?.aborted) throw new Stopped(); }
  }
  return { w: spec.w, h: spec.h, sheets, story: n, starts, odd: type.odd, kind: 'typed' };
}
