// Word files out and in again, Word files from elsewhere, and what a PDF gives back: dual dialogue
// and bold and italic words.
import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, strFromU8, zipSync } from 'fflate';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { makeBlock as B, newScript } from '../model/ast';
import type { Block } from '../model/ast';
import { sampleRadio, sampleSitcom, sampleStage } from '../guide/samples';
import { FORMAT_IDS } from '../model/formats';
import { isZip } from '../platform/types';
import { DOCX_MAX_BYTES, DOCX_MAX_PARAS, readDocx, titleFromDocx, writeDocx } from './docx';
import { parseXml } from './xml';
import { makePdf } from './pdf';
import { blocksFromPdf, linesOf, wordsOfPdf } from './pdfin';

const read = (b: readonly Block[]) => b.map((x) => `${x.type}|${x.text}${x.dualSide ? `|${x.dualSide}` : ''}`);
const sample = (): Block[] => {
  const g = 'pair';
  return [
    B('section', 'ACT ONE'), B('scene', 'INT. KITCHEN - DAY', { sceneNumber: '1' }), B('action', 'A kettle **screams** and *nobody* moves. _Nobody_. ***All of it.***'),
    B('character', 'MAYA (V.O.)'), B('paren', '(quietly)'), B('dialogue', 'I said *no*. Twice — “twice”. Café, 日本.'),
    B('character', 'JO', { dualGroup: g, dualSide: 'L' }), B('dialogue', 'You go left and keep on going until the road ends.', { dualGroup: g, dualSide: 'L' }),
    B('character', 'SAM', { dualGroup: g, dualSide: 'R' }), B('paren', '(over her)', { dualGroup: g, dualSide: 'R' }), B('dialogue', 'I go right, **always** right, whatever you say.', { dualGroup: g, dualSide: 'R' }),
    B('action', '> THE END OF THE DAY <'), B('transition', 'CUT TO:'), B('pageBreak', ''), B('scene', 'EXT. ROAD - NIGHT'), B('shot', 'CLOSE ON THE KETTLE'),
    B('action', 'Lowercase action & <tags> "quotes" stay as they were typed.'),
  ];
};

