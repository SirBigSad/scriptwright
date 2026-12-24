// The words over the art: how large each balloon, caption and sound is, how its lines break, and
// where it stands, in the order the script gives them. Pure, in the units of the page. Rough
// lettering, to see whether the words fit and leave room for the picture.
import { toRuns } from '../formats/emphasis';
import type { Said } from '../model/comic';
import type { Rect, Spot } from '../model/planner';

/** Widths of the capitals of the app's own font, in hundredths of its size (weight 600). */
const W: Record<string, number> = { '0': 64, '1': 38, '2': 59, '3': 61, '4': 64, '5': 59, '6': 61, '7': 54, '8': 60, '9': 61, A: 69, B: 64, C: 72, D: 70, E: 60, F: 57, G: 73, H: 71, I: 25, J: 55, K: 67, L: 55, M: 88, N: 72, O: 75, P: 63, Q: 75, R: 64, S: 64, T: 63, U: 70, V: 69, W: 98, X: 68, Y: 67, Z: 63, ' ': 23, '.': 24, ',': 24, '!': 24, '?': 55, "'": 27, '’': 21, '"': 45, '“': 40, '”': 40, '-': 44, '–': 50, '—': 100, '…': 71, ':': 24, ';': 24, '(': 32, ')': 32, '&': 63, '/': 35 };
/** How wide some words are at size 1. Letters outside the table (another alphabet) are counted wide, so they always fit. */
export const widthOf = (text: string, heavy = false): number => { let n = 0; for (const c of text) n += W[c] ?? (/\p{L}/u.test(c) ? (c.charCodeAt(0) > 0x2e80 ? 102 : 74) : 60); return (n / 100) * (heavy ? 1.05 : 1); };

export interface Word { t: string; b: boolean; i: boolean }
/** The words of a line in capitals, with what is heavy or slanted in them. A word too long for any balloon is cut where it must be. */
export function wordsOf(raw: string): Word[] {
  const out: Word[] = [];
  let glue = false;
  for (const r of toRuns(raw.replace(/\[\[[\s\S]*?\]\]/g, ''))) {
    const parts = r.text.toUpperCase().split(/\s+/), b = !!r.bold || !!r.underline, i = !!r.italic;
    parts.forEach((t, k) => {
      if (!t) return;
      const last = out[out.length - 1];
      // Emphasis in the middle of a word: it stays one word, and takes the mark.
      if (k === 0 && glue && last && !/^\s/.test(r.text)) { last.t += t; last.b ||= b; last.i ||= i; } else out.push({ t, b, i });
    });
    if (r.text) glue = !/\s$/.test(r.text);
  }
  return out;
}
const wordW = (w: Word) => widthOf(w.t, w.b);
const SPACE = 0.27, LEAD = 1.2;
/** Breaks words into lines no wider than `max` (at size 1). */
export function breakLines(words: readonly Word[], max: number): Word[][] {
  const out: Word[][] = [];
  let line: Word[] = [], n = 0;
  for (const w of words) {
    let rest = w;
    while (wordW(rest) > max && rest.t.length > 1) {
      if (line.length) { out.push(line); line = []; n = 0; }
      let k = 1;
      while (k < rest.t.length - 1 && widthOf(rest.t.slice(0, k + 1) + '-', rest.b) <= max) k++;
      out.push([{ ...rest, t: `${rest.t.slice(0, k)}-` }]);
      rest = { ...rest, t: rest.t.slice(k) };
    }
    const x = wordW(rest);
    if (line.length && n + SPACE + x > max) { out.push(line); line = []; n = 0; }
    n += (line.length ? SPACE : 0) + x;
    line.push(rest);
  }
  if (line.length) out.push(line);
  return out;
}
const lineW = (l: readonly Word[]) => l.reduce((n, w) => n + wordW(w), 0) + SPACE * Math.max(0, l.length - 1);

export interface Balloon {
  id: string; no: number; kind: Said['kind']; voice: Said['voice'];
  /** The middle, and the whole size with its border, in the panel's units. */
  x: number; y: number; w: number; h: number;
  size: number; lines: Word[][];
  tail: { x: number; y: number } | null;
  /** Moved by hand. */
  moved: boolean;
}
export interface Lettered { balloons: Balloon[]; size: number; /** The words had to be made small to fit. */ tight: boolean }

