// What a game script holds beside its lines, when two devices meet, each way round.
import { describe, expect, it } from 'vitest';
import type { Block, Script } from '../model/ast';
import { newScript } from '../model/ast';
import { carryGame, lineIds, setLine, setVar } from '../model/game';
import type { GameData, GameLine, GameVar } from '../model/game';
import { tidyScript } from '../model/tidy';
import { mergeScript } from './merge';

const T0 = '2026-01-01T10:00:00.000Z', T1 = '2026-01-02T10:00:00.000Z', T2 = '2026-01-03T10:00:00.000Z', NOW = '2026-01-05T08:30:00.000Z';
const ctx = { at: NOW, mine: 'Phone', theirs: 'PC' }, flip = { at: NOW, mine: 'PC', theirs: 'Phone' };
const blk = (id: string, type: Block['type'], text: string, at = T0, dev = 'base'): Block => ({ id, type, text, rev: 1, updatedAt: at, deviceId: dev });
const words = () => [blk('s1', 'scene', 'The door'), blk('c1', 'shot', 'Knock'), blk('c2', 'shot', 'Leave'), blk('s2', 'scene', 'The cellar'), blk('n', 'character', 'KAY'), blk('d', 'dialogue', 'Dark.')];
const make = (game: GameData | undefined, at = T0, blocks = words()): Script => ({ ...newScript('Night', blocks), id: 'S', format: 'game', createdAt: T0, updatedAt: at, rev: at === T0 ? 1 : 2, ...(game ? { game } : {}) });
const put = (g: GameData | undefined, id: string, l: Partial<GameLine>, at: string) => setLine(g, id, l, at);
const thing = (name: string, at = T0, rev = 1): GameVar => ({ id: 'k', name, kind: 'flag', start: false, rev, updatedAt: at });
const both = (z: Script | null, a: Script, b: Script) => {
  const one = mergeScript(z, a, b, ctx), two = mergeScript(z, b, a, flip);
  expect(two.script.game).toEqual(one.script.game);
  expect(lineIds(two.script.blocks, two.script.game)).toEqual(lineIds(one.script.blocks, one.script.game));
  return { ...one, back: two };
};

describe('a game script in a merge', () => {
  it('links made on two devices are both there', () => {
    const r = both(make(undefined), make(put(undefined, 'c1', { to: 's2' }, T1), T1), make(put(undefined, 'c2', { to: 'end' }, T2), T2));
    expect(r.script.game?.lines).toMatchObject({ c1: { to: 's2' }, c2: { to: 'end' } });
    expect(r.kept).toEqual([]);
  });
  it('a link on one and a condition on the other, on the same choice, go together', () => {
    const z = setVar(undefined, thing('Key')), r = both(make(z), make(put(z, 'c1', { to: 's2' }, T1), T1), make(put(z, 'c1', { if: [{ var: 'k', op: 'is', value: true }], once: true }, T2), T2));
    expect(r.script.game?.lines.c1).toMatchObject({ to: 's2', once: true, if: [{ var: 'k' }] });
    expect(r.kept).toEqual([]);
  });
  it('two different links for one choice: the newer stands and the other is kept', () => {
    const z = put(undefined, 'c1', { to: 's1' }, T0), r = both(make(z), make(put(z, 'c1', { to: 's2' }, T1), T1), make(put(z, 'c1', { to: 'end' }, T2), T2));
    expect(r.script.game?.lines.c1.to).toBe('end');
    for (const k of [r.kept, r.back.kept]) { expect(k).toHaveLength(1); expect(k[0].label).toMatch(/^Story links/); expect((k[0].value as { game: GameData }).game.lines.c1.to).toBe('s2'); }
  });
  it('a link taken off on one side stays off, unless it was changed on the other', () => {
    const z = put(undefined, 'c1', { to: 's2' }, T0);
    expect(both(make(z), make(undefined, T1), make(z)).script.game).toBeUndefined();
    expect(both(make(z), make(undefined, T1), make(put(z, 'c1', { to: 'end' }, T2), T2)).script.game?.lines.c1.to).toBe('end');
    expect(both(null, make(undefined, T1), make(z)).script.game?.lines.c1.to).toBe('s2');
  });
  it('a thing renamed on both: the newer name stands, the other is kept', () => {
    const r = both(make(setVar(undefined, thing('Key'))), make(setVar(undefined, thing('Brass key', T1, 2)), T1), make(setVar(undefined, thing('Old key', T2, 2)), T2));
    expect(r.script.game?.vars.map((v) => v.name)).toEqual(['Old key']);
    expect((r.kept[0].value as { game: GameData }).game.vars[0].name).toBe('Brass key');
  });
  it('a scene deleted on one side and linked to on the other: the link is still there, and shown as broken', () => {
    const r = both(make(undefined), make(undefined, T1, words().slice(0, 3)), make(put(undefined, 'c1', { to: 's2', name: 'The cellar' }, T2), T2));
    expect(r.script.blocks.some((b) => b.id === 's2')).toBe(false);
    expect(r.script.game?.lines.c1).toMatchObject({ to: 's2', name: 'The cellar' });
  });
  it('a line moved by cut and paste on one device and edited on the other: no line id is ever there twice', () => {
    const z = make(undefined), was = lineIds(z.blocks).get('d')!;
    const moved = [blk('s1', 'scene', 'The door'), blk('n9', 'character', 'KAY', T1), blk('d9', 'dialogue', 'Dark.', T1), ...words().slice(1, 4)];
    const a = make(carryGame(undefined, z.blocks, new Map([['d', 'd9'], ['n', 'n9']]), true), T1, moved);
    expect(lineIds(a.blocks, a.game).get('d9')).toBe(was);
    const b = make(undefined, T2, words().map((x) => (x.id === 'd' ? { ...x, text: 'So dark.', rev: 2, updatedAt: T2 } : x)));
    const r = both(z, a, b), ids = [...lineIds(r.script.blocks, r.script.game).values()];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(was);
  });
  it('a kept version of a scene keeps its links and its line ids', () => {
    const z = make(undefined), edit = (t: string, at: string, d: string) => words().map((x) => (x.id === 'c1' ? { ...x, text: t, rev: 2, updatedAt: at, deviceId: d } : x));
    const a = make(put(undefined, 'c1', { once: true }, T1), T1, edit('Knock twice', T1, 'x')), b = make(undefined, T2, edit('Ring', T2, 'y'));
    const r = mergeScript(z, a, b, ctx), take = r.script.scenes.s1.takes![0], old = take.blocks.find((x) => x.text === 'Knock twice')!;
    expect(r.script.game?.lines[old.id]).toMatchObject({ once: true });
    expect(r.script.game?.ids?.[old.id]).toBe(lineIds(z.blocks).get('c1'));
  });
  it('survives a backup, and an older script without any of it opens as it was', () => {
    const g = put(setVar(undefined, thing('Key')), 'c1', { to: 's2', if: [{ var: 'k', op: 'is', value: true }] }, T1);
    expect(tidyScript(JSON.parse(JSON.stringify(make(g))))?.game).toEqual(g);
    expect('game' in tidyScript(JSON.parse(JSON.stringify(make(undefined))))!).toBe(false);
  });
});
