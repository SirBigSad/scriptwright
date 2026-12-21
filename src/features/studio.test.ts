import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { makePdf } from '../formats/pdf';
import { blocksFromPdf, linesOf, wordsOfPdf } from '../formats/pdfin';
import { writeHtml, writeRtf } from '../formats/rich';
import { makeBlock as B, newScript } from '../model/ast';
import type { Block } from '../model/ast';
import { tidyScript } from '../model/tidy';
import { paginate } from '../pagination/paginate';
import { mergeLibrary } from '../sync/merge';
import { addItem, breakdown, breakdownText } from './breakdown';
import { checkFormat } from './check';
import { changeTotals, compareDrafts, takeBack } from './compare';
import { goTo, listNotes, noteKind, setNoteKind, traitShares } from './notes';
import { report } from './reports';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
const read = (b: readonly Block[]) => b.map((x) => `${x.type}|${x.text}`);

describe('the format checker', () => {
  const kinds = (blocks: Block[]) => checkFormat(blocks).map((i) => i.kind);
  it('finds nothing wrong in a clean script', () => {
    expect(checkFormat([B('scene', 'INT. KITCHEN - DAY'), B('action', 'A kettle.  It screams.'), B('note', 'a note'), B('character', 'MAYA (V.O.)'), B('paren', '(low)'), B('dialogue', 'No.'),
      B('transition', 'CUT TO:'), B('scene', 'EXT. STREET - CONTINUOUS'), B('action', 'Rain, and *more* rain.'), B('transition', 'FADE OUT.')])).toEqual([]);
  });
  it('names each slip, at its line', () => {
    const blocks = [B('scene', 'KITCHEN'), B('scene', 'INT. HALL'), B('action', 'Fine.'), B('scene', 'INT. HALL - TUESDAYISH'), B('character', 'MAYA'), B('action', 'She leaves.'),
      B('dialogue', 'Orphan.'), B('paren', '(lost)'), B('transition', 'CUT'), B('action', 'INT. SHED - NIGHT'), B('action', 'A *star with no partner.'), B('action', 'Two  spaces here'), B('character', 'JO'), B('paren', '(beat)'), B('character', '')];
    const found = checkFormat(blocks);
    expect(found.map((i) => `${i.i}:${i.kind}`)).toEqual(['0:heading', '0:empty-scene', '1:heading', '3:heading', '4:cue', '6:speech', '8:transition', '9:heading', '10:emphasis', '11:spaces', '13:paren', '14:empty']);
    expect(found[0].what).toMatch(/INT\. or EXT\./);
    expect(found[0].blockId).toBe(blocks[0].id);
    expect(kinds([B('scene', 'INT. A - DAY', { omitted: true }), B('scene', 'INT. B - DAY'), B('action', 'x')])).toEqual([]);
  });
});

describe('comparing drafts', () => {
  const old = [B('scene', 'INT. A - DAY'), B('action', 'One.'), B('character', 'JO'), B('dialogue', 'Hello.'), B('scene', 'INT. B - NIGHT'), B('action', 'Two.')];
  it('finds what was added, removed and changed, by scene', () => {
    const now = [old[0], { ...old[1], text: 'One, changed.' }, old[2], old[3], B('action', 'New line.'), old[4]];
    const c = compareDrafts(old, now);
    expect(c.map((x) => `${x.kind}|${x.was?.text ?? ''}|${x.now?.text ?? ''}|${x.scene}`)).toEqual(['changed|One.|One, changed.|INT. A - DAY', 'added||New line.|INT. A - DAY', 'removed|Two.||INT. B - NIGHT']);
    expect(changeTotals(c)).toEqual({ added: 1, removed: 1, changed: 1, scenes: 2 });
    expect(compareDrafts(old, old)).toEqual([]);
  });
  it('takes each kind of change back, and back again gives the old draft', () => {
    const now = [old[0], { ...old[1], text: 'One, changed.', rev: 5 }, old[2], old[3], B('action', 'New line.'), old[4]];
    let cur: Block[] = now;
    for (const ch of compareDrafts(old, now)) cur = takeBack(cur, old, ch);
    expect(read(cur)).toEqual(read(old));
    expect(cur[1].rev).toBe(6);
    expect(cur[5].id).toBe(old[5].id);
    expect(now[1].text).toBe('One, changed.');
  });
  it('compares with a draft from outside, which shares no ids', () => {
    const file = [B('scene', 'INT. A - DAY'), B('action', 'One.'), B('character', 'JO'), B('dialogue', 'Hello there.'), B('scene', 'INT. B - NIGHT'), B('action', 'Two.'), B('action', 'Three.')];
    const c = compareDrafts(file, old);
    expect(c.map((x) => `${x.kind}|${x.was?.text ?? ''}|${x.now?.text ?? ''}`)).toEqual(['changed|Hello there.|Hello.', 'removed|Three.|']);
    let cur: Block[] = old;
    for (const ch of c) cur = takeBack(cur, file, ch);
    expect(read(cur)).toEqual(read(file));
  });
});

