// The merge: two copies of the library (this device's and another's) become one, with the copy
// from the last sync as the judge of who changed what. Pure: no storage, no network.
//
// The rules, for every "thing" (a scene, a scene card, a beat, a margin note, a bible entry, a
// scratchpad note, a sketch):
//   only one side changed it        → that side's version
//   both changed a scene, but different lines of it → the lines are merged, nothing to keep
//   both changed it                 → the newer one is live; the other is ALWAYS kept (a scene also
//                                     becomes a scene take labelled "Conflict backup — device time")
//   one deleted it, the other edited → the edit wins and it stays
//   scene order                     → from the side that reordered last; scenes only the other side
//                                     has go after the scene they followed there
// With no copy from a last sync (a first sync, a backup file) nothing is ever treated as deleted.
import { uid } from '../model/ast';
import type { Beat, Block, Pin, Plot, SceneMeta, SceneTake, Script, Bookmark } from '../model/ast';
import type { BibleEntry, Episode, ScratchNote, Show } from '../features/shows';
import { carryPlan, orNone, pageHolds } from '../model/planner';
import type { ComicPlan, PagePlan, PanelPlan } from '../model/planner';
import { carryGame, orNoGame, settleIds } from '../model/game';
import type { GameData, GameLine, GameVar, Spot } from '../model/game';
import { BOOK_KEYS, BOOK_WORDS } from '../model/book';
import type { BookData } from '../model/book';
import type { Sketch } from '../spen/ink';
import { mergeMarks, putBack } from './marks';

export interface Library {
  scripts: Script[];
  shows: Show[];
  scratch: ScratchNote[];
  sketches: Sketch[];
  /** Scripts deleted on purpose: id → when. */
  deleted: Record<string, string>;
}
export const emptyLibrary = (): Library => ({ scripts: [], shows: [], scratch: [], sketches: [], deleted: {} });

export type KeptKind = 'scene' | 'opening' | 'card' | 'beat' | 'pin' | 'details' | 'entry' | 'show' | 'note' | 'sketch' | 'script';
/** A version that lost a merge, kept so it can be read or put back. */
export interface Kept {
  /** `{time}_{thing id}`. */
  id: string;
  at: string;
  kind: KeptKind;
  scriptId?: string;
  showId?: string;
  thingId: string;
  /** The device whose version this was. */
  device: string;
  label: string;
  /** A few words of it, to recognise it by. */
  text: string;
  blocks?: Block[];
  value?: unknown;
}

export interface MergeContext {
  /** The time of this merge (UTC). */
  at: string;
  /** What to call this device and the other side in labels. */
  mine: string;
  theirs: string;
}

// ---------- small tools ----------
/** JSON with the keys in order, so two equal things always give the same text. */
export function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}
const same = (a: unknown, b: unknown): boolean => a === b || stable(a) === stable(b);

interface Stamp { at: string; rev: number; dev: string }
/** Whether a is the one to keep live: the newer; on a tie the higher rev, then the device id, then the text. */
function wins(a: Stamp, b: Stamp, ta: () => string, tb: () => string): boolean {
  if (a.at !== b.at) return a.at > b.at;
  if (a.rev !== b.rev) return a.rev > b.rev;
  if (a.dev !== b.dev) return a.dev > b.dev;
  return ta() >= tb();
}
const stampOf = (x: { updatedAt: string; rev: number; deviceId?: string }): Stamp => ({ at: x.updatedAt, rev: x.rev, dev: x.deviceId ?? '' });
const newerRow = <T extends { updatedAt: string; rev: number }>(a: T, b: T): boolean => wins(stampOf(a), stampOf(b), () => stable(a), () => stable(b));

const hhmm = (iso: string): string => iso.replace('T', ' ').slice(0, 16);
const short = (s: string): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 140 ? `${t.slice(0, 139)}…` : t; };

interface ListMerge<T> {
  base: readonly T[] | undefined; a: readonly T[]; b: readonly T[];
  id: (t: T) => string;
  /** Whether a's version stays live when both changed it. */
  aWins: (a: T, b: T) => boolean;
  /** Told about every version that lost. */
  lose?: (loser: T, winner: T, side: 'a' | 'b') => void;
  /** Whose order to follow when both sides reordered, or neither can be told. */
  aOrder: boolean;
  /** How to tell two versions are the same (default: the same text when written out). */
  same?: (x: T, y: T) => boolean;
}
/** Three-way merge of a list of things with ids, keeping an order. */
function mergeList<T>(o: ListMerge<T>): T[] {
  const eq = o.same ?? same;
  const A = new Map(o.a.map((t) => [o.id(t), t])), B = new Map(o.b.map((t) => [o.id(t), t]));
  const O = new Map((o.base ?? []).map((t) => [o.id(t), t]));
  const out = new Map<string, T>();
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(id), b = B.get(id), z = O.get(id);
    if (a !== undefined && b !== undefined) {
      if (eq(a, b)) out.set(id, a);
      else if (z !== undefined && eq(a, z)) out.set(id, b);
      else if (z !== undefined && eq(b, z)) out.set(id, a);
      else if (o.aWins(a, b)) { out.set(id, a); o.lose?.(b, a, 'b'); }
      else { out.set(id, b); o.lose?.(a, b, 'a'); }
    } else {
      const one = (a ?? b) as T;
      // Gone on the other side: it was deleted there, unless it was changed here (the edit wins).
      if (z !== undefined && eq(one, z)) continue;
      out.set(id, one);
    }
  }
  // Order.
  const ia = o.a.map(o.id), ib = o.b.map(o.id), iz = (o.base ?? []).map(o.id);
  const moved = (side: string[]): boolean => {
    if (!o.base) return false;
    const inSide = new Set(side), inBase = new Set(iz);
    return iz.filter((x) => inSide.has(x)).join('\n') !== side.filter((x) => inBase.has(x)).join('\n');
  };
  const ma = moved(ia), mb = moved(ib);
  const first = ma !== mb ? ma : o.aOrder;
  const lead = first ? ia : ib, rest = first ? ib : ia;
  const order = lead.filter((x) => out.has(x));
  const placed = new Set(order);
  let after: string | null = null;
  for (const x of rest) {
    if (!out.has(x)) continue;
    if (placed.has(x)) { after = x; continue; }
    // Not in the leading order: goes after the thing it followed on its own side.
    const at = after === null ? 0 : order.indexOf(after) + 1;
    order.splice(at, 0, x);
    placed.add(x); after = x;
  }
  return order.map((x) => out.get(x) as T);
}

