// The sheets that slide up from the bottom: Look, Export, Title page, New script, Help.
// The planning and production sheets are in src/planning/PlanSheets.tsx.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PageSet, TitlePage } from '../model/ast';
import { ToolSheets } from '../features/ToolSheets';
import { PlanSheets } from '../planning/PlanSheets';
import { revisionCounts } from '../features/production';
import { LANGS, langOf } from '../model/book';
import { FORMAT_IDS, GUIDED, PAGE_CHOICES, PROFILES, profileOf, wordsOf } from '../model/formats';
import type { FormatId } from '../model/formats';
import { bringBook, setBook } from './book';
import { closeSheet, createScript, editor, exportPdf, exportScript, hooks, openSheet, setFormat, setPageChoice, setPaper, setSettings, setTitlePage, TEXT_SIZES } from './actions';
import { IconCast, IconCheck, IconHelp, IconClose } from './icons';
import { app, useApp } from './state';
import { exportPlan } from './more';
import { SyncSheets } from './SyncSheets';
import { MoreSheets } from '../features/MoreSheets';
import { StudioSheets } from '../features/StudioSheets';
import { DeskSheets } from '../features/DeskSheets';
import { exportReadersCopy } from './desk';
import { exportRich } from './studio';
import { KitSheets } from '../features/KitSheets';
import { exportDocx } from './kit';
import type { GameFile } from '../game/exports';
import type { Theme } from './state';
import { platform } from '../platform';
import { wideNow } from '../wide/load';

/**
 * A sheet is a dialog: when it opens, the keyboard's place moves into it (unless a field inside
 * asked for it already), Escape closes it, and afterwards the place goes back to the button that
 * opened it. The phone's Back button closes it too (onBack in actions.ts).
 */
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // Which sheet this is, so the PC workspace can give it a width of its own.
  const which = useApp((s) => s.sheet);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeSheet(); } };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      // Back to where it was, but never into the page itself: on a phone that would raise the keyboard.
      if (before && before.isConnected && before !== document.body && !before.isContentEditable && !before.closest('[contenteditable="true"]')) before.focus({ preventScroll: true });
      // On a PC there is no keyboard to raise: writing goes on where it was.
      else if (hooks.wideRef && before?.isContentEditable) requestAnimationFrame(() => { if (!app.getState().sheet && document.activeElement === document.body) editor.refocus(); });
    };
  }, []);
  return (
    <>
      <div className="scrim" onClick={closeSheet} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} data-testid="sheet" data-sheet={which ?? undefined}>
        <header><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={closeSheet}><IconClose /></button></header>
        <div className="content">{children}</div>
      </div>
    </>
  );
}

export function Toggle({ label, hint, on, set, act }: { label: string; hint: string; on: boolean; set: (v: boolean) => void; act?: string }) {
  return (
    <button className={`row${on ? ' checked' : ''}`} role="switch" aria-checked={on} onClick={() => set(!on)} data-act={act}>
      <span className="grow"><b>{label}</b><small>{hint}</small></span><span className="switch" />
    </button>
  );
}

const THEMES: { id: Theme; name: string; bg: string; ink: string }[] = [
  { id: 'linen', name: 'Soft Linen', bg: '#FAF7F0', ink: '#1E1B18' },
  { id: 'sepia', name: 'Warm Sepia', bg: '#F4ECD8', ink: '#2C2218' },
  { id: 'black', name: 'True Black Ink', bg: '#000000', ink: '#E4DFD7' },
  { id: 'contrast', name: 'High contrast', bg: '#FFFFFF', ink: '#000000' },
];

/** "a stage play", for a sentence. */
const aOf = (id: FormatId) => `a ${PROFILES[id].name.toLowerCase()}`;
/** The writer's choices about the page. `off`: the switch is on while the choice is not made. */
const CHOICES: { k: keyof PageSet; label: string; hint: string; off?: true }[] = [
  { k: 'plainHeads', label: 'Bold scene headings', hint: 'Bold or plain capitals are both right, as long as every heading is the same. The page count does not change.', off: true },
  { k: 'actPages', label: 'Number pages by act and scene', hint: 'I-2-16 is act one, scene two, page 16. An older habit that some theatres still like; plain numbers are the usual way now.' },
  { k: 'noWho', label: 'List who is in each scene', hint: 'Everyone who speaks, in brackets under the heading. To write a list yourself, make the first action line one in brackets: (NORA, SAM).', off: true },
  { k: 'noEntrances', label: 'Underline entrances and exits', hint: 'NORA ENTERS is underlined when a sentence starts with it. Underline anything else yourself with _ on both sides.', off: true },
  { k: 'sceneStyle', label: 'Plain scenes, no cue numbers', hint: 'The quieter layout many British radio plays use. Off: every speech and sound is numbered, starting again on each page, so a studio can say “go from page 4, cue 7”.' },
  { k: 'noNumbers', label: 'Number the balloons', hint: 'Every balloon, caption and sound effect has a number, starting again on each comic page, so an artist or a letterer can say “page 4, balloon 2”.', off: true },
  { k: 'noHeader', label: 'Title and writer on every sheet', hint: 'At the top, with the issue if you set one on the title page. Sheets get separated; this says where each one belongs. A header of your own takes its place.', off: true },
  { k: 'lineIds', label: 'Show the line ids', hint: 'A short id beside every spoken line and choice, on the page and in print. It names the voice file and the translation, and never changes, whatever you edit or move. Off: they are still there, only not shown.' },
  { k: 'chapterWords', label: 'Chapter numbers in words', hint: 'Chapter Four, or Chapter 4.' },
  { k: 'chapterPlain', label: 'The number alone', hint: '4, or Four with the choice above, without the word Chapter.' },
  { k: 'noChapterNo', label: 'Number the chapters', hint: 'Off: only their titles are shown. A chapter with no title still shows its number, so it has a name.', off: true },
  { k: 'namesBeside', label: 'Names beside the balloons', hint: 'The layout this app used for comics at first: names at the left, the words next to them, and no panel count. Off: the full-script layout most publishers know, where the words are easy to copy into the lettering.' },
];

