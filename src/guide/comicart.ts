// The rough drawings in the practice comic, drawn for this app: a few lines each, as a writer would
// scribble them for the artist. They are made of the same strokes as the pen's own.
import { uid } from '../model/ast';
import type { Script } from '../model/ast';
import type { ComicPlan, Drawing } from '../model/planner';
import { planPage } from '../model/planner';
import type { ComicPage } from '../model/comic';
import { comicPages, panelIds } from '../model/comic';
import { simplify } from '../spen/ink';
import type { Sketch, Stroke } from '../spen/ink';

const SLATE = '#5E7285', CLAY = '#C2664A';
type P = [number, number];
/** A hand's line through these points: smooth, light at its ends, never quite straight. */
function curve(pts: readonly P[], size: number, color = 'ink', firm = false): Stroke {
  const out: number[] = [], n = pts.length, seed = pts[0][0] * 0.7 + pts[0][1] * 1.3;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], steps = Math.max(3, Math.min(14, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 14)));
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const t = k / steps, q = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      const u = (i + t) / (n - 1), sway = Math.sin(seed + u * 9) * 0.9;
      out.push(q(0) + sway, q(1) + Math.cos(seed * 2 + u * 7) * 0.9, firm ? 0.55 : 0.24 + 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.08)));
    }
  }
  return { color, size, pts: simplify(out, 0.5) };
}
class Sheet {
  strokes: Stroke[] = [];
  constructor(readonly w: number, readonly h: number) {}
  /** Through points given in hundredths of the panel. */
  l(size: number, ...v: number[]): this { return this.c('ink', size, ...v); }
  c(color: string, size: number, ...v: number[]): this { const p: P[] = []; for (let i = 0; i < v.length; i += 2) p.push([(v[i] / 100) * this.w, (v[i + 1] / 100) * this.h]); this.strokes.push(curve(p, size, color)); return this; }
  /** In the panel's own units, for things that must keep their shape. */
  u(size: number, pts: P[], color = 'ink'): this { this.strokes.push(curve(pts, size, color)); return this; }
  ring(x: number, y: number, r: number, size = 4, squash = 1, color = 'ink'): this { this.strokes.push(curve(Array.from({ length: 11 }, (_, i): P => { const a = -1.9 + (i / 9.6) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r * squash]; }), size, color, true)); return this; }
  /** Side by side lines, for shade. Hundredths. */
  shade(x0: number, y0: number, x1: number, y1: number, n: number, lean = 5, color = SLATE): this { for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / Math.max(1, n - 1); this.c(color, 3, x + lean, y0, x, y1 - ((i * 7) % 5)); } return this; }
  /** Someone standing: Mina (small, two bunches, a dress) or Otto (a cap, a beard, a long coat). `x`, `y` are the feet in hundredths, `h` the height in units. */
  body(who: 'mina' | 'otto', x: number, y: number, h: number, o: { turn?: number; arm?: P; arm2?: P; stride?: number; lean?: number; back?: boolean } = {}): this {
    const X = (x / 100) * this.w, Y = (y / 100) * this.h, t = o.turn ?? 1, s = h / 100, lean = (o.lean ?? 0) * s, z = Math.max(2.4, Math.min(6, s * 2.2)), child = who === 'mina';
    const r = (child ? 15 : 11) * s, hx = X + lean, hy = Y - h + r, sh = hy + r + 2 * s, hip = Y - (child ? 30 : 40) * s, st = (o.stride ?? 7) * s, wide = (child ? 9 : 12) * s;
    this.ring(hx, hy, r, z);
    if (child) {
      this.u(z, [[hx - r * 0.95, hy - r * 0.2], [hx - r * 0.2, hy - r * 0.75], [hx + r * 0.95, hy - r * 0.25]]);
      for (const k of [-1, 1]) this.u(z, [[hx + k * r * 0.9, hy - r * 0.1], [hx + k * r * 1.5, hy + r * 0.1], [hx + k * r * 1.45, hy + r * 0.75], [hx + k * r * 1.1, hy + r * 0.35]]);
      this.u(z, [[hx - wide * 0.5, sh], [X - wide * 1.35, hip + 5 * s]]).u(z, [[hx + wide * 0.5, sh], [X + wide * 1.35, hip + 5 * s]]).u(z, [[X - wide * 1.4, hip + 5 * s], [X, hip + 7 * s], [X + wide * 1.4, hip + 4 * s]]);
    } else {
      this.u(z, [[hx - r * 1.05, hy - r * 0.3], [hx - r * 0.5, hy - r * 1.15], [hx + r * 0.6, hy - r * 1.1], [hx + r, hy - r * 0.35]]).u(z * 1.2, [[hx - r * 1.05, hy - r * 0.3], [hx, hy - r * 0.42], [hx + t * r * 1.75, hy - r * 0.2]]);
      if (!o.back) this.u(z, [[hx - r * 0.9, hy + r * 0.25], [hx - r * 0.5, hy + r * 1.5], [hx + r * 0.2, hy + r * 1.8], [hx + r * 0.9, hy + r * 0.3]]);
      this.u(z, [[hx - wide * 0.7, sh + 2 * s], [X - wide * 1.1, hip], [X - wide * 1.25, Y - 16 * s]]).u(z, [[hx + wide * 0.7, sh + 2 * s], [X + wide * 1.1, hip], [X + wide * 1.3, Y - 16 * s]]).u(z, [[X - wide * 1.25, Y - 16 * s], [X, Y - 13 * s], [X + wide * 1.3, Y - 16 * s]]);
    }
    const legs = child ? hip + 6 * s : Y - 15 * s;
    this.u(z, [[X - st * 0.6, legs], [X - st, Y - 3 * s], [X - st + t * 6 * s, Y]]).u(z, [[X + st * 0.6, legs], [X + st, Y - 3 * s], [X + st + t * 6 * s, Y]]);
    if (!o.back) { const e = r * 0.32, ex = hx + t * r * 0.28; this.u(z, [[ex - e, hy + r * 0.05], [ex - e, hy + r * 0.24]]).u(z, [[ex + e, hy + r * 0.05], [ex + e, hy + r * 0.24]]); if (child) this.u(z * 0.8, [[ex - e * 0.6, hy + r * 0.58], [ex + e * 0.6, hy + r * 0.55]]); }
    // Arms reach to where they are told, in units from the shoulder; otherwise they hang.
    const arm = (k: number, to?: P) => { const a: P = [hx + k * wide * 0.75, sh + 5 * s], b: P = to ? [a[0] + to[0] * s, a[1] + to[1] * s] : [a[0] + k * 7 * s, a[1] + 24 * s]; this.u(z, [a, [(a[0] + b[0]) / 2 + k * 2.5 * s, (a[1] + b[1]) / 2 + 3 * s], b]); };
    arm(t, o.arm); arm(-t, o.arm2);
    return this;
  }
}
type Draw = (s: Sheet) => void;
/** One drawing for each panel, page by page, in the order of sampleComic. */
const ART: Draw[][] = [
  [
    (s) => { s.l(4, 0, 46, 30, 45, 62, 46.5, 100, 45).c(SLATE, 3, 4, 52, 22, 51, 38, 52.5).c(SLATE, 3, 52, 50, 70, 51, 84, 50).c(SLATE, 3, 12, 58, 26, 57, 34, 58).l(4, 0, 76, 26, 71, 60, 73, 100, 69).ring(0.7 * s.w, 0.36 * s.h, 34, 3, 1, CLAY).c(CLAY, 3, 60, 36, 64, 36).c(CLAY, 3, 76, 36, 80.5, 36).c(CLAY, 3, 70, 22, 70, 26).body('mina', 34, 93, 172, { arm: [16, 24], turn: 1 }).l(4, 42, 77, 42.8, 87, 47, 87, 47.8, 77, 42, 77).c(SLATE, 3, 88, 84, 91, 81, 94, 85).c(SLATE, 3, 8, 88, 12, 86, 16, 89).l(3, 18, 24, 20, 21, 22, 24, 24, 21, 26, 24).l(3, 28, 16, 29.5, 14, 31, 16, 32.5, 14, 34, 16); },
    (s) => { s.l(4, 0, 58, 45, 56, 100, 58).body('mina', 40, 96, 270, { turn: 1, lean: 4, arm: [20, 16] }).l(4, 72, 90, 80, 86, 88, 89).c(CLAY, 4, 80, 82, 80, 75).c(CLAY, 4, 86, 83, 90, 78).c(CLAY, 4, 74, 83, 70, 78).c(SLATE, 3, 6, 72, 18, 70, 28, 72).c(SLATE, 3, 60, 66, 74, 65, 90, 67); },
    (s) => { s.l(5, 100, 28, 78, 36, 58, 42, 48, 50, 44, 58).l(5, 100, 52, 84, 60, 70, 64, 62, 72).l(5, 44, 58, 40, 64, 44, 67, 50, 62).l(5, 50, 62, 48, 70, 53, 72, 57, 66).l(5, 57, 66, 57, 74, 62, 74, 64, 68).ring(0.3 * s.w, 0.74 * s.h, 60, 6, 0.8, CLAY).ring(0.3 * s.w, 0.74 * s.h, 38, 4, 0.8, CLAY).l(4, 16, 58, 30, 53, 42, 56).c(SLATE, 3, 6, 90, 20, 94, 40, 92, 60, 95).c(SLATE, 3, 66, 86, 80, 89, 94, 86).c(SLATE, 3, 10, 48, 13, 46).c(SLATE, 3, 18, 44, 20, 41).c(SLATE, 3, 8, 66, 11, 65); },
    (s) => { s.l(5, 38, 30, 66, 26, 74, 78, 44, 84, 38, 30).l(4, 42, 34, 63, 31, 70, 74, 47, 79, 42, 34).l(3, 47, 33, 53, 78).l(3, 53, 32, 59, 77).l(3, 58, 31.5, 65, 76).ring(0.485 * s.w, 0.58 * s.h, 15, 5, 1, CLAY); const x = 0.31 * s.w, y = 0.58 * s.h; s.ring(x, y, 34, 5).u(5, [[x - 30, y - 12], [x - 58, y - 26], [x - 50, y - 2]]).u(5, [[x - 26, y + 18], [x - 52, y + 34], [x - 40, y + 44]]).u(5, [[x + 28, y + 10], [x + 74, y + 4], [0.485 * s.w - 12, y]]).u(5, [[x - 14, y + 32], [x - 34, y + 92], [x + 34, y + 96], [x + 16, y + 32]]); s.c(SLATE, 3, 6, 40, 14, 36, 22, 40).c(SLATE, 3, 80, 44, 88, 41, 95, 45).c(SLATE, 3, 82, 80, 90, 77, 96, 80).c(SLATE, 3, 10, 88, 18, 85, 25, 89).shade(76, 34, 80, 78, 5, 1); },
  ],
  [
    (s) => { s.l(6, 36, 0, 40, 13, 60, 13, 64, 0).body('mina', 47, 13.5, 92, { back: true, arm: [10, 4] });
      for (let i = 0; i < 9; i++) { const y = 17 + i * 5.2 + i * i * 0.28, a = 2.4 + i * 1.5; s.l(4, 50 - a + i * 0.9, y, 50 + a + i * 0.9, y); if (i < 8) s.l(3, 50 - a + i * 0.9, y, 50 - a + i * 0.9 - 0.6, y + 4.6).l(3, 50 + a + i * 0.9, y, 50 + a + i * 0.9 + 0.8, y + 4.6); }
      const house = (x: number, y: number, w: number, h: number, lit = 1) => { s.l(4, x, y, x, y - h, x + w / 2, y - h * 1.55, x + w, y - h, x + w, y).l(4, x - 0.8, y - h * 0.97, x + w / 2, y - h * 1.55, x + w + 0.8, y - h * 0.97); for (let i = 0; i < lit; i++) s.c(CLAY, 4, x + w * (0.25 + i * 0.4), y - h * 0.72, x + w * (0.43 + i * 0.4), y - h * 0.72, x + w * (0.43 + i * 0.4), y - h * 0.42, x + w * (0.25 + i * 0.4), y - h * 0.42, x + w * (0.25 + i * 0.4), y - h * 0.72); };
      house(6, 74, 9, 20, 2); house(18, 66, 7, 15); house(27, 78, 9, 19, 2); house(66, 70, 8, 16, 1); house(77, 80, 10, 22, 2); house(89, 68, 7, 17); house(37, 61, 5, 10); house(60, 58, 5, 9);
      s.l(3, 14, 47, 21, 51, 28, 50.5).l(3, 16, 48.5, 16.6, 54, 18, 54, 18, 49.6).l(3, 21, 51, 21.3, 57, 23.4, 57, 23.4, 51).l(3, 74, 53, 80, 57, 88, 51).l(3, 77, 55.3, 77, 61, 79, 61, 79.2, 56.6).l(3, 83, 56, 83.2, 62, 85.4, 61.4, 85.2, 54.4);
      s.shade(1, 2, 32, 30, 15, 4).shade(68, 2, 99, 30, 15, -4).l(5, 0, 92, 24, 89, 52, 93, 78, 90, 100, 93); for (const [x, y] of [[42, 88], [58, 86], [70, 92], [24, 94]]) s.ring((x / 100) * s.w, (y / 100) * s.h, 11, 4, 1, CLAY).l(4, x, y + 1.4, x, y + 8); },
    (s) => { const x = 0.24 * s.w, y = 0.62 * s.h, r = 118; s.ring(x, y, r, 6).u(8, [[x - r * 1.05, y - r * 0.3], [x - r * 0.2, y - r * 0.5], [x + r * 1.7, y - r * 0.22]]).u(6, [[x - r, y - r * 0.32], [x - r * 0.6, y - r * 1.15], [x + r * 0.6, y - r * 1.12], [x + r, y - r * 0.34]]).u(5, [[x - r * 0.05, y - r * 0.14], [x + r * 0.14, y - r * 0.2], [x + r * 0.32, y - r * 0.12]]).u(5, [[x + r * 0.5, y - r * 0.12], [x + r * 0.68, y - r * 0.2], [x + r * 0.86, y - r * 0.1]]).u(7, [[x + r * 0.14, y + r * 0.02], [x + r * 0.15, y + r * 0.1]]).u(7, [[x + r * 0.68, y + r * 0.02], [x + r * 0.69, y + r * 0.1]]).u(5, [[x + r * 0.42, y + r * 0.02], [x + r * 0.6, y + r * 0.32], [x + r * 0.4, y + r * 0.36]]).u(6, [[x - r * 0.75, y + r * 0.3], [x - r * 0.3, y + r * 1.15], [x + r * 0.5, y + r * 1.2], [x + r * 0.92, y + r * 0.3]]).u(5, [[x + r * 0.12, y + r * 0.62], [x + r * 0.42, y + r * 0.7], [x + r * 0.7, y + r * 0.56]]); for (const k of [-0.4, -0.1, 0.2, 0.5]) s.u(3, [[x + r * k, y + r * 0.8], [x + r * (k + 0.05), y + r * 1.05]], SLATE); s.shade(2, 8, 12, 92, 7, 2).l(4, 42, 90, 70, 88, 100, 90).body('mina', 70, 88, 250, { turn: -1, arm: [-14, 20], arm2: [16, 22] }).c(CLAY, 3, 84, 22, 90, 21).c(CLAY, 3, 84, 30, 89, 32); },
  ],
  [
    (s) => { for (let i = 0; i < 7; i++) s.l(4, 92 - i * 12, 62 + i * 5, 80 - i * 12, 62 + i * 5, 80 - i * 12, 67 + i * 5); s.body('otto', 40, 81, 190, { turn: -1, arm: [-24, 6] }).body('mina', 70, 71, 128, { turn: -1 }); const x = 0.25 * s.w, y = 0.58 * s.h; s.u(4, [[x - 12, y], [x + 12, y], [x + 14, y + 40], [x - 14, y + 40], [x - 12, y]]).u(4, [[x - 10, y], [x, y - 16], [x + 10, y]]).ring(x, y + 21, 7, 4, 1, CLAY); s.c(CLAY, 3, 21, 61, 17, 60).c(CLAY, 3, 21, 68, 18, 71).c(CLAY, 3, 22, 54, 19, 51).shade(3, 48, 16, 88, 6, 3); },
    (s) => { const x = 0.52 * s.w, y = 0.56 * s.h, r = 88; s.ring(x, y, r, 5).u(7, [[x + r, y - r * 0.32], [x, y - r * 0.45], [x - r * 1.6, y - r * 0.2]]).u(5, [[x - r * 0.98, y - r * 0.34], [x - r * 0.5, y - r * 1.14], [x + r * 0.62, y - r * 1.1], [x + r, y - r * 0.36]]).u(6, [[x - r * 0.5, y + r * 0.02], [x - r * 0.36, y + r * 0.05]]).u(6, [[x + r * 0.02, y + r * 0.02], [x + r * 0.16, y + r * 0.05]]).u(5, [[x - r * 0.9, y + r * 0.3], [x - r * 0.4, y + r * 1.15], [x + r * 0.4, y + r * 1.15], [x + r * 0.86, y + r * 0.3]]).u(4, [[x - r * 0.5, y + r * 0.66], [x - r * 0.2, y + r * 0.58], [x + r * 0.08, y + r * 0.66]]); s.shade(78, 8, 96, 90, 7, 2); },
    (s) => { s.l(5, 0, 30, 100, 24).l(5, 0, 64, 100, 58).c(SLATE, 3, 8, 36, 9, 58).c(SLATE, 3, 90, 32, 91, 52).c(CLAY, 6, 36, 42, 32, 46, 34, 53, 39, 53, 42, 47, 40, 42, 36, 42).c(CLAY, 6, 53, 40, 54, 52).c(CLAY, 6, 60, 40, 54, 46, 61, 51).shade(4, 70, 96, 94, 14, 3); },
    (s) => { const x = 0.42 * s.w, y = 0.68 * s.h, r = 92; s.ring(x, y, r, 5).u(5, [[x - r * 0.95, y - r * 0.2], [x - r * 0.1, y - r * 0.72], [x + r * 0.94, y - r * 0.28]]); for (const k of [-1, 1]) s.u(5, [[x + k * r * 0.95, y - r * 0.1], [x + k * r * 1.5, y], [x + k * r * 1.5, y + r * 0.7], [x + k * r * 1.1, y + r * 0.34]]); s.u(7, [[x + r * 0.06, y - r * 0.02], [x + r * 0.07, y + r * 0.14]]).u(7, [[x + r * 0.56, y - r * 0.02], [x + r * 0.57, y + r * 0.14]]).u(4, [[x + r * 0.0, y - r * 0.24], [x + r * 0.16, y - r * 0.3]]).u(4, [[x + r * 0.5, y - r * 0.34], [x + r * 0.66, y - r * 0.3]]).ring(x + r * 0.32, y + r * 0.52, 9, 4); },
    (s) => { s.l(5, 0, 26, 30, 24, 34, 30, 66, 30, 70, 24, 100, 26).c(SLATE, 4, 40, 30, 41, 48, 39, 60).c(SLATE, 4, 50, 30, 50, 66, 52, 78).c(SLATE, 4, 58, 30, 59, 44).c(SLATE, 4, 34, 84, 44, 80, 56, 84, 66, 80).c(SLATE, 4, 24, 92, 42, 90, 62, 93, 78, 90).ring(0.39 * s.w, 0.67 * s.h, 7, 4, 1.3, SLATE).ring(0.59 * s.w, 0.53 * s.h, 7, 4, 1.3, SLATE).body('otto', 14, 98, 150, { turn: 1 }).body('mina', 86, 98, 104, { turn: -1 }); },
  ],
  [
    (s) => { s.body('otto', 40, 97, 215, { turn: 1, stride: 20, lean: 10, arm: [26, -14], arm2: [-20, 14] }).body('mina', 58, 96, 165, { turn: 1, stride: 16, lean: 8, arm: [20, -8], arm2: [-22, -18] }).c(SLATE, 3, 4, 40, 16, 40).c(SLATE, 3, 2, 56, 13, 56).c(SLATE, 3, 6, 72, 17, 72).l(5, 62, 96, 70, 96, 70, 84, 78, 84, 78, 72, 86, 72, 86, 60, 94, 60, 94, 48); },
    (s) => { s.c(SLATE, 7, 0, 60, 10, 36, 26, 22, 44, 24, 54, 38, 50, 50, 42, 46).c(SLATE, 6, 0, 82, 16, 58, 34, 44, 46, 52).c(SLATE, 5, 6, 96, 24, 74, 44, 66, 62, 72, 80, 66, 100, 72).c(SLATE, 5, 54, 38, 66, 46, 82, 42, 100, 50).c(SLATE, 4, 30, 90, 52, 82, 76, 86, 100, 82); for (const [x, y] of [[64, 30], [70, 37], [76, 27], [60, 40], [82, 36]]) s.ring((x / 100) * s.w, (y / 100) * s.h, 6, 4, 1, SLATE); s.body('mina', 88, 64, 104, { turn: 1, stride: 14, lean: 8, arm: [18, -14] }).l(4, 80, 64, 100, 64); },
    (s) => { s.c(SLATE, 4, 0, 44, 30, 42, 60, 45, 100, 42).c(SLATE, 3, 8, 54, 26, 52, 44, 54).c(SLATE, 3, 54, 58, 74, 56, 92, 58).c(SLATE, 3, 14, 66, 30, 65, 42, 67).l(4, 0, 82, 40, 76, 72, 78, 100, 74).body('otto', 60, 92, 172, { back: true, turn: -1 }).body('mina', 69, 92, 112, { back: true, turn: -1, arm: [6, 2] }).l(3, 24, 20, 26, 17, 28, 20, 30, 17, 32, 20).l(3, 38, 27, 39.5, 25, 41, 27, 42.5, 25, 44, 27); },
  ],
];
/** The drawings for the practice comic, by panel, each in the measure of the place it has. */
export function comicArt(pages: readonly ComicPage[], plan: ComicPlan | undefined): Map<string, Drawing> {
  const out = new Map<string, Drawing>();
  pages.forEach((p, i) => {
    const L = planPage(panelIds(p), plan, p.id, p.spread);
    L.panels.forEach((x, k) => {
      const draw = ART[i]?.[k];
      if (!draw) return;
      const s = new Sheet(x.r.w, x.r.h);
      draw(s);
      out.set(x.id, { w: Math.round(x.r.w * 10) / 10, h: Math.round(x.r.h * 10) / 10, strokes: s.strokes });
    });
  });
  return out;
}
/** The drawings as rows of the sketch store with ids of their own, and the script's plan pointing at them. */
export function artRows(s: Script): { rows: Sketch[]; comic: ComicPlan } {
  const art = comicArt(comicPages(s.blocks), s.comic), panels = { ...s.comic!.panels }, rows: Sketch[] = [];
  for (const [id, d] of art) { const row = { ...d, id: uid(), rev: 1, updatedAt: s.updatedAt }; rows.push(row); panels[id] = { ...panels[id], sketchId: row.id }; }
  return { rows, comic: { ...s.comic!, panels } };
}