/** Three-way pick of one value. */
function pick3<T>(base: T | undefined, a: T, b: T, hasBase: boolean, aNewer: boolean, lose?: (loser: T, side: 'a' | 'b') => void): T {
  if (same(a, b)) return a;
  if (hasBase && same(a, base)) return b;
  if (hasBase && same(b, base)) return a;
  if (aNewer) { lose?.(b, 'b'); return a; }
  lose?.(a, 'a'); return b;
}

/**
 * The page planner of two copies. Each page's layout is one thing, and so are the space between its
 * panels, how far it has come and its picture; so is each part of a panel (its drawing, its shape, the
 * place of each balloon), so one device can draw in a panel while the other moves its balloons.
 */
function mergePlan(base: ComicPlan | undefined, mine: ComicPlan | undefined, theirs: ComicPlan | undefined, hasBase: boolean, mineNewer: boolean, at: string, keep: (loser: ComicPlan, id: string, side: 'a' | 'b') => void): ComicPlan | undefined {
  if (!mine && !theirs) return undefined;
  const out: ComicPlan = { pages: {}, panels: {} };
  // The book's direction: turned on one side only, that one; on both, the script saved last.
  const dir = pick3(base?.dir, mine?.dir, theirs?.dir, hasBase, mineNewer), known = hasBase ? dir : dir ?? mine?.dir ?? theirs?.dir;
  if (known) out.dir = known;
  const each = <T extends PagePlan | PanelPlan>(z: Record<string, T> | undefined, A: Record<string, T> | undefined, B: Record<string, T> | undefined, to: Record<string, T>, both: (z: T | undefined, a: T, b: T, id: string) => T) => {
    for (const id of new Set([...Object.keys(A ?? {}), ...Object.keys(B ?? {})])) {
      const a = A?.[id], b = B?.[id], o = z?.[id];
      // Cleared on one side and left as it was on the other: it stays cleared.
      if (a && b) to[id] = same(a, b) ? a : both(o, a, b, id); else if (!(o && same(a ?? b, o))) to[id] = (a ?? b) as T;
    }
  };
  each<PagePlan>(base?.pages, mine?.pages, theirs?.pages, out.pages, (z, a, b, id) => {
    const aNew = newerRow(a, b), top = aNew ? a : b, m: PagePlan = { ids: [], rev: Math.max(a.rev, b.rev), updatedAt: top.updatedAt }, lost: { a: Partial<PagePlan>; b: Partial<PagePlan> } = { a: {}, b: {} };
    const shape = (p: PagePlan | undefined) => (p?.cells ? { ids: p.ids, cells: p.cells } : undefined);
    const part = <T,>(o: T | undefined, x: T | undefined, y: T | undefined, lose: (v: T, side: 'a' | 'b') => void): T | undefined =>
      (x !== undefined && y !== undefined ? pick3(o, x, y, hasBase && !!z, aNew, lose) : o !== undefined && same(x ?? y, o) ? undefined : x ?? y);
    Object.assign(m, part(shape(z), shape(a), shape(b), (loser, side) => Object.assign(lost[side], loser)));
    for (const k of ['gutter', 'dir', 'step', 'art'] as const) {
      const v = part<unknown>(z?.[k], a[k], b[k], (loser, side) => { (lost[side] as Record<string, unknown>)[k] = loser; });
      if (v !== undefined) (m as unknown as Record<string, unknown>)[k] = v;
    }
    for (const side of ['a', 'b'] as const) if (Object.keys(lost[side]).length) keep({ pages: { [id]: { ids: [], ...lost[side], rev: (side === 'a' ? a : b).rev, updatedAt: (side === 'a' ? a : b).updatedAt } }, panels: {} }, id, side);
    if (!same(m, a) && !same(m, b)) { m.rev += 1; m.updatedAt = at; }
    return m;
  });
  // Every part of it taken off, some here and some there.
  for (const [id, p] of Object.entries(out.pages)) if (!pageHolds(p)) delete out.pages[id];
  each<PanelPlan>(base?.panels, mine?.panels, theirs?.panels, out.panels, (z, a, b, id) => {
    const aNew = newerRow(a, b), top = aNew ? a : b, lost: { a: Partial<PanelPlan>; b: Partial<PanelPlan> } = { a: {}, b: {} }, m: PanelPlan = { rev: Math.max(a.rev, b.rev), updatedAt: top.updatedAt };
    // A part one side never had is not a change against the other: only two different ones clash.
    const part = <T,>(o: T | undefined, x: T | undefined, y: T | undefined, lose: (v: T, side: 'a' | 'b') => void): T | undefined =>
      (x !== undefined && y !== undefined ? pick3(o, x, y, hasBase && o !== undefined, aNew, lose) : o !== undefined && same(x ?? y, o) ? undefined : x ?? y);
    for (const k of ['sketchId', 'bleed', 'inset'] as const) {
      const v = part<unknown>(z?.[k], a[k], b[k], (loser, side) => { (lost[side] as Record<string, unknown>)[k] = loser; });
      if (v !== undefined) (m as unknown as Record<string, unknown>)[k] = v;
    }
    const says: NonNullable<PanelPlan['says']> = {};
    for (const k of new Set([...Object.keys(a.says ?? {}), ...Object.keys(b.says ?? {})])) {
      const v = part(z?.says?.[k], a.says?.[k], b.says?.[k], (loser, side) => { lost[side].says = { ...lost[side].says, [k]: loser }; });
      if (v) says[k] = v;
    }
    if (Object.keys(says).length) m.says = says;
    for (const side of ['a', 'b'] as const) if (Object.keys(lost[side]).length) keep({ pages: {}, panels: { [id]: { ...lost[side], rev: (side === 'a' ? a : b).rev, updatedAt: (side === 'a' ? a : b).updatedAt } } }, id, side);
    if (!same(m, a) && !same(m, b)) { m.rev += 1; m.updatedAt = at; }
    return m;
  });
  return orNone(out);
}

