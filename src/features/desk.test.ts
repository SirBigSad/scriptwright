import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { makePdf } from '../formats/pdf';
import { linesOf, wordsOfPdf } from '../formats/pdfin';
import { pitchPdf } from '../formats/planpdf';
import { makeBlock as B, newRevisions, newScript } from '../model/ast';
import type { Block, PlaceCard, Script } from '../model/ast';
import { COMIC, SCREENPLAY, STAGE } from '../model/formats';
import { scenes } from '../model/rules';
import { tidyScript } from '../model/tidy';
import { paginate } from '../pagination/paginate';
import { closeDb, deletePicture, deleteScript, getPictures, listPictures, loadScript, putPicture, saveScript } from '../store/db';
import { makeBackup, readBackup } from '../sync/backup';
import { emptyLibrary, mergeScript } from '../sync/merge';
import { pitchPage, pitchText } from './pitch';
import { moveCard, placeReport, placeRows, renamePlace } from './places';
import { continuedPages, fillLine, pageMargins } from './print';
import { addReaderNotes, notesSaid, parseReaderNotes, readerLines, readersCopy } from './readers';
import { addLink, fitSize, tidyPicture, tidyUrl } from './research';
import { scenesOf, sidesPick, speakers } from './sides';
import { addDay, boardOf, callSheet, dayGroups, dood, doodText, dropDay, eighthsText, moveStrip, nudgeStrip, sceneFacts, sortLoose, stripTone } from './stripboard';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
/** Everything a PDF draws, with its packed parts opened, so a colour can be looked for. */
const drawn = (bytes: Uint8Array) => {
  const buf = Buffer.from(bytes);
  let out = '', at = 0;
  for (;;) {
    const a = buf.indexOf('stream\n', at);
    if (a < 0) break;
    const b = buf.indexOf('endstream', a);
    try { out += inflateSync(buf.subarray(a + 7, b)).toString('latin1'); } catch { /* not packed, or a font */ }
    at = b + 9;
  }
  return out;
};
const read = (b: readonly Block[]) => b.map((x) => `${x.type}|${x.text}`);
/** The words of each page of a PDF, as lines. */
const pdfPages = async (bytes: Uint8Array) => (await wordsOfPdf(pdfjs as never, bytes)).map((w) => linesOf(w).map((l) => l.text));
const KEEP = process.env.KEEP_PDF;

/** Five scenes in three places, by day and by night. */
function film(): Block[] {
  return [
    B('scene', 'INT. KITCHEN - DAY'), B('action', 'A kettle.'), B('character', 'MAYA'), B('dialogue', 'Tea?'), B('character', 'JO'), B('dialogue', 'Please.'),
    B('scene', 'EXT. STREET - NIGHT'), B('action', 'Rain.'), B('character', 'JO'), B('paren', '(to himself)'), B('dialogue', 'Typical.'),
    B('scene', 'INT. KITCHEN - LATER'), B('action', 'The kettle is cold.'), B('character', 'MAYA'), B('dialogue', 'Gone, then.'),
    B('scene', 'EXT. HARBOUR - DAY'), B('action', 'Boats.'), B('character', 'SAM'), B('dialogue', 'Morning.'),
    B('scene', 'EXT. STREET - DAY'), B('action', 'Dry now.'), B('character', 'JO (V.O.)'), B('dialogue', 'It never lasts.'), B('character', 'SAM'), B('dialogue', 'No.'),
  ];
}
const factsOf = (blocks: Block[]) => sceneFacts(blocks, scenes(blocks), paginate(blocks));

