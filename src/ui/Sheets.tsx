// The sheets that slide up from the bottom: Look, Export, Title page, New script, Help.
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { TitlePage } from '../model/ast';
import { closeSheet, createScript, exportScript, setPaper, setSettings, setTitlePage } from './actions';
import { IconClose } from './icons';
import { useApp } from './state';
import type { Theme } from './state';

function Sheet({ title, children }: { title: string; children: ReactNode }) {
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

function Toggle({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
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
  return (
    <Sheet title="Export">
      <button className="row" onClick={() => void exportScript('fdx')} data-act="export-fdx">
        <span className="grow"><b>Final Draft (.fdx)</b><small>Opens in Final Draft and most screenwriting apps.</small></span>
      </button>
      <button className="row" onClick={() => void exportScript('fountain')} data-act="export-fountain">
        <span className="grow"><b>Fountain (.fountain)</b><small>Plain text that any editor can read.</small></span>
      </button>
      <p style={{ color: 'var(--ink-2)', fontSize: 13, margin: '14px 12px 0' }}>PDF export comes with the next stage of the rebuild.</p>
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
          <tr><td>Emphasis</td><td><kbd>*italic*</kbd> <kbd>**bold**</kbd> <kbd>_underline_</kbd></td></tr>
          <tr><td>Keyboard</td><td><kbd>Ctrl+1</kbd> to <kbd>Ctrl+7</kbd> pick an element. <kbd>Ctrl+Shift+D</kbd> dual dialogue. <kbd>Ctrl+Z</kbd> undo, <kbd>Ctrl+Y</kbd> redo.</td></tr>
          <tr><td>Files</td><td>Open a file reads Final Draft (.fdx) and Fountain. Export writes both. A Final Draft file keeps everything it came with.</td></tr>
        </tbody></table>
        <p>Your scripts are saved on this device as you write. Nothing is sent anywhere.</p>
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
  return null;
}
