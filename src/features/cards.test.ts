import { describe, expect, it } from 'vitest';
import type { Block, SceneMeta, Script } from '../model/ast';
import { newScript } from '../model/ast';
import { drawingsOf, joinCards, noteGone, settleCards, stepCard } from './cards';
import type { Gone } from './cards';

const T = '2026-01-01T00:00:00.000Z', L = '2026-01-02T00:00:00.000Z';
const blk = (id: string, type: Block['type'], text: string): Block => ({ id, type, text, rev: 1, updatedAt: T, deviceId: 'd' });
const take = (id: string, label: string, head: string) => ({ id, label, blocks: [blk(head, 'scene', 'Two'), blk(`${id}-l`, 'action', 'Other words.')], createdAt: T, from: 'writer' as const });
const full: SceneMeta = {
  synopsis: 'The storm.', color: '#aabbcc', title: 'Storm', status: 'idea', beatId: 'b1', takes: [take('t1', 'Take A', 'c2')], goal: 2000, timed: 60, plots: ['p1', 'p2'],
  shots: [{ id: 's1', framing: 'Wide', movement: '', lens: '', note: '', sketchId: 'k1' }], items: [{ id: 'i1', cat: 'props', name: 'Lamp' }], links: [{ id: 'l1', url: 'https://example.org', title: '' }], pics: [{ id: 'pic1', name: 'sea' }], rev: 4, updatedAt: T,
};

describe('two cards become one', () => {
  it('everything comes along where the other card had nothing, and a take says whose it was', () => {
    const c = joinCards({ id: 'c1', card: undefined }, { name: 'Two', card: full }, L);
    expect({ ...c, takes: undefined, rev: 0, updatedAt: '' }).toEqual({ ...full, takes: undefined, rev: 0, updatedAt: '' });
    expect(c.takes).toEqual([{ ...full.takes![0], label: 'Take A (Two)', blocks: [{ ...full.takes![0].blocks[0], id: 'c1' }, full.takes![0].blocks[1]] }]);
  });
  it('lists are put together, targets and times added up, and the less finished state stands', () => {
    const mine: SceneMeta = { synopsis: 'Calm.', title: 'Calm sea', status: 'done', goal: 1000, timed: 30, color: '#111111', beatId: 'b0', plots: ['p2'], takes: [take('t0', 'Take A', 'c1')], links: [{ id: 'l0', url: 'https://example.com', title: '' }], rev: 9, updatedAt: T };
    expect(joinCards({ id: 'c1', card: mine }, { name: 'Two', card: full }, L)).toMatchObject({
      synopsis: 'Calm. Storm: The storm.', title: 'Calm sea', status: 'idea', goal: 3000, timed: 90, color: '#111111', beatId: 'b0', plots: ['p2', 'p1'], links: [{ id: 'l0' }, { id: 'l1' }], pics: full.pics, items: full.items, shots: full.shots,
      takes: [{ id: 't0', label: 'Take A' }, { id: 't1', label: 'Take A (Two)' }], rev: 10, updatedAt: L,
    });
  });
});

describe('a card undone with the words', () => {
  const was: SceneMeta = { takes: [take('a', 'Take A', 's')], synopsis: 'x', rev: 1, updatedAt: T }, now: SceneMeta = { ...was, takes: [take('b', 'Take B', 's')], rev: 2 };
  it('a take that was switched to is in the list again, and forwards the other one', () => {
    expect(stepCard(now, now, was, L)!.takes!.map((t) => t.id)).toEqual(['a']);
    expect(stepCard(was, was, now, L)!.takes!.map((t) => t.id)).toEqual(['b']);
  });
  it('what was kept or written since stays', () => {
    const since: SceneMeta = { ...now, synopsis: 'newer', takes: [...now.takes!, take('c', 'Take C', 's')] };
    expect(stepCard(since, now, was, L)).toMatchObject({ synopsis: 'newer', takes: [{ id: 'a' }, { id: 'c' }] });
    // The other version was thrown away since: the one undone to still comes back.
    expect(stepCard({ rev: 3, updatedAt: T }, now, was, L)!.takes!.map((t) => t.id)).toEqual(['a']);
  });
  it('a card that went with its scene comes back whole, and goes again', () => {
    expect(stepCard(undefined, undefined, full, L)).toEqual({ ...full, rev: 1, updatedAt: L });
    expect(stepCard(full, full, undefined, L)).toBeUndefined();
  });
});

describe('a heading that is gone does not take its card along', () => {
  const list = [blk('c1', 'scene', 'One'), blk('p1', 'action', 'First.'), blk('c2', 'scene', 'Two'), blk('p2', 'action', 'Second.')];
  const script = (blocks: Block[], scenes: Script['scenes'] = { c2: full }): Script => ({ ...newScript('x', blocks), scenes });
  const stored = (is: Block[], scenes?: Script['scenes']) => { const gone: Gone = new Map(), s = script(is, scenes); noteGone(gone, list, is, s.scenes); return settleCards(s, gone, L).scenes; };
  it('turned into another kind of line', () => {
    const s = stored(list.map((b) => (b.id === 'c2' ? { ...b, type: 'action' } : b)));
    expect(Object.keys(s)).toEqual(['c1']);
    expect(s.c1.takes![0].label).toBe('Take A (Two)');
  });
  it('joined onto the line above, also some saves later', () => {
    const gone: Gone = new Map(), is = [list[0], { ...list[1], text: 'First.Two' }, list[3]], s = script(is);
    noteGone(gone, list, is, s.scenes); noteGone(gone, is, is, s.scenes);
    expect(settleCards(s, gone, L).scenes.c1.pics).toEqual(full.pics);
    // Made a heading again before the script was closed: nothing moves.
    noteGone(gone, is, list, s.scenes);
    const back = script(list);
    expect(settleCards(back, gone, L)).toBe(back);
  });
  it('a new heading typed over the same lines gets it, and the first heading’s card goes to the next scene', () => {
    expect(Object.keys(stored([list[0], list[1], blk('n', 'scene', 'Zwei'), list[3]]))).toEqual(['n']);
    expect(Object.keys(stored([{ ...list[0], type: 'action' }, ...list.slice(1)], { c1: full }))).toEqual(['c2']);
  });
  it('a scene taken out with its lines takes its card along', () => {
    expect(stored(list.slice(0, 2))).toEqual({});
  });
});

it('every drawing of a script is found: panels, margin, shots', () => {
  const s: Script = { ...newScript('x', []), scenes: { c2: full }, pins: [{ id: 'q', blockId: 'p', sketchId: 'k2', rev: 1, updatedAt: T }], comic: { pages: {}, panels: { a: { sketchId: 'k3', rev: 1, updatedAt: T }, b: { sketchId: 'k3', rev: 1, updatedAt: T } } } };
  expect(drawingsOf(s).sort()).toEqual(['k1', 'k2', 'k3']);
});
