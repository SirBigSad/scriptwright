import { describe, expect, it } from 'vitest';
import { editBlock, makeBlock as B } from './ast';
import type { Block } from './ast';
import { bookCues, dictateProse, sentences } from './aloud';
import { MATTER, bookHeads, bookWords, changeBook, chapterNumbers, chapters, countWord, fillMatter, isBreak, joinChapter, pace, placeFor, roleOf, splitChapter, tidyBook } from './book';
import { allCurly, checkBook, oneSpace, quotesIn } from './bookcheck';
import { becomes, cutAt, headingOf, marked, paragraphs, proseBlocks, smarten } from './prose';

/** Types `keys` one after the other, as the editor does: each quote or hyphen may change what stands there. */
function type(keys: string, lang?: string): string {
  let t = '';
  for (const k of keys) { const from = t.length; t += k; t = smarten(t, from, t.length, lang)?.text ?? t; }
  return t;
}
const book = (): Block[] => [B('scene', 'Dedication'), B('character', 'For Ada'), B('section', 'Part One'), B('scene', 'The Harbour'), B('action', 'One two three.'), B('scene', ''), B('action', 'Four five.'), B('scene', 'Epilogue'), B('action', 'Six.')];

describe('chapters', () => {
  it('count themselves; the parts of a book with names of their own do not', () => {
    const b = book();
    expect([...chapterNumbers(b).values()]).toEqual([1, 2]);
    expect(chapters(b).map((c) => [c.no, c.label, c.title, c.words, c.role.place])).toEqual([[0, '', 'Dedication', 2, 'front'], [1, 'Chapter 1', 'The Harbour', 3, 'body'], [2, 'Chapter 2', '', 2, 'body'], [0, '', 'Epilogue', 1, 'body']]);
    expect([...bookHeads(b, 'words').values()].filter(Boolean)).toEqual(['Chapter One', 'Chapter Two']);
    // With no numbers, a chapter without a title still says which one it is.
    expect([...bookHeads(b, 'none').values()].filter(Boolean)).toEqual(['Two']);
    expect([countWord(21), countWord(40), countWord(99)].map((s) => s.toLowerCase())).toEqual(['twenty-one', 'forty', 'ninety-nine']);
  });
  it('count again when one is moved or cut, with nothing stored', () => {
    const b = book(), moved = [...b.slice(0, 3), ...b.slice(5, 7), ...b.slice(3, 5), ...b.slice(7)];
    expect(chapterNumbers(moved).get(b[3].id)).toBe(2);
    expect(chapterNumbers(moved).get(b[5].id)).toBe(1);
  });
  it('split and join are each other’s way back, and lose no word', () => {
    const b = book(), i = 4, s = splitChapter(b, i, 8, B, (x, text) => editBlock(x, { text }))!;
    expect(s.blocks.slice(4, 7).map((x) => [x.type, x.text])).toEqual([['action', 'One two'], ['scene', ''], ['action', 'three.']]);
    expect(bookWords(s.blocks)).toBe(bookWords(b));
    const j = joinChapter(s.blocks, s.id)!;
    expect(j.into).toBe(b[3].id);
    expect(bookWords(j.blocks)).toBe(bookWords(b));
    expect(joinChapter(b, b[0].id)).toBeNull();
  });
  it('pages before and after the story go where readers look for them', () => {
    let b = [B('scene', 'One'), B('action', 'x')];
    for (const name of ['Acknowledgements', 'Epilogue', 'Dedication', 'Copyright', 'Prologue', 'About the author']) {
      const at = placeFor(b, name), i = at ? b.findIndex((x) => x.id === at) : b.length;
      b = [...b.slice(0, i), B('scene', name), B('action', 'x'), ...b.slice(i)];
    }
    expect(b.filter((x) => x.type === 'scene').map((x) => x.text)).toEqual(['Copyright', 'Dedication', 'Prologue', 'One', 'Epilogue', 'Acknowledgements', 'About the author']);
    for (const m of MATTER) expect(roleOf(m.name).role, m.name).not.toBe('chapter');
  });
});

describe('the target', () => {
  it('says what a day means, today included, and never divides by nothing', () => {
    const p = pace(4000, { goal: 10000, due: '2026-01-10' }, '2026-01-05')!;
    expect(p).toMatchObject({ left: 6000, days: 6, perDay: 1000 });
    expect(pace(12000, { goal: 10000, due: '2026-01-10' }, '2026-01-05')!.left).toBe(0);
    expect(pace(1, { goal: 10000, due: '2026-01-01' }, '2026-01-05')!.perDay ?? null).toBeNull();
    expect(pace(5, undefined, '2026-01-05')).toBeNull();
  });
  it('the choices of a book: broken ones are dropped, usual ones left out, empty is nothing', () => {
    expect(tidyBook({ goal: '9', due: 'tomorrow', trim: 'huge', size: 400, courier: 'yes', x: 1 })).toBeUndefined();
    expect(tidyBook({ goal: 80000.4, due: '2026-05-01', trim: '6x9', courier: true })).toEqual({ goal: 80000, due: '2026-05-01', trim: '6x9', courier: true });
    expect(changeBook({ goal: 5 }, { goal: undefined })).toBeUndefined();
  });
});

