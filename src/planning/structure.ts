// The script seen as structure: acts (section blocks) and scenes, and moving, adding and removing
// them. Pure. Every function answers a new block list; the editor applies it as one step of undo,
// so the cards, the outline and the page are always the same script.
import { editBlock, makeBlock } from '../model/ast';
import type { Block } from '../model/ast';

export interface Unit {
  kind: 'pre' | 'section' | 'scene';
  /** The id of the section or scene heading block ('' for what comes before the first one). */
  id: string;
  from: number;
  /** One past the unit's last block. */
  to: number;
}

/** The script in order: what comes before the first heading, then each section line and each scene. */
export function units(blocks: readonly Block[]): Unit[] {
  const out: Unit[] = [];
  let cur: Unit | null = null;
  const close = (i: number) => { if (cur) { cur.to = i; out.push(cur); } };
  blocks.forEach((b, i) => {
    if (b.type === 'scene' || b.type === 'section') {
      close(i);
      cur = { kind: b.type, id: b.id, from: i, to: blocks.length };
    } else if (!cur) cur = { kind: 'pre', id: '', from: 0, to: blocks.length };
  });
  close(blocks.length);
  return out;
}

const find = (blocks: readonly Block[], id: string) => units(blocks).find((u) => u.id === id && u.kind !== 'pre');

/** The blocks of one scene, heading first. */
export function sceneBlocks(blocks: readonly Block[], sceneId: string): Block[] {
  const u = find(blocks, sceneId);
  return u ? blocks.slice(u.from, u.to) : [];
}

/**
 * Moves a scene (or an act line) so it stands just before the unit `beforeId`, or at the end when
 * that is null. Answers the same list when nothing would move.
 */
export function moveUnit(blocks: Block[], id: string, beforeId: string | null): Block[] {
  const u = find(blocks, id);
  if (!u || beforeId === id) return blocks;
  const piece = blocks.slice(u.from, u.to);
  const rest = [...blocks.slice(0, u.from), ...blocks.slice(u.to)];
  let at = rest.length;
  if (beforeId) {
    const t = find(rest, beforeId);
    if (!t) return blocks;
    at = t.from;
  }
  if (at === u.from) return blocks;
  return [...rest.slice(0, at), ...piece, ...rest.slice(at)];
}

/**
 * Moves several scenes or act lines together, in the order they have in the script, to just before
 * the unit `beforeId` (the end when null). Where that unit is one of them, they go before the next
 * one that is not. Answers the same list when nothing would move.
 */
export function moveUnits(blocks: Block[], ids: readonly string[], beforeId: string | null): Block[] {
  const us = units(blocks), set = new Set(ids.filter((id) => us.some((u) => u.id === id && u.kind !== 'pre')));
  if (!set.size) return blocks;
  let k = beforeId ? us.findIndex((u) => u.id === beforeId) : us.length;
  if (k < 0) return blocks;
  while (k < us.length && set.has(us[k].id)) k++;
  const cut = (list: typeof us) => list.flatMap((u) => blocks.slice(u.from, u.to));
  const mine = us.filter((u) => u.kind !== 'pre' && set.has(u.id)), left = (list: typeof us) => list.filter((u) => u.kind === 'pre' || !set.has(u.id));
  const out = [...cut(left(us.slice(0, k))), ...cut(mine), ...cut(left(us.slice(k)))];
  return out.every((b, i) => b === blocks[i]) ? blocks : out;
}

/** Moves a scene one place up or down among the scenes and act lines. */
export function nudgeUnit(blocks: Block[], id: string, dir: -1 | 1): Block[] {
  const us = units(blocks).filter((u) => u.kind !== 'pre');
  const k = us.findIndex((u) => u.id === id);
  if (k < 0) return blocks;
  if (dir < 0) return k === 0 ? blocks : moveUnit(blocks, id, us[k - 1].id);
  if (k >= us.length - 1) return blocks;
  return moveUnit(blocks, id, us[k + 2]?.id ?? null);
}

/** A new scene after the scene or act `afterId` (at the end when null). Answers the list and the new heading. */
export function addScene(blocks: Block[], afterId: string | null, heading = ''): { blocks: Block[]; scene: Block } {
  const scene = makeBlock('scene', heading);
  const u = afterId ? find(blocks, afterId) : undefined;
  const at = u ? u.to : blocks.length;
  return { blocks: [...blocks.slice(0, at), scene, makeBlock('action', ''), ...blocks.slice(at)], scene };
}

/** A new act line before the scene `beforeId` (at the end when null). */
export function addSection(blocks: Block[], beforeId: string | null, title: string): { blocks: Block[]; section: Block } {
  const section = makeBlock('section', title);
  const u = beforeId ? find(blocks, beforeId) : undefined;
  const at = u ? u.from : blocks.length;
  return { blocks: [...blocks.slice(0, at), section, ...blocks.slice(at)], section };
}

/** Takes a scene out, with everything in it. An act line goes alone; its scenes stay. */
export function removeUnit(blocks: Block[], id: string): Block[] {
  const u = find(blocks, id);
  if (!u) return blocks;
  const out = [...blocks.slice(0, u.from), ...blocks.slice(u.to)];
  return out.length ? out : [makeBlock('scene', '')];
}

/** Changes the words of a heading or an act line. */
export function renameUnit(blocks: Block[], id: string, text: string): Block[] {
  const i = blocks.findIndex((b) => b.id === id);
  if (i < 0 || blocks[i].text === text) return blocks;
  const out = blocks.slice();
  out[i] = editBlock(blocks[i], { text });
  return out;
}

/** Puts other blocks in a scene's place (switching to a take). The scene keeps its heading's id. */
export function replaceScene(blocks: Block[], sceneId: string, next: Block[]): Block[] {
  const u = find(blocks, sceneId);
  if (!u || !next.length) return blocks;
  return [...blocks.slice(0, u.from), ...next, ...blocks.slice(u.to)];
}

export function setOmitted(blocks: Block[], sceneId: string, omitted: boolean): Block[] {
  const i = blocks.findIndex((b) => b.id === sceneId && b.type === 'scene');
  if (i < 0 || !!blocks[i].omitted === omitted) return blocks;
  const out = blocks.slice();
  out[i] = editBlock(blocks[i], { omitted: omitted ? true : undefined });
  return out;
}
