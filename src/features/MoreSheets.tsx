// The sheets for snapshots, find and replace, reports, goals, character cards, plotlines,
// What's new and the crash diary.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { CARD_FIELDS } from '../model/ast';
import { chapterName, chapters, peopleIn } from '../model/book';
import { profileOf, wordsOf } from '../model/formats';
import type { Script } from '../model/ast';
import { CARD_COLORS, Colors, Late } from '../planning/PlanSheets';
import type { Snapshot } from '../store/db';
import { metaOf } from '../store/db';
import { closeSheet, goToBlock, openSheet } from '../ui/actions';
import {
  addPlot, clearDiary, deletePlot, dropCard, dropSnapshot, goBackTo, listProblems, loadSnapshots, renameCharacter, replaceAll, replaceOne, saveReport, sendDiary,
  setCard, setGoal, takeSnapshot, updatePlot,
} from '../ui/more';
import { NEWS } from '../ui/news';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { platform } from '../platform';
import { findAll } from './find';
import { report } from './reports';
import { traitShares } from './notes';
import { dayOf, lastDays, streak, wordCount } from './stats';

const StoryReport = lazy(() => import('../game/Parts').then((m) => ({ default: m.StoryReport })));

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

// ---------- snapshots ----------
function Snapshots() {
  const rev = useApp((s) => s.script?.rev);
  const [name, setName] = useState('');
  const [data, setData] = useState<{ snaps: Snapshot[]; saves: { rev: number; savedAt: string; script: Script }[] } | null>(null);
  const load = () => void loadSnapshots().then(setData);
  useEffect(load, [rev]);
  const size = (s: Script) => { const m = metaOf(s); return `${m.scenes} ${profileOf(m.format).unit[m.scenes === 1 ? 0 : 1]} · ${m.words.toLocaleString()} words`; };
  const doc = wordsOf(profileOf(useApp((s) => s.script?.format))).doc;
  return (
    <Sheet title="Snapshots">
      <p className="hint">A snapshot is a copy of the whole {doc} as it is now, with its drawings. Keep one before a big change; you can go back to it any time. Each {doc} holds up to 40, on this device.</p>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void takeSnapshot(name).then(() => { setName(''); load(); }); }}>
        <input value={name} placeholder="A name, like “Before the new ending”" onChange={(e) => setName(e.target.value)} aria-label="Name of the snapshot" data-testid="snap-name" />
        <button className="btn primary" type="submit" data-act="snap-keep">Keep a snapshot</button>
      </form>
      <div className="lbl">Kept by you</div>
      <div data-testid="snap-list">
        {data && !data.snaps.length && <p className="hint">None yet.</p>}
        {data?.snaps.map((s) => (
          <div key={s.id} className="entry flat">
            <b>{s.name}</b><small>{when(s.at)} · {size(s.script)}</small>
            <div className="btns">
              <button className="btn sm" onClick={async () => { if (await platform().ask(`Go back to “${s.name}”? The ${doc} as it is now is kept as a snapshot first.`)) void goBackTo(s.script, s.name, s); }} data-act="snap-back">Go back to this</button>
              <button className="btn sm danger" onClick={async () => { if (await platform().ask(`Delete the snapshot “${s.name}”?`)) void dropSnapshot(s.id).then(load); }} data-act="snap-delete">Delete</button>
            </div>
          </div>
        ))}
      </div>
      <div className="lbl">Kept by the app: the saves before the newest</div>
      {data && !data.saves.length && <p className="hint">None yet. They appear as you write.</p>}
      {data?.saves.map((v) => (
        <div key={v.rev} className="entry flat">
          <b>Saved {when(v.savedAt)}</b><small>{size(v.script)}</small>
          <div className="btns"><button className="btn sm" onClick={async () => { if (await platform().ask(`Go back to this save? The ${doc} as it is now is kept as a snapshot first.`)) void goBackTo(v.script, `the save of ${when(v.savedAt)}`, { at: v.savedAt }); }} data-act="save-back">Go back to this</button></div>
        </div>
      ))}
    </Sheet>
  );
}

