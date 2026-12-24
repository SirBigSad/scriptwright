// The page planner: the whole book as small facing pages, or one page (on a PC the two that face
// each other) large enough to shape, draw in and letter. Fetched only when it is opened.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { makeBlock } from '../model/ast';
import { BALLOON, PANEL, habits, isRight, pageName, panelIds } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { PAGE_H, PAGE_W, openings, planPage, readyLayouts, sameCells } from '../model/planner';
import type { ComicPlan, Gutter } from '../model/planner';
import { useDragSort } from '../planning/useDragSort';
import { INK_COLORS, INK_SIZES } from '../spen/ink';
import type { Sketch } from '../spen/ink';
import { penSeen } from '../spen/pen';
import { addSceneAfter, apply, editor, goToBlock, moveScene, redo, undo } from '../ui/actions';
import { IconClose, IconPen, IconPlus, IconRedo, IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import type { MenuItem } from '../wide/menus';
import { addPanel, adopt, cellsNow, dropStray, goTo, laidOut, setCells, setGutter, startWith, strays } from './acts';
import { useBook, useDrawings } from './book';
import { plannerMenu } from './menu';
import { PagePicture, Strokes, layOut } from './Picture';
import { Stage } from './Stage';
import { planner, stepBack, usePlanner } from './store';
import './comic.css';

const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const LEFT = 'M15 5l-7 7 7 7', RIGHT = 'M9 5l7 7-7 7', SHAPES = 'M4 4h16v16H4zM4 11h16M11 11v9', MORE = 'M5 12h.01M12 12h.01M19 12h.01', BOOK = 'M12 6c-2-1.6-4.6-2-8-2v14c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V4c-3.4 0-6 .4-8 2zM12 6v14', ONE = 'M6 3h12v18H6zM6 11h12M12 11v10', RUB = 'M4 16 14 6l5 5-9 9H7zM9 11l5 5M7 20h13';

export interface WidePlanner { onMenu: (e: React.MouseEvent, menu: { title: string; items: MenuItem[] }) => void; onPageMenu: (e: React.MouseEvent, page: string) => void; /** The panel's words stand in the right sidebar. */ aside: boolean }

/** `wide`: the PC workspace's own menus. `small`: the second half of a split view. */
export default function Planner({ wide, small = false }: { wide?: WidePlanner; small?: boolean }) {
  const book = useBook(), { pages, page } = book;
  const { mode } = usePlanner();
  const format = useApp((s) => s.script?.format);
  if (format !== 'comic') return null;
  if (!pages.length || !page) return (
    <div className="pl pl-none"><h2>No pages yet</h2><p>A comic is written page by page. Make the first one, and plan its panels here.</p>
      <button className="btn primary" onClick={() => { const b = editor.getBlocks(); if (b.every((x) => !x.text.trim())) apply([makeBlock('scene', '')]); else goTo(addSceneAfter(null)); }} data-act="plan-first">Add the first page</button></div>
  );
  return mode === 'book' ? <Book {...book} page={page} wide={wide} small={small} /> : <Work {...book} page={page} wide={wide} small={small} />;
}

/** On a narrow desk the toolbar has no room for these three, so the menu always has them. */
const withShow = (m: ReturnType<typeof plannerMenu>): ReturnType<typeof plannerMenu> => {
  const { words, numbers, facing } = planner.getState();
  return { ...m, items: [...m.items, { kind: 'line' }, { kind: 'item', label: 'Show the words', on: words, run: () => planner.setState({ words: !words, spot: null }) }, { kind: 'item', label: 'Show the numbers', on: numbers, run: () => planner.setState({ numbers: !numbers }) }, { kind: 'item', label: 'Facing pages side by side', on: facing, run: () => planner.setState({ facing: !facing }) }] };
};
type BookProps = Omit<ReturnType<typeof useBook>, 'page'> & { page: ComicPage; wide?: WidePlanner; small: boolean };

function Modes() {
  const { mode } = usePlanner();
  return (
    <div className="seg pl-modes" role="group" aria-label="How much to see">
      <button className={mode === 'book' ? 'on' : ''} aria-pressed={mode === 'book'} onClick={() => planner.setState({ mode: 'book', draw: false, shapes: false, spot: null })} data-act="plan-book"><Ico d={BOOK} /><span>Book</span></button>
      <button className={mode === 'page' ? 'on' : ''} aria-pressed={mode === 'page'} onClick={() => planner.setState({ mode: 'page' })} data-act="plan-page"><Ico d={ONE} /><span>Page</span></button>
    </div>
  );
}

// ---------- the whole book ----------
/** A page's picture, small. Drawn only while it is near the screen, so a long book opens at once. */
// One watcher for every small picture: a list can hold hundreds.
const watched = new WeakMap<Element, (near: boolean) => void>();
let watcher: IntersectionObserver | null = null;
function watch(el: Element, tell: (near: boolean) => void): () => void {
  watcher ??= new IntersectionObserver((es) => { for (const e of es) watched.get(e.target)?.(e.isIntersecting); }, { rootMargin: '400px' });
  watched.set(el, tell); watcher.observe(el);
  return () => { watched.delete(el); watcher!.unobserve(el); };
}
export function Thumb({ page, comic, sketches, still = false }: { page: ComicPage; comic: ComicPlan | undefined; sketches: Record<string, Sketch>; /** Draws at once: it is already known to be in view. */ still?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null), [near, setNear] = useState(still);
  useEffect(() => {
    if (still) return;
    return watch(ref.current!, setNear);
  }, [still]);
  useDrawings([near ? page : undefined], comic);
  return <span className="pl-thumb" ref={ref} style={{ aspectRatio: `${page.spread ? 2 * PAGE_W : PAGE_W} / ${PAGE_H}` }}>{near && <Small page={page} comic={comic} sketches={sketches} />}</span>;
}
function Small({ page, comic, sketches }: { page: ComicPage; comic: ComicPlan | undefined; sketches: Record<string, Sketch> }) {
  // The pages are read afresh after every change; one that says the same keeps its picture.
  const key = JSON.stringify(page);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const laid = useMemo(() => layOut(page, planPage(panelIds(page), comic, page.id, page.spread), comic), [key, comic]);
  return <PagePicture laid={laid} comic={comic} sketches={sketches} thumb numbers={false} />;
}

function Book({ pages, page, comic, sketches, wide, small }: BookProps) {
  const zoom = usePlanner((s) => s.zoom), canUndo = useApp((s) => s.canUndo);
  const order = useMemo(() => pages.map((p) => p.id), [pages]);
  const drag = useDragSort(order, moveScene, !!wide);
  const open = useMemo(() => openings(pages), [pages]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('.pl-cell.on')?.scrollIntoView({ block: 'nearest' }); }, [page.id]);
  const cell = (p: ComicPage) => {
    const n = panelIds(p).length, over = habits(p).length > 0;
    return (
      <div key={p.id} className={`pl-cell${p.spread ? ' spread' : ''}${p.id === page.id ? ' on' : ''}${p.omitted ? ' omitted' : ''}${drag.cls(p.id)}`} data-card-id={p.id} onContextMenu={(e) => wide?.onPageMenu(e, p.id)}>
        <button className="pl-open" onClick={() => { goTo(p.id); if (!small) planner.setState({ mode: 'page' }); }} aria-label={`${pageName(p)}, ${n} ${n === 1 ? 'panel' : 'panels'}${p.omitted ? ', omitted' : ''}${p.id === page.id ? ', where you are' : ''}`} aria-current={p.id === page.id ? 'true' : undefined} data-thumb={p.id}
          onKeyDown={(e) => {
            const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!d || e.altKey || e.ctrlKey) return;
            e.preventDefault();
            const all = [...box.current!.querySelectorAll<HTMLElement>('.pl-open')], to = all[all.indexOf(e.currentTarget) + d];
            to?.focus(); to?.scrollIntoView({ block: 'nearest' });
          }}><Thumb page={p} comic={comic} sketches={sketches} /></button>
        <div className="pl-under"><b>{p.spread ? `${p.n} and ${p.n + 1}` : p.n}</b><span>{p.omitted ? 'Omitted' : `${n} ${n === 1 ? 'panel' : 'panels'}`}{over && !p.omitted ? ' · full' : ''}</span>
          <span className="grip" data-grip role="button" aria-label={`Drag to move ${pageName(p).toLowerCase()}`}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg></span></div>
      </div>
    );
  };
  let chapter = '';
  return (
    <section className={`pl${small ? ' small' : ''}`} data-testid="planner" data-mode="book" aria-label="Page planner, the whole book">
      <header className="pl-top"><Modes /><span className="pl-count">{pages.length} {pages.length === 1 ? 'page' : 'pages'}{pages.some((p) => p.spread) ? `, ${pages.reduce((n, p) => n + (p.spread ? 2 : 1), 0)} in print` : ''}</span><span className="gap" />
        {!wide && <button className="tool" aria-label="Undo" disabled={!canUndo} onClick={undo} data-act="plan-undo"><IconUndo /></button>}
        <button className="btn sm" onClick={() => goTo(addSceneAfter(page.id))} data-act="plan-add-page"><IconPlus />New page</button></header>
      <div className="scroll pl-book" ref={box} onPointerDown={drag.onPointerDown} style={{ '--open': `${Math.round((small ? 250 : 340) * (zoom / 100))}px` } as React.CSSProperties}>
        <p className="pl-say">The whole book as a reader holds it, two pages at a time. {wide ? 'Drag a page to move it; its drawings go with it.' : 'Drag a page by its dots to move it; its drawings go with it.'}</p>
        <div className="pl-openings" data-testid="openings">
          {open.map((o) => {
            const first = (o.spread ?? o.left ?? o.right)!, head = first.chapter !== chapter ? first.chapter : '';
            chapter = first.chapter;
            return <Fragmented key={first.id} head={head}>
              <div className={`pl-opening${o.spread ? ' wide' : ''}`}>
                {o.spread ? cell(o.spread) : <>{o.left ? cell(o.left) : <span className="pl-gone" aria-hidden="true">{first.n === 1 ? 'Inside cover' : ''}</span>}{o.right ? cell(o.right) : <span className="pl-gone" aria-hidden="true" />}</>}
              </div>
            </Fragmented>;
          })}
        </div>
      </div>
    </section>
  );
}
const Fragmented = ({ head, children }: { head: string; children: React.ReactNode }) => <>{head && <h3 className="pl-chapter">{head}</h3>}{children}</>;

