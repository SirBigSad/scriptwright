// The story as a net of places the player can stand, worked out from the script: what follows what.
// The warnings, the length and the way through all read this one net. Only what is certain is said:
// where a condition may or may not hold, both ways are taken to be possible. Pure.
import type { Block } from '../model/ast';
import { OPENING, namesOf, sceneNames, sceneWords, startOf, storyOf, usesOf, valueFor, valueWords } from '../model/game';
import type { Choice, GameData, GameVar, Node, Story, StoryScene, Test, Value } from '../model/game';

/** A place in the net: a line, a choice, a scene's heading. `STOP`, `END` and `GONE` are where a story stops. */
export const STOP = '#stop', END = '#end', GONE = '#gone';
export interface Place {
  id: string; scene: string; kind: 'scene' | Node['k'] | 'choice';
  words: number;
  out: string[];
  /** It stops the story only when its condition fails, or when none of its choices can be shown. */
  maybe?: true;
  /** For a choice: nothing is inside it and it leads nowhere by itself. */
  bare?: true;
}
export interface Net { story: Story; at: Map<string, Place>; start: string | null }

const count = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** What a remembered thing can ever be. Every change that stands in the script is taken to be able to happen. */
interface Range { v: GameVar; values: Set<Value>; lo: number; hi: number; moves: boolean; changes: number }
function ranges(blocks: readonly Block[], game: GameData | undefined): Map<string, Range> {
  const out = new Map<string, Range>();
  for (const v of game?.vars ?? []) {
    const s = startOf(v), n = typeof s === 'number' ? s : 0;
    out.set(v.id, { v, values: new Set([s]), lo: n, hi: n, moves: false, changes: 0 });
  }
  for (const b of blocks) for (const e of game?.lines[b.id]?.set ?? []) {
    const r = out.get(e.var);
    if (!r) continue;
    const x = valueFor(r.v.kind, e.value);
    r.changes++;
    if (r.v.kind === 'number' && e.op !== 'set') { const n = (e.op === 'add' ? 1 : -1) * (x as number); if (n) r.moves = true; if (n > 0) r.hi = Infinity; if (n < 0) r.lo = -Infinity; }
    else { r.values.add(x); if (typeof x === 'number') { r.lo = Math.min(r.lo, x); r.hi = Math.max(r.hi, x); } }
  }
  return out;
}
/** Whether a single condition can never hold, whatever the player does. */
function never(t: Test, all: Map<string, Range>, scenes: ReadonlySet<string>): boolean {
  if (t.seen) return t.value !== false && !scenes.has(t.seen);
  const r = all.get(t.var);
  if (!r) return false;
  const x = valueFor(r.v.kind, t.value);
  if (r.v.kind === 'number') {
    const n = x as number;
    if (t.op === 'least') return r.hi < n;
    if (t.op === 'most') return r.lo > n;
    if (t.op === 'not') return !r.moves && r.values.size === 1 && r.values.has(n);
    return r.moves ? n < r.lo || n > r.hi : !r.values.has(n);
  }
  return t.op === 'not' ? r.values.size === 1 && r.values.has(x) : !r.values.has(x);
}
/** Whether two conditions about the same thing can never hold at once. */
function clash(a: Test, b: Test, vars: ReadonlyMap<string, GameVar>): boolean {
  if (a.seen || b.seen) return !!a.seen && a.seen === b.seen && (a.value === false) !== (b.value === false);
  const v = vars.get(a.var);
  if (!v || a.var !== b.var) return false;
  const x = valueFor(v.kind, a.value), y = valueFor(v.kind, b.value);
  if (v.kind === 'flag') return ((a.op === 'not') !== (x === true)) !== ((b.op === 'not') !== (y === true));
  const fits = (t: Test, z: Value, n: Value) => (t.op === 'is' ? n === z : t.op === 'not' ? n !== z : t.op === 'least' ? (n as number) >= (z as number) : (n as number) <= (z as number));
  if (a.op === 'is') return !fits(b, y, x);
  if (b.op === 'is') return !fits(a, x, y);
  return v.kind === 'number' && ((a.op === 'least' && b.op === 'most' && (x as number) > (y as number)) || (a.op === 'most' && b.op === 'least' && (y as number) > (x as number)));
}
const holdsNever = (m: { if?: Test[]; any?: true }, all: Map<string, Range>, vars: ReadonlyMap<string, GameVar>, scenes: ReadonlySet<string>): boolean => {
  if (!m.if?.length) return false;
  if (m.any) return m.if.every((t) => never(t, all, scenes));
  return m.if.some((t, i) => never(t, all, scenes) || m.if!.some((u, k) => k > i && clash(t, u, vars)));
};
/** Whether one of these single conditions always holds: "yes" beside "no", "at least 3" beside "at most 2". */
function covers(list: readonly { if?: Test[]; any?: true }[], vars: ReadonlyMap<string, GameVar>): boolean {
  const all = list.flatMap((m) => (m.if?.length === 1 || m.any ? m.if ?? [] : []));
  return all.some((a, i) => all.some((b, k) => {
    if (k <= i) return false;
    if (a.seen || b.seen) return !!a.seen && a.seen === b.seen && (a.value === false) !== (b.value === false);
    const v = vars.get(a.var);
    if (!v || a.var !== b.var) return false;
    const x = valueFor(v.kind, a.value), y = valueFor(v.kind, b.value);
    if (v.kind === 'flag') return ((a.op === 'not') !== (x === true)) !== ((b.op === 'not') !== (y === true));
    if ((a.op === 'is' && b.op === 'not') || (a.op === 'not' && b.op === 'is')) return x === y;
    if (v.kind !== 'number') return false;
    const [lo, hi] = a.op === 'least' && b.op === 'most' ? [x, y] : a.op === 'most' && b.op === 'least' ? [y, x] : [1, -1];
    return (lo as number) <= (hi as number) + 1;
  }));
}