describe('the reader’s copy', () => {
  it('is one page that needs nothing else, with every printed line and none of the writer’s notes', () => {
    const s = newScript('Kettle', [...film().slice(0, 6), B('note', 'SECRET NOTE'), B('synopsis', 'private plan')]);
    const html = readersCopy(s);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/SECRET NOTE|private plan/);
    expect(html).not.toMatch(/<link|src=|href=|@import|url\(|https?:/);
    expect((html.match(/<p class="[a-z]+" data-id="/g) ?? []).length).toBe(6);
    for (const b of s.blocks.slice(0, 6)) expect(html).toContain(`data-id="${b.id}"`);
    expect(html).toContain(`<body data-id="${s.id}" data-title="Kettle" data-fmt="screenplay">`);
  });
  it('keeps the reader’s notes in two places on their device, and reads back the newer', () => {
    // A just-reloaded page is sometimes handed an empty localStorage; the tab's own storage is the second copy.
    const html = readersCopy(newScript('Kettle', film().slice(0, 6)));
    expect(html).toContain('localStorage.setItem(key, t)');
    expect(html).toContain('sessionStorage.setItem(key, t)');
    expect(html).toContain("read('localStorage'), b = read('sessionStorage')");
    // The page's script must still be valid JavaScript.
    const js = /<script>\n([\s\S]*?)\n<\/script>/.exec(html)![1];
    expect(() => new Function(js)).not.toThrow();
  });
  it('escapes everything: a title or a line with </script>, quotes or tags cannot break the page', () => {
    const nasty = '</script><script>alert("x")</script> \' " & <b>';
    const s = newScript(nasty, [B('scene', 'INT. A - DAY'), B('action', nasty), B('character', 'JO "THE <I>" O\'NEIL'), B('dialogue', `"); alert('x'); ("`)]);
    s.titlePage.author = nasty;
    s.id = 'id"><script>alert(1)</script>';
    const html = readersCopy(s);
    // One script on the page, the app's own, and it ends where it should.
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html.indexOf('<script>')).toBeGreaterThan(html.indexOf('</main>'));
    expect(html).not.toContain('& <b>');
    expect(html).not.toContain('alert("x")');
    expect(html).toContain('&lt;/script&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &#39; &quot; &amp; &lt;b&gt;');
    expect(html).toContain('data-id="id&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"');
    // The page's own script holds no word of the script.
    const js = html.slice(html.indexOf('<script>'), html.indexOf('</script>'));
    expect(js).not.toMatch(/alert|NEIL|INT\. A/);
  });
  it('shows each format’s counted headings, and OMITTED for an omitted scene', () => {
    const comic = [B('scene', ''), B('shot', ''), B('action', 'A lighthouse.'), B('character', 'caption'), B('dialogue', 'Dark for a year.')];
    expect(readerLines(comic, COMIC).map((l) => l.text)).toEqual(['PAGE ONE', 'Panel 1', 'A lighthouse.', 'CAPTION', 'Dark for a year.']);
    const cut = [B('scene', 'INT. A - DAY', { omitted: true }), B('action', 'Gone.'), B('scene', 'INT. B - DAY'), B('action', '*Here*.')];
    expect(readerLines(cut, SCREENPLAY).map((l) => l.text)).toEqual(['OMITTED', 'INT. B - DAY', 'Here.']);
    expect(readerLines([B('section', 'Act One'), B('scene', ''), B('action', 'A room.')], STAGE).map((l) => l.text)).toEqual(['ACT ONE', 'SCENE 1', '(A room.)']);
  });
});

describe('a reader’s notes coming back', () => {
  const file = (s: Script, notes: { blockId: string; line: string; note: string }[], reader = 'Ana') => JSON.stringify({ about: 'x', app: 'scriptwright', kind: 'reader-notes', v: 1, scriptId: s.id, title: s.title, reader, at: '2026-01-01T00:00:00Z', notes });
  const mk = (t: string) => B('note', t);
  it('knows its own file and nothing else', () => {
    const s = newScript('K', film());
    expect(parseReaderNotes(file(s, [{ blockId: 'a', line: 'x', note: ' hello ' }, { blockId: 'b', line: 'y', note: '   ' }]))).toEqual({ scriptId: s.id, title: 'K', reader: 'Ana', at: '2026-01-01T00:00:00Z', notes: [{ blockId: 'a', line: 'x', note: 'hello' }] });
    for (const bad of ['', 'INT. KITCHEN - DAY', '{"app":"scriptwright","kind":"backup"}', '{"app":"scriptwright","kind":"reader-notes","notes":[]}', '{broken', '[1]']) expect(parseReaderNotes(bad)).toBeNull();
    expect(parseReaderNotes(file(s, [], '   '))!.reader).toBe('A reader');
  });
  it('puts each note after its line, after the whole speech, with the reader’s name', () => {
    const blocks = film();
    const s = newScript('K', blocks);
    const f = parseReaderNotes(file(s, [{ blockId: blocks[1].id, line: 'A kettle.', note: 'Lovely.' }, { blockId: blocks[8].id, line: 'JO', note: 'Who is he talking to?' }, { blockId: blocks[1].id, line: 'A kettle.', note: 'Second thought.' }]))!;
    const r = addReaderNotes(blocks, f, SCREENPLAY, mk);
    expect(read(r.blocks).slice(0, 5)).toEqual(['scene|INT. KITCHEN - DAY', 'action|A kettle.', 'note|Ana: Lovely.', 'note|Ana: Second thought.', 'character|MAYA']);
    // The note on a name goes under the speech, never between the name and what is said.
    const at = r.blocks.findIndex((b) => b.text === 'Ana: Who is he talking to?');
    expect(read(r.blocks).slice(at - 3, at + 1)).toEqual(['character|JO', 'paren|(to himself)', 'dialogue|Typical.', 'note|Ana: Who is he talking to?']);
    expect([r.placed, r.byText, r.lost, r.whole]).toEqual([3, 0, 0, 0]);
    // Nothing is changed in place, and every line that was there is still there, in order.
    expect(r.blocks.filter((b) => b.type !== 'note')).toEqual(blocks);
    expect(notesSaid(f, r)).toBe('3 notes from Ana added. Undo takes them out.');
  });
  it('finds a line by its words when its id is gone, and gathers the rest at the end', () => {
    const blocks = film();
    const s = newScript('K', blocks);
    const f = parseReaderNotes(file(s, [
      { blockId: 'gone-1', line: 'EXT. STREET - NIGHT', note: 'Which street?' }, { blockId: 'gone-2', line: 'This line was cut entirely.', note: 'Loved this.' },
      { blockId: '', line: '', note: 'A fine read.' }, { blockId: 'gone-3', line: 'jo', note: 'First Jo.' }, { blockId: 'gone-4', line: 'JO', note: 'Second Jo.' },
    ]))!;
    const r = addReaderNotes(blocks, f, SCREENPLAY, mk);
    const out = read(r.blocks);
    expect(out[out.indexOf('scene|EXT. STREET - NIGHT') + 1]).toBe('note|Ana: Which street?');
    // Two notes on lines that read the same go to the first and the second such line.
    expect(out[out.indexOf('dialogue|Please.') + 1]).toBe('note|Ana: First Jo.');
    expect(out[out.indexOf('dialogue|Typical.') + 1]).toBe('note|Ana: Second Jo.');
    expect(out.slice(-2)).toEqual(['note|Ana, on a line that is no longer in the script (“This line was cut entirely.”): Loved this.', 'note|Ana, on the whole script: A fine read.']);
    expect([r.placed, r.byText, r.lost, r.whole]).toEqual([0, 3, 1, 1]);
    expect(notesSaid(f, r)).toBe('5 notes from Ana added, 3 found by their lines’ words, 1 at the end because its line is gone. Undo takes them out.');
    // The same file opened again adds nothing.
    const again = addReaderNotes(r.blocks, f, SCREENPLAY, mk);
    expect(again.blocks).toEqual(r.blocks);
    expect(again.already).toBe(5);
    expect(notesSaid(f, again)).toBe('Ana’s notes are already in the script.');
  });
  it('keeps a side-by-side pair whole', () => {
    const blocks = [B('scene', 'INT. A - DAY'), B('character', 'A', { dualGroup: 'g', dualSide: 'L' }), B('dialogue', 'One.', { dualGroup: 'g', dualSide: 'L' }), B('character', 'B', { dualGroup: 'g', dualSide: 'R' }), B('dialogue', 'Two.', { dualGroup: 'g', dualSide: 'R' }), B('action', 'End.')];
    const s = newScript('K', blocks);
    const r = addReaderNotes(blocks, parseReaderNotes(file(s, [{ blockId: blocks[1].id, line: 'A', note: 'Hm.' }]))!, SCREENPLAY, mk);
    expect(read(r.blocks)).toEqual(['scene|INT. A - DAY', 'character|A', 'dialogue|One.', 'character|B', 'dialogue|Two.', 'note|Ana: Hm.', 'action|End.']);
  });
});

describe('sides', () => {
  it('lists who speaks and finds their scenes', () => {
    const blocks = film(), rows = scenes(blocks);
    expect(speakers(rows)).toEqual([{ name: 'JO', scenes: 3 }, { name: 'MAYA', scenes: 2 }, { name: 'SAM', scenes: 2 }]);
    expect(scenesOf(rows, 'maya')).toEqual([rows[0].id, rows[2].id]);
    const pick = sidesPick(blocks, rows, new Set(scenesOf(rows, 'JO')), 'JO');
    expect(blocks.filter((b) => pick.mark.has(b.id)).map((b) => b.text)).toEqual(['JO', 'Please.', 'JO', '(to himself)', 'Typical.', 'JO (V.O.)', 'It never lasts.']);
    expect(blocks.filter((b) => pick.keep.has(b.id)).length).toBe(6 + 5 + 6);
    expect(sidesPick(blocks, rows, new Set([rows[3].id])).mark.size).toBe(0);
  });
  it('prints only the chosen scenes, on their true pages, and leaves the normal PDF as it was', async () => {
    const blocks: Block[] = [];
    for (let k = 1; k <= 24; k++) blocks.push(B('scene', `INT. ROOM ${k} - DAY`), B('action', `Room ${k} takes a while to describe, line after line after line. `.repeat(6).trim()), B('character', k % 8 === 0 ? 'NELL' : 'BOY'), B('dialogue', `Speech number ${k} is said here.`), B('action', `More of room ${k}. `.repeat(20).trim()));
    const s = newScript('Sides Test', blocks);
    const lay = paginate(blocks);
    expect(lay.pages.length).toBeGreaterThan(3);
    const rows = scenes(blocks);
    const pick = sidesPick(blocks, rows, new Set(scenesOf(rows, 'NELL')), 'NELL');
    const full = await makePdf(s, fonts, { titlePage: false });
    const sides = await makePdf(s, fonts, { titlePage: false, sides: { ...pick, label: 'SIDES: NELL - Sides Test' } });
    if (KEEP) writeFileSync(`${KEEP}/sides.pdf`, sides.bytes);
    expect(full.pages).toBe(lay.pages.length);
    expect(sides.pages).toBeLessThan(full.pages);
    const text = await pdfPages(sides.bytes);
    const all = text.flat().join('\n');
    for (const k of [8, 16, 24]) expect(all).toContain(`INT. ROOM ${k} - DAY`);
    for (const k of [1, 2, 4, 7, 9, 15, 17, 23]) { expect(all).not.toContain(`INT. ROOM ${k} - DAY`); expect(all).not.toContain(`Speech number ${k} is`); }
    expect(all).toContain('SIDES: NELL - Sides Test');
    // Each page of the sides carries the number it has in the whole script.
    const want = lay.pages.filter((p) => p.rows.some((r) => r.blockId && pick.keep.has(r.blockId))).map((p) => `${p.label}.`);
    expect(text.map((p) => p.find((l) => /^\d+\.$/.test(l.trim()))?.trim())).toEqual(want);
    // The highlight is drawn in the sides and nowhere in the normal PDF.
    const fill = '1 0.92 0.42 rg';
    expect(drawn(sides.bytes)).toContain(fill);
    expect(drawn(full.bytes)).not.toContain(fill);
    expect(drawn(full.bytes)).toContain(' Tf');
    expect((await pdfPages(full.bytes)).flat().join('\n')).not.toMatch(/SIDES|CONTINUED/);
  });
});

describe('the stripboard', () => {
  it('reads each scene’s strip from its heading and the printed pages', () => {
    const f = factsOf(film());
    expect(f.map((x) => `${x.n} ${x.ie} ${x.place} ${x.light} ${x.who.join('+')}`)).toEqual(['1 INT KITCHEN day MAYA+JO', '2 EXT STREET night JO', '3 INT KITCHEN night MAYA', '4 EXT HARBOUR day SAM', '5 EXT STREET day JO+SAM']);
    expect(f.every((x) => x.eighths >= 1 && x.page === '1')).toBe(true);
    expect(f.map(stripTone)).toEqual(['int-day', 'ext-night', 'int-night', 'ext-day', 'ext-day']);
    expect(stripTone({ ie: '', light: 'day' })).toBe('plain');
    expect([1, 8, 11, 16].map(eighthsText)).toEqual(['1/8', '1', '1 3/8', '2']);
    const long = [B('scene', 'INT./EXT. CAR - DUSK'), B('action', 'Driving. '.repeat(400))];
    expect(factsOf(long)[0]).toMatchObject({ ie: 'I/E', light: 'night' });
    expect(factsOf(long)[0].eighths).toBeGreaterThan(8);
    // An omitted scene is not shot: it has no strip.
    const cut = film(); cut[6] = { ...cut[6], omitted: true };
    expect(factsOf(cut).map((x) => x.n)).toEqual(['1', '3', '4', '5']);
  });
  it('keeps the writer’s order, drops scenes that are gone, and puts new ones at the end', () => {
    const blocks = film(), f = factsOf(blocks), [a, b, c, d, e] = f.map((x) => x.id);
    expect(boardOf(undefined, f).map((s) => s.id)).toEqual([a, b, c, d, e]);
    const sched = { strips: [{ id: c }, { id: a }, { id: 'D1', day: true as const }, { id: 'ghost' }, { id: b }, { id: a }], days: {}, rev: 1, updatedAt: '' };
    expect(boardOf(sched, f)).toEqual([{ id: c }, { id: a }, { id: 'D1', day: true }, { id: b }, { id: d }, { id: e }]);
    const g = dayGroups(boardOf(sched, f), f);
    expect(g.days.map((x) => [x.n, x.scenes.map((s) => s.n).join(), x.eighths])).toEqual([[1, '3,1', f[2].eighths + f[0].eighths]]);
    expect(g.loose.map((s) => s.n)).toEqual(['2', '4', '5']);
  });
  it('moves strips, ends and reopens days, and sorts only what is not in a day', () => {
    const f = factsOf(film()), [a, b, c, d, e] = f.map((x) => x.id);
    const s0 = boardOf(undefined, f);
    expect(moveStrip(s0, e, a).map((s) => s.id)).toEqual([e, a, b, c, d]);
    expect(moveStrip(s0, a, null).map((s) => s.id)).toEqual([b, c, d, e, a]);
    expect(moveStrip(s0, a, b)).toBe(s0);
    expect(moveStrip(s0, 'nope', a)).toBe(s0);
    expect(nudgeStrip(s0, b, -1).map((s) => s.id)).toEqual([b, a, c, d, e]);
    expect(nudgeStrip(s0, a, -1)).toBe(s0);
    expect(nudgeStrip(s0, e, 1)).toBe(s0);
    const withDay = addDay(s0, a, 'D1');
    expect(withDay.map((s) => (s.day ? '|' : f.find((x) => x.id === s.id)!.n)).join('')).toBe('1|2345');
    expect(addDay(s0, null, 'D9').at(-1)).toEqual({ id: 'D9', day: true });
    expect(dropDay(withDay, 'D1')).toEqual(s0);
    const names = (st: typeof s0) => st.map((s) => (s.day ? '|' : f.find((x) => x.id === s.id)!.n)).join('');
    expect(names(sortLoose(s0, f, 'place'))).toBe('13254');
    expect(names(sortLoose(s0, f, 'light'))).toBe('14532');
    expect(names(sortLoose(withDay, f, 'place'))).toBe('1|2534');
    expect(names(sortLoose(sortLoose(withDay, f, 'light'), f, 'script'))).toBe('1|2345');
    expect(c).toBeTruthy(); expect(d).toBeTruthy();
  });
  it('works out who starts, works, holds and finishes on which day', () => {
    const f = factsOf(film());
    // Day 1: scenes 1 and 3 (MAYA, JO). Day 2: scene 4 (SAM). Day 3: scenes 2 and 5 (JO, SAM).
    const strips = [{ id: f[0].id }, { id: f[2].id }, { id: 'D1', day: true as const }, { id: f[3].id }, { id: 'D2', day: true as const }, { id: f[1].id }, { id: f[4].id }, { id: 'D3', day: true as const }];
    const g = dayGroups(strips, f);
    expect(g.loose).toEqual([]);
    expect(dood(g.days)).toEqual([
      { name: 'JO', marks: ['S', 'H', 'F'], work: 2, hold: 1 },
      { name: 'MAYA', marks: ['SF', '', ''], work: 1, hold: 0 },
      { name: 'SAM', marks: ['', 'S', 'F'], work: 2, hold: 0 },
    ]);
    const text = doodText('Kettle', g.days, { D1: { date: 'Mon 3 May', call: '7:00', note: '' } });
    expect(text).toContain('KETTLE: DAY OUT OF DAYS');
    expect(text).toMatch(/Day {19}1 {3}2 {3}3 {4}Work Hold/);
    expect(text).toMatch(/JO {20}S {3}H {3}F {4}2 {4}1/);
    expect(text).toMatch(/MAYA {18}SF {2}\. {3}\. {4}1 {4}0/);
    expect(text).toContain('H = holds');
    expect(doodText('Kettle', [], {})).toContain('No shooting days yet');
  });
  it('makes a call sheet with the day’s scenes, cast, needs and places', () => {
    const blocks = film(), f = factsOf(blocks);
    const g = dayGroups([{ id: f[0].id }, { id: f[1].id }, { id: 'D1', day: true }], f);
    const card: PlaceCard = { address: '4 Mill Lane', contact: 'Ask for Dee\n555 0100', access: '', hours: '', notes: '', rev: 1, updatedAt: '' };
    const sheet = callSheet('Kettle', g.days[0], 3, { date: 'Mon 3 May', call: '7:00', note: 'Bring coats.\nIt will rain.' }, { scenes: { [f[0].id]: { items: [{ id: 'i', cat: 'props', name: 'Kettle' }, { id: 'j', cat: 'vehicles', name: 'Milk float' }], rev: 1, updatedAt: '' } }, places: { KITCHEN: card } });
    const text = sheet.join('\n');
    expect(sheet.slice(0, 7)).toEqual(['KETTLE: CALL SHEET', '', 'Day 1 of 3', 'Date: Mon 3 May', 'Call time: 7:00', 'Note: Bring coats.', '      It will rain.']);
    expect(text).toMatch(/1 {5}1\/8 {4}1 {5}INT\. KITCHEN - DAY\n {6}Cast: MAYA, JO\n {6}Props: Kettle\n {6}Vehicles: Milk float/);
    expect(text).toMatch(/CAST TODAY\n {2}MAYA {20}scene 1\n {2}JO {22}scenes 1, 2/);
    expect(text).toMatch(/PLACES\n {2}KITCHEN\n {4}Address: 4 Mill Lane\n {4}Contact: Ask for Dee; 555 0100\n {2}STREET$/);
    expect(callSheet('K', g.days[0], 1, undefined, { scenes: {} }).join('\n')).toContain('Date: (not set)');
  });
});

describe('location cards', () => {
  const card = (address: string): PlaceCard => ({ address, contact: '', access: '', hours: '', notes: '', rev: 1, updatedAt: 'T' });
  it('reads the places from the headings and says which cards have lost theirs', () => {
    const f = factsOf(film());
    const { rows, orphans } = placeRows(f, { KITCHEN: card('4 Mill Lane'), 'OLD MILL': card('Gone') });
    expect(rows.map((r) => `${r.place} ${r.scenes.map((s) => s.n).join()} in${r.int} out${r.ext} ${r.who.join('+')}`)).toEqual(['KITCHEN 1,3 in2 out0 MAYA+JO', 'STREET 2,5 in0 out2 JO+SAM', 'HARBOUR 4 in0 out1 SAM']);
    expect(rows[0].card?.address).toBe('4 Mill Lane');
    expect(orphans).toEqual(['OLD MILL']);
    const text = placeReport('Kettle', rows);
    expect(text).toMatch(/^KETTLE: LOCATIONS\n\nKITCHEN\n {2}2 scenes · 2\/8 page · inside 2, outside 0\n {2}Address: 4 Mill Lane\n {2}Who is there: MAYA, JO\n/);
    expect(placeReport('Kettle', rows, 'HARBOUR')).toMatch(/^KETTLE: HARBOUR\n\nHARBOUR\n/);
    expect(placeReport('Kettle', rows, 'HARBOUR')).not.toContain('KITCHEN');
  });
  it('renames a place in every heading and keeps INT., the time and everything else', () => {
    const blocks = [B('scene', 'int. kitchen - day'), B('action', 'The KITCHEN is cold.'), B('scene', 'EXT. STREET - NIGHT'), B('scene', 'INT./EXT. KITCHEN'), B('scene', 'KITCHEN - LATER')];
    const r = renamePlace(blocks, 'Kitchen', 'galley');
    expect(r.count).toBe(3);
    expect(r.blocks.map((b) => b.text)).toEqual(['int. GALLEY - day', 'The KITCHEN is cold.', 'EXT. STREET - NIGHT', 'INT./EXT. GALLEY', 'GALLEY - LATER']);
    expect(r.blocks[0]).not.toBe(blocks[0]);
    expect(r.blocks[0].id).toBe(blocks[0].id);
    expect(r.blocks[0].rev).toBe(2);
    expect(r.blocks[1]).toBe(blocks[1]);
    expect(renamePlace(blocks, 'CELLAR', 'ATTIC')).toEqual({ blocks, count: 0 });
  });
  it('moves a card to a new name, but never on top of a written one', () => {
    const cards = { KITCHEN: card('4 Mill Lane'), GALLEY: card(''), HARBOUR: card('Quay 2') };
    const moved = moveCard(cards, 'kitchen', 'Galley', 'NOW')!;
    expect(Object.keys(moved).sort()).toEqual(['GALLEY', 'HARBOUR']);
    expect(moved.GALLEY).toMatchObject({ address: '4 Mill Lane', rev: 2, updatedAt: 'NOW' });
    expect(moveCard(cards, 'KITCHEN', 'HARBOUR', 'NOW')).toBeNull();
    expect(moveCard(cards, 'NOWHERE', 'ATTIC', 'NOW')).toBe(cards);
    expect(cards.KITCHEN.address).toBe('4 Mill Lane');
  });
});

describe('header, footer and CONTINUED', () => {
  const v = { title: 'Kettle', date: '3 May 2026', page: '12A', draft: 'Second draft', revision: 'Blue' };
  it('fills the fields and cuts a line that is too long', () => {
    expect(fillLine('{title} - {Draft} - {date} - p.{page} {revision}', v, 60)).toBe('Kettle - Second draft - 3 May 2026 - p.12A Blue');
    expect(fillLine('  {revision}  ', { ...v, revision: '' }, 60)).toBe('');
    expect(fillLine('{nothing} {title}', v, 60)).toBe('{nothing} Kettle');
    expect(fillLine('A very long header indeed', v, 12)).toBe('A very lo...');
    expect(fillLine(undefined, v, 60)).toBe('');
  });
  const long = (): Block[] => {
    const blocks: Block[] = [B('scene', 'INT. ROOM ONE - DAY')];
    for (let k = 0; k < 30; k++) blocks.push(B('action', `Paragraph ${k} of the first scene, which goes on and on.`), B('character', 'JO'), B('dialogue', 'Still here.'));
    blocks.push(B('scene', 'INT. ROOM TWO - DAY'), B('action', 'Short.'), B('pageBreak', ''), B('scene', 'INT. ROOM THREE - DAY'), B('action', 'After a break the writer made.'));
    return blocks;
  };
  it('marks a page only where a scene really runs over it', () => {
    const blocks = long();
    const lay = paginate(blocks);
    expect(lay.pages.length).toBe(4);
    // Scene one runs over two page turns; scene three starts its own page, so nothing continues there.
    expect(continuedPages(lay, blocks)).toEqual([{ top: false, bottom: true }, { top: true, bottom: true }, { top: true, bottom: false }, { top: false, bottom: false }]);
    // An act line between two pages ends the scene: nothing is continued.
    const acts = [B('scene', 'INT. A - DAY'), B('action', 'One.'), B('pageBreak', ''), B('section', 'Act Two'), B('action', 'No heading yet.')];
    const al = paginate(acts);
    expect(al.pages.length).toBe(2);
    expect(continuedPages(al, acts)).toEqual([{ top: false, bottom: false }, { top: false, bottom: false }]);
    // The same break without the act line is the scene running on.
    const run = acts.filter((x) => x.type !== 'section');
    expect(continuedPages(paginate(run), run)).toEqual([{ top: false, bottom: true }, { top: true, bottom: false }]);
  });
  it('is off unless asked for, never changes the pages, and prints in the margins of the PDF', async () => {
    const blocks = long();
    const s = newScript('Kettle', blocks);
    s.titlePage.draft = 'Second draft';
    const lay = paginate(blocks);
    expect(pageMargins(s, lay, 'today')).toBeNull();
    expect(pageMargins({ ...s, print: {} }, lay, 'today')).toBeNull();
    const on: Script = { ...s, print: { contd: true, header: '{title} · {draft}', footer: 'Page {page} · {date}' } };
    const m = pageMargins(on, lay, '3 May 2026')!;
    expect(m[1]).toEqual({ header: 'Kettle · Second draft', footer: 'Page 2 · 3 May 2026', top: true, bottom: true });
    // A stage play has no CONTINUED, whatever the setting says; its header still prints.
    const play = paginate(blocks, { format: 'stage' });
    expect(pageMargins(on, play, 'd')!.every((p) => !p.top && !p.bottom && p.header)).toBe(true);
    // The same pages with and without.
    expect(JSON.stringify(paginate(on.blocks).pages)).toBe(JSON.stringify(lay.pages));
    const plain = await makePdf(s, fonts, { titlePage: false, date: '3 May 2026' });
    const marked = await makePdf(on, fonts, { titlePage: false, date: '3 May 2026' });
    if (KEEP) writeFileSync(`${KEEP}/margins.pdf`, marked.bytes);
    expect(marked.pages).toBe(plain.pages);
    const a = await pdfPages(plain.bytes), b = await pdfPages(marked.bytes);
    expect(a.flat().join('\n')).not.toMatch(/CONTINUED|Second draft|Page 2/);
    expect(b[0].join('\n')).toMatch(/\(CONTINUED\)/);
    expect(b[0].join('\n')).not.toMatch(/CONTINUED:/);
    expect(b[1].join('\n')).toMatch(/Kettle . Second draft[\s\S]*CONTINUED:[\s\S]*\(CONTINUED\)[\s\S]*Page 2 . 3 May 2026/);
    expect(b[3].join('\n')).not.toMatch(/CONTINUED/);
    // Every line of the script is where it was: taking the margin lines away leaves the plain PDF's words.
    const strip = (p: string[]) => p.filter((l) => !/CONTINUED|Second draft|^Page \d/.test(l.trim()));
    expect(b.map(strip)).toEqual(a);
  });
});

describe('the pitch page', () => {
  const s = () => { const x = newScript('Kettle', film()); x.titlePage.author = 'A. Writer'; return x; };
  it('lays out only what is written, with the treatment when asked', () => {
    const x: Script = { ...s(), pitch: { logline: 'A kettle goes cold.', genre: 'Drama', tone: '', synopsis: 'It begins.\n\nIt ends.', treatment: 'At length.', rev: 1, updatedAt: '' } };
    expect(pitchPage(x).parts.map((p) => p.label)).toEqual(['Logline', 'Genre', 'Synopsis']);
    expect(pitchPage(x, true).parts.map((p) => p.label)).toEqual(['Logline', 'Genre', 'Synopsis', 'Treatment']);
    expect(pitchPage(x).by).toEqual(['Written by', 'A. Writer']);
    expect(pitchText(pitchPage(x))).toBe('KETTLE\nWritten by A. Writer\n\nLOGLINE\nA kettle goes cold.\n\nGENRE\nDrama\n\nSYNOPSIS\nIt begins.\n\nIt ends.\n');
    expect(pitchPage(s()).parts).toEqual([]);
  });
  it('fits one page, in smaller type if it must, and says how many pages it took', async () => {
    const base = s();
    const short: Script = { ...base, pitch: { logline: 'A kettle goes cold.', genre: 'Drama', tone: 'Quiet, wry.', synopsis: 'A woman waits. '.repeat(40), treatment: 'Long. '.repeat(2000), rev: 1, updatedAt: '' } };
    const one = await pitchPdf(pitchPage(short), fonts, 'letter');
    if (KEEP) writeFileSync(`${KEEP}/pitch.pdf`, one.bytes);
    expect(one.pages).toBe(1);
    const text = (await pdfPages(one.bytes))[0].join('\n');
    expect(text).toMatch(/KETTLE[\s\S]*Written by[\s\S]*A\. Writer[\s\S]*LOGLINE[\s\S]*A kettle goes cold\.[\s\S]*GENRE[\s\S]*TONE[\s\S]*SYNOPSIS/);
    // About 600 words of synopsis is too much for 12 pt but fits in 10 pt.
    const mid: Script = { ...short, pitch: { ...short.pitch!, synopsis: 'A woman waits by a cold kettle. '.repeat(60) } };
    const small = await pitchPdf(pitchPage(mid), fonts, 'letter');
    expect(small.pages).toBe(1);
    expect(drawn(small.bytes)).toMatch(/ 10 Tf/);
    expect(drawn(one.bytes)).toMatch(/ 12 Tf/);
    expect((await pitchPdf(pitchPage(short, true), fonts, 'letter')).pages).toBeGreaterThan(1);
  });
});

describe('research', () => {
  it('makes a typed address whole and refuses what is not a web page', () => {
    expect(tidyUrl(' example.org/a b')).toBeNull();
    expect(tidyUrl('example.org/an-article')).toBe('https://example.org/an-article');
    expect(tidyUrl('http://example.org')).toBe('http://example.org/');
    for (const bad of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'intent://x', 'justaword', 'mailto:a@b.co']) expect(tidyUrl(bad)).toBeNull();
    const one = addLink(undefined, 'example.org', '  The  lamp ', 'a');
    expect(one).toEqual([{ id: 'a', url: 'https://example.org/', title: 'The lamp' }]);
    expect(addLink(one, 'https://example.org/', '', 'b')).toBe(one);
    expect(addLink(one, 'nope', '', 'b')).toBe(one);
  });
  it('scales a picture down to 1280 on its longest side, never up', () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1280, h: 960 });
    expect(fitSize(3000, 4000)).toEqual({ w: 960, h: 1280 });
    expect(fitSize(640, 480)).toEqual({ w: 640, h: 480 });
    expect(fitSize(0, 10)).toEqual({ w: 0, h: 0 });
  });
  it('trusts a picture from a file only as far as its shape goes', () => {
    expect(tidyPicture({ id: 'p', scriptId: 's', sceneId: 'c', w: 2, h: 1, data: 'data:image/jpeg;base64,AAAA', at: 'T' })).toEqual({ id: 'p', scriptId: 's', sceneId: 'c', w: 2, h: 1, data: 'data:image/jpeg;base64,AAAA', at: 'T' });
    for (const bad of [null, {}, { id: 'p', data: 'javascript:alert(1)' }, { id: 'p', data: 'data:text/html;base64,AAAA' }, { id: '', data: 'data:image/jpeg;base64,AAAA' }, { id: 'p', data: 'data:image/svg+xml;base64,AAAA' }]) expect(tidyPicture(bad)).toBeNull();
  });
});

