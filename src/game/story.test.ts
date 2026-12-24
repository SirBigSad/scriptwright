// Playing a story, what is certainly wrong with one, how long it is, and the lists of its lines.
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { Compiler } from 'inkjs/full';
import type { Block, BlockType } from '../model/ast';
import { OPENING, OPENING_NAME, homeOf, lineIds, setLine, storyOf } from '../model/game';
import type { GameData, GameLine, GameVar } from '../model/game';
import { coverage, pick, seenIn, start } from './engine';
import { lengthOf, warnings } from './flow';
import { writeInk } from './ink';
import { CELL_MOST, COLUMNS, cutLines, lineRows, linesCsv, linesXlsx, parts, plainCell } from './lines';
import { cardsOf, drawMap } from './layout';
import { codeNames } from './names';
import { shorten, voiceDocx, voicePdf } from './voice';
import { writeYarn } from './yarn';

const T = '2026-01-01T00:00:00.000Z';
let n = 0;
const B = (type: BlockType, text = '', id = `b${++n}`): Block => ({ id, type, text, rev: 1, updatedAt: T, deviceId: 'd' });
const V = (id: string, name: string, kind: GameVar['kind'], start: GameVar['start']): GameVar => ({ id, name, kind, start, rev: 1, updatedAt: T });
const game = (l: Record<string, Partial<GameLine>>, vars: GameVar[] = []): GameData => { let g: GameData = { vars, lines: {} }; for (const [k, x] of Object.entries(l)) g = setLine(g, k, x, T); return g; };
const said = (s: { log: readonly { k: string }[] }) => s.log.map((x) => ('text' in x ? `${x.k}:${(x as { text: string }).text}` : x.k));

describe('playing', () => {
  const blocks = [B('scene', 'Door', 's1'), B('action', 'Rain.', 'a'), B('shot', 'Look', 'look'), B('action', 'A key.', 'k'), B('shot', 'Open', 'open'), B('shot', 'Go home', 'home'), B('scene', 'Cellar', 's2'), B('transition', 'Dark', 'e1'), B('scene', 'Home', 's3'), B('transition', 'Warm', 'e2')];
  const g = game({ look: { to: 's1', once: true, set: [{ var: 'key', op: 'set', value: true }] }, open: { to: 's2', if: [{ var: 'key', op: 'is', value: true }] }, home: { to: 's3' }, e1: { to: 'end' }, e2: { to: 'end' } }, [V('key', 'Key', 'flag', false)]);
  const story = storyOf(blocks, g);
  it('offers only what can be chosen, remembers, and offers a one-time choice once', () => {
    const a = start(story);
    expect([a.halt, a.choices.map((c) => c.text)]).toEqual(['choose', ['Look', 'Go home']]);
    const b = pick(story, a, 'look');
    expect(b.choices.map((c) => c.text)).toEqual(['Open', 'Go home']);
    expect(b.vars.key).toBe(true);
    // The state before is untouched: going back is keeping it.
    expect([a.vars.key, a.choices.length]).toEqual([false, 2]);
    const c = pick(story, b, 'open');
    expect([c.halt, said(c).at(-1)]).toEqual(['end', 'end:Dark']);
    expect(pick(story, c, 'open')).toBe(c);
  });
  it('starts from any scene, and says what has been seen', () => {
    const c = start(story, 's3');
    expect(c.halt).toBe('end');
    const v = coverage(story, new Set([...seenIn(c), ...seenIn(pick(story, start(story), 'look'))]));
    expect(v).toMatchObject({ choices: [1, 3], endings: [1, 2], scenes: [2, 3] });
    expect(v.left).toEqual(expect.arrayContaining(['open', 'home', 's2', 'e1']));
  });
  it('stops by itself where a story goes round with nothing to choose', () => {
    const l = [B('scene', 'A', 'x'), B('action', 'On.'), B('transition', '', 'g')];
    expect(start(storyOf(l, game({ g: { to: 'x' } }))).halt).toBe('loop');
    expect(start(storyOf([], undefined)).halt).toBe('gone');
  });
});

