// "This choice" and "What the game remembers": links, conditions and changes picked in plain words.
// Nothing here is typed as code. What the picks mean is in src/model/game.ts.
import { useMemo, useState } from 'react';
import { carries, depths, lineIds, lineNotes, namesOf, sceneNames, sceneWords, startOf, testWords, usesOf, valueFor, valueWords } from '../model/game';
import type { Effect, GameLine, GameVar, Test, VarKind } from '../model/game';
import { wideNow } from '../wide/load';
import { closeSheet, editor, goToBlock, openSheet } from '../ui/actions';
import { IconCheck, IconClose, IconGoto, IconPlus } from '../ui/icons';
import { Sheet, Toggle } from '../ui/Sheets';
import { app, useApp } from '../ui/state';
import { addThing, canStep, dropThing, editLine, editThing, linkLine, newSceneFor, rename, step } from '../ui/story';
import { Late } from '../planning/PlanSheets';
import './game.css';

const KINDS: { id: VarKind; label: string }[] = [{ id: 'flag', label: 'Yes or no' }, { id: 'number', label: 'A number' }, { id: 'text', label: 'Words' }];
/** Asks for something new to remember: its name and what kind of thing it is. */
function NewThing({ done, cancel }: { done: (v: GameVar) => void; cancel?: () => void }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<VarKind>('flag');
  const ok = () => { if (name.trim()) { done(addThing(name, kind)); setName(''); } };
  return (
    <div className="gs-new" data-testid="new-thing">
      <label className="field"><span>What should the game remember?</span><input value={name} autoFocus={!!cancel} placeholder={kind === 'number' ? 'Coins' : kind === 'text' ? 'Name of the boat' : 'Has the key'} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }} data-testid="thing-name" /></label>
      <div className="seg" role="group" aria-label="What kind of thing">{KINDS.map((k) => <button key={k.id} className={kind === k.id ? 'on' : ''} aria-pressed={kind === k.id} onClick={() => setKind(k.id)} data-kind={k.id}>{k.label}</button>)}</div>
      <div className="btns"><button className="btn primary" disabled={!name.trim()} onClick={ok} data-act="thing-add">Remember it</button>{cancel && <button className="btn" onClick={cancel}>Cancel</button>}</div>
    </div>
  );
}
/** A value of the right kind: yes or no, a number, or words. */
function ValueField({ v, value, set, label }: { v: GameVar; value: unknown; set: (x: boolean | number | string) => void; label: string }) {
  const now = valueFor(v.kind, value), [t, setT] = useState(String(now)), [was, setWas] = useState(now);
  if (was !== now) { setWas(now); setT(String(now)); }
  if (v.kind === 'flag') return <select aria-label={label} value={now ? 'yes' : 'no'} onChange={(e) => set(e.target.value === 'yes')}><option value="yes">yes</option><option value="no">no</option></select>;
  const done = () => { const x = valueFor(v.kind, v.kind === 'number' ? Number(t.replace(',', '.')) : t); setT(String(x)); if (x !== now) set(x); };
  return <input aria-label={label} value={t} inputMode={v.kind === 'number' ? 'numeric' : undefined} className={v.kind === 'number' ? 'num' : ''} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} />;
}
const ASK = { flag: [['is', 'is']], number: [['least', 'is at least'], ['most', 'is at most'], ['is', 'is exactly'], ['not', 'is not']], text: [['is', 'is'], ['not', 'is not']] } as const;
const DO = { flag: [['set', 'becomes']], number: [['add', 'goes up by'], ['take', 'goes down by'], ['set', 'becomes']], text: [['set', 'becomes']] } as const;

