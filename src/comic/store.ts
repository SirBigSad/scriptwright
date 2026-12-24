// What the page planner has open right now. Nothing here is kept: the layouts and drawings are on
// the script (src/model/planner.ts), and which page is open follows the caret.
import { create } from 'zustand';
import type { Step } from '../model/planner';
import { INK_SIZES } from '../spen/ink';
import { hooks } from '../ui/actions';
import { app } from '../ui/state';

export interface PlannerState {
  /** The whole book as small pages, or one page (or two facing ones) to work on. */
  mode: 'book' | 'page';
  draw: boolean;
  /** While drawing: only the panel, or the whole page. */
  near: boolean;
  /** The words over the art, and the numbers of panels and balloons. */
  words: boolean; numbers: boolean;
  /** Facing pages beside each other, where there is room. */
  facing: boolean;
  /** The picture of the drawn page where there is one, or always the rough. */
  art: boolean;
  /** The book shows only the pages that have come this far, or only the full ones. */
  only: Step | 'full' | null;
  /** Pages being chosen in the book, to mark together. */
  marking: readonly string[] | null;
  zoom: number;
  /** The balloon that was picked, by its speaker line. */
  spot: string | null;
  /** The strip of ready-made layouts is open. */
  shapes: boolean;
  /** The panel whose menu is open (the phone's; the PC has the right button). */
  menu: string | null;
  /** A panel just made, whose description wants the keyboard (a PC). */
  ask: string | null;
  color: string; size: number; rubber: boolean;
}
export const usePlanner = create<PlannerState>(() => ({ mode: 'page', draw: false, near: true, words: true, numbers: true, facing: true, art: true, only: null, marking: null, zoom: 100, spot: null, shapes: false, menu: null, ask: null, color: 'ink', size: INK_SIZES[1].value, rubber: false }));
export const planner = usePlanner;
/** Closes the topmost thing that is open in the planner. Answers whether there was one. */
export function stepBack(): boolean {
  const s = planner.getState();
  if (s.menu) { planner.setState({ menu: null }); return true; }
  if (s.marking) { planner.setState({ marking: null }); return true; }
  if (s.draw) { planner.setState({ draw: false }); return true; }
  if (s.shapes) { planner.setState({ shapes: false }); return true; }
  if (s.spot) { planner.setState({ spot: null }); return true; }
  if (s.only) { planner.setState({ only: null }); return true; }
  return false;
}
hooks.plannerBack = stepBack;
// Another script starts on one of its pages, with nothing of the last one still open.
app.subscribe((s, was) => { if (s.script?.id !== was.script?.id) planner.setState({ mode: 'page', draw: false, spot: null, shapes: false, menu: null, only: null, marking: null, ask: null }); });
