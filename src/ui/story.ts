// What the buttons of a game script do: links, conditions, choices inside choices, what the game
// remembers. Builds on actions.ts. The rules are in src/model/game.ts; every change is one step of undo.
import { makeBlock, now, uid } from '../model/ast';
import type { Block, BlockType } from '../model/ast';
import { profileOf } from '../model/formats';
import { carryGame, depths, dropVar, emptyGame, isBarks, meantBy, sceneNames, sceneWords, setLine, setVar, startOf, valueFor } from '../model/game';
import type { GameData, GameLine, GameVar, VarKind } from '../model/game';
import { platform } from '../platform';
import { addScene } from '../planning/structure';
import { amendGame, editor, openSheet, setGame, showGame, toast } from './actions';
import type { Side } from './actions';
import { app } from './state';

export const gameNow = (): GameData | undefined => app.getState().script?.game;
export const isGame = (): boolean => profileOf(app.getState().script?.format).id === 'game';
export const lineOf = (id: string): GameLine | undefined => gameNow()?.lines[id];

/** Changes what stands with one line. */
export function editLine(id: string, change: Partial<GameLine>, join?: string): void { setGame(setLine(gameNow(), id, change, now()), { join }); }

const nameOf = (blocks: readonly Block[], id: string): string => { const s = sceneNames(blocks).find((x) => x.id === id); return s ? s.name || sceneWords(s) : ''; };
/** Where a choice or a go-to line leads: a scene, an ending, the paths meeting, or nowhere yet. */
export function linkLine(id: string, to: string | undefined): void {
  const blocks = editor.getBlocks(), b = blocks.find((x) => x.id === id);
  if (!b) return;
  const l = lineOf(id), scene = to && to !== 'end' && to !== 'join' ? to : null;
  const g = setLine(gameNow(), id, { to, name: scene ? nameOf(blocks, scene) : undefined, ...(b.type === 'transition' && to !== 'join' ? { deep: undefined } : {}) }, now());
  // A go-to line's words come from its link; an ending keeps its own as the ending's name.
  const wipe = b.type === 'transition' && b.text && (scene || to === 'join') && l?.to !== to;
  setGame(g, wipe ? { blocks: blocks.map((x) => (x.id === id ? { ...x, text: '', rev: x.rev + 1, updatedAt: now() } : x)) } : {});
  platform().buzz('click');
}
/** A new scene right after the one this line is in (after the scenes that were made for its other choices), and the line leads to it. */
export function newSceneFor(id: string, name: string, spot?: { x: number; y: number }): string | null {
  const blocks = editor.getBlocks(), i = blocks.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const r = addScene(blocks, afterWhich(blocks, i), name.trim());
  const g = setLine(gameNow(), id, { to: r.scene.id, name: name.trim() || undefined }, now());
  setGame(spot ? { ...g, map: { ...g.map, [r.scene.id]: { ...spot, rev: 1, updatedAt: now() } } } : g, { blocks: r.blocks.map((b) => (b.id === id && b.type === 'transition' ? { ...b, text: '' } : b)) });
  platform().buzz('confirm');
  return r.scene.id;
}
/** The scene a new one goes after: this one, or the last of the scenes that follow it and that it already leads to. */
function afterWhich(blocks: readonly Block[], i: number): string | null {
  const names = sceneNames(blocks);
  let k = -1;
  names.forEach((s, n) => { if (s.i <= i) k = n; });
  if (k < 0) return null;
  const to = names[k + 1]?.i ?? blocks.length, g = gameNow(), leads = new Set(blocks.slice(names[k].i, to).map((b) => g?.lines[b.id]?.to));
  while (names[k + 1] && leads.has(names[k + 1].id)) k++;
  return names[k].id;
}
/** After line i's scene: a scene of its own, not linked. */
export function newScene(name = ''): string { const r = addScene(editor.getBlocks(), null, name); setGame(gameNow(), { blocks: r.blocks }); return r.scene.id; }