describe('typing prose', () => {
  it('quotes curl by what stands before them, and hyphens become a dash', () => {
    expect(type('"Oh," she said. "I don\'t. It\'s \'fine\'."')).toBe('“Oh,” she said. “I don’t. It’s ‘fine’.”');
    expect(type('He left--or did he?')).toBe('He left—or did he?');
    expect(type('("So?")')).toBe('(“So?”)');
    expect(type('*"No"*')).toBe('*“No”*');
    expect(type('"Ja"', 'de')).toBe('„Ja“');
  });
  it('shows every letter of the text, marks and all, and nothing of it is ever markup', () => {
    for (const t of ['*a* **b** _c_', '<b onclick=x>*a*</b> & "q"', '2 * 3 * 4', 'snake_case_name', '***both***']) expect(marked(t).replace(/<\/?span[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')).toBe(t);
    expect(marked('<i>*a*')).toMatch(/^&lt;i&gt;<span class="em em-i">/);
    expect(marked('snake_case_name')).not.toContain('span');
  });
  it('a paragraph cut inside slanted words is slanted on both sides', () => {
    expect(cutAt('He *really meant* it', 11)).toEqual(['He *really*', '*meant* it']);
    expect(cutAt('plain words', 5)).toEqual(['plain', ' words']);
  });
  it('knows a chapter and a break when one is typed on a line of its own', () => {
    expect(headingOf('CHAPTER TWELVE: The Pier')).toEqual({ type: 'scene', text: 'The Pier' });
    expect(headingOf('Chapter 3')).toEqual({ type: 'scene', text: '' });
    expect(headingOf('Part Two')!.type).toBe('section');
    expect(headingOf('Chapter and verse, he said.')).toBeNull();
    expect(becomes('* * *')!.type).toBe('transition');
    expect(becomes('Part of him knew.')).toBeNull();
    for (const t of ['', '***', '# ', '⁂']) expect(isBreak(t)).toBe(true);
    expect(isBreak('No.')).toBe(false);
  });
  it('pasted text: lines cut at a width become paragraphs again', () => {
    const a = 'It was a long line that somebody had cut at seventy letters or so, as\nold mail did, and it went on for a while longer than that, with a full\nstop only here.', b = 'And this is the paragraph after it, which is every bit as long as the\nfirst one was.';
    expect(paragraphs(`${a}\n\n${b}`)).toEqual([a.replace(/\n/g, ' '), b.replace(/\n/g, ' ')]);
    expect(paragraphs('One.\nTwo.')).toEqual(['One.', 'Two.']);
    expect(proseBlocks('# The Pier\n\nHe went.\n\n* * *\n\nBack.').map((b) => b.type)).toEqual(['scene', 'action', 'transition', 'action']);
  });
});

describe('the manuscript check', () => {
  it('finds what is certain, and only that', () => {
    const b = [B('scene', 'A'), B('action', 'He went  to the the door. “Yes,” she said, "no".'), B('scene', 'B'), B('scene', 'C'), B('action', 'That that is, had had been: fine.')];
    const kinds = checkBook(b).map((s) => s.kind);
    expect(kinds).toContain('spaces'); expect(kinds).toContain('twice'); expect(kinds).toContain('quotes'); expect(kinds).toContain('empty-chapter');
    expect(quotesIn(b)).toEqual({ straight: 2, curly: 2 });
    expect(checkBook(allCurly(oneSpace(b))).map((s) => s.kind)).not.toEqual(expect.arrayContaining(['spaces']));
    expect(quotesIn(allCurly(b)).straight).toBe(0);
    expect(checkBook([B('scene', 'A'), B('action', 'A clean page. “Nothing,” he said.')])).toEqual([]);
  });
  it('repairs leave clean paragraphs as the very same objects', () => {
    const b = [B('action', 'Clean.'), B('action', 'Two  spaces.')], out = oneSpace(b);
    expect(out[0]).toBe(b[0]); expect(out[1].text).toBe('Two spaces.');
  });
});

describe('a book read aloud and spoken', () => {
  it('reads every word, in pieces a voice can take', () => {
    const long = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    expect(sentences(long).join(' ')).toBe(long);
    expect(Math.max(...sentences(long).map((s) => s.length))).toBeLessThan(400);
    expect(sentences('word '.repeat(400).trim()).join(' ')).toBe('word '.repeat(400).trim());
    const b = book(), q = bookCues([...b, B('note', 'secret'), B('transition', '')], bookHeads(b, 'digits'));
    expect(q.map((x) => x.text)).toEqual(['Dedication', 'For Ada', 'Part One', 'Chapter 1. The Harbour', 'One two three.', 'Chapter 2', 'Four five.', 'Epilogue', 'Six.']);
  });
  it('turns what was said into paragraphs, chapters and breaks', () => {
    expect(dictateProse('she waited comma alone full stop new paragraph open quote well close quote he said full stop scene break new chapter it rained')).toEqual([
      { type: 'action', text: 'She waited, alone.' }, { type: 'action', text: '“Well” he said.' }, { type: 'transition', text: '' }, { type: 'scene', text: '' }, { type: 'action', text: 'It rained' }]);
  });
});

it('a writer’s name goes into the copyright page as it is, whatever signs it has', () => {
  expect(fillMatter('Copyright © {year} {author}', '2026', "A$$ap $& $' $` Lee")).toBe("Copyright © 2026 A$$ap $& $' $` Lee");
  expect([fillMatter('Copyright © {year} {author}', '2026', ''), fillMatter('For ', '2026', '')]).toEqual(['Copyright © 2026', 'For ']);
});
