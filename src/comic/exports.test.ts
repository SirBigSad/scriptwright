// The letterer's file and the rough book on paper, for books read either way.
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { artRows } from '../guide/comicart';
import { sampleComic } from '../guide/samples';
import { cleanRuns, letterPages, letteringDocx, letteringRtf } from '../formats/letterer';
import { makeBlock as B, newScript } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { checkFormat } from '../features/check';
import { comicPages } from '../model/comic';
import { profileOf } from '../model/formats';
import type { Way } from '../model/planner';
import { COMIC_H, COMIC_W, Stopped, bookPdf, cutRows } from './bookpdf';
import type { BookNeeds, BookOptions } from './bookpdf';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${n}.ttf`, import.meta.url)));
const fonts = { regular: font('CourierPrime-Regular'), bold: font('CourierPrime-Bold'), italic: font('CourierPrime-Italic'), boldItalic: font('CourierPrime-BoldItalic') }, letters = font('Inter');
const comic = (blocks: Block[]): Script => ({ ...newScript('Low <Tide> & Co', blocks), format: 'comic' });
const book = (way: Way = 'ltr') => { const s = sampleComic(), { rows, comic: plan } = artRows(s); return { s: { ...s, comic: { ...plan, ...(way === 'ltr' ? {} : { dir: way }) } } as Script, rows: new Map(rows.map((r) => [r.id, r])) }; };
const make = (b: { s: Script; rows: Map<string, never> | ReturnType<typeof book>['rows'] }, o: Partial<BookOptions> = {}, n: Partial<BookNeeds> = {}) => bookPdf(b.s, { fonts, letters, sketches: () => Promise.resolve(b.rows as ReturnType<typeof book>['rows']), picture: () => Promise.resolve(null), ...n }, { kind: 'single', art: false, words: true, numbers: true, ...o });
async function open(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise, pages = [];
  for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i), items = (await p.getTextContent()).items.filter((x): x is typeof x & { str: string; transform: number[] } => 'str' in x && !!x.str.trim()); pages.push({ w: p.view[2], h: p.view[3], items, text: items.map((x) => x.str).join(' ') }); }
  return { pages, prefs: Buffer.from(bytes).toString('latin1') };
}

describe('the lettering script', () => {
  const s = comic([B('scene', ''), B('shot', ''), B('action', 'A SECRET THE LETTERER NEED NOT SEE.'), B('character', 'mina (whisper)'), B('dialogue', '  Who   **left** \t the *door*  open? '), B('character', 'CAPTION'), B('dialogue', 'R & D <b>.'), B('shot', ''), B('action', 'Nothing said.'),
    B('scene', 'spread'), B('shot', ''), B('character', 'SFX'), B('dialogue', 'Krak'), B('character', 'OTTO'), B('paren', 'shouting'), B('dialogue', 'Run!'), B('dialogue', 'Now!'), B('scene', ''), B('shot', '')]);
  it('has the numbers of the page, who and what kind, and only what is lettered', () => {
    const p = letterPages(s.blocks);
    expect(p.map((x) => x.head)).toEqual(['PAGE ONE', 'PAGES TWO AND THREE', 'PAGE FOUR']);
    expect(p[0].panels.map((x) => x.name)).toEqual(['Panel 1', 'Panel 2']);
    expect(p[0].panels[0].lines.map((l) => [l.no, l.who, l.what])).toEqual([[1, 'MINA', 'whispered balloon'], [2, '', 'caption']]);
    expect(p[1].panels[0].lines.map((l) => [l.no, l.who, l.what, l.runs.map((r) => r.text).join('')])).toEqual([[1, '', 'sound', 'Krak'], [2, 'OTTO', 'burst balloon, shouting', 'Run! Now!']]);
    expect(p[2].note).toMatch(/Nothing to letter/);
    // The very numbers the page and the planner show.
    for (const [i, q] of comicPages(sampleComic().blocks).entries()) expect(letterPages(sampleComic().blocks)[i].panels.flatMap((x) => x.lines.map((l) => l.no))).toEqual(q.panels.flatMap((x) => x.said.filter((y) => y.text).map((y) => y.no)));
  });
  it('keeps the emphasis and has one space between words', () => {
    expect(cleanRuns('  Who   **left** \t the *door*  open? ')).toEqual([{ text: 'Who ' }, { text: 'left', bold: true }, { text: ' the ' }, { text: 'door', italic: true }, { text: ' open?' }]);
    expect(cleanRuns('a ** b** c').map((r) => r.text).join('')).not.toMatch(/ {2}/);
  });
  it('no tab and no doubled space in Word or RTF; every place is an indent', () => {
    for (const x of [s, sampleComic()]) {
      const zip = unzipSync(letteringDocx(x)), xml = strFromU8(zip['word/document.xml']), rtf = letteringRtf(x);
      expect(xml).not.toMatch(/<w:tab\/>|<w:br/);
      const paras = [...xml.matchAll(/<w:p>.*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t [^>]*>([^<]*)</g)].map((t) => t[1]).join(''));
      for (const t of paras) expect(t).not.toMatch(/\t| {2}|^ | $/);
      expect(strFromU8(zip['word/styles.xml'])).toMatch(/LSWho.*w:hanging="576"/);
      expect(rtf).not.toMatch(/\\tab\b|\t/); expect(rtf).toMatch(/\\li1152\\fi-576/);
      for (const l of rtf.split('\n')) expect(l.replace(/\\[a-z]+-?\d* ?/g, '')).not.toMatch(/\w {2,}\w/);
      expect(xml).not.toContain('SECRET'); expect(rtf).not.toContain('SECRET');
    }
    const xml = strFromU8(unzipSync(letteringDocx(s))['word/document.xml']);
    expect(xml).toContain('R &amp; D &lt;b&gt;.'); expect(xml).toMatch(/<w:b\/><\/w:rPr><w:t xml:space="preserve">left/); expect(xml).toContain('Panel 2. No words.');
    expect(strFromU8(unzipSync(letteringDocx({ ...s, comic: { pages: {}, panels: {}, dir: 'rtl' } }))['word/document.xml'])).toMatch(/right to left/);
  });
});

describe('the rough book as a PDF', () => {
  it('single pages in their printed size, a spread as one wide one', async () => {
    const r = await make(book()), { pages } = await open(r.bytes);
    expect(pages.map((p) => [Math.round(p.w), Math.round(p.h)])).toEqual([[477, 738], [954, 738], [477, 738], [477, 738]]);
    expect(r).toMatchObject({ sheets: 4, odd: 0, away: 0 });
    expect(pages[0].text).toMatch(/TIDE WENT/);
    expect((await open((await make(book(), { words: false, numbers: false })).bytes)).pages[0].text).not.toMatch(/TIDE WENT/);
  });
  it('facing pages: page 1 alone on the side the book opens on, either way round', async () => {
    const l = await open((await make(book(), { kind: 'facing' })).bytes), r = await open((await make(book('rtl'), { kind: 'facing' })).bytes);
    for (const d of [l, r]) { expect(d.pages).toHaveLength(3); for (const p of d.pages) expect([p.w, p.h].map(Math.round)).toEqual([2 * COMIC_W, COMIC_H].map(Math.round)); }
    const foot = (d: typeof l, k: number) => d.pages[k].items.filter((x) => /^\d+$/.test(x.str) && x.transform[5] < 12).sort((a, b) => a.transform[4] - b.transform[4]).map((x) => +x.str).filter((v, i, a) => a.indexOf(v) === i);
    expect([foot(l, 0), foot(l, 1), foot(l, 2)]).toEqual([[1], [2, 3], [4, 5]]);
    expect([foot(r, 0), foot(r, 1), foot(r, 2)]).toEqual([[1], [3, 2], [5, 4]]);
    const x = (d: typeof l) => d.pages[0].items.find((i) => i.str === '1' && i.transform[5] < 12)!.transform[4];
    expect(x(l)).toBeGreaterThan(COMIC_W); expect(x(r)).toBeLessThan(COMIC_W);
    expect(r.prefs).toMatch(/Direction \/R2L/); expect(l.prefs).not.toMatch(/R2L/);
  });
  it('a scroll has a tall page for each stretch and no spreads', async () => {
    const { pages } = await open((await make(book('down'), { kind: 'facing' })).bytes);
    expect(pages).toHaveLength(4);
    for (const p of pages) { expect(Math.round(p.w)).toBe(477); }
    expect(pages[0].h).toBeGreaterThan(COMIC_H);
  });
  it('small pages many to a sheet, and the script beside the roughs', async () => {
    const many = comic(Array.from({ length: 64 }, (_, i) => [B('scene', ''), B('shot', ''), B('action', `Rain ${i}.`), B('shot', ''), B('character', 'MINA'), B('dialogue', 'Still raining.')]).flat());
    const seen: number[] = [], one = await make({ s: many, rows: new Map() }, { kind: 'sheet' }, { tell: (n, of) => { seen.push(n); expect(of).toBe(64); } });
    // Page 1 alone, 31 pairs, page 64 alone: 33 openings, fifteen to a sheet.
    expect(one.sheets).toBe(3); expect(seen).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
    const { pages } = await open(one.bytes); expect(pages.map((p) => [p.w, p.h])).toEqual(Array(3).fill([612, 792]));
    const pack = await open((await make(book(), { kind: 'pack' })).bytes);
    expect(pack.pages).toHaveLength(4); for (const p of pack.pages) expect([p.w, p.h]).toEqual([792, 612]);
    expect(pack.pages[1].text).toMatch(/PAGES TWO AND THREE/); expect(pack.pages[0].text).toMatch(/Dawn on an empty beach/);
  });
  it('left-out pages keep their place, and long scripts go on beside the same page', async () => {
    const blocks = [B('scene', ''), B('shot', ''), B('action', 'One.'), B('scene', ''), B('shot', ''), B('action', 'Gone.'), B('scene', ''), ...Array.from({ length: 6 }, () => [B('shot', ''), B('action', 'The rain comes down on the tin roof and does not stop. '.repeat(8))]).flat()];
    blocks[3].omitted = true;
    const { pages } = await open((await make({ s: comic(blocks), rows: new Map() }, { kind: 'pack' })).bytes);
    expect(pages.length).toBeGreaterThan(3); expect(pages[1].text).toMatch(/left out/); expect(pages[1].text).not.toMatch(/Gone/); expect(pages[2].text).toMatch(/PAGE THREE/); expect(pages[3].text).toMatch(/continued/);
  });
  it('letters the fonts cannot draw do not stop it, in any kind', async () => {
    const s = comic([B('scene', '龍'), B('shot', '🌊'), B('action', '海 🌧️ \u0000\uD800 ok'), B('character', '美奈'), B('dialogue', '**こんにちは** 👋🏽 “Hi” – …'), B('character', 'SFX'), B('dialogue', 'ドン')]);
    for (const kind of ['single', 'facing', 'sheet', 'pack'] as const) { const r = await make({ s, rows: new Map() }, { kind }); expect((await open(r.bytes)).pages.length).toBe(1); if (kind !== 'sheet') expect(r.odd).toBeGreaterThan(5); }
  });
  it('can be called off, and says which pictures are elsewhere', async () => {
    const b = book(), id = comicPages(b.s.blocks)[0].id, s: Script = { ...b.s, comic: { ...b.s.comic!, pages: { ...b.s.comic!.pages, [id]: { ids: [], art: { id: 'pic', name: 'one' }, rev: 1, updatedAt: '' } } } };
    expect((await make({ s, rows: b.rows }, { art: true })).away).toBe(1);
    expect((await make({ s, rows: b.rows }, { art: true }, { picture: () => Promise.resolve('data:image/jpeg;base64,AAAA') })).away).toBe(1);
    const stop = new AbortController();
    await expect(make(b, {}, { signal: stop.signal, tell: (n) => { if (n === 2) stop.abort(); } })).rejects.toBeInstanceOf(Stopped);
  });
  it('no sheet ends on a name', () => {
    const r = (keep: boolean) => ({ x: 0, runs: [{ text: 'x' }], keep });
    expect(cutRows([r(false), r(false), r(false), r(true), r(false)], 4).map((x) => x.length)).toEqual([3, 2]);
    expect(cutRows([], 4)).toEqual([[]]);
  });
});

describe('words above the first page heading', () => {
  const early = [B('character', 'MINA'), B('dialogue', 'Spoken first.'), B('action', 'A dark sea.')], rest = [B('scene', ''), B('shot', ''), B('character', 'OTTO'), B('dialogue', 'Later.')];
  it('are lettered first, and change nothing where there are none', () => {
    const p = letterPages([...early, ...rest]);
    expect(p.map((x) => x.head)).toEqual(['BEFORE PAGE ONE', 'PAGE ONE']); expect(p[0].panels[0].lines[0]).toMatchObject({ no: 1, who: 'MINA', runs: [{ text: 'Spoken first.' }] });
    expect(letterPages([B('action', ' '), B('section', 'One'), ...rest]).map((x) => x.head)).toEqual(['PAGE ONE']);
    const s = comic([...early, ...rest]); expect(letteringRtf(s)).toContain('Spoken first.'); expect(strFromU8(unzipSync(letteringDocx(s))['word/document.xml'])).toContain('Spoken first.');
  });
  it('stand on a sheet of their own in the artist’s pack; the drawn book says it has not got them', async () => {
    const s = comic([...early, ...rest]), pack = await make({ s, rows: new Map() }, { kind: 'pack' }), { pages } = await open(pack.bytes);
    expect(pack).toMatchObject({ sheets: 2, early: false }); expect(pages[0].text).toMatch(/Before page one.*Spoken first\..*A dark sea\./); expect(pages[1].text).toMatch(/PAGE ONE/);
    for (const kind of ['single', 'facing', 'sheet'] as const) expect((await make({ s, rows: new Map() }, { kind })).early).toBe(true);
    expect((await make({ s: comic(rest), rows: new Map() })).early).toBe(false);
    expect(checkFormat(s.blocks, profileOf('comic')).filter((x) => x.kind === 'early').map((x) => x.blockId)).toEqual([early[0].id]);
    expect(checkFormat(rest, profileOf('comic')).some((x) => x.kind === 'early')).toBe(false);
  });
});
