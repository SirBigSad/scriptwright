// The showrunner's side: a series is a list of episodes (each a script), a bible, and what can be
// read out of all the episodes at once: who and where appears in which, and a search across them. Pure.
import type { Block } from '../model/ast';
import { now, uid } from '../model/ast';
import { charName, heading, scenes } from '../model/rules';

export type EpisodeStatus = 'idea' | 'outline' | 'draft' | 'revised' | 'locked';
export const STATUSES: { id: EpisodeStatus; name: string }[] = [
  { id: 'idea', name: 'Idea' }, { id: 'outline', name: 'Outline' }, { id: 'draft', name: 'Draft' }, { id: 'revised', name: 'Revised' }, { id: 'locked', name: 'Locked' },
];
export interface Episode { scriptId: string; code: string; status: EpisodeStatus }
export type BibleKind = 'character' | 'location' | 'note' | 'relation' | 'fact';
export interface BibleEntry { id: string; kind: BibleKind; name: string; text: string; rev: number; updatedAt: string }
export interface Show {
  id: string; title: string;
  episodes: Episode[];
  bible: BibleEntry[];
  rev: number; createdAt: string; updatedAt: string;
  deleted?: boolean;
}
/** A quick note from the scratchpad, typed or drawn. */
export interface ScratchNote { id: string; text: string; sketchId?: string; createdAt: string; rev: number; updatedAt: string; deleted?: boolean }

export function newShow(title: string): Show {
  const t = now();
  return { id: uid(), title: title.trim() || 'Untitled series', episodes: [], bible: [], rev: 1, createdAt: t, updatedAt: t };
}
export const touchShow = (s: Show, change: Partial<Show>): Show => ({ ...s, ...change, rev: s.rev + 1, updatedAt: now() });

/** The next episode code after the ones there: 101, 102 … or S1E1 → S1E2; "1" when it is the first. */
export function nextCode(episodes: readonly Episode[]): string {
  const last = episodes[episodes.length - 1]?.code ?? '';
  const m = last.match(/^(.*?)(\d+)$/);
  if (!m) return episodes.length ? String(episodes.length + 1) : '101';
  return m[1] + String(+m[2] + 1).padStart(m[2].length, '0');
}

export function addEpisode(s: Show, scriptId: string): Show {
  if (s.episodes.some((e) => e.scriptId === scriptId)) return s;
  return touchShow(s, { episodes: [...s.episodes, { scriptId, code: nextCode(s.episodes), status: 'idea' }] });
}
export const removeEpisode = (s: Show, scriptId: string): Show => touchShow(s, { episodes: s.episodes.filter((e) => e.scriptId !== scriptId) });
export const setEpisode = (s: Show, scriptId: string, change: Partial<Episode>): Show =>
  touchShow(s, { episodes: s.episodes.map((e) => (e.scriptId === scriptId ? { ...e, ...change } : e)) });
export function moveEpisode(s: Show, scriptId: string, dir: -1 | 1): Show {
  const k = s.episodes.findIndex((e) => e.scriptId === scriptId), to = k + dir;
  if (k < 0 || to < 0 || to >= s.episodes.length) return s;
  const eps = s.episodes.slice();
  [eps[k], eps[to]] = [eps[to], eps[k]];
  return touchShow(s, { episodes: eps });
}
export function saveEntry(s: Show, entry: Pick<BibleEntry, 'kind' | 'name' | 'text'> & { id?: string }): Show {
  const old = s.bible.find((b) => b.id === entry.id);
  const next: BibleEntry = { id: old?.id ?? uid(), kind: entry.kind, name: entry.name.trim(), text: entry.text, rev: (old?.rev ?? 0) + 1, updatedAt: now() };
  return touchShow(s, { bible: old ? s.bible.map((b) => (b.id === old.id ? next : b)) : [...s.bible, next] });
}
export const removeEntry = (s: Show, id: string): Show => touchShow(s, { bible: s.bible.filter((b) => b.id !== id) });

/** An episode's script, as much as the ledger and the search need. */
export interface EpisodeText { scriptId: string; code: string; title: string; blocks: readonly Block[]; /** Its scenes are A, B, C (a sitcom). */ lettered?: boolean }

export interface LedgerRow { name: string; in: { scriptId: string; code: string; count: number }[]; total: number }
export interface Ledger { characters: LedgerRow[]; locations: LedgerRow[] }

/** Who speaks and where scenes are set, episode by episode. */
export function ledger(episodes: readonly EpisodeText[]): Ledger {
  const build = (pick: (b: Block) => string): LedgerRow[] => {
    const rows = new Map<string, LedgerRow>();
    for (const ep of episodes) {
      const n = new Map<string, number>();
      for (const b of ep.blocks) { const k = pick(b); if (k) n.set(k, (n.get(k) ?? 0) + 1); }
      for (const [name, count] of n) {
        if (!rows.has(name)) rows.set(name, { name, in: [], total: 0 });
        const r = rows.get(name)!;
        r.in.push({ scriptId: ep.scriptId, code: ep.code, count }); r.total += count;
      }
    }
    return [...rows.values()].sort((a, b) => b.in.length - a.in.length || b.total - a.total || a.name.localeCompare(b.name));
  };
  return {
    characters: build((b) => (b.type === 'character' ? charName(b.text) : '')),
    locations: build((b) => (b.type === 'scene' && !b.omitted ? heading(b.text).place : '')),
  };
}

export interface Hit { scriptId: string; code: string; title: string; blockId: string; sceneN: string; sceneHead: string; type: Block['type']; before: string; match: string; after: string }

/** Every place the words appear, across all the episodes, in order. Upper and lower case count as the same. */
export function searchEpisodes(episodes: readonly EpisodeText[], query: string, limit = 200): Hit[] {
  const q = query.trim().toLowerCase();
  const out: Hit[] = [];
  if (q.length < 2) return out;
  for (const ep of episodes) {
    const rows = scenes(ep.blocks, ep.lettered);
    let k = -1;
    for (let i = 0; i < ep.blocks.length; i++) {
      while (k + 1 < rows.length && rows[k + 1].i <= i) k++;
      const b = ep.blocks[i];
      const at = b.text.toLowerCase().indexOf(q);
      if (at < 0) continue;
      const from = Math.max(0, at - 40), to = Math.min(b.text.length, at + q.length + 60);
      out.push({
        scriptId: ep.scriptId, code: ep.code, title: ep.title, blockId: b.id, sceneN: rows[k]?.n ?? '', sceneHead: rows[k]?.head ?? '', type: b.type,
        before: (from > 0 ? '…' : '') + b.text.slice(from, at), match: b.text.slice(at, at + q.length), after: b.text.slice(at + q.length, to) + (to < b.text.length ? '…' : ''),
      });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Episodes in columns by how far along they are. */
export function board(s: Show): { status: EpisodeStatus; name: string; episodes: Episode[] }[] {
  return STATUSES.map((st) => ({ status: st.id, name: st.name, episodes: s.episodes.filter((e) => e.status === st.id) }));
}
