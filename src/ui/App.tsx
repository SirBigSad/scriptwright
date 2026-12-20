import { Editor } from '../editor/Editor';
import { Pill } from '../editor/Pill';
import { redo, setDrawer, setView, undo } from './actions';
import { RefDrawer } from '../features/RefDrawer';
import { Series } from '../features/Series';
import { Board } from '../planning/Board';
import { IconCards, IconDrawer, IconMenu, IconPages, IconPen, IconRedo, IconUndo } from './icons';
import { PageView } from './PageView';
import { Panel } from './Panel';
import { Sheets } from './Sheets';
import { useApp } from './state';
import { pauseRead, resumeRead, stopRead, toggleRef } from './tools';

function TopBar() {
  const script = useApp((s) => s.script);
  const layout = useApp((s) => s.layout);
  const caret = useApp((s) => s.caret);
  const blocks = useApp((s) => s.blocks);
  const view = useApp((s) => s.settings.view);
  const saveState = useApp((s) => s.saveState);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const refOpen = useApp((s) => s.refOpen);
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
        <span data-testid="status">Page {label} of {pages}{saveState === 'failed' ? ' · not saved' : saveState === 'dirty' ? ' · saving…' : ' · saved'}</span>
      </div>
      <button className="icon-btn only-wide" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><IconUndo /></button>
      <button className="icon-btn only-wide" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}><IconRedo /></button>
      <button className={`icon-btn${view === 'write' ? ' on' : ''}`} aria-label="Write" title="Write" aria-pressed={view === 'write'} onClick={() => setView('write')} data-act="write"><IconPen /></button>
      <button className={`icon-btn${view === 'pages' ? ' on' : ''}`} aria-label="Page view" title="Page view" aria-pressed={view === 'pages'} onClick={() => setView('pages')} data-act="pages"><IconPages /></button>
      <button className={`icon-btn${view === 'board' ? ' on' : ''}`} aria-label="Cards, beats and outline" title="Cards, beats and outline" aria-pressed={view === 'board'} onClick={() => setView('board')} data-act="board"><IconCards /></button>
      <button className={`icon-btn only-wide${refOpen ? ' on' : ''}`} aria-label="Reference drawer" title="Reference drawer" aria-pressed={refOpen} onClick={toggleRef} data-act="ref"><IconDrawer /></button>
    </div>
  );
}

/** While the table read is going: who is speaking, and pause, go on, stop. */
function ReadBar() {
  const readState = useApp((s) => s.readState);
  const reading = useApp((s) => s.reading);
  const blocks = useApp((s) => s.blocks);
  const i = blocks.findIndex((b) => b.id === reading);
  let who = 'Narrator';
  if (i >= 0 && blocks[i].type === 'dialogue') for (let k = i - 1; k >= 0; k--) if (blocks[k].type === 'character') { who = blocks[k].text.replace(/\s*\(.*$/, ''); break; }
  return (
    <div className="dock">
      <div className="pill readbar" role="toolbar" aria-label="Table read" data-testid="readbar">
        <span className="who">{readState === 'paused' ? 'Paused' : who}</span>
        {readState === 'paused'
          ? <button className="on" onClick={resumeRead} data-act="read-resume">Go on</button>
          : <button onClick={pauseRead} data-act="read-pause">Pause</button>}
        <button onClick={stopRead} data-act="read-stop">Stop</button>
      </div>
    </div>
  );
}

export function App() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.settings.view);
  const drawer = useApp((s) => s.drawer);
  const toast = useApp((s) => s.toast);
  const syncing = useApp((s) => s.syncing);
  const refOpen = useApp((s) => s.refOpen);
  const readState = useApp((s) => s.readState);
  if (!ready) return null;
  return (
    <div className="app">
      <TopBar />
      <div className="body">
        <aside className="side"><Panel /></aside>
        <main className={`main${refOpen ? ' with-ref' : ''}`}>
          <div className="stage">
            <Editor hidden={view !== 'write'} />
            {view === 'pages' && <PageView />}
            {view === 'board' && <Board />}
            {view === 'series' && <Series />}
            {view === 'write' && (readState === 'off' ? <Pill /> : <ReadBar />)}
          </div>
          {refOpen && <RefDrawer />}
        </main>
      </div>
      {drawer && (
        <>
          <div className="scrim" onClick={() => setDrawer(false)} />
          <nav className="drawer" data-testid="drawer"><div style={{ overflowY: 'auto', padding: '6px 8px 24px' }}><Panel /></div></nav>
        </>
      )}
      <Sheets />
      {syncing && <div className="busy" role="status" data-testid="syncing"><div><b>Syncing…</b><span>Reading the repo, merging, and sending what changed.</span></div></div>}
      {toast && <div className="toast" role="status" data-testid="toast">{toast}</div>}
    </div>
  );
}
