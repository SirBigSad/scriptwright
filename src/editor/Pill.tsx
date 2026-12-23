// The thumb-zone pill: switch the element you are writing, dual dialogue, undo, redo, a quick note.
// Above it, suggestions for names, places and times. Its buttons never take the caret from the page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { profileOf, suggestFor } from '../model/formats';
import { sceneOf } from '../model/rules';
import { addNote, dual, editor, openSheet, redo, setElement, undo } from '../ui/actions';
import { IconDual, IconInk, IconNote, IconRedo, IconTakes, IconUndo } from '../ui/icons';
import { useApp } from '../ui/state';
import { platform } from '../platform';

// The seven kinds of line, in the order of Ctrl+1 to Ctrl+7. What each is called comes from the script's format.
const ELEMENTS: ('scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot')[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'];

/** Keeps the keyboard up: the press never moves focus off the page. */
const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

/** Where the suggestions stand on a PC: just under the caret, or above it near the foot of the window. */
function useCaretSpot(on: boolean, caret: { i: number; o: number }, count: number): React.CSSProperties | undefined {
  const [at, setAt] = useState<React.CSSProperties | undefined>(undefined);
  useLayoutEffect(() => {
    if (!on) return;
    const place = () => {
      const r = editor.caretRect(), line = editor.el(caret.i)?.getBoundingClientRect();
      if (!r || !line) return;
      const tall = Math.min(count, 8) * 32 + 10, below = r.bottom + 6 + tall < window.innerHeight - 40;
      setAt({ left: Math.max(8, Math.min(r.left - 12, window.innerWidth - 300)), ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [on, caret, count]);
  return on ? at : undefined;
}

/** On a PC (`wide`) the pill is a toolbar above the page and the suggestions stand at the caret. */
export function Pill({ wide = false }: { wide?: boolean }) {
  const blocks = useApp((s) => s.blocks);
  const caret = useApp((s) => s.caret);
  const scenes = useApp((s) => s.scenes);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const format = useApp((s) => s.script?.format);
  const P = profileOf(format);
  const cur = blocks[Math.min(caret.i, blocks.length - 1)];
  const type = cur?.type;
  const isDual = !!cur?.dualGroup;
  const pillRef = useRef<HTMLDivElement>(null);

  const offers = useMemo(() => (cur ? suggestFor(profileOf(format), blocks, Math.min(caret.i, blocks.length - 1)) : []).slice(0, 8), [blocks, caret.i, cur, format]);

  // On a PC, Escape puts the suggestions away until the line changes.
  const line = `${cur?.id}|${cur?.text}`;
  const [away, setAway] = useState('');
  const shown = offers.length > 0 && !(wide && away === line);
  const spot = useCaretSpot(wide && shown, caret, offers.length);
  useEffect(() => {
    if (!wide || !shown) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && editor.hasFocus()) { e.preventDefault(); setAway(line); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [wide, shown, line]);

  // Bring the current element's button into view inside the pill.
  useEffect(() => {
    pillRef.current?.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [type]);

  return (
    <div className="dock">
      {shown && (
        <div className="suggest" data-testid="suggest" style={spot}>
          {offers.map((o) => (
            <button key={o.text} onPointerDown={keep} onClick={() => { editor.replace(o.text); platform().buzz('tick'); }}>{o.label}</button>
          ))}
        </div>
      )}
      <div className="pill" ref={pillRef} role="toolbar" aria-label="Elements" data-testid="pill">
        {ELEMENTS.map((t, k) => (
          <button key={t} className={type === t ? 'on' : ''} title={`${P.el[t].name} (Ctrl+${k + 1})`} aria-pressed={type === t}
            onPointerDown={keep} onClick={() => setElement(t)} data-el={t}>{P.el[t].short}</button>
        ))}
        {P.dual && <button className={isDual ? 'on' : ''} title="Dual dialogue (Ctrl+Shift+D)" aria-label="Dual dialogue" aria-pressed={isDual} onPointerDown={keep} onClick={dual} data-act="dual"><IconDual /></button>}
        <span className="sep" />
        <button title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onPointerDown={keep} onClick={undo} data-act="undo"><IconUndo /></button>
        <button title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onPointerDown={keep} onClick={redo} data-act="redo"><IconRedo /></button>
        <button title={wide ? 'Add a note under this line (Ctrl+M)' : 'Add a note'} aria-label="Add a note" onPointerDown={keep} onClick={addNote} data-act="note"><IconNote /></button>
        <button title="Takes: other versions of this line or scene" aria-label="Takes" onClick={() => openSheet('takes', scenes[sceneOf(scenes, caret.i)]?.id ?? null)} data-act="takes"><IconTakes /></button>
        <button title="Ink: a hand-drawn note on this line" aria-label="Ink" onClick={() => { if (cur) openSheet('ink', `pin|${cur.id}`); }} data-act="ink"><IconInk /></button>
      </div>
    </div>
  );
}
