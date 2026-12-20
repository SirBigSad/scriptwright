import { Editor } from '../editor/Editor';
import { Pill } from '../editor/Pill';
import { redo, setDrawer, setView, undo } from './actions';
import { Board } from '../planning/Board';
import { IconCards, IconMenu, IconPages, IconPen, IconRedo, IconUndo } from './icons';
import { PageView } from './PageView';
import { Panel } from './Panel';
import { Sheets } from './Sheets';
import { useApp } from './state';

function TopBar() {
  const script = useApp((s) => s.script);
  const layout = useApp((s) => s.layout);
  const caret = useApp((s) => s.caret);
  const blocks = useApp((s) => s.blocks);
  const view = useApp((s) => s.settings.view);
  const saveState = useApp((s) => s.saveState);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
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
    </div>
  );
}

export function App() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.settings.view);
  const drawer = useApp((s) => s.drawer);
  const toast = useApp((s) => s.toast);
  if (!ready) return null;
  return (
    <div className="app">
      <TopBar />
      <div className="body">
        <aside className="side"><Panel /></aside>
        <main className="main">
          <Editor hidden={view !== 'write'} />
          {view === 'pages' && <PageView />}
          {view === 'board' && <Board />}
          {view === 'write' && <Pill />}
        </main>
      </div>
      {drawer && (
        <>
          <div className="scrim" onClick={() => setDrawer(false)} />
          <nav className="drawer" data-testid="drawer"><div style={{ overflowY: 'auto', padding: '6px 8px 24px' }}><Panel /></div></nav>
        </>
      )}
      <Sheets />
      {toast && <div className="toast" role="status" data-testid="toast">{toast}</div>}
    </div>
  );
}
