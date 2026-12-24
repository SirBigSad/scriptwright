import { describe, expect, it } from 'vitest';
import { parseFountain, writeFountain } from '../formats/fountain';
import { parseFdx, writeFdx } from '../formats/fdx';
import { readDocx, writeDocx } from '../formats/docx';
import { writeHtml, writeRtf } from '../formats/rich';
import { paginate } from '../pagination/paginate';
import type { Block, BlockType, Script } from './ast';
import { newScript } from './ast';
import { profileOf, writtenOut } from './formats';
import { asGame, asLinks, carryGame, depths, dropVar, emptyGame, gameHeads, lineIds, lineNotes, looksGame, meantBy, namedLinks, ownLineId, readWritten, setLine, setVar, settleIds, storyOf, tidyGame, usesOf } from './game';
import type { GameData, GameLine } from './game';

const T = '2026-01-01T00:00:00.000Z';
const b = (id: string, type: BlockType, text = ''): Block => ({ id, type, text, rev: 1, updatedAt: T, deviceId: 'd' });
const V = (id: string, name: string, kind: 'flag' | 'number' | 'text', start: boolean | number | string = kind === 'flag' ? false : kind === 'number' ? 0 : '') => ({ id, name, kind, start, rev: 1, updatedAt: T });
const lines = (l: Record<string, Partial<GameLine>>, vars: GameData['vars'] = []): GameData => { let g: GameData = { vars, lines: {} }; for (const [k, x] of Object.entries(l)) g = setLine(g, k, x, T); return g; };
const story = (): { blocks: Block[]; game: GameData } => ({
  blocks: [
    b('s1', 'scene', 'The door'), b('a1', 'action', 'Rain.'), b('n1', 'character', 'Kay'), b('h1', 'paren', '(low)'), b('d1', 'dialogue', 'Hello?'),
    b('c1', 'shot', 'Knock'), b('a2', 'action', 'Nothing.'), b('c2', 'shot', 'Knock harder'), b('a3', 'action', 'A crack.'), b('c3', 'shot', 'Leave'),
    b('j1', 'transition'), b('a4', 'action', 'Thunder.'), b('g1', 'transition'),
    b('s2', 'scene', 'The cellar'), b('n2', 'character', 'KAY'), b('d2', 'dialogue', 'Dark.'), b('e1', 'transition', 'In the dark'),
    b('s3', 'scene', 'Barks: Rain'), b('w1', 'action', 'When: the player waits'), b('n3', 'character', 'KAY'), b('d3', 'dialogue', 'Well?'),
  ],
  game: lines({ c1: { if: [{ var: 'k', op: 'is', value: true }], once: true, set: [{ var: 'n', op: 'add', value: 2 }] }, c2: { deep: 2 }, c3: { to: 's2' }, j1: { to: 'join' }, g1: { to: 's2', name: 'The cellar' }, e1: { to: 'end' } }, [V('k', 'Has the key', 'flag'), V('n', 'Coins', 'number', 3)]),
});
const script = (): Script => ({ ...newScript('Night', story().blocks), format: 'game', game: story().game });

describe('line ids', () => {
  it('come from the line itself and survive editing, moving and other lines coming and going', () => {
    const { blocks, game } = story(), was = lineIds(blocks, game);
    expect([...was.keys()]).toEqual(expect.arrayContaining(['d1', 'd2', 'd3', 'c1', 'c2', 'c3']));
    expect(was.size).toBe(6);
    for (const id of was.values()) expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    const next = [...blocks.slice(13), ...blocks.slice(0, 13).filter((x) => x.id !== 'c1').map((x) => ({ ...x, text: `${x.text}!` }))];
    for (const [k, v] of lineIds(next, game)) expect(v).toBe(was.get(k));
  });
  it('100,000 lines never share one', () => { const s = new Set(Array.from({ length: 100000 }, (_, i) => ownLineId(`x${i}`))); expect(s.size).toBe(100000); });
  it('a copy gets its own; a line that was moved keeps its own; two devices agree', () => {
    const { blocks, game } = story(), was = lineIds(blocks, game).get('d1')!;
    const copy = [...blocks, b('d9', 'dialogue', 'Hello?')], ids = new Map([['d1', 'd9']]);
    expect(lineIds(copy, carryGame(game, blocks, ids)).get('d9')).not.toBe(was);
    const moved = blocks.map((x) => (x.id === 'd1' ? { ...x, id: 'd9' } : x));
    expect(lineIds(moved, carryGame(game, blocks, ids, true)).get('d9')).toBe(was);
    // The first line comes back beside it (merged from another device): its own id is its own, and the copy gives the borrowed one up for good.
    const both = carryGame(game, blocks, ids, true), after = lineIds(copy, both), fixed = settleIds(copy, both);
    expect(after.get('d1')).toBe(was);
    expect(new Set(after.values()).size).toBe(after.size);
    expect(lineIds(copy.filter((x) => x.id !== 'd1'), fixed).get('d9')).toBe(after.get('d9'));
    expect(lineIds(copy.slice().reverse(), both)).toEqual(new Map([...after].reverse()));
  });
});

