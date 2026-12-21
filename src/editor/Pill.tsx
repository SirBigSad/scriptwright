// The thumb-zone pill: switch the element you are writing, dual dialogue, undo, redo, a quick note.
// Above it, suggestions for names, places and times. Its buttons never take the caret from the page.
import { useEffect, useMemo, useRef } from 'react';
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

export function Pill() {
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

  // Bring the current element's button into view inside the pill.
  useEffect(() => {
    pillRef.current?.querySelector<HTMLElement>('button.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [type]);

  return (
    <div className="dock">
      {offers.length > 0 && (
        <div className="suggest" data-testid="suggest">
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
        <button title="Add a note" aria-label="Add a note" onPointerDown={keep} onClick={addNote} data-act="note"><IconNote /></button>
        <button title="Takes: other versions of this line or scene" aria-label="Takes" onClick={() => openSheet('takes', scenes[sceneOf(scenes, caret.i)]?.id ?? null)} data-act="takes"><IconTakes /></button>
        <button title="Ink: a hand-drawn note on this line" aria-label="Ink" onClick={() => { if (cur) openSheet('ink', `pin|${cur.id}`); }} data-act="ink"><IconInk /></button>
      </div>
    </div>
  );
}
