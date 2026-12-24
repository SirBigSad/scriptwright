// The page being worked on: the picture, and over it everything that can be taken hold of. Panels
// and balloons are buttons and edges are separators, so a keyboard and a screen reader reach them
// too. A drag changes a copy of the plan; letting go keeps it, as one step of undo.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComicPage } from '../model/comic';
import { pageName } from '../model/comic';
import { now } from '../model/ast';
import { PAGE_W, dragEdge, planPage, setPage, setPanel } from '../model/planner';
import type { ComicPlan, Edge, Rect, Spot } from '../model/planner';
import { eraseAt, isEraser, mayDraw, outline, pressureOf } from '../spen/ink';
import type { Sketch, Stroke } from '../spen/ink';
import { penSeen, sawPointer } from '../spen/pen';
import { setPlan } from '../ui/actions';
import { drawingFor, finish, goTo, placeInset, saveDrawing, setSpot } from './acts';
import { PagePicture } from './Picture';
import { layOut } from './laid';
import type { Laid } from './laid';
import { panelIds } from '../model/comic';
import { planner, usePlanner } from './store';

const pct = (r: Rect, w: number, h: number): React.CSSProperties => ({ left: `${(r.x / w) * 100}%`, top: `${(r.y / h) * 100}%`, width: `${(r.w / w) * 100}%`, height: `${(r.h / h) * 100}%` });

interface Props {
  page: ComicPage; comic: ComicPlan | undefined; sketches: Record<string, Sketch>;
  /** The panel the caret is in, when it is on this page. */
  panel: string | null;
  /** This is the page being worked on (of two facing ones, the one with the caret). */
  active: boolean;
  /** The width of the whole page on the screen. */
  width: number;
  /** Shows only this panel, this large. */
  only?: { r: Rect; width: number; height: number } | null;
  draw: boolean;
  /** The picture of the drawn page, in place of the rough. */
  art?: string | null;
  onMenu: (e: React.MouseEvent, panel: string | null) => void;
}

