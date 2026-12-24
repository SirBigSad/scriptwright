// The practice game's first scene on the branch map, with the numbers of the script page beside it.
// The same cards and lines as the real map, only without what cannot be seen on this small a piece of it.
import { useMemo } from 'react';
import { CARD_W, HEAD_H, ROW_H, cardsOf, drawMap } from '../game/layout';
import type { Placed } from '../game/layout';
import '../game/game.css';
import type { Guide } from './types';

const EDGE = 16, GAP = 66, W = EDGE * 2 + CARD_W * 2 + GAP;
/** The first scene, and beside it the scenes its choices lead to. */
export function smallMap(guide: Guide) {
  const s = guide.sample(), told = cardsOf(s.blocks, s.game), one = told.cards[0], to = new Set(one.all.flatMap((x) => x.to ?? []));
  const next = told.cards.filter((c) => to.has(c.id));
  let y = EDGE;
  const spots: Record<string, { x: number; y: number }> = { [one.id]: { x: EDGE, y: 54 } };
  for (const c of next) { spots[c.id] = { x: EDGE + CARD_W + GAP, y }; y += HEAD_H + 58; }
  // The scenes beside it are only their names here: their own ways on are another page.
  const d = drawMap({ cards: [one, ...next.map((c) => ({ ...c, exits: [], all: [], more: 0 }))], barks: [] }, Object.fromEntries(Object.entries(spots).map(([id, p]) => [id, { ...p, rev: 1, updatedAt: '' }])));
  const card = d.cards[0], H = Math.max(y - 58, card.y + card.h) + EDGE;
  const pins = guide.parts.map((part) => {
    if (!part.art) return null;
    const b = s.blocks.filter((x) => x.type === part.type)[part.nth ?? 0], row = one.exits.findIndex((x) => x.id === b?.id), line = d.lines.find((l) => l.exit === b?.id);
    if (part.type === 'scene') return { x: card.x + CARD_W / 2, y: card.y - 14 };
    if (part.type === 'action') return { x: card.x + CARD_W - 6, y: card.y + 38 };
    if (part.what === 'leads' && line) return { x: line.x1 + (line.x2 - line.x1) * 0.5, y: (line.y1 + line.y2) / 2 };
    if (part.what === 'if' && line) return { x: line.x1 + (line.x2 - line.x1) * 0.5, y: (line.y1 + line.y2) / 2 };
    return row < 0 ? null : { x: card.x + CARD_W - 6, y: card.y + HEAD_H + (row + 0.5) * ROW_H };
  });
  return { d, H, pins };
}
const Face = ({ c }: { c: Placed }) => (
  <>
    <span className="sm-head"><span className="sm-name"><i>{c.n}</i><b>{c.name}</b></span><small>{c.start ? `Starts here. ${c.words}` : c.words}</small></span>
    {c.exits.map((x) => <span key={x.id} className="sm-row choice" style={{ paddingLeft: 10 + x.deep * 12 }}><span className="sm-exit"><i>{x.n}</i><span>{x.text}</span>{x.if && <u>if</u>}</span>{<span className={`sm-port${x.to ? ' full' : ''}`} />}</span>)}
  </>
);
export function StoryDrawn({ guide, on, pick }: { guide: Guide; on: number | null; pick: (k: number) => void }) {
  const { d, H, pins } = useMemo(() => smallMap(guide), [guide]);
  return (
    <div className="g-drawn g-story" data-testid="guide-drawn" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <foreignObject x="0" y="0" width={W} height={H}>
          <div className="sm-in">
            <svg className="sm-lines" width={W} height={H}>{d.lines.map((l) => <path key={l.id} d={l.d} className={l.if ? 'if' : ''} />)}</svg>
            {d.cards.map((c) => <div key={c.id} className="sm-card" style={{ left: c.x, top: c.y, width: CARD_W, height: c.h }}><Face c={c} /></div>)}
          </div>
        </foreignObject>
      </svg>
      {pins.map((p, k) => p && <button key={k} className={`g-pin${on === k ? ' on' : ''}`} style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }} onClick={() => pick(k)} aria-label={`${k + 1}: ${guide.parts[k].name}, on the map`} data-art-pin={k + 1}>{k + 1}</button>)}
    </div>
  );
}
