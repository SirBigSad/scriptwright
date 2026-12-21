// Location cards: one per place read from the scene headings, with what the writer knows about it,
// the scenes set there, and a report. A card is kept under the place's name in capitals. Pure.
import { editBlock, PLACE_FIELDS } from '../model/ast';
import type { Block, PlaceCard } from '../model/ast';
import { heading } from '../model/rules';
import { eighthsText } from './stripboard';
import type { SceneFact } from './stripboard';

export interface PlaceRow { place: string; scenes: SceneFact[]; int: number; ext: number; eighths: number; who: string[]; card?: PlaceCard }

/** Every place in the headings (most scenes first), and the cards whose place is in no heading now. */
export function placeRows(facts: readonly SceneFact[], cards: Record<string, PlaceCard> | undefined): { rows: PlaceRow[]; orphans: string[] } {
  const by = new Map<string, PlaceRow>();
  for (const f of facts) {
    if (!f.place) continue;
    const r = by.get(f.place) ?? { place: f.place, scenes: [], int: 0, ext: 0, eighths: 0, who: [], card: cards?.[f.place] };
    r.scenes.push(f); r.eighths += f.eighths;
    if (f.ie === 'INT' || f.ie === 'I/E') r.int++;
    if (f.ie === 'EXT' || f.ie === 'I/E') r.ext++;
    for (const w of f.who) if (!r.who.includes(w)) r.who.push(w);
    by.set(f.place, r);
  }
  return {
    rows: [...by.values()].sort((a, b) => b.scenes.length - a.scenes.length || a.place.localeCompare(b.place)),
    orphans: Object.keys(cards ?? {}).filter((p) => !by.has(p)).sort(),
  };
}

/** Whether a card has anything written on it. */
export const cardFilled = (c: PlaceCard | undefined): boolean => !!c && PLACE_FIELDS.some((f) => c[f.k].trim());

/**
 * Moves a card to another place's name. Answers null when the other place already has a written
 * card (two cards cannot become one), and the same cards when there is nothing to move.
 */
export function moveCard(cards: Record<string, PlaceCard>, from: string, to: string, at: string): Record<string, PlaceCard> | null {
  const a = from.trim().toUpperCase(), b = to.trim().toUpperCase();
  if (!cards[a] || !b || a === b) return cards;
  if (cardFilled(cards[b])) return null;
  const out = { ...cards, [b]: { ...cards[a], rev: Math.max(cards[a].rev, cards[b]?.rev ?? 0) + 1, updatedAt: at } };
  delete out[a];
  return out;
}

/** Writes a new name for a place into every heading set there. INT./EXT. and the time of day stay as they are. */
export function renamePlace(blocks: readonly Block[], from: string, to: string): { blocks: Block[]; count: number } {
  const a = from.trim().toUpperCase(), b = to.trim().toUpperCase();
  let count = 0;
  if (!a || !b || a === b) return { blocks: blocks as Block[], count };
  const out = blocks.map((blk) => {
    if (blk.type !== 'scene' || heading(blk.text).place !== a) return blk;
    const m = /^(\s*(?:INT\.?\/EXT\.?|INT\/EXT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s*)/i.exec(blk.text);
    const pre = m ? m[1] : /^\s*/.exec(blk.text)![0];
    const rest = blk.text.slice(pre.length);
    const dash = rest.lastIndexOf(' - ');
    count++;
    return editBlock(blk, { text: pre + b + (dash >= 0 ? rest.slice(dash) : '') });
  });
  return { blocks: count ? out : (blocks as Block[]), count };
}

/** The report: every place (or one) with its card, its scenes and who is there. */
export function placeReport(title: string, rows: readonly PlaceRow[], only?: string): string {
  const out = [`${title}: ${only ? only : 'locations'}`.toUpperCase(), ''];
  const list = rows.filter((r) => !only || r.place === only);
  if (!list.length) out.push('No scene is set in a named place yet.');
  for (const r of list) {
    out.push(r.place);
    out.push(`  ${r.scenes.length} ${r.scenes.length === 1 ? 'scene' : 'scenes'} · ${eighthsText(r.eighths)} ${r.eighths <= 8 ? 'page' : 'pages'} · inside ${r.int}, outside ${r.ext}`);
    for (const f of PLACE_FIELDS) if (r.card?.[f.k].trim()) out.push(`  ${f.label}: ${r.card[f.k].trim().replace(/\s*\n\s*/g, '; ')}`);
    if (r.who.length) out.push(`  Who is there: ${r.who.join(', ')}`);
    for (const s of r.scenes) out.push(`    ${s.n.padEnd(5)} ${eighthsText(s.eighths).padEnd(6)} ${s.page ? `p.${s.page}`.padEnd(7) : ''}${s.head}`);
    out.push('');
  }
  return out.join('\n');
}