/** One list of conditions, or of changes. Each row reads as a sentence. */
function Rows({ id, l, what }: { id: string; l: GameLine | undefined; what: 'if' | 'set' }) {
  const vars = useApp((s) => s.script?.game?.vars) ?? [], blocks = useApp((s) => s.blocks), scenes = useMemo(() => sceneNames(blocks).filter((s) => !s.barks), [blocks]);
  const [making, setMaking] = useState<number | null>(null);
  const rows: (Test | Effect)[] = l?.[what] ?? [], put = (next: (Test | Effect)[], join?: string) => editLine(id, { [what]: next } as Partial<GameLine>, join);
  const fresh = (v: GameVar): Test | Effect => (what === 'if' ? { var: v.id, op: v.kind === 'number' ? 'least' : 'is', value: v.kind === 'flag' ? true : v.kind === 'number' ? 1 : '' } : { var: v.id, op: v.kind === 'number' ? 'add' : 'set', value: v.kind === 'flag' ? true : v.kind === 'number' ? 1 : '' });
  const put1 = (k: number, x: Test | Effect, join?: string) => put(k < rows.length ? rows.map((r, n) => (n === k ? x : r)) : [...rows, x], join);
  const choose = (k: number, val: string) => {
    if (val === '+') { setMaking(k); return; }
    if (val === '@') { if (scenes[0]) put1(k, { var: '', seen: scenes[0].id, op: 'is', value: true }); return; }
    const v = vars.find((x) => x.id === val);
    if (v) put1(k, fresh(v));
  };
  const options = (
    <>
      {vars.map((v) => <option key={v.id} value={v.id}>{v.name || 'Unnamed'}</option>)}
      {what === 'if' && <option value="@">A scene the player has been to</option>}
      <option value="+">Something new…</option>
    </>
  );
  return (
    <div className="gs-rows" data-testid={`rows-${what}`}>
      {rows.map((r, k) => {
        const seen = 'seen' in r ? r.seen : undefined, v = vars.find((x) => x.id === r.var), list = v ? (what === 'if' ? ASK : DO)[v.kind] : null;
        return (
          <div key={k} className="gs-row">
            <span className="gs-word">{what === 'if' ? (k === 0 ? 'Only if' : l?.any ? 'or' : 'and') : k === 0 ? 'Then' : 'and'}</span>
            <select aria-label="What it is about" className="gs-thing" value={seen ? '@' : v ? v.id : ''} onChange={(e) => choose(k, e.target.value)}>{!seen && !v && <option value="">No longer remembered</option>}{options}</select>
            {seen && <><select aria-label="Whether the player has been there" value={r.value === false ? 'no' : 'yes'} onChange={(e) => put1(k, { ...(r as Test), value: e.target.value === 'yes' })}><option value="yes">has been to</option><option value="no">has not been to</option></select>
              <select aria-label="Which scene" className="gs-thing" value={seen} onChange={(e) => put1(k, { ...(r as Test), seen: e.target.value })}>{!scenes.some((s) => s.id === seen) && <option value={seen}>A scene that is gone</option>}{scenes.map((s) => <option key={s.id} value={s.id}>{sceneWords(s)}</option>)}</select></>}
            {v && list && (list.length > 1 ? <select aria-label="How" value={r.op} onChange={(e) => put1(k, { ...r, op: e.target.value } as Test)}>{list.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select> : <span className="gs-word">{list[0][1]}</span>)}
            {v && <ValueField v={v} value={v.kind === 'flag' && r.op === 'not' ? r.value === false : r.value} label="What" set={(value) => put1(k, (v.kind === 'flag' && what === 'if' ? { ...r, op: 'is', value } : { ...r, value }) as Test)} />}
            <button className="icon-btn" aria-label={what === 'if' ? 'Remove this condition' : 'Remove this change'} title="Remove" onClick={() => put(rows.filter((_, n) => n !== k))}><IconClose /></button>
          </div>
        );
      })}
      {what === 'if' && rows.length > 1 && <div className="seg" role="group" aria-label="How many of these must be true"><button className={l?.any ? '' : 'on'} aria-pressed={!l?.any} onClick={() => editLine(id, { any: undefined })}>All of them</button><button className={l?.any ? 'on' : ''} aria-pressed={!!l?.any} onClick={() => editLine(id, { any: true })} data-act="if-any">Any one of them</button></div>}
      {making !== null ? <NewThing done={(v) => { put1(making, fresh(v), v.id); setMaking(null); }} cancel={() => setMaking(null)} />
        : vars.length === 0 && what === 'set' ? <button className="btn" onClick={() => setMaking(rows.length)} data-act={`add-${what}`}>Add something to remember</button>
        : <label className="gs-add"><IconPlus /><select aria-label={what === 'if' ? 'Add a condition' : 'Add a change'} value="" onChange={(e) => choose(rows.length, e.target.value)} data-act={`add-${what}`}><option value="" disabled>{what === 'if' ? (rows.length ? 'Another condition' : 'Add a condition') : rows.length ? 'Another change' : 'Add a change'}</option>{options}</select></label>}
    </div>
  );
}

/** A scene to lead to: type to find it, or to name a new one. */
export function Where({ id, focus, done }: { id: string; focus?: boolean; done?: () => void }) {
  const blocks = useApp((s) => s.blocks), l = useApp((s) => s.script?.game?.lines[id]);
  const b = blocks.find((x) => x.id === id), [q, setQ] = useState('');
  const go = b?.type === 'transition', all = sceneNames(blocks).filter((s) => !s.barks), t = q.trim().toLowerCase();
  const found = t ? all.filter((s) => sceneWords(s).toLowerCase().includes(t)) : all, exact = all.some((s) => s.name.toLowerCase() === t);
  const pick = (to: string | undefined) => { linkLine(id, to); setQ(''); done?.(); };
  const make = () => { newSceneFor(id, q.trim() || (b?.type === 'shot' ? b.text.trim() : '')); setQ(''); done?.(); };
  const name = q.trim() || (b?.type === 'shot' ? b.text.trim() : '');
  return (
    <div className="gs-where" data-testid="where">
      <label className="field"><span>Find a scene, or name a new one</span><input value={q} autoFocus={focus} onChange={(e) => setQ(e.target.value)} data-testid="where-find"
        onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (t && found[0]) pick(found[0].id); else if (t) make(); }} /></label>
      <div className="gs-list">
        {go && !t && <button className={`row${l?.to === 'end' ? ' on' : ''}`} onClick={() => pick('end')} data-to="end"><span className="n">■</span><span className="grow"><b>The story ends here</b><small>One of its endings. The line’s own words are its name.</small></span></button>}
        {go && !t && <button className={`row${l?.to === 'join' ? ' on' : ''}`} onClick={() => pick('join')} data-to="join"><span className="n">◆</span><span className="grow"><b>The paths meet here</b><small>The choices above are over, and all of them go on from here.</small></span></button>}
        {found.map((s) => <button key={s.id} className={`row${l?.to === s.id ? ' on' : ''}`} onClick={() => pick(s.id)} data-to={s.id}><span className="n">{s.n}</span><span className="grow"><b>{s.name || `Scene ${s.n}`}</b>{s.omitted && <small>Omitted: it is not in the story now</small>}</span>{l?.to === s.id && <IconCheck />}</button>)}
        {!exact && <button className="row" onClick={make} data-act="where-new"><span className="n">+</span><span className="grow"><b>{name ? `New scene: ${name}` : 'A new scene'}</b><small>It is added after this one, and this leads to it</small></span></button>}
        {l?.to && <button className="row" onClick={() => pick(undefined)} data-act="where-none"><span className="n">–</span><span className="grow"><b>Nowhere yet</b><small>{go ? 'Take the link away' : 'Go on under the choice, or after all of them'}</small></span></button>}
      </div>
    </div>
  );
}

