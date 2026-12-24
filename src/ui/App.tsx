import { Editor } from '../editor/Editor';
import { Pill } from '../editor/Pill';
import { Component, Suspense, lazy, useEffect } from 'react';
import type { ReactNode } from 'react';
import { useSideRoom, useWideUi, wideNow } from '../wide/load';
import { bookWords } from '../model/book';
import { openSheet, redo, setDrawer, setView, undo } from './actions';
import { LockScreen, useSprintLeft } from '../features/KitSheets';
import { RefDrawer } from '../features/RefDrawer';
import { clock } from '../features/sprint';
import { Series } from '../features/Series';
import { Board } from '../planning/Board';
import { IconBranch, IconPlanner, IconCards, IconDrawer, IconMenu, IconPages, IconPen, IconRedo, IconUndo } from './icons';
import { PageView } from './PageView';
import { Panel } from './Panel';
import { Sheets } from './Sheets';
import { app, useApp } from './state';
import { pauseRead, resumeRead, stopRead, toggleRef } from './tools';

// The guides are fetched only when one is asked for or offered.
// The page planner of a graphic novel, too: nobody else ever loads it.
const Planner = lazy(() => import('../comic/Planner'));
// The branch map and the play-through of a game script, and the row of chips over its line buttons.
const StoryMap = lazy(() => import('../game/Map'));
const Play = lazy(() => import('../game/Play'));
// The pages of a book: facing, as they are printed.
const BookPages = lazy(() => import('../book/PagesView'));
const Coach = lazy(() => import('../guide/Coach'));

function TopBar() {
  const script = useApp((s) => s.script);
  const layout = useApp((s) => s.layout);
  const caret = useApp((s) => s.caret);
  const blocks = useApp((s) => s.blocks);
  const view = useApp((s) => s.settings.view);
  const saveState = useApp((s) => s.saveState);
  const writing = useApp((s) => s.writing);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const refOpen = useApp((s) => s.refOpen);
  const left = useSprintLeft();
  const pages = layout?.pages.length ?? 1;
  // The page the caret is on: the page of the nearest printed block at or before it.
  let page = 1;
  if (layout) for (let i = Math.min(caret.i, blocks.length - 1); i >= 0; i--) {
    const p = layout.start.get(blocks[i].id);
    if (p) { page = p; break; }
  }
  const label = layout?.pages[page - 1]?.label ?? '1';
  return (
    <div className="topbar">
      <button className="icon-btn only-narrow" aria-label="Menu" onClick={() => setDrawer(true)} data-act="menu"><IconMenu /></button>
      <div className="title">
        <b data-testid="title">{script?.title ?? ''}</b>
        {/* Two parts, so on a narrow screen with large text the page count gives way and "saved" is always whole. */}
        <span className="status" data-testid="status">{script?.format === 'book' ? <span className="pg">{bookWords(blocks).toLocaleString()}{script.book?.goal ? ` of ${script.book.goal.toLocaleString()}` : ''}<span className="pw"> words</span></span> : <span className="pg"><span className="pw">Page </span>{label} of {pages}</span>}<span className="sv">{saveState === 'failed' ? ' · not saved' : saveState === 'dirty' || writing > 0 ? ' · saving…' : ' · saved'}</span></span>
      </div>
      {left !== null && <button className="sprint-chip" aria-label={`Writing sprint: ${clock(left)} left. Opens the sprint.`} onClick={() => openSheet('sprint')} data-act="sprint-chip">{clock(left)}</button>}
      <button className="icon-btn only-wide" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><IconUndo /></button>
      <button className="icon-btn only-wide" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}><IconRedo /></button>
      <button className={`icon-btn${view === 'write' ? ' on' : ''}`} aria-label="Write" title="Write" aria-pressed={view === 'write'} onClick={() => setView('write')} data-act="write"><IconPen /></button>
      <button className={`icon-btn${view === 'pages' ? ' on' : ''}`} aria-label="Page view" title="Page view" aria-pressed={view === 'pages'} onClick={() => setView('pages')} data-act="pages"><IconPages /></button>
      <button className={`icon-btn${view === 'board' ? ' on' : ''}`} aria-label="Cards, beats and outline" title="Cards, beats and outline" aria-pressed={view === 'board'} onClick={() => setView('board')} data-act="board"><IconCards /></button>
      {script?.format === 'comic' && <button className={`icon-btn${view === 'planner' ? ' on' : ''}`} aria-label="Page planner" title="Page planner" aria-pressed={view === 'planner'} onClick={() => setView('planner')} data-act="planner"><IconPlanner /></button>}
      {script?.format === 'game' && <button className={`icon-btn${view === 'story' || view === 'play' ? ' on' : ''}`} aria-label="Branch map" title="Branch map" aria-pressed={view === 'story'} onClick={() => setView('story')} data-act="story"><IconBranch /></button>}
      <button className={`icon-btn only-wide${refOpen ? ' on' : ''}`} aria-label="Reference drawer" title="Reference drawer" aria-pressed={refOpen} onClick={toggleRef} data-act="ref"><IconDrawer /></button>
    </div>
  );
}

