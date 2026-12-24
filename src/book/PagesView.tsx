// The pages of a book on the screen: facing pages as in the open book, or the typed manuscript. They
// are drawn from the same places the PDF is made from (pages.ts), a few at a time, however long it is.
// Tap a line to go and write there.
import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TRIMS } from '../model/book';
import type { Script } from '../model/ast';
import { goToBlock, openSheet, setView } from '../ui/actions';
import { app, useApp } from '../ui/state';
import type { PageWide } from '../ui/PageView';
import { PAGE_GAP, spreadOf } from '../wide/layout';
import { faceFor, known, layOut } from './laid';
import type { Letterface } from './laid';
import type { Ink, Pages, Sheet } from './pages';
import { useNovel } from './store';
import type { Way } from './store';
import './book.css';

const LINE_UP = 60;
/** One line of letters. The strut before them ends where the letters stand, so every face stands on its line exactly. */
const Line = ({ i }: { i: Ink }) => (
  <div className="bk-ln" data-id={i.id} style={{ left: i.x, top: i.y - LINE_UP, fontSize: i.size, ...(i.gap ? { wordSpacing: i.gap } : {}), ...(i.track ? { letterSpacing: i.track } : {}) }}>
    {i.pieces.map((p, k) => (p.look === 'r' && !p.u ? p.t : <span key={k} className={`l-${p.look}${p.u ? ' u' : ''}`}>{p.t}</span>))}
  </div>
);
const IS: Record<Sheet['is'], string> = { text: '', opening: ', a chapter begins', part: ', a part begins', front: ', before the story', blank: ', an empty page' };
/** One page, in points: whoever shows it gives the size. */
export const PagePicture = memo(function PagePicture({ s, w, h, face, scale }: { s: Sheet; w: number; h: number; face: Letterface; scale: number }) {
  return (
    <div className={`bk-page is-${s.is}`} style={{ width: w * scale, height: h * scale }} data-no={s.no} role="group" aria-label={`${s.no ? `Page ${s.no}` : 'A page with no number'}${IS[s.is]}`}>
      <div className={`bk-in f-${face}`} style={{ width: w, height: h, transform: `scale(${scale})` }}>{s.ink.map((i, k) => <Line key={k} i={i} />)}</div>
    </div>
  );
});

/** The pages of the open book, laid out again a moment after it changes. What was there stays until the new ones are ready. */
export function usePages(way: Way, wait = 500): { pages: Pages | null; busy: { n: number; of: number } | null; failed: boolean } {
  const script = useApp((s) => s.script), blocks = useDeferredValue(useApp((s) => s.blocks));
  const now = useMemo<Script | null>(() => (script ? { ...script, blocks } : null), [script, blocks]);
  const ready = now ? known(now, way) : null;
  const [last, setLast] = useState<{ id: string; way: Way; pages: Pages } | null>(null), [busy, setBusy] = useState<{ n: number; of: number } | null>(null), [failed, setFailed] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (!now || known(now, way)) { setBusy(null); return; }
    const stop = new AbortController();
    const t = window.setTimeout(() => {
      setBusy({ n: 0, of: 0 });
      let told = 0;
      layOut(now, way, (n, of) => { const at = performance.now(); if (at - told > 120 && !stop.signal.aborted) { told = at; setBusy({ n, of }); } }, stop.signal).then(
        (pages) => { if (!stop.signal.aborted) { setLast({ id: now.id, way, pages }); setBusy(null); setFailed(false); } },
        (e) => { if (!stop.signal.aborted) { console.error(e); setBusy(null); setFailed(true); } });
    }, first.current ? 0 : wait);
    first.current = false;
    return () => { window.clearTimeout(t); stop.abort(); };
  }, [now, way, wait]);
  const held = last && last.id === script?.id && last.way === way ? last.pages : null;
  return { pages: ready ?? held, busy, failed };
}

/** Pages in the rows they are shown in: page one of a printed book stands alone at the right. */
function rowsOf(n: number, cols: number, facing: boolean): number[][] {
  if (cols < 2) return Array.from({ length: n }, (_, k) => [k]);
  const out: number[][] = facing ? [[-1, 0]] : [];
  for (let k = facing ? 1 : 0; k < n; k += 2) out.push([k, k + 1 < n ? k + 1 : -1]);
  return out;
}
const PT = 96 / 72;

