// The structure screen: the same script as index cards, as beats, as an outline and as a map.
// Everything here edits the script itself, so a change shows on the page at once and the other way round.
import { Suspense, createContext, lazy, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { profileOf, wordsOf } from '../model/formats';
import type { Beat, Script } from '../model/ast';
import type { SceneRow } from '../model/rules';
import { chapters } from '../model/book';
import { eighths } from '../pagination/paginate';
import type { PageLayout } from '../pagination/paginate';
import { addAct, addBeat, addSceneAfter, editor, goToBlock, moveBeat, moveScene, moveScenes, nudgeScene, openSheet, setBoardTab } from '../ui/actions';
import { IconPlus } from '../ui/icons';
import { app, useApp } from '../ui/state';
import type { BoardTab } from '../ui/state';
import { units } from './structure';
import { useDragSort } from './useDragSort';

// A comic's pages have a small picture on their cards; nothing else ever loads it.
const PageThumb = lazy(() => import('../comic/PageThumb'));
const Grip = () => (
  <span className="grip" data-grip aria-label="Drag to move" role="button">
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
  </span>
);

/** How long each scene is, in printed lines. */
function lengths(scenes: SceneRow[], layout: PageLayout | null, blockIds: string[]): Map<string, number> {
  const out = new Map<string, number>();
  if (!layout) return out;
  for (const s of scenes) {
    let n = 0;
    for (let i = s.i; i < s.end; i++) n += layout.used.get(blockIds[i]) ?? 0;
    out.set(s.id, n);
  }
  return out;
}

function useBoard() {
  const script = useApp((s) => s.script)!;
  const scenes = useApp((s) => s.scenes);
  const layout = useApp((s) => s.layout);
  const blocks = useApp((s) => s.blocks);
  const len = useMemo(() => lengths(scenes, layout, blocks.map((b) => b.id)), [scenes, layout, blocks]);
  const beatOf = useMemo(() => new Map(script.beats.map((b) => [b.id, b])), [script.beats]);
  const P = profileOf(script.format);
  const words = useMemo(() => (P.prose ? new Map(chapters(blocks).map((c) => [c.id, c.words])) : null), [P, blocks]);
  return { words, script, scenes, layout, blocks, len: words ?? len, beatOf, comic: P.id === 'comic', w: wordsOf(P) };
}

/** What the PC workspace adds to the board; a phone has none of it. `here` is the scene the caret is in. */
export interface WideBoard { here: string | null }
export const WideBoardContext = createContext<WideBoard | null>(null);
/** The cards of a PC can be stepped through with the keyboard: the first, or the chosen one, takes the Tab key. */
const wideCard = (w: WideBoard | null, sel: readonly string[], id: string, k: number) => (w
  ? { cls: `${sel.includes(id) ? ' sel' : ''}${w.here === id ? ' here' : ''}`, tab: { tabIndex: (sel.length ? sel[sel.length - 1] === id : k === 0) ? 0 : -1 } }
  : { cls: '', tab: {} });
/** A chosen card takes the others that are chosen along with it. */
const moveCards = (id: string, before: string | null) => { const { cardSel } = app.getState(); if (cardSel.length > 1 && cardSel.includes(id)) moveScenes(cardSel, before); else moveScene(id, before); };

const STATUS = { idea: 'Idea', draft: 'Draft', done: 'Done' } as const;

// ---------- cards ----------
function Cards() {
  const { words, script, scenes, layout, blocks, len, beatOf, comic, w: W } = useBoard();
  const order = useMemo(() => scenes.map((s) => s.id), [scenes]);
  const wide = useContext(WideBoardContext);
  const sel = useApp((s) => s.cardSel);
  const drag = useDragSort(order, moveCards, !!wide);
  if (!scenes.length) return <Empty text={`No ${W.many} yet.`} action={`Add the first ${W.one}`} onAction={() => openSheet('scene', addSceneAfter(null))} />;
  return (
    <div className="cards" onPointerDown={drag.onPointerDown} data-testid="cards">
      {scenes.map((s, k) => {
        const m = script.scenes[s.id], w = wideCard(wide, sel, s.id, k);
        const beat = m?.beatId ? beatOf.get(m.beatId) : undefined;
        const omitted = blocks[s.i]?.omitted;
        return (
          <article key={s.id} {...w.tab} className={`card${drag.cls(s.id)}${omitted ? ' omitted' : ''}${w.cls}`} data-card-id={s.id} aria-label={wide ? `${W.One} ${s.n}: ${s.head || `Untitled ${W.one}`}` : undefined} style={{ '--ribbon': m?.color ?? 'var(--line)' } as React.CSSProperties}>
            <header>
              {s.n !== '' && <span className="no">{s.n}</span>}
              <button className="head" onClick={() => openSheet('scene', s.id)}>{s.head || `Untitled ${W.one}`}</button>
              <Grip />
            </header>
            {comic && <button className="page-thumb" aria-hidden="true" tabIndex={-1} onClick={() => openSheet('scene', s.id)}><Suspense fallback={null}><PageThumb id={s.id} /></Suspense></button>}
            <button className="text" onClick={() => openSheet('scene', s.id)}>{omitted ? (words ? 'Left out' : 'Omitted') : m?.synopsis || s.syn || (wide ? 'Say what happens.' : 'Tap to say what happens.')}</button>
            <footer>
              {words ? <span>{(words.get(s.id) ?? 0).toLocaleString()}{m?.goal ? ` of ${m.goal.toLocaleString()}` : ''} words</span> : <span>{comic ? 'sheet ' : 'p.'}{layout?.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? 1}{comic ? '' : ` · ${eighths(len.get(s.id) ?? 0, layout?.perPage)}`}</span>}
              {(m?.plots ?? []).map((pid) => { const p = script.plots.find((x) => x.id === pid); return p ? <span key={pid} className="tag plot" style={{ '--ribbon': p.color } as React.CSSProperties}><i />{p.name}</span> : null; })}
              {beat && <span className="tag">{beat.title || 'Beat'}</span>}
              {m?.status && <span className={`tag st-${m.status}`}>{STATUS[m.status]}</span>}
              {m?.takes?.length ? <span className="tag">{m.takes.length} {m.takes.length === 1 ? 'take' : 'takes'}</span> : null}
            </footer>
            {words && m?.goal ? <i className="card-goal" style={{ '--done': Math.min(1, (words.get(s.id) ?? 0) / m.goal) } as React.CSSProperties} /> : null}
          </article>
        );
      })}
      <button className="card add" onClick={() => openSheet('scene', addSceneAfter(scenes[scenes.length - 1]?.id ?? null))} data-act="add-scene"><IconPlus />New {W.one}</button>
    </div>
  );
}

// ---------- beats ----------
function Beats() {
  const { words, script, scenes, w: W } = useBoard();
  const order = useMemo(() => script.beats.map((b) => b.id), [script.beats]);
  const wide = useContext(WideBoardContext);
  const sel = useApp((s) => s.cardSel);
  const drag = useDragSort(order, moveBeat, !!wide);
  const linked = (b: Beat) => scenes.filter((s) => script.scenes[s.id]?.beatId === b.id);
  return (
    <>
      <div className="board-actions">
        <button className="btn" onClick={() => openSheet('templates')} data-act="templates">Story templates</button>
        <button className="btn" onClick={() => openSheet('beat', addBeat())} data-act="add-beat">New beat</button>
      </div>
      {!script.beats.length
        ? <Empty text={`Beats are the big moments of the story, before they are ${W.many}. Start from a template or add your own.`} />
        : (
          <div className="cards" onPointerDown={drag.onPointerDown} data-testid="beats">
            {script.beats.map((b, k) => {
              const sc = linked(b), w = wideCard(wide, sel, b.id, k);
              return (
                <article key={b.id} {...w.tab} className={`card beat${drag.cls(b.id)}${w.cls}`} data-card-id={b.id} aria-label={wide ? `Beat ${k + 1}: ${b.title || 'Untitled beat'}` : undefined} style={{ '--ribbon': b.color ?? 'var(--line)' } as React.CSSProperties}>
                  <header>
                    <span className="no">{k + 1}</span>
                    <button className="head" onClick={() => openSheet('beat', b.id)}>{b.title || 'Untitled beat'}</button>
                    <Grip />
                  </header>
                  <button className="text" onClick={() => openSheet('beat', b.id)}>{b.text || (wide ? 'Write this beat.' : 'Tap to write this beat.')}</button>
                  <footer>
                    {b.at !== undefined && <span>about {Math.round(b.at * 100)}%</span>}
                    {sc.map((s) => <button key={s.id} className="tag link" onClick={() => goToBlock(s.id)}>{s.n || !words ? `${W.One} ${s.n}` : s.head}</button>)}
                    {!sc.length && <span>no {W.one} yet</span>}
                  </footer>
                </article>
              );
            })}
          </div>
        )}
    </>
  );
}

// ---------- outline ----------
function Outline() {
  const { words, script, scenes, blocks, layout, comic, w: W } = useBoard();
  const wide = useContext(WideBoardContext);
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const us = units(blocks).filter((u) => u.kind !== 'pre');
  return (
    <>
      <div className="board-actions">
        <button className="btn" onClick={() => { const t = window.prompt(words ? 'Name of the part' : comic ? 'Name of the chapter' : 'Name of the act or sequence', `${W.Act} One`); if (t !== null) addAct(us[0]?.id ?? null, t); }} data-act="add-act">New {W.act}</button>
        <button className="btn" onClick={() => openSheet('scene', addSceneAfter(scenes[scenes.length - 1]?.id ?? null))}>New {W.one}</button>
      </div>
      {!us.length && <Empty text="Nothing to outline yet." />}
      <div className="outline" data-testid="outline">
        {us.map((u, k) => {
          const up = <button className="icon-btn sm" aria-label="Move up" disabled={k === 0} onClick={() => nudgeScene(u.id, -1)}>↑</button>;
          const down = <button className="icon-btn sm" aria-label="Move down" disabled={k === us.length - 1} onClick={() => nudgeScene(u.id, 1)}>↓</button>;
          if (u.kind === 'section') {
            return (
              <div key={u.id} className="ol-row act" data-unit={u.id}>
                <button className="grow" onClick={() => openSheet('scene', u.id)}><b>{blocks[u.from].text || `Untitled ${W.act}`}</b></button>{up}{down}
              </div>
            );
          }
          const s = byId.get(u.id);
          if (!s) return null;
          const m = script.scenes[u.id];
          return (
            <div key={u.id} className={`ol-row${wide?.here === u.id ? ' here' : ''}`} data-unit={u.id} style={{ '--ribbon': m?.color ?? 'transparent' } as React.CSSProperties}>
              {s.n !== '' && <span className="no">{s.n}</span>}
              <button className="grow" onClick={() => openSheet('scene', u.id)}>
                <b>{s.head || `Untitled ${W.one}`}</b>
                <small>{blocks[u.from].omitted ? (words ? 'Left out' : 'Omitted') : m?.synopsis || s.syn || ' '}</small>
              </button>
              <span className="pg">{words ? (words.get(u.id) ?? 0).toLocaleString() : comic ? 'sheet ' : 'p.'}{words ? '' : layout?.pages[(layout.start.get(u.id) ?? 1) - 1]?.label ?? 1}</span>{up}{down}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------- map ----------
function StoryMap() {
  const { words, script, scenes, blocks, len, layout, comic, w: W } = useBoard();
  const total = Math.max(1, [...len.values()].reduce((a, b) => a + b, 0));
  if (!scenes.length) return <Empty text={`The map draws itself once there are ${W.many}.`} />;
  // Where each scene sits along the script, from 0 to 1.
  let run = 0;
  const spans = scenes.map((s) => { const w = (len.get(s.id) ?? 0) / total; const x = run; run += w; return { s, x, w }; });
  const mid = new Map(spans.map((p) => [p.s.id, p.x + p.w / 2]));
  const acts = units(blocks).filter((u) => u.kind === 'section').map((u) => {
    const next = scenes.find((s) => s.i > u.from);
    return { id: u.id, title: blocks[u.from].text, x: next ? spans.find((p) => p.s.id === next.id)!.x : 1 };
  });
  const pages = words ? Math.max(1, total) : layout?.pages.length ?? 1;
  // A book is measured in words, at round numbers of them.
  const by = words ? [500, 1000, 2000, 5000, 10000, 20000, 50000].find((n) => pages / n <= 12) ?? 100000 : 0;
  const ticks = by ? Array.from({ length: Math.floor(pages / by) + 1 }, (_, k) => k * by) : [...new Set(Array.from({ length: Math.min(pages, 12) + 1 }, (_, k) => Math.round((k * pages) / Math.min(pages, 12))))];
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;
  return (
    <div className="map" data-testid="map">
      <p className="hint">Each block is a {W.one}, as wide as {comic ? 'its script is long' : 'it is long'}. Beats sit where their {W.many} are; a hollow beat has no {W.one} yet and sits where the template expects it.</p>
      <div className="map-scroll">
        <div className="map-inner" style={{ minWidth: Math.max(scenes.length * 30, script.beats.length * 46) }}>
          <div className="map-beats">
            {script.beats.map((b: Beat) => {
              const mine = scenes.filter((s) => script.scenes[s.id]?.beatId === b.id);
              const x = mine.length ? mine.reduce((a, s) => a + (mid.get(s.id) ?? 0), 0) / mine.length : b.at ?? 0;
              return (
                <button key={b.id} className={`map-beat${mine.length ? '' : ' hollow'}`} style={{ left: pct(Math.min(0.995, x)), '--ribbon': b.color ?? 'var(--slate)' } as React.CSSProperties}
                  title={b.title} onClick={() => openSheet('beat', b.id)}><i /><span>{b.title || 'Beat'}</span></button>
              );
            })}
          </div>
          <div className="map-acts">
            {acts.map((a) => <span key={a.id} style={{ left: pct(a.x) }}>{a.title}</span>)}
          </div>
          <div className="map-strip">
            {spans.map(({ s, x, w }) => (
              <button key={s.id} className="map-scene" style={{ left: pct(x), width: pct(w), background: script.scenes[s.id]?.color ?? undefined }}
                title={`${s.n ? `${s.n}. ` : ''}${s.head}${words ? `: ${(words.get(s.id) ?? 0).toLocaleString()} words` : ''}`} onClick={() => goToBlock(s.id)} data-scene={s.id}><span>{s.n}</span></button>
            ))}
          </div>
          {script.plots.map((p) => (
            <div key={p.id} className="map-plot" data-plot={p.id}>
              {spans.filter(({ s }) => script.scenes[s.id]?.plots?.includes(p.id)).map(({ s, x, w }) => (
                <button key={s.id} style={{ left: pct(x), width: pct(w), background: p.color }} title={`${p.name}: ${W.one} ${s.n}`} aria-label={`${p.name}: ${W.one} ${s.n}`} onClick={() => openSheet('scene', s.id)} />
              ))}
              <span>{p.name}</span>
            </div>
          ))}
          <div className="map-ruler">
            {ticks.map((t, k) => <span key={k} style={{ left: pct(t / pages) }}>{words ? (t === 0 ? 'words' : t.toLocaleString()) : t === 0 ? 'p.1' : t}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}

function Empty({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return <div className="empty"><p>{text}</p>{action && <button className="btn primary" onClick={onAction}>{action}</button>}</div>;
}

const TABS: { id: BoardTab; label: string }[] = [{ id: 'cards', label: 'Cards' }, { id: 'beats', label: 'Beats' }, { id: 'outline', label: 'Outline' }, { id: 'map', label: 'Map' }];

/** `only` shows one of the four with no tabs (the split view has its own); `tools` stands beside the tabs on a PC. */
export function Board({ only, tools }: { only?: BoardTab; tools?: ReactNode } = {}) {
  const chosen = useApp((s) => s.boardTab);
  const tab = only ?? chosen;
  const script = useApp((s) => s.script) as Script | null;
  if (!script) return null;
  // The page may hold typing the cards have not seen yet.
  void editor;
  const tabs = (
    <div className="seg board-tabs" role="tablist">
      {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setBoardTab(t.id)} data-tab={t.id}>{t.label}</button>)}
    </div>
  );
  return (
    <div className="scroll board" data-testid="board">
      {!only && (tools ? <div className="board-head">{tabs}{tools}</div> : tabs)}
      {tab === 'cards' && <Cards />}
      {tab === 'beats' && <Beats />}
      {tab === 'outline' && <Outline />}
      {tab === 'map' && <StoryMap />}
    </div>
  );
}