describe('the breakdown', () => {
  it('lists what each scene needs, by category, with the speaking cast read from the script', () => {
    const blocks = [B('scene', 'INT. A - DAY'), B('character', 'JO'), B('dialogue', 'Hi.'), B('scene', 'EXT. B - NIGHT'), B('character', 'JO'), B('dialogue', 'Bye.'), B('character', 'MAYA'), B('dialogue', 'Bye.')];
    let items = addItem(undefined, 'props', ' brass  pole ', '1');
    items = addItem(items, 'props', 'Brass pole', '2');
    items = addItem(items, 'vehicles', 'Milk float', '3');
    expect(items.map((x) => x.name)).toEqual(['brass pole', 'Milk float']);
    expect(addItem(items, 'props', '  ', '4')).toBe(items);
    const metas = { [blocks[0].id]: { items, rev: 1, updatedAt: '' }, [blocks[3].id]: { items: addItem(undefined, 'props', 'Brass pole', '5'), rev: 1, updatedAt: '' } };
    const b = breakdown(blocks, metas);
    expect(b.cats.map((c) => [c.id, c.rows.map((r) => `${r.name}:${r.scenes.join(',')}`)])).toEqual([['speaking', ['JO:1,2', 'MAYA:2']], ['props', ['brass pole:1,2']], ['vehicles', ['Milk float:1']]]);
    const text = breakdownText('Kettle: breakdown', b);
    expect(text).toContain('PROPS\n  brass pole  (scenes 1, 2)');
    expect(text).toContain('2  EXT. B - NIGHT\n  Speaking cast: JO, MAYA\n  Props: Brass pole');
  });
  it('survives a save and a sync', () => {
    const s = newScript('S', [B('scene', 'INT. A - DAY')]);
    const withItems = { ...s, rev: 2, scenes: { [s.blocks[0].id]: { items: [{ id: 'i1', cat: 'props', name: 'Pole' }, { id: '', cat: '', name: '' }], rev: 1, updatedAt: 't' } } };
    expect(tidyScript(JSON.parse(JSON.stringify(withItems))).scenes[s.blocks[0].id].items).toEqual([{ id: 'i1', cat: 'props', name: 'Pole' }]);
    const lib = (x: unknown) => ({ scripts: [tidyScript(x as never)], shows: [], scratch: [], sketches: [], deleted: {} });
    const ctx = { at: '2026-12-21T00:00:00Z', mine: 'Phone', theirs: 'PC' };
    expect(mergeLibrary(lib(s), lib(withItems), lib(s), ctx).library.scripts[0].scenes[s.blocks[0].id].items).toHaveLength(1);
    expect(mergeLibrary(lib(s), lib(s), lib(withItems), ctx).library.scripts[0].scenes[s.blocks[0].id].items).toHaveLength(1);
  });
});

