// Ink: what the S Pen (or a finger, or a mouse) draws. A sketch is a list of strokes, each a run of
// points with pressure, kept as numbers so it stays small, sharp at any size, and easy to sync.
// Pure: no canvas here.

/** One line drawn without lifting the pen. `pts` is x, y, pressure (0 to 1) again and again. */
export interface Stroke { color: string; size: number; pts: number[] }

export interface Sketch {
  id: string;
  /** The drawing area in its own units; strokes are in these units. */
  w: number; h: number;
  strokes: Stroke[];
  rev: number;
  updatedAt: string;
  /** Deleted sketches leave this behind so a delete also syncs. */
  deleted?: boolean;
}

export const INK_COLORS = [
  { name: 'Ink', value: 'ink' }, { name: 'Terracotta', value: '#C2664A' }, { name: 'Slate', value: '#5E7285' }, { name: 'Sage', value: '#7C9A82' },
] as const;
export const INK_SIZES = [{ name: 'Fine', value: 2.5 }, { name: 'Medium', value: 5 }, { name: 'Bold', value: 10 }] as const;

/** How hard the pen presses, with its lean: a pen held low draws wider, like the side of a pencil. */
export function pressureOf(e: { pointerType: string; pressure: number; tiltX?: number; tiltY?: number }): number {
  if (e.pointerType !== 'pen') return 0.5;
  const p = e.pressure > 0 ? e.pressure : 0.5;
  const tilt = Math.min(90, Math.hypot(e.tiltX ?? 0, e.tiltY ?? 0));
  return Math.max(0.05, Math.min(1, p * (1 + (tilt / 90) * 0.6)));
}

/**
 * Palm rejection: once a pen has been seen, only the pen draws, so a hand resting on the glass
 * leaves no mark. Before any pen is seen, a finger or a mouse draws.
 */
export function mayDraw(pointerType: string, penSeen: boolean): boolean {
  return pointerType === 'pen' || !penSeen;
}

/**
 * The pen's eraser end, or its side button held down. A browser reports the eraser as button 5
 * (bit 32) and a pen's side button as button 2 (bit 2); some phones report a held side button as
 * the eraser. Either way it rubs out. A finger or a mouse never does (a mouse's right button is not a pen).
 */
export function isEraser(e: { pointerType: string; button: number; buttons: number }): boolean {
  return e.pointerType === 'pen' && (e.button === 5 || e.button === 2 || (e.buttons & (32 | 2)) !== 0);
}

const dist = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number => {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/** Drops points that add nothing to the line's shape (within `tol` units), keeping pressure changes. */
export function simplify(pts: readonly number[], tol = 0.6): number[] {
  const n = pts.length / 3;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = dist(pts[a * 3], pts[a * 3 + 1], pts[b * 3], pts[b * 3 + 1], pts[i * 3], pts[i * 3 + 1])
        + Math.abs(pts[i * 3 + 2] - (pts[a * 3 + 2] + pts[b * 3 + 2]) / 2) * 2 * tol;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(Math.round(pts[i * 3] * 10) / 10, Math.round(pts[i * 3 + 1] * 10) / 10, Math.round(pts[i * 3 + 2] * 100) / 100);
  return out;
}

/** The width of the line at a point: thin when the pen is light, full when it presses. */
export const widthAt = (s: Stroke, pressure: number): number => s.size * (0.35 + 1.3 * pressure);

/**
 * The stroke as a filled outline (an SVG path), so its width can follow the pressure. A single tap
 * becomes a dot.
 */
export function outline(s: Stroke): string {
  const n = s.pts.length / 3;
  if (n === 0) return '';
  const f = (v: number) => (Math.round(v * 10) / 10).toString();
  if (n === 1) {
    const r = widthAt(s, s.pts[2]) / 2, x = s.pts[0], y = s.pts[1];
    return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
  }
  const left: string[] = [], right: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = s.pts[b * 3] - s.pts[a * 3], dy = s.pts[b * 3 + 1] - s.pts[a * 3 + 1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const r = widthAt(s, s.pts[i * 3 + 2]) / 2, x = s.pts[i * 3], y = s.pts[i * 3 + 1];
    left.push(`${f(x - dy * r)} ${f(y + dx * r)}`);
    right.push(`${f(x + dy * r)} ${f(y - dx * r)}`);
  }
  const r0 = f(widthAt(s, s.pts[2]) / 2), r1 = f(widthAt(s, s.pts[(n - 1) * 3 + 2]) / 2);
  // Up one side, a round cap, back down the other, a round cap.
  return `M${left.join('L')}A${r1} ${r1} 0 0 0 ${right[n - 1]}L${right.reverse().slice(1).join('L')}A${r0} ${r0} 0 0 0 ${left[0]}Z`;
}

/** The strokes left after rubbing out at (x, y): any stroke that passes within r goes. */
export function eraseAt(strokes: readonly Stroke[], x: number, y: number, r: number): Stroke[] {
  const hit = (s: Stroke): boolean => {
    const n = s.pts.length / 3;
    const reach = r + s.size;
    if (n === 1) return Math.hypot(s.pts[0] - x, s.pts[1] - y) <= reach;
    for (let i = 0; i + 1 < n; i++) if (dist(s.pts[i * 3], s.pts[i * 3 + 1], s.pts[i * 3 + 3], s.pts[i * 3 + 4], x, y) <= reach) return true;
    return false;
  };
  const out = strokes.filter((s) => !hit(s));
  return out.length === strokes.length ? (strokes as Stroke[]) : out;
}

export const isBlank = (s: Pick<Sketch, 'strokes'> | undefined | null): boolean => !s || s.strokes.length === 0;

/** The sketch as a standalone SVG picture (for a thumbnail, or to save). `ink` is the colour "ink" strokes take. */
export function toSvg(s: Pick<Sketch, 'w' | 'h' | 'strokes'>, ink = '#1E1B18'): string {
  // A sketch can come from a backup file or from sync: only a plain colour and plain numbers go into the picture.
  const fill = (c: unknown) => (typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : ink);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 1);
  const paths = s.strokes.map((k) => `<path d="${outline(k)}" fill="${fill(k.color)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(s.w)} ${num(s.h)}">${paths}</svg>`;
}
