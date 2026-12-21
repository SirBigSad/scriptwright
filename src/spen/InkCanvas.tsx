// The drawing surface for the S Pen, a finger or a mouse. Pressure and tilt shape the line; once a
// pen has touched it, a resting palm or finger leaves no mark; the pen's eraser end rubs out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { INK_COLORS, INK_SIZES, eraseAt, isEraser, mayDraw, outline, pressureOf } from './ink';
import type { Stroke } from './ink';

// A pen seen once stays seen while the app is open, on every canvas.
let penSeen = false;

export function inkColor(el: Element | null): string {
  return (el && getComputedStyle(el).getPropertyValue('--ink').trim()) || '#1E1B18';
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], ink: string): void {
  for (const s of strokes) {
    ctx.fillStyle = s.color === 'ink' ? ink : s.color;
    ctx.fill(new Path2D(outline(s)));
  }
}

interface Props { w: number; h: number; strokes: Stroke[]; onChange: (next: Stroke[]) => void; label: string }

export function InkCanvas({ w, h, strokes, onChange, label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState<string>('ink');
  const [size, setSize] = useState<number>(INK_SIZES[1].value);
  const [rubber, setRubber] = useState(false);
  const [pen, setPen] = useState(penSeen);
  const undone = useRef<Stroke[][]>([]);
  const live = useRef<{ id: number; stroke: Stroke | null; erasing: boolean; base: Stroke[] } | null>(null);
  const latest = useRef(strokes);
  useEffect(() => { latest.current = strokes; });

  const paint = useCallback((list: readonly Stroke[], extra?: Stroke | null) => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.scale(c.width / w, c.height / h);
    const ink = inkColor(c);
    drawStrokes(ctx, list, ink);
    if (extra) drawStrokes(ctx, [extra], ink);
  }, [w, h]);

  // The canvas has as many real pixels as the screen shows, so lines stay sharp.
  useEffect(() => {
    const c = ref.current!;
    const fit = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(c.clientWidth * dpr)), ch = Math.max(1, Math.round((c.clientWidth * h / w) * dpr));
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      paint(latest.current, live.current?.stroke);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, [w, h, paint]);
  useEffect(() => { paint(strokes, live.current?.stroke); }, [strokes, paint]);

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
  };
  const change = (next: Stroke[]) => { latest.current = next; onChange(next); };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'pen' && !penSeen) { penSeen = true; setPen(true); }
    if (!mayDraw(e.pointerType, penSeen) || live.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const erasing = rubber || isEraser(e.nativeEvent);
    const [x, y] = at(e);
    undone.current = [];
    live.current = { id: e.pointerId, erasing, base: latest.current, stroke: erasing ? null : { color, size, pts: [x, y, pressureOf(e.nativeEvent)] } };
    if (erasing) { const next = eraseAt(latest.current, x, y, 10); if (next !== latest.current) change(next); }
    else paint(latest.current, live.current.stroke);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    // The pen reports faster than the screen draws: take every point it gave.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = at(ev);
      // The pen's button pressed in the middle of a line: the line so far is dropped and the pen rubs out from here.
      if (!l.erasing && isEraser(ev)) { l.erasing = true; l.stroke = null; paint(latest.current); }
      if (l.erasing) { const next = eraseAt(latest.current, x, y, 10); if (next !== latest.current) change(next); }
      else l.stroke!.pts.push(x, y, pressureOf(ev));
    }
    if (!l.erasing) paint(latest.current, l.stroke);
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    live.current = null;
    if (l.stroke && e.type !== 'pointercancel') change([...latest.current, l.stroke]);
    else paint(latest.current);
  };

  const undo = () => { if (!strokes.length) return; undone.current.push(strokes); change(strokes.slice(0, -1)); };
  const clear = () => { if (strokes.length) { undone.current.push(strokes); change([]); } };

  return (
    <div className="ink">
      <canvas ref={ref} className="ink-canvas" style={{ aspectRatio: `${w} / ${h}` }} aria-label={label} data-testid="ink-canvas" data-strokes={strokes.length}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        // A pen's side button is the "right button" to a browser: no menu may come up over the drawing.
        onContextMenu={(e) => e.preventDefault()} />
      <div className="ink-tools" role="toolbar" aria-label="Drawing tools">
        {INK_COLORS.map((c) => (
          <button key={c.value} className={`dot sm${!rubber && color === c.value ? ' on' : ''}`} style={{ background: c.value === 'ink' ? 'var(--ink)' : c.value }} aria-label={c.name} aria-pressed={!rubber && color === c.value}
            onClick={() => { setColor(c.value); setRubber(false); }} />
        ))}
        <span className="sep" />
        {INK_SIZES.map((s) => (
          <button key={s.value} className={`icon-btn${size === s.value ? ' on' : ''}`} aria-label={`${s.name} line`} aria-pressed={size === s.value} onClick={() => { setSize(s.value); setRubber(false); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r={1.5 + s.value * 0.75} fill="currentColor" /></svg>
          </button>
        ))}
        <span className="sep" />
        <button className={`btn sm${rubber ? ' on' : ''}`} aria-pressed={rubber} onClick={() => setRubber(!rubber)} data-act="ink-eraser">Eraser</button>
        <button className="btn sm" disabled={!strokes.length} onClick={undo} data-act="ink-undo">Undo</button>
        <button className="btn sm" disabled={!strokes.length} onClick={clear} data-act="ink-clear">Clear</button>
      </div>
      <p className="hint">{pen ? 'S Pen found: only the pen draws now, so your hand can rest on the screen. Turn the pen round, or hold its button, to rub out.' : 'Draw with the S Pen, a finger or the mouse. A pen draws thicker the harder you press.'}</p>
    </div>
  );
}

/** A sketch shown small, as a picture. */
export function InkThumb({ strokes, w, h, className }: { strokes: readonly Stroke[]; w: number; h: number; className?: string }) {
  return (
    <svg className={`ink-thumb ${className ?? ''}`} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {strokes.map((s, i) => <path key={i} d={outline(s)} fill={s.color === 'ink' ? 'var(--ink)' : s.color} />)}
    </svg>
  );
}
