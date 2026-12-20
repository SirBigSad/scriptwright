import { describe, expect, it } from 'vitest';
import { makeBlock as B } from './ast';
import { normalizeDual, toggleDual } from './dual';

const sides = (bs: { dualSide?: string }[]) => bs.map((b) => b.dualSide ?? '-').join('');

describe('dual dialogue', () => {
  const base = () => [B('action', 'x'), B('character', 'MAYA'), B('dialogue', 'Mine.'), B('character', 'JO'), B('paren', '(over)'), B('dialogue', 'Yours.'), B('action', 'y')];
  it('pairs a speech with the one before it', () => {
    const r = toggleDual(base(), 5)!;
    expect(sides(r.blocks)).toBe('-LLRRR-');
    expect(new Set(r.blocks.filter((b) => b.dualGroup).map((b) => b.dualGroup)).size).toBe(1);
  });
  it('pairs with the one after when nothing is before', () => {
    expect(sides(toggleDual(base(), 1)!.blocks)).toBe('-LLRRR-');
  });
  it('adds a right-hand cue when the speech stands alone', () => {
    const r = toggleDual([B('character', 'MAYA'), B('dialogue', 'Mine.'), B('action', 'y')], 1)!;
    expect(sides(r.blocks)).toBe('LLR-');
    expect(r.caret).toBe(2);
  });
  it('switches off again', () => {
    const on = toggleDual(base(), 5)!.blocks;
    const off = toggleDual(on, 2)!;
    expect(off.on).toBe(false);
    expect(sides(off.blocks)).toBe('-------');
  });
  it('does nothing outside a speech', () => {
    expect(toggleDual(base(), 0)).toBeNull();
  });
  it('drops the marks when the pair is broken up', () => {
    const on = toggleDual(base(), 5)!.blocks;
    expect(normalizeDual(on)).toBe(on);
    const broken = [...on.slice(0, 3), B('action', 'between'), ...on.slice(3)];
    expect(sides(normalizeDual(broken))).toBe('--------');
    const halfGone = on.filter((_, k) => k !== 3);
    expect(sides(normalizeDual(halfGone))).toBe('------');
  });
});
