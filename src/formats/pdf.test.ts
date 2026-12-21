import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { makeBlock as B, newScript } from '../model/ast';
import type { Block } from '../model/ast';
import { paginate } from '../pagination/paginate';
import { makePdf, pdfSaid } from './pdf';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };

/** Everything drawn on the pages, as the PDF's own drawing commands. */
function content(bytes: Uint8Array): string {
  const s = Buffer.from(bytes).toString('latin1');
  let out = '';
  for (const m of s.matchAll(/\/Filter \/FlateDecode[\s\S]*?stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { out += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1') + '\n'; } catch { /* a font file, not drawing */ }
  }
  return out;
}

function longScript(): Block[] {
  const blocks: Block[] = [];
  for (let s = 0; s < 12; s++) {
    blocks.push(B('scene', `INT. ROOM ${s + 1} - DAY`), B('action', 'Something happens here, and it takes a line or two to say what it is. '.repeat(3)));
    for (let k = 0; k < 5; k++) blocks.push(B('character', k % 2 ? 'MAYA' : 'JO'), B('dialogue', 'A speech that goes on for a while. '.repeat(6)));
  }
  return blocks;
}

describe('PDF export', () => {
  it('says how many pages by the top bar\'s count, with the title page named apart, in every format', async () => {
    const acts = () => [B('section', 'Cold Open'), B('scene', 'INT. KITCHEN - DAY'), B('action', 'Maya stirs a pot.'), B('section', 'Act One'), B('scene', ''), B('section', 'Act Two'), B('scene', ''), B('section', 'Tag'), B('scene', '')];
    for (const format of [undefined, 'stage', 'sitcom', 'radio', 'comic'] as const) {
      const s = newScript('Lamp', acts());
      if (format) s.format = format;
      // What the top bar counts.
      const shown = paginate(s.blocks, { paper: s.paper, lock: s.lockedPages, format: s.format }).pages.length;
      const withTitle = await makePdf(s, fonts);
      expect(withTitle.scriptPages).toBe(shown);
      expect(withTitle.titlePage).toBe(true);
      expect(withTitle.pages).toBe(shown + 1);
      expect(pdfSaid(withTitle)).toBe(`PDF saved: ${shown} ${shown === 1 ? 'page' : 'pages'} and a title page.`);
      const bare = await makePdf(s, fonts, { titlePage: false });
      expect(bare.pages).toBe(shown);
      expect(pdfSaid(bare)).toBe(`PDF saved: ${shown} ${shown === 1 ? 'page' : 'pages'}.`);
    }
    expect(pdfSaid({ pages: 7, scriptPages: 4, titlePage: true })).toBe('PDF saved: 4 pages, a title page and 2 pages of shot lists.');
    expect(pdfSaid({ pages: 2, scriptPages: 1, titlePage: false })).toBe('PDF saved: 1 page and 1 page of shot lists.');
  });
  it('has a title page and exactly the pages the app counts, on US Letter', async () => {
    const s = newScript('The Long One', longScript());
    s.titlePage.author = 'Sam Reed';
    const lay = paginate(s.blocks);
    const r = await makePdf(s, fonts);
    expect(lay.pages.length).toBeGreaterThan(3);
    expect(r.pages).toBe(lay.pages.length + 1);
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getPageCount()).toBe(r.pages);
    expect(doc.getPage(1).getSize()).toEqual({ width: 612, height: 792 });
    expect(doc.getTitle()).toBe('The Long One');
    expect(doc.getAuthor()).toBe('Sam Reed');
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe('%PDF-');
  });

  it('embeds Courier Prime', async () => {
    const r = await makePdf(newScript('Fonts', [B('scene', 'INT. A - DAY'), B('action', 'Plain.')]), fonts);
    const raw = Buffer.from(r.bytes).toString('latin1');
    expect(raw).toMatch(/\/FontFile2/);
    expect(raw).toMatch(/CourierPrime/);
  });

  it('sizes the page for A4 and can leave the title page out', async () => {
    const s = newScript('A4', [B('scene', 'INT. A - DAY')]);
    s.paper = 'a4';
    const r = await makePdf(s, fonts, { titlePage: false });
    const size = (await PDFDocument.load(r.bytes)).getPage(0).getSize();
    expect(r.pages).toBe(1);
    expect(Math.round(size.width)).toBe(595);
    expect(Math.round(size.height)).toBe(842);
  });

  it('draws a watermark on every page when asked, and none otherwise', async () => {
    const s = newScript('Marked', longScript());
    const plain = content((await makePdf(s, fonts, { titlePage: false })).bytes);
    const across = await makePdf(s, fonts, { titlePage: false, watermark: 'DRAFT FOR PEDRO' });
    const foot = await makePdf(s, fonts, { titlePage: false, watermark: 'DRAFT FOR PEDRO', watermarkMode: 'foot' });
    const gs = (t: string) => (t.match(/\/GS-?\d+ gs/g) ?? []).length; // a see-through drawing state: only the watermark uses one
    expect(gs(plain)).toBe(0);
    expect(gs(content(across.bytes))).toBe(across.pages);
    expect(gs(content(foot.bytes))).toBe(foot.pages);
  });

  it('prints only the revised pages when asked, with marks', async () => {
    const blocks = longScript();
    blocks[blocks.length - 1] = { ...blocks[blocks.length - 1], revisionSetId: '1' };
    const s = newScript('Revised', blocks);
    const all = await makePdf(s, fonts, { titlePage: false });
    const some = await makePdf(s, fonts, { titlePage: false, revisedOnly: true });
    expect(some.pages).toBe(1);
    expect(all.pages).toBeGreaterThan(3);
    // The revision's colour (Blue, #8FB8E8) is drawn as a swatch at the head of the page.
    const blue = /0\.56\d* 0\.72\d* 0\.9\d* rg/;
    expect(content(some.bytes)).toMatch(blue);
    expect(content((await makePdf(newScript('Clean', longScript()), fonts, { titlePage: false })).bytes)).not.toMatch(blue);
  });

  it('does not stop on characters the font lacks', async () => {
    const s = newScript('Odd “quotes” — and 🎬', [B('scene', 'INT. CAFÉ – NIGHT'), B('action', 'An emoji 🎬, curly “quotes”, an ellipsis… and ‘more’.')]);
    const r = await makePdf(s, fonts);
    expect(r.pages).toBe(2);
  });
});
