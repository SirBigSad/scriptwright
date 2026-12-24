// The planner's menus: the right button on a PC, "More" on a phone. The same list for both, and
// only what can be done now.
import type { ComicPage } from '../model/comic';
import { pageName, panelIds } from '../model/comic';
import { STEPS, STEP_NAMES, atMargin, pageWay, stepOf, wayOf } from '../model/planner';
import type { Gutter } from '../model/planner';
import type { MenuItem } from '../wide/menus';
import { addSceneAfter, goToBlock, openSheet } from '../ui/actions';
import { addPanel, clearDrawing, dropPanel, goTo, joinNext, laidOut, movePanel, planOf, resetSpots, setBleed, setCells, setGutter, setInset, setSpread, setSteps, followBook, takeArt } from './acts';
import { planner } from './store';

const item = (label: string, run: () => void, more: { danger?: boolean; on?: boolean; keys?: string } = {}): MenuItem => ({ kind: 'item', label, run, ...more });
const LINE: MenuItem = { kind: 'line' };
const tidy = (items: (MenuItem | false | null | undefined)[]): MenuItem[] => {
  const real = items.filter((x): x is MenuItem => !!x);
  return real.filter((x, i) => x.kind !== 'line' || (i > 0 && i < real.length - 1 && real[i - 1].kind !== 'line'));
};
export function plannerMenu(p: ComicPage, panel: string | null): { title: string; items: MenuItem[] } {
  const plan = planOf(), L = laidOut(p), ids = panelIds(p), k = panel ? ids.indexOf(panel) : -1, mine = panel ? plan?.panels[panel] : undefined, inset = L.panels.find((x) => x.id === panel)?.inset;
  const page: (MenuItem | false)[] = [
    !!plan?.pages[p.id]?.cells && item('Back to the usual layout', () => setCells(p, undefined)),
    ids.length > 1 && { kind: 'choices', label: 'Space between panels', options: ([['', 'Usual'], ['none', 'None'], ['thin', 'Thin'], ['wide', 'Wide']] as const).map(([id, label]) => ({ id: id || 'usual', label, on: (plan?.pages[p.id]?.gutter ?? '') === id, run: () => setGutter(p, (id || undefined) as Gutter | undefined) })) },
  ];
  const step: (MenuItem | false)[] = [
    { kind: 'choices', label: 'How far this page is', options: STEPS.map((s) => ({ id: s, label: STEP_NAMES[s], on: stepOf(plan, p.id) === s, run: () => setSteps([p.id], s) })) },
    pageWay(plan, p.id) !== wayOf(plan) && item('Lay it out in the book’s direction', () => followBook(p)),
    !!plan?.pages[p.id]?.art && item('Take the picture off', () => takeArt(p), { danger: true }),
  ];
  if (panel && k >= 0) return { title: `${pageName(p)}, panel ${k + 1}`, items: tidy([
    item('Draw in it', () => { goTo(panel); planner.setState({ draw: true, spot: null }); }, { keys: 'D' }), item('Write it in the script', () => goToBlock(panel), { keys: 'W' }), LINE,
    item('New panel after it', () => addPanel(p, panel), { keys: 'N' }), !inset && item('Split it side by side', () => addPanel(p, panel, 'row')), !inset && item('Split it top and bottom', () => addPanel(p, panel, 'col')),
    k < ids.length - 1 && item(`Join it with panel ${k + 2}`, () => joinNext(p, panel)), k > 0 && item('Swap with the panel before', () => movePanel(p, panel, -1)), k < ids.length - 1 && item('Swap with the panel after', () => movePanel(p, panel, 1)), LINE,
    (mine?.bleed || atMargin(L, panel)) && item('Art runs to the edge of the paper', () => setBleed(panel, !mine?.bleed), { on: !!mine?.bleed }),
    k > 0 && item(inset ? 'Put it back among the others' : 'Small panel over the others', () => setInset(p, panel, !inset), { on: inset }),
    !!mine?.says && item('Balloons back where they were', () => resetSpots(panel)), LINE, ...page, LINE,
    !!mine?.sketchId && item('Take the drawing off', () => clearDrawing(panel), { danger: true }), item('Remove the panel', () => dropPanel(p, panel), { danger: true }),
  ]) };
  return { title: pageName(p), items: tidy([
    item('New panel', () => addPanel(p, null), { keys: 'N' }), item('Write this page', () => goToBlock(p.id)), item('Open the page card', () => openSheet('scene', p.id)), LINE,
    item('Read the book from here', () => openSheet('reader', p.id), { keys: 'R' }), LINE, ...step, LINE,
    ...page, item('Picture over two pages', () => setSpread(p, !p.spread), { on: p.spread }), LINE, item('New page after it', () => goTo(addSceneAfter(p.id))),
  ]) };
}
