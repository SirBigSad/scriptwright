// The sheets for the pitch page, the reader's copy, sides, the stripboard, days and call sheets,
// location cards, the margins of the printed page, and research on a scene.
import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '../platform';
import { PITCH_FIELDS, PLACE_FIELDS } from '../model/ast';
import type { Strip } from '../model/ast';
import { profileOf, wordsOf } from '../model/formats';
import { Late } from '../planning/PlanSheets';
import { useDragSort } from '../planning/useDragSort';
import { closeSheet, goToBlock, openSheet, pickAndImport } from '../ui/actions';
import {
  addSceneLink, addScenePicture, clearSchedule, dropPlace, dropSceneLink, dropScenePicture, endDayAfter, exportReadersCopy, exportSides, loadPictures,
  movePlaceCard, moveStripTo, nudgeStripBy, openLink, removeDay, renamePlaceEverywhere, saveCallSheet, saveDood, savePitch, savePlaces, setDay, setPitch,
  setPlace, setPrint, sortStrips,
} from '../ui/desk';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { pitchFilled } from './pitch';
import { cardFilled, placeRows } from './places';
import { FOOTER_ROOM, HEADER_ROOM, PRINT_FIELDS, fillLine, revisionName } from './print';
import { PICS_PER_SCENE } from './research';
import type { Picture } from './research';
import { scenesOf, speakers } from './sides';
import { DOOD_KEY, boardOf, dayGroups, dood, eighthsText, sceneFacts, stripTone } from './stripboard';
import type { SceneFact } from './stripboard';

const go = (id: string) => { closeSheet(); goToBlock(id); };
const pages = (e: number) => `${eighthsText(e)} ${e <= 8 ? 'page' : 'pages'}`;
function useFacts(): SceneFact[] {
  const blocks = useApp((s) => s.blocks);
  const rows = useApp((s) => s.scenes);
  const layout = useApp((s) => s.layout);
  return useMemo(() => sceneFacts(blocks, rows, layout), [blocks, rows, layout]);
}

// ---------- the way in ----------
function Desk() {
  const script = useApp((s) => s.script)!;
  const P = profileOf(script.format), W = wordsOf(P);
  const facts = useFacts();
  const places = Object.keys(script.places ?? {}).length;
  const days = (script.schedule?.strips ?? []).filter((s) => s.day).length;
  const research = Object.values(script.scenes).reduce((n, m) => n + (m.links?.length ?? 0) + (m.pics?.length ?? 0), 0);
  const pr = script.print;
  const row = (to: Parameters<typeof openSheet>[0], act: string, name: string, about: string) => (
    <button className="row" onClick={() => openSheet(to)} data-act={act}><span className="grow"><b>{name}</b><small>{about}</small></span></button>
  );
  return (
    <Sheet title="Pitch and production">
      <div className="lbl">To sell it</div>
      {row('pitch', 'desk-pitch', 'Pitch page', pitchFilled(script.pitch) ? 'Logline, synopsis, treatment: written' : 'Logline, synopsis, treatment')}
      <div className="lbl">To get notes</div>
      {row('readers', 'desk-readers', 'Reader’s copy', 'A page a reader opens anywhere; their notes come back')}
      <div className="lbl">{P.id === 'comic' ? 'To make it' : P.intExt ? 'To cast and shoot it' : 'To cast and make it'}</div>
      {P.id !== 'comic' && row('sides', 'desk-sides', 'Sides', 'Only one character’s scenes, their lines marked')}
      {P.intExt && row('strips', 'desk-strips', 'Stripboard', days ? `${days} shooting ${days === 1 ? 'day' : 'days'} · ${facts.length} scenes` : 'Scenes as strips, sorted into shooting days')}
      {P.intExt && row('days', 'desk-days', 'Day-out-of-days and call sheets', 'Who works on which day, and a sheet for each day')}
      {P.intExt && row('places', 'desk-places', 'Locations', places ? `${places} ${places === 1 ? 'card' : 'cards'}` : 'A card for each place: address, contact, notes')}
      {row('breakdown', 'desk-breakdown', 'Breakdown', `Props, wardrobe, vehicles… by ${W.one}`)}
      {!P.intExt && <p className="hint" data-testid="desk-format-note">The stripboard, call sheets and location cards go by headings written INT. or EXT. with a time of day, so they are not offered for a {P.name.toLowerCase()}.{P.id === 'comic' ? ' Sides are for scripts that are spoken.' : ''}</p>}
      <div className="lbl">{W.One} by {W.one}</div>
      {row('research', 'desk-research', 'Research', research ? `${research} ${research === 1 ? 'link or picture' : 'links and pictures'} kept` : `Links and pictures kept with a ${W.one}`)}
      <div className="lbl">On the printed page</div>
      {row('print', 'desk-print', 'Header, footer and CONTINUED', pr ? [pr.header && 'header', pr.footer && 'footer', pr.contd && 'CONTINUED'].filter(Boolean).join(', ') + ' on' : 'All off')}
    </Sheet>
  );
}

