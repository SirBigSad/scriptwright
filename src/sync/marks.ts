// Two devices update at different times, so this device may sync with one whose app is older and has
// never heard of books, games or the page planner. That app reads a script, drops the parts it does
// not know, and sends the rest back, with the script's own stamp unchanged. Read plainly, that says
// "all of this was removed over there", and it would be thrown away here too.
//
// So every part that came after build 26 carries a mark, `Script.marks`: the moment it was first
// there, and the same with a "-" in front once a writer took it out. An older app drops the marks
// with the rest. The rule: a part that is missing and not marked as taken out was never known on
// that side, and is not a removal. Pure.
import type { Block, Script } from '../model/ast';
import { carryGame } from '../model/game';
import type { GameData } from '../model/game';
import { carryPlan } from '../model/planner';
import type { ComicPlan } from '../model/planner';

/** The parts of a script no app up to build 26 knows. A new part of a script goes here too. */
export const LATE = ['format', 'pageSet', 'front', 'comic', 'game', 'book'] as const;
export type Late = (typeof LATE)[number];
export type Marks = Partial<Record<Late, string>>;
/** The formats that came after build 26; it reads a script in one of them as a screenplay. */
const LATE_FORMATS: readonly string[] = ['game', 'book'];

const holds = (s: Script | null | undefined, k: Late): boolean => !!s && (k === 'format' ? LATE_FORMATS.includes(s.format ?? '') : s[k] !== undefined);
const isGone = (m: string | undefined): boolean => !!m?.startsWith('-');
const born = (m: string | undefined): string | undefined => m?.replace(/^-/, '');
const withAll = (s: Script, marks: Marks): Script => {
  const out: Script = { ...s, marks };
  if (!Object.keys(marks).length) delete out.marks;
  return out;
};

/** The marks of a script about to be stored, from the copy it replaces. The same script again when they are right already. */
export function markLate(was: Script | undefined, next: Script): Script {
  const marks: Marks = {};
  for (const k of LATE) {
    const m = was?.marks?.[k] ?? next.marks?.[k], here = holds(next, k), before = holds(was, k);
    // Put back after it was taken out, it is the same part as before: it keeps its first moment.
    if (here) { const v = m ? born(m) : was && before ? undefined : next.updatedAt; if (v) marks[k] = v; }
    else if (m || before) marks[k] = `-${born(m) ?? next.updatedAt}`;
  }
  const same = LATE.every((k) => marks[k] === next.marks?.[k]);
  return same ? next : withAll(next, marks);
}

/** The marks of two copies that became one. */
export function mergeMarks(out: Script, mine: Script, theirs: Script): Marks | undefined {
  const marks: Marks = {};
  for (const k of LATE) {
    const all = [mine.marks?.[k], theirs.marks?.[k]].filter((x): x is string => !!x), first = all.map((x) => born(x)!).sort()[0];
    if (holds(out, k)) { if (first) marks[k] = first; continue; }
    const g = all.filter(isGone).sort()[0];
    // Each side took out a different piece, and nothing is left of the part: that is a removal too,
    // though neither side had marked one.
    if (g) marks[k] = g; else if (first || holds(mine, k) || holds(theirs, k)) marks[k] = `-${first ?? [mine.updatedAt, theirs.updatedAt].sort()[0]}`;
  }
  return Object.keys(marks).length ? marks : undefined;
}

/** Everything of `z` that `s` does not have, under what it has. */
function fill<K extends Late>(k: K, z: Script[K], s: Script[K]): Script[K] {
  if (k === 'game') {
    const a = z as GameData, b = s as GameData, out: GameData = { vars: [...b.vars, ...a.vars.filter((v) => !b.vars.some((x) => x.id === v.id))], lines: { ...a.lines, ...b.lines } };
    if (a.ids || b.ids) out.ids = { ...a.ids, ...b.ids };
    if (a.map || b.map) out.map = { ...a.map, ...b.map };
    return out as Script[K];
  }
  if (k === 'comic') { const a = z as ComicPlan, b = s as ComicPlan; return { ...a, ...b, pages: { ...a.pages, ...b.pages }, panels: { ...a.panels, ...b.panels } } as Script[K]; }
  if (k === 'book' || k === 'pageSet') return { ...(z as object), ...(s as object) } as Script[K];
  return s; // one thing, not many: the merge itself picks
}

/**
 * One side of a merge, with what an older app left out of it put back: from the last sync's copy, or
 * from the other side where the two never synced. `s` itself when nothing was left out.
 */
export function putBack(base: Script | null, other: Script, s: Script): Script {
  const from = base ?? other;
  let out = s;
  const edit = (c: Partial<Script>) => { out = { ...out, ...c }; };
  const marks: Marks = { ...s.marks };
  for (const k of LATE) {
    if (!holds(from, k) || isGone(s.marks?.[k])) continue;
    if (!holds(s, k)) {
      // A format build 26 does know was picked over there: that is a choice of its own.
      if (k === 'format' && s.format) continue;
      edit({ [k]: from[k] });
      if (from.marks?.[k]) marks[k] = from.marks[k];
    } else if (base && base.marks?.[k] !== s.marks?.[k]) {
      // Begun a second time on a device that had only seen the script without it: what is not there was never seen there.
      const v = fill(k, from[k], s[k]);
      if (v !== s[k]) edit({ [k]: v });
    }
  }
  if (out !== s) out = withAll(out, marks);
  // The same inside parts it does know. Here an empty value, not a missing one, says that it was taken out.
  if (from.titlePage.issue && out.titlePage.issue === undefined) edit({ titlePage: { ...out.titlePage, issue: from.titlePage.issue } });
  for (const [id, m] of Object.entries(out.scenes)) {
    const goal = from.scenes[id]?.goal;
    if (goal && m.goal === undefined) edit({ scenes: { ...out.scenes, [id]: { ...m, goal } } });
  }
  return base ? carryKept(base, s, out) : out;
}

/**
 * An older app that keeps the version that lost a merge gives its lines new ids, and knows nothing
 * of what stood beside them. Where such a version is, line for line, the scene both had, its layout,
 * drawings, links and line ids go along with it now.
 */
function carryKept(base: Script, s: Script, out: Script): Script {
  if ((!base.comic || s.comic) && (!base.game || s.game)) return out;
  for (const [id, m] of Object.entries(s.scenes)) for (const t of m.takes ?? []) {
    if (t.from !== 'conflict' || base.scenes[id]?.takes?.some((x) => x.id === t.id)) continue;
    const at = base.blocks.findIndex((b) => b.id === id), was: Block[] = [];
    for (let i = at; i >= 0 && i < base.blocks.length && (i === at || base.blocks[i].type !== 'scene'); i++) was.push(base.blocks[i]);
    // Its lines in order, each found by its words; a line written or changed over there has nothing here.
    const ids = new Map<string, string>();
    let from = 0;
    for (const b of t.blocks) {
      const k = was.findIndex((x, i) => i >= from && x.type === b.type && x.text === b.text);
      if (k < 0) continue;
      from = k + 1;
      if (was[k].id !== b.id) ids.set(was[k].id, b.id);
    }
    if (!ids.size) continue;
    if (base.comic && !s.comic) out = { ...out, comic: carryPlan(out.comic, ids, { from: id, to: t.id }) };
    if (base.game && !s.game) out = { ...out, game: carryGame(out.game, base.blocks, ids, true) };
  }
  return out;
}
