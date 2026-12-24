// The sheets of a book: its target, the pages it has besides its chapters, the list of its files, and a
// file brought in as a book. The sheet that sets a file up, with its pages, is in Out.tsx.
import { Suspense, lazy, useMemo, useState } from 'react';
import { MATTER, bookWords, chapterName, chapters, langOf, pace, roleOf } from '../model/book';
import { allCurly, checkBook, oneSpace, quotesIn } from '../model/bookcheck';
import type { SlipKind } from '../model/bookcheck';
import { dayOf } from '../features/stats';
import { apply, closeSheet, editor, exportScript, goToBlock, importFile, openSheet, setScenesMeta, toast } from '../ui/actions';
import { addMatter, makeBrought, setBook } from '../ui/book';
import { Sheet } from '../ui/Sheets';
import { Late } from '../planning/PlanSheets';
import { exportReadersCopy } from '../ui/desk';
import { IconCheck } from '../ui/icons';
import { exportPlan } from '../ui/more';
import { useApp } from '../ui/state';
import type { BookFile } from './exports';
import { missing } from './read';
import type { How, Way as Reading } from './read';
import { useNovel } from './store';
import './book.css';

const say = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const number = (v: string): number => Number(v.replace(/[^\d]/g, '')) || 0;

// ---------- the target ----------
export function Meter({ part, label }: { part: number; label: string }) {
  return <span className="bk-meter" role="img" aria-label={label}><i style={{ width: `${Math.round(Math.min(1, part) * 1000) / 10}%` }} /></span>;
}
function Target() {
  const script = useApp((s) => s.script)!, blocks = useApp((s) => s.blocks), days = useApp((s) => s.days);
  const today = dayOf(new Date()), words = bookWords(blocks), p = pace(words, script.book, today), done = days[today] ?? 0;
  const list = useMemo(() => chapters(blocks), [blocks]).filter((c) => c.role.role === 'chapter' || c.role.place === 'body');
  const [each, setEach] = useState('');
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const need = p?.perDay ?? 0;
  return (
    <Sheet title="Book target">
      <div className="bk-goal" data-testid="book-goal">
        <b>{words.toLocaleString()}</b><span>{p ? `of ${p.goal.toLocaleString()} words, ${Math.floor(p.part * 100)}%` : words === 1 ? 'word so far' : 'words so far'}</span>
        {p && <Meter part={p.part} label={`${Math.floor(p.part * 100)} percent of the target`} />}
      </div>
      {p && (
        <p className="bk-say" data-testid="book-pace">
          {!p.left ? 'You have reached your target.' : !script.book?.due ? `${say(p.left, 'word')} to go. Set a day to finish, and this says what it means per day.`
            : p.days === 0 ? `The day has passed, with ${say(p.left, 'word')} to go. Move it, and the days are worked out again.`
              : <><b>{need.toLocaleString()} words a day</b>, today included, brings you there by {day(script.book.due)}. {p.days === 1 ? 'That is today.' : `That is ${say(p.days!, 'day')}.`}{done > 0 ? ` Today you wrote ${done.toLocaleString()}.` : ''}</>}
        </p>
      )}
      <div className="bk-two">
        <Late key={`g${script.book?.goal ?? 0}`} label="Words in the finished book" value={script.book?.goal ? String(script.book.goal) : ''} placeholder="80000" commit={(v) => setBook({ goal: number(v) || undefined })} testid="goal-words" />
        <label className="field"><span>To be finished on</span><input type="date" value={script.book?.due ?? ''} onChange={(e) => setBook({ due: e.target.value || undefined })} data-testid="goal-due" /></label>
      </div>
      <p className="hint">A novel for adults is often 70,000 to 100,000 words. The guide says more, kind by kind.</p>
      <div className="lbl">Chapter by chapter</div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const n = number(each); setScenesMeta(list.map((c) => c.id), { goal: n || undefined }); toast(n ? `Every chapter has a target of ${n.toLocaleString()} words now. Change one on its card.` : 'The chapters have no targets now.'); setEach(''); }}>
        <input value={each} inputMode="numeric" placeholder="All the same: 3000" aria-label="Words for every chapter" onChange={(e) => setEach(e.target.value)} data-testid="goal-each" />
        <button className="btn" type="submit" data-act="goal-each">Set</button>
      </form>
      <div className="bk-list">
        {list.map((c) => {
          const goal = script.scenes[c.id]?.goal;
          return <button key={c.id} className="bk-ch" onClick={() => openSheet('scene', c.id)}><span className="no">{c.no || ''}</span><span className="grow"><b>{chapterName(c)}</b>{goal ? <Meter part={c.words / goal} label={`${Math.floor((c.words / goal) * 100)} percent of its target`} /> : null}</span><small>{c.words.toLocaleString()}{goal ? ` of ${goal.toLocaleString()}` : ''}</small></button>;
        })}
      </div>
    </Sheet>
  );
}

