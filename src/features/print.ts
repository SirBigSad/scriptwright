// What is printed in the margins of a script page when the writer asks for it: a header and a footer
// with simple fields, and CONTINUED where a scene runs over a page. It all sits outside the lines
// the page counting uses, so the pages never change. Pure.
import type { Block, PrintSet, Script } from '../model/ast';
import type { PageLayout } from '../pagination/paginate';

export const PRINT_FIELDS: { k: string; label: string }[] = [
  { k: 'title', label: 'Title' }, { k: 'date', label: 'Date' }, { k: 'page', label: 'Page' }, { k: 'draft', label: 'Draft' }, { k: 'revision', label: 'Revision' },
];
export interface FieldValues { title: string; date: string; page: string; draft: string; revision: string }

/** A header or footer with its fields filled in, on one line, cut to fit. A field with nothing to say leaves nothing. */
export function fillLine(tpl: string | undefined, v: FieldValues, max: number): string {
  if (!tpl?.trim()) return '';
  const vals = v as unknown as Record<string, string>;
  const out = tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k.toLowerCase() in vals ? vals[k.toLowerCase()] : all)).replace(/\s+/g, ' ').trim();
  return out.length > max ? out.slice(0, Math.max(0, max - 3)).trimEnd() + '...' : out;
}

/** The revision that is running, or the last one that left a mark in the script. */
export function revisionName(script: Pick<Script, 'revisions' | 'blocks'>): string {
  const sets = script.revisions.sets;
  if (script.revisions.active) return sets.find((s) => s.id === script.revisions.active)?.name ?? '';
  const used = new Set(script.blocks.map((b) => b.revisionSetId).filter(Boolean));
  return [...sets].reverse().find((s) => used.has(s.id))?.name ?? '';
}

/** For each page, in order: whether the scene at its top came over from the page before, and whether the scene at its foot goes on. */
export function continuedPages(layout: PageLayout, blocks: readonly Block[]): { top: boolean; bottom: boolean }[] {
  const owner = new Map<string, string>();
  let cur = '';
  for (const b of blocks) {
    // An act line ends the scene before it; an omitted scene is one line and never runs over.
    if (b.type === 'scene') cur = b.omitted ? '' : b.id;
    else if (b.type === 'section') cur = '';
    owner.set(b.id, cur);
  }
  const ends = layout.pages.map((p) => {
    const ids = p.rows.map((r) => r.blockId ?? r.l?.blockId ?? r.r?.blockId ?? null).filter((x): x is string => !!x);
    return { first: ids[0], last: ids[ids.length - 1] };
  });
  const out = layout.pages.map(() => ({ top: false, bottom: false }));
  for (let k = 1; k < ends.length; k++) {
    const a = ends[k - 1].last, b = ends[k].first;
    if (!a || !b) continue;
    const scene = owner.get(b);
    // The same scene on both sides of the break, and the new page does not open with its heading.
    if (scene && owner.get(a) === scene && b !== scene) { out[k - 1].bottom = true; out[k].top = true; }
  }
  return out;
}

export interface PageMargin { header: string; footer: string; top: boolean; bottom: boolean }
/** Letters that fit beside the page number (header) and across the page (footer). */
export const HEADER_ROOM = 52, FOOTER_ROOM = 60;

/** The title, the issue where there is one, and who wrote it: what an artist or a letterer needs on every loose sheet. */
export function comicHeader(script: Pick<Script, 'title' | 'titlePage'>): string {
  const tp = script.titlePage;
  return [tp.title || script.title, tp.issue, tp.author.split('\n').map((l) => l.trim()).filter(Boolean).join(', ')].map((x) => x?.replace(/[{}]/g, '').trim()).filter(Boolean).join(' - ');
}

/** What goes in the margins of every page, or null when nothing is switched on. */
export function pageMargins(script: Pick<Script, 'title' | 'titlePage' | 'revisions' | 'blocks'> & { print?: PrintSet }, layout: PageLayout, date: string): PageMargin[] | null {
  // A format with a header of its own (a comic script) has it until the writer sets another.
  const own = layout.profile.header && !script.print?.header?.trim() ? comicHeader(script) : '';
  const pr = script.print ?? {};
  if (!own && !pr.contd && !pr.header?.trim() && !pr.footer?.trim()) return null;
  // CONTINUED belongs to scripts written in scenes with INT. and EXT.
  const cont = pr.contd && layout.profile.intExt ? continuedPages(layout, script.blocks) : null;
  const base = { title: script.titlePage.title || script.title, date, draft: script.titlePage.draft.split('\n')[0].trim(), revision: revisionName(script) };
  return layout.pages.map((p, k) => {
    const v = { ...base, page: p.label };
    return { header: fillLine(own || pr.header, v, HEADER_ROOM), footer: fillLine(pr.footer, v, FOOTER_ROOM), top: !!cont?.[k].top, bottom: !!cont?.[k].bottom };
  });
}
