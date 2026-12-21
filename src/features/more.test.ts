import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { cardsPdf, linesPdf } from '../formats/planpdf';
import { makePdf, wrapText } from '../formats/pdf';
import { makeBlock as B, newScript } from '../model/ast';
import { scenes } from '../model/rules';
import { tidyScript } from '../model/tidy';
import { paginate } from '../pagination/paginate';
import type { Sketch } from '../spen/ink';
import { MAX_SNAPSHOTS, closeDb, deleteScript, getSyncState, listSnapshots, putSnapshot, putSyncState, saveScript } from '../store/db';
import { mergeLibrary } from '../sync/merge';
import { MAX_PROBLEMS, diaryText, note, tidyStack } from './diary';
import type { Problem } from './diary';
import { findAll, renameCharacter, replace } from './find';
import { beatCards, outlineLines, report, reportText, sceneCards } from './reports';
import { addWords, backupDue, dayOf, lastDays, streak, wordCount } from './stats';

const font = (n: string) => new Uint8Array(readFileSync(new URL(`../../public/fonts/CourierPrime-${n}.ttf`, import.meta.url)));
const fonts = { regular: font('Regular'), bold: font('Bold'), italic: font('Italic'), boldItalic: font('BoldItalic') };
function content(bytes: Uint8Array): string {
  const s = Buffer.from(bytes).toString('latin1');
  let out = '';
  for (const m of s.matchAll(/\/Filter \/FlateDecode[\s\S]*?stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { const t = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); if (/\bBT\n|\nre\n|\nf\n|\nS\n/.test(t)) out += t + '\n'; } catch { /* a font file */ }
  }
  return out;
}

const script = () => [
  B('scene', 'INT. KITCHEN - DAY'), B('action', 'Maya fills the kettle. MAYA’S PHONE rings.'), B('character', 'MAYA (V.O.)'), B('dialogue', 'Not now, Jo. The party can wait.'),
  B('character', 'JO'), B('paren', 'to Maya'), B('dialogue', 'It is art, Maya.'),
  B('scene', 'EXT. STREET - NIGHT'), B('action', 'Rain.'), B('character', 'MAYA'), B('dialogue', 'Fine.'), B('note', 'maya should be angrier'),
];

describe('find and replace', () => {
  const all = { matchCase: false, wholeWord: false };
  it('finds every place, in order, with or without capitals', () => {
    const blocks = script();
    expect(findAll(blocks, 'maya', all).length).toBe(7);
    expect(findAll(blocks, 'Maya', { matchCase: true, wholeWord: false }).length).toBe(3);
    expect(findAll(blocks, '', all)).toEqual([]);
    const m = findAll(blocks, 'kettle', all)[0];
    expect(blocks[m.i].text.slice(m.at, m.at + m.len)).toBe('kettle');
  });
  it('whole words leave longer words alone', () => {
    const blocks = script();
    expect(findAll(blocks, 'art', all).length).toBe(2);
    expect(findAll(blocks, 'art', { matchCase: false, wholeWord: true }).length).toBe(1);
  });
  it('replaces all, or one, and never changes a block in place', () => {
    const blocks = script();
    const r = replace(blocks, 'kettle', 'pot', all);
    expect(r.count).toBe(1);
    expect(r.blocks[1].text).toBe('Maya fills the pot. MAYA’S PHONE rings.');
    expect(blocks[1].text).toContain('kettle');
    expect(r.blocks[1].rev).toBe(blocks[1].rev + 1);
    expect(r.blocks[0]).toBe(blocks[0]);
    const hits = findAll(blocks, 'maya', all);
    const one = replace(blocks, 'maya', 'Ana', all, hits[1]);
    expect(one.count).toBe(1);
    expect(one.blocks[1].text).toBe('Maya fills the kettle. Ana’S PHONE rings.');
    expect(replace(blocks, 'zebra', 'x', all).blocks).toBe(blocks);
  });
  it('treats what is typed as words, not as a pattern', () => {
    const blocks = [B('action', 'Cost: $5 (five). a.b')];
    expect(findAll(blocks, '$5 (five).', all).length).toBe(1);
    expect(findAll(blocks, 'a.b', all).length).toBe(1);
    expect(replace(blocks, '(five)', '$&', all).blocks[0].text).toBe('Cost: $5 $&. a.b');
  });
  it('renames a character in cues and mentions, keeping (V.O.) and the capitals', () => {
    const r = renameCharacter(script(), 'maya', 'Ana Li');
    expect(r.blocks[2].text).toBe('ANA LI (V.O.)');
    expect(r.blocks[1].text).toBe('Ana Li fills the kettle. ANA LI’S PHONE rings.');
    expect(r.blocks[5].text).toBe('to Ana Li');
    expect(r.blocks[6].text).toBe('It is art, Ana Li.');
    expect(r.blocks[9].text).toBe('ANA LI');
    expect(r.blocks[4].text).toBe('JO');
    expect(report(r.blocks, null).characters.map((c) => c.name).sort()).toEqual(['ANA LI', 'JO']);
    expect(renameCharacter(script(), 'JO', 'jo').count).toBe(0);
  });
  it('does not rename someone whose name only starts the same', () => {
    const blocks = [B('scene', 'INT. A - DAY'), B('character', 'JO'), B('dialogue', 'Hi.'), B('character', 'JOAN'), B('dialogue', 'Jo, meet Joan.')];
    const r = renameCharacter(blocks, 'JO', 'SAM');
    expect(r.blocks.map((b) => b.text)).toEqual(['INT. A - DAY', 'SAM', 'Hi.', 'JOAN', 'Sam, meet Joan.']);
  });
});

