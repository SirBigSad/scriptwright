// A scene's card (its summary, kept takes, shots, research…) when the scene itself changes: joined
// with the one before, undone, or its heading turned into something else. Nothing on a card may go
// missing because its heading did. Pure.
import type { Block, SceneMeta, SceneTake, Script } from '../model/ast';
import { sketchIds } from '../model/planner';
import { stable } from '../sync/merge';

/** One change of a card that is undone together with the words. */
export interface CardStep { id: string; was: SceneMeta | undefined; now: SceneMeta | undefined }

/** Every drawing a script names: in its panels, in the margin, and in its shot lists. */
export const drawingsOf = (s: Script): string[] => [...new Set([...sketchIds(s.comic), ...s.pins.map((p) => p.sketchId), ...Object.values(s.scenes).flatMap((m) => (m.shots ?? []).flatMap((x) => (x.sketchId ? [x.sketchId] : [])))])];

const byId = <T extends { id: string }>(a: readonly T[] | undefined, b: readonly T[] | undefined): T[] | undefined => {
  const have = new Set((a ?? []).map((x) => x.id)), all = [...(a ?? []), ...(b ?? []).filter((x) => !have.has(x.id))];
  return all.length ? all : undefined;
};
const LEAST: Record<NonNullable<SceneMeta['status']>, number> = { idea: 0, draft: 1, done: 2 };

/**
 * The card of a scene that took in the lines of another one. Everything on the other card comes
 * along; its takes say whose they were. `into`: the scene that is left.
 */
export function joinCards(into: { id: string; card: SceneMeta | undefined }, from: { name: string; card: SceneMeta }, at: string): SceneMeta {
  const a: Partial<SceneMeta> = into.card ?? {}, b = from.card, both = <T,>(x: T | undefined, y: T | undefined, f: (x: T, y: T) => T): T | undefined => (x !== undefined && y !== undefined ? f(x, y) : x ?? y);
  // Two titles cannot stand on one card: the second one goes into the summary, before its own words.
  const words = [a.title && b.title && a.title !== b.title ? b.title : '', b.synopsis ?? ''].filter((t) => t.trim() && !a.synopsis?.includes(t)).join(': ');
  const out: SceneMeta = {
    ...a,
    synopsis: [a.synopsis, words].filter(Boolean).join(' '), title: a.title ?? b.title, color: a.color ?? b.color, beatId: a.beatId ?? b.beatId,
    status: both(a.status, b.status, (x, y) => (LEAST[y] < LEAST[x] ? y : x)),
    goal: both(a.goal, b.goal, (x, y) => x + y), timed: both(a.timed, b.timed, (x, y) => x + y),
    shots: byId(a.shots, b.shots), items: byId(a.items, b.items), links: byId(a.links, b.links), pics: byId(a.pics, b.pics),
    plots: a.plots || b.plots ? [...new Set([...(a.plots ?? []), ...(b.plots ?? [])])] : undefined,
    // A take's heading is called after the scene it stands with.
    takes: byId(a.takes, b.takes?.map((t): SceneTake => ({ ...t, label: from.name ? `${t.label} (${from.name})` : t.label, blocks: t.blocks.map((x, i) => (i === 0 ? { ...x, id: into.id } : x)) }))),
    rev: (a.rev ?? 0) + 1, updatedAt: at,
  };
  for (const k of Object.keys(out) as (keyof SceneMeta)[]) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
}

/**
 * A step undone (or done again): the card goes from `from` to `to`, but only in what is still as
 * the step left it. A take kept since, or a summary changed since, stays.
 */
export function stepCard(cur: SceneMeta | undefined, from: SceneMeta | undefined, to: SceneMeta | undefined, at: string): SceneMeta | undefined {
  const out: Record<string, unknown> = { ...cur }, f = (from ?? {}) as Record<string, unknown>, t = (to ?? {}) as Record<string, unknown>;
  for (const k of new Set([...Object.keys(f), ...Object.keys(t)])) {
    if (k === 'takes' || k === 'rev' || k === 'updatedAt' || stable(out[k] ?? null) !== stable(f[k] ?? null)) continue;
    if (t[k] === undefined) delete out[k]; else out[k] = t[k];
  }
  const A = from?.takes ?? [], B = to?.takes ?? [], gone = A.filter((x) => !B.some((y) => y.id === x.id)), back = B.filter((x) => !A.some((y) => y.id === x.id));
  const list = (cur?.takes ?? []).slice();
  for (const x of gone) {
    const i = list.findIndex((y) => y.id === x.id), put = back.shift();
    if (i >= 0) list.splice(i, 1, ...(put ? [put] : [])); else if (put) list.push(put);
  }
  for (const x of back) if (!list.some((y) => y.id === x.id)) list.push(x);
  delete out.takes;
  if (list.length) out.takes = list;
  if (!Object.keys(out).some((k) => k !== 'rev' && k !== 'updatedAt')) return undefined;
  return { ...out, rev: (cur?.rev ?? 0) + 1, updatedAt: at };
}

/** Headings that went, by id: what each was called and the lines that stood under it. */
export type Gone = Map<string, { name: string; lines: string[] }>;
/** Notes which scenes with a card stopped being scenes between two states of the script, and forgets the ones that are back. */
export function noteGone(gone: Gone, was: readonly Block[], is: readonly Block[], cards: Script['scenes']): void {
  const heads = new Set(is.filter((b) => b.type === 'scene').map((b) => b.id));
  for (const id of gone.keys()) if (heads.has(id)) gone.delete(id);
  if (!Object.keys(cards).some((id) => !heads.has(id) && !gone.has(id))) return;
  let cur: { name: string; lines: string[] } | null = null;
  for (const b of was) {
    if (b.type === 'scene') { cur = !heads.has(b.id) && cards[b.id] ? { name: b.text.trim(), lines: [b.id] } : null; if (cur) gone.set(b.id, cur); }
    else if (b.type === 'section') cur = null;
    else cur?.lines.push(b.id);
  }
}
/**
 * The script as it is stored: a card whose heading was joined onto the line above, or turned into
 * another kind of line, goes to the scene its lines stand in now, or it would be dropped when the
 * script is next opened. While the script is open the card stays where it was, so that Undo, or
 * making the line a heading again, simply has it back. A scene taken out with its lines takes its card along.
 */
export function settleCards(s: Script, gone: Gone, at: string): Script {
  const heads = new Set(s.blocks.filter((b) => b.type === 'scene').map((b) => b.id)), lost = Object.keys(s.scenes).filter((id) => !heads.has(id));
  if (!lost.length) return s;
  const scenes = { ...s.scenes }, home = new Map<string, string>();
  let cur = '';
  for (const b of s.blocks) { if (b.type === 'scene') cur = b.id; home.set(b.id, cur); }
  // In the order they stood in.
  for (const id of [...gone.keys(), ...lost.filter((x) => !gone.has(x))]) {
    const card = scenes[id];
    if (!card || heads.has(id)) continue;
    delete scenes[id];
    const g = gone.get(id), line = (g?.lines ?? [id]).find((x) => home.has(x)), to = line === undefined ? undefined : home.get(line) || [...heads][0];
    if (to) scenes[to] = joinCards({ id: to, card: scenes[to] }, { name: g?.name ?? '', card }, at);
  }
  return { ...s, scenes };
}