describe('notes, bookmarks and go to', () => {
  const blocks = [B('note', 'before anything'), B('scene', 'INT. A - DAY', { sceneNumber: '12A' }), B('note', 'fix: the date is wrong'), B('action', 'x'), B('note', 'Remember: milk'), B('scene', 'INT. B - DAY'), B('note', '')];
  it('files notes under kinds written at their start', () => {
    expect(noteKind('FIX: the date')).toEqual({ kind: 'Fix', body: 'the date' });
    expect(noteKind('Remember: milk')).toEqual({ kind: '', body: 'Remember: milk' });
    expect(listNotes(blocks).map((n) => `${n.kind}|${n.text}|${n.sceneNo}`)).toEqual(['|before anything|', 'Fix|the date is wrong|12A', '|Remember: milk|12A']);
    const idea = setNoteKind(blocks[2], 'Idea');
    expect(idea.text).toBe('IDEA: the date is wrong');
    expect(setNoteKind(idea, '').text).toBe('the date is wrong');
    expect(setNoteKind(idea, 'Idea')).toBe(idea);
    expect(blocks[2].text).toBe('fix: the date is wrong');
  });
  it('goes to a scene by its number or a page by its number', () => {
    const long: Block[] = [];
    for (let k = 0; k < 40; k++) long.push(B('scene', `INT. ROOM ${k} - DAY`), B('action', 'Words. '.repeat(60)));
    const lay = paginate(long);
    expect(goTo(blocks, null, '12a')).toEqual({ blockId: blocks[1].id, what: 'Scene 12A' });
    expect(goTo(blocks, null, 'scene 12A')?.blockId).toBe(blocks[1].id);
    expect(goTo(long, lay, '7')).toEqual({ blockId: long[12].id, what: 'Scene 7' });
    const p3 = goTo(long, lay, 'page 3');
    expect(p3?.what).toBe('Page 3');
    expect(lay.start.get(p3!.blockId) === 3 || lay.start.get(p3!.blockId) === 2).toBe(true);
    expect(goTo(long, lay, 'p 999')).toBeNull();
    expect(goTo(long, lay, '')).toBeNull();
  });
  it('bookmarks on lines that are gone are dropped, and both devices’ bookmarks are kept', () => {
    const s = newScript('S', [B('scene', 'INT. A - DAY'), B('action', 'x')]);
    const mark = (id: string, blockId: string) => ({ id, blockId, name: id, rev: 1, updatedAt: 't' });
    const a = { ...s, rev: 2, bookmarks: [mark('m1', s.blocks[0].id), mark('gone', 'nope')] };
    const b = { ...s, rev: 2, bookmarks: [mark('m2', s.blocks[1].id)] };
    expect(tidyScript(JSON.parse(JSON.stringify(a))).bookmarks.map((x) => x.id)).toEqual(['m1']);
    const lib = (x: unknown) => ({ scripts: [tidyScript(x as never)], shows: [], scratch: [], sketches: [], deleted: {} });
    const ctx = { at: '2026-12-21T00:00:00Z', mine: 'Phone', theirs: 'PC' };
    expect(mergeLibrary(lib(s), lib(a), lib(b), ctx).library.scripts[0].bookmarks.map((x) => x.id).sort()).toEqual(['m1', 'm2']);
    expect(mergeLibrary(lib(s), lib(b), lib(a), ctx).library.scripts[0].bookmarks.map((x) => x.id).sort()).toEqual(['m1', 'm2']);
    const old = { ...s } as unknown as Record<string, unknown>;
    delete old.bookmarks;
    expect(tidyScript(old as never).bookmarks).toEqual([]);
  });
  it('shares out the talk by the traits on the cards', () => {
    const bl = [B('scene', 'INT. A - DAY'), B('character', 'ADA'), B('dialogue', 'one two three four five six'), B('character', 'BOY'), B('dialogue', 'one two'), B('character', 'MAYOR'), B('dialogue', 'one two')];
    const card = (traits: string) => ({ role: '', age: '', job: '', goal: '', conflict: '', voice: '', notes: '', traits, rev: 1, updatedAt: '' });
    const shares = traitShares(report(bl, null).characters, { ADA: card('Woman, 60s'), BOY: card('man') });
    expect(shares.map((t) => `${t.trait}:${t.characters}:${t.words}:${t.share}`)).toEqual(['60s:1:6:60', 'woman:1:6:60', 'man:1:2:20', 'not set:1:2:20']);
  });
});

describe('RTF and HTML', () => {
  const s = newScript('Kettle & Co', [B('scene', 'INT. KITCHEN - DAY', { sceneNumber: '4' }), B('action', 'A {kettle} *screams*. Café \\ 😀'), B('note', 'secret note'), B('character', 'maya ^'), B('paren', 'low'),
    B('dialogue', '**No.** <not> _today_'), B('transition', 'cut to:'), B('action', '> THE END <'), B('scene', 'INT. GONE - DAY', { omitted: true }), B('action', 'Never printed.')]);
  s.titlePage.author = 'Sam Reed';
  it('writes a word-processor file with the margins, the emphasis and safe letters', () => {
    const rtf = writeRtf(s);
    expect(rtf.startsWith('{\\rtf1\\ansi')).toBe(true);
    expect(rtf.trimEnd().endsWith('}')).toBe(true);
    expect(rtf).toContain('4\\tab {\\b INT. KITCHEN - DAY}');
    expect(rtf).toContain('A \\{kettle\\} {\\i screams}. Caf\\u233? \\\\ \\u-10179?\\u-8704?');
    expect(rtf).toContain('\\li3168\\ri0\\keepn MAYA\\par');
    expect(rtf).toContain('(low)');
    expect(rtf).toContain('{\\b No.} <not> {\\ul today}');
    expect(rtf).toContain('\\qr CUT TO:');
    expect(rtf).toContain('\\qc THE END');
    expect(rtf).toContain('OMITTED');
    expect(rtf).not.toContain('secret note');
    expect(rtf).not.toContain('Never printed');
    expect(rtf).toContain('KETTLE & CO');
    // Every brace that is opened is closed.
    const bare = rtf.replace(/\\[{}\\]/g, '');
    expect((bare.match(/{/g) ?? []).length).toBe((bare.match(/}/g) ?? []).length);
  });
  it('writes a web page that cannot be broken by what is written', () => {
    const html = writeHtml(s);
    expect(html).toContain('<title>Kettle &amp; Co</title>');
    expect(html).toContain('<p class="scene"><span class="no">4</span>INT. KITCHEN - DAY</p>');
    expect(html).toContain('A {kettle} <i>screams</i>. Café \\ 😀');
    expect(html).toContain('<p class="dialogue"><b>No.</b> &lt;not&gt; <u>today</u></p>');
    expect(html).toContain('<p class="character">MAYA</p>');
    expect(html).toContain('<p class="centered">THE END</p>');
    expect(html).not.toContain('secret note');
    expect(html).not.toContain('<not>');
  });
});

