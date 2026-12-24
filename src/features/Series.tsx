// The showrunner's screen: a series as its episodes on a status board, its bible, a ledger of who
// and where appears in which episode, and a search across every episode.
import { profileOf } from '../model/formats';
import { platform } from '../platform';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../ui/state';
import type { SeriesTab } from '../ui/state';
import {
  addEpisode, createShow, deleteShow, episodeTexts, moveEpisode, newEpisode, openEpisode, openHit, pickShow, removeEntry, removeEpisode, renameShow, saveEntry,
  setEpisode, setSeriesTab,
} from '../ui/tools';
import { STATUSES, board, ledger, searchEpisodes } from './shows';
import type { BibleEntry, BibleKind, EpisodeStatus, EpisodeText, Show } from './shows';

const TABS: { id: SeriesTab; label: string }[] = [{ id: 'episodes', label: 'Episodes' }, { id: 'bible', label: 'Bible' }, { id: 'ledger', label: 'Who and where' }, { id: 'search', label: 'Search' }];
const KINDS: { id: BibleKind; one: string; many: string }[] = [{ id: 'character', one: 'Character', many: 'Characters' }, { id: 'location', one: 'Place', many: 'Places' }, { id: 'relation', one: 'Relationship', many: 'Relationships' }, { id: 'fact', one: 'Fact', many: 'Facts' }, { id: 'note', one: 'Note', many: 'Notes' }];

function NewSeries() {
  const [title, setTitle] = useState('');
  return (
    <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { void createShow(title); setTitle(''); } }}>
      <input value={title} placeholder="Name of a new series" onChange={(e) => setTitle(e.target.value)} aria-label="Name of a new series" data-testid="series-new" />
      <button className="btn primary" type="submit" disabled={!title.trim()} data-act="series-create">Make the series</button>
    </form>
  );
}

