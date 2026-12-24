// The comic script on paper: what each page says about itself, how far in the words stand, and that
// it goes out to every kind of file and back without losing a word.
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { readDocx, writeDocx } from '../formats/docx';
import { parseFdx, writeFdx } from '../formats/fdx';
import { parseFountain, writeFountain } from '../formats/fountain';
import { makePdf } from '../formats/pdf';
import { writeHtml, writeRtf } from '../formats/rich';
import { checkFormat } from '../features/check';
import { comicArt } from '../guide/comicart';
import { sampleComic } from '../guide/samples';
import { makeBlock as B, newScript } from '../model/ast';
import type { Block, PageSet, Script } from '../model/ast';
import { BALLOON, PANEL_MOST, comicPages, habits } from '../model/comic';
import { profileOf, writtenOut } from '../model/formats';
import { tidyScript } from '../model/tidy';
import { paginate } from './paginate';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
const comic = (blocks: Block[], set?: PageSet): Script => ({ ...newScript('Low <Tide> & Co', blocks), format: 'comic', ...(set ? { pageSet: set } : {}) });
const rows = (s: Script) => paginate(s.blocks, { paper: s.paper, format: s.format, set: s.pageSet }).pages.map((p) => p.rows.map((r) => `${r.no ? `${r.no}. ` : ''}${r.tag ? `${r.tag} ` : ''}${r.text}`));
const read = (b: readonly Block[]) => b.filter((x) => x.type !== 'section').map((x) => `${x.type}|${x.text}`);

describe('the comic script on paper', () => {
  it('each page has its own sheet, a heading that counts its panels, and numbers that start again', () => {
    const l = rows(sampleComic());
    expect(l.map((p) => p[0])).toEqual(['PAGE ONE (FOUR PANELS)', 'PAGES TWO AND THREE (TWO PANELS)', 'PAGE FOUR (FIVE PANELS)', 'PAGE FIVE (THREE PANELS)']);
    for (const p of l) { expect(p).toContain('Panel 1.'); expect(p.some((r) => r.startsWith('1. '))).toBe(true); }
    expect(l[0].slice(3, 10)).toEqual(['Panel 1.', 'Wide. Dawn on an empty beach, the sea a long way out. MINA,', 'nine, walks towards us with a bucket.', '', '1. CAPTION', 'The tide went out on a Tuesday and forgot to', 'come back.']);
    expect(l[0]).toContain('3. OTTO (OFF)');
  });
  it('a page that needs a second sheet says so at the top of it', () => {
    const long = Array.from({ length: 9 }, (_, i) => [B('shot', ''), B('action', `${i} ${'The rain comes down on the tin roof and does not stop. '.repeat(4)}`)]).flat();
    const l = rows(comic([B('scene', ''), ...long, B('scene', ''), B('shot', ''), B('action', 'Dry.')]));
    expect(l.length).toBeGreaterThanOrEqual(3);
    expect(l[1][0]).toMatch(/^PAGE ONE \(CONTINUED\)/);
    expect(l.at(-1)![0]).toBe('PAGE TWO (ONE PANEL)');
  });
  it('the numbers, the header and the place of the names are choices, and no word changes with them', () => {
    const s = sampleComic(), all = rows(s).flat().join(' ');
    const off = rows({ ...s, pageSet: { noNumbers: true } }).flat();
    expect(off).toContain('CAPTION');
    expect(off.some((r) => /^\d+\. /.test(r))).toBe(false);
    const beside = rows({ ...s, pageSet: { namesBeside: true } }).flat();
    expect(beside.some((r) => /CAPTION:? The tide went out/.test(r))).toBe(true);
    for (const w of ['forgot', 'Otto', 'warm']) { expect(all).toContain(w); expect(beside.join(' ')).toContain(w); }
  });
  it('in the PDF the words stand under their speaker, and the title is on every sheet', async () => {
    const s = sampleComic(), pdf = await makePdf(s, fonts, { titlePage: false });
    const doc = await (pdfjs as unknown as { getDocument: (o: object) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str: string; transform: number[] }[] }> }> }> } }).getDocument({ data: pdf.bytes.slice(), verbosity: 0 }).promise;
    expect(doc.numPages).toBe(4);
    for (let p = 1; p <= 4; p++) {
      const items = (await (await doc.getPage(p)).getTextContent()).items.filter((i) => i.str.trim());
      expect(items.map((i) => i.str).join(' ')).toMatch(/Low Tide.*Issue 1.*Your name/);
      if (p > 1) continue;
      const x = (t: string) => items.find((i) => i.str.trim().startsWith(t))!.transform[4];
      expect(x('CAPTION')).toBe(180); expect(x('The tide went')).toBe(180); expect(x('Panel 1.')).toBe(108); expect(x('Wide.')).toBe(108);
    }
  });
});