describe('pictures on the device and in a backup', () => {
  beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });
  const pic = (id: string, scriptId: string) => ({ id, scriptId, sceneId: 'sc', w: 2, h: 1, data: 'data:image/jpeg;base64,AAAA', at: 'T' });
  it('stores pictures, and deleting a script deletes its pictures and no others', async () => {
    const a = newScript('A'), b = newScript('B');
    await saveScript(a); await saveScript(b);
    await putPicture(pic('p1', a.id)); await putPicture(pic('p2', a.id)); await putPicture(pic('p3', b.id));
    expect([...(await getPictures(['p1', 'p3', 'nope'])).keys()]).toEqual(['p1', 'p3']);
    await deletePicture('p2');
    await deleteScript(a.id);
    expect((await listPictures()).map((p) => p.id)).toEqual(['p3']);
  });
  it('opens a database made by the build before, keeping what was in it', async () => {
    // Version 1, as it was laid out before pictures.
    await new Promise<void>((done, fail) => {
      const r = indexedDB.open('scriptwright_v1', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('scripts', { keyPath: 'id' }); d.createObjectStore('meta', { keyPath: 'id' });
        d.createObjectStore('versions', { keyPath: 'key' }).createIndex('byScript', 'id'); d.createObjectStore('settings', { keyPath: 'key' });
        for (const s of ['shows', 'snapshots', 'scratch', 'sketches', 'syncState', 'conflicts', 'outbox']) d.createObjectStore(s, { keyPath: 'id' });
      };
      r.onsuccess = () => { const tx = r.result.transaction('scripts', 'readwrite'); tx.objectStore('scripts').put({ ...newScript('Old one'), id: 'old' }); tx.oncomplete = () => { r.result.close(); done(); }; };
      r.onerror = () => fail(r.error);
    });
    expect((await loadScript('old'))?.title).toBe('Old one');
    await putPicture(pic('p1', 'old'));
    expect((await listPictures()).length).toBe(1);
  });
  it('carries pictures in a backup file, locked or not, and leaves a backup without pictures as it was', async () => {
    const lib = { ...emptyLibrary(), scripts: [newScript('A')] };
    const plain = await makeBackup(lib, 'Phone', 'T0');
    expect(plain).not.toContain('pictures');
    expect((await readBackup(plain)).pictures).toEqual([]);
    const withPics = await makeBackup(lib, 'Phone', 'T0', undefined, [pic('p1', lib.scripts[0].id)]);
    expect((await readBackup(withPics)).pictures).toEqual([pic('p1', lib.scripts[0].id)]);
    const locked = await makeBackup(lib, 'Phone', 'T0', 'pw', [pic('p1', 'x'), { id: 'bad', data: 'nope' } as never]);
    expect(locked).not.toContain('AAAA');
    expect((await readBackup(locked, 'pw')).pictures.map((p) => p.id)).toEqual(['p1']);
  });
});

