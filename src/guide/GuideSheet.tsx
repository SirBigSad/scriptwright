// "How a stage play works": a guide, one short chapter at a time.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { GUIDED, PROFILES, TEXT_LEFT, profileOf } from '../model/formats';
import { BALLOON, BALLOONS, PAGE, PANEL, PANELS, PANEL_MOST } from '../model/comic';
import type { El, FormatId, PrintedType, Profile } from '../model/formats';
import { openSheet } from '../ui/actions';
import { Sheet } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { GUIDES } from './index';
import { Picture } from './Picture';
import { startTour } from './start';
import type { Guide, Part } from './types';
import { Words } from './Words';
import './guide.css';

const Openings = lazy(() => import('./ComicSheet').then((m) => ({ default: m.Openings })));
const KINDS: PrintedType[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'];
/** Where a kind of line starts, in words, straight from the figures the page is printed by. */
function place(el: El): string {
  if (el.align === 'center') return 'in the middle';
  if (el.align === 'right') return 'at the right edge';
  return el.left === TEXT_LEFT ? 'at the left margin' : `${el.left} inches from the edge of the paper`;
}

function Kinds({ g, P }: { g: Guide; P: Profile }) {
  return (
    <div className="g-kinds" data-testid="guide-kinds">
      {KINDS.map((t, k) => (
        <div key={t}>
          <span className="g-btn" data-kind={t}>{P.el[t].short}</span>
          <p><Words text={g.kinds[t] ?? ''} format={P.id} /><small>{!P.prose && `Prints ${place(P.el[t])}. `}Next: {P.el[P.enter[t] as PrintedType].short}.<span className="only-wide"> Key: <kbd>Ctrl+{k + 1}</kbd></span></small></p>
        </div>
      ))}
    </div>
  );
}

function Length({ g, P }: { g: Guide; P: Profile }) {
  const mine = useApp((s) => profileOf(s.script?.format).id === g.format);
  const title = useApp((s) => s.script?.title), pages = useApp((s) => s.layout?.pages.length ?? 0);
  return <><p>{P.length.say}</p>{mine && pages > 0 && <p className="g-mine" data-testid="guide-length">“{title}” is {pages} {pages === 1 ? 'page' : 'pages'} now.</p>}</>;
}

function Show({ part, g, P }: { part: Part; g: Guide; P: Profile }) {
  const w = (t: string) => <Words text={t} format={g.format} />;
  if ('p' in part) return <p>{w(part.p)}</p>;
  if ('list' in part) return <ul>{part.list.map((t) => <li key={t}>{w(t)}</li>)}</ul>;
  if ('picture' in part) return <Picture guide={g} />;
  if ('kinds' in part) return <Kinds g={g} P={P} />;
  if ('openings' in part) return <Suspense fallback={null}><Openings guide={g} /></Suspense>;
  if ('limits' in part) return (
    <dl className="g-limits" data-testid="guide-limits">
      <div><dt>{BALLOON} words</dt><dd>in one balloon. Longer ones read better as two.</dd></div>
      <div><dt>{PANEL} words</dt><dd>in one panel, and {PANEL_MOST} at the most.</dd></div>
      <div><dt>{BALLOONS} balloons</dt><dd>in one panel.</dd></div>
      <div><dt>{PAGE} words</dt><dd>on one page.</dd></div>
      <div><dt>5 to {PANELS} panels</dt><dd>on an ordinary page, and 3 or 4 when a lot is happening.</dd></div>
    </dl>
  );
  if ('length' in part) return <Length g={g} P={P} />;
  if ('words' in part) return <dl>{part.words.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{w(b)}</dd></div>)}</dl>;
  return (
    <div className="g-slips">
      {part.slips.map((s) => (
        <div key={s.no}>
          <p className="no"><i>Instead of</i><span>{s.no}</span></p>
          <p className="yes"><i>Try</i><span>{s.yes}</span></p>
          <small>{s.why}</small>
        </div>
      ))}
    </div>
  );
}

export default function GuideSheet() {
  const arg = useApp((s) => s.sheetArg), open = useApp((s) => s.script?.format);
  const id: FormatId = GUIDES[arg as FormatId] ? (arg as FormatId) : GUIDES[profileOf(open).id] ? profileOf(open).id : 'screenplay';
  const g = GUIDES[id]!, P = PROFILES[id];
  const [at, setAt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const go = (k: number) => { setAt(k); top.current?.closest('.content')?.scrollTo({ top: 0 }); };
  useEffect(() => { top.current?.querySelector('.g-nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [at]);
  const c = g.chapters[at], next = g.chapters[at + 1];
  return (
    <Sheet title={`How ${g.a} works`}>
      <div className="guide" ref={top} data-testid="guide" data-guide={id}>
        <nav className="g-nav" aria-label="Chapters">
          {g.chapters.map((x, k) => <button key={x.id} aria-current={k === at ? 'true' : undefined} onClick={() => go(k)} data-chapter={x.id}>{x.title}</button>)}
        </nav>
        <article className="g-chapter" data-testid="guide-chapter" key={`${id} ${c.id}`}>
          {at === 0 && <p className="g-lead"><Words text={g.lead} format={id} /></p>}
          <h3>{c.title}</h3>
          {c.parts.map((p, k) => <Show key={k} part={p} g={g} P={P} />)}
        </article>
        <div className="g-foot">
          {next
            ? <button className="btn primary" onClick={() => go(at + 1)} data-act="guide-next">Next: {next.title}</button>
            : <button className="btn primary" onClick={() => openSheet('new', id)} data-act="guide-start">Start {g.a}</button>}
          <button className="btn" onClick={() => void startTour(id)} data-act="guide-tour">Take the short tour</button>
          <label className="g-other"><span>Another format</span>
            <select value={id} onChange={(e) => { openSheet('guide', e.target.value); go(0); }} data-testid="guide-format">{GUIDED.map((f) => <option key={f} value={f}>{PROFILES[f].name}</option>)}</select>
          </label>
        </div>
      </div>
    </Sheet>
  );
}
