// Small edits to lines that the right-click menus and shortcuts offer. Pure: each answers a new list
// (or the same one when nothing changes), and the editor applies it as one step of undo.
import { activeRevision, makeBlock } from '../model/ast';
import type { Block } from '../model/ast';
import { units } from '../planning/structure';

/** A copy of a line as a new line: its kind and words, not its number, takes or place in a dual pair. */
const copyOf = (b: Block): Block => { const r = activeRevision(); return makeBlock(b.type, b.text, r ? { revisionSetId: r } : {}); };

export function duplicateLine(blocks: Block[], id: string): Block[] {
  const i = blocks.findIndex((b) => b.id === id);
  return i < 0 ? blocks : [...blocks.slice(0, i + 1), copyOf(blocks[i]), ...blocks.slice(i + 1)];
}
export function removeLine(blocks: Block[], id: string): Block[] {
  const out = blocks.filter((b) => b.id !== id);
  return out.length && out.length !== blocks.length ? out : blocks;
}
/** The line changes places with the one above or below it. */
export function moveLine(blocks: Block[], id: string, dir: -1 | 1): Block[] {
  const i = blocks.findIndex((b) => b.id === id), k = i + dir;
  if (i < 0 || k < 0 || k >= blocks.length) return blocks;
  const out = blocks.slice();
  [out[i], out[k]] = [out[k], out[i]];
  return out;
}
/** A copy of a whole scene right after it. Answers the new heading's id, or null when there is no such scene. */
export function duplicateScene(blocks: Block[], id: string): { blocks: Block[]; id: string } | null {
  const u = units(blocks).find((x) => x.kind === 'scene' && x.id === id);
  if (!u) return null;
  // Pairs of side-by-side speeches stay pairs, under a mark of their own.
  const groups = new Map<string, string>();
  const piece = blocks.slice(u.from, u.to).map((b) => {
    const c = copyOf(b);
    if (!b.dualGroup || !b.dualSide) return c;
    if (!groups.has(b.dualGroup)) groups.set(b.dualGroup, c.id);
    return { ...c, dualGroup: groups.get(b.dualGroup), dualSide: b.dualSide };
  });
  return { blocks: [...blocks.slice(0, u.to), ...piece, ...blocks.slice(u.to)], id: piece[0].id };
}

export type Mark = '**' | '*' | '_';
/**
 * Puts emphasis marks round the letters from `from` to `to`, or takes them away when they are there
 * already. Spaces at the ends are left outside the marks. Null when there is nothing to mark.
 */
export function emphasise(text: string, from: number, to: number, mark: Mark): { text: string; from: number; to: number } | null {
  while (from < to && /\s/.test(text[from])) from++;
  while (to > from && /\s/.test(text[to - 1])) to--;
  if (from >= to) return null;
  const n = mark.length, mid = text.slice(from, to);
  const stars = (s: string, end: boolean) => (end ? /\*+$/ : /^\*+/).exec(s)?.[0].length ?? 0;
  /** Whether this many stars hold the mark: one or three for slanted, two or three for bold. */
  const has = (k: number) => (mark === '*' ? k % 2 === 1 : k >= 2);
  // Marked just outside the choice, or the marks were chosen with the words.
  const out = mark === '_' ? text.slice(0, from).endsWith('_') && text.slice(to).startsWith('_') : has(stars(text.slice(0, from), true)) && has(stars(text.slice(to), false));
  if (out) return { text: text.slice(0, from - n) + mid + text.slice(to + n), from: from - n, to: to - n };
  const inside = mid.length > 2 * n && (mark === '_' ? mid.startsWith('_') && mid.endsWith('_') : has(stars(mid, false)) && has(stars(mid, true)));
  if (inside) return { text: text.slice(0, from) + mid.slice(n, -n) + text.slice(to), from, to: to - 2 * n };
  return { text: text.slice(0, from) + mark + mid + mark + text.slice(to), from: from + n, to: to + n };
}

/** Whether the letters after `before` stand inside words marked with `mark`. */
function inside(before: string, mark: Mark): boolean {
  let on = false;
  for (const [run] of before.matchAll(mark === '_' ? /_+/g : /\*+/g)) {
    const k = run.length;
    // Four stars are an empty pair of bold ones, six an empty pair of both.
    if (mark === '**' ? k % 4 === 2 || k % 4 === 3 : k % 2 === 1) on = !on;
  }
  return on;
}
/**
 * The mark pressed with nothing chosen, the caret at `o` and not in the middle of a word: it steps out of
 * the marked words it is at the end of, takes away a pair with nothing in it yet, or opens a new pair
 * for what is typed next (`opened`). Spaces typed last are put behind the marks, where they belong.
 */
export function markAtCaret(text: string, o: number, mark: Mark): { text: string; o: number; opened: boolean } {
  const n = mark.length, before = text.slice(0, o), after = text.slice(o);
  const stars = (s: string, end: boolean): number => (mark === '_' ? (end ? /_*$/ : /^_*/) : end ? /\*+$|$/ : /^\*+|^/).exec(s)![0].length;
  const has = (k: number) => (mark === '*' ? k % 2 === 1 : k >= n);
  const a = stars(before, true), z = stars(after, false);
  if (inside(before, mark) && has(z)) {
    if (a === z && has(a)) return { text: before.slice(0, -n) + after.slice(n), o: o - n, opened: false };
    const said = before.trimEnd(), room = before.slice(said.length);
    return { text: said + mark + room + after.slice(n), o: o + n, opened: false };
  }
  return { text: before + mark + mark + after, o: o + n, opened: true };
}
