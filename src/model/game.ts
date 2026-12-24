// A story for a game: what the script itself cannot say in a line. Where a choice leads, when a line is
// shown, what the game remembers. All of it is kept beside the blocks, by block id (Script.game), so
// the words stay plain blocks in every format. A link names a scene by its id: renaming or moving the
// scene never breaks it. What belonged to a line that was deleted stays here, so undo, takes and a
// later merge find it again; everything that reads a story looks only at the lines that are there. Pure.
import { editBlock } from './ast';
import type { Block, Script } from './ast';
import { charName } from './rules';

export type VarKind = 'flag' | 'number' | 'text';
export type Value = boolean | number | string;
/** Something the game remembers: "Has the key" (yes or no), "Coins" (a number), "Name" (words). */
export interface GameVar { id: string; name: string; kind: VarKind; start: Value; note?: string; rev: number; updatedAt: string }
/** `seen`: whether the player has been to a scene; then `var` is empty. */
export interface Test { var: string; seen?: string; op: 'is' | 'not' | 'least' | 'most'; value: Value }
export interface Effect { var: string; op: 'set' | 'add' | 'take'; value: Value }
export interface GameLine {
  /** Where it leads: a scene's id. On a go-to line also 'end' (the story ends here) or 'join' (the paths meet here). */
  to?: string;
  /** What that scene was last called, to say so when it is gone. */
  name?: string;
  /** How deep a choice sits inside the choices above it, or which of them a join gathers. Left out for the first level. */
  deep?: 2 | 3;
  /** This choice is offered only until it has been taken once. */
  once?: true;
  if?: Test[];
  /** One of the conditions is enough. */
  any?: true;
  set?: Effect[];
  rev: number;
  updatedAt: string;
}
export interface Spot { x: number; y: number; rev: number; updatedAt: string }
export interface GameData {
  vars: GameVar[];
  lines: Record<string, GameLine>;
  /** Line ids that do not come from the block's own id: a line that was cut and pasted, or came back from a take. */
  ids?: Record<string, string>;
  /** Scenes the writer moved on the branch map. */
  map?: Record<string, Spot>;
}
export const emptyGame = (): GameData => ({ vars: [], lines: {} });
export const orNoGame = (g: GameData | undefined): GameData | undefined => {
  if (!g) return undefined;
  const out: GameData = { vars: g.vars, lines: g.lines };
  if (g.ids && Object.keys(g.ids).length) out.ids = g.ids;
  if (g.map && Object.keys(g.map).length) out.map = g.map;
  return out.vars.length || Object.keys(out.lines).length || out.ids || out.map ? out : undefined;
};

