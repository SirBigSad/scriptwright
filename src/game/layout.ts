// The branch map's figures: what stands on each scene's card, where every card goes, and the lines
// between them. The story runs from left to right; what nobody can reach stands apart below it, and
// the barks under that. Pure, and always the same for the same story.
import type { Block } from '../model/ast';
import { storyOf } from '../model/game';
import type { GameData, Node, Spot, Story, StoryScene } from '../model/game';
import { netOf, reached, warnings } from './flow';
import type { Warning } from './flow';

export const CARD_W = 236, HEAD_H = 58, ROW_H = 26, FOOT_H = 8, ROWS = 7;
const GAP_X = 104, GAP_Y = 30, EDGE = 56;

/** One way out of a scene, as a row on its card: a choice, a go-to line or an ending. */
export interface Exit {
  id: string; kind: 'choice' | 'go' | 'end'; n?: number; text: string; deep: number;
  /** A scene's id; null where that scene is gone; undefined where it goes on by itself or nothing was chosen. */
  to: string | null | undefined;
  if?: true; once?: true;
  /** Nothing was chosen yet, and the story stops there. */
  open?: true;
}
export interface Card { id: string; n: string; name: string; words: string; exits: Exit[]; /** Those that are not on the card, by number; `all` has every one. */ more: number; all: Exit[]; barks?: number; start?: true; reached: boolean; ends: boolean; warns: number }
export interface Placed extends Card { x: number; y: number; h: number; moved?: true }
export interface Line { id: string; from: string; to: string; exit: string; d: string; back: boolean; if?: true; x1: number; y1: number; x2: number; y2: number; /** The box it stays in, for leaving out what cannot be seen. */ box: [number, number, number, number] }
export interface Drawing { cards: Placed[]; lines: Line[]; at: Map<string, Placed>; w: number; h: number; /** Where the scenes nobody reaches begin, and the barks. */ apart: number | null; barksAt: number | null; moved: boolean }

export function exitsOf(s: StoryScene, open: ReadonlySet<string>): Exit[] {
  const out: Exit[] = [];
  const walk = (nodes: readonly Node[], deep: number): void => {
    for (const x of nodes) {
      if (x.k === 'go') out.push({ id: x.id, kind: 'go', text: x.to === null ? x.name : '', deep, to: x.to, ...(x.if ? { if: true as const } : {}), ...(x.to === undefined ? { open: true as const } : {}) });
      if (x.k === 'end') out.push({ id: x.id, kind: 'end', text: x.text, deep, to: undefined, ...(x.if ? { if: true as const } : {}) });
      if (x.k === 'group') for (const c of x.choices) { out.push({ id: c.id, kind: 'choice', n: c.n, text: c.text, deep, to: c.to, ...(c.if ? { if: true as const } : {}), ...(c.once ? { once: true as const } : {}), ...(open.has(c.id) ? { open: true as const } : {}) }); walk(c.body, deep + 1); }
    }
  };
  walk(s.body, 0);
  return out;
}
const first = (s: StoryScene): string => { for (const x of s.body) { if (x.k === 'text' && x.text) return x.text; if (x.k === 'say') return `${x.who}: ${x.lines[0].text}`; } return ''; };

export interface Told { story: Story; cards: Card[]; barks: Card[]; warns: Warning[] }
/** The story's cards, in script order, and what is wrong with it. */
export function cardsOf(blocks: readonly Block[], game: GameData | undefined): Told {
  const story = storyOf(blocks, game), got = reached(netOf(blocks, game, story)), warns = warnings(blocks, game), per = new Map<string, number>();
  for (const w of warns) if (w.scene) per.set(w.scene, (per.get(w.scene) ?? 0) + 1);
  const open = new Set(warns.filter((w) => w.kind === 'nowhere').map((w) => w.id!));
  const cards = story.scenes.map((s, k): Card => {
    const all = exitsOf(s, open), exits = all.length > ROWS ? all.slice(0, ROWS - 1) : all;
    return { id: s.id, n: s.n, name: s.name, words: first(s), exits, all, more: all.length - exits.length, ...(k ? {} : { start: true as const }), reached: got.has(s.id), ends: all.some((x) => x.kind === 'end'), warns: per.get(s.id) ?? 0 };
  });
  return { story, cards, warns, barks: story.barks.map((b) => ({ id: b.id, n: '', name: b.name || 'Barks', words: b.list[0] ? `${b.list[0].when ? `When ${b.list[0].when}. ` : ''}${b.list[0].who}: ${b.list[0].lines[0].text}` : '', exits: [], all: [], more: 0, barks: b.list.reduce((n, x) => n + x.lines.length, 0), reached: true, ends: false, warns: per.get(b.id) ?? 0 })) };
}
export const cardH = (c: Pick<Card, 'exits' | 'more'>): number => HEAD_H + (c.exits.length + (c.more ? 1 : 0)) * ROW_H + (c.exits.length ? FOOT_H : 0);
/** How far down its card an exit stands. One that is not shown shares the last row. */
const portY = (c: Card, exit: string): number => { const k = c.exits.findIndex((x) => x.id === exit); return HEAD_H + (k < 0 ? c.exits.length : k) * ROW_H + ROW_H / 2; };

