// One comic page (or a spread) as a picture: its panels, the rough drawings in them, and the words
// where they would be lettered. Used large on the stage and small in the book, the lists and the
// guide. Everything is drawn by React, so no text or id from a script is ever read as markup.
import { memo, useId, useMemo } from 'react';
import type { ComicPage } from '../model/comic';
import { PAGE_H, PAGE_W, fitIn } from '../model/planner';
import type { ComicPlan, Plan } from '../model/planner';
import { outline } from '../spen/ink';
import type { Sketch, Stroke } from '../spen/ink';
import { letterPanel, noteLines, outlineOf, tailOf, widthOf } from './lettering';
import type { Balloon, Lettered } from './lettering';

const drawn = new WeakMap<readonly Stroke[], { fill: string; d: string }[]>();
/** The strokes as outlines, worked out once for each drawing. */
function shapes(strokes: readonly Stroke[]): { fill: string; d: string }[] {
  let got = drawn.get(strokes);
  if (!got) { got = strokes.map((s) => ({ fill: s.color === 'ink' ? 'var(--cp-ink)' : s.color, d: outline(s) })); drawn.set(strokes, got); }
  return got;
}
export function Strokes({ d, r }: { d: Pick<Sketch, 'w' | 'h' | 'strokes'>; r: { w: number; h: number } }) {
  const { k, x, y } = fitIn(d.w, d.h, r);
  return <g transform={`translate(${x} ${y}) scale(${k})`}>{shapes(d.strokes).map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}</g>;
}

const BalloonView = memo(function BalloonView({ b, thumb, number, picked }: { b: Balloon; thumb: boolean; number: boolean; picked: boolean }) {
  const body = outlineOf(b), tail = tailOf(b), line = thumb ? 5 : b.kind === 'caption' ? 2.4 : 3;
  if (b.kind === 'sound') return (
    <g transform={`translate(${b.x} ${b.y}) rotate(-5)`} className="cp-sfx">
      {b.lines.map((l, i) => <text key={i} textAnchor="middle" y={(i - (b.lines.length - 1) / 2) * b.size * 1.05 + b.size * 0.36} fontSize={b.size}>{l.map((w) => w.t).join(' ')}</text>)}
    </g>
  );
  return (
    <g transform={`translate(${b.x} ${b.y})`} className={`cp-say${picked ? ' picked' : ''}`}>
      {/* The outlines first and the insides over them, so the tail grows out of the balloon with no line between. */}
      <path d={tail + body} className="cp-line" strokeWidth={line * 2} strokeDasharray={b.voice === 'whisper' ? `${line * 3} ${line * 2.4}` : undefined} />
      <path d={body} className="cp-fill" />{tail && <path d={tail} className="cp-fill" />}
      {/* Small, the words are only shown to be there. */}
      {thumb && <path className="cp-words" d={b.lines.map((l, i) => { const w = l.reduce((n, x) => n + widthOf(x.t, true) + 0.28, 0) * b.size * 0.9; return `M${-w / 2} ${(i - (b.lines.length - 1) / 2) * b.size * 1.2}h${w}`; }).join('')} strokeWidth={b.size * 0.34} />}
      {!thumb && b.lines.map((l, i) => (
        <text key={i} textAnchor="middle" y={(i - (b.lines.length - 1) / 2) * b.size * 1.2 + b.size * 0.36} fontSize={b.size} className={b.kind === 'caption' ? 'cp-cap' : undefined}>
          {l.map((w, j) => <tspan key={j} fontWeight={w.b ? 800 : undefined} fontStyle={w.i ? 'italic' : undefined}>{j ? ' ' : ''}{w.t}</tspan>)}
        </text>
      ))}
      {number && !thumb && <g className="cp-no" transform={`translate(${-b.w / 2 + (b.kind === 'caption' ? -3 : b.w * 0.05)} ${-b.h / 2 + (b.kind === 'caption' ? -3 : b.h * 0.08)})`}><circle r="11" /><text textAnchor="middle" y="5">{b.no}</text></g>}
    </g>
  );
});

