// The sheets that slide up from the bottom: Look, Export, Title page, New script, Help.
// The planning and production sheets are in src/planning/PlanSheets.tsx.
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { TitlePage } from '../model/ast';
import { ToolSheets } from '../features/ToolSheets';
import { PlanSheets } from '../planning/PlanSheets';
import { revisionCounts } from '../features/production';
import { closeSheet, createScript, exportPdf, exportScript, setPaper, setSettings, setTitlePage } from './actions';
import { IconClose } from './icons';
import { useApp } from './state';
import { SyncSheets } from './SyncSheets';
import type { Theme } from './state';

export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <div className="scrim" onClick={closeSheet} />
      <div className="sheet" role="dialog" aria-label={title} data-testid="sheet">
        <header><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={closeSheet}><IconClose /></button></header>
        <div className="content">{children}</div>
      </div>
    </>
  );
}

export function Toggle({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button className={`row${on ? ' checked' : ''}`} role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="grow"><b>{label}</b><small>{hint}</small></span><span className="switch" />
    </button>
  );
}

const THEMES: { id: Theme; name: string; bg: string; ink: string }[] = [
  { id: 'linen', name: 'Soft Linen', bg: '#FAF7F0', ink: '#1E1B18' },
  { id: 'sepia', name: 'Warm Sepia', bg: '#F4ECD8', ink: '#2C2218' },
  { id: 'black', name: 'True Black Ink', bg: '#000000', ink: '#E4DFD7' },
];

function Look() {
  const s = useApp((st) => st.settings);
  const paper = useApp((st) => st.script?.paper ?? 'letter');
  return (
    <Sheet title="Look">
      <div className="lbl">Paper</div>
      <div className="swatches">
        {THEMES.map((t) => (
          <button key={t.id} className={`swatch${s.theme === t.id ? ' on' : ''}`} style={{ background: t.bg, color: t.ink }} aria-pressed={s.theme === t.id}
            onClick={() => setSettings({ theme: t.id })} data-theme={t.id}>{t.name}</button>
        ))}
      </div>
      <div className="lbl">Writing</div>
      <Toggle label="Focus fade" hint="Everything but the line you are writing steps back." on={s.focusFade} set={(v) => setSettings({ focusFade: v })} />
      <Toggle label="Typewriter" hint="The line you are writing stays at one height." on={s.typewriter} set={(v) => setSettings({ typewriter: v })} />
      <div className="lbl">Page size for this script</div>
      <div className="seg">
        <button className={paper === 'letter' ? 'on' : ''} onClick={() => setPaper('letter')}>US Letter</button>
        <button className={paper === 'a4' ? 'on' : ''} onClick={() => setPaper('a4')}>A4</button>
      </div>
    </Sheet>
  );
}

function Files() {
  const blocks = useApp((s) => s.blocks);
  const marked = revisionCounts(blocks).size > 0;
  const [titlePage, setTitle] = useState(true);
  const [sceneNumbers, setNumbers] = useState(true);
  const [watermark, setWatermark] = useState('');
  const [mode, setMode] = useState<'across' | 'foot'>('across');
  const [revisedOnly, setRevised] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); void exportPdf({ titlePage, sceneNumbers, watermark: watermark.trim(), watermarkMode: mode, revisedOnly: revisedOnly && marked }).finally(() => setBusy(false)); };
  return (
    <Sheet title="Export">
      <div className="lbl">PDF</div>
      <Toggle label="Title page" hint="First page, from the Title page sheet." on={titlePage} set={setTitle} />
      <Toggle label="Scene numbers" hint="In both margins, beside each heading." on={sceneNumbers} set={setNumbers} />
      {marked && <Toggle label="Revised pages only" hint="Just the pages that carry a revision mark." on={revisedOnly} set={setRevised} />}
      <label className="field"><span>Watermark (leave empty for none)</span><input value={watermark} placeholder="A reader's name, or DRAFT" onChange={(e) => setWatermark(e.target.value)} data-testid="watermark" /></label>
      {watermark.trim() && (
        <div className="seg" style={{ marginTop: 8 }}>
          <button className={mode === 'across' ? 'on' : ''} onClick={() => setMode('across')}>Across the page</button>
          <button className={mode === 'foot' ? 'on' : ''} onClick={() => setMode('foot')}>At the foot</button>
        </div>
      )}
      <div className="btns"><button className="btn primary" disabled={busy} onClick={go} data-act="export-pdf">{busy ? 'Making the PDF…' : 'Save as PDF'}</button></div>
      <div className="lbl">Other formats</div>
      <button className="row" onClick={() => void exportScript('fdx')} data-act="export-fdx">
        <span className="grow"><b>Final Draft (.fdx)</b><small>Opens in Final Draft and most screenwriting apps.</small></span>
      </button>
      <button className="row" onClick={() => void exportScript('fountain')} data-act="export-fountain">
        <span className="grow"><b>Fountain (.fountain)</b><small>Plain text that any editor can read.</small></span>
      </button>
    </Sheet>
  );
}