/**
 * What a game script holds beside its lines, of two copies. Each part of a line is one thing: where
 * it leads (a link, an ending, paths meeting, with how deep it stands), once, its conditions, its
 * changes; so one device can link a choice while the other gives it a condition. Each thing the game
 * remembers is one thing, and so is a scene's place on the map. A line's id is never lost or changed.
 */
function mergeGame(base: GameData | undefined, mine: GameData | undefined, theirs: GameData | undefined, hasBase: boolean, mineNewer: boolean, at: string, keep: (loser: GameData, id: string, side: 'a' | 'b') => void): GameData | undefined {
  if (!mine && !theirs) return undefined;
  const vars = mergeList<GameVar>({ base: hasBase ? base?.vars ?? [] : undefined, a: mine?.vars ?? [], b: theirs?.vars ?? [], id: (v) => v.id, aWins: newerRow, aOrder: mineNewer, lose: (loser, _w, side) => keep({ vars: [loser], lines: {} }, loser.id, side) });
  const lines: GameData['lines'] = {}, A = mine?.lines ?? {}, B = theirs?.lines ?? {}, Z = base?.lines ?? {};
  type Part = { to?: string; name?: string } | { deep?: 2 | 3 } | { once?: true } | { if?: GameLine['if']; any?: true } | { set?: GameLine['set'] };
  const partsOf = (l: GameLine | undefined): Record<string, Part | undefined> => ({
    to: l?.to ? { to: l.to } : undefined, deep: l?.deep ? { deep: l.deep } : undefined, once: l?.once ? { once: true } : undefined,
    if: l?.if ? { if: l.if, ...(l.any ? { any: true as const } : {}) } : undefined, set: l?.set ? { set: l.set } : undefined,
  });
  for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const a = A[id], b = B[id], z = Z[id];
    if (a && b && same(a, b)) { lines[id] = a; continue; }
    if (z && ((!a && same(b, z)) || (!b && same(a, z)))) continue; // cleared on one side, left as it was on the other
    if (!a || !b) { lines[id] = a ?? b; continue; }
    if (z && same(a, z)) { lines[id] = b; continue; }
    if (z && same(b, z)) { lines[id] = a; continue; }
    const aNew = newerRow(a, b), top = aNew ? a : b, m: GameLine = { rev: Math.max(a.rev, b.rev), updatedAt: top.updatedAt }, pa = partsOf(a), pb = partsOf(b), pz = partsOf(z);
    const lost: { a: Partial<GameLine>; b: Partial<GameLine> } = { a: {}, b: {} };
    for (const k of Object.keys(pa)) {
      const x = pa[k], y = pb[k], o = pz[k];
      // A part one side never had is not a change against the other: only two different ones clash.
      const v = x && y ? pick3(o, x, y, !!o, aNew, (loser, side) => Object.assign(lost[side], loser)) : o && same(x ?? y, o) ? undefined : x ?? y;
      if (v) Object.assign(m, v);
    }
    if (m.to) { const name = [top, aNew ? b : a].find((l) => l.to === m.to)?.name; if (name) m.name = name; }
    for (const side of ['a', 'b'] as const) if (Object.keys(lost[side]).length) keep({ vars: [], lines: { [id]: { ...lost[side], rev: (side === 'a' ? a : b).rev, updatedAt: (side === 'a' ? a : b).updatedAt } } }, id, side);
    if (Object.keys(m).length <= 2) continue;
    if (!same(m, a) && !same(m, b)) { m.rev += 1; m.updatedAt = at; }
    lines[id] = m;
  }
  const map: Record<string, Spot> = {};
  for (const id of new Set([...Object.keys(mine?.map ?? {}), ...Object.keys(theirs?.map ?? {})])) {
    const a = mine?.map?.[id], b = theirs?.map?.[id], z = base?.map?.[id];
    // A place on the map is not writing: the newer simply stands.
    const v = a && b ? pick3(z, a, b, !!z, newerRow(a, b)) : z && same(a ?? b, z) ? undefined : a ?? b;
    if (v) map[id] = v;
  }
  // Two devices can only differ on a borrowed id when they moved the same line apart: the one that sorts first stands on both.
  const ids: Record<string, string> = { ...mine?.ids };
  for (const [k, v] of Object.entries(theirs?.ids ?? {})) ids[k] = ids[k] === undefined || base?.ids?.[k] === ids[k] || v === ids[k] ? v : base?.ids?.[k] === v ? ids[k] : v < ids[k] ? v : ids[k];
  return orNoGame({ vars, lines, ids, map });
}

