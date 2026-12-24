// The branch map: every scene as a card with its ways out, and a line from each to where it leads.
// Drag a dot to a scene to link it, or to an empty place for a new scene. On a small phone the same
// story is a list. The scene the caret is in is the one that is chosen, here and in the script.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { OPENING, RUNS_ON, homeOf, sceneWords } from '../model/game';
import { sceneOf } from '../model/rules';
import { editor, goToBlock, openSheet, undo } from '../ui/actions';
import { IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import { linkLine, newSceneFor, putScene, tidyMap } from '../ui/story';
import type { MenuItem } from '../wide/menus';
import { CARD_W, cardsOf, drawMap, nextCard } from './layout';
import type { Card, Drawing, Exit, Placed, Told } from './layout';
import { addChoice, addScene, cardMenu, deskMenu, exitMenu } from './menu';
import { playFrom, story, useStory } from './store';
import './game.css';

export interface WideStory { onMenu: (e: React.MouseEvent, menu: { title: string; items: MenuItem[] }) => void }
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const PLAY = 'M8 5.5v13l10-6.5z', PLUS = 'M12 5v14M5 12h14', MINUS = 'M5 12h14', FIT = 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4', TIDY = 'M4 6h6v5H4zM14 4h6v5h-6zM14 15h6v5h-6zM10 8.5h2a2 2 0 0 1 2 2v5a2 2 0 0 0 0 2', THINGS = 'M7 4h10v17l-5-4-5 4z', WRITE = 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z', CARD = 'M4 5h16v14H4zM8 10h8M8 14h5';

/** To a scene, or to the first line of what stands before them all. */
const goHome = (id: string) => goToBlock(homeOf(editor.peek(), id));
/** The story as it stands. Beside the writing it waits for a pause, so a letter never waits for the map. */
export function useTold(small: boolean): { told: Told; drawing: Drawing } {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game);
  const [late, setLate] = useState({ blocks, game });
  useEffect(() => {
    if (!small) return;
    const t = window.setTimeout(() => setLate({ blocks, game }), 350);
    return () => window.clearTimeout(t);
  }, [blocks, game, small]);
  const b = small ? late.blocks : blocks, g = small ? late.game : game;
  const told = useMemo(() => cardsOf(b, g), [b, g]);
  return { told, drawing: useMemo(() => drawMap(told, g?.map), [told, g?.map]) };
}
const ways = (n: number) => (n === 1 ? '1 way on' : `${n} ways on`);
export const exitSays = (x: Exit, name: (id: string) => string): string => (x.kind === 'end' ? `Ending${x.text ? `: ${x.text}` : ''}` : x.kind === 'go' ? (x.to ? `→ ${name(x.to)}` : x.to === null ? `→ a scene that is gone${x.text ? ` (${x.text})` : ''}` : '→ nowhere yet') : x.text || 'A choice with no words');
const cardSays = (c: Card): string => (c.barks !== undefined ? `Barks: ${c.name}, ${c.barks} ${c.barks === 1 ? 'line' : 'lines'}` : `${c.n ? `Scene ${c.n}${c.name ? `, ${c.name}` : ''}` : c.name}. ${ways(c.all.length)}${c.reached ? '' : '. Nobody gets here yet'}${c.warns ? `. ${c.warns} to look at` : ''}`);

