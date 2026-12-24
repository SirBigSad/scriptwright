// The sheet that sets up a file of a book, with its pages drawn as they will be: the manuscript, the
// printed book, the e-book.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FACES, ORNAMENTS, SIZES, TRIMS, langOf, usualSize } from '../model/book';
import { closeSheet, openSheet, setPaper, toast, whenFree } from '../ui/actions';
import { platform } from '../platform';
import { wideNow } from '../wide/load';
import { setBook } from '../ui/book';
import { Sheet, Toggle } from '../ui/Sheets';
import { Late } from '../planning/PlanSheets';
import { useApp } from '../ui/state';
import { dropArt, getPictures } from '../store/db';
import { keepArt } from '../comic/art';
import { exportBook } from './exports';
import type { BookFile } from './exports';
import { faceFor } from './laid';
import { PagePicture, usePages } from './PagesView';
import { slug } from './pages';
import { titleWords } from './text';
import { useNovel } from './store';
import './book.css';

const say = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Choice<T extends string | number>({ label, hint, value, options, set, test }: { label: string; hint?: string; value: T; options: { id: T; name: string }[]; set: (v: T) => void; test: string }) {
  return (
    <label className="field"><span>{label}</span>
      <select value={String(value)} onChange={(e) => set(options.find((o) => String(o.id) === e.target.value)!.id)} data-testid={test}>{options.map((o) => <option key={o.id} value={String(o.id)}>{o.name}</option>)}</select>
      {hint && <small className="bk-under">{hint}</small>}
    </label>
  );
}
function Job() {
  const job = useNovel((s) => s.job);
  return job && (
    <div className="bk-job" data-testid="book-job">
      <p role="status">{job.what ? `${job.what}${job.of ? `: ${Math.min(job.n, job.of)} of ${job.of}` : ''}` : 'Starting…'}</p>
      <progress max={job.of || 1} value={job.n} aria-label="How far the file is" />
      <button className="btn" onClick={job.stop} data-act="book-stop">Stop</button>
    </div>
  );
}
/** Two pages as they will be: the first page of a chapter and one that follows it. */
function Look({ way }: { way: 'print' | 'typed' }) {
  const { pages, busy } = usePages(way, 250), script = useApp((s) => s.script)!, face = faceFor(script, way);
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const el = box.current!; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  const pick = useMemo(() => {
    if (!pages) return [];
    const { sheets } = pages, open = sheets.findIndex((s) => s.is === 'opening' && s.no !== '');
    if (way === 'typed') return [0, open < 0 ? 0 : Math.max(open, 1)].filter((k, i, a) => k < sheets.length && a.indexOf(k) === i);
    // An open book: a left page and the right one beside it, where the text runs on.
    let k = sheets.findIndex((s, i) => i >= open && !s.right && s.is === 'text' && sheets[i + 1]?.ink.length);
    if (k < 0) k = open > 0 && open % 2 === 0 ? open - 1 : Math.max(0, open);
    return [k, k + 1].filter((x) => x < sheets.length);
  }, [pages, way]);
  const scale = pages ? Math.min(0.62, (w - (way === 'typed' ? 30 : 18)) / (Math.max(2, pick.length) * pages.w)) : 0;
  return (
    <div className="bk-look" ref={box} data-testid="book-look" aria-busy={!!busy}>
      {pages && w > 0 ? <div className={way === 'print' ? 'bk-row open' : 'bk-row'} style={{ gap: way === 'print' ? 1 : 12 }}>{pick.map((k) => <PagePicture key={k} s={pages.sheets[k]} w={pages.w} h={pages.h} face={face} scale={scale} />)}</div> : <p className="hint">Setting the pages…</p>}
      <p role="status" data-testid="look-count">{pages ? <><b>{say(pages.sheets.length, 'page')}</b>{pages.inside ? `, with an inside margin of ${pages.inside} in (${Math.round(pages.inside * 25.4)} mm)` : ''}{busy ? ' · catching up…' : ''}</> : ' '}</p>
      {!!pages?.odd && <p className="hint" data-testid="book-odd">{say(pages.odd, 'letter')} {pages.odd === 1 ? 'has' : 'have'} no shape in these letters and will print as “?”. The Word file and the e-book keep {pages.odd === 1 ? 'it' : 'them'}.</p>}
    </div>
  );
}