// ---------- a script ----------
interface Unit { id: string; blocks: Block[] }
/** A script as its opening (whatever stands before the first heading, id "") and its scenes. */
export function units(blocks: readonly Block[]): Unit[] {
  const out: Unit[] = [];
  for (const b of blocks) {
    if (b.type === 'scene' || !out.length) out.push({ id: b.type === 'scene' ? b.id : '', blocks: [] });
    out[out.length - 1].blocks.push(b);
  }
  return out;
}
const unitStamp = (u: Unit): Stamp => {
  let top = u.blocks[0];
  for (const b of u.blocks) if (b.updatedAt > top.updatedAt) top = b;
  return { at: top.updatedAt, rev: u.blocks.reduce((n, b) => n + b.rev, 0), dev: top.deviceId };
};
/**
 * Everything the writer put into these lines (words, kept wordings, colours, marks), without the
 * ids and edit stamps: two versions that give the same need no kept copy.
 */
const reads = (blocks: readonly Block[]): string => stable(blocks.map((b) => ({ ...b, id: '', rev: 0, updatedAt: '', deviceId: '', dualGroup: b.dualGroup ? 'x' : undefined, takes: b.takes?.map((t) => t.text) })));
const plainText = (blocks: readonly Block[]): string => blocks.map((b) => b.text).join('\n');
/** A copy that can live beside the originals: the heading keeps its id (it names the scene), the rest get new ones. */
const copyBlocks = (blocks: readonly Block[]): Block[] => blocks.map((b, i) => (i === 0 && b.type === 'scene' ? { ...b } : { ...b, id: uid() }));

// Each of these is one thing: where both sides changed it, the newer stands and the other is kept under "Script details".
/**
 * What a book keeps beside its words: every choice is one thing, so one device can set the target
 * while the other picks the size of the page. A choice only one side has made is kept.
 */
function mergeBook(base: BookData | undefined, mine: BookData | undefined, theirs: BookData | undefined, hasBase: boolean, mineNewer: boolean, lose: (loser: BookData, side: 'a' | 'b') => void): BookData | undefined {
  const out: BookData = {}, lost: { a: BookData; b: BookData } = { a: {}, b: {} };
  for (const k of BOOK_KEYS) {
    const a = mine?.[k], b = theirs?.[k], z = base?.[k];
    const v = a !== undefined && b !== undefined ? pick3<unknown>(z, a, b, hasBase, mineNewer, (loser, side) => Object.assign(lost[side], { [k]: loser })) : hasBase && same(a ?? b, z) ? undefined : a ?? b;
    if (v !== undefined) Object.assign(out, { [k]: v });
  }
  for (const side of ['a', 'b'] as const) if (Object.keys(lost[side]).length) lose(lost[side], side);
  return Object.keys(out).length ? out : undefined;
}

const SCALARS = ['title', 'titlePage', 'paper', 'format', 'lockedPages', 'beatTemplate', 'revisions', 'fdx', 'schedule', 'print', 'pitch', 'pageSet', 'front'] as const;
const bare = (m: SceneMeta): Omit<SceneMeta, 'takes' | 'rev' | 'updatedAt'> => {
  const c: Partial<SceneMeta> = { ...m };
  delete c.takes; delete c.rev; delete c.updatedAt;
  return c;
};
const content = (s: Script): string => stable({ ...s, rev: 0, updatedAt: '', orderAt: undefined });

/**
 * Merges this device's copy of a script (mine) with another (theirs). `base` is the script as it
 * stood when the two last agreed, or null when they never did.
 */