describe('writing goals', () => {
  it('counts the words a reader sees', () => {
    expect(wordCount(script())).toBe(wordCount(script().filter((b) => b.type !== 'note')));
    expect(wordCount([B('action', '  two   words ')])).toBe(2);
  });
  it('adds to a day and keeps 400 days at most', () => {
    let d = addWords({}, '2026-12-21', 120);
    d = addWords(d, '2026-12-21', -20);
    expect(d).toEqual({ '2026-12-21': 100 });
    expect(addWords(d, '2026-12-21', 0)).toBe(d);
    let many = {};
    for (let k = 0; k < 420; k++) many = addWords(many, dayOf(new Date(2025, 0, 1 + k)), 1);
    expect(Object.keys(many).length).toBe(400);
    expect(many).not.toHaveProperty('2025-01-01');
  });
  it('counts a streak that ends today, or yesterday while today is still short', () => {
    const d = { '2026-12-18': 600, '2026-12-19': 500, '2026-12-20': 700, '2026-12-21': 100 };
    expect(streak(d, '2026-12-21', 500)).toBe(3);
    expect(streak({ ...d, '2026-12-21': 500 }, '2026-12-21', 500)).toBe(4);
    expect(streak(d, '2026-12-21', 0)).toBe(4);
    expect(streak(d, '2026-12-23', 500)).toBe(0);
    expect(streak({ '2026-03-01': 10, '2026-02-28': 10 }, '2026-03-01', 0)).toBe(2);
    expect(lastDays(d, '2026-12-21', 3)).toEqual([{ day: '2026-12-19', words: 500 }, { day: '2026-12-20', words: 700 }, { day: '2026-12-21', words: 100 }]);
  });
  it('reminds about a backup after two weeks with nothing leaving the device, once a week', () => {
    const DAY = 86400000, t0 = Date.parse('2026-12-01T00:00:00Z');
    const base = { lastBackup: null, lastSync: null, since: '2026-12-01T00:00:00Z', backupAsked: null };
    expect(backupDue(base, t0 + 13 * DAY)).toBeNull();
    expect(backupDue(base, t0 + 15 * DAY)).toBe(15);
    expect(backupDue({ ...base, lastSync: '2026-12-10T00:00:00Z' }, t0 + 15 * DAY)).toBeNull();
    expect(backupDue({ ...base, lastBackup: '2026-12-10T00:00:00Z' }, t0 + 15 * DAY)).toBeNull();
    expect(backupDue({ ...base, backupAsked: '2026-12-15T00:00:00Z' }, t0 + 16 * DAY)).toBeNull();
    expect(backupDue({ ...base, backupAsked: '2026-12-15T00:00:00Z' }, t0 + 22 * DAY)).toBe(22);
    expect(backupDue({ ...base, since: null }, t0 + 99 * DAY)).toBeNull();
  });
});

