// Everything a button of the page planner can do. The script stays the truth: a panel is a Panel
// line, so adding, joining or moving one changes the lines, and its place and drawing go with it in
// the same step of undo.
import { editBlock, makeBlock, now, uid } from '../model/ast';
import type { Block } from '../model/ast';
import { comicPages, pageName, panelIds } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { STEP_NAMES, joinDrawings, joinLeaf, planPage, pageWay, rebase, setPage, setPanel, splitLeaf, stepOf, turnBook, turnPage, usersOf, wayOf, workedOn } from '../model/planner';
import type { Cell, ComicPlan, Drawing, Gutter, Plan, Rect, Spot, Step, Way } from '../model/planner';
import { markSpread } from '../model/formats';
import { platform } from '../platform';
import { simplify } from '../spen/ink';
import type { Sketch, Stroke } from '../spen/ink';
import { apply, editor, hooks, renameUnit, setPlan, toast, whenFree } from '../ui/actions';
import { app } from '../ui/state';
import { dropArt, getSketch } from '../store/db';
import { breathe, keepArt } from './art';
import { WAYS } from './say';
import { planner } from './store';

export const planOf = (): ComicPlan | undefined => app.getState().script?.comic;
export const pagesNow = (): ComicPage[] => comicPages(editor.getBlocks());
export const pageOfPanel = (id: string, pages = pagesNow()): ComicPage | undefined => pages.find((p) => p.id === id || p.panels.some((x) => x.id === id));
export const laidOut = (p: ComicPage, plan = planOf()): Plan => planPage(panelIds(p), plan, p.id, p.spread);
const drawingOf = (id: string | undefined): Drawing | undefined => (id ? app.getState().sketches[id] : undefined);

/** Takes the caret to a page or a panel, so the script, the lists and the planner always speak of the same one. */
export function goTo(id: string): void {
  const i = editor.peek().findIndex((b) => b.id === id);
  if (i >= 0) editor.place(i);
}
/** Where a page's lines, or a panel's, begin and end. */
function span(blocks: readonly Block[], id: string): { from: number; to: number } | null {
  const from = blocks.findIndex((b) => b.id === id);
  if (from < 0) return null;
  const stops = blocks[from].type === 'shot' ? ['shot', 'scene', 'section'] : ['scene', 'section'];
  let to = from + 1;
  while (to < blocks.length && !stops.includes(blocks[to].type)) to++;
  return { from, to };
}

// ---------- the shape of a page ----------
export function setCells(p: ComicPage, cells: Cell | undefined, join?: string): void {
  setPlan(setPage(planOf(), p.id, { cells, ids: cells ? laidOut(p).inCells : [] }, now()), { join });
}
export const setGutter = (p: ComicPage, gutter: Gutter | undefined): void => setPlan(setPage(planOf(), p.id, { gutter }, now()));
export function setSpread(p: ComicPage, on: boolean): void {
  const b = editor.getBlocks().find((x) => x.id === p.id);
  if (b) renameUnit(p.id, markSpread(b.text, on));
}

