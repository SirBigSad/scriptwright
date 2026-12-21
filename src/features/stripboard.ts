// The stripboard: scenes as strips sorted into shooting days, and what follows from that schedule:
// the day-out-of-days table and a call sheet for each day. Pure.
import type { Block, PlaceCard, Schedule, Script, ShootDay, Strip } from '../model/ast';
import { PLACE_FIELDS } from '../model/ast';
import { heading } from '../model/rules';
import type { SceneRow } from '../model/rules';
import type { PageLayout } from '../pagination/paginate';
import { BREAKDOWN } from './breakdown';

export type Light = 'day' | 'night' | '';
/** What a strip says about its scene. */
export interface SceneFact {
  id: string; n: string; head: string;
  /** INT, EXT, I/E, or nothing when the heading does not say. */
  ie: string;
  place: string; time: string;
  /** Day or night, read from the heading; a scene that only says LATER or CONTINUOUS takes it from the scene before. */
  light: Light;
  /** Length in eighths of a page, at least 1. */
  eighths: number;
  page: string;
  who: string[];
}

/** 11 eighths reads "1 3/8". */
export function eighthsText(e: number): string {
  const whole = Math.floor(e / 8), rest = e % 8;
  return rest ? `${whole ? `${whole} ` : ''}${rest}/8` : String(whole);
}

const NIGHT = /\b(NIGHT|MIDNIGHT|EVENING|DUSK|SUNSET)\b/, DAY = /\b(DAY|MORNING|AFTERNOON|NOON|DAWN|SUNRISE)\b/;

/** Every scene that will be shot (omitted ones are left out), with what its strip shows. */
export function sceneFacts(blocks: readonly Block[], rows: readonly SceneRow[], layout: PageLayout | null): SceneFact[] {
  const used = new Map<string, number>();
  if (layout) {
    const owner = new Map<string, string>();
    for (const s of rows) for (let i = s.i; i < s.end; i++) owner.set(blocks[i].id, s.id);
    for (const p of layout.pages) for (const r of p.rows) {
      const o = owner.get(r.blockId ?? r.l?.blockId ?? r.r?.blockId ?? '');
      if (o) used.set(o, (used.get(o) ?? 0) + 1);
    }
  }
  const out: SceneFact[] = [];
  let last: Light = '';
  for (const s of rows) {
    const h = heading(s.head);
    const light: Light = NIGHT.test(h.time) ? 'night' : DAY.test(h.time) ? 'day' : last;
    last = light;
    if (blocks[s.i]?.omitted) continue;
    out.push({
      id: s.id, n: s.n, head: s.head || 'UNTITLED SCENE',
      ie: /INT/.test(h.pre) && /EXT/.test(h.pre) || /^I\/E/.test(h.pre) ? 'I/E' : /INT/.test(h.pre) ? 'INT' : /EXT/.test(h.pre) ? 'EXT' : '',
      place: h.place, time: h.time, light,
      eighths: layout ? Math.max(1, Math.round(((used.get(s.id) ?? 0) / layout.perPage) * 8)) : 1,
      page: layout ? String(layout.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? '') : '',
      who: s.who,
    });
  }
  return out;
}

/** The colour word of a strip, by where and when: the four a schedule is usually read by. */
export function stripTone(f: Pick<SceneFact, 'ie' | 'light'>): 'int-day' | 'ext-day' | 'int-night' | 'ext-night' | 'plain' {
  if (!f.light || !f.ie) return 'plain';
  return `${f.ie === 'EXT' ? 'ext' : 'int'}-${f.light}` as 'int-day';
}

/**
 * The board as it stands now: the stored order with scenes that are gone taken out and scenes that
 * are new put at the end, in script order. Scenes after the last day break are not scheduled yet.
 */
export function boardOf(schedule: Schedule | undefined, facts: readonly SceneFact[]): Strip[] {
  const live = new Set(facts.map((f) => f.id));
  const seen = new Set<string>();
  const out: Strip[] = [];
  for (const s of schedule?.strips ?? []) {
    if (seen.has(s.id) || (!s.day && !live.has(s.id))) continue;
    seen.add(s.id);
    out.push(s.day ? { id: s.id, day: true } : { id: s.id });
  }
  for (const f of facts) if (!seen.has(f.id)) out.push({ id: f.id });
  return out;
}

