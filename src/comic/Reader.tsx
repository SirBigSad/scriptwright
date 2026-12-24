// The rough book as a reader meets it. One camera looks at an open book: at both pages where there is
// room, at one of them on a phone, or at one panel after another. Going from a page to the one facing
// it moves the camera; going on from there turns the leaf, about the fold, with the right page on its
// back. A book that is one long scroll is scrolled. While something moves nothing is drawn again: only
// the camera's place and the leaf's angle are set, frame by frame.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { IconClose } from '../ui/icons';
import { closeSheet } from '../ui/actions';
import { useApp } from '../ui/state';
import { pageName } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { PAGE_H, PAGE_W, inOrder, openings, wayOf } from '../model/planner';
import type { ComicPlan, Opening, Rect } from '../model/planner';
import type { Sketch } from '../spen/ink';
import { goTo } from './acts';
import { useArt } from './art';
import { useBook, useDrawings } from './book';
import { laidPage } from './laid';
import type { Laid } from './laid';
import { PagePicture } from './Picture';
import { onward } from './say';
import { usePlanner } from './store';
import './reader.css';

/** Where the camera stops: an opening of the book, what is read there, and the part of it that is looked at. */
export interface Stop { o: number; page: ComicPage; panel: string | null; r: Rect }
/** All the places a reader stops at, in the order of reading. */
export function stopsOf(open: readonly Opening<ComicPage>[], way: 'ltr' | 'rtl', two: boolean, panels: boolean, laid: (p: ComicPage) => Laid): Stop[] {
  return open.flatMap((o, i) => {
    const list = inOrder(o, way), whole = { x: 0, y: 0, w: 2 * PAGE_W, h: PAGE_H };
    // A page with nothing facing it (the first, or the last) stands in the middle by itself.
    if (!panels && two && (list.length > 1 || o.spread)) return [{ o: i, page: list[0], panel: null, r: whole }];
    return list.flatMap((p): Stop[] => {
      const x = p === o.right ? PAGE_W : 0, all = laid(p).plan.panels, r = o.spread ? whole : { x, y: 0, w: PAGE_W, h: PAGE_H };
      if (!panels || !all.length) return [{ o: i, page: p, panel: null, r }];
      return p.panels.flatMap((q) => { const at = all.find((y) => y.id === q.id); return at ? [{ o: i, page: p, panel: at.id, r: { ...at.r, x: at.r.x + x } }] : []; });
    });
  });
}
const cache = new WeakMap<ComicPage, { comic: ComicPlan | undefined; laid: Laid }>();
function laidOnce(p: ComicPage, comic: ComicPlan | undefined): Laid {
  let got = cache.get(p);
  if (!got || got.comic !== comic) { got = { comic, laid: laidPage(p, comic) }; cache.set(p, got); }
  return got.laid;
}