export default function StoryMap({ wide, small = false }: { wide?: WideStory; small?: boolean }) {
  const { told, drawing } = useTold(small), caret = useApp((s) => s.caret.i), scenes = useApp((s) => s.scenes), at = scenes[sceneOf(scenes, caret)]?.id, here = at ?? (drawing.at.has(OPENING) ? OPENING : null);
  const chosen = useStory((s) => s.list), list = !small && (chosen ?? (!wide && window.innerWidth < 400));
  if (useApp((s) => s.script?.format) !== 'game') return null;
  const place = (id: string) => { const all = editor.peek(), i = all.findIndex((b) => b.id === homeOf(all, id)); if (i >= 0) editor.place(i); };
  const props = { told, drawing, here, wide, small, place };
  if (!told.cards.length && !told.barks.length) return (
    <div className="gs-none"><h2>No scenes yet</h2><p>A story for a game is made of scenes, and choices that lead from one to the next. Make the first scene, and watch the map grow as you write.</p>
      <button className="btn primary" onClick={() => addScene()} data-act="map-first">Add the first scene</button></div>
  );
  return (
    <section className={`story-map${small ? ' small' : ''}`} aria-label="Branch map" data-testid="story-map" data-mode={list ? 'list' : 'map'}>
      {!small && <Top told={told} moved={drawing.moved} list={list} wide={!!wide} />}
      {list ? <List {...props} /> : <Canvas {...props} />}
    </section>
  );
}

function Top({ told, moved, list, wide }: { told: Told; moved: boolean; list: boolean; wide: boolean }) {
  const ends = told.cards.reduce((n, c) => n + c.all.filter((x) => x.kind === 'end').length, 0), bad = told.warns.length, canUndo = useApp((s) => s.canUndo);
  return (
    <header className="sm-top">
      <div className="seg" role="group" aria-label="How to show the story"><button className={list ? '' : 'on'} aria-pressed={!list} onClick={() => story.setState({ list: false })} data-act="map-map">Map</button><button className={list ? 'on' : ''} aria-pressed={list} onClick={() => story.setState({ list: true })} data-act="map-list">List</button></div>
      <span className="sm-count" data-testid="map-count">{told.cards.filter((c) => c.n).length} {told.cards.filter((c) => c.n).length === 1 ? 'scene' : 'scenes'}{wide ? `, ${ends} ${ends === 1 ? 'ending' : 'endings'}` : ''}</span>
      <span className="gap" />
      {!wide && <button className="tool" aria-label="Undo" disabled={!canUndo} onClick={undo} data-act="map-undo"><IconUndo /></button>}
      <button className={`tool word${bad ? ' warn' : ''}`} onClick={() => openSheet('story')} title="Check the story" data-act="map-check">{bad ? <><b>{bad}</b><span>to look at</span></> : <span>Nothing wrong</span>}</button>
      {wide && <>
        <button className="tool word" onClick={() => openSheet('things')} title="What the game remembers" data-act="map-things"><Ico d={THINGS} /><span>Remembers</span></button>
        {moved && <button className="tool word" onClick={() => tidyMap()} title="Put every scene back in place" data-act="map-tidy"><Ico d={TIDY} /><span>Tidy up</span></button>}
        <button className="tool word" onClick={() => addScene()} title="New scene" data-act="map-new"><Ico d={PLUS} /><span>New scene</span></button>
      </>}
      <button className="tool word go" onClick={() => playFrom()} title="Play the story from the start" data-act="map-play"><Ico d={PLAY} /><span>Play</span></button>
    </header>
  );
}

interface Props { told: Told; drawing: Drawing; here: string | null; wide?: WideStory; small: boolean; place: (id: string) => void }
type View = [number, number, number, number];
const MANY = 90;
interface Drag { kind: 'pan' | 'card' | 'link'; id: string; x: number; y: number; dx: number; dy: number; on: boolean; touch: boolean; timer: number; sl: number; st: number }

