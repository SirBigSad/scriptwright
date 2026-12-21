// Scripts and series written with the first Scriptwright (the plain-JavaScript app), turned into
// this one's. Pure. The old files are only read, never changed. Ids are made from the old ids, so
// bringing the same script in twice gives the same script, not a second copy.
import type { Beat, Block, BlockType, CharCard, Plot, SceneMeta, Script, Shot } from '../model/ast';
import { newRevisions } from '../model/ast';
import { tidyScript } from '../model/tidy';
import type { BibleEntry, ScratchNote, Show } from '../features/shows';
import { emptyLibrary } from './merge';
import type { Library } from './merge';

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isObj) : []);
const iso = (ms: unknown): string => new Date(typeof ms === 'number' && ms > 0 ? ms : 0).toISOString();
const DEVICE = 'old-app';
const TYPES: Record<string, BlockType> = { scene: 'scene', action: 'action', character: 'character', paren: 'paren', dialogue: 'dialogue', transition: 'transition', note: 'note', section: 'section', synopsis: 'synopsis' };
const COLORS: Record<string, string> = { terra: '#C2664A', sage: '#7C9A82', slate: '#5E7285', ochre: '#C9A24B', plum: '#8E6C8A', teal: '#5E7285' };
const CARD_FIELDS: [string, string][] = [['role', 'Role'], ['age', 'Age'], ['job', 'Job'], ['goal', 'Goal'], ['conflict', 'Key conflict'], ['voice', 'Voice'], ['notes', 'Notes']];

export const legacyScriptId = (old: string): string => `legacy-${old}`;
export const legacyShowId = (old: string): string => `legacy-show-${old}`;

function cardText(card: Loose): string {
  return CARD_FIELDS.map(([k, label]) => (str(card[k]).trim() ? `${label}: ${str(card[k]).trim()}` : '')).filter(Boolean).join('\n');
}

/** One old script. Answers the script and what the new app keeps elsewhere: scratchpad notes and character cards. */
export function fromLegacyScript(raw: unknown): { script: Script; notes: ScratchNote[]; cards: { name: string; text: string }[]; show: { id: string; s: number; e: number } | null } | null {
  if (!isObj(raw) || !str(raw.id) || !Array.isArray(raw.blocks)) return null;
  const at = iso(raw.saved || raw.made);
  const blocks: Block[] = [];
  const old = arr(raw.blocks);
  // A name marked "dual" pairs its speech with the speech before it.
  const speechStart = (k: number): number => { let i = k - 1; while (i >= 0 && TYPES[str(old[i].t)] !== 'character' && ['paren', 'dialogue'].includes(str(old[i].t))) i--; return i >= 0 && str(old[i].t) === 'character' ? i : -1; };
  const side = new Map<number, { g: string; s: 'L' | 'R' }>();
  old.forEach((b, k) => {
    if (str(b.t) !== 'character' || !b.d) return;
    const left = speechStart(k);
    if (left < 0 || side.has(left)) return;
    const g = `dual-${str(b.id) || k}`;
    for (let i = left; i < k; i++) side.set(i, { g, s: 'L' });
    for (let i = k; i < old.length && (i === k || ['paren', 'dialogue'].includes(str(old[i].t))); i++) side.set(i, { g, s: 'R' });
  });
  old.forEach((b, k) => {
    const type = TYPES[str(b.t)] ?? 'action';
    const nb: Block = { id: str(b.id) || `b${k}`, type, text: str(b.x), rev: 1, updatedAt: at, deviceId: DEVICE };
    if (type === 'scene' && str(b.n)) nb.sceneNumber = str(b.n);
    if (typeof b.rv === 'number' && b.rv >= 1 && b.rv <= 8) nb.revisionSetId = String(b.rv);
    const d = side.get(k);
    if (d) { nb.dualGroup = d.g; nb.dualSide = d.s; }
    blocks.push(nb);
  });
  const beats: Beat[] = arr(raw.beats).filter((b) => str(b.id)).map((b) => {
    const beat: Beat = { id: str(b.id), title: str(b.t) || 'Beat', text: str(b.d), rev: 1, updatedAt: at };
    if (COLORS[str(b.c)]) beat.color = COLORS[str(b.c)];
    return beat;
  });
  const beatIds = new Set(beats.map((b) => b.id));
  const plots = new Map(arr(raw.plots).map((p) => [str(p.id), p]));
  const scenes: Record<string, SceneMeta> = {};
  if (isObj(raw.sm)) for (const [id, m] of Object.entries(raw.sm)) {
    if (!isObj(m)) continue;
    const sm: SceneMeta = { rev: 1, updatedAt: at };
    const st = str(m.st);
    if (st === 'idea' || st === 'draft' || st === 'done') sm.status = st; else if (st === 'polish') sm.status = 'draft';
    if (beatIds.has(str(m.beat))) sm.beatId = str(m.beat);
    const pl = (Array.isArray(m.pl) ? m.pl : []).map(str).filter((x) => plots.has(x));
    if (pl.length) sm.plots = pl;
    const shots: Shot[] = arr(m.shots).map((s, k) => ({ id: str(s.id) || `sh${k}`, framing: str(s.k), movement: '', lens: '', note: [str(s.x), str(s.snd) && `${str(s.snd)}: ${str(s.sx)}`].filter(Boolean).join(' · ') }));
    if (shots.length) sm.shots = shots;
    if (Object.keys(sm).length > 2) scenes[id] = sm;
  }
  const tp: Loose = isObj(raw.tp) ? raw.tp : {};
  const title = str(raw.title) || 'Untitled';
  const script = tidyScript({
    v: 2, id: legacyScriptId(str(raw.id)), title,
    titlePage: { title: str(tp.title) || title, credit: str(tp.credit), author: str(tp.author), source: str(tp.source), draft: str(tp.draft), contact: str(tp.contact) },
    blocks, scenes, paper: 'letter', beats, revisions: newRevisions(), pins: [], voices: {},
    plots: [...plots.values()].map((p): Plot => ({ id: str(p.id), name: str(p.name) || 'Story', color: COLORS[str(p.c)] ?? COLORS.slate, rev: 1, updatedAt: at })),
    cast: Object.fromEntries((isObj(raw.chars) ? Object.entries(raw.chars) : []).filter(([, c]) => isObj(c)).map(([name, c]) => {
      const o = c as Loose;
      const card: CharCard = { role: str(o.role), age: str(o.age), job: str(o.job), goal: str(o.goal), conflict: str(o.conflict), voice: str(o.voice), notes: str(o.notes), rev: 1, updatedAt: at };
      if (Array.isArray(raw.pins) && raw.pins.includes(name)) card.pinned = true;
      return [name, card];
    })),
    rev: 1, createdAt: iso(raw.made || raw.saved), updatedAt: at,
    ...(isObj(raw.fdxAttrs) ? { fdx: { rootAttrs: raw.fdxAttrs, before: [], after: str(raw.fdxKeep).trim() ? [str(raw.fdxKeep).trim()] : [] } } : {}),
  });
  const notes: ScratchNote[] = arr(raw.scratch).filter((n) => str(n.x).trim()).map((n, k) => ({ id: `legacy-${str(raw.id)}-${str(n.id) || k}`, text: str(n.x), createdAt: iso(n.at), rev: 1, updatedAt: iso(n.at) }));
  const cards = isObj(raw.chars) ? Object.entries(raw.chars).filter(([, c]) => isObj(c) && cardText(c as Loose)).map(([name, c]) => ({ name, text: cardText(c as Loose) })) : [];
  const sh = isObj(raw.show) && str(raw.show.id) ? { id: str(raw.show.id), s: +(raw.show.s as number) || 1, e: +(raw.show.e as number) || 1 } : null;
  if (str(raw.logline).trim()) notes.push({ id: `legacy-${str(raw.id)}-logline`, text: `${title} — logline: ${str(raw.logline).trim()}`, createdAt: at, rev: 1, updatedAt: at });
  return { script, notes, cards, show: sh };
}