/** While the table read is going: who is speaking, and pause, go on, stop. */
function ReadBar() {
  const readState = useApp((s) => s.readState);
  const reading = useApp((s) => s.reading);
  const blocks = useApp((s) => s.blocks);
  const book = useApp((s) => s.script?.format === 'book');
  const i = blocks.findIndex((b) => b.id === reading);
  let who = 'Narrator';
  if (i >= 0 && blocks[i].type === 'dialogue') for (let k = i - 1; k >= 0; k--) if (blocks[k].type === 'character') { who = blocks[k].text.replace(/\s*\(.*$/, ''); break; }
  return (
    <div className="dock">
      <div className="pill readbar" role="toolbar" aria-label={book ? 'Read aloud' : 'Table read'} data-testid="readbar">
        <span className="who">{readState === 'paused' ? 'Paused' : book ? 'Reading' : who}</span>
        {readState === 'paused'
          ? <button className="on" onClick={resumeRead} data-act="read-resume">Go on</button>
          : <button onClick={pauseRead} data-act="read-pause">Pause</button>}
        <button onClick={stopRead} data-act="read-stop">Stop</button>
      </div>
    </div>
  );
}

/** If a screen breaks while drawing, the writing is still saved: say so, write it in the diary, and offer a way back. */
class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="broken" role="alert">
        <h2>Something went wrong on this screen</h2>
        <p>Your writing is saved on this device. What happened is written under Problems, in the menu.</p>
        <button className="btn primary" onClick={() => window.location.reload()}>Open Scriptwright again</button>
      </div>
    );
  }
}

export function App() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (wideNow()) return; // the PC workspace has every shortcut in one list (src/wide/commandList.ts)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); if (!app.getState().locked) openSheet('find'); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return <Guard><Shell /></Guard>;
}

function Shell() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.settings.view);
  const drawer = useApp((s) => s.drawer);
  const toast = useApp((s) => s.toast);
  const syncing = useApp((s) => s.syncing), mergingFile = useApp((s) => s.mergingFile);
  const refOpen = useApp((s) => s.refOpen);
  const zoom = useApp((s) => s.settings.pc.zoom);
  const readState = useApp((s) => s.readState);
  const locked = useApp((s) => s.locked);
  const coach = useApp((s) => !!s.coach);
  // The PC workspace, in a wide window: bars and panels round the same page. The Editor keeps its
  // place in this tree when a window is made wide or narrow, so nothing typed is ever loaded again.
  const wide = useWideUi(), room = useSideRoom(), book = useApp((s) => s.script?.format === 'book');
  if (!ready) return null;
  return (
    <>
    {/* While locked, everything behind the lock screen is out of reach of taps, keys and screen readers. */}
    <div className={`app${wide ? ' pc' : ''}${book ? ' is-book' : ''}`} inert={locked}>
      {wide ? <wide.Bar /> : <TopBar />}
      <div className="body">
        {wide ? <wide.Side /> : room ? <aside className="side"><Panel /></aside> : null}
        <main className={`main${refOpen && !wide ? ' with-ref' : ''}`}>
          <div className="halves">
            <div className="stage">
              {coach && !locked ? <Suspense fallback={null}><Coach /></Suspense> : null}
              {wide && <wide.Welcome />}
              <Editor hidden={view !== 'write'} zoom={wide ? zoom / 100 : undefined} />
              {view === 'pages' && (wide ? <wide.PagesArea /> : book ? <Suspense fallback={null}><BookPages /></Suspense> : <PageView />)}
              {view === 'board' && (wide ? <wide.BoardArea /> : <Board />)}
              {view === 'planner' && <Suspense fallback={null}>{wide ? <wide.PlannerArea /> : <Planner />}</Suspense>}
              {view === 'story' && <Suspense fallback={null}>{wide ? <wide.StoryArea /> : <StoryMap />}</Suspense>}
              {view === 'play' && <Suspense fallback={null}><Play /></Suspense>}
              {view === 'series' && <Series />}
              {view === 'write' && (readState === 'off' ? <Pill wide={!!wide} /> : <ReadBar />)}
            </div>
            {wide && <wide.SidePane />}
          </div>
          {wide ? <wide.Dock /> : refOpen && <RefDrawer />}
        </main>
      </div>
      {wide && <wide.Foot />}
      {drawer && !wide && (
        <>
          <div className="scrim" onClick={() => setDrawer(false)} />
          <nav className="drawer" data-testid="drawer"><div style={{ overflowY: 'auto', padding: '6px 8px 24px' }}><Panel /></div></nav>
        </>
      )}
      <Sheets />
      {wide && <wide.Over />}
      {syncing && <div className="busy" role="status" data-testid="syncing"><div><b>{mergingFile ? 'One moment…' : 'Syncing…'}</b><span>{mergingFile ? 'Putting what came in together with what is here.' : 'Reading the repo, merging, and sending what changed.'}</span></div></div>}
      {toast && !locked && <div className="toast" role="status" data-testid="toast">{toast}</div>}
    </div>
    {locked && <LockScreen />}
    {toast && locked && <div className="toast" role="status" data-testid="toast">{toast}</div>}
    </>
  );
}
