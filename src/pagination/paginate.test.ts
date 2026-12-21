import { describe, expect, it } from 'vitest';
import { makeBlock } from '../model/ast';
import type { Block } from '../model/ast';
import { eighths, pageStarts, paginate, wrap } from './paginate';
import type { Page } from './paginate';

const B = makeBlock;
const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 9 === 8 ? 'word.' : 'word')).join(' ');
/** n one-line actions: each takes 2 lines (a blank and the line), the first on a page only 1. */
const filler = (n: number) => Array.from({ length: n }, (_, i) => B('action', `Line ${i + 1}.`));
const kinds = (p: Page) => p.rows.map((r) => r.kind);
const lastReal = (p: Page) => [...p.rows].reverse().find((r) => r.kind !== 'blank')!;

describe('wrap', () => {
  it('breaks at spaces and never passes the width', () => {
    const l = wrap(words(40), 35);
    expect(l.every((x) => x.length <= 35)).toBe(true);
    expect(l.join(' ')).toBe(words(40));
  });
  it('cuts a word longer than the line', () => {
    expect(wrap('a'.repeat(70), 60)).toEqual(['a'.repeat(60), 'a'.repeat(10)]);
  });
});

describe('page counting', () => {
  it('fits 54 lines on US Letter and 58 on A4', () => {
    // 27 one-line actions = 1 + 26 * 2 = 53 lines; the 28th needs 2 more and goes over.
    const blocks = filler(28);
    const l = paginate(blocks);
    expect(l.pages.length).toBe(2);
    expect(l.pages[0].rows.length).toBe(53);
    expect(paginate(filler(29), { paper: 'a4' }).pages[0].rows.length).toBe(57);
    expect(l.start.get(blocks[27].id)).toBe(2);
  });

  it('is the same every time', () => {
    const blocks = [...filler(40), B('character', 'MAYA'), B('dialogue', words(300)), ...filler(30)];
    expect(JSON.stringify(paginate(blocks).pages)).toBe(JSON.stringify(paginate(blocks).pages));
  });

  it('never leaves a scene heading alone at the foot of a page', () => {
    for (let n = 20; n <= 27; n++) {
      const head = B('scene', 'INT. DINER - NIGHT');
      const l = paginate([...filler(n), head, B('action', words(30)), ...filler(5)]);
      for (const p of l.pages) expect(lastReal(p).kind, `with ${n} lines before`).not.toBe('scene');
      // The heading always has at least two lines of its scene under it on its page.
      const pg = l.pages[l.start.get(head.id)! - 1];
      const at = pg.rows.findIndex((r) => r.blockId === head.id);
      expect(pg.rows.slice(at + 1).filter((r) => r.kind !== 'blank').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('never leaves a cue alone at the foot of a page', () => {
    for (let n = 22; n <= 27; n++) {
      const l = paginate([...filler(n), B('character', 'MAYA'), B('dialogue', words(12)), ...filler(3)]);
      for (const p of l.pages) expect(lastReal(p).kind).not.toBe('character');
    }
  });

  it('splits a long speech with (MORE) and NAME (CONT\'D)', () => {
    const cue = B('character', 'MAYA');
    const speech = B('dialogue', words(200));
    const l = paginate([...filler(20), cue, speech, ...filler(2)]);
    expect(l.pages.length).toBe(2);
    const p1 = l.pages[0], p2 = l.pages[1];
    expect(lastReal(p1)).toMatchObject({ kind: 'more', text: '(MORE)' });
    expect(p2.rows[0]).toMatchObject({ kind: 'character', text: "MAYA (CONT'D)", blockId: cue.id });
    // At least two lines of dialogue on each side, and nothing lost.
    const d1 = p1.rows.filter((r) => r.blockId === speech.id), d2 = p2.rows.filter((r) => r.blockId === speech.id);
    expect(d1.length).toBeGreaterThanOrEqual(2);
    expect(d2.length).toBeGreaterThanOrEqual(2);
    expect([...d1, ...d2].map((r) => r.text).join(' ')).toBe(words(200));
    // The break falls at a sentence end.
    expect(d1[d1.length - 1].text).toMatch(/\.$/);
    expect(l.split.get(speech.id)).toBe(2);
  });

  it('moves a speech whole when it cannot keep two lines on each side', () => {
    const cue = B('character', 'MAYA');
    const l = paginate([...filler(26), cue, B('dialogue', words(20))]);
    expect(l.start.get(cue.id)).toBe(2);
    expect(kinds(l.pages[0])).not.toContain('more');
  });

  it('splits a long action at a sentence end', () => {
    const a = B('action', words(160));
    const l = paginate([...filler(22), a]);
    const p1 = l.pages[0].rows.filter((r) => r.blockId === a.id), p2 = l.pages[1].rows.filter((r) => r.blockId === a.id);
    expect(p1.length).toBeGreaterThanOrEqual(2);
    expect(p2.length).toBeGreaterThanOrEqual(2);
    expect(p1[p1.length - 1].text).toMatch(/\.$/);
  });

  it('measures both columns of a dual dialogue together and never splits it', () => {
    const g = 'g1';
    const dual: Block[] = [
      B('character', 'MAYA', { dualGroup: g, dualSide: 'L' }), B('dialogue', words(8), { dualGroup: g, dualSide: 'L' }),
      B('character', 'JO', { dualGroup: g, dualSide: 'R' }), B('paren', 'over her', { dualGroup: g, dualSide: 'R' }), B('dialogue', words(40), { dualGroup: g, dualSide: 'R' }),
    ];
    const l = paginate([...filler(3), ...dual, ...filler(2)]);
    const rows = l.pages[0].rows.filter((r) => r.kind === 'dual');
    // The right column is the taller one and sets the height.
    expect(rows.length).toBe(1 + 1 + wrap(words(40), 28).length);
    expect(rows[0].l).toMatchObject({ kind: 'character', text: 'MAYA' });
    expect(rows[0].r).toMatchObject({ kind: 'character', text: 'JO' });
    expect(rows[1].r).toMatchObject({ kind: 'paren', text: '(over her)' });
    expect(rows[rows.length - 1].l).toBeNull();
    // Too tall for what is left of the page: the whole pair goes over.
    const l2 = paginate([...filler(24), ...dual]);
    expect(l2.pages[0].rows.some((r) => r.kind === 'dual')).toBe(false);
    expect(l2.pages[1].rows.filter((r) => r.kind === 'dual').length).toBe(rows.length);
    for (const b of dual) expect(l2.start.get(b.id)).toBe(2);
  });

  it('never starts a page with a transition', () => {
    for (let n = 24; n <= 27; n++) {
      const l = paginate([...filler(n), B('transition', 'CUT TO:'), B('scene', 'INT. NEXT - DAY'), B('action', 'More.')]);
      for (const p of l.pages) expect(p.rows[0].kind).not.toBe('transition');
    }
  });

  it('obeys a page break block and skips unprinted blocks', () => {
    const l = paginate([B('action', 'One.'), B('note', 'not printed'), B('section', 'Act One'), B('pageBreak'), B('action', 'Two.')]);
    expect(l.pages.map((p) => p.rows.length)).toEqual([1, 1]);
  });

  it('adds (CONT\'D) to a cue when the same person goes on', () => {
    const blocks = [B('scene', 'INT. A'), B('character', 'MAYA'), B('dialogue', 'One.'), B('action', 'She waits.'), B('character', 'MAYA'), B('dialogue', 'Two.')];
    const texts = paginate(blocks).pages[0].rows.filter((r) => r.kind === 'character').map((r) => r.text);
    expect(texts).toEqual(['MAYA', "MAYA (CONT'D)"]);
    expect(paginate(blocks, { contd: false }).pages[0].rows.filter((r) => r.kind === 'character').map((r) => r.text)).toEqual(['MAYA', 'MAYA']);
  });

  it('keeps locked pages and puts overflow on A-pages', () => {
    const blocks = filler(90);
    const first = paginate(blocks);
    expect(first.pages.map((p) => p.label)).toEqual(['1', '2', '3', '4']);
    const lock = pageStarts(first);
    // Write 20 new lines into page 2.
    const at = blocks.findIndex((b) => b.id === lock[1]) + 3;
    const grown = [...blocks.slice(0, at), ...filler(20), ...blocks.slice(at)];
    const l = paginate(grown, { lock });
    expect(l.pages.map((p) => p.label)).toEqual(['1', '2', '2A', '3', '4']);
    // Page 3 still starts with the block it started with.
    const p3 = l.pages.find((p) => p.label === '3')!;
    expect(p3.rows[0].blockId).toBe(lock[2]);
  });

  it('counts the lines each block uses', () => {
    const blocks = [B('scene', 'INT. A'), B('action', 'One.'), B('character', 'MAYA'), B('dialogue', 'Hi.')];
    const l = paginate(blocks);
    expect(blocks.map((b) => l.used.get(b.id))).toEqual([1, 2, 2, 1]);
    expect(eighths(7)).toBe('1/8');
    expect(eighths(54 + 27)).toBe('1 4/8');
  });

  it('lays out 120 pages quickly', () => {
    const blocks: Block[] = [];
    for (let s = 0; s < 240; s++) {
      blocks.push(B('scene', `INT. PLACE ${s} - DAY`), B('action', words(35)));
      for (let k = 0; k < 4; k++) blocks.push(B('character', k % 2 ? 'MAYA' : 'JO'), B('dialogue', words(18)));
    }
    paginate(blocks);
    const t = performance.now();
    const l = paginate(blocks);
    const ms = performance.now() - t;
    expect(l.pages.length).toBeGreaterThan(100);
    expect(ms).toBeLessThan(60);
  });

  it('locking pages over a forced page break adds no empty page', () => {
    const blocks = [makeBlock('scene', 'INT. A - DAY'), makeBlock('action', 'One.'), makeBlock('pageBreak', ''), makeBlock('scene', 'INT. B - DAY'), makeBlock('action', 'Two.')];
    const free = paginate(blocks);
    const locked = paginate(blocks, { lock: pageStarts(free) });
    expect(locked.pages.map((p) => p.label)).toEqual(['1', '2']);
    expect(locked.pages.every((p) => p.rows.length > 0)).toBe(true);
  });
});

describe('found by review', () => {
  const blk = (id: string, type: Block['type'], text: string, extra: Partial<Block> = {}): Block => ({ id, type, text, rev: 1, updatedAt: '', deviceId: 'd', ...extra });
  const wide = (n: number) => Array.from({ length: n }, () => 'x'.repeat(59)).join(' ');
  const lastKind = (p: Page) => p.rows.filter((r) => r.kind !== 'blank').pop()?.kind;
  it('a paragraph or a speech longer than two pages is split as often as it takes', () => {
    const a = paginate([blk('f', 'action', wide(10)), blk('a', 'action', wide(150))]);
    expect(a.pages.every((p) => p.rows.length <= 54)).toBe(true);
    expect(a.pages.flatMap((p) => p.rows).filter((r) => r.blockId === 'a').length).toBe(150);
    const t = paginate([blk('f', 'action', wide(10)), blk('c', 'character', 'BOB'), blk('d', 'dialogue', Array(150).fill('y'.repeat(34)).join(' '))]);
    expect(t.pages.every((p) => p.rows.length <= 54)).toBe(true);
    expect(t.pages.flatMap((p) => p.rows).filter((r) => r.blockId === 'd').length).toBe(150);
    expect(t.pages.slice(0, -1).every((p) => lastKind(p) === 'more')).toBe(true);
    expect(t.pages.slice(1).every((p) => p.rows[0].text === "BOB (CONT'D)")).toBe(true);
    // Even one that starts the script.
    expect(paginate([blk('a', 'action', wide(150))]).pages.map((p) => p.rows.length)).toEqual([54, 54, 42]);
  });
  it('a heading never ends a page, whatever follows it', () => {
    for (let fill = 40; fill <= 53; fill++) {
      for (const lines of [1, 2, 3, 4, 5]) {
        const L = paginate([blk('f', 'action', wide(fill)), blk('h', 'scene', 'INT. ROOM - DAY'), blk('a', 'action', wide(lines))]);
        expect(L.pages.map(lastKind)).not.toContain('scene');
      }
      const T = paginate([blk('f', 'action', wide(fill)), blk('h', 'scene', 'INT. ROOM - DAY'), blk('c', 'character', 'BOB'), blk('d', 'dialogue', Array(3).fill('y'.repeat(34)).join(' '))]);
      expect(T.pages.map(lastKind)).not.toContain('scene');
      expect(T.pages.every((p) => p.rows.length <= 54)).toBe(true);
    }
  });
  it('an omitted scene stays hidden when a locked page starts inside it', () => {
    const blocks = [blk('h1', 'scene', 'INT. A'), blk('a1', 'action', wide(40)), blk('h2', 'scene', 'INT. B'), ...Array.from({ length: 10 }, (_, i) => blk(`b${i}`, 'action', `${wide(2)} SECRET${i}`)), blk('h3', 'scene', 'INT. C'), blk('a3', 'action', 'end')];
    const lock = pageStarts(paginate(blocks));
    expect(lock.length).toBeGreaterThan(1);
    const L = paginate(blocks.map((b) => (b.id === 'h2' ? { ...b, omitted: true } : b)), { lock });
    const text = L.pages.flatMap((p) => p.rows.map((r) => r.text)).join('|');
    expect(text).not.toContain('SECRET');
    expect(text).toContain('OMITTED');
    expect(text).toContain('INT. C');
  });
  it('asterisks and underscores that are not emphasis print as typed', () => {
    const p = (t: string) => paginate([blk('a', 'action', t)]).pages[0].rows.map((r) => r.text).join(' ');
    expect(p('What the f*** is this s***?')).toBe('What the f*** is this s***?');
    expect(p('2 * 3 * 4')).toBe('2 * 3 * 4');
    expect(p('my_file_name')).toBe('my_file_name');
    expect(p('He *really* means **it**, _now_.')).toBe('He really means it, now.');
  });
});
