// The making of a book: lines, hyphens, pages, and the files, read back or looked into.
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { sampleBook } from '../guide/booksample';
import { makeBlock as B, emptyTitlePage, newScript } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { TRIMS, bookWords } from '../model/book';
import type { TrimId } from '../model/book';
import { breakLines } from './breaks';
import { epub } from './ebook';
import { cutPages, paragraphEnds } from './flow';
import type { Row } from './flow';
import { loadDivider } from './hyphens';
import type { Divide } from './hyphens';
import { Stopped, insideFor, insideLeast, printPages, roman, typedPages } from './pages';
import type { Pages, Sheet } from './pages';
import { family, pagesPdf } from './pdf';
import { bookHtml, bookMarkdown, bookRtf, bookText } from './plain';
import { looksProse, missing, readBookDocx, readBookText } from './read';
import { LOOKS, Letters } from './type';
import { manuscriptDocx } from './word';

const FILES = { r: 'Regular', i: 'Italic', b: 'Bold', bi: 'BoldItalic' } as const;
const letters = (n: string) => new Letters(family(Object.fromEntries(LOOKS.map((l) => [l, new Uint8Array(readFileSync(`public/fonts/${n}-${FILES[l]}.ttf`))])) as never));
let garamond: Letters, times: Letters, divide: Divide;
beforeAll(async () => { garamond = letters('EBGaramond'); times = letters('Tinos'); divide = await loadDivider('en-us'); });
const textOf = (s: Sheet) => s.ink.map((i) => i.pieces.map((p) => p.t).join(''));
const TALE = 'It was a long road, and nobody who had walked it once would have called it a comfortable or a particularly interesting one, though the postmistress remembered it differently and said so whenever anybody asked her about the extraordinary winter of the lanterns. ';
const novel = (n: number, more: Partial<Script> = {}): Script => ({ ...newScript('The Long Road', Array.from({ length: n }, (_, c) => [B('scene', c % 2 ? '' : `Number ${c}`), ...Array.from({ length: 24 }, (_x, k) => (k === 11 ? B('transition', '') : B('action', TALE.repeat(1 + ((c * 7 + k * 5) % 3)).trim() + (k % 4 ? '' : ' “No.”'))))]).flat()), format: 'book', titlePage: { ...emptyTitlePage('The Long Road'), author: 'Mary Ann Quill' }, ...more });
const print = (s: Script, d: Divide | undefined = divide) => printPages(s, { type: garamond, divide: d });

describe('lines', () => {
  it('fill the measure, keep every letter, and never end in a space', () => {
    const text = TALE.repeat(6).trim(), lines = breakLines([{ t: text, look: 'r' }], garamond, { size: 11.5, first: 270, width: 288, divide, even: true });
    const joined = lines.map((l) => l.pieces.map((p) => p.t).join('')).join('\n');
    expect(joined.replace(/-\n(?=\p{Ll})/gu, '').replace(/\n/g, ' ')).toBe(text);
    lines.forEach((l, k) => {
      expect(l.last).toBe(k === lines.length - 1);
      const room = (k ? 288 : 270) - l.w;
      if (!l.last) { expect(room / l.spaces).toBeGreaterThan(-1.2); expect(room / l.spaces, joined.split('\n')[k]).toBeLessThan(11.5 * 0.6); }
    });
  });
  it('are better set as a whole than one at a time', () => {
    const text = TALE.repeat(3).trim(), o = { size: 11.5, first: 250, width: 250 };
    const worst = (even: boolean) => Math.max(...breakLines([{ t: text, look: 'r' }], garamond, { ...o, even, divide }).filter((l) => !l.last).map((l) => (250 - l.w) / l.spaces));
    expect(worst(true)).toBeLessThanOrEqual(worst(false));
  });
  it('a word longer than the line does not stop the book', () => {
    const lines = breakLines([{ t: `a ${'x'.repeat(300)} b`, look: 'r' }], garamond, { size: 11.5, first: 200, width: 200, even: true });
    expect(lines.map((l) => l.pieces.map((p) => p.t).join('')).join('').replace(/\s/g, '')).toBe(`a${'x'.repeat(300)}b`);
  });
});