// ---------- find and replace ----------
function Find() {
  const blocks = useApp((s) => s.blocks);
  const layout = useApp((s) => s.layout);
  const [q, setQ] = useState('');
  const [to, setTo] = useState('');
  const [matchCase, setCase] = useState(false);
  const [wholeWord, setWhole] = useState(false);
  const o = useMemo(() => ({ matchCase, wholeWord }), [matchCase, wholeWord]);
  const found = useMemo(() => findAll(blocks, q, o), [blocks, q, o]);
  const book = useApp((s) => s.script?.format === 'book'), cards = useApp((s) => s.script?.cast);
  const names = useMemo(() => (book ? Object.keys(cards ?? {}).sort() : report(blocks, null).characters.map((c) => c.name)), [blocks, book, cards]);
  const inside = useMemo(() => (book ? chapters(blocks) : []), [book, blocks]), chapterOf = (i: number) => { const c = [...inside].reverse().find((x) => x.i <= i); return c ? chapterName(c) : ''; };
  const [who, setWho] = useState('');
  const [newName, setNewName] = useState('');
  const from = names.includes(who) ? who : names[0] ?? '';
  return (
    <Sheet title="Find and replace">
      <label className="field"><span>Find</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} data-testid="find-q" /></label>
      <label className="field"><span>Replace with</span><input value={to} onChange={(e) => setTo(e.target.value)} data-testid="find-to" /></label>
      <Toggle label="Match capitals" hint="“Maya” does not find “MAYA”." on={matchCase} set={setCase} />
      <Toggle label="Whole words only" hint="“art” does not find “party”." on={wholeWord} set={setWhole} />
      <div className="btns">
        <span className="hint" data-testid="find-count" style={{ margin: 0, flex: 1 }}>{q ? `${found.length} ${found.length === 1 ? 'place' : 'places'}` : 'Type what to look for.'}</span>
        <button className="btn primary" disabled={!found.length} onClick={() => replaceAll(q, to, o)} data-act="replace-all">Replace all</button>
      </div>
      <div data-testid="find-list">
        {found.slice(0, 60).map((m) => {
          const t = blocks[m.i]?.text ?? '';
          const a = Math.max(0, m.at - 24), z = Math.min(t.length, m.at + m.len + 30);
          return (
            <div key={m.blockId + ':' + m.at} className="entry flat find-hit">
              <button className="mono" onClick={() => { closeSheet(); goToBlock(m.blockId); }} aria-label={book ? 'Go to this paragraph' : 'Go to this line'}>
                {a > 0 ? '…' : ''}{t.slice(a, m.at)}<mark>{t.slice(m.at, m.at + m.len)}</mark>{t.slice(m.at + m.len, z)}{z < t.length ? '…' : ''}
              </button>
              <small>{book ? chapterOf(m.i) : <>p.{layout?.pages[(layout.start.get(m.blockId) ?? 1) - 1]?.label ?? '–'}</>}</small>
              <button className="btn sm" onClick={() => replaceOne(q, to, o, m)} data-act="replace-one">Replace</button>
            </div>
          );
        })}
        {found.length > 60 && <p className="hint">The first 60 are shown. Replace all changes every one.</p>}
      </div>
      <div className="lbl">Rename a character</div>
      {!names.length ? <p className="hint">{book ? 'Whoever has a card under Characters can be renamed here, everywhere at once.' : 'Nobody speaks in this script yet.'}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); if (renameCharacter(from, newName)) setNewName(''); }}>
          <label className="field"><span>Who</span>
            <select value={from} onChange={(e) => setWho(e.target.value)} data-testid="rename-from">{names.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <label className="field"><span>New name</span><input value={newName} onChange={(e) => setNewName(e.target.value)} data-testid="rename-to" /></label>
          <p className="hint">{book ? 'Changes the name wherever it is written with a capital, and on their card. A word that only looks like the name (“rose”) is left alone.' : 'Changes the name above their lines and wherever it is written, and keeps their card and voice.'}</p>
          <div className="btns"><button className="btn" type="submit" disabled={!newName.trim()} data-act="rename-go">Rename everywhere</button></div>
        </form>
      )}
    </Sheet>
  );
}

