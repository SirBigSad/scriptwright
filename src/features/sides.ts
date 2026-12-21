// Sides: only the pages of the scenes chosen, as they stand in the script (so their page numbers are
// the true ones), with one character's cues and speeches marked. Pure: the PDF maker draws from this.
import type { Block } from '../model/ast';
import { charName } from '../model/rules';
import type { SceneRow } from '../model/rules';

/** Everyone who speaks, the one with most scenes first. */
export function speakers(rows: readonly SceneRow[]): { name: string; scenes: number }[] {
  const n = new Map<string, number>();
  for (const s of rows) for (const w of s.who) n.set(w, (n.get(w) ?? 0) + 1);
  return [...n].map(([name, scenes]) => ({ name, scenes })).sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name));
}
/** The scenes a character speaks in. */
export const scenesOf = (rows: readonly SceneRow[], name: string): string[] => rows.filter((s) => s.who.includes(name.trim().toUpperCase())).map((s) => s.id);

export interface SidesPick {
  /** Every line of the chosen scenes: only these are printed. */
  keep: Set<string>;
  /** The character's names, brackets and speeches: these are highlighted. */
  mark: Set<string>;
}
/** What to print and what to mark, for the chosen scenes and (if any) the character whose sides these are. */
export function sidesPick(blocks: readonly Block[], rows: readonly SceneRow[], sceneIds: ReadonlySet<string>, name = ''): SidesPick {
  const keep = new Set<string>(), mark = new Set<string>();
  const who = name.trim().toUpperCase();
  for (const s of rows) {
    if (!sceneIds.has(s.id) || blocks[s.i].omitted) continue;
    let mine = false;
    for (let i = s.i; i < s.end; i++) {
      const b = blocks[i];
      keep.add(b.id);
      if (b.type === 'character') mine = !!who && charName(b.text) === who;
      else if (b.type !== 'paren' && b.type !== 'dialogue' && b.type !== 'note') mine = false;
      if (mine && (b.type === 'character' || b.type === 'paren' || b.type === 'dialogue')) mark.add(b.id);
    }
  }
  return { keep, mark };
}