function Canvas({ told, drawing, here, wide, small, place }: Props) {
  const box = useRef<HTMLDivElement>(null), asked = useStory((s) => s.zoom);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  const [view, setSeen] = useState<View | null>(null);
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);
  const [pull, setPull] = useState<{ id: string; x1: number; y1: number; x2: number; y2: number; over: string | null } | null>(null);
  const drag = useRef<Drag | null>(null);
  const { w, h } = drawing, many = drawing.cards.length > MANY;
  // Fitted to the window, but never so small that names cannot be read: then it opens at the chosen scene.
  const whole = room ? Math.min(1, room.w / w, room.h / h) : 1, fit = Math.max(whole, small ? 0.42 : wide ? 0.5 : 0.62), zoom = asked || fit;
  const live = useRef({ zoom, drawing });
  useLayoutEffect(() => { live.current = { zoom, drawing }; });

  const look = useCallback(() => {
    const el = box.current;
    if (!el || live.current.drawing.cards.length <= MANY) return;
    const z = live.current.zoom, S = 300, q = (v: number) => Math.floor(v / z / S) * S;
    const next: View = [q(el.scrollLeft) - S, q(el.scrollTop) - S, q(el.scrollLeft + el.clientWidth) + 2 * S, q(el.scrollTop + el.clientHeight) + 2 * S];
    setSeen((was) => (was && was.every((v, i) => v === next[i]) ? was : next));
  }, []);
  useLayoutEffect(() => {
    const el = box.current!, size = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(look, [look, zoom, room, drawing]);
  /** Brings a card into view: in the middle when asked, otherwise only as far as it must. */
  const show = useCallback((id: string | null, middle = false) => {
    const el = box.current, c = id ? live.current.drawing.at.get(id) : undefined, z = live.current.zoom;
    if (!el || !c) return;
    const l = c.x * z, t = c.y * z, r = l + CARD_W * z, b = t + c.h * z, M = 28;
    if (middle) { el.scrollTo({ left: (l + r) / 2 - el.clientWidth / 2, top: (t + b) / 2 - el.clientHeight / 2 }); return; }
    const x = l < el.scrollLeft + M ? l - M : r > el.scrollLeft + el.clientWidth - M ? Math.min(l - M, r - el.clientWidth + M) : el.scrollLeft, y = t < el.scrollTop + M ? t - M : b > el.scrollTop + el.clientHeight - M ? Math.min(t - M, b - el.clientHeight + M) : el.scrollTop;
    if (x !== el.scrollLeft || y !== el.scrollTop) el.scrollTo({ left: x, top: y, behavior: 'smooth' });
  }, []);
  // The chosen scene is in view when the map opens, and whenever it changes.
  const opened = useRef(false);
  useEffect(() => { if (!room?.w) return; show(here, !opened.current && !!asked); opened.current = true; }, [here, room?.w, show, asked]);

  /** Larger or smaller, with what is under one point of the window staying under it. */
  const scale = useCallback((to: number, px?: number, py?: number) => {
    const el = box.current!, z = live.current.zoom, next = Math.min(1.6, Math.max(0.15, to)), x = px ?? el.clientWidth / 2, y = py ?? el.clientHeight / 2;
    const mx = (el.scrollLeft + x) / z, my = (el.scrollTop + y) / z;
    story.setState({ zoom: next });
    requestAnimationFrame(() => el.scrollTo(mx * next - x, my * next - y));
  }, []);
  useEffect(() => {
    const el = box.current!;
    let from: { d: number; z: number } | null = null;
    const far = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = el.getBoundingClientRect(); scale(live.current.zoom * Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top); };
    const begin = (e: TouchEvent) => { from = e.touches.length === 2 ? { d: far(e), z: live.current.zoom } : null; };
    const move = (e: TouchEvent) => {
      if (drag.current?.on) { e.preventDefault(); return; }
      if (!from || e.touches.length !== 2) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      scale(from.z * (far(e) / from.d), (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', begin, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', begin); el.removeEventListener('touchmove', move); };
  }, [scale]);

  /** A place in the window, in the map's own units. */
  const at = (e: { clientX: number; clientY: number }) => { const el = box.current!, r = el.getBoundingClientRect(); return { x: (e.clientX - r.left + el.scrollLeft) / zoom, y: (e.clientY - r.top + el.scrollTop) / zoom }; };
  const down = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement, touch = e.pointerType === 'touch', port = t.closest<HTMLElement>('[data-port]'), card = t.closest<HTMLElement>('[data-card-id]');
    if (e.button !== 0 && e.button !== 1) return;
    if (t.closest('.sm-exit') && !port) return;
    if (!port && !card && touch) return; // the finger scrolls
    const p = at(e), c = card && drawing.at.get(card.dataset.cardId!);
    const d: Drag = { kind: port ? 'link' : card && e.button === 0 ? 'card' : 'pan', id: port?.dataset.port ?? card?.dataset.cardId ?? '', x: e.clientX, y: e.clientY, dx: c ? p.x - c.x : 0, dy: c ? p.y - c.y : 0, on: false, touch, timer: 0, sl: box.current!.scrollLeft, st: box.current!.scrollTop };
    if (d.kind === 'card' && small) return;
    drag.current = d;
    // With a finger a card is picked up by holding it, so the map can still be moved by its cards.
    if (touch && d.kind === 'card') d.timer = window.setTimeout(() => { if (drag.current === d) { d.on = true; setHeld({ id: d.id, x: c!.x, y: c!.y }); navigator.vibrate?.(12); } }, 380);
    else if (d.kind !== 'card') e.preventDefault();
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (!d.on) {
      if (d.touch && d.kind === 'card') { if (far > 9) { window.clearTimeout(d.timer); drag.current = null; } return; }
      if (far < 4) return;
      // Only now: a press that is no drag stays a press on what is under it.
      d.on = true; box.current!.setPointerCapture(e.pointerId);
    }
    const p = at(e);
    if (d.kind === 'pan') box.current!.scrollTo(d.sl - (e.clientX - d.x), d.st - (e.clientY - d.y));
    else if (d.kind === 'card') setHeld({ id: d.id, x: Math.max(0, p.x - d.dx), y: Math.max(0, p.y - d.dy) });
    else {
      const from = drawing.cards.find((c) => c.exits.some((x) => x.id === d.id))!, k = from.exits.findIndex((x) => x.id === d.id);
      const over = drawing.cards.find((c) => c.barks === undefined && c.id !== OPENING && p.x >= c.x - 12 && p.x <= c.x + CARD_W + 12 && p.y >= c.y - 12 && p.y <= c.y + c.h + 12);
      setPull({ id: d.id, x1: from.x + CARD_W, y1: from.y + 58 + k * 26 + 13, x2: p.x, y2: p.y, over: over?.id ?? null });
    }
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    window.clearTimeout(d.timer);
    if (d.kind === 'card' && held) { if (d.on) putScene(held.id, held.x, held.y); setHeld(null); if (d.on) stop(); return; }
    if (d.kind !== 'link') return;
    if (!d.on) { openSheet('line', `${d.id}|to`); setPull(null); return; }
    const p = at(e);
    if (pull?.over) linkLine(d.id, pull.over);
    else { const id = newSceneFor(d.id, '', { x: p.x, y: Math.max(0, p.y - 28) }); if (id) { place(id); openSheet('scene', id); } }
    setPull(null);
  };
  /** The press that ends a drag is not a press on the card. */
  const stop = () => { const no = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); }; window.addEventListener('click', no, { capture: true, once: true }); window.setTimeout(() => window.removeEventListener('click', no, true), 60); };
  const cancel = () => { window.clearTimeout(drag.current?.timer); drag.current = null; setHeld(null); setPull(null); };

  const focus = (id: string) => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && (held || pull)) { e.preventDefault(); e.stopPropagation(); cancel(); return; }
    if ((e.target as HTMLElement).closest('.sm-exit') && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[e.key], c = here ? drawing.at.get(here) : undefined;
    if (d) {
      e.preventDefault();
      if (e.shiftKey) { if (c && !small) putScene(c.id, c.x + d[0] * 20, c.y + d[1] * 20, 'nudge'); return; }
      const to = nextCard(drawing.cards, here, d[0], d[1]);
      if (to) { place(to.id); focus(to.id); }
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'f') { e.preventDefault(); story.setState({ zoom: 0 }); }
    else if (!c) return;
    else if (e.key === 'Enter') { e.preventDefault(); goHome(c.id); }
    else if (k === 'p' && c.barks === undefined) { e.preventDefault(); playFrom(c.id); }
    else if (k === 'n' && c.barks === undefined && c.n) { e.preventDefault(); addChoice(c.id); }
  };
  const cards = held ? drawing.cards.map((c) => (c.id === held.id ? { ...c, x: held.x, y: held.y } : c)) : drawing.cards;
  const inView = (a: number, b: number, c: number, d: number) => !many || !view || (c >= view[0] && a <= view[2] && d >= view[1] && b <= view[3]);
  const moved = useMemo(() => (held ? drawMap(told, Object.fromEntries(drawing.cards.filter((c) => c.moved || c.id === held.id).map((c) => [c.id, { x: c.id === held.id ? held.x : c.x, y: c.id === held.id ? held.y : c.y, rev: 1, updatedAt: '' }]))).lines : drawing.lines), [held, told, drawing]);
  const current = here ? drawing.at.get(here) : undefined;
  return (
    <div className="sm-desk">
      <div className={`sm-scroll${held ? ' moving' : ''}${zoom < 0.5 ? ' far' : ''}`} ref={box} role="group" aria-label="The scenes and the ways between them. Arrow keys go from scene to scene." onScroll={many ? look : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={key}
        onContextMenu={(e) => { if (!wide) { if (drag.current?.on || held) e.preventDefault(); return; } const t = e.target as HTMLElement, x = t.closest<HTMLElement>('[data-exit]')?.dataset.exit, c = t.closest<HTMLElement>('[data-card-id]')?.dataset.cardId; if (c) place(c); const m = x ? exitMenu(x) : c ? cardMenu(c) : deskMenu(); if (m) wide.onMenu(e, m); }}>
        <div className="sm-size" style={{ width: Math.max(w * zoom, 1), height: h * zoom }}>
          <div className="sm-in" style={{ width: w, height: h, transform: `scale(${zoom})` }}>
            {drawing.apart !== null && <p className="sm-part" style={{ top: drawing.apart }}>Nobody gets to these yet</p>}
            {drawing.barksAt !== null && <p className="sm-part" style={{ top: drawing.barksAt }}>Barks: short lines, outside the story’s path</p>}
            <svg className="sm-lines" width={w} height={h} aria-hidden="true">
              {moved.map((l) => inView(...l.box) && <path key={l.id} d={`${l.d}M${l.x2 - 7} ${l.y2 - 5}L${l.x2} ${l.y2}L${l.x2 - 7} ${l.y2 + 5}`} className={`${l.if ? 'if' : ''}${here && (l.from === here || l.to === here) ? ' on' : ''}${l.back ? ' back' : ''}`} data-line={l.id} />)}
              {pull && <path className="pull" d={`M${pull.x1} ${pull.y1}C${pull.x1 + 60} ${pull.y1} ${pull.x2 - 60} ${pull.y2} ${pull.x2} ${pull.y2}`} />}
            </svg>
            {cards.map((c) => (inView(c.x, c.y, c.x + CARD_W, c.y + c.h) || c.id === here) && <CardBox key={c.id} c={c} on={c.id === here} tab={c.id === (current?.id ?? drawing.cards[0]?.id)} over={pull?.over === c.id} lifted={held?.id === c.id} small={small} place={place} name={(id) => nameOf(drawing, id)} />)}
          </div>
        </div>
      </div>
      <div className="sm-zoom" role="group" aria-label="How large">
        <button aria-label="Smaller" title="Smaller" onClick={() => scale(zoom / 1.25)} data-act="map-out"><Ico d={MINUS} /></button>
        <span data-testid="map-zoom">{Math.round(zoom * 100)}%</span>
        <button aria-label="Larger" title="Larger" onClick={() => scale(zoom * 1.25)} data-act="map-in"><Ico d={PLUS} /></button>
        <button aria-label="Fit it all in" title="Fit it all in" className={asked ? '' : 'on'} onClick={() => { story.setState({ zoom: whole < fit && !asked ? whole : 0 }); box.current?.scrollTo(0, 0); }} data-act="map-fit"><Ico d={FIT} /></button>
      </div>
      {!small && current && <Bar c={current} />}
    </div>
  );
}
const nameOf = (d: Drawing, id: string): string => { const c = d.at.get(id); return c ? sceneWords({ ...c, barks: false }) : 'a scene that is gone'; };

