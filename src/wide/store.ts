// What the PC workspace has open right now. Lasting choices (widths, zoom, which panels) are in
// `settings.pc`; this is the rest, forgotten when the app closes.
import { create } from 'zustand';
import { setSettings } from '../ui/actions';
import { app, useApp } from '../ui/state';
import { arrange } from './layout';
import type { Arranged, Pc } from './layout';
import type { MenuItem } from './menus';

export interface OpenMenu { x: number; y: number; title: string; items: MenuItem[]; foot?: string }
export interface WideState {
  winW: number;
  /** Focus mode: only the page. `peek` shows the bars again while the mouse is at the top. */
  focus: boolean; peek: boolean;
  palette: boolean;
  menu: OpenMenu | null;
  /** A file is being held over the window. */
  dropping: boolean;
  /** A width while its edge is being dragged; it goes into the settings when the mouse lets go. */
  drag: Partial<Pick<Pc, 'navW' | 'dockW' | 'splitAt'>> | null;
  /** How the page view stands: its real zoom (it may be fitted to the window) and pages across. */
  fit: { percent: number; cols: number };
}
export const useWide = create<WideState>(() => ({ winW: window.innerWidth, focus: false, peek: false, palette: false, menu: null, dropping: false, drag: null, fit: { percent: 100, cols: 1 } }));

export const setPc = (change: Partial<Pc>): void => setSettings({ pc: { ...app.getState().settings.pc, ...change } });
export const closeMenu = (): void => useWide.setState({ menu: null });

const place = (winW: number, pc: Pc, view: string, focus: boolean): Arranged => (focus ? { nav: 0, dock: 0, split: false }
  : arrange(winW, { ...pc, split: pc.split && view === 'write', last: pc.last === 'split' && view !== 'write' ? 'nav' : pc.last }));
/** Which panels are shown now, and how wide. */
export function arranged(): Arranged {
  const w = useWide.getState(), s = app.getState().settings;
  return place(w.winW, { ...s.pc, ...w.drag }, s.view, w.focus);
}
export function useArranged(): Arranged {
  const winW = useWide((s) => s.winW), focus = useWide((s) => s.focus), drag = useWide((s) => s.drag);
  const pc = useApp((s) => s.settings.pc), view = useApp((s) => s.settings.view);
  return place(winW, { ...pc, ...drag }, view, focus);
}