/** A new panel after this one (or last on the page). `d` divides the room of the one it follows; without it the page is shared out again. */
export function addPanel(p: ComicPage, after: string | null, d?: 'row' | 'col'): string {
  const blocks = editor.getBlocks(), at = span(blocks, after ?? p.id)!, head = makeBlock('shot', '');
  // After the page heading itself: behind what is already on the page.
  const next = [...blocks.slice(0, at.to), head, makeBlock('action', ''), ...blocks.slice(at.to)];
  const L = laidOut(p), k = after ? L.inCells.indexOf(after) : -1;
  if (d && k >= 0) setPlan(setPage(planOf(), p.id, { cells: splitLeaf(L.cells, k, d), ids: [...L.inCells.slice(0, k + 1), head.id, ...L.inCells.slice(k + 1)] }, now()), { blocks: next });
  else apply(next);
  goTo(head.id);
  // On a PC what is typed next is what the new panel shows.
  if (hooks.wideRef) planner.setState({ ask: head.id });
  platform().buzz('tick');
  return head.id;
}
/** The one line a panel's description stands in, to write in beside the page; null when it is in several, which are changed in the script. */
export function describedIn(blocks: readonly Block[], id: string): Block | null {
  const at = span(blocks, id);
  if (!at) return null;
  const said = [blocks[at.from], ...blocks.slice(at.from + 1, at.to).filter((b) => b.type === 'action')], full = said.filter((b) => b.text.trim());
  return full.length > 1 ? null : full[0] ?? said[1] ?? said[0];
}
/** Writes a panel's description: in the line it stands in, or in a new one under a heading that has none. */
export function describe(id: string, text: string): void {
  const blocks = editor.getBlocks(), b = describedIn(blocks, id), words = text.replace(/\s*\n\s*/g, ' ').trim();
  if (!b || b.text === words) return;
  const i = blocks.indexOf(b);
  apply(b.type === 'shot' && !b.text.trim() ? [...blocks.slice(0, i + 1), makeBlock('action', words), ...blocks.slice(i + 1)] : blocks.map((x) => (x === b ? editBlock(x, { text: words }) : x)));
}
/** This many empty panels on a page that has none. */
export function startWith(p: ComicPage, n: number): void {
  const blocks = editor.getBlocks(), at = span(blocks, p.id)!, heads = Array.from({ length: n }, () => makeBlock('shot', ''));
  // Lines already on the page (a first empty description) stay above; an empty one is used up.
  const tail = blocks.slice(at.from + 1, at.to), kept = tail.filter((b) => b.text.trim() || b.type !== 'action');
  apply([...blocks.slice(0, at.from + 1), ...kept, ...heads.flatMap((h) => [h, makeBlock('action', '')]), ...blocks.slice(at.to)]);
  goTo(heads[0].id);
}
/** Makes one panel of this and the next: every line is kept, and both drawings go into the one that is left. */
export function joinNext(p: ComicPage, id: string): void {
  const ids = panelIds(p), k = ids.indexOf(id), other = ids[k + 1];
  if (!other) return;
  const blocks = editor.getBlocks(), plan = planOf(), L = laidOut(p), i = L.inCells.indexOf(id), j = L.inCells.indexOf(other);
  const next = blocks.flatMap((b) => (b.id !== other ? [b] : b.text.trim() ? [editBlock(b, { type: 'action' })] : []));
  let to = plan;
  if (plan?.pages[p.id]?.cells && i >= 0 && j === i + 1) to = setPage(to, p.id, { cells: joinLeaf(L.cells, i), ids: L.inCells.filter((x) => x !== other) }, now());
  const a = plan?.panels[id], b = plan?.panels[other], ink: Record<string, Drawing> = {};
  const rect = (x: string) => L.panels.find((q) => q.id === x)!.r;
  if (a?.sketchId || b?.sketchId || a?.says || b?.says) {
    const into = planPage(ids.filter((x) => x !== other), to, p.id, p.spread).panels.find((q) => q.id === id)!.r, ra = rect(id), rb = rect(other);
    const spots = Object.fromEntries([[a?.says, ra], [b?.says, rb]].flatMap(([says, r]) => Object.entries((says as Record<string, Spot> | undefined) ?? {}).map(([k2, s]) => {
      const R = r as Rect, x = (v: number) => (R.x + v * R.w - into.x) / into.w, y = (v: number) => (R.y + v * R.h - into.y) / into.h;
      return [k2, { x: x(s.x), y: y(s.y), ...(s.tx !== undefined && s.ty !== undefined ? { tx: x(s.tx), ty: y(s.ty) } : {}) }];
    })));
    let sketchId = a?.sketchId;
    if (b?.sketchId) { sketchId = uid(); ink[sketchId] = joinDrawings(drawingOf(a?.sketchId), ra, drawingOf(b.sketchId), rb, into); }
    to = setPanel(setPanel(to, id, { sketchId, says: spots }, now()), other, { sketchId: undefined, bleed: undefined, inset: undefined, says: undefined }, now());
  }
  if (to !== plan) setPlan(to, { blocks: next, ink }); else apply(next);
  goTo(id);
  toast('One panel now, with the words and the drawings of both. Undo parts them again.');
}
/** Takes a panel out with its lines. Undo brings back both, and the drawing. */
export function dropPanel(p: ComicPage, id: string): void {
  const blocks = editor.getBlocks(), at = span(blocks, id), ids = panelIds(p), k = ids.indexOf(id);
  if (!at) return;
  apply([...blocks.slice(0, at.from), ...blocks.slice(at.to)]);
  goTo(ids[k + 1] ?? ids[k - 1] ?? p.id);
  toast('Panel removed, with its lines. Undo brings it back.');
}
/** Swaps a panel with the one before or after it: its words, its drawing and its balloons move into the other's place. */
export function movePanel(p: ComicPage, id: string, dir: -1 | 1): void {
  const ids = panelIds(p), k = ids.indexOf(id), other = ids[k + dir];
  if (!other) return;
  const blocks = editor.getBlocks(), a = span(blocks, dir < 0 ? other : id)!, b = span(blocks, dir < 0 ? id : other)!;
  apply([...blocks.slice(0, a.from), ...blocks.slice(b.from, b.to), ...blocks.slice(a.from, a.to), ...blocks.slice(b.to)]);
  goTo(id);
  platform().buzz('tick');
}