// ---------- one page ----------
function useSize() {
  const ref = useRef<HTMLDivElement>(null), [size, set] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!, read = () => set((s) => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

function Work({ blocks, pages, page, panel, comic, sketches, wide, small }: BookProps) {
  const { draw, near, shapes, zoom, facing, menu } = usePlanner();
  const [box, size] = useSize();
  const k = pages.indexOf(page), ids = panelIds(page);
  const open = useMemo(() => openings(pages), [pages]), mine = open.find((o) => o.spread === page || o.left === page || o.right === page);
  const pair = !!wide && !small && facing && !draw && !page.spread && !!mine;
  const drawing = draw && !!panel && !small;
  useDrawings([page, pages[k - 1], pages[k + 1]], comic);
  // Drawing needs a panel: the first one, when the caret is in none.
  useEffect(() => { if (draw && !panel && !small) { if (ids[0]) goTo(ids[0]); else planner.setState({ draw: false }); } }, [draw, panel, ids, small]);
  useEffect(() => () => planner.setState({ draw: false, spot: null, menu: null }), []);

  const flip = useCallback((d: -1 | 1) => {
    // Two facing pages turn together, as in a book.
    const i = mine ? open.indexOf(mine) : -1, to = pair && i >= 0 ? (open[i + d]?.spread ?? open[i + d]?.left ?? open[i + d]?.right) : pages[k + d];
    if (!to) return;
    planner.setState({ spot: null });
    goTo(to.id);
    box.current?.scrollTo(0, 0);
  }, [mine, open, pair, pages, k, box]);
  const hop = (d: -1 | 1) => {
    const all = pages.flatMap((p) => panelIds(p)), i = panel ? all.indexOf(panel) + d : all.indexOf(ids[d > 0 ? 0 : ids.length - 1]);
    if (all[i]) { planner.setState({ spot: null }); goTo(all[i]); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-panel="${CSS.escape(all[i])}"]`)?.focus({ preventScroll: true })); }
  };

  const W = page.spread ? 2 * PAGE_W : PAGE_W, pad = wide ? 20 : 0;
  let width = 0;
  if (size) {
    const room = size.w - 2 * pad, across = pair ? 2 * PAGE_W : W, fit = wide ? Math.min(room / across, Math.max(200, size.h - 2 * pad - 34) / PAGE_H) : room / across;
    width = Math.max(120, fit * (wide && !small ? zoom / 100 : 1) * W);
  }
  const L = laidOut(page, comic), r = panel ? L.panels.find((x) => x.id === panel)?.r : undefined;
  const only = drawing && near && r && size ? (() => { const s = Math.min((size.w - (wide ? 48 : 16)) / r.w, (size.h - (wide ? 40 : 16)) / r.h), m = Math.min(26, r.w * 0.04); const q = { x: Math.max(0, r.x - m), y: Math.max(0, r.y - m), w: 0, h: 0 }; q.w = Math.min(L.w, r.x + r.w + m) - q.x; q.h = Math.min(L.h, r.y + r.h + m) - q.y; const z = Math.min(s, (size.w - (wide ? 24 : 0)) / q.w, (size.h - (wide ? 24 : 0)) / q.h); return { r: q, width: q.w * z, height: q.h * z }; })() : null;
  const openMenu = (e: React.MouseEvent, p: ComicPage, id: string | null) => { if (id) goTo(id); else if (p !== page) goTo(p.id); if (wide) wide.onMenu(e, withShow(plannerMenu(p, id))); else { e.preventDefault(); planner.setState({ menu: id ?? 'page' }); } };
  const stage = (p: ComicPage) => <Stage key={p.id} page={p} comic={comic} sketches={sketches} panel={p === page ? panel : null} active={p === page && !small} width={width} only={p === page ? only : null} draw={drawing && p === page} onMenu={(e, id) => openMenu(e, p, id)} />;

  const canUndo = useApp((s) => s.canUndo);
  // A finger drawn across the page turns it.
  const swipe = useRef<{ x: number; y: number } | null>(null), swiped = useRef(false);
  const right = isRight(page), turn = page.spread ? 'Two pages as one picture. The reader sees it whole on turning to it.' : page.n === 1 ? 'The first page, on the right. The story has to catch here.' : right ? 'A right-hand page. The reader turns after it: end on a question.' : 'A left-hand page. It is seen only after the turn: the place for a surprise.';
  const lost = useApp((s) => s.script?.scenes), stray = useMemo(() => strays(comic, blocks, Object.values(lost ?? {}).flatMap((m) => m.takes ?? [])), [comic, blocks, lost]);
  const full = habits(page);

  return (
    <section className={`pl${small ? ' small' : ''}${drawing ? ' drawing' : ''}`} data-testid="planner" data-mode="page" data-page={page.id} aria-label="Page planner"
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('input, textarea, select')) return;
        const go = { ArrowRight: () => hop(1), ArrowDown: () => hop(1), ArrowLeft: () => hop(-1), ArrowUp: () => hop(-1), PageDown: () => flip(1), PageUp: () => flip(-1), d: () => planner.setState({ draw: !draw, spot: null }), w: () => { const id = panel ?? page.id; goToBlock(id); }, n: () => addPanel(page, panel), l: () => planner.setState({ shapes: !shapes }), Escape: () => { stepBack(); } }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
        if (!go || small) return;
        e.preventDefault(); go();
      }}>
      {!drawing && (
        <header className="pl-top">
          <Modes />
          <div className="pl-nav"><button className="tool" onClick={() => flip(-1)} disabled={!k} aria-label="Previous page" title={wide ? 'Previous page (Page Up)' : undefined} data-act="plan-prev"><Ico d={LEFT} /></button>
            <span className="pl-where" data-testid="plan-where"><b>{pageName(page)}</b><small>of {pages.reduce((n, p) => n + (p.spread ? 2 : 1), 0)}</small></span>
            <button className="tool" onClick={() => flip(1)} disabled={k >= pages.length - 1} aria-label="Next page" title={wide ? 'Next page (Page Down)' : undefined} data-act="plan-next"><Ico d={RIGHT} /></button></div>
          {!wide && <button className="tool" aria-label="Undo" disabled={!canUndo} onClick={undo} data-act="plan-undo"><IconUndo /></button>}
          {!small && <><span className="gap" /><Tools page={page} panel={panel} wide={!!wide} onMore={(e) => openMenu(e, page, panel)} /></>}
        </header>
      )}
      {drawing && <DrawBar page={page} panel={panel!} wide={!!wide} hop={hop} text={page.panels.find((x) => x.id === panel)?.text ?? ''} />}
      {shapes && !small && !drawing && <Shapes page={page} comic={comic} />}
      <div className={`scroll pl-desk${wide ? ' wide' : ''}`} ref={box}
        onPointerDownCapture={(e) => { swiped.current = false; swipe.current = e.pointerType === 'touch' && e.isPrimary && !drawing && !(e.target as HTMLElement).closest('.cp-edge, .cp-spot, .cp-tip, .cp-grip, .pl-card') ? { x: e.clientX, y: e.clientY } : null; }}
        onPointerUpCapture={(e) => { const s = swipe.current; swipe.current = null; if (!s) return; const dx = e.clientX - s.x; if (Math.abs(dx) > 56 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) { swiped.current = true; flip(dx < 0 ? 1 : -1); } }}
        onClickCapture={(e) => { if (swiped.current) { swiped.current = false; e.preventDefault(); e.stopPropagation(); } }}>
        {!drawing && !small && <p className="pl-say">{ids.length ? `The page as its panels. ${wide ? 'Press a panel to choose it, twice to draw in it; drag the edges and the balloons.' : 'Tap a panel, then draw in it, shape it or write it.'}` : 'A page is shared out in panels, each one moment of the story.'}</p>}
        {width > 0 && (
          <div className={`pl-sheet${pair ? ' pair' : ''}`}>
            {pair ? <>{mine!.left ? stage(mine!.left) : <span className="pl-gone" style={{ width, height: (width / PAGE_W) * PAGE_H }} aria-hidden="true">{page.n === 1 ? 'Inside cover' : ''}</span>}{mine!.right ? stage(mine!.right) : <span className="pl-gone" style={{ width, height: (width / PAGE_W) * PAGE_H }} aria-hidden="true">{k === pages.length - 1 ? 'The end' : ''}</span>}</> : stage(page)}
            {!ids.length && !drawing && !small && <Start page={page} />}
          </div>
        )}
        {!drawing && <p className="pl-turn" data-testid="plan-turn"><Ico d={page.spread ? BOOK : right ? 'M5 19c7 0 12-4 12-11M17 8l-4 4M17 8l3 5' : 'M4 5h7v14H4zM11 5h8v14h-8'} />{turn}</p>}
        {!drawing && !small && full.length > 0 && !wide?.aside && <ul className="pl-full">{full.map((h) => <li key={h.id + h.kind}>{h.what}.</li>)}</ul>}
        {!drawing && !small && !wide?.aside && <PanelCard page={page} panel={panel} />}
        {!drawing && !small && stray.length > 0 && <Strays ids={stray} comic={comic} sketches={sketches} page={page} panel={panel} />}
      </div>
      {!wide && !small && !drawing && (
        <nav className="pl-bar" aria-label="For the page">
          <button onClick={() => planner.setState({ draw: true, spot: null })} disabled={!ids.length} data-act="plan-draw"><IconPen />Draw</button>
          <button onClick={() => planner.setState({ shapes: !shapes })} className={shapes ? 'on' : ''} aria-expanded={shapes} disabled={!ids.length} data-act="plan-shapes"><Ico d={SHAPES} />Layouts</button>
          <button onClick={() => addPanel(page, panel)} data-act="plan-add"><IconPlus />Panel</button>
          <button onClick={() => goToBlock(panel ?? page.id)} data-act="plan-write"><Ico d="M5 6h14M5 11h14M5 16h9" />Write</button>
          <button onClick={() => planner.setState({ menu: panel ?? 'page' })} data-act="plan-more"><Ico d={MORE} />More</button>
        </nav>
      )}
      {!wide && menu && <PhoneMenu page={page} panel={menu === 'page' ? null : menu} />}
    </section>
  );
}

function Tools({ page, panel, wide, onMore }: { page: ComicPage; panel: string | null; wide: boolean; onMore: (e: React.MouseEvent) => void }) {
  const { words, numbers, shapes, facing } = usePlanner(), none = !page.panels.some((x) => x.id);
  const flag = (on: boolean, label: string, act: string, run: () => void) => <button className={`tool word${on ? ' on' : ''}`} aria-pressed={on} onClick={run} data-act={act}>{label}</button>;
  return (
    <div className="pl-tools" role="toolbar" aria-label="Planner">
      {flag(words, 'Words', 'plan-words', () => planner.setState({ words: !words, spot: null }))}
      {flag(numbers, 'Numbers', 'plan-numbers', () => planner.setState({ numbers: !numbers }))}
      {wide && flag(facing, 'Facing pages', 'plan-facing', () => planner.setState({ facing: !facing }))}
      {wide && <><i className="sep" />
        <button className={`tool word${shapes ? ' on' : ''}`} onClick={() => planner.setState({ shapes: !shapes })} aria-expanded={shapes} disabled={none} title="Ready-made layouts (L)" data-act="plan-shapes"><Ico d={SHAPES} />Layouts</button>
        <button className="tool word" onClick={() => addPanel(page, panel)} title="New panel after the chosen one (N)" data-act="plan-add"><IconPlus />Panel</button>
        <button className="tool" onClick={onMore} aria-label="More for this panel" title="More: split, join, art to the edge" data-act="plan-more"><Ico d={MORE} /></button>
        <button className="tool word main" onClick={() => planner.setState({ draw: true, spot: null })} disabled={none} title="Draw in the chosen panel (D)" data-act="plan-draw"><IconPen />Draw</button></>}
    </div>
  );
}

/** Ready-made ways to share out the page. */
export function Shapes({ page, comic, bare = false }: { page: ComicPage; comic: ComicPlan | undefined; bare?: boolean }) {
  const L = laidOut(page, comic), now = cellsNow(page), gutter = comic?.pages[page.id]?.gutter ?? '', n = L.inCells.length;
  const list = readyLayouts(n, page.spread), blank: ComicPage = { ...page, panels: L.inCells.map((id, i) => ({ id, n: i + 1, head: '', text: '', said: [], words: 0 })), words: 0, text: '' };
  return (
    <div className="pl-shapes" data-testid="shapes">
      {!bare && <div className="pl-shapes-head"><p>Ways to share out {n === 1 ? 'one panel' : `${n} panels`}. The drawings stay in their panels.</p><button className="tool" aria-label="Close the layouts" onClick={() => planner.setState({ shapes: false })}><IconClose /></button></div>}
      <div className="pl-ready">
        {list.map((r, i) => { const on = sameCells(r.cells, now), laid = layOut(blank, planPage(L.inCells, { pages: { x: { ids: L.inCells, cells: r.cells, rev: 1, updatedAt: '', ...(gutter ? { gutter } : {}) } }, panels: {} }, 'x', page.spread), undefined);
          return <button key={r.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setCells(page, i === 0 && !page.spread ? undefined : r.cells)} title={r.name} data-ready={r.id}><PagePicture laid={laid} comic={undefined} sketches={{}} thumb /><span>{r.name}</span></button>; })}
      </div>
      <div className="seg pl-gutter" role="group" aria-label="Space between panels">
        {([['', 'Usual gap'], ['none', 'No gap'], ['thin', 'Thin'], ['wide', 'Wide']] as const).map(([id, l]) => <button key={id} className={gutter === id ? 'on' : ''} aria-pressed={gutter === id} onClick={() => setGutter(page, (id || undefined) as Gutter | undefined)}>{l}</button>)}
      </div>
    </div>
  );
}

function Start({ page }: { page: ComicPage }) {
  return (
    <div className="pl-start"><b>How many moments does this page have?</b><p>Five or six is usual, three or four for action, one for a full-page picture. You can change it at any time.</p>
      <div>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} onClick={() => startWith(page, n)} aria-label={`${n} ${n === 1 ? 'panel' : 'panels'}`} data-start={n}>{n}</button>)}</div></div>
  );
}

/** What the script says about the chosen panel, in letters large enough to read on a phone. */
export function PanelCard({ page, panel, bare = false }: { page: ComicPage; panel: string | null; bare?: boolean }) {
  const x = page.panels.find((q) => q.id === panel);
  if (!x) return panelIds(page).length && !bare ? <p className="pl-card none">Choose a panel to see its words here.</p> : null;
  const of = panelIds(page).length;
  return (
    <div className="pl-card" data-testid="panel-card">
      <header><b>Panel {x.n}</b><small>of {of}{x.words ? ` · ${x.words} ${x.words === 1 ? 'word' : 'words'}${x.words > PANEL ? `, about ${PANEL} is comfortable` : ''}` : ''}</small></header>
      <button className="pl-line" onClick={() => goToBlock(x.id!)}>{x.text ? <span className="pl-draws">{x.text}</span> : <em>Say what the artist draws.</em>}</button>
      {x.said.map((s) => <button key={s.id} className={`pl-line said ${s.kind}`} onClick={() => goToBlock(s.lines[0] ?? s.id)}><i>{s.no}</i><span><b>{s.who}{s.how ? ` (${s.how})` : ''}</b>{s.text || <em>No words yet.</em>}{s.kind !== 'sound' && s.words > BALLOON && <small>{s.words} words. About {BALLOON} reads easily.</small>}</span></button>)}
    </div>
  );
}

function Strays({ ids, comic, sketches, page, panel }: { ids: string[]; comic: ComicPlan | undefined; sketches: Record<string, Sketch>; page: ComicPage; panel: string | null }) {
  const want = useMemo<ComicPage>(() => ({ ...page, panels: ids.map((id, i) => ({ id, n: i + 1, head: '', text: '', said: [], words: 0 })) }), [ids, page]);
  useDrawings([want], comic);
  const n = page.panels.find((x) => x.id === panel)?.n;
  return (
    <div className="pl-strays" data-testid="strays"><b>{ids.length === 1 ? 'A drawing without a panel' : `${ids.length} drawings without a panel`}</b><p>Its panel was taken out of the script. {panel ? `Put it in panel ${n}, or let it go.` : 'Choose a panel to put it in, or let it go.'}</p>
      <div>{ids.map((id) => { const s = sketches[comic?.panels[id]?.sketchId ?? '']; return <figure key={id}>{s ? <svg className="cp" viewBox={`0 0 ${s.w} ${s.h}`} role="img" aria-label="The drawing"><rect className="cp-in" width={s.w} height={s.h} /><Strokes d={s} r={s} /></svg> : null}<button className="btn sm" disabled={!panel} onClick={() => adopt(id, panel!)}>Put it here</button><button className="btn sm danger" onClick={() => dropStray(id)}>Delete</button></figure>; })}</div></div>
  );
}

function PhoneMenu({ page, panel }: { page: ComicPage; panel: string | null }) {
  const canRedo = useApp((s) => s.canRedo);
  const m = plannerMenu(page, panel), shut = () => planner.setState({ menu: null }), { words, numbers } = usePlanner();
  return (
    <div className="pl-menu" role="dialog" aria-label={m.title} data-testid="plan-menu"><div className="scrim" onClick={shut} />
      <div className="pl-menu-box"><header><b>{m.title}</b><button className="icon-btn" aria-label="Close" onClick={shut}><IconClose /></button></header>
        <div className="pl-menu-list">
          {m.items.map((x, i) => (x.kind === 'line' ? <hr key={i} /> : x.kind === 'choices' ? <div key={i} className="pl-choice"><span>{x.label}</span><div className="seg">{x.options.map((o) => <button key={o.id} className={o.on ? 'on' : ''} aria-pressed={o.on} onClick={() => { o.run(); shut(); }}>{o.label}</button>)}</div></div>
            : <button key={i} className={x.danger ? 'danger' : ''} aria-pressed={x.on} onClick={() => { shut(); x.run(); }}>{x.label}{x.on ? <span>On</span> : null}</button>))}
          <hr />
          {canRedo && <button onClick={() => { redo(); shut(); }}>Redo what was undone</button>}
          <button aria-pressed={words} onClick={() => planner.setState({ words: !words, menu: null })}>Show the words<span>{words ? 'On' : 'Off'}</span></button>
          <button aria-pressed={numbers} onClick={() => planner.setState({ numbers: !numbers, menu: null })}>Show the numbers<span>{numbers ? 'On' : 'Off'}</span></button>
        </div></div></div>
  );
}

// ---------- drawing ----------
function DrawBar({ page, panel, wide, hop, text }: { page: ComicPage; panel: string; wide: boolean; hop: (d: -1 | 1) => void; text: string }) {
  const { color, size, rubber, near, words } = usePlanner();
  useApp((s) => s.canUndo); useApp((s) => s.canRedo); useApp((s) => s.script?.comic);
  const n = page.panels.find((x) => x.id === panel)?.n ?? 1;
  return (
    <header className="pl-draw">
      <div className="pl-draw-top">
        <button className="btn sm primary" onClick={() => planner.setState({ draw: false })} data-act="plan-done">Done</button>
        <button className="tool" onClick={() => hop(-1)} aria-label="Previous panel" data-act="draw-prev"><Ico d={LEFT} /></button><span className="pl-where"><b>Panel {n}</b><small>{pageName(page)}</small></span><button className="tool" onClick={() => hop(1)} aria-label="Next panel" data-act="draw-next"><Ico d={RIGHT} /></button>
        <span className="gap" />
        <button className="tool" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!editor.besideNext(-1)} onClick={undo} data-act="draw-undo"><IconUndo /></button><button className="tool" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!editor.besideNext(1)} onClick={redo} data-act="draw-redo"><IconRedo /></button>
      </div>
      <p className="pl-say">{text ? <><b>To draw:</b> {text}</> : penSeen() ? 'Only the pen draws now, so your hand can rest on the screen. Its button rubs out.' : 'Rough is fine: a stick figure shows the artist where to look.'}</p>
      <div className="pl-ink" role="toolbar" aria-label="Drawing tools">
        {INK_COLORS.map((c) => <button key={c.value} className={`dot${!rubber && color === c.value ? ' on' : ''}`} style={{ background: c.value === 'ink' ? 'var(--ink)' : c.value }} aria-label={c.name} title={c.name} aria-pressed={!rubber && color === c.value} onClick={() => planner.setState({ color: c.value, rubber: false })} />)}
        <i className="sep" />
        {INK_SIZES.map((s) => <button key={s.value} className={`tool${size === s.value && !rubber ? ' on' : ''}`} aria-label={`${s.name} line`} title={`${s.name} line`} aria-pressed={size === s.value && !rubber} onClick={() => planner.setState({ size: s.value, rubber: false })}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r={1.5 + s.value * 0.7} fill="currentColor" /></svg></button>)}
        <i className="sep" />
        <button className={`tool word${rubber ? ' on' : ''}`} aria-pressed={rubber} aria-label="Eraser" onClick={() => planner.setState({ rubber: !rubber })} data-act="draw-rub"><Ico d={RUB} /><span>Eraser</span></button>
        <button className={`tool word${words ? ' on' : ''}`} aria-pressed={words} onClick={() => planner.setState({ words: !words })} data-act="draw-words">Words</button>
        {wide && <button className={`tool word${near ? '' : ' on'}`} aria-pressed={!near} onClick={() => planner.setState({ near: !near })} data-act="draw-near">Whole page</button>}
      </div>
    </header>
  );
}
