// A book from a Word or a text file. Its chapters are found by the headings the file marks as such, or
// by lines that say what they are ("Chapter One", "Prologue", a number alone). Nothing is made here: the
// writer sees what was found first (ReadSheet.tsx), and every word of the file is counted against the
// words of the book. Pure.
import { makeBlock } from '../model/ast';
import type { Block, BlockType } from '../model/ast';
import { chapters, isBreak, roleOf } from '../model/book';
import { headingOf, paragraphs } from '../model/prose';
import { fromRuns, joinRuns } from '../formats/emphasis';
import { countWords as count, openDocx, readParas } from '../formats/docx';
import type { ReadPara } from '../formats/docx';

export type How = 'styles' | 'words' | 'numbers' | 'none';
interface Line { text: string; /** The level of a heading style, 1 to 6. */ level?: number; set?: BlockType; page?: boolean; centre?: boolean; plain: string }
/** `numbers`: words of headings that are left to the app, which counts chapters itself ("Chapter Four"). */
export interface Way { how: How; blocks: Block[]; chapters: number; numbers: number }
export interface BookRead {
  title: string; author: string; contact: string;
  /** Each way its chapters can be told apart, the likeliest first, with what it gives. */
  ways: Way[];
  /** Words in the file, and those that are not in the text of the book: the title page and the page headings. */
  words: number; aside: string[];
  /** Footnotes and endnotes, which stand as notes beside the text. */
  notes?: number;
}
/** A heading's text without the number the app counts for itself. */
const title = (t: string): string => { const h = headingOf(t); return h?.type === 'scene' ? h.text : t.replace(/^\s*\d{1,3}\s*[.):–—-]\s+(?=\S)/, '').replace(/^\s*\d{1,3}\s*\.?\s*$/, ''); };
const NUMBER = /^\s*(\d{1,3}|[IVXLC]{1,7})\s*\.?\s*$/;

const textOf = (p: ReadPara, heading: boolean): string => {
  const runs = p.runs.map((r) => ({ ...r, text: r.text.replace(/[\t\u00a0]/g, ' ') }));
  return (heading ? runs.map((r) => r.text).join('') : fromRuns(joinRuns(runs))).replace(/ {2,}/g, (m) => (heading ? ' ' : m)).trim();
};
/** The paragraphs of a Word file as lines of a book. */
function wordLines(paras: readonly ReadPara[]): { lines: Line[]; title: string; author: string; contact: string; aside: string[] } {
  const out: Line[] = [], aside: string[] = [], meta = { title: '', author: '', contact: '' }, details: string[] = [];
  for (const p of paras) {
    if (p.note) { const t = textOf(p, false).replace(/\n/g, ' '); if (t) out.push({ text: t, plain: t, set: 'note' }); continue; }
    const name = p.styleName, m = /^heading ([1-6])$/.exec(name) ?? /^(?:chapter|part)(?: (?:title|heading|name))?$/.exec(name), level = m ? (m[1] ? Number(m[1]) : name.startsWith('part') ? 1 : 2) : undefined;
    const text = textOf(p, level !== undefined), plain = p.text.replace(/\s+/g, ' ').trim();
    if (/^(?:title|subtitle|contact details)$/.test(name) && !out.some((l) => l.text)) {
      if (plain) aside.push(plain);
      if (name === 'title') meta.title ||= plain; else if (name === 'subtitle') { if (/^by /i.test(plain)) meta.author = plain.slice(3); } else if (plain && !/^about [\d,]+ words$/.test(plain)) details.push(plain);
      continue;
    }
    if (/^toc |^table of contents/.test(name)) { if (plain) aside.push(plain); continue; }
    // A line break inside a heading parts the number from the title; inside a paragraph it starts another.
    const parts = level !== undefined ? [text] : text.split('\n');
    parts.forEach((t, k) => out.push({
      text: t.trim(), plain: t.trim(), ...(level !== undefined ? { level } : {}), ...(p.pageBreak && !k ? { page: true } : {}), ...(p.jc === 'center' ? { centre: true } : {}),
      ...(/quote|block text|letter/.test(name) ? { set: 'dialogue' as const } : /verse|poem|poetry|lyric/.test(name) ? { set: 'paren' as const } : /scene break|ornament/.test(name) ? { set: 'transition' as const } : {}),
    }));
  }
  if (details.length) { if (!meta.author) meta.author = details[0]; meta.contact = details.filter((d) => d !== meta.author).join('\n'); }
  return { lines: out, ...meta, aside };
}