describe('the structure', () => {
  it('choices inside choices, paths that meet, and an ending', () => {
    const { blocks, game } = story(), s = storyOf(blocks, game), body = s.scenes[0].body;
    expect(body.map((x) => x.k)).toEqual(['text', 'say', 'group', 'join', 'text', 'go']);
    const g = body[2] as Extract<(typeof body)[0], { k: 'group' }>;
    expect(g.choices.map((c) => [c.text, c.to, c.once, c.body.map((x) => x.k)])).toEqual([['Knock', undefined, true, ['text', 'group']], ['Leave', 's2', undefined, []]]);
    expect(s.scenes[1].body[1]).toMatchObject({ k: 'end', text: 'In the dark' });
    expect(s.barks[0]).toMatchObject({ name: 'Rain', list: [{ when: 'the player waits', who: 'KAY' }] });
    expect(depths(blocks, game).get('a3')).toBe(2);
    expect(depths(blocks, game).get('a4')).toBeUndefined();
  });
  it('a link names the scene by its id: renamed, moved, deleted, and back', () => {
    const { blocks, game } = story();
    expect(gameHeads(blocks, game, true).get('g1')).toBe('GO TO SCENE 2: THE CELLAR');
    const named = blocks.map((x) => (x.id === 's2' ? { ...x, text: 'The attic' } : x));
    expect(gameHeads(named, game, true).get('g1')).toBe('GO TO SCENE 2: THE ATTIC');
    const front = [...blocks.slice(13, 17), ...blocks.slice(0, 13), ...blocks.slice(17)];
    expect(gameHeads(front, game, true).get('g1')).toBe('GO TO SCENE 1: THE CELLAR');
    const gone = blocks.filter((x) => !['s2', 'n2', 'd2', 'e1'].includes(x.id)), g = namedLinks(blocks, game);
    expect(gameHeads(gone, g, true).get('g1')).toBe('GO TO A SCENE THAT IS GONE (THE CELLAR)');
    expect(lineNotes(gone, g).get('c3')?.goes).toBe('a scene that is gone (The cellar)');
    expect(storyOf(gone, g).scenes[0].body.at(-1)).toMatchObject({ k: 'go', to: null });
    expect(gameHeads(blocks, g, true).get('g1')).toBe('GO TO SCENE 2: THE CELLAR');
  });
  it('conditions and changes are said in plain words', () => {
    const { blocks, game } = story();
    expect(lineNotes(blocks, game).get('c1')).toEqual({ under: 'Only if Has the key is yes. Only once. Then Coins goes up by 2.' });
    expect(usesOf(blocks, game, 'k')).toEqual({ asks: ['c1'], changes: [] });
    const less = dropVar(game, 'k', T);
    expect(less.lines.c1.if).toBeUndefined();
    expect(less.lines.c1.set).toHaveLength(1);
  });
  it('knows what a typed go-to line means', () => {
    const { blocks } = story();
    expect(meantBy(blocks, '→ the cellar')).toMatchObject({ line: { to: 's2' }, text: '' });
    expect(meantBy(blocks, 'GO TO: Scene 2')).toMatchObject({ line: { to: 's2' } });
    expect(meantBy(blocks, 'THE END')).toEqual({ line: { to: 'end' }, text: '' });
    expect(meantBy(blocks, 'Ending: Home')).toEqual({ line: { to: 'end' }, text: 'Home' });
    expect(meantBy(blocks, '→ somewhere')).toBeNull();
    expect(meantBy(blocks, 'Fade out.')).toBeNull();
  });
});

describe('the printed page', () => {
  it('says where everything leads, in words', () => {
    const { blocks, game } = story(), L = paginate(blocks, { format: 'game', game }), text = L.pages.flatMap((p) => p.rows.map((r) => ('text' in r ? r.text : ''))).join('\n');
    for (const x of ['SCENE 1: THE DOOR', 'Choice 1. Knock', 'Only if Has the key is yes. Only once.', '→ Scene 2: The cellar', 'ALL PATHS MEET HERE', 'GO TO SCENE 2: THE CELLAR', 'ENDING: In the dark', 'KAY (low)']) expect(text).toContain(x);
  });
  it('line ids are drawn when wanted and change no line', () => {
    const { blocks, game } = story(), plain = paginate(blocks, { format: 'game', game }), ids = paginate(blocks, { format: 'game', game, set: { lineIds: true } });
    expect(ids.pages.map((p) => p.rows.length)).toEqual(plain.pages.map((p) => p.rows.length));
    expect(ids.pages.flatMap((p) => p.rows).flatMap((r) => ('mark' in r && r.mark ? [r.mark] : []))).toEqual([...lineIds(blocks, game).values()]);
  });
});

