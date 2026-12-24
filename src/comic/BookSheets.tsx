// Two sheets about the whole book: which way it is read, and the book on paper.
import { useEffect, useState } from 'react';
import { pageName, panelIds } from '../model/comic';
import { pageWay, wayOf } from '../model/planner';
import type { Way } from '../model/planner';
import { closeSheet } from '../ui/actions';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { setWay, wouldTurn } from './acts';
import type { BookKind } from './bookpdf';
import { useBook } from './book';
import { exportBook, useJob } from './exports';
import { WAYS } from './say';
import './comic.css';

/** Two facing pages with the panels in their order, or a scroll. */
function WayPicture({ way }: { way: Way }) {
  if (way === 'down') return <svg className="way-pic" viewBox="0 0 64 48" aria-hidden="true"><path className="paper" d="M20 1h24v46H20z" />{[0, 1, 2].map((n) => <g key={n}><path className="box" d={`M23 ${4 + n * 14}h18v12H23z`} /><text x="32" y={13.4 + n * 14}>{n + 1}</text></g>)}</svg>;
  const at = (x: number) => (way === 'rtl' ? 64 - x : x), one = way === 'rtl' ? -1 : 1;
  return (
    <svg className="way-pic" viewBox="0 0 64 48" aria-hidden="true">
      <path className="paper" d="M2 3h30v42H2zM32 3h30v42H32z" />
      {[[5, 6, 11, 17, 1], [18, 6, 11, 17, 2], [5, 25, 24, 17, 3], [35, 6, 24, 36, 4]].map(([x, y, w, h, n]) => <g key={n}><rect className="box" x={one === 1 ? x : at(x) - w} y={y} width={w} height={h} /><text x={one === 1 ? x + w / 2 : at(x) - w / 2} y={y + h / 2 + 3.2}>{n}</text></g>)}
    </svg>
  );
}
export function WaySheet() {
  const { pages, comic } = useBook(), way = wayOf(comic), [ask, setAsk] = useState<{ to: Way; n: number } | null>(null);
  const own = pages.filter((p) => pageWay(comic, p.id) !== way && panelIds(p).length);
  const pick = (to: Way) => {
    if (to === way) { setAsk(null); return; }
    const n = wouldTurn(to).length;
    if (n) setAsk({ to, n }); else { setWay(to, false); closeSheet(); }
  };
  const many = ask && ask.n > 1;
  return (
    <Sheet title="Which way the book is read">
      <p className="hint">For this script. It goes with it to your other devices.</p>
      <div className="ways" role="radiogroup" aria-label="Reading direction">
        {(['ltr', 'rtl', 'down'] as const).map((w) => (
          <button key={w} className={`way${(ask?.to ?? way) === w ? ' on' : ''}`} role="radio" aria-checked={way === w} onClick={() => pick(w)} data-way={w}><WayPicture way={w} /><span><b>{WAYS[w].name}</b><small>{WAYS[w].about}</small></span></button>
        ))}
      </div>
      {ask && (
        <div className="way-ask" role="group" aria-label="Pages you worked on" data-testid="way-ask">
          <b>{ask.n} {many ? 'pages were' : 'page was'} arranged or drawn on by you.</b>
          <p>All the other pages follow the new direction by themselves. What about {many ? 'these' : 'this one'}?</p>
          <button className="btn primary" onClick={() => { setWay(ask.to, false); closeSheet(); }} data-act="way-keep">Leave {many ? 'them' : 'it'} as {many ? 'they are' : 'it is'}</button>
          <small>{many ? 'Each stays' : 'It stays'} exactly as {many ? 'it looks' : 'it looks'} now. Under the page in the planner is a button to turn it later.</small>
          <button className="btn" onClick={() => { setWay(ask.to, true); closeSheet(); }} data-act="way-turn">{ask.to === 'down' ? `Make ${many ? 'them' : 'it'} part of the scroll` : `Turn ${many ? 'them' : 'it'} over too`}</button>
          <small>{ask.to === 'down' ? 'The panels go one under another, and the arrangement is let go.' : 'The panels change sides and keep their sizes. Each drawing goes with its panel; the drawing itself is not flipped, and balloons you placed keep their place in the panel.'}</small>
          <small>Either way it is one step: Undo puts the whole book back.</small>
        </div>
      )}
      {!ask && own.length > 0 && (
        <div className="way-ask" data-testid="way-own"><b>{own.length === 1 ? `${pageName(own[0])} keeps its own direction.` : `${own.length} pages keep a direction of their own.`}</b>
          <button className="btn" onClick={() => { setWay(way, true); closeSheet(); }} data-act="way-all">Make {own.length === 1 ? 'it' : 'them'} follow the book</button></div>
      )}
    </Sheet>
  );
}

