// Prose as it is typed: curly quotes and dashes, how *emphasis* is shown in the line, and plain text
// or a pasted page into paragraphs, chapters and breaks. Pure.
import { makeBlock } from './ast';
import type { Block, BlockType } from './ast';
import { isBreak, roleOf } from './book';

// ---------- quotes and dashes ----------
/** The marks a language opens and closes speech with. Everything not here uses the English ones. */
const MARKS: Record<string, [string, string, string, string]> = { de: ['„', '“', '‚', '‘'], cs: ['„', '“', '‚', '‘'], pl: ['„', '”', '‚', '’'], ro: ['„', '”', '‚', '’'], hu: ['„', '”', '‚', '’'], sv: ['”', '”', '’', '’'], fi: ['”', '”', '’', '’'] };
const ENGLISH: [string, string, string, string] = ['“', '”', '‘', '’'];
export const marksOf = (lang?: string): [string, string, string, string] => MARKS[(lang ?? 'en').slice(0, 2)] ?? ENGLISH;
/** Words that begin with a missing letter: 'tis, 'em, '90s. The mark there is an apostrophe, not an opening one. */
const CLIPPED = /^(?:tis|twas|twere|twill|em|til|till|cause|cos|bout|round|neath|nuff|n|kay|scuse|sup|\d\ds?)$/i;
/** Whether a quote put after `before` opens speech rather than closes it. After a dash it depends: “I was—” closes what is still open. */
function opens(before: string, open: string, close: string): boolean {
  if (/[—–-][*_]*$/.test(before)) return open === close || before.lastIndexOf(open) <= before.lastIndexOf(close);
  return /(?:^|[\s([{/“‘„‚«])[*_]*$/.test(before);
}

/**
 * Straight quotes and double hyphens between `from` and `to` made into the marks a book prints.
 * Answers the new text and where the caret goes, or null when there is nothing to change.
 */
export function smarten(text: string, from: number, to: number, lang?: string): { text: string; caret: number } | null {
  const [open, close, open1, close1] = marksOf(lang);
  let out = text.slice(0, from), changed = false;
  for (let k = from; k < to; k++) {
    const c = text[k];
    if (c === '"') { out += opens(out, open, close) ? open : close; changed = true; }
    else if (c === "'") {
      const word = /^[\p{L}\p{N}]+/u.exec(text.slice(k + 1))?.[0] ?? '';
      if (opens(out, open1, close1)) out += CLIPPED.test(word) ? '’' : open1;
      // Between letters it is always an apostrophe; where a language closes with another mark, only what is open is closed with it.
      else out += close1 !== '’' && !word && out.lastIndexOf(open1) > out.lastIndexOf(close1) ? close1 : '’';
      changed = true;
    } else if (c === '-' && /(?:^|[^-—])-$/.test(out)) { out = `${out.slice(0, -1)}—`; changed = true; }
    else out += c;
  }
  // The word just ended by a space or a mark was a clipped one: ‘tis becomes ’tis.
  const m = /(^|[\s(“])‘([\p{L}\p{N}]+)([\s.,;:!?”])$/u.exec(out);
  if (m && CLIPPED.test(m[2])) { out = `${out.slice(0, m.index + m[1].length)}’${out.slice(m.index + m[1].length + 1)}`; changed = true; }
  return changed ? { text: out + text.slice(to), caret: out.length } : null;
}

// ---------- emphasis shown in the line ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The same reading of the marks as formats/emphasis.ts.
const TOKEN = /(\*\*\*|\*\*|\*|_)(?=[^\s*_])([^*_\n]*?[^\s*_])\1(?!\*)/;
/** A line as the page shows it: every letter of the text is there, marks included, with the marked words in spans. Escaped. */
export function marked(text: string): string {
  if (!/[*_]/.test(text)) return esc(text);
  let out = '', rest = text;
  while (rest) {
    const m = TOKEN.exec(rest);
    if (!m) { out += esc(rest); break; }
    const end = m.index + m[0].length;
    if (m[1] === '_' && ((m.index > 0 && /\w/.test(rest[m.index - 1])) || /^\w/.test(rest.slice(end)))) { out += esc(rest.slice(0, m.index + 1)); rest = rest.slice(m.index + 1); continue; }
    const kind = m[1] === '***' ? 'b i' : m[1] === '**' ? 'b' : m[1] === '*' ? 'i' : 'u';
    out += `${esc(rest.slice(0, m.index))}<span class="em ${kind.split(' ').map((k) => `em-${k}`).join(' ')}"><span class="mk">${m[1]}</span>${esc(m[2])}<span class="mk">${m[1]}</span></span>`;
    rest = rest.slice(end);
  }
  return out;
}

/** Text cut in two at `o`. Where that is inside *marked words*, each half gets marks of its own. */
export function cutAt(text: string, o: number): [string, string] {
  let at = 0;
  while (at < text.length) {
    const m = TOKEN.exec(text.slice(at));
    if (!m) break;
    const a = at + m.index, z = a + m[0].length, n = m[1].length;
    if (a >= o) break;
    if (o >= z) { at = z; continue; }
    if (o <= a + n) return [text.slice(0, a), text.slice(a)];
    if (o >= z - n) return [text.slice(0, z), text.slice(z)];
    const left = text.slice(0, o).trimEnd(), right = text.slice(o).trimStart();
    return [`${left}${m[1]}`, `${m[1]}${right}`];
  }
  return [text.slice(0, o), text.slice(o)];
}

// ---------- plain text into a book ----------
const NUMBER = '(?:\\d{1,3}|[IVXLC]{1,7}|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?))';
const CHAPTER = new RegExp(`^chapter\\s+${NUMBER}\\s*(?:$|[:.–—-]\\s*(.*)$|\\s{2,}(.*)$)`, 'i');
const PART = new RegExp(`^(?:part|book)\\s+${NUMBER}\\s*(?:$|[:.–—-]\\s*.*$)`, 'i');
/** What a line standing alone says it is: a part, a chapter (with its title, without the number the app counts), or neither. */
export function headingOf(line: string): { type: 'section' | 'scene'; text: string } | null {
  const t = line.replace(/[*_]/g, '').trim();
  if (!t || t.length > 90) return null;
  const m = CHAPTER.exec(t);
  if (m) return { type: 'scene', text: (m[1] ?? m[2] ?? '').trim() };
  if (PART.test(t)) return { type: 'section', text: t };
  return roleOf(t).role !== 'chapter' && t.length < 60 && !/[.!?]$/.test(t) ? { type: 'scene', text: t } : null;
}
/**
 * Text into paragraphs. Where empty lines stand between paragraphs and the lines are short, the lines
 * of a paragraph are joined (a text file from long ago); otherwise every line is one.
 */
export function paragraphs(text: string): string[] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u00a0\t]/g, ' ');
  const groups = src.split(/\n\s*\n/).map((g) => g.split('\n').map((l) => l.trim()).filter(Boolean)).filter((g) => g.length);
  const many = groups.filter((g) => g.length > 1), inner = many.flatMap((g) => g.slice(0, -1));
  const wrapped = groups.length > 1 && inner.length > 0 && inner.every((l) => l.length <= 100) && inner.filter((l) => l.length >= 45).length > inner.length * 0.6;
  return wrapped ? groups.map((g) => g.join(' ')) : groups.flat();
}
/** Pasted text as lines of a book. */
export function proseBlocks(text: string): Block[] {
  return paragraphs(text).map((p) => {
    if (isBreak(p)) return makeBlock('transition', '');
    const m = /^(#{1,3})\s+(\S.*)$/.exec(p);
    if (m) return makeBlock(m[1].length > 1 ? 'shot' : 'scene', headingOf(m[2])?.text ?? m[2]);
    const h = headingOf(p);
    return h ? makeBlock(h.type, h.text) : makeBlock('action', p);
  });
}

/** What Enter makes of the paragraph just finished, where its words say it is something else: a break, a chapter. */
export function becomes(text: string): { type: BlockType; text: string } | null {
  if (/^\s*(?:\*\s?\*\s?\*|#|⁂)\s*$/.test(text)) return { type: 'transition', text: '' };
  const h = text.length < 90 ? headingOf(text) : null;
  return h && (h.type === 'section' || /^\s*chapter\b/i.test(text) || roleOf(text).role === 'prologue' || roleOf(text).role === 'epilogue') ? h : null;
}