// ---------- line ids ----------
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U: nothing to misread on paper
function hash(s: string, seed: number): number {
  let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
/** The id a line has from the moment its block exists. It comes from the block's own id, so two devices always agree on it. */
export function ownLineId(blockId: string, more = 0): string {
  let n = hash(blockId, more), out = '';
  for (let k = 0; k < 10; k++) { out = LETTERS[n % 32] + out; n = Math.floor(n / 32); }
  return `${out.slice(0, 5)}-${out.slice(5)}${more ? LETTERS[more % 32] : ''}`;
}
/** Lines that are recorded or translated: every line of speech, and the words of every choice. */
export const hasLineId = (b: Pick<Block, 'type'>): boolean => b.type === 'dialogue' || b.type === 'shot';
/** The id of every spoken line and choice: block id → line id. Never twice the same: a line's own block has the first right to its id. */
export function lineIds(blocks: readonly Block[], game?: GameData): Map<string, string> {
  const out = new Map<string, string>(), taken = new Map<string, string>(), kept = game?.ids, list = blocks.filter(hasLineId).map((b) => b.id);
  const rest: string[] = [];
  for (const id of list) { const own = ownLineId(id); if ((kept?.[id] ?? own) !== own || taken.has(own)) rest.push(id); else { out.set(id, own); taken.set(own, id); } }
  for (const id of rest.sort()) {
    let v = kept?.[id] ?? ownLineId(id);
    for (let k = 0; taken.has(v); k++) v = ownLineId(id, k);
    out.set(id, v); taken.set(v, id);
  }
  return out;
}
/** After a merge: a borrowed id that another line has is given up for good, so no id can change later by itself. */
export function settleIds(blocks: readonly Block[], game: GameData | undefined): GameData | undefined {
  if (!game?.ids) return game;
  const now = lineIds(blocks, game), ids = { ...game.ids };
  let any = false;
  for (const [b, id] of now) if (ids[b] !== undefined && ids[b] !== id) { ids[b] = id; any = true; }
  return any ? { ...game, ids } : game;
}

// ---------- scenes ----------
/** A scene called Barks holds short lines the characters say by themselves: "When: the player waits". It is not part of the path. */
const BARKS = /^\s*barks\b[\s:.,-]*/i;
export const isBarks = (text: string): boolean => BARKS.test(text);
export const barksName = (text: string): string => text.replace(BARKS, '').trim();
const TYPED = /^\s*SCENES?\b/i;
const plain = (s: string): string => s.replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1').replace(/\b_([^_]+)_\b/g, '$1').trim();
export interface SceneName { id: string; n: string; name: string; barks: boolean; omitted: boolean; i: number }
/** Every scene with its number and name. Barks are not counted. */
export function sceneNames(blocks: readonly Block[]): SceneName[] {
  const out: SceneName[] = [];
  let n = 0;
  blocks.forEach((b, i) => {
    if (b.type !== 'scene') return;
    const barks = isBarks(b.text);
    if (!barks) n++;
    out.push({ id: b.id, n: barks ? '' : String(n), name: barks ? barksName(b.text) : plain(b.text).replace(/^SCENES?\s*\d*\s*(?:[:,.-]\s*|$)/i, ''), barks, omitted: !!b.omitted, i });
  });
  return out;
}
/** "Scene 4: The lighthouse", "Barks: On the road". */
export const sceneWords = (s: Pick<SceneName, 'n' | 'name' | 'barks'>): string => { if (!s.n && !s.barks) return s.name; const a = s.barks ? 'Barks' : `Scene ${s.n}`; return s.name ? `${a}: ${s.name}` : a; };
const GONE = 'A SCENE THAT IS GONE';

/** What a go-to line says, from its link: "GO TO SCENE 4: THE CELLAR", "ENDING", "ALL PATHS MEET HERE". */
export function goWords(l: GameLine | undefined, scenes: ReadonlyMap<string, SceneName>): string | undefined {
  if (!l?.to) return undefined;
  if (l.to === 'end') return 'ENDING';
  if (l.to === 'join') return l.deep ? 'THESE PATHS MEET HERE' : 'ALL PATHS MEET HERE';
  const s = scenes.get(l.to);
  return `GO TO ${s ? sceneWords(s).toUpperCase() : l.name ? `${GONE} (${l.name.toUpperCase()})` : GONE}`;
}
/** The headings the app writes in a game script: scenes and choices counted, and what each go-to line does. */
export function gameHeads(blocks: readonly Block[], game: GameData | undefined, full: boolean): Map<string, string> {
  const out = new Map<string, string>();
  let n = 0, k = 0, names: Map<string, SceneName> | null = null;
  for (const b of blocks) {
    if (b.type === 'scene') { k = 0; if (!isBarks(b.text)) { n++; if (!TYPED.test(b.text)) out.set(b.id, `SCENE ${n}`); } }
    else if (b.type === 'shot') out.set(b.id, `Choice ${++k}${full ? '.' : ''}`);
    else if (b.type === 'transition') {
      const l = game?.lines[b.id];
      if (!l?.to) continue;
      names ??= new Map(sceneNames(blocks).map((s) => [s.id, s]));
      out.set(b.id, goWords(l, names)!);
    }
  }
  return out;
}

// ---------- conditions and changes in plain words ----------
const zero = (k: VarKind): Value => (k === 'flag' ? false : k === 'number' ? 0 : '');
/** A value put right for the kind of thing it is about. */
export function valueFor(kind: VarKind, v: unknown): Value {
  if (kind === 'flag') return v === true || v === 'yes';
  if (kind === 'number') { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.round(n) : 0; }
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}
export const startOf = (v: GameVar): Value => valueFor(v.kind, v.start ?? zero(v.kind));
export const valueWords = (v: Value): string => (v === true ? 'yes' : v === false ? 'no' : typeof v === 'number' ? String(v) : `“${v}”`);
export interface Names { vars: ReadonlyMap<string, GameVar>; scenes: ReadonlyMap<string, SceneName> }
export const namesOf = (blocks: readonly Block[], game: GameData | undefined): Names => ({ vars: new Map((game?.vars ?? []).map((v) => [v.id, v])), scenes: new Map(sceneNames(blocks).map((s) => [s.id, s])) });
export function testWords(t: Test, N: Names): string {
  if (t.seen) { const s = N.scenes.get(t.seen); return `the player has ${t.value === false ? 'not ' : ''}been to ${s ? sceneWords(s) : 'a scene that is gone'}`; }
  const v = N.vars.get(t.var);
  if (!v) return 'something that is no longer remembered';
  const x = valueWords(valueFor(v.kind, t.value)), name = v.name || 'Unnamed';
  return v.kind === 'flag' ? `${name} is ${(t.op === 'not') !== (valueFor('flag', t.value) === true) ? 'yes' : 'no'}` : `${name} is ${t.op === 'not' ? 'not ' : t.op === 'least' ? 'at least ' : t.op === 'most' ? 'at most ' : ''}${x}`;
}
export const ifWords = (l: Pick<GameLine, 'if' | 'any'>, N: Names): string => (l.if ?? []).map((t) => testWords(t, N)).join(l.any ? ' or ' : ' and ');
export function effectWords(e: Effect, N: Names): string {
  const v = N.vars.get(e.var);
  if (!v) return 'something that is no longer remembered changes';
  const x = valueFor(v.kind, e.value), name = v.name || 'Unnamed';
  if (v.kind === 'number' && e.op !== 'set') return `${name} goes ${e.op === 'add' ? 'up' : 'down'} by ${x}`;
  return `${name} becomes ${valueWords(x)}`;
}
export const setWords = (l: Pick<GameLine, 'set'>, N: Names): string => (l.set ?? []).map((e) => effectWords(e, N)).join(', ');

export interface Note { over?: string; /** Where a choice leads: "Scene 4: The cellar". */ goes?: string; under?: string }
/** Where a link leads, in words, also when its scene is gone. */
export const toWords = (l: Pick<GameLine, 'to' | 'name'>, scenes: ReadonlyMap<string, SceneName>): string => { const s = scenes.get(l.to ?? ''); return s ? sceneWords(s) : `a scene that is gone${l.name ? ` (${l.name})` : ''}`; };
/** What stands with a line on the page, in plain words: the condition over it, and what it leads to and changes under it. */
export function lineNotes(blocks: readonly Block[], game: GameData | undefined): Map<string, Note> {
  const out = new Map<string, Note>();
  if (!game) return out;
  let N: Names | null = null;
  for (const b of blocks) {
    const l = game.lines[b.id];
    if (!l || !carries(b)) continue;
    N ??= namesOf(blocks, game);
    const when = l.if?.length ? `Only if ${ifWords(l, N)}.` : '', then = l.set?.length ? `Then ${setWords(l, N)}.` : '';
    if (b.type === 'shot') {
      const goes = l.to ? toWords(l, N.scenes) : '', rest = [when, l.once ? 'Only once.' : '', then].filter(Boolean).join(' ');
      if (goes || rest) out.set(b.id, { ...(goes ? { goes } : {}), ...(rest ? { under: rest } : {}) });
    } else if ((when && b.type !== 'scene') || then) out.set(b.id, { ...(when && b.type !== 'scene' ? { over: when } : {}), ...(then ? { under: then } : {}) });
  }
  return out;
}
/** The kinds of line that can hold a condition, a change or a link. */
export const carries = (b: Pick<Block, 'type'>): boolean => b.type === 'shot' || b.type === 'transition' || b.type === 'action' || b.type === 'character' || b.type === 'scene';

// ---------- how the lines hang together ----------
/** How deep every line stands inside the choices: 0 outside them, 1 in a choice, up to 3. A choice line itself has the depth of what is inside it. */
export function depths(blocks: readonly Block[], game: GameData | undefined): Map<string, number> {
  const out = new Map<string, number>();
  let d = 0, any = false;
  for (const b of blocks) {
    if (b.type === 'scene' || b.type === 'section') { d = 0; continue; }
    if (b.type === 'shot') { d = Math.min(game?.lines[b.id]?.deep ?? 1, d + 1); any = true; }
    else if (b.type === 'transition' && game?.lines[b.id]?.to === 'join') { if (d) d = Math.min(game.lines[b.id].deep ?? 1, d) - 1; }
    if (d) out.set(b.id, d);
  }
  return any ? out : new Map();
}

export interface Said { id: string; text: string; how: string }
interface Marks { id: string; if?: Test[]; any?: true; set?: Effect[] }
export type Node =
  | ({ k: 'text'; text: string } & Marks)
  | ({ k: 'say'; who: string; lines: Said[] } & Marks)
  | { k: 'group'; id: string; choices: Choice[] }
  | { k: 'join'; id: string; text: string }
  /** `to` is null where the scene is gone, and undefined where nothing was chosen yet. */
  | ({ k: 'go'; to: string | null | undefined; name: string } & Marks)
  | ({ k: 'end'; text: string } & Marks);
export interface Choice extends Marks { text: string; n: number; once?: true; to?: string | null; body: Node[]; deep: number }
export interface StoryScene { id: string; n: string; name: string; set?: Effect[]; body: Node[] }
export interface Bark { id: string; when: string; who: string; lines: Said[]; if?: Test[]; any?: true }
export interface Story { scenes: StoryScene[]; barks: { id: string; name: string; list: Bark[] }[]; vars: GameVar[]; at: ReadonlyMap<string, StoryScene> }

/** A go-to line that was typed but leads nowhere yet: "→ The cellar", "GO TO: Scene 4". */
export const GO = /^\s*(?:→|->|=>|GO(?:ES)?\s+TO\b)\s*:?\s*/i;
/**
 * Lines written above the first scene heading are a scene of their own: the story opens with them and
 * then goes on to the first scene. It has no heading, so no block has its id; `homeOf` finds its first
 * line. `RUNS_ON` is that step to the first scene, which no line of the script says.
 */
export const OPENING = 'opening.scene', RUNS_ON = 'opening.on', OPENING_NAME = 'Before the first scene';
const TOLD = ['action', 'character', 'paren', 'dialogue', 'shot', 'transition'];
/** The block to go to for a scene of the story. */
export function homeOf(blocks: readonly Block[], id: string): string {
  if (id !== OPENING && id !== RUNS_ON) return id;
  return blocks.find((b) => b.type === 'scene' || (TOLD.includes(b.type) && plain(b.text)))?.id ?? id;
}
/** The story as scenes, lines and choices, ready to be played, checked, drawn and written out. Notes and omitted scenes are not in it. */
export function storyOf(blocks: readonly Block[], game: GameData | undefined): Story {
  const names = sceneNames(blocks), live = new Set(names.filter((s) => !s.omitted && !s.barks).map((s) => s.id));
  const scenes: StoryScene[] = [], barks: Story['barks'] = [];
  const line = (id: string): GameLine | undefined => game?.lines[id];
  const marks = (id: string): Marks => { const l = line(id); return { id, ...(l?.if?.length ? { if: l.if, ...(l.any ? { any: true as const } : {}) } : {}), ...(l?.set?.length ? { set: l.set } : {}) }; };
  const linkOf = (l: GameLine | undefined): string | null | undefined => (l?.to && l.to !== 'end' && l.to !== 'join' ? (live.has(l.to) ? l.to : null) : undefined);
  const opens = blocks.slice(0, names[0]?.i).some((b) => TOLD.includes(b.type) && plain(b.text));
  const parts: SceneName[] = opens ? [{ id: OPENING, n: '', name: OPENING_NAME, barks: false, omitted: false, i: -1 }, ...names] : names;
  parts.forEach((s, k) => {
    if (s.omitted) return;
    const to = parts[k + 1]?.i ?? blocks.length, list = blocks.slice(s.i + 1, to).filter((b) => TOLD.includes(b.type));
    let i = 0;
    /** A name and what is said under it. */
    const say = (): { id: string; who: string; lines: Said[] } | null => {
      const b = list[i], lines: Said[] = [];
      let how = '';
      const who = b.type === 'character' ? charName(plain(b.text)) : '';
      if (b.type === 'character') i++;
      for (; i < list.length && (list[i].type === 'paren' || list[i].type === 'dialogue'); i++) {
        const t = plain(list[i].text);
        if (list[i].type === 'paren') how = t.replace(/^\(\s*|\s*\)$/g, ''); else if (t) { lines.push({ id: list[i].id, text: t, how }); how = ''; }
      }
      return lines.length ? { id: b.id, who, lines } : null;
    };
    if (s.barks) {
      const out: Bark[] = [];
      let when = '';
      while (i < list.length) {
        const b = list[i];
        if (b.type === 'character' || b.type === 'dialogue' || b.type === 'paren') { const x = say(), m = marks(b.id); if (x) out.push({ ...x, when, ...(m.if ? { if: m.if, ...(m.any ? { any: true as const } : {}) } : {}) }); continue; }
        if (b.type === 'action' && plain(b.text)) when = plain(b.text).replace(/^\s*when\s*:?\s*/i, '');
        i++;
      }
      barks.push({ id: s.id, name: s.name, list: out });
      return;
    }
    let count = 0;
    const read = (d: number): Node[] => {
      const out: Node[] = [];
      let group: Extract<Node, { k: 'group' }> | null = null;
      while (i < list.length) {
        const b = list[i], l = line(b.id);
        if (b.type === 'shot') {
          const deep = Math.min(l?.deep ?? 1, 3);
          if (deep <= d) return out;
          i++; count++;
          const c: Choice = { ...marks(b.id), text: plain(b.text), n: count, deep: d + 1, ...(l?.once ? { once: true as const } : {}), body: [] };
          const to = linkOf(l);
          if (to !== undefined) c.to = to;
          c.body = read(d + 1);
          if (!group) { group = { k: 'group', id: b.id, choices: [] }; out.push(group); }
          group.choices.push(c);
          continue;
        }
        if (b.type === 'transition') {
          const t = plain(b.text);
          if (l?.to === 'join') {
            // Gathers the choices of its own level: the ones inside them are over.
            if ((l.deep ?? 1) <= d) return out;
            i++; group = null;
            out.push({ k: 'join', id: b.id, text: t });
            continue;
          }
          i++;
          if (l?.to === 'end') out.push({ k: 'end', text: t, ...marks(b.id) });
          else if (l?.to || !t || GO.test(t)) out.push({ k: 'go', to: linkOf(l), name: l?.to ? l.name ?? '' : t.replace(GO, ''), ...marks(b.id) });
          else out.push({ k: 'text', text: t, ...marks(b.id) });
          continue;
        }
        if (b.type === 'action') { i++; const t = plain(b.text), m = marks(b.id); if (t || m.set) out.push({ k: 'text', text: t, ...m }); continue; }
        const m = marks(b.id), x = say();
        if (x) out.push({ k: 'say', ...m, who: x.who, lines: x.lines });
        else if (m.set) out.push({ k: 'text', text: '', ...m });
      }
      return out;
    };
    const m = marks(s.id), body = read(0);
    if (s.id === OPENING) {
      // Only a name with nothing said, or the like: nothing to tell.
      if (!body.length) return;
      const next = names.find((x) => live.has(x.id));
      if (next && !body.some((x) => !('if' in x && x.if) && (x.k === 'end' || (x.k === 'go' && x.to !== undefined)))) body.push({ k: 'go', id: RUNS_ON, to: next.id, name: '' });
    }
    scenes.push({ id: s.id, n: s.n, name: s.name, ...(m.set ? { set: m.set } : {}), body });
  });
  return { scenes, barks, vars: game?.vars ?? [], at: new Map(scenes.map((s) => [s.id, s])) };
}

// ---------- changing it ----------
export function setLine(g: GameData | undefined, id: string, change: Partial<GameLine>, at: string): GameData {
  const was = g ?? emptyGame(), old = was.lines[id], l: GameLine = { ...old, ...change, rev: (old?.rev ?? 0) + 1, updatedAt: at };
  if (!l.if?.length) { delete l.if; delete l.any; }
  if (l.if && l.if.length < 2) delete l.any;
  if (!l.set?.length) delete l.set;
  for (const k of Object.keys(l) as (keyof GameLine)[]) if (l[k] === undefined || l[k] === '') delete l[k];
  const lines = { ...was.lines };
  if (Object.keys(l).length > 2) lines[id] = l; else delete lines[id];
  return { ...was, lines };
}
export function setVar(g: GameData | undefined, v: GameVar): GameData {
  const was = g ?? emptyGame();
  return { ...was, vars: was.vars.some((x) => x.id === v.id) ? was.vars.map((x) => (x.id === v.id ? v : x)) : [...was.vars, v] };
}
/** Forgets something, with every condition and change that was about it. */
export function dropVar(g: GameData, id: string, at: string): GameData {
  let out: GameData = { ...g, vars: g.vars.filter((v) => v.id !== id) };
  for (const [k, l] of Object.entries(g.lines)) if (l.if?.some((t) => t.var === id) || l.set?.some((e) => e.var === id)) out = setLine(out, k, { if: l.if?.filter((t) => t.var !== id || t.seen), set: l.set?.filter((e) => e.var !== id) }, at);
  return out;
}
/** Where something is asked about and where it is changed, among the lines that are there. */
export function usesOf(blocks: readonly Block[], g: GameData | undefined, id: string): { asks: string[]; changes: string[] } {
  const asks: string[] = [], changes: string[] = [];
  for (const b of blocks) { const l = carries(b) ? g?.lines[b.id] : undefined; if (l?.if?.some((t) => !t.seen && t.var === id)) asks.push(b.id); if (l?.set?.some((e) => e.var === id)) changes.push(b.id); }
  return { asks, changes };
}
/** Every link remembers what its scene is called now, to say so if the scene is ever deleted. */
export function namedLinks(blocks: readonly Block[], g: GameData): GameData {
  const names = new Map(sceneNames(blocks).map((s) => [s.id, s.name || sceneWords(s)]));
  let lines = g.lines;
  for (const [k, l] of Object.entries(g.lines)) { const n = l.to && names.get(l.to); if (n && n !== l.name) { if (lines === g.lines) lines = { ...lines }; lines[k] = { ...l, name: n }; } }
  return lines === g.lines ? g : { ...g, lines };
}
/**
 * What was kept for some lines goes with their copies, filed under the copies' ids. A link from a
 * copied scene to itself leads to the copy. With `same` the copies are the same lines in another
 * place (a take, a move by cut and paste), so they keep their line ids too.
 */
export function carryGame(g: GameData | undefined, blocks: readonly Block[], ids: ReadonlyMap<string, string>, same = false): GameData | undefined {
  const lines = { ...g?.lines }, kept = { ...g?.ids };
  let any = false;
  const own = same ? lineIds(blocks, g) : null;
  for (const [old, id] of ids) {
    if (old === id) continue;
    const l = g?.lines[old];
    if (l) { lines[id] = l.to && ids.has(l.to) ? { ...l, to: ids.get(l.to)! } : l; any = true; }
    const x = own?.get(old);
    if (x && x !== ownLineId(id)) { kept[id] = x; any = true; }
  }
  return any ? orNoGame({ vars: [], ...g, lines, ids: kept }) : g;
}

// ---------- words into links ----------
/** The scene someone means by "Scene 4", "4" or a scene's name. */
export function findScene(blocks: readonly Block[], said: string): SceneName | null {
  const q = plain(said).replace(/[.\s]+$/, '').toLowerCase();
  if (!q) return null;
  const all = sceneNames(blocks).filter((s) => !s.barks), num = /^(?:scene\s+)?(\d+)(?:\s*[:.-]\s*(.*))?$/.exec(q);
  const name = (s: SceneName) => s.name.toLowerCase();
  if (num) { const s = all.find((x) => x.n === num[1]); if (s && (!num[2] || name(s) === num[2])) return s; if (num[2]) return all.find((x) => name(x) === num[2]) ?? null; }
  return all.find((s) => name(s) === q) ?? null;
}
/** What a typed go-to line means, or null when it is not clear yet: a scene of that name, an ending, or the paths meeting. */
export function meantBy(blocks: readonly Block[], text: string): { line: Partial<GameLine>; text: string } | null {
  const t = plain(text);
  const end = /^(?:the end|ending|end)\b\s*[:.]?\s*(.*)$/i.exec(t.replace(GO, ''));
  if (end) return { line: { to: 'end' }, text: end[1].trim() };
  if (/^(?:all |these )?paths meet(?: here)?\.?$/i.test(t)) return { line: { to: 'join' }, text: '' };
  if (!GO.test(t)) return null;
  const s = findScene(blocks, t.replace(GO, ''));
  return s ? { line: { to: s.id, name: s.name || sceneWords(s) }, text: '' } : null;
}

// ---------- for files that have no game script ----------
/** The script with everything written into the words: "Choice 1. Knock. → SCENE 4: THE CELLAR (Only if Coins is at least 3.)". */
export function gameWritten(blocks: readonly Block[], game: GameData | undefined): Block[] {
  const heads = gameHeads(blocks, game, true), notes = lineNotes(blocks, game), deep = depths(blocks, game);
  return blocks.flatMap((b) => {
    const h = heads.get(b.id), n = notes.get(b.id), t = b.text.trim();
    if (b.type === 'shot') {
      const inside = Math.max(0, (deep.get(b.id) ?? 1) - 1);
      return [{ ...b, text: `${'– '.repeat(inside)}${h ?? ''} ${t}${n?.goes ? ` → ${n.goes}` : ''}${n?.under ? ` (${n.under})` : ''}`.trim() }];
    }
    const words = h ? (t ? `${h}: ${t}` : h) : b.text;
    const note = [n?.over, n?.under].filter(Boolean).join(' ');
    if (!note) return h ? [{ ...b, text: words }] : [b];
    if (b.type === 'transition') return [{ ...b, text: `${words} (${note})` }];
    // Beside a line of action or a name, what it depends on gets a line of its own.
    const own: Block = { ...b, id: `${b.id}-note`, type: 'action', text: `(${note})` };
    for (const k of ['takes', 'fdx', 'sceneNumber', 'omitted', 'dualGroup', 'dualSide'] as const) delete own[k];
    return b.type === 'scene' ? [{ ...b, text: words }, own] : [own, { ...b, text: words }];
  });
}
const WRITTEN = /^((?:– )*)Choice \d+\.?\s*([\s\S]*?)(?:\s+→\s+(Scene [^(]*?))?(?:\s*\((Only [\s\S]*|Then [\s\S]*)\))?$/;
const CHOICE = /^(?:– )*Choice \d+\./;
/** Whether these lines came out of a game script's file: counted scenes and counted choices. */
export const looksGame = (blocks: readonly Block[]): boolean => blocks.some((b) => b.type === 'scene' && /^\s*SCENE \d+\b/i.test(b.text)) && blocks.some((b) => (b.type === 'shot' || b.type === 'action') && CHOICE.test(b.text));
/** Reads back what gameWritten wrote, as far as words can say it: counted headings, links, once and depth. Conditions stay as words. Null when there is nothing to read. */
export function readWritten(blocks: readonly Block[], game: GameData | undefined, at: string): { blocks: { id: string; text: string; type?: 'shot' }[]; game: GameData } | null {
  const bare = blocks.map((b) => (b.type === 'scene' ? { ...b, text: b.text.replace(/^\s*SCENE \d+\s*(?::\s*|$)/i, '') } : b));
  const out: { id: string; text: string; type?: 'shot' }[] = [];
  let g = game ?? emptyGame(), any = false;
  bare.forEach((b, i) => {
    if (b.type === 'scene') { if (b.text !== blocks[i].text) any = !!out.push({ id: b.id, text: b.text }); return; }
    // Fountain has no line of its own for a choice: there it comes back as action.
    const lost = b.type === 'action' && CHOICE.test(b.text);
    if ((b.type === 'shot' || lost) && !g.lines[b.id]) {
      const m = WRITTEN.exec(b.text);
      if (!m) return;
      const s = m[3] ? findScene(bare, m[3]) : null, once = m[4]?.includes('Only once.'), more = (m[4] ?? '').replace(/\s*Only once\.\s*/, ' ').trim();
      if (m[3] && !s) { if (lost) { any = true; out.push({ id: b.id, text: b.text, type: 'shot' }); } return; }
      any = true;
      out.push({ id: b.id, text: `${m[2]}${more ? ` (${more})` : ''}`.trim(), ...(lost ? { type: 'shot' as const } : {}) });
      const deep = m[1].length / 2 + 1;
      if (s || once || deep > 1) g = setLine(g, b.id, { ...(s ? { to: s.id, name: s.name || sceneWords(s) } : {}), ...(once ? { once: true } : {}), ...(deep > 1 ? { deep: Math.min(deep, 3) as 2 | 3 } : {}) }, at);
    }
    if (b.type === 'transition' && !g.lines[b.id]) { const m = meantBy(bare, b.text); if (m) { any = true; g = setLine(g, b.id, m.line, at); if (m.text !== b.text) out.push({ id: b.id, text: m.text }); } }
  });
  return any ? { blocks: out, game: g } : null;
}

/** The blocks and links after readWritten, or null when there was nothing to read. */
export function asLinks(blocks: readonly Block[], game: GameData | undefined, at: string): { blocks: Block[]; game: GameData | undefined } | null {
  const r = readWritten(blocks, game, at);
  if (!r) return null;
  const to = new Map(r.blocks.map((x) => [x.id, x]));
  return { blocks: blocks.map((b) => { const x = to.get(b.id); return x && (x.text !== b.text || x.type) ? editBlock(b, { text: x.text, ...(x.type ? { type: x.type } : {}) }) : b; }), game: orNoGame(r.game) };
}
/** A script read from a file, as the game script it was written from. */
export function asGame(s: Script): Script {
  const r = asLinks(s.blocks, s.game, s.updatedAt);
  const out: Script = { ...s, format: 'game', ...(r ? { blocks: r.blocks } : {}) };
  if (r?.game) out.game = r.game;
  return out;
}

// ---------- put right when read ----------
type Loose = Record<string, unknown>;
const isObj = (x: unknown): x is Loose => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const revOf = (x: Loose): number => (typeof x.rev === 'number' && x.rev > 0 ? Math.floor(x.rev) : 1);
const oneValue = (x: unknown): Value => (typeof x === 'boolean' || typeof x === 'string' ? x : typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : false);
export function tidyGame(raw: unknown, safeId: (id: string) => string, t: string): GameData | undefined {
  if (!isObj(raw)) return undefined;
  const vars: GameVar[] = [];
  for (const v of (Array.isArray(raw.vars) ? raw.vars : []).filter(isObj)) {
    const id = safeId(str(v.id)), kind: VarKind = v.kind === 'number' || v.kind === 'text' ? v.kind : 'flag';
    if (!id || vars.some((x) => x.id === id)) continue;
    vars.push({ id, name: str(v.name), kind, start: valueFor(kind, v.start), ...(str(v.note).trim() ? { note: str(v.note) } : {}), rev: revOf(v), updatedAt: str(v.updatedAt) || t });
  }
  const lines: GameData['lines'] = {};
  if (isObj(raw.lines)) for (const [key, l] of Object.entries(raw.lines)) {
    if (!isObj(l) || !key) continue;
    const q: GameLine = { rev: revOf(l), updatedAt: str(l.updatedAt) || t };
    const to = str(l.to);
    if (to) { q.to = to === 'end' || to === 'join' ? to : safeId(to); if (str(l.name)) q.name = str(l.name); }
    if (l.deep === 2 || l.deep === 3) q.deep = l.deep;
    if (l.once === true) q.once = true;
    const tests = (Array.isArray(l.if) ? l.if : []).filter(isObj).filter((x) => str(x.var) || str(x.seen)).map((x): Test => ({ var: str(x.seen) ? '' : safeId(str(x.var)), ...(str(x.seen) ? { seen: safeId(str(x.seen)) } : {}), op: x.op === 'not' || x.op === 'least' || x.op === 'most' ? x.op : 'is', value: oneValue(x.value) }));
    if (tests.length) { q.if = tests; if (l.any === true && tests.length > 1) q.any = true; }
    const set = (Array.isArray(l.set) ? l.set : []).filter(isObj).filter((x) => str(x.var)).map((x): Effect => ({ var: safeId(str(x.var)), op: x.op === 'add' || x.op === 'take' ? x.op : 'set', value: oneValue(x.value) }));
    if (set.length) q.set = set;
    if (Object.keys(q).length > 2) lines[safeId(key)] = q;
  }
  const ids: Record<string, string> = {}, map: Record<string, Spot> = {};
  if (isObj(raw.ids)) for (const [k, v] of Object.entries(raw.ids)) if (/^[0-9A-Z]{5}-[0-9A-Z]{5,6}$/.test(str(v))) ids[safeId(k)] = str(v);
  if (isObj(raw.map)) for (const [k, s] of Object.entries(raw.map)) if (isObj(s) && Number.isFinite(s.x) && Number.isFinite(s.y)) map[safeId(k)] = { x: Math.round(s.x as number), y: Math.round(s.y as number), rev: revOf(s), updatedAt: str(s.updatedAt) || t };
  return orNoGame({ vars, lines, ids, map });
}