// ---------- the whole book ----------
const refOf = (p: ComicPage) => ({ id: p.id, ids: panelIds(p) });
export const bookWay = (): Way => wayOf(planOf());
/** The pages that were shaped or drawn on and that another direction would change. */
export const wouldTurn = (to: Way): ComicPage[] => { const plan = planOf(); return pagesNow().filter((p) => { const from = pageWay(plan, p.id); return from !== to && from !== 'down' && workedOn(plan, refOf(p)); }); };
/** Reads the book another way: one step of undo. `all`: the pages worked on by hand follow too. */
export function setWay(to: Way, all: boolean): void {
  if (to === bookWay() && !all) return;
  setPlan(turnBook(planOf(), pagesNow().map(refOf), to, all, now()));
  toast(`${to === 'down' ? 'The book is one long scroll now.' : `The book reads from ${WAYS[to].short.toLowerCase()} now.`} Undo puts it back.`);
  platform().buzz('confirm');
}
export function followBook(p: ComicPage): void {
  setPlan(turnPage(planOf(), refOf(p), now()));
  toast(`${pageName(p)} is laid out like the rest of the book now. Undo puts it back.`);
}
/** Marks how far these pages have come, all in one step of undo. */
export function setSteps(ids: readonly string[], step: Step): void {
  let plan = planOf();
  const at = now(), change = ids.filter((id) => stepOf(plan, id) !== step);
  if (!change.length) return;
  for (const id of change) plan = setPage(plan, id, { step: step === 'script' ? undefined : step }, at);
  setPlan(plan);
  platform().buzz('tick');
  if (change.length > 1) toast(`${change.length} pages are marked: ${STEP_NAMES[step].toLowerCase()}.`);
}