const TITLE: Partial<Record<string, string>> = { shot: 'This choice', transition: 'Where the story goes', scene: 'This scene in the story', character: 'This speech in the story', action: 'This line in the story' };
function LineSheet({ arg }: { arg: string }) {
  const [id, part] = arg.split('|');
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game);
  let i = blocks.findIndex((x) => x.id === id);
  // Words and brackets belong to the name above them.
  while (i > 0 && (blocks[i].type === 'dialogue' || blocks[i].type === 'paren')) i--;
  const b = blocks[i], l = b && game?.lines[b.id];
  const ids = useMemo(() => lineIds(blocks, game), [blocks, game]);
  if (!b || !carries(b)) return <Sheet title="This line in the story"><p className="hint">A note or a chapter title is not part of the story. Put the caret in a scene, a line or a choice.</p></Sheet>;
  // Picked from the page, the writing goes on where it was, on a phone too.
  const back = () => { closeSheet(); if (app.getState().settings.view === 'write') requestAnimationFrame(() => editor.refocus()); };
  if (part === 'to' && (b.type === 'shot' || b.type === 'transition')) return <Sheet title={b.type === 'shot' ? `Where “${b.text.trim() || 'this choice'}” leads` : 'Where the story goes'}><Where id={b.id} focus={!!wideNow()} done={back} /></Sheet>;
  const choice = b.type === 'shot', deep = depths(blocks, game).get(b.id) ?? 1, note = lineNotes(blocks, game).get(b.id), link = choice || b.type === 'transition', join = l?.to === 'join';
  const said: string[] = [];
  if (b.type === 'character') for (let k = i + 1; k < blocks.length && ['dialogue', 'paren', 'note'].includes(blocks[k].type); k++) { const x = ids.get(blocks[k].id); if (x) said.push(x); }
  if (choice) said.push(ids.get(b.id)!);
  const now = b.type === 'transition' ? (l?.to === 'end' ? 'The story ends here' : join ? 'The paths meet here' : l?.to ? note?.goes ?? sceneWordsOf(blocks, l) : 'Nowhere yet') : note?.goes ?? 'Nowhere yet: the story goes on under the choice';
  return (
    <Sheet title={TITLE[b.type] ?? 'This line in the story'}>
      {choice || (b.type === 'transition' && l?.to === 'end') ? !part && <Late key={`${b.id}w`} label={choice ? 'What the player picks' : 'The name of this ending'} value={b.text} placeholder={choice ? 'Open the door' : 'Home again'} commit={(v) => rename(b.id, v.trim())} testid="choice-words" /> : b.text.trim() && <p className="gs-quote">{b.text.trim()}</p>}
      {link && !part && <><div className="lbl">Where it leads</div>
        <button className="row" onClick={() => openSheet('line', `${b.id}|to`)} data-act="line-to"><IconGoto /><span className="grow"><b>{now}</b><small>Choose another scene, or make a new one</small></span></button></>}
      {b.type !== 'scene' && !join && part !== 'set' && <><div className="lbl">{choice ? 'When it is offered' : 'When it is there'}</div>
        {!l?.if?.length && <p className="hint">{choice ? 'Always. Add a condition to offer it only sometimes: only if the player has the key.' : 'Always. Add a condition to show it only sometimes: only if the player has met them before.'}</p>}
        <Rows id={b.id} l={l} what="if" /></>}
      {!join && part !== 'if' && <><div className="lbl">What the game remembers {choice ? 'when it is picked' : b.type === 'scene' ? 'when the player gets here' : 'after it'}</div>
        {!l?.set?.length && <p className="hint">Nothing yet. A game can remember that the player has a key, or how many coins they hold, and later lines can ask about it.</p>}
        <Rows id={b.id} l={l} what="set" /></>}
      {choice && !part && <><div className="lbl">How it works</div>
        <Toggle label="Only once" hint="After the player has picked it, it is not offered again." on={!!l?.once} set={(v) => editLine(b.id, { once: v ? true : undefined })} act="line-once" />
        {(deep > 1 || canStep(i, 1)) && <div className="btns"><button className="btn" disabled={!canStep(i, 1)} onClick={() => step(i, 1)} data-act="line-in">Put it inside the choice above</button><button className="btn" disabled={!canStep(i, -1)} onClick={() => step(i, -1)} data-act="line-out">Take it out again</button></div>}</>}
      {said.length > 0 && !part && <p className="hint" data-testid="line-ids">Line id{said.length > 1 ? 's' : ''} for voice and translation: <code>{said.join(', ')}</code>. {said.length > 1 ? 'They never change' : 'It never changes'}, whatever you edit or move.</p>}
      <div className="btns"><button className="btn primary" onClick={back} data-act="line-done">Done</button>{(game?.vars.length ?? 0) > 0 && <button className="btn" onClick={() => openSheet('things')}>What the game remembers</button>}</div>
    </Sheet>
  );
}
const sceneWordsOf = (blocks: Parameters<typeof sceneNames>[0], l: GameLine): string => { const s = sceneNames(blocks).find((x) => x.id === l.to); return s ? sceneWords(s) : `A scene that is gone${l.name ? ` (${l.name})` : ''}`; };

