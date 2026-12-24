// The writing rules: what Enter and Tab do, names, headings, scenes, suggestions, auto (CONT'D).
// Pure: no page, no storage.
import type { Block, BlockType } from './ast';

export const LABEL: Record<BlockType, string> = {
  scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue',
  transition: 'Transition', shot: 'Shot', note: 'Note', section: 'Section', synopsis: 'Synopsis', pageBreak: 'Page break',
};
export const SHORT: Record<BlockType, string> = {
  scene: 'Scene', action: 'Action', character: 'Char', paren: 'Paren', dialogue: 'Dial',
  transition: 'Trans', shot: 'Shot', note: 'Note', section: 'Section', synopsis: 'Synopsis', pageBreak: 'Break',
};
/** These go on the printed page. Notes, sections and synopses never do. */
export const PRINTED: Partial<Record<BlockType, true>> = {
  scene: true, action: true, character: true, paren: true, dialogue: true, transition: true, shot: true,
};
export const UPPER: Partial<Record<BlockType, true>> = { scene: true, character: true, transition: true, shot: true };

/** Enter at the end of a block makes this kind of block next. */
export const ENTER: Record<BlockType, BlockType> = {
  scene: 'action', action: 'action', character: 'dialogue', paren: 'dialogue', dialogue: 'action',
  transition: 'scene', shot: 'action', note: 'action', section: 'scene', synopsis: 'action', pageBreak: 'action',
};
/** Enter on an empty block changes it instead of adding another empty one. */
export const EMPTY_ENTER: Partial<Record<BlockType, BlockType>> = {
  dialogue: 'action', paren: 'dialogue', character: 'action', transition: 'action', shot: 'action',
};
/** Swiping the pill walks this ring. */
export const CYCLE: BlockType[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition'];

export type TabResult = { set: BlockType } | { add: BlockType };

/** What Tab does in a block: change this block, or add a block after it. */
export function tab(t: BlockType, empty: boolean, back: boolean): TabResult {
  if (back) {
    const m: Partial<Record<BlockType, BlockType>> = {
      action: 'scene', scene: 'transition', character: 'action', transition: 'character', paren: 'character', dialogue: 'character',
    };
    return { set: m[t] ?? 'action' };
  }
  switch (t) {
    case 'action': return { set: 'character' };
    case 'character': return empty ? { set: 'transition' } : { add: 'paren' };
    case 'paren': return empty ? { set: 'dialogue' } : { add: 'dialogue' };
    case 'dialogue': return empty ? { set: 'paren' } : { add: 'paren' };
    case 'transition': return { set: 'scene' };
    case 'scene': return { set: 'action' };
    default: return { set: 'action' };
  }
}

export function cycle(t: BlockType, dir: number): BlockType {
  const i = CYCLE.indexOf(t);
  if (i < 0) return dir > 0 ? CYCLE[0] : CYCLE[CYCLE.length - 1];
  return CYCLE[(i + (dir > 0 ? 1 : CYCLE.length - 1)) % CYCLE.length];
}

// ---------- names ----------
const EXT_RE = /\s*\((V\.?\s?O\.?|O\.?\s?S\.?|O\.?\s?C\.?|CONT'?D|CONT\.?|CONTINUING|FILTERED|PRE-?LAP|ON PHONE|INTO PHONE|SUBTITLED|WHISPERING|SINGING)\)\s*/gi;

/** A cue's plain name: upper case, without (V.O.) and the like. */
export function charName(text: string): string {
  return text.replace(/\^\s*$/, '').replace(EXT_RE, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
}

// ---------- headings ----------
export const SCENE_RE = /^(INT\.?\/EXT|INT\/EXT|I\/E|INT|EXT|EST)[.\s]/i;
export const PREFIXES = ['INT. ', 'EXT. ', 'INT./EXT. ', 'EST. '];
export const TIMES = ['DAY', 'NIGHT', 'MORNING', 'AFTERNOON', 'EVENING', 'DAWN', 'DUSK', 'CONTINUOUS', 'LATER', 'MOMENTS LATER', 'SAME TIME'];
export const TRANSITIONS = ['CUT TO:', 'FADE IN:', 'FADE OUT.', 'FADE TO BLACK.', 'DISSOLVE TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'JUMP CUT TO:', 'INTERCUT WITH:', 'BACK TO:', 'TIME CUT:'];

/** "INT. DINER - NIGHT" gives INT., DINER, NIGHT. */
export function heading(text: string): { pre: string; place: string; time: string } {
  const s = text.trim().toUpperCase();
  const m = s.match(/^(INT\.?\/EXT\.?|INT\/EXT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s*/);
  const pre = m ? m[1] : '';
  const rest = m ? s.slice(m[0].length) : s;
  const dash = rest.lastIndexOf(' - ');
  return { pre, place: (dash >= 0 ? rest.slice(0, dash) : rest).trim(), time: dash >= 0 ? rest.slice(dash + 3).trim() : '' };
}

/** 1 A, 2 B … 26 Z, 27 AA. */
export function letters(k: number): string {
  let s = '';
  while (k > 0) { k--; s = String.fromCharCode(65 + (k % 26)) + s; k = Math.floor(k / 26); }
  return s;
}

/** A 1, B 2 … Z 26, AA 27. */
export function unletters(s: string): number {
  let k = 0;
  for (const c of s) k = k * 26 + (c.charCodeAt(0) - 64);
  return k;
}

export interface SceneRow {
  /** Index of the heading block, and one past the scene's last block. */
  i: number; end: number;
  id: string;
  /** The number shown: counted, or locked (12, 12A, A1). */
  n: string;
  head: string;
  /** The first line of what happens, for lists. */
  syn: string;
  who: string[];
}

/**
 * Every scene. Numbers: with no locked number anywhere they simply count. Once any heading carries a
 * locked number, numbered scenes keep theirs and a new scene takes the number before it and a letter
 * (after 12 come 12A, 12B); new scenes before the first numbered one are A1, B1. `lettered` counts
 * A, B, C instead (a sitcom); a number that was locked stays as it is.
 */
export function scenes(blocks: readonly Block[], lettered = false): SceneRow[] {
  const out: SceneRow[] = [];
  let cur: SceneRow | null = null;
  let n = 0, base = '', extra = 0, plain = false;
  const taken = new Set<string>();
  for (const b of blocks) if (b.type === 'scene' && b.sceneNumber) taken.add(b.sceneNumber);
  const locked = taken.size > 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'scene') {
      if (cur) cur.end = i;
      n++;
      let no: string;
      if (!locked) no = lettered ? letters(n) : String(n);
      else if (b.sceneNumber) { no = b.sceneNumber; base = b.sceneNumber; extra = 0; plain = false; }
      else {
        // After 12A comes 12B, as on a set. Where 12B is already a scene, this one and the new scenes
        // after it take 12AA, 12AB instead. A number is never given out twice.
        const m = base.match(/^(\d+)([A-Z]+)$/);
        no = '';
        if (m && !plain) {
          const next = m[1] + letters(unletters(m[2]) + extra + 1);
          if (taken.has(next)) { plain = true; extra = 0; } else { extra++; no = next; }
        }
        while (!no || taken.has(no)) { extra++; no = base ? base + letters(extra) : letters(extra) + '1'; }
        taken.add(no);
      }
      cur = { i, end: blocks.length, id: b.id, n: no, head: b.text.trim().toUpperCase(), syn: '', who: [] };
      out.push(cur);
    } else if (cur) {
      if (!cur.syn && (b.type === 'synopsis' || b.type === 'action') && b.text.trim()) cur.syn = b.text.trim().replace(/\s+/g, ' ');
      if (b.type === 'character') { const nm = charName(b.text); if (nm && !cur.who.includes(nm)) cur.who.push(nm); }
    }
  }
  return out;
}

/** Which scene block i is in (index into scenes()), or -1 before the first heading. */
export function sceneOf(list: readonly SceneRow[], i: number): number {
  let r = -1;
  for (let k = 0; k < list.length; k++) { if (list[k].i <= i) r = k; else break; }
  return r;
}

// ---------- suggestions ----------
export interface Suggestion { text: string; label: string }

/**
 * Names for a cue at block i, best first: who spoke recently in this scene (the one before the last
 * speaker first, as talk goes back and forth), then everyone by how often they speak.
 */
export function suggestNames(blocks: readonly Block[], i: number, typed: string): Suggestion[] {
  const q = charName(typed);
  const count = new Map<string, number>();
  for (let k = 0; k < blocks.length; k++) {
    if (k === i || blocks[k].type !== 'character') continue;
    const nm = charName(blocks[k].text);
    if (nm) count.set(nm, (count.get(nm) ?? 0) + 1);
  }
  const score = new Map(count);
  const recent: string[] = [];
  for (let j = i - 1; j >= 0 && blocks[j].type !== 'scene'; j--) {
    if (blocks[j].type === 'character') { const r = charName(blocks[j].text); if (r && !recent.includes(r)) recent.push(r); }
  }
  recent.forEach((r, z) => score.set(r, (score.get(r) ?? 0) + (z === 1 ? 10000 : z === 0 ? 5000 : 2000 - z)));
  return [...count.keys()]
    .filter((nm) => !q || (nm.startsWith(q) && nm !== q))
    .sort((a, b) => (score.get(b)! - score.get(a)!) || (a < b ? -1 : 1))
    .slice(0, 8)
    .map((nm) => ({ text: nm, label: nm }));
}

/** For a heading: a prefix first, then places already used, then times of day. */
export function suggestScene(blocks: readonly Block[], i: number, typed: string): Suggestion[] {
  const s = typed.toUpperCase();
  const h = heading(s);
  if (!h.pre) return PREFIXES.filter((p) => !s.trim() || p.startsWith(s.trim())).map((p) => ({ text: p, label: p.trim() }));
  const hasDash = / - /.test(s.slice(h.pre.length)) || /\s-\s*$/.test(s);
  if (hasDash) {
    const tq = s.slice(s.lastIndexOf('-') + 1).trim();
    const base = s.slice(0, s.lastIndexOf('-')).trim();
    return TIMES.filter((t) => !tq || (t.startsWith(tq) && t !== tq)).map((t) => ({ text: `${base} - ${t}`, label: t }));
  }
  const list: string[] = [];
  for (let k = 0; k < blocks.length; k++) {
    if (k === i || blocks[k].type !== 'scene') continue;
    const p = heading(blocks[k].text).place;
    if (p && !list.includes(p)) list.push(p);
  }
  const pq = h.place;
  const out = list.filter((p) => !pq || (p.startsWith(pq) && p !== pq)).slice(0, 8).map((p) => ({ text: `${h.pre} ${p} - `, label: p }));
  if (pq) out.unshift({ text: `${h.pre} ${pq} - `, label: '– time of day' });
  return out;
}

export function suggestTransition(typed: string): Suggestion[] {
  const s = typed.toUpperCase().trim();
  return TRANSITIONS.filter((t) => !s || (t.startsWith(s) && t !== s)).map((t) => ({ text: t, label: t }));
}

export function suggest(blocks: readonly Block[], i: number): Suggestion[] {
  const b = blocks[i];
  if (!b) return [];
  if (b.type === 'character') return suggestNames(blocks, i, b.text);
  if (b.type === 'scene') return suggestScene(blocks, i, b.text);
  if (b.type === 'transition') return suggestTransition(b.text);
  return [];
}

// ---------- auto (CONT'D) ----------
/** The ids of cues where the same person spoke last in this scene with only action between. */
export function contd(blocks: readonly Block[]): Set<string> {
  const out = new Set<string>();
  let last: string | null = null;
  for (const b of blocks) {
    if (b.type === 'scene' || b.type === 'transition') last = null;
    else if (b.type === 'character') {
      const nm = charName(b.text);
      if (b.dualGroup) { last = null; continue; }
      if (nm && nm === last && !/CONT/i.test(b.text)) out.add(b.id);
      last = nm;
    }
  }
  return out;
}

// ---------- dual dialogue ----------
/** The block range [from, to) of the speech (cue, parentheticals, dialogue) that block i belongs to, or null. */
export function speechAt(blocks: readonly Block[], i: number): [number, number] | null {
  const inSpeech = (t: BlockType) => t === 'paren' || t === 'dialogue';
  let a = i;
  if (!blocks[a]) return null;
  while (a > 0 && inSpeech(blocks[a].type)) a--;
  if (blocks[a].type !== 'character') return null;
  let z = a + 1;
  while (z < blocks.length && inSpeech(blocks[z].type)) z++;
  return [a, z];
}
