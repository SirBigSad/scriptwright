// How far each page has come, from the script to the finished page, and its picture: set for one page
// or for several at once, and shown for the whole book.
import { useRef, useState } from 'react';
import { habits, pageName, panelIds } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { STEPS, STEP_NAMES, pageWay, stepOf, wayOf } from '../model/planner';
import type { ComicPlan, Step } from '../model/planner';
import { setSettings } from '../ui/actions';
import { useApp } from '../ui/state';
import { addArt, followBook, goTo, setSteps, takeArt } from './acts';
import { useArt } from './art';
import { WAYS } from './say';
import { planner, usePlanner } from './store';

/** Six small marks, one more filled for every step. */
export function Pips({ step }: { step: Step }) {
  const n = STEPS.indexOf(step);
  return <span className={`pl-pips${step === 'done' ? ' done' : ''}`} aria-hidden="true">{STEPS.slice(1).map((s, k) => <i key={s} className={k < n ? 'on' : ''} />)}</span>;
}
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The whole book's progress in one quiet line. Pressing a part shows only those pages. */
export function ProgressStrip({ pages, comic }: { pages: readonly ComicPage[]; comic: ComicPlan | undefined }) {
  const { only } = usePlanner(), warn = useApp((s) => s.settings.habits), live = pages.filter((p) => !p.omitted), way = wayOf(comic);
  const count = new Map<Step, number>(STEPS.map((s) => [s, 0]));
  for (const p of live) { const s = stepOf(comic, p.id); count.set(s, count.get(s)! + 1); }
  const full = warn ? live.filter((p) => habits(p, way).length).length : 0, there = STEPS.filter((s) => count.get(s)), pick = (x: Step | 'full') => planner.setState({ only: only === x ? null : x });
  return (
    <div className="pl-progress" role="group" aria-label="How far the pages have come. Press one to see only those pages." data-testid="progress">
      {there.map((s) => (
        <button key={s} className={`s-${STEPS.indexOf(s)}${only === s ? ' on' : ''}`} style={{ flexGrow: count.get(s) }} aria-pressed={only === s} onClick={() => pick(s)} data-step={s}>
          <i /><span><b>{count.get(s)}</b> {STEP_NAMES[s].toLowerCase()}</span>
        </button>
      ))}
      {full > 0 && <button className={`full${only === 'full' ? ' on' : ''}`} aria-pressed={only === 'full'} onClick={() => pick('full')} data-step="full"><i /><span><b>{full}</b> crowded</span></button>}
    </div>
  );
}

/** Several pages chosen in the book, marked together. */
export function MarkBar({ pages }: { pages: readonly ComicPage[] }) {
  const marking = usePlanner((s) => s.marking);
  if (!marking) return null;
  const n = marking.length, all = pages.filter((p) => !p.omitted).map((p) => p.id);
  return (
    <div className="pl-mark" role="toolbar" aria-label="Mark the chosen pages" data-testid="mark-bar">
      <div><b>{n ? `${plural(n, 'page')} chosen` : 'Choose the pages'}</b><button className="btn sm" onClick={() => planner.setState({ marking: n === all.length ? [] : all })} data-act="mark-all">{n === all.length ? 'None' : 'All'}</button><button className="btn sm primary" onClick={() => planner.setState({ marking: null })} data-act="mark-done">Stop marking</button></div>
      <div className="steps">{STEPS.map((s) => <button key={s} disabled={!n} onClick={() => setSteps(marking, s)} data-mark={s}><Pips step={s} />{STEP_NAMES[s]}</button>)}</div>
    </div>
  );
}

