// The sheets of the planning and production tools: a scene card, a beat, story templates, takes,
// merging a take, revisions and locks.
import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '../platform';
import { profileOf, wordsOf } from '../model/formats';
import type { Block, SceneMeta } from '../model/ast';
import { changeCount, sceneDiff, wordDiff } from '../features/diff';
import { revisionCounts, scenesLocked } from '../features/production';
import {
  applyTemplate, branchScene, clearMarks, closeSheet, deleteBeat, deleteUnit, dropLineTake, dropSceneTake, goToBlock, keepLineTake, mergeTake,
  nudgeScene, omitScene, openSheet, renameUnit, sceneForBeat, setPagesLocked, setSceneMeta, setScenesLocked, startRevision, stopRevision,
  switchTake, updateBeat, useLineTake as pickLineTake,
} from '../ui/actions';
import { toggleScenePlot } from '../ui/more';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { chapters, goalOf } from '../model/book';
import { joinWithPrevious } from '../ui/book';
import { sceneBlocks } from './structure';
import { TEMPLATES } from './templates';

export const CARD_COLORS: { name: string; value: string }[] = [
  { name: 'Terracotta', value: '#C2664A' }, { name: 'Sage', value: '#7C9A82' }, { name: 'Slate', value: '#5E7285' },
  { name: 'Ochre', value: '#C9A24B' }, { name: 'Plum', value: '#8E6C8A' },
];

export function Colors({ value, set }: { value?: string; set: (v: string | undefined) => void }) {
  return (
    <div className="dots" role="radiogroup" aria-label="Colour">
      <button role="radio" aria-checked={!value} className={`dot none${!value ? ' on' : ''}`} aria-label="No colour" onClick={() => set(undefined)} />
      {CARD_COLORS.map((c) => (
        <button key={c.value} role="radio" aria-checked={value === c.value} className={`dot${value === c.value ? ' on' : ''}`} style={{ background: c.value }} aria-label={c.name} onClick={() => set(c.value)} />
      ))}
    </div>
  );
}

/** A text field that writes its value when you leave it or the sheet closes, so one change is one step of undo. */
export function Late({ label, value, commit, many, placeholder, testid }: { label: string; value: string; commit: (v: string) => void; many?: boolean; placeholder?: string; testid?: string }) {
  const [v, setV] = useState(value);
  // What it holds may change from outside while it stands there (the same heading typed on the page):
  // a field nobody has touched follows, so it never writes an older wording back.
  const [seen, setSeen] = useState(value);
  if (value !== seen) { setSeen(value); if (v === seen) setV(value); }
  const live = useRef({ v, value, commit });
  useEffect(() => { live.current = { v, value, commit }; });
  const done = () => { const c = live.current; if (c.v !== c.value) { c.value = c.v; c.commit(c.v); } };
  useEffect(() => done, []);
  const props = { value: v, placeholder, onBlur: done, 'data-testid': testid, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(e.target.value) };
  return <label className="field"><span>{label}</span>{many ? <textarea rows={3} {...props} /> : <input {...props} />}</label>;
}

const day = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