function Thing({ v, open, toggle }: { v: GameVar; open: boolean; toggle: () => void }) {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game), uses = useMemo(() => usesOf(blocks, game, v.id), [blocks, game, v.id]);
  const N = useMemo(() => namesOf(blocks, game), [blocks, game]);
  const at = (id: string) => blocks.find((b) => b.id === id)?.text.trim() || 'An empty line';
  const place = (id: string, says: string) => <button key={id + says} className="row" onClick={() => { closeSheet(); goToBlock(id); }}><IconGoto /><span className="grow"><b>{at(id)}</b><small>{says}</small></span></button>;
  return (
    <div className={`gs-var${open ? ' open' : ''}`} data-thing={v.id}>
      <button className="row" aria-expanded={open} onClick={toggle}><span className="grow"><b>{v.name || 'Unnamed'}</b><small>Starts as {valueWords(startOf(v))} · asked about {uses.asks.length === 1 ? 'once' : `${uses.asks.length} times`}, changed {uses.changes.length === 1 ? 'once' : `${uses.changes.length} times`}</small></span></button>
      {open && <div className="gs-body">
        <Late key={`${v.id}n`} label="Name" value={v.name} commit={(name) => { if (name.trim()) editThing(v.id, { name: name.trim() }); }} testid="thing-rename" />
        <div className="seg" role="group" aria-label="What kind of thing">{KINDS.map((k) => <button key={k.id} className={v.kind === k.id ? 'on' : ''} aria-pressed={v.kind === k.id} onClick={() => { if (k.id !== v.kind) editThing(v.id, { kind: k.id }); }}>{k.label}</button>)}</div>
        <div className="gs-row"><span className="gs-word">When the story starts it is</span><ValueField v={v} value={v.start} set={(start) => editThing(v.id, { start })} label="At the start" /></div>
        <Late key={`${v.id}t`} label="A note to yourself" value={v.note ?? ''} placeholder="What it stands for" commit={(note) => editThing(v.id, { note })} />
        {uses.changes.map((id) => place(id, `Changes it`))}
        {uses.asks.map((id) => place(id, `Only if ${(game?.lines[id]?.if ?? []).filter((t) => t.var === v.id).map((t) => testWords(t, N)).join(', ')}`))}
        {!uses.asks.length && !uses.changes.length && <p className="hint">No line uses it yet. Put the caret on a choice and press “Remember…”.</p>}
        <div className="btns"><button className="btn danger" onClick={() => dropThing(v.id)} data-act="thing-drop">Stop remembering this</button></div>
      </div>}
    </div>
  );
}
function Things({ arg }: { arg: string | null }) {
  const vars = useApp((s) => s.script?.game?.vars) ?? [];
  const [open, setOpen] = useState<string | null>(arg);
  return (
    <Sheet title="What the game remembers">
      <p className="hint">Things that change while someone plays: whether they have the key, how many coins they hold, what they called the boat. A choice can change them, and a line can wait for them.</p>
      {vars.map((v) => <Thing key={v.id} v={v} open={open === v.id} toggle={() => setOpen(open === v.id ? null : v.id)} />)}
      <div className="lbl">Something new</div>
      <NewThing done={(v) => setOpen(v.id)} />
    </Sheet>
  );
}

export default function GameSheets() {
  const sheet = useApp((s) => s.sheet), arg = useApp((s) => s.sheetArg);
  if (sheet === 'line') return <LineSheet key={arg} arg={arg ?? ''} />;
  if (sheet === 'things') return <Things arg={arg} />;
  return null;
}