describe('reports', () => {
  it('counts speeches, words, scenes and places', () => {
    const blocks = script();
    const r = report(blocks, paginate(blocks));
    expect(r.characters.map((c) => [c.name, c.speeches, c.words, c.scenes, c.first])).toEqual([['MAYA', 2, 8, 2, '1'], ['JO', 1, 4, 1, '1']]);
    expect(r.places.map((p) => [p.place, p.scenes, p.int, p.ext])).toEqual([['KITCHEN', 1, 1, 0], ['STREET', 1, 0, 1]]);
    expect(r.sceneList.map((s) => [s.n, s.head, s.page])).toEqual([['1', 'INT. KITCHEN - DAY', '1'], ['2', 'EXT. STREET - NIGHT', '1']]);
    expect(r.totals).toMatchObject({ pages: 1, scenes: 2, dialogue: 12 });
    const text = reportText('Kettle', r);
    expect(text).toMatch(/^KETTLE\n/);
    expect(text).toMatch(/MAYA\s+2\s+8\s+2\s+1/);
    expect(text).toMatch(/KITCHEN\s+1\s+1\s+0/);
  });
  it('lays the plan out for printing', () => {
    const blocks = [B('section', 'Act One'), ...script()];
    const s = newScript('Kettle', blocks);
    s.beats = [{ id: 'b1', title: 'The call', text: 'Jo rings.', rev: 1, updatedAt: '' }];
    s.plots = [{ id: 'p1', name: 'A story', color: '#C2664A', rev: 1, updatedAt: '' }];
    s.scenes[blocks[1].id] = { synopsis: 'Maya ignores Jo.', beatId: 'b1', status: 'draft', plots: ['p1'], color: '#7C9A82', rev: 1, updatedAt: '' };
    const lay = paginate(blocks);
    const cards = sceneCards(blocks, lay, s);
    expect(cards[0]).toMatchObject({ no: '1', head: 'INT. KITCHEN - DAY', text: 'Maya ignores Jo.', color: '#7C9A82' });
    expect(cards[0].foot).toMatch(/^p\.1 · .* · The call · Draft · A story$/);
    expect(cards[1].text).toBe('Rain.');
    expect(beatCards(blocks, s)).toEqual([{ no: '1', head: 'The call', text: 'Jo rings.', foot: 'Scenes 1', color: undefined }]);
    const lines = outlineLines(blocks, lay, s);
    expect(lines[0]).toBe('ACT ONE');
    expect(lines.find((l) => l.startsWith('1 '))).toMatch(/^1 {5}INT\. KITCHEN - DAY {3}p\.1, /);
    expect(lines).toContain('      Maya ignores Jo.');
  });
  it('makes the card and list PDFs', async () => {
    const cards = Array.from({ length: 11 }, (_, k) => ({ no: String(k + 1), head: `INT. ROOM ${k + 1} - DAY`, text: 'What happens here, told in a line or two. '.repeat(k % 3 + 1), foot: 'p.1 · 2/8', color: k % 2 ? '#7C9A82' : undefined }));
    const a = await PDFDocument.load(await cardsPdf('Kettle: scene cards', cards, fonts, 'letter'));
    expect(a.getPageCount()).toBe(2);
    const bytes = await linesPdf('Kettle: outline', Array.from({ length: 130 }, (_, k) => `${k + 1}     INT. ROOM - DAY`), fonts, 'a4');
    const b = await PDFDocument.load(bytes);
    expect(b.getPageCount()).toBe(3);
    expect(Math.round(b.getPage(0).getSize().width)).toBe(595);
    expect(wrapText('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('abcdefghijkl', 5)).toEqual(['abcde', 'fghij', 'kl']);
  });
});

describe('the PDF: emphasis, ink and shot lists', () => {
  const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
  it('prints bold, italic, bold italic and underline, and leaves a plain script without the slanted fonts', async () => {
    const plain = await makePdf(newScript('P', [B('scene', 'INT. A - DAY'), B('action', 'Plain words.')]), fonts, { titlePage: false });
    const marked = await makePdf(newScript('M', [B('scene', 'INT. A - DAY'), B('action', 'A *slanted* word, a **heavy** one, ***both*** and _under two_.')]), fonts, { titlePage: false });
    const raw = (r: { bytes: Uint8Array }) => Buffer.from(r.bytes).toString('latin1');
    expect(count(raw(plain), /\/FontFile2/g)).toBe(2);
    expect(count(raw(marked), /\/FontFile2/g)).toBe(4);
    expect(raw(marked)).toMatch(/CourierPrime-BoldItalic/);
    // The line is cut where the style changes, and the underline is a drawn stroke.
    const a = content(plain.bytes), b = content(marked.bytes);
    expect(count(b, /\bTj\b/g)).toBeGreaterThan(count(a, /\bTj\b/g) + 5);
    expect(count(b, /^S$/gm)).toBe(count(a, /^S$/gm) + 1);
    expect(marked.pages).toBe(1);
  });
  it('draws margin ink and the shot lists only when asked', async () => {
    const blocks = [B('scene', 'INT. A - DAY'), B('action', 'A line with a drawing beside it.')];
    const s = newScript('Ink', blocks);
    const sk: Sketch = { id: 'sk1', w: 300, h: 200, strokes: [{ color: 'ink', size: 4, pts: [10, 10, 0.5, 120, 80, 0.7, 250, 150, 0.4] }], rev: 1, updatedAt: '', createdAt: '' } as Sketch;
    s.pins = [{ id: 'pin1', blockId: blocks[1].id, sketchId: 'sk1', rev: 1, updatedAt: '' }];
    s.scenes[blocks[0].id] = { shots: [{ id: 's1', framing: 'Wide', movement: 'Push in', lens: '35mm', note: 'Hold on the kettle until it screams.', sketchId: 'sk1' }, { id: 's2', framing: 'Close', movement: '', lens: '', note: '' }], rev: 1, updatedAt: '' };
    const sketches = new Map([['sk1', sk]]);
    const none = await makePdf(s, fonts, { titlePage: false }, undefined, sketches);
    const ink = await makePdf(s, fonts, { titlePage: false, ink: true }, undefined, sketches);
    const both = await makePdf(s, fonts, { titlePage: false, ink: true, shots: true }, undefined, sketches);
    expect(none.pages).toBe(1);
    expect(ink.pages).toBe(1);
    expect(both.pages).toBe(2);
    expect(both.scriptPages).toBe(1);
    const fills = (r: { bytes: Uint8Array }) => count(content(r.bytes), /^f$/gm);
    expect(fills(ink)).toBe(fills(none) + 1);
    expect(fills(both)).toBe(fills(none) + 2);
    // Asked for, but the drawings were not handed over: the PDF is still made.
    expect((await makePdf(s, fonts, { titlePage: false, ink: true, shots: true })).pages).toBe(2);
  });
});

describe('scene numbers after a lettered one', () => {
  it('gives the scene after 12A the number 12B', () => {
    const blocks = [B('scene', 'A', { sceneNumber: '12' }), B('scene', 'B', { sceneNumber: '12A' }), B('scene', 'NEW'), B('scene', 'NEW'), B('scene', 'C', { sceneNumber: '13' })];
    expect(scenes(blocks).map((s) => s.n)).toEqual(['12', '12A', '12B', '12C', '13']);
  });
  it('never repeats a number that is already locked', () => {
    const blocks = [B('scene', 'A', { sceneNumber: '12A' }), B('scene', 'NEW'), B('scene', 'B', { sceneNumber: '12B' })];
    const n = scenes(blocks).map((s) => s.n);
    expect(n[0]).toBe('12A');
    expect(n[2]).toBe('12B');
    expect(new Set(n).size).toBe(3);
  });
});

describe('snapshots', () => {
  beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });
  it('keeps them newest first, per script, forty at most, and removes them with the script', async () => {
    const a = newScript('A', [B('action', 'One.')]), b = newScript('B');
    await saveScript(a); await saveScript(b);
    for (let k = 0; k < MAX_SNAPSHOTS + 3; k++) await putSnapshot({ id: `a${k}`, scriptId: a.id, name: `Snap ${k}`, at: new Date(2026, 0, 1, 0, k).toISOString(), script: a });
    await putSnapshot({ id: 'b0', scriptId: b.id, name: 'Other', at: '2026-01-01T00:00:00Z', script: b });
    const list = await listSnapshots(a.id);
    expect(list.length).toBe(MAX_SNAPSHOTS);
    expect(list[0].name).toBe(`Snap ${MAX_SNAPSHOTS + 2}`);
    expect(list[list.length - 1].name).toBe('Snap 3');
    expect(list[0].script.blocks[0].text).toBe('One.');
    expect((await listSnapshots(b.id)).length).toBe(1);
    await deleteScript(a.id);
    expect(await listSnapshots(a.id)).toEqual([]);
    expect((await listSnapshots(b.id)).length).toBe(1);
  });
});

