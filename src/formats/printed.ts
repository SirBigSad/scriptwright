// Bold, italic and underline on the printed lines of a script. The page counting works on plain
// letters; here the writer's marks are read back onto them, for the PDF and the page view alike. Pure.
import type { Block } from '../model/ast';
import type { Profile } from '../model/formats';
import type { Page } from '../pagination/paginate';
import { toRuns } from './emphasis';

export type Style = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // bold 1, italic 2, underline 4
/**
 * Reads the emphasis of a block back onto its printed lines. The lines hold the same letters in
 * the same order (wrapped, sometimes in capitals), so each letter is looked up a little way ahead;
 * a letter that is not found is simply printed plain.
 */
export class Emphasis {
  private src: { ch: string; st: Style }[] = [];
  private p = 0;
  constructor(text: string) {
    for (const r of toRuns(text.replace(/\[\[[\s\S]*?\]\]/g, ''))) {
      const st = ((r.bold ? 1 : 0) | (r.italic ? 2 : 0) | (r.underline ? 4 : 0)) as Style;
      for (const ch of r.text) this.src.push({ ch: ch.toUpperCase(), st });
    }
  }
  restart(): void { this.p = 0; }
  line(text: string): Style[] {
    const out: Style[] = [];
    let last: Style = 0;
    for (const ch of text) {
      if (/\s/.test(ch)) { out.push(last & 4 ? last : 0); continue; }
      let j = this.p, missed = 0, found = -1;
      const want = ch.toUpperCase();
      while (j < this.src.length && missed < 4) {
        if (this.src[j].ch === want) { found = j; break; }
        if (!/\s/.test(this.src[j].ch)) missed++;
        j++;
      }
      if (found < 0) { last = 0; out.push(0); continue; }
      this.p = found + 1;
      last = this.src[found].st;
      out.push(last);
    }
    // A space is underlined only between two underlined letters.
    for (let k = 0; k < out.length; k++) if (/\s/.test(text[k] ?? '') && !((out[k - 1] ?? 0) & 4 && (out[k + 1] ?? 0) & 4)) out[k] = 0;
    return out;
  }
}

/** The look of every printed line that has any: by the line itself, or by its half in a line of two speeches. */
export function lookOf(pages: readonly Page[], blocks: readonly Block[], P: Profile): Map<object, Style[]> {
  const out = new Map<object, Style[]>(), marked = new Map(blocks.filter((b) => /[*_]/.test(b.text)).map((b) => [b.id, b])), read = new Map<string, Emphasis>();
  if (!marked.size) return out;
  const one = (key: object, text: string, id: string | null | undefined, cue: boolean, lead = 0) => {
    const b = id ? marked.get(id) : undefined;
    // OMITTED and a counted heading (PAGE ONE) hold letters the writer never typed.
    if (!b || (b.type === 'scene' && b.omitted) || ((b.type === 'scene' || b.type === 'shot') && P.auto[b.type])) return;
    let e = read.get(b.id);
    if (!e) { e = new Emphasis(b.text); read.set(b.id, e); }
    if (cue) e.restart();
    const st = e.line(text.slice(lead));
    if (st.some(Boolean)) out.set(key, [...Array<Style>([...text.slice(0, lead)].length).fill(0), ...st]);
  };
  for (const p of pages) for (const r of p.rows) {
    if (r.kind === 'dual') { if (r.l) one(r.l, r.l.text, r.l.blockId, r.l.kind === 'character'); if (r.r) one(r.r, r.r.text, r.r.blockId, r.r.kind === 'character'); }
    else if (r.kind !== 'blank' && r.as !== 'who' && r.as !== 'note') one(r, r.text, r.blockId, r.kind === 'character', r.lead);
  }
  return out;
}