// ---------- reports ----------
function Reports() {
  const blocks = useApp((s) => s.blocks);
  const layout = useApp((s) => s.layout);
  const [tab, setTab] = useState<'who' | 'where' | 'scenes' | 'groups' | 'story'>('who');
  const cast = useApp((s) => s.script?.cast ?? {});
  const P = profileOf(useApp((s) => s.script?.format));
  const groups = useMemo(() => traitShares(report(blocks, layout, P).characters, cast), [blocks, layout, cast, P]);
  const r = useMemo(() => report(blocks, layout, P), [blocks, layout, P]);
  const comic = r.totals.panels !== undefined;
  const [one, many] = P.unit;
  const spoken = Math.max(1, r.totals.dialogue);
  return (
    <Sheet title="Reports">
      {comic
        ? <p className="hint" data-testid="report-totals">{r.totals.scenes} {r.totals.scenes === 1 ? 'page' : 'pages'} · {r.totals.panels} {r.totals.panels === 1 ? 'panel' : 'panels'} (most on one page: {r.totals.mostPanels}) · {r.totals.dialogue} words in balloons · {r.totals.pages} typed {r.totals.pages === 1 ? 'page' : 'pages'}</p>
        : <p className="hint" data-testid="report-totals">{r.totals.pages} {r.totals.pages === 1 ? 'page' : 'pages'} · {r.totals.scenes} scenes · {r.totals.words} words ({r.totals.dialogue} spoken, {r.totals.action} in action)</p>}
      <div className="seg">
        <button className={tab === 'who' ? 'on' : ''} onClick={() => setTab('who')} data-tab="report-who">Characters</button>
        {P.intExt && <button className={tab === 'where' ? 'on' : ''} onClick={() => setTab('where')} data-tab="report-where">Places</button>}
        <button className={tab === 'scenes' ? 'on' : ''} onClick={() => setTab('scenes')} data-tab="report-scenes">{many.replace(/^./, (c) => c.toUpperCase())}</button>
        <button className={tab === 'groups' ? 'on' : ''} onClick={() => setTab('groups')} data-tab="report-groups">Groups</button>
        {P.id === 'game' && <button className={tab === 'story' ? 'on' : ''} onClick={() => setTab('story')} data-tab="report-story">Story</button>}
      </div>
      <div className="report" data-testid="report">
        {tab === 'who' && (r.characters.length ? r.characters.map((c) => (
          <button key={c.name} className="entry" onClick={() => openSheet('char', c.name)}>
            <b>{c.name}</b>
            <small>{c.speeches} {comic ? (c.speeches === 1 ? 'balloon' : 'balloons') : c.speeches === 1 ? 'speech' : 'speeches'} · {c.words} words ({Math.round((c.words / spoken) * 100)}% of the talk) · {c.scenes} {c.scenes === 1 ? one : many} · first {comic ? 'on' : 'in'} {one} {c.first}</small>
            <i className="bar"><i style={{ width: `${Math.round((c.words / Math.max(1, r.characters[0].words)) * 100)}%` }} /></i>
          </button>
        )) : <p className="hint">Nobody speaks yet.</p>)}
        {tab === 'where' && (r.places.length ? r.places.map((p) => (
          <div key={p.place} className="entry flat"><b>{p.place}</b><small>{p.scenes} {p.scenes === 1 ? 'scene' : 'scenes'}{p.int ? ` · ${p.int} inside` : ''}{p.ext ? ` · ${p.ext} outside` : ''}</small></div>
        )) : <p className="hint">No scene headings yet.</p>)}
        {tab === 'scenes' && (r.sceneList.length ? r.sceneList.map((s, k) => (
          comic
            ? <div key={k} className="entry flat"><b>{s.head}</b><small>{s.panels} {s.panels === 1 ? 'panel' : 'panels'} · {s.balloons} {s.balloons === 1 ? 'balloon' : 'balloons'} · {s.lettered} words{s.who.length ? ` · ${s.who.join(', ')}` : ''}</small></div>
            : <div key={k} className="entry flat"><b>{P.auto.scene ? '' : `${s.n}. `}{s.head}</b><small>p.{s.page} · {s.length}{s.who.length ? ` · ${s.who.join(', ')}` : ''}</small></div>
        )) : <p className="hint">No {many} yet.</p>)}
        {tab === 'story' && <Suspense fallback={null}><StoryReport /></Suspense>}
        {tab === 'groups' && (
          <>
            <p className="hint">Who gets the talk, by the groups you wrote on the character cards (any words you like: woman, man, 60s, local). A character in two groups counts in both.</p>
            {groups.map((g) => (
              <div key={g.trait} className="entry flat">
                <b>{g.trait === 'not set' ? 'No group set' : g.trait}</b>
                <small>{g.characters} {g.characters === 1 ? 'character' : 'characters'} · {g.speeches} {g.speeches === 1 ? 'speech' : 'speeches'} · {g.words} words · {g.share}% of the talk</small>
                <i className="bar"><i style={{ width: `${g.share}%` }} /></i>
              </div>
            ))}
            {!groups.length && <p className="hint">Nobody speaks yet.</p>}
          </>
        )}
      </div>
      <div className="btns">
        <button className="btn primary" onClick={() => void saveReport('pdf')} data-act="report-pdf">{P.intExt ? 'Save all three as a PDF' : 'Save as a PDF'}</button>
        <button className="btn" onClick={() => void saveReport('text')} data-act="report-text">Save as text</button>
      </div>
    </Sheet>
  );
}

