// The left sidebar's list: acts, scenes, and in a graphic novel the panels under each page, in a game script the choices of each scene. Pure.
import type { Block } from '../model/ast';
import { chapters } from '../model/book';
import { autoHeads } from '../model/formats';
import type { Profile } from '../model/formats';
import type { SceneRow } from '../model/rules';
import { eighths } from '../pagination/paginate';
import type { PageLayout } from '../pagination/paginate';
import { units } from '../planning/structure';

export interface PanelRow { id: string; i: number; n: string; text: string }
export type NavRow =
  | { kind: 'act'; id: string; i: number; title: string }
  | { kind: 'scene'; id: string; i: number; n: string; head: string; who: string[]; syn: string; page: string; length: string; /** In a book: how many words it has. */ words?: number; omitted: boolean; panels: PanelRow[] };

export function navRows(blocks: readonly Block[], scenes: readonly SceneRow[], layout: PageLayout | null, P: Profile): NavRow[] {
  const by = new Map(scenes.map((s) => [s.id, s]));
  const heads = P.auto.shot ? autoHeads(blocks, P) : new Map<string, string>();
  const out: NavRow[] = [], words = P.prose ? new Map(chapters(blocks).map((c) => [c.id, c.words])) : null;
  for (const u of units(blocks)) {
    if (u.kind === 'pre') continue;
    if (u.kind === 'section') { out.push({ kind: 'act', id: u.id, i: u.from, title: blocks[u.from].text.trim() || P.el.section.name }); continue; }
    const s = by.get(u.id);
    if (!s) continue;
    const panels: PanelRow[] = [];
    if (P.auto.shot) for (let i = u.from; i < u.to; i++) {
      const b = blocks[i];
      if (b.type !== 'shot') continue;
      // A panel is known by what it shows: what is typed on its own line, or else the description under it.
      let text = b.text.trim();
      for (let k = i + 1; !text && P.id === 'comic' && k < u.to && blocks[k].type !== 'shot'; k++) if (blocks[k].type === 'action') text = blocks[k].text.trim();
      panels.push({ id: b.id, i, n: /\d+$/.exec(heads.get(b.id) ?? '')?.[0] ?? String(panels.length + 1), text });
    }
    if (words) { const n = words.get(s.id) ?? 0; out.push({ kind: 'scene', id: s.id, i: s.i, n: s.n, head: s.head, who: s.who, syn: s.syn, omitted: !!blocks[s.i]?.omitted, panels, page: '', length: n.toLocaleString(), words: n }); continue; }
    let lines = 0;
    if (layout) for (let i = u.from; i < u.to; i++) lines += layout.used.get(blocks[i].id) ?? 0;
    out.push({
      kind: 'scene', id: s.id, i: s.i, n: s.n, head: s.head, who: s.who, syn: s.syn, omitted: !!blocks[s.i]?.omitted, panels,
      page: layout ? String(layout.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? 1) : '',
      length: P.auto.shot ? (panels.length || P.id === 'comic' ? `${panels.length} ${P.id === 'comic' ? (panels.length === 1 ? 'panel' : 'panels') : panels.length === 1 ? 'choice' : 'choices'}` : '') : eighths(lines, layout?.perPage),
    });
  }
  return out;
}
/** The rows that answer the filter box: by number, heading, summary or who speaks. Acts are left out while filtering. */
export function filterRows(rows: readonly NavRow[], query: string, summary: (id: string) => string): NavRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows.slice();
  return rows.filter((r) => r.kind === 'scene' && (r.n.toLowerCase() === q || [r.head, summary(r.id), r.syn, ...r.who, ...r.panels.map((p) => p.text)].some((t) => t.toLowerCase().includes(q))));
}
/** Which row the caret is in: the scene, and the panel within it. */
export function hereOf(rows: readonly NavRow[], i: number): { scene: string | null; panel: string | null } {
  let scene: string | null = null, panel: string | null = null;
  for (const r of rows) {
    if (r.i > i) break;
    if (r.kind !== 'scene') { scene = null; panel = null; continue; }
    scene = r.id; panel = null;
    for (const p of r.panels) if (p.i <= i) panel = p.id;
  }
  return { scene, panel };
}
