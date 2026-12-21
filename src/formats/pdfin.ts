// Reading a screenplay out of a PDF. A PDF holds no elements, only words at places on a page, so
// each line is told apart by how far in from the left it starts, the way a reader's eye does it.
// It works for PDFs made from text (this app's, Final Draft's and the like), not for scanned pages.
//
// Two speeches side by side are found by their two names standing on one line, and come back as a
// dual pair. Bold and italic are read from the name of the font each run was set in, and come back
// as emphasis marks. Underlining cannot be recovered: in a PDF it is a drawn line, not part of the words.
import { makeBlock, uid } from '../model/ast';
import type { Block, BlockType } from '../model/ast';
import { fromRuns, joinRuns } from './emphasis';
import type { Run } from './emphasis';

/** One run of words on a page: where it starts (points from the left and from the bottom), how wide it is, and its font's weight and slant when known. */
export interface PdfWord { x: number; y: number; w: number; text: string; bold?: boolean; italic?: boolean }
export interface PdfLine {
  x: number; y: number; end: number; text: string;
  /** The words it was joined from, left to right. */
  words?: PdfWord[];
  /** The same text as styled runs (the texts of the runs joined give `text` before its end is trimmed). */
  runs?: Run[];
}

/** Words on one line joined into text: gaps become spaces, a wide gap three of them. */
function joinWords(ws: readonly PdfWord[]): { text: string; end: number; runs: Run[] } {
  let text = '', end = ws[0]?.x ?? 0;
  const runs: Run[] = [];
  for (const w of ws) {
    const ch = w.text.length ? w.w / w.text.length : 7.2;
    const gap = w.x - end;
    if (text && gap > ch * 0.3 && !text.endsWith(' ') && !w.text.startsWith(' ')) {
      const pad = ' '.repeat(gap > ch * 2.5 ? 3 : 1);
      text += pad;
      runs[runs.length - 1].text += pad;
    }
    text += w.text;
    runs.push({ text: w.text, ...(w.bold ? { bold: true } : {}), ...(w.italic ? { italic: true } : {}) });
    end = w.x + w.w;
  }
  return { text, end, runs };
}
/** The part of some runs from letter `from`, `len` letters long. */
function sliceRuns(runs: readonly Run[], from: number, len: number): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const r of runs) {
    const a = Math.max(from, at), z = Math.min(from + len, at + r.text.length);
    if (z > a) out.push({ ...r, text: r.text.slice(a - at, z - at) });
    at += r.text.length;
  }
  return out;
}
/** A line's words `t` (a piece of its text) with their emphasis marks. Headings, names and transitions are set bold or slanted as a whole by many programs: that is not emphasis. */
function marked(l: PdfLine, t: string, type: BlockType): string {
  const runs = l.runs;
  if (!runs || !runs.some((r) => r.bold || r.italic)) return t;
  const at = l.text.indexOf(t);
  if (at < 0) return t;
  let part = sliceRuns(runs, at, t.length);
  const inked = part.filter((r) => r.text.trim());
  for (const k of ['bold', 'italic'] as const) {
    if ((type === 'scene' || type === 'character' || type === 'transition' || type === 'shot') && inked.every((r) => r[k])) part = part.map((r) => { const c = { ...r }; delete c[k]; return c; });
  }
  // Letters that are themselves marks would be read as emphasis later: such a line is left plain.
  if (/[*_]/.test(t)) return t;
  return fromRuns(joinRuns(part));
}
/** Two pieces of one paragraph joined; emphasis that ran over the line end becomes one stretch again. */
function joinText(a: string, b: string): string {
  const sep = a.endsWith('-') ? '' : ' ';
  const m1 = /(\*{1,3})$/.exec(a), m2 = /^(\*{1,3})/.exec(b);
  if (sep && m1 && m2 && m1[1] === m2[1] && a.length > m1[1].length && b.length > m2[1].length) return a.slice(0, -m1[1].length) + sep + b.slice(m2[1].length);
  return a + sep + b;
}