describe('the comic script in files', () => {
  it('Word, RTF and web pages use real indents: no tab and no run of spaces', () => {
    const s = sampleComic();
    const xml = strFromU8(unzipSync(writeDocx(s))['word/document.xml']), rtf = writeRtf(s), html = writeHtml(s), body = html.slice(html.indexOf('<body'));
    expect(xml).not.toMatch(/<w:tab\/>/);
    for (const t of [...xml.matchAll(/<w:t[^>]*>([^<]*)</g)].map((m) => m[1])) expect(t).not.toMatch(/\t| {3}/);
    expect(xml).toMatch(/PAGE ONE \(FOUR PANELS\)/);
    expect(rtf).not.toMatch(/\\tab\b/); expect(rtf).toMatch(/\\li\d{3,}/);
    expect(rtf).not.toMatch(/\w {3,}\w/);
    expect(body).not.toMatch(/\t|&nbsp;&nbsp;|\w {3,}\w/);
    for (const out of [xml, rtf, html]) for (const w of ['PAGES TWO AND THREE (TWO PANELS)', 'Panel 1.', 'CAPTION', 'SKRITCH']) expect(out).toContain(w);
  });
  it('a title or a line with < and & in it stays text', () => {
    const s = comic([B('scene', ''), B('shot', ''), B('action', '<img src=x onerror=alert(1)>'), B('character', '<b>'), B('dialogue', 'R & D')]);
    expect(writeHtml(s)).not.toMatch(/<img|<b>\s*<\/b>/);
    expect(strFromU8(unzipSync(writeDocx(s))['word/document.xml'])).not.toContain('<img');
  });
  it('a Word file of our own comes back line for line', () => {
    const s = sampleComic(), back = readDocx(writeDocx(s));
    expect(back.own).toBe(true);
    expect(read(back.blocks)).toEqual(read(s.blocks));
  });
  it('Final Draft and Fountain keep every line, with the counted headings written out', () => {
    const s = sampleComic(), want = read(writtenOut(s.blocks, profileOf('comic')));
    expect(read(parseFdx(writeFdx({ ...s, blocks: writtenOut(s.blocks, profileOf('comic')) })).blocks)).toEqual(want);
    // Fountain has capitals for a speaker and no lines for shots: the words are what is compared.
    const flat = (l: string[]) => l.map((x) => x.split('|')[1].toUpperCase().trim()).filter(Boolean);
    expect(flat(read(parseFountain(writeFountain({ ...s, blocks: writtenOut(s.blocks, profileOf('comic')) })).blocks))).toEqual(flat(want));
  });
  it('the choices about the page and the issue open as they were saved, and nonsense is left out', () => {
    const s = { ...sampleComic(), pageSet: { noNumbers: true, noHeader: true, namesBeside: true } };
    const back = tidyScript(JSON.parse(JSON.stringify(s)));
    expect(back.pageSet).toEqual(s.pageSet); expect(back.titlePage.issue).toBe('Issue 1');
    expect(tidyScript({ ...JSON.parse(JSON.stringify(s)), pageSet: { noNumbers: 'yes' } }).pageSet).toBeUndefined();
    expect(tidyScript(JSON.parse(JSON.stringify(newScript('Old', [B('action', 'A.')])))).comic).toBeUndefined();
  });
});

describe('habits, not rules', () => {
  const page = (...b: Block[]) => comicPages([B('scene', ''), ...b])[0];
  it('says nothing about a comfortable page', () => { for (const p of comicPages(sampleComic().blocks)) expect(habits(p)).toEqual([]); });
  it('a page nobody touched stays the same page, and one that was changed is read again', () => {
    const s = sampleComic(), was = comicPages(s.blocks), k = s.blocks.findIndex((b) => b.text === 'SKRITCH');
    const now = comicPages(s.blocks.map((b, i) => (i === k ? { ...b, text: 'SCRATCH' } : b)));
    expect(now[0]).not.toBe(was[0]); expect(now[0].panels[2].said[0].text).toBe('SCRATCH');
    expect(now.slice(1).every((p, i) => p === was[i + 1])).toBe(true);
    // A page less before it, or a line less in it, and it is not the same page any more.
    const cut = comicPages(s.blocks.slice(s.blocks.findIndex((b) => b.id === was[1].id)));
    expect(cut.map((p) => p.n)).toEqual([1, 3, 4]);
    expect(comicPages(s.blocks.slice(0, -1)).at(-1)!.panels.at(-1)!.said.length).toBeLessThanOrEqual(was.at(-1)!.panels.at(-1)!.said.length);
    expect(comicPages(s.blocks.slice(0, -1)).at(-1)).not.toBe(was.at(-1));
  });
  it('counts the words of a balloon and of a panel, and does not forbid anything', () => {
    const n = (k: number) => Array.from({ length: k }, () => 'word').join(' ');
    const fat = habits(page(B('shot', ''), B('character', 'Mina'), B('dialogue', n(BALLOON + 6))));
    expect(fat.map((h) => h.kind)).toEqual(['balloon']);
    expect(habits(page(B('shot', ''), B('character', 'A'), B('dialogue', n(20)), B('character', 'B'), B('dialogue', n(20)), B('character', 'C'), B('dialogue', n(PANEL_MOST - 30)))).some((h) => h.kind === 'panel')).toBe(true);
    for (const h of fat) expect(h.what).not.toMatch(/\bmust\b|\bwrong\b|\berror\b/i);
  });
  it('a spread that would begin on a right-hand page is pointed out, by the check too', () => {
    const blocks = [B('scene', 'Spread'), B('shot', ''), B('action', 'A valley.')];
    expect(habits(comicPages(blocks)[0]).map((h) => h.kind)).toEqual(['spread']);
    expect(JSON.stringify(checkFormat(blocks, profileOf('comic')))).toMatch(/left/i);
  });
});

it('every panel of the practice comic has a drawing that stays inside it', () => {
  const s = sampleComic(), pages = comicPages(s.blocks), art = comicArt(pages, s.comic);
  expect(art.size).toBe(pages.flatMap((p) => p.panels).length);
  for (const d of art.values()) {
    expect(d.strokes.length).toBeGreaterThan(3);
    for (const k of d.strokes) for (let i = 0; i < k.pts.length; i += 3) { expect(k.pts[i]).toBeGreaterThan(-d.w * 0.05); expect(k.pts[i]).toBeLessThan(d.w * 1.05); expect(k.pts[i + 1]).toBeGreaterThan(-d.h * 0.12); expect(k.pts[i + 1]).toBeLessThan(d.h * 1.05); }
  }
});