function Look() {
  const s = useApp((st) => st.settings);
  const paper = useApp((st) => st.script?.paper ?? 'letter');
  const P = profileOf(useApp((st) => st.script?.format));
  const pageSet = useApp((st) => st.script?.pageSet), lang = useApp((st) => langOf(st.script?.book).id);
  const W = wordsOf(P), book = P.id === 'book';
  return (
    <Sheet title="Look">
      <div className="lbl">Paper</div>
      <div className="swatches">
        {THEMES.map((t) => (
          <button key={t.id} className={`swatch${s.theme === t.id ? ' on' : ''}`} style={{ background: t.bg, color: t.ink }} aria-pressed={s.theme === t.id}
            onClick={() => setSettings({ theme: t.id })} data-theme={t.id}>{t.name}</button>
        ))}
      </div>
      <p className="hint">High contrast is black on white with stronger lines and no faded text.</p>
      <div className="lbl">Text size</div>
      <div className="seg" role="group" aria-label="Text size" data-testid="text-size">
        {TEXT_SIZES.map((n) => <button key={n} className={s.textSize === n ? 'on' : ''} aria-pressed={s.textSize === n} onClick={() => setSettings({ textSize: n })} data-size={n}>{n === 100 ? 'Normal' : `${n}%`}</button>)}
      </div>
      <p className="hint">Makes the words of the app and of the page you write in larger. The page view and the PDF stay as they print{book ? '' : ': 12 point Courier'}. On this device only.</p>
      <div className="lbl">Writing</div>
      <Toggle label="Focus fade" hint="Everything but the line you are writing steps back." on={s.focusFade} set={(v) => setSettings({ focusFade: v })} />
      <Toggle label="Typewriter" hint="The line you are writing stays at one height." on={s.typewriter} set={(v) => setSettings({ typewriter: v })} />
      <Toggle label="Tips on empty lines" hint="The empty line you are on says what belongs there. It goes as soon as you type." on={s.hints} set={(v) => setSettings({ hints: v })} act="hints" />
      {book && <Toggle label="Curly quotes and dashes" hint="“ ” and ’ as you type, and two hyphens become a dash. Undo right after gives back what you typed." on={s.smart} set={(v) => setSettings({ smart: v })} act="smart" />}
      {P.id === 'comic' && <Toggle label="Say when a page is crowded" hint="In the page planner and in Check the format: more words or panels than usually fit. Habits, not rules." on={s.habits} set={(v) => setSettings({ habits: v })} act="habits" />}
      {book && (
        <>
          <div className="lbl">Language of this book</div>
          <label className="field"><span>For its quotation marks, for dividing words at the end of a line, and for reading devices</span>
            <select value={lang} onChange={(e) => setBook({ lang: e.target.value })} data-testid="book-lang">{LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          </label>
        </>
      )}
      <div className="lbl">{book ? 'Paper for the manuscript' : 'Page size for this script'}</div>
      <div className="seg">
        <button className={paper === 'letter' ? 'on' : ''} onClick={() => setPaper('letter')}>US Letter</button>
        <button className={paper === 'a4' ? 'on' : ''} onClick={() => setPaper('a4')}>A4</button>
      </div>
      <div className="lbl">Format of this {W.doc}</div>
      <label className="field"><span>What you are writing</span>
        <select value={P.id} onChange={(e) => setFormat(e.target.value as FormatId)} data-testid="look-format">{FORMAT_IDS.map((id) => <option key={id} value={id}>{PROFILES[id].name}</option>)}</select>
      </label>
      <p className="hint" data-testid="look-format-about">{P.about} Changing the format keeps every line: only what the lines are called and how the page is set out changes.</p>
      {GUIDED.includes(P.id) && <button className="row" onClick={() => openSheet('guide', P.id)} data-act="look-guide"><IconHelp /><span className="grow"><b>How {aOf(P.id)} works</b><small>A real page with every part explained</small></span></button>}
      {PAGE_CHOICES[P.id].length > 0 && <div className="lbl">{book ? 'How the chapters are numbered' : 'How this script’s pages are set out'}</div>}
      {CHOICES.filter((c) => PAGE_CHOICES[P.id].includes(c.k)).map((c) => {
        const set = !!pageSet?.[c.k];
        return <Toggle key={c.k} label={c.label} hint={c.hint} on={c.off ? !set : set} set={(v) => setPageChoice(c.k, c.off ? !v : v)} act={`page-${c.k}`} />;
      })}
      {P.id === 'stage' && <button className="row" onClick={() => openSheet('front')} data-act="look-front"><IconCast /><span className="grow"><b>Cast, place and time</b><small>The page after the title page</small></span></button>}
      {P.changed && <p className="hint" data-testid="look-changed">New in this build: {P.changed} Your words are the same.</p>}
    </Sheet>
  );
}

const game = (kind: GameFile) => import('../game/exports').then((m) => m.exportGame(kind));
const letters = (kind: 'docx' | 'rtf') => import('../comic/exports').then((m) => m.exportLetters(kind));
function Files() {
  const blocks = useApp((s) => s.blocks);
  const marked = revisionCounts(blocks).size > 0;
  const hasInk = useApp((s) => (s.script?.pins.length ?? 0) > 0);
  const hasShots = useApp((s) => Object.values(s.script?.scenes ?? {}).some((m) => m.shots?.length));
  const P = profileOf(useApp((s) => s.script?.format));
  const [ink, setInk] = useState(true);
  const [shots, setShots] = useState(false);
  const [titlePage, setTitle] = useState(true);
  const [front, setFrontOn] = useState(true);
  const hasFront = useApp((s) => !!s.script?.front);
  const [sceneNumbers, setNumbers] = useState(true);
  const [watermark, setWatermark] = useState('');
  const [mode, setMode] = useState<'across' | 'foot'>('across');
  const [revisedOnly, setRevised] = useState(false);
  const [busy, setBusy] = useState(false);
  const paper = platform().canPrint ? wideNow() : null;
  const go = () => { setBusy(true); void exportPdf({ titlePage, front, sceneNumbers, watermark: watermark.trim(), watermarkMode: mode, revisedOnly: revisedOnly && marked, ink: ink && hasInk, shots: shots && hasShots }).finally(() => setBusy(false)); };
  return (
    <Sheet title="Export">
      <div className="lbl">To send to a reader</div>
      <button className="row tall" disabled={busy} onClick={() => { setBusy(true); void exportPdf({ clean: true }).finally(() => setBusy(false)); }} data-act="export-clean">
        <IconCheck /><span className="grow"><b>{busy ? 'Making the PDF…' : 'Clean copy to send'}</b><small>A PDF with the title page and the script, and nothing of the production: no {P.id === 'screenplay' ? 'scene numbers, ' : ''}revision marks, {P.intExt ? 'CONTINUED, ' : ''}omitted {wordsOf(P).many}, ink or watermark.</small></span>
      </button>
      <button className="row" onClick={() => openSheet('check')} data-act="export-check"><IconCheck /><span className="grow"><b>Look it over before you send it</b><small>What a reader would trip on, in plain words</small></span></button>
      <div className="lbl">PDF, your way</div>
      <Toggle label="Title page" hint="First page, from the Title page sheet." on={titlePage} set={setTitle} />
      {P.id === 'stage' && (hasFront ? <Toggle label="Cast, place and time" hint="The page after the title page. It is not counted." on={front} set={setFrontOn} />
        : <button className="row" onClick={() => openSheet('front')} data-act="export-front"><IconCast /><span className="grow"><b>Add a cast, place and time page</b><small>It goes after the title page, and fills itself from your characters</small></span></button>)}
      {P.sceneNumbers && <Toggle label={P.letters ? 'Scene letters' : 'Scene numbers'} hint="In both margins, beside each heading." on={sceneNumbers} set={setNumbers} />}
      {marked && <Toggle label="Revised pages only" hint="Just the pages that carry a revision mark." on={revisedOnly} set={setRevised} />}
      {hasInk && <Toggle label="Margin ink" hint="Your hand-drawn notes, beside their lines." on={ink} set={setInk} />}
      {hasShots && <Toggle label="Shot lists" hint="On pages of their own, after the script." on={shots} set={setShots} />}
      <label className="field"><span>Watermark (leave empty for none)</span><input value={watermark} placeholder="A reader's name, or DRAFT" onChange={(e) => setWatermark(e.target.value)} data-testid="watermark" /></label>
      {watermark.trim() && (
        <div className="seg" style={{ marginTop: 8 }}>
          <button className={mode === 'across' ? 'on' : ''} onClick={() => setMode('across')}>Across the page</button>
          <button className={mode === 'foot' ? 'on' : ''} onClick={() => setMode('foot')}>At the foot</button>
        </div>
      )}
      <div className="btns"><button className="btn primary" disabled={busy} onClick={go} data-act="export-pdf">{busy ? 'Making the PDF…' : 'Save as PDF'}</button>{paper && <button className="btn" onClick={() => { closeSheet(); void paper.printNow(); }} data-act="export-paper">Print…</button>}</div>
      {paper && <p className="hint">Print… opens this PC’s print box with the title page and the pages as the page view shows them. For a watermark, revised pages only or margin ink, save the PDF and print that.</p>}
      <div className="btns">
        {P.id !== 'comic' && <button className="btn" onClick={() => openSheet('sides')} data-act="export-sides">Sides</button>}
        <button className="btn" onClick={() => openSheet('print')} data-act="export-print">Header, footer, CONTINUED</button>
      </div>
      {P.id === 'comic' && (
        <>
          <div className="lbl">For the artist and the letterer</div>
          <button className="row wrap" onClick={() => openSheet('book', 'pack')} data-act="export-pack"><span className="grow"><b>Artist’s pack (PDF)</b><small>The script and the roughs side by side, page by page.</small></span></button>
          <button className="row wrap" onClick={() => openSheet('book', 'facing')} data-act="export-book"><span className="grow"><b>The rough book (PDF)</b><small>Your layouts, sketches and balloons: facing pages, single pages, or the whole book in small.</small></span></button>
          <button className="row wrap" onClick={() => void letters('docx')} data-act="export-letters"><span className="grow"><b>Lettering script for Word (.docx)</b><small>Only what gets lettered, numbered as on the page. Set in with real indents, so the words copy cleanly.</small></span></button>
          <button className="row wrap" onClick={() => void letters('rtf')} data-act="export-letters-rtf"><span className="grow"><b>Lettering script (.rtf)</b><small>The same, for other word processors.</small></span></button>
        </>
      )}
      {P.id === 'game' && (
        <>
          <div className="lbl">For the actors</div>
          <button className="row wrap" onClick={() => void game('voice-pdf')} data-act="export-voice"><span className="grow"><b>Recording script (PDF)</b><small>One part for each actor, scene by scene: every line with its id, how it is said, the line before it, and room to tick the takes.</small></span></button>
          <button className="row wrap" onClick={() => void game('voice-docx')} data-act="export-voice-word"><span className="grow"><b>Recording script for Word (.docx)</b><small>The same, to change or add to.</small></span></button>
          <div className="lbl">For the people who build the game</div>
          <button className="row wrap" onClick={() => void game('xlsx')} data-act="export-lines"><span className="grow"><b>Every line, for Excel (.xlsx)</b><small>A row for each line and choice: id, scene, speaker, words, how it is said, what comes before, condition, file name, and an empty column for a translation.</small></span></button>
          <button className="row wrap" onClick={() => void game('csv')} data-act="export-lines-csv"><span className="grow"><b>Every line, for any spreadsheet (.csv)</b><small>The same list as plain text. Words that begin with =, +, - or @ get a ’ in front, so no spreadsheet runs them as a sum.</small></span></button>
          <button className="row wrap" onClick={() => void game('ink')} data-act="export-ink"><span className="grow"><b>Ink (.ink)</b><small>The whole story with its choices and conditions, for games made with Ink (Unity, Unreal, Godot and the web).</small></span></button>
          <button className="row wrap" onClick={() => void game('yarn')} data-act="export-yarn"><span className="grow"><b>Yarn Spinner (.yarn)</b><small>The same, for games made with Yarn Spinner.</small></span></button>
        </>
      )}
      <div className="lbl">The plan, to print</div>
      <div className="btns">
        <button className="btn" onClick={() => void exportPlan('cards')} data-act="plan-cards">Scene cards</button>
        <button className="btn" onClick={() => void exportPlan('beats')} data-act="plan-beats">Beats</button>
        <button className="btn" onClick={() => void exportPlan('outline')} data-act="plan-outline">Outline</button>
      </div>
      <div className="lbl">Other formats</div>
      {P.fileNote && <p className="hint" data-testid="export-format-note">The files below have no {P.name.toLowerCase()} layout of their own. Final Draft and Fountain know only screenplays: there this script opens with {P.fileNote}. Every word is in the file. The Word file, the word-processor file and the web page are set out as a {P.name.toLowerCase()}.</p>}
      <button className="row" onClick={() => void exportScript('fdx')} data-act="export-fdx">
        <span className="grow"><b>Final Draft (.fdx)</b><small>Opens in Final Draft and most screenwriting apps.</small></span>
      </button>
      <button className="row" onClick={() => void exportScript('fountain')} data-act="export-fountain">
        <span className="grow"><b>Fountain (.fountain)</b><small>Plain text that any editor can read.</small></span>
      </button>
      <button className="row" onClick={() => void exportDocx()} data-act="export-docx">
        <span className="grow"><b>Word (.docx)</b><small>A Word file, with each kind of line as a named style. Scriptwright can open it again.</small></span>
      </button>
      <button className="row" onClick={() => void exportRich('rtf')} data-act="export-rtf">
        <span className="grow"><b>Word-processor file (.rtf)</b><small>For older word processors. Opens in Word, Google Docs, Pages and LibreOffice.</small></span>
      </button>
      <button className="row" onClick={() => void exportRich('html')} data-act="export-html">
        <span className="grow"><b>Web page (.html)</b><small>Opens in any browser, on any phone.</small></span>
      </button>
      <button className="row" onClick={() => void exportReadersCopy()} data-act="export-readers">
        <span className="grow"><b>Reader’s copy (.html)</b><small>A web page where a reader taps a line and writes notes for you.</small></span>
      </button>
    </Sheet>
  );
}

const TP_FIELDS: { k: keyof TitlePage; label: string; many?: boolean }[] = [
  { k: 'title', label: 'Title' }, { k: 'credit', label: 'Credit line' }, { k: 'author', label: 'Author' },
  { k: 'source', label: 'Based on' }, { k: 'draft', label: 'Draft or date' }, { k: 'contact', label: 'Contact', many: true },
];

const ISSUE: { k: keyof TitlePage; label: string; many?: boolean } = { k: 'issue', label: 'Issue or volume (if it has one)' };

const SUBTITLE: typeof ISSUE = { k: 'issue', label: 'Subtitle (if it has one)' };

function Title() {
  const script = useApp((s) => s.script);
  const [tp, setTp] = useState<TitlePage>(() => ({ ...script!.titlePage }));
  const comic = script?.format === 'comic', book = script?.format === 'book';
  // A book has a subtitle, and seldom a credit line or a source: those stay where something is written in them.
  const rest = TP_FIELDS.slice(1).filter((f) => !book || (f.k !== 'credit' && f.k !== 'source') || (f.k === 'source' && !!tp.source));
  const change = (k: keyof TitlePage, v: string) => { const next = { ...tp, [k]: v }; setTp(next); setTitlePage(next); };
  return (
    <Sheet title="Title page">
      {[TP_FIELDS[0], ...(book ? [SUBTITLE] : comic || tp.issue ? [ISSUE] : []), ...rest].map((f) => (
        <label key={f.k} className="field">
          <span>{f.label}</span>
          {f.many
            ? <textarea rows={3} value={tp[f.k] ?? ''} onChange={(e) => change(f.k, e.target.value)} />
            : <input value={tp[f.k] ?? ''} onChange={(e) => change(f.k, e.target.value)} />}
        </label>
      ))}
      {book && <p className="hint">The manuscript shows your name and contact at the top left. The printed book and the e-book show the title, the subtitle and the author.</p>}
    </Sheet>
  );
}

/**
 * What a new script can start with: its format, and the acts its kind of script is usually written
 * in. Each format's starters are in its profile (`starters` in src/model/formats.ts).
 */
function NewScript() {
  const [title, setTitle] = useState('');
  // Asked for from a guide, it starts in that guide's format.
  const [format, setFormat] = useState<FormatId>(() => profileOf(app.getState().sheetArg).id);
  const [start, setStart] = useState('blank');
  const STARTERS = PROFILES[format].starters;
  return (
    <Sheet title="New script or book">
      <form onSubmit={(e) => { e.preventDefault(); const s = STARTERS.find((x) => x.id === start); void createScript(title, s?.acts, format, s?.heads); }}>
        <label className="field"><span>Title</span><input autoFocus value={title} placeholder="Untitled" onChange={(e) => setTitle(e.target.value)} data-testid="new-title" /></label>
        <label className="field"><span>What you are writing</span>
          <select value={format} onChange={(e) => { setFormat(e.target.value as FormatId); setStart('blank'); }} data-testid="new-format">{FORMAT_IDS.map((id) => <option key={id} value={id}>{PROFILES[id].name}</option>)}</select>
        </label>
        <p className="hint" data-testid="new-format-about">{PROFILES[format].about}</p>
        {GUIDED.includes(format) && <button type="button" className="how" onClick={() => openSheet('guide', format)} data-act="new-guide"><IconHelp />How it works, with a real page</button>}
        <label className="field"><span>Start with</span>
          <select value={start} onChange={(e) => setStart(e.target.value)} data-testid="new-start">{STARTERS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
        <div className="btns" style={{ justifyContent: 'flex-end' }}>
          {format === 'book' && <button className="btn" type="button" onClick={() => void bringBook()} data-act="new-book-file">Bring in a Word or text file</button>}
          <button className="btn primary" type="submit">Start writing</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Help for a book: at the top while one is open, further down otherwise. */
const BookHelp = () => (
  <>
    <tr><td>Book</td><td>For a novel, a memoir or any other book. You write in a column of ordinary prose: <kbd>Enter</kbd> makes the next paragraph, and the first line is set in by itself. <b>Chapter</b> begins a chapter; its number is counted, and a title is up to you. In the middle of a paragraph it cuts the text there. <b>Break</b> is a pause between two moments, <b>Quote</b> a letter or a long quotation, <b>Verse</b> a line of a poem, <b>Centred</b> a line in the middle, <b>Heading</b> a heading inside a chapter. A part, over several chapters, is made on the outline or in the list at the left. Typed on a line of their own, <kbd># A title</kbd> makes a chapter and <kbd>* * *</kbd> a break.</td></tr>
    <tr><td>Book: quotes, dashes, slanted words</td><td>Straight quotation marks turn into curly ones as you type, in the way of the book’s language, and two hyphens into a dash. One undo puts back what you typed, and the switch is in Look. <b>I</b> and <b>B</b> by the kinds of text make words slanted or bold: the ones you chose, or the word the caret is in. The faint marks around them show where they begin and end, and are never printed.</td></tr>
    <tr><td>Book: chapters</td><td>The chapters are listed in the menu, or at the left on a PC, with their words. Drag one to move it with all its text. A chapter’s card holds what happens in it, how far along it is, a target in words, and <b>Join with the one before</b>. The board, the outline and the beats are the same ones scripts have.</td></tr>
    <tr><td>Book target</td><td>In the menu. How many words the book should come to and the day it should be finished; it tells you how many words a day that means. A target for each chapter is on the same sheet, or on the chapter’s card.</td></tr>
    <tr><td>Before and after the story</td><td>In the menu. Copyright page, dedication, epigraph, foreword, prologue, epilogue, thanks, about the author. Each is a chapter with a name of its own and no number, put where it belongs. The app knows these by their English names. The title page and the contents are made for you.</td></tr>
    <tr><td>The pages of a book</td><td>The page button at the top. <b>Printed book</b> shows facing pages exactly as they will be in the PDF; <b>Manuscript</b> shows the typed pages for an agent. Press a line to go there and write. <b>Set up and save</b> has the size of the page, the letters, the ornament and more.</td></tr>
    <tr><td>Book: files</td><td>In Export. <b>Manuscript</b>, for Word or as a PDF: double spaced, your name, a word of the title and the page number on every page, each chapter on a new page. <b>Printed book</b>: the inside pages as a PDF in their real size, with a wider margin by the spine the thicker the book is. The cover for print is made elsewhere. <b>E-book</b>: an EPUB, with the cover picture you choose. Also a word-processor file, a web page, Markdown and plain text. A long book takes some seconds; you can stop it. If the letters have no shape for a character, a “?” is printed there and you are told how many.</td></tr>
    <tr><td>Bringing a book in</td><td>New script or book, Book, <b>Bring in a Word or text file</b>. The chapters are found by their headings, by “Chapter One” or by plain numbers. The footnotes of a Word file become notes beside the text, which are not printed. You see what was found, and choose, before anything is made. The file itself is never changed.</td></tr>
    <tr><td>Check the manuscript</td><td>In the menu while a book is open. Double spaces, a word twice in a row, straight quotes among curly ones, empty chapters, and a chapter much longer than the others. It counts slips and says nothing about your style.</td></tr>
  </>
);

function Help() {
  const book = useApp((s) => s.script?.format === 'book');
  return (
    <Sheet title="Help">
      <div className="help">
        <p>Write in the page. The pill at the bottom says which {book ? 'kind of text' : 'element'} you are in; tap another to change it. On a PC the same buttons stand above the page.</p>
        <table><tbody>
          {book && <BookHelp />}
          <tr><td><kbd>Enter</kbd></td><td>The next element: a heading leads to action, a name to what they say. On an empty line it steps back to action.</td></tr>
          <tr><td><kbd>Tab</kbd></td><td>Action becomes a character name. In a speech it adds a parenthetical. <kbd>Shift+Tab</kbd> goes the other way.</td></tr>
          <tr><td>Type <kbd>INT.</kbd> or <kbd>EXT.</kbd></td><td>The line becomes a scene heading. Places and times of day you used before are offered above the pill.</td></tr>
          <tr><td>How this format works</td><td>In the menu, and beside the format in New script. A guide to screenplays, stage plays, sitcoms, radio shows, graphic novels, game scripts and books: a real page with every part explained, which button makes each line, what readers expect, how long a script runs, common slips, and the words people use. Take the short tour opens a small practice script and goes through it with you, step by step; at the end you keep it or throw it away. It is offered once, the first time you start a script in a format. Tips on empty lines, in Look, turns the hints on the line you are on off or on.</td></tr>
          <tr><td>Formats</td><td>A script can be a screenplay, a stage play, a multi-camera sitcom, a radio show, a graphic novel, a game script or a book. Pick one in New script, or change it later in Look: every line is kept, only what the lines are called and how the page is set out changes. Stage play: acts and scenes centred, names centred, speeches the full width, stage directions set in, in brackets, with a clear line round them. Sitcom: speeches double-spaced with (HOW) run into them, action in capitals, scenes lettered A, B, C, who is in the scene listed under its heading, entrances and exits underlined, every act and scene on a new page. Radio show: the name at the left with the speech beside it, every speech and sound numbered down each page, sound and music on underlined lines. Graphic novel: page and panel headings are counted for you and count again when you move things, and each page says how many panels it has; a description, then numbered balloons, with CAPTION and SFX offered as names. The pill, the page view, the PDF, the word-processor file, the web page, the checker and the reports all follow the format. Scenes in a stage play or radio show are numbered for you too; type the word yourself (“SCENE 2, later”) and the line is left as you typed it.</td></tr>
          <tr><td>How the pages are set out</td><td>Look has the choices your format has. Screenplay: bold or plain headings. Stage play: pages numbered 16, or I-2-16. Sitcom: the list of who is in each scene, and the underlined entrances and exits, on or off. To write that list yourself, make the first action line one in brackets: (NORA, SAM). Radio show: numbered cues, or plain scenes with no numbers. Graphic novel: balloon numbers, and the title and writer on every sheet, on or off; names above the balloons, or beside them. None of them changes a word you wrote.</td></tr>
          <tr><td>Stage play: cast page and songs</td><td>Cast, place and time, in the menu, makes the page after the title page. It lists everyone who speaks, with what their character card says; change the words or the order, or leave someone off. For a song, put the caret in a speech and tap Sung on the pill: the line prints in capitals, set in. <kbd>Enter</kbd> goes on to the next line of the song. A sung line starts with <kbd>~</kbd> in the script; the mark never prints.</td></tr>
          <tr><td>Graphic novel: the script page</td><td>Every page of the comic starts a new sheet, with a heading like PAGE FOUR (FIVE PANELS). Panels count from 1 on each page, and so do the balloons. Type <kbd>Spread</kbd> as a page’s heading for one picture over two pages: it becomes PAGES TWO AND THREE, and should begin on an even page. A quiet count under a line, and Check the format, say when a balloon, panel or page holds more than is comfortable. Those are habits, not rules.</td></tr>
          <tr><td>Graphic novel: the page planner</td><td>The panels button at the top, or <kbd>Alt+8</kbd> on a PC. It shows each comic page as its panels, laid out for you, with the balloons from your script in them. Layouts has ready-made ones; drag the edge between two panels to make one larger. Drag a balloon to move it, and the tip of its tail to who is speaking. Draw opens the panel for a rough sketch with a finger, a mouse or the S Pen. What a panel shows is what stands on the Panel line itself and in the description under it, together. On a PC it can be written in the box beside the page, which takes the keys after Panel makes a new one; Enter or Escape gives them back to the planner. Everything else is changed in the script: Write goes to the line. Words with no Speaker line above them are shown as “Speaker not named”, and are in the lettering script too.</td></tr>
          <tr><td>Graphic novel: the whole book</td><td>Book, in the page planner, shows all pages as a reader has them open, left and right. Drag a page by its dots to move it: its lines, layout and drawings go with it. Undo covers all of this too. If you remove a panel that has a drawing, the drawing waits under its page until you put it in another panel or throw it away.</td></tr>
          <tr><td>Graphic novel: read the book</td><td>Read, in the page planner, opens the rough book over the whole screen. A wide screen shows two facing pages, a phone one page or a spread. Swipe, tap a side, or press the arrow keys, Space, <kbd>Home</kbd> and <kbd>End</kbd>. Panel by panel goes from picture to picture (<kbd>P</kbd>); Words hides the balloons (<kbd>W</kbd>). A tap in the middle hides the buttons. When you close it, the planner is at the page you were reading.</td></tr>
          <tr><td>Graphic novel: which way it is read</td><td>In the book, the button with the arrows says Left to right, Right to left or Scroll. Right to left, as in manga, puts page one on the left and starts every page, panel and balloon from the right; the words in a balloon still read from left to right. A scroll puts the panels one under another, with no facing pages, no page turns and no spreads: a page marked Spread is an ordinary stretch there. If you arranged pages yourself, you are asked whether they stay as they are or turn over too. Either way it is one Undo.</td></tr>
          <tr><td>Graphic novel: from script to finished art</td><td>Each page has a step: script, rough, pencils, inks, colours, letters or done. Set it under the page, or beside it on a PC. For many at once choose Mark pages in the book (on a PC also <kbd>Ctrl</kbd> or <kbd>Shift</kbd> with a page), then the step. The line at the top of the book counts them; press a part to see only those pages. Add a picture of the drawn page puts a photo or a file under the balloons in place of the rough; Rough and Picture switch between them. Pictures are made smaller, and stay on the device you added them on and in your backups. Sync does not carry them.</td></tr>
          <tr><td>Graphic novel: small panels and crowded pages</td><td>Small panel over the others, in a panel’s menu, sets it on top of the page: drag it, or drag its corner. The planner and Check the format point out balloons over about 25 words, panels over 50, pages over 210. Tap a line to go there. Look, or Check the format, has the switch: Say when a page is crowded.</td></tr>
          <tr><td>Graphic novel: files for artist and letterer</td><td>In Export. The artist’s pack is a PDF with the script beside your roughs. The rough book is a PDF of facing pages, single pages in the printed size, or the whole book in small. The lettering script, for Word or as RTF, holds only what gets lettered, with the numbers of the page and who speaks. Words above page one come first in the lettering script and the artist’s pack; the rough book leaves them out and says so. A long book takes a little while: it says how far it is, and Stop ends it.</td></tr>
          <tr><td>Dual dialogue</td><td>Put the caret in a speech and tap the two-column button. It pairs with the speech before it, side by side. Screenplays only: in the other formats the button is not there, and a pair made earlier prints one speech after the other.</td></tr>
          <tr><td>Page view</td><td>The page button at the top shows the script as it prints, with page breaks, (MORE) and (CONT'D). Tap a line to write there.</td></tr>
          <tr><td>Cards, beats, outline, map</td><td>The cards button at the top shows the script as index cards. Drag a card by its dots to move the scene; tap it for its colour, what happens, and its beat. Beats are the big moments; start from a story template or write your own. The map shows how long each scene is and where the beats fall.</td></tr>
          <tr><td>Takes</td><td>The Takes button on the pill keeps another wording of a line, or the whole scene as it is now, beside the script. Later you can compare, switch, or merge place by place. Whatever you leave is kept.</td></tr>
          <tr><td>Revisions and locks</td><td>In the menu. Lock scene numbers and pages once the script is out, so new work becomes 12A, and the next one after it 12B. Start a revision colour and every changed line gets a <kbd>*</kbd> in the margin, on screen, in the PDF and in Final Draft files.</td></tr>
          <tr><td>PDF</td><td>Export makes a PDF in Courier Prime with a title page, scene numbers, an optional watermark, or only the revised pages. Bold, italic and underline print as they are marked. It can add your margin ink beside its lines and the shot lists at the end. The same sheet prints the scene cards, the beats or the outline. The top bar counts the script’s own pages; the PDF has one more sheet when it starts with a title page, and the message after saving says so.</td></tr>
          <tr><td>Clean copy to send</td><td>At the top of Export. A PDF for a reader outside the production: the title page and the script, with no scene numbers, revision marks, CONTINUED, omitted scenes, ink or watermark. (A sitcom keeps its scene letters.) They all stay in your script. Look it over before you send it says what is worth putting right first.</td></tr>
          <tr><td>Snapshots</td><td>In the menu. Keep a named copy of the whole script, with its drawings, before a big change, and go back to it any time; the script as it was is kept first, and undo works. The three saves before the newest are listed there too; those, and snapshots kept by an older version of the app, hold no drawings, so going back to one leaves your drawings as they are now. Snapshots stay on the device they were made on.</td></tr>
          <tr><td>Find and replace</td><td>In the menu, or <kbd>Ctrl+F</kbd>. Finds words through the whole script, replaces one or all, and renames a character in every cue and every mention.</td></tr>
          <tr><td>Characters</td><td>In the menu. A card for each character: role, age, job, goal, conflict, voice and notes. Pin a card and it stays in the reference drawer under Cast.</td></tr>
          <tr><td>Plotlines</td><td>In the menu. Name the stories that run through the script, then put scenes on them from a scene’s card. They show as tags on the cards and as rows on the map.</td></tr>
          <tr><td>Reports</td><td>In the menu. Who speaks how much, where the scenes are set, and a scene list with pages and lengths, to save as a PDF or as text.</td></tr>
          <tr><td>Writing goals</td><td>In the menu. Words written today on this device, a daily goal if you want one, and how many days in a row you have met it. In the phone app the same numbers can sit on the home screen, and a reminder can ask once a day: see Home-screen widget and Daily reminder below.</td></tr>
          <tr><td>S Pen and ink</td><td>The ink button on the pill pins a hand-drawn note to the line you are on; it shows in the margin. Shots can each have a drawn frame, and the scratchpad takes handwriting. Once the pen has touched a drawing, only the pen draws, so your hand can rest. Turn the pen round, or hold its side button while you draw, and it rubs out. Air Actions (waving the pen) and writing on a dark screen are not in this app: Samsung keeps them to apps built with its own kit. Holding the button and dragging over the script is left to the phone, which uses it to select text.</td></tr>
          <tr><td>Handwriting into the script</td><td>This is the phone’s feature, not the app’s: a Galaxy can turn what you write with the S Pen into typed letters in any text box, and the script page is one. Turn it on in the phone’s Settings, Advanced features, S Pen, S Pen to text. Then write with the pen on the line you are in, or tap the handwriting button on the Samsung keyboard and write there. The app takes the letters like typing, so Enter, Tab and the pill work as usual. It has not been tried on a real phone yet; Try this build has a step for it.</td></tr>
          <tr><td>Scratchpad</td><td>In the menu. A place for ideas that are not in any script yet, typed or written by hand. A note can be put into the script when it is ready.</td></tr>
          <tr><td>Table read</td><td>In the menu. The script read aloud, each character in a voice, pitch and speed you can choose. The line being read is marked.</td></tr>
          <tr><td>Dictate</td><td>In the menu. Say “scene heading”, “action”, “character Maya”, then the words; they become formatted lines. Where the app cannot listen itself, use your keyboard's microphone in the same box. The Windows app cannot listen by itself; Windows can: press the Windows key and H together and speak, and Windows types what it hears into that box, or straight into the script.</td></tr>
          <tr><td>Timing</td><td>In the menu. An estimate of the running time by scene and act, and a stopwatch to time a read-through scene by scene.</td></tr>
          <tr><td>Continuity</td><td>In the menu. Who first appears where, the story's days, tags like <kbd>#lighter</kbd> written in notes followed from set-up to callback, and things that may not add up.</td></tr>
          <tr><td>Shot list</td><td>On a scene's card: framing, movement, lens and a drawn frame for each shot.</td></tr>
          <tr><td>Series</td><td>In the menu. Episodes on a status board, a shared bible of characters, places, relationships, facts and notes, who and where across episodes, and one search over all of them.</td></tr>
          <tr><td>Reference drawer</td><td>In the menu, or the book button at the top on a PC, where it is a tab of the right sidebar. Keeps the scratchpad, the bible, the beats, this scene's takes or your pinned character cards open beside the page.</td></tr>
          <tr><td>Emphasis</td><td><kbd>*italic*</kbd> <kbd>**bold**</kbd> <kbd>_underline_</kbd></td></tr>
          <tr><td>Keyboard</td><td><kbd>Ctrl+1</kbd> to <kbd>Ctrl+7</kbd> pick an element. <kbd>Ctrl+Shift+D</kbd> dual dialogue. <kbd>Ctrl+Z</kbd> undo, <kbd>Ctrl+Y</kbd> redo. On a PC there are many more: <kbd>F1</kbd> shows them all.</td></tr>
          <tr><td>On a PC</td><td>In a window at least 900 wide the app becomes a workspace. The left sidebar takes the place of the menu, under Scenes (Pages in a graphic novel), Scripts and Tools: where this help says “in the menu”, look under Tools. Press a scene to go to it, drag it to move it, or type in the box to filter the list. The right sidebar shows what you know about the scene you are in and lets you change it there. Drag the edge of either to make it wider; <kbd>Ctrl+\</kbd> and <kbd>Ctrl+Shift+\</kbd> hide them. In a smaller window they take turns, so the page is not squeezed.</td></tr>
          <tr><td>Find anything (PC)</td><td><kbd>Ctrl+K</kbd>, or the box at the top. Type a few letters of an action, a scene, a page number, a script or a character, then press <kbd>Enter</kbd>.</td></tr>
          <tr><td>Split view and focus (PC)</td><td><kbd>Alt+S</kbd> puts the cards, beats, outline, map or pages beside the writing. They follow the caret; press a card there to go to its scene, twice to open it. In a narrow half, the buttons that do not fit above the page are under the three dots. <kbd>F11</kbd> leaves only the page; move the mouse to the top edge to see the bars, or press <kbd>Esc</kbd> to come back.</td></tr>
          <tr><td>Zoom (PC)</td><td><kbd>Ctrl</kbd> with <kbd>+</kbd>, <kbd>-</kbd> or the mouse wheel makes the page, the printed pages or the cards larger or smaller; <kbd>Ctrl+0</kbd> goes back. It never changes what prints. In Pages, choose one page or two side by side at the foot of the window.</td></tr>
          <tr><td>Right button (PC)</td><td>On a line: its kind, a note, a bookmark, a take, copy it, move it, delete it. On a card or a scene in the list: colour, how far along, move, duplicate, omit. For the spelling suggestions, hold <kbd>Shift</kbd> and press the right button.</td></tr>
          <tr><td>Many cards at once (PC)</td><td>On the board, hold <kbd>Ctrl</kbd> and press cards to choose several, or <kbd>Shift</kbd> for all between. Drag one and the rest come along. The arrow keys step through the cards and <kbd>Enter</kbd> opens one.</td></tr>
          <tr><td>Files</td><td>Open a file reads Final Draft (.fdx), Fountain, Word (.docx), PDF and backups. On a PC you can also drop the file on the window. Export writes Final Draft, Fountain, PDF, Word (.docx), a word-processor file (.rtf) and a web page. A Final Draft file keeps everything it came with. Final Draft and Fountain files know only screenplays: a script in another format goes out with the same lines under their screenplay names, and comes back as a screenplay until you set its format again in Look.</td></tr>
          <tr><td>Opening a PDF</td><td>A typed PDF script is read line by line, and each line's place on the page says whether it is a heading, a name or a speech. Look it over afterwards. A scanned script is pictures of pages and cannot be read. Two speeches side by side come back as dual dialogue, and bold and italic words come back marked, when the PDF names its fonts in the usual way. Underlining is drawn as a line in a PDF, not kept with the words, so it does not come back.</td></tr>
          <tr><td>Word files</td><td>Export, Word (.docx) saves the script as a Word file in Courier, with each kind of line as a named style, dual dialogue side by side, and bold, italic and underline kept. Open a file reads a .docx: one this app wrote comes back line for line; any other Word file is read by its style names, then by how far in each line starts, so look it over afterwards. Text boxes and tables are read where they stand, and a footnote becomes a note. Notes and one-line summaries are not put in a Word file. A stage play, sitcom, radio show or graphic novel comes back as a screenplay with its counted headings typed in; set the format again in Look. Old .doc files cannot be read: save them as .docx in Word first.</td></tr>
          <tr><td>Compare drafts</td><td>In the menu. Pick a snapshot, an earlier save or a file, and see every line changed, added or removed since, scene by scene. Each one can be put back on its own; that is one step of undo.</td></tr>
          <tr><td>Game script</td><td>A story the player walks through. Write scenes, and give the player choices: <b>Choice</b> is one of the kinds of line. What stands under a choice, a little further in, happens only if it is picked. The scenes and the choices number themselves. Small buttons by the kinds of line say what can be said about a choice: <b>Leads to…</b>, <b>New scene for it</b>, <b>Only if…</b>, <b>Only once</b>, <b>Remember…</b>, <b>Move in</b> and <b>Move out</b>. A <b>Where It Goes</b> line sends the story to a scene, says that it ends, or brings the paths together again. A link holds on to the scene itself, so renaming or moving a scene never breaks it; if the scene is deleted, the choice says so.</td></tr>
          <tr><td>Game script: what the game remembers</td><td>A key, a number of coins, how far somebody trusts you. Each has a plain name and is a yes or no, a number, or words. <b>Remember…</b> changes one when a choice is picked. <b>Only if…</b> makes a choice or a line wait for one. All of them are in the menu, under What the game remembers, with the places that use them.</td></tr>
          <tr><td>Game script: the branch map</td><td>The branches button at the top, or <kbd>Alt+9</kbd> on a PC. Every scene is a card with its choices on it, and lines show where each leads. Drag the dot of a choice to a scene to link it, or to an empty place for a new scene. Drag a card to move it (on a phone, hold it first), and <b>Tidy up</b> puts every card back. The buttons, two fingers, or <kbd>Ctrl</kbd> with the wheel make it larger and smaller. <b>List</b> shows the same story as a list. On a PC it can stand beside the script.</td></tr>
          <tr><td>Game script: play the story</td><td>Play on the map, in the menu, or <kbd>Alt+P</kbd> on a PC to begin at the scene you are in. Pick choices as a player would. <b>Back one</b> takes the last choice back. <b>Remembers</b> shows what the game keeps in mind, and before the first choice you can change it there. The button that counts the endings opens <b>Seen so far</b>: what you have met since you opened the app. Press a line to find the way to it in the script. Playing never changes the script.</td></tr>
          <tr><td>Game script: check the story</td><td>In the menu. It lists only what is certain: choices that lead nowhere, places where the story stops and no ending is marked, scenes nobody can reach, links to a scene that is gone, conditions that can never be so, things that are asked for and never set or set and never asked for, and circles with no way out. Press one to go to it.</td></tr>
          <tr><td>Game script: line ids and voices</td><td>Every spoken line and every choice has a short id that never changes and is never used again, whatever you edit or move. Voice files and translations are named after it. Show the line ids, in Look, puts them beside the lines and in the margin in print. Export has a recording script with a part for each actor, and a list of every line for Excel or any spreadsheet with a column for a translation. Words above the first scene heading open the story, in the play-through and in every file.</td></tr>
          <tr><td>Game script: barks</td><td>Short lines people say while the player does something else. Name a scene <kbd>Barks:</kbd> and a place. In it, say when on a What Happens line (<kbd>When: the player stands still</kbd>), then the speaker and the line. Barks stand apart on the map and are not part of the play-through.</td></tr>
          <tr><td>Game script: for the people who build it</td><td>Export has Ink and Yarn Spinner files with the scenes, choices, conditions and endings in them. Words that mean something to those tools are written so that they stay your words. Neither tool has chapters, so a Chapter line is a note there, over the scene it opens; the list of lines and the recording script name it before the scene. A Final Draft or Fountain file keeps where choices lead, but the conditions only as words you can read.</td></tr>
          {!book && <BookHelp />}
          <tr><td>Check the format</td><td>In the menu. First, what to put right before you send the script: a missing name or contact, no cast page in a play, a script much longer than usual. Then it lists slips a reader would trip on: a heading without INT. or EXT. or a time of day, a name with nothing said, a speech with no name, an empty scene, a transition that does not end like CUT TO:. Tap one to go to it. It never changes anything itself. It goes by the script’s format: only a screenplay or a sitcom is asked for INT. or EXT., a radio show is told about a sound line that says only “noises” or “effects”, and a comic is checked for empty pages and panels.</td></tr>
          <tr><td>Breakdown</td><td>In the menu, or Needs on a scene's card. Write down what each scene needs (props, wardrobe, vehicles, extras, effects, sound and more). The speaking cast is read from the script. The whole list saves as text or a PDF.</td></tr>
          <tr><td>Go to, bookmarks, notes</td><td>In the menu. Type a scene number, or “page 30”, to go there. A bookmark keeps a named place on the line you are on. Every note in the script is listed, and each can be filed as Fix, Research, Idea, Question or Cut?</td></tr>
          <tr><td>Pitch and production</td><td>In the menu. One place for the pitch page, the reader’s copy, sides, the stripboard, days and call sheets, locations, research, and the header and footer of the printed page.</td></tr>
          <tr><td>Pitch page</td><td>Logline, genre, what it feels like, synopsis and treatment, kept with the script and never printed in it. It saves as text or as a PDF: the title, logline, genre, tone and synopsis on one page (in smaller type if needed; the app says so if it still runs over), with the treatment after it if you ask.</td></tr>
          <tr><td>Reader’s copy</td><td>Export, or Pitch and production. Saves the script as one web page that needs no internet. Your reader taps a line, writes a note, and presses Send my notes, which saves or shares a small file. Open that file with Open a file: each note goes in as a note line under its line, with the reader’s name in front. A line that changed is found by its words; a line that is gone has its note put at the end, which says so. If the script is not on this device, nothing is added and the app says so. Undo takes the notes out. Your own notes are not in the reader’s copy.</td></tr>
          <tr><td>Sides</td><td>Export, or Pitch and production. A PDF of only the scenes you choose, on their own script pages with the true page numbers; everything else on those pages is left off. Pick a character and their scenes are chosen and their names and speeches highlighted. Not for a graphic novel.</td></tr>
          <tr><td>Stripboard</td><td>Pitch and production. Every scene as a strip, coloured by inside or outside and day or night, with its length in eighths of a page and who speaks. Drag a strip by its dots, or tap it for Move up, Move down and End the day after this. Scenes below the last dark strip are not in a day yet; the sort buttons move only those. New scenes appear at the end, deleted and omitted ones leave. For a screenplay or a sitcom.</td></tr>
          <tr><td>Days and call sheets</td><td>Pitch and production. The day-out-of-days table shows who works on which shooting day: S starts, W works, H holds (a day between their work days), F finishes, SF both on one day. It goes by who speaks in each day’s scenes. Each day has a date, a call time and a note that you type, and a call sheet with the day’s scenes, cast, what each scene needs from the breakdown, and the address and contact from the location cards. Both save as a PDF or as text.</td></tr>
          <tr><td>Locations</td><td>Pitch and production. A card for each place named in a scene heading: address, contact, getting in, when it is free, notes, and the scenes set there. Rename this place changes every heading and moves the card. If you retype a heading yourself, the old card is listed under Cards with no scene now, where you can move it to the new name. The report saves as a PDF or as text.</td></tr>
          <tr><td>Header, footer and CONTINUED</td><td>Export, or Pitch and production. A line above and below each script page, with the title, date, page, draft or revision filled in, and (CONTINUED) and CONTINUED: where a scene runs over a page. They print in the margins, so the page count never changes; they show in the page view and the PDF. All off until you turn them on. CONTINUED is for a screenplay or a sitcom. A new sitcom starts with a header that prints its title and draft.</td></tr>
          <tr><td>Research</td><td>On a scene’s card, or Pitch and production. Links and pictures kept with a scene, never printed. A link opens in your browser. A picture is made smaller and kept on this device and in backup files; pictures do not travel with Sync (links and the pictures’ names do), so on your other device the scene says how many pictures are elsewhere.</td></tr>
          <tr><td>Starting a script</td><td>New script asks for a format, then can start blank or with the acts that kind of script usually has (a feature, a TV hour or half-hour, a short, a play in one to three acts, a sitcom with cold open and tag, a radio episode, a comic issue, a novel in three parts) already laid out as sections.</td></tr>
          <tr><td>Groups</td><td>A character card has a line for groups, in any words you choose, with commas. Reports, Groups then shows how much of the talk each group gets.</td></tr>
          <tr><td>Sync</td><td>In the menu, Sync and backup. Your scripts travel between phone and PC through a private GitHub repo that only you can open; the sheet walks you through setting it up. Press Sync now on one device, then on the other, or turn on Sync by itself and it runs when the app opens and when you come back to it. If both devices changed different lines of one scene, both changes are kept. If both changed the same line, the newer one goes into the script and the other version of the scene is kept as a take on that scene and under Kept copies. If one device deleted something the other was still writing, it stays.</td></tr>
          <tr><td>Two devices, one updated first</td><td>Update the app on both when you can. Until then the older one shows a book or a game script as a screenplay, and leaves out what it does not know: the page planner, a game’s choices and links, a book’s set-up, the way a script is printed. Nothing of that is lost: this app keeps it, and puts it back under what was written on the other device.</td></tr>
          <tr><td>Opening files from Windows</td><td>The Windows app. Press a Final Draft, Fountain or Scriptwright backup file (.scriptwright) twice in a folder and it opens here, in the window that is already open if there is one. Word, PDF, text and Markdown files keep the program they have: press the right mouse button on one, choose Open with, then Scriptwright. What you were writing is saved first. The same file opened again goes to the script it made the first time. While the app is locked, the file waits until you unlock it.</td></tr>
          <tr><td>The Windows window</td><td>It bears the name of the script, or only Scriptwright while locked. It comes back where you left it, in the same size. Closing it saves first; if a save cannot be finished, the window says so and closes the next time you ask, so it never hangs.</td></tr>
          <tr><td>Printing (PC)</td><td><kbd>Ctrl+P</kbd>, or Print… in Export. The PC’s own print box opens with the title page and the pages just as the page view shows them. A book prints as typed pages or as the printed book. Print at full size, not “fit to page”, for true margins. On a phone, save a PDF and print that.</td></tr>
          <tr><td>Backup</td><td>Save a backup makes one file with everything, with a password if you want one. There is no way to reset a forgotten password. Open a backup adds what is in it to what is here. Backups from the old Scriptwright open too.</td></tr>
          <tr><td>Backup reminder</td><td>If nothing has left this device for two weeks (no backup file and no sync), the app says so once a week, and the menu shows it. It makes a backup file by itself only if you turn on Automatic backups in Settings.</td></tr>
          <tr><td>Credits and licences</td><td>At the foot of Help, and in Settings. Every font, hyphenation list and piece of shared code in the app, who made it, and its full terms.</td></tr>
          <tr><td>Settings</td><td>In the menu. The lock, automatic backups, the bin, the writing sprint, the daily reminder (phone app), text shortcuts, the notice about new builds, and Try this build.</td></tr>
          <tr><td>Home-screen widget</td><td>The phone app only. Hold an empty spot on the home screen, choose Widgets, then Scriptwright. It shows the words written today on this phone, the goal if you set one, and the streak; tapping it opens the app. It is drawn again whenever words are counted and just after midnight, when a new day starts at no words. A streak is shown only while yesterday or today was written. If the phone was asleep at midnight it can take up to half an hour to turn over.</td></tr>
          <tr><td>Daily reminder</td><td>Settings, in the phone app only. Off until you turn it on. Pick a time, and once a day at about that time the phone shows a notification, but only on a day when nothing has been written on this phone yet. It goes by the day’s count of words, so words typed and then all deleted again leave the count at nothing and the reminder still comes. Tapping it opens the app. Android may bring it a few minutes late to save the battery. The first time, Android asks whether Scriptwright may show notifications; if the answer is no, the switch goes back off and says how to allow them. Nothing is sent anywhere: the phone does this by itself.</td></tr>
          <tr><td>Automatic backups</td><td>Settings, in the phone app and the Windows app. Off until you turn it on. Then at most once a day, and only when something changed, the app writes one backup file with every script into its own folder (Documents, Scriptwright) and keeps the newest ten. The sheet lists them; tap one to open it, which adds what is in it to what is here. You can give them a password; it is kept in the device’s secure storage and nowhere else. If the device cannot give that password back, no backup is written rather than one anybody could read, and the sheet says so. After the app has been removed and put on again, backup files from before may not be listed, though they are still in the folder: open one with Open a file. The files stay on the device, so they do not help if the device is lost: sync, or copy a backup elsewhere. A browser gives the app no folder, so there the switch is not shown.</td></tr>
          <tr><td>Bin</td><td>Settings. A deleted script waits in the bin for 30 days, on this device only; put it back or delete it for good. What has waited 30 days is removed when the app next starts. With sync, deleting a script here deletes it on your other devices at the next sync, unless it was changed there since; a script that sync deletes on a device waits in that device’s bin. Put one back and the next sync brings it back everywhere. If the same script is here again already (a sync brought it back), the bin’s copy comes back as a script of its own, so nothing is written over.</td></tr>
          <tr><td>Lock</td><td>Settings. A PIN of four to eight digits, asked when the app opens and when you come back after five minutes away. In the phone app your fingerprint can stand in for it. The lock keeps other people out of the app; it does not encrypt, so the scripts stay stored on the device as before, and backup files and sync are not covered by it. Only a scrambled form of the PIN is kept, in the device’s secure storage. If the device cannot read the PIN back, the app stays locked and says what to do; it never opens by itself. While a PIN is set, the app is hidden behind a plain cover the moment it goes out of sight, and in the phone app screenshots are off and the list of recent apps shows a blank card. The sheet says what to do about a forgotten PIN on your device before you set one: on Windows, remove the Scriptwright “lock-pin” entry in Credential Manager; on a phone, your fingerprint if you switched it on, otherwise clearing the app’s storage, which also removes the scripts on the phone.</td></tr>
          <tr><td>Writing sprint</td><td>Settings, or Tools in the menu. Pick a number of minutes and write. A small clock counts down at the top; tap it to see the words so far or to stop. At the end the app says how many words you wrote. Words are counted when the script saves, the same way as your writing goal. The last 30 sprints are listed, on this device only.</td></tr>
          <tr><td>Text shortcuts</td><td>Settings. A few letters that become a phrase: type them, then a space or a punctuation mark. They only fire when the letters stand alone, never inside a word, and one undo brings the letters back. They can be switched off. Kept on this device only: not in sync, not in a backup.</td></tr>
          <tr><td>Text size and contrast</td><td>Look. Text size makes the words of the app and of the page you write in up to half again as large; the page view and the PDF stay as they print. High contrast is black on white with stronger lines. Sheets can be closed with <kbd>Esc</kbd> or the phone’s Back button, and every button has a name a screen reader can say.</td></tr>
          <tr><td>New builds</td><td>Settings, Tell me about new builds. Off unless you turn it on. Then, at most once a day, the app asks GitHub’s public address for the newest Scriptwright release (api.github.com/repos/SirBigSad/scriptwright/releases/latest). Nothing about you or your scripts is sent; like any web request, GitHub sees the internet address it came from. If a newer build is out, a row in the menu opens its page. The app never installs anything itself.</td></tr>
          <tr><td>Try this build</td><td>Settings. A checklist of things to try on your device, the new ones first. Mark each Works, Wrong or Skip, with a note when it is wrong. Share results saves it as plain text, with the build and the device and nothing from your scripts.</td></tr>
          <tr><td>Problems</td><td>In the menu. If something goes wrong inside the app, it is written down with the names of the last buttons pressed, never with your writing. You can save or share the list as a text file, or clear it.</td></tr>
          <tr><td>Old scripts</td><td>Scripts written with the first Scriptwright on this phone are copied in the first time this one starts. Bring in scripts from the old app, under Sync and backup, does it again by hand. Its plotlines and character cards come with each script, and a series keeps its facts and relationships in the bible. Its snapshots are not carried over.</td></tr>
        </tbody></table>
        <p>Your scripts are saved on this device as you write. Nothing is sent anywhere unless you set up sync, and then only to your own private repo when you press Sync. The one other request the app can make is the look for a new build, and only if you turn that on in Settings.</p>
        <div className="btns"><button className="btn" onClick={() => openSheet('news')} data-act="news">What’s new in this build</button><button className="btn" onClick={() => openSheet('credits')} data-act="credits">Credits and licences</button></div>
        <p style={{ fontSize: 12 }}>Scriptwright 2 · build {__BUILD__}</p>
      </div>
    </Sheet>
  );
}

const GuideSheet = lazy(() => import('../guide/GuideSheet'));
const FrontSheet = lazy(() => import('../guide/FrontSheet'));

// A game script's: the line in the story, what the game remembers, and what is wrong with it.
const GameSheets = lazy(() => import('../game/LineSheet'));
const StoryCheck = lazy(() => import('../game/CheckSheet'));
const Reader = lazy(() => import('../comic/Reader'));
const Credits = lazy(() => import('../features/Credits'));
const BookSheets = lazy(() => import('../book/Sheets'));
const WaySheet = lazy(() => import('../comic/BookSheets').then((m) => ({ default: m.WaySheet })));
const BookSheet = lazy(() => import('../comic/BookSheets').then((m) => ({ default: m.BookSheet })));

export function Sheets() {
  const sheet = useApp((s) => s.sheet), arg = useApp((s) => s.sheetArg), book = useApp((s) => s.script?.format === 'book');
  if (sheet === 'look') return <Look />;
  if (((sheet === 'files' || sheet === 'check' || sheet === 'reports') && book) || sheet === 'target' || sheet === 'matter' || sheet === 'bookout' || sheet === 'bookread') return <Suspense fallback={null}><BookSheets /></Suspense>;
  if (sheet === 'files') return <Files />;
  if (sheet === 'title') return <Title />;
  if (sheet === 'new') return <NewScript />;
  if (sheet === 'help') return <Help />;
  if (sheet === 'guide') return <Suspense fallback={null}><GuideSheet /></Suspense>;
  if (sheet === 'line' || sheet === 'things') return <Suspense fallback={null}><GameSheets /></Suspense>;
  if (sheet === 'story') return <Suspense fallback={null}><StoryCheck /></Suspense>;
  if (sheet === 'reader') return <Suspense fallback={null}><Reader from={arg} /></Suspense>;
  if (sheet === 'way') return <Suspense fallback={null}><WaySheet /></Suspense>;
  if (sheet === 'book') return <Suspense fallback={null}><BookSheet kind={arg} /></Suspense>;
  if (sheet === 'credits') return <Suspense fallback={null}><Credits /></Suspense>;
  if (sheet === 'front') return <Suspense fallback={null}><FrontSheet /></Suspense>;
  return <><PlanSheets /><ToolSheets /><SyncSheets /><MoreSheets /><StudioSheets /><DeskSheets /><KitSheets /></>;
}