describe('reading a PDF', () => {
  it('joins words at one height into a line, with spaces for gaps', () => {
    expect(linesOf([{ x: 150, y: 700, w: 36, text: 'world' }, { x: 108, y: 700.4, w: 36, text: 'Hello' }, { x: 108, y: 688, w: 28.8, text: 'Next' }, { x: 300, y: 688, w: 7.2, text: '*' }]).map((l) => l.text)).toEqual(['Hello world', 'Next   *']);
  });
  it('reads back a PDF this app made: elements, long speeches over a page, numbers and marks left out', async () => {
    const blocks: Block[] = [];
    for (let k = 1; k <= 14; k++) {
      blocks.push(B('scene', `INT. ROOM ${k} - DAY`), B('action', `Something happens in room ${k}, and it takes a line or two to say what it is, so that the paragraph has to wrap.`), B('action', 'A second, short paragraph.'),
        B('character', k % 2 ? 'MAYA (V.O.)' : 'JO'), B('paren', '(quietly, to the kettle, as if it could hear her at all)'), B('dialogue', `Speech ${k} goes on for a good while. `.repeat(7).trim(), k === 3 ? { revisionSetId: 'blue' } : {}), B('transition', 'CUT TO:'));
    }
    const s = newScript('The Long One', blocks);
    s.titlePage.author = 'Sam Reed';
    const lay = paginate(blocks);
    expect(lay.pages.length).toBeGreaterThan(3);
    expect(lay.pages.some((p) => p.rows.some((r) => r.kind === 'more'))).toBe(true);
    const pdf = await makePdf(s, fonts, { sceneNumbers: true });
    const got = blocksFromPdf(await wordsOfPdf(pdfjs as never, pdf.bytes));
    expect(got.title).toBe('THE LONG ONE');
    if (process.env.DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, read(got.blocks).map((l, k) => (l === read(blocks)[k] ? '  ' : '! ') + l).join('\n'));
    expect(read(got.blocks)).toEqual(read(blocks));
  });
  it('says so when the file is not a PDF it can read', async () => {
    await expect(wordsOfPdf(pdfjs as never, new TextEncoder().encode('not a pdf at all'))).rejects.toBeTruthy();
  });
});

