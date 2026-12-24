// The middle of the PC workspace: the board with its choosing and keys, the pages with their zoom,
// and the second half of a split view. The writing itself is the same Editor as everywhere.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef } from 'react';
import { profileOf } from '../model/formats';
import { Board, WideBoardContext } from '../planning/Board';
import { editor, openSheet } from '../ui/actions';
import { IconClose } from '../ui/icons';
import { PageView } from '../ui/PageView';
import { app, useApp } from '../ui/state';
import { goScene } from './commands';
import { LIMITS, splitsFor } from './layout';
import { beatMenu, sceneMenu } from './menus';
import { openMenu } from './Navigator';
import { Splitter, useHere } from './parts';
import { setPc, useArranged, useWide } from './store';

const BookPages = lazy(() => import('../book/PagesView'));
const Planner = lazy(() => import('../comic/Planner'));
const StoryMap = lazy(() => import('../game/Map'));
const Play = lazy(() => import('../game/Play'));

const choose = (cardSel: string[]) => app.setState({ cardSel });
/** The things on the board that can be chosen, in the order they stand. */
const cardsIn = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>('.cards [data-card-id]') ?? [])];
const idOf = (t: EventTarget) => (t as HTMLElement).closest<HTMLElement>('[data-card-id], [data-unit]');

/** The board on a PC: Ctrl and Shift choose cards, the arrow keys step through them, Enter opens, the right button has a menu. */
export function BoardArea() {
  const tab = useApp((s) => s.boardTab);
  const sel = useApp((s) => s.cardSel);
  const blocks = useApp((s) => s.blocks);
  const beats = useApp((s) => s.script?.beats);
  const size = useApp((s) => s.settings.pc.card);
  const [one, many] = profileOf(useApp((s) => s.script?.format)).unit;
  const here = useHere().id;
  const box = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  const value = useMemo(() => ({ here }), [here]);
  // A choice belongs to one tab; what is deleted is no longer chosen.
  useEffect(() => { choose([]); return () => choose([]); }, [tab]);
  useEffect(() => {
    const live = new Set([...blocks.map((b) => b.id), ...(beats ?? []).map((b) => b.id)]), now = app.getState().cardSel;
    if (now.some((id) => !live.has(id))) choose(now.filter((id) => live.has(id)));
  }, [blocks, beats]);
  // The scene being written is in view when the board opens.
  useEffect(() => { box.current?.querySelector('.here')?.scrollIntoView({ block: 'nearest' }); }, [tab]);

  const onClickCapture = (e: React.MouseEvent) => {
    const card = idOf(e.target);
    if (!card?.dataset.cardId) { if (!(e.target as HTMLElement).closest('button, input, select')) choose([]); return; }
    const id = card.dataset.cardId, ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl && !e.shiftKey) { if (!sel.includes(id)) choose([]); anchor.current = id; return; }
    e.preventDefault(); e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    card.focus({ preventScroll: true });
    if (e.shiftKey) {
      const ids = cardsIn(box.current).map((c) => c.dataset.cardId!), a = ids.indexOf(anchor.current ?? id), b = ids.indexOf(id);
      choose(ids.slice(Math.min(a < 0 ? b : a, b), Math.max(a, b) + 1));
    } else { anchor.current = id; choose(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (!t.dataset.cardId || e.altKey) return;
    const all = cardsIn(box.current), k = all.indexOf(t), id = t.dataset.cardId;
    if (e.key === 'Enter') { e.preventDefault(); openSheet(tab === 'beats' ? 'beat' : 'scene', id); return; }
    if (e.key === ' ') { e.preventDefault(); anchor.current = id; choose(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]); return; }
    if (e.key === 'Escape' && sel.length) { e.preventDefault(); choose([]); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); choose(all.map((c) => c.dataset.cardId!)); return; }
    if (e.ctrlKey || e.metaKey) return;
    // Up and Down go to the nearest card of the next row.
    const cols = all.filter((c) => Math.abs(c.offsetTop - all[0].offsetTop) < 4).length || 1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = k + step < 0 || (k + step >= all.length && Math.floor(k / cols) === Math.floor((all.length - 1) / cols)) ? k : Math.min(all.length - 1, k + step);
    const next = all[to];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
    if (e.shiftKey) {
      if (!anchor.current) anchor.current = id;
      const a = all.findIndex((c) => c.dataset.cardId === anchor.current);
      choose(all.slice(Math.min(a, to), Math.max(a, to) + 1).map((c) => c.dataset.cardId!));
    } else { anchor.current = next.dataset.cardId!; choose([next.dataset.cardId!]); }
  };
  const menuFor = (e: React.MouseEvent, id: string) => openMenu(e, tab === 'beats' ? beatMenu(id) : sceneMenu(sel.length > 1 && sel.includes(id) ? sel : [id]));
  const tools = (
    <div className="board-tools">
      {sel.length > 1 && <span className="chosen" data-testid="chosen"><b>{sel.length} {tab === 'beats' ? 'beats' : many} chosen</b>
        {tab === 'cards' && <button className="quiet" onClick={(e) => openMenu(e, sceneMenu(sel))} data-act="chosen-menu">Change them…</button>}
        <button className="quiet" onClick={() => choose([])}>Clear</button></span>}
      {(tab === 'cards' || tab === 'beats') && <label className="card-size" title="Card size (Ctrl++ and Ctrl+-)"><span>Card size</span><input type="range" min={LIMITS.card[0]} max={LIMITS.card[1]} step={10} value={size} onChange={(e) => setPc({ card: Number(e.target.value) })} data-testid="card-size" /></label>}
    </div>
  );
  return (
    <WideBoardContext.Provider value={value}>
      <div className="board-area" ref={box} style={{ '--card': `${size}px` } as React.CSSProperties} aria-label={`The ${one} board`}
        onClickCapture={onClickCapture} onKeyDown={onKeyDown}
        onContextMenu={(e) => { const c = idOf(e.target), id = c?.dataset.cardId ?? c?.dataset.unit; if (id) menuFor(e, id); }}>
        <Board tools={tools} />
      </div>
    </WideBoardContext.Provider>
  );
}

