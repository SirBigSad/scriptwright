// The first page of the practice book twice: as a manuscript and as a printed book, with one set of
// numbers. Both are the app's own pages (src/book/pages.ts), drawn as the page view draws them.
import { useEffect, useMemo, useRef, useState } from 'react';
import { faceFor, lettersOf } from '../book/laid';
import type { Letterface } from '../book/laid';
import { loadDivider } from '../book/hyphens';
import { printPages, typedPages } from '../book/pages';
import type { Sheet } from '../book/pages';
import { PagePicture } from '../book/PagesView';
import { bookSpot, firstPage } from './bookspots';
import type { BookSpot } from './bookspots';
import type { Guide } from './types';

interface Shown { name: string; about: string; w: number; h: number; face: Letterface; sheet: Sheet; spots: (BookSpot | null)[] }
const PIN = 24;
function Page({ p, on, pick, guide }: { p: Shown; on: number | null; pick: (k: number) => void; guide: Guide }) {
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setScale(el.clientWidth / p.w));
    setScale(el.clientWidth / p.w);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.w]);
  // The pins stand in the margins with a fine line to what they name; whichever margin has room takes the next one.
  const lane = { l: -PIN, r: -PIN }, left = Math.min(...p.sheet.ink.map((i) => i.x)) / 2;
  const pins: ({ x: number; y: number; tx: number; ty: number } | null)[] = p.spots.map(() => null);
  p.spots.map((s, k) => ({ s, k })).sort((a, b) => (a.s?.y ?? 0) - (b.s?.y ?? 0)).forEach(({ s, k: at }) => {
    if (!s) return;
    const y = (s.y + Math.min(s.h / 2, 8)) * scale, free = (k: 'l' | 'r') => Math.max(y, lane[k] + PIN + 2), k = free('l') <= free('r') + 1 ? 'l' : 'r';
    lane[k] = free(k);
    pins[at] = { x: (k === 'l' ? left : p.w - Math.min(left, 24)) * scale, y: lane[k], tx: (k === 'l' ? s.x - 4 : s.x + s.w + 4) * scale, ty: y };
  });
  const band = on === null ? null : p.spots[on];
  return (
    <figure className="g-bookpage" data-testid={`guide-${p.face === 'times' ? 'typed' : 'print'}`}>
      <figcaption><b>{p.name}</b> {p.about}</figcaption>
      <div ref={box}>
        {scale > 0 && <div aria-hidden="true"><PagePicture s={p.sheet} w={p.w} h={p.h} face={p.face} scale={scale} /></div>}
        {band && <div className="g-band" style={{ left: (band.x - 5) * scale, top: (band.y - 2) * scale, width: (band.w + 10) * scale, height: (band.h + 4) * scale }} />}
        <svg className="g-lines" aria-hidden="true">{pins.map((q, k) => q && <line key={k} className={on === k ? 'on' : ''} x1={q.x} y1={q.y} x2={q.tx} y2={q.ty} />)}</svg>
        {pins.map((q, k) => q && <button key={k} className={`g-pin${on === k ? ' on' : ''}`} style={{ left: q.x, top: q.y }} onClick={() => pick(k)} aria-label={`${k + 1}: ${guide.parts[k].name}, ${p.name.toLowerCase()}`} data-pin={k + 1}>{k + 1}</button>)}
      </div>
    </figure>
  );
}
export function BookPicture({ guide }: { guide: Guide }) {
  const s = useMemo(() => guide.sample(), [guide]), [pages, setPages] = useState<Shown[] | null>(null), [failed, setFailed] = useState(false), [on, setOn] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let here = true;
    void (async () => {
      const typed = await typedPages(s, { type: await lettersOf(faceFor(s, 'typed')) }), print = await printPages(s, { type: await lettersOf(faceFor(s, 'print')), divide: await loadDivider('en-us') });
      const show = (name: string, about: string, p: typeof typed, face: Letterface): Shown => { const sheet = firstPage(p.sheets); return { name, about, w: p.w, h: p.h, face, sheet, spots: guide.parts.map((x) => bookSpot(x, sheet, s.blocks)) }; };
      if (here) setPages([show('Manuscript', 'What an agent or an editor reads', typed, faceFor(s, 'typed')), show('Printed book', 'What a reader holds', print, faceFor(s, 'print'))]);
    })().catch(() => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [s, guide]);
  const pick = (k: number, from: 'pin' | 'list') => { setOn(k); if (from === 'pin') list.current?.children[k]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  return (
    <div className="g-picture book" data-testid="guide-picture">
      <div className="g-books">{pages?.map((p) => <Page key={p.name} p={p} on={on} pick={(k) => pick(k, 'pin')} guide={guide} />) ?? <p>{failed ? 'The pages could not be drawn just now.' : 'Setting the pages…'}</p>}</div>
      <ol className="g-parts" ref={list}>
        {guide.parts.map((part, k) => <li key={part.name} className={on === k ? 'on' : ''}><button onClick={() => pick(k, 'list')} aria-pressed={on === k} data-part={k + 1}><span className="g-no">{k + 1}</span><span className="g-what"><b>{part.name}</b><span>{part.says}</span></span></button></li>)}
      </ol>
    </div>
  );
}
