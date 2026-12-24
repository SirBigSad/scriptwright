// The right side of the PC workspace: the scene the caret is in, always at hand, and the reference
// drawer as its second tab. A later stage adds a tab in layout.ts (DOCK_TABS) and its body here.
import { Suspense, lazy, useMemo, useState } from 'react';
import { chapters, goalOf, peopleIn } from '../model/book';
import { letteringOf } from '../model/comic';
import { profileOf } from '../model/formats';
import { charName, sceneOf } from '../model/rules';
import { eighths } from '../pagination/paginate';
import { BREAKDOWN, catName } from '../features/breakdown';
import { listNotes } from '../features/notes';
import { RefBody } from '../features/RefDrawer';
import { Colors, Late } from '../planning/PlanSheets';
import { addNote, goToBlock, omitScene, openSheet, renameUnit, setSceneMeta } from '../ui/actions';
import { joinWithPrevious, splitHere } from '../ui/book';
import { dropSceneLink, openLink } from '../ui/desk';
import { IconClose, IconPlus } from '../ui/icons';
import { toggleScenePlot } from '../ui/more';
import { useApp } from '../ui/state';
import { addSceneItem, dropSceneItem } from '../ui/studio';
import { copyScene, goScene, RUN } from './commands';
import { DOCK_TABS } from './layout';
import type { DockTab } from './layout';
import { useBeside, Splitter } from './parts';
import { setPc, useArranged } from './store';

function Block({ title, act, onAct, actName, children }: { title: string; act?: string; onAct?: () => void; actName?: string; children?: React.ReactNode }) {
  return (
    <section className="ins">
      <header><h3>{title}</h3>{act && <button className="quiet" onClick={onAct} aria-label={actName ?? act}>{act}</button>}</header>
      {children}
    </section>
  );
}

