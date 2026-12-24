// Letters for the pages of a book: what each word measures, shaped as it prints (joined letters, and
// pairs like "AV" and "To" drawn closer), and what to do with a letter the face does not have.
// Fetched only with the book's pages. Pure.
import fontkit from '@pdf-lib/fontkit';

export type Look = 'r' | 'i' | 'b' | 'bi';
export const LOOKS: readonly Look[] = ['r', 'i', 'b', 'bi'];
export type Family = Record<Look, Uint8Array>;
interface Glyph { id: number; advanceWidth: number }
interface Kit { unitsPerEm: number; ascent: number; characterSet: number[]; layout: (t: string) => { glyphs: Glyph[]; positions: { xAdvance: number }[] } }

const LIKE: Record<string, string> = { '’': "'", '‘': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '…': '...', '—': '-', '–': '-', '‑': '-', '\u202f': ' ', '\u2009': ' ', '−': '-', '⁂': '***' };

/** One word as it prints: its width, and how far each letter is drawn closer, in thousandths of the size. */
export interface Shape { w: number; kern: number[] }

export class Letters {
  /** Letters no face here can draw, printed as "?". Counted once for every time they stand in the text. */
  odd = 0;
  private kits = new Map<Look, { kit: Kit; known: Set<number>; words: Map<string, Shape> }>();
  constructor(readonly family: Family) {}
  private of(look: Look) {
    let k = this.kits.get(look);
    if (!k) { const kit = (fontkit as unknown as { create: (b: Uint8Array) => Kit }).create(this.family[look]); k = { kit, known: new Set(kit.characterSet), words: new Map() }; this.kits.set(look, k); }
    return k;
  }
  shape(word: string, look: Look): Shape {
    const k = this.of(look);
    let s = k.words.get(word);
    if (!s) {
      const { glyphs, positions } = k.kit.layout(word), em = k.kit.unitsPerEm;
      let w = 0;
      const kern = glyphs.map((g, i) => { w += positions[i].xAdvance; return ((g.advanceWidth - positions[i].xAdvance) * 1000) / em; });
      s = { w: w / em, kern };
      if (k.words.size > 60000) k.words.clear();
      k.words.set(word, s);
    }
    return s;
  }
  /** The width of a stretch of text with ordinary spaces, at a size of 1. */
  width(text: string, look: Look): number {
    let w = 0;
    for (const part of text.split(/( )/)) if (part) w += this.shape(part, look).w;
    return w;
  }
  /** The text with nothing in it the face cannot draw. */
  fit(text: string, look: Look = 'r'): string {
    if (/^[\x20-\x7e’‘“”—–…éèàçüöäñ]*$/.test(text)) return text;
    const { known } = this.of(look);
    let out = '';
    for (const c of text.normalize('NFC')) {
      const n = c.codePointAt(0)!;
      if (n === 9 || n === 10 || n === 0xa0) { out += ' '; continue; }
      if (n < 32 || (n >= 0x200b && n <= 0x200f) || n === 0xad || n === 0xfeff || (n >= 0xfe00 && n <= 0xfe0f) || (n >= 0xd800 && n <= 0xdfff)) continue;
      if (known.has(n)) out += c; else if (LIKE[c]) out += LIKE[c]; else { out += '?'; this.odd++; }
    }
    return out;
  }
}