// ---------- goals ----------
function Goals() {
  const days = useApp((s) => s.days);
  const goal = useApp((s) => s.settings.goal);
  const blocks = useApp((s) => s.blocks);
  const pages = useApp((s) => s.layout?.pages.length ?? 0);
  const today = dayOf(new Date());
  const done = Math.max(0, days[today] ?? 0);
  const run = streak(days, today, goal);
  const last = lastDays(days, today, 14);
  const top = Math.max(goal, 1, ...last.map((d) => d.words));
  return (
    <Sheet title="Writing goals">
      <div className="stat-row">
        <div className="stat" data-testid="goal-today"><b>{done}</b><span>{goal ? `of ${goal} words today` : 'words today'}</span></div>
        <div className="stat" data-testid="goal-streak"><b>{run}</b><span>{run === 1 ? 'day' : 'days'} in a row</span></div>
        <div className="stat"><b>{wordCount(blocks)}</b><span>words · {pages} {pages === 1 ? 'page' : 'pages'}</span></div>
      </div>
      {goal > 0 && <i className="bar big"><i style={{ width: `${Math.min(100, Math.round((done / goal) * 100))}%` }} /></i>}
      <label className="field"><span>Words to write each day (0 for no goal)</span>
        <input type="number" inputMode="numeric" min={0} step={50} value={goal || ''} placeholder="0" onChange={(e) => setGoal(+e.target.value)} data-testid="goal-input" />
      </label>
      <div className="lbl">The last two weeks</div>
      <div className="chart" aria-hidden="true">
        {last.map((d) => <i key={d.day} className={goal && d.words >= goal ? 'met' : ''} style={{ height: `${Math.max(2, Math.round((d.words / top) * 100))}%` }} title={`${d.day}: ${d.words}`} />)}
      </div>
      <p className="hint">Words are counted as you write on this device, in everything you write. Cutting takes them away again. A day counts toward the streak when it reaches the goal, or has any words when there is no goal.</p>
      {platform().phone && <p className="hint" data-testid="goal-widget">Today’s words and the streak can sit on the phone’s home screen: hold an empty spot there, choose Widgets, then Scriptwright. A reminder to write is under Settings.</p>}
    </Sheet>
  );
}

