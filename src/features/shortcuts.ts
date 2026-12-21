// Text shortcuts: a few letters that turn into a phrase when a space or a punctuation mark is
// typed after them. Pure; src/editor/core.ts calls `expand` after each typed character.

export interface Shortcut { from: string; to: string }
export const MAX_SHORTCUTS = 100;

/** The letters to type: no spaces, at most 12 characters. */
export const tidyFrom = (s: string): string => s.replace(/\s+/g, '').slice(0, 12);

export function tidyShortcuts(raw: unknown): Shortcut[] {
  if (!Array.isArray(raw)) return [];
  const out: Shortcut[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const from = typeof (r as Shortcut).from === 'string' ? tidyFrom((r as Shortcut).from) : '';
    const to = typeof (r as Shortcut).to === 'string' ? (r as Shortcut).to.replace(/[\r\n]+/g, ' ').slice(0, 300) : '';
    if (!from || !to.trim() || seen.has(from)) continue;
    seen.add(from);
    out.push({ from, to });
    if (out.length >= MAX_SHORTCUTS) break;
  }
  return out;
}

/** Adds or replaces a pair. Answers the same list when the pair cannot be kept. */
export function setShortcut(list: readonly Shortcut[], from: string, to: string): Shortcut[] {
  const f = tidyFrom(from);
  if (!f || !to.trim()) return list.slice();
  return tidyShortcuts([...list.filter((s) => s.from !== f), { from: f, to }]);
}

const TRIGGER = /[\s.,;:!?)\]"”’]/;
/** Whether this character, typed after a shortcut's letters, sets it off. */
export const isTrigger = (ch: string): boolean => ch.length > 0 && TRIGGER.test(ch[0]);
const WORDCHAR = /[\p{L}\p{N}_]/u;

/**
 * The text after a shortcut has been filled in, or null when the character just typed (the one
 * before the caret) does not end a shortcut. The letters must stand alone: at the start of the
 * line or after a space or an opening mark, never inside a word. Capitals count ("Int" is not "int").
 * The character that set it off stays after the phrase.
 */
export function expand(text: string, caret: number, list: readonly Shortcut[]): { text: string; caret: number } | null {
  if (caret < 2 || caret > text.length || !list.length) return null;
  const trigger = text[caret - 1];
  if (!TRIGGER.test(trigger)) return null;
  const before = text.slice(0, caret - 1);
  // The longest shortcut that fits wins, so "int" and "pint" can both exist.
  let hit: Shortcut | null = null;
  for (const s of list) {
    if (!before.endsWith(s.from)) continue;
    const prev = before[before.length - s.from.length - 1];
    if (prev !== undefined && (WORDCHAR.test(prev) || !/[\s([{"“‘'—–-]/.test(prev))) continue;
    if (!hit || s.from.length > hit.from.length) hit = s;
  }
  if (!hit) return null;
  const start = before.length - hit.from.length;
  const out = before.slice(0, start) + hit.to + trigger + text.slice(caret);
  return { text: out, caret: start + hit.to.length + 1 };
}
