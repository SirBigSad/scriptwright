// Reading a screenplay out of a PDF. A PDF holds no elements, only words at places on a page, so
// each line is told apart by how far in from the left it starts, the way a reader's eye does it.
// It works for PDFs made from text (this app's, Final Draft's and the like), not for scanned pages.
import { makeBlock } from '../model/ast';
import type { Block, BlockType } from '../model/ast';

/** One run of words on a page: where it starts (points from the left and from the bottom), how wide it is. */
export interface PdfWord { x: number; y: number; w: number; text: string }
export interface PdfLine { x: number; y: number; end: number; text: string }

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
    let text = '', end = ws[0].x;
    for (const w of ws) {
      const ch = w.text.length ? w.w / w.text.length : 7.2;
      const gap = w.x - end;
      if (text && gap > ch * 0.3 && !text.endsWith(' ') && !w.text.startsWith(' ')) text += ' '.repeat(gap > ch * 2.5 ? 3 : 1);
      text += w.text;
      end = w.x + w.w;
    }
    out.push({ x: ws[0].x, y, end, text: text.replace(/\s+$/, '') });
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
  all.forEach((lines, page) => {
    const top = lines[0]?.y ?? 0;
    for (const l of lines) {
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
      if (joins && (last!.page === page || type === 'dialogue' || (type === 'action' && !/[.?!:"”)]$/.test(prev.text)))) prev.text += (prev.text.endsWith('-') ? '' : ' ') + t;
      else blocks.push(makeBlock(type, t));
      last = { type, y: l.y, page };
    }
  });
  return { blocks, title };
}

/** The part of pdf.js this needs (so the tests and the app can each bring their own build of it). */
export interface PdfReader { getDocument(src: { data: Uint8Array }): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }> }> } }

/** Reads the words of every page. Throws when the PDF cannot be opened. */
export async function wordsOfPdf(pdfjs: PdfReader, bytes: Uint8Array): Promise<PdfWord[][]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out: PdfWord[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    out.push(content.items.flatMap((it) => {
      const i = it as { str?: string; transform?: number[]; width?: number };
      return typeof i.str === 'string' && i.transform ? [{ x: i.transform[4], y: i.transform[5], w: i.width ?? i.str.length * 7.2, text: i.str }] : [];
    }));
  }
  return out;
}