interface Look { comic: ComicPlan | undefined; sketches: Record<string, Sketch>; words: boolean; art: boolean }
const Leaf = memo(function Leaf({ page, comic, sketches, words, art }: { page: ComicPage } & Look) {
  const laid = laidOnce(page, comic), pic = useArt(comic?.pages[page.id]?.art, art ? 'full' : 'off');
  return (
    <>
      <PagePicture laid={laid} comic={comic} sketches={sketches} words={words} numbers={false} art={pic} />
      {!laid.plan.panels.length && !pic && <span className="rd-none">{page.omitted ? `${pageName(page)} is left out` : `${pageName(page)} has no panels yet`}</span>}
    </>
  );
});
/** One side of an opening: a page, or that half of a spread. */
function Side({ o, side, look }: { o: Opening<ComicPage>; side: 'left' | 'right'; look: Look }) {
  const p = o.spread ?? o[side];
  if (!p) return null;
  return <div className={`rd-paper ${side}${o.spread ? ' spread' : ''}`} data-read={p.id}><div><Leaf page={p} {...look} /></div></div>;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Reader({ from }: { from: string | null }) {
  const { pages, comic, sketches, page } = useBook(), way = wayOf(comic), title = useApp((s) => s.script?.titlePage.title || s.script?.title || '');
  const [panels, setPanels] = useState(false), [words, setWords] = useState(true), [bars, setBars] = useState(true), [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight }), [told, setTold] = useState(false);
  const art = usePlanner((s) => s.art), hasArt = pages.some((p) => comic?.pages[p.id]?.art);
  const here = useRef<{ page: string; panel: string | null }>({ page: from && pages.some((p) => p.id === from) ? from : page?.id ?? '', panel: null }), [began] = useState(here.current.page);
  const [shown, setShown] = useState(here.current.page), [inPanel, setInPanel] = useState<string | null>(null), box = useRef<HTMLDivElement>(null);
  const look = useMemo<Look>(() => ({ comic, sketches, words, art }), [comic, sketches, words, art]);

  useEffect(() => {
    const el = box.current!, watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })), before = document.activeElement as HTMLElement | null;
    watch.observe(el); el.focus({ preventScroll: true });
    return () => {
      watch.disconnect();
      // The planner and the script open where the reading stopped.
      const { page: at, panel } = here.current;
      if (at && at !== began) goTo(panel ?? at);
      if (before?.isConnected && !before.isContentEditable) before.focus({ preventScroll: true });
    };
  }, [began]);
  const at = useCallback((p: string, panel: string | null) => { here.current = { page: p, panel }; setShown(p); setInPanel(panel); }, []);
  const api = useRef<{ step: (d: 1 | -1) => void; jump: (page: string, end?: boolean) => void }>({ step: () => {}, jump: () => {} });
  const flow = way === 'down' && !panels, on = onward(way), k = Math.max(0, pages.findIndex((p) => p.id === shown)), now = pages[k] as ComicPage | undefined;

  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const range = (e.target as HTMLElement).tagName === 'INPUT', button = (e.target as HTMLElement).tagName === 'BUTTON';
    const act: Record<string, (() => void) | undefined> = {
      Escape: closeSheet, p: () => setPanels(!panels), w: () => setWords(!words), a: hasArt ? () => usePlanner.setState({ art: !art }) : undefined,
      ...(range ? {} : { Home: () => api.current.jump(pages[0].id), End: () => api.current.jump(pages[pages.length - 1].id, true) }),
      ...(range || flow ? {} : { ArrowRight: () => api.current.step(on), ArrowLeft: () => api.current.step(on === 1 ? -1 : 1), ArrowDown: () => api.current.step(1), ArrowUp: () => api.current.step(-1), PageDown: () => api.current.step(1), PageUp: () => api.current.step(-1), ...(button ? {} : { ' ': () => api.current.step(e.shiftKey ? -1 : 1) }) }),
    };
    const go = act[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (go) { e.preventDefault(); e.stopPropagation(); go(); }
  };
  // Two pages side by side are read as one opening.
  const next = pages[k + 1] as ComicPage | undefined, pair = way !== 'down' && !panels && size.w >= size.h * 1.05 && now && next && !now.spread && !next.spread && now.n % 2 === 0 ? next : null;
  const total = pages.length ? pages[pages.length - 1].n + (pages[pages.length - 1].spread && way !== 'down' ? 1 : 0) : 0;
  const props = { pages, look, size, bars, start: here, at, api, tap: () => setBars((b) => !b), told: () => setTold(true) };
  return (
    <div className={`rd${bars ? '' : ' bare'}`} ref={box} role="dialog" aria-modal="true" aria-label={`Reading ${title}`} tabIndex={-1} onKeyDown={key} data-testid="reader" data-way={way} data-page={shown}>
      {!pages.length ? <p className="rd-empty">There is no page to read yet.</p> : flow ? <Flow {...props} /> : <Book key={way} {...props} way={way} panels={panels} />}
      <header className="rd-top" inert={!bars}>
        <button className="rd-btn" onClick={closeSheet} aria-label="Close the book" data-act="read-close"><IconClose /></button>
        <div><b>{title}</b><span data-testid="read-where" role="status">{now ? `${pair ? `Pages ${now.n} and ${pair.n}` : pageName(now)} of ${total}` : ''}{panels && inPanel && now ? `, panel ${now.panels.find((x) => x.id === inPanel)?.n ?? ''}` : ''}</span></div>
      </header>
      {pages.length > 0 && (
        <footer className="rd-foot" inert={!bars} onClick={(e) => { if (e.detail > 0) box.current?.focus({ preventScroll: true }); }}>
          <div className="rd-line">
            <button className="rd-btn" onClick={() => api.current.step(on === 1 ? -1 : 1)} aria-label={on === 1 ? 'Back' : 'On'} data-act={on === 1 ? 'read-back' : 'read-on'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg></button>
            <input type="range" min={0} max={pages.length - 1} value={k} dir={way === 'rtl' ? 'rtl' : 'ltr'} onChange={(e) => api.current.jump(pages[+e.target.value].id)} aria-label="Go to a page" aria-valuetext={now ? pageName(now) : ''} data-testid="read-slider" />
            <button className="rd-btn" onClick={() => api.current.step(on)} aria-label={on === 1 ? 'On' : 'Back'} data-act={on === 1 ? 'read-on' : 'read-back'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" /></svg></button>
          </div>
          <div className="rd-ways">
            <div className="rd-seg" role="group" aria-label="How to read"><button aria-pressed={!panels} onClick={() => setPanels(false)} data-act="read-pages">{way === 'down' ? 'Scroll' : 'Pages'}</button><button aria-pressed={panels} onClick={() => setPanels(true)} data-act="read-panels">Panel by panel</button></div>
            <button className="rd-flag" aria-pressed={words} onClick={() => setWords(!words)} data-act="read-words">Words</button>
            {hasArt && <div className="rd-seg" role="group" aria-label="What is shown"><button aria-pressed={!art} onClick={() => usePlanner.setState({ art: false })} data-act="read-rough">Rough</button><button aria-pressed={art} onClick={() => usePlanner.setState({ art: true })} data-act="read-art">Picture</button></div>}
          </div>
          {!told && <p className="rd-hint">{flow ? 'Scroll to read. A tap hides all this.' : `A tap ${way === 'rtl' ? 'on the left' : 'on the right'} goes on, and so does a swipe. A tap in the middle hides all this.`}</p>}
        </footer>
      )}
    </div>
  );
}

interface Inner {
  pages: ComicPage[]; look: Look; size: { w: number; h: number }; bars: boolean;
  start: React.RefObject<{ page: string; panel: string | null }>; at: (page: string, panel: string | null) => void;
  api: React.RefObject<{ step: (d: 1 | -1) => void; jump: (page: string, end?: boolean) => void }>; tap: () => void; told: () => void;
}
interface Move { to: number; dir: 1 | -1; p: number }

function Book({ pages, look, size, bars, start, at, api, tap, told, way, panels }: Inner & { way: 'ltr' | 'rtl' | 'down'; panels: boolean }) {
  const { comic } = look, scroll = way === 'down', side = scroll ? 'ltr' : way, two = size.w >= size.h * 1.05;
  const laid = useCallback((p: ComicPage) => laidOnce(p, comic), [comic]);
  // In a scroll each stretch is by itself, as tall as it is; there is no leaf to turn.
  const open = useMemo<Opening<ComicPage>[]>(() => (scroll ? pages.map((p) => ({ one: p })) : openings(pages, side)), [pages, scroll, side]);
  const stops = useMemo<Stop[]>(() => (scroll ? pages.flatMap((p, o): Stop[] => { const { plan } = laid(p); return plan.panels.length ? p.panels.flatMap((q) => { const r = plan.panels.find((x) => x.id === q.id)?.r; return r ? [{ o, page: p, panel: q.id, r }] : []; }) : [{ o, page: p, panel: null, r: { x: 0, y: 0, w: plan.w, h: plan.h } }]; }) : stopsOf(open, side, two, panels, laid)), [pages, open, scroll, side, two, panels, laid]);
  const find = useCallback((page: string, panel: string | null, end = false) => {
    const o = open.findIndex((x) => [x.one, x.spread, x.left, x.right].some((p) => p?.id === page)), mine = stops.map((s, i) => [s, i] as const).filter(([s]) => (two && !panels ? s.o === o : s.page.id === page));
    return Math.max(0, mine.find(([s]) => panel && s.panel === panel)?.[1] ?? (end ? mine[mine.length - 1] : mine[0])?.[1] ?? 0);
  }, [stops, open, two, panels]);
  const [cur, setCur] = useState(() => find(start.current.page, start.current.panel)), [move, setMove] = useState<Move | null>(null);
  // Another set of stops (a turned phone, panel by panel): the same page and panel in it.
  const [was, setWas] = useState(stops);
  if (was !== stops) { setWas(stops); setMove(null); setCur(find(start.current.page, start.current.panel)); }
  const i = Math.min(cur, stops.length - 1), a = stops[i], b = move ? stops[move.to] : a, turns = a.o !== b.o;
  const cam = useRef<HTMLDivElement>(null), leaf = useRef<HTMLDivElement>(null), dim = useRef<HTMLDivElement>(null), after = useRef<HTMLDivElement>(null), frame = useRef(0), live = useRef({ i, move });
  useLayoutEffect(() => { live.current = { i, move }; });
  const flip = move ? (way === 'rtl' ? -move.dir : move.dir) : 1;

  /** Sets the camera and the leaf for a moment between two stops. */
  const place = useCallback((p: number, s: Stop, t: Stop) => {
    const top = bars ? 58 : 8, foot = bars ? (size.h > size.w ? 132 : 108) : 8, room = { w: size.w, h: Math.max(120, size.h - top - foot) }, q = ease(p);
    const fit = (x: Stop) => { const m = x.panel ? 14 : size.w > 700 ? 16 : 0, z = Math.min((room.w - 2 * m) / x.r.w, (room.h - (x.panel ? 2 * m : 0)) / x.r.h, 2.2); return { z, x: x.r.x + x.r.w / 2, y: x.r.y + x.r.h / 2 }; };
    const u = fit(s), v = fit(t), mix = (m: number, n: number) => m + (n - m) * q, slide = scroll && s.o !== t.o, z = slide ? u.z : mix(u.z, v.z), x = slide ? u.x : mix(u.x, v.x), y = slide ? u.y : mix(u.y, v.y);
    const to = (el: HTMLDivElement | null, zz: number, xx: number, yy: number, down = 0) => { if (el) el.style.transform = `translate(${size.w / 2 - xx * zz}px, ${top + room.h / 2 - yy * zz + down}px) scale(${zz})`; };
    const d = t.o >= s.o ? 1 : -1;
    to(cam.current, z, x, y, slide ? -d * q * size.h : 0);
    if (slide) to(after.current, v.z, v.x, v.y, d * (1 - q) * size.h);
    if (leaf.current) { leaf.current.style.transform = `rotateY(${(-flip * 180 * q).toFixed(2)}deg)`; leaf.current.style.setProperty('--shade', Math.sin(Math.PI * q).toFixed(3)); }
    if (dim.current) {
      const r = { x: mix(s.r.x, t.r.x), y: mix(s.r.y, t.r.y), w: mix(s.r.w, t.r.w), h: mix(s.r.h, t.r.h) }, o = slide ? 1 : s.panel ? (t.panel ? (s.o !== t.o ? 1 - Math.sin(Math.PI * q) : 1) : 1 - q) : t.panel ? q : 0;
      Object.assign(dim.current.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, opacity: String(o) });
    }
  }, [size, bars, scroll, flip]);
  useLayoutEffect(() => { place(move?.p ?? 0, a, b); }, [place, a, b, move]);
  useEffect(() => { at(a.page.id, a.panel); }, [a, at]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const settle = useCallback((m: Move, from: number, to: 0 | 1) => {
    cancelAnimationFrame(frame.current);
    const s = stops[live.current.i], t = stops[m.to], far = s.o !== t.o ? 560 : 340, time = Math.max(120, far * Math.abs(to - from)), t0 = performance.now();
    const done = () => { if (to) setCur(m.to); setMove(null); };
    if (still()) { done(); return; }
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / time);
      place(from + (to - from) * k, s, t);
      if (k < 1) frame.current = requestAnimationFrame(step); else done();
    };
    frame.current = requestAnimationFrame(step);
  }, [stops, place]);
  // A move that a key or a tap began runs by itself once its pages are drawn.
  const auto = useRef<Move | null>(null);
  useEffect(() => { if (move && auto.current === move) { auto.current = null; settle(move, 0, 1); } }, [move, settle]);
  const begin = useCallback((d: 1 | -1, byHand: boolean): Move | null => {
    let { i: n } = live.current;
    const { move: m } = live.current;
    // Pressed again while a leaf is turning: that one is down at once.
    if (m) { cancelAnimationFrame(frame.current); if (byHand) return null; n = m.to; setCur(n); live.current = { i: n, move: null }; }
    if (n + d < 0 || n + d >= stops.length) { setMove(null); return null; }
    const next: Move = { to: n + d, dir: d, p: 0 };
    if (!byHand) auto.current = next;
    live.current = { i: n, move: next };
    setMove(next); told();
    return next;
  }, [stops, told]);
  useEffect(() => {
    api.current = { step: (d) => { begin(d, false); }, jump: (page, end) => { cancelAnimationFrame(frame.current); setMove(null); setCur(find(page, null, end)); } };
  }, [api, begin, find]);

  // A finger or the mouse takes hold of the page; how far it has gone is how far the leaf has turned.
  const hold = useRef<{ x: number; y: number; t: number; m: Move | null; p: number; off: boolean } | null>(null);
  const down = (e: React.PointerEvent) => { if (e.button || !e.isPrimary) return; hold.current = { x: e.clientX, y: e.clientY, t: performance.now(), m: null, p: 0, off: !!live.current.move }; e.currentTarget.setPointerCapture(e.pointerId); };
  const drag = (e: React.PointerEvent) => {
    const h = hold.current;
    if (!h || h.off) return;
    const dx = scroll ? e.clientY - h.y : e.clientX - h.x, dy = scroll ? e.clientX - h.x : e.clientY - h.y;
    if (!h.m) {
      if (Math.hypot(dx, dy) < 9) return;
      if (Math.abs(dy) > Math.abs(dx)) { h.off = true; return; }
      const back = dx > 0 ? -1 : 1;
      h.m = begin((way === 'rtl' ? -back : back) as 1 | -1, true);
      if (!h.m) { h.off = true; return; }
    }
    const back = way === 'rtl' ? -h.m.dir : h.m.dir;
    h.p = Math.max(0, Math.min(1, (-dx * back) / (scroll ? size.h * 0.7 : Math.min(size.w, 900) * 0.8)));
    place(h.p, stops[live.current.i], stops[h.m.to]);
  };
  const up = (e: React.PointerEvent) => {
    const h = hold.current;
    hold.current = null;
    if (!h) return;
    if (h.m) { const quick = h.p / Math.max(1, performance.now() - h.t) > 0.0007 && h.p > 0.05; settle(h.m, h.p, e.type !== 'pointercancel' && (h.p > 0.32 || quick) ? 1 : 0); return; }
    if (e.type === 'pointercancel' || h.off || Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9) return;
    const x = e.clientX / size.w, d = x > 0.68 ? 1 : x < 0.32 ? -1 : 0;
    if (d) api.current.step((way === 'rtl' ? -d : d) as 1 | -1); else tap();
  };

  // What is near is fetched before it is looked at.
  const near = open.slice(Math.max(0, a.o - 1), a.o + 3).flatMap((o) => inOrder(o, side));
  useDrawings(near, comic);
  const A = open[a.o], B = open[b.o];
  return (
    <div className="rd-stage" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} data-testid="read-stage" data-two={two} data-panels={panels} data-stop={i} data-stops={stops.length} data-turning={move ? (turns ? 'leaf' : 'over') : undefined}>
      {scroll ? <>
        <div className="rd-cam" ref={cam}><div className="rd-strip"><Leaf page={A.one!} {...look} /></div>{a.panel && <div className="rd-dim" ref={dim} />}</div>
        {turns && <div className="rd-cam" ref={after}><div className="rd-strip"><Leaf page={B.one!} {...look} /></div></div>}
      </> : (
        <div className={`rd-cam${move ? ' moving' : ''}`} ref={cam}>
          <div className="rd-book">
            {turns ? <>
              <Side o={flip === 1 ? A : B} side="left" look={look} />
              <Side o={flip === 1 ? B : A} side="right" look={look} />
              <div className={`rd-leaf ${flip === 1 ? 'right' : 'left'}`} ref={leaf}>
                <div className="front"><Side o={A} side={flip === 1 ? 'right' : 'left'} look={look} /></div>
                <div className="back"><Side o={B} side={flip === 1 ? 'left' : 'right'} look={look} /></div>
              </div>
            </> : <><Side o={A} side="left" look={look} /><Side o={A} side="right" look={look} /></>}
          </div>
          {(a.panel || b.panel) && <div className="rd-dim" ref={dim} />}
        </div>
      )}
      <Warm pages={near} look={look} />
    </div>
  );
}
/** Brings the pictures of the next pages into memory. */
function Warm({ pages, look }: { pages: ComicPage[]; look: Look }) { return <>{look.art && pages.map((p) => <WarmOne key={p.id} page={p} comic={look.comic} />)}</>; }
function WarmOne({ page, comic }: { page: ComicPage; comic: ComicPlan | undefined }) { useArt(comic?.pages[page.id]?.art, 'full'); return null; }