export function netOf(blocks: readonly Block[], game: GameData | undefined, given?: Story): Net {
  const story = given ?? storyOf(blocks, game), at = new Map<string, Place>(), all = ranges(blocks, game), vars = new Map(story.vars.map((v) => [v.id, v])), live = new Set(story.scenes.map((s) => s.id));
  const dead = (m: { if?: Test[]; any?: true }) => holdsNever(m, all, vars, live);
  const exit = (to: string | null | undefined, then: string): string => (to === undefined ? then : to ?? GONE);
  const lay = (nodes: readonly Node[], s: StoryScene, then: string): string => {
    let next = then;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const x = nodes[i], place: Place = { id: x.id, scene: s.id, kind: x.k, words: 0, out: [next] };
      if (x.k === 'text') place.words = count(x.text);
      else if (x.k === 'say') place.words = x.lines.reduce((n, l) => n + count(l.text), 0);
      else if (x.k === 'end' || x.k === 'go') {
        const to = x.k === 'end' ? END : exit(x.to, STOP);
        const no = dead(x);
        place.out = no ? [next] : x.if ? [to, next] : [to];
        if (x.if) {
          place.maybe = true;
          // "If yes go there" followed by "if no go here": one of the two always holds.
          for (let k = i - 1, list = [x as { if?: Test[]; any?: true }]; k >= 0; k--) { const y = nodes[k]; if ((y.k !== 'go' && y.k !== 'end') || !y.if) break; list = [...list, y]; if (covers(list, vars)) { place.out = [to]; break; } }
        }
      } else if (x.k === 'group') {
        const open = x.choices.filter((c) => !dead(c));
        place.out = open.map((c) => c.id);
        if (open.every((c) => c.if || c.once) && !(open.every((c) => !c.once) && covers(open, vars))) { place.out.push(next); place.maybe = true; }
        for (const c of x.choices) {
          const last = exit(c.to, next), body = lay(c.body, s, last);
          at.set(c.id, { id: c.id, scene: s.id, kind: 'choice', words: count(c.text), out: [body], ...(c.to === undefined && !c.body.length ? { bare: true as const } : {}) });
        }
      }
      at.set(x.k === 'group' ? `${x.id}*` : x.id, place);
      next = x.k === 'group' ? `${x.id}*` : x.id;
    }
    return next;
  };
  for (const s of story.scenes) at.set(s.id, { id: s.id, scene: s.id, kind: 'scene', words: 0, out: [lay(s.body, s, STOP)] });
  return { story, at, start: story.scenes[0]?.id ?? null };
}

