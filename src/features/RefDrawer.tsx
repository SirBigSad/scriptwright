// The reference drawer: the bible, the beats, this scene's takes or the scratchpad, open beside the
// page while you write. On a wide screen it sits to the right; on a phone it takes the lower part.
import { useMemo } from 'react';
import { CARD_FIELDS } from '../model/ast';
import { sceneOf } from '../model/rules';
import { sceneBlocks } from '../planning/structure';
import { openSheet, setView } from '../ui/actions';
import { IconClose } from '../ui/icons';
import { useApp } from '../ui/state';
import type { RefTab } from '../ui/state';
import { setRefTab, setSeriesTab, toggleRef } from '../ui/tools';
import { ScratchList } from './ToolSheets';

const TABS: { id: RefTab; label: string }[] = [{ id: 'scratch', label: 'Scratchpad' }, { id: 'bible', label: 'Bible' }, { id: 'beats', label: 'Beats' }, { id: 'takes', label: 'Takes' }, { id: 'cast', label: 'Cast' }];

function BibleRef() {
  const shows = useApp((s) => s.shows);
  const id = useApp((s) => s.script?.id);
  const show = shows.find((s) => s.episodes.some((e) => e.scriptId === id));
  const doc = useApp((s) => (s.script?.format === 'book' ? 'book' : 'script'));
  if (!show) return <p className="hint">This {doc} is not part of a series yet. <button className="tag link" onClick={() => setView('series')}>Open Series</button></p>;
  if (!show.bible.length) return <p className="hint">The bible of “{show.title}” is empty. <button className="tag link" onClick={() => { setSeriesTab('bible'); setView('series'); }}>Write it</button></p>;
  return <>{show.bible.map((b) => <div key={b.id} className="entry flat"><b>{b.name}</b><span>{b.text}</span></div>)}</>;
}

function CastRef() {
  const cast = useApp((s) => s.script?.cast ?? {});
  const names = Object.keys(cast).filter((n) => cast[n].pinned).sort();
  if (!names.length) return <p className="hint">No pinned characters. <button className="tag link" onClick={() => openSheet('cast')}>Open Characters</button> and pin the cards you want at hand.</p>;
  return (
    <>
      {names.map((n) => (
        <button key={n} className="entry" onClick={() => openSheet('char', n)}>
          <b>{n}</b>
          {CARD_FIELDS.filter((f) => cast[n][f.k]).map((f) => <span key={f.k}><small>{f.label}</small>{cast[n][f.k]}</span>)}
        </button>
      ))}
    </>
  );
}

function BeatsRef() {
  const beats = useApp((s) => s.script?.beats ?? []);
  if (!beats.length) return <p className="hint">No beats yet. They live on the board, under Beats.</p>;
  return <>{beats.map((b, k) => <button key={b.id} className="entry" onClick={() => openSheet('beat', b.id)}><b>{k + 1}. {b.title || 'Untitled beat'}</b><span>{b.text}</span></button>)}</>;
}

function TakesRef() {
  const script = useApp((s) => s.script);
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const row = scenes[sceneOf(scenes, caret.i)];
  const line = blocks[Math.min(caret.i, blocks.length - 1)];
  const takes = (row && script?.scenes[row.id]?.takes) || [];
  const live = useMemo(() => (row ? sceneBlocks(blocks, row.id).length : 0), [blocks, row]);
  if (!takes.length && !line?.takes?.length) return <p className="hint">No takes {script?.format === 'book' ? 'for this paragraph or chapter. The Takes button beside the kinds of text' : 'for this line or scene. The Takes button beside the kinds of line'} keeps one.</p>;
  return (
    <>
      {(line?.takes ?? []).map((t) => <div key={t.id} className="entry flat"><b>Another wording of this {script?.format === 'book' ? 'paragraph' : 'line'}</b><span className="mono">{t.text}</span></div>)}
      {takes.map((t) => (
        <div key={t.id} className="entry flat">
          <b>{t.label}</b><small>{t.blocks.length} lines; the {script?.format === 'book' ? 'book' : 'script'} has {live}</small>
          {t.blocks.slice(1).map((b) => <div key={b.id} className="mini" data-t={b.type}>{b.text}</div>)}
        </div>
      ))}
      {row && <div className="btns"><button className="btn sm" onClick={() => openSheet('takes', row.id)}>Compare, switch or merge</button></div>}
    </>
  );
}

function RefTabs() {
  const tab = useApp((s) => s.refTab);
  return (
    <div className="seg" role="tablist">
      {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setRefTab(t.id)} data-ref={t.id}>{t.label}</button>)}
    </div>
  );
}
function RefNow() {
  const tab = useApp((s) => s.refTab);
  return (
    <div className="ref-body">
      {tab === 'scratch' && <ScratchList compact />}
      {tab === 'bible' && <BibleRef />}
      {tab === 'beats' && <BeatsRef />}
      {tab === 'takes' && <TakesRef />}
      {tab === 'cast' && <CastRef />}
    </div>
  );
}
/** The same tabs and words without a frame of their own, for the right sidebar of the PC workspace. */
export function RefBody() { return <><RefTabs /><RefNow /></>; }

export function RefDrawer() {
  return (
    <aside className="ref" data-testid="ref-drawer" aria-label="Reference drawer">
      <header>
        <RefTabs />
        <button className="icon-btn" aria-label="Close the reference drawer" onClick={toggleRef}><IconClose /></button>
      </header>
      <RefNow />
    </aside>
  );
}