/** One long scroll. Only what is near the screen is drawn. */
function Flow({ pages, look, bars, start, at, api, tap, told }: Inner) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState<ReadonlySet<string>>(new Set([start.current.page]));
  const into = useCallback((id: string, end = false) => { const el = box.current?.querySelector<HTMLElement>(`[data-read="${CSS.escape(id)}"]`); if (el) box.current!.scrollTop = end ? box.current!.scrollHeight : el.offsetTop - 64; }, []);
  useLayoutEffect(() => { into(start.current.page); box.current?.focus({ preventScroll: true }); }, [into, start]);
  useEffect(() => {
    const el = box.current!, sees = new IntersectionObserver((list) => setNear((s) => { const n = new Set(s); for (const x of list) { const id = (x.target as HTMLElement).dataset.read!; if (x.isIntersecting) n.add(id); else n.delete(id); } return n; }), { root: el, rootMargin: '120% 0px' });
    for (const x of el.querySelectorAll('[data-read]')) sees.observe(x);
    api.current = { step: (d) => el.scrollBy({ top: d * el.clientHeight * 0.8, behavior: still() ? 'auto' : 'smooth' }), jump: into };
    return () => sees.disconnect();
  }, [api, into, pages]);
  useDrawings(pages.filter((p) => near.has(p.id)), look.comic);
  const onScroll = () => {
    const el = box.current!, mid = el.scrollTop + el.clientHeight * 0.4;
    let id = pages[0].id;
    for (const x of el.querySelectorAll<HTMLElement>('[data-read]')) if (x.offsetTop <= mid) id = x.dataset.read!; else break;
    if (id !== start.current.page) { at(id, null); told(); }
  };
  return (
    <div className={`rd-flow${bars ? '' : ' bare'}`} ref={box} tabIndex={0} onScroll={onScroll} onClick={tap} aria-label="The book, one long scroll" data-testid="read-flow">
      {pages.map((p) => { const { plan } = laidOnce(p, look.comic); return <div key={p.id} className="rd-stretch" data-read={p.id} style={{ aspectRatio: `${plan.w} / ${plan.h}` }}>{near.has(p.id) && <Leaf page={p} {...look} />}</div>; })}
    </div>
  );
}
