// Find and replace across a script, and renaming a character everywhere. Pure.
import { editBlock } from '../model/ast';
import type { Block } from '../model/ast';
import { charName } from '../model/rules';

export interface FindOptions { matchCase: boolean; wholeWord: boolean }
export interface Match { blockId: string; i: number; at: number; len: number }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function pattern(query: string, o: FindOptions): RegExp | null {
  if (!query) return null;
  // "Whole word" means no letter or digit touches it on either side.
  const body = o.wholeWord ? `(?<![\\p{L}\\p{N}])${esc(query)}(?![\\p{L}\\p{N}])` : esc(query);
  return new RegExp(body, o.matchCase ? 'gu' : 'giu');
}

/** Every place the words appear, in script order. Page breaks are passed over. */
export function findAll(blocks: readonly Block[], query: string, o: FindOptions): Match[] {
  const re = pattern(query, o);
  const out: Match[] = [];
  if (!re) return out;
  blocks.forEach((b, i) => {
    if (b.type === 'pageBreak') return;
    for (const m of b.text.matchAll(re)) out.push({ blockId: b.id, i, at: m.index, len: m[0].length });
  });
  return out;
}

/** Replaces every match, or only the one given. Answers the same array when nothing changed. */
export function replace(blocks: readonly Block[], query: string, to: string, o: FindOptions, only?: Match): { blocks: Block[]; count: number } {
  const re = pattern(query, o);
  if (!re) return { blocks: blocks as Block[], count: 0 };
  let count = 0;
  const out = blocks.map((b) => {
    if (b.type === 'pageBreak' || (only && b.id !== only.blockId)) return b;
    const text = b.text.replace(re, (found: string, ...rest: unknown[]) => {
      const at = rest[rest.length - 2] as number;
      if (only && at !== only.at) return found;
      count++;
      return to;
    });
    return text === b.text ? b : editBlock(b, { text });
  });
  return count ? { blocks: out, count } : { blocks: blocks as Block[], count: 0 };
}

const cap = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, c: string) => a + c.toUpperCase());
/**
 * Renames a character: every cue (keeping (V.O.) and the like), and every mention of the name as
 * a whole word, written as a name (MAYA → ANA, Maya → Ana; "maya" in small letters is left alone).
 */
export function renameCharacter(blocks: readonly Block[], from: string, to: string): { blocks: Block[]; count: number } {
  const a = from.trim().toUpperCase(), b = to.trim().toUpperCase();
  if (!a || !b || a === b) return { blocks: blocks as Block[], count: 0 };
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(a)}(?![\\p{L}\\p{N}])`, 'giu');
  let count = 0;
  const out = blocks.map((blk) => {
    if (blk.type === 'pageBreak') return blk;
    let text: string;
    if (blk.type === 'character') {
      if (charName(blk.text) !== a) return blk;
      const k = blk.text.toUpperCase().indexOf(a);
      text = blk.text.slice(0, k) + b + blk.text.slice(k + a.length);
      count++;
    } else {
      // Only the name as a name: MAYA or Maya. "will" and "rose" in a sentence are words, not people.
      text = blk.text.replace(re, (found: string) => {
        if (found === a) { count++; return b; }
        if (found === cap(a)) { count++; return cap(b); }
        return found;
      });
    }
    return text === blk.text ? blk : editBlock(blk, { text });
  });
  return count ? { blocks: out, count } : { blocks: blocks as Block[], count: 0 };
}
