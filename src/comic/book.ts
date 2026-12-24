// The script as the planner sees it. A letter is painted on the writing page first; the planner
// beside it follows a moment later, so a long comic never makes typing wait.
import { create } from 'zustand';
import { useDeferredValue, useEffect, useMemo } from 'react';
import type { Block } from '../model/ast';
import { comicPages } from '../model/comic';
import type { ComicPage } from '../model/comic';
import { app, useApp } from '../ui/state';
import { loadSketches } from '../ui/tools';

/** The page and the panel a line belongs to. */
export function hereIn(blocks: readonly Block[], at: number): { page: string | null; panel: string | null } {
  let panel: string | null = null;
  for (let i = Math.min(at, blocks.length - 1); i >= 0; i--) {
    const b = blocks[i];
    if (b.type === 'shot' && !panel) panel = b.id;
    if (b.type === 'scene') return { page: b.id, panel };
    if (b.type === 'section' && i < at) return { page: null, panel: null };
  }
  return { page: null, panel: null };
}
// The same lines are the same pages: many small pictures may ask at once.
const read = new WeakMap<readonly Block[], ComicPage[]>();
function pagesOf(blocks: readonly Block[]): ComicPage[] {
  let got = read.get(blocks);
  if (!got) { got = comicPages(blocks); read.set(blocks, got); }
  return got;
}

// For the lists with a small picture beside every page. They follow when the typing pauses; a page
// whose lines are the same stays the same object (comicPages), so only pictures that changed are drawn.
const settled = create<{ pages: ReadonlyMap<string, ComicPage> }>(() => ({ pages: new Map() }));
let timer = 0;
function settle(): void {
  const { blocks, script } = app.getState();
  settled.setState({ pages: new Map(script?.format === 'comic' ? pagesOf(blocks).map((p) => [p.id, p]) : []) });
}
app.subscribe((s, was) => {
  if (s.blocks === was.blocks && s.script?.format === was.script?.format) return;
  window.clearTimeout(timer);
  if (s.script?.id !== was.script?.id) settle(); else timer = window.setTimeout(settle, 200);
});
settle();
export const useSettledPage = (id: string): ComicPage | undefined => settled((s) => s.pages.get(id));
export function useBook() {
  const now = useApp((s) => s.blocks), at = useApp((s) => s.caret.i), comic = useApp((s) => s.script?.comic), sketches = useApp((s) => s.sketches);
  const blocks = useDeferredValue(now), late = useDeferredValue(at);
  const pages = pagesOf(blocks);
  const here = useMemo(() => hereIn(blocks, blocks === now ? at : late), [blocks, now, at, late]);
  // Before the first page (a title, a chapter line): the page after it.
  const page = pages.find((p) => p.id === here.page) ?? nextPage(blocks, at, pages) ?? pages[0] ?? null;
  return { blocks, pages, comic, sketches, page, panel: page && page.id === here.page ? here.panel : null };
}
function nextPage(blocks: readonly Block[], at: number, pages: readonly ComicPage[]): ComicPage | undefined {
  for (let i = Math.max(0, at); i < blocks.length; i++) if (blocks[i].type === 'scene') return pages.find((p) => p.id === blocks[i].id);
  return undefined;
}
/** Brings the drawings of these pages into memory. */
export function useDrawings(pages: readonly (ComicPage | undefined)[], comic: ReturnType<typeof useBook>['comic']): void {
  const ids = pages.flatMap((p) => p?.panels.map((x) => (x.id ? comic?.panels[x.id]?.sketchId : undefined)) ?? []).filter((x): x is string => !!x).join(',');
  useEffect(() => { if (ids) void loadSketches(ids.split(',')); }, [ids]);
}