// ---------- character cards ----------
function Cast() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const [name, setName] = useState(''), book = script.format === 'book', W = wordsOf(profileOf(script.format));
  const rows = useMemo(() => {
    if (book) {
      // Nobody in a book is told apart by who speaks: a character is whoever has a card, and is found by name.
      const names = Object.keys(script.cast).sort(), seen = new Map<string, number>();
      for (const c of chapters(blocks)) for (const n of peopleIn(blocks, c.i + 1, c.end, names)) seen.set(n, (seen.get(n) ?? 0) + 1);
      return names.map((n) => ({ name: n, line: seen.get(n) ? `named in ${seen.get(n)} ${seen.get(n) === 1 ? 'chapter' : 'chapters'}` : 'not named yet' }));
    }
    const speaking = report(blocks, null).characters;
    const known = new Set(speaking.map((c) => c.name));
    return [...speaking.map((c) => ({ name: c.name, line: `${c.speeches} ${c.speeches === 1 ? 'speech' : 'speeches'} · ${c.scenes} ${c.scenes === 1 ? W.one : W.many}` })),
      ...Object.keys(script.cast).filter((n) => !known.has(n)).sort().map((n) => ({ name: n, line: 'Does not speak yet' }))];
  }, [blocks, script.cast, book, W.one, W.many]);
  return (
    <Sheet title="Characters">
      <p className="hint">{book ? 'Make a card for each person in the book: who they are, what they want, how they talk. Write the name the way the text calls them, and the card shows how many chapters name them.' : 'Everyone who speaks is listed. Press a name to write their card: who they are, what they want, how they talk.'}</p>
      <div data-testid="cast-list">
        {rows.map((c) => {
          const card = script.cast[c.name];
          return (
            <button key={c.name} className="entry" onClick={() => openSheet('char', c.name)}>
              <b>{c.name}{card?.pinned ? ' · pinned' : ''}</b>
              <small>{[card?.role, c.line].filter(Boolean).join(' · ')}</small>
            </button>
          );
        })}
        {!rows.length && <p className="hint">Nobody yet.</p>}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const n = name.trim().toUpperCase(); if (n) { setCard(n, {}); setName(''); openSheet('char', n); } }}>
        <input value={name} placeholder={book ? 'A name, as the text has it: Maya' : 'Someone who has not spoken yet'} onChange={(e) => setName(e.target.value)} aria-label="Name of a new character" data-testid="cast-new" />
        <button className="btn" type="submit" disabled={!name.trim()} data-act="cast-add">Add a card</button>
      </form>
    </Sheet>
  );
}

function Char({ name }: { name: string }) {
  const card = useApp((s) => s.script?.cast[name]);
  return (
    <Sheet title={name}>
      {CARD_FIELDS.map((f) => (
        <Late key={name + f.k} label={f.label} value={card?.[f.k] ?? ''} placeholder={f.hint} many={f.k === 'notes'} commit={(v) => setCard(name, { [f.k]: v })} testid={`char-${f.k}`} />
      ))}
      <Toggle label="Pinned" hint="Keeps this card in the reference drawer, under Cast." on={!!card?.pinned} set={(v) => setCard(name, { pinned: v })} />
      <div className="btns">
        <button className="btn" onClick={() => openSheet('cast')} data-act="char-back">All characters</button>
        {card && <button className="btn danger" onClick={async () => { if (await platform().ask(`Delete the card of ${name}? The words stay as they are.`)) { dropCard(name); openSheet('cast'); } }} data-act="char-delete">Delete the card</button>}
      </div>
      <p className="hint">To change the name everywhere, use Find and replace, Rename a character.</p>
    </Sheet>
  );
}

