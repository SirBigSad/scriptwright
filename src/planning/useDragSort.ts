// Dragging cards into a new order, by finger, pen or mouse. A card is picked up by its grip
// ([data-grip] inside [data-card-id]); while it moves, the card under the pointer shows where it
// would land; letting go calls onMove(id, beforeId), with null for "at the end". With `whole` (the
// PC workspace), a mouse picks a card up anywhere, once it has moved a few pixels: a plain press
// still presses what is under it.
import { useCallback, useRef, useState } from 'react';

export interface DragState { id: string; over: string | null; after: boolean }

export function useDragSort(order: readonly string[], onMove: (id: string, beforeId: string | null) => void, whole = false) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const live = useRef<DragState | null>(null);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const grip = (e.target as HTMLElement).closest('[data-grip]');
    const loose = !grip && whole && e.pointerType === 'mouse' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !(e.target as HTMLElement).closest('input, textarea, select');
    const card = (loose ? (e.target as HTMLElement) : grip)?.closest<HTMLElement>('[data-card-id]');
    if (!card || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const host = e.currentTarget as HTMLElement;
    const id = card.dataset.cardId!, x0 = e.clientX, y0 = e.clientY;
    const start = () => {
      host.setPointerCapture(e.pointerId);
      live.current = { id, over: null, after: false };
      setDrag(live.current);
    };
    if (!loose) { e.preventDefault(); start(); }

    const move = (ev: PointerEvent) => {
      if (!live.current) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        window.getSelection()?.removeAllRanges();
        start();
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-card-id]');
      if (!el || !host.contains(el)) return;
      const r = el.getBoundingClientRect();
      // In a grid the cards flow left to right; in a list, top to bottom.
      const wide = r.width < host.clientWidth * 0.75;
      const after = wide ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
      const over = el.dataset.cardId!;
      const cur = live.current!;
      if (cur.over !== over || cur.after !== after) { live.current = { id, over, after }; setDrag(live.current); }
      // Near the top or bottom edge of the scrolling area: keep going.
      const sc = host.closest<HTMLElement>('.scroll');
      if (sc) { const b = sc.getBoundingClientRect(); if (ev.clientY > b.bottom - 60) sc.scrollBy(0, 14); else if (ev.clientY < b.top + 60) sc.scrollBy(0, -14); }
    };
    const end = (ev: PointerEvent) => {
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', end);
      host.removeEventListener('pointercancel', end);
      const cur = live.current;
      live.current = null;
      setDrag(null);
      if (!cur || ev.type === 'pointercancel' || !cur.over || cur.over === cur.id) return;
      const k = order.indexOf(cur.over);
      const before = cur.after ? order[k + 1] ?? null : cur.over;
      if (before !== cur.id) onMove(cur.id, before);
    };
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
  }, [order, onMove, whole]);

  const cls = (id: string) => (drag?.id === id ? ' dragging' : drag?.over === id && drag.id !== id ? (drag.after ? ' drop-after' : ' drop-before') : '');
  return { onPointerDown, cls, dragging: !!drag };
}