// ---------- a scene card (or an act) ----------
function SceneCard({ id }: { id: string }) {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const head = blocks.find((b) => b.id === id);
  const P = profileOf(script.format), W = wordsOf(P), comic = P.id === 'comic', game = P.id === 'game', book = P.id === 'book';
  if (!head) return <Sheet title={W.One}><p className="hint">This {W.one} is no longer in the {W.doc}.</p></Sheet>;
  if (head.type === 'section') {
    return (
      <Sheet title={book ? 'Part' : comic ? 'Chapter' : 'Act or sequence'}>
        <Late key={id} label="Name" value={head.text} commit={(v) => renameUnit(id, v)} />
        <p className="hint">{book ? 'Deleting a part removes only its title. The chapters' : comic ? 'Deleting a chapter removes only its title line. The pages' : 'Deleting an act removes only its title line. The scenes'} under it stay.</p>
        <div className="btns"><button className="btn danger" onClick={() => deleteUnit(id)}>Delete this title</button></div>
      </Sheet>
    );
  }
  const row = scenes.find((s) => s.id === id);
  const m: SceneMeta | undefined = script.scenes[id];
  const set = (change: Partial<SceneMeta>) => setSceneMeta(id, change);
  const k = scenes.findIndex((s) => s.id === id);
  return (
    <Sheet title={book && !row?.n ? row?.head || W.One : `${W.One} ${row?.n ?? ''}`}>
      <Late key={id + 'h'} label={book ? 'Title' : comic ? 'Added to the heading' : game ? 'Name of the scene' : 'Heading'} value={head.text} placeholder={book ? 'None, only its number' : comic ? 'Spread, or a name of your own' : game ? 'The lamp room' : 'INT. PLACE - DAY'} commit={(v) => renameUnit(id, v)} testid="scene-heading" />
      <Late key={id + 's'} label="What happens" value={m?.synopsis ?? ''} placeholder={row?.syn || 'One or two lines for the card.'} many commit={(v) => set({ synopsis: v })} testid="scene-synopsis" />
      {book && <Late key={`${id}g`} label={`Target in words. It has ${(chapters(blocks).find((c) => c.id === id)?.words ?? 0).toLocaleString()} now`} value={m?.goal ? String(m.goal) : ''} placeholder="None" commit={(v) => set({ goal: goalOf(Number(v.replace(/[^\d]/g, ''))) })} testid="scene-goal" />}
      <div className="lbl">Colour</div>
      <Colors value={m?.color} set={(color) => set({ color })} />
      <div className="lbl">How far along</div>
      <div className="seg">
        {([['', 'Not set'], ['idea', 'Idea'], ['draft', 'Draft'], ['done', 'Done']] as const).map(([v, l]) => (
          <button key={v} className={(m?.status ?? '') === v ? 'on' : ''} onClick={() => set({ status: v || undefined })}>{l}</button>
        ))}
      </div>
      {script.beats.length > 0 && (
        <label className="field"><span>Beat</span>
          <select value={m?.beatId ?? ''} onChange={(e) => set({ beatId: e.target.value || undefined })} data-testid="scene-beat">
            <option value="">No beat</option>
            {script.beats.map((b, i) => <option key={b.id} value={b.id}>{i + 1}. {b.title || 'Untitled beat'}</option>)}
          </select>
        </label>
      )}
      <div className="lbl">Plotlines</div>
      <div className="chips" data-testid="scene-plots">
        {script.plots.map((p) => {
          const on = !!m?.plots?.includes(p.id);
          return <button key={p.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} style={{ '--ribbon': p.color } as React.CSSProperties} onClick={() => toggleScenePlot(id, p.id)}><i />{p.name}</button>;
        })}
        <button className="chip" onClick={() => openSheet('plots')} data-act="scene-plots-edit">{script.plots.length ? 'Edit plotlines' : 'Name the A and B stories'}</button>
      </div>
      <div className="btns">
        <button className="btn primary" onClick={() => { closeSheet(); goToBlock(id); }} data-act="scene-write">Write this {W.one}</button>
        <button className="btn" onClick={() => openSheet('takes', id)} data-act="scene-takes">Takes{m?.takes?.length ? ` (${m.takes.length})` : ''}</button>
        {!book && <button className="btn" onClick={() => openSheet('shots', id)} data-act="scene-shots">{comic ? 'Shot list' : 'Shots'}{m?.shots?.length ? ` (${m.shots.length})` : ''}</button>}
        {!book && <button className="btn" onClick={() => openSheet('breakdown', id)} data-act="scene-breakdown">Needs{m?.items?.length ? ` (${m.items.length})` : ''}</button>}
        <button className="btn" onClick={() => openSheet('research', id)} data-act="scene-research">Research{(m?.links?.length ?? 0) + (m?.pics?.length ?? 0) ? ` (${(m?.links?.length ?? 0) + (m?.pics?.length ?? 0)})` : ''}</button>
        <button className="btn" disabled={k <= 0} onClick={() => nudgeScene(id, -1)}>Move earlier</button>
        <button className="btn" disabled={k < 0 || k >= scenes.length - 1} onClick={() => nudgeScene(id, 1)}>Move later</button>
        {book && <button className="btn" disabled={k <= 0} onClick={() => joinWithPrevious(id)} data-act="scene-join">Join with the one before</button>}
      </div>
      <Toggle label={book ? 'Left out' : 'Omitted'} hint={book ? 'It stays here, but is not counted, numbered or printed.' : `Keeps the ${W.one} number and prints OMITTED in its place.`} on={!!head.omitted} set={(v) => omitScene(id, v)} />
      <div className="btns"><button className="btn danger" onClick={() => deleteUnit(id)} data-act="scene-delete">Delete the {W.one}</button></div>
    </Sheet>
  );
}