// ---------- the pitch page ----------
function Area({ label, value, hint, rows, commit, testid }: { label: string; value: string; hint: string; rows: number; commit: (v: string) => void; testid: string }) {
  const [v, setV] = useState(value);
  const live = useRef({ v, value, commit });
  useEffect(() => { live.current = { v, value, commit }; });
  const done = () => { const c = live.current; if (c.v !== c.value) { c.value = c.v; c.commit(c.v); } };
  useEffect(() => done, []);
  const words = v.trim() ? v.trim().split(/\s+/).length : 0;
  return (
    <label className="field"><span>{label}{rows > 1 && words ? ` · ${words} ${words === 1 ? 'word' : 'words'}` : ''}</span>
      {rows > 1 ? <textarea rows={rows} value={v} placeholder={hint} onBlur={done} onChange={(e) => setV(e.target.value)} data-testid={testid} />
        : <input value={v} placeholder={hint} onBlur={done} onChange={(e) => setV(e.target.value)} data-testid={testid} />}
    </label>
  );
}
function PitchSheet() {
  const script = useApp((s) => s.script)!;
  const [treatment, setTreatment] = useState(false);
  const p = script.pitch;
  // Saving reads the script, so a field still being typed in is written first.
  const save = (kind: 'pdf' | 'text') => { (document.activeElement as HTMLElement | null)?.blur?.(); void savePitch(kind, treatment); };
  return (
    <Sheet title="Pitch page">
      <p className="hint">What the script is, for someone who has not read it. Kept with the script; it is never printed in it.</p>
      {PITCH_FIELDS.map((f) => <Area key={script.id + f.k} label={f.label} value={p?.[f.k] ?? ''} hint={f.hint} rows={f.rows} commit={(v) => setPitch({ [f.k]: v })} testid={`pitch-${f.k}`} />)}
      <Toggle label="Add the treatment" hint="After the first page, on pages of its own length." on={treatment} set={setTreatment} />
      <div className="btns">
        <button className="btn primary" onClick={() => save('pdf')} data-act="pitch-pdf">Save as a PDF</button>
        <button className="btn" onClick={() => save('text')} data-act="pitch-text">Save as text</button>
      </div>
      <p className="hint">The PDF puts the title, the logline, the genre, the tone and the synopsis on one page, in smaller type if it must. If it still runs over, the app says so.</p>
    </Sheet>
  );
}

// ---------- the reader's copy ----------
function Readers() {
  return (
    <Sheet title="Reader’s copy">
      <p className="hint">One file your reader opens in any browser, on a phone or a computer, with no internet and no app. They press a line, write a note, and press Send my notes: that saves or shares a small notes file for them to send back to you.</p>
      <div className="btns"><button className="btn primary" onClick={() => void exportReadersCopy()} data-act="readers-save">Save the reader’s copy</button></div>
      <div className="lbl">When the notes come back</div>
      <p className="hint">Open the notes file here. Each note goes into the script as a note line under the line it is about, with the reader’s name in front. Notes never print. If a line has changed since, its note is found by the line’s words; if the line is gone, the note goes at the end and says so. Undo takes them all out again.</p>
      <div className="btns"><button className="btn" onClick={() => void pickAndImport()} data-act="readers-open">Open a notes file</button></div>
      <p className="hint">Your own notes in the script are not in the reader’s copy.</p>
    </Sheet>
  );
}

