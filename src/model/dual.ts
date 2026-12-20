// Dual dialogue: two speeches side by side. Both carry the same dualGroup; the first is side L, the
// second side R, and they must stand next to each other.
import { editBlock, makeBlock, uid } from './ast';
import type { Block } from './ast';
import { speechAt } from './rules';

const clear = (b: Block): Block => (b.dualGroup || b.dualSide ? editBlock(b, { dualGroup: undefined, dualSide: undefined }) : b);
const isSpeech = (b: Block) => b.type === 'character' || b.type === 'paren' || b.type === 'dialogue';

/**
 * Takes the dual marks off anything that is no longer a proper pair: a group must be a left speech
 * (cue first) followed at once by a right speech (cue first). Answers the same array when all is well.
 */
export function normalizeDual(blocks: Block[]): Block[] {
  const good = new Set<string>();
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.type === 'character' && b.dualGroup && b.dualSide === 'L' && !good.has(b.dualGroup)) {
      const g = b.dualGroup;
      let k = i + 1;
      while (k < blocks.length && blocks[k].dualGroup === g && blocks[k].dualSide === 'L' && blocks[k].type !== 'character' && isSpeech(blocks[k])) k++;
      if (blocks[k] && blocks[k].type === 'character' && blocks[k].dualGroup === g && blocks[k].dualSide === 'R') {
        let z = k + 1;
        while (z < blocks.length && blocks[z].dualGroup === g && blocks[z].dualSide === 'R' && blocks[z].type !== 'character' && isSpeech(blocks[z])) z++;
        // Nothing else anywhere may claim this group.
        const strays = blocks.some((x, at) => x.dualGroup === g && (at < i || at >= z));
        if (!strays) { good.add(g); i = z; continue; }
      }
    }
    i++;
  }
  let changed = false;
  const out = blocks.map((b) => {
    if ((b.dualGroup || b.dualSide) && !(b.dualGroup && good.has(b.dualGroup))) { changed = true; return clear(b); }
    return b;
  });
  return changed ? out : blocks;
}

export interface DualResult { blocks: Block[]; caret?: number; on: boolean }

/**
 * Switches dual dialogue for the speech at block i. Off: the pair becomes two plain speeches. On: the
 * speech pairs with the one just before it, or the one just after; with neither, a new empty cue is
 * added on the right for the second voice (caret says where).
 */
export function toggleDual(blocks: Block[], i: number): DualResult | null {
  const cur = speechAt(blocks, i);
  if (!cur) return null;
  const g0 = blocks[cur[0]].dualGroup;
  if (g0) return { blocks: blocks.map((b) => (b.dualGroup === g0 ? clear(b) : b)), on: false };
  const free = (r: [number, number] | null): r is [number, number] => !!r && !blocks[r[0]].dualGroup;
  const prev = cur[0] > 0 ? speechAt(blocks, cur[0] - 1) : null;
  const next = cur[1] < blocks.length ? speechAt(blocks, cur[1]) : null;
  const g = uid();
  const mark = (out: Block[], r: [number, number], side: 'L' | 'R') => {
    for (let k = r[0]; k < r[1]; k++) out[k] = editBlock(out[k], { dualGroup: g, dualSide: side });
  };
  const out = blocks.slice();
  if (free(prev) && prev[1] === cur[0]) { mark(out, prev, 'L'); mark(out, cur, 'R'); return { blocks: out, on: true }; }
  if (free(next) && next[0] === cur[1]) { mark(out, cur, 'L'); mark(out, next, 'R'); return { blocks: out, on: true }; }
  mark(out, cur, 'L');
  out.splice(cur[1], 0, makeBlock('character', '', { dualGroup: g, dualSide: 'R' }));
  return { blocks: out, caret: cur[1], on: true };
}