const Aside = lazy(() => import('../comic/Aside'));
const StoryAside = lazy(() => import('../game/Aside'));
function Inspector() {
  const { script: open, blocks, scenes, layout, at } = useBeside(), script = open!;
  const [cat, setCat] = useState('props');
  const [thing, setThing] = useState('');
  const P = profileOf(script.format), [one, many] = P.unit;
  const k = sceneOf(scenes, at), row = scenes[k];
  const id = row?.id, m = id ? script.scenes[id] : undefined;
  const from = row?.i ?? 0, end = row?.end ?? 0;
  const notes = useMemo(() => (id ? listNotes(blocks, !!P.letters).filter((n) => n.i >= from && n.i < end) : []), [blocks, id, from, end, P]);
  const speeches = useMemo(() => {
    const out = new Map<string, number>();
    for (let i = from; i < end && i < blocks.length; i++) if (blocks[i].type === 'character') { const n = charName(blocks[i].text); if (n && (P.id !== 'comic' || letteringOf(n) === 'balloon')) out.set(n, (out.get(n) ?? 0) + 1); }
    return out;
  }, [blocks, from, end, P]);
  const people = useMemo(() => (P.id === 'book' ? peopleIn(blocks, from, end, Object.keys(script.cast ?? {})) : []), [blocks, from, end, P, script.cast]);
  const lines = useMemo(() => { let n = 0; if (layout) for (let i = from; i < end && i < blocks.length; i++) n += layout.used.get(blocks[i].id) ?? 0; return n; }, [blocks, layout, from, end]);
  if (!row || !id) return <div className="ins-none"><p>The caret is before the first {one}.</p><p>Go to a {one}, and what you know about it stands here: {P.prose ? 'its length and target, summary, colour, plotlines and notes.' : 'its summary, colour, plotlines, notes and needs.'}</p></div>;
  const book = P.id === 'book', words = book ? chapters(blocks).find((c) => c.id === id)?.words ?? 0 : 0;
  const cap = one.replace(/^./, (c) => c.toUpperCase());
  const line = blocks[Math.min(at, blocks.length - 1)];
  const page = layout?.pages[(layout.start.get(id) ?? 1) - 1]?.label ?? 1;
  const omitted = !!blocks[row.i]?.omitted;
  const pics = m?.pics?.length ?? 0, shots = m?.shots?.length ?? 0;
  return (
    <div className="ins-all" data-testid="inspector" data-scene={id}>
      <div className="ins-top">
        <div><b>{book && !row.n ? row.head : row.n.includes('–') ? many.replace(/^./, (c) => c.toUpperCase()) : cap} {book && !row.n ? '' : row.n}</b><small>{book ? `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}` : <>{P.id === 'comic' ? '' : `Page ${page} · `}{eighths(lines, layout?.perPage)} {P.id === 'comic' ? 'script pages' : 'pages'}</>}{omitted ? (book ? ' · Left out' : ' · Omitted') : ''}</small></div>
        <button className="tiny" disabled={k <= 0} aria-label={`Previous ${one}`} title={`Previous ${one} (Alt+↑)`} onClick={() => goScene(scenes[k - 1].id)}><i className="chev up" /></button>
        <button className="tiny" disabled={k >= scenes.length - 1} aria-label={`Next ${one}`} title={`Next ${one} (Alt+↓)`} onClick={() => goScene(scenes[k + 1].id)}><i className="chev down" /></button>
      </div>
      {P.id === 'comic' && <Suspense fallback={null}><Aside /></Suspense>}
      {(!P.auto.scene || P.id === 'game' || book) && <Late key={`${id}h`} label={P.id === 'game' ? 'Name' : book ? 'Title' : 'Heading'} value={blocks[row.i]?.text ?? ''} placeholder={book ? 'None, only its number' : P.el.scene.hint} commit={(v) => renameUnit(id, v)} testid="ins-heading" />}
      {P.id === 'game' && <Suspense fallback={null}><StoryAside id={id} /></Suspense>}
      <Late key={`${id}s`} label="What happens" value={m?.synopsis ?? ''} placeholder={row.syn || 'One or two lines for the card.'} many commit={(v) => setSceneMeta(id, { synopsis: v })} testid="ins-synopsis" />
      {book && <div className="ins-goal">
        <Late key={`${id}g${m?.goal ?? 0}`} label="Target, in words" value={m?.goal ? String(m.goal) : ''} placeholder="None" commit={(v) => setSceneMeta(id, { goal: goalOf(Number(v.replace(/[^\d]/g, ''))) })} testid="ins-goal" />
        {m?.goal ? <span className="nv-goal" role="img" aria-label={`${Math.floor((words / m.goal) * 100)} percent of its target`} style={{ '--done': Math.min(1, words / m.goal) } as React.CSSProperties} /> : null}
      </div>}
      <Block title="Colour"><Colors value={m?.color} set={(color) => setSceneMeta(id, { color })} /></Block>
      <Block title="How far along">
        <div className="seg" data-testid="ins-status">
          {([['', 'Not set'], ['idea', 'Idea'], ['draft', 'Draft'], ['done', 'Done']] as const).map(([v, l]) => (
            <button key={v} aria-pressed={(m?.status ?? '') === v} className={(m?.status ?? '') === v ? 'on' : ''} onClick={() => setSceneMeta(id, { status: v || undefined })}>{l}</button>
          ))}
        </div>
      </Block>
      {script.beats.length > 0 && (
        <label className="field"><span>Beat</span>
          <select value={m?.beatId ?? ''} onChange={(e) => setSceneMeta(id, { beatId: e.target.value || undefined })}>
            <option value="">No beat</option>
            {script.beats.map((b, i) => <option key={b.id} value={b.id}>{i + 1}. {b.title || 'Untitled beat'}</option>)}
          </select>
        </label>
      )}
      <Block title="Plotlines" act={script.plots.length ? 'Edit' : 'Add'} actName="Edit plotlines" onAct={() => openSheet('plots')}>
        {script.plots.length > 0 ? (
          <div className="chips" data-testid="ins-plots">
            {script.plots.map((p) => { const on = !!m?.plots?.includes(p.id); return <button key={p.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} style={{ '--ribbon': p.color } as React.CSSProperties} onClick={() => toggleScenePlot(id, p.id)}><i />{p.name}</button>; })}
          </div>
        ) : <p className="ins-say">Name the A and B stories, then mark the {many} each runs through.</p>}
      </Block>
      <Block title="Who is in it" act={book ? 'Characters' : undefined} onAct={book ? () => openSheet('cast') : undefined}>
        {book ? (people.length ? <div className="chips" data-testid="ins-who">{people.map((n) => <button key={n} className="chip" title={`Opens the card of ${n}`} onClick={() => openSheet('char', n)}>{n}</button>)}</div> : <p className="ins-say">{Object.keys(script.cast ?? {}).length ? 'None of your characters is named here.' : 'Make a card for each character, and whoever is named in the chapter stands here.'}</p>) : speeches.size ? <div className="chips" data-testid="ins-who">{[...speeches].map(([n, c]) => <button key={n} className="chip" title={`Opens the card of ${n}`} onClick={() => openSheet('char', n)}>{n}<small>{c}</small></button>)}</div> : <p className="ins-say">Nobody speaks yet.</p>}
      </Block>
      <Block title="Notes" act="Add" actName="Add a note under the line you are on" onAct={() => { goToBlock(line.id); addNote(); }}>
        {notes.length ? notes.map((n) => <button key={n.blockId} className="ins-line" onClick={() => goScene(n.blockId)}>{n.kind && <em>{n.kind}</em>}{n.text || 'Empty note'}</button>) : <p className="ins-say">None here.</p>}
      </Block>
      <Block title="Takes" act="Open" actName="Open the takes" onAct={() => openSheet('takes', id)}>
        {m?.takes?.length ? m.takes.map((t) => <button key={t.id} className="ins-line" onClick={() => openSheet('takes', id)}>{t.label}<small>{t.blocks.length} {t.blocks.length === 1 ? 'line' : 'lines'}</small></button>) : <p className="ins-say">No other versions of this {one}.</p>}
        {!!line?.takes?.length && <p className="ins-say">The {book ? 'paragraph' : 'line'} you are on has {line.takes.length} other {line.takes.length === 1 ? 'wording' : 'wordings'}.</p>}
      </Block>
      {!book && <Block title="Needs" act="Open" actName="Open the breakdown" onAct={() => openSheet('breakdown', id)}>
        {!!m?.items?.length && <div className="chips" data-testid="ins-items">{m.items.map((x) => <span key={x.id} className="chip kept" title={catName(x.cat)} style={{ '--ribbon': BREAKDOWN.find((c) => c.id === x.cat)?.color } as React.CSSProperties}><i />{x.name}<button aria-label={`Remove ${x.name}`} title="Remove" onClick={() => dropSceneItem(id, x.id)}><IconClose /></button></span>)}</div>}
        <form className="ins-add" onSubmit={(e) => { e.preventDefault(); if (thing.trim()) { addSceneItem(id, cat, thing); setThing(''); } }}>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Kind of thing">{BREAKDOWN.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input value={thing} onChange={(e) => setThing(e.target.value)} placeholder="Add a thing" aria-label="A thing this needs" data-testid="ins-thing" />
          <button className="tiny" aria-label="Add it" title="Add it (Enter)" disabled={!thing.trim()}><IconPlus /></button>
        </form>
      </Block>}
      <Block title="Research" act={m?.links?.length || pics ? 'Open' : 'Add'} actName="Open the research" onAct={() => openSheet('research', id)}>
        {(m?.links ?? []).map((l) => <span key={l.id} className="ins-line two"><button title={l.url} onClick={() => openLink(l.url)}>{l.title || l.url}</button><button className="tiny" aria-label={`Remove the link ${l.title || l.url}`} title="Remove" onClick={() => dropSceneLink(id, l.id)}><IconClose /></button></span>)}
        {pics > 0 && <button className="ins-line" onClick={() => openSheet('research', id)}>{pics} {pics === 1 ? 'picture' : 'pictures'}</button>}
        {!m?.links?.length && !pics && <p className="ins-say">No links or pictures.</p>}
      </Block>
      <div className="ins-foot">
        {book ? <><button className="btn sm" onClick={splitHere} title="The text from the caret on becomes a chapter of its own (Alt+Shift+Enter)" data-act="ins-split">Split at the caret</button><button className="btn sm" onClick={() => joinWithPrevious(id)} disabled={k <= 0} data-act="ins-join">Join with the one before</button></> : <button className="btn sm" onClick={() => openSheet('shots', id)}>{P.id === 'comic' ? 'Shot list' : 'Shots'}{shots ? ` (${shots})` : ''}</button>}
        <button className="btn sm" onClick={() => copyScene(id)}>Duplicate</button>
        <button className="btn sm" onClick={() => omitScene(id, !omitted)} title={book ? 'A chapter left out stays here, but is not counted, numbered or printed' : 'An omitted one keeps its number and prints OMITTED in its place'}>{omitted ? 'Bring back' : book ? 'Leave out' : 'Omit'}</button>
        <button className="btn sm" onClick={RUN['scene-up']} disabled={k <= 0} title="Move earlier (Alt+Shift+↑)">Earlier</button>
        <button className="btn sm" onClick={RUN['scene-down']} disabled={k >= scenes.length - 1} title="Move later (Alt+Shift+↓)">Later</button>
      </div>
    </div>
  );
}