describe('hyphens', () => {
  /** The word with its hyphens. (A divider answers the length of every part but the last.) */
  const cut = (d: Divide, w: string) => { let at = 0; return [...d(w).map((n) => { const s = w.slice(at, at + n); at += n; return s; }), w.slice(at)].join('-'); };
  it('come where a dictionary puts them, never a letter alone, and only for a language that has them', async () => {
    expect(['typesetting', 'table', 'extraordinary', 'manuscript', 'ago', 'project', 'NATO', 'don’t'].map((w) => cut(divide, w))).toEqual(['type-set-ting', 'ta-ble', 'ex-tra-or-di-nary', 'man-u-script', 'ago', 'project', 'NATO', 'don’t']);
    for (const w of TALE.match(/\p{L}+/gu)!) for (const [k, part] of cut(divide, w).split('-').entries()) { const all = cut(divide, w).split('-'); if (all.length > 1 && !k) expect(part.length, w).toBeGreaterThanOrEqual(2); if (all.length > 1 && k === all.length - 1) expect(part.length, w).toBeGreaterThanOrEqual(3); }
    expect(cut(await loadDivider('de'), 'Buchstaben')).toMatch(/Buch-sta-ben|Buch-staben|Buchsta-ben/);
    const s = novel(1), plain = await print({ ...s, book: { noHyphens: true } }), some = await print(s);
    const ends = (p: Pages) => p.sheets.flatMap((x) => textOf(x)).filter((t) => /\p{Ll}-$/u.test(t)).length;
    expect(ends(plain)).toBe(0);
    expect(ends(some)).toBeGreaterThan(0);
  });
});

describe('pages', () => {
  it('no line of a paragraph is left alone at a head or a foot, whatever the lengths', () => {
    let seed = 5; const roll = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };
    for (let t = 0; t < 40; t++) {
      const sizes = Array.from({ length: 30 }, () => 1 + roll(9)), rows: Row[] = [], own: [number, number][] = [];
      sizes.forEach((n, p) => paragraphEnds(n).forEach((end, k) => { rows.push({ h: 1, end }); own.push([p, k]); }));
      const cuts = cutPages(rows, 30, true);
      expect(cuts.map((c) => c.to - c.from).reduce((a, b) => a + b, 0)).toBe(rows.length);
      cuts.forEach((c, i) => {
        expect(c.depth).toBeLessThanOrEqual(30);
        if (i === cuts.length - 1) return;
        const [p, k] = own[c.to - 1], n = sizes[p];
        if (k < n - 1) { expect(k, 'one line at the foot').toBeGreaterThan(0); expect(n - 1 - k, 'one line at the head').toBeGreaterThan(1); }
        // The two pages of an opening end level.
        if (i % 2 === 1 && i + 1 < cuts.length - 1) expect(Math.abs(cuts[i].depth - cuts[i + 1].depth)).toBeLessThanOrEqual(1);
      });
    }
  });
  it('the inside margin grows with the book and is never under what printers ask for', () => {
    let was = 0;
    for (let n = 24; n <= 828; n += 4) { expect(insideFor(n)).toBeGreaterThanOrEqual(insideLeast(n)); expect(insideFor(n)).toBeGreaterThanOrEqual(was); was = insideFor(n); }
    expect([insideLeast(150), insideLeast(151), insideLeast(301), insideLeast(501), insideLeast(701)]).toEqual([0.375, 0.5, 0.625, 0.75, 0.875]);
  });
  it('mirrored margins, chapters on the right, blank pages truly blank, everything inside the page', async () => {
    const p = await print(novel(9)), IN = 72;
    for (const [k, s] of p.sheets.entries()) {
      expect(s.right).toBe(k % 2 === 0);
      if (s.is === 'blank') { expect(s.ink).toEqual([]); continue; }
      if (s.is === 'opening') expect(s.right).toBe(true);
      for (const i of s.ink) { expect(i.x).toBeGreaterThanOrEqual((s.right ? p.inside! : 0.5) * IN - 0.6); expect(i.x + i.w).toBeLessThanOrEqual(p.w - (s.right ? 0.5 : p.inside!) * IN + 0.6); expect(i.y).toBeLessThan(p.h - 20); expect(i.y).toBeGreaterThan(20); }
    }
    const one = p.sheets.findIndex((s) => s.is === 'opening');
    expect(p.sheets[one].no).toBe('1');
    expect(p.sheets.slice(0, one).map((s) => s.no).filter(Boolean).every((n) => /^[ivxl]+$/.test(n))).toBe(true);
    expect([1, 4, 9, 14, 40, 49].map(roman)).toEqual(['i', 'iv', 'ix', 'xiv', 'xl', 'xlix']);
    // Running heads on ordinary pages, never over a chapter's beginning.
    const plain = p.sheets.find((s) => s.is === 'text' && !s.right)!;
    expect(textOf(plain).some((t) => /mary ann quill/i.test(t))).toBe(true);
    expect(textOf(p.sheets[one]).some((t) => /mary ann quill/i.test(t))).toBe(false);
  });
  it('every size keeps every word, and a multiple of pages is a multiple', async () => {
    const s = novel(3);
    for (const trim of Object.keys(TRIMS) as TrimId[]) {
      const p = await print({ ...s, book: { trim, multiple: 4 } });
      expect(p.sheets.length % 4, trim).toBe(0);
      expect([p.w, p.h]).toEqual([TRIMS[trim].w * 72, TRIMS[trim].h * 72]);
      for (const b of s.blocks.filter((x) => x.type === 'action')) {
        const said = p.sheets.flatMap((x) => x.ink.filter((i) => i.id === b.id)).map((i) => i.pieces.map((q) => q.t).join('')).join('\n');
        expect(said.replace(/-\n(?=\p{Ll})/gu, '').replace(/\n/g, ' ')).toBe(b.text);
      }
    }
  });
  it('the PDF has the pages of the view, in their real size, with its letters inside', async () => {
    const s = sampleBook(), p = await print(s), pdf = await PDFDocument.load(await pagesPdf(p, { type: garamond, info: { title: s.title, author: 'A', lang: 'en-US' } }));
    expect(pdf.getPageCount()).toBe(p.sheets.length);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 396, height: 612 });
    const fonts = pdf.context.enumerateIndirectObjects().map(([, o]) => String(o)).filter((o) => o.includes('/FontFile'));
    expect(fonts.length).toBeGreaterThan(0);
  });
  it('letters the face does not have are counted and stop nothing; a long book can be stopped', async () => {
    const p = await print({ ...novel(1), blocks: [B('scene', '漢字'), B('action', 'A 🐸 and \u0000 a \ud800 half.')] });
    expect(p.odd).toBeGreaterThan(2);
    const stop = new AbortController();
    await expect(printPages(novel(8), { type: garamond, divide, signal: stop.signal, tell: () => stop.abort() })).rejects.toThrow(Stopped);
  });
});