export const BIG = 25, SMALL = 15;
interface Shape { s: Said; w: number; h: number; lines: Word[][]; size: number; words: Word[] }

function shape(s: Said, words: Word[], size: number, room: number): Shape {
  if (s.kind === 'sound') {
    const long = lineW(words), big = Math.min(size * 2.7, (room * 0.86) / Math.max(1, long * 1.12));
    const one = big >= size * 1.1, z = one ? big : size * 1.1, lines = one ? [words] : breakLines(words, (room * 0.86) / (z * 1.12));
    return { s, words, lines, size: z, w: Math.max(...lines.map(lineW)) * z * 1.12 + z * 0.5, h: lines.length * z * 1.05 + z * 0.5 };
  }
  const pad = s.kind === 'caption' ? 0.62 : s.voice === 'burst' ? 1.9 : 1.15, most = Math.max(1, room / size - 2 * pad);
  const total = lineW(words), long = Math.max(...words.map(wordW));
  // Wider than tall, like a hand-lettered one; a caption wider still.
  const want = Math.sqrt(total * LEAD * (s.kind === 'caption' ? 4.2 : 2.1)), lines = breakLines(words, Math.min(most, Math.max(long, want)));
  const w = Math.max(...lines.map(lineW)), h = lines.length * LEAD;
  if (s.kind === 'caption') return { s, words, lines, size, w: (w + 2 * pad) * size, h: (h + 0.7) * size };
  // An egg shape that every line's corners stay inside.
  let a = w / 2 + pad * 0.62, b = h / 2 + pad * 0.5, k = 0;
  lines.forEach((l, i) => { const y = Math.max(Math.abs(i * LEAD - h / 2), Math.abs((i + 1) * LEAD - h / 2)); k = Math.max(k, (lineW(l) / 2 / a) ** 2.6 + (y / b) ** 2.6); });
  if (k > 0.86) { const g = (k / 0.86) ** (1 / 2.6); a *= g; b *= g; }
  if (s.voice === 'burst') { a *= 1.24; b *= 1.3; } else if (s.voice === 'thought') { a *= 1.08; b *= 1.12; }
  return { s, words, lines, size, w: 2 * a * size, h: 2 * b * size };
}