// ---------- sides ----------
function Sides() {
  const rows = useApp((s) => s.scenes);
  const blocks = useApp((s) => s.blocks);
  const layout = useApp((s) => s.layout);
  const who = useMemo(() => speakers(rows), [rows]);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const live = rows.filter((s) => !blocks[s.i]?.omitted);
  const choose = (n: string) => { setName(n); setPicked(new Set(n ? scenesOf(rows, n) : [])); };
  const flip = (id: string) => { const next = new Set(picked); if (next.has(id)) next.delete(id); else next.add(id); setPicked(next); };
  const ids = live.filter((s) => picked.has(s.id)).map((s) => s.id);
  return (
    <Sheet title="Sides">
      <p className="hint">A PDF of only the scenes you choose, on their own pages of the script with the true page numbers. Pick a character and every scene they speak in is chosen, with their names and speeches highlighted.</p>
      <label className="field"><span>Whose sides</span>
        <select value={name} onChange={(e) => choose(e.target.value)} data-testid="sides-who">
          <option value="">No one: just the scenes I choose</option>
          {who.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.scenes} {c.scenes === 1 ? 'scene' : 'scenes'})</option>)}
        </select>
      </label>
      <div className="lbl">Scenes ({ids.length} of {live.length})</div>
      <div className="btns">
        <button className="btn" onClick={() => setPicked(new Set(live.map((s) => s.id)))} data-act="sides-all">All</button>
        <button className="btn" onClick={() => setPicked(new Set())} data-act="sides-none">None</button>
      </div>
      <div data-testid="sides-scenes">
        {live.map((s) => (
          <button key={s.id} className={`row${picked.has(s.id) ? ' checked' : ''}`} role="switch" aria-checked={picked.has(s.id)} onClick={() => flip(s.id)} data-scene={s.id}>
            <span className="n">{s.n}</span>
            <span className="grow"><b>{s.head || 'Untitled scene'}</b><small>p.{layout?.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? '–'}{s.who.length ? ` · ${s.who.join(', ')}` : ''}</small></span>
            <span className="switch" />
          </button>
        ))}
        {!live.length && <p className="hint">There are no scenes yet.</p>}
      </div>
      <div className="btns"><button className="btn primary" disabled={busy || !ids.length} onClick={() => { setBusy(true); void exportSides(ids, name).finally(() => setBusy(false)); }} data-act="sides-save">{busy ? 'Making the PDF…' : 'Save the sides as a PDF'}</button></div>
    </Sheet>
  );
}

// ---------- the stripboard ----------
const TONES: { id: string; name: string }[] = [{ id: 'int-day', name: 'Inside, day' }, { id: 'ext-day', name: 'Outside, day' }, { id: 'int-night', name: 'Inside, night' }, { id: 'ext-night', name: 'Outside, night' }];
const Grip = () => <span className="grip" data-grip aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg></span>;