const TP_FIELDS: { k: keyof TitlePage; label: string; many?: boolean }[] = [
  { k: 'title', label: 'Title' }, { k: 'credit', label: 'Credit line' }, { k: 'author', label: 'Author' },
  { k: 'source', label: 'Based on' }, { k: 'draft', label: 'Draft or date' }, { k: 'contact', label: 'Contact', many: true },
];

function Title() {
  const script = useApp((s) => s.script);
  const [tp, setTp] = useState<TitlePage>(() => ({ ...script!.titlePage }));
  const change = (k: keyof TitlePage, v: string) => { const next = { ...tp, [k]: v }; setTp(next); setTitlePage(next); };
  return (
    <Sheet title="Title page">
      {TP_FIELDS.map((f) => (
        <label key={f.k} className="field">
          <span>{f.label}</span>
          {f.many
            ? <textarea rows={3} value={tp[f.k]} onChange={(e) => change(f.k, e.target.value)} />
            : <input value={tp[f.k]} onChange={(e) => change(f.k, e.target.value)} />}
        </label>
      ))}
    </Sheet>
  );
}

function NewScript() {
  const [title, setTitle] = useState('');
  return (
    <Sheet title="New script">
      <form onSubmit={(e) => { e.preventDefault(); void createScript(title); }}>
        <label className="field"><span>Title</span><input autoFocus value={title} placeholder="Untitled" onChange={(e) => setTitle(e.target.value)} data-testid="new-title" /></label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button className="btn primary" type="submit">Start writing</button></div>
      </form>
    </Sheet>
  );
}

