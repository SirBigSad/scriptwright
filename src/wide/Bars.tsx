// The two bars of the PC workspace: the top one (what is open, the four views, the panels) and the
// slim one at the foot (where you are, words, saved, zoom).
import { useDeferredValue, useMemo } from 'react';
import { useSprintLeft } from '../features/KitSheets';
import { clock } from '../features/sprint';
import { dayOf, wordCount } from '../features/stats';
import { bookWords, wordsIn } from '../model/book';
import { profileOf } from '../model/formats';
import { openSheet, redo, undo } from '../ui/actions';
import { IconBranch, IconPlay, IconPlanner, IconCards, IconDrawer, IconFind, IconFocus, IconPages, IconPen, IconRedo, IconSeries, IconSide, IconSplit, IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import type { View } from '../ui/state';
import type { CommandId } from './commandList';
import { RUN, show, toggleReference, zoom } from './commands';
import type { Spread } from './layout';
import { useHere, useTip } from './parts';
import { usePlanner } from '../comic/store';
import { setPc, useArranged, useWide } from './store';

const VIEWS: { id: View; label: string; act: string; by: CommandId; icon: React.ReactNode }[] = [
  { id: 'write', label: 'Write', act: 'write', by: 'view-write', icon: <IconPen /> }, { id: 'pages', label: 'Pages', act: 'pages', by: 'view-pages', icon: <IconPages /> },
  { id: 'board', label: 'Board', act: 'board', by: 'view-cards', icon: <IconCards /> }, { id: 'planner', label: 'Planner', act: 'planner', by: 'view-planner', icon: <IconPlanner /> }, { id: 'story', label: 'Branches', act: 'story', by: 'view-story', icon: <IconBranch /> }, { id: 'play', label: 'Play', act: 'view-play', by: 'play-here', icon: <IconPlay /> }, { id: 'series', label: 'Series', act: 'view-series', by: 'view-series', icon: <IconSeries /> },
];

export function Bar() {
  const script = useApp((s) => s.script);
  const view = useApp((s) => s.settings.view), dockTab = useApp((s) => s.settings.pc.dockTab);
  const canUndo = useApp((s) => s.canUndo), canRedo = useApp((s) => s.canRedo);
  const { focus, peek } = useWide();
  const a = useArranged();
  const left = useSprintLeft();
  const tip = useTip();
  if (focus && !peek) return null;
  return (
    <div className={`topbar${focus ? ' over' : ''}`}>
      <div className="tb-left">
        <button className={`tb${a.nav ? ' on' : ''}`} aria-label="Left sidebar" title={tip('nav')} aria-pressed={!!a.nav} onClick={RUN.nav} data-act="nav-toggle"><IconSide /></button>
        <div className="title"><b data-testid="title" title={script?.title}>{script?.title ?? ''}</b><small>{profileOf(script?.format).name}</small></div>
      </div>
      <div className="views" role="group" aria-label="Views">
        {VIEWS.filter((v) => (v.id === 'planner' ? script?.format === 'comic' : v.id === 'story' || v.id === 'play' ? script?.format === 'game' : true)).map((v) => <button key={v.id} className={view === v.id ? 'on' : ''} aria-pressed={view === v.id} title={tip(v.by, v.id === 'write' ? 'Write' : v.id === 'pages' ? (script?.format === 'book' ? 'The pages of the book, facing' : 'The pages as they print') : v.id === 'board' ? 'Cards, beats, outline and map' : v.id === 'planner' ? 'Page planner: each page as its panels' : v.id === 'story' ? 'Branch map: every scene and the ways between them' : v.id === 'play' ? 'Play the story from this scene' : 'Series')} onClick={() => { if (v.id === 'play') { if (view !== 'play') RUN['play-here'](); } else show(v.id); }} data-act={v.act}>{v.icon}<span>{v.label}</span></button>)}
      </div>
      <div className="tb-right">
        {left !== null && <button className="sprint-chip" aria-label={`Writing sprint: ${clock(left)} left. Opens the sprint.`} onClick={() => openSheet('sprint')} data-act="sprint-chip">{clock(left)}</button>}
        {view !== 'write' && <><button className="tb" aria-label="Undo" title={tip('undo')} disabled={!canUndo} onClick={undo}><IconUndo /></button><button className="tb" aria-label="Redo" title={tip('redo')} disabled={!canRedo} onClick={redo}><IconRedo /></button></>}
        <button className="find-any" onClick={RUN.palette} title={tip('palette')} data-act="palette"><IconFind /><span>Find anything</span><kbd>Ctrl+K</kbd></button>
        <button className={`tb${a.split ? ' on' : ''}`} aria-label="Split view" title={tip('split')} aria-pressed={a.split} onClick={RUN.split} data-act="split"><IconSplit /></button>
        <button className={`tb${focus ? ' on' : ''}`} aria-label="Focus mode" title={tip('focus')} aria-pressed={focus} onClick={RUN.focus} data-act="focus"><IconFocus /></button>
        <button className={`tb${a.dock && dockTab === 'ref' ? ' on' : ''}`} aria-label="Reference drawer" title={tip('ref')} aria-pressed={!!a.dock && dockTab === 'ref'} onClick={toggleReference} data-act="ref"><IconRef /></button>
        <button className={`tb${a.dock ? ' on' : ''}`} aria-label="Right sidebar" title={tip('dock')} aria-pressed={!!a.dock} onClick={RUN.dock} data-act="dock"><IconDrawer /></button>
      </div>
    </div>
  );
}
const IconRef = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 6c-2-1.6-4.6-2-8-2v14c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V4c-3.4 0-6 .4-8 2zM12 6v14" /></svg>;

export function Foot() {
  const layout = useApp((s) => s.layout), blocks = useApp((s) => s.blocks), at = useApp((s) => s.caret.i);
  const view = useApp((s) => s.settings.view), pc = useApp((s) => s.settings.pc), goal = useApp((s) => s.settings.goal);
  const saveState = useApp((s) => s.saveState), writing = useApp((s) => s.writing), days = useApp((s) => s.days);
  const format = useApp((s) => s.script?.format);
  const { k, scenes } = useHere();
  const { fit, focus } = useWide();
  const plan = usePlanner((s) => s.zoom);
  const tip = useTip();
  const P = profileOf(format), [one, many] = P.unit, comic = P.id === 'comic', game = P.id === 'game', book = P.id === 'book';
  const target = useApp((s) => s.script?.book?.goal), settled = useDeferredValue(blocks), words = useMemo(() => (book ? bookWords(settled) : wordCount(settled)), [settled, book]);
  const here = book && scenes[k] ? scenes[k] : null, mine = useMemo(() => { let n = 0; if (here) for (let i = here.i + 1; i < Math.min(here.end, settled.length); i++) n += wordsIn(settled[i]); return n; }, [settled, here]);
  if (focus) return null;
  let page = 1;
  if (layout) for (let i = Math.min(at, blocks.length - 1); i >= 0; i--) { const p = layout.start.get(blocks[i].id); if (p) { page = p; break; } }
  const type = blocks[Math.min(at, blocks.length - 1)]?.type;
  const today = days[dayOf(new Date())] ?? 0;
  const kind = !type ? '' : type === 'note' ? 'Note' : type === 'synopsis' ? 'Summary line' : type === 'pageBreak' ? 'Page break' : P.el[type].name;
  const percent = view === 'planner' ? plan : view === 'pages' ? fit.percent : view === 'board' ? Math.round((pc.card / 250) * 100) : pc.zoom;
  const usual = view === 'pages' ? pc.pageZoom === 0 : percent === 100;
  const spreadOn: Spread = fit.cols > 1 ? 'two' : 'one';
  return (
    <footer className="foot">
      <span className="status" data-testid="status">{book ? <button className="pg" onClick={() => openSheet('target')} title="Book target" data-act="foot-target">{target ? <><i className="meter" style={{ '--done': Math.min(1, words / target) } as React.CSSProperties} />{words.toLocaleString()} of {target.toLocaleString()} words</> : `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`}</button> : <span className="pg"><span className="pw">Page </span>{layout?.pages[page - 1]?.label ?? '1'} of {layout?.pages.length ?? 1}</span>}<span className="sv">{saveState === 'failed' ? ' · not saved' : saveState === 'dirty' || writing > 0 ? ' · saving…' : ' · saved'}</span></span>
      {scenes.length > 0 && <button onClick={RUN.goto} title={tip('goto')} data-testid="foot-scene">{k < 0 ? `${scenes.length} ${scenes.length === 1 ? one : many}` : game && !scenes[k].n ? 'Barks' : book ? (scenes[k].n ? `Chapter ${scenes[k].n} of ${[...scenes].reverse().find((s) => s.n)?.n}` : scenes[k].head) : `${comic ? 'Comic page' : one.replace(/^./, (c) => c.toUpperCase())} ${comic ? scenes[k].n : k + 1} of ${comic ? scenes[scenes.length - 1].n.split('–').pop() : game ? scenes.filter((s) => s.n).length : scenes.length}`}</button>}
      {view === 'write' && <span className="soft" data-testid="foot-kind">{kind}</span>}
      <span className="gap" />
      {(!book || here) && <span className="soft" data-testid="foot-words">{(book ? mine : words).toLocaleString()} {(book ? mine : words) === 1 ? 'word' : 'words'}{book ? ' here' : ''}</span>}
      <button onClick={() => openSheet('goals')} title="Writing goals" data-testid="foot-today">{goal ? <><i className="meter" style={{ '--done': Math.min(1, today / goal) } as React.CSSProperties} />{today.toLocaleString()} of {goal.toLocaleString()} today</> : `${today.toLocaleString()} today`}</button>
      {view === 'pages' && (
        <span className="mini-seg" role="group" aria-label="Pages side by side">
          <button aria-pressed={spreadOn === 'one'} className={spreadOn === 'one' ? 'on' : ''} onClick={() => setPc({ spread: 'one' })} data-act="spread-one">One page</button>
          <button aria-pressed={spreadOn === 'two'} className={spreadOn === 'two' ? 'on' : ''} onClick={() => setPc({ spread: 'two' })} data-act="spread-two">Two pages</button>
        </span>
      )}
      {view !== 'series' && view !== 'story' && view !== 'play' && (
        <span className="zoom" role="group" aria-label="Zoom">
          <button aria-label="Smaller" title={tip('zoom-out')} onClick={() => zoom(-1)} data-act="zoom-out">−</button>
          <button className="pc-num" title={`${view === 'planner' ? 'Fit the page to the window' : view === 'pages' ? 'Fit the pages to the window' : 'Back to the usual size'} (Ctrl+0)`} disabled={usual} onClick={() => { zoom(0); if (view === 'pages') setPc({ spread: 'auto' }); }} data-act="zoom-reset" data-testid="zoom">{percent}%</button>
          <button aria-label="Larger" title={tip('zoom-in')} onClick={() => zoom(1)} data-act="zoom-in">+</button>
        </span>
      )}
    </footer>
  );
}