describe('old saves', () => {
  it('a script saved before plotlines and character cards opens with empty ones', () => {
    const s = newScript('Old', [B('scene', 'INT. A - DAY')]) as unknown as Record<string, unknown>;
    delete s.plots; delete s.cast;
    const t = tidyScript(s as never);
    expect(t.plots).toEqual([]);
    expect(t.cast).toEqual({});
  });
});

describe('the crash diary', () => {
  const p = (what: string, at: string, stack = 'Error: x\n    at f (https://localhost/assets/index-abc.js:1:2)') => ({ what, at, stack, build: '13', taps: ['find', 'replace-all'] });
  it('counts the same problem, keeps the newest first and thirty at most', () => {
    let list: Problem[] = [];
    list = note(list, p('Boom', 't1'));
    list = note(list, p('Other', 't2'));
    list = note(list, p('Boom', 't3'));
    expect(list.map((x) => [x.what, x.n, x.first, x.at])).toEqual([['Boom', 2, 't1', 't3'], ['Other', 1, 't2', 't2']]);
    for (let k = 0; k < 40; k++) list = note(list, p(`Problem ${k}`, 't'));
    expect(list.length).toBe(MAX_PROBLEMS);
    expect(list[0].what).toBe('Problem 39');
  });
  it('shortens addresses and keeps only the last taps', () => {
    expect(tidyStack('Error: x\n    at f (https://localhost/assets/index-abc.js:1:2)')).toBe('Error: x\nat f (index-abc.js:1:2)');
    const list = note([], { what: 'x'.repeat(500), at: 't', build: '1', taps: Array.from({ length: 40 }, (_, k) => `t${k}`) });
    expect(list[0].what.length).toBeLessThan(310);
    expect(list[0].taps.length).toBe(15);
    expect(list[0].taps[14]).toBe('t39');
    const text = diaryText(list, { build: '13', device: 'android (Phone)', agent: 'UA' });
    expect(text).toMatch(/^Scriptwright problems · build 13 · android \(Phone\)\nUA\n/);
    expect(text).toContain('Before it: t25 > t26');
    expect(diaryText([], { build: '1', device: 'd', agent: 'a' })).toContain('No problems recorded.');
  });
});

