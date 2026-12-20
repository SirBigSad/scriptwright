// The industry PDF: 12 pt Courier Prime, embedded, drawn line for line from the page counting, so
// the PDF has exactly the pages the app shows. Made on the device; nothing is sent anywhere.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import type { Script } from '../model/ast';
import { scenes as findScenes } from '../model/rules';
import { LAYOUT, PAPER, paginate } from '../pagination/paginate';
import type { Cell, PageLayout, Row } from '../pagination/paginate';

export interface PdfFonts { regular: Uint8Array; bold: Uint8Array; italic: Uint8Array }

export interface PdfOptions {
  titlePage: boolean;
  sceneNumbers: boolean;
  /** Words printed faintly on every page, or empty for none. */
  watermark: string;
  /** Across the page on a slant, or small at the foot. */
  watermarkMode: 'across' | 'foot';
  /** Only the pages with a revision mark on them. */
  revisedOnly: boolean;
  /** Printed beside the revision colour, e.g. "20 Dec 2026". */
  date: string;
}
export const DEFAULT_PDF: PdfOptions = { titlePage: true, sceneNumbers: true, watermark: '', watermarkMode: 'across', revisedOnly: false, date: '' };

const IN = 72;          // points to the inch
const SIZE = 12;        // 12 pt
const LINE = 12;        // 6 lines to the inch
const CH = 7.2;         // 10 letters to the inch
const INK = rgb(0, 0, 0);

function hex(c: string) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(0.5, 0.5, 0.5);
}

/** Characters the font has no drawing for would stop the export: swap the common ones, drop the rest. */
function safe(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...').replace(/\t/g, ' ')) {
    out += known.has(ch.codePointAt(0)!) ? ch : ch === '\u2014' || ch === '\u2013' ? '-' : '?';
  }
  return out;
}

export interface PdfResult { bytes: Uint8Array; pages: number; scriptPages: number }

/** Makes the PDF. `layout` may be passed when it is already worked out; it must come from the same script. */
export async function makePdf(script: Script, fonts: PdfFonts, options: Partial<PdfOptions> = {}, layout?: PageLayout): Promise<PdfResult> {
  const opts = { ...DEFAULT_PDF, ...options };
  const lay = layout ?? paginate(script.blocks, { paper: script.paper, lock: script.lockedPages });
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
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
  if (opts.titlePage && (tp.title || tp.author)) {
    const pg = doc.addPage([W, H]);
    let y = H - 3.6 * IN;
    const title = (tp.title || script.title).toUpperCase();
    centered(pg, title, y, bold);
    const tw = bold.widthOfTextAtSize(safe(bold, title), SIZE);
    pg.drawLine({ start: { x: (W - tw) / 2, y: y - 2 }, end: { x: (W + tw) / 2, y: y - 2 }, thickness: 0.8, color: INK });
    y -= LINE * 4;
    if (tp.credit) { centered(pg, tp.credit, y); y -= LINE * 2; }
    for (const l of tp.author.split('\n').filter(Boolean)) { centered(pg, l, y); y -= LINE; }
    if (tp.source) { y -= LINE * 2; for (const l of tp.source.split('\n')) { centered(pg, l, y); y -= LINE; } }
    const foot = [...tp.draft.split('\n'), ...tp.contact.split('\n')].filter((l) => l.trim());
    foot.forEach((l, k) => draw(pg, l, 1.5 * IN, IN + (foot.length - 1 - k) * LINE));
    watermark(pg);
  }

  // ----- the script -----
  const byId = new Map(script.blocks.map((b) => [b.id, b]));
  const numbers = new Map(findScenes(script.blocks).map((s) => [s.id, s.n]));
  const setOf = new Map(script.revisions.sets.map((s) => [s.id, s]));
  const revOf = (id: string | null | undefined) => (id ? byId.get(id)?.revisionSetId : undefined);
  const rowRevs = (r: Row): string[] => (r.kind === 'dual' ? [revOf(r.l?.blockId), revOf(r.r?.blockId)] : [revOf(r.blockId)]).filter((x): x is string => !!x);
  // The colour of the draft: the running revision, or the latest one with marks in the script.
  const used = new Set(script.blocks.map((b) => b.revisionSetId).filter(Boolean));
  const current = script.revisions.active ?? [...script.revisions.sets].reverse().find((s) => used.has(s.id))?.id;
  const currentSet = current ? setOf.get(current) : undefined;

  let scriptPages = 0;
  lay.pages.forEach((p, index) => {
    const revised = p.rows.some((r) => rowRevs(r).length > 0);
    if (opts.revisedOnly && !revised) return;
    scriptPages++;
    const pg = doc.addPage([W, H]);
    const top = H - 0.5 * IN - 9;
    if (index > 0) {
      const label = `${p.label}.`;
      draw(pg, label, right - label.length * CH, top);
    }
    if (currentSet && revised) {
      // A page that carries a change says which revision it belongs to, with its colour and date.
      pg.drawRectangle({ x: 1.5 * IN, y: top - 1, width: 9, height: 9, color: hex(currentSet.color), borderColor: INK, borderWidth: 0.4 });
      draw(pg, `${currentSet.name} Revision${opts.date ? ' - ' + opts.date : ''}`.toUpperCase(), 1.5 * IN + 14, top, regular, 9);
    }
    const seen = new Set<string>();
    const cell = (c: Cell | null | undefined, col: 0 | 1, y: number) => { if (c) draw(pg, c.text, LAYOUT.dual[col][c.kind] * IN, y); };
    p.rows.forEach((r, k) => {
      const y = H - IN - (k + 1) * LINE + 3;
      if (r.kind === 'blank') return;
      if (rowRevs(r).length) draw(pg, '*', right + 0.25 * IN, y);
      if (r.kind === 'dual') { cell(r.l, 0, y); cell(r.r, 1, y); return; }
      if (r.kind === 'scene' && r.blockId && !seen.has(r.blockId)) {
        seen.add(r.blockId);
        const n = numbers.get(r.blockId);
        if (n && opts.sceneNumbers) { draw(pg, n, 0.75 * IN, y); draw(pg, n, right + 0.5 * IN, y); }
      }
      const font = r.kind === 'scene' ? bold : regular;
      const text = safe(font, r.text);
      if (r.kind === 'transition') draw(pg, text, right - text.length * CH, y, font);
      else if (r.center) draw(pg, text, LAYOUT.action * IN + (right - LAYOUT.action * IN - text.length * CH) / 2, y, font);
      else {
        const x = r.kind === 'character' ? LAYOUT.character : r.kind === 'paren' ? LAYOUT.paren : r.kind === 'dialogue' ? LAYOUT.dialogue : r.kind === 'more' ? LAYOUT.more : LAYOUT.action;
        draw(pg, text, x * IN, y, font);
      }
    });
    watermark(pg);
  });
  if (!doc.getPageCount()) doc.addPage([W, H]);
  const bytes = await doc.save({ useObjectStreams: false });
  return { bytes, pages: doc.getPageCount(), scriptPages };
}