describe('files', () => {
  /** Every word of the script, in order, however a file wrote it. */
  const words = (list: readonly Block[]) => list.map((x) => x.text.toLowerCase()).join(' ').match(/[\p{L}\d]+/gu)!;
  const has = (big: string[], small: string[]) => { let i = 0; for (const w of big) if (w === small[i]) i++; return i === small.length; };
  it('Final Draft and Fountain keep every word, and the links come back', () => {
    const s = script(), out = { ...s, blocks: writtenOut(s.blocks, profileOf('game'), s.game) };
    for (const back of [parseFdx(writeFdx(out), 'x').blocks, parseFountain(writeFountain(out)).blocks]) {
      expect(has(words(back), words(s.blocks))).toBe(true);
      expect(looksGame(back)).toBe(true);
      const r = asLinks(back, undefined, T)!, st = storyOf(r.blocks, r.game), g = st.scenes[0].body.find((x) => x.k === 'group') as { choices: { text: string; to?: string; once?: true; body: { k: string }[] }[] };
      expect(st.scenes.map((x) => x.name.toLowerCase())).toEqual(['the door', 'the cellar']);
      expect(g.choices[1]).toMatchObject({ text: 'Leave', to: st.scenes[1].id });
      expect(g.choices[0]).toMatchObject({ once: true, text: 'Knock (Only if Has the key is yes. Then Coins goes up by 2.)' });
      expect(g.choices[0].body.map((x) => x.k)).toEqual(['text', 'group']);
      expect(st.scenes[0].body.at(-1)).toMatchObject({ k: 'go', to: st.scenes[1].id });
      expect(st.scenes[1].body.at(-1)).toMatchObject({ k: 'end', text: expect.stringMatching(/^in the dark$/i) });
    }
  });
  it('a Word file reads back as a game script with its links', () => {
    const s = script(), read = readDocx(writeDocx(s));
    expect(read.game).toBe(true);
    const back = asGame({ ...newScript('Night', read.blocks), updatedAt: T }), st = storyOf(back.blocks, back.game);
    expect(st.scenes.map((x) => x.name)).toEqual(['The door', 'The cellar']);
    expect(st.scenes[0].body.at(-1)).toMatchObject({ k: 'go', to: st.scenes[1].id });
    expect(st.scenes[0].body.map((x) => x.k)).toEqual(['text', 'say', 'group', 'join', 'text', 'go']);
  });
  it('the web page and RTF say the links and escape what was typed', () => {
    const s = script();
    s.blocks = s.blocks.map((x) => (x.id === 'c3' ? { ...x, text: 'Leave <b>now</b> & go' } : x));
    const page = writeHtml(s);
    expect(page).toContain('Leave &lt;b&gt;now&lt;/b&gt; &amp; go');
    expect(page).toContain('Scene 2: The cellar');
    expect(writeRtf(s)).toContain('Only if Has the key is yes');
  });
  it('another format shows the same lines, and coming back finds the links', () => {
    const s = script();
    expect(paginate(s.blocks, { format: 'screenplay', game: s.game }).pages).toEqual(paginate(s.blocks, { format: 'screenplay' }).pages);
    expect(readWritten(s.blocks, s.game, T)).toBeNull();
  });
});

describe('what was stored is put right', () => {
  it('keeps what is sound, drops what is not, and leaves out nothing at all', () => {
    const { game } = story(), ok = (id: string) => id;
    expect(tidyGame(JSON.parse(JSON.stringify(game)), ok, T)).toEqual(game);
    expect(tidyGame(undefined, ok, T)).toBeUndefined();
    expect(tidyGame(emptyGame(), ok, T)).toBeUndefined();
    expect(tidyGame({ vars: [{ id: 'v', name: 5, kind: 'odd' }, null, { id: 'v' }], lines: { a: 7, b: { to: 'x', deep: 9, if: [{ op: 'is' }, { var: 'v', value: {} }] } }, ids: { q: 'no' }, map: { s: { x: 'a', y: 1 }, t: { x: 1.4, y: 2 } } }, ok, T)).toEqual({
      vars: [{ id: 'v', name: '', kind: 'flag', start: false, rev: 1, updatedAt: T }], lines: { b: { to: 'x', if: [{ var: 'v', op: 'is', value: false }], rev: 1, updatedAt: T } }, map: { t: { x: 1, y: 2, rev: 1, updatedAt: T } },
    });
  });
  it('a thing that is changed keeps the rest', () => { expect(setVar(story().game, { ...V('k', 'Key', 'flag'), rev: 2 }).vars.map((v) => v.name)).toEqual(['Key', 'Coins']); });
});