/** The choices of one scene as they stand, for asking whether a line can go one step in or out. */
function depthRoom(i: number): { deep: number; most: number } | null {
  const blocks = editor.peek(), b = blocks[i], g = gameNow();
  if (!b) return null;
  const d = depths(blocks, g), join = b.type === 'transition' && g?.lines[b.id]?.to === 'join';
  if (b.type !== 'shot' && !join) return null;
  let before = 0;
  for (let k = i - 1; k >= 0 && blocks[k].type !== 'scene' && blocks[k].type !== 'section'; k--) if (d.has(blocks[k].id)) { before = blocks[k].type === 'transition' && g?.lines[blocks[k].id]?.to === 'join' ? d.get(blocks[k].id)! : d.get(blocks[k].id)!; break; } else if (blocks[k].type === 'transition' && g?.lines[blocks[k].id]?.to === 'join') break;
  // A choice may stand inside the one above it; a line where paths meet gathers the choices it stands under.
  return { deep: b.type === 'shot' ? d.get(b.id) ?? 1 : Math.min(g?.lines[b.id]?.deep ?? 1, Math.max(before, 1)), most: Math.min(3, b.type === 'shot' ? before + 1 : Math.max(before, 1)) };
}
/** Whether the line at i can go in (1) or out (-1). */
export function canStep(i: number, dir: 1 | -1): boolean { const r = depthRoom(i); return !!r && (dir > 0 ? r.deep < r.most : r.deep > 1); }
/** Puts a choice inside the one above it, or out again. Its own words and what is inside it go along: the choices inside it move by the same step. */
export function step(i: number, dir: 1 | -1): boolean {
  const r = depthRoom(i);
  if (!r) return false;
  if (!canStep(i, dir)) { toast(dir > 0 ? (r.deep >= 3 ? 'Choices go three deep at most.' : 'There is no choice above this one to put it inside.') : 'This one is not inside another choice.'); return true; }
  const blocks = editor.peek(), d = depths(blocks, gameNow()), at = now();
  let g = setLine(gameNow(), blocks[i].id, { deep: r.deep + dir > 1 ? ((r.deep + dir) as 2 | 3) : undefined }, at);
  if (blocks[i].type === 'shot') for (let k = i + 1; k < blocks.length && blocks[k].type !== 'scene' && blocks[k].type !== 'section'; k++) {
    if (blocks[k].type !== 'shot') continue;
    const was = d.get(blocks[k].id) ?? 1;
    if (was <= r.deep) break;
    g = setLine(g, blocks[k].id, { deep: Math.min(3, was + dir) > 1 ? (Math.min(3, was + dir) as 2 | 3) : undefined }, at);
  }
  setGame(g);
  platform().buzz('tick');
  return true;
}

/** A new choice at the end of a scene, after its last choice and what belongs to it, but before a last go-to line that stands outside them. */
export function newChoice(scene: string, text = '', to?: string): string | null {
  const blocks = editor.getBlocks(), i = blocks.findIndex((b) => b.id === scene);
  if (i < 0) return null;
  let end = i + 1;
  while (end < blocks.length && blocks[end].type !== 'scene' && blocks[end].type !== 'section') end++;
  const g = gameNow(), d = depths(blocks, g), last = blocks[end - 1];
  if (last.type === 'transition' && !d.get(last.id) && g?.lines[last.id]?.to && g.lines[last.id].to !== 'join') end--;
  while (end > i + 1 && !blocks[end - 1].text.trim() && blocks[end - 1].type === 'action') end--;
  const b = makeBlock('shot', text), name = to && nameOf(blocks, to);
  setGame(to ? setLine(g, b.id, { to, name: name || undefined }, now()) : g, { blocks: [...blocks.slice(0, end), b, ...blocks.slice(end)] });
  platform().buzz('confirm');
  return b.id;
}
/** The words of a choice, or the name of an ending, changed from its sheet. */
export function rename(id: string, text: string): void { const at = now(); setGame(gameNow(), { blocks: editor.getBlocks().map((b) => (b.id === id ? { ...b, text, rev: b.rev + 1, updatedAt: at } : b)) }); }
/** Puts a scene somewhere on the branch map. */
export function putScene(id: string, x: number, y: number, join?: string): void {
  const g = gameNow() ?? emptyGame();
  setGame({ ...g, map: { ...g.map, [id]: { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), rev: (g.map?.[id]?.rev ?? 0) + 1, updatedAt: now() } } }, { join });
}
/** Every scene back where the map itself puts it, or only this one. */
export function tidyMap(id?: string): void {
  const g = gameNow();
  if (!g?.map) return;
  const map = { ...g.map };
  if (id) delete map[id];
  setGame({ ...g, map: id ? map : undefined });
  if (!id) toast('Every scene is back in its place. Undo brings back your own.');
}

// ---------- what the game remembers ----------
export function addThing(name: string, kind: VarKind): GameVar {
  const v: GameVar = { id: uid(), name: name.trim(), kind, start: kind === 'flag' ? false : kind === 'number' ? 0 : '', rev: 1, updatedAt: now() };
  // What is done with it at once is the same step of undo.
  setGame(setVar(gameNow(), v), { join: v.id });
  return v;
}
export function editThing(id: string, change: Partial<Pick<GameVar, 'name' | 'kind' | 'start' | 'note'>>, join?: string): void {
  const g = gameNow() ?? emptyGame(), old = g.vars.find((v) => v.id === id);
  if (!old) return;
  const v: GameVar = { ...old, ...change, rev: old.rev + 1, updatedAt: now() };
  v.start = valueFor(v.kind, change.kind && change.kind !== old.kind ? undefined : startOf(v));
  if (!v.note?.trim()) delete v.note;
  setGame(setVar(g, v), { join });
}
export function dropThing(id: string): void { const g = gameNow(); if (g) setGame(dropVar(g, id, now())); toast('Forgotten, with every condition and change about it. Undo brings it back.'); }