/** Under a page (or beside it on a PC): its step, its picture, and what is worth a second look. */
export function PageState({ page, comic, full = true }: { page: ComicPage; comic: ComicPlan | undefined; full?: boolean }) {
  const step = stepOf(comic, page.id), ref = comic?.pages[page.id]?.art, got = useArt(ref, 'small'), { art } = usePlanner();
  const file = useRef<HTMLInputElement>(null), stop = useRef(false), [busy, setBusy] = useState<[number, number] | null>(null);
  const own = pageWay(comic, page.id), book = wayOf(comic);
  const pick = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (file.current) file.current.value = '';
    if (!list.length) return;
    stop.current = false;
    try { await addArt(page, list, (n, of) => setBusy([n, of]), () => stop.current); } finally { setBusy(null); }
  };
  return (
    <div className="pl-state" data-testid="page-state">
      <label className="pl-step"><span>How far this page is</span><Pips step={step} />
        <select value={step} onChange={(e) => setSteps([page.id], e.target.value as Step)} data-testid="page-step">{STEPS.map((s) => <option key={s} value={s}>{STEP_NAMES[s]}</option>)}</select></label>
      {ref && got !== null && (
        <div className="seg pl-art" role="group" aria-label="What is shown">
          <button className={art ? '' : 'on'} aria-pressed={!art} onClick={() => planner.setState({ art: false })} data-act="show-rough">Rough</button>
          <button className={art ? 'on' : ''} aria-pressed={art} onClick={() => planner.setState({ art: true })} data-act="show-art">Picture</button>
        </div>
      )}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void pick(e.target.files)} data-testid="art-file" />
      {busy ? <p className="pl-busy" role="status">Making the picture{busy[1] > 1 ? `s small enough to keep: ${busy[0]} of ${busy[1]}` : ' small enough to keep'}… {busy[1] > 1 && <button className="btn sm" onClick={() => { stop.current = true; }} data-act="art-stop">Stop</button>}</p>
        : <div className="pl-art-acts"><button className="btn sm" onClick={() => file.current?.click()} data-act="art-add">{ref ? 'Another picture' : 'Add a picture of the drawn page'}</button>{ref && <button className="btn sm" onClick={() => takeArt(page)} data-act="art-drop">Take it off</button>}</div>}
      <p className="hint">{ref && got === null ? `“${ref.name || 'The picture'}” is on the device it was added on, or was taken off this one. A backup file brings it here.` : ref ? 'Kept on this device and in your backups. Sync does not carry pictures.' : 'Choose several and they go on this page and the ones after it, in the order of their names. They stay on this device and in your backups; sync does not carry them.'}</p>
      {own !== book && <div className="pl-own" data-testid="own-way"><p>This page is still laid out {own === 'down' ? 'as a scroll' : `from ${WAYS[own].short.toLowerCase()}`}, as you made it. The book is {book === 'down' ? 'a scroll' : `read from ${WAYS[book].short.toLowerCase()}`}.</p><button className="btn sm" onClick={() => followBook(page)} data-act="follow-book">Make it follow the book</button></div>}
      {full && <Crowded page={page} />}
    </div>
  );
}
/** What is over the usual habits on a page. Each line leads to its place. */
export function Crowded({ page }: { page: ComicPage }) {
  const warn = useApp((s) => s.settings.habits), way = wayOf(useApp((s) => s.script?.comic)), list = warn ? habits(page, way) : [];
  if (!list.length) return null;
  const own = new Set(panelIds(page));
  return (
    <div className="pl-full" data-testid="crowded">
      <ul>{list.map((h) => { const panel = page.panels.find((x) => x.id === h.id || x.said.some((s) => s.id === h.id || s.lines.includes(h.id))), said = panel?.said.find((s) => s.id === h.id || s.lines.includes(h.id));
        return <li key={h.id + h.kind}><button onClick={() => { goTo(panel?.id && own.has(panel.id) ? panel.id : page.id); planner.setState({ spot: said?.id ?? null, mode: 'page' }); }} aria-label={`${panel?.n ? `Panel ${panel.n}. ` : ''}${h.what}. Go there, on ${pageName(page).toLowerCase()}.`} data-habit={h.kind}>{said ? `Balloon ${said.no}: ${h.what.replace(/ in one balloon/, '')}` : h.what}{/[?.]$/.test(h.what) ? '' : '.'}</button></li>; })}</ul>
      <p>Habits, not rules. <button onClick={() => setSettings({ habits: false })} data-act="habits-off">Stop saying so</button></p>
    </div>
  );
}