// ---------- the pages besides the chapters ----------
function Matter() {
  const blocks = useApp((s) => s.blocks), have = new Map(chapters(blocks).filter((c) => c.role.role !== 'chapter').map((c) => [`${c.role.role}|${c.role.role === 'after' ? c.title.toLowerCase() : ''}`, c.id]));
  const row = (m: (typeof MATTER)[number]) => {
    const r = roleOf(m.name).role, id = have.get(`${r}|${r === 'after' ? m.name.toLowerCase() : ''}`);
    return <button key={m.name} className="row wrap" onClick={() => { if (id) { closeSheet(); goToBlock(id); } else addMatter(m.name); }} data-matter={m.name}><span className="grow"><b>{m.name}</b><small>{m.about}</small></span><em className="bk-tag">{id ? 'In the book' : 'Add'}</em></button>;
  };
  return (
    <Sheet title="Before and after the story">
      <p className="hint">Each is a chapter with a name of its own: it has no number, and it goes where such a page belongs. The title page and the contents are made for you.</p>
      {(['front', 'body', 'back'] as const).map((at) => <div key={at}><div className="lbl">{at === 'front' ? 'Before the story' : at === 'body' ? 'Part of the story' : 'After the story'}</div>{MATTER.filter((m) => m.place === at).map(row)}</div>)}
    </Sheet>
  );
}