/** On a PC: straight to the printer. */
function OnPaper({ way }: { way: 'print' | 'typed' }) {
  const wide = platform().canPrint ? wideNow() : null;
  return wide && <button className="btn" onClick={() => { closeSheet(); void wide.printNow(way); }} data-act={`paper-${way}`}>Print…</button>;
}
const make = (kind: BookFile) => () => void exportBook(kind);
function Typed() {
  const script = useApp((s) => s.script)!, b = script.book, job = useNovel((s) => s.job), t = titleWords(script);
  return (
    <>
      <p className="hint">The page agents and publishers read most easily: double spaced, wide margins, each chapter on a new page. Word is what most of them ask for.</p>
      <Look way="typed" />
      {job ? <Job /> : <div className="btns"><button className="btn primary" onClick={make('word')} data-act="book-word">Save for Word</button><button className="btn" onClick={make('typed')} data-act="book-typed">Save as PDF</button><button className="btn" onClick={make('rtf')} data-act="book-rtf">Other word processors (.rtf)</button><OnPaper way="typed" /></div>}
      {(!script.titlePage.author?.trim() || !script.titlePage.contact?.trim()) && <button className="row wrap" onClick={() => openSheet('title')} data-act="book-title"><span className="grow"><b>{script.titlePage.author?.trim() ? 'No contact yet' : 'No name yet'}</b><small>Your name, address and email go at the top left. Open the title page to add them.</small></span></button>}
      <Choice label="Letters" value={b?.courier ? 'c' : 't'} options={[{ id: 't', name: 'Like Times, the usual now' }, { id: 'c', name: 'Like a typewriter, the older habit' }]} set={(v) => setBook({ courier: v === 'c' || undefined })} test="typed-face" />
      <Choice label="Title" value={b?.together ? 't' : 'p'} options={[{ id: 'p', name: 'On a title page of its own' }, { id: 't', name: 'At the top of the first page' }]} set={(v) => setBook({ together: v === 't' || undefined })} test="typed-title" />
      <Choice label="Paper" value={script.paper} options={[{ id: 'letter', name: 'US Letter' }, { id: 'a4', name: 'A4' }]} set={setPaper} test="typed-paper" />
      <Late key={`k${b?.key ?? ''}`} label="At the top of every page after your name" value={b?.key ?? ''} placeholder={t.key} commit={(v) => setBook({ key: v.trim() || undefined })} testid="typed-key" />
      <p className="hint">{slug(t) ? `Pages say “${slug(t)} / 2”.` : ''} One or two words of the title are enough.</p>
      <Toggle label="Underline what is slanted" hint="A habit from typewriters. Leave it off unless the guidelines you were given ask for it." on={!!b?.under} set={(v) => setBook({ under: v || undefined })} act="typed-under" />
      <p className="hint">A copyright page is left out: a manuscript goes without one.</p>
    </>
  );
}
function Printed() {
  const script = useApp((s) => s.script)!, b = script.book, job = useNovel((s) => s.job), lang = langOf(b), face = b?.face ?? 'garamond';
  return (
    <>
      <p className="hint">The pages inside a printed book, ready for a printer or a print-on-demand service. The cover is a file of its own, made elsewhere to the printer’s measure.</p>
      <Look way="print" />
      {job ? <Job /> : <div className="btns"><button className="btn primary" onClick={make('print')} data-act="book-print">Save as PDF</button><OnPaper way="print" /></div>}
      <Choice label="Size of the page" value={b?.trim ?? '5.5x8.5'} hint={TRIMS[b?.trim ?? '5.5x8.5'].about} options={Object.entries(TRIMS).map(([id, x]) => ({ id: id as keyof typeof TRIMS, name: x.name }))} set={(trim) => setBook({ trim })} test="print-trim" />
      <div className="bk-two">
        <Choice label="Letters" value={face} hint={FACES[face].about} options={Object.entries(FACES).map(([id, x]) => ({ id: id as keyof typeof FACES, name: x.name }))} set={(f) => setBook({ face: f, size: undefined })} test="print-face" />
        <Choice label="Size of the letters" value={b?.size ?? usualSize(face)} hint={b?.size === 16 ? 'large print' : 'in points'} options={SIZES.map((n) => ({ id: n as number, name: `${n}${n === usualSize(face) ? ' (usual)' : n === 16 ? ' (large print)' : ''}` }))} set={(size) => setBook({ size })} test="print-size" />
      </div>
      <Choice label="Between scenes" value={b?.orn ?? 'stars'} options={Object.entries(ORNAMENTS).map(([id, x]) => ({ id: id as keyof typeof ORNAMENTS, name: x.name }))} set={(orn) => setBook({ orn })} test="print-orn" />
      <Toggle label="Chapters begin on a right-hand page" hint="Off: on the next page, whichever side it is, which saves paper." on={!b?.anySide} set={(v) => setBook({ anySide: v ? undefined : true })} act="print-right" />
      <Toggle label="Contents" hint="A list of the chapters with their pages, before the story." on={!b?.noContents} set={(v) => setBook({ noContents: v ? undefined : true })} act="print-contents" />
      {lang.hy ? <Toggle label="Divide words at the end of a line" hint={`By the rules of ${lang.name}. It keeps the spaces between words even.`} on={!b?.noHyphens} set={(v) => setBook({ noHyphens: v ? undefined : true })} act="print-hyphens" />
        : <p className="hint" data-testid="no-hyphens">Words are not divided at the end of a line: the app does not have the rules for {lang.name}.</p>}
      <Choice label="Number of pages" value={b?.multiple ?? 2} hint="Empty pages are added at the end. Some printers ask for this; most online services do not." options={[{ id: 2, name: 'As it falls' }, { id: 4, name: 'A multiple of 4' }, { id: 8, name: 'A multiple of 8' }, { id: 16, name: 'A multiple of 16' }]} set={(v) => setBook({ multiple: v === 2 ? undefined : v })} test="print-multiple" />
      <button className="row wrap" onClick={() => openSheet('matter')} data-act="print-matter"><span className="grow"><b>Copyright, dedication and other pages</b><small>What stands before and after the story.</small></span></button>
    </>
  );
}