/** Words into lines: the same height on the page is one line; gaps become spaces. */
export function linesOf(words: readonly PdfWord[]): PdfLine[] {
  const rows = new Map<number, PdfWord[]>();
  for (const w of words) {
    if (!w.text.trim()) continue;
    let key = Math.round(w.y);
    for (const k of [key - 1, key + 1]) if (rows.has(k)) key = k;
    rows.set(key, [...(rows.get(key) ?? []), w]);
  }
  const out: PdfLine[] = [];
  for (const [y, ws] of rows) {
    ws.sort((a, b) => a.x - b.x);
    const { text, end, runs } = joinWords(ws);
    out.push({ x: ws[0].x, y, end, text: text.replace(/\s+$/, ''), words: ws, runs });
  }
  return out.sort((a, b) => b.y - a.y);
}

const IN = 72;
const isHeading = (t: string) => /^(INT\.?\/EXT\.?|INT\/EXT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)[ .]/.test(t) && t === t.toUpperCase();

/** A whole PDF (its pages, top to bottom) into blocks. Answers the blocks and the title, if the first page is a title page. */
export function blocksFromPdf(pages: readonly (readonly PdfWord[])[]): { blocks: Block[]; title: string } {
  let all = pages.map((p) => linesOf(p));
  let title = '';
  // The left edge of the writing: the furthest left that a fair share of the lines start at
  // (scene numbers and page furniture sit further out, but there are few of them).
  const NUMBERED = /^([A-Z]?\d+[A-Z]*) {3}(.+?)(?: {3}\1)?$/;
  const count = new Map<number, number>();
  let total = 0;
  // (Counted without the first page when there are more: a title page has its own edges.)
  let least = Infinity;
  for (const p of all.length > 1 ? all.slice(1) : all) for (const l of p) {
    if (l.text.trim()) least = Math.min(least, l.x);
    if (l.text.trim().length < 4 || NUMBERED.test(l.text.trim())) continue;
    const k = Math.round(l.x / 3) * 3;
    count.set(k, (count.get(k) ?? 0) + 1); total++;
  }
  const left = [...count.entries()].filter(([, n]) => n >= Math.max(2, total * 0.04)).sort((a, b) => a[0] - b[0])[0]?.[0] ?? (Number.isFinite(least) ? least : 1.5 * IN);
  // A first page with no line of writing at that edge that reads like script is the title page.
  // A title page: short, no scene heading, its first line set in from the edge (a title is centred),
  // and no name with a speech under it. When unsure it is kept as writing: better a stray line than a lost page.
  const at = (l: { x: number }) => (l.x - left) / IN;
  const first = all[0] ?? [];
  const speech = first.some((l, k) => k > 0 && at(l) >= 0.8 && at(l) < 1.35 && at(first[k - 1]) >= 1.95 && at(first[k - 1]) < 3.2);
  if (all.length > 1 && first.length && first.length < 25 && at(first[0]) > 0.45 && !speech && !first.some((l) => isHeading(l.text.trim().replace(NUMBERED, '$2').trim()))) {
    title = all[0][0].text.trim();
    all = all.slice(1);
  }
  const blocks: Block[] = [];
  let last: { type: BlockType; y: number; page: number } | null = null;
  let carried = false; // a speech that goes on over the page
  // ----- two speeches side by side -----
  const bare = (t: string) => t.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  const isName = (t: string) => /\p{L}/u.test(bare(t)) && bare(t) === bare(t).toUpperCase() && bare(t).length <= 30;
  /** Where the right-hand column starts (points), when this line is two names side by side. */
  const dualSplit = (l: PdfLine): number | null => {
    const ws = l.words;
    if (!ws || ws.length < 2) return null;
    // The widest gap between two words on the line.
    let cut = -1, widest = 0;
    for (let k = 1; k < ws.length; k++) { const gap = ws[k].x - (ws[k - 1].x + ws[k - 1].w); if (gap > widest) { widest = gap; cut = k; } }
    if (cut < 1 || widest < 36) return null;
    const a = (ws[0].x - left) / IN, b = (ws[cut].x - left) / IN;
    if (a < 0.5 || a > 1.8 || b < 2.6 || b > 5) return null;
    if (!isName(joinWords(ws.slice(0, cut)).text) || !isName(joinWords(ws.slice(cut)).text)) return null;
    // The right-hand speech starts about an inch left of its name; nothing of the left one reaches past a little before that.
    return left + (b - 1.3) * IN;
  };
  /** Reads a side-by-side pair starting at line i. Answers the line after it. */
  const readDual = (lines: readonly PdfLine[], i: number, split: number): number => {
    const g = uid();
    const cols: Record<'L' | 'R', Block[]> = { L: [], R: [] };
    let j = i;
    for (; j < lines.length; j++) {
      if (j > i && lines[j - 1].y - lines[j].y >= 16) break; // a blank line ends the pair
      // The right column begins at the first word that starts past the split with a gap before it.
      const all = lines[j].words ?? [];
      let cut = all.findIndex((w, k) => w.x >= split && (k === 0 || w.x - (all[k - 1].x + all[k - 1].w) >= 10));
      if (cut < 0) cut = all.length;
      for (const side of ['L', 'R'] as const) {
        const ws = side === 'L' ? all.slice(0, cut) : all.slice(cut);
        if (!ws.length) continue;
        const joined = joinWords(ws);
        const piece: PdfLine = { x: ws[0].x, y: lines[j].y, end: joined.end, text: joined.text.trim(), runs: sliceRuns(joined.runs, joined.text.length - joined.text.trimStart().length, joined.text.trim().length) };
        let t = piece.text.replace(/\s+\*+$/, '');
        if (!t || /^\*+$/.test(t)) continue;
        const col = cols[side], open = col[col.length - 1];
        const type: BlockType = !col.length ? 'character' : /^\(/.test(t) || (open.type === 'paren' && !/\)$/.test(open.text)) ? 'paren' : 'dialogue';
        if (type === 'character') t = t.replace(/\s*\(CONT['’]D\)\s*$/i, '');
        const text = marked(piece, t, type);
        if (open && open.type === type && type !== 'character') open.text = joinText(open.text, text);
        else col.push(makeBlock(type, text, { dualGroup: g, dualSide: side }));
      }
    }
    blocks.push(...cols.L, ...cols.R);
    return j;
  };
  all.forEach((lines, page) => {
    const top = lines[0]?.y ?? 0;
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li];
      const split = dualSplit(l);
      if (split !== null) {
        li = readDual(lines, li, split) - 1;
        last = { type: 'dialogue', y: lines[li].y, page };
        carried = false;
        continue;
      }
      let t = l.text.trim().replace(/\s+\*+$/, '');
      let off = (l.x - left) / IN;
      // Marks in the margin and the line at the top of a page (its number, the revision) are not writing.
      if (!t || /^\*+$/.test(t)) continue;
      if (l.y >= top - 1 && off > 2.5 && (/^[A-Z]?\d+[A-Z]*\.$/.test(t) || /\bREVISION\b/.test(t))) continue;
      // A scene number in the margin, before the heading and often after it too.
      const numbered = NUMBERED.exec(t);
      if (numbered && off < -0.3) { t = numbered[2].trim(); off = 0; }
      else if (off < -0.3) off = 0; // further out than the margin: still writing, never dropped
      if (/^\(MORE\)$/i.test(t)) { carried = true; continue; }
      const open = blocks[blocks.length - 1];
      let type: BlockType;
      if (off < 0.45) type = isHeading(t) ? 'scene' : 'action';
      else if (off < 1.35) type = 'dialogue';
      else if (off < 1.95) type = /^\(/.test(t) || (open?.type === 'paren' && !/\)$/.test(open.text)) ? 'paren' : 'dialogue';
      else if (off < 3.2) type = 'character';
      else type = 'transition';
      if (type !== 'character') carried = false;
      if (type === 'action' && l.end > 6.9 * IN && off > 0.2) type = 'transition';
      if (type === 'action' && /^[A-Z ]+TO:$/.test(t) && l.end > 6.5 * IN) type = 'transition';
      // The name printed again at the top of a page for a speech that goes on: not a new speech.
      if (type === 'character' && carried && /\(CONT['’]D\)\s*$/i.test(t)) { last = { type: 'dialogue', y: l.y, page }; carried = false; continue; }
      if (type === 'character') t = t.replace(/\s*\(CONT['’]D\)\s*$/i, '');
      const prev = blocks[blocks.length - 1];
      const near = last && last.type === type && (last.page === page ? last.y - l.y < 16 : true);
      const joins = prev && near && prev.type === type && (type === 'action' || type === 'dialogue' || type === 'paren' || (type === 'scene' && last!.page === page));
      const words = marked(l, t, type);
      if (joins && !prev.dualGroup && (last!.page === page || type === 'dialogue' || (type === 'action' && !/[.?!:"”)]$/.test(prev.text.replace(/[*]+$/, ''))))) prev.text = joinText(prev.text, words);
      else blocks.push(makeBlock(type, words));
      last = { type, y: l.y, page };
    }
  });
  return { blocks, title };
}

/** The part of pdf.js this needs (so the tests and the app can each bring their own build of it). */
interface PdfPageLike {
  getTextContent(): Promise<{ items: unknown[] }>;
  /** Reading the page's drawing commands makes pdf.js load its fonts, which is how their names become known. */
  getOperatorList?(): Promise<unknown>;
  commonObjs?: { get(id: string): unknown };
}
export interface PdfReader { getDocument(src: { data: Uint8Array; fontExtraProperties?: boolean }): { promise: Promise<{ numPages: number; getPage(n: number): Promise<PdfPageLike> }> } }

/** What a font's name says about it: "CourierPrime-BoldItalic", "Courier-Oblique". */
export function fontLook(name: string): { bold: boolean; italic: boolean } {
  return { bold: /bold|black|heavy|demi/i.test(name), italic: /italic|oblique|slant/i.test(name) };
}

/** Reads the words of every page. Throws when the PDF cannot be opened. */
export async function wordsOfPdf(pdfjs: PdfReader, bytes: Uint8Array): Promise<PdfWord[][]> {
  // The fonts' names are asked for (they say which words are bold or slanted); pdf.js leaves them out otherwise.
  const doc = await pdfjs.getDocument({ data: bytes.slice(), fontExtraProperties: true }).promise;
  const out: PdfWord[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const looks = new Map<string, { bold: boolean; italic: boolean } | null>();
    let fontsRead = false;
    const lookOf = async (id: string | undefined): Promise<{ bold: boolean; italic: boolean } | null> => {
      if (!id || !page.commonObjs || !page.getOperatorList) return null;
      if (looks.has(id)) return looks.get(id)!;
      let look: { bold: boolean; italic: boolean } | null = null;
      try {
        if (!fontsRead) { fontsRead = true; await page.getOperatorList(); }
        const f = page.commonObjs.get(id) as { name?: unknown } | null;
        if (f && typeof f.name === 'string') look = fontLook(f.name);
      } catch { /* a font that cannot be read: its words come through plain */ }
      looks.set(id, look);
      return look;
    };
    const words: PdfWord[] = [];
    for (const it of content.items) {
      const i = it as { str?: string; transform?: number[]; width?: number; fontName?: string };
      if (typeof i.str !== 'string' || !i.transform) continue;
      const look = i.str.trim() ? await lookOf(i.fontName) : null;
      words.push({ x: i.transform[4], y: i.transform[5], w: i.width ?? i.str.length * 7.2, text: i.str, ...(look?.bold ? { bold: true } : {}), ...(look?.italic ? { italic: true } : {}) });
    }
    out.push(words);
  }
  return out;
}