/** The balloons of a panel: as large as they can be read, first at the top left, each next one to the right of the last or below it. With `rtl` the first is at the top right, and they go on to the left. `clear` is the part that no small panel covers: words nobody has placed stay in it. */
export function letterPanel(said: readonly Said[], r: { w: number; h: number }, says?: Record<string, Spot>, rtl = false, clear?: Rect): Lettered {
  const whole = r;
  if (clear) r = clear;
  const list = said.map((s) => ({ s, words: wordsOf(s.raw) })).filter((x) => x.words.length);
  if (!list.length) return { balloons: [], size: BIG, tight: false };
  const edge = 9, gap = 8, room = Math.max(20, r.w - 2 * edge);
  let size = Math.min(BIG, r.w / 7), rows: Shape[][], tall: number;
  for (; ; size = size > SMALL ? size - 1 : size * 0.92) {
    rows = []; let row: Shape[] = [], used = 0;
    for (const x of list) {
      const sh = shape(x.s, x.words, size, room);
      if (row.length && (used + gap + sh.w > room)) { rows.push(row); row = []; used = 0; }
      used += (row.length ? gap : 0) + sh.w; row.push(sh);
    }
    if (row.length) rows.push(row);
    tall = rows.reduce((n, q) => n + Math.max(...q.map((x) => x.h)), 0) + gap * (rows.length - 1);
    const wide = rows.every((q) => q.every((x) => x.w <= room + 0.5));
    // While the letters are a comfortable size, some of the picture is left free.
    if ((wide && tall <= (r.h - 2 * edge) * (size > SMALL ? 0.66 : 1)) || size < 0.8) break;
  }
  const speakers = [...new Set(list.filter((x) => x.s.kind === 'balloon').map((x) => x.s.who))];
  const spare = Math.max(0, r.h - 2 * edge - tall), between = gap + (rows.length > 1 ? Math.min(34, (spare * 0.4) / (rows.length - 1)) : 0);
  const out: Balloon[] = [];
  let y = edge, alone = 0;
  rows.forEach((q, n) => {
    const h = Math.max(...q.map((x) => x.h)), sum = q.reduce((t, x) => t + x.w, 0);
    let x = edge;
    const loose = q.length > 1 ? (room - sum) / (q.length - 1) : 0;
    if (q.length === 1) {
      const it = q[0], free = room - it.w, who = speakers.indexOf(it.s.who);
      // Alone in its row: a speaker keeps their side, a caption opens on the left and closes on the right, a sound is in the middle.
      const side = it.s.kind === 'sound' ? 0.5 : it.s.kind === 'caption' ? (n === 0 ? 0 : 1) : speakers.length > 1 ? who / (speakers.length - 1) : alone % 2 ? 0.8 : n === 0 ? 0.12 : 0.3;
      x += free * side;
      if (it.s.kind === 'balloon') alone++;
    }
    for (const it of q) {
      const last = n === rows.length - 1 && n > 0 && it.s.kind === 'caption' && q.length === 1;
      out.push({ id: it.s.id, no: it.s.no, kind: it.s.kind, voice: it.s.voice, x: x + it.w / 2, y: last ? r.h - edge - it.h / 2 : y + it.h / 2, w: it.w, h: it.h, size: it.size, lines: it.lines, tail: null, moved: false });
      x += it.w + loose;
    }
    y += h + between;
  });
  if (rtl) for (const b of out) b.x = r.w - b.x;
  if (clear) for (const b of out) { b.x += clear.x; b.y += clear.y; }
  r = whole;
  for (const b of out) {
    const p = says?.[b.id];
    if (p) { b.x = p.x * r.w; b.y = p.y * r.h; b.moved = true; }
  }
  for (const b of out) {
    if (b.kind !== 'balloon') continue;
    const p = says?.[b.id], who = list.find((x) => x.s.id === b.id)!.s.who;
    b.tail = p?.tx !== undefined && p.ty !== undefined ? { x: p.tx * r.w, y: p.ty * r.h } : tailFor(b, out, r, rtl ? 1 - (speakers.indexOf(who) + 1) / (speakers.length + 1) : (speakers.indexOf(who) + 1) / (speakers.length + 1));
  }
  return { balloons: out, size, tight: size < SMALL };
}

/** Where a tail points when nobody has said: down, towards where the speaker is likely to stand, and clear of the other balloons. Always short: it points, and leaves the drawing alone. */
function tailFor(b: Balloon, all: readonly Balloon[], r: { w: number; h: number }, side: number): { x: number; y: number } {
  const reach = Math.max(16, Math.min(36, b.size * 1.45));
  if (b.voice === 'off') {
    // Towards the nearer side of the panel, where the speaker is out of sight.
    const dir = b.x > r.w / 2 ? 1 : -1, edge = b.x + (dir * b.w) / 2, free = dir > 0 ? r.w - edge : edge;
    return free > reach * 0.7 ? { x: edge + dir * Math.min(reach, free - 2), y: b.y + b.h * 0.2 } : { x: dir > 0 ? r.w - 3 : 3, y: Math.min(r.h - 4, b.y + b.h / 2 + reach * 0.5) };
  }
  const want = side * r.w, base = b.y + b.h / 2;
  const hits = (x: number, y: number) => all.some((o) => o !== b && Math.abs(o.x - x) < o.w / 2 + 3 && y > o.y - o.h / 2 - 3 && base < o.y + o.h / 2 && o.y > b.y);
  let best = { x: b.x, y: base + 14 }, cost = Infinity;
  for (const f of [-0.42, -0.25, 0, 0.25, 0.42]) {
    const x = b.x + b.w * f + Math.sign(want - b.x || 1) * 8;
    if (x < 4 || x > r.w - 4) continue;
    for (const len of [reach, reach * 0.7, 12]) {
      const y = Math.min(r.h - 4, base + len), c = Math.abs(x - want) / r.w + (reach - len) / reach * 0.6 + (hits(x, y) ? 5 : 0);
      if (c < cost) { cost = c; best = { x, y }; }
    }
  }
  return best;
}

