// Plays a story: what is shown, which choices there are, what the game remembers. Every step gives a
// new state and changes none, so going back is keeping the old one. The exported Ink does exactly the
// same (src/game/agree.test.ts plays both side by side). Pure.
import { OPENING, startOf, valueFor } from '../model/game';
import type { Choice, Effect, GameVar, Node, Said, Story, Test, Value } from '../model/game';

export type Shown =
  | { k: 'scene'; id: string; n: string; name: string }
  | { k: 'text'; id: string; text: string }
  | { k: 'say'; id: string; who: string; lines: Said[] }
  | { k: 'picked'; id: string; text: string }
  | { k: 'end'; id: string; text: string };
/** Why the story is not going on by itself: it waits for a choice, it has ended, or it ran out. */
export type Halt = 'choose' | 'end' | 'stop' | 'gone' | 'loop';
interface Frame { nodes: readonly Node[]; i: number; to?: string | null }
export interface State {
  scene: string;
  frames: readonly Frame[];
  vars: Readonly<Record<string, Value>>;
  /** Choices that were taken, and scenes that were entered. */
  picked: ReadonlySet<string>;
  been: ReadonlySet<string>;
  /** What was shown since the start of this playing, oldest first. */
  log: readonly Shown[];
  choices: readonly Choice[];
  halt: Halt;
  /** The line it halted at. */
  spot: string;
}

export function holds(m: { if?: Test[]; any?: true }, vars: Readonly<Record<string, Value>>, been: ReadonlySet<string>, known: ReadonlyMap<string, GameVar>): boolean {
  // A condition about something that is no longer remembered is left out, as it is in the exports.
  const tests = (m.if ?? []).filter((t) => t.seen || known.has(t.var));
  if (!tests.length) return true;
  const one = (t: Test): boolean => {
    if (t.seen) return been.has(t.seen) === (t.value !== false);
    const v = known.get(t.var)!, a = vars[v.id] ?? startOf(v), b = valueFor(v.kind, t.value);
    return t.op === 'not' ? a !== b : v.kind === 'number' && t.op === 'least' ? a >= b : v.kind === 'number' && t.op === 'most' ? a <= b : a === b;
  };
  return m.any ? tests.some(one) : tests.every(one);
}
export function changed(vars: Readonly<Record<string, Value>>, set: readonly Effect[] | undefined, known: ReadonlyMap<string, GameVar>): Readonly<Record<string, Value>> {
  if (!set?.length) return vars;
  const out = { ...vars };
  for (const e of set) {
    const v = known.get(e.var);
    if (!v) continue;
    const x = valueFor(v.kind, e.value);
    out[v.id] = v.kind === 'number' && e.op !== 'set' ? (out[v.id] as number) + (e.op === 'add' ? 1 : -1) * (x as number) : x;
  }
  return out;
}

const LIMIT = 5000;
/** Goes on until there is something to choose, or nothing more. */
function run(story: Story, s: State): State {
  const known = new Map(story.vars.map((v) => [v.id, v])), log = [...s.log];
  let { scene, vars } = s, frames = s.frames.map((f) => ({ ...f }));
  const been = new Set(s.been);
  let spot = s.spot;
  const stop = (halt: Halt, choices: readonly Choice[] = []): State => ({ scene, frames, vars, picked: s.picked, been, log, choices, halt, spot });
  const enter = (id: string): boolean => {
    const x = story.at.get(id);
    if (!x) return false;
    scene = id; spot = id; been.add(id);
    vars = changed(vars, x.set, known);
    log.push({ k: 'scene', id, n: x.n, name: x.name });
    frames = [{ nodes: x.body, i: 0 }];
    return true;
  };
  if (!frames.length && !enter(scene)) return stop('gone');
  for (let n = 0; n < LIMIT; n++) {
    const f = frames[frames.length - 1];
    if (!f) return stop('stop');
    if (f.i >= f.nodes.length) {
      frames.pop();
      if (f.to !== undefined && (f.to === null || !enter(f.to))) return stop('gone');
      continue;
    }
    const x = f.nodes[f.i++];
    if (x.k === 'join') continue;
    if (x.k === 'group') {
      const open = x.choices.filter((c) => !(c.once && s.picked.has(c.id)) && holds(c, vars, been, known));
      if (!open.length) continue;
      spot = x.id;
      return stop('choose', open);
    }
    if (!holds(x, vars, been, known)) continue;
    spot = x.id;
    if (x.k === 'text' && x.text) log.push({ k: 'text', id: x.id, text: x.text });
    if (x.k === 'say') log.push({ k: 'say', id: x.id, who: x.who, lines: x.lines });
    vars = changed(vars, x.set, known);
    if (x.k === 'end') { log.push({ k: 'end', id: x.id, text: x.text }); return stop('end'); }
    if (x.k === 'go') { if (x.to === undefined) return stop('stop'); if (x.to === null || !enter(x.to)) return stop('gone'); }
  }
  return stop('loop');
}
export function start(story: Story, scene = story.scenes[0]?.id ?? '', vars?: Readonly<Record<string, Value>>): State {
  return run(story, { scene, frames: [], vars: vars ?? Object.fromEntries(story.vars.map((v) => [v.id, startOf(v)])), picked: new Set(), been: new Set(), log: [], choices: [], halt: 'stop', spot: scene });
}
export function pick(story: Story, s: State, id: string): State {
  const c = s.choices.find((x) => x.id === id);
  if (!c) return s;
  const known = new Map(story.vars.map((v) => [v.id, v]));
  return run(story, { ...s, vars: changed(s.vars, c.set, known), picked: new Set([...s.picked, c.id]), log: [...s.log, { k: 'picked', id: c.id, text: c.text }], frames: [...s.frames, { nodes: c.body, i: 0, ...(c.to !== undefined ? { to: c.to } : {}) }], choices: [] });
}

/** Every line, choice and ending there is to see, and how many of them have been seen. */
export function coverage(story: Story, seen: ReadonlySet<string>): { lines: [number, number]; choices: [number, number]; endings: [number, number]; scenes: [number, number]; left: string[] } {
  const out = { lines: [0, 0] as [number, number], choices: [0, 0] as [number, number], endings: [0, 0] as [number, number], scenes: [0, 0] as [number, number], left: [] as string[] };
  const one = (k: 'lines' | 'choices' | 'endings' | 'scenes', id: string) => { out[k][1]++; if (seen.has(id)) out[k][0]++; else if (k !== 'lines') out.left.push(id); };
  const walk = (nodes: readonly Node[]) => { for (const x of nodes) { if (x.k === 'say' || (x.k === 'text' && x.text)) one('lines', x.id); if (x.k === 'end') one('endings', x.id); if (x.k === 'group') for (const c of x.choices) { one('choices', c.id); walk(c.body); } } };
  for (const s of story.scenes) { if (s.id !== OPENING) one('scenes', s.id); walk(s.body); }
  return out;
}
/** What a playing has shown, by line. */
export const seenIn = (s: State): string[] => s.log.map((x) => x.id);