function Strips() {
  const schedule = useApp((s) => s.script?.schedule);
  const facts = useFacts();
  const strips: Strip[] = useMemo(() => boardOf(schedule, facts), [schedule, facts]);
  const by = useMemo(() => new Map(facts.map((f) => [f.id, f])), [facts]);
  const groups = useMemo(() => dayGroups(strips, facts), [strips, facts]);
  const [sel, setSel] = useState<string | null>(null);
  const order = useMemo(() => strips.map((s) => s.id), [strips]);
  const drag = useDragSort(order, moveStripTo);
  const dayOf = new Map(groups.days.map((d) => [d.id, d]));
  const at = sel ? order.indexOf(sel) : -1;
  // A day cannot end twice in a row: the button is there only after a scene that does not end one already.
  const canEnd = (k: number) => !strips[k].day && !strips[k + 1]?.day;
  return (
    <Sheet title="Stripboard">
      <p className="hint" data-testid="strip-count">{facts.length} {facts.length === 1 ? 'scene' : 'scenes'} · {groups.days.length} shooting {groups.days.length === 1 ? 'day' : 'days'} · {groups.loose.length} not in a day yet. Drag a strip by its dots, or press it for buttons. A day ends at its dark strip.</p>
      <div className="strip-key">{TONES.map((t) => <span key={t.id} className={`strip-tone ${t.id}`}>{t.name}</span>)}</div>
      <div className="lbl">Sort the scenes not in a day yet</div>
      <div className="btns">
        <button className="btn" onClick={() => sortStrips('place')} data-act="strip-sort-place">By place</button>
        <button className="btn" onClick={() => sortStrips('light')} data-act="strip-sort-light">By day and night</button>
        <button className="btn" onClick={() => sortStrips('script')} data-act="strip-sort-script">Script order</button>
      </div>
      <div className="strips" data-testid="strips" onPointerDown={drag.onPointerDown}>
        {strips.map((s, k) => {
          const f = by.get(s.id), d = dayOf.get(s.id);
          const on = sel === s.id;
          return (
            <div key={s.id} className={`strip ${s.day ? 'daybreak' : stripTone(f!)}${on ? ' on' : ''}${drag.cls(s.id)}`} data-card-id={s.id} data-strip={s.day ? 'day' : f!.n}>
              <div className="strip-line">
                <Grip />
                <button className="strip-main" onClick={() => setSel(on ? null : s.id)} aria-expanded={on}>
                  {s.day ? <b>End of day {d?.n} · {pages(d?.eighths ?? 0)}</b>
                    : <><b><span className="no">{f!.n}</span> {f!.head}</b><small>{[f!.ie && (f!.ie === 'INT' ? 'Inside' : f!.ie === 'EXT' ? 'Outside' : 'Inside and outside'), f!.light, pages(f!.eighths), f!.who.join(', ')].filter(Boolean).join(' · ')}</small></>}
                </button>
              </div>
              {on && (
                <div className="btns strip-acts">
                  <button className="btn" disabled={k === 0} onClick={() => nudgeStripBy(s.id, -1)} data-act="strip-up">Move up</button>
                  <button className="btn" disabled={k === strips.length - 1} onClick={() => nudgeStripBy(s.id, 1)} data-act="strip-down">Move down</button>
                  {s.day ? <button className="btn danger" onClick={() => { removeDay(s.id); setSel(null); }} data-act="strip-day-remove">Remove this day’s end</button>
                    : <>{canEnd(k) && <button className="btn" onClick={() => endDayAfter(s.id)} data-act="strip-day-end">End the day after this</button>}
                      <button className="btn" onClick={() => openSheet('scene', s.id)} data-act="strip-card">Scene card</button></>}
                </div>
              )}
            </div>
          );
        })}
        {!strips.length && <p className="hint">There are no scenes yet.</p>}
      </div>
      {at < 0 && groups.loose.length > 0 && <p className="hint">Press the last scene of a day, then End the day after this.</p>}
      <div className="btns">
        <button className="btn primary" onClick={() => openSheet('days')} data-act="strip-days">Days and call sheets</button>
        {schedule && <button className="btn danger" onClick={async () => { if (await platform().ask('Put the board back in script order and take out every shooting day? What you typed for each day goes too.')) { clearSchedule(); setSel(null); } }} data-act="strip-clear">Start again</button>}
      </div>
      <p className="hint">Lengths are in eighths of a page, counted from the pages as they print. A scene you write later appears at the end; a scene you delete or omit leaves the board. The board travels with Sync and is in backups.</p>
    </Sheet>
  );
}