export interface DayGroup { id: string; n: number; scenes: SceneFact[]; eighths: number }
/** The strips as shooting days (each ended by its day break) and the scenes not in a day yet. */
export function dayGroups(strips: readonly Strip[], facts: readonly SceneFact[]): { days: DayGroup[]; loose: SceneFact[] } {
  const by = new Map(facts.map((f) => [f.id, f]));
  const days: DayGroup[] = [];
  let cur: SceneFact[] = [];
  for (const s of strips) {
    if (s.day) { days.push({ id: s.id, n: days.length + 1, scenes: cur, eighths: cur.reduce((n, f) => n + f.eighths, 0) }); cur = []; }
    else { const f = by.get(s.id); if (f) cur.push(f); }
  }
  return { days, loose: cur };
}

/** Moves a strip to stand before another (null: to the end). */
export function moveStrip(strips: readonly Strip[], id: string, beforeId: string | null): Strip[] {
  const it = strips.find((s) => s.id === id);
  if (!it || beforeId === id) return strips as Strip[];
  const rest = strips.filter((s) => s.id !== id);
  const at = beforeId === null ? rest.length : rest.findIndex((s) => s.id === beforeId);
  if (at < 0) return strips as Strip[];
  const out = [...rest.slice(0, at), it, ...rest.slice(at)];
  return out.every((s, k) => s === strips[k]) ? (strips as Strip[]) : out;
}
/** One place up or down. */
export function nudgeStrip(strips: readonly Strip[], id: string, dir: -1 | 1): Strip[] {
  const i = strips.findIndex((s) => s.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= strips.length) return strips as Strip[];
  const out = strips.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
/** Ends a shooting day after the given strip (null: after the last strip). */
export function addDay(strips: readonly Strip[], afterId: string | null, dayId: string): Strip[] {
  const at = afterId === null ? strips.length : strips.findIndex((s) => s.id === afterId) + 1;
  if (at <= 0 && afterId !== null) return strips as Strip[];
  return [...strips.slice(0, at), { id: dayId, day: true }, ...strips.slice(at)];
}
export const dropDay = (strips: readonly Strip[], dayId: string): Strip[] => strips.filter((s) => !(s.day && s.id === dayId));

export type SortBy = 'place' | 'light' | 'script';
/**
 * Sorts the scenes that are not in a shooting day yet (all of them while there is no day break):
 * by place (every scene of a place together, places in the order they first appear), by day and
 * night (day first, inside before outside), or back into script order. Days already made are left alone.
 */
export function sortLoose(strips: readonly Strip[], facts: readonly SceneFact[], by: SortBy): Strip[] {
  let cutAt = 0;
  strips.forEach((s, k) => { if (s.day) cutAt = k + 1; });
  const order = new Map(facts.map((f, k) => [f.id, k]));
  const fact = new Map(facts.map((f) => [f.id, f]));
  const loose = strips.slice(cutAt).slice().sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  let sorted = loose;
  if (by === 'place') {
    const first = new Map<string, number>();
    loose.forEach((s, k) => { const p = fact.get(s.id)?.place ?? ''; if (!first.has(p)) first.set(p, k); });
    sorted = loose.map((s, k) => ({ s, k })).sort((a, b) => first.get(fact.get(a.s.id)?.place ?? '')! - first.get(fact.get(b.s.id)?.place ?? '')! || a.k - b.k).map((x) => x.s);
  } else if (by === 'light') {
    const rank = (s: Strip) => { const f = fact.get(s.id); return (f?.light === 'day' ? 0 : f?.light === 'night' ? 2 : 4) + (f?.ie === 'EXT' ? 1 : 0); };
    sorted = loose.map((s, k) => ({ s, k })).sort((a, b) => rank(a.s) - rank(b.s) || a.k - b.k).map((x) => x.s);
  }
  return [...strips.slice(0, cutAt), ...sorted];
}

// ---------- day out of days ----------
export interface DoodRow { name: string; marks: string[]; work: number; hold: number }
export const DOOD_KEY = 'S = starts (first day of work)   W = works   H = holds (between work days, not working)   F = finishes (last day of work)   SF = starts and finishes on the same day';

/** Who works on which shooting day. Read from who speaks in each day's scenes. */
export function dood(days: readonly DayGroup[]): DoodRow[] {
  const works = new Map<string, boolean[]>();
  days.forEach((d, k) => { for (const f of d.scenes) for (const w of f.who) { const row = works.get(w) ?? days.map(() => false); row[k] = true; works.set(w, row); } });
  const rows: (DoodRow & { first: number })[] = [];
  for (const [name, on] of works) {
    const first = on.indexOf(true), last = on.lastIndexOf(true);
    const marks = on.map((w, k) => (k < first || k > last ? '' : first === last ? 'SF' : k === first ? 'S' : k === last ? 'F' : w ? 'W' : 'H'));
    rows.push({ name, marks, work: on.filter(Boolean).length, hold: marks.filter((m) => m === 'H').length, first });
  }
  return rows.sort((a, b) => a.first - b.first || b.work - a.work || a.name.localeCompare(b.name)).map(({ first: _f, ...r }) => r);
}

const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n - 1) + ' ' : s + ' '.repeat(n - s.length));