function Episodes({ show }: { show: Show }) {
  const list = useApp((s) => s.list);
  const openId = useApp((s) => s.script?.id);
  const [title, setTitle] = useState('');
  const [pick, setPick] = useState('');
  const meta = new Map(list.map((m) => [m.id, m]));
  const free = list.filter((m) => !show.episodes.some((e) => e.scriptId === m.id));
  const order = new Map(show.episodes.map((e, k) => [e.scriptId, k]));
  return (
    <>
      <div className="status-board" data-testid="status-board">
        {board(show).map((col) => (
          <section key={col.status} className="status-col" data-status={col.status}>
            <h3>{col.name} <span>{col.episodes.length}</span></h3>
            {col.episodes.map((e) => {
              const m = meta.get(e.scriptId);
              const k = order.get(e.scriptId)!;
              return (
                <article key={e.scriptId} className={`ep${e.scriptId === openId ? ' on' : ''}`} data-ep={e.scriptId}>
                  <div className="ep-top">
                    <input className="code" value={e.code} aria-label="Episode number" onChange={(ev) => void setEpisode(show.id, e.scriptId, { code: ev.target.value })} />
                    <button className="head" disabled={!m} onClick={() => void openEpisode(e.scriptId)} data-act="ep-open">{m ? m.title : 'This script was deleted'}</button>
                  </div>
                  {m && <small>{m.scenes} {profileOf(m.format).unit[m.scenes === 1 ? 0 : 1]} · {m.words.toLocaleString()} words</small>}
                  <div className="ep-foot">
                    <select value={e.status} aria-label="How far along" onChange={(ev) => void setEpisode(show.id, e.scriptId, { status: ev.target.value as EpisodeStatus })} data-testid="ep-status">
                      {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <button className="icon-btn sm" aria-label="Earlier in the series" disabled={k === 0} onClick={() => void moveEpisode(show.id, e.scriptId, -1)}>↑</button>
                    <button className="icon-btn sm" aria-label="Later in the series" disabled={k === show.episodes.length - 1} onClick={() => void moveEpisode(show.id, e.scriptId, 1)}>↓</button>
                    <button className="btn sm danger" onClick={() => void removeEpisode(show.id, e.scriptId)} title="Takes it out of the series. The script is kept.">Take out</button>
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
      <div className="lbl">Add an episode</div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void newEpisode(show.id, title); setTitle(''); }}>
        <input value={title} placeholder="Title of a new episode" onChange={(e) => setTitle(e.target.value)} aria-label="Title of a new episode" data-testid="ep-new" />
        <button className="btn primary" type="submit" data-act="ep-create">New episode</button>
      </form>
      {free.length > 0 && (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (pick) { void addEpisode(show.id, pick); setPick(''); } }}>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="A script you already have" data-testid="ep-pick">
            <option value="">A script you already have…</option>
            {free.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          <button className="btn" type="submit" disabled={!pick} data-act="ep-add">Add it</button>
        </form>
      )}
    </>
  );
}

function EntryForm({ show, entry, done }: { show: Show; entry?: BibleEntry; done: () => void }) {
  const [kind, setKind] = useState<BibleKind>(entry?.kind ?? 'character');
  const [name, setName] = useState(entry?.name ?? '');
  const [text, setText] = useState(entry?.text ?? '');
  return (
    <form className="entry-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { void saveEntry(show.id, { id: entry?.id, kind, name, text }); done(); } }}>
      <div className="seg wrap">{KINDS.map((k) => <button type="button" key={k.id} className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{k.one}</button>)}</div>
      <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} data-testid="entry-name" /></label>
      <label className="field"><span>What is true about them</span><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} data-testid="entry-text" /></label>
      <div className="btns">
        <button className="btn primary" type="submit" disabled={!name.trim()} data-act="entry-save">Keep</button>
        <button className="btn" type="button" onClick={done}>Cancel</button>
        {entry && <button className="btn danger" type="button" onClick={() => { void removeEntry(show.id, entry.id); done(); }}>Delete</button>}
      </div>
    </form>
  );
}

function Bible({ show }: { show: Show }) {
  const [editing, setEditing] = useState<string | null>(null);   // an entry id, or "new"
  return (
    <div className="bible" data-testid="bible">
      <p className="hint">The series bible: what stays true from episode to episode. It is on hand in the reference drawer while you write any episode.</p>
      {editing === 'new'
        ? <EntryForm show={show} done={() => setEditing(null)} />
        : <div className="btns"><button className="btn primary" onClick={() => setEditing('new')} data-act="entry-new">New entry</button></div>}
      {KINDS.map((k) => {
        const rows = show.bible.filter((b) => b.kind === k.id);
        if (!rows.length) return null;
        return (
          <section key={k.id}>
            <div className="lbl">{k.many}</div>
            {rows.map((b) => (editing === b.id
              ? <EntryForm key={b.id} show={show} entry={b} done={() => setEditing(null)} />
              : <button key={b.id} className="entry" onClick={() => setEditing(b.id)}><b>{b.name}</b><span>{b.text || 'Press to write.'}</span></button>))}
          </section>
        );
      })}
    </div>
  );
}

function useEpisodeTexts(show: Show): EpisodeText[] | null {
  const [texts, setTexts] = useState<EpisodeText[] | null>(null);
  const key = show.episodes.map((e) => e.scriptId + e.code).join(',');
  useEffect(() => {
    let on = true;
    void episodeTexts(show).then((t) => { if (on) setTexts(t); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show.id, key]);
  return texts;
}

function LedgerTab({ show }: { show: Show }) {
  const texts = useEpisodeTexts(show);
  const l = useMemo(() => (texts ? ledger(texts) : null), [texts]);
  if (!l) return <p className="hint">Reading the episodes…</p>;
  if (!show.episodes.length) return <p className="hint">Add episodes first. This page then lists everyone who speaks and every place, with the episodes they are in.</p>;
  const table = (title: string, rows: typeof l.characters, unit: [string, string]) => (
    <section>
      <div className="lbl">{title} ({rows.length})</div>
      {rows.map((r) => (
        <div key={r.name} className="trow wrap" data-ledger={r.name}>
          <span className="grow"><b>{r.name}</b><small>{r.total} {r.total === 1 ? unit[0] : unit[1]}</small></span>
          {r.in.map((i) => <button key={i.scriptId} className="tag link" onClick={() => void openEpisode(i.scriptId)}>{i.code || '–'}</button>)}
        </div>
      ))}
    </section>
  );
  return <div data-testid="ledger">{table('Characters', l.characters, ['speech', 'speeches'])}{table('Places', l.locations, ['scene', 'scenes'])}</div>;
}

function SearchTab({ show }: { show: Show }) {
  const texts = useEpisodeTexts(show);
  const [q, setQ] = useState('');
  const hits = useMemo(() => (texts ? searchEpisodes(texts, q) : []), [texts, q]);
  return (
    <div data-testid="series-search">
      <label className="field"><span>Find in every episode</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="A word, a name, a line" data-testid="search-q" /></label>
      {q.trim().length >= 2 && <p className="hint">{hits.length === 0 ? 'Not found in any episode.' : `${hits.length}${hits.length >= 200 ? ' or more' : ''} ${hits.length === 1 ? 'place' : 'places'}`}</p>}
      {hits.map((h, i) => (
        <button key={i} className="row hit" onClick={() => void openHit(h)} data-act="hit">
          <span className="grow"><small>{h.code} · {h.title}{h.sceneN ? ` · scene ${h.sceneN}` : ''}</small><span className="snip">{h.before}<mark>{h.match}</mark>{h.after}</span></span>
        </button>
      ))}
    </div>
  );
}

export function Series() {
  const shows = useApp((s) => s.shows);
  const showId = useApp((s) => s.showId);
  const tab = useApp((s) => s.seriesTab);
  const show = shows.find((s) => s.id === showId) ?? shows[0];
  const [title, setTitle] = useState(show?.title ?? '');
  useEffect(() => { setTitle(show?.title ?? ''); }, [show?.id, show?.title]);
  if (!show) {
    return (
      <div className="scroll board series" data-testid="series">
        <div className="empty"><p>A series keeps episodes together: a status board, a shared bible, who and where across episodes, and one search over all of them.</p></div>
        <NewSeries />
      </div>
    );
  }
  return (
    <div className="scroll board series" data-testid="series">
      <div className="series-head">
        {shows.length > 1 && (
          <select value={show.id} onChange={(e) => pickShow(e.target.value)} aria-label="Series">{shows.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
        )}
        <input className="series-title" value={title} aria-label="Name of the series" onChange={(e) => setTitle(e.target.value)} onBlur={() => void renameShow(show.id, title)} />
      </div>
      <div className="seg board-tabs" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setSeriesTab(t.id)} data-tab={t.id}>{t.label}</button>)}
      </div>
      {tab === 'episodes' && <Episodes show={show} />}
      {tab === 'bible' && <Bible show={show} />}
      {tab === 'ledger' && <LedgerTab show={show} />}
      {tab === 'search' && <SearchTab show={show} />}
      {tab === 'episodes' && (
        <>
          <div className="lbl">Other series</div>
          <NewSeries />
          <div className="btns"><button className="btn danger" onClick={async () => { if (await platform().ask(`Delete the series “${show.title}”? Its scripts are kept.`)) void deleteShow(show.id); }}>Delete this series</button></div>
        </>
      )}
    </div>
  );
}
