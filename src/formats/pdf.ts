// The industry PDF: 12 pt Courier Prime, embedded, drawn line for line from the page counting, so
// the PDF has exactly the pages the app shows. Made on the device; nothing is sent anywhere.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import type { Script } from '../model/ast';
import { outline } from '../spen/ink';
import type { Sketch } from '../spen/ink';
import { toRuns } from './emphasis';
import { LAYOUT, PAPER, paginate, rowEl } from '../pagination/paginate';
import type { Cell, PageLayout, Row } from '../pagination/paginate';
import { lineLeft, numberLeft, scenesFor } from '../model/formats';
import { frontPages } from '../features/front';
import { pageMargins } from '../features/print';

export interface PdfFonts { regular: Uint8Array; bold: Uint8Array; italic: Uint8Array; boldItalic: Uint8Array }

export interface PdfOptions {
  titlePage: boolean;
  /** The cast, place and time page of a stage play, after the title page. */
  front: boolean;
  sceneNumbers: boolean;
  /** Words printed faintly on every page, or empty for none. */
  watermark: string;
  /** Across the page on a slant, or small at the foot. */
  watermarkMode: 'across' | 'foot';
  /** Only the pages with a revision mark on them. */
  revisedOnly: boolean;
  /** Printed beside the revision colour, e.g. "20 Dec 2026". */
  date: string;
  /** The shot lists, on pages of their own after the script. */
  shots: boolean;
  /** Margin notes drawn by hand, beside their lines. */
  ink: boolean;
  /**
   * Sides: only the pages that hold a line in `keep`, with every other line left off them, the
   * lines in `mark` highlighted, and `label` at the foot. The pages keep their true numbers.
   */
  sides?: { keep: ReadonlySet<string>; mark: ReadonlySet<string>; label: string };
}
export const DEFAULT_PDF: PdfOptions = { titlePage: true, front: true, sceneNumbers: true, watermark: '', watermarkMode: 'across', revisedOnly: false, date: '', shots: false, ink: false };

const IN = 72;          // points to the inch
const SIZE = 12;        // 12 pt
const LINE = 12;        // 6 lines to the inch
const CH = 7.2;         // 10 letters to the inch
const INK = rgb(0, 0, 0);

export function hex(c: string) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(0.5, 0.5, 0.5);
}

/** Characters the font has no drawing for would stop the export: swap the common ones, drop the rest. */
export function safe(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...').replace(/\t/g, ' ')) {
    out += known.has(ch.codePointAt(0)!) ? ch : ch === '\u2014' || ch === '\u2013' ? '-' : '?';
  }
  return out;
}

/** `pages` is every sheet in the file; `scriptPages` only the script's own, which is what the top bar counts; `titlePage` whether one stands in front. */
export interface PdfResult { bytes: Uint8Array; pages: number; scriptPages: number; titlePage: boolean; /** Sheets of the cast, place and time page. */ front?: number }

/**
 * What the app says after saving: the script's pages by the same count as the top bar, and the
 * title page and shot-list pages named apart, so "Page 1 of 2" and "PDF saved" never seem to disagree.
 */
export function pdfSaid(r: Pick<PdfResult, 'pages' | 'scriptPages' | 'titlePage' | 'front'>): string {
  const n = (k: number, one: string) => `${k} ${k === 1 ? one : `${one}s`}`;
  const extra = r.pages - r.scriptPages - (r.titlePage ? 1 : 0) - (r.front ?? 0);
  const parts = [n(r.scriptPages, 'page'), ...(r.titlePage ? ['a title page'] : []), ...(r.front ? ['the cast page'] : []), ...(extra > 0 ? [`${n(extra, 'page')} of shot lists`] : [])];
  return `PDF saved: ${parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join(' and ')}.`;
}

