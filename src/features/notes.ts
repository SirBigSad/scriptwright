// Script notes by kind, bookmarks and "go to", and who gets the lines by a trait the writer chooses. Pure.
import { editBlock } from '../model/ast';
import type { Block, CharCard } from '../model/ast';
import { scenesFor } from '../model/formats';
import type { PageLayout } from '../pagination/paginate';
import { scenes } from '../model/rules';
import type { CharacterRow } from './reports';

export const NOTE_KINDS = ['Fix', 'Research', 'Idea', 'Question', 'Cut?'] as const;
export interface NoteRow { blockId: string; i: number; kind: string; text: string; scene: string; sceneNo: string }

const LABEL = /^\s*([A-Za-z][A-Za-z ?]{1,14}):\s+/;
/** The kind a note is filed under: the word before a colon at its start ("FIX: the date is wrong"), or none. */
export function noteKind(text: string): { kind: string; body: string } {
  const m = LABEL.exec(text);
  if (!m) return { kind: '', body: text.trim() };
  const known = NOTE_KINDS.find((k) => k.toLowerCase() === m[1].trim().toLowerCase());
  return known ? { kind: known, body: text.slice(m[0].length).trim() } : { kind: '', body: text.trim() };
}
/** Files a note under a kind (or none), keeping what it says. */
export function setNoteKind(b: Block, kind: string): Block {
  const { body, kind: was } = noteKind(b.text);
  if (was === kind) return b;
  return editBlock(b, { text: kind ? `${kind.toUpperCase()}: ${body}` : body });
}
/** Every note in the script, in order, with the scene it sits in. */
export function listNotes(blocks: readonly Block[], lettered = false): NoteRow[] {
  const rows = scenes(blocks, lettered);
  const out: NoteRow[] = [];
  let k = -1;
  blocks.forEach((b, i) => {
    while (k + 1 < rows.length && rows[k + 1].i <= i) k++;
    if (b.type !== 'note' || !b.text.trim()) return;
    const { kind, body } = noteKind(b.text);
    out.push({ blockId: b.id, i, kind, text: body, scene: k >= 0 ? rows[k].head : '', sceneNo: k >= 0 ? rows[k].n : '' });
  });
  return out;
}

/** Where "go to" lands: a scene by its number ("12A"), or a page by its number ("p 12", "page 12", or a bare number with no such scene). */
export function goTo(blocks: readonly Block[], layout: PageLayout | null, query: string, lettered = false): { blockId: string; what: string } | null {
  const q = query.trim().toUpperCase();
  if (!q) return null;
  if (layout?.profile.prose) {
    // A book is found by its chapters: the number, or some of the title.
    const rows = scenesFor(blocks, layout.profile), w = q.replace(/^CHAPTER\s+/, ''), hit = rows.find((r) => r.n === w) ?? (w.length > 2 && !/^\d+$/.test(w) ? rows.find((r) => r.head.toUpperCase().includes(w)) : undefined);
    return hit ? { blockId: hit.id, what: hit.n && hit.head !== `Chapter ${hit.n}` ? `Chapter ${hit.n}: ${hit.head}` : hit.head } : null;
  }
  const page = /^(?:P|PG|PAGE)\.?\s*(\w+)$/.exec(q)?.[1];
  const rows = scenes(blocks, lettered);
  const scene = page ? undefined : rows.find((s) => s.n.toUpperCase() === q.replace(/^(?:SCENE|SC)\.?\s*/, ''));
  if (scene) return { blockId: scene.id, what: `Scene ${scene.n}` };
  const label = page ?? q;
  const pg = layout?.pages.find((p) => String(p.label).toUpperCase() === label);
  const first = pg?.rows.find((r) => r.blockId || r.l?.blockId || r.r?.blockId);
  const id = first ? first.blockId ?? first.l?.blockId ?? first.r?.blockId : undefined;
  return id ? { blockId: id, what: `Page ${pg!.label}` } : null;
}

export interface TraitShare { trait: string; characters: number; speeches: number; words: number; share: number }
/**
 * Who gets the lines, by the traits written on the character cards ("woman, 60s"). A character with
 * several traits counts under each; those with no card or no traits are counted as "Not set".
 */
export function traitShares(chars: readonly CharacterRow[], cast: Record<string, CharCard>): TraitShare[] {
  const total = Math.max(1, chars.reduce((a, c) => a + c.words, 0));
  const by = new Map<string, TraitShare>();
  for (const c of chars) {
    const traits = (cast[c.name]?.traits ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    for (const t of traits.length ? [...new Set(traits)] : ['not set']) {
      const r = by.get(t) ?? { trait: t, characters: 0, speeches: 0, words: 0, share: 0 };
      r.characters++; r.speeches += c.speeches; r.words += c.words;
      by.set(t, r);
    }
  }
  return [...by.values()].map((r) => ({ ...r, share: Math.round((r.words / total) * 100) })).sort((a, b) => (a.trait === 'not set' ? 1 : b.trait === 'not set' ? -1 : b.words - a.words || a.trait.localeCompare(b.trait)));
}