/** The fonts a page is drawn with. */
const faces = (c: string) => [...new Set([...c.matchAll(/\/([A-Za-z-]+)-\d+ \d+ Tf/g)].map((m) => m[1]))].sort();

describe('faults a review found', () => {
  beforeEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });
  it('a sync base stored by an older build (no plotlines or cards) does not stop the sync', async () => {
    const mine = newScript('S', [B('scene', 'INT. A - DAY')]);
    const old = { ...mine } as unknown as Record<string, unknown>;
    delete old.cast; delete old.plots;
    await putSyncState({ repo: 'a/b', head: 'h', shas: {}, at: 't', base: { scripts: [old as never], shows: [], scratch: [], sketches: [], deleted: {} } });
    const base = (await getSyncState())!.base;
    expect(base.scripts[0].cast).toEqual({});
    const withCard = { ...mine, rev: 2, cast: { MAYA: { role: 'Lead', age: '', job: '', goal: '', conflict: '', voice: '', notes: '', rev: 1, updatedAt: 't' } } };
    const lib = (scripts: unknown[]) => ({ scripts: scripts as never[], shows: [], scratch: [], sketches: [], deleted: {} });
    const ctx = { at: '2026-12-21T00:00:00Z', mine: 'Phone', theirs: 'PC' };
    expect(mergeLibrary(base, lib([withCard]), lib([mine]), ctx).library.scripts[0].cast.MAYA.role).toBe('Lead');
    expect(mergeLibrary(base, lib([mine]), lib([withCard]), ctx).library.scripts[0].cast.MAYA.role).toBe('Lead');
    // Even a base that slipped through untidied is read, not thrown on.
    expect(() => mergeLibrary(lib([old]) as never, lib([withCard]), lib([mine]), ctx)).not.toThrow();
  });
  it('renaming WILL leaves the word "will" alone', () => {
    const blocks = [B('scene', 'INT. A - DAY'), B('character', 'WILL'), B('dialogue', 'I will go. Where there is a will, Will finds a way. WILL!')];
    const r = renameCharacter(blocks, 'WILL', 'BOB');
    expect(r.blocks[1].text).toBe('BOB');
    expect(r.blocks[2].text).toBe('I will go. Where there is a will, Bob finds a way. BOB!');
  });
  it('new scene numbers stay in one scheme and are never given out twice', () => {
    const num = (list: (string | null)[]) => scenes(list.map((n) => B('scene', 'X', n ? { sceneNumber: n } : {}))).map((s) => s.n);
    expect(num(['12', '12A', null, null, '12B', '13'])).toEqual(['12', '12A', '12AA', '12AB', '12B', '13']);
    const odd = num(['12', null, null, '12A', null, '13']);
    expect(new Set(odd).size).toBe(odd.length);
    expect(odd.slice(3)).toEqual(['12A', '12AA', '13']);
    expect(num([null, 'A1', null, '2'])).toEqual(['B1', 'A1', 'A1A', '2']);
  });
  it('the PDF keeps every letter in its column in dual dialogue with "…" and emphasis', async () => {
    const g = 'g1';
    const blocks = [B('scene', 'INT. A - DAY'), B('character', 'JO', { dualGroup: g, dualSide: 'L' }), B('dialogue', 'Wait\u2026 *no*', { dualGroup: g, dualSide: 'L' }),
      B('character', 'MAYA', { dualGroup: g, dualSide: 'R' }), B('dialogue', 'Yes.', { dualGroup: g, dualSide: 'R' })];
    const c = content((await makePdf(newScript('D', blocks), fonts, { titlePage: false })).bytes);
    const xs = [...c.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g)].map((m) => +m[1]);
    const start = Math.min(...xs.filter((x) => x > 90 && x < 130));
    // "Wait... " is eight letters wide, so the slanted "no" starts eight columns on.
    expect(xs.some((x) => Math.abs(x - (start + 8 * 7.2)) < 0.01)).toBe(true);
    expect(xs.some((x) => Math.abs(x - (start + 6 * 7.2)) < 0.01)).toBe(false);
  });
  it('revised pages only: a paragraph that began on a page left out keeps its emphasis', async () => {
    const long = 'Plain words go on and on here. '.repeat(120) + '*and the slanted ending comes at last, well on to the second page of the script*';
    const blocks = [B('action', long), B('action', 'A changed line.', { revisionSetId: 'blue' })];
    const s = newScript('R', blocks);
    expect(paginate(blocks).pages.length).toBe(2);
    const only = await makePdf(s, fonts, { titlePage: false, revisedOnly: true });
    expect(only.scriptPages).toBe(1);
    expect(faces(content(only.bytes))).toEqual(['CourierPrime-Italic', 'CourierPrime-Regular']);
  });
  it('an omitted scene prints OMITTED in one weight even when its heading had emphasis', async () => {
    const blocks = [B('scene', 'INT. *KITCHEN* - DAY', { omitted: true }), B('action', 'Gone.'), B('scene', 'INT. B - DAY'), B('action', 'Here.')];
    const c = content((await makePdf(newScript('O', blocks), fonts, { titlePage: false, sceneNumbers: false })).bytes);
    expect(faces(c)).toEqual(['CourierPrime-Bold', 'CourierPrime-Regular']);
  });
  it('wrapping never hangs on a width of nothing', () => { expect(wrapText('abc', 0)).toEqual(['a', 'b', 'c']); });
});
