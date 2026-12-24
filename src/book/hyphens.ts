// Where a word may be divided at the end of a line, by the published patterns for its language (the
// method of Frank Liang, 1983). Each language is a file of its own, fetched only when a book in it is
// set. A language with no file here is never divided.
export type HyphenLang = 'en-us' | 'en-gb' | 'fr' | 'de' | 'es' | 'pt';
type Trie = { [letter: string]: Trie | number | [Trie, number] };
export type Patterns = [number[][], Trie, Record<string, number[]>?];
/** The shortest piece before and after a division. */
const ENDS: Record<HyphenLang, [number, number]> = { 'en-us': [2, 3], 'en-gb': [2, 3], fr: [2, 3], de: [2, 3], es: [2, 2], pt: [2, 3] };

const LOAD: Record<HyphenLang, () => Promise<unknown>> = {
  'en-us': () => import('hyphen/patterns/en-us'), 'en-gb': () => import('hyphen/patterns/en-gb'), fr: () => import('hyphen/patterns/fr'),
  de: () => import('hyphen/patterns/de-1996'), es: () => import('hyphen/patterns/es'), pt: () => import('hyphen/patterns/pt'),
};
export type Divide = (word: string) => number[];

/** For each word, the letters each part has but the last. "Hand-made by the writer" soft hyphens in a word are the only places it is divided. */
export function divider([levels, trie, exceptions = {}]: Patterns, [left, right]: [number, number]): Divide {
  const known = new Map<string, number[]>();
  const cuts = (word: string): number[] => {
    const own = Object.prototype.hasOwnProperty.call(exceptions, word) ? exceptions[word] : null;
    let at: number[];
    if (own) at = own;
    else {
      const w = `.${word}.`, v = new Uint8Array(w.length + 1);
      for (let i = 0; i < w.length; i++) {
        let t: Trie = trie;
        for (let k = i; k < w.length; k++) {
          const n = Object.prototype.hasOwnProperty.call(t, w[k]) ? t[w[k]] : undefined;
          if (n === undefined) break;
          const lv = typeof n === 'number' ? n : Array.isArray(n) ? n[1] : -1;
          if (lv >= 0) levels[lv].forEach((x, j) => { const p = (i || 1) + j; if (x > v[p]) v[p] = x; });
          if (typeof n === 'number') break;
          t = Array.isArray(n) ? n[0] : n;
        }
      }
      at = [];
      for (let k = 1; k < word.length; k++) if (v[k + 1] & 1) at.push(k);
    }
    return at.filter((k) => k >= left && word.length - k >= right);
  };
  return (bit) => {
    const m = /[\p{L}’]+/u.exec(bit);
    if (!m) return [];
    // A name or an abbreviation in capitals stays whole, and so does what comes before 's.
    const core = m[0].replace(/’\p{L}*$/u, ''), low = core.toLowerCase();
    if (core.length < left + right || low.length !== core.length || core.includes('’') || (core.length > 1 && core === core.toUpperCase())) return [];
    let c = known.get(low);
    if (!c) { c = cuts(low); if (known.size > 30000) known.clear(); known.set(low, c); }
    // As lengths of the parts, the first with whatever mark stands before the word.
    return c.map((k, i) => (i ? k - c![i - 1] : k + m.index));
  };
}

export async function loadDivider(lang: HyphenLang): Promise<Divide> {
  const m = (await LOAD[lang]()) as { default?: Patterns } & Patterns;
  return divider(m.default ?? m, ENDS[lang]);
}