const BODY: Record<DockTab, () => React.ReactNode> = { scene: () => <Inspector />, ref: () => <RefBody /> };

export function Dock() {
  const { dock } = useArranged();
  const tab = useApp((s) => s.settings.pc.dockTab);
  const has = useApp((s) => !!s.script);
  const [one] = profileOf(useApp((s) => s.script?.format)).unit;
  if (!dock || !has) return null;
  return (
    <>
      <Splitter what="dockW" value={dock} grow={-1} label="Width of the right sidebar" />
      <aside className="dockside" style={{ width: dock }} aria-label={tab === 'ref' ? 'Reference drawer' : 'Details'} data-testid={tab === 'ref' ? 'ref-drawer' : 'dock'}>
        <header className="ds-head">
          <div className="tabs" role="tablist">
            {DOCK_TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setPc({ dockTab: t.id, last: 'dock' })} data-dock={t.id}>{t.id === 'scene' ? one.replace(/^./, (c) => c.toUpperCase()) : t.label}</button>)}
          </div>
          <button className="tiny" aria-label={tab === 'ref' ? 'Close the reference drawer' : 'Close the right sidebar'} title="Close (Ctrl+Shift+\)" onClick={() => setPc({ dock: false })}><IconClose /></button>
        </header>
        <div className="ds-body">{BODY[tab]()}</div>
      </aside>
    </>
  );
}
