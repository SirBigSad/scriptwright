// The guides that exist, and reading the marks in their words (types.ts says what they mean). Pure.
import type { FormatId } from '../model/formats';
import { BOOK_GUIDE } from './book';
import { COMIC_GUIDE } from './comic';
import { GAME_GUIDE } from './game';
import { RADIO_GUIDE } from './radio';
import { SCREENPLAY_GUIDE } from './screenplay';
import { SITCOM_GUIDE } from './sitcom';
import { STAGE_GUIDE } from './stage';
import type { Guide } from './types';

export const GUIDES: Partial<Record<FormatId, Guide>> = { screenplay: SCREENPLAY_GUIDE, stage: STAGE_GUIDE, sitcom: SITCOM_GUIDE, radio: RADIO_GUIDE, comic: COMIC_GUIDE, game: GAME_GUIDE, book: BOOK_GUIDE };

export type Bit =
  | { k: 'text' | 'typed' | 'strong' | 'line' | 'key' | 'menu'; t: string; act?: undefined }
  | { k: 'in'; sheet: string; act: string; t: string }
  | { k: 'top'; act: string; t: string };
/** A sentence of a guide as plain words and marks, in order. */
export function bits(s: string): Bit[] {
  const out: Bit[] = [];
  let at = 0;
  for (const m of s.matchAll(/\[(line|key|menu|in|top):([^\]]+)\]|`([^`]+)`|\*([^*]+)\*/g)) {
    if (m.index > at) out.push({ k: 'text', t: s.slice(at, m.index) });
    at = m.index + m[0].length;
    if (m[3]) out.push({ k: 'typed', t: m[3] });
    else if (m[4]) out.push({ k: 'strong', t: m[4] });
    else if (m[1] === 'in') { const [where, t] = m[2].split('|'), [sheet, act] = where.split('/'); out.push({ k: 'in', sheet, act, t }); }
    else if (m[1] === 'top') { const [act, t] = m[2].split('|'); out.push({ k: 'top', act, t }); }
    else out.push({ k: m[1] as 'line', t: m[2] });
  }
  if (at < s.length) out.push({ k: 'text', t: s.slice(at) });
  return out;
}
/** Every sentence of a guide, for the tests that look its marks up. */
export function sentences(g: Guide): string[] {
  const out = [g.lead, ...g.parts.map((p) => p.says), ...Object.values(g.kinds), ...g.steps.map((s) => s.say)];
  for (const c of g.chapters) for (const p of c.parts) {
    if ('p' in p) out.push(p.p);
    if ('list' in p) out.push(...p.list);
    if ('slips' in p) out.push(...p.slips.flatMap((s) => [s.no, s.yes, s.why]));
    if ('words' in p) out.push(...p.words.flat());
  }
  return out;
}