/** The table as plain text, twelve days across at a time. */
export function doodText(title: string, days: readonly DayGroup[], info: Schedule['days']): string {
  const rows = dood(days);
  const out = [`${title}: day out of days`.toUpperCase(), ''];
  if (!days.length) return out.concat('No shooting days yet. End a day on the stripboard first.', '').join('\n');
  for (let a = 0; a < days.length; a += 12) {
    const part = days.slice(a, a + 12);
    out.push(pad('Day', 22) + part.map((d) => pad(String(d.n), 4)).join('') + (a + 12 >= days.length ? ' Work Hold' : ''));
    if (part.some((d) => info[d.id]?.date)) out.push(pad('Date', 22) + part.map((d) => pad((info[d.id]?.date ?? '').slice(0, 3), 4)).join(''));
    for (const r of rows) out.push(pad(r.name, 22) + r.marks.slice(a, a + 12).map((m) => pad(m || '.', 4)).join('') + (a + 12 >= days.length ? ` ${pad(String(r.work), 5)}${r.hold}` : ''));
    out.push('');
  }
  if (!rows.length) out.push('Nobody speaks in the scheduled scenes yet.', '');
  out.push('KEY', ...DOOD_KEY.split('   ').map((k) => `  ${k}`), '');
  return out.join('\n');
}

// ---------- the call sheet ----------
/** The call sheet of one shooting day as lines of text. */
export function callSheet(title: string, day: DayGroup, of: number, info: ShootDay | undefined, script: Pick<Script, 'scenes' | 'places'>): string[] {
  const out = [`${title}: call sheet`.toUpperCase(), '', `Day ${day.n} of ${of}`, `Date: ${info?.date.trim() || '(not set)'}`, `Call time: ${info?.call.trim() || '(not set)'}`];
  if (info?.note.trim()) out.push(...info.note.trim().split('\n').map((l, k) => (k ? '      ' : 'Note: ') + l));
  out.push('', 'SCENES', pad('No.', 6) + pad('Pages', 7) + pad('Page', 6) + 'Heading');
  for (const f of day.scenes) {
    out.push(pad(f.n, 6) + pad(eighthsText(f.eighths), 7) + pad(f.page, 6) + f.head);
    if (f.who.length) out.push(`      Cast: ${f.who.join(', ')}`);
    const items = script.scenes[f.id]?.items ?? [];
    for (const c of BREAKDOWN) { const mine = items.filter((x) => x.cat === c.id); if (mine.length) out.push(`      ${c.name}: ${mine.map((x) => x.name).join(', ')}`); }
  }
  out.push(`      Total: ${eighthsText(day.eighths)} ${day.eighths <= 8 ? 'page' : 'pages'}`, '');
  const cast = new Map<string, string[]>();
  for (const f of day.scenes) for (const w of f.who) cast.set(w, [...(cast.get(w) ?? []), f.n]);
  out.push('CAST TODAY');
  if (!cast.size) out.push('  Nobody speaks in these scenes.');
  for (const [name, ns] of cast) out.push(`  ${pad(name, 24)}${ns.length === 1 ? 'scene' : 'scenes'} ${ns.join(', ')}`);
  const places = [...new Set(day.scenes.map((f) => f.place).filter(Boolean))];
  if (places.length) {
    out.push('', 'PLACES');
    for (const p of places) {
      out.push(`  ${p}`);
      const card: PlaceCard | undefined = script.places?.[p];
      for (const fl of PLACE_FIELDS) if (card?.[fl.k].trim()) out.push(`    ${fl.label}: ${card[fl.k].trim().replace(/\s*\n\s*/g, '; ')}`);
    }
  }
  return out;
}
/** Every day's call sheet, one after the other, as text. */
export function callSheetsText(title: string, days: readonly DayGroup[], info: Schedule['days'], script: Pick<Script, 'scenes' | 'places'>): string {
  return days.map((d) => callSheet(title, d, days.length, info[d.id], script).join('\n')).join('\n\n\n') + '\n';
}