// ---------- the page ----------
/** The line whose sheet to open: the one the caret is in, or the choice it stands inside. */
export function openLine(id: string | null = editor.current()?.id ?? null): void { if (id) openSheet('line', id); }
/** Puts a new line of a kind after the caret's, and the caret in it. */
export function addLine(type: BlockType, line?: Partial<GameLine>): string {
  const b = makeBlock(type, '');
  editor.insert([b]);
  if (line) amendGame(setLine(gameNow(), b.id, line, now()));
  platform().buzz('tick');
  return b.id;
}
/** The choice a line stands in, by going up from it. */
export function choiceOf(blocks: readonly Block[], i: number): number {
  const d = depths(blocks, gameNow()), here = blocks[i] && d.get(blocks[i].id);
  if (!here) return -1;
  for (let k = i; k >= 0 && blocks[k].type !== 'scene'; k--) if (blocks[k].type === 'shot' && (d.get(blocks[k].id) ?? 1) <= here) return k;
  return -1;
}

/** A go-to line that says where it goes in words ("→ The cellar") becomes a link when the caret leaves it. */
function adopt(id: string): void {
  if (!isGame()) return;
  const blocks = editor.getBlocks(), b = blocks.find((x) => x.id === id), l = lineOf(id);
  if (!b || b.type !== 'transition' || !b.text.trim() || l?.to) return;
  const m = meantBy(blocks, b.text);
  if (!m) return;
  setGame(setLine(gameNow(), id, m.line, now()), m.text === b.text ? {} : { blocks: blocks.map((x) => (x.id === id ? { ...x, text: m.text, rev: x.rev + 1, updatedAt: now() } : x)) });
}
let last: string | null = null;
let hooked: typeof editor.onCaret | null = null;
export function bootStory(): void {
  if (hooked) return;
  hooked = editor.onCaret;
  const before = hooked;
  editor.onCaret = (c) => {
    before(c);
    if (!editor.story) return;
    const b = editor.peek()[c.i], was = last;
    last = b && b.type === 'transition' ? b.id : null;
    // After whatever is being done now is over: a change inside a change would be two steps in one.
    if (was && was !== b?.id) window.setTimeout(() => adopt(was), 0);
  };
  const set = () => { editor.story = isGame() ? STORY : null; };
  app.subscribe((s, p) => { if (s.script?.format !== p.script?.format || s.loadToken !== p.loadToken) set(); });
  set();
}
const STORY: NonNullable<typeof editor.story> = {
  next: (i) => {
    const blocks = editor.peek(), b = blocks[i], l = b && lineOf(b.id), d = b ? depths(blocks, gameNow()).get(b.id) ?? 0 : 0;
    if (!b) return null;
    if (b.type === 'transition') {
      const m = l?.to ? null : meantBy(blocks, b.text), to = l?.to ?? m?.line.to;
      if (!to) return null;
      // After the end of one choice comes the next; after the end of a scene, the next scene.
      return { type: to === 'join' ? 'action' : d ? 'shot' : 'scene', on: true };
    }
    if (b.type === 'shot') {
      if (b.text.trim()) return l?.to ? { type: 'shot' } : null;
      const prev = blocks[i - 1], done = prev && (prev.type === 'shot' || prev.type === 'transition') && lineOf(prev.id)?.to;
      return done && done !== 'join' ? { type: 'scene' } : null;
    }
    let k = i;
    while (k >= 0 && blocks[k].type !== 'scene') k--;
    if (k >= 0 && isBarks(blocks[k].text)) { if (b.type === 'action' && b.text.trim()) return { type: 'character' }; if (b.type === 'action') return { type: 'scene' }; }
    return null;
  },
  step: (i, back) => { const b = editor.peek()[i]; return !!b && (b.type === 'shot' || (b.type === 'transition' && lineOf(b.id)?.to === 'join')) && step(i, back ? -1 : 1); },
  carry: (ids) => {
    const next = carryGame(gameNow(), editor.peek(), ids);
    if (next === gameNow()) return;
    editor.side = { ink: {}, ...(editor.side as Side | undefined), game: next };
    showGame(next);
  },
};