/** What can be done with the chosen scene, under the thumb. */
function Bar({ c }: { c: Card }) {
  const barks = c.barks !== undefined;
  return (
    <div className="sm-bar" role="toolbar" aria-label={cardSays(c)} data-testid="map-bar">
      <button onClick={() => goHome(c.id)} data-act="map-write"><Ico d={WRITE} /><span>Write</span></button>
      {!barks && <button onClick={() => playFrom(c.id)} data-act="map-from"><Ico d={PLAY} /><span>Play from here</span></button>}
      {!barks && c.n && <button onClick={() => addChoice(c.id)} data-act="map-choice"><Ico d={PLUS} /><span>Choice</span></button>}
      {(barks || c.n) && <button onClick={() => openSheet('scene', c.id)} data-act="map-card"><Ico d={CARD} /><span>Card</span></button>}
    </div>
  );
}

function CardBox({ c, on, tab, over, lifted, small, place, name }: { c: Placed; on: boolean; tab: boolean; over: boolean; lifted: boolean; small: boolean; place: (id: string) => void; name: (id: string) => string }) {
  const barks = c.barks !== undefined;
  return (
    <div className={`sm-card${on ? ' on here' : ''}${c.reached ? '' : ' alone'}${over ? ' over' : ''}${lifted ? ' lifted' : ''}${barks ? ' barks' : ''}${c.ends ? ' ends' : ''}`} style={{ left: c.x, top: c.y, width: CARD_W, height: c.h }} data-card-id={c.id} role="button" tabIndex={tab ? 0 : -1} aria-label={cardSays(c)} aria-pressed={on}
      onClick={() => { if (small) goHome(c.id); else place(c.id); }} onDoubleClick={() => goHome(c.id)}>
      <span className="sm-head">
        <span className="sm-name">{barks || !c.n ? null : <i>{c.n}</i>}<b>{c.name || (barks ? 'Barks' : 'No name yet')}</b>{c.warns > 0 && <em title={`${c.warns} to look at`}>{c.warns}</em>}</span>
        <small>{c.start ? `Starts here. ${c.words}` : c.words || (barks ? '' : 'Nothing written yet')}</small>
      </span>
      {c.exits.map((x) => (
        <span key={x.id} className={`sm-row ${x.kind}${x.to === null ? ' gone' : ''}${x.open ? ' open' : ''}`} style={{ paddingLeft: 10 + x.deep * 12 }}>
          <button className="sm-exit" tabIndex={-1} data-exit={x.id} onClick={(e) => { e.stopPropagation(); if (x.id === RUNS_ON) place(x.to!); else if (small) goHome(x.id); else { place(x.id); openSheet('line', x.id); } }} title={exitSays(x, name)}>
            <i>{x.kind === 'choice' ? x.n : x.kind === 'end' ? '■' : '→'}</i><span>{x.kind === 'end' ? x.text || 'Ending' : x.kind === 'go' ? (x.to ? name(x.to) : x.to === null ? 'A scene that is gone' : 'Nowhere yet') : x.text || 'No words yet'}</span>{x.if && <u title="Only sometimes">if</u>}{x.once && <u title="Only once">1×</u>}
          </button>
          {x.kind !== 'end' && x.id !== RUNS_ON && <span className={`sm-port${x.to ? ' full' : ''}`} data-port={x.id} title={x.to ? 'Drag it to another scene to lead there' : 'Drag it to a scene, or to an empty place for a new one'} />}
        </span>
      ))}
      {c.more > 0 && <span className="sm-row more">and {c.more} more</span>}
    </div>
  );
}