describe('Word files (.docx)', () => {
  it('a script goes out and comes back line for line: kinds, words, emphasis, dual dialogue, page breaks', () => {
    const blocks = sample();
    const s = newScript('The Kettle', blocks);
    s.titlePage.author = 'Sam Reed'; s.titlePage.draft = 'Second draft'; s.titlePage.contact = 'sam@example.com\n12 Road';
    const bytes = writeDocx(s);
    expect(isZip(bytes)).toBe(true);
    const back = readDocx(bytes);
    expect(back.own).toBe(true);
    expect(read(back.blocks)).toEqual(read(blocks));
    // The pair is still one pair.
    const pair = back.blocks.filter((b) => b.dualGroup);
    expect(new Set(pair.map((b) => b.dualGroup)).size).toBe(1);
    expect(pair.map((b) => b.dualSide).join('')).toBe('LLRRR');
    expect(titleFromDocx(back, 'fallback')).toMatchObject({ title: 'The Kettle', titlePage: { title: 'The Kettle', author: 'Sam Reed', draft: 'Second draft', contact: 'sam@example.com\n12 Road', credit: 'Written by' } });
    // Twice round changes nothing more.
    const again = readDocx(writeDocx({ ...s, blocks: back.blocks }));
    expect(read(again.blocks)).toEqual(read(blocks));
  });
  it('is a real Word file: the parts Word looks for, Courier, capitals as a style and not retyped', () => {
    const s = newScript('Caps', [B('scene', 'int. kitchen - day'), B('character', 'Maya'), B('dialogue', 'Hello.')]);
    const files = unzipSync(writeDocx(s));
    expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml']);
    const doc = strFromU8(files['word/document.xml']), styles = strFromU8(files['word/styles.xml']);
    expect(doc).toContain('int. kitchen - day'); // as typed
    expect(styles).toContain('<w:caps/>');
    expect(styles).toContain('Courier Prime');
    expect(read(readDocx(writeDocx(s)).blocks)).toEqual(['scene|int. kitchen - day', 'character|Maya', 'dialogue|Hello.']);
  });
  it('notes and one-line summaries stay out of the file; an omitted scene goes out as OMITTED', () => {
    const s = newScript('Quiet', [B('scene', 'INT. A - DAY'), B('synopsis', 'Secret plan.'), B('note', 'Do not print me.'), B('action', 'Seen.'), B('scene', 'INT. B - DAY', { omitted: true }), B('action', 'Hidden away.'), B('scene', 'INT. C - DAY'), B('action', 'Seen again.')]);
    const doc = strFromU8(unzipSync(writeDocx(s))['word/document.xml']);
    expect(doc).not.toContain('Secret plan');
    expect(doc).not.toContain('Do not print me');
    expect(doc).not.toContain('Hidden away');
    expect(read(readDocx(writeDocx(s)).blocks)).toEqual(['scene|INT. A - DAY', 'action|Seen.', 'scene|OMITTED', 'scene|INT. C - DAY', 'action|Seen again.']);
  });
  it('a script without a title page has none in the file, and takes the file’s name', () => {
    const s = newScript('', [B('action', 'Only this.')]);
    s.titlePage.title = ''; s.titlePage.author = '';
    const back = readDocx(writeDocx(s));
    expect(back.titlePage).toEqual({});
    expect(titleFromDocx(back, 'From the file name').title).toBe('From the file name');
  });
  it('every format goes out with every printed word in it', () => {
    for (const format of FORMAT_IDS) {
      const s = { ...newScript('Any', [B('section', 'ACT ONE'), B('scene', 'THE KITCHEN'), B('shot', 'A DOOR SLAMS'), B('action', 'Maya comes in.'), B('character', 'MAYA'), B('paren', 'tired'), B('dialogue', 'Is anyone home?'), B('transition', 'BLACKOUT.')]), ...(format === 'screenplay' ? {} : { format }) };
      const text = readDocx(writeDocx(s)).blocks.map((b) => b.text).join('\n');
      for (const w of ['KITCHEN', 'DOOR SLAMS', 'Maya comes in.', 'MAYA', 'tired', 'Is anyone home?'])
        expect(text, `${format}: ${w}`).toContain(w);
    }
  });

  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const docx = (body: string, styles?: string) => zipSync({ 'word/document.xml': strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`), ...(styles ? { 'word/styles.xml': strToU8(`<?xml version="1.0"?><w:styles ${W}>${styles}</w:styles>`) } : {}) });
  const p = (text: string, pPr = '', rPr = '') => `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  const ind = (inches: number) => `<w:ind w:left="${Math.round(inches * 1440)}"/>`;

  it('a Word file from elsewhere is read by how far in each line starts', () => {
    const bytes = docx([
      p('INT. KITCHEN - DAY'), p('A kettle screams.'), p('MAYA', ind(2.2)), p('(quietly)', ind(1.6)), p('Not again.', ind(1)), p('It goes on.', ind(1)),
      p('CUT TO:', '<w:jc w:val="right"/>'), p(''), p('EXT. ROAD - NIGHT'), p('Rain.'), p('JO', ind(2.2)), p('Where to?', ind(1)),
    ].join(''));
    const back = readDocx(bytes);
    expect(back.own).toBe(false);
    expect(read(back.blocks)).toEqual(['scene|INT. KITCHEN - DAY', 'action|A kettle screams.', 'character|MAYA', 'paren|(quietly)', 'dialogue|Not again.', 'dialogue|It goes on.', 'transition|CUT TO:', 'scene|EXT. ROAD - NIGHT', 'action|Rain.', 'character|JO', 'dialogue|Where to?']);
  });
  it('named styles from a screenwriting template are believed first, and bold and italic words come through', () => {
    const style = (id: string, name: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`;
    const bytes = docx([
      p('int. kitchen - day', '<w:pStyle w:val="S1"/>'), p('A kettle screams.', '<w:pStyle w:val="S2"/>'), p('Maya', '<w:pStyle w:val="S3"/>'),
      `<w:p><w:pPr><w:pStyle w:val="S4"/></w:pPr><w:r><w:t xml:space="preserve">Not </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>again</w:t></w:r><w:r><w:t xml:space="preserve">, </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>please</w:t></w:r><w:r><w:t>.</w:t></w:r></w:p>`,
    ].join(''), style('S1', 'Scene Heading') + style('S2', 'Action') + style('S3', 'Character') + style('S4', 'Dialogue'));
    expect(read(readDocx(bytes).blocks)).toEqual(['scene|int. kitchen - day', 'action|A kettle screams.', 'character|Maya', 'dialogue|Not **again**, *please*.']);
  });
  it('a file with no indents and no styles is told apart by its words, and nothing is dropped', () => {
    const lines = ['INT. KITCHEN - DAY', 'A kettle screams.', 'MAYA', '(quietly)', 'Not again.', 'She pours.', 'CUT TO:'];
    const back = readDocx(docx(lines.map((l) => p(l)).join('')));
    expect(back.blocks.map((b) => b.text)).toEqual(lines);
    expect(back.blocks.map((b) => b.type)).toEqual(['scene', 'action', 'character', 'paren', 'dialogue', 'action', 'transition']);
  });
  it('a two-column table is two speeches side by side', () => {
    const cell = (...ps: string[]) => `<w:tc>${ps.join('')}</w:tc>`;
    const back = readDocx(docx(p('INT. A - DAY') + `<w:tbl><w:tr>${cell(p('JO'), p('Left.'))}${cell(p('SAM'), p('(loud)'), p('Right.'))}</w:tr></w:tbl>` + p('After.')));
    expect(read(back.blocks)).toEqual(['scene|INT. A - DAY', 'character|JO|L', 'dialogue|Left.|L', 'character|SAM|R', 'paren|(loud)|R', 'dialogue|Right.|R', 'action|After.']);
  });
  it('a table inside a cell stays with that cell, and a footnote is a note that parts no speech from its name', () => {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', cell = (...ps: string[]) => `<w:tc>${ps.join('')}</w:tc>`, two = (a: string, b: string) => `<w:tbl><w:tr>${a}${b}</w:tr></w:tbl>`;
    const back = readDocx(docx(p('INT. A - DAY') + two(cell(p('JO'), two(cell(p('Left.')), cell(p('More.')))), cell(p('SAM'), p('Right.')))));
    expect(read(back.blocks)).toEqual(['scene|INT. A - DAY', 'character|JO|L', 'dialogue|Left.|L', 'dialogue|More.|L', 'character|SAM|R', 'dialogue|Right.|R']);
    const noted = readDocx(zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body>${p('INT. A - DAY')}<w:p><w:r><w:t>MAYA</w:t><w:footnoteReference w:id="1"/></w:r></w:p>${p('Not again.')}</w:body></w:document>`), 'word/footnotes.xml': strToU8(`<w:footnotes ${W}><w:footnote w:id="1">${p('Said twice')}</w:footnote></w:footnotes>`) }));
    expect(read(noted.blocks)).toEqual(['scene|INT. A - DAY', 'character|MAYA', 'note|Said twice', 'dialogue|Not again.']);
  });
  it('says plainly when the file is not a Word file', () => {
    expect(() => readDocx(strToU8('just some text'))).toThrow('could not be opened');
    expect(() => readDocx(zipSync({ 'hello.txt': strToU8('hi') }))).toThrow('not a Word document');
    expect(() => readDocx(zipSync({ 'word/document.xml': strToU8('<oops') }))).toThrow('could not be read');
    expect(isZip(strToU8('%PDF-1.7'))).toBe(false);
  });
});

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };

