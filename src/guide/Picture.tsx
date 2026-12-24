// The labelled picture of a page. It is no picture at all: the sample script is laid out by the
// app's own page counting and drawn by the page view, so it can never show a page the app does not print.
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { TEXT_LEFT, lineLeft, profileOf, scenesFor } from '../model/formats';
import type { Profile } from '../model/formats';
import { PAPER, paginate, rowEl } from '../pagination/paginate';
import type { Page } from '../pagination/paginate';
import { pageMargins } from '../features/print';
import { LINE, PX, PrintedPage } from '../ui/PageView';
import type { Guide, PagePart } from './types';

const Drawn = lazy(() => import('./ComicSheet').then((m) => ({ default: m.Drawn })));
const StoryDrawn = lazy(() => import('./GameSheet').then((m) => ({ default: m.StoryDrawn })));
const BookPicture = lazy(() => import('./BookPicture').then((m) => ({ default: m.BookPicture })));
const RIGHT = 7.5, W = PAPER.letter.w * PX, H = PAPER.letter.h * PX;
/** The app's own lines under a choice, told apart by how they begin. */
const NOTE: Partial<Record<NonNullable<PagePart['what']>, RegExp>> = { leads: /^→/, sets: /^Then /, if: /^Only if / };
const NONE = new Map<string, string>();
export interface Spot { part: PagePart; /** The printed rows it covers. */ from: number; to: number; /** Its left and right edge in inches. */ left: number; right: number }

/** Where each named part stands on the first page. A part that is not there is left out (guide.test.ts makes sure none is). */
export function spotsOf(g: Guide): { page: Page; spots: Spot[]; P: Profile; numbers: Map<string, string>; header: ReturnType<typeof pageMargins> } {
  const s = g.sample(), P = profileOf(s.format, s.pageSet);
  const layout = paginate(s.blocks, { paper: s.paper, format: s.format, set: s.pageSet, game: s.game });
  const page = layout.pages[0], spots: Spot[] = [];
  for (const part of g.parts) {
    const b = s.blocks.filter((x) => x.type === part.type)[part.nth ?? 0];
    const mine = (r: Page['rows'][number]) => (r.blockId === b?.id || r.l?.blockId === b?.id || r.r?.blockId === b?.id);
    let from = page.rows.findIndex((r) => mine(r) && (part.what === 'who' ? r.as === 'who' : part.what === 'entrance' ? !!r.under : part.what && NOTE[part.what] ? r.as === 'note' && NOTE[part.what]!.test(r.text) : true));
    // A name beside its speech, or a bracket run into it, has no row of its own: it is on the next one.
    if (from < 0 && b) { const next = s.blocks[s.blocks.indexOf(b) + 1]; from = page.rows.findIndex((r) => r.blockId === next?.id); }
    // A kind of balloon stands in its speaker's own line.
    if (P.cueParen && part.type === 'paren' && b) { const cue = s.blocks[s.blocks.indexOf(b) - 1]; from = page.rows.findIndex((r) => r.blockId === cue?.id); }
    if (from < 0) continue;
    const r = page.rows[from];
    let to = from;
    if (part.what !== 'who' && part.what !== 'number' && part.what !== 'entrance' && !(part.what && NOTE[part.what])) while (page.rows[to + 1] && page.rows[to + 1].kind !== 'blank' && page.rows[to + 1].blockId === r.blockId && page.rows[to + 1].as === r.as) to++;
    const widest = Math.max(...page.rows.slice(from, to + 1).map((x) => x.text.length));
    let left = lineLeft(rowEl(P, r), widest, RIGHT), right = left + widest / 10;
    if (part.what === 'number') { left = r.no ? TEXT_LEFT : 0.75; right = left + 0.2; }
    else if (r.tag && part.type === 'character') { left = P.el.character.left; right = left + r.tag.length / 10; to = from; }
    else if (P.cueParen && part.type === 'paren') { left += Math.max(0, r.text.indexOf('(')) / 10; to = from; }
    spots.push({ part, from, to, left, right });
  }
  return { page, spots, P, numbers: new Map(P.sceneNumbers && P.letters ? scenesFor(s.blocks, P).map((x) => [x.id, x.n]) : []), header: pageMargins(s, layout, '') };
}