// ---------- a file brought in ----------
const HOW: Record<How, [string, string]> = {
  styles: ['By the headings', 'The file marks its headings, and each begins a chapter.'], words: ['By lines like “Chapter One”', 'Chapter, Part, Prologue and the like, standing alone.'],
  numbers: ['By numbers standing alone', '1, 2, 3, each on a line of its own.'], none: ['Not divided', 'All of it as one chapter. You can split it as you read.'],
};
function Read() {
  const b = useNovel((s) => s.brought), [title, setTitle] = useState(b?.read.title ?? ''), [k, setK] = useState(0);
  const way: Reading | undefined = b?.read.ways[k], list = useMemo(() => (way ? chapters(way.blocks) : []), [way]), lost = b && way ? missing(b.read, way) : 0;
  const words = useMemo(() => (way ? bookWords(way.blocks) : 0), [way]);
  if (!b || !way) return <Sheet title="Bring in a book"><p className="hint">No file is open.</p></Sheet>;
  return (
    <Sheet title="Bring in a book">
      <p className="bk-say" data-testid="read-said"><b>{b.file.name}</b> has {say(words, 'word')}{list.length > 1 ? ` in ${say(list.length, 'chapter')}` : ''}. Nothing is made until you say so, and the file itself is not changed.</p>
      <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} data-testid="read-title" /></label>
      {b.read.ways.length > 1 && (
        <>
          <div className="lbl">Where the chapters begin</div>
          <div className="bk-ways" role="radiogroup" aria-label="Where the chapters begin">
            {b.read.ways.map((w, i) => <button key={w.how} role="radio" aria-checked={i === k} className={i === k ? 'on' : ''} onClick={() => setK(i)} data-how={w.how}><span className="grow"><b>{HOW[w.how][0]}</b><small>{HOW[w.how][1]}</small></span><em>{say(w.chapters, 'chapter')}</em></button>)}
          </div>
        </>
      )}
      <div className="lbl">{list.length === 1 ? 'What will be made' : 'The chapters'}</div>
      <div className="bk-list tall" data-testid="read-chapters">
        {list.map((c, i) => {
          const part = c.part && c.part !== list[i - 1]?.part ? way.blocks.find((x) => x.id === c.part)?.text : null;
          return <div key={c.id}>{part && <p className="bk-part">{part}</p>}<div className="bk-ch flat"><span className="no">{c.no || ''}</span><span className="grow"><b>{chapterName(c)}</b></span><small>{say(c.words, 'word')}</small></div></div>;
        })}
      </div>
      <p className="hint" data-testid="read-lost">{lost > 0 ? `${say(lost, 'word')} of the file did not find a place. Choose another way above, or bring it in as a script.` : 'Every word of the text is there.'}{b.read.notes ? ` ${say(b.read.notes, 'footnote')} ${b.read.notes === 1 ? 'stands' : 'stand'} as ${b.read.notes === 1 ? 'a note' : 'notes'} beside the text: they are not printed.` : ''}{b.read.aside.length ? ` Not in the text: ${b.read.aside.slice(0, 4).map((x) => `“${x.slice(0, 40)}${x.length > 40 ? '…' : ''}”`).join(', ')}${b.read.aside.length > 4 ? ' and more' : ''}, from the title page, a list of contents, the top and foot of the pages, or comments.` : ''}</p>
      <div className="btns">
        <button className="btn primary" onClick={() => void makeBrought(way, title)} data-act="read-make">Make the book</button>
        <button className="btn" onClick={() => { const { file } = b; useNovel.setState({ brought: null }); closeSheet(); void importFile(file, true); }} data-act="read-script">It is a script, not a book</button>
      </div>
    </Sheet>
  );
}

