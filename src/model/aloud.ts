// A book heard and a book spoken: what the voice reads from the pages, and what was said into the
// microphone as paragraphs. Pure.
import type { Block, BlockType } from './ast';
import { isBreak } from './book';
import { plain } from '../formats/emphasis';

/** The voices of phones stop or refuse at a few thousand letters; a sentence or two at a time also lets Pause go on close by. */
const MOST = 320;
export function sentences(text: string): string[] {
  const out: string[] = [];
  let now = '';
  for (const s of text.match(/[^.!?…]+(?:[.!?…]+["'”’»)\]]*\s*|$)/gu) ?? [text]) {
    if (now && now.length + s.length > MOST) { out.push(now.trim()); now = ''; }
    now += s;
    while (now.length > MOST * 2) { const cut = now.lastIndexOf(' ', MOST * 2), k = cut > 0 ? cut : MOST * 2; out.push(now.slice(0, k).trim()); now = now.slice(k); }
  }
  if (now.trim()) out.push(now.trim());
  return out;
}
/** What to read from line `from` up to `to`: every word in one voice, chapters by their number and title. */
export function bookCues(blocks: readonly Block[], heads: ReadonlyMap<string, string>, from = 0, to = blocks.length): { blockId: string; who: string; text: string }[] {
  const out: { blockId: string; who: string; text: string }[] = [];
  let skip = false;
  blocks.forEach((b, i) => {
    if (b.type === 'scene') skip = !!b.omitted;
    if (i < from || i >= to || skip || b.type === 'note' || b.type === 'synopsis' || b.type === 'pageBreak' || (b.type === 'transition' && isBreak(b.text))) return;
    const words = plain(b.text).replace(/\s+/g, ' ').trim(), text = b.type === 'scene' ? [heads.get(b.id), words].filter(Boolean).join('. ') : words;
    for (const t of sentences(text)) if (/[\p{L}\p{N}]/u.test(t)) out.push({ blockId: b.id, who: '', text: t });
  });
  return out;
}

const MARKS: [RegExp, string][] = [
  [/\s*\b(?:full stop|period)\b/gi, '.'], [/\s*\bcomma\b/gi, ','], [/\s*\bquestion mark\b/gi, '?'], [/\s*\bexclamation (?:mark|point)\b/gi, '!'], [/\s*\bsemicolon\b/gi, ';'], [/\s*\bcolon\b/gi, ':'],
  [/\s*\b(?:dot dot dot|ellipsis)\b/gi, '…'], [/\s*\b(?:em dash|long dash|dash)\b\s*/gi, '—'], [/\bopen quotes?\b\s*/gi, '“'], [/\s*\b(?:close|end|un)\s?quotes?\b/gi, '”'],
];
function prose(t: string): string {
  let s = t.trim();
  for (const [re, to] of MARKS) s = s.replace(re, to);
  s = s.replace(/\s+([,.?!:;…”])/g, '$1').replace(/^[,.:;\s]+/, '').replace(/\s{2,}/g, ' ');
  return s.replace(/(^|[.?!…]\s+|^“|\s“)(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}
/** "New paragraph", "scene break" and "new chapter" cut what was said; everything else is written as it was heard. */
export function dictateProse(said: string): { type: BlockType; text: string }[] {
  const out: { type: BlockType; text: string }[] = [];
  let type: BlockType = 'action';
  for (const part of said.replace(/\s+/g, ' ').split(/\b(new paragraph|new line|next paragraph|scene break|new scene|new chapter|next chapter)\b[\s.,]*/i)) {
    const word = part.trim().toLowerCase();
    if (/^(?:new|next) (?:paragraph|line)$/.test(word)) { type = 'action'; continue; }
    if (word === 'scene break' || word === 'new scene') { out.push({ type: 'transition', text: '' }); type = 'action'; continue; }
    if (/^(?:new|next) chapter$/.test(word)) { out.push({ type: 'scene', text: '' }); type = 'action'; continue; }
    const text = prose(part);
    if (text) out.push({ type, text });
  }
  return out;
}