export function Stage({ page, comic, sketches, panel, active, width, only = null, draw, art = null, onMenu }: Props) {
  const { words, numbers, spot } = usePlanner();
  const [held, setHeld] = useState<ComicPlan | null>(null);
  const [live, setLive] = useState<{ id: string; strokes: readonly Stroke[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = held ?? comic;
  const laid: Laid = useMemo(() => layOut(page, planPage(panelIds(page), shown, page.id, page.spread), shown), [page, shown]);
  const { plan } = laid, W = plan.w, H = plan.h;
  // The plan that was let go of is on its way back from the script: until it is here, the held one stays.
  useEffect(() => { setHeld(null); }, [comic]);

  /** Follows a pointer from here until it is let go; `move` is told how far it went, in page units, and answers the plan it would give. */
  const follow = (e: React.PointerEvent, move: (dx: number, dy: number) => ComicPlan, still?: () => void) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY, k = W / box.current!.getBoundingClientRect().width;
    let last: ComicPlan | null = null;
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    const go = (ev: PointerEvent) => {
      if (!last && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      last = move((ev.clientX - x0) * k, (ev.clientY - y0) * k); setHeld(last);
    };
    const end = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      if (last && ev.type !== 'pointercancel') setPlan(last); else setHeld(null);
      if (!last) still?.();
    };
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  const cells = (e: Edge, by: number) => setPage(comic, page.id, { cells: dragEdge(plan.cells, e, by, W > PAGE_W, plan.gap, plan.way), ids: plan.inCells }, now());
  const name = pageName(page);
  const rectOf = (id: string) => plan.panels.find((p) => p.id === id)!.r;
  const spotOf = (id: string, line: string): Spot => { const b = laid.said.get(id)!.balloons.find((x) => x.id === line)!, r = rectOf(id), own = comic?.panels[id]?.says?.[line]; return own ? { ...own } : { x: b.x / r.w, y: b.y / r.h }; };
  const says = (id: string, line: string, s: Spot) => setPanel(comic, id, { says: { ...comic?.panels[id]?.says, [line]: s } }, now());

  const scale = only ? only.width / only.r.w : width / W;
  const inner: React.CSSProperties = only ? { width: W * scale, height: H * scale, left: -only.r.x * scale, top: -only.r.y * scale } : { width, height: H * scale, left: 0, top: 0 };
  const picked = active ? laid.said.get(panel ?? '')?.balloons.find((b) => b.id === spot) ?? null : null;
  const inset = active && panel && !draw ? plan.panels.find((p) => p.id === panel && p.inset) : undefined;

  return (
    <div className={`cp-view${active ? ' active' : ''}${draw ? ' drawing' : ''}`} style={only ? { width: only.width, height: only.height } : { width, height: H * scale }} data-page={page.id} data-testid={active ? 'stage' : undefined}
      onContextMenu={(e) => { if (!draw) onMenu(e, (e.target as HTMLElement).closest<HTMLElement>('[data-panel]')?.dataset.panel ?? null); else e.preventDefault(); }}>
      <div className="cp-inner" style={inner} ref={box}>
        <PagePicture laid={laid} comic={shown} sketches={sketches} words={words} numbers={numbers && !draw} drawing={draw ? panel : null} live={live && live.id === panel ? live.strokes : null} picked={picked?.id ?? null} art={draw ? null : art} />
        {plan.panels.map((p, i) => {
          const x = page.panels.find((q) => q.id === p.id)!, on = active && panel === p.id;
          return <button key={p.id} className={`cp-hit${on ? ' on' : ''}${p.inset ? ' inset' : ''}`} style={pct(p.r, W, H)} data-panel={p.id} data-n={i + 1} aria-pressed={on} tabIndex={on || (!panel && i === 0 && active) ? 0 : -1}
            aria-label={`${name}, panel ${x.n}. ${x.text || 'Nothing described yet.'}`} onClick={() => { planner.setState({ spot: null }); goTo(p.id); }} onDoubleClick={() => planner.setState({ draw: true, spot: null })} />;
        })}
        {active && !draw && plan.edges.map((e) => {
          const row = e.d === 'row';
          return <div key={`${e.path.join('.')}/${e.i}`} className={`cp-edge ${row ? 'across' : 'down'}`} role="separator" tabIndex={0} aria-orientation={row ? 'vertical' : 'horizontal'} aria-label={row ? 'The edge between two panels side by side. Drag it, or use the left and right arrow keys.' : 'The edge between two rows. Drag it, or use the up and down arrow keys.'}
            aria-valuenow={Math.round(((row ? e.r.x : e.r.y) / (row ? W : H)) * 100)} style={pct(e.r, W, H)} data-edge={`${e.path.join('.')}/${e.i}`}
            onPointerDown={(ev) => follow(ev, (dx, dy) => cells(e, row ? dx : dy))}
            onKeyDown={(ev) => { const d = { ArrowLeft: row ? -1 : 0, ArrowRight: row ? 1 : 0, ArrowUp: row ? 0 : -1, ArrowDown: row ? 0 : 1 }[ev.key]; if (d === undefined || ev.altKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation(); if (d) setPlan(cells(e, d * 16), { join: `edge ${e.path.join()} ${e.i}` }); }} />;
        })}
        {active && !draw && words && plan.panels.flatMap((p) => (laid.said.get(p.id)?.balloons ?? []).map((b) => (
          <button key={b.id} className={`cp-spot${picked?.id === b.id ? ' on' : ''}`} data-spot={b.id} aria-pressed={picked?.id === b.id} tabIndex={panel === p.id ? 0 : -1} style={pct({ x: p.r.x + b.x - b.w / 2, y: p.r.y + b.y - b.h / 2, w: b.w, h: b.h }, W, H)}
            aria-label={`${b.kind === 'caption' ? 'Caption' : b.kind === 'sound' ? 'Sound' : 'Balloon'}${b.no ? ` ${b.no}` : ''}: ${b.lines.map((l) => l.map((w) => w.t).join(' ')).join(' ')}. Drag it, or move it with the arrow keys.`}
            onClick={(e) => { e.stopPropagation(); goTo(p.id); planner.setState({ spot: b.id }); }}
            onPointerDown={(e) => { const s = spotOf(p.id, b.id); follow(e, (dx, dy) => says(p.id, b.id, { ...s, x: s.x + dx / p.r.w, y: s.y + dy / p.r.h, ...(s.tx !== undefined && s.ty !== undefined ? { tx: s.tx + dx / p.r.w, ty: s.ty + dy / p.r.h } : {}) })); }}
            onKeyDown={(e) => {
              const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key] ?? [0, 0];
              if ((!dx && !dy) || e.altKey || e.ctrlKey) return;
              e.preventDefault(); e.stopPropagation();
              const s = spotOf(p.id, b.id), mx = (dx * 10) / p.r.w, my = (dy * 10) / p.r.h, tail = b.tail && { tx: b.tail.x / p.r.w, ty: b.tail.y / p.r.h };
              planner.setState({ spot: b.id });
              // With Shift, the arrow keys move the tip of the tail.
              setSpot(p.id, b.id, e.shiftKey && tail ? { ...s, tx: tail.tx + mx, ty: tail.ty + my } : { ...s, x: s.x + mx, y: s.y + my }, `spot ${b.id} ${e.shiftKey}`);
            }} />
        )))}
        {!draw && picked?.tail && panel && (() => {
          const r = rectOf(panel), t = picked.tail, s = spotOf(panel, picked.id);
          return <span className="cp-tip" data-testid="tail" role="slider" tabIndex={0} aria-label="The tip of the balloon’s tail. Drag it to who is speaking." aria-valuenow={Math.round((t.x / r.w) * 100)} aria-valuetext={`${Math.round((t.x / r.w) * 100)} across, ${Math.round((t.y / r.h) * 100)} down`} style={{ left: `${((r.x + t.x) / W) * 100}%`, top: `${((r.y + t.y) / H) * 100}%` }}
            onPointerDown={(e) => follow(e, (dx, dy) => says(panel, picked.id, { ...s, tx: (t.x + dx) / r.w, ty: (t.y + dy) / r.h }))} />;
        })()}
        {inset && (() => {
          const { r } = inset, at = { x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H };
          const put = (n: Rect) => setPanel(comic, inset.id, { inset: { w: Math.min(1, Math.max(0.1, n.w)), h: Math.min(1, Math.max(0.06, n.h)), x: Math.min(1 - Math.max(0.1, n.w), Math.max(0, n.x)), y: Math.min(1 - Math.max(0.06, n.h), Math.max(0, n.y)) } }, now());
          const key = (size: boolean) => (e: React.KeyboardEvent) => {
            const [dx, dy] = ({ ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] } as Record<string, [number, number]>)[e.key] ?? [0, 0];
            if (!dx && !dy) return;
            e.preventDefault(); e.stopPropagation();
            placeInset(inset.id, size ? { ...at, w: at.w + dx, h: at.h + dy } : { ...at, x: at.x + dx, y: at.y + dy }, 'inset');
          };
          return <>
            <button className="cp-grip move" aria-label="Move this small panel" title="Move it" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }} onPointerDown={(e) => follow(e, (dx, dy) => put({ ...at, x: at.x + dx / W, y: at.y + dy / H }))} onKeyDown={key(false)} data-testid="inset-move"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" /></svg></button>
            <button className="cp-grip size" aria-label="Resize this small panel" title="Resize it" style={{ left: `${(at.x + at.w) * 100}%`, top: `${(at.y + at.h) * 100}%` }} onPointerDown={(e) => follow(e, (dx, dy) => put({ ...at, w: at.w + dx / W, h: at.h + dy / H }))} onKeyDown={key(true)} data-testid="inset-size"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M17 7h-6M17 7v6M7 17h6M7 17v-6" /></svg></button>
          </>;
        })()}
        {active && draw && panel && <Surface key={panel} id={panel} r={rectOf(panel)} w={W} h={H} live={(s) => setLive(s ? { id: panel, strokes: s } : null)} label={`Drawing in panel ${page.panels.find((x) => x.id === panel)?.n ?? ''} of ${name.toLowerCase()}`} />}
      </div>
    </div>
  );
}