/** Breaks text into lines of at most `width` letters, at spaces where it can. */
export function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  width = Math.max(1, Math.floor(width));
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w.length > width) { if (line) { out.push(line); line = ''; } out.push(w.slice(0, width)); w = w.slice(width); }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += ' ' + w;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/** Draws a sketch to fit a box whose top left corner is (x, top). */
export function drawSketch(pg: PDFPage, sk: Pick<Sketch, 'w' | 'h' | 'strokes'>, x: number, top: number, w: number, h: number): void {
  if (!sk.strokes.length || !sk.w || !sk.h) return;
  const scale = Math.min(w / sk.w, h / sk.h);
  for (const k of sk.strokes) {
    const d = outline(k);
    if (d) pg.drawSvgPath(d, { x, y: top, scale, color: k.color === 'ink' ? INK : hex(k.color), borderWidth: 0 });
  }
}

type Style = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // bold 1, italic 2, underline 4
/**
 * Reads the emphasis of a block back onto its printed lines. The lines hold the same letters in
 * the same order (wrapped, sometimes in capitals), so each letter is looked up a little way ahead;
 * a letter that is not found is simply printed plain.
 */
class Emphasis {
  private src: { ch: string; st: Style }[] = [];
  private p = 0;
  constructor(text: string) {
    for (const r of toRuns(text.replace(/\[\[[\s\S]*?\]\]/g, ''))) {
      const st = ((r.bold ? 1 : 0) | (r.italic ? 2 : 0) | (r.underline ? 4 : 0)) as Style;
      for (const ch of r.text) this.src.push({ ch: ch.toUpperCase(), st });
    }
  }
  restart(): void { this.p = 0; }
  line(text: string): Style[] {
    const out: Style[] = [];
    let last: Style = 0;
    for (const ch of text) {
      if (/\s/.test(ch)) { out.push(last & 4 ? last : 0); continue; }
      let j = this.p, missed = 0, found = -1;
      const want = ch.toUpperCase();
      while (j < this.src.length && missed < 4) {
        if (this.src[j].ch === want) { found = j; break; }
        if (!/\s/.test(this.src[j].ch)) missed++;
        j++;
      }
      if (found < 0) { last = 0; out.push(0); continue; }
      this.p = found + 1;
      last = this.src[found].st;
      out.push(last);
    }
    // A space is underlined only between two underlined letters.
    for (let k = 0; k < out.length; k++) if (/\s/.test(text[k] ?? '') && !((out[k - 1] ?? 0) & 4 && (out[k + 1] ?? 0) & 4)) out[k] = 0;
    return out;
  }
}