describe('warnings say only what is certain', () => {
  const kinds = (b: Block[], g?: GameData) => warnings(b, g).map((w) => `${w.kind}:${w.id ?? w.thing}`);
  it('a sound story has none', () => expect(kinds([B('scene', 'A', 'a'), B('shot', 'Go', 'c'), B('scene', 'B', 'b'), B('transition', '', 'e')], game({ c: { to: 'b' }, e: { to: 'end' } }))).toEqual([]));
  it('a stop that is not an ending, a scene nobody reaches, a link to nothing', () => {
    expect(kinds([B('scene', 'A', 'a'), B('action', 'Hm.', 'x'), B('scene', 'B', 'b'), B('transition', '', 'e')], game({ e: { to: 'end' } }))).toEqual(['stop:x', 'alone:b']);
    expect(kinds([B('scene', 'A', 'a'), B('shot', 'Go', 'c'), B('shot', 'Stay', 'd'), B('transition', '', 'g')], game({ c: { to: 'zz' }, d: { to: 'end' } }))).toEqual(expect.arrayContaining(['gone:c']));
    expect(kinds([B('scene', 'A', 'a'), B('transition', '→ the moon', 'g')])).toEqual(['unlinked:g']);
    expect(kinds([B('scene', 'A', 'a'), B('shot', 'Go', 'c'), B('shot', 'Stay', 'd')])).toEqual(['nowhere:c', 'nowhere:d']);
  });
  it('conditions that can never hold, and only those', () => {
    const end = { to: 'end' }, list = [B('scene', 'A', 'a'), B('action', 'One', 'x'), B('action', 'Two', 'y'), B('action', 'Three', 'z'), B('transition', '', 'e')];
    const v = [V('k', 'Key', 'flag', false), V('c', 'Coins', 'number', 0)];
    expect(kinds(list, game({ x: { if: [{ var: 'k', op: 'is', value: true }] }, y: { set: [{ var: 'c', op: 'add', value: 1 }], if: [{ var: 'c', op: 'most', value: 9 }] }, z: { if: [{ var: 'c', op: 'least', value: 5 }] }, e: end }, v))).toEqual(['never:x', 'unset:x']);
    expect(kinds(list, game({ x: { set: [{ var: 'k', op: 'set', value: true }], if: [{ var: 'c', op: 'most', value: -1 }] }, y: { if: [{ var: 'k', op: 'is', value: true }, { var: 'k', op: 'not', value: true }] }, z: { set: [{ var: 'c', op: 'add', value: 2 }] }, e: end }, v))).toEqual(['never:x', 'never:y']);
  });
  it('things remembered and never used, and round and round with no way out', () => {
    expect(kinds([B('scene', 'A', 'a'), B('transition', '', 'e')], game({ e: { to: 'end', set: [{ var: 'k', op: 'set', value: true }] } }, [V('k', 'Key', 'flag', false), V('u', 'Unused', 'text', '')]))).toEqual(['unused:e', 'unused:u']);
    expect(kinds([B('scene', 'A', 'a'), B('shot', 'On', 'c'), B('scene', 'B', 'b'), B('shot', 'Back', 'd')], game({ c: { to: 'b' }, d: { to: 'a' } }))).toEqual(['loop:a']);
  });
  it('one path of two that always holds is no gap', () => {
    const l = [B('scene', 'A', 'a'), B('transition', '', 'g'), B('transition', '', 'h'), B('scene', 'B', 'b'), B('transition', '', 'e')], v = [V('k', 'Key', 'flag', false)], yes = { var: 'k', op: 'is' as const, value: true };
    const s = { set: [{ var: 'k', op: 'set' as const, value: true }] };
    expect(kinds(l, game({ a: s, g: { to: 'b', if: [yes] }, h: { to: 'b', if: [{ ...yes, op: 'not' }] }, e: { to: 'end' } }, v))).toEqual([]);
    expect(kinds(l.filter((x) => x.id !== 'h'), game({ a: s, g: { to: 'b', if: [yes] }, e: { to: 'end' } }, v))).toEqual(['maybe:g']);
  });
});

