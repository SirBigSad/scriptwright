// The side of the app: your scripts, the scenes of the open one, and the way to everything else.
// A drawer on a phone, always there on a wide screen.
import { goToBlock, openScript, openSheet, pickAndImport, removeScript, setDrawer, setView } from './actions';
import { platform } from '../platform';
import { openRelease, updateFound } from './kit';
import { toggleRef } from './tools';
import { IconBranch, IconPlay, IconDesk, IconCheck, IconCompare, IconGoto, IconList, IconCast, IconFind, IconGoal, IconPlot, IconReport, IconSnap, IconBug, IconClock, IconDrawer, IconExport, IconPages, IconHelp, IconLock, IconLook, IconMic, IconNote, IconOpen, IconRadar, IconSync, IconSeries, IconVoice, IconPlus, IconTitle, IconTrash } from './icons';
import { useApp } from './state';
import { useMemo } from 'react';
import { chapters } from '../model/book';
import { GUIDED, profileOf, wordsOf } from '../model/formats';
import { backupDue } from '../features/stats';

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function Panel() {
  const list = useApp((s) => s.list);
  const script = useApp((s) => s.script);
  const scenes = useApp((s) => s.scenes);
  const P = profileOf(script?.format);
  const W = wordsOf(P), comic = P.id === 'comic', game = P.id === 'game', things = useApp((s) => s.script?.game?.vars.length ?? 0);
  // Only which scene the caret is in, not the caret itself: the list is long, and is not drawn anew for every letter.
  const here = useApp((s) => { let at = -1; for (let k = 0; k < s.scenes.length && s.scenes[k].i <= s.caret.i; k++) at = k; return at; });
  const layout = useApp((s) => s.layout), blocks = useApp((s) => s.blocks);
  const kept = useApp((s) => s.keptCount);
  const snags = useApp((s) => s.diaryCount);
  const cards = useApp((s) => Object.keys(s.script?.cast ?? {}).length);
  const plots = useApp((s) => s.script?.plots.length ?? 0);
  const settings = useApp((s) => s.settings);
  const hasPin = useApp((s) => s.hasPin);
  const bin = useApp((s) => s.binCount);
  const sprinting = useApp((s) => !!s.sprint);
  const found = updateFound();
  const stale = backupDue({ ...settings, backupAsked: null }, Date.now());

  const B = P.id === 'book', target = script?.book?.goal, words = useMemo(() => (B ? new Map(chapters(blocks).map((c) => [c.id, c.words])) : null), [B, blocks]);
  return (
    <>
      <div className="lbl" style={{ marginLeft: 12 }}>{W.Many}</div>
      <div data-testid="scene-list">
        {scenes.length === 0 && <p style={{ margin: '0 12px', color: 'var(--ink-2)' }}>{B ? 'No chapters yet. The Chapter button makes one.' : P.intExt ? `No ${W.many} yet. Start a line with INT. or EXT.` : `No ${W.many} yet. The ${P.el.scene.short} button makes one.`}</p>}
        {scenes.map((s, k) => (
          <button key={s.id} className={`row${k === here ? ' on' : ''}`} onClick={() => goToBlock(s.id)}>
            <span className="n">{s.n}</span>
            <span className="grow"><b>{s.head || `Untitled ${W.one}`}</b><small>{s.syn || ' '}</small></span>
            {words && <span className="n wd">{(words.get(s.id) ?? 0).toLocaleString()}</span>}
            {!comic && !B && <span className="n">p.{layout?.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? 1}</span>}
          </button>
        ))}
      </div>

      <div className="lbl" style={{ marginLeft: 12 }}>This {W.doc}</div>
      {B && <button className="row" onClick={() => openSheet('target')} data-act="target"><IconGoal /><span className="grow"><b>Book target</b><small>{target ? `${target.toLocaleString()} words, and what that means per day` : 'Words, a day to finish, words per day'}</small></span></button>}
      {B && <button className="row" onClick={() => openSheet('matter')} data-act="matter"><IconPages /><span className="grow"><b>Before and after the story</b><small>Copyright, dedication, prologue, thanks</small></span></button>}
      <button className="row" onClick={() => openSheet('title')}><IconTitle /><span className="grow"><b>Title page</b></span></button>
      {P.id === 'stage' && <button className="row" onClick={() => openSheet('front')} data-act="front"><IconCast /><span className="grow"><b>Cast, place and time</b><small>The page after the title page</small></span></button>}
      {game && <>
        <button className="row" onClick={() => { setDrawer(false); setView('story'); }} data-act="map"><IconBranch /><span className="grow"><b>Branch map</b><small>Every scene, and the choices between them</small></span></button>
        <button className="row" onClick={() => { setDrawer(false); void import('../game/store').then((m) => m.playFrom()); }} data-act="play"><IconPlay /><span className="grow"><b>Play the story</b><small>Read it as the player will, choice by choice</small></span></button>
        <button className="row" onClick={() => openSheet('things')} data-act="things"><IconGoto /><span className="grow"><b>What the game remembers</b><small>{things ? `${things} ${things === 1 ? 'thing' : 'things'}` : 'Has the key, coins, a name'}</small></span></button>
        <button className="row" onClick={() => openSheet('story')} data-act="story-check"><IconCheck /><span className="grow"><b>Check the story</b><small>Dead ends, lost scenes, broken links</small></span></button>
      </>}
      <button className="row" onClick={() => openSheet('files')}><IconExport /><span className="grow"><b>Export</b><small>{B ? 'Manuscript, printed book, e-book' : game ? 'PDF, Word, recording script, Excel, Ink, Yarn' : 'PDF, Final Draft, Fountain, Word, web page'}</small></span></button>
      {!B && <button className="row" onClick={() => openSheet('production')} data-act="production"><IconLock /><span className="grow"><b>Revisions and locks</b><small>Colours, * marks, locked numbers and pages</small></span></button>}
      <button className="row" onClick={() => openSheet('snapshots')} data-act="snapshots"><IconSnap /><span className="grow"><b>Snapshots</b><small>Keep a copy, go back to an earlier one</small></span></button>
      <button className="row" onClick={() => openSheet('find')} data-act="find"><IconFind /><span className="grow"><b>Find and replace</b><small>{B ? 'Words, everywhere in the book' : 'Words, or a character’s name everywhere'}</small></span></button>
      <button className="row" onClick={() => openSheet('cast')} data-act="cast"><IconCast /><span className="grow"><b>Characters</b><small>{cards ? `${cards} ${cards === 1 ? 'card' : 'cards'}` : 'A card for each: goal, conflict, voice'}</small></span></button>
      <button className="row" onClick={() => openSheet('plots')} data-act="plots"><IconPlot /><span className="grow"><b>Plotlines</b><small>{plots ? `${plots} ${plots === 1 ? 'story' : 'stories'} running` : 'The A, B and C stories'}</small></span></button>
      <button className="row" onClick={() => openSheet('reports')} data-act="reports"><IconReport /><span className="grow"><b>{B ? 'The book in numbers' : 'Reports'}</b><small>{B ? 'Words, chapter by chapter' : comic ? 'Who speaks, and a list of pages' : 'Who speaks, where, and a scene list'}</small></span></button>
      <button className="row" onClick={() => openSheet('marks')} data-act="marks"><IconGoto /><span className="grow"><b>Go to, bookmarks, notes</b><small>{B ? 'A chapter, a kept place, every note' : comic ? 'A page, a kept place, every note' : 'A scene, a page, a kept place, every note'}</small></span></button>
      <button className="row" onClick={() => openSheet('compare')} data-act="compare"><IconCompare /><span className="grow"><b>Compare drafts</b><small>What changed since a snapshot or a file</small></span></button>
      <button className="row" onClick={() => openSheet('check')} data-act="check"><IconCheck /><span className="grow"><b>{B ? 'Check the manuscript' : 'Check the format'}</b><small>{B ? 'Double spaces, stray quotes, a word twice' : 'Slips a reader would trip on'}</small></span></button>
      {!B && <button className="row" onClick={() => openSheet('breakdown')} data-act="breakdown"><IconList /><span className="grow"><b>Breakdown</b><small>Props, wardrobe, vehicles… by {W.one}</small></span></button>}
      {!B && <button className="row" onClick={() => openSheet('desk')} data-act="desk"><IconDesk /><span className="grow"><b>Pitch and production</b><small>Pitch page, reader’s copy, sides, stripboard, call sheets</small></span></button>}
      <button className="row" onClick={() => openSheet('look')}><IconLook /><span className="grow"><b>Look</b><small>{B ? 'Paper, text size, chapter numbers, quotes' : 'Paper, text size, focus fade, typewriter'}</small></span></button>

      <div className="lbl" style={{ marginLeft: 12 }}>Tools</div>
      <button className="row" onClick={() => openSheet('goals')} data-act="goals"><IconGoal /><span className="grow"><b>Writing goals</b><small>Words today and your streak</small></span></button>
      <button className="row" onClick={() => openSheet('scratch')} data-act="scratch"><IconNote /><span className="grow"><b>Scratchpad</b><small>Ideas, typed or written by hand</small></span></button>
      <button className="row" onClick={() => openSheet('read')} data-act="read"><IconVoice /><span className="grow"><b>{B ? 'Read aloud' : 'Table read'}</b><small>{B ? 'Hear how it sounds' : 'Hear it in different voices'}</small></span></button>
      <button className="row" onClick={() => openSheet('dictate')} data-act="dictate"><IconMic /><span className="grow"><b>Dictate</b><small>{B ? 'Speak, and it is written' : 'Speak lines into the script'}</small></span></button>
      <button className="row" onClick={() => openSheet('sprint')} data-act="sprint"><IconClock /><span className="grow"><b>Writing sprint</b><small>{sprinting ? 'One is running' : 'Write against the clock'}</small></span></button>
      {!B && <button className="row" onClick={() => openSheet('timing')} data-act="timing"><IconClock /><span className="grow"><b>Timing</b><small>Running time and a stopwatch</small></span></button>}
      {!B && <button className="row" onClick={() => openSheet('radar')} data-act="radar"><IconRadar /><span className="grow"><b>Continuity</b><small>First appearances, days, callbacks</small></span></button>}
      <button className="row" onClick={() => { setDrawer(false); setView('series'); }} data-act="series"><IconSeries /><span className="grow"><b>Series</b><small>Episodes, bible, search</small></span></button>
      <button className="row" onClick={toggleRef} data-act="ref-toggle"><IconDrawer /><span className="grow"><b>Reference drawer</b><small>Notes and bible beside the page</small></span></button>

      <div className="lbl" style={{ marginLeft: 12 }}>{list.some((m) => m.format === 'book') ? 'Scripts and books' : 'Scripts'}</div>
      <div data-testid="script-list">
        {list.map((m) => (
          <div key={m.id} className={`row${m.id === script?.id ? ' on' : ''}`} style={{ padding: 0 }}>
            <button className="row" style={{ flex: 1, minWidth: 0 }} onClick={() => void openScript(m.id)}>
              <span className="grow"><b>{m.title}</b><small>{m.scenes} {profileOf(m.format).unit[m.scenes === 1 ? 0 : 1]} · {m.words} words · {when(m.updatedAt)}</small></span>
            </button>
            <button className="icon-btn" aria-label={`Delete ${m.title}`} title="Delete"
              onClick={async () => { if (await platform().ask(`Move “${m.title}” to the bin? It waits there for 30 days (Settings, Bin).`)) void removeScript(m.id); }}><IconTrash /></button>
          </div>
        ))}
      </div>
      <button className="row" onClick={() => openSheet('new')} data-act="new"><IconPlus /><span className="grow"><b>New script or book</b></span></button>
      <button className="row" onClick={() => void pickAndImport()} data-act="import"><IconOpen /><span className="grow"><b>Open a file</b><small>Final Draft (.fdx), Fountain, Word, PDF or a backup</small></span></button>
      <button className="row" onClick={() => openSheet('sync')} data-act="sync"><IconSync /><span className="grow"><b>Sync and backup</b><small data-testid="sync-row">{kept ? `${kept} kept ${kept === 1 ? 'copy' : 'copies'} · ` : ''}{stale !== null ? `No backup for ${stale} days` : 'Phone and PC, backup files'}</small></span></button>
      <button className="row" onClick={() => openSheet('settings')} data-act="settings"><IconLock /><span className="grow"><b>Settings</b><small data-testid="settings-row">{hasPin ? 'Lock on · ' : ''}{bin ? `${bin} in the bin · ` : ''}Lock, backups, bin, shortcuts</small></span></button>
      {found && <button className="row" onClick={openRelease} data-act="update-row"><IconExport /><span className="grow"><b>Build {found.build} is out</b><small>Opens its page in your browser</small></span></button>}
      {GUIDED.includes(P.id) && <button className="row" onClick={() => openSheet('guide', P.id)} data-act="guide"><IconHelp /><span className="grow"><b>How this format works</b><small>{P.name}: a real page, explained</small></span></button>}
      <button className="row" onClick={() => openSheet('help')}><IconHelp /><span className="grow"><b>Help</b></span></button>
      <button className="row" onClick={() => openSheet('diary')} data-act="diary"><IconBug /><span className="grow"><b>Problems</b><small>{snags ? `${snags} written down` : 'None written down'}</small></span></button>
    </>
  );
}