/** A cover is kept no larger than this on its long side; shops show it at about this size. */
const COVER = 2560, HEAVY = 40e6;
function Cover() {
  const script = useApp((s) => s.script)!, id = script.book?.cover, [pic, setPic] = useState<{ id: string; data: string; w: number; h: number } | null | undefined>(undefined), [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => { let on = true; if (id) void getPictures([id]).then((m) => { const p = m.get(id); if (on) setPic(p ? { id, data: p.data, w: p.w, h: p.h } : null); }); return () => { on = false; }; }, [id]);
  const take = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast('That is not a picture.'); return; }
    if (f.size > HEAVY) { toast('That picture is over 40 MB. Save a smaller copy of it first.'); return; }
    setBusy(true);
    try {
      const art = await keepArt(script.id, f, COVER);
      // While it was read, a sync may have begun, or another script been opened.
      await whenFree();
      const open = useApp.getState().script, was = open?.book?.cover;
      if (open?.id !== script.id) { await dropArt([art.id]); return; }
      setBook({ cover: art.id });
      if (was) await dropArt([was]);
    } catch { toast('That picture could not be read. A JPEG or PNG works.'); } finally { setBusy(false); }
  };
  const have = id && pic?.id === id ? pic : null;
  return (
    <div className="bk-cover">
      <button className="bk-pic" onClick={() => pick.current?.click()} aria-label={have ? 'Choose another cover' : 'Choose a cover'} data-act="cover-pick">{have ? <img src={have.data} alt="The cover" /> : <span>{busy ? 'Reading…' : id && pic === null ? 'Not on this device' : 'Add a cover'}</span>}</button>
      <div>
        <b>{have ? `Cover, ${have.w} × ${have.h}` : 'Cover'}</b>
        <p className="hint">{have && Math.min(have.w, have.h) < 1000 ? 'This one is small. Shops like 1,600 × 2,560 dots, and it may look rough there.' : `A JPEG or PNG, taller than wide, best at 1,600 × 2,560 dots. Up to 40 MB; a larger one is made smaller, to ${COVER.toLocaleString()} on its long side.`}</p>
        <div className="btns"><button className="btn sm" disabled={busy} onClick={() => pick.current?.click()}>{have ? 'Choose another' : 'Choose a picture'}</button>{id && <button className="btn sm danger" onClick={() => { void dropArt([id]); setBook({ cover: undefined }); }} data-act="cover-drop">Remove</button>}</div>
      </div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} data-testid="cover-file" />
    </div>
  );
}
function Ebook() {
  const script = useApp((s) => s.script)!, b = script.book, job = useNovel((s) => s.job);
  return (
    <>
      <p className="hint">An EPUB opens in phones, tablets and e-readers, and shops take it as it is. The reader chooses the letters and their size, so it has no fixed pages.</p>
      <Cover />
      {job ? <Job /> : <div className="btns"><button className="btn primary" onClick={make('epub')} data-act="book-epub">Save the e-book</button></div>}
      {!script.titlePage.author?.trim() && <button className="row wrap" onClick={() => openSheet('title')}><span className="grow"><b>No author yet</b><small>Shops and reading apps list a book by its author. Open the title page to add the name.</small></span></button>}
      <Late key={`a${b?.about ?? ''}`} label="What the book is about, for shops and libraries" many value={b?.about ?? ''} commit={(v) => setBook({ about: v.trim() || undefined })} testid="epub-about" />
      <Late key={`p${b?.publisher ?? ''}`} label="Publisher (leave empty for none)" value={b?.publisher ?? ''} commit={(v) => setBook({ publisher: v.trim() || undefined })} testid="epub-publisher" />
      <p className="hint">Marked as {langOf(b).name}. Look has the language of the book. The publisher’s name also stands at the foot of the printed title page.</p>
    </>
  );
}
const TABS: { id: 'typed' | 'print' | 'epub'; name: string; title: string }[] = [{ id: 'typed', name: 'Manuscript', title: 'Manuscript' }, { id: 'print', name: 'Printed', title: 'Printed book' }, { id: 'epub', name: 'E-book', title: 'E-book' }];
export default function Out({ tab: first }: { tab: string | null }) {
  const [tab, setTab] = useState(TABS.find((t) => t.id === first)?.id ?? 'typed');
  // Closing the sheet lets go of a file that is still being made.
  useEffect(() => () => useNovel.getState().job?.stop(), []);
  return (
    <Sheet title={TABS.find((t) => t.id === tab)!.title}>
      <div className="seg" role="tablist">{TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} data-tab={`out-${t.id}`}>{t.name}</button>)}</div>
      {tab === 'typed' ? <Typed /> : tab === 'print' ? <Printed /> : <Ebook />}
    </Sheet>
  );
}
