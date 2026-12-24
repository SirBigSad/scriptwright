// The practice comic as it may look when it is drawn: one page with the same numbers on it as its
// script, and the whole of it as facing pages. Drawn by the planner's own picture of a page.
import { useMemo } from 'react';
import { comicPages, pageName, panelIds, sideOf } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { openings, planPage } from '../model/planner';
import { PagePicture } from '../comic/Picture';
import { layOut } from '../comic/laid';
import type { Laid } from '../comic/laid';
import { PAGE_H } from '../model/planner';
import '../comic/comic.css';
import { artRows } from './comicart';
import type { Guide } from './types';

function useSample(guide: Guide) {
  return useMemo(() => {
    const s = guide.sample(), { rows, comic } = artRows(s), pages = comicPages(s.blocks);
    const laid = new Map(pages.map((p) => [p.id, layOut(p, planPage(panelIds(p), comic, p.id, p.spread), comic)]));
    return { s, comic, pages, laid, sketches: Object.fromEntries(rows.map((r) => [r.id, r])) };
  }, [guide]);
}
/** Where a part of the script stands on the drawn page, in the page's own units. */
export function artSpots(guide: Guide, s: ReturnType<Guide['sample']>, laid: Laid): ({ x: number; y: number } | null)[] {
  return guide.parts.map((part) => {
    const b = s.blocks.filter((x) => x.type === part.type)[part.nth ?? 0];
    if (!b || !part.art) return null;
    if (part.type === 'scene') return { x: 26, y: 26 };
    const at = s.blocks.indexOf(b), head = s.blocks.slice(0, at + 1).findLast((x) => x.type === 'shot');
    const p = laid.plan.panels.find((x) => x.id === head?.id);
    if (!p) return null;
    // The panel by its own number in the corner, what we see on the drawing.
    if (part.type === 'shot') return { x: p.r.x + p.r.w - 14, y: p.r.y + p.r.h - 46 };
    if (part.type === 'action') return { x: p.r.x + p.r.w * 0.47, y: p.r.y + p.r.h * 0.72 };
    const cue = s.blocks.slice(0, at + 1).findLast((x) => x.type === 'character'), w = laid.said.get(p.id)?.balloons.find((x) => x.id === cue?.id);
    if (!w) return null;
    const x = p.r.x + w.x, y = p.r.y + w.y;
    // Beside the balloon, over none of its words.
    const l = x - w.w / 2, r = x + w.w / 2;
    if (part.what === 'number') return { x: l - 34, y: y - w.h / 2 + 16 };
    if (part.type === 'character' && w.tail) return { x: p.r.x + w.tail.x, y: p.r.y + w.tail.y + 14 };
    if (part.type === 'paren') return { x: l - 6, y: y + w.h / 2 + 14 };
    return w.kind === 'caption' ? { x: r + 32, y } : part.type === 'character' ? { x: l + 6, y: y + w.h / 2 + 24 } : { x: r + 8, y: y + w.h / 2 - 8 };
  });
}
export function Drawn({ guide, on, pick }: { guide: Guide; on: number | null; pick: (k: number) => void }) {
  const { s, comic, pages, laid, sketches } = useSample(guide), L = laid.get(pages[0].id)!;
  const spots = useMemo(() => artSpots(guide, s, L), [guide, s, L]);
  return (
    <div className="g-drawn cp" data-testid="guide-drawn">
      <PagePicture laid={L} comic={comic} sketches={sketches} numbers />
      {spots.map((p, k) => p && <button key={k} className={`g-pin${on === k ? ' on' : ''}`} style={{ left: `${(p.x / L.plan.w) * 100}%`, top: `${(p.y / PAGE_H) * 100}%` }} onClick={() => pick(k)} aria-label={`${k + 1}: ${guide.parts[k].name}, on the drawn page`} data-art-pin={k + 1}>{k + 1}</button>)}
    </div>
  );
}

export function Openings({ guide }: { guide: Guide }) {
  const { comic, pages, laid, sketches } = useSample(guide);
  const one = (p: ComicPage) => <figure key={p.id} className={p.spread ? 'wide' : undefined}><PagePicture laid={laid.get(p.id)!} comic={comic} sketches={sketches} thumb numbers={false} /><figcaption>{pageName(p)}{p === pages[0] ? ': the question' : p.spread ? ': the answer' : `: ${sideOf(p)}`}</figcaption></figure>;
  return (
    <div className="g-openings" data-testid="guide-openings">
      {openings(pages).map((o, k) => <div key={k}>{o.spread ? one(o.spread) : <>{o.left ? one(o.left) : <span />}{o.right ? one(o.right) : <span />}</>}</div>)}
    </div>
  );
}
