// Whether this window gets the PC workspace, and fetching it. The workspace (src/wide/, its styles
// included) is a file of its own that a phone never loads. A phone on its side can be over 900 wide
// too, but it is not tall: it keeps the plain wide layout of style.css.
import { useSyncExternalStore } from 'react';

type WideUi = typeof import('./index');
const query = window.matchMedia('(min-width: 900px) and (min-device-height: 500px)');
let ui: WideUi | null = null;
const told = new Set<() => void>();

/** Fetches the workspace when the window calls for it. The app works without it, so a failure only leaves the plain layout. */
export async function loadWide(): Promise<void> {
  if (!query.matches || ui) return;
  try { ui = await import('./index'); } catch (e) { console.error(e); return; }
  for (const f of told) f();
}
query.addEventListener('change', () => { for (const f of told) f(); void loadWide(); });

export const wideNow = (): WideUi | null => (query.matches ? ui : null);
export function useWideUi(): WideUi | null {
  return useSyncExternalStore((f) => { told.add(f); return () => told.delete(f); }, wideNow);
}

const plain = window.matchMedia('(min-width: 900px)');
/** Whether the plain layout has room for its list at the side (style.css). Under that it is not drawn at all: a hidden list costs time at every letter. */
export function useSideRoom(): boolean {
  return useSyncExternalStore((f) => { plain.addEventListener('change', f); return () => plain.removeEventListener('change', f); }, () => plain.matches);
}
