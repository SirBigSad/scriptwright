// Small slips in the text of a book that can be counted: two spaces, straight quotes among curly ones,
// a word twice in a row, a * with no partner, an empty chapter, a chapter much longer than the rest.
// Only facts; nothing here has an opinion about the writing. Pure.
import { editBlock } from './ast';
import type { Block } from './ast';
import { chapterName, chapters, isBreak } from './book';
import { smarten } from './prose';

export type SlipKind = 'spaces' | 'quotes' | 'twice' | 'emphasis' | 'empty-chapter' | 'long';
export interface Slip { blockId: string; i: number; kind: SlipKind; what: string; /** The words around it, and which of them are meant. */ near?: [string, string, string] }

const near = (t: string, a: number, z: number): [string, string, string] => {
  let from = Math.max(0, a - 32), to = Math.min(t.length, z + 32);
  while (from > 0 && from < a && !/\s/.test(t[from - 1])) from++;
  while (to < t.length && to > z && !/\s/.test(t[to])) to--;
  return [`${from ? '…' : ''}${t.slice(from, a)}`, t.slice(a, z), `${t.slice(z, to)}${to < t.length ? '…' : ''}`];
};
/** Two of these in a row are often right ("he had had enough"). */
const FINE = new Set(['had', 'that', 'is', 'ha', 'no', 'very', 'so', 'bye', 'knock', 'tick', 'there', 'now', 'hear', 'nous', 'vous', 'die', 'der', 'das', 'sie']);
const TWICE = /(?<![\p{L}\p{N}’'-])(\p{L}+)[ \n]+\1(?![\p{L}\p{N}’'-])/giu;
const PROSE = new Set<Block['type']>(['action', 'dialogue', 'paren', 'character', 'transition', 'shot', 'scene', 'section']);
const loose = (t: string) => t.replace(/\*{3,}/g, '').replace(/\*\*(\S(.*?\S)?)\*\*/g, '$1').replace(/\*(\S(.*?\S)?)\*/g, '$1');
const middle = (n: number[]): number => { const s = n.slice().sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

/** Whether a book holds straight quotes, curly ones, or both. */
export function quotesIn(blocks: readonly Block[]): { straight: number; curly: number } {
  let straight = 0, curly = 0;
  for (const b of blocks) if (PROSE.has(b.type)) { straight += b.text.match(/["']/g)?.length ?? 0; curly += b.text.match(/[“”‘’„‚]/g)?.length ?? 0; }
  return { straight, curly };
}
/** Everything found, in the order of the book. */
export function checkBook(blocks: readonly Block[]): Slip[] {
  const out: Slip[] = [], q = quotesIn(blocks), mixed = q.straight > 0 && q.curly > 0;
  blocks.forEach((b, i) => {
    if (!PROSE.has(b.type) || !b.text || (b.type === 'transition' && isBreak(b.text))) return;
    const say = (kind: SlipKind, what: string, a: number, z: number) => out.push({ blockId: b.id, i, kind, what, near: near(b.text, a, z) });
    // A line of verse may be set in with spaces.
    if (b.type !== 'paren') for (const m of b.text.matchAll(/(?<=\S) {2,}(?=\S)/g)) say('spaces', 'Two spaces in a row', m.index, m.index + m[0].length);
    if (mixed) { const at = b.text.search(/["']/); if (at >= 0) say('quotes', 'A straight quote; most of the book has curly ones', at, at + 1); }
    for (const m of b.text.matchAll(TWICE)) if (!FINE.has(m[1].toLowerCase())) say('twice', `“${m[1]}” twice in a row`, m.index, m.index + m[0].length);
    if (/\*[\p{L}\d]|[\p{L}\d]\*/u.test(loose(b.text))) { const at = b.text.indexOf('*'); say('emphasis', 'A * with no partner: emphasis that is opened and not closed', at, at + 1); }
  });
  const all = chapters(blocks).filter((c) => !blocks[c.i].omitted);
  for (const c of all) if (!c.words) out.push({ blockId: c.id, i: c.i, kind: 'empty-chapter', what: `${chapterName(c)} has no words yet` });
  const told = all.filter((c) => c.role.role === 'chapter' && c.words > 0), mid = told.length >= 4 ? middle(told.map((c) => c.words)) : 0;
  if (mid) for (const c of told) if (c.words > mid * 2.5 && c.words - mid > 1500) out.push({ blockId: c.id, i: c.i, kind: 'long', what: `${chapterName(c)} has ${c.words.toLocaleString()} words; half of the chapters have under ${Math.round(mid).toLocaleString()}` });
  return out.sort((a, b) => a.i - b.i);
}

/** Every run of spaces inside a line made one. The same list when there is nothing to do. */
export function oneSpace(blocks: Block[]): Block[] {
  let any = false;
  const out = blocks.map((b) => { if (!PROSE.has(b.type) || b.type === 'paren') return b; const text = b.text.replace(/(?<=\S) {2,}(?=\S)/g, ' '); if (text === b.text) return b; any = true; return editBlock(b, { text }); });
  return any ? out : blocks;
}
/** Every straight quote made the one a book prints. */
export function allCurly(blocks: Block[], lang?: string): Block[] {
  let any = false;
  const out = blocks.map((b) => {
    if (!PROSE.has(b.type) || !/["']/.test(b.text)) return b;
    const r = smarten(b.text, 0, b.text.length, lang);
    if (!r || r.text === b.text) return b;
    any = true;
    return editBlock(b, { text: r.text });
  });
  return any ? out : blocks;
}
