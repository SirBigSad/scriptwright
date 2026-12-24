// The story's own parts of two sheets that every format has: Check the format, and Reports.
import { useMemo } from 'react';
import { openSheet } from '../ui/actions';
import { useApp } from '../ui/state';
import { Found } from './CheckSheet';
import { lengthOf, warnings } from './flow';

export function StoryPart() {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game), list = useMemo(() => warnings(blocks, game), [blocks, game]);
  return (
    <>
      <div className="lbl">The story</div>
      <p className="hint" data-testid="check-story">{list.length ? `${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at. Each one is certain.` : 'Every choice leads somewhere, every scene can be reached, and every path can come to an ending.'}</p>
      <Found list={list.slice(0, 8)} />
      {list.length > 8 && <div className="btns"><button className="btn" onClick={() => openSheet('story')}>See all {list.length}</button></div>}
    </>
  );
}
const mins = (words: number): string => { const m = Math.max(1, Math.round(words / 180)); return `about ${m} ${m === 1 ? 'minute' : 'minutes'}`; };
export function StoryReport() {
  const blocks = useApp((s) => s.blocks), game = useApp((s) => s.script?.game), r = useMemo(() => lengthOf(blocks, game), [blocks, game]);
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  return (
    <div data-testid="report-story">
      <div className="entry flat"><b>{n(r.scenes, 'scene')}, {n(r.endings, 'ending')}, {n(r.choices, 'choice')}</b><small>{n(r.lines, 'spoken line')} to record, {n(r.words, 'word')}{r.barks ? `, ${n(r.barks, 'bark')} among them` : ''}</small></div>
      <div className="entry flat"><b>Shortest way to an ending: {r.shortest === null ? 'there is none yet' : `${n(r.shortest, 'word')}`}</b><small>{r.shortest === null ? 'No path comes to an ending. Check the story says where it stops.' : `Everything the player reads on the way, ${mins(r.shortest)}. Conditions are not looked at, so a real playing may be a little longer.`}</small></div>
      <div className="entry flat"><b>Longest way: {r.longest === null ? 'there is none yet' : r.longest === 'loop' ? 'no longest' : n(r.longest, 'word')}</b><small>{r.longest === 'loop' ? 'The player can go back to a scene they have been to, so a playing can last as long as they like.' : r.longest === null ? 'It needs an ending first.' : `${mins(r.longest)} of reading`}</small></div>
      <div className="lbl">Lines for each actor</div>
      {r.who.map((w) => <div key={w.name} className="entry flat"><b>{w.name}</b><small>{n(w.lines, 'line')} · {n(w.words, 'word')}</small><i className="bar"><i style={{ width: `${Math.round((w.words / Math.max(1, r.who[0].words)) * 100)}%` }} /></i></div>)}
      {!r.who.length && <p className="hint">Nobody speaks yet.</p>}
    </div>
  );
}