function List({ told, drawing, here, wide, place }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const into = useMemo(() => { const m = new Map<string, number>(); for (const l of drawing.lines) m.set(l.to, (m.get(l.to) ?? 0) + 1); return m; }, [drawing]);
  useEffect(() => { box.current?.querySelector('.sl-scene.here')?.scrollIntoView({ block: 'nearest' }); }, [here]);
  const go = (id: string) => { place(id); box.current?.querySelector(`[data-card-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const warn = (id: string) => told.warns.filter((w) => w.scene === id);
  return (
    <div className="sl" ref={box} data-testid="story-list">
      {[...told.cards, ...told.barks].map((c) => {
        const bad = warn(c.id), barks = c.barks !== undefined, n = into.get(c.id) ?? 0;
        return (
          <article key={c.id} className={`sl-scene${c.id === here ? ' here' : ''}`} data-card-id={c.id} onContextMenu={(e) => { const m = wide && cardMenu(c.id); if (m) wide!.onMenu(e, m); }}>
            <header><button className="sl-name" onClick={() => goHome(c.id)} title="Write this scene">{!barks && c.n && <i>{c.n}</i>}<span><b>{c.name || (barks ? 'Barks' : 'No name yet')}</b><small>{barks ? `${c.barks} ${c.barks === 1 ? 'bark' : 'barks'}, outside the path` : c.start ? 'The story starts here' : !c.reached ? 'Nobody gets here yet' : n === 1 ? '1 way leads here' : `${n} ways lead here`}</small></span></button>
              {!barks && <button className="icon-btn" aria-label={c.n ? `Play from scene ${c.n}` : 'Play from the start'} title="Play from here" onClick={() => playFrom(c.id)} data-act="list-play"><Ico d={PLAY} /></button>}</header>
            {c.all.map((x) => {
              const to = x.to;
              return (
                <div key={x.id} className={`sl-exit ${x.kind}`} style={{ marginLeft: x.deep * 16 }}>
                  <button onClick={() => { if (x.id === RUNS_ON) { go(x.to!); return; } place(x.id); openSheet('line', x.id); }} data-exit={x.id}><i>{x.kind === 'choice' ? x.n : x.kind === 'end' ? '■' : '→'}</i><span>{x.kind === 'end' ? x.text || 'Ending' : x.kind === 'go' ? 'Goes on to' : x.text || 'A choice with no words'}{x.if && <u>if</u>}{x.once && <u>once</u>}</span></button>
                  {to ? <button className="sl-to" onClick={() => go(to)} aria-label={`Go to ${nameOf(drawing, to)}`}>→ {drawing.at.get(to)?.name || `Scene ${drawing.at.get(to)?.n}`}</button> : x.kind !== 'end' && (to === null || x.open) ? <button className="sl-to bad" onClick={() => openSheet('line', `${x.id}|to`)}>{to === null ? 'Its scene is gone' : 'Leads to…'}</button> : null}
                </div>
              );
            })}
            {bad.length > 0 && <button className="sl-bad" onClick={() => openSheet('story')}>{bad[0].what}{bad.length > 1 ? ` And ${bad.length - 1} more.` : ''}</button>}
            {!barks && c.n && <button className="sl-add" onClick={() => addChoice(c.id)} data-act="list-choice">Add a choice</button>}
          </article>
        );
      })}
      <div className="btns"><button className="btn primary" onClick={() => addScene()} data-act="list-new">New scene</button><button className="btn" onClick={() => openSheet('things')}>What the game remembers</button></div>
    </div>
  );
}