describe('length', () => {
  it('shortest and longest way through, and no longest where it goes round', () => {
    const l = [B('scene', 'A', 'a'), B('character', 'KAY'), B('dialogue', 'one two three'), B('shot', 'x', 'c'), B('shot', 'y', 'd'), B('action', 'four five six seven'), B('scene', 'B', 'b'), B('transition', '', 'e')];
    const g = game({ c: { to: 'b' }, d: { to: 'b' }, e: { to: 'end' } });
    expect(lengthOf(l, g)).toMatchObject({ shortest: 4, longest: 8, lines: 1, words: 3, endings: 1, choices: 2, who: [{ name: 'KAY', lines: 1, words: 3 }] });
    expect(lengthOf(l, setLine(g, 'c', { to: 'a' }, T))).toMatchObject({ shortest: 8, longest: 'loop' });
  });
  it('a few hundred scenes are read quickly', () => {
    const l: Block[] = [];
    let g: GameData = { vars: [], lines: {} };
    for (let i = 0; i < 600; i++) { l.push(B('scene', `S${i}`, `s${i}`), B('action', 'Something happens here.')); for (const k of [1, 2, 3]) { const c = B('shot', `Go ${k}`); l.push(c); g.lines[c.id] = { to: i + k < 600 ? `s${i + k}` : 'end', rev: 1, updatedAt: T }; } }
    g = { ...g };
    const t = performance.now();
    warnings(l, g); lengthOf(l, g);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('files', () => {
  const blocks = [B('scene', 'end', 's1'), B('character', 'KAY', 'k'), B('paren', '(low)'), B('dialogue', '=1+1', 'd1'), B('dialogue', '@you, “there”\nnext', 'd2'), B('shot', '-> {run} | #now', 'c'), B('scene', '', 's2'), B('scene', '東京', 's3'), B('scene', 'End', 's4'), B('scene', '9 lives', 's5'), B('scene', 'Barks', 's6'), B('action', 'When: idle'), B('character', 'KAY'), B('dialogue', 'Hm.', 'd3')];
  const g = game({ c: { to: 's2', if: [{ var: 'v', op: 'is', value: true }] } }, [V('v', 'true', 'flag', false), V('w', '', 'number', 2), V('x', 'end', 'text', 'a"b')]);
  it('names are valid, never kept words, never twice', () => {
    const N = codeNames(storyOf(blocks, g)), all = [...N.scene.values(), ...N.barks.values(), ...N.thing.values()];
    expect(all).toEqual(['scene_end', 'scene_2', 'scene_3', 'scene_end_2', 'scene_9_lives', 'barks', 'thing_true', 'thing_2', 'thing_end']);
    for (const x of all) expect(x).toMatch(/^[a-z][a-z0-9_]*$/);
  });
  it('Ink compiles with odd words, empty scenes and no scenes at all; Yarn nodes are all closed', () => {
    for (const [b, d] of [[blocks, g], [[], undefined], [[B('scene', '')], undefined]] as [Block[], GameData | undefined][]) {
      expect(() => new Compiler(writeInk('x', b, d)).Compile()).not.toThrow();
      const y = writeYarn('x', b, d), titles = [...y.matchAll(/^title: (.*)$/gm)].map((m) => m[1]);
      expect(y.startsWith('title: Start\n---\n')).toBe(true);
      expect(new Set(titles).size).toBe(titles.length);
      expect(y.match(/^===$/gm)).toHaveLength(titles.length);
      expect(y).not.toMatch(/^\ufeff/);
    }
  });
  it('the ids in Ink and Yarn are the ids of the lines', () => {
    for (const id of lineIds(blocks, g).values()) { expect(writeInk('x', blocks, g)).toContain(`#id:${id}`); expect(writeYarn('x', blocks, g)).toContain(`#line:${id}`); }
  });
  it('the CSV opens in Excel: a mark for the letters, quotes doubled, and nothing that can run', () => {
    const rows = lineRows(blocks, g), csv = linesCsv(rows);
    expect(csv.startsWith('\ufeffLine id,Scene,')).toBe(true);
    expect(csv).toContain(",'=1+1,Low,");
    expect(csv).toContain(`"'@you, “there”\nnext"`);
    for (const x of ['=1', '+1', '-1', '@a', '\t=1', ' =1', '＝1']) expect(plainCell(x)).toBe(`'${x}`);
    expect(plainCell('Fine - really = yes')).toBe('Fine - really = yes');
    expect(rows.map((r) => r.kind)).toEqual(['line', 'line', 'choice', 'bark']);
    expect(rows[1]).toMatchObject({ who: 'KAY', before: 'KAY: =1+1' });
    expect(rows[2]).toMatchObject({ when: 'Only if true is yes', file: '' });
    expect(rows[3]).toMatchObject({ scene: 'Barks', before: 'When: idle' });
  });
  it('the workbook holds the words as they are, as words', () => {
    const f = unzipSync(linesXlsx('N & M', [...lineRows(blocks, g), { ...lineRows(blocks, g)[0], text: 'a _x0041_ <b> \u0007 \ud800 🙂' }])), sheet = strFromU8(f['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('<t xml:space="preserve">=1+1</t>');
    expect(sheet).toContain('a _x005F_x0041_ &lt;b&gt;   🙂');
    expect(sheet).not.toContain('<f>');
    expect(sheet.match(/<c r="[A-Z]1"/g)).toHaveLength(COLUMNS.length);
    expect(strFromU8(f['docProps/core.xml'])).toContain('N &amp; M');
  });
  it('the recording script is one part for each actor, scene by scene', () => {
    const p = parts(lineRows(blocks, g));
    expect(p.map((x) => [x.who, x.lines, x.scenes.map((s) => s.name)])).toEqual([['KAY', 3, ['Scene 1: end', 'Barks']]]);
    const doc = strFromU8(unzipSync(voiceDocx('N', p, 'a4'))['word/document.xml']);
    expect(doc).toContain('Hm.');
    expect(doc).toContain(lineIds(blocks, g).get('d3')!);
  });
});

describe('words above the first scene heading', () => {
  const blocks = [B('note', 'A note.'), B('character', 'KAY', 'k0'), B('dialogue', 'Spoken first.', 'd0'), B('scene', 'Barks: road'), B('character', 'KAY'), B('dialogue', 'Hm.'), B('scene', 'Door', 'sc'), B('dialogue', 'Later.', 'd9'), B('transition', '', 'e9')], g = game({ e9: { to: 'end' } });
  it('are in every file, with the ids they always had', () => {
    const rows = lineRows(blocks, g);
    expect(rows[0]).toMatchObject({ id: lineIds(blocks, g).get('d0'), scene: OPENING_NAME, text: 'Spoken first.' });
    expect(linesCsv(rows)).toContain('Spoken first.');
    expect(parts(rows).find((p) => p.who === 'KAY')!.scenes[0].name).toBe(OPENING_NAME);
    for (const f of [writeInk('T', blocks, g), writeYarn('T', blocks, g)]) { expect(f).toContain(lineIds(blocks, g).get('d0')); expect(f).toContain('before_the_first_scene'); }
  });
  it('open the story, are no fault, and are not counted as a scene', () => {
    expect(warnings(blocks, g)).toEqual([]);
    expect(lengthOf(blocks, g)).toMatchObject({ scenes: 1, endings: 1, lines: 3 });
    const story = storyOf(blocks, g), s = start(story);
    expect([s.halt, s.log.length]).toEqual(['end', 5]);
    expect(coverage(story, new Set(seenIn(s)))).toMatchObject({ scenes: [1, 1], lines: [2, 2], left: [] });
    expect([homeOf(blocks, OPENING), homeOf(blocks, 'sc')]).toEqual(['k0', 'sc']);
    const map = drawMap(cardsOf(blocks, g));
    expect(map.at.get(OPENING)).toMatchObject({ start: true, reached: true });
    expect(map.lines).toMatchObject([{ from: OPENING, to: 'sc' }]);
  });
  it('and without any, nothing is added: an empty line or a note is no story, and a part is only said', () => {
    const rest = blocks.slice(3);
    for (const more of [[], [B('action', '  ')], [B('note', 'x')], [B('character', 'KAY')]]) expect(writeInk('T', [...more, ...rest], g)).toBe(writeInk('T', rest, g));
    const part = writeInk('T', [B('section', 'Part One'), ...rest], g);
    expect(part).toContain('// Chapter: Part One\n');
    expect(part.replace('// Chapter: Part One\n', '')).toBe(writeInk('T', rest, g));
  });
});

describe('long lines', () => {
  it('an Excel cell is cut at what Excel holds, before the signs are marked and never inside a letter', () => {
    const row = (text: string) => ({ ...lineRows([B('scene', 'A'), B('dialogue', 'x')], undefined)[0], text });
    const cell = (text: string) => /<t xml:space="preserve">([^<]*)<\/t><\/is><\/c><c r="E2"/.exec(strFromU8(unzipSync(linesXlsx('T', [row(text)]))['xl/worksheets/sheet1.xml']))![1].replace(/&lt;/g, '<').replace(/&amp;/g, '&');
    const signs = '&<'.repeat(16383);
    expect(cell(signs)).toBe(signs); expect(cutLines([row(signs)])).toBe(0);
    expect(cell(`${signs}aaa`)).toBe(`${signs}a`); expect(cutLines([row(`${signs}aaa`), row('b')])).toBe(1);
    const face = `${'a'.repeat(CELL_MOST - 1)}🙂`;
    expect(cell(face)).toBe('a'.repeat(CELL_MOST - 1)); expect(linesCsv([row(face)])).toContain(face);
  });
  it('the recording script keeps every condition and the whole name of a scene, and says what it could not draw', async () => {
    const F = (n: string) => new Uint8Array(readFileSync(`public/fonts/CourierPrime-${n}.ttf`)), fonts = { regular: F('Regular'), bold: F('Bold'), italic: F('Italic'), boldItalic: F('BoldItalic') };
    const vars = Array.from({ length: 9 }, (_, k) => V(`v${k}`, `Has the rusty key number ${k}`, 'flag', false)), name = `The cellar ${'under the old mill '.repeat(8)}at last`;
    const blocks = [B('scene', name), B('action', 'The rain comes down. '.repeat(40)), B('character', 'KAY', 'k'), B('dialogue', 'Hello 東京. Why?')], rows = lineRows(blocks, game({ k: { if: vars.map((v) => ({ var: v.id, op: 'is' as const, value: true })) } }, vars));
    const { bytes, odd } = await voicePdf('T', parts(rows), fonts, 'letter');
    expect(odd).toBe(2);
    const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise, text = (await (await doc.getPage(1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ');
    expect(text).toContain(rows[0].when); expect(text).toContain(`Scene 1: ${name}`); expect(text).toMatch(/The rain comes down[^)]*\.\.\. Hello \?\?\. Why\?/);
    expect(shorten(['one two', 'three four', 'five'], 2, 10)).toEqual(['one two', 'three…']); expect(shorten(['a', 'b'], 2, 10)).toEqual(['a', 'b']);
    // A condition longer than a page goes on over the page.
    const long = await voicePdf('T', parts([{ ...rows[0], when: 'Only if this holds and '.repeat(400) }]), fonts, 'letter');
    expect((await pdfjs.getDocument({ data: long.bytes.slice(), useSystemFonts: false }).promise).numPages).toBeGreaterThan(2);
  });
});
