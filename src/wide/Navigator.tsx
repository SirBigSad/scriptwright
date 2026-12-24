// The left side of the PC workspace: a rail with Scenes, Scripts and Tools, and the panel of the one
// chosen. All three panels stay in the page (the other two hidden), so their places are kept.
import { Suspense, lazy, memo, useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '../platform';
import type { SceneMeta } from '../model/ast';
import { GUIDED, profileOf, wordsOf } from '../model/formats';
import { backupDue } from '../features/stats';
import { useDragSort } from '../planning/useDragSort';
import { addAct, addSceneAfter, moveScene, openScript, openSheet, pickAndImport, removeScript, setView } from '../ui/actions';
import { IconBranch, IconPlay, IconBug, IconCast, IconCheck, IconClock, IconClose, IconCompare, IconDesk, IconDrawer, IconExport, IconFind, IconGoal, IconGoto, IconHelp, IconList, IconLock, IconLook, IconMic, IconNote, IconOpen, IconPages, IconPlot, IconPlus, IconRadar, IconReport, IconScript, IconSeries, IconSettings, IconSnap, IconSync, IconTitle, IconTools, IconTrash, IconVoice } from '../ui/icons';
import { openRelease, updateFound } from '../ui/kit';
import { BOOK_NAMES, NOT_FOR_BOOKS } from '../model/bookwords';
import { useApp } from '../ui/state';
import type { Sheet } from '../ui/state';
import { RUN, goScene, show, toggleReference } from './commands';
import type { CommandId } from './commandList';
import type { NavTab } from './layout';
import { sceneMenu, scriptMenu } from './menus';
import { filterRows, hereOf, navRows } from './outline';
import type { NavRow } from './outline';
import { useBeside, Keys, Splitter, stepList, useTip } from './parts';
import { setPc, useArranged, useWide } from './store';

const PageThumb = lazy(() => import('../comic/PageThumb'));
const STATUS = { idea: 'Idea', draft: 'Draft', done: 'Done' } as const;
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** Opens the right-button menu at the mouse, or under the thing itself when the Menu key asked for it. */
export function openMenu(e: React.MouseEvent, menu: ReturnType<typeof sceneMenu>): void {
  // Shift with the right button is left to the browser's own menu.
  if (e.shiftKey || !menu?.items.length) return;
  e.preventDefault();
  const r = (e.target as HTMLElement).getBoundingClientRect();
  useWide.setState({ menu: { ...menu, x: e.clientX || r.left + 16, y: e.clientY || r.bottom } });
}

type SceneNav = Extract<NavRow, { kind: 'scene' }>;
/** The rows are worked out afresh after every letter; only the one that says something else is drawn again. */
function sameRow(a: { r: SceneNav }, b: { r: SceneNav }): boolean {
  const x = a.r, y = b.r, rest = b as unknown as Record<string, unknown>;
  return Object.entries(a).every(([k, v]) => k === 'r' || Object.is(v, rest[k]))
    && x.id === y.id && x.words === y.words && x.n === y.n && x.head === y.head && x.syn === y.syn && x.page === y.page && x.length === y.length && x.omitted === y.omitted
    && x.panels.length === y.panels.length && x.panels.every((p, i) => p.id === y.panels[i].id && p.n === y.panels[i].n && p.text === y.panels[i].text);
}
const SceneRowView = memo(function SceneRowView({ r, m, on, panel, cls, auto, comic, none }: { r: SceneNav; m?: SceneMeta; on: boolean; /** The panel the caret is in, when this is its page. */ panel: string | null; cls: string; auto: boolean; comic: boolean; none: string }) {
  const line = m?.synopsis || r.syn;
  // A counted heading ("PAGE THREE") says nothing the number does not: the page's own summary stands there instead.
  const main = auto ? line || r.panels[0]?.text || none : r.head || none;
  return (
    <div className={`nv-scene${on ? ' on' : ''}${r.omitted ? ' omitted' : ''}${cls}`} data-card-id={r.id} style={{ '--ribbon': m?.color ?? 'transparent' } as React.CSSProperties}>
      <button className="nv-row" onClick={() => goScene(r.id)} aria-current={on ? 'true' : undefined} data-nav={r.id} title={auto ? undefined : line || undefined}>
        <span className="n">{r.n}</span>
        {comic && <span className="page-thumb"><Suspense fallback={null}><PageThumb id={r.id} /></Suspense></span>}
        <span className="grow"><b>{main}</b><small>{r.length}{m?.goal && r.words !== undefined ? ` of ${m.goal.toLocaleString()}` : ''}{r.words !== undefined ? (r.words === 1 && !m?.goal ? ' word' : ' words') : ''}{m?.status ? ` · ${STATUS[m.status]}` : ''}{r.omitted ? (r.words !== undefined ? ' · Left out' : ' · Omitted') : ''}</small>{m?.goal && r.words !== undefined ? <i className="nv-goal" style={{ '--done': Math.min(1, r.words / m.goal) } as React.CSSProperties} /> : null}</span>
        {!auto && r.page && <span className="pg" title={`Starts on page ${r.page}`}>p. {r.page}</span>}
      </button>
      {on && r.panels.length > 0 && (
        <div className="nv-panels">
          {r.panels.map((p) => <button key={p.id} className={`nv-panel${panel === p.id ? ' on' : ''}`} onClick={() => goScene(p.id)} data-nav={p.id}><span className="n">{p.n}</span><span className="grow">{p.text || (comic ? 'Nothing described yet' : 'No words yet')}</span></button>)}
        </div>
      )}
    </div>
  );
}, sameRow);

function Scenes({ hidden }: { hidden: boolean }) {
  const { script, blocks, scenes, layout, at } = useBeside();
  const [q, setQ] = useState('');
  const P = profileOf(script?.format), [one, many] = P.unit;
  const rows = useMemo(() => navRows(blocks, scenes, layout, profileOf(script?.format)), [blocks, scenes, layout, script?.format]);
  const shown = useMemo(() => filterRows(rows, q, (id) => script?.scenes[id]?.synopsis ?? ''), [rows, q, script?.scenes]);
  const here = useMemo(() => hereOf(rows, at), [rows, at]);
  const order = useMemo(() => shown.map((r) => r.id), [shown]);
  const drag = useDragSort(order, moveScene, !q);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hidden) box.current?.querySelector('.nv-panel.on, .nv-scene.on > .nv-row')?.scrollIntoView({ block: 'nearest' });
  }, [here.scene, here.panel, hidden]);
  const count = scenes.length;
  return (
    <section className="nv" id="nav-scenes" role="tabpanel" aria-label={cap(many)} hidden={hidden}>
      <header className="nv-head"><h2>{cap(many)}</h2><span>{count}</span>
        <button className="tiny" title={`New ${one} after this one (Ctrl+Shift+Enter)`} aria-label={`New ${one}`} onClick={() => goScene(addSceneAfter(here.scene))} data-act="nav-add"><IconPlus /></button>
      </header>
      <div className="nv-filter">
        <IconFind />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${many}`} aria-label={`Filter ${many}`} data-testid="nav-filter"
          onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } if (e.key === 'Enter' && shown[0]) goScene(shown[0].id); if (e.key === 'ArrowDown') { e.preventDefault(); box.current?.querySelector<HTMLElement>('.nv-row')?.focus(); } }} />
        {q && <button className="tiny" aria-label="Clear the filter" onClick={() => setQ('')}><IconClose /></button>}
      </div>
      <div className="nv-list scroll" ref={box} data-testid="scene-list" onPointerDown={drag.onPointerDown} onKeyDown={(e) => stepList(e, '.nv-row, .nv-panel, .nv-act')}
        onContextMenu={(e) => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-card-id]')?.dataset.cardId; if (id) openMenu(e, sceneMenu([id])); }}>
        {rows.length === 0 && <p className="nv-none">{P.prose ? 'No chapters yet. The + above makes one, and so does the word Chapter on a line of its own.' : P.auto.scene ? `No ${many} yet.` : `No scenes yet. Start a line with ${P.intExt ? 'INT. or EXT.' : 'the kind Scene'}`}</p>}
        {rows.length > 0 && shown.length === 0 && <p className="nv-none">Nothing matches “{q}”.</p>}
        {shown.map((r) => (r.kind === 'act'
          ? <button key={r.id} className={`nv-act${drag.cls(r.id)}`} data-card-id={r.id} onClick={() => goScene(r.id)}>{r.title}</button>
          : <SceneRowView key={r.id} r={r} m={script?.scenes[r.id]} on={here.scene === r.id} panel={here.scene === r.id ? here.panel : null} cls={drag.cls(r.id)} auto={!!P.auto.scene && P.id !== 'game' && !P.prose} comic={P.id === 'comic'} none={!!P.auto.scene && P.id !== 'game' && !P.prose ? `Empty ${one}` : `Untitled ${one}`} />))}
      </div>
      <footer className="nv-foot"><button className="quiet" onClick={() => addAct(here.scene, '')} data-act="nav-act"><IconPlus />{P.prose ? 'New part before this chapter' : `${wordsOf(P).Act} line before this ${one}`}</button></footer>
    </section>
  );
}

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
function Scripts({ hidden }: { hidden: boolean }) {
  const list = useApp((s) => s.list);
  const open = useApp((s) => s.script?.id);
  const view = useApp((s) => s.settings.view), books = list.some((m) => m.format === 'book');
  return (
    <section className="nv" id="nav-scripts" role="tabpanel" aria-label={books ? 'Scripts and books' : 'Scripts'} hidden={hidden}>
      <header className="nv-head"><h2>{books ? 'Scripts and books' : 'Scripts'}</h2><span>{list.length}</span></header>
      <div className="nv-actions">
        <button className="row" onClick={() => openSheet('new')} data-act="new"><IconPlus /><b className="grow">New script or book</b><Keys id="new" /></button>
        <button className="row" onClick={() => void pickAndImport()} data-act="import"><IconOpen /><b className="grow">Open a file</b><Keys id="open" /></button>
        <button className={`row${view === 'series' ? ' on' : ''}`} onClick={() => setView('series')} data-act="series"><IconSeries /><b className="grow">Series</b><Keys id="view-series" /></button>
      </div>
      <div className="nv-list scroll" data-testid="script-list" onKeyDown={(e) => stepList(e, 'button.row')}>
        {list.map((m) => (
          <div key={m.id} className={`nv-script${m.id === open ? ' on' : ''}`} onContextMenu={(e) => openMenu(e, scriptMenu(m.id))}>
            <button className="row" onClick={() => void openScript(m.id)} aria-current={m.id === open ? 'true' : undefined}>
              <span className="grow"><b>{m.title}</b><small>{m.scenes} {profileOf(m.format).unit[m.scenes === 1 ? 0 : 1]} · {m.words.toLocaleString()} words · {when(m.updatedAt)}</small></span>
            </button>
            <button className="tiny" aria-label={`Delete ${m.title}`} title="Move to the bin"
              onClick={async () => { if (await platform().ask(`Move “${m.title}” to the bin? It waits there for 30 days (Settings, Bin).`)) void removeScript(m.id); }}><IconTrash /></button>
          </div>
        ))}
      </div>
      <p className="nv-none low">A file dropped anywhere on the window opens too.</p>
    </section>
  );
}

function Tools({ hidden }: { hidden: boolean }) {
  const P = profileOf(useApp((s) => s.script?.format));
  const cards = useApp((s) => Object.keys(s.script?.cast ?? {}).length);
  const plots = useApp((s) => s.script?.plots.length ?? 0);
  const things = useApp((s) => s.script?.game?.vars.length ?? 0);
  const kept = useApp((s) => s.keptCount);
  const snags = useApp((s) => s.diaryCount);
  const settings = useApp((s) => s.settings);
  const hasPin = useApp((s) => s.hasPin);
  const bin = useApp((s) => s.binCount);
  const sprinting = useApp((s) => !!s.sprint);
  const found = updateFound();
  const stale = backupDue({ ...settings, backupAsked: null }, Date.now());
  const tip = useTip();
  const B = P.id === 'book', target = useApp((s) => s.script?.book?.goal);
  const row = (id: CommandId, act: string | undefined, name: string, icon: React.ReactNode, sheet: Exclude<Sheet, null> | (() => void), about: string, more: { says?: string; test?: string } = {}) => (B && NOT_FOR_BOOKS.has(id) ? null : <button key={id} className="row" title={`${B ? BOOK_NAMES[id]?.about?.concat('.') ?? about : about}${tip(id, '').trim() ? ` ${tip(id, '').trim()}` : ''}`} onClick={() => (typeof sheet === 'function' ? sheet() : openSheet(sheet))} data-act={act}>
      {icon}<b className="grow">{B && id !== 'look' ? BOOK_NAMES[id]?.name ?? name : name}</b>{more.says !== undefined && <small data-testid={more.test}>{more.says}</small>}<Keys id={id} />
    </button>);
  return (
    <section className="nv" id="nav-tools" role="tabpanel" aria-label="Tools" hidden={hidden}>
      <header className="nv-head"><h2>Tools</h2></header>
      <div className="nv-list scroll" onKeyDown={(e) => stepList(e, 'button.row')}>
        <h3>This {B ? 'book' : 'script'}</h3>
        {B && row('novel-target', 'target', 'Book target', <IconGoal />, 'target', '', { says: target ? target.toLocaleString() : undefined })}
        {B && row('novel-matter', 'matter', 'Before and after the story', <IconPages />, 'matter', '')}
        {row('title', 'title-page', 'Title page', <IconTitle />, 'title', 'Title, author and contact.')}
        {P.id === 'stage' && row('front', 'front', 'Cast, place and time', <IconCast />, 'front', 'The page after the title page.')}
        {row('export', 'export', 'Export', <IconExport />, 'files', P.id === 'game' ? 'PDF, Word, recording script, Excel, Ink, Yarn Spinner.' : 'PDF, Final Draft, Fountain, Word, web page.')}
        {row('look', 'look', 'Look', <IconLook />, 'look', 'Paper, text size, format, focus fade, typewriter.')}
        {row('find', 'find', 'Find and replace', <IconFind />, 'find', 'Words, or a character’s name everywhere.')}
        {row('goto', 'marks', 'Go to, bookmarks, notes', <IconGoto />, 'marks', 'A scene, a page, a kept place, every note.')}
        {row('snapshots', 'snapshots', 'Snapshots', <IconSnap />, 'snapshots', 'Keep a copy, go back to an earlier one.')}
        {row('compare', 'compare', 'Compare drafts', <IconCompare />, 'compare', 'What changed since a snapshot or a file.')}
        {row('production', 'production', 'Revisions and locks', <IconLock />, 'production', 'Colours, * marks, locked numbers and pages.')}
        <h3>Story</h3>
        {row('cast', 'cast', 'Characters', <IconCast />, 'cast', 'A card for each: goal, conflict, voice.', { says: cards ? `${cards}` : undefined })}
        {row('plots', 'plots', 'Plotlines', <IconPlot />, 'plots', 'The A, B and C stories.', { says: plots ? `${plots}` : undefined })}
        {row('radar', 'radar', 'Continuity', <IconRadar />, 'radar', 'First appearances, days, callbacks.')}
        {row('reports', 'reports', 'Reports', <IconReport />, 'reports', 'Who speaks, where, and a scene list.')}
        {row('check', 'check', 'Check the format', <IconCheck />, 'check', 'Slips a reader would trip on.')}
        {P.id === 'game' && <>
          <h3>The game</h3>
          {row('view-story', 'map', 'Branch map', <IconBranch />, () => show('story'), 'Every scene, and the choices between them.')}
          {row('play-start', 'play', 'Play the story', <IconPlay />, RUN['play-start'], 'Read it as the player will, choice by choice.')}
          {row('story-things', 'things', 'What the game remembers', <IconGoto />, 'things', 'Has the key, coins, a name.', { says: things ? `${things}` : undefined })}
          {row('story-check', 'story-check', 'Check the story', <IconCheck />, 'story', 'Dead ends, lost scenes, broken links.')}
        </>}
        {!B && <h3>Making it</h3>}
        {row('breakdown', 'breakdown', 'Breakdown', <IconList />, 'breakdown', 'Props, wardrobe, vehicles, by scene.')}
        {row('desk', 'desk', 'Pitch and production', <IconDesk />, 'desk', 'Pitch page, reader’s copy, sides, stripboard, call sheets.')}
        {row('timing', 'timing', 'Timing', <IconClock />, 'timing', 'Running time and a stopwatch.')}
        <h3>Writing</h3>
        {row('goals', 'goals', 'Writing goals', <IconGoal />, 'goals', 'Words today and your streak.')}
        {row('sprint', 'sprint', 'Writing sprint', <IconClock />, 'sprint', 'Write against the clock.', { says: sprinting ? 'One is running' : undefined })}
        {row('scratch', 'scratch', 'Scratchpad', <IconNote />, 'scratch', 'Ideas, typed or written by hand.')}
        {row('ref', 'ref-toggle', 'Reference', <IconDrawer />, toggleReference, 'Notes, bible, beats and takes beside the page.')}
        {row('read', 'read', 'Table read', <IconVoice />, 'read', 'Hear it in different voices.')}
        {row('dictate', 'dictate', 'Dictate', <IconMic />, 'dictate', 'Speak lines into the script.')}
        <h3>The app</h3>
        {found && <button className="row" onClick={openRelease} data-act="update-row"><IconExport /><b className="grow">Build {found.build} is out</b></button>}
        {row('sync', 'sync', 'Sync and backup', <IconSync />, 'sync', 'Phone and PC, backup files.', { says: [kept ? `${kept} kept ${kept === 1 ? 'copy' : 'copies'}` : '', stale !== null ? `No backup for ${stale} days` : ''].filter(Boolean).join(' · '), test: 'sync-row' })}
        {row('settings', 'settings', 'Settings', <IconSettings />, 'settings', 'Lock, backups, bin, text shortcuts.', { says: [hasPin ? 'Lock on' : '', bin ? `${bin} in the bin` : ''].filter(Boolean).join(' · '), test: 'settings-row' })}
        {row('keys', 'keys', 'Keyboard shortcuts', <IconList />, 'keys', 'All of them on one sheet.')}
        {GUIDED.includes(P.id) && row('guide', 'guide', 'How this format works', <IconHelp />, () => openSheet('guide', P.id), `${P.name}: a real page with every part explained.`)}
        {row('help', 'help', 'Help', <IconHelp />, 'help', 'How everything works.')}
        {row('diary', 'diary', 'Problems', <IconBug />, 'diary', 'What went wrong, if anything did.', { says: snags ? `${snags} written down` : 'None written down' })}
      </div>
    </section>
  );
}

export function Side() {
  const { nav } = useArranged();
  const tab = useApp((s) => s.settings.pc.navTab);
  const format = useApp((s) => s.script?.format);
  const stale = useApp((s) => s.settings), focus = useWide((s) => s.focus);
  const kept = useApp((s) => s.keptCount);
  const due = kept > 0 || backupDue({ ...stale, backupAsked: null }, Date.now()) !== null;
  const tabs: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'scenes', label: cap(profileOf(format).unit[1]), icon: <IconList /> }, { id: 'scripts', label: format === 'book' ? 'Books' : 'Scripts', icon: <IconScript /> }, { id: 'tools', label: 'Tools', icon: <IconTools /> },
  ];
  return (
    <>
      <aside className="side" hidden={focus} style={{ '--nav': `${nav}px` } as React.CSSProperties} aria-label="Sidebar">
        <div className="rail">
          <div role="tablist" aria-orientation="vertical" aria-label="Sidebar">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={!!nav && tab === t.id} aria-controls={`nav-${t.id}`} className={nav && tab === t.id ? 'on' : ''} title={nav && tab === t.id ? 'Hide the sidebar (Ctrl+\\)' : t.label}
                onClick={() => setPc(nav && tab === t.id ? { nav: false } : { nav: true, navTab: t.id, last: 'nav' })} data-rail={t.id}>{t.icon}<span>{t.label}</span></button>
            ))}
          </div>
          <span className="gap" />
          <button onClick={() => openSheet('sync')} title={due ? 'Sync and backup: something is waiting' : 'Sync and backup'} data-rail="sync"><IconSync />{due && <i className="due" />}<span>Sync</span></button>
          <button onClick={() => openSheet('settings')} title="Settings (Ctrl+,)" data-rail="settings"><IconSettings /><span>Settings</span></button>
          <button onClick={() => openSheet('help')} title="Help" data-rail="help"><IconHelp /><span>Help</span></button>
        </div>
        <div className="nv-box" hidden={!nav}>
          <Scenes hidden={!nav || tab !== 'scenes'} />
          <Scripts hidden={tab !== 'scripts'} />
          <Tools hidden={tab !== 'tools'} />
        </div>
      </aside>
      {nav > 0 && <Splitter what="navW" value={nav} grow={1} label="Width of the left sidebar" />}
    </>
  );
}