export function mergeScript(base: Script | null, mine: Script, theirs: Script, ctx: MergeContext): { script: Script; kept: Kept[] } {
  const kept: Kept[] = [];
  const who = (side: 'a' | 'b') => (side === 'a' ? ctx.mine : ctx.theirs);
  const keep = (k: Omit<Kept, 'id' | 'at' | 'scriptId'>) => kept.push({ id: `${ctx.at}_${mine.id}_${k.thingId || k.kind}${kept.length ? `_${kept.length}` : ''}`, at: ctx.at, scriptId: mine.id, ...k });
  const mineNewer = wins(stampOf(mine), stampOf(theirs), () => content(mine), () => content(theirs));

  // Scenes. Where both sides changed the same scene, first try line by line: if no single line was
  // changed (or changed and deleted) on both sides, the two sets of changes simply go together.
  const baseUnits = base ? units(base.blocks) : undefined;
  const lineMerge = (z: Unit | undefined, a: Unit, b: Unit): Unit | null => {
    if (!z) return null;
    let clash = false;
    const aOrder = wins(unitStamp(a), unitStamp(b), () => plainText(a.blocks), () => plainText(b.blocks));
    const blocks = mergeList<Block>({ base: z.blocks, a: a.blocks, b: b.blocks, id: (x) => x.id, aWins: () => true, lose: () => { clash = true; }, aOrder });
    // A line one side deleted while the other changed it comes back in mergeList (the edit wins);
    // that is a clash too, for the writer to look at.
    const inA = new Set(a.blocks.map((x) => x.id)), inB = new Set(b.blocks.map((x) => x.id));
    if (blocks.some((x) => !inA.has(x.id) || !inB.has(x.id)) && z.blocks.some((x) => (!inA.has(x.id) || !inB.has(x.id)) && blocks.some((y) => y.id === x.id))) clash = true;
    if (clash || !blocks.length || (a.id && blocks[0].id !== a.id)) return null;
    return { id: a.id, blocks };
  };
  const mergedLines = new Map<string, Unit>();
  if (baseUnits) {
    const A = new Map(units(mine.blocks).map((u) => [u.id, u])), Z = new Map(baseUnits.map((u) => [u.id, u]));
    for (const b of units(theirs.blocks)) {
      const a = A.get(b.id), z = Z.get(b.id);
      if (!a || !z || same(a.blocks, b.blocks) || same(a.blocks, z.blocks) || same(b.blocks, z.blocks)) continue;
      const m = lineMerge(z, a, b);
      if (m) mergedLines.set(b.id, m);
    }
  }
  const sideUnits = (blocks: readonly Block[]) => units(blocks).map((u) => mergedLines.get(u.id) ?? u);
  const conflictTakes = new Map<string, SceneTake>();
  /** For a kept version whose lines got new ids: which side it was, and what each line was called there. */
  const copied: { side: 'a' | 'b'; from: string; to: string; ids: Map<string, string> }[] = [];
  const merged = mergeList<Unit>({
    base: baseUnits, a: sideUnits(mine.blocks), b: sideUnits(theirs.blocks),
    id: (u) => u.id,
    same: (x, y) => same(x.blocks, y.blocks),
    aWins: (a, b) => wins(unitStamp(a), unitStamp(b), () => plainText(a.blocks), () => plainText(b.blocks)),
    lose: (loser, winner, side) => {
      if (reads(loser.blocks) === reads(winner.blocks)) return; // they read the same: nothing to keep
      const label = `Conflict backup — ${who(side)} ${hhmm(ctx.at)}`;
      const blocks = copyBlocks(loser.blocks);
      if (loser.id) {
        const id = uid();
        conflictTakes.set(loser.id, { id, label, blocks, createdAt: ctx.at, from: 'conflict', device: who(side) });
        copied.push({ side, from: loser.id, to: id, ids: new Map(loser.blocks.map((b, i) => [b.id, blocks[i].id])) });
      }
      keep({ kind: loser.id ? 'scene' : 'opening', thingId: loser.id, device: who(side), label, text: short(plainText(loser.blocks)), blocks });
    },
    aOrder: (mine.orderAt ?? mine.updatedAt) >= (theirs.orderAt ?? theirs.updatedAt),
  });
  // The opening always comes first, and no block may be there twice (a line moved on one side
  // and edited in its old scene on the other): the second one gets an id of its own.
  merged.sort((x, y) => (x.id === '' ? -1 : y.id === '' ? 1 : 0));
  // A heading's id names its scene (card, takes), so where a heading and another line share an id
  // (a heading turned into action on one side, the scene edited on the other) the heading keeps it.
  const headings = new Set(merged.map((u) => u.id));
  const seen = new Set<string>();
  const blocks: Block[] = [];
  for (const u of merged) u.blocks.forEach((b, k) => {
    const isHead = k === 0 && b.id === u.id;
    blocks.push(seen.has(b.id) || (!isHead && headings.has(b.id)) ? { ...b, id: uid() } : b);
    if (isHead || !headings.has(b.id)) seen.add(b.id);
  });

  // Scene cards.
  const sceneIds = new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id));
  const scenes: Record<string, SceneMeta> = {};
  for (const id of new Set([...Object.keys(mine.scenes), ...Object.keys(theirs.scenes), ...conflictTakes.keys()])) {
    if (!sceneIds.has(id)) {
      // The scene is gone (deleted on one side, untouched on the other). A card or a take the other
      // side made for it since the last sync is still kept.
      const z = base?.scenes[id];
      for (const [m, side] of [[mine.scenes[id], 'a'], [theirs.scenes[id], 'b']] as const) {
        if (!m || (z && same(m, z))) continue;
        for (const t of m.takes ?? []) if (!z?.takes?.some((x) => x.id === t.id)) keep({ kind: 'scene', thingId: id, device: who(side), label: `${t.label} — take of a deleted scene`, text: short(plainText(t.blocks)), blocks: t.blocks });
        if (Object.keys(bare(m)).length && !(z && same(bare(m), bare(z)))) keep({ kind: 'card', thingId: id, device: who(side), label: `Card of a deleted scene — ${who(side)} ${hhmm(ctx.at)}`, text: short(m.synopsis ?? m.title ?? stable(bare(m))), value: bare(m) });
      }
      continue;
    }
    const a = mine.scenes[id], b = theirs.scenes[id], z = base?.scenes[id];
    let m: SceneMeta | undefined;
    if (a && b) {
      const aNew = wins({ at: a.updatedAt, rev: a.rev, dev: '' }, { at: b.updatedAt, rev: b.rev, dev: '' }, () => stable(a), () => stable(b));
      const fields = pick3(z ? bare(z) : undefined, bare(a), bare(b), !!z, aNew, (loser, side) => {
        keep({ kind: 'card', thingId: id, device: who(side), label: `Scene card — ${who(side)} ${hhmm(ctx.at)}`, text: short(stable(loser)), value: loser });
      });
      const takes = mergeList<SceneTake>({ base: z?.takes, a: a.takes ?? [], b: b.takes ?? [], id: (t) => t.id, aWins: () => aNew, aOrder: aNew });
      const top = aNew ? a : b;
      m = { ...fields, rev: Math.max(a.rev, b.rev), updatedAt: top.updatedAt };
      if (takes.length) m.takes = takes;
      // Where both had something to add, the card is new to both.
      if (!same(m, a) && !same(m, b)) { m.rev += 1; m.updatedAt = ctx.at; }
    } else m = a ?? b;
    const extra = conflictTakes.get(id);
    if (extra) {
      const have = m?.takes ?? [];
      // The same lost version is never kept twice (a sync that failed half-way is run again).
      if (!have.some((t) => reads(t.blocks) === reads(extra.blocks))) m = { ...(m ?? { rev: 0, updatedAt: '' }), takes: [...have, extra], rev: (m?.rev ?? 0) + 1, updatedAt: ctx.at };
    }
    if (m) scenes[id] = m;
  }

  // Beats and margin ink.
  const beats = mergeList<Beat>({
    base: base?.beats, a: mine.beats, b: theirs.beats, id: (x) => x.id, aWins: newerRow, aOrder: mineNewer,
    lose: (loser, _w, side) => keep({ kind: 'beat', thingId: loser.id, device: who(side), label: `Beat — ${who(side)} ${hhmm(ctx.at)}`, text: short(`${loser.title} ${loser.text}`), value: loser }),
  });
  const plots = mergeList<Plot>({
    base: base?.plots, a: mine.plots, b: theirs.plots, id: (x) => x.id, aWins: newerRow, aOrder: mineNewer,
    lose: (loser, _w, side) => keep({ kind: 'details', thingId: `plot-${loser.id}`, device: who(side), label: `Plotline — ${who(side)} ${hhmm(ctx.at)}`, text: loser.name, value: { plot: loser } }),
  });
  const blockIds = new Set(blocks.map((b) => b.id));
  const pins = mergeList<Pin>({
    base: base?.pins, a: mine.pins, b: theirs.pins, id: (x) => x.id, aWins: newerRow, aOrder: mineNewer,
    lose: (loser, _w, side) => keep({ kind: 'pin', thingId: loser.id, device: who(side), label: `Margin ink — ${who(side)} ${hhmm(ctx.at)}`, text: 'A drawn note', value: loser }),
  }).filter((p) => blockIds.has(p.blockId));

  const bookmarks = mergeList<Bookmark>({
    base: base?.bookmarks, a: mine.bookmarks ?? [], b: theirs.bookmarks ?? [], id: (x) => x.id, aWins: newerRow, aOrder: mineNewer,
    lose: () => {}, // a bookmark is a place, not writing: the newer name simply stands
  }).filter((p) => blockIds.has(p.blockId));

  // The rest: title, title page, paper, locks, revisions, voices.
  const lost: Record<string, unknown> = {};
  let loserSide: 'a' | 'b' = 'b';
  const out: Script = { ...(mineNewer ? mine : theirs), blocks, scenes, beats, pins, plots, bookmarks };
  for (const k of SCALARS) {
    const v = pick3<unknown>(base?.[k], mine[k], theirs[k], !!base, mineNewer, (loser, side) => { lost[k] = loser ?? null; loserSide = side; });
    const o = out as unknown as Record<string, unknown>;
    if (v === undefined) delete o[k]; else o[k] = v;
  }
  const voices: Script['voices'] = {};
  for (const name of new Set([...Object.keys(mine.voices), ...Object.keys(theirs.voices)])) {
    const a = mine.voices[name], b = theirs.voices[name], z = base?.voices?.[name];
    const v = !a || !b
      ? (z && same(a ?? b, z) ? undefined : a ?? b)
      : pick3(z, a, b, !!z, mineNewer, (loser, side) => { lost[`voice of ${name || 'the narrator'}`] = loser; loserSide = side; });
    if (v) voices[name] = v;
  }
  out.voices = voices;
  // Character cards, one by one.
  const cast: Script['cast'] = {};
  for (const name of new Set([...Object.keys(mine.cast), ...Object.keys(theirs.cast)])) {
    const a = mine.cast[name], b = theirs.cast[name], z = base?.cast?.[name];
    const v = !a || !b
      ? (z && same(a ?? b, z) ? undefined : a ?? b)
      : pick3(z, a, b, !!z, newerRow(a, b), (loser, side) => keep({ kind: 'details', thingId: `cast-${name}`, device: who(side), label: `Character card: ${name} — ${who(side)} ${hhmm(ctx.at)}`, text: short([loser.role, loser.goal, loser.notes].filter(Boolean).join(' · ')), value: { cast: { [name]: loser } } }));
    if (v) cast[name] = v;
  }
  out.cast = cast;
  // Location cards, one by one, the same way.
  const places: NonNullable<Script['places']> = {};
  for (const name of new Set([...Object.keys(mine.places ?? {}), ...Object.keys(theirs.places ?? {})])) {
    const a = mine.places?.[name], b = theirs.places?.[name], z = base?.places?.[name];
    const v = !a || !b
      ? (z && same(a ?? b, z) ? undefined : a ?? b)
      : pick3(z, a, b, !!z, newerRow(a, b), (loser, side) => keep({ kind: 'details', thingId: `place-${name}`, device: who(side), label: `Location card: ${name} — ${who(side)} ${hhmm(ctx.at)}`, text: short([loser.address, loser.contact, loser.notes].filter(Boolean).join(' · ')), value: { places: { [name]: loser } } }));
    if (v) places[name] = v;
  }
  if (Object.keys(places).length) out.places = places; else delete out.places;
  // The page planner, one page and one panel at a time.
  const comic = mergePlan(base?.comic, mine.comic, theirs.comic, !!base, mineNewer, ctx.at, (loser, id, side) => keep({ kind: 'details', thingId: `plan-${id}`, device: who(side), label: `Page planner — ${who(side)} ${hhmm(ctx.at)}`, text: loser.panels[id]?.sketchId ? 'A panel, with its drawing' : loser.panels[id] ? 'A panel' : loser.pages[id]?.cells ? 'The layout of a page' : loser.pages[id]?.art ? 'The picture on a page' : 'How far a page has come', value: { comic: loser } }));
  // A kept version of a comic page keeps its layout, balloons and drawings: its panels have new ids now.
  let planned = comic;
  for (const c of copied) {
    const own = (c.side === 'a' ? mine : theirs).comic, was = own && carryPlan(own, c.ids, { from: c.from, to: c.to });
    if (!was || was === own) continue;
    const mineOnly = <T,>(z: Record<string, T>, old: Record<string, T>) => Object.fromEntries(Object.entries(z).filter(([id]) => !(id in old)));
    planned = { ...planned, pages: { ...planned?.pages, ...mineOnly(was.pages, own.pages) }, panels: { ...planned?.panels, ...mineOnly(was.panels, own.panels) } };
  }
  if (planned) out.comic = planned; else delete out.comic;
  // A game script: links, conditions, what is remembered, line ids.
  const N = new Map(blocks.map((b) => [b.id, b.text]));
  let game = mergeGame(base?.game, mine.game, theirs.game, !!base, mineNewer, ctx.at, (loser, id, side) => keep({ kind: 'details', thingId: `game-${id}`, device: who(side), label: `Story links — ${who(side)} ${hhmm(ctx.at)}`, text: loser.vars[0] ? `What the game remembers: ${loser.vars[0].name}` : short(`Where a line leads, or when it is shown${N.get(id)?.trim() ? `: ${N.get(id)}` : ''}`), value: { game: loser } }));
  // The lines of a kept version have new ids: what stood beside them, and their line ids, go along.
  for (const c of copied) {
    const side = c.side === 'a' ? mine : theirs, was = carryGame(side.game, side.blocks, c.ids, true);
    if (!was || was === side.game) continue;
    const back = new Set(c.ids.values()), only = <T,>(z: Record<string, T> | undefined) => Object.fromEntries(Object.entries(z ?? {}).filter(([id]) => back.has(id)));
    game = orNoGame({ vars: [], ...game, lines: { ...game?.lines, ...only(was.lines) }, ids: { ...game?.ids, ...only(was.ids) } });
  }
  game = settleIds(blocks, game);
  if (game) out.game = game; else delete out.game;
  const book = mergeBook(base?.book, mine.book, theirs.book, !!base, mineNewer, (loser, side) => keep({ kind: 'details', thingId: 'book', device: who(side), label: `Choices for the book — ${who(side)} ${hhmm(ctx.at)}`, text: short(Object.keys(loser).map((k) => BOOK_WORDS[k as keyof BookData]).join(', ')), value: { book: loser } }));
  if (book) out.book = book; else delete out.book;
  if (Object.keys(lost).length) keep({ kind: 'details', thingId: 'details', device: who(loserSide), label: `Script details — ${who(loserSide)} ${hhmm(ctx.at)}`, text: short(Object.keys(lost).join(', ')), value: lost });

  const marks = mergeMarks(out, mine, theirs);
  if (marks) out.marks = marks; else delete out.marks;

  // Whose it is now: unchanged from one side keeps that side's stamp, anything else is a new version.
  out.createdAt = mine.createdAt < theirs.createdAt ? mine.createdAt : theirs.createdAt;
  // Where both read the same and only the stamps differ, the newer stamp, or two devices would hand it back and forth.
  const text = content(out), isMine = text === content(mine), isTheirs = text === content(theirs);
  const from = isMine && (mineNewer || !isTheirs) ? mine : isTheirs ? theirs : null;
  if (from) { out.rev = from.rev; out.updatedAt = from.updatedAt; }
  else { out.rev = Math.max(mine.rev, theirs.rev) + 1; out.updatedAt = ctx.at; }
  const orderAt = [mine.orderAt, theirs.orderAt].filter((x): x is string => !!x).sort().pop();
  if (orderAt) out.orderAt = orderAt; else delete out.orderAt;
  return { script: out, kept };
}