/** Puts pictures of drawn pages on this page and, when there are several, on the ones after it in the order of their names. One step of undo. */
export async function addArt(p: ComicPage, files: readonly File[], tell: (n: number, of: number) => void, stopped: () => boolean): Promise<void> {
  const script = app.getState().script?.id, pages = pagesNow().filter((x) => !x.omitted || x.id === p.id), from = pages.findIndex((x) => x.id === p.id);
  if (!script || from < 0 || !files.length) return;
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), of = Math.min(list.length, pages.length - from), got: { id: string; art: Awaited<ReturnType<typeof keepArt>> }[] = [];
  let bad = 0;
  for (let k = 0; k < of && !stopped(); k++) {
    tell(k + 1, of);
    await breathe();
    try { got.push({ id: pages[from + k].id, art: await keepArt(script, list[k]) }); } catch { bad++; }
  }
  // A sync may have begun while the pictures were read: what is changed during one is not kept.
  await whenFree();
  if (app.getState().script?.id !== script) { await dropArt(got.map((x) => x.art.id)); return; }
  // Or it took a page away.
  const here = new Set(pagesNow().map((x) => x.id)), left = got.filter((x) => !here.has(x.id));
  if (left.length) { got.splice(0, got.length, ...got.filter((x) => here.has(x.id))); await dropArt(left.map((x) => x.art.id)); }
  if (got.length) {
    let plan = planOf();
    const at = now(), was = got.map((x) => plan?.pages[x.id]?.art?.id).filter((x): x is string => !!x);
    for (const x of got) plan = setPage(plan, x.id, { art: x.art }, at);
    setPlan(plan);
    // The new ones too: undone, nothing names them any more.
    await dropArt([...was, ...got.map((x) => x.art.id)]);
    planner.setState({ art: true });
    platform().buzz('confirm');
  }
  const more = list.length - of + left.length;
  toast([got.length === 1 && of === 1 ? `The picture is on ${pageName(p).toLowerCase()}.` : `${got.length} ${got.length === 1 ? 'picture' : 'pictures'} added${stopped() ? ', then stopped' : ''}, one to a page.`, bad ? `${bad} could not be read.` : '', more > 0 ? `${more} had no page to go on.` : ''].filter(Boolean).join(' '));
}
export function takeArt(p: ComicPage): void {
  const old = planOf()?.pages[p.id]?.art;
  if (!old) return;
  setPlan(setPage(planOf(), p.id, { art: undefined }, now()));
  void dropArt([old.id]);
  toast('The picture is off this page. Undo brings it back.');
}

// ---------- one panel ----------
export const setBleed = (id: string, on: boolean): void => setPlan(setPanel(planOf(), id, { bleed: on || undefined }, now()));
/** A panel over the others, or back in its row. */
export function setInset(p: ComicPage, id: string, on: boolean): void {
  if (!on) { setPlan(setPanel(planOf(), id, { inset: undefined }, now())); return; }
  // It starts where it stands now, a little smaller, so it is not lost from sight.
  const L = laidOut(p), r = L.panels.find((x) => x.id === id)!.r, w = Math.min(0.42, (r.w / L.w) * 0.7), h = Math.min(0.3, (r.h / L.h) * 0.7);
  placeInset(id, { x: Math.min(1 - w, (r.x + r.w / 2) / L.w - w / 2), y: Math.min(1 - h, (r.y + r.h / 2) / L.h - h / 2), w, h });
}
const near4 = (v: number) => Math.round(v * 10000) / 10000;
export function placeInset(id: string, r: Rect, join?: string): void {
  const w = Math.min(1, Math.max(0.1, r.w)), h = Math.min(1, Math.max(0.06, r.h));
  setPlan(setPanel(planOf(), id, { inset: { x: near4(Math.min(1 - w, Math.max(0, r.x))), y: near4(Math.min(1 - h, Math.max(0, r.y))), w: near4(w), h: near4(h) } }, now()), { join });
}
export function setSpot(panel: string, line: string, spot: Spot | null, join?: string): void {
  const says = { ...planOf()?.panels[panel]?.says };
  if (spot) says[line] = { x: near4(spot.x), y: near4(spot.y), ...(spot.tx !== undefined && spot.ty !== undefined ? { tx: near4(spot.tx), ty: near4(spot.ty) } : {}) }; else delete says[line];
  setPlan(setPanel(planOf(), panel, { says }, now()), { join });
}
export function resetSpots(panel: string): void { setPlan(setPanel(planOf(), panel, { says: undefined }, now())); planner.setState({ spot: null }); }