// ---------- plotlines ----------
function Plots() {
  const script = useApp((s) => s.script)!;
  const scenes = useApp((s) => s.scenes);
  const [name, setName] = useState(''), W = wordsOf(profileOf(script.format));
  return (
    <Sheet title="Plotlines">
      <p className="hint">A plotline is one of the stories running through the {W.doc}: the A story, the B story. Put {W.many} on them from a {W.one}’s card; they show on the cards and as rows on the map.</p>
      <div data-testid="plot-list">
        {script.plots.map((p) => {
          const n = scenes.filter((s) => script.scenes[s.id]?.plots?.includes(p.id)).length;
          return (
            <div key={p.id} className="entry flat">
              <Late key={p.id} label={`${n} ${n === 1 ? W.one : W.many}`} value={p.name} commit={(v) => updatePlot(p.id, { name: v.trim() || p.name })} />
              <Colors value={p.color} set={(color) => updatePlot(p.id, { color: color ?? CARD_COLORS[0].value })} />
              <div className="btns"><button className="btn sm danger" onClick={async () => { if (await platform().ask(`Delete the plotline “${p.name}”? The ${W.many} stay.`)) deletePlot(p.id); }} data-act="plot-delete">Delete</button></div>
            </div>
          );
        })}
        {!script.plots.length && <p className="hint">None yet.</p>}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addPlot(name, CARD_COLORS[script.plots.length % CARD_COLORS.length].value); setName(''); }}>
        <input value={name} placeholder="Name, like “A story” or “The heist”" onChange={(e) => setName(e.target.value)} aria-label="Name of a new plotline" data-testid="plot-new" />
        <button className="btn primary" type="submit" data-act="plot-add">Add a plotline</button>
      </form>
    </Sheet>
  );
}

// ---------- what's new ----------
function News() {
  return (
    <Sheet title={NEWS.title}>
      <ul className="news" data-testid="news">{NEWS.items.map((t, k) => <li key={k}>{t}</li>)}</ul>
      <p className="hint">Not built, because this kind of app cannot do them honestly yet: turning handwriting into typed words, and dictation by the app itself on Windows (your keyboard’s microphone still works there).</p>
      <div className="btns"><button className="btn primary" onClick={closeSheet} data-act="news-ok">Back to writing</button></div>
    </Sheet>
  );
}

// ---------- the crash diary ----------
function Diary() {
  const count = useApp((s) => s.diaryCount);
  const list = count >= 0 ? listProblems() : [];
  return (
    <Sheet title="Problems">
      <p className="hint">When something goes wrong inside the app it is written down here: what it was, when, and the names of the last buttons pressed. Nothing you wrote is ever in it. Nothing is sent unless you send it.</p>
      <div data-testid="diary-list">
        {!list.length && <p className="hint">No problems recorded.</p>}
        {list.map((p) => (
          <div key={p.key} className="entry flat">
            <b>{p.what}</b>
            <small>{when(p.at)} · build {p.build}{p.n > 1 ? ` · ${p.n} times` : ''}</small>
            {p.taps.length > 0 && <small>Before it: {p.taps.join(' › ')}</small>}
          </div>
        ))}
      </div>
      <div className="btns">
        <button className="btn primary" disabled={!list.length} onClick={() => void sendDiary()} data-act="diary-send">Save or share as a text file</button>
        <button className="btn" disabled={!list.length} onClick={clearDiary} data-act="diary-clear">Clear</button>
      </div>
    </Sheet>
  );
}

export function MoreSheets() {
  const sheet = useApp((s) => s.sheet);
  const arg = useApp((s) => s.sheetArg);
  const script = useApp((s) => s.script);
  if (sheet === 'news') return <News />;
  if (sheet === 'diary') return <Diary />;
  if (sheet === 'goals') return <Goals />;
  if (!script) return null;
  if (sheet === 'snapshots') return <Snapshots />;
  if (sheet === 'find') return <Find />;
  if (sheet === 'reports') return <Reports />;
  if (sheet === 'cast') return <Cast />;
  if (sheet === 'char' && arg) return <Char name={arg} />;
  if (sheet === 'plots') return <Plots />;
  return null;
}