describe('the manuscript', () => {
  const typed = (more: Partial<Script> = {}) => typedPages({ ...sampleBook(), ...more }, { type: times });
  it('has its title page, then page 1, with name, word and number at the top of each', async () => {
    const p = await typed(), first = p.sheets.find((s) => s.is === 'opening')!;
    expect(textOf(p.sheets[0])[0]).toBe('Your Name');
    expect(textOf(p.sheets[0]).some((t) => /^about \d/.test(t))).toBe(true);
    expect(textOf(p.sheets[0]).some((t) => / \/ /.test(t))).toBe(false);
    p.sheets.filter((s) => s.is === 'opening' || s.is === 'text').forEach((s, k) => expect(textOf(s)).toContain(`Name / LAST / ${k + 1}`));
    // A third down, double spaced, half an inch in, and a # for a break.
    expect(first.ink[0].y).toBeGreaterThan(p.h * 0.28); expect(first.ink[0].y).toBeLessThan(p.h * 0.4);
    const text = first.ink.filter((i) => i.id && i.x === 108);
    expect(text.length).toBeGreaterThan(3);
    const ys = [...new Set(first.ink.filter((i) => i.id).map((i) => i.y))].slice(2);
    for (let k = 1; k < ys.length; k++) expect(ys[k] - ys[k - 1]).toBe(24);
    expect(textOf(first)).toContain('#');
  });
  it('each chapter starts a page; A4 is A4', async () => {
    const p = await typed({ paper: 'a4' });
    expect(p.sheets.filter((s) => s.is === 'opening')).toHaveLength(3);
    expect(Math.round(p.w)).toBe(595);
  });
});