export function PagesArea() {
  const { pageZoom, spread } = useApp((s) => s.settings.pc);
  const id = useApp((s) => s.blocks[Math.min(s.caret.i, s.blocks.length - 1)]?.id ?? null);
  const onFit = useCallback((percent: number, cols: number) => useWide.setState({ fit: { percent, cols } }), []), book = useApp((s) => s.script?.format === 'book');
  if (book) return <Suspense fallback={null}><BookPages wide={{ zoom: pageZoom, spread, follow: id, onFit }} /></Suspense>;
  return <PageView wide={{ zoom: pageZoom, spread, follow: id, onFit }} />;
}

const PLANNER = { onMenu: openMenu, onPageMenu: (e: React.MouseEvent, id: string) => openMenu(e, sceneMenu([id])) };
export function PlannerArea() {
  const { dock } = useArranged(), tab = useApp((s) => s.settings.pc.dockTab);
  const aside = !!dock && tab === 'scene', wide = useMemo(() => ({ ...PLANNER, aside }), [aside]);
  return <Planner wide={wide} />;
}

const STORY = { onMenu: openMenu };
export const StoryArea = () => <StoryMap wide={STORY} />;

/** The other half of a split view. It follows the caret, and pressing a card, a row or a line there takes the caret to it. */
export function SidePane() {
  const { split } = useArranged();
  const kind = useApp((s) => s.settings.pc.splitId), splits = splitsFor(useApp((s) => s.script?.format)), tab = splits.some((s) => s.id === kind) ? kind : 'cards';
  const at = useWide((s) => s.drag?.splitAt), kept = useApp((s) => s.settings.pc.splitAt);
  const line = useApp((s) => s.blocks[Math.min(s.caret.i, s.blocks.length - 1)]?.id ?? null);
  const here = useHere().id, book = useApp((s) => s.script?.format === 'book');
  const small = useMemo(() => ({ ...PLANNER, aside: true }), []);
  const box = useRef<HTMLDivElement>(null);
  const value = useMemo(() => ({ here }), [here]);
  useEffect(() => { if (split) box.current?.querySelector('.here, .map-scene.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [here, tab, split]);
  if (!split) return null;
  const share = at ?? kept;
  const toCaret = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement, id = idOf(t)?.dataset.cardId ?? idOf(t)?.dataset.unit;
    // One press goes there; a second one opens the card, as the board itself does.
    if (!id || tab === 'planner' || tab === 'story' || tab === 'play' || tab === 'beats' || e.detail > 1 || !t.closest('.head, .text, .grow')) return;
    e.preventDefault(); e.stopPropagation();
    goScene(id);
  };
  return (
    <>
      <Splitter what="splitAt" value={share} grow={1} label="Where the two halves meet" />
      <section className="half" style={{ flexGrow: (1 - share) / share }} aria-label="Second half of the split view" data-testid="split-pane" ref={box}>
        <header className="ds-head">
          <div className="tabs" role="tablist">{splits.map((s) => <button key={s.id} role="tab" aria-selected={tab === s.id} className={tab === s.id ? 'on' : ''} onClick={() => setPc({ splitId: s.id })} data-split={s.id}>{s.label}</button>)}</div>
          <button className="tiny" aria-label="Close the split view" title="Close (Alt+S)" onClick={() => { setPc({ split: false }); editor.refocus(); }}><IconClose /></button>
        </header>
        <div className="half-body" onClickCapture={toCaret} onDoubleClick={(e) => { const id = idOf(e.target)?.dataset.cardId; if (id && tab === 'cards') openSheet('scene', id); }}
          onContextMenu={(e) => { if (tab === 'planner' || tab === 'story' || tab === 'play') return; const c = idOf(e.target), id = c?.dataset.cardId ?? c?.dataset.unit; if (id) openMenu(e, tab === 'beats' ? beatMenu(id) : sceneMenu([id])); }}>
          <WideBoardContext.Provider value={value}>
            {tab === 'pages' && book ? <Suspense fallback={null}><BookPages wide={{ zoom: 0, spread: 'one', follow: line, near: true }} /></Suspense> : tab === 'pages' ? <PageView wide={{ zoom: 0, spread: 'one', follow: line, near: true }} /> : tab === 'planner' ? <Suspense fallback={null}><Planner wide={small} small /></Suspense> : tab === 'story' ? <Suspense fallback={null}><StoryMap wide={STORY} small /></Suspense> : tab === 'play' ? <Suspense fallback={null}><Play small /></Suspense> : <Board only={tab} />}
          </WideBoardContext.Provider>
        </div>
      </section>
    </>
  );
}
