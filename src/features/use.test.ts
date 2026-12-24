// What went wrong when the app was used by hand and not by a test: marks that stayed open, words that
// were left out of a panel or a file, and lines that printed something with nothing in it.
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { creditOf, makeBlock as B, newScript } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { beforePages, comicPages, habits } from '../model/comic';
import { PROFILES } from '../model/formats';
import { chapterNotes } from '../game/names';
import { writeInk } from '../game/ink';
import { lineRows, linesCsv, parts } from '../game/lines';
import { writeYarn } from '../game/yarn';
import { storyOf } from '../model/game';
import { writeDocx } from '../formats/docx';
import { parseFdx, writeFdx } from '../formats/fdx';
import { parseFountain, writeFountain } from '../formats/fountain';
import { letterPages, letteringRtf } from '../formats/letterer';
import { makePdf } from '../formats/pdf';
import { writeHtml, writeRtf } from '../formats/rich';
import { paginate } from '../pagination/paginate';
import { metaOf } from '../store/db';
import { markAtCaret } from '../wide/lines';
import { readerHint } from '../comic/say';
import { checkFormat } from './check';
import { report } from './reports';
import { readersCopy } from './readers';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
const words = async (bytes: Uint8Array): Promise<string> => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: bytes.slice() }).promise, out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) for (const i of (await (await doc.getPage(p)).getTextContent()).items) if ('str' in i) out.push(i.str);
  return out.join(' ');
};
const script = (format: Script['format'], blocks: Block[]): Script => ({ ...newScript('Pier', blocks), ...(format ? { format } : {}) });

describe('italic and bold with nothing chosen', () => {
  /** Presses and types, as the buttons do; | is the caret. */
  const play = (...does: string[]): string => {
    let text = '', o = 0;
    for (const d of does) if (d === '*' || d === '**' || d === '_') ({ text, o } = markAtCaret(text, o, d)); else { text = text.slice(0, o) + d + text.slice(o); o += d.length; }
    return `${text.slice(0, o)}|${text.slice(o)}`;
  };
  it('a second press steps out of the words, and a pair with nothing in it goes', () => {
    expect(play('She was ', '*', 'not', '*', ' pleased.')).toBe('She was *not* pleased.|');
    expect(play('a ', '**', 'b', '**', ' c')).toBe('a **b** c|');
    expect(play('a ', '_', 'b', '_', ' c')).toBe('a _b_ c|');
    expect(play('a ', '*', '*', 'b')).toBe('a b|');
    expect(play('a ', '**', '**', 'b')).toBe('a b|');
  });
  it('a space typed last stands outside, and two kinds go in each other', () => {
    expect(play('a ', '*', 'b ', '*', 'c')).toBe('a *b* c|');
    expect(play('a ', '**', '*', 'b', '*', ' c', '**', ' d')).toBe('a ***b* c** d|');
    expect(play('*b* ', '*', 'c', '*', ' d')).toBe('*b* *c* d|');
  });
});

