// The strip above the page: it offers the guide the first time a format is used, and walks the
// writer through a practice script one step at a time. It stands in the page's own column, so it
// never covers what is being written, and it points at the real buttons.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isLyric, profileOf } from '../model/formats';
import type { Block } from '../model/ast';
import type { GameData } from '../model/game';
import type { ComicPlan } from '../model/planner';
import { openSheet } from '../ui/actions';
import { IconCheck, IconClose } from '../ui/icons';
import { app, useApp } from '../ui/state';
import { GUIDES } from './index';
import { endTour, goStep, startTour } from './start';
import type { Done, Step } from './types';
import { Words } from './Words';
import './guide.css';

const selector = (at: NonNullable<Step['at']>) => ('line' in at ? `[data-testid=pill] [data-el="${at.line}"]` : `[data-act="${at.act}"]`);

/** A ring round the button a step is about. It follows it about and takes no presses. */
function Ring({ at }: { at: NonNullable<Step['at']> }) {
  const [r, setR] = useState<DOMRect | null>(null);
  const sheet = useApp((s) => s.sheet), drawer = useApp((s) => s.drawer);
  const sel = selector(at);
  useEffect(() => {
    const find = () => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.offsetParent);
    // On a phone the pill scrolls sideways: bring the button into it.
    find()?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    const look = () => {
      const box = find()?.getBoundingClientRect() ?? null;
      setR((old) => (old && box && old.x === box.x && old.y === box.y && old.width === box.width ? old : box));
    };
    look();
    const t = window.setInterval(look, 150);
    return () => window.clearInterval(t);
  }, [sel]);
  if (!r || sheet || drawer) return null;
  return createPortal(<div className="coach-ring" aria-hidden="true" style={{ left: r.left - 3, top: r.top - 3, width: r.width + 6, height: r.height + 6 }} />, document.querySelector('.app') ?? document.body);
}

/** Every drawing in the planner, by what is drawn: adding a line to an old one counts too. */
const drawings = (plan: ComicPlan | undefined): string[] => Object.entries(plan?.panels ?? {}).filter(([, p]) => p.sketchId).map(([id, p]) => `${id} ${p.rev}`);
/** Every line of a game script that leads somewhere. */
const led = (g: GameData | undefined): string[] => Object.entries(g?.lines ?? {}).filter(([, l]) => l.to).map(([id]) => id);
/** Whether the writer has done what the step asks. `was` is how things stood when it began. */
function useDone(step: Step | undefined, n: number | null): boolean {
  const blocks = useApp((s) => s.blocks), caret = useApp((s) => s.caret.i), view = useApp((s) => s.settings.view), sheet = useApp((s) => s.sheet);
  const format = useApp((s) => s.script?.format), plan = useApp((s) => s.script?.comic), game = useApp((s) => s.script?.game);
  const [ok, setOk] = useState(false);
  const was = useRef<{ n: number | null; made: Set<string> }>({ n: null, made: new Set() });
  const d: Done | undefined = step?.done;
  useEffect(() => {
    const fits = (b: Block) => (d && 'made' in d ? b.type === d.made && ((b.type === 'transition' && format === 'book') || b.text.replace(/[()]/g, '').trim().length > 1) : d && 'sung' in d ? isLyric(profileOf(format), b) && b.text.trim().length > 2 : false);
    if (was.current.n !== n) { was.current = { n, made: new Set(d && 'drawn' in d ? drawings(plan) : d && 'linked' in d ? led(game) : blocks.filter(fits).map((b) => b.id)) }; setOk(false); return; }
    if (!d) return;
    if ('view' in d) { if (view === d.view) setOk(true); return; }
    if ('sheet' in d) { if (sheet === d.sheet) setOk(true); return; }
    if ('drawn' in d) { if (drawings(plan).some((x) => !was.current.made.has(x))) setOk(true); return; }
    if ('linked' in d) { if (led(game).some((x) => !was.current.made.has(x))) setOk(true); return; }
    const fresh = blocks.findIndex((b) => fits(b) && !was.current.made.has(b.id));
    if (fresh < 0) return;
    // Not on the first letter: once the caret has left the line, or the writer has paused.
    const t = window.setTimeout(() => setOk(true), fresh === caret ? 1600 : 100);
    return () => window.clearTimeout(t);
  }, [blocks, caret, view, sheet, d, n, format, plan, game]);
  return ok;
}

export default function Coach() {
  const c = useApp((s) => s.coach);
  const g = c ? GUIDES[c.format] : undefined;
  const step = g && c && c.step !== null ? g.steps[c.step] : undefined;
  const done = useDone(step, c?.step ?? null);
  // A step that was done says so for a moment, then the next one comes. Not from under an open sheet.
  const sheet = useApp((s) => s.sheet);
  useEffect(() => {
    if (!done || !c || c.step === null || sheet) return;
    const t = window.setTimeout(() => { if (app.getState().coach?.step === c.step) goStep(c.step! + 1); }, 900);
    return () => window.clearTimeout(t);
  }, [done, c, sheet]);
  // The cast page is the first sheet: bring it into view when the tour comes to it.
  const front = !!step?.done && 'sheet' in step.done && step.done.sheet === 'front';
  useEffect(() => { if (front) document.querySelector('[data-page=front]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [front]);
  if (!c || !g) return null;
  if (!step) {
    return (
      <section className="coach" aria-label={`New to ${g.a}?`} data-testid="coach">
        <p><b>First time writing {g.a}?</b> See a real page with every part explained, or learn it by doing in two minutes.</p>
        <button className="coach-x" aria-label="No thanks" title="No thanks" onClick={() => app.setState({ coach: null })} data-act="coach-no"><IconClose /></button>
        <div className="coach-go">
          <button className="btn" onClick={() => { app.setState({ coach: null }); openSheet('guide', c.format); }} data-act="coach-guide">How it works</button>
          <button className="btn primary" onClick={() => void startTour(c.format)} data-act="coach-tour">Take the short tour</button>
        </div>
      </section>
    );
  }
  const k = c.step!, last = g.steps.length - 1;
  return (
    <section className="coach" aria-label={`The short tour, step ${k + 1} of ${g.steps.length}`} data-testid="coach" data-step={k}>
      <p aria-live="polite">{done && <span className="coach-ok"><IconCheck />Done.</span>}<span className={done ? 'was-said' : undefined}><Words text={step.say} format={c.format} /></span></p>
      {k < last && <button className="coach-x" aria-label="Stop the tour" title="Stop the tour" onClick={() => goStep(last)} data-act="coach-stop"><IconClose /></button>}
      <div className="coach-go">
        <span className="coach-dots" aria-hidden="true">{g.steps.map((_, i) => <i key={i} className={i === k ? 'on' : i < k ? 'was' : ''} />)}</span>
        {k === last
          ? <><button className="btn" onClick={() => void endTour(false)} data-act="coach-throw">Throw it away</button><button className="btn primary" onClick={() => void endTour(true)} data-act="coach-keep">Keep it</button></>
          : <>{k > 0 && <button className="btn" onClick={() => goStep(k - 1)} data-act="coach-back">Back</button>}<button className={`btn${step.done ? '' : ' primary'}`} onClick={() => goStep(k + 1)} data-act="coach-next">{step.done ? 'Skip this' : 'Next'}</button></>}
      </div>
      {step.at && !done && <Ring at={step.at} />}
    </section>
  );
}
