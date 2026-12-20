// Takes: other versions kept beside the live one, for a single line or for a whole scene, without
// copying the screenplay. Pure: each function answers what changed.
import { editBlock, now, uid } from '../model/ast';
import type { Block, SceneMeta, SceneTake, Take } from '../model/ast';
import { letters } from '../model/rules';
import { mergeScene, sceneDiff } from './diff';

// ---------- a line ----------
/** Keeps the line's present wording as a take. Nothing changes when that wording is already kept. */
export function keepLineTake(b: Block): Block {
  if (!b.text.trim() || b.takes?.some((t) => t.text === b.text)) return b;
  return editBlock(b, { takes: [...(b.takes ?? []), { id: uid(), text: b.text, at: now() }] });
}

/** Makes a take the live wording; the wording it replaces is kept as a take in its place. */
export function useLineTake(b: Block, takeId: string): Block {
  const take = b.takes?.find((t) => t.id === takeId);
  if (!take) return b;
  const rest: Take[] = (b.takes ?? []).filter((t) => t.id !== takeId);
  if (b.text.trim() && !rest.some((t) => t.text === b.text)) rest.push({ id: uid(), text: b.text, at: now() });
  return editBlock(b, { text: take.text, takes: rest.length ? rest : undefined });
}

export function dropLineTake(b: Block, takeId: string): Block {
  const rest = (b.takes ?? []).filter((t) => t.id !== takeId);
  return editBlock(b, { takes: rest.length ? rest : undefined });
}

// ---------- a scene ----------
const touch = (m: SceneMeta | undefined, change: Partial<SceneMeta>): SceneMeta => {
  const out: SceneMeta = { ...(m ?? { rev: 0, updatedAt: '' }), ...change, rev: (m?.rev ?? 0) + 1, updatedAt: now() };
  if (!out.takes?.length) delete out.takes;
  return out;
};

/** A copy of blocks that can live beside the originals: the heading keeps its id (it names the scene), the rest get new ones. */
function copyOf(blocks: readonly Block[]): Block[] {
  return blocks.map((b, i) => (i === 0 ? { ...b } : { ...b, id: uid() }));
}

export function nextTakeLabel(m: SceneMeta | undefined): string {
  const used = new Set((m?.takes ?? []).map((t) => t.label));
  for (let k = 1; ; k++) { const l = `Take ${letters(k)}`; if (!used.has(l)) return l; }
}

/** Branches a scene: its present state is kept as a take and the writer goes on in the live one. */
export function branchScene(m: SceneMeta | undefined, scene: readonly Block[], label?: string): SceneMeta {
  const take: SceneTake = { id: uid(), label: label?.trim() || nextTakeLabel(m), blocks: copyOf(scene), createdAt: now(), from: 'writer' };
  return touch(m, { takes: [...(m?.takes ?? []), take] });
}

/**
 * Switches to a take: it becomes the live scene, and the scene it replaces takes its place in the
 * list under the label given. Answers the new live blocks and the new scene record.
 */
export function switchToTake(m: SceneMeta, scene: readonly Block[], takeId: string, liveLabel?: string): { blocks: Block[]; meta: SceneMeta } | null {
  const take = m.takes?.find((t) => t.id === takeId);
  if (!take || !scene.length) return null;
  // The live scene's heading id is the scene's name everywhere: the take's heading takes it over.
  const head = editBlock(scene[0], { text: take.blocks[0].text });
  const blocks = [head, ...take.blocks.slice(1)];
  const was: SceneTake = { id: uid(), label: liveLabel?.trim() || nextTakeLabel(m), blocks: copyOf(scene), createdAt: now(), from: 'writer' };
  return { blocks, meta: touch(m, { takes: (m.takes ?? []).map((t) => (t.id === takeId ? was : t)) }) };
}

/**
 * Merges a take into the live scene, choosing a side for each place they differ. The scene as it
 * was before the merge is kept as a take, so a merge can always be taken back.
 */
export function mergeTake(m: SceneMeta, scene: readonly Block[], takeId: string, pick: readonly ('mine' | 'theirs')[]): { blocks: Block[]; meta: SceneMeta } | null {
  const take = m.takes?.find((t) => t.id === takeId);
  if (!take || !scene.length) return null;
  const merged = mergeScene(sceneDiff(scene, take.blocks), pick);
  if (!merged.length || merged[0].type !== 'scene') merged.unshift(scene[0]);
  // The heading must stay the scene's own block; lines taken from the take need ids of their own.
  const liveIds = new Set(scene.map((b) => b.id));
  const blocks = merged.map((b, i) => (i === 0 ? (b.id === scene[0].id ? b : editBlock(scene[0], { text: b.text })) : liveIds.has(b.id) ? b : { ...b, id: uid() }));
  const before: SceneTake = { id: uid(), label: `Before merging ${take.label}`, blocks: copyOf(scene), createdAt: now(), from: 'writer' };
  return { blocks, meta: touch(m, { takes: [...(m.takes ?? []), before] }) };
}

export function dropSceneTake(m: SceneMeta, takeId: string): SceneMeta {
  return touch(m, { takes: (m.takes ?? []).filter((t) => t.id !== takeId) });
}
export function renameSceneTake(m: SceneMeta, takeId: string, label: string): SceneMeta {
  return touch(m, { takes: (m.takes ?? []).map((t) => (t.id === takeId ? { ...t, label: label.trim() || t.label } : t)) });
}