/** Every place the player might come to. */
export function reached(net: Net, from = net.start): Set<string> {
  const seen = new Set<string>(), todo = from ? [from] : [];
  while (todo.length) { const x = todo.pop()!; if (seen.has(x)) continue; seen.add(x); for (const y of net.at.get(x)?.out ?? []) if (!seen.has(y)) todo.push(y); }
  return seen;
}

export type WarnKind = 'stop' | 'nowhere' | 'maybe' | 'gone' | 'unlinked' | 'alone' | 'after' | 'never' | 'lost' | 'unused' | 'unset' | 'loop' | 'none';
export interface Warning {
  kind: WarnKind;
  /** The line to go to; for something remembered, its own id is in `thing`. */
  id: string | null;
  scene?: string;
  thing?: string;
  what: string;
}
const short = (t: string, n = 48): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const choiceSaid = (c: Choice, first = false): string => (c.text ? `${first ? 'The choice ' : ''}“${short(c.text)}”` : `Choice ${c.n}`);

/** Everything about the story that is certainly not right, in script order. */
export function warnings(blocks: readonly Block[], game: GameData | undefined): Warning[] {
  const net = netOf(blocks, game), { story, at } = net, out: Warning[] = [];
  const vars = new Map(story.vars.map((v) => [v.id, v])), all = ranges(blocks, game), live = new Set(story.scenes.map((s) => s.id)), N = namesOf(blocks, game);
  if (!story.scenes.length) return [];
  const got = reached(net), choices = new Map<string, Choice>();
  const add = (kind: WarnKind, id: string | null, what: string, more: Partial<Warning> = {}) => out.push({ kind, id, scene: id ? at.get(id)?.scene : undefined, what, ...more });
  const stops = (p: Place | undefined) => !!p?.out.includes(STOP);
  const walk = (nodes: readonly Node[], s: StoryScene) => {
    let shut = false;
    nodes.forEach((x) => {
      if (shut && x.k !== 'join') { add('after', x.id, 'The story has already gone somewhere else before this line, so nobody will ever see it.'); shut = false; }
      const p = at.get(x.k === 'group' ? `${x.id}*` : x.id), here = got.has(x.k === 'group' ? `${x.id}*` : x.id);
      if (x.k !== 'group' && x.k !== 'join' && holdsNever(x, all, vars, live)) add('never', x.id, 'This can never be shown: its condition can never be true.');
      if ((x.k === 'text' || x.k === 'say' || x.k === 'go' || x.k === 'end') && x.if?.some((t) => (t.seen ? !N.scenes.has(t.seen) : !vars.has(t.var)))) add('lost', x.id, 'Its condition asks about something that is no longer there. That part of it is left out.');
      if (x.k === 'go') {
        if (x.to === null) add('gone', x.id, `This leads to a scene that is no longer in the story${x.name ? `: “${short(x.name)}”` : ''}.`);
        else if (x.to === undefined) add('unlinked', x.id, x.name ? `This says “${short(x.name)}”, but no scene is linked yet.` : 'This does not lead anywhere yet. Pick the scene it goes to.');
        else if (x.if && here && stops(p)) add('maybe', x.id, 'When this condition does not hold, the story stops here without an ending.');
      } else if (x.k === 'end') { if (x.if && here && stops(p)) add('maybe', x.id, 'When this condition does not hold, the story stops here without an ending.'); }
      else if (x.k === 'group') {
        for (const c of x.choices) {
          choices.set(c.id, c);
          const q = at.get(c.id);
          if (holdsNever(c, all, vars, live)) add('never', c.id, `${choiceSaid(c, true)} can never be shown: its condition can never be true.`);
          if (c.if?.some((t) => (t.seen ? !N.scenes.has(t.seen) : !vars.has(t.var)))) add('lost', c.id, `The condition of ${choiceSaid(c)} asks about something that is no longer there. That part of it is left out.`);
          if (c.to === null) add('gone', c.id, `${choiceSaid(c, true)} leads to a scene that is no longer in the story${game?.lines[c.id]?.name ? `: “${short(game.lines[c.id].name!)}”` : ''}.`);
          else if (got.has(c.id) && stops(q)) add('nowhere', c.id, `${choiceSaid(c, true)} leads nowhere: nothing happens, and the story stops.`);
          walk(c.body, s);
        }
        if (here && p?.maybe && stops(p)) add('none', x.id, 'When none of these choices can be shown, the story stops here without an ending.');
      } else if (here && stops(p)) add('stop', x.id, 'The story stops here, but this is not marked as an ending.');
      shut = !('if' in x && x.if) && (x.k === 'end' || (x.k === 'go' && x.to !== undefined));
    });
  };
  for (const s of story.scenes) {
    if (!got.has(s.id)) add('alone', s.id, `Nobody can reach ${sceneWords({ ...s, barks: false })}: no choice or go-to that can be taken leads here.`);
    else if (stops(at.get(s.id))) add('stop', s.id, 'This scene has nothing in it yet, and the story stops here.');
    walk(s.body, s);
  }
  for (const b of story.barks) for (const x of b.list) if (holdsNever(x, all, vars, live)) out.push({ kind: 'never', id: x.id, scene: b.id, what: 'This bark can never be heard: its condition can never be true.' });
  // Things remembered.
  for (const v of story.vars) {
    const u = usesOf(blocks, game, v.id), name = v.name || 'Unnamed';
    if (!u.asks.length && !u.changes.length) out.push({ kind: 'unused', id: null, thing: v.id, what: `“${name}” is remembered but never used.` });
    else if (!u.asks.length) out.push({ kind: 'unused', id: u.changes[0], scene: at.get(u.changes[0])?.scene, thing: v.id, what: `“${name}” changes, but nothing in the story ever asks about it.` });
    else if (!u.changes.length) out.push({ kind: 'unset', id: u.asks[0], scene: at.get(u.asks[0])?.scene, thing: v.id, what: `“${name}” is asked about but nothing ever changes it: it is always ${valueWords(startOf(v))}.` });
  }
  // Round and round with no way out: scenes that lead only to each other.
  const order = new Map(blocks.map((b, i) => [b.id, i]));
  const outs = canStop(net), told = new Set<string>();
  for (const s of story.scenes) {
    if (s.id === OPENING || !got.has(s.id) || outs.has(s.id) || told.has(s.id)) continue;
    const ring = reached(net, s.id);
    for (const t of story.scenes) if (ring.has(t.id)) told.add(t.id);
    const many = story.scenes.filter((t) => ring.has(t.id));
    add('loop', s.id, many.length > 1 ? `From here the story goes round for ever: ${many.slice(0, 4).map((t) => `Scene ${t.n}`).join(', ')}${many.length > 4 ? ` and ${many.length - 4} more` : ''} lead only to each other, and none of them has a way to an ending.` : 'This scene leads only back to itself, so the story never ends.');
  }
  return out.sort((a, b) => (a.id ? order.get(a.id) ?? 1e9 : 1e9) - (b.id ? order.get(b.id) ?? 1e9 : 1e9));
}
/** The places from which the story can still stop, one way or another. */
function canStop(net: Net): Set<string> {
  const back = new Map<string, string[]>();
  for (const [id, p] of net.at) for (const y of p.out) back.set(y, [...(back.get(y) ?? []), id]);
  const seen = new Set<string>(), todo = [STOP, END, GONE];
  while (todo.length) for (const y of back.get(todo.pop()!) ?? []) if (!seen.has(y)) { seen.add(y); todo.push(y); }
  return seen;
}

