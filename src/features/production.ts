// Production: locking scene numbers and pages, and revision colours. Pure.
import { editBlock } from '../model/ast';
import type { Block, Revisions } from '../model/ast';
import { scenes } from '../model/rules';

/** Locks the scene numbers: every scene keeps the number it shows now. New scenes then get 12A, 12B. */
export function lockSceneNumbers(blocks: Block[], lettered = false): Block[] {
  const rows = new Map(scenes(blocks, lettered).map((s) => [s.id, s.n]));
  return blocks.map((b) => (b.type === 'scene' && b.sceneNumber !== rows.get(b.id) ? editBlock(b, { sceneNumber: rows.get(b.id) }) : b));
}
export function unlockSceneNumbers(blocks: Block[]): Block[] {
  return blocks.map((b) => (b.sceneNumber ? editBlock(b, { sceneNumber: undefined }) : b));
}
export const scenesLocked = (blocks: readonly Block[]): boolean => blocks.some((b) => b.type === 'scene' && !!b.sceneNumber);

/** The next colour after the one in use (Blue first; after the last it starts again). */
export function nextRevision(r: Revisions, blocks: readonly Block[]): string {
  const used = new Set(blocks.map((b) => b.revisionSetId).filter(Boolean));
  let last = -1;
  r.sets.forEach((s, i) => { if (used.has(s.id) || r.active === s.id) last = i; });
  return r.sets[(last + 1) % r.sets.length].id;
}

/** How many lines carry each revision's mark. */
export function revisionCounts(blocks: readonly Block[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of blocks) if (b.revisionSetId) out.set(b.revisionSetId, (out.get(b.revisionSetId) ?? 0) + 1);
  return out;
}

/** Takes the revision marks off (all of them, or one set's): the script becomes a clean draft again. */
export function clearRevisionMarks(blocks: Block[], setId?: string): Block[] {
  return blocks.map((b) => (b.revisionSetId && (!setId || b.revisionSetId === setId) ? editBlock(b, { revisionSetId: undefined }) : b));
}