describe('what a comic panel says', () => {
  const lines = [B('scene', 'Spread'), B('shot', 'Wide. A pier at night.'), B('action', 'One lamp is lit.'), B('shot', 'Panel 2: Close on the lamp.'), B('shot', ''), B('paren', '(whisper)'), B('dialogue', 'Who is there?'), B('dialogue', 'Speak up.'), B('character', 'MINA'), B('dialogue', 'Me.')];
  const page = comicPages(lines)[0];
  it('the words on its own line are part of its description, and a number typed out is not', () => {
    expect(page.panels.map((p) => p.text)).toEqual(['Wide. A pier at night.\nOne lamp is lit.', 'Close on the lamp.', '']);
    expect(comicPages([B('scene', ''), B('shot', 'Panel in the dark')])[0].panels[0].text).toBe('Panel in the dark');
    expect(checkFormat(lines, PROFILES.comic).filter((x) => x.kind === 'empty-panel').map((x) => x.i)).toEqual([]);
    expect(checkFormat([B('scene', ''), B('shot', ''), B('shot', '')], PROFILES.comic).filter((x) => x.kind === 'empty-panel')).toHaveLength(2);
  });
  it('words with no speaker are lettered, without a number, and the check says so', () => {
    expect(page.panels[2].said.map((s) => [s.no, s.who, s.voice, s.text, s.id])).toEqual([[0, 'SPEAKER NOT NAMED', 'whisper', 'Who is there? Speak up.', lines[6].id], [1, 'MINA', 'plain', 'Me.', lines[8].id]]);
    expect(letterPages(lines)[0].panels[2].lines.map((l) => [l.no, l.who, l.runs.map((r) => r.text).join('')])).toEqual([[0, 'SPEAKER NOT NAMED', 'Who is there? Speak up.'], [1, 'MINA', 'Me.']]);
    const rtf = letteringRtf(script('comic', lines));
    expect(rtf).toContain('Who is there?'); expect(rtf).not.toContain('0. ');
    expect(checkFormat(lines, PROFILES.comic).find((x) => x.kind === 'speech')?.what).toMatch(/lettering script.*Speaker not named/);
    const early = [B('dialogue', 'Too early.'), B('scene', '')];
    expect(beforePages(early)?.panels[0].said[0].text).toBe('Too early.'); expect(letterPages(early)[0].panels[0].lines).toHaveLength(1);
    expect(comicPages([B('scene', ''), B('shot', ''), B('character', 'MINA'), B('dialogue', 'One.'), B('action', 'She turns.'), B('dialogue', 'Two.')])[0].panels[0].said.map((s) => s.text)).toEqual(['One.', 'Two.']);
  });
  it('every word that is said is in the lettering script, once', () => {
    const all = lines.filter((b) => b.type === 'dialogue').map((b) => b.text).join(' '), got = letterPages(lines).flatMap((p) => p.panels.flatMap((x) => x.lines.flatMap((l) => l.runs.map((r) => r.text)))).join(' ');
    expect(got).toBe(all); expect(habits(page).every((h) => lines.some((b) => b.id === h.id))).toBe(true);
  });
  it('a spread is two pages in the list and in Reports, as in the planner', () => {
    const two = [...lines, B('scene', ''), B('shot', '')];
    expect(metaOf(script('comic', two))).toMatchObject({ scenes: 3, v: 2 });
    expect(report(two, null, PROFILES.comic).totals.scenes).toBe(3);
  });
  it('the reader’s hint fits what is in the hand', () => {
    expect(readerHint('ltr', false, true)).not.toMatch(/tap|swipe/i); expect(readerHint('down', true, true)).not.toMatch(/tap|swipe/i);
    expect(readerHint('rtl', false, true)).toMatch(/left side/); expect(readerHint('rtl', false, false)).toMatch(/tap on the left.*swipe/);
  });
});