// ---------- day out of days, call sheets ----------
function Days() {
  const script = useApp((s) => s.script)!;
  const facts = useFacts();
  const groups = useMemo(() => dayGroups(boardOf(script.schedule, facts), facts), [script.schedule, facts]);
  const table = useMemo(() => dood(groups.days), [groups]);
  const info = script.schedule?.days ?? {};
  if (!groups.days.length) {
    return (
      <Sheet title="Days and call sheets">
        <p className="hint" data-testid="days-none">There are no shooting days yet. On the stripboard, press the last scene of a day and press End the day after this.</p>
        <div className="btns"><button className="btn primary" onClick={() => openSheet('strips')} data-act="days-strips">Open the stripboard</button></div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Days and call sheets">
      <div className="lbl">Day out of days</div>
      <div className="dood-wrap">
        <table className="dood" data-testid="dood">
          <thead><tr><th>Day</th>{groups.days.map((d) => <th key={d.id}>{d.n}</th>)}<th>Work</th><th>Hold</th></tr></thead>
          <tbody>
            {table.map((r) => <tr key={r.name}><th>{r.name}</th>{r.marks.map((m, k) => <td key={k} className={m ? (m === 'H' ? 'hold' : 'work') : ''}>{m}</td>)}<td>{r.work}</td><td>{r.hold}</td></tr>)}
          </tbody>
        </table>
      </div>
      {!table.length && <p className="hint">Nobody speaks in the scheduled scenes yet.</p>}
      <p className="hint" data-testid="dood-key">{DOOD_KEY.split('   ').join(' · ')}. It goes by who speaks in each day’s scenes.</p>
      <div className="btns">
        <button className="btn primary" onClick={() => void saveDood('pdf')} data-act="dood-pdf">Save the table as a PDF</button>
        <button className="btn" onClick={() => void saveDood('text')} data-act="dood-text">As text</button>
      </div>
      <div className="lbl">Call sheets</div>
      <div data-testid="day-list">
        {groups.days.map((d) => (
          <div key={d.id} className="entry flat" data-day={d.n}>
            <b>Day {d.n} · {pages(d.eighths)}</b>
            <small>{d.scenes.length ? `${d.scenes.length === 1 ? 'Scene' : 'Scenes'} ${d.scenes.map((f) => f.n).join(', ')} · ${[...new Set(d.scenes.flatMap((f) => f.who))].join(', ') || 'nobody speaks'}` : 'No scenes in this day'}</small>
            <div className="two">
              <Late key={d.id + 'd'} label="Date" value={info[d.id]?.date ?? ''} placeholder="Mon 3 May" commit={(v) => setDay(d.id, { date: v })} testid="day-date" />
              <Late key={d.id + 'c'} label="Call time" value={info[d.id]?.call ?? ''} placeholder="7:00" commit={(v) => setDay(d.id, { call: v })} testid="day-call" />
            </div>
            <Late key={d.id + 'n'} label="Note for the day" value={info[d.id]?.note ?? ''} many commit={(v) => setDay(d.id, { note: v })} testid="day-note" />
            <div className="btns">
              <button className="btn" onClick={() => { (document.activeElement as HTMLElement | null)?.blur?.(); void saveCallSheet('pdf', d.id); }} data-act="call-pdf">Call sheet as a PDF</button>
              <button className="btn" onClick={() => { (document.activeElement as HTMLElement | null)?.blur?.(); void saveCallSheet('text', d.id); }} data-act="call-text">As text</button>
            </div>
          </div>
        ))}
      </div>
      <div className="btns">
        <button className="btn" onClick={() => { (document.activeElement as HTMLElement | null)?.blur?.(); void saveCallSheet('pdf'); }} data-act="calls-pdf">Every day’s call sheet in one PDF</button>
        <button className="btn" onClick={() => openSheet('strips')} data-act="days-strips">Stripboard</button>
      </div>
      <p className="hint">A call sheet lists the day’s scenes with their cast and what each needs from the breakdown, and the address and contact from each place’s location card.</p>
    </Sheet>
  );
}

// ---------- location cards ----------
function Places() {
  const script = useApp((s) => s.script)!;
  const facts = useFacts();
  const { rows, orphans } = useMemo(() => placeRows(facts, script.places), [facts, script.places]);
  return (
    <Sheet title="Locations">
      <p className="hint">Every place named in a scene heading. Press one to write its card: the address, who to ask, how to get in.</p>
      <div data-testid="place-list">
        {rows.map((r) => (
          <button key={r.place} className="entry" onClick={() => openSheet('place', r.place)}>
            <b>{r.place}</b>
            <small>{r.scenes.length} {r.scenes.length === 1 ? 'scene' : 'scenes'} · {pages(r.eighths)}{cardFilled(r.card) ? ` · ${r.card!.address.trim() || 'card written'}` : ''}</small>
          </button>
        ))}
        {!rows.length && <p className="hint">No scene is set in a named place yet. A heading like INT. KITCHEN - DAY names one.</p>}
      </div>
      {orphans.length > 0 && (
        <div data-testid="place-orphans">
          <div className="lbl">Cards with no scene now</div>
          <p className="hint">The place on these cards is in no heading any more: it was renamed, or its scenes were cut. Open a card to move it to the place’s new name, or delete it.</p>
          {orphans.map((p) => <button key={p} className="entry" onClick={() => openSheet('place', p)}><b>{p}</b><small>In no heading now</small></button>)}
        </div>
      )}
      <div className="btns">
        <button className="btn primary" disabled={!rows.length} onClick={() => void savePlaces('pdf')} data-act="places-pdf">Save the report as a PDF</button>
        <button className="btn" disabled={!rows.length} onClick={() => void savePlaces('text')} data-act="places-text">As text</button>
      </div>
    </Sheet>
  );
}

function Place({ name }: { name: string }) {
  const script = useApp((s) => s.script)!;
  const facts = useFacts();
  const { rows } = useMemo(() => placeRows(facts, script.places), [facts, script.places]);
  const row = rows.find((r) => r.place === name);
  const card = script.places?.[name];
  const [to, setTo] = useState('');
  const [newName, setNewName] = useState('');
  const free = rows.filter((r) => !cardFilled(r.card)).map((r) => r.place);
  return (
    <Sheet title={name}>
      {!row && <p className="hint said" data-testid="place-orphan">No scene is set here now. If the place was renamed in the headings, move this card to its new name.</p>}
      {!row && card && (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (to && movePlaceCard(name, to)) openSheet('place', to); }}>
          <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="The place to move this card to" data-testid="place-move-to" className="pick">
            <option value="">Move the card to…</option>
            {free.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <button className="btn" type="submit" disabled={!to} data-act="place-move">Move</button>
        </form>
      )}
      {PLACE_FIELDS.map((f) => <Late key={name + f.k} label={f.label} value={card?.[f.k] ?? ''} placeholder={f.hint} many={f.k === 'notes' || f.k === 'access'} commit={(v) => setPlace(name, { [f.k]: v })} testid={`place-${f.k}`} />)}
      {row && (
        <>
          <div className="lbl">Scenes set here ({pages(row.eighths)})</div>
          <div data-testid="place-scenes">
            {row.scenes.map((s) => <button key={s.id} className="entry" onClick={() => go(s.id)}><b>{s.n}. {s.head}</b><small>{[s.page && `p.${s.page}`, pages(s.eighths), s.who.join(', ')].filter(Boolean).join(' · ')}</small></button>)}
          </div>
          <div className="lbl">Rename this place in every heading</div>
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const n = newName.trim().toUpperCase(); if (n && renamePlaceEverywhere(name, n)) { setNewName(''); openSheet('place', n); } }}>
            <input value={newName} placeholder="The new name" onChange={(e) => setNewName(e.target.value)} aria-label="New name for this place" data-testid="place-rename" />
            <button className="btn" type="submit" disabled={!newName.trim()} data-act="place-rename-go">Rename</button>
          </form>
          <p className="hint">The card moves with the name. If you retype a heading by hand instead, the card is kept and listed under Cards with no scene now.</p>
        </>
      )}
      <div className="btns">
        <button className="btn" onClick={() => openSheet('places')} data-act="place-back">All locations</button>
        {row && <button className="btn" onClick={() => { (document.activeElement as HTMLElement | null)?.blur?.(); void savePlaces('pdf', name); }} data-act="place-pdf">This place as a PDF</button>}
        {card && <button className="btn danger" onClick={async () => { if (await platform().ask(`Delete the card of ${name}? The headings stay as they are.`)) { dropPlace(name); openSheet('places'); } }} data-act="place-delete">Delete the card</button>}
      </div>
    </Sheet>
  );
}