// ---------- rows: notes, sketches, series ----------
type Row = { id: string; rev: number; updatedAt: string; deleted?: boolean };
/** A row deleted on one side and edited on the other stays; two different edits keep the newer and report the other. */
function mergeRows<T extends Row>(base: readonly T[] | undefined, a: readonly T[], b: readonly T[], lose: (loser: T, side: 'a' | 'b') => void, both?: (z: T | undefined, a: T, b: T) => T): T[] {
  const O = new Map((base ?? []).map((r) => [r.id, r]));
  const B = new Map(b.map((r) => [r.id, r]));
  const out: T[] = [];
  const done = new Set<string>();
  for (const x of a) {
    done.add(x.id);
    const y = B.get(x.id), z = O.get(x.id);
    if (!y || same(x, y)) out.push(x);
    else if (z && same(x, z)) out.push(y);
    else if (z && same(y, z)) out.push(x);
    else if (!!x.deleted !== !!y.deleted) out.push(x.deleted ? y : x); // the edit wins over the delete
    else if (x.deleted) out.push(x);
    else if (both) out.push(both(z, x, y));
    else if (newerRow(x, y)) { out.push(x); lose(y, 'b'); }
    else { out.push(y); lose(x, 'a'); }
  }
  for (const y of b) if (!done.has(y.id)) out.push(y);
  return out;
}