describe('a title page with no author', () => {
  it('leaves out a credit that waits for a name, and only that', () => {
    expect(['Written by', 'A radio play by', 'by:', 'Adapted by Jo Moss', 'A true story', ''].map((credit) => creditOf({ credit, author: ' ' }))).toEqual(['', '', '', 'Adapted by Jo Moss', 'A true story', '']);
    expect(creditOf({ credit: 'Written by', author: 'Jo Moss' })).toBe('Written by');
  });
  for (const format of [undefined, 'stage', 'sitcom', 'radio', 'comic', 'game'] as const) it(`in every file of a ${format ?? 'screenplay'}`, async () => {
    const make = async (author: string) => {
      const s = script(format, [B('scene', 'INT. PIER - DAY'), B('action', 'Rain.')]);
      s.titlePage = { ...s.titlePage, credit: 'Written by', author };
      return { pdf: await words((await makePdf(s, fonts, { titlePage: true })).bytes), word: strFromU8(unzipSync(writeDocx(s))['word/document.xml']), rtf: writeRtf(s), html: writeHtml(s), fdx: writeFdx(s), fountain: writeFountain(s), reader: readersCopy(s) };
    };
    for (const [k, t] of Object.entries(await make(''))) expect(t, k).not.toContain('Written by');
    for (const [k, t] of Object.entries(await make('Jo Moss'))) { expect(t, k).toContain('Written by'); expect(t, k).toContain('Jo Moss'); }
  });
  it('a Final Draft or Fountain file that nobody changed keeps its own title page', () => {
    const s = script(undefined, [B('scene', 'INT. PIER - DAY')]); s.titlePage = { ...s.titlePage, credit: 'Adapted by Jo Moss' };
    expect(parseFountain(writeFountain(s)).titlePage.credit).toBe('Adapted by Jo Moss');
    const file = writeFdx({ ...s, titlePage: { ...s.titlePage, author: 'X' } }).replace(/<Text>X<\/Text>/, '<Text></Text>').replace('Adapted by Jo Moss', 'Written by');
    expect(writeFdx(parseFdx(file))).toContain('Written by');
  });
});

describe('radio cues', () => {
  it('an empty line at the end has no number, and the others keep theirs', () => {
    const at = (more: Block[]) => paginate([B('scene', 'Dawn'), B('shot', 'SOUND: GULLS.'), B('character', 'HALE'), B('dialogue', 'Hello.'), ...more], { format: 'radio' }).pages.flatMap((p) => p.rows).filter((r) => r.no).map((r) => r.no);
    expect(at([])).toEqual(['1', '2']);
    expect(at([B('character', '')])).toEqual(['1', '2']); expect(at([B('shot', '')])).toEqual(['1', '2']);
    expect(at([B('character', ''), B('dialogue', 'Who said that?')])).toEqual(['1', '2', '3']);
  });
});

describe('chapter lines of a game script', () => {
  const s1 = B('scene', 'The gallery'), s2 = B('scene', 'The store');
  const blocks = [B('section', 'Part /* One */'), s1, B('character', 'INES'), B('dialogue', 'Look.'), B('section', 'Halfway'), B('action', 'Wind.'), B('section', '# Part Two'), s2, B('character', 'INES'), B('dialogue', 'Oil.'), B('section', 'Part Three')];
  it('are notes in the Ink and Yarn files, each once, in order', () => {
    expect([...chapterNotes(blocks, storyOf(blocks, undefined)).entries()]).toEqual([[s1.id, ['Chapter: Part /* One */', 'A chapter begins inside this scene: Halfway']], [s2.id, ['Chapter: Part Two', 'After this scene, a chapter with nothing in it yet: Part Three']]]);
    for (const file of [writeInk('T', blocks, undefined), writeYarn('T', blocks, undefined)]) {
      const notes = file.split('\n').filter((l) => /chapter/i.test(l));
      expect(notes).toHaveLength(4); expect(notes.every((l) => l.startsWith('// '))).toBe(true);
      expect(file.indexOf('Halfway')).toBeLessThan(file.indexOf('Part Two'));
    }
    expect(writeInk('T', blocks, undefined)).not.toContain('/*');
  });
  it('stand before the scene in the list of lines and the recording script', () => {
    const rows = lineRows(blocks, undefined);
    expect(rows.map((r) => r.scene)).toEqual(['Part /* One */. Scene 1: The gallery', 'Part Two. Scene 2: The store']);
    expect(linesCsv(rows)).toContain('Part Two. Scene 2'); expect(parts(rows)[0].scenes.map((x) => x.name)[1]).toBe('Part Two. Scene 2: The store');
  });
  it('and a story with no scene keeps them too', () => { const only = [B('section', 'Alone')]; expect(writeInk('T', only, undefined)).toContain('Alone'); expect(writeYarn('T', only, undefined)).toContain('Alone'); });
});