function build(lines: readonly Line[], how: How): { blocks: Block[]; numbers: number } {
  const out: Block[] = [], put = (type: BlockType, text: string, from = text) => { numbers += count(from) - count(text); out.push(makeBlock(type, text)); };
  let numbers = 0;
  const levels = lines.filter((l) => l.level && l.text), low = Math.min(9, ...levels.map((l) => l.level!)), next = Math.min(9, ...levels.filter((l) => l.level! > low).map((l) => l.level!));
  // Two levels of headings, where the higher one is rarer or says "Part": the higher one is the parts of the book.
  const highs = levels.filter((l) => l.level === low), seconds = levels.filter((l) => l.level === next);
  const parts = how === 'styles' && highs.length > 0 && seconds.length > highs.length && highs.some((l) => /^(?:part|book)\b/i.test(l.text)), top = parts ? next : low;
  let titled = false;
  lines.forEach((l, i) => {
    if (!l.text) return;
    const flat = l.text.replace(/\s*\n\s*/g, ': ').replace(/:{2,}/g, ':').trim();
    if (how === 'styles' && l.level) {
      if (parts && l.level === low && !(roleOf(flat).role !== 'chapter')) put('section', flat);
      else if (l.level <= top) { const [a, ...b] = l.text.split('\n').map((x) => x.trim()).filter(Boolean); put('scene', b.length ? title(b.join(' ')) || title(a) : title(flat), l.text); titled = true; }
      else put('shot', flat);
      return;
    }
    const bare = l.text.replace(/[*_]/g, '').trim(), h = how === 'none' || l.set ? null : headingOf(bare);
    if (h) { put(h.type, h.text, bare); titled = h.type === 'section' || !!h.text; return; }
    if (how === 'numbers' && NUMBER.test(bare)) { put('scene', '', bare); titled = false; return; }
    const last = out[out.length - 1];
    // "CHAPTER ONE" on one line and its title on the next: a short line that ends like no sentence does.
    if (how !== 'none' && last?.type === 'scene' && !last.text && !titled && !l.set && bare.length <= 60 && !/[.!?…”"’,;:]$/.test(bare) && count(bare) <= 9 && (l.centre || lines[i + 1]?.text === '' || bare === bare.toUpperCase()) && lines.slice(i + 1).some((x) => x.text)) { out[out.length - 1] = { ...last, text: bare }; titled = true; return; }
    if (l.set === 'transition' || isBreak(l.text)) { put('transition', ''); return; }
    if (l.page && out.length && last?.type !== 'scene' && last?.type !== 'section' && how === 'none') put('pageBreak', '');
    if (l.set) put(l.set, l.text); else if (l.centre && bare.length < 90) put('character', l.text); else put('action', l.text);
  });
  return { blocks: out, numbers };
}
/** Whether numbers standing alone run 1, 2, 3: then they are chapters, and not a year or a page. */
const runOf = (lines: readonly Line[]): boolean => { let n = 0; for (const l of lines) { const m = /^\s*(\d{1,3})\s*\.?\s*$/.exec(l.plain.replace(/[*_]/g, '')); if (m) { if (Number(m[1]) !== n + 1) return false; n++; } } if (n > 1) return true; const roman = lines.filter((l) => /^\s*[IVXLC]{1,7}\s*\.?\s*$/.test(l.plain)); return roman.length > 1 && /^I\b/.test(roman[0].plain.trim()) && /^II\b/.test(roman[1].plain.trim()); };

function sorted(lines: Line[], more: { title: string; author: string; contact: string; aside: string[] }): BookRead {
  // White space at the start belongs to the file, not to the book.
  while (lines.length && !lines[0].text) lines.shift();
  // A heading at the very top that stands above all the others is the name of the book.
  const levels = lines.filter((l) => l.level && l.text), top = lines[0], low = Math.min(...levels.map((l) => l.level!));
  if (levels.length > 2 && top?.level === low && !headingOf(top.plain) && levels.every((l) => l === top || l.level! > low || /^(?:part|book)\b/i.test(l.text)) && lines.some((l) => !l.level && l.text)) {
    more = { ...more, title: top.plain.replace(/\s*\n\s*/g, ' ').slice(0, 200), aside: [...more.aside, top.plain] };
    lines.shift();
  }
  // "by Ann Quill" at the very top, alone or under a line that can only be the title.
  const full = lines.filter((l) => l.text).slice(0, 3), by = (l: Line | undefined) => /^by\s+(\p{Lu}[^.!?,;:“”"]{1,60})$/iu.exec(l?.plain ?? ''), under = full.length > 2 && !by(full[0]) && !full[0].level && !full[0].set && full[0].plain.length <= 80 && !/[.!?…,;:”"]$/.test(full[0].plain) && !headingOf(full[0].plain) && by(full[1]), head = by(full[0]) || under;
  if (head && !lines.slice(0, lines.indexOf(full[under ? 1 : 0])).some((l) => l.level)) {
    more = { ...more, author: more.author || head[1].trim(), ...(under ? { title: full[0].plain } : {}), aside: [...more.aside, ...full.slice(0, under ? 2 : 1).map((l) => l.plain)] };
    lines.splice(0, lines.indexOf(full[under ? 1 : 0]) + 1);
  }
  const ways: BookRead['ways'] = [], add = (how: How) => { const { blocks, numbers } = build(lines, how), n = chapters(blocks).length; if (how === 'none' || n) ways.push({ how, blocks: blocks[0] && blocks[0].type !== 'scene' && blocks[0].type !== 'section' && how === 'none' ? [makeBlock('scene', ''), ...blocks] : blocks, numbers, chapters: how === 'none' ? 1 : n }); };
  if (lines.some((l) => l.level)) add('styles');
  if (runOf(lines)) add('numbers');
  if (lines.some((l) => !l.set && headingOf(l.plain))) add('words');
  add('none');
  // One heading in a whole book is more likely its title; a way that finds more goes first.
  ways.sort((a, b) => Number(a.how === 'none') - Number(b.how === 'none') || Number(a.chapters < 2) - Number(b.chapters < 2));
  return { ...more, ways, words: lines.reduce((n, l) => n + count(l.text), 0) };
}
/** Whether a Word file is more likely a book than a script: paragraphs of prose, or chapter headings, and none of the styles of a script. */
export function proseDocx(bytes: Uint8Array): boolean {
  const paras = readParas(bytes).filter((p) => !p.note), chapter = (p: ReadPara) => /^heading \d$/.test(p.styleName) || headingOf(p.text)?.type === 'scene';
  if (paras.some((p) => /^(?:scene heading|character|dialogue|parenthetical|transition|shot|action|script .*)$/.test(p.styleName))) return false;
  return looksProse(paras.map((p) => p.text.trim()).filter(Boolean).join('\n\n')) || (paras.filter(chapter).length > 1 && !paras.some((p) => /^\s*(?:INT|EXT|EST|I\/E)[. ]/i.test(p.text)));
}
export function readBookDocx(bytes: Uint8Array, name: string): BookRead {
  const { paras, lost, apart } = openDocx(bytes), { lines, ...more } = wordLines(paras), notes = lines.filter((l) => l.set === 'note').length;
  if (!lines.some((l) => l.text)) throw new Error('No writing could be found in that Word file.');
  const r = sorted(lines, { ...more, title: more.title || name });
  // Words of the file that could not be read at all count as words with no place.
  return { ...r, words: r.words + lost, aside: [...r.aside, ...apart], ...(notes ? { notes } : {}) };
}
export function readBookText(text: string, name: string): BookRead {
  const lines: Line[] = [];
  // Each paragraph with an empty line after it, so that a title under "Chapter One" is known to stand alone.
  for (const p of paragraphs(text)) {
    const h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(p), q = /^>\s?(.+)$/.exec(p);
    const t = (h ? h[2] : q && !/<$/.test(p) ? q[1] : p).replace(/^(\s*\d+)\\(?=[.)])/, '$1').replace(/\\([\\`[\]<>#+~-])/g, '$1');
    lines.push({ text: t, plain: t, ...(h ? { level: h[1].length } : {}), ...(q && !/<$/.test(p) ? { set: 'dialogue' as const } : {}) }, { text: '', plain: '' });
  }
  if (!lines.length) throw new Error('There are no words in that file.');
  const lost = count(text) - lines.reduce((n, l) => n + count(l.text), 0), r = sorted(lines, { title: name, author: '', contact: '', aside: [] });
  return lost > 0 ? { ...r, words: r.words + lost } : r;
}
/** Whether a text file is more likely prose than a screenplay: hardly any headings like "INT. KITCHEN", and paragraphs of sentences. */
export function looksProse(text: string): boolean {
  if (/^\s*(?:INT|EXT|EST|I\/E)[. ]/im.test(text) || /^Title:/im.test(text.slice(0, 200))) return false;
  const p = paragraphs(text);
  return p.some((l) => headingOf(l)?.type === 'scene') || p.filter((l) => count(l) > 25).length >= Math.max(2, p.length * 0.15);
}
/**
 * Words of the file that are neither in the book nor in a heading's own number: every word the file
 * holds is counted, also in tables, text boxes and footnotes, before anything is made of them.
 */
export const missing = (read: BookRead, way: Way): number => read.words - way.numbers - way.blocks.reduce((n, b) => n + count(b.text), 0);