/** The columns: every link leads to the right, but for those that go back to an earlier scene. */
function columns(ids: readonly string[], out: ReadonlyMap<string, readonly string[]>, roots: readonly string[]): Map<string, number> {
  const state = new Map<string, 1 | 2>(), order: string[] = [], back = new Set<string>(), live = new Set(ids);
  for (const r of [...roots, ...ids]) {
    if (state.has(r)) continue;
    const stack: [string, number][] = [[r, 0]];
    state.set(r, 1);
    while (stack.length) {
      const top = stack[stack.length - 1], next = out.get(top[0]) ?? [];
      if (top[1] < next.length) {
        const y = next[top[1]++];
        if (!live.has(y)) continue;
        if (state.get(y) === 1) back.add(`${top[0]} ${y}`); else if (!state.has(y)) { state.set(y, 1); stack.push([y, 0]); }
      } else { state.set(top[0], 2); order.push(top[0]); stack.pop(); }
    }
  }
  const col = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const id of order.reverse()) for (const y of out.get(id) ?? []) if (live.has(y) && !back.has(`${id} ${y}`)) col.set(y, Math.max(col.get(y)!, col.get(id)! + 1));
  return col;
}

const LANE = 14;
/** Where a link that passes other columns goes through them, so that it never runs behind a card. */
type Via = Map<string, { x: number; y: number }[]>;
function block(cards: readonly Card[], links: readonly { from: string; to: string; exit: string }[], roots: readonly string[], top: number, via: Via): Placed[] {
  const at = new Map(cards.map((c) => [c.id, c])), out = new Map<string, string[]>(), into = new Map<string, { from: string; exit?: string }[]>();
  const live = links.filter((l) => at.has(l.from) && at.has(l.to) && l.from !== l.to);
  for (const l of live) out.set(l.from, [...(out.get(l.from) ?? []), l.to]);
  const col = columns(cards.map((c) => c.id), out, roots), key = new Map(cards.map((c, k) => [c.id, k]));
  const cols: { id: string; h: number; card?: Card }[][] = [];
  for (const c of cards) (cols[col.get(c.id)!] ??= []).push({ id: c.id, h: cardH(c), card: c });
  // A link over more than one column gets a narrow lane through each one between. Links from one scene to the same other share it.
  const lanes = new Map<string, string[]>();
  for (const l of live) {
    const a = col.get(l.from)!, b = col.get(l.to)!;
    if (b <= a) continue;
    let from: { from: string; exit?: string } = { from: l.from, exit: l.exit };
    for (let k = a + 1; k < b; k++) {
      const id = `${l.from} ${l.to} ${k}`;
      if (!into.has(id)) { cols[k].push({ id, h: LANE }); lanes.set(`${l.from} ${l.to}`, [...(lanes.get(`${l.from} ${l.to}`) ?? []), id]); key.set(id, key.get(l.from)!); }
      into.set(id, [...(into.get(id) ?? []), from]);
      from = { from: id };
    }
    into.set(l.to, [...(into.get(l.to) ?? []), from]);
  }
  const y = new Map<string, number>();
  const leaves = (l: { from: string; exit?: string }) => { const c = at.get(l.from); return y.get(l.from)! + (c && l.exit ? portY(c, l.exit) : LANE / 2); };
  cols.forEach((list) => {
    // A card wants to stand level with the choices that lead to it.
    const wants = new Map(list.map((c) => { const from = into.get(c.id) ?? []; return [c.id, from.length ? from.reduce((n, l) => n + leaves(l) - (c.card ? HEAD_H : LANE) / 2, 0) / from.length : 0]; }));
    list.sort((a, b) => wants.get(a.id)! - wants.get(b.id)! || key.get(a.id)! - key.get(b.id)!);
    let low = -Infinity, off = 0;
    for (const c of list) { const v = Math.max(low, wants.get(c.id)!); y.set(c.id, v); off += wants.get(c.id)! - v; low = v + c.h + (c.card ? GAP_Y : GAP_Y / 2); }
    const shift = off / list.length;
    if (shift) for (const c of list) y.set(c.id, y.get(c.id)! + shift);
  });
  const least = Math.min(...y.values()), X = (k: number) => EDGE + k * (CARD_W + GAP_X), Y = (id: string) => Math.round(y.get(id)! - least + top);
  for (const [link, ids] of lanes) via.set(link, ids.map((id) => ({ x: X(Number(id.split(' ').pop())), y: Y(id) + LANE / 2 })));
  return cards.map((c) => ({ ...c, x: X(col.get(c.id)!), y: Y(c.id), h: cardH(c) }));
}

