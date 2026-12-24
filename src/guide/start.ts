// Starting a guide's practice script, and ending it. The script is the writer's own: kept or thrown away as they say.
import { makeBlock, now, uid } from '../model/ast';
import type { FormatId } from '../model/formats';
import { putSketch } from '../store/db';
import { goToBlock, openMade, openScript, removeScript, setSettings, setView } from '../ui/actions';
import { app } from '../ui/state';
import { GUIDES } from './index';

export async function startTour(format: FormatId): Promise<void> {
  const g = GUIDES[format];
  if (!g) return;
  const back = app.getState().script?.id;
  const s = g.sample(), t = now();
  s.id = uid();
  s.title = `${s.title} (practice)`;
  s.createdAt = t;
  if (g.comic && s.comic) {
    // Its drawings become sketches of its own, kept like any other.
    const { artRows } = await import('./comicart');
    const { rows, comic } = artRows(s);
    s.comic = comic;
    await Promise.all(rows.map(putSketch));
    app.setState({ sketches: { ...app.getState().sketches, ...Object.fromEntries(rows.map((r) => [r.id, r])) } });
  }
  // The sample's own note is about something else; the practice ends on an empty line to go on from.
  s.blocks = [...s.blocks.filter((b) => b.type !== 'note'), makeBlock('action', '')];
  // A game's last lines are its barks: there the line to go on from is the end of the second scene.
  if (g.game) { const third = s.blocks.filter((b) => b.type === 'scene')[2], last = s.blocks.pop()!; s.blocks.splice(s.blocks.indexOf(third), 0, last); }
  app.setState({ sheet: null, drawer: false });
  await openMade(s);
  if (app.getState().settings.view !== 'write') setView('write');
  app.setState({ coach: { format, step: 0, practice: s.id, ...(back ? { back } : {}) } });
}
/** To step n. Leaving the first one puts the caret on the empty line at the end. */
export function goStep(n: number): void {
  const c = app.getState().coach;
  if (!c || c.step === null) return;
  const steps = GUIDES[c.format]!.steps, to = Math.max(0, Math.min(n, steps.length - 1));
  if (to === steps.length - 1 && c.step === to - 1) {
    const { tourDone } = app.getState().settings;
    if (!tourDone.includes(c.format)) setSettings({ tourDone: [...tourDone, c.format] });
  }
  app.setState({ coach: { ...c, step: to } });
  if (c.step === 0 && to === 1) {
    if (app.getState().settings.view !== 'write') setView('write');
    const b = app.getState().blocks;
    if (b.length) requestAnimationFrame(() => goToBlock((b.findLast((x) => !x.text && x.type === 'action') ?? b[b.length - 1]).id));
  }
}
export async function endTour(keep: boolean): Promise<void> {
  const c = app.getState().coach;
  app.setState({ coach: null });
  if (!c?.practice || keep) return;
  // Back to the script it was started from first, so the bin takes only the practice.
  const back = c.back && app.getState().list.some((m) => m.id === c.back) ? c.back : null;
  if (back) await openScript(back);
  await removeScript(c.practice);
}
