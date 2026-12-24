// The continuity radar: reads the script for who first appears where, what is set up and called
// back, how the days pass, and things that may not add up. It only points; it changes nothing. Pure.
import type { Block } from '../model/ast';
import { charName, heading, scenes } from '../model/rules';
import type { SceneRow } from '../model/rules';

export interface Where { sceneId: string; n: string; blockId: string }
export interface First extends Where { name: string; lines: number; introduced: boolean }
export interface TagUse extends Where { text: string }
export interface Tag { tag: string; uses: TagUse[] }
export interface DayStep extends Where { time: string; day: number; newDay: boolean }
export interface Warning { kind: 'name' | 'tag' | 'time' | 'intro' | 'place'; text: string; blockId: string }
export interface Radar { firsts: First[]; tags: Tag[]; days: DayStep[]; storyDays: number; warnings: Warning[] }

/** Where in a day a heading's time falls, or -1 when it does not say (LATER, CONTINUOUS, SAME). */
const ORDER: [RegExp, number][] = [
  [/\b(DAWN|SUNRISE|PRE-?DAWN)\b/, 0], [/\b(MORNING)\b/, 1], [/\b(DAY|NOON|MIDDAY)\b/, 2], [/\b(AFTERNOON)\b/, 3],
  [/\b(DUSK|SUNSET|EVENING|MAGIC HOUR)\b/, 4], [/\b(NIGHT|MIDNIGHT)\b/, 5],
];
export function dayPart(time: string): number {
  const t = time.toUpperCase();
  for (const [re, k] of ORDER) if (re.test(t)) return k;
  return -1;
}
const CARRIES = /\b(CONTINUOUS|LATER|MOMENTS LATER|SAME|SAME TIME)\b/;

/** One letter added, dropped, changed or two swapped: JON and JOHN, MARA and MARIA. */
export function nearlySame(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
  // ROOM 1 and ROOM 2, COP 1 and COP 2: numbered on purpose.
  if (/\d/.test(a + b) && a.replace(/\d+/g, '#') === b.replace(/\d+/g, '#')) return false;
  if (a.length === b.length) {
    const diff: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1);
}

const TAG = /#([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;

export function radar(blocks: readonly Block[], lettered = false): Radar {
  const rows = scenes(blocks, lettered);
  const sceneAt = (i: number): SceneRow | undefined => { let r: SceneRow | undefined; for (const s of rows) { if (s.i <= i) r = s; else break; } return r; };
  const where = (i: number): Where => { const s = sceneAt(i); return { sceneId: s?.id ?? '', n: s?.n ?? '', blockId: blocks[i].id }; };
  const warnings: Warning[] = [];

  // Who speaks first where, and whether the action has named them by then.
  const firsts = new Map<string, First>();
  const pendingIntro: First[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type !== 'character') continue;
    const name = charName(b.text);
    if (!name) continue;
    const f = firsts.get(name);
    if (f) { f.lines++; continue; }
    const first: First = { ...where(i), name, lines: 1, introduced: false };
    firsts.set(name, first);
    pendingIntro.push(first);
  }
  const allAction = blocks.filter((b) => b.type === 'action').map((b) => b.text.toUpperCase()).join(' ');
  for (const f of pendingIntro) {
    f.introduced = new RegExp(`(^|[^\\p{L}])${f.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'u').test(allAction);
    if (!f.introduced && f.lines > 1) warnings.push({ kind: 'intro', text: `${f.name} speaks from scene ${f.n || 'one'} on, but the action never names them.`, blockId: f.blockId });
  }
  const names = [...firsts.keys()];
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
    if (nearlySame(names[a], names[b])) {
      const rare = firsts.get(names[a])!.lines <= firsts.get(names[b])!.lines ? names[a] : names[b];
      warnings.push({ kind: 'name', text: `${names[a]} and ${names[b]} are nearly the same name. One may be a slip.`, blockId: firsts.get(rare)!.blockId });
    }
  }

  // Tags: #lighter in a note marks a thing set up or called back.
  const tags = new Map<string, Tag>();
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type !== 'note') continue;
    for (const m of b.text.matchAll(TAG)) {
      const tag = m[1].toLowerCase();
      if (!tags.has(tag)) tags.set(tag, { tag, uses: [] });
      tags.get(tag)!.uses.push({ ...where(i), text: b.text.trim() });
    }
  }
  for (const t of tags.values()) {
    const sc = new Set(t.uses.map((u) => u.sceneId));
    if (sc.size === 1) warnings.push({ kind: 'tag', text: `#${t.tag} is set up in scene ${t.uses[0].n || 'one'} and never comes back.`, blockId: t.uses[0].blockId });
  }

  // The days going by, from the headings.
  const days: DayStep[] = [];
  let day = 1, last = -1;
  const places = new Map<string, { text: string; blockId: string }>();
  rows.forEach((s, k) => {
    const b = blocks[s.i];
    if (b.omitted) return;
    const h = heading(b.text);
    const time = h.time.trim().toUpperCase();
    const part = dayPart(time);
    let newDay = false;
    if (!time) {
      if (b.text.trim()) warnings.push({ kind: 'time', text: `Scene ${s.n} does not say what time of day it is.`, blockId: b.id });
    } else if (part < 0) {
      if (CARRIES.test(time) && k === 0) warnings.push({ kind: 'time', text: `Scene ${s.n} says ${time}, but nothing comes before it.`, blockId: b.id });
    } else {
      if (last >= 0 && part < last) { day++; newDay = true; }
      last = part;
    }
    days.push({ sceneId: s.id, n: s.n, blockId: b.id, time: time || 'no time given', day, newDay });
    const place = h.place.trim().toUpperCase();
    if (place.length >= 4) {
      for (const other of places.keys()) if (nearlySame(place, other)) warnings.push({ kind: 'place', text: `${place} and ${other} are nearly the same place name. One may be a slip.`, blockId: b.id });
      if (!places.has(place)) places.set(place, { text: place, blockId: b.id });
    }
  });

  return {
    firsts: [...firsts.values()],
    tags: [...tags.values()].sort((a, b) => a.tag.localeCompare(b.tag)),
    days, storyDays: days.length ? day : 0,
    warnings,
  };
}