function mergeShow(base: Show | undefined, mine: Show, theirs: Show, ctx: MergeContext, kept: Kept[]): Show {
  const who = (side: 'a' | 'b') => (side === 'a' ? ctx.mine : ctx.theirs);
  const mineNewer = newerRow(mine, theirs);
  const title = pick3(base?.title, mine.title, theirs.title, !!base, mineNewer, (loser, side) =>
    kept.push({ id: `${ctx.at}_${mine.id}_title`, at: ctx.at, kind: 'show', showId: mine.id, thingId: mine.id, device: who(side), label: `Series name — ${who(side)} ${hhmm(ctx.at)}`, text: loser, value: loser }));
  const episodes = mergeList<Episode>({ base: base?.episodes, a: mine.episodes, b: theirs.episodes, id: (e) => e.scriptId, aWins: () => mineNewer, aOrder: mineNewer });
  const bible = mergeList<BibleEntry>({
    base: base?.bible, a: mine.bible, b: theirs.bible, id: (e) => e.id, aWins: newerRow, aOrder: mineNewer,
    lose: (loser, _w, side) => kept.push({ id: `${ctx.at}_${mine.id}_${loser.id}`, at: ctx.at, kind: 'entry', showId: mine.id, thingId: loser.id, device: who(side), label: `Bible: ${loser.name} — ${who(side)} ${hhmm(ctx.at)}`, text: short(loser.text), value: loser }),
  });
  const out: Show = { ...(mineNewer ? mine : theirs), title, episodes, bible, createdAt: mine.createdAt < theirs.createdAt ? mine.createdAt : theirs.createdAt };
  const body = (s: Show) => stable({ ...s, rev: 0, updatedAt: '' });
  const from = body(out) === body(mine) ? mine : body(out) === body(theirs) ? theirs : null;
  if (from) { out.rev = from.rev; out.updatedAt = from.updatedAt; }
  else { out.rev = Math.max(mine.rev, theirs.rev) + 1; out.updatedAt = ctx.at; }
  return out;
}