/** Everything the old app held: its scripts (`projects`) and its series (`shows`). */
export function fromLegacy(projects: readonly unknown[], oldShows: readonly unknown[]): Library {
  const lib: Library = emptyLibrary();
  const shows = new Map<string, Show>();
  for (const raw of oldShows) {
    if (!isObj(raw) || !str(raw.id)) continue;
    const at = iso(raw.made);
    const bible: BibleEntry[] = [];
    if (isObj(raw.chars)) for (const [name, c] of Object.entries(raw.chars)) if (isObj(c) && cardText(c)) bible.push({ id: `c-${name}`, kind: 'character', name, text: cardText(c), rev: 1, updatedAt: at });
    for (const f of arr(raw.facts)) if (str(f.x).trim()) bible.push({ id: `f-${str(f.id)}`, kind: 'fact', name: str(f.who) || 'Fact', text: str(f.x), rev: 1, updatedAt: at });
    if (isObj(raw.rel)) for (const [pair, text] of Object.entries(raw.rel)) if (str(text).trim()) bible.push({ id: `r-${pair}`, kind: 'relation', name: pair.replace('|', ' and '), text: str(text), rev: 1, updatedAt: at });
    shows.set(str(raw.id), { id: legacyShowId(str(raw.id)), title: str(raw.name) || 'Untitled series', episodes: [], bible, rev: 1, createdAt: at, updatedAt: at });
  }
  const eps: { show: string; s: number; e: number; id: string }[] = [];
  for (const raw of projects) {
    const r = fromLegacyScript(raw);
    if (!r) continue;
    lib.scripts.push(r.script);
    lib.scratch.push(...r.notes);
    const show = r.show ? shows.get(r.show.id) : undefined;
    if (show && r.show) {
      eps.push({ show: r.show.id, s: r.show.s, e: r.show.e, id: r.script.id });
      // The script's character cards join the series bible, unless the series has that character already.
      for (const c of r.cards) if (!show.bible.some((b) => b.kind === 'character' && b.name === c.name)) show.bible.push({ id: `c-${c.name}`, kind: 'character', name: c.name, text: c.text, rev: 1, updatedAt: show.updatedAt });
    }
  }
  eps.sort((a, b) => a.s - b.s || a.e - b.e);
  for (const e of eps) shows.get(e.show)!.episodes.push({ scriptId: e.id, code: `${e.s}${String(e.e).padStart(2, '0')}`, status: 'draft' });
  lib.shows = [...shows.values()];
  return lib;
}

/** The old app's own files (name → text): `p-<id>` is a script, `show-<id>` a series. A damaged file is passed over. */
export function fromLegacyFiles(files: Record<string, string>): Library {
  const read = (name: string): unknown => { try { return JSON.parse(files[name]); } catch { return null; } };
  const names = Object.keys(files).sort();
  return fromLegacy(names.filter((n) => n.startsWith('p-')).map(read), names.filter((n) => n.startsWith('show-')).map(read));
}
