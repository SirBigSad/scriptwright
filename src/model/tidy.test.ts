// Ids from a file or from sync are never trusted as markup: anything that is not a plain id is
// swapped for a safe one, the same way every time, and everything that names the block follows.
import { describe, expect, it } from 'vitest';
import { makeBlock, newScript } from './ast';
import { safeId, tidyScript } from './tidy';

const BAD = 'x"><img src=x onerror="window.__xss=1">';
const AT = '2026-01-01T10:00:00.000Z';
const blk = (id: string, type: string, text: string, more: object = {}) => ({ id, type, text, rev: 1, updatedAt: AT, deviceId: 'd', ...more });

describe('ids are safe to write into the page', () => {
  it('leaves every id this app or the first one ever made exactly as it is', () => {
    for (const id of ['3f0c1a52-9a0e-4b6e-8d7e-0c7a1c2f9b11', 'legacy-pmb3k2x1a', 'bmb3k2x1a9z', 'b12', 'dual-bmb3k2x1a', '1', 'a.b:c_d-e']) expect(safeId(id)).toBe(id);
    const raw = { id: 's', title: 'T', blocks: [blk('bmb3k2x1a9z', 'scene', 'INT. A - DAY'), blk('3f0c1a52-9a0e-4b6e-8d7e-0c7a1c2f9b11', 'action', 'Seen.')], scenes: { bmb3k2x1a9z: { rev: 1, updatedAt: AT, synopsis: 'kept' } } };
    const s = tidyScript(raw);
    expect(s.blocks.map((b) => b.id)).toEqual(['bmb3k2x1a9z', '3f0c1a52-9a0e-4b6e-8d7e-0c7a1c2f9b11']);
    expect(s.scenes.bmb3k2x1a9z.synopsis).toBe('kept');
  });
  it('swaps an id that could be markup for a plain one, the same one every time', () => {
    const safe = safeId(BAD);
    expect(safe).toMatch(/^id-[0-9a-f]{16}$/);
    expect(safeId(BAD)).toBe(safe);
    expect(safeId(safe)).toBe(safe);
    expect(safeId(`${BAD} `)).not.toBe(safe);
    expect(safeId('a'.repeat(65))).toMatch(/^id-[0-9a-f]{16}$/);
    expect(safeId('with space')).toMatch(/^id-/);
  });
  it('everything that names the block follows it: the scene card, its takes, margin notes, bookmarks, the stripboard, locked pages', () => {
    const raw = {
      id: 's', title: 'T',
      blocks: [blk(BAD, 'scene', 'INT. A - DAY'), blk('ok', 'action', 'Seen.'), blk('c1', 'character', 'A', { dualGroup: '"><b>', dualSide: 'L' }), blk('c2', 'character', 'B', { dualGroup: '"><b>', dualSide: 'R' })],
      scenes: { [BAD]: { rev: 1, updatedAt: AT, synopsis: 'the card', takes: [{ id: 't', label: 'Take', createdAt: AT, blocks: [blk(BAD, 'scene', 'INT. A - NIGHT')] }] } },
      pins: [{ id: 'p', blockId: BAD, sketchId: 'sk', rev: 1, updatedAt: AT }],
      bookmarks: [{ id: 'bm', blockId: BAD, name: 'Here', rev: 1, updatedAt: AT }],
      schedule: { strips: [{ id: BAD }], days: {}, rev: 1, updatedAt: AT },
      lockedPages: [BAD, null],
    };
    const s = tidyScript(raw);
    const id = safeId(BAD);
    expect(JSON.stringify(s)).not.toContain('<');
    expect(s.blocks[0].id).toBe(id);
    expect(s.scenes[id].synopsis).toBe('the card');
    expect(s.scenes[id].takes![0].blocks[0].id).toBe(id); // the take still names its scene
    expect(s.pins[0].blockId).toBe(id);
    expect(s.bookmarks[0].blockId).toBe(id);
    expect(s.schedule!.strips).toEqual([{ id }]);
    expect(s.lockedPages).toEqual([id, null]);
    // The two speeches are still one pair.
    expect(s.blocks[2].dualGroup).toBe(s.blocks[3].dualGroup);
    expect(s.blocks[2].dualGroup).toMatch(/^id-/);
    // A second tidy (the next time it is opened, or on the other device) changes nothing.
    expect(tidyScript(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('the page choices and the cast page', () => {
  const raw = (more: object) => tidyScript({ ...JSON.parse(JSON.stringify(newScript('X', [makeBlock('action', 'a')]))), ...more });
  it('a script from before them opens without them', () => {
    expect('pageSet' in raw({})).toBe(false);
    expect('front' in raw({})).toBe(false);
  });
  it('odd values are put right or left out, and what was written is kept', () => {
    expect('pageSet' in raw({ pageSet: { noWho: 'yes', other: true } })).toBe(false);
    expect(raw({ pageSet: { noWho: true, other: true } }).pageSet).toEqual({ noWho: true });
    expect('front' in raw({ front: 7 })).toBe(false);
    const f = raw({ front: { cast: [{ name: 'JO', who: '40s', off: true }, { who: 'nobody' }, null], place: 'A shop.', time: 3 } }).front!;
    expect(f.cast).toEqual([{ name: 'JO', who: '40s', off: true }]);
    expect([f.place, f.time, f.notes]).toEqual(['A shop.', '', '']);
  });
});