/** What the pen draws on: a clear sheet exactly over the panel. The line being drawn is on it; a finished one goes into the picture below. */
function Surface({ id, r, w, h, live, label }: { id: string; r: Rect; w: number; h: number; live: (s: readonly Stroke[] | null) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now_ = useRef<{ id: number; stroke: Stroke | null; erasing: boolean; strokes: Stroke[]; changed: boolean } | null>(null);
  const fit = useCallback(() => {
    const c = ref.current!, dpr = Math.min(3, window.devicePixelRatio || 1), b = c.getBoundingClientRect();
    c.width = Math.max(1, Math.round(b.width * dpr)); c.height = Math.max(1, Math.round(b.height * dpr));
  }, []);
  useLayoutEffect(() => { fit(); const o = new ResizeObserver(fit); o.observe(ref.current!); return () => o.disconnect(); }, [fit]);
  const at = (e: { clientX: number; clientY: number }): [number, number] => { const b = ref.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * r.w, ((e.clientY - b.top) / b.height) * r.h]; };
  const wipe = () => { const c = ref.current!, x = c.getContext('2d')!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); };
  const paint = (s: Stroke) => {
    wipe();
    const c = ref.current!, x = c.getContext('2d')!;
    x.scale(c.width / r.w, c.height / r.h);
    x.fillStyle = s.color === 'ink' ? getComputedStyle(c).getPropertyValue('--cp-ink').trim() || '#1E1B18' : s.color;
    x.fill(new Path2D(outline(s)));
  };
  const rub = (x: number, y: number) => {
    const l = now_.current!, next = eraseAt(l.strokes, x, y, 9);
    if (next !== l.strokes) { l.strokes = next; l.changed = true; live(next); }
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    sawPointer(e.pointerType);
    if (!mayDraw(e.pointerType, penSeen()) || now_.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { color, size, rubber } = planner.getState(), erasing = rubber || isEraser(e.nativeEvent), [x, y] = at(e);
    now_.current = { id: e.pointerId, erasing, strokes: drawingFor(id, r).strokes, changed: false, stroke: erasing ? null : { color, size, pts: [x, y, pressureOf(e.nativeEvent)] } };
    if (erasing) rub(x, y); else paint(now_.current.stroke!);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = now_.current;
    if (!l || l.id !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of all.length ? all : [e.nativeEvent]) {
      const [x, y] = at(ev);
      if (!l.erasing && isEraser(ev)) { l.erasing = true; l.stroke = null; wipe(); }
      if (l.erasing) rub(x, y); else l.stroke!.pts.push(x, y, pressureOf(ev));
    }
    if (l.stroke) paint(l.stroke);
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = now_.current;
    if (!l || l.id !== e.pointerId) return;
    now_.current = null;
    if (e.type !== 'pointercancel') {
      if (l.stroke) saveDrawing(id, { w: r.w, h: r.h, strokes: [...l.strokes, finish(l.stroke)] });
      else if (l.changed) saveDrawing(id, { w: r.w, h: r.h, strokes: l.strokes });
    }
    live(null); wipe();
  };
  return <canvas ref={ref} className="cp-draw" style={pct(r, w, h)} aria-label={label} data-testid="planner-draw" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />;
}
