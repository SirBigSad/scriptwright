// The pages of a book as a PDF: every line exactly where src/book/pages.ts put it, with its letters
// drawn closer where the face asks for it, and the faces in the file.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFOperator, PDFOperatorNames as Op } from 'pdf-lib';
import type { PDFFont } from 'pdf-lib';
import { plainFont } from '../comic/plainfont';
import { Stopped } from './pages';
import type { Pages } from './pages';
import { Letters, LOOKS } from './type';
import type { Family, Look } from './type';

/** The faces as the PDF maker can use them, joined letters and all. */
export const family = (f: Family): Family => Object.fromEntries(LOOKS.map((l) => [l, plainFont(f[l], true)])) as Family;

const n = (x: number) => { const t = x.toFixed(3).replace(/\.?0+$/, ''); return t === '-0' || t === '' ? '0' : t; };
export interface PdfNeeds { type: Letters; info: { title: string; author: string; lang: string }; tell?: (n: number, of: number) => void; signal?: AbortSignal }

export async function pagesPdf(pages: Pages, need: PdfNeeds): Promise<Uint8Array> {
  const { type } = need, doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(need.info.title, { showInWindowTitleBar: true });
  if (need.info.author) doc.setAuthor(need.info.author);
  doc.setCreator('Scriptwright'); doc.setProducer('Scriptwright');
  doc.setLanguage(need.info.lang);
  const used = new Set<Look>();
  for (const s of pages.sheets) for (const i of s.ink) for (const p of i.pieces) used.add(p.look);
  const fonts = new Map<Look, { font: PDFFont; name: PDFName; words: Map<string, string[]> }>();
  for (const l of used) fonts.set(l, { font: await doc.embedFont(type.family[l], { subset: true }), name: PDFName.of(`F${l}`), words: new Map() });
  /** The letters of a word as the file writes them, one entry for each shape drawn. */
  const code = (word: string, look: Look): string[] => {
    const f = fonts.get(look)!;
    let c = f.words.get(word);
    if (!c) { c = f.font.encodeText(word).asString().match(/.{4}/g) ?? []; f.words.set(word, c); }
    return c;
  };
  let k = 0;
  for (const s of pages.sheets) {
    const page = doc.addPage([pages.w, pages.h]), ops: PDFOperator[] = [], under: { x: number; y: number; w: number; size: number }[] = [];
    for (const f of fonts.values()) page.node.setFontDictionary(f.name, f.font.ref);
    if (s.ink.length) ops.push(PDFOperator.of(Op.BeginText));
    for (const i of s.ink) {
      let font: Look | null = null, x = i.x;
      ops.push(PDFOperator.of(Op.SetTextMatrix, ['1', '0', '0', '1', n(i.x), n(pages.h - i.y)]));
      for (const p of i.pieces) {
        if (font !== p.look) { ops.push(PDFOperator.of(Op.SetFontAndSize, [fonts.get(p.look)!.name, n(i.size)])); font = p.look; }
        // Letters and spaces of one look are one string, with how far each is moved between them.
        let out = '[<', w = 0;
        for (const part of p.t.split(/( )/)) {
          if (!part) continue;
          const c = code(part, p.look), sh = type.shape(part, p.look), more = (part === ' ' ? i.gap : 0) + (i.track ?? 0);
          c.forEach((g, j) => { const pull = (c.length === sh.kern.length ? sh.kern[j] : 0) - (more * 1000) / i.size; out += g; if (Math.abs(pull) > 0.4) out += `>${n(pull)}<`; });
          w += sh.w * i.size + more * (part === ' ' ? 1 : c.length);
        }
        ops.push(PDFOperator.of(Op.ShowTextAdjusted, [`${out}>]`]));
        if (p.u) under.push({ x, y: pages.h - i.y - i.size * 0.13, w, size: i.size });
        x += w;
      }
    }
    if (s.ink.length) ops.push(PDFOperator.of(Op.EndText));
    for (const u of under) ops.push(PDFOperator.of(Op.AppendRectangle, [n(u.x), n(u.y), n(u.w), n(u.size * 0.05)]), PDFOperator.of(Op.FillNonZero));
    if (ops.length) page.pushOperators(...ops);
    if (++k % 12 === 0) { need.tell?.(k, pages.sheets.length); await new Promise((r) => setTimeout(r, 0)); if (need.signal?.aborted) throw new Stopped(); }
  }
  // The number each page carries, for the reader's own page box: i, ii, iii, then 1, 2, 3.
  if (pages.kind === 'print') {
    const story = pages.sheets.findIndex((s) => s.no === '1'), nums = doc.context.obj([0, { S: 'r' }, ...(story > 0 ? [story, { S: 'D' }] : [])]);
    doc.catalog.set(PDFName.of('PageLabels'), doc.context.obj({ Nums: nums }));
  }
  return doc.save({ useObjectStreams: true, objectsPerTick: 40 });
}
