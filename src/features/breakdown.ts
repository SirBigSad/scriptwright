// The breakdown: what each scene needs on the day, by category, and the lists a production office
// asks for. Speaking characters are read from the script; everything else the writer adds. Pure.
import type { Block, Item, Script } from '../model/ast';
import { scenes } from '../model/rules';

export const BREAKDOWN: { id: string; name: string; color: string }[] = [
  { id: 'cast', name: 'Cast (not speaking)', color: '#C2664A' }, { id: 'extras', name: 'Extras', color: '#7C9A82' },
  { id: 'props', name: 'Props', color: '#8E6C8A' }, { id: 'wardrobe', name: 'Wardrobe', color: '#C9A24B' },
  { id: 'makeup', name: 'Hair and make-up', color: '#B5573B' }, { id: 'vehicles', name: 'Vehicles', color: '#5E7285' },
  { id: 'animals', name: 'Animals', color: '#6F8F5A' }, { id: 'stunts', name: 'Stunts', color: '#A8522F' },
  { id: 'effects', name: 'Special effects', color: '#4F7A8A' }, { id: 'sound', name: 'Sound and music', color: '#7A6FA8' },
  { id: 'set', name: 'Set dressing', color: '#8A7A5E' }, { id: 'other', name: 'Other', color: '#6B645C' },
];
export const catName = (id: string): string => BREAKDOWN.find((c) => c.id === id)?.name ?? id;

export interface BreakdownRow { name: string; scenes: string[] }
export interface Breakdown {
  /** Per category: each thing and the scenes that need it. "Speaking cast" comes first, read from the script. */
  cats: { id: string; name: string; rows: BreakdownRow[] }[];
  /** Per scene: everything it needs. */
  sheets: { n: string; head: string; who: string[]; items: Item[] }[];
}

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Adds a thing to a scene's list. The same thing in the same category is not added twice. */
export function addItem(items: readonly Item[] | undefined, cat: string, name: string, id: string): Item[] {
  const n = tidy(name), list = items ?? [];
  if (!n || list.some((x) => x.cat === cat && x.name.toLowerCase() === n.toLowerCase())) return list as Item[];
  return [...list, { id, cat, name: n }];
}

export function breakdown(blocks: readonly Block[], metas: Script['scenes'], lettered = false): Breakdown {
  const rows = scenes(blocks, lettered);
  const by = new Map<string, Map<string, BreakdownRow>>();
  const put = (cat: string, name: string, n: string) => {
    const m = by.get(cat) ?? new Map<string, BreakdownRow>();
    const key = name.toLowerCase();
    const r = m.get(key) ?? { name, scenes: [] };
    if (!r.scenes.includes(n)) r.scenes.push(n);
    m.set(key, r); by.set(cat, m);
  };
  const sheets = rows.map((s) => {
    const items = metas[s.id]?.items ?? [];
    for (const w of s.who) put('speaking', w, s.n);
    for (const it of items) put(it.cat, it.name, s.n);
    return { n: s.n, head: s.head || 'UNTITLED SCENE', who: s.who, items };
  });
  const order = [{ id: 'speaking', name: 'Speaking cast' }, ...BREAKDOWN];
  const cats = order.filter((c) => by.has(c.id)).map((c) => ({ id: c.id, name: c.name, rows: [...by.get(c.id)!.values()].sort((a, b) => b.scenes.length - a.scenes.length || a.name.localeCompare(b.name)) }));
  return { cats, sheets };
}

/** The breakdown as plain text: the lists by category, then a sheet for each scene. */
export function breakdownText(title: string, b: Breakdown): string {
  const out = [title.toUpperCase(), ''];
  for (const c of b.cats) {
    out.push(c.name.toUpperCase());
    for (const r of c.rows) out.push(`  ${r.name}  (${r.scenes.length === 1 ? 'scene' : 'scenes'} ${r.scenes.join(', ')})`);
    out.push('');
  }
  out.push('SCENE BY SCENE', '');
  for (const s of b.sheets) {
    if (!s.who.length && !s.items.length) continue;
    out.push(`${s.n}  ${s.head}`);
    if (s.who.length) out.push(`  Speaking cast: ${s.who.join(', ')}`);
    for (const c of BREAKDOWN) { const mine = s.items.filter((x) => x.cat === c.id); if (mine.length) out.push(`  ${c.name}: ${mine.map((x) => x.name).join(', ')}`); }
    out.push('');
  }
  return out.join('\n');
}