// ---------- drawings ----------
/** The panel's drawing in the measure of its place, ready to be drawn on. */
export function drawingFor(id: string, r: { w: number; h: number }): Drawing {
  const d = drawingOf(planOf()?.panels[id]?.sketchId);
  return d ? rebase(d, r) : { w: r.w, h: r.h, strokes: [] };
}
/** Keeps what was drawn, as one step. A drawing shared with a copy (a take, a duplicated page) is copied first. */
export function saveDrawing(id: string, d: Drawing): void {
  const plan = planOf(), old = plan?.panels[id]?.sketchId;
  // Its drawing is not in memory, so what was drawn now was drawn on an empty panel: it goes on top of the one that is stored, never in its place.
  if (old && !drawingOf(old)) { if (d.strokes.length) void drawOn(id, old, d); return; }
  if (!d.strokes.length) { if (old) setPlan(setPanel(plan, id, { sketchId: undefined }, now())); return; }
  const sketchId = old && usersOf(plan, old) < 2 ? old : uid();
  setPlan(setPanel(plan, id, { sketchId }, now()), { ink: { [sketchId]: d } });
}
let drawing: Promise<void> = Promise.resolve();
/** One after another: the first brings the stored drawing into memory, the next ones find it there. */
function drawOn(id: string, old: string, d: Drawing): Promise<void> {
  const script = app.getState().script?.id;
  drawing = drawing.then(async () => {
    const row = drawingOf(old) ?? await getSketch(old).catch((e) => { console.error(e); return undefined; });
    if (app.getState().script?.id !== script) return;
    if (row && !drawingOf(old)) app.setState({ sketches: { ...app.getState().sketches, [old]: row as Sketch } });
    const plan = planOf(), now_ = plan?.panels[id]?.sketchId, under = drawingOf(now_);
    const sketchId = under && now_ && usersOf(plan, now_) < 2 ? now_ : uid(), below = under ? rebase(under, d).strokes : [], had = new Set(below.map((x) => JSON.stringify(x)));
    // Nothing stored under that name, or it could not be read: this one gets a name of its own.
    setPlan(setPanel(plan, id, { sketchId }, now()), { ink: { [sketchId]: { w: d.w, h: d.h, strokes: [...below, ...d.strokes.filter((x) => !had.has(JSON.stringify(x)))] } } });
  }).catch((e) => console.error(e));
  return drawing;
}
export const finish = (s: Stroke): Stroke => ({ ...s, pts: simplify(s.pts) });
export function clearDrawing(id: string): void { setPlan(setPanel(planOf(), id, { sketchId: undefined }, now())); toast('The drawing is off this panel. Undo brings it back.'); }

/** Drawings whose panel is no longer in the script (and not in a take either): never thrown away without asking. */
export function strays(plan: ComicPlan | undefined, blocks: readonly Block[], takes: readonly { blocks: readonly Block[] }[]): string[] {
  const live = new Set([...blocks, ...takes.flatMap((t) => t.blocks)].filter((b) => b.type === 'shot').map((b) => b.id));
  return Object.keys(plan?.panels ?? {}).filter((id) => plan!.panels[id].sketchId && !live.has(id));
}
/** Gives a stray drawing to this panel. What was drawn there takes its place among the strays. */
export function adopt(stray: string, id: string): void {
  const plan = planOf(), a = plan?.panels[stray]?.sketchId, b = plan?.panels[id]?.sketchId;
  if (a) setPlan(setPanel(setPanel(plan, id, { sketchId: a }, now()), stray, { sketchId: b }, now()));
}
export function dropStray(stray: string): void { setPlan(setPanel(planOf(), stray, { sketchId: undefined, says: undefined, bleed: undefined, inset: undefined }, now())); }
/** For tests of the store and for the ready-made strip: the cells the page has now. */
export const cellsNow = (p: ComicPage): Cell => laidOut(p).cells;