function Help() {
  return (
    <Sheet title="Help">
      <div className="help">
        <p>Write in the page. The pill at the bottom says which element you are in; tap another to change it.</p>
        <table><tbody>
          <tr><td><kbd>Enter</kbd></td><td>The next element: a heading leads to action, a name to what they say. On an empty line it steps back to action.</td></tr>
          <tr><td><kbd>Tab</kbd></td><td>Action becomes a character name. In a speech it adds a parenthetical. <kbd>Shift+Tab</kbd> goes the other way.</td></tr>
          <tr><td>Type <kbd>INT.</kbd> or <kbd>EXT.</kbd></td><td>The line becomes a scene heading. Places and times of day you used before are offered above the pill.</td></tr>
          <tr><td>Dual dialogue</td><td>Put the caret in a speech and tap the two-column button. It pairs with the speech before it, side by side.</td></tr>
          <tr><td>Page view</td><td>The page button at the top shows the script as it prints, with page breaks, (MORE) and (CONT'D). Tap a line to write there.</td></tr>
          <tr><td>Cards, beats, outline, map</td><td>The cards button at the top shows the script as index cards. Drag a card by its dots to move the scene; tap it for its colour, what happens, and its beat. Beats are the big moments; start from a story template or write your own. The map shows how long each scene is and where the beats fall.</td></tr>
          <tr><td>Takes</td><td>The Takes button on the pill keeps another wording of a line, or the whole scene as it is now, beside the script. Later you can compare, switch, or merge place by place. Whatever you leave is kept.</td></tr>
          <tr><td>Revisions and locks</td><td>In the menu. Lock scene numbers and pages once the script is out, so new work becomes 12A. Start a revision colour and every changed line gets a <kbd>*</kbd> in the margin, on screen, in the PDF and in Final Draft files.</td></tr>
          <tr><td>PDF</td><td>Export makes a PDF in Courier Prime with a title page, scene numbers, an optional watermark, or only the revised pages.</td></tr>
          <tr><td>S Pen and ink</td><td>The ink button on the pill pins a hand-drawn note to the line you are on; it shows in the margin. Shots can each have a drawn frame, and the scratchpad takes handwriting. Once the pen has touched a drawing, only the pen draws, so your hand can rest. The pen's button rubs out.</td></tr>
          <tr><td>Scratchpad</td><td>In the menu. A place for ideas that are not in any script yet, typed or written by hand. A note can be put into the script when it is ready.</td></tr>
          <tr><td>Table read</td><td>In the menu. The script read aloud, each character in a voice, pitch and speed you can choose. The line being read is marked.</td></tr>
          <tr><td>Dictate</td><td>In the menu. Say “scene heading”, “action”, “character Maya”, then the words; they become formatted lines. Where the app cannot listen itself, use your keyboard's microphone in the same box.</td></tr>
          <tr><td>Timing</td><td>In the menu. An estimate of the running time by scene and act, and a stopwatch to time a read-through scene by scene.</td></tr>
          <tr><td>Continuity</td><td>In the menu. Who first appears where, the story's days, tags like <kbd>#lighter</kbd> written in notes followed from set-up to callback, and things that may not add up.</td></tr>
          <tr><td>Shot list</td><td>On a scene's card: framing, movement, lens and a drawn frame for each shot.</td></tr>
          <tr><td>Series</td><td>In the menu. Episodes on a status board, a shared bible, who and where across episodes, and one search over all of them.</td></tr>
          <tr><td>Reference drawer</td><td>In the menu, or the drawer button on a wide screen. Keeps the scratchpad, the bible, the beats or this scene's takes open beside the page.</td></tr>
          <tr><td>Emphasis</td><td><kbd>*italic*</kbd> <kbd>**bold**</kbd> <kbd>_underline_</kbd></td></tr>
          <tr><td>Keyboard</td><td><kbd>Ctrl+1</kbd> to <kbd>Ctrl+7</kbd> pick an element. <kbd>Ctrl+Shift+D</kbd> dual dialogue. <kbd>Ctrl+Z</kbd> undo, <kbd>Ctrl+Y</kbd> redo.</td></tr>
          <tr><td>Files</td><td>Open a file reads Final Draft (.fdx), Fountain and backups. Export writes Final Draft, Fountain and PDF. A Final Draft file keeps everything it came with.</td></tr>
          <tr><td>Sync</td><td>In the menu, Sync and backup. Your scripts travel between phone and PC through a private GitHub repo that only you can open; the sheet walks you through setting it up. Press Sync now on one device, then on the other. If both changed the same scene, the newer one goes into the script and the other is kept as a take on that scene and under Kept copies. If one device deleted something the other was still writing, it stays.</td></tr>
          <tr><td>Backup</td><td>Save a backup makes one file with everything, with a password if you want one. There is no way to reset a forgotten password. Open a backup adds what is in it to what is here. Backups from the old Scriptwright open too.</td></tr>
          <tr><td>Old scripts</td><td>Scripts written with the first Scriptwright on this phone are copied in the first time this one starts. Bring in scripts from the old app, under Sync and backup, does it again by hand. Its snapshots and plotlines are not carried over; plotline colours become card colours.</td></tr>
        </tbody></table>
        <p>Your scripts are saved on this device as you write. Nothing is sent anywhere unless you set up sync, and then only to your own private repo when you press Sync.</p>
        <p style={{ fontSize: 12 }}>Scriptwright 2 · build {__BUILD__}</p>
      </div>
    </Sheet>
  );
}

export function Sheets() {
  const sheet = useApp((s) => s.sheet);
  if (sheet === 'look') return <Look />;
  if (sheet === 'files') return <Files />;
  if (sheet === 'title') return <Title />;
  if (sheet === 'new') return <NewScript />;
  if (sheet === 'help') return <Help />;
  return <><PlanSheets /><ToolSheets /><SyncSheets /></>;
}