/** Every card in its place. `map` holds the scenes the writer moved. */
export function drawMap(told: Pick<Told, 'cards' | 'barks'>, map?: Record<string, Spot>): Drawing {
  const links = told.cards.flatMap((c) => c.all.filter((x) => x.to).map((x) => ({ from: c.id, to: x.to!, exit: x.id })));
  const main = told.cards.filter((c) => c.reached), rest = told.cards.filter((c) => !c.reached);
  const low = (list: readonly Placed[], d: number) => list.reduce((n, c) => Math.max(n, c.y + c.h), d);
  // The lanes may run lower than the last card.
  const lowest = (list: readonly Placed[], d: number) => [...via.values()].reduce((n, l) => l.reduce((m, p) => Math.max(m, p.y), n), low(list, d));
  const via: Via = new Map(), cards: Placed[] = main.length ? block(main, links, [main[0].id], EDGE, via) : [];
  let apart: number | null = null, barksAt: number | null = null, moved = false;
  if (rest.length) {
    apart = lowest(cards, 0) + 64;
    const led = new Set(links.filter((l) => rest.some((c) => c.id === l.from)).map((l) => l.to));
    cards.push(...block(rest, links, rest.filter((c) => !led.has(c.id)).map((c) => c.id), apart + 34, via));
  }
  if (told.barks.length) {
    barksAt = lowest(cards, 0) + 64;
    told.barks.forEach((c, k) => cards.push({ ...c, x: EDGE + (k % 4) * (CARD_W + 28), y: barksAt! + 34 + Math.floor(k / 4) * (HEAD_H + 28), h: HEAD_H }));
  }
  for (const c of cards) { const p = map?.[c.id]; if (p) { c.x = p.x; c.y = p.y; c.moved = true; moved = true; } }
  const at = new Map(cards.map((c) => [c.id, c])), lines: Line[] = [];
  for (const c of cards) for (const x of c.all) {
    const t = x.to ? at.get(x.to) : undefined;
    if (!t) continue;
    lines.push(lineOf(c, t, x, cards, c.moved || t.moved ? [] : via.get(`${c.id} ${t.id}`) ?? []));
  }
  return { cards, lines, at, w: cards.reduce((n, c) => Math.max(n, c.x + CARD_W), 0) + EDGE, h: Math.max(lowest(cards, 0), ...lines.map((l) => l.box[3])) + EDGE, apart, barksAt, moved };
}
function lineOf(a: Placed, b: Placed, x: Exit, cards: readonly Placed[], via: readonly { x: number; y: number }[]): Line {
  const x1 = a.x + CARD_W, y1 = a.y + portY(a, x.id), x2 = b.x, y2 = b.y + HEAD_H / 2, back = x2 < x1 + 12;
  const ends = { id: x.id, from: a.id, to: b.id, exit: x.id, back, ...(x.if ? { if: true as const } : {}), x1, y1, x2, y2 };
  if (!back) {
    // From the choice to the scene, by way of its lanes.
    let d = `M${x1} ${y1}`, px = x1, py = y1, top = Math.min(y1, y2), low = Math.max(y1, y2);
    const to = (tx: number, ty: number) => { const bend = Math.max(36, Math.min(150, (tx - px) * 0.5)); d += `C${px + bend} ${py} ${tx - bend} ${ty} ${tx} ${ty}`; px = tx; py = ty; };
    for (const v of via) { to(v.x, v.y); d += `L${v.x + CARD_W} ${v.y}`; px = v.x + CARD_W; top = Math.min(top, v.y); low = Math.max(low, v.y); }
    to(x2, y2);
    return { ...ends, d, box: [x1, top, x2, low] };
  }
  // One that goes back leaves to the right, passes under the cards on its way and comes in from the left.
  let under = Math.max(a.y + a.h, b.y + b.h) + 22;
  for (let k = 0; k < 12; k++) { const c = cards.find((q) => q.x < x1 && q.x + CARD_W > x2 && q.y - 10 < under && q.y + q.h + 10 > under); if (!c) break; under = c.y + c.h + 22; }
  const d = `M${x1} ${y1}C${x1 + 46} ${y1} ${x1 + 46} ${under} ${x1 - 14} ${under}L${x2 + 14} ${under}C${x2 - 46} ${under} ${x2 - 46} ${y2} ${x2} ${y2}`;
  return { ...ends, d, box: [x2 - 50, Math.min(y1, y2), x1 + 50, under] };
}
/** The card to go to with an arrow key: the nearest one that way. */
export function nextCard(cards: readonly Placed[], from: string | null, dx: number, dy: number): Placed | null {
  const a = cards.find((c) => c.id === from);
  if (!a) return cards[0] ?? null;
  let best: Placed | null = null, least = Infinity;
  for (const c of cards) {
    if (c === a) continue;
    const ex = c.x - a.x, ey = c.y + c.h / 2 - (a.y + a.h / 2), along = dx ? ex * dx : ey * dy, off = Math.abs(dx ? ey : ex);
    if (along <= 8 || (dy && off > CARD_W * 1.5)) continue;
    const far = along + off * 2;
    if (far < least) { least = far; best = c; }
  }
  return best;
}