describe('old saves and the merge', () => {
  it('opens a script from before any of this exactly as it was, and repairs what is new', () => {
    const old = newScript('Old', film());
    expect(tidyScript(JSON.parse(JSON.stringify(old)))).toEqual(old);
    for (const k of ['schedule', 'places', 'print', 'pitch'] as const) expect(k in tidyScript(JSON.parse(JSON.stringify(old)))).toBe(false);
    const [h1, h2] = old.blocks.filter((b) => b.type === 'scene').map((b) => b.id);
    const raw = {
      ...old,
      schedule: { strips: [{ id: h2 }, { id: 'D1', day: true }, { id: 'ghost' }, { id: h2 }, { id: 'D1', day: true }, 7, { id: h1 }], days: { D1: { date: 'Mon', call: 7 }, D9: { date: 'x' } }, rev: 3 },
      places: { ' kitchen ': { address: '4 Mill Lane', rev: 2 }, '': { address: 'x' }, BAD: 4 },
      print: { contd: 'yes', header: '  ', footer: 'p.{page}' },
      pitch: { logline: 'One line.', genre: 5 },
      scenes: { [h1]: { rev: 1, updatedAt: 'T', links: [{ url: ' https://example.org/ ', title: 'A' }, { url: '' }, 3], pics: [{ id: 'p1', name: 'lamp' }, { name: 'no id' }] } },
    };
    const s = tidyScript(JSON.parse(JSON.stringify(raw)));
    expect(s.schedule!.strips).toEqual([{ id: h2 }, { id: 'D1', day: true }, { id: h1 }]);
    expect(s.schedule!.days).toEqual({ D1: { date: 'Mon', call: '', note: '' } });
    expect(s.schedule!.rev).toBe(3);
    expect(s.places).toEqual({ KITCHEN: { address: '4 Mill Lane', contact: '', access: '', hours: '', notes: '', rev: 2, updatedAt: s.places!.KITCHEN.updatedAt } });
    expect(s.print).toEqual({ footer: 'p.{page}' });
    expect(s.pitch).toMatchObject({ logline: 'One line.', genre: '', synopsis: '' });
    expect(s.scenes[h1].links).toEqual([{ id: s.scenes[h1].links![0].id, url: 'https://example.org/', title: 'A' }]);
    expect(s.scenes[h1].pics).toEqual([{ id: 'p1', name: 'lamp' }]);
    // Safe to run twice.
    expect(tidyScript(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect('print' in tidyScript({ ...old, print: { header: ' ' } })).toBe(false);
    expect('pitch' in tidyScript({ ...old, pitch: { logline: '' } })).toBe(false);
  });

  const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z', NOW = '2026-01-05T08:30:00.000Z';
  const ctx = { at: NOW, mine: 'Phone', theirs: 'PC' }, flip = { at: NOW, mine: 'PC', theirs: 'Phone' };
  const base = (): Script => ({ v: 2, id: 'S', title: 'Test', titlePage: { title: 'Test', credit: '', author: '', source: '', draft: '', contact: '' }, blocks: [{ id: 'h', type: 'scene', text: 'INT. A - DAY', rev: 1, updatedAt: T0, deviceId: 'base' }], scenes: {}, paper: 'letter', beats: [], revisions: newRevisions(), pins: [], voices: {}, plots: [], cast: {}, bookmarks: [], rev: 1, createdAt: T0, updatedAt: T0 });
  const later = (s: Script, at: string, more: Partial<Script>): Script => ({ ...s, ...more, rev: s.rev + 1, updatedAt: at });
  const pitch = (logline: string, at: string) => ({ logline, genre: '', tone: '', synopsis: '', treatment: '', rev: 2, updatedAt: at });
  const place = (address: string, at: string, rev = 2): PlaceCard => ({ address, contact: '', access: '', hours: '', notes: '', rev, updatedAt: at });
  const sched = (ids: string[], at: string) => ({ strips: ids.map((id) => (id.startsWith('D') ? { id, day: true as const } : { id })), days: {}, rev: 2, updatedAt: at });

  it('takes the pitch, the schedule and the margins from the one side that changed them, whichever side that is', () => {
    const z = base();
    const a = later(z, T1, { pitch: pitch('A kettle goes cold.', T1), print: { contd: true } });
    const b = later(z, T2, { schedule: sched(['h', 'D1'], T2), title: 'Renamed' });
    for (const [mine, theirs, c] of [[a, b, ctx], [b, a, flip]] as const) {
      const r = mergeScript(z, mine, theirs, c);
      expect(r.kept).toEqual([]);
      expect(r.script.pitch?.logline).toBe('A kettle goes cold.');
      expect(r.script.print).toEqual({ contd: true });
      expect(r.script.schedule?.strips).toEqual([{ id: 'h' }, { id: 'D1', day: true }]);
      expect(r.script.title).toBe('Renamed');
    }
    // Taking one away on one side while the other left it alone takes it away.
    const had = later(z, T1, { pitch: pitch('Old.', T1), print: { header: 'x' } });
    const cleared: Script = later(had, T2, {}); delete cleared.pitch; delete cleared.print;
    for (const [mine, theirs, c] of [[had, cleared, ctx], [cleared, had, flip]] as const) {
      const r = mergeScript(had, mine, theirs, c).script;
      expect('pitch' in r).toBe(false); expect('print' in r).toBe(false);
    }
  });
  it('when both sides changed one of them, the newer stands and the other is kept, both ways round', () => {
    const z = later(base(), T0, { pitch: pitch('First.', T0) });
    const a = later(z, T1, { pitch: pitch('From the phone.', T1), schedule: sched(['h'], T1), print: { footer: 'phone' } });
    const b = later(z, T2, { pitch: pitch('From the PC.', T2), schedule: sched(['h', 'D1'], T2), print: { footer: 'pc' } });
    for (const [mine, theirs, c, loser] of [[a, b, ctx, 'Phone'], [b, a, flip, 'Phone']] as const) {
      const r = mergeScript(z, mine, theirs, c);
      expect(r.script.pitch?.logline).toBe('From the PC.');
      expect(r.script.schedule?.strips.length).toBe(2);
      expect(r.script.print).toEqual({ footer: 'pc' });
      expect(r.kept).toHaveLength(1);
      expect(r.kept[0]).toMatchObject({ kind: 'details', device: loser, text: 'schedule, print, pitch' });
      const v = r.kept[0].value as Record<string, { logline?: string; footer?: string }>;
      expect(v.pitch.logline).toBe('From the phone.');
      expect(v.print.footer).toBe('phone');
      expect(v.schedule).toEqual(sched(['h'], T1));
    }
  });
  it('merges location cards one by one: different places both stay, the same place keeps the newer and the other card', () => {
    const z = later(base(), T0, { places: { MILL: place('Old mill', T0, 1), QUAY: place('Quay 1', T0, 1) } });
    const a = later(z, T1, { places: { MILL: place('Mill Lane 4', T1), QUAY: place('Quay 1', T0, 1), KITCHEN: place('Phone kitchen', T1) } });
    const b = later(z, T2, { places: { MILL: place('Mill Road 9', T2), HARBOUR: place('PC harbour', T2) } });
    for (const [mine, theirs, c] of [[a, b, ctx], [b, a, flip]] as const) {
      const r = mergeScript(z, mine, theirs, c);
      expect(Object.keys(r.script.places!).sort()).toEqual(['HARBOUR', 'KITCHEN', 'MILL']);
      expect(r.script.places!.MILL.address).toBe('Mill Road 9');
      expect(r.kept).toHaveLength(1);
      expect(r.kept[0]).toMatchObject({ kind: 'details', thingId: 'place-MILL', device: 'Phone', text: 'Mill Lane 4' });
      expect((r.kept[0].value as { places: Record<string, PlaceCard> }).places.MILL.address).toBe('Mill Lane 4');
    }
    // A card deleted on one side and written on the other stays (the edit wins); with no cards at all the field is left out.
    const del = later(z, T2, { places: { QUAY: place('Quay 1', T0, 1) } });
    const edit = later(z, T1, { places: { MILL: place('Mill, edited', T1), QUAY: place('Quay 1', T0, 1) } });
    for (const [mine, theirs, c] of [[del, edit, ctx], [edit, del, flip]] as const) expect(mergeScript(z, mine, theirs, c).script.places!.MILL.address).toBe('Mill, edited');
    const none: Script = later(z, T2, {}); delete none.places;
    for (const [mine, theirs, c] of [[z, none, ctx], [none, z, flip]] as const) expect('places' in mergeScript(z, mine, theirs, c).script).toBe(false);
  });
  it('merges research on a scene with its card: one side’s links come through, a clash keeps the other card', () => {
    const z = later(base(), T0, { scenes: { h: { synopsis: 'A room.', rev: 1, updatedAt: T0 } } });
    const a = later(z, T1, { scenes: { h: { synopsis: 'A room.', links: [{ id: 'l1', url: 'https://example.org/', title: 'A' }], rev: 2, updatedAt: T1 } } });
    for (const [mine, theirs, c] of [[a, z, ctx], [z, a, flip]] as const) expect(mergeScript(z, mine, theirs, c).script.scenes.h.links).toEqual([{ id: 'l1', url: 'https://example.org/', title: 'A' }]);
    const b = later(z, T2, { scenes: { h: { synopsis: 'A room.', pics: [{ id: 'p1', name: 'lamp' }], rev: 2, updatedAt: T2 } } });
    for (const [mine, theirs, c] of [[a, b, ctx], [b, a, flip]] as const) {
      const r = mergeScript(z, mine, theirs, c);
      expect(r.script.scenes.h.pics).toEqual([{ id: 'p1', name: 'lamp' }]);
      expect(r.kept).toHaveLength(1);
      expect(r.kept[0]).toMatchObject({ kind: 'card', thingId: 'h', device: 'Phone' });
      expect((r.kept[0].value as { links: unknown[] }).links).toHaveLength(1);
    }
  });
});
