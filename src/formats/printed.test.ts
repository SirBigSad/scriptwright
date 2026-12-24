// Bold, italic and underline read back onto the printed lines, as the page view shows them.
import { describe, expect, it } from 'vitest';
import { makeBlock as B } from '../model/ast';
import { PROFILES } from '../model/formats';
import { paginate } from '../pagination/paginate';
import { lookOf } from './printed';

const rows = (blocks: ReturnType<typeof B>[], format: 'screenplay' | 'comic' = 'screenplay') => {
  const P = PROFILES[format], { pages } = paginate(blocks, { format }), look = lookOf(pages, blocks, P);
  return pages.flatMap((p) => p.rows).filter((r) => r.text).map((r) => ({ text: r.text, look: look.get(r)?.map(String).join('') }));
};
describe('the look of a printed line', () => {
  it('has one mark for every letter, and none where nothing is marked', () => {
    const [plain, bold] = rows([B('action', 'Nothing here.'), B('action', 'A **bold** and *slanted* word.')]);
    expect(plain.look).toBeUndefined();
    expect(bold.text).toBe('A bold and slanted word.');
    expect(bold.look).toBe('001111000002222222000000');
  });
  it('goes on over a line break, in its own column', () => {
    const got = rows([B('action', `${'word '.repeat(11)}**${'heavy '.repeat(6).trim()}** end.`)]);
    expect(got.length).toBeGreaterThan(1);
    for (const r of got) { expect(r.look).toHaveLength(r.text.length); [...r.text].forEach((c, k) => { if (/[hvy]/.test(c)) expect(r.look![k], `${r.text} ${k}`).toBe('1'); }); }
    expect(got.at(-1)!.look!.endsWith('0000')).toBe(true);
  });
  it('leaves a counted heading plain: its letters are not the writer’s', () => {
    expect(rows([B('scene', '**Dawn**'), B('action', '*Rain.*')], 'comic').map((r) => r.look)).toEqual([undefined, '22222']);
  });
});