const PIN = 24;
/** The lines of one part by themselves, large enough to read on a phone, made smaller only where they would be cut off. */
function CloseUp({ s, page, draw, room }: { s: Spot; page: Page; draw: (p: Page) => React.ReactNode; room: number }) {
  const left = s.part.what === 'number' ? s.left : s.left - 0.1, wide = (s.part.what === 'number' ? 3 : s.right - left + 0.15) * PX;
  const k = Math.min(1, Math.max(120, (room || 340) - 62) / wide), last = Math.min(s.to, s.from + 2);
  const only = { ...page, rows: page.rows.map((r, i) => (i >= s.from && i <= last ? r : { kind: 'blank' as const, text: '', blockId: null })) };
  return (
    <span className="g-close" aria-hidden="true" style={{ height: ((last - s.from + 1) * LINE) * k + 10 }}>
      <span style={{ width: W, height: H, transform: `translate(${-left * PX * k}px, ${-(PX + s.from * LINE) * k + 5}px) scale(${k})` }}>{draw(only)}</span>
    </span>
  );
}
export function Picture({ guide }: { guide: Guide }) {
  return guide.book ? <Suspense fallback={null}><BookPicture guide={guide} /></Suspense> : <ScriptPicture guide={guide} />;
}
function ScriptPicture({ guide }: { guide: Guide }) {
  const { page, spots, P, numbers, header } = useMemo(() => spotsOf(guide), [guide]);
  const [on, setOn] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLOListElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current!;
    const fit = () => setScale(el.clientWidth / W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const last = Math.max(...spots.map((s) => s.to)), tall = Math.min(H, PX + (last + 3.5) * LINE);
  // The pins stand in the margins, where they cover nothing, each with a fine line to what it names.
  // Whichever margin has room at that height takes it; one that has to give way moves down a little.
  const lane = { l: -PIN, r: -PIN };
  const pins = spots.map((s) => {
    const y = (PX + (s.from + 0.5) * LINE) * scale, free = (k: 'l' | 'r') => Math.max(y, lane[k] + PIN + 2);
    const k = s.part.what === 'number' ? 'l' : free('r') <= free('l') + 1 ? 'r' : 'l';
    const at = { x: (k === 'l' ? 0.42 : 8.08) * PX * scale, y: free(k), tx: (k === 'l' ? (page.rows[s.from].no && s.part.what !== 'number' ? TEXT_LEFT : s.left) * PX - 6 : s.right * PX + 6) * scale, ty: y };
    lane[k] = at.y;
    return at;
  });
  const draw = (p: Page) => <PrintedPage page={p} w={W} h={H} right={RIGHT} numbers={numbers} showNumber={false} revs={NONE} P={P} m={header?.[0]} perPage={54} />;
  const pick = (k: number, from: 'pin' | 'list') => {
    setOn(k);
    if (from === 'pin') list.current?.children[k]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  return (
    <div className={`g-picture${guide.comic || guide.game ? ' both' : ''}`} data-testid="guide-picture">
      <div className="g-page" ref={box} style={{ height: tall * scale }}>
        <div className="g-paper" aria-hidden="true" style={{ transform: `scale(${scale})`, width: W, height: H }}>
          {on !== null && <div className="g-band" style={{ top: PX + spots[on].from * LINE - 3, height: (spots[on].to - spots[on].from + 1) * LINE + 6, left: spots[on].left * PX - 8, width: (spots[on].right - spots[on].left) * PX + 16 }} />}
          {draw(page)}
        </div>
        <svg className="g-lines" aria-hidden="true">{pins.map((p, k) => <line key={k} className={on === k ? 'on' : ''} x1={p.x} y1={p.y} x2={p.tx} y2={p.ty} />)}</svg>
        {page.rows.length > last + 2 && <span className="g-more" aria-hidden="true" />}
        {spots.map((s, k) => (
          <button key={k} className={`g-pin${on === k ? ' on' : ''}`} style={{ left: pins[k].x, top: pins[k].y }} onClick={() => pick(k, 'pin')} aria-label={`${k + 1}: ${s.part.name}`} data-pin={k + 1}>{k + 1}</button>
        ))}
      </div>
      {guide.comic && <Suspense fallback={null}><Drawn guide={guide} on={on} pick={(k) => pick(k, 'pin')} /></Suspense>}
      {guide.game && <Suspense fallback={null}><StoryDrawn guide={guide} on={on} pick={(k) => pick(k, 'pin')} /></Suspense>}
      <ol className="g-parts" ref={list}>
        {spots.map((s, k) => (
          <li key={k} className={on === k ? 'on' : ''}>
            <button onClick={() => pick(k, 'list')} aria-pressed={on === k} data-part={k + 1}>
              <span className="g-no">{k + 1}</span>
              <span className="g-what"><b>{s.part.name}</b><span>{s.part.says}</span></span>
              {/* The same lines again, close enough to read on a phone. */}
              <CloseUp s={s} page={page} draw={draw} room={list.current?.clientWidth ?? 0} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