describe('Word files that could do harm, and words a file may not hold', () => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const docx = (body: string) => zipSync({ 'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`) });
  const p = (t: string) => (t ? `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>` : '<w:p/>');

  it('refuses, in plain words and without unpacking it, a file whose inside is over 30 MB', () => {
    // Thirty-one megabytes of nothing squeeze into a few kilobytes: small to pick, huge to open.
    const bomb = zipSync({ 'word/document.xml': new Uint8Array(DOCX_MAX_BYTES + 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(200 * 1024);
    expect(() => readDocx(bomb)).toThrow(/too big to read here \(over 30 MB/);
    const styles = zipSync({ 'word/document.xml': strToU8('<w:document/>'), 'word/styles.xml': new Uint8Array(DOCX_MAX_BYTES + 1) }, { level: 9 });
    expect(() => readDocx(styles)).toThrow(/too big to read here/);
  });
  it('refuses a file with more than 60,000 paragraphs, and reads one with exactly that many', () => {
    const many = p('a').repeat(DOCX_MAX_PARAS);
    expect(readDocx(docx(many)).blocks.length).toBe(DOCX_MAX_PARAS);
    expect(() => readDocx(docx(many + p('one too many')))).toThrow(/more than 60,000 paragraphs/);
  }, 60000);
  it('a long plain file is read in a time that grows with its length, and names are still found by the next line with words', () => {
    // No styles and no indents: each line is told apart by its words, looking at the next line that has any.
    const scene = p('INT. ROOM - DAY') + p('') + p('MAYA') + p('') + p('') + p('We are not going back.') + p('') + p('THE END OF IT') + p('') + p('SHOUTED WORDS') + p('');
    const few = readDocx(docx(scene));
    expect(read(few.blocks)).toEqual(['scene|INT. ROOM - DAY', 'character|MAYA', 'dialogue|We are not going back.', 'action|THE END OF IT', 'action|SHOUTED WORDS']);
    // 12,000 empty lines between a name and its speech, 20 times over: the old way looked along them again for every line.
    const gap = p('').repeat(12000);
    const t = Date.now();
    const long = readDocx(docx((p('MAYA') + gap + p('Hello there.') + p('The room is quiet.')).repeat(4) + p('JO') + p('')));
    expect(read(long.blocks).slice(0, 3)).toEqual(['character|MAYA', 'dialogue|Hello there.', 'action|The room is quiet.']);
    expect(read(long.blocks).at(-1)).toBe('action|JO'); // capitals with nothing after them are not a name
    expect(Date.now() - t).toBeLessThan(20000);
  }, 60000);
  it('leaves out the characters Word refuses a file for, and nothing else', () => {
    const odd = 'A\u0000b\u0008c\u000Bd\u000Ce\u001Ff\uFFFEg\uFFFFh\uD800i tab\there é ✓ \u{1F600} end';
    const s = newScript('Odd\u0001 title', [B('scene', 'INT. A\u000B - DAY'), B('action', odd)]);
    s.titlePage.author = 'Sam\u0002 Reed';
    const files = unzipSync(writeDocx(s));
    const doc = strFromU8(files['word/document.xml']);
     
    expect(doc).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/);
    expect(() => parseXml(doc)).not.toThrow();
    expect(read(readDocx(writeDocx(s)).blocks)).toEqual(['scene|INT. A - DAY', 'action|Abcdefghi tab here é ✓ \u{1F600} end']);
    expect(titleFromDocx(readDocx(writeDocx(s)), 'x').titlePage.author).toBe('Sam Reed');
  });
});

describe('reading a PDF: side-by-side speeches and emphasis', () => {
  it('two speeches side by side come back as one dual pair, each side whole', async () => {
    const g = 'pair';
    const blocks = [
      B('scene', 'INT. KITCHEN - DAY'), B('action', 'They both talk at once.'),
      B('character', 'JO', { dualGroup: g, dualSide: 'L' }), B('dialogue', 'You go left and keep on going until the road ends, and then you stop and wait for me there.', { dualGroup: g, dualSide: 'L' }),
      B('character', 'SAM', { dualGroup: g, dualSide: 'R' }), B('paren', '(over her)', { dualGroup: g, dualSide: 'R' }), B('dialogue', 'I go right, always right, whatever you say, and I do not stop for anybody at all.', { dualGroup: g, dualSide: 'R' }),
      B('action', 'Silence after.'), B('character', 'JO'), B('dialogue', 'Fine.'),
    ];
    const pdf = await makePdf(newScript('Pair', blocks), fonts, {});
    const got = blocksFromPdf(await wordsOfPdf(pdfjs as never, pdf.bytes)).blocks;
    expect(read(got)).toEqual(read(blocks));
    const pair = got.filter((b) => b.dualGroup);
    expect(new Set(pair.map((b) => b.dualGroup)).size).toBe(1);
    expect(got[got.length - 1].dualGroup).toBeUndefined();
    // No word was lost or doubled.
    expect(got.map((b) => b.text).join(' ').split(/\s+/).sort()).toEqual(blocks.map((b) => b.text).join(' ').split(/\s+/).sort());
  });
  it('bold and italic words come back marked; underlining does not, and the words stay', async () => {
    const blocks = [B('scene', 'INT. KITCHEN - DAY'), B('action', 'A kettle **screams** and *nobody at all* moves. ***Both.*** _Under_ stays as words.'), B('character', 'MAYA'), B('dialogue', 'I said *no*.')];
    const pdf = await makePdf(newScript('Marks', blocks), fonts, {});
    const got = blocksFromPdf(await wordsOfPdf(pdfjs as never, pdf.bytes)).blocks;
    expect(read(got)).toEqual(['scene|INT. KITCHEN - DAY', 'action|A kettle **screams** and *nobody at all* moves. ***Both.*** Under stays as words.', 'character|MAYA', 'dialogue|I said *no*.']);
  });
  it('words with no font told are read plain, as before', () => {
    const lines = linesOf([{ x: 108, y: 700, w: 36, text: 'Hello' }, { x: 150, y: 700, w: 36, text: 'world', bold: true }]);
    expect(lines.map((l) => l.text)).toEqual(['Hello world']);
  });
  it('two names on one line with nothing under them are not taken for a pair', () => {
    // Two words far apart on an action line: stays one line of action.
    const y = 700, words = [{ x: 108, y, w: 28.8, text: 'LEFT' }, { x: 380, y, w: 36, text: 'RIGHT' }, { x: 108, y: y - 24, w: 100, text: 'Then a plain line of action.' }];
    const got = blocksFromPdf([words]).blocks;
    expect(got.map((b) => b.text).join(' ')).toContain('LEFT');
    expect(got.map((b) => b.text).join(' ')).toContain('RIGHT');
    expect(got.some((b) => b.dualGroup)).toBe(false);
  });
});

describe('what the formats print of their own, in Word files', () => {
  const words = (b: readonly Block[]) => b.map((x) => `${x.type}|${x.text}`);
  it('a play: the song comes back as a song, and the cast page does not come back as lines of the play', () => {
    const s = sampleStage(), back = readDocx(writeDocx(s)), xml = strFromU8(unzipSync(writeDocx(s))['word/document.xml']);
    expect(xml).toContain('CAST OF CHARACTERS');
    expect(xml).not.toContain('~');
    expect(words(back.blocks).filter((l) => l.startsWith('dialogue'))).toEqual(words(s.blocks).filter((l) => l.startsWith('dialogue')));
    expect(back.blocks.some((b) => /CAST OF CHARACTERS|Mends clocks/.test(b.text))).toBe(false);
  });
  it('a sitcom: who is in the scene and the underlined entrances are print, not writing', () => {
    const s = sampleSitcom(), back = readDocx(writeDocx(s)), xml = strFromU8(unzipSync(writeDocx(s))['word/document.xml']);
    expect(xml).toContain('(GUS, PRIYA)');
    expect(back.blocks.some((b) => b.text === '(GUS, PRIYA)')).toBe(false);
    expect(words(back.blocks).filter((l) => !l.startsWith('section'))).toEqual(words(s.blocks).filter((l) => !l.startsWith('section')));
    expect(back.blocks.some((b) => b.text.includes('_'))).toBe(false);
  });
  it('a radio show, numbered or in plain scenes, comes back with the same words', () => {
    const s = sampleRadio(), a = readDocx(writeDocx(s)).blocks, b = readDocx(writeDocx({ ...s, pageSet: { sceneStyle: true } })).blocks;
    expect(words(a)).toEqual(words(b));
    expect(a.filter((x) => x.type === 'shot').map((x) => x.text)).toEqual(s.blocks.filter((x) => x.type === 'shot').map((x) => x.text));
  });
});