const NASTY = 'Tom & "Jerry" <b>bold</b> ]]> &amp; \u0007 \u{1F438}';
const nasty = (): Script => { const s = sampleBook(); return { ...s, title: NASTY, titlePage: { ...s.titlePage, title: NASTY, author: NASTY }, book: { about: NASTY, publisher: NASTY }, blocks: [...s.blocks, B('section', NASTY), B('scene', NASTY), B('action', NASTY), B('dialogue', NASTY), B('shot', NASTY)] }; };
/** Every tag closed, in order: enough to know that nothing the writer typed became markup. */
function wellFormed(xml: string): void {
  const open: string[] = [];
  for (const [, end, name, self] of xml.replace(/<\?[^>]*\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([A-Za-z][\w:.-]*)(?:\s+[\w:.-]+="[^"<]*")*\s*(\/?)>/g)) { if (self) continue; if (end) expect(open.pop()).toBe(name); else open.push(name); }
  expect(open).toEqual([]);
  expect(xml.replace(/<[^<>]*>/g, '')).not.toMatch(/[<]|&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/i);
  expect(xml).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
}

describe('the e-book', () => {
  it('is a whole EPUB 3: mimetype first and unpacked, everything listed, everything there', () => {
    const cover = { bytes: new Uint8Array([255, 216, 255, 217]), type: 'image/jpeg' as const, w: 1600, h: 2560 };
    const bytes = epub(nasty(), { cover, at: '2026-01-02T03:04:05.000Z' });
    expect(strFromU8(bytes.slice(30, 58))).toBe('mimetypeapplication/epub+zip');
    const z = unzipSync(bytes), names = Object.keys(z), at = (n: string) => strFromU8(z[n]);
    const opfName = /full-path="([^"]+)"/.exec(at('META-INF/container.xml'))![1], dir = opfName.replace(/[^/]*$/, ''), opf = at(opfName);
    const listed = [...opf.matchAll(/<item [^>]*href="([^"]+)"/g)].map((m) => dir + m[1]);
    expect([...listed].sort()).toEqual(names.filter((n) => n !== 'mimetype' && !n.startsWith('META-INF/') && n !== opfName).sort());
    const ids = new Set([...opf.matchAll(/<item [^>]*id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, r] of opf.matchAll(/<itemref idref="([^"]+)"/g)) expect(ids.has(r)).toBe(true);
    expect(opf).toContain('version="3.0"'); expect(opf).toMatch(/<dc:language>en-US</); expect(opf).toMatch(/properties="nav"/); expect(opf).toMatch(/properties="cover-image"/); expect(opf).toContain('2026-01-02T03:04:05Z');
    for (const n of names.filter((x) => /\.(xhtml|opf|xml|ncx)$/.test(x))) wellFormed(at(n));
    const nav = at(listed.find((n) => /nav/.test(n))!);
    expect(nav).toContain('epub:type="toc"'); expect(nav).toContain('What Mr Aldous Said');
    for (const [, h] of nav.matchAll(/href="([^"#]+)/g)) expect(names.some((n) => n.endsWith(h)), h).toBe(true);
    const all = names.filter((n) => n.endsWith('.xhtml')).map(at).join('');
    expect(all).toMatch(/<em>Winter service<\/em>/); expect(all).toMatch(/<blockquote/); expect(all).toMatch(/epub:type="chapter"/);
  });
});

describe('the Word file', () => {
  it('uses styles, indents and page breaks: no tabs, no empty lines to push things down', () => {
    const z = unzipSync(manuscriptDocx(nasty())), doc = strFromU8(z['word/document.xml']), styles = strFromU8(z['word/styles.xml']);
    for (const n of Object.keys(z).filter((x) => /\.(xml|rels)$/.test(x))) wellFormed(strFromU8(z[n]));
    expect(doc).toContain('w:val="Heading1"'); expect(doc).not.toContain('<w:tab/>');
    expect(styles).toMatch(/w:styleId="Heading1"[\s\S]*?<w:pageBreakBefore/);
    expect(styles).toMatch(/w:firstLine="720"/); expect(styles).toMatch(/w:line="480"/);
    const paras = [...doc.matchAll(/<w:p>[\s\S]*?<\/w:p>|<w:p\/>/g)].map((m) => m[0]), empty = paras.filter((p) => !/<w:t[ >]/.test(p) && !/<w:sectPr/.test(p));
    expect(empty).toEqual([]);
    const used = new Set([...doc.matchAll(/<w:pStyle w:val="([^"]+)"/g)].map((m) => m[1]));
    for (const u of used) expect(styles, u).toContain(`w:styleId="${u}"`);
  });
});

describe('the other files', () => {
  it('are escaped each in its own way', () => {
    const s = nasty(), html = bookHtml(s), rtf = bookRtf(s);
    expect(html).not.toContain('<b>bold'); expect(html).toContain('&lt;b&gt;');
    expect(rtf.startsWith('{\\rtf1')).toBe(true); expect([...rtf].every((c) => c.charCodeAt(0) < 128)).toBe(true);
    expect((rtf.match(/(?<!\\)\{/g) ?? []).length).toBe((rtf.match(/(?<!\\)\}/g) ?? []).length);
    expect(bookText(s)).toContain(NASTY.replace('\u0007', '').split(' ')[0]);
  });
});

describe('a book brought in', () => {
  const round = (s: Script) => [readBookDocx(manuscriptDocx(s), 'x'), readBookText(bookMarkdown(s), 'x'), readBookText(bookText(s), 'x')];
  it('our own files come back with their chapters and every word', () => {
    const s = sampleBook();
    for (const r of round(s)) { expect(r.ways[0].blocks.filter((b) => b.type === 'scene' && b.text !== 'Dedication').map((b) => b.text)).toEqual(['The Timetable', 'What Mr Aldous Said', 'The Other Side']); expect(r.ways[0].blocks.some((b) => b.text === 'For everyone who waited up')).toBe(true); for (const w of r.ways) expect(missing(r, w)).toBe(0); expect(bookWords(r.ways[0].blocks.filter((b) => b.text !== 'Dedication'))).toBe(bookWords(s.blocks) - 1); }
  });
  it('the title and the writer at the top are taken as that, and said to be; a first sentence is not', () => {
    expect(readBookText(bookText(sampleBook()), 'x')).toMatchObject({ title: 'THE LAST FERRY', author: 'Your Name', aside: ['THE LAST FERRY', 'by Your Name'] });
    const r = readBookText(`He went home\n\nby the road.\n\n${TALE}`, 'x');
    expect(r).toMatchObject({ title: 'x', author: '', aside: [] });
  });
  const kinds = (b: readonly Block[]) => b.map((x) => x.type);
  it('finds chapters by their words or by numbers alone, says how, and always offers to find none', () => {
    const p = TALE.trim(), a = readBookText(`Chapter One\n\n${p}\n\n${p}\n\nChapter Two: The Ford\n\n${p}`, 'road'), n = readBookText(`1.\n\n${p}\n\n2.\n\n${p}\n\n3.\n\n${p}`, 'road');
    expect(a.ways[0]).toMatchObject({ how: 'words', chapters: 2 }); expect(a.ways[0].blocks.filter((b) => b.type === 'scene').map((b) => b.text)).toEqual(['', 'The Ford']);
    expect(n.ways[0]).toMatchObject({ how: 'numbers', chapters: 3 });
    for (const r of [a, n]) { expect(r.ways.at(-1)!.how).toBe('none'); for (const w of r.ways) expect(missing(r, w)).toBe(0); }
    expect(kinds(readBookText(p, 'x').ways[0].blocks).filter((t) => t === 'action')).toHaveLength(1);
  });
  it('a screenplay is not taken for a book', () => {
    expect(looksProse('INT. KITCHEN - DAY\n\nMAYA\nHello.\n\nCUT TO:\n')).toBe(false);
    expect(looksProse(`Chapter One\n\n${TALE}\n\n${TALE}\n\n${TALE}`)).toBe(true);
  });
});

describe('words that look like something else', () => {
  it('a title with $ signs stands in the e-book’s contents as it is', () => {
    for (const t of ['Cash $& Carry', "The $' Sign", 'The $` Sign', '$$$ Money']) {
      const ncx = strFromU8(unzipSync(epub({ ...newScript('T', [B('section', 'Part'), B('scene', t), B('action', 'Words.')]), format: 'book' }))['OEBPS/toc.ncx']);
      expect(ncx).toContain(`Chapter 1: ${t.replace('&', '&amp;')}</text>`); expect(ncx.match(/<navPoint/g)).toHaveLength(2); expect(ncx.match(/<\/navPoint>/g)).toHaveLength(2);
    }
  });
  it('a paragraph that begins with a year is no list in Markdown, and comes back as it was', () => {
    const list = ['1986. It was a hot summer.', '7) seven', '+ plus', '# not a heading', 'a \\[ b', '5\\. odd', '3.5 miles'], md = bookMarkdown({ ...newScript('T', [B('scene', 'A'), ...list.map((t) => B('action', t)), B('dialogue', '1987. A letter.')]), format: 'book' });
    expect(md).toContain('\n1986\\. It was'); expect(md).toContain('\n7\\) seven'); expect(md).toContain('\n\\+ plus'); expect(md).toContain('> 1987\\. A letter.'); expect(md).toContain('\n3.5 miles');
    expect(readBookText(md, 'x').ways[0].blocks.filter((b) => b.type === 'action' || b.type === 'dialogue').map((b) => b.text)).toEqual([...list, '1987. A letter.']);
  });
});

describe('every word of a Word file', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="m" xmlns:v="v"';
  const p = (t: string, more = '') => `<w:p><w:r><w:t>${t}</w:t></w:r>${more}</w:p>`, part = (name: string, inner: string) => strToU8(`<?xml version="1.0"?><w:${name} ${W}>${inner}</w:${name}>`);
  const word = (body: string, more: Record<string, Uint8Array> = {}) => zipSync({ 'word/document.xml': part('document', `<w:body>${body}</w:body>`), ...more });
  const read = (body: string, more = {}) => { const r = readBookDocx(word(body, more), 'x'), w = r.ways.at(-1)!; return { r, lost: missing(r, w), text: w.blocks.filter((b) => b.text).map((b) => (b.type === 'note' ? `note:${b.text}` : b.text)) }; };
  const cell = (s: string) => `<w:tc>${s}</w:tc>`, table = (...c: string[]) => `<w:tbl><w:tr>${c.map(cell).join('')}</w:tr></w:tbl>`, sdt = (s: string) => `<w:sdt><w:sdtPr/><w:sdtContent>${s}</w:sdtContent></w:sdt>`;
  it('is read in tables inside tables, content controls and text boxes, once and in its place', () => {
    expect(read(p('Before.') + table(p('outer') + table(p('inner words')) + p('outer again')) + p('After.'))).toMatchObject({ lost: 0, text: ['Before.', 'outer', 'inner words', 'outer again', 'After.'] });
    expect(read(p('Before.') + table(sdt(p('control'))) + `<w:tbl>${sdt(`<w:tr>${sdt(cell(p('row control')))}</w:tr>`)}</w:tbl><w:customXml>${p('custom')}</w:customXml>`)).toMatchObject({ lost: 0, text: ['Before.', 'control', 'row control', 'custom'] });
    const box = `<w:txbxContent>${p('in a box')}${table(p('boxed table'))}</w:txbxContent>`;
    expect(read(p('Body.', `<w:r><mc:AlternateContent><mc:Choice>${box}</mc:Choice><mc:Fallback><w:pict>${box}</w:pict></mc:Fallback></mc:AlternateContent></w:r>`) + p('Next.', `<w:r><w:pict><v:textbox>${box}</v:textbox></w:pict></w:r>`))).toMatchObject({ lost: 0, text: ['Body.', 'in a box', 'boxed table', 'Next.', 'in a box', 'boxed table'] });
  });
  it('footnotes and endnotes come in as notes after their paragraph; what was struck out does not', () => {
    const ref = (n: number, k = 'footnote') => `<w:r><w:${k}Reference w:id="${n}"/></w:r>`, note = (n: number, t: string, k = 'footnote', type = '') => `<w:${k} w:id="${n}"${type}>${p(t)}</w:${k}>`;
    const x = read(p('He bowed.', ref(2)) + p('She sat.', ref(2, 'endnote') + `<w:del>${ref(3)}</w:del><w:moveFrom><w:r><w:t>moved</w:t></w:r></w:moveFrom>`), {
      'word/footnotes.xml': part('footnotes', note(0, 'line', 'footnote', ' w:type="separator"') + note(2, 'At the foot') + note(3, 'Struck out') + note(4, 'Named nowhere')), 'word/endnotes.xml': part('endnotes', note(2, 'At the end', 'endnote')),
      'word/header1.xml': part('hdr', p('Quill / Ferry')), 'word/footer1.xml': part('ftr', p('12')), 'word/comments.xml': part('comments', `<w:comment w:id="1">${p('Check this')}</w:comment>`),
    });
    expect(x).toMatchObject({ lost: 0, text: ['He bowed.', 'note:At the foot', 'She sat.', 'note:At the end', 'note:Named nowhere'], r: { notes: 3, aside: ['Check this', 'Quill / Ferry'] } });
  });
  it('and what could not be read is counted, never said to be there', () => {
    expect(read(p('Body.', '<w:r><w:drawing><a:p><a:t>two words</a:t></a:p></w:drawing></w:r>')).lost).toBe(2);
    expect(read(p('Body.', '<w:r><w:ruby><w:rt><w:r><w:t>above</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>below</w:t></w:r></w:rubyBase></w:ruby></w:r>')).text).toEqual(['Body.below']);
  });
});