const KINDS: { id: BookKind; name: string; about: string; icon: string }[] = [
  { id: 'facing', name: 'Facing pages', about: 'Two pages to a sheet, as the open book. To judge the turns and the spreads.', icon: 'M3 5h9v14H3zM12 5h9v14h-9z' },
  { id: 'single', name: 'Single pages', about: 'One page to a sheet in the size of the printed comic. A spread is one wide sheet.', icon: 'M6 3h12v18H6z' },
  { id: 'sheet', name: 'The whole book in small', about: 'About thirty small pages to a sheet, to see the rhythm at a glance.', icon: 'M3 3h5v7H3zM9.5 3h5v7h-5zM16 3h5v7h-5zM3 14h5v7H3zM9.5 14h5v7h-5zM16 14h5v7h-5z' },
  { id: 'pack', name: 'Artist’s pack', about: 'The script on the left, its rough on the right, page by page.', icon: 'M3 4h18v16H3zM5.5 8h5M5.5 11h5M5.5 14h3M13 7h5.5v10H13z' },
];
export function BookSheet({ kind: first }: { kind: string | null }) {
  const { pages, comic } = useBook(), way = wayOf(comic), scroll = way === 'down', hasArt = pages.some((p) => comic?.pages[p.id]?.art), job = useJob((s) => s.job);
  const [kind, setKind] = useState<BookKind>(KINDS.find((k) => k.id === first)?.id ?? 'facing'), [words, setWords] = useState(true), [numbers, setNumbers] = useState(false), [art, setArt] = useState(true);
  const title = useApp((s) => s.script?.title), use = scroll && kind === 'facing' ? 'single' : kind;
  // Closing the sheet lets go of a file that is still being made.
  useEffect(() => () => useJob.getState().job?.stop(), []);
  return (
    <Sheet title="The book on paper">
      <p className="hint">“{title}” as a PDF, from the page planner. {scroll ? 'It is one long scroll, so there are no facing pages: each stretch is one tall page.' : way === 'rtl' ? 'It reads from right to left, and so does the file.' : ''}</p>
      <div className="ways" role="radiogroup" aria-label="How it is set out">
        {KINDS.filter((k) => !(scroll && k.id === 'facing')).map((k) => <button key={k.id} className={`way${use === k.id ? ' on' : ''}`} role="radio" aria-checked={use === k.id} disabled={!!job} onClick={() => setKind(k.id)} data-kind={k.id}><svg className="way-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={k.icon} /></svg><span><b>{scroll && k.id === 'single' ? 'One stretch to a page' : k.name}</b><small>{scroll && k.id === 'single' ? 'Tall pages, as wide as a comic page.' : k.about}</small></span></button>)}
      </div>
      <Toggle label="Words over the art" hint="Balloons, captions and sounds." on={words} set={setWords} act="book-words" />
      {use !== 'sheet' && <Toggle label="Numbers of panels and balloons" hint="The same as in the script." on={numbers || use === 'pack'} set={(v) => { if (use !== 'pack') setNumbers(v); }} act="book-numbers" />}
      {hasArt && <Toggle label="Pictures of the drawn pages" hint="In place of the rough, where a page has one on this device." on={art} set={setArt} act="book-art" />}
      {job ? (
        <div className="book-job" data-testid="book-job">
          <p role="status">{job.of ? (job.n < job.of ? `Page ${job.n} of ${job.of}` : 'Putting the file together…') : 'Starting…'}</p>
          <progress max={job.of || 1} value={job.n} aria-label="How far the file is" />
          <button className="btn" onClick={job.stop} data-act="book-stop">Stop</button>
        </div>
      ) : <div className="btns"><button className="btn primary" disabled={!pages.length} onClick={() => void exportBook({ kind: use, words, numbers: numbers || use === 'pack', art: art && hasArt })} data-act="book-make">Make the PDF</button></div>}
    </Sheet>
  );
}