// ---------- header, footer and CONTINUED ----------
function MarginLine({ label, value, room, commit, testid, sample }: { label: string; value: string; room: number; commit: (v: string) => void; testid: string; sample: (tpl: string) => string }) {
  const [v, setV] = useState(value);
  const set = (next: string, now: boolean) => { setV(next); if (now) commit(next); };
  return (
    <>
      <label className="field"><span>{label}</span><input value={v} placeholder="Leave empty for none" onChange={(e) => set(e.target.value, false)} onBlur={() => { if (v !== value) commit(v); }} data-testid={testid} /></label>
      <div className="chips small" aria-label={`Add to the ${label.toLowerCase()}`}>
        {PRINT_FIELDS.map((f) => <button key={f.k} className="chip" onClick={() => set(`${v}${v && !/\s$/.test(v) ? ' ' : ''}{${f.k}}`, true)} data-field={`${testid}-${f.k}`}>+ {f.label}</button>)}
      </div>
      {v.trim() && <p className="hint" data-testid={`${testid}-sample`}>On page 2 it reads: <span className="mono">{sample(v)}</span>{sample(v).endsWith('...') ? ` (cut to the ${room} letters that fit)` : ''}</p>}
    </>
  );
}
function Print() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const P = profileOf(script.format);
  const pr = script.print ?? {};
  const v = { title: script.titlePage.title || script.title, date: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), page: '2', draft: script.titlePage.draft.split('\n')[0].trim(), revision: revisionName({ revisions: script.revisions, blocks }) };
  return (
    <Sheet title="Header, footer and CONTINUED">
      <p className="hint">These print in the margins of the script pages, so the page count stays exactly as it is. They show in the page view and in the PDF. {P.header ? 'A comic script has its title, issue and writer at the top of every sheet; a header you write here takes their place.' : 'All are off until you turn them on.'}</p>
      {P.intExt
        ? <Toggle label="CONTINUED" hint="(CONTINUED) at the foot of a page and CONTINUED: at the top of the next, when a scene runs over." on={!!pr.contd} set={(on) => setPrint({ contd: on })} />
        : <p className="hint" data-testid="print-format-note">CONTINUED marks are for scripts written in scenes with INT. and EXT.; a {P.name.toLowerCase()} does not use them.</p>}
      <MarginLine key={script.id + 'h'} label="Header" value={pr.header ?? ''} room={HEADER_ROOM} commit={(header) => setPrint({ header })} testid="print-header" sample={(t) => fillLine(t, v, HEADER_ROOM)} />
      <MarginLine key={script.id + 'f'} label="Footer" value={pr.footer ?? ''} room={FOOTER_ROOM} commit={(footer) => setPrint({ footer })} testid="print-footer" sample={(t) => fillLine(t, v, FOOTER_ROOM)} />
      <p className="hint">The header stands above the page number, at the left. Draft is the first line of “Draft or date” on the title page; Revision is the revision colour that is running. A field with nothing to say prints nothing.</p>
      <div className="btns"><button className="btn" onClick={() => openSheet('files')} data-act="print-export">Export</button></div>
    </Sheet>
  );
}