export function BookPages({ wide }: { wide?: PageWide } = {}) {
  const way = useNovel((s) => s.way), script = useApp((s) => s.script), { pages, busy, failed } = usePages(way, wide?.near ? 900 : 400);
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [top, setTop] = useState(0);
  const [pair, setPair] = useState(false);
  const ready = !!pages;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);
  const n = pages?.sheets.length ?? 0, W = (pages?.w ?? 1) * PT, H = (pages?.h ?? 1) * PT, printed = pages?.kind === 'print', gap = printed ? 2 : PAGE_GAP;
  const { cols, scale } = useMemo(() => {
    if (!wide) { const c = pair && printed ? 2 : 1; return { cols: c, scale: Math.min(1.15, (size.w - 20 - (c - 1) * 2) / (c * W)) }; }
    // One or two of them side by side, as large as the window lets each be read whole.
    const r = spreadOf(size.w, W, wide.zoom, wide.spread, n);
    if (wide.zoom) return r;
    const tall = Math.max(0.35, (size.h - 46) / H), two = Math.min(tall, (size.w - 56) / (2 * W)), can = wide.spread === 'two' || (wide.spread === 'auto' && printed && two > 0.55 && !wide.near);
    return can ? { cols: 2 as const, scale: Math.min(1.5, two) } : { cols: 1 as const, scale: Math.min(1.5, wide.near ? (size.w - 40) / W : Math.max(Math.min(1, (size.w - 48) / W), Math.min(tall, (size.w - 48) / W))) };
  }, [wide, size, W, H, n, pair, printed]);
  const rows = useMemo(() => rowsOf(n, cols, printed), [n, cols, printed]);
  const step = H * scale + 26;
  const onFit = wide?.onFit;
  useEffect(() => { if (size.w) onFit?.(Math.round(scale * 100), cols); }, [onFit, scale, cols, size.w]);
  // The same page stays in view when the pages change size.
  const was = useRef({ step, cols });
  useLayoutEffect(() => {
    const el = box.current, old = was.current;
    was.current = { step, cols };
    if (el && (old.step !== step || old.cols !== cols)) el.scrollTop = ((el.scrollTop / old.step) * old.cols / cols) * step;
  }, [step, cols]);

  // Which page each line is on, to follow the caret and to open where it is.
  const at = useMemo(() => { const m = new Map<string, number>(); pages?.sheets.forEach((s, k) => { for (const i of s.ink) if (i.id && !m.has(i.id)) m.set(i.id, k); }); return m; }, [pages]);
  const line = useApp((s) => s.blocks[Math.min(s.caret.i, s.blocks.length - 1)]?.id ?? null), follow = wide ? wide.follow : line, met = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || !follow || !pages || !size.h || (!wide && met.current)) return;
    // A line that is not printed (a note, an empty one) is where the one before it is.
    let k = at.get(follow);
    if (k === undefined) { const { blocks } = app.getState(); for (let i = blocks.findIndex((b) => b.id === follow); i >= 0 && k === undefined; i--) k = at.get(blocks[i].id); }
    if (k === undefined) return;
    met.current = true;
    const r = rows.findIndex((x) => x.includes(k)), y = r * step;
    if (y + step * 0.6 < el.scrollTop || y > el.scrollTop + el.clientHeight - step * 0.4) el.scrollTo({ top: Math.max(0, y - 4) });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of size keeps the page in view by itself
  }, [follow, at, rows, size.h > 0]);

  const from = Math.max(0, Math.floor((top - size.h * 0.6) / step)), to = Math.min(rows.length, Math.ceil((top + size.h * 1.6) / step) + 1);
  const face = script ? faceFor(script, way) : 'garamond', trim = TRIMS[script?.book?.trim ?? '5.5x8.5'];
  const seen = rows[Math.min(rows.length - 1, Math.max(0, Math.round(top / step)))]?.filter((k) => k >= 0) ?? [], no = seen.map((k) => pages?.sheets[k]?.no).filter(Boolean);
  const onClick = (e: React.MouseEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) goToBlock(id);
  };
  return (
    <div className={`bk-view${wide ? ' pc' : ''}${wide?.near ? ' small' : ''}`} data-testid="book-pages" data-pages={n} data-way={way}>
      <header className="bk-bar">
        <div className="bk-seg" role="group" aria-label="Which pages">
          <button aria-pressed={way === 'print'} className={way === 'print' ? 'on' : ''} onClick={() => useNovel.setState({ way: 'print' })} data-act="pages-print">Printed book</button>
          <button aria-pressed={way === 'typed'} className={way === 'typed' ? 'on' : ''} onClick={() => useNovel.setState({ way: 'typed' })} data-act="pages-typed">Manuscript</button>
        </div>
        <span className="bk-about" role="status" data-testid="book-count">{pages ? <><b>{n.toLocaleString()} {n === 1 ? 'page' : 'pages'}</b><i>{no.length ? ` · ${no.length > 1 ? 'pages' : 'page'} ${no.join('–')}` : ''}{printed ? ` · ${trim.name.replace(/ /g, '\u00a0')}` : script?.paper === 'a4' ? ' · A4' : ' · US Letter'}</i>{busy && <em> · catching up…</em>}</> : failed ? '' : 'Setting the pages…'}</span>
        {!wide && printed && <button className={`bk-tool${pair ? ' on' : ''}`} aria-pressed={pair} onClick={() => setPair(!pair)} data-act="pages-pair">Side by side</button>}
        <button className="bk-tool" onClick={() => openSheet('bookout', way)} data-act="pages-setup">{wide?.near ? 'Set up' : 'Set up and save'}</button>
      </header>
      <div ref={box} className="bk-scroll scroll" onScroll={(e) => setTop(e.currentTarget.scrollTop)} onClick={onClick} tabIndex={-1}>
        {pages ? (
          <div className="bk-rows" style={{ height: rows.length * step + 70 }}>
            {rows.slice(from, to).map((r, k) => (
              <div key={from + k} className={`bk-row${printed && cols > 1 ? ' open' : ''}`} style={{ top: (from + k) * step + 14, gap }}>
                {r.map((x, j) => (x < 0 ? <div key={`e${j}`} className="bk-gone" style={{ width: W * scale, height: H * scale }} /> : <PagePicture key={x} s={pages.sheets[x]} w={pages.w} h={pages.h} face={face} scale={scale * PT} />))}
              </div>
            ))}
          </div>
        ) : failed ? <div className="empty"><p>The pages could not be set just now. Your book is as it was.</p><button className="btn" onClick={() => setView('write')}>Back to writing</button></div>
          : <div className="bk-wait" data-testid="book-wait"><p>Setting the pages…</p><progress max={busy?.of || 1} value={busy?.n ?? 0} aria-label="How far the pages are" /></div>}
      </div>
    </div>
  );
}
export default BookPages;