/** Makes the PDF. `layout` may be passed when it is already worked out; it must come from the same script. */
export async function makePdf(script: Script, fonts: PdfFonts, options: Partial<PdfOptions> = {}, layout?: PageLayout, sketches?: ReadonlyMap<string, Sketch>): Promise<PdfResult> {
  const opts = { ...DEFAULT_PDF, ...options };
  const lay = layout ?? paginate(script.blocks, { paper: script.paper, lock: script.lockedPages, format: script.format, set: script.pageSet });
  const P = lay.profile;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
  // The slanted faces go into the file only when the script has emphasis.
  const marked = script.blocks.some((b) => /[*_]/.test(b.text)) || Object.values(P.el).some((e) => e.italic);
  const italic = marked ? await doc.embedFont(fonts.italic, { subset: true }) : regular;
  const boldItalic = marked ? await doc.embedFont(fonts.boldItalic, { subset: true }) : bold;
  const W = PAPER[script.paper].w * IN, H = PAPER[script.paper].h * IN;
  const right = Math.min(LAYOUT.right, PAPER[script.paper].w - 1) * IN;
  const tp = script.titlePage;
  doc.setTitle(tp.title || script.title);
  if (tp.author) doc.setAuthor(tp.author.replace(/\n/g, ', '));
  doc.setCreator('Scriptwright');
  doc.setProducer('Scriptwright');

  const draw = (pg: PDFPage, text: string, x: number, y: number, font = regular, size = SIZE) => {
    const t = safe(font, text);
    if (t.trim()) pg.drawText(t, { x, y, size, font, color: INK });
  };
  const centered = (pg: PDFPage, text: string, y: number, font = regular) => {
    const t = safe(font, text);
    draw(pg, t, (W - font.widthOfTextAtSize(t, SIZE)) / 2, y, font);
  };
  const watermark = (pg: PDFPage) => {
    const words = safe(bold, opts.watermark.trim());
    if (!words) return;
    if (opts.watermarkMode === 'foot') {
      const size = 9;
      pg.drawText(words, { x: (W - bold.widthOfTextAtSize(words, size)) / 2, y: 0.45 * IN, size, font: bold, color: INK, opacity: 0.45 });
      return;
    }
    // As big as fits along the diagonal, through the middle of the page.
    const angle = Math.atan2(H, W);
    const span = Math.hypot(W, H) * 0.72;
    const size = Math.min(96, (span / bold.widthOfTextAtSize(words, 100)) * 100);
    const tw = bold.widthOfTextAtSize(words, size);
    pg.drawText(words, {
      x: W / 2 - (Math.cos(angle) * tw) / 2 + Math.sin(angle) * size * 0.3,
      y: H / 2 - (Math.sin(angle) * tw) / 2 - Math.cos(angle) * size * 0.3,
      size, font: bold, color: INK, opacity: 0.12, rotate: degrees((angle * 180) / Math.PI),
    });
  };

  // ----- the title page -----
  const titled = opts.titlePage && !opts.sides && !!(tp.title || tp.author);
  if (titled) {
    const pg = doc.addPage([W, H]);
    let y = H - 3.6 * IN;
    const title = (tp.title || script.title).toUpperCase();
    centered(pg, title, y, bold);
    const tw = bold.widthOfTextAtSize(safe(bold, title), SIZE);
    pg.drawLine({ start: { x: (W - tw) / 2, y: y - 2 }, end: { x: (W + tw) / 2, y: y - 2 }, thickness: 0.8, color: INK });
    if (tp.issue?.trim()) { y -= LINE * 2; centered(pg, tp.issue.trim(), y); }
    y -= LINE * 4;
    if (tp.credit) { centered(pg, tp.credit, y); y -= LINE * 2; }
    for (const l of tp.author.split('\n').filter(Boolean)) { centered(pg, l, y); y -= LINE; }
    if (tp.source) { y -= LINE * 2; for (const l of tp.source.split('\n')) { centered(pg, l, y); y -= LINE; } }
    const foot = [...tp.draft.split('\n'), ...tp.contact.split('\n')].filter((l) => l.trim());
    foot.forEach((l, k) => draw(pg, l, 1.5 * IN, IN + (foot.length - 1 - k) * LINE));
    watermark(pg);
  }

  const fronts = opts.front && !opts.sides && !opts.revisedOnly ? frontPages(script) : [];
  for (const lines of fronts) {
    const pg = doc.addPage([W, H]);
    lines.forEach((l, k) => {
      if (!l) return;
      const y = H - IN - (k + 1) * LINE + 3;
      for (const x of l.and ? [l, l.and] : [l]) {
        draw(pg, x.text, x.left * IN, y);
        if (x.head) pg.drawLine({ start: { x: x.left * IN, y: y - 1.6 }, end: { x: x.left * IN + safe(regular, x.text).length * CH, y: y - 1.6 }, thickness: 0.6, color: INK });
      }
    });
    watermark(pg);
  }

  // ----- the script -----
  const byId = new Map(script.blocks.map((b) => [b.id, b]));
  const numbers = new Map(P.sceneNumbers ? scenesFor(script.blocks, P).map((s) => [s.id, s.n]) : []);
  const setOf = new Map(script.revisions.sets.map((s) => [s.id, s]));
  const revOf = (id: string | null | undefined) => (id ? byId.get(id)?.revisionSetId : undefined);
  const rowRevs = (r: Row): string[] => (r.kind === 'dual' ? [revOf(r.l?.blockId), revOf(r.r?.blockId)] : [revOf(r.blockId)]).filter((x): x is string => !!x);
  // The colour of the draft: the running revision, or the latest one with marks in the script.
  const used = new Set(script.blocks.map((b) => b.revisionSetId).filter(Boolean));
  const current = script.revisions.active ?? [...script.revisions.sets].reverse().find((s) => used.has(s.id))?.id;
  const currentSet = current ? setOf.get(current) : undefined;

  const emph = new Map<string, Emphasis>();
  /** A printed line of a block, with its bold, italic and underline. Every letter keeps its own column. */
  const styled = (pg: PDFPage, text: string, x: number, y: number, base: PDFFont, blockId: string | null, cue = false, lead = 0) => {
    const b = blockId ? byId.get(blockId) : undefined;
    // The letters are settled first, so every one of them has its column before the styles are read.
    text = safe(base, text);
    // OMITTED is printed in place of the heading: it has none of the heading's emphasis.
    // A counted heading (PAGE ONE) has letters the writer never typed, so its emphasis cannot be read back.
    if (!b || !/[*_]/.test(b.text) || (b.type === 'scene' && b.omitted) || ((b.type === 'scene' || b.type === 'shot') && P.auto[b.type])) { draw(pg, text, x, y, base); return; }
    let e = emph.get(b.id);
    if (!e) { e = new Emphasis(b.text); emph.set(b.id, e); }
    // A bracket run into the speech is not in the block's own words: it prints plain.
    if (lead) { draw(pg, text.slice(0, lead), x, y, base); text = text.slice(lead); x += lead * CH; }
    // A name is printed again at the top of the next page: read it from its start each time.
    if (cue) e.restart();
    const st = e.line(text);
    const chars = [...text];
    for (let a = 0; a < chars.length;) {
      let z = a + 1;
      while (z < chars.length && st[z] === st[a]) z++;
      const heavy = base === bold || base === boldItalic || !!(st[a] & 1), slant = base === italic || base === boldItalic || !!(st[a] & 2);
      draw(pg, chars.slice(a, z).join(''), x + a * CH, y, heavy ? (slant ? boldItalic : bold) : slant ? italic : regular);
      if (st[a] & 4) pg.drawLine({ start: { x: x + a * CH, y: y - 1.6 }, end: { x: x + z * CH, y: y - 1.6 }, thickness: 0.6, color: INK });
      a = z;
    }
  };
  const pinOf = new Map((opts.ink && sketches ? script.pins : []).map((p) => [p.blockId, sketches!.get(p.sketchId)]));
  const inked = new Set<string>();

  /** A page that is not printed is still read, so a paragraph that runs on to a printed page keeps its place. */
  const pass = (text: string, blockId: string | null | undefined, cue = false, lead = 0) => {
    const b = blockId ? byId.get(blockId) : undefined;
    if (!b || !/[*_]/.test(b.text)) return;
    let e = emph.get(b.id);
    if (!e) { e = new Emphasis(b.text); emph.set(b.id, e); }
    if (cue) e.restart();
    e.line(safe(regular, text).slice(lead));
  };
  let scriptPages = 0;
  const sides = opts.sides;
  // Header, footer and CONTINUED, when the script asks for them. They sit in the margins.
  const margins = pageMargins(script, lay, opts.date);
  const HILITE = rgb(1, 0.92, 0.42);
  lay.pages.forEach((p, index) => {
    const revised = p.rows.some((r) => rowRevs(r).length > 0);
    // Sides: which rows of this page belong to a chosen scene ((MORE) goes with the line above it).
    let prev = false;
    const show = p.rows.map((r) => {
      if (!sides) return true;
      if (r.kind === 'blank') return false;
      if (r.kind === 'dual') prev = sides.keep.has(r.l?.blockId ?? '') || sides.keep.has(r.r?.blockId ?? '');
      else if (r.blockId) prev = sides.keep.has(r.blockId);
      return prev;
    });
    if ((opts.revisedOnly && !revised) || (sides && !show.some(Boolean))) {
      for (const r of p.rows) {
        if (r.kind === 'dual') { if (r.l) pass(r.l.text, r.l.blockId, r.l.kind === 'character'); if (r.r) pass(r.r.text, r.r.blockId, r.r.kind === 'character'); }
        else if (r.kind !== 'blank' && r.as !== 'who') pass(r.text, r.blockId, r.kind === 'character', r.lead);
      }
      return;
    }
    scriptPages++;
    const pg = doc.addPage([W, H]);
    const top = H - 0.5 * IN - 9;
    if (index > 0 || sides || p.no) {
      const label = `${p.no ?? p.label}.`;
      draw(pg, label, right - label.length * CH, top);
    }
    if (currentSet && revised) {
      // A page that carries a change says which revision it belongs to, with its colour and date.
      pg.drawRectangle({ x: 1.5 * IN, y: top - 1, width: 9, height: 9, color: hex(currentSet.color), borderColor: INK, borderWidth: 0.4 });
      draw(pg, `${currentSet.name} Revision${opts.date ? ' - ' + opts.date : ''}`.toUpperCase(), 1.5 * IN + 14, top, regular, 9);
    }
    const m = margins?.[index];
    if (m?.header) draw(pg, m.header, 1.5 * IN, top + LINE);
    // A watermark at the foot has the usual place: the footer then stands below it.
    if (m?.footer) draw(pg, m.footer, 1.5 * IN, (opts.watermark.trim() && opts.watermarkMode === 'foot' ? 0.28 : 0.5) * IN);
    if (m?.top) draw(pg, 'CONTINUED:', 1.5 * IN, H - IN + LINE + 3);
    if (m?.bottom) draw(pg, '(CONTINUED)', right - 11 * CH, H - IN - (lay.perPage + 2) * LINE + 3);
    if (sides?.label) draw(pg, sides.label, 1.5 * IN, 0.3 * IN, regular, 9);
    const lit = (blockId: string | null | undefined, x: number, y: number, len: number) => {
      if (sides && blockId && sides.mark.has(blockId) && len > 0) pg.drawRectangle({ x: x - 2, y: y - 3, width: len * CH + 4, height: LINE, color: HILITE });
    };
    const seen = new Set<string>();
    const cell = (c: Cell | null | undefined, col: 0 | 1, y: number) => { if (c) { lit(c.blockId, LAYOUT.dual[col][c.kind] * IN, y, safe(regular, c.text).length); styled(pg, c.text, LAYOUT.dual[col][c.kind] * IN, y, regular, c.blockId, c.kind === 'character'); } };
    const ink = (blockId: string | null | undefined, y: number) => {
      const sk = blockId && !inked.has(blockId) ? pinOf.get(blockId) : undefined;
      if (!sk || !blockId) return;
      inked.add(blockId);
      drawSketch(pg, sk, right + 0.12 * IN, y + LINE - 3, 0.8 * IN, 0.8 * IN);
    };
    p.rows.forEach((r, k) => {
      const y = H - IN - (k + 1) * LINE + 3;
      if (r.kind === 'blank') return;
      if (!show[k]) {
        // Not part of these sides: left off the page, but still read so emphasis keeps its place.
        if (r.kind === 'dual') { if (r.l) pass(r.l.text, r.l.blockId, r.l.kind === 'character'); if (r.r) pass(r.r.text, r.r.blockId, r.r.kind === 'character'); }
        else if (r.as !== 'who') pass(r.text, r.blockId, r.kind === 'character', r.lead);
        return;
      }
      if (rowRevs(r).length) draw(pg, '*', right + 0.25 * IN, y);
      if (r.kind === 'dual') { cell(r.l, 0, y); cell(r.r, 1, y); ink(r.l?.blockId, y); ink(r.r?.blockId, y); return; }
      ink(r.blockId, y);
      if (r.kind === 'scene' && r.blockId && !seen.has(r.blockId)) {
        seen.add(r.blockId);
        const n = numbers.get(r.blockId);
        if (n && opts.sceneNumbers) { draw(pg, n, 0.75 * IN, y); draw(pg, n, right + 0.5 * IN, y); }
      }
      // Every line is placed by the format's profile, the same figures the page counting used.
      const el = rowEl(P, r);
      const font = el.bold ? (el.italic ? boldItalic : bold) : el.italic ? italic : regular;
      const text = safe(font, r.text);
      const x = lineLeft(r.center ? { ...el, align: 'center' } : el, text.length, right / IN) * IN;
      if (r.kind !== 'more') lit(r.blockId, r.tag ? P.el.character.left * IN : x, y, r.tag ? Math.round((x - P.el.character.left * IN) / CH) + text.length : text.length);
      if (r.no) draw(pg, `${r.no}.`, numberLeft(P, r.no) * IN, y);
      if (r.tag) draw(pg, r.tag, P.el.character.left * IN, y);
      // Who is in the scene is worked out by the app: there is nothing in the heading to read it back from.
      if (r.as === 'who') draw(pg, text, x, y, font);
      else styled(pg, text, x, y, font, r.blockId, r.kind === 'character', r.lead);
      for (const [a, z] of r.under ?? []) pg.drawLine({ start: { x: x + a * CH, y: y - 1.6 }, end: { x: x + z * CH, y: y - 1.6 }, thickness: 0.6, color: INK });
      if (el.underline && text.trim()) pg.drawLine({ start: { x, y: y - 1.6 }, end: { x: x + text.length * CH, y: y - 1.6 }, thickness: 0.6, color: INK });
    });
    watermark(pg);
  });
  // ----- the shot lists -----
  if (opts.shots && !opts.revisedOnly && !sides) {
    const left = 1.5 * IN, FRAME_W = 1.6 * IN, FRAME_H = 0.9 * IN;
    const width = Math.floor((right - left - FRAME_W - 0.2 * IN) / CH);
    let pg: PDFPage | null = null, y = 0;
    const page = () => { pg = doc.addPage([W, H]); y = H - IN - LINE + 3; draw(pg, 'SHOT LIST', left, H - 0.5 * IN - 9, bold); watermark(pg); return pg; };
    const room = (lines: number) => { if (!pg || y - lines * LINE < IN) page(); return pg!; };
    for (const sc of scenesFor(script.blocks, P)) {
      const shots = script.scenes[sc.id]?.shots ?? [];
      if (!shots.length) continue;
      draw(room(8), `${sc.n}  ${(sc.head || 'UNTITLED SCENE').toUpperCase()}`, left, y, bold);
      y -= LINE * 2;
      shots.forEach((shot, k) => {
        const sk = shot.sketchId ? sketches?.get(shot.sketchId) : undefined;
        const head = [shot.framing, shot.movement, shot.lens].map((x) => x.trim()).filter(Boolean).join(' · ') || 'Shot';
        const lines = [...wrapText(`${k + 1}. ${head}`, width), ...(shot.note.trim() ? wrapText(shot.note.trim(), width - 3).map((l) => '   ' + l) : [])];
        const tall = Math.max(lines.length, sk && sk.strokes.length ? 5 : 0) + 1;
        const p = room(tall);
        lines.forEach((l, n) => draw(p, l, left, y - n * LINE));
        if (sk && sk.strokes.length) {
          const fx = right - FRAME_W, top = y + LINE - 3;
          p.drawRectangle({ x: fx, y: top - FRAME_H, width: FRAME_W, height: FRAME_H, borderColor: INK, borderWidth: 0.5 });
          drawSketch(p, sk, fx + 2, top - 2, FRAME_W - 4, FRAME_H - 4);
        }
        y -= tall * LINE;
      });
      y -= LINE;
    }
  }
  if (!doc.getPageCount()) doc.addPage([W, H]);
  const bytes = await doc.save({ useObjectStreams: false });
  return { bytes, pages: doc.getPageCount(), scriptPages, titlePage: titled, ...(fronts.length ? { front: fronts.length } : {}) };
}