export interface Length {
  scenes: number; endings: number; choices: number; barks: number; lines: number; words: number;
  who: { name: string; lines: number; words: number }[];
  /** Words from the start to the nearest ending, and to the furthest. Conditions are not looked at. */
  shortest: number | null;
  /** 'loop': the story can go round, so there is no longest way. */
  longest: number | 'loop' | null;
}
export function lengthOf(blocks: readonly Block[], game: GameData | undefined): Length {
  const net = netOf(blocks, game), { story, at } = net, who = new Map<string, { name: string; lines: number; words: number }>();
  const out: Length = { scenes: story.scenes.filter((s) => s.id !== OPENING).length, endings: 0, choices: 0, barks: 0, lines: 0, words: 0, who: [], shortest: null, longest: null };
  const said = (name: string, lines: readonly { text: string }[]) => {
    const r = who.get(name || 'NO NAME') ?? { name: name || 'NO NAME', lines: 0, words: 0 };
    for (const l of lines) { const n = count(l.text); r.lines++; r.words += n; out.lines++; out.words += n; }
    who.set(r.name, r);
  };
  const walk = (nodes: readonly Node[]) => { for (const x of nodes) { if (x.k === 'say') said(x.who, x.lines); else if (x.k === 'end') out.endings++; else if (x.k === 'group') for (const c of x.choices) { out.choices++; walk(c.body); } } };
  for (const s of story.scenes) walk(s.body);
  for (const b of story.barks) for (const x of b.list) { said(x.who, x.lines); out.barks += x.lines.length; }
  out.who = [...who.values()].sort((a, b) => b.words - a.words || a.name.localeCompare(b.name));
  if (!net.start) return out;
  // The shortest way to an ending, by the words on it.
  const best = new Map<string, number>([[net.start, 0]]), heap: [number, string][] = [[0, net.start]];
  const push = (x: [number, string]) => { let i = heap.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = (): [number, string] => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, x] = pop();
    if (x === END) { out.shortest = d; break; }
    if (d > (best.get(x) ?? Infinity)) continue;
    const p = at.get(x);
    if (!p) continue;
    for (const y of p.out) { const n = d + p.words; if (n < (best.get(y) ?? Infinity)) { best.set(y, n); push([n, y]); } }
  }
  if (out.shortest === null) return out;
  // The longest, where no way comes back on itself: only places that can lead to an ending count.
  const toEnd = canStop({ ...net, at: new Map([...at].map(([k, p]) => [k, { ...p, out: p.out.filter((y) => y !== STOP && y !== GONE) }])) });
  const far = new Map<string, number>(), state = new Map<string, 1 | 2>(), stack: [string, number][] = [[net.start, 0]];
  state.set(net.start, 1);
  while (stack.length) {
    const top = stack[stack.length - 1], p = at.get(top[0])!, next = p.out.filter((y) => y === END || toEnd.has(y));
    if (top[1] < next.length) {
      const y = next[top[1]++];
      if (y === END || state.get(y) === 2) continue;
      if (state.get(y) === 1) { out.longest = 'loop'; return out; }
      state.set(y, 1); stack.push([y, 0]);
    } else { far.set(top[0], p.words + Math.max(...next.map((y) => (y === END ? 0 : far.get(y) ?? 0)))); state.set(top[0], 2); stack.pop(); }
  }
  out.longest = far.get(net.start) ?? null;
  return out;
}
/** The number of a scene by its id, for lists. */
export const sceneNo = (blocks: readonly Block[], id: string): string => sceneNames(blocks).find((s) => s.id === id)?.n ?? '';
