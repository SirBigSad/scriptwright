// Small pieces the PC workspace is built from: the draggable edge between panels, a tooltip's words, the empty state.
import { useDeferredValue, useRef } from 'react';
import { profileOf } from '../model/formats';
import { sceneOf } from '../model/rules';
import { useApp } from '../ui/state';
import { command, keysOf } from './commandList';
import type { CommandId } from './commandList';
import { nameFor } from './commands';
import { say } from './keys';
import { DEFAULT_PC, LIMITS } from './layout';
import { setPc, useWide } from './store';

export const keyText = (id: CommandId): string => { const k = keysOf(id)[0]; return k ? say(k) : ''; };
/** The script as the sidebars show it. A letter is painted on the page first; what stands beside it follows a moment
 *  later, all of one piece, so a long script never makes typing wait for its lists. */
export function useBeside() {
  const script = useApp((s) => s.script), blocks = useApp((s) => s.blocks), scenes = useApp((s) => s.scenes), layout = useApp((s) => s.layout), at = useApp((s) => s.caret.i);
  const late = useDeferredValue(blocks), lateAt = useDeferredValue(at);
  // Only typing is waited for: when nothing but the caret moved, every list follows it at once.
  return { script: useDeferredValue(script), blocks: late, scenes: useDeferredValue(scenes), layout: useDeferredValue(layout), at: late === blocks ? at : lateAt };
}
/** The scene the caret is in, for the list, the foot and the split view alike, so they always name the same one. */
export function useHere() {
  const { scenes, at } = useBeside(), k = sceneOf(scenes, at);
  return { k, scenes, id: scenes[k]?.id ?? null };
}
/** A button's tooltip: what it does, and its keys. */
export function useTip(): (id: CommandId, name?: string) => string {
  const P = profileOf(useApp((s) => s.script?.format));
  return (id, name) => `${name ?? nameFor(command(id), P)}${keyText(id) ? ` (${keyText(id)})` : ''}`;
}
export function Keys({ id }: { id: CommandId }) { return keyText(id) ? <kbd>{keyText(id)}</kbd> : null; }

/** The edge between two panels: drag it, or step it with the arrow keys; pressing it twice puts the usual width back. `grow` says which way is wider. */
export function Splitter({ what, value, grow, label }: { what: 'navW' | 'dockW' | 'splitAt'; value: number; grow: 1 | -1; label: string }) {
  const from = useRef<{ x: number; v: number; width: number } | null>(null);
  const [lo, hi] = LIMITS[what], unit = what === 'splitAt' ? 0.02 : 16;
  const held = (v: number) => Math.min(hi, Math.max(lo, v));
  const at = (e: React.PointerEvent) => { const f = from.current!; return held(f.v + ((e.clientX - f.x) / f.width) * grow); };
  const done = (e: React.PointerEvent) => {
    if (!from.current) return;
    const v = at(e), moved = Math.abs(e.clientX - from.current.x) > 1;
    from.current = null;
    useWide.setState({ drag: null });
    if (moved) setPc({ [what]: v });
  };
  return (
    <div className="edge" role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} title={`${label}. Drag it; press twice for the usual width.`} data-edge={what}
      aria-valuemin={Math.round(lo * (what === 'splitAt' ? 100 : 1))} aria-valuemax={Math.round(hi * (what === 'splitAt' ? 100 : 1))} aria-valuenow={Math.round(value * (what === 'splitAt' ? 100 : 1))}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        // The split is a share of the room the two halves have together.
        from.current = { x: e.clientX, v: value, width: what === 'splitAt' ? (e.currentTarget.closest<HTMLElement>('.halves')?.clientWidth ?? 1000) : 1 };
      }}
      onPointerMove={(e) => { if (from.current) useWide.setState({ drag: { [what]: at(e) } }); }}
      onPointerUp={done} onPointerCancel={done}
      onDoubleClick={() => setPc({ [what]: DEFAULT_PC[what] })}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (dir && !e.altKey && !e.ctrlKey) { e.preventDefault(); setPc({ [what]: held(value + dir * grow * unit) }); }
      }} />
  );
}

/** Up and Down step through the buttons of a list that match; Home and End go to its ends. */
export function stepList(e: React.KeyboardEvent<HTMLElement>, selector: string): void {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  if ((e.target as HTMLElement).closest('input, textarea, select')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
  const k = all.indexOf(document.activeElement as HTMLElement);
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : k + (e.key === 'ArrowDown' ? 1 : -1);
  if (!all[to]) return;
  e.preventDefault();
  all[to].focus();
}