export interface Laid { page: ComicPage; plan: Plan; said: Map<string, Lettered> }
/** The page with its places and its lettering worked out. */
export function layOut(page: ComicPage, plan: Plan, comic: ComicPlan | undefined): Laid {
  return { page, plan, said: new Map(page.panels.filter((x) => x.id).map((x) => [x.id!, letterPanel(x.said, plan.panels.find((p) => p.id === x.id)!.r, comic?.panels[x.id!]?.says)])) };
}

interface Props {
  laid: Laid; comic: ComicPlan | undefined; sketches: Record<string, Sketch>;
  thumb?: boolean; words?: boolean; numbers?: boolean;
  /** The panel being drawn on: its words stand back, and its drawing is shown by the drawing surface itself. */
  drawing?: string | null; live?: readonly Stroke[] | null;
  picked?: string | null;
}
export const PagePicture = memo(function PagePicture({ laid, comic, sketches, thumb = false, words = true, numbers = true, drawing = null, live = null, picked = null }: Props) {
  const { page, plan, said } = laid, own = useId();
  const by = useMemo(() => new Map(page.panels.map((x) => [x.id, x])), [page]);
  const order = [...plan.panels.filter((p) => !p.inset), ...plan.panels.filter((p) => p.inset)];
  return (
    <svg className={`cp${thumb ? ' thumb' : ''}`} viewBox={`0 0 ${plan.w} ${PAGE_H}`} aria-hidden="true">
      <defs>{order.map((p, i) => <clipPath key={i} id={`${own}${i}`}><rect width={p.r.w} height={p.r.h} /></clipPath>)}</defs>
      <rect className="cp-sheet" width={plan.w} height={PAGE_H} />
      {order.map((p, i) => {
        const x = by.get(p.id), id = comic?.panels[p.id]?.sketchId, d = p.id === drawing && live ? { w: p.r.w, h: p.r.h, strokes: live as Stroke[] } : id ? sketches[id] : undefined;
        const size = thumb ? 0 : Math.min(21, p.r.w / 15), top = words ? Math.max(0, ...(said.get(p.id)?.balloons ?? []).filter((b) => b.y < p.r.h * 0.6).map((b) => b.y + b.h / 2)) : 0;
        const room = Math.floor((p.r.h - top - 48) / (size * 1.35 || 1)), note = !d && size > 6 && room > 0 && x?.text ? noteLines(x.text, p.r.w - 36, size, Math.min(room, 7)) : [];
        return (
          <g key={p.id} transform={`translate(${p.r.x} ${p.r.y})`} className={`cp-panel${p.inset ? ' inset' : ''}`}>
            <g clipPath={`url(#${own}${i})`}>
              <rect className="cp-in" width={p.r.w} height={p.r.h} />
              {d && <Strokes d={d} r={p.r} />}
              {note.map((l, k) => <text key={k} className="cp-note" x="18" y={p.r.h - 30 - (note.length - 1 - k) * size * 1.35} fontSize={size}>{l}</text>)}
            </g>
            <rect className="cp-border" width={p.r.w} height={p.r.h} strokeWidth={thumb ? 7 : 4} />
          </g>
        );
      })}
      {plan.w > PAGE_W && <line className="cp-fold" x1={PAGE_W} x2={PAGE_W} y1="0" y2={PAGE_H} />}
      {words && order.map((p) => <g key={p.id} transform={`translate(${p.r.x} ${p.r.y})`} opacity={p.id === drawing ? 0.32 : undefined}>{said.get(p.id)?.balloons.map((b) => <BalloonView key={b.id} b={b} thumb={thumb} number={numbers} picked={picked === b.id} />)}</g>)}
      {numbers && order.map((p) => { const n = by.get(p.id)?.n ?? 0, s = thumb ? 2.6 : 1; return <g key={p.id} className="cp-tag" transform={`translate(${p.r.x + p.r.w} ${p.r.y + p.r.h}) scale(${s})`}><path d="M0 0h-30v-26h30z" /><text x="-15" y="-7.5" textAnchor="middle">{n}</text></g>; })}
    </svg>
  );
});
