// The sheets for comparing drafts, the breakdown, the format checker, and notes, bookmarks and go to.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { Block } from '../model/ast';
import { bookWords } from '../model/book';
import { profileOf, wordsOf } from '../model/formats';
import { wayOf } from '../model/planner';
import { sceneOf } from '../model/rules';
import { closeSheet, exportPdf, goToBlock, openSheet, setSettings } from '../ui/actions';
import { loadSnapshots } from '../ui/more';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { addBookmark, addSceneItem, dropBookmark, dropSceneItem, fileNote, goToPlace, pickDraft, saveBreakdown, takeBackChange } from '../ui/studio';
import { BREAKDOWN, breakdown } from './breakdown';
import { checkFormat } from './check';
import { beforeSending } from './submit';
import { changeTotals, compareDrafts } from './compare';
import { wordDiff } from './diff';
import { NOTE_KINDS, listNotes } from './notes';

const StoryPart = lazy(() => import('../game/Parts').then((m) => ({ default: m.StoryPart })));

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};
const go = (id: string) => { closeSheet(); goToBlock(id); };

// ---------- compare drafts ----------
function Compare() {
  const blocks = useApp((s) => s.blocks);
  const rev = useApp((s) => s.script?.rev);
  const [drafts, setDrafts] = useState<{ name: string; blocks: Block[] }[] | null>(null);
  const [old, setOld] = useState<{ name: string; blocks: Block[] } | null>(null);
  useEffect(() => {
    void loadSnapshots().then((d) => setDrafts([
      ...d.snaps.map((s) => ({ name: `${s.name} · ${when(s.at)}`, blocks: s.script.blocks })),
      ...d.saves.map((v) => ({ name: `Saved ${when(v.savedAt)}`, blocks: v.script.blocks })),
    ]));
  }, [rev]);
  const P = profileOf(useApp((s) => s.script?.format)), W = wordsOf(P), kindName = (t: Block['type']) => (t in P.el ? P.el[t as 'scene'].name : t === 'note' ? 'Note' : 'Page break');
  const changes = useMemo(() => (old ? compareDrafts(old.blocks, blocks) : []), [old, blocks]);
  const t = changeTotals(changes);
  if (!old) {
    return (
      <Sheet title="Compare drafts">
        <p className="hint">See what changed between an earlier draft and the {W.doc} as it is now, {W.doc === 'book' ? 'paragraph by paragraph' : 'line by line'}, and take single changes back.</p>
        <div className="lbl">Compare with</div>
        <div data-testid="compare-drafts">
          {drafts?.map((d, k) => <button key={k} className="entry" onClick={() => setOld(d)}><b>{d.name}</b><small>{W.doc === 'book' ? `${bookWords(d.blocks).toLocaleString()} words` : `${d.blocks.length} lines`}</small></button>)}
          {drafts && !drafts.length && <p className="hint">No snapshots or earlier saves of this {W.doc} yet. Keep a snapshot (in the menu) before a rewrite, and it will be here.</p>}
        </div>
        <div className="btns"><button className="btn" onClick={() => void pickDraft().then((d) => { if (d) setOld(d); })} data-act="compare-file">A file: Final Draft, Fountain or PDF</button></div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Compare drafts">
      <p className="hint" data-testid="compare-totals">Since “{old.name}”: {changes.length ? `${t.changed} changed, ${t.added} added, ${t.removed} removed, in ${t.scenes} ${t.scenes === 1 ? W.one : W.many}.` : 'nothing has changed.'}</p>
      <div data-testid="compare-list">
        {changes.slice(0, 200).map((c, k) => (
          <div key={c.key} className={`entry flat change ${c.kind}`}>
            {(k === 0 || changes[k - 1].scene !== c.scene) && <b>{c.scene || `Before the first ${W.one}`}</b>}
            <small>{c.kind === 'added' ? 'Added' : c.kind === 'removed' ? 'Removed' : c.kind === 'moved' ? 'Moved from somewhere else' : 'Changed'} · {W.doc === 'book' ? kindName((c.now ?? c.was)!.type) : (c.now ?? c.was)!.type}</small>
            <div className="mono">
              {c.kind === 'changed' || c.kind === 'moved' ? wordDiff(c.was!.text, c.now!.text).map((p, i) => (p.kind === 'same' ? <span key={i}>{p.text}</span> : p.kind === 'del' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>))
                : c.kind === 'added' ? <ins>{c.now!.text || ' '}</ins> : <del>{c.was!.text || ' '}</del>}
            </div>
            <div className="btns">
              {c.now && <button className="btn sm" onClick={() => go(c.now!.id)}>{W.doc === 'book' ? 'Go there' : 'Go to the line'}</button>}
              <button className="btn sm" onClick={() => takeBackChange(old.blocks, c)} data-act="take-back">{c.kind === 'added' ? 'Take it out' : c.kind === 'removed' ? 'Put it back' : c.kind === 'moved' ? 'Move it back' : W.doc === 'book' ? 'Put the old words back' : 'Put the old line back'}</button>
            </div>
          </div>
        ))}
        {changes.length > 200 && <p className="hint">The first 200 changes are shown.</p>}
      </div>
      <div className="btns"><button className="btn" onClick={() => setOld(null)} data-act="compare-other">Compare with another draft</button></div>
      <p className="hint">Taking a change back is one step of undo.</p>
    </Sheet>
  );
}

// ---------- the breakdown ----------
function SceneBreakdown({ id }: { id: string }) {
  const script = useApp((s) => s.script)!;
  const row = useApp((s) => s.scenes.find((x) => x.id === id));
  const [cat, setCat] = useState('props');
  const [name, setName] = useState('');
  const items = script.scenes[id]?.items ?? [];
  const W = wordsOf(profileOf(script.format));
  if (!row) return <Sheet title="Breakdown"><p className="hint">This {W.one} is no longer in the script.</p></Sheet>;
  return (
    <Sheet title={`What ${W.one} ${row.n} needs`}>
      <p className="hint">{row.head}. Speaking cast is read from the {W.one}{row.who.length ? `: ${row.who.join(', ')}` : ''}. Add everything else it needs on the day.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { addSceneItem(id, cat, name); setName(''); } }}>
        <label className="field"><span>Kind</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)} data-testid="item-cat">{BREAKDOWN.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
        <div className="inline-form">
          <input value={name} placeholder="A brass pole, a milk float, rain…" onChange={(e) => setName(e.target.value)} aria-label={`What the ${W.one} needs`} data-testid="item-name" />
          <button className="btn primary" type="submit" disabled={!name.trim()} data-act="item-add">Add</button>
        </div>
      </form>
      <div data-testid="item-list">
        {BREAKDOWN.filter((c) => items.some((x) => x.cat === c.id)).map((c) => (
          <div key={c.id}>
            <div className="lbl">{c.name}</div>
            <div className="chips">
              {items.filter((x) => x.cat === c.id).map((x) => (
                <button key={x.id} className="chip on" style={{ '--ribbon': c.color } as React.CSSProperties} onClick={() => dropSceneItem(id, x.id)} aria-label={`Remove ${x.name}`}><i />{x.name} ×</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="btns">
        <button className="btn" onClick={() => openSheet('scene', id)}>Back to the {W.one}</button>
        <button className="btn" onClick={() => openSheet('breakdown')} data-act="breakdown-all">The whole script</button>
      </div>
    </Sheet>
  );
}

function Breakdown() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const b = useMemo(() => breakdown(blocks, script.scenes, !!profileOf(script.format).letters), [blocks, script.scenes, script.format]), W = wordsOf(profileOf(script.format));
  return (
    <Sheet title="Breakdown">
      <p className="hint">Everything the script needs, by kind, with the {W.many} that need it. Add things from a {W.one} below, or from its card on the board.</p>
      <div data-testid="breakdown">
        {b.cats.map((c) => (
          <div key={c.id}>
            <div className="lbl">{c.name}</div>
            {c.rows.map((r) => <div key={r.name} className="entry flat"><b>{r.name}</b><small>{r.scenes.length === 1 ? W.One : W.Many} {r.scenes.join(', ')}</small></div>)}
          </div>
        ))}
        {!b.cats.length && <p className="hint">Nothing yet.</p>}
      </div>
      <div className="lbl">{W.One} by {W.one}</div>
      {scenes.map((s) => {
        const n = script.scenes[s.id]?.items?.length ?? 0;
        return <button key={s.id} className="entry" onClick={() => openSheet('breakdown', s.id)} data-scene-items={s.id}><b>{s.n}. {s.head || `Untitled ${W.one}`}</b><small>{n ? `${n} ${n === 1 ? 'thing' : 'things'} listed` : 'Nothing listed yet'}</small></button>;
      })}
      <div className="btns">
        <button className="btn primary" onClick={() => void saveBreakdown('pdf')} data-act="breakdown-pdf">Save as a PDF</button>
        <button className="btn" onClick={() => void saveBreakdown('text')} data-act="breakdown-text">Save as text</button>
      </div>
    </Sheet>
  );
}

// ---------- the format checker ----------
function Check() {
  const blocks = useApp((s) => s.blocks);
  const layout = useApp((s) => s.layout);
  const format = useApp((s) => s.script?.format);
  const way = useApp((s) => wayOf(s.script?.comic)), warn = useApp((s) => s.settings.habits);
  const all = useMemo(() => checkFormat(blocks, profileOf(format), way), [blocks, format, way]);
  const found = all.filter((f) => !f.habit), full = warn ? all.filter((f) => f.habit) : [];
  const script = useApp((s) => s.script);
  const send = useMemo(() => (script ? beforeSending({ ...script, blocks }, layout) : []), [script, blocks, layout]);
  return (
    <Sheet title="Check the format">
      <div className="lbl">Before you send it</div>
      <div data-testid="check-send">
        {send.map((a) => (a.fix === 'title' || a.fix === 'front' || a.fix === 'print'
          ? <button key={a.id} className="entry" onClick={() => openSheet(a.fix as 'title')} data-send={a.id}><b>{a.what}</b><small>{a.fix === 'title' ? 'Open the title page' : a.fix === 'front' ? 'Fill in the page' : 'Open header and footer'}</small></button>
          : <div key={a.id} className="entry flat" data-send={a.id}><span>{a.what}</span></div>))}
        {!send.length && <p className="hint">Ready to go: there is a name and a contact on the title page, and no slips.</p>}
      </div>
      <div className="btns"><button className="btn primary" onClick={() => void exportPdf({ clean: true })} data-act="check-clean">Save the clean copy as PDF</button></div>
      {format === 'game' && <Suspense fallback={null}><StoryPart /></Suspense>}
      <div className="lbl">Line by line</div>
      <p className="hint" data-testid="check-count">{found.length ? `${found.length} ${found.length === 1 ? 'thing' : 'things'} a reader might trip on. Press one to go to its line.` : 'Nothing found. Every heading, name, speech and transition is where a reader expects it.'}</p>
      <div data-testid="check-list">
        {found.slice(0, 150).map((f, k) => (
          <button key={k} className="entry" onClick={() => go(f.blockId)}>
            <b>{f.what}</b>
            <small>p.{layout?.pages[(layout.start.get(f.blockId) ?? 1) - 1]?.label ?? '–'} · <span className="mono">{blocks[f.i]?.text.slice(0, 60) || '(empty)'}</span></small>
          </button>
        ))}
        {found.length > 150 && <p className="hint">The first 150 are shown.</p>}
      </div>
      {format === 'comic' && (
        <>
          <div className="lbl">How full the pages are</div>
          <Toggle label="Say when a page is crowded" hint="Here and in the page planner." on={warn} set={(v) => setSettings({ habits: v })} act="check-habits-on" />
          <p className="hint" data-testid="check-habits">{!warn ? 'Off: nothing is said about how much is on a page.' : full.length ? 'These are habits, not rules. Break them on purpose when the page asks for it.' : 'Every balloon, panel and page is within what usually fits: about 25 words a balloon, 35 a panel, 210 a page.'}</p>
          <div data-testid="check-full">
            {full.slice(0, 80).map((f, k) => <button key={k} className="entry" onClick={() => go(f.blockId)}><b>{f.what}</b><small className="mono">{blocks[f.i]?.text.slice(0, 60) || ''}</small></button>)}
            {full.length > 80 && <p className="hint">The first 80 are shown.</p>}
          </div>
        </>
      )}
    </Sheet>
  );
}

// ---------- go to, bookmarks, notes ----------
function Marks() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('all');
  const notes = useMemo(() => listNotes(blocks, !!profileOf(script.format).letters), [blocks, script.format]);
  const shown = notes.filter((n) => kind === 'all' || (kind === 'none' ? !n.kind : n.kind === kind));
  const marks = script.bookmarks.filter((m) => blocks.some((b) => b.id === m.blockId));
  const where = (blockId: string) => { const i = blocks.findIndex((b) => b.id === blockId); const s = i >= 0 ? scenes[sceneOf(scenes, i)] : undefined; return !s ? '' : book ? s.head : `${W.One} ${s.n}`; }, book = script.format === 'book', W = wordsOf(profileOf(script.format)), comic = script.format === 'comic';
  return (
    <Sheet title="Go to, bookmarks and notes">
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); goToPlace(q); }}>
        <input value={q} placeholder={book ? 'A chapter: 7, or a word of its title' : comic ? 'A page number, or “page 30”' : 'A scene number (12A) or “page 30”'} onChange={(e) => setQ(e.target.value)} aria-label={book ? 'Chapter to go to' : comic ? 'Page to go to' : 'Scene or page to go to'} data-testid="goto-q" />
        <button className="btn primary" type="submit" disabled={!q.trim()} data-act="goto-go">Go</button>
      </form>
      <div className="lbl">Bookmarks</div>
      <div data-testid="bookmark-list">
        {marks.map((m) => (
          <div key={m.id} className="entry flat find-hit">
            <button className="mono" onClick={() => go(m.blockId)}>{m.name}</button>
            <small>{where(m.blockId)}</small>
            <button className="btn sm" onClick={() => dropBookmark(m.id)} aria-label={`Remove the bookmark ${m.name}`}>Remove</button>
          </div>
        ))}
        {!marks.length && <p className="hint">None yet. A bookmark keeps your place {book ? 'in the paragraph' : 'on the line'} you are writing.</p>}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addBookmark(name); setName(''); }}>
        <input value={name} placeholder="A name (or leave empty to use the words there)" onChange={(e) => setName(e.target.value)} aria-label="Name of the bookmark" data-testid="bookmark-name" />
        <button className="btn" type="submit" data-act="bookmark-add">Bookmark this {book ? 'paragraph' : 'line'}</button>
      </form>
      <div className="lbl">Notes in the {book ? 'book' : 'script'} ({notes.length})</div>
      <div className="seg wrap">
        {['all', ...NOTE_KINDS, 'none'].map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)} data-note-filter={k}>{k === 'all' ? 'All' : k === 'none' ? 'Unfiled' : k}</button>)}
      </div>
      <div data-testid="note-list">
        {shown.map((n) => (
          <div key={n.blockId} className="entry flat">
            <button className="mono link-line" onClick={() => go(n.blockId)}>{n.kind && <b className="tag">{n.kind}</b>} {n.text}</button>
            <small>{book ? where(n.blockId) || 'Before the first chapter' : n.sceneNo ? `${W.One} ${n.sceneNo} · ${n.scene}` : `Before the first ${W.one}`}</small>
            <div className="chips small">
              {NOTE_KINDS.map((k) => <button key={k} className={`chip${n.kind === k ? ' on' : ''}`} aria-pressed={n.kind === k} onClick={() => fileNote(n.blockId, n.kind === k ? '' : k)}>{k}</button>)}
            </div>
          </div>
        ))}
        {!shown.length && <p className="hint">{notes.length ? 'No notes of that kind.' : `No notes yet. The note button by the kinds of ${book ? 'text' : 'line'} writes one into the ${book ? 'book' : 'script'}; notes never print.`}</p>}
      </div>
    </Sheet>
  );
}

export function StudioSheets() {
  const sheet = useApp((s) => s.sheet);
  const arg = useApp((s) => s.sheetArg);
  const script = useApp((s) => s.script);
  if (!script) return null;
  if (sheet === 'compare') return <Compare />;
  if (sheet === 'breakdown') return arg ? <SceneBreakdown id={arg} /> : <Breakdown />;
  if (sheet === 'check') return <Check />;
  if (sheet === 'marks') return <Marks />;
  return null;
}
