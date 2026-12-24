// A book as every file of it needs it: its parts and chapters in order, with their headings worked out,
// each paragraph as runs of plain, slanted and bold words, and what stands before and after the story
// told apart. The pages, the Word file, the e-book and the plain files are all made from this, so
// none of them can say something else. Pure.
import type { Block, Script, TitlePage } from '../model/ast';
import { chapters, isBreak } from '../model/book';
import type { Chapter, Place, Role } from '../model/book';
import { profileOf } from '../model/formats';
import { toRuns } from '../formats/emphasis';
import type { Run } from '../formats/emphasis';

export type LineKind = 'p' | 'quote' | 'verse' | 'gap' | 'centre' | 'sub' | 'break' | 'page';
export interface BookLine {
  kind: LineKind; id: string; runs: Run[];
  /** The line of the book it was made from: what was measured once is remembered by it. */
  of?: Block;
  /** A paragraph that starts at the margin: the first of its chapter, and the first after a break or a heading. */
  flush?: true;
}
export interface Unit {
  kind: 'part' | 'chapter';
  id: string;
  role: Role['role'] | 'part' | 'loose';
  place: Place;
  /** "Chapter Four"; empty where the chapter has no number, or the writer typed it into the title. */
  label: string;
  title: Run[];
  /** The page is printed without its heading: a dedication, the copyright page. */
  silent: boolean;
  lines: BookLine[];
}
const CENTRED = /^>\s*([\s\S]*?)\s*<$/;
export const runsText = (r: readonly Run[]): string => r.map((x) => x.text).join('');
const clean = (t: string) => t.replace(/\[\[[\s\S]*?\]\]/g, '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim();

function lineOf(b: Block): BookLine | null {
  if (b.type === 'note' || b.type === 'synopsis') return null;
  if (b.type === 'pageBreak') return { kind: 'page', id: b.id, runs: [] };
  const text = clean(b.text);
  if (b.type === 'transition') return isBreak(text) ? { kind: 'break', id: b.id, runs: [] } : { kind: 'centre', id: b.id, runs: toRuns(text) };
  if (!text) return b.type === 'paren' ? { kind: 'gap', id: b.id, runs: [] } : null;
  const c = b.type === 'action' ? CENTRED.exec(text) : null;
  if (c && !c[1]) return null;
  if (c) return isBreak(c[1]) ? { kind: 'break', id: b.id, runs: [] } : { kind: 'centre', id: b.id, runs: toRuns(c[1]) };
  const kind: LineKind = b.type === 'dialogue' ? 'quote' : b.type === 'paren' ? 'verse' : b.type === 'character' ? 'centre' : b.type === 'shot' ? 'sub' : 'p';
  return { kind, id: b.id, runs: toRuns(text) };
}

/** The book in order. A chapter marked as left out is not in it. */
export function bookUnits(script: Pick<Script, 'blocks' | 'format' | 'pageSet'>): Unit[] {
  const P = profileOf(script.format, script.pageSet), byId = new Map<string, Chapter>(chapters(script.blocks, P.prose ?? 'digits').map((c) => [c.id, c]));
  const out: Unit[] = [];
  let cur: Unit | null = null, skip = false;
  const open = (u: Unit) => { cur = u; out.push(u); };
  for (const b of script.blocks) {
    if (b.type === 'section') { skip = false; open({ kind: 'part', id: b.id, role: 'part', place: 'body', label: '', title: toRuns(clean(b.text)), silent: false, lines: [] }); continue; }
    if (b.type === 'scene') {
      skip = !!b.omitted;
      if (skip) continue;
      const c = byId.get(b.id)!;
      open({ kind: 'chapter', id: b.id, role: c.role.role, place: c.role.place, label: c.label, title: toRuns(clean(b.text)), silent: !!c.role.silent, lines: [] });
      continue;
    }
    if (skip) continue;
    const l = lineOf(b);
    if (!l) continue;
    const lines = (cur as Unit | null)?.lines;
    if (l.kind === 'break' && lines?.[lines.length - 1]?.kind === 'break') continue;
    l.of = b;
    if (!cur) open({ kind: 'chapter', id: '', role: 'loose', place: 'body', label: '', title: [], silent: true, lines: [] });
    cur!.lines.push(l);
  }
  for (const u of out) {
    u.title = u.title.filter((r) => r.text);
    // A break or an empty line at either end of a chapter parts nothing from nothing.
    const idle = (l: BookLine | undefined) => l?.kind === 'break' || l?.kind === 'gap';
    while (idle(u.lines[0])) u.lines.shift();
    while (idle(u.lines[u.lines.length - 1])) u.lines.pop();
    u.lines.forEach((l, i) => { const p = u.lines[i - 1]; if (l.kind === 'p' && (!p || (p.kind !== 'p' && p.kind !== 'quote' && p.kind !== 'verse'))) l.flush = true; });
  }
  return out;
}
/** What a heading reads in one line: "Chapter Four: The Well". */
export const unitName = (u: Unit): string => { const t = runsText(u.title).trim(); return u.label && t ? `${u.label}: ${t}` : u.label || t || (u.kind === 'part' ? 'Part' : ''); };

/** Front matter, story and back matter, with the front in the order a printed book has it. */
export function bookOrder(units: readonly Unit[]): { also: Unit[]; copyright: Unit[]; front: Unit[]; quiet: Unit[]; body: Unit[] } {
  const first = units.findIndex((u) => u.place !== 'front'), at = first < 0 ? units.length : first, front = units.slice(0, at), rest = units.slice(at);
  const of = (r: Unit['role']) => front.filter((u) => u.role === r);
  return {
    also: of('also'), copyright: [...of('copyright'), ...rest.filter((u) => u.role === 'copyright')], quiet: [...of('dedication'), ...of('epigraph')],
    front: front.filter((u) => !['also', 'copyright', 'dedication', 'epigraph'].includes(u.role)), body: rest.filter((u) => u.role !== 'copyright'),
  };
}

export interface TitleWords { title: string; subtitle: string; author: string; contact: string[]; surname: string; key: string }
const SMALL = new Set(['a', 'an', 'the', 'of', 'and', 'in', 'on', 'to', 'der', 'die', 'das', 'le', 'la', 'les', 'el', 'los', 'las', 'o', 'os', 'as']);
/** What the title page says, from the script's own title page. */
export function titleWords(s: Pick<Script, 'title' | 'titlePage' | 'book'>): TitleWords {
  const tp = s.titlePage, get = (k: keyof TitlePage) => clean(tp[k] ?? '');
  const title = (get('title') || s.title || 'Untitled').replace(/\s*\n\s*/g, ' ').replace(/[*_]/g, ''), author = get('author').replace(/\s*\n\s*/g, ', ').replace(/[*_]/g, '');
  const contact = get('contact').split('\n').map((l) => l.trim()).filter(Boolean);
  const people = author.split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean), surname = people.map((p) => p.split(/\s+/).pop()!).slice(0, 2).join(' and ');
  const words = title.replace(/[^\p{L}\p{N}\s’'-]/gu, '').split(/\s+/).filter(Boolean), main = words.filter((w) => !SMALL.has(w.toLowerCase()));
  return { title, author, contact, subtitle: get('issue').replace(/\s*\n\s*/g, ' '), surname, key: (s.book?.key?.trim() || (main.length ? main : words).slice(0, words.length <= 2 ? 2 : 1).join(' ')).toUpperCase() };
}