// ---------- research ----------
function ResearchList() {
  const script = useApp((s) => s.script)!;
  const scenes = useApp((s) => s.scenes), W = wordsOf(profileOf(script.format));
  return (
    <Sheet title="Research">
      <p className="hint">Links and pictures kept with a {W.one}. They are never printed in the {W.doc}. Pick a {W.one}, or open Research from a {W.one}’s card.</p>
      <div data-testid="research-scenes">
        {scenes.map((s) => {
          const m = script.scenes[s.id], l = m?.links?.length ?? 0, p = m?.pics?.length ?? 0;
          return <button key={s.id} className="entry" onClick={() => openSheet('research', s.id)}><b>{s.n}. {s.head || `Untitled ${W.one}`}</b><small>{l || p ? [l && `${l} ${l === 1 ? 'link' : 'links'}`, p && `${p} ${p === 1 ? 'picture' : 'pictures'}`].filter(Boolean).join(' · ') : 'Nothing kept yet'}</small></button>;
        })}
        {!scenes.length && <p className="hint">There are no {W.many} yet.</p>}
      </div>
    </Sheet>
  );
}

function Research({ id }: { id: string }) {
  const script = useApp((s) => s.script)!;
  const row = useApp((s) => s.scenes.find((x) => x.id === id));
  const m = script.scenes[id];
  const links = m?.links ?? [];
  const pics = useMemo(() => m?.pics ?? [], [m?.pics]);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [got, setGot] = useState<Map<string, Picture> | null>(null);
  const [big, setBig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const key = pics.map((p) => p.id).join(',');
  useEffect(() => { let on = true; void loadPictures(key ? key.split(',') : []).then((g) => { if (on) setGot(g); }); return () => { on = false; }; }, [key]);
  const W = wordsOf(profileOf(script.format));
  if (!row) return <Sheet title="Research"><p className="hint">This {W.one} is no longer in the {W.doc}.</p></Sheet>;
  const away = got ? pics.filter((p) => !got.has(p.id)) : [];
  const pick = async (list: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    setBusy(true);
    await addScenePicture(id, f);
    setBusy(false);
    if (file.current) file.current.value = '';
  };
  return (
    <Sheet title={`Research for ${W.one} ${row.n}`}>
      <p className="hint">{row.head || `Untitled ${W.one}`}. Nothing here is ever printed in the {W.doc}.</p>
      <div className="lbl">Links</div>
      <div data-testid="link-list">
        {links.map((l) => (
          <div key={l.id} className="entry flat find-hit">
            <button className="mono" onClick={() => openLink(l.url)} data-act="link-open">{l.title || l.url}{l.title && <small>{l.url}</small>}</button>
            <button className="btn sm" onClick={() => dropSceneLink(id, l.id)} aria-label={`Remove the link ${l.title || l.url}`} data-act="link-drop">Remove</button>
          </div>
        ))}
        {!links.length && <p className="hint">None yet. Pressing a link opens it in your browser.</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (addSceneLink(id, url, title)) { setUrl(''); setTitle(''); } }}>
        <label className="field"><span>Web address</span><input value={url} inputMode="url" autoCapitalize="none" placeholder="example.org/an-article" onChange={(e) => setUrl(e.target.value)} data-testid="link-url" /></label>
        <div className="inline-form">
          <input value={title} placeholder="What it is (optional)" onChange={(e) => setTitle(e.target.value)} aria-label="What the link is" data-testid="link-title" />
          <button className="btn primary" type="submit" disabled={!url.trim()} data-act="link-add">Add the link</button>
        </div>
      </form>
      <div className="lbl">Pictures ({pics.length} of {PICS_PER_SCENE})</div>
      <div className="pics" data-testid="pic-list">
        {pics.map((p) => {
          const pic = got?.get(p.id);
          if (!pic) return null;
          return (
            <div key={p.id} className={`pic${big === p.id ? ' big' : ''}`}>
              <button className="pic-show" onClick={() => setBig(big === p.id ? null : p.id)} aria-label={`${big === p.id ? 'Make smaller' : 'Look closer at'} ${p.name || 'the picture'}`}><img src={pic.data} alt={p.name} width={pic.w} height={pic.h} /></button>
              <button className="btn sm" onClick={async () => { if (await platform().ask('Remove this picture? It is deleted from this device.')) void dropScenePicture(id, p.id); }} data-act="pic-drop">Remove</button>
            </div>
          );
        })}
      </div>
      {away.length > 0 && <p className="hint said" data-testid="pic-away">{away.length === 1 ? `1 picture of this ${W.one} is` : `${away.length} pictures of this ${W.one} are`} on the device {away.length === 1 ? 'it was' : 'they were'} added on, not here. A backup file from that device, opened here, brings {away.length === 1 ? 'it' : 'them'}.</p>}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files)} data-testid="pic-file" />
      <div className="btns"><button className="btn" disabled={busy || pics.length >= PICS_PER_SCENE} onClick={() => file.current?.click()} data-act="pic-add">{busy ? 'Adding the picture…' : 'Add a picture'}</button></div>
      <p className="hint" data-testid="pic-note">A picture is made smaller (about 1280 pixels on its longest side) and kept on this device and in backup files. Pictures do not travel with Sync: they would fill your sync repo and slow every sync. Links do travel.</p>
      <div className="btns">
        <button className="btn" onClick={() => openSheet('scene', id)} data-act="research-card">Back to the {W.one}</button>
        <button className="btn" onClick={() => openSheet('research')} data-act="research-all">All {W.many}</button>
      </div>
    </Sheet>
  );
}

export function DeskSheets() {
  const sheet = useApp((s) => s.sheet);
  const arg = useApp((s) => s.sheetArg);
  const script = useApp((s) => s.script);
  if (!script) return null;
  if (sheet === 'desk') return <Desk />;
  if (sheet === 'pitch') return <PitchSheet />;
  if (sheet === 'readers') return <Readers />;
  if (sheet === 'sides') return <Sides />;
  if (sheet === 'strips') return <Strips />;
  if (sheet === 'days') return <Days />;
  if (sheet === 'places') return <Places />;
  if (sheet === 'place') return arg ? <Place key={arg} name={arg} /> : <Places />;
  if (sheet === 'print') return <Print />;
  if (sheet === 'research') return arg ? <Research key={arg} id={arg} /> : <ResearchList />;
  return null;
}
