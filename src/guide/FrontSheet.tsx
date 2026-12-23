// The cast, place and time page of a stage play. The list fills itself from everyone who speaks and
// from the character cards; what is typed here is printed instead, and nothing here changes a card.
import { useState } from 'react';
import type { CastLine } from '../model/ast';
import { castList } from '../features/front';
import { closeSheet, openSheet, setFront, setView } from '../ui/actions';
import { Sheet } from '../ui/Sheets';
import { useApp } from '../ui/state';
import './guide.css';

export default function FrontSheet() {
  const script = useApp((s) => s.script)!, blocks = useApp((s) => s.blocks);
  const [name, setName] = useState('');
  const list = castList({ ...script, blocks });
  const save = (rows: CastLine[]) => setFront({ cast: rows.map((c) => ({ name: c.name, who: c.who, ...(c.off ? { off: true as const } : {}) })) });
  const change = (k: number, c: Partial<CastLine>) => save(list.map((x, i) => (i === k ? { ...x, ...c } : x)));
  const move = (k: number, by: number) => { const l = list.slice(), [x] = l.splice(k, 1); l.splice(k + by, 0, x); save(l); };
  const speaks = new Set(blocks.filter((b) => b.type === 'character').map((b) => b.text.replace(/\(.*$/, '').trim().toUpperCase()));
  const known = list.some((c) => c.name.toUpperCase() === name.trim().toUpperCase());
  return (
    <Sheet title="Cast, place and time">
      <p className="hint">{script.front ? 'This page prints after the title page. It is not counted.' : 'Fill in anything here and it prints as a page of its own, after the title page. It is not counted.'}</p>
      <div className="lbl">Cast</div>
      {!list.length && <p className="hint">Nobody speaks yet. As soon as someone does, they are listed here.</p>}
      <div data-testid="front-cast">
        {list.map((c, k) => (
          <div key={c.name} className={`f-role${c.off ? ' off' : ''}`}>
            <label className="field"><span>{c.name.toUpperCase()}</span><input value={c.who} placeholder={c.card || '40s. Runs the shop.'} disabled={c.off} onChange={(e) => change(k, { who: e.target.value })} /></label>
            <div className="f-act">
              <button className="btn sm" disabled={!k} aria-label={`Move ${c.name} up`} onClick={() => move(k, -1)}>↑</button>
              <button className="btn sm" disabled={k === list.length - 1} aria-label={`Move ${c.name} down`} onClick={() => move(k, 1)}>↓</button>
              {speaks.has(c.name.toUpperCase())
                ? <button className="btn sm" aria-label={c.off ? `Put ${c.name} on the list` : `Leave ${c.name} off the list`} onClick={() => change(k, { off: c.off ? undefined : true })}>{c.off ? 'Put back' : 'Leave off'}</button>
                : <button className="btn sm" aria-label={`Remove ${c.name}`} onClick={() => save(list.filter((_, i) => i !== k))}>Remove</button>}
            </div>
          </div>
        ))}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !known) { save([...list, { name: name.trim(), who: '' }]); setName(''); } }}>
        <input value={name} placeholder="Someone who does not speak" onChange={(e) => setName(e.target.value)} aria-label="Add someone who does not speak" data-testid="front-name" />
        <button className="btn" type="submit" disabled={!name.trim() || known} data-act="front-add">Add</button>
      </form>
      <label className="field"><span>Place</span><textarea rows={2} value={script.front?.place ?? ''} placeholder="A repair shop in a seaside town." onChange={(e) => setFront({ place: e.target.value })} data-testid="front-place" /></label>
      <label className="field"><span>Time</span><textarea rows={2} value={script.front?.time ?? ''} placeholder="One night in November." onChange={(e) => setFront({ time: e.target.value })} data-testid="front-time" /></label>
      <label className="field"><span>Notes (music, one actor in two parts, an interval)</span><textarea rows={3} value={script.front?.notes ?? ''} onChange={(e) => setFront({ notes: e.target.value })} data-testid="front-notes" /></label>
      <div className="btns">
        <button className="btn" onClick={() => openSheet('cast')} data-act="front-cards">Character cards</button>
        <button className="btn primary" disabled={!script.front} onClick={() => { closeSheet(); setView('pages'); requestAnimationFrame(() => document.querySelector('[data-page=front]')?.scrollIntoView({ block: 'nearest' })); }} data-act="front-see">See the page</button>
      </div>
    </Sheet>
  );
}