// ---------- a beat ----------
function BeatCard({ id }: { id: string }) {
  const script = useApp((s) => s.script)!;
  const scenes = useApp((s) => s.scenes);
  const beat = script.beats.find((b) => b.id === id), W = wordsOf(profileOf(script.format));
  if (!beat) return <Sheet title="Beat"><p className="hint">This beat is no longer on the board.</p></Sheet>;
  const mine = scenes.filter((s) => script.scenes[s.id]?.beatId === id);
  return (
    <Sheet title="Beat">
      <Late key={id + 't'} label="Name" value={beat.title} placeholder="What this moment is" commit={(v) => updateBeat(id, { title: v })} testid="beat-title" />
      <Late key={id + 'x'} label="What happens" value={beat.text} many commit={(v) => updateBeat(id, { text: v })} testid="beat-text" />
      <div className="lbl">Colour</div>
      <Colors value={beat.color} set={(color) => updateBeat(id, { color })} />
      <div className="lbl">{W.Many} for this beat</div>
      {mine.length === 0 && <p className="hint">None yet. To tie a {W.one} that exists to this beat, open its card and choose the beat there.</p>}
      {mine.map((s) => (
        <button key={s.id} className="row" onClick={() => { closeSheet(); goToBlock(s.id); }}><span className="n">{s.n}</span><span className="grow"><b>{s.head || `Untitled ${W.one}`}</b></span></button>
      ))}
      <div className="btns">
        <button className="btn primary" onClick={() => sceneForBeat(id)} data-act="beat-scene">Write a {W.one} for this beat</button>
        <button className="btn danger" onClick={() => deleteBeat(id)}>Delete the beat</button>
      </div>
    </Sheet>
  );
}

