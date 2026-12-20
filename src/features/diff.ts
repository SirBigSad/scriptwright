// Comparing two versions: of a line (word by word) and of a scene (block by block), and merging two
// versions of a scene by choosing a side for each place they differ. Pure.
import type { Block } from '../model/ast';

export type Op<T> = { kind: 'same'; a: T; b: T } | { kind: 'del'; a: T } | { kind: 'add'; b: T };

/** The shortest edit script from a to b (longest common subsequence). */
export function diff<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): Op<T>[] {
  const n = a.length, m = b.length;
  // Common start and end first: scenes mostly agree, and the table stays small.
  let head = 0;
  while (head < n && head < m && eq(a[head], b[head])) head++;
  let tail = 0;
  while (tail < n - head && tail < m - head && eq(a[n - 1 - tail], b[m - 1 - tail])) tail++;
  const A = a.slice(head, n - tail), B = b.slice(head, m - tail);
  const w = B.length + 1;
  const t = new Uint32Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
    t[i * w + j] = eq(A[i], B[j]) ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  }
  const out: Op<T>[] = [];
  for (let k = 0; k < head; k++) out.push({ kind: 'same', a: a[k], b: b[k] });
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (eq(A[i], B[j])) { out.push({ kind: 'same', a: A[i], b: B[j] }); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push({ kind: 'del', a: A[i++] });
    else out.push({ kind: 'add', b: B[j++] });
  }
  while (i < A.length) out.push({ kind: 'del', a: A[i++] });
  while (j < B.length) out.push({ kind: 'add', b: B[j++] });
  for (let k = tail; k > 0; k--) out.push({ kind: 'same', a: a[n - k], b: b[m - k] });
  return out;
}

export interface WordPart { kind: 'same' | 'del' | 'add'; text: string }

/** Two wordings of a line, word by word: what went (del) and what came (add). */
export function wordDiff(from: string, to: string): WordPart[] {
  const split = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const out: WordPart[] = [];
  for (const op of diff(split(from), split(to), (x, y) => x === y)) {
    const text = op.kind === 'add' ? op.b : op.a;
    const last = out[out.length - 1];
    if (last && last.kind === op.kind) last.text += text;
    else out.push({ kind: op.kind, text });
  }
  return out;
}

const sameLine = (x: Block, y: Block) => x.type === y.type && x.text === y.text && x.dualSide === y.dualSide;

/** A stretch where two versions of a scene agree, or one place where they differ. */
export type Hunk = { kind: 'same'; blocks: Block[] } | { kind: 'change'; mine: Block[]; theirs: Block[] };

/** Two versions of a scene as agreeing stretches and differing places, in order. */
export function sceneDiff(mine: readonly Block[], theirs: readonly Block[]): Hunk[] {
  const out: Hunk[] = [];
  for (const op of diff(mine, theirs, sameLine)) {
    const last = out[out.length - 1];
    if (op.kind === 'same') {
      if (last && last.kind === 'same') last.blocks.push(op.a);
      else out.push({ kind: 'same', blocks: [op.a] });
    } else {
      const h: Extract<Hunk, { kind: 'change' }> = last && last.kind === 'change' ? last : { kind: 'change', mine: [], theirs: [] };
      if (h !== last) out.push(h);
      if (op.kind === 'del') h.mine.push(op.a); else h.theirs.push(op.b);
    }
  }
  return out;
}

export const changeCount = (hunks: readonly Hunk[]): number => hunks.filter((h) => h.kind === 'change').length;

/**
 * Merges two versions of a scene. `pick[k]` says which side wins the k-th differing place
 * ('mine' when not given). Lines that agree keep my blocks, so ids and history stay.
 */
export function mergeScene(hunks: readonly Hunk[], pick: readonly ('mine' | 'theirs')[]): Block[] {
  const out: Block[] = [];
  let k = 0;
  for (const h of hunks) {
    if (h.kind === 'same') out.push(...h.blocks);
    else out.push(...(pick[k++] === 'theirs' ? h.theirs : h.mine));
  }
  return out;
}
