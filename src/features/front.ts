// The page after a stage play's title page: the cast, the place and the time. The form fills itself
// from the names in the play and their character cards; what is typed there stands over both. Pure.
import type { CastLine, Script } from '../model/ast';
import { TEXT_LEFT, speakers } from '../model/formats';
import { LAYOUT, LINES, PAPER, wrap } from '../pagination/paginate';

type Src = Pick<Script, 'blocks' | 'cast' | 'front'>;
const LUMPS = /^(ALL|BOTH|EVERYONE|CHORUS)$/;
/** What a character card says about someone, in the few words a cast list has room for: "60s, the lamplighter". */
export function cardSays(cast: Script['cast'], name: string): string {
  const c = cast[name.toUpperCase()];
  return c ? [c.age, c.job || c.role].map((x) => x.trim()).filter(Boolean).join(', ') : '';
}
/** The cast list as the form shows it: the writer's own order first, then everyone who speaks and is not in it yet. */
export function castList(s: Src): (CastLine & { /** What stands there when the field is empty. */ card: string })[] {
  const mine = s.front?.cast ?? [], had = new Set(mine.map((c) => c.name.toUpperCase()));
  const rest = speakers(s.blocks).filter((n) => !had.has(n) && !LUMPS.test(n)).map((name): CastLine => ({ name, who: '' }));
  return [...mine, ...rest].map((c) => ({ ...c, card: cardSays(s.cast, c.name) }));
}

export interface FrontLine { text: string; /** Inches from the left edge of the paper. */ left: number; head?: boolean; /** The words beside a name, on the same line. */ and?: FrontLine }
const COL = 3.5;
/** The lines of the page (a blank line is null), cut into sheets. Empty while there is nothing to print. */
export function frontPages(s: Src & Pick<Script, 'paper' | 'format'>): (FrontLine | null)[][] {
  const f = s.front;
  if (!f || s.format !== 'stage') return [];
  const right = Math.min(LAYOUT.right, PAPER[s.paper].w - 1);
  const out: (FrontLine | null)[] = [];
  const head = (text: string) => { if (out.length) out.push(null, null); out.push({ text, left: (TEXT_LEFT + right - text.length / 10) / 2, head: true }, null); };
  const cast = castList(s).filter((c) => !c.off);
  if (cast.length) {
    head('CAST OF CHARACTERS');
    for (const c of cast) {
      const who = (c.who || c.card).trim(), name = `${c.name.toUpperCase()}${who ? ':' : ''}`;
      const lines = who ? wrap(who.replace(/\s+/g, ' '), Math.floor((right - COL) * 10)) : [];
      const beside = name.length < (COL - TEXT_LEFT) * 10;
      out.push({ text: name, left: TEXT_LEFT });
      lines.forEach((text, k) => { if (!k && beside) out[out.length - 1]!.and = { text, left: COL }; else out.push({ text, left: COL }); });
      out.push(null);
    }
    out.pop();
  }
  for (const [title, text] of [['PLACE', f.place], ['TIME', f.time], ['NOTES', f.notes]] as const) {
    if (!text.trim()) continue;
    head(title);
    for (const l of wrap(text.trim(), Math.floor((right - TEXT_LEFT) * 10))) out.push(l ? { text: l, left: TEXT_LEFT } : null);
  }
  const H = LINES[s.paper], pages: (FrontLine | null)[][] = [];
  for (let k = 0; k < out.length; k += H) pages.push(out.slice(k, k + H));
  return pages;
}
/** The same page for the files that are not laid out in rows: a heading, then its lines. */
export function frontParts(s: Src & Pick<Script, 'format'>): { head: string; rows: [string, string][] }[] {
  const f = s.front;
  if (!f || s.format !== 'stage') return [];
  const cast = castList(s).filter((c) => !c.off);
  const out: { head: string; rows: [string, string][] }[] = [];
  if (cast.length) out.push({ head: 'CAST OF CHARACTERS', rows: cast.map((c) => [c.name.toUpperCase(), (c.who || c.card).trim()]) });
  for (const [head, text] of [['PLACE', f.place], ['TIME', f.time], ['NOTES', f.notes]] as const) if (text.trim()) out.push({ head, rows: text.trim().split('\n').map((l) => ['', l.trim()]) });
  return out;
}