// ---------- everything ----------
const unchanged = (x: { rev: number; updatedAt: string }, z: { rev: number; updatedAt: string }) => x.rev === z.rev && x.updatedAt === z.updatedAt;

/**
 * Merges this device's whole library with another copy of it. `base` is the library as both sides
 * had it after the last sync, or null for a first sync or a backup file.
 */
export function mergeLibrary(base: Library | null, mine: Library, theirs: Library, ctx: MergeContext): { library: Library; kept: Kept[] } {
  const kept: Kept[] = [];
  const who = (side: 'a' | 'b') => (side === 'a' ? ctx.mine : ctx.theirs);
  const O = new Map((base?.scripts ?? []).map((s) => [s.id, s]));
  const B = new Map(theirs.scripts.map((s) => [s.id, s]));
  const scripts: Script[] = [];
  const deleted: Record<string, string> = {};
  /** A script one side no longer has. Gone for good only if the other side left it as it was. */
  const lone = (s: Script, side: 'a' | 'b') => {
    const z = O.get(s.id);
    if (!z || !unchanged(s, z)) { scripts.push(s); return; }
    const gone = (side === 'a' ? theirs : mine).deleted[s.id] ?? ctx.at;
    deleted[s.id] = gone;
    // Deleted on the other device: it leaves this one too, but a copy is kept in case that was a slip.
    if (side === 'a') kept.push({ id: `${ctx.at}_${s.id}_script`, at: ctx.at, kind: 'script', scriptId: s.id, thingId: s.id, device: ctx.mine, label: `Deleted on ${ctx.theirs}: ${s.title}`, text: short(plainText(s.blocks.slice(0, 6))), value: s });
  };
  const seen = new Set<string>();
  for (const a of mine.scripts) {
    seen.add(a.id);
    const b = B.get(a.id);
    if (!b) { lone(a, 'a'); continue; }
    if (same(a, b)) { scripts.push(a); continue; }
    // An app from before books and games leaves out what it does not know: that is never a removal (marks.ts).
    const z = O.get(a.id) ?? null, r = mergeScript(z, putBack(z, b, a), putBack(z, a, b), ctx);
    scripts.push(r.script); kept.push(...r.kept);
  }
  for (const b of theirs.scripts) if (!seen.has(b.id)) lone(b, 'b');
  const have = new Set(scripts.map((s) => s.id));
  for (const [id, at] of [...Object.entries(mine.deleted), ...Object.entries(theirs.deleted)]) if (!have.has(id) && !(deleted[id] > at)) deleted[id] = at;

  const shows = mergeRows<Show>(base?.shows, mine.shows, theirs.shows, () => {}, (z, a, b) => mergeShow(z, a, b, ctx, kept));
  const scratch = mergeRows<ScratchNote>(base?.scratch, mine.scratch, theirs.scratch, (loser, side) =>
    kept.push({ id: `${ctx.at}_note_${loser.id}`, at: ctx.at, kind: 'note', thingId: loser.id, device: who(side), label: `Scratchpad note — ${who(side)} ${hhmm(ctx.at)}`, text: short(loser.text) || 'A drawn note', value: loser }));
  const sketches = mergeRows<Sketch>(base?.sketches, mine.sketches, theirs.sketches, (loser, side) =>
    kept.push({ id: `${ctx.at}_sketch_${loser.id}`, at: ctx.at, kind: 'sketch', thingId: loser.id, device: who(side), label: `Drawing — ${who(side)} ${hhmm(ctx.at)}`, text: 'A drawing', value: loser }));
  return { library: { scripts, shows, scratch, sketches, deleted }, kept };
}