// ---------- outlines ----------
const f = (v: number) => (Math.round(v * 10) / 10).toString();
/** The outline of a balloon, round (0, 0). */
export function outlineOf(b: Pick<Balloon, 'kind' | 'voice' | 'w' | 'h'>): string {
  const a = b.w / 2, c = b.h / 2;
  if (b.kind === 'caption') return `M${f(-a)} ${f(-c)}h${f(b.w)}v${f(b.h)}h${f(-b.w)}Z`;
  const at = (t: number, k = 1): [number, number] => { const x = Math.cos(t), y = Math.sin(t); return [Math.sign(x) * Math.abs(x) ** (2 / 2.6) * a * k, Math.sign(y) * Math.abs(y) ** (2 / 2.6) * c * k]; };
  if (b.voice === 'burst') {
    const n = Math.max(9, Math.round((b.w + b.h) / 34)), pts: string[] = [];
    for (let i = 0; i < 2 * n; i++) { const [x, y] = at((i / (2 * n)) * 2 * Math.PI + 0.2, i % 2 ? 0.8 : 1); pts.push(`${f(x)} ${f(y)}`); }
    return `M${pts.join('L')}Z`;
  }
  if (b.voice === 'thought') {
    const n = Math.max(8, Math.round((b.w + b.h) / 42)), pts = Array.from({ length: n }, (_, i) => at((i / n) * 2 * Math.PI, 0.93));
    return `M${f(pts[0][0])} ${f(pts[0][1])}${pts.map((p, i) => { const q = pts[(i + 1) % n], r = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.56; return `A${f(r)} ${f(r)} 0 0 1 ${f(q[0])} ${f(q[1])}`; }).join('')}Z`;
  }
  const pts = Array.from({ length: 40 }, (_, i) => at((i / 40) * 2 * Math.PI));
  return `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
}
/** The tail, from inside the balloon to its tip, both measured from the balloon's middle. A thought's is a trail of bubbles. */
export function tailOf(b: Balloon): string {
  if (!b.tail) return '';
  const tx = b.tail.x - b.x, ty = b.tail.y - b.y, len = Math.hypot(tx, ty) || 1;
  // Inside the balloon there is nothing to point with.
  if (Math.abs(tx / (b.w / 2)) ** 2.6 + Math.abs(ty / (b.h / 2)) ** 2.6 < 1.05) return '';
  const k = 1 / (Math.abs(tx / (b.w / 2)) ** 2.6 + Math.abs(ty / (b.h / 2)) ** 2.6) ** (1 / 2.6);
  if (b.voice === 'thought') {
    const dot = (t: number, r: number) => { const x = tx * t, y = ty * t; return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`; };
    return dot(k + (1 - k) * 0.42, b.size * 0.3) + dot(k + (1 - k) * 0.95, b.size * 0.19);
  }
  // It leaves from under the middle, a little towards the tip, and bends slightly on its way.
  const root = Math.min(b.size * 0.5, b.w * 0.16, b.h * 0.4), nx = -ty / len, ny = tx / len, ox = tx * k * 0.62, oy = ty * k * 0.62;
  const bend = root * 0.5, mx = tx * (k + (1 - k) * 0.45) + nx * bend, my = ty * (k + (1 - k) * 0.45) + ny * bend;
  return `M${f(ox + nx * root)} ${f(oy + ny * root)}Q${f(mx)} ${f(my)} ${f(tx)} ${f(ty)}Q${f(mx - nx * root * 0.5)} ${f(my - ny * root * 0.5)} ${f(ox - nx * root)} ${f(oy - ny * root)}Z`;
}
/** Some words in their own case, broken into at most `most` lines: what the artist is to draw, while nothing is drawn. */
export function noteLines(text: string, width: number, size: number, most: number): string[] {
  const out: string[] = [];
  let line = '';
  const w = (t: string) => widthOf(t.toUpperCase()) * 0.86 * size;
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && w(next) > width) { out.push(line); line = word; if (out.length === most) return [...out.slice(0, -1), `${out[most - 1].replace(/[\s.,;:]+$/, '')}…`]; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
