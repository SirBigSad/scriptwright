// A comic page with everything on it worked out: where its panels are and how its words are lettered.
// One answer for the screen, the reader and the PDF. Pure.
import { panelIds } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { planPage } from '../model/planner';
import type { ComicPlan, Plan, Rect } from '../model/planner';
import { letterPanel } from './lettering';
import type { Lettered } from './lettering';

/** The largest part of a panel that no small panel lies over, or nothing when it is all free (or hardly any is). */
function clearOf(id: string, plan: Plan): Rect | undefined {
  const me = plan.panels.find((p) => p.id === id)!;
  if (me.inset) return undefined;
  let r: Rect = { x: 0, y: 0, w: me.r.w, h: me.r.h };
  for (const o of plan.panels) {
    if (!o.inset) continue;
    const x0 = o.r.x - me.r.x - 10, y0 = o.r.y - me.r.y - 10, x1 = x0 + o.r.w + 20, y1 = y0 + o.r.h + 20, right = r.x + r.w, foot = r.y + r.h;
    if (x1 <= r.x || x0 >= right || y1 <= r.y || y0 >= foot) continue;
    const parts = [{ ...r, h: y0 - r.y }, { ...r, y: y1, h: foot - y1 }, { ...r, w: x0 - r.x }, { ...r, x: x1, w: right - x1 }];
    r = parts.reduce((a, b) => (Math.max(0, b.w) * Math.max(0, b.h) > Math.max(0, a.w) * Math.max(0, a.h) ? b : a));
  }
  return r.w === me.r.w && r.h === me.r.h ? undefined : r.w < 120 || r.h < 90 ? undefined : r;
}

export interface Laid { page: ComicPage; plan: Plan; said: Map<string, Lettered> }
/** The page with its places and its lettering worked out. */
export function layOut(page: ComicPage, plan: Plan, comic: ComicPlan | undefined): Laid {
  return { page, plan, said: new Map(page.panels.filter((x) => x.id).map((x) => [x.id!, letterPanel(x.said, plan.panels.find((p) => p.id === x.id)!.r, comic?.panels[x.id!]?.says, plan.way === 'rtl', clearOf(x.id!, plan))])) };
}
export const laidPage = (page: ComicPage, comic: ComicPlan | undefined): Laid => layOut(page, planPage(panelIds(page), comic, page.id, page.spread), comic);