// ---------- the check and the numbers ----------
const NAME: Record<SlipKind, [string, string]> = {
  'empty-chapter': ['Empty chapters', ''], twice: ['A word twice in a row', 'Sometimes meant, often a slip.'], spaces: ['Two spaces', ''], quotes: ['Straight quotes among curly ones', 'Printers and readers expect one kind.'],
  emphasis: ['A * with no partner', 'Slanted words need one on each side.'], long: ['Much longer than the others', 'Only a number. Many good books have one long chapter.'],
};
const ORDER: SlipKind[] = ['empty-chapter', 'twice', 'quotes', 'spaces', 'emphasis', 'long'];
function Check() {
  const blocks = useApp((s) => s.blocks), book = useApp((s) => s.script?.book), all = useMemo(() => checkBook(blocks), [blocks]), quotes = useMemo(() => quotesIn(blocks), [blocks]);
  const [more, setMore] = useState<SlipKind | null>(null);
  const go = (id: string) => { closeSheet(); goToBlock(id); };
  const fix = (next: typeof blocks, said: string) => { if (apply(next)) toast(`${said} Undo puts it back.`); };
  const curly = () => fix(allCurly(editor.getBlocks(), langOf(book).id), 'Every quote is curly now.');
  return (
    <Sheet title="Check the manuscript">
      <p className="hint" data-testid="check-count">{all.length ? `${say(all.length, 'thing')} to look at. Press one to go there.` : 'Nothing found: no double spaces, no word twice, no stray marks, no empty chapter.'} This counts slips. It does not judge the writing, and it is no copy editor.</p>
      {quotes.straight > 0 && quotes.curly === 0 && <div className="row wrap"><span className="grow"><b>All {quotes.straight.toLocaleString()} quotes are straight</b><small>Printed books have curly ones.</small></span><button className="btn sm" onClick={curly} data-act="fix-quotes">Make them curly</button></div>}
      <div data-testid="check-list">
        {ORDER.filter((k) => all.some((f) => f.kind === k)).map((k) => {
          const mine = all.filter((f) => f.kind === k), shown = more === k ? 300 : 5;
          return (
            <section key={k} data-kind={k}>
              <div className="bk-kind"><b>{NAME[k][0]}</b><span>{mine.length.toLocaleString()}</span>
                {k === 'spaces' && <button className="btn sm" onClick={() => fix(oneSpace(editor.getBlocks()), 'One space everywhere.')} data-act="fix-spaces">Make them one</button>}
                {k === 'quotes' && <button className="btn sm" onClick={curly} data-act="fix-quotes">Make all curly</button>}</div>
              {NAME[k][1] && <p className="hint">{NAME[k][1]}</p>}
              {mine.slice(0, shown).map((f, i) => <button key={i} className="bk-slip" onClick={() => go(f.blockId)}>{f.near ? <span>{f.near[0]}<mark>{f.near[1]}</mark>{f.near[2]}</span> : f.what}</button>)}
              {mine.length > shown && <button className="bk-more" onClick={() => setMore(k)}>{mine.length > 300 && more === k ? 'The first 300 are shown' : `Show ${(mine.length - shown).toLocaleString()} more`}</button>}
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
function Numbers() {
  const script = useApp((s) => s.script)!, blocks = useApp((s) => s.blocks);
  const list = useMemo(() => chapters(blocks), [blocks]), told = list.filter((c) => c.role.role === 'chapter' && c.words), most = Math.max(1, ...list.map((c) => c.words)), words = bookWords(blocks);
  const paras = useMemo(() => blocks.filter((b) => b.type === 'action' && b.text.trim()).length, [blocks]), by = (f: (a: number, b: number) => boolean) => told.reduce((a, c) => (f(c.words, a.words) ? c : a), told[0]);
  return (
    <Sheet title="The book in numbers">
      <div className="bk-nums" data-testid="report-totals">
        {([[words, 'words'], [told.length, told.length === 1 ? 'chapter' : 'chapters'], [paras, paras === 1 ? 'paragraph' : 'paragraphs'], [Math.round(words / 250), 'pages of 250 words']] as const).map(([n, w]) => <div key={w}><b>{n.toLocaleString()}</b><span>{w}</span></div>)}
      </div>
      <p className="hint">Read aloud it takes about {words < 8000 ? say(Math.max(1, Math.round(words / 155)), 'minute') : say(Math.round(words / 9300) || 1, 'hour')}. 250 words to a page is how publishers guess; Pages shows the real count.</p>
      {told.length > 2 && <p className="bk-say">The chapters average <b>{Math.round(told.reduce((n, c) => n + c.words, 0) / told.length).toLocaleString()} words</b>. Longest: {chapterName(by((a, b) => a > b))}. Shortest: {chapterName(by((a, b) => a < b))}.</p>}
      <div className="lbl">Chapter by chapter</div>
      <div className="bk-list" data-testid="report-list">
        {list.map((c) => <button key={c.id} className="bk-ch bar" onClick={() => { closeSheet(); goToBlock(c.id); }}><span className="no">{c.no || ''}</span><span className="grow"><b>{chapterName(c)}</b><i style={{ width: `${(c.words / most) * 100}%`, background: script.scenes[c.id]?.color }} /></span><small>{c.words.toLocaleString()}</small></button>)}
      </div>
    </Sheet>
  );
}

// ---------- the list of files ----------
const make = (kind: BookFile) => () => void import('./exports').then((m) => m.exportBook(kind));
function Files() {
  const n = bookWords(useApp((s) => s.blocks)), has = useApp((s) => !!s.script?.book?.cover);
  const big = (tab: string, name: string, about: string, icon: React.ReactNode, act: string) => <button className="bk-out" onClick={() => openSheet('bookout', tab)} data-act={act}>{icon}<span className="grow"><b>{name}</b><small>{about}</small></span></button>;
  const row = (kind: BookFile, name: string, about: string) => <button className="row wrap" onClick={make(kind)} data-act={`export-${kind}`}><span className="grow"><b>{name}</b><small>{about}</small></span></button>;
  return (
    <Sheet title="Export">
      <p className="hint">{say(n, 'word')}. Pick what it is for, see how it will look, and save it.</p>
      {big('typed', 'Manuscript', 'For agents, publishers and editors: Word or PDF, double spaced', <Icon d="M6 3h12v18H6zM9 7h6M9 11h6M9 15h6" />, 'out-typed')}
      {big('print', 'Printed book', 'The inside pages in their real size, as a PDF for a printer', <Icon d="M12 6c-2-1.6-4.6-2-8-2v14c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V4c-3.4 0-6 .4-8 2zM12 6v14" />, 'out-print')}
      {big('epub', 'E-book', `An EPUB for phones, tablets and e-readers${has ? ', with your cover' : ''}`, <Icon d="M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3zM9 8h6M9 11.5h6M11.5 18h1" />, 'out-epub')}
      <button className="row" onClick={() => openSheet('check')} data-act="export-check"><IconCheck /><span className="grow"><b>Look it over before you send it</b><small>Double spaces, stray quotes, a word twice</small></span></button>
      <div className="lbl">The words, for other apps</div>
      {row('rtf', 'Word-processor file (.rtf)', 'The manuscript for word processors that do not read Word files.')}
      {row('html', 'Web page (.html)', 'The book on one page, for any browser.')}
      {row('md', 'Markdown (.md)', 'Plain text with # for chapters and * for slanted words.')}
      {row('txt', 'Plain text (.txt)', 'Only the words, with an empty line between paragraphs.')}
      <button className="row wrap" onClick={() => void exportReadersCopy()} data-act="export-readers"><span className="grow"><b>Reader’s copy (.html)</b><small>A web page where someone reading for you presses a paragraph and writes a note. The notes come back into the book.</small></span></button>
      <div className="lbl">The plan, to print</div>
      <div className="btns"><button className="btn" onClick={() => void exportPlan('cards')} data-act="plan-cards">Chapter cards</button><button className="btn" onClick={() => void exportPlan('beats')} data-act="plan-beats">Beats</button><button className="btn" onClick={() => void exportPlan('outline')} data-act="plan-outline">Outline</button></div>
      <div className="lbl">For a screenwriting app</div>
      <p className="hint" data-testid="export-format-note">Final Draft and Fountain know only screenplays, so there the chapters are headings and the paragraphs are action. Every word is in the file, but not how a book is set out.</p>
      <div className="btns"><button className="btn" onClick={() => void exportScript('fdx')} data-act="export-fdx">Final Draft (.fdx)</button><button className="btn" onClick={() => void exportScript('fountain')} data-act="export-fountain">Fountain (.fountain)</button></div>
    </Sheet>
  );
}
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

// Its pages need the letters and the page maker, which are large: fetched only for it.
const Out = lazy(() => import('./Out'));

export default function BookSheets() {
  const sheet = useApp((s) => s.sheet), arg = useApp((s) => s.sheetArg);
  if (sheet === 'target') return <Target />;
  if (sheet === 'matter') return <Matter />;
  if (sheet === 'bookout') return <Suspense fallback={null}><Out tab={arg} /></Suspense>;
  if (sheet === 'bookread') return <Read />;
  if (sheet === 'files') return <Files />;
  if (sheet === 'check') return <Check />;
  if (sheet === 'reports') return <Numbers />;
  return null;
}