describe('faults a second reader found', () => {
  const w = (x: number, y: number, text: string) => ({ x, y, w: text.length * 7.2, text });
  it('puts lines from a file back where they belong, and the list stays true', () => {
    const texts: [Block['type'], string][] = [['scene', 'INT. A - DAY'], ['character', 'ANNA'], ['dialogue', 'One.'], ['action', 'She sits.'], ['scene', 'INT. B - DAY'], ['character', 'ANNA'], ['dialogue', 'Two.'], ['dialogue', 'Three.'], ['action', 'End.']];
    const file = texts.map(([t, x]) => B(t, x));
    const mine = texts.filter(([, x]) => x !== 'Two.' && x !== 'Three.').map(([t, x]) => B(t, x));
    let cur: Block[] = mine;
    const first = compareDrafts(file, cur);
    expect(first.map((c) => `${c.kind}|${c.was?.text}`)).toEqual(['removed|Two.', 'removed|Three.']);
    cur = takeBack(cur, file, first[1]);
    expect(cur.map((b) => b.text)).toEqual(['INT. A - DAY', 'ANNA', 'One.', 'She sits.', 'INT. B - DAY', 'ANNA', 'Three.', 'End.']);
    expect(compareDrafts(file, cur).map((c) => `${c.kind}|${c.was?.text}`)).toEqual(['removed|Two.']);
    cur = takeBack(cur, file, compareDrafts(file, cur)[0]);
    expect(cur.map((b) => b.text)).toEqual(texts.map(([, x]) => x));
    expect(new Set(cur.map((b) => b.id)).size).toBe(cur.length);
    expect(compareDrafts(file, cur)).toEqual([]);
  });
  it('keeps a side-by-side pair whole when one side’s old words come back from a file', () => {
    const pair = (g: string, left: string) => [B('character', 'A', { dualSide: 'L', dualGroup: g }), B('dialogue', left, { dualSide: 'L', dualGroup: g }), B('character', 'B', { dualSide: 'R', dualGroup: g }), B('dialogue', 'Right.', { dualSide: 'R', dualGroup: g })];
    const file = pair('g-old', 'Old left.'), mine = pair('g-now', 'New left.');
    const c = compareDrafts(file, mine);
    expect(c.map((x) => x.kind)).toEqual(['changed']);
    const out = takeBack(mine, file, c[0]);
    expect(out[1].text).toBe('Old left.');
    expect(out.every((b) => b.dualGroup === 'g-now')).toBe(true);
  });
  it('shows a moved line as one change and moves it back with its new words', () => {
    const old = [B('action', 'one'), B('action', 'two'), B('action', 'three')];
    const now = [old[1], old[2], { ...old[0], text: 'one, reworded' }];
    const c = compareDrafts(old, now);
    expect(c.map((x) => x.kind)).toEqual(['moved']);
    expect(changeTotals(c).changed).toBe(1);
    const out = takeBack(now, old, c[0]);
    expect(out.map((b) => b.text)).toEqual(['one, reworded', 'two', 'three']);
    expect(compareDrafts(old, out).map((x) => x.kind)).toEqual(['changed']);
  });
  it('does not take a first page of writing for a title page', () => {
    const p1 = [w(108, 700, 'A black screen. Rain.'), w(252, 676, 'ANNA (V.O.)'), w(180, 664, 'It always rains here.'), w(108, 640, 'Thunder.')];
    const p2 = [w(108, 700, 'INT. HOUSE - DAY'), w(108, 676, 'She waits by the door.'), w(108, 652, 'Nothing.')];
    const got = blocksFromPdf([p1, p2]);
    expect(got.title).toBe('');
    expect(got.blocks.map((b) => `${b.type}|${b.text}`)).toEqual(['action|A black screen. Rain.', 'character|ANNA (V.O.)', 'dialogue|It always rains here.', 'action|Thunder.', 'scene|INT. HOUSE - DAY', 'action|She waits by the door.', 'action|Nothing.']);
    // A real title page still goes, and gives the title.
    const tp = [w(260, 500, 'THE HOUSE'), w(270, 470, 'written by'), w(265, 450, 'A. Writer'), w(108, 120, 'a@b.example')];
    const withTitle = blocksFromPdf([tp, p2, p2]);
    expect(withTitle.title).toBe('THE HOUSE');
    expect(withTitle.blocks[0].text).toBe('INT. HOUSE - DAY');
    // A numbered first heading on a short first page is a script page too.
    expect(blocksFromPdf([[w(60, 700, '1   INT. HOUSE - DAY   1'), w(108, 676, 'Rain.')], p2]).blocks[0]).toMatchObject({ type: 'scene', text: 'INT. HOUSE - DAY' });
  });
  it('never drops a line for where it sits', () => {
    expect(blocksFromPdf([[w(72, 700, 'One line at a one-inch margin.')]]).blocks.map((b) => b.text)).toEqual(['One line at a one-inch margin.']);
    const page = [w(108, 700, 'THE REVISION IS FINAL.'), w(108, 676, 'INT. HOUSE - DAY'), w(108, 652, 'She waits by the door.'), w(60, 628, 'Out in the margin.'), w(108, 604, 'Back again.')];
    const texts = blocksFromPdf([page]).blocks.map((b) => b.text).join(' ');
    expect(texts).toContain('THE REVISION IS FINAL.');
    expect(texts).toContain('Out in the margin.');
  });
  it('the checker leaves alone what the app itself accepts', () => {
    const ok = [B('scene', 'INT. A - DAY'), B('action', 'He says f*** and 2 * 3 is six.'), B('character', 'JO'), B('dialogue', 'Well.'), B('paren', '(beat)'), B('transition', 'INTERCUT WITH:'), B('scene', 'INT. B - DAY'), B('action', 'x'), B('transition', 'TIME CUT:')];
    expect(checkFormat(ok)).toEqual([]);
    expect(checkFormat([B('scene', 'INT. A - DAY'), B('action', 'An *open star.')]).map((i) => i.kind)).toEqual(['emphasis']);
  });
});