// ---------- story templates ----------
function Templates() {
  const P = profileOf(useApp((s) => s.script?.format));
  const has = useApp((s) => (s.script?.beats.length ?? 0) > 0);
  return (
    <Sheet title="Story templates">
      <p className="hint">A template puts its beats on the board, each with a line about what belongs there. On an empty {P.prose ? 'book it also lays out the parts' : 'script it also lays out the acts'}. The words are yours to change.</p>
      {TEMPLATES.map((t) => (
        <div key={t.id} className="tpl" data-tpl={t.id}>
          <b>{t.name}</b><small>{t.beats.length} beats · {t.about}</small>
          <div className="btns">
            {has
              ? <><button className="btn" onClick={() => applyTemplate(t.id, 'add')}>Add to my beats</button><button className="btn" onClick={async () => { if (await platform().ask('Replace the beats on the board with this template? ' + (P.prose ? 'Chapters' : 'Scenes') + ' are not touched.')) applyTemplate(t.id, 'replace'); }}>Replace my beats</button></>
              : <button className="btn primary" onClick={() => applyTemplate(t.id, 'replace')} data-act="use-template">Use this</button>}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

// ---------- takes ----------
function Mini({ blocks }: { blocks: readonly Block[] }) {
  if (!blocks.length) return <div className="mini none">(nothing here)</div>;
  return <>{blocks.map((b) => <div key={b.id} className="mini" data-t={b.type}>{b.text || ' '}</div>)}</>;
}

function Takes({ sceneId }: { sceneId: string | null }) {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const row = scenes.find((s) => s.id === sceneId), W = wordsOf(profileOf(script.format));
  const line = blocks[Math.min(caret.i, blocks.length - 1)] as Block | undefined;
  const lineHere = line && (!row || (caret.i >= row.i && caret.i < row.end)) && line.type !== 'scene' && line.type !== 'pageBreak' ? line : undefined;
  const m = sceneId ? script.scenes[sceneId] : undefined;
  const live = useMemo(() => (sceneId ? sceneBlocks(blocks, sceneId) : []), [blocks, sceneId]);
  return (
    <Sheet title="Takes">
      <p className="hint">A take is another version kept beside the one in the {W.doc}. Nothing is copied into the {W.doc} until you choose it.</p>
      {lineHere && (
        <>
          <div className="lbl">The {script.format === 'book' ? 'paragraph' : 'line'} you are on</div>
          <div className="mini live" data-t={lineHere.type}>{lineHere.text || ' '}</div>
          {(lineHere.takes ?? []).map((t) => (
            <div key={t.id} className="take" data-take={t.id}>
              <p className="words">{wordDiff(lineHere.text, t.text).map((p, i) => <span key={i} className={p.kind}>{p.text}</span>)}</p>
              <div className="btns">
                <button className="btn" onClick={() => pickLineTake(lineHere.id, t.id)} data-act="line-use">Use this wording</button>
                <button className="btn danger" onClick={() => dropLineTake(lineHere.id, t.id)}>Delete</button>
              </div>
            </div>
          ))}
          <div className="btns"><button className="btn" onClick={() => keepLineTake(lineHere.id)} data-act="line-keep">Keep this wording as a take</button></div>
        </>
      )}
      {row && sceneId && (
        <>
          <div className="lbl">{row.n || script.format !== 'book' ? `${W.One} ${row.n}: ` : ''}{row.head || `Untitled ${W.one}`}</div>
          {(m?.takes ?? []).map((t) => {
            const n = changeCount(sceneDiff(live, t.blocks));
            return (
              <div key={t.id} className="take" data-take={t.id}>
                <b>{t.label}{t.from === 'conflict' ? ' · from another device' : ''}</b>
                <small>{day(t.createdAt)} · {n === 0 ? `the same as the ${W.doc}` : `differs in ${n} ${n === 1 ? 'place' : 'places'}`}</small>
                <div className="btns">
                  <button className="btn" disabled={n === 0} onClick={() => openSheet('merge', `${sceneId}|${t.id}`)} data-act="take-compare">Compare and merge</button>
                  <button className="btn" disabled={n === 0} onClick={() => switchTake(sceneId, t.id)} data-act="take-switch">Switch to it</button>
                  <button className="btn danger" onClick={async () => { if (await platform().ask(`Delete “${t.label}”? This cannot be undone.`)) dropSceneTake(sceneId, t.id); }}>Delete</button>
                </div>
              </div>
            );
          })}
          <div className="btns"><button className="btn primary" onClick={() => branchScene(sceneId)} data-act="scene-keep">Keep the {W.one} as it is now as a take</button></div>
        </>
      )}
      {!row && !lineHere && <p className="hint">Put the caret in a line or a {W.one} first.</p>}
    </Sheet>
  );
}

function Merge({ arg }: { arg: string }) {
  const [sceneId, takeId] = arg.split('|');
  const script = useApp((s) => s.script)!, W = wordsOf(profileOf(script.format));
  const blocks = useApp((s) => s.blocks);
  const take = script.scenes[sceneId]?.takes?.find((t) => t.id === takeId);
  const hunks = useMemo(() => (take ? sceneDiff(sceneBlocks(blocks, sceneId), take.blocks) : []), [blocks, sceneId, take]);
  const [pick, setPick] = useState<('mine' | 'theirs')[]>([]);
  if (!take) return <Sheet title="Compare"><p className="hint">This take is gone.</p></Sheet>;
  let k = -1;
  const total = changeCount(hunks);
  const theirs = pick.filter((p) => p === 'theirs').length;
  return (
    <Sheet title={`Compare with ${take.label}`}>
      <p className="hint">Where the two differ, press the version you want. Then merge. The {W.one} as it is now is kept as a take, so nothing is lost.</p>
      {hunks.map((h, i) => {
        if (h.kind === 'same') return <div key={i} className="same">{h.blocks.length === 1 ? h.blocks[0].text || '1 line the same' : `${h.blocks.length} lines the same`}</div>;
        const n = ++k;
        const side = pick[n] ?? 'mine';
        const choose = (s: 'mine' | 'theirs') => setPick((p) => { const out = Array.from({ length: total }, (_, j) => p[j] ?? 'mine'); out[n] = s; return out; });
        return (
          <div key={i} className="hunk" data-hunk={n}>
            <button className={`side${side === 'mine' ? ' on' : ''}`} aria-pressed={side === 'mine'} onClick={() => choose('mine')}><i>In the {W.doc}</i><Mini blocks={h.mine} /></button>
            <button className={`side${side === 'theirs' ? ' on' : ''}`} aria-pressed={side === 'theirs'} onClick={() => choose('theirs')} data-side="theirs"><i>{take.label}</i><Mini blocks={h.theirs} /></button>
          </div>
        );
      })}
      <div className="btns">
        <button className="btn primary" disabled={theirs === 0} onClick={() => mergeTake(sceneId, takeId, pick)} data-act="merge-go">{theirs === 0 ? 'Choose something from the take' : `Merge (${theirs} of ${total} from the take)`}</button>
        <button className="btn" onClick={() => openSheet('takes', sceneId)}>Back</button>
      </div>
    </Sheet>
  );
}

// ---------- revisions and locks ----------
function Production() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const counts = useMemo(() => revisionCounts(blocks), [blocks]);
  const r = script.revisions;
  const active = r.sets.find((s) => s.id === r.active);
  const marked = [...counts.values()].reduce((a, b) => a + b, 0);
  return (
    <Sheet title="Revisions and locks">
      <p className="hint">For a script that is already out with other people. Lock it so numbers stay put, then mark what changes with a colour.</p>
      <div className="lbl">Locks</div>
      {profileOf(script.format).sceneNumbers && <Toggle label="Lock scene numbers" hint="Every scene keeps its number. A new scene gets a letter, like 12A." on={scenesLocked(blocks)} set={setScenesLocked} />}
      <Toggle label="Lock pages" hint="Every page keeps its number. New writing runs onto A-pages, like 12A." on={!!script.lockedPages} set={setPagesLocked} />
      <div className="lbl">Revision colour</div>
      <p className="hint" data-testid="rev-state">{active ? `${active.name} revision is running. Every line you change gets a * in the margin.` : 'No revision is running. Changes are not marked.'}</p>
      <div className="revs">
        {r.sets.map((s) => (
          <button key={s.id} className={`rev${r.active === s.id ? ' on' : ''}`} aria-pressed={r.active === s.id} onClick={() => (r.active === s.id ? stopRevision() : startRevision(s.id))} data-rev={s.id}>
            <i style={{ background: s.color }} /><b>{s.name}</b><small>{counts.get(s.id) ? `${counts.get(s.id)} marked` : ' '}</small>
          </button>
        ))}
      </div>
      <div className="btns">
        {active && <button className="btn" onClick={stopRevision} data-act="rev-stop">Stop marking</button>}
        <button className="btn danger" disabled={!marked} onClick={async () => { if (await platform().ask('Take every revision mark off the script? The writing stays.')) clearMarks(); }}>Clear all marks</button>
      </div>
    </Sheet>
  );
}

export function PlanSheets() {
  const sheet = useApp((s) => s.sheet);
  const arg = useApp((s) => s.sheetArg);
  if (sheet === 'scene' && arg) return <SceneCard key={arg} id={arg} />;
  if (sheet === 'beat' && arg) return <BeatCard key={arg} id={arg} />;
  if (sheet === 'templates') return <Templates />;
  if (sheet === 'takes') return <Takes sceneId={arg} />;
  if (sheet === 'merge' && arg) return <Merge key={arg} arg={arg} />;
  if (sheet === 'production') return <Production />;
  return null;
}
