// The strip above the page: it offers the guide the first time a format is used, and walks the
// writer through a practice script one step at a time. It stands in the page's own column, so it
// never covers what is being written, and it points at the real buttons.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isLyric, profileOf } from '../model/formats';
import type { FormatId } from '../model/formats';
import type { Block } from '../model/ast';
import type { GameData } from '../model/game';
import type { ComicPlan } from '../model/planner';
import { editor, keysBack, openSheet } from '../ui/actions';
import { IconCheck, IconClose } from '../ui/icons';
import { app, useApp } from '../ui/state';
import { GUIDES } from './index';
import { endTour, goStep, startTour } from './start';
import type { Done, Step } from './types';
import { Words } from './Words';
import './guide.css';

/** The strip's buttons leave the caret on the page: what is typed after one of them goes there, and never presses it again. */
const stay = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
const go = (n: number) => { goStep(n); keysBack(); };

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
/** Every line of a game script that leads to a scene that is there. */
const led = (g: GameData | undefined, blocks: readonly Block[]): string[] => { const there = new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id)); return Object.entries(g?.lines ?? {}).filter(([, l]) => l.to && there.has(l.to)).map(([id]) => id); };
/** What a line is, sung lines apart. */
const kindOf = (b: Block, format: FormatId | undefined): string => (isLyric(profileOf(format), b) ? 'sung' : b.type);
const wordsIn = (b: Block): string => b.text.replace(/[()~*]/g, '').trim();

/** What a practice script had in it when the tour began, and which of the writer's own lines a step has been given already. */
interface Practice { id: string; had: ReadonlySet<string>; used: Map<string, string> }
interface Doing { ok: boolean; /** A line a step was given has been turned into another kind, instead of a new one written. */ turned: boolean }
/**
 * Whether the writer has done what the step asks. A step that asks for a line wants one of the writer's
 * own that no step before it was given: turning the line just written into another kind is not it.
 */
function useDone(step: Step | undefined, n: number | null, practice: string | undefined): Doing {
  const blocks = useApp((s) => s.blocks), caret = useApp((s) => s.caret.i), view = useApp((s) => s.settings.view), sheet = useApp((s) => s.sheet);
  const format = useApp((s) => s.script?.format), open = useApp((s) => s.script?.id), plan = useApp((s) => s.script?.comic), game = useApp((s) => s.script?.game);
  const [state, setState] = useState<{ n: number | null; ok: boolean; turned: boolean }>({ n: null, ok: false, turned: false });
  const own = useRef<Practice | null>(null);
  // How things stood when the step began. `again`: it was gone back to with its thing done, which is then wanted once more.
  const was = useRef<{ n: number | null; made: Set<string>; again: boolean }>({ n: null, made: new Set(), again: false });
  const d: Done | undefined = step?.done;
  useEffect(() => {
    if (!practice || open !== practice) { if (!practice) own.current = null; return; }
    if (own.current?.id !== practice) { own.current = { id: practice, had: new Set(blocks.filter((b) => b.text.trim()).map((b) => b.id)), used: new Map() }; was.current = { n: null, made: new Set(), again: false }; }
    const { had, used } = own.current, say = (ok: boolean, turned = false) => setState((s) => (s.n === n && s.turned === turned && (s.ok || !ok) ? s : { n, ok: ok || (s.n === n && s.ok), turned }));
    const there = !!d && (('view' in d && view === d.view) || ('sheet' in d && sheet === d.sheet));
    if (was.current.n !== n) was.current = { n, made: new Set(d && 'drawn' in d ? drawings(plan) : d && 'linked' in d ? led(game, blocks) : []), again: there && was.current.n !== null && n !== null && n < was.current.n };
    if (!d) return;
    if ('view' in d || 'sheet' in d) { if (!there) was.current.again = false; else if (!was.current.again) say(true); return; }
    if ('drawn' in d) { if (drawings(plan).some((x) => !was.current.made.has(x))) say(true); return; }
    if ('linked' in d) { if (led(game, blocks).some((x) => !was.current.made.has(x))) say(true); return; }
    // A break in a book and a panel of a comic are whole with nothing typed.
    const kind = 'made' in d ? d.made : 'sung', bare = (kind === 'transition' && format === 'book') || (kind === 'shot' && format === 'comic');
    const fresh = blocks.findIndex((b) => kindOf(b, format) === kind && !had.has(b.id) && !used.has(b.id) && (bare || wordsIn(b).length > 1));
    if (fresh < 0) { say(false, blocks.some((b) => { const k = used.get(b.id); return !!k && k !== kindOf(b, format) && kindOf(b, format) === kind; })); return; }
    // Not on the first letter: once the caret has left the line, or the writer has paused.
    const b = blocks[fresh], t = window.setTimeout(() => { used.set(b.id, kind); say(true); }, fresh !== caret ? 100 : bare && !b.text.trim() ? 2600 : 1600);
    return () => window.clearTimeout(t);
  }, [blocks, caret, view, sheet, d, n, format, plan, game, practice, open]);
  return state.n === n ? state : { ok: false, turned: false };
}

export default function Coach() {
  const c = useApp((s) => s.coach);
  const g = c ? GUIDES[c.format] : undefined;
  const step = g && c && c.step !== null ? g.steps[c.step] : undefined;
  const { ok: done, turned } = useDone(step, c?.step ?? null, c?.practice);
  // A step that was done says so for a moment, then the next one comes. Not from under an open sheet.
  const sheet = useApp((s) => s.sheet);
  useEffect(() => {
    if (!done || !c || c.step === null || sheet) return;
    const t = window.setTimeout(() => { if (app.getState().coach?.step === c.step) goStep(c.step! + 1); }, 900);
    return () => window.clearTimeout(t);
  }, [done, c, sheet]);
  // The strip grows and shrinks with its words: the line being written stays in sight.
  useEffect(() => { if (c && app.getState().settings.view === 'write') { const f = requestAnimationFrame(() => editor.revealer()); return () => cancelAnimationFrame(f); } }, [c, turned]);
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
      <p aria-live="polite">{done && <span className="coach-ok"><IconCheck />Done.</span>}<span className={done ? 'was-said' : undefined}><Words text={step.say} format={c.format} /></span>{turned && !done && <span className="coach-turned" data-testid="coach-turned">That changed the line you had just written. Undo it, then press Enter first, so that this is a line of its own.</span>}</p>
      {k < last && <button className="coach-x" aria-label="Stop the tour" title="Stop the tour" {...stay} onClick={() => go(last)} data-act="coach-stop"><IconClose /></button>}
      <div className="coach-go">
        <span className="coach-dots" aria-hidden="true">{g.steps.map((_, i) => <i key={i} className={i === k ? 'on' : i < k ? 'was' : ''} />)}</span>
        {k === last
          ? <><button className="btn" {...stay} onClick={() => void endTour(false)} data-act="coach-throw">Throw it away</button><button className="btn primary" {...stay} onClick={() => { void endTour(true); keysBack(); }} data-act="coach-keep">Keep it</button></>
          : <>{k > 0 && <button className="btn" {...stay} onClick={() => go(k - 1)} data-act="coach-back">Back</button>}<button className={`btn${step.done ? '' : ' primary'}`} {...stay} onClick={() => go(k + 1)} data-act="coach-next">{step.done ? 'Skip this' : 'Next'}</button></>}
      </div>
      {step.at && !done && <Ring at={step.at} />}
    </section>
  );
}
