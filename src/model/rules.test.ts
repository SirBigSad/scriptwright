import { describe, expect, it } from 'vitest';
import { makeBlock } from './ast';
import { charName, contd, cycle, heading, scenes, speechAt, suggest, tab } from './rules';

const B = makeBlock;

describe('writing rules', () => {
  it('Tab follows the screenwriting habits', () => {
    expect(tab('action', true, false)).toEqual({ set: 'character' });
    expect(tab('character', false, false)).toEqual({ add: 'paren' });
    expect(tab('dialogue', true, false)).toEqual({ set: 'paren' });
    expect(tab('character', false, true)).toEqual({ set: 'action' });
  });
  it('the pill ring goes round', () => {
    expect(cycle('transition', 1)).toBe('scene');
    expect(cycle('scene', -1)).toBe('transition');
  });
  it('reads names and headings', () => {
    expect(charName('Maya (V.O.) (CONT\'D)')).toBe('MAYA');
    expect(heading('int. diner - kitchen - night')).toEqual({ pre: 'INT.', place: 'DINER - KITCHEN', time: 'NIGHT' });
  });
  it('numbers scenes, and letters new ones once numbers are locked', () => {
    const free = [B('scene', 'INT. A'), B('action', 'x'), B('scene', 'INT. B')];
    expect(scenes(free).map((s) => s.n)).toEqual(['1', '2']);
    const locked = [B('scene', 'NEW'), B('scene', 'A', { sceneNumber: '1' }), B('scene', 'NEW'), B('scene', 'NEW'), B('scene', 'B', { sceneNumber: '2' })];
    expect(scenes(locked).map((s) => s.n)).toEqual(['A1', '1', '1A', '1B', '2']);
  });
  it('offers names, places and times', () => {
    const blocks = [B('scene', 'INT. DINER - DAY'), B('character', 'MAYA'), B('dialogue', 'Hi.'), B('character', 'JO'), B('dialogue', 'Hi.'), B('character', '')];
    expect(suggest(blocks, 5).map((s) => s.text)).toEqual(['MAYA', 'JO']);
    const b2 = [...blocks, B('scene', 'INT. ')];
    expect(suggest(b2, 6).map((s) => s.label)).toContain('DINER');
    const b3 = [...blocks, B('scene', 'INT. DINER - N')];
    expect(suggest(b3, 6).map((s) => s.text)).toEqual(['INT. DINER - NIGHT']);
  });
  it('marks (CONT\'D) only when the same person goes on', () => {
    const blocks = [B('scene', 'INT. A'), B('character', 'MAYA'), B('dialogue', 'One.'), B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Two.'), B('character', 'JO'), B('dialogue', 'Three.')];
    expect([...contd(blocks)]).toEqual([blocks[4].id]);
  });
  it('finds the speech a line belongs to', () => {
    const blocks = [B('action', 'x'), B('character', 'MAYA'), B('paren', '(low)'), B('dialogue', 'Hi.'), B('action', 'y')];
    expect(speechAt(blocks, 3)).toEqual([1, 4]);
    expect(speechAt(blocks, 0)).toBeNull();
  });
});
