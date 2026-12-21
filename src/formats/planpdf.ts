// The plan on paper: index cards (scenes or beats) and plain lists (the outline, the reports), in
// Courier Prime like the script. Made on the device. Fetched only when asked for, like pdf.ts.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb } from 'pdf-lib';
import type { Paper } from '../model/ast';
import { PAPER } from '../pagination/paginate';
import type { PrintCard } from '../features/reports';
import type { PitchPage } from '../features/pitch';
import { hex, safe, wrapText } from './pdf';
import type { PdfFonts } from './pdf';

const IN = 72;
const INK = rgb(0, 0, 0), SOFT = rgb(0.35, 0.35, 0.35), LINE_C = rgb(0.6, 0.6, 0.6);

async function open(title: string, fonts: PdfFonts) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(title);
  doc.setCreator('Scriptwright');
  doc.setProducer('Scriptwright');
  return { doc, regular: await doc.embedFont(fonts.regular, { subset: true }), bold: await doc.embedFont(fonts.bold, { subset: true }) };
}

/** Lines of text, 10 pt, with the title and a page number at the top of every page. */
export async function linesPdf(title: string, lines: readonly string[], fonts: PdfFonts, paper: Paper): Promise<Uint8Array> {
  const { doc, regular, bold } = await open(title, fonts);
  const W = PAPER[paper].w * IN, H = PAPER[paper].h * IN, SIZE = 10, CH = 6, LEAD = 13, left = IN;
  const width = Math.floor((W - 2 * IN) / CH), perPage = Math.floor((H - 2 * IN) / LEAD);
  // A line that fits keeps its columns; a longer one is wrapped under its own indent.
  const all = lines.flatMap((l) => { const lead = /^\s*/.exec(l)![0]; return l.length <= width ? [l.trimEnd()] : wrapText(l.trim(), width - lead.length).map((x) => lead + x); });
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  for (let p = 0; p < pages; p++) {
    const pg = doc.addPage([W, H]);
    pg.drawText(safe(bold, title.toUpperCase()).slice(0, width - 8), { x: left, y: H - 0.6 * IN, size: SIZE, font: bold, color: INK });
    const no = `${p + 1}.`;
    pg.drawText(no, { x: W - IN - no.length * CH, y: H - 0.6 * IN, size: SIZE, font: regular, color: INK });
    all.slice(p * perPage, (p + 1) * perPage).forEach((l, k) => {
      // A line all in capitals is a heading.
      const font = l === l.toUpperCase() && /[A-Z]/.test(l) && !/^\s/.test(l) && !/\s{2,}/.test(l) ? bold : regular;
      const t = safe(font, l);
      if (t.trim()) pg.drawText(t, { x: left, y: H - IN - (k + 1) * LEAD + 3, size: SIZE, font, color: INK });
    });
  }
  return doc.save({ useObjectStreams: false });
}

/** Index cards, eight to a page (two across, four down), each with its colour down the side. */
export async function cardsPdf(title: string, cards: readonly PrintCard[], fonts: PdfFonts, paper: Paper): Promise<Uint8Array> {
  const { doc, regular, bold } = await open(title, fonts);
  const W = PAPER[paper].w * IN, H = PAPER[paper].h * IN, SIZE = 9, CH = 5.4, LEAD = 11;
  const M = 0.5 * IN, GAP = 0.2 * IN, TOP = 0.75 * IN;
  const cw = (W - 2 * M - GAP) / 2, ch = (H - TOP - M - 3 * GAP) / 4;
  const width = Math.floor((cw - 26) / CH), rows = Math.floor((ch - 20) / LEAD);
  for (let p = 0; p * 8 < cards.length; p++) {
    const pg = doc.addPage([W, H]);
    pg.drawText(safe(bold, title.toUpperCase()).slice(0, 90), { x: M, y: H - 0.5 * IN, size: SIZE, font: bold, color: INK });
    const no = `${p + 1}.`;
    pg.drawText(no, { x: W - M - no.length * CH, y: H - 0.5 * IN, size: SIZE, font: regular, color: INK });
    cards.slice(p * 8, p * 8 + 8).forEach((c, k) => {
      const x = M + (k % 2) * (cw + GAP), top = H - TOP - Math.floor(k / 2) * (ch + GAP);
      pg.drawRectangle({ x, y: top - ch, width: cw, height: ch, borderColor: LINE_C, borderWidth: 0.6 });
      pg.drawRectangle({ x, y: top - ch, width: 6, height: ch, color: c.color ? hex(c.color) : LINE_C });
      const put = (text: string, row: number, font = regular, color = INK) => {
        const t = safe(font, text);
        if (t.trim()) pg.drawText(t, { x: x + 16, y: top - 8 - (row + 1) * LEAD + 3, size: SIZE, font, color });
      };
      const head = wrapText(`${c.no}  ${c.head}`, width).slice(0, 2);
      head.forEach((l, n) => put(l, n, bold));
      const room = rows - head.length - 2;
      const text = wrapText(c.text, width).filter((l, n, a) => l || (n > 0 && n < a.length - 1));
      const shown = text.slice(0, room);
      if (text.length > room && shown.length) shown[shown.length - 1] = shown[shown.length - 1].slice(0, width - 3) + '...';
      shown.forEach((l, n) => put(l, head.length + 1 + n));
      if (c.foot) put(wrapText(c.foot, width)[0], rows - 1, regular, SOFT);
    });
  }
  if (!doc.getPageCount()) doc.addPage([W, H]);
  return doc.save({ useObjectStreams: false });
}

/**
 * The pitch on paper: the title and who wrote it in the middle, then each part under its name.
 * Set in 12 pt; if that runs over one page it is set in 10 pt, and only then does it run on.
 */
export async function pitchPdf(page: PitchPage, fonts: PdfFonts, paper: Paper): Promise<{ bytes: Uint8Array; pages: number }> {
  const { doc, regular, bold } = await open(page.title, fonts);
  const W = PAPER[paper].w * IN, H = PAPER[paper].h * IN;
  type Line = { text: string; bold?: boolean; center?: boolean };
  const lay = (size: number) => {
    const ch = size * 0.6, lead = size + 2, width = Math.floor((W - 2 * IN) / ch), perPage = Math.floor((H - 2 * IN) / lead);
    const lines: Line[] = [{ text: page.title.toUpperCase(), bold: true, center: true }];
    if (page.by.length) lines.push({ text: '' }, ...page.by.map((text) => ({ text, center: true })));
    for (const p of page.parts) {
      lines.push({ text: '' }, { text: '' }, { text: p.label.toUpperCase(), bold: true });
      for (const para of p.text.split(/\n\s*\n/)) lines.push({ text: '' }, ...wrapText(para.replace(/\s*\n\s*/g, ' ').trim(), width).map((text) => ({ text })));
    }
    return { size, ch, lead, perPage, lines };
  };
  let L = lay(12);
  if (L.lines.length > L.perPage) L = lay(10);
  for (let p = 0; p * L.perPage < L.lines.length; p++) {
    const pg = doc.addPage([W, H]);
    L.lines.slice(p * L.perPage, (p + 1) * L.perPage).forEach((l, k) => {
      const font = l.bold ? bold : regular;
      const t = safe(font, l.text);
      if (t.trim()) pg.drawText(t, { x: l.center ? (W - t.length * L.ch) / 2 : IN, y: H - IN - (k + 1) * L.lead + 3, size: L.size, font, color: INK });
    });
  }
  return { bytes: await doc.save({ useObjectStreams: false }), pages: doc.getPageCount() };
}
