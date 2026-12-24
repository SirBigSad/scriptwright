// The PC workspace's sizes: which panels fit in a window, the zoom steps, and how many pages stand
// side by side. Pure. The choices themselves are kept per device in the settings (`Settings.pc`).

/** What the second half of a split view can show. A later stage adds its own view here and in SidePane.tsx. */
export const SPLITS = [
  { id: 'cards', label: 'Cards' }, { id: 'beats', label: 'Beats' }, { id: 'outline', label: 'Outline' }, { id: 'map', label: 'Map' }, { id: 'pages', label: 'Pages' }, { id: 'planner', label: 'Planner' }, { id: 'story', label: 'Branches' }, { id: 'play', label: 'Play' },
] as const;
export type SplitId = (typeof SPLITS)[number]['id'];
/** What only one format has, first in that format and nowhere else: a graphic novel's planner, a game's branches and play-through. */
const OWN: Partial<Record<SplitId, string>> = { planner: 'comic', story: 'game', play: 'game' };
export const splitsFor = (format: string | undefined): readonly (typeof SPLITS)[number][] => { const own = SPLITS.filter((s) => OWN[s.id] && OWN[s.id] === format); return [...own, ...SPLITS.filter((s) => !OWN[s.id])]; };
export type NavTab = 'scenes' | 'scripts' | 'tools';
/** The tabs of the right sidebar. A later stage adds its own here and in Dock.tsx. */
export const DOCK_TABS = [{ id: 'scene', label: 'Scene' }, { id: 'ref', label: 'Reference' }] as const;
export type DockTab = (typeof DOCK_TABS)[number]['id'];
export type Spread = 'auto' | 'one' | 'two';
export type Panel = 'nav' | 'dock' | 'split';

export interface Pc {
  nav: boolean; navW: number; navTab: NavTab;
  dock: boolean; dockW: number; dockTab: DockTab;
  split: boolean; splitId: SplitId; /** The writing side's share of the width, 0.3 to 0.7. */ splitAt: number;
  /** The panel opened last: it stays when there is no room for all. */
  last: Panel;
  /** The writing's zoom in percent; the page view's, where 0 fits the pages to the window. */
  zoom: number; pageZoom: number; spread: Spread;
  /** How wide a card on the board is, in pixels. */
  card: number;
}
export const DEFAULT_PC: Pc = { nav: true, navW: 270, navTab: 'scenes', dock: true, dockW: 320, dockTab: 'scene', split: false, splitId: 'cards', splitAt: 0.55, last: 'nav', zoom: 100, pageZoom: 0, spread: 'auto', card: 250 };

export const LIMITS = { navW: [210, 460], dockW: [270, 520], splitAt: [0.3, 0.7], card: [170, 420] } as const;
export const RAIL = 64;
/** The least room the writing is ever given while something else could fold away. */
export const PAGE_MIN = 620;
const SPLIT_MIN = 330;

const clamp = (v: unknown, [a, b]: readonly [number, number], d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

/** The stored choices, with anything missing or odd put right. */
export function tidyPc(raw: unknown): Pc {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Pc, unknown>>, d = DEFAULT_PC;
  const yes = (v: unknown, x: boolean) => (typeof v === 'boolean' ? v : x);
  return {
    nav: yes(p.nav, d.nav), navW: clamp(p.navW, LIMITS.navW, d.navW), navTab: oneOf(p.navTab, ['scenes', 'scripts', 'tools'], d.navTab),
    dock: yes(p.dock, d.dock), dockW: clamp(p.dockW, LIMITS.dockW, d.dockW), dockTab: oneOf(p.dockTab, DOCK_TABS.map((t) => t.id), d.dockTab),
    split: yes(p.split, d.split), splitId: oneOf(p.splitId, SPLITS.map((s) => s.id), d.splitId), splitAt: clamp(p.splitAt, LIMITS.splitAt, d.splitAt),
    last: oneOf(p.last, ['nav', 'dock', 'split'], d.last),
    zoom: ZOOMS.includes(p.zoom as number) ? (p.zoom as number) : d.zoom,
    pageZoom: p.pageZoom === 0 || ZOOMS.includes(p.pageZoom as number) ? (p.pageZoom as number) : d.pageZoom,
    spread: oneOf(p.spread, ['auto', 'one', 'two'], d.spread), card: clamp(p.card, LIMITS.card, d.card),
  };
}

/** What is shown in a window this wide, and how wide (0 is folded away). */
export interface Arranged { nav: number; dock: number; split: boolean }
/**
 * Gives each open panel its room, the one opened last first, and folds away what would squeeze the
 * page under PAGE_MIN. The one opened last is always shown: the writer just asked for it.
 */
export function arrange(width: number, pc: Pick<Pc, 'nav' | 'navW' | 'dock' | 'dockW' | 'split' | 'last'>): Arranged {
  const out: Arranged = { nav: 0, dock: 0, split: false };
  let room = width - RAIL - PAGE_MIN;
  const order: Panel[] = [pc.last, ...(['nav', 'split', 'dock'] as const).filter((p) => p !== pc.last)];
  for (const p of order) {
    if (!pc[p]) continue;
    const asked = p === pc.last;
    if (p === 'split') {
      if (room >= SPLIT_MIN || asked) { out.split = true; room -= SPLIT_MIN; }
      continue;
    }
    const [least] = p === 'nav' ? LIMITS.navW : LIMITS.dockW, want = p === 'nav' ? pc.navW : pc.dockW;
    if (room >= least || asked) { out[p] = Math.max(least, Math.min(want, Math.max(least, room))); room -= out[p]; }
  }
  return out;
}

export const ZOOMS: readonly number[] = [50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200];
/** The next step up or down from a zoom that may be between two steps (a page fitted to the window). */
export function stepZoom(from: number, dir: -1 | 1): number {
  if (dir > 0) return ZOOMS.find((z) => z > from + 0.5) ?? ZOOMS[ZOOMS.length - 1];
  return [...ZOOMS].reverse().find((z) => z < from - 0.5) ?? ZOOMS[0];
}

const GAP = 24, EDGE = 24;
/** Pages fitted to the window stand in pairs only when each would still be at least this large. */
const PAIR_AT = 0.6;
/** How many pages stand side by side in this width, and at what scale. `zoom` 0 fits them to the window, never above full size. */
export function spreadOf(width: number, pageW: number, zoom: number, spread: Spread, pages: number): { cols: 1 | 2; scale: number } {
  const one = Math.min(1, (width - 2 * EDGE) / pageW), two = Math.min(1, (width - 2 * EDGE - GAP) / (2 * pageW));
  if (pages < 2 || spread === 'one') return { cols: 1, scale: zoom ? zoom / 100 : Math.max(0.2, one) };
  if (!zoom) return spread === 'two' || two >= PAIR_AT ? { cols: 2, scale: Math.max(0.2, two) } : { cols: 1, scale: Math.max(0.2, one) };
  return { cols: spread === 'two' || two >= zoom / 100 ? 2 : 1, scale: zoom / 100 };
}
export const PAGE_GAP = GAP;
